# litellm 表结构：密钥与鉴权

> 控制面的表由 Prisma schema（litellm/proxy/schema.prisma，PostgreSQL）声明、迁移 SQL 落库，ClickHouse 的流水表由 Rust crate 的迁移 SQL 建；本文件逐列照录源码定义，由 `scripts/extract/ai-gateway-litellm.mjs` 提取，不做概括。 [1]

> 基线：BerriAI/litellm @ 8a9378c（MIT；`litellm/enterprise/` 目录按 BerriAI Enterprise 许可单独授权，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 7 张表。读法与取舍见 [key-auth](../key-auth.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **表名与列名**：表名＝Prisma model 名，混合大小写（迁移 `litellm/proxy-extras/litellm_proxy_extras/migrations/20250326162113_baseline/migration.sql:2` 以 `CREATE TABLE "LiteLLM_BudgetTable"` 证实）；列名＝字段名，`@map("…")` 覆盖（本仓库只有 `created_at` / `updated_at` / `deleted_at` 等少数列带 @map）。`@ignore` 字段 Prisma 不建列，实际列由手写迁移补建（`20261203170000_add_lens_user_privacy/migration.sql:4-5`）。
- **类型**：照录 Prisma 写法；`?`＝可空（不写即 NOT NULL），`[]`＝Postgres 数组。与 PostgreSQL 类型的对应以迁移 SQL 为准：String→TEXT、Int→INTEGER、BigInt→BIGINT、Float→DOUBLE PRECISION、Boolean→BOOLEAN、DateTime→TIMESTAMP(3)、Json→JSONB、Bytes→BYTEA。`@client.VarChar(n)` / `@client.Timestamptz(3)` 在这个仓库同样写进数据库，成为 VARCHAR(n) / TIMESTAMPTZ(3)（`litellm/proxy/schema.prisma:2538` 与 `20261109013000_add_alerts/migration.sql:5`）。一点 Prisma 行为要留意：schema 不带 `?` 的标量列表（`String[]`）迁移建成**可空** `TEXT[]`（`20250326162113_baseline/migration.sql:82`），「非空」只在 schema 层成立。
- **枚举列**：类型是 enum 名（JobStatus、ScheduledJobRunStatus、AccountingDeliveryState），落库为同名 PG 枚举类型，成员见 schema 的 enum 块与迁移的 `CREATE TYPE`。
- **约束与默认值**：主键（`@id` / `@@id`）、唯一（`@unique` / `@@unique`）、默认值照录 `@default(…)`，`autoincrement()` 标「自增」；`@updatedAt` 的列由 Prisma 在创建/更新时写时间。外键列在 `@relation(fields: […])` 里声明；删除/更新动作照迁移 SQL 照录，更新一律 CASCADE 时只写删除动作。
- **索引**：`@@index` / `@@unique` 未起名时由 Prisma 生成 `<表>_<列…>_idx` / `<表>_<列…>_key`，本文件的名字逐条与迁移账本核对后照录；`(sort: Desc)` 降序、`type: Gin` 为 GIN 索引。部分索引 schema 表达不了，只存在于迁移（LiteLLM_ShadowEvalJob 的「一次活跃任务」部分唯一索引）。另有 8 个请求日志索引不进迁移——`CREATE INDEX` 会锁写、`CONCURRENTLY` 在分区父表上被拒——由迁移任务或首个 proxy 在迁移后并发建（`litellm/proxy-extras/litellm_proxy_extras/request_log_indexes.py:1-7`），名字与派生规则一致，索引明细里单独标注。
- **关联字段（不建列）**：Prisma 的关系字段只是导航；持有 `fields:` 的一侧才有外键列，数组侧是反向关系。
- **ClickHouse `spend_logs`**：列照录 Rust crate 迁移（`0006` 建表，`0014`/`0015`/`0016` 三条 ALTER），列顺序含 `ADD COLUMN … AFTER` 的定位；SQL 里的 `{database}` 是部署时的库名占位符。

## LiteLLM_VerificationToken

来源：`litellm/proxy/schema.prisma:715-780`（Prisma model `LiteLLM_VerificationToken`），49 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `key_id` | `key_id` | `String?` | — | 唯一；默认 `uuid()` | `LiteLLM_VerificationToken_key_id_key`（唯一） |
| `token` | `token` | `String` | — | 主键；非空 | — |
| `key_name` | `key_name` | `String?` | — | — | — |
| `key_alias` | `key_alias` | `String?` | — | — | — |
| `soft_budget_cooldown` | `soft_budget_cooldown` | `Boolean` | — | 非空；默认 `false` | — |
| `spend` | `spend` | `Float` | — | 非空；默认 `0.0` | — |
| `total_spend` | `total_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `expires` | `expires` | `DateTime?` | — | — | `LiteLLM_VerificationToken_budget_reset_at_expires_idx`（复合） |
| `models` | `models` | `String[]` | — | 非空 | — |
| `aliases` | `aliases` | `Json` | — | 非空；默认 `"{}"` | — |
| `config` | `config` | `Json` | — | 非空；默认 `"{}"` | — |
| `router_settings` | `router_settings` | `Json?` | — | 默认 `"{}"` | — |
| `user_id` | `user_id` | `String?` | — | — | `LiteLLM_VerificationToken_user_id_team_id_idx`（复合） |
| `team_id` | `team_id` | `String?` | — | — | `LiteLLM_VerificationToken_user_id_team_id_idx`（复合） `LiteLLM_VerificationToken_team_id_idx` |
| `agent_id` | `agent_id` | `String?` | — | — | — |
| `project_id` | `project_id` | `String?` | — | 外键 → `LiteLLM_ProjectTable.project_id`（删除 SET NULL） | — |
| `permissions` | `permissions` | `Json` | — | 非空；默认 `"{}"` | — |
| `max_parallel_requests` | `max_parallel_requests` | `Int?` | — | — | — |
| `metadata` | `metadata` | `Json` | — | 非空；默认 `"{}"` | — |
| `blocked` | `blocked` | `Boolean?` | — | — | — |
| `tpm_limit` | `tpm_limit` | `BigInt?` | — | — | — |
| `rpm_limit` | `rpm_limit` | `BigInt?` | — | — | — |
| `tpd_limit` | `tpd_limit` | `BigInt?` | — | — | — |
| `max_budget` | `max_budget` | `Float?` | — | — | — |
| `budget_duration` | `budget_duration` | `String?` | — | — | — |
| `budget_reset_at` | `budget_reset_at` | `DateTime?` | — | — | `LiteLLM_VerificationToken_budget_reset_at_expires_idx`（复合） |
| `allowed_cache_controls` | `allowed_cache_controls` | `String[]` | — | 非空；默认 `[]` | — |
| `allowed_routes` | `allowed_routes` | `String[]` | — | 非空；默认 `[]` | — |
| `key_type` | `key_type` | `String?` | — | — | — |
| `policies` | `policies` | `String[]` | — | 非空；默认 `[]` | — |
| `access_group_ids` | `access_group_ids` | `String[]` | — | 非空；默认 `[]` | — |
| `model_spend` | `model_spend` | `Json` | — | 非空；默认 `"{}"` | — |
| `model_max_budget` | `model_max_budget` | `Json` | — | 非空；默认 `"{}"` | — |
| `budget_fallbacks` | `budget_fallbacks` | `Json` | — | 非空；默认 `"{}"` | — |
| `budget_id` | `budget_id` | `String?` | — | 外键 → `LiteLLM_BudgetTable.budget_id`（删除 SET NULL） | — |
| `organization_id` | `organization_id` | `String?` | — | 外键 → `LiteLLM_OrganizationTable.organization_id`（删除 SET NULL） | — |
| `object_permission_id` | `object_permission_id` | `String?` | — | 外键 → `LiteLLM_ObjectPermissionTable.object_permission_id`（删除 SET NULL） | — |
| `created_at` | `created_at` | `DateTime?` | — | 默认 `now()` | — |
| `created_by` | `created_by` | `String?` | — | — | — |
| `updated_at` | `updated_at` | `DateTime?` | — | 默认 `now()`；自动记录更新时间 | — |
| `updated_by` | `updated_by` | `String?` | — | — | — |
| `settings_updated_at` | `settings_updated_at` | `DateTime?` | — | — | — |
| `last_active` | `last_active` | `DateTime?` | — | — | — |
| `rotation_count` | `rotation_count` | `Int?` | — | 默认 `0` | — |
| `auto_rotate` | `auto_rotate` | `Boolean?` | — | 默认 `false` | — |
| `rotation_interval` | `rotation_interval` | `String?` | — | — | — |
| `last_rotation_at` | `last_rotation_at` | `DateTime?` | — | — | — |
| `key_rotation_at` | `key_rotation_at` | `DateTime?` | — | — | — |
| `budget_limits` | `budget_limits` | `Json?` | — | — | — |

索引明细：

- `LiteLLM_VerificationToken_user_id_team_id_idx`：列：`user_id`、`team_id`（顺序）。
- `LiteLLM_VerificationToken_budget_reset_at_expires_idx`：列：`budget_reset_at`、`expires`（顺序）。

关联字段（不建列）：

- `litellm_budget_table LiteLLM_BudgetTable?`：@relation，外键列 `budget_id` → `LiteLLM_BudgetTable.budget_id`（删除 SET NULL）。
- `litellm_organization_table LiteLLM_OrganizationTable?`：@relation，外键列 `organization_id` → `LiteLLM_OrganizationTable.organization_id`（删除 SET NULL）。
- `litellm_project_table LiteLLM_ProjectTable?`：@relation，外键列 `project_id` → `LiteLLM_ProjectTable.project_id`（删除 SET NULL）。
- `object_permission LiteLLM_ObjectPermissionTable?`：@relation，外键列 `object_permission_id` → `LiteLLM_ObjectPermissionTable.object_permission_id`（删除 SET NULL）。
- `jwt_key_mappings LiteLLM_JWTKeyMapping[]`：@relation，反向关系，不建列。

## LiteLLM_JWTKeyMapping

来源：`litellm/proxy/schema.prisma:782-802`（Prisma model `LiteLLM_JWTKeyMapping`），11 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `jwt_issuer` | `jwt_issuer` | `String` | — | 非空；默认 `""` | `LiteLLM_JWTKeyMapping_jwt_issuer_jwt_claim_name_jwt_claim_v_key`（唯一，复合） `LiteLLM_JWTKeyMapping_jwt_issuer_jwt_claim_name_jwt_claim_v_idx`（复合） |
| `jwt_claim_name` | `jwt_claim_name` | `String` | — | 非空 | `LiteLLM_JWTKeyMapping_jwt_issuer_jwt_claim_name_jwt_claim_v_key`（唯一，复合） `LiteLLM_JWTKeyMapping_jwt_issuer_jwt_claim_name_jwt_claim_v_idx`（复合） |
| `jwt_claim_value` | `jwt_claim_value` | `String` | — | 非空 | `LiteLLM_JWTKeyMapping_jwt_issuer_jwt_claim_name_jwt_claim_v_key`（唯一，复合） `LiteLLM_JWTKeyMapping_jwt_issuer_jwt_claim_name_jwt_claim_v_idx`（复合） |
| `token` | `token` | `String` | — | 非空；外键 → `LiteLLM_VerificationToken.token`（删除 CASCADE） | — |
| `description` | `description` | `String?` | — | — | — |
| `is_active` | `is_active` | `Boolean` | — | 非空；默认 `true` | `LiteLLM_JWTKeyMapping_jwt_issuer_jwt_claim_name_jwt_claim_v_idx`（复合） |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `created_by` | `created_by` | `String?` | — | — | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；默认 `now()`；自动记录更新时间 | — |
| `updated_by` | `updated_by` | `String?` | — | — | — |

索引明细：

- `LiteLLM_JWTKeyMapping_jwt_issuer_jwt_claim_name_jwt_claim_v_key`：唯一；列：`jwt_issuer`、`jwt_claim_name`、`jwt_claim_value`（顺序）。
- `LiteLLM_JWTKeyMapping_jwt_issuer_jwt_claim_name_jwt_claim_v_idx`：列：`jwt_issuer`、`jwt_claim_name`、`jwt_claim_value`、`is_active`（顺序）。

关联字段（不建列）：

- `litellm_verification_token LiteLLM_VerificationToken`：@relation，外键列 `token` → `LiteLLM_VerificationToken.token`（删除 CASCADE）。

## LiteLLM_DeprecatedVerificationToken

来源：`litellm/proxy/schema.prisma:805-815`（Prisma model `LiteLLM_DeprecatedVerificationToken`），5 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `token` | `token` | `String` | — | 非空 | `LiteLLM_DeprecatedVerificationToken_token_key`（唯一） `LiteLLM_DeprecatedVerificationToken_token_revoke_at_idx`（复合） |
| `active_token_id` | `active_token_id` | `String` | — | 非空 | — |
| `revoke_at` | `revoke_at` | `DateTime` | — | 非空 | `LiteLLM_DeprecatedVerificationToken_token_revoke_at_idx`（复合） `LiteLLM_DeprecatedVerificationToken_revoke_at_idx` |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |

索引明细：

- `LiteLLM_DeprecatedVerificationToken_token_revoke_at_idx`：列：`token`、`revoke_at`（顺序）。

## LiteLLM_DeletedVerificationToken

来源：`litellm/proxy/schema.prisma:818-882`（Prisma model `LiteLLM_DeletedVerificationToken`），53 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `key_id` | `key_id` | `String?` | — | — | — |
| `id` | `id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `token` | `token` | `String` | — | 非空 | `LiteLLM_DeletedVerificationToken_token_idx` |
| `key_name` | `key_name` | `String?` | — | — | — |
| `key_alias` | `key_alias` | `String?` | — | — | `LiteLLM_DeletedVerificationToken_key_alias_idx` |
| `soft_budget_cooldown` | `soft_budget_cooldown` | `Boolean` | — | 非空；默认 `false` | — |
| `spend` | `spend` | `Float` | — | 非空；默认 `0.0` | — |
| `total_spend` | `total_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `expires` | `expires` | `DateTime?` | — | — | — |
| `models` | `models` | `String[]` | — | 非空 | — |
| `aliases` | `aliases` | `Json` | — | 非空；默认 `"{}"` | — |
| `config` | `config` | `Json` | — | 非空；默认 `"{}"` | — |
| `user_id` | `user_id` | `String?` | — | — | `LiteLLM_DeletedVerificationToken_user_id_idx` |
| `team_id` | `team_id` | `String?` | — | — | `LiteLLM_DeletedVerificationToken_team_id_idx` |
| `agent_id` | `agent_id` | `String?` | — | — | — |
| `project_id` | `project_id` | `String?` | — | — | — |
| `permissions` | `permissions` | `Json` | — | 非空；默认 `"{}"` | — |
| `max_parallel_requests` | `max_parallel_requests` | `Int?` | — | — | — |
| `metadata` | `metadata` | `Json` | — | 非空；默认 `"{}"` | — |
| `blocked` | `blocked` | `Boolean?` | — | — | — |
| `tpm_limit` | `tpm_limit` | `BigInt?` | — | — | — |
| `rpm_limit` | `rpm_limit` | `BigInt?` | — | — | — |
| `tpd_limit` | `tpd_limit` | `BigInt?` | — | — | — |
| `max_budget` | `max_budget` | `Float?` | — | — | — |
| `budget_duration` | `budget_duration` | `String?` | — | — | — |
| `budget_reset_at` | `budget_reset_at` | `DateTime?` | — | — | — |
| `allowed_cache_controls` | `allowed_cache_controls` | `String[]` | — | 非空；默认 `[]` | — |
| `allowed_routes` | `allowed_routes` | `String[]` | — | 非空；默认 `[]` | — |
| `key_type` | `key_type` | `String?` | — | — | — |
| `policies` | `policies` | `String[]` | — | 非空；默认 `[]` | — |
| `access_group_ids` | `access_group_ids` | `String[]` | — | 非空；默认 `[]` | — |
| `model_spend` | `model_spend` | `Json` | — | 非空；默认 `"{}"` | — |
| `model_max_budget` | `model_max_budget` | `Json` | — | 非空；默认 `"{}"` | — |
| `budget_fallbacks` | `budget_fallbacks` | `Json` | — | 非空；默认 `"{}"` | — |
| `router_settings` | `router_settings` | `Json?` | — | 默认 `"{}"` | — |
| `budget_id` | `budget_id` | `String?` | — | — | — |
| `organization_id` | `organization_id` | `String?` | — | — | `LiteLLM_DeletedVerificationToken_organization_id_idx` |
| `object_permission_id` | `object_permission_id` | `String?` | — | — | — |
| `created_at` | `created_at` | `DateTime?` | — | — | `LiteLLM_DeletedVerificationToken_created_at_idx` |
| `created_by` | `created_by` | `String?` | — | — | — |
| `updated_at` | `updated_at` | `DateTime?` | — | — | — |
| `updated_by` | `updated_by` | `String?` | — | — | — |
| `settings_updated_at` | `settings_updated_at` | `DateTime?` | — | — | — |
| `last_active` | `last_active` | `DateTime?` | — | — | — |
| `rotation_count` | `rotation_count` | `Int?` | — | 默认 `0` | — |
| `auto_rotate` | `auto_rotate` | `Boolean?` | — | 默认 `false` | — |
| `rotation_interval` | `rotation_interval` | `String?` | — | — | — |
| `last_rotation_at` | `last_rotation_at` | `DateTime?` | — | — | — |
| `key_rotation_at` | `key_rotation_at` | `DateTime?` | — | — | — |
| `deleted_at` | `deleted_at` | `DateTime` | — | 非空；默认 `now()` | `LiteLLM_DeletedVerificationToken_deleted_at_idx` |
| `deleted_by` | `deleted_by` | `String?` | — | — | — |
| `deleted_by_api_key` | `deleted_by_api_key` | `String?` | — | — | — |
| `litellm_changed_by` | `litellm_changed_by` | `String?` | — | — | — |

## LiteLLM_EndUserTable

来源：`litellm/proxy/schema.prisma:884-897`（Prisma model `LiteLLM_EndUserTable`），10 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `user_id` | `user_id` | `String` | — | 主键；非空 | — |
| `alias` | `alias` | `String?` | — | — | — |
| `spend` | `spend` | `Float` | — | 非空；默认 `0.0` | — |
| `spend_reset_window` | `spend_reset_window` | `String?` | — | — | — |
| `allowed_model_region` | `allowed_model_region` | `String?` | — | — | — |
| `default_model` | `default_model` | `String?` | — | — | — |
| `models` | `models` | `String[]` | — | 非空；默认 `[]` | — |
| `budget_id` | `budget_id` | `String?` | — | 外键 → `LiteLLM_BudgetTable.budget_id`（删除 SET NULL） | — |
| `object_permission_id` | `object_permission_id` | `String?` | — | 外键 → `LiteLLM_ObjectPermissionTable.object_permission_id`（删除 SET NULL） | — |
| `blocked` | `blocked` | `Boolean` | — | 非空；默认 `false` | — |

索引明细：

- `LiteLLM_EndUserTable_restricted_idx`：`user_id` 上的索引；不在迁移账本里，由 `litellm/proxy-extras/litellm_proxy_extras/litellm/proxy-extras/litellm_proxy_extras/request_log_indexes.py:74` 在迁移后并发建。

关联字段（不建列）：

- `litellm_budget_table LiteLLM_BudgetTable?`：@relation，外键列 `budget_id` → `LiteLLM_BudgetTable.budget_id`（删除 SET NULL）。
- `object_permission LiteLLM_ObjectPermissionTable?`：@relation，外键列 `object_permission_id` → `LiteLLM_ObjectPermissionTable.object_permission_id`（删除 SET NULL）。

## LiteLLM_VerifiedSubject

来源：`litellm/proxy/schema.prisma:332-344`（Prisma model `LiteLLM_VerifiedSubject`），8 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `subject_id` | `subject_id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `issuer` | `issuer` | `String` | — | 非空 | `LiteLLM_VerifiedSubject_issuer_tenant_id_oid_key`（唯一，复合） |
| `tenant_id` | `tenant_id` | `String` | — | 非空 | `LiteLLM_VerifiedSubject_issuer_tenant_id_oid_key`（唯一，复合） |
| `oid` | `oid` | `String` | — | 非空 | `LiteLLM_VerifiedSubject_issuer_tenant_id_oid_key`（唯一，复合） |
| `kind` | `kind` | `String` | — | 非空；默认 `"human"` | — |
| `user_id` | `user_id` | `String?` | — | 外键 → `LiteLLM_UserTable.user_id`（删除 CASCADE） | `LiteLLM_VerifiedSubject_user_id_idx` |
| `verified_via` | `verified_via` | `String` | — | 非空；默认 `"sso_interactive"` | — |
| `verified_at` | `verified_at` | `DateTime` | — | 非空；默认 `now()` | — |

索引明细：

- `LiteLLM_VerifiedSubject_issuer_tenant_id_oid_key`：唯一；列：`issuer`、`tenant_id`、`oid`（顺序）。

关联字段（不建列）：

- `user LiteLLM_UserTable?`：@relation，外键列 `user_id` → `LiteLLM_UserTable.user_id`（删除 CASCADE）。

## LiteLLM_SSOIdentityAssertion

来源：`litellm/proxy/schema.prisma:707-712`（Prisma model `LiteLLM_SSOIdentityAssertion`），4 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `user_id` | `user_id` | `String` | — | 主键；非空 | — |
| `assertion_b64` | `assertion_b64` | `String` | — | 非空 | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；默认 `now()`；自动记录更新时间 | — |

## 来源

- [1] [oss] BerriAI/litellm（MIT；`litellm/enterprise/` 目录为 BerriAI Enterprise 商业许可）commit `8a9378c`：主表定义在 `litellm/proxy/schema.prisma`（2569 行；与 `litellm/schema.prisma`、`litellm/proxy-extras/litellm_proxy_extras/schema.prisma` 逐字相同），各表「来源」行给出 model 所在文件与行号。索引名、外键与删除/更新动作、部分索引与 CHECK 约束，对照 `litellm/proxy-extras/litellm_proxy_extras/migrations/`（276 个迁移）的 SQL 核实；索引/唯一约束默认名 `<表>_<列…>_idx` / `<表>_<列…>_key` 的规则以该迁移账本验证。ClickHouse `spend_logs` 在 `litellm/rust/crates/spend-clickhouse/migrations/`。
