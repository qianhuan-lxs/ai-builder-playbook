# Redmine 表结构：自定义字段域

> Redmine 没有 db/schema.rb，表结构由 db/migrate/ 下 332 个 Rails 迁移按序累积而成，本文件按迁移顺序重放这些操作得到每张表的最终定义，由 `scripts/extract/pm-redmine.mjs` 从源码提取，不做概括。 [1]

> 基线：redmine/redmine @ commit 59a66ef（master 只读快照，经 GitHub tarball 获取）。本文 `路径:行号` 相对快照根目录，只对该 commit 有效 [1]。

本子域 6 张表。读法与取舍见 [custom-fields](../custom-fields.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：迁移里声明的列，列序即迁移执行顺序——001_setup.rb 建表列在前，其后 add_column 依次追加，改名/改类型的列留在原位置。
- **类型**：`迁移声明 → MySQL 类型`。ActiveRecord 抽象类型按 mysql2 方言落库：string 缺省 varchar(255)（limit 照声明）；integer 缺省 int（limit 1/2/3/8 → tinyint/smallint/mediumint/bigint）；boolean → tinyint(1)；text 缺省 text（limit 超过 16MiB → longtext）；timestamp/datetime → datetime；binary 缺省 blob（带 limit → varbinary(N)）。Redmine 支持 mysql2、pg、sqlite3 三种适配器，本文件以主用 MySQL 说明；迁移里按 Redmine::Database 分支的方言专属列在格内注明方言。
- **主键**：Rails 按迁移版本隐含建自增整型 id——Migration[5.1] 起为 bigint，之前为 int；:id => false 的纯关联表（groups_users、changeset_parents、queries_roles、projects_trackers、roles_managed_roles）没有主键。
- **约束与默认值**：来自迁移的 :null / :default 选项；t.timestamps 在 Rails 5+ 生成非空的 created_at / updated_at。Redmine 自建表不用数据库外键，关联完整性靠应用层；只有 Doorkeeper 的三张 OAuth 表用 add_foreign_key 声明了外键。
- **索引**：迁移里 add_index 声明，名字照迁移；未命名时 Rails 派生 index_表_on_列（复合索引用 _and_ 连接）；表达式索引与方言专属索引在索引明细里说明。
- **结构演进**：表说明里的「建表后的结构演进」按迁移文件归类列出改过这张表的操作（`路径:行号` 可审计），可从 001_setup.rb 起逐条核对。

## custom_fields

来源：`db/migrate/001_setup.rb:54-64`（迁移 db/migrate/001_setup.rb 的 create_table 块），19 列。建表后的结构演进（迁移）：`db/migrate/038_add_custom_field_is_filter.rb:3-3`（加列 `is_filter`（tinyint(1)））、`db/migrate/078_add_custom_fields_position.rb:3-3`（加列 `position`（int））、`db/migrate/086_add_custom_fields_searchable.rb:3-3`（加列 `searchable`（tinyint(1)））、`db/migrate/088_add_custom_fields_default_value.rb:3-3`（加列 `default_value`（text））、`db/migrate/102_add_custom_fields_editable.rb:3-3`（加列 `editable`（tinyint(1)））、`db/migrate/20091017214107_add_missing_indexes_to_custom_fields.rb:3-3`（加索引 `index_custom_fields_on_id_and_type` (id, type)）、`db/migrate/20101107130441_add_custom_fields_visible.rb:3-3`（加列 `visible`（tinyint(1)））、`db/migrate/20120127174243_add_custom_fields_multiple.rb:3-3`（加列 `multiple`（tinyint(1)））、`db/migrate/20131124175346_add_custom_fields_format_store.rb:3-3`（加列 `format_store`（text））、`db/migrate/20131210180802_add_custom_fields_description.rb:3-3`（加列 `description`（text））、`db/migrate/20131214094309_remove_custom_fields_min_max_length_default_values.rb:3-3,4-4`（改类型 `min_length`（int）、改类型 `max_length`（int））。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | `index_custom_fields_on_id_and_type`（复合） |
| `type` | `string，limit 30 → varchar(30)` | 非空；默认 `''` | `index_custom_fields_on_id_and_type`（复合） |
| `name` | `string，limit 30 → varchar(30)` | 非空；默认 `''` | — |
| `field_format` | `string，limit 30 → varchar(30)` | 非空；默认 `''` | — |
| `possible_values` | `text → text` | — | — |
| `regexp` | `string → varchar(255)` | 默认 `''` | — |
| `min_length` | `int → int` | 默认 `NULL` | — |
| `max_length` | `int → int` | 默认 `NULL` | — |
| `is_required` | `boolean → tinyint(1)` | 非空；默认 `false` | — |
| `is_for_all` | `boolean → tinyint(1)` | 非空；默认 `false` | — |
| `is_filter` | `boolean → tinyint(1)` | 非空；默认 `false` | — |
| `position` | `integer → int` | 默认 `1` | — |
| `searchable` | `boolean → tinyint(1)` | 默认 `false` | — |
| `default_value` | `text → text` | — | — |
| `editable` | `boolean → tinyint(1)` | 默认 `true` | — |
| `visible` | `boolean → tinyint(1)` | 非空；默认 `true` | — |
| `multiple` | `boolean → tinyint(1)` | 默认 `false` | — |
| `format_store` | `text → text` | — | — |
| `description` | `text → text` | — | — |

索引明细：

- `index_custom_fields_on_id_and_type`：复合；列 `id`、`type`。

## custom_values

来源：`db/migrate/001_setup.rb:76-81`（迁移 db/migrate/001_setup.rb 的 create_table 块），5 列。建表后的结构演进（迁移）：`db/migrate/066_add_custom_value_customized_index.rb:3-3`（加索引 `custom_values_customized` (customized_type, customized_id)）、`db/migrate/20091017214519_add_missing_indexes_to_custom_values.rb:3-3`（加索引 `index_custom_values_on_custom_field_id` (custom_field_id)）、`db/migrate/20190315094151_change_custom_values_value_limit.rb:5-5`（改类型 `value`（longtext））、`db/migrate/20221012135202_add_index_to_custom_values.rb:3-3,4-4`（删索引 `custom_values_customized`、加索引 `custom_values_customized_custom_field` (customized_type, customized_id, custom_field_id)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | — |
| `customized_type` | `string，limit 30 → varchar(30)` | 非空；默认 `''` | `custom_values_customized_custom_field`（复合） |
| `customized_id` | `integer → int` | 非空；默认 `0` | `custom_values_customized_custom_field`（复合） |
| `custom_field_id` | `integer → int` | 非空；默认 `0` | `index_custom_values_on_custom_field_id` `custom_values_customized_custom_field`（复合） |
| `value` | `text，limit 16777216 → longtext` | — | — |

索引明细：

- `custom_values_customized_custom_field`：复合；列 `customized_type`、`customized_id`、`custom_field_id`。

## custom_fields_trackers

来源：`db/migrate/001_setup.rb:71-74`（迁移 db/migrate/001_setup.rb 的 create_table 块），2 列。建表后的结构演进（迁移）：`db/migrate/20091017214750_add_missing_indexes_to_custom_fields_trackers.rb:3-3`（加索引 `index_custom_fields_trackers_on_custom_field_id_and_tracker_id` (custom_field_id, tracker_id)）、`db/migrate/20130207175206_add_unique_index_on_custom_fields_trackers.rb:13-13,15-15`（删索引 `index_custom_fields_trackers_on_custom_field_id_and_tracker_id`、加唯一索引 `index_custom_fields_trackers_on_custom_field_id_and_tracker_id` (custom_field_id, tracker_id)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `custom_field_id` | `integer → int` | 非空；默认 `0` | `index_custom_fields_trackers_on_custom_field_id_and_tracker_id`（唯一，复合） |
| `tracker_id` | `integer → int` | 非空；默认 `0` | `index_custom_fields_trackers_on_custom_field_id_and_tracker_id`（唯一，复合） |

索引明细：

- `index_custom_fields_trackers_on_custom_field_id_and_tracker_id`：唯一；复合；列 `custom_field_id`、`tracker_id`。

## custom_fields_projects

来源：`db/migrate/001_setup.rb:66-69`（迁移 db/migrate/001_setup.rb 的 create_table 块），2 列。建表后的结构演进（迁移）：`db/migrate/20091017212457_add_missing_indexes_to_custom_fields_projects.rb:3-3`（加索引 `index_custom_fields_projects_on_custom_field_id_and_project_id` (custom_field_id, project_id)）、`db/migrate/20130207181455_add_unique_index_on_custom_fields_projects.rb:13-13,15-15`（删索引 `index_custom_fields_projects_on_custom_field_id_and_project_id`、加唯一索引 `index_custom_fields_projects_on_custom_field_id_and_project_id` (custom_field_id, project_id)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `custom_field_id` | `integer → int` | 非空；默认 `0` | `index_custom_fields_projects_on_custom_field_id_and_project_id`（唯一，复合） |
| `project_id` | `integer → int` | 非空；默认 `0` | `index_custom_fields_projects_on_custom_field_id_and_project_id`（唯一，复合） |

索引明细：

- `index_custom_fields_projects_on_custom_field_id_and_project_id`：唯一；复合；列 `custom_field_id`、`project_id`。

## custom_fields_roles

来源：`db/migrate/20130713104233_create_custom_fields_roles.rb:3-6`（迁移 db/migrate/20130713104233_create_custom_fields_roles.rb 的 create_table 块），2 列。建表后的结构演进（迁移）：`db/migrate/20130713104233_create_custom_fields_roles.rb:7-7`（加唯一索引 `custom_fields_roles_ids` (custom_field_id, role_id)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `custom_field_id` | `integer → int` | 非空 | `custom_fields_roles_ids`（唯一，复合） |
| `role_id` | `integer → int` | 非空 | `custom_fields_roles_ids`（唯一，复合） |

索引明细：

- `custom_fields_roles_ids`：唯一；复合；列 `custom_field_id`、`role_id`。

## custom_field_enumerations

来源：`db/migrate/20151025072118_create_custom_field_enumerations.rb:3-8`（迁移 db/migrate/20151025072118_create_custom_field_enumerations.rb 的 create_table 块），5 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | — |
| `custom_field_id` | `integer → int` | 非空 | — |
| `name` | `string → varchar(255)` | 非空 | — |
| `active` | `boolean → tinyint(1)` | 非空；默认 `true` | — |
| `position` | `integer → int` | 非空；默认 `1` | — |

## 来源

- [1] [oss] redmine/redmine（GPL-2.0-or-later）commit `59a66ef` 的 db/migrate/：332 个迁移按序重放还原最终结构（快照没有 db/schema.rb，表结构只能从迁移还原）。GPL 项目：本文件只照录列名、类型、约束、索引等事实，不整段复制迁移代码。每张表的「来源」行给出建表迁移的 create_table 块与行号。重放覆盖 Rails 迁移 DSL 的 create_table / add_column / change_column / change_column_default / rename_column / remove_column / add_index / remove_index / add_foreign_key / drop_table、t.column、t.references、t.timestamps、t.index；条件分支（Redmine::Database 的方言判断、column_exists? / index_exists? / connection.columns 探测、if_not_exists / if_exists）对着回放状态静态求值。
