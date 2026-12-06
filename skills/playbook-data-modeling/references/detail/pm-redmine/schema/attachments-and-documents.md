# Redmine 表结构：附件与文档域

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

## attachments

来源：`db/migrate/001_setup.rb:26-37`（迁移 db/migrate/001_setup.rb 的 create_table 块），13 列。建表后的结构演进（迁移）：`db/migrate/070_change_attachments_content_type_limit.rb:3-3`（改类型 `content_type`（varchar(255)））、`db/migrate/089_add_attachments_description.rb:3-3`（加列 `description`（varchar(255)））、`db/migrate/20091017214406_add_missing_indexes_to_attachments.rb:3-3,4-4`（加索引 `index_attachments_on_container_id_and_container_type` (container_id, container_type)、加索引 `index_attachments_on_author_id` (author_id)）、`db/migrate/20091025163651_add_activity_indexes.rb:9-9`（加索引 `index_attachments_on_created_on` (created_on)）、`db/migrate/20120223110929_change_attachments_container_defaults.rb:7-7,9-9,10-10,14-14`（删索引 `index_attachments_on_container_id_and_container_type`、改类型 `container_id`（int）、改类型 `container_type`（varchar(30)）、加索引 `index_attachments_on_container_id_and_container_type` (container_id, container_type)）、`db/migrate/20121213084931_add_attachments_disk_directory.rb:3-3`（加列 `disk_directory`（varchar(255)））、`db/migrate/20151020182334_change_attachments_filesize_limit_to_8.rb:3-3`（改类型 `filesize`（bigint））、`db/migrate/20170207050700_add_index_on_disk_filename_to_attachments.rb:3-3`（加索引 `index_attachments_on_disk_filename` (disk_filename)）、`db/migrate/20170302015225_change_attachments_digest_limit_to_64.rb:3-3`（改类型 `digest`（varchar(64)））。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | — |
| `container_id` | `integer → int` | 默认 `NULL` | `index_attachments_on_container_id_and_container_type`（复合） |
| `container_type` | `string，limit 30 → varchar(30)` | 默认 `NULL` | `index_attachments_on_container_id_and_container_type`（复合） |
| `filename` | `string → varchar(255)` | 非空；默认 `''` | — |
| `disk_filename` | `string → varchar(255)` | 非空；默认 `''` | `index_attachments_on_disk_filename` |
| `filesize` | `integer，limit 8 → bigint` | 非空；默认 `0` | — |
| `content_type` | `string → varchar(255)` | 默认 `''` | — |
| `digest` | `string，limit 64 → varchar(64)` | 非空；默认 `''` | — |
| `downloads` | `integer → int` | 非空；默认 `0` | — |
| `author_id` | `integer → int` | 非空；默认 `0` | `index_attachments_on_author_id` |
| `created_on` | `timestamp → datetime` | — | `index_attachments_on_created_on` |
| `description` | `string → varchar(255)` | — | — |
| `disk_directory` | `string → varchar(255)` | — | — |

索引明细：

- `index_attachments_on_container_id_and_container_type`：复合；列 `container_id`、`container_type`。

## documents

来源：`db/migrate/001_setup.rb:83-89`（迁移 db/migrate/001_setup.rb 的 create_table 块），6 列。建表后的结构演进（迁移）：`db/migrate/001_setup.rb:91-91`（加索引 `documents_project_id` (project_id)）、`db/migrate/20091017213332_add_missing_indexes_to_documents.rb:3-3`（加索引 `index_documents_on_category_id` (category_id)）、`db/migrate/20091025163651_add_activity_indexes.rb:10-10`（加索引 `index_documents_on_created_on` (created_on)）、`db/migrate/20150510083747_change_documents_title_limit.rb:3-3`（改类型 `title`（varchar(255)））。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | — |
| `project_id` | `integer → int` | 非空；默认 `0` | `documents_project_id` |
| `category_id` | `integer → int` | 非空；默认 `0` | `index_documents_on_category_id` |
| `title` | `string → varchar(255)` | 非空；默认 `''` | — |
| `description` | `text → text` | — | — |
| `created_on` | `timestamp → datetime` | — | `index_documents_on_created_on` |

## 来源

- [1] [oss] redmine/redmine（GPL-2.0-or-later）commit `59a66ef` 的 db/migrate/：332 个迁移按序重放还原最终结构（快照没有 db/schema.rb，表结构只能从迁移还原）。GPL 项目：本文件只照录列名、类型、约束、索引等事实，不整段复制迁移代码。每张表的「来源」行给出建表迁移的 create_table 块与行号。重放覆盖 Rails 迁移 DSL 的 create_table / add_column / change_column / change_column_default / rename_column / remove_column / add_index / remove_index / add_foreign_key / drop_table、t.column、t.references、t.timestamps、t.index；条件分支（Redmine::Database 的方言判断、column_exists? / index_exists? / connection.columns 探测、if_not_exists / if_exists）对着回放状态静态求值。
