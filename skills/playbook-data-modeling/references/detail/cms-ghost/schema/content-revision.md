# Ghost 表结构：内容与修订

> Ghost 的表结构有唯一权威声明：schema.ts 逐列声明每张表的类型、可空、默认、唯一、索引与外键，knex-migrator 建库时按它生成全部 DDL，之后的版本迁移也先改它再写迁移，本文件照录这份声明的最终状态，由 `scripts/extract/cms-ghost.mjs` 从源码提取，不做概括。 [1]

> 基线：TryGhost/Ghost @ 9502144（MIT；GitHub tarball 快照）。本文 `路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 12 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：schema.ts 里该表的声明列，列名即数据库里的列名，顺序照声明（含 `...sortableBy()` 展开出的 `sort_order`）。
- **类型**：`声明 → MySQL 类型`。string 的 maxlength 缺省 191（commands.addTableColumn）；text 的 fieldtype long/medium 对应 longtext/mediumtext；boolean 在 MySQL 是 tinyint(1)；integer/bigInteger 对应 int/bigint（unsigned 照声明）；dateTime 对应 datetime；binary(N) 对应 varbinary(N)。Ghost 跑在 MySQL 与 SQLite 上，这里以默认支持的 MySQL 方言为准。
- **可空与默认**：声明里 nullable: true 才可空，否则 NOT NULL；defaultTo 照录。validations（isIn/isLength 等）是应用层校验，不生成数据库约束，不列。
- **主键与外键**：主键是 24 位字符串 id（声明 primary: true），全库没有自增列；复合主键与复合外键在 @@PRIMARY_KEY@@ / @@FOREIGN_KEYS@@ 声明；删除行为 cascadeDelete/restrictDelete/setNullDelete 对应 CASCADE/RESTRICT/SET NULL，未声明时是数据库默认 NO ACTION。
- **索引**：列级 index/unique 与 @@INDEXES@@ / @@UNIQUE_CONSTRAINTS@@ 声明的索引，名字按 knex 规则派生 `表_列_index` / `表_列_unique`（lib/default-index-name.ts 照 knex 移植），可显式命名；对象形式的 length 是 MySQL 前缀索引。
- **检查约束**：string 列的 pattern 在 MySQL 上生成 `列 REGEXP '模式'` 的检查约束，名 `表_列_check`；slugPattern(分隔符) 按 lib/slug.ts 的实现展开。
- **结构演进**：表后的「建表后的结构演进」列出 versions/ 目录里改过这张表的迁移（`路径:行号` 可审计）；schema.ts 已是全部迁移的最终结果，行号只是历史线索。

## posts

来源：`ghost/core/server/data/schema/schema.ts:134-208`（schema.ts 表声明），29 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.0/2022-04-28-03-26-remove-author-id-column-from-posts-table.ts:4-4`（删列 author_id）、`ghost/core/server/data/migrations/versions/5.15/2022-09-12-16-10-add-posts-lexical-column.ts:3-8`（加列 lexical）、`ghost/core/server/data/migrations/versions/5.54/2023-07-07-11-57-add-show-title-and-feature-image-column-to-posts.ts:3-7`（加列 show_title_and_feature_image）、`ghost/core/server/data/migrations/versions/5.85/2024-06-10-14-53-31-add-posts-updated-at-index.ts:4-4`（加索引 (updated_at)）、`ghost/core/server/data/migrations/versions/5.87/2024-06-25-12-08-45-add-posts-type-status-updated-at-index.ts:4-4`（加索引 (type, status, updated_at)）、`ghost/core/server/data/migrations/versions/5.114/2025-03-19-03-13-04-add-index-to-posts-uuid.ts:5-5`（加索引 (uuid)）、`ghost/core/server/data/migrations/versions/6.64/2026-09-08-11-01-12-add-posts-auto-excerpt-and-reading-time-columns.ts:7-11,12-16`（AddColumn）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `uuid` | `string(36) → varchar(36)` | 非空 | `posts_uuid_index` |
| `title` | `string(2000) → varchar(2000)` | 非空 | — |
| `slug` | `string(191) → varchar(191)` | 非空 | — |
| `mobiledoc` | `text（fieldtype long） → longtext` | — | — |
| `lexical` | `text（fieldtype long） → longtext` | — | — |
| `html` | `text（fieldtype long） → longtext` | — | — |
| `comment_id` | `string(50) → varchar(50)` | — | — |
| `plaintext` | `text（fieldtype long） → longtext` | — | — |
| `feature_image` | `string(2000) → varchar(2000)` | — | — |
| `featured` | `boolean → tinyint(1)` | 非空；默认 `false` | — |
| `type` | `string(50) → varchar(50)` | 非空；默认 `'post'` | — |
| `status` | `string(50) → varchar(50)` | 非空；默认 `'draft'` | — |
| `locale` | `string(6) → varchar(6)` | — | — |
| `visibility` | `string(50) → varchar(50)` | 非空；默认 `'public'` | — |
| `email_recipient_filter` | `text → text` | 非空 | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | `posts_updated_at_index` |
| `published_at` | `dateTime → datetime` | — | `posts_published_at_index` |
| `published_by` | `string(24) → varchar(24)` | — | — |
| `custom_excerpt` | `string(2000) → varchar(2000)` | — | — |
| `auto_excerpt` | `string(500) → varchar(500)` | — | — |
| `reading_time` | `integer unsigned → int unsigned` | — | — |
| `codeinjection_head` | `text → text` | — | — |
| `codeinjection_foot` | `text → text` | — | — |
| `custom_template` | `string(100) → varchar(100)` | — | — |
| `canonical_url` | `text → text` | — | — |
| `newsletter_id` | `string(24) → varchar(24)` | 外键 → `newsletters.id`（删除时 NO ACTION） | — |
| `show_title_and_feature_image` | `boolean → tinyint(1)` | 非空；默认 `true` | — |

索引明细：

- `posts_type_status_updated_at_index`：复合；列 `type`、`status`、`updated_at`。
- `posts_slug_type_unique`：唯一；复合；列 `slug`、`type`。

## posts_meta

来源：`ghost/core/server/data/schema/schema.ts:209-246`（schema.ts 表声明），15 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.0/2025-06-30-14-00-00-update-feature-image-alt-length.ts:15-17`（结构调整）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `post_id` | `string(24) → varchar(24)` | 非空；唯一；外键 → `posts.id`（删除时 NO ACTION） | `posts_meta_post_id_unique`（唯一） |
| `og_image` | `string(2000) → varchar(2000)` | — | — |
| `og_title` | `string(300) → varchar(300)` | — | — |
| `og_description` | `string(500) → varchar(500)` | — | — |
| `twitter_image` | `string(2000) → varchar(2000)` | — | — |
| `twitter_title` | `string(300) → varchar(300)` | — | — |
| `twitter_description` | `string(500) → varchar(500)` | — | — |
| `meta_title` | `string(2000) → varchar(2000)` | — | — |
| `meta_description` | `string(2000) → varchar(2000)` | — | — |
| `email_subject` | `string(300) → varchar(300)` | — | — |
| `frontmatter` | `text → text` | — | — |
| `feature_image_alt` | `string(2000) → varchar(2000)` | — | — |
| `feature_image_caption` | `text → text` | — | — |
| `email_only` | `boolean → tinyint(1)` | 非空；默认 `false` | — |

## posts_authors

来源：`ghost/core/server/data/schema/schema.ts:369-374`（schema.ts 表声明），4 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `post_id` | `string(24) → varchar(24)` | 非空；外键 → `posts.id`（删除时 NO ACTION） | — |
| `author_id` | `string(24) → varchar(24)` | 非空；外键 → `users.id`（删除时 NO ACTION） | — |
| `sort_order` | `integer unsigned → int unsigned` | 非空；默认 `0` | — |

## posts_tags

来源：`ghost/core/server/data/schema/schema.ts:495-501`（schema.ts 表声明），4 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.87/2024-06-25-12-08-20-add-posts-tags-post-tag-index.ts:7-7`（加索引 (post_id, tag_id)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `post_id` | `string(24) → varchar(24)` | 非空；外键 → `posts.id`（删除时 NO ACTION） | — |
| `tag_id` | `string(24) → varchar(24)` | 非空；外键 → `tags.id`（删除时 NO ACTION） | — |
| `sort_order` | `integer unsigned → int unsigned` | 非空；默认 `0` | — |

索引明细：

- `posts_tags_post_id_tag_id_index`：复合；列 `post_id`、`tag_id`。

## tags

来源：`ghost/core/server/data/schema/schema.ts:446-494`（schema.ts 表声明），21 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `name` | `string(191) → varchar(191)` | 非空 | — |
| `slug` | `string(191) → varchar(191)` | 非空；唯一 | `tags_slug_unique`（唯一） |
| `description` | `text → text` | — | — |
| `feature_image` | `string(2000) → varchar(2000)` | — | — |
| `parent_id` | `string(191) → varchar(191)` | — | — |
| `visibility` | `string(50) → varchar(50)` | 非空；默认 `'public'` | — |
| `og_image` | `string(2000) → varchar(2000)` | — | — |
| `og_title` | `string(300) → varchar(300)` | — | — |
| `og_description` | `string(500) → varchar(500)` | — | — |
| `twitter_image` | `string(2000) → varchar(2000)` | — | — |
| `twitter_title` | `string(300) → varchar(300)` | — | — |
| `twitter_description` | `string(500) → varchar(500)` | — | — |
| `meta_title` | `string(2000) → varchar(2000)` | — | — |
| `meta_description` | `string(2000) → varchar(2000)` | — | — |
| `codeinjection_head` | `text → text` | — | — |
| `codeinjection_foot` | `text → text` | — | — |
| `canonical_url` | `string(2000) → varchar(2000)` | — | — |
| `accent_color` | `string(50) → varchar(50)` | — | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

## collections

来源：`ghost/core/server/data/schema/schema.ts:2342-2352`（schema.ts 表声明），9 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.53/2023-06-20-10-18-add-collections-table.ts:5-15`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `title` | `string(191) → varchar(191)` | 非空 | — |
| `slug` | `string(191) → varchar(191)` | 非空；唯一 | `collections_slug_unique`（唯一） |
| `description` | `string(2000) → varchar(2000)` | — | — |
| `type` | `string(50) → varchar(50)` | 非空 | — |
| `filter` | `text → text` | — | — |
| `feature_image` | `string(2000) → varchar(2000)` | — | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

## collections_posts

来源：`ghost/core/server/data/schema/schema.ts:2353-2370`（schema.ts 表声明），4 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.53/2023-06-20-10-19-add-collections-posts-table.ts:5-22`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `collection_id` | `string(24) → varchar(24)` | 非空；外键 → `collections.id`（删除时 CASCADE） | — |
| `post_id` | `string(24) → varchar(24)` | 非空；外键 → `posts.id`（删除时 CASCADE） | — |
| `sort_order` | `integer unsigned → int unsigned` | 非空；默认 `0` | — |

## snippets

来源：`ghost/core/server/data/schema/schema.ts:2098-2105`（schema.ts 表声明），6 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.44/2023-04-14-04-17-add-snippets-lexical-column.ts:3-8`（加列 lexical）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `name` | `string(191) → varchar(191)` | 非空；唯一 | `snippets_name_unique`（唯一） |
| `mobiledoc` | `text（fieldtype long） → longtext` | 非空 | — |
| `lexical` | `text（fieldtype long） → longtext` | — | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

## redirects

来源：`ghost/core/server/data/schema/schema.ts:2634-2657`（schema.ts 表声明），8 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.17/2022-09-27-13-55-add-redirects-table.ts:3-17`（建表）、`ghost/core/server/data/migrations/versions/5.102/2024-12-02-17-32-40-alter-length-redirects-from.ts:9-11`（结构调整）、`ghost/core/server/data/migrations/versions/5.102/2024-12-02-17-48-40-add-index-redirects-from.ts:24-24`（加索引 (from)）、`ghost/core/server/data/migrations/versions/6.54/2026-07-23-10-24-18-add-automation-action-revision-to-redirects.ts:3-14`（加列 automation_action_revision_id）、`ghost/core/server/data/migrations/versions/6.55/2026-07-27-11-25-44-add-to-hash-to-redirects.ts:25-25,35-35`（加唯一约束、删索引 (automation_action_revision_id)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `from` | `string(191) → varchar(191)` | 非空 | `redirects_from_index` |
| `to` | `string(2000) → varchar(2000)` | 非空 | — |
| `post_id` | `string(24) → varchar(24)` | 外键 → `posts.id`（删除时 SET NULL） | — |
| `automation_action_revision_id` | `string(24) → varchar(24)` | 外键 → `automation_action_revisions.id`（删除时 SET NULL） | — |
| `to_hash` | `binary(32) → varbinary(32)` | — | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

索引明细：

- `redirects_automation_action_revision_id_to_hash_unique`：唯一；复合；列 `automation_action_revision_id`、`to_hash`。

## mobiledoc_revisions

来源：`ghost/core/server/data/schema/schema.ts:885-891`（schema.ts 表声明），5 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `post_id` | `string(24) → varchar(24)` | 非空 | `mobiledoc_revisions_post_id_index` |
| `mobiledoc` | `text（fieldtype long） → longtext` | — | — |
| `created_at_ts` | `bigInteger → bigint` | 非空 | — |
| `created_at` | `dateTime → datetime` | 非空 | — |

## post_revisions

来源：`ghost/core/server/data/schema/schema.ts:892-933`（schema.ts 表声明），13 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.15/2022-09-16-08-22-add-post-revisions-table.ts:3-9`（建表）、`ghost/core/server/data/migrations/versions/5.45/2023-04-17-11-05-add-post-revision-author.ts:4-11,12-21`（加列 author_id、加列 title）、`ghost/core/server/data/migrations/versions/5.45/2023-04-21-08-54-add-post-revision-status.ts:6-11,12-16`（加列 post_status、加列 reason）、`ghost/core/server/data/migrations/versions/5.45/2023-04-21-10-30-add-feature-image-to-revisions.ts:3-7`（加列 feature_image）、`ghost/core/server/data/migrations/versions/5.45/2023-04-21-13-01-add-feature-image-meta-to-post-revisions.ts:4-8,9-13`（加列 feature_image_caption、加列 feature_image_alt）、`ghost/core/server/data/migrations/versions/5.84/2024-06-04-11-10-37-add-custom-excerpt-to-post-revisions.ts:3-7`（加列 custom_excerpt）、`ghost/core/server/data/migrations/versions/6.0/2025-06-30-14-00-00-update-feature-image-alt-length.ts:22-24`（结构调整）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `post_id` | `string(24) → varchar(24)` | 非空 | `post_revisions_post_id_index` |
| `lexical` | `text（fieldtype long） → longtext` | — | — |
| `created_at_ts` | `bigInteger → bigint` | 非空 | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `author_id` | `string(24) → varchar(24)` | 外键 → `users.id`（删除时 NO ACTION，约束名 `post_revs_author_id_foreign`） | — |
| `title` | `string(2000) → varchar(2000)` | — | — |
| `post_status` | `string(50) → varchar(50)` | — | — |
| `reason` | `string(50) → varchar(50)` | — | — |
| `feature_image` | `string(2000) → varchar(2000)` | — | — |
| `feature_image_alt` | `string(2000) → varchar(2000)` | — | — |
| `feature_image_caption` | `text → text` | — | — |
| `custom_excerpt` | `string(2000) → varchar(2000)` | — | — |

## custom_theme_settings

来源：`ghost/core/server/data/schema/schema.ts:2106-2119`（schema.ts 表声明），5 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `theme` | `string(191) → varchar(191)` | 非空 | — |
| `key` | `string(191) → varchar(191)` | 非空 | — |
| `type` | `string(50) → varchar(50)` | 非空 | — |
| `value` | `text → text` | — | — |

## 来源

- [1] [oss] TryGhost/Ghost（MIT）commit `9502144` 的 ghost/core/server/data/schema/schema.ts：每张表的「来源」行给出它在 schema.ts 里的声明块与行号。建库时 knex-migrator init（ghost/core/server/data/migrations/init/1-create-tables.ts）按这份声明创建全部表；版本迁移（ghost/core/server/data/migrations/versions/）加删改列时同样以它为准——迁移 helper 把 schema.ts 里的列定义直接交给 commands.addColumn。声明到 DDL 的规则出自 commands.ts 的 createTable/addTableColumn 与 lib/default-index-name.ts、lib/foreign-keys.ts、lib/column-patterns.ts；类型到 MySQL 的映射出自 knex 的 MySQL 方言。
