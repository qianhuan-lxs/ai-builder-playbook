# 子域深读：open-ai-canvas 的画布（CanvasProject / operations 回执 / 编辑租约 / 历史快照 / 创作对话）

> 基线：ddcat-ai/open-ai-canvas @ 037b5833（MIT；本地完整克隆）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

> 本子域每张表的全部字段（列、Go 类型、类型标签、约束与索引）见 [schema/canvas.md](schema/canvas.md)。

## 1. 子域要解决的业务问题

画布是这个产品的主编辑面：一个自由画布由节点（图片、统一文本、媒体引用）、连线和视图状态组成，会被同一用户的多个浏览器窗口同时编辑，还会被 Agent、媒体回写、创作提交等服务端路径写入。数据建模要回答五个问题：

- **文档怎么存**：节点数量不定、字段随节点类型变化，逐节点建表会让 schema 追着前端跑；但纯 JSON 文档又必须有并发写保护和一个可比较的版本水位。
- **响应丢了怎么办**：浏览器提交一批 operations 后断网或刷新，重试不能造成重复应用，也不能靠客户端记忆「我提交过什么」。
- **两个窗口编辑同一节点怎么办**：拖拽位置冲突可以容忍（后写覆盖），但正文互相覆盖不可容忍；而且裁决必须发生在服务端事务里，不能信浏览器计时。
- **历史与引用怎么共存**：恢复到历史版本需要当时的文档结构，而文档里引用的媒体对象不能因为「当前画布不再用」就被物理清理。
- **画布之外还有一条同步线**：创作对话（用户与创作 Agent 的历史）要在多设备间同步，删除必须永久，消息要能逐条冲突合并。

这个项目的答案是：整文档 JSON 行（`canvas_projects`）+ 单调 `revision` 做一切写入的前提；`canvas_mutation_receipts` 承载请求级幂等；`canvas_edit_leases` 承载节点级文本编辑权；`canvas_snapshots` + `canvas_snapshot_resources` 承载历史与媒体引用保护；创作对话用 `user_id` 进主键的三张表自己同步。

## 2. 实体与关系

```mermaid
erDiagram
    CanvasProject ||--o{ CanvasMutationReceipt : "每次 operations 一条回执"
    CanvasProject ||--o{ CanvasSnapshot : "revision 递增的历史"
    CanvasSnapshot ||--o{ CanvasSnapshotResource : "快照引用的媒体"
    Resource ||--o{ CanvasSnapshotResource : "RESTRICT 保护"
    CanvasProject ||--o{ CanvasEditLease : "节点编辑租约"
    CanvasProject ||--o| CanvasShare : "分享令牌"
    CreationConversation ||--o{ CreationConversationMessage : "创作历史"
    CreationConversationMessage ||--o{ CreationConversationResource : "消息媒体引用"
```

值得注意的否定证据：`backend/internal/model/canvas_extensions.go:10-74` 里有一个 `Canvas`/`CanvasNode`/`Approval` 的「逐节点表」模型（含 jsonb 位置、父子关系、审批状态），但它没有出现在 `Models()` 注册表（`backend/internal/database/schema.go:17-176`）里，不建表、无写路径使用。真实画布只有文档行。另一条文档边界：旧的画布版本历史、恢复和整批 PUT 不属于当前用户写入合同，数据库保留历史表只为兼容已部署数据，新写入不依赖它们（`docs/content/docs/backend/backend-database.mdx:624`）。

画布的归属键是「内容空间」而不是登录身份：个人画布归属键是账号 ID，团队画布是 `t:` 加空间 ID（`backend/internal/model/models_team.go:8-10`）；团队画布禁止关联个人项目（`backend/internal/canvas/user_data.go:637-639`）。

## 3. 每张表的非显然列、约束与索引

### canvas_projects（`backend/internal/model/models_project.go:389-398`）

- 全部内容（节点、连线、视图）在一个 `payload_json` text 列；`revision int64 not null default 1` 是乐观并发的水位，v23 迁移为存量画布回填 `revision = 1`（`backend/internal/database/migrations.go:108-110`）。
- 结构化列只有五个：`id`、`user_id`、`project_id`（关联短剧项目）、`title`、`revision`。列表页按 `(user_id, updated_at)` 和 `(user_id, project_id, updated_at)` 两个复合索引倒序分页（`:391,392,397`）。
- 保存返回审计摘要：响应里的 `SaveAudit` 带编辑前后节点数（`user_data.go:37-40,417-418`），供前端判断「这次保存有没有产生结构变化」，不需要再拉全文。
- `payload_json` 里再维护 `viewport`（视图状态）与 `updatedAt` 等字段；服务端在整文档保存路径会剥离客户端提交的 `revision` / `remoteContentHash`，并保留服务端已存的 viewport（`backend/internal/canvas/user_data.go:494-502`）——视图状态不参与并发合同。
- 元数据读取可以不带正文：仓储提供 `Omit("payload_json")` 的元数据查询（`backend/internal/repository/canvas_history.go:35-39`）。
- 配额：画布与素材共用「结构化存储用量」聚合，按 `payload_json` 字节数计（SQLite 用 `length(CAST(... AS BLOB))`、PostgreSQL 用 `octet_length`，避免中文按字符计数），operations 在事务内先读用量再写入，不建配额表（文档 `backend-database.mdx:626`）。

### canvas_mutation_receipts（`backend/internal/model/models_canvas_sync.go:21-34`）

- 身份是 `(user_id, canvas_id, mutation_id)` 唯一索引（`:27-29`）；`payload_digest` 是整批 operations 的规范化摘要，`result_json` 只存提交后的摘要（ID、标题、时间戳、revision），`revision` 记录提交时的画布版本。
- 模型注释明确了定位：「回执让客户端重试可观察，而不让画布文档背上不断增长的请求 ID 列表；回执只是恢复提示，mutation 本身幂等」（`models_canvas_sync.go:21-25`）。`result_json` 明确不含画布正文；解码函数对早期残留的整文档格式做兼容忽略（`user_data.go:251-264`）。
- 超过 7 天的回执由后台 worker 每小时分批删除，每批独立提交避免清理积压时长时间持锁（`backend/internal/repository/canvas_mutation_receipts.go:49-67`）。过期后重放按字段/对象基线校验，已生效的返回冲突或成为空操作（`:50` 注释）。

### canvas_edit_leases（`models_canvas_sync.go:12-19`）

- 主键 `(user_id, canvas_id, node_id)`——租约按节点粒度，一个窗口对多个节点各持一条；`session_id` + `token` 是凭据对，`expires_at` 30 秒。
  - 注释写明替换纪律：「每节点一行的替换只在持有父画布行锁时发生」（`:11`）。读取状态不返回 token，浏览器计时不能代替服务端授权（文档 `backend-database.mdx:507`）。
  - 租约没有后台清理任务：过期租约靠 `expires_at > now` 过滤失效，行在下次同节点 acquire 时被覆盖（`canvas_edit_leases.go:53-57`）。

### canvas_snapshots / canvas_snapshot_resources（`backend/internal/model/models_canvas_history.go`）

- 快照行存文档结构副本 + 统计列（节点数、连线数、字节数、捕获原因 `reason`），`(canvas_id, revision)` 唯一（`:8-10`）；`created_at` 另有独立索引服务时间线查询（`:18`）。统计列在保存时由文档计数得出（`user_data.go:42-48`），不靠触发器维护。
- 列表查询固定 `Select` 摘要列、`Order revision DESC` + limit，不拖 payload（`backend/internal/repository/canvas_history.go:33,41-46`）。
- `canvas_snapshot_resources` 以 `(snapshot_id, resource_id)` 复合主键记录快照引用的媒体，并声明 `OnDelete:RESTRICT` 外键（`models_canvas_history.go:21-25`）——历史版本引用的资源不能从 resources 表悄悄消失。
- 引用行在快照创建时批量插入，每批 200 条（`canvas_history.go:197-201`）；删除快照时先删引用行再删快照行（`:232-240`）。
- 保留策略：按 revision 倒序保留最近 N 份，超出的连引用行一起删（`canvas_history.go:202-206,232-240`）。

### canvas_shares（`models_project.go:400-410`）

- 分享令牌双份存储：`token_hash` 唯一索引用于查找，`token_cipher` 加密保存用于还原链接；`(user_id, project_id)` 唯一——一个用户对一个画布只有一条分享配置（`:402-405`）。

### creation_conversations / messages / resources（`backend/internal/model/creation_history.go`）

- 创作历史是画布之外的第二条同步线，主键全部含 `user_id`（`UserID + ID` 双列主键，`:6-15`），用户维度天然隔离。
- 对话行有两个独立修订号：`metadata_revision`（标题等元数据）与 `revision`（整体），`deleted` 是永久墓碑，阻止旧设备把已删除对话「同步复活」（`:5,13`）。消息行带逐条 `revision` 和稳定 `sequence`，删除清空正文但保留墓碑行（`:17-26`）。
- `creation_conversation_resources` 把消息引用的媒体提升为一等引用行（`:28-33`），孤儿资源清理时「仅被对话引用」的资源因此不被清理。
- 同步限制写在文档：单次请求最多 100 条、2 MiB，单条正文 256 KiB，对话最多 5000 条（含删除标记）、16 MiB 正文；同一对话的修订检查由 SQLite 写事务与 PostgreSQL 行锁串行化，重复提交相同正文不递增修订（`backend-database.mdx:139-141`）。

创作对话与画布文档的同步参数对照：

| 维度 | 画布（operations） | 创作对话 |
| --- | --- | --- |
| 并发水位 | 画布行 `revision`，行锁串行 | 对话 `revision` + 消息逐条 `revision` |
| 幂等载体 | `canvas_mutation_receipts`（7 天） | 相同正文不递增修订（内容幂等） |
| 删除语义 | 对象删除后迟到更新不能隐式重建（文档 `:617`） | 永久 `deleted` 墓碑阻止旧设备复活 |
| 媒体引用 | payload 内 `resource:<id>`，保存时校验 | 独立 `creation_conversation_resources` 行 |

## 4. 状态机与不变量

operations 写入（`ApplyUserCanvasOperations`，`user_data.go:266-442`）在一个数据库事务里依次完成，事务骨架可以画成一条单向流水线：

```mermaid
flowchart LR
    A[画布行锁<br/>revision=revision] --> B{回执已存在?}
    B -- 是且摘要同 --> C[回放上次 result_json]
    B -- 是且摘要异 --> D[报 mutation_id_reused]
    B -- 否 --> E[应用 operations<br/>对象/字段基线校验]
    E --> F[租约裁决<br/>正文变更须持票]
    F --> G[递增 revision<br/>结构化配额]
    G --> H[写画布行 + 落定回执<br/>同一事务提交]
```

事务内的每一步：

1. **先取画布行锁**：`LockCanvasMutation` 用 `UPDATE ... SET revision = revision` 把行锁拿到手（`canvas_mutation_receipts.go:12-18`）。注释解释了为什么要显式锁：这同时串行化包括删除在内的全部画布写入，SQLite 上还避免延迟读事务升级写锁失败。
2. **回执裁决幂等**：`TryCreateCanvasMutationReceipt` 用 `ON CONFLICT DO NOTHING` 插入（`canvas_mutation_receipts.go:26-32`）。插入失败说明同一请求见过：摘要相同则直接回放上次 `result_json`（响应丢失重放的正常路径），摘要不同则报「同一请求 ID 对应的操作内容不一致」（`user_data.go:298-312`）。
3. **应用前校验**：新画布必须以 `create_canvas` 开头，已存在画布禁止重复创建（`user_data.go:317-330`）。操作类型集合是 `create_canvas` / `create_node` / `patch_node` / `remove_node` / `create_connection` / `update_connection` / `remove_connection` / `set_field`（`backend/internal/canvas/operations.go:67-99`）：更新与删除要求对象存在，并携带 `before`（对象级）、`expected` 或 `beforeValue`（字段级）做并发校验；比较时排除生成产物类字段，否则 Agent 或媒体回写碰过的节点会让删除、连线更新整笔冲突（`operations.go:330` 注释）；删除节点连带删除其连线（文档 `backend-database.mdx:622`）。
4. **基线对齐**：客户端 `beforeValue` 来自 GET 的投影（`title`/`projectId` 以数据库列为准），字段基线校验必须对同一份投影做，否则数据库列缺省时误判冲突（`user_data.go:355-364` 注释）。
5. **服务端写路径也走同一扇门**：请求可带 `TrustedServerMutation`（Agent、媒体回写等可信路径），跳过媒体引用校验与断链修复，但仍在同一事务里走「锁 → 回执 → 应用 → revision → 回执落定」的全流程（`user_data.go:380-394`）；`repairPurgedCanvasMediaReferences`、`validateNewWorkspaceBindings`、`ValidateCanvasMediaAssets` 只对客户端提交执行（`:386-393`）。
6. **提交与回执落定**：保住既有 revision 与创建时间、递增 revision、结构化配额检查、`UpsertCanvasProject`、最后 `FinalizeCanvasMutationReceipt` 用 `WHERE id = ? AND payload_digest = ?` 条件回填结果，影响行数不是 1 即失败（`canvas_mutation_receipts.go:34-47`）。
7. **回执与画布内容同事务**：事务失败不留「可重放的半成品」（文档 `backend-database.mdx:620`）；`result_json` 不含画布正文，旧格式残留字段在解码时被忽略并随保留期清理（`user_data.go:251-264`）。
8. **错误分类**：对象缺失与字段冲突映射为带 reason 的 409；revision 冲突返回可重试的 `canvas_concurrent_write`（客户端自动重放原请求）；租约冲突返回 `canvas_edit_lease_conflict`（`user_data.go:427-441`）。

**编辑租约的裁决**与 revision CAS 在同一事务：`checkCanvasEditLeases` 对比前后文档，任何被活跃租约覆盖的节点只要「正文类字段」变了，就必须由持票会话提交，否则整笔回滚（`backend/internal/repository/canvas_edit_leases.go:62-107`）。正文类字段的判定收得很窄——只有 text/markdown/script 节点的 `content`/`richText`、`prompt`、`composerContent` 和 `generationSpec.prompt`（`:125-148`）；位置、尺寸等高频字段不在内。租约的 acquire/renew/release 自身也要求在画布锁内调用（`:27-58`）：acquire 撞活跃异主租约报冲突，renew/release 要求会话与 token 双匹配，租约 30 秒到期（`:53-57`）。

**历史写入**（`SaveCanvasWithSnapshot`，`canvas_history.go:54-212`）：先校验当前与新快照引用的资源确实存在且属于本人（或属于已发布的官方资源），缺失则整笔失败并列出引用路径（`:151-178`）；迁移时损坏前像（修复/恢复场景）可显式放行（`:142-146`）；再决定是否捕获快照（revision 变了且距上次捕获超过时间窗，或强制），捕获时把资源引用行批量插入，最后按保留上限清理（`:97-110,187-206`）。快照资源行反过来保护物理对象：删除物理文件前查它是否仍被任何历史版本引用（`canvas_history.go:214-221`）。

写路径守卫清单（operations 事务内依次执行，任一失败整笔回滚）：

| 守卫 | 作用 | 位置 |
| --- | --- | --- |
| 画布行锁 | 串行化同一画布全部写入（含删除） | `canvas_mutation_receipts.go:12-18` |
| 回执裁决 | 同 ID 重放返回上次结果，摘要不同报冲突 | `user_data.go:298-312` |
| 对象基线 | 更新/删除要求对象存在 + `before`/`expected` 匹配 | `operations.go:67-99` |
| 首操作校验 | 新画布必须以 `create_canvas` 开头；已存在禁止重复创建 | `user_data.go:317-330` |
| 媒体与绑定校验（仅客户端路径） | 资源归属、就绪、空间绑定、断链修复 | `user_data.go:386-393` |
| 结构化配额 | payload 字节数增量检查（事务内先读用量再写入） | `user_data.go:411` |
| 编辑租约裁决 | 被租约覆盖节点的正文变更须持票 | `canvas_edit_leases.go:62-107` |
| 历史资源校验 | 快照引用的资源必须存在且归属本人（或官方共享） | `canvas_history.go:151-178` |

操作类型与基线语义（请求构造见 `backend/internal/canvas/operations.go:67-99`）：

| 操作 | 必带基线 | 语义 |
| --- | --- | --- |
| `create_canvas` | —（必须为首操作） | 显式建画布；已存在画布拒绝 |
| `create_node` | — | 显式建对象 |
| `patch_node` | `before`（对象级） | 字段补丁，`before` 不匹配即冲突 |
| `remove_node` | `expected` | 删除节点并连带删除其连线 |
| `create_connection` / `update_connection` / `remove_connection` | `expected` | 连线 CRUD，更新/删除要求存在 |
| `set_field` | `beforeValue`（字段级） | 画布级字段覆写 |

比较时排除生成产物类字段，否则 Agent 或媒体回写碰过的节点会让删除、连线更新整笔冲突（`operations.go:330` 注释）。

**多端整文档同步路径**（旧的 upsert 合同）是另一条不变量：客户端必须回传与服务端一致的 `revision`，缺失或冲突直接报「缺少画布版本，请保留本地草稿后重新加载画布」/`canvasRevisionConflict`（`user_data.go:455-462,481-489`）；两条写入路径共用同一 revision 水位，互不绕过。`viewport` 在这条路径上被服务端重置为默认值再还原成已存值（`:494-502`）。画布删除也有并发边界：Agent 仍在执行或收尾时返回 `canvas_agent_busy` 409，租约活跃时返回租约冲突（`:541-552`）。

## 5. 典型查询与支撑它的索引

| 查询 | 路径 | 支撑索引/手法 |
| --- | --- | --- |
| 用户画布列表倒序分页 | `CanvasProjectSummaries`（元数据投影，不带正文） | `idx_canvas_projects_user_updated`（`models_project.go:391,397`） |
| 项目页画布列表 | 同上，带 `project_id` | `idx_canvas_projects_user_project_updated`（`models_project.go:392`） |
| 画布元数据（不带 payload） | `CanvasProjectMetadata`（`canvas_history.go:35-39`） | 主键 + `Omit("payload_json")` 控制传输 |
| 快照列表（不带正文） | `CanvasSnapshots`（`canvas_history.go:41-46`） | `(canvas_id, revision)` 唯一索引 + 固定 Select 摘要列 |
| 重放查找回执 | `CanvasMutationReceiptForUser`（`canvas_mutation_receipts.go:20-24`） | `(user_id, canvas_id, mutation_id)` 唯一索引 |
| 该画布的活跃租约 | `CanvasEditLeases`（`canvas_edit_leases.go:21-25`） | 主键前缀 `(user_id, canvas_id)` + `expires_at` 过滤 |
| 判断资源能否物理删除 | `CanvasHistoryReferencesObject`（`canvas_history.go:214-221`） | `canvas_snapshot_resources.resource_id` 索引 + 按 `(endpoint, bucket, object_key)` 找同对象别名行 |
| 快照引用的历史资源反查 | `CanvasHistoryResourceReferences`（`canvas_history.go:242-252`） | `refs.resource_id` 索引 + join snapshots 取画布标题 |
| 历史引用阻断删除 | `RequireNoCanvasHistoryReferences`（`canvas_history.go:254-274`） | PostgreSQL 行锁读资源 + 引用计数 |
| 创作对话媒体保护 | `ResourceReferenceSnapshotExcludingAssets` 查 `creation_conversation_resources`（`backend/internal/repository/resource_reference.go:151-157`） | `resource_id` 索引（`creation_history.go:32`） |
| 过期回执分批清理 | `DeleteCanvasMutationReceiptsBefore`（`canvas_mutation_receipts.go:51-67`） | `created_at` 索引 + 每批 1000 条独立提交 |

## 6. 取舍与坑

- **文档行 vs 节点表**：这个项目两样都写过后选了文档行——`canvas_extensions.go` 里的节点表模型是残留证据。选文档行的决定性因素是 operations 协议：补丁以对象/字段基线作用于文档，事务里「读全文 → 应用 → 写全文」最简单。代价是每次编辑全量重写 payload、行锁串行化同一画布的所有写入。高频协作（多人同时编辑不同节点不互相阻塞）它做不到，编辑租约只防文本覆盖，不防「整画布串行」。需要真并发的画布应该上 CRDT 或节点行 + 事件表。
- **请求本身有硬上限**：单批最多 500 条 operations、最多 500 条编辑凭据，请求 ID 最长 160 字符、基线 revision 不能超过 JS 安全整数（`user_data.go:270-277`）；摘要由 `CanvasOperationsDigest` 对规范化请求计算（`:290`）。上限放在入口校验而不是数据库约束，错误在写事务开始前就返回。
- **幂等回执只存摘要**：迁移 v50（引入提交 `5f359f2b feat(canvas): 画布同步 - 新增操作事务、预演保存与并发恢复能力`）的表注释和 `user_data.go:251-252` 都记录了教训——早期回执把整份画布写进 `result_json`，表随编辑次数线性膨胀，升级后靠 7 天清理回收；PostgreSQL 删除行后磁盘空间不自动归还，需要 `VACUUM (FULL)` 或 `pg_repack`（文档 `backend-database.mdx:620`）。做幂等表时先想清楚「重放到底需要什么」：这里只需要响应摘要，因为 mutation 本身按字段基线重放是安全的。
- **回执过期不是正确性风险**：7 天后重放拿不到回执，但操作按 `before/expected` 基线重放，已生效的返回冲突或成为空操作（`canvas_mutation_receipts.go:49-50` 注释）。幂等键要配 TTL，否则表只增不减。
- **整文档保存要求显式 revision 是 UX 决策**：请求缺 revision 时返回 428「请保留本地草稿后重新加载画布」（`user_data.go:455-459`）——宁可让用户看到明确的冲突提示，也不静默接受可能覆盖他人编辑的写入。
- **PostgreSQL 的空间不自动归还**：回执是高频写入、按期删除的表，删除行后磁盘空间只供表内复用；要回收磁盘得在维护窗口 `VACUUM (FULL)` 或 `pg_repack`（文档 `backend-database.mdx:620`）。高频小表要预留这个运维动作。
- **编辑租约故意窄**：只保护正文类字段是正确的产品判断——位置拖拽冲突让最后写入赢即可，把租约扩到所有字段会让拖拽也互相冲突。照搬时最容易犯的错是把「文本所有权」扩成「节点所有权」。
- **租约的写入也走画布锁**：acquire/renew/release 都要求调用方先锁画布（`canvas_edit_leases.go:27`），这使「检查活跃租约 + 替换行」天然原子，不需要租约表自己的锁协议。代价是每次续租都参与画布行锁竞争；30 秒租期让续租频率可控。
- **迁移 v57（canvas_multi_session_sync）引入租约与部分索引**（提交 `d97faf0a`）：同批给 `tasks.agent_execution_ready` 回填并建 `idx_cloud_agent_canvas_active`、`idx_tasks_canvas_agent_reservation` 两个部分索引，让占用查询只检查活动执行（文档 `backend-database.mdx:509`）。租约表用复合主键而不是自增 ID，行数 = 活跃编辑数，过期靠扫描过滤，不需要后台清理任务。
- **迁移 v96（canvas_unified_text_nodes）是一次文档级 schema 演进**（提交 `fe998cea`）：把 `markdown/html/svg/chart/compare` 五种顶层节点统一为 `text` + `metadata.textFormat`，同时改写 `canvas_projects`、`canvas_snapshots`、Agent 撤销快照与创作批准基线四处 JSON；当前画布 revision 递增而历史快照保留原 revision；无法证明新撤销哈希的记录标 `not_undoable` 而不是猜（`backend/internal/database/canvas_node_model_migration.go:201`，规范化导致哈希变化的守卫在 `backend/internal/repository/canvas_document_boundary.go:22-45`）。教训：把结构塞进 JSON 的代价是每次演进都要写「懂业务语义」的数据迁移。
- **历史快照的资源保护靠引用行 + RESTRICT**：`canvas_snapshot_resources` 的存在让「回滚到旧版本」永远有文件可放，也让物理删除必须先查历史引用。反过来，它让资源删除路径多了一张必查表——快照保留上限因此不能设太大。
- **快照引用行的插入有分批护栏**：引用行 `CreateInBatches(refs, 200)` 批量插入（`canvas_history.go:193-201`）——大画布一次恢复可能带几百个媒体引用，单条 INSERT 循环和无限大 VALUES 都不是好选择。
- **媒体引用在校验时才展开**：画布 payload 里的 `resource:<id>` 引用只在保存事务里校验归属与就绪状态，不在数据库层建外键。这让画布可以引用官方共享资源等「非本人物理行」，但断链修复依赖保存时的补链逻辑，读旧文档可能遇到悬空引用。
- **内嵌媒体被结构性禁止**：同步数据里的 `data:image/` 等媒体 Data URL 在校验层直接拒绝，只允许 `resource:<id>` 引用（`user_data.go:658-686`）——防止画布把媒体正文搬进数据库行。文档同时写明「viewport 是本地视图状态，不进入远端 operations」（`backend-database.mdx:622`）：视图位置随 payload 存储但由服务端代管，客户端提交的值被剥离还原。
- **两条写入路径、一个水位**：operations（增量）与整文档 upsert（旧合同）共用同一 revision。增量路径是日常编辑的主路；整文档路径保留了「客户端全量提交 + 服务端 revision 相等才接受」的语义，为旧设备与导入保留入口。照搬时不要让第三条「直接覆盖 payload」的路径出现——那会让租约与回执全部失效。
- **客户端路径多一道断链修复**：非可信提交在写库前跑 `repairPurgedCanvasMediaReferences`，把已彻底删除资源的引用修复成占位，再校验媒体引用（`user_data.go:380-394`）——用户 purge 素材留下的悬空引用在下次保存时自愈，而不是永久 409。
- **画布删除也有守卫**：Agent 仍在执行或收尾时返回 `canvas_agent_busy` 409（`user_data.go:541-552`）——删除入口和写入入口一样要检查画布上的活动。
- **素材状态变化会反查画布**：素材更新与全量替换前先 `ValidateAssetCanvasReferences` / `ValidateAssetReplacementCanvasReferences`（`user_data.go:117-121,184-187`），不能把仍在画布里的资源从素材库移除或替换成别的资源。画布与素材是互相校验的闭环，不是单向引用。
- **快照是「有上限的保险」而不是无限历史**：保留上限 + 捕获时间窗（`canvas_history.go:97-110`）让历史表有界；需要更久的历史走导出而不是无限快照。同时 `reason` 列区分捕获动机（自动保存/修复/恢复），损坏前像的放行只对特定 reason 开启（`:142-146`）——审计时能回答「这份快照为什么存在」。
- **锁的获取顺序写进函数注释**：租约的变更与裁决都要求「已在画布锁内」，这个前提只存在于注释（`canvas_edit_leases.go:11,27`），不体现在类型系统里。照搬这类设计时，把「必须在哪个锁内调用」写成断言或单独的入口类型，比注释更可靠。
- **对话删除不动画布**：删除创作历史不会取消任务、删除素材或触发计费（文档 `backend-database.mdx:141`）；对话里的媒体引用行只保护资源不被孤儿清理，删除对话后该保护随之解除。
- **创作对话把「引用」提升为一等行**：媒体引用不藏在消息 JSON 里，而是单独一行（`creation_history.go:28-33`），孤儿清理按行判断「仅被对话引用」。消息正文可以清空（墓碑），引用行跟着消息删除即可——正文与引用两条生命周期分开建模。
- **同步限制是表设计的一部分**：单次请求 100 条 / 2 MiB、单条正文 256 KiB、对话 5000 条 / 16 MiB 正文（文档 `backend-database.mdx:141`）。上限按「请求」和「聚合」两个粒度分别给，避免单条大消息撑爆行、也避免整对话无限增长。

## 来源

- [oss] ddcat-ai/open-ai-canvas @ 037b5833，MIT（模型、仓储与服务代码见文中行号）。
- [doc] `docs/content/docs/backend/backend-database.mdx:613-626`（画布 operations 与幂等回执）、`:505-511`（画布多端协作）、`:180-186`（画布统一文本节点）、`:129-141`（创作对话同步）。
- [case] 提交 `5f359f2b`（v50 回执）、`d97faf0a`（v57 租约与部分索引）、`fe998cea`（v96 统一文本节点），用 `git log -S` 核对。

## 未核实

- `CanvasOperationsDigest` 的规范化细节（`backend/internal/canvas/operations.go`）未逐行读，只确认了操作类型清单与比较排除注释。
- `canvas_share` 的令牌签发与公共读取只读到模型与文档，未读完整 service。
- 创作对话同步的冲突合并（「同一消息冲突采用云端版本」）只在文档读到，未核对 `creation_history.go` 仓储实现。
- 结构化配额的完整阈值（各档配额值）只在文档读到，未读运行时策略代码。
- SQLite → PostgreSQL 搬迁时这些表的处理未读。

链回卡片：[ai-workbench-open-ai-canvas](../../cards/ai-workbench-open-ai-canvas.md)；全景见 [object-map](object-map.md)。Agent 对画布的受控写入（`cloud_agent_canvas_mutations`）在 [agent-runtime](agent-runtime.md)；画布引用的媒体与删除保护在 [assets-and-storage](assets-and-storage.md)。
