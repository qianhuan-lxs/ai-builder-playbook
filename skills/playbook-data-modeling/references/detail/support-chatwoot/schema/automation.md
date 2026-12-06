# chatwoot 表结构：自动化与效率

> 表由 Rails 迁移创建，`db/schema.rb` 是 ActiveRecord 的结构转储，本文件逐列照录各表 create_table 块里的列、索引、检查约束与文件尾部的数据库外键，由 `scripts/extract/support-chatwoot.mjs` 从源码提取，不做概括。 [1]

> 基线：chatwoot/chatwoot @ c9204f1（主体 MIT Expat；`enterprise/` 目录 Enterprise License）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 8 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：`db/schema.rb` 里 create_table 块的列，照源码顺序。块内不写 id 列——create_table 未写 `id:` 选项时 ActiveRecord 自动加 `id`（bigserial 主键自增），写 `id: :serial` 时为 serial（integer 自增），写 `id: false` 时没有 id 列（全库仅 `portals_members`）。
- **类型**：ActiveRecord 迁移类型名，照源码写法。对应 PostgreSQL 类型（Rails 8.0 postgresql_adapter 的 NATIVE_DATABASE_TYPES）：string→character varying（默认限长 255，`limit:` 非 255 才写进转储）、text→text、integer→integer、bigint→bigint、float→float（float8）、decimal→decimal(p,s)、datetime→timestamp、boolean→boolean、json/jsonb→json/jsonb、date→date、uuid→uuid、vector→vector（pgvector，`limit:` 是维数）。
- **类型修饰**：照录转储里的 `limit:`（varchar 限长或向量维数）、`precision:`/`scale:`（decimal）、`array:true`（PostgreSQL 数组列）、`precision:nil`（timestamp 不带精度声明）；「—」表示没有修饰。
- **约束与默认值**：`null: false` 记「非空」；`default:` 照录转储的字面量——`'…'` 是文本默认值，`{}`/`[…]` 是 jsonb（数组）默认值的 Ruby 写法，`CURRENT_TIMESTAMP`/`gen_random_uuid()` 这类来自 lambda 写法的默认值是数据库函数；外键来自文件尾的 add_foreign_key（未声明的引用不标，on_delete 行为写在括号里）；检查约束来自 t.check_constraint。
- **索引**：名字照录 t.index 的 `name:`。单列索引标在列上并带（唯一）/（带条件）标记；复合、带条件、表达式（t.index 第一个参数是表达式字符串而非列数组）、非 btree 索引同时在「索引明细」展开列顺序、条件与访问方法。

## automation_rules

来源：`db/schema.rb:314-329`（create_table 块），13 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `bigint` | — | 非空 | `index_automation_rules_on_account_id` |
| `name` | `string` | — | 非空 | — |
| `description` | `text` | — | — | — |
| `event_name` | `string` | — | 非空 | — |
| `conditions` | `jsonb` | — | 非空；默认 `'{}'` | — |
| `actions` | `jsonb` | — | 非空；默认 `'{}'` | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `active` | `boolean` | — | 非空；默认 `true` | — |
| `execution_delay` | `integer` | — | — | — |
| `monitor_id` | `bigint` | — | — | `index_automation_rules_on_monitor_id` |
| `monitor_event_activated_at` | `datetime` | — | — | — |

## automation_rule_pending_executions

来源：`db/schema.rb:295-312`（create_table 块），11 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `automation_rule_id` | `bigint` | — | 非空 | `uniq_automation_pending_execution_episode`（唯一，复合） `index_automation_rule_pending_executions_on_automation_rule_id` |
| `conversation_id` | `bigint` | — | 非空 | `uniq_automation_pending_execution_episode`（唯一，复合） `index_automation_rule_pending_executions_on_conversation_id` |
| `account_id` | `bigint` | — | 非空 | `index_automation_rule_pending_executions_on_account_id` |
| `message_id` | `bigint` | — | — | — |
| `due_at` | `datetime` | — | 非空 | `index_automation_rule_pending_executions_on_status_and_due_at`（复合） |
| `episode_key` | `string` | — | 非空 | `uniq_automation_pending_execution_episode`（唯一，复合） |
| `status` | `integer` | — | 非空；默认 `0` | `index_automation_rule_pending_executions_on_status_and_due_at`（复合） `index_automation_pending_executions_on_status_and_updated_at`（复合） |
| `skip_reason` | `string` | — | — | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | `index_automation_pending_executions_on_status_and_updated_at`（复合） |

索引明细：

- `uniq_automation_pending_execution_episode`：唯一；列：`automation_rule_id`、`conversation_id`、`episode_key`（照声明顺序）。
- `index_automation_rule_pending_executions_on_status_and_due_at`：列：`status`、`due_at`（照声明顺序）。
- `index_automation_pending_executions_on_status_and_updated_at`：列：`status`、`updated_at`（照声明顺序）。

## canned_responses

来源：`db/schema.rb:416-422`（create_table 块），6 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `serial` | — | 主键；自增 | — |
| `account_id` | `integer` | — | 非空 | — |
| `short_code` | `string` | — | — | — |
| `content` | `text` | — | — | — |
| `created_at` | `datetime` | `precision:nil` | 非空 | — |
| `updated_at` | `datetime` | `precision:nil` | 非空 | — |

## macros

来源：`db/schema.rb:1499-1509`（create_table 块），9 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `bigint` | — | 非空 | `index_macros_on_account_id` |
| `name` | `string` | — | 非空 | — |
| `visibility` | `integer` | — | 默认 `0` | — |
| `created_by_id` | `bigint` | — | — | — |
| `updated_by_id` | `bigint` | — | — | — |
| `actions` | `jsonb` | — | 非空；默认 `{}` | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

## labels

来源：`db/schema.rb:1469-1479`（create_table 块），8 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `title` | `string` | — | — | `index_labels_on_title_and_account_id`（唯一，复合） |
| `description` | `text` | — | — | — |
| `color` | `string` | — | 非空；默认 `'#1f93ff'` | — |
| `show_on_sidebar` | `boolean` | — | — | — |
| `account_id` | `bigint` | — | — | `index_labels_on_account_id` `index_labels_on_title_and_account_id`（唯一，复合） |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

索引明细：

- `index_labels_on_title_and_account_id`：唯一；列：`title`、`account_id`（照声明顺序）。

## taggings

来源：`db/schema.rb:1762-1779`（create_table 块），8 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `serial` | — | 主键；自增 | — |
| `tag_id` | `integer` | — | — | `taggings_idx`（唯一，复合） `index_taggings_on_tag_id` |
| `taggable_type` | `string` | — | — | `taggings_idx`（唯一，复合） `index_taggings_on_taggable_id_and_taggable_type_and_context`（复合） `taggings_idy`（复合） `index_taggings_on_taggable_type` |
| `taggable_id` | `integer` | — | — | `taggings_idx`（唯一，复合） `index_taggings_on_taggable_id_and_taggable_type_and_context`（复合） `taggings_idy`（复合） `index_taggings_on_taggable_id` |
| `tagger_type` | `string` | — | — | `taggings_idx`（唯一，复合） `index_taggings_on_tagger_id_and_tagger_type`（复合） |
| `tagger_id` | `integer` | — | — | `taggings_idx`（唯一，复合） `taggings_idy`（复合） `index_taggings_on_tagger_id_and_tagger_type`（复合） `index_taggings_on_tagger_id` |
| `context` | `string` | `limit:128` | — | `index_taggings_on_context` `taggings_idx`（唯一，复合） `index_taggings_on_taggable_id_and_taggable_type_and_context`（复合） `taggings_idy`（复合） |
| `created_at` | `datetime` | `precision:nil` | — | — |

索引明细：

- `taggings_idx`：唯一；列：`tag_id`、`taggable_id`、`taggable_type`、`context`、`tagger_id`、`tagger_type`（照声明顺序）。
- `index_taggings_on_taggable_id_and_taggable_type_and_context`：列：`taggable_id`、`taggable_type`、`context`（照声明顺序）。
- `taggings_idy`：列：`taggable_id`、`taggable_type`、`tagger_id`、`context`（照声明顺序）。
- `index_taggings_on_tagger_id_and_tagger_type`：列：`tagger_id`、`tagger_type`（照声明顺序）。

## tags

来源：`db/schema.rb:1781-1786`（create_table 块），3 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `serial` | — | 主键；自增 | — |
| `name` | `string` | — | 唯一 | `index_tags_on_name`（唯一） |
| `taggings_count` | `integer` | — | 默认 `0` | — |

索引明细：

- `tags_name_trgm_idx`：表达式 `lower((name)::text) gin_trgm_ops`；using :gin。

## custom_filters

来源：`db/schema.rb:1232-1242`（create_table 块），8 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `name` | `string` | — | 非空 | — |
| `filter_type` | `integer` | — | 非空；默认 `0` | — |
| `query` | `jsonb` | — | 非空；默认 `'{}'` | — |
| `account_id` | `bigint` | — | 非空 | `index_custom_filters_on_account_id` |
| `user_id` | `bigint` | — | 非空 | `index_custom_filters_on_user_id` |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

## 来源

- [1] [oss] chatwoot/chatwoot @ commit `c9204f1`（主体 MIT Expat；`enterprise/` 目录为专有 Enterprise License）的 `db/schema.rb`：各表的「来源」行给出 create_table 块的行号范围；数据库外键集中在文件尾部 add_foreign_key，行号写在各表的备注里。id 列等隐含定义的规则出自 Rails 8.0 的 postgresql_adapter（NATIVE_DATABASE_TYPES）与 create_table 的默认主键行为。
