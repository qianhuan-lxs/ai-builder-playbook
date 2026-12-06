# Dify 子域深读：租户、账号与身份

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/tenant-account.md](schema/tenant-account.md)。

子域范围：`tenants`、`accounts`、`tenant_account_joins` 及凭证（OAuth、个人访问令牌、资源令牌）与审计，另含仅由迁移建表的 `tenant_credit_pools` 配额池，共 20 张表。证据基于快照 commit `c352bd2` [1]，`路径:行号` 相对快照根目录。

## 1. 子域要解决的业务问题

Dify 是多租户 SaaS：一个租户即一个 workspace，账号是跨租户的「人」。这个子域要回答：

1. 资源归属——所有业务表都要能回答「属于哪个 workspace」；
2. 成员角色——同一人在不同 workspace 角色不同，判权要一次查到；
3. 凭证体系——第三方 OAuth token、控制台 PAT、WebApp 资源令牌如何安全存储与限定范围；
4. 操作审计——控制台动作要能按租户、人、动作检索。

## 2. 实体与关系

```mermaid
erDiagram
    tenants ||--o{ tenant_account_joins : "成员"
    accounts ||--o{ tenant_account_joins : "加入"
    accounts ||--o{ account_integrates : "第三方绑定"
    accounts ||--o{ personal_access_tokens : "签发"
    personal_access_tokens ||--o{ personal_access_token_resources : "资源范围"
    personal_access_tokens ||--o{ personal_access_token_workspaces : "工作区范围"
    tenants ||--o{ operation_logs : "审计"
    accounts ||--o{ operation_logs : "操作人"
```

核心分工：`tenants` 是归属根；`tenant_account_joins` 是判权的唯一数据源；各类凭证表自成体系，靠 account_id 或 tenant_id 挂接。

## 3. 每张表的非显然列、约束与索引

### tenants（`api/models/account.py:177-211`）

- `encrypt_public_key`（LongText）：租户级 RSA 公钥。全库供应商凭据、第三方 token 的加密都以此为根；私钥放对象存储 `privkeys/{tenant_id}/private.pem`，数据库不存私钥（`api/libs/rsa.py:65-81`）。
- `plan`（默认 basic）与 `status`（normal/archive）订阅与归档状态；`custom_config` JSON 文本存「去品牌化」等开关，配 property 读写 JSON（`api/models/account.py:186-211`）。
- 索引只有主键——租户行永远按 id 点查。

### accounts（`api/models/account.py:29-63`）

- `email` 与 `normalized_email` 两列并存、各自建索引（`account_email_idx`、`account_normalized_email_idx`）：登录匹配走规范化邮箱（大小写/空格归一），展示与找回走原始邮箱。判断：这是登录系统里最值得抄的一对列，代价是要维护归一规则一致。
- `password/password_salt` 可空——OAuth 注册的账号没有密码，`is_password_set` 以此判断（`api/models/account.py:43-44,69-70`）。
- `status` 五态：pending/uninitialized/active/banned/closed（`api/models/account.py:21-27`）；`last_active_at`/`last_login_at`/`last_login_ip` 支撑活跃统计与安全审计。
- `initialized_at`、`first_workspace_created_at`、`be_end_user_at` 三个里程碑时间戳，服务增长分析。

### tenant_account_joins（`api/models/account.py:214-239`）

- `role`（EnumText 长度 16，默认 normal）：owner/admin/editor/dataset_operator/normal 等枚举的字符串值，判权属性（is_admin_or_owner 等）全部由它推导，RBAC 开关打开时另有路径（`api/models/account.py:114-164`）。
- `current` 布尔：当前选中 workspace。判断：把「当前租户」放关系行而不是账号列，换来一账号多工作区的天然支持，但要注意 current 的唯一性没有约束兜底（未读到按账号唯一的部分索引），靠应用层维护。
- `invited_by`、`last_opened_at`：邀请链路与「最近使用」排序。
- 约束与索引：`unique_tenant_account_join`（tenant_id, account_id）保证不重复加入；account_id、tenant_id 两个单列索引各服务一个方向（`api/models/account.py:216-221`）。

### account_integrates（`api/models/account.py:242-262`）

第三方 OAuth 绑定：`provider`（长度 16）、`open_id`、`encrypted_token`。两条唯一约束分别防「同一账号重复绑定同一 provider」和「同一第三方身份绑到多个账号」（`unique_provider_open_id`）。

### personal_access_tokens（`api/models/personal_access_token.py:12-34`）

控制台个人访问令牌，安全设计是本子域最值得学的部分：

- 库里只存 `secret_digest`（SHA 64 位摘要，唯一索引）与 `secret_last_four`（尾 4 位供辨认），明文只在创建响应里出现一次。
- `resource_scope_mode` 与 `workspace_scope_mode`（默认 all）：范围收窄时由两张绑定表表达（见下）。
- `revoked_at`/`last_used_at`/`expires_at` 撤销与使用追踪。
- `creation_key`/`creation_fingerprint` + `unique(account_id, creation_key)`：幂等创建——同账号用同一 creation key 重复调用不会发出两把令牌。
- `version` 整数列，为令牌格式升级预留。

### personal_access_token_resources / _workspaces（`api/models/personal_access_token.py:37-62`）

- 绑定行带 `display_name_snapshot`/`workspace_name_snapshot`：资源改名不影响历史审计的可读性。判断：快照列是审计友好绑定的通用技巧，代价是名字可能过时。
- 各自 unique(token_id, …) 防重复绑定，token_id 单列索引服务鉴权时取范围。

### dify_setups 与 invitation_codes

- `dify_setups`（`api/models/model.py:374-385`）：安装初始化标记表，**主键是 `version` 字符串**而非 id——安装检查变成一次主键点查，版本串本身就是状态。
- `invitation_codes`（`api/models/account.py:265-291`）：`batch`（发放批次）、`code`（String 32）、`status`（unused/used 枚举）、`used_at/used_by_tenant_id/used_by_account_id` 核销三元组、`deprecated_at` 弃用时间。索引两条：`(batch)` 回答「这批码发出去多少、用掉多少」，`(code, status)` 回答「这个码现在能不能用」——核销是状态机，查询按状态过滤。

### OAuth 凭证两表

- `oauth_access_tokens`（`api/models/oauth.py:94-114` 起）：平台自身作为 OAuth provider 签发的 access token，含 `subject_email` 等列（列清单未读全）。
- `oauth_provider_apps`（`api/models/model.py:1092-1101`）：对外提供 OAuth 登录时的客户端注册表，`client_id` 索引。

### resource_access_tokens / _relation（`api/models/resource_access_token.py:17-42`）

WebApp 级访问令牌（列未读）。从表名与关系表设计可见同样是「令牌 + 资源关联」两层结构。

### operation_logs（`api/models/model.py:2012-2036`）

- `tenant_id + account_id + action` 复合索引：审计查询的主形态是「这个租户里这个人做过哪些动作」。
- `content` JSON 列存动作上下文，`created_ip` 记来源 IP。
- 没有更新语义（updated_at 仅兜底），审计行不修改。

### 本子域三种凭证形态的对照

| 表 | 库里存什么 | 校验方式 | 适用对象 |
| --- | --- | --- | --- |
| personal_access_tokens | SHA-256 摘要（64 位唯一列）+ 尾 4 位 | 摘要比对，明文不可恢复 | 控制台个人令牌（`api/models/personal_access_token.py:25-26`） |
| api_tokens | 明文随机串（前缀+随机） | 索引点查 | 服务 API 机器调用（`api/models/model.py:2233`） |
| account_integrates | 第三方 OAuth token，`encrypted_token` 加密列（String 255） | 取出后解密使用 | 第三方登录绑定（`api/models/account.py:256`） |

判断：同一平台里按「凭证的泄露代价」选存储形态——人签发的长期凭证存摘要、机器高频凭证存可点查的明文短串、别人的凭证必须加密。三种形态并存不是不一致，而是按调用方分级的密钥策略。

## 4. 状态机与不变量

- 账号状态 pending → uninitialized → active → banned/closed，由注册与登录服务推进；本子域内未读到状态迁移代码（`api/models/account.py:21-27` 只见枚举）。账号还带界面偏好列（avatar/interface_language/interface_theme/timezone，`api/models/account.py:45-48`）与登录痕迹列（last_login_at/last_login_ip），安全审计不依赖日志系统。
- 租户 status normal/archive（`api/models/account.py:167-170`）。
- PAT 生命周期：创建（明文只出现一次）→ 使用（last_used_at 更新）→ 撤销（revoked_at 置值，行不删）。不变量「明文不落库」由 digest 唯一列保证（`api/models/personal_access_token.py:25-31`）。
- 成员角色不变量：一个账号在一个租户只有一行 join（unique 约束），角色变更即 UPDATE 该行。

## 5. 典型查询与支撑索引

| 查询 | 索引 | 证据 |
| --- | --- | --- |
| 登录按邮箱找账号 | account_email_idx / account_normalized_email_idx | `api/models/account.py:33-34` |
| 登录后按 (tenant_id, account_id) 取角色 | unique_tenant_account_join | `api/models/account.py:216-221` |
| 「我加入的租户」 | tenant_account_join_account_id_idx | `api/models/account.py:218` |
| 租户成员列表 | tenant_account_join_tenant_id_idx | `api/models/account.py:219` |
| PAT 鉴权 | personal_access_token_digest_idx（唯一） | `api/models/personal_access_token.py:16` |
| PAT 幂等创建 | unique(account_id, creation_key) | `api/models/personal_access_token.py:17` |
| 审计检索 | operation_log_account_action_idx | `api/models/model.py:2016` |
| 邀请码核销检查 | invitation_codes_code_idx (code, status) | `api/models/account.py:275` |
| 邀请码批次运营统计 | invitation_codes_batch_idx | `api/models/account.py:274` |
| PAT 资源范围读取 | personal_access_token_resource_token_idx | `api/models/personal_access_token.py:42` |
| WebApp 收藏/最近使用 | account_webapp_recent_idx / account_webapp_favorite_idx | `api/models/account_webapp.py:19-20` |
| 租户成员列表（账号侧） | Tenant.get_accounts 按 join 行反查 | `api/models/account.py:196-203` |
| 当前租户切换 | set_tenant_id_with_session 按 (tenant_id, account_id) 联查 | `api/models/account.py:95-105` |
| 第三方绑定防重 | unique(account_id, provider) / unique(provider, open_id) | `api/models/account.py:246-248` |
| 插件权限一租户一行 | unique(tenant_id) | `api/models/account.py:310` |

## 6. 取舍与坑

1. **角色内联在 join 行**：省掉一次角色表 join，但角色种类变化要动枚举与该列语义；如果角色会膨胀成细粒度权限，应该学它的 `account_plugin_permissions`（一租户一行、枚举列收紧默认值）或 `dataset_permissions`（显式授权行）。
2. **token 明文 vs 摘要两套方案并存**：服务 API 的 `api_tokens` 存明文（按 token 点查），控制台 PAT 存摘要。判断：前者面向机器高频调用、有租户隔离兜底，后者面向人、泄露面更大——同一平台里按调用方区分令牌安全等级，是可迁移的思路，但两套并存也增加了维护成本。
3. **current 列无约束**：`tenant_account_joins.current` 标记当前工作区但没有「每账号只一行 current」的部分唯一约束，并发切换要靠应用层事务；照搬时建议补 `WHERE current` 的部分唯一索引。
4. **快照列会过时**：PAT 绑定行的名字快照服务于审计可读性，若用作展示会与真实名字不一致。
5. **账号表自带运营里程碑**（initialized_at、first_workspace_created_at、be_end_user_at，`api/models/account.py:55-57`）：把增长分析要的事件直接落列，省一次事件表；事件一多这会失控，适合少量关键节点。
6. **operation_logs 只有插入**：审计行不可变（updated_at 仅为兜底），没有修订/删除路径——审计表保持 append-only 是底线设计。
7. **插件权限默认收紧**（`account_plugin_permissions` 的 install=admins、debug=noone，`api/models/account.py:317-326`）：租户级开关的默认值决定安全水位，默认「没人能」比默认「所有人能」便宜得多。
8. **auto_upgrade 策略用 JSON 列存名单**（include/exclude_plugins，`api/models/account.py:377-378`）：小名单进 JSON 列而非子表，因为不参与查询条件、只随行整体读写。
9. **upgrade_time_of_day 有索引**（`api/models/account.py:355`）：按「一天中的升级时刻」扫描到点租户——定时任务扫描列建索引，与「状态列建索引供扫描」同一逻辑。
10. **租户表没有冗余计数列**：tenants 不存成员数/应用数，成员与应用计数都走关联表 COUNT——租户行的写路径因此极简（只有 plan/status/custom_config 更新）。
11. **邀请码是运营侧对象**：batch/code/status 三列组织，与「账号-租户邀请」（invited_by 列）是两套机制——前者拉新、后者进组，不要混为一谈。

## 来源

- [1] [oss] langgenius/dify @ commit `c352bd2`，快照经 GitHub tarball 获取，许可证见快照 `LICENSE`（修改版 Apache 2.0）。

## 未核实

- `oauth_access_tokens`、`oauth_provider_apps`、`resource_access_tokens(_relation)` 的列级设计（本篇只读了类定义与表名）。
- RBAC 开关（`dify_config.RBAC_ENABLED`）开启后角色判权的完整路径，只读了模型层的分支入口（`api/models/account.py:114-164`）。
- 登录/邀请服务层的写路径（`api/services/` 未读），本篇状态机部分只覆盖模型层可见的枚举与注释。
