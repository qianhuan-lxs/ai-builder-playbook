# 子域深读：Zulip 的 realm 设置与权限组（Realm / UserGroup / 组织自定义内容）

> 基线：zulip/zulip @ a33a3a5（快照经 GitHub tarball 获取，Apache-2.0）。`路径:行号` 相对快照根目录，只对该 commit 有效。

> 本篇涉及的 3 个子域，每张表的全部字段分别见 [schema/realms.md](schema/realms.md)、[schema/user-groups.md](schema/user-groups.md)、[schema/custom-content.md](schema/custom-content.md)。

## 1. 子域要解决的业务问题

组织（realm）设置域要回答：一个组织能配置多少东西、这些配置存哪、谁能改。Zulip 的组织设置面非常大——公告频道、邮箱域限制、消息编辑时限、保留策略、GIF 分级、计费套餐、二十多个「谁能做某事」的权限项——全部挂在 `Realm` 一张宽表的列上；而「谁能改」的答案在权限组体系里：每个敏感设置都指向一个 `UserGroup`，系统角色组只是预建的组。

这个子域的另一层是「组织自定义内容」：自定义资料字段（EAV）、自定义 emoji、链接化规则、代码运行环境——组织想让产品长出自己的形状,这些表就是接口。

## 2. 实体与关系

```mermaid
erDiagram
    Realm ||--o{ RealmDomain : "邮箱域白名单"
    Realm ||--o{ RealmAuthenticationMethod : "可用登录后端"
    Realm ||--|| RealmUserDefault : "新用户默认设置"
    Realm ||--o{ RealmExport : "导出台账"
    Realm ||--o{ NamedUserGroup : "系统组+自定义组"
    NamedUserGroup ||--o{ UserGroupMembership : ""
    NamedUserGroup ||--o{ GroupGroupMembership : "嵌套"
    Realm }o--o{ UserGroup : "二十多个 can_*_group"
    Realm ||--o{ CustomProfileField : ""
    CustomProfileField ||--o{ CustomProfileFieldValue : ""
    Realm ||--o{ RealmEmoji : ""
    Realm ||--o{ RealmFilter : ""
    Realm ||--o{ RealmPlayground : ""
```

## 3. 每张表的非显然列、约束与索引

### Realm（`zerver/models/realms.py:171-1513`，本子域最大表）

- 标识与外部认证：`string_id` 子域名唯一（`:194`）；`uuid` + `uuid_owner_secret` 服务推送 bouncer 的组织级认证，secret 带 `zuliprealm_` 前缀便于泄露扫描（`:72-77, 196-199`）。
- 生命周期：`deactivated` + `deactivated_redirect`（组织搬走的跳转 URL，`:210-213`）+ `scheduled_deletion_date`（`:208`）。
- 二十余个 `can_*_group` FK：从建频道、加订阅者、发通配符 @、建 bot、管账单到「设置删除权限的权限」，全部 RESTRICT、注释统一解释「不用 PROTECT 是为了删组织时连带删组」（`:368-427`）。
- 权限项的元数据写在类常量里：`REALM_PERMISSION_GROUP_SETTINGS` 描述每个组设置允许哪些系统组做默认值（`:808-829`），管理界面的表单即由此生成。
- 时间限制类设置用哨兵值：`message_retention_days` 默认 -1（不归档）而 Stream 上的同名列用 NULL 表继承（`:514-518` 与 `zerver/models/streams.py:111-119`）——同名列在两张表上语义不同，照搬时要小心。
- `message_visibility_limit` + `first_visible_message_id`：组织级「只保留最近 N 条可见但可恢复」的两个游标（`:520-525`）。
- `plan_type`/`custom_upload_quota_gb`：多租户云的套餐与配额列，自部署恒为 SELF_HOSTED（`:629-652`）。
- 组织公告/审核频道是 4 个可空 Stream FK（`:474-510`），`zulip_update_announcements_level` 记录「产品更新消息发到哪一级了」防重发（`:512`）。
- `property_types` 字典声明每个可配置列的类型（`:765-806`），供 API 批量更新与校验反射使用。

### RealmDomain / RealmAuthenticationMethod / RealmUserDefault / RealmExport

- RealmDomain：`(realm, domain)` 唯一，`domain` 约定存小写、无数据库级函数约束（`:1422-1432`）；`allow_subdomains` 放行子域。
- RealmAuthenticationMethod：`(realm, name)` 唯一，一行一个启用的登录后端（`:57-69`）。
- RealmUserDefault：与 UserProfile 共享 abstract `UserBaseSettings` 的全部设置列（`zerver/models/users.py:463-468`）；改字段默认值须迁移存量行（`:53-59` 注释）。
- RealmExport：导出任务的五时间列（requested/started/succeeded/failed/deleted）+ `sha256sum_hex`/`tarball_size_bytes`/`stats` JSON（`realms.py:1480-1513`）；导出类型三档对应「公开导出/带同意的全量/不带同意的全量」（`:1485-1492`）。

### UserGroup / NamedUserGroup / 两张成员表（`zerver/models/groups.py:33-183`）

- UserGroup 是「权限 FK 的目标类型」：只有 realm 与两个 M2M，没有名字——它是句柄不是对象。
- NamedUserGroup 继承它加名字与元数据；`(realm_for_sharding, name)` 唯一（`:162-163`）。注意列名 `realm_for_sharding` 与 UserGroup 的 `realm` 指向同一表：多表继承下两列冗余存储，命名提醒它服务于分片判断。
- 8 个系统角色组（role:owners/administrators/moderators/members/everyone/nobody/fullmembers/internet）与 5 个可实例化角色的映射在 `SYSTEM_USER_GROUP_ROLE_MAP`（`:92-113`）；系统组的 id→name 缓存 7 天（`:186-191`）。
- NamedUserGroup 自己也有 6 个组管理权限 FK（谁能加人/加入/退出/管理/@ 提及/移除），同样 RESTRICT（`:73-84`）。
- GroupGroupMembership 只允许 NamedUserGroup 作 subgroup（`:174-183`），配合 `INVALID_NAME_PREFIXES` 保留字（`:49`）防止嵌套与系统组撞名。

### 组织自定义内容四表

- CustomProfileField/Value（`zerver/models/custom_profile_fields.py:62-210`）：定义表带 8 种字段类型与每类型校验器注册表（`FIELD_VALIDATORS`/`FIELD_CONVERTERS`，`:138-143`）；`field_data` JSON 存下拉选项等类型扩展；值表带 `rendered_value` 渲染缓存列（`:203`）。
- RealmEmoji（`zerver/models/realm_emoji.py:27-59`）：`(realm, name)` 唯一 + 正则校验名；`deactivated` 软删——历史 Reaction 的 emoji_code 仍要能解释字形。
- RealmFilter（`zerver/models/linkifiers.py:90` 起）：链接化正则 + URL 模板，用 re2 引擎（文件头 `import re2`）规避回溯型正则 DoS；改动经信号失效缓存。
- RealmPlayground（`zerver/models/realm_playgrounds.py:16-51`）：`(realm, pygments_language, name)` 唯一；URL 模板校验「code 是唯一变量」。

## 4. 状态机与不变量

- **Realm 的生命周期**：active → deactivated（`deactivated` + 可选 `deactivated_redirect`）→ 可选 scheduled_deletion_date 到期物理删除；复活流程走 RealmReactivationStatus 确认行（`zerver/models/prereg_users.py:195-200`）。判断：软状态列 + 跳转列让「组织搬家」成为一等公民。
- **组设置的可取值约束**：每个 `can_*_group` 设置在 `GroupPermissionSetting` 里声明「是否允许 nobody/everyone、允许哪些系统组做默认」（`:808-829` 起的字典）——设置项的合法取值本身是元数据，不是散落的 if。
- **导出状态机**：REQUESTED → STARTED → SUCCEEDED/FAILED → DELETED，五个时间列一一对应（`:1495-1507`）；状态值 6（EXPORT_FROM_PRIOR_SERVER）表示导入产物跳过流程。
- **系统组成员自动维护**：用户 role 变更时系统组成员随之同步（映射表 `groups.py:92-113`）；不变量是「role:administrators 的成员集合恒等于 role≥200 的用户」——由代码维护而非数据库触发器。

## 5. 典型查询与支撑它的索引

| 查询 | 路径 | 支撑索引/手法 |
| --- | --- | --- |
| 按子域名取组织 | 登录/URL 路由 | `string_id` 唯一索引（`realms.py:194`） |
| 权限判断：用户是否在组 X | `can_*_group` 消费方 | UserGroupMembership 的 `(user_group, user_profile)` 唯一键；嵌套组递归展开 |
| 组织系统组清单 | 权限/设置界面 | memcached 7 天（`groups.py:186-191`） |
| 组织自定义字段与值 | 用户资料页 | 两表 `(realm, name)` / `(user, field)` 唯一键（`custom_profile_fields.py:164-165, 205-206`） |
| 组织邮箱域校验 | 注册/改邮箱 | RealmDomain 的 realm FK + `(realm, domain)` 唯一（`realms.py:1426-1432`） |

## 6. 取舍与坑

- **大宽表 vs 设置行表**：Zulip 把 150+ 组织设置平铺在 Realm 行上。收益是读组织=一行、类型检查在 ORM 层；代价是每次加设置都出迁移，且行超宽。设置数再涨一倍就该考虑「设置名-值行表 + 类型化访问层」，Zulip 用 `property_types` 元数据为这个未来留了路（`:765-806`）。
- **同名列跨表语义漂移**：`message_retention_days` 在 Realm（默认 -1）与 Stream（NULL=继承）上语义不同。抄 schema 时要连注释一起抄。
- **权限组化的真正门槛**不在 schema 而在初始化：每个组织/频道都要种下默认组行,且系统组成员要随角色同步。没有这层代码,组化 schema 只是一堆悬挂外键。
- **re2 限定正则**：用户可配置的正则一律走 re2,是链接化规则这类「用户输入变成服务端正则」场景的底线配置（`linkifiers.py:1`）。
- **EAV 值表的渲染列**：`rendered_value` 让资料页免重渲染,代价是字段定义变更时要批量重渲染;自定义字段类型多的系统才值得。

## 6.5 附：Realm 设置列与自定义内容细节速查

### Realm 的组织画像与集成设置（`zerver/models/realms.py`）

- `org_type`：13 档组织类型枚举（商业/开源/教育…），带 `ORG_TYPES` 元数据字典（名称/排序/隐藏/引导链接，`:528-627`）。
- `plan_type` 五档（self-hosted/limited/standard/standard-free/plus，`:629-648`）+ `custom_upload_quota_gb`（`:650-652`）。
- 视频会议提供方枚举（jitsi/zoom/bbb/meet 等，ID 2 留给已删的 Hangouts，`:654-701`）+ `jitsi_server_url` 可覆盖（`:700-701`）。
- GIF 分级策略 `gif_rating_policy`（disabled/g/pg/pg-13/r，`:704-734`）。
- 已读回执总开关 `enable_read_receipts`（`:738-740`）、guest 标识与 DM 警告（`:742-746`）。
- 新用户约束：`waiting_period_threshold` 天数门槛（`:431-433`）、`default_language`（`:460`）、`default_avatar_source`（`:753-762`）。
- 消息编辑：`allow_message_editing` + 编辑/删除时限秒数（NULL=无限，`:435-451`）、编辑史可见性策略枚举（`:453-457`）。
- 四个公告/审核频道 FK + `zulip_update_announcements_level` 防重发游标（`:462-512`）。

### 自定义内容表的校验细节

- CustomProfileField：8 种字段类型的校验器/转换器注册表（`custom_profile_fields.py:118-143`）；`field_data` JSON 按类型存扩展（下拉选项等，`:148-162`）；`use_for_user_matching` 限定 @ 补全可用类型（`:85-87`）；`editable_by_user` 控制自改权限（`:89-90`）。
- RealmEmoji：名字正则 `^[0-9a-z.\-_]+(?<![.\-_])$`（`realm_emoji.py:33-43`）；`file_name` 决定存储路径模板 `{realm_id}/emoji/images/{emoji_file_name}`（`:46-54`）；`is_animated` 区分动图、still 图另存模板（`:49-54`）。
- RealmPlayground：语言名白名单正则（`realm_playgrounds.py:13`）、`pygments_language` 列级 RegexValidator（`:33-44`）。
- RealmDomain 兜底：假邮箱域必须能通过 RFC 校验，否则报配置错误（`realms.py:1460-1477`）。

### RealmExport 的导出台账（`realms.py:1480-1513`）

- 类型三档对应隐私含义：public / full_with_consent / full_without_consent（`:1485-1492`）。
- 状态六值（含「来自旧服务器」跳过流程），五个时间列 + `export_path`/`sha256sum_hex`/`tarball_size_bytes`/`stats` JSON（`:1495-1513`）——导出产物的完整性校验数据直接入库。

### Realm 常量里藏着的运行边界（`zerver/models/realms.py:171-294`）

- `INVITES_STANDARD_REALM_DAILY_MAX = 3000`（`:178`）：标准套餐每日邀请上限直接写成类常量。
- `MESSAGE_VISIBILITY_LIMITED = 10000`（`:179`）：`message_visibility_limit` 相关的最小可见集。
- `WILDCARD_MENTION_THRESHOLD = 15`（`:181`）：大频道通配符 @ 的触发人数。
- `DEFAULT_MOVE_MESSAGE_LIMIT_SECONDS = 7 天`，且 `move_messages_within/between_stream_limit_seconds` 可组织级覆盖（`:300-308`）。
- 权限枚举值两套并存的历史：`POLICY_MEMBERS_ONLY=1…POLICY_OWNERS_ONLY=7`（`:267-273`）与 `SYSTEM_GROUPS_ENUM_MAP`（`:275-283`）互译——旧角色枚举与新组模型的迁移桥。

### RealmAuthenticationMethod 的设计要点（`:57-69`）

- 一行 = (realm, 启用的后端名)，`(realm, name)` 唯一；「本服务器支持哪些后端」是全局配置，「本组织启用哪些」才是这张表——两级解耦让同一部署上各组织能开不同 SSO 组合。

### 几个容易误读的点

- `plan_type` 默认 SELF_HOSTED（`:648`）：自部署永远走第一档，套餐列只为 Zulip Cloud 生效——照搬到自建 SaaS 时它才是真「租户套餐」列。
- RealmExport 的类型字面量 `RealmExportSlug`（public/full_with_consent/full_without_consent）先于表定义出现在 `realms.py:33-34`，表列只是它的整数投影——导出的隐私语义在类型层，不在 DB。
- `RealmAuthenticationMethod` 与全局 auth backends 是两级：部署装了什么后端 ≠ 组织启用了什么（`:57-69`）。
- CustomProfileFieldValue 的 `rendered_value`（`custom_profile_fields.py:199-210`）：值表自带渲染缓存，字段定义变更时要负责批量重渲染——EAV 读性能与写复杂度的交换点。

- RealmDomain 的读取端 `get_realm_domains` 只投影 domain 与 allow_subdomains 两列（`realms.py:1452-1453`）——白名单页不读主键，注册校验走同样的列集。
- RealmEmoji 的 `deactivated` 软删与 RealmExport 的 DELETED 状态（`:1499-1500`）是本子域仅有的两处「删除」语义，都没有物理 DELETE 列——组织自定义内容宁可留着解释历史，也不硬删。
- 系统组缓存 `get_realm_system_groups_name_dict` 以 realm 为缓存键、7 天超时（`zerver/models/groups.py:186-191`），失效由 NamedUserGroup 写路径的 cache 装饰器链管理——判断：系统组「几乎不变」的假设写进了超时数值，改名系统组的操作要主动清缓存。

## 来源

- [oss] zulip/zulip @ a33a3a5，快照经 GitHub tarball 获取，Apache-2.0（快照 `LICENSE`）。

## 未核实

- `Realm` 的 `:830-1422` 区间（其余组设置元数据与杂项列）只通读到 `:830`，其后列定义未逐列核对。
- 权限判断的运行时实现（组成员展开、嵌套组解析）未读 `zerver/lib/user_groups.py` 等消费方代码。
- 系统组成员随 role 同步的具体写路径未读（线索：`groups.py:92-113` 映射表与 `zerver/actions/user_groups.py`）。
- `RealmExport` 的导出执行与 stats 字段内容未读实现。
