# Zulip：即时通讯与团队协作（企业 IM / 团队聊天）的数据建模与数据库优化

> 一句话定位：Zulip 是开源团队聊天与协作平台（话题式 IM），Python/Django + PostgreSQL + Tornado + RabbitMQ + memcached；最值得学的是它怎么回答「每用户消息读写状态放到亿级规模怎么办」——Recipient 收件人间接层、UserMessage 扇出表 + 位域 flags + 局部索引、长期不活跃用户软停用这三件套，是聊天类产品数据设计的教科书。

## 概况

| 项 | 内容 |
| --- | --- |
| 仓库 | zulip/zulip @ commit a33a3a5（GitHub tarball 只读快照，无 `.git`，commit 由任务指定，快照内无法复核） |
| 版本 | 14.0-dev+git（`version.py:3`） |
| 行业 | 即时通讯 / 团队协作（话题式组织聊天） |
| 技术栈与数据库 | Python + Django ORM（模型层在 `zerver/models/` 包）；数据库为 PostgreSQL（`zproject/computed_settings.py:357-358`）；事件推送走 Tornado 进程 + RabbitMQ 队列（`zerver/lib/queue.py:143`），缓存用 memcached（`zerver/lib/cache.py:31`） |
| 许可证 | Apache-2.0。依据：快照根目录 `LICENSE` 为 202 行标准 Apache License 2.0 全文（`LICENSE:1-5` 标题与版本号，`LICENSE:189-202` 附录授权条款结尾）；版权行保留模板占位符 "Copyright [yyyy] [name of copyright owner]"，未填具体版权人 [1] |
| 规模 | 约 2.6 万 star（任务给定，快照内无法核实）。表数量：**72 张**（口径：`zerver` 66 + `analytics` 5 + `confirmation` 1，不含 Django 框架表与数据库内部表；`zilencer`/`corporate` 为 Zulip Cloud 商业化 app 未计入，见「未核实」与领域对象全景）。数法：`rg '^class ' zerver/models/*.py` 共 104 个类声明，剔除 25 个 Enum/TypedDict/异常类与辅助类、2 个 Lookup 注册类（`zerver/models/lookups.py`）、10 个 abstract 模型基类后，剩 66 个具体 Django 模型即 zerver 的 66 张表（含 `UserGroup`/`NamedUserGroup` 多表继承的两张）；analytics 5 张、confirmation 1 张同类方法清点 |
| Schema 文件在哪 | 模型：`zerver/models/` 包（33 个文件、约 7000 行，`realms.py`、`users.py`、`streams.py`、`messages.py`、`recipients.py` 等）；迁移：`zerver/migrations/`（797 个迁移文件）；官方子系统文档：`docs/subsystems/sending-messages.md`、`docs/subsystems/unread_messages.md` |

读这份 schema 的三个入口提示：

- 消息域全部由 abstract 基类定义列（`AbstractMessage`、`AbstractUserMessage`、`AbstractEmoji`/`AbstractReaction`、`AbstractAttachment`），现役表与归档表各自继承一份——一套列定义服务两张物理表，归档表几乎零成本获得同构 schema（`zerver/models/messages.py:25, 158, 456, 574, 701`）。
- 每个模型文件不只写列，还把「这个模型对外暴露哪些字段」写成常量（如 `Stream.API_FIELDS`、`Subscription.API_FIELDS`，`streams.py:270-299, 451-461`），把 API 合同和存储 schema 的边界写在模型旁边。
- 索引定义里的注释是这份数据库文档质量最高的部分：每个复合索引都写明它服务哪条业务查询，读索引清单等于读查询负载画像。

## 这个项目要解决的建模难题

1. **「每用户已读/未读」要不要扇出成行**：Slack 类产品只存「读到哪」的位点，Zulip 因为要做话题级未读、星标、折叠、精确搜索「自己收到过的消息」，选择把每条消息 × 每个收件人写一行 `UserMessage`（每行只有 4 个整数）。收益是消息历史、全文搜索、已读状态的全部关键查询都能靠这一张表的索引完成；代价是发一条消息写 N 行——官方文档量化过这个延迟：每 2000 个订阅者约 1 秒（`docs/subsystems/sending-messages.md:296`）[2]。建模难点于是变成两问：扇出表如何用索引和位域扛住查询，写放大如何用「软停用」控制。它还顺手回答了「用户订阅之前的公开历史怎么互动」：事后补建的 UserMessage 行带 `historical` 位，与「当时就收到」区分开。
2. **频道消息和私聊能不能共用一条收件路径**：消息的收件人可能是频道（stream），也可能是一组人（1:1 私聊/群聊），两类收件人的元数据结构完全不同。Zulip 用一张极小的 `Recipient` 表做多态间接层，`Message` 只挂一个 `recipient_id`；群聊成员集合用「用户 ID 去重排序后 SHA1 哈希」收敛成 `DirectMessageGroup` 一行（`zerver/models/recipients.py:104-140`），避免 N 人群聊出现按成员组合爆炸建对象的问题。
3. **话题是消息的属性还是实体**：话题（topic）在库里是 `Message.subject` 一个字符串列，不是独立实体；但用户的「静音/关注话题」又是 (用户, 频道, 话题) 粒度的状态，落在独立的 `UserTopic` 表，且用「行不存在 = 继承默认」表达第三种状态（`zerver/models/user_topics.py:24-45`）。话题还要做大小写不敏感的唯一与匹配，这对唯一约束和索引的写法都有直接影响。
4. **权限模型怎么从布尔开关长成群组模型**：频道上「谁能发消息/谁能管理/谁能移出成员」最初是 role 整数枚举，现在演进为 Stream/Realm/NamedUserGroup 上十几个动作各一个 `can_*_group` 外键直接指向 `UserGroup`；系统角色（Owner/Admin/Moderator/Member/Guest）本身也是每个 realm 自动维护的 `NamedUserGroup` 行（`zerver/models/groups.py:11-30`），权限判断统一收敛为「组成员查询」。系统组的 id→name 映射用 memcached 缓存 7 天（`groups.py:186-191`），因为「role:admins」这类组在每个组织必然存在且极少变。
5. **消息无限增长与删除合规**：保留策略（retention）不直接 DELETE，而是把 `Message`/`UserMessage`/`Reaction`/`Attachment` 整套表各配一个 `Archived*` 影子表，用 `ArchiveTransaction` 把一次归档变成可恢复的事务（`zerver/models/messages.py:129-164`）；附件 orphan 再走第二轮独立清理，确认无引用才动物理文件。删除的中间态全部可查、可还原，这是「合规删除」和「误删恢复」共用同一套机制。

## 骨干实体关系

```mermaid
erDiagram
    Realm ||--o{ UserProfile : "组织内用户"
    Realm ||--o{ Stream : "频道"
    Stream ||--o| Recipient : "收件人 1:1"
    DirectMessageGroup ||--o| Recipient : "私聊组 1:1"
    Recipient ||--o{ Subscription : "订阅"
    UserProfile ||--o{ Subscription : ""
    Recipient ||--o{ Message : "消息收件目标"
    UserProfile ||--o{ Message : "sender"
    Message ||--o{ UserMessage : "扇出索引"
    UserProfile ||--o{ UserMessage : ""
    Message ||--o{ Reaction : "表情回应"
    UserProfile ||--o{ Reaction : ""
    Stream ||--o{ UserTopic : "话题策略"
    UserProfile ||--o{ UserTopic : ""
    Message }o--o{ Attachment : "附件引用"
    UserGroup ||--o{ UserGroupMembership : "成员"
    NamedUserGroup ||--o{ GroupGroupMembership : "嵌套子组"
```

未画入但重要的关系：

- `UserProfile ↔ UserGroup` 经 `UserGroupMembership` 多对多（`zerver/models/groups.py:166-171`），`NamedUserGroup` 对 `UserGroup` 是 Django 多表继承（一张父表一张子表，`groups.py:33-64`）。
- `Realm` 上挂 11 个 `can_*_group` 权限组外键（`zerver/models/realms.py:311-360`），`Stream` 上另有 11 个（`streams.py:130-158`）。
- `Recipient` 对 `Stream` 与 `DirectMessageGroup` 都是 1:1 反向：`Stream.recipient` OneToOne（`streams.py:51`）、`DirectMessageGroup.recipient` OneToOne 可空（`recipients.py:123`）。
- 归档侧的镜像关系：`ArchivedMessage`/`ArchivedUserMessage`/`ArchivedReaction`/`ArchivedAttachment` 与现役表同构，挂在 `ArchiveTransaction` 下（`messages.py:129-164, 701-712, 773-791`）。
- `UserProfile` 的设置列抽成 abstract `UserBaseSettings`，同构复用给 realm 级默认表 `RealmUserDefault`（`users.py:47-68, 463-468`）——「用户设置」与「组织新用户默认值」永远同结构，改默认值要配套迁移。
- 邀请链路：`PreregistrationUser` 承载邀请、SSO 预填与建组织三种用途，确认后回写 `created_user`；`MultiuseInvite` 支持一枚邀请多人使用（`prereg_users.py:60-136, 164-179`）。
- `PresenceSequence` 是每 realm 一行的序号发生器（`presence.py:87-100`），「增量拉取在线状态」的游标来源见性能节。

## 子域与深读

| 子域 | 解决什么问题 | 表数 | 深读文件 | 表结构 |
| --- | --- | --- | --- | --- |
| 消息流与扇出 | 收件人抽象、每用户扇出行、编辑史、归档两阶段删除 | 15（消息 8 + 话题 1 + 归档 6） | [message-fanout.md](../detail/im-zulip/message-fanout.md) | [消息与扇出](../detail/im-zulip/schema/message-fanout.md)、[话题与可见性](../detail/im-zulip/schema/topics.md)、[归档与保留](../detail/im-zulip/schema/archival.md) |
| 频道与订阅 | 频道元数据、订阅的「频道成员/群聊成员」二义、频道级权限组与通知偏好 | 6 | [streams-subscriptions.md](../detail/im-zulip/streams-subscriptions.md) | [schema](../detail/im-zulip/schema/streams-subscriptions.md) |
| 用户与身份 | 人与机器人同表、双 email 隐私、SSO 身份映射、邀请与确认流程、设备 | 13 | [users-identity.md](../detail/im-zulip/users-identity.md) | [schema](../detail/im-zulip/schema/users-identity.md) |
| realm 设置与权限组 | 组织大宽表、权限动作组化、组织自定义内容（EAV/emoji/链接化） | 18（租户 5 + 用户组 4 + 自定义内容 9） | [realm-settings.md](../detail/im-zulip/realm-settings.md) | [租户与组织](../detail/im-zulip/schema/realms.md)、[用户组与权限](../detail/im-zulip/schema/user-groups.md)、[组织自定义内容](../detail/im-zulip/schema/custom-content.md) |
| 互动与附件 | 表情回应的稳定字形标识、附件权限缓存 | 3 | 全景「互动与附件」小节 | [schema](../detail/im-zulip/schema/reactions-and-attachments.md) |
| 在线状态与活动 | 每 realm 增量游标的 presence、客户端活动计数 | 4 | 全景「在线状态与活动」小节 | [schema](../detail/im-zulip/schema/presence-and-activity.md) |
| 审计 | 组织管理动作事件留痕（extra_data JSON 差异） | 1 | 全景「审计」小节 | [schema](../detail/im-zulip/schema/audit-log.md) |
| 机器人与服务 | bot 的外部服务配置与 KV 存储 | 3 | 全景「机器人与服务」小节 | [schema](../detail/im-zulip/schema/bots.md) |
| 通知计划 | 定时邮件、一次性回复地址 | 3 | 全景「通知计划」小节 | [schema](../detail/im-zulip/schema/scheduled-notifications.md) |
| 分析预聚合 | 按 realm/user/stream × 时段的计数预聚合与断点重算 | 5 | 全景「分析预聚合」小节 | [schema](../detail/im-zulip/schema/analytics-counts.md) |
| 确认链接 | 通用确认 token 与业务状态行分离 | 1 | 全景「确认链接」小节 | [schema](../detail/im-zulip/schema/confirmation.md) |

全部 72 张业务表的一行式清单（含归档影子表分组规则与口径）见[领域对象全景](../detail/im-zulip/object-map.md)。以下保留按子域归组的核心表速览：每个子域每张表的全部字段见「表结构」一列的文件，由提取脚本从源码生成，不做概括。

| 领域 | 核心表 | 一句话职责 |
| --- | --- | --- |
| 租户 | Realm、RealmDomain、RealmAuthenticationMethod、RealmExport | 组织本体（子域名唯一 string_id）、邮箱域白名单、组织可用的登录后端、导出任务 |
| 用户与身份 | UserProfile、ExternalAuthID、UserStatus | 用户 + 机器人同一张表（is_bot/bot_type）、外部 SSO 身份映射（realm 内方法+ID 唯一）、用户状态文案与 emoji |
| 邀请流程 | PreregistrationUser、MultiuseInvite、PreregistrationRealm、EmailChangeStatus、RealmReactivationStatus、RealmCreationStatus | 各类「确认链接」生命周期：邀请预注册（含预置频道/组/角色）、可反复使用的多用途邀请、改邮箱/组织复活/建组织的状态行 |
| 频道与订阅 | Stream、Subscription、DefaultStream(Group)、ChannelEmailAddress、ChannelFolder | 频道元数据与权限组、(用户,收件人) 订阅关系与频道级通知偏好、新用户默认频道、邮件转发频道的 email token |
| 收件间接层 | Recipient、DirectMessageGroup | 把「频道」和「群聊」统一成 Message 可引用的收件人；群聊按成员哈希去重 |
| 消息 | Message、SubMessage、ScheduledMessage、Draft、OnboardingUserMessage | 消息主表（正文+渲染结果+编辑历史）、消息附属小部件（投票等）、定时消息、草稿、新用户欢迎消息的 flags 模板 |
| 每用户消息索引 | UserMessage | (用户,消息,flags) 扇出表：已读/星标/折叠/@提醒全在一个整型位域里 |
| 话题 | UserTopic | 每用户对 (频道,话题) 的可见性策略：静音/解除静音/关注 |
| 互动 | Reaction | 消息表情回应，(用户,消息,类型,emoji_code) 唯一 |
| 附件 | Attachment、ImageAttachment | path_id 指向对象存储、消息多对多引用、图片宽高与缩略图元数据 |
| 归档与保留 | ArchiveTransaction、ArchivedMessage/UserMessage/Reaction/Attachment | 消息保留策略的两阶段归档，可整体恢复 |
| 群组与权限 | UserGroup、NamedUserGroup、UserGroupMembership、GroupGroupMembership | 通用用户组（权限目标）、具名组（含 8 个系统角色组）、人-组与组-组两层成员关系 |
| 在线状态 | UserPresence、PresenceSequence、UserActivity | 每 realm 增量序号的最后在线时间；序号发生器兼任行锁；客户端活动计数 |
| 审计 | RealmAuditLog | 组织内一切管理动作的事件日志，extra_data JSON 存新旧值 |
| 机器人 | Service、BotStorageData、BotConfigData | outgoing webhook/内嵌机器人的调用配置与 KV 存储（机器人本体是 UserProfile 行） |
| 自定义资料 | CustomProfileField、CustomProfileFieldValue | 组织自定义资料字段（EAV 两表） |
| 预聚合分析 | analytics.FillState、RealmCount、UserCount、StreamCount | 按 (用户/频道/realm × 天/小时) 预聚合计数，FillState 记录可重算进度 |
| 设备与推送 | PushDeviceToken、Device | 移动推送 token 注册、客户端设备 |
| 通知计划 | ScheduledEmail、MissedMessageEmailAddress、ScheduledMessage | 摘要/错过的消息邮件的定时任务与一次性回复地址 |
| 个人配置与辅助 | Draft、SavedSnippet、AlertWord、NavigationView、OnboardingStep、MutedUser、RealmFilter、RealmPlayground | 草稿、常用语、提醒词、保存的视图、引导步骤、屏蔽用户、链接化规则、代码运行环境 |

地图之外值得注意的两个结构性事实：

- **表是成对出现的**：每个「会被保留策略删除」的域都有一张同构影子表（ArchivedMessage/UserMessage/Reaction/Attachment），删除因此拆成「搬家 + 清点 + 物理清理」三个可恢复阶段，而不是一个大 DELETE 事务。
- **默认值是一条链**：用户级设置（UserProfile）→ 频道级覆盖（Subscription 的可空布尔）→ 组织新用户默认（RealmUserDefault），三层各管一段，读取时逐层回退；这也是为什么 Subscription 通知列必须可空。

## 骨干表逐列解读

17 张骨干表覆盖全部核心子域：1–4 讲「收件与扇出」主轴，5–6 讲权限与订阅载体，7–9 覆盖话题、互动、文件与身份，10–14 是租户与组织层，15–17 是状态、审计与统计。每张表按「用途 → 结构（常规列合并）→ 非显然列设计意图 → 主要查询与索引」读。它们的共同点：`Meta` 里的索引清单带业务注释、语义列带设计注释，设计意图直接写在代码里。

### 1. Recipient —— 消息收件人的统一间接层

改写后的列清单：`id` 自增主键；`type_id` 整数（指向 Stream.id 或 DirectMessageGroup.id）；`type` smallint（2=频道消息、3=私聊组，`zerver/models/recipients.py:44-46`）。

- 设计意图：给 `Message` 一个标量外键就能表达任意收件形态，避免「stream_id 可空 + huddle_id 可空」的双列判别式。类注释自称 "essentially functions as a generic foreign key"（`recipients.py:15-21`）。
- 判断：它没有用 Django 的 GenericForeignKey（content_type + 主键文本列），而是手写 `(type, type_id)` 两列加唯一约束——保持 `type_id` 是可 join 的整数列，查询计划和索引都更可控。
- `Subscription` 也挂 Recipient 而不是直接挂 Stream——于是「订阅频道」和「在群聊组里」是同一种关系，一套查询同时服务两种消息的收件人计算。
- 只有两种类型值：频道消息和私聊组。1:1 私聊也走 DirectMessageGroup（两人群聊），即「私聊=两人组」没有独立建模。
- 索引与约束：`unique (type, type_id)`（`recipients.py:48-49`），`type_id`、`type` 各带 db_index。
- 配套查询函数展示了它的用法：`bulk_get_direct_message_group_user_ids` 从 Subscription 反查群成员（`recipients.py:78-101`）。

### 2. Message —— 消息主表

改写后的列清单：`id`；`sender` → UserProfile；`recipient` → Recipient；`realm` → Realm（冗余）；`type` smallint（普通消息/话题解决通知，`messages.py:40-59`）；`subject` varchar(60) 即话题名；`content` text 原始 Markdown；`rendered_content` text 渲染后的 HTML；`rendered_content_version` int；`date_sent`（带索引）；`sending_client` → Client；`last_edit_time` 可空；`edit_history` text（JSON 编码的编辑历史，最旧在前）；`has_attachment` / `has_image` / `has_link` / `is_channel_message` 四个布尔索引位；`search_tsvector` tsvector。

- `realm` 冗余在消息上是刻意的：注释写明 "Important for efficient indexes and sharding in multi-realm servers"（`messages.py:33-38`），跨 realm 机器人消息是唯一例外。
- 话题不建实体表，就是这个字符串列；但私聊的话题值不用空串而用 `\x07`（BEL 控制字符）：空串会让查询计划器误以为「大多数消息都是空话题」而放弃索引走全表扫描（`messages.py:61-74`）——用数据修复统计信息问题而非改 schema 的少见案例。
- 正文存原始 Markdown + 渲染结果两份：渲染贵、读多写少，`rendered_content_version` 留给日后批量重渲染时判断哪些行已经处理过（`messages.py:89-95`）。
- `edit_history` 直接内联在消息行而不是独立版本表：编辑是低频操作，注释写明它是一份「JSON 编码的编辑历史列表」（`messages.py:105-107`），配合 `edit_history IS NOT NULL` 的部分索引只服务重渲染迁移。
- 四个内容特征布尔（含附件/图/链接/是否频道消息）都带 db_index：它们是导出、归档、邮件摘要等批处理任务的过滤条件，也是部分索引的 WHERE 子句。
- `DEFAULT_SELECT_RELATED = ["sender", "realm", "recipient", "sending_client"]` 把消息行最常用的四个 join 固化成模型常量，所有取消息的调用统一带出来，避免循环里的 N+1（`messages.py:182`）。
- 索引与约束（`messages.py:188-273`，每个索引注释都写明服务的查询）：GIN `search_tsvector`（`fastupdate=False`）；`(realm_id, recipient_id, id)` 支持跨频道移动与批量按序扫描；`(realm_id, recipient_id, date_sent)` 支持摘要邮件与归档；`(realm_id, sender_id, recipient_id)` 支持导出与用户消息清理；`(realm_id, date_sent)` 支持分析与保留策略；三个以 `Upper(subject)` + `id DESC`、条件 `is_channel_message=True` 的部分索引支撑话题内取消息与最近话题；`(realm_id, id DESC)` 服务首条可见消息计算；`id WHERE edit_history IS NOT NULL` 部分索引服务迁移。

### 3. UserMessage —— 每用户消息索引（本项目最核心的设计）

改写后的列清单：`id` **BigAutoField**（不是消息 id：每行自身有独立 bigint 主键）；`user_profile` → UserProfile（显式 `db_index=False`）；`message` → Message；`flags` 整型位域（django-bitfield，13 个命名位：read、starred、collapsed、mentioned、stream/topic wildcard mention、group_mentioned、has_alert_word、historical、is_private、active_mobile_push_notification、hide_link_previews，另有 2 个已废弃清零位，`messages.py:468-498`）。

- 已读、星标、折叠、是否被 @ 全部压缩进一个整数的位域，行宽只有「4 个整数」；官方注释直言 "UserMessage is the largest table in many Zulip installations"（`messages.py:454-455`）。
- flags 有一套纪律：`NON_API_FLAGS`（is_private、推送中标记）不出 API；`NON_EDITABLE_FLAGS`（mentioned、historical 等建行时一次定型）不允许事后编辑（`messages.py:499-515`）——位域不是乱用的口袋。
- `historical` 位值得单独说：用户订阅晚于消息发送时补建的 UserMessage 行带此标记，用来在界面还原「你订阅之前的历史」分界线，是「扇出行可以事后补」的语义基础（`messages.py:482-487`）。
- `is_private` 位是收件类型的反范式：把 `message.recipient.type` 复制到位域里，让「某用户的私聊消息」有一个带该条件的专用索引（`messages.py:488-491`）。
- `user_profile` 上故意不加单列索引：`unique (user_profile, message)` 的前缀就是它，且能保证结果按 message_id 有序；加单列索引反而会让计划器选中它后对用户全部行做额外排序（`messages.py:459-466`）。
- 查询不依赖 ORM 位运算：`where_flag_is_present()` 拼出 `flags & <bit> <> 0`，与局部索引的谓词逐字一致（`messages.py:522-535`）；注释解释 ORM 默认生成的 `flags & 2 = 2` 匹配不上索引。
- 索引与约束：`unique (user_profile, message)`；10 个局部（partial）索引全部以位域条件为 WHERE 子句——星标、被 @、未读、含提醒词、通配符提及、私聊、私聊未读、活跃推送等各一个（`messages.py:577-651`）。未读索引是 `condition=Q(flags__andz=read.mask)`，即「未读位为 0」的行才入索引，未读集合远小于全量，这是局部索引省空间的典型用法。
- `id` 用独立 BigAutoField 而非复用消息 id：同一消息在每个用户处各有一行，行 id 与消息 id 语义不同；换 bigint 也是在这张最大的表上先行（见性能节第 16 条）。

### 4. Stream —— 频道（含权限组外键）

改写后的列清单：`name` varchar(60) 带索引；`realm` FK；`date_created`；`creator` FK 可空 SET_NULL；`deactivated` bool；`description` + `rendered_description`；`subscriber_count` 无符号整数；`recipient` OneToOne → Recipient；`folder` FK 可空；隐私三件套 `invite_only` / `history_public_to_subscribers` / `is_web_public`（组合出 Web 公开/公开/私有共享历史/私有保护历史四种预设，`streams.py:56-86`）；11 个 `can_*_group` FK → UserGroup；`message_retention_days` int 可空；`first_message_id` 可空索引；`is_recently_active` bool；`topics_policy` smallint（空话题允许策略，可继承 realm）。

- 权限全部表达为「组外键」而非布尔/枚举：谁能发言、谁能管理、谁能移出成员……每个动作一个 `can_*_group`；`on_delete=RESTRICT` 而非 PROTECT 的注释解释是：删 realm 时要允许连带删组，RESTRICT 只挡单独删被引用组（`streams.py:125-158`）。
- `subscriber_count` 是反范式计数，注释留了个巧妙的自检：它本不该为负，若变负会触发 IntegrityError，等于免费的正确性报警（`streams.py:45-48`）。
- `message_retention_days` 一个列编码三种语义：NULL=继承 realm 策略、-1=无条件禁用、正数=按天数归档（`streams.py:111-119`）——「继承/禁用/数值」三态合一列，用哨兵值区分。
- `first_message_id` 冗余给客户端用：注释写明用于判断是否需要展示「显示全部话题」，避免客户端靠猜测缓存判断（`streams.py:160-163`）。
- 索引与约束：`Index(Upper("name"))` 函数索引支持大小写不敏感查找（`streams.py:247-250`）；模型 `post_save`/`post_delete` 信号挂 `flush_stream` 主动清缓存（`streams.py:302-303`）。

### 5. Subscription —— 订阅（同时是频道订阅和群聊成员）

改写后的列清单：`user_profile` FK；`recipient` FK；`active` bool；`is_user_active` bool（冗余）；`is_muted`；`color` varchar(10)；`pin_to_top`；`web_left_sidebar_topics_order` smallint（0=继承用户设置）；五个可空布尔 `desktop_notifications` / `audible_notifications` / `push_notifications` / `email_notifications` / `wildcard_mentions_notify`。

- 用户退订不删行只置 `active=False`，注释写明目的是保留颜色、通知偏好等自定义，重新加入时还原（`streams.py:380-385`）——「退订是软删除」。
- `is_user_active` 冗余了用户是否激活，因为批量订阅查询里它几乎总是过滤条件；故意不设默认值，强制调用方显式思考（`streams.py:386-392`）。
- 通知偏好的三态设计：列默认 NULL=继承用户级默认，True/False=频道级覆盖；用户级默认存在 `UserProfile` 继承自 `UserBaseSettings` 的通知字段区（`users.py:219-246`）。频道新建时的默认值又由 `Stream.default_push_notifications` 控制（`streams.py:121-123`）——三层默认值链。
- 这张表对群聊 Recipient 也建行（成员关系），此时除 user_profile/recipient 外的列都无意义（`streams.py:365-375`）——一张表两种语义靠 Recipient.type 区分。
- 索引与约束：`unique (user_profile, recipient)`；条件索引 `(recipient, user_profile) WHERE active AND is_user_active`——发消息时查「活跃订阅者」走的就是它（`streams.py:423-431`）。

### 6. UserTopic —— 用户 × 话题的可见性策略

改写后的列清单：`user_profile` FK；`stream` FK；`recipient` FK（冗余）；`topic_name` varchar(60)；`last_updated`（默认值故意设成明显错误的 2020-01-01，用于识别回填数据，`user_topics.py:19-22`）；`visibility_policy` smallint（1=静音、2=静音频道中解除静音、3=关注）。

- 「无策略」不存行：注释写明行不存在即 INHERIT，代码里用 0 表达（`user_topics.py:37-41`）——低频状态用缺席表达默认值，省行也省写。
- 同时冗余 stream 和 recipient 两个引用：stream 侧索引服务频道话题列表类查询，recipient 侧索引服务发消息路径（按 recipient 匹配且话题名大小写不敏感，走 `(user, policy, recipient, Upper(topic))` 索引，`user_topics.py:57-83`）。
- 索引与约束：`unique (user_profile, stream, Lower(topic_name))` 函数唯一约束保证大小写不敏感的一行策略；另有 3 个组合索引分别服务发送路径和 API 拉取（`user_topics.py:47-83`）。
- 这张表是「话题级未读/通知」能做轻的根因：话题本身不建表，但话题的用户状态有表，且两个粒度（消息列 + 状态表）各自落在读路径最短的地方。

### 7. Reaction —— 表情回应

改写后的列清单：`user_profile` FK；`message` FK；`emoji_name` text（用户当时选中的显示名）；`reaction_type` varchar(30)（unicode_emoji / realm_emoji / zulip_extra_emoji）；`emoji_code` text（稳定标识 emoji 字形的编码）。

- 关键取舍是 `emoji_name` 与 `emoji_code` 分离：别名会随 emoji 数据库版本和自定义 emoji 停用而漂移，`(realm, reaction_type, emoji_code)` 才能唯一定位一个字形；unicode 的 code 是码点序列的十六进制编码、自定义 emoji 是其 RealmEmoji 行 id 的字符串（`messages.py:374-394`）[4]。组织自定义 emoji 本体存在 `RealmEmoji` 表（`zerver/models/realm_emoji.py:27`），回应表只存稳定 code 引用它。
- 索引与约束：`unique (user_profile, message, reaction_type, emoji_code)`（`messages.py:400-403`）——同一人对同一消息的同一字形只能回应一次；emoji_name 不在唯一键里，同一人可以用不同别名回应同一字形。
- 读取走批量 `get_raw_db_rows` 按 message_id IN 拉取并按 id 排序，注释写明顺序对齐是为了客户端免排序（`messages.py:413-425`）。
- `ArchivedReaction` 同构镜像到 ArchivedMessage（`messages.py:428-429`），回应随消息归档一起走两阶段删除。

### 8. Attachment —— 附件与权限缓存

改写后的列清单：`file_name`（带索引）；`path_id` text 唯一（与存储后端无关的相对路径，如 `a/b/abc/temp_file.py`）；`owner` FK；`realm` FK；`create_time`（带索引）；`size` int；`content_type` 可空；`is_realm_public` / `is_web_public` 可空布尔；多对多 `messages` → Message 与 `scheduled_messages`；配套 `ImageAttachment` 存原始宽高、帧数与缩略图元数据 JSON（`messages.py:715-725`）。

- `path_id` 是存储抽象：数据库只存相对路径，物理后端（本地盘/S3）可换（`messages.py:731-734`）。
- 两个可空权限缓存列：附件能否被全组织/全网访问取决于引用它的消息所在频道，每次服务文件都反查消息和频道太贵，就把结果缓存在附件行上；权限变化导致失效时置回 NULL 触发重算（`messages.py:747-763`）。
- 引用关系双向可用：附件→消息（M2M），消息删除时附件保留为「未认领」，`is_claimed()` 靠 M2M 存在性判断（`messages.py:810-811`）。
- 归档孪生表 `ArchivedAttachment` 与 `ArchivedMessage` 多对多；附件孤儿清理独立成第二步定时任务，先归档、确认无引用后再删物理文件（`messages.py:773-787`）。
- 索引与约束：`Index("realm", "create_time")`；`path_id` 唯一。

### 9. UserProfile —— 人与机器人的统一身份

用途：组织内每个「能登录、能发言、能持有 API key」的主体（人和 bot）一行；同时是 100+ 个个人设置的载体。结构：`id`、`date_joined`、`timezone`、avatar 系列、各种布尔设置列合并带过；核心身份列与状态列单独展开。

UserProfile 最值得学的几列：

- 双 email 列：`delivery_email` 是真实邮箱（认证与通知），`email` 是 API 使用的展示地址——组织把邮箱可见性调成管理员可见时，后者被替换成形如 `user1234@example.com` 的合成地址（`users.py:518-535`）。
- 三种稳定标识：自增 id、`uuid`（数据导入导出后也不变的唯一键，为推送 bouncer 设计）、`api_key` 32 字符唯一（`users.py:557, 563`）。
- bot 与人同表：`is_bot` / `bot_type`（generic/incoming webhook/outgoing webhook/embedded 四类）/ `bot_owner` 自引用 FK（`users.py:477-503, 580-582`），机器人不建独立身份体系。
- 角色是留了插入空间的整数：100/200/300/400/600，注释写明「新角色插在相邻值之间」，因为角色值已经进了审计日志（`users.py:584-594`）。
- 软停用与镜像假人：`long_term_idle` + `last_active_message_id` 支撑发送优化；`is_mirror_dummy` 是承载导入消息的假用户（`users.py:633-648`）。
- 机器可读的权限旗标：`can_forge_sender` / `can_create_users` / `can_change_user_emails` 显式列且带索引，导入时必须重置（`users.py:650-656`）。
- 约束与索引：`(realm, Upper(email))` 与 `(realm, Upper(delivery_email))` 两个函数唯一约束 + `Upper(email)` 函数索引（`users.py:740-755`）；`rate_limits` 存「范围:上限」逗号串（`users.py:665-666`）；`third_party_api_state` JSON 存视频会议等第三方集成 token（`users.py:711-717`）。
- 主要查询与索引：按 API key 认证走 `api_key` 唯一列并有 memcached 缓存；按 (realm, email) 解析提及/登录走函数唯一约束；组织内系统组 id→name 的判断经 7 天缓存（`groups.py:186-191`）。

### 10. Realm —— 组织本体与组织级设置宽表

用途：一个组织一行，承载组织级全部配置（隐私、公告频道、保留策略、计费套餐、权限组的 realm 侧默认）。
- 结构：`id`、`name`/`description`/`rendered_description`、`date_created`、通知与预览类的十几个 bool/int 列合并带过。
- `string_id` 子域名唯一（`realms.py:194`）；`uuid` + `uuid_owner_secret` 服务推送 bouncer 的组织级认证，secret 带可扫描前缀 `zuliprealm_`（`realms.py:72-77, 198-199`）。
- 生命周期三列：`deactivated` + `deactivated_redirect`（组织搬家跳转）+ `scheduled_deletion_date`（`realms.py:208-213`）。
- `message_retention_days` 在 Realm 上默认 -1（不归档），而 Stream 同名列用 NULL 表继承——同名列跨表语义不同（`realms.py:514-518` 对照 `streams.py:111-119`）。
- `message_visibility_limit` + `first_visible_message_id`：组织级「最近 N 条之外不可见但可恢复」的两个游标（`realms.py:520-525`），未读查询的 `id >= first_visible_message_id` 上界就来自这里。
- 二十余个 `can_*_group` FK 全部 RESTRICT（`realms.py:311-427`）；每个组设置的合法默认值是元数据字典 `REALM_PERMISSION_GROUP_SETTINGS`（`realms.py:808-829`），管理界面表单由它生成。
- `property_types` 声明每个可配置列的类型（`realms.py:765-806`），API 批量更新与校验靠它反射——大宽表的「类型目录」。
- `plan_type`/`custom_upload_quota_gb` 是多租户云的套餐/配额列，自部署恒为 SELF_HOSTED（`realms.py:629-652`）。
- 主要查询与索引：按 `string_id` 取组织（唯一索引）；权限判断转为组成员查询，不在 Realm 上建索引。

### 11. RealmDomain —— 组织邮箱域白名单

用途：`emails_restricted_to_domains` 开启时，限定哪些邮箱域可注册。
- 结构：`realm` FK、`domain` varchar(80)、`allow_subdomains`，常规列合并。
- 约束：`(realm, domain)` 唯一；`domain` 靠约定存小写，没有数据库级函数约束（`realms.py:1422-1432`）——判断：照搬时应改成 `Lower(domain)` 唯一约束补上这道保险。
- 主要查询：注册/改邮箱时校验域名合法性，走 realm FK 索引。

### 12. ExternalAuthID —— 外部 SSO 身份映射

用途：把「外部认证方法的用户标识」映射到组织内账号。
- 结构：`user` FK、`realm` FK、`date_created`、`external_auth_method_name`/`external_auth_id` 两个 text，常规列合并。
- 双唯一约束：`(realm, method, external_id)` 防一个外部身份绑多账号；`(user, method)` 限一人一方法一个身份（`users.py:1305-1322`）——两条约束合起来把 SSO 绑定收敛为 1:1。
- 认证步拿到的临时身份先存在 `PreregistrationUser.external_auth_*`（`prereg_users.py:127-131`），建号后落这张表。
- 主要查询：登录时按 (realm, method, external_id) 反查用户，走第一个唯一约束。

### 13. PreregistrationUser —— 邀请 / SSO 注册 / 建组织的半完成身份

用途：确认链接背后的「预注册用户」行；确认完成后回写 `created_user`。
- 结构：`email`、`full_name`、`invited_as`、`status`、时间列合并带过；预置的 `streams`/`groups` 是 M2M（`prereg_users.py:80-81`）。
- 一张表三种用途：邀请（`referred_by` 必填）、SSO 注册（存认证步数据）、建组织（`realm` 为 NULL，`prereg_users.py:60-98`）。
- 有效邀请是查询判定而非状态列：排除 used/revoked 并校验 Confirmation 过期时间（`prereg_users.py:139-161`）。
- 预置角色 `invited_as` 与 UserProfile 的 role 值同刻度（100/200/300/400/600，`prereg_users.py:102-109` 对照 `users.py:589-594`）。
- 索引：`Upper(email)` 函数索引（`prereg_users.py:133-136`）。
- 主要查询：邀请管理页列有效邀请（上述过滤器）；注册确认页按 Confirmation 反查本行。

### 14. UserGroup / NamedUserGroup —— 权限组（多表继承两张物理表）

用途：`UserGroup` 是权限外键的目标句柄（无名字），`NamedUserGroup` 是有名字的组（含 8 个系统角色组）。
- 结构：UserGroup 只有 `realm` 与两张成员 M2M（`groups.py:33-44`）；NamedUserGroup 加 `name`/`description`/`creator`/`is_system_group` 与 6 个组管理权限 FK（`groups.py:47-87`）。
- Django 多表继承：`zerver_usergroup` + `zerver_namedusergroup` 两张表，子表 `usergroup_ptr` 是父链接（`groups.py:53-64`）——判断：这种「句柄表 + 具名表」分层让任意权限设置永远指向稳定类型，具名只是展示层。
- 列名 `realm_for_sharding` 与父表 `realm` 指向同一表：冗余存储，命名提醒它服务于分片判断（`groups.py:86`）。
- 8 个系统角色组与 5 个角色的映射在 `SYSTEM_USER_GROUP_ROLE_MAP`（`groups.py:92-113`），组成员随用户 role 由代码同步；`INVALID_NAME_PREFIXES` 保留字防撞名（`groups.py:49`）。
- 成员表：`UserGroupMembership` `(user_group, user_profile)` 唯一；`GroupGroupMembership` `(supergroup, subgroup)` 唯一且 subgroup 限 NamedUserGroup（`groups.py:166-183`）。
- 主要查询：权限判断 = 组成员展开（嵌套组递归）；系统组 id→name 走 7 天缓存（`groups.py:186-191`）。

### 15. UserPresence / PresenceSequence —— 在线状态与增量游标

用途：记录每用户最后在线时间；PresenceSequence 是每 realm 的游标发生器。
- 结构：UserPresence 是 user OneToOne + 两个时间列 + `last_update_id`，常规列合并；PresenceSequence 只有 realm OneToOne + `last_update_id`（`presence.py:87-100`）。
- `realm` 冗余在 UserPresence 上：按组织拉全量 presence 不用 join（`presence.py:28-30`）。
- `last_update_id` 每 realm 单调递增：注释写明由 PresenceSequence 生成、更新行时锁该 realm 的序列行保证连续（`presence.py:32-41, 89-96`）——一行小表兼任序列与锁，避免计数器热点。
- 索引：三个 realm 前缀复合索引（realm+last_active_time / last_connected_time / last_update_id，`presence.py:61-75`）。
- 主要查询：客户端带 `last_update_id` 增量拉「此游标之后变化的人」；`filter_presence_idle_user_ids` 判收件人是否离线（`message_send.py:1038` 起）。

### 16. RealmAuditLog —— 组织管理动作事件日志

用途：组织内一切管理动作（用户升降角色、频道变更、组织停用等）的事件留痕，计费同步也依赖它。
- 结构：`id`、`event_time`、`event_type`、`realm`/`user_profile` 等归属 FK 合并带过（抽象基类 `realm_audit_logs.py:162-216`）。
- `extra_data` JSON 约定键名：OLD_VALUE="1"、NEW_VALUE="2"、ROLE_COUNT 系列（`realm_audit_logs.py:171-180`）——一张表容纳全部事件类型，事件清单即枚举 `AuditLogEventType`（`:16` 起）。
- `backfilled` 标记 event_time 是估计值，供后续迁移区分真实时间（`:166-167`）。
- 索引：`event_time` 带索引（`:164`）。
- 主要查询：计费同步按 `SYNCED_BILLING_EVENTS` 事件子集拉取（`:191-201`）；审计回溯按归属 + 时间。
- 照搬注意：角色枚举值写进审计后不可复用编号（`users.py:584-594` 注释），新值要留空隙。

### 17. analytics.RealmCount / UserCount / StreamCount —— 预聚合统计行

用途：把「消息量/活跃度」按 (realm/user/stream × 天/小时) 预聚合成行，面板与计费不实时算大表。
- 结构：四个子表继承 abstract `BaseCount` 的 `property`/`subgroup`/`end_time`/`value` 四列（`analytics/models.py:34-44`），各子表按粒度挂 realm/user/stream 外键（类定义 `:68, 97, 129`，外键细节未逐列核对）。
- `FillState` 记录每个统计指标的算到哪天（`property` 唯一 + `end_time` + DONE/STARTED 状态，`:11-18`），崩溃后断点重算。
- InstallationCount 用两条条件唯一约束处理「subgroup 为 NULL 也是合法键」（`:47-60`）。
- 主要查询：按 property + 时间范围扫描计数行；重算时以 FillState 为断点。
- 照搬注意：一张宽用途行表 + property 字符串省掉了「每指标一张表」，代价是统计口径都在代码里，schema 不能自解释。

## 性能与数据库优化

1. **位域 + 局部索引代替布尔列族**：UserMessage 用一个整型 flags 承载 13 个状态位，配 10 个以位运算为条件的 PostgreSQL partial index，让「某用户的星标/未读/被 @」查询极快且索引极小（`zerver/models/messages.py:522-535, 577-651`）。省空间的机制：局部索引只收满足条件的行，「已读」索引排除掉绝大多数行，「未读」索引只收未读位为 0 的少数行，两者都不用为全表建。
2. **删除被复合唯一键前缀覆盖的单列索引**：`user_profile` 显式 `db_index=False`，注释写明避免计划器选中无序索引后对用户全部行做额外排序（`messages.py:459-466`）。
3. **Message 上每个复合索引都有书面用例**，且尾部追加 `id` 列让扫描天然按序、便于分批；话题索引用 `Upper(subject)` + `id DESC` + `WHERE is_channel_message=True` 三件套收窄索引体积（`messages.py:191-256`）。
4. **全文检索**：`search_tsvector` GIN 索引 `fastupdate=False`（`messages.py:180, 189-190`），关闭 GIN 的 fastupdate pending list 以回避写入抖动。
5. **用不可打印字符修复查询计划器统计偏差**：私聊话题列存 `\x07` 而非空串，避免「空话题占比过高导致放弃 topic 索引走顺序扫描」（`messages.py:61-74`）。
6. **未读查询的三重控制**：只取 `id >= first_visible_message_id`；外层 `SET enable_bitmapscan TO off`（注释解释：partial index 没有独立统计信息，并行 bitmap 扫描会带来不必要的排序与 LIMIT 下推失败）；内层 CTE 里 `LIMIT 50000`（`MAX_UNREAD_MESSAGES`，`zerver/lib/message.py:210, 930-952`）[3]。CTE 的另一个目的写在注释里：让外层 join Recipient 时不能借 join 语义悄悄砍掉 LIMIT 的行数，保住 Nested Loop。
7. **扇出写放大的根本解法——软停用（soft deactivation）**：长期不活跃用户置 `long_term_idle` 并记 `last_active_message_id`（`zerver/models/users.py:633-639`）；发送时对零 flags 的频道消息直接跳过建 UserMessage 行（保留被 @、有推送通知等非零 flags 场景），用户回访时再补齐历史（`zerver/actions/message_send.py:1017-1026`）；官方文档量化收益：不优化时发送延迟约 1 秒/2000 订阅者，优化后延迟只随「真正活跃的用户数」扩展（`docs/subsystems/sending-messages.md:260-300`）[2]。
8. **绕过 ORM 的批量插入**：`UserMessageLite` + psycopg2 `execute_values` 直插，注释给出实测 1000 用户 0.436s → 0.027s（约 15 倍）；插入前按 message_id 排序以固定 PostgreSQL 外键 FOR KEY SHARE 行锁的加锁顺序防死锁（`zerver/lib/user_message.py:52-83`）；更大批量用 `INSERT ... SELECT ... CROSS JOIN UNNEST` 一次写入用户 × 消息矩阵（`user_message.py:86-108`）。
9. **幂等写入**：所有 UserMessage 批量插入都带 `ON CONFLICT DO NOTHING`，配合 `unique (user_profile, message)`，重放/并发安全（`user_message.py:73-83`）；群聊组创建用 `bulk_create(ignore_conflicts=True)` + 事务内回查 + 按哈希排序插入防死锁（`zerver/models/recipients.py:203-246`）。
10. **有序行锁防死锁**：批量改消息 flags 前先 `SELECT FOR UPDATE OF self ORDER BY message_id`，注释解释并发重复请求（如客户端同时提交两个相同的「全部已读」）下按一致顺序加锁（`messages.py:658-677`）。
11. **查询代码明示索引依赖**：`get_context_for_message` 直接注明「Uses index: zerver_message_realm_recipient_upper_subject」（`messages.py:302-311`）；订阅侧条件索引服务「活跃订阅者」查询（`streams.py:423-431`）；UserTopic 三个索引的注释逐一写明服务哪条路径（`user_topics.py:57-83`）。
12. **memcached 缓存层与信号失效**：`display_recipient`（收件人展示名）缓存 7 天（`zerver/lib/display_recipient.py:41`）、消息 dict 渲染缓存 24 小时（`zerver/lib/message_cache.py:97`）、realm 系统组缓存 7 天（`groups.py:186-191`）；失效不靠 TTL 赌运气，而是模型 `post_save`/`post_delete` 信号挂钩 `flush_stream`/`flush_message`/`flush_user_profile` 主动清键（`streams.py:302-303`、`messages.py:314`）。
13. **事件推送不进数据库**：Django 发事件进 RabbitMQ（`zerver/lib/queue.py:143` 起），Tornado 进程维护每用户内存队列，重启时以 orjson 序列化到本地文件恢复（`zerver/tornado/event_queue.py:674-690, 702-730`），并周期 GC 死队列（`event_queue.py:790`）——高扇出实时事件完全不落表。
14. **在线状态的增量游标**：每个 realm 一行 `PresenceSequence` 作序号发生器并兼任行锁，`UserPresence.last_update_id` 单调递增，客户端只拉「上次看到之后」的变化（`zerver/models/presence.py:32-41, 87-100`）；presence 表冗余 realm 列避免按组织拉全量时 join（`presence.py:28-30`）。
15. **保留策略 = 影子表两阶段归档**：归档把 Message/UserMessage/Reaction/Attachment 成套搬进 `Archived*` 表并记 `ArchiveTransaction`，`restored` 字段支持整体还原，事务行本身定期清理且可保护（`messages.py:129-164, 701-712`）；删除走「归档表暂存 → 确认 → 清理」，而不是一次性 DELETE 大事务。
16. **大表类型升级的在线做法**：UserMessage 主键 int4 → int8 用「新列 + 分批回填（BATCH_SIZE=10000）+ 切换」的迁移，不锁全表（`zerver/migrations/0239_usermessage_copy_id_to_bigint_id.py:10-16`）；动机是扇出表行数是消息数的几十倍，int4 的 21 亿上限会被行 id 先耗尽（现役模型已是 `BigAutoField`，`messages.py:457`）。
17. **大小写不敏感唯一性用函数索引实现**：Django `unique_together` 区分大小写，`email` 唯一改由 `Upper(email)` 的唯一约束与函数索引承担（迁移 0295，见注释 `zerver/models/users.py:530-533`；约束定义 `users.py:740-755`；Stream 名函数索引 `streams.py:247-250`）。判断：选择函数索引而非 citext 扩展，避免为大小写语义引入数据库扩展依赖。
18. **统计不实时算**：analytics app 按 (realm/user/stream × 时段) 维度预聚合成 `RealmCount`/`UserCount`/`StreamCount` 行，`FillState` 记录每段数据的计算状态支持失败重算（`analytics/models.py:11-129`）；`estimate_recent_messages` 这类实时估算只做粗粒度查询（`zerver/lib/message.py:1392`）。
19. **位域解码也要省**：`flags_list_for_flags` 的注释写明「朴素实现会拖慢发消息速度」，按位掩码循环一次解码，不建中间对象（`messages.py:559-571`）。
20. **默认值放哪一层是有意为之的**：`db_default`（数据库层默认）只在个别迁移需要的列上使用，注释写明「Django 5.0 新特性，不全库推广以控制迁移成本」，其余默认值留在应用层（`messages.py:55-58`、`streams.py:123`）。判断：默认值放应用层还是 DDL 里，Zulip 的答案是按迁移成本分层，而不是一刀切。

## 可迁移的建模模式

| 模式 | 本项目怎么做 | 证据 | 照搬时注意 |
| --- | --- | --- | --- |
| 多租户隔离 | 大表上冗余 `realm_id`，让租户内查询与未来分片都不 join 租户表 | `Message.realm` 注释明说是为索引与分片（`zerver/models/messages.py:33-38`）；`UserPresence.realm` 同理（`zerver/models/presence.py:28-30`） | 冗余列必须写维护纪律（跨租户机器人消息是例外），否则会漂移 |
| 权限与 ACL | 「对对象能做某动作」建模为指向用户组的标量外键，系统角色本身也是组 | Stream 11 个 `can_*_group` FK + RESTRICT（`streams.py:125-158`）；8 个系统角色组按 realm 初始化（`groups.py:11-30, 92-113`） | 每组织/频道要种默认组行，且系统组成员随角色同步——schema 之外的代码成本是大头 |
| 计数器与反范式 | 读多写少的聚合值落行内计数/布尔快照，并用数据库约束当正确性报警 | `subscriber_count` 负值触发 IntegrityError（`streams.py:45-48`）；`Subscription.is_user_active`（`streams.py:386-392`）；附件权限缓存列（`messages.py:747-763`） | 计数更新路径要唯一，可空缓存列要定义失效语义（NULL=重算） |
| 审计与历史版本 | 管理动作进统一事件日志表，差异塞 JSON；消息编辑史内联消息行 | `RealmAuditLog.extra_data` 约定 OLD_VALUE/NEW_VALUE 键（`realm_audit_logs.py:171-181`）；`Message.edit_history` JSON（`messages.py:105-107`） | 被审计引用的枚举值不可复用编号，新值留空隙 |
| 软删除 | 退订/停用不删行保个性化状态；真删除是停用的不可逆子集 | `Subscription.active=False`（`streams.py:380-385`）；`UserProfile.is_active`/`is_deleted`（`users.py:573-578`） | 「行不存在=无策略」与「行存在但 inactive」是两种语义，查询端要区分 |
| 幂等与去重、悲观锁 | 高并发扇出写全部 ON CONFLICT 兜底；批量更新前按固定顺序加行锁 | `ON CONFLICT DO NOTHING` + 唯一键（`user_message.py:73-83`）；flags 批量更新按 message_id 排序 FOR UPDATE（`messages.py:658-677`） | 加锁顺序要全局一致（含外键 FOR KEY SHARE 的隐式锁），插入前排序 |
| 缓存与一致性 | 读路径按对象挂缓存装饰器，写路径用模型信号精确失效 | `display_recipient` 7 天（`display_recipient.py:41`）；`post_save.connect(flush_stream)`（`streams.py:302-303`） | 信号失效只在同一 Django 进程模型写入时触发，绕过 ORM 的写不会失效缓存 |

判断：另有三类可借鉴但不单列的落点——层级树（`GroupGroupMembership` 组嵌套，`groups.py:174-183`）、自定义字段 EAV（`CustomProfileField/Value` 两表 + 渲染列，`custom_profile_fields.py:62-210`）、任务与队列（`ScheduledEmail`/`ScheduledMessage` 表 + RabbitMQ + Tornado 内存队列，`scheduled_jobs.py:31,152`）——在本卡片「性能」「地图」节有证据，可作为跨项目对照时的补充标签。

## 来源

- [1] [oss] zulip/zulip @ a33a3a5（GitHub tarball 只读快照，Apache-2.0，依据快照 `LICENSE` 202 行标准 Apache 2.0 全文）。正文所有 `路径:行号` 均相对快照根目录，仅对该 commit 有效。
- [2] [doc] 快照内官方子系统文档 `docs/subsystems/sending-messages.md`（UserMessage 扇出模型与软停用的动机、量化延迟 `:260-300`）。
- [3] [doc] 快照内官方子系统文档 `docs/subsystems/unread_messages.md`（未读状态同步设计；本卡片未读查询部分与其对应）。
- [4] [oss] `zerver/models/messages.py:350-355` 引用的 zulip.readthedocs.io emoji 子系统文档链接，未在线核对原文，仅作线索。

## 未核实

- commit `a33a3a5` 与「约 2.6 万 star」均为任务给定，快照内无 `.git` 与 star 信息，无法本地复核。
- 表数量口径：72 张 = `zerver` 66（逐类清点）+ `analytics` 5 + `confirmation` 1（类清单核对）；`zilencer`（16 个模型类，`zilencer/models.py`）与 `corporate` 是 Zulip Cloud 商业化/计费 app，自部署不激活，未逐张清点、不计入。
- analytics `RealmCount`/`UserCount`/`StreamCount` 的外键细节只确认类位置，未逐列核对（`analytics/models.py:68, 97, 129`）。
- `confirmation.Confirmation` 只核对类位置与 type/status 字段（`confirmation/models.py:222-256`），未逐列核对。
- 生产环境 memcached / RabbitMQ / PostgreSQL 的具体版本与部署参数未读配置全量，只确认了 PostgreSQL 为默认引擎（`zproject/computed_settings.py:357-358`）。
- `SET enable_bitmapscan TO off` 的实际执行计划收益未做实测，结论来自代码注释（`zerver/lib/message.py:936-946`）。
- `zerver/migrations/` 797 个文件中仅抽查 0001 与 0239，未验证全部索引变更与模型定义逐一对应。
- `UserActivity` / `UserActivityInterval` 字段细节读自 `zerver/models/user_activity.py:10-46`；软激活（补齐 UserMessage 行）的代码路径未读，只有文档与字段线索。
