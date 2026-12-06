# 子域深读：open-ai-canvas 的 MCP 连接与外部工具（市场模板 / 连接 / 授权 / 回执 / 存储账本）

> 基线：ddcat-ai/open-ai-canvas @ 037b5833（MIT；本地完整克隆）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

> 本子域每张表的全部字段（列、Go 类型、类型标签、约束与索引）见 [schema/mcp.md](schema/mcp.md)。

## 1. 子域要解决的业务问题

云端 Agent 要通过远端 MCP 服务读写外部系统：查 GitHub、读飞书文档、检索选题资料、找素材。这等于把三样不受自己控制的东西接进产品——别人的服务器、别人的凭据、由模型决定的调用参数。表结构要回答五个问题：

- **凭据放哪，谁能用**：个人连接的凭据归本人；平台连接的凭据由管理员维护，谁能用必须逐个点名。能配置，不等于能用。
- **模型看到的和实际执行的是不是同一个**：模型列出工具、等用户审批、再执行，中间隔着时间；这期间配置、授权、启停都可能变。
- **外部副作用怎么不重复**：调用超时不等于没执行；重发一次可能在外部系统做两遍。
- **这些数据怎么不撑爆库**：工具定义、加密凭据、每次调用的回执都按用户累积。
- **升级时旧授权怎么办**：规则收紧之后，存量连接是沿用旧状态，还是全部回到未授权。

项目的答案分两层。**表**是五张：`mcp_server_templates`（市场条目，只有参数定义、没有凭据）、`mcp_connections`（个人或平台连接，凭据整包加密）、`mcp_connection_grants`（平台连接点名授权给谁）、`mcp_tool_executions`（每次外部调用的回执）、`mcp_storage_usages`（每用户的字节预算）[1]。**约束**多数不在表上——五张表之间没有外键，表上只有主键和单列索引，唯一的复合约束是授权表的联合主键；其余规则全部由领域包 `backend/internal/integrations/mcp/` 里的事务和条件更新保证[3][4]。

这五张表分两次落地。提交 `00acd7ed`（2026-11-11）随「受控外部连接」建了模板、连接、回执三张表（迁移 v100）；两天后的 `7269469b`（2026-11-13，「加强用户授权、出站校验与调用额度」）补了授权表、存储账本和工具参数策略，并用迁移 v103 把全部存量连接重置回未检测状态[2][9]。

## 2. 实体与关系

```mermaid
erDiagram
    MCPServerTemplate ||--o{ MCPConnection : "template_id（可空）"
    MCPConnection ||--o{ MCPConnectionGrant : "平台连接点名授权"
    MCPConnection ||--o{ MCPToolExecution : "connection_id"
    CloudAgentExecution ||--o{ MCPToolExecution : "run_id"
    User ||--o{ MCPStorageUsage : "user_id 主键"
```

图中每条连线在数据库里都只是一个带普通索引的 ID 列，没有外键（`backend/internal/model/models_mcp.go:16-18`、`:37-40`、`:51-53`）[1]。读到的理由有两条：

- **回执要活得比连接久。** 连接被停用或删除后，已完成的回执仍要能重放，且「不会再次访问外部服务」；所以 `mcp_tool_executions.connection_id` 不能对连接做级联（`docs/content/docs/backend/agent-mcp.mdx:100`）[7]。
- **授权是整组替换的。** 保存连接时先删后插（`backend/internal/repository/mcp.go:289-299`），删连接时显式删授权（`:222`）[3]。

与 Agent 的衔接靠 `run_id`。`Call` 拿到的运行 ID 是 `state.RuntimeRunID`（`backend/internal/app/cloud_agent_tools_mcp.go:67`）；按 [agent-runtime](agent-runtime.md) 的拆解，它就是 `operation = cloud_agent` 载体任务的 ID[6]。MCP 在 Agent 的工具策略表里登记为两个工具：`mcp_list_tools` 是读，`mcp_call_tool` 是写且必须审批，两者都在数据库事务之外执行（`backend/internal/agent/tool/policy.go:152-153`、`:209-210`）[6]。

## 3. 每张表的非显然列、约束与索引

常规列（主键、`created_at`、`updated_at`）略。

### `mcp_server_templates`：只定义，不授权

- `definition`：一段 JSON，含名称、说明、主页、传输方式、默认地址、请求头模板和参数定义（`backend/internal/database/migration_mcp.go:29-37`）[2]。参数分 `string` 与 `secret` 两类，密钥参数不许有默认值；请求头用 `{{参数名}}` 占位，除少数公开的协议头外必须引用 `secret` 参数——「不能在市场模板中填写凭证」（`config.go:146-148`、`:162-174`）[4]。
- `published`：下架后，用户装的同类连接在列工具时被跳过、在执行时被拒（`execution.go:45-53`、`:109-117`）[4]。
- `id` 是人写的固定字符串（如 `builtin-github`），迁移按 ID「有则跳过」地补种，重复执行不会改写管理员改过的内容（`backend/internal/database/migration_mcp.go:20`、`:64`）[2]。

迁移里对这张表的定位一句话说清：「这些是可安装的配置模板，不是预先授权的服务；连接必须先配置、检测、授工具才能用」（`backend/internal/database/migration_mcp.go:14-15`）[2]。

### `mcp_connections`：一行放完配置、快照和授权

这是子域里最宽的表，几组列各管一件事：

- `scope` + `user_id`：`user` 是个人连接，`platform` 是平台连接；新建时两种都把创建它的账号记在 `user_id`（`service.go:195-198`、`:203`）[4]。
- `parameters_ciphertext`：全部参数（含密钥）序列化成一个 JSON 再整体加密，标签 `json:"-"` 保证它不出现在响应里（`backend/internal/model/models_mcp.go:22`；`service.go:271-276`）[1][4]。编辑时密钥留空表示保留原值（`config.go:251-256`）[4]。
- `tools_json` 与 `tools_summary_json`：前者是检测得到的完整工具定义（含参数 Schema），后者是有界摘要；列表查询用 `Omit("tools_json")` 只取摘要（`backend/internal/repository/mcp.go:114`）[3]。
- `allowed_tools_json`：允许 Agent 调用的工具名，必须来自最近一次检测结果，保存时排序（`service.go:254-260`、`:267`）[4]。
- `allowed_user_ids_json` 与 `tool_policies_json`：仅平台连接使用，分别是点名授权的用户（最多 100 个）和每个工具的参数约束（`access.go:43-45`）[4]。个人连接提交这两项直接被拒（`access.go:36-42`）[4]。
- `revision`：每次更新、重新检测、模板变更、迁移重置都加一，更新用 `WHERE revision = 期望值` 守卫（`backend/internal/repository/mcp.go:185-204`）[3]。
- `last_test_at`：为空表示从未检测成功；启用和执行都要求它非空（`execution.go:39-41`；`service.go:261-263`）[4]。

### `mcp_connection_grants`：复合主键就是规则

主键 `(connection_id, user_id)`，另有 `user_id` 单列索引，供「这个用户能用哪些平台连接」的子查询使用（`backend/internal/model/models_mcp.go:37-40`）[1]。模型上方的注释就是它的存在理由：「平台凭据只有被显式授权的用户可以使用；管理权限不隐含执行权限」（`:35-36`）[1]。

### `mcp_tool_executions`：回执即幂等键

- `id`（64 位十六进制）：`SHA-256(用户 ID \x00 运行 ID \x00 调用 ID)`，由三个标识确定性地算出，所以「同一个调用」天然落到同一行（`execution.go:228-229`）[4]。
- `fingerprint`（64 位十六进制）：调用内容的 `SHA-256`，输入是连接 ID、连接版本号、工具名和实参（`execution.go:19-24`、`:223-227`）[4]。表里不存实参原文。
- `status`：`running` / `completed` / `uncertain` / `expired`。
- `result_json`：脱敏后的结果，上限 48 KiB；过期后被清空。
- `run_id`、`connection_id`、`user_id` 各有单列索引，无外键。

模型注释：「回执在外部 IO 之前领取；被打断的调用绝不自动重发——远端可能已经执行了」（`backend/internal/model/models_mcp.go:47-48`）[1]。

### `mcp_storage_usages`：一个计数器，不是流水

主键 `user_id`，只有一列 `bytes`。它不是逐笔的账本，而是「当前占用」的计数：没有明细行，随时可以从来源表重新量出来（见第 4 节）。每用户上限 64 MiB，是代码里的常量（`backend/internal/repository/mcp_quota.go:14`）[3]。

## 4. 状态机与不变量

### 连接：保存 → 检测 → 授权 → 启用

1. **保存。** 新连接默认停用、没有任何工具授权。地址、传输方式、模板、参数任一变化，就清空工具快照和授权、作废 `last_test_at`，并拒绝带着启用状态或工具清单保存（`service.go:236-242`）[4]。换了地址或模板，旧参数一概不带过去——「绝不把凭据隐式转给另一台服务器或另一个模板」（`service.go:223-226`）[4]。
2. **检测。** 工具快照的唯一来源。流程是「只读快照里取配置 → 事务外联网发现 → 事务内落快照」（`service.go:309-318`、`:329`、`:354-369`）[4]。检测失败时直接返回，连接保持原状；检测成功则一律把授权清单清空、工具策略归零、连接置为停用——不管这次发现的工具和上次是否一样，注释写明原因：远端可能在同名工具下换了 Schema（`service.go:344-352`）[4]。
3. **授权。** 从检测结果里勾选工具；平台连接还要点名用户，并给每个已授权的工具配参数 Schema（`access.go:65-67`、`:88-94`）[4]。
4. **启用。** 要求检测过且至少选了一个工具（`service.go:261-263`）[4]。

两个方向相反的写路径也在这张表上交汇：

- **模板变更。** 管理员改模板时，在同一事务里锁模板、按 `user_id, id` 顺序列出全部已安装连接、下线并清空这些连接的参数密文、升版本号，再按用户退还字节（`backend/internal/repository/mcp.go:53-90`）[3]。注释：「模板绝不能把一个已安装的密钥重新解释成公开文本」——如果模板把某个参数从 `secret` 改成普通文本，旧值就会被回显（`:70-71`）[3]。
- **参数变更但不换目标。** 密钥留空，保留原值（见第 3 节）。

### 回执：running → completed / uncertain → expired

```
（不存在） --领取--> running --调用返回--> completed（可重放）
                          |                --> uncertain（不可重放，需人工核对）
                          |                       |
                          +--早于给定时间点，由维护任务--> expired（保留 id 与指纹，清空结果）
```

- **领取。** `INSERT … ON CONFLICT DO NOTHING`。插入成功才算领到，同时把这条回执的字节计入存储账本；冲突则读出已有回执返回（`backend/internal/repository/mcp.go:228-241`）[3]。
- **完成。** 条件更新 `WHERE status = 'running'`，更新到 0 行说明回执已被别人改过，直接报错（`backend/internal/repository/mcp.go:270-277`）[3]。
- **不确定。** 调用返回错误时状态记 `uncertain`，结果体是一句给模型看的说明——「请先在外部服务核对；此调用不会自动重试」（`execution.go:305-309`）[4]。
- **重放规则。** 指纹相同且 `completed` 才返回保存的结果；指纹不同是 409「调用标识已被不同参数使用」；非 `completed` 是 409「已阻止重复执行；请先在外部服务核对」（`execution.go:164-175`）[4]。
- **换调用 ID 也重试不了。** 准入前会查「同一用户、同一运行、同一指纹、不同回执 ID、状态不是 completed」有没有记录，有就拒绝（`backend/internal/repository/mcp.go:249-255`；`execution.go:282-288`）[3][4]。
- **过期。** `PruneMCPExecutionResults` 把更新时间早于调用方给定时间点的 `completed` / `uncertain` 回执改成 `expired` 并清空 `result_json`。注释：「过期回执保留 id 与指纹，旧的外部副作用在结果体被清掉之后也不会被再执行一次」（`backend/internal/repository/mcp_quota.go:118-154`）[3]。**这个函数在本快照里没有生产调用方**：全后端（不含测试）只命中它的定义，也没有任何删除回执的代码路径。

### 准入事务：一个短事务冻结一切

`Call` 是整个子域的核心（`execution.go:216-329`）[4]。函数上方的注释就是它的规格：「在一个短数据库事务里准入一个外部动作：锁住运行、校验已持久化的审批、冻结配置、领取回执，然后提交。之后的撤销或取消撤销不了已准入的外部动作。网络 IO 永不持有数据库锁」（`:212-215`）。

事务内按固定顺序执行：

| 步骤 | 做什么 | 行号 |
| --- | --- | --- |
| 1 | 锁住 Agent 运行行，同时校验归属 | `:250-256` |
| 2 | 再查一次回执；别的调用 ID 并发发同一个操作时在这里串行 | `:257-264` |
| 3 | 调用方传入的审批回调：对着锁住的检查点复核 | `:265-267` |
| 4 | 锁存储账本 → 锁连接（内部先锁模板） | `:268-273` |
| 5 | 在锁下重新鉴权、解密配置 | `:274-281` |
| 6 | 查同一指纹有没有未确认的回执 | `:282-288` |
| 7 | 领取回执 | `:289-295` |

事务提交之后才联网（`:304`），拿到结果先脱敏再落回执（`:310-324`）。

三处细节值得单独记：

- **调用带着连接的版本号。** 鉴权发现版本不符就返回 409「配置或授权已变化，请重新读取工具并确认」（`:42-44`）——防的是「模型看到工具清单之后、执行之前，配置被换掉」。
- **已完成的回执先于鉴权。** 进入 `Call` 先按 ID 查回执，查到就等待或重放已有的那条（别的后端实例正在执行时最多等两分钟），不再检查连接是否还在、是否启用：「一个已完成的效果，在撤销或删除之后仍然可重放」（`:230-235`；等待逻辑在 `:178-210`）。
- **审批回调复核的是锁住的持久状态**，不是调用方手里的快照：运行状态必须是 `running` 或 `queued`，审批必须仍针对这一次调用——调用 ID、参数等价、调用哈希三项都要对上（`backend/internal/app/cloud_agent_tools_mcp.go:67-81`）；只读模式下永不执行外部调用（`:84-88`）[6]。

### 锁顺序

仓储里有一条写进注释的全局约定：「调用准入按 Agent 运行 → MCP 配额 → 模板 → 连接的顺序加锁。模板编辑只按模板 → 连接，且只减少用量；取消只需要 Agent 行。网络 IO 期间不持锁」（`backend/internal/repository/mcp.go:131-133`）[3]。保存连接的顺序是配额 → 平台配额 → 模板（`service.go:172-186`），检测是配额 → 模板（`:354-362`）[4]。

行锁的写法是为了兼容 SQLite：用一次「空写」`UPDATE … SET updated_at = updated_at` 代替 `SELECT … FOR UPDATE`，注释写明「空写在 SQLite 上也会加锁」（`backend/internal/repository/mcp.go:22-31`）[3]。锁连接时先读出模板 ID、锁模板、再空写连接、再读一次核对模板 ID 没变，变了就报冲突（`:134-160`）[3]。

需要联网的校验放在拿锁之前：URL 校验要解析 DNS，注释要求它「必须在拿数据库锁之前完成」（`service.go:159-162`）[4]。

### 存储账本

一个很小的「计数器 + 成本函数 + 增量更新」封装，全部在 `mcp_quota.go`[3]：

- **成本函数。** 一条连接的基础开销 1 KiB（平台连接 32 KiB，注释说明其中包含最多 100 个授权 ID），加上各文本列的长度；一条回执 1 KiB 加结果长度。**状态为 `running` 的回执按 48 KiB 预留**——调用前就把最坏情况的结果空间占住（`mcp_quota.go:51-66`）。
- **增量更新。** 一条带条件的 `UPDATE … SET bytes = bytes + delta WHERE user_id = ? AND bytes + delta >= 0 AND bytes + delta <= 上限`，更新到 0 行即超额（`:68-84`）。检查和扣减在同一条语句里完成，没有「先读后写」的竞态。
- **懒初始化。** 账本行不存在时，用同一套成本函数从来源表重新量一遍再插入：「首次变更时为存量数据建账，之后的变更走增量」（`:30-49`、`:95-116`）。
- **跨库 advisory 锁。** PostgreSQL 用 `pg_advisory_xact_lock`，SQLite 用一条影响 0 行的 `UPDATE` 取写锁（`:19-28`）。

同一套字节公式在迁移 v103 里用 SQL 又写了一遍，用来给升级时的存量数据建账（`backend/internal/database/migration_mcp_security.go:23-36`）[2]。

### 不变量清单

| 不变量 | 由谁保证 | 钉住它的测试 |
| --- | --- | --- |
| 市场条目不含凭据；请求头必须引用 `secret` 参数 | `config.go:137-184` | `TestMCPMarketCustomAuthHeadersRequireSecretParameters` |
| 模板把密钥改判为明文时，已安装的凭据被清空 | `repository/mcp.go:70-78` | `TestMCPTemplateSecretReclassificationClearsInstalledCredentials` |
| 平台凭据只能被点名的用户使用，审批通过也不能替代 | `access.go:16-33` | `TestMCPPlatformGrantAndArgumentPolicyAreIndependentOfApproval` |
| 调用时的配置版本必须等于列工具时的版本 | `execution.go:42-44` | `TestMCPExecutionRevalidatesOwnerRevisionGrantAndSchema` |
| 伪造或过期的审批不触网即被拒 | `cloud_agent_tools_mcp.go:67-81` | `TestMCPAdmissionRejectsForgedOrStaleApprovalWithoutExternalIO` |
| 准入后的调用在外部 IO 之前释放数据库锁 | `execution.go:249-304` | `TestMCPAdmittedCallReleasesDatabaseLocksBeforeExternalIO` |
| 结果不确定时不自动重试 | `execution.go:282-288`、`:305-309` | `TestMCPUncertainExternalResultIsNotRetried` |
| 协调器不可用时不领取副作用 | `admission.go:12-14` | `TestMCPCallLimitsAndCoordinatorFailureDoNotClaimEffects` |
| 凭据不跨域转发 | `client.go:48-59` | `TestMCPTransportDoesNotForwardCredentialsAcrossOrigins` |
| MCP 出站不继承模型上游白名单 | `outbound/mcp.go:16-27` | `TestMCPPrivateEgressDoesNotInheritModelAllowlist` |
| 升级 v103 停用旧连接但保留回执 | `migration_mcp_security.go:16-22` | `TestMCPSecurityMigrationRevokesLegacyConnectionsAndKeepsReceipts` |

测试名取自各测试文件，只读了名字，未运行[8]。

## 5. 典型查询与支撑它的索引

| 查询 | 形状 | 依赖的索引 |
| --- | --- | --- |
| 列出某用户可用的连接 | `WHERE (scope='user' AND user_id=?) OR (scope='platform' AND enabled AND id IN (SELECT connection_id FROM mcp_connection_grants WHERE user_id=?))`，按 `scope, created_at, id` 排序，不取 `tools_json`（`backend/internal/repository/mcp.go:112-123`）[3] | `mcp_connections(user_id)`、`(scope)`、`(enabled)`；`mcp_connection_grants(user_id)` |
| 按键重放回执 | `WHERE id = ? AND user_id = ?`（`:243-247`） | 主键 |
| 同一操作有无未确认回执 | `WHERE user_id=? AND run_id=? AND fingerprint=? AND id<>? AND status<>'completed'`（`:249-255`） | `user_id`、`run_id` 单列索引；`fingerprint` 无索引，靠前两列收窄 |
| 模板能否删除、模板变更影响谁 | `WHERE template_id = ?`（`:59`、`:98`） | `mcp_connections(template_id)` |
| 裁剪到期回执 | `WHERE status IN (…) AND updated_at < ? ORDER BY updated_at, id LIMIT n`（`backend/internal/repository/mcp_quota.go:123`） | 无对应索引 |
| 读写用户预算 | 主键行上的条件更新（`:68-84`） | `mcp_storage_usages(user_id)` 主键 |

索引均按模型标签读出，都是单列索引。判断：裁剪查询目前没有生产调用方，接上之前要先补 `(status, updated_at)` 索引，否则每次维护都是全表扫描。

## 6. 取舍与坑

- **约束放事务里，不放表上。** 无外键换来两件事：回执能活得比连接久（重放不依赖连接存在），升级时可以整表重置而不触发级联。代价是引用完整性全靠领域包自觉——删连接时要记得删授权（`backend/internal/repository/mcp.go:222`）[3]。判断：团队小、写路径都收在一个包里时可行；如果别的服务也要写这几张表，就该把能上表的约束（比如 `scope` 的取值）补回数据库。
- **v103 的全量重置是「安全默认」的代价样本。** 升级会停用全部旧连接，包括个人连接，用户须重新检测和授权；凭据与回执保留以便对账（`docs/content/docs/backend/backend-database.mdx:117`）[7]。理由是旧安装没有授权隔离，存量状态不可信。照搬前要想清楚：你的用户能不能接受升级后全部重配。
- **回执的清理还没接线。** 裁剪函数写了、注释写了、文档也写了「维护程序若裁剪必须保留指纹和 `expired` 标记」（`docs/content/docs/backend/agent-mcp.mdx:120`）[7]，但没有生产调用方，也没有删除回执的接口。账本超额的报错文案是「请清理记录或减少连接」（`backend/internal/repository/mcp_quota.go:17`）[3]，而用户实际能做的只有删连接。判断：回执是目前只增不减的数据，64 MiB 对单个用户很宽裕，但产品化之前需要把维护任务接上，或者给用户一个清理调用记录的入口。
- **「不确定」是一等状态，不是失败的子类。** 超时、断线、回执保存失败都归为 `uncertain`，对模型报 `external_result_uncertain` 且 `retryable: false`（`backend/internal/app/cloud_agent_tool_error_class.go:29`；`docs/content/docs/backend/agent-mcp.mdx:101`）[6][7]，即使这个错误在别的工具看来只是可重试的超时。做支付、发消息、调外部写接口的系统都适用：把「不知道成没成」单独建状态，并禁止自动重发。
- **字节公式有四份。** 运行时用的 Go 两份（`MCPConnectionStorageBytes`、`mcpExecutionStorageBytes`），SQL 两份（迁移 v103 的建账语句、懒初始化用的 `mcpMeasuredBytes`）。判断：这是最容易漂移的地方——改了成本规则却没同步迁移，懒初始化量出来的数和增量累出来的数就会不一致。想抄这个设计，先把公式收敛到一处。
- **运行中的回执按 48 KiB 预留。** 这解决了「领取时账本够用、写结果时不够」的尴尬：回执一旦领出就必须能写下结果，否则又是一个「不确定」。代价是并发中的调用会提前占满账本。值得照搬。
- **管理员负担是实打实的。** 平台连接启用前必须点名用户，每个授权工具都必须手写参数 Schema，系统不会自动生成 `{"type":"object"}` 这种全放行的策略（`docs/content/docs/backend/agent-mcp.mdx:88`）[7]。这是把安全放在便利前面的选择；连接和工具很多时，要接受它的运维成本，或者只让用户装个人连接。
- **只支持远端 HTTP。** 传输方式只有 Streamable HTTP 和 SSE（`config.go:84-89`）[4]，不在服务器上执行用户的命令；出站单独一套策略——必须 HTTPS、不用环境代理、拨号时重新解析并连已校验的 IP、拒绝重定向（`backend/internal/outbound/mcp.go:46-88`）[5]。需要本地 MCP 进程或自动 OAuth 登录的产品，这套表结构可以复用，这部分策略得重做。

## 来源

- [1] [oss] ddcat-ai/open-ai-canvas（MIT），commit `037b58332f972d37f3d37f5ac29c629d664079d4`：模型 `backend/internal/model/models_mcp.go`（五张表逐列）；注册表 `backend/internal/database/schema.go:39-43`。
- [2] [oss] 同 commit：迁移 `backend/internal/database/migrations.go:353`（v100）、`:370`（v103）、`:448`（v119）；`backend/internal/database/migration_mcp.go`、`migration_mcp_security.go`。
- [3] [oss] 同 commit：仓储 `backend/internal/repository/mcp.go`（313 行）、`mcp_quota.go`（154 行）。
- [4] [oss] 同 commit：领域包 `backend/internal/integrations/mcp/` 的 `execution.go`、`access.go`、`admission.go`、`service.go`、`config.go`、`client.go`、`sanitize.go`。文中省略目录的 `execution.go`、`access.go`、`service.go`、`config.go`、`client.go` 均指此目录。
- [5] [oss] 同 commit：出站防护 `backend/internal/outbound/mcp.go`。
- [6] [oss] 同 commit：应用层 `backend/internal/app/mcp.go`、Agent 接入 `backend/internal/app/cloud_agent_tools_mcp.go`、工具策略 `backend/internal/agent/tool/policy.go`、错误分类 `backend/internal/app/cloud_agent_tool_error_class.go`、路由 `backend/internal/handler/mcp.go`。
- [7] [doc] 项目文档：`docs/content/docs/backend/agent-mcp.mdx`（160 行）；`docs/content/docs/backend/backend-database.mdx:50-52`、`:104-121`、`:143-151`。
- [8] [oss] 同 commit 的测试，只读了测试名：`backend/internal/app/cloud_agent_mcp_test.go`、`cloud_agent_mcp_security_test.go`、`cloud_agent_mcp_admission_test.go`，`backend/internal/database/migration_mcp_test.go`、`migration_mcp_security_test.go`，`backend/internal/repository/mcp_quota_test.go`，`backend/internal/outbound/mcp_test.go`，`backend/internal/integrations/mcp/client_test.go`。
- [9] [exp] 提交历史：在仓库根执行 `git log --format='%h %ad %s' --date=short -- backend/internal/database/migration_mcp.go backend/internal/database/migration_mcp_security.go`，得到 `00acd7ed`（2026-11-11）、`7269469b`（2026-11-13）、`ecdd1eba`（2026-11-23）三个提交。

## 未核实

- 所有测试只读了函数名，没有运行，也没有读断言；「钉住它的测试」一列是按名字对上的。
- 索引只按模型标签读出，没有在 SQLite 或 PostgreSQL 上核对实际生成的索引名与 DDL。
- `platform.Coordinator` 的限流与并发槽实现（`Allow`、`Acquire`）未读，本文只引用了调用处的参数。
- 前端（Agent 设置页、管理后台的 MCP 管理）如何消费这些接口未读。
- `backend/internal/auth/libtv_mcp.go` 是另一处内置的 MCP 客户端，它与这五张表的关系未读。
- 是否有别的路径改动回执表：按模型类型和表名在全后端检索未发现，但没有逐个读 Agent 的维护任务。
- `agent_storage_usages`（迁移 v104）是同批加的姊妹账本，本文未展开，见 [agent-runtime](agent-runtime.md)。

链回卡片：[ai-workbench-open-ai-canvas](../../cards/ai-workbench-open-ai-canvas.md)；全景见 [object-map](object-map.md)。发起调用的 Agent 运行时（检查点、审批、事件日志）在 [agent-runtime](agent-runtime.md)；载体任务的任务状态、租约与计费在 [async-tasks](async-tasks.md)；同为「先占位、再对外、后落账」的计费写法在 [credits-and-billing](credits-and-billing.md)。
