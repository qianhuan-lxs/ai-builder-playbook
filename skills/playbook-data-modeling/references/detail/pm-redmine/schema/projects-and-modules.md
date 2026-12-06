# Redmine 表结构：项目与模块域

> Redmine 没有 db/schema.rb，表结构由 db/migrate/ 下 332 个 Rails 迁移按序累积而成，本文件按迁移顺序重放这些操作得到每张表的最终定义，由 `scripts/extract/pm-redmine.mjs` 从源码提取，不做概括。 [1]

> 基线：redmine/redmine @ commit 59a66ef（master 只读快照，经 GitHub tarball 获取）。本文 `路径:行号` 相对快照根目录，只对该 commit 有效 [1]。

本子域 5 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：迁移里声明的列，列序即迁移执行顺序——001_setup.rb 建表列在前，其后 add_column 依次追加，改名/改类型的列留在原位置。
- **类型**：`迁移声明 → MySQL 类型`。ActiveRecord 抽象类型按 mysql2 方言落库：string 缺省 varchar(255)（limit 照声明）；integer 缺省 int（limit 1/2/3/8 → tinyint/smallint/mediumint/bigint）；boolean → tinyint(1)；text 缺省 text（limit 超过 16MiB → longtext）；timestamp/datetime → datetime；binary 缺省 blob（带 limit → varbinary(N)）。Redmine 支持 mysql2、pg、sqlite3 三种适配器，本文件以主用 MySQL 说明；迁移里按 Redmine::Database 分支的方言专属列在格内注明方言。
- **主键**：Rails 按迁移版本隐含建自增整型 id——Migration[5.1] 起为 bigint，之前为 int；:id => false 的纯关联表（groups_users、changeset_parents、queries_roles、projects_trackers、roles_managed_roles）没有主键。
- **约束与默认值**：来自迁移的 :null / :default 选项；t.timestamps 在 Rails 5+ 生成非空的 created_at / updated_at。Redmine 自建表不用数据库外键，关联完整性靠应用层；只有 Doorkeeper 的三张 OAuth 表用 add_foreign_key 声明了外键。
- **索引**：迁移里 add_index 声明，名字照迁移；未命名时 Rails 派生 index_表_on_列（复合索引用 _and_ 连接）；表达式索引与方言专属索引在索引明细里说明。
- **结构演进**：表说明里的「建表后的结构演进」按迁移文件归类列出改过这张表的操作（`路径:行号` 可审计），可从 001_setup.rb 起逐条核对。

## projects

来源：`db/migrate/001_setup.rb:176-185`（迁移 db/migrate/001_setup.rb 的 create_table 块），16 列。建表后的结构演进（迁移）：`db/migrate/037_add_project_identifier.rb:3-3`（加列 `identifier`（varchar(20)））、`db/migrate/051_add_project_status.rb:3-3`（加列 `status`（int））、`db/migrate/087_change_projects_description_to_text.rb:3-3`（改类型 `description`（text））、`db/migrate/094_change_projects_homepage_limit.rb:3-3`（改类型 `homepage`（varchar(255)））、`db/migrate/104_add_projects_lft_and_rgt.rb:3-3,4-4`（加列 `lft`（int）、加列 `rgt`（int））、`db/migrate/106_remove_projects_projects_count.rb:3-3`（删列 `projects_count`）、`db/migrate/20091220183509_add_lft_and_rgt_indexes_to_projects.rb:3-3,4-4`（加索引 `index_projects_on_lft` (lft)、加索引 `index_projects_on_rgt` (rgt)）、`db/migrate/20101114115114_change_projects_name_limit.rb:3-3`（改类型 `name`（varchar(255)））、`db/migrate/20101114115359_change_projects_identifier_limit.rb:3-3`（改类型 `identifier`（varchar(255)））、`db/migrate/20130202090625_add_projects_inherit_members.rb:3-3`（加列 `inherit_members`（tinyint(1)））、`db/migrate/20151031095005_add_projects_default_version_id.rb:5-5`（加列 `default_version_id`（int））、`db/migrate/20170309214320_add_project_default_assigned_to_id.rb:3-3`（加列 `default_assigned_to_id`（int））、`db/migrate/20210705111300_add_projects_default_issue_query_id.rb:3-3`（加列 `default_issue_query_id`（int））、`db/migrate/20241213003659_add_unique_index_to_projects_identifier.rb:3-3`（加唯一索引 `index_projects_on_identifier` (identifier)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | — |
| `name` | `string → varchar(255)` | 非空；默认 `''` | — |
| `description` | `text → text` | 默认 `NULL` | — |
| `homepage` | `string → varchar(255)` | 默认 `''` | — |
| `is_public` | `boolean → tinyint(1)` | 非空；默认 `true` | — |
| `parent_id` | `integer → int` | — | — |
| `created_on` | `timestamp → datetime` | — | — |
| `updated_on` | `timestamp → datetime` | — | — |
| `identifier` | `string → varchar(255)` | — | `index_projects_on_identifier`（唯一） |
| `status` | `integer → int` | 非空；默认 `1` | — |
| `lft` | `integer → int` | — | `index_projects_on_lft` |
| `rgt` | `integer → int` | — | `index_projects_on_rgt` |
| `inherit_members` | `boolean → tinyint(1)` | 非空；默认 `false` | — |
| `default_version_id` | `integer → int` | 默认 `NULL` | — |
| `default_assigned_to_id` | `integer → int` | 默认 `NULL` | — |
| `default_issue_query_id` | `integer → int` | 默认 `NULL` | — |

索引明细：

- `index_projects_on_identifier`：唯一；列 `identifier`。

## projects_trackers

来源：`db/migrate/081_create_projects_trackers.rb:3-6`（迁移 db/migrate/081_create_projects_trackers.rb 的 create_table 块），2 列。建表后的结构演进（迁移）：`db/migrate/081_create_projects_trackers.rb:7-7`（加索引 `projects_trackers_project_id` (project_id)）、`db/migrate/20090312194159_add_projects_trackers_unique_index.rb:4-4`（加唯一索引 `projects_trackers_unique` (project_id, tracker_id)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `project_id` | `integer → int` | 非空；默认 `0` | `projects_trackers_project_id` `projects_trackers_unique`（唯一，复合） |
| `tracker_id` | `integer → int` | 非空；默认 `0` | `projects_trackers_unique`（唯一，复合） |

索引明细：

- `projects_trackers_unique`：唯一；复合；列 `project_id`、`tracker_id`。

## enabled_modules

来源：`db/migrate/068_create_enabled_modules.rb:3-6`（迁移 db/migrate/068_create_enabled_modules.rb 的 create_table 块），3 列。建表后的结构演进（迁移）：`db/migrate/068_create_enabled_modules.rb:7-7`（加索引 `enabled_modules_project_id` (project_id)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | — |
| `project_id` | `integer → int` | — | `enabled_modules_project_id` |
| `name` | `string → varchar(255)` | 非空 | — |

## versions

来源：`db/migrate/001_setup.rb:219-226`（迁移 db/migrate/001_setup.rb 的 create_table 块），10 列。建表后的结构演进（迁移）：`db/migrate/001_setup.rb:228-228`（加索引 `versions_project_id` (project_id)）、`db/migrate/048_allow_null_version_effective_date.rb:3-3`（改类型 `effective_date`（date））、`db/migrate/057_add_versions_wiki_page_title.rb:3-3`（加列 `wiki_page_title`（varchar(255)））、`db/migrate/090_change_versions_name_limit.rb:3-3`（改类型 `name`（varchar(255)））、`db/migrate/20091108092559_add_versions_status.rb:3-3`（加列 `status`（varchar(255)））、`db/migrate/20091205124427_add_versions_sharing.rb:3-3,4-4`（加列 `sharing`（varchar(255)）、加索引 `index_versions_on_sharing` (sharing)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | — |
| `project_id` | `integer → int` | 非空；默认 `0` | `versions_project_id` |
| `name` | `string → varchar(255)` | 非空；默认 `''` | — |
| `description` | `string → varchar(255)` | 默认 `''` | — |
| `effective_date` | `date → date` | 默认 `NULL` | — |
| `created_on` | `timestamp → datetime` | — | — |
| `updated_on` | `timestamp → datetime` | — | — |
| `wiki_page_title` | `string → varchar(255)` | — | — |
| `status` | `string → varchar(255)` | 默认 `'open'` | — |
| `sharing` | `string → varchar(255)` | 非空；默认 `'none'` | `index_versions_on_sharing` |

## issue_categories

来源：`db/migrate/001_setup.rb:98-101`（迁移 db/migrate/001_setup.rb 的 create_table 块），4 列。建表后的结构演进（迁移）：`db/migrate/001_setup.rb:103-103`（加索引 `issue_categories_project_id` (project_id)）、`db/migrate/058_add_issue_categories_assigned_to_id.rb:3-3`（加列 `assigned_to_id`（int））、`db/migrate/20091017213642_add_missing_indexes_to_issue_categories.rb:3-3`（加索引 `index_issue_categories_on_assigned_to_id` (assigned_to_id)）、`db/migrate/20151021184614_change_issue_categories_name_limit_to_60.rb:3-3`（改类型 `name`（varchar(60)））。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | — |
| `project_id` | `integer → int` | 非空；默认 `0` | `issue_categories_project_id` |
| `name` | `string，limit 60 → varchar(60)` | 非空；默认 `''` | — |
| `assigned_to_id` | `integer → int` | — | `index_issue_categories_on_assigned_to_id` |

## 来源

- [1] [oss] redmine/redmine（GPL-2.0-or-later）commit `59a66ef` 的 db/migrate/：332 个迁移按序重放还原最终结构（快照没有 db/schema.rb，表结构只能从迁移还原）。GPL 项目：本文件只照录列名、类型、约束、索引等事实，不整段复制迁移代码。每张表的「来源」行给出建表迁移的 create_table 块与行号。重放覆盖 Rails 迁移 DSL 的 create_table / add_column / change_column / change_column_default / rename_column / remove_column / add_index / remove_index / add_foreign_key / drop_table、t.column、t.references、t.timestamps、t.index；条件分支（Redmine::Database 的方言判断、column_exists? / index_exists? / connection.columns 探测、if_not_exists / if_exists）对着回放状态静态求值。
