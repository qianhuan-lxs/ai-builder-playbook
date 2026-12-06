# litellm 表结构：可观测（Lens 与遥测）

> 控制面的表由 Prisma schema（litellm/proxy/schema.prisma，PostgreSQL）声明、迁移 SQL 落库，ClickHouse 的流水表由 Rust crate 的迁移 SQL 建；本文件逐列照录源码定义，由 `scripts/extract/ai-gateway-litellm.mjs` 提取，不做概括。 [1]

> 基线：BerriAI/litellm @ 8a9378c（MIT；`litellm/enterprise/` 目录按 BerriAI Enterprise 许可单独授权，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 9 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **表名与列名**：表名＝Prisma model 名，混合大小写（迁移 `litellm/proxy-extras/litellm_proxy_extras/migrations/20250326162113_baseline/migration.sql:2` 以 `CREATE TABLE "LiteLLM_BudgetTable"` 证实）；列名＝字段名，`@map("…")` 覆盖（本仓库只有 `created_at` / `updated_at` / `deleted_at` 等少数列带 @map）。`@ignore` 字段 Prisma 不建列，实际列由手写迁移补建（`20261203170000_add_lens_user_privacy/migration.sql:4-5`）。
- **类型**：照录 Prisma 写法；`?`＝可空（不写即 NOT NULL），`[]`＝Postgres 数组。与 PostgreSQL 类型的对应以迁移 SQL 为准：String→TEXT、Int→INTEGER、BigInt→BIGINT、Float→DOUBLE PRECISION、Boolean→BOOLEAN、DateTime→TIMESTAMP(3)、Json→JSONB、Bytes→BYTEA。`@client.VarChar(n)` / `@client.Timestamptz(3)` 在这个仓库同样写进数据库，成为 VARCHAR(n) / TIMESTAMPTZ(3)（`litellm/proxy/schema.prisma:2538` 与 `20261109013000_add_alerts/migration.sql:5`）。一点 Prisma 行为要留意：schema 不带 `?` 的标量列表（`String[]`）迁移建成**可空** `TEXT[]`（`20250326162113_baseline/migration.sql:82`），「非空」只在 schema 层成立。
- **枚举列**：类型是 enum 名（JobStatus、ScheduledJobRunStatus、AccountingDeliveryState），落库为同名 PG 枚举类型，成员见 schema 的 enum 块与迁移的 `CREATE TYPE`。
- **约束与默认值**：主键（`@id` / `@@id`）、唯一（`@unique` / `@@unique`）、默认值照录 `@default(…)`，`autoincrement()` 标「自增」；`@updatedAt` 的列由 Prisma 在创建/更新时写时间。外键列在 `@relation(fields: […])` 里声明；删除/更新动作照迁移 SQL 照录，更新一律 CASCADE 时只写删除动作。
- **索引**：`@@index` / `@@unique` 未起名时由 Prisma 生成 `<表>_<列…>_idx` / `<表>_<列…>_key`，本文件的名字逐条与迁移账本核对后照录；`(sort: Desc)` 降序、`type: Gin` 为 GIN 索引。部分索引 schema 表达不了，只存在于迁移（LiteLLM_ShadowEvalJob 的「一次活跃任务」部分唯一索引）。另有 8 个请求日志索引不进迁移——`CREATE INDEX` 会锁写、`CONCURRENTLY` 在分区父表上被拒——由迁移任务或首个 proxy 在迁移后并发建（`litellm/proxy-extras/litellm_proxy_extras/request_log_indexes.py:1-7`），名字与派生规则一致，索引明细里单独标注。
- **关联字段（不建列）**：Prisma 的关系字段只是导航；持有 `fields:` 的一侧才有外键列，数组侧是反向关系。
- **ClickHouse `spend_logs`**：列照录 Rust crate 迁移（`0006` 建表，`0014`/`0015`/`0016` 三条 ALTER），列顺序含 `ADD COLUMN … AFTER` 的定位；SQL 里的 `{database}` 是部署时的库名占位符。

## LiteLLM_Lens

来源：`litellm/proxy/schema.prisma:2420-2428`（Prisma model `LiteLLM_Lens`），4 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空 | — |
| `version` | `version` | `Int` | — | 非空；默认 `0` | — |
| `data` | `data` | `Json` | — | 非空 | — |
| `due_at` | `due_at` | `DateTime?` | — | 默认 `dbgenerated("'1970-01-01 00:00:00'::timestamp without time zone")` | `LiteLLM_Lens_due_at_idx` |

索引明细：

- `LiteLLM_Lens_jobs_idx`：列：`(data->'jobs') jsonb_path_ops`（表达式）（仅迁移：`litellm/proxy-extras/litellm_proxy_extras/migrations/20261005230100_lens_current_findings_index/migration.sql:1-2`）。

关联字段（不建列）：

- `reviews LiteLLM_LensReview[]`：@relation，反向关系，不建列。

## LiteLLM_LensRun

来源：`litellm/proxy/schema.prisma:2430-2437`（Prisma model `LiteLLM_LensRun`），4 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空 | — |
| `lens_id` | `lens_id` | `String` | — | 非空 | `LiteLLM_LensRun_lens_id_created_at_idx`（复合） |
| `created_at` | `created_at` | `DateTime` | — | 非空 | `LiteLLM_LensRun_lens_id_created_at_idx`（复合） |
| `data` | `data` | `Json` | — | 非空 | — |

索引明细：

- `LiteLLM_LensRun_lens_id_created_at_idx`：列：`lens_id`、`created_at`（顺序）。
- `LiteLLM_LensRun_completed_executions_idx`：列：`(data->'sample'->'executions') jsonb_path_ops`（表达式）；条件 `data->>'status'='completed'`（仅迁移：`litellm/proxy-extras/litellm_proxy_extras/migrations/20261005230000_lens_trace_findings_indexes/migration.sql:1-3`）。

## LiteLLM_LensReview

来源：`litellm/proxy/schema.prisma:2439-2447`（Prisma model `LiteLLM_LensReview`），4 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `lens_id` | `lens_id` | `String` | — | 主键；非空；外键 → `LiteLLM_Lens.id`（删除 CASCADE，更新 NO ACTION） | — |
| `criteria_key` | `criteria_key` | `String` | — | 主键；非空 | — |
| `execution_id` | `execution_id` | `String` | — | 主键；非空 | — |
| `data` | `data` | `Json` | — | 非空 | — |

索引明细：

- `LiteLLM_LensReview_pkey`（主键）：列：`lens_id`、`criteria_key`、`execution_id`（顺序）。

关联字段（不建列）：

- `lens LiteLLM_Lens`：@relation，外键列 `lens_id` → `LiteLLM_Lens.id`（删除 CASCADE）。

## LiteLLM_LensWorker

来源：`litellm/proxy/schema.prisma:2449-2453`（Prisma model `LiteLLM_LensWorker`），3 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空 | — |
| `token_hash` | `token_hash` | `String` | — | 非空；唯一 | `LiteLLM_LensWorker_token_hash_key`（唯一） |
| `data` | `data` | `Json` | — | 非空 | — |

索引明细：

- `LiteLLM_LensWorker_active_scope_idx`：列：`(data->'scope') jsonb_path_ops`（表达式）；条件 `data @> '{"revoked": false}'::jsonb`（仅迁移：`litellm/proxy-extras/litellm_proxy_extras/migrations/20261002220000_lens_worker_scope_index/migration.sql:1-3`）。

## LiteLLM_LensIngestionKey

来源：`litellm/proxy/schema.prisma:2455-2458`（Prisma model `LiteLLM_LensIngestionKey`），2 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空 | — |
| `data` | `data` | `Json` | — | 非空 | — |

## LiteLLM_LensDataset

来源：`litellm/proxy/schema.prisma:2460-2467`（Prisma model `LiteLLM_LensDataset`），4 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空 | — |
| `revision` | `revision` | `Int` | — | 主键；非空 | — |
| `created_at` | `created_at` | `DateTime` | — | 非空 | — |
| `data` | `data` | `Json` | — | 非空 | — |

索引明细：

- `LiteLLM_LensDataset_pkey`（主键）：列：`id`、`revision`（顺序）。

## LiteLLM_LensSignalConfig

来源：`litellm/proxy/schema.prisma:2469-2472`（Prisma model `LiteLLM_LensSignalConfig`），2 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空 | — |
| `data` | `data` | `Json` | — | 非空 | — |

## LiteLLM_LensTraceSignal

来源：`litellm/proxy/schema.prisma:2474-2484`（Prisma model `LiteLLM_LensTraceSignal`），7 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `trace_id` | `trace_id` | `String` | — | 主键；非空 | — |
| `trace_ref` | `trace_ref` | `String` | — | 主键；非空；默认 `""` | — |
| `config_key` | `config_key` | `String` | — | 非空 | — |
| `span_count` | `span_count` | `Int` | — | 非空 | — |
| `claimed_until` | `claimed_until` | `DateTime?` | — | — | — |
| `classified_at` | `classified_at` | `DateTime?` | — | — | — |
| `data` | `data` | `Json` | — | 非空 | — |

索引明细：

- `LiteLLM_LensTraceSignal_pkey`（主键）：列：`trace_id`、`trace_ref`（顺序）。

## LiteLLM_TelemetryReport

来源：`litellm/proxy/schema.prisma:2486-2495`（Prisma model `LiteLLM_TelemetryReport`），5 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空 | — |
| `window_start` | `window_start` | `Float` | — | 非空 | — |
| `window_end` | `window_end` | `Float` | — | 非空 | `LiteLLM_TelemetryReport_window_end_idx` |
| `report` | `report` | `Json` | — | 非空 | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | `LiteLLM_TelemetryReport_created_at_idx` |

## 来源

- [1] [oss] BerriAI/litellm（MIT；`litellm/enterprise/` 目录为 BerriAI Enterprise 商业许可）commit `8a9378c`：主表定义在 `litellm/proxy/schema.prisma`（2569 行；与 `litellm/schema.prisma`、`litellm/proxy-extras/litellm_proxy_extras/schema.prisma` 逐字相同），各表「来源」行给出 model 所在文件与行号。索引名、外键与删除/更新动作、部分索引与 CHECK 约束，对照 `litellm/proxy-extras/litellm_proxy_extras/migrations/`（276 个迁移）的 SQL 核实；索引/唯一约束默认名 `<表>_<列…>_idx` / `<表>_<列…>_key` 的规则以该迁移账本验证。ClickHouse `spend_logs` 在 `litellm/rust/crates/spend-clickhouse/migrations/`。
