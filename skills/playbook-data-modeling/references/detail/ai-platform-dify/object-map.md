# Dify 领域对象全景

> 基线：langgenius/dify @ c352bd2（修改版 Apache 2.0；GitHub tarball 只读快照）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

口径：数的是 `api/models/*.py` 里 SQLAlchemy 模型声明的 `__tablename__`——共 237 张（`rg -c '__tablename__ = "' api/models/ -g '*.py'` = 237，`sort -u` 后仍 237），含 Celery 自带的 `celery_taskmeta`/`celery_tasksetmeta` 两张任务表，不含数据库内部表；另有 1 张 `tenant_credit_pools` 只由迁移 `api/migrations/versions/2025_12_25_1039-7df29de0f6be_add_credit_pool.py` 建表、api/models 下没有模型类，部署库里真实存在，一并计入，总数 238。子域按表名前缀与所在模型文件归类。本文件与卡片基于同一快照 commit `c352bd2` [1]；「关键关系与约束」一列只写打开文件核对过的，没读到的写「未读到」；「用途」一列对未精读的表按表名与所在文件的角色标注，细节以「未读到」为准。

Dify 迭代很快，快照里 knowledge_fs、human_input、external_agent、dify_builder 等模块的表是较新功能，多数只有表名与类定义级别的信息。卡片入口见 [ai-platform-dify.md](../../cards/ai-platform-dify.md)。

## 租户、账号与身份（20 张）

平台的地基：workspace 本体、登录账号、成员关系、OAuth/个人访问令牌等凭证，以及租户级策略与操作审计。其余一切业务表都通过 tenant_id 挂在这个子域下。深读见 [tenant-account.md](tenant-account.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/tenant-account.md](schema/tenant-account.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 精读 |
| --- | --- | --- | --- | --- |
| tenants | workspace 本体 | 主键 id；encrypt_public_key 存租户 RSA 公钥 | 公钥入库、私钥进对象存储的加密体系根 | 卡片 |
| accounts | 登录账号 | email 与 normalized_email 双列双索引 | 规范化邮箱与展示邮箱分离 | 卡片 |
| tenant_account_joins | 成员关系与角色 | unique(tenant_id, account_id)；role 内联 | 角色放关系行，判权只查一行 | 卡片 |
| account_integrates | 第三方 OAuth 绑定（GitHub/Google） | unique(account_id, provider)、unique(provider, open_id)；encrypted_token | 第三方 token 加密存储 | 常规 |
| account_webapps | 账号对 WebApp 的收藏/最近使用 | unique(account_id, tenant_id, app_id)；removed_at/favorited_at 参与部分排序索引 | 用时间戳列而不是布尔做收藏/移除 | 常规 |
| invitation_codes | 邀请码批次的核销 | (code, status) 索引；used_by_tenant/account 记核销方 | 批次号 batch 索引支撑运营查询 | 常规 |
| dify_setups | 安装初始化标记 | 主键是 version 字符串而非 id | 用版本串做主键的安装标记表 | 常规 |
| oauth_access_tokens | 平台自身签发的 OAuth access token | subject_email 列（细节未读到） | 未读到 | 常规 |
| oauth_provider_apps | 作为 OAuth provider 注册的客户端 | client_id 索引（细节未读到） | 未读到 | 常规 |
| personal_access_tokens | 控制台个人访问令牌 | secret_digest 唯一索引；unique(account_id, creation_key) | 只存 SHA 摘要 + 尾 4 位，明文不落库；scope_mode 两列区分资源与工作区范围 | 全景 |
| personal_access_token_resources | PAT 可访问的资源绑定 | unique(token_id, resource_type, resource_id) | 资源名做快照列（display_name_snapshot），资源改名不影响审计 | 常规 |
| personal_access_token_workspaces | PAT 的工作区范围绑定 | unique(token_id, workspace_id) | 同上快照思路 | 常规 |
| resource_access_tokens | WebApp 级访问令牌 | 未读到 | 未读到 | 常规 |
| resource_access_tokens_relation | 资源令牌与资源的关联 | 未读到 | 未读到 | 常规 |
| account_step_by_step_tour_states | 新手引导步骤状态 | 未读到 | 常规 | 常规 |
| account_plugin_permissions | 租户插件安装/调试权限 | unique(tenant_id) 一租户一行 | 权限枚举默认收紧（install=admins、debug=noone） | 常规 |
| tenant_plugin_auto_upgrade_strategies | 插件自动升级策略 | unique(tenant_id, category)；include/exclude_plugins JSON 列表 | 策略行按类别一租户多行 | 常规 |
| account_trial_app_records | 试用应用的账号记录 | unique(account_id, app_id) | 常规 | 常规 |
| operation_logs | 控制台操作审计 | (tenant_id, account_id, action) 索引；content JSON | 审计按「租户+人+动作」组织查询 | 卡片 |
| tenant_credit_pools | 租户级配额池（pool_type 区分池型，额度与用量内联） | 主键 id；pool_type、tenant_id 两索引；pool_type server_default 'trial' | 仅由迁移 2025_12_25_1039-7df29de0f6be_add_credit_pool.py 建表，api/models 下没有模型类 | 全景 |

## 应用与分发（16 张）

应用的元数据与分发面：应用本体、编排配置快照、探索/安装/收藏等分发行为、标签体系、外部扩展回调。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/apps-and-distribution.md](schema/apps-and-distribution.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 精读 |
| --- | --- | --- | --- | --- |
| apps | 应用本体 | tenant_id 索引；mode 决定配置走哪张表 | app_model_config_id 与 workflow_id 两个互斥配置指针 | 卡片 |
| app_model_configs | 简单应用的编排配置快照 | app_id 单索引；整行即一份可序列化配置 | 配置独立成行，发布=换指针 | 卡片 |
| app_stars | 应用收藏标记 | unique(tenant_id, account_id, app_id) | 收藏按租户内账号去重 | 常规 |
| app_connections | 应用与外部渠道连接 | 未读到 | 未读到 | 常规 |
| app_dataset_joins | 应用与知识库的挂载关系 | (dataset_id, app_id) 复合索引 | 常规 | 常规 |
| app_knowledge_fs_space_joins | 应用与 KnowledgeFS 空间挂载 | 未读到（新模块） | 未读到 | 常规 |
| app_mcp_servers | 应用发布为 MCP server | unique(tenant_id, app_id)、unique(server_code) | 随机短码 server_code 生成时查重重试 | 常规 |
| installed_apps | 应用安装到工作区 | unique(tenant_id, app_id) | 常规 | 常规 |
| installed_app_connection_configurations | 已安装应用的连接配置 | 未读到 | 未读到 | 常规 |
| recommended_apps | 官方推荐应用位 | (is_listed, language) 索引 | 推荐位按语言分区 | 常规 |
| trial_apps | 试用应用 | unique(app_id) | 常规 | 常规 |
| sites | WebApp 外壳配置 | app_id 索引、(code, status) 索引；custom_disclaimer 512 字上限用 ORM validates 校验 | 校验放模型层（@validates）兜住 API 层 | 常规 |
| exporle_banners | 探索页横幅（拼写即 exporle） | 未读到 | 表名拼写保留原样 | 常规 |
| tags | 标签定义 | 未读到 | 常规 | 常规 |
| tag_bindings | 标签与目标对象绑定 | target_id + tenant_id 参与查询（细节未读到） | 通用绑定表按 target_id 多态引用 | 常规 |
| api_based_extensions | 外部 API 扩展点（回调） | tenant_id 索引；api_key LongText | 常规 | 常规 |

## 密钥与 API 用量（4 张）

服务 API 的接入与计量：密钥、密钥的资源级授权、请求日志与限流日志。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/api-keys-and-usage.md](schema/api-keys-and-usage.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 精读 |
| --- | --- | --- | --- | --- |
| api_tokens | 服务 API 密钥（app/dataset 两型） | (token, type) 鉴权索引 | token 明文点查方案（与哈希方案互为对照） | 卡片 |
| dataset_api_token_bindings | 知识库密钥的资源级授权 | resource_type 判别列 + CHECK 二选一；FK 全 CASCADE | 「无绑定=全集」的向后兼容语义 | 卡片 |
| api_requests | 服务 API 请求日志 | (tenant_id, api_token_id) 索引；request/response LongText | 常规 | 常规 |
| rate_limit_logs | 知识库操作限流日志 | (tenant_id)、(operation) 索引 | 常规 | 常规 |

## 模型供应商与凭据（10 张）

多供应商接入的完整链路：接入行、加密凭据、模型级凭据与设置、租户默认模型、负载均衡、购买订单、凭据权限。深读见 [provider-credential.md](provider-credential.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/provider-credential.md](schema/provider-credential.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 精读 |
| --- | --- | --- | --- | --- |
| providers | 供应商接入行（配额载体） | unique(tenant_id, provider_name, provider_type, quota_type)；credential_id 指向当前凭据 | 配额行与凭据行分离 | 卡片 |
| provider_credentials | 加密凭据库 | (tenant_id, provider_name) 索引；encrypted_config 密文 | HYBRID 混合加密；visibility 做数据 | 卡片 |
| provider_models | 供应商下启用的模型 | unique(tenant_id, provider_name, model_name, model_type) | 模型级 credential_id 指针 | 深读 |
| provider_model_credentials | 模型级加密凭据 | (tenant_id, provider_name, model_name, model_type) 索引 | 密文下沉到模型粒度 | 深读 |
| provider_model_settings | 模型启用/负载均衡开关 | (tenant_id, provider_name, model_type) 索引 | 开关独立成表，避免抖动主行 | 深读 |
| tenant_default_models | 租户默认模型（按类型） | unique(tenant_id, model_type) | 每类型唯一，覆盖即换默认 | 深读 |
| tenant_preferred_model_providers | 租户偏好供应商 | (tenant_id, provider_name) 索引 | 常规 | 深读 |
| provider_orders | 配额购买订单 | (tenant_id, provider_name) 索引；payment_status 状态列 | 订单字段宽（payment/transaction/refund 时间各自一列） | 深读 |
| load_balancing_model_configs | 模型负载均衡配置 | (tenant_id, provider_name, model_type) 索引；encrypted_config 密文 | 多套凭据轮询的配置行 | 深读 |
| credential_permissions | 凭据级账号授权 | (credential_id, credential_type)、account_id、tenant_id 三索引 | 凭据共享做显式授权行 | 深读 |

## 对话与消息（14 张）

会话与消息流水，以及围绕消息的反馈、标注、文件、Agent 思考链和终端用户身份。深读见 [conversation-message.md](conversation-message.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/conversation-message.md](schema/conversation-message.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 精读 |
| --- | --- | --- | --- | --- |
| conversations | 会话容器 | 软删除部分索引三件套 | is_deleted 配套部分索引 | 卡片 |
| messages | 消息流水与计费 | conversation_id 显式 FK；9 索引 | 单价内联、双身份方向索引 | 卡片 |
| message_feedbacks | 消息点赞点踩 | (message_id, from_source)、(conversation_id, from_source, rating) 索引 | 用户与管理员反馈共表用 from_source 区分 | 深读 |
| message_files | 消息携带的文件引用 | message_id/upload_file_id/created_by 三索引；upload_file_id 指向 upload_files | belongs_to 区分问题侧/答案侧文件 | 深读 |
| message_annotations | 管理员标注问答对 | conversation_id 显式 FK | 标注可脱离具体 message 复用 | 深读 |
| app_annotation_hit_histories | 标注命中历史 | app/account/annotation/message 四索引 | 命中即记一行，用于运营分析 | 深读 |
| app_annotation_settings | 标注回复的模型配置 | 未读到 | 未读到 | 深读 |
| message_agent_thoughts | Agent 思考链分步记录 | 未读到（列未读） | 未读到 | 深读 |
| message_chains | 消息链（Chain 类型扩展） | message_id 索引；input/output LongText | 常规 | 常规 |
| pinned_conversations | WebApp 置顶会话 | (app_id, conversation_id, created_by_role, created_by) 索引 | 按查看者身份组织置顶 | 常规 |
| saved_messages | WebApp 保存的消息 | (app_id, message_id, created_by_role, created_by) 索引 | 同上 | 常规 |
| end_users | 终端用户（WebApp/API 侧） | unique(tenant_id, app_id, type, account_id)；session 索引 | 账号与终端用户两层身份，account_id 内联打通 | 深读 |
| execution_extra_contents | 执行扩展内容（人审输入等） | 未读到 | 未读到 | 常规 |
| im_message_event | IM 消息事件 | 未读到 | 未读到 | 常规 |

## 终端用户连接（4 张）

终端用户通过外部渠道（IM 等）接入 WebApp 的连接与修订记录，用于连接配置的版本化与用户确认。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/end-user-connections.md](schema/end-user-connections.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 精读 |
| --- | --- | --- | --- | --- |
| end_user_connections | 终端用户的外部连接 | 未读到 | 未读到 | 常规 |
| end_user_connection_revisions | 连接配置修订 | 未读到 | 配置变更走修订行 | 常规 |
| end_user_connection_revision_acceptances | 修订的用户接受记录 | 未读到 | 修订+接受两表分离 | 常规 |
| session_connections | 会话级连接 | 未读到 | 未读到 | 常规 |

## 知识库与检索（46 张）

RAG 的完整落点：数据集/文档/分段主链路 21 张，KnowledgeFS（新版文件空间）20 张，知识 Agent 授权 5 张。主链路深读见 [knowledge-rag.md](knowledge-rag.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/knowledge-rag.md](schema/knowledge-rag.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 精读 |
| --- | --- | --- | --- | --- |
| datasets | 知识库 | tenant_id 索引；retrieval_model GIN | 索引方式/嵌入模型绑定在库上 | 卡片 |
| documents | 文档与索引流水线状态机 | 阶段时间戳列组 | 状态机=总状态+阶段时间戳 | 卡片 |
| document_segments | 分段（向量节点对接层） | 6 索引含双复合租户裁剪 | index_node_id/hash 指针对 | 卡片 |
| child_chunks | 父子分段的子块 | (tenant_id, dataset_id, document_id, segment_id, index_node_id) 五列复合索引 | 父子两段式检索的内容层 | 卡片 |
| dataset_process_rules | 分段处理规则 | dataset_id 索引；rules JSON 文本 | automatic/custom/hierarchical 三模式 | 全景 |
| dataset_keyword_tables | 经济模式关键词倒排 | dataset_id 唯一；keyword_table LongText | 一库一行整表 JSON/文本 | 全景 |
| embeddings | embedding 内容缓存 | unique(model_name, hash, provider_name) | 内容哈希去重；pickle BLOB 要注意 | 卡片 |
| dataset_collection_bindings | 向量 collection 绑定 | (provider_name, model_name) 索引 | 换嵌入模型=新 collection 并存 | 全景 |
| dataset_queries | 检索查询日志 | dataset_id 索引 | 常规 | 全景 |
| dataset_permissions | 知识库级账号授权 | dataset/account/tenant 三索引 | only_me 权限的显式授权行 | 全景 |
| dataset_metadatas | 元数据字段定义 | tenant_id、dataset_id 索引；type 枚举 | 元数据 schema 独立成表 | 全景 |
| dataset_metadata_bindings | 元数据值绑定到文档 | metadata_id、document_id 索引 | 定义与值分离（EAV 变体） | 全景 |
| dataset_auto_disable_logs | 知识库自动停用日志 | tenant/dataset/created_at 索引；notified 布尔 | 故障自动停用的可审计记录 | 全景 |
| dataset_retriever_resources | 检索命中资源记录 | 未读到 | 未读到 | 全景 |
| external_knowledge_apis | 外部知识 API 注册 | tenant_id、name 索引；settings JSON 文本 | 外部 RAG 的连接配置行 | 全景 |
| external_knowledge_bindings | 数据集与外部知识绑定 | dataset/external_knowledge/api 四索引 | 自建库与外部库的桥接表 | 全景 |
| tidb_auth_bindings | TiDB 向量集群的租户授权 | tenant/active/status/created_at 四索引；password 列 | 一套第三方向量集群的授权分发表 | 全景 |
| whitelists | 租户级功能白名单 | tenant_id 索引；category 列 | 常规 | 全景 |
| document_pipeline_execution_logs | RAG 管道对文档的执行日志 | document_id 索引；input_data JSON | 管道化索引的运行留痕 | 全景 |
| document_segment_summaries | 分段摘要（父子分段检索） | chunk_id 索引；status 枚举 | 摘要也有 index_node_id/hash 对 | 全景 |
| segment_attachment_bindings | 分段与附件绑定 | (tenant_id, dataset_id, document_id, segment_id) 复合索引 | 多模态分段挂附件 | 全景 |
| knowledge_fs_control_spaces | KnowledgeFS 控制空间（新模块） | 未读到 | 未读到 | 全景 |
| knowledge_fs_control_space_permissions | 空间权限 | 未读到 | 未读到 | 全景 |
| knowledge_fs_api_credentials | 空间 API 凭据 | 未读到 | 未读到 | 全景 |
| knowledge_fs_authorization_revisions | 授权修订 | 未读到 | 未读到 | 全景 |
| knowledge_fs_capability_issuance_audits | 能力签发审计 | 未读到 | 未读到 | 全景 |
| knowledge_fs_capability_issuance_reservations | 能力签发预留 | 未读到 | 未读到 | 全景 |
| knowledge_fs_cleanup_authorizations | 清理授权 | 未读到 | 未读到 | 全景 |
| knowledge_fs_external_access_policies | 外部访问策略 | 未读到 | 未读到 | 全景 |
| knowledge_fs_lifecycle_outbox | 生命周期 outbox | 未读到 | outbox 模式落库 | 全景 |
| knowledge_fs_migration_issues | 迁移问题登记 | 未读到 | 未读到 | 全景 |
| knowledge_fs_migration_quarantine | 迁移隔离区 | 未读到 | 未读到 | 全景 |
| knowledge_fs_shadow_authorization_diffs | 影子授权差异 | 未读到 | 影子比对的落库 | 全景 |
| knowledge_fs_shadow_authorization_observations | 影子授权观测 | 未读到 | 未读到 | 全景 |
| knowledge_fs_space_tag_bindings | 空间标签绑定 | 未读到 | 未读到 | 全景 |
| knowledge_fs_staged_uploads | 分阶段上传 | 未读到 | 未读到 | 全景 |
| knowledge_fs_upgrade_documents | 升期文档 | 未读到 | 未读到 | 全景 |
| knowledge_fs_upgrade_file_leases | 升级文件租约 | 未读到 | 租约模式 | 全景 |
| knowledge_fs_upgrade_jobs | 升级任务 | 未读到 | 未读到 | 全景 |
| knowledge_fs_upgrade_sources | 升级来源 | 未读到 | 未读到 | 全景 |
| knowledge_fs_workspace_cutover_ledgers | 工作区切换台账 | 未读到 | 台账（ledger）模式 | 全景 |
| knowledge_agent_clients | 知识 Agent 客户端注册 | 未读到 | 未读到 | 全景 |
| knowledge_agent_grants | 知识 Agent 授权 | 未读到 | 未读到 | 全景 |
| knowledge_agent_grant_spaces | 授权与空间绑定 | 未读到 | 未读到 | 全景 |
| knowledge_agent_refresh_tokens | 刷新令牌 | 未读到 | 未读到 | 全景 |
| knowledge_agent_workspace_settings | 知识 Agent 工作区设置 | 未读到 | 未读到 | 全景 |

## 工作流定义与运行（17 张）

版本化画布、运行/节点执行、大字段卸载、归档、变量、暂停恢复与画布协作评论。深读见 [workflow-run.md](workflow-run.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/workflow-run.md](schema/workflow-run.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 精读 |
| --- | --- | --- | --- | --- |
| workflows | 画布定义（草稿+版本行） | 部分唯一索引 (app_id, version_number) | 草稿/发布同表不同行 | 卡片 |
| workflow_version_counters | 版本号分配器 | app_id 主键，一应用一行 | 号段只增不复用 | 卡片 |
| workflow_runs | 运行快照 | 六列复合索引、游标索引、task_id 部分索引 | graph/inputs/outputs 冻结拷贝 | 卡片 |
| workflow_node_executions | 节点执行明细 | 四索引含倒序无名索引 | 大字段外移+lazy=raise | 卡片 |
| workflow_node_execution_offload | 大字段卸载索引 | unique(node_execution_id, type) 依赖 PG NULL 互异性 | NULL 语义当 GC 队列用 | 卡片 |
| workflow_app_logs | 应用执行日志（排除调试） | (tenant_id, app_id)、workflow_run_id 索引 | 与 run 表分离，日志面更窄 | 深读 |
| workflow_archive_logs | 归档后的窄快照 | run_* 列组 + log_* 可空列组 | 归档表保留摘要即可复现列表页 | 深读 |
| workflow_run_archive_bundles | 对象存储归档的查询索引 | unique(tenant_id, year, month, shard, bundle_id) | 行可从对象清单重建 | 卡片 |
| workflow_conversation_variables | 会话变量存储 | (id, conversation_id) 复合主键 | 非 UUID 变量名用 uuid5 固定化 | 深读 |
| workflow_draft_variables | 调试期草稿变量 | unique(app_id, user_id, node_id, name) | 变量按「谁在调哪个节点」隔离 | 深读 |
| workflow_draft_variable_files | 草稿变量大值卸载 | upload_file_id 索引 | 变量大值也走对象存储 | 深读 |
| workflow_pauses | 运行暂停状态 | unique(workflow_run_id) 一对一 | 外键反指避免改大表 | 深读 |
| workflow_pause_reasons | 暂停原因（HITL v1 遗留） | pause_id 索引 | 注释明示新代码不再写 | 深读 |
| workflow_comments | 画布协作评论 | 未读到 | 未读到 | 全景 |
| workflow_comment_replies | 评论回复 | 未读到 | 未读到 | 全景 |
| workflow_comment_mentions | 评论 @ 提及 | 未读到 | 未读到 | 全景 |
| workflow_agent_node_bindings | 画布节点与 Agent 绑定 | 未读到 | 未读到 | 全景 |

## 触发器与自动化（8 张）

webhook/定时/插件三类触发方式的订阅、绑定与执行日志。深读见 [tool-trigger.md](tool-trigger.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/tool-trigger.md](schema/tool-trigger.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 精读 |
| --- | --- | --- | --- | --- |
| trigger_subscriptions | 外部事件的订阅注册 | 未读到（列未读） | 未读到 | 深读 |
| trigger_oauth_system_clients | 触发器 OAuth 系统级客户端 | 未读到 | 系统级/租户级客户端分表 | 深读 |
| trigger_oauth_tenant_clients | 触发器 OAuth 租户级客户端 | 未读到 | 同上 | 深读 |
| app_triggers | 应用级触发配置 | 未读到 | 未读到 | 深读 |
| workflow_trigger_logs | 触发执行日志（含重试） | status/created_at/workflow_run_id/workflow_id 四索引；celery_task_id 列 | 触发-执行-重试的可观测闭环 | 卡片 |
| workflow_webhook_triggers | webhook 与节点绑定 | tenant_id 索引；webhook_id 拼 URL | webhook_id 即路由键 | 深读 |
| workflow_plugin_triggers | 插件触发注册 | 未读到 | 未读到 | 深读 |
| workflow_schedule_plans | 定时触发计划 | 未读到 | 未读到 | 深读 |

## 工具与插件（11 张）

四类工具供应商（内置/API/MCP/工作流）与工具运行期数据。深读见 [tool-trigger.md](tool-trigger.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/tools-and-plugins.md](schema/tools-and-plugins.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 精读 |
| --- | --- | --- | --- | --- |
| tool_builtin_providers | 内置工具的租户凭据 | unique(tenant_id, provider, name)；encrypted_credentials | credential_type 区分 api-key/oauth2 | 深读 |
| tool_api_providers | 用户自定义 API 工具 | unique(name, tenant_id)；schema/tools_str/credentials_str 三 JSON 文本列 | OpenAPI 原文入库，tools 解析后冗余一列 | 深读 |
| tool_mcp_providers | MCP 工具供应商 | 未读到 | 未读到 | 深读 |
| tool_workflow_providers | 把工作流发布为工具 | unique(name, tenant_id) | 工作流即工具 | 深读 |
| tool_files | 工具运行期文件 | 未读到 | 未读到 | 全景 |
| tool_label_bindings | 工具标签绑定 | unique(tool_id, label_name) | tool_id 是多态字符串 | 全景 |
| tool_model_invokes | 工具调用的模型用量记录 | 未读到 | 未读到 | 全景 |
| tool_published_apps | 工具发布应用（类名 Deprecated 前缀） | 未读到 | 旧机制遗留，表保留 | 全景 |
| tool_conversation_variables | 工具的会话变量 | 未读到 | 未读到 | 全景 |
| tool_oauth_system_clients | 工具 OAuth 系统级客户端 | 未读到 | 与触发器域同构分表 | 深读 |
| tool_oauth_tenant_clients | 工具 OAuth 租户级客户端 | 未读到 | 同上 | 深读 |

## 数据源接入（5 张）

Notion 等同步数据源的凭证：系统级参数、租户级参数、租户内数据源实例与绑定。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/datasource-integrations.md](schema/datasource-integrations.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 精读 |
| --- | --- | --- | --- | --- |
| datasource_providers | 租户的数据源实例 | unique(tenant_id, plugin_id, provider, name)；encrypted_credentials AdjustedJSON | 凭据列直接用 JSONB 类型 | 深读 |
| datasource_oauth_params | 系统级 OAuth client 参数 | unique(plugin_id, provider) | 系统/租户两级 OAuth 参数分表 | 深读 |
| datasource_oauth_tenant_params | 租户级 OAuth 参数 | unique(tenant_id, plugin_id, provider) | 同上 | 深读 |
| data_source_oauth_bindings | 数据源 OAuth 绑定（旧链路） | 未读到 | 未读到 | 深读 |
| data_source_api_key_auth_bindings | 数据源 API key 绑定 | 未读到 | 未读到 | 深读 |

## Agent 与技能（15 张）

roster Agent 本体、其配置的草稿/修订/快照三轨、调试会话、沙箱用量，以及技能（skills）体系。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/agent-and-skills.md](schema/agent-and-skills.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 精读 |
| --- | --- | --- | --- | --- |
| agents | Agent 本体 | 未读到（列未读） | scope 区分 roster 与 workflow-only | 全景 |
| agent_workspaces | Agent 工作区 | 未读到 | 未读到 | 全景 |
| agent_workspace_bindings | Agent 与工作区绑定 | 未读到 | 未读到 | 全景 |
| agent_skill_bindings | Agent 与技能绑定 | 未读到 | 未读到 | 全景 |
| agent_skill_binding_snapshots | 绑定快照 | 未读到 | 绑定也做快照 | 全景 |
| agent_config_drafts | Agent 配置草稿 | 未读到 | 配置三轨：draft/revision/snapshot | 全景 |
| agent_config_revisions | Agent 配置修订 | 未读到 | 修订行带操作枚举 | 全景 |
| agent_config_snapshots | Agent 配置快照 | 未读到 | 未读到 | 全景 |
| agent_debug_conversations | Agent 调试会话 | 未读到 | 未读到 | 全景 |
| agent_home_snapshots | Agent 首页快照 | 未读到 | 未读到 | 全景 |
| agent_sandbox_executions | 沙箱执行记录 | 未读到 | 未读到 | 全景 |
| agent_sandbox_usage_events | 沙箱用量事件 | 未读到 | 未读到 | 全景 |
| skills | 技能定义 | 未读到 | 未读到 | 全景 |
| skill_versions | 技能版本 | 未读到 | 未读到 | 全景 |
| skill_draft_files | 技能草稿文件 | 未读到 | 未读到 | 全景 |

## 人工输入（HITL）（21 张）

人工介入通道：表单投递/接收、IM 集成同步、联系人身份；hitlv2 是第二代实现。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/human-input.md](schema/human-input.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 精读 |
| --- | --- | --- | --- | --- |
| human_input_forms | 人工输入表单 | 未读到 | 未读到 | 全景 |
| human_input_form_deliveries | 表单投递 | 未读到 | 未读到 | 全景 |
| human_input_form_recipients | 表单接收人 | 未读到 | 未读到 | 全景 |
| human_input_form_upload_files | 表单上传文件 | 未读到 | 未读到 | 全景 |
| human_input_form_upload_tokens | 上传令牌 | 未读到 | 短时令牌落库 | 全景 |
| human_input_contact_identities | 联系人身份 | 未读到 | 未读到 | 全景 |
| human_input_external_contact_profiles | 外部联系人档案 | 未读到 | 未读到 | 全景 |
| human_input_email_providers | 邮件发送通道 | 未读到 | 未读到 | 全景 |
| human_input_im_channels | IM 通道 | 未读到 | 未读到 | 全景 |
| human_input_im_bindings | IM 绑定 | 未读到 | 未读到 | 全景 |
| human_input_im_identities | IM 身份 | 未读到 | 未读到 | 全景 |
| human_input_im_sync_runs | IM 同步运行 | 未读到 | 未读到 | 全景 |
| human_input_im_sync_results | IM 同步结果 | 未读到 | 未读到 | 全景 |
| human_input_im_reconciliation_changes | IM 对账变更 | 未读到 | 对账变更留痕 | 全景 |
| human_input_im_workspace_binding_overrides | 工作区绑定覆盖 | 未读到 | 覆盖层单独建表 | 全景 |
| human_input_platform_contact_workspace_entries | 平台联系人工作区条目 | 未读到 | 未读到 | 全景 |
| hitlv2_forms | HITL v2 表单 | 未读到 | 新旧两代并存（v1 在 pause_reasons 遗留） | 全景 |
| hitlv2_recipients | v2 接收人 | 未读到 | 未读到 | 全景 |
| hitlv2_deliveries | v2 投递 | 未读到 | 未读到 | 全景 |
| hitlv2_delivery_attempts | v2 投递尝试 | 未读到 | 尝试逐次记录 | 全景 |
| hitlv2_audit_events | v2 审计事件 | 未读到 | 未读到 | 全景 |

## 外部 Agent 与追踪（21 张）

外部 agent 的注册/验证/调用/租约/墓碑，trace 的投递与回执，以及应用级 trace 配置与批次。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/external-agent-and-tracing.md](schema/external-agent-and-tracing.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 精读 |
| --- | --- | --- | --- | --- |
| external_agent_heads | 外部 agent 头指针 | 未读到 | 未读到 | 全景 |
| external_agent_invocations | 外部 agent 调用 | 未读到 | 未读到 | 全景 |
| external_agent_operations | 外部 agent 操作 | 未读到 | 未读到 | 全景 |
| external_agent_commands | 外部 agent 命令 | 未读到 | 未读到 | 全景 |
| external_agent_context_slots | 上下文槽位 | 未读到 | 未读到 | 全景 |
| external_agent_file_leases | 文件租约 | 未读到 | 租约模式 | 全景 |
| external_agent_data_tombstones | 数据墓碑 | 未读到 | 删除事件墓碑化 | 全景 |
| external_agent_connection_revisions | 连接修订 | 未读到 | 未读到 | 全景 |
| external_agent_verifications | 外部 agent 验证 | 未读到 | 未读到 | 全景 |
| external_agent_tracing_configs | 追踪配置 | 未读到 | 未读到 | 全景 |
| external_agent_trace_records | trace 记录 | 未读到 | 未读到 | 全景 |
| external_agent_trace_steps | trace 步骤 | 未读到 | 未读到 | 全景 |
| external_agent_trace_targets | trace 目标 | 未读到 | 未读到 | 全景 |
| external_agent_trace_deliveries | trace 投递 | 未读到 | 投递/回执分离 | 全景 |
| external_agent_trace_receipts | trace 回执 | 未读到 | 同上 | 全景 |
| external_agent_trace_usage_summaries | trace 用量汇总 | 未读到 | 汇总单独成表 | 全景 |
| external_workflow_budgets | 外部工作流预算 | 未读到 | 未读到 | 全景 |
| application_trace_runs | 应用 trace 运行 | 未读到 | 未读到 | 全景 |
| application_trace_invocations | trace 调用 | 未读到 | 未读到 | 全景 |
| application_trace_batches | trace 批次 | 未读到 | 批次化写入 | 全景 |
| trace_app_config | 应用 trace 开关配置 | 未读到 | 未读到 | 全景 |

## 评测（3 张）

评测配置、评测运行与运行项，三层一对多。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/evaluation.md](schema/evaluation.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 精读 |
| --- | --- | --- | --- | --- |
| evaluation_configurations | 评测配置 | 未读到 | 未读到 | 全景 |
| evaluation_runs | 评测运行 | 未读到 | 状态枚举在类定义可见 | 全景 |
| evaluation_run_items | 评测运行项 | 未读到 | 运行项状态枚举可见 | 全景 |

## RAG 管道与模板（5 张）

RAG 管道（pipeline）本体与内置/自定义模板、推荐插件、自定义片段。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/rag-pipeline-templates.md](schema/rag-pipeline-templates.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 精读 |
| --- | --- | --- | --- | --- |
| pipelines | RAG 管道本体 | workflow_id 可空指针 | 管道复用工作流存储 | 全景 |
| pipeline_built_in_templates | 内置管道模板 | 无租户列（平台级）；uuidv7 主键 | 平台表与租户表同构分置 | 全景 |
| pipeline_customized_templates | 租户自定义模板 | tenant_id 索引；yaml_content LongText | 模板即 YAML 文本 | 全景 |
| pipeline_recommended_plugins | 推荐插件位 | 平台级，position 排序 | 常规 | 全景 |
| customized_snippets | 自定义片段 | 未读到 | 未读到 | 全景 |

## 构建器（Dify Builder）（11 张）

AI 构建会话（用 AI 搭工作流）的会话/快照/提交/检查点体系。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/dify-builder.md](schema/dify-builder.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 精读 |
| --- | --- | --- | --- | --- |
| dify_builder_sessions | 构建会话 | 未读到 | 未读到 | 全景 |
| dify_builder_conversation_items | 会话条目 | 未读到 | 未读到 | 全景 |
| dify_builder_snapshots | 会话快照 | 未读到 | 未读到 | 全景 |
| dify_builder_session_commits | 会话提交 | 未读到 | 未读到 | 全景 |
| dify_builder_checkpoints | 检查点 | 未读到 | 检查点模式 | 全景 |
| dify_builder_runs | 构建运行 | 未读到 | 未读到 | 全景 |
| dify_builder_fix_intents | 修复意图 | 未读到 | 未读到 | 全景 |
| dify_builder_test_inputs | 测试输入 | 未读到 | 未读到 | 全景 |
| dify_builder_material | 构建素材 | 未读到 | 未读到 | 全景 |
| dify_builder_cognition_policies | 认知策略 | 未读到 | 未读到 | 全景 |
| dify_builder_workflow_writers | 工作流写入者 | 未读到 | 未读到 | 全景 |

## 文件与平台任务（7 张）

上传文件元数据、文件传输与安全扫描，以及 Celery 任务结果表。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/files-and-platform-tasks.md](schema/files-and-platform-tasks.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 精读 |
| --- | --- | --- | --- | --- |
| upload_files | 对象存储文件元数据 | (tenant_id, created_by_role, created_by) 索引 | used/used_by 维护不一致被注释明示 | 卡片 |
| file_transfers | 文件传输任务 | 未读到 | 未读到 | 全景 |
| file_scan_providers | 文件安全扫描供应商 | 未读到 | 未读到 | 全景 |
| file_scan_policies | 扫描策略 | 未读到 | 策略带 fallback 动作枚举 | 全景 |
| file_scan_records | 扫描记录 | 未读到 | 状态枚举可见 | 全景 |
| celery_taskmeta | Celery 任务结果 | task_id 唯一；result/args/kwargs BLOB | 框架表落主库的代价示例 | 全景 |
| celery_tasksetmeta | Celery 任务组结果 | taskset_id 唯一 | 同上 | 全景 |

## 来源

- [1] [oss] langgenius/dify @ commit `c352bd2`，快照经 GitHub tarball 获取，许可证见快照 `LICENSE`（修改版 Apache 2.0）。文中 `路径:行号` 相对快照根目录。
