# chatwoot 表结构：知识库

> 表由 Rails 迁移创建，`db/schema.rb` 是 ActiveRecord 的结构转储，本文件逐列照录各表 create_table 块里的列、索引、检查约束与文件尾部的数据库外键，由 `scripts/extract/support-chatwoot.mjs` 从源码提取，不做概括。 [1]

> 基线：chatwoot/chatwoot @ c9204f1（主体 MIT Expat；`enterprise/` 目录 Enterprise License）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 7 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：`db/schema.rb` 里 create_table 块的列，照源码顺序。块内不写 id 列——create_table 未写 `id:` 选项时 ActiveRecord 自动加 `id`（bigserial 主键自增），写 `id: :serial` 时为 serial（integer 自增），写 `id: false` 时没有 id 列（全库仅 `portals_members`）。
- **类型**：ActiveRecord 迁移类型名，照源码写法。对应 PostgreSQL 类型（Rails 8.0 postgresql_adapter 的 NATIVE_DATABASE_TYPES）：string→character varying（默认限长 255，`limit:` 非 255 才写进转储）、text→text、integer→integer、bigint→bigint、float→float（float8）、decimal→decimal(p,s)、datetime→timestamp、boolean→boolean、json/jsonb→json/jsonb、date→date、uuid→uuid、vector→vector（pgvector，`limit:` 是维数）。
- **类型修饰**：照录转储里的 `limit:`（varchar 限长或向量维数）、`precision:`/`scale:`（decimal）、`array:true`（PostgreSQL 数组列）、`precision:nil`（timestamp 不带精度声明）；「—」表示没有修饰。
- **约束与默认值**：`null: false` 记「非空」；`default:` 照录转储的字面量——`'…'` 是文本默认值，`{}`/`[…]` 是 jsonb（数组）默认值的 Ruby 写法，`CURRENT_TIMESTAMP`/`gen_random_uuid()` 这类来自 lambda 写法的默认值是数据库函数；外键来自文件尾的 add_foreign_key（未声明的引用不标，on_delete 行为写在括号里）；检查约束来自 t.check_constraint。
- **索引**：名字照录 t.index 的 `name:`。单列索引标在列上并带（唯一）/（带条件）标记；复合、带条件、表达式（t.index 第一个参数是表达式字符串而非列数组）、非 btree 索引同时在「索引明细」展开列顺序、条件与访问方法。

## portals

来源：`db/schema.rb:1641-1659`（create_table 块），15 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `integer` | — | 非空 | — |
| `name` | `string` | — | 非空 | — |
| `slug` | `string` | — | 非空；唯一 | `index_portals_on_slug`（唯一） |
| `custom_domain` | `string` | — | 唯一 | `index_portals_on_custom_domain`（唯一） |
| `color` | `string` | — | — | — |
| `homepage_link` | `string` | — | — | — |
| `page_title` | `string` | — | — | — |
| `header_text` | `text` | — | — | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `config` | `jsonb` | — | 默认 `{"allowed_locales" => ["en"]}` | — |
| `archived` | `boolean` | — | 默认 `false` | — |
| `channel_web_widget_id` | `bigint` | — | — | `index_portals_on_channel_web_widget_id` |
| `ssl_settings` | `jsonb` | — | 非空；默认 `{}` | — |

## portals_members

来源：`db/schema.rb:1661-1667`（create_table 块），2 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `portal_id` | `bigint` | — | 非空 | `index_portals_members_on_portal_id_and_user_id`（唯一，复合） `index_portals_members_on_portal_id` |
| `user_id` | `bigint` | — | 非空 | `index_portals_members_on_portal_id_and_user_id`（唯一，复合） `index_portals_members_on_user_id` |

索引明细：

- `index_portals_members_on_portal_id_and_user_id`：唯一；列：`portal_id`、`user_id`（照声明顺序）。

## categories

来源：`db/schema.rb:608-627`（create_table 块），14 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `integer` | — | 非空 | `index_categories_on_locale_and_account_id`（复合） |
| `portal_id` | `integer` | — | 非空 | `index_categories_on_slug_and_locale_and_portal_id`（唯一，复合） |
| `name` | `string` | — | — | — |
| `description` | `text` | — | — | — |
| `position` | `integer` | — | — | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `locale` | `string` | — | 默认 `'en'` | `index_categories_on_locale_and_account_id`（复合） `index_categories_on_locale` `index_categories_on_slug_and_locale_and_portal_id`（唯一，复合） |
| `slug` | `string` | — | 非空 | `index_categories_on_slug_and_locale_and_portal_id`（唯一，复合） |
| `parent_category_id` | `bigint` | — | — | `index_categories_on_parent_category_id` |
| `associated_category_id` | `bigint` | — | — | `index_categories_on_associated_category_id` |
| `icon` | `string` | — | 默认 `''` | — |
| `icon_color` | `string` | — | 默认 `''` | — |

索引明细：

- `index_categories_on_locale_and_account_id`：列：`locale`、`account_id`（照声明顺序）。
- `index_categories_on_slug_and_locale_and_portal_id`：唯一；列：`slug`、`locale`、`portal_id`（照声明顺序）。

## folders

来源：`db/schema.rb:1381-1387`（create_table 块），6 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `integer` | — | 非空 | — |
| `category_id` | `integer` | — | 非空 | — |
| `name` | `string` | — | — | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

## articles

来源：`db/schema.rb:206-234`（create_table 块），20 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `integer` | — | 非空 | `index_articles_on_account_id` |
| `portal_id` | `integer` | — | 非空 | `index_articles_on_portal_id` |
| `category_id` | `integer` | — | — | `index_articles_on_category_id` |
| `folder_id` | `integer` | — | — | — |
| `title` | `string` | — | — | — |
| `description` | `text` | — | — | — |
| `content` | `text` | — | — | — |
| `status` | `integer` | — | — | `index_articles_on_status` |
| `views` | `integer` | — | — | `index_articles_on_views` |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `author_id` | `bigint` | — | — | `index_articles_on_author_id` |
| `associated_article_id` | `bigint` | — | — | `index_articles_on_associated_article_id` |
| `meta` | `jsonb` | — | 默认 `{}` | — |
| `slug` | `string` | — | 非空；唯一 | `index_articles_on_slug`（唯一） |
| `position` | `integer` | — | — | — |
| `locale` | `string` | — | 非空；默认 `'en'` | — |
| `draft_title` | `string` | — | — | — |
| `draft_content` | `text` | — | — | — |

## article_embeddings

来源：`db/schema.rb:197-204`（create_table 块），6 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `article_id` | `bigint` | — | 非空 | — |
| `term` | `text` | — | 非空 | — |
| `embedding` | `vector` | `limit:1536` | — | `index_article_embeddings_on_embedding` |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

索引明细：

- `index_article_embeddings_on_embedding`：using :ivfflat。

## related_categories

来源：`db/schema.rb:1669-1676`（create_table 块），5 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `category_id` | `bigint` | — | — | `index_related_categories_on_category_id_and_related_category_id`（唯一，复合） `index_related_categories_on_related_category_id_and_category_id`（唯一，复合） |
| `related_category_id` | `bigint` | — | — | `index_related_categories_on_category_id_and_related_category_id`（唯一，复合） `index_related_categories_on_related_category_id_and_category_id`（唯一，复合） |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

索引明细：

- `index_related_categories_on_category_id_and_related_category_id`：唯一；列：`category_id`、`related_category_id`（照声明顺序）。
- `index_related_categories_on_related_category_id_and_category_id`：唯一；列：`related_category_id`、`category_id`（照声明顺序）。

## 来源

- [1] [oss] chatwoot/chatwoot @ commit `c9204f1`（主体 MIT Expat；`enterprise/` 目录为专有 Enterprise License）的 `db/schema.rb`：各表的「来源」行给出 create_table 块的行号范围；数据库外键集中在文件尾部 add_foreign_key，行号写在各表的备注里。id 列等隐含定义的规则出自 Rails 8.0 的 postgresql_adapter（NATIVE_DATABASE_TYPES）与 create_table 的默认主键行为。
