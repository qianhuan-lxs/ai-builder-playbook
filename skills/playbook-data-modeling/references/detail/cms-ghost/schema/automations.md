# Ghost 表结构：自动化

> Ghost 的表结构有唯一权威声明：schema.ts 逐列声明每张表的类型、可空、默认、唯一、索引与外键，knex-migrator 建库时按它生成全部 DDL，之后的版本迁移也先改它再写迁移，本文件照录这份声明的最终状态，由 `scripts/extract/cms-ghost.mjs` 从源码提取，不做概括。 [1]

> 基线：TryGhost/Ghost @ 9502144（MIT；GitHub tarball 快照）。本文 `路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 9 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：schema.ts 里该表的声明列，列名即数据库里的列名，顺序照声明（含 `...sortableBy()` 展开出的 `sort_order`）。
- **类型**：`声明 → MySQL 类型`。string 的 maxlength 缺省 191（commands.addTableColumn）；text 的 fieldtype long/medium 对应 longtext/mediumtext；boolean 在 MySQL 是 tinyint(1)；integer/bigInteger 对应 int/bigint（unsigned 照声明）；dateTime 对应 datetime；binary(N) 对应 varbinary(N)。Ghost 跑在 MySQL 与 SQLite 上，这里以默认支持的 MySQL 方言为准。
- **可空与默认**：声明里 nullable: true 才可空，否则 NOT NULL；defaultTo 照录。validations（isIn/isLength 等）是应用层校验，不生成数据库约束，不列。
- **主键与外键**：主键是 24 位字符串 id（声明 primary: true），全库没有自增列；复合主键与复合外键在 @@PRIMARY_KEY@@ / @@FOREIGN_KEYS@@ 声明；删除行为 cascadeDelete/restrictDelete/setNullDelete 对应 CASCADE/RESTRICT/SET NULL，未声明时是数据库默认 NO ACTION。
- **索引**：列级 index/unique 与 @@INDEXES@@ / @@UNIQUE_CONSTRAINTS@@ 声明的索引，名字按 knex 规则派生 `表_列_index` / `表_列_unique`（lib/default-index-name.ts 照 knex 移植），可显式命名；对象形式的 length 是 MySQL 前缀索引。
- **检查约束**：string 列的 pattern 在 MySQL 上生成 `列 REGEXP '模式'` 的检查约束，名 `表_列_check`；slugPattern(分隔符) 按 lib/slug.ts 的实现展开。
- **结构演进**：表后的「建表后的结构演进」列出 versions/ 目录里改过这张表的迁移（`路径:行号` 可审计）；schema.ts 已是全部迁移的最终结果，行号只是历史线索。

## automations

来源：`ghost/core/server/data/schema/schema.ts:2526-2540`（schema.ts 表声明），7 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.68/2026-09-29-19-59-04-make-automations-slug-nullable.ts:5-5`（改可空 slug）、`ghost/core/server/data/migrations/versions/6.72/2026-10-19-15-55-06-remove-automations-name-unique.ts:8-8,9-9`（删唯一约束 (name)）、`ghost/core/server/data/migrations/versions/6.73/2026-10-20-17-03-51-add-automation-trigger-type.ts:3-8`（加列 trigger_type）、`ghost/core/server/data/migrations/versions/6.73/2026-10-21-18-55-23-make-automation-trigger-type-required.ts:3-3`（改非空 trigger_type）、`ghost/core/server/data/migrations/versions/6.74/2026-10-28-18-44-14-remove-obsolete-automation-triggers.ts:28-33,34-40,52-52`（删列 trigger_tier_scope、删列 trigger_type、改非空 trigger_type）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `status` | `string(50) → varchar(50)` | 非空；默认 `'inactive'` | — |
| `name` | `string(191) → varchar(191)` | 非空 | — |
| `description` | `string(2000) → varchar(2000)` | 非空；默认 `''` | — |
| `slug` | `string(191) → varchar(191)` | 唯一 | `automations_slug_unique`（唯一） |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

## automation_trigger_rules

来源：`ghost/core/server/data/schema/schema.ts:2541-2589`（schema.ts 表声明），8 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.74/2026-10-28-18-10-05-add-automation-trigger-rules.ts:3-33`（建表）、`ghost/core/server/data/migrations/versions/6.74/2026-10-28-18-49-57-add-automation-trigger-rules-direction.ts:3-8`（加列 direction）、`ghost/core/server/data/migrations/versions/6.78/2026-11-11-22-41-39-add-label-id-to-automation-trigger-rules.ts:3-14`（加列 label_id）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `automation_id` | `string(24) → varchar(24)` | 非空；外键 → `automations.id`（删除时 CASCADE） | — |
| `trigger_type` | `string(50) → varchar(50)` | 非空 | — |
| `scope` | `string(50) → varchar(50)` | — | — |
| `direction` | `string(50) → varchar(50)` | — | — |
| `product_id` | `string(24) → varchar(24)` | 外键 → `products.id`（删除时 CASCADE） | — |
| `label_id` | `string(24) → varchar(24)` | 外键 → `labels.id`（删除时 RESTRICT） | — |
| `created_at` | `dateTime → datetime` | 非空 | — |

索引明细：

- `automation_trigger_rules_automation_id_product_id_unique`：唯一；复合；列 `automation_id`、`product_id`。

## automation_actions

来源：`ghost/core/server/data/schema/schema.ts:2590-2608`（schema.ts 表声明），6 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.46/2026-06-14-02-38-59-create-automation-tables.ts:4-22`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | 非空 | — |
| `deleted_at` | `dateTime → datetime` | — | — |
| `automation_id` | `string(24) → varchar(24)` | 非空；外键 → `automations.id`（删除时 RESTRICT） | — |
| `type` | `string(50) → varchar(50)` | 非空 | — |

## automation_action_revisions

来源：`ghost/core/server/data/schema/schema.ts:2609-2633`（schema.ts 表声明），10 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.46/2026-06-14-02-38-59-create-automation-tables.ts:23-44`（建表）、`ghost/core/server/data/migrations/versions/6.52/2026-07-08-17-00-01-add-email-tracking-fields-to-automations.ts:48-57,58-67,68-77`（加列 email_sent_count、加列 email_tracked_sent_count、加列 email_opened_count）、`ghost/core/server/data/migrations/versions/6.54/2026-07-20-13-59-21-drop-email-tracked-sent-count-from-automation-action-revisions.ts:3-12`（删列 email_tracked_sent_count）、`ghost/core/server/data/migrations/versions/6.54/2026-07-22-15-10-30-add-email-clicked-count-to-automation-action-revisions.ts:3-12`（加列 email_clicked_count）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `action_id` | `string(24) → varchar(24)` | 非空；外键 → `automation_actions.id`（删除时 RESTRICT） | — |
| `wait_hours` | `integer unsigned → int unsigned` | — | — |
| `email_subject` | `string(300) → varchar(300)` | — | — |
| `email_lexical` | `text（fieldtype long） → longtext` | — | — |
| `email_design_setting_id` | `string(24) → varchar(24)` | 外键 → `email_design_settings.id`（删除时 SET NULL） | — |
| `email_sent_count` | `integer unsigned → int unsigned` | — | — |
| `email_opened_count` | `integer unsigned → int unsigned` | — | — |
| `email_clicked_count` | `integer unsigned → int unsigned` | — | — |

索引明细：

- `automation_action_revisions_created_at_action_id_unique`：唯一；复合；列 `created_at`、`action_id`。

## automation_action_edges

来源：`ghost/core/server/data/schema/schema.ts:2676-2692`（schema.ts 表声明），2 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.46/2026-06-14-02-38-59-create-automation-tables.ts:45-61`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `source_action_id` | `string(24) → varchar(24)` | 非空；外键 → `automation_actions.id`（删除时 RESTRICT） | — |
| `target_action_id` | `string(24) → varchar(24)` | 非空；外键 → `automation_actions.id`（删除时 RESTRICT） | — |

索引明细：

- 主键（复合）：列 `source_action_id`、`target_action_id`。

## automation_runs

来源：`ghost/core/server/data/schema/schema.ts:2693-2719`（schema.ts 表声明），6 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.46/2026-06-14-02-38-59-create-automation-tables.ts:62-87`（建表）、`ghost/core/server/data/migrations/versions/6.58/2026-08-13-16-07-33-add-automation-runs-automation-id-created-at-index.ts:11-11,17-17`（加索引、删索引）、`ghost/core/server/data/migrations/versions/6.64/2026-09-09-13-56-18-add-automation-run-updated-at-indexes.ts:4-4`（加索引 (updated_at)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | 非空 | `automation_runs_updated_at_index` |
| `automation_id` | `string(24) → varchar(24)` | 非空；外键 → `automations.id`（删除时 RESTRICT） | — |
| `member_id` | `string(24) → varchar(24)` | 外键 → `members.id`（删除时 SET NULL） | `automation_runs_member_id_index` |
| `member_email` | `string(191) → varchar(191)` | 非空 | — |

索引明细：

- `automation_runs_automation_id_created_at_index`：复合；列 `automation_id`、`created_at`。
- `automation_runs_updated_at_index`：列 `updated_at`。

## automation_run_steps

来源：`ghost/core/server/data/schema/schema.ts:2720-2773`（schema.ts 表声明），13 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.46/2026-06-14-02-38-59-create-automation-tables.ts:88-130`（建表）、`ghost/core/server/data/migrations/versions/6.54/2026-07-21-01-58-20-add-automation-run-steps-poller-index.ts:3-8`（加索引 (status, ready_at, created_at, id)）、`ghost/core/server/data/migrations/versions/6.64/2026-09-09-13-56-18-add-automation-run-updated-at-indexes.ts:5-5`（加索引 (updated_at)）、`ghost/core/server/data/migrations/versions/6.80/2026-11-30-01-11-54-add-priority-to-automation-run-steps.ts:3-13`（加列 priority）、`ghost/core/server/data/migrations/versions/6.80/2026-11-30-01-18-25-add-automation-run-steps-priority-index.ts:3-8`（加索引 (status, priority, ready_at, created_at, id)）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | 非空 | `automation_run_steps_updated_at_index` |
| `automation_run_id` | `string(24) → varchar(24)` | 非空；外键 → `automation_runs.id`（删除时 RESTRICT） | — |
| `automation_action_revision_id` | `string(24) → varchar(24)` | 非空；外键 → `automation_action_revisions.id`（删除时 RESTRICT） | — |
| `priority` | `integer unsigned → int unsigned` | 非空；默认 `10` | — |
| `ready_at` | `dateTime → datetime` | 非空 | — |
| `step_attempts` | `integer unsigned → int unsigned` | 非空；默认 `0` | — |
| `started_at` | `dateTime → datetime` | — | — |
| `finished_at` | `dateTime → datetime` | — | — |
| `status` | `string(50) → varchar(50)` | 非空；默认 `'pending'` | — |
| `locked_by` | `string(191) → varchar(191)` | — | — |
| `locked_at` | `dateTime → datetime` | — | — |

索引明细：

- `automation_run_steps_status_ready_at_created_at_id_index`：复合；列 `status`、`ready_at`、`created_at`、`id`。
- `automation_run_steps_status_priority_ready_at_index`：复合；列 `status`、`priority`、`ready_at`、`created_at`、`id`。
- `automation_run_steps_updated_at_index`：列 `updated_at`。

## welcome_email_automated_emails

来源：`ghost/core/server/data/schema/schema.ts:2774-2816`（schema.ts 表声明），12 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.27/2026-04-06-14-27-21-add-welcome-email-automation-tables.ts:22-64`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `welcome_email_automation_id` | `string(24) → varchar(24)` | 非空；外键 → `automations.id`（删除时 CASCADE，约束名 `weae_automation_id_foreign`） | — |
| `next_welcome_email_automated_email_id` | `string(24) → varchar(24)` | 外键 → `welcome_email_automated_emails.id`（删除时 NO ACTION，约束名 `weae_next_email_id_foreign`） | — |
| `delay_days` | `integer unsigned → int unsigned` | 非空 | — |
| `subject` | `string(300) → varchar(300)` | 非空 | — |
| `lexical` | `text（fieldtype long） → longtext` | — | — |
| `sender_name` | `string(191) → varchar(191)` | — | — |
| `sender_email` | `string(191) → varchar(191)` | — | — |
| `sender_reply_to` | `string(191) → varchar(191)` | — | — |
| `email_design_setting_id` | `string(24) → varchar(24)` | 非空；外键 → `email_design_settings.id`（删除时 NO ACTION） | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

## welcome_email_automation_runs

来源：`ghost/core/server/data/schema/schema.ts:2817-2865`（schema.ts 表声明），10 列。建表后的结构演进（versions 迁移）：`ghost/core/server/data/migrations/versions/6.29/2026-04-12-20-34-22-add-welcome-email-automation-runs-table.ts:58-58`（建表）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `string(24) → varchar(24)` | 主键；非空 | — |
| `welcome_email_automation_id` | `string(24) → varchar(24)` | 非空；外键 → `automations.id`（删除时 CASCADE，约束名 `wear_automation_id_foreign`） | — |
| `member_id` | `string(24) → varchar(24)` | 非空；外键 → `members.id`（删除时 CASCADE，约束名 `wear_member_id_foreign`） | — |
| `next_welcome_email_automated_email_id` | `string(24) → varchar(24)` | 外键 → `welcome_email_automated_emails.id`（删除时 NO ACTION，约束名 `wear_next_email_id_foreign`） | — |
| `ready_at` | `dateTime → datetime` | — | `welcome_email_automation_runs_ready_at_index` |
| `step_started_at` | `dateTime → datetime` | — | — |
| `step_attempts` | `integer unsigned → int unsigned` | 非空；默认 `0` | — |
| `exit_reason` | `string(50) → varchar(50)` | — | — |
| `created_at` | `dateTime → datetime` | 非空 | — |
| `updated_at` | `dateTime → datetime` | — | — |

索引明细：

- `welcome_email_automation_runs_ready_at_index`：列 `ready_at`。

## 来源

- [1] [oss] TryGhost/Ghost（MIT）commit `9502144` 的 ghost/core/server/data/schema/schema.ts：每张表的「来源」行给出它在 schema.ts 里的声明块与行号。建库时 knex-migrator init（ghost/core/server/data/migrations/init/1-create-tables.ts）按这份声明创建全部表；版本迁移（ghost/core/server/data/migrations/versions/）加删改列时同样以它为准——迁移 helper 把 schema.ts 里的列定义直接交给 commands.addColumn。声明到 DDL 的规则出自 commands.ts 的 createTable/addTableColumn 与 lib/default-index-name.ts、lib/foreign-keys.ts、lib/column-patterns.ts；类型到 MySQL 的映射出自 knex 的 MySQL 方言。
