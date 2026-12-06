# 子域深读：Zulip 的频道与订阅（Stream / Subscription / 权限组）

> 基线：zulip/zulip @ a33a3a5（快照经 GitHub tarball 获取，Apache-2.0）。`路径:行号` 相对快照根目录，只对该 commit 有效。

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/streams-subscriptions.md](schema/streams-subscriptions.md)。

## 1. 子域要解决的业务问题

频道域要回答四件事：频道是什么（元数据与可见性）、谁在里面（订阅）、谁能干什么（权限）、用户对它有什么偏好（颜色/静音/通知）。难点在于第二和第三件事的规模：订阅关系既要做「发消息时的收件人计算」（写路径热查询），又要做「用户侧边栏的全部频道」（读路径热查询）；权限则从「角色枚举」一路演进到「任意用户组」，模型必须兼容两者。

Zulip 的答案：`Stream` 管元数据与权限组，`Subscription` 把「订阅频道」和「群聊成员」统一成一种关系（都挂 Recipient），权限动作全部表达为指向 `UserGroup` 的外键。

## 2. 实体与关系

```mermaid
erDiagram
    Realm ||--o{ Stream : ""
    Stream ||--o| Recipient : "1:1 收件人"
    Recipient ||--o{ Subscription : ""
    UserProfile ||--o{ Subscription : ""
    Realm ||--o{ NamedUserGroup : "系统组+自定义组"
    NamedUserGroup ||--o{ UserGroupMembership : "成员"
    Stream }o--o{ UserGroup : "11 个 can_*_group"
    Realm ||--o{ DefaultStream : "新用户默认加入"
    Stream ||--o{ ChannelEmailAddress : "邮件转发地址"
    ChannelFolder ||--o{ Stream : "目录"
```

注意 `Subscription` 对 Recipient 的依赖：频道订阅行的 recipient 指向频道的 Recipient，群聊成员行的 recipient 指向群聊的 Recipient——两种语义一张表（`zerver/models/streams.py:365-375`）。

## 3. 每张表的非显然列、约束与索引

### Stream（`streams.py:33-303`）

- `subscriber_count`：反范式计数；注释写明它不该为负，变负即触发 IntegrityError 当数据报警（`:45-48`）。
- 隐私三布尔：`invite_only` / `history_public_to_subscribers` / `is_web_public` 组合出四种频道形态（Web 公开/公开/私有共享历史/私有保护历史），代码里以 `PERMISSION_POLICIES` 预设字典呈现（`:56-81`）。历史可见性与成员可见性是两个独立开关，这是「私有频道默认新成员看得到历史吗」这种产品问题的 schema 表达。
- 11 个 `can_*_group` FK：谁能加订阅者/管理/建话题/删任意消息/删自己消息/移出消息/频道内移动/移除订阅者/发言/自助订阅/解决话题。全部 `on_delete=RESTRICT`，注释解释不用 PROTECT 是为了删 realm 时允许连带删组（`:125-158`）。
- `message_retention_days` 三态：NULL=继承组织、-1=永不归档、正数=按天（`:111-119`）。
- `first_message_id`：给客户端判断是否显示「全部话题」用的冗余游标（`:160-163`）。
- `is_recently_active`：180 天内有消息的粗粒度旗标（`:165-168`），侧栏降序展示用。
- 索引：`Index(Upper("name"))` 支持大小写不敏感查找（`:247-250`）；`post_save`/`post_delete` 挂 `flush_stream` 清缓存（`:302-303`）。
- 查询侧：`bulk_get_streams` 因为 Django ORM 的 `__in + __iexact` 不能组合，改用 `upper(name::text) IN unnest` 的 raw where，并 `select_related` 权限组（`:340-362`）——ORM 表达力不足时怎么优雅降级的实例。

### Subscription（`streams.py:365-461`）

- `active`：退订不删行，保留颜色、通知偏好等个性化状态，重新加入时还原（`:380-385`）。
- `is_user_active`：用户是否激活的反范式，几乎每个订阅批量查询都过滤它；故意不设默认值强制调用方显式赋值（`:386-392`）。
- 通知五布尔可空：NULL=继承用户默认，True/False=频道级覆盖（`:417-421`）；用户默认在 `UserProfile`（继承 `UserBaseSettings` 的通知区，`zerver/models/users.py:219-246`），频道新建的初始值又由 `Stream.default_push_notifications` 决定（`streams.py:121-123`）——三层默认值链。
- `web_left_sidebar_topics_order`：值 0 表示「继承用户设置」（`:404-412`），同一个「0=继承」惯用法。
- 索引：`(user_profile, recipient)` 唯一；`(recipient, user_profile) WHERE active AND is_user_active` 条件索引专供发送路径查活跃订阅者（`:423-431`）。

### DefaultStream / DefaultStreamGroup / ChannelEmailAddress / ChannelFolder

- DefaultStream：`(realm, stream)` 唯一，新用户自动加入的频道清单（`streams.py:464-469`）。
- DefaultStreamGroup：把默认频道打包（如「工程频道包」）按角色发放，`(realm, name)` 唯一（`:472-481`）。
- ChannelEmailAddress：每个「邮件地址」一行，`email_token` 32 字符唯一即地址凭据；`(channel, creator, sender)` 唯一限制同一发件人对同一频道一个地址（`:496-522`）。
- ChannelFolder：频道目录；条件唯一约束 `(realm, Lower(name)) WHERE is_archived=False`——归档后允许重名（`zerver/models/channel_folders.py:24-32`）。

## 4. 状态机与不变量

- **订阅的生命周期**：subscribe 建 active 行 → unsubscribe 置 `active=False` → resubscribe 置回并还原偏好。不变量：同一 (user, recipient) 至多一行，由唯一键保证；「历史偏好跟随行存在」由不删行的约定保证（`streams.py:380-392`）。
- **订阅者计数不变量**：`subscriber_count` = 非 deactivated 订阅者数。代码注释承认它可能因 bug 变负，届时由 IntegrityError 暴露（`:45-48`）——计数器自检式的约束写法。
- **权限组的组员语义**：`can_*_group` 指向 UserGroup；系统组（role:admins 等）成员随用户 role 自动维护（`zerver/models/groups.py:92-113` 的 SYSTEM_USER_GROUP_ROLE_MAP），自定义组由 UserGroupMembership 维护。判断：删除语义上「组被权限引用时不许删组（RESTRICT），删组织时可以整组连删」是这批外键的关键纪律。
- **频道可见性 × 历史可见性**：`invite_only` 决定谁能进入，`history_public_to_subscribers` 决定进入后能看到多早的消息，`is_web_public` 再决定未登录者能否读——三者组合由 `access_*` 系列查询函数消费（线索：`zerver/lib/message.py:505-592` 的 web-public 与消息访问判断），权限判断在查询里而不只在入口。

## 5. 典型查询与支撑它的索引

| 查询 | 路径 | 支撑索引/手法 |
| --- | --- | --- |
| 用户侧边栏全部订阅 | UserProfile → Subscription | `(user_profile, recipient)` 唯一键前缀 |
| 发消息时取活跃订阅者 | 发送路径 | `(recipient, user_profile) WHERE active AND is_user_active` 条件索引（`streams.py:423-431`） |
| 按名找频道（大小写不敏感） | `get_realm_stream`（`streams.py:306-307`） | `Index(Upper("name"))` 函数索引（`:247-250`） |
| 批量按名取频道（导入/webhook） | `bulk_get_streams`（`:340-362`） | raw where `upper(name) IN unnest` + select_related 权限组 |
| 收件人展示名 | `get_display_recipient`（`zerver/lib/display_recipient.py:41`） | memcached 7 天缓存，写路径经 Recipient 相关信号失效 |

## 6. 取舍与坑

- **一张 Subscription 表两种语义**：省了一张表和一套查询，代价是「群聊成员行」上所有偏好列都是死重。群聊量大的系统要先估这张表的行数构成。
- **权限组化的迁移成本**：`can_*_group` 外键每个都是一张行表的引用，组织初始化时要为每个频道建齐默认组。照搬前先想清楚要不要「每动作一组」的粒度——多数系统角色枚举就够。
- **`Upper(name)` 函数索引** vs 存规范化小写列：Zulip 保留原名 + 函数索引；如果你的查询还带前缀匹配，函数索引的收益会打折。
- **条件索引是 PostgreSQL 专属红利**：`(recipient, user_profile) WHERE active AND is_user_active` 在 MySQL 上没有直接等价物，迁移时要改成普通复合索引并接受体积损失。
- **`first_message_id` 这类客户端辅助列**是 API 演进的产物（客户端缓存判断需要锚点）；没有对应产品语义就不要预加。

## 6.5 附：列清单与 API 字段速查

### Subscription 全列（`streams.py:365-461`）

- 关系与状态：`user_profile`、`recipient`、`active`、`is_user_active`。
- 用户偏好：`is_muted`、`color`（默认 `#c2c2c2`，`:397-398`）、`pin_to_top`、`web_left_sidebar_topics_order`（0=继承，`:404-412`）。
- 通知覆盖（全部可空，NULL=继承用户默认）：`desktop_notifications`、`audible_notifications`、`push_notifications`、`email_notifications`、`wildcard_mentions_notify`（`:417-421`）。

### 模型上的 API 字段常量：合同写在模型旁

- `Stream.API_FIELDS`（`:270-299`）列出 28 个对外字段，注释写明 `realm`/`recipient` 不出 API、deactivated 频道整体过滤。
- `Subscription.API_FIELDS`（`:451-461`）只出偏好类 9 个字段，注释解释 `id`/`recipient_id` 是内部实现细节，API 永远按 (user, stream) 对寻址。

### 查询辅助函数与缓存挂钩（`streams.py`）

- `generate_email_token_for_stream`：`secrets.token_hex(16)` 生成 32 字符邮箱 token（`:22-23`）。
- `get_realm_stream` / `get_stream` / `get_stream_by_id_in_realm`：按名/按 id 取频道，后者固定 `select_related("realm", "recipient")`（`:306-337`）。
- `get_active_streams` / `get_all_streams`：过滤 `deactivated=False` 的语义集中在两个 helper（`:310-324`）。
- `bulk_get_streams`：ORM 不支持 `__in + __iexact` 组合，用 `upper(name::text) IN unnest` 的 raw where 绕过（`:340-362`）。
- 缓存失效：`post_save`/`post_delete` 都挂 `flush_stream`（`:302-303`）。
- DefaultStreamGroup 的 API 序列化 `to_dict` 只出 name/id/description/stream ids（`:483-489`）。

### 频道可见性的判定方法（`streams.py:256-263`）

- `is_public()` = 非 `invite_only`；`is_history_realm_public()` 同义；`is_history_public_to_subscribers()` 直接读列。三个方法把「可见性」与「历史可见性」两个维度分开判定——频道四种形态只是这三列的预设组合（`:56-81`），权限判断永远落到列而不是落到「形态名」。

### 频道权限组的元数据（`streams.py:172-245`）

- `stream_permission_group_settings` 为 11 个组设置声明：是否允许 nobody/everyone 组、默认组名（含 "channel_creator" 这类动态默认，`:178-182`）。
- 两个子集清单标注语义：`..._requiring_content_access`（给组即给内容访问，`:230-236`）与 `..._granting_metadata_access`（给组即给频道元数据可见，`:238-245`）——权限的副作用用清单显式化，启动时还有 assert 兜底。

### 通知默认的三层链（写路径视角）

- 频道新建时 `default_push_notifications` 决定订阅行的 `push_notifications` 初值是 True 还是继承用户默认（`streams.py:121-123`）；订阅行 NULL=用户默认，用户默认在 `UserProfile`（`zerver/models/users.py:219-246`）。判断：改任何一层的默认值都要想清楚存量行是否迁移，Zulip 在 RealmUserDefault 上明确写了这条迁移纪律。

### Stream 列清单速览（`streams.py:33-170`）

- 归属与状态：`realm` FK、`date_created`、`creator`（SET_NULL）、`deactivated`、`folder`（ChannelFolder，SET_NULL）。
- 展示：`name`（60 字，db_index）、`description` + `rendered_description`、`topics_policy`。
- 权限三布尔：`invite_only`、`history_public_to_subscribers`、`is_web_public`。
- 权限组：11 个 `can_*_group` FK（RESTRICT）。
- 计数与游标：`subscriber_count`、`first_message_id`、`is_recently_active`。
- 保留与通知默认：`message_retention_days`、`default_push_notifications`。
- 关系：`recipient` OneToOne（发消息路径的锚点）。

### 周边频道小表速览

- DefaultStream：`(realm, stream)` 唯一的两列行表（`streams.py:464-469`），没有额外状态——「默认」是纯集合语义。
- DefaultStreamGroup：`name`（带索引）+ description + streams M2M，`(realm, name)` 唯一（`:472-481`）。
- ChannelEmailAddress：`email_token` 32 字符唯一 + `(channel, creator, sender)` 唯一 + `deactivated`，同一发件人对同一频道至多一个转发地址（`:496-516`）；RFC 邮箱 254 字符上限对照 30 字频道名的余量注释在 `email_token` 上（`:502-510`）。

## 来源

- [oss] zulip/zulip @ a33a3a5，快照经 GitHub tarball 获取，Apache-2.0（快照 `LICENSE`）。

## 未核实

- `access_message` 系列权限判断的完整实现只读到函数清单（`zerver/lib/message.py:399-592`），未逐行核对可见性组合的全部分支。
- 订阅/退订的写路径（`zerver/actions/streams.py`）未读，生命周期描述基于模型注释与唯一键推断。
- DefaultStreamGroup 的 to_dict 只服务 API 序列化（`streams.py:483-489`），实际发放默认频道的代码未读。
