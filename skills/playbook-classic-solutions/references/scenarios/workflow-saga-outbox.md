# 工作流与长事务：Saga、Outbox 与持久化工作流引擎

> 解决什么问题：跨服务业务事务没有本地 ACID——要么用 Saga 把它拆成本地事务序列加补偿，要么引入持久化工作流引擎；「更新 DB + 发事件」的原子性由 Transactional Outbox 解决。
> 何时读：设计订单履约等跨服务长流程；选工作流引擎；实现可靠事件发布。
> 状态：草稿（内容自后端工程技能迁入，待按方案库模板补全）

## 先判断规模

- **步骤数与参与方**：步骤少、参与方少用协同式 Saga；步骤多、需要全局状态视图用编排式 Saga 或引擎 [2]。
- **流程跨度**：跨多小时到多天、要断点恢复与自动重试 → 持久化工作流引擎（Temporal/Camunda/Flowable）[4][5][6]。
- **事件发布可靠性**：业务更新和消息发送必须原子 → Outbox；已有 Kafka 且要低延迟 → CDC 作为 relay [1][3]。
- **隔离性容忍度**：Saga 没有隔离性，并发流程会互相看到中间态，业务能容忍才选它 [2]。

## 方案对比

| 方案 | 一致性 | 性能 | 复杂度 | 适用场景 |
| --- | --- | --- | --- | --- |
| 协同式 Saga（事件链驱动） | 最终一致，无隔离性 | 高（去中心化） | 低-中 | 步骤少、参与方少 [2] |
| 编排式 Saga（中央协调者命令/回复） | 最终一致，无隔离性 | 中 | 中 | 步骤多、需要状态视图 [2] |
| Outbox + Polling Publisher | 最终一致（至少一次） | 中（轮询延迟） | 中 | 无 CDC 基建的小团队 [1] |
| Outbox + CDC（Debezium Outbox Event Router） | 最终一致（至少一次） | 高（tail 事务日志） | 高 | 已有 Kafka、要低延迟 [3] |
| 持久化工作流引擎（Temporal/Camunda/Flowable） | 引擎持久化保证 + 自动重试 | 中 | 高 | 多天长流程、复杂补偿、人工节点 [4][5][6] |

## 推荐方案与数据模型

### Outbox 表（通用示例，列语义对应 Debezium 约定）

把「要发的消息」当作业务数据，与业务更新写在同一个本地事务里，再由独立 relay 出库 [1]：

```sql
CREATE TABLE outbox_event (
  id             CHAR(36) NOT NULL COMMENT '事件 ID，进消息 header，供消费端去重',
  aggregate_type VARCHAR(64) NOT NULL COMMENT '聚合类型，路由 Kafka topic 用',
  aggregate_id   VARCHAR(64) NOT NULL COMMENT '聚合 ID，作为消息 key，保证分区内顺序',
  type           VARCHAR(64) NOT NULL COMMENT '事件类型名',
  payload        JSON NOT NULL COMMENT '事件正文',
  created_at     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_relay (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

- 这四列的角色是 Debezium Outbox Event Router 的约定：`aggregateid` 作为 Kafka 消息 key（同一聚合落同一分区保序）、`payload` 作为消息体、`id` 进 header 去重、`aggregatetype` 经 `route.topic.replacement = outbox.event.${routedByValue}` 模板路由 topic [3]。
- outbox 表必须只 INSERT：Debezium 过滤 DELETE、对 UPDATE 默认仅告警——它不是业务状态表，不要去 UPDATE 它 [3]。
- relay 两种实现：Polling Publisher 轮询（简单但有轮询延迟）；transaction log tailing/CDC（低延迟，tail 事务日志）[1][3]。
- 两个已知缺点要写进设计文档：开发者可能忘记写 outbox 记录；relay 崩溃重启会重复发布 → 消费端必须幂等 [1]。

### 工作流引擎的两种持久化哲学

- **Temporal（blob + shard）**：`executions` 表主键 `(shard_id, namespace_id, workflow_id, run_id)` 四元组，历史与状态整体存 MEDIUMBLOB（各带 encoding），靠 `next_event_id` 定位事件进度；`current_executions` 主键 `(shard_id, namespace_id, workflow_id)`，是「一个 workflow 多次 run」的当前指针。「事件历史即工作流状态」，重执行连续性（路径 `schema/mysql/v8/temporal/schema.sql`，MIT）[4]。
- **Camunda 7 / Flowable（行列式双表）**：同承 Activiti 血统，重可查询性。表名前缀本身是一套规范：`ACT_RU_*` 运行时（runtime）、`ACT_RE_*` 仓库（repository，流程定义与部署）、`ACT_GE_*` 通用（property、字节数组）；Camunda 侧已核实的运行时表包括 `ACT_RU_EXECUTION`、`ACT_RU_JOB`、`ACT_RU_TASK`、`ACT_RU_VARIABLE`、`ACT_RU_EVENT_SUBSCR`、`ACT_RU_INCIDENT`、`ACT_RU_EXT_TASK`、`ACT_EVT_LOG` 等；Flowable 另有活动实例表 `ACT_RU_ACTINST` [5][6]。
- 运行时与历史双表分离：运行时表保持小、历史表可归档，是所有流程引擎共用的膨胀控制策略（判断：通用运维结论，表名事实已核实 [5][6]）。
- 选型判断：流程要「每步进度可查询、有人工待办节点」选行列式引擎；流程本质是一段可恢复代码、补偿复杂，选 Temporal 类。

## 关键流程

### 编排式 Saga 示例（订单 + 信用，改写自 microservices.io 的例子 [2]）

1. Order 服务创建订单（本地事务），发「订单已创建」事件（经 outbox）[2]。
2. orchestrator 向 Customer 服务发「预留信用」命令；成功则回发事件、推进下一步；失败则按已完成步骤逆序执行补偿事务 [2]。
3. 补偿事务必须业务显式定义——没有自动回滚这种东西；补偿自身也可能失败，要有重试与人工兜底 [2]。
4. 并发 saga 交错会产生脏读/丢失更新，需要业务级对策：语义锁、可交换更新等（microservices.io 口径）[2]。

### Outbox relay

1. 业务事务：UPDATE 业务表 + INSERT outbox，同一本地事务提交 [1]。
2. relay 读 outbox（轮询或 CDC），发布到 broker 并记录进度 [1]。
3. relay 崩溃重启后从上次进度重发 → 至少一次，消费端幂等 [1]。
4. Debezium 的 outbox 路由不兼容 MongoDB 连接器（另有专用 router）[3]。

### 引擎执行

- Temporal：每步推进追加事件、`next_event_id` 前进；worker 崩溃后按事件历史重放恢复到断点。任务侧还有 `transfer_tasks`/`timer_tasks`/`replication_tasks` 及死信表 `replication_tasks_dlq`，历史存储拆 `history_node`/`history_tree` [4]。
- Camunda/Flowable：`ACT_RU_*` 行随流程推进增删，作业（`ACT_RU_JOB`、外部任务 `ACT_RU_EXT_TASK`）由异步执行器触发 [5][6]。

## 常见坑

- **Saga 无隔离性**：并发流程互相看到中间态，必须业务级对策，不能指望框架 [2]。
- **补偿写成「反向执行」**：补偿是业务语义的逆操作，不是日志倒放，且自身可能失败 [2]。
- **忘写 outbox**：代码路径漏掉 outbox INSERT，消息静默丢失 [1]。
- **outbox 表混入 UPDATE**：Debezium 会告警甚至中断，outbox 只追加 [3]。
- **引擎表膨胀**：运行时表必须保持小、历史表归档（判断，表名事实已核实 [5][6]）。
- **历史表清单未核实**：Camunda 与 Flowable 的 history SQL 文件存在但内容未逐行核对，引用具体历史表名前先查文件（`activiti.mysql.create.history.sql` / `flowable.mysql.create.history.sql`）[5][6]。

- **把补偿写成散落的定时对账任务**：补偿是流程内的显式步骤，散落成对账脚本会丢掉步骤顺序与状态语义 [2]。
- **orchestrator 状态与业务库强耦合**：协调者自身要能独立恢复，否则它崩了整个流程都卡住（判断）。
- **outbox 表清理不及时**：relay 按时间扫描，表越大扫描越慢；已发布行要按进度归档（判断，机制见 [1][3]）。

- **事件正文体太大**：outbox payload 放事件快照或引用 ID，大正文走对象存储（判断）。
- **relay 做成单点**：按聚合分区认领可水平扩展，CDC 路线用日志位点多实例分工（判断，机制见 [3]）。
- **流程定义升级不管存量实例**：定义变更要兼容在途 run；行列式引擎的部署/流程定义表（ACT_RE_）就是版本管理的落点（判断，事实见 [5][6]）。
- **补偿顺序按正向写**：补偿按已完成步骤逆序执行，顺序错了会回滚出中间态（判断，见「关键流程」）[2]。
- **把 Temporal 当行级可查询的业务库用**：它的状态是事件历史 blob，不适合复杂查询场景（判断，存储哲学见 [4]）。

### 什么时候不该这么做

判断：引擎与 Saga 都是重语义，先确认问题规模。

- 两三个本地事务能包住的流程：不需要补偿语义，一个事务边界解决（判断）。
- 只是「发消息不丢」的需求：Transactional Outbox 一个模式就够了，引擎的学习与运维成本高一个量级 [1]。
- 强一致要求的资金流程选 Saga：Saga 无隔离性，中间态可见；这类流程要用冻结-结算状态机（判断，见 `references/scenarios/billing-ledger.md`）[2]。
- 人工审批节点用消息队列硬凑：引擎的外部任务/任务表就是为人工与异步节点设计的 [5][6]。
- 自研「状态字段 + Cron」跑长流程：没有事件历史与自动重试，恢复逻辑散落在业务代码里，故障后无法重放（判断）。
- 把 Camunda 7 与 Camunda 8 混为一谈：本篇只覆盖 Camunda 7；Camunda 8（Zeebe）的分区日志持久化模型未核实，不要互相套结论（判断）。

## 面试追问

- 编排式与协同式怎么选？→ 步骤数、参与方数量、要不要全局状态视图（见「先判断规模」）[2]
- relay 的进度存哪里？→ 至少要记录「已发布到哪」，重启后从进度续扫；Debezium 这类 CDC 用连接器 offset（判断，机制口径见 [1][3]）
- Temporal 的 shard 起什么作用？→ 决定写路径分片，executions 主键以 shard_id 打头（见「推荐方案」）[4]
- ACT_RU_ 运行时表为什么能保持小？→ 运行时行随流程结束清理，历史进 ACT_HI_ 侧归档（判断，双表分离事实见 [5][6]）
- Saga 第 N 步失败，前 N-1 步怎么办？→ 按已完成步骤逆序执行补偿事务（见「关键流程」）[2]
- outbox 的 payload 该放什么？→ 事件正文，结构按消费契约定；路由与去重靠 aggregate_type/aggregate_id/id 三列（见「推荐方案」）[3]
- 补偿事务要幂等吗？→ 要，补偿重试时不能重复扣回（判断，原则同 at-least-once 下的消费幂等）[2]
- Event Sourcing 和 Outbox 什么关系？→ 事件溯源是另一种解法：状态本身就是事件流，天然免「更新加发事件」的原子性问题（判断，出处见 microservices.io 对替代方案的说明）[1]

- Outbox 和「业务事务里直接写消息表」有什么区别？→ 本质相同：消息表即业务表，差别在出库方式（轮询 vs CDC tail 日志）（见「推荐方案」）[1][3]
- 为什么 Debezium 用 aggregatetype 路由、aggregateid 做 key？→ 同一聚合的事件落同一分区保序（见「推荐方案」）[3]
- Temporal 的 executions 为什么用 blob 存整个状态？→ 减少行数与 join、shard 化写路径，重放即恢复（见「推荐方案」）[4]
- Saga 和 TCC / 2PC 的区别？→ 补偿 vs 资源预留 vs 全局锁；2PC 在微服务间不可行（见「方案对比」）[2]
- 消费端为什么要幂等？→ relay 至少一次投递必然可能重发（见「关键流程」）[1]
- Outbox 和事务性任务队列（如 River）的关系？→ 都是把「写业务 + 发异步」并进一个本地事务，差别在出库的是事件还是任务（判断：见 `references/scenarios/task-queue.md`）[1][3]

- 2PC 为什么在微服务间不可行？→ 跨资源协调者单点加阻塞，「2PC is not an option」是模式文档的第一性论断 [2]
- Debezium 的 outbox 表要按业务建索引吗？→ 只按 relay 读取路径建，它是出库队列不是业务表（判断）[3]
- Temporal 的 next_event_id 起什么作用？→ 定位事件历史的写入进度（见「推荐方案」）[4]
- current_executions 和 executions 为什么分开？→ 前者是 workflow 的「当前 run」指针，后者按 run 存历史（见「推荐方案」）[4]
- 协同式 Saga 的步骤顺序怎么保证？→ 事件链没有中央顺序，靠消息分区内保序加业务状态机（判断）[2]
- 引擎选型除存储外还看什么？→ 人工节点、版本迁移、可视化与社区节奏，都是长期成本（判断）
- Outbox 轮询和 CDC 的延迟差多少量级？→ 轮询秒级、tail 日志毫秒级（判断，机制对比见 [1][3]）
- Camunda 和 Flowable 怎么选？→ 同承 Activiti 血统、表结构高度同源，看社区版本节奏与团队存量（判断，同源性见 [5][6]）
- 补偿失败导致最终不一致怎么办？→ 落人工干预流程，Saga 只承诺「尽力最终一致」，不承诺自动收敛（判断）[2]
- 消息和任务能不能共用一张 outbox 表？→ 路由与消费语义不同，分表更清晰（判断）
- 引擎按事件历史重放会重复执行副作用吗？→ 重放只恢复状态，外部副作用（调用下游）必须幂等（判断，哲学见 [4]）
- TCC 的 Cancel 和 Saga 的补偿一样吗？→ TCC 取消的是资源预留，Saga 回滚的是已提交的本地事务（判断，对比见 [2]）

- 监听业务表 binlog 和 outbox 表有什么区别？→ 监听业务表会把行变更当事件，语义耦合且难挂事件元数据（判断，模式动机见 [1]）
- Temporal 的 visibility 是什么？→ 供查询的执行列表存储，schema 目录含独立的 elasticsearch visibility schema（判断，见 [4]）
- Saga 每一步都要配 Outbox 吗？→ 是，每步「更新 + 发事件」的原子性都靠它（见「关键流程」）[2]

## 来源

- [1] [doc] microservices.io《Transactional outbox》（Chris Richardson 维护的模式目录，站点版权所有）。https://microservices.io/patterns/data/transactional-outbox.html
- [2] [doc] microservices.io《Saga》（Chris Richardson）。协同式/编排式定义、补偿与隔离性缺失。https://microservices.io/patterns/data/saga.html
- [3] [doc] Debezium 官方文档《Outbox Event Router》https://debezium.io/documentation/reference/stable/transformations/outbox-event-router.html ；仓库 debezium/debezium，Apache-2.0，https://github.com/debezium/debezium
- [4] [oss] temporalio/temporal，MIT。schema 在 `schema/mysql/v8/temporal/schema.sql`（另有 cassandra/postgresql/sqlite 与 versioned 增量迁移目录）。https://github.com/temporalio/temporal
- [5] [oss] camunda/camunda-bpm-platform，Apache-2.0。建表 SQL 在 `engine/src/main/resources/org/camunda/bpm/engine/db/create/activiti.mysql.create.engine.sql`。https://github.com/camunda/camunda-bpm-platform
- [6] [oss] flowable/flowable-engine，Apache-2.0。建表 SQL 在 `modules/flowable-engine/src/main/resources/org/flowable/db/create/flowable.mysql.create.engine.sql`。https://github.com/flowable/flowable-engine

## 延伸阅读

- 专栏《从0开始学微服务》
- 专栏《深入浅出分布式技术原理》
