# Ghost 表结构：员工与权限

> Ghost 的表结构有唯一权威声明：schema.ts 逐列声明每张表的类型、可空、默认、唯一、索引与外键，knex-migrator 建库时按它生成全部 DDL，之后的版本迁移也先改它再写迁移，本文件照录这份声明的最终状态，由 `scripts/extract/cms-ghost.mjs` 从源码提取，不做概括。 [1]

> 基线：TryGhost/Ghost @ 9502144（MIT；GitHub tarball 快照）。本文 `路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 10 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：schema.ts 里该表的声明列，列名即数据库里的列名，顺序照声明（含 `...sortableBy()` 展开出的 `sort_order`）。
- **类型**：`声明 → MySQL 类型`。string 的 maxlength 缺省 191（commands.addTableColumn）；text 的 fieldtype long/medium 对应 longtext/mediumtext；boolean 在 MySQL 是 tinyint(1)；integer/bigInteger 对应 int/bigint（unsigned 照声明）；dateTime 对应 datetime；binary(N) 对应 varbinary(N)。Ghost 跑在 MySQL 与 SQLite 上，这里以默认支持的 MySQL 方言为准。
- **可空与默认**：声明里 nullable: true 才可空，否则 NOT NULL；defaultTo 照录。validations（isIn/isLength 等）是应用层校验，不生成数据库约束，不列。
- **主键与外键**：主键是 24 位字符串 id（声明 primary: true），全库没有自增列；复合主键与复合外键在 @@PRIMARY_KEY@@ / @@FOREIGN_KEYS@@ 声明；删除行为 cascadeDelete/restrictDelete/setNullDelete 对应 CASCADE/RESTRICT/SET NULL，未声明时是数据库默认 NO ACTION。
- **索引**：列级 index/unique 与 @@INDEXES@@ / @@UNIQUE_CONSTRAINTS@@ 声明的索引，名字按 knex 规则派生 `表_列_index` / `表_列_unique`（lib/default-index-name.ts 照 knex 移植），可显式命名；对象形式的 length 是 MySQL 前缀索引。
- **检查约束**：string 列的 pattern 在 MySQL 上生成 `列 REGEXP '模式'` 的检查约束，名 `表_列_check`；slugPattern(分隔符) 按 lib/slug.ts 的实现展开。
- **结构演进**：表后的「建表后的结构演进」列出 versions/ 目录里改过这张表的迁移（`路径:行号` 可审计）；schema.ts 已是全部迁移的最终结果，行号只是历史线索。

## users

来源：`ghost/core/server/data/schema/schema.ts:282-368`（schema.ts 表声明），38 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.3/2022-07-05-15-35-add-comment-notifications-field-to-users-table.ts:3-7`（加列 comment_notifications）、`ghost/core/server/data/migrations/versions/5.11/2022-08-22-11-03-add-member-alert-settings-columns-to-users.ts:4-8,10-14,16-20`（加列 free_member_signup_notification、加列 paid_subscription_canceled_notification、加列 paid_subscription_started_notification）、`ghost/core/server/data/migrations/versions/5.34/2023-02-08-03-08-add-mentions-notifications-column.ts:3-7`（加列 mention_notifications）、`ghost/core/server/data/migrations/versions/5.36/2023-02-21-12-29-add-milestone-notifications-column.ts:3-7`（加列 milestone_notifications）、`ghost/core/server/data/migrations/versions/5.59/2023-08-07-10-42-add-donation-notifications-column.ts:3-7`（加列 donation_notifications）、`ghost/core/server/data/migrations/versions/5.66/2023-09-22-14-15-add-recommendation-notifications-column.ts:3-7`（加列 recommendation_notifications）、`ghost/core/server/data/migrations/versions/5.117/2025-04-14-02-36-30-add-additional-social-accounts-columns-to-user-table.ts:3-7,8-12,13-17,18-22,23-27,28-32,33-37`（加列 threads、加列 bluesky、加列 mastodon、加列 tiktok、加列 youtube、加列 instagram、加列 linkedin）、`ghost/core/server/data/migrations/versions/6.28/2026-04-09-15-50-03-add-gift-subscription-purchase-notification-column.ts:3-7`（加列 gift_subscription_purchase_notification）、`ghost/core/server/data/migrations/versions/6.28/2026-04-09-15-50-08-add-gift-subscription-redemption-notification-column.ts:3-7`（加列 gift_subscription_redemption_notification）、`ghost/core/server/data/migrations/versions/6.29/2026-04-13-09-12-13-drop-gift-subscription-redemption-notification-column.ts:3-7`（删列 gift_subscription_redemption_notification）、`ghost/core/server/data/migrations/versions/6.39/2026-05-13-13-00-33-rename-users-gift-subscription-purchase-notification.ts:3-7`（改名 gift_subscription_purchase_notification → gift_subscription_notifications）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `name` | `string(191) → varchar(191)` | 非空 | — |
| `slug` | `string(191) → varchar(191)` | 非空；唯一 | `users_slug_unique`（唯一） |
| `password` | `string(60) → varchar(60)` | 非空 | — |
| `email` | `string(191) → varchar(191)` | 非空；唯一 | `users_email_unique`（唯一） |
| `profile_image` | `string(2000) → varchar(2000)` | — | — |
| `cover_image` | `string(2000) → varchar(2000)` | — | — |
| `bio` | `text → text` | — | — |
| `website` | `string(2000) → varchar(2000)` | — | — |
| `location` | `text → text` | — | — |
| `facebook` | `string(2000) → varchar(2000)` | — | — |
| `twitter` | `string(2000) → varchar(2000)` | — | — |
| `threads` | `string(191) → varchar(191)` | — | — |
| `bluesky` | `string(191) → varchar(191)` | — | — |
| `mastodon` | `string(191) → varchar(191)` | — | — |
| `tiktok` | `string(191) → varchar(191)` | — | — |
| `youtube` | `string(191) → varchar(191)` | — | — |
| `instagram` | `string(191) → varchar(191)` | — | — |
| `linkedin` | `string(191) → varchar(191)` | — | — |
| `accessibility` | `text → text` | — | — |
| `status` | `string(50) → varchar(50)` | 非空；默认 `'active'` | — |
| `locale` | `string(6) → varchar(6)` | — | — |
| `visibility` | `string(50) → varchar(50)` | 非空；默认 `'public'` | — |
| `meta_title` | `string(2000) → varchar(2000)` | — | — |
| `meta_description` | `string(2000) → varchar(2000)` | — | — |
| `tour` | `text → text` | — | — |
| `last_seen` | `dateTime → datetime` | — | — |
| `comment_notifications` | `boolean → tinyint(1)` | 非空；默认 `true` | — |
| `free_member_signup_notification` | `boolean → tinyint(1)` | 非空；默认 `true` | — |
| `paid_subscription_started_notification` | `boolean → tinyint(1)` | 非空；默认 `true` | — |
| `paid_subscription_canceled_notification` | `boolean → tinyint(1)` | 非空；默认 `false` | — |
| `mention_notifications` | `boolean → tinyint(1)` | 非空；默认 `true` | — |
| `recommendation_notifications` | `boolean → tinyint(1)` | 非空；默认 `true` | — |
| `milestone_notifications` | `boolean → tinyint(1)` | 非空；默认 `true` | — |
| `donation_notifications` | `boolean → tinyint(1)` | 非空；默认 `true` | — |
| `gift_subscription_notifications` | `boolean → tinyint(1)` | 非空；默认 `true` | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

## roles

来源：`ghost/core/server/data/schema/schema.ts:375-381`（schema.ts 表声明），5 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `name` | `string(50) → varchar(50)` | 非空；唯一 | `roles_name_unique`（唯一） |
| `description` | `string(2000) → varchar(2000)` | — | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

## roles_users

来源：`ghost/core/server/data/schema/schema.ts:382-386`（schema.ts 表声明），3 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `role_id` | `string(24) → varchar(24)` | 非空 | — |
| `user_id` | `string(24) → varchar(24)` | 非空 | — |

## permissions

来源：`ghost/core/server/data/schema/schema.ts:387-395`（schema.ts 表声明），7 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `name` | `string(50) → varchar(50)` | 非空；唯一 | `permissions_name_unique`（唯一） |
| `object_type` | `string(50) → varchar(50)` | 非空 | — |
| `action_type` | `string(50) → varchar(50)` | 非空 | — |
| `object_id` | `string(24) → varchar(24)` | — | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

## permissions_roles

来源：`ghost/core/server/data/schema/schema.ts:401-405`（schema.ts 表声明），3 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `role_id` | `string(24) → varchar(24)` | 非空 | — |
| `permission_id` | `string(24) → varchar(24)` | 非空 | — |

## permissions_users

来源：`ghost/core/server/data/schema/schema.ts:396-400`（schema.ts 表声明），3 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `user_id` | `string(24) → varchar(24)` | 非空 | — |
| `permission_id` | `string(24) → varchar(24)` | 非空 | — |

## invites

来源：`ghost/core/server/data/schema/schema.ts:502-523`（schema.ts 表声明），8 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `role_id` | `string(24) → varchar(24)` | 非空 | — |
| `status` | `string(50) → varchar(50)` | 非空；默认 `'pending'` | — |
| `token` | `string(191) → varchar(191)` | 非空；唯一 | `invites_token_unique`（唯一） |
| `email` | `string(191) → varchar(191)` | 非空；唯一 | `invites_email_unique`（唯一） |
| `expires` | `bigInteger → bigint` | 非空 | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

## api_keys

来源：`ghost/core/server/data/schema/schema.ts:861-884`（schema.ts 表声明），10 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `type` | `string(50) → varchar(50)` | 非空 | — |
| `secret` | `string(191) → varchar(191)` | 非空；唯一 | `api_keys_secret_unique`（唯一） |
| `role_id` | `string(24) → varchar(24)` | — | — |
| `integration_id` | `string(24) → varchar(24)` | — | — |
| `user_id` | `string(24) → varchar(24)` | — | — |
| `last_seen_at` | `dateTime → datetime` | — | — |
| `last_seen_version` | `string(50) → varchar(50)` | — | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

## integrations

来源：`ghost/core/server/data/schema/schema.ts:821-836`（schema.ts 表声明），8 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `type` | `string(50) → varchar(50)` | 非空；默认 `'custom'` | — |
| `name` | `string(191) → varchar(191)` | 非空 | — |
| `slug` | `string(191) → varchar(191)` | 非空；唯一 | `integrations_slug_unique`（唯一） |
| `icon_image` | `string(2000) → varchar(2000)` | — | — |
| `description` | `string(2000) → varchar(2000)` | — | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

## webhooks

来源：`ghost/core/server/data/schema/schema.ts:837-860`（schema.ts 表声明），12 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.0/2022-05-11-12-08-drop-webhooks-status-column.ts:9-9`（删列 status）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `event` | `string(50) → varchar(50)` | 非空 | — |
| `target_url` | `string(2000) → varchar(2000)` | 非空 | — |
| `name` | `string(191) → varchar(191)` | — | — |
| `secret` | `string(191) → varchar(191)` | — | — |
| `api_version` | `string(50) → varchar(50)` | 非空；默认 `'v2'` | — |
| `integration_id` | `string(24) → varchar(24)` | 非空；外键 → `integrations.id`（删除时 CASCADE） | — |
| `last_triggered_at` | `dateTime → datetime` | — | — |
| `last_triggered_status` | `string(50) → varchar(50)` | — | — |
| `last_triggered_error` | `string(50) → varchar(50)` | — | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

## 来源

- [1] [oss] TryGhost/Ghost（MIT）commit `9502144` 的 ghost/core/server/data/schema/schema.ts：每张表的「来源」行给出它在 schema.ts 里的声明块与行号。建库时 knex-migrator init（ghost/core/server/data/migrations/init/1-create-tables.ts）按这份声明创建全部表；版本迁移（ghost/core/server/data/migrations/versions/）加删改列时同样以它为准——迁移 helper 把 schema.ts 里的列定义直接交给 commands.addColumn。声明到 DDL 的规则出自 commands.ts 的 createTable/addTableColumn 与 lib/default-index-name.ts、lib/foreign-keys.ts、lib/column-patterns.ts；类型到 MySQL 的映射出自 knex 的 MySQL 方言。
