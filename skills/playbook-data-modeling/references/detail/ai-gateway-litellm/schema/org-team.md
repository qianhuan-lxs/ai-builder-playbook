# litellm 表结构：组织、团队与客户层级

> 控制面的表由 Prisma schema（litellm/proxy/schema.prisma，PostgreSQL）声明、迁移 SQL 落库，ClickHouse 的流水表由 Rust crate 的迁移 SQL 建；本文件逐列照录源码定义，由 `scripts/extract/ai-gateway-litellm.mjs` 提取，不做概括。 [1]

> 基线：BerriAI/litellm @ 8a9378c（MIT；`litellm/enterprise/` 目录按 BerriAI Enterprise 许可单独授权，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 21 张表。读法与取舍见 [org-team](../org-team.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **表名与列名**：表名＝Prisma model 名，混合大小写（迁移 `litellm/proxy-extras/litellm_proxy_extras/migrations/20250326162113_baseline/migration.sql:2` 以 `CREATE TABLE "LiteLLM_BudgetTable"` 证实）；列名＝字段名，`@map("…")` 覆盖（本仓库只有 `created_at` / `updated_at` / `deleted_at` 等少数列带 @map）。`@ignore` 字段 Prisma 不建列，实际列由手写迁移补建（`20261203170000_add_lens_user_privacy/migration.sql:4-5`）。
- **类型**：照录 Prisma 写法；`?`＝可空（不写即 NOT NULL），`[]`＝Postgres 数组。与 PostgreSQL 类型的对应以迁移 SQL 为准：String→TEXT、Int→INTEGER、BigInt→BIGINT、Float→DOUBLE PRECISION、Boolean→BOOLEAN、DateTime→TIMESTAMP(3)、Json→JSONB、Bytes→BYTEA。`@client.VarChar(n)` / `@client.Timestamptz(3)` 在这个仓库同样写进数据库，成为 VARCHAR(n) / TIMESTAMPTZ(3)（`litellm/proxy/schema.prisma:2538` 与 `20261109013000_add_alerts/migration.sql:5`）。一点 Prisma 行为要留意：schema 不带 `?` 的标量列表（`String[]`）迁移建成**可空** `TEXT[]`（`20250326162113_baseline/migration.sql:82`），「非空」只在 schema 层成立。
- **枚举列**：类型是 enum 名（JobStatus、ScheduledJobRunStatus、AccountingDeliveryState），落库为同名 PG 枚举类型，成员见 schema 的 enum 块与迁移的 `CREATE TYPE`。
- **约束与默认值**：主键（`@id` / `@@id`）、唯一（`@unique` / `@@unique`）、默认值照录 `@default(…)`，`autoincrement()` 标「自增」；`@updatedAt` 的列由 Prisma 在创建/更新时写时间。外键列在 `@relation(fields: […])` 里声明；删除/更新动作照迁移 SQL 照录，更新一律 CASCADE 时只写删除动作。
- **索引**：`@@index` / `@@unique` 未起名时由 Prisma 生成 `<表>_<列…>_idx` / `<表>_<列…>_key`，本文件的名字逐条与迁移账本核对后照录；`(sort: Desc)` 降序、`type: Gin` 为 GIN 索引。部分索引 schema 表达不了，只存在于迁移（LiteLLM_ShadowEvalJob 的「一次活跃任务」部分唯一索引）。另有 8 个请求日志索引不进迁移——`CREATE INDEX` 会锁写、`CONCURRENTLY` 在分区父表上被拒——由迁移任务或首个 proxy 在迁移后并发建（`litellm/proxy-extras/litellm_proxy_extras/request_log_indexes.py:1-7`），名字与派生规则一致，索引明细里单独标注。
- **关联字段（不建列）**：Prisma 的关系字段只是导航；持有 `fields:` 的一侧才有外键列，数组侧是反向关系。
- **ClickHouse `spend_logs`**：列照录 Rust crate 迁移（`0006` 建表，`0014`/`0015`/`0016` 三条 ALTER），列顺序含 `ADD COLUMN … AFTER` 的定位；SQL 里的 `{database}` 是部署时的库名占位符。

## LiteLLM_OrganizationTable

来源：`litellm/proxy/schema.prisma:349-368`（Prisma model `LiteLLM_OrganizationTable`），12 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `organization_id` | `organization_id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `organization_alias` | `organization_alias` | `String` | — | 非空 | — |
| `budget_id` | `budget_id` | `String` | — | 非空；外键 → `LiteLLM_BudgetTable.budget_id`（删除 RESTRICT） | — |
| `metadata` | `metadata` | `Json` | — | 非空；默认 `"{}"` | — |
| `models` | `models` | `String[]` | — | 非空 | — |
| `spend` | `spend` | `Float` | — | 非空；默认 `0.0` | — |
| `model_spend` | `model_spend` | `Json` | — | 非空；默认 `"{}"` | — |
| `object_permission_id` | `object_permission_id` | `String?` | — | 外键 → `LiteLLM_ObjectPermissionTable.object_permission_id`（删除 SET NULL） | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `created_by` | `created_by` | `String` | — | 非空 | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；默认 `now()`；自动记录更新时间 | — |
| `updated_by` | `updated_by` | `String` | — | 非空 | — |

关联字段（不建列）：

- `litellm_budget_table LiteLLM_BudgetTable?`：@relation，外键列 `budget_id` → `LiteLLM_BudgetTable.budget_id`（删除 RESTRICT）。
- `teams LiteLLM_TeamTable[]`：@relation，反向关系，不建列。
- `users LiteLLM_UserTable[]`：@relation，反向关系，不建列。
- `keys LiteLLM_VerificationToken[]`：@relation，反向关系，不建列。
- `members LiteLLM_OrganizationMembership[]`：@relation("OrganizationToMembership")，反向关系，不建列。
- `object_permission LiteLLM_ObjectPermissionTable?`：@relation，外键列 `object_permission_id` → `LiteLLM_ObjectPermissionTable.object_permission_id`（删除 SET NULL）。

## LiteLLM_TeamTable

来源：`litellm/proxy/schema.prisma:383-424`（Prisma model `LiteLLM_TeamTable`），31 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `team_id` | `team_id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `team_alias` | `team_alias` | `String?` | — | — | `LiteLLM_TeamTable_team_alias_idx` |
| `organization_id` | `organization_id` | `String?` | — | 外键 → `LiteLLM_OrganizationTable.organization_id`（删除 SET NULL） | `LiteLLM_TeamTable_organization_id_idx` |
| `object_permission_id` | `object_permission_id` | `String?` | — | 外键 → `LiteLLM_ObjectPermissionTable.object_permission_id`（删除 SET NULL） | — |
| `admins` | `admins` | `String[]` | — | 非空 | — |
| `members` | `members` | `String[]` | — | 非空 | — |
| `members_with_roles` | `members_with_roles` | `Json` | — | 非空；默认 `"{}"` | — |
| `metadata` | `metadata` | `Json` | — | 非空；默认 `"{}"` | — |
| `max_budget` | `max_budget` | `Float?` | — | — | — |
| `soft_budget` | `soft_budget` | `Float?` | — | — | — |
| `spend` | `spend` | `Float` | — | 非空；默认 `0.0` | — |
| `models` | `models` | `String[]` | — | 非空 | — |
| `max_parallel_requests` | `max_parallel_requests` | `Int?` | — | — | — |
| `tpm_limit` | `tpm_limit` | `BigInt?` | — | — | — |
| `rpm_limit` | `rpm_limit` | `BigInt?` | — | — | — |
| `tpd_limit` | `tpd_limit` | `BigInt?` | — | — | — |
| `budget_duration` | `budget_duration` | `String?` | — | — | — |
| `budget_reset_at` | `budget_reset_at` | `DateTime?` | — | — | — |
| `blocked` | `blocked` | `Boolean` | — | 非空；默认 `false` | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | `LiteLLM_TeamTable_created_at_idx` |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；默认 `now()`；自动记录更新时间 | — |
| `model_spend` | `model_spend` | `Json` | — | 非空；默认 `"{}"` | — |
| `model_max_budget` | `model_max_budget` | `Json` | — | 非空；默认 `"{}"` | — |
| `router_settings` | `router_settings` | `Json?` | — | 默认 `"{}"` | — |
| `team_member_permissions` | `team_member_permissions` | `String[]` | — | 非空；默认 `[]` | — |
| `access_group_ids` | `access_group_ids` | `String[]` | — | 非空；默认 `[]` | — |
| `policies` | `policies` | `String[]` | — | 非空；默认 `[]` | — |
| `default_team_member_models` | `default_team_member_models` | `String[]` | — | 非空；默认 `[]` | — |
| `budget_limits` | `budget_limits` | `Json?` | — | — | — |
| `model_id` | `model_id` | `Int?` | — | 唯一；外键 → `LiteLLM_ModelTable.id`（删除 SET NULL） | `LiteLLM_TeamTable_model_id_key`（唯一） |
| `allow_team_guardrail_config` | `allow_team_guardrail_config` | `Boolean` | — | 非空；默认 `false` | — |

关联字段（不建列）：

- `litellm_organization_table LiteLLM_OrganizationTable?`：@relation，外键列 `organization_id` → `LiteLLM_OrganizationTable.organization_id`（删除 SET NULL）。
- `litellm_model_table LiteLLM_ModelTable?`：@relation，外键列 `model_id` → `LiteLLM_ModelTable.id`（删除 SET NULL）。
- `object_permission LiteLLM_ObjectPermissionTable?`：@relation，外键列 `object_permission_id` → `LiteLLM_ObjectPermissionTable.object_permission_id`（删除 SET NULL）。
- `projects LiteLLM_ProjectTable[]`：@relation，反向关系，不建列。
- `ai_tool_spend LiteLLM_TeamAIToolSpend[]`：@relation，反向关系，不建列。

## LiteLLM_UserTable

来源：`litellm/proxy/schema.prisma:502-544`（Prisma model `LiteLLM_UserTable`），32 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `lens_self_opted_out` | `lens_self_opted_out` | `Boolean` | — | 非空；默认 `false`；Prisma 不管（@ignore），列由手写迁移建 | — |
| `lens_admin_excluded` | `lens_admin_excluded` | `Boolean` | — | 非空；默认 `false`；Prisma 不管（@ignore），列由手写迁移建 | — |
| `rollover_max_budget` | `rollover_max_budget` | `Float?` | — | — | — |
| `rollover_credit` | `rollover_credit` | `Float?` | — | — | — |
| `budget_limits` | `budget_limits` | `Json?` | — | — | — |
| `user_id` | `user_id` | `String` | — | 主键；非空 | — |
| `user_alias` | `user_alias` | `String?` | — | — | — |
| `team_id` | `team_id` | `String?` | — | — | — |
| `sso_user_id` | `sso_user_id` | `String?` | — | 唯一 | `LiteLLM_UserTable_sso_user_id_key`（唯一） |
| `organization_id` | `organization_id` | `String?` | — | 外键 → `LiteLLM_OrganizationTable.organization_id`（删除 SET NULL） | — |
| `object_permission_id` | `object_permission_id` | `String?` | — | 外键 → `LiteLLM_ObjectPermissionTable.object_permission_id`（删除 SET NULL） | — |
| `password` | `password` | `String?` | — | — | — |
| `password_reset_required` | `password_reset_required` | `Boolean?` | — | — | — |
| `last_breach_check_at` | `last_breach_check_at` | `DateTime?` | — | — | — |
| `teams` | `teams` | `String[]` | — | 非空；默认 `[]` | — |
| `user_role` | `user_role` | `String?` | — | — | — |
| `max_budget` | `max_budget` | `Float?` | — | — | — |
| `spend` | `spend` | `Float` | — | 非空；默认 `0.0` | — |
| `user_email` | `user_email` | `String?` | — | — | — |
| `models` | `models` | `String[]` | — | 非空 | — |
| `metadata` | `metadata` | `Json` | — | 非空；默认 `"{}"` | — |
| `max_parallel_requests` | `max_parallel_requests` | `Int?` | — | — | — |
| `tpm_limit` | `tpm_limit` | `BigInt?` | — | — | — |
| `rpm_limit` | `rpm_limit` | `BigInt?` | — | — | — |
| `budget_duration` | `budget_duration` | `String?` | — | — | — |
| `budget_reset_at` | `budget_reset_at` | `DateTime?` | — | — | — |
| `allowed_cache_controls` | `allowed_cache_controls` | `String[]` | — | 非空；默认 `[]` | — |
| `policies` | `policies` | `String[]` | — | 非空；默认 `[]` | — |
| `model_spend` | `model_spend` | `Json` | — | 非空；默认 `"{}"` | — |
| `model_max_budget` | `model_max_budget` | `Json` | — | 非空；默认 `"{}"` | — |
| `created_at` | `created_at` | `DateTime?` | — | 默认 `now()` | — |
| `updated_at` | `updated_at` | `DateTime?` | — | 默认 `now()`；自动记录更新时间 | — |

索引明细：

- `LiteLLM_UserTable_user_email_lower_idx`：列：`LOWER("user_email")`（表达式）（仅迁移：`litellm/proxy-extras/litellm_proxy_extras/migrations/20260108_add_user_email_lower_idx/migration.sql:9-9`）。

关联字段（不建列）：

- `verified_subjects LiteLLM_VerifiedSubject[]`：@relation，反向关系，不建列。
- `litellm_organization_table LiteLLM_OrganizationTable?`：@relation，外键列 `organization_id` → `LiteLLM_OrganizationTable.organization_id`（删除 SET NULL）。
- `organization_memberships LiteLLM_OrganizationMembership[]`：@relation，反向关系，不建列。
- `invitations_created LiteLLM_InvitationLink[]`：@relation("CreatedBy")，反向关系，不建列。
- `invitations_updated LiteLLM_InvitationLink[]`：@relation("UpdatedBy")，反向关系，不建列。
- `invitations_user LiteLLM_InvitationLink[]`：@relation("UserId")，反向关系，不建列。
- `object_permission LiteLLM_ObjectPermissionTable?`：@relation，外键列 `object_permission_id` → `LiteLLM_ObjectPermissionTable.object_permission_id`（删除 SET NULL）。

## LiteLLM_ProjectTable

来源：`litellm/proxy/schema.prisma:427-451`（Prisma model `LiteLLM_ProjectTable`），17 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `project_id` | `project_id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `project_alias` | `project_alias` | `String?` | — | — | — |
| `description` | `description` | `String?` | — | — | — |
| `team_id` | `team_id` | `String?` | — | 外键 → `LiteLLM_TeamTable.team_id`（删除 SET NULL） | — |
| `budget_id` | `budget_id` | `String?` | — | 外键 → `LiteLLM_BudgetTable.budget_id`（删除 SET NULL） | — |
| `metadata` | `metadata` | `Json` | — | 非空；默认 `"{}"` | — |
| `models` | `models` | `String[]` | — | 非空 | — |
| `spend` | `spend` | `Float` | — | 非空；默认 `0.0` | — |
| `model_spend` | `model_spend` | `Json` | — | 非空；默认 `"{}"` | — |
| `model_rpm_limit` | `model_rpm_limit` | `Json` | — | 非空；默认 `"{}"` | — |
| `model_tpm_limit` | `model_tpm_limit` | `Json` | — | 非空；默认 `"{}"` | — |
| `blocked` | `blocked` | `Boolean` | — | 非空；默认 `false` | — |
| `object_permission_id` | `object_permission_id` | `String?` | — | 外键 → `LiteLLM_ObjectPermissionTable.object_permission_id`（删除 SET NULL） | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `created_by` | `created_by` | `String` | — | 非空 | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；默认 `now()`；自动记录更新时间 | — |
| `updated_by` | `updated_by` | `String` | — | 非空 | — |

关联字段（不建列）：

- `litellm_team_table LiteLLM_TeamTable?`：@relation，外键列 `team_id` → `LiteLLM_TeamTable.team_id`（删除 SET NULL）。
- `litellm_budget_table LiteLLM_BudgetTable?`：@relation，外键列 `budget_id` → `LiteLLM_BudgetTable.budget_id`（删除 SET NULL）。
- `keys LiteLLM_VerificationToken[]`：@relation，反向关系，不建列。
- `object_permission LiteLLM_ObjectPermissionTable?`：@relation，外键列 `object_permission_id` → `LiteLLM_ObjectPermissionTable.object_permission_id`（删除 SET NULL）。

## LiteLLM_DeletedTeamTable

来源：`litellm/proxy/schema.prisma:454-499`（Prisma model `LiteLLM_DeletedTeamTable`），34 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `team_id` | `team_id` | `String` | — | 非空 | `LiteLLM_DeletedTeamTable_team_id_idx` |
| `team_alias` | `team_alias` | `String?` | — | — | `LiteLLM_DeletedTeamTable_team_alias_idx` |
| `organization_id` | `organization_id` | `String?` | — | — | `LiteLLM_DeletedTeamTable_organization_id_idx` |
| `object_permission_id` | `object_permission_id` | `String?` | — | — | — |
| `admins` | `admins` | `String[]` | — | 非空 | — |
| `members` | `members` | `String[]` | — | 非空 | — |
| `members_with_roles` | `members_with_roles` | `Json` | — | 非空；默认 `"{}"` | — |
| `metadata` | `metadata` | `Json` | — | 非空；默认 `"{}"` | — |
| `max_budget` | `max_budget` | `Float?` | — | — | — |
| `soft_budget` | `soft_budget` | `Float?` | — | — | — |
| `spend` | `spend` | `Float` | — | 非空；默认 `0.0` | — |
| `models` | `models` | `String[]` | — | 非空 | — |
| `max_parallel_requests` | `max_parallel_requests` | `Int?` | — | — | — |
| `tpm_limit` | `tpm_limit` | `BigInt?` | — | — | — |
| `rpm_limit` | `rpm_limit` | `BigInt?` | — | — | — |
| `tpd_limit` | `tpd_limit` | `BigInt?` | — | — | — |
| `budget_duration` | `budget_duration` | `String?` | — | — | — |
| `budget_reset_at` | `budget_reset_at` | `DateTime?` | — | — | — |
| `blocked` | `blocked` | `Boolean` | — | 非空；默认 `false` | — |
| `model_spend` | `model_spend` | `Json` | — | 非空；默认 `"{}"` | — |
| `model_max_budget` | `model_max_budget` | `Json` | — | 非空；默认 `"{}"` | — |
| `router_settings` | `router_settings` | `Json?` | — | 默认 `"{}"` | — |
| `team_member_permissions` | `team_member_permissions` | `String[]` | — | 非空；默认 `[]` | — |
| `access_group_ids` | `access_group_ids` | `String[]` | — | 非空；默认 `[]` | — |
| `policies` | `policies` | `String[]` | — | 非空；默认 `[]` | — |
| `model_id` | `model_id` | `Int?` | — | — | — |
| `allow_team_guardrail_config` | `allow_team_guardrail_config` | `Boolean` | — | 非空；默认 `false` | — |
| `created_at` | `created_at` | `DateTime?` | — | — | `LiteLLM_DeletedTeamTable_created_at_idx` |
| `updated_at` | `updated_at` | `DateTime?` | — | — | — |
| `deleted_at` | `deleted_at` | `DateTime` | — | 非空；默认 `now()` | `LiteLLM_DeletedTeamTable_deleted_at_idx` |
| `deleted_by` | `deleted_by` | `String?` | — | — | — |
| `deleted_by_api_key` | `deleted_by_api_key` | `String?` | — | — | — |
| `litellm_changed_by` | `litellm_changed_by` | `String?` | — | — | — |

## LiteLLM_TeamMembership

来源：`litellm/proxy/schema.prisma:1017-1028`（Prisma model `LiteLLM_TeamMembership`），6 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `rollover_credit` | `rollover_credit` | `Float?` | — | — | — |
| `user_id` | `user_id` | `String` | — | 主键；非空 | — |
| `team_id` | `team_id` | `String` | — | 主键；非空 | — |
| `spend` | `spend` | `Float` | — | 非空；默认 `0.0` | — |
| `total_spend` | `total_spend` | `Float` | — | 非空；默认 `0.0` | — |
| `budget_id` | `budget_id` | `String?` | — | 外键 → `LiteLLM_BudgetTable.budget_id`（删除 SET NULL） | — |

索引明细：

- `LiteLLM_TeamMembership_pkey`（主键）：列：`user_id`、`team_id`（顺序）。

关联字段（不建列）：

- `litellm_budget_table LiteLLM_BudgetTable?`：@relation，外键列 `budget_id` → `LiteLLM_BudgetTable.budget_id`（删除 SET NULL）。
- `ai_tool_spend LiteLLM_TeamMemberAIToolSpend[]`：@relation，反向关系，不建列。

## LiteLLM_OrganizationMembership

来源：`litellm/proxy/schema.prisma:1056-1075`（Prisma model `LiteLLM_OrganizationMembership`），7 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `user_id` | `user_id` | `String` | — | 主键；非空；外键 → `LiteLLM_UserTable.user_id`（删除 RESTRICT） | `LiteLLM_OrganizationMembership_user_id_organization_id_key`（唯一，复合） |
| `organization_id` | `organization_id` | `String` | — | 主键；非空；外键 → `LiteLLM_OrganizationTable.organization_id`（删除 RESTRICT） | `LiteLLM_OrganizationMembership_user_id_organization_id_key`（唯一，复合） |
| `user_role` | `user_role` | `String?` | — | — | — |
| `spend` | `spend` | `Float?` | — | 默认 `0.0` | — |
| `budget_id` | `budget_id` | `String?` | — | 外键 → `LiteLLM_BudgetTable.budget_id`（删除 SET NULL） | — |
| `created_at` | `created_at` | `DateTime?` | — | 默认 `now()` | — |
| `updated_at` | `updated_at` | `DateTime?` | — | 默认 `now()`；自动记录更新时间 | — |

索引明细：

- `LiteLLM_OrganizationMembership_pkey`（主键）：列：`user_id`、`organization_id`（顺序）。
- `LiteLLM_OrganizationMembership_user_id_organization_id_key`：唯一；列：`user_id`、`organization_id`（顺序）。

关联字段（不建列）：

- `user LiteLLM_UserTable`：@relation，外键列 `user_id` → `LiteLLM_UserTable.user_id`（删除 RESTRICT）。
- `organization LiteLLM_OrganizationTable`：@relation("OrganizationToMembership")，外键列 `organization_id` → `LiteLLM_OrganizationTable.organization_id`（删除 RESTRICT）。
- `litellm_budget_table LiteLLM_BudgetTable?`：@relation，外键列 `budget_id` → `LiteLLM_BudgetTable.budget_id`（删除 SET NULL）。

## LiteLLM_ObjectPermissionTable

来源：`litellm/proxy/schema.prisma:546-569`（Prisma model `LiteLLM_ObjectPermissionTable`），15 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `object_permission_id` | `object_permission_id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `mcp_servers` | `mcp_servers` | `String[]` | — | 非空；默认 `[]` | — |
| `mcp_access_groups` | `mcp_access_groups` | `String[]` | — | 非空；默认 `[]` | — |
| `mcp_tool_permissions` | `mcp_tool_permissions` | `Json?` | — | — | — |
| `vector_stores` | `vector_stores` | `String[]` | — | 非空；默认 `[]` | — |
| `agents` | `agents` | `String[]` | — | 非空；默认 `[]` | — |
| `agent_access_groups` | `agent_access_groups` | `String[]` | — | 非空；默认 `[]` | — |
| `models` | `models` | `String[]` | — | 非空；默认 `[]` | — |
| `blocked_tools` | `blocked_tools` | `String[]` | — | 非空；默认 `[]` | — |
| `mcp_toolsets` | `mcp_toolsets` | `String[]` | — | 非空；默认 `[]` | — |
| `search_tools` | `search_tools` | `String[]` | — | 非空；默认 `[]` | — |
| `mcp_tool_search_enabled` | `mcp_tool_search_enabled` | `Boolean?` | — | — | — |
| `mcp_auth_profiles` | `mcp_auth_profiles` | `Json?` | — | Prisma 不管（@ignore），列由手写迁移建 | — |
| `skills` | `skills` | `String[]` | — | 非空；默认 `[]` | — |
| `apps` | `apps` | `String[]` | — | 非空；默认 `[]` | — |

关联字段（不建列）：

- `teams LiteLLM_TeamTable[]`：@relation，反向关系，不建列。
- `projects LiteLLM_ProjectTable[]`：@relation，反向关系，不建列。
- `verification_tokens LiteLLM_VerificationToken[]`：@relation，反向关系，不建列。
- `organizations LiteLLM_OrganizationTable[]`：@relation，反向关系，不建列。
- `users LiteLLM_UserTable[]`：@relation，反向关系，不建列。
- `end_users LiteLLM_EndUserTable[]`：@relation，反向关系，不建列。
- `agents_table LiteLLM_AgentsTable[]`：@relation，反向关系，不建列。

## LiteLLM_InvitationLink

来源：`litellm/proxy/schema.prisma:1077-1093`（Prisma model `LiteLLM_InvitationLink`），9 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `user_id` | `user_id` | `String` | — | 非空；外键 → `LiteLLM_UserTable.user_id`（删除 RESTRICT） | — |
| `is_accepted` | `is_accepted` | `Boolean` | — | 非空；默认 `false` | — |
| `accepted_at` | `accepted_at` | `DateTime?` | — | — | — |
| `expires_at` | `expires_at` | `DateTime` | — | 非空 | — |
| `created_at` | `created_at` | `DateTime` | — | 非空 | — |
| `created_by` | `created_by` | `String` | — | 非空；外键 → `LiteLLM_UserTable.user_id`（删除 RESTRICT） | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空 | — |
| `updated_by` | `updated_by` | `String` | — | 非空；外键 → `LiteLLM_UserTable.user_id`（删除 RESTRICT） | — |

关联字段（不建列）：

- `liteLLM_user_table_user LiteLLM_UserTable`：@relation("UserId")，外键列 `user_id` → `LiteLLM_UserTable.user_id`（删除 RESTRICT）。
- `liteLLM_user_table_created LiteLLM_UserTable`：@relation("CreatedBy")，外键列 `created_by` → `LiteLLM_UserTable.user_id`（删除 RESTRICT）。
- `liteLLM_user_table_updated LiteLLM_UserTable`：@relation("UpdatedBy")，外键列 `updated_by` → `LiteLLM_UserTable.user_id`（删除 RESTRICT）。

## LiteLLM_AccessGroupTable

来源：`litellm/proxy/schema.prisma:1927-1947`（Prisma model `LiteLLM_AccessGroupTable`），15 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `access_group_id` | `access_group_id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `access_group_name` | `access_group_name` | `String` | — | 非空；唯一 | `LiteLLM_AccessGroupTable_access_group_name_key`（唯一） |
| `description` | `description` | `String?` | — | — | — |
| `access_model_names` | `access_model_names` | `String[]` | — | 非空；默认 `[]` | — |
| `access_mcp_server_ids` | `access_mcp_server_ids` | `String[]` | — | 非空；默认 `[]` | — |
| `mcp_tool_permissions` | `mcp_tool_permissions` | `Json?` | — | — | — |
| `access_agent_ids` | `access_agent_ids` | `String[]` | — | 非空；默认 `[]` | — |
| `access_skill_names` | `access_skill_names` | `String[]` | — | 非空；默认 `[]` | — |
| `access_vector_store_ids` | `access_vector_store_ids` | `String[]` | — | 非空；默认 `[]` | — |
| `assigned_team_ids` | `assigned_team_ids` | `String[]` | — | 非空；默认 `[]` | — |
| `assigned_key_ids` | `assigned_key_ids` | `String[]` | — | 非空；默认 `[]` | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `created_by` | `created_by` | `String?` | — | — | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；默认 `now()`；自动记录更新时间 | — |
| `updated_by` | `updated_by` | `String?` | — | — | — |

## LiteLLM_AppGroupTable

来源：`litellm/proxy/schema.prisma:65-80`（Prisma model `LiteLLM_AppGroupTable`），11 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `app_group_id` | `app_group_id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `name` | `name` | `String` | — | 非空；唯一 | `LiteLLM_AppGroupTable_name_key`（唯一） |
| `description` | `description` | `String?` | — | — | — |
| `metadata` | `metadata` | `Json?` | — | — | — |
| `budget_id` | `budget_id` | `String?` | — | 外键 → `LiteLLM_BudgetTable.budget_id`（删除 RESTRICT） | — |
| `spend` | `spend` | `Float` | — | 非空；默认 `0.0` | — |
| `spend_reset_window` | `spend_reset_window` | `String?` | — | — | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `created_by` | `created_by` | `String` | — | 非空 | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；默认 `now()`；自动记录更新时间 | — |
| `updated_by` | `updated_by` | `String` | — | 非空 | — |

关联字段（不建列）：

- `budget LiteLLM_BudgetTable?`：@relation("AppGroupBudget")，外键列 `budget_id` → `LiteLLM_BudgetTable.budget_id`（删除 RESTRICT）。
- `apps LiteLLM_AppTable[]`：@relation，反向关系，不建列。
- `customer_organizations LiteLLM_AppGroupCustomerOrgTable[]`：@relation，反向关系，不建列。

## LiteLLM_AppTable

来源：`litellm/proxy/schema.prisma:95-120`（Prisma model `LiteLLM_AppTable`），16 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `app_id` | `app_id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `app_group_id` | `app_group_id` | `String?` | — | 外键 → `LiteLLM_AppGroupTable.app_group_id`（删除 RESTRICT） | `LiteLLM_AppTable_app_group_id_idx` |
| `resource_type` | `resource_type` | `String?` | — | — | `LiteLLM_AppTable_resource_type_resource_id_key`（唯一，复合） |
| `resource_id` | `resource_id` | `String?` | — | — | `LiteLLM_AppTable_resource_type_resource_id_key`（唯一，复合） |
| `alias` | `alias` | `String` | — | 非空；唯一 | `LiteLLM_AppTable_alias_key`（唯一） |
| `spend` | `spend` | `Float` | — | 非空；默认 `0.0` | — |
| `spend_reset_window` | `spend_reset_window` | `String?` | — | — | — |
| `budget_id` | `budget_id` | `String?` | — | 外键 → `LiteLLM_BudgetTable.budget_id`（删除 SET NULL） | — |
| `default_tier_budget_id` | `default_tier_budget_id` | `String?` | — | 外键 → `LiteLLM_BudgetTable.budget_id`（删除 SET NULL） | — |
| `default_customer_member_budget_id` | `default_customer_member_budget_id` | `String?` | — | 外键 → `LiteLLM_BudgetTable.budget_id`（删除 SET NULL） | — |
| `auto_create_customers` | `auto_create_customers` | `Boolean` | — | 非空；默认 `true` | — |
| `customer_margin` | `customer_margin` | `Float?` | — | — | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `created_by` | `created_by` | `String` | — | 非空 | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；默认 `now()`；自动记录更新时间 | — |
| `updated_by` | `updated_by` | `String` | — | 非空 | — |

索引明细：

- `LiteLLM_AppTable_resource_type_resource_id_key`：唯一；列：`resource_type`、`resource_id`（顺序）。

关联字段（不建列）：

- `app_group LiteLLM_AppGroupTable?`：@relation，外键列 `app_group_id` → `LiteLLM_AppGroupTable.app_group_id`（删除 RESTRICT）。
- `budget LiteLLM_BudgetTable?`：@relation("AppBudget")，外键列 `budget_id` → `LiteLLM_BudgetTable.budget_id`（删除 SET NULL）。
- `default_tier_budget LiteLLM_BudgetTable?`：@relation("AppDefaultTier")，外键列 `default_tier_budget_id` → `LiteLLM_BudgetTable.budget_id`（删除 SET NULL）。
- `default_customer_member_budget LiteLLM_BudgetTable?`：@relation("AppDefaultMember")，外键列 `default_customer_member_budget_id` → `LiteLLM_BudgetTable.budget_id`（删除 SET NULL）。
- `customer_organizations LiteLLM_AppCustomerOrgTable[]`：@relation，反向关系，不建列。
- `customer_members LiteLLM_AppCustomerMemberTable[]`：@relation，反向关系，不建列。

## LiteLLM_AppGroupCustomerOrgTable

来源：`litellm/proxy/schema.prisma:82-93`（Prisma model `LiteLLM_AppGroupCustomerOrgTable`），5 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `app_group_id` | `app_group_id` | `String` | — | 主键；非空；外键 → `LiteLLM_AppGroupTable.app_group_id`（删除 CASCADE） | — |
| `customer_org_id` | `customer_org_id` | `String` | — | 主键；非空；外键 → `LiteLLM_CustomerOrganizationTable.customer_org_id`（删除 CASCADE） | `LiteLLM_AppGroupCustomerOrgTable_customer_org_id_idx` |
| `budget_id` | `budget_id` | `String?` | — | 外键 → `LiteLLM_BudgetTable.budget_id`（删除 RESTRICT） | — |
| `spend` | `spend` | `Float` | — | 非空；默认 `0.0` | — |
| `spend_reset_window` | `spend_reset_window` | `String?` | — | — | — |

索引明细：

- `LiteLLM_AppGroupCustomerOrgTable_pkey`（主键）：列：`app_group_id`、`customer_org_id`（顺序）。

关联字段（不建列）：

- `budget LiteLLM_BudgetTable?`：@relation("AppGroupOrgBudget")，外键列 `budget_id` → `LiteLLM_BudgetTable.budget_id`（删除 RESTRICT）。
- `app_group LiteLLM_AppGroupTable`：@relation，外键列 `app_group_id` → `LiteLLM_AppGroupTable.app_group_id`（删除 CASCADE）。
- `customer_org LiteLLM_CustomerOrganizationTable`：@relation，外键列 `customer_org_id` → `LiteLLM_CustomerOrganizationTable.customer_org_id`（删除 CASCADE）。

## LiteLLM_AppCustomerOrgTable

来源：`litellm/proxy/schema.prisma:122-139`（Prisma model `LiteLLM_AppCustomerOrgTable`），9 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `app_id` | `app_id` | `String` | — | 主键；非空；外键 → `LiteLLM_AppTable.app_id`（删除 CASCADE） | — |
| `customer_org_id` | `customer_org_id` | `String` | — | 主键；非空；外键 → `LiteLLM_CustomerOrganizationTable.customer_org_id`（删除 CASCADE） | — |
| `spend` | `spend` | `Float` | — | 非空；默认 `0.0` | — |
| `spend_reset_window` | `spend_reset_window` | `String?` | — | — | — |
| `tier_budget_id` | `tier_budget_id` | `String?` | — | 外键 → `LiteLLM_BudgetTable.budget_id`（删除 SET NULL） | — |
| `budget_id` | `budget_id` | `String?` | — | 外键 → `LiteLLM_BudgetTable.budget_id`（删除 RESTRICT） | — |
| `budget_override_id` | `budget_override_id` | `String?` | — | 外键 → `LiteLLM_BudgetTable.budget_id`（删除 SET NULL） | — |
| `budget_override_expires_at` | `budget_override_expires_at` | `DateTime?` | — | — | — |
| `customer_member_budget_id` | `customer_member_budget_id` | `String?` | — | 外键 → `LiteLLM_BudgetTable.budget_id`（删除 SET NULL） | — |

索引明细：

- `LiteLLM_AppCustomerOrgTable_pkey`（主键）：列：`app_id`、`customer_org_id`（顺序）。

关联字段（不建列）：

- `budget LiteLLM_BudgetTable?`：@relation("AppOrgBudget")，外键列 `budget_id` → `LiteLLM_BudgetTable.budget_id`（删除 RESTRICT）。
- `app LiteLLM_AppTable`：@relation，外键列 `app_id` → `LiteLLM_AppTable.app_id`（删除 CASCADE）。
- `customer_org LiteLLM_CustomerOrganizationTable`：@relation，外键列 `customer_org_id` → `LiteLLM_CustomerOrganizationTable.customer_org_id`（删除 CASCADE）。
- `tier_budget LiteLLM_BudgetTable?`：@relation("AppOrgTier")，外键列 `tier_budget_id` → `LiteLLM_BudgetTable.budget_id`（删除 SET NULL）。
- `budget_override LiteLLM_BudgetTable?`：@relation("AppOrgOverride")，外键列 `budget_override_id` → `LiteLLM_BudgetTable.budget_id`（删除 SET NULL）。
- `customer_member_budget LiteLLM_BudgetTable?`：@relation("AppOrgMember")，外键列 `customer_member_budget_id` → `LiteLLM_BudgetTable.budget_id`（删除 SET NULL）。

## LiteLLM_AppCustomerMemberTable

来源：`litellm/proxy/schema.prisma:141-154`（Prisma model `LiteLLM_AppCustomerMemberTable`），7 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `app_id` | `app_id` | `String` | — | 主键；非空；外键 → `LiteLLM_AppTable.app_id`（删除 CASCADE） | — |
| `customer_member_id` | `customer_member_id` | `String` | — | 主键；非空；外键 → `LiteLLM_CustomerMemberTable.customer_member_id`（删除 CASCADE） | — |
| `spend` | `spend` | `Float` | — | 非空；默认 `0.0` | — |
| `spend_reset_window` | `spend_reset_window` | `String?` | — | — | — |
| `budget_override_id` | `budget_override_id` | `String?` | — | 外键 → `LiteLLM_BudgetTable.budget_id`（删除 SET NULL） | — |
| `budget_id` | `budget_id` | `String?` | — | 外键 → `LiteLLM_BudgetTable.budget_id`（删除 RESTRICT） | — |
| `budget_override_expires_at` | `budget_override_expires_at` | `DateTime?` | — | — | — |

索引明细：

- `LiteLLM_AppCustomerMemberTable_pkey`（主键）：列：`app_id`、`customer_member_id`（顺序）。

关联字段（不建列）：

- `budget LiteLLM_BudgetTable?`：@relation("AppMemberBudget")，外键列 `budget_id` → `LiteLLM_BudgetTable.budget_id`（删除 RESTRICT）。
- `app LiteLLM_AppTable`：@relation，外键列 `app_id` → `LiteLLM_AppTable.app_id`（删除 CASCADE）。
- `customer_member LiteLLM_CustomerMemberTable`：@relation，外键列 `customer_member_id` → `LiteLLM_CustomerMemberTable.customer_member_id`（删除 CASCADE）。
- `budget_override LiteLLM_BudgetTable?`：@relation("AppMemberOverride")，外键列 `budget_override_id` → `LiteLLM_BudgetTable.budget_id`（删除 SET NULL）。

## LiteLLM_CustomerOrganizationTable

来源：`litellm/proxy/schema.prisma:156-174`（Prisma model `LiteLLM_CustomerOrganizationTable`），10 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `spend` | `spend` | `Float` | — | 非空；默认 `0.0` | `LiteLLM_CustomerOrganizationTable_spend_idx` |
| `budget_template_ids` | `budget_template_ids` | `String[]` | — | 非空；默认 `[]` | — |
| `budget_id` | `budget_id` | `String?` | — | 外键 → `LiteLLM_BudgetTable.budget_id`（删除 SET NULL） | — |
| `customer_org_id` | `customer_org_id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `alias` | `alias` | `String?` | — | — | — |
| `default_budget_template_id` | `default_budget_template_id` | `String?` | — | 外键 → `LiteLLM_BudgetTable.budget_id`（删除 SET NULL） | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `created_by` | `created_by` | `String` | — | 非空 | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；默认 `now()`；自动记录更新时间 | — |
| `updated_by` | `updated_by` | `String` | — | 非空 | — |

关联字段（不建列）：

- `app_groups LiteLLM_AppGroupCustomerOrgTable[]`：@relation，反向关系，不建列。
- `apps LiteLLM_AppCustomerOrgTable[]`：@relation，反向关系，不建列。
- `budget LiteLLM_BudgetTable?`：@relation("CustomerOrganizationBudget")，外键列 `budget_id` → `LiteLLM_BudgetTable.budget_id`（删除 SET NULL）。
- `default_budget_template LiteLLM_BudgetTable?`：@relation("CustomerOrganizationDefaultBudget")，外键列 `default_budget_template_id` → `LiteLLM_BudgetTable.budget_id`（删除 SET NULL）。
- `teams LiteLLM_CustomerTeamTable[]`：@relation，反向关系，不建列。
- `members LiteLLM_CustomerMemberTable[]`：@relation，反向关系，不建列。

## LiteLLM_CustomerTeamTable

来源：`litellm/proxy/schema.prisma:176-196`（Prisma model `LiteLLM_CustomerTeamTable`），12 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `spend` | `spend` | `Float` | — | 非空；默认 `0.0` | `LiteLLM_CustomerTeamTable_spend_idx` |
| `spend_reset_window` | `spend_reset_window` | `String?` | — | — | — |
| `customer_team_id` | `customer_team_id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `alias` | `alias` | `String?` | — | — | — |
| `parent_org_id` | `parent_org_id` | `String` | — | 非空；外键 → `LiteLLM_CustomerOrganizationTable.customer_org_id`（删除 RESTRICT） | `LiteLLM_CustomerTeamTable_parent_org_id_idx` |
| `budget_id` | `budget_id` | `String?` | — | 外键 → `LiteLLM_BudgetTable.budget_id`（删除 SET NULL） | `LiteLLM_CustomerTeamTable_budget_id_idx` |
| `budget_override_id` | `budget_override_id` | `String?` | — | 外键 → `LiteLLM_BudgetTable.budget_id`（删除 RESTRICT） | `LiteLLM_CustomerTeamTable_budget_override_id_idx` |
| `budget_override_expires_at` | `budget_override_expires_at` | `DateTime?` | — | — | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `created_by` | `created_by` | `String` | — | 非空 | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；默认 `now()`；自动记录更新时间 | — |
| `updated_by` | `updated_by` | `String` | — | 非空 | — |

关联字段（不建列）：

- `parent_org LiteLLM_CustomerOrganizationTable`：@relation，外键列 `parent_org_id` → `LiteLLM_CustomerOrganizationTable.customer_org_id`（删除 RESTRICT）。
- `budget LiteLLM_BudgetTable?`：@relation("CustomerTeamBudget")，外键列 `budget_id` → `LiteLLM_BudgetTable.budget_id`（删除 SET NULL）。
- `budget_override LiteLLM_BudgetTable?`：@relation("CustomerTeamBudgetOverride")，外键列 `budget_override_id` → `LiteLLM_BudgetTable.budget_id`（删除 RESTRICT）。

## LiteLLM_CustomerMemberTable

来源：`litellm/proxy/schema.prisma:198-222`（Prisma model `LiteLLM_CustomerMemberTable`），13 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `spend` | `spend` | `Float` | — | 非空；默认 `0.0` | `LiteLLM_CustomerMemberTable_spend_idx` |
| `spend_reset_window` | `spend_reset_window` | `String?` | — | — | — |
| `customer_member_id` | `customer_member_id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `alias` | `alias` | `String?` | — | — | — |
| `parent_org_id` | `parent_org_id` | `String` | — | 非空；外键 → `LiteLLM_CustomerOrganizationTable.customer_org_id`（删除 RESTRICT） | `LiteLLM_CustomerMemberTable_parent_org_id_idx` |
| `parent_team_ids` | `parent_team_ids` | `String[]` | — | 非空；默认 `[]` | `LiteLLM_CustomerMemberTable_parent_team_ids_idx`（GIN） |
| `budget_id` | `budget_id` | `String?` | — | 外键 → `LiteLLM_BudgetTable.budget_id`（删除 RESTRICT） | `LiteLLM_CustomerMemberTable_budget_id_idx` |
| `budget_override_id` | `budget_override_id` | `String?` | — | 外键 → `LiteLLM_BudgetTable.budget_id`（删除 RESTRICT） | `LiteLLM_CustomerMemberTable_budget_override_id_idx` |
| `budget_override_expires_at` | `budget_override_expires_at` | `DateTime?` | — | — | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `created_by` | `created_by` | `String` | — | 非空 | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；默认 `now()`；自动记录更新时间 | — |
| `updated_by` | `updated_by` | `String` | — | 非空 | — |

索引明细：

- `LiteLLM_CustomerMemberTable_parent_team_ids_idx`：GIN。

关联字段（不建列）：

- `apps LiteLLM_AppCustomerMemberTable[]`：@relation，反向关系，不建列。
- `parent_org LiteLLM_CustomerOrganizationTable`：@relation，外键列 `parent_org_id` → `LiteLLM_CustomerOrganizationTable.customer_org_id`（删除 RESTRICT）。
- `budget LiteLLM_BudgetTable?`：@relation("CustomerMemberBudget")，外键列 `budget_id` → `LiteLLM_BudgetTable.budget_id`（删除 RESTRICT）。
- `budget_override LiteLLM_BudgetTable?`：@relation("CustomerMemberBudgetOverride")，外键列 `budget_override_id` → `LiteLLM_BudgetTable.budget_id`（删除 RESTRICT）。
- `budget_increase_requests LiteLLM_CustomerBudgetIncreaseRequest[]`：@relation，反向关系，不建列。

## LiteLLM_CustomerBudgetIncreaseRequest

来源：`litellm/proxy/schema.prisma:224-239`（Prisma model `LiteLLM_CustomerBudgetIncreaseRequest`），11 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `request_id` | `request_id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `customer_member_id` | `customer_member_id` | `String` | — | 非空；外键 → `LiteLLM_CustomerMemberTable.customer_member_id`（删除 CASCADE） | `LiteLLM_CustomerBudgetIncreaseRequest_customer_member_id_idx` |
| `requested_max_budget` | `requested_max_budget` | `Float` | — | 非空 | — |
| `expires_at` | `expires_at` | `DateTime?` | — | — | — |
| `reason` | `reason` | `String?` | — | — | — |
| `status` | `status` | `String` | — | 非空；默认 `"pending_review"` | `LiteLLM_CustomerBudgetIncreaseRequest_status_idx` |
| `submitted_by` | `submitted_by` | `String` | — | 非空 | — |
| `submitted_at` | `submitted_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `reviewed_by` | `reviewed_by` | `String?` | — | — | — |
| `reviewed_at` | `reviewed_at` | `DateTime?` | — | — | — |
| `review_notes` | `review_notes` | `String?` | — | — | — |

关联字段（不建列）：

- `customer_member LiteLLM_CustomerMemberTable`：@relation，外键列 `customer_member_id` → `LiteLLM_CustomerMemberTable.customer_member_id`（删除 CASCADE）。

## LiteLLM_UserNotifications

来源：`litellm/proxy/schema.prisma:1009-1015`（Prisma model `LiteLLM_UserNotifications`），5 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `request_id` | `request_id` | `String` | — | 主键；非空 | — |
| `user_id` | `user_id` | `String` | — | 非空 | — |
| `models` | `models` | `String[]` | — | 非空 | — |
| `justification` | `justification` | `String` | — | 非空 | — |
| `status` | `status` | `String` | — | 非空 | — |

## LiteLLM_SubscriptionAccountTable

来源：`litellm/proxy/schema.prisma:2520-2534`（Prisma model `LiteLLM_SubscriptionAccountTable`），11 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `subscription_account_id` | `subscription_account_id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `custom_llm_provider` | `custom_llm_provider` | `String` | — | 非空 | `LiteLLM_SubscriptionAccountTable_provider_account_key`（唯一，复合） |
| `account_id` | `account_id` | `String` | — | 非空 | `LiteLLM_SubscriptionAccountTable_provider_account_key`（唯一，复合） |
| `label` | `label` | `String?` | — | — | — |
| `monthly_fee` | `monthly_fee` | `Float` | — | 非空 | — |
| `currency` | `currency` | `String` | — | 非空 | — |
| `billing_period_start` | `billing_period_start` | `String` | — | 非空 | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `created_by` | `created_by` | `String` | — | 非空 | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；默认 `now()`；自动记录更新时间 | — |
| `updated_by` | `updated_by` | `String` | — | 非空 | — |

索引明细：

- `LiteLLM_SubscriptionAccountTable_provider_account_key`：唯一；列：`custom_llm_provider`、`account_id`（顺序）。

## 来源

- [1] [oss] BerriAI/litellm（MIT；`litellm/enterprise/` 目录为 BerriAI Enterprise 商业许可）commit `8a9378c`：主表定义在 `litellm/proxy/schema.prisma`（2569 行；与 `litellm/schema.prisma`、`litellm/proxy-extras/litellm_proxy_extras/schema.prisma` 逐字相同），各表「来源」行给出 model 所在文件与行号。索引名、外键与删除/更新动作、部分索引与 CHECK 约束，对照 `litellm/proxy-extras/litellm_proxy_extras/migrations/`（276 个迁移）的 SQL 核实；索引/唯一约束默认名 `<表>_<列…>_idx` / `<表>_<列…>_key` 的规则以该迁移账本验证。ClickHouse `spend_logs` 在 `litellm/rust/crates/spend-clickhouse/migrations/`。
