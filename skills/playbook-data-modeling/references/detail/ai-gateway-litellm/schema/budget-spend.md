# litellm 表结构：预算与限额

> 控制面的表由 Prisma schema（litellm/proxy/schema.prisma，PostgreSQL）声明、迁移 SQL 落库，ClickHouse 的流水表由 Rust crate 的迁移 SQL 建；本文件逐列照录源码定义，由 `scripts/extract/ai-gateway-litellm.mjs` 提取，不做概括。 [1]

> 基线：BerriAI/litellm @ 8a9378c（MIT；`litellm/enterprise/` 目录按 BerriAI Enterprise 许可单独授权，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 4 张表。读法与取舍见 [budget-spend](../budget-spend.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **表名与列名**：表名＝Prisma model 名，混合大小写（迁移 `litellm/proxy-extras/litellm_proxy_extras/migrations/20250326162113_baseline/migration.sql:2` 以 `CREATE TABLE "LiteLLM_BudgetTable"` 证实）；列名＝字段名，`@map("…")` 覆盖（本仓库只有 `created_at` / `updated_at` / `deleted_at` 等少数列带 @map）。`@ignore` 字段 Prisma 不建列，实际列由手写迁移补建（`20261203170000_add_lens_user_privacy/migration.sql:4-5`）。
- **类型**：照录 Prisma 写法；`?`＝可空（不写即 NOT NULL），`[]`＝Postgres 数组。与 PostgreSQL 类型的对应以迁移 SQL 为准：String→TEXT、Int→INTEGER、BigInt→BIGINT、Float→DOUBLE PRECISION、Boolean→BOOLEAN、DateTime→TIMESTAMP(3)、Json→JSONB、Bytes→BYTEA。`@client.VarChar(n)` / `@client.Timestamptz(3)` 在这个仓库同样写进数据库，成为 VARCHAR(n) / TIMESTAMPTZ(3)（`litellm/proxy/schema.prisma:2538` 与 `20261109013000_add_alerts/migration.sql:5`）。一点 Prisma 行为要留意：schema 不带 `?` 的标量列表（`String[]`）迁移建成**可空** `TEXT[]`（`20250326162113_baseline/migration.sql:82`），「非空」只在 schema 层成立。
- **枚举列**：类型是 enum 名（JobStatus、ScheduledJobRunStatus、AccountingDeliveryState），落库为同名 PG 枚举类型，成员见 schema 的 enum 块与迁移的 `CREATE TYPE`。
- **约束与默认值**：主键（`@id` / `@@id`）、唯一（`@unique` / `@@unique`）、默认值照录 `@default(…)`，`autoincrement()` 标「自增」；`@updatedAt` 的列由 Prisma 在创建/更新时写时间。外键列在 `@relation(fields: […])` 里声明；删除/更新动作照迁移 SQL 照录，更新一律 CASCADE 时只写删除动作。
- **索引**：`@@index` / `@@unique` 未起名时由 Prisma 生成 `<表>_<列…>_idx` / `<表>_<列…>_key`，本文件的名字逐条与迁移账本核对后照录；`(sort: Desc)` 降序、`type: Gin` 为 GIN 索引。部分索引 schema 表达不了，只存在于迁移（LiteLLM_ShadowEvalJob 的「一次活跃任务」部分唯一索引）。另有 8 个请求日志索引不进迁移——`CREATE INDEX` 会锁写、`CONCURRENTLY` 在分区父表上被拒——由迁移任务或首个 proxy 在迁移后并发建（`litellm/proxy-extras/litellm_proxy_extras/request_log_indexes.py:1-7`），名字与派生规则一致，索引明细里单独标注。
- **关联字段（不建列）**：Prisma 的关系字段只是导航；持有 `fields:` 的一侧才有外键列，数组侧是反向关系。
- **ClickHouse `spend_logs`**：列照录 Rust crate 迁移（`0006` 建表，`0014`/`0015`/`0016` 三条 ALTER），列顺序含 `ADD COLUMN … AFTER` 的定位；SQL 里的 `{database}` 是部署时的库名占位符。

## LiteLLM_BudgetTable

来源：`litellm/proxy/schema.prisma:13-63`（Prisma model `LiteLLM_BudgetTable`），24 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `rollover_max_budget` | `rollover_max_budget` | `Float?` | — | — | — |
| `budget_id` | `budget_id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `name` | `name` | `String?` | — | — | — |
| `max_budget` | `max_budget` | `Float?` | — | — | — |
| `soft_budget` | `soft_budget` | `Float?` | — | — | — |
| `max_parallel_requests` | `max_parallel_requests` | `Int?` | — | — | — |
| `tpm_limit` | `tpm_limit` | `BigInt?` | — | — | — |
| `rpm_limit` | `rpm_limit` | `BigInt?` | — | — | — |
| `tpd_limit` | `tpd_limit` | `BigInt?` | — | — | — |
| `model_max_budget` | `model_max_budget` | `Json?` | — | — | — |
| `model_tpm_limit` | `model_tpm_limit` | `Json?` | — | — | — |
| `model_rpm_limit` | `model_rpm_limit` | `Json?` | — | — | — |
| `budget_duration` | `budget_duration` | `String?` | — | — | — |
| `budget_limits` | `budget_limits` | `Json?` | — | — | — |
| `cap_policy` | `cap_policy` | `String?` | — | — | — |
| `budget_reset_at` | `budget_reset_at` | `DateTime?` | — | — | — |
| `budget_reset_count` | `budget_reset_count` | `Int` | — | 非空；默认 `0` | — |
| `allowed_models` | `allowed_models` | `String[]` | — | 非空；默认 `[]` | — |
| `temp_budget_increase` | `temp_budget_increase` | `Float?` | — | — | — |
| `temp_budget_expiry` | `temp_budget_expiry` | `DateTime?` | — | — | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `created_by` | `created_by` | `String` | — | 非空 | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；默认 `now()`；自动记录更新时间 | — |
| `updated_by` | `updated_by` | `String` | — | 非空 | — |

关联字段（不建列）：

- `apps LiteLLM_AppTable[]`：@relation("AppBudget")，反向关系，不建列。
- `app_groups LiteLLM_AppGroupTable[]`：@relation("AppGroupBudget")，反向关系，不建列。
- `app_group_org_budgets LiteLLM_AppGroupCustomerOrgTable[]`：@relation("AppGroupOrgBudget")，反向关系，不建列。
- `app_default_tiers LiteLLM_AppTable[]`：@relation("AppDefaultTier")，反向关系，不建列。
- `app_default_members LiteLLM_AppTable[]`：@relation("AppDefaultMember")，反向关系，不建列。
- `app_org_tiers LiteLLM_AppCustomerOrgTable[]`：@relation("AppOrgTier")，反向关系，不建列。
- `app_org_budgets LiteLLM_AppCustomerOrgTable[]`：@relation("AppOrgBudget")，反向关系，不建列。
- `app_member_budgets LiteLLM_AppCustomerMemberTable[]`：@relation("AppMemberBudget")，反向关系，不建列。
- `app_org_overrides LiteLLM_AppCustomerOrgTable[]`：@relation("AppOrgOverride")，反向关系，不建列。
- `app_org_members LiteLLM_AppCustomerOrgTable[]`：@relation("AppOrgMember")，反向关系，不建列。
- `app_member_overrides LiteLLM_AppCustomerMemberTable[]`：@relation("AppMemberOverride")，反向关系，不建列。
- `customer_organization_defaults LiteLLM_CustomerOrganizationTable[]`：@relation("CustomerOrganizationDefaultBudget")，反向关系，不建列。
- `customer_organizations LiteLLM_CustomerOrganizationTable[]`：@relation("CustomerOrganizationBudget")，反向关系，不建列。
- `customer_teams LiteLLM_CustomerTeamTable[]`：@relation("CustomerTeamBudget")，反向关系，不建列。
- `customer_members LiteLLM_CustomerMemberTable[]`：@relation("CustomerMemberBudget")，反向关系，不建列。
- `customer_member_overrides LiteLLM_CustomerMemberTable[]`：@relation("CustomerMemberBudgetOverride")，反向关系，不建列。
- `customer_team_overrides LiteLLM_CustomerTeamTable[]`：@relation("CustomerTeamBudgetOverride")，反向关系，不建列。
- `organization LiteLLM_OrganizationTable[]`：@relation，反向关系，不建列。
- `projects LiteLLM_ProjectTable[]`：@relation，反向关系，不建列。
- `keys LiteLLM_VerificationToken[]`：@relation，反向关系，不建列。
- `end_users LiteLLM_EndUserTable[]`：@relation，反向关系，不建列。
- `tags LiteLLM_TagTable[]`：@relation，反向关系，不建列。
- `model_access_groups LiteLLM_ModelAccessGroupBudgetTable[]`：@relation，反向关系，不建列。
- `team_membership LiteLLM_TeamMembership[]`：@relation，反向关系，不建列。
- `organization_membership LiteLLM_OrganizationMembership[]`：@relation，反向关系，不建列。

## LiteLLM_BudgetWindowSpend

来源：`litellm/proxy/schema.prisma:981-991`（Prisma model `LiteLLM_BudgetWindowSpend`），7 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `entity_type` | `entity_type` | `String` | — | 主键；非空 | — |
| `entity_id` | `entity_id` | `String` | — | 主键；非空 | — |
| `window_duration` | `window_duration` | `String` | — | 主键；非空 | — |
| `window_start` | `window_start` | `DateTime` | — | 非空 | — |
| `spend` | `spend` | `Float` | — | 非空；默认 `0.0` | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；自动记录更新时间 | — |

索引明细：

- `LiteLLM_BudgetWindowSpend_pkey`（主键）：列：`entity_type`、`entity_id`、`window_duration`（顺序）。

## LiteLLM_ModelAccessGroupBudgetTable

来源：`litellm/proxy/schema.prisma:902-911`（Prisma model `LiteLLM_ModelAccessGroupBudgetTable`），7 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `access_group_name` | `access_group_name` | `String` | — | 主键；非空 | — |
| `spend` | `spend` | `Float` | — | 非空；默认 `0.0` | — |
| `budget_id` | `budget_id` | `String?` | — | 外键 → `LiteLLM_BudgetTable.budget_id`（删除 SET NULL） | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `created_by` | `created_by` | `String?` | — | — | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；默认 `now()`；自动记录更新时间 | — |
| `updated_by` | `updated_by` | `String?` | — | — | — |

关联字段（不建列）：

- `litellm_budget_table LiteLLM_BudgetTable?`：@relation，外键列 `budget_id` → `LiteLLM_BudgetTable.budget_id`（删除 SET NULL）。

## LiteLLM_TagTable

来源：`litellm/proxy/schema.prisma:914-925`（Prisma model `LiteLLM_TagTable`），9 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `tag_name` | `tag_name` | `String` | — | 主键；非空 | — |
| `description` | `description` | `String?` | — | — | — |
| `models` | `models` | `String[]` | — | 非空 | — |
| `model_info` | `model_info` | `Json?` | — | — | — |
| `spend` | `spend` | `Float` | — | 非空；默认 `0.0` | — |
| `budget_id` | `budget_id` | `String?` | — | 外键 → `LiteLLM_BudgetTable.budget_id`（删除 SET NULL） | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `created_by` | `created_by` | `String?` | — | — | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；默认 `now()`；自动记录更新时间 | — |

关联字段（不建列）：

- `litellm_budget_table LiteLLM_BudgetTable?`：@relation，外键列 `budget_id` → `LiteLLM_BudgetTable.budget_id`（删除 SET NULL）。

## 来源

- [1] [oss] BerriAI/litellm（MIT；`litellm/enterprise/` 目录为 BerriAI Enterprise 商业许可）commit `8a9378c`：主表定义在 `litellm/proxy/schema.prisma`（2569 行；与 `litellm/schema.prisma`、`litellm/proxy-extras/litellm_proxy_extras/schema.prisma` 逐字相同），各表「来源」行给出 model 所在文件与行号。索引名、外键与删除/更新动作、部分索引与 CHECK 约束，对照 `litellm/proxy-extras/litellm_proxy_extras/migrations/`（276 个迁移）的 SQL 核实；索引/唯一约束默认名 `<表>_<列…>_idx` / `<表>_<列…>_key` 的规则以该迁移账本验证。ClickHouse `spend_logs` 在 `litellm/rust/crates/spend-clickhouse/migrations/`。
