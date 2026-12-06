# litellm 表结构：会话与工作流交互

> 控制面的表由 Prisma schema（litellm/proxy/schema.prisma，PostgreSQL）声明、迁移 SQL 落库，ClickHouse 的流水表由 Rust crate 的迁移 SQL 建；本文件逐列照录源码定义，由 `scripts/extract/ai-gateway-litellm.mjs` 提取，不做概括。 [1]

> 基线：BerriAI/litellm @ 8a9378c（MIT；`litellm/enterprise/` 目录按 BerriAI Enterprise 许可单独授权，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 7 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **表名与列名**：表名＝Prisma model 名，混合大小写（迁移 `litellm/proxy-extras/litellm_proxy_extras/migrations/20250326162113_baseline/migration.sql:2` 以 `CREATE TABLE "LiteLLM_BudgetTable"` 证实）；列名＝字段名，`@map("…")` 覆盖（本仓库只有 `created_at` / `updated_at` / `deleted_at` 等少数列带 @map）。`@ignore` 字段 Prisma 不建列，实际列由手写迁移补建（`20261203170000_add_lens_user_privacy/migration.sql:4-5`）。
- **类型**：照录 Prisma 写法；`?`＝可空（不写即 NOT NULL），`[]`＝Postgres 数组。与 PostgreSQL 类型的对应以迁移 SQL 为准：String→TEXT、Int→INTEGER、BigInt→BIGINT、Float→DOUBLE PRECISION、Boolean→BOOLEAN、DateTime→TIMESTAMP(3)、Json→JSONB、Bytes→BYTEA。`@client.VarChar(n)` / `@client.Timestamptz(3)` 在这个仓库同样写进数据库，成为 VARCHAR(n) / TIMESTAMPTZ(3)（`litellm/proxy/schema.prisma:2538` 与 `20261109013000_add_alerts/migration.sql:5`）。一点 Prisma 行为要留意：schema 不带 `?` 的标量列表（`String[]`）迁移建成**可空** `TEXT[]`（`20250326162113_baseline/migration.sql:82`），「非空」只在 schema 层成立。
- **枚举列**：类型是 enum 名（JobStatus、ScheduledJobRunStatus、AccountingDeliveryState），落库为同名 PG 枚举类型，成员见 schema 的 enum 块与迁移的 `CREATE TYPE`。
- **约束与默认值**：主键（`@id` / `@@id`）、唯一（`@unique` / `@@unique`）、默认值照录 `@default(…)`，`autoincrement()` 标「自增」；`@updatedAt` 的列由 Prisma 在创建/更新时写时间。外键列在 `@relation(fields: […])` 里声明；删除/更新动作照迁移 SQL 照录，更新一律 CASCADE 时只写删除动作。
- **索引**：`@@index` / `@@unique` 未起名时由 Prisma 生成 `<表>_<列…>_idx` / `<表>_<列…>_key`，本文件的名字逐条与迁移账本核对后照录；`(sort: Desc)` 降序、`type: Gin` 为 GIN 索引。部分索引 schema 表达不了，只存在于迁移（LiteLLM_ShadowEvalJob 的「一次活跃任务」部分唯一索引）。另有 8 个请求日志索引不进迁移——`CREATE INDEX` 会锁写、`CONCURRENTLY` 在分区父表上被拒——由迁移任务或首个 proxy 在迁移后并发建（`litellm/proxy-extras/litellm_proxy_extras/request_log_indexes.py:1-7`），名字与派生规则一致，索引明细里单独标注。
- **关联字段（不建列）**：Prisma 的关系字段只是导航；持有 `fields:` 的一侧才有外键列，数组侧是反向关系。
- **ClickHouse `spend_logs`**：列照录 Rust crate 迁移（`0006` 建表，`0014`/`0015`/`0016` 三条 ALTER），列顺序含 `ADD COLUMN … AFTER` 的定位；SQL 里的 `{database}` 是部署时的库名占位符。

## LiteLLM_WorkflowRun

来源：`litellm/proxy/schema.prisma:2327-2346`（Prisma model `LiteLLM_WorkflowRun`），10 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `run_id` | `run_id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `session_id` | `session_id` | `String` | — | 非空；唯一；默认 `uuid()` | `LiteLLM_WorkflowRun_session_id_key`（唯一） `LiteLLM_WorkflowRun_session_id_idx` |
| `workflow_type` | `workflow_type` | `String` | — | 非空 | `LiteLLM_WorkflowRun_workflow_type_status_idx`（复合） |
| `status` | `status` | `String` | — | 非空；默认 `"pending"` | `LiteLLM_WorkflowRun_workflow_type_status_idx`（复合） |
| `created_by` | `created_by` | `String?` | — | — | `LiteLLM_WorkflowRun_created_by_idx` |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | `LiteLLM_WorkflowRun_created_at_idx` |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；自动记录更新时间 | — |
| `input` | `input` | `Json?` | — | — | — |
| `output` | `output` | `Json?` | — | — | — |
| `metadata` | `metadata` | `Json?` | — | — | — |

索引明细：

- `LiteLLM_WorkflowRun_workflow_type_status_idx`：列：`workflow_type`、`status`（顺序）。

关联字段（不建列）：

- `events LiteLLM_WorkflowEvent[]`：@relation，反向关系，不建列。
- `messages LiteLLM_WorkflowMessage[]`：@relation，反向关系，不建列。

## LiteLLM_WorkflowEvent

来源：`litellm/proxy/schema.prisma:2355-2368`（Prisma model `LiteLLM_WorkflowEvent`），7 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `event_id` | `event_id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `run_id` | `run_id` | `String` | — | 非空；外键 → `LiteLLM_WorkflowRun.run_id`（删除 RESTRICT） | `LiteLLM_WorkflowEvent_run_id_sequence_number_key`（唯一，复合） `LiteLLM_WorkflowEvent_run_id_idx` |
| `event_type` | `event_type` | `String` | — | 非空 | — |
| `step_name` | `step_name` | `String` | — | 非空 | — |
| `sequence_number` | `sequence_number` | `Int` | — | 非空 | `LiteLLM_WorkflowEvent_run_id_sequence_number_key`（唯一，复合） |
| `data` | `data` | `Json?` | — | — | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |

索引明细：

- `LiteLLM_WorkflowEvent_run_id_sequence_number_key`：唯一；列：`run_id`、`sequence_number`（顺序）。

关联字段（不建列）：

- `run LiteLLM_WorkflowRun`：@relation，外键列 `run_id` → `LiteLLM_WorkflowRun.run_id`（删除 RESTRICT）。

## LiteLLM_WorkflowMessage

来源：`litellm/proxy/schema.prisma:2373-2386`（Prisma model `LiteLLM_WorkflowMessage`），7 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `message_id` | `message_id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `run_id` | `run_id` | `String` | — | 非空；外键 → `LiteLLM_WorkflowRun.run_id`（删除 RESTRICT） | `LiteLLM_WorkflowMessage_run_id_sequence_number_key`（唯一，复合） `LiteLLM_WorkflowMessage_run_id_idx` |
| `role` | `role` | `String` | — | 非空 | — |
| `content` | `content` | `String` | — | 非空 | — |
| `sequence_number` | `sequence_number` | `Int` | — | 非空 | `LiteLLM_WorkflowMessage_run_id_sequence_number_key`（唯一，复合） |
| `session_id` | `session_id` | `String?` | — | — | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |

索引明细：

- `LiteLLM_WorkflowMessage_run_id_sequence_number_key`：唯一；列：`run_id`、`sequence_number`（顺序）。

关联字段（不建列）：

- `run LiteLLM_WorkflowRun`：@relation，外键列 `run_id` → `LiteLLM_WorkflowRun.run_id`（删除 RESTRICT）。

## LiteLLM_BackgroundInteractionSettlement

来源：`litellm/proxy/schema.prisma:2391-2403`（Prisma model `LiteLLM_BackgroundInteractionSettlement`），8 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `interaction_id` | `interaction_id` | `String` | — | 主键；非空 | — |
| `custom_llm_provider` | `custom_llm_provider` | `String` | — | 非空 | — |
| `create_context` | `create_context` | `Json` | — | 非空 | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `claimed_at` | `claimed_at` | `DateTime?` | — | — | `idx_background_interaction_settlement_claimed_at` |
| `claimed_by` | `claimed_by` | `String?` | — | — | — |
| `settled_at` | `settled_at` | `DateTime?` | — | — | `idx_background_interaction_settlement_settled_at` |
| `outcome` | `outcome` | `String?` | — | — | — |

## LiteLLM_BackgroundResponseSettlement

来源：`litellm/proxy/schema.prisma:2405-2408`（Prisma model `LiteLLM_BackgroundResponseSettlement`），2 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `response_id` | `response_id` | `String` | — | 主键；非空 | — |
| `settled_at` | `settled_at` | `DateTime` | — | 非空；默认 `now()` | — |

## LiteLLM_BackgroundResponseCreator

来源：`litellm/proxy/schema.prisma:2410-2418`（Prisma model `LiteLLM_BackgroundResponseCreator`），5 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `response_id` | `response_id` | `String` | — | 主键；非空 | — |
| `upstream_url` | `upstream_url` | `String` | — | 非空 | — |
| `create_context` | `create_context` | `Json` | — | 非空 | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | `idx_background_response_creator_created_at` |
| `poll_lease_expires_at` | `poll_lease_expires_at` | `DateTime?` | — | — | — |

## LiteLLM_MemoryTable

来源：`litellm/proxy/schema.prisma:2039-2053`（Prisma model `LiteLLM_MemoryTable`），10 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `memory_id` | `memory_id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `key` | `key` | `String` | — | 非空；唯一 | `LiteLLM_MemoryTable_key_key`（唯一） |
| `value` | `value` | `String` | — | 非空 | — |
| `metadata` | `metadata` | `Json?` | — | — | — |
| `user_id` | `user_id` | `String?` | — | — | `LiteLLM_MemoryTable_user_id_idx` |
| `team_id` | `team_id` | `String?` | — | — | `LiteLLM_MemoryTable_team_id_idx` |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `created_by` | `created_by` | `String?` | — | — | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；默认 `now()`；自动记录更新时间 | — |
| `updated_by` | `updated_by` | `String?` | — | — | — |

## 来源

- [1] [oss] BerriAI/litellm（MIT；`litellm/enterprise/` 目录为 BerriAI Enterprise 商业许可）commit `8a9378c`：主表定义在 `litellm/proxy/schema.prisma`（2569 行；与 `litellm/schema.prisma`、`litellm/proxy-extras/litellm_proxy_extras/schema.prisma` 逐字相同），各表「来源」行给出 model 所在文件与行号。索引名、外键与删除/更新动作、部分索引与 CHECK 约束，对照 `litellm/proxy-extras/litellm_proxy_extras/migrations/`（276 个迁移）的 SQL 核实；索引/唯一约束默认名 `<表>_<列…>_idx` / `<表>_<列…>_key` 的规则以该迁移账本验证。ClickHouse `spend_logs` 在 `litellm/rust/crates/spend-clickhouse/migrations/`。
