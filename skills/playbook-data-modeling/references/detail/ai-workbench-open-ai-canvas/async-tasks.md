# open-ai-canvas 子域深读：异步任务与创作运行时

> 基线：ddcat-ai/open-ai-canvas @ 037b5833（MIT；本地完整克隆）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

> 本子域每张表的全部字段（列、Go 类型、类型标签、约束与索引）见 [schema/async-tasks.md](schema/async-tasks.md)。

## 1. 这个子域解决什么业务问题

一个 AI 创作工作台的每个动作（生图、生视频、文本对话、Agent 轮次）都是长耗时、要花钱、会失败的异步调用：上游可能排队几十秒，可能超时，可能扣了积分没出图。表设计要同时回答：

1. **谁来执行**——多 worker 抢任务不能重复执行，worker 崩溃后任务要能被别人接手。
2. **失败怎么退**——上游超时后要主动取消，取消也可能不确定；积分要么退还要么说清「结果不确定」。
3. **怎么不重复扣钱**——用户重试、双击、断网重发，同一个提交只能产生一个任务、一张账单。
4. **流式正文怎么断线续传**——文本生成是逐 token 出的，浏览器刷新后要能从某个位置续读。
5. **创作 Agent 的提案审批**——Agent 一次提案里多个生成项，用户批准后每项至多生成一个任务。

它的答案是：一张 `tasks` 宽表承载所有任务类型（数据库租约做执行权真相），`task_text_delta` 存可回放窗口，`creation_runs`/`creation_submissions` 把「提案审批」与「任务执行」分离。

## 2. 实体与关系

```mermaid
erDiagram
    users ||--o{ tasks : "提交"
    tasks ||--o{ task_text_delta : "文本增量"
    tasks ||--o{ task_logs : "执行日志"
    tasks ||--o{ results : "产物"
    tasks ||--o| creation_submissions : "反向绑定"
    creation_runs ||--o{ creation_submissions : "提案项"
    tasks ||--o{ route_attempts : "路由尝试"
    tasks }o--|| billing_orders : "计费单"
```

任务与渠道模型、逻辑模型版本的关联（`channel_model_id`、`logical_model_revision_id` 等）属于渠道子域，见 [channels-and-models](channels-and-models.md)；`billing_orders` 的金额快照见 [credits-and-billing](credits-and-billing.md)。

## 3. 逐表解读：非显然列、约束与索引

### tasks（`backend/internal/model/models_task.go:9-71`）

表结构：36 位字符串主键；`user_id`、`project_id`、`type`、`status`、`operation`、`provider`、`model` 等常规列；`input_json`/`result_json`/`text_draft` 三个 text 大字段；两列时间戳。非显然列：

- `lease_owner` + `lease_expires_at`（:55-56）：数据库租约是执行权的唯一真相，见第 4 节。
- `next_poll_at`（:54）：轮询型上游（提交后要查单）的下次回查时间，领取条件里也检查它。
- `provider_cancel_status/attempts/next_check_at`（:47-52）：上游取消是异步的，先落库再发请求，`next_check_at` 驱动重试节拍。
- `route_run`（:44）：只在用户主动重试时递增，worker 租约恢复不产生新的路由世代——它把「重试」和「续跑」区分开。
- `creation_submission_id`（:22）：可空 + **全局唯一索引**，把任务反向钉到已批准的提案项；空值兼容普通任务与历史数据。
- `submission_hash`（:23）：同一提交内容的哈希，服务端用来识别重复提交。
- `agent_execution_ready`（:12）：`<-:create` 只写一次的标志，只有创建 Agent 执行记录的事务能置位，普通任务更新不能回写。
- `media_recovery_json` + `media_stage`（:60-61）：生成成功后「下载→上传→登记资源」各阶段的加密恢复检查点；`media_stage` 枚举 download/upload/local_save/register/checkpoint/completed，只表示保存阶段，不改上游生成日志的成功状态（文档 `docs/content/docs/backend/backend-database.mdx:571`）；密文用服务端 `.settings-key` 加密，永不返回给前端。下载前写恢复记录、下载后记暂存文件、上传后记资源，任务成功、结果与素材登记同一事务提交（文档 :573）——恢复链的每一步都有落点，崩溃后从 `media_stage` 续跑而不是从头扣费。
- `created_at_epoch`（:69）：`BeforeCreate` 从 `created_at` 派生的 Unix 秒（:73-82），SQLite 时间范围查询走裸列索引；迁移 v56 对存量回填（`backend/internal/database/migrations.go:1365-1378`）。
- `execution_diagnostic_json`（:17）：机器可读的执行诊断（重试分类、写回结果），与展示状态分离（`backend/internal/model/task_execution.go:14-27`）。
- `text_replay` 任务类型（`backend/internal/model/models.go:48-52`）：前端自管、不经 worker 队列的文本生成存档容器——浏览器直连模型流式生成，把增量 POST 到 `/tasks/:id/text-deltas` 存档，完成后调 `/tasks/:id/text-replay-complete` 归并为最终正文。一张任务表同时服务「后端接管」和「前端直连」两种执行模型。
- `authorized_charge_microcredits`（:16）：任务行上冗余的预授权额度，与账单行的冻结额互为对照；`billing_order_id`（:45）把任务和账单直接连起来，结算与退款的状态条件都挂在账单行上（账单快照见 [credits-and-billing](credits-and-billing.md)）。
- `generation_id`/`approval_id`/`agent_run_id`（:13-15）：三个可空关联列，把任务挂到生成批次、审批与 Agent 轮次；`agent_run_id` 带索引，Agent 根任务准入按用户计数时用它圈定范围（文档 `docs/content/docs/backend/backend-database.mdx:119`）。

索引按读路径组合：`idx_tasks_claim (status, lease_expires_at, created_at)` 服务 worker 领取（:31,56,68）；`idx_tasks_provider_cancel (status, provider_cancel_status, next_check_at)`（:31,47,52）服务取消重试；`idx_tasks_user_created`、`idx_tasks_user_project_created` 服务前端任务列表；`idx_tasks_created_epoch`（:69）服务时间范围过滤。

### task_text_delta（`backend/internal/model/models_task.go:85-94`）

- 只保存「可回放窗口内」的文本增量；`(task_id, sequence)` 唯一索引（:88-89）既是幂等键也是 SSE 游标序。
- `expires_at`（:93）带索引，过期窗口可清理；`byte_count`（:91）累计字节数便于核对总量。
- 最终正文归并进 `tasks.result_json`，失败草稿进 `tasks.text_draft`——增量表可以安全清旧，不会丢「作者最后的正文」。

### task_logs / results（`backend/internal/model/models_task.go:96-116`）

日志行带 `trace_id`/`request_id` 索引；`results.kind` 区分产物类型。两者都在任务终态的同一事务里写入（`backend/internal/repository/repository_tasks.go:220-248`），保证「任务成功了但产物没落库」不会发生。

终态写入本身也是条件更新：`UpdateTaskTerminalState` 带期望状态与租约持有者，成功后清空 `lease_owner/lease_expires_at`（`backend/internal/repository/repository_tasks.go:253-261`）——终态行不再属于任何 worker。

任务创建与计费预留同事务、提交后才唤醒执行队列；Agent 轮次复用同一主键与准入事务防重复扣费（文档 `docs/content/docs/backend/backend-database.mdx:579`）。任务表不持有金额真相——金额、状态机、退款在账单行，任务行只挂 `billing_order_id` 与授权额度。

### creation_runs（`backend/internal/model/models_creation.go:6-25`）

- `(user_id, client_key)` 唯一（:8-9）：同一浏览器会话key 只有一个运行。
- `revision` + `execution_epoch` + `execution_owner` + `lease_expires_at`（:12-15）：会话状态与执行权分离——注释明说 state_json 是「不可信对话状态」，执行权由 epoch+租约管。
- `approved_proposal_version/hash` + `approved_operations_json` + `approved_canvas_json`（:18-21）：批准基线整体落库，Agent 后续操作只能基于这份基线。

### creation_submissions（`backend/internal/model/models_creation.go:27-44`）

- `(run_id, item_key)` 唯一（:30-31）：一项提案一个提交位。
- `task_id` 可空唯一（:41）：批准后绑定生成的任务；过期、撤销或提案哈希不一致时拒绝执行。
- `quote_json` + `price_signature`（:36-37）：报价与签名快照，防止「批准时一个价、执行时另一个价」。

### creation_conversations 三表（`backend/internal/model/creation_history.go:6-33`）

多端同步三件套：`creation_conversations` 主键 `(user_id, id)`，`revision` 与 `metadata_revision` 分开（改标题不撞内容冲突）；`creation_conversation_messages` 复合主键三列，删除清空 `payload_json` 但保留行当 tombstone；`creation_conversation_resources` 四列复合主键，把「仅被对话引用」的资源纳入删除保护。

合同里写死了一批规模上限（文档 `docs/content/docs/backend/backend-database.mdx:141`）：

- 单次请求最多 100 条消息、2 MiB；单条正文 256 KiB；对话最多 5000 条（含删除标记）、正文合计 16 MiB。
- 媒体只存 `resource:<id>` 引用，不存临时访问地址或渠道配置。
- SQLite 写事务与 PostgreSQL 行锁串行化同一对话的修订检查；重复提交相同正文不递增修订，同一消息冲突采用云端版本，浏览器保留可下载的冲突副本。
- 删除历史不会取消任务、删除素材或触发计费——对话同步只是同步，不是业务事务的入口。

上限放合同而不是检查代码里，超限直接拒绝，不给「先存后清」留口子。

## 4. 状态机与不变量

**任务状态机**：`queued → running → succeeded/failed/cancelled`（枚举定义 `backend/internal/model/models.go:40-52`；另有 `text_replay`——前端直连模型、增量 POST 存档的文本任务容器，:48-52 注释）。不变量与保证代码：

- **领取即租约**：`ClaimNextTask` 在事务里选中「queued 或租约已过期的 running」任务，PostgreSQL 用 `FOR UPDATE SKIP LOCKED` 跳过竞争行，SQLite 靠同样的条件更新保证原子（`backend/internal/repository/repository_tasks.go:60-102`）。SQLite/PG 双方言分支是显式写的（:68-70）。
- **续租校验租约**：`RenewTaskLease` 带上 `lease_owner = ? AND lease_expires_at > now` 条件（:110-118），续租失败即报「任务租约已失效」——这正是 fencing：被接管的旧 worker 从这里开始全部写不进去。
- **终态写入过闸**：所有终态/进度更新走 `taskLeaseWriter`（:198-204），再叠加 `WHERE status = 期望状态`（:253-257），条件不满足返回冲突。
- **取消先落库**：`ClaimTaskProviderCancellation` 用 `provider_cancel_status = ''` 条件保证并发取消只有一个调用方拿到发送权（:318-322）；用户取消带来源（`user_request` / `parent_cancelled` / `parent_failed` / `worker_context`，`backend/internal/model/task_execution.go:8-10`）、操作人与诊断 JSON（:289-316）。worker 侧也有对称的 `ClaimNextTaskProviderCancellation`（:361），让空闲 worker 领取「已取消待通知上游」的任务去发送取消请求——取消发送权本身也是一个队列。
- **轮询退避**：需要回查上游的任务不占执行槽——`DeferRunningTaskForProviderPoll` 清空租约、写 `next_poll_at = now + delay`（`backend/internal/repository/repository_tasks.go:133-146`），任务回到可领取池，下一个空闲 worker 到点再接；回查频率由每次派发的 delay 决定，不是固定间隔。
- **失败恢复的接管条件**：`ClaimFailedTaskProviderRecovery` 只在「无主、或租约主人不是自己、或租约已过期」时接管恢复（:149-170），释放则要求自己是持有者（:172-177）——恢复动作本身也要过租约闸。
- **领取时的体验细节**：领取更新用 `CASE WHEN provider_request_id <> ''` 保留已被上游接收任务的进度文案，避免每轮领取时「候车」文案来回跳（`backend/internal/repository/repository_tasks.go:82-86`）。
- **过期执行者的隔离边界**：写路径统一过 `taskLeaseWriter`——租约持有者匹配才放行，租约不匹配的路径只允许写「无主」行（`backend/internal/repository/repository_tasks.go:198-203`）。旧 worker 手里拿着过期的任务快照，任何一次写都会因 0 行更新而收到冲突，这就是 fencing 在行级的落点。
- **创建入队与计费同事务**：Agent 轮次复用任务主键、admission 与积分预留事务防重复扣费（文档 `docs/content/docs/backend/backend-database.mdx:579`）。
- **短剧作业派发绑定**：`drama_jobs.task_id` 等派发绑定只在作业仍处于派发前状态时生效，取消即整笔回滚——属于短剧子域，见全景「短剧批产」。

**文本事件游标**：SSE 端点 `GET /tasks/:id/text-events` 的游标就是 `task_text_delta.sequence`：

- `Last-Event-ID` 头或 `?after=` 参数等价解析为非负整数，二者都不给则从头回放（`backend/internal/handler/routes.go:159-175,272-293`）。
- 重连后从 after 之后只发增量，先回放存量再订阅新事件（:295-345）。
- 事件 id 递增、互不重复，由 `(task_id, sequence)` 唯一索引保证——任务 ID 不是游标，把任务 ID 当游标会全量重放。

## 5. 典型查询与支撑索引

| 查询 | 索引 |
| --- | --- |
| worker 领取下一个可跑任务（status/租约/回查时间过滤，按 created_at 排序） | `idx_tasks_claim (status, lease_expires_at, created_at)`，PG 上 SKIP LOCKED |
| 前端「我的任务」按项目分页 | `idx_tasks_user_project_created (user_id, project_id, created_at)` |
| 取消worker 回查到期取消 | `idx_tasks_provider_cancel (status, provider_cancel_status, next_check_at)` |
| 管理端按时间范围过滤 | `idx_tasks_created_epoch`（epoch 派生列） |
| 按 Agent 轮次找任务 | `tasks.agent_run_id` 索引（`backend/internal/model/models_task.go:13`） |
| 按上游请求 ID 对账 | `tasks.provider_request_id` 索引（:46） |
| 文本任务断线续传 | `idx_task_text_deltas_sequence (task_id, sequence)` 唯一索引 |
| 文本增量过期清理 | `task_text_delta.expires_at` 索引（`backend/internal/model/models_task.go:93`） |
| Agent 占用查询只看活动执行 | `idx_tasks_canvas_agent_reservation` 部分索引（`backend/internal/database/canvas_collaboration.go:31-33`） |

## 6. 取舍与坑

- **一张任务宽表，不是一类型一张表**。文本、图片、视频、Agent 轮次、`text_replay` 存档全部共用 tasks，靠 `type`/`operation` 区分。好处是租约、取消、计费预留、恢复这套机制只写一遍；代价是列多、大部分列对单个任务类型是空的。照搬的前提是你的任务生命周期一致；如果不同类型的执行模型差异巨大（比如一个是批处理一个是常驻流），拆表更清晰。
- **迁移 v56（sql_perf_indexes）补了 epoch 派生列**：SQLite 存 ISO 字符串时间，范围过滤不走索引；加 `created_at_epoch` 裸列回填后索引才有效（`backend/internal/database/migrations.go:1365-1378`）。教训：时间过滤列的格式要和索引一起设计，事后补派生列是一条成熟退路。
- **迁移 v57（canvas_multi_session_sync）的教训是「标志列 + 部分索引」**：`agent_execution_ready` 由创建执行的事务独占置位，回填按任务 ID 和归属一次性补齐，再用两个部分索引让占用查询不扫终态历史（`backend/internal/database/canvas_collaboration.go:22-33`；文档 `docs/content/docs/backend/backend-database.mdx:509-511`）。注意它的注释：未来新增删除路径必须同步维护该标志，否则占用查询会漏判。
- **迁移 v34（task_media_recovery）**：恢复检查点写成加密密文列而不是明文 JSON——媒体地址带签名，泄漏即可重放下载；同时它计入任务存储用量，不是免费字段（`backend/internal/database/migrations.go:129-138`；文档 :571-575）。
- **迁移 v10（creation_runtime）的兼容性处理**：`tasks.creation_submission_id` 设计成可空且唯一，「旧任务无需伪造提交标识即可继续使用」（`backend/internal/database/migrations.go:1302-1308`）。给既有宽表挂「可空唯一」外键是低风险接入审批流的办法。
- **不该照搬**：把任务日志（task_logs）与任务行放同一库且不设保留策略，高吞吐后会拖慢备份；这个项目对 api_call_logs / email_logs 各有保留期，task_logs 目前未读到保留策略（见「未核实」）。
- **没有独立的死信表**：失败任务留在 tasks 行上，`error`、`attempts`、`execution_diagnostic_json`、`provider_cancel_error` 就是死信信息；「重试」是用户主动行为（新建任务 + `route_run+1`），系统不自动无限重试收费任务。短剧流水线的 `drama_jobs` 另有 `auto_retry/retry_limit/next_retry_at` 自动重试列（迁移 v120），那是有预算上限的批产队列——两套任务的重试策略按业务风险分开设计。
- **与队列中间件的对比**：租约、重试退避、死信这些概念这里全部用任务行上的列表达（`attempts`、`next_poll_at`、终态 + `error`），没有引入独立的队列表或消息中间件。好处是任务、账单、产物的强一致事务天然成立；代价是领取查询的锁竞争集中在一张表。任务量到单表瓶颈之前，这个模型的事务优势都值回票价；再往上就该把「排队」与「业务记录」拆开。

## 来源

- [oss] ddcat-ai/open-ai-canvas @ 037b5833，MIT。任务模型 `backend/internal/model/models_task.go:9-116`；创作运行时 `backend/internal/model/models_creation.go:6-44`；对话同步 `backend/internal/model/creation_history.go:6-33`。
- [oss] 同上，租约与取消实现 `backend/internal/repository/repository_tasks.go:60-118,198-204,253-322`；事件游标 `backend/internal/handler/routes.go:159-175,272-345`。
- [oss] 同上，迁移账本与专项迁移 `backend/internal/database/migrations.go:129-138,1302-1308,1365-1378`；部分索引 `backend/internal/database/canvas_collaboration.go:22-33`。
- [doc] 仓库专题文档 `docs/content/docs/backend/backend-database.mdx:569-579`（生成成功后的作品保存恢复、云端 Agent 运行时）。

## 未核实

- `task_logs` / `results` 是否有后台保留期清理：未读到对应清理代码或文档，不写结论。
- `creation_runs.lease_expires_at` 的具体租约时长与续租节拍：只确认了字段与唯一约束，未读调度循环代码。
- worker 领取在 SQLite 多进程部署下的实际吞吐表现：只有代码分支证据，无运行数据。
