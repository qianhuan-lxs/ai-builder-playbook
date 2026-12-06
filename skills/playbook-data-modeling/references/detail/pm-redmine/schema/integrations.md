# Redmine 表结构：集成与扩展域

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

## oauth_applications

来源：`db/migrate/20250611092155_create_doorkeeper_tables.rb:3-11`（迁移 db/migrate/20250611092155_create_doorkeeper_tables.rb 的 create_table 块），7 列。建表后的结构演进（迁移）：`db/migrate/20250611092155_create_doorkeeper_tables.rb:13-13`（加唯一索引 `index_oauth_applications_on_uid` (uid)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → bigint` | 主键；自增；非空 | — |
| `name` | `string → varchar(255)` | 非空 | — |
| `uid` | `string → varchar(255)` | 非空 | `index_oauth_applications_on_uid`（唯一） |
| `secret` | `string → varchar(255)` | 非空 | — |
| `redirect_uri` | `text → text` | 非空 | — |
| `scopes` | `text → text` | 非空 | — |
| `confidential` | `boolean → tinyint(1)` | 非空；默认 `true` | — |

索引明细：

- `index_oauth_applications_on_uid`：唯一；列 `uid`。

## oauth_access_grants

来源：`db/migrate/20250611092155_create_doorkeeper_tables.rb:15-24`（迁移 db/migrate/20250611092155_create_doorkeeper_tables.rb 的 create_table 块），11 列。建表后的结构演进（迁移）：`db/migrate/20250611092155_create_doorkeeper_tables.rb:26-26,27-31,32-36`（加唯一索引 `index_oauth_access_grants_on_token` (token)、加外键 `application_id` → `oauth_applications.id`、加外键 `resource_owner_id` → `users.id`）、`db/migrate/20250611092227_enable_pkce.rb:5-5,6-6`（加列 `code_challenge`（varchar(255)）、加列 `code_challenge_method`（varchar(255)））。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → bigint` | 主键；自增；非空 | — |
| `resource_owner_id` | `integer → int` | 非空；外键 → `users.id` | — |
| `application_id` | `bigint → bigint` | 非空；外键 → `oauth_applications.id` | — |
| `token` | `string → varchar(255)` | 非空 | `index_oauth_access_grants_on_token`（唯一） |
| `expires_in` | `integer → int` | 非空 | — |
| `redirect_uri` | `text → text` | 非空 | — |
| `created_at` | `datetime → datetime` | 非空 | — |
| `revoked_at` | `datetime → datetime` | — | — |
| `scopes` | `text → text` | — | — |
| `code_challenge` | `string → varchar(255)` | — | — |
| `code_challenge_method` | `string → varchar(255)` | — | — |

索引明细：

- `index_oauth_access_grants_on_token`：唯一；列 `token`。

## oauth_access_tokens

来源：`db/migrate/20250611092155_create_doorkeeper_tables.rb:38-51`（迁移 db/migrate/20250611092155_create_doorkeeper_tables.rb 的 create_table 块），10 列。建表后的结构演进（迁移）：`db/migrate/20250611092155_create_doorkeeper_tables.rb:53-53,54-54,55-55,57-61,62-66`（加唯一索引 `index_oauth_access_tokens_on_token` (token)、加索引 `index_oauth_access_tokens_on_resource_owner_id` (resource_owner_id)、加唯一索引 `index_oauth_access_tokens_on_refresh_token` (refresh_token)、加外键 `application_id` → `oauth_applications.id`、加外键 `resource_owner_id` → `users.id`）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → bigint` | 主键；自增；非空 | — |
| `resource_owner_id` | `integer → int` | 外键 → `users.id` | `index_oauth_access_tokens_on_resource_owner_id` |
| `application_id` | `bigint → bigint` | 外键 → `oauth_applications.id` | — |
| `token` | `string → varchar(255)` | 非空 | `index_oauth_access_tokens_on_token`（唯一） |
| `refresh_token` | `string → varchar(255)` | — | `index_oauth_access_tokens_on_refresh_token`（唯一） |
| `expires_in` | `integer → int` | — | — |
| `revoked_at` | `datetime → datetime` | — | — |
| `created_at` | `datetime → datetime` | 非空 | — |
| `scopes` | `text → text` | — | — |
| `previous_refresh_token` | `string → varchar(255)` | 非空；默认 `''` | — |

索引明细：

- `index_oauth_access_tokens_on_token`：唯一；列 `token`。
- `index_oauth_access_tokens_on_refresh_token`：唯一；列 `refresh_token`。

## webhooks

来源：`db/migrate/20251007073256_create_webhooks.rb:3-10`（迁移 db/migrate/20251007073256_create_webhooks.rb 的 create_table 块），6 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → bigint` | 主键；自增；非空 | — |
| `url` | `string，limit 2000 → varchar(2000)` | 非空 | — |
| `secret` | `string → varchar(255)` | — | — |
| `events` | `text → text` | — | — |
| `user_id` | `integer → int` | 非空 | — |
| `active` | `boolean → tinyint(1)` | 非空；默认 `false` | — |

## projects_webhooks

来源：`db/migrate/20251007073256_create_webhooks.rb:12-15`（迁移 db/migrate/20251007073256_create_webhooks.rb 的 create_table 块），3 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `integer（Rails 隐含） → bigint` | 主键；自增；非空 | — |
| `project_id` | `integer → int` | 非空 | — |
| `webhook_id` | `integer → int` | 非空 | — |

## 来源

- [1] [oss] redmine/redmine（GPL-2.0-or-later）commit `59a66ef` 的 db/migrate/：332 个迁移按序重放还原最终结构（快照没有 db/schema.rb，表结构只能从迁移还原）。GPL 项目：本文件只照录列名、类型、约束、索引等事实，不整段复制迁移代码。每张表的「来源」行给出建表迁移的 create_table 块与行号。重放覆盖 Rails 迁移 DSL 的 create_table / add_column / change_column / change_column_default / rename_column / remove_column / add_index / remove_index / add_foreign_key / drop_table、t.column、t.references、t.timestamps、t.index；条件分支（Redmine::Database 的方言判断、column_exists? / index_exists? / connection.columns 探测、if_not_exists / if_exists）对着回放状态静态求值。
