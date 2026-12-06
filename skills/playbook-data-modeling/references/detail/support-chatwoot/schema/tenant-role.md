# chatwoot 表结构：租户与身份

> 表由 Rails 迁移创建，`db/schema.rb` 是 ActiveRecord 的结构转储，本文件逐列照录各表 create_table 块里的列、索引、检查约束与文件尾部的数据库外键，由 `scripts/extract/support-chatwoot.mjs` 从源码提取，不做概括。 [1]

> 基线：chatwoot/chatwoot @ c9204f1（主体 MIT Expat；`enterprise/` 目录 Enterprise License）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 11 张表。读法与取舍见 [tenant-role](../tenant-role.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：`db/schema.rb` 里 create_table 块的列，照源码顺序。块内不写 id 列——create_table 未写 `id:` 选项时 ActiveRecord 自动加 `id`（bigserial 主键自增），写 `id: :serial` 时为 serial（integer 自增），写 `id: false` 时没有 id 列（全库仅 `portals_members`）。
- **类型**：ActiveRecord 迁移类型名，照源码写法。对应 PostgreSQL 类型（Rails 8.0 postgresql_adapter 的 NATIVE_DATABASE_TYPES）：string→character varying（默认限长 255，`limit:` 非 255 才写进转储）、text→text、integer→integer、bigint→bigint、float→float（float8）、decimal→decimal(p,s)、datetime→timestamp、boolean→boolean、json/jsonb→json/jsonb、date→date、uuid→uuid、vector→vector（pgvector，`limit:` 是维数）。
- **类型修饰**：照录转储里的 `limit:`（varchar 限长或向量维数）、`precision:`/`scale:`（decimal）、`array:true`（PostgreSQL 数组列）、`precision:nil`（timestamp 不带精度声明）；「—」表示没有修饰。
- **约束与默认值**：`null: false` 记「非空」；`default:` 照录转储的字面量——`'…'` 是文本默认值，`{}`/`[…]` 是 jsonb（数组）默认值的 Ruby 写法，`CURRENT_TIMESTAMP`/`gen_random_uuid()` 这类来自 lambda 写法的默认值是数据库函数；外键来自文件尾的 add_foreign_key（未声明的引用不标，on_delete 行为写在括号里）；检查约束来自 t.check_constraint。
- **索引**：名字照录 t.index 的 `name:`。单列索引标在列上并带（唯一）/（带条件）标记；复合、带条件、表达式（t.index 第一个参数是表达式字符串而非列数组）、非 btree 索引同时在「索引明细」展开列顺序、条件与访问方法。

## accounts

来源：`db/schema.rb:66-82`（create_table 块），15 列。触发器 `accounts_after_insert_row_tr`：db/schema.rb:1921-1926。 触发器 `camp_dpid_before_insert`：db/schema.rb:1935-1941。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `serial` | — | 主键；自增 | — |
| `name` | `string` | — | 非空 | — |
| `created_at` | `datetime` | `precision:nil` | 非空 | — |
| `updated_at` | `datetime` | `precision:nil` | 非空 | — |
| `locale` | `integer` | — | 默认 `0` | — |
| `domain` | `string` | `limit:100` | — | — |
| `support_email` | `string` | `limit:100` | — | — |
| `feature_flags` | `bigint` | — | 非空；默认 `0` | — |
| `auto_resolve_duration` | `integer` | — | — | — |
| `limits` | `jsonb` | — | 默认 `{}` | — |
| `custom_attributes` | `jsonb` | — | 默认 `{}` | — |
| `status` | `integer` | — | 默认 `0` | `index_accounts_on_status` |
| `internal_attributes` | `jsonb` | — | 非空；默认 `{}` | — |
| `settings` | `jsonb` | — | 默认 `{}` | — |
| `feature_flags_ext_1` | `bigint` | — | 非空；默认 `0` | — |

## users

来源：`db/schema.rb:1831-1870`（create_table 块），33 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `serial` | — | 主键；自增 | — |
| `provider` | `string` | — | 非空；默认 `'email'` | `index_users_on_uid_and_provider`（唯一，复合） |
| `uid` | `string` | — | 非空；默认 `''` | `index_users_on_uid_and_provider`（唯一，复合） |
| `encrypted_password` | `string` | — | 非空；默认 `''` | — |
| `reset_password_token` | `string` | — | 唯一 | `index_users_on_reset_password_token`（唯一） |
| `reset_password_sent_at` | `datetime` | `precision:nil` | — | — |
| `remember_created_at` | `datetime` | `precision:nil` | — | — |
| `sign_in_count` | `integer` | — | 非空；默认 `0` | — |
| `current_sign_in_at` | `datetime` | `precision:nil` | — | — |
| `last_sign_in_at` | `datetime` | `precision:nil` | — | — |
| `current_sign_in_ip` | `string` | — | — | — |
| `last_sign_in_ip` | `string` | — | — | — |
| `confirmation_token` | `string` | — | — | — |
| `confirmed_at` | `datetime` | `precision:nil` | — | — |
| `confirmation_sent_at` | `datetime` | `precision:nil` | — | — |
| `unconfirmed_email` | `string` | — | — | — |
| `name` | `string` | — | 非空 | — |
| `display_name` | `string` | — | — | — |
| `email` | `string` | — | — | `index_users_on_email` |
| `tokens` | `json` | — | — | — |
| `created_at` | `datetime` | `precision:nil` | 非空 | — |
| `updated_at` | `datetime` | `precision:nil` | 非空 | — |
| `pubsub_token` | `string` | — | 唯一 | `index_users_on_pubsub_token`（唯一） |
| `availability` | `integer` | — | 默认 `0` | — |
| `ui_settings` | `jsonb` | — | 默认 `{}` | — |
| `custom_attributes` | `jsonb` | — | 默认 `{}` | — |
| `type` | `string` | — | — | — |
| `message_signature` | `text` | — | — | — |
| `otp_secret` | `string` | — | 唯一 | `index_users_on_otp_secret`（唯一） |
| `consumed_timestep` | `integer` | — | — | — |
| `otp_required_for_login` | `boolean` | — | 默认 `false` | `index_users_on_otp_required_for_login` |
| `otp_backup_codes` | `text` | — | — | — |
| `device_trust_version` | `integer` | — | 非空；默认 `0` | — |

索引明细：

- `index_users_on_uid_and_provider`：唯一；列：`uid`、`provider`（照声明顺序）。

## account_users

来源：`db/schema.rb:45-64`（create_table 块），14 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `bigint` | — | — | `uniq_user_id_per_account_id`（唯一，复合） `index_account_users_on_account_id` |
| `user_id` | `bigint` | — | — | `uniq_user_id_per_account_id`（唯一，复合） `index_account_users_on_user_id` |
| `role` | `integer` | — | 默认 `0` | — |
| `inviter_id` | `bigint` | — | — | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `active_at` | `datetime` | `precision:nil` | — | — |
| `availability` | `integer` | — | 非空；默认 `0` | — |
| `auto_offline` | `boolean` | — | 非空；默认 `true` | — |
| `custom_role_id` | `bigint` | — | — | `index_account_users_on_custom_role_id` |
| `agent_capacity_policy_id` | `bigint` | — | — | `index_account_users_on_agent_capacity_policy_id` |
| `accepts_conversations` | `boolean` | — | 非空；默认 `true` | — |
| `accepts_calls` | `boolean` | — | 非空；默认 `true` | — |

索引明细：

- `uniq_user_id_per_account_id`：唯一；列：`account_id`、`user_id`（照声明顺序）。

## custom_roles

来源：`db/schema.rb:1244-1252`（create_table 块），7 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `name` | `string` | — | — | — |
| `description` | `string` | — | — | — |
| `account_id` | `bigint` | — | 非空 | `index_custom_roles_on_account_id` |
| `permissions` | `text` | `array:true` | 默认 `[]` | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

## access_tokens

来源：`db/schema.rb:21-29`（create_table 块），6 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `owner_type` | `string` | — | — | `index_access_tokens_on_owner_type_and_owner_id`（复合） |
| `owner_id` | `bigint` | — | — | `index_access_tokens_on_owner_type_and_owner_id`（复合） |
| `token` | `string` | — | 唯一 | `index_access_tokens_on_token`（唯一） |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

索引明细：

- `index_access_tokens_on_owner_type_and_owner_id`：列：`owner_type`、`owner_id`（照声明顺序）。

## agent_bots

来源：`db/schema.rb:130-141`（create_table 块），10 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `name` | `string` | — | — | — |
| `description` | `string` | — | — | — |
| `outgoing_url` | `string` | — | — | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `account_id` | `bigint` | — | — | `index_agent_bots_on_account_id` |
| `bot_type` | `integer` | — | 默认 `0` | — |
| `bot_config` | `jsonb` | — | 默认 `{}` | — |
| `secret` | `string` | — | — | — |

## agent_bot_inboxes

来源：`db/schema.rb:121-128`（create_table 块），7 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `inbox_id` | `integer` | — | — | — |
| `agent_bot_id` | `integer` | — | — | — |
| `status` | `integer` | — | 默认 `0` | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `account_id` | `integer` | — | — | — |

## agent_capacity_policies

来源：`db/schema.rb:143-151`（create_table 块），7 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `bigint` | — | 非空 | `index_agent_capacity_policies_on_account_id` |
| `name` | `string` | `limit:255` | 非空 | — |
| `description` | `text` | — | — | — |
| `exclusion_rules` | `jsonb` | — | 非空；默认 `{}` | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

## agent_sessions

来源：`db/schema.rb:153-181`（create_table 块），19 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `session_type` | `integer` | — | 非空 | `idx_on_account_id_session_type_created_at_c20a14bd4e`（复合） |
| `subject_type` | `string` | — | 非空 | `idx_on_account_id_subject_type_subject_id_6d60963b3d`（复合） |
| `subject_id` | `bigint` | — | 非空 | `idx_on_account_id_subject_type_subject_id_6d60963b3d`（复合） |
| `result_type` | `string` | — | — | `idx_on_account_id_result_type_result_id_ca66c00cd7`（复合） |
| `result_id` | `bigint` | — | — | `idx_on_account_id_result_type_result_id_ca66c00cd7`（复合） |
| `account_id` | `bigint` | — | 非空 | `idx_on_account_id_result_type_result_id_ca66c00cd7`（复合） `idx_on_account_id_session_type_created_at_c20a14bd4e`（复合） `idx_on_account_id_subject_type_subject_id_6d60963b3d`（复合） `index_agent_sessions_on_account_id` |
| `assistant_id` | `bigint` | — | 非空 | `index_agent_sessions_on_assistant_id` |
| `user_id` | `bigint` | — | — | `index_agent_sessions_on_user_id` |
| `llm_model` | `string` | — | — | — |
| `credits_consumed` | `float` | — | — | — |
| `faq_ids` | `jsonb` | — | 默认 `[]` | — |
| `document_ids` | `jsonb` | — | 默认 `[]` | `index_agent_sessions_on_document_ids` |
| `scenario_ids` | `jsonb` | — | 默认 `[]` | — |
| `run_context` | `jsonb` | — | 默认 `{}` | — |
| `created_at` | `datetime` | — | 非空 | `idx_on_account_id_session_type_created_at_c20a14bd4e`（复合） |
| `updated_at` | `datetime` | — | 非空 | — |
| `cited_document_ids` | `jsonb` | — | 非空；默认 `[]` | `index_agent_sessions_on_cited_document_ids` |
| `used_faq_ids` | `jsonb` | — | 非空；默认 `[]` | `index_agent_sessions_on_used_faq_ids` |

索引明细：

- `idx_on_account_id_result_type_result_id_ca66c00cd7`：列：`account_id`、`result_type`、`result_id`（照声明顺序）。
- `idx_on_account_id_session_type_created_at_c20a14bd4e`：列：`account_id`、`session_type`、`created_at`（照声明顺序）。
- `idx_on_account_id_subject_type_subject_id_6d60963b3d`：列：`account_id`、`subject_type`、`subject_id`（照声明顺序）。
- `index_agent_sessions_on_cited_document_ids`：using :gin。
- `index_agent_sessions_on_document_ids`：using :gin。
- `index_agent_sessions_on_used_faq_ids`：using :gin。

## user_sessions

来源：`db/schema.rb:1811-1829`（create_table 块），16 列。数据库外键声明在文件尾的 add_foreign_key（db/schema.rb:1920）。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `user_id` | `bigint` | — | 非空；外键 → `users.id` | `index_user_sessions_on_user_id_and_client_id`（唯一，复合） `index_user_sessions_on_user_id` |
| `client_id` | `string` | — | 非空 | `index_user_sessions_on_user_id_and_client_id`（唯一，复合） |
| `ip_address` | `string` | — | — | — |
| `user_agent` | `string` | — | — | — |
| `browser_name` | `string` | — | — | — |
| `browser_version` | `string` | — | — | — |
| `device_name` | `string` | — | — | — |
| `platform_name` | `string` | — | — | — |
| `platform_version` | `string` | — | — | — |
| `city` | `string` | — | — | — |
| `country` | `string` | — | — | — |
| `country_code` | `string` | — | — | — |
| `last_activity_at` | `datetime` | — | — | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

索引明细：

- `index_user_sessions_on_user_id_and_client_id`：唯一；列：`user_id`、`client_id`（照声明顺序）。

## account_saml_settings

来源：`db/schema.rb:31-43`（create_table 块），11 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `bigint` | — | 非空 | `index_account_saml_settings_on_account_id` |
| `sso_url` | `string` | — | — | — |
| `certificate` | `text` | — | — | — |
| `sp_entity_id` | `string` | — | — | — |
| `idp_entity_id` | `string` | — | — | — |
| `role_mappings` | `json` | — | 默认 `{}` | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `metadata_url` | `string` | — | — | — |
| `metadata_refreshed_at` | `datetime` | — | — | — |

## 来源

- [1] [oss] chatwoot/chatwoot @ commit `c9204f1`（主体 MIT Expat；`enterprise/` 目录为专有 Enterprise License）的 `db/schema.rb`：各表的「来源」行给出 create_table 块的行号范围；数据库外键集中在文件尾部 add_foreign_key，行号写在各表的备注里。id 列等隐含定义的规则出自 Rails 8.0 的 postgresql_adapter（NATIVE_DATABASE_TYPES）与 create_table 的默认主键行为。
