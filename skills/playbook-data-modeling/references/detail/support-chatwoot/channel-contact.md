# Chatwoot 子域深读：渠道接入与客户身份（18 张表）

> 本篇涉及的 2 个子域，每张表的全部字段分别见 [schema/channel-contact.md](schema/channel-contact.md)、[schema/contact-identity.md](schema/contact-identity.md)。

覆盖表：inboxes、channel_web_widgets、channel_whatsapp、channel_api、channel_email、channel_facebook_pages、channel_instagram、channel_line、channel_sms、channel_telegram、channel_tiktok、channel_twilio_sms、channel_twitter_profiles、contacts、contact_inboxes、companies、notes、contact_identity_signing_keys。全文路径相对快照根目录；`schema.rb` 指 `db/schema.rb`。基线：chatwoot/chatwoot @ c9204f1（快照经 GitHub tarball 获取）。

## 1. 子域要解决的业务问题

客服产品要接十几种渠道（网页聊天、WhatsApp、Instagram、LINE、Telegram、Twitter/X、TikTok、Twilio 短信语音、Facebook、Email、通用 API、通用 SMS），每种渠道的凭据形态、健康状态、模板缓存完全不同，但会话与消息只有一套。同时，「同一个人」在不同渠道有不同的技术身份（widget session ID、WhatsApp 手机号、邮箱地址），客服需要把多条渠道消息归到同一个客户。Chatwoot 的解法是「inbox 多态收口 + 渠道配置分表 + contacts/contact_inboxes 两级身份」。

## 2. 实体与关系

```mermaid
erDiagram
    accounts ||--o{ inboxes : ""
    inboxes ||--o| channel_web_widgets : "channel_type 指向"
    inboxes ||--o| channel_whatsapp : ""
    inboxes ||--o| channel_email : ""
    contacts ||--o{ contact_inboxes : "一个人多个身份"
    inboxes ||--o{ contact_inboxes : ""
    contacts ||--o{ companies : "company_id"
    contacts ||--o{ notes : ""
    contacts ||--o{ conversations : ""
```

inbox 的 `channel_id + channel_type` 多态外键指向 12 张渠道配置表之一（`schema.rb:1419-1424`）。contact_inboxes 是 (contact, inbox) 上的渠道身份行：`(inbox_id, source_id)` 唯一。

## 3. 每张表的非显然列、约束与索引

### inboxes（`schema.rb:1418-1444`）

- `channel_id` + `channel_type`：多态外键，inbox 自身零渠道知识。
- 运营配置列族：`enable_auto_assignment`、`greeting_enabled/message`、`working_hours_enabled`、`out_of_office_message`、`timezone`、`enable_email_collect`、`csat_survey_enabled` + `csat_config` JSONB、`allow_messages_after_resolved`、`lock_to_single_conversation`、`sender_name_type` 枚举、`business_name`、`auto_assignment_config` JSONB。
- `portal_id` 外键：收件箱可挂知识库门户（聊天侧直接搜帮助文章）。
- 索引：`(channel_id,channel_type)` 多态反查、account_id、portal_id。

### channel_web_widgets（`schema.rb:775-794`）—— 代表性渠道表

- `website_token`/`hmac_token` 唯一：SDK 凭据，前端无账号即可定位收件箱；hmac_token 支持身份校验签名。
- `feature_flags` 整型位图（默认 7）+ `reply_time` 枚举 + 欢迎语列族 + pre_chat_form 两列 + `continuity_via_email` + `allowed_domains`（text 存域名清单）。

### channel_whatsapp（`schema.rb:796-811`）—— 渠道表的健康状态建模

- `phone_number` 唯一；`provider` 默认 "default"（多种 BSP 供应商）；`provider_config` JSONB 存凭据。
- `message_templates` JSONB + `message_templates_last_updated`：WhatsApp 模板缓存落渠道表。
- `phone_number_health` JSONB + `phone_number_health_checked_at` + `phone_number_health_error`（限长 500）：渠道健康状态建模进表，供管理界面展示与告警。

### 其余渠道表要点

- channel_api（`schema.rb:629-641`）：identifier/hmac_token 唯一，`secret`——第三方系统用 HTTP 回调接入的通用壳。
- channel_email（`schema.rb:643-671`）：`email`/`forward_to_email` 双唯一；IMAP/SMTP 凭据列族内联（密码明文列，存储层加密责任）；`provider` + `provider_config` JSONB 支持托管服务商。
- channel_facebook_pages（`schema.rb:673-684`）：`(page_id,account_id)` 复合唯一（同租户不重复接同一页；跨租户接同一页不被约束挡，判断：靠应用层）；`instagram_id` 列说明 FB 页可关联 IG。
- channel_instagram（`schema.rb:686-697`）：`instagram_id` 唯一；`auth_type` 默认 instagram_login；token + expires_at。
- channel_line（`schema.rb:699-707`）：line_channel_id 唯一 + secret/token。
- channel_sms（`schema.rb:709-719`）：phone_number 唯一；`callback_auth_enforced` 默认 true。
- channel_telegram（`schema.rb:721-728`）：bot_token 唯一。
- channel_tiktok（`schema.rb:730-741`）：business_id 唯一；access_token/refresh_token 双 token + 各自过期时间——token 轮换状态机在列层面。
- channel_twilio_sms（`schema.rb:743-762`）：三种寻址方式三种唯一键——`(account_sid,phone_number)`、`messaging_service_sid`、`phone_number`；`medium` 枚举区分 SMS/WhatsApp；`voice_enabled` + `twiml_app_sid` 支持语音；`content_templates` JSONB 缓存。
- channel_twitter_profiles（`schema.rb:764-773`）：`(account_id,profile_id)` 复合唯一；`tweets_enabled`（私聊/公开推文双模式）。

### contacts（`schema.rb:855-886`）

- 身份四字段 `email`/`phone_number`/`identifier`（+name 族）全部可空：匿名访客（Web Widget 未留邮箱）也占行。
- `(email,account_id)` 唯一、`(identifier,account_id)` 唯一：租户内身份唯一；`lower(email),account_id` 表达式索引：大小写不敏感查找。
- `(account_id,last_activity_at)` 按 `DESC NULLS LAST`：联系人列表「最近活跃在前」。
- `(name,email,phone_number,identifier)` GIN trigram：跨字段模糊搜索。
- 两个部分索引（`schema.rb:876,879`）：where 任一身份字段非空——`index_contacts_on_nonempty_fields`（复合条件索引）与 `index_resolved_contact_account_id`（account_id 单列）。业务概念「已识别联系人（resolved contact）」直接落成索引 where 条件。
- `additional_attributes`（渠道导入原始属性）与 `custom_attributes`（自定义字段值）两个 JSONB 分工；`verified_attributes` JSONB 存已验证身份集合；`blocked` 布尔拉黑；`contact_type` 枚举。

### contact_inboxes（`schema.rb:839-853`）

- `(inbox_id, source_id)` 唯一：整个多渠道身份模型的锚——渠道回调按 (收件箱, 渠道内 ID) 直达联系人。
- `source_id` 是 text：不同渠道的 ID 形态不同（UUID、手机号、数字 ID），不定长文本。
- `hmac_verified` 布尔：widget SDK 的 HMAC 身份校验结果。
- `pubsub_token` 唯一：实时推送订阅标识（同 users.pubsub_token 的思路）。
- 索引族：contact_id、inbox_id、source_id 各自单列 + `(contact_id,inbox_id)` 复合——「这个人有哪些入口」「这个收件箱有哪些人」双向都快。

### companies（`schema.rb:813-838` 起始）与 notes（`schema.rb:1559-1569`）

- companies：B2B 客户组织，contacts.company_id 弱关联；列结构未逐列核对（name/domain/description 已见）。
- notes：联系人运营备注，contact_id/user_id 索引——备注独立成表而不是塞 contact 的 JSONB，因为备注是追加型内容。

### contact_identity_signing_keys（`schema.rb:829-838`）

联系人身份签名密钥（HMAC 校验体系），列结构未逐列核对。判断：widget 身份校验升级为非对称签名时密钥需要可轮换，独立成表而不是放渠道配置列。

### 12 张渠道表的约束速查

| 渠道表 | 唯一键（回调定位） | 特有建模 | 出处 |
| --- | --- | --- | --- |
| channel_web_widgets | website_token、hmac_token | feature_flags 位图、pre_chat_form、allowed_domains | `schema.rb:775-794` |
| channel_whatsapp | phone_number | message_templates 缓存 + 健康检查三列 | `schema.rb:796-811` |
| channel_api | identifier、hmac_token | secret、additional_attributes | `schema.rb:629-641` |
| channel_email | email、forward_to_email | IMAP/SMTP 凭据列族、provider_config | `schema.rb:643-671` |
| channel_facebook_pages | (page_id,account_id) | page/user access_token 双列、instagram_id | `schema.rb:673-684` |
| channel_instagram | instagram_id | auth_type、token + expires_at | `schema.rb:686-697` |
| channel_line | line_channel_id | channel_secret/token | `schema.rb:699-707` |
| channel_sms | phone_number | callback_auth_enforced | `schema.rb:709-719` |
| channel_telegram | bot_token | bot_name | `schema.rb:721-728` |
| channel_tiktok | business_id | refresh_token + 双过期时间 | `schema.rb:730-741` |
| channel_twilio_sms | (account_sid,phone_number)、messaging_service_sid、phone_number | medium 枚举、voice_enabled、content_templates | `schema.rb:743-762` |
| channel_twitter_profiles | (account_id,profile_id) | tweets_enabled、OAuth 双 token | `schema.rb:764-773` |

规律：每张渠道表的唯一键 = 该渠道回调请求里必然携带的那个标识——「回调怎么找到渠道」决定了唯一键怎么建。_twilio_sms 有三条唯一键是因为 Twilio 的回调可能带 phone_number 或 messaging_service_sid 两种寻址。

## 4. 状态机与不变量

- 不变量「同收件箱内渠道身份唯一」：contact_inboxes (inbox_id,source_id) 唯一（`schema.rb:849`）。
- 不变量「租户内 email/identifier 唯一」：contacts 两组复合唯一（`schema.rb:882-883`）；空值的跳过由应用层处理（匿名访客行三个身份字段全空）。
- 渠道 token 轮换（channel_tiktok/instagram 的 token + expires_at + refresh_token）：由后台刷新任务驱动，代码未读，流转规则「未读到」。
- `contact_inboxes.hmac_verified` 由 widget SDK 握手写入，无状态流转。
- inboxes 与渠道表之间「一 inbox 一渠道配置行」的不变量：多态外键无数据库级约束，靠应用层（判断）。

## 5. 典型查询与支撑索引

| 查询 | 索引 | 出处 |
| --- | --- | --- |
| Web Widget SDK 按 token 定位收件箱 | channel_web_widgets.website_token 唯一 | `schema.rb:793` |
| WhatsApp 回调按手机号定位渠道 | channel_whatsapp.phone_number 唯一 | `schema.rb:810` |
| 渠道回调：按 (收件箱, 渠道内 ID) 找联系人 | contact_inboxes (inbox_id,source_id) 唯一 | `schema.rb:849` |
| 实时推送：按 pubsub_token 找订阅 | contact_inboxes.pubsub_token 唯一 | `schema.rb:851` |
| 联系人列表：按最近活跃排序 | contacts (account_id,last_activity_at) DESC NULLS LAST | `schema.rb:877` |
| 客服搜索联系人（子串模糊） | contacts 四字段 GIN trigram | `schema.rb:884` |
| 大小写不敏感的邮箱查重 | contacts lower(email),account_id 表达式索引 | `schema.rb:874` |
| 「已识别联系人」列表 | contacts 两个部分索引（where 身份字段非空） | `schema.rb:876,879` |
| 这个人有哪些渠道入口 | contact_inboxes (contact_id,inbox_id) 复合 | `schema.rb:848` |
| 收件箱列表（管理页） | inboxes.account_id 单列 | `schema.rb:1441` |
| 拉黑联系人过滤 | contacts.blocked 单列索引 | `schema.rb:880` |
| 公司视图：组织下所有联系人 | contacts.company_id 单列索引 | `schema.rb:881` |

## 6. 取舍与坑

- **渠道配置分表而不是单表 + JSONB config**：每种渠道的凭据形态差异太大（token/secret 对、用户名密码、OAuth refresh 对），分表才能把「手机号唯一」「bot_token 唯一」这类约束留在数据库层。照搬注意：每加一个渠道要建表 + 建 inbox 映射 + 写回调，渠道多时表数量膨胀（Chatwoot 12 张 channel_*）。
- **多态外键零数据库约束**：inbox.channel_id 指向谁由 channel_type 决定，删渠道表行不会级联删 inbox。判断：靠应用层保证，误删渠道配置会造成悬空 inbox。
- **身份两级（人 / 渠道身份）是客服域的通用解**：直接拿渠道身份当 contact 会让「同人多渠道」变成重复客户；反过来只在 contact 上放手机号/邮箱列又撑不住 widget 匿名会话。contact_inboxes 的 `(inbox_id, source_id)` 唯一是关键一笔——同渠道同身份在同一收件箱收敛，跨收件箱允许重复（同一人在不同收件箱可以有不同的 session）。
- **匿名联系人的唯一性边界**：email 可空 + 复合唯一意味着「两个无邮箱联系人」合法共存，去重靠 identifier 或渠道身份。照搬时想清楚匿名联系人的合并策略（Chatwoot 的合并流程代码未读，进未核实）。
- **部分索引表达业务概念**：「已识别联系人」这种运营概念用 where 条件的部分索引固化，查询与索引同步演进——比应用层手写 `WHERE email != ''` 更容易被优化器利用。
- **渠道凭据明文列**（channel_email 的 smtp_password 等）：存储层加密责任在模型层（Rails encrypts），schema 层看不出加密与否——照搬时必须确认加密机制存在。
- **inbox 的运营配置列族是「开关 + 默认值」模式**：十几个布尔/枚举列各带默认值（auto_assignment 开、greeting 关、timezone UTC），管理界面的每个开关一列。配置项超过 30 个后应考虑 JSONB + 配置 schema 校验（Chatwoot 的 csat_config/auto_assignment_config 已经走向 JSONB）。
- **contact_inboxes.hmac_verified 只存结论不存过程**：widget 的 HMAC 握手校验结果落一列布尔，握手细节（ nonce、时间戳）不落库——身份校验的审计需求弱于支付场景，结论列够用；支付级安全场景需要单独的验证流水表。

## 来源

- [oss] chatwoot/chatwoot @ c9204f1，主体 MIT Expat + `enterprise/` 目录专有 Enterprise License。快照经 GitHub tarball 获取；本文 `schema.rb` 指 `db/schema.rb`，行号以实际读到的文件内容为准。

## 未核实

- channel_facebook_pages 跨租户接同一页的应用层处理未读（判断：不被复合唯一约束挡）。
- contact_identity_signing_keys 的列结构与密钥轮换流程未逐列核对。
- companies 完整列清单未逐列核对。
- 渠道 token 刷新任务的实现未读（channel_tiktok/instagram 的 refresh_token 流转）。
- 联系人合并（同人多身份行合并）流程代码未读。
- channel_email 凭据列是否启用 Rails 加密未读模型代码。
