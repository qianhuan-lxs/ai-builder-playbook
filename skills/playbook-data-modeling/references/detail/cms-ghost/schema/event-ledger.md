# Ghost 表结构：事件账本

> Ghost 的表结构有唯一权威声明：schema.ts 逐列声明每张表的类型、可空、默认、唯一、索引与外键，knex-migrator 建库时按它生成全部 DDL，之后的版本迁移也先改它再写迁移，本文件照录这份声明的最终状态，由 `scripts/extract/cms-ghost.mjs` 从源码提取，不做概括。 [1]

> 基线：TryGhost/Ghost @ 9502144（MIT；GitHub tarball 快照）。本文 `路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 13 张表。读法与取舍见 [member-growth](../member-growth.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：schema.ts 里该表的声明列，列名即数据库里的列名，顺序照声明（含 `...sortableBy()` 展开出的 `sort_order`）。
- **类型**：`声明 → MySQL 类型`。string 的 maxlength 缺省 191（commands.addTableColumn）；text 的 fieldtype long/medium 对应 longtext/mediumtext；boolean 在 MySQL 是 tinyint(1)；integer/bigInteger 对应 int/bigint（unsigned 照声明）；dateTime 对应 datetime；binary(N) 对应 varbinary(N)。Ghost 跑在 MySQL 与 SQLite 上，这里以默认支持的 MySQL 方言为准。
- **可空与默认**：声明里 nullable: true 才可空，否则 NOT NULL；defaultTo 照录。validations（isIn/isLength 等）是应用层校验，不生成数据库约束，不列。
- **主键与外键**：主键是 24 位字符串 id（声明 primary: true），全库没有自增列；复合主键与复合外键在 @@PRIMARY_KEY@@ / @@FOREIGN_KEYS@@ 声明；删除行为 cascadeDelete/restrictDelete/setNullDelete 对应 CASCADE/RESTRICT/SET NULL，未声明时是数据库默认 NO ACTION。
- **索引**：列级 index/unique 与 @@INDEXES@@ / @@UNIQUE_CONSTRAINTS@@ 声明的索引，名字按 knex 规则派生 `表_列_index` / `表_列_unique`（lib/default-index-name.ts 照 knex 移植），可显式命名；对象形式的 length 是 MySQL 前缀索引。
- **检查约束**：string 列的 pattern 在 MySQL 上生成 `列 REGEXP '模式'` 的检查约束，名 `表_列_check`；slugPattern(分隔符) 按 lib/slug.ts 的实现展开。
- **结构演进**：表后的「建表后的结构演进」列出 versions/ 目录里改过这张表的迁移（`路径:行号` 可审计）；schema.ts 已是全部迁移的最终结果，行号只是历史线索。

## members_created_events

来源：`ghost/core/server/data/schema/schema.ts:1161-1201`（schema.ts 表声明），16 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.10/2022-08-16-14-25-add-member-created-events-table.ts:3-17`（建表）、`ghost/core/server/data/migrations/versions/5.16/2022-09-19-17-44-add-referrer-columns-to-member-events-table.ts:4-8,10-14,16-20`（加列 referrer_source、加列 referrer_medium、加列 referrer_url）、`ghost/core/server/data/migrations/versions/5.21/2022-10-26-04-49-add-batch-id-members-created-events.ts:3-7`（加列 batch_id）、`ghost/core/server/data/migrations/versions/5.72/2023-10-31-11-06-00-members-created-attribution-id-index.ts:3-3`（加索引 (attribution_id)）、`ghost/core/server/data/migrations/versions/6.2/2025-09-30-14-28-09-add-utm-fields.ts:5-10,11-16,17-22,23-28,29-34`（加列 utm_source、加列 utm_medium、加列 utm_campaign、加列 utm_term、加列 utm_content）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `member_id` | `string(24) → varchar(24)` | 非空；外键 → `members.id`（删除时 CASCADE） | — |
| `attribution_id` | `string(24) → varchar(24)` | — | `members_created_events_attribution_id_index` |
| `attribution_type` | `string(50) → varchar(50)` | — | — |
| `attribution_url` | `string(2000) → varchar(2000)` | — | — |
| `referrer_source` | `string(191) → varchar(191)` | — | — |
| `referrer_medium` | `string(191) → varchar(191)` | — | — |
| `referrer_url` | `string(2000) → varchar(2000)` | — | — |
| `utm_source` | `string(191) → varchar(191)` | — | — |
| `utm_medium` | `string(191) → varchar(191)` | — | — |
| `utm_campaign` | `string(191) → varchar(191)` | — | — |
| `utm_term` | `string(191) → varchar(191)` | — | — |
| `utm_content` | `string(191) → varchar(191)` | — | — |
| `source` | `string(50) → varchar(50)` | 非空 | — |
| `batch_id` | `string(24) → varchar(24)` | — | — |

## members_subscribe_events

来源：`ghost/core/server/data/schema/schema.ts:1809-1837`（schema.ts 表声明），6 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.0/2022-05-03-09-39-drop-nullable-subscribe-event-newsletter-id.ts:4-6`（改非空 newsletter_id）、`ghost/core/server/data/migrations/versions/5.126/2025-06-12-14-18-57-add-mse-newsletter-created-index.ts:7-7`（加索引 (newsletter_id, created_at)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `member_id` | `string(24) → varchar(24)` | 非空；外键 → `members.id`（删除时 CASCADE） | — |
| `subscribed` | `boolean → tinyint(1)` | 非空；默认 `true` | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `source` | `string(50) → varchar(50)` | — | — |
| `newsletter_id` | `string(24) → varchar(24)` | 外键 → `newsletters.id`（删除时 NO ACTION） | — |

索引明细：

- `members_subscribe_events_newsletter_id_created_at_index`：复合；列 `newsletter_id`、`created_at`。

## members_cancel_events

来源：`ghost/core/server/data/schema/schema.ts:1202-1213`（schema.ts 表声明），4 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `member_id` | `string(24) → varchar(24)` | 非空；外键 → `members.id`（删除时 CASCADE） | — |
| `from_plan` | `string(255) → varchar(255)` | 非空 | — |
| `created_at` | `dateTime → datetime` | 非空 | — |

## members_payment_events

来源：`ghost/core/server/data/schema/schema.ts:1214-1229`（schema.ts 表声明），6 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `member_id` | `string(24) → varchar(24)` | 非空；外键 → `members.id`（删除时 CASCADE） | — |
| `amount` | `integer → int` | 非空 | — |
| `currency` | `string(191) → varchar(191)` | 非空 | — |
| `source` | `string(50) → varchar(50)` | 非空 | — |
| `created_at` | `dateTime → datetime` | 非空 | — |

## members_paid_subscription_events

来源：`ghost/core/server/data/schema/schema.ts:1346-1372`（schema.ts 表声明），10 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `type` | `string(50) → varchar(50)` | — | — |
| `member_id` | `string(24) → varchar(24)` | 非空；外键 → `members.id`（删除时 CASCADE） | — |
| `subscription_id` | `string(24) → varchar(24)` | — | — |
| `from_plan` | `string(255) → varchar(255)` | — | — |
| `to_plan` | `string(255) → varchar(255)` | — | — |
| `currency` | `string(191) → varchar(191)` | 非空 | — |
| `source` | `string(50) → varchar(50)` | 非空 | — |
| `mrr_delta` | `integer → int` | 非空 | — |
| `created_at` | `dateTime → datetime` | 非空 | — |

## members_subscription_created_events

来源：`ghost/core/server/data/schema/schema.ts:1744-1783`（schema.ts 表声明），16 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.10/2022-08-16-14-25-add-subscription-created-events-table.ts:3-23`（建表）、`ghost/core/server/data/migrations/versions/5.16/2022-09-19-17-44-add-referrer-columns-to-subscription-events-table.ts:4-8,10-14,16-20`（加列 referrer_source、加列 referrer_medium、加列 referrer_url）、`ghost/core/server/data/migrations/versions/5.21/2022-10-26-04-49-add-batch-id-subscription-created-events.ts:3-7`（加列 batch_id）、`ghost/core/server/data/migrations/versions/5.72/2023-10-31-11-06-01-members-subscription-created-attribution-id-index.ts:3-3`（加索引 (attribution_id)）、`ghost/core/server/data/migrations/versions/6.2/2025-09-30-14-28-09-add-utm-fields.ts:37-42,43-48,49-54,55-60,61-66`（加列 utm_source、加列 utm_medium、加列 utm_campaign、加列 utm_term、加列 utm_content）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `member_id` | `string(24) → varchar(24)` | 非空；外键 → `members.id`（删除时 CASCADE） | — |
| `subscription_id` | `string(24) → varchar(24)` | 非空；外键 → `members_stripe_customers_subscriptions.id`（删除时 CASCADE） | — |
| `attribution_id` | `string(24) → varchar(24)` | — | `members_subscription_created_events_attribution_id_index` |
| `attribution_type` | `string(50) → varchar(50)` | — | — |
| `attribution_url` | `string(2000) → varchar(2000)` | — | — |
| `referrer_source` | `string(191) → varchar(191)` | — | — |
| `referrer_medium` | `string(191) → varchar(191)` | — | — |
| `referrer_url` | `string(2000) → varchar(2000)` | — | — |
| `utm_source` | `string(191) → varchar(191)` | — | — |
| `utm_medium` | `string(191) → varchar(191)` | — | — |
| `utm_campaign` | `string(191) → varchar(191)` | — | — |
| `utm_term` | `string(191) → varchar(191)` | — | — |
| `utm_content` | `string(191) → varchar(191)` | — | — |
| `batch_id` | `string(24) → varchar(24)` | — | — |

## members_status_events

来源：`ghost/core/server/data/schema/schema.ts:1292-1319`（schema.ts 表声明），6 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.36/2026-04-29-12-13-44-add-batch-id-to-members-status-events.ts:3-12`（加列 batch_id）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `member_id` | `string(24) → varchar(24)` | 非空；外键 → `members.id`（删除时 CASCADE） | — |
| `from_status` | `string(50) → varchar(50)` | — | — |
| `to_status` | `string(50) → varchar(50)` | — | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `batch_id` | `string(24) → varchar(24)` | — | — |

## members_product_events

来源：`ghost/core/server/data/schema/schema.ts:1320-1345`（schema.ts 表声明），5 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `member_id` | `string(24) → varchar(24)` | 非空；外键 → `members.id`（删除时 CASCADE） | — |
| `product_id` | `string(24) → varchar(24)` | 非空；外键 → `products.id`（删除时 NO ACTION） | — |
| `action` | `string(50) → varchar(50)` | — | — |
| `created_at` | `dateTime → datetime` | 非空 | — |

## members_login_events

来源：`ghost/core/server/data/schema/schema.ts:1230-1240`（schema.ts 表声明），3 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `member_id` | `string(24) → varchar(24)` | 非空；外键 → `members.id`（删除时 CASCADE） | — |
| `created_at` | `dateTime → datetime` | 非空 | — |

## members_email_change_events

来源：`ghost/core/server/data/schema/schema.ts:1241-1265`（schema.ts 表声明），5 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `member_id` | `string(24) → varchar(24)` | 非空；外键 → `members.id`（删除时 CASCADE） | — |
| `to_email` | `string(191) → varchar(191)` | 非空 | — |
| `from_email` | `string(191) → varchar(191)` | 非空 | — |
| `created_at` | `dateTime → datetime` | 非空 | — |

## members_metafield_change_events

来源：`ghost/core/server/data/schema/schema.ts:1269-1291`（schema.ts 表声明），7 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.65/2026-09-16-15-35-26-add-members-metafield-change-events.ts:3-17`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `member_id` | `string(24) → varchar(24)` | 非空；外键 → `members.id`（删除时 CASCADE） | — |
| `written_by_type` | `string(50) → varchar(50)` | 非空 | — |
| `written_by_id` | `string(24) → varchar(24)` | — | — |
| `source` | `string(50) → varchar(50)` | 非空 | — |
| `metafields` | `text（fieldtype medium） → mediumtext` | 非空 | — |
| `created_at` | `dateTime → datetime` | 非空 | — |

## members_click_events

来源：`ghost/core/server/data/schema/schema.ts:2658-2675`（schema.ts 表声明），4 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.17/2022-09-27-13-56-add-members-click-events-table.ts:3-20`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `member_id` | `string(24) → varchar(24)` | 非空；外键 → `members.id`（删除时 CASCADE） | — |
| `redirect_id` | `string(24) → varchar(24)` | 非空；外键 → `redirects.id`（删除时 CASCADE） | — |
| `created_at` | `dateTime → datetime` | 非空 | — |

## actions

来源：`ghost/core/server/data/schema/schema.ts:1953-1966`（schema.ts 表声明），8 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.71/2026-10-14-13-09-18-add-actions-resource-index.ts:3-3`（加索引 (resource_type, resource_id)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `resource_id` | `string(24) → varchar(24)` | — | — |
| `resource_type` | `string(50) → varchar(50)` | 非空 | — |
| `actor_id` | `string(24) → varchar(24)` | 非空 | — |
| `actor_type` | `string(50) → varchar(50)` | 非空 | — |
| `event` | `string(50) → varchar(50)` | 非空 | — |
| `context` | `text → text` | — | — |
| `created_at` | `dateTime → datetime` | 非空 | — |

索引明细：

- `actions_resource_type_resource_id_index`：复合；列 `resource_type`、`resource_id`。

## 来源

- [1] [oss] TryGhost/Ghost（MIT）commit `9502144` 的 ghost/core/server/data/schema/schema.ts：每张表的「来源」行给出它在 schema.ts 里的声明块与行号。建库时 knex-migrator init（ghost/core/server/data/migrations/init/1-create-tables.ts）按这份声明创建全部表；版本迁移（ghost/core/server/data/migrations/versions/）加删改列时同样以它为准——迁移 helper 把 schema.ts 里的列定义直接交给 commands.addColumn。声明到 DDL 的规则出自 commands.ts 的 createTable/addTableColumn 与 lib/default-index-name.ts、lib/foreign-keys.ts、lib/column-patterns.ts；类型到 MySQL 的映射出自 knex 的 MySQL 方言。
