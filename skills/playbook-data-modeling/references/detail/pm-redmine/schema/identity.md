# Redmine 表结构：身份与凭据域

> Redmine 没有 db/schema.rb，表结构由 db/migrate/ 下 332 个 Rails 迁移按序累积而成，本文件按迁移顺序重放这些操作得到每张表的最终定义，由 `scripts/extract/pm-redmine.mjs` 从源码提取，不做概括。 [1]

> 基线：redmine/redmine @ commit 59a66ef（master 只读快照，经 GitHub tarball 获取）。本文 `路径:行号` 相对快照根目录，只对该 commit 有效 [1]。

本子域 6 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：迁移里声明的列，列序即迁移执行顺序——001_setup.rb 建表列在前，其后 add_column 依次追加，改名/改类型的列留在原位置。
- **类型**：`迁移声明 → MySQL 类型`。ActiveRecord 抽象类型按 mysql2 方言落库：string 缺省 varchar(255)（limit 照声明）；integer 缺省 int（limit 1/2/3/8 → tinyint/smallint/mediumint/bigint）；boolean → tinyint(1)；text 缺省 text（limit 超过 16MiB → longtext）；timestamp/datetime → datetime；binary 缺省 blob（带 limit → varbinary(N)）。Redmine 支持 mysql2、pg、sqlite3 三种适配器，本文件以主用 MySQL 说明；迁移里按 Redmine::Database 分支的方言专属列在格内注明方言。
- **主键**：Rails 按迁移版本隐含建自增整型 id——Migration[5.1] 起为 bigint，之前为 int；:id => false 的纯关联表（groups_users、changeset_parents、queries_roles、projects_trackers、roles_managed_roles）没有主键。
- **约束与默认值**：来自迁移的 :null / :default 选项；t.timestamps 在 Rails 5+ 生成非空的 created_at / updated_at。Redmine 自建表不用数据库外键，关联完整性靠应用层；只有 Doorkeeper 的三张 OAuth 表用 add_foreign_key 声明了外键。
- **索引**：迁移里 add_index 声明，名字照迁移；未命名时 Rails 派生 index_表_on_列（复合索引用 _and_ 连接）；表达式索引与方言专属索引在索引明细里说明。
- **结构演进**：表说明里的「建表后的结构演进」按迁移文件归类列出改过这张表的操作（`路径:行号` 可审计），可从 001_setup.rb 起逐条核对。

## users

来源：`db/migrate/001_setup.rb:203-217`（迁移 db/migrate/001_setup.rb 的 create_table 块），22 列。建表后的结构演进（迁移）：`db/migrate/044_set_language_length_to_five.rb:3-3`（改类型 `language`（varchar(5)））、`db/migrate/080_add_users_type.rb:3-3`（加列 `type`（varchar(255)））、`db/migrate/108_add_identity_url_to_users.rb:3-3`（加列 `identity_url`（varchar(255)））、`db/migrate/20091017214336_add_missing_indexes_to_users.rb:3-3,4-4`（加索引 `index_users_on_id_and_type` (id, type)、加索引 `index_users_on_auth_source_id` (auth_source_id)）、`db/migrate/20100129193402_change_users_mail_notification_to_string.rb:3-3,4-4,11-11`（改名 `mail_notification` → `mail_notification_bool`、加列 `mail_notification`（varchar(255)）、删列 `mail_notification_bool`）、`db/migrate/20110223180944_add_users_salt.rb:3-3`（加列 `salt`（varchar(64)））、`db/migrate/20110401192910_add_index_to_users_type.rb:3-3`（加索引 `index_users_on_type` (type)）、`db/migrate/20120205111326_change_users_login_limit.rb:3-3`（改类型 `login`（varchar(255)））、`db/migrate/20130215073721_change_users_lastname_length_to_255.rb:3-3`（改类型 `lastname`（varchar(255)））、`db/migrate/20130729070143_add_users_must_change_passwd.rb:3-3`（加列 `must_change_passwd`（tinyint(1)））、`db/migrate/20140903143914_add_password_changed_at_to_user.rb:3-3`（加列 `passwd_changed_on`（datetime））、`db/migrate/20150113213922_remove_users_mail.rb:3-3`（删列 `mail`）、`db/migrate/20200826153401_add_twofa_scheme_to_user.rb:3-3`（加列 `twofa_scheme`（varchar(255)））、`db/migrate/20200826153402_add_totp_to_user.rb:3-3,4-4`（加列 `twofa_totp_key`（varchar(255)）、加列 `twofa_totp_last_used_at`（int））、`db/migrate/20210704125704_add_twofa_required_to_groups.rb:3-3`（加列 `twofa_required`（tinyint(1)））、`db/migrate/20211213122100_remove_identity_url_from_users.rb:3-3`（删列 `identity_url`）、`db/migrate/20260319062845_add_index_to_users_lower_login_on_postgres_and_sqlite.rb:4-4`（加索引 `index_users_on_lower_login` ((lower(login)))（仅 PostgreSQL/SQLite））、`db/migrate/20260319170822_add_index_to_users_login.rb:3-3`（加索引 `index_users_on_login` (login)）、`db/migrate/20261020084609_add_avatar_id_to_users.rb:3-3`（加列 `avatar_id`（int））。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | `index_users_on_id_and_type`（复合） |
| `login` | `string → varchar(255)` | 非空；默认 `''` | `index_users_on_lower_login`（表达式，仅 PostgreSQL/SQLite） `index_users_on_login` |
| `hashed_password` | `string，limit 40 → varchar(40)` | 非空；默认 `''` | — |
| `firstname` | `string，limit 30 → varchar(30)` | 非空；默认 `''` | — |
| `lastname` | `string，limit 255 → varchar(255)` | 非空；默认 `''` | — |
| `admin` | `boolean → tinyint(1)` | 非空；默认 `false` | — |
| `status` | `integer → int` | 非空；默认 `1` | — |
| `last_login_on` | `datetime → datetime` | — | — |
| `language` | `string，limit 5 → varchar(5)` | 默认 `''` | — |
| `auth_source_id` | `integer → int` | — | `index_users_on_auth_source_id` |
| `created_on` | `timestamp → datetime` | — | — |
| `updated_on` | `timestamp → datetime` | — | — |
| `type` | `string → varchar(255)` | — | `index_users_on_id_and_type`（复合） `index_users_on_type` |
| `mail_notification` | `string → varchar(255)` | 非空；默认 `''` | — |
| `salt` | `string，limit 64 → varchar(64)` | — | — |
| `must_change_passwd` | `boolean → tinyint(1)` | 非空；默认 `false` | — |
| `passwd_changed_on` | `datetime → datetime` | — | — |
| `twofa_scheme` | `string → varchar(255)` | — | — |
| `twofa_totp_key` | `string → varchar(255)` | — | — |
| `twofa_totp_last_used_at` | `integer → int` | — | — |
| `twofa_required` | `boolean → tinyint(1)` | 默认 `false` | — |
| `avatar_id` | `integer → int` | — | — |

索引明细：

- `index_users_on_id_and_type`：复合；列 `id`、`type`。
- `index_users_on_lower_login`：仅 PostgreSQL/SQLite；表达式 `(lower(login))`。

## groups_users

来源：`db/migrate/20090704172355_create_groups_users.rb:3-6`（迁移 db/migrate/20090704172355_create_groups_users.rb 的 create_table 块），2 列。建表后的结构演进（迁移）：`db/migrate/20090704172355_create_groups_users.rb:7-7`（加唯一索引 `groups_users_ids` (group_id, user_id)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `group_id` | `integer → int` | 非空 | `groups_users_ids`（唯一，复合） |
| `user_id` | `integer → int` | 非空 | `groups_users_ids`（唯一，复合） |

索引明细：

- `groups_users_ids`：唯一；复合；列 `group_id`、`user_id`。

## email_addresses

来源：`db/migrate/20150113194759_create_email_addresses.rb:3-10`（迁移 db/migrate/20150113194759_create_email_addresses.rb 的 create_table 块），7 列。建表后的结构演进（迁移）：`db/migrate/20150113213955_add_email_addresses_user_id_index.rb:3-3`（加索引 `index_email_addresses_on_user_id` (user_id)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | — |
| `user_id` | `integer → int` | 非空 | `index_email_addresses_on_user_id` |
| `address` | `string → varchar(255)` | 非空 | — |
| `is_default` | `boolean → tinyint(1)` | 非空；默认 `false` | — |
| `notify` | `boolean → tinyint(1)` | 非空；默认 `true` | — |
| `created_on` | `datetime → datetime` | 非空 | — |
| `updated_on` | `datetime → datetime` | 非空 | — |

## user_preferences

来源：`db/migrate/008_create_user_preferences.rb:3-6`（迁移 db/migrate/008_create_user_preferences.rb 的 create_table 块），5 列。建表后的结构演进（迁移）：`db/migrate/009_add_hide_mail_pref.rb:3-3`（加列 `hide_mail`（tinyint(1)））、`db/migrate/079_add_user_preferences_time_zone.rb:3-3`（加列 `time_zone`（varchar(255)））、`db/migrate/20091017213835_add_missing_indexes_to_user_preferences.rb:3-3`（加索引 `index_user_preferences_on_user_id` (user_id)）、`db/migrate/20151021190616_change_user_preferences_hide_mail_default_to_true.rb:3-3`（改类型 `hide_mail`（tinyint(1)））。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | — |
| `user_id` | `integer → int` | 非空；默认 `0` | `index_user_preferences_on_user_id` |
| `others` | `text → text` | — | — |
| `hide_mail` | `boolean → tinyint(1)` | 默认 `true` | — |
| `time_zone` | `string → varchar(255)` | — | — |

## tokens

来源：`db/migrate/001_setup.rb:191-196`（迁移 db/migrate/001_setup.rb 的 create_table 块），6 列。建表后的结构演进（迁移）：`db/migrate/20091017213444_add_missing_indexes_to_tokens.rb:3-3`（加索引 `index_tokens_on_user_id` (user_id)）、`db/migrate/20151024082034_add_tokens_updated_on.rb:3-3`（加列 `updated_on`（datetime））。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | — |
| `user_id` | `integer → int` | 非空；默认 `0` | `index_tokens_on_user_id` |
| `action` | `string，limit 30 → varchar(30)` | 非空；默认 `''` | — |
| `value` | `string，limit 40 → varchar(40)` | 非空；默认 `''` | — |
| `created_on` | `datetime → datetime` | 非空 | — |
| `updated_on` | `timestamp → datetime` | — | — |

## auth_sources

来源：`db/migrate/001_setup.rb:39-52`（迁移 db/migrate/001_setup.rb 的 create_table 块），16 列。建表后的结构演进（迁移）：`db/migrate/074_add_auth_sources_tls.rb:3-3`（加列 `tls`（tinyint(1)））、`db/migrate/084_change_auth_sources_account_limit.rb:3-3`（改类型 `account`（varchar(255)））、`db/migrate/20091017213257_add_missing_indexes_to_auth_sources.rb:3-3`（加索引 `index_auth_sources_on_id_and_type` (id, type)）、`db/migrate/20110226120132_change_auth_sources_account_password_limit.rb:3-3`（改类型 `account_password`（varchar(255)））、`db/migrate/20120301153455_add_auth_sources_filter.rb:3-3`（加列 `filter`（varchar(255)））、`db/migrate/20120707064544_add_auth_sources_timeout.rb:3-3`（加列 `timeout`（int））、`db/migrate/20151021185456_change_auth_sources_filter_to_text.rb:3-3`（改类型 `filter`（text））。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | `index_auth_sources_on_id_and_type`（复合） |
| `type` | `string，limit 30 → varchar(30)` | 非空；默认 `''` | `index_auth_sources_on_id_and_type`（复合） |
| `name` | `string，limit 60 → varchar(60)` | 非空；默认 `''` | — |
| `host` | `string，limit 60 → varchar(60)` | — | — |
| `port` | `integer → int` | — | — |
| `account` | `string → varchar(255)` | — | — |
| `account_password` | `string → varchar(255)` | 默认 `''` | — |
| `base_dn` | `string，limit 255 → varchar(255)` | — | — |
| `attr_login` | `string，limit 30 → varchar(30)` | — | — |
| `attr_firstname` | `string，limit 30 → varchar(30)` | — | — |
| `attr_lastname` | `string，limit 30 → varchar(30)` | — | — |
| `attr_mail` | `string，limit 30 → varchar(30)` | — | — |
| `onthefly_register` | `boolean → tinyint(1)` | 非空；默认 `false` | — |
| `tls` | `boolean → tinyint(1)` | 非空；默认 `false` | — |
| `filter` | `text → text` | — | — |
| `timeout` | `integer → int` | — | — |

索引明细：

- `index_auth_sources_on_id_and_type`：复合；列 `id`、`type`。

## 来源

- [1] [oss] redmine/redmine（GPL-2.0-or-later）commit `59a66ef` 的 db/migrate/：332 个迁移按序重放还原最终结构（快照没有 db/schema.rb，表结构只能从迁移还原）。GPL 项目：本文件只照录列名、类型、约束、索引等事实，不整段复制迁移代码。每张表的「来源」行给出建表迁移的 create_table 块与行号。重放覆盖 Rails 迁移 DSL 的 create_table / add_column / change_column / change_column_default / rename_column / remove_column / add_index / remove_index / add_foreign_key / drop_table、t.column、t.references、t.timestamps、t.index；条件分支（Redmine::Database 的方言判断、column_exists? / index_exists? / connection.columns 探测、if_not_exists / if_exists）对着回放状态静态求值。
