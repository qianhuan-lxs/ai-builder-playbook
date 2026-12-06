# Redmine 表结构：工单域

> Redmine 没有 db/schema.rb，表结构由 db/migrate/ 下 332 个 Rails 迁移按序累积而成，本文件按迁移顺序重放这些操作得到每张表的最终定义，由 `scripts/extract/pm-redmine.mjs` 从源码提取，不做概括。 [1]

> 基线：redmine/redmine @ commit 59a66ef（master 只读快照，经 GitHub tarball 获取）。本文 `路径:行号` 相对快照根目录，只对该 commit 有效 [1]。

本子域 9 张表。读法与取舍见 [work-items](../work-items.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：迁移里声明的列，列序即迁移执行顺序——001_setup.rb 建表列在前，其后 add_column 依次追加，改名/改类型的列留在原位置。
- **类型**：`迁移声明 → MySQL 类型`。ActiveRecord 抽象类型按 mysql2 方言落库：string 缺省 varchar(255)（limit 照声明）；integer 缺省 int（limit 1/2/3/8 → tinyint/smallint/mediumint/bigint）；boolean → tinyint(1)；text 缺省 text（limit 超过 16MiB → longtext）；timestamp/datetime → datetime；binary 缺省 blob（带 limit → varbinary(N)）。Redmine 支持 mysql2、pg、sqlite3 三种适配器，本文件以主用 MySQL 说明；迁移里按 Redmine::Database 分支的方言专属列在格内注明方言。
- **主键**：Rails 按迁移版本隐含建自增整型 id——Migration[5.1] 起为 bigint，之前为 int；:id => false 的纯关联表（groups_users、changeset_parents、queries_roles、projects_trackers、roles_managed_roles）没有主键。
- **约束与默认值**：来自迁移的 :null / :default 选项；t.timestamps 在 Rails 5+ 生成非空的 created_at / updated_at。Redmine 自建表不用数据库外键，关联完整性靠应用层；只有 Doorkeeper 的三张 OAuth 表用 add_foreign_key 声明了外键。
- **索引**：迁移里 add_index 声明，名字照迁移；未命名时 Rails 派生 index_表_on_列（复合索引用 _and_ 连接）；表达式索引与方言专属索引在索引明细里说明。
- **结构演进**：表说明里的「建表后的结构演进」按迁移文件归类列出改过这张表的操作（`路径:行号` 可审计），可从 001_setup.rb 起逐条核对。

## issues

来源：`db/migrate/001_setup.rb:122-137`（迁移 db/migrate/001_setup.rb 的 create_table 块），24 列。建表后的结构演进（迁移）：`db/migrate/001_setup.rb:139-139`（加索引 `issues_project_id` (project_id)）、`db/migrate/005_issue_start_date.rb:3-3,4-4`（加列 `start_date`（date）、加列 `done_ratio`（int））、`db/migrate/069_add_issues_estimated_hours.rb:3-3`（加列 `estimated_hours`（float））、`db/migrate/20091017213910_add_missing_indexes_to_issues.rb:3-3,4-4,5-5,6-6,7-7,8-8,9-9`（加索引 `index_issues_on_status_id` (status_id)、加索引 `index_issues_on_category_id` (category_id)、加索引 `index_issues_on_assigned_to_id` (assigned_to_id)、加索引 `index_issues_on_fixed_version_id` (fixed_version_id)、加索引 `index_issues_on_tracker_id` (tracker_id)、加索引 `index_issues_on_priority_id` (priority_id)、加索引 `index_issues_on_author_id` (author_id)）、`db/migrate/20091025163651_add_activity_indexes.rb:7-7`（加索引 `index_issues_on_created_on` (created_on)）、`db/migrate/20100313132032_add_issues_nested_sets_columns.rb:3-3,4-4,5-5,6-6`（加列 `parent_id`（int）、加列 `root_id`（int）、加列 `lft`（int）、加列 `rgt`（int））、`db/migrate/20100313171051_add_index_on_issues_nested_set.rb:3-3`（加索引 `index_issues_on_root_id_and_lft_and_rgt` (root_id, lft, rgt)）、`db/migrate/20110412065600_add_issues_is_private.rb:3-3`（加列 `is_private`（tinyint(1)））、`db/migrate/20130215111127_add_issues_closed_on.rb:3-3`（加列 `closed_on`（datetime））、`db/migrate/20130217094251_remove_issues_default_fk_values.rb:3-3,4-4,5-5,6-6,7-7,8-8`（改默认 `tracker_id`、改默认 `project_id`、改默认 `status_id`、改默认 `assigned_to_id`、改默认 `priority_id`、改默认 `author_id`）、`db/migrate/20161010081301_change_issues_description_limit.rb:5-5`（改类型 `description`（longtext））、`db/migrate/20161220091118_add_index_on_issues_parent_id.rb:3-3`（加索引 `index_issues_on_parent_id` (parent_id)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | — |
| `tracker_id` | `integer → int` | 非空；默认 `NULL` | `index_issues_on_tracker_id` |
| `project_id` | `integer → int` | 非空；默认 `NULL` | `issues_project_id` |
| `subject` | `string → varchar(255)` | 非空；默认 `''` | — |
| `description` | `text，limit 16777216 → longtext` | — | — |
| `due_date` | `date → date` | — | — |
| `category_id` | `integer → int` | — | `index_issues_on_category_id` |
| `status_id` | `integer → int` | 非空；默认 `NULL` | `index_issues_on_status_id` |
| `assigned_to_id` | `integer → int` | 默认 `NULL` | `index_issues_on_assigned_to_id` |
| `priority_id` | `integer → int` | 非空；默认 `NULL` | `index_issues_on_priority_id` |
| `fixed_version_id` | `integer → int` | — | `index_issues_on_fixed_version_id` |
| `author_id` | `integer → int` | 非空；默认 `NULL` | `index_issues_on_author_id` |
| `lock_version` | `integer → int` | 非空；默认 `0` | — |
| `created_on` | `timestamp → datetime` | — | `index_issues_on_created_on` |
| `updated_on` | `timestamp → datetime` | — | — |
| `start_date` | `date → date` | — | — |
| `done_ratio` | `integer → int` | 非空；默认 `0` | — |
| `estimated_hours` | `float → float` | — | — |
| `parent_id` | `integer → int` | 默认 `NULL` | `index_issues_on_parent_id` |
| `root_id` | `integer → int` | 默认 `NULL` | `index_issues_on_root_id_and_lft_and_rgt`（复合） |
| `lft` | `integer → int` | 默认 `NULL` | `index_issues_on_root_id_and_lft_and_rgt`（复合） |
| `rgt` | `integer → int` | 默认 `NULL` | `index_issues_on_root_id_and_lft_and_rgt`（复合） |
| `is_private` | `boolean → tinyint(1)` | 非空；默认 `false` | — |
| `closed_on` | `datetime → datetime` | 默认 `NULL` | — |

索引明细：

- `index_issues_on_root_id_and_lft_and_rgt`：复合；列 `root_id`、`lft`、`rgt`。

## trackers

来源：`db/migrate/001_setup.rb:198-201`（迁移 db/migrate/001_setup.rb 的 create_table 块），8 列。建表后的结构演进（迁移）：`db/migrate/021_add_tracker_position.rb:3-3`（加列 `position`（int））、`db/migrate/023_add_tracker_is_in_roadmap.rb:3-3`（加列 `is_in_roadmap`（tinyint(1)））、`db/migrate/076_allow_null_position.rb:8-8`（改类型 `position`（int））、`db/migrate/20120705074331_add_trackers_fields_bits.rb:3-3`（加列 `fields_bits`（int））、`db/migrate/20141029181752_add_trackers_default_status_id.rb:3-3`（加列 `default_status_id`（int））、`db/migrate/20190315102101_add_trackers_description.rb:3-3`（加列 `description`（varchar(255)））、`db/migrate/20210728131544_drop_is_in_chlog_column.rb:3-3`（删列 `is_in_chlog`）、`db/migrate/20260520164915_add_private_by_default_to_trackers.rb:3-3`（加列 `private_by_default`（tinyint(1)））。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | — |
| `name` | `string，limit 30 → varchar(30)` | 非空；默认 `''` | — |
| `position` | `integer → int` | 默认 `1` | — |
| `is_in_roadmap` | `boolean → tinyint(1)` | 非空；默认 `true` | — |
| `fields_bits` | `integer → int` | 默认 `0` | — |
| `default_status_id` | `integer → int` | — | — |
| `description` | `string → varchar(255)` | — | — |
| `private_by_default` | `boolean → tinyint(1)` | 非空；默认 `false` | — |

## issue_statuses

来源：`db/migrate/001_setup.rb:115-120`（迁移 db/migrate/001_setup.rb 的 create_table 块），6 列。建表后的结构演进（迁移）：`db/migrate/019_add_issue_status_position.rb:3-3`（加列 `position`（int））、`db/migrate/076_allow_null_position.rb:6-6`（改类型 `position`（int））、`db/migrate/077_remove_issue_statuses_html_color.rb:3-3`（删列 `html_color`）、`db/migrate/20091123212029_add_default_done_ratio_to_issue_status.rb:3-3`（加列 `default_done_ratio`（int））、`db/migrate/20091220184736_add_indexes_to_issue_status.rb:3-3,4-4,5-5`（加索引 `index_issue_statuses_on_position` (position)、加索引 `index_issue_statuses_on_is_closed` (is_closed)、加索引 `index_issue_statuses_on_is_default` (is_default)）、`db/migrate/20141029181824_remove_issue_statuses_is_default.rb:3-3`（删列 `is_default`）、`db/migrate/20230818020734_add_status_description.rb:3-3`（加列 `description`（varchar(255)））。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | — |
| `name` | `string，limit 30 → varchar(30)` | 非空；默认 `''` | — |
| `is_closed` | `boolean → tinyint(1)` | 非空；默认 `false` | `index_issue_statuses_on_is_closed` |
| `position` | `integer → int` | 默认 `1` | `index_issue_statuses_on_position` |
| `default_done_ratio` | `integer → int` | — | — |
| `description` | `string → varchar(255)` | — | — |

## workflows

来源：`db/migrate/001_setup.rb:230-235`（迁移 db/migrate/001_setup.rb 的 create_table 块），10 列。建表后的结构演进（迁移）：`db/migrate/085_add_role_tracker_old_status_index_to_workflows.rb:3-3`（加索引 `wkfs_role_tracker_old_status` (role_id, tracker_id, old_status_id)）、`db/migrate/20091017212227_add_missing_indexes_to_workflows.rb:3-3,4-4,5-5`（加索引 `index_workflows_on_old_status_id` (old_status_id)、加索引 `index_workflows_on_role_id` (role_id)、加索引 `index_workflows_on_new_status_id` (new_status_id)）、`db/migrate/20110220160626_add_workflows_assignee_and_author.rb:3-3,4-4`（加列 `assignee`（tinyint(1)）、加列 `author`（tinyint(1)））、`db/migrate/20120714122000_add_workflows_type.rb:3-3`（加列 `type`（varchar(30)））、`db/migrate/20120714122200_add_workflows_rule_fields.rb:3-3,4-4`（加列 `field_name`（varchar(30)）、加列 `rule`（varchar(30)））、`db/migrate/20161001122012_add_tracker_id_index_to_workflows.rb:3-3`（加索引 `index_workflows_on_tracker_id` (tracker_id)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | — |
| `tracker_id` | `integer → int` | 非空；默认 `0` | `wkfs_role_tracker_old_status`（复合） `index_workflows_on_tracker_id` |
| `old_status_id` | `integer → int` | 非空；默认 `0` | `wkfs_role_tracker_old_status`（复合） `index_workflows_on_old_status_id` |
| `new_status_id` | `integer → int` | 非空；默认 `0` | `index_workflows_on_new_status_id` |
| `role_id` | `integer → int` | 非空；默认 `0` | `wkfs_role_tracker_old_status`（复合） `index_workflows_on_role_id` |
| `assignee` | `boolean → tinyint(1)` | 非空；默认 `false` | — |
| `author` | `boolean → tinyint(1)` | 非空；默认 `false` | — |
| `type` | `string，limit 30 → varchar(30)` | — | — |
| `field_name` | `string，limit 30 → varchar(30)` | — | — |
| `rule` | `string，limit 30 → varchar(30)` | — | — |

索引明细：

- `wkfs_role_tracker_old_status`：复合；列 `role_id`、`tracker_id`、`old_status_id`。

## issue_relations

来源：`db/migrate/042_create_issue_relations.rb:3-8`（迁移 db/migrate/042_create_issue_relations.rb 的 create_table 块），5 列。建表后的结构演进（迁移）：`db/migrate/20091017214644_add_missing_indexes_to_issue_relations.rb:3-3,4-4`（加索引 `index_issue_relations_on_issue_from_id` (issue_from_id)、加索引 `index_issue_relations_on_issue_to_id` (issue_to_id)）、`db/migrate/20111201201315_add_unique_index_to_issue_relations.rb:9-9`（加唯一索引 `index_issue_relations_on_issue_from_id_and_issue_to_id` (issue_from_id, issue_to_id)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | — |
| `issue_from_id` | `integer → int` | 非空 | `index_issue_relations_on_issue_from_id` `index_issue_relations_on_issue_from_id_and_issue_to_id`（唯一，复合） |
| `issue_to_id` | `integer → int` | 非空 | `index_issue_relations_on_issue_to_id` `index_issue_relations_on_issue_from_id_and_issue_to_id`（唯一，复合） |
| `relation_type` | `string → varchar(255)` | 非空；默认 `''` | — |
| `delay` | `integer → int` | — | — |

索引明细：

- `index_issue_relations_on_issue_from_id_and_issue_to_id`：唯一；复合；列 `issue_from_id`、`issue_to_id`。

## watchers

来源：`db/migrate/039_create_watchers.rb:3-7`（迁移 db/migrate/039_create_watchers.rb 的 create_table 块），4 列。建表后的结构演进（迁移）：`db/migrate/20090214190337_add_watchers_user_id_type_index.rb:3-3`（加索引 `watchers_user_id_type` (user_id, watchable_type)）、`db/migrate/20091017213228_add_missing_indexes_to_watchers.rb:3-3,4-4`（加索引 `index_watchers_on_user_id` (user_id)、加索引 `index_watchers_on_watchable_id_and_watchable_type` (watchable_id, watchable_type)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | — |
| `watchable_type` | `string → varchar(255)` | 非空；默认 `''` | `watchers_user_id_type`（复合） `index_watchers_on_watchable_id_and_watchable_type`（复合） |
| `watchable_id` | `integer → int` | 非空；默认 `0` | `index_watchers_on_watchable_id_and_watchable_type`（复合） |
| `user_id` | `integer → int` | — | `watchers_user_id_type`（复合） `index_watchers_on_user_id` |

索引明细：

- `watchers_user_id_type`：复合；列 `user_id`、`watchable_type`。
- `index_watchers_on_watchable_id_and_watchable_type`：复合；列 `watchable_id`、`watchable_type`。

## journals

来源：`db/migrate/007_create_journals.rb:8-14`（迁移 db/migrate/007_create_journals.rb 的 create_table 块），9 列。建表后的结构演进（迁移）：`db/migrate/007_create_journals.rb:24-24`（加索引 `journals_journalized_id` (journalized_id, journalized_type)）、`db/migrate/20091017214611_add_missing_indexes_to_journals.rb:3-3,4-4`（加索引 `index_journals_on_user_id` (user_id)、加索引 `index_journals_on_journalized_id` (journalized_id)）、`db/migrate/20091025163651_add_activity_indexes.rb:3-3`（加索引 `index_journals_on_created_on` (created_on)）、`db/migrate/20120930112914_add_journals_private_notes.rb:3-3`（加列 `private_notes`（tinyint(1)））、`db/migrate/20161010081600_change_journals_notes_limit.rb:5-5`（改类型 `notes`（longtext））、`db/migrate/20220714093000_add_journal_updated_on.rb:3-3`（加列 `updated_on`（datetime））、`db/migrate/20220714093010_add_journal_updated_by.rb:3-3`（加列 `updated_by_id`（int））。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | — |
| `journalized_id` | `integer → int` | 非空；默认 `0` | `journals_journalized_id`（复合） `index_journals_on_journalized_id` |
| `journalized_type` | `string，limit 30 → varchar(30)` | 非空；默认 `''` | `journals_journalized_id`（复合） |
| `user_id` | `integer → int` | 非空；默认 `0` | `index_journals_on_user_id` |
| `notes` | `text，limit 16777216 → longtext` | — | — |
| `created_on` | `datetime → datetime` | 非空 | `index_journals_on_created_on` |
| `private_notes` | `boolean → tinyint(1)` | 非空；默认 `false` | — |
| `updated_on` | `datetime → datetime` | — | — |
| `updated_by_id` | `integer → int` | 默认 `NULL` | — |

索引明细：

- `journals_journalized_id`：复合；列 `journalized_id`、`journalized_type`。

## journal_details

来源：`db/migrate/007_create_journals.rb:15-21`（迁移 db/migrate/007_create_journals.rb 的 create_table 块），6 列。建表后的结构演进（迁移）：`db/migrate/007_create_journals.rb:25-25`（加索引 `journal_details_journal_id` (journal_id)）、`db/migrate/20110227125750_change_journal_details_values_to_text.rb:3-3,4-4`（改类型 `old_value`（text）、改类型 `value`（text））、`db/migrate/20161010081528_change_journal_details_value_limit.rb:5-5,6-6`（改类型 `value`（longtext）、改类型 `old_value`（longtext））。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | — |
| `journal_id` | `integer → int` | 非空；默认 `0` | `journal_details_journal_id` |
| `property` | `string，limit 30 → varchar(30)` | 非空；默认 `''` | — |
| `prop_key` | `string，limit 30 → varchar(30)` | 非空；默认 `''` | — |
| `old_value` | `text，limit 16777216 → longtext` | — | — |
| `value` | `text，limit 16777216 → longtext` | — | — |

## time_entries

来源：`db/migrate/032_create_time_entries.rb:3-16`（迁移 db/migrate/032_create_time_entries.rb 的 create_table 块），14 列。建表后的结构演进（迁移）：`db/migrate/032_create_time_entries.rb:17-17,18-18`（加索引 `time_entries_project_id` (project_id)、加索引 `time_entries_issue_id` (issue_id)）、`db/migrate/20091017214236_add_missing_indexes_to_time_entries.rb:3-3,4-4`（加索引 `index_time_entries_on_activity_id` (activity_id)、加索引 `index_time_entries_on_user_id` (user_id)）、`db/migrate/20091025163651_add_activity_indexes.rb:11-11`（加索引 `index_time_entries_on_created_on` (created_on)）、`db/migrate/20150921204850_change_time_entries_comments_limit_to_1024.rb:3-3`（改类型 `comments`（varchar(1024)））、`db/migrate/20180501132547_add_author_id_to_time_entries.rb:3-3`（加列 `author_id`（int））。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | — |
| `project_id` | `integer → int` | 非空 | `time_entries_project_id` |
| `user_id` | `integer → int` | 非空 | `index_time_entries_on_user_id` |
| `issue_id` | `integer → int` | — | `time_entries_issue_id` |
| `hours` | `float → float` | 非空 | — |
| `comments` | `string，limit 1024 → varchar(1024)` | — | — |
| `activity_id` | `integer → int` | 非空 | `index_time_entries_on_activity_id` |
| `spent_on` | `date → date` | 非空 | — |
| `tyear` | `integer → int` | 非空 | — |
| `tmonth` | `integer → int` | 非空 | — |
| `tweek` | `integer → int` | 非空 | — |
| `created_on` | `datetime → datetime` | 非空 | `index_time_entries_on_created_on` |
| `updated_on` | `datetime → datetime` | 非空 | — |
| `author_id` | `integer → int` | 默认 `NULL` | — |

## 来源

- [1] [oss] redmine/redmine（GPL-2.0-or-later）commit `59a66ef` 的 db/migrate/：332 个迁移按序重放还原最终结构（快照没有 db/schema.rb，表结构只能从迁移还原）。GPL 项目：本文件只照录列名、类型、约束、索引等事实，不整段复制迁移代码。每张表的「来源」行给出建表迁移的 create_table 块与行号。重放覆盖 Rails 迁移 DSL 的 create_table / add_column / change_column / change_column_default / rename_column / remove_column / add_index / remove_index / add_foreign_key / drop_table、t.column、t.references、t.timestamps、t.index；条件分支（Redmine::Database 的方言判断、column_exists? / index_exists? / connection.columns 探测、if_not_exists / if_exists）对着回放状态静态求值。
