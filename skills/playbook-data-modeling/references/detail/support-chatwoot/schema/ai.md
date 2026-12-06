# chatwoot 表结构：AI（Captain / Copilot / 会话监控）

> 表由 Rails 迁移创建，`db/schema.rb` 是 ActiveRecord 的结构转储，本文件逐列照录各表 create_table 块里的列、索引、检查约束与文件尾部的数据库外键，由 `scripts/extract/support-chatwoot.mjs` 从源码提取，不做概括。 [1]

> 基线：chatwoot/chatwoot @ c9204f1（主体 MIT Expat；`enterprise/` 目录 Enterprise License）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 24 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：`db/schema.rb` 里 create_table 块的列，照源码顺序。块内不写 id 列——create_table 未写 `id:` 选项时 ActiveRecord 自动加 `id`（bigserial 主键自增），写 `id: :serial` 时为 serial（integer 自增），写 `id: false` 时没有 id 列（全库仅 `portals_members`）。
- **类型**：ActiveRecord 迁移类型名，照源码写法。对应 PostgreSQL 类型（Rails 8.0 postgresql_adapter 的 NATIVE_DATABASE_TYPES）：string→character varying（默认限长 255，`limit:` 非 255 才写进转储）、text→text、integer→integer、bigint→bigint、float→float（float8）、decimal→decimal(p,s)、datetime→timestamp、boolean→boolean、json/jsonb→json/jsonb、date→date、uuid→uuid、vector→vector（pgvector，`limit:` 是维数）。
- **类型修饰**：照录转储里的 `limit:`（varchar 限长或向量维数）、`precision:`/`scale:`（decimal）、`array:true`（PostgreSQL 数组列）、`precision:nil`（timestamp 不带精度声明）；「—」表示没有修饰。
- **约束与默认值**：`null: false` 记「非空」；`default:` 照录转储的字面量——`'…'` 是文本默认值，`{}`/`[…]` 是 jsonb（数组）默认值的 Ruby 写法，`CURRENT_TIMESTAMP`/`gen_random_uuid()` 这类来自 lambda 写法的默认值是数据库函数；外键来自文件尾的 add_foreign_key（未声明的引用不标，on_delete 行为写在括号里）；检查约束来自 t.check_constraint。
- **索引**：名字照录 t.index 的 `name:`。单列索引标在列上并带（唯一）/（带条件）标记；复合、带条件、表达式（t.index 第一个参数是表达式字符串而非列数组）、非 btree 索引同时在「索引明细」展开列顺序、条件与访问方法。

## captain_assistants

来源：`db/schema.rb:442-452`（create_table 块），9 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `name` | `string` | — | 非空 | — |
| `account_id` | `bigint` | — | 非空 | `index_captain_assistants_on_account_id` |
| `description` | `text` | — | — | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `config` | `jsonb` | — | 非空；默认 `{}` | — |
| `response_guidelines` | `jsonb` | — | 默认 `[]` | — |
| `guardrails` | `jsonb` | — | 默认 `[]` | — |

## captain_assistant_responses

来源：`db/schema.rb:424-440`（create_table 块），12 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `question` | `string` | — | 非空 | — |
| `answer` | `text` | — | 非空 | — |
| `embedding` | `vector` | `limit:1536` | — | — |
| `assistant_id` | `bigint` | — | 非空 | `index_captain_assistant_responses_on_assistant_id` |
| `documentable_id` | `bigint` | — | — | `idx_cap_asst_resp_on_documentable`（复合） |
| `account_id` | `bigint` | — | 非空 | `index_captain_assistant_responses_on_account_id` |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `status` | `integer` | — | 非空；默认 `1` | `index_captain_assistant_responses_on_status` |
| `documentable_type` | `string` | — | — | `idx_cap_asst_resp_on_documentable`（复合） |
| `edited` | `boolean` | — | 非空；默认 `false` | — |

索引明细：

- `idx_cap_asst_resp_on_documentable`：列：`documentable_id`、`documentable_type`（照声明顺序）。

## captain_documents

来源：`db/schema.rb:477-496`（create_table 块），13 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `name` | `string` | — | — | — |
| `external_link` | `text` | — | 非空 | — |
| `content` | `text` | — | — | — |
| `assistant_id` | `bigint` | — | 非空 | `idx_captain_documents_on_account_assistant_sync_stats`（复合） `index_captain_documents_on_assistant_id` |
| `account_id` | `bigint` | — | 非空 | `idx_captain_documents_on_account_assistant_sync_stats`（复合） `index_captain_documents_on_account_id_and_sync_status`（复合） `index_captain_documents_on_account_id` |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `status` | `integer` | — | 非空；默认 `0` | `index_captain_documents_on_status` |
| `metadata` | `jsonb` | — | 默认 `{}` | — |
| `sync_status` | `integer` | — | — | `idx_captain_documents_on_account_assistant_sync_stats`（复合） `index_captain_documents_on_account_id_and_sync_status`（复合） |
| `last_synced_at` | `datetime` | — | — | `idx_captain_documents_on_account_assistant_sync_stats`（复合） |
| `last_sync_attempted_at` | `datetime` | — | — | — |

索引明细：

- `idx_captain_documents_on_account_assistant_sync_stats`：列：`account_id`、`assistant_id`、`sync_status`、`last_synced_at`（照声明顺序）。
- `index_captain_documents_on_account_id_and_sync_status`：列：`account_id`、`sync_status`（照声明顺序）。
- `idx_captain_documents_on_assistant_id_and_external_link_md5`：表达式 `assistant_id, md5(external_link)`；唯一。

## captain_faq_suggestions

来源：`db/schema.rb:514-529`（create_table 块），11 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `question` | `string` | — | 非空 | — |
| `answer` | `text` | — | 非空 | — |
| `embedding` | `vector` | `limit:1536` | — | `vector_idx_captain_faq_suggestions_embedding` |
| `assistant_id` | `bigint` | — | 非空 | `idx_cap_faq_suggestions_on_account_assistant_status_language`（复合） `index_captain_faq_suggestions_on_assistant_id` |
| `account_id` | `bigint` | — | 非空 | `index_captain_faq_suggestions_on_account_id` `idx_cap_faq_suggestions_on_account_assistant_status_language`（复合） |
| `language` | `string` | — | 非空；默认 `'en'` | `idx_cap_faq_suggestions_on_account_assistant_status_language`（复合） |
| `source_count` | `integer` | — | 非空；默认 `0` | — |
| `status` | `integer` | — | 非空；默认 `0` | `idx_cap_faq_suggestions_on_account_assistant_status_language`（复合） |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

索引明细：

- `idx_cap_faq_suggestions_on_account_assistant_status_language`：列：`account_id`、`assistant_id`、`status`、`language`（照声明顺序）。
- `vector_idx_captain_faq_suggestions_embedding`：using :ivfflat（opclass :vector_cosine_ops）。

## captain_faq_observations

来源：`db/schema.rb:498-512`（create_table 块），10 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `bigint` | — | 非空 | `index_captain_faq_observations_on_account_id` |
| `conversation_id` | `bigint` | — | 非空 | `idx_captain_faq_observations_on_conversation_and_suggestion`（唯一，复合，带条件） `index_captain_faq_observations_on_conversation_id` |
| `faq_suggestion_id` | `bigint` | — | — | `idx_captain_faq_observations_on_conversation_and_suggestion`（唯一，复合，带条件） `index_captain_faq_observations_on_faq_suggestion_id` |
| `generated_question` | `string` | — | 非空 | — |
| `generated_answer` | `text` | — | 非空 | — |
| `language` | `string` | — | 非空；默认 `'en'` | — |
| `status` | `integer` | — | 非空；默认 `0` | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

索引明细：

- `idx_captain_faq_observations_on_conversation_and_suggestion`：唯一；列：`conversation_id`、`faq_suggestion_id`（照声明顺序）；条件 `"(faq_suggestion_id IS NOT NULL)"`。

## captain_scenarios

来源：`db/schema.rb:592-606`（create_table 块），10 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `title` | `string` | — | — | — |
| `description` | `text` | — | — | — |
| `instruction` | `text` | — | — | — |
| `tools` | `jsonb` | — | 默认 `[]` | — |
| `enabled` | `boolean` | — | 非空；默认 `true` | `index_captain_scenarios_on_assistant_id_and_enabled`（复合） `index_captain_scenarios_on_enabled` |
| `assistant_id` | `bigint` | — | 非空 | `index_captain_scenarios_on_assistant_id_and_enabled`（复合） `index_captain_scenarios_on_assistant_id` |
| `account_id` | `bigint` | — | 非空 | `index_captain_scenarios_on_account_id` |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

索引明细：

- `index_captain_scenarios_on_assistant_id_and_enabled`：列：`assistant_id`、`enabled`（照声明顺序）。

## captain_custom_tools

来源：`db/schema.rb:454-475`（create_table 块），19 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `bigint` | — | 非空 | `index_captain_custom_tools_on_account_id` |
| `slug` | `string` | — | 非空 | `index_captain_custom_tools_on_assistant_id_and_slug`（唯一，复合） |
| `title` | `string` | — | 非空 | — |
| `description` | `text` | — | — | — |
| `http_method` | `string` | — | 非空；默认 `'GET'` | — |
| `endpoint_url` | `text` | — | 非空 | — |
| `request_template` | `text` | — | — | — |
| `response_template` | `text` | — | — | — |
| `auth_type` | `string` | — | 默认 `'none'` | — |
| `auth_config` | `jsonb` | — | 默认 `{}` | — |
| `param_schema` | `jsonb` | — | 默认 `[]` | — |
| `enabled` | `boolean` | — | 非空；默认 `true` | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `assistant_id` | `bigint` | — | — | `index_captain_custom_tools_on_assistant_id_and_slug`（唯一，复合） |
| `headers` | `jsonb` | — | 非空；默认 `{}` | — |
| `source_metadata` | `jsonb` | — | — | — |
| `settings` | `jsonb` | — | 非空；默认 `{}` | — |

索引明细：

- `index_captain_custom_tools_on_assistant_id_and_slug`：唯一；列：`assistant_id`、`slug`（照声明顺序）。

## captain_mcp_servers

来源：`db/schema.rb:541-557`（create_table 块），14 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `bigint` | — | 非空 | `index_captain_mcp_servers_on_account_id` |
| `assistant_id` | `bigint` | — | 非空 | `index_captain_mcp_servers_on_assistant_id_and_url`（唯一，复合） |
| `url` | `text` | — | 非空 | `index_captain_mcp_servers_on_assistant_id_and_url`（唯一，复合） |
| `name` | `string` | — | 非空 | — |
| `auth_type` | `string` | — | 非空；默认 `'none'` | — |
| `auth_header` | `string` | — | — | — |
| `auth_config` | `jsonb` | — | 默认 `{}` | — |
| `oauth_credentials` | `jsonb` | — | 默认 `{}` | — |
| `status` | `string` | — | 非空；默认 `'active'` | — |
| `last_error` | `text` | — | — | — |
| `enabled` | `boolean` | — | 非空；默认 `true` | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

索引明细：

- `index_captain_mcp_servers_on_assistant_id_and_url`：唯一；列：`assistant_id`、`url`（照声明顺序）。

## captain_mcp_tools

来源：`db/schema.rb:559-575`（create_table 块），13 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `bigint` | — | 非空 | `index_captain_mcp_tools_on_account_id` |
| `mcp_server_id` | `bigint` | — | 非空 | `index_captain_mcp_tools_on_mcp_server_id_and_name`（唯一，复合） |
| `name` | `string` | — | 非空 | `index_captain_mcp_tools_on_mcp_server_id_and_name`（唯一，复合） |
| `captain_name` | `string` | — | 非空；唯一 | `index_captain_mcp_tools_on_captain_name`（唯一） |
| `approved_definition` | `jsonb` | — | 非空；默认 `{}` | — |
| `approved_digest` | `string` | — | 非空 | — |
| `param_sources` | `jsonb` | — | 非空；默认 `{}` | — |
| `settings` | `jsonb` | — | 非空；默认 `{}` | — |
| `enabled` | `boolean` | — | 非空；默认 `true` | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `review_state` | `string` | — | 非空；默认 `'current'` | — |

索引明细：

- `index_captain_mcp_tools_on_mcp_server_id_and_name`：唯一；列：`mcp_server_id`、`name`（照声明顺序）。

## captain_inboxes

来源：`db/schema.rb:531-539`（create_table 块），5 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `captain_assistant_id` | `bigint` | — | 非空 | `index_captain_inboxes_on_captain_assistant_id_and_inbox_id`（唯一，复合） `index_captain_inboxes_on_captain_assistant_id` |
| `inbox_id` | `bigint` | — | 非空 | `index_captain_inboxes_on_captain_assistant_id_and_inbox_id`（唯一，复合） `index_captain_inboxes_on_inbox_id` |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

索引明细：

- `index_captain_inboxes_on_captain_assistant_id_and_inbox_id`：唯一；列：`captain_assistant_id`、`inbox_id`（照声明顺序）。

## captain_message_reports

来源：`db/schema.rb:577-590`（create_table 块），9 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `bigint` | — | 非空 | `index_captain_message_reports_on_account_id` |
| `conversation_id` | `bigint` | — | 非空 | `index_captain_message_reports_on_conversation_id` |
| `message_id` | `bigint` | — | 非空 | `index_captain_message_reports_on_message_id` |
| `user_id` | `bigint` | — | 非空 | `index_captain_message_reports_on_user_id` |
| `report_reason` | `string` | — | 非空 | — |
| `description` | `text` | — | — | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

## copilot_threads

来源：`db/schema.rb:1167-1177`（create_table 块），7 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `title` | `string` | — | 非空 | — |
| `user_id` | `bigint` | — | 非空 | `index_copilot_threads_on_user_id` |
| `account_id` | `bigint` | — | 非空 | `index_copilot_threads_on_account_id` |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `assistant_id` | `integer` | — | — | `index_copilot_threads_on_assistant_id` |

## copilot_messages

来源：`db/schema.rb:1109-1118`（create_table 块），7 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `copilot_thread_id` | `bigint` | — | 非空 | `index_copilot_messages_on_copilot_thread_id` |
| `account_id` | `bigint` | — | 非空 | `index_copilot_messages_on_account_id` |
| `message` | `jsonb` | — | 非空；默认 `{}` | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `message_type` | `integer` | — | 默认 `0` | — |

## copilot_runs

来源：`db/schema.rb:1138-1165`（create_table 块），19 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `bigint` | — | 非空 | `index_copilot_runs_on_account_id` |
| `user_id` | `bigint` | — | 非空 | `index_copilot_runs_on_user_id` |
| `copilot_thread_id` | `bigint` | — | 非空 | `index_copilot_runs_on_copilot_thread_id` |
| `copilot_message_id` | `bigint` | — | 唯一 | `index_copilot_runs_on_copilot_message_id`（唯一） |
| `copilot_tool_call_id` | `bigint` | — | 唯一 | `index_copilot_runs_on_copilot_tool_call_id`（唯一） |
| `source_run_id` | `bigint` | — | — | `index_copilot_runs_on_source_run_id` |
| `type` | `string` | — | 非空 | — |
| `status` | `string` | — | 非空；默认 `'queued'` | `index_copilot_runs_awaiting_approval`（带条件） `index_copilot_runs_claimable`（带条件） |
| `context` | `jsonb` | — | 非空；默认 `{}` | — |
| `transcript` | `jsonb` | — | 非空；默认 `{}` | — |
| `total_cost_usd` | `decimal` | `precision:16 scale:10` | 非空；默认 `0.0` | — |
| `cost_complete` | `boolean` | — | 非空；默认 `true` | — |
| `lease_until` | `datetime` | — | — | — |
| `lease_token` | `string` | — | — | — |
| `attempts` | `integer` | — | 非空；默认 `0` | — |
| `error` | `string` | — | — | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

索引明细：

- `index_copilot_runs_awaiting_approval`：条件 `"((status)::text = 'awaiting_approval'::text)"`。
- `index_copilot_runs_claimable`：条件 `"((status)::text = ANY ((ARRAY['queued'::character varying, 'running'::character varying])::text[]))"`。

## copilot_tool_calls

来源：`db/schema.rb:1179-1192`（create_table 块），11 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `copilot_run_id` | `bigint` | — | 非空 | `index_copilot_tool_calls_on_copilot_run_id_and_call_id`（唯一，复合） |
| `call_id` | `string` | — | 非空 | `index_copilot_tool_calls_on_copilot_run_id_and_call_id`（唯一，复合） |
| `name` | `string` | — | 非空 | — |
| `status` | `string` | — | 非空；默认 `'queued'` | `index_copilot_tool_calls_running`（带条件） |
| `arguments` | `jsonb` | — | 非空；默认 `{}` | — |
| `result` | `jsonb` | — | — | — |
| `attempts` | `integer` | — | 非空；默认 `0` | — |
| `error` | `string` | — | — | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

索引明细：

- `index_copilot_tool_calls_on_copilot_run_id_and_call_id`：唯一；列：`copilot_run_id`、`call_id`（照声明顺序）。
- `index_copilot_tool_calls_running`：条件 `"((status)::text = 'running'::text)"`。

## copilot_action_items

来源：`db/schema.rb:1098-1107`（create_table 块），8 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `copilot_run_id` | `bigint` | — | 非空 | `index_copilot_action_items_on_copilot_run_id_and_record_id`（唯一，复合） |
| `record_id` | `bigint` | — | 非空 | `index_copilot_action_items_on_copilot_run_id_and_record_id`（唯一，复合） |
| `status` | `string` | — | 非空 | — |
| `error` | `string` | — | — | — |
| `attempts` | `integer` | — | 非空；默认 `0` | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

索引明细：

- `index_copilot_action_items_on_copilot_run_id_and_record_id`：唯一；列：`copilot_run_id`、`record_id`（照声明顺序）。

## copilot_review_findings

来源：`db/schema.rb:1120-1136`（create_table 块），15 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `copilot_run_id` | `bigint` | — | 非空 | `index_copilot_findings_on_run_and_conversation`（唯一，复合） |
| `conversation_id` | `bigint` | — | 非空 | `index_copilot_findings_on_run_and_conversation`（唯一，复合） |
| `status` | `string` | — | 非空 | — |
| `matched` | `boolean` | — | 非空；默认 `false` | — |
| `category` | `string` | — | — | — |
| `reason` | `text` | — | — | — |
| `screening_score` | `float` | — | — | — |
| `evidence_message_ids` | `jsonb` | — | 非空；默认 `[]` | — |
| `reviewed_message_ids` | `jsonb` | — | 非空；默认 `[]` | — |
| `history_truncated` | `boolean` | — | 非空；默认 `false` | — |
| `attempts` | `integer` | — | 非空；默认 `0` | — |
| `error` | `string` | — | — | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

索引明细：

- `index_copilot_findings_on_run_and_conversation`：唯一；列：`copilot_run_id`、`conversation_id`（照声明顺序）。

## conversation_monitors

来源：`db/schema.rb:978-999`（create_table 块），19 列。数据库外键声明在文件尾的 add_foreign_key（db/schema.rb:1914、1915）。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `bigint` | — | 非空；外键 → `accounts.id`（删除级联） | `index_conversation_monitors_on_account_id` |
| `user_id` | `bigint` | — | 外键 → `users.id`（删除置空） | `index_conversation_monitors_on_user_id` |
| `name` | `string` | — | 非空 | — |
| `condition` | `text` | — | 非空 | — |
| `model` | `string` | — | 非空 | — |
| `threshold` | `float` | — | 非空 | — |
| `history_since` | `datetime` | — | 非空 | — |
| `paused_at` | `datetime` | — | — | — |
| `resumed_at` | `datetime` | — | — | — |
| `deleted_at` | `datetime` | — | — | — |
| `data_revision` | `bigint` | — | 非空；默认 `0` | — |
| `collection_version` | `bigint` | — | 非空；默认 `0` | — |
| `recheck_requested_at` | `datetime` | — | — | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `icon` | `string` | — | 非空；默认 `'chat-3-line'` | — |
| `icon_color` | `string` | — | 非空；默认 `'#3B82F6'` | — |
| `slack_channel_id` | `string` | — | — | — |

## conversation_monitor_scans

来源：`db/schema.rb:940-953`（create_table 块），11 列。数据库外键声明在文件尾的 add_foreign_key（db/schema.rb:1911）。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `monitor_id` | `bigint` | — | 非空；唯一；外键 → `conversation_monitors.id`（删除级联） | `index_monitor_scans_version_kind`（唯一，复合） `index_monitor_scans_initial`（唯一，带条件） |
| `kind` | `string` | — | 非空 | `index_monitor_scans_version_kind`（唯一，复合） |
| `collection_version` | `bigint` | — | 非空 | `index_monitor_scans_version_kind`（唯一，复合） |
| `started_at` | `datetime` | — | 非空 | — |
| `ended_at` | `datetime` | — | 非空 | — |
| `cursor` | `bigint` | — | 非空；默认 `0` | — |
| `enumerated_at` | `datetime` | — | — | — |
| `cancelled_at` | `datetime` | — | — | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

索引明细：

- `index_monitor_scans_version_kind`：唯一；列：`monitor_id`、`collection_version`、`kind`（照声明顺序）。
- `index_monitor_scans_initial`：唯一；条件 `"((kind)::text = 'initial'::text)"`。

## conversation_monitor_work_items

来源：`db/schema.rb:955-976`（create_table 块），18 列。数据库外键声明在文件尾的 add_foreign_key（db/schema.rb:1912、1913）。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `bigint` | — | 非空；外键 → `accounts.id`（删除级联） | `index_conversation_monitor_work_items_on_account_id` |
| `conversation_id` | `bigint` | — | 非空；唯一；外键 → `conversations.id`（删除级联） | `index_conversation_monitor_work_items_on_conversation_id`（唯一） |
| `revision` | `bigint` | — | 非空；默认 `0` | — |
| `processed_revision` | `bigint` | — | 非空；默认 `0` | — |
| `full_history_revision` | `bigint` | — | 非空；默认 `0` | — |
| `generation` | `bigint` | — | 非空；默认 `0` | — |
| `due_at` | `datetime` | — | — | `index_monitor_work_due`（带条件） |
| `lease_token` | `string` | — | — | — |
| `lease_expires_at` | `datetime` | — | — | — |
| `attempts` | `integer` | — | 非空；默认 `0` | — |
| `error_code` | `string` | — | — | — |
| `requested_at` | `datetime` | — | — | — |
| `activity_at` | `datetime` | — | — | — |
| `live_activity_revision` | `bigint` | — | 非空；默认 `0` | — |
| `live_activity_at` | `datetime` | — | — | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

索引明细：

- `index_monitor_work_due`：条件 `"(due_at IS NOT NULL)"`。

## conversation_monitor_evaluations

来源：`db/schema.rb:917-938`（create_table 块），16 列。数据库外键声明在文件尾的 add_foreign_key（db/schema.rb:1908、1909、1910）。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `bigint` | — | 非空；外键 → `accounts.id`（删除级联） | `index_conversation_monitor_evaluations_on_account_id` |
| `monitor_id` | `bigint` | — | 非空；外键 → `conversation_monitors.id`（删除级联） | `index_monitor_evaluations_unique`（唯一，复合） `index_monitor_evaluations_status`（复合） `index_conversation_monitor_evaluations_on_monitor_id` |
| `conversation_id` | `bigint` | — | 非空；外键 → `conversations.id`（删除级联） | `index_conversation_monitor_evaluations_on_conversation_id` `index_monitor_evaluations_unique`（唯一，复合） `index_monitor_evaluations_status`（复合） |
| `status` | `string` | — | 非空；默认 `'pending'` | `index_monitor_evaluations_status`（复合） |
| `input_revision` | `bigint` | — | 非空；默认 `0` | — |
| `generation` | `bigint` | — | 非空；默认 `0` | — |
| `requested_version` | `bigint` | — | — | — |
| `score` | `float` | — | — | — |
| `model` | `string` | — | — | — |
| `error_code` | `string` | — | — | — |
| `matched_at` | `datetime` | — | — | — |
| `evaluated_at` | `datetime` | — | — | — |
| `first_matched_at` | `datetime` | — | — | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

索引明细：

- `index_monitor_evaluations_unique`：唯一；列：`monitor_id`、`conversation_id`（照声明顺序）。
- `index_monitor_evaluations_status`：列：`monitor_id`、`status`、`conversation_id`（照声明顺序）。

## conversation_monitor_automation_deliveries

来源：`db/schema.rb:888-904`（create_table 块），10 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `bigint` | — | 非空 | `index_conversation_monitor_automation_deliveries_on_account_id` |
| `monitor_id` | `bigint` | — | 非空 | `index_monitor_automation_deliveries_unique`（唯一，复合） `index_conversation_monitor_automation_deliveries_on_monitor_id` |
| `automation_rule_id` | `bigint` | — | 非空 | `index_monitor_automation_deliveries_unique`（唯一，复合） `idx_on_automation_rule_id_c6ed670e50` |
| `conversation_id` | `bigint` | — | 非空 | `index_monitor_automation_deliveries_unique`（唯一，复合） `idx_on_conversation_id_ea2ef1d691` |
| `status` | `string` | — | 非空；默认 `'pending'` | `index_monitor_automation_deliveries_sweep`（复合） |
| `skip_reason` | `string` | — | — | — |
| `claimed_at` | `datetime` | — | — | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | `index_monitor_automation_deliveries_sweep`（复合） |

索引明细：

- `index_monitor_automation_deliveries_unique`：唯一；列：`automation_rule_id`、`monitor_id`、`conversation_id`（照声明顺序）。
- `index_monitor_automation_deliveries_sweep`：列：`status`、`updated_at`（照声明顺序）。

## conversation_monitor_daily_usages

来源：`db/schema.rb:906-915`（create_table 块），7 列。数据库外键声明在文件尾的 add_foreign_key（db/schema.rb:1907）。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `bigint` | — | 非空；外键 → `accounts.id`（删除级联） | `index_monitor_daily_usage_unique`（唯一，复合） |
| `usage_date` | `date` | — | 非空 | `index_monitor_daily_usage_unique`（唯一，复合） |
| `calls_count` | `integer` | — | 非空；默认 `0`；检查 `calls_count >= 0` | — |
| `limit_reached_at` | `datetime` | — | — | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

索引明细：

- `index_monitor_daily_usage_unique`：唯一；列：`account_id`、`usage_date`（照声明顺序）。

## conversation_outcomes

来源：`db/schema.rb:1001-1030`（create_table 块），19 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `bigint` | — | 非空 | `idx_conversation_outcomes_on_assistant_handoff_at`（复合） `idx_conversation_outcomes_on_assistant_resolved_at`（复合） `idx_conversation_outcomes_on_assistant_started_at`（复合） `idx_conversation_outcomes_unique_boundary`（唯一，复合） `idx_conversation_outcomes_initial_episode`（唯一，复合，带条件） `idx_conversation_outcomes_open_episode`（唯一，复合，带条件） `index_conversation_outcomes_on_account_id` |
| `assistant_id` | `bigint` | — | 非空 | `idx_conversation_outcomes_on_assistant_handoff_at`（复合） `idx_conversation_outcomes_on_assistant_resolved_at`（复合） `idx_conversation_outcomes_on_assistant_started_at`（复合） `index_conversation_outcomes_on_assistant_id` |
| `conversation_id` | `bigint` | — | 非空 | `idx_conversation_outcomes_unique_boundary`（唯一，复合） `idx_conversation_outcomes_initial_episode`（唯一，复合，带条件） `idx_conversation_outcomes_open_episode`（唯一，复合，带条件） `index_conversation_outcomes_on_conversation_id` |
| `inbox_id` | `bigint` | — | 非空 | `index_conversation_outcomes_on_inbox_id` |
| `first_captain_reply_at` | `datetime` | — | — | — |
| `last_captain_reply_at` | `datetime` | — | — | — |
| `captain_reply_count` | `integer` | — | 非空；默认 `0` | — |
| `first_human_reply_at` | `datetime` | — | — | — |
| `handoff_at` | `datetime` | — | — | `idx_conversation_outcomes_on_assistant_handoff_at`（复合） |
| `handoff_reason_category` | `string` | — | — | — |
| `resolved_at` | `datetime` | — | — | `idx_conversation_outcomes_on_assistant_resolved_at`（复合） |
| `csat_rating` | `integer` | — | — | — |
| `csat_received_at` | `datetime` | — | — | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `episode_trigger` | `string` | — | 非空；默认 `'initial'` | — |
| `started_at` | `datetime` | — | 非空 | `idx_conversation_outcomes_on_assistant_started_at`（复合） `idx_conversation_outcomes_unique_boundary`（唯一，复合） |
| `ended_at` | `datetime` | — | — | — |

索引明细：

- `idx_conversation_outcomes_on_assistant_handoff_at`：列：`account_id`、`assistant_id`、`handoff_at`（照声明顺序）。
- `idx_conversation_outcomes_on_assistant_resolved_at`：列：`account_id`、`assistant_id`、`resolved_at`（照声明顺序）。
- `idx_conversation_outcomes_on_assistant_started_at`：列：`account_id`、`assistant_id`、`started_at`（照声明顺序）。
- `idx_conversation_outcomes_unique_boundary`：唯一；列：`account_id`、`conversation_id`、`started_at`（照声明顺序）。
- `idx_conversation_outcomes_initial_episode`：唯一；列：`account_id`、`conversation_id`（照声明顺序）；条件 `"((episode_trigger)::text = 'initial'::text)"`。
- `idx_conversation_outcomes_open_episode`：唯一；列：`account_id`、`conversation_id`（照声明顺序）；条件 `"(ended_at IS NULL)"`。

## 来源

- [1] [oss] chatwoot/chatwoot @ commit `c9204f1`（主体 MIT Expat；`enterprise/` 目录为专有 Enterprise License）的 `db/schema.rb`：各表的「来源」行给出 create_table 块的行号范围；数据库外键集中在文件尾部 add_foreign_key，行号写在各表的备注里。id 列等隐含定义的规则出自 Rails 8.0 的 postgresql_adapter（NATIVE_DATABASE_TYPES）与 create_table 的默认主键行为。
