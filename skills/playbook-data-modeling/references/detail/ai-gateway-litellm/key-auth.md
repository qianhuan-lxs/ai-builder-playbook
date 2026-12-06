# LiteLLM 子域深读：密钥与鉴权

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/key-auth.md](schema/key-auth.md)。

子域范围：`LiteLLM_VerificationToken`、`LiteLLM_JWTKeyMapping`、`LiteLLM_DeprecatedVerificationToken`、`LiteLLM_DeletedVerificationToken`、`LiteLLM_EndUserTable`、`LiteLLM_VerifiedSubject`、`LiteLLM_SSOIdentityAssertion`，共 7 张。证据基于快照 commit `8a9378c` [1]，`路径:行号` 相对快照根目录。

## 1. 子域要解决的业务问题

网关的每次调用都要在一跳内回答：这把 key 有效吗、能用哪些模型、还剩多少预算、限速多少、归谁管。此外还要支持：JWT 调用方不预发 key、旧 key 轮换不爆炸、删除 key 后账单仍可查、终端用户（customer）级预算。

## 2. 实体与关系

```mermaid
erDiagram
    LiteLLM_UserTable ||--o{ LiteLLM_VerificationToken : "签发"
    LiteLLM_TeamTable ||--o{ LiteLLM_VerificationToken : "挂靠"
    LiteLLM_OrganizationTable ||--o{ LiteLLM_VerificationToken : "挂靠"
    LiteLLM_ProjectTable ||--o{ LiteLLM_VerificationToken : "挂靠"
    LiteLLM_BudgetTable ||--o{ LiteLLM_VerificationToken : "复用预算"
    LiteLLM_ObjectPermissionTable ||--o{ LiteLLM_VerificationToken : "能力包"
    LiteLLM_VerificationToken ||--o{ LiteLLM_JWTKeyMapping : "claim 映射"
    LiteLLM_VerificationToken ||--o| LiteLLM_DeprecatedVerificationToken : "轮换旧 key"
    LiteLLM_VerificationToken ||--o| LiteLLM_DeletedVerificationToken : "删除副本"
    LiteLLM_UserTable ||--o{ LiteLLM_VerifiedSubject : "SSO 绑定"
```

## 3. 每张表的非显然列、约束与索引

### LiteLLM_VerificationToken（`schema.prisma:715-780`）

- **主键即凭证**：`token String @id`——存的是哈希后的 token（SHA-256，`litellm/types/proxy/auth/user_api_key_auth.py:48-53`），鉴权就是一次主键点查。`key_id` 另有 UUID（`@unique`），用于对外引用而不暴露 token。
- **双计数器**：`spend`（预算窗口内、到 `budget_reset_at` 清零）与 `total_spend`（永续累计）两个口径（`schema.prisma:721-722`）。判断：任何「可重置的余额」都值得拆成这两个字段，对账时永续口径兜底。
- **配置全内联**：`models String[]`（模型白名单）、`permissions/config/router_settings Json`（权限与路由覆写）、`tpm_limit/rpm_limit/tpd_limit/max_parallel_requests`（限速）、`max_budget/budget_duration/budget_reset_at/budget_limits`（预算）——一把 key 不查任何子表即可完成大部分判权（`schema.prisma:723-748`）。与 `budget_id`（可复用预算对象）并存：简单场景用内联列，复杂场景挂预算对象。
- **归属五列**：`user_id/team_id/agent_id/project_id/organization_id` 全可空——key 可以挂在任意层级，判权时从 key 行出发向上读归属（728-731,751）。
- **轮换五件套**：`rotation_count/auto_rotate/rotation_interval/last_rotation_at/key_rotation_at`（759-763），配合 Deprecated 表实现宽限期轮换（见下）。
- `last_active`（最近使用时间）驱动闲置 key 治理；`soft_budget_cooldown` 布尔——软预算告警的冷却状态直接落 key 行，注释「key-level state on if budget alerts need to be cooled down」（720）。
- **索引三连**：`(user_id, team_id)`、`(team_id)`、`(budget_reset_at, expires)`，每条上方注释贴出催生它的真实 SQL（771-779）。第三条最值得学：预算重置扫描的 WHERE 是「expires 为空或已过期 AND budget_reset_at < now」，复合索引顺序与之严格对应。

### LiteLLM_JWTKeyMapping（`schema.prisma:782-802`）

- JWT 调用方不预发 key：按 claim（如 sub/email）的值映射到一把已存在的虚拟 key，继承其预算与权限。
- `jwt_issuer` **故意非空**、默认空串，注释解释：Postgres 唯一约束把 NULL 视为互异，可空列会让多条「不限 issuer」映射绕过防撞约束（784-787）。`is_active` 参与唯一约束外的四列索引（801）。
- FK `token` onDelete Cascade——删 key 时映射自动消失，不留悬空授权（798）。

### LiteLLM_DeprecatedVerificationToken（`schema.prisma:804-815`）

- 轮换宽限期：旧 key 哈希 + `active_token_id`（新 token 哈希）+ `revoke_at` 截止。注释「allows old key to work until revoke_at」。
- 索引：unique(token)（鉴权点查）、(token, revoke_at)、(revoke_at)（到期清理扫描）。
- 判断：把「轮换」建模为新旧两行 + 截止时间，比在原行上放 `previous_token` 列干净——旧 key 的所有元数据（限速、预算）本来就是另一行。

### LiteLLM_DeletedVerificationToken（`schema.prisma:817-882`）

- 删除即复制：整行列复制 + 删除元数据四件套 `deleted_at/deleted_by/deleted_by_api_key/litellm_changed_by`（870-873）。`litellm_changed_by` 来自 `litellm-changed-by` 请求头——允许上游网关传递真实操作者。
- 七条索引（token、deleted_at、user_id、team_id、organization_id、key_alias、created_at）全按审计检索形态建（875-881）。
- 判断：影子表方案的索引比活表还全，说明它的读者是「查账的人」不是「鉴权路径」——两类表的索引设计应分开做。

### LiteLLM_EndUserTable（`schema.prisma:884-897`）

- 主键 `user_id` 无默认——即调用方传进来的外部 id，不生成。`spend/spend_reset_window` 内联；`allowed_model_region` 强制数据驻留、`default_model` 兜底；`blocked` 封禁。
- `budget_id/object_permission_id` 复用预算与能力包。
- 判断：主键直接用外部 id 是「终端用户表」的正确选择——网关不需要为终端用户生成标识，但要警惕外部 id 的大小写/格式漂移。

### LiteLLM_VerifiedSubject / LiteLLM_SSOIdentityAssertion（`schema.prisma:332-349,707-714`）

- VerifiedSubject 列清单（改写）：`subject_id`（UUID 主键）、`issuer/tenant_id/oid`（外部身份三元组）、`kind`（默认 human，预留机器主体）、`user_id`（FK CASCADE 到用户表）、`verified_via`（默认 sso_interactive）、`verified_at`。唯一约束 (issuer, tenant_id, oid) 防同一外部身份重复绑定；user_id 单列索引反查「这个用户有哪些已验证身份」。
- SSOIdentityAssertion：列未读。
- 判断：身份绑定表带 `verified_at/verified_via` 是审计友好设计——「什么时候、通过什么方式确认了这个身份」可以回查。

### 鉴权热路径的缓存机制（读侧配套）

- key 对象按哈希 token 缓存 Redis/内存；user/team/membership/org/project 五类对象由预热器**一次 MGET + 一次 DB 查询 + 一次 pipeline 写**补齐，替代逐对象 GET；注释强调预热只是加速，「per-object getters stay the readers and the fallback」，缓存故障不影响判权（`litellm/proxy/auth/auth_object_prefetch.py:1-2`）。
- 团队行缓存 TTL 5 秒（同文件 31 行 `_TEAM_MEMBERSHIP_AUTH_TTL`）——预算判定的最大误差窗口即 TTL。

### LiteLLM_DeprecatedVerificationToken 列清单（改写）

- `id`（UUID 主键）、`token`（旧 key 哈希，unique）、`active_token_id`（新 token 哈希，普通 String 列——**无外键**，新 key 删除时旧行不会级联清理，宽限期行有自己的 revoke_at 生命周期）、`revoke_at`（截止）、`created_at`（`schema.prisma:806-810`）。
- 判断：新旧关联用裸字符串而不是 FK 是有意的——宽限期行的存在不依赖新 key 存活，避免删新 key 时误删尚在宽限内的旧 key 映射；代价是 active_token_id 可能指向已删除的 key，读取方要接受悬挂。

### key 与预算对象的两种联动

- 内联列路径：`max_budget/budget_duration/budget_reset_at/budget_limits` 直接在 key 行上——单 key 独立预算，判读零 join（`schema.prisma:739-744,764`）。
- 共享对象路径：`budget_id` 指向 BudgetTable——多 key/多主体共享一份预算与限速（750,765-766）。
- 判断：两条路径让「这个 key 用自己的额度还是团队的池子」成为数据而不是代码分支；但内联列与 budget_id 同时填时的优先级必须在读取侧有唯一定义（本快照未读到该优先级代码，进未核实）。

### VerificationToken 的其余能力列（`schema.prisma:725-746`）

- `aliases/config/router_settings` 三个 Json：key 级模型别名、自由配置、路由覆写——网关行为的三层可覆写点全部内联在 key 上（725-727）。
- `allowed_cache_controls/allowed_routes/key_type/policies/access_group_ids` 五个 String[]（742-746）：缓存控制白名单、路由白名单、key 类型、策略挂载、访问组——「这把 key 能走哪些通道」拆成平铺数组，鉴权时对调用路由做成员判断即可。
- `model_spend/model_max_budget Json`（747-748）：每模型的花费与上限字典，与全局 max_budget 并行——预算既可整体也可按模型。
- `budget_fallbacks Json`（749）：超预算时的降级配置——预算系统的「超了怎么办」也建模成数据。

## 4. 状态机与不变量

- key 生命周期：active →（轮换）Deprecated 行挂宽限 → 到期失效；删除 → Deleted 副本。不变量：**删除不丢账**——spend/total_spend 随整行进入副本表。
- 预算重置不变量：`budget_reset_at` 到点后 spend 清零、reset_at 推进；扫描靠 (budget_reset_at, expires) 索引。spend 与 total_spend 的差值即「本周期已花」。
- JWT 映射不变量：一条 claim 值在一个 issuer 下只映射一把 key（唯一约束）；is_active=false 的映射不参与鉴权。
- 鉴权缓存一致性：key/team/membership 对象进 Redis/内存缓存，团队行 TTL 5 秒（`litellm/proxy/auth/auth_object_prefetch.py:31`）——预算判定接受最多一个 TTL 的误差。

## 5. 典型查询与支撑索引

| 查询 | 索引/机制 | 证据 |
| --- | --- | --- |
| 鉴权按 token 找 key | 主键点查（哈希 token） | `schema.prisma:717`；`user_api_key_auth.py:48-53` |
| 用户名下 key 列表（排除指定团队） | (user_id, team_id) | `schema.prisma:771-773` |
| 团队 key 列表 | (team_id) | `schema.prisma:775-776` |
| 预算到期重置扫描 | (budget_reset_at, expires) | `schema.prisma:778-779` |
| JWT claim 映射解析 | 四列含 is_active 索引 | `schema.prisma:800-801` |
| 旧 key 宽限期判定 | unique(token) + (token, revoke_at) | `schema.prisma:812-813` |
| 审计：谁删了哪把 key | (deleted_at)/(user_id)/(key_alias) | `schema.prisma:875-881` |
| 终端用户预算检查 | 主键点查 | `schema.prisma:885` |
| SSO 身份绑定/反查 | unique(issuer, tenant_id, oid) / user_id 索引 | `schema.prisma:345-347` |
| 旧 key 到期清理扫描 | (revoke_at) 索引 | `schema.prisma:814` |
| 删除审计按归属检索 | (user_id)/(team_id)/(organization_id) 索引 | `schema.prisma:875-881` |
| 鉴权对象预热 | 一次 MGET + 一次 DB 查 + pipeline 写 | `auth_object_prefetch.py:1-2` |
| 闲置 key 治理 | last_active 列（无索引，管理面低频） | `schema.prisma:758` |
| JWT claim 举例 | jwt_claim_name 如 sub/email | `schema.prisma:788` |
| 按模型预算判读 | model_max_budget Json（应用层解析） | `schema.prisma:747-748` |
| 超预算降级 | budget_fallbacks Json | `schema.prisma:749` |
| 按类型筛 key | key_type 列（无专索引，管理面低频） | `schema.prisma:744` |
| key 策略挂载读取 | policies / access_group_ids 数组列 | `schema.prisma:745-746` |
| 每模型预算判读 | model_spend / model_max_budget Json 解析 | `schema.prisma:747-748` |
| 已验证主体反查用户 | VerifiedSubject user_id 索引 | `schema.prisma:348` |
| 轮换到期清理扫描 | (revoke_at) 单列索引 | `schema.prisma:814` |
| key 删除审计按操作者 | deleted_by_api_key 列（无专索引） | `schema.prisma:872` |
| key 按归属组织审计 | (organization_id) 索引 | `schema.prisma:879` |

## 6. 取舍与坑

1. **Key 即配置宽表**换来鉴权一跳完成，代价是列多且多层重复（key/team/user 都有预算限速列）——覆盖优先级必须在代码里唯一确定，文档化，否则排查「为什么没限住」会很痛苦。
2. **token 哈希入库**意味着明文只出现一次（创建响应），丢了只能轮换；调用方排障要靠 `key_alias`/`key_name`/尾码，不要试图「找回 token」。
3. **轮换宽限表**依赖应用层同步写两行；两行写入的事务性未在 schema 层表达（未读到写路径），照搬时要包事务。
4. **审计影子表**让 schema 翻倍；如果只关心「花费历史」，把 spend 汇总进一张小表更省——本项目选择全列复制是为了保留配置现场。
5. **issuer 非空**的注释是 Postgres NULL 唯一语义的最佳教材；同语义在 Dify offload 表里被反向利用（NULL 可多行当 GC 队列），对照读更有收获。
6. 审计索引 7 条在删除量大的部署会产生可观写放大——影子表只增不改，索引多几个尚可接受，但不要再加。
7. **双 ID（token 主键 + key_id UUID）**：token 做主键服务鉴权，UUID key_id 做对外引用（日志、审计、关联表 FK 不暴露哈希值）——两个标识各服务一个受众，是凭据表的通用安全设计。
8. **`soft_budget_cooldown` 落 key 行**（`schema.prisma:720`）：告警冷却状态是热路径的一部分（每次调用都可能判断是否该告警），放独立表反而引入 join；判断：跟随判权对象的瞬态状态就放判权表上，别追求「状态归状态表」的洁癖。
9. **代理连接也走 token 认证**：`litellm/proxy/db/token_auth.py:1-6`——连 Postgres 本身的密码都用 IAM/Entra 短期令牌（startup 签发、到期前重签），密钥的时效思想贯穿到基础设施凭证。
10. **预算窗口不在 key 表上滚动**：key 行的 spend 只承担「周期清零」口径，分钟级滚动在 BudgetWindowSpend 表——同一个「预算」概念按时间尺度拆到两张表，避免一张表既做长周期又做短窗口。
11. **key_name 是自动命名**：生成的 key 带 `key_name`（如 sk-…哈希前缀形态，列注释见 `schema.prisma:718`），人工可读的 `key_alias` 另立——机器标识与人类标识分离，排障靠 alias 不靠哈希。
12. **过期与重置是两个维度**：`expires` 管凭证有效期（到点整把失效），`budget_reset_at` 管预算周期（到点清计数）——两者独立推进，复合索引 (budget_reset_at, expires) 同时服务两个扫描。

## 来源

- [1] [oss] BerriAI/litellm @ commit `8a9378c`，快照经 GitHub tarball 获取；许可证见快照 `LICENSE`（MIT，enterprise 目录除外）。

## 未核实

- 鉴权主流程 `litellm/proxy/auth/user_api_key_auth.py`（2600+ 行）只核对了哈希入口与缓存 import，判权优先级完整链路未通读。
- key 轮换与删除的写路径（事务边界）。
- 内联预算列与 budget_id 同时填写时的覆盖优先级。
- `LiteLLM_SSOIdentityAssertion` 的列级设计。
- 轮换宽限期内 Deprecated 行与新行的预算合并方式（旧 key 的 spend 归属）。
