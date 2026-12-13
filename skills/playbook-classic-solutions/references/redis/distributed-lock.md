# 分布式锁与幂等：先分清「别重复干活」和「错了就坏数据」

> 解决什么问题：多进程/多节点竞争同一资源时的互斥与提交一致性，以及网络重试带来的重复副作用（重复扣款、重复建单）。
> 何时读：选锁方案（Redis/ZooKeeper/DB）、设计防重与重试安全的写接口、排查「锁失效了数据却坏了」类事故；或准备 Redlock 之争、Idempotency-Key 类面试题。
> 状态：草稿（内容自后端工程技能迁入，待按方案库模板补全）

## 先判断规模与威胁模型

- **先问锁的目的**：效率锁（防止重复劳动，偶尔两个节点同时干也无害）和正确性锁（失效即数据损坏，如扣库存、扣款）是两类需求，方案完全不同。Kleppmann 的核心论点：lease 期间客户端可能被 GC/进程暂停任意拉长，恢复后不知道锁已过期；正确性场景必须 fencing token 或干脆不用分布式锁 [1]。
- **威胁模型防谁**：防进程暂停/GC 拉长持锁时间、防 lease 过期后双持、防误删别人的锁、防重试风暴放大副作用。每条都有对应的工程手段，见下文（判断）。
- **幂等防的是网络**：超时后结果未知，客户端重试是理性行为。幂等 = 同一操作执行多次与一次效果相同，工程三件套是「客户端发唯一键 + 服务端存首次响应 + 存储层唯一索引兜底」。
- **小规模别过度设计**：单库能落地的互斥（行锁、条件更新、唯一约束）优先于任何分布式锁——数据库自己的一致性最便宜也最可靠（判断，依据见「方案对比」）。

## 方案对比

### 锁与并发控制

| 方案 | 一致性 | 性能 | 复杂度 | 适用场景 |
| --- | --- | --- | --- | --- |
| Redis 单实例 `SET NX PX` + 值校验删除 | 弱：lease 到期可能双持，无 fencing | 最高 | 低 | 效率锁：防重复任务 |
| Redlock（多数派 5 节点） | 依赖「半同步系统模型」假设，仍有争议 | 中 | 中 | 无共识系统且可容忍极小失效概率的效率锁 [1][2] |
| ZooKeeper / etcd 共识锁 | 强，自带单调版本号可做 fencing token | 较低 | 中 | 正确性场景 [1] |
| 数据库 `SELECT ... FOR UPDATE` | 强（事务保证） | 中：锁等待、长事务风险 | 低 | 同库资源互斥、扣库存类 [3] |
| 乐观锁（版本号 / 条件更新） | 提交时校验，冲突重试 | 高，无锁等待 | 低 | 冲突率低的热点更新 |
| Serializable / SSI（PostgreSQL） | 最强：检测 rw 依赖，失败报 SQLSTATE 40001 | 冲突高时失败率高 | 中，需整体重试 | 复杂不变式跨多行校验 [3] |

### 幂等

| 方案 | 一致性 | 性能 | 复杂度 | 适用场景 |
| --- | --- | --- | --- | --- |
| 数据库唯一约束兜底 | 最强：重复插入直接报错 | 高 | 低 | 一切创建型操作的最后一道防线 |
| Idempotency-Key + 响应缓存表 | 强：重试返回首次结果，含 500 场景 | 一次主键读 + 一次写 | 中 | 对外 API（Stripe/IETF 模式）[6][8] |
| 去重表（消息 ID 唯一索引 + 状态机） | 强：消费幂等 | 高 | 中 | 消息消费、事件驱动 |
| 本地消息表 / Transactional Outbox | 业务提交与消息入表原子 | 高：同事务一条 insert | 中：需 relay | 跨服务最终一致性 [9] |
| 状态机 + 乐观并发 | 强：事件级追加 + 乐观锁 | 中 | 高 | 工作流/长事务编排（Temporal 式）[10] |

## 推荐方案与数据模型

### 锁的选型决策

1. **效率场景**：单实例 Redis `SET key value NX PX ttl`，value 用随机值标识持有者；释放时「值相等才删」并用 Lua 保证比对与删除原子。Kleppmann 的结论就是效率锁用单实例 Redis 即可，不必上 Redlock [1]。
2. **正确性场景**：优先用同库手段——条件更新 `UPDATE ... WHERE stock >= n AND version = ?`、唯一约束、`FOR UPDATE` 行锁；确实需要跨资源互斥时用 ZooKeeper/etcd 共识锁并全程携带 fencing token [1]。
3. **fencing token**：锁服务发放单调递增 token，存储侧拒绝旧 token 的写入。Redlock 没有生成 fencing token 的设施（随机值不单调）；Antirez 反驳说 fencing 依赖的存储本身要线性一致——若已有这样的存储，直接给每次锁加自增 ID 即可，且多数锁场景资源本身不支持 token 校验 [1][2]。两边合读的工程结论：fencing 不是免费的，能靠 DB 约束就不要自建锁体系（判断）。

**PostgreSQL 行锁与隔离级别要点**（官方文档）[3]：

- 行锁四模式：`FOR UPDATE`（最强，UPDATE/DELETE 自动获取）、`FOR NO KEY UPDATE`、`FOR SHARE`、`FOR KEY SHARE`（FK 校验专用，只挡删除/键改动）；行锁不阻塞纯读查询；支持 `NOWAIT` 与 `SKIP LOCKED`。
- 隔离级别实际三种：Read Committed（默认）下 UPDATE 等锁后会基于最新行版本重检 WHERE；Repeatable Read 即 Snapshot Isolation，冲突报 `could not serialize access`，需整事务重试；Serializable 是 SSI，失败恒为 SQLSTATE 40001。
- Redisson 的可重入锁是一张 Redis hash（key=锁名、field=threadId）：Lua 脚本内 `hincrby` 计数 + `pexpire` 保证原子；解锁减计数、归零删 key 并向 `redisson_lock__channel:<name>` 发 pub/sub 消息唤醒等待者；不传 leaseTime 时由 watchdog 后台自动续期；明确注释不保证公平。全程没有 fencing token——这是「Redisson 解决了什么、没解决什么」的关键 [4]。

### 幂等的三层设计

第一层是协议（客户端带键），第二层是服务端存储，第三层是数据库唯一约束兜底 [6][8][9]。

```sql
-- 幂等请求表（对外 API，Stripe + IETF draft 语义改写）[6][8]
CREATE TABLE idempotency_request (
  idempotency_key     VARCHAR(255) PRIMARY KEY,  -- Stripe 上限 255 字符，建议 UUID 级熵 [6][8]
  request_fingerprint CHAR(64)     NOT NULL,     -- 关键参数哈希，防「同键不同 payload」→ 422 [8]
  state               VARCHAR(16)  NOT NULL,     -- processing / succeeded / failed 状态机
  response_status     INT,                       -- 首次响应快照：Stripe 连 500 也缓存 [6]
  response_body       TEXT,
  tenant_id           BIGINT       NOT NULL,
  expires_at          TIMESTAMP    NOT NULL,     -- Stripe 默认保留 24h 后可清理 [6]
  created_at          TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_idem_expiry ON idempotency_request (expires_at);  -- 定时清理

-- 本地消息表 / Outbox（microservices.io 模式改写）[9]
CREATE TABLE outbox_message (
  id            BIGINT PRIMARY KEY,
  aggregate_type  VARCHAR(64)  NOT NULL,
  aggregate_id    VARCHAR(64)  NOT NULL,
  payload         TEXT         NOT NULL,
  status          VARCHAR(16)  NOT NULL DEFAULT 'pending',  -- pending / sent
  next_attempt_at TIMESTAMP    NOT NULL,
  created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_outbox_pending ON outbox_message (status, next_attempt_at);

-- 消费者去重表：按消息 ID 幂等（relay 是至少一次投递，重复必然发生）[9]
CREATE TABLE consumed_message (
  message_id   BIGINT PRIMARY KEY,   -- 插入冲突即重复，INSERT 与业务更新同事务
  consumed_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
```

逐列设计意图：

- 唯一键选「业务语义键」（幂等键/消息 ID）而非自增主键；插入冲突即视为重复，这是并发下唯一可靠的判断（应用层 `if exists` 在并发下照样双写，见「常见坑」）[6][8]。
- `request_fingerprint`：IETF draft 规定同键不同 payload 报 422，防客户端误用同一键发不同请求 [8]。
- `state` 三态与 HTTP 语义对齐：无记录 → 执行；`processing` → 409（进行中，参照 IETF draft）；`succeeded` → 直接回放 `response_*` 快照；指纹不符 → 422 [8]。Stripe 的取舍是连 500 响应也缓存回放，保证「同一操作」视角一致 [6]。
- `expires_at`：Stripe 允许 24h 后清理并视为新请求——TTL 是产品决策不是技术细节 [6]。
- IETF `Idempotency-Key` 是结构化 HTTP 头（RFC 9651 String 类型），推荐 UUID；**它仍是 Internet-Draft（draft-09）尚未定稿**，但 §4 列出的实施者含 Stripe、Adyen、Dwolla、WorldPay，属业界共识设计 [8]。
- Temporal 的 `executions` 表是「状态机 + 唯一约束」去重的活教材：PK `(shard_id, namespace_id, workflow_id, run_id)`——同 run 只允许一行；`next_event_id` 控制事件追加；`db_record_version` + `last_write_version` 做乐观并发 [10]。

## 关键流程

### 获取与释放锁

1. `SET lock:key <random-token> NX PX <ttl>`；失败则订阅释放通知或有限自旋（判断：避免无限轮询，Redisson 用 pub/sub 即此思路 [4]）。
2. 业务执行；持锁期间避免调用慢的外部 RPC，防止 lease 超时双持。
3. 释放：Lua 脚本「GET 比对随机值相等才 DEL」，防止误删别人的锁。
4. 任务型场景可用 PG `FOR UPDATE SKIP LOCKED` 做无锁竞争的任务队列取任务 [3]。

### 正确性场景

1. 从共识锁服务取锁，拿到单调递增 fencing token [1]。
2. 存储侧（支持线性一致的库）校验 token 单调性，拒绝旧 token 写入 [1]。
3. 更常见的替代：不用锁，直接一条条件 UPDATE 或唯一约束让数据库仲裁，冲突方收到失败后重读重试（判断）。

### 幂等请求处理状态机

1. 客户端生成唯一 Idempotency-Key（UUID 级熵，低熵键会被猜测或撞键 [8]），随 POST 发送；GET/DELETE 天然幂等无需键 [6]。
2. 服务端 INSERT 幂等行（唯一索引仲裁）：冲突且已有 `succeeded` → 回放首次响应；`processing` → 409 让客户端稍后重试；指纹不符 → 422 [8]。
3. 首次执行：写入幂等行与业务数据同事务，完成后更新状态与响应快照。
4. 失败重试：配指数退避 + 抖动防 thundering herd [7]。网络失败分三类理解：连接失败（服务端未收到，正常处理）、执行中途失败（回滚续跑）、响应失败（返回缓存结果）[7]。
5. TTL 过期后同一业务操作再来第三次重试，会被当作新请求重新执行——这正是 Stripe 允许 24h 清理的边界，调用方要接受该语义 [6]。

### Outbox 投递与消费

1. 生产端「业务行 + outbox 行」同一事务写入，保证「消息发送 iff 事务提交」[9]。
2. relay 轮询 `pending` 行投递到 MQ，成功后置 `sent`；relay 在「发布成功但未记录进度」时崩溃会重复投递，所以是至少一次语义 [9]。
3. 消费端以 `message_id` 写 `consumed_message`（唯一索引保护）并与业务更新同事务，重复消息直接丢弃（判断：这是消费幂等的最小实现）。

## 常见坑

**锁**

- 把效率锁当正确性锁用：Redis 锁过期后任务重入双写脏数据——应改 DB 条件更新/唯一约束兜底 [1]。
- 锁内调外部 RPC 导致 lease 超时；或续期线程被 GC 暂停 [1]。
- 释放别人的锁：删除前不校验 value，应「值相等才删」且用 Lua 原子完成。
- 长事务持 `FOR UPDATE` 等用户输入（PG 文档明确警告）；锁等待默认无限期，线上要配 `lock_timeout` [3]。
- 乐观锁冲突率高时疯狂重试打满 CPU；或 UPDATE 里忘了同时校验业务条件。
- Read Committed 下「先 SELECT 判断再 UPDATE」的 check-then-act 竞态——应改单条条件 UPDATE 或上锁 [3]。
- 误用 Serializable 却不做整体重试：40001 是常态而非异常 [3]。
- Redisson 的 watchdog 只在不传 leaseTime 时启动；显式给了 leaseTime 就没有自动续期，锁内耗时超过 lease 会被提前抢走（判断：源码级语义，引用时以 RedissonLock 实现为准）[4]。

**幂等**

- 只在应用层做 `if exists` 判断、没有唯一索引：并发下照样双写。
- 幂等键用低熵值（邮箱/时间戳）：可被猜测或撞键，IETF 明确警告 [8]。
- 缓存响应不缓存失败语义的取舍要想清楚：Stripe 刻意连 500 都回放，是为了「同一操作」视角一致 [6]。
- Outbox 的 relay 忘了消费者幂等前提，重复投递造成副作用重复 [9]。
- 状态机缺 `processing` 中间态：请求进行中又来重试，只能靠 DB 锁硬扛。
- TTL 清理过早：键过期后第三次重试变成新操作 [6]。

## 面试追问

- Redlock 之争双方论点？生产怎么选型？→ 先分效率/正确性；Kleppmann 的进程暂停 + fencing 论证 vs Antirez 的线性一致循环与系统模型反驳（见「先判断」「锁的选型决策」）[1][2]
- 什么场景 Redis 锁够用、什么场景必须 fencing/共识？→ 效率锁够用；正确性用 DB 约束或共识锁 + 单调 token（见「锁的选型决策」）[1]
- Redisson watchdog 与可重入的原理？→ hash + hincrby 计数、不传 leaseTime 才续期、pub/sub 唤醒；没有 fencing（见「锁的选型决策」）[4]
- `SELECT FOR UPDATE` 四种模式与 `SKIP LOCKED` 的用法？→ 冲突矩阵与任务队列取任务（见「方案对比」「获取与释放锁」）[3]
- Idempotency-Key 服务端怎么存？400/409/422 分别对应什么？→ 唯一索引 + 指纹 + 三态状态机（见「幂等请求处理状态机」）[6][8]
- 本地消息表怎么保证不丢消息？消费者怎么防重？→ 同事务写 outbox、relay 至少一次、消费端按消息 ID 去重（见「Outbox 投递与消费」）[9]
- singleflight 和分布式锁什么关系？→ singleflight 是进程内「同 key 并发调用合并为一次执行」，解决重复击穿而非跨进程互斥，与分布式锁互补（见「方案对比」注；来源 [5]）[5]

## 来源

- [1] [doc] Martin Kleppmann — How to do distributed locking（2016-02-08）。lease 期间进程暂停问题、fencing token 论证、Redlock 无单调 token 设施、时钟假设。https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html
- [2] [doc] Antirez — Is Redlock safe?（2016-02，antirez.com/news/101）。fencing 依赖线性一致存储的反驳、多数资源不支持 token 校验、Redlock 的半同步模型前提、承认应改用单调钟。http://antirez.com/news/101
- [3] [doc] PostgreSQL 官方文档 — Explicit Locking 与 Transaction Isolation。行锁四模式冲突矩阵、`NOWAIT/SKIP LOCKED`、Read Committed 下 UPDATE 重检 WHERE、RR=SI、SSI 40001。https://www.postgresql.org/docs/current/explicit-locking.html （隔离级别：https://www.postgresql.org/docs/current/transaction-iso.html ）
- [4] [oss] redisson/redisson，Apache-2.0（master）。`redisson/src/main/java/org/redisson/RedissonLock.java`。hash + hincrby 可重入、watchdog 自动续期（默认超时常量未复核）、pub/sub 唤醒、Lua 原子、无 fencing。https://github.com/redisson/redisson
- [5] [oss] golang/sync，BSD-3-Clause（master）。`singleflight/singleflight.go`。同 key 并发调用合并执行、结果共享。https://github.com/golang/sync
- [6] [doc] Stripe 官方文档 — Idempotent requests。保存首次响应（含 500）、键上限 255 字符、24h 保留、参数不一致报错、仅 POST 支持、v1/v2 语义差异。https://docs.stripe.com/api/idempotent_requests
- [7] [doc] Stripe 工程博客 — Designing robust and predictable APIs with idempotency（Brandur Leach，2017-02-22）。失败三分类、指数退避 + 抖动。https://stripe.com/blog/idempotency
- [8] [doc] IETF Internet-Draft draft-ietf-httpapi-idempotency-key-header（draft-09，尚未定稿）。结构化头语法、指纹检测 422、进行中 409、缺键 400、实施者清单、低熵键警告。https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/
- [9] [doc] microservices.io — Pattern: Transactional outbox（Chris Richardson）。业务数据与 outbox 同事务、relay 至少一次投递、消费者必须按消息 ID 幂等。https://microservices.io/patterns/data/transactional-outbox.html
- [10] [oss] temporalio/temporal，MIT（main）。`schema/postgresql/v12/temporal/schema.sql`。`executions` 表 PK 与 `next_event_id`/`db_record_version` 乐观并发。https://github.com/temporalio/temporal

## 延伸阅读

- 专栏《分布式技术原理与算法解析》
- 专栏《Java业务开发常见错误100例》
