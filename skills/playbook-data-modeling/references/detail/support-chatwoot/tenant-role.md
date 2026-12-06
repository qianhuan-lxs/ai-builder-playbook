# Chatwoot 子域深读：租户、角色与平台授权（11 张表）

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/tenant-role.md](schema/tenant-role.md)。

覆盖表：accounts、users、account_users、custom_roles、access_tokens、agent_bots、agent_bot_inboxes、agent_capacity_policies、agent_sessions、user_sessions、account_saml_settings。全文路径相对快照根目录；`schema.rb` 指 `db/schema.rb`。基线：chatwoot/chatwoot @ c9204f1（快照经 GitHub tarball 获取）。

## 1. 子域要解决的业务问题

SaaS 客服工作台的身份模型要同时回答：一个客服人员在多个客户账号里工作（一人一号、角色按租户挂）、代理商平台要批量管理几十个客户账号（跨租户授权不能靠超管账号）、机器人坐席与人类坐席走同一套收件箱模型、坐席的接单容量因人而异且可按收件箱细分。Chatwoot 的解法是「共享 user + 租户绑定表 + 多态授权行 + 策略表」四件套。

## 2. 实体与关系

```mermaid
erDiagram
    users ||--o{ account_users : "一人多账号"
    accounts ||--o{ account_users : "成员"
    accounts ||--o{ custom_roles : ""
    accounts ||--o{ account_saml_settings : ""
    accounts ||--o{ agent_capacity_policies : ""
    agent_capacity_policies ||--o{ account_users : "绑定坐席"
    agent_capacity_policies ||--o{ inbox_capacity_limits : "按收件箱细分"
    users ||--o{ access_tokens : "多态 owner"
    users ||--o{ user_sessions : "设备会话"
    agent_bots ||--o{ agent_bot_inboxes : "挂收件箱"
    platform_apps ||--o{ access_tokens : "平台应用令牌"
```

注：`inbox_capacity_limits` 属组织协作子域，因与容量策略强相关一并展示（`schema.rb:1398-1407`）。

## 3. 每张表的非显然列、约束与索引

### accounts（`schema.rb:66-82`）

- `feature_flags` bigint 位图 + `feature_ext_1` 溢出列：特性开关按位存，64 位用满开第二列。判断：省一张特性关系表与 JOIN，代价是位含义靠常量映射维护。
- `limits`/`settings`/`custom_attributes`/`internal_attributes` 四个 JSONB 分工：配额、租户设置、租户自定义属性、平台写入的内部属性（`null: false`）。internal_attributes 由平台（代理商）写入、租户不可见，一列之隔就是权限边界。
- `id: :serial`：老核心表的 32 位自增主键。

### users（`schema.rb:1831-1870`）

- `(uid, provider)` 复合唯一：devise_token_auth 的第三方登录身份对；`provider` 默认 "email" 时 uid 存邮箱。
- `tokens` JSON 列：多设备令牌哈希桶存 JSON（判断：凭据跟随身份行，无法对单个令牌索引清理；设备管理后来由 user_sessions 表补上，`schema.rb:1811-1829`，(user_id,client_id) 唯一 + 设备/IP/浏览器明细列族）。
- `type` STI 列：SuperAdmin 等子类共用一张表。判断：email 只有普通索引，跨 STI 的唯一性放应用层。
- `pubsub_token` 唯一：ActionCable 实时订阅标识，随机 token 可轮换、不暴露数字 id。
- OTP 四列 + `device_trust_version`：二次验证与设备信任版本号（版本列做设备信任失效）。

### account_users（`schema.rb:45-64`）

- `(account_id, user_id)` 唯一（索引名 `uniq_user_id_per_account_id`）：一人一账号一行。
- `role` 整型枚举默认 0（administrator/agent）+ `custom_role_id` 可空外键：基础角色硬编码、扩展角色走 custom_roles 行（`schema.rb:1244-1252`，`permissions` Postgres 数组列）。判断：并存时应用层要定义优先级；数组列没有反向索引，权限校验是行内判断。
- `availability`/`auto_offline`/`accepts_conversations`/`accepts_calls`：坐席实时状态与接单开关放在绑定表——「某人在某账号内的工作状态」，不在 users 表。
- `agent_capacity_policy_id` 外键：容量策略绑定到人。

### custom_roles（`schema.rb:1244-1252`）

权限键存 Postgres 数组（`array: true`）：一行一个角色、一个数组装权限键列表。照搬注意：数组列适合「整体读写、按成员判断」的访问模式，不适合「列出拥有某权限的所有角色」的反查。

### access_tokens（`schema.rb:21-29`）

- `token` 唯一；`owner_type`/`owner_id` 多态——owner 可以是 User（个人令牌）或 application（平台应用令牌）。平台代理商拿应用令牌访问其被授权的账号。
- 判断：多态 owner 让「个人令牌」与「应用令牌」共用一张表，鉴权逻辑要按 owner 类型分支。

### users 列速查（非显然列）

| 列 | 形态 | 意图 | 出处 |
| --- | --- | --- | --- |
| provider + uid | 组合唯一 | 第三方登录身份对 | `schema.rb:1869` |
| tokens | JSON | 多设备令牌哈希桶 | `schema.rb:1850` |
| type | 字符串 | STI 子类标记 | `schema.rb:1857` |
| pubsub_token | 唯一 | ActionCable 订阅标识 | `schema.rb:1867` |
| otp_* 四列 + device_trust_version | 密文/计数/布尔 | 二次验证与设备信任失效 | `schema.rb:1859-1863` |
| ui_settings / custom_attributes | JSONB | 前端偏好与自定义字段值 | `schema.rb:1855-1856` |
| availability | 整型枚举 | 全局在线状态（账号内状态在 account_users） | `schema.rb:1854` |

### platform_apps + platform_app_permissibles（`schema.rb:1614-1629`）

- platform_apps 只有 name——平台应用本身无配置列。
- permissibles 行 = 「应用 × 可访问对象」，`permissible_type`/`permissible_id` 多态到 account 或 inbox：授权粒度可以到单个收件箱。`(platform_app_id, permissible_id, permissible_type)` 唯一防重复授权。
- 判断：授权到 inbox 的语义（该应用只能收发这个收件箱的事件）由应用层解释，schema 不表达权限范围。

### agent_bots + agent_bot_inboxes（`schema.rb:121-141`）

- agent_bots：`outgoing_url`（机器人自己的 webhook 回调）、`bot_type` 枚举、`bot_config` JSONB、`secret`——机器人是一种「通过 webhook 对话的坐席」。
- agent_bot_inboxes 把机器人挂进收件箱（inbox_id + agent_bot_id + status + account_id），与人类坐席的 inbox_members（`schema.rb:1409-1416`，(inbox_id,user_id) 唯一）平行。

### agent_capacity_policies + inbox_capacity_limits（`schema.rb:143-150`、`schema.rb:1398-1407`）

- 策略表 `exclusion_rules` JSONB（排除规则）+ account_id 索引。
- inbox_capacity_limits 把「某策略在某收件箱的会话上限」独立成行：(agent_capacity_policy_id, inbox_id) 唯一 + `conversation_limit` 整型。判断：容量不是人的属性而是「人 × 收件箱」的组合属性，拆表才能表达差异化容量。

### agent_sessions（`schema.rb:153-181`）

AI 助手的调用记录：`subject`/`result` 双多态（本次会话处理什么对象、产出什么）、`llm_model`/`credits_consumed`（模型与成本）、`faq_ids`/`document_ids`/`scenario_ids`/`cited_document_ids`/`used_faq_ids` 五个 JSONB 数组列——后三个带 GIN 索引（`schema.rb:177-179`），支撑「哪些回答引用了这篇文档」的反查。`session_type` 参与复合索引 `(account_id, session_type, created_at)`（`schema.rb:173`）——按类型回溯是主查询。判断：AI 应用的成本与引用溯源在表结构层就留了位置。

### account_users 的状态列族补充（`schema.rb:45-64`）

`active_at`（首次活跃时间，`precision: nil`——秒级精度，与 Rails 默认微秒不同，判断：对齐旧列）区分「被邀请」与「真正开始工作」；`inviter_id` 让邀请关系可追溯；`auto_offline` 与 `availability` 组合表达「空闲自动转离线」的坐席策略。这些列共同构成「坐席在线状态机」的持久层，实时分发靠 pubsub（users.pubsub_token），持久层只存结论。

### user_sessions（`schema.rb:1811-1829`）

设备级会话：`(user_id, client_id)` 唯一；`ip_address`/`user_agent`/浏览器/设备/城市国家列族；`last_activity_at`。与 users.tokens 并存——tokens 管鉴权、sessions 管设备可见性。

### account_saml_settings（`schema.rb:31-43`）

每租户一行的 SAML SSO 配置：`sso_url`/`certificate`/`sp_entity_id`/`idp_entity_id` + `role_mappings` JSON（IdP 组 → Chatwoot 角色映射）。`metadata_refreshed_at` 记录元数据刷新。

## 4. 状态机与不变量

- 不变量「一人一账号至多一行绑定」：account_users (account_id,user_id) 唯一。
- 不变量「同一登录身份对唯一」：users (uid,provider) 唯一。
- 不变量「每个活跃安装/令牌唯一」：access_tokens.token 唯一；多态 owner 的合法性由应用层校验（未读代码，进未核实）。
- 不变量「一个收件箱至多一个分配策略」：inbox_assignment_policies.inbox_id 唯一（`schema.rb:1395`）。
- availability 状态流转（online/busy/offline）由坐席状态接口驱动，代码未读，「由应用层守护」为判断。

## 5. 典型查询与支撑索引

| 查询 | 索引 | 出处 |
| --- | --- | --- |
| 登录：按第三方身份对找用户 | users (uid,provider) 唯一 | `schema.rb:1869` |
| 登录后：查用户在某账号的角色 | account_users (account_id,user_id) 唯一 | `schema.rb:59` |
| 坐席面板：我的账号列表 | account_users.user_id 单列索引 | `schema.rb:63` |
| 实时推送：按订阅 token 找连接 | users.pubsub_token 唯一 | `schema.rb:1867` |
| API 鉴权：按令牌找 owner | access_tokens.token 唯一 | `schema.rb:28` |
| 平台 API：应用可访问哪些账号/收件箱 | permissibles (platform_app_id,...) 唯一 + 多态索引 | `schema.rb:1620-1622` |
| 分配器：某坐席还能接几个会话 | account_users.agent_capacity_policy_id 索引 + inbox_capacity_limits 唯一键 | `schema.rb:61, 1404` |
| 文档引用反查（AI） | agent_sessions 的三个 GIN 数组索引 | `schema.rb:177-179` |
| 密码重置：按 reset token 找用户 | users.reset_password_token 唯一 | `schema.rb:1868` |
| 设备管理：列出某用户的所有登录设备 | user_sessions (user_id) 索引 + (user_id,client_id) 唯一 | `schema.rb:1827-1828` |
| SAML 登录：按账号取 IdP 配置 | account_saml_settings.account_id 索引 | `schema.rb:42` |
| AI 会话按类型按时间回溯 | agent_sessions (account_id,session_type,created_at) | `schema.rb:173` |
| 机器人收发：收件箱找绑定的机器人 | agent_bot_inboxes（无唯一声明，靠 inbox_id 查询） | `schema.rb:121-128` |

### 一次 API 请求的鉴权链（判断，依据 schema 推断）

请求带 bearer token → `access_tokens.token` 唯一索引命中令牌行 → 按 owner_type 分派：User owner 时加载 user 与其 account_users 绑定确认账号内角色；application owner 时查 `platform_app_permissibles` 确认目标 account/inbox 是否在授权清单 → 权限判断读 account_users.role 或 custom_roles.permissions 数组。鉴权代码未读，链路为 schema 推断；其中「inbox 粒度授权的运行时检查」未读到实现。

## 6. 取舍与坑

- **共享 user + 绑定表是多租户 SaaS 的标准答案**，但要接受 email 唯一性这类约束离开数据库层——多行 users.email 相同（跨 STI、跨 provider）在 schema 层是合法的，唯一性责任移交应用。
- **位图特性开关有硬上限**：feature_flags 溢出到第二列说明位图方案在特性数超过 64 后开始难看。新项目如果特性多且租户级差异大，关系表或 JSONB 集合更可维护。
- **自定义角色用数组列**：读写简单，但「谁有 X 权限」反查要扫全表。角色数量小（每租户个位数）时成立；角色多、权限审计频繁时退回权限关系表。
- **多态授权行（permissibles）粒度灵活但语义靠应用**：授权到 account 与授权到 inbox 在同一张表，鉴权代码必须处理两种粒度；漏处理就是越权。照搬时优先考虑两种粒度是否真的都需要。
- **机器人的 webhook 回调模型**（outgoing_url + secret）让第三方机器人零改动接入，但鉴权依赖 URL secret，泄露即冒充——照搬要配 HMAC 签名。
- **AI 会话记录的成本列**（credits_consumed、llm_model）与引用数组 GIN 索引：AI 应用上线第一天就该留成本与溯源位置，事后补成本数据是补不回来的。
- **`role` 整型枚举与 custom_role 双轨的判断成本**：API 返回角色时要合成「基础角色 + 自定义角色」两层，前端与权限中间件都要理解双轨——单轨（全部走 custom_roles，内置三个种子行）初期多一行种子数据，长期更简单。Chatwoot 的双轨是历史演进的产物，新项目不必复刻。
- **user_sessions 与 users.tokens 并存说明「凭据」和「设备」最好一开始就分开**：tokens JSON 把多设备令牌塞一列多年，最终还是要补设备表。新项目登录时同时落 tokens（鉴权）与 sessions（设备可见性）两张结构。
- **agent_bot_inboxes 无唯一约束是隐患信号**：与同子域其他绑定表（inbox_members、team_members 都有组合唯一）不同，机器人绑定表没有 (inbox_id, agent_bot_id) 唯一声明——重复绑定靠应用层挡。判断：照搬时补上这个唯一约束是低成本高收益。
- **容量模型的三层组合**：坐席基础容量（agent_capacity_policies）→ 坐席绑定策略（account_users.agent_capacity_policy_id）→ 收件箱级覆盖（inbox_capacity_limits）。「默认策略 + 按收件箱覆盖」是配置类数据的通用三层形态，比在坐席表放一个大 JSON 可查询、可统计。

## 来源

- [oss] chatwoot/chatwoot @ c9204f1，主体 MIT Expat + `enterprise/` 目录专有 Enterprise License。快照经 GitHub tarball 获取；本文 `schema.rb` 指 `db/schema.rb`，行号以实际读到的文件内容为准。

## 未核实

- devise_token_auth 对 users.tokens 的读写实现未读（gem 内部）。
- custom_roles.permissions 数组的权限键清单与校验代码未读。
- availability 状态流转、access_tokens 多态 owner 的鉴权分支未读应用层代码。
- agent_capacity_policies.exclusion_rules 的 JSON 结构未读服务层解释代码。
- account_saml_settings 的 role_mappings 结构与 SAML 流程代码未读。
