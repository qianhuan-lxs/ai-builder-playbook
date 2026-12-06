# litellm 表结构：插件与技能市场

> 控制面的表由 Prisma schema（litellm/proxy/schema.prisma，PostgreSQL）声明、迁移 SQL 落库，ClickHouse 的流水表由 Rust crate 的迁移 SQL 建；本文件逐列照录源码定义，由 `scripts/extract/ai-gateway-litellm.mjs` 提取，不做概括。 [1]

> 基线：BerriAI/litellm @ 8a9378c（MIT；`litellm/enterprise/` 目录按 BerriAI Enterprise 许可单独授权，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 6 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **表名与列名**：表名＝Prisma model 名，混合大小写（迁移 `litellm/proxy-extras/litellm_proxy_extras/migrations/20250326162113_baseline/migration.sql:2` 以 `CREATE TABLE "LiteLLM_BudgetTable"` 证实）；列名＝字段名，`@map("…")` 覆盖（本仓库只有 `created_at` / `updated_at` / `deleted_at` 等少数列带 @map）。`@ignore` 字段 Prisma 不建列，实际列由手写迁移补建（`20261203170000_add_lens_user_privacy/migration.sql:4-5`）。
- **类型**：照录 Prisma 写法；`?`＝可空（不写即 NOT NULL），`[]`＝Postgres 数组。与 PostgreSQL 类型的对应以迁移 SQL 为准：String→TEXT、Int→INTEGER、BigInt→BIGINT、Float→DOUBLE PRECISION、Boolean→BOOLEAN、DateTime→TIMESTAMP(3)、Json→JSONB、Bytes→BYTEA。`@client.VarChar(n)` / `@client.Timestamptz(3)` 在这个仓库同样写进数据库，成为 VARCHAR(n) / TIMESTAMPTZ(3)（`litellm/proxy/schema.prisma:2538` 与 `20261109013000_add_alerts/migration.sql:5`）。一点 Prisma 行为要留意：schema 不带 `?` 的标量列表（`String[]`）迁移建成**可空** `TEXT[]`（`20250326162113_baseline/migration.sql:82`），「非空」只在 schema 层成立。
- **枚举列**：类型是 enum 名（JobStatus、ScheduledJobRunStatus、AccountingDeliveryState），落库为同名 PG 枚举类型，成员见 schema 的 enum 块与迁移的 `CREATE TYPE`。
- **约束与默认值**：主键（`@id` / `@@id`）、唯一（`@unique` / `@@unique`）、默认值照录 `@default(…)`，`autoincrement()` 标「自增」；`@updatedAt` 的列由 Prisma 在创建/更新时写时间。外键列在 `@relation(fields: […])` 里声明；删除/更新动作照迁移 SQL 照录，更新一律 CASCADE 时只写删除动作。
- **索引**：`@@index` / `@@unique` 未起名时由 Prisma 生成 `<表>_<列…>_idx` / `<表>_<列…>_key`，本文件的名字逐条与迁移账本核对后照录；`(sort: Desc)` 降序、`type: Gin` 为 GIN 索引。部分索引 schema 表达不了，只存在于迁移（LiteLLM_ShadowEvalJob 的「一次活跃任务」部分唯一索引）。另有 8 个请求日志索引不进迁移——`CREATE INDEX` 会锁写、`CONCURRENTLY` 在分区父表上被拒——由迁移任务或首个 proxy 在迁移后并发建（`litellm/proxy-extras/litellm_proxy_extras/request_log_indexes.py:1-7`），名字与派生规则一致，索引明细里单独标注。
- **关联字段（不建列）**：Prisma 的关系字段只是导航；持有 `fields:` 的一侧才有外键列，数组侧是反向关系。
- **ClickHouse `spend_logs`**：列照录 Rust crate 迁移（`0006` 建表，`0014`/`0015`/`0016` 三条 ALTER），列顺序含 `ADD COLUMN … AFTER` 的定位；SQL 里的 `{database}` 是部署时的库名占位符。

## LiteLLM_ClaudeCodePluginTable

来源：`litellm/proxy/schema.prisma:1949-1967`（Prisma model `LiteLLM_ClaudeCodePluginTable`），11 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `name` | `name` | `String` | — | 非空；唯一 | `LiteLLM_ClaudeCodePluginTable_name_key`（唯一） |
| `version` | `version` | `String?` | — | — | — |
| `description` | `description` | `String?` | — | — | — |
| `manifest_json` | `manifest_json` | `String?` | — | — | — |
| `files_json` | `files_json` | `String?` | — | 默认 `"{}"` | — |
| `enabled` | `enabled` | `Boolean` | — | 非空；默认 `true` | — |
| `created_at` | `created_at` | `DateTime?` | — | 默认 `now()` | — |
| `updated_at` | `updated_at` | `DateTime?` | — | 默认 `now()`；自动记录更新时间 | — |
| `created_by` | `created_by` | `String?` | — | — | — |
| `anonymous_download_count` | `anonymous_download_count` | `BigInt` | — | 非空；默认 `0` | — |

关联字段（不建列）：

- `uploaded_archive LiteLLM_ClaudeCodePluginUpload?`：@relation，反向关系，不建列。
- `versions LiteLLM_ClaudeCodePluginVersion[]`：@relation，反向关系，不建列。
- `downloads LiteLLM_ClaudeCodePluginDownload[]`：@relation，反向关系，不建列。

## LiteLLM_ClaudeCodePluginVersion

来源：`litellm/proxy/schema.prisma:1969-1983`（Prisma model `LiteLLM_ClaudeCodePluginVersion`），9 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `plugin_id` | `plugin_id` | `String` | — | 非空；外键 → `LiteLLM_ClaudeCodePluginTable.id`（删除 CASCADE） | `LiteLLM_ClaudeCodePluginVersion_plugin_id_version_key`（唯一，复合） `LiteLLM_ClaudeCodePluginVersion_plugin_id_published_at_idx`（复合） |
| `version` | `version` | `String?` | — | — | `LiteLLM_ClaudeCodePluginVersion_plugin_id_version_key`（唯一，复合） |
| `description` | `description` | `String?` | — | — | — |
| `manifest_json` | `manifest_json` | `String?` | — | — | — |
| `published_at` | `published_at` | `DateTime?` | — | — | `LiteLLM_ClaudeCodePluginVersion_plugin_id_published_at_idx`（复合） |
| `published_by` | `published_by` | `String?` | — | — | — |
| `archive_available` | `archive_available` | `Boolean` | — | 非空；默认 `false` | — |
| `content` | `content` | `Bytes?` | — | — | — |

索引明细：

- `LiteLLM_ClaudeCodePluginVersion_plugin_id_version_key`：唯一；列：`plugin_id`、`version`（顺序）。
- `LiteLLM_ClaudeCodePluginVersion_plugin_id_published_at_idx`：列：`plugin_id`、`published_at`（顺序）。

关联字段（不建列）：

- `plugin LiteLLM_ClaudeCodePluginTable`：@relation，外键列 `plugin_id` → `LiteLLM_ClaudeCodePluginTable.id`（删除 CASCADE）。

## LiteLLM_ClaudeCodePluginDownload

来源：`litellm/proxy/schema.prisma:2008-2023`（Prisma model `LiteLLM_ClaudeCodePluginDownload`），11 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `BigInt` | — | 主键；自增；非空 | `LiteLLM_ClaudeCodePluginDownload_plugin_id_id_idx`（复合） |
| `plugin_id` | `plugin_id` | `String` | — | 非空；外键 → `LiteLLM_ClaudeCodePluginTable.id`（删除 CASCADE） | `LiteLLM_ClaudeCodePluginDownload_plugin_id_id_idx`（复合） |
| `downloaded_at` | `downloaded_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `version` | `version` | `String?` | — | — | — |
| `digest` | `digest` | `String` | — | 非空 | — |
| `authenticated` | `authenticated` | `Boolean` | — | 非空 | — |
| `user_id` | `user_id` | `String?` | — | — | — |
| `user_email` | `user_email` | `String?` | — | — | — |
| `key_alias` | `key_alias` | `String?` | — | — | — |
| `team_id` | `team_id` | `String?` | — | — | — |
| `team_alias` | `team_alias` | `String?` | — | — | — |

索引明细：

- `LiteLLM_ClaudeCodePluginDownload_plugin_id_id_idx`：列：`plugin_id`、`id`（顺序）。

关联字段（不建列）：

- `plugin LiteLLM_ClaudeCodePluginTable`：@relation，外键列 `plugin_id` → `LiteLLM_ClaudeCodePluginTable.id`（删除 CASCADE）。

## LiteLLM_ClaudeCodePluginUpload

来源：`litellm/proxy/schema.prisma:2025-2029`（Prisma model `LiteLLM_ClaudeCodePluginUpload`），2 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `plugin_name` | `plugin_name` | `String` | — | 主键；非空；外键 → `LiteLLM_ClaudeCodePluginTable.name`（删除 CASCADE） | — |
| `content` | `content` | `Bytes` | — | 非空 | — |

关联字段（不建列）：

- `plugin LiteLLM_ClaudeCodePluginTable`：@relation，外键列 `plugin_name` → `LiteLLM_ClaudeCodePluginTable.name`（删除 CASCADE）。

## LiteLLM_SkillSubmission

来源：`litellm/proxy/schema.prisma:1986-2006`（Prisma model `LiteLLM_SkillSubmission`），14 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空；默认 `uuid()` | `LiteLLM_SkillSubmission_submitted_by_created_at_id_idx`（复合，降序） `LiteLLM_SkillSubmission_submitted_by_status_created_at_id_idx`（复合，降序） `LiteLLM_SkillSubmission_status_created_at_id_idx`（复合，降序） `LiteLLM_SkillSubmission_created_at_id_idx`（复合，降序） |
| `plugin_name` | `plugin_name` | `String` | — | 非空 | — |
| `operation` | `operation` | `String` | — | 非空 | — |
| `status` | `status` | `String` | — | 非空；默认 `"pending_review"` | `LiteLLM_SkillSubmission_submitted_by_status_created_at_id_idx`（复合，降序） `LiteLLM_SkillSubmission_status_created_at_id_idx`（复合，降序） |
| `proposal_json` | `proposal_json` | `String` | — | 非空 | — |
| `archive_content` | `archive_content` | `Bytes?` | — | — | — |
| `submitted_by` | `submitted_by` | `String` | — | 非空 | `LiteLLM_SkillSubmission_submitted_by_created_at_id_idx`（复合，降序） `LiteLLM_SkillSubmission_submitted_by_status_created_at_id_idx`（复合，降序） |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | `LiteLLM_SkillSubmission_submitted_by_created_at_id_idx`（复合，降序） `LiteLLM_SkillSubmission_submitted_by_status_created_at_id_idx`（复合，降序） `LiteLLM_SkillSubmission_status_created_at_id_idx`（复合，降序） `LiteLLM_SkillSubmission_created_at_id_idx`（复合，降序） |
| `base_plugin_id` | `base_plugin_id` | `String?` | — | — | — |
| `base_updated_at` | `base_updated_at` | `DateTime?` | — | — | — |
| `reviewed_by` | `reviewed_by` | `String?` | — | — | — |
| `reviewed_at` | `reviewed_at` | `DateTime?` | — | — | — |
| `rejection_reason` | `rejection_reason` | `String?` | — | — | — |
| `scan_json` | `scan_json` | `String?` | — | — | — |

索引明细：

- `LiteLLM_SkillSubmission_submitted_by_created_at_id_idx`：列：`submitted_by`、`created_at`、`id`（顺序）；降序：`created_at`、`id`。
- `LiteLLM_SkillSubmission_submitted_by_status_created_at_id_idx`：列：`submitted_by`、`status`、`created_at`、`id`（顺序）；降序：`created_at`、`id`。
- `LiteLLM_SkillSubmission_status_created_at_id_idx`：列：`status`、`created_at`、`id`（顺序）；降序：`created_at`、`id`。
- `LiteLLM_SkillSubmission_created_at_id_idx`：列：`created_at`、`id`（顺序）；降序：`created_at`、`id`。

## LiteLLM_SkillsTable

来源：`litellm/proxy/schema.prisma:1842-1857`（Prisma model `LiteLLM_SkillsTable`），14 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `skill_id` | `skill_id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `display_title` | `display_title` | `String?` | — | — | — |
| `description` | `description` | `String?` | — | — | — |
| `instructions` | `instructions` | `String?` | — | — | — |
| `source` | `source` | `String` | — | 非空；默认 `"custom"` | — |
| `latest_version` | `latest_version` | `String?` | — | — | — |
| `file_content` | `file_content` | `Bytes?` | — | — | — |
| `file_name` | `file_name` | `String?` | — | — | — |
| `file_type` | `file_type` | `String?` | — | — | — |
| `metadata` | `metadata` | `Json?` | — | 默认 `"{}"` | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `created_by` | `created_by` | `String?` | — | — | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；默认 `now()`；自动记录更新时间 | — |
| `updated_by` | `updated_by` | `String?` | — | — | — |

## 来源

- [1] [oss] BerriAI/litellm（MIT；`litellm/enterprise/` 目录为 BerriAI Enterprise 商业许可）commit `8a9378c`：主表定义在 `litellm/proxy/schema.prisma`（2569 行；与 `litellm/schema.prisma`、`litellm/proxy-extras/litellm_proxy_extras/schema.prisma` 逐字相同），各表「来源」行给出 model 所在文件与行号。索引名、外键与删除/更新动作、部分索引与 CHECK 约束，对照 `litellm/proxy-extras/litellm_proxy_extras/migrations/`（276 个迁移）的 SQL 核实；索引/唯一约束默认名 `<表>_<列…>_idx` / `<表>_<列…>_key` 的规则以该迁移账本验证。ClickHouse `spend_logs` 在 `litellm/rust/crates/spend-clickhouse/migrations/`。
