# litellm 表结构：文件与向量存储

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

## LiteLLM_ManagedFileTable

来源：`litellm/proxy/schema.prisma:1488-1506`（Prisma model `LiteLLM_ManagedFileTable`），12 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `unified_file_id` | `unified_file_id` | `String` | — | 非空；唯一 | `LiteLLM_ManagedFileTable_unified_file_id_key`（唯一） `LiteLLM_ManagedFileTable_unified_file_id_idx` |
| `file_object` | `file_object` | `Json?` | — | — | — |
| `model_mappings` | `model_mappings` | `Json` | — | 非空 | — |
| `flat_model_file_ids` | `flat_model_file_ids` | `String[]` | — | 非空；默认 `[]` | `LiteLLM_ManagedFileTable_flat_model_file_ids_idx`（GIN） |
| `storage_backend` | `storage_backend` | `String?` | — | — | — |
| `storage_url` | `storage_url` | `String?` | — | — | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | `LiteLLM_ManagedFileTable_team_id_created_at_idx`（复合，降序） `LiteLLM_ManagedFileTable_created_by_created_at_idx`（复合，降序） |
| `created_by` | `created_by` | `String?` | — | — | `LiteLLM_ManagedFileTable_created_by_created_at_idx`（复合，降序） |
| `team_id` | `team_id` | `String?` | — | — | `LiteLLM_ManagedFileTable_team_id_created_at_idx`（复合，降序） |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；自动记录更新时间 | — |
| `updated_by` | `updated_by` | `String?` | — | — | — |

索引明细：

- `LiteLLM_ManagedFileTable_flat_model_file_ids_idx`：GIN。
- `LiteLLM_ManagedFileTable_team_id_created_at_idx`：列：`team_id`、`created_at`（顺序）；降序：`created_at`。
- `LiteLLM_ManagedFileTable_created_by_created_at_idx`：列：`created_by`、`created_at`（顺序）；降序：`created_at`。

## LiteLLM_ManagedObjectTable

来源：`litellm/proxy/schema.prisma:1508-1530`（Prisma model `LiteLLM_ManagedObjectTable`），17 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `unified_object_id` | `unified_object_id` | `String` | — | 非空；唯一 | `LiteLLM_ManagedObjectTable_unified_object_id_key`（唯一） `LiteLLM_ManagedObjectTable_unified_object_id_idx` |
| `model_object_id` | `model_object_id` | `String` | — | 非空；唯一 | `LiteLLM_ManagedObjectTable_model_object_id_key`（唯一） `LiteLLM_ManagedObjectTable_model_object_id_idx` |
| `file_object` | `file_object` | `Json` | — | 非空 | — |
| `file_purpose` | `file_purpose` | `String` | — | 非空 | — |
| `status` | `status` | `String?` | — | — | — |
| `batch_processed` | `batch_processed` | `Boolean` | — | 非空；默认 `false` | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | `LiteLLM_ManagedObjectTable_team_id_created_at_idx`（复合，降序） |
| `created_by` | `created_by` | `String?` | — | — | — |
| `team_id` | `team_id` | `String?` | — | — | `LiteLLM_ManagedObjectTable_team_id_created_at_idx`（复合，降序） |
| `org_id` | `org_id` | `String?` | — | — | — |
| `api_key` | `api_key` | `String?` | — | — | — |
| `request_tags` | `request_tags` | `Json?` | — | 默认 `"[]"` | — |
| `end_user_id` | `end_user_id` | `String?` | — | — | — |
| `creator_billing_context` | `creator_billing_context` | `Json?` | — | — | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；自动记录更新时间 | — |
| `updated_by` | `updated_by` | `String?` | — | — | — |

索引明细：

- `LiteLLM_ManagedObjectTable_team_id_created_at_idx`：列：`team_id`、`created_at`（顺序）；降序：`created_at`。

## LiteLLM_ManagedFileContentTable

来源：`litellm/proxy/schema.prisma:1532-1536`（Prisma model `LiteLLM_ManagedFileContentTable`），3 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `content` | `content` | `Bytes` | — | 非空 | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |

## LiteLLM_ManagedVectorStoreTable

来源：`litellm/proxy/schema.prisma:1538-1554`（Prisma model `LiteLLM_ManagedVectorStoreTable`），12 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `unified_resource_id` | `unified_resource_id` | `String` | — | 非空；唯一 | `LiteLLM_ManagedVectorStoreTable_unified_resource_id_key`（唯一） `LiteLLM_ManagedVectorStoreTable_unified_resource_id_idx` |
| `resource_object` | `resource_object` | `Json?` | — | — | — |
| `model_mappings` | `model_mappings` | `Json` | — | 非空 | — |
| `flat_model_resource_ids` | `flat_model_resource_ids` | `String[]` | — | 非空；默认 `[]` | — |
| `storage_backend` | `storage_backend` | `String?` | — | — | — |
| `storage_url` | `storage_url` | `String?` | — | — | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | `LiteLLM_ManagedVectorStoreTable_team_id_created_at_idx`（复合，降序） |
| `created_by` | `created_by` | `String?` | — | — | — |
| `team_id` | `team_id` | `String?` | — | — | `LiteLLM_ManagedVectorStoreTable_team_id_created_at_idx`（复合，降序） |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；自动记录更新时间 | — |
| `updated_by` | `updated_by` | `String?` | — | — | — |

索引明细：

- `LiteLLM_ManagedVectorStoreTable_team_id_created_at_idx`：列：`team_id`、`created_at`（顺序）；降序：`created_at`。

## LiteLLM_ManagedVectorStoresTable

来源：`litellm/proxy/schema.prisma:1556-1571`（Prisma model `LiteLLM_ManagedVectorStoresTable`），11 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `vector_store_id` | `vector_store_id` | `String` | — | 主键；非空 | — |
| `custom_llm_provider` | `custom_llm_provider` | `String` | — | 非空 | — |
| `vector_store_name` | `vector_store_name` | `String?` | — | — | — |
| `vector_store_description` | `vector_store_description` | `String?` | — | — | — |
| `vector_store_metadata` | `vector_store_metadata` | `Json?` | — | — | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；自动记录更新时间 | — |
| `litellm_credential_name` | `litellm_credential_name` | `String?` | — | — | — |
| `litellm_params` | `litellm_params` | `Json?` | — | — | — |
| `team_id` | `team_id` | `String?` | — | — | `LiteLLM_ManagedVectorStoresTable_team_id_idx` |
| `user_id` | `user_id` | `String?` | — | — | `LiteLLM_ManagedVectorStoresTable_user_id_idx` |

## LiteLLM_ManagedVectorStoreIndexTable

来源：`litellm/proxy/schema.prisma:1806-1815`（Prisma model `LiteLLM_ManagedVectorStoreIndexTable`），8 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `index_name` | `index_name` | `String` | — | 非空；唯一 | `LiteLLM_ManagedVectorStoreIndexTable_index_name_key`（唯一） |
| `litellm_params` | `litellm_params` | `Json` | — | 非空 | — |
| `index_info` | `index_info` | `Json?` | — | — | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `created_by` | `created_by` | `String?` | — | — | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；自动记录更新时间 | — |
| `updated_by` | `updated_by` | `String?` | — | — | — |

## 来源

- [1] [oss] BerriAI/litellm（MIT；`litellm/enterprise/` 目录为 BerriAI Enterprise 商业许可）commit `8a9378c`：主表定义在 `litellm/proxy/schema.prisma`（2569 行；与 `litellm/schema.prisma`、`litellm/proxy-extras/litellm_proxy_extras/schema.prisma` 逐字相同），各表「来源」行给出 model 所在文件与行号。索引名、外键与删除/更新动作、部分索引与 CHECK 约束，对照 `litellm/proxy-extras/litellm_proxy_extras/migrations/`（276 个迁移）的 SQL 核实；索引/唯一约束默认名 `<表>_<列…>_idx` / `<表>_<列…>_key` 的规则以该迁移账本验证。ClickHouse `spend_logs` 在 `litellm/rust/crates/spend-clickhouse/migrations/`。
