# Redmine 表结构：Wiki 与协作内容域

> Redmine 没有 db/schema.rb，表结构由 db/migrate/ 下 332 个 Rails 迁移按序累积而成，本文件按迁移顺序重放这些操作得到每张表的最终定义，由 `scripts/extract/pm-redmine.mjs` 从源码提取，不做概括。 [1]

> 基线：redmine/redmine @ commit 59a66ef（master 只读快照，经 GitHub tarball 获取）。本文 `路径:行号` 相对快照根目录，只对该 commit 有效 [1]。

本子域 10 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：迁移里声明的列，列序即迁移执行顺序——001_setup.rb 建表列在前，其后 add_column 依次追加，改名/改类型的列留在原位置。
- **类型**：`迁移声明 → MySQL 类型`。ActiveRecord 抽象类型按 mysql2 方言落库：string 缺省 varchar(255)（limit 照声明）；integer 缺省 int（limit 1/2/3/8 → tinyint/smallint/mediumint/bigint）；boolean → tinyint(1)；text 缺省 text（limit 超过 16MiB → longtext）；timestamp/datetime → datetime；binary 缺省 blob（带 limit → varbinary(N)）。Redmine 支持 mysql2、pg、sqlite3 三种适配器，本文件以主用 MySQL 说明；迁移里按 Redmine::Database 分支的方言专属列在格内注明方言。
- **主键**：Rails 按迁移版本隐含建自增整型 id——Migration[5.1] 起为 bigint，之前为 int；:id => false 的纯关联表（groups_users、changeset_parents、queries_roles、projects_trackers、roles_managed_roles）没有主键。
- **约束与默认值**：来自迁移的 :null / :default 选项；t.timestamps 在 Rails 5+ 生成非空的 created_at / updated_at。Redmine 自建表不用数据库外键，关联完整性靠应用层；只有 Doorkeeper 的三张 OAuth 表用 add_foreign_key 声明了外键。
- **索引**：迁移里 add_index 声明，名字照迁移；未命名时 Rails 派生 index_表_on_列（复合索引用 _and_ 连接）；表达式索引与方言专属索引在索引明细里说明。
- **结构演进**：表说明里的「建表后的结构演进」按迁移文件归类列出改过这张表的操作（`路径:行号` 可审计），可从 001_setup.rb 起逐条核对。

## wikis

来源：`db/migrate/027_create_wikis.rb:3-7`（迁移 db/migrate/027_create_wikis.rb 的 create_table 块），4 列。建表后的结构演进（迁移）：`db/migrate/027_create_wikis.rb:8-8`（加索引 `wikis_project_id` (project_id)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | — |
| `project_id` | `integer → int` | 非空 | `wikis_project_id` |
| `start_page` | `string，limit 255 → varchar(255)` | 非空 | — |
| `status` | `integer → int` | 非空；默认 `1` | — |

## wiki_pages

来源：`db/migrate/028_create_wiki_pages.rb:3-7`（迁移 db/migrate/028_create_wiki_pages.rb 的 create_table 块），6 列。建表后的结构演进（迁移）：`db/migrate/028_create_wiki_pages.rb:8-8`（加索引 `wiki_pages_wiki_id_title` (wiki_id, title)）、`db/migrate/093_add_wiki_pages_protected.rb:3-3`（加列 `protected`（tinyint(1)））、`db/migrate/095_add_wiki_pages_parent_id.rb:3-3`（加列 `parent_id`（int））、`db/migrate/20091017213151_add_missing_indexes_to_wiki_pages.rb:3-3,4-4`（加索引 `index_wiki_pages_on_wiki_id` (wiki_id)、加索引 `index_wiki_pages_on_parent_id` (parent_id)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | — |
| `wiki_id` | `integer → int` | 非空 | `wiki_pages_wiki_id_title`（复合） `index_wiki_pages_on_wiki_id` |
| `title` | `string，limit 255 → varchar(255)` | 非空 | `wiki_pages_wiki_id_title`（复合） |
| `created_on` | `datetime → datetime` | 非空 | — |
| `protected` | `boolean → tinyint(1)` | 非空；默认 `false` | — |
| `parent_id` | `integer → int` | 默认 `NULL` | `index_wiki_pages_on_parent_id` |

索引明细：

- `wiki_pages_wiki_id_title`：复合；列 `wiki_id`、`title`。

## wiki_contents

来源：`db/migrate/029_create_wiki_contents.rb:3-10`（迁移 db/migrate/029_create_wiki_contents.rb 的 create_table 块），7 列。建表后的结构演进（迁移）：`db/migrate/029_create_wiki_contents.rb:11-11`（加索引 `wiki_contents_page_id` (page_id)）、`db/migrate/20091017214440_add_missing_indexes_to_wiki_contents.rb:3-3`（加索引 `index_wiki_contents_on_author_id` (author_id)）、`db/migrate/20091227112908_change_wiki_contents_text_limit.rb:8-8`（改类型 `text`（longtext））、`db/migrate/20150921210243_change_wiki_contents_comments_limit_to_1024.rb:4-4`（改类型 `comments`（varchar(1024)））。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | — |
| `page_id` | `integer → int` | 非空 | `wiki_contents_page_id` |
| `author_id` | `integer → int` | — | `index_wiki_contents_on_author_id` |
| `text` | `text，limit 16777216 → longtext` | — | — |
| `comments` | `string，limit 1024 → varchar(1024)` | 默认 `''` | — |
| `updated_on` | `datetime → datetime` | 非空 | — |
| `version` | `integer → int` | 非空 | — |

## wiki_content_versions

来源：`db/migrate/029_create_wiki_contents.rb:13-22`（迁移 db/migrate/029_create_wiki_contents.rb 的 create_table 块），9 列。建表后的结构演进（迁移）：`db/migrate/029_create_wiki_contents.rb:23-23`（加索引 `wiki_content_versions_wcid` (wiki_content_id)）、`db/migrate/20091025163651_add_activity_indexes.rb:5-5`（加索引 `index_wiki_content_versions_on_updated_on` (updated_on)）、`db/migrate/20091227112908_change_wiki_contents_text_limit.rb:9-9`（改类型 `data`（varbinary(16777216)））、`db/migrate/20150921210243_change_wiki_contents_comments_limit_to_1024.rb:3-3`（改类型 `comments`（varchar(1024)））。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | — |
| `wiki_content_id` | `integer → int` | 非空 | `wiki_content_versions_wcid` |
| `page_id` | `integer → int` | 非空 | — |
| `author_id` | `integer → int` | — | — |
| `data` | `binary，limit 16777216 → varbinary(16777216)` | — | — |
| `compression` | `string，limit 6 → varchar(6)` | 默认 `''` | — |
| `comments` | `string，limit 1024 → varchar(1024)` | 默认 `''` | — |
| `updated_on` | `datetime → datetime` | 非空 | `index_wiki_content_versions_on_updated_on` |
| `version` | `integer → int` | 非空 | — |

## wiki_redirects

来源：`db/migrate/067_create_wiki_redirects.rb:3-8`（迁移 db/migrate/067_create_wiki_redirects.rb 的 create_table 块），6 列。建表后的结构演进（迁移）：`db/migrate/067_create_wiki_redirects.rb:9-9`（加索引 `wiki_redirects_wiki_id_title` (wiki_id, title)）、`db/migrate/20091017214720_add_missing_indexes_to_wiki_redirects.rb:3-3`（加索引 `index_wiki_redirects_on_wiki_id` (wiki_id)）、`db/migrate/20141122124142_add_wiki_redirects_redirects_to_wiki_id.rb:3-3,5-5`（加列 `redirects_to_wiki_id`（int）、改类型 `redirects_to_wiki_id`（int））。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | — |
| `wiki_id` | `integer → int` | 非空 | `wiki_redirects_wiki_id_title`（复合） `index_wiki_redirects_on_wiki_id` |
| `title` | `string → varchar(255)` | — | `wiki_redirects_wiki_id_title`（复合） |
| `redirects_to` | `string → varchar(255)` | — | — |
| `created_on` | `datetime → datetime` | 非空 | — |
| `redirects_to_wiki_id` | `integer → int` | 非空 | — |

索引明细：

- `wiki_redirects_wiki_id_title`：复合；列 `wiki_id`、`title`。

## boards

来源：`db/migrate/045_create_boards.rb:3-11`（迁移 db/migrate/045_create_boards.rb 的 create_table 块），9 列。建表后的结构演进（迁移）：`db/migrate/045_create_boards.rb:12-12`（加索引 `boards_project_id` (project_id)）、`db/migrate/076_allow_null_position.rb:9-9`（改类型 `position`（int））、`db/migrate/20091017213757_add_missing_indexes_to_boards.rb:3-3`（加索引 `index_boards_on_last_message_id` (last_message_id)）、`db/migrate/20120731164049_add_boards_parent_id.rb:3-3`（加列 `parent_id`（int））。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | — |
| `project_id` | `integer → int` | 非空 | `boards_project_id` |
| `name` | `string → varchar(255)` | 非空；默认 `''` | — |
| `description` | `string → varchar(255)` | — | — |
| `position` | `integer → int` | 默认 `1` | — |
| `topics_count` | `integer → int` | 非空；默认 `0` | — |
| `messages_count` | `integer → int` | 非空；默认 `0` | — |
| `last_message_id` | `integer → int` | — | `index_boards_on_last_message_id` |
| `parent_id` | `integer → int` | — | — |

## messages

来源：`db/migrate/046_create_messages.rb:3-13`（迁移 db/migrate/046_create_messages.rb 的 create_table 块），12 列。建表后的结构演进（迁移）：`db/migrate/046_create_messages.rb:14-14,15-15`（加索引 `messages_board_id` (board_id)、加索引 `messages_parent_id` (parent_id)）、`db/migrate/082_add_messages_locked.rb:3-3`（加列 `locked`（tinyint(1)））、`db/migrate/083_add_messages_sticky.rb:3-3`（加列 `sticky`（int））、`db/migrate/20091017212644_add_missing_indexes_to_messages.rb:3-3,4-4`（加索引 `index_messages_on_last_reply_id` (last_reply_id)、加索引 `index_messages_on_author_id` (author_id)）、`db/migrate/20091025163651_add_activity_indexes.rb:6-6`（加索引 `index_messages_on_created_on` (created_on)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | — |
| `board_id` | `integer → int` | 非空 | `messages_board_id` |
| `parent_id` | `integer → int` | — | `messages_parent_id` |
| `subject` | `string → varchar(255)` | 非空；默认 `''` | — |
| `content` | `text → text` | — | — |
| `author_id` | `integer → int` | — | `index_messages_on_author_id` |
| `replies_count` | `integer → int` | 非空；默认 `0` | — |
| `last_reply_id` | `integer → int` | — | `index_messages_on_last_reply_id` |
| `created_on` | `datetime → datetime` | 非空 | `index_messages_on_created_on` |
| `updated_on` | `datetime → datetime` | 非空 | — |
| `locked` | `boolean → tinyint(1)` | 默认 `false` | — |
| `sticky` | `integer → int` | 默认 `0` | — |

## news

来源：`db/migrate/001_setup.rb:148-155`（迁移 db/migrate/001_setup.rb 的 create_table 块），8 列。建表后的结构演进（迁移）：`db/migrate/001_setup.rb:157-157`（加索引 `news_project_id` (project_id)）、`db/migrate/011_add_news_comments_count.rb:3-3`（加列 `comments_count`（int））、`db/migrate/20091017214308_add_missing_indexes_to_news.rb:3-3`（加索引 `index_news_on_author_id` (author_id)）、`db/migrate/20091025163651_add_activity_indexes.rb:8-8`（加索引 `index_news_on_created_on` (created_on)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | — |
| `project_id` | `integer → int` | — | `news_project_id` |
| `title` | `string，limit 60 → varchar(60)` | 非空；默认 `''` | — |
| `summary` | `string，limit 255 → varchar(255)` | 默认 `''` | — |
| `description` | `text → text` | — | — |
| `author_id` | `integer → int` | 非空；默认 `0` | `index_news_on_author_id` |
| `created_on` | `timestamp → datetime` | — | `index_news_on_created_on` |
| `comments_count` | `integer → int` | 非空；默认 `0` | — |

## comments

来源：`db/migrate/010_create_comments.rb:3-10`（迁移 db/migrate/010_create_comments.rb 的 create_table 块），7 列。建表后的结构演进（迁移）：`db/migrate/20091017213027_add_missing_indexes_to_comments.rb:3-3,4-4`（加索引 `index_comments_on_commented_id_and_commented_type` (commented_id, commented_type)、加索引 `index_comments_on_author_id` (author_id)）、`db/migrate/20170723112801_rename_comments_to_content.rb:3-3`（改名 `comments` → `content`）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → int` | 主键；自增；非空 | — |
| `commented_type` | `string，limit 30 → varchar(30)` | 非空；默认 `''` | `index_comments_on_commented_id_and_commented_type`（复合） |
| `commented_id` | `integer → int` | 非空；默认 `0` | `index_comments_on_commented_id_and_commented_type`（复合） |
| `author_id` | `integer → int` | 非空；默认 `0` | `index_comments_on_author_id` |
| `content` | `text → text` | — | — |
| `created_on` | `datetime → datetime` | 非空 | — |
| `updated_on` | `datetime → datetime` | 非空 | — |

索引明细：

- `index_comments_on_commented_id_and_commented_type`：复合；列 `commented_id`、`commented_type`。

## reactions

来源：`db/migrate/20250423065135_create_reactions.rb:3-7`（迁移 db/migrate/20250423065135_create_reactions.rb 的 create_table 块），4 列。建表后的结构演进（迁移）：`db/migrate/20250423065135_create_reactions.rb:8-8,9-9`（加唯一索引 `index_reactions_on_reactable_type_and_reactable_id_and_user_id` (reactable_type, reactable_id, user_id)、加索引 `index_reactions_on_reactable_type_and_reactable_id_and_id` (reactable_type, reactable_id, id)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → bigint` | 主键；自增；非空 | `index_reactions_on_reactable_type_and_reactable_id_and_id`（复合） |
| `reactable_id` | `bigint → bigint` | 非空 | `index_reactions_on_reactable_type_and_reactable_id_and_user_id`（唯一，复合） `index_reactions_on_reactable_type_and_reactable_id_and_id`（复合） |
| `reactable_type` | `string → varchar(255)` | 非空 | `index_reactions_on_reactable_type_and_reactable_id_and_user_id`（唯一，复合） `index_reactions_on_reactable_type_and_reactable_id_and_id`（复合） |
| `user_id` | `bigint → bigint` | 非空 | `index_reactions_on_reactable_type_and_reactable_id_and_user_id`（唯一，复合） |

索引明细：

- `index_reactions_on_reactable_type_and_reactable_id_and_user_id`：唯一；复合；列 `reactable_type`、`reactable_id`、`user_id`。
- `index_reactions_on_reactable_type_and_reactable_id_and_id`：复合；列 `reactable_type`、`reactable_id`、`id`。

## 来源

- [1] [oss] redmine/redmine（GPL-2.0-or-later）commit `59a66ef` 的 db/migrate/：332 个迁移按序重放还原最终结构（快照没有 db/schema.rb，表结构只能从迁移还原）。GPL 项目：本文件只照录列名、类型、约束、索引等事实，不整段复制迁移代码。每张表的「来源」行给出建表迁移的 create_table 块与行号。重放覆盖 Rails 迁移 DSL 的 create_table / add_column / change_column / change_column_default / rename_column / remove_column / add_index / remove_index / add_foreign_key / drop_table、t.column、t.references、t.timestamps、t.index；条件分支（Redmine::Database 的方言判断、column_exists? / index_exists? / connection.columns 探测、if_not_exists / if_exists）对着回放状态静态求值。
