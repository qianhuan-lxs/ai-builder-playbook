# Redmine 表结构：查询域

> Redmine 没有 db/schema.rb，表结构由 db/migrate/ 下 332 个 Rails 迁移按序累积而成，本文件按迁移顺序重放这些操作得到每张表的最终定义，由 `scripts/extract/pm-redmine.mjs` 从源码提取，不做概括。 [1]

> 基线：redmine/redmine @ commit 59a66ef（master 只读快照，经 GitHub tarball 获取）。本文 `路径:行号` 相对快照根目录，只对该 commit 有效 [1]。

本子域 2 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：迁移里声明的列，列序即迁移执行顺序——001_setup.rb 建表列在前，其后 add_column 依次追加，改名/改类型的列留在原位置。
- **类型**：`迁移声明 → MySQL 类型`。ActiveRecord 抽象类型按 mysql2 方言落库：string 缺省 varchar(255)（limit 照声明）；integer 缺省 int（limit 1/2/3/8 → tinyint/smallint/mediumint/bigint）；boolean → tinyint(1)；text 缺省 text（limit 超过 16MiB → longtext）；timestamp/datetime → datetime；binary 缺省 blob（带 limit → varbinary(N)）。Redmine 支持 mysql2、pg、sqlite3 三种适配器，本文件以主用 MySQL 说明；迁移里按 Redmine::Database 分支的方言专属列在格内注明方言。
- **主键**：Rails 按迁移版本隐含建自增整型 id——Migration[5.1] 起为 bigint，之前为 int；:id => false 的纯关联表（groups_users、changeset_parents、queries_roles、projects_trackers、roles_managed_roles）没有主键。
- **约束与默认值**：来自迁移的 :null / :default 选项；t.timestamps 在 Rails 5+ 生成非空的 created_at / updated_at。Redmine 自建表不用数据库外键，关联完整性靠应用层；只有 Doorkeeper 的三张 OAuth 表用 add_foreign_key 声明了外键。
- **索引**：迁移里 add_index 声明，名字照迁移；未命名时 Rails 派生 index_表_on_列（复合索引用 _and_ 连接）；表达式索引与方言专属索引在索引明细里说明。
- **结构演进**：表说明里的「建表后的结构演进」按迁移文件归类列出改过这张表的操作（`路径:行号` 可审计），可从 001_setup.rb 起逐条核对。

## queries

来源：`db/migrate/013_create_queries.rb:3-9`（迁移 db/migrate/013_create_queries.rb 的 create_table 块），12 列。建表后的结构演进（迁移）：`db/migrate/071_add_queries_column_names.rb:3-3`（加列 `column_names`（text））、`db/migrate/20090312172426_add_queries_sort_criteria.rb:3-3`（加列 `sort_criteria`（text））、`db/migrate/20090425161243_add_queries_group_by.rb:3-3`（加列 `group_by`（varchar(255)））、`db/migrate/20091017214136_add_missing_indexes_to_queries.rb:3-3,4-4`（加索引 `index_queries_on_project_id` (project_id)、加索引 `index_queries_on_user_id` (user_id)）、`db/migrate/20121209123234_add_queries_type.rb:3-3`（加列 `type`（varchar(255)））、`db/migrate/20130710182539_add_queries_visibility.rb:3-3,5-5`（加列 `visibility`（int）、删列 `is_public`）、`db/migrate/20130713111657_add_queries_options.rb:3-3`（加列 `options`（text））、`db/migrate/20240213101801_add_queries_description.rb:3-3`（加列 `description`（varchar(255)））。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | — |
| `project_id` | `integer → int` | — | `index_queries_on_project_id` |
| `name` | `string → varchar(255)` | 非空；默认 `''` | — |
| `filters` | `text → text` | — | — |
| `user_id` | `integer → int` | 非空；默认 `0` | `index_queries_on_user_id` |
| `column_names` | `text → text` | — | — |
| `sort_criteria` | `text → text` | — | — |
| `group_by` | `string → varchar(255)` | — | — |
| `type` | `string → varchar(255)` | — | — |
| `visibility` | `integer → int` | 默认 `0` | — |
| `options` | `text → text` | — | — |
| `description` | `string → varchar(255)` | — | — |

## queries_roles

来源：`db/migrate/20130602092539_create_queries_roles.rb:3-6`（迁移 db/migrate/20130602092539_create_queries_roles.rb 的 create_table 块），2 列。建表后的结构演进（迁移）：`db/migrate/20130602092539_create_queries_roles.rb:7-7`（加唯一索引 `queries_roles_ids` (query_id, role_id)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `query_id` | `integer → int` | 非空 | `queries_roles_ids`（唯一，复合） |
| `role_id` | `integer → int` | 非空 | `queries_roles_ids`（唯一，复合） |

索引明细：

- `queries_roles_ids`：唯一；复合；列 `query_id`、`role_id`。

## 来源

- [1] [oss] redmine/redmine（GPL-2.0-or-later）commit `59a66ef` 的 db/migrate/：332 个迁移按序重放还原最终结构（快照没有 db/schema.rb，表结构只能从迁移还原）。GPL 项目：本文件只照录列名、类型、约束、索引等事实，不整段复制迁移代码。每张表的「来源」行给出建表迁移的 create_table 块与行号。重放覆盖 Rails 迁移 DSL 的 create_table / add_column / change_column / change_column_default / rename_column / remove_column / add_index / remove_index / add_foreign_key / drop_table、t.column、t.references、t.timestamps、t.index；条件分支（Redmine::Database 的方言判断、column_exists? / index_exists? / connection.columns 探测、if_not_exists / if_exists）对着回放状态静态求值。
