# Ghost 表结构：会员与增长

> Ghost 的表结构有唯一权威声明：schema.ts 逐列声明每张表的类型、可空、默认、唯一、索引与外键，knex-migrator 建库时按它生成全部 DDL，之后的版本迁移也先改它再写迁移，本文件照录这份声明的最终状态，由 `scripts/extract/cms-ghost.mjs` 从源码提取，不做概括。 [1]

> 基线：TryGhost/Ghost @ 9502144（MIT；GitHub tarball 快照）。本文 `路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 19 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：schema.ts 里该表的声明列，列名即数据库里的列名，顺序照声明（含 `...sortableBy()` 展开出的 `sort_order`）。
- **类型**：`声明 → MySQL 类型`。string 的 maxlength 缺省 191（commands.addTableColumn）；text 的 fieldtype long/medium 对应 longtext/mediumtext；boolean 在 MySQL 是 tinyint(1)；integer/bigInteger 对应 int/bigint（unsigned 照声明）；dateTime 对应 datetime；binary(N) 对应 varbinary(N)。Ghost 跑在 MySQL 与 SQLite 上，这里以默认支持的 MySQL 方言为准。
- **可空与默认**：声明里 nullable: true 才可空，否则 NOT NULL；defaultTo 照录。validations（isIn/isLength 等）是应用层校验，不生成数据库约束，不列。
- **主键与外键**：主键是 24 位字符串 id（声明 primary: true），全库没有自增列；复合主键与复合外键在 @@PRIMARY_KEY@@ / @@FOREIGN_KEYS@@ 声明；删除行为 cascadeDelete/restrictDelete/setNullDelete 对应 CASCADE/RESTRICT/SET NULL，未声明时是数据库默认 NO ACTION。
- **索引**：列级 index/unique 与 @@INDEXES@@ / @@UNIQUE_CONSTRAINTS@@ 声明的索引，名字按 knex 规则派生 `表_列_index` / `表_列_unique`（lib/default-index-name.ts 照 knex 移植），可显式命名；对象形式的 length 是 MySQL 前缀索引。
- **检查约束**：string 列的 pattern 在 MySQL 上生成 `列 REGEXP '模式'` 的检查约束，名 `表_列_check`；slugPattern(分隔符) 按 lib/slug.ts 的实现展开。
- **结构演进**：表后的「建表后的结构演进」列出 versions/ 目录里改过这张表的迁移（`路径:行号` 可审计）；schema.ts 已是全部迁移的最终结果，行号只是历史线索。

## members

来源：`ghost/core/server/data/schema/schema.ts:934-981`（schema.ts 表声明），20 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.0/2022-05-09-10-00-drop-members-subscribed-column.ts:9-9`（删列 subscribed）、`ghost/core/server/data/migrations/versions/5.3/2022-07-05-10-00-add-comment-related-fields-to-members.ts:4-7,9-14,16-20`（加列 last_commented_at、加列 bio、加列 enable_comment_notifications）、`ghost/core/server/data/migrations/versions/5.14/2022-09-02-12-55-rename-members-bio-to-expertise.ts:22-22`（改列 bio → expertise（原生 ALTER TABLE））、`ghost/core/server/data/migrations/versions/5.56/2023-07-14-10-11-12-add-email-disabled-field-to-members.ts:3-7`（加列 email_disabled）、`ghost/core/server/data/migrations/versions/5.74/2023-11-14-11-15-00-add-transient-id-column-nullable.ts:4-9`（加列 transient_id）、`ghost/core/server/data/migrations/versions/5.74/2023-11-14-11-17-00-drop-nullable-transient-id-column.ts:4-6`（改非空 transient_id）、`ghost/core/server/data/migrations/versions/5.126/2025-06-12-14-18-27-add-email-disabled-index.ts:3-3`（加索引 (email_disabled)）、`ghost/core/server/data/migrations/versions/6.0/2025-06-23-10-03-26-members-nullable-uuid.ts:5-5`（改非空 uuid）、`ghost/core/server/data/migrations/versions/6.15/2026-01-26-12-00-00-add-commenting-column-to-members.ts:3-7`（加列 commenting）、`ghost/core/server/data/migrations/versions/6.37/2026-05-04-07-51-14-add-members-created-at-id-index.ts:33-37`（加索引（原生 ALTER TABLE））、`ghost/core/server/data/migrations/versions/6.46/2026-06-17-16-09-07-add-enable-updates-and-announcements-to-members.ts:3-6`（加列 enable_updates_and_announcements）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `uuid` | `string(36) → varchar(36)` | 非空；唯一 | `members_uuid_unique`（唯一） |
| `transient_id` | `string(191) → varchar(191)` | 非空；唯一 | `members_transient_id_unique`（唯一） |
| `email` | `string(191) → varchar(191)` | 非空；唯一 | `members_email_unique`（唯一） |
| `status` | `string(50) → varchar(50)` | 非空；默认 `'free'` | — |
| `name` | `string(191) → varchar(191)` | — | — |
| `expertise` | `string(191) → varchar(191)` | — | — |
| `note` | `string(2000) → varchar(2000)` | — | — |
| `geolocation` | `string(2000) → varchar(2000)` | — | — |
| `enable_comment_notifications` | `boolean → tinyint(1)` | 非空；默认 `true` | — |
| `enable_updates_and_announcements` | `boolean → tinyint(1)` | — | — |
| `email_count` | `integer unsigned → int unsigned` | 非空；默认 `0` | — |
| `email_opened_count` | `integer unsigned → int unsigned` | 非空；默认 `0` | — |
| `email_open_rate` | `integer unsigned → int unsigned` | — | `members_email_open_rate_index` |
| `email_disabled` | `boolean → tinyint(1)` | 非空；默认 `false` | `members_email_disabled_index` |
| `last_seen_at` | `dateTime → datetime` | — | — |
| `last_commented_at` | `dateTime → datetime` | — | — |
| `commenting` | `text → text` | — | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

索引明细：

- `members_email_disabled_index`：列 `email_disabled`。
- `members_created_at_id_index`：复合；列 `created_at`、`id`。
- `members_status_email_disabled_index`：复合；列 `status`、`email_disabled`。

## labels

来源：`ghost/core/server/data/schema/schema.ts:1373-1379`（schema.ts 表声明），5 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `name` | `string(191) → varchar(191)` | 非空；唯一 | `labels_name_unique`（唯一） |
| `slug` | `string(191) → varchar(191)` | 非空；唯一 | `labels_slug_unique`（唯一） |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

## members_labels

来源：`ghost/core/server/data/schema/schema.ts:1380-1397`（schema.ts 表声明），4 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `member_id` | `string(24) → varchar(24)` | 非空；外键 → `members.id`（删除时 CASCADE） | — |
| `label_id` | `string(24) → varchar(24)` | 非空；外键 → `labels.id`（删除时 CASCADE） | — |
| `sort_order` | `integer unsigned → int unsigned` | 非空；默认 `0` | — |

## segments

来源：`ghost/core/server/data/schema/schema.ts:1399-1421`（schema.ts 表声明），7 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.79/2026-11-23-14-39-51-add-segments-table.ts:3-10`（建表）、`ghost/core/server/data/migrations/versions/6.80/2026-11-26-01-02-13-add-slug-to-segments.ts:10-20`（加列 slug）、`ghost/core/server/data/migrations/versions/6.80/2026-11-26-01-02-20-make-segment-slugs-required.ts:5-5`（改非空 slug）、`ghost/core/server/data/migrations/versions/6.80/2026-11-26-02-39-38-add-unique-index-to-segment-slugs.ts:17-17`（加唯一约束 (slug)）、`ghost/core/server/data/migrations/versions/6.80/2026-11-26-23-18-56-make-segment-updated-at-required.ts:5-5`（改非空 updated_at）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `name` | `string(191) → varchar(191)` | 非空；唯一 | `segments_name_unique`（唯一） |
| `slug` | `string(191) → varchar(191)` | 非空；唯一；检查 `slug REGEXP '^[a-z0-9]+(-[a-z0-9]+)*$'`（仅 MySQL 持有） | `segments_slug_unique`（唯一） |
| `filter` | `text → text` | 非空 | — |
| `sort_order` | `integer unsigned → int unsigned` | 非空；默认 `0` | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | 非空 | — |

## posts_segments

来源：`ghost/core/server/data/schema/schema.ts:1422-1437`（schema.ts 表声明），2 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.81/2026-12-02-16-25-09-add-posts-segments-table.ts:3-18`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `post_id` | `string(24) → varchar(24)` | 非空；外键 → `posts.id`（删除时 CASCADE） | — |
| `segment_slug` | `string(191) → varchar(191)` | 非空；外键 → `segments.slug`（删除时 NO ACTION） | — |

索引明细：

- 主键（复合）：列 `post_id`、`segment_slug`。

## members_metafields

来源：`ghost/core/server/data/schema/schema.ts:1438-1496`（schema.ts 表声明），11 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.64/2026-09-03-15-40-25-add-member-access-to-members-metafields.ts:6-12`（加列 member_access）、`ghost/core/server/data/migrations/versions/6.74/2026-10-29-13-22-00-add-settings-to-members-metafields.ts:5-10`（加列 settings）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `namespace` | `string(191) → varchar(191)` | 非空；检查 `namespace REGEXP '^[a-z0-9_]+$'`（仅 MySQL 持有） | — |
| `key` | `string(191) → varchar(191)` | 非空；检查 `key REGEXP '^[a-z0-9_]+$'`（仅 MySQL 持有） | — |
| `name` | `string(191) → varchar(191)` | 非空 | — |
| `type` | `string(50) → varchar(50)` | 非空 | — |
| `settings` | `text（fieldtype medium） → mediumtext` | — | — |
| `status` | `string(50) → varchar(50)` | 非空；默认 `'active'` | — |
| `member_access` | `string(50) → varchar(50)` | 非空；默认 `'none'` | — |
| `sort_order` | `integer unsigned → int unsigned` | 非空；默认 `0` | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

索引明细：

- `members_metafields_namespace_key_unique`：唯一；复合；列 `namespace`、`key`。
- `members_metafields_namespace_name_unique`：唯一；复合；列 `namespace`、`name`。

## members_metafield_bindings

来源：`ghost/core/server/data/schema/schema.ts:1506-1531`（schema.ts 表声明），6 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.70/2026-10-08-14-03-25-make-metafield-bindings-site-wide.ts:67-67`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `port` | `string(191) → varchar(191)` | 非空；唯一 | `members_metafield_bindings_port_unique`（唯一） |
| `metafield_namespace` | `string(191) → varchar(191)` | 非空 | — |
| `metafield_key` | `string(191) → varchar(191)` | 非空 | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

索引明细：

- `members_metafield_bindings_metafield_index`：复合；列 `metafield_namespace`、`metafield_key`。

关联字段（不建列）：

- 外键 `metafield_namespace`、`metafield_key` → `members_metafields.namespace, key`（删除时 CASCADE，约束名 `members_metafield_bindings_metafield_foreign`）

## members_metafield_values

来源：`ghost/core/server/data/schema/schema.ts:1532-1588`（schema.ts 表声明），9 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `metafield_namespace` | `string(191) → varchar(191)` | 非空 | — |
| `metafield_key` | `string(191) → varchar(191)` | 非空 | — |
| `member_id` | `string(24) → varchar(24)` | 非空；外键 → `members.id`（删除时 CASCADE） | `members_metafield_values_member_id_index` |
| `path` | `string(191) → varchar(191)` | 非空；默认 `''` | — |
| `value_text` | `text → text` | 非空 | — |
| `written_by_type` | `string(50) → varchar(50)` | 非空 | — |
| `written_by_id` | `string(24) → varchar(24)` | — | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

索引明细：

- 主键（复合）：列 `metafield_namespace`、`metafield_key`、`path`、`member_id`。
- `members_metafield_values_member_id_index`：列 `member_id`。

关联字段（不建列）：

- 外键 `metafield_namespace`、`metafield_key` → `members_metafields.namespace, key`（删除时 CASCADE，约束名 `members_metafield_values_metafield_foreign`）

## suppressions

来源：`ghost/core/server/data/schema/schema.ts:2276-2295`（schema.ts 表声明），5 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.25/2022-11-24-10-36-add-suppressions-table.ts:3-9`（建表）、`ghost/core/server/data/migrations/versions/5.27/2023-01-04-04-12-drop-suppressions-table.ts:3-9`（建表）、`ghost/core/server/data/migrations/versions/5.27/2023-01-04-04-13-add-suppressions-table.ts:3-9`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `email` | `string(191) → varchar(191)` | 非空；唯一 | `suppressions_email_unique`（唯一） |
| `email_id` | `string(24) → varchar(24)` | 外键 → `emails.id`（删除时 NO ACTION） | — |
| `reason` | `string(50) → varchar(50)` | 非空 | — |
| `created_at` | `dateTime → datetime` | 非空 | — |

## mentions

来源：`ghost/core/server/data/schema/schema.ts:2316-2333`（schema.ts 表声明），16 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.31/2023-01-19-07-46-add-mentions-table.ts:3-17`（建表）、`ghost/core/server/data/migrations/versions/5.34/2023-02-08-22-32-add-mentions-delete-column.ts:3-7`（加列 deleted）、`ghost/core/server/data/migrations/versions/5.35/2023-02-13-06-24-add-mentions-verified-column.ts:3-7`（加列 verified）、`ghost/core/server/data/migrations/versions/6.45/2026-06-08-11-23-46-add-revalidation-failure-count-to-mentions.ts:3-8`（加列 revalidation_failure_count）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `source` | `string(2000) → varchar(2000)` | 非空 | — |
| `source_title` | `string(2000) → varchar(2000)` | — | — |
| `source_site_title` | `string(2000) → varchar(2000)` | — | — |
| `source_excerpt` | `string(2000) → varchar(2000)` | — | — |
| `source_author` | `string(2000) → varchar(2000)` | — | — |
| `source_featured_image` | `string(2000) → varchar(2000)` | — | — |
| `source_favicon` | `string(2000) → varchar(2000)` | — | — |
| `target` | `string(2000) → varchar(2000)` | 非空 | — |
| `resource_id` | `string(24) → varchar(24)` | — | — |
| `resource_type` | `string(50) → varchar(50)` | — | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `payload` | `text → text` | — | — |
| `deleted` | `boolean → tinyint(1)` | 非空；默认 `false` | — |
| `verified` | `boolean → tinyint(1)` | 非空；默认 `false` | — |
| `revalidation_failure_count` | `integer unsigned → int unsigned` | 非空；默认 `0` | — |

## milestones

来源：`ghost/core/server/data/schema/schema.ts:2334-2341`（schema.ts 表声明），6 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.36/2023-02-20-12-22-add-milestones-table.ts:3-10`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `type` | `string(24) → varchar(24)` | 非空 | — |
| `value` | `integer → int` | 非空 | — |
| `currency` | `string(24) → varchar(24)` | — | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `email_sent_at` | `dateTime → datetime` | — | — |

## recommendations

来源：`ghost/core/server/data/schema/schema.ts:2371-2382`（schema.ts 表声明），10 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.61/2023-08-29-11-39-10-add-recommendations-table.ts:3-18`（建表）、`ghost/core/server/data/migrations/versions/5.69/2023-10-06-15-06-00-rename-recommendations-reason-to-description.ts:3-3`（改名 reason → description）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `url` | `string(2000) → varchar(2000)` | 非空 | — |
| `title` | `string(2000) → varchar(2000)` | 非空 | — |
| `excerpt` | `string(2000) → varchar(2000)` | — | — |
| `featured_image` | `string(2000) → varchar(2000)` | — | — |
| `favicon` | `string(2000) → varchar(2000)` | — | — |
| `description` | `string(2000) → varchar(2000)` | — | — |
| `one_click_subscribe` | `boolean → tinyint(1)` | 非空；默认 `false` | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

## recommendation_click_events

来源：`ghost/core/server/data/schema/schema.ts:2383-2402`（schema.ts 表声明），4 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.63/2023-09-12-11-22-10-add-recommendation-click-events-table.ts:3-22`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `recommendation_id` | `string(24) → varchar(24)` | 非空；外键 → `recommendations.id`（删除时 CASCADE） | — |
| `member_id` | `string(24) → varchar(24)` | 外键 → `members.id`（删除时 SET NULL） | — |
| `created_at` | `dateTime → datetime` | 非空 | — |

## recommendation_subscribe_events

来源：`ghost/core/server/data/schema/schema.ts:2403-2422`（schema.ts 表声明），4 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.63/2023-09-12-11-22-11-add-recommendation-subscribe-events-table.ts:3-22`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `recommendation_id` | `string(24) → varchar(24)` | 非空；外键 → `recommendations.id`（删除时 CASCADE） | — |
| `member_id` | `string(24) → varchar(24)` | 外键 → `members.id`（删除时 SET NULL） | — |
| `created_at` | `dateTime → datetime` | 非空 | — |

## members_feedback

来源：`ghost/core/server/data/schema/schema.ts:2256-2275`（schema.ts 表声明），6 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.19/2022-10-10-10-05-add-members-feedback-table.ts:3-22`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `score` | `integer unsigned → int unsigned` | 非空；默认 `0` | — |
| `member_id` | `string(24) → varchar(24)` | 非空；外键 → `members.id`（删除时 CASCADE） | — |
| `post_id` | `string(24) → varchar(24)` | 非空；外键 → `posts.id`（删除时 CASCADE） | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

## comments

来源：`ghost/core/server/data/schema/schema.ts:2141-2195`（schema.ts 表声明），11 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.3/2022-07-04-13-49-add-comments-table.ts:3-38`（建表）、`ghost/core/server/data/migrations/versions/5.5/2022-07-18-14-33-fix-comments-on-delete-foreign-keys.ts:9-15,17-24`（删外键 member_id → members.id、加外键 member_id → members.id）、`ghost/core/server/data/migrations/versions/5.10/2022-08-19-14-15-fix-comments-deletion-strategy.ts:9-15,17-24`（删外键 parent_id → comments.id、加外键 parent_id → comments.id）、`ghost/core/server/data/migrations/versions/5.100/2024-11-05-14-48-08-add-comments-in-reply-to-id.ts:3-10`（加列 in_reply_to_id）、`ghost/core/server/data/migrations/versions/6.40/2026-05-18-10-08-40-add-pinned-at-to-comments.ts:17-17,20-20`（加列 pinned_at、加索引 (post_id, parent_id, pinned_at)）、`ghost/core/server/data/migrations/versions/6.50/2026-06-18-18-02-46-add-comments-moderation-indexes.ts:24-24,25-25,26-26,27-27`（加索引 (created_at)、加索引 (status)、加索引 (in_reply_to_id, status)、加索引 (parent_id, in_reply_to_id, status)）、`ghost/core/server/data/migrations/versions/6.79/2026-11-17-16-49-31-add-comments-created-at-status-member-id-post-id-index.ts:3-8`（加索引 (created_at, status, member_id, post_id)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `post_id` | `string(24) → varchar(24)` | 非空；外键 → `posts.id`（删除时 CASCADE） | — |
| `member_id` | `string(24) → varchar(24)` | 外键 → `members.id`（删除时 SET NULL） | — |
| `parent_id` | `string(24) → varchar(24)` | 外键 → `comments.id`（删除时 CASCADE） | — |
| `in_reply_to_id` | `string(24) → varchar(24)` | 外键 → `comments.id`（删除时 SET NULL） | — |
| `status` | `string(50) → varchar(50)` | 非空；默认 `'published'` | `comments_status_index` |
| `html` | `text（fieldtype long） → longtext` | — | — |
| `edited_at` | `dateTime → datetime` | — | — |
| `pinned_at` | `dateTime → datetime` | — | — |
| `created_at` | `dateTime → datetime` | 非空 | `comments_created_at_index` |
| `updated_at` | `dateTime → datetime` | 非空 | — |

索引明细：

- `comments_post_id_parent_id_pinned_at_index`：复合；列 `post_id`、`parent_id`、`pinned_at`。
- `comments_created_at_index`：列 `created_at`。
- `comments_created_at_status_member_id_post_id_index`：复合；列 `created_at`、`status`、`member_id`、`post_id`。
- `comments_status_index`：列 `status`。
- `comments_in_reply_to_id_status_index`：复合；列 `in_reply_to_id`、`status`。
- `comments_parent_id_in_reply_to_id_status_index`：复合；列 `parent_id`、`in_reply_to_id`、`status`。

## comment_likes

来源：`ghost/core/server/data/schema/schema.ts:2196-2217`（schema.ts 表声明），6 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.3/2022-07-05-09-36-add-comments-likes-table.ts:3-22`（建表）、`ghost/core/server/data/migrations/versions/5.5/2022-07-18-14-32-drop-nullable-member-id-from-likes.ts:4-6`（改非空 member_id）、`ghost/core/server/data/migrations/versions/5.5/2022-07-18-14-33-fix-comments-on-delete-foreign-keys.ts:28-34,36-43`（删外键 member_id → members.id、加外键 member_id → members.id）、`ghost/core/server/data/migrations/versions/6.42/2026-05-21-06-56-05-add-score-to-comment-likes.ts:3-7`（加列 score）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `comment_id` | `string(24) → varchar(24)` | 非空；外键 → `comments.id`（删除时 CASCADE） | — |
| `member_id` | `string(24) → varchar(24)` | 非空；外键 → `members.id`（删除时 CASCADE） | — |
| `score` | `integer → int` | 非空；默认 `1` | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | 非空 | — |

## comment_reports

来源：`ghost/core/server/data/schema/schema.ts:2218-2238`（schema.ts 表声明），5 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.3/2022-07-05-09-47-add-comments-reports-table.ts:3-23`（建表）、`ghost/core/server/data/migrations/versions/5.5/2022-07-18-14-31-drop-reports-reason.ts:3-7`（删列 reason）、`ghost/core/server/data/migrations/versions/5.5/2022-07-18-14-33-fix-comments-on-delete-foreign-keys.ts:47-53,55-62`（删外键 member_id → members.id、加外键 member_id → members.id）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `comment_id` | `string(24) → varchar(24)` | 非空；外键 → `comments.id`（删除时 CASCADE） | — |
| `member_id` | `string(24) → varchar(24)` | 外键 → `members.id`（删除时 SET NULL） | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | 非空 | — |

## members_newsletters

来源：`ghost/core/server/data/schema/schema.ts:2120-2140`（schema.ts 表声明），3 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.75/2023-11-27-15-55-add-members-newsletters-index.ts:7-7`（加索引 (newsletter_id, member_id)）、`ghost/core/server/data/migrations/versions/6.80/2026-11-24-23-29-12-add-member-subscription-browse-indexes.ts:23-25,39-41`（加索引（原生 ALTER TABLE）、删索引（原生 ALTER TABLE））。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `member_id` | `string(24) → varchar(24)` | 非空；外键 → `members.id`（删除时 CASCADE） | — |
| `newsletter_id` | `string(24) → varchar(24)` | 非空；外键 → `newsletters.id`（删除时 CASCADE） | — |

索引明细：

- `members_newsletters_newsletter_id_member_id_index`：复合；列 `newsletter_id`、`member_id`。
- `members_newsletters_member_id_newsletter_id_index`：复合；列 `member_id`、`newsletter_id`。

## 来源

- [1] [oss] TryGhost/Ghost（MIT）commit `9502144` 的 ghost/core/server/data/schema/schema.ts：每张表的「来源」行给出它在 schema.ts 里的声明块与行号。建库时 knex-migrator init（ghost/core/server/data/migrations/init/1-create-tables.ts）按这份声明创建全部表；版本迁移（ghost/core/server/data/migrations/versions/）加删改列时同样以它为准——迁移 helper 把 schema.ts 里的列定义直接交给 commands.addColumn。声明到 DDL 的规则出自 commands.ts 的 createTable/addTableColumn 与 lib/default-index-name.ts、lib/foreign-keys.ts、lib/column-patterns.ts；类型到 MySQL 的映射出自 knex 的 MySQL 方言。
