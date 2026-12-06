# Redmine 表结构：代码集成域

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

## repositories

来源：`db/migrate/015_create_repositories.rb:3-6`（迁移 db/migrate/015_create_repositories.rb 的 create_table 块），13 列。建表后的结构演进（迁移）：`db/migrate/026_add_repository_login_and_password.rb:3-3,4-4`（加列 `login`（varchar(60)）、加列 `password`（varchar(60)））、`db/migrate/031_add_repository_root_url.rb:3-3`（加列 `root_url`（varchar(255)））、`db/migrate/055_add_repositories_type.rb:3-3`（加列 `type`（varchar(255)））、`db/migrate/20091017212938_add_missing_indexes_to_repositories.rb:3-3`（加索引 `index_repositories_on_project_id` (project_id)）、`db/migrate/20110224000000_add_repositories_path_encoding.rb:3-3`（加列 `path_encoding`（varchar(64)））、`db/migrate/20110226120112_change_repositories_password_limit.rb:3-3`（改类型 `password`（varchar(255)））、`db/migrate/20110228000000_add_repositories_log_encoding.rb:3-3`（加列 `log_encoding`（varchar(64)））、`db/migrate/20110511000000_add_repositories_extra_info.rb:3-3`（加列 `extra_info`（text））、`db/migrate/20120115143024_add_repositories_identifier.rb:3-3`（加列 `identifier`（varchar(255)））、`db/migrate/20120115143100_add_repositories_is_default.rb:3-3`（加列 `is_default`（tinyint(1)））、`db/migrate/20131005100610_add_repositories_created_on.rb:3-3`（加列 `created_on`（datetime））、`db/migrate/20170320051650_change_repositories_extra_info_limit.rb:5-5`（改类型 `extra_info`（longtext））。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | — |
| `project_id` | `integer → int` | 非空；默认 `0` | `index_repositories_on_project_id` |
| `url` | `string → varchar(255)` | 非空；默认 `''` | — |
| `login` | `string，limit 60 → varchar(60)` | 默认 `''` | — |
| `password` | `string → varchar(255)` | 默认 `''` | — |
| `root_url` | `string，limit 255 → varchar(255)` | 默认 `''` | — |
| `type` | `string → varchar(255)` | — | — |
| `path_encoding` | `string，limit 64 → varchar(64)` | 默认 `NULL` | — |
| `log_encoding` | `string，limit 64 → varchar(64)` | 默认 `NULL` | — |
| `extra_info` | `text，limit 16777216 → longtext` | — | — |
| `identifier` | `string → varchar(255)` | — | — |
| `is_default` | `boolean → tinyint(1)` | 默认 `false` | — |
| `created_on` | `timestamp → datetime` | — | — |

## changesets

来源：`db/migrate/034_create_changesets.rb:3-9`（迁移 db/migrate/034_create_changesets.rb 的 create_table 块），9 列。建表后的结构演进（迁移）：`db/migrate/034_create_changesets.rb:10-10`（加唯一索引 `changesets_repos_rev` (repository_id, revision)）、`db/migrate/036_add_changeset_commit_date.rb:3-3`（加列 `commit_date`（date））、`db/migrate/054_add_changesets_scmid.rb:3-3`（加列 `scmid`（varchar(255)））、`db/migrate/060_change_changesets_committer_limit.rb:3-3`（改类型 `committer`（varchar(255)））、`db/migrate/091_change_changesets_revision_to_string.rb:9-9,15-15,17-17`（删索引 `changesets_repos_rev`、改类型 `revision`（varchar(255)）、加唯一索引 `changesets_repos_rev` (repository_id, revision)）、`db/migrate/100_add_changesets_user_id.rb:3-3`（加列 `user_id`（int））、`db/migrate/20091017213536_add_missing_indexes_to_changesets.rb:3-3,4-4`（加索引 `index_changesets_on_user_id` (user_id)、加索引 `index_changesets_on_repository_id` (repository_id)）、`db/migrate/20091025163651_add_activity_indexes.rb:4-4`（加索引 `index_changesets_on_committed_on` (committed_on)）、`db/migrate/20100221100219_add_index_on_changesets_scmid.rb:3-3`（加索引 `changesets_repos_scmid` (repository_id, scmid)）、`db/migrate/20140228130325_change_changesets_comments_limit.rb:5-5`（改类型 `comments`（longtext））。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | — |
| `repository_id` | `integer → int` | 非空 | `changesets_repos_rev`（唯一，复合） `index_changesets_on_repository_id` `changesets_repos_scmid`（复合） |
| `revision` | `string → varchar(255)` | 非空 | `changesets_repos_rev`（唯一，复合） |
| `committer` | `string → varchar(255)` | — | — |
| `committed_on` | `datetime → datetime` | 非空 | `index_changesets_on_committed_on` |
| `comments` | `text，limit 16777216 → longtext` | — | — |
| `commit_date` | `date → date` | — | — |
| `scmid` | `string → varchar(255)` | — | `changesets_repos_scmid`（复合） |
| `user_id` | `integer → int` | 默认 `NULL` | `index_changesets_on_user_id` |

索引明细：

- `changesets_repos_rev`：唯一；复合；列 `repository_id`、`revision`。
- `changesets_repos_scmid`：复合；列 `repository_id`、`scmid`。

## changes

来源：`db/migrate/035_create_changes.rb:3-9`（迁移 db/migrate/035_create_changes.rb 的 create_table 块），8 列。建表后的结构演进（迁移）：`db/migrate/035_create_changes.rb:10-10`（加索引 `changesets_changeset_id` (changeset_id)）、`db/migrate/052_add_changes_revision.rb:3-3`（加列 `revision`（varchar(255)））、`db/migrate/053_add_changes_branch.rb:3-3`（加列 `branch`（varchar(255)））、`db/migrate/092_change_changes_from_revision_to_string.rb:3-3`（改类型 `from_revision`（varchar(255)））、`db/migrate/20100705164950_change_changes_path_length_limit.rb:4-4,5-5,7-7`（改类型 `path`（text）、改类型 `from_path`（text））。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | — |
| `changeset_id` | `integer → int` | 非空 | `changesets_changeset_id` |
| `action` | `string，limit 1 → varchar(1)` | 非空；默认 `''` | — |
| `path` | `text → text` | 非空；默认 `NULL` | — |
| `from_path` | `text → text` | — | — |
| `from_revision` | `string → varchar(255)` | — | — |
| `revision` | `string → varchar(255)` | — | — |
| `branch` | `string → varchar(255)` | — | — |

## changesets_issues

来源：`db/migrate/040_create_changesets_issues.rb:3-6`（迁移 db/migrate/040_create_changesets_issues.rb 的 create_table 块），2 列。建表后的结构演进（迁移）：`db/migrate/040_create_changesets_issues.rb:7-7`（加唯一索引 `changesets_issues_ids` (changeset_id, issue_id)）、`db/migrate/20161126094932_add_index_on_changesets_issues_issue_id.rb:3-3`（加索引 `index_changesets_issues_on_issue_id` (issue_id)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `changeset_id` | `integer → int` | 非空 | `changesets_issues_ids`（唯一，复合） |
| `issue_id` | `integer → int` | 非空 | `changesets_issues_ids`（唯一，复合） `index_changesets_issues_on_issue_id` |

索引明细：

- `changesets_issues_ids`：唯一；复合；列 `changeset_id`、`issue_id`。

## changeset_parents

来源：`db/migrate/20110902000000_create_changeset_parents.rb:3-6`（迁移 db/migrate/20110902000000_create_changeset_parents.rb 的 create_table 块），2 列。建表后的结构演进（迁移）：`db/migrate/20110902000000_create_changeset_parents.rb:7-7,8-8`（加索引 `changeset_parents_changeset_ids` (changeset_id)、加索引 `changeset_parents_parent_ids` (parent_id)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `changeset_id` | `integer → int` | 非空 | `changeset_parents_changeset_ids` |
| `parent_id` | `integer → int` | 非空 | `changeset_parents_parent_ids` |

## 来源

- [1] [oss] redmine/redmine（GPL-2.0-or-later）commit `59a66ef` 的 db/migrate/：332 个迁移按序重放还原最终结构（快照没有 db/schema.rb，表结构只能从迁移还原）。GPL 项目：本文件只照录列名、类型、约束、索引等事实，不整段复制迁移代码。每张表的「来源」行给出建表迁移的 create_table 块与行号。重放覆盖 Rails 迁移 DSL 的 create_table / add_column / change_column / change_column_default / rename_column / remove_column / add_index / remove_index / add_foreign_key / drop_table、t.column、t.references、t.timestamps、t.index；条件分支（Redmine::Database 的方言判断、column_exists? / index_exists? / connection.columns 探测、if_not_exists / if_exists）对着回放状态静态求值。
