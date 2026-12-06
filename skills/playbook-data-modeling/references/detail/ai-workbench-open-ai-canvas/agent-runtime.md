# 子域深读：open-ai-canvas 的云端 Agent（执行检查点 / 事件日志 / 画布变更 / 记忆 / MCP / 存储账本）

> 基线：ddcat-ai/open-ai-canvas @ 037b5833（MIT；本地完整克隆）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

> 本子域每张表的全部字段（列、Go 类型、类型标签、约束与索引）见 [schema/agent-runtime.md](schema/agent-runtime.md)。

## 1. 子域要解决的业务问题

云端 Agent 在服务端跑多轮模型循环：调工具、改画布、提交生成任务、等用户审批，全程不依赖浏览器在线。建模要回答五个问题：

- **长循环怎么容错**：进程重启、SSE 断线、模型超时后，这一轮对话必须能从持久状态继续，而不是重跑（重跑意味着重复扣费）。
- **Agent 的产出怎么落库**：Agent 能改画布，但绝不能绕过用户视角直接改——用户必须能审查、能撤销、能拒绝。
- **多用户边界在哪**：执行记录、记忆、MCP 凭据、工具回执全部按用户隔离；平台级凭据即使创建者或管理员也不能用自己的身份隐式执行。
- **历史无限增长怎么办**：事件日志和会话正文会吃满数据库，必须有热/冷分层与账本化限额，且限额要跨实例一致。
- **外部副作用怎么不重复**：MCP 工具调用外部服务，「超时了但不知道成没成功」时绝不能自动重发。

这个项目的结构答案是：每轮 Agent 是一张 `tasks` 表里的载体任务（`operation = cloud_agent`，任务 ID 即执行 ID），复用任务准入、计费与队列；真正的编排状态在 `cloud_agent_executions` 的检查点里，事件与消息拆成 append-only 明细与可压缩正文两张表；对画布的每次修改记一条可撤销凭据；记忆与 MCP 各有一套「提案/审批」或「回执/指纹」状态机。

## 2. 实体与关系

```mermaid
erDiagram
    Task ||--|| CloudAgentExecution : "任务 ID 即运行 ID"
    CloudAgentExecution ||--o{ CloudAgentEventRecord : "append-only 事件"
    CloudAgentExecution ||--o{ CloudAgentMessageRecord : "可压缩消息正文"
    CloudAgentExecution ||--o| CloudAgentPiSession : "原生会话快照"
    CloudAgentExecution ||--o| CloudAgentHistoryArchive : "终态冷归档"
    CloudAgentExecution ||--o{ CloudAgentCanvasMutation : "画布变更凭据"
    CloudAgentExecution ||--o{ CloudAgentResourceLease : "待审批输入引用"
    CloudAgentExecution ||--o{ MCPToolExecution : "工具回执"
    CloudAgentExecution }o--|| CloudAgentExecution : "ParentID 续轮"
    AgentMemoryDocument ||--o{ AgentMemoryDocumentRevision : "每次修改的前后快照"
    MCPConnection ||--o{ MCPConnectionGrant : "平台凭据授权"
    MCPConnection ||--o{ MCPToolExecution : "按连接记回执"
    AgentProfile }o--|| User : "user/project/canvas 三层常驻偏好"
```

载体任务的耦合列：`tasks.agent_execution_ready` 标记执行检查点是否已在同事务建立，模型注释写明「只有 EnsureCloudAgent 在创建执行的事务内设置，普通任务保存不能回写该字段」（`backend/internal/model/models_task.go:10-12`）。`EnsureCloudAgent` 在创建执行行的同一事务里用条件 UPDATE 把它置 true，条件要求执行行确实存在（`backend/internal/repository/cloud_agent.go:142-144`）。标记让「占用查询」只检查未建立执行的根任务，不反复遍历终态历史（文档 `docs/content/docs/backend/backend-database.mdx:509`）。任务表其余结构在 [async-tasks](async-tasks.md) 展开。

续轮是自引用：子轮通过 `ParentID` 挂到父轮，`ConversationID` 与标题从父轮继承，父轮自己的 `ConversationID` 为空时默认等于自身 ID（`cloud_agent.go:91-104`）。

## 3. 每张表的非显然列、约束与索引

### cloud_agent_executions（`backend/internal/model/cloud_agent.go:5-30`）

- `state_json` 是有界控制检查点（技能快照、工具调用、审批、活动子任务、最近一次语义压缩检查点），`revision` 是 CAS 水位，`checkpoint_version` 区分检查点格式（`:10-11`）。
- **控制字段刻意放在正文之外**：`canvas_id`、`active_task_id`、`media_task_id`、`cleanup_pending`、`history_compacted`、`failure_message` 是平铺列，注释写明「即使 transcript 无法解码或保存，控制字段仍可写」（`:19-26`）。迁移 v14 由此能对损坏的旧运行回填取消锚点：解析不出 state_json 就保留根任务并写持久警告，分批游标推进，不阻塞整个部署（`backend/internal/database/migrations.go:1077-1122`）。
- `event_count` / `message_count` 是水位：journal 只允许追加，水位只能涨（不变量见第 4 节）。
- `history_compacted` 为真时读取走归档回退（`cloud_agent.go:171-189`）；`cleanup_pending` 带索引，标记取消/失败运行的收尾待办。
- 运行终态集合是 `completed / failed / cancelled / rejected`（占用统计 SQL 里枚举，`backend/internal/repository/agent_limits.go:48-49`）。

### cloud_agent_event_records / cloud_agent_message_records（`cloud_agent.go:55-72`）

- 事件表主键 `(run_id, sequence)`，append-only，与执行行同事务提交；事件 JSON 只加不改。
- 消息表主键 `(run_id, kind, sequence)`，`kind` 分 `canonical` / `history`：canonical 消息可被压缩裁剪，append-only 的 journal 保留执行回执（`:64-66` 注释）。同一主键 upsert、超出计数的旧行删除（`cloud_agent.go:493-512`）——「transcript 可压缩、journal 永不回改」是这组表的核心分工。
- 读取只载最近 40 条事件窗口（`CloudAgentJournalWindow`，`cloud_agent.go:162-168`）：全量载入会让每次读运行详情和调度器每轮扫描都把整份 journal 拉进内存；更早的事件按 `(run_id, sequence)` 主键 keyset 分页（`:209-211`）。

### cloud_agent_history_archives（`cloud_agent.go:32-42`）

- 终态运行的 gzip 冷归档，主键 `run_id`，带原始/压缩字节数。**刻意不计入热历史配额**（文档 `backend-database.mdx:585`）；删除对话时连同归档删除，任务、画布、素材与账务记录不受影响（`:585`）。读取接口在 `history_compacted` 时按需回退到归档（`cloud_agent.go:171-189`）。

### cloud_agent_pi_sessions（`cloud_agent.go:44-53`）

- Agent runtime（Pi）的原生 JSONL 会话按运行 ID 存一行，Go 把它当不透明快照读写：保存用 `revision` CAS（期望 revision 不匹配即冲突），会话语义归 Pi，控制边界归 Go（`cloud_agent.go:41-79`）。
- 列名直白：`session_jsonl` 就是 JSONL 正文本身，不解析、不建二级索引——检索需求由 Agent 的控制检查点承担，不落在原生会话上。

### cloud_agent_canvas_mutations（`cloud_agent.go:74-91`）

- Agent 每次改画布记一行：前后快照哈希 + `before_json` 前像 + `status`。`has_submitted_task` 标记该步是否提交过计费任务——提交过媒体任务的变更不可自动撤销。
- `before_json` 有 1 MiB 应用层上限：放不进安全前像的变更标 `not_undoable` 而不是截断（`backend/internal/app/cloud_agent_mutation.go:11,72-76`）。
- 查询口径：撤销链只看 `(user_id, canvas_id)` 上 `status IN ('applied','not_undoable')` 的记录（`backend/internal/repository/cloud_agent_resource_lease.go:94,107,119,137`）。

### cloud_agent_resource_leases（`backend/internal/model/cloud_agent_resource_lease.go:5-13`）

- 主键 `(user_id, owner_id, resource_id)`。Agent 准备了一个动作（如生成）等待用户审批期间，用租约把输入资源钉住；任务真正提交后引用归任务所有（模型注释 `:5-6`）。它同时是资源删除保护的引用来源之一（`backend/internal/repository/resource_reference.go:168-174`）。

### 记忆三件套 + 旧提案（`backend/internal/model/models_agent_memory_document.go`、`models_agent_memory_proposal.go`、`models_agent_memory_setting.go`）

- `agent_memory_documents` 每用户一行（主键 `user_id`）：`entries_json` 条目数组、`next_entry_seq` 单调序号——删除后的条目 ID 不会被复用，旧快照里的 ID 不会指向别的内容（`models_agent_memory_document.go:43-44`）；`mode` 三档 `auto/review/off`（`:5-11`）决定 Agent 直接写、暂存待确认或关闭；容量 `capacity` 控制全文上限（文档默认 5000 字，单条 400 字、全文 80 条，`backend-database.mdx:325`）。
- 文档注释把权限边界重复了三遍：记忆只是参考数据，不构成权限、审批或收费授权（`models_agent_memory_document.go:38-39`）——用「读类数据」冒充「授权数据」是 Agent 系统最常见的提权漏洞。
- `agent_memory_document_revisions` 每次修改一行：`base_revision`/`revision`、`actor`（agent/user/restore/seed/admin）、`status`（applied/pending/rejected）、前后快照 `before_json`/`after_json`；`(user_id, created_at)` 复合索引服务列表（`:57,69`）。`call_id` 是 Agent 工具调用 ID，同一调用重放返回已有结果不重复写（`:62-63`）。保留策略：每用户最近 100 条已结束修订，待确认修订不裁剪且最多 20 条（文档 `backend-database.mdx:326`）。
- 旧版压缩流（`agent_memory_proposals` / `agent_memory_revisions`）保留完整合同：模型产出只写提案（精确输入 `input_json` + 拟改动 `changes_json`），**模型补全永不直接写记忆行**；批准必须提交读取时的提案 `version`，批准在同一事务内 CAS 提案并锁定全部源记忆，任一源记录变化整批回滚（`models_agent_memory_proposal.go:19-22` 注释，文档 `backend-database.mdx:497`）。`ContentVersion` 做内容哈希时刻意排除 `hits`/`injected` 计数——「遥测不是编辑」（`models_agent_memory_proposal.go:48-49,96-106`）。
- 压缩批次本身有界：每批最多 80 条、模型输入最多 48 KiB、游标只推进到实际进入输入的最后一条（文档 `backend-database.mdx:501`）；迟到状态或回调不能覆盖新提案。
- `agent_memory_settings` 保存压缩周期、所选模型与游标（`models_agent_memory_setting.go:23-40`）。旧表与导出接口暂留，Agent 已不再读写（文档 `backend-database.mdx:588-589`）；旧压缩状态机的 `last_status` 覆盖 queued/running/awaiting_review/applied/rejected/restored/succeeded/failed（文档 `:501`）。

### MCP 五表（`backend/internal/model/models_mcp.go`）

市场模板、个人/平台连接、平台连接的用户授权、工具执行回执、每用户存储预算——五张表的逐列解读、准入事务、锁顺序与存储账本单独成篇，见 [mcp](mcp.md)。与 Agent 运行时直接相关的只有三点：

- 每条回执的 `run_id` 指向一轮执行；`mcp_call_tool` 在工具策略表里登记为「写、必须审批、事务外执行」（`backend/internal/agent/tool/policy.go:209-210`）。
- 调用准入时先锁住运行行，再对着锁住的检查点复核审批；版本不符、审批过期都在触网之前被拒。
- 平台凭据的使用权在授权表里，管理权限不隐含执行权限（`models_mcp.go:35-36`）。

### 其他

- `agent_storage_usages`（`backend/internal/model/agent_storage_usage.go:44-50`）：每用户热历史字节账本，首次写入时在同一把配额锁内实测旧数据初始化（`backend/internal/repository/agent_limits.go:107-121`）；限额取运行时策略 `resource.agentHistoryMB`（默认 256 MiB，`agent_storage_usage.go:11-15`），另设全局池默认 8 GiB（`:13`）。

这个子域的表是沿迁移账本逐个长出来的，账本能直接回答「每张表为什么存在、什么时候引入」：

| 迁移（`backend/internal/database/migrations.go`） | 引入的表/列 | 说明 |
| --- | --- | --- |
| v11 `cloud_agent_runtime`（`:80`） | `cloud_agent_executions` | 执行检查点从任务 JSON 里独立出来 |
| v13 `cloud_agent_canvas_mutation`（`:82-84`） | `cloud_agent_canvas_mutations` | Agent 改画布从「直接写」变成「留凭据」 |
| v14 `cloud_agent_recovery_control`（`:85`） | 执行表平铺控制列 | 取消收尾不再依赖可解码的正文 |
| v15–v18（`:86-97`） | `agent_profiles`、`agent_lessons`、`agent_memory_settings` | 外观、旧记忆与压缩偏好 |
| v28 `agent_execution_journal`（`:115-117`） | 事件/消息明细表 | journal 与 transcript 分表；同迁移补任务与账单的 Agent 字段 |
| v29 `agent_resource_leases`（`:118-120`） | `cloud_agent_resource_leases` | 审批等待期钉住输入资源 |
| v42 `cloud_agent_pi_sessions`（`:154-156`） | Pi 原生会话快照 | runtime 自治，Go 只存不透明快照 |
| v58 `agent_memory_proposals`（`:208-210`） | 提案与不可变修订 | 记忆写入引入审批合同 |
| v100/v103/v104（`:353,370-371`） | MCP 连接、授权、参数策略、两本存储账本 | 多用户边界成表 |
| v110 `cloud_agent_history_archives`（`:395-400`） | gzip 冷归档 | 热/冷分层，归档不占热配额 |
- `agent_profiles`（`backend/internal/model/models_agent_profile.go:13-24`）：`(user_id, scope, project_id, canvas_id)` 唯一，用户/项目/画布三层常驻偏好，`revision` CAS 写入；模型注释定位它「永远不是权威：Agent 编译器把它作为不受信用户数据注入，正文不能授权新能力」。
- `agent_lessons` 是旧版用户经验表（迁移 v16 建、v17 补 `(author_user_id, status)` 索引、v58 补来源与证据列），已被记忆文件取代，保留供导出与管理员巡查（文档 `backend-database.mdx:588`）。
- `cloud_agent_gemini_caches`（`backend/internal/model/cloud_agent_gemini_cache.go:5-19`）：Gemini 官方缓存元数据，`(user_id, cache_key)` 唯一；上游凭据永不落库，`credential_hash` 只用于防止跨凭据复用缓存；`expire_time` 带索引。

## 4. 状态机与不变量

- **运行状态经 revision CAS 流转**：`MutateCloudAgent` 在事务里先 `WHERE revision = ?` 递增 revision（影响行数不是 1 即并发冲突），然后读快照、执行变更、校验归属未被篡改，最后统一保存（`cloud_agent.go:400-414,433-435`）。
- **journal 的 append-only 由代码强制**：本次转移之前已载入的事件不许改写或消失，事件数不许缩小（「journal cannot be truncated」），水位必须等于窗口最后一条的 sequence，违反即整笔回滚（`cloud_agent.go:454-481`）。
- **transcript 的压缩语义**：canonical/history 两类按内存中的最终计数裁剪数据库行（`:502-512`）——压缩结果就是真相，数据库不保留被压缩掉的正文（需要历史时读冷归档）。
- **窗口读取是性能边界而不是语义边界**：读取只载最近 40 条（`CloudAgentJournalWindow`，`:162-168`），注释算了账：全量载入会让长跑 run 的每次详情读取和调度器每轮扫描都把整份 journal 拉进内存。窗口之外的行不参与 append-only 比对——它们不在内存里，也不会被追加循环碰到（`:457-461` 注释）。
- **归档回退是读取路径的一部分**：`history_compacted` 的运行从归档载入事件与消息，归档缺失时报「运行已归档但暂时无法读取」而不是假装为空（`cloud_agent.go:171-189`）。分层存储的读取方必须知道分层存在。
- **锁序固定：存储账本 → 执行行**。`beginAgentStorageWrite` 先取全局池锁 + 用户锁（PostgreSQL advisory lock；SQLite 用空更新取写锁），再动执行行（`agent_limits.go:85-105`）。注释写明这是为让同一用户不同运行不可能死锁（`cloud_agent.go:403-404`）。

这个子域的并发控制手段清单（每种问题的解法不同，不共用一把锁）：

| 并发问题 | 手段 | 位置 |
| --- | --- | --- |
| 执行状态被并发推进覆盖 | `revision` CAS（先增后改） | `cloud_agent.go:408-414` |
| Pi 会话被并发保存覆盖 | `revision` CAS | `cloud_agent.go:41-79` |
| 热历史账本与正文不一致 | 全局池锁 + 用户锁先于正文写入 | `agent_limits.go:85-105` |
| 准入计数竞态 | 用户级 advisory lock（SQLite 先取写锁） | `agent_limits.go:60-69` |
| 预留失败 vs 初始化成功竞态 | `NOT EXISTS` 条件释放，成功者赢 | `agent_limits.go:18-28` |
| Gemini 缓存跨凭据复用 | `credential_hash` 参与身份 | `cloud_agent_gemini_cache.go:6-7` |
| MCP 检测覆盖并发配置 | 连接 `revision` CAS，参数变化清空检测 | 文档 `backend-database.mdx:150-151` |
| 记忆文件并发改写 | 文档 `revision` CAS + 条目序号不复用 | `models_agent_memory_document.go:43-44` |
- **准入在事务内计数**：`enforceAgentRunLimit` 默认每账号 5 个进行中对话（`agent_limits.go:14`），统计包含「未建立检查点的预留 + 终态外的执行 + cleanup_pending」（`:30-58`），PostgreSQL 用用户级 advisory lock、SQLite 先取写锁（`:60-69`）。
- **统计不看任务载体类型**：文档写明准入「不依赖任务载体是否为 `text_replay`」（`backend-database.mdx:119`）——占用就是占用，载体只是实现细节，避免「换一种载体绕过限流」的口子。
- **预留失败要放得回去**：首检查点写不下的预留由 `FailCloudAgentReservation` 用 `NOT EXISTS` 条件释放，并发初始化成功者赢（`:18-28`）——预留不是终态，失败释放与成功初始化靠条件更新仲裁。
- **关联行不允许迟到初始化器复活**：`EnsureCloudAgent` 用 `Omit("Journal", "Transcript")` 插入执行行（`cloud_agent.go:105-108`）——GORM 在父行 INSERT 冲突时仍会保存关联，必须显式关掉，防止迟到初始化重新插入已被新检查点删除的 transcript 行。
- **归属校验在写入边界复核**：创建时逐条核对事件与消息行的 `user_id`/`run_id`，不匹配判无效数据（`cloud_agent.go:114-125`）——组装侧的错误在落库前被拦下。
- **热历史超限先整理再拒绝**：写入使账本超限时先从最旧终态运行压缩腾位（当前运行被年龄 cutoff 排除，避免压缩自己正在组装的行），仍超限才报配额错误（`agent_limits.go:143-163`）；全局池同理（`:170-193`）。账本口径 = 五张表正文列的字节和（`agent_limits.go:237-257`），SQLite/PostgreSQL 分别用 blob length / octet_length 保证按字节计。
- **读一致性**：执行行、journal、transcript 必须共享同一快照，读取显式开 REPEATABLE READ 只读事务（`cloud_agent.go:148-160`），否则 PostgreSQL READ COMMITTED 下同一事务里的多次 SELECT 会看到不同版本，正常并发检查点会被解码器当成历史损坏。
- **删除对话删热也删冷**：用户删除对话时删除全部热历史与归档，但任务、画布、素材与账务记录保留（文档 `backend-database.mdx:585,593`）——对话历史是「对话」的，不是「这次生成」的；计费与产出记录不允许随对话消失。
- **画布变更的审批与撤销**：变更记录在应用时写 `applied` + 前像；可撤销凭据只发给「纯画布写、非媒体任务、无已提交任务、有 ≤1 MiB 安全前像、前后快照确实不同」的变更（`cloud_agent_mutation.go:40-48`）。
- **撤销前验证前像仍然成立**：撤销前校验当前文档的节点哈希与前像一致，不一致拒绝撤销；文档规范化导致哈希变化时把 `applied` 降级为 `not_undoable`（`backend/internal/repository/canvas_document_boundary.go:22-45`）——「无法证明就不撤销」优先于「尽量撤销」。
- **为何产出走申请而不是直接写**：客户端与 Agent 最终都汇到画布 operations 服务；可信服务端路径只是跳过客户端级媒体校验，事务骨架（锁、回执、revision、回执落定）与租约裁决不变（`backend/internal/canvas/user_data.go:380-394` 与 `backend/internal/repository/canvas_edit_leases.go:62`）。Agent 的「申请权」由凭据行（mutations + resource leases）记录，「执行权」始终在带用户归属校验的画布事务里。

## 5. 典型查询与支撑它的索引

| 查询 | 路径 | 支撑索引/手法 |
| --- | --- | --- |
| SSE 断线重连拉增量事件 | `CloudAgentEventRecords`（`cloud_agent.go:209-211`） | `(run_id, sequence)` 主键 keyset 分页 |
| 运行详情载入 | `CloudAgent` + `hydrateCloudAgent`（`cloud_agent.go:151-207`） | 归档回退 + 最近 40 条窗口倒序取再翻转 |
| 活动运行扫描（调度器） | `ActiveCloudAgents` / `CloudAgentRoots`（`cloud_agent.go:312-343`） | status 与 cleanup_pending 索引 |
| 画布占用检查（谁在跑/等待审批） | `CloudAgentIDsWaitingApprovalForCanvas`、`idx_cloud_agent_canvas_active` 部分索引（文档 `backend-database.mdx:509`） | 只扫活动执行，不遍历终态历史 |
| 准入计数 | `enforceAgentRunLimit` 的 LEFT JOIN 统计（`agent_limits.go:45-50`） | 用户 advisory lock 串行化 + `agent_execution_ready` 部分索引 |
| 撤销链查询 | `cloud_agent_resource_lease.go:94,119` | `(user_id, canvas_id)` 过滤 + `status IN ('applied','not_undoable')` |
| 每用户热历史字节数 | `agentPayloadBytes`（`agent_limits.go:237-257`） | 五表 SUM 聚合；账本行初始化后直接读 `agent_storage_usages` 单行 |
| 用户记忆修订列表 | `(user_id, created_at)` 复合索引（`models_agent_memory_document.go:57,69`） | 每用户只保留最近 100 条已结束修订 |
| Gemini 缓存命中 | `GeminiCacheByKey`（`cloud_agent.go:666`） | `(user_id, cache_key)` 唯一索引 |
| 调度器扫描活动运行 | `ActiveCloudAgents` / `CloudAgentRoots`（`cloud_agent.go:312-343`） | status、`cleanup_pending`、`history_compacted` 各自带索引（`cloud_agent.go:9,23-24`） |
| 会话正文的并发保存 | `SaveCloudAgentPiSession`（`cloud_agent.go:41-79`） | `revision` CAS，期望版本不匹配即冲突 |
| 平台连接授权检查 | `mcp_connection_grants` 查 `(connection_id, user_id)`（`models_mcp.go:38-40`） | 复合主键；发现、审批、执行三个入口都查 |

## 6. 取舍与坑

- **为什么 Agent 产出不直接落库**：画布是用户资产，Agent 是不可信写入者。把每次变更变成带前像的凭据行（`cloud_agent_canvas_mutations`），用户获得三样东西：审计（谁在哪一步改了什么）、撤销（凭前像 + 哈希验证）、拒绝（`has_submitted_task` 的变更不自动撤销，因为撤销不能追回已提交的计费任务）。代价是 1 MiB 前像上限带来的 `not_undoable` 尾巴——大文档的 Agent 编辑不可撤销。这是显式取舍：宁可不可撤销，不可伪造撤销。
- **任务载体复用而不是新表**：Agent 轮次就是 `tasks` 里 `operation = cloud_agent` 的行，任务 ID 即执行 ID。收益是幂等键、准入计数、积分预留、重试与取消全部复用现成机制（文档 `backend-database.mdx:579`：「任务 ID 由用户与幂等键确定，利用现有主键、任务 admission 和积分预留事务防止重复提交重复扣费」）；代价是任务表的语义被「协议复用」拉宽（`agent_execution_ready` 这类专属列）。新项目如果 Agent 与普通生成任务差异大，值得分开。
- **有界检查点 + append-only 明细是长循环 Agent 的通用骨架**：`state_json` 是「当前最新状态」的单一真源，journal 是「怎么走到这里」的回放证据，两者分开后压缩可以只动 transcript。照搬时最容易漏掉的是水位一致性校验（`cloud_agent.go:477-481`）——窗口算错一格就会静默丢事件；其次是 REPEATABLE READ（`:148-151`）。
- **多用户边界是列 + 锁 + 每次查询三件套**：所有执行读取都带 `id = ? AND user_id = ?`（`cloud_agent.go:151-158`）；存储账本锁先于执行行锁；MCP 平台凭据的授权放独立表且无隐式豁免（`models_mcp.go:35-37`）。边界不是一处中间件，而是每个写点重复出现的条件。
- **归属校验在写事务里复检**：`MutateCloudAgent` 在回调改写状态后再次核对 `run.UserID`/`run.ID` 未被篡改（`cloud_agent.go:433-435`），事件与消息行的归属字段不匹配直接判无效数据——信任边界画在「事务内最后一次读」上，而不是入口处。
- **迁移 v37 修复 v36 的索引错误**：v36 建表时 `cache_key` 被建成全局唯一，而读写路径都是用户范围，v37（`backend/internal/database/migrations.go:1004-1016`）删旧索引并按模型标签重建 `(user_id, cache_key)` 唯一。教训：GORM 标签加出来的唯一约束要对照实际归属粒度审一遍——v37 的迁移注释自己写了「v36 意外把 cache_key 建成全局唯一」。
- **迁移 v110 引入冷归档**（`migrations.go:395-400`，提交 `edfc2f43 feat(agent): Agent 历史 - 新增热池归档与会话删除整理`），同时补齐存量账号的热历史账本。热/冷分层让「限额」和「保留」解耦：超限只整理热层，冷层不占额度——用户的旧对话不会因为限额被删，只会被压。
- **迁移 v14 的回填展示了「控制列与正文分离」的回报**：旧运行的状态 JSON 再损坏，取消收尾仍能靠平铺控制列完成，损坏本身被持久化成 `failure_message` 而不是阻塞升级（`migrations.go:1099-1105`）。
- **迁移 v77 是给「已发布迁移补列」的范本**：早期构建执行 v76 时记忆文件的两列还不存在，而 v76 已记为完成、校验和不能再改，缺列会让创建轮次读取失败；v77 只补列并把空值回填为零值，新库上是空操作（`migrations.go:879-890`，注释写明这个前因后果）。发布过的迁移不可改，缺什么就追加新版本去补。
- **MCP 回执的 `uncertain` 不自动重试**是外部副作用建模的关键决定（`models_mcp.go:47-50`）：「不确定」不同于「失败」，只有确认远端没执行才能重发。做支付、发消息、外部 API 写操作的系统都适用这条。
- **凭据加密与备份是绑定约束**：MCP 参数密文用数据目录的 `.settings-key` 加密（文档 `backend-database.mdx:153`），备份数据库必须连同密钥一起备份，否则密文解不开；管理响应只含非密钥参数与「已配置密钥」的存在标志。
- **MCP 存储账本同样是写入闸门**：每用户 64 MiB 预算覆盖配置、凭据密文、工具快照与回执，超额只能缩减或停止、不能继续增长（文档 `backend-database.mdx:113,117`）——与 Agent 热历史账本同一思路：容量边界放在写入路径上，而不是靠事后清理。
- **有界摘要让列表页不拖全量**：`mcp_connections.tools_summary_json` 是有界工具摘要，完整发现结果 schema 合计不超过 256 KiB（文档 `backend-database.mdx:112`）；列表查询只读摘要列，「详情按需加载」是 JSON 列表的标准护栏。
- **记忆文件的注入是冻结快照**：每轮开始时冻结记忆快照、以带来源的 user 数据消息注入，不进 system 提示词（文档 `backend-database.mdx:587`）——注入内容与修订快照同源，出问题能回溯到具体修订。
- **执行记录不独立删除**：文档写明「未来新增删除路径时必须同步维护 `agent_execution_ready` 标记」（`backend-database.mdx:511`）——复用任务主键的设计里，执行行的生命周期纪律要跟着任务删除路径走。
- **归档跨库导入逐字段核对**：归档载荷是压缩 JSON，导入时逐字段核对（文档 `backend-database.mdx:585`）——冷数据同样要有身份校验，不能「能解压就收」。
- **市场模板与连接严格分离**：`mcp_server_templates` 只是目录条目，「模板不代表连接已配置、检测通过或工具已授权」（文档 `backend-database.mdx:145`）；模板变更会停用关联连接并撤销授权，重新检测才能启用（`:153`）。迁移 v119（`migrations.go:448`）向模板表补种四个创作服务模板时只 INSERT 缺少的 ID、不改已有内容——种子数据也走幂等迁移。
- **外观与偏好永远不是授权**：`agent_profiles` 与用户记忆文件的模型注释重复同一句话——正文只是参考数据，不能授予工具、预算或审批权限（`models_agent_profile.go:11-12`、`models_agent_memory_document.go:38-39`）。Agent 的可执行边界由服务端合同决定，用户可编辑的文本一律按不受信输入注入。
- **旧机制退场靠「停用 + 保留」而不是删表**：`agent_lessons` 与旧压缩调度已停用，但表、导出接口与管理员巡查暂留（文档 `backend-database.mdx:588-589`）；首次打开记忆文件时把已批准的旧经验导入为一次可撤销的 `seed` 修订（`:330`）。功能替换时要给旧数据一条迁移出路，而不是让用户二选一。
- **账本是业务容量不是磁盘容量**：文档明确「索引、WAL、备份、系统模板与数据库页空闲空间仍需部署监控」（`backend-database.mdx:121`）；照搬时别把账本数当成磁盘用量告警。

## 来源

- [oss] ddcat-ai/open-ai-canvas @ 037b5833，MIT（模型与仓储代码见文中行号）。
- [doc] `docs/content/docs/backend/backend-database.mdx:577-595`（云端 Agent 运行时）、`:104-121`（Agent/MCP 多用户边界）、`:488-503`（Agent 记忆审批与恢复）、`:315-330`（Agent 记忆文件与技能自动发现）。
- [case] 提交 `edfc2f43`（v110 归档），迁移 v14 回填、v36→v37 索引修复见 `backend/internal/database/migrations.go:85,140-143,1004-1016`。

## 未核实

- Agent Worker 推进状态机（`state_json` 内部的审批/子任务流转与 512 KiB 检查点上限的具体实现）未读，只核实了持久层不变量。
- `agent_memory_documents` 写入的 CAS 仓储实现未逐行读。
- `cloud_agent_canvas_events.go` 的事件广播路径与撤销链的完整执行（`cloud_agent_undo.go`）未读。
- `agent_lessons` 表结构只读到文档描述，未打开模型文件逐列核对。

链回卡片：[ai-workbench-open-ai-canvas](../../cards/ai-workbench-open-ai-canvas.md)；全景见 [object-map](object-map.md)。载体任务的任务状态、租约与文本事件流在 [async-tasks](async-tasks.md)；Agent 画布变更落到画布文档的事务在 [canvas](canvas.md)。
