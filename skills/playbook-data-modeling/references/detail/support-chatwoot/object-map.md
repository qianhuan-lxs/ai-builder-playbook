# Chatwoot 领域对象全景

> 基线：chatwoot/chatwoot @ c9204f1（主体 MIT Expat；`enterprise/` 目录 Enterprise License）。`路径:行号` 相对快照根目录，只对该 commit 有效。

Chatwoot 是多租户 SaaS 客服工作台：多渠道收件箱、工单式会话、团队协作、自动化与 AI 助手。本文按子域列出快照内全部业务表。

**口径**：数 `db/schema.rb`（commit c9204f1 对应快照）的全部 `create_table`，得 113 张；扣除 Rails 框架表 4 张（`action_mailbox_inbound_emails`、`active_storage_attachments`、`active_storage_blobs`、`active_storage_variant_records`），业务表 **109 张**。表数数法：`grep -c 'create_table' db/schema.rb`；索引数 `grep -c 't.index' db/schema.rb` = 375。全文路径相对快照根目录，`schema.rb` 指 `db/schema.rb`。

全库约定：每表有 `id` 主键（老核心表 serial、新表 bigint）、`created_at`/`updated_at`；多租户表带 `account_id`；灵活数据用 `additional_attributes`（渠道原始属性）/`custom_attributes`（自定义字段值）/`meta`/`settings` JSONB；状态多为整型枚举（Rails enum）。索引的写法见各表行。

## 租户与身份（11 张）

租户（account）与全局用户（user）分离：一人一号、角色按租户挂靠。这条子域还包括 API 访问令牌、机器人坐席、坐席容量策略与 SAML 配置。详见深读[tenant-role.md](tenant-role.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/tenant-role.md](schema/tenant-role.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| accounts | 租户根表 | status 索引；feature_flags bigint 位图 + 溢出列 feature_flags_ext_1；limits/settings/custom_attributes/internal_attributes 四 JSONB | 位图开关遇 64 位上限的溢出补丁；配额放 JSONB | 骨干表 1 |
| users | 全局用户 | (uid,provider) 唯一；pubsub_token/otp_secret/reset_password_token 唯一；type STI；tokens JSON 令牌桶 | 共享身份 + 租户内授权的切分；email 唯一放应用层 | 骨干表 3 |
| account_users | 租户-用户绑定 | (account_id,user_id) 唯一；role 枚举 + custom_role_id 外键；availability 在线状态 | 基础角色枚举与自定义角色并存 | 骨干表 2 |
| custom_roles | 自定义角色 | account_id；permissions Postgres 数组列 | 权限键数组一行存，校验是行内判断 | 骨干表 2 提及 |
| access_tokens | API 访问令牌 | token 唯一；owner_type/owner_id 多态 | 令牌可挂在 user 或 application 上 | 骨干表 13 相关 |
| agent_bots | 机器人坐席 | account_id 索引；outgoing_url 回调；bot_type 枚举；bot_config JSONB；secret | 机器人与人类坐席共用 inbox 模型 | 常规 |
| agent_bot_inboxes | 机器人-收件箱绑定 | inbox_id/agent_bot_id/status/account_id（无唯一约束声明） | 常规 | 常规 |
| agent_capacity_policies | 坐席容量策略 | account_id 索引；exclusion_rules JSONB | 容量是策略表不是数字列 | 骨干表 2 提及 |
| agent_sessions | AI 助手会话记录 | subject/result 双多态；llm_model/credits_consumed；四个 JSONB 数组列 + 三条 GIN 索引 | AI 调用的成本与引用文档留痕到 GIN 索引级别 | 常规 |
| user_sessions | 用户设备会话 | (user_id,client_id) 唯一；设备/IP/浏览器明细列族 | 补 users.tokens 无法单独管理设备的短板 | 骨干表 3 提及 |
| account_saml_settings | 租户 SAML SSO 配置 | account_id 索引；role_mappings JSON | 每租户一行的 SSO 配置 | 常规 |

## 渠道接入（13 张）

inbox 是会话入口，12 种渠道各自一张配置表、由 inbox 的 (channel_id, channel_type) 多态指向。渠道凭据、健康状态、模板缓存全在渠道表。详见深读[channel-contact.md](channel-contact.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/channel-contact.md](schema/channel-contact.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| inboxes | 收件箱 | (channel_id,channel_type) 复合索引；portal_id 外键；运营配置列族 + csat_config/auto_assignment_config JSONB | 新渠道零改动核心流 | 骨干表 4 |
| channel_web_widgets | 网页聊天渠道 | website_token/hmac_token 唯一；feature_flags 位图；allowed_domains | 公开 token 供 SDK 无账号定位 | 骨干表 5 |
| channel_whatsapp | WhatsApp 渠道 | phone_number 唯一；provider_config/message_templates JSONB；健康检查三列 | 渠道健康状态也建模进渠道表 | 骨干表 5 |
| channel_api | 通用 API 渠道 | identifier/hmac_token 唯一 | 常规 | 骨干表 5 族 |
| channel_email | 邮件渠道 | email/forward_to_email 唯一；IMAP/SMTP 凭据列族内联 | 凭据列内联（未加密，存储层责任） | 骨干表 5 族 |
| channel_facebook_pages | Facebook 页渠道 | (page_id,account_id) 复合唯一；access_token 双列 | 复合唯一只保证「同租户不重复接同一页」，跨租户接同一页不被约束挡（判断：靠应用层） | 骨干表 5 族 |
| channel_instagram | Instagram 渠道 | instagram_id 唯一；auth_type 默认 instagram_login | 常规 | 骨干表 5 族 |
| channel_line | LINE 渠道 | line_channel_id 唯一 | 常规 | 骨干表 5 族 |
| channel_sms | 通用短信渠道 | phone_number 唯一；provider_config JSONB | 常规 | 骨干表 5 族 |
| channel_telegram | Telegram 渠道 | bot_token 唯一 | 常规 | 骨干表 5 族 |
| channel_tiktok | TikTok 渠道 | business_id 唯一；refresh_token 与过期时间列 | token 轮换列进渠道表 | 骨干表 5 族 |
| channel_twilio_sms | Twilio 短信/语音渠道 | (account_sid,phone_number) 复合唯一 + messaging_service_sid 唯一 + phone_number 唯一；voice_enabled | 多重唯一键对应 Twilio 的多种寻址方式 | 骨干表 5 族 |
| channel_twitter_profiles | X/Twitter 渠道 | (account_id,profile_id) 复合唯一；tweets_enabled | 常规 | 骨干表 5 族 |

## 客户身份（5 张）

租户内的「人」与渠道内的「技术身份」分离：contacts 是人，contact_inboxes 是身份映射桥。详见深读[channel-contact.md](channel-contact.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/contact-identity.md](schema/contact-identity.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| contacts | 租户内联系人 | (email,account_id)/(identifier,account_id) 唯一；身份字段全可空；lower(email) 表达式索引；GIN trigram；两个部分索引 | 匿名访客先建行；resolved contact 落成部分索引 where 条件 | 骨干表 6 |
| contact_inboxes | 渠道身份映射 | (inbox_id,source_id) 唯一；pubsub_token 唯一；hmac_verified | 多渠道身份模型的落点 | 骨干表 7 |
| companies | 客户组织 | account_id；contacts.company_id 弱关联 | B2B 场景人与组织分开 | 常规 |
| notes | 联系人备注 | contact_id/user_id 索引 | 运营笔记独立成表不塞 JSONB | 常规 |
| contact_identity_signing_keys | 联系人身份签名密钥 | 列结构未逐列核对（表名行号 829-838） | HMAC 身份校验的密钥管理落库 | 常规 |

## 会话与消息（7 张）

会话是客服工作台的事务核心：每租户可读编号、多态发送者消息流、附件、协作参与者、满意度回访与语音通话。详见深读[conversation-message.md](conversation-message.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/conversation-message.md](schema/conversation-message.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| conversations | 会话 | (account_id,display_id) 唯一；uuid 唯一（数据库默认 gen_random_uuid()）；19 条索引；cached_label_list 反范式 | 每租户序列触发器生成编号；索引按查询形状定制 | 骨干表 8 |
| messages | 消息 | 多态 sender；content GIN trigram；JSONB 表达式索引；account_id 进复合索引前缀 | 全库增长最快表，索引按三类查询反向设计 | 骨干表 9 |
| attachments | 消息附件 | message_id/account_id 索引；file_type 枚举；坐标列（位置消息） | 业务附件表与 Active Storage 框架表分层 | 骨干表 10 |
| conversation_participants | 会话参与者 | (user_id,conversation_id) 唯一 | assignee 之外的多用户协作 | 骨干表 11 |
| mentions | 会话内提及（@人） | (user_id,conversation_id) 唯一 | 提及落表供通知查询 | 常规 |
| csat_survey_responses | 满意度回访 | message_id 唯一（挂消息）；复核备注三列 | 评价 + 主管复核两级列族 | 骨干表 16 |
| calls | 语音通话 | (provider,provider_call_id) 唯一；ringing 状态部分索引；ring_state JSONB；transcript text | 通话接续状态（ring_state）与转写分离 | 常规 |

## SLA 与营销（5 张）

SLA 用「策略-应用实例-事件」三段式：策略内容可改而不影响历史应用；campaign 是群发触达，收件人逐行留状态。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/sla-and-campaigns.md](schema/sla-and-campaigns.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| sla_policies | SLA 策略 | account_id 索引；阈值 float 列（first/next/resolution）+ only_during_business_hours | 常规 | 深读[conversation-message](conversation-message.md) |
| applied_slas | 策略应用到会话 | (account_id,sla_policy_id,conversation_id) 唯一；sla_status 整型；completed_at | 应用是实例行，策略改不影响历史 | 深读[conversation-message](conversation-message.md) |
| sla_events | SLA 触发事件 | applied_sla_id/conversation_id/inbox_id/sla_policy_id 外键索引；meta JSONB | 逐事件留痕 | 深读[conversation-message](conversation-message.md) |
| campaigns | 群发活动 | display_id 每租户序列（camp_dpid_seq 触发器）；trigger_rules/audience/template_params JSONB；whatsapp_cursor | 游标列支撑分批群发续跑 | 常规 |
| campaign_recipients | 群发逐收件人 | (campaign_id,contact_id) 唯一；source_id 部分唯一；sent/delivered/read/failed 时间戳族 | 收件人行冗余 message_content（当时发了什么） | 常规 |

## 组织协作（12 张）

团队/收件箱两级成员、分配策略与容量、通知与排班。通知用多态 actor 挂任意业务对象。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/org-collaboration.md](schema/org-collaboration.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| teams | 团队 | (name,account_id) 唯一；allow_auto_assign | 常规 | 常规 |
| team_members | 团队成员 | (team_id,user_id) 唯一 | 常规 | 常规 |
| inbox_members | 收件箱成员 | (inbox_id,user_id) 唯一；serial 表 | 与 team_members 平行的第二级成员 | 常规 |
| assignment_policies | 分配策略 | (account_id,name) 唯一；assignment_order/conversation_priority/fair_distribution_limit/window/exclude_older_than_hours | 轮询与公平分发参数列化 | 常规 |
| inbox_assignment_policies | 收件箱-策略绑定 | inbox_id 唯一（一箱一策略） | 唯一 inbox_id 表达「一箱一策」 | 常规 |
| inbox_capacity_limits | 收件箱级容量 | (agent_capacity_policy_id,inbox_id) 唯一；conversation_limit | 容量可按收件箱细分 | 常规 |
| notification_settings | 通知偏好 | (account_id,user_id) 唯一；email_flags/push_flags 位图 | 通知类型位图化 | 常规 |
| notifications | 站内通知 | primary/secondary_actor 双多态；(user_id,account_id,snoozed_until,read_at) 性能复合索引；read_at/snoozed_until | 通知挂任意对象 + 已读/稍后提醒列 | 常规 |
| notification_subscriptions | 推送订阅端点 | subscription_type 枚举；identifier 唯一；attributes JSONB | 每用户多端点（web push/fcm 等） | 常规 |
| leaves | 请假 | account_id/user_id 索引；leave_type/status 枚举；approved_by_id | 排班参与自动分配判断 | 常规 |
| working_hours | 营业时间 | inbox_id/account_id 双归属；day_of_week + open/close 时间列 | 时间规则落库支撑 SLA 营业时间折算 | 常规 |
| email_templates | 事务邮件模板 | 三个部分唯一索引按作用域（installation/account/inbox）切换 | 同名模板按作用域覆盖（install→account→inbox） | 常规 |

## 自动化与效率（8 张）

规则引擎、快捷回复、宏、标签与保存的筛选器。条件/动作 DSL 数据化存 JSONB，执行去重放唯一索引。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/automation.md](schema/automation.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| automation_rules | 自动化规则 | event_name 挂事件；conditions/actions JSONB；execution_delay；monitor_id 外键 | 规则 DSL 数据化，schema 不知条件字段 | 骨干表 14 |
| automation_rule_pending_executions | 延迟执行的排程 | (automation_rule_id,conversation_id,episode_key) 唯一；(status,due_at)/(status,updated_at) 索引 | episode_key 事件段防消息风暴重复触发 | 骨干表 14 |
| canned_responses | 快捷回复 | account_id 索引（行号 416-423，列结构未逐列核对） | 常规 | 常规 |
| macros | 宏（一键动作序列） | actions JSONB；visibility 枚举；created_by/updated_by 留痕 | 常规 | 常规 |
| labels | 会话标签 | (title,account_id) 唯一；color | 与 tags/taggings 两套并存：labels 面板运营用，taggings 通用挂接 | 常规 |
| taggings | 通用标签关系 | 六列唯一 taggings_idx；正查反查多索引 | 多态标签表的通用性与索引成本 | 常规 |
| tags | 通用标签 | name 唯一；taggings_count 计数列；name trigram 索引 | 计数反范式 | 常规 |
| custom_filters | 已保存筛选器 | filter_type 枚举；query JSONB | 筛选器数据化 | 常规 |

## 自定义字段（1 张）

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/custom-fields.md](schema/custom-fields.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| custom_attribute_definitions | 自定义属性元数据 | (attribute_key,attribute_model,account_id) 唯一；display_type 枚举；attribute_values JSONB 数组；regex 两列 | 定义与值分离：值存 contacts/conversations 行内 custom_attributes JSONB | 骨干表 12 |

## 知识库（7 张）

帮助中心门户：portal 是站点、category/folder/article 是内容树，文章嵌入向量做语义搜索。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/knowledge-base.md](schema/knowledge-base.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| portals | 帮助中心站点 | slug/custom_domain 唯一；config/ssl_settings JSONB；archived | 自定义域名唯一约束撑多站点 | 常规 |
| portals_members | 门户编辑成员 | (portal_id,user_id) 唯一；id: false 无主键 | 纯关系表不要主键的示例 | 常规 |
| categories | 分类 | (slug,locale,portal_id) 唯一；parent_category_id 自引用；locale 列 | 多语言内容用 locale 行而不是 JSON | 常规 |
| folders | 分类内文件夹 | category_id 外键（列极简） | 常规 | 常规 |
| articles | 帮助文章 | slug 唯一；draft_title/draft_content 草稿双列；views 计数；author_id；meta JSONB；status 索引 | 草稿与发布内容列分离（非修订表） | 常规 |
| article_embeddings | 文章向量 | embedding vector(1536) + ivfflat 索引 | 语义搜索用 pgvector 不引外部向量库 | 常规 |
| related_categories | 相关分类关系 | 双向唯一索引 (category,related) 与 (related,category) | 无向关系建两个方向唯一索引 | 常规 |

## 平台与集成（8 张）

平台（代理商）授权、出站 webhook、第三方集成钩子与安装级配置。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/platform-integrations.md](schema/platform-integrations.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| platform_apps | 平台应用（代理商） | 仅 name + 时间列 | 常规 | 骨干表 13 |
| platform_app_permissibles | 应用可访问对象 | (platform_app_id,permissible_id,permissible_type) 唯一；permissible 多态（account/inbox） | 授权粒度到收件箱 | 骨干表 13 |
| webhooks | 出站 webhook | (account_id,url) 唯一；subscriptions JSONB 默认值内联 8 个事件名 | 默认订阅集写进 schema 默认值 | 常规 |
| integrations_hooks | 第三方集成钩子 | inbox_id/account_id 可空双归属；app_id/hook_type/reference_id；access_token；settings JSONB | 常规 | 常规 |
| dashboard_apps | 客服面板自定义应用 | content JSONB；user_id 可空 | 常规 | 常规 |
| installation_configs | 安装级配置 | name 唯一 + (name,created_at) 唯一；serialized_value JSONB；locked 布尔 | 跨租户配置独立于 accounts | 常规 |
| shopify_custom_apps | Shopify 集成 | account_id/client_id/shop_domain 三列各自唯一；installation_generation 计数 | 重装代际计数防旧回调串扰 | 常规 |
| platform_banners | 平台公告条 | banner_type 枚举；active 布尔（列结构未逐列核对） | 常规 | 常规 |

## 报表与审计（3 张）

报表事件流 + 预聚合双轨与通用审计。详见深读[reporting-rollup.md](reporting-rollup.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/reporting-rollup.md](schema/reporting-rollup.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| reporting_events | 报表事件流 | 三组按报表查询设计的复合索引；value_in_business_hours 写入时折算 | 事件表的索引即报表清单 | 骨干表 15 |
| reporting_events_rollups | 报表预聚合 | 五列唯一键 + summary/timeseries 覆盖索引；count/sum 列族 | 读写路径 feature flag 切换 | 骨干表 15 |
| audits | 通用变更审计 | auditable/associated 双多态；audited_changes JSONB；version；request_uuid 索引 | 五个方向各建索引服务追责查询 | 常规 |

## 数据导入导出（5 张）

批量导入拆成任务-条目-映射-错误四表，逐行错误可查、断点可续。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/data-import-export.md](schema/data-import-export.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| data_imports | 导入任务 | status 枚举；total/processed 计数；import_types JSONB | 常规 | 常规 |
| data_import_items | 逐条导入项 | (data_import_id,source_object_type,source_object_id) 唯一；chatwoot_record 多态；(data_import_id,id) 部分索引 where status=0 | 待处理行的部分索引服务 worker 扫描 | 常规 |
| data_import_mappings | 源对象-目标记录映射 | (account_id,source_provider,source_object_type,source_object_id) 唯一；chatwoot_record 多态 | 幂等导入的映射落库 | 常规 |
| data_import_errors | 逐行错误 | data_import_id/data_import_item_id 索引；source 多态；details JSONB | 错误不阻塞批次，逐行可查 | 常规 |
| data_exports | 导出任务 | (account_id,id) 索引；completed_at 部分索引 where artifacts_expired_at IS NULL | 产物过期列 + 部分索引服务清理 | 常规 |

## AI（Captain / Copilot / 会话监控）（24 张）

三条 AI 产品线共用「配置-运行-产出」分层：Captain 是面向客户的 AI 客服（助手/文档/FAQ/工具/场景），Copilot 是坐席侧 Copilot（线程-消息-运行-工具调用-动作项），会话监控是规则驱动的会话扫描评估。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/ai.md](schema/ai.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| captain_assistants | AI 客服助手定义 | config/response_guidelines/guardrails JSONB | 助手行为参数 JSONB 化 | 常规 |
| captain_assistant_responses | 助手问答对 | embedding vector(1536)；documentable 多态；status/edited 列 | 问答对带向量可检索 | 常规 |
| captain_documents | 助手知识文档 | (assistant_id, md5(external_link)) 表达式唯一索引；sync_status + 同步时间列 | URL md5 做唯一键防重复抓取 | 常规 |
| captain_faq_suggestions | 从会话挖掘的 FAQ 建议 | embedding + ivfflat cosine 索引；source_count 计数 | FAQ 挖掘的来源计数列 | 常规 |
| captain_faq_observations | FAQ 挖掘观察记录 | (conversation_id,faq_suggestion_id) 部分唯一 | 一会话一建议防重 | 常规 |
| captain_scenarios | 助手场景/指令 | tools JSONB 数组；(assistant_id,enabled) 索引 | 常规 | 常规 |
| captain_custom_tools | 自定义 HTTP 工具 | (assistant_id,slug) 唯一；auth_type/auth_config/param_schema JSONB | 工具定义全 JSONB 化 | 常规 |
| captain_mcp_servers | MCP 工具服务器 | (assistant_id,url) 唯一；oauth_credentials JSONB；last_error | 常规 | 常规 |
| captain_mcp_tools | MCP 工具实例 | (mcp_server_id,name) 唯一 + captain_name 全局唯一；approved_definition/approved_digest | 工具定义带摘要防静默变更 | 常规 |
| captain_inboxes | 助手-收件箱绑定 | (captain_assistant_id,inbox_id) 唯一 | 助手与人类坐席同用 inbox 模型 | 常规 |
| captain_message_reports | AI 回复举报 | conversation/message/user 外键索引；report_reason | 常规 | 常规 |
| copilot_threads | 坐席 Copilot 会话线程 | user_id/account_id/assistant_id 索引 | 常规 | 常规 |
| copilot_messages | Copilot 消息 | message JSONB（整条消息对象）；message_type 枚举 | 消息体整体 JSONB | 常规 |
| copilot_runs | Copilot 运行 | copilot_message/tool_call 各自唯一；lease_until/lease_token 租约；total_cost_usd 精确到 10 位小数；按状态部分索引 | 运行成本落库；租约列做 worker 抢占 | 常规 |
| copilot_tool_calls | 工具调用 | (copilot_run_id,call_id) 唯一；arguments/result JSONB；running 部分索引 | 常规 | 常规 |
| copilot_action_items | 运行产出的动作项 | (copilot_run_id,record_id) 唯一；attempts 计数 | 常规 | 常规 |
| copilot_review_findings | 会话审查发现 | (copilot_run_id,conversation_id) 唯一；evidence/reviewed_message_ids JSONB 数组；screening_score float | 审查证据留消息 ID 列表可回放 | 常规 |
| conversation_monitors | 会话监控规则 | condition text；model/threshold；paused_at/deleted_at（软删）；data_revision/collection_version 版本列 | 规则版本列支撑增量重扫 | 常规 |
| conversation_monitor_scans | 扫描进度 | (monitor_id,collection_version,kind) 唯一 + kind='initial' 部分唯一；cursor 列 | 断点续扫的游标落库 | 常规 |
| conversation_monitor_work_items | 待评估工作项 | conversation_id 唯一；revision/processed_revision 对账列；lease_token/lease_expires_at/attempts；due_at 部分索引 | 版本对账 + 租约 + 部分索引的 worker 三件套 | 常规 |
| conversation_monitor_evaluations | 评估结果 | (monitor_id,conversation_id) 唯一；(monitor_id,status,conversation_id) 索引；score/model/error_code | 常规 | 常规 |
| conversation_monitor_automation_deliveries | 监控触发自动化的投递 | (automation_rule_id,monitor_id,conversation_id) 唯一；(status,updated_at) 清理索引；claimed_at | 投递去重 + 认领时间 | 常规 |
| conversation_monitor_daily_usages | 监控每日用量配额 | (account_id,usage_date) 唯一；calls_count + check 约束非负；limit_reached_at | 配额计数 + check 约束 + 触顶时间 | 常规 |
| conversation_outcomes | 会话结果归档 | 两个互斥部分唯一索引（initial episode / 未结束 episode）；handoff/resolved/csat 时间列族；(account_id,assistant_id,*) 三条统计索引 | 时间序列统计直接为 (account,assistant,时间列) 建索引 | 常规 |

## 来源

- [oss] chatwoot/chatwoot @ c9204f1，主体 MIT Expat + `enterprise/` 目录专有 Enterprise License。快照经 GitHub tarball 获取；本文所有路径相对快照根目录，`schema.rb` 指 `db/schema.rb`。
- [oss] 同库深读：[tenant-role.md](tenant-role.md)、[channel-contact.md](channel-contact.md)、[conversation-message.md](conversation-message.md)、[reporting-rollup.md](reporting-rollup.md)；卡片见 [cards/support-chatwoot.md](../../cards/support-chatwoot.md)。

## 未核实

- canned_responses、platform_banners、contact_identity_signing_keys、account_saml_settings 部列、channel_facebook_pages 的业务语义细节等只读到行号范围与关键列，未逐列核对（表中已注明）。
- automation_rules/conditions、campaigns.trigger_rules 等规则 DSL 的结构与执行器未读服务代码。
- captain/copilot 的调度与审批流行为未读，仅从表结构推断。
- 各表的行数规模、生产分布未核实（快照是代码不是数据）。
