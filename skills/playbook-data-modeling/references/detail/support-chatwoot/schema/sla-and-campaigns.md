# chatwoot 表结构：SLA 与营销

> 表由 Rails 迁移创建，`db/schema.rb` 是 ActiveRecord 的结构转储，本文件逐列照录各表 create_table 块里的列、索引、检查约束与文件尾部的数据库外键，由 `scripts/extract/support-chatwoot.mjs` 从源码提取，不做概括。 [1]

> 基线：chatwoot/chatwoot @ c9204f1（主体 MIT Expat；`enterprise/` 目录 Enterprise License）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 5 张表。读法与取舍见 [conversation-message](../conversation-message.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：`db/schema.rb` 里 create_table 块的列，照源码顺序。块内不写 id 列——create_table 未写 `id:` 选项时 ActiveRecord 自动加 `id`（bigserial 主键自增），写 `id: :serial` 时为 serial（integer 自增），写 `id: false` 时没有 id 列（全库仅 `portals_members`）。
- **类型**：ActiveRecord 迁移类型名，照源码写法。对应 PostgreSQL 类型（Rails 8.0 postgresql_adapter 的 NATIVE_DATABASE_TYPES）：string→character varying（默认限长 255，`limit:` 非 255 才写进转储）、text→text、integer→integer、bigint→bigint、float→float（float8）、decimal→decimal(p,s)、datetime→timestamp、boolean→boolean、json/jsonb→json/jsonb、date→date、uuid→uuid、vector→vector（pgvector，`limit:` 是维数）。
- **类型修饰**：照录转储里的 `limit:`（varchar 限长或向量维数）、`precision:`/`scale:`（decimal）、`array:true`（PostgreSQL 数组列）、`precision:nil`（timestamp 不带精度声明）；「—」表示没有修饰。
- **约束与默认值**：`null: false` 记「非空」；`default:` 照录转储的字面量——`'…'` 是文本默认值，`{}`/`[…]` 是 jsonb（数组）默认值的 Ruby 写法，`CURRENT_TIMESTAMP`/`gen_random_uuid()` 这类来自 lambda 写法的默认值是数据库函数；外键来自文件尾的 add_foreign_key（未声明的引用不标，on_delete 行为写在括号里）；检查约束来自 t.check_constraint。
- **索引**：名字照录 t.index 的 `name:`。单列索引标在列上并带（唯一）/（带条件）标记；复合、带条件、表达式（t.index 第一个参数是表达式字符串而非列数组）、非 btree 索引同时在「索引明细」展开列顺序、条件与访问方法。

## sla_policies

来源：`db/schema.rb:1749-1760`（create_table 块），10 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `name` | `string` | — | 非空 | — |
| `first_response_time_threshold` | `float` | — | — | — |
| `next_response_time_threshold` | `float` | — | — | — |
| `only_during_business_hours` | `boolean` | — | 默认 `false` | — |
| `account_id` | `bigint` | — | 非空 | `index_sla_policies_on_account_id` |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `description` | `string` | — | — | — |
| `resolution_time_threshold` | `float` | — | — | — |

## applied_slas

来源：`db/schema.rb:183-195`（create_table 块），8 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `bigint` | — | 非空 | `index_applied_slas_on_account_sla_policy_conversation`（唯一，复合） `index_applied_slas_on_account_id` |
| `sla_policy_id` | `bigint` | — | 非空 | `index_applied_slas_on_account_sla_policy_conversation`（唯一，复合） `index_applied_slas_on_sla_policy_id` |
| `conversation_id` | `bigint` | — | 非空 | `index_applied_slas_on_account_sla_policy_conversation`（唯一，复合） `index_applied_slas_on_conversation_id` |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `sla_status` | `integer` | — | 默认 `0` | — |
| `completed_at` | `datetime` | — | — | — |

索引明细：

- `index_applied_slas_on_account_sla_policy_conversation`：唯一；列：`account_id`、`sla_policy_id`、`conversation_id`（照声明顺序）。

## sla_events

来源：`db/schema.rb:1732-1747`（create_table 块），10 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `applied_sla_id` | `bigint` | — | 非空 | `index_sla_events_on_applied_sla_id` |
| `conversation_id` | `bigint` | — | 非空 | `index_sla_events_on_conversation_id` |
| `account_id` | `bigint` | — | 非空 | `index_sla_events_on_account_id` |
| `sla_policy_id` | `bigint` | — | 非空 | `index_sla_events_on_sla_policy_id` |
| `inbox_id` | `bigint` | — | 非空 | `index_sla_events_on_inbox_id` |
| `event_type` | `integer` | — | — | — |
| `meta` | `jsonb` | — | 默认 `{}` | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

## campaigns

来源：`db/schema.rb:388-414`（create_table 块），21 列。触发器 `campaigns_before_insert_row_tr`：db/schema.rb:1943-1948。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `display_id` | `integer` | — | 非空 | — |
| `title` | `string` | — | 非空 | — |
| `description` | `text` | — | — | — |
| `message` | `text` | — | 非空 | — |
| `sender_id` | `integer` | — | — | — |
| `enabled` | `boolean` | — | 默认 `true` | — |
| `account_id` | `bigint` | — | 非空 | `index_campaigns_on_account_id` |
| `inbox_id` | `bigint` | — | 非空 | `index_campaigns_on_inbox_id` |
| `trigger_rules` | `jsonb` | — | 默认 `{}` | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `campaign_type` | `integer` | — | 非空；默认 `0` | `index_campaigns_on_campaign_type` |
| `campaign_status` | `integer` | — | 非空；默认 `0` | `index_campaigns_on_campaign_status` |
| `audience` | `jsonb` | — | 默认 `[]` | — |
| `scheduled_at` | `datetime` | `precision:nil` | — | `index_campaigns_on_scheduled_at` |
| `trigger_only_during_business_hours` | `boolean` | — | 默认 `false` | — |
| `template_params` | `jsonb` | — | — | — |
| `started_at` | `datetime` | — | — | — |
| `completed_at` | `datetime` | — | — | — |
| `whatsapp_cursor` | `bigint` | — | — | — |

## campaign_recipients

来源：`db/schema.rb:358-386`（create_table 块），19 列。数据库外键声明在文件尾的 add_foreign_key（db/schema.rb:1903、1904、1905、1906）。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `bigint` | — | 非空；外键 → `accounts.id`（删除级联） | `index_campaign_recipients_on_account_id_and_campaign_id`（复合） `index_campaign_recipients_on_account_id` |
| `campaign_id` | `bigint` | — | 非空；外键 → `campaigns.id`（删除级联） | `index_campaign_recipients_on_account_id_and_campaign_id`（复合） `index_campaign_recipients_on_campaign_id_and_contact_id`（唯一，复合） `index_campaign_recipients_on_campaign_id_and_status`（复合） `index_campaign_recipients_on_campaign_id` |
| `contact_id` | `bigint` | — | 非空；外键 → `contacts.id`（删除级联） | `index_campaign_recipients_on_campaign_id_and_contact_id`（唯一，复合） `index_campaign_recipients_on_contact_id` |
| `inbox_id` | `bigint` | — | 非空；外键 → `inboxes.id`（删除级联） | `index_campaign_recipients_on_inbox_id` |
| `source_id` | `string` | — | 唯一 | `index_campaign_recipients_on_source_id`（唯一，带条件） |
| `status` | `integer` | — | 非空；默认 `0` | `index_campaign_recipients_on_campaign_id_and_status`（复合） |
| `error_code` | `string` | — | — | — |
| `error_title` | `string` | — | — | — |
| `error_message` | `text` | — | — | — |
| `message_content` | `text` | — | — | — |
| `sent_at` | `datetime` | — | — | — |
| `delivered_at` | `datetime` | — | — | — |
| `read_at` | `datetime` | — | — | — |
| `failed_at` | `datetime` | — | — | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `contact_inbox_id` | `bigint` | — | — | `index_campaign_recipients_on_contact_inbox_id` |
| `send_attempted_at` | `datetime` | — | — | — |

索引明细：

- `index_campaign_recipients_on_account_id_and_campaign_id`：列：`account_id`、`campaign_id`（照声明顺序）。
- `index_campaign_recipients_on_campaign_id_and_contact_id`：唯一；列：`campaign_id`、`contact_id`（照声明顺序）。
- `index_campaign_recipients_on_campaign_id_and_status`：列：`campaign_id`、`status`（照声明顺序）。
- `index_campaign_recipients_on_source_id`：唯一；条件 `"(source_id IS NOT NULL)"`。

## 来源

- [1] [oss] chatwoot/chatwoot @ commit `c9204f1`（主体 MIT Expat；`enterprise/` 目录为专有 Enterprise License）的 `db/schema.rb`：各表的「来源」行给出 create_table 块的行号范围；数据库外键集中在文件尾部 add_foreign_key，行号写在各表的备注里。id 列等隐含定义的规则出自 Rails 8.0 的 postgresql_adapter（NATIVE_DATABASE_TYPES）与 create_table 的默认主键行为。
