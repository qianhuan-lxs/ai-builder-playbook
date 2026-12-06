# LiteLLM 子域深读：预算、流水与聚合

> 本篇涉及的 2 个子域，每张表的全部字段分别见 [schema/budget-spend.md](schema/budget-spend.md)、[schema/spend-and-aggregates.md](schema/spend-and-aggregates.md)。

子域范围：预算 4 张 + 流水与聚合 26 张（Postgres 侧；ClickHouse `spend_logs` 与视图一并讲）。证据基于快照 commit `8a9378c` [1]，`路径:行号` 相对快照根目录。

## 1. 子域要解决的业务问题

每一次 LLM 调用都要：留一笔可对账的流水、更新若干个实体的花费计数、判一次预算窗口是否超限、并最终产出按天/按维度的账单。约束是：判预算在调用热路径上（毫秒级），而流水写入是低价值高吞吐（可延迟、可批量）；多 pod 部署下计数不能各算各的。

## 2. 实体与关系

```mermaid
erDiagram
    LiteLLM_SpendLogs ||--o{ LiteLLM_BudgetWindowSpend : "窗口滚动"
    LiteLLM_VerificationToken ||--o{ LiteLLM_SpendLogs : "产生流水"
    LiteLLM_DailyUserSpend ||--|| LiteLLM_SpendLogs : "按天卷积"
    LiteLLM_BudgetTable ||--o{ LiteLLM_VerificationToken : "复用预算"
    LiteLLM_DailyTeamSpend }o--|| LiteLLM_TeamTable : "团队日账"
    LiteLLM_SpendLogs }o--|| LiteLLM_DailyGlobalSpend : "全局日账"
```

## 3. 每张表的非显然列、约束与索引

### LiteLLM_SpendLogs（`schema.prisma:936-979`）

- `request_id` 主键：一次请求一行天然幂等；重试聚合的批量成本用 `BATCH_COST_REQUEST_ID_SUFFIX` 类后缀区分（写入侧常量引用见 `litellm/proxy/db/db_spend_update_writer.py:33`）。
- `api_key` 存哈希（939 注释明示「Not the actual Virtual Key」）；`end_user`、`team_id/organization_id` 冗余到流水行——**流水自包含**，查账不需要 join 实体表。
- 模型五列：`model`（请求用名）/`model_id`（库内 id）/`model_group`（公开组名）/`custom_llm_provider`/`api_base`（上游地址）——对账与故障定位各取所需（948-952）。
- `messages/response Json` 可全量存 prompt 与响应（可选开关），`metadata Json` 存 project_id 等归集信息，`request_tags Json` 标签数组，`proxy_server_request Json` 原始请求（962-969）。
- `status/error` 类列与 `request_duration_ms/completionStartTime` 延迟分解（946-947）；`cache_hit/cache_key`（955-956）记录缓存命中——网关自己的缓存计费口径；`requester_ip_address`（961）、`session_id`（964）、`mcp_namespaced_tool_name/billing_agent_id/agent_id`（966-968）——工具与 Agent 维度直接进流水，不用等聚合表。
- `created_at/updated_at`（971-972）：流水也有更新语义（事后回填 status/cost 等），不是纯 append-only——ClickHouse 侧用 ReplacingMergeTree(end_time) 正好消化这种「同 key 后写覆盖」。
- 六条索引：startTime、(startTime, request_id)、end_user、session_id、litellm_call_id、(api_key, startTime)（973-978）。

### LiteLLM_BudgetWindowSpend（`schema.prisma:981-991`）

- 三元组复合主键 (entity_type, entity_id, window_duration) + window_start + spend：一个「主体×窗口」一行。
- 写入是**条件滚动 upsert**（`litellm/proxy/db/budget_window_spend_writer.py:44-58`）：同窗口累加增量、窗口翻篇直接取新值、window_start 取 GREATEST；首次播种读一次 SpendLogs 并扣除本次待入账增量（不重不漏，注释 1-10）。用 Raw SQL 因为 Prisma 查询构建器表达不了条件滚。
- 该表替换的是「每次判预算实时 SUM(SpendLogs)」（注释引用 issue #35766）——预聚合消灭热路径聚合的典型。

### LiteLLM_Daily 系列（16 张，`schema.prisma:1109-1751`）

以 `LiteLLM_DailyUserSpend`（1109-1147）与 `LiteLLM_DailyTeamSpend`（1356-1394）为代表：

- **七维唯一键**：`@@unique([user_id, date, api_key, model, custom_llm_provider, mcp_namespaced_tool_name, endpoint])`——聚合粒度精确到「人×天×key×模型×供应商×工具×端点」，任何维度组合的账单都是一次索引点查（1139）。
- 计数列全部 BigInt 默认 0、可累加：prompt/completion/cache_read/cache_creation tokens、api_requests/successful/failed/total_response_time_ms/timed_requests——均延迟=total_response_time_ms/timed_requests。
- 省费列组：`compression_savings_spend/prompt_caching_savings_spend/gateway_injected_caching_savings_spend/autorouter_savings_spend`——「网关帮你省了多少钱」是产品指标，落成账单列。
- 特殊成员：`DailyGlobalSpend` 是 key-free 卷积表（1160 注释），id 用 uuid、无实体列；`DailyTagSpend` 带 request_id 列（1399，其余没有——各表列不齐平）；`DailyCustomerMemberSpend` 的 id 用**有界哈希身份**防止长 ID 超索引条目（写入侧注释 `litellm/proxy/db/daily_spend_bulk_upsert.py:29-32`）；`ProviderDailyBilledSpend` 存供应商侧账单快照用于对账，`scope` 列区分账单口径（1149-1157）；`DailyModelUsage/DailyGatewayRequests/DailyGatewayFailedRequests/DailyRequestErrors` 把「模型健康度」从花费账单里拆出来单独成表（1680-1751）——失败请求不进花费聚合而进错误聚合，两种报表互不污染。
- 写入：**一批一语句**的 `INSERT ... ON CONFLICT DO UPDATE`，docstring 明确动机——几百条独立语句对同一批热行各持行锁，会拖垮副本回放；合并后语句数与持锁窗口同时下降（`daily_spend_bulk_upsert.py:1-7`）。
- 索引：每表 (entity_id, date) + date + api_key + model 等 5-7 条，账单页的各过滤维度各一条。

### 预算对象的挂接清单（`schema.prisma:15-31,55-62`）

- BudgetTable 头部的关系声明逐行列出了挂接主体：apps/app_groups/customer orgs/teams/members（含 override）/keys/end_users/tags/model_access_groups/team/org membership——共 12 组关系，其中客户层级的成员与团队还分「基础预算」与「覆盖预算」两组关系。
- 判断：把挂接清单写全的意义是「预算复用」可审计——一行预算被谁引用，schema 即文档；删预算行时这些引用的 onDelete 策略（多数无显式声明，Prisma 默认 Restrict）决定先解绑才能删。

### TeamAIToolSpend 的窗口列（`schema.prisma:1030-1041`）

- `window_spend/window_end`：团队×工具的花费自带窗口滚动，与 BudgetWindowSpend 同思想但直接长在实体域表上；`max_budget/default_member_max_budget/budget_duration` 三列让「工具预算」独立于 token 预算体系——工具调用（如搜索、代码执行）按次计费，与 token 计费并行。

### LiteLLM_BudgetTable（`schema.prisma:13-63`）

- 预算与限速同表：max/soft_budget、tpm/rpm/tpd_limit、max_parallel_requests；每模型覆盖 `model_max_budget/model_tpm_limit/model_rpm_limit Json`。
- 周期语义：`budget_duration`（"30d" 字符串）+ `budget_reset_at` + `budget_reset_count`；`cap_policy`、`budget_limits Json`、`temp_budget_increase/temp_budget_expiry` 临时提额、`allowed_models` 成员模型范围。
- 一行挂多主体（55-62 的关系列表）：org/project/key/end_user/tag/model_access_group/team/org membership 都可引用同一预算行。
- `budget_limits Json`（44）与 `model_max_budget Json`（40）并存——前者按模型的预算限制，后者是逐模型预算字典，语义接近、字段双轨，判断：演进中的覆盖关系要在读取代码里确认。

### 专项索引与投递表

- `SpendLogGuardrailIndex/SpendLogToolIndex`（`schema.prisma:1645-1667`）：流水表的二级索引表（Postgres 单表二级索引多了写放大，把低频维度拆出去）。
- `SpendLogDelivery`（2503 起）：流水向外部系统投递的记录，列未读。
- `TeamAIToolSpend/TeamMemberAIToolSpend`（1030-1054）：团队/成员×工具的花费与限额，窗口列 window_spend/window_end 与 BudgetWindowSpend 同思路但落实体域表。

### ClickHouse `spend_logs`（`litellm/rust/crates/spend-clickhouse/migrations/0006_spend_logs.sql`）

- 列结构与 PG 流水对齐但按分析库优化：`call_type/team_id/model/model_group/custom_llm_provider/status` 用 LowCardinality(String)，`metadata/messages/response` 用 `String CODEC(ZSTD(3))`（34-36）。
- 点查维度（response_id/trace_id）用 bloom_filter 数据跳索引（38-40），后续迁移补 litellm_call_id/request_id/provider_request_id 的 bloom 索引（0015、0016）。
- 引擎：`ReplacingMergeTree(end_time)` + `PARTITION BY toYYYYMM(start_time)` + `ORDER BY (team_id, start_time, request_id)`（41-44）——按团队+时间的查询是主形态，同 key 去重以 end_time 最新为准。
- `TTL start_time + {retention_days} DAY`（0007）；`spend` 改 Nullable(Float64) 容忍算不出价的调用（0014，"unknown cost"）。
- 写入默认走 Rust 桥接（`litellm/proxy/db/rust_spend_log_writer.py:26-31`，`use_spend_logs_ledger` 默认开启）。

### 写入链路（读侧代码确认的三段式）

- **缓冲**：spend 增量先入 Redis 更新缓冲（多 pod 共享，防死锁），`REDIS_SPEND_LOGS_BUFFER_KEY` 与各 Daily 维度各有独立缓冲键（`litellm/proxy/db/db_transaction_queue/redis_update_buffer.py:1-5,15-33`）。
- **聚合提交**：统一 writer 从缓冲读增量、按实体聚合后批量落库（`litellm/proxy/db/db_spend_update_writer.py:1-6`）。
- **语句整形**：流水 flush 按字节+行数双预算拆语句（Prisma 引擎 RSS 高水位问题）；Daily flush 合并为单条多行 upsert（`spend_log_batching.py:1-19`、`daily_spend_bulk_upsert.py:1-7`）。
- **计数器冷启动**：Redis 计数丢失时从 DB 重播种（singleflight 锁 + 有界 LRU 锁表，`spend_counter_reseed.py:1-10`）——预算判定不信任本 pod 内存。

### 保留与清理

- 未分区路径：预算化批删——常量组含批大小、批间退避秒数、批超时、连续失败熔断阈值、单轮时间预算、剩余计数上限、大小检查间隔（`litellm/proxy/db/db_transaction_queue/spend_log_cleanup.py:12-25`）——清理对在线库的冲击被逐项参数化。
- 分区路径：`litellm/scripts/db/partition_spend_logs.sql:118-120` 建 RANGE 分区主表（含 pdefault 默认分区，147），`174` 行动态预建分区；配套 `unpartition_spend_logs.sql` 提供回退（脚本目录清单确认）。
- ClickHouse：TTL 按保留天数自动淘汰（`0007_spend_logs_ttl.sql:1`），无需清理任务。

### 视图（`litellm/proxy/db/create_views.py`）

- `LiteLLM_VerificationTokenView`：key 与 team/project 的预算限速 join 成宽视图（78-95）。
- `MonthlyGlobalSpend`：近 30 天按天 SUM(spend)（102-121）；`Last30dKeysBySpend/Last30dModelsBySpend/Last30dTopEndUsersSpend/MonthlyGlobalSpendPerKey/PerUserPerKey/DailyTagSpend` 同族。
- 创建是幂等的：先探针查询、报「不存在」才建；建时若「另一副本已建」视为成功——多副本启动竞态不中断其余视图创建（23-33）。

## 4. 状态机与不变量

- 三层记账不变量：流水是事实源（source of truth）；实体 spend 计数与 Daily 聚合都是派生值，允许落后「一个 flush 周期」——`budget_window_spend_writer.py:9-10` 注释明示「与它替代的 SpendLogs 聚合有同样的滞后」。
- 预算重置：budget_duration 到点由后台扫描（走 VerificationToken (budget_reset_at, expires) 索引）清 spend、推 reset_at、增 reset_count；total_spend 不动。
- 计数器一致性：Redis 计数过期/缺失时从权威 DB 重播种，per-counter singleflight 锁压并发，且明确不信本 pod 缓存（多 pod 下会绕预算）（`litellm/proxy/db/spend_counter_reseed.py:1-10`）。
- 流水保留：PG 侧未启用分区时走预算化批删（批大小/退避/熔断/时间预算常量，`litellm/proxy/db/db_transaction_queue/spend_log_cleanup.py:12-25`）；启用分区后按月 DROP TABLE（`spend_logs_partition_manager.py:1-13`）。

## 5. 典型查询与支撑索引

| 查询 | 索引/机制 | 证据 |
| --- | --- | --- |
| 判预算窗口 | BudgetWindowSpend 复合主键点查 | `schema.prisma:990` |
| key 账单（按时间） | SpendLogs (api_key, startTime) | `schema.prisma:978` |
| 会话/调用追踪 | session_id、litellm_call_id 索引 | `schema.prisma:976-977` |
| 日账单页 | Daily 表 (entity_id, date) 等索引 | `schema.prisma:1388-1393` |
| 全局日报 | MonthlyGlobalSpend 视图（聚合 SpendLogs） | `create_views.py:102-121` |
| ClickHouse 按团队+时间分析 | ORDER BY (team_id, start_time, request_id) | `0006_spend_logs.sql:43` |
| ClickHouse 按 trace/call 查 | bloom_filter 索引 | `0006_spend_logs.sql:38-40`；`0015` |
| 供应商账单对账 | ProviderDailyBilledSpend @@id(provider, date) | `schema.prisma:1156` |
| 团队×工具限额判读 | TeamAIToolSpend @@id(team_id, tool_id) + window 列 | `schema.prisma:1030-1041` |
| 按护栏查流水 | SpendLogGuardrailIndex 二级索引表 | `schema.prisma:1645` 起 |
| 视图启动自建 | 探针查询 + create_view_tolerating_race | `create_views.py:23-33` |
| 模型健康度报表 | DailyModelUsage / DailyGatewayRequests / DailyRequestErrors 各表 | `schema.prisma:1680-1751` |
| 缓存命中计费 | SpendLogs.cache_hit / cache_key | `schema.prisma:955-956` |
| 护栏成本分摊 | SpendLogs 端 guardrail_share_of_spend 写入（writer import 可见） | `db_spend_update_writer.py:36` |
| 客户成员日账 | DailyCustomerMemberSpend 有界哈希 id 累积 | `daily_spend_bulk_upsert.py:29-32` |

## 6. 取舍与坑

1. **三层记账**（流水/计数器/日聚合）是计量系统的通用骨架；坑是三层的同步全靠异步 flush，实时对账必须读流水，账单页必须接受滞后——两层口径差要在产品里显式说明。
2. **条件滚动 upsert**（BudgetWindowSpend）是窗口计数的正确姿势；坑是它依赖 Postgres 方言（ON CONFLICT + 条件 SET），换数据库要重写。
3. **合并 upsert 语句**解决的是「行锁持有窗口」而不是「语句数」本身——如果用 MySQL/其他库，行锁行为不同，收益要重测。
4. **Prisma 引擎内存地板**（spend_log_batching.py 的 151MB→25MB 实测）是 ORM 应用少见的性能坑：问题不在数据库而在查询引擎进程的分配器行为；照搬「按字节+行数双预算拆语句」对任何大 payload 批写都有效。
5. **PG 与 ClickHouse 双写**分工明确（事务内记账 vs 分析），但双写一致性未在 schema 层保证——投递记录（SpendLogDelivery）暗示了补偿路径，细节未读。
6. **Daily 表维度键七列**在维度取值多时会产生大量窄行与 upsert 热点；维度裁剪（endpoint/tool 进键）是产品决策不是技术必然，照搬前先数自己的维度基数。
7. **「省了多少钱」是账单列**：compression/prompt_caching/autorouter savings 各占一列——把产品价值直接做成可累加指标，报表页零计算；这是计量系统的产品化思维，不只是工程。
8. **分区是可选项、双路径并存**：清理任务先探测表是否已分区再选路径（partition manager 注释 8-13），未分区的存量部署不受影响；配套 unpartition 脚本说明分区决策可逆——照搬时要同时交付两条路径，否则升级即绑架。
9. **流水行允许更新**（updated_at + 事后回填 status）与 ClickHouse 的 ReplacingMergeTree 去重互为因果：PG 侧 UPDATE 一行，CH 侧插入同 key 新版本由引擎收敛——跨库复制方案要按引擎的去重语义设计写入方式，不能把 PG 的 UPDATE 原样翻译过去。
10. **预算判读的三级数据源**：Redis 计数（热）→ BudgetWindowSpend 行（窗口）→ SpendLogs 聚合（兜底播种）——同一预算问题在三层都有答案，一致性由「都从流水派生」保证；任何一层修数都要回到流水层重算。
11. **护栏成本是流水分摊不是独立账单**：写入侧按 `guardrail_share_of_spend` 把护栏成本按比例记进流水（`db_spend_update_writer.py:36` import 可见）——不单独建护栏流水表，账单维度靠 DailyGuardrail* 聚合表呈现。

## 来源

- [1] [oss] BerriAI/litellm @ commit `8a9378c`，快照经 GitHub tarball 获取；许可证见快照 `LICENSE`（MIT，enterprise 目录除外）。

## 未核实

- 流水写入到 ClickHouse 的完整链路（Rust crate `src/` 未读）与 PG/CH 双写的一致性补偿（SpendLogDelivery 列未读）。
- Daily 聚合的调度周期与失败重试（writer 常量定义未展开）。
- `LiteLLM_DailyTagSpend` 带 request_id 而其他 Daily 表不带的原因（推测与按标签回查明细有关，未读到说明）。
- `budget_limits` 与 `model_max_budget` 两个字段在读取侧的优先级。
- ClickHouse 部署形态（独立集群/托管）与保留期默认值。
