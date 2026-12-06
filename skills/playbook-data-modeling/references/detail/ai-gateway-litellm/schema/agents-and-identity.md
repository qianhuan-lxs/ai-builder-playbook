# litellm 表结构：Agent 与身份

> 控制面的表由 Prisma schema（litellm/proxy/schema.prisma，PostgreSQL）声明、迁移 SQL 落库，ClickHouse 的流水表由 Rust crate 的迁移 SQL 建；本文件逐列照录源码定义，由 `scripts/extract/ai-gateway-litellm.mjs` 提取，不做概括。 [1]

> 基线：BerriAI/litellm @ 8a9378c（MIT；`litellm/enterprise/` 目录按 BerriAI Enterprise 许可单独授权，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 4 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **表名与列名**：表名＝Prisma model 名，混合大小写（迁移 `litellm/proxy-extras/litellm_proxy_extras/migrations/20250326162113_baseline/migration.sql:2` 以 `CREATE TABLE "LiteLLM_BudgetTable"` 证实）；列名＝字段名，`@map("…")` 覆盖（本仓库只有 `created_at` / `updated_at` / `deleted_at` 等少数列带 @map）。`@ignore` 字段 Prisma 不建列，实际列由手写迁移补建（`20261203170000_add_lens_user_privacy/migration.sql:4-5`）。
- **类型**：照录 Prisma 写法；`?`＝可空（不写即 NOT NULL），`[]`＝Postgres 数组。与 PostgreSQL 类型的对应以迁移 SQL 为准：String→TEXT、Int→INTEGER、BigInt→BIGINT、Float→DOUBLE PRECISION、Boolean→BOOLEAN、DateTime→TIMESTAMP(3)、Json→JSONB、Bytes→BYTEA。`@client.VarChar(n)` / `@client.Timestamptz(3)` 在这个仓库同样写进数据库，成为 VARCHAR(n) / TIMESTAMPTZ(3)（`litellm/proxy/schema.prisma:2538` 与 `20261109013000_add_alerts/migration.sql:5`）。一点 Prisma 行为要留意：schema 不带 `?` 的标量列表（`String[]`）迁移建成**可空** `TEXT[]`（`20250326162113_baseline/migration.sql:82`），「非空」只在 schema 层成立。
- **枚举列**：类型是 enum 名（JobStatus、ScheduledJobRunStatus、AccountingDeliveryState），落库为同名 PG 枚举类型，成员见 schema 的 enum 块与迁移的 `CREATE TYPE`。
- **约束与默认值**：主键（`@id` / `@@id`）、唯一（`@unique` / `@@unique`）、默认值照录 `@default(…)`，`autoincrement()` 标「自增」；`@updatedAt` 的列由 Prisma 在创建/更新时写时间。外键列在 `@relation(fields: […])` 里声明；删除/更新动作照迁移 SQL 照录，更新一律 CASCADE 时只写删除动作。
- **索引**：`@@index` / `@@unique` 未起名时由 Prisma 生成 `<表>_<列…>_idx` / `<表>_<列…>_key`，本文件的名字逐条与迁移账本核对后照录；`(sort: Desc)` 降序、`type: Gin` 为 GIN 索引。部分索引 schema 表达不了，只存在于迁移（LiteLLM_ShadowEvalJob 的「一次活跃任务」部分唯一索引）。另有 8 个请求日志索引不进迁移——`CREATE INDEX` 会锁写、`CONCURRENTLY` 在分区父表上被拒——由迁移任务或首个 proxy 在迁移后并发建（`litellm/proxy-extras/litellm_proxy_extras/request_log_indexes.py:1-7`），名字与派生规则一致，索引明细里单独标注。
- **关联字段（不建列）**：Prisma 的关系字段只是导航；持有 `fields:` 的一侧才有外键列，数组侧是反向关系。
- **ClickHouse `spend_logs`**：列照录 Rust crate 迁移（`0006` 建表，`0014`/`0015`/`0016` 三条 ALTER），列顺序含 `ADD COLUMN … AFTER` 的定位；SQL 里的 `{database}` 是部署时的库名占位符。

## LiteLLM_AgentsTable

来源：`litellm/proxy/schema.prisma:269-295`（Prisma model `LiteLLM_AgentsTable`），22 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `agent_id` | `agent_id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `agent_name` | `agent_name` | `String` | — | 非空；唯一 | `LiteLLM_AgentsTable_agent_name_key`（唯一） |
| `litellm_params` | `litellm_params` | `Json?` | — | — | — |
| `agent_card_params` | `agent_card_params` | `Json` | — | 非空 | — |
| `static_headers` | `static_headers` | `Json?` | — | 默认 `"{}"` | — |
| `extra_headers` | `extra_headers` | `String[]` | — | 非空；默认 `[]` | — |
| `kill_switch` | `kill_switch` | `Json?` | — | — | — |
| `agent_access_groups` | `agent_access_groups` | `String[]` | — | 非空；默认 `[]` | — |
| `access_group_ids` | `access_group_ids` | `String[]` | — | 非空；默认 `[]` | — |
| `object_permission_id` | `object_permission_id` | `String?` | — | 外键 → `LiteLLM_ObjectPermissionTable.object_permission_id`（删除 SET NULL） | — |
| `spend` | `spend` | `Float` | — | 非空；默认 `0.0` | — |
| `identity_managed` | `identity_managed` | `Boolean` | — | 非空；默认 `false` | — |
| `enabled` | `enabled` | `Boolean` | — | 非空；默认 `true` | — |
| `execution_mode` | `execution_mode` | `String` | — | 非空；默认 `"autonomous"` | — |
| `tpm_limit` | `tpm_limit` | `Int?` | — | — | — |
| `rpm_limit` | `rpm_limit` | `Int?` | — | — | — |
| `session_tpm_limit` | `session_tpm_limit` | `Int?` | — | — | — |
| `session_rpm_limit` | `session_rpm_limit` | `Int?` | — | — | — |
| `created_at` | `created_at` | `DateTime` | — | 非空；默认 `now()` | — |
| `created_by` | `created_by` | `String` | — | 非空 | — |
| `updated_at` | `updated_at` | `DateTime` | — | 非空；默认 `now()`；自动记录更新时间 | — |
| `updated_by` | `updated_by` | `String` | — | 非空 | — |

关联字段（不建列）：

- `object_permission LiteLLM_ObjectPermissionTable?`：@relation，外键列 `object_permission_id` → `LiteLLM_ObjectPermissionTable.object_permission_id`（删除 SET NULL）。
- `identity LiteLLM_AgentIdentity?`：@relation，反向关系，不建列。
- `retired_identities LiteLLM_RetiredAgentIdentity[]`：@relation，反向关系，不建列。

## LiteLLM_AgentIdentity

来源：`litellm/proxy/schema.prisma:297-314`（Prisma model `LiteLLM_AgentIdentity`），12 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `agent_id` | `agent_id` | `String` | — | 主键；非空；外键 → `LiteLLM_AgentsTable.agent_id`（删除 CASCADE） | — |
| `active` | `active` | `Boolean` | — | 非空；默认 `true` | — |
| `provider` | `provider` | `String` | — | 非空 | `LiteLLM_AgentIdentity_provider_tenant_id_client_id_key`（唯一，复合） `LiteLLM_AgentIdentity_provider_tenant_workload_principal_key`（唯一，复合） |
| `issuer` | `issuer` | `String` | — | 非空 | `LiteLLM_AgentIdentity_issuer_service_principal_id_key`（唯一，复合） |
| `tenant_id` | `tenant_id` | `String` | — | 非空 | `LiteLLM_AgentIdentity_provider_tenant_id_client_id_key`（唯一，复合） `LiteLLM_AgentIdentity_provider_tenant_workload_principal_key`（唯一，复合） |
| `client_id` | `client_id` | `String` | — | 非空 | `LiteLLM_AgentIdentity_provider_tenant_id_client_id_key`（唯一，复合） |
| `service_principal_id` | `service_principal_id` | `String?` | — | — | `LiteLLM_AgentIdentity_issuer_service_principal_id_key`（唯一，复合） |
| `workload_principal_id` | `workload_principal_id` | `String?` | — | — | `LiteLLM_AgentIdentity_provider_tenant_workload_principal_key`（唯一，复合） |
| `required_roles` | `required_roles` | `String[]` | — | 非空；默认 `[]` | — |
| `required_scopes` | `required_scopes` | `String[]` | — | 非空；默认 `["user_impersonation"]` | — |
| `revision` | `revision` | `String` | — | 非空；默认 `uuid()` | — |
| `last_authenticated_at` | `last_authenticated_at` | `DateTime?` | — | — | — |

索引明细：

- `LiteLLM_AgentIdentity_provider_tenant_id_client_id_key`：唯一；列：`provider`、`tenant_id`、`client_id`（顺序）。
- `LiteLLM_AgentIdentity_provider_tenant_workload_principal_key`：唯一；列：`provider`、`tenant_id`、`workload_principal_id`（顺序）。
- `LiteLLM_AgentIdentity_issuer_service_principal_id_key`：唯一；列：`issuer`、`service_principal_id`（顺序）。

关联字段（不建列）：

- `agent LiteLLM_AgentsTable`：@relation，外键列 `agent_id` → `LiteLLM_AgentsTable.agent_id`（删除 CASCADE）。

## LiteLLM_RetiredAgentIdentity

来源：`litellm/proxy/schema.prisma:316-325`（Prisma model `LiteLLM_RetiredAgentIdentity`），6 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `binding_id` | `binding_id` | `String` | — | 主键；非空；默认 `uuid()` | — |
| `agent_id` | `agent_id` | `String?` | — | 外键 → `LiteLLM_AgentsTable.agent_id`（删除 SET NULL） | — |
| `provider` | `provider` | `String` | — | 非空 | `LiteLLM_RetiredAgentIdentity_provider_tenant_id_client_id_key`（唯一，复合） |
| `issuer` | `issuer` | `String` | — | 非空 | — |
| `tenant_id` | `tenant_id` | `String` | — | 非空 | `LiteLLM_RetiredAgentIdentity_provider_tenant_id_client_id_key`（唯一，复合） |
| `client_id` | `client_id` | `String` | — | 非空 | `LiteLLM_RetiredAgentIdentity_provider_tenant_id_client_id_key`（唯一，复合） |

索引明细：

- `LiteLLM_RetiredAgentIdentity_provider_tenant_id_client_id_key`：唯一；列：`provider`、`tenant_id`、`client_id`（顺序）。

关联字段（不建列）：

- `agent LiteLLM_AgentsTable?`：@relation，外键列 `agent_id` → `LiteLLM_AgentsTable.agent_id`（删除 SET NULL）。

## LiteLLM_RetiredAgent

来源：`litellm/proxy/schema.prisma:327-330`（Prisma model `LiteLLM_RetiredAgent`），2 列。

| 列 | Prisma 字段 | Prisma 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `original_agent_id` | `original_agent_id` | `String` | — | 主键；非空 | — |
| `retired_at` | `retired_at` | `DateTime` | — | 非空；默认 `now()` | — |

## 来源

- [1] [oss] BerriAI/litellm（MIT；`litellm/enterprise/` 目录为 BerriAI Enterprise 商业许可）commit `8a9378c`：主表定义在 `litellm/proxy/schema.prisma`（2569 行；与 `litellm/schema.prisma`、`litellm/proxy-extras/litellm_proxy_extras/schema.prisma` 逐字相同），各表「来源」行给出 model 所在文件与行号。索引名、外键与删除/更新动作、部分索引与 CHECK 约束，对照 `litellm/proxy-extras/litellm_proxy_extras/migrations/`（276 个迁移）的 SQL 核实；索引/唯一约束默认名 `<表>_<列…>_idx` / `<表>_<列…>_key` 的规则以该迁移账本验证。ClickHouse `spend_logs` 在 `litellm/rust/crates/spend-clickhouse/migrations/`。
