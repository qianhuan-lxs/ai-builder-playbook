# Chatwoot 子域深读：报表事件与预聚合（3 张表 + 服务层）

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/reporting-rollup.md](schema/reporting-rollup.md)。

覆盖表：reporting_events、reporting_events_rollups，以及写路径服务 `app/services/reporting_events/`（rollup_service.rb、backfill_service.rb、event_metric_registry.rb）。audits 表属通用审计，只在全景带过。全文路径相对快照根目录；`schema.rb` 指 `db/schema.rb`。基线：chatwoot/chatwoot @ c9204f1（快照经 GitHub tarball 获取）。

## 1. 子域要解决的业务问题

客服报表要按「账号 × 坐席 × 收件箱」维度回答几十个指标（首次回复时长、解决时长、会话数、CSAT 分布……），事件源是 reporting_events 大表——每次会话状态变化、每次回复都写事件。实时聚合在大租户（百万级事件/月）不可持续。解法是事件流 + 按日预聚合双轨：写入时顺手累加聚合行，报表读路径经 feature flag 切到聚合表。营业时间折算（跨时区的工作时间统计）在写入时算好，读路径不再 JOIN 营业时间表。

覆盖表只有两张（reporting_events、reporting_events_rollups），但这条子域的精华一半在服务层——`app/services/reporting_events/` 下的 rollup_service、backfill_service 与 event_metric_registry 决定了事件如何变成聚合。通用审计表 audits 属于「变更审计」子域，在全景带过、不进本篇。一句话概括这条子域的设计立场：**事件表是唯一真相且只写不查性价比较低，聚合表是可重建的缓存，两者靠唯一键 upsert 与回填服务衔接**。

## 2. 实体与关系

```mermaid
erDiagram
    accounts ||--o{ reporting_events : ""
    accounts ||--o{ reporting_events_rollups : ""
    reporting_events ||--o| reporting_events_rollups : "事件累加到聚合行"
```

聚合行的维度是多态键 `dimension_type`/`dimension_id`（account/agent/inbox），指标是字符串 `metric`——一条聚合行 = 「某账号某天某维度某指标的 count 与 sum」。

## 3. 每张表的非显然列、约束与索引

### rollup_service.rb 服务层方法速查

| 方法 | 职责 | 出处 |
| --- | --- | --- |
| `perform(reporting_event)` | 类入口：new + perform | `rollup_service.rb:4-6` |
| `rollup_enabled?` | 账号有有效报表时区才聚合；flag 只控读路径的注释在此 | `rollup_service.rb:19-25` |
| `event_date` | 事件按账号报表时区落到当地日期 | `rollup_service.rb:35-37` |
| `dimensions` | account/agent/inbox 三维度哈希 | `rollup_service.rb:39-44` |
| `build_rollup_rows` | 按维度 × 指标集展开候选行，维度空则跳过 | `rollup_service.rb:46-53` |
| `upsert_rollups(rows)` | `upsert_all(unique_by: 五列, on_duplicate: 累加 SQL)` 单语句原子累加 | `rollup_service.rb:55-58` |

### reporting_events（`schema.rb:1678-1699`）

- `name`（事件名）+ `value` float：事件即「名称-数值」二元组（如 conversation_resolved + 3600.0 秒），指标语义在注册表（`app/services/reporting_events/event_metric_registry.rb`，文件存在、未逐行读）不在 schema。
- `value_in_business_hours` float：营业时间折算值在写入时算好成列——读路径不再需要 working_hours 表 JOIN 与时区换算。
- `event_start_time`/`event_end_time`：事件区间的原始起止（如会话从创建到解决的墙钟时间），折算依据留痕。
- 维度列直接平铺：`inbox_id`/`user_id`/`conversation_id` 各一列（事件粒度固定为账号-收件箱-坐席-会话四元组），不像聚合表那样用多态键——写入路径窄。
- 三组复合索引按报表查询设计（`schema.rb:1690-1692`）：`(account_id,created_at)`、`(account_id,name,created_at)`、`(account_id,name,inbox_id,created_at)`——第三个索引名 `index_reporting_events_for_response_distribution` 直接写用途（回复时长分布）。判断：事件表的索引清单就是报表需求清单。
- 除主键与上述索引外，事件表没有 updated_at 参与的更新路径——事件是只追加的（insert-only），这是它能长期保持写性能的原因。判断：与 conversations.cached_label_list 的写路径反范式相对照，报表事件选择「只写不改」，两者取的都是自己读写比例下的最优。

### reporting_events_rollups（`schema.rb:1701-1715`）

- 唯一键五列：`(account_id, date, dimension_type, dimension_id, metric)`——一条聚合行的完整身份。
- `count`/`sum_value`/`sum_value_business_hours` 三个聚合值列：count 与 sum 分列，均值读时除。
- `date` 是 `t.date`：按账号的报表时区把事件的 created_at 落到「当地日期」再聚合（见第 4 节）。
- 两条覆盖索引（`schema.rb:1713-1714`）：`index_rollup_summary` `(account_id, dimension_type, date)`（拉一个维度全部指标）与 `index_rollup_timeseries` `(account_id, metric, date)`（拉一个指标的时间序列）——两种报表读法各一条。
- 规模估算：一个 100 坐席、5 个收件箱的账号，每天产生约 (1 + 100 + 5) × 指标数 行聚合——聚合表比事件表小 3-5 个数量级（判断，按维度组合数推算）。

### 与 audits 表的分工

audits（`schema.rb:269-293`）是面向「谁改了什么」的变更审计（audited_changes JSONB 存字段级 diff、version 序号、request_uuid 串联请求），reporting_events 是面向「业务发生了什么」的度量事件（名称-数值-维度）。两套都是只追加表，但索引方向不同：audits 按审计主体五向索引（`schema.rb:287-292`），events 按报表口径三向索引。判断：「变更审计」与「度量事件」分开建表是正确的——它们的写触发点（ORM 回调 vs 业务动作）、查询主体（追责 vs 趋势）、保留策略都不同，合表会在两边都别扭。

### 写路径服务 rollup_service.rb

- 事件落库后同步触发：`upsert_all`（`unique_by` 对齐五列唯一键，`on_duplicate` 用 SQL 累加表达式）——单语句原子累加，无读改写竞态（`app/services/reporting_events/rollup_service.rb:52-58` 附近，upsert_rollups 方法）。
- 维度展开：account、agent、inbox 三个维度各生成一行（`build_rollup_rows`，维度为空跳过）；指标集由 `EventMetricRegistry.metrics_for(event)` 决定。
- 时区取日：`event_date = created_at.in_time_zone(账号报表时区).to_date`（`rollup_service.rb:35-37`）——同一天的定义因租户而异，聚合键带租户是必然。
- 读写路径切换：feature flag 只控制读路径，写入全量收集（`rollup_service.rb:19-25` 注释：not gated by feature flag, soft toggle）——切换读路径前先积累数据，回滚即时。
- `app/services/reporting_events/backfill_service.rb`（文件存在，未逐行读）：历史事件回填聚合。

## 4. 状态机与不变量

- 聚合行没有状态机——它是纯累加的事实行。不变量「同一 (account,date,dimension,metric) 至多一行」由五列唯一键保证，累加由 upsert 的 on_duplicate SQL 保证原子。
- 不变量「rollup 数据完整性弱于事件流」：写入顺序是事件先、聚合后（同一事务或紧随其后，代码未逐行读），失败时聚合行缺失——由 backfill_service 补。判断：这是「事件流为真相、聚合为缓存」的单向关系，聚合行可随时重建。
- 报表读路径的 flag 切换是运行态开关，不落 schema。

### 一条事件聚合行的一生（worked example）

1. 一个会话在 2026-03-05（账号时区 America/Sao_Paulo）被解决，耗时 5400 秒。
2. 落一行 reporting_events：`name='conversation_resolved'`、`value=5400.0`、`value_in_business_hours=3240.0`（营业时间折算在写入时算好）、四元组维度列填齐（`schema.rb:1678-1699`）。
3. RollupService 同步触发：按 account、agent、inbox 三个维度各生成候选行，指标集由 EventMetricRegistry 给出（`rollup_service.rb:33-49`）。
4. 三次 `upsert_all`（`unique_by` 五列、`on_duplicate` 累加）：account 维度行 `(账号,2026-03-05,account,账号id,conversation_resolved)` 的 count+1、sum_value+5400、sum_value_business_hours+3240；agent、inbox 维度同理（`rollup_service.rb:52-58`）。
5. 报表读路径若已切到 rollup：首页直接按 `index_rollup_summary` 取该账号当月所有聚合行做除法；趋势图按 `index_rollup_timeseries` 取单指标序列。
6. 若聚合行损坏或时区变更：backfill_service 从 reporting_events 重放重建（文件存在，行为未逐行读）。

## 5. 典型查询与支撑索引

| 查询 | 索引 | 出处 |
| --- | --- | --- |
| 报表首页：某账号某天的全指标 | rollups index_rollup_summary (account_id,dimension_type,date) | `schema.rb:1713` |
| 趋势图：某指标 30 天时间序列 | rollups index_rollup_timeseries (account_id,metric,date) | `schema.rb:1714` |
| 聚合行累加 upsert | rollups 五列唯一键 | `schema.rb:1712` |
| 分布报表：回复时长分布（旧路径扫事件） | reporting_events (account_id,name,inbox_id,created_at) | `schema.rb:1692` |
| 按账号时间段扫事件 | reporting_events (account_id,created_at) | `schema.rb:1690` |
| 单指标历史聚合（旧路径） | reporting_events (account_id,name,created_at) | `schema.rb:1691` |
| 坐维度报表：某坐席某天全部指标 | rollups 五列唯一键前缀 (account_id,date,dimension_type,dimension_id) | `schema.rb:1712` |
| 事件回放/审计：某会话产生了哪些事件 | reporting_events.conversation_id 单列索引 | `schema.rb:1694` |

### 与「实时扫事件」旧路径的对比

| 维度 | 实时扫 reporting_events | 读 reporting_events_rollups |
| --- | --- | --- |
| 延迟 | 实时但随事件量线性劣化 | 事件落库即新鲜（同步累加） |
| 索引需求 | 每个报表维度一组复合索引 | 三条固定索引 |
| 时区正确性 | 每次查询都要按账号时区重算 | 聚合时定死，查询免算 |
| 数据体积 | 事件全量 | 日期×维度×指标组合数（小 3-5 个数量级） |
| 可重建性 | 是真相源 | 可由事件重放重建 |

## 6. 取舍与坑

- **预聚合写入在事件落库时同步完成**：比定时批聚合（T+1）实时性好，代价是事件写入路径多了 3 次 upsert（三维度）。事件写入量极大时可以把聚合改为队列异步，但报表实时性下降——Chatwoot 选择同步，说明其报表新鲜度要求高于写路径延迟预算。
- **维度用多态键（dimension_type/dimension_id）而不是三组独立列**：加维度（如 team）不用改表；代价是唯一键宽、索引大。事件表反而用平铺维度列——同一条事件链路上「写入窄、聚合宽」是合理的双向取舍。
- **时区取日必须在写入时定死**：聚到「账号当地日期」后再改时区，聚合行无法重分布——只能按新时区 backfill。照搬前确认报表时区策略是租户级稳定配置。
- **value_in_business_hours 写入时折算**：营业时间规则变更后，历史值的折算口径就锁死在旧规则上。可以接受（审计上更真实），但产品要意识到「营业时间规则修改不追溯」。
- **feature flag 只控读路径**：让新旧报表路径可以灰度切换且随时回滚。照搬要点：聚合表必须先全量积累再切读，切换逻辑与数据积累解耦。
- **事件表的三组复合索引会随报表需求增长**：每加一个新维度的分布报表就要一条新索引——判断：事件量到一定规模后，应停加事件索引、全部走 rollup 路径，让事件表回归「只写不查的真相源」。
- **均值不要入库**：rollups 只存 count 与 sum，均值读时相除——预存均值会让「重算分母」变成不可能（分母变了均值错）。照搬时守住「只聚合可加性指标」这条线；百分位数之类的不可加指标应留在事件流或外置分析系统（Chatwoot 把分布类报表留在事件路径，索引 `index_reporting_events_for_response_distribution` 即为此，`schema.rb:1692`）。
- **维度为空就跳过该维度聚合**：`build_rollup_rows` 里 agent/inbox 为 nil 的事件不生成对应聚合行（`rollup_service.rb:46-53`）——聚合键不允许 NULL 维度，避免了「NULL 维度行」这种特殊语义。照搬要点：事件缺失维度时宁可少聚合（由事件路径兜底），不要造 NULL 键。
- **`upsert_all` 的 `unique_by` 必须与唯一键完全一致**：五列唯一键是 upsert 原子性的前提；照搬 Postgres 时注意 ON CONFLICT 的推断列必须命中唯一索引，否则会插入重复行。
- **读路径切换的回滚成本**：flag 只控读路径意味着切回旧路径零数据迁移——旧路径的索引仍在维护。代价是过渡期两套索引都占内存/磁盘；全量切换后应规划旧索引的下线迁移（未见对应迁移，进未核实）。
- **聚合表没有外键**：rollups 的 dimension_id 不引用 agents/inboxes 表——维度是「当时的事实」，坐席删除后历史聚合行必须保留（否则历史报表缺数字）。事件表的维度列同样无外键（`schema.rb:1682-1684`，可空整型）。判断：分析型表不加外键是刻意为之，与业务表的级联删除形成对照。
- **backfill 的幂等前提是聚合行可重放**：sum 类指标重放前必须清零重建（而不是在旧值上累加），否则回填会翻倍。backfill_service 的具体实现未读（进未核实），照搬时这是第一个要验证的语义。
- **同一子域的两张表、一条链路**：读懂这条子域只需要回答三个问题——事件在哪生成（业务动作）、聚合在哪累加（事件落库后的同步 upsert）、报表在哪读（flag 决定事件路径或聚合路径）；schema 与服务层分别给出前两个答案，第三个在应用层（未读控制器，进未核实）。

### reporting_events 列速查

| 列 | 形态 | 意图 | 出处 |
| --- | --- | --- | --- |
| name + value | 字符串 + float | 事件即「名称-数值」二元组 | `schema.rb:1679-1680` |
| account_id / inbox_id / user_id / conversation_id | 平铺维度四列 | 事件粒度固定，写入路径窄 | `schema.rb:1681-1684` |
| value_in_business_hours | float | 营业时间折算在写入时完成 | `schema.rb:1687` |
| event_start_time / event_end_time | 可空时间 | 折算依据的原始区间 | `schema.rb:1688-1689` |
| 三组复合索引 | (account,created_at) 族 | 索引清单即报表清单 | `schema.rb:1690-1692` |

### reporting_events_rollups 列速查

| 列 | 形态 | 意图 | 出处 |
| --- | --- | --- | --- |
| account_id + date | 整型 + date | 租户内按当地日期聚合 | `schema.rb:1702-1703` |
| dimension_type + dimension_id | 多态键 | account/agent/inbox 可扩展维度 | `schema.rb:1704-1705` |
| metric | 字符串 | 指标名，语义在注册表 | `schema.rb:1706` |
| count / sum_value / sum_value_business_hours | 三聚合列 | 只存可加指标，均值读时除 | `schema.rb:1707-1709` |
| 五列唯一键 + 两条覆盖索引 | 唯一/summary/timeseries | upsert 原子性与两种读法 | `schema.rb:1712-1714` |

## 来源

- [oss] chatwoot/chatwoot @ c9204f1，主体 MIT Expat + `enterprise/` 目录专有 Enterprise License。快照经 GitHub tarball 获取；本文 `schema.rb` 指 `db/schema.rb`，行号以实际读到的文件内容为准。
- 服务层证据：`app/services/reporting_events/rollup_service.rb`（完整读过前 60 行与 upsert 方法）；`backfill_service.rb`、`event_metric_registry.rb` 仅确认文件存在，未逐行读。

## 未核实

- rollup_service.rb 的 upsert `on_duplicate` SQL 表达式的精确写法只读到方法签名与注释层级，未逐字符核对 SQL 文本。
- event_metric_registry.rb 的指标注册结构与指标清单未读。
- backfill_service.rb 的回填粒度（按账号？按时间段？）未读。
- 读写路径 feature flag 的具体名称与默认值未读配置代码。
- reporting_events 的写入触发点（model callback / subscriber）未读代码，仅从 rollup_service 的入口推断为「事件落库后调用」。
- 事件表的数据保留策略未读到（开源版调度任务中未见清理 job）。
