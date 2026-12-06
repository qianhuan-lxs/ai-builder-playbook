# litellm 表结构：平台运维与配置

> 控制面的表由 Prisma schema（litellm/proxy/schema.prisma，PostgreSQL）声明、迁移 SQL 落库，ClickHouse 的流水表由 Rust crate 的迁移 SQL 建；本文件逐列照录源码定义，由 `scripts/extract/ai-gateway-litellm.mjs` 提取，不做概括。 [1]

> 基线：BerriAI/litellm @ 8a9378c（MIT；`litellm/enterprise/` 目录按 BerriAI Enterprise 许可单独授权，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 11 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **表名与列名**：表名＝Prisma model 名，混合大小写（迁移 `litellm/proxy-extras/litellm_proxy_extras/migrations/20250326162113_baseline/migration.sql:2` 以 `CREATE TABLE "LiteLLM_BudgetTable"` 证实）；列名＝字段名，`@map("…")` 覆盖（本仓库只有 `created_at` / `updated_at` / `deleted_at` 等少数列带 @map）。`@ignore` 字段 Prisma 不建列，实际列由手写迁移补建（`20261203170000_add_lens_user_privacy/migration.sql:4-5`）。
- **类型**：照录 Prisma 写法；`?`＝可空（不写即 NOT NULL），`[]`＝Postgres 数组。与 PostgreSQL 类型的对应以迁移 SQL 为准：String→TEXT、Int→INTEGER、BigInt→BIGINT、Float→DOUBLE PRECISION、Boolean→BOOLEAN、DateTime→TIMESTAMP(3)、Json→JSONB、Bytes→BYTEA。`@client.VarChar(n)` / `@client.Timestamptz(3)` 在这个仓库同样写进数据库，成为 VARCHAR(n) / TIMESTAMPTZ(3)（`litellm/proxy/schema.prisma:2538` 与 `20261109013000_add_alerts/migration.sql:5`）。一点 Prisma 行为要留意：schema 不带 `?` 的标量列表（`String[]`）迁移建成**可空** `TEXT[]`（`20250326162113_baseline/migration.sql:82`），「非空」只在 schema 层成立。
- **枚举列**：类型是 enum 名（JobStatus、ScheduledJobRunStatus、AccountingDeliveryState），落库为同名 PG 枚举类型，成员见 schema 的 enum 块与迁移的 `CREATE TYPE`。
- **约束与默认值**：主键（`@id` / `@@id`）、唯一（`@unique` / `@@unique`）、默认值照录 `@default(…)`，`autoincrement()` 标「自增」；`@updatedAt` 的列由 Prisma 在创建/更新时写时间。外键列在 `@relation(fields: […])` 里声明；删除/更新动作照迁移 SQL 照录，更新一律 CASCADE 时只写删除动作。
- **索引**：`@@index` / `@@unique` 未起名时由 Prisma 生成 `<表>_<列…>_idx` / `<表>_<列…>_key`，本文件的名字逐条与迁移账本核对后照录；`(sort: Desc)` 降序、`type: Gin` 为 GIN 索引。部分索引 schema 表达不了，只存在于迁移（LiteLLM_ShadowEvalJob 的「一次活跃任务」部分唯一索引）。另有 8 个请求日志索引不进迁移——`CREATE INDEX` 会锁写、`CONCURRENTLY` 在分区父表上被拒——由迁移任务或首个 proxy 在迁移后并发建（`litellm/proxy-extras/litellm_proxy_extras/request_log_indexes.py:1-7`），名字与派生规则一致，索引明细里单独标注。
- **关联字段（不建列）**：Prisma 的关系字段只是导航；持有 `fields:` 的一侧才有外键列，数组侧是反向关系。
- **ClickHouse `spend_logs`**：列照录 Rust crate 迁移（`0006` 建表，`0014`/`0015`/`0016` 三条 ALTER），列顺序含 `ADD COLUMN … AFTER` 的定位；SQL 里的 `{database}` 是部署时的库名占位符。

## LiteLLM_Config

来源：`litellm/proxy/schema.prisma:928-933`（Prisma model `LiteLLM_Config`），4 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `param_name` | `param_name` | `String` | — | 主键；非空 | — |
| `param_value` | `param_value` | `Json?` | — | — | — |
| `last_run_at` | `last_run_at` | `DateTime?` | — | — | — |
| `reload_revision` | `reload_revision` | `BigInt` | — | 非空；默认 `0` | — |

## LiteLLM_SSOConfig

来源：`litellm/proxy/schema.prisma:1799-1804`（Prisma model `LiteLLM_SSOConfig`），4 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空；默认 `"sso_config"` | — |
| `sso_settings` | `sso_settings` | `Json` | — | 非空 | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；自动记录更新时间 | — |

## LiteLLM_CacheConfig

来源：`litellm/proxy/schema.prisma:1818-1823`（Prisma model `LiteLLM_CacheConfig`），4 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空；默认 `"cache_config"` | — |
| `cache_settings` | `cache_settings` | `Json` | — | 非空 | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；自动记录更新时间 | — |

## LiteLLM_UISettings

来源：`litellm/proxy/schema.prisma:1826-1831`（Prisma model `LiteLLM_UISettings`），4 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空；默认 `"ui_settings"` | — |
| `ui_settings` | `ui_settings` | `Json` | — | 非空 | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；自动记录更新时间 | — |

## LiteLLM_ConfigOverrides

来源：`litellm/proxy/schema.prisma:1834-1839`（Prisma model `LiteLLM_ConfigOverrides`），4 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `config_type` | `config_type` | `String` | — | 主键；非空 | — |
| `config_value` | `config_value` | `Json` | — | 非空 | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；自动记录更新时间 | — |

## LiteLLM_ProxyWorkerHeartbeat

来源：`litellm/proxy/schema.prisma:1442-1447`（Prisma model `LiteLLM_ProxyWorkerHeartbeat`），4 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `worker_id` | `worker_id` | `String` | — | 主键；非空 | — |
| `hostname` | `hostname` | `String` | — | 非空 | — |
| `started_at` | `started_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `last_heartbeat_at` | `last_heartbeat_at` | `DateTime` | — | 非空；默认 `now()` | — |

## LiteLLM_CronJob

来源：`litellm/proxy/schema.prisma:1450-1456`（Prisma model `LiteLLM_CronJob`），5 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `cronjob_id` | `cronjob_id` | `String` | — | 主键；非空；默认 `cuid()` | — |
| `pod_id` | `pod_id` | `String` | — | 非空 | — |
| `status` | `status` | `JobStatus` | — | 非空；默认 `INACTIVE` | — |
| `last_updated` | `last_updated` | `DateTime` | — | 非空；默认 `now()` | — |
| `ttl` | `ttl` | `DateTime` | — | 非空 | — |

## LiteLLM_ScheduledJobRun

来源：`litellm/proxy/schema.prisma:1463-1478`（Prisma model `LiteLLM_ScheduledJobRun`），11 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `job_name` | `job_name` | `String` | — | 非空 | `LiteLLM_ScheduledJobRun_job_name_status_idx`（复合） |
| `lock_group` | `lock_group` | `String` | — | 非空 | `LiteLLM_ScheduledJobRun_lock_group_status_idx`（复合） |
| `schedule` | `schedule` | `String` | — | 非空 | — |
| `scheduled_for` | `scheduled_for` | `DateTime` | `@client.Timestamptz(3)` | 非空 | — |
| `status` | `status` | `ScheduledJobRunStatus` | — | 非空；默认 `PENDING` | `LiteLLM_ScheduledJobRun_job_name_status_idx`（复合） `LiteLLM_ScheduledJobRun_lock_group_status_idx`（复合） |
| `claimed_by` | `claimed_by` | `String?` | — | — | — |
| `claimed_at` | `claimed_at` | `DateTime?` | `@client.Timestamptz(3)` | — | — |
| `lease_expires_at` | `lease_expires_at` | `DateTime?` | `@client.Timestamptz(3)` | — | — |
| `finished_at` | `finished_at` | `DateTime?` | `@client.Timestamptz(3)` | — | — |
| `created_at` | `created_at` | `DateTime` | `@client.Timestamptz(3)` | 非空；默认 `now()` | — |

索引明细：

- `LiteLLM_ScheduledJobRun_job_name_status_idx`：列：`job_name`、`status`（顺序）。
- `LiteLLM_ScheduledJobRun_lock_group_status_idx`：列：`lock_group`、`status`（顺序）。

## LiteLLM_Alert

来源：`litellm/proxy/schema.prisma:2536-2551`（Prisma model `LiteLLM_Alert`），12 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `BigInt` | — | 主键；自增；非空 | `LiteLLM_Alert_status_id_idx`（复合） |
| `detection_key` | `detection_key` | `String` | `@client.VarChar(64)` | 非空；唯一 | `LiteLLM_Alert_detection_key_key`（唯一） |
| `type` | `type` | `String` | `@client.VarChar(32)` | 非空 | — |
| `resource_type` | `resource_type` | `String` | `@client.VarChar(16)` | 非空 | — |
| `resource_id` | `resource_id` | `String` | `@client.VarChar(1024)` | 非空 | — |
| `status` | `status` | `String` | `@client.VarChar(16)` | 非空；默认 `"open"` | `LiteLLM_Alert_status_id_idx`（复合） |
| `window_start` | `window_start` | `DateTime` | — | 非空 | — |
| `window_end` | `window_end` | `DateTime` | — | 非空 | — |
| `evidence` | `evidence` | `Json` | — | 非空 | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；默认 `now()`；自动记录更新时间 | — |
| `updated_by` | `updated_by` | `String?` | `@client.VarChar(1024)` | — | — |

索引明细：

- `LiteLLM_Alert_status_id_idx`：列：`status`、`id`（顺序）。
- 检查 `CHECK ("status" IN ('open', 'resolved', 'dismissed'))`（仅迁移：`litellm/proxy-extras/litellm_proxy_extras/migrations/20261109013000_add_alerts/migration.sql:3-19`）。
- 检查 `CHECK ("window_end" > "window_start")`（仅迁移：`litellm/proxy-extras/litellm_proxy_extras/migrations/20261109013000_add_alerts/migration.sql:3-19`）。
- 检查 `CHECK (octet_length("evidence"::text) <= 8192)`（仅迁移：`litellm/proxy-extras/litellm_proxy_extras/migrations/20261109013000_add_alerts/migration.sql:3-19`）。

## LiteLLM_PerformanceAlertState

来源：`litellm/proxy/schema.prisma:2553-2569`（Prisma model `LiteLLM_PerformanceAlertState`），15 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `enabled` | `enabled` | `Boolean` | — | 非空；默认 `true` | — |
| `alerts_used` | `alerts_used` | `Int?` | — | — | — |
| `id` | `id` | `Int` | — | 主键；非空 | — |
| `owner` | `owner` | `String` | `@client.VarChar(32)` | 非空 | — |
| `next_run_at` | `next_run_at` | `DateTime` | `@client.Timestamptz(3)` | 非空 | — |
| `day` | `day` | `String?` | `@client.VarChar(10)` | — | — |
| `scope` | `scope` | `String?` | `@client.VarChar(16)` | — | — |
| `resume_after` | `resume_after` | `String` | `@client.VarChar(1024)` | 非空；默认 `""` | — |
| `wrapped` | `wrapped` | `Boolean` | — | 非空；默认 `false` | — |
| `checked` | `checked` | `Int` | — | 非空；默认 `0` | — |
| `skipped` | `skipped` | `Int` | — | 非空；默认 `0` | — |
| `start_scope` | `start_scope` | `String?` | `@client.VarChar(16)` | — | — |
| `start_after` | `start_after` | `String` | `@client.VarChar(1024)` | 非空；默认 `""` | — |
| `completed_at` | `completed_at` | `DateTime?` | — | — | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；默认 `now()`；自动记录更新时间 | — |

## LiteLLM_HealthCheckTable

来源：`litellm/proxy/schema.prisma:1767-1786`（Prisma model `LiteLLM_HealthCheckTable`），13 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `health_check_id` | `health_check_id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `model_name` | `model_name` | `String` | — | 非空 | `LiteLLM_HealthCheckTable_model_name_idx` `LiteLLM_HealthCheckTable_model_id_model_name_checked_at_idx`（复合，降序） |
| `model_id` | `model_id` | `String?` | — | — | `LiteLLM_HealthCheckTable_model_id_model_name_checked_at_idx`（复合，降序） |
| `status` | `status` | `String` | — | 非空 | `LiteLLM_HealthCheckTable_status_idx` |
| `healthy_count` | `healthy_count` | `Int` | — | 非空；默认 `0` | — |
| `unhealthy_count` | `unhealthy_count` | `Int` | — | 非空；默认 `0` | — |
| `error_message` | `error_message` | `String?` | — | — | — |
| `response_time_ms` | `response_time_ms` | `Float?` | — | — | — |
| `details` | `details` | `Json?` | — | — | — |
| `checked_by` | `checked_by` | `String?` | — | — | — |
| `checked_at` | `checked_at` | `DateTime` | — | 非空；默认 `now()` | `LiteLLM_HealthCheckTable_checked_at_idx` `LiteLLM_HealthCheckTable_model_id_model_name_checked_at_idx`（复合，降序） |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；自动记录更新时间 | — |

索引明细：

- `LiteLLM_HealthCheckTable_model_id_model_name_checked_at_idx`：列：`model_id`、`model_name`、`checked_at`（顺序）；降序：`checked_at`。

## 来源

- [1] [oss] BerriAI/litellm（MIT；`litellm/enterprise/` 目录为 BerriAI Enterprise 商业许可）commit `8a9378c`：主表定义在 `litellm/proxy/schema.prisma`（2569 行；与 `litellm/schema.prisma`、`litellm/proxy-extras/litellm_proxy_extras/schema.prisma` 逐字相同），各表「来源」行给出 model 所在文件与行号。索引名、外键与删除/更新动作、部分索引与 CHECK 约束，对照 `litellm/proxy-extras/litellm_proxy_extras/migrations/`（276 个迁移）的 SQL 核实；索引/唯一约束默认名 `<表>_<列…>_idx` / `<表>_<列…>_key` 的规则以该迁移账本验证。ClickHouse `spend_logs` 在 `litellm/rust/crates/spend-clickhouse/migrations/`。
