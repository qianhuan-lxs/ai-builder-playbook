# chatwoot 表结构：会话与消息

> 表由 Rails 迁移创建，`db/schema.rb` 是 ActiveRecord 的结构转储，本文件逐列照录各表 create_table 块里的列、索引、检查约束与文件尾部的数据库外键，由 `scripts/extract/support-chatwoot.mjs` 从源码提取，不做概括。 [1]

> 基线：chatwoot/chatwoot @ c9204f1（主体 MIT Expat；`enterprise/` 目录 Enterprise License）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 7 张表。读法与取舍见 [conversation-message](../conversation-message.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：`db/schema.rb` 里 create_table 块的列，照源码顺序。块内不写 id 列——create_table 未写 `id:` 选项时 ActiveRecord 自动加 `id`（bigserial 主键自增），写 `id: :serial` 时为 serial（integer 自增），写 `id: false` 时没有 id 列（全库仅 `portals_members`）。
- **类型**：ActiveRecord 迁移类型名，照源码写法。对应 PostgreSQL 类型（Rails 8.0 postgresql_adapter 的 NATIVE_DATABASE_TYPES）：string→character varying（默认限长 255，`limit:` 非 255 才写进转储）、text→text、integer→integer、bigint→bigint、float→float（float8）、decimal→decimal(p,s)、datetime→timestamp、boolean→boolean、json/jsonb→json/jsonb、date→date、uuid→uuid、vector→vector（pgvector，`limit:` 是维数）。
- **类型修饰**：照录转储里的 `limit:`（varchar 限长或向量维数）、`precision:`/`scale:`（decimal）、`array:true`（PostgreSQL 数组列）、`precision:nil`（timestamp 不带精度声明）；「—」表示没有修饰。
- **约束与默认值**：`null: false` 记「非空」；`default:` 照录转储的字面量——`'…'` 是文本默认值，`{}`/`[…]` 是 jsonb（数组）默认值的 Ruby 写法，`CURRENT_TIMESTAMP`/`gen_random_uuid()` 这类来自 lambda 写法的默认值是数据库函数；外键来自文件尾的 add_foreign_key（未声明的引用不标，on_delete 行为写在括号里）；检查约束来自 t.check_constraint。
- **索引**：名字照录 t.index 的 `name:`。单列索引标在列上并带（唯一）/（带条件）标记；复合、带条件、表达式（t.index 第一个参数是表达式字符串而非列数组）、非 btree 索引同时在「索引明细」展开列顺序、条件与访问方法。

## conversations

来源：`db/schema.rb:1044-1096`（create_table 块），30 列。触发器 `conversations_before_insert_row_tr`：db/schema.rb:1928-1933。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `serial` | — | 主键；自增 | `index_conversations_on_id_and_account_id`（复合） |
| `account_id` | `integer` | — | 非空 | `index_conversations_on_account_id_and_display_id`（唯一，复合） `index_conversations_on_id_and_account_id`（复合） `conv_acid_inbid_stat_asgnid_idx`（复合） `index_conversations_on_account_newest_message`（复合） `index_conversations_on_account_oldest_message`（复合） `index_conversations_on_account_id_status_created_at`（复合） `index_conversations_on_account_id` `index_conversations_on_assignee_id_and_account_id`（复合） `index_conversations_on_identifier_and_account_id`（复合） `index_conversations_on_status_and_account_id`（复合） |
| `inbox_id` | `integer` | — | 非空 | `conv_acid_inbid_stat_asgnid_idx`（复合） `index_conversations_on_inbox_id` |
| `status` | `integer` | — | 非空；默认 `0` | `conv_acid_inbid_stat_asgnid_idx`（复合） `index_conversations_on_account_id_status_created_at`（复合） `index_conversations_on_status_and_account_id`（复合） `index_conversations_on_status_and_priority`（复合） |
| `assignee_id` | `integer` | — | — | `conv_acid_inbid_stat_asgnid_idx`（复合） `index_conversations_on_assignee_id_and_account_id`（复合） |
| `created_at` | `datetime` | `precision:nil` | 非空 | `index_conversations_on_account_id_status_created_at`（复合） `index_conversations_on_created_at` |
| `updated_at` | `datetime` | `precision:nil` | 非空 | — |
| `contact_id` | `bigint` | — | — | `index_conversations_on_contact_id` |
| `display_id` | `integer` | — | 非空 | `index_conversations_on_account_id_and_display_id`（唯一，复合） `index_conversations_on_account_newest_message`（复合） `index_conversations_on_account_oldest_message`（复合） |
| `contact_last_seen_at` | `datetime` | `precision:nil` | — | — |
| `agent_last_seen_at` | `datetime` | `precision:nil` | — | — |
| `additional_attributes` | `jsonb` | — | 默认 `{}` | — |
| `contact_inbox_id` | `bigint` | — | — | `index_conversations_on_contact_inbox_id` |
| `uuid` | `uuid` | — | 非空；唯一；默认 `gen_random_uuid()` | `index_conversations_on_uuid`（唯一） |
| `identifier` | `string` | — | — | `index_conversations_on_identifier_and_account_id`（复合） |
| `last_activity_at` | `datetime` | `precision:nil` | 非空；默认 `CURRENT_TIMESTAMP` | — |
| `team_id` | `bigint` | — | — | `index_conversations_on_team_id` |
| `campaign_id` | `bigint` | — | — | `index_conversations_on_campaign_id` |
| `snoozed_until` | `datetime` | `precision:nil` | — | — |
| `custom_attributes` | `jsonb` | — | 默认 `{}` | — |
| `assignee_last_seen_at` | `datetime` | `precision:nil` | — | — |
| `first_reply_created_at` | `datetime` | `precision:nil` | — | `index_conversations_on_first_reply_created_at` |
| `priority` | `integer` | — | — | `index_conversations_on_priority` `index_conversations_on_status_and_priority`（复合） |
| `sla_policy_id` | `bigint` | — | — | `index_conversations_on_sla_policy_id`（带条件） |
| `waiting_since` | `datetime` | — | — | `index_conversations_on_waiting_since` |
| `cached_label_list` | `text` | — | — | — |
| `assignee_agent_bot_id` | `bigint` | — | — | — |
| `ai_assignee_type` | `string` | — | — | — |
| `status_changed_at` | `datetime` | — | — | — |
| `last_message_at` | `datetime` | — | — | `index_conversations_on_account_newest_message`（复合） `index_conversations_on_account_oldest_message`（复合） |

索引明细：

- `index_conversations_on_account_id_and_display_id`：唯一；列：`account_id`、`display_id`（照声明顺序）。
- `index_conversations_on_id_and_account_id`：列：`account_id`、`id`（照声明顺序）。
- `conv_acid_inbid_stat_asgnid_idx`：列：`account_id`、`inbox_id`、`status`、`assignee_id`（照声明顺序）。
- `index_conversations_on_account_newest_message`：列：`account_id`、`last_message_at`、`display_id`（照声明顺序）；排序 `{ last_message_at: "DESC NULLS LAST", display_id: :desc }`。
- `index_conversations_on_account_oldest_message`：列：`account_id`、`last_message_at`、`display_id`（照声明顺序）。
- `index_conversations_on_account_id_status_created_at`：列：`account_id`、`status`、`created_at`（照声明顺序）。
- `index_conversations_on_assignee_id_and_account_id`：列：`assignee_id`、`account_id`（照声明顺序）。
- `index_conversations_on_identifier_and_account_id`：列：`identifier`、`account_id`（照声明顺序）。
- `index_conversations_on_sla_policy_id`：条件 `"(sla_policy_id IS NOT NULL)"`。
- `index_conversations_on_status_and_account_id`：列：`status`、`account_id`（照声明顺序）。
- `index_conversations_on_status_and_priority`：列：`status`、`priority`（照声明顺序）。

## messages

来源：`db/schema.rb:1524-1557`（create_table 块），19 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `serial` | — | 主键；自增 | — |
| `content` | `text` | — | — | `index_messages_on_content` |
| `account_id` | `integer` | — | 非空 | `idx_messages_account_content_created`（复合） `index_messages_on_account_created_type`（复合） `index_messages_on_account_id_and_inbox_id`（复合） `index_messages_on_account_id` `index_messages_on_conv_account_created_desc`（复合） `index_messages_on_conversation_account_type_created`（复合） |
| `inbox_id` | `integer` | — | 非空 | `index_messages_on_account_id_and_inbox_id`（复合） `index_messages_on_inbox_id` |
| `conversation_id` | `integer` | — | 非空 | `index_messages_on_conv_account_created_desc`（复合） `index_messages_on_conversation_account_type_created`（复合） `index_messages_on_conversation_id` |
| `message_type` | `integer` | — | 非空 | `index_messages_on_account_created_type`（复合） `index_messages_on_conversation_account_type_created`（复合） |
| `created_at` | `datetime` | `precision:nil` | 非空 | `idx_messages_account_content_created`（复合） `index_messages_on_account_created_type`（复合） `index_messages_on_conv_account_created_desc`（复合） `index_messages_on_conversation_account_type_created`（复合） `index_messages_on_created_at` `index_messages_on_sender_and_created`（复合） |
| `updated_at` | `datetime` | `precision:nil` | 非空 | — |
| `private` | `boolean` | — | 非空；默认 `false` | — |
| `status` | `integer` | — | 默认 `0` | — |
| `source_id` | `text` | — | — | `index_messages_on_source_id` |
| `content_type` | `integer` | — | 非空；默认 `0` | `idx_messages_account_content_created`（复合） |
| `content_attributes` | `json` | — | 默认 `{}` | — |
| `sender_type` | `string` | — | — | `index_messages_on_sender_and_created`（复合） `index_messages_on_sender_type_and_sender_id`（复合） |
| `sender_id` | `bigint` | — | — | `index_messages_on_sender_and_created`（复合） `index_messages_on_sender_type_and_sender_id`（复合） |
| `external_source_ids` | `jsonb` | — | 默认 `{}` | — |
| `additional_attributes` | `jsonb` | — | 默认 `{}` | — |
| `processed_message_content` | `text` | — | — | — |
| `sentiment` | `jsonb` | — | 默认 `{}` | — |

索引明细：

- `idx_messages_account_content_created`：列：`account_id`、`content_type`、`created_at`（照声明顺序）。
- `index_messages_on_account_created_type`：列：`account_id`、`created_at`、`message_type`（照声明顺序）。
- `index_messages_on_account_id_and_inbox_id`：列：`account_id`、`inbox_id`（照声明顺序）。
- `index_messages_on_content`：using :gin（opclass :gin_trgm_ops）。
- `index_messages_on_conv_account_created_desc`：列：`conversation_id`、`account_id`、`created_at`（照声明顺序）；排序 `{ created_at: :desc }`。
- `index_messages_on_conversation_account_type_created`：列：`conversation_id`、`account_id`、`message_type`、`created_at`（照声明顺序）。
- `index_messages_on_sender_and_created`：列：`sender_type`、`sender_id`、`created_at`（照声明顺序）。
- `index_messages_on_sender_type_and_sender_id`：列：`sender_type`、`sender_id`（照声明顺序）。
- `index_messages_on_additional_attributes_campaign_id`：表达式 `((additional_attributes -> 'campaign_id'::text))`；using :gin。

## attachments

来源：`db/schema.rb:253-267`（create_table 块），12 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `serial` | — | 主键；自增 | — |
| `file_type` | `integer` | — | 默认 `0` | — |
| `external_url` | `string` | — | — | — |
| `coordinates_lat` | `float` | — | 默认 `0.0` | — |
| `coordinates_long` | `float` | — | 默认 `0.0` | — |
| `message_id` | `integer` | — | 非空 | `index_attachments_on_message_id` |
| `account_id` | `integer` | — | 非空 | `index_attachments_on_account_id` |
| `created_at` | `datetime` | `precision:nil` | 非空 | — |
| `updated_at` | `datetime` | `precision:nil` | 非空 | — |
| `fallback_title` | `string` | — | — | — |
| `extension` | `string` | — | — | — |
| `meta` | `jsonb` | — | 默认 `{}` | — |

## conversation_participants

来源：`db/schema.rb:1032-1042`（create_table 块），6 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `bigint` | — | 非空 | `index_conversation_participants_on_account_id` |
| `user_id` | `bigint` | — | 非空 | `index_conversation_participants_on_user_id_and_conversation_id`（唯一，复合） `index_conversation_participants_on_user_id` |
| `conversation_id` | `bigint` | — | 非空 | `index_conversation_participants_on_conversation_id` `index_conversation_participants_on_user_id_and_conversation_id`（唯一，复合） |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

索引明细：

- `index_conversation_participants_on_user_id_and_conversation_id`：唯一；列：`user_id`、`conversation_id`（照声明顺序）。

## mentions

来源：`db/schema.rb:1511-1522`（create_table 块），7 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `user_id` | `bigint` | — | 非空 | `index_mentions_on_user_id_and_conversation_id`（唯一，复合） `index_mentions_on_user_id` |
| `conversation_id` | `bigint` | — | 非空 | `index_mentions_on_conversation_id` `index_mentions_on_user_id_and_conversation_id`（唯一，复合） |
| `account_id` | `bigint` | — | 非空 | `index_mentions_on_account_id` |
| `mentioned_at` | `datetime` | `precision:nil` | 非空 | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

索引明细：

- `index_mentions_on_user_id_and_conversation_id`：唯一；列：`user_id`、`conversation_id`（照声明顺序）。

## csat_survey_responses

来源：`db/schema.rb:1194-1213`（create_table 块），13 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `bigint` | — | 非空 | `index_csat_survey_responses_on_account_id` |
| `conversation_id` | `bigint` | — | 非空 | `index_csat_survey_responses_on_conversation_id` |
| `message_id` | `bigint` | — | 非空；唯一 | `index_csat_survey_responses_on_message_id`（唯一） |
| `rating` | `integer` | — | 非空 | — |
| `feedback_message` | `text` | — | — | — |
| `contact_id` | `bigint` | — | 非空 | `index_csat_survey_responses_on_contact_id` |
| `assigned_agent_id` | `bigint` | — | — | `index_csat_survey_responses_on_assigned_agent_id` |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `csat_review_notes` | `text` | — | — | — |
| `review_notes_updated_at` | `datetime` | — | — | — |
| `review_notes_updated_by_id` | `bigint` | — | — | `index_csat_survey_responses_on_review_notes_updated_by_id` |

## calls

来源：`db/schema.rb:331-356`（create_table 块），19 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `bigint` | — | 非空 | `index_calls_on_account_id_and_contact_id`（复合） `index_calls_on_account_id_and_conversation_id`（复合） `index_calls_on_account_id_and_created_at`（复合） |
| `inbox_id` | `bigint` | — | 非空 | — |
| `conversation_id` | `bigint` | — | 非空 | `index_calls_on_account_id_and_conversation_id`（复合） |
| `contact_id` | `bigint` | — | 非空 | `index_calls_on_account_id_and_contact_id`（复合） |
| `message_id` | `bigint` | — | — | `index_calls_on_message_id` |
| `accepted_by_agent_id` | `bigint` | — | — | — |
| `provider_call_id` | `string` | — | 非空 | `index_calls_on_provider_and_provider_call_id`（唯一，复合） |
| `provider` | `integer` | — | 非空；默认 `0` | `index_calls_ringing_on_provider_and_created_at`（复合，带条件） `index_calls_on_provider_and_provider_call_id`（唯一，复合） |
| `direction` | `integer` | — | 非空 | — |
| `status` | `string` | — | 非空；默认 `'ringing'` | — |
| `started_at` | `datetime` | — | — | — |
| `duration_seconds` | `integer` | — | — | — |
| `end_reason` | `string` | — | — | — |
| `meta` | `jsonb` | — | 默认 `{}` | — |
| `transcript` | `text` | — | — | — |
| `created_at` | `datetime` | — | 非空 | `index_calls_on_account_id_and_created_at`（复合） `index_calls_ringing_on_provider_and_created_at`（复合，带条件） |
| `updated_at` | `datetime` | — | 非空 | — |
| `ring_state` | `jsonb` | — | 非空；默认 `{}` | — |

索引明细：

- `index_calls_on_account_id_and_contact_id`：列：`account_id`、`contact_id`（照声明顺序）。
- `index_calls_on_account_id_and_conversation_id`：列：`account_id`、`conversation_id`（照声明顺序）。
- `index_calls_on_account_id_and_created_at`：列：`account_id`、`created_at`（照声明顺序）。
- `index_calls_ringing_on_provider_and_created_at`：列：`provider`、`created_at`（照声明顺序）；条件 `"((status)::text = 'ringing'::text)"`。
- `index_calls_on_provider_and_provider_call_id`：唯一；列：`provider`、`provider_call_id`（照声明顺序）。

## 来源

- [1] [oss] chatwoot/chatwoot @ commit `c9204f1`（主体 MIT Expat；`enterprise/` 目录为专有 Enterprise License）的 `db/schema.rb`：各表的「来源」行给出 create_table 块的行号范围；数据库外键集中在文件尾部 add_foreign_key，行号写在各表的备注里。id 列等隐含定义的规则出自 Rails 8.0 的 postgresql_adapter（NATIVE_DATABASE_TYPES）与 create_table 的默认主键行为。
