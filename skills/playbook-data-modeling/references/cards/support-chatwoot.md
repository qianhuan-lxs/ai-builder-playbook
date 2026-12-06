# Chatwoot：客服工作台（SaaS 多租户）的数据建模与数据库优化

> 一句话定位：Chatwoot 是开源客服工作台（多渠道收件箱 + 团队协作 + 自动化），Rails 8 + PostgreSQL + Sidekiq；最值得学的是「一张 account_id 贯穿全库」的多租户纪律、多渠道身份如何收敛成 conversation/message 流、以及每租户序列触发器生成人类可读会话编号——三件事都是 SaaS 客服类产品的通用难题。

## 概况

| 项 | 内容 |
| --- | --- |
| 仓库 | chatwoot/chatwoot @ commit c9204f1（快照经 GitHub tarball 获取；快照内无 `.git`，commit 号来自任务给定的快照锚点，无法本地复核） |
| 版本 | 4.20.3（`VERSION_CW`） |
| 行业 | 客服工作台 / 支持 SaaS（多渠道收件箱、工单式会话、自动化） |
| 技术栈与数据库 | Rails 8.0.5.2（`Gemfile:8`）+ PostgreSQL（`pg` gem，`Gemfile:69`；schema 大量使用 JSONB、GIN trigram、部分索引、check 约束、pgvector 的 ivfflat 向量索引）+ Sidekiq 7.3（`Gemfile:139`） |
| 许可证 | 双许可：主体为 MIT Expat，`enterprise/` 目录内容为专有 Enterprise License。依据：`LICENSE:3-7` 写明「enterprise/ 目录按 enterprise/LICENSE 授权，其余内容按 MIT Expat 提供」；`enterprise/LICENSE:3-10` 是按订阅席位授权的专有条款（生产使用需订阅，开发测试免费） |
| 规模 | 约 41k star（任务给定，快照内无法复核）；业务表 109 张（`grep -c 'create_table' db/schema.rb` 得 113，扣除 Rails 框架表 4 张：action_mailbox×1、active_storage×3）。索引 375 条，数法：`grep -c 't.index' db/schema.rb` |
| Schema 文件 | `db/schema.rb`（1950 行，结构转储）；全量初始迁移 `db/migrate/20230426130150_init_schema.rb`（含触发器与序列）；增量迁移在 `db/migrate/` |

model 层注释与 schema.rb 一致性较好：如 `app/models/conversation.rb:31-42` 的注释块直接列出了该表的全部索引定义，读模型文件即可知道索引意图。schema.rb 里能读出的几条全库约定：老核心表（accounts、users、contacts、conversations、messages、inboxes、attachments 等）用 `id: :serial`（32 位自增），新表默认 bigint 主键；整型枚举（`t.integer "status", default: 0`）配 Rails enum；灵活数据三个惯用列名——`additional_attributes`（渠道/系统写入的原始属性）、`custom_attributes`（租户自定义字段的值）、`settings`/`config`/`meta`（配置），全部 JSONB 默认 `{}`。

## 这个项目要解决的建模难题

1. **多租户的唯一性边界**：account_id 要贯穿每张表，但「email 唯一」「编号唯一」这类约束必须重新回答——是全局唯一还是每租户唯一？Chatwoot 的答案几乎全是复合唯一键（如 `(account_id, email)`），user 这类全局资源才允许跨租户共享。
2. **12+ 种渠道如何统一抽象**：WhatsApp、Instagram、LINE、Twilio SMS、Telegram、Email、Web Widget 等渠道各有配置表（channel_*），但会话/消息只有一套。解法是 inbox 作为多态归属点（channel_id + channel_type），渠道配置表各自独立。
3. **访客身份的渠道内映射**：同一个联系人在 Web Widget、WhatsApp、Email 里是不同技术身份。contacts 是租户内的人，contact_inboxes 用 `(inbox_id, source_id)` 把「渠道内身份」挂到「租户内的人」上。
4. **人类可读的会话编号**：`display_id` 要从 1 开始、每租户独立递增，且在高并发创建下不能重号——`MAX+1` 在并发下会撞，需要数据库层的每租户序列。
5. **报表的实时聚合成本**：按账号/坐席/收件箱维度实时扫 reporting_events 大表不可持续，需要事件表 + 预聚合表双轨，且聚合粒度要处理时区（营业时间）。
6. **平台（代理商）模式**：上游平台（如代理商管理几十个客户账号）需要跨租户 API 访问，权限必须显式建模而不是用超管账号硬闯。

## 骨干实体关系

```mermaid
erDiagram
    accounts ||--o{ account_users : "成员绑定"
    users ||--o{ account_users : "一人多账号"
    accounts ||--o{ inboxes : ""
    inboxes ||--o| channel_web_widgets : "多态渠道配置"
    accounts ||--o{ contacts : "租户内的人"
    contacts ||--o{ contact_inboxes : "渠道身份映射"
    inboxes ||--o{ contact_inboxes : ""
    contacts ||--o{ conversations : ""
    inboxes ||--o{ conversations : ""
    conversations ||--o{ messages : ""
    messages ||--o{ attachments : ""
    accounts ||--o{ teams : ""
    teams ||--o{ team_members : ""
    users ||--o{ team_members : ""
    accounts ||--o{ custom_attribute_definitions : "自定义字段元数据"
```

未画入：platform_apps 通过 platform_app_permissibles（permissible_type/permissible_id 多态）获得对 account 或 inbox 的访问权（`db/schema.rb:1614-1623`）；reporting_events 与 reporting_events_rollups（`db/schema.rb:1678-1715`）挂在 accounts 下；conversations 还有 assignee_id、team_id、campaign_id、sla_policy_id 等可选归属；sla_policies 经 applied_slas 中间表挂会话、sla_events 记逐次触发（`db/schema.rb:1732-1760`）。

## 子域与深读

Chatwoot 的 109 张业务表按业务含义分十三个子域。审计（audits）、安装配置、数据导入导出等通用子域不单独深读，在全景里带过；四个核心子域各有深读。

| 子域 | 解决什么问题 | 表数量 | 深读 | 表结构 |
| --- | --- | --- | --- | --- |
| 租户与身份 | 租户根表、共享用户、租户内角色、API 令牌、平台代理商授权、机器人坐席 | 11 张 | [tenant-role.md](../detail/support-chatwoot/tenant-role.md) | [schema](../detail/support-chatwoot/schema/tenant-role.md) |
| 渠道接入 | 12 种渠道的配置分表与 inbox 多态收口 | 13 张 | [channel-contact.md](../detail/support-chatwoot/channel-contact.md) | [schema](../detail/support-chatwoot/schema/channel-contact.md) |
| 客户身份 | 租户内联系人、渠道内身份映射、公司归属 | 5 张 | [channel-contact.md](../detail/support-chatwoot/channel-contact.md) | [schema](../detail/support-chatwoot/schema/contact-identity.md) |
| 会话与消息 | 会话编号、消息流、附件、协作参与者、满意度、通话 | 7 张 | [conversation-message.md](../detail/support-chatwoot/conversation-message.md) | [schema](../detail/support-chatwoot/schema/conversation-message.md) |
| SLA 与营销 | SLA 策略-应用-事件三段式；campaign 群发 | 5 张 | [conversation-message.md](../detail/support-chatwoot/conversation-message.md) | [schema](../detail/support-chatwoot/schema/sla-and-campaigns.md) |
| 组织协作 | 团队/收件箱两级成员、分配策略、容量、通知、排班 | 12 张 | 见[领域对象全景](../detail/support-chatwoot/object-map.md) | [schema](../detail/support-chatwoot/schema/org-collaboration.md) |
| 自动化与效率 | 规则引擎、快捷回复、宏、标签 | 8 张 | 见[领域对象全景](../detail/support-chatwoot/object-map.md) | [schema](../detail/support-chatwoot/schema/automation.md) |
| 自定义字段 | 自定义属性元数据定义（值存各表 JSONB） | 1 张 | 见[领域对象全景](../detail/support-chatwoot/object-map.md) | [schema](../detail/support-chatwoot/schema/custom-fields.md) |
| 知识库 | 门户、分类、文章、向量嵌入 | 7 张 | 见[领域对象全景](../detail/support-chatwoot/object-map.md) | [schema](../detail/support-chatwoot/schema/knowledge-base.md) |
| 平台与集成 | 平台应用授权、webhook、集成钩子、安装级配置 | 8 张 | 见[领域对象全景](../detail/support-chatwoot/object-map.md) | [schema](../detail/support-chatwoot/schema/platform-integrations.md) |
| 报表与审计 | 报表事件流与预聚合、变更审计 | 3 张 | [reporting-rollup.md](../detail/support-chatwoot/reporting-rollup.md) | [schema](../detail/support-chatwoot/schema/reporting-rollup.md) |
| 数据导入导出 | 批量导入的任务/条目/映射/错误与导出 | 5 张 | 见[领域对象全景](../detail/support-chatwoot/object-map.md) | [schema](../detail/support-chatwoot/schema/data-import-export.md) |
| AI（Captain / Copilot / 会话监控） | AI 客服助手、坐席 Copilot、会话监控评估 | 24 张 | 见[领域对象全景](../detail/support-chatwoot/object-map.md) | [schema](../detail/support-chatwoot/schema/ai.md) |

全部表的一行式清单见[领域对象全景](../detail/support-chatwoot/object-map.md)。

## 骨干表逐列解读

常规列（`id` 主键、`created_at`/`updated_at` NOT NULL）每张表都有，下文不再重复。

### 1. accounts —— 租户根：位图特性开关 + JSONB 配置族

**表结构**（`db/schema.rb:66-82`）：常规列 + `name`；`locale` 整型枚举；`domain`/`support_email`（限长 100）；`feature_flags` bigint 默认 0 + `feature_flags_ext_1` bigint；`auto_resolve_duration` 整型；`limits`/`custom_attributes`/`settings`/`internal_attributes` 四个 JSONB（internal_attributes `null: false`）；`status` 整型枚举。

**设计意图**：特性开关用整型位图，一个 bigint 64 位用满后溢出到第二列——判断：位图省掉了特性关系表与 JOIN，代价是「第几位是哪个特性」的常量映射维护；溢出列是应急补丁。配额放 `limits` JSONB 说明配额项随产品演进增减。

**主要查询与索引**：仅 `status` 单列索引（`db/schema.rb:81`）——按状态过滤 suspended 账号是唯一高频查询；账号表行数相对 messages 极小，无更多索引是合理取舍。

### 2. account_users —— 租户-用户绑定：角色与状态的连接点

**表结构**（`db/schema.rb:45-64`）：`account_id`、`user_id`；`role` 整型枚举默认 0（administrator/agent）；`inviter_id`；`active_at`；`availability`/`auto_offline`（坐席在线状态）；`custom_role_id`、`agent_capacity_policy_id` 外键；`accepts_conversations`/`accepts_calls` 接单开关。

**设计意图**：user 全局唯一、角色按租户挂靠——「共享身份 + 租户内授权」的经典切分。`custom_roles` 表（`db/schema.rb:1244-1252`）的 `permissions` 是 Postgres 数组列：一行一个自定义角色、一个数组装权限键。判断：基础角色硬编码枚举 + 扩展角色走行，两者并存时应用层要定优先级。`agent_capacity_policies`（`db/schema.rb:143-150`，exclusion_rules JSONB）与 `inbox_capacity_limits`（`db/schema.rb:1398-1407`，(policy,inbox) 唯一 + conversation_limit 整型）把「坐席容量」也建模成可组合的策略表。

**主要查询与索引**：唯一索引 `(account_id, user_id)`（命名 `uniq_user_id_per_account_id`，语义写在索引名里）+ 四个单列索引支撑双向查询与外键回表（`db/schema.rb:59-63`）。

### 3. users —— 全局身份：provider/uid 双列唯一 + JSON 令牌桶

**表结构**（`db/schema.rb:1831-1870`）：`provider` 默认 "email" + `uid`；`encrypted_password`；Devise 可重置/可确认列族；`sign_in_count`/`current_sign_in_at`/`last_sign_in_at`/IP 两列（登录统计反范式）；`name`/`display_name`/`email`；`tokens` JSON 列；`pubsub_token`；`availability`；`ui_settings`/`custom_attributes` JSONB；`type` 字符串（STI）；`message_signature`；OTP 四列（otp_secret/consumed_timestep/otp_required_for_login/otp_backup_codes）；`device_trust_version`。

**设计意图**：`(uid, provider)` 唯一是 devise_token_auth 的第三方登录身份对；`tokens` JSON 存多设备令牌桶（凭据跟随身份，无法单独索引清理——后来 user_sessions 表补上设备管理，`db/schema.rb:1811-1829`）。`pubsub_token` 唯一是 ActionCable 订阅标识：不暴露数字 id、可轮换。`type` STI 让 SuperAdmin 等子类共用一张表。判断：email 只有普通索引，唯一性放应用层（跨 STI 子类的唯一约束在数据库层不好表达）。

**主要查询与索引**：`(uid,provider)` 唯一、`pubsub_token`/`otp_secret`/`reset_password_token` 唯一、`email` 普通索引（`db/schema.rb:1864-1869`）。

### 4. inboxes —— 多渠道的多态收口

**表结构**（`db/schema.rb:1418-1444`）：`channel_id` + `channel_type` 多态外键；`account_id`；`name`；运营配置布尔/字符串族（enable_auto_assignment、greeting_enabled/message、email_address、working_hours_enabled、out_of_office_message、timezone、enable_email_collect、csat_survey_enabled、allow_messages_after_resolved、lock_to_single_conversation、sender_name_type、business_name）；`csat_config`/`auto_assignment_config` JSONB；`portal_id` 外键（收件箱挂知识库）。

**设计意图**：新渠道 = 新配置表 + inbox 多态指向，核心会话流零改动；渠道凭据全部放渠道配置表，inbox 上没有任何凭据列。判断：多态外键无数据库级 FK，引用完整性靠应用层。

**主要查询与索引**：`(channel_id, channel_type)` 复合索引（多态反查）、`account_id` 单列、`portal_id` 外键索引（`db/schema.rb:1441-1443`）。

### 5. channel_web_widgets —— 渠道配置表族代表

**表结构**（`db/schema.rb:775-794`）：`website_url`；`account_id`；`website_token`（对外 SDK 凭据）；`widget_color`；`welcome_title/tagline`；`feature_flags` 整型位图（默认 7）；`reply_time` 枚举；`hmac_token`；pre_chat_form 两列；`continuity_via_email`；`allowed_domains` text。其余 11 张 channel_* 同构异构：channel_whatsapp（`db/schema.rb:796-811`）有 `phone_number` 唯一、`provider_config` JSONB 凭据、`message_templates` JSONB 与健康检查三列；channel_email（`db/schema.rb:643-671`）内联 IMAP/SMTP 凭据列族；channel_twilio_sms（`db/schema.rb:743-762`）有 `(account_sid,phone_number)` 复合唯一。

**设计意图**：渠道间差异大到值得独立 schema——每种渠道的凭据形态、健康状态、模板缓存完全不同，单表 + JSONB config 会丢失唯一约束能力（如 phone_number 唯一）。公开标识（website_token/hmac_token）唯一索引供前端 SDK 无账号定位收件箱。

**主要查询与索引**：token 类唯一索引是渠道表的主查询路径（回调按 token 定位收件箱）。

### 6. contacts —— 租户内的「人」

**表结构**（`db/schema.rb:855-886`）：`name/middle_name/last_name`；`email`/`phone_number`/`identifier`（三个身份字段，全部可空——匿名访客先建行）；`account_id`；`additional_attributes` 与 `custom_attributes` JSONB；`last_activity_at`；`contact_type` 枚举；`location`/`country_code`；`blocked`；`company_id`；`verified_attributes` JSONB。

**设计意图**：匿名访客也占行（Web Widget 无需先填邮箱），唯一约束因此是「带 account_id 的复合唯一 + 应用层跳过空值」而不是裸 `email NOT NULL UNIQUE`。两个 JSONB 分工明确：渠道导入的原始属性 vs 租户自定义字段值，避免互相覆盖。

**主要查询与索引**（`db/schema.rb:874-885`）：`(email,account_id)` 唯一、`(identifier,account_id)` 唯一；`lower(email),account_id` 表达式索引（大小写不敏感）；`(account_id,last_activity_at) DESC NULLS LAST` 排序；四字段 GIN trigram 模糊搜索；两个部分索引（`where` 任一身份字段非空）服务「已识别联系人」的筛选。判断：`resolved contact`（至少一项身份信息）这个业务概念直接落成了部分索引的 where 条件。

### 7. contact_inboxes —— 渠道身份到租户身份的桥

**表结构**（`db/schema.rb:839-853`）：`contact_id`、`inbox_id` 外键；`source_id` text（渠道内技术身份：widget session、WhatsApp phone 等）；`hmac_verified` 布尔；`pubsub_token`（实时推送订阅标识）。

**设计意图**：唯一索引 `(inbox_id, source_id)` 是整个多渠道身份模型的关键——同一渠道身份在同一收件箱内唯一，同一人可以在不同渠道有多个身份行，全部挂到同一个 contact。`pubsub_token` 唯一支持按 token 推送实时事件。

**主要查询与索引**：`(inbox_id,source_id)` 唯一（回调主路径）、`pubsub_token` 唯一、`(contact_id,inbox_id)` 复合（「这个人有哪些入口」）、contact_id/inbox_id/source_id 各自单列（`db/schema.rb:847-852`）。

### 8. conversations —— 租户内编号、反范式标签缓存与 19 个索引

**表结构**（`db/schema.rb:1044-1096`）：`account_id`、`inbox_id`、`display_id`（每租户递增）、`uuid`（`gen_random_uuid()` 数据库默认值）、`identifier`（外部系统引用）；`status` 整型枚举 + `status_changed_at`；`assignee_id`/`team_id`/`campaign_id`/`sla_policy_id`/`assignee_agent_bot_id`/`ai_assignee_type`/`priority`；时间锚点族：`contact_last_seen_at`/`agent_last_seen_at`/`assignee_last_seen_at`（三方已读分列）、`last_activity_at`（默认 `CURRENT_TIMESTAMP`）、`last_message_at`、`first_reply_created_at`、`waiting_since`、`snoozed_until`；`additional_attributes`/`custom_attributes` JSONB；`cached_label_list` text。

**设计意图**：display_id 由每租户序列触发器生成（见性能第 1 条），uuid 与 display_id 双轨——API 用 uuid、人工沟通用 `#编号`；`(account_id,display_id)` 唯一索引同时是分页锚点。三个 last_seen 分列说明已读状态按角色独立计算，合并会丢语义。`cached_label_list` 把标签冗余成逗号分隔串避免列表页 JOIN taggings；模型层拆分（`app/models/conversation.rb:224-225`），删除时专门把缓存值塞进清理数据（`app/models/conversation.rb:415-424`）。

**主要查询与索引**（19 条，`db/schema.rb:1074-1095`）：`(account_id,display_id)` 唯一；`(account_id,inbox_id,status,assignee_id)` 四列复合（列表筛选）；`(account_id,last_message_at,display_id)` 按 `DESC NULLS LAST, DESC` 定向排序（进行中排前）+ 同列正序版本；`(assignee_id,account_id)`（我的会话）；`(account_id,status,created_at)`、`(status,priority)`、`(waiting_since)`、`(first_reply_created_at)`（SLA 与待办）；`(sla_policy_id)` 部分索引 `where sla_policy_id is not null`；uuid 唯一。判断：`NULLS LAST` 写进索引说明排序语义被当作 schema 级契约。

### 9. messages —— GIN 全文、JSONB 表达式索引与多态发送者

**表结构**（`db/schema.rb:1524-1557`）：`content` text；`account_id`/`inbox_id`/`conversation_id`；`message_type` 整型（incoming/outgoing/activity/template 等）；`private` 布尔默认 false（内部备注）；`status` 整型；`source_id` text（渠道侧消息 ID）；`content_type` 整型默认 0（text/input_select/cards/form 等）；`content_attributes` JSON（历史遗留非 jsonb）；`sender_type`/`sender_id` 多态（User/Contact/AgentBot）；`external_source_ids`/`additional_attributes`/`sentiment` JSONB；`processed_message_content` text（清洗后文本）。

**设计意图**：消息表是全库增长最快的表，索引按「会话流翻页」「坐席筛选」「搜索」三类真实查询反向设计；account_id 进复合索引前缀保证租户过滤永远在索引里。判断：`t.json` 的 content_attributes 是历史遗留；`source_id` 无唯一约束说明渠道侧重号允许存在，去重靠应用层。

**主要查询与索引**（`db/schema.rb:1543-1556`）：`((additional_attributes->'campaign_id'))` GIN 表达式索引（JSONB 内字段直接进索引）；`content` GIN trigram 子串全文；`(conversation_id,account_id,created_at DESC)` 会话流主路径；`(conversation_id,account_id,message_type,created_at)` 按类型过滤；`(account_id,content_type,created_at)`、`(account_id,created_at,message_type)` 运营统计；`(sender_type,sender_id)` 与 `(sender_type,sender_id,created_at)` 按发送者聚合。

### 10. attachments —— 消息附件

**表结构**（`db/schema.rb:253-267`）：`file_type` 整型枚举；`external_url`（外部托管时为空本地文件）；`coordinates_lat/long` float（位置消息）；`message_id`、`account_id`；`fallback_title`/`extension`；`meta` JSONB。文件本体不入库——对象存储由 Rails Active Storage（框架表 active_storage_blobs/attachments）承载。

**设计意图**：业务附件表与框架存储表分离——业务层记录「这条消息带什么」（类型、坐标、外部链接），字节流交给 Active Storage。判断：双表并存（业务 attachments + active_storage）是 Rails 应用常见分层，读时容易混淆职责。

**主要查询与索引**：`message_id` 单列索引（取消息的附件）、`account_id` 单列索引。

### 11. conversation_participants —— 会话协作参与者

**表结构**（`db/schema.rb:1032-1042`）：`account_id`、`user_id`、`conversation_id` 外键，仅时间列。

**设计意图**：assignee 是「负责的一个人」，participants 是「一起看这条会话的所有人」——多条会话并发协作的建模。没有 account_id 参与唯一键。

**主要查询与索引**：`(user_id,conversation_id)` 唯一（一人至多参与一次）、conversation_id/account_id/user_id 各自单列（`db/schema.rb:1038-1041`）。

### 12. custom_attribute_definitions —— 自定义字段的元数据表

**表结构**（`db/schema.rb:1215-1230`）：`attribute_display_name`；`attribute_key`；`attribute_display_type` 整型枚举（text/number/date/list/checkbox/link 等）；`default_value` 整型；`attribute_model` 整型默认 0（0=conversation、1=contact 等挂载对象）；`account_id`；`attribute_description`；`attribute_values` JSONB 数组（列表可选值）；`regex_pattern`/`regex_cue`。

**设计意图**：定义与值分离——值直接存在 contacts/conversations 行内 JSONB，定义表只管「哪些 key 合法、什么类型、怎么展示」。唯一索引 `(attribute_key, attribute_model, account_id)`：同一 key 可在「会话挂载」与「联系人挂载」下各定义一次，租户内 key 唯一。判断：相比行式 EAV，JSONB 方案写入简单，代价是单字段过滤要靠表达式索引（messages 的 campaign_id 索引正是补丁）。

**主要查询与索引**：唯一三列索引 + account_id 单列索引（`db/schema.rb:1228-1229`）。

### 13. platform_apps + platform_app_permissibles —— 平台代理商授权

**表结构**（`db/schema.rb:1614-1629`）：platform_apps 仅 name + 时间列；platform_app_permissibles：`platform_app_id`、`permissible_type`/`permissible_id` 多态（account 或 inbox）+ 时间列。

**设计意图**：平台应用（代理商）的 API 访问权显式建模为「应用 × 可访问对象」行，粒度到 inbox——比超管账号硬闯安全，授权可审计可撤销。判断：多态 permissible 让「授权到账号」和「授权到某个收件箱」共用一张表，粒度语义靠应用层区分。

**主要查询与索引**：`(platform_app_id, permissible_id, permissible_type)` 唯一防重复授权；permissible 多态索引、platform_app_id 单列（`db/schema.rb:1620-1622`）。

### 14. automation_rules + automation_rule_pending_executions —— 规则引擎与延迟执行

**表结构**：automation_rules（`db/schema.rb:314-329`）：`account_id`、`name`、`description`、`event_name`（挂在哪个事件）、`conditions` JSONB、`actions` JSONB、`active` 布尔、`execution_delay` 整型秒、`monitor_id` 外键（挂在会话监控）。pending_executions（`db/schema.rb:295-312`）：`automation_rule_id`/`conversation_id`/`account_id`/`message_id`、`due_at`、`episode_key`、`status` 整型、`skip_reason`。

**设计意图**：条件与动作都是 JSONB 文档——规则 DSL 数据化，schema 不知道条件字段（校验在应用层）。延迟执行独立成 pending 表：`(automation_rule_id,conversation_id,episode_key)` 唯一（`db/schema.rb:307`）防同一规则对同一会话同一事件段重复排程；`episode_key` 是「事件段」概念（同一会话的连续活动算一段），避免消息风暴反复触发。判断：执行去重放数据库唯一索引而不是分布式锁，Postgres 下最省心。

**主要查询与索引**：`(status,due_at)` 扫到期任务、`(status,updated_at)` 清理扫描、conversation_id/automation_rule_id/account_id 各自单列（`db/schema.rb:306-311`）。

### 15. reporting_events + reporting_events_rollups —— 事件流与预聚合双轨

**表结构**：reporting_events（`db/schema.rb:1678-1699`）：`name`（事件名）、`value` float、`account_id`/`inbox_id`/`user_id`/`conversation_id`、`value_in_business_hours` float（营业时间折算值）、`event_start_time`/`event_end_time`。rollups（`db/schema.rb:1701-1715`）：`account_id`、`date`、`dimension_type`/`dimension_id` 多态维度、`metric`、`count`、`sum_value`、`sum_value_business_hours`。

**设计意图**：报表查询从「扫事件大表」切到「读预聚合行」，维度固化成多态键；写入侧 `app/services/reporting_events/rollup_service.rb` 每事件 `upsert_all`（`unique_by` 对齐唯一键、`on_duplicate` SQL 累加），读写路径 feature flag 切换（flag 只控读路径，写入全量收集，`rollup_service.rb:19-25`）。

**主要查询与索引**：事件表三组复合索引 `(account_id,created_at)`、`(account_id,name,created_at)`、`(account_id,name,inbox_id,created_at)`（索引名 `index_reporting_events_for_response_distribution` 直接写用途）；rollups 唯一键五列 `(account_id,date,dimension_type,dimension_id,metric)` + summary（`account_id,dimension_type,date`）与 timeseries（`account_id,metric,date`）两条覆盖索引（`db/schema.rb:1712-1714`）。

### 16. csat_survey_responses —— 满意度回访

**表结构**（`db/schema.rb:1194-1213`）：`account_id`、`conversation_id`、`message_id`、`rating` 整型、`feedback_message` text、`contact_id`、`assigned_agent_id`、`csat_review_notes`/`review_notes_updated_at`/`review_notes_updated_by_id`（主管复核三列）。

**设计意图**：CSAT 挂在 message 上（`message_id` 唯一索引——一次回访一条消息），评价人与被评价坐席都留外键；复核流（主管备注）也有列。判断：客服质检场景的「评价 + 复核」两级数据在一张表里用列族区分。

**主要查询与索引**：message_id 唯一 + conversation/contact/assigned_agent/account 各自单列（`db/schema.rb:1207-1212`）。

## 性能与数据库优化

1. **每租户序列生成 display_id**：初始迁移用触发器——accounts 行插入后 `create sequence IF NOT EXISTS conv_dpid_seq_<account_id>`（campaigns 同理 `camp_dpid_seq_<id>`），conversations/campaigns 插入前 `NEW.display_id := nextval(...)`（`db/migrate/20230426130150_init_schema.rb:848-872`；模型侧 `app/models/conversation.rb:448-451`）。插入后模型回读一次拿 display_id（`app/models/conversation.rb:388-395`）。彻底避免 `MAX(display_id)+1` 的并发重号。
2. **按查询形状定制复合索引**：conversations 的 `(account_id,inbox_id,status,assignee_id)` 与 `(account_id,last_message_at,display_id) DESC NULLS LAST`（`db/schema.rb:1076-1078`）直接对应客服列表页的筛选 + 排序；messages 的 `(conversation_id,account_id,created_at DESC)` 对应消息流翻页（`db/schema.rb:1549`）。
3. **表达式与 JSONB 内字段索引**：contacts 的 `lower(email),account_id` 表达式索引（`db/schema.rb:874`）；messages 的 `((additional_attributes->'campaign_id'))` GIN 表达式索引（`db/schema.rb:1543`）。
4. **部分索引收窄索引体积**：contacts 的非空身份数据部分索引（`db/schema.rb:876,879`）、conversations 的 `sla_policy_id IS NOT NULL`（`db/schema.rb:1090`）、conversation_monitor_scans 的 `kind='initial'` 唯一部分索引（`db/schema.rb:952`）、data_exports 的 `artifacts_expired_at IS NULL`（`db/schema.rb:1283`）、copilot_runs 的按状态部分索引（`db/schema.rb:1162-1163`）。
5. **GIN trigram 模糊搜索**：contacts 四字段 trigram（`db/schema.rb:884`）、messages.content trigram（`db/schema.rb:1548`）、tags.name trigram（`db/schema.rb:1784`）——Postgres 原生方案替代外部搜索引擎。
6. **pgvector 向量检索**：article_embeddings 与 captain_faq_suggestions/captain_assistant_responses 的 `embedding vector(1536)` 列 + `ivfflat` 索引（`db/schema.rb:197-204, 427, 528`，后者带 `vector_cosine_ops`）——知识库语义搜索直接用 Postgres，不引独立向量库。
7. **预聚合报表**：reporting_events_rollups 每事件 upsert 累加，唯一键五列，三条覆盖索引按唯一键/维度摘要/时间序列三种读法设计（`db/schema.rb:1712-1714`；`app/services/reporting_events/rollup_service.rb`）。
8. **数据库约束兜底**：conversation_monitor_daily_usages 的 `check_constraint "calls_count >= 0"`（`db/schema.rb:914`）——配额类计数用 check 约束防负数；conversation_outcomes 用两个互斥的部分唯一索引表达「每会话至多一个 initial episode / 一个未结束 episode」（`db/schema.rb:1024-1025`）。
9. **反范式减少 JOIN**：conversations.cached_label_list（`db/schema.rb:1069`、`app/models/conversation.rb:224-225`）；tags.taggings_count 计数列（`db/schema.rb:1783`）。
10. **幂等去重靠唯一索引**：automation_rule_pending_executions 的 `(automation_rule_id,conversation_id,episode_key)` 唯一（`db/schema.rb:307`）；conversation_monitor_automation_deliveries 的 `(automation_rule_id,monitor_id,conversation_id)` 唯一 + `(status,updated_at)` 清理扫描索引（`db/schema.rb:899,903`）；campaign_recipients 的 `source_id` 部分唯一索引（`db/schema.rb:385`）。
11. **任务租借（lease）建模**：conversation_monitor_work_items 的 `lease_token`/`lease_expires_at`（`db/schema.rb:963-964`）与 copilot_runs 的 `lease_until`/`lease_token`（`db/schema.rb:1151-1152`）——用「租约 + 到期时间」列实现多 worker 抢占，配合 `attempts` 计数与按状态的部分索引。
12. **审计表按访问模式建索引**：audits 表（`db/schema.rb:269-293`）对 auditable、associated、user、request_uuid、created_at 五个方向各建索引，服务事后追责查询。
13. **托管数据的批量清理设计**：`app/jobs/internal/process_stale_contacts_job.rb:1-30` 注释写明策略——每天按 `id % 5` 分组只处理一部分账号、每批最多 20 个账号，清理「无身份信息、无会话、超过 30 天」的僵尸 contacts。判断：把数据治理当成限流问题设计。

## 可迁移的建模模式

| 模式 | 一句话 | 本项目证据 |
| --- | --- | --- |
| 多租户隔离 | 每表带 account_id，唯一性与索引都以 account_id 为前缀列 | conversations `(account_id,display_id)` 唯一（`db/schema.rb:1074`）、contacts `(email,account_id)` 唯一（`db/schema.rb:882`）、全库索引几乎都以 account_id 打头 |
| 租户内业务编号 | 每租户一个数据库序列 + 插入触发器，并发安全的人类可读编号 | `conv_dpid_seq_<account_id>` 触发器（`db/migrate/20230426130150_init_schema.rb:848-872`） |
| 自定义字段（EAV）、JSON 灵活字段 | 元数据定义表 + 行内 JSONB 值块，需要过滤的字段用表达式索引补 | custom_attribute_definitions（`db/schema.rb:1215-1230`）+ contacts/conversations 的 custom_attributes JSONB + messages 的 JSONB 表达式索引（`db/schema.rb:1543`） |
| 身份与凭据映射 | 渠道内技术身份挂到租户内自然人；第三方登录用 provider/uid 对；API 令牌多态挂 owner | contact_inboxes `(inbox_id,source_id)` 唯一（`db/schema.rb:849`）、users `(uid,provider)` 唯一（`db/schema.rb:1869`）、access_tokens owner_type/owner_id（`db/schema.rb:22-28`） |
| 计数器与反范式 | 列表高频展示的聚合/关联冗余回主表行 | conversations.cached_label_list（`db/schema.rb:1069`）、tags.taggings_count（`db/schema.rb:1783`）、conversation_outcomes 的 first/last_reply_at 冗余列（`db/schema.rb:1006-1010`） |
| 预聚合 | 事件流表 + 按日期×维度×指标的预聚合表，upsert 累加 | reporting_events_rollups（`db/schema.rb:1701-1715`）+ `app/services/reporting_events/rollup_service.rb` |
| 通用附件与引用 | 附件、令牌、授权、通知统一用多态引用（type/id 对）表达 | messages→attachments（`db/schema.rb:253-267`）、access_tokens owner 多态（`db/schema.rb:22-23`）、platform_app_permissibles permissible 多态（`db/schema.rb:1616-1617`）、notifications primary/secondary_actor 多态（`db/schema.rb:1596-1599`） |
| 权限与 ACL、审计与历史版本 | 租户内角色枚举 + 自定义角色权限数组；审计表通吃所有对象 | account_users.role + custom_roles.permissions 数组（`db/schema.rb:1244-1252`）、audits 表 auditable/associated 多态 + version 列（`db/schema.rb:269-293`） |
| 幂等与去重、状态机 | 规则执行、投放去重用唯一索引兜底；会话/消息状态用整型枚举 | automation_rule_pending_executions 的 episode 唯一键（`db/schema.rb:307`）、conversation_outcomes 的互斥部分唯一索引（`db/schema.rb:1024-1025`）、conversations.status/messages.message_type 整型枚举 |
| 任务与队列 | 异步任务落表：到期时间 + 状态 + 租约列 + 按状态的部分索引 | automation_rule_pending_executions 的 `(status,due_at)`（`db/schema.rb:310`）、conversation_monitor_work_items 的 lease_token/lease_expires_at（`db/schema.rb:963-964`）、copilot_runs 的租约与按状态部分索引（`db/schema.rb:1151-1163`） |
| 地理与搜索索引 | 模糊搜索与语义检索都用 Postgres 原生索引：GIN trigram + pgvector ivfflat | contacts 四字段 trigram（`db/schema.rb:884`）、messages.content trigram（`db/schema.rb:1548`）、article_embeddings 的 ivfflat（`db/schema.rb:203`） |
| 限流与配额 | 配额计数带 check 约束防负数，容量建模成策略表 | conversation_monitor_daily_usages 的 check_constraint（`db/schema.rb:914`）、agent_capacity_policies + inbox_capacity_limits（`db/schema.rb:1398-1407`） |

## 来源

- [oss] chatwoot/chatwoot @ c9204f1，主体 MIT Expat + `enterprise/` 目录专有 Enterprise License。快照经 GitHub tarball 获取（只读快照，无 `.git`）；本文所有 `db/...`、`app/...` 路径均相对快照根目录，行号以实际读到的文件内容为准。许可证声明见快照内 `LICENSE` 与 `enterprise/LICENSE`。
- 主体证据：`db/schema.rb`、`db/migrate/20230426130150_init_schema.rb`、`app/models/conversation.rb`、`app/services/reporting_events/rollup_service.rb`、`app/jobs/internal/process_stale_contacts_job.rb`、`Gemfile`、`VERSION_CW`、快照根 `LICENSE`、`enterprise/LICENSE`。

## 未核实

- star 数（约 41k）来自任务描述，未在本会话核实。
- commit c9204f1 无法在快照内复核（无 `.git`），行号基于快照实际文件内容。
- feature_flags 位图的「第几位对应哪个特性」常量映射未读到（在模型或常量文件里，本次未展开）。
- users.tokens JSON 列的读写路径（devise_token_auth 的具体用法）未读模型代码，仅凭列定义推断为多设备令牌桶。
- users.email「唯一性放应用层」为判断（依据是只有普通索引 + STI 结构），未读到具体唯一性校验代码。
- conversations.status 与 messages.message_type 的完整枚举取值清单未逐个核对枚举定义文件。
- captain_* 与 copilot_* 表族的运行行为（调度、审批流）未读服务代码，仅从表结构推断。
- automation_rules 的 conditions/actions JSONB 规则 DSL 结构未读执行器代码。
- business 表 109 张的口径：113 张 create_table 扣除 4 张 Rails 框架表（action_mailbox_inbound_emails、active_storage_attachments/blobs/variant_records）；各业务表的归属子域见全景的口径段。
