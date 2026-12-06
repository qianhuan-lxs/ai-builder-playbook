# litellm 表结构：MCP 与工具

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

## LiteLLM_MCPServerTable

来源：`litellm/proxy/schema.prisma:572-643`（Prisma model `LiteLLM_MCPServerTable`），59 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `server_id` | `server_id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `server_name` | `server_name` | `String?` | — | — | — |
| `alias` | `alias` | `String?` | — | — | — |
| `description` | `description` | `String?` | — | — | — |
| `instructions` | `instructions` | `String?` | — | — | — |
| `url` | `url` | `String?` | — | — | — |
| `spec_path` | `spec_path` | `String?` | — | — | — |
| `transport` | `transport` | `String` | — | 非空；默认 `"sse"` | — |
| `auth_type` | `auth_type` | `String?` | — | — | — |
| `credentials` | `credentials` | `Json?` | — | 默认 `"{}"` | — |
| `created_at` | `created_at` | `DateTime?` | — | 默认 `now()` | — |
| `created_by` | `created_by` | `String?` | — | — | — |
| `updated_at` | `updated_at` | `DateTime?` | — | 默认 `now()`；自动记录更新时间 | — |
| `updated_by` | `updated_by` | `String?` | — | — | — |
| `mcp_info` | `mcp_info` | `Json?` | — | 默认 `"{}"` | — |
| `mcp_access_groups` | `mcp_access_groups` | `String[]` | — | 非空 | — |
| `allowed_tools` | `allowed_tools` | `String[]` | — | 非空；默认 `[]` | — |
| `tool_name_to_display_name` | `tool_name_to_display_name` | `Json?` | — | 默认 `"{}"` | — |
| `tool_name_to_description` | `tool_name_to_description` | `Json?` | — | 默认 `"{}"` | — |
| `pinned_tools` | `pinned_tools` | `Json?` | — | 默认 `"{}"` | — |
| `extra_headers` | `extra_headers` | `String[]` | — | 非空；默认 `[]` | — |
| `static_headers` | `static_headers` | `Json?` | — | 默认 `"{}"` | — |
| `env_vars` | `env_vars` | `Json?` | — | 默认 `"[]"` | — |
| `status` | `status` | `String?` | — | 默认 `"unknown"` | — |
| `last_health_check` | `last_health_check` | `DateTime?` | — | — | — |
| `health_check_error` | `health_check_error` | `String?` | — | — | — |
| `command` | `command` | `String?` | — | — | — |
| `args` | `args` | `String[]` | — | 非空；默认 `[]` | — |
| `env` | `env` | `Json?` | — | 默认 `"{}"` | — |
| `issuer` | `issuer` | `String?` | — | — | — |
| `authorization_url` | `authorization_url` | `String?` | — | — | — |
| `token_url` | `token_url` | `String?` | — | — | — |
| `registration_url` | `registration_url` | `String?` | — | — | — |
| `oauth2_flow` | `oauth2_flow` | `String?` | — | — | — |
| `token_exchange_endpoint` | `token_exchange_endpoint` | `String?` | — | — | — |
| `audience` | `audience` | `String?` | — | — | — |
| `subject_token_type` | `subject_token_type` | `String?` | — | — | — |
| `token_exchange_profile` | `token_exchange_profile` | `String?` | — | — | — |
| `allow_all_keys` | `allow_all_keys` | `Boolean` | — | 非空；默认 `false` | — |
| `available_on_public_internet` | `available_on_public_internet` | `Boolean` | — | 非空；默认 `true` | — |
| `delegate_auth_to_upstream` | `delegate_auth_to_upstream` | `Boolean` | — | 非空；默认 `false` | — |
| `oauth_passthrough` | `oauth_passthrough` | `Boolean` | — | 非空；默认 `false` | — |
| `dcr_bridge` | `dcr_bridge` | `Boolean?` | — | — | — |
| `per_server_oauth_discovery` | `per_server_oauth_discovery` | `Boolean` | — | 非空；默认 `false` | — |
| `forward_client_meta` | `forward_client_meta` | `Boolean` | — | 非空；默认 `false` | — |
| `is_byok` | `is_byok` | `Boolean` | — | 非空；默认 `false` | — |
| `byok_description` | `byok_description` | `String[]` | — | 非空；默认 `[]` | — |
| `byok_api_key_help_url` | `byok_api_key_help_url` | `String?` | — | — | — |
| `source_url` | `source_url` | `String?` | — | — | — |
| `timeout` | `timeout` | `Float?` | — | — | — |
| `max_concurrent_requests` | `max_concurrent_requests` | `Int?` | — | — | — |
| `rpm` | `rpm` | `Int?` | — | — | — |
| `events` | `events` | `Json?` | — | — | — |
| `approval_status` | `approval_status` | `String?` | — | 默认 `"active"` | `LiteLLM_MCPServerTable_approval_status_idx` |
| `submitted_by` | `submitted_by` | `String?` | — | — | — |
| `submitted_at` | `submitted_at` | `DateTime?` | — | — | — |
| `reviewed_at` | `reviewed_at` | `DateTime?` | — | — | — |
| `review_notes` | `review_notes` | `String?` | — | — | — |
| `additional_auth` | `additional_auth` | `Json?` | — | Prisma 不管（@ignore），列由手写迁移建 | — |

## LiteLLM_MCPToolsetTable

来源：`litellm/proxy/schema.prisma:646-655`（Prisma model `LiteLLM_MCPToolsetTable`），8 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `toolset_id` | `toolset_id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `toolset_name` | `toolset_name` | `String` | — | 非空；唯一 | `LiteLLM_MCPToolsetTable_toolset_name_key`（唯一） |
| `description` | `description` | `String?` | — | — | — |
| `tools` | `tools` | `Json` | — | 非空；默认 `"[]"` | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `created_by` | `created_by` | `String?` | — | — | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；默认 `now()`；自动记录更新时间 | — |
| `updated_by` | `updated_by` | `String?` | — | — | — |

## LiteLLM_MCPUserCredentials

来源：`litellm/proxy/schema.prisma:658-667`（Prisma model `LiteLLM_MCPUserCredentials`），6 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `user_id` | `user_id` | `String` | — | 非空 | `LiteLLM_MCPUserCredentials_user_id_server_id_key`（唯一，复合） |
| `server_id` | `server_id` | `String` | — | 非空 | `LiteLLM_MCPUserCredentials_user_id_server_id_key`（唯一，复合） |
| `credential_b64` | `credential_b64` | `String` | — | 非空 | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；默认 `now()`；自动记录更新时间 | — |

索引明细：

- `LiteLLM_MCPUserCredentials_user_id_server_id_key`：唯一；列：`user_id`、`server_id`（顺序）。

## LiteLLM_UserProviderCredentials

来源：`litellm/proxy/schema.prisma:670-681`（Prisma model `LiteLLM_UserProviderCredentials`），7 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `user_id` | `user_id` | `String` | — | 非空 | `LiteLLM_UserProviderCredentials_user_id_credential_name_key`（唯一，复合） |
| `credential_name` | `credential_name` | `String` | — | 非空 | `LiteLLM_UserProviderCredentials_user_id_credential_name_key`（唯一，复合） `LiteLLM_UserProviderCredentials_credential_name_idx` |
| `provider` | `provider` | `String` | — | 非空 | — |
| `credential_b64` | `credential_b64` | `String` | — | 非空 | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；默认 `now()`；自动记录更新时间 | — |

索引明细：

- `LiteLLM_UserProviderCredentials_user_id_credential_name_key`：唯一；列：`user_id`、`credential_name`（顺序）。

## LiteLLM_MCPUserEnvVars

来源：`litellm/proxy/schema.prisma:685-696`（Prisma model `LiteLLM_MCPUserEnvVars`），6 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `user_id` | `user_id` | `String` | — | 非空 | `LiteLLM_MCPUserEnvVars_user_id_server_id_key`（唯一，复合） `LiteLLM_MCPUserEnvVars_user_id_idx` |
| `server_id` | `server_id` | `String` | — | 非空 | `LiteLLM_MCPUserEnvVars_user_id_server_id_key`（唯一，复合） `LiteLLM_MCPUserEnvVars_server_id_idx` |
| `values_b64` | `values_b64` | `String` | — | 非空 | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；默认 `now()`；自动记录更新时间 | — |

索引明细：

- `LiteLLM_MCPUserEnvVars_user_id_server_id_key`：唯一；列：`user_id`、`server_id`（顺序）。

## LiteLLM_MCPServerOAuthClient

来源：`litellm/proxy/schema.prisma:698-703`（Prisma model `LiteLLM_MCPServerOAuthClient`），4 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `server_id` | `server_id` | `String` | — | 主键；非空 | — |
| `credentials` | `credentials` | `Json?` | — | — | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；默认 `now()`；自动记录更新时间 | — |

## LiteLLM_ToolTable

来源：`litellm/proxy/schema.prisma:1902-1923`（Prisma model `LiteLLM_ToolTable`），16 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `tool_id` | `tool_id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `tool_name` | `tool_name` | `String` | — | 非空；唯一 | `LiteLLM_ToolTable_tool_name_key`（唯一） |
| `origin` | `origin` | `String?` | — | — | — |
| `input_policy` | `input_policy` | `String` | — | 非空；默认 `"untrusted"` | `LiteLLM_ToolTable_input_policy_idx` |
| `output_policy` | `output_policy` | `String` | — | 非空；默认 `"untrusted"` | `LiteLLM_ToolTable_output_policy_idx` |
| `call_count` | `call_count` | `Int` | — | 非空；默认 `0` | — |
| `assignments` | `assignments` | `Json?` | — | 默认 `"{}"` | — |
| `key_hash` | `key_hash` | `String?` | — | — | — |
| `team_id` | `team_id` | `String?` | — | — | `LiteLLM_ToolTable_team_id_idx` |
| `key_alias` | `key_alias` | `String?` | — | — | — |
| `user_agent` | `user_agent` | `String?` | — | — | — |
| `last_used_at` | `last_used_at` | `DateTime?` | — | — | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `created_by` | `created_by` | `String?` | — | — | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；默认 `now()`；自动记录更新时间 | — |
| `updated_by` | `updated_by` | `String?` | — | — | — |

## LiteLLM_SearchToolsTable

来源：`litellm/proxy/schema.prisma:1789-1796`（Prisma model `LiteLLM_SearchToolsTable`），6 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `search_tool_id` | `search_tool_id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `search_tool_name` | `search_tool_name` | `String` | — | 非空；唯一 | `LiteLLM_SearchToolsTable_search_tool_name_key`（唯一） |
| `litellm_params` | `litellm_params` | `Json` | — | 非空 | — |
| `search_tool_info` | `search_tool_info` | `Json?` | — | — | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；自动记录更新时间 | — |

## LiteLLM_PromptTable

来源：`litellm/proxy/schema.prisma:1751-1765`（Prisma model `LiteLLM_PromptTable`），9 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `prompt_id` | `prompt_id` | `String` | — | 非空 | `LiteLLM_PromptTable_prompt_id_version_environment_key`（唯一，复合） `LiteLLM_PromptTable_prompt_id_environment_idx`（复合） `LiteLLM_PromptTable_prompt_id_idx` |
| `version` | `version` | `Int` | — | 非空；默认 `1` | `LiteLLM_PromptTable_prompt_id_version_environment_key`（唯一，复合） |
| `environment` | `environment` | `String` | — | 非空；默认 `"development"` | `LiteLLM_PromptTable_prompt_id_version_environment_key`（唯一，复合） `LiteLLM_PromptTable_prompt_id_environment_idx`（复合） |
| `created_by` | `created_by` | `String?` | — | — | — |
| `litellm_params` | `litellm_params` | `Json` | — | 非空 | — |
| `prompt_info` | `prompt_info` | `Json?` | — | — | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；自动记录更新时间 | — |

索引明细：

- `LiteLLM_PromptTable_prompt_id_version_environment_key`：唯一；列：`prompt_id`、`version`、`environment`（顺序）。
- `LiteLLM_PromptTable_prompt_id_environment_idx`：列：`prompt_id`、`environment`（顺序）。

## 来源

- [1] [oss] BerriAI/litellm（MIT；`litellm/enterprise/` 目录为 BerriAI Enterprise 商业许可）commit `8a9378c`：主表定义在 `litellm/proxy/schema.prisma`（2569 行；与 `litellm/schema.prisma`、`litellm/proxy-extras/litellm_proxy_extras/schema.prisma` 逐字相同），各表「来源」行给出 model 所在文件与行号。索引名、外键与删除/更新动作、部分索引与 CHECK 约束，对照 `litellm/proxy-extras/litellm_proxy_extras/migrations/`（276 个迁移）的 SQL 核实；索引/唯一约束默认名 `<表>_<列…>_idx` / `<表>_<列…>_key` 的规则以该迁移账本验证。ClickHouse `spend_logs` 在 `litellm/rust/crates/spend-clickhouse/migrations/`。
