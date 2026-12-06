# litellm 表结构：流水与聚合

> 控制面的表由 Prisma schema（litellm/proxy/schema.prisma，PostgreSQL）声明、迁移 SQL 落库，ClickHouse 的流水表由 Rust crate 的迁移 SQL 建；本文件逐列照录源码定义，由 `scripts/extract/ai-gateway-litellm.mjs` 提取，不做概括。 [1]

> 基线：BerriAI/litellm @ 8a9378c（MIT；`litellm/enterprise/` 目录按 BerriAI Enterprise 许可单独授权，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 26 张表。读法与取舍见 [budget-spend](../budget-spend.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **表名与列名**：表名＝Prisma model 名，混合大小写（迁移 `litellm/proxy-extras/litellm_proxy_extras/migrations/20250326162113_baseline/migration.sql:2` 以 `CREATE TABLE "LiteLLM_BudgetTable"` 证实）；列名＝字段名，`@map("…")` 覆盖（本仓库只有 `created_at` / `updated_at` / `deleted_at` 等少数列带 @map）。`@ignore` 字段 Prisma 不建列，实际列由手写迁移补建（`20261203170000_add_lens_user_privacy/migration.sql:4-5`）。
- **类型**：照录 Prisma 写法；`?`＝可空（不写即 NOT NULL），`[]`＝Postgres 数组。与 PostgreSQL 类型的对应以迁移 SQL 为准：String→TEXT、Int→INTEGER、BigInt→BIGINT、Float→DOUBLE PRECISION、Boolean→BOOLEAN、DateTime→TIMESTAMP(3)、Json→JSONB、Bytes→BYTEA。`@client.VarChar(n)` / `@client.Timestamptz(3)` 在这个仓库同样写进数据库，成为 VARCHAR(n) / TIMESTAMPTZ(3)（`litellm/proxy/schema.prisma:2538` 与 `20261109013000_add_alerts/migration.sql:5`）。一点 Prisma 行为要留意：schema 不带 `?` 的标量列表（`String[]`）迁移建成**可空** `TEXT[]`（`20250326162113_baseline/migration.sql:82`），「非空」只在 schema 层成立。
- **枚举列**：类型是 enum 名（JobStatus、ScheduledJobRunStatus、AccountingDeliveryState），落库为同名 PG 枚举类型，成员见 schema 的 enum 块与迁移的 `CREATE TYPE`。
- **约束与默认值**：主键（`@id` / `@@id`）、唯一（`@unique` / `@@unique`）、默认值照录 `@default(…)`，`autoincrement()` 标「自增」；`@updatedAt` 的列由 Prisma 在创建/更新时写时间。外键列在 `@relation(fields: […])` 里声明；删除/更新动作照迁移 SQL 照录，更新一律 CASCADE 时只写删除动作。
- **索引**：`@@index` / `@@unique` 未起名时由 Prisma 生成 `<表>_<列…>_idx` / `<表>_<列…>_key`，本文件的名字逐条与迁移账本核对后照录；`(sort: Desc)` 降序、`type: Gin` 为 GIN 索引。部分索引 schema 表达不了，只存在于迁移（LiteLLM_ShadowEvalJob 的「一次活跃任务」部分唯一索引）。另有 8 个请求日志索引不进迁移——`CREATE INDEX` 会锁写、`CONCURRENTLY` 在分区父表上被拒——由迁移任务或首个 proxy 在迁移后并发建（`litellm/proxy-extras/litellm_proxy_extras/request_log_indexes.py:1-7`），名字与派生规则一致，索引明细里单独标注。
- **关联字段（不建列）**：Prisma 的关系字段只是导航；持有 `fields:` 的一侧才有外键列，数组侧是反向关系。
- **ClickHouse `spend_logs`**：列照录 Rust crate 迁移（`0006` 建表，`0014`/`0015`/`0016` 三条 ALTER），列顺序含 `ADD COLUMN … AFTER` 的定位；SQL 里的 `{database}` 是部署时的库名占位符。

## LiteLLM_SpendLogs

来源：`litellm/proxy/schema.prisma:936-979`（Prisma model `LiteLLM_SpendLogs`），36 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `request_id` | `request_id` | `String` | — | 主键；非空 | `LiteLLM_SpendLogs_startTime_request_id_idx`（复合） |
| `call_type` | `call_type` | `String` | — | 非空 | — |
| `api_key` | `api_key` | `String` | — | 非空；默认 `""` | `LiteLLM_SpendLogs_api_key_startTime_idx`（复合） |
| `spend` | `spend` | `Float` | — | 非空；默认 `0.0` | — |
| `total_tokens` | `total_tokens` | `Int` | — | 非空；默认 `0` | — |
| `prompt_tokens` | `prompt_tokens` | `Int` | — | 非空；默认 `0` | — |
| `completion_tokens` | `completion_tokens` | `Int` | — | 非空；默认 `0` | — |
| `startTime` | `startTime` | `DateTime` | — | 非空 | `LiteLLM_SpendLogs_startTime_idx` `LiteLLM_SpendLogs_startTime_request_id_idx`（复合） `LiteLLM_SpendLogs_api_key_startTime_idx`（复合） |
| `endTime` | `endTime` | `DateTime` | — | 非空 | — |
| `request_duration_ms` | `request_duration_ms` | `Int?` | — | — | — |
| `completionStartTime` | `completionStartTime` | `DateTime?` | — | — | — |
| `model` | `model` | `String` | — | 非空；默认 `""` | — |
| `model_id` | `model_id` | `String?` | — | 默认 `""` | — |
| `model_group` | `model_group` | `String?` | — | 默认 `""` | — |
| `custom_llm_provider` | `custom_llm_provider` | `String?` | — | 默认 `""` | — |
| `api_base` | `api_base` | `String?` | — | 默认 `""` | — |
| `user` | `user` | `String?` | — | 默认 `""` | — |
| `metadata` | `metadata` | `Json?` | — | 默认 `"{}"` | — |
| `cache_hit` | `cache_hit` | `String?` | — | 默认 `""` | — |
| `cache_key` | `cache_key` | `String?` | — | 默认 `""` | — |
| `request_tags` | `request_tags` | `Json?` | — | 默认 `"[]"` | — |
| `team_id` | `team_id` | `String?` | — | — | — |
| `organization_id` | `organization_id` | `String?` | — | — | — |
| `end_user` | `end_user` | `String?` | — | — | `LiteLLM_SpendLogs_end_user_idx` |
| `requester_ip_address` | `requester_ip_address` | `String?` | — | — | — |
| `messages` | `messages` | `Json?` | — | 默认 `"{}"` | — |
| `response` | `response` | `Json?` | — | 默认 `"{}"` | — |
| `session_id` | `session_id` | `String?` | — | — | `LiteLLM_SpendLogs_session_id_idx` |
| `status` | `status` | `String?` | — | — | — |
| `mcp_namespaced_tool_name` | `mcp_namespaced_tool_name` | `String?` | — | — | — |
| `billing_agent_id` | `billing_agent_id` | `String?` | — | — | — |
| `agent_id` | `agent_id` | `String?` | — | — | — |
| `proxy_server_request` | `proxy_server_request` | `Json?` | — | 默认 `"{}"` | — |
| `litellm_call_id` | `litellm_call_id` | `String?` | — | — | `LiteLLM_SpendLogs_litellm_call_id_idx` |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；默认 `now()`；自动记录更新时间 | — |

索引明细：

- `LiteLLM_SpendLogs_startTime_request_id_idx`：列：`startTime`、`request_id`（顺序）；不在迁移账本里，由 `litellm/proxy-extras/litellm_proxy_extras/litellm/proxy-extras/litellm_proxy_extras/request_log_indexes.py:80` 在迁移后并发建。
- `LiteLLM_SpendLogs_session_id_idx`：不在迁移账本里，由 `litellm/proxy-extras/litellm_proxy_extras/litellm/proxy-extras/litellm_proxy_extras/request_log_indexes.py:79` 在迁移后并发建。
- `LiteLLM_SpendLogs_litellm_call_id_idx`：不在迁移账本里，由 `litellm/proxy-extras/litellm_proxy_extras/litellm/proxy-extras/litellm_proxy_extras/request_log_indexes.py:72` 在迁移后并发建。
- `LiteLLM_SpendLogs_api_key_startTime_idx`：列：`api_key`、`startTime`（顺序）；不在迁移账本里，由 `litellm/proxy-extras/litellm_proxy_extras/litellm/proxy-extras/litellm_proxy_extras/request_log_indexes.py:71` 在迁移后并发建。

## LiteLLM_ErrorLogs

来源：`litellm/proxy/schema.prisma:994-1006`（Prisma model `LiteLLM_ErrorLogs`），11 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `request_id` | `request_id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `startTime` | `startTime` | `DateTime` | — | 非空 | — |
| `endTime` | `endTime` | `DateTime` | — | 非空 | — |
| `api_base` | `api_base` | `String` | — | 非空；默认 `""` | — |
| `model_group` | `model_group` | `String` | — | 非空；默认 `""` | — |
| `litellm_model_name` | `litellm_model_name` | `String` | — | 非空；默认 `""` | — |
| `model_id` | `model_id` | `String` | — | 非空；默认 `""` | — |
| `request_kwargs` | `request_kwargs` | `Json` | — | 非空；默认 `"{}"` | — |
| `exception_type` | `exception_type` | `String` | — | 非空；默认 `""` | — |
| `exception_string` | `exception_string` | `String` | — | 非空；默认 `""` | — |
| `status_code` | `status_code` | `String` | — | 非空；默认 `""` | — |

## LiteLLM_AuditLog

来源：`litellm/proxy/schema.prisma:1096-1106`（Prisma model `LiteLLM_AuditLog`），9 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `changed_by` | `changed_by` | `String` | — | 非空；默认 `""` | — |
| `changed_by_api_key` | `changed_by_api_key` | `String` | — | 非空；默认 `""` | — |
| `action` | `action` | `String` | — | 非空 | — |
| `table_name` | `table_name` | `String` | — | 非空 | — |
| `object_id` | `object_id` | `String` | — | 非空 | — |
| `before_value` | `before_value` | `Json?` | — | — | — |
| `updated_values` | `updated_values` | `Json?` | — | — | — |

## LiteLLM_DailyUserSpend

来源：`litellm/proxy/schema.prisma:1109-1147`（Prisma model `LiteLLM_DailyUserSpend`），28 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `user_id` | `user_id` | `String?` | — | — | `LiteLLM_DailyUserSpend_user_id_date_api_key_model_custom_ll_key`（唯一，复合） `LiteLLM_DailyUserSpend_user_id_date_idx`（复合） |
| `date` | `date` | `String` | — | 非空 | `LiteLLM_DailyUserSpend_user_id_date_api_key_model_custom_ll_key`（唯一，复合） `LiteLLM_DailyUserSpend_date_idx` `LiteLLM_DailyUserSpend_user_id_date_idx`（复合） `LiteLLM_DailyUserSpend_api_key_date_idx`（复合） |
| `api_key` | `api_key` | `String` | — | 非空 | `LiteLLM_DailyUserSpend_user_id_date_api_key_model_custom_ll_key`（唯一，复合） `LiteLLM_DailyUserSpend_api_key_idx` `LiteLLM_DailyUserSpend_api_key_date_idx`（复合） |
| `model` | `model` | `String?` | — | — | `LiteLLM_DailyUserSpend_user_id_date_api_key_model_custom_ll_key`（唯一，复合） `LiteLLM_DailyUserSpend_model_idx` |
| `model_group` | `model_group` | `String?` | — | — | — |
| `custom_llm_provider` | `custom_llm_provider` | `String?` | — | — | `LiteLLM_DailyUserSpend_user_id_date_api_key_model_custom_ll_key`（唯一，复合） |
| `mcp_namespaced_tool_name` | `mcp_namespaced_tool_name` | `String?` | — | — | `LiteLLM_DailyUserSpend_user_id_date_api_key_model_custom_ll_key`（唯一，复合） `LiteLLM_DailyUserSpend_mcp_namespaced_tool_name_idx` |
| `endpoint` | `endpoint` | `String?` | — | — | `LiteLLM_DailyUserSpend_user_id_date_api_key_model_custom_ll_key`（唯一，复合） `LiteLLM_DailyUserSpend_endpoint_idx` |
| `prompt_tokens` | `prompt_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `completion_tokens` | `completion_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `cache_read_input_tokens` | `cache_read_input_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `cache_creation_input_tokens` | `cache_creation_input_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `compression_saved_tokens` | `compression_saved_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `compression_savings_spend` | `compression_savings_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `prompt_caching_savings_spend` | `prompt_caching_savings_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `gateway_injected_caching_savings_spend` | `gateway_injected_caching_savings_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `autorouter_savings_spend` | `autorouter_savings_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `guardrail_spend` | `guardrail_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `customer_margin_spend` | `customer_margin_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `spend` | `spend` | `Float` | — | 非空；默认 `0.0` | — |
| `api_requests` | `api_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `successful_requests` | `successful_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `failed_requests` | `failed_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `total_response_time_ms` | `total_response_time_ms` | `BigInt` | — | 非空；默认 `0` | — |
| `timed_requests` | `timed_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；自动记录更新时间 | — |

索引明细：

- `LiteLLM_DailyUserSpend_user_id_date_api_key_model_custom_ll_key`：唯一；列：`user_id`、`date`、`api_key`、`model`、`custom_llm_provider`、`mcp_namespaced_tool_name`、`endpoint`（顺序）。
- `LiteLLM_DailyUserSpend_user_id_date_idx`：列：`user_id`、`date`（顺序）。
- `LiteLLM_DailyUserSpend_api_key_date_idx`：列：`api_key`、`date`（顺序）；不在迁移账本里，由 `litellm/proxy-extras/litellm_proxy_extras/litellm/proxy-extras/litellm_proxy_extras/request_log_indexes.py:73` 在迁移后并发建。

## LiteLLM_DailyTeamSpend

来源：`litellm/proxy/schema.prisma:1356-1394`（Prisma model `LiteLLM_DailyTeamSpend`），29 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `team_id` | `team_id` | `String?` | — | — | `LiteLLM_DailyTeamSpend_team_id_date_api_key_model_custom_ll_key`（唯一，复合） `LiteLLM_DailyTeamSpend_team_id_date_idx`（复合） |
| `date` | `date` | `String` | — | 非空 | `LiteLLM_DailyTeamSpend_team_id_date_api_key_model_custom_ll_key`（唯一，复合） `LiteLLM_DailyTeamSpend_date_idx` `LiteLLM_DailyTeamSpend_team_id_date_idx`（复合） |
| `api_key` | `api_key` | `String` | — | 非空 | `LiteLLM_DailyTeamSpend_team_id_date_api_key_model_custom_ll_key`（唯一，复合） `LiteLLM_DailyTeamSpend_api_key_idx` |
| `model` | `model` | `String?` | — | — | `LiteLLM_DailyTeamSpend_team_id_date_api_key_model_custom_ll_key`（唯一，复合） `LiteLLM_DailyTeamSpend_model_idx` |
| `model_group` | `model_group` | `String?` | — | — | — |
| `custom_llm_provider` | `custom_llm_provider` | `String?` | — | — | `LiteLLM_DailyTeamSpend_team_id_date_api_key_model_custom_ll_key`（唯一，复合） |
| `mcp_namespaced_tool_name` | `mcp_namespaced_tool_name` | `String?` | — | — | `LiteLLM_DailyTeamSpend_team_id_date_api_key_model_custom_ll_key`（唯一，复合） `LiteLLM_DailyTeamSpend_mcp_namespaced_tool_name_idx` |
| `endpoint` | `endpoint` | `String?` | — | — | `LiteLLM_DailyTeamSpend_team_id_date_api_key_model_custom_ll_key`（唯一，复合） `LiteLLM_DailyTeamSpend_endpoint_idx` |
| `prompt_tokens` | `prompt_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `completion_tokens` | `completion_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `cache_read_input_tokens` | `cache_read_input_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `cache_creation_input_tokens` | `cache_creation_input_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `compression_saved_tokens` | `compression_saved_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `compression_savings_spend` | `compression_savings_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `prompt_caching_savings_spend` | `prompt_caching_savings_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `gateway_injected_caching_savings_spend` | `gateway_injected_caching_savings_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `autorouter_savings_spend` | `autorouter_savings_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `guardrail_spend` | `guardrail_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `customer_margin_spend` | `customer_margin_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `spend` | `spend` | `Float` | — | 非空；默认 `0.0` | — |
| `api_requests` | `api_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `successful_requests` | `successful_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `failed_requests` | `failed_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `total_response_time_ms` | `total_response_time_ms` | `BigInt` | — | 非空；默认 `0` | — |
| `timed_requests` | `timed_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `ptu_flat_cost` | `ptu_flat_cost` | `Float` | — | 非空；默认 `0.0` | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；自动记录更新时间 | — |

索引明细：

- `LiteLLM_DailyTeamSpend_team_id_date_api_key_model_custom_ll_key`：唯一；列：`team_id`、`date`、`api_key`、`model`、`custom_llm_provider`、`mcp_namespaced_tool_name`、`endpoint`（顺序）。
- `LiteLLM_DailyTeamSpend_team_id_date_idx`：列：`team_id`、`date`（顺序）。

## LiteLLM_DailyGlobalSpend

来源：`litellm/proxy/schema.prisma:1160-1190`（Prisma model `LiteLLM_DailyGlobalSpend`），26 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `date` | `date` | `String` | — | 非空 | `LiteLLM_DailyGlobalSpend_date_model_model_group_custom_llm__key`（唯一，复合） `LiteLLM_DailyGlobalSpend_date_idx` |
| `model` | `model` | `String?` | — | — | `LiteLLM_DailyGlobalSpend_date_model_model_group_custom_llm__key`（唯一，复合） |
| `model_group` | `model_group` | `String?` | — | — | `LiteLLM_DailyGlobalSpend_date_model_model_group_custom_llm__key`（唯一，复合） |
| `custom_llm_provider` | `custom_llm_provider` | `String?` | — | — | `LiteLLM_DailyGlobalSpend_date_model_model_group_custom_llm__key`（唯一，复合） |
| `mcp_namespaced_tool_name` | `mcp_namespaced_tool_name` | `String?` | — | — | `LiteLLM_DailyGlobalSpend_date_model_model_group_custom_llm__key`（唯一，复合） |
| `endpoint` | `endpoint` | `String?` | — | — | `LiteLLM_DailyGlobalSpend_date_model_model_group_custom_llm__key`（唯一，复合） |
| `prompt_tokens` | `prompt_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `completion_tokens` | `completion_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `cache_read_input_tokens` | `cache_read_input_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `cache_creation_input_tokens` | `cache_creation_input_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `compression_saved_tokens` | `compression_saved_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `compression_savings_spend` | `compression_savings_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `prompt_caching_savings_spend` | `prompt_caching_savings_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `gateway_injected_caching_savings_spend` | `gateway_injected_caching_savings_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `autorouter_savings_spend` | `autorouter_savings_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `guardrail_spend` | `guardrail_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `customer_margin_spend` | `customer_margin_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `spend` | `spend` | `Float` | — | 非空；默认 `0.0` | — |
| `api_requests` | `api_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `successful_requests` | `successful_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `failed_requests` | `failed_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `total_response_time_ms` | `total_response_time_ms` | `BigInt` | — | 非空；默认 `0` | — |
| `timed_requests` | `timed_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；自动记录更新时间 | — |

索引明细：

- `LiteLLM_DailyGlobalSpend_date_model_model_group_custom_llm__key`：唯一；列：`date`、`model`、`model_group`、`custom_llm_provider`、`mcp_namespaced_tool_name`、`endpoint`（顺序）。

## LiteLLM_DailyOrganizationSpend

来源：`litellm/proxy/schema.prisma:1193-1230`（Prisma model `LiteLLM_DailyOrganizationSpend`），28 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `organization_id` | `organization_id` | `String?` | — | — | `LiteLLM_DailyOrganizationSpend_organization_id_date_api_key_key`（唯一，复合） `LiteLLM_DailyOrganizationSpend_organization_id_date_idx`（复合） |
| `date` | `date` | `String` | — | 非空 | `LiteLLM_DailyOrganizationSpend_organization_id_date_api_key_key`（唯一，复合） `LiteLLM_DailyOrganizationSpend_date_idx` `LiteLLM_DailyOrganizationSpend_organization_id_date_idx`（复合） |
| `api_key` | `api_key` | `String` | — | 非空 | `LiteLLM_DailyOrganizationSpend_organization_id_date_api_key_key`（唯一，复合） `LiteLLM_DailyOrganizationSpend_api_key_idx` |
| `model` | `model` | `String?` | — | — | `LiteLLM_DailyOrganizationSpend_organization_id_date_api_key_key`（唯一，复合） `LiteLLM_DailyOrganizationSpend_model_idx` |
| `model_group` | `model_group` | `String?` | — | — | — |
| `custom_llm_provider` | `custom_llm_provider` | `String?` | — | — | `LiteLLM_DailyOrganizationSpend_organization_id_date_api_key_key`（唯一，复合） |
| `mcp_namespaced_tool_name` | `mcp_namespaced_tool_name` | `String?` | — | — | `LiteLLM_DailyOrganizationSpend_organization_id_date_api_key_key`（唯一，复合） `LiteLLM_DailyOrganizationSpend_mcp_namespaced_tool_name_idx` |
| `endpoint` | `endpoint` | `String?` | — | — | `LiteLLM_DailyOrganizationSpend_organization_id_date_api_key_key`（唯一，复合） `LiteLLM_DailyOrganizationSpend_endpoint_idx` |
| `prompt_tokens` | `prompt_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `completion_tokens` | `completion_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `cache_read_input_tokens` | `cache_read_input_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `cache_creation_input_tokens` | `cache_creation_input_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `compression_saved_tokens` | `compression_saved_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `compression_savings_spend` | `compression_savings_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `prompt_caching_savings_spend` | `prompt_caching_savings_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `gateway_injected_caching_savings_spend` | `gateway_injected_caching_savings_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `autorouter_savings_spend` | `autorouter_savings_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `guardrail_spend` | `guardrail_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `customer_margin_spend` | `customer_margin_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `spend` | `spend` | `Float` | — | 非空；默认 `0.0` | — |
| `api_requests` | `api_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `successful_requests` | `successful_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `failed_requests` | `failed_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `total_response_time_ms` | `total_response_time_ms` | `BigInt` | — | 非空；默认 `0` | — |
| `timed_requests` | `timed_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；自动记录更新时间 | — |

索引明细：

- `LiteLLM_DailyOrganizationSpend_organization_id_date_api_key_key`：唯一；列：`organization_id`、`date`、`api_key`、`model`、`custom_llm_provider`、`mcp_namespaced_tool_name`、`endpoint`（顺序）。
- `LiteLLM_DailyOrganizationSpend_organization_id_date_idx`：列：`organization_id`、`date`（顺序）。

## LiteLLM_DailyEndUserSpend

来源：`litellm/proxy/schema.prisma:1278-1314`（Prisma model `LiteLLM_DailyEndUserSpend`），28 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `end_user_id` | `end_user_id` | `String?` | — | — | `LiteLLM_DailyEndUserSpend_end_user_id_date_api_key_model_cu_key`（唯一，复合） `LiteLLM_DailyEndUserSpend_end_user_id_date_idx`（复合） |
| `date` | `date` | `String` | — | 非空 | `LiteLLM_DailyEndUserSpend_end_user_id_date_api_key_model_cu_key`（唯一，复合） `LiteLLM_DailyEndUserSpend_date_idx` `LiteLLM_DailyEndUserSpend_end_user_id_date_idx`（复合） |
| `api_key` | `api_key` | `String` | — | 非空 | `LiteLLM_DailyEndUserSpend_end_user_id_date_api_key_model_cu_key`（唯一，复合） `LiteLLM_DailyEndUserSpend_api_key_idx` |
| `model` | `model` | `String?` | — | — | `LiteLLM_DailyEndUserSpend_end_user_id_date_api_key_model_cu_key`（唯一，复合） `LiteLLM_DailyEndUserSpend_model_idx` |
| `model_group` | `model_group` | `String?` | — | — | — |
| `custom_llm_provider` | `custom_llm_provider` | `String?` | — | — | `LiteLLM_DailyEndUserSpend_end_user_id_date_api_key_model_cu_key`（唯一，复合） |
| `mcp_namespaced_tool_name` | `mcp_namespaced_tool_name` | `String?` | — | — | `LiteLLM_DailyEndUserSpend_end_user_id_date_api_key_model_cu_key`（唯一，复合） `LiteLLM_DailyEndUserSpend_mcp_namespaced_tool_name_idx` |
| `endpoint` | `endpoint` | `String?` | — | — | `LiteLLM_DailyEndUserSpend_end_user_id_date_api_key_model_cu_key`（唯一，复合） `LiteLLM_DailyEndUserSpend_endpoint_idx` |
| `prompt_tokens` | `prompt_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `completion_tokens` | `completion_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `cache_read_input_tokens` | `cache_read_input_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `cache_creation_input_tokens` | `cache_creation_input_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `compression_saved_tokens` | `compression_saved_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `compression_savings_spend` | `compression_savings_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `prompt_caching_savings_spend` | `prompt_caching_savings_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `gateway_injected_caching_savings_spend` | `gateway_injected_caching_savings_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `autorouter_savings_spend` | `autorouter_savings_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `guardrail_spend` | `guardrail_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `customer_margin_spend` | `customer_margin_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `spend` | `spend` | `Float` | — | 非空；默认 `0.0` | — |
| `api_requests` | `api_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `successful_requests` | `successful_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `failed_requests` | `failed_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `total_response_time_ms` | `total_response_time_ms` | `BigInt` | — | 非空；默认 `0` | — |
| `timed_requests` | `timed_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；自动记录更新时间 | — |

索引明细：

- `LiteLLM_DailyEndUserSpend_end_user_id_date_api_key_model_cu_key`：唯一；列：`end_user_id`、`date`、`api_key`、`model`、`custom_llm_provider`、`mcp_namespaced_tool_name`、`endpoint`（顺序）。
- `LiteLLM_DailyEndUserSpend_end_user_id_date_idx`：列：`end_user_id`、`date`（顺序）。

## LiteLLM_DailyCustomerMemberSpend

来源：`litellm/proxy/schema.prisma:1233-1276`（Prisma model `LiteLLM_DailyCustomerMemberSpend`），34 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `app_group_id` | `app_group_id` | `String` | — | 非空；默认 `""` | `LiteLLM_DailyCustomerMemberSpend_app_group_id_customer_org__idx`（复合） |
| `app_id` | `app_id` | `String` | — | 非空；默认 `""` | — |
| `id` | `id` | `String` | — | 主键；非空 | — |
| `date` | `date` | `String` | — | 非空 | `LiteLLM_DailyCustomerMemberSpend_app_group_id_customer_org__idx`（复合） `LiteLLM_DailyCustomerMemberSpend_date_idx` `LiteLLM_DailyCustomerMemberSpend_customer_org_id_date_idx`（复合） `LiteLLM_DailyCustomerMemberSpend_customer_team_id_date_idx`（复合） `LiteLLM_DailyCustomerMemberSpend_customer_member_id_date_idx`（复合） |
| `customer_org_id` | `customer_org_id` | `String` | — | 非空 | `LiteLLM_DailyCustomerMemberSpend_app_group_id_customer_org__idx`（复合） `LiteLLM_DailyCustomerMemberSpend_customer_org_id_date_idx`（复合） |
| `customer_team_id` | `customer_team_id` | `String` | — | 非空；默认 `""` | `LiteLLM_DailyCustomerMemberSpend_customer_team_id_date_idx`（复合） |
| `customer_member_id` | `customer_member_id` | `String` | — | 非空；默认 `""` | `LiteLLM_DailyCustomerMemberSpend_customer_member_id_date_idx`（复合） |
| `model` | `model` | `String` | — | 非空；默认 `""` | `LiteLLM_DailyCustomerMemberSpend_model_idx` |
| `model_group` | `model_group` | `String` | — | 非空；默认 `""` | — |
| `custom_llm_provider` | `custom_llm_provider` | `String` | — | 非空；默认 `""` | — |
| `mcp_namespaced_tool_name` | `mcp_namespaced_tool_name` | `String` | — | 非空；默认 `""` | — |
| `endpoint` | `endpoint` | `String` | — | 非空；默认 `""` | — |
| `api_key` | `api_key` | `String` | — | 非空；默认 `""` | `LiteLLM_DailyCustomerMemberSpend_api_key_idx` |
| `spend` | `spend` | `Float` | — | 非空；默认 `0.0` | — |
| `prompt_tokens` | `prompt_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `completion_tokens` | `completion_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `cache_read_input_tokens` | `cache_read_input_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `cache_creation_input_tokens` | `cache_creation_input_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `cache_cost` | `cache_cost` | `Float` | — | 非空；默认 `0.0` | — |
| `priced_cache_tokens` | `priced_cache_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `compression_saved_tokens` | `compression_saved_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `compression_savings_spend` | `compression_savings_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `prompt_caching_savings_spend` | `prompt_caching_savings_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `gateway_injected_caching_savings_spend` | `gateway_injected_caching_savings_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `autorouter_savings_spend` | `autorouter_savings_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `guardrail_spend` | `guardrail_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `customer_margin_spend` | `customer_margin_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `api_requests` | `api_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `successful_requests` | `successful_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `failed_requests` | `failed_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `total_response_time_ms` | `total_response_time_ms` | `BigInt` | — | 非空；默认 `0` | — |
| `timed_requests` | `timed_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；自动记录更新时间 | — |

索引明细：

- `LiteLLM_DailyCustomerMemberSpend_app_group_id_customer_org__idx`：列：`app_group_id`、`customer_org_id`、`date`（顺序）。
- `LiteLLM_DailyCustomerMemberSpend_customer_org_id_date_idx`：列：`customer_org_id`、`date`（顺序）。
- `LiteLLM_DailyCustomerMemberSpend_customer_team_id_date_idx`：列：`customer_team_id`、`date`（顺序）。
- `LiteLLM_DailyCustomerMemberSpend_customer_member_id_date_idx`：列：`customer_member_id`、`date`（顺序）。

## LiteLLM_DailyAgentSpend

来源：`litellm/proxy/schema.prisma:1317-1353`（Prisma model `LiteLLM_DailyAgentSpend`），28 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `agent_id` | `agent_id` | `String?` | — | — | `LiteLLM_DailyAgentSpend_agent_id_date_api_key_model_custom__key`（唯一，复合） `LiteLLM_DailyAgentSpend_agent_id_date_idx`（复合） |
| `date` | `date` | `String` | — | 非空 | `LiteLLM_DailyAgentSpend_agent_id_date_api_key_model_custom__key`（唯一，复合） `LiteLLM_DailyAgentSpend_date_idx` `LiteLLM_DailyAgentSpend_agent_id_date_idx`（复合） |
| `api_key` | `api_key` | `String` | — | 非空 | `LiteLLM_DailyAgentSpend_agent_id_date_api_key_model_custom__key`（唯一，复合） `LiteLLM_DailyAgentSpend_api_key_idx` |
| `model` | `model` | `String?` | — | — | `LiteLLM_DailyAgentSpend_agent_id_date_api_key_model_custom__key`（唯一，复合） `LiteLLM_DailyAgentSpend_model_idx` |
| `model_group` | `model_group` | `String?` | — | — | — |
| `custom_llm_provider` | `custom_llm_provider` | `String?` | — | — | `LiteLLM_DailyAgentSpend_agent_id_date_api_key_model_custom__key`（唯一，复合） |
| `mcp_namespaced_tool_name` | `mcp_namespaced_tool_name` | `String?` | — | — | `LiteLLM_DailyAgentSpend_agent_id_date_api_key_model_custom__key`（唯一，复合） `LiteLLM_DailyAgentSpend_mcp_namespaced_tool_name_idx` |
| `endpoint` | `endpoint` | `String?` | — | — | `LiteLLM_DailyAgentSpend_agent_id_date_api_key_model_custom__key`（唯一，复合） `LiteLLM_DailyAgentSpend_endpoint_idx` |
| `prompt_tokens` | `prompt_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `completion_tokens` | `completion_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `cache_read_input_tokens` | `cache_read_input_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `cache_creation_input_tokens` | `cache_creation_input_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `compression_saved_tokens` | `compression_saved_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `compression_savings_spend` | `compression_savings_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `prompt_caching_savings_spend` | `prompt_caching_savings_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `gateway_injected_caching_savings_spend` | `gateway_injected_caching_savings_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `autorouter_savings_spend` | `autorouter_savings_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `guardrail_spend` | `guardrail_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `customer_margin_spend` | `customer_margin_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `spend` | `spend` | `Float` | — | 非空；默认 `0.0` | — |
| `api_requests` | `api_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `successful_requests` | `successful_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `failed_requests` | `failed_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `total_response_time_ms` | `total_response_time_ms` | `BigInt` | — | 非空；默认 `0` | — |
| `timed_requests` | `timed_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；自动记录更新时间 | — |

索引明细：

- `LiteLLM_DailyAgentSpend_agent_id_date_api_key_model_custom__key`：唯一；列：`agent_id`、`date`、`api_key`、`model`、`custom_llm_provider`、`mcp_namespaced_tool_name`、`endpoint`（顺序）。
- `LiteLLM_DailyAgentSpend_agent_id_date_idx`：列：`agent_id`、`date`（顺序）。

## LiteLLM_DailyTagSpend

来源：`litellm/proxy/schema.prisma:1397-1435`（Prisma model `LiteLLM_DailyTagSpend`），29 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `request_id` | `request_id` | `String?` | — | — | — |
| `tag` | `tag` | `String?` | — | — | `LiteLLM_DailyTagSpend_tag_date_api_key_model_custom_llm_pro_key`（唯一，复合） `LiteLLM_DailyTagSpend_tag_date_idx`（复合） |
| `date` | `date` | `String` | — | 非空 | `LiteLLM_DailyTagSpend_tag_date_api_key_model_custom_llm_pro_key`（唯一，复合） `LiteLLM_DailyTagSpend_date_idx` `LiteLLM_DailyTagSpend_tag_date_idx`（复合） |
| `api_key` | `api_key` | `String` | — | 非空 | `LiteLLM_DailyTagSpend_tag_date_api_key_model_custom_llm_pro_key`（唯一，复合） `LiteLLM_DailyTagSpend_api_key_idx` |
| `model` | `model` | `String?` | — | — | `LiteLLM_DailyTagSpend_tag_date_api_key_model_custom_llm_pro_key`（唯一，复合） `LiteLLM_DailyTagSpend_model_idx` |
| `model_group` | `model_group` | `String?` | — | — | — |
| `custom_llm_provider` | `custom_llm_provider` | `String?` | — | — | `LiteLLM_DailyTagSpend_tag_date_api_key_model_custom_llm_pro_key`（唯一，复合） |
| `mcp_namespaced_tool_name` | `mcp_namespaced_tool_name` | `String?` | — | — | `LiteLLM_DailyTagSpend_tag_date_api_key_model_custom_llm_pro_key`（唯一，复合） `LiteLLM_DailyTagSpend_mcp_namespaced_tool_name_idx` |
| `endpoint` | `endpoint` | `String?` | — | — | `LiteLLM_DailyTagSpend_tag_date_api_key_model_custom_llm_pro_key`（唯一，复合） `LiteLLM_DailyTagSpend_endpoint_idx` |
| `prompt_tokens` | `prompt_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `completion_tokens` | `completion_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `cache_read_input_tokens` | `cache_read_input_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `cache_creation_input_tokens` | `cache_creation_input_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `compression_saved_tokens` | `compression_saved_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `compression_savings_spend` | `compression_savings_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `prompt_caching_savings_spend` | `prompt_caching_savings_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `gateway_injected_caching_savings_spend` | `gateway_injected_caching_savings_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `autorouter_savings_spend` | `autorouter_savings_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `guardrail_spend` | `guardrail_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `customer_margin_spend` | `customer_margin_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `spend` | `spend` | `Float` | — | 非空；默认 `0.0` | — |
| `api_requests` | `api_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `successful_requests` | `successful_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `failed_requests` | `failed_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `total_response_time_ms` | `total_response_time_ms` | `BigInt` | — | 非空；默认 `0` | — |
| `timed_requests` | `timed_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；自动记录更新时间 | — |

索引明细：

- `LiteLLM_DailyTagSpend_tag_date_api_key_model_custom_llm_pro_key`：唯一；列：`tag`、`date`、`api_key`、`model`、`custom_llm_provider`、`mcp_namespaced_tool_name`、`endpoint`（顺序）。
- `LiteLLM_DailyTagSpend_tag_date_idx`：列：`tag`、`date`（顺序）。

## LiteLLM_DailyToolSpend

来源：`litellm/proxy/schema.prisma:1668-1678`（Prisma model `LiteLLM_DailyToolSpend`），7 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `date` | `date` | `String` | — | 主键；非空 | — |
| `tool_name` | `tool_name` | `String` | — | 主键；非空 | — |
| `spend` | `spend` | `Float` | — | 非空；默认 `0.0` | — |
| `total_tokens` | `total_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `request_count` | `request_count` | `BigInt` | — | 非空；默认 `0` | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；自动记录更新时间 | — |

索引明细：

- `LiteLLM_DailyToolSpend_pkey`（主键）：列：`date`、`tool_name`（顺序）。

## LiteLLM_DailyModelUsage

来源：`litellm/proxy/schema.prisma:1680-1700`（Prisma model `LiteLLM_DailyModelUsage`），15 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `date` | `date` | `String` | — | 主键；非空 | `LiteLLM_DailyModelUsage_date_idx` |
| `model_group` | `model_group` | `String` | — | 主键；非空 | `LiteLLM_DailyModelUsage_model_group_idx` |
| `model` | `model` | `String` | — | 主键；非空 | — |
| `custom_llm_provider` | `custom_llm_provider` | `String` | — | 主键；非空 | — |
| `task_type` | `task_type` | `String` | — | 主键；非空 | — |
| `spend` | `spend` | `Float` | — | 非空；默认 `0.0` | — |
| `prompt_tokens` | `prompt_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `completion_tokens` | `completion_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `request_count` | `request_count` | `BigInt` | — | 非空；默认 `0` | — |
| `successful_requests` | `successful_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `failed_requests` | `failed_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `total_response_time_ms` | `total_response_time_ms` | `BigInt` | — | 非空；默认 `0` | — |
| `timed_requests` | `timed_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；自动记录更新时间 | — |

索引明细：

- `LiteLLM_DailyModelUsage_pkey`（主键）：列：`date`、`model_group`、`model`、`custom_llm_provider`、`task_type`（顺序）。

## LiteLLM_DailyGatewayRequests

来源：`litellm/proxy/schema.prisma:1709-1720`（Prisma model `LiteLLM_DailyGatewayRequests`），7 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `date` | `date` | `String` | — | 主键；非空 | `LiteLLM_DailyGatewayRequests_date_idx` |
| `category` | `category` | `String` | — | 主键；非空 | — |
| `route` | `route` | `String` | — | 主键；非空 | — |
| `successful_requests` | `successful_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `failed_requests` | `failed_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；自动记录更新时间 | — |

索引明细：

- `LiteLLM_DailyGatewayRequests_pkey`（主键）：列：`date`、`category`、`route`（顺序）。

## LiteLLM_DailyGatewayFailedRequests

来源：`litellm/proxy/schema.prisma:1722-1733`（Prisma model `LiteLLM_DailyGatewayFailedRequests`），7 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `date` | `date` | `String` | — | 主键；非空 | `LiteLLM_DailyGatewayFailedRequests_date_idx` |
| `category` | `category` | `String` | — | 主键；非空 | — |
| `route` | `route` | `String` | — | 主键；非空 | — |
| `status_code` | `status_code` | `Int` | — | 主键；非空 | — |
| `failed_requests` | `failed_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；自动记录更新时间 | — |

索引明细：

- `LiteLLM_DailyGatewayFailedRequests_pkey`（主键）：列：`date`、`category`、`route`、`status_code`（顺序）。

## LiteLLM_DailyRequestErrors

来源：`litellm/proxy/schema.prisma:1735-1748`（Prisma model `LiteLLM_DailyRequestErrors`），9 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `date` | `date` | `String` | — | 主键；非空 | `LiteLLM_DailyRequestErrors_date_idx` |
| `api_key` | `api_key` | `String` | — | 主键；非空 | — |
| `team_id` | `team_id` | `String` | — | 主键；非空；默认 `""` | — |
| `user_id` | `user_id` | `String` | — | 主键；非空；默认 `""` | — |
| `model_group` | `model_group` | `String` | — | 主键；非空；默认 `""` | — |
| `status_code` | `status_code` | `Int` | — | 主键；非空 | — |
| `failed_requests` | `failed_requests` | `BigInt` | — | 非空；默认 `0` | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；自动记录更新时间 | — |

索引明细：

- `LiteLLM_DailyRequestErrors_pkey`（主键）：列：`date`、`api_key`、`team_id`、`user_id`、`model_group`、`status_code`（顺序）。

## LiteLLM_DailyGuardrailMetrics

来源：`litellm/proxy/schema.prisma:1592-1607`（Prisma model `LiteLLM_DailyGuardrailMetrics`），10 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `guardrail_id` | `guardrail_id` | `String` | — | 主键；非空 | `LiteLLM_DailyGuardrailMetrics_guardrail_id_idx` |
| `date` | `date` | `String` | — | 主键；非空 | `LiteLLM_DailyGuardrailMetrics_date_idx` |
| `requests_evaluated` | `requests_evaluated` | `BigInt` | — | 非空；默认 `0` | — |
| `passed_count` | `passed_count` | `BigInt` | — | 非空；默认 `0` | — |
| `blocked_count` | `blocked_count` | `BigInt` | — | 非空；默认 `0` | — |
| `flagged_count` | `flagged_count` | `BigInt` | — | 非空；默认 `0` | — |
| `avg_score` | `avg_score` | `Float?` | — | — | — |
| `avg_latency_ms` | `avg_latency_ms` | `Float?` | — | — | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；自动记录更新时间 | — |

索引明细：

- `LiteLLM_DailyGuardrailMetrics_pkey`（主键）：列：`guardrail_id`、`date`（顺序）。

## LiteLLM_DailyGuardrailUsageUnits

来源：`litellm/proxy/schema.prisma:1610-1624`（Prisma model `LiteLLM_DailyGuardrailUsageUnits`），10 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `guardrail_id` | `guardrail_id` | `String` | — | 主键；非空 | — |
| `date` | `date` | `String` | — | 主键；非空 | `LiteLLM_DailyGuardrailUsageUnits_date_idx` |
| `team_id` | `team_id` | `String` | — | 主键；非空 | — |
| `api_key` | `api_key` | `String` | — | 主键；非空 | — |
| `usage_unit` | `usage_unit` | `String` | — | 主键；非空 | — |
| `units` | `units` | `BigInt` | — | 非空；默认 `0` | — |
| `cost` | `cost` | `Float?` | — | — | — |
| `untracked_units` | `untracked_units` | `BigInt` | — | 非空；默认 `0` | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；自动记录更新时间 | — |

索引明细：

- `LiteLLM_DailyGuardrailUsageUnits_pkey`（主键）：列：`guardrail_id`、`date`、`team_id`、`api_key`、`usage_unit`（顺序）。

## LiteLLM_DailyPolicyMetrics

来源：`litellm/proxy/schema.prisma:1627-1642`（Prisma model `LiteLLM_DailyPolicyMetrics`），10 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `policy_id` | `policy_id` | `String` | — | 主键；非空 | `LiteLLM_DailyPolicyMetrics_policy_id_idx` |
| `date` | `date` | `String` | — | 主键；非空 | `LiteLLM_DailyPolicyMetrics_date_idx` |
| `requests_evaluated` | `requests_evaluated` | `BigInt` | — | 非空；默认 `0` | — |
| `passed_count` | `passed_count` | `BigInt` | — | 非空；默认 `0` | — |
| `blocked_count` | `blocked_count` | `BigInt` | — | 非空；默认 `0` | — |
| `flagged_count` | `flagged_count` | `BigInt` | — | 非空；默认 `0` | — |
| `avg_score` | `avg_score` | `Float?` | — | — | — |
| `avg_latency_ms` | `avg_latency_ms` | `Float?` | — | — | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；自动记录更新时间 | — |

索引明细：

- `LiteLLM_DailyPolicyMetrics_pkey`（主键）：列：`policy_id`、`date`（顺序）。

## LiteLLM_ProviderDailyBilledSpend

来源：`litellm/proxy/schema.prisma:1149-1157`（Prisma model `LiteLLM_ProviderDailyBilledSpend`），5 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `provider` | `provider` | `String` | — | 主键；非空 | — |
| `date` | `date` | `String` | — | 主键；非空 | — |
| `billed_spend` | `billed_spend` | `Float` | — | 非空 | — |
| `scope` | `scope` | `String` | — | 非空 | — |
| `fetched_at` | `fetched_at` | `DateTime` | — | 非空；默认 `now()` | — |

索引明细：

- `LiteLLM_ProviderDailyBilledSpend_pkey`（主键）：列：`provider`、`date`（顺序）。

## LiteLLM_TeamAIToolSpend

来源：`litellm/proxy/schema.prisma:1030-1041`（Prisma model `LiteLLM_TeamAIToolSpend`），8 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `team_id` | `team_id` | `String` | — | 主键；非空；外键 → `LiteLLM_TeamTable.team_id`（删除 CASCADE） | — |
| `tool_id` | `tool_id` | `String` | — | 主键；非空 | — |
| `spend` | `spend` | `Float` | — | 非空；默认 `0` | — |
| `max_budget` | `max_budget` | `Float?` | — | — | — |
| `default_member_max_budget` | `default_member_max_budget` | `Float?` | — | — | — |
| `budget_duration` | `budget_duration` | `String?` | — | — | — |
| `window_spend` | `window_spend` | `Float` | — | 非空；默认 `0` | — |
| `window_end` | `window_end` | `DateTime?` | — | — | — |

索引明细：

- `LiteLLM_TeamAIToolSpend_pkey`（主键）：列：`team_id`、`tool_id`（顺序）。

关联字段（不建列）：

- `team LiteLLM_TeamTable`：@relation，外键列 `team_id` → `LiteLLM_TeamTable.team_id`（删除 CASCADE）。

## LiteLLM_TeamMemberAIToolSpend

来源：`litellm/proxy/schema.prisma:1043-1054`（Prisma model `LiteLLM_TeamMemberAIToolSpend`），8 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `team_id` | `team_id` | `String` | — | 主键；非空；外键 → `LiteLLM_TeamMembership.user_id`, `team_id`（删除 CASCADE） | — |
| `user_id` | `user_id` | `String` | — | 主键；非空；外键 → `LiteLLM_TeamMembership.user_id`, `team_id`（删除 CASCADE） | — |
| `tool_id` | `tool_id` | `String` | — | 主键；非空 | — |
| `spend` | `spend` | `Float` | — | 非空；默认 `0` | — |
| `max_budget` | `max_budget` | `Float?` | — | — | — |
| `budget_duration` | `budget_duration` | `String?` | — | — | — |
| `window_spend` | `window_spend` | `Float` | — | 非空；默认 `0` | — |
| `window_end` | `window_end` | `DateTime?` | — | — | — |

索引明细：

- `LiteLLM_TeamMemberAIToolSpend_pkey`（主键）：列：`team_id`、`user_id`、`tool_id`（顺序）。

关联字段（不建列）：

- `membership LiteLLM_TeamMembership`：@relation，外键列 `user_id`、`team_id` → `LiteLLM_TeamMembership.user_id`、`LiteLLM_TeamMembership.team_id`（删除 CASCADE）。

## LiteLLM_SpendLogGuardrailIndex

来源：`litellm/proxy/schema.prisma:1645-1654`（Prisma model `LiteLLM_SpendLogGuardrailIndex`），4 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `request_id` | `request_id` | `String` | — | 主键；非空 | — |
| `guardrail_id` | `guardrail_id` | `String` | — | 主键；非空 | `LiteLLM_SpendLogGuardrailIndex_guardrail_id_start_time_idx`（复合） |
| `policy_id` | `policy_id` | `String?` | — | — | `LiteLLM_SpendLogGuardrailIndex_policy_id_start_time_idx`（复合） |
| `start_time` | `start_time` | `DateTime` | — | 非空 | `LiteLLM_SpendLogGuardrailIndex_guardrail_id_start_time_idx`（复合） `LiteLLM_SpendLogGuardrailIndex_policy_id_start_time_idx`（复合） |

索引明细：

- `LiteLLM_SpendLogGuardrailIndex_pkey`（主键）：列：`request_id`、`guardrail_id`（顺序）。
- `LiteLLM_SpendLogGuardrailIndex_guardrail_id_start_time_idx`：列：`guardrail_id`、`start_time`（顺序）。
- `LiteLLM_SpendLogGuardrailIndex_policy_id_start_time_idx`：列：`policy_id`、`start_time`（顺序）。

## LiteLLM_SpendLogToolIndex

来源：`litellm/proxy/schema.prisma:1657-1665`（Prisma model `LiteLLM_SpendLogToolIndex`），3 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `request_id` | `request_id` | `String` | — | 主键；非空 | — |
| `tool_name` | `tool_name` | `String` | — | 主键；非空 | `LiteLLM_SpendLogToolIndex_tool_name_start_time_idx`（复合） |
| `start_time` | `start_time` | `DateTime` | — | 非空 | `LiteLLM_SpendLogToolIndex_tool_name_start_time_idx`（复合） `LiteLLM_SpendLogToolIndex_start_time_idx` |

索引明细：

- `LiteLLM_SpendLogToolIndex_pkey`（主键）：列：`request_id`、`tool_name`（顺序）。
- `LiteLLM_SpendLogToolIndex_tool_name_start_time_idx`：列：`tool_name`、`start_time`（顺序）；不在迁移账本里，由 `litellm/proxy-extras/litellm_proxy_extras/litellm/proxy-extras/litellm_proxy_extras/request_log_indexes.py:81` 在迁移后并发建。
- `LiteLLM_SpendLogToolIndex_start_time_idx`：不在迁移账本里，由 `litellm/proxy-extras/litellm_proxy_extras/litellm/proxy-extras/litellm_proxy_extras/request_log_indexes.py:86` 在迁移后并发建。

## LiteLLM_SpendLogDelivery

来源：`litellm/proxy/schema.prisma:2503-2518`（Prisma model `LiteLLM_SpendLogDelivery`），10 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `delivery_id` | `delivery_id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `request_id` | `request_id` | `String` | — | 非空 | `LiteLLM_SpendLogDelivery_request_id_idx` |
| `state` | `state` | `AccountingDeliveryState` | — | 非空；默认 `pending` | `LiteLLM_SpendLogDelivery_state_next_attempt_at_idx`（复合） `LiteLLM_SpendLogDelivery_state_applied_at_idx`（复合） |
| `accounting_payload` | `accounting_payload` | `Json` | — | 非空 | — |
| `is_batch` | `is_batch` | `Boolean` | — | 非空 | — |
| `attempts` | `attempts` | `Int` | — | 非空；默认 `0` | — |
| `next_attempt_at` | `next_attempt_at` | `DateTime` | — | 非空；默认 `now()` | `LiteLLM_SpendLogDelivery_state_next_attempt_at_idx`（复合） |
| `applied_at` | `applied_at` | `DateTime?` | — | — | `LiteLLM_SpendLogDelivery_state_applied_at_idx`（复合） |
| `last_error` | `last_error` | `String?` | — | — | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |

索引明细：

- `LiteLLM_SpendLogDelivery_state_next_attempt_at_idx`：列：`state`、`next_attempt_at`（顺序）。
- `LiteLLM_SpendLogDelivery_state_applied_at_idx`：列：`state`、`applied_at`（顺序）。

## spend_logs

来源：`litellm/rust/crates/spend-clickhouse/migrations/0006_spend_logs.sql:1-44`（ClickHouse 建表 SQL），37 列。列顺序按迁移最终态：`litellm_call_id`、`provider_request_id` 分别由 0015/0016 以 `AFTER response_id` 插入，`spend` 由 0014 改为 Nullable。引擎、分区与排序键见来源建表 SQL 的第 41-43 行；TTL 见 `litellm/rust/crates/spend-clickhouse/migrations/0007_spend_logs_ttl.sql:1`。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `request_id` | `request_id` | `String` | — | — | `idx_request_id`（bloom_filter(0.001)） |
| `response_id` | `response_id` | `String` | — | — | `idx_response_id`（bloom_filter(0.001)） |
| `provider_request_id` | `provider_request_id` | `String` | — | 默认 `''` | `idx_provider_request_id`（bloom_filter(0.001)） |
| `litellm_call_id` | `litellm_call_id` | `String` | — | 默认 `''` | `idx_litellm_call_id`（bloom_filter(0.001)） |
| `call_type` | `call_type` | `LowCardinality(String)` | — | — | — |
| `api_key` | `api_key` | `String` | — | — | — |
| `key_alias` | `key_alias` | `String` | — | — | — |
| `team_id` | `team_id` | `LowCardinality(String)` | — | — | — |
| `team_alias` | `team_alias` | `String` | — | — | — |
| `organization_id` | `organization_id` | `String` | — | — | — |
| `user` | `user` | `String` | — | — | — |
| `end_user` | `end_user` | `String` | — | — | — |
| `model` | `model` | `LowCardinality(String)` | — | — | — |
| `model_group` | `model_group` | `LowCardinality(String)` | — | — | — |
| `model_id` | `model_id` | `String` | — | — | — |
| `custom_llm_provider` | `custom_llm_provider` | `LowCardinality(String)` | — | — | — |
| `api_base` | `api_base` | `String` | — | — | — |
| `spend` | `spend` | `Nullable(Float64)` | — | 默认 `NULL` | — |
| `prompt_tokens` | `prompt_tokens` | `UInt32` | — | — | — |
| `completion_tokens` | `completion_tokens` | `UInt32` | — | — | — |
| `total_tokens` | `total_tokens` | `UInt32` | — | — | — |
| `cache_read_tokens` | `cache_read_tokens` | `UInt32` | — | — | — |
| `cache_write_tokens` | `cache_write_tokens` | `UInt32` | — | — | — |
| `start_time` | `start_time` | `DateTime64(3)` | — | — | — |
| `end_time` | `end_time` | `DateTime64(3)` | — | — | — |
| `completion_start_time` | `completion_start_time` | `Nullable(DateTime64(3))` | — | — | — |
| `status` | `status` | `LowCardinality(String)` | — | — | — |
| `error_str` | `error_str` | `String` | — | — | — |
| `cache_hit` | `cache_hit` | `Bool` | — | — | — |
| `session_id` | `session_id` | `String` | — | — | — |
| `trace_id` | `trace_id` | `String` | — | — | `idx_trace_id`（bloom_filter(0.001)） |
| `span_id` | `span_id` | `String` | — | — | — |
| `request_tags` | `request_tags` | `Array(String)` | — | — | — |
| `metadata` | `metadata` | `String CODEC(ZSTD(3))` | — | — | — |
| `messages` | `messages` | `String CODEC(ZSTD(3))` | — | — | — |
| `response` | `response` | `String CODEC(ZSTD(3))` | — | — | — |
| `EngineReceivedMs` | `EngineReceivedMs` | `UInt64` | — | 默认 `0` | — |

索引明细：

- 引擎 `ReplacingMergeTree(end_time)`；分区 `PARTITION BY toYYYYMM(start_time)`；排序键 `ORDER BY (team_id, start_time, request_id)`（`litellm/rust/crates/spend-clickhouse/migrations/0006_spend_logs.sql:41-43`）。
- `idx_response_id`：`response_id` 上的 `bloom_filter(0.001)` 索引（`litellm/rust/crates/spend-clickhouse/migrations/0006_spend_logs.sql:38-39`）。
- `idx_trace_id`：`trace_id` 上的 `bloom_filter(0.001)` 索引（`litellm/rust/crates/spend-clickhouse/migrations/0006_spend_logs.sql:38-39`）。
- `idx_litellm_call_id`：`litellm_call_id` 上的 `bloom_filter(0.001)` 索引（`litellm/rust/crates/spend-clickhouse/migrations/0015_spend_gateway_call_id.sql:3-6`）。
- `idx_request_id`：`request_id` 上的 `bloom_filter(0.001)` 索引（`litellm/rust/crates/spend-clickhouse/migrations/0015_spend_gateway_call_id.sql:3-6`）。
- `idx_provider_request_id`：`provider_request_id` 上的 `bloom_filter(0.001)` 索引（`litellm/rust/crates/spend-clickhouse/migrations/0016_spend_provider_request_id.sql:2-3`）。

## 来源

- [1] [oss] BerriAI/litellm（MIT；`litellm/enterprise/` 目录为 BerriAI Enterprise 商业许可）commit `8a9378c`：主表定义在 `litellm/proxy/schema.prisma`（2569 行；与 `litellm/schema.prisma`、`litellm/proxy-extras/litellm_proxy_extras/schema.prisma` 逐字相同），各表「来源」行给出 model 所在文件与行号。索引名、外键与删除/更新动作、部分索引与 CHECK 约束，对照 `litellm/proxy-extras/litellm_proxy_extras/migrations/`（276 个迁移）的 SQL 核实；索引/唯一约束默认名 `<表>_<列…>_idx` / `<表>_<列…>_key` 的规则以该迁移账本验证。ClickHouse `spend_logs` 在 `litellm/rust/crates/spend-clickhouse/migrations/`。
