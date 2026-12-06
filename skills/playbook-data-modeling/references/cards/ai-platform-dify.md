# Dify：AI 应用平台的数据建模与数据库优化

> 一句话定位：Dify 是开源 LLM 应用开发平台（聊天应用、Agent、工作流、RAG 知识库），后端为 Python/Flask + SQLAlchemy ORM，生产库 PostgreSQL（代码同时适配 SQLite/MySQL），向量与关键词索引外置到专用引擎。最值得学的是它的多租户隔离、应用配置的草稿/版本双轨、RAG 各级数据在主库与向量库之间的分工，以及运行记录的大字段外移与归档设计。

## 概况

| 项 | 内容 |
| --- | --- |
| 仓库 | langgenius/dify，快照 commit `c352bd2`（GitHub tarball 下载的只读快照，无 `.git`；commit 为任务指定） [1] |
| 行业 | AI 应用平台 / LLM 应用开发平台（多租户 SaaS 形态） |
| 技术栈与数据库 | Python + Flask + SQLAlchemy（声明式模型）+ Alembic 迁移 + Celery；主库生产用 PostgreSQL，代码用类型装饰器兼容 SQLite/MySQL（`api/models/types.py:161-179`）；向量数据在外部向量库（按 dataset 生成 collection 名，`api/models/dataset.py:297-299`） |
| 许可证 | 修改版 Apache 2.0：附加两条限制——(1a) 未经书面授权不得用源码运营多租户环境（一个 tenant 对应一个 workspace）；(1b) 不得移除/修改前端 LOGO 与版权信息。其余权利遵循 Apache 2.0，贡献代码可被生产者商用，交互设计受外观专利保护 [1] |
| 规模 | star 约 16 万（任务给定值，快照无 GitHub 元数据，未核实）；表数量：238 张（其中 237 张来自 `rg -c '__tablename__ = "' api/models/ -g '*.py'` 的 237 个唯一表名，含 Celery 自带的 `celery_taskmeta`/`celery_tasksetmeta`；另 1 张 `tenant_credit_pools` 仅由迁移 `api/migrations/versions/2025_12_25_1039-7df29de0f6be_add_credit_pool.py` 建表，api/models 下没有模型类；Alembic 迁移文件 261 个） |
| Schema 文件在哪 | `api/models/*.py`（40 余个文件，表最多的三个是 model.py 31 张、dataset.py 26 张、workflow.py 13 张）；迁移在 `api/migrations/versions/`。子域分布见[领域对象全景](../detail/ai-platform-dify/object-map.md) [1] |
| 快照取法 | GitHub tarball 只读快照，落盘后只读分析；文中 `路径:行号` 相对快照根目录，仅对上述 commit 有效 |

## 这个项目要解决的建模难题

1. **多租户与成员角色**：所有业务行都要回答「属于哪个 workspace、谁能看谁能改」。Dify 用 `tenants` + `tenant_account_joins`（成员关系行内联 `role`）解决，资源表直接带 `tenant_id`（`api/models/account.py:214-239`）。
2. **应用配置的可变与可复现**：应用配置既要能随时编辑（草稿），又要让历史会话按当时的配置复现。它把「当前配置指针」放应用行、把整套配置序列化成一行 JSON 快照（`app_model_configs`），发布态另由 `workflows.version` 承载（`api/models/model.py:447-448,744-746`）。
3. **RAG 数据落点**：向量不在主库，主库必须回答「分段与向量节点怎么对应、元数据过滤怎么走、embedding 怎么复用」。它用 `document_segments.index_node_id/hash` 指向向量库节点，`doc_metadata` 用 JSONB+GIN 过滤，`embeddings` 表按内容哈希去重（`api/models/dataset.py:551-595,374-459,712-741`）。
4. **运行记录的写入量**：工作流每次运行、每个节点都产生携带大 JSON 的记录，直接堆主库会撑爆。它把节点级大输入输出卸载到对象存储（offload 表只留索引行），把历史 run 归档成对象存储 bundle、主库只存查询索引（`api/models/workflow.py:1264-1335,1520-1555`）。
5. **模型供应商凭据的加密与隔离**：多供应商 API key 存主库，必须按租户加密。它把密文放 `provider_credentials.encrypted_config`，用租户各自的 RSA 公钥加密，私钥不上库（`api/models/provider.py:290-317`、`api/libs/rsa.py:46-106`）。

## 骨干实体关系

```mermaid
erDiagram
    tenants ||--o{ tenant_account_joins : "成员"
    accounts ||--o{ tenant_account_joins : "加入"
    tenants ||--o{ apps : "拥有"
    tenants ||--o{ datasets : "拥有"
    tenants ||--o{ provider_credentials : "凭据"
    apps ||--o{ app_model_configs : "配置快照"
    apps ||--o{ workflows : "版本行"
    apps ||--o{ api_tokens : "服务密钥"
    apps ||--o{ conversations : "会话"
    workflows ||--o{ workflow_runs : "运行"
    workflow_runs ||--o{ workflow_node_executions : "节点执行"
    conversations ||--o{ messages : "消息"
    datasets ||--o{ documents : "文档"
    documents ||--o{ document_segments : "分段"
    provider_credentials ||--o{ providers : "被引用"
```

## 子域与深读

| 子域 | 解决什么问题 | 表数量 | 深读 | 表结构 |
| --- | --- | --- | --- | --- |
| 租户、账号与身份 | workspace、成员角色、OAuth/PAT 凭证、操作审计、租户配额池 | 20 | [tenant-account.md](../detail/ai-platform-dify/tenant-account.md) | [schema](../detail/ai-platform-dify/schema/tenant-account.md) |
| 应用与分发 | 应用元数据、收藏/安装/模板分发、标签体系 | 16 | 全景「应用与分发」小节 | [schema](../detail/ai-platform-dify/schema/apps-and-distribution.md) |
| 密钥与 API 用量 | 服务 API 密钥、资源级绑定、请求与限流日志 | 4 | 全景「密钥与 API 用量」小节 | [schema](../detail/ai-platform-dify/schema/api-keys-and-usage.md) |
| 模型供应商与凭据 | 多供应商接入、加密凭据、配额与负载均衡 | 10 | [provider-credential.md](../detail/ai-platform-dify/provider-credential.md) | [schema](../detail/ai-platform-dify/schema/provider-credential.md) |
| 对话与消息 | 会话/消息流水、反馈标注、终端用户身份 | 14 | [conversation-message.md](../detail/ai-platform-dify/conversation-message.md) | [schema](../detail/ai-platform-dify/schema/conversation-message.md) |
| 终端用户连接 | 外部渠道连接的修订与接受记录 | 4 | 全景「终端用户连接」小节 | [schema](../detail/ai-platform-dify/schema/end-user-connections.md) |
| 知识库与检索 | 数据集/文档/分段/向量/元数据/外部知识 | 46 | [knowledge-rag.md](../detail/ai-platform-dify/knowledge-rag.md)（主链路；KnowledgeFS 与知识 Agent 在全景） | [schema](../detail/ai-platform-dify/schema/knowledge-rag.md) |
| 工作流定义与运行 | 版本化画布、运行/节点执行、卸载与归档、草稿变量 | 17 | [workflow-run.md](../detail/ai-platform-dify/workflow-run.md) | [schema](../detail/ai-platform-dify/schema/workflow-run.md) |
| 触发器与自动化 | webhook/定时/插件触发的订阅与日志 | 8 | [tool-trigger.md](../detail/ai-platform-dify/tool-trigger.md) | [schema](../detail/ai-platform-dify/schema/tool-trigger.md) |
| 工具与插件 | 内置/API/MCP/工作流四类工具供应商 | 11 | 同上（与触发器合写） | [schema](../detail/ai-platform-dify/schema/tools-and-plugins.md) |
| 数据源接入 | Notion 等数据源的 OAuth/密钥绑定 | 5 | 同上（与工具合写） | [schema](../detail/ai-platform-dify/schema/datasource-integrations.md) |
| Agent 与技能 | roster Agent、配置草稿/修订、沙箱用量 | 15 | 全景「Agent 与技能」小节 | [schema](../detail/ai-platform-dify/schema/agent-and-skills.md) |
| 人工输入（HITL） | 表单/IM 的人工介入通道 | 21 | 全景「人工输入」小节 | [schema](../detail/ai-platform-dify/schema/human-input.md) |
| 外部 Agent 与追踪 | 外部 agent 管理与 trace 投递 | 21 | 全景「外部 Agent 与追踪」小节 | [schema](../detail/ai-platform-dify/schema/external-agent-and-tracing.md) |
| 评测 | 评测配置、运行与运行项 | 3 | 全景「评测」小节 | [schema](../detail/ai-platform-dify/schema/evaluation.md) |
| RAG 管道与模板 | pipeline 定义、内置/自定义模板 | 5 | 全景「RAG 管道与模板」小节 | [schema](../detail/ai-platform-dify/schema/rag-pipeline-templates.md) |
| 构建器（Dify Builder） | AI 构建会话的快照与提交 | 11 | 全景「构建器」小节 | [schema](../detail/ai-platform-dify/schema/dify-builder.md) |
| 文件与平台任务 | 上传文件元数据、文件扫描、Celery 任务表 | 7 | 全景「文件与平台任务」小节 | [schema](../detail/ai-platform-dify/schema/files-and-platform-tasks.md) |

子域表数的口径见全景文件开头。

## 骨干表逐列解读

### tenants —— 租户（workspace）本体

- **用途**：一个租户即一个 workspace，全部业务行的归属根。
- **结构**：UUID 主键 + name、plan、status、created_at/updated_at；常规列从略。
- **非显然列**：`encrypt_public_key`（LongText）存租户级 RSA 公钥，是全库供应商凭据加密体系的根——数据库里只有公钥，私钥在对象存储 `privkeys/{tenant_id}/private.pem`（`api/models/account.py:185`、`api/libs/rsa.py:65-81`）；`custom_config` 是 JSON 文本，承载「去品牌化」等租户级开关（`api/models/account.py:188-211`）。
- **主要查询与索引**：全表只有主键，无业务索引——租户行几乎总是按 id 点查（登录后选 workspace），量级小，无需更多索引（`api/models/account.py:177-179`）。

### tenant_account_joins —— 成员关系与角色

- **用途**：账号与租户的多对多关系行，每行内联该账号在该租户的角色。
- **结构**：id + tenant_id、account_id、created_at/updated_at；常规列从略。
- **非显然列**：`role`（EnumText 长度 16，默认 normal）是判权的唯一数据来源，owner/admin/editor/dataset_operator 等角色枚举由 `TenantAccountRole` 解释（`api/models/account.py:229-231`）；`current` 布尔标记「当前选中的 workspace」；`invited_by` 记录邀请人；`last_opened_at` 支撑「最近使用的 workspace」排序（`api/models/account.py:226-239`）。
- **主要查询与索引**：登录选租户按 (tenant_id, account_id) 查（唯一约束 `unique_tenant_account_join` 兼做索引，`api/models/account.py:216-221`）；「我加入的租户」按 account_id 单列索引；「租户成员列表」按 tenant_id 单列索引——两个方向各一条（`api/models/account.py:218-219`）。

### accounts —— 登录账号

- **用途**：控制台账号，跨租户的「人」。
- **结构**：UUID 主键 + name、password/password_salt、avatar、界面语言主题、时区、created_at/updated_at；常规列从略。
- **非显然列**：`normalized_email` 与 `email` 并存两列、各自建索引——登录匹配用规范化邮箱（大小写/空格归一），展示用原始邮箱（`api/models/account.py:41-42,33-34`）；`status` 是 pending/uninitialized/active/banned/closed 五态枚举（`api/models/account.py:21-26`）；`last_active_at` 用 server_default 维护，支撑活跃统计（`api/models/account.py:51-53`）。
- **主要查询与索引**：登录按 email 或 normalized_email 点查（两条单列索引）；ORM 侧把「当前租户+角色」挂为运行时属性，判权读 join 行（`api/models/account.py:95-105`）。

### providers —— 供应商接入行（配额载体）

- **用途**：租户接入一个模型供应商的一行，CUSTOM（自带 key）或 SYSTEM（平台配额）二型。
- **结构**：UUIDv7 主键 + tenant_id、provider_name、created_at/updated_at；常规列从略。
- **非显然列**：`provider_type`（custom/system）+ `quota_type/quota_limit/quota_used`（BigInteger）只在 SYSTEM 型有义——平台配额直接内联在行上，避免另立配额表（`api/models/provider.py:53-66`）；`credential_id` 可空外键指向当前激活凭据，把「接入行」与「凭据行」解耦（`api/models/provider.py:60`）；`is_valid` 是启用开关，SYSTEM 型只看它，CUSTOM 型还要看凭据是否已填（`api/models/provider.py:110-118`）。
- **主要查询与索引**：唯一约束 (tenant_id, provider_name, provider_type, quota_type) 保证「同一供应商、同一配额类型只有一行」，兼做组合索引；另有 (tenant_id, provider_name) 索引服务「租户的供应商列表」（`api/models/provider.py:38-44`）。

### provider_credentials —— 加密凭据库

- **用途**：供应商凭据的密文存储行，支持一个供应商多套命名凭据。
- **结构**：UUIDv7 主键 + tenant_id、provider_name、created_at/updated_at；常规列从略。
- **非显然列**：`encrypted_config`（LongText）存混合加密密文（随机 AES key 加业务密钥、租户公钥加密 AES key，`HYBRID:` 前缀区分新旧格式，`api/libs/rsa.py:43-62`）；`visibility`（team/all，默认 ALL_TEAM）把「谁能用这把凭据」做成数据（`api/models/provider.py:306-311`）；`user_id` 记录入库人。
- **主要查询与索引**：(tenant_id, provider_name) 索引；读取链路是 providers.credential_id → 本表点查 → RSA 解密，ORM 关系设 `lazy="raise"` 强制显式预加载（`api/models/provider.py:296-299,76-83`）。

### apps —— 应用本体

- **用途**：一个 AI 应用（聊天/Agent/工作流/管道），编排配置的挂载点。
- **结构**：UUID 主键 + name、description、icon 三列、status、created_by/maintainer/updated_by、created_at/updated_at；常规列从略。
- **非显然列**：`mode`（EnumText：chat/agent-chat/advanced-chat/workflow/pipeline 等）决定配置走哪张表（`api/models/model.py:435`）；`app_model_config_id` 与 `workflow_id` 两个互斥配置指针，简单应用挂前者、工作流应用挂后者（`api/models/model.py:447-448`）；`api_rpm/api_rph`（默认 0）与 `max_active_requests` 把应用级限流内联在行上（`api/models/model.py:450-456`）；`tracing`（JSON 文本）挂观测平台配置。
- **主要查询与索引**：控制台列表 (tenant_id) 与 (tenant_id, maintainer) 两条索引，查询形态收敛到「全租户列」与「按维护者列」两种（`api/models/model.py:422-426`）。

### conversations —— 会话（软删除 + 部分索引）

- **用途**：一次对话的容器，含来源身份与会话级配置覆写。
- **结构**：UUID 主键 + app_id、name、mode、summary/introduction、created_at/updated_at；常规列从略。
- **非显然列**：`from_source`（api/webapp）+ `from_end_user_id`/`from_account_id` 一对可空列表达「终端用户发起」还是「内部账号发起」（`api/models/model.py:1161-1195`）；`override_model_configs`（JSON 文本）存会话级调试覆写，`in_debug_mode` 直接以该列非空判断（`api/models/model.py:1279-1311,1442-1444`）；`dialogue_count` 内联轮次计数；`is_deleted` 软删除布尔（server_default false，`api/models/model.py:1217`）。
- **主要查询与索引**：终端用户会话列表走 (app_id, from_source, from_end_user_id)；活跃列表走 `(app_id, created_at DESC) WHERE is_deleted IS false` 部分索引；回收站走 `(is_deleted, updated_at) WHERE is_deleted IS true`——软删除不是加个布尔就完事，每条列表查询都配了对应的部分索引（`api/models/model.py:1135-1156`）。

### messages —— 消息流水（计费内联）

- **用途**：一问一答的完整记录，同时是计费流水。
- **结构**：UUID 主键 + conversation_id（显式 FK）、query/answer（LongText）、message（JSON）、inputs（JSON）、status/error、created_by 类身份列、created_at/updated_at；常规列从略。
- **非显然列**：计费五件套——message_tokens/answer_tokens、`message_unit_price`/`answer_unit_price`（Numeric(10,4)）、`price_unit`（Numeric(10,7)）、total_price、currency，保留**成交时的单价**，价格变化不追溯（`api/models/model.py:1507-1522`）；`provider_response_latency` 记录上游延迟；`workflow_run_id` + `app_mode` 是反范式冗余，支撑「按运行串消息」与「按模式统计」免 join（`api/models/model.py:1543-1545`）；`message_metadata`（JSON 文本）承载检索命中等扩展信息。
- **主要查询与索引**：9 个索引覆盖 8 种查询——(app_id, created_at) 应用时间线、(conversation_id) 会话内列表、(app_id, from_source, from_end_user_id) 与 (…from_account_id) 双身份方向、(conversation_id, workflow_run_id) 与 (app_id, workflow_run_id, conversation_id) 双向运行关联、app_mode、(created_at, id) 稳定游标分页（`api/models/model.py:1476-1486`）。

### datasets —— 知识库

- **用途**：RAG 的顶层容器，声明索引方式与检索配置。
- **结构**：UUID 主键 + tenant_id、name、description、created_by/maintainer/updated_by、created_at/updated_at；常规列从略。
- **非显然列**：`indexing_technique`（high_quality/economy）二选一，决定向量检索还是关键词检索（`api/models/dataset.py:159,179-181`）；`index_struct`（LongText）存向量 collection 的 JSON 描述，配合 `collection_binding_id` 指向 `dataset_collection_bindings`（`api/models/dataset.py:182,199`）；`embedding_model/embedding_model_provider` 把嵌入模型绑定在库上——换模型意味着全量重嵌入；`retrieval_model`（AdjustedJSON）存检索参数，读侧对旧数据的缺字段补默认值而不回写（`api/models/dataset.py:196-201,233-255`）；`permission`（only_me/all_team/…）默认 only_me（`api/models/dataset.py:174-177`）。
- **主要查询与索引**：按租户列库 (tenant_id)、按维护者列 (tenant_id, maintainer)、retrieval_model 上 GIN 索引（`api/models/dataset.py:152-157`）。

### documents —— 文档与处理流水线

- **用途**：知识库中的一份文档，同时是索引流水线的状态机。
- **结构**：UUID 主键 + tenant_id、dataset_id、name、position、batch、created_by、created_at/updated_at；常规列从略。
- **非显然列**：处理状态机 = 一个总状态列 `indexing_status`（waiting→parsing→cleaning→splitting→indexing→completed/error）+ **每个阶段一个完成时间戳**（processing_started_at、parsing_completed_at、cleaning_completed_at、splitting_completed_at、completed_at、stopped_at），注释按阶段分组，既是进度也是耗时观测（`api/models/dataset.py:384-437`）；`is_paused/paused_by/paused_at` 与 `enabled/disabled_at/disabled_by`、`archived` 四件套是三组独立的可逆开关（`api/models/dataset.py:422-444`）；`doc_metadata`（AdjustedJSON/JSONB）存元数据供检索过滤，时间类值统一存 UTC epoch 秒保证数值比较语义（`api/models/dataset.py:451,349-371`）；`doc_form`（text_model 默认）区分全文向量还是父子分段等形态。
- **主要查询与索引**：按 dataset 列文档 (dataset_id)、按租户 (tenant_id)、暂停中的文档队列 (is_paused)、doc_metadata GIN（`api/models/dataset.py:376-382`）。

### document_segments —— 分段（主库与向量库的对接层）

- **用途**：文档切出的段落，每段对应向量库里的一个节点。
- **结构**：UUID 主键 + tenant_id、dataset_id、document_id、position、content（LongText）、word_count、tokens、created_by、status、created_at/updated_at；常规列从略。
- **非显然列**：`index_node_id`/`index_node_hash`——前者指向向量库节点，后者存分段内容哈希，内容没变就跳过重嵌入（`api/models/dataset.py:576-577`）；`keywords`（JSON）存经济模式的关键词索引内容；`enabled/disabled_at/disabled_by` 单段级开关；`hit_count` 内联命中计数（`api/models/dataset.py:578-595`）。
- **主要查询与索引**：6 个索引——dataset/document 单列列表、(dataset_id, tenant_id) 与 (document_id, tenant_id) 双复合「先裁租户再列表」、(index_node_id, dataset_id) 服务检索命中后回查分段、tenant_id 单列（`api/models/dataset.py:553-561`）。

### workflows —— 版本化画布定义

- **用途**：工作流/聊天流应用的编排定义，草稿与发布版本同表不同行。
- **结构**：UUID 主键 + tenant_id、app_id、type、created_by/updated_by、created_at/updated_at；常规列从略。
- **非显然列**：`version`（字符串）='draft' 表示每应用唯一的草稿行，其他值为发布版本；`version_number`（可空整数）是用户可见的 #N 连续编号，草稿行不参与唯一性（部分唯一索引 WHERE 非空，`api/models/workflow.py:206-212,229`）；`graph`（LongText）整张画布 JSON（nodes+edges）；`features`（LongText）应用级功能开关；environment_variables/conversation_variables/rag_pipeline_variables 三个 JSON 文本列承载变量定义（`api/models/workflow.py:232-259`）。
- **主要查询与索引**：(tenant_id, app_id, version) 列出版本；部分唯一索引 (app_id, version_number) 保证编号不重（`api/models/workflow.py:203-213`）。

### workflow_version_counters —— 版本号分配器

- **用途**：给每个应用分配永不复用的发布版本号 #N。
- **结构**：只有 app_id（主键）与 last_version_number 两列，一应用一行（`api/models/workflow.py:750-765`）。
- **非显然列**：注释明确了不变量——号段只增不复用，删除已发布版本不回收号；app_id 是多态引用（应用/管道/快照共用 UUID 空间），因此不需要 owner-type 列（`api/models/workflow.py:751-759`）。
- **主要查询与索引**：发布流程在事务内按 app_id 点查并自增，主键即索引；用独立小表换掉 `max(version)+1` 的并发撞号。

### workflow_runs —— 工作流运行记录

- **用途**：一次工作流执行的完整快照。
- **结构**：UUID 主键 + tenant_id/app_id/workflow_id、version、created_by_role/created_by、status、error、elapsed_time、total_steps、finished_at、created_at；常规列从略。
- **非显然列**：`graph/inputs/outputs` 三个 LongText 冗余拷贝**运行当时**的画布与数据——定义会持续变化，运行记录必须能脱离当前定义复现（`api/models/workflow.py:870-872`）；`triggered_from`（debugging/app-run）区分调试与正式运行；`created_by_role`（account/end_user）+ `created_by` 多态创建者；`total_tokens` 用 BigInteger（`api/models/workflow.py:875`）；`task_id` 可空，暂停重放的历史 run 没有（`api/models/workflow.py:854-855`）。
- **主要查询与索引**：按租户+应用+触发来源列 (tenant_id, app_id, triggered_from)；时间游标 (created_at, id)；用户近期运行六列复合索引 (tenant_id, app_id, created_by_role, created_by, triggered_from, created_at)；task_id 部分索引 WHERE 非空（`api/models/workflow.py:830-844`）。

### workflow_node_executions —— 节点执行记录

- **用途**：运行内每个节点的执行明细，调试与观测的主数据。
- **结构**：UUID 主键 + tenant_id/app_id/workflow_id、workflow_run_id、node_id/node_type/title、index（执行序号）、predecessor_node_id、status、error、elapsed_time、created_by_role/created_by、created_at/finished_at；常规列从略。
- **非显然列**：`inputs/process_data/outputs/execution_metadata` 四个 LongText 承载大 JSON——大值另经 offload 表卸载（见下）；`node_execution_id`/`triggered_from_workflow_id`/`triggered_from_node_execution_id` 支撑子流程嵌套归因（`api/models/workflow.py:1097-1110`）。
- **主要查询与索引**：按 run 列节点 (workflow_run_id)；按节点维度统计 (tenant_id, app_id, workflow_id, triggered_from, node_id)；无名索引显式 (tenant_id, workflow_id, node_id, created_at DESC) 服务「某节点最近执行」倒序查；ORM 关系 `lazy="raise"` 防隐式加载（`api/models/workflow.py:1046-1075,1113-1128`）。

### workflow_node_execution_offload —— 大字段卸载索引

- **用途**：节点级大输入/输出的对象存储索引行，主执行表行宽与库存量解耦。
- **结构**：UUIDv7 主键 + tenant_id/app_id、type、file_id、created_at；常规列从略。
- **非显然列**：`node_execution_id` 可空——NULL 表示尚未关联到执行记录、待垃圾回收；唯一约束 (node_execution_id, type) 利用 PostgreSQL「NULL 互不相等」允许多条待回收行共存，注释讨论过 15 版 `nulls distinct` 语法但选择兼容 14（`api/models/workflow.py:1268-1292`）；`file_id` 指向 upload_files 即对象存储对象（`api/models/workflow.py:1310-1311`）；inputs 与 outputs 拆两条记录而非合并一条，注释完整记录了取舍：合并要么丢实时可观测性、要么引入缓冲复杂度（`api/models/workflow.py:1295-1308`）。
- **主要查询与索引**：file_id 索引服务 GC 反查；唯一约束兼做 (node_execution_id, type) 点查。

### api_tokens —— 服务 API 密钥（含资源绑定）

- **用途**：服务 API 的接入密钥，app 型与 dataset 型两类。
- **结构**：UUID 主键 + type、token、app_id、tenant_id、last_used_at、created_at（`api/models/model.py:2232-2244`）。
- **非显然列**：`token`（String 255）存**明文**随机串（前缀 + 随机字符 + 生成时查重重试），与 litellm 的哈希方案相反——每次调用按 token 点查，不需要摘要比对（`api/models/model.py:2246-2252`）；dataset 型的细粒度授权不在本表，而在 `dataset_api_token_bindings` 绑定行：无绑定行 = 可访问租户内全部知识库（向后兼容默认），有绑定行 = 只限绑定的那几个；绑定行用 resource_type 判别列 + CHECK 约束保证 dataset_id/control_space_id 二选一，FK 全部 CASCADE 防悬空（`api/models/model.py:2255-2305`）。
- **主要查询与索引**：(token, type) 鉴权点查；(app_id, type) 与 (tenant_id, type) 服务管理端列表（`api/models/model.py:2225-2230`）。

### upload_files —— 对象存储文件元数据

- **用途**：全平台文件（用户上传、工具产物、offload 大对象）的元数据行，被消息、分段、offload 等引用。
- **结构**：UUID 主键 + tenant_id、storage_type、key（对象存储键）、name、size、extension、mime_type、hash、source_url、created_at；常规列从略。
- **非显然列**：`created_by_role`（account/end_user/dataset_api_key）+ `created_by` 多态所有者，一行文件可能来自三类主体之一（`api/models/model.py:2329-2353`）；`used/used_by/used_at` 设计意图是「是否被引用」，但注释直言这三个字段维护不一致、新代码不要依赖——未引用清理必须另查引用表（`api/models/model.py:2336-2342`）；id 在应用层生成以省一次往返（`api/models/model.py:2315-2321`）。
- **主要查询与索引**：(tenant_id, created_by_role, created_by) 服务「我的文件」列表（`api/models/model.py:2310-2313`）。

## 性能与数据库优化

以下手法均读自 DDL、迁移、索引或查询代码：

1. **软删除配套部分索引**：conversations 的三个索引带 `WHERE is_deleted IS false/true` 且按 DESC 排序，活跃列表与回收站互不干扰（`api/models/model.py:1138-1155`）；workflow_runs.task_id 部分索引 WHERE `task_id IS NOT NULL`（`api/models/workflow.py:843`）；workflows.version_number 唯一索引 WHERE 非空（`api/models/workflow.py:206-212`）。
2. **迁移中并发建索引**：近期迁移用 `postgresql_concurrently=True` 在线上库建索引避免锁表，如 `api/migrations/versions/2026_10_10_1200-c6f4a90d8b31_add_workflow_pause_task_id.py:34`、`2026_03_04_1600-6b5f9f8b1a2c_add_user_id_to_workflow_draft_variables.py:39`、`2026_07_15_1600-3c9f8e2a1d7b_add_workflow_run_archive_bundle_cursor_indexes.py:32`、`2025_06_06_1424-4474872b0ee6_workflow_draft_varaibles_add_node_execution_id.py:41`。
3. **JSONB + GIN 索引**：AdjustedJSON 在 PostgreSQL 映射为 JSONB、其他库映射 JSON（`api/models/types.py:161-179`）；`adjusted_json_index` 只在 PostgreSQL 生成 GIN 索引（`api/models/types.py:358-363`），用在 datasets.retrieval_model（`api/models/dataset.py:156`）与 documents.doc_metadata（`api/models/dataset.py:381`）。
4. **大字段卸载到对象存储**：节点执行的 inputs/outputs 大对象写入对象存储，主表只留 (node_execution_id, type, file_id) 索引行，行宽与库存量解耦（`api/models/workflow.py:1264-1335`）。
5. **归档代替删除**：历史 run 打包成对象存储 bundle，主库 `workflow_run_archive_bundles` 只存 (tenant_id, year, month, shard, bundle_id) 等索引列与计数、行可从对象清单重建；归档与删除之间用 Redis 月度租约锁互斥，锁带 TTL 续期防 worker 崩溃死锁（`api/models/workflow.py:1520-1555`、`api/services/retention/workflow_run/archive_month_lock.py:43-44`）。
6. **UUIDv7 时间有序主键**：providers、provider_credentials 等新表用 uuidv7 作主键默认值（RFC 9562，时间前缀使 B 树插入近似顺序，缓解 UUIDv4 随机写放大），老表仍是 UUIDv4（`api/models/provider.py:49,302`、`api/libs/uuid_utils.py:134-139`）。
7. **embedding 内容哈希去重**：(model_name, hash, provider_name) 唯一约束让相同文本在同模型下只存一份向量（pickle 序列化 BLOB），跨文档共享（`api/models/dataset.py:712-741`）。
8. **向量 collection 按 dataset 命名隔离**：`Vector_index_{dataset_id}_Node`，一个知识库一个 collection，检索互不串扰也便于按租户清理（`api/models/dataset.py:297-299`）。
9. **租户私钥的 Redis 短缓存**：解密供应商凭据所需的租户私钥从对象存储读出后以 120 秒 TTL 缓存 Redis，避免每次解密都打对象存储（`api/libs/rsa.py:65-81`）。
10. **ORM 层防御性配置**：可能产生隐式查询的关系一律 `lazy="raise"`，强制显式 selectinload，把 N+1 变成显式错误（`api/models/provider.py:76-83`、`api/models/workflow.py:883-891,1113-1128`）。
11. **枚举与跨库类型统一**：EnumText 把 StrEnum 映射成定长 VARCHAR 并做长度校验，三方言共用同一套 DDL 语义（`api/models/types.py:306-355`）。
12. **消息游标索引**：(created_at, id) 复合索引支撑「时间分页且同秒多条」的稳定游标，见 messages（`api/models/model.py:1485`）、workflow_runs（`api/models/workflow.py:833`）。

## 可迁移的建模模式

| 模式 | 本项目怎么做 | 证据 | 照搬注意 |
| --- | --- | --- | --- |
| 多租户隔离 | 资源行内联 tenant_id；成员与角色放关系行；密钥体系以租户为根 | `api/models/account.py:214-239`；`api/libs/rsa.py:65-81` | 租户列要进高频复合索引的前缀位；角色判权只查 join 行，别再查用户表 |
| 软删除 | 布尔列 + 按查询方向设计的部分索引，活跃与回收站各走各的索引 | `api/models/model.py:1135-1156` | 每条列表 SQL 都要配对部分索引，否则软删除拖慢主列表 |
| 审计与历史版本 | 「草稿行 + 不可变版本行 + 运行时冻结拷贝」三层；操作日志独立成表 | `api/models/workflow.py:184-186,870-872`；`api/models/model.py:2012-2036` | 版本行会随发布膨胀，要有配套归档（本项目用对象存储 bundle） |
| JSON 灵活字段 | 方言感知 JSON 类型（PG 用 JSONB）+ 按需 GIN；读侧补默认值兼容旧数据 | `api/models/types.py:161-179,358-363` | GIN 索引只建在真正要过滤的列上；旧数据迁移靠读适配而不是回写 |
| 租户内业务编号 | 独立计数器表一对象一行，事务内自增，删除不回收号 | `api/models/workflow.py:750-765` | 编号唯一性用部分唯一索引排除草稿行；不要用 max()+1 |
| 限流与配额 | 配额字段直接内联业务行（app 的 rpm/rph、provider 的 quota_used），配额行与凭据行分离 | `api/models/model.py:450-451`；`api/models/provider.py:41-66` | quota_used 是热点列，高频累加要评估行锁；本项目场景更新频率低 |
| 身份与凭据映射 | 密文存库、公钥存租户行、私钥存外部存储并 Redis 短缓存；凭据行与业务行解耦 | `api/models/provider.py:290-317`；`api/libs/rsa.py:46-106` | 密文格式要带版本前缀（HYBRID:）便于算法升级；拖库不等于拿到密钥 |
| 计数器与反范式 | 命中数/轮次内联行上；流水表冗余 app_mode 等免 join 维度 | `api/models/dataset.py:595`；`api/models/model.py:1543-1545` | 冗余列只服务固定查询形态，写放大要可控 |
| 幂等与去重 | embedding 按「模型+内容哈希+供应商」唯一键去重；服务密钥生成时查重重试 | `api/models/dataset.py:716`；`api/models/model.py:2246-2252` | 哈希去重的前提是内容可复算；随机串生成要处理唯一冲突重试 |
| 任务与队列 | Celery 结果表直接落主库；触发器日志记录队列名与 Celery 任务 ID 便于追踪 | `api/models/task.py:17-38`；`api/models/trigger.py:264-265` | 任务表用数据库做 broker 只适合中小规模；要给 status/created_at 建索引供清理 |

## 来源

- [1] [oss] langgenius/dify @ commit `c352bd2`，快照经 GitHub tarball 获取；许可证结论依据快照根目录 `LICENSE`（22 行：修改版 Apache 2.0，附加多租户与 LOGO 条款）。文中所有 `路径:行号` 均相对该快照根目录。

## 未核实

- star 数（约 16 万为任务给定值，快照内无 GitHub 元数据可查）。
- 生产部署的默认数据库选型与连接池参数（`docker/` 编排未读，代码层只确认了 PostgreSQL/MySQL/SQLite 三方言支持）。
- 向量库写侧实现（collection 创建、upsert 与检索代码在 `api/core/rag/`，本卡未读，只引用了 dataset 表侧的 collection 命名与绑定表）。
- knowledge_fs、human_input、external_agent、dify_builder 等较新模块（合计约 80 张表）只清点了数量，未逐表拆解，见全景中的对应小节。
- `embeddings` 表使用 pickle 存 BLOB 的安全性：判断：pickle 反序列化有已知安全风险，代码在 `api/models/dataset.py:741` 用 `# noqa: S301` 标注了这一点；实际风险取决于该表是否只写内部生成的数据，未做端到端验证。
- 消息表与运行表是否有线上分区方案：在模型与迁移中未读到分区定义。判断：Dify 靠「卸载 + 归档」控制体积而不是表分区，此判断仅基于本快照内代码。
