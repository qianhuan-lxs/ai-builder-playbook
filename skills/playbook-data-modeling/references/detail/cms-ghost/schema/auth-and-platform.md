# Ghost 表结构：认证与平台设施

> Ghost 的表结构有唯一权威声明：schema.ts 逐列声明每张表的类型、可空、默认、唯一、索引与外键，knex-migrator 建库时按它生成全部 DDL，之后的版本迁移也先改它再写迁移，本文件照录这份声明的最终状态，由 `scripts/extract/cms-ghost.mjs` 从源码提取，不做概括。 [1]

> 基线：TryGhost/Ghost @ 9502144（MIT；GitHub tarball 快照）。本文 `路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 23 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：schema.ts 里该表的声明列，列名即数据库里的列名，顺序照声明（含 `...sortableBy()` 展开出的 `sort_order`）。
- **类型**：`声明 → MySQL 类型`。string 的 maxlength 缺省 191（commands.addTableColumn）；text 的 fieldtype long/medium 对应 longtext/mediumtext；boolean 在 MySQL 是 tinyint(1)；integer/bigInteger 对应 int/bigint（unsigned 照声明）；dateTime 对应 datetime；binary(N) 对应 varbinary(N)。Ghost 跑在 MySQL 与 SQLite 上，这里以默认支持的 MySQL 方言为准。
- **可空与默认**：声明里 nullable: true 才可空，否则 NOT NULL；defaultTo 照录。validations（isIn/isLength 等）是应用层校验，不生成数据库约束，不列。
- **主键与外键**：主键是 24 位字符串 id（声明 primary: true），全库没有自增列；复合主键与复合外键在 @@PRIMARY_KEY@@ / @@FOREIGN_KEYS@@ 声明；删除行为 cascadeDelete/restrictDelete/setNullDelete 对应 CASCADE/RESTRICT/SET NULL，未声明时是数据库默认 NO ACTION。
- **索引**：列级 index/unique 与 @@INDEXES@@ / @@UNIQUE_CONSTRAINTS@@ 声明的索引，名字按 knex 规则派生 `表_列_index` / `表_列_unique`（lib/default-index-name.ts 照 knex 移植），可显式命名；对象形式的 length 是 MySQL 前缀索引。
- **检查约束**：string 列的 pattern 在 MySQL 上生成 `列 REGEXP '模式'` 的检查约束，名 `表_列_check`；slugPattern(分隔符) 按 lib/slug.ts 的实现展开。
- **结构演进**：表后的「建表后的结构演进」列出 versions/ 目录里改过这张表的迁移（`路径:行号` 可审计）；schema.ts 已是全部迁移的最终结果，行号只是历史线索。

## sessions

来源：`ghost/core/server/data/schema/schema.ts:537-544`（schema.ts 表声明），6 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `session_id` | `string(32) → varchar(32)` | 非空；唯一 | `sessions_session_id_unique`（唯一） |
| `user_id` | `string(24) → varchar(24)` | 非空 | — |
| `session_data` | `string(2000) → varchar(2000)` | 非空 | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

## user_accounts

来源：`ghost/core/server/data/schema/schema.ts:547-568`（schema.ts 表声明），13 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.79/2026-11-18-03-20-24-add-better-auth-tables.ts:6-31`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `user_id` | `string(24) → varchar(24)` | 非空；外键 → `users.id`（删除时 CASCADE） | — |
| `account_id` | `string(191) → varchar(191)` | 非空 | — |
| `provider_id` | `string(191) → varchar(191)` | 非空 | — |
| `access_token` | `text → text` | — | — |
| `refresh_token` | `text → text` | — | — |
| `id_token` | `text → text` | — | — |
| `access_token_expires_at` | `dateTime(precision 3) → datetime(3)` | — | — |
| `refresh_token_expires_at` | `dateTime(precision 3) → datetime(3)` | — | — |
| `scope` | `text → text` | — | — |
| `password` | `string(191) → varchar(191)` | — | — |
| `created_at` | `dateTime(precision 3) → datetime(3)` | 非空 | — |
| `updated_at` | `dateTime(precision 3) → datetime(3)` | 非空 | — |

索引明细：

- `user_accounts_provider_id_account_id_unique`：唯一；复合；列 `provider_id`、`account_id`。

## user_sessions

来源：`ghost/core/server/data/schema/schema.ts:569-586`（schema.ts 表声明），10 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.79/2026-11-18-03-20-24-add-better-auth-tables.ts:32-53`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `user_id` | `string(24) → varchar(24)` | 非空；外键 → `users.id`（删除时 CASCADE） | — |
| `token` | `string(191) → varchar(191)` | 非空；唯一 | `user_sessions_token_unique`（唯一） |
| `expires_at` | `dateTime(precision 3) → datetime(3)` | 非空 | `user_sessions_expires_at_index` |
| `ip_address` | `string(45) → varchar(45)` | — | — |
| `user_agent` | `text → text` | — | — |
| `origin` | `string(2000) → varchar(2000)` | — | — |
| `verified` | `boolean → tinyint(1)` | 非空；默认 `false` | — |
| `created_at` | `dateTime(precision 3) → datetime(3)` | 非空 | — |
| `updated_at` | `dateTime(precision 3) → datetime(3)` | 非空 | — |

## verifications

来源：`ghost/core/server/data/schema/schema.ts:587-596`（schema.ts 表声明），7 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.79/2026-11-18-03-20-24-add-better-auth-tables.ts:54-66`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `identifier` | `string(191) → varchar(191)` | 非空 | `verifications_identifier_index` |
| `value` | `text → text` | 非空 | — |
| `expires_at` | `dateTime(precision 3) → datetime(3)` | 非空 | `verifications_expires_at_index` |
| `attempts` | `integer unsigned → int unsigned` | 非空；默认 `0` | — |
| `created_at` | `dateTime(precision 3) → datetime(3)` | 非空 | — |
| `updated_at` | `dateTime(precision 3) → datetime(3)` | 非空 | — |

## user_two_factors

来源：`ghost/core/server/data/schema/schema.ts:599-613`（schema.ts 表声明），7 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `user_id` | `string(24) → varchar(24)` | 非空；外键 → `users.id`（删除时 CASCADE） | — |
| `secret` | `text → text` | 非空 | — |
| `backup_codes` | `text → text` | 非空 | — |
| `verified` | `boolean → tinyint(1)` | 非空；默认 `false` | — |
| `failed_verification_count` | `integer unsigned → int unsigned` | 非空；默认 `0` | — |
| `locked_until` | `dateTime(precision 3) → datetime(3)` | — | — |

## oauth_clients

来源：`ghost/core/server/data/schema/schema.ts:616-660`（schema.ts 表声明），36 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.80/2026-11-26-12-15-24-add-oauth-provider-tables.ts:7-54`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `client_id` | `string(191) → varchar(191)` | 非空；唯一 | `oauth_clients_client_id_unique`（唯一） |
| `client_secret` | `string(191) → varchar(191)` | — | — |
| `client_discovery_id` | `string(191) → varchar(191)` | — | — |
| `disabled` | `boolean → tinyint(1)` | 非空；默认 `false` | — |
| `skip_consent` | `boolean → tinyint(1)` | — | — |
| `enable_end_session` | `boolean → tinyint(1)` | — | — |
| `subject_type` | `string(50) → varchar(50)` | — | — |
| `scopes` | `text → text` | — | — |
| `client_credentials_scopes` | `text → text` | — | — |
| `user_id` | `string(24) → varchar(24)` | 外键 → `users.id`（删除时 CASCADE） | — |
| `created_at` | `dateTime(precision 3) → datetime(3)` | — | — |
| `updated_at` | `dateTime(precision 3) → datetime(3)` | — | — |
| `name` | `string(191) → varchar(191)` | — | — |
| `uri` | `string(2000) → varchar(2000)` | — | — |
| `icon` | `string(2000) → varchar(2000)` | — | — |
| `contacts` | `text → text` | — | — |
| `tos` | `string(2000) → varchar(2000)` | — | — |
| `policy` | `string(2000) → varchar(2000)` | — | — |
| `software_id` | `string(191) → varchar(191)` | — | — |
| `software_version` | `string(191) → varchar(191)` | — | — |
| `software_statement` | `text → text` | — | — |
| `redirect_uris` | `text → text` | 非空 | — |
| `post_logout_redirect_uris` | `text → text` | — | — |
| `backchannel_logout_uri` | `string(2000) → varchar(2000)` | — | — |
| `backchannel_logout_session_required` | `boolean → tinyint(1)` | — | — |
| `token_endpoint_auth_method` | `string(50) → varchar(50)` | — | — |
| `application_type` | `string(50) → varchar(50)` | — | — |
| `jwks` | `text → text` | — | — |
| `jwks_uri` | `string(2000) → varchar(2000)` | — | — |
| `grant_types` | `text → text` | — | — |
| `response_types` | `text → text` | — | — |
| `require_pkce` | `boolean → tinyint(1)` | — | — |
| `dpop_bound_access_tokens` | `boolean → tinyint(1)` | 默认 `false` | — |
| `reference_id` | `string(191) → varchar(191)` | — | — |
| `metadata` | `text → text` | — | — |

## oauth_resources

来源：`ghost/core/server/data/schema/schema.ts:661-677`（schema.ts 表声明），15 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.80/2026-11-26-12-15-24-add-oauth-provider-tables.ts:55-75`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `identifier` | `string(191) → varchar(191)` | 非空；唯一 | `oauth_resources_identifier_unique`（唯一） |
| `name` | `string(191) → varchar(191)` | 非空 | — |
| `access_token_ttl` | `integer → int` | — | — |
| `refresh_token_ttl` | `integer → int` | — | — |
| `signing_algorithm` | `string(50) → varchar(50)` | — | — |
| `signing_key_id` | `string(191) → varchar(191)` | — | — |
| `allowed_scopes` | `text → text` | — | — |
| `custom_claims` | `text → text` | — | — |
| `dpop_bound_access_tokens_required` | `boolean → tinyint(1)` | 默认 `false` | — |
| `disabled` | `boolean → tinyint(1)` | 默认 `false` | — |
| `created_at` | `dateTime(precision 3) → datetime(3)` | — | — |
| `updated_at` | `dateTime(precision 3) → datetime(3)` | — | — |
| `policy_version` | `integer → int` | 默认 `1` | — |
| `metadata` | `text → text` | — | — |

## oauth_client_resources

来源：`ghost/core/server/data/schema/schema.ts:678-699`（schema.ts 表声明），5 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.80/2026-11-26-12-15-24-add-oauth-provider-tables.ts:76-101`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `client_id` | `string(191) → varchar(191)` | 非空；外键 → `oauth_clients.client_id`（删除时 CASCADE） | `oauth_client_resources_client_id_index` |
| `resource_id` | `string(191) → varchar(191)` | 非空；外键 → `oauth_resources.identifier`（删除时 CASCADE） | `oauth_client_resources_resource_id_index` |
| `metadata` | `text → text` | — | — |
| `created_at` | `dateTime(precision 3) → datetime(3)` | — | — |

索引明细：

- `oauth_client_resources_client_id_resource_id_unique`：唯一；复合；列 `client_id`、`resource_id`。

## oauth_refresh_tokens

来源：`ghost/core/server/data/schema/schema.ts:700-738`（schema.ts 表声明），18 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.80/2026-11-26-12-15-24-add-oauth-provider-tables.ts:102-144`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `token` | `string(191) → varchar(191)` | 非空；唯一 | `oauth_refresh_tokens_token_unique`（唯一） |
| `client_id` | `string(191) → varchar(191)` | 非空；外键 → `oauth_clients.client_id`（删除时 CASCADE） | `oauth_refresh_tokens_client_id_index` |
| `session_id` | `string(24) → varchar(24)` | 外键 → `user_sessions.id`（删除时 CASCADE） | — |
| `user_id` | `string(24) → varchar(24)` | 非空；外键 → `users.id`（删除时 CASCADE） | — |
| `reference_id` | `string(191) → varchar(191)` | — | — |
| `authorization_code_id` | `string(191) → varchar(191)` | — | `oauth_refresh_tokens_authorization_code_id_index` |
| `resources` | `text → text` | — | — |
| `requested_user_info_claims` | `text → text` | — | — |
| `expires_at` | `dateTime(precision 3) → datetime(3)` | 非空 | — |
| `created_at` | `dateTime(precision 3) → datetime(3)` | 非空 | — |
| `revoked` | `dateTime(precision 3) → datetime(3)` | — | — |
| `rotated_at` | `dateTime(precision 3) → datetime(3)` | — | — |
| `rotation_replay_response` | `text → text` | — | — |
| `rotation_replay_expires_at` | `dateTime(precision 3) → datetime(3)` | — | — |
| `auth_time` | `dateTime(precision 3) → datetime(3)` | — | — |
| `confirmation` | `text → text` | — | — |
| `scopes` | `text → text` | 非空 | — |

## oauth_access_tokens

来源：`ghost/core/server/data/schema/schema.ts:739-781`（schema.ts 表声明），15 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.80/2026-11-26-12-15-24-add-oauth-provider-tables.ts:145-191`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `token` | `string(191) → varchar(191)` | 非空；唯一 | `oauth_access_tokens_token_unique`（唯一） |
| `client_id` | `string(191) → varchar(191)` | 非空；外键 → `oauth_clients.client_id`（删除时 CASCADE） | `oauth_access_tokens_client_id_index` |
| `session_id` | `string(24) → varchar(24)` | 外键 → `user_sessions.id`（删除时 CASCADE） | — |
| `user_id` | `string(24) → varchar(24)` | 外键 → `users.id`（删除时 CASCADE） | — |
| `reference_id` | `string(191) → varchar(191)` | — | — |
| `authorization_code_id` | `string(191) → varchar(191)` | — | `oauth_access_tokens_authorization_code_id_index` |
| `resources` | `text → text` | — | — |
| `requested_user_info_claims` | `text → text` | — | — |
| `refresh_id` | `string(24) → varchar(24)` | 外键 → `oauth_refresh_tokens.id`（删除时 CASCADE） | `oauth_access_tokens_refresh_id_index` |
| `expires_at` | `dateTime(precision 3) → datetime(3)` | 非空 | `oauth_access_tokens_expires_at_index` |
| `created_at` | `dateTime(precision 3) → datetime(3)` | 非空 | — |
| `revoked` | `dateTime(precision 3) → datetime(3)` | — | — |
| `confirmation` | `text → text` | — | — |
| `scopes` | `text → text` | 非空 | — |

## oauth_consents

来源：`ghost/core/server/data/schema/schema.ts:782-805`（schema.ts 表声明），9 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.80/2026-11-26-12-15-24-add-oauth-provider-tables.ts:192-219`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `client_id` | `string(191) → varchar(191)` | 非空；外键 → `oauth_clients.client_id`（删除时 CASCADE） | `oauth_consents_client_id_index` |
| `user_id` | `string(24) → varchar(24)` | 外键 → `users.id`（删除时 CASCADE） | — |
| `reference_id` | `string(191) → varchar(191)` | — | — |
| `resources` | `text → text` | — | — |
| `requested_user_info_claims` | `text → text` | — | — |
| `scopes` | `text → text` | 非空 | — |
| `created_at` | `dateTime(precision 3) → datetime(3)` | 非空 | — |
| `updated_at` | `dateTime(precision 3) → datetime(3)` | 非空 | — |

## oauth_client_assertions

来源：`ghost/core/server/data/schema/schema.ts:807-810`（schema.ts 表声明），2 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.80/2026-11-26-12-15-24-add-oauth-provider-tables.ts:220-227`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(191) → varchar(191)` | 主键；非空 | — |
| `expires_at` | `dateTime(precision 3) → datetime(3)` | 非空 | `oauth_client_assertions_expires_at_index` |

## oauth_jwks

来源：`ghost/core/server/data/schema/schema.ts:812-820`（schema.ts 表声明），7 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.80/2026-11-26-12-15-24-add-oauth-provider-tables.ts:228-240`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `public_key` | `text → text` | 非空 | — |
| `private_key` | `text → text` | 非空 | — |
| `created_at` | `dateTime(precision 3) → datetime(3)` | 非空 | — |
| `expires_at` | `dateTime(precision 3) → datetime(3)` | — | — |
| `alg` | `string(50) → varchar(50)` | — | — |
| `crv` | `string(50) → varchar(50)` | — | — |

## tokens

来源：`ghost/core/server/data/schema/schema.ts:2081-2097`（schema.ts 表声明），9 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.27/2022-12-13-16-15-add-usage-colums-to-tokens.ts:4-7,9-12,14-19`（加列 updated_at、加列 first_used_at、加列 used_count）、`ghost/core/server/data/migrations/versions/6.1/2025-09-11-00-38-13-add-uuid-column-to-tokens.ts:3-8`（加列 uuid）、`ghost/core/server/data/migrations/versions/6.1/2025-09-11-00-39-36-tokens-drop-nullable-uuid.ts:3-3`（改非空 uuid）、`ghost/core/server/data/migrations/versions/6.4/2025-10-13-10-18-38-add-tokens-otc-used-count-column.ts:3-8`（加列 otc_used_count）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `token` | `string(32) → varchar(32)` | 非空 | `tokens_token_index` |
| `uuid` | `string(36) → varchar(36)` | 非空；唯一 | `tokens_uuid_unique`（唯一） |
| `data` | `string(2000) → varchar(2000)` | — | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |
| `first_used_at` | `dateTime → datetime` | — | — |
| `used_count` | `integer unsigned → int unsigned` | 非空；默认 `0` | — |
| `otc_used_count` | `integer unsigned → int unsigned` | 非空；默认 `0` | — |

## brute

来源：`ghost/core/server/data/schema/schema.ts:524-530`（schema.ts 表声明），5 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `key` | `string(191) → varchar(191)` | 主键；非空 | — |
| `firstRequest` | `bigInteger → bigint` | 非空 | — |
| `lastRequest` | `bigInteger → bigint` | 非空 | — |
| `lifetime` | `bigInteger → bigint` | 非空 | — |
| `count` | `integer → int` | 非空 | — |

## rate_limits

来源：`ghost/core/server/data/schema/schema.ts:531-536`（schema.ts 表声明），3 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.76/2026-11-06-23-13-33-add-rate-limits-table.ts:4-9`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `key` | `string(191) → varchar(191)` | 主键；非空 | — |
| `points` | `integer → int` | 非空；默认 `0` | — |
| `expire` | `bigInteger → bigint` | — | `rate_limits_expire_index` |

索引明细：

- `rate_limits_expire_index`：列 `expire`。

## jobs

来源：`ghost/core/server/data/schema/schema.ts:2239-2255`（schema.ts 表声明），9 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.5/2022-07-21-08-56-add-jobs-table.ts:3-17`（建表）、`ghost/core/server/data/migrations/versions/5.100/2024-10-31-15-27-42-add-jobs-queue-columns.ts:4-8,9-13`（加列 metadata、加列 queue_entry）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `name` | `string(191) → varchar(191)` | 非空；唯一 | `jobs_name_unique`（唯一） |
| `status` | `string(50) → varchar(50)` | 非空；默认 `'queued'` | — |
| `started_at` | `dateTime → datetime` | — | — |
| `finished_at` | `dateTime → datetime` | — | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |
| `metadata` | `string(2000) → varchar(2000)` | — | — |
| `queue_entry` | `integer unsigned → int unsigned` | — | — |

## outbox

来源：`ghost/core/server/data/schema/schema.ts:2423-2440`（schema.ts 表声明），9 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.7/2025-11-02-18-29-37-add-outbox-table.ts:3-14`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `event_type` | `string(50) → varchar(50)` | 非空 | — |
| `status` | `string(50) → varchar(50)` | 非空；默认 `'pending'` | — |
| `payload` | `text → text` | 非空 | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |
| `retry_count` | `integer unsigned → int unsigned` | 非空；默认 `0` | — |
| `last_retry_at` | `dateTime → datetime` | — | — |
| `message` | `string(2000) → varchar(2000)` | — | — |

索引明细：

- `outbox_event_type_status_created_at_index`：复合；列 `event_type`、`status`、`created_at`。

## jobs_outbox

来源：`ghost/core/server/data/schema/schema.ts:3129-3136`（schema.ts 表声明），5 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.74/2026-11-02-15-56-15-add-jobs-outbox-table.ts:5-16`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `envelope` | `text → text` | 非空 | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `available_at` | `dateTime → datetime` | 非空 | — |
| `submitted_at` | `dateTime → datetime` | — | — |

索引明细：

- `jobs_outbox_submitted_at_available_at_index`：复合；列 `submitted_at`、`available_at`。

## settings

来源：`ghost/core/server/data/schema/schema.ts:406-445`（schema.ts 表声明），8 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `group` | `string(50) → varchar(50)` | 非空；默认 `'core'` | — |
| `key` | `string(50) → varchar(50)` | 非空；唯一 | `settings_key_unique`（唯一） |
| `value` | `text → text` | — | — |
| `type` | `string(50) → varchar(50)` | 非空 | — |
| `flags` | `string(50) → varchar(50)` | — | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

## tinybird_syncs

来源：`ghost/core/server/data/schema/schema.ts:3035-3042`（schema.ts 表声明），6 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.64/2026-09-09-13-56-18-add-tinybird-syncs-table.ts:3-10`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `table_name` | `string(191) → varchar(191)` | 非空；唯一 | `tinybird_syncs_table_name_unique`（唯一） |
| `last_synced_updated_at` | `dateTime → datetime` | 非空 | — |
| `last_synced_id` | `string(24) → varchar(24)` | 非空 | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

## app_installations

来源：`ghost/core/server/data/schema/schema.ts:3048-3075`（schema.ts 表声明），10 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.73/2026-10-21-09-00-00-add-app-installations-table.ts:5-24`（建表）、`ghost/core/server/data/migrations/versions/6.74/2026-10-29-15-02-42-add-identity-key-thumbprint-to-app-installations.ts:3-7`（加列 identity_key_thumbprint）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `app_id` | `string(191) → varchar(191)` | 非空 | `app_installations_app_id_index` |
| `current_app_id` | `string(191) → varchar(191)` | 唯一 | `app_installations_current_app_id_unique`（唯一） |
| `identity_key_thumbprint` | `string(64) → varchar(64)` | 非空 | — |
| `status` | `string(50) → varchar(50)` | 非空 | — |
| `manifest_id` | `string(24) → varchar(24)` | 非空 | — |
| `pending_manifest_id` | `string(24) → varchar(24)` | — | — |
| `revision` | `integer unsigned → int unsigned` | 非空；默认 `0` | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

## app_installation_manifests

来源：`ghost/core/server/data/schema/schema.ts:3080-3120`（schema.ts 表声明），11 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.73/2026-10-21-09-00-05-add-app-installation-manifests-table.ts:5-28`（建表）、`ghost/core/server/data/migrations/versions/6.74/2026-10-29-08-35-31-add-icon-data-url-to-app-installation-manifests.ts:3-7`（加列 icon_data_url）、`ghost/core/server/data/migrations/versions/6.74/2026-10-29-15-02-43-add-backend-key-thumbprint-to-app-installation-manifests.ts:3-7`（加列 backend_key_thumbprint）、`ghost/core/server/data/migrations/versions/6.79/2026-11-19-11-16-59-add-app-installation-manifest-changes.ts:5-9`（加列 changes）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `installation_id` | `string(24) → varchar(24)` | 非空；外键 → `app_installations.id`（删除时 NO ACTION） | — |
| `manifest_url` | `string(2000) → varchar(2000)` | 非空 | — |
| `manifest` | `text → text` | 非空 | — |
| `digest` | `string(64) → varchar(64)` | 非空 | — |
| `icon_data_url` | `text → text` | — | — |
| `backend_key_thumbprint` | `string(64) → varchar(64)` | 非空 | — |
| `source` | `string(50) → varchar(50)` | 非空 | — |
| `requires_approval` | `boolean → tinyint(1)` | 非空；默认 `false` | — |
| `changes` | `text → text` | 非空 | — |
| `created_at` | `dateTime → datetime` | 非空 | — |

## 来源

- [1] [oss] TryGhost/Ghost（MIT）commit `9502144` 的 ghost/core/server/data/schema/schema.ts：每张表的「来源」行给出它在 schema.ts 里的声明块与行号。建库时 knex-migrator init（ghost/core/server/data/migrations/init/1-create-tables.ts）按这份声明创建全部表；版本迁移（ghost/core/server/data/migrations/versions/）加删改列时同样以它为准——迁移 helper 把 schema.ts 里的列定义直接交给 commands.addColumn。声明到 DDL 的规则出自 commands.ts 的 createTable/addTableColumn 与 lib/default-index-name.ts、lib/foreign-keys.ts、lib/column-patterns.ts；类型到 MySQL 的映射出自 knex 的 MySQL 方言。
