# Dify 子域深读：知识库与检索（RAG 主链路）

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/knowledge-rag.md](schema/knowledge-rag.md)。

子域范围：RAG 主链路 21 张表（`datasets`、`documents`、`document_segments`、`child_chunks`、`embeddings`、处理规则、关键词表、collection 绑定、元数据、权限、外部知识 API 等）；KnowledgeFS 与知识 Agent 共 25 张只在全景带过。证据基于快照 commit `c352bd2` [1]，`路径:行号` 相对快照根目录。

## 1. 子域要解决的业务问题

向量不在主库（Qdrant/Milvus/Weaviate 等），主库要独自回答：

1. 分段与向量节点怎么对应、内容改了怎么知道要重嵌入；
2. 同一段文本在不同文档重复出现，embedding 能不能只算一次；
3. 检索过滤条件（元数据）走数据库还是走向量库；
4. 文档索引是一条多阶段长流水线，状态怎么落库、失败怎么恢复；
5. 知识库的可见范围（only_me/all_team/部分成员）怎么授权。

## 2. 实体与关系

```mermaid
erDiagram
    datasets ||--o{ documents : "文档"
    documents ||--o{ document_segments : "分段"
    document_segments ||--o{ child_chunks : "子分段"
    datasets ||--|| dataset_process_rules : "处理规则"
    datasets ||--o| dataset_keyword_tables : "关键词表"
    datasets }o--o| dataset_collection_bindings : "向量 collection"
    datasets ||--o{ dataset_metadatas : "元数据定义"
    dataset_metadatas ||--o{ dataset_metadata_bindings : "元数据值"
    datasets ||--o{ dataset_permissions : "授权"
    datasets }o--o| external_knowledge_bindings : "外部知识"
    embeddings }o--|| datasets : "内容哈希缓存"
```

分工：主库存「结构与状态」，向量库存「语义」；两边靠 `index_node_id`（向量节点 id）与 `index_node_hash`（内容哈希）对接。

## 3. 每张表的非显然列、约束与索引

### datasets（`api/models/dataset.py:150-219`）

- `indexing_technique`：high_quality（向量）或 economy（关键词），可空——外部知识库两者皆无。
- `index_struct`（LongText）：向量 collection 的 JSON 描述；`collection_binding_id` 指向 `dataset_collection_bindings`。生成 collection 名的规则是 `Vector_index_{dataset_id}_Node`（`api/models/dataset.py:297-299`）——一个知识库一个 collection，物理隔离。
- `embedding_model/embedding_model_provider`：嵌入模型绑定在库上；换模型=全量重嵌入，这是 RAG 产品最重的隐含契约。
- `retrieval_model`（AdjustedJSON/JSONB）：检索参数（search_method、top_k、reranking…），读侧对旧行补默认值而不回写（`api/models/dataset.py:233-255`）；列上有 GIN 索引（`api/models/dataset.py:156`）。
- `permission`（默认 only_me）+ `dataset_permissions` 显式授权行（`api/models/dataset.py:820-842`）；`runtime_mode`（general/pipeline）、`pipeline_id` 通往管道化索引。

### documents（`api/models/dataset.py:374-489`）

- 状态机列组：总状态 `indexing_status`（waiting→parsing→cleaning→splitting→indexing→completed/error）+ 每阶段完成时间戳（processing_started_at、parsing_completed_at、cleaning_completed_at、splitting_completed_at、completed_at、stopped_at），列按阶段分组注释（`api/models/dataset.py:384-437`）。展示层 `display_status` 在归档/禁用/暂停之间做优先级合成（`api/models/dataset.py:463-477`）。
- 三组可逆开关：`is_paused/paused_by/paused_at`（暂停索引队列）、`enabled/disabled_at/disabled_by`（可用性）、`archived/archived_reason/archived_by/archived_at`（归档）——每组「布尔 + 操作人 + 时间」三列，操作留痕。
- `batch`（String 255）：同一批导入的文档共享 batch，批量进度按 batch 聚合。
- `data_source_info`（LongText JSON）：上传文件/Notion/爬虫三种来源各自的原始信息；`created_api_request_id` 记录 API 触发的导入，可回溯到 `api_requests`。
- `doc_metadata`（AdjustedJSON/JSONB，GIN 索引）：检索过滤的主力；内置元数据（文档名/上传者/时间/来源）统一转成 UTC epoch 秒写入，保证数值比较语义跨库一致（`api/models/dataset.py:349-371`）。
- `doc_form`（text_model 默认）：段落向量还是父子分段（hierarchical）。

### document_segments（`api/models/dataset.py:551-595`）

- `index_node_id/index_node_hash`：向量节点指针 + 内容哈希。重嵌入决策：hash 不变就跳过——这是「内容未变不重算」的通用模式在本域的落点。
- `keywords`（JSON）：economy 模式的关键词随段存主库；high_quality 模式另走 `dataset_keyword_tables`（一库一行整表文本，`api/models/dataset.py:693-709`）。
- `hit_count`（默认 0）：命中计数内联。
- `answer` 可空 LongText：问答型分段（Q&A 模式）存答案。
- 索引六条：dataset/document 单列；**(dataset_id, tenant_id) 与 (document_id, tenant_id) 双复合**——列表与计数查询都先按租户裁剪；(index_node_id, dataset_id) 服务检索命中回查；tenant_id 单列兜底（`api/models/dataset.py:553-561`）。

### child_chunks（`api/models/dataset.py:598-642`）

- 父子分段：子块内容再入向量库，父段（document_segments）用于上下文拼接。
- 索引把五列排成一个复合：`(tenant_id, dataset_id, document_id, segment_id, index_node_id)`——从任一层级向下钻取都走同一条索引前缀；另有 (index_node_id, dataset_id) 与 segment_id 单列。

### embeddings（`api/models/dataset.py:712-741`）

- 唯一约束 `(model_name, hash, provider_name)`：hash 是分段内容的 SHA；同模型同内容只存一份向量，跨文档、跨知识库复用。
- `embedding` BLOB 用 pickle 序列化（`# noqa: S301` 自我标注）；`set_embedding/get_embedding` 封装。
- `created_at` 索引：为清理任务准备。
- 判断：这是「内容寻址缓存表」的经典形态；把 pickle 换成协议固定格式（如二进制 float 数组）会更安全，Dify 选择 pickle 是省事但留了安全注脚。

### dataset_process_rules（`api/models/dataset.py:302-342`）

- 每文档绑定一条处理规则快照（dataset_process_rule_id 在 documents 上）；`mode`（automatic/custom/hierarchical）+ `rules` JSON 文本。规则随文档冻结，改规则不影响已索引文档——复现性的又一次体现。

### dataset_metadatas / dataset_metadata_bindings（`api/models/dataset.py:964-1013`）

- 元数据 schema（字段名+类型）与元数据值（绑定到文档）分离：定义表一行一个字段，绑定表一行一个「文档×字段」值；值本身进 `documents.doc_metadata` JSON，绑定表用于字段级管理（启用/禁用某字段）。
- 判断：这是 EAV 的轻量变体——值不落 EAV 行而落 JSON 列，靠 GIN 弥补查询；字段管理仍用关系行。

### 外部知识（`api/models/dataset.py:845-921`）

- `external_knowledge_apis`：外部 RAG 服务的连接配置（settings JSON 文本含 endpoint/api key）。
- `external_knowledge_bindings`：dataset ↔ 外部知识 id ↔ 外部 API 三方绑定，四条索引覆盖各方向查询；`external_knowledge_id` 是外部系统的标识（String 512），不是本库外键。

### datasets 的其余列（`api/models/dataset.py:202-219`）

- `built_in_field_enabled`：启用内置元数据（文档名/上传者/上传时间/最后更新/来源五项），启用后由 `build_doc_metadata` 拼进元数据列表（`api/models/dataset.py:274-294`）。
- `enable_api`（默认 true）、`is_multimodal`、`chunk_structure`（String 255）、`icon_info`（AdjustedJSON）、`summary_index_setting`（AdjustedJSON）、`keyword_number`（默认 10）：产品开关与配置全部内联。
- `runtime_mode`（general/pipeline，server_default 'general'）+ `pipeline_id`：知识库可以从「经典索引」切到「RAG 管道」执行，两种运行时共库。

### documents 的其余列

- `doc_language`（String 255）与 `need_summary` 布尔：多语言标记与摘要开关（`api/models/dataset.py:458-459`）。
- `word_count` 可空 + 代码注释 TODO「make this not nullable」（`api/models/dataset.py:406-408`）：老数据没有值，迁移没做完——schema 审查时 TODO 注释是信号。

### 配套小表

- `dataset_queries`（`api/models/dataset.py:667-690`）：content（LongText）、source（枚举）、source_app_id、created_by_role/created_by、created_at——一条检索一条日志，按 dataset_id 索引。
- `dataset_auto_disable_logs`（`api/models/dataset.py:924-942`）：document_id + notified 布尔（是否已通知租户）——自动停用不是静默的，通知状态落库可对账。
- `tidb_auth_bindings`（`api/models/dataset.py:769-797`）：TiDB 向量集群授权分发表，含 cluster_id/account/password（明文列，未读到加密处理）。
- `whitelists`（`api/models/dataset.py:800-817`）：category 白名单。
- `document_pipeline_execution_logs`（`api/models/dataset.py:1105-1124`）：管道执行日志，input_data JSON。
- `document_segment_summaries`（`api/models/dataset.py:1177-1220`）：`chunk_id`（对应 DocumentSegment.id 或父 chunk id，注释 1196-1197）、summary_content、summary_index_node_id/hash、tokens、`status`（SummaryStatus，默认 GENERATING）、enabled/disabled_at/disabled_by——摘要本身也有完整的「生成-入向量库-启停」生命周期，是分段表的镜像设计。
- `dataset_metadatas`（`api/models/dataset.py:964-990`）：type（DatasetMetadataType 枚举）+ name + created_by/updated_by，tenant/dataset 双索引。
- `dataset_metadata_bindings`（`api/models/dataset.py:993-1013`）：metadata_id + document_id + created_by——「哪个文档绑了哪个字段」的关联行，值本体在 documents.doc_metadata。
- `segment_attachment_bindings`（`api/models/dataset.py:1151-1174`）：attachment_id + 四层路径（tenant/dataset/document/segment）复合索引 + attachment_id 反查索引——多模态分段挂附件。

## 4. 状态机与不变量

- 文档索引状态机由 `IndexingStatus` 枚举推进；模型层可见的展示合成逻辑在 `display_status`（`api/models/dataset.py:463-477`）：暂停 > 排队 > 索引中 > 错误 > （完成后）归档 > 启用/禁用。推进代码在服务/Celery 层（未读）。
- 段落级不变量：`index_node_hash` 一旦写入，内容变更必须伴随重嵌入并更新 hash；enabled=false 的段不参与检索但保留行。
- collection 不变量：一个 dataset 指向一个向量 collection；换嵌入模型产生新 collection_binding，旧 collection 的下线由外部流程处理（未读到代码）。
- 外部知识不变量：dataset.provider='external' 时检索走外部 API，本库不再持有 segments（`api/models/dataset.py:159-160` 的 PROVIDER_LIST）。

## 5. 典型查询与支撑索引

| 查询 | 索引 | 证据 |
| --- | --- | --- |
| 知识库列表 | dataset_tenant_idx / dataset_tenant_maintainer_idx | `api/models/dataset.py:154-155` |
| 文档列表/计数 | document_dataset_id_idx | `api/models/dataset.py:378` |
| 租户裁剪的分段列表 | (dataset_id, tenant_id)、(document_id, tenant_id) | `api/models/dataset.py:557-558` |
| 检索命中回查分段 | (index_node_id, dataset_id) | `api/models/dataset.py:559` |
| 元数据过滤 | documents.doc_metadata GIN | `api/models/dataset.py:381` |
| 检索参数过滤 | datasets.retrieval_model GIN | `api/models/dataset.py:156` |
| embedding 复用检查 | unique(model_name, hash, provider_name) | `api/models/dataset.py:716` |
| 子分段钻取 | child_chunk 五列复合索引 | `api/models/dataset.py:602` |
| 检索日志按库统计 | dataset_query_dataset_id_idx | `api/models/dataset.py:671` |
| 摘要状态扫描 | document_segment_summaries_status_idx | `api/models/dataset.py:1184` |
| 元数据字段管理 | dataset_metadata_binding_metadata_idx / document_idx | `api/models/dataset.py:999-1000` |

## 6. 取舍与坑

1. **主库存指针、向量库存语义**：好处是向量引擎可换、主库查询简单；坑是两边一致性靠应用层——重嵌入失败会留下「hash 已新、向量已旧」或反之的窗口，没有本库内的事务保障。
2. **阶段时间戳列组**适合固定流水线；如果阶段会动态增减（插件化流水线），应改用事件表（Dify 的管道化执行走 `document_pipeline_execution_logs` 正是这个方向）。
3. **embeddings 内容哈希缓存**省真金白银（embedding 调用费），但唯一键含 provider_name/model_name，意味着换模型不复用——这与 dataset 绑定嵌入模型的约束一致。
4. **元数据 JSONB + GIN**让过滤无需建列；坑是 GIN 索引写放大明显，元数据频繁更新的知识库要评估。
5. **tidb_auth_bindings.password 明文列**：判断：与其他凭据的加密处理不一致，属于快照中的风险点；照搬时必须加密。
6. KnowledgeFS 的 20 张表与知识 Agent 的 5 张表是进行中的新架构（授权修订、影子授权、切换台账、生命周期 outbox），本篇未深读，不能据此评价其设计。

## 来源

- [1] [oss] langgenius/dify @ commit `c352bd2`，快照经 GitHub tarball 获取，许可证见快照 `LICENSE`（修改版 Apache 2.0）。

## 未核实

- 索引流水线的推进代码（Celery 任务、服务层）与失败重试策略；本篇状态机只覆盖模型层列与展示合成。
- 向量库侧的 collection 创建/删除、upsert、检索代码（`api/core/rag/` 未读）。
- 换嵌入模型时新旧 collection 的切换与清理流程。
- `dataset_retriever_resources` 的列级设计（未读）。
- `tidb_auth_bindings` 的 password 是否在其他层加密（模型层为明文列）。
