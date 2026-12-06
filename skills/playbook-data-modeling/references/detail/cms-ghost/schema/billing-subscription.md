# Ghost 表结构：订阅与计费

> Ghost 的表结构有唯一权威声明：schema.ts 逐列声明每张表的类型、可空、默认、唯一、索引与外键，knex-migrator 建库时按它生成全部 DDL，之后的版本迁移也先改它再写迁移，本文件照录这份声明的最终状态，由 `scripts/extract/cms-ghost.mjs` 从源码提取，不做概括。 [1]

> 基线：TryGhost/Ghost @ 9502144（MIT；GitHub tarball 快照）。本文 `路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 23 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：schema.ts 里该表的声明列，列名即数据库里的列名，顺序照声明（含 `...sortableBy()` 展开出的 `sort_order`）。
- **类型**：`声明 → MySQL 类型`。string 的 maxlength 缺省 191（commands.addTableColumn）；text 的 fieldtype long/medium 对应 longtext/mediumtext；boolean 在 MySQL 是 tinyint(1)；integer/bigInteger 对应 int/bigint（unsigned 照声明）；dateTime 对应 datetime；binary(N) 对应 varbinary(N)。Ghost 跑在 MySQL 与 SQLite 上，这里以默认支持的 MySQL 方言为准。
- **可空与默认**：声明里 nullable: true 才可空，否则 NOT NULL；defaultTo 照录。validations（isIn/isLength 等）是应用层校验，不生成数据库约束，不列。
- **主键与外键**：主键是 24 位字符串 id（声明 primary: true），全库没有自增列；复合主键与复合外键在 @@PRIMARY_KEY@@ / @@FOREIGN_KEYS@@ 声明；删除行为 cascadeDelete/restrictDelete/setNullDelete 对应 CASCADE/RESTRICT/SET NULL，未声明时是数据库默认 NO ACTION。
- **索引**：列级 index/unique 与 @@INDEXES@@ / @@UNIQUE_CONSTRAINTS@@ 声明的索引，名字按 knex 规则派生 `表_列_index` / `表_列_unique`（lib/default-index-name.ts 照 knex 移植），可显式命名；对象形式的 length 是 MySQL 前缀索引。
- **检查约束**：string 列的 pattern 在 MySQL 上生成 `列 REGEXP '模式'` 的检查约束，名 `表_列_check`；slugPattern(分隔符) 按 lib/slug.ts 的实现展开。
- **结构演进**：表后的「建表后的结构演进」列出 versions/ 目录里改过这张表的迁移（`路径:行号` 可审计）；schema.ts 已是全部迁移的最终结果，行号只是历史线索。

## products

来源：`ghost/core/server/data/schema/schema.ts:983-1016`（schema.ts 表声明），16 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.8/2022-08-02-06-09-add-trial-period-days-column-to-tiers.ts:3-8`（加列 trial_days）、`ghost/core/server/data/migrations/versions/5.19/2022-09-02-20-25-add-columns-to-products-table.ts:4-8,9-13,14-18`（加列 monthly_price、加列 yearly_price、加列 currency）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `name` | `string(191) → varchar(191)` | 非空 | — |
| `slug` | `string(191) → varchar(191)` | 非空；唯一 | `products_slug_unique`（唯一） |
| `active` | `boolean → tinyint(1)` | 非空；默认 `true` | — |
| `welcome_page_url` | `string(2000) → varchar(2000)` | — | — |
| `visibility` | `string(50) → varchar(50)` | 非空；默认 `'none'` | — |
| `trial_days` | `integer unsigned → int unsigned` | 非空；默认 `0` | — |
| `description` | `string(191) → varchar(191)` | — | — |
| `type` | `string(50) → varchar(50)` | 非空；默认 `'paid'` | — |
| `currency` | `string(50) → varchar(50)` | — | — |
| `monthly_price` | `integer unsigned → int unsigned` | — | — |
| `yearly_price` | `integer unsigned → int unsigned` | — | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |
| `monthly_price_id` | `string(24) → varchar(24)` | — | — |
| `yearly_price_id` | `string(24) → varchar(24)` | — | — |

## offers

来源：`ghost/core/server/data/schema/schema.ts:1017-1057`（schema.ts 表声明），17 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.13/2026-01-14-12-56-03-add-redemption-type-to-offers.ts:3-8`（加列 redemption_type）、`ghost/core/server/data/migrations/versions/6.18/2026-02-04-10-42-20-offers-nullable-product-id.ts:4-6`（改可空 product_id）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `active` | `boolean → tinyint(1)` | 非空；默认 `true` | — |
| `name` | `string(191) → varchar(191)` | 非空；唯一 | `offers_name_unique`（唯一） |
| `code` | `string(191) → varchar(191)` | 非空；唯一 | `offers_code_unique`（唯一） |
| `product_id` | `string(24) → varchar(24)` | 外键 → `products.id`（删除时 NO ACTION） | — |
| `stripe_coupon_id` | `string(255) → varchar(255)` | 唯一 | `offers_stripe_coupon_id_unique`（唯一） |
| `interval` | `string(50) → varchar(50)` | 非空 | — |
| `currency` | `string(50) → varchar(50)` | — | — |
| `discount_type` | `string(50) → varchar(50)` | 非空 | — |
| `discount_amount` | `integer → int` | 非空 | — |
| `duration` | `string(50) → varchar(50)` | 非空 | — |
| `duration_in_months` | `integer → int` | — | — |
| `portal_title` | `string(191) → varchar(191)` | — | — |
| `portal_description` | `string(2000) → varchar(2000)` | — | — |
| `redemption_type` | `string(50) → varchar(50)` | 非空；默认 `'signup'` | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

## benefits

来源：`ghost/core/server/data/schema/schema.ts:1058-1064`（schema.ts 表声明），5 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `name` | `string(191) → varchar(191)` | 非空 | — |
| `slug` | `string(191) → varchar(191)` | 非空；唯一 | `benefits_slug_unique`（唯一） |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

## products_benefits

来源：`ghost/core/server/data/schema/schema.ts:1065-1083`（schema.ts 表声明），4 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.76/2026-11-06-11-42-07-add-products-benefits-product-id-benefit-id-unique.ts:11-11,21-21`（加唯一约束、删索引 (product_id)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `product_id` | `string(24) → varchar(24)` | 非空；外键 → `products.id`（删除时 CASCADE） | — |
| `benefit_id` | `string(24) → varchar(24)` | 非空；外键 → `benefits.id`（删除时 CASCADE） | — |
| `sort_order` | `integer unsigned → int unsigned` | 非空；默认 `0` | — |

索引明细：

- `products_benefits_product_id_benefit_id_unique`：唯一；复合；列 `product_id`、`benefit_id`。

## tier_requirements

来源：`ghost/core/server/data/schema/schema.ts:1091-1102`（schema.ts 表声明），5 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.77/2026-11-05-10-00-02-add-tier-requirements.ts:3-14`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `requirement` | `string(50) → varchar(50)` | 主键；非空 | — |
| `tier_scope` | `string(50) → varchar(50)` | 非空 | — |
| `countries` | `text → text` | — | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

## tier_requirement_tiers

来源：`ghost/core/server/data/schema/schema.ts:1106-1122`（schema.ts 表声明），2 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.77/2026-11-05-10-00-03-add-tier-requirement-tiers.ts:3-19`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `requirement` | `string(50) → varchar(50)` | 非空；外键 → `tier_requirements.requirement`（删除时 CASCADE） | — |
| `product_id` | `string(24) → varchar(24)` | 非空；外键 → `products.id`（删除时 CASCADE） | — |

索引明细：

- 主键（复合）：列 `requirement`、`product_id`。

## subscriptions

来源：`ghost/core/server/data/schema/schema.ts:1605-1669`（schema.ts 表声明），15 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.19/2022-10-10-06-58-add-subscriptions-table.ts:3-38`（建表）、`ghost/core/server/data/migrations/versions/5.20/2022-10-18-05-39-drop-nullable-tier-id.ts:3-3`（改非空 tier_id）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `type` | `string(50) → varchar(50)` | 非空 | — |
| `status` | `string(50) → varchar(50)` | 非空 | — |
| `member_id` | `string(24) → varchar(24)` | 非空；外键 → `members.id`（删除时 CASCADE） | — |
| `tier_id` | `string(24) → varchar(24)` | 非空；外键 → `products.id`（删除时 NO ACTION） | — |
| `cadence` | `string(50) → varchar(50)` | — | — |
| `currency` | `string(50) → varchar(50)` | — | — |
| `amount` | `integer → int` | — | — |
| `payment_provider` | `string(50) → varchar(50)` | — | — |
| `payment_subscription_url` | `string(2000) → varchar(2000)` | — | — |
| `payment_user_url` | `string(2000) → varchar(2000)` | — | — |
| `offer_id` | `string(24) → varchar(24)` | 外键 → `offers.id`（删除时 NO ACTION） | — |
| `expires_at` | `dateTime → datetime` | — | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

## members_products

来源：`ghost/core/server/data/schema/schema.ts:1123-1142`（schema.ts 表声明），5 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.10/2022-08-15-05-34-add-expiry-at-column-to-members-products.ts:3-6`（加列 expiry_at）、`ghost/core/server/data/migrations/versions/6.80/2026-11-25-10-45-41-add-members-products-expiry-at-index.ts:3-3`（加索引 (expiry_at)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `member_id` | `string(24) → varchar(24)` | 非空；外键 → `members.id`（删除时 CASCADE） | — |
| `product_id` | `string(24) → varchar(24)` | 非空；外键 → `products.id`（删除时 CASCADE） | — |
| `sort_order` | `integer unsigned → int unsigned` | 非空；默认 `0` | — |
| `expiry_at` | `dateTime → datetime` | — | `members_products_expiry_at_index` |

索引明细：

- `members_products_expiry_at_index`：列 `expiry_at`。

## posts_products

来源：`ghost/core/server/data/schema/schema.ts:1143-1160`（schema.ts 表声明），4 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `post_id` | `string(24) → varchar(24)` | 非空；外键 → `posts.id`（删除时 CASCADE） | — |
| `product_id` | `string(24) → varchar(24)` | 非空；外键 → `products.id`（删除时 CASCADE） | — |
| `sort_order` | `integer unsigned → int unsigned` | 非空；默认 `0` | — |

## members_stripe_customers

来源：`ghost/core/server/data/schema/schema.ts:1589-1604`（schema.ts 表声明），7 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `member_id` | `string(24) → varchar(24)` | 非空；外键 → `members.id`（删除时 CASCADE） | — |
| `customer_id` | `string(255) → varchar(255)` | 非空；唯一 | `members_stripe_customers_customer_id_unique`（唯一） |
| `name` | `string(191) → varchar(191)` | — | — |
| `email` | `string(191) → varchar(191)` | — | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

## members_stripe_customers_subscriptions

来源：`ghost/core/server/data/schema/schema.ts:1670-1725`（schema.ts 表声明），24 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.8/2022-08-03-15-28-add-trial-start-column-to-stripe-subscriptions.ts:3-10`（加列 trial_start_at）、`ghost/core/server/data/migrations/versions/5.8/2022-08-03-15-29-add-trial-end-column-to-stripe-subscriptions.ts:3-6`（加列 trial_end_at）、`ghost/core/server/data/migrations/versions/5.20/2022-10-18-10-13-add-ghost-subscription-id-column-to-mscs.ts:3-14`（加列 ghost_subscription_id）、`ghost/core/server/data/migrations/versions/6.16/2026-01-27-12-55-51-add-discount-start-end-to-subscriptions.ts:4-7,9-12`（加列 discount_start、加列 discount_end）、`ghost/core/server/data/migrations/versions/6.70/2026-10-12-08-20-15-update-plan-nickname-length.ts:20-23`（结构调整）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `customer_id` | `string(255) → varchar(255)` | 非空；外键 → `members_stripe_customers.customer_id`（删除时 CASCADE） | — |
| `ghost_subscription_id` | `string(24) → varchar(24)` | 外键 → `subscriptions.id`（删除时 CASCADE，约束名 `mscs_ghost_subscription_id_foreign`） | — |
| `subscription_id` | `string(255) → varchar(255)` | 非空；唯一 | `members_stripe_customers_subscriptions_subscription_id_unique`（唯一） |
| `stripe_price_id` | `string(255) → varchar(255)` | 非空；默认 `''` | `members_stripe_customers_subscriptions_stripe_price_id_index` |
| `status` | `string(50) → varchar(50)` | 非空 | — |
| `cancel_at_period_end` | `boolean → tinyint(1)` | 非空；默认 `false` | — |
| `cancellation_reason` | `string(500) → varchar(500)` | — | — |
| `current_period_end` | `dateTime → datetime` | 非空 | — |
| `start_date` | `dateTime → datetime` | 非空 | — |
| `default_payment_card_last4` | `string(4) → varchar(4)` | — | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |
| `mrr` | `integer unsigned → int unsigned` | 非空；默认 `0` | — |
| `offer_id` | `string(24) → varchar(24)` | 外键 → `offers.id`（删除时 NO ACTION） | — |
| `discount_start` | `dateTime → datetime` | — | — |
| `discount_end` | `dateTime → datetime` | — | — |
| `trial_start_at` | `dateTime → datetime` | — | — |
| `trial_end_at` | `dateTime → datetime` | — | — |
| `plan_id` | `string(255) → varchar(255)` | 非空 | — |
| `plan_nickname` | `string(255) → varchar(255)` | 非空 | — |
| `plan_interval` | `string(50) → varchar(50)` | 非空 | — |
| `plan_amount` | `integer → int` | 非空 | — |
| `plan_currency` | `string(191) → varchar(191)` | 非空 | — |

## members_current_subscription

来源：`ghost/core/server/data/schema/schema.ts:1726-1743`（schema.ts 表声明），2 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.45/2026-06-09-09-00-00-add-members-current-subscription-table.ts:3-20`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `member_id` | `string(24) → varchar(24)` | 主键；非空；外键 → `members.id`（删除时 CASCADE） | — |
| `subscription_id` | `string(24) → varchar(24)` | 非空；唯一；外键 → `members_stripe_customers_subscriptions.id`（删除时 CASCADE） | `members_current_subscription_subscription_id_unique`（唯一） |

## stripe_products

来源：`ghost/core/server/data/schema/schema.ts:1900-1912`（schema.ts 表声明），5 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.57/2023-07-26-12-44-stripe-products-nullable-product.ts:4-6`（改可空 product_id）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `product_id` | `string(24) → varchar(24)` | 外键 → `products.id`（删除时 NO ACTION） | — |
| `stripe_product_id` | `string(255) → varchar(255)` | 非空；唯一 | `stripe_products_stripe_product_id_unique`（唯一） |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

## stripe_prices

来源：`ghost/core/server/data/schema/schema.ts:1913-1940`（schema.ts 表声明），12 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.93/2024-09-03-18-51-01-update-stripe-prices-nickname-length.ts:12-14`（结构调整）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `stripe_price_id` | `string(255) → varchar(255)` | 非空；唯一 | `stripe_prices_stripe_price_id_unique`（唯一） |
| `stripe_product_id` | `string(255) → varchar(255)` | 非空；外键 → `stripe_products.stripe_product_id`（删除时 NO ACTION） | — |
| `active` | `boolean → tinyint(1)` | 非空 | — |
| `nickname` | `string(255) → varchar(255)` | — | — |
| `currency` | `string(191) → varchar(191)` | 非空 | — |
| `amount` | `integer → int` | 非空 | — |
| `type` | `string(50) → varchar(50)` | 非空；默认 `'recurring'` | — |
| `interval` | `string(50) → varchar(50)` | — | — |
| `description` | `string(191) → varchar(191)` | — | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

## stripe_checkout_config

来源：`ghost/core/server/data/schema/schema.ts:1946-1952`（schema.ts 表声明），5 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.70/2026-10-07-14-35-40-add-stripe-checkout-config-table.ts:3-9`（建表）、`ghost/core/server/data/migrations/versions/6.70/2026-10-08-14-03-26-add-shipping-to-stripe-checkout-config.ts:3-7`（加列 shipping）、`ghost/core/server/data/migrations/versions/6.72/2026-10-19-10-40-12-add-phone-to-stripe-checkout-config.ts:3-7`（加列 phone）、`ghost/core/server/data/migrations/versions/6.73/2026-10-20-20-00-54-add-tax-number-to-stripe-checkout-config.ts:3-7`（加列 tax_number）、`ghost/core/server/data/migrations/versions/6.77/2026-11-05-10-00-01-drop-phone-from-stripe-checkout-config.ts:5-9`（删列 phone）、`ghost/core/server/data/migrations/versions/6.77/2026-11-05-10-00-04-drop-shipping-from-stripe-checkout-config.ts:5-9`（删列 shipping）、`ghost/core/server/data/migrations/versions/6.77/2026-11-11-13-49-14-drop-tax-number-from-stripe-checkout-config.ts:6-11`（删列 tax_number）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `slug` | `string(191) → varchar(191)` | 非空；唯一 | `stripe_checkout_config_slug_unique`（唯一） |
| `design` | `text → text` | — | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

## offer_redemptions

来源：`ghost/core/server/data/schema/schema.ts:1784-1808`（schema.ts 表声明），5 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `offer_id` | `string(24) → varchar(24)` | 非空；外键 → `offers.id`（删除时 CASCADE） | — |
| `member_id` | `string(24) → varchar(24)` | 非空；外键 → `members.id`（删除时 CASCADE） | — |
| `subscription_id` | `string(24) → varchar(24)` | 非空；外键 → `members_stripe_customers_subscriptions.id`（删除时 CASCADE） | — |
| `created_at` | `dateTime → datetime` | 非空 | — |

## pending_checkouts

来源：`ghost/core/server/data/schema/schema.ts:3123-3128`（schema.ts 表声明），4 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.80/2026-11-30-11-54-53-add-pending-checkouts-table.ts:3-8`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `payload` | `text → text` | 非空 | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `expires_at` | `dateTime → datetime` | 非空 | `pending_checkouts_expires_at_index` |

## gifts

来源：`ghost/core/server/data/schema/schema.ts:2916-2988`（schema.ts 表声明），25 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.27/2026-04-06-07-48-06-add-gifts-table.ts:3-51`（建表）、`ghost/core/server/data/migrations/versions/6.28/2026-04-09-15-17-41-drop-nullable-gifts-expires-at.ts:3-3`（改非空 expires_at）、`ghost/core/server/data/migrations/versions/6.31/2026-04-15-15-18-28-add-gifts-status-indexes.ts:6-6,7-7`（加索引 (status, consumes_at)、加索引 (status, expires_at)）、`ghost/core/server/data/migrations/versions/6.31/2026-04-16-12-30-53-add-gifts-consumes-soon-reminder-sent-at-column.ts:3-6`（加列 consumes_soon_reminder_sent_at）、`ghost/core/server/data/migrations/versions/6.59/2026-08-18-17-06-46-add-gift-delivery-fields-to-gifts.ts:12-12,13-13,14-14,15-15,16-16,17-17,18-18,19-19,20-20,21-21`（AddColumn、改可空 buyer_email、改可空 stripe_checkout_session_id、改可空 stripe_payment_intent_id、改可空 expires_at、改可空 purchased_at、加索引 (status, checkout_started_at)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `token` | `string(48) → varchar(48)` | 非空；唯一 | `gifts_token_unique`（唯一） |
| `buyer_email` | `string(191) → varchar(191)` | — | — |
| `buyer_member_id` | `string(24) → varchar(24)` | 外键 → `members.id`（删除时 SET NULL） | — |
| `buyer_name` | `string(191) → varchar(191)` | — | — |
| `recipient_name` | `string(191) → varchar(191)` | — | — |
| `personal_message` | `text → text` | — | — |
| `redeemer_member_id` | `string(24) → varchar(24)` | 外键 → `members.id`（删除时 SET NULL） | — |
| `tier_id` | `string(24) → varchar(24)` | 非空；外键 → `products.id`（删除时 NO ACTION） | — |
| `cadence` | `string(50) → varchar(50)` | 非空 | — |
| `duration` | `integer unsigned → int unsigned` | 非空 | — |
| `currency` | `string(50) → varchar(50)` | 非空 | — |
| `amount` | `integer unsigned → int unsigned` | 非空 | — |
| `stripe_checkout_session_id` | `string(255) → varchar(255)` | 唯一 | `gifts_stripe_checkout_session_id_unique`（唯一） |
| `stripe_payment_intent_id` | `string(255) → varchar(255)` | 唯一 | `gifts_stripe_payment_intent_id_unique`（唯一） |
| `checkout_started_at` | `dateTime → datetime` | — | — |
| `consumes_at` | `dateTime → datetime` | — | — |
| `expires_at` | `dateTime → datetime` | — | — |
| `status` | `string(50) → varchar(50)` | 非空 | — |
| `purchased_at` | `dateTime → datetime` | — | — |
| `redeemed_at` | `dateTime → datetime` | — | — |
| `consumed_at` | `dateTime → datetime` | — | — |
| `expired_at` | `dateTime → datetime` | — | — |
| `refunded_at` | `dateTime → datetime` | — | — |
| `consumes_soon_reminder_sent_at` | `dateTime → datetime` | — | — |

索引明细：

- `gifts_status_consumes_at_index`：复合；列 `status`、`consumes_at`。
- `gifts_status_expires_at_index`：复合；列 `status`、`expires_at`。
- `gifts_status_checkout_started_at_index`：复合；列 `status`、`checkout_started_at`。

## gift_deliveries

来源：`ghost/core/server/data/schema/schema.ts:2989-3034`（schema.ts 表声明），11 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.59/2026-08-18-17-07-01-add-gift-deliveries.ts:34-34`（建表）、`ghost/core/server/data/migrations/versions/6.60/2026-08-20-10-52-59-add-gift-delivery-outcomes.ts:10-10`（加索引 (email_provider_message_id)）、`ghost/core/server/data/migrations/versions/6.60/2026-08-24-13-49-32-add-scheduled-at-to-gift-deliveries.ts:8-16,17-17`（加列 scheduled_at、加索引 (status, scheduled_at)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `gift_id` | `string(24) → varchar(24)` | 非空；唯一；外键 → `gifts.id`（删除时 CASCADE） | `gift_deliveries_gift_id_unique`（唯一） |
| `recipient_email` | `string(191) → varchar(191)` | 非空 | — |
| `status` | `string(50) → varchar(50)` | 非空；默认 `'pending'` | — |
| `scheduled_at` | `dateTime → datetime` | — | — |
| `started_at` | `dateTime → datetime` | — | — |
| `email_sent_at` | `dateTime → datetime` | — | — |
| `email_provider_message_id` | `string(1000) → varchar(1000)` | — | `gift_deliveries_email_provider_message_id_index`（前缀 31） |
| `outcome` | `string(50) → varchar(50)` | 非空；默认 `'unknown'` | — |
| `outcome_at` | `dateTime → datetime` | — | — |
| `outcome_error` | `text → text` | — | — |

索引明细：

- `gift_deliveries_status_started_at_index`：复合；列 `status`、`started_at`。
- `gift_deliveries_status_scheduled_at_index`：复合；列 `status`、`scheduled_at`。
- `gift_deliveries_email_provider_message_id_index`：前缀 31；列 `email_provider_message_id`；前缀索引仅 MySQL；SQLite 索引全值。

## gift_links

来源：`ghost/core/server/data/schema/schema.ts:248-259`（schema.ts 表声明），4 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.46/2026-05-29-08-35-51-add-gift-links-table.ts:3-27`（建表）、`ghost/core/server/data/migrations/versions/6.46/2026-06-17-12-00-00-redesign-gift-links-table.ts:37-37,38-38`（删表、建表）、`ghost/core/server/data/migrations/versions/6.48/2026-06-23-00-00-00-drop-gift-links-revoked-at.ts:3-6`（删列 revoked_at）、`ghost/core/server/data/migrations/versions/6.48/2026-06-24-00-00-00-drop-gift-links-redemption-columns.ts:4-9,10-13`（删列 redeemed_count、删列 last_redeemed_at）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `token` | `string(32) → varchar(32)` | 主键；非空 | — |
| `post_id` | `string(24) → varchar(24)` | 非空；外键 → `posts.id`（删除时 CASCADE） | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

## post_gift_links

来源：`ghost/core/server/data/schema/schema.ts:261-280`（schema.ts 表声明），4 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.46/2026-06-17-12-00-00-redesign-gift-links-table.ts:36-36,39-39`（删表、建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `post_id` | `string(24) → varchar(24)` | 非空；唯一；外键 → `posts.id`（删除时 CASCADE） | `post_gift_links_post_id_unique`（唯一） |
| `gift_link_token` | `string(32) → varchar(32)` | 主键；非空；外键 → `gift_links.token`（删除时 CASCADE） | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

## machine_payment_events

来源：`ghost/core/server/data/schema/schema.ts:1838-1855`（schema.ts 表声明），9 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.58/2026-08-10-08-21-00-add-machine-payment-events-table.ts:5-22`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `post_id` | `string(24) → varchar(24)` | 非空；外键 → `posts.id`（删除时 CASCADE） | — |
| `amount` | `integer → int` | 非空 | — |
| `currency` | `string(50) → varchar(50)` | 非空 | — |
| `protocol` | `string(50) → varchar(50)` | 非空 | — |
| `method` | `string(50) → varchar(50)` | 非空 | — |
| `stripe_payment_intent_id` | `string(255) → varchar(255)` | 唯一 | `machine_payment_events_stripe_payment_intent_id_unique`（唯一） |
| `reference` | `string(255) → varchar(255)` | 非空 | — |
| `created_at` | `dateTime → datetime` | 非空 | — |

索引明细：

- `machine_payment_events_protocol_reference_unique`：唯一；复合；列 `protocol`、`reference`。

## donation_payment_events

来源：`ghost/core/server/data/schema/schema.ts:1856-1899`（schema.ts 表声明），19 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.57/2023-07-27-11-47-49-create-donation-events.ts:5-26`（建表）、`ghost/core/server/data/migrations/versions/5.91/2024-08-28-05-28-22-add-donation-message-column-to-donation-payment-events.ts:5-9`（加列 donation_message）、`ghost/core/server/data/migrations/versions/6.2/2025-09-30-14-28-09-add-utm-fields.ts:69-74,75-80,81-86,87-92,93-98`（加列 utm_source、加列 utm_medium、加列 utm_campaign、加列 utm_term、加列 utm_content）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `name` | `string(191) → varchar(191)` | — | — |
| `email` | `string(191) → varchar(191)` | 非空 | — |
| `member_id` | `string(24) → varchar(24)` | 外键 → `members.id`（删除时 SET NULL） | — |
| `amount` | `integer → int` | 非空 | — |
| `currency` | `string(50) → varchar(50)` | 非空 | — |
| `attribution_id` | `string(24) → varchar(24)` | — | — |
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
| `created_at` | `dateTime → datetime` | 非空 | — |
| `donation_message` | `string(255) → varchar(255)` | — | — |

## 来源

- [1] [oss] TryGhost/Ghost（MIT）commit `9502144` 的 ghost/core/server/data/schema/schema.ts：每张表的「来源」行给出它在 schema.ts 里的声明块与行号。建库时 knex-migrator init（ghost/core/server/data/migrations/init/1-create-tables.ts）按这份声明创建全部表；版本迁移（ghost/core/server/data/migrations/versions/）加删改列时同样以它为准——迁移 helper 把 schema.ts 里的列定义直接交给 commands.addColumn。声明到 DDL 的规则出自 commands.ts 的 createTable/addTableColumn 与 lib/default-index-name.ts、lib/foreign-keys.ts、lib/column-patterns.ts；类型到 MySQL 的映射出自 knex 的 MySQL 方言。
