# litellm 表结构：路由与评估

> 控制面的表由 Prisma schema（litellm/proxy/schema.prisma，PostgreSQL）声明、迁移 SQL 落库，ClickHouse 的流水表由 Rust crate 的迁移 SQL 建；本文件逐列照录源码定义，由 `scripts/extract/ai-gateway-litellm.mjs` 提取，不做概括。 [1]

> 基线：BerriAI/litellm @ 8a9378c（MIT；`litellm/enterprise/` 目录按 BerriAI Enterprise 许可单独授权，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 10 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **表名与列名**：表名＝Prisma model 名，混合大小写（迁移 `litellm/proxy-extras/litellm_proxy_extras/migrations/20250326162113_baseline/migration.sql:2` 以 `CREATE TABLE "LiteLLM_BudgetTable"` 证实）；列名＝字段名，`@map("…")` 覆盖（本仓库只有 `created_at` / `updated_at` / `deleted_at` 等少数列带 @map）。`@ignore` 字段 Prisma 不建列，实际列由手写迁移补建（`20261203170000_add_lens_user_privacy/migration.sql:4-5`）。
- **类型**：照录 Prisma 写法；`?`＝可空（不写即 NOT NULL），`[]`＝Postgres 数组。与 PostgreSQL 类型的对应以迁移 SQL 为准：String→TEXT、Int→INTEGER、BigInt→BIGINT、Float→DOUBLE PRECISION、Boolean→BOOLEAN、DateTime→TIMESTAMP(3)、Json→JSONB、Bytes→BYTEA。`@client.VarChar(n)` / `@client.Timestamptz(3)` 在这个仓库同样写进数据库，成为 VARCHAR(n) / TIMESTAMPTZ(3)（`litellm/proxy/schema.prisma:2538` 与 `20261109013000_add_alerts/migration.sql:5`）。一点 Prisma 行为要留意：schema 不带 `?` 的标量列表（`String[]`）迁移建成**可空** `TEXT[]`（`20250326162113_baseline/migration.sql:82`），「非空」只在 schema 层成立。
- **枚举列**：类型是 enum 名（JobStatus、ScheduledJobRunStatus、AccountingDeliveryState），落库为同名 PG 枚举类型，成员见 schema 的 enum 块与迁移的 `CREATE TYPE`。
- **约束与默认值**：主键（`@id` / `@@id`）、唯一（`@unique` / `@@unique`）、默认值照录 `@default(…)`，`autoincrement()` 标「自增」；`@updatedAt` 的列由 Prisma 在创建/更新时写时间。外键列在 `@relation(fields: […])` 里声明；删除/更新动作照迁移 SQL 照录，更新一律 CASCADE 时只写删除动作。
- **索引**：`@@index` / `@@unique` 未起名时由 Prisma 生成 `<表>_<列…>_idx` / `<表>_<列…>_key`，本文件的名字逐条与迁移账本核对后照录；`(sort: Desc)` 降序、`type: Gin` 为 GIN 索引。部分索引 schema 表达不了，只存在于迁移（LiteLLM_ShadowEvalJob 的「一次活跃任务」部分唯一索引）。另有 8 个请求日志索引不进迁移——`CREATE INDEX` 会锁写、`CONCURRENTLY` 在分区父表上被拒——由迁移任务或首个 proxy 在迁移后并发建（`litellm/proxy-extras/litellm_proxy_extras/request_log_indexes.py:1-7`），名字与派生规则一致，索引明细里单独标注。
- **关联字段（不建列）**：Prisma 的关系字段只是导航；持有 `fields:` 的一侧才有外键列，数组侧是反向关系。
- **ClickHouse `spend_logs`**：列照录 Rust crate 迁移（`0006` 建表，`0014`/`0015`/`0016` 三条 ALTER），列顺序含 `ADD COLUMN … AFTER` 的定位；SQL 里的 `{database}` 是部署时的库名占位符。

## LiteLLM_AdaptiveRouterState

来源：`litellm/proxy/schema.prisma:2056-2066`（Prisma model `LiteLLM_AdaptiveRouterState`），7 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `router_name` | `router_name` | `String` | — | 主键；非空 | — |
| `request_type` | `request_type` | `String` | — | 主键；非空 | — |
| `model_name` | `model_name` | `String` | — | 主键；非空 | — |
| `alpha` | `alpha` | `Float` | — | 非空 | — |
| `beta` | `beta` | `Float` | — | 非空 | — |
| `total_samples` | `total_samples` | `Int` | — | 非空；默认 `0` | — |
| `last_updated_at` | `last_updated_at` | `DateTime` | — | 非空；默认 `now()`；自动记录更新时间 | — |

索引明细：

- `LiteLLM_AdaptiveRouterState_pkey`（主键）：列：`router_name`、`request_type`、`model_name`（顺序）。

## LiteLLM_AdaptiveRouterSession

来源：`litellm/proxy/schema.prisma:2069-2096`（Prisma model `LiteLLM_AdaptiveRouterSession`），20 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `session_id` | `session_id` | `String` | — | 主键；非空 | — |
| `router_name` | `router_name` | `String` | — | 主键；非空 | — |
| `model_name` | `model_name` | `String` | — | 主键；非空 | — |
| `classified_type` | `classified_type` | `String` | — | 非空 | — |
| `misalignment_count` | `misalignment_count` | `Int` | — | 非空；默认 `0` | — |
| `stagnation_count` | `stagnation_count` | `Int` | — | 非空；默认 `0` | — |
| `disengagement_count` | `disengagement_count` | `Int` | — | 非空；默认 `0` | — |
| `satisfaction_count` | `satisfaction_count` | `Int` | — | 非空；默认 `0` | — |
| `failure_count` | `failure_count` | `Int` | — | 非空；默认 `0` | — |
| `loop_count` | `loop_count` | `Int` | — | 非空；默认 `0` | — |
| `exhaustion_count` | `exhaustion_count` | `Int` | — | 非空；默认 `0` | — |
| `last_user_content` | `last_user_content` | `String?` | — | — | — |
| `last_assistant_content` | `last_assistant_content` | `String?` | — | — | — |
| `tool_call_history` | `tool_call_history` | `Json` | — | 非空；默认 `"[]"` | — |
| `pending_tool_calls` | `pending_tool_calls` | `Json` | — | 非空；默认 `"{}"` | — |
| `turn_count` | `turn_count` | `Int` | — | 非空；默认 `0` | — |
| `last_processed_turn` | `last_processed_turn` | `Int` | — | 非空；默认 `-1` | — |
| `clean_credit_awarded` | `clean_credit_awarded` | `Boolean` | — | 非空；默认 `false` | — |
| `terminal_status` | `terminal_status` | `Int?` | — | — | — |
| `last_activity_at` | `last_activity_at` | `DateTime` | — | 非空；默认 `now()`；自动记录更新时间 | `idx_adaptive_router_session_activity` |

索引明细：

- `LiteLLM_AdaptiveRouterSession_pkey`（主键）：列：`session_id`、`router_name`、`model_name`（顺序）。

## LiteLLM_AutoRouterSession

来源：`litellm/proxy/schema.prisma:2128-2165`（Prisma model `LiteLLM_AutoRouterSession`），33 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `api_key` | `api_key` | `String` | — | 主键；非空 | — |
| `session_id` | `session_id` | `String` | — | 主键；非空 | — |
| `router_name` | `router_name` | `String` | — | 主键；非空 | — |
| `router_type` | `router_type` | `String` | — | 非空 | — |
| `first_turn_at` | `first_turn_at` | `DateTime` | — | 非空 | — |
| `last_turn_at` | `last_turn_at` | `DateTime` | — | 非空 | `idx_autorouter_session_last_turn` |
| `last_model` | `last_model` | `String` | — | 非空 | — |
| `models` | `models` | `Json` | — | 非空；默认 `"{}"` | — |
| `turns` | `turns` | `Int` | — | 非空；默认 `0` | — |
| `unordered_turns` | `unordered_turns` | `Int` | — | 非空；默认 `0` | — |
| `covered_turns` | `covered_turns` | `Int` | — | 非空；默认 `0` | — |
| `cache_hits` | `cache_hits` | `Int` | — | 非空；默认 `0` | — |
| `same_model_turns` | `same_model_turns` | `Int` | — | 非空；默认 `0` | — |
| `same_model_hits` | `same_model_hits` | `Int` | — | 非空；默认 `0` | — |
| `first_visit_turns` | `first_visit_turns` | `Int` | — | 非空；默认 `0` | — |
| `first_visit_hits` | `first_visit_hits` | `Int` | — | 非空；默认 `0` | — |
| `return_turns` | `return_turns` | `Int` | — | 非空；默认 `0` | — |
| `return_hits` | `return_hits` | `Int` | — | 非空；默认 `0` | — |
| `return_expired_misses` | `return_expired_misses` | `Int` | — | 非空；默认 `0` | — |
| `return_within_ttl_misses` | `return_within_ttl_misses` | `Int` | — | 非空；默认 `0` | — |
| `ttl_5m_turns` | `ttl_5m_turns` | `Int` | — | 非空；默认 `0` | — |
| `ttl_1h_turns` | `ttl_1h_turns` | `Int` | — | 非空；默认 `0` | — |
| `total_tokens` | `total_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `spend` | `spend` | `Float` | — | 非空；默认 `0` | — |
| `saved_spend` | `saved_spend` | `Float` | — | 非空；默认 `0` | — |
| `savings_estimated_turns` | `savings_estimated_turns` | `Int` | — | 非空；默认 `0` | — |
| `savings_estimated_actual_spend` | `savings_estimated_actual_spend` | `Float` | — | 非空；默认 `0` | — |
| `savings_estimated_saved_spend` | `savings_estimated_saved_spend` | `Float` | — | 非空；默认 `0` | — |
| `savings_estimated_baseline_models` | `savings_estimated_baseline_models` | `Json` | — | 非空；默认 `"{}"` | — |
| `classifier_cost` | `classifier_cost` | `Float` | — | 非空；默认 `0` | — |
| `classifier_cost_recorded_turns` | `classifier_cost_recorded_turns` | `Int` | — | 非空；默认 `0` | — |
| `tier_turns` | `tier_turns` | `Json` | — | 非空；默认 `"{}"` | — |
| `baseline_models` | `baseline_models` | `Json` | — | 非空；默认 `"{}"` | — |

索引明细：

- `LiteLLM_AutoRouterSession_pkey`（主键）：列：`api_key`、`session_id`、`router_name`（顺序）。

## LiteLLM_AutoRouterUserSession

来源：`litellm/proxy/schema.prisma:2167-2206`（Prisma model `LiteLLM_AutoRouterUserSession`），34 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `user_id` | `user_id` | `String` | — | 主键；非空 | `idx_autorouter_user_session_user_last_turn`（复合） |
| `api_key` | `api_key` | `String` | — | 主键；非空 | — |
| `session_id` | `session_id` | `String` | — | 主键；非空 | — |
| `router_name` | `router_name` | `String` | — | 主键；非空 | — |
| `router_type` | `router_type` | `String` | — | 非空 | — |
| `first_turn_at` | `first_turn_at` | `DateTime` | — | 非空 | — |
| `last_turn_at` | `last_turn_at` | `DateTime` | — | 非空 | `idx_autorouter_user_session_last_turn` `idx_autorouter_user_session_user_last_turn`（复合） |
| `last_model` | `last_model` | `String` | — | 非空 | — |
| `models` | `models` | `Json` | — | 非空；默认 `"{}"` | — |
| `turns` | `turns` | `Int` | — | 非空；默认 `0` | — |
| `unordered_turns` | `unordered_turns` | `Int` | — | 非空；默认 `0` | — |
| `covered_turns` | `covered_turns` | `Int` | — | 非空；默认 `0` | — |
| `cache_hits` | `cache_hits` | `Int` | — | 非空；默认 `0` | — |
| `same_model_turns` | `same_model_turns` | `Int` | — | 非空；默认 `0` | — |
| `same_model_hits` | `same_model_hits` | `Int` | — | 非空；默认 `0` | — |
| `first_visit_turns` | `first_visit_turns` | `Int` | — | 非空；默认 `0` | — |
| `first_visit_hits` | `first_visit_hits` | `Int` | — | 非空；默认 `0` | — |
| `return_turns` | `return_turns` | `Int` | — | 非空；默认 `0` | — |
| `return_hits` | `return_hits` | `Int` | — | 非空；默认 `0` | — |
| `return_expired_misses` | `return_expired_misses` | `Int` | — | 非空；默认 `0` | — |
| `return_within_ttl_misses` | `return_within_ttl_misses` | `Int` | — | 非空；默认 `0` | — |
| `ttl_5m_turns` | `ttl_5m_turns` | `Int` | — | 非空；默认 `0` | — |
| `ttl_1h_turns` | `ttl_1h_turns` | `Int` | — | 非空；默认 `0` | — |
| `total_tokens` | `total_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `spend` | `spend` | `Float` | — | 非空；默认 `0` | — |
| `saved_spend` | `saved_spend` | `Float` | — | 非空；默认 `0` | — |
| `savings_estimated_turns` | `savings_estimated_turns` | `Int` | — | 非空；默认 `0` | — |
| `savings_estimated_actual_spend` | `savings_estimated_actual_spend` | `Float` | — | 非空；默认 `0` | — |
| `savings_estimated_saved_spend` | `savings_estimated_saved_spend` | `Float` | — | 非空；默认 `0` | — |
| `savings_estimated_baseline_models` | `savings_estimated_baseline_models` | `Json` | — | 非空；默认 `"{}"` | — |
| `classifier_cost` | `classifier_cost` | `Float` | — | 非空；默认 `0` | — |
| `classifier_cost_recorded_turns` | `classifier_cost_recorded_turns` | `Int` | — | 非空；默认 `0` | — |
| `tier_turns` | `tier_turns` | `Json` | — | 非空；默认 `"{}"` | — |
| `baseline_models` | `baseline_models` | `Json` | — | 非空；默认 `"{}"` | — |

索引明细：

- `LiteLLM_AutoRouterUserSession_pkey`（主键）：列：`user_id`、`api_key`、`session_id`、`router_name`（顺序）。
- `idx_autorouter_user_session_user_last_turn`：列：`user_id`、`last_turn_at`（顺序）。

## LiteLLM_AutoRouterDailySpend

来源：`litellm/proxy/schema.prisma:2211-2229`（Prisma model `LiteLLM_AutoRouterDailySpend`），15 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `date` | `date` | `String` | — | 主键；非空 | — |
| `api_key` | `api_key` | `String` | — | 主键；非空 | — |
| `user_id` | `user_id` | `String` | — | 主键；非空 | — |
| `router_name` | `router_name` | `String` | — | 主键；非空 | — |
| `router_type` | `router_type` | `String` | — | 主键；非空 | — |
| `turns` | `turns` | `Int` | — | 非空；默认 `0` | — |
| `total_tokens` | `total_tokens` | `BigInt` | — | 非空；默认 `0` | — |
| `token_recorded_turns` | `token_recorded_turns` | `Int` | — | 非空；默认 `0` | — |
| `spend` | `spend` | `Float` | — | 非空；默认 `0` | — |
| `saved_spend` | `saved_spend` | `Float` | — | 非空；默认 `0` | — |
| `savings_estimated_turns` | `savings_estimated_turns` | `Int` | — | 非空；默认 `0` | — |
| `savings_estimated_actual_spend` | `savings_estimated_actual_spend` | `Float` | — | 非空；默认 `0` | — |
| `savings_estimated_saved_spend` | `savings_estimated_saved_spend` | `Float` | — | 非空；默认 `0` | — |
| `classifier_cost` | `classifier_cost` | `Float` | — | 非空；默认 `0` | — |
| `classifier_cost_recorded_turns` | `classifier_cost_recorded_turns` | `Int` | — | 非空；默认 `0` | — |

索引明细：

- `LiteLLM_AutoRouterDailySpend_pkey`（主键）：列：`date`、`api_key`、`user_id`、`router_name`、`router_type`（顺序）。

## LiteLLM_AutoRouterBaselineComparison

来源：`litellm/proxy/schema.prisma:2098-2113`（Prisma model `LiteLLM_AutoRouterBaselineComparison`），11 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `scope` | `scope` | `String` | — | 主键；非空 | — |
| `api_key` | `api_key` | `String` | — | 非空 | `idx_autorouter_baseline_scope`（复合） |
| `session_id` | `session_id` | `String` | — | 非空 | `idx_autorouter_baseline_scope`（复合） |
| `router_name` | `router_name` | `String` | — | 非空 | `idx_autorouter_baseline_scope`（复合） |
| `initial_equivalent` | `initial_equivalent` | `Boolean` | — | 非空 | — |
| `revision` | `revision` | `BigInt` | — | 非空；默认 `0` | — |
| `published_revision` | `published_revision` | `BigInt` | — | 非空；默认 `0` | — |
| `history` | `history` | `String?` | — | — | — |
| `attempted_at` | `attempted_at` | `DateTime?` | — | — | — |
| `retired` | `retired` | `Boolean` | — | 非空；默认 `false` | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；默认 `now()` | `idx_autorouter_baseline_updated` |

索引明细：

- `idx_autorouter_baseline_scope`：列：`api_key`、`session_id`、`router_name`（顺序）。
- `idx_autorouter_baseline_dirty`：列：`attempted_at`、`updated_at`、`scope`（顺序）；条件 `NOT "retired" AND "revision" <> "published_revision"`（仅迁移：`litellm/proxy-extras/litellm_proxy_extras/migrations/20260915010000_add_autorouter_baseline_state/migration.sql:19-21`）。

## LiteLLM_AutoRouterBaselineObservation

来源：`litellm/proxy/schema.prisma:2115-2126`（Prisma model `LiteLLM_AutoRouterBaselineObservation`），7 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `request_id` | `request_id` | `String` | — | 主键；非空 | `idx_autorouter_baseline_event_order`（复合） |
| `scope` | `scope` | `String` | — | 非空 | `idx_autorouter_baseline_event_order`（复合） `idx_autorouter_baseline_event_revision`（复合） |
| `started_at` | `started_at` | `Float` | — | 非空 | `idx_autorouter_baseline_event_order`（复合） `idx_autorouter_baseline_event_revision`（复合） |
| `revision` | `revision` | `BigInt` | — | 非空 | `idx_autorouter_baseline_event_revision`（复合） |
| `data` | `data` | `String` | — | 非空 | — |
| `publication` | `publication` | `String?` | — | — | — |
| `conflicted` | `conflicted` | `Boolean` | — | 非空；默认 `false` | — |

索引明细：

- `idx_autorouter_baseline_event_order`：列：`scope`、`started_at`、`request_id`（顺序）。
- `idx_autorouter_baseline_event_revision`：列：`scope`、`revision`、`started_at`（顺序）。

## LiteLLM_ShadowEvalJob

来源：`litellm/proxy/schema.prisma:2246-2272`（Prisma model `LiteLLM_ShadowEvalJob`），21 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空；默认 `cuid()` | — |
| `group_id` | `group_id` | `String` | — | 非空 | `LiteLLM_ShadowEvalJob_group_id_idx` |
| `target_type` | `target_type` | `String` | — | 非空；默认 `"key"` | `LiteLLM_ShadowEvalJob_target_type_target_id_idx`（复合） |
| `target_id` | `target_id` | `String` | — | 非空 | `LiteLLM_ShadowEvalJob_target_type_target_id_idx`（复合） |
| `router_name` | `router_name` | `String` | — | 非空 | — |
| `router_names` | `router_names` | `String[]` | — | 非空；默认 `[]` | — |
| `models` | `models` | `String[]` | — | 非空；默认 `[]` | — |
| `direction` | `direction` | `String` | — | 非空；默认 `"forward"` | — |
| `baseline_model` | `baseline_model` | `String?` | — | — | — |
| `skip_same_model` | `skip_same_model` | `Boolean` | — | 非空；默认 `false` | — |
| `judge_model` | `judge_model` | `String` | — | 非空 | — |
| `shadow_percentage` | `shadow_percentage` | `Float` | — | 非空 | — |
| `max_turns` | `max_turns` | `Int` | — | 非空 | — |
| `max_budget` | `max_budget` | `Float?` | — | — | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | `LiteLLM_ShadowEvalJob_created_at_idx` |
| `created_by` | `created_by` | `String?` | — | — | — |
| `ends_at` | `ends_at` | `DateTime` | — | 非空 | — |
| `stopped_at` | `stopped_at` | `DateTime?` | — | — | — |
| `stopped_by` | `stopped_by` | `String?` | — | — | — |
| `rubric` | `rubric` | `String?` | — | — | — |
| `rubric_version` | `rubric_version` | `Int?` | — | — | — |

索引明细：

- `LiteLLM_ShadowEvalJob_target_type_target_id_idx`：列：`target_type`、`target_id`（顺序）。
- `LiteLLM_ShadowEvalJob_one_active_per_target_direction`：唯一；列：`target_type`、`target_id`、`direction`（顺序）；条件 `"stopped_at" IS NULL`（仅迁移：`litellm/proxy-extras/litellm_proxy_extras/migrations/20260831000000_shadow_eval_typed_targets/migration.sql:15-16`）。

## LiteLLM_ShadowEvalAttempt

来源：`litellm/proxy/schema.prisma:2275-2297`（Prisma model `LiteLLM_ShadowEvalAttempt`），19 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空；默认 `cuid()` | — |
| `job_id` | `job_id` | `String` | — | 非空 | `LiteLLM_ShadowEvalAttempt_job_id_idx` |
| `request_id` | `request_id` | `String` | — | 非空 | — |
| `outcome` | `outcome` | `String` | — | 非空 | — |
| `router_name` | `router_name` | `String?` | — | — | — |
| `tier` | `tier` | `String?` | — | — | — |
| `real_model` | `real_model` | `String?` | — | — | — |
| `shadow_model` | `shadow_model` | `String?` | — | — | — |
| `confidence` | `confidence` | `Float?` | — | — | — |
| `judge_cost` | `judge_cost` | `Float` | — | 非空；默认 `0` | — |
| `shadow_cost` | `shadow_cost` | `Float` | — | 非空；默认 `0` | — |
| `real_cost` | `real_cost` | `Float?` | — | — | — |
| `real_classifier_cost` | `real_classifier_cost` | `Float` | — | 非空；默认 `0` | — |
| `shadow_classifier_cost` | `shadow_classifier_cost` | `Float` | — | 非空；默认 `0` | — |
| `real_cache_hit` | `real_cache_hit` | `Boolean` | — | 非空；默认 `false` | — |
| `real_grade` | `real_grade` | `Int?` | — | — | — |
| `shadow_grade` | `shadow_grade` | `Int?` | — | — | — |
| `error` | `error` | `String?` | — | — | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |

## LiteLLM_ShadowEvalFunnel

来源：`litellm/proxy/schema.prisma:2302-2309`（Prisma model `LiteLLM_ShadowEvalFunnel`），6 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `job_id` | `job_id` | `String` | — | 主键；非空 | — |
| `not_sampled` | `not_sampled` | `Int` | — | 非空；默认 `0` | — |
| `same_model` | `same_model` | `Int` | — | 非空；默认 `0` | — |
| `unjudgeable` | `unjudgeable` | `Int` | — | 非空；默认 `0` | — |
| `shed` | `shed` | `Int` | — | 非空；默认 `0` | — |
| `withheld` | `withheld` | `Int` | — | 非空；默认 `0` | — |

## 来源

- [1] [oss] BerriAI/litellm（MIT；`litellm/enterprise/` 目录为 BerriAI Enterprise 商业许可）commit `8a9378c`：主表定义在 `litellm/proxy/schema.prisma`（2569 行；与 `litellm/schema.prisma`、`litellm/proxy-extras/litellm_proxy_extras/schema.prisma` 逐字相同），各表「来源」行给出 model 所在文件与行号。索引名、外键与删除/更新动作、部分索引与 CHECK 约束，对照 `litellm/proxy-extras/litellm_proxy_extras/migrations/`（276 个迁移）的 SQL 核实；索引/唯一约束默认名 `<表>_<列…>_idx` / `<表>_<列…>_key` 的规则以该迁移账本验证。ClickHouse `spend_logs` 在 `litellm/rust/crates/spend-clickhouse/migrations/`。
