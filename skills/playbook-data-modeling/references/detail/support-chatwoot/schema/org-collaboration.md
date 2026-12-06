# chatwoot 表结构：组织协作

> 表由 Rails 迁移创建，`db/schema.rb` 是 ActiveRecord 的结构转储，本文件逐列照录各表 create_table 块里的列、索引、检查约束与文件尾部的数据库外键，由 `scripts/extract/support-chatwoot.mjs` 从源码提取，不做概括。 [1]

> 基线：chatwoot/chatwoot @ c9204f1（主体 MIT Expat；`enterprise/` 目录 Enterprise License）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 12 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：`db/schema.rb` 里 create_table 块的列，照源码顺序。块内不写 id 列——create_table 未写 `id:` 选项时 ActiveRecord 自动加 `id`（bigserial 主键自增），写 `id: :serial` 时为 serial（integer 自增），写 `id: false` 时没有 id 列（全库仅 `portals_members`）。
- **类型**：ActiveRecord 迁移类型名，照源码写法。对应 PostgreSQL 类型（Rails 8.0 postgresql_adapter 的 NATIVE_DATABASE_TYPES）：string→character varying（默认限长 255，`limit:` 非 255 才写进转储）、text→text、integer→integer、bigint→bigint、float→float（float8）、decimal→decimal(p,s)、datetime→timestamp、boolean→boolean、json/jsonb→json/jsonb、date→date、uuid→uuid、vector→vector（pgvector，`limit:` 是维数）。
- **类型修饰**：照录转储里的 `limit:`（varchar 限长或向量维数）、`precision:`/`scale:`（decimal）、`array:true`（PostgreSQL 数组列）、`precision:nil`（timestamp 不带精度声明）；「—」表示没有修饰。
- **约束与默认值**：`null: false` 记「非空」；`default:` 照录转储的字面量——`'…'` 是文本默认值，`{}`/`[…]` 是 jsonb（数组）默认值的 Ruby 写法，`CURRENT_TIMESTAMP`/`gen_random_uuid()` 这类来自 lambda 写法的默认值是数据库函数；外键来自文件尾的 add_foreign_key（未声明的引用不标，on_delete 行为写在括号里）；检查约束来自 t.check_constraint。
- **索引**：名字照录 t.index 的 `name:`。单列索引标在列上并带（唯一）/（带条件）标记；复合、带条件、表达式（t.index 第一个参数是表达式字符串而非列数组）、非 btree 索引同时在「索引明细」展开列顺序、条件与访问方法。

## teams

来源：`db/schema.rb:1798-1809`（create_table 块），9 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `name` | `string` | — | 非空 | `index_teams_on_name_and_account_id`（唯一，复合） |
| `description` | `text` | — | — | — |
| `allow_auto_assign` | `boolean` | — | 默认 `true` | — |
| `account_id` | `bigint` | — | 非空 | `index_teams_on_account_id` `index_teams_on_name_and_account_id`（唯一，复合） |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `icon` | `string` | — | 默认 `''` | — |
| `icon_color` | `string` | — | 默认 `''` | — |

索引明细：

- `index_teams_on_name_and_account_id`：唯一；列：`name`、`account_id`（照声明顺序）。

## team_members

来源：`db/schema.rb:1788-1796`（create_table 块），5 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `team_id` | `bigint` | — | 非空 | `index_team_members_on_team_id_and_user_id`（唯一，复合） `index_team_members_on_team_id` |
| `user_id` | `bigint` | — | 非空 | `index_team_members_on_team_id_and_user_id`（唯一，复合） `index_team_members_on_user_id` |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

索引明细：

- `index_team_members_on_team_id_and_user_id`：唯一；列：`team_id`、`user_id`（照声明顺序）。

## inbox_members

来源：`db/schema.rb:1409-1416`（create_table 块），5 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `serial` | — | 主键；自增 | — |
| `user_id` | `integer` | — | 非空 | `index_inbox_members_on_inbox_id_and_user_id`（唯一，复合） |
| `inbox_id` | `integer` | — | 非空 | `index_inbox_members_on_inbox_id_and_user_id`（唯一，复合） `index_inbox_members_on_inbox_id` |
| `created_at` | `datetime` | `precision:nil` | 非空 | — |
| `updated_at` | `datetime` | `precision:nil` | 非空 | — |

索引明细：

- `index_inbox_members_on_inbox_id_and_user_id`：唯一；列：`inbox_id`、`user_id`（照声明顺序）。

## assignment_policies

来源：`db/schema.rb:236-251`（create_table 块），12 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `bigint` | — | 非空 | `index_assignment_policies_on_account_id_and_name`（唯一，复合） `index_assignment_policies_on_account_id` |
| `name` | `string` | `limit:255` | 非空 | `index_assignment_policies_on_account_id_and_name`（唯一，复合） |
| `description` | `text` | — | — | — |
| `assignment_order` | `integer` | — | 非空；默认 `0` | — |
| `conversation_priority` | `integer` | — | 非空；默认 `0` | — |
| `fair_distribution_limit` | `integer` | — | 非空；默认 `100` | — |
| `fair_distribution_window` | `integer` | — | 非空；默认 `3600` | — |
| `enabled` | `boolean` | — | 非空；默认 `true` | `index_assignment_policies_on_enabled` |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `exclude_older_than_hours` | `integer` | — | 默认 `168` | — |

索引明细：

- `index_assignment_policies_on_account_id_and_name`：唯一；列：`account_id`、`name`（照声明顺序）。

## inbox_assignment_policies

来源：`db/schema.rb:1389-1396`（create_table 块），5 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `inbox_id` | `bigint` | — | 非空；唯一 | `index_inbox_assignment_policies_on_inbox_id`（唯一） |
| `assignment_policy_id` | `bigint` | — | 非空 | `index_inbox_assignment_policies_on_assignment_policy_id` |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

## inbox_capacity_limits

来源：`db/schema.rb:1398-1407`（create_table 块），6 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `agent_capacity_policy_id` | `bigint` | — | 非空 | `idx_on_agent_capacity_policy_id_inbox_id_71c7ec4caf`（唯一，复合） `index_inbox_capacity_limits_on_agent_capacity_policy_id` |
| `inbox_id` | `bigint` | — | 非空 | `idx_on_agent_capacity_policy_id_inbox_id_71c7ec4caf`（唯一，复合） `index_inbox_capacity_limits_on_inbox_id` |
| `conversation_limit` | `integer` | — | 非空 | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

索引明细：

- `idx_on_agent_capacity_policy_id_inbox_id_71c7ec4caf`：唯一；列：`agent_capacity_policy_id`、`inbox_id`（照声明顺序）。

## notification_settings

来源：`db/schema.rb:1571-1579`（create_table 块），7 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `integer` | — | — | `by_account_user`（唯一，复合） |
| `user_id` | `integer` | — | — | `by_account_user`（唯一，复合） |
| `email_flags` | `integer` | — | 非空；默认 `0` | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `push_flags` | `integer` | — | 非空；默认 `0` | — |

索引明细：

- `by_account_user`：唯一；列：`account_id`、`user_id`（照声明顺序）。

## notifications

来源：`db/schema.rb:1592-1612`（create_table 块），14 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `bigint` | — | 非空 | `index_notifications_on_account_id` `idx_notifications_performance`（复合） |
| `user_id` | `bigint` | — | 非空 | `idx_notifications_performance`（复合） `index_notifications_on_user_id` |
| `notification_type` | `integer` | — | 非空 | — |
| `primary_actor_type` | `string` | — | 非空 | `uniq_primary_actor_per_account_notifications`（复合） |
| `primary_actor_id` | `bigint` | — | 非空 | `uniq_primary_actor_per_account_notifications`（复合） |
| `secondary_actor_type` | `string` | — | — | `uniq_secondary_actor_per_account_notifications`（复合） |
| `secondary_actor_id` | `bigint` | — | — | `uniq_secondary_actor_per_account_notifications`（复合） |
| `read_at` | `datetime` | `precision:nil` | — | `idx_notifications_performance`（复合） |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `snoozed_until` | `datetime` | — | — | `idx_notifications_performance`（复合） |
| `last_activity_at` | `datetime` | — | 默认 `CURRENT_TIMESTAMP` | `index_notifications_on_last_activity_at` |
| `meta` | `jsonb` | — | 默认 `{}` | — |

索引明细：

- `uniq_primary_actor_per_account_notifications`：列：`primary_actor_type`、`primary_actor_id`（照声明顺序）。
- `uniq_secondary_actor_per_account_notifications`：列：`secondary_actor_type`、`secondary_actor_id`（照声明顺序）。
- `idx_notifications_performance`：列：`user_id`、`account_id`、`snoozed_until`、`read_at`（照声明顺序）。

## notification_subscriptions

来源：`db/schema.rb:1581-1590`（create_table 块），7 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `user_id` | `bigint` | — | 非空 | `index_notification_subscriptions_on_user_id` |
| `subscription_type` | `integer` | — | 非空 | — |
| `subscription_attributes` | `jsonb` | — | 非空；默认 `{}` | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `identifier` | `text` | — | 唯一 | `index_notification_subscriptions_on_identifier`（唯一） |

## leaves

来源：`db/schema.rb:1481-1497`（create_table 块），12 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `bigint` | — | 非空 | `index_leaves_on_account_id_and_status`（复合） `index_leaves_on_account_id` |
| `user_id` | `bigint` | — | 非空 | `index_leaves_on_user_id` |
| `start_date` | `date` | — | 非空 | — |
| `end_date` | `date` | — | 非空 | — |
| `leave_type` | `integer` | — | 非空；默认 `0` | — |
| `status` | `integer` | — | 非空；默认 `0` | `index_leaves_on_account_id_and_status`（复合） |
| `reason` | `text` | — | — | — |
| `approved_by_id` | `bigint` | — | — | `index_leaves_on_approved_by_id` |
| `approved_at` | `datetime` | — | — | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

索引明细：

- `index_leaves_on_account_id_and_status`：列：`account_id`、`status`（照声明顺序）。

## working_hours

来源：`db/schema.rb:1885-1899`（create_table 块），12 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `inbox_id` | `bigint` | — | — | `index_working_hours_on_inbox_id` |
| `account_id` | `bigint` | — | — | `index_working_hours_on_account_id` |
| `day_of_week` | `integer` | — | 非空 | — |
| `closed_all_day` | `boolean` | — | 默认 `false` | — |
| `open_hour` | `integer` | — | — | — |
| `open_minutes` | `integer` | — | — | — |
| `close_hour` | `integer` | — | — | — |
| `close_minutes` | `integer` | — | — | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `open_all_day` | `boolean` | — | 默认 `false` | — |

## email_templates

来源：`db/schema.rb:1366-1379`（create_table 块），9 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `name` | `string` | — | 非空 | `index_email_templates_on_account_scope`（唯一，复合，带条件） `index_email_templates_on_inbox_scope`（唯一，复合，带条件） `index_email_templates_on_installation_scope`（唯一，复合，带条件） |
| `body` | `text` | — | 非空 | — |
| `account_id` | `integer` | — | — | `index_email_templates_on_account_scope`（唯一，复合，带条件） |
| `template_type` | `integer` | — | 默认 `1` | `index_email_templates_on_account_scope`（唯一，复合，带条件） `index_email_templates_on_inbox_scope`（唯一，复合，带条件） `index_email_templates_on_installation_scope`（唯一，复合，带条件） |
| `locale` | `integer` | — | 非空；默认 `0` | `index_email_templates_on_account_scope`（唯一，复合，带条件） `index_email_templates_on_inbox_scope`（唯一，复合，带条件） `index_email_templates_on_installation_scope`（唯一，复合，带条件） |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `inbox_id` | `integer` | — | — | `index_email_templates_on_inbox_scope`（唯一，复合，带条件） `index_email_templates_on_inbox_id` |

索引明细：

- `index_email_templates_on_account_scope`：唯一；列：`account_id`、`name`、`template_type`、`locale`（照声明顺序）；条件 `"(account_id IS NOT NULL) AND (inbox_id IS NULL)"`。
- `index_email_templates_on_inbox_scope`：唯一；列：`inbox_id`、`name`、`template_type`、`locale`（照声明顺序）；条件 `"(inbox_id IS NOT NULL)"`。
- `index_email_templates_on_installation_scope`：唯一；列：`name`、`template_type`、`locale`（照声明顺序）；条件 `"(account_id IS NULL) AND (inbox_id IS NULL)"`。

## 来源

- [1] [oss] chatwoot/chatwoot @ commit `c9204f1`（主体 MIT Expat；`enterprise/` 目录为专有 Enterprise License）的 `db/schema.rb`：各表的「来源」行给出 create_table 块的行号范围；数据库外键集中在文件尾部 add_foreign_key，行号写在各表的备注里。id 列等隐含定义的规则出自 Rails 8.0 的 postgresql_adapter（NATIVE_DATABASE_TYPES）与 create_table 的默认主键行为。
