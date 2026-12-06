# Ghost 表结构：邮件投放

> Ghost 的表结构有唯一权威声明：schema.ts 逐列声明每张表的类型、可空、默认、唯一、索引与外键，knex-migrator 建库时按它生成全部 DDL，之后的版本迁移也先改它再写迁移，本文件照录这份声明的最终状态，由 `scripts/extract/cms-ghost.mjs` 从源码提取，不做概括。 [1]

> 基线：TryGhost/Ghost @ 9502144（MIT；GitHub tarball 快照）。本文 `路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 8 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：schema.ts 里该表的声明列，列名即数据库里的列名，顺序照声明（含 `...sortableBy()` 展开出的 `sort_order`）。
- **类型**：`声明 → MySQL 类型`。string 的 maxlength 缺省 191（commands.addTableColumn）；text 的 fieldtype long/medium 对应 longtext/mediumtext；boolean 在 MySQL 是 tinyint(1)；integer/bigInteger 对应 int/bigint（unsigned 照声明）；dateTime 对应 datetime；binary(N) 对应 varbinary(N)。Ghost 跑在 MySQL 与 SQLite 上，这里以默认支持的 MySQL 方言为准。
- **可空与默认**：声明里 nullable: true 才可空，否则 NOT NULL；defaultTo 照录。validations（isIn/isLength 等）是应用层校验，不生成数据库约束，不列。
- **主键与外键**：主键是 24 位字符串 id（声明 primary: true），全库没有自增列；复合主键与复合外键在 @@PRIMARY_KEY@@ / @@FOREIGN_KEYS@@ 声明；删除行为 cascadeDelete/restrictDelete/setNullDelete 对应 CASCADE/RESTRICT/SET NULL，未声明时是数据库默认 NO ACTION。
- **索引**：列级 index/unique 与 @@INDEXES@@ / @@UNIQUE_CONSTRAINTS@@ 声明的索引，名字按 knex 规则派生 `表_列_index` / `表_列_unique`（lib/default-index-name.ts 照 knex 移植），可显式命名；对象形式的 length 是 MySQL 前缀索引。
- **检查约束**：string 列的 pattern 在 MySQL 上生成 `列 REGEXP '模式'` 的检查约束，名 `表_列_check`；slugPattern(分隔符) 按 lib/slug.ts 的实现展开。
- **结构演进**：表后的「建表后的结构演进」列出 versions/ 目录里改过这张表的迁移（`路径:行号` 可审计）；schema.ts 已是全部迁移的最终结果，行号只是历史线索。

## newsletters

来源：`ghost/core/server/data/schema/schema.ts:19-133`（schema.ts 表声明），43 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.19/2022-10-11-10-38-add-feedback-enabled-column-to-newsletters.ts:3-7`（加列 feedback_enabled）、`ghost/core/server/data/migrations/versions/5.39/2023-03-13-09-29-add-newsletter-show-post-title-section.ts:3-7`（加列 show_post_title_section）、`ghost/core/server/data/migrations/versions/5.39/2023-03-13-13-11-add-newsletter-show-comment-cta.ts:3-7`（加列 show_comment_cta）、`ghost/core/server/data/migrations/versions/5.39/2023-03-13-14-30-add-newsletter-show-subscription-details.ts:3-7`（加列 show_subscription_details）、`ghost/core/server/data/migrations/versions/5.40/2023-03-13-14-05-add-newsletter-show-latest-posts.ts:3-7`（加列 show_latest_posts）、`ghost/core/server/data/migrations/versions/5.41/2023-03-27-15-00-add-newsletter-colors.ts:4-9,11-15,17-21`（加列 background_color、加列 border_color、加列 title_color）、`ghost/core/server/data/migrations/versions/5.83/2024-05-28-02-20-55-add-show-subhead-column-newsletters.ts:5-9`（加列 show_subhead）、`ghost/core/server/data/migrations/versions/5.84/2024-06-04-09-13-33-rename-newsletters-show-subhead.ts:3-3`（改名 show_subhead → show_subtitle）、`ghost/core/server/data/migrations/versions/5.84/2024-06-05-13-48-35-rename-newsletters-show-subtitle.ts:3-3`（改名 show_subtitle → show_excerpt）、`ghost/core/server/data/migrations/versions/5.120/2025-05-07-14-57-38-add-newsletters-button-corners-column.ts:3-8`（加列 button_corners）、`ghost/core/server/data/migrations/versions/5.120/2025-05-13-17-36-56-add-newsletters-button-style-column.ts:3-8`（加列 button_style）、`ghost/core/server/data/migrations/versions/5.120/2025-05-14-20-00-15-add-newsletters-setting-columns.ts:4-9,10-15,16-21`（加列 title_font_weight、加列 link_style、加列 image_corners）、`ghost/core/server/data/migrations/versions/5.121/2025-05-26-08-59-26-drop-newsletters-border-color-column.ts:3-7`（删列 border_color）、`ghost/core/server/data/migrations/versions/5.121/2025-05-26-09-10-30-rename-newsletters-title-color-column.ts:3-3`（改名 title_color → post_title_color）、`ghost/core/server/data/migrations/versions/5.121/2025-05-26-12-03-24-add-newsletters-color-columns.ts:4-9,11-15,17-21,23-27,29-33`（加列 header_background_color、加列 section_title_color、加列 divider_color、加列 button_color、加列 link_color）、`ghost/core/server/data/migrations/versions/5.122/2025-06-03-19-32-57-change-default-for-newsletters-button-color.ts:13-15`（结构调整）、`ghost/core/server/data/migrations/versions/5.126/2025-06-18-11-35-41-change-newsletters-link-color-default-to-accent.ts:8-10`（结构调整）、`ghost/core/server/data/migrations/versions/6.23/2026-03-24-15-55-52-add-show-share-button-to-newsletters.ts:3-7`（加列 show_share_button）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `uuid` | `string(36) → varchar(36)` | 非空；唯一 | `newsletters_uuid_unique`（唯一） |
| `name` | `string(191) → varchar(191)` | 非空；唯一 | `newsletters_name_unique`（唯一） |
| `description` | `string(2000) → varchar(2000)` | — | — |
| `feedback_enabled` | `boolean → tinyint(1)` | 非空；默认 `false` | — |
| `slug` | `string(191) → varchar(191)` | 非空；唯一 | `newsletters_slug_unique`（唯一） |
| `sender_name` | `string(191) → varchar(191)` | — | — |
| `sender_email` | `string(191) → varchar(191)` | — | — |
| `sender_reply_to` | `string(191) → varchar(191)` | 非空；默认 `'newsletter'` | — |
| `status` | `string(50) → varchar(50)` | 非空；默认 `'active'` | — |
| `visibility` | `string(50) → varchar(50)` | 非空；默认 `'members'` | — |
| `subscribe_on_signup` | `boolean → tinyint(1)` | 非空；默认 `true` | — |
| `sort_order` | `integer unsigned → int unsigned` | 非空；默认 `0` | — |
| `header_image` | `string(2000) → varchar(2000)` | — | — |
| `show_header_icon` | `boolean → tinyint(1)` | 非空；默认 `true` | — |
| `show_header_title` | `boolean → tinyint(1)` | 非空；默认 `true` | — |
| `show_excerpt` | `boolean → tinyint(1)` | 非空；默认 `false` | — |
| `title_font_category` | `string(191) → varchar(191)` | 非空；默认 `'sans_serif'` | — |
| `title_alignment` | `string(191) → varchar(191)` | 非空；默认 `'center'` | — |
| `show_feature_image` | `boolean → tinyint(1)` | 非空；默认 `true` | — |
| `body_font_category` | `string(191) → varchar(191)` | 非空；默认 `'sans_serif'` | — |
| `footer_content` | `text → text` | — | — |
| `show_badge` | `boolean → tinyint(1)` | 非空；默认 `true` | — |
| `show_header_name` | `boolean → tinyint(1)` | 非空；默认 `true` | — |
| `show_post_title_section` | `boolean → tinyint(1)` | 非空；默认 `true` | — |
| `show_comment_cta` | `boolean → tinyint(1)` | 非空；默认 `true` | — |
| `show_subscription_details` | `boolean → tinyint(1)` | 非空；默认 `false` | — |
| `show_latest_posts` | `boolean → tinyint(1)` | 非空；默认 `false` | — |
| `show_share_button` | `boolean → tinyint(1)` | 非空；默认 `false` | — |
| `background_color` | `string(50) → varchar(50)` | 非空；默认 `'light'` | — |
| `post_title_color` | `string(50) → varchar(50)` | — | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |
| `button_corners` | `string(50) → varchar(50)` | 非空；默认 `'rounded'` | — |
| `button_style` | `string(50) → varchar(50)` | 非空；默认 `'fill'` | — |
| `title_font_weight` | `string(50) → varchar(50)` | 非空；默认 `'bold'` | — |
| `link_style` | `string(50) → varchar(50)` | 非空；默认 `'underline'` | — |
| `image_corners` | `string(50) → varchar(50)` | 非空；默认 `'square'` | — |
| `header_background_color` | `string(50) → varchar(50)` | 非空；默认 `'transparent'` | — |
| `section_title_color` | `string(50) → varchar(50)` | — | — |
| `divider_color` | `string(50) → varchar(50)` | — | — |
| `button_color` | `string(50) → varchar(50)` | 默认 `'accent'` | — |
| `link_color` | `string(50) → varchar(50)` | 默认 `'accent'` | — |

## emails

来源：`ghost/core/server/data/schema/schema.ts:1967-2014`（schema.ts 表声明），30 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.17/2022-09-29-12-39-add-track-clicks-column-to-emails.ts:3-7`（加列 track_clicks）、`ghost/core/server/data/migrations/versions/5.21/2022-10-26-09-32-add-feedback-enabled-column-to-emails.ts:3-7`（加列 feedback_enabled）、`ghost/core/server/data/migrations/versions/5.24/2022-11-21-09-32-add-source-columns-to-emails-table.ts:4-9,11-16`（加列 source、加列 source_type）、`ghost/core/server/data/migrations/versions/6.7/2025-11-03-15-17-05-add-csd-email-count.ts:3-7`（加列 csd_email_count）、`ghost/core/server/data/migrations/versions/6.68/2026-10-01-09-08-09-add-email-recipient-accounting.ts:7-7,8-8,9-13,14-14`（加列 preflight_email_count、加列 candidate_count、加列 preparation_excluded_count、加列 prepared_at）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `post_id` | `string(24) → varchar(24)` | 非空；唯一 | `emails_post_id_unique`（唯一） `emails_post_id_index` |
| `uuid` | `string(36) → varchar(36)` | 非空 | — |
| `status` | `string(50) → varchar(50)` | 非空；默认 `'pending'` | — |
| `recipient_filter` | `text → text` | 非空 | — |
| `error` | `string(2000) → varchar(2000)` | — | — |
| `error_data` | `text（fieldtype long） → longtext` | — | — |
| `email_count` | `integer unsigned → int unsigned` | 非空；默认 `0` | — |
| `csd_email_count` | `integer unsigned → int unsigned` | — | — |
| `preflight_email_count` | `integer unsigned → int unsigned` | — | — |
| `candidate_count` | `integer unsigned → int unsigned` | — | — |
| `preparation_excluded_count` | `integer unsigned → int unsigned` | — | — |
| `prepared_at` | `dateTime → datetime` | — | — |
| `delivered_count` | `integer unsigned → int unsigned` | 非空；默认 `0` | — |
| `opened_count` | `integer unsigned → int unsigned` | 非空；默认 `0` | — |
| `failed_count` | `integer unsigned → int unsigned` | 非空；默认 `0` | — |
| `subject` | `string(300) → varchar(300)` | — | — |
| `from` | `string(2000) → varchar(2000)` | — | — |
| `reply_to` | `string(2000) → varchar(2000)` | — | — |
| `html` | `text（fieldtype long） → longtext` | — | — |
| `plaintext` | `text（fieldtype long） → longtext` | — | — |
| `source` | `text（fieldtype long） → longtext` | — | — |
| `source_type` | `string(50) → varchar(50)` | 非空；默认 `'html'` | — |
| `track_opens` | `boolean → tinyint(1)` | 非空；默认 `false` | — |
| `track_clicks` | `boolean → tinyint(1)` | 非空；默认 `false` | — |
| `feedback_enabled` | `boolean → tinyint(1)` | 非空；默认 `false` | — |
| `submitted_at` | `dateTime → datetime` | 非空 | — |
| `newsletter_id` | `string(24) → varchar(24)` | 外键 → `newsletters.id`（删除时 NO ACTION） | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

## email_batches

来源：`ghost/core/server/data/schema/schema.ts:2015-2036`（schema.ts 表声明），14 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.24/2022-11-21-15-57-add-error-columns-for-email-batches.ts:4-8,10-14,16-21`（加列 error_status_code、加列 error_message、加列 error_data）、`ghost/core/server/data/migrations/versions/6.7/2025-11-03-15-18-04-add-email-batch-fallback-domain.ts:3-7`（加列 fallback_sending_domain）、`ghost/core/server/data/migrations/versions/6.58/2026-08-11-21-22-48-rename-email-batches-provider-id.ts:3-5`（改名 provider_id → mailgun_message_id）、`ghost/core/server/data/migrations/versions/6.68/2026-10-01-09-08-09-add-email-recipient-accounting.ts:15-19,20-24,25-29`（加列 recipient_count、加列 submission_excluded_count、加列 submitted_count）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `email_id` | `string(24) → varchar(24)` | 非空；外键 → `emails.id`（删除时 NO ACTION） | — |
| `mailgun_message_id` | `string(255) → varchar(255)` | — | — |
| `fallback_sending_domain` | `boolean → tinyint(1)` | 非空；默认 `false` | — |
| `status` | `string(50) → varchar(50)` | 非空；默认 `'pending'` | — |
| `member_segment` | `text → text` | — | — |
| `recipient_count` | `integer unsigned → int unsigned` | — | — |
| `submission_excluded_count` | `integer unsigned → int unsigned` | — | — |
| `submitted_count` | `integer unsigned → int unsigned` | — | — |
| `error_status_code` | `integer unsigned → int unsigned` | — | — |
| `error_message` | `string(2000) → varchar(2000)` | — | — |
| `error_data` | `text（fieldtype long） → longtext` | — | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | 非空 | — |

## email_recipients

来源：`ghost/core/server/data/schema/schema.ts:2037-2057`（schema.ts 表声明），11 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.82/2024-03-25-16-46-10-add-email-recipients-email-id-indexes.ts:8-8,9-9,10-10`（加索引 (email_id, delivered_at)、加索引 (email_id, opened_at)、加索引 (email_id, failed_at)）、`ghost/core/server/data/migrations/versions/5.82/2024-03-25-16-51-29-drop-email-recipients-non-email-id-indexes.ts:8-8,9-9,10-10`（删索引 (delivered_at)、删索引 (opened_at)、删索引 (failed_at)）、`ghost/core/server/data/migrations/versions/6.77/2026-11-10-12-02-47-add-email-recipients-member-id-opened-at-email-id-index.ts:3-3`（加索引 (member_id, opened_at, email_id)）、`ghost/core/server/data/migrations/versions/6.77/2026-11-10-12-46-34-drop-email-recipients-member-id-index.ts:23-23`（删索引 (member_id)）、`ghost/core/server/data/migrations/versions/6.81/2026-12-02-09-00-00-add-email-recipients-member-id-email-id-opened-at-index.ts:3-3`（加索引 (member_id, email_id, opened_at)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `email_id` | `string(24) → varchar(24)` | 非空；外键 → `emails.id`（删除时 NO ACTION） | — |
| `member_id` | `string(24) → varchar(24)` | 非空 | — |
| `batch_id` | `string(24) → varchar(24)` | 非空；外键 → `email_batches.id`（删除时 NO ACTION） | — |
| `processed_at` | `dateTime → datetime` | — | — |
| `delivered_at` | `dateTime → datetime` | — | — |
| `opened_at` | `dateTime → datetime` | — | — |
| `failed_at` | `dateTime → datetime` | — | — |
| `member_uuid` | `string(36) → varchar(36)` | 非空 | — |
| `member_email` | `string(191) → varchar(191)` | 非空 | — |
| `member_name` | `string(191) → varchar(191)` | — | — |

索引明细：

- `email_recipients_email_id_member_email_index`：复合；列 `email_id`、`member_email`。
- `email_recipients_email_id_delivered_at_index`：复合；列 `email_id`、`delivered_at`。
- `email_recipients_email_id_opened_at_index`：复合；列 `email_id`、`opened_at`。
- `email_recipients_email_id_failed_at_index`：复合；列 `email_id`、`failed_at`。
- `email_recipients_member_id_opened_at_email_id_index`：复合；列 `member_id`、`opened_at`、`email_id`。
- `email_recipients_member_id_email_id_opened_at_index`：复合；列 `member_id`、`email_id`、`opened_at`。

## email_recipient_failures

来源：`ghost/core/server/data/schema/schema.ts:2058-2080`（schema.ts 表声明），10 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.25/2022-11-29-08-30-add-error-recipient-failures-table.ts:3-25`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `email_id` | `string(24) → varchar(24)` | 非空；外键 → `emails.id`（删除时 NO ACTION） | — |
| `member_id` | `string(24) → varchar(24)` | — | — |
| `email_recipient_id` | `string(24) → varchar(24)` | 非空；外键 → `email_recipients.id`（删除时 NO ACTION） | — |
| `code` | `integer unsigned → int unsigned` | 非空 | — |
| `enhanced_code` | `string(50) → varchar(50)` | — | — |
| `message` | `string(2000) → varchar(2000)` | 非空 | — |
| `severity` | `string(50) → varchar(50)` | 非空；默认 `'permanent'` | — |
| `failed_at` | `dateTime → datetime` | 非空 | — |
| `event_id` | `string(255) → varchar(255)` | — | — |

## email_spam_complaint_events

来源：`ghost/core/server/data/schema/schema.ts:2296-2315`（schema.ts 表声明），5 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/5.25/2022-11-24-10-37-add-email-spam-complaint-events-table.ts:3-16`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `member_id` | `string(24) → varchar(24)` | 非空；外键 → `members.id`（删除时 CASCADE） | — |
| `email_id` | `string(24) → varchar(24)` | 非空；外键 → `emails.id`（删除时 NO ACTION） | — |
| `email_address` | `string(191) → varchar(191)` | 非空 | — |
| `created_at` | `dateTime → datetime` | 非空 | — |

索引明细：

- `email_spam_complaint_events_email_id_member_id_unique`：唯一；复合；列 `email_id`、`member_id`。

## email_design_settings

来源：`ghost/core/server/data/schema/schema.ts:2441-2525`（schema.ts 表声明），25 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.24/2026-03-26-15-46-51-add-email-design-settings-table.ts:3-31`（建表）、`ghost/core/server/data/migrations/versions/6.28/2026-04-08-21-40-32-add-show-header-icon-to-email-design-settings.ts:3-7`（加列 show_header_icon）、`ghost/core/server/data/migrations/versions/6.45/2026-06-09-21-16-36-add-sender-columns-to-email-design-settings.ts:4-9,10-15,16-21`（加列 sender_name、加列 sender_email、加列 sender_reply_to）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `slug` | `string(191) → varchar(191)` | 非空；唯一 | `email_design_settings_slug_unique`（唯一） |
| `background_color` | `string(50) → varchar(50)` | 非空；默认 `'light'` | — |
| `header_background_color` | `string(50) → varchar(50)` | 非空；默认 `'transparent'` | — |
| `header_image` | `string(2000) → varchar(2000)` | — | — |
| `show_header_icon` | `boolean → tinyint(1)` | 非空；默认 `true` | — |
| `show_header_title` | `boolean → tinyint(1)` | 非空；默认 `true` | — |
| `footer_content` | `text → text` | — | — |
| `button_color` | `string(50) → varchar(50)` | 默认 `'accent'` | — |
| `button_corners` | `string(50) → varchar(50)` | 非空；默认 `'rounded'` | — |
| `button_style` | `string(50) → varchar(50)` | 非空；默认 `'fill'` | — |
| `link_color` | `string(50) → varchar(50)` | 默认 `'accent'` | — |
| `link_style` | `string(50) → varchar(50)` | 非空；默认 `'underline'` | — |
| `body_font_category` | `string(191) → varchar(191)` | 非空；默认 `'sans_serif'` | — |
| `title_font_category` | `string(191) → varchar(191)` | 非空；默认 `'sans_serif'` | — |
| `title_font_weight` | `string(50) → varchar(50)` | 非空；默认 `'bold'` | — |
| `image_corners` | `string(50) → varchar(50)` | 非空；默认 `'square'` | — |
| `divider_color` | `string(50) → varchar(50)` | — | — |
| `section_title_color` | `string(50) → varchar(50)` | — | — |
| `show_badge` | `boolean → tinyint(1)` | 非空；默认 `true` | — |
| `sender_name` | `string(191) → varchar(191)` | — | — |
| `sender_email` | `string(191) → varchar(191)` | — | — |
| `sender_reply_to` | `string(191) → varchar(191)` | — | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

## automated_email_recipients

来源：`ghost/core/server/data/schema/schema.ts:2866-2915`（schema.ts 表声明），16 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.14/2026-01-22-12-00-49-add-automated-email-recipients-table.ts:3-17`（建表）、`ghost/core/server/data/migrations/versions/6.27/2026-04-07-15-10-32-update-automated-email-recipients-foreign-key.ts:30-36,38-44`（删外键 automated_email_id → automated_emails.id、加外键 automated_email_id → welcome_email_automated_emails.id）、`ghost/core/server/data/migrations/versions/6.45/2026-06-11-16-04-43-make-automated-email-recipient-email-id-nullable.ts:3-7`（改可空 automated_email_id）、`ghost/core/server/data/migrations/versions/6.46/2026-06-15-16-49-31-add-automation-action-revision-id-to-automated-email-recipients.ts:3-12`（加列 automation_action_revision_id）、`ghost/core/server/data/migrations/versions/6.52/2026-07-08-17-00-01-add-email-tracking-fields-to-automations.ts:4-19,20-28,29-37,38-47`（加列 mailgun_message_id、加列 delivered_at、加列 opened_at、加列 track_opens）、`ghost/core/server/data/migrations/versions/6.54/2026-07-21-21-08-15-add-automated-email-recipients-mailgun-message-id-index.ts:3-5`（加索引 (mailgun_message_id)）、`ghost/core/server/data/migrations/versions/6.54/2026-07-22-10-41-08-add-click-tracking-to-automated-email-recipients.ts:4-13,14-22`（加列 track_clicks、加列 clicked_at）、`ghost/core/server/data/migrations/versions/6.56/2026-08-03-19-27-51-add-automation-run-step-id-to-automated-email-recipients.ts:3-13`（加列 automation_run_step_id）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `automated_email_id` | `string(24) → varchar(24)` | 外键 → `welcome_email_automated_emails.id`（删除时 NO ACTION） | — |
| `automation_action_revision_id` | `string(24) → varchar(24)` | 外键 → `automation_action_revisions.id`（删除时 NO ACTION） | — |
| `automation_run_step_id` | `string(24) → varchar(24)` | 外键 → `automation_run_steps.id`（删除时 NO ACTION） | — |
| `member_id` | `string(24) → varchar(24)` | 非空 | `automated_email_recipients_member_id_index` |
| `member_uuid` | `string(36) → varchar(36)` | 非空 | — |
| `member_email` | `string(191) → varchar(191)` | 非空 | — |
| `member_name` | `string(191) → varchar(191)` | — | — |
| `mailgun_message_id` | `string(1000) → varchar(1000)` | — | `automated_email_recipients_mailgun_message_id_index`（前缀 31） |
| `delivered_at` | `dateTime → datetime` | — | — |
| `opened_at` | `dateTime → datetime` | — | — |
| `clicked_at` | `dateTime → datetime` | — | — |
| `track_opens` | `boolean → tinyint(1)` | 非空；默认 `false` | — |
| `track_clicks` | `boolean → tinyint(1)` | 非空；默认 `false` | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

索引明细：

- `automated_email_recipients_mailgun_message_id_index`：前缀 31；列 `mailgun_message_id`；前缀索引仅 MySQL；SQLite 索引全值。

## 来源

- [1] [oss] TryGhost/Ghost（MIT）commit `9502144` 的 ghost/core/server/data/schema/schema.ts：每张表的「来源」行给出它在 schema.ts 里的声明块与行号。建库时 knex-migrator init（ghost/core/server/data/migrations/init/1-create-tables.ts）按这份声明创建全部表；版本迁移（ghost/core/server/data/migrations/versions/）加删改列时同样以它为准——迁移 helper 把 schema.ts 里的列定义直接交给 commands.addColumn。声明到 DDL 的规则出自 commands.ts 的 createTable/addTableColumn 与 lib/default-index-name.ts、lib/foreign-keys.ts、lib/column-patterns.ts；类型到 MySQL 的映射出自 knex 的 MySQL 方言。
