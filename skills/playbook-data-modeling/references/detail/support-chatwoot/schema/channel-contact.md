# chatwoot 表结构：渠道接入

> 表由 Rails 迁移创建，`db/schema.rb` 是 ActiveRecord 的结构转储，本文件逐列照录各表 create_table 块里的列、索引、检查约束与文件尾部的数据库外键，由 `scripts/extract/support-chatwoot.mjs` 从源码提取，不做概括。 [1]

> 基线：chatwoot/chatwoot @ c9204f1（主体 MIT Expat；`enterprise/` 目录 Enterprise License）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 13 张表。读法与取舍见 [channel-contact](../channel-contact.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：`db/schema.rb` 里 create_table 块的列，照源码顺序。块内不写 id 列——create_table 未写 `id:` 选项时 ActiveRecord 自动加 `id`（bigserial 主键自增），写 `id: :serial` 时为 serial（integer 自增），写 `id: false` 时没有 id 列（全库仅 `portals_members`）。
- **类型**：ActiveRecord 迁移类型名，照源码写法。对应 PostgreSQL 类型（Rails 8.0 postgresql_adapter 的 NATIVE_DATABASE_TYPES）：string→character varying（默认限长 255，`limit:` 非 255 才写进转储）、text→text、integer→integer、bigint→bigint、float→float（float8）、decimal→decimal(p,s)、datetime→timestamp、boolean→boolean、json/jsonb→json/jsonb、date→date、uuid→uuid、vector→vector（pgvector，`limit:` 是维数）。
- **类型修饰**：照录转储里的 `limit:`（varchar 限长或向量维数）、`precision:`/`scale:`（decimal）、`array:true`（PostgreSQL 数组列）、`precision:nil`（timestamp 不带精度声明）；「—」表示没有修饰。
- **约束与默认值**：`null: false` 记「非空」；`default:` 照录转储的字面量——`'…'` 是文本默认值，`{}`/`[…]` 是 jsonb（数组）默认值的 Ruby 写法，`CURRENT_TIMESTAMP`/`gen_random_uuid()` 这类来自 lambda 写法的默认值是数据库函数；外键来自文件尾的 add_foreign_key（未声明的引用不标，on_delete 行为写在括号里）；检查约束来自 t.check_constraint。
- **索引**：名字照录 t.index 的 `name:`。单列索引标在列上并带（唯一）/（带条件）标记；复合、带条件、表达式（t.index 第一个参数是表达式字符串而非列数组）、非 btree 索引同时在「索引明细」展开列顺序、条件与访问方法。

## inboxes

来源：`db/schema.rb:1418-1444`（create_table 块），23 列。数据库外键声明在文件尾的 add_foreign_key（db/schema.rb:1918）。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `serial` | — | 主键；自增 | — |
| `channel_id` | `integer` | — | 非空 | `index_inboxes_on_channel_id_and_channel_type`（复合） |
| `account_id` | `integer` | — | 非空 | `index_inboxes_on_account_id` |
| `name` | `string` | — | 非空 | — |
| `created_at` | `datetime` | `precision:nil` | 非空 | — |
| `updated_at` | `datetime` | `precision:nil` | 非空 | — |
| `channel_type` | `string` | — | — | `index_inboxes_on_channel_id_and_channel_type`（复合） |
| `enable_auto_assignment` | `boolean` | — | 默认 `true` | — |
| `greeting_enabled` | `boolean` | — | 默认 `false` | — |
| `greeting_message` | `string` | — | — | — |
| `email_address` | `string` | — | — | — |
| `working_hours_enabled` | `boolean` | — | 默认 `false` | — |
| `out_of_office_message` | `string` | — | — | — |
| `timezone` | `string` | — | 默认 `'UTC'` | — |
| `enable_email_collect` | `boolean` | — | 默认 `true` | — |
| `csat_survey_enabled` | `boolean` | — | 默认 `false` | — |
| `allow_messages_after_resolved` | `boolean` | — | 默认 `true` | — |
| `auto_assignment_config` | `jsonb` | — | 默认 `{}` | — |
| `lock_to_single_conversation` | `boolean` | — | 非空；默认 `false` | — |
| `portal_id` | `bigint` | — | 外键 → `portals.id` | `index_inboxes_on_portal_id` |
| `sender_name_type` | `integer` | — | 非空；默认 `0` | — |
| `business_name` | `string` | — | — | — |
| `csat_config` | `jsonb` | — | 非空；默认 `{}` | — |

索引明细：

- `index_inboxes_on_channel_id_and_channel_type`：列：`channel_id`、`channel_type`（照声明顺序）。

## channel_web_widgets

来源：`db/schema.rb:775-794`（create_table 块），17 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `serial` | — | 主键；自增 | — |
| `website_url` | `string` | — | — | — |
| `account_id` | `integer` | — | — | — |
| `created_at` | `datetime` | `precision:nil` | 非空 | — |
| `updated_at` | `datetime` | `precision:nil` | 非空 | — |
| `website_token` | `string` | — | 唯一 | `index_channel_web_widgets_on_website_token`（唯一） |
| `widget_color` | `string` | — | 默认 `'#1f93ff'` | — |
| `welcome_title` | `string` | — | — | — |
| `welcome_tagline` | `string` | — | — | — |
| `feature_flags` | `integer` | — | 非空；默认 `7` | — |
| `reply_time` | `integer` | — | 默认 `0` | — |
| `hmac_token` | `string` | — | 唯一 | `index_channel_web_widgets_on_hmac_token`（唯一） |
| `pre_chat_form_enabled` | `boolean` | — | 默认 `false` | — |
| `pre_chat_form_options` | `jsonb` | — | 默认 `{}` | — |
| `hmac_mandatory` | `boolean` | — | 默认 `false` | — |
| `continuity_via_email` | `boolean` | — | 非空；默认 `true` | — |
| `allowed_domains` | `text` | — | 默认 `''` | — |

## channel_whatsapp

来源：`db/schema.rb:796-811`（create_table 块），13 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `integer` | — | 非空 | — |
| `business_management_token` | `text` | — | — | — |
| `phone_number` | `string` | — | 非空；唯一 | `index_channel_whatsapp_on_phone_number`（唯一） |
| `provider` | `string` | — | 默认 `'default'` | — |
| `provider_config` | `jsonb` | — | 默认 `{}` | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `message_templates` | `jsonb` | — | 默认 `{}` | — |
| `message_templates_last_updated` | `datetime` | `precision:nil` | — | — |
| `phone_number_health` | `jsonb` | — | 非空；默认 `{}` | — |
| `phone_number_health_checked_at` | `datetime` | — | — | `index_channel_whatsapp_on_phone_number_health_checked_at` |
| `phone_number_health_error` | `string` | `limit:500` | — | — |

## channel_api

来源：`db/schema.rb:629-641`（create_table 块），10 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `integer` | — | 非空 | — |
| `webhook_url` | `string` | — | — | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `identifier` | `string` | — | 唯一 | `index_channel_api_on_identifier`（唯一） |
| `hmac_token` | `string` | — | 唯一 | `index_channel_api_on_hmac_token`（唯一） |
| `hmac_mandatory` | `boolean` | — | 默认 `false` | — |
| `additional_attributes` | `jsonb` | — | 默认 `{}` | — |
| `secret` | `string` | — | — | — |

## channel_email

来源：`db/schema.rb:643-671`（create_table 块），26 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `integer` | — | 非空 | — |
| `email` | `string` | — | 非空；唯一 | `index_channel_email_on_email`（唯一） |
| `forward_to_email` | `string` | — | 非空；唯一 | `index_channel_email_on_forward_to_email`（唯一） |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `imap_enabled` | `boolean` | — | 默认 `false` | — |
| `imap_address` | `string` | — | 默认 `''` | — |
| `imap_port` | `integer` | — | 默认 `0` | — |
| `imap_login` | `string` | — | 默认 `''` | — |
| `imap_password` | `string` | — | 默认 `''` | — |
| `imap_enable_ssl` | `boolean` | — | 默认 `true` | — |
| `smtp_enabled` | `boolean` | — | 默认 `false` | — |
| `smtp_address` | `string` | — | 默认 `''` | — |
| `smtp_port` | `integer` | — | 默认 `0` | — |
| `smtp_login` | `string` | — | 默认 `''` | — |
| `smtp_password` | `string` | — | 默认 `''` | — |
| `smtp_domain` | `string` | — | 默认 `''` | — |
| `smtp_enable_starttls_auto` | `boolean` | — | 默认 `true` | — |
| `smtp_authentication` | `string` | — | 默认 `'login'` | — |
| `smtp_openssl_verify_mode` | `string` | — | 默认 `'none'` | — |
| `smtp_enable_ssl_tls` | `boolean` | — | 默认 `false` | — |
| `provider_config` | `jsonb` | — | 默认 `{}` | — |
| `provider` | `string` | — | — | — |
| `imap_authentication` | `string` | — | 默认 `'plain'` | — |
| `verified_for_sending` | `boolean` | — | 非空；默认 `false` | — |

## channel_facebook_pages

来源：`db/schema.rb:673-684`（create_table 块），9 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `serial` | — | 主键；自增 | — |
| `page_id` | `string` | — | 非空 | `index_channel_facebook_pages_on_page_id_and_account_id`（唯一，复合） `index_channel_facebook_pages_on_page_id` |
| `user_access_token` | `string` | — | 非空 | — |
| `page_access_token` | `string` | — | 非空 | — |
| `account_id` | `integer` | — | 非空 | `index_channel_facebook_pages_on_page_id_and_account_id`（唯一，复合） |
| `created_at` | `datetime` | `precision:nil` | 非空 | — |
| `updated_at` | `datetime` | `precision:nil` | 非空 | — |
| `instagram_id` | `string` | — | — | — |
| `provider_name` | `string` | — | — | — |

索引明细：

- `index_channel_facebook_pages_on_page_id_and_account_id`：唯一；列：`page_id`、`account_id`（照声明顺序）。

## channel_instagram

来源：`db/schema.rb:686-697`（create_table 块），10 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `access_token` | `string` | — | 非空 | — |
| `expires_at` | `datetime` | — | — | — |
| `account_id` | `integer` | — | 非空 | — |
| `instagram_id` | `string` | — | 非空；唯一 | `index_channel_instagram_on_instagram_id`（唯一） |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `provider_name` | `string` | — | — | — |
| `auth_type` | `string` | — | 非空；默认 `'instagram_login'` | — |
| `configuration_id` | `string` | — | — | — |

## channel_line

来源：`db/schema.rb:699-707`（create_table 块），7 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `integer` | — | 非空 | — |
| `line_channel_id` | `string` | — | 非空；唯一 | `index_channel_line_on_line_channel_id`（唯一） |
| `line_channel_secret` | `string` | — | 非空 | — |
| `line_channel_token` | `string` | — | 非空 | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

## channel_sms

来源：`db/schema.rb:709-719`（create_table 块），9 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `integer` | — | 非空 | — |
| `phone_number` | `string` | — | 非空；唯一 | `index_channel_sms_on_phone_number`（唯一） |
| `provider` | `string` | — | 默认 `'default'` | — |
| `provider_config` | `jsonb` | — | 默认 `{}` | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `secret` | `string` | — | — | — |
| `callback_auth_enforced` | `boolean` | — | 非空；默认 `true` | — |

## channel_telegram

来源：`db/schema.rb:721-728`（create_table 块），6 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `bot_name` | `string` | — | — | — |
| `account_id` | `integer` | — | 非空 | — |
| `bot_token` | `string` | — | 非空；唯一 | `index_channel_telegram_on_bot_token`（唯一） |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

## channel_tiktok

来源：`db/schema.rb:730-741`（create_table 块），10 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `integer` | — | 非空 | — |
| `business_id` | `string` | — | 非空；唯一 | `index_channel_tiktok_on_business_id`（唯一） |
| `access_token` | `string` | — | 非空 | — |
| `expires_at` | `datetime` | — | 非空 | — |
| `refresh_token` | `string` | — | 非空 | — |
| `refresh_token_expires_at` | `datetime` | — | 非空 | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `provider_name` | `string` | — | — | — |

## channel_twilio_sms

来源：`db/schema.rb:743-762`（create_table 块），16 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `phone_number` | `string` | — | 唯一 | `index_channel_twilio_sms_on_account_sid_and_phone_number`（唯一，复合） `index_channel_twilio_sms_on_phone_number`（唯一） |
| `auth_token` | `string` | — | 非空 | — |
| `account_sid` | `string` | — | 非空 | `index_channel_twilio_sms_on_account_sid_and_phone_number`（唯一，复合） |
| `account_id` | `integer` | — | 非空 | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `medium` | `integer` | — | 默认 `0` | — |
| `messaging_service_sid` | `string` | — | 唯一 | `index_channel_twilio_sms_on_messaging_service_sid`（唯一） |
| `api_key_sid` | `string` | — | — | — |
| `content_templates` | `jsonb` | — | 默认 `{}` | — |
| `content_templates_last_updated` | `datetime` | — | — | — |
| `voice_enabled` | `boolean` | — | 非空；默认 `false` | — |
| `twiml_app_sid` | `string` | — | — | — |
| `api_key_secret` | `string` | — | — | — |
| `provider_config` | `jsonb` | — | 默认 `{}` | — |

索引明细：

- `index_channel_twilio_sms_on_account_sid_and_phone_number`：唯一；列：`account_sid`、`phone_number`（照声明顺序）。

## channel_twitter_profiles

来源：`db/schema.rb:764-773`（create_table 块），8 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `profile_id` | `string` | — | 非空 | `index_channel_twitter_profiles_on_account_id_and_profile_id`（唯一，复合） |
| `twitter_access_token` | `string` | — | 非空 | — |
| `twitter_access_token_secret` | `string` | — | 非空 | — |
| `account_id` | `integer` | — | 非空 | `index_channel_twitter_profiles_on_account_id_and_profile_id`（唯一，复合） |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `tweets_enabled` | `boolean` | — | 默认 `true` | — |

索引明细：

- `index_channel_twitter_profiles_on_account_id_and_profile_id`：唯一；列：`account_id`、`profile_id`（照声明顺序）。

## 来源

- [1] [oss] chatwoot/chatwoot @ commit `c9204f1`（主体 MIT Expat；`enterprise/` 目录为专有 Enterprise License）的 `db/schema.rb`：各表的「来源」行给出 create_table 块的行号范围；数据库外键集中在文件尾部 add_foreign_key，行号写在各表的备注里。id 列等隐含定义的规则出自 Rails 8.0 的 postgresql_adapter（NATIVE_DATABASE_TYPES）与 create_table 的默认主键行为。
