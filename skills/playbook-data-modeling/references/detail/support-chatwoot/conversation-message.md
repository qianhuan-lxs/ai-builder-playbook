# Chatwoot 子域深读：会话、消息与协作（12 张表）

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/conversation-message.md](schema/conversation-message.md)。

覆盖表：conversations、messages、attachments、conversation_participants、mentions、csat_survey_responses、calls、sla_policies、applied_slas、sla_events、campaigns、campaign_recipients。全文路径相对快照根目录；`schema.rb` 指 `db/schema.rb`。基线：chatwoot/chatwoot @ c9204f1（快照经 GitHub tarball 获取）。

## 1. 子域要解决的业务问题

会话是客服工作台的事务核心，要同时满足：客服列表页「租户内按状态筛选 + 按最后消息排序」的毫秒级响应（大租户几十万会话）；人类可读的 `#编号` 且并发创建不重号；消息流支持多态发送者（坐席/客户/机器人）与十几种 content_type；内部备注不发给客户；SLA 的策略内容可改而不污染历史应用；群发 campaign 要逐收件人留投递状态。

## 2. 实体与关系

```mermaid
erDiagram
    contacts ||--o{ conversations : ""
    inboxes ||--o{ conversations : ""
    conversations ||--o{ messages : ""
    messages ||--o{ attachments : ""
    conversations ||--o{ conversation_participants : ""
    users ||--o{ conversation_participants : ""
    conversations ||--o{ mentions : ""
    messages ||--o| csat_survey_responses : "1:1 回访"
    conversations ||--o{ calls : ""
    sla_policies ||--o{ applied_slas : ""
    conversations ||--o{ applied_slas : ""
    applied_slas ||--o{ sla_events : ""
    campaigns ||--o{ campaign_recipients : ""
```

conversations 上还有 assignee_id（负责坐席）、team_id、campaign_id、sla_policy_id 等可选归属（`schema.rb:1048, 1060-1067`）——「负责」是一对一列，「参与」是关系表（conversation_participants），两种协作语义分开建模。

## 3. 每张表的非显然列、约束与索引

### conversations（`schema.rb:1044-1096`）

- `display_id` 每租户递增：由触发器 `NEW.display_id := nextval('conv_dpid_seq_' || NEW.account_id)` 生成（`db/migrate/20230426130150_init_schema.rb:854-859`；模型侧声明 `app/models/conversation.rb:448-451`）；插入后模型回读一次拿值（`app/models/conversation.rb:388-395`，注释解释为什么不能 reload——会清掉 previous_changes 破坏事件分发）。序列在 accounts 插入时创建（`schema.rb:848-853`）。
- `uuid` 由数据库函数 `gen_random_uuid()` 默认生成（`schema.rb:1057`）：uuid 与 display_id 双轨，API 用 uuid、人工用 `#编号`。
- 三个 last_seen 列分立（contact/agent/assignee）：已读回执按角色独立计算。
- `last_activity_at` 默认 `CURRENT_TIMESTAMP`（数据库函数默认值）+ `last_message_at` 分列：活动（状态变化、备注）与消息（客户可感知）是两种「最后时间」。
- `first_reply_created_at`、`waiting_since`、`snoozed_until`、`status_changed_at`：SLA 与待办的锚点列族。
- `cached_label_list` text：标签逗号分隔冗余，避免列表页 JOIN taggings；模型层拆分（`app/models/conversation.rb:224-225`），删除时把值塞进清理数据（`app/models/conversation.rb:415-424`）。
- 19 条索引（`schema.rb:1074-1095`）：每条都能对应到具体查询——`(account_id,display_id)` 唯一（分页锚点）、`(account_id,inbox_id,status,assignee_id)`（列表筛选）、`(account_id,last_message_at,display_id) DESC NULLS LAST`（进行中排前）+ 正序版、`(assignee_id,account_id)`（我的会话）、`(account_id,status,created_at)`、`(status,priority)`、`(waiting_since)`、`(first_reply_created_at)`（SLA 视角）、`(sla_policy_id)` 部分索引等。

### messages（`schema.rb:1524-1557`）

- `message_type`/`content_type`/`status` 三列整型枚举：消息类型（incoming/outgoing/activity/template）、内容形态（text/input_select/cards/form）、发送状态分离。
- `private` 布尔默认 false：内部备注与客户可见消息同表，靠一列区分——查询简单，泄露风险靠 API 层过滤。
- `sender_type`/`sender_id` 多态：User/Contact/AgentBot 三种发送者。
- `content_attributes` JSON：结构化扩展（如邮件主题）；`processed_message_content`：清洗后文本（全文检索/情感分析）；`sentiment` JSONB。
- `source_id` text 无唯一约束：渠道侧消息 ID 允许重复，去重靠应用层（判断）。
- 索引族见卡片骨干表 9——核心是 `(conversation_id,account_id,created_at DESC)` 会话流翻页与两条 GIN（content trigram 全文、`additional_attributes->'campaign_id'` 表达式）。

### attachments（`schema.rb:253-267`）

业务附件行：`file_type` 枚举、`external_url`（外部托管）、`coordinates_lat/long`（位置消息）、`fallback_title`/`extension`、`meta` JSONB。字节流由 Rails Active Storage 框架表承载——业务表与存储表分层。

### conversation_participants（`schema.rb:1032-1042`）

`(user_id,conversation_id)` 唯一：一人至多参与一次；assignee 之外的多用户协作语义。account_id 也在行上（租户过滤）。

### mentions（`schema.rb:1511-1522`）

会话内 @人：`(user_id,conversation_id)` 唯一 + `mentioned_at`。提及落表让「我的提及」查询不需要扫消息内容。

### csat_survey_responses（`schema.rb:1194-1213`）

满意度回访挂消息：`message_id` 唯一索引（一次回访一条消息）；`rating` + `feedback_message` + `contact_id` + `assigned_agent_id`（被评价坐席）；复核三列（`csat_review_notes`/`review_notes_updated_at`/`review_notes_updated_by_id`）——评价与主管质检两级数据同表。

### calls（`schema.rb:331-356`）

语音通话：`(provider,provider_call_id)` 唯一（网关侧 ID 定位）；`status` 默认 "ringing" + `ring_state` JSONB（接续状态）；`transcript` text（转写）；`(provider,created_at)` 部分索引 where status='ringing'（振中通话扫描）。

### sla_policies / applied_slas / sla_events（`schema.rb:1732-1760`、`schema.rb:183-195`）

三段式：策略（`first/next/resolution_time_threshold` float + `only_during_business_hours`）→ 应用实例（applied_slas：`(account_id,sla_policy_id,conversation_id)` 唯一 + `sla_status` 整型 + `completed_at`）→ 事件（sla_events：`event_type` + `meta` JSONB，五个外键方向各建索引）。策略内容变更不影响历史应用行——SLA 报表回看的是「当时 applied 的策略」。

### campaigns + campaign_recipients（`schema.rb:358-414`）

- campaigns 也有 `display_id` 每租户序列（`camp_dpid_seq_<account_id>` 触发器，`db/migrate/20230426130150_init_schema.rb:860-872`）。
- `audience`/`trigger_rules`/`template_params` JSONB：受众、触发条件、模板参数数据化。
- `whatsapp_cursor` bigint：分批群发的续跑游标落列。
- campaign_recipients：`(campaign_id,contact_id)` 唯一（一人一次）；`source_id` 部分唯一索引 where not null；sent/delivered/read/failed 四时间戳 + `send_attempted_at`；`message_content` text 冗余当时发送内容（模板渲染后的快照）——回看不依赖当前模板。

### campaigns + campaign_recipients（`schema.rb:358-414`）

- campaigns 也有 `display_id` 每租户序列（`camp_dpid_seq_<account_id>` 触发器，`db/migrate/20230426130150_init_schema.rb:860-872`）——群发活动同样有人类可读编号。
- `campaign_type`/`campaign_status` 双枚举（ongoing 站内触发 / one_off 群发）+ `scheduled_at` + `started_at`/`completed_at` 时间列；`trigger_only_during_business_hours` 布尔。
- `audience` JSONB（目标受众快照）、`trigger_rules` JSONB（站内触发条件）、`template_params` JSONB（WhatsApp 模板参数）——三种 campaign 形态的差异全在 JSONB。
- `whatsapp_cursor` bigint：分批群发的续跑游标落列——中断后从游标继续，不重复发送。
- campaign_recipients：`(campaign_id,contact_id)` 唯一（一人一次）；`source_id` 部分唯一索引 where not null；sent/delivered/read/failed 四时间戳 + `send_attempted_at`；`message_content` text 冗余当时发送内容（模板渲染后的快照）——回看不依赖当前模板；`contact_inbox_id` 外键记住从哪个渠道身份发出去。

### conversations 列速查（非显然列）

| 列 | 形态 | 意图 | 出处 |
| --- | --- | --- | --- |
| display_id / uuid | 序列编号 / gen_random_uuid() | 人类可读编号与 API 身份双轨 | `schema.rb:1052, 1057` |
| status + status_changed_at | 整型枚举 + 时间 | 会话状态机及迁移时刻 | `schema.rb:1047, 1072` |
| assignee_id / team_id / campaign_id / sla_policy_id | 可空外键 | 负责人、团队、来源活动、SLA | `schema.rb:1048, 1060-1067` |
| 三个 last_seen 列 | 可空时间 | 客户/坐席/负责人的已读回执分列 | `schema.rb:1053-1054, 1064` |
| last_activity_at / last_message_at | 数据库默认 CURRENT_TIMESTAMP / 可空 | 「有动静」与「有新消息」分列 | `schema.rb:1059, 1073` |
| first_reply_created_at / waiting_since / snoozed_until | 可空时间 | SLA 与待办锚点 | `schema.rb:1065-1068, 1062` |
| cached_label_list | 逗号分隔 text | 标签反范式，免列表页 JOIN | `schema.rb:1069` |
| additional_attributes / custom_attributes | JSONB | 渠道原始属性 / 自定义字段值 | `schema.rb:1055, 1063` |
| priority | 整型 | 工单优先级，与 status 组合索引 | `schema.rb:1066, 1092` |

## 4. 状态机与不变量

- conversations.status（open/resolved/pending/snoozed）流转由模型回调分发事件（`app/models/conversation.rb:397-413` 的 notify_status_change：saved_change_to_status? 判断 + dispatcher 派发）；枚举值映射在模型层，完整取值清单未逐个核对（进未核实）。
- 不变量「租户内编号唯一」：`(account_id,display_id)` 唯一 + 触发器序列保证（双重：序列防并发重号，唯一索引兜底）。
- 不变量「一消息至多一次 CSAT 回访」：csat.message_id 唯一。
- 不变量「同一策略同一会话至多一条应用行」：applied_slas 三列唯一。
- 不变量「一人至多参与一次会话」：participants (user_id,conversation_id) 唯一。
- messages 状态（sent/delivered/read/failed 的 message 层状态）由渠道回调推进，代码未读；`source_id` 无唯一约束说明渠道侧重号允许（判断）。

## 5. 典型查询与支撑索引

| 查询 | 索引 | 出处 |
| --- | --- | --- |
| 客服列表：租户内筛选状态 + 按最后消息排序 | conversations (account_id,last_message_at,display_id) DESC NULLS LAST | `schema.rb:1077` |
| 按收件箱 × 状态 × 坐席组合筛选 | conversations (account_id,inbox_id,status,assignee_id) | `schema.rb:1076` |
| 我的会话 | conversations (assignee_id,account_id) | `schema.rb:1081` |
| 待办/SLA 视角 | conversations (waiting_since)、(first_reply_created_at)、(account_id,status,created_at) | `schema.rb:1079, 1086, 1095` |
| 会话消息流翻页 | messages (conversation_id,account_id,created_at DESC) | `schema.rb:1549` |
| 消息子串搜索 | messages content GIN trigram | `schema.rb:1548` |
| 按 campaign 找消息 | messages JSONB 表达式 GIN 索引 | `schema.rb:1543` |
| 会员打开过的会话标签过滤 | conversations.cached_label_list（LIKE，无索引，小范围过滤） | `schema.rb:1069`（判断：列表页串行过滤，不走索引） |
| SLA 事件追责 | sla_events 五个外键方向索引 | `schema.rb:1742-1746` |
| 振中通话扫描 | calls (provider,created_at) where status='ringing' | `schema.rb:354` |
| 群发进度：批次内按状态统计 | campaign_recipients (campaign_id,status) | `schema.rb:380` |
| 群发回查：收件人收到的原文 | campaign_recipients.message_content 行内快照 | `schema.rb:368` |
| 群发幂等：同一活动同一联系人至多一次 | campaign_recipients (campaign_id,contact_id) 唯一 | `schema.rb:379` |
| 通话转写回放 | calls.message_id 索引（通话挂到发起消息） | `schema.rb:353` |
| 会话参与者列表 | conversation_participants (conversation_id) 索引 | `schema.rb:1039` |
| 我的提及提醒 | mentions (user_id) 索引 | `schema.rb:1521` |

## 6. 取舍与坑

- **每租户序列触发器是 display_id 的唯一并发安全解**：应用层 MAX+1 在高并发创建会撞号，SELECT ... FOR UPDATE 串行化会瓶颈在锁。代价：跨数据库可移植性差（依赖 Postgres 触发器与序列）、插入后需回读一次。判断：会话编号如果只是内部 ID 而无人工沟通需求，直接用全局自增或 uuid 更简单。
- **`priority` 与 `status` 的组合索引发人深省**：`(status,priority)`（`schema.rb:1092`）说明产品把「队列里优先处理的工单」作为一等查询——客服工单系统的优先级列不该是摆设，要跟状态列配对进索引。
- **`identifier` 外部引用列**：conversations.identifier 与 `(identifier,account_id)` 索引（`schema.rb:1058, 1087`）让外部系统（电商订单、CRM）把自己的单号挂到会话上按号回查——外部引用做成可空唯一列比 JSONB 字段更可索引。
- **`snoozed_until` 是状态的一部分也是时间锚点**：稍后提醒建模成「状态值 snoozed + 截止时间列」，而不是往任务队列塞延迟消息——会话的重开与延后由查询时的条件判断（snoozed_until <= now）完成，没有定时任务搬状态。判断：状态 + 截止时间的组合是「到期自动变化」的轻量解，适合读多写少的场景。
- **campaign 与 conversation 的关系是弱关联**：campaign_id 只是来源标记（`schema.rb:1061`），群发的执行状态在 campaign_recipients 侧——会话流与营销流通过这条弱引用衔接，互不阻塞。
- **19 条索引是「按查询建索引」的正面教材也是负担**：每条索引都能指出对应查询，但写放大（每条消息落地要更新会话行的多个索引无关——索引在 conversations 表上，消息高频插入不触它们；会话行更新频率远低于消息）。照搬前先列出自己真实的前十查询再对号入座，不要整包抄。
- **cached_label_list 是「列表页免 JOIN」的经典反范式**：代价是标签变更要同步更新所有涉及会话行（批量更新）+ 删除时特殊处理（`app/models/conversation.rb:415-424`）。标签频繁变更的场景要评估同步成本。
- **private 布尔而不是独立备注表**：内部备注与客户消息同表同索引结构，查询简单；泄露风险完全压在 API 序列化层。安全敏感系统可考虑分表硬隔离。
- **SLA 三段式的价值在「策略可变」**：如果 SLA 策略从不变更，applied_slas 中间表是过度设计（直接在 conversations 上挂 policy_id 即可）；策略要调阈值、要回看历史时，实例行是唯一能保真的结构。
- **campaign_recipients 冗余 message_content**：群发回看不依赖当前模板内容——「当时发了什么」是审计刚需。照搬时注意行宽（每收件人一份全文）。
- **JSONB 表达式索引是「灵活字段的过滤出口」**：custom_attributes 塞 JSONB 后，新增高频过滤字段就补一条表达式索引（campaign_id 是先例）。判断：这是 JSONB 灵活性与 SQL 过滤能力的折中路径，但每个索引都要真实查询支撑。

## 来源

- [oss] chatwoot/chatwoot @ c9204f1，主体 MIT Expat + `enterprise/` 目录专有 Enterprise License。快照经 GitHub tarball 获取；本文 `schema.rb` 指 `db/schema.rb`，行号以实际读到的文件内容为准。

## 未核实

- conversations.status/messages.message_type/status 的完整枚举取值未逐个核对枚举定义文件。
- display_id 触发器在「账号删除后序列残留」场景的处理未读到。
- messages 状态推进与渠道回调的代码未读；source_id 去重逻辑未读。
- cached_label_list 与标签变更的批量同步机制未读（ConversationTagCache 之类服务）。
- sla_events.event_type 的取值与触发判定代码未读。
- calls 的 provider 枚举取值未逐个核对。
