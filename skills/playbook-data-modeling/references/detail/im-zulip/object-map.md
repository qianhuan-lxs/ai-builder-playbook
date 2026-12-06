# Zulip 领域对象全景

> 基线：zulip/zulip @ a33a3a5（快照经 GitHub tarball 获取，Apache-2.0）。`路径:行号` 相对快照根目录，只对该 commit 有效。

## 口径

- **数了什么**：部署开源版即会建的项目自有业务表。三个 app：`zerver` 66 张 + `analytics` 5 张 + `confirmation` 1 张 = **72 张**。
- **没数什么**：Django 框架表（`django_session`、`django_content_type`、`django_migrations`、auth 权限中间表等）与数据库内部表；`zilencer` / `corporate` 两个 app 是 Zulip Cloud 商业化与计费后端（自部署不开激活），未逐张清点，不计入（见卡片「未核实」）。
- **同构影子表的规则**：Zulip 没有按月份或按租户的物理分表；它的「分组表」是归档机制——凡会被保留策略删除的域，都按同一 abstract 基类派生出「现役表 + `Archived*` 影子表」两代同构表，共 5 张影子表 + 1 张归档事务表（`zerver/models/messages.py:129-166`）。对照时按「一套列定义、两张物理表」理解。
- **多表继承**：`NamedUserGroup(UserGroup)` 是 Django 多表继承，物理上是 `zerver_usergroup` + `zerver_namedusergroup` 两张表（`zerver/models/groups.py:33-64`）。
- **schema 定义位置**：`zerver/models/` 包（33 个文件）、`analytics/models.py`、`confirmation/models.py`；增量迁移在 `zerver/migrations/`（797 个文件）。
- 表名均为 Django 默认命名（`zerver_<模型名小写>`），个别例外如 `DirectMessageGroup` 仍叫 `zerver_huddle`（`zerver/models/recipients.py:127-131`）。

## 租户与组织（5 张）

组织（realm）是 Zulip 的租户单元：一个组织一个 Realm 行，子域名唯一；组织级策略、公告频道、计费套餐、保留策略都挂在 Realm 的列上，组织邮箱域白名单和可用登录方式拆成子表。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/realms.md](schema/realms.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `zerver_realm` | 组织本体与全部组织级设置 | `string_id` 唯一（子域名）；`uuid`/`uuid_owner_secret` 服务推送 bouncer 认证 | 一张 150+ 列的大宽表装所有组织设置，配套 `property_types` 声明字段类型便于批量更新（`realms.py:765-806`） | 是 |
| `zerver_realmdomain` | 组织允许的邮箱域白名单 | `(realm, domain)` 唯一；`domain` 应存小写（`realms.py:1422-1432`） | 域名大小写靠约定「should always be stored lowercase」，没有数据库级函数约束 | 是 |
| `zerver_realmauthenticationmethod` | 组织启用的登录后端 | `(realm, name)` 唯一（`realms.py:57-69`） | 启用哪些 SSO 用行表而非 JSON，方便审计与精确失效缓存 | 常规 |
| `zerver_realmexport` | 数据导出任务台账 | `type`/`status` 整数枚举；五个时间列记录请求/开始/成功/失败/删除（`realms.py:1480-1513`） | 状态用并列时间列而非事件表，导出是低频操作 | 是 |
| `zerver_realmuserdefault` | 组织新用户默认设置 | 与 `UserProfile` 共享 abstract `UserBaseSettings` 全部列；`realm` OneToOne（`users.py:463-468`） | 用多表继承外的另一条路（共享 abstract 基类）保证「用户设置」和「组织默认」永远同结构 | 常规 |

## 用户与身份（13 张）

Zulip 把人和机器人放进同一张 `UserProfile`；身份相关的周边（外部 SSO 映射、邀请预注册、改邮箱/复活组织等确认流程、屏蔽用户、设备与推送 token、客户端注册）各一张小表，靠状态列驱动确认类状态机。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/users-identity.md](schema/users-identity.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `zerver_userprofile` | 人与机器人的统一身份 + 100+ 设置列 | `(realm, Upper(email))` 与 `(realm, Upper(delivery_email))` 函数唯一；`api_key` 唯一；`bot_owner` 自引用 | 双 email 列实现「邮箱可见性」隐私策略；bot 与人同表省掉整套重复身份设施 | 是 |
| `zerver_externalauthid` | 外部 SSO 身份映射 | `(realm, method, external_id)` 与 `(user, method)` 双唯一（`users.py:1294-1322`） | 一人一方法最多一个外部身份，防止同账号多 SSO 歧义 | 是 |
| `zerver_preregistrationrealm` | 「新组织」表单的暂存数据 | 关联 `confirmation.Confirmation`；完成注册后回写 `created_realm`/`created_user`（`prereg_users.py:14-57`） | 预注册数据允许与最终组织不一致（子域名可能被抢），设计上承认这种漂移 | 常规 |
| `zerver_preregistrationuser` | 邀请/SSO/建组织共用的预注册行 | 预置 `streams`/`groups` M2M；`invited_as` 角色值；回写 `created_user`（`prereg_users.py:60-136`） | 一张表服务三种确认流程，靠 `realm` 是否为 NULL 区分建组织场景 | 是 |
| `zerver_multiuseinvite` | 可多次使用的邀请链接 | `status` 只支持 revoked（不记录 used 次数，`prereg_users.py:164-179`） | 多用途邀请故意不记使用次数，使用痕迹在 PreregistrationUser 侧 | 常规 |
| `zerver_emailchangestatus` | 改邮箱确认流程状态 | `new_email`/`old_email` + `status`（`prereg_users.py:182-192`） | 常规 | 否 |
| `zerver_realmreactivationstatus` | 组织复活确认 | `status` + realm（`prereg_users.py:195-200`） | 常规 | 否 |
| `zerver_realmcreationstatus` | 建组织流程状态 | `status` + `presume_email_valid`（`prereg_users.py:203-212`） | 常规 | 否 |
| `zerver_userstatus` | 用户状态文案 + emoji | 复用消息 emoji 的 abstract 基类（`presence.py:103-114`） | 状态字段复用 Reaction 的 emoji 语义，一套校验两处用 | 否 |
| `zerver_muteduser` | 屏蔽用户（muter→muted） | `(user_profile, muted_user)` 唯一；信号失效缓存（`muted_users.py:11-25`） | 常规 | 否 |
| `zerver_client` | 客户端类型注册表（website、mobile、API…） | `name` 唯一（`clients.py:11-14`） | 每条消息记录发送客户端，用于「集成发的消息不自动标已读」等逻辑（`clients.py:20-48`） | 否 |
| `zerver_device` | 移动端设备（端到端加密推送） | `push_key_id` CHECK 上限；`(user, push_token_id)` 条件索引（`devices.py:12-69`） | 新的 E2EE 推送才落库，老式推送 token 在 PushDeviceToken | 否 |
| `zerver_pushdevicetoken` | 移动推送 token 注册 | 继承 abstract `AbstractPushDeviceToken`（`push_notifications.py:8, 38`） | 常规 | 否 |

## 用户组与权限（4 张）

权限体系的底座：`UserGroup` 是通用组（权限设置指向它），`NamedUserGroup` 是有名字的组（含 8 个系统角色组），人-组与组-组两张成员表支撑扁平与嵌套两种授权。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/user-groups.md](schema/user-groups.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `zerver_usergroup` | 通用权限组（权限 FK 的目标） | `realm` FK；direct_members/direct_subgroups 两个 M2M（`groups.py:33-44`） | 权限设置（`can_*_group`）一律指向这张表，具体组只是它的视图 | 是（与 NamedUserGroup 合并讲） |
| `zerver_namedusergroup` | 具名用户组（含系统组） | `(realm_for_sharding, name)` 唯一；6 个组管理权限 FK 也是 RESTRICT（`groups.py:47-163`） | 系统角色组（role:admins 等）按 realm 自动建行，权限模型从「角色枚举」平滑迁移到「组成员查询」 | 是 |
| `zerver_usergroupmembership` | 人-组成员 | `(user_group, user_profile)` 唯一（`groups.py:166-171`） | 常规 | 否 |
| `zerver_groupgroupmembership` | 组-组嵌套 | `(supergroup, subgroup)` 唯一（`groups.py:174-183`） | 嵌套组只连 NamedUserGroup，防止环+匿名组嵌套失控 | 否 |

## 频道与订阅（6 张）

频道（stream）是消息的第一级容器；订阅表同时承担「频道订阅」和「群聊成员」两种语义；默认频道、频道目录、邮件转发地址是围绕频道的配置小表。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/streams-subscriptions.md](schema/streams-subscriptions.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `zerver_stream` | 频道元数据与权限 | `recipient` OneToOne；11 个 `can_*_group` RESTRICT FK；`Upper(name)` 函数索引（`streams.py:33-303`） | 权限动作全部组化；`subscriber_count` 负值触发 IntegrityError 当报警 | 是 |
| `zerver_subscription` | 订阅 / 群聊成员（二合一） | `(user_profile, recipient)` 唯一；`(recipient, user_profile) WHERE active AND is_user_active` 条件索引（`streams.py:365-431`） | 退订置 `active=False` 保偏好；通知偏好 NULL=继承用户默认的三态设计 | 是 |
| `zerver_defaultstream` | 组织默认加入的频道 | `(realm, stream)` 唯一（`streams.py:464-469`） | 常规 | 否 |
| `zerver_defaultstreamgroup` | 默认频道打包（按角色发套餐） | `(realm, name)` 唯一；streams M2M（`streams.py:472-481`） | 常规 | 否 |
| `zerver_channelemailaddress` | 邮件转发进频道的地址 | `email_token` 唯一 32 字符；`(channel, creator, sender)` 唯一（`streams.py:496-522`） | 用 token 邮箱地址把外部邮件变成频道消息，地址即凭据 | 否 |
| `zerver_channelfolder` | 频道目录（左侧栏分组） | 未归档时 `(realm, Lower(name))` 条件唯一（`channel_folders.py:24-32`） | 条件唯一约束：归档后允许重名 | 否 |

## 消息与扇出（8 张）

消息主表 + 收件人间接层 + 每用户扇出索引是 Zulip 的核心；附属小部件、定时消息、草稿、欢迎消息模板是外围。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/message-fanout.md](schema/message-fanout.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `zerver_recipient` | 收件人间接层（频道/群聊统一） | `(type, type_id)` 唯一；type ∈ {2 频道, 3 群聊}（`recipients.py:15-49`） | 手写多态外键而不是 GenericForeignKey，保持整数列可 join | 是 |
| `zerver_huddle` | 群聊组（DirectMessageGroup，含 1:1） | `huddle_hash` 唯一 = 成员 id 排序后 SHA1；`Meta.db_table` 仍保留旧表名（`recipients.py:104-140`） | 成员集合哈希化，N 人群聊收敛成一行；并发创建用 `ignore_conflicts` + 排序插入 | 是 |
| `zerver_message` | 消息主表（正文+渲染+编辑史） | `realm` 冗余；9 个带用例注释的复合索引 + GIN tsvector（`messages.py:25-273`） | 私聊话题存 `\x07` 修复计划器统计偏差；话题只是字符串列 | 是 |
| `zerver_usermessage` | 每用户扇出索引（已读/星标/折叠） | `(user_profile, message)` 唯一；flags 整型位域；10 个位条件局部索引（`messages.py:456-651`） | 全库最大表只有 4 整数/行；long_term_idle 用户零 flags 不建行 | 是 |
| `zerver_submessage` | 消息附属小部件（投票/游戏等） | `message` FK；`msg_type`+`content`（`messages.py:317-339`） | 用通用「附属内容」行容纳实验性组件，不为主功能加列 | 否 |
| `zerver_scheduledmessage` | 定时消息 | 结构未逐列核对（`zerver/models/scheduled_jobs.py:152`） | 附件表用 M2M 引用它，保证定时消息也能带附件（`messages.py:797-799`） | 否 |
| `zerver_draft` | 多端同步的草稿 | `recipient` SET_NULL；`topic`/`last_edit_time` 带索引（`drafts.py:12-21`） | 草稿关联 Recipient 而非 Stream，草稿可针对群聊 | 否 |
| `zerver_onboardingusermessage` | 新用户欢迎消息的 flags 模板 | (realm, message) + flags 子集（`messages.py:828-839`） | 给新用户补历史时按模板复制 flags，模板与消息本体分离 | 否 |

## 话题与可见性（1 张）

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/topics.md](schema/topics.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `zerver_usertopic` | 用户对 (频道,话题) 的静音/关注策略 | `(user_profile, stream, Lower(topic_name))` 唯一；冗余 recipient 服务发送路径索引（`user_topics.py:14-83`） | 「无策略=不存行」；话题本身不建实体表，用户侧状态才建表 | 是 |

## 互动与附件（3 张）

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/reactions-and-attachments.md](schema/reactions-and-attachments.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `zerver_reaction` | 表情回应 | `(user, message, reaction_type, emoji_code)` 唯一（`messages.py:400-407`） | emoji_name（显示名）与 emoji_code（字形稳定标识）分离 | 是 |
| `zerver_attachment` | 上传附件 + 权限缓存 | `path_id` 唯一；M2M messages；`(realm, create_time)` 索引（`messages.py:794-808`） | `is_realm_public`/`is_web_public` 可空缓存列，失效置 NULL 重算 | 是 |
| `zerver_imageattachment` | 图片尺寸与缩略图元数据 | `path_id` 唯一；`thumbnail_metadata` JSON（`messages.py:715-725`） | ML/缩略图类派生数据垂直拆表，主附件表保持窄 | 否 |

## 归档与保留（6 张）

归档规则：一次保留策略执行 = 一个 `ArchiveTransaction`；Message/UserMessage/SubMessage/Reaction/Attachment 五个域的同构 `Archived*` 行挂到事务上；事务行本身定期清理且可标记保护，`restored` 字段支持整体还原（`messages.py:129-166`）。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/archival.md](schema/archival.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `zerver_archivetransaction` | 归档事务台账 | `restored`/`protect_from_deletion`/`type` 各带索引（`messages.py:129-146`） | 归档可回滚；事务表自身的清理也有豁免旗标 | 否 |
| `zerver_archivedmessage` | 已删除消息的暂存 | `archive_transaction` FK；其余列与 Message 同构（`messages.py:158-164`） | abstract 基类一套列定义派生两代表 | 否 |
| `zerver_archivedusermessage` | 同上，扇出表影子 | 同构（`messages.py:701-707`） | 同上 | 否 |
| `zerver_archivedsubmessage` | 同上，小部件影子 | 同构（`messages.py:342-343`） | 同上 | 否 |
| `zerver_archivedreaction` | 同上，回应影子 | 同构（`messages.py:428-429`） | 同上 | 否 |
| `zerver_archivedattachment` | 附件影子（无事务 FK） | M2M ArchivedMessage；孤儿清理独立第二步（`messages.py:773-791`） | 附件归档故意不挂事务，孤儿确认后再动物理文件 | 否 |

## 在线状态与活动（4 张）

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/presence-and-activity.md](schema/presence-and-activity.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `zerver_userpresence` | 每用户最后在线时间 | user OneToOne；`realm` 冗余；三个 realm 前缀索引（`presence.py:11-75`） | `last_update_id` 单调递增 = 增量拉取游标 | 是 |
| `zerver_presencesequence` | realm 级序号发生器 | realm OneToOne；更新时行锁保证序号连续（`presence.py:87-100`） | 一行小表兼任序列与锁，避免计数器热点 | 是 |
| `zerver_useractivity` | 用户 × 客户端 × 端点的访问计数 | `(user_profile, client, query)` 唯一（`user_activity.py:10-30`） | 不对用户暴露，专供运维/迁移决策；与 presence 语义严格分开 | 否 |
| `zerver_useractivityinterval` | 15 分钟粒度的活跃区间 | `(user_profile, end)` 索引（`user_activity.py:33-46`） | 常规 | 否 |

## 审计（1 张）

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/audit-log.md](schema/audit-log.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `zerver_realmauditlog` | 组织内管理动作事件日志 | `event_time` 带索引；`extra_data` JSON 约定 OLD_VALUE/NEW_VALUE 键；`event_type` 枚举（`realm_audit_logs.py:162-216`） | 一张表 + JSON extra_data 容纳全部事件类型，事件类型清单即 API | 是 |

## 机器人与服务（3 张）

机器人本体是 `UserProfile`（is_bot/bot_type），这三张表存机器人的外部服务配置与 KV 存储。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/bots.md](schema/bots.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `zerver_service` | outgoing webhook/内嵌机器人的调用配置 | `user_profile` FK 指向 bot 用户；interface 枚举（`bots.py:27-54`） | 机器人外部行为（URL/token）与身份分离 | 否 |
| `zerver_botstoragedata` | bot 的 KV 存储 | `(bot_profile, key)` 唯一（`bots.py:65-71`） | 常规 | 否 |
| `zerver_botconfigdata` | bot 的配置 KV | 同上结构（`bots.py:74-80`） | 存储与配置拆两张同构表，生命周期不同 | 否 |

## 组织自定义内容（9 张）

组织管理员和用户自定义的「内容层」：资料字段（EAV）、自定义 emoji、链接化规则、代码运行环境、提醒词、常用语、保存的视图、引导步骤。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/custom-content.md](schema/custom-content.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `zerver_customprofilefield` | 组织自定义资料字段定义 | `(realm, name)` 唯一；8 种字段类型；`field_data` JSON 扩展（`custom_profile_fields.py:62-165`） | EAV 的「定义表」带每类型校验器注册表 | 否 |
| `zerver_customprofilefieldvalue` | 用户字段值 | `(user_profile, field)` 唯一；`rendered_value` 缓存渲染（`custom_profile_fields.py:199-210`） | EAV 值表带渲染列，读路径免重渲染 | 否 |
| `zerver_realmemoji` | 组织自定义 emoji | `(realm, name)` 唯一；`deactivated` 软删（`realm_emoji.py:27-59`） | 停用不删行，历史回应的 code 仍可解释 | 否 |
| `zerver_realmfilter` | 链接化规则（#123 → issue 链接） | 每 realm 的正则+URL 模板；信号失效缓存（`linkifiers.py:90` 起的模型与 `:5-14` 的信号） | 用 re2 正则控制回溯风险 | 否 |
| `zerver_realmplayground` | 代码块「在 playground 打开」配置 | `(realm, pygments_language, name)` 唯一（`realm_playgrounds.py:46-47`） | URL 模板校验「code 是唯一变量」 | 否 |
| `zerver_alertword` | 用户提醒词 | `(user_profile, word)` 唯一；信号失效 Aho-Corasick 自动机缓存（`alert_words.py:14-39`） | 词表编译成自动机整块缓存，失效按 realm 粒度 | 否 |
| `zerver_savedsnippet` | 常用语 | 标题 60 字 + 内容受 MAX_MESSAGE_LENGTH（`saved_snippets.py:11-18`） | 常规 | 否 |
| `zerver_navigationview` | 侧栏固定视图 | `(user, fragment)` 唯一（`navigation_views.py:7-27`） | 常规 | 否 |
| `zerver_onboardingstep` | 引导步骤完成记录 | `(user, onboarding_step)` 唯一（`onboarding_steps.py:8-14`） | 常规 | 否 |

## 通知计划（3 张）

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/scheduled-notifications.md](schema/scheduled-notifications.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `zerver_scheduledemail` | 摘要/通知邮件定时任务 | 继承 abstract `AbstractScheduledJob`（`scheduled_jobs.py:21-31`） | 定时任务落表而非内存，重启不丢 | 否 |
| `zerver_scheduledmessagenotificationemail` | 「错过的消息」邮件计划 | 独立小表（`scheduled_jobs.py:85`） | 常规 | 否 |
| `zerver_missedmessageemailaddress` | 一次性的回复地址 | 与触发记录绑定（`scheduled_jobs.py:52`） | 邮件回复靠一次性地址鉴权 | 否 |

## 分析预聚合（5 张）

analytics app 的预聚合计数：`FillState` 记录每个指标算到哪天，四个 Count 表按 realm/user/stream 粒度存行。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/analytics-counts.md](schema/analytics-counts.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `analytics_fillstate` | 每个统计指标的计算进度 | `property` 唯一；state ∈ {DONE, STARTED}（`analytics/models.py:11-18`） | 断点重算：崩溃后从 end_time 续跑 | 是（与 count 族合并讲） |
| `analytics_installationcount` | 全安装粒度计数 | `(property, subgroup, end_time)` 与 NULL subgroup 的两条条件唯一约束（`analytics/models.py:47-60`） | 「NULL 也是合法键」用条件唯一约束表达 | 是 |
| `analytics_realmcount` | 组织 × 天/小时粒度计数 | 继承 BaseCount：property/subgroup/end_time/value（`analytics/models.py:34-44, 68`） | 一张宽用途行表 + property 字符串，避免每指标一张表 | 是 |
| `analytics_usercount` | 用户粒度计数 | 同上 + realm/user FK（`analytics/models.py:97`） | 常规 | 是 |
| `analytics_streamcount` | 频道粒度计数 | 同上 + stream FK（`analytics/models.py:129`） | 常规 | 是 |

## 确认链接（1 张）

confirmation app 的通用确认 token 表。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/confirmation.md](schema/confirmation.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `confirmation_confirmation` | 通用确认链接（邀请/改邮箱/复活组织等） | `content_type` 通用外键指向各状态表；`type` 区分用途；`status` 生命周期（`confirmation/models.py:222-256`） | 确认链接与业务状态行分离：链接只管「这个 token 给谁、什么类型」，业务状态在目标表 | 否 |

## 来源

- [oss] zulip/zulip @ a33a3a5，快照经 GitHub tarball 获取，Apache-2.0（快照 `LICENSE` 202 行标准 Apache 2.0 全文）。本文所有 `路径:行号` 相对快照根目录，仅对该 commit 有效。
