# Redmine 表结构：成员与权限域

> Redmine 没有 db/schema.rb，表结构由 db/migrate/ 下 332 个 Rails 迁移按序累积而成，本文件按迁移顺序重放这些操作得到每张表的最终定义，由 `scripts/extract/pm-redmine.mjs` 从源码提取，不做概括。 [1]

> 基线：redmine/redmine @ commit 59a66ef（master 只读快照，经 GitHub tarball 获取）。本文 `路径:行号` 相对快照根目录，只对该 commit 有效 [1]。

本子域 4 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：迁移里声明的列，列序即迁移执行顺序——001_setup.rb 建表列在前，其后 add_column 依次追加，改名/改类型的列留在原位置。
- **类型**：`迁移声明 → MySQL 类型`。ActiveRecord 抽象类型按 mysql2 方言落库：string 缺省 varchar(255)（limit 照声明）；integer 缺省 int（limit 1/2/3/8 → tinyint/smallint/mediumint/bigint）；boolean → tinyint(1)；text 缺省 text（limit 超过 16MiB → longtext）；timestamp/datetime → datetime；binary 缺省 blob（带 limit → varbinary(N)）。Redmine 支持 mysql2、pg、sqlite3 三种适配器，本文件以主用 MySQL 说明；迁移里按 Redmine::Database 分支的方言专属列在格内注明方言。
- **主键**：Rails 按迁移版本隐含建自增整型 id——Migration[5.1] 起为 bigint，之前为 int；:id => false 的纯关联表（groups_users、changeset_parents、queries_roles、projects_trackers、roles_managed_roles）没有主键。
- **约束与默认值**：来自迁移的 :null / :default 选项；t.timestamps 在 Rails 5+ 生成非空的 created_at / updated_at。Redmine 自建表不用数据库外键，关联完整性靠应用层；只有 Doorkeeper 的三张 OAuth 表用 add_foreign_key 声明了外键。
- **索引**：迁移里 add_index 声明，名字照迁移；未命名时 Rails 派生 index_表_on_列（复合索引用 _and_ 连接）；表达式索引与方言专属索引在索引明细里说明。
- **结构演进**：表说明里的「建表后的结构演进」按迁移文件归类列出改过这张表的操作（`路径:行号` 可审计），可从 001_setup.rb 起逐条核对。

## members

来源：`db/migrate/001_setup.rb:141-146`（迁移 db/migrate/001_setup.rb 的 create_table 块），5 列。建表后的结构演进（迁移）：`db/migrate/075_add_members_mail_notification.rb:3-3`（加列 `mail_notification`（tinyint(1)））、`db/migrate/20090503121510_drop_members_role_id.rb:3-3`（删列 `role_id`）、`db/migrate/20091017214015_add_missing_indexes_to_members.rb:3-3,4-4`（加索引 `index_members_on_user_id` (user_id)、加索引 `index_members_on_project_id` (project_id)）、`db/migrate/20101104182107_add_unique_index_on_members.rb:16-16`（加唯一索引 `index_members_on_user_id_and_project_id` (user_id, project_id)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | — |
| `user_id` | `integer → int` | 非空；默认 `0` | `index_members_on_user_id` `index_members_on_user_id_and_project_id`（唯一，复合） |
| `project_id` | `integer → int` | 非空；默认 `0` | `index_members_on_project_id` `index_members_on_user_id_and_project_id`（唯一，复合） |
| `created_on` | `timestamp → datetime` | — | — |
| `mail_notification` | `boolean → tinyint(1)` | 非空；默认 `false` | — |

索引明细：

- `index_members_on_user_id_and_project_id`：唯一；复合；列 `user_id`、`project_id`。

## member_roles

来源：`db/migrate/20090503121501_create_member_roles.rb:3-6`（迁移 db/migrate/20090503121501_create_member_roles.rb 的 create_table 块），4 列。建表后的结构演进（迁移）：`db/migrate/20090704172358_add_member_roles_inherited_from.rb:3-3`（加列 `inherited_from`（int））、`db/migrate/20091017213716_add_missing_indexes_to_member_roles.rb:3-3,4-4`（加索引 `index_member_roles_on_member_id` (member_id)、加索引 `index_member_roles_on_role_id` (role_id)）、`db/migrate/20161002133421_add_index_on_member_roles_inherited_from.rb:3-3`（加索引 `index_member_roles_on_inherited_from` (inherited_from)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | — |
| `member_id` | `integer → int` | 非空 | `index_member_roles_on_member_id` |
| `role_id` | `integer → int` | 非空 | `index_member_roles_on_role_id` |
| `inherited_from` | `integer → int` | — | `index_member_roles_on_inherited_from` |

## roles

来源：`db/migrate/001_setup.rb:187-189`（迁移 db/migrate/001_setup.rb 的 create_table 块），12 列。建表后的结构演进（迁移）：`db/migrate/020_add_role_position.rb:3-3`（加列 `position`（int））、`db/migrate/059_add_roles_assignable.rb:3-3`（加列 `assignable`（tinyint(1)））、`db/migrate/061_add_roles_builtin.rb:3-3`（加列 `builtin`（int））、`db/migrate/063_add_roles_permissions.rb:3-3`（加列 `permissions`（text））、`db/migrate/076_allow_null_position.rb:7-7`（改类型 `position`（int））、`db/migrate/20110408103312_add_roles_issues_visibility.rb:3-3`（加列 `issues_visibility`（varchar(30)））、`db/migrate/20141109112308_add_roles_users_visibility.rb:3-3`（加列 `users_visibility`（varchar(30)））、`db/migrate/20150526183158_add_roles_time_entries_visibility.rb:3-3`（加列 `time_entries_visibility`（varchar(30)））、`db/migrate/20150528084820_add_roles_all_roles_managed.rb:3-3`（加列 `all_roles_managed`（tinyint(1)））、`db/migrate/20160529063352_add_roles_settings.rb:3-3`（加列 `settings`（text））、`db/migrate/20190620135549_change_roles_name_limit.rb:3-3`（改类型 `name`（varchar(255)））、`db/migrate/20220806215628_add_default_time_entry_activity_to_roles.rb:3-3`（加列 `default_time_entry_activity_id`（int））、`db/migrate/20241103184550_change_builtin_roles_user_visibility.rb:4-4`（改默认 `users_visibility`）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | — |
| `name` | `string，limit 255 → varchar(255)` | 非空；默认 `''` | — |
| `position` | `integer → int` | 默认 `1` | — |
| `assignable` | `boolean → tinyint(1)` | 默认 `true` | — |
| `builtin` | `integer → int` | 非空；默认 `0` | — |
| `permissions` | `text → text` | — | — |
| `issues_visibility` | `string，limit 30 → varchar(30)` | 非空；默认 `'default'` | — |
| `users_visibility` | `string，limit 30 → varchar(30)` | 非空；默认 `'members_of_visible_projects'` | — |
| `time_entries_visibility` | `string，limit 30 → varchar(30)` | 非空；默认 `'all'` | — |
| `all_roles_managed` | `boolean → tinyint(1)` | 非空；默认 `true` | — |
| `settings` | `text → text` | — | — |
| `default_time_entry_activity_id` | `int → int` | — | — |

## roles_managed_roles

来源：`db/migrate/20150528092912_create_roles_managed_roles.rb:3-6`（迁移 db/migrate/20150528092912_create_roles_managed_roles.rb 的 create_table 块），2 列。建表后的结构演进（迁移）：`db/migrate/20150528093249_add_unique_index_on_roles_managed_roles.rb:3-3`（加唯一索引 `index_roles_managed_roles_on_role_id_and_managed_role_id` (role_id, managed_role_id)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `role_id` | `integer → int` | 非空 | `index_roles_managed_roles_on_role_id_and_managed_role_id`（唯一，复合） |
| `managed_role_id` | `integer → int` | 非空 | `index_roles_managed_roles_on_role_id_and_managed_role_id`（唯一，复合） |

索引明细：

- `index_roles_managed_roles_on_role_id_and_managed_role_id`：唯一；复合；列 `role_id`、`managed_role_id`。

## 来源

- [1] [oss] redmine/redmine（GPL-2.0-or-later）commit `59a66ef` 的 db/migrate/：332 个迁移按序重放还原最终结构（快照没有 db/schema.rb，表结构只能从迁移还原）。GPL 项目：本文件只照录列名、类型、约束、索引等事实，不整段复制迁移代码。每张表的「来源」行给出建表迁移的 create_table 块与行号。重放覆盖 Rails 迁移 DSL 的 create_table / add_column / change_column / change_column_default / rename_column / remove_column / add_index / remove_index / add_foreign_key / drop_table、t.column、t.references、t.timestamps、t.index；条件分支（Redmine::Database 的方言判断、column_exists? / index_exists? / connection.columns 探测、if_not_exists / if_exists）对着回放状态静态求值。
