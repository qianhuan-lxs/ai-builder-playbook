# open-ai-canvas：AI 创作工作台的数据建模与数据库优化

> 一句话定位：open-ai-canvas（影策）是面向 AI 影视与短剧创作的画布式工作台，Go/Gin + GORM 后端同时支持 SQLite 与 PostgreSQL，最值得学的是它怎么用「一张任务宽表 + 数据库租约 + 条件更新」承载所有异步生成与计费，用「版本化迁移账本 + 校验和拒绝启动」管住 120 个版本的 schema 演进 [2]，以及渠道/逻辑模型两层结构怎么让上游接入与前台目录互不牵连。

## 概况

| 项 | 内容 |
| --- | --- |
| 项目 | ddcat-ai/open-ai-canvas @ 037b5833（本地完整克隆，带提交历史与版本化迁移账本） |
| 行业 | AI 创作工作台（画布、模型渠道中转、积分计费、云端 Agent、异步任务） |
| 技术栈与数据库 | Go 1.25 + Gin + GORM；SQLite（默认，嵌入单文件部署）与 PostgreSQL（受管部署）双支持；结构变化走 `migrate-schema` 版本化迁移并写入 `schema_migrations`，受管生产由独立迁移服务先迁移再启动（`docs/content/docs/backend/backend-database.mdx:543`） |
| 许可证 | MIT [1]。依据：仓库根 `LICENSE:1-3` 为标准 MIT 文本（Copyright (c) 2026 ddcat and Open AI Canvas contributors）。`NOTICE` 另声明：3D World Engine（世界引擎/3D 预演舞台）组件版权归上海造梦星辰数字科技有限公司并按 MIT 授权；第三方包各自按其声明许可，`web/public/icons` 产品名与商标归各自所有者 |
| 规模 | 表数量：**170 张**业务表。数法：`backend/internal/database/schema.go:17-177` 的 `Models()` 注册表 162 个模型结构（显式 157 个 + `teamModels()` 追加 5 个，`backend/internal/database/migration_team.go:10-12`），加注册表之外只由版本化迁移建的 8 张（官方素材 3 张 + 技能策展 5 张，见全景口径）。另有 2 张迁移账本元表（`schema_migrations`、`yingce_schema_migrations`）不计入业务表 |
| Schema 文件 | 模型结构 `backend/internal/model/`（58 个文件）；注册表 `backend/internal/database/schema.go:17-177`；迁移账本 `backend/internal/database/migrations.go:68-468`（主线 119 个迁移，`CurrentSchemaVersion = 120`，`:16`）与 `:840-847`（官方素材独立扩展链 4 个迁移）；数据库专题文档 `docs/content/docs/backend/backend-database.mdx`（873 行，逐版本写明升级影响与回退边界） |

两点阅读提示。第一，这是「迁移账本里有历史」的项目：`schema_migrations` 记录每个版本的名称与校验和，已应用版本的校验和变了就拒绝启动、库版本高于二进制也拒绝旧程序连接（`backend/internal/database/migrations.go:1585-1610`），下文多处「为什么这样设计」直接来自迁移的演进轨迹。第二，模型文件里有一批带 gorm 标签却不在注册表的结构（JSON 子文档、DTO），只有 `Models()` 注册表 + 专项迁移才是表的完整清单。

## 建模难题

1. **异步生成即资金流动**：每个任务都要「先冻结积分、成功结算、失败退还」，上游超时还可能「扣了没出图」。账单必须是下单时的价格快照，结算只读快照不反查现价，否则管理员改价会改到历史账单。
2. **上游异构**：几十个模型供应商各有协议、SKU 和计价（按张、按秒、按 Token、按规格组合），还要在用户面前收敛成一个干净的前台目录——渠道层与逻辑模型层必须分离，且归档模型不能破坏历史任务与账单的可读性。
3. **画布文档的并发与重放**：画布是浏览器端的大 JSON 文档，多端编辑、断网重发、Agent 与用户同时写。文档模型（一行 JSON + revision）要配上幂等回执与节点级租约才可用。
4. **计费维度持续增生**：Token 缓存写入价、分时与上下文价格、参考视频计费、图片按像素分档、团队与个人账户、货币兑换——每个维度都是一次迁移，旧订单的金额又不能重算。
5. **AI 资产的生命周期治理**：生成物是资源、素材、画布引用、任务产物的交叉引用网，物理删除要过全部引用检查；Agent 历史有热/冷分层与配额。
6. **SQLite 与 PostgreSQL 同构**：个人嵌入部署用 SQLite 文件，受管部署用 PostgreSQL，业务表、迁移、锁策略都要双方言可用（条件更新代替 `SELECT FOR UPDATE`、advisory lock 仅 PG）。

## 骨干实体关系

```mermaid
erDiagram
    users ||--o{ tasks : "提交"
    creation_runs ||--o{ creation_submissions : "提案项"
    creation_submissions ||--o| tasks : "批准后绑定"
    tasks ||--o{ route_attempts : "路由尝试"
    logical_models ||--o{ logical_model_revisions : "版本"
    logical_model_revisions ||--o{ logical_model_routes : "供应线路"
    logical_model_routes }o--|| channel_models : "落到"
    channel_models ||--o{ channel_model_price_tiers : "规格价格档"
    channel_models }o--|| model_channels : "所属渠道"
    tasks ||--o| billing_orders : "计费单"
    billing_orders }o--|| credit_accounts : "结算账户"
    credit_accounts ||--o{ credit_ledger_entries : "流水"
    teams ||--o{ team_memberships : "成员"
    users ||--o{ canvas_projects : "画布"
    canvas_projects ||--o{ canvas_mutation_receipts : "操作回执"
    tasks ||--o{ cloud_agent_executions : "Agent 轮次载体"
    cloud_agent_executions ||--o{ cloud_agent_canvas_mutations : "画布变更"
    users ||--o{ resources : "媒体资源"
```

未画入但重要的关系：`resources` 是图片/视频/音频的物理载体，素材（`assets`）、画布节点、任务产物都引用它；`model_channels.website_id` 把多 Key 归到一个渠道网站；`credit_accounts` 主键是业务化字符串（`personal:<uid>`、`team_pool:<teamId>`），三类账户共用一张余额表。

## 子域与深读

全部 170 张业务表按子域的全景清单见 [object-map](../detail/ai-workbench-open-ai-canvas/object-map.md)。每个子域每张表的全部字段——列名、Go 类型、类型标签、约束、索引——见「表结构」一列的文件，它们由 `scripts/extract/open-ai-canvas.mjs` 从结构体定义逐列提取，不做概括。

| 子域 | 解决什么问题 | 表数 | 深读 | 表结构 |
| --- | --- | --- | --- | --- |
| 异步任务与创作运行时 | 租约执行、取消与恢复、提案审批、文本事件流 | 9 | [async-tasks](../detail/ai-workbench-open-ai-canvas/async-tasks.md) | [schema](../detail/ai-workbench-open-ai-canvas/schema/async-tasks.md) |
| 模型渠道与逻辑模型 | 上游接入、SKU 价格档、前台目录与供应线路 | 12 | [channels-and-models](../detail/ai-workbench-open-ai-canvas/channels-and-models.md) | [schema](../detail/ai-workbench-open-ai-canvas/schema/channels-and-models.md) |
| 积分与计费 | 三类账户、流水幂等、账单快照 | 6 | [credits-and-billing](../detail/ai-workbench-open-ai-canvas/credits-and-billing.md) | [schema](../detail/ai-workbench-open-ai-canvas/schema/credits-and-billing.md) |
| 支付与订单 | 插件化支付、回调收件箱、对账、返佣 | 9 | 见全景「支付与订单」小节 | [schema](../detail/ai-workbench-open-ai-canvas/schema/payment-and-orders.md) |
| 画布 | 文档 + revision、操作回执、节点租约、分享 | 6 | [canvas](../detail/ai-workbench-open-ai-canvas/canvas.md) | [schema](../detail/ai-workbench-open-ai-canvas/schema/canvas.md) |
| Agent 运行时与记忆 | 执行检查点、事件/消息日志、冷归档、跨会话记忆 | 16 | [agent-runtime](../detail/ai-workbench-open-ai-canvas/agent-runtime.md) | [schema](../detail/ai-workbench-open-ai-canvas/schema/agent-runtime.md) |
| MCP 连接与外部工具 | 市场模板、个人/平台连接、用户授权、工具执行回执、存储预算 | 5 | [mcp](../detail/ai-workbench-open-ai-canvas/mcp.md) | [schema](../detail/ai-workbench-open-ai-canvas/schema/mcp.md) |
| 媒体资源与存储 | 资源元数据、删除 outbox、上传预留、容量套餐 | 14 | [assets-and-storage](../detail/ai-workbench-open-ai-canvas/assets-and-storage.md) | [schema](../detail/ai-workbench-open-ai-canvas/schema/assets-and-storage.md) |
| 用户素材库 | 素材身份、不可变版本、项目引用与候选 | 9 | 见全景「用户素材库」小节 | [schema](../detail/ai-workbench-open-ai-canvas/schema/user-library.md) |
| 日志与统计 | 请求日志、登录/邮件日志、匿名访问事件、审计 | 7 | [logs-and-observability](../detail/ai-workbench-open-ai-canvas/logs-and-observability.md) | [schema](../detail/ai-workbench-open-ai-canvas/schema/logs-and-observability.md) |
| 项目与生产 | 章节、旧分镜工作流、任务-领域对象关联 | 13 | 见全景「项目与生产」小节 | [schema](../detail/ai-workbench-open-ai-canvas/schema/projects-and-production.md) |
| 短剧批产 | 小说→成片流水线（控制面、剧情段、调度作业） | 8 | 只在全景里列出，未展开 | [schema](../detail/ai-workbench-open-ai-canvas/schema/drama-batch-production.md) |
| 电商创作 | 电商 Agent 项目、知识库、页面产物 | 9 | 见全景「电商创作」小节 | [schema](../detail/ai-workbench-open-ai-canvas/schema/ecommerce-creation.md) |
| 账号与身份 | 本地账号、第三方身份、分组计价参数 | 12 | [identity-team-plugin](../detail/ai-workbench-open-ai-canvas/identity-team-plugin.md) | [schema](../detail/ai-workbench-open-ai-canvas/schema/identity.md) |
| 团队空间 | 公司-小组两级、成员历史、跨空间素材发布 | 4 | [identity-team-plugin](../detail/ai-workbench-open-ai-canvas/identity-team-plugin.md) | [schema](../detail/ai-workbench-open-ai-canvas/schema/team-spaces.md) |
| 插件与技能 | 两级开关、技能不可变版本、策展分类 | 13 | [identity-team-plugin](../detail/ai-workbench-open-ai-canvas/identity-team-plugin.md) | [schema](../detail/ai-workbench-open-ai-canvas/schema/plugins-and-skills.md) |
| 平台配置与公告 | 键值配置、公告与已读、提示词模板、生成工具 | 11 | 见全景「平台配置与公告」小节 | [schema](../detail/ai-workbench-open-ai-canvas/schema/platform-config.md) |
| 官方素材与灵感 | 平台侧素材库（独立迁移链）、姿势库、灵感同步 | 6 | 见全景「官方素材与灵感」小节 | [schema](../detail/ai-workbench-open-ai-canvas/schema/official-assets-and-inspiration.md) |
| 反馈与其他 | 用户反馈收件箱 | 1 | 见全景「反馈与其他」小节 | [schema](../detail/ai-workbench-open-ai-canvas/schema/feedback-and-misc.md) |

## 骨干表逐列解读

以下 18 张骨干表覆盖全部核心子域。每张按「用途 → 表结构 → 非显然列 → 主要查询与索引」展开；`id`、时间戳、普通外键等常规列合并带过。其余 152 张见 [object-map](../detail/ai-workbench-open-ai-canvas/object-map.md)。

### 1. tasks —— 所有异步生成的唯一载体

用途：文本、图片、视频、音频、Agent 轮次共用一张任务表，worker 靠数据库租约领取 [3]。

表结构（`backend/internal/model/models_task.go:9-71`）：36 位主键；`user_id`/`project_id`/`type`/`operation`/`status` 等常规列；`input_json`/`result_json`/`text_draft` 三个 text 大字段。

非显然列：`lease_owner`+`lease_expires_at`（:55-56）是执行权真相；`next_poll_at`（:54）驱动轮询型上游回查；`provider_cancel_*` 五列（:47-52）把「上游取消」做成有重试节拍的子状态机；`route_run`（:44）只在用户主动重试时递增，区分「重试」与「续跑」；`creation_submission_id`（:22）可空唯一，反向钉住批准的提案项；`submission_hash`（:23）识别重复提交；`media_recovery_json`（:60）是加密的服务端恢复检查点；`created_at_epoch`（:69）由 `BeforeCreate` 派生（:73-82），SQLite 时间过滤走裸列。

主要查询与索引：worker 领取走 `idx_tasks_claim (status, lease_expires_at, created_at)`（PostgreSQL 加 `SKIP LOCKED`，`backend/internal/repository/repository_tasks.go:60-102`）；前端列表走 `idx_tasks_user_project_created`；取消重试走 `idx_tasks_provider_cancel`；管理端时间过滤走 `idx_tasks_created_epoch`。

### 2. task_text_delta —— 文本流的游标即主键

用途：文本任务的流式增量存档，支持断线续读。

非显然列（`backend/internal/model/models_task.go:85-94`）：`(task_id, sequence)` 唯一索引（:88-89）既是幂等键也是 SSE 游标；`expires_at`（:93）限定可回放窗口，最终正文归并进 `tasks.result_json`、失败草稿进 `tasks.text_draft`，增量表可以清旧。`GET /tasks/:id/text-events` 的 `Last-Event-ID`/`?after=` 都解析成 sequence 整数（`backend/internal/handler/routes.go:159-175,272-293`）。

### 3. creation_runs —— 创作 Agent 的执行权与对话分离

用途：创作 Agent 的服务端权威运行状态。

非显然列（`backend/internal/model/models_creation.go:6-25`）：`(user_id, client_key)` 唯一（:8-9）；`execution_epoch`+`execution_owner`+`lease_expires_at`（:13-15）管执行权；`state_json` 注释明说是「不可信对话状态」；`approved_operations_json`+`approved_canvas_json`（:20-21）把批准基线整体落库，Agent 操作只能基于这份基线。

### 4. creation_submissions —— 一项提案至多一个任务

用途：提案中每个生成项的报价、审批与任务绑定。

非显然列（`backend/internal/model/models_creation.go:27-44`）：`(run_id, item_key)` 唯一 + `task_id` 可空唯一（:30-41）两把锁保证「批准一项只生成一个任务」；`quote_json`+`price_signature`（:36-37）固化报价，过期、撤销、哈希不符都拒绝执行。

### 5. model_channels —— 渠道是凭据边界

用途：系统渠道与用户自定义渠道的连接配置。

非显然列（`backend/internal/model/models_channel.go:9-36`）：`api_key`/`secret_key`/`headers_json` 全部 `json:"-"`，凭据进不了任何投影；`public_alias`（:17）是留而不用的废弃列，注释写明只为旧迁移保留；`proxy_url`（:26）渠道级出站代理；`website_id`（:10）多 Key 归组但生成路由仍走渠道；`scope`（:13）区分 system/user。软删除 `deleted_at`（:35）。

主要查询与索引：`enabled`、`scope` 单列索引；`catalog_provider_id`（:32）服务来源展示与「已接入」计数。

### 6. channel_models —— 展示名与调用标识解耦

用途：渠道内可调用模型的能力与标量价格。

非显然列（`backend/internal/model/models_channel.go:43-84`）：`(channel_id, model_key)` 部分唯一索引 `WHERE deleted_at IS NULL`（:45-46）——软删后同名可重加；`display_name` 跨渠道分组、`channel_label` 二级别名（:48-49）；`protocol` varchar(64)（:55）由迁移 v59 从 32 扩容（`backend/internal/database/migrations.go:990-995`）；`protocol_release`（:56）绑定协议包 SHA-256；标量价格五列只为兼容，新报价必须命中价格档（:78-80 注释）；`capability_config_json`（:70）承载上下文窗口、识图上限、思考档位等能力合同，全走 JSON 不加列。

### 7. channel_model_price_tiers —— 规格选择器做唯一键

用途：按规格组合（分辨率 × 秒数 × 操作等）的上游 SKU 与价格。

非显然列（`backend/internal/model/models_channel.go:91-122`）：`selector_key` 是规范化后的选择器 JSON，`(channel_model_id, selector_key)` 部分唯一（:95-96）；旧 `resolution`/`video_seconds` 列只留兼容（:99-100）；`cost_*` 嵌入列（:93）存管理员成本价，不进用户 API；`token_price_rules`（:110-111）存分时与上下文价格规则（最多 48 条，`backend/internal/model/token_price_rules.go:21-35`）；`reference_video_*_price`（:114-115）在模型开关开启且请求挂参考视频时替代基础价。

主要查询与索引：报价查询走 `idx_channel_model_price_tier_active` 部分唯一索引；迁移 v1 的选择器升级会拒绝重复选择器（`backend/internal/database/schema.go:302-315`）。

### 8. logical_models —— 归档不是删除的前台目录

用途：前台模型目录项，由系统渠道模型投影生成。

非显然列（`backend/internal/model/models_logical_model.go:13-43`）：`code` 部分唯一仅限 `archived_at IS NULL`（:16，迁移 v8 换索引，`backend/internal/database/migrations.go:1289-1300`）；`archived_at` 只藏目录，历史任务与账单仍读主体（:39-40）；`revision_sequence`（:24）数据库原子递增版本号；`source_channel_model_id`（:28）标记投影来源，活动投影有部分唯一索引（`backend/internal/database/schema.go:224-229`）。版本（`logical_model_revisions`，:46-54）与供应线路（`logical_model_routes`，:56-65）各自带复合唯一索引；任务每次尝试落一行 `route_attempts`（:67-85，`(task_id, route_run, attempt_number)` 唯一）。

### 9. billing_orders —— 整行是下单时的价格快照

用途：生成任务的计费单（预授权 → 结算 → 退款）。

非显然列（`backend/internal/model/models_finance.go:47-127`）：`(user_id, idempotency_key)` 唯一（:54-61）；`price_tier_id+price_tier_version`（:66-67）钉住命中的价格档版本；`user_group/price_currency/currency_rate_microcredits`（:76-80）固化分组与货币换算；`charge_limit_set`（:86）区分「授权零价」与「不封顶」；Token 用量四列的口径写在注释里（input 已含缓存命中与写入，:104-108）；`video_formula_tokens`（:110）固化上游无用量时的公式结算量；`token_price_rules_json`+`token_price_rule`（:101-103）存候选规则快照与命中序号，快照损坏结算报错不回退（`backend/internal/model/token_price_rules.go:122-132`）。

### 10. credit_accounts —— 业务化主键的余额表

用途：个人 / 团队资金池 / 团队成员三类账户共用。

非显然列（`backend/internal/model/models_finance.go:5-20`）：主键是 `personal:<uid>` 等业务化 ID（`backend/internal/model/team_wallet.go:17-19`），`BeforeCreate` 按账户类型校验归属字段后生成（:21-45），串户在写入前就被拒绝；`version`（:17）乐观锁；图片/视频专享余额与冻结分桶（:13-16）由迁移 v111 补列，媒体任务先扣专享池再扣通用池。

### 11. credit_ledger_entries —— 行内带余额快照的流水

用途：积分全部变动的 append-only 流水。

非显然列（`backend/internal/model/models_finance.go:22-45`）：`reference_key` 全局唯一（:43）当幂等键（支付、返佣、兑换共用一套口径）；每行存 `*_delta` 与 `*_after` 余额快照（:31-34），余额怀疑不对时流水能独立复盘；`type` 十种枚举（`backend/internal/model/models.go:84-94`）覆盖充值、冻结、消费、退款、返佣、团队划转。

### 12. canvas_projects —— 一行 JSON + 递增 revision

用途：画布当前文档。

非显然列（`backend/internal/model/models_project.go:389-398`）：`payload_json` 整文档存储（:393），节点不逐行建表；`revision` 非空默认 1（:394）单调递增，所有写入走 operations 服务并校验 revision，迟到更新不能隐式重建（文档 `docs/content/docs/backend/backend-database.mdx:617`）。历史快照在 `canvas_snapshots`/`canvas_snapshot_resources`（`backend/internal/model/models_canvas_history.go:6-25`）。

### 13. canvas_mutation_receipts —— 幂等回执只存摘要

用途：浏览器响应丢失/刷新后用同一 `mutationId` 重放画布操作。

非显然列（`backend/internal/model/models_canvas_sync.go:25-34`）：`(user_id, canvas_id, mutation_id)` 唯一（:27-29）；`payload_digest`（:30）同 ID 不同载荷返回冲突；`result_json`（:31）只存恢复摘要不含画布正文——早期版本存整份画布且不清理，表随编辑线性膨胀，之后改为 7 天后台分批清理（文档 :620）；回执与画布内容、revision 同事务提交。

### 14. cloud_agent_executions —— 控制字段与正文分离的检查点

用途：云端 Agent 每轮的持久化执行状态。

非显然列（`backend/internal/model/cloud_agent.go:6-30`）：`revision`（:10）CAS 更新；`state_json`（:27）有界，含技能快照、工具调用、审批与压缩检查点；`canvas_id/active_task_id/media_task_id/cleanup_pending`（:20-23）是「控制字段」，注释写明即使 transcript 损坏也要可写——迁移 v14 为旧运行回填这些字段，损坏记录保留根任务进入安全收尾（`backend/internal/database/migrations.go:1077-1122`）。事件与消息在 `(run_id, sequence)` 复合主键的 append-only 两表（:56-72）；终态 gzip 冷归档在 `cloud_agent_history_archives`（:35-42），不计入热历史配额。

### 15. cloud_agent_canvas_mutations —— 撤销的前提是留痕

用途：Agent 对画布的一次原子变更，供撤销与审计。

非显然列（`backend/internal/model/cloud_agent.go:77-91`）：`before_snapshot_hash/after_snapshot_hash`（:84-85）+ `before_json`（:86）留前后状态；无法安全快照时标 `not_undoable` 而不是截断正文（:75-76 注释；迁移 v96 对无法证明新哈希的记录批量标记，文档 :184）；`undone_at`（:90）只允许一次撤销语义。

### 16. resources —— 上传幂等与位置绑定的媒体主表

用途：图片/视频/音频等媒体资源的元数据与存储位置引用。

非显然列：`upload_key` 存客户端幂等键的 SHA-256，`(user_id, upload_key)` 唯一（迁移 v4，`backend/internal/database/migrations.go:1209-1222`）——响应丢失重传复用同一对象，不产生第二份物理文件；`storage_setting_id` 固定绑定创建时的不可变存储位置（`backend/internal/model/models_platform.go:133-145` 的位置表），历史资源不随当前配置切换（文档 :828-835）；缩略图元数据由迁移 v41 补列，与原图共用一条记录。

### 17. api_call_logs —— 每次上游调用一行证据

用途：请求级调用日志，管理端争议排查与用量统计的数据源。

非显然列（`backend/internal/model/models_channel.go:131-193`）：协议插件四列（:124-129）按实际调用固化插件版本；`generation_content_json`（:188）只为新视频根请求存脱敏提示词与资源引用（迁移 v98）；`cache_write_tokens`（:169）写日志时归一各家协议 usage 口径；一组 `gorm:"-"` 投影列（:137-150）让用户名/渠道名等可变显示不入库。

主要查询与索引：user/channel/model/status/kind 五条组合索引各对齐一条管理端过滤路径（:134-191），加 epoch 时间索引。

### 18. team_memberships —— 成员历史就是多行

用途：团队成员关系，离队保留历史。

非显然列（`backend/internal/model/models_team.go:34-42`）：`(team_id, user_id)` 部分唯一仅约束 `status='active'`（:36-37）；`ended_at`（:41）记录离队，再加入生成新行不继承旧账户（文档 :74）；团队两级组织靠 `teams.parent_id` 空串=根空间（:28）。团队账户与划拨见 [credits-and-billing](../detail/ai-workbench-open-ai-canvas/credits-and-billing.md)。

## 性能与数据库优化

- **epoch 派生列救活 SQLite 时间过滤**：迁移 v56 给 `api_call_logs`、`tasks` 加 `created_at_epoch`（Unix 秒），回填存量并建索引，SQLite 范围查询用裸列；`BeforeCreate` 派生新值（`backend/internal/database/migrations.go:1365-1378`；`backend/internal/model/models_task.go:73-82`）。
- **部分唯一索引处理三种「例外」**：软删除后允许重加（`idx_channel_model_key_active WHERE deleted_at IS NULL`，`backend/internal/model/models_channel.go:45-46`）、归档后允许复用 code（`idx_logical_models_code WHERE archived_at IS NULL`，:16）、空值不参与唯一（`idx_users_phone_nonempty WHERE phone <> ''`，`backend/internal/database/schema.go:230-233`）。
- **部分索引收敛活动行**：Agent 占用查询只需活动执行与未就绪根任务，迁移 v57 建两个部分索引让查询不扫终态历史（`backend/internal/database/canvas_collaboration.go:27-33`；文档 :509）。
- **组合索引对齐读路径**：任务领取 `(status, lease_expires_at, created_at)`、取消重试 `(status, provider_cancel_status, next_check_at)`、日志五条过滤路径组合索引、长篇项目读取的 8 条组合索引（`backend/internal/model/models_task.go:26-69`；`backend/internal/model/models_channel.go:134-192`；文档 :750-759）。
- **冷热分层压缩**：终态 Agent 运行 gzip 归档，热历史配额账本单独计数（`backend/internal/model/cloud_agent.go:35-42`；迁移 v110）。
- **预聚合日活**：`(day, user_id)` 唯一的计数器表替代按日志扫描（`backend/internal/model/models_platform.go:5-19`）。
- **连接池与锁按方言区分**：PostgreSQL 30 连接、SQLite 8 连接（`backend/internal/database/database.go:56-65`）；SQLite DSN 开 WAL + busy_timeout + NORMAL 同步（:35）；任务领取 PG 用 `FOR UPDATE SKIP LOCKED`、SQLite 用条件更新（`backend/internal/repository/repository_tasks.go:60-102`）；迁移全过程拿 PG advisory 事务锁防并行迁移（`backend/internal/database/migrations.go:38,1382-1386`）。
- **保留期清理**：邮件日志 90 天、站点事件 365 天（单槽租约 worker 分批删）、画布回执 7 天、Agent 热历史按 MiB 配额（文档 :170,215,618,114）。
- **大表迁移纪律**：换外键先回填再验证、有悬空引用即中止（`backend/internal/database/schema.go:367-493`）；账号账户主键重建在事务内逐账户核对余额后才删旧表（`backend/internal/database/migration_team.go:40-76`）。

## 可迁移的建模模式

| 模式 | 这个项目怎么做 | 证据（`路径:行号`） |
| --- | --- | --- |
| 任务与队列（租约 + fencing） | worker 领取即写租约，续租带 `lease_owner + expires_at > now` 条件，过期任务可被接管；所有写路径过租约闸 | `backend/internal/repository/repository_tasks.go:60-118,198-204` |
| 幂等与去重 | 账单 `(user_id, idempotency_key)` 唯一、提案项 `(run_id, item_key)` 唯一、上传 `(user_id, upload_key)` 唯一、团队划拨三元组唯一；MCP 外部调用的回执 ID 由「用户 + 运行 + 调用」哈希得出，`INSERT … ON CONFLICT DO NOTHING` 先占位再触网，结果不确定不自动重发 | `backend/internal/model/models_finance.go:54-61`；`backend/internal/model/models_creation.go:30-41`；`backend/internal/database/migrations.go:1209-1222`；`backend/internal/model/team_wallet.go:63-69`；`backend/internal/integrations/mcp/execution.go:223-229`；`backend/internal/repository/mcp.go:228-241` |
| 账本与流水 | 流水 append-only，行内存 delta 与 after 余额快照，`reference_key` 全局唯一幂等 | `backend/internal/model/models_finance.go:22-45` |
| 乐观锁 | 账户 `version`、Agent 执行与 MCP 连接 `revision`、画布 `revision`，全部条件更新（CAS） | `backend/internal/model/models_finance.go:17`；`backend/internal/model/cloud_agent.go:10`；`backend/internal/model/models_project.go:394` |
| 悲观锁（advisory + SKIP LOCKED） | PG 任务领取 `FOR UPDATE SKIP LOCKED` 跳过竞争行；迁移全程 advisory 事务锁；账号级事务 advisory lock 保护计费预留 | `backend/internal/repository/repository_tasks.go:68-70`；`backend/internal/database/migrations.go:38,1382-1386` |
| 状态机 | 任务/账单/邀请状态流转全部用 `WHERE status = 期望值` 条件更新守卫，0 行更新即冲突 | `backend/internal/repository/repository_tasks.go:253-315` |
| 软删除（部分唯一索引绕开已删行） | GORM DeletedAt + 唯一索引带 `WHERE deleted_at IS NULL`，软删后同名可重建 | `backend/internal/model/models_channel.go:45-46`；`backend/internal/database/schema.go:214-217` |
| 审计与历史版本 | 前台模型不可变 revision、路由尝试逐行留痕、管理员审计 append-only、技能两个「管理员改过」时间戳 | `backend/internal/model/models_logical_model.go:46-85`；`backend/internal/model/models.go:24-34`；`backend/internal/model/models_platform.go:195-198` |
| 多租户隔离（内容归属键） | 个人内容归属键是账号 ID，团队内容是 `t:<teamId>` 内容键；团队从零开始不搬个人数据 | `backend/internal/model/models_team.go:8-10`；`docs/content/docs/backend/backend-database.mdx:77` |
| JSON 灵活字段 | 模型能力合同、作品设置、平台配置（带版本化合同）、分时价格规则全走 JSON text 列，旧数据读取补默认值 | `backend/internal/model/models_channel.go:70`；`backend/internal/model/models_platform.go:21-27` |
| 权限与 ACL | 分组-渠道绑定表、平台素材组逐用户授权、MCP 连接授权表，管理员无隐式豁免 | `backend/internal/model/models_user_group.go:44-48`；`backend/internal/model/models_platform.go:114-120`；`backend/internal/model/models_mcp.go:37-40` |
| 身份与凭据映射 | `(provider, subject)` 唯一的身份表独立于账号表；短命凭据（state/验证码/票据）一律存哈希 | `backend/internal/model/models_identity.go:37-74` |
| 租户内业务编号 | `id_sequences` 表发 CHANNEL/MODEL 等可读前缀 ID，按业务表最大值校准且只进不退 | `backend/internal/database/prefixed_ids.go:20-45` |
| 计数器与反范式 | `created_at_epoch` 派生列、日活计数器表、订单固化金额与命中规则序号 | `backend/internal/model/models_task.go:73-82`；`backend/internal/model/models_platform.go:5-19` |
| 限流与配额 | Agent 热历史字节账本、MCP 存储预算、上传容量预留、每日上传用量表 | `backend/internal/model/agent_storage_usage.go:46-50`；`backend/internal/model/upload_reservation.go:7-13`；`backend/internal/model/models_platform.go:147-154` |
| 缓存与一致性（幂等回执） | 画布操作回执表唯一身份 + 载荷摘要 + 7 天清理，响应丢失后安全重放 | `backend/internal/model/models_canvas_sync.go:25-34` |
| 通用附件与引用 | 素材/画布/任务对资源的引用纳入删除保护，物理删除走 outbox（`resource_deletion_jobs`） | `backend/internal/model/models_project.go:70-87` |
| 其他（迁移账本与校验和） | `schema_migrations` 记录版本/名称/校验和，不一致拒绝启动；旧程序拒绝连高版本库 | `backend/internal/database/migrations.go:48-55,1585-1610` |

## 来源

- [1] [oss] ddcat-ai/open-ai-canvas @ 037b5833，MIT。仓库根 `LICENSE`、`NOTICE`；模型层 `backend/internal/model/`；注册表与迁移 `backend/internal/database/schema.go`、`backend/internal/database/migrations.go`。
- [2] [doc] 项目数据库专题文档 `docs/content/docs/backend/backend-database.mdx`（逐 schema 版本说明升级影响与回退边界）。
- [3] [oss] 任务/租约/取消实现 `backend/internal/repository/repository_tasks.go`、事件游标 `backend/internal/handler/routes.go`。

## 未核实

- 渠道 API Key 与 S3 凭据的加密实现（确认字段不序列化、`.settings-key` 参与加密，但未读加解密代码）。
- worker 数量与租约时长的生产配置值（代码里是参数，未读部署默认值）。
- 短剧批产、支付插件双架构的运行时行为（本篇按全景口径收录表清单，行为细节未展开）。
- `model_pricings` 的写入与消费方、`login_logs` 的保留策略：见 [logs-and-observability](../detail/ai-workbench-open-ai-canvas/logs-and-observability.md) 的未核实节。
