# 子域深读：Zulip 的用户与身份（UserProfile / 外部身份 / 邀请与确认）

> 基线：zulip/zulip @ a33a3a5（快照经 GitHub tarball 获取，Apache-2.0）。`路径:行号` 相对快照根目录，只对该 commit 有效。

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/users-identity.md](schema/users-identity.md)。

## 1. 子域要解决的业务问题

组织聊天产品的身份域比普通 SaaS 多三个问题：人和机器人要不要一套身份（机器人有 API key、有 owner、有类型）；组织把邮箱当隐私数据时 API 怎么继续用邮箱寻址；邀请、改邮箱、SSO 注册这些「半完成身份」存在哪、怎么和确认链接解耦。另外单账号的 100+ 个设置项不能把身份表拖成不可维护的泥球。

Zulip 的答案：人和机器人共用 `UserProfile`（bot 是带 `bot_type`/`bot_owner` 的特殊行）；双 email 列实现邮箱可见性策略；「半完成身份」统一为各域的预注册/状态行 + 一张通用 `Confirmation` 链接表；设置列抽成 abstract `UserBaseSettings` 复用给组织默认表。

## 2. 实体与关系

```mermaid
erDiagram
    Realm ||--o{ UserProfile : "组织内唯一邮箱"
    UserProfile ||--o{ ExternalAuthID : "SSO 身份"
    UserProfile ||--o| UserStatus : "状态文案"
    UserProfile ||--o{ PreregistrationUser : "受邀者(确认后回写 created_user)"
    PreregistrationUser }o--o{ Stream : "预置频道"
    PreregistrationUser }o--o{ NamedUserGroup : "预置组"
    UserProfile ||--o{ Device : "设备"
    UserProfile ||--o{ PushDeviceToken : "推送 token"
    UserProfile ||--o{ MutedUser : "屏蔽(muter)"
    RealmUserDefault ||--|| Realm : "组织默认设置"
```

## 3. 每张表的非显然列、约束与索引

### UserProfile（`zerver/models/users.py:471-755`）

- 双 email：`delivery_email` 是真实邮箱（认证、通知），`email` 是 API 面向的展示地址——组织把可见性调低时后者被替换成 `user<id>@<fake-domain>` 合成地址（`:518-535`）。所有「用邮箱找用户」的 API 走 `email`，认证走 `delivery_email`。
- 三个稳定标识并存：自增 `id`、`uuid`（跨导出/导入稳定，为推送 bouncer 设计，`:559-563`）、`api_key` 32 字符唯一（`:557`）。密钥是行内列而非独立表：单密钥模型，重置即换列值。
- bot 复用：`is_bot`/`bot_type`（generic/incoming webhook/outgoing webhook/embedded 四类，`:477-503`）/`bot_owner` 自引用 FK（`:582`）。incoming webhook bot 的注释解释了权限设计：只能发消息不能读，所以密钥泄露给第三方服务风险低（`:478-483`）。
- `role` 整数 100/200/300/400/600：注释写明「新角色插在相邻值之间」，因为角色值已写入审计日志，改动即迁移（`:584-594`）。
- 软停用与镜像假人：`long_term_idle` + `last_active_message_id` 服务发送优化（`:633-639`）；`is_mirror_dummy` 是承载导入消息的假用户（`:641-645`）；`is_deleted` 是 deactivated 的不可逆子集（`:573-578`）。
- 机器可读旗标：`can_forge_sender`/`can_create_users`/`can_change_user_emails` 显式列 + 索引，数据导入时必须重置（`SPECIAL_PERMISSIONS_TO_RESET_AT_IMPORT`，`:505-514`）。
- 设置列与组织默认表共享 abstract 基类 `UserBaseSettings`（`:47-68` 的设置区、`:463-468` 的 RealmUserDefault）；注释警告改字段默认值必须配套迁移存量 RealmUserDefault 行（`:53-59`）。
- 约束与索引：`(realm, Upper(email))`、`(realm, Upper(delivery_email))` 两个函数唯一约束 + `Upper(email)` 函数索引（`:740-755`）；大小写不敏感唯一靠迁移 0295 的 SQL 索引实现（`:530-533` 注释）。

### ExternalAuthID（`users.py:1294-1322`）

- 双唯一约束：`(realm, method, external_id)` 防止一个外部身份绑两个账号；`(user, method)` 限制一人一方法最多一个外部身份。两条约束合起来把「SSO 绑定」收敛成 1:1 映射。

### PreregistrationUser（`zerver/models/prereg_users.py:60-136`）

- 一张表三种用途：邀请（`referred_by` 必填）、SSO 注册（存认证步数据）、建组织（`realm` 为 NULL）。确认完成回写 `created_user`（`:113-117`），预置的频道/组以 M2M 挂行上（`:80-81`），角色以 `invited_as` 整数预置（`:102-109`）。
- 有效邀请的判定是查询而非状态：`filter_to_valid_prereg_users` 排除 used/revoked 状态并检查 Confirmation 的过期时间（`:139-161`）——状态与时效分离。
- `ExternalAuthID` 的临时形态：认证步拿到的 `external_auth_method_name/external_auth_id` 先存在 PreregistrationUser 上（`:127-131`），建号后再落 ExternalAuthID。

### MultiuseInvite / 其他确认状态行（`prereg_users.py:164-212`）

- MultiuseInvite 的 `status` 只支持 revoked，注释写明 STATUS_USED 不适用因为「本就该多次使用」（`:175-179`）；使用痕迹在 PreregistrationUser 侧。
- EmailChangeStatus / RealmReactivationStatus / RealmCreationStatus 是同构的「status + 业务列」小行，与通用 Confirmation 链接表（`confirmation/models.py:222-256`，content_type 通用外键 + type + status）配合：链接表管 token 与类型，业务状态行管语义。

### UserStatus / MutedUser / Device / PushDeviceToken / Client

- UserStatus 复用消息 emoji 的 abstract 基类（`zerver/models/presence.py:103-114`），emoji 校验一套代码两处用。
- MutedUser 双 FK 同表（muter/muted），信号失效屏蔽缓存（`zerver/models/muted_users.py:11-25`）。
- Device 是端到端加密推送的新表：`push_key_id` 有 CHECK 上限、`(user, push_token_id)` 条件索引、注册错误码枚举列（`zerver/models/devices.py:12-69`）——判断：错误码落库说明注册失败率是需要分析的运营数据。
- Client 是客户端注册表（name 唯一），`default_read_by_sender` 用客户端名字列表决定「集成发的消息是否自动已读」（`zerver/models/clients.py:20-48`）——行为逻辑放代码，表只做注册。

## 4. 状态机与不变量

- **确认类状态机**：`status` ∈ {未确认, used, revoked, expired(经查询判定)}；推进由 confirmation app 代码在核销时写 `STATUS_USED`（`confirmation/models.py:134` 附近）。不变量：核销是唯一的状态跃迁点，过期不写状态、查询时判定（`prereg_users.py:139-161`）。
- **身份绑定不变量**：一人一方法一个 SSO 身份、一个外部身份只绑一人——两条唯一约束（`users.py:1305-1322`）。
- **账号可见性不变量**：`is_deleted=True` 则不可回到 `is_active=True`（`users.py:575-578` 注释）。
- **邮箱可见性不变量**：`email` 列的值由 `email_address_visibility` 决定是否等于 `delivery_email`；改动可见性是组织级受控操作（枚举 `:329-346`、role→可见可见性映射 `:604-631`）。

## 5. 典型查询与支撑它的索引

| 查询 | 路径 | 支撑索引/手法 |
| --- | --- | --- |
| 按 API key 认证 | api_key 唯一列 | 唯一索引即查询索引；另有 `user_profile_by_api_key` memcached 缓存（`zerver/lib/cache.py` 的 cache key 清单，经 `users.py:27-29` 引用） |
| 按 (realm, email) 找用户 | 登录/提及解析 | `(realm, Upper(email))` 函数唯一约束（`users.py:742-752`） |
| 组织内有效邀请列表 | 邀请管理页 | `filter_to_valid_prereg_users`（`prereg_users.py:139-161`），Confirmation 的 expiry 条件过滤 |
| 用户的屏蔽列表 | 侧栏过滤 | MutedUser 的 (muter, muted) 唯一键 + 缓存（`muted_users.py:16-25`） |
| 找一个 realm 的系统组 id→name | 权限判断 | memcached 7 天（`zerver/models/groups.py:186-191`） |

## 6. 取舍与坑

- **bot 与人同表**：省一套身份设施、消息 sender 永远是 UserProfile；代价是用户表混入 bot 语义列。照搬前提是 bot 的权限模型确实只是「人的子集」。
- **双 email 列**要求所有 API 序列化统一走 `email`，漏一处就泄露真实邮箱。这个模式适合「邮箱即隐私」的场景，普通内部工具不必。
- **设置列抽 abstract 基类**复用给「组织默认」很优雅，但注释里的警告是真的：改默认值要迁移存量 RealmUserDefault 行，否则新旧组织行为不一致（`users.py:53-59`）。
- **角色值进审计**导致角色枚举值不能复用编号——新的角色值要留空隙（`:584-594`）。任何「值会被日志引用」的枚举都要有这个纪律。
- **确认流程的双表设计**（业务状态行 + 通用 Confirmation）比「一张大表存一切」多了 join，但换来每类流程独立的业务列。判断：流程超过三种就不该再往一张表里塞语义列。

## 6.5 附：设置列与账号辅助逻辑速查

### UserBaseSettings 的设置分区（`zerver/models/users.py:62-451`）

- 通用 UI：回车发送、默认语言、首页视图、配色（1/2/3 枚举）、字号行高（`:63-114`）、动图播放、侧栏频道目录与话题排序（`:116-134`）、滚动标已读策略（`:139-149`）、频道默认视图（`:155-170`）。
- emoji 与用户列表样式：emojiset（google/twitter/text）、user_list_style（`:172-192`）。
- 未读计数展示：`web_stream_unreads_count_display_policy`（全部/未静音/不展示）与侧栏汇总（`:194-207`）。
- 通知区：频道通知五件套、关注话题通知、DM/@ 通知、桌面角标策略（`:219-260`）、摘要邮件、presence 开关（`:261-276`）、话题自动关注/解除静音策略（`:278-301`）。
- 隐私：typing 通知、已读回执、私有数据导出（`:309-319`）、`email_address_visibility` 五档（`:329-346`）。
- 两个类型反射字典：`modern_notification_settings` 与 `modern_settings` 声明每个设置的 Python 类型（`:351-420`），API 批量更新靠它校验。
- `SECURITY_SENSITIVE_USER_SETTINGS`：管理员代改受限的设置清单（隐私与通知类，`:436-451`）。

### 账号辅助逻辑（模型方法，不在 DB 但影响 schema 语义）

- `ROLE_TO_ACCESSIBLE_EMAIL_ADDRESS_VISIBILITY_IDS`：角色→可见哪些档位的邮箱（`:604-631`），是双 email 列的读侧规则。
- `profile_data()`：按 realm 字段定义装配 EAV 资料值，缺值填 None（`:764-801`）。
- `can_admin_user()`：bot owner 或 realm 管理员可管目标用户（`:803-810`）。
- `is_provisional_member`：加入天数 < 组织 `waiting_period_threshold` 时受限（`:812-819`；阈值列在 `realms.py:431-433`）。
- role 的 property 读写器（is_realm_admin/is_guest/is_moderator）保证「降级不改别的角色」的细节不变量（`:821-875`）。
- `ROLE_API_NAME_TO_ID`：owner/administrator/moderator/member/guest 的 API 名映射，供 SCIM 等供给协议（`:729-738`）。
- avatar 三源（gravatar/jdenticon/上传）+ `avatar_version` 失效缓存 + LDAP 内容哈希 `avatar_hash`（`:693-709`）。
- `tos_version`："-1" 表示非交互创建的账号（API/导入），NULL 表示无 ToS 环境（`:550-556`）。

### PreregistrationRealm 与其余确认状态行（`zerver/models/prereg_users.py`）

- PreregistrationRealm 存「新组织」表单的暂存值（name/org_type/default_language/string_id/email，`:14-41`），确认后回写 `created_realm`/`created_user`（`:43-51`）；docstring 明确警告这些值可能与最终组织不一致（子域名可能被抢注）——预注册数据的设计定位是「表单草稿」不是「组织事实」。
- `data_import_metadata` JSON 目前承载 Slack 导入选项（`:53-57`）。
- EmailChangeStatus 存新旧邮箱对 + status（`:182-192`）；RealmReactivationStatus、RealmCreationStatus 是最小的 status + 业务列行（`:195-212`），后者 `presume_email_valid` 跳过邮箱验证（`:209-211`）。

### 状态列的可取值约定

- 所有确认行的 `status` 共用 confirmation app 的常量（未确认=0、used=STATUS_USED、revoked），过期不是状态而是查询条件（`:139-161`）。判断：把「过期」留给查询而不是定时刷列，省一个定时任务且语义不会与 Confirmation 表的 `expiry_date` 漂移。

### UserProfile 列分区速览（读这张 100+ 列大表的地图）

- 身份：`delivery_email`/`email` 双列、`full_name`、`uuid`、`api_key`、`date_joined`、`timezone`、avatar 三列（source/version/hash，`users.py:693-709`）。
- 账号状态：`is_active`、`is_deleted`、`long_term_idle`、`last_active_message_id`、`is_mirror_dummy`、`is_imported_stub`、`tos_version`。
- 角色：`role`（值距 100 的整数刻度）+ 一组 property 读写器把旧布尔语义翻译过来（`:812-875`）。
- bot：`is_bot`、`bot_type`、`bot_owner`、`default_sending_stream` 等 bot 默认频道列、`last_reminder`（`:658-681`）。
- 机器旗标与限额：`can_forge_sender`/`can_create_users`/`can_change_user_emails`、`rate_limits`（`:650-666`）。
- 隐私：`email_address_visibility`、`third_party_api_state` JSON（`:329-346, 711-717`）。
- 设置：其余约 60 列全部继承自 `UserBaseSettings`。

### 周边身份小表的分工提醒

- `UserStatus` 复用 emoji 基类（`zerver/models/presence.py:103-114`）；`Client` 是发送方注册表（`zerver/models/clients.py:11-14`）；`Device` 与 `PushDeviceToken` 分管 E2EE 推送与传统推送注册（`zerver/models/devices.py:12-19`、`zerver/models/push_notifications.py:8, 38`）。

- `api_key` 的生成器是 `generate_api_key`（`zerver/models/users.py:33, 557`），默认值在列上——建行即发钥，不存在「无密钥用户」状态。
- 用户对象的 memcached 缓存键在模型头部集中导入（by_id / by_api_key / by_email_realm / narrow 等变体，`users.py:16-31`）：同一身份的多认证路径共用一套失效函数 `flush_user_profile`。
- `UserProfile.uuid` 与 Realm 的 `uuid` 是同类设计：自增 id 之外的「跨导出稳定标识」，都为与外部服务（推送 bouncer）对账而生（`:559-563`、`realms.py:196-198`）。

## 来源

- [oss] zulip/zulip @ a33a3a5，快照经 GitHub tarball 获取，Apache-2.0（快照 `LICENSE`）。

## 未核实

- 认证后端如何消费 `delivery_email`（`zerver/lib/*auth*` 路径）未读。
- `Confirmation` 模型的完整列清单只读到类位置与 type/status 字段（`confirmation/models.py:222-256`），未逐列核对。
- 注册流程里 `PreregistrationRealm` 与 `RealmCreationStatus` 的分工细节未读代码，仅基于 docstring。
- SCIM 等企业身份供给（ROLE_API_NAME 的消费方，`users.py:729-738`）未读。
