# open-ai-canvas 领域对象全景

> 基线：ddcat-ai/open-ai-canvas @ 037b5833（MIT；本地完整克隆）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

## 口径

- **数了什么**：`backend/internal/database/schema.go:17-177` 的 `Models()` 注册表里全部 162 个模型结构（显式列出 157 个，另 5 个由同文件调用的 `teamModels()` 追加，见 `backend/internal/database/migration_team.go:10-12`），外加注册表之外只由版本化迁移创建的 8 张表：`official_assets` / `official_asset_imports` / `official_asset_recommendations`（独立 `yingce_schema_migrations` 账本，`backend/internal/database/migrations.go:840-847`）和 5 张技能策展表（迁移 v46/v47，`backend/internal/database/migrations.go:163-164` → `backend/internal/database/skill_curation.go:10`、`backend/internal/database/skill_curation_roots.go:10`）。合计 **170 张业务表**。
- **没数什么**：两张迁移账本元表 `schema_migrations`（`backend/internal/database/migrations.go:48-55`）与 `yingce_schema_migrations`（`:57-59`）不计入业务表；`backend/internal/model/` 下 40 余个纯 JSON 子文档结构（如 `TokenPriceRule`、`TaskExecutionDiagnostic`、`EcommercePlan`）不是表，不计入；`backend/internal/repository/canvas_extensions.go:14-17` 读取 `model.Canvas`（`backend/internal/model/canvas_extensions.go:10`）查询 `canvases` 表，但该结构不在注册表、也没有任何迁移建过这张表，全仓库无调用方，判定为死代码，不计入。
- **Schema 定义位置**：模型结构在 `backend/internal/model/`（58 个文件）；注册表在 `backend/internal/database/schema.go:17-177`；版本化迁移账本在 `backend/internal/database/migrations.go:68-468`（主线 119 个版本，当前 `CurrentSchemaVersion = 120`，`:16`）与 `:840-847`（出彩扩展链 4 个版本）。
- **命名**：GORM 按蛇形复数约定派生表名，仅 `official_*` 三张表显式声明 `TableName()`（`backend/internal/model/models_official_asset.go:78,118,199`）。文中表名按此约定书写。

## 异步任务与创作运行时（9 张）

所有生成类操作（文本、图片、视频、音频、Agent 轮次）都收敛到一张 `tasks` 大表，worker 用数据库租约领取；文本任务的事件流、创作 Agent 的提案审批、多端会话历史各有伴生表。深读见 [async-tasks](async-tasks.md)。

本子域每张表的全部字段（列、Go 类型、类型标签、约束与索引）见 [schema/async-tasks.md](schema/async-tasks.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| tasks | 全部异步生成任务的唯一载体 | user_id/project_id/channel_model_id 等全套索引；`lease_owner`+`lease_expires_at` 租约；`submission_hash` 识别同一提交 | 一张宽表承载所有任务类型，用 type/operation 字段区分，而不是一类型一张表 | 是 |
| task_text_delta | 文本任务流式增量存档 | `(task_id, sequence)` 唯一（`backend/internal/model/models_task.go:88-89`）；`expires_at` 支持过期清理 | 增量只存可回放窗口，最终正文归并进 tasks.result_json | 是 |
| task_logs | 任务执行日志行 | task_id、trace_id、request_id 均带索引（`backend/internal/model/models_task.go:96-106`） | 常规 | 否 |
| results | 任务产物行 | task_id 索引；kind/url/payload 文本 | 与 task_text_delta 同批终态写入 | 否 |
| creation_runs | 创作 Agent 的服务端权威运行状态 | `(user_id, client_key)` 唯一（`backend/internal/model/models_creation.go:8-9`）；execution_epoch + 租约列 | 执行权与对话状态分离，state_json 只是不可信输入 | 是 |
| creation_submissions | 提案中每个生成项的报价与审批 | `(run_id, item_key)` 唯一、task_id 唯一（`backend/internal/model/models_creation.go:30-41`） | 一项提案至多产生一个任务，靠两把唯一约束保证 | 是 |
| creation_conversations | 多端创作对话 | `(user_id, id)` 复合主键；独立 metadata_revision 与 revision（`backend/internal/model/creation_history.go:6-15`） | 永久 deleted 标记阻止旧设备复活对话 | 否 |
| creation_conversation_messages | 对话消息 | 三列复合主键；逐条 revision + 稳定 sequence（`backend/internal/model/creation_history.go:17-26`） | 删除清空正文但保留 tombstone 行 | 否 |
| creation_conversation_resources | 对话引用的媒体 | 四列复合主键（`backend/internal/model/creation_history.go:28-33`） | 让「仅被对话引用」的资源不被孤儿清理 | 否 |

## 模型渠道与逻辑模型（12 张）

把「用户面对什么模型」和「实际调用哪个上游」拆成两层：渠道层管连接与 SKU 价格，逻辑模型层管前台目录与供应线路；每次路由尝试落一行审计。深读见 [channels-and-models](channels-and-models.md)。

本子域每张表的全部字段（列、Go 类型、类型标签、约束与索引）见 [schema/channels-and-models.md](schema/channels-and-models.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| model_channels | 系统渠道与用户自定义渠道的连接配置 | scope 区分 system/user；APIKey/SecretKey/HeadersJSON 不序列化；gorm.DeletedAt 软删除（`backend/internal/model/models_channel.go:9-36`） | 凭据列全部 `json:"-"`，任何投影都带不出去 | 是 |
| channel_models | 渠道内的可调用模型与标量价格 | `(channel_id, model_key)` 部分唯一索引仅约束未删除行（`backend/internal/model/models_channel.go:45-46`） | 展示名与调用标识解耦：display_name 跨渠道分组，channel_label 二级 | 是 |
| channel_model_price_tiers | 按规格组合的上游 SKU 与价格档 | `(channel_id?)` `(channel_model_id, selector_key)` 部分唯一（`backend/internal/model/models_channel.go:95-96`）；CostPricing 嵌入列存管理员成本价 | 规格选择器规范化成 selector_key 当唯一键，旧 resolution 列只留兼容 | 是 |
| channel_websites | 渠道网站（同一 Base URL 的多 Key 分组） | 不存 Key；公共请求头只允许格式类白名单（`backend/internal/model/channel_website.go:47-54`） | 「网站」是管理边界，生成路由仍走渠道 | 否 |
| channel_catalog_snapshots | 每个 Key 最近一次成功读取的上游目录 | channel_id 即主键（`backend/internal/model/channel_website.go:27-32`） | 读取失败不覆盖成功快照 | 否 |
| channel_protocol_selections | 网站 × 上游型号 × 能力 → 协议的人工选择记录 | 复合索引 `(website_id, provider_model_key, capability)`（`backend/internal/model/channel_website.go:34-43`） | 只存选择事实，不存协议模板 | 否 |
| logical_models | 前台模型目录项 | `code` 部分唯一仅限未归档行（`backend/internal/model/models_logical_model.go:16`）；archived_at 只藏目录不改历史 | 归档不是删除：任务与账单仍要读主体 | 是 |
| logical_model_revisions | 一次可发布的前台能力合同快照 | `(logical_model_id, version)` 唯一（`backend/internal/model/models_logical_model.go:48-49`） | 版本号由主体行上的 revision_sequence 原子递增 | 否 |
| logical_model_routes | 版本 → 渠道模型的供应线路 | `(revision_id, channel_model_id)` 唯一（`backend/internal/model/models_logical_model.go:58-59`） | 同一版本重复引用同一渠道被唯一索引挡住 | 否 |
| route_attempts | 任务每次路由尝试的审计行 | `(task_id, route_run, attempt_number)` 唯一（`backend/internal/model/models_logical_model.go:69-71`） | 任务重试不覆盖旧尝试，逐行留痕 | 否 |
| id_sequences | 可读前缀 ID（CHANNEL/MODEL 等）的数据库序列 | name 主键；按业务表最大 ID 校准（`backend/internal/database/prefixed_ids.go:20-23`） | 对象关系用独立外键，不许从前缀 ID 解析父子 | 否 |
| model_pricings | 渠道内模型的参考价格（估算成本用） | `(channel_id, model, capability)` 唯一（`backend/internal/model/models_finance.go:167-181`） | 常规 | 否 |

## 积分与计费（6 张）

三类账户（个人 / 团队资金池 / 团队成员）共用一张余额表，流水行同时记录变动前后余额；账单是下单时冻结的价格快照。深读见 [credits-and-billing](credits-and-billing.md)。

本子域每张表的全部字段（列、Go 类型、类型标签、约束与索引）见 [schema/credits-and-billing.md](schema/credits-and-billing.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| credit_accounts | 个人/团队池/团队成员账户余额 | 主键是业务化 ID（`personal:<uid>` 等，`backend/internal/model/team_wallet.go:17-19`）；version 乐观锁；图片/视频专享余额分桶（`backend/internal/model/models_finance.go:13-16`） | BeforeCreate 按账户类型校验归属并生成主键，杜绝串户 | 是 |
| credit_ledger_entries | 积分流水（append-only） | `reference_key` 全局唯一当幂等键（`backend/internal/model/models_finance.go:43`）；行内存变动前后余额快照 | 余额对不上时流水能独立复盘 | 是 |
| billing_orders | 生成任务的计费单（预授权→结算→退款） | `(user_id, idempotency_key)` 唯一（`backend/internal/model/models_finance.go:54-61`）；整行是下单时价格快照 | 计价货币、分组倍率、Token 规则全在创建时固化，结算只读快照 | 是 |
| redeem_batches | 兑换码批次 | one_per_user / allowed_capability 控限兑与能力池（`backend/internal/model/models_finance.go:135-150`） | 明文码只有加密的 codes_cipher，库里只有哈希 | 否 |
| redeem_codes | 单个兑换码 | code_hash 唯一；批次内状态索引（`backend/internal/model/models_finance.go:152-165`） | 核销状态机 unused→redeemed/disabled | 否 |
| credit_transfers | 团队划拨 | `(team_id, actor_user_id, idempotency_key)` 唯一（`backend/internal/model/team_wallet.go:63-69`） | 一行对应转出/转入两条相反流水 | 否 |

## 支付与订单（9 张）

支付渠道做成插件，宿主只存插件版本化的配置与订单；回调、对账、返佣各自成表。

本子域每张表的全部字段（列、Go 类型、类型标签、约束与索引）见 [schema/payment-and-orders.md](schema/payment-and-orders.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| topup_products | 充值商品（积分/存储空间两种） | kind 创建后不可改（`backend/internal/model/models_payment.go:53-82`） | 客户端只能提交商品 ID，金额由服务端读 | 否 |
| payment_provider_configs | 支付插件配置的不可变版本 | provider_id + version 唯一；密文存储（`backend/internal/model/models_payment.go:86-98`） | 订单钉在具体配置版本上，插件升级不改历史 | 否 |
| payment_orders | 支付订单 | 幂等键唯一；实收金额/货币/汇率/支付方式快照（`backend/internal/model/models_payment.go:100-140`） | 同币种汇率记 0，不伪造数值 | 否 |
| payment_notifications | 已验签回调收件箱 | 渠道事件 ID 幂等（`backend/internal/model/models_payment.go:144-161`） | 异步入账与回调解耦，重复通知不重复发放 | 否 |
| payment_reconciliation_runs | 渠道对账批次 | 见 `backend/internal/model/models_payment.go:163-179` | 账单只作发现线索，金额仍需查单确认 | 否 |
| payment_reconciliation_items | 对账差异项 | 挂对账批次（`backend/internal/model/models_payment.go:181-194`） | 差异项要人工核对后才动订单 | 否 |
| referral_profiles | 推广人档案与推广码 | 主键 user_id；code 唯一（`backend/internal/model/models_referral.go:6-10`） | 首次打开生成 8 位码，之后不变 | 否 |
| referral_bindings | 邀请绑定 | 主键 invitee_user_id；注册时一次写入不覆盖（`backend/internal/model/models_referral.go:13-18`） | 推广码无效不影响注册 | 否 |
| referral_commissions | 返佣记录 | payment_order_id 唯一去重（`backend/internal/model/models_referral.go:21-30`） | 同一事务写返佣与流水；失败只记日志不回滚充值 | 否 |

## 画布（6 张）

画布文档是一行 JSON 加递增 revision；操作回执解决响应丢失后的重放，编辑租约解决多端同节点互斥。深读见 [canvas.md](canvas.md)。

本子域每张表的全部字段（列、Go 类型、类型标签、约束与索引）见 [schema/canvas.md](schema/canvas.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| canvas_projects | 画布当前文档（payload_json）与 revision | user/project 归属；payload 整文档存储（`backend/internal/model/models_project.go:389-398`） | 节点不逐行建表——文档模型 + revision 单调递增 | 是 |
| canvas_snapshots | 画布历史快照 | 挂 canvas_project；payload_json 原样保存（`backend/internal/model/models_canvas_history.go:6-19`） | 历史 revision 与字节数不回写改 | 否 |
| canvas_snapshot_resources | 快照引用的资源清单 | 挂快照（`backend/internal/model/models_canvas_history.go:21-25`） | 删除保护按快照粒度记引用 | 否 |
| canvas_mutation_receipts | 画布操作幂等回执 | `(user_id, canvas_id, mutation_id)` 唯一（`backend/internal/model/models_canvas_sync.go:25-34`）；7 天后台清理 | 只存恢复摘要不存画布正文，避免回执表随编辑线性膨胀 | 是 |
| canvas_edit_leases | 节点编辑租约 | `(user_id, canvas_id, node_id)` 复合主键；expires_at 索引（`backend/internal/model/models_canvas_sync.go:12-19`） | 租约凭据只在画布事务锁内签发 | 否 |
| canvas_shares | 画布分享入口 | 挂画布（`backend/internal/model/models_project.go:400-410`） | 常规 | 否 |

## Agent 运行时与记忆（16 张）

云端 Agent 每轮对话 = 一条 `operation=cloud_agent` 的任务 + 一行执行检查点 + append-only 事件/消息 + 可选冷归档；长期记忆是一份带修订的用户文档。深读见 [agent-runtime.md](agent-runtime.md)。

本子域每张表的全部字段（列、Go 类型、类型标签、约束与索引）见 [schema/agent-runtime.md](schema/agent-runtime.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| cloud_agent_executions | 每轮 Agent 的持久化检查点 | revision CAS；state_json 有界；cleanup_pending/history_compacted 控制位（`backend/internal/model/cloud_agent.go:6-30`） | 控制字段与正文分离：正文损坏也能取消 | 是 |
| cloud_agent_history_archives | 终态运行的 gzip 冷归档 | run_id 主键；不计入热历史配额（`backend/internal/model/cloud_agent.go:35-42`） | 热/冷分层配额分开计量 | 否 |
| cloud_agent_pi_sessions | Agent runtime 原生 JSONL 会话快照 | run_id 主键；revision CAS（`backend/internal/model/cloud_agent.go:47-53`） | Go 把会话当不透明字节存，不解析 | 否 |
| cloud_agent_event_records | append-only 事件日志 | `(run_id, sequence)` 复合主键（`backend/internal/model/cloud_agent.go:56-62`） | 与执行行同事务提交，恢复按 sequence 重放 | 否 |
| cloud_agent_message_records | append-only 消息正文 | `(run_id, kind, sequence)` 复合主键（`backend/internal/model/cloud_agent.go:66-72`） | 正文可与检查点分别压缩，日志保留回执 | 否 |
| cloud_agent_canvas_mutations | Agent 画布变更（撤销用） | before/after 快照哈希；不能安全快照时标 not_undoable（`backend/internal/model/cloud_agent.go:77-91`） | 撤销的前提是留下前后哈希与正文 | 是 |
| cloud_agent_resource_leases | Agent 对资源的写租约 | `(user_id, owner_id, resource_id)` 复合主键（`backend/internal/model/cloud_agent_resource_lease.go:7-13`） | 常规 | 否 |
| cloud_agent_gemini_caches | 上游 Gemini 缓存元数据 | `(user_id, cache_key)` 身份（迁移 v37 修正过全局唯一错误） | 缓存键必须带用户 scope | 否 |
| agent_storage_usages | 每用户 Agent 热历史字节账本 | user_id 主键（`backend/internal/model/agent_storage_usage.go:46-50`） | 业务容量账本不等于物理文件大小 | 否 |
| agent_profiles | 用户/项目/画布层 Agent 偏好 | 四元组唯一；revision CAS（`backend/internal/model/models_agent_profile.go:13-24`） | 常规 | 否 |
| agent_lessons | 旧版用户经验（已被记忆文件取代） | `(author_user_id, status)` 复合索引（`backend/internal/model/models_agent_lesson.go:20-37`） | 迁移不删旧表：先导入为可撤销修订再停写 | 否 |
| agent_memory_settings | 旧版经验压缩设置（停用中） | 按用户一行（`backend/internal/model/models_agent_memory_setting.go:7-22`） | 常规 | 否 |
| agent_memory_proposals | 记忆压缩提案（输入快照 + 拟改动） | 状态与 version CAS（`backend/internal/model/models_agent_memory_proposal.go:21-33`） | 生成回调只从 generating 流出，不碰已批准记忆 | 否 |
| agent_memory_revisions | 批准后的前后快照 | proposal_id 唯一；restored_at 限一次恢复（`backend/internal/model/models_agent_memory_proposal.go:37-46`） | 恢复要求当前条目仍匹配快照 | 否 |
| agent_memory_documents | 用户长期记忆文件 | user_id 主键；revision CAS；条目单调序号（`backend/internal/model/models_agent_memory_document.go:40-52`） | 每用户一份文档 + 修订链，不是一记忆一行 | 否 |
| agent_memory_document_revisions | 记忆文件每次修改的前后快照 | `(user_id, created_at)` 索引；call_id 幂等重放（`backend/internal/model/models_agent_memory_document.go:55-72`） | 只保留最近 100 条已结束修订 | 否 |

## MCP 连接与外部工具（5 张）

市场条目只定义参数、不含凭据；连接保存「配置 + 检测快照 + 授权」，个人与平台凭据靠 `scope` 区分；平台连接点名授权给谁；每次外部调用先领回执再触网；五张表的字节占用按用户记在一本预算账上。深读见 [mcp.md](mcp.md)。

本子域每张表的全部字段（列、Go 类型、类型标签、约束与索引）见 [schema/mcp.md](schema/mcp.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| mcp_server_templates | MCP 市场模板（平台管理） | 不存实际凭据（`backend/internal/model/models_mcp.go:6-12`） | 模板修改会停用关联连接并清空已装凭据 | 否 |
| mcp_connections | 用户/平台 MCP 连接 | 参数密文存储；revision CAS 防检测覆盖配置（`backend/internal/model/models_mcp.go:14-33`） | 参数变化清除检测结果与授权；调用带着版本号，不符即拒 | 否 |
| mcp_connection_grants | 平台连接的用户授权 | `(connection_id, user_id)` 联合主键（`backend/internal/model/models_mcp.go:37-40`） | 管理员执行工具也没有隐式豁免 | 否 |
| mcp_storage_usages | 每用户 MCP 存储预算 | user_id 主键（`backend/internal/model/models_mcp.go:42-45`） | 计数器而非流水；运行中的回执按 48 KiB 预留 | 否 |
| mcp_tool_executions | 工具执行回执 | id 与指纹均为 SHA-256；状态 running/completed/uncertain/expired（`backend/internal/model/models_mcp.go:49-59`） | 不存调用参数原文，只存指纹；结果不确定不自动重发 | 否 |

## 媒体资源与存储（14 张）

资源表记录「文件在哪、谁传的、什么状态」，物理删除走 outbox 任务；上传预留、容量套餐、对象存储位置、方舟认证素材绑定各自成表。深读见 [assets-and-storage.md](assets-and-storage.md)。

本子域每张表的全部字段（列、Go 类型、类型标签、约束与索引）见 [schema/assets-and-storage.md](schema/assets-and-storage.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| resources | 媒体资源元数据与存储位置引用 | `(user_id, upload_key)` 唯一做上传幂等（迁移 v4，`backend/internal/database/migrations.go:1209-1222`）；storage_setting_id 固定绑定位置 | 响应丢失重传复用同一对象，不产生第二份物理文件 | 是 |
| storage_locations | 不可变的对象存储位置 | `(scope, owner_id, provider, location_digest)` 唯一（`backend/internal/model/models_platform.go:133-145`） | 位置不可变，只允许原地轮换凭据 | 否 |
| resource_deletion_jobs | 物理对象删除 outbox | 固化位置与对象键（`backend/internal/model/models_project.go:70-87`） | S3 404 按幂等成功处理 | 否 |
| resource_offload_jobs | 对象存储写入失败后的本地兜底补传 | resource_id 唯一；租约与退避列（`backend/internal/model/models_resource_offload.go:20-45`） | 兜底不改资源 ID 与访问链接 | 否 |
| upload_reservations | 分片上传的容量预留 | 90 分钟过期；创建时同事务检查额度（迁移 v45） | 预留过期不批量清扫，创建会话时顺带清理 | 否 |
| user_storage_grants | 容量扩容记录 | 多笔叠加、各自到期；reference_key 唯一（`backend/internal/model/models_storage.go:14-34`） | 到期不做后台任务，查询时过滤 | 否 |
| user_storage_states | 超额状态 | user_id 主键；over_limit_since 记首次超额（`backend/internal/model/models_storage.go:38-42`） | 超额 7 天后账号只读，观察点只挂在守卫路径 | 否 |
| user_daily_upload_usages | 每日上传用量 | `(user_id, day)` 唯一（`backend/internal/model/models_platform.go:147-154`） | 常规 | 否 |
| user_oss_settings | 用户自有 S3 配置 | 凭据 JSON 加密（`backend/internal/model/models_platform.go:122-129`） | 常规 | 否 |
| ark_private_asset_bindings | 方舟私有素材库绑定 | `(resource_id, project_name)` 唯一（迁移 v95 补建） | 同一资源在不同方舟 Project 可分别绑定 | 否 |
| ark_portrait_sessions | 方舟真人认证（H5 活体）会话 | 一次性回调 state 唯一；token 密文；30 分钟过期（`backend/internal/model/models_platform.go:47-66`） | 用户发起可能冻结建组费用 | 否 |
| ark_portrait_groups | 方舟素材组（真人/虚拟/IP） | `(project_name, group_id)` 唯一；kind/scope 带索引（`backend/internal/model/models_platform.go:71-89`） | 真人组带授权到期时间，到期禁上传 | 否 |
| ark_portrait_assets | 组内素材与审核状态 | library_asset_id 指向素材库素材（`backend/internal/model/models_platform.go:93-108`） | 平台审核通过才提交方舟 | 否 |
| ark_portrait_group_grants | 平台素材组的用户授权 | `(group_id, user_id)` 唯一；grant_all 不写行（`backend/internal/model/models_platform.go:114-120`） | 常规 | 否 |

## 日志与统计（7 张）

请求日志、登录日志、邮件日志、站点匿名事件、管理员审计、日活聚合各有独立表；都按「事件快照 + 不随主数据改写」设计。深读见 [logs-and-observability.md](logs-and-observability.md)。

本子域每张表的全部字段（列、Go 类型、类型标签、约束与索引）见 [schema/logs-and-observability.md](schema/logs-and-observability.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| api_call_logs | 每次上游模型请求一行 | user/channel/model/status/kind 组合索引全套；created_at_epoch 派生列（`backend/internal/model/models_channel.go:131-193`） | Token 口径在写日志时归一（含缓存写入的 input_tokens） | 是 |
| login_logs | 登录/登出事件（含失败） | user_id 可空；事件快照列不随账号改名改写（`backend/internal/model/models_login_log.go:6-22`） | 认别不了用户时 user_id=null，不伪造归属 | 是 |
| email_logs | 系统邮件投递结果 | purpose/status/recipient 索引；保留 90 天（`backend/internal/model/models_email.go:6-18`） | 标题里验证码替换为 ******，不存正文 | 是 |
| user_notification_settings | 邮件订阅（消费日报） | user_id 主键；last_date 条件更新保证一天一次（`backend/internal/model/models_email.go:21-27`） | 无记录等同未订阅，不补默认行 | 是 |
| site_traffic_events | 匿名站点访问事件 | 只有 7 列；visitor/session 是哈希不关联账号（`backend/internal/model/models_site_traffic.go:4-12`）；保留 365 天 | 不存 IP、完整 URL、提示词 | 是 |
| user_daily_activities | 用户日活聚合 | `(day, user_id)` 唯一（`backend/internal/model/models_platform.go:5-19`） | 预聚合行替代按日志扫描 | 是 |
| admin_audit_events | 管理员写操作审计（append-only） | actor/action/target 三元索引（`backend/internal/model/models.go:24-34`） | 只追加，禁止当业务状态读 | 是 |

## 用户素材库（9 张）

个人素材 = 稳定身份 + 不可变版本 + 表现（哪个资源是当前图）；分类、项目引用、提取候选独立成表。深读见 [assets-and-storage.md](assets-and-storage.md)。

本子域每张表的全部字段（列、Go 类型、类型标签、约束与索引）见 [schema/user-library.md](schema/user-library.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| assets | 用户素材（角色/场景/道具/素材等分类） | folder_id 挂自定义分类；payload_json 存开放元数据（`backend/internal/model/models_project.go:97-110`） | 业务分类枚举固定，个性分类另建 folder 表 | 否 |
| asset_folders | 用户自定义分类 | user 内唯一（`backend/internal/model/models_project.go:113-121`） | 常规 | 否 |
| asset_versions | 不可变素材版本 | 挂 asset；状态机 draft/review/confirmed/archived（`backend/internal/model/models_project.go:162-172`） | 历史版本不可被静默覆盖 | 否 |
| asset_representations | 素材的资源表现（当前图/备选图） | 挂版本；primary 角色（`backend/internal/model/models_project.go:174-183`） | 换图加新表现不删旧记录 | 否 |
| project_asset_links | 项目 ↔ 素材引用 | 引用带排序位置（`backend/internal/model/models_project.go:123-130`） | 素材删除前必须查这里 | 否 |
| project_asset_folders | 项目内素材目录 | 挂项目（`backend/internal/model/models_project.go:133-144`） | 常规 | 否 |
| project_asset_candidates | 从章节/Agent 提取、待确认的资产候选 | `(project_id, category, name_key)` 部分唯一仅约束待确认行（迁移 v3） | 候选确认才成为素材，重复候选自动 ignored | 否 |
| voice_profiles | 声音库条目 | 挂用户（`backend/internal/model/models_project.go:186-199`） | 常规 | 否 |
| character_voice_bindings | 角色 ↔ 声音绑定 | 挂角色（`backend/internal/model/models_project.go:201-208`） | 常规 | 否 |

## 项目与生产（13 张）

长篇项目的章节正文、旧分镜工作流（镜头/版本/产物）与模板工作流实例；短剧上线后旧工作流表保留但不再有页面入口。

本子域每张表的全部字段（列、Go 类型、类型标签、约束与索引）见 [schema/projects-and-production.md](schema/projects-and-production.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| projects | 项目基础设置与默认模型引用 | cover_resource_id 受删除保护（`backend/internal/model/models_project.go:211-228`） | 默认模型存「渠道限定引用」，下架由前端回退 | 否 |
| project_units | 章节/集正文与字数 | `(project_id, position)` 排序；word_count 同步维护（`backend/internal/model/models_project.go:246-258`） | 详情接口只回摘要+字数，不批量回长文 | 否 |
| style_profiles | 画风档案 | 挂用户（`backend/internal/model/models_project.go:231-244`） | 常规 | 否 |
| canvas_unit_links | 章节 ↔ 画布多对多 | 复合键（`backend/internal/model/models_project.go:260-267`） | 常规 | 否 |
| shots | 镜头稳定身份与当前版本指针 | current_revision_id 指针（`backend/internal/model/models_project.go:269-281`） | 旧工作流：表保留、无入口，迁移不删数据 | 否 |
| shot_revisions | 版本化分镜脚本 | 挂镜头，历史不可覆盖（`backend/internal/model/models_project.go:284-302`） | 每次编辑新建版本 | 否 |
| shot_artifacts | 分镜产物（分镜图/预演/首尾帧/视频） | selected 标当前采用；上游变化标 stale（`backend/internal/model/models_project.go:305-320`） | 产物过期不删除，历史资源保留 | 否 |
| shot_asset_references | 镜头 ↔ 资产版本绑定 | 挂镜头与资产版本（`backend/internal/model/models_project.go:322-329`） | 改引用只使本镜头下游过期 | 否 |
| production_task_links | 生成任务与领域对象的显式关联 | 一行绑定 project/canvas/unit/shot/step（`backend/internal/model/models_project.go:376-387`） | 不再用 task.project_id 猜领域归属 | 否 |
| workflow_template_versions | 工作流模板版本 | 见 `backend/internal/model/models_project.go:331-338` | 旧层，保留不删 | 否 |
| workflow_instances | 项目/章节的工作流实例 | 挂模板（`backend/internal/model/models_project.go:340-350`） | 旧层 | 否 |
| workflow_step_instances | 工作流步骤实例 | 状态机 pending→…→completed/failed/skipped（`backend/internal/model/models_project.go:352-366`） | 旧层 | 否 |
| workflow_step_tasks | 步骤与生成任务的绑定 | 挂步骤（`backend/internal/model/models_project.go:368-373`） | 旧层 | 否 |

## 短剧批产（8 张）

「小说→成片」的服务端流水线：作品控制面、角色设定、集、镜头稿、剧情段、历史版本、调度作业。这次不写深读，只在全景里列出，未展开。

本子域每张表的全部字段（列、Go 类型、类型标签、约束与索引）见 [schema/drama-batch-production.md](schema/drama-batch-production.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| drama_productions | 每项目一行的流水线控制面 | 主键即 project_id；状态列带 `status='running'` 条件更新（`backend/internal/model/models_drama.go:66-87`） | 用户写状态列、调度写进度列，互不越界 | 否 |
| drama_settings_presets | 具名制作设置方案 | user 内 name 唯一（`backend/internal/model/models_drama.go:89-97`） | 常规 | 否 |
| drama_casts | 角色/道具/场景设定（含造型子行） | parent_id 自引用成造型树（`backend/internal/model/models_drama.go:100-140`） | 造型是设定行不是独立表 | 否 |
| drama_episodes | 集：阶段状态机 + revision | `(project_id, number)` 唯一；调度写入以 revision 为条件（`backend/internal/model/models_drama.go:142-176`） | 集号平移先写负数再写回，避免撞号 | 否 |
| drama_shots | 镜头稿（只出提示词不出媒体） | `(episode_id, segment_index)` 归属段（`backend/internal/model/models_drama.go:179-211`） | 迁移 v67 删掉逐镜媒体列，视频单位改为段 | 否 |
| drama_segments | 剧情段：提示词状态机 + 视频状态机 | `(episode_id, segment_index)` 唯一；结果按 revision 条件写入（`backend/internal/model/models_drama.go:219-251`） | 一段一次视频调用，段间用上一段尾帧衔接 | 否 |
| drama_takes | 媒体历史版本（设定图/段视频/成片） | `(owner_id, kind)` 内 version 递增（`backend/internal/model/models_drama.go:259-271`） | 版本始终入库，切换版本即恢复 | 否 |
| drama_jobs | 流水线调度队列 | kind/priority/attempts_json/租约；任务派发与计费预留同事务（`backend/internal/model/models_drama.go:274-299`） | 作业在派发时才创建，取消不重发收费任务 | 否 |

## 电商创作（9 张）

电商 Agent 的项目、轮次、知识库与执行产物。

本子域每张表的全部字段（列、Go 类型、类型标签、约束与索引）见 [schema/ecommerce-creation.md](schema/ecommerce-creation.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| ecommerce_projects | 电商项目 | 见 `backend/internal/model/models_ecommerce.go:10-26` | 常规 | 否 |
| ecommerce_rounds | 创作轮次 | 计划存 EcommercePlan JSON（`backend/internal/model/models_ecommerce.go:32-44`） | 计划是 JSON 值对象，轮次才是行 | 否 |
| ecommerce_knowledge_sources | 知识来源 | 随离线包导入（`backend/internal/model/models_ecommerce.go:48-63`） | receipt 存 system_settings，重启动不重复导入 | 否 |
| ecommerce_knowledge_entries | 知识条目 | 域索引列在结构上（`backend/internal/model/models_ecommerce.go:73`），迁移补建（`backend/internal/database/ecommerce_migration.go:23-25`） | 同上 | 否 |
| ecommerce_creative_recommendations | 创作推荐 | 挂项目（`backend/internal/model/models_ecommerce.go:102-117`） | 常规 | 否 |
| ecommerce_agent_analyses | Agent 商品分析 | 挂项目（`backend/internal/model/models_ecommerce_agent.go:5-11`） | 常规 | 否 |
| ecommerce_agent_runs | Agent 执行记录 | 见 `backend/internal/model/models_ecommerce_agent.go:16-38` | 常规 | 否 |
| ecommerce_agent_pages | Agent 产出的页面 | 挂运行（`backend/internal/model/models_ecommerce_agent.go:40-56`） | 常规 | 否 |
| ecommerce_agent_canvas_versions | 画布版本快照 | 挂运行（`backend/internal/model/models_ecommerce_agent.go:58-65`） | 独立版本表支持回滚 | 否 |

## 账号与身份（12 张）

本地账号 + 第三方身份映射 + 会话/验证凭据 + 用户分组（计价倍率与可见渠道）。深读见 [identity-team-plugin.md](identity-team-plugin.md)。

本子域每张表的全部字段（列、Go 类型、类型标签、约束与索引）见 [schema/identity.md](schema/identity.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| users | 账号主体 | username 唯一；邮箱/手机号部分唯一索引仅约束非空值（`backend/internal/database/schema.go:230-233`）；分组编码列 | 空串分组归 default，不回退默认分组当分组缺失 | 是 |
| user_identities | 第三方身份映射 | `(provider, subject)` 唯一（`backend/internal/model/models_identity.go:40-41`） | 一个账号多身份，身份表不反向当账号表 | 是 |
| auth_sessions | 登录会话（Token 哈希） | expires_at 索引；reauthenticated_at 记录重核验（`backend/internal/model/models_identity.go:27-35`） | 密码重置删全部会话 | 是 |
| o_auth_states | 一次性 OAuth state | state_hash 唯一；10 分钟过期单次消费（`backend/internal/model/models_identity.go:48-63`） | 微信注册补全票据存哈希，明文只在 Cookie | 是 |
| email_verification_codes | 邮箱验证码 | purpose 隔离；HMAC 哈希存储；attempts 限次（`backend/internal/model/models_identity.go:65-74`） | 明文验证码不进数据库 | 是 |
| auth_verifications | 组合验证（会话绑定验证码） | session_id + credential_hash 绑定（`backend/internal/model/models_notifications.go:45-63`） | profile_email 用途绑定当前会话 | 是 |
| notification_quota | 通知频控配额 | 按用户计数（`backend/internal/model/models_notifications.go:66-71`） | 常规 | 否 |
| sms_channels | 短信渠道配置 | 见 `backend/internal/model/models_notifications.go:8-23` | 常规 | 否 |
| sms_records | 短信发送记录 | 见 `backend/internal/model/models_notifications.go:26-41` | 常规 | 否 |
| user_avatars | 用户上传头像（标准化 PNG） | user_id 主键（`backend/internal/model/models_user_avatar.go:6-10`） | 头像独立于素材资源体系 | 否 |
| user_groups | 分组倍率、货币兑换比例与徽章 | code 唯一；倍率万分比列（`backend/internal/model/models_user_group.go:26-41`） | default 分组启动补齐且不可删；模型级倍率存 JSON 数组列 | 是 |
| user_group_channels | 分组可见渠道 | `(group_id, channel_id)` 复合主键（`backend/internal/model/models_user_group.go:44-48`） | all_channels=true 时整表不读 | 是 |

## 团队空间（4 张）

团队、成员关系、邀请与跨空间素材发布；个人内容不搬入团队，归属用内容键区分。深读见 [identity-team-plugin.md](identity-team-plugin.md)。

本子域每张表的全部字段（列、Go 类型、类型标签、约束与索引）见 [schema/team-spaces.md](schema/team-spaces.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| teams | 团队/公司/小组 | parent_id 空串表示根空间（`backend/internal/model/models_team.go:24-32`） | 公司-小组两层用一列自引用表达 | 是 |
| team_memberships | 成员关系 | `(team_id, user_id)` 部分唯一仅约束 active（`backend/internal/model/models_team.go:36-37`） | 离队保留历史行，再加入生成新行不继承旧账户 | 是 |
| team_invitations | 邀请 | `(team_id, invitee_user_id)` 部分唯一仅约束 pending（`backend/internal/model/models_team.go:46-48`） | 待处理邀请同队同人只有一条 | 是 |
| team_asset_publications | 素材跨空间发布（幂等复制） | `(team_id, idempotency_key)` 唯一；source_resource 外键 RESTRICT 序列化删除（`backend/internal/model/team_assets.go:14-30`） | 发布行同时当「复制中」的源资源保护锁 | 是 |

## 插件与技能（13 张）

插件启用状态两级（平台硬上限 × 用户开关）；技能是「元数据 + 不可变版本 + 文件索引」三表；策展分类是迁移独建的五张表。深读见 [identity-team-plugin.md](identity-team-plugin.md)。

本子域每张表的全部字段（列、Go 类型、类型标签、约束与索引）见 [schema/plugins-and-skills.md](schema/plugins-and-skills.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| plugin_platform_states | 插件平台开关（硬上限） | plugin_id 主键（`backend/internal/model/models_plugin.go:7-13`） | 管理员变更写审计 | 是 |
| user_plugin_states | 用户插件开关 | `(user_id, plugin_id)` 唯一（`backend/internal/model/models_plugin.go:17-24`） | 有效状态 = 平台可用 AND 用户启用，服务端计算 | 是 |
| skills | 技能公开元数据与当前版本指针 | admin_info/content_edited_at 阻止同步覆盖管理员修改（`backend/internal/model/models_platform.go:162-201`） | 两个「管理员改过」时间列解决同步冲突 | 是 |
| skill_versions | 不可变技能版本 | 内容哈希 + ZIP 存储键 + GitHub commit（`backend/internal/model/models_platform.go:203-214`） | 正文在对象存储，库里只有索引 | 是 |
| skill_files | 版本文件索引 | `(skill_version_id, path)` 唯一；只存哈希大小不存正文（`backend/internal/model/models_platform.go:216-225`） | 常规 | 是 |
| skill_library_categories | 个人/平台技能库分类 | scope+owner+normalized_name 唯一（`backend/internal/model/models_platform.go:229-237`） | 个人分类不改写技能广场的 tag | 是 |
| user_skill_states | 用户技能状态（安装/收藏/Agent 发现） | `(user_id, skill_id)` 唯一（`backend/internal/model/models_platform.go:239-255`） | agent_use_count 只用于目录排序不是评分 | 是 |
| builtin_skill_tombstones | 内置技能删除记录 | 删除后启动同步跳过重建（`backend/internal/model/builtin_skill_tombstone.go:7-11`） | 用墓碑表对抗「同步重建已删对象」 | 是 |
| skill_curation_settings | 策展开关（单行） | id=1（`backend/internal/model/skill_curation.go:3-7`） | 不在 Models() 注册表，只随迁移建表与播种 | 是 |
| skill_curation_categories | 策展分类 | `(root_tag, normalized_name)` 唯一（`backend/internal/model/skill_curation.go:9-16`） | 同上 | 是 |
| skill_curation_assignments | 技能 × 分类指派 | 复合主键（`backend/internal/model/skill_curation.go:18-21`） | 同上 | 是 |
| skill_curation_roots | 策展根桶（固定五根） | 播种 DefaultSkillCurationRoots（`backend/internal/model/skill_curation_roots.go:3-15`） | 根表为空回落固定五类 | 是 |
| skill_curation_root_assignments | 分类 × 根桶指派 | 见 `backend/internal/model/skill_curation_roots.go:12-15` | 同上 | 是 |

## 平台配置与公告（11 张）

系统设置键值对、公告与已读、常驻通知条、提示词模板、画布生成工具。

本子域每张表的全部字段（列、Go 类型、类型标签、约束与索引）见 [schema/platform-config.md](schema/platform-config.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| system_settings | 平台键值配置（外观/注册/支付/特性开关等） | key 主键；value_json 版本化合同（`backend/internal/model/models_platform.go:21-27`） | 配置 JSON 带合同版本号，旧键缺字段按默认读取 | 否 |
| announcements | 系统公告 | pinned 排序；配图资源发布事务内消费（`backend/internal/model/models_project.go:437-451`） | 正文配图可空 | 否 |
| announcement_image_drafts | 公告配图草稿 | 发布事务消费；取消编辑显式回收（`backend/internal/model/models_project.go:453-458`） | 24 小时异常遗留由后台清理 | 否 |
| user_announcement_reads | 公告已读 | 用户 × 公告唯一（`backend/internal/model/models_project.go:461-468`） | 公告重新发布清旧已读 | 否 |
| banner_announcements | 首页常驻通知条 | 生效窗口 starts_at/ends_at；title_runs JSON 保存样式分段，title 列另存纯文本（`backend/internal/model/models_project.go:462-468`） | 展示样式与检索文本分列，白名单枚举写入前收口 | 否 |
| prompt_templates | 平台提示词版本 | `(operation, version)` 唯一；启用中版本不能直改（`backend/internal/model/models_project.go:412-423`） | 同一操作同时只有一个启用版本 | 否 |
| user_prompt_customizations | 用户提示词改写 | `(user_id, operation)` 唯一（`backend/internal/model/models_project.go:426-435`） | 只覆盖创作层，任务契约不进这张表 | 否 |
| workbench_tools | 画布生成工具 | 预览引用管理员资源（`backend/internal/model/models_workbench.go:11-29`） | 引用进入资源删除保护 | 否 |
| workbench_presets | 工具预设（提示词模板 + 默认参数） | 挂工具外键（`backend/internal/model/models_workbench.go:32-46`） | 常规 | 否 |
| tools | 内置/自定义生成工具 | 自增主键；启动幂等播种 87 个预设，ID 冲突即报错（`backend/internal/model/models_platform.go:262-281`） | 预览必须是上传完成的资源 | 否 |
| tool_favorites | 工具收藏 | `(user_id, tool_id)` 唯一（`backend/internal/model/models_platform.go:284-289`） | 删自定义工具同事务清收藏 | 否 |

## 官方素材与灵感（6 张）

平台侧维护的官方素材库（独立迁移链）、姿势库与灵感上新。

本子域每张表的全部字段（列、Go 类型、类型标签、约束与索引）见 [schema/official-assets-and-inspiration.md](schema/official-assets-and-inspiration.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| official_assets | 官方素材本体 | 独立 `yingce_schema_migrations` 迁移链；DeletedAt 是普通列，查询显式过滤（`backend/internal/model/models_official_asset.go:88-140`） | 不复用用户 assets 表、不加 scope 列——官方素材是独立模型 | 否 |
| official_asset_imports | 官方素材导入记录 | 见 `backend/internal/model/models_official_asset.go:187-199` | 同上 | 否 |
| official_asset_recommendations | 推荐与审核状态 | 角色快照与授权版本扩展列（`backend/internal/model/models_official_asset.go:60-86`） | 推荐参与资源保留检查 | 否 |
| inspiration_feed_entries | 定时同步的灵感条目 | id 形如 `youmind:<id>` 与前端去重同形；content_hash 不变不改写（`backend/internal/model/models_inspiration.go:7-24`） | 上游删掉的条目不删除，只关闭入口 | 否 |
| pose_library_sources | 站点姿势库导入来源与署名 | key 主键；重复导入只更新署名（`backend/internal/model/models_pose_library.go:13-22`） | 来源下没有条目时随最后一次删除移除 | 否 |
| pose_library_items | 姿势条目（一个姿势一个视角一行） | `(source_key, external_key)` 唯一；图片落盘路径与 sha256 幂等键在行内（`backend/internal/model/models_pose_library.go:26-40`） | 图片在数据目录不进 resources，不占账号额度 | 否 |

## 反馈与其他（1 张）

本子域每张表的全部字段（列、Go 类型、类型标签、约束与索引）见 [schema/feedback-and-misc.md](schema/feedback-and-misc.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| user_feedbacks | 用户反馈收件箱 | 用户快照列 + 处理状态；附件元数据 JSON、文件走 resources（`backend/internal/model/models_feedback.go:33-50`） | 附件引用纳入资源孤儿清理检查 | 否 |

## 来源

- [oss] ddcat-ai/open-ai-canvas @ 037b5833（MIT；本地完整克隆），全部行号出自 `backend/internal/model/`、`backend/internal/database/` 与仓库文档 `docs/content/docs/backend/backend-database.mdx`。

## 未核实

- `model_pricings` 的写入与消费方：只确认结构与唯一约束，未读调用代码。
- `upload_reservations` 的过期清理细节：文档说明创建会话时顺带清理到期预留，未读到独立清扫任务。
- 各子域表数量的口径核对基于 `Models()` 注册表与迁移文件的静态阅读；`canvases` / `canvas_nodes`（`backend/internal/repository/canvas_extensions.go:14-60`）判定为死代码未计入，若后续版本启用需重新核对。
