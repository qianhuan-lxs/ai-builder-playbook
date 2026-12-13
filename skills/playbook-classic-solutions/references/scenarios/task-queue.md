# 任务队列：入队、领取、重试与死信的可靠性语义

> 解决什么问题：异步任务的可靠性——入队是否与业务事务一致、失败怎么重试、耗尽后去哪、worker 崩溃后任务如何回来。
> 何时读：为业务选后台任务队列；排查任务丢失、重复执行、堆积。
> 状态：草稿（内容自后端工程技能迁入，待按方案库模板补全）

## 先判断规模

- **一致性边界**：「业务落库 + 任务入队」要不要原子？要 → 事务性队列（River 的主张：任务表与业务数据同库同事务）；不要 → Redis 队列更轻 [2][3]。
- **吞吐**：Redis 队列（asynq/BullMQ）吞吐极高；Postgres 队列中量级起步、可优化到很高 [1][2][3]。
- **重试语义**：失败几次算放弃、放弃后死信谁来管——运营有没有人看死信，决定能不能用「不自动删除」的 archive [1]。
- **幂等**：at-least-once 是 Redis 队列的通用承诺，handler 重复执行是常态不是异常 [2]。

## 方案对比

| 方案 | 一致性 | 性能 | 复杂度 | 适用场景 |
| --- | --- | --- | --- | --- |
| Redis 队列（asynq / BullMQ） | at-least-once（Lua 原子状态迁移） | 极高 | 低-中 | 通用后台任务、高吞吐 [1][2] |
| Postgres 事务性队列（River） | 与业务同事务（入队原子） | 中，可优化到很高 | 中 | 要求「业务落库 + 入队」原子 [3] |
| Kafka 流 | 至少一次 + 分区内顺序 | 极高 | 高 | 事件流/管道，不是任务语义（判断） |
| 云队列（SQS 可见性超时模型） | 租约型 | 高 | 低 | 云上免运维（判断） |

## 推荐方案与数据模型

### 选 Redis 队列时：先记住两条通用语义

- BullMQ 的两大承诺是所有 Redis 队列的通用语义：job 每次状态迁移都是原子的（Redis 上用 Lua 脚本，另支持 PostgreSQL 13+）；at-least-once 投递，崩溃可能重复处理，处理器必须幂等 [2]。
- asynq 补齐重试细节：默认最多重试 25 次、指数退避；耗尽后任务移入 archive 存档供排查，不自动删除，可用 CLI/WebUI 手动重跑。四个可定制点：`MaxRetry`、`RetryDelayFunc`（按次数/错误/任务类型）、`IsFailure`（非失败错误不消耗重试次数）、`SkipRetry`（直接归档）[1]。

### 选事务性队列时：River 的 river_job 表

River 的主张是任务与应用数据共用同一数据库，入队放进业务同一个 Postgres 事务，消灭「事务提交了但任务丢了」的窗口 [3]。关键设计（路径 `riverdriver/riverpgxv5/migration/main/002_initial_schema.up.sql`，MPL-2.0）[3]：

- `state` 是 Postgres 枚举 `river_job_state`：`available / retryable / running / scheduled / completed / cancelled / discarded` 七态。
- `attempt` / `max_attempts`：重试进度。
- `scheduled_at`：可见性延迟的本质——available 但未到时间的任务靠这一列实现。
- `priority smallint` 1~4，CHECK 约束兜底；`kind`/`queue` 长度也用 CHECK 约束。
- `args jsonb` 加 GIN 索引；`errors jsonb[]` 存每次失败记录。
- 两个索引是 Postgres 队列调优的教科书：终态部分索引 `river_job_state_and_finalized_at_index ... WHERE finalized_at IS NOT NULL`（终态任务低频查询，与活跃任务隔离）；取任务复合索引 `river_job_prioritized_fetching_index (state, queue, priority, scheduled_at, id)`。
- `river_job_notify` 触发器在 `state='available'` 时 `pg_notify('river_insert', ...)`，worker 靠 LISTEN 免轮询唤醒 [3]。

### 自建表时的通用 DDL（通用示例，按 River 概念改写成 MySQL 风格）

```sql
CREATE TABLE job_queue (
  id           BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  queue        VARCHAR(64) NOT NULL DEFAULT 'default',
  kind         VARCHAR(128) NOT NULL COMMENT '任务类型，worker 按此分发',
  args         JSON NULL COMMENT '任务参数',
  state        ENUM('available','scheduled','running','retryable','completed','discarded') NOT NULL DEFAULT 'available',
  attempt      INT NOT NULL DEFAULT 0 COMMENT '已重试次数',
  max_attempts INT NOT NULL DEFAULT 25 COMMENT '上限参照 asynq 默认值',
  scheduled_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '可见性时间，未到不领取',
  finalized_at DATETIME(3) NULL COMMENT '进入终态的时间',
  last_error   TEXT NULL,
  KEY idx_fetch (state, queue, scheduled_at),
  KEY idx_finalized (state, finalized_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

- `idx_fetch`：worker 领取主路径 `WHERE state IN ('available','scheduled') AND scheduled_at <= now()`；Postgres 原版会再把 priority 收进复合索引并用部分索引分离终态，见 River 设计 [3]。
- `scheduled_at` 同时承担「延迟任务」与「重试退避」：重试就是把 state 打回 retryable/scheduled 并把该列推远 [3]。
- 状态迁移用单条 `UPDATE ... WHERE state = 期望值` 抢占，靠影响行数防止两个 worker 领同一任务（判断：条件更新通用做法）。
- `idx_finalized`：死信与完成记录的运营查询走它，与活跃任务扫描分开，避免拖慢领取路径（判断，动机同 River 的部分索引 [3]）。

## 关键流程

1. **入队**：事务性队列在业务事务内 INSERT，天然原子 [3]；Redis 队列入队与业务事务之间有窗口，要么接受要么用 Outbox 补偿（判断：跨到 `references/scenarios/workflow-saga-outbox.md` 的 Outbox 模式）。
2. **领取**：原子状态迁移（Redis Lua / DB 条件 UPDATE），带可见性时间；SQS 的 visibility timeout 与通用「租约」是同一件事的不同叫法（判断：术语辨析）。
3. **执行**：长任务要心跳/续租，否则超过可见性窗口会被当崩溃任务重复投递 [2]。
4. **失败重试**：指数退避加抖动；固定间隔重试会让下游雪上加霜（判断：抖动为通用做法；asynq 默认即指数退避 [1]）。
5. **耗尽归档**：进 archive/死信区；asynq 的 archive 不自动删除，需要运营流程定期处理 [1]。
6. **worker 崩溃恢复**：BullMQ 的 stalled 检测把失联 worker 的任务自动恢复重新投递 [2]。

## 常见坑

- **stalled 误判**：长任务超过可见性窗口被当成崩溃任务重复投递——拆小任务或实现心跳续租，这是 at-least-once 的直接代价 [2]。
- **死信无人管**：archive 不自动删除，堆积后排查窗口越攒越大，必须有运营流程 [1]。
- **重试风暴**：固定间隔重试放大下游压力，指数退避加抖动是标配 [1]。
- **重复执行**：at-least-once 下 handler 必须幂等，BullMQ 文档明确要求，别当小概率事件 [2]。
- **优先级饥饿**：asynq 的 weighted/strict 优先级策略选择不当，低优队列会饿死 [1]。
- **队列语义误用 Kafka**：Kafka 是流不是任务队列，没有单任务确认与重试语义（判断）。

- **把业务性失败当任务失败**：审核拒绝这类结果不算执行失败，不该消耗重试次数，用 asynq 的 `IsFailure` 分流 [1]。
- **所有任务挤一个默认队列**：慢任务堵住快任务，按业务拆 queue 并配优先级；asynq 有加权/严格两种策略可选 [1]。
- **消费端本地重试再加队列重试**：两层重试次数相乘，放大成重试风暴；重试语义只留一处（判断）。

- **重试间隔写死在 handler 里**：退避策略属于队列语义，散落在 handler 后无法统一调整（判断）。
- **任务参数塞大对象**：args 只放引用 ID，正文走对象存储；大 payload 会把队列变成存储系统（判断，River 的 args 虽是 jsonb 也宜轻 [3]）。
- **消费成功不回写终态**：任务被反复重投，幂等救得了数据救不了吞吐（判断）。
- **死信重放原样打回原队列**：先修复下游再限量重放，否则故障原样重演（判断）。

### 什么时候不该这么做

判断：以下信号说明选错了队列或参数。

- 「业务落库 + 入队」必须原子却选了 Redis 队列：两者之间永远有丢失窗口，换事务性队列（River 路线）或补 Outbox [2][3]。
- 用 Kafka 承载任务语义：Kafka 没有单任务确认、单任务重试与死信，应用层重建这些等于自研队列（判断）。
- 重试不设上限：下游永久故障时任务永远占着 worker，必须有 `max_attempts` 与死信出口 [1]。
- 高频短任务放进数据库队列：轮询与行锁竞争会把 DB 打成瓶颈；与业务同事务要求强、频次低的任务才适合 River 路线 [3]。
- handler 里再嵌套入队且无上限：级联放大一次故障（判断）。
- 靠 sleep 轮询代替唤醒：River 已示范 `pg_notify` 触发器加 LISTEN，数据库队列不必空转轮询 [3]。

### River 七态语义对照（判断：枚举名已核实 [3]，语义注解为归纳）

```text
available  可被领取          scheduled 定时/延迟，未到 scheduled_at 不领
running    执行中            retryable 失败后按退避等待重试
completed  成功终态          cancelled 取消终态
discarded  重试耗尽后的放弃终态
```

## 面试追问

- `scheduled_at` 和延迟任务什么关系？→ 延迟任务就是 available 前先停在 scheduled，见「推荐方案」[3]
- `pg_notify` 通知丢了任务会丢吗？→ 任务本体在表里，通知只是免轮询的唤醒优化；丢通知靠周期轮询兜底（判断）
- asynq 怎么防重复入队？→ 任务唯一性能力，README 已覆盖 [1]
- BullMQ 的 flows 是什么？→ 父子依赖任务，父任务等子任务结果 [2]
- 队列积压怎么排查？→ 看 state 分布、最老 available 任务的等待时长、消费速率与入队速率差（判断）
- 什么任务适合数据库队列？→ 要求与业务同事务、量中低频、单条执行不太快（判断，见「方案对比」）[3]
- stalled 判定后原任务还在跑怎么办？→ 无法撤回，只能靠幂等让重复执行无害（判断，语义见 [2]）

- 可见性超时和租约是一回事吗？→ 本质都是「领取后限时确认」，术语来自不同系统（见「关键流程」）
- River 为什么强调和业务同事务？→ 入队与业务提交原子，消灭「事务提交了但任务丢了」（见「推荐方案」）[3]
- 为什么 Redis 队列状态迁移必须 Lua？→ 多 key 多步骤的原子性，单命令覆盖不了（见「推荐方案」）[2]
- 至少一次投递下消费端要做什么？→ 幂等加去重（见「先判断规模」）[2]
- asynq 的 IsFailure 和 SkipRetry 分别干什么？→ 非失败错误不消耗次数 vs 直接归档放弃（见「推荐方案」）[1]
- Postgres 队列怎么避免终态数据拖慢领取？→ 部分索引把终态行隔离出去（见「推荐方案」）[3]

- at-least-once 怎么变成 effectively-once？→ 投递保证加消费端幂等去重，两者缺一不可（判断）
- 优先级和 FIFO 冲突吗？→ 队列内保持 FIFO，跨队列按 weighted/strict 策略调度（见「常见坑」）[1]
- 数据库队列的领取语句怎么写？→ 条件 UPDATE 抢占加影响行数判断（判断，见「推荐方案」）
- River 的唯一任务怎么实现？→ 按参数/周期/队列/状态去重，README 已覆盖该能力 [3]
- worker 怎么平滑下线？→ 停止领取、等 running 收敛或把未完成任务转回 available（判断）
- 延迟任务和重试退避共用 scheduled_at 会冲突吗？→ 语义同源：都是「到点才可见」（判断，见「推荐方案」）[3]
- 队列消息体要不要加密？→ 含敏感数据要加密，队列存储不是信任边界（判断）
- asynqmon 是什么？→ asynq 的官方 WebUI，查看队列、重试与归档 [1]
- 队列选型还该核对什么？→ 周期任务、任务去重、优先级、多语言客户端、可观测性（判断，asynq/BullMQ README 均覆盖）

- 任务优先级业务上怎么用？→ 支付回调类高优、报表类低优；别拿优先级做业务编排（判断）
- 消费限流怎么做？→ worker 侧并发上限加令牌桶；下游容量问题不该由队列层兜（判断）
- 归档区的任务能重新入队吗？→ asynq 支持手动重跑，重放前先确认下游已恢复 [1]

## 来源

- [1] [oss] hibiken/asynq，MIT。重试语义见官方 Wiki《Task Retry》https://github.com/hibiken/asynq/wiki/Task-Retry ，仓库主页 https://github.com/hibiken/asynq （配套 WebUI 为 hibiken/asynqmon）
- [2] [oss] taskforcesh/bullmq，MIT。文档站 https://docs.bullmq.io/ ，仓库主页 https://github.com/taskforcesh/bullmq
- [3] [oss] riverqueue/river，MPL-2.0。表设计在 `riverdriver/riverpgxv5/migration/main/002_initial_schema.up.sql`（迁移共 001~006 十二个 up/down 文件）。https://github.com/riverqueue/river

## 延伸阅读

- 专栏《消息队列高手课》
- 专栏《深入拆解消息队列47讲》
