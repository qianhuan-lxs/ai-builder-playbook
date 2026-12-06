# dify 表结构：知识库与检索

> 表由 SQLAlchemy 2.0 声明式模型定义（api/models/*.py 的 mapped_column），本文件逐列照录模型声明，由 `scripts/extract/ai-platform-dify.mjs` 从源码提取，不做概括；生产库的实际结构由 Alembic 迁移链演进，与模型的列级差异由提取脚本的交叉校验报告。 [1]

> 基线：langgenius/dify @ c352bd2（修改版 Apache 2.0；GitHub tarball 只读快照）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

本子域 46 张表。读法与取舍见 [knowledge-rag](../knowledge-rag.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列名与字段名**：列名默认等于模型类里的 Python 属性名；个别列显式改名（私有属性映射公开列，如 `_features` → `features`），「Python 字段」列照录属性名。
- **类型**：照录 `mapped_column(...)` 的类型实参写法。自定义类型是 api/models/types.py 里的 TypeDecorator，方言映射照录自它的 `load_dialect_impl`：`StringUUID` 在 PostgreSQL 建为 `UUID`、其余库 `CHAR(36)`；`LongText` 建为 `TEXT`（MySQL `LONGTEXT`）；`EnumText(枚举, length=N)` 建为 `VARCHAR(N)`，不传 length 时取 `max(最长枚举值长度, 20)`；`AdjustedJSON` 在 PostgreSQL 建为 `JSONB`、其余库 `JSON`；`FrozenPydanticModelColumn` 建为 `TEXT`（MySQL `LONGTEXT`）。
- **可空性**：SQLAlchemy 2.0 由注解决定——`Mapped[str | None]` 可空，`Mapped[str]`、`Mapped[Any]` 非空（锁定的 SQLAlchemy 2.0.49 orm/properties.py：`nullable = includes_none(annotation)`），显式 `nullable=` 实参覆盖两者；「非空」按生效结果写。未写类型实参的列按注解推导类型，本项目仅两处 `Mapped[int]` → `Integer`，在类型格标注。
- **约束与默认值**：主键、唯一约束的名称照录 `__table_args__`；未显式命名的按 api/models/engine.py 的命名约定派生（`uq_<表>_<首列>_key`、`<表>_pkey`）。默认值区分两端：Python 端（`insert_default` / 非 None 的 `default` / `default_factory`，构造或 insert 时应用）写「默认 `表达式`（Python 端）」；数据库端（`server_default`，进 DDL）写「数据库端默认 `表达式`」；`default=None` 只做 dataclass 占位，不产生默认。「更新时刷新」是 `onupdate=`，UPDATE 时执行，不进 DDL。
- **索引**：来自 `__table_args__` 的 `sa.Index` / `Index` / `adjusted_json_index(...)`（后者仅在 PostgreSQL 生成 GIN，其他方言该索引为 None）。未显式命名的索引按 api/models/engine.py 的命名约定派生为 `表_列0_列N_idx`（只有纯列参与命名，`sa.desc(...)` 之类的表达式列不参与，SQLAlchemy 2.0.49 sql/naming.py 的 `column_0_N_name` 取 `const.columns` 的名字）；唯一约束由唯一索引支撑，成员列在「索引」格标出；复合、带条件（`postgresql_where`）的在「索引明细」展开。模型里的 relationship() 不建列，在表尾单独列出。

## datasets

来源：`api/models/dataset.py:150-219`（模型类 `Dataset`），27 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`dataset_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空；默认 `cast(str, None)`（Python 端） | `dataset_tenant_idx` `dataset_tenant_maintainer_idx`（复合） | — |
| `name` | `name` | `String(255)` | 非空；默认 `cast(str, None)`（Python 端） | — | — |
| `description` | `description` | `LongText` | — | — | — |
| `provider` | `provider` | `String(255)` | 非空；默认 `cast(str, None)`（Python 端）；数据库端默认 `sa.text("'vendor'")` | — | — |
| `permission` | `permission` | `EnumText(DatasetPermissionEnum, length=255)` | 非空；默认 `DatasetPermissionEnum.ONLY_ME`（Python 端） | — | — |
| `data_source_type` | `data_source_type` | `EnumText(DataSourceType, length=255)` | — | — | — |
| `indexing_technique` | `indexing_technique` | `EnumText(IndexTechniqueType, length=255)` | — | — | — |
| `index_struct` | `index_struct` | `LongText` | — | — | — |
| `created_by` | `created_by` | `StringUUID` | 非空；默认 `cast(str, None)`（Python 端） | — | — |
| `maintainer` | `maintainer` | `StringUUID` | — | `dataset_tenant_maintainer_idx`（复合） | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_by` | `updated_by` | `StringUUID` | — | — | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `embedding_model` | `embedding_model` | `sa.String(255)` | — | — | — |
| `embedding_model_provider` | `embedding_model_provider` | `sa.String(255)` | — | — | — |
| `keyword_number` | `keyword_number` | `sa.Integer` | 数据库端默认 `sa.text("10")` | — | — |
| `collection_binding_id` | `collection_binding_id` | `StringUUID` | — | — | — |
| `retrieval_model` | `retrieval_model` | `AdjustedJSON` | — | `retrieval_model_idx`（GIN，仅 PostgreSQL） | — |
| `summary_index_setting` | `summary_index_setting` | `AdjustedJSON` | — | — | — |
| `built_in_field_enabled` | `built_in_field_enabled` | `sa.Boolean` | 非空；默认 `cast(bool, None)`（Python 端）；数据库端默认 `sa.false()` | — | — |
| `icon_info` | `icon_info` | `AdjustedJSON` | — | — | — |
| `runtime_mode` | `runtime_mode` | `EnumText(DatasetRuntimeMode, length=255)` | 数据库端默认 `sa.text("'general'")` | — | — |
| `pipeline_id` | `pipeline_id` | `StringUUID` | — | — | — |
| `chunk_structure` | `chunk_structure` | `sa.String(255)` | — | — | — |
| `enable_api` | `enable_api` | `sa.Boolean` | 非空；默认 `cast(bool, None)`（Python 端）；数据库端默认 `sa.true()` | — | — |
| `is_multimodal` | `is_multimodal` | `sa.Boolean` | 非空；默认 `False`（Python 端） | — | — |

索引明细：

- `dataset_tenant_maintainer_idx`：列：`tenant_id`、`maintainer`。
- `retrieval_model_idx`：仅 PostgreSQL 生成（其他方言该索引为 None）。

## documents

来源：`api/models/dataset.py:374-459`（模型类 `Document`），41 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`document_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `document_tenant_idx` | — |
| `dataset_id` | `dataset_id` | `StringUUID` | 非空 | `document_dataset_id_idx` | — |
| `position` | `position` | `sa.Integer` | 非空 | — | — |
| `data_source_type` | `data_source_type` | `EnumText(DataSourceType, length=255)` | 非空 | — | — |
| `batch` | `batch` | `String(255)` | 非空 | — | — |
| `name` | `name` | `String(255)` | 非空 | — | — |
| `created_from` | `created_from` | `EnumText(DocumentCreatedFrom, length=255)` | 非空 | — | — |
| `created_by` | `created_by` | `StringUUID` | 非空 | — | — |
| `data_source_info` | `data_source_info` | `LongText` | — | — | — |
| `dataset_process_rule_id` | `dataset_process_rule_id` | `StringUUID` | — | — | — |
| `created_api_request_id` | `created_api_request_id` | `StringUUID` | — | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `processing_started_at` | `processing_started_at` | `DateTime` | — | — | — |
| `file_id` | `file_id` | `LongText` | — | — | — |
| `word_count` | `word_count` | `sa.Integer` | — | — | — |
| `parsing_completed_at` | `parsing_completed_at` | `DateTime` | — | — | — |
| `cleaning_completed_at` | `cleaning_completed_at` | `DateTime` | — | — | — |
| `splitting_completed_at` | `splitting_completed_at` | `DateTime` | — | — | — |
| `tokens` | `tokens` | `sa.Integer` | — | — | — |
| `indexing_latency` | `indexing_latency` | `sa.Float` | — | — | — |
| `completed_at` | `completed_at` | `DateTime` | — | — | — |
| `is_paused` | `is_paused` | `sa.Boolean` | 默认 `False`（Python 端）；数据库端默认 `sa.false()` | `document_is_paused_idx` | — |
| `paused_by` | `paused_by` | `StringUUID` | — | — | — |
| `paused_at` | `paused_at` | `DateTime` | — | — | — |
| `error` | `error` | `LongText` | — | — | — |
| `stopped_at` | `stopped_at` | `DateTime` | — | — | — |
| `indexing_status` | `indexing_status` | `EnumText(IndexingStatus, length=255)` | 非空；默认 `IndexingStatus.WAITING`（Python 端）；数据库端默认 `sa.text("'waiting'")` | — | — |
| `enabled` | `enabled` | `sa.Boolean` | 非空；默认 `True`（Python 端）；数据库端默认 `sa.true()` | — | — |
| `disabled_at` | `disabled_at` | `DateTime` | — | — | — |
| `disabled_by` | `disabled_by` | `StringUUID` | — | — | — |
| `archived` | `archived` | `sa.Boolean` | 非空；默认 `False`（Python 端）；数据库端默认 `sa.false()` | — | — |
| `archived_reason` | `archived_reason` | `String(255)` | — | — | — |
| `archived_by` | `archived_by` | `StringUUID` | — | — | — |
| `archived_at` | `archived_at` | `DateTime` | — | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `doc_type` | `doc_type` | `EnumText(DocumentDocType, length=40)` | — | — | — |
| `doc_metadata` | `doc_metadata` | `AdjustedJSON` | — | `document_metadata_idx`（GIN，仅 PostgreSQL） | — |
| `doc_form` | `doc_form` | `EnumText(IndexStructureType, length=255)` | 非空；默认 `IndexStructureType.PARAGRAPH_INDEX`（Python 端）；数据库端默认 `sa.text("'text_model'")` | — | — |
| `doc_language` | `doc_language` | `String(255)` | — | — | — |
| `need_summary` | `need_summary` | `sa.Boolean` | 非空；默认 `False`（Python 端）；数据库端默认 `sa.false()` | — | — |

索引明细：

- `document_metadata_idx`：仅 PostgreSQL 生成（其他方言该索引为 None）。

## document_segments

来源：`api/models/dataset.py:551-595`（模型类 `DocumentSegment`），25 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`document_segment_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `document_segment_tenant_dataset_idx`（复合） `document_segment_tenant_document_idx`（复合） `document_segment_tenant_idx` | — |
| `dataset_id` | `dataset_id` | `StringUUID` | 非空 | `document_segment_dataset_id_idx` `document_segment_tenant_dataset_idx`（复合） `document_segment_node_dataset_idx`（复合） | — |
| `document_id` | `document_id` | `StringUUID` | 非空 | `document_segment_document_id_idx` `document_segment_tenant_document_idx`（复合） | — |
| `position` | `position` | `sa.Integer` | 非空 | — | — |
| `content` | `content` | `LongText` | 非空 | — | — |
| `word_count` | `word_count` | `sa.Integer` | 非空 | — | — |
| `tokens` | `tokens` | `sa.Integer` | 非空 | — | — |
| `created_by` | `created_by` | `StringUUID` | 非空 | — | — |
| `index_node_id` | `index_node_id` | `String(255)` | — | `document_segment_node_dataset_idx`（复合） | — |
| `index_node_hash` | `index_node_hash` | `String(255)` | — | — | — |
| `enabled` | `enabled` | `sa.Boolean` | 非空；默认 `True`（Python 端） | — | — |
| `answer` | `answer` | `LongText` | — | — | — |
| `keywords` | `keywords` | `sa.JSON` | — | — | — |
| `disabled_at` | `disabled_at` | `DateTime` | — | — | — |
| `disabled_by` | `disabled_by` | `StringUUID` | — | — | — |
| `status` | `status` | `EnumText(SegmentStatus, length=255)` | 非空；默认 `SegmentStatus.WAITING`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_by` | `updated_by` | `StringUUID` | — | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `indexing_at` | `indexing_at` | `DateTime` | — | — | — |
| `completed_at` | `completed_at` | `DateTime` | — | — | — |
| `error` | `error` | `LongText` | — | — | — |
| `stopped_at` | `stopped_at` | `DateTime` | — | — | — |
| `hit_count` | `hit_count` | `sa.Integer` | 非空；默认 `0`（Python 端） | — | — |

索引明细：

- `document_segment_tenant_dataset_idx`：列：`dataset_id`、`tenant_id`。
- `document_segment_tenant_document_idx`：列：`document_id`、`tenant_id`。
- `document_segment_node_dataset_idx`：列：`index_node_id`、`dataset_id`。

## child_chunks

来源：`api/models/dataset.py:598-642`（模型类 `ChildChunk`），18 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`child_chunk_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `child_chunk_dataset_id_idx`（复合） | — |
| `dataset_id` | `dataset_id` | `StringUUID` | 非空 | `child_chunk_dataset_id_idx`（复合） `child_chunks_node_idx`（复合） | — |
| `document_id` | `document_id` | `StringUUID` | 非空 | `child_chunk_dataset_id_idx`（复合） | — |
| `segment_id` | `segment_id` | `StringUUID` | 非空 | `child_chunk_dataset_id_idx`（复合） `child_chunks_segment_idx` | — |
| `position` | `position` | `sa.Integer` | 非空 | — | — |
| `content` | `content` | `LongText` | 非空 | — | — |
| `word_count` | `word_count` | `sa.Integer` | 非空 | — | — |
| `created_by` | `created_by` | `StringUUID` | 非空 | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `sa.func.current_timestamp()` | — | — |
| `updated_by` | `updated_by` | `StringUUID` | — | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；数据库端默认 `sa.func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `indexing_at` | `indexing_at` | `DateTime` | — | — | — |
| `completed_at` | `completed_at` | `DateTime` | — | — | — |
| `index_node_id` | `index_node_id` | `String(255)` | — | `child_chunk_dataset_id_idx`（复合） `child_chunks_node_idx`（复合） | — |
| `index_node_hash` | `index_node_hash` | `String(255)` | — | — | — |
| `type` | `type` | `EnumText(SegmentType, length=255)` | 非空；默认 `SegmentType.AUTOMATIC`（Python 端） | — | — |
| `error` | `error` | `LongText` | — | — | — |

索引明细：

- `child_chunk_dataset_id_idx`：列：`tenant_id`、`dataset_id`、`document_id`、`segment_id`、`index_node_id`。
- `child_chunks_node_idx`：列：`index_node_id`、`dataset_id`。

## dataset_process_rules

来源：`api/models/dataset.py:302-318`（模型类 `DatasetProcessRule`），6 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`dataset_process_rule_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `dataset_id` | `dataset_id` | `StringUUID` | 非空 | `dataset_process_rule_dataset_id_idx` | — |
| `mode` | `mode` | `EnumText(ProcessRuleMode, length=255)` | 非空；数据库端默认 `sa.text("'automatic'")` | — | — |
| `rules` | `rules` | `LongText` | — | — | — |
| `created_by` | `created_by` | `StringUUID` | 非空 | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |

## dataset_keyword_tables

来源：`api/models/dataset.py:693-709`（模型类 `DatasetKeywordTable`），4 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`dataset_keyword_table_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `dataset_id` | `dataset_id` | `StringUUID` | 非空；唯一（`dataset_keyword_tables_dataset_id_key`） | `dataset_keyword_table_dataset_id_idx` | — |
| `keyword_table` | `keyword_table` | `LongText` | 非空 | — | — |
| `data_source_type` | `data_source_type` | `String(255)` | 非空；默认 `"database"`（Python 端） | — | — |

## embeddings

来源：`api/models/dataset.py:712-735`（模型类 `Embedding`），6 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`embedding_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `model_name` | `model_name` | `String(255)` | 非空；数据库端默认 `sa.text("'text-embedding-ada-002'")` | `embedding_hash_idx`（唯一，复合） | — |
| `hash` | `hash` | `String(64)` | 非空 | `embedding_hash_idx`（唯一，复合） | — |
| `embedding` | `embedding` | `BinaryData` | 非空 | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | `created_at_idx` | — |
| `provider_name` | `provider_name` | `String(255)` | 非空；数据库端默认 `sa.text("''")` | `embedding_hash_idx`（唯一，复合） | — |

索引明细：

- `embedding_hash_idx`：唯一约束；列：`model_name`、`hash`、`provider_name`。

## dataset_collection_bindings

来源：`api/models/dataset.py:744-766`（模型类 `DatasetCollectionBinding`），6 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`dataset_collection_bindings_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `provider_name` | `provider_name` | `String(255)` | 非空 | `provider_model_name_idx`（复合） | — |
| `model_name` | `model_name` | `String(255)` | 非空 | `provider_model_name_idx`（复合） | — |
| `type` | `type` | `EnumText(CollectionBindingType, length=40)` | 非空；数据库端默认 `sa.text("'dataset'")` | — | — |
| `collection_name` | `collection_name` | `String(64)` | 非空 | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |

索引明细：

- `provider_model_name_idx`：列：`provider_name`、`model_name`。

## dataset_queries

来源：`api/models/dataset.py:667-690`（模型类 `DatasetQuery`），8 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`dataset_query_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `dataset_id` | `dataset_id` | `StringUUID` | 非空 | `dataset_query_dataset_id_idx` | — |
| `content` | `content` | `LongText` | 非空 | — | — |
| `source` | `source` | `EnumText(DatasetQuerySource, length=255)` | 非空 | — | — |
| `source_app_id` | `source_app_id` | `StringUUID` | — | — | — |
| `created_by_role` | `created_by_role` | `EnumText(CreatorUserRole, length=255)` | 非空 | — | — |
| `created_by` | `created_by` | `StringUUID` | 非空 | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `sa.func.current_timestamp()` | — | — |

## dataset_permissions

来源：`api/models/dataset.py:820-842`（模型类 `DatasetPermission`），6 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`dataset_permission_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `dataset_id` | `dataset_id` | `StringUUID` | 非空 | `idx_dataset_permissions_dataset_id` | — |
| `account_id` | `account_id` | `StringUUID` | 非空 | `idx_dataset_permissions_account_id` | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `idx_dataset_permissions_tenant_id` | — |
| `has_permission` | `has_permission` | `sa.Boolean` | 非空；默认 `True`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |

## dataset_metadatas

来源：`api/models/dataset.py:964-990`（模型类 `DatasetMetadata`），9 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`dataset_metadata_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `dataset_metadata_tenant_idx` | — |
| `dataset_id` | `dataset_id` | `StringUUID` | 非空 | `dataset_metadata_dataset_idx` | — |
| `type` | `type` | `EnumText(DatasetMetadataType, length=255)` | 非空 | — | — |
| `name` | `name` | `String(255)` | 非空 | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `sa.func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；数据库端默认 `sa.func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `created_by` | `created_by` | `StringUUID` | 非空 | — | — |
| `updated_by` | `updated_by` | `StringUUID` | — | — | — |

## dataset_metadata_bindings

来源：`api/models/dataset.py:993-1013`（模型类 `DatasetMetadataBinding`），7 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`dataset_metadata_binding_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `dataset_metadata_binding_tenant_idx` | — |
| `dataset_id` | `dataset_id` | `StringUUID` | 非空 | `dataset_metadata_binding_dataset_idx` | — |
| `metadata_id` | `metadata_id` | `StringUUID` | 非空 | `dataset_metadata_binding_metadata_idx` | — |
| `document_id` | `document_id` | `StringUUID` | 非空 | `dataset_metadata_binding_document_idx` | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `created_by` | `created_by` | `StringUUID` | 非空 | — | — |

## dataset_auto_disable_logs

来源：`api/models/dataset.py:924-942`（模型类 `DatasetAutoDisableLog`），6 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`dataset_auto_disable_log_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `dataset_auto_disable_log_tenant_idx` | — |
| `dataset_id` | `dataset_id` | `StringUUID` | 非空 | `dataset_auto_disable_log_dataset_idx` | — |
| `document_id` | `document_id` | `StringUUID` | 非空 | — | — |
| `notified` | `notified` | `sa.Boolean` | 非空；默认 `False`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `sa.func.current_timestamp()` | `dataset_auto_disable_log_created_atx` | — |

## dataset_retriever_resources

来源：`api/models/model.py:2555-2583`（模型类 `DatasetRetrieverResource`），18 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`dataset_retriever_resource_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `message_id` | `message_id` | `StringUUID` | 非空 | `dataset_retriever_resource_message_id_idx` | — |
| `position` | `position` | `sa.Integer` | 非空 | — | — |
| `dataset_id` | `dataset_id` | `StringUUID` | 非空 | — | — |
| `dataset_name` | `dataset_name` | `LongText` | 非空 | — | — |
| `document_id` | `document_id` | `StringUUID` | — | — | — |
| `document_name` | `document_name` | `LongText` | 非空 | — | — |
| `data_source_type` | `data_source_type` | `LongText` | — | — | — |
| `segment_id` | `segment_id` | `StringUUID` | — | — | — |
| `score` | `score` | `sa.Float` | — | — | — |
| `content` | `content` | `LongText` | 非空 | — | — |
| `hit_count` | `hit_count` | `sa.Integer` | — | — | — |
| `word_count` | `word_count` | `sa.Integer` | — | — | — |
| `segment_position` | `segment_position` | `sa.Integer` | — | — | — |
| `index_node_hash` | `index_node_hash` | `LongText` | — | — | — |
| `retriever_from` | `retriever_from` | `LongText` | 非空 | — | — |
| `created_by` | `created_by` | `StringUUID` | 非空 | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `sa.func.current_timestamp()` | — | — |

## external_knowledge_apis

来源：`api/models/dataset.py:845-871`（模型类 `ExternalKnowledgeApis`），9 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`external_knowledge_apis_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `name` | `name` | `String(255)` | 非空 | `external_knowledge_apis_name_idx` | — |
| `description` | `description` | `String(255)` | 非空 | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `external_knowledge_apis_tenant_idx` | — |
| `settings` | `settings` | `LongText` | — | — | — |
| `created_by` | `created_by` | `StringUUID` | 非空 | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_by` | `updated_by` | `StringUUID` | — | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

## external_knowledge_bindings

来源：`api/models/dataset.py:893-921`（模型类 `ExternalKnowledgeBindings`），9 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`external_knowledge_bindings_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `external_knowledge_bindings_tenant_idx` | — |
| `external_knowledge_api_id` | `external_knowledge_api_id` | `StringUUID` | 非空 | `external_knowledge_bindings_external_knowledge_api_idx` | — |
| `dataset_id` | `dataset_id` | `StringUUID` | 非空 | `external_knowledge_bindings_dataset_idx` | — |
| `external_knowledge_id` | `external_knowledge_id` | `String(512)` | 非空 | `external_knowledge_bindings_external_knowledge_idx` | — |
| `created_by` | `created_by` | `StringUUID` | 非空 | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_by` | `updated_by` | `StringUUID` | — | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

## tidb_auth_bindings

来源：`api/models/dataset.py:769-797`（模型类 `TidbAuthBinding`），10 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`tidb_auth_bindings_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | — | `tidb_auth_bindings_tenant_idx` | — |
| `cluster_id` | `cluster_id` | `String(255)` | 非空 | — | — |
| `cluster_name` | `cluster_name` | `String(255)` | 非空 | — | — |
| `active` | `active` | `sa.Boolean` | 非空；数据库端默认 `sa.false()` | `tidb_auth_bindings_active_idx` | — |
| `status` | `status` | `EnumText(TidbAuthBindingStatus, length=255)` | 非空；数据库端默认 `sa.text("'CREATING'")` | `tidb_auth_bindings_status_idx` | — |
| `account` | `account` | `String(255)` | 非空 | — | — |
| `password` | `password` | `String(255)` | 非空 | — | — |
| `qdrant_endpoint` | `qdrant_endpoint` | `String(512)` | — | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | `tidb_auth_bindings_created_at_idx` | — |

## whitelists

来源：`api/models/dataset.py:800-817`（模型类 `Whitelist`），4 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`whitelists_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | — | `whitelists_tenant_idx` | — |
| `category` | `category` | `String(255)` | 非空 | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |

## document_pipeline_execution_logs

来源：`api/models/dataset.py:1105-1124`（模型类 `DocumentPipelineExecutionLog`），9 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`document_pipeline_execution_log_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `pipeline_id` | `pipeline_id` | `StringUUID` | 非空 | — | — |
| `document_id` | `document_id` | `StringUUID` | 非空 | `document_pipeline_execution_logs_document_id_idx` | — |
| `datasource_type` | `datasource_type` | `sa.String(255)` | 非空 | — | — |
| `datasource_info` | `datasource_info` | `LongText` | 非空 | — | — |
| `datasource_node_id` | `datasource_node_id` | `sa.String(255)` | 非空 | — | — |
| `input_data` | `input_data` | `sa.JSON` | 非空 | — | — |
| `created_by` | `created_by` | `StringUUID` | — | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |

## document_segment_summaries

来源：`api/models/dataset.py:1177-1220`（模型类 `DocumentSegmentSummary`），15 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`document_segment_summaries_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `dataset_id` | `dataset_id` | `StringUUID` | 非空 | `document_segment_summaries_dataset_id_idx` | — |
| `document_id` | `document_id` | `StringUUID` | 非空 | `document_segment_summaries_document_id_idx` | — |
| `chunk_id` | `chunk_id` | `StringUUID` | 非空 | `document_segment_summaries_chunk_id_idx` | — |
| `summary_content` | `summary_content` | `LongText` | — | — | — |
| `summary_index_node_id` | `summary_index_node_id` | `String(255)` | — | — | — |
| `summary_index_node_hash` | `summary_index_node_hash` | `String(255)` | — | — | — |
| `tokens` | `tokens` | `sa.Integer` | — | — | — |
| `status` | `status` | `EnumText(SummaryStatus, length=32)` | 非空；默认 `SummaryStatus.GENERATING`（Python 端） | `document_segment_summaries_status_idx` | — |
| `error` | `error` | `LongText` | — | — | — |
| `enabled` | `enabled` | `sa.Boolean` | 非空；默认 `True`（Python 端） | — | — |
| `disabled_at` | `disabled_at` | `DateTime` | — | — | — |
| `disabled_by` | `disabled_by` | `StringUUID` | — | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

## segment_attachment_bindings

来源：`api/models/dataset.py:1151-1174`（模型类 `SegmentAttachmentBinding`），7 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`segment_attachment_binding_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `segment_attachment_binding_tenant_dataset_document_segment_idx`（复合） | — |
| `dataset_id` | `dataset_id` | `StringUUID` | 非空 | `segment_attachment_binding_tenant_dataset_document_segment_idx`（复合） | — |
| `document_id` | `document_id` | `StringUUID` | 非空 | `segment_attachment_binding_tenant_dataset_document_segment_idx`（复合） | — |
| `segment_id` | `segment_id` | `StringUUID` | 非空 | `segment_attachment_binding_tenant_dataset_document_segment_idx`（复合） | — |
| `attachment_id` | `attachment_id` | `StringUUID` | 非空 | `segment_attachment_binding_attachment_idx` | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |

索引明细：

- `segment_attachment_binding_tenant_dataset_document_segment_idx`：列：`tenant_id`、`dataset_id`、`document_id`、`segment_id`。

## knowledge_fs_control_spaces

来源：`api/models/knowledge_fs.py:247-335`（模型类 `KnowledgeFSControlSpace`），19 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。 多列检查约束：`state != 'active' OR knowledge_space_id IS NOT NULL`（`kfs_control_space_active_registration_ck`）；`deletion_irreversible_at IS NULL OR state IN ('deleting', 'deleted', 'error')`（`kfs_control_space_irreversible_state_ck`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`kfs_control_space_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | `kfs_control_space_tenant_id_uq`（唯一，复合） | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | `kfs_control_space_state_updated_idx`（复合） `kfs_control_space_tenant_state_updated_idx`（复合） | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空；外键 → `tenants.id`（kfs_control_space_workspace_fk），ondelete RESTRICT | `kfs_control_space_tenant_id_uq`（唯一，复合） `kfs_control_space_tenant_space_uq`（唯一，复合，带条件） `kfs_control_space_tenant_state_updated_idx`（复合） `kfs_control_space_tenant_owner_state_idx`（复合） | — |
| `owner_account_id` | `owner_account_id` | `StringUUID` | 非空 | `kfs_control_space_tenant_owner_state_idx`（复合） | — |
| `provisioning_key` | `provisioning_key` | `String(255)` | 非空；唯一（`kfs_control_space_provisioning_key_uq`） | — | — |
| `knowledge_space_id` | `knowledge_space_id` | `StringUUID` | — | `kfs_control_space_tenant_space_uq`（唯一，复合，带条件） | — |
| `knowledge_space_revision` | `knowledge_space_revision` | `sa.BigInteger` | 非空；默认 `0`（Python 端）；数据库端默认 `sa.text("0")`；检查 `knowledge_space_revision >= 0`（`kfs_control_space_remote_revision_ck`） | — | — |
| `visibility` | `visibility` | `EnumText(KnowledgeFSControlSpaceVisibility, length=32)` | 非空；默认 `KnowledgeFSControlSpaceVisibility.ONLY_ME`（Python 端）；数据库端默认 `sa.text("'only_me'")` | — | — |
| `icon_background` | `icon_background` | `String(7)` | 非空；默认 `"#F0F9FF"`（Python 端）；数据库端默认 `sa.text("'#F0F9FF'")` | — | — |
| `lifecycle_operation_id` | `lifecycle_operation_id` | `StringUUID` | — | — | — |
| `state` | `state` | `EnumText(KnowledgeFSControlSpaceState, length=32)` | 非空；默认 `KnowledgeFSControlSpaceState.PROVISIONING`（Python 端）；数据库端默认 `sa.text("'provisioning'")` | `kfs_control_space_state_updated_idx`（复合） `kfs_control_space_tenant_state_updated_idx`（复合） `kfs_control_space_tenant_owner_state_idx`（复合） | — |
| `resource_version` | `resource_version` | `sa.BigInteger` | 非空；默认 `0`（Python 端）；数据库端默认 `sa.text("0")`；检查 `resource_version >= 0`（`kfs_control_space_resource_version_ck`） | — | — |
| `attempt_count` | `attempt_count` | `sa.Integer` | 非空；默认 `0`（Python 端）；数据库端默认 `sa.text("0")`；检查 `attempt_count >= 0`（`kfs_control_space_attempt_count_ck`） | — | — |
| `last_attempt_at` | `last_attempt_at` | `DateTime` | — | — | — |
| `last_error_code` | `last_error_code` | `String(255)` | — | — | — |
| `last_error_message` | `last_error_message` | `LongText` | — | — | — |
| `last_synced_at` | `last_synced_at` | `DateTime` | — | — | — |
| `deletion_irreversible_at` | `deletion_irreversible_at` | `DateTime` | — | — | — |

索引明细：

- `kfs_control_space_tenant_id_uq`：唯一约束；列：`tenant_id`、`id`。
- `kfs_control_space_tenant_space_uq`：唯一；列：`tenant_id`、`knowledge_space_id`；条件：`knowledge_space_id IS NOT NULL`。
- `kfs_control_space_state_updated_idx`：列：`state`、`updated_at`。
- `kfs_control_space_tenant_state_updated_idx`：列：`tenant_id`、`state`、`updated_at`。
- `kfs_control_space_tenant_owner_state_idx`：列：`tenant_id`、`owner_account_id`、`state`。

## knowledge_fs_control_space_permissions

来源：`api/models/knowledge_fs.py:371-411`（模型类 `KnowledgeFSControlSpacePermission`），12 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。 复合外键 kfs_control_space_permission_space_fk：(tenant_id, control_space_id) → (knowledge_fs_control_spaces.tenant_id, knowledge_fs_control_spaces.id)，ondelete RESTRICT。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`kfs_control_space_permission_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空；复合外键 → `knowledge_fs_control_spaces.tenant_id`（`kfs_control_space_permission_space_fk`），ondelete RESTRICT | `kfs_control_space_permission_identity_uq`（唯一，复合） `kfs_control_space_permission_account_idx`（复合） | — |
| `control_space_id` | `control_space_id` | `StringUUID` | 非空；复合外键 → `knowledge_fs_control_spaces.id`（`kfs_control_space_permission_space_fk`），ondelete RESTRICT | `kfs_control_space_permission_identity_uq`（唯一，复合） | — |
| `account_id` | `account_id` | `StringUUID` | 非空 | `kfs_control_space_permission_identity_uq`（唯一，复合） `kfs_control_space_permission_account_idx`（复合） | — |
| `role` | `role` | `EnumText(KnowledgeFSControlSpacePermissionRole, length=32)` | 非空 | — | — |
| `status` | `status` | `EnumText(KnowledgeFSControlSpacePermissionStatus, length=32)` | 非空；默认 `KnowledgeFSControlSpacePermissionStatus.ACTIVE`（Python 端）；数据库端默认 `sa.text("'active'")` | `kfs_control_space_permission_account_idx`（复合） | — |
| `revision` | `revision` | `sa.BigInteger` | 非空；默认 `0`（Python 端）；数据库端默认 `sa.text("0")`；检查 `revision >= 0`（`kfs_control_space_permission_revision_ck`） | — | — |
| `granted_by_account_id` | `granted_by_account_id` | `StringUUID` | — | — | — |
| `revoked_at` | `revoked_at` | `DateTime` | — | — | — |
| `revoked_by_account_id` | `revoked_by_account_id` | `StringUUID` | — | — | — |

索引明细：

- `kfs_control_space_permission_identity_uq`：唯一约束；列：`tenant_id`、`control_space_id`、`account_id`。
- `kfs_control_space_permission_account_idx`：列：`tenant_id`、`account_id`、`status`。

## knowledge_fs_api_credentials

来源：`api/models/knowledge_fs.py:453-490`（模型类 `KnowledgeFSApiCredential`），18 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。 复合外键 kfs_api_credential_space_fk：(tenant_id, control_space_id) → (knowledge_fs_control_spaces.tenant_id, knowledge_fs_control_spaces.id)，ondelete RESTRICT。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`kfs_api_credential_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空；复合外键 → `knowledge_fs_control_spaces.tenant_id`（`kfs_api_credential_space_fk`），ondelete RESTRICT | `kfs_api_credential_tenant_space_status_idx`（复合） `kfs_api_credential_tenant_prefix_idx`（复合） | — |
| `control_space_id` | `control_space_id` | `StringUUID` | 非空；复合外键 → `knowledge_fs_control_spaces.id`（`kfs_api_credential_space_fk`），ondelete RESTRICT | `kfs_api_credential_tenant_space_status_idx`（复合） | — |
| `credential_hash` | `credential_hash` | `String(255)` | 非空；唯一（`kfs_api_credential_hash_uq`） | — | — |
| `credential_prefix` | `credential_prefix` | `String(32)` | 非空 | `kfs_api_credential_tenant_prefix_idx`（复合） | — |
| `credential_last4` | `credential_last4` | `String(4)` | 非空 | — | — |
| `principal` | `principal` | `String(255)` | 非空 | — | — |
| `allowed_actions` | `allowed_actions` | `sa.JSON` | 非空 | — | — |
| `status` | `status` | `EnumText(KnowledgeFSApiCredentialStatus, length=32)` | 非空；默认 `KnowledgeFSApiCredentialStatus.ACTIVE`（Python 端）；数据库端默认 `sa.text("'active'")` | `kfs_api_credential_tenant_space_status_idx`（复合） | — |
| `revision` | `revision` | `sa.BigInteger` | 非空；默认 `0`（Python 端）；数据库端默认 `sa.text("0")`；检查 `revision >= 0`（`kfs_api_credential_revision_ck`） | — | — |
| `expires_at` | `expires_at` | `DateTime` | — | — | — |
| `last_used_at` | `last_used_at` | `DateTime` | — | — | — |
| `created_by_account_id` | `created_by_account_id` | `StringUUID` | — | — | — |
| `revoked_at` | `revoked_at` | `DateTime` | — | — | — |
| `revoked_by_account_id` | `revoked_by_account_id` | `StringUUID` | — | — | — |
| `revoke_reason` | `revoke_reason` | `String(255)` | — | — | — |

索引明细：

- `kfs_api_credential_tenant_space_status_idx`：列：`tenant_id`、`control_space_id`、`status`。
- `kfs_api_credential_tenant_prefix_idx`：列：`tenant_id`、`credential_prefix`。

## knowledge_fs_authorization_revisions

来源：`api/models/knowledge_fs.py:534-579`（模型类 `KnowledgeFSAuthorizationRevision`），10 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。 复合外键 kfs_authorization_revision_space_fk：(tenant_id, control_space_id) → (knowledge_fs_control_spaces.tenant_id, knowledge_fs_control_spaces.id)，ondelete RESTRICT。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`kfs_authorization_revision_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空；复合外键 → `knowledge_fs_control_spaces.tenant_id`（`kfs_authorization_revision_space_fk`），ondelete RESTRICT | `kfs_authorization_revision_space_uq`（唯一，复合） | — |
| `control_space_id` | `control_space_id` | `StringUUID` | 非空；复合外键 → `knowledge_fs_control_spaces.id`（`kfs_authorization_revision_space_fk`），ondelete RESTRICT | `kfs_authorization_revision_space_uq`（唯一，复合） | — |
| `membership_epoch` | `membership_epoch` | `sa.BigInteger` | 非空；默认 `0`（Python 端）；数据库端默认 `sa.text("0")`；检查 `membership_epoch >= 0`（`kfs_authorization_membership_epoch_ck`） | — | — |
| `space_acl_epoch` | `space_acl_epoch` | `sa.BigInteger` | 非空；默认 `0`（Python 端）；数据库端默认 `sa.text("0")`；检查 `space_acl_epoch >= 0`（`kfs_authorization_space_acl_epoch_ck`） | — | — |
| `external_access_epoch` | `external_access_epoch` | `sa.BigInteger` | 非空；默认 `0`（Python 端）；数据库端默认 `sa.text("0")`；检查 `external_access_epoch >= 0`（`kfs_authorization_external_access_epoch_ck`） | — | — |
| `content_policy_revision` | `content_policy_revision` | `sa.BigInteger` | 非空；默认 `0`（Python 端）；数据库端默认 `sa.text("0")`；检查 `content_policy_revision >= 0`（`kfs_authorization_content_policy_revision_ck`） | — | — |
| `revoke_sequence` | `revoke_sequence` | `sa.BigInteger` | 非空；默认 `0`（Python 端）；数据库端默认 `sa.text("0")`；检查 `revoke_sequence >= 0`（`kfs_authorization_revoke_sequence_ck`） | — | — |

索引明细：

- `kfs_authorization_revision_space_uq`：唯一约束；列：`tenant_id`、`control_space_id`。

## knowledge_fs_capability_issuance_audits

来源：`api/models/knowledge_fs.py:582-608`（模型类 `KnowledgeFSCapabilityIssuanceAudit`），8 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。 复合外键 kfs_capability_issuance_audit_space_fk：(tenant_id, control_space_id) → (knowledge_fs_control_spaces.tenant_id, knowledge_fs_control_spaces.id)，ondelete RESTRICT。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`kfs_capability_issuance_audit_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | `kfs_capability_issuance_audit_space_created_idx`（复合） | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空；复合外键 → `knowledge_fs_control_spaces.tenant_id`（`kfs_capability_issuance_audit_space_fk`），ondelete RESTRICT | `kfs_capability_issuance_audit_space_created_idx`（复合） `kfs_capability_issuance_audit_trace_idx`（复合） | — |
| `control_space_id` | `control_space_id` | `StringUUID` | 复合外键 → `knowledge_fs_control_spaces.id`（`kfs_capability_issuance_audit_space_fk`），ondelete RESTRICT | `kfs_capability_issuance_audit_space_created_idx`（复合） | — |
| `trace_id` | `trace_id` | `String(128)` | 非空 | `kfs_capability_issuance_audit_trace_idx`（复合） | — |
| `jti_hash` | `jti_hash` | `String(80)` | 非空；唯一（`kfs_capability_issuance_audit_jti_hash_uq`） | — | — |
| `claims_summary` | `claims_summary` | `sa.JSON` | 非空 | — | — |

索引明细：

- `kfs_capability_issuance_audit_space_created_idx`：列：`tenant_id`、`control_space_id`、`created_at`。
- `kfs_capability_issuance_audit_trace_idx`：列：`tenant_id`、`trace_id`。

## knowledge_fs_capability_issuance_reservations

来源：`api/models/knowledge_fs.py:611-682`（模型类 `KnowledgeFSCapabilityIssuanceReservation`），17 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。 复合外键 kfs_capability_issuance_reservation_space_fk：(tenant_id, control_space_id) → (knowledge_fs_control_spaces.tenant_id, knowledge_fs_control_spaces.id)，ondelete RESTRICT。 多列检查约束：`"(status = 'reserved' AND issued_at IS NULL AND token_expires_at IS NULL " "AND failed_at IS NULL AND failure_code IS NULL AND cleanup_after IS NULL) OR " "(status = 'issued' AND issued_at IS NOT NULL AND token_expires_at IS NOT NULL " "AND failed_at IS NULL AND failure_code IS NULL AND cleanup_after IS NOT NULL) OR " "(status = 'failed' AND issued_at IS NULL AND token_expires_at IS NULL " "AND failed_at IS NOT NULL AND failure_code IS NOT NULL AND cleanup_after IS NOT NULL)"`（`kfs_capability_issuance_reservation_status_fields_ck`）；`token_expires_at IS NULL OR cleanup_after >= token_expires_at`（`kfs_capability_issuance_reservation_cleanup_window_ck`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`kfs_capability_issuance_reservation_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空；复合外键 → `knowledge_fs_control_spaces.tenant_id`（`kfs_capability_issuance_reservation_space_fk`），ondelete RESTRICT | `kfs_capability_issuance_reservation_grant_uq`（唯一，复合） `kfs_capability_issuance_reservation_subject_idx`（复合） `kfs_capability_issuance_reservation_trace_idx`（复合） | — |
| `control_space_id` | `control_space_id` | `StringUUID` | 非空；复合外键 → `knowledge_fs_control_spaces.id`（`kfs_capability_issuance_reservation_space_fk`），ondelete RESTRICT | `kfs_capability_issuance_reservation_subject_idx`（复合） | — |
| `grant_id` | `grant_id` | `StringUUID` | 非空 | `kfs_capability_issuance_reservation_grant_uq`（唯一，复合） | — |
| `trace_id` | `trace_id` | `String(128)` | 非空 | `kfs_capability_issuance_reservation_trace_idx`（复合） | — |
| `subject` | `subject` | `String(255)` | 非空 | `kfs_capability_issuance_reservation_subject_idx`（复合） | — |
| `caller_kind` | `caller_kind` | `String(32)` | 非空 | `kfs_capability_issuance_reservation_subject_idx`（复合） | — |
| `request_summary` | `request_summary` | `sa.JSON` | 非空 | — | — |
| `status` | `status` | `EnumText(KnowledgeFSCapabilityIssuanceReservationStatus, length=16)` | 非空；默认 `KnowledgeFSCapabilityIssuanceReservationStatus.RESERVED`（Python 端）；数据库端默认 `sa.text("'reserved'")` | — | — |
| `issued_at` | `issued_at` | `DateTime` | — | — | — |
| `token_expires_at` | `token_expires_at` | `DateTime` | — | — | — |
| `failed_at` | `failed_at` | `DateTime` | — | — | — |
| `failure_code` | `failure_code` | `String(128)` | — | — | — |
| `cleanup_after` | `cleanup_after` | `DateTime` | — | — | — |
| `row_version` | `row_version` | `sa.BigInteger` | 非空；默认 `0`（Python 端）；数据库端默认 `sa.text("0")`；检查 `row_version >= 0`（`kfs_capability_issuance_reservation_version_ck`） | — | — |

索引明细：

- `kfs_capability_issuance_reservation_grant_uq`：唯一约束；列：`tenant_id`、`grant_id`。
- `kfs_capability_issuance_reservation_subject_idx`：列：`tenant_id`、`control_space_id`、`subject`、`caller_kind`。
- `kfs_capability_issuance_reservation_trace_idx`：列：`tenant_id`、`trace_id`。

## knowledge_fs_cleanup_authorizations

来源：`api/models/knowledge_fs_cleanup.py:32-123`（模型类 `KnowledgeFSCleanupAuthorization`），26 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。 复合外键 kfs_cleanup_authorization_ledger_fk：(tenant_id, ledger_id) → (knowledge_fs_workspace_cutover_ledgers.tenant_id, knowledge_fs_workspace_cutover_ledgers.id)。 多列检查约束：`"readiness_ledger_cas_version >= 0 " "AND (approved_ledger_cas_version IS NULL OR approved_ledger_cas_version >= 0) " "AND (started_ledger_cas_version IS NULL OR started_ledger_cas_version >= 0) " "AND (completed_ledger_cas_version IS NULL OR completed_ledger_cas_version >= 0)"`（`kfs_cleanup_authorization_ledger_versions_ck`）；`"(status = 'requested' " "AND approved_by_account_id IS NULL AND approved_at IS NULL " "AND approval_expires_at IS NULL AND approved_ledger_cas_version IS NULL " "AND started_by_account_id IS NULL AND started_at IS NULL " "AND started_ledger_cas_version IS NULL " "AND completed_by_account_id IS NULL AND completed_at IS NULL " "AND completion_evidence IS NULL AND completed_ledger_cas_version IS NULL) OR " "(status = 'approved' " "AND approved_by_account_id IS NOT NULL AND approved_at IS NOT NULL " "AND approval_expires_at IS NOT NULL AND approved_ledger_cas_version IS NOT NULL " "AND started_by_account_id IS NULL AND started_at IS NULL " "AND started_ledger_cas_version IS NULL " "AND completed_by_account_id IS NULL AND completed_at IS NULL " "AND completion_evidence IS NULL AND completed_ledger_cas_version IS NULL) OR " "(status = 'started' " "AND approved_by_account_id IS NOT NULL AND approved_at IS NOT NULL " "AND approval_expires_at IS NOT NULL AND approved_ledger_cas_version IS NOT NULL " "AND started_by_account_id IS NOT NULL AND started_at IS NOT NULL " "AND started_ledger_cas_version IS NOT NULL " "AND completed_by_account_id IS NULL AND completed_at IS NULL " "AND completion_evidence IS NULL AND completed_ledger_cas_version IS NULL) OR " "(status = 'completed' " "AND approved_by_account_id IS NOT NULL AND approved_at IS NOT NULL " "AND approval_expires_at IS NOT NULL AND approved_ledger_cas_version IS NOT NULL " "AND started_by_account_id IS NOT NULL AND started_at IS NOT NULL " "AND started_ledger_cas_version IS NOT NULL " "AND completed_by_account_id IS NOT NULL AND completed_at IS NOT NULL " "AND completion_evidence IS NOT NULL AND completed_ledger_cas_version IS NOT NULL)"`（`kfs_cleanup_authorization_status_fields_ck`）；`approval_expires_at IS NULL OR approval_expires_at > approved_at`（`kfs_cleanup_authorization_approval_window_ck`）；`completed_at IS NULL OR completed_at >= started_at`（`kfs_cleanup_authorization_completion_time_ck`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`kfs_cleanup_authorization_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | `kfs_cleanup_authorization_status_idx`（复合） | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空；复合外键 → `knowledge_fs_workspace_cutover_ledgers.tenant_id`（`kfs_cleanup_authorization_ledger_fk`） | `kfs_cleanup_authorization_request_uq`（唯一，复合） `kfs_cleanup_authorization_status_idx`（复合） | — |
| `ledger_id` | `ledger_id` | `StringUUID` | 非空；复合外键 → `knowledge_fs_workspace_cutover_ledgers.id`（`kfs_cleanup_authorization_ledger_fk`） | `kfs_cleanup_authorization_request_uq`（唯一，复合） | — |
| `request_id` | `request_id` | `StringUUID` | 非空 | `kfs_cleanup_authorization_request_uq`（唯一，复合） | — |
| `plan_schema_version` | `plan_schema_version` | `String(32)` | 非空 | — | — |
| `plan_digest` | `plan_digest` | `String(71)` | 非空 | — | — |
| `targets` | `targets` | `sa.JSON` | 非空 | — | — |
| `readiness_evidence` | `readiness_evidence` | `sa.JSON` | 非空 | — | — |
| `requested_by_account_id` | `requested_by_account_id` | `StringUUID` | 非空 | — | — |
| `requested_at` | `requested_at` | `DateTime` | 非空 | — | — |
| `readiness_ledger_cas_version` | `readiness_ledger_cas_version` | `sa.BigInteger` | 非空 | — | — |
| `status` | `status` | `EnumText(KnowledgeFSCleanupAuthorizationStatus, length=16)` | 非空；默认 `KnowledgeFSCleanupAuthorizationStatus.REQUESTED`（Python 端）；数据库端默认 `sa.text("'requested'")` | `kfs_cleanup_authorization_status_idx`（复合） | — |
| `approved_by_account_id` | `approved_by_account_id` | `StringUUID` | — | — | — |
| `approved_at` | `approved_at` | `DateTime` | — | — | — |
| `approval_expires_at` | `approval_expires_at` | `DateTime` | — | — | — |
| `approved_ledger_cas_version` | `approved_ledger_cas_version` | `sa.BigInteger` | — | — | — |
| `started_by_account_id` | `started_by_account_id` | `StringUUID` | — | — | — |
| `started_at` | `started_at` | `DateTime` | — | — | — |
| `started_ledger_cas_version` | `started_ledger_cas_version` | `sa.BigInteger` | — | — | — |
| `completed_by_account_id` | `completed_by_account_id` | `StringUUID` | — | — | — |
| `completed_at` | `completed_at` | `DateTime` | — | — | — |
| `completion_evidence` | `completion_evidence` | `sa.JSON(none_as_null=True)` | — | — | — |
| `completed_ledger_cas_version` | `completed_ledger_cas_version` | `sa.BigInteger` | — | — | — |
| `row_version` | `row_version` | `sa.BigInteger` | 非空；默认 `0`（Python 端）；数据库端默认 `sa.text("0")`；检查 `row_version >= 0`（`kfs_cleanup_authorization_version_ck`） | — | — |

索引明细：

- `kfs_cleanup_authorization_request_uq`：唯一约束；列：`tenant_id`、`ledger_id`、`request_id`。
- `kfs_cleanup_authorization_status_idx`：列：`tenant_id`、`status`、`updated_at`。

## knowledge_fs_external_access_policies

来源：`api/models/knowledge_fs.py:414-450`（模型类 `KnowledgeFSExternalAccessPolicy`），12 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。 复合外键 kfs_external_access_policy_space_fk：(tenant_id, control_space_id) → (knowledge_fs_control_spaces.tenant_id, knowledge_fs_control_spaces.id)，ondelete RESTRICT。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`kfs_external_access_policy_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空；复合外键 → `knowledge_fs_control_spaces.tenant_id`（`kfs_external_access_policy_space_fk`），ondelete RESTRICT | `kfs_external_access_policy_space_uq`（唯一，复合） | — |
| `control_space_id` | `control_space_id` | `StringUUID` | 非空；复合外键 → `knowledge_fs_control_spaces.id`（`kfs_external_access_policy_space_fk`），ondelete RESTRICT | `kfs_external_access_policy_space_uq`（唯一，复合） | — |
| `service_api_enabled` | `service_api_enabled` | `sa.Boolean` | 非空；默认 `False`（Python 端）；数据库端默认 `sa.text("false")` | — | — |
| `agent_enabled` | `agent_enabled` | `sa.Boolean` | 非空；默认 `False`（Python 端）；数据库端默认 `sa.text("false")` | — | — |
| `workflow_enabled` | `workflow_enabled` | `sa.Boolean` | 非空；默认 `False`（Python 端）；数据库端默认 `sa.text("false")` | — | — |
| `mcp_enabled` | `mcp_enabled` | `sa.Boolean` | 非空；默认 `False`（Python 端）；数据库端默认 `sa.text("false")` | — | — |
| `revision` | `revision` | `sa.BigInteger` | 非空；默认 `0`（Python 端）；数据库端默认 `sa.text("0")`；检查 `revision >= 0`（`kfs_external_access_policy_revision_ck`） | — | — |
| `updated_by_account_id` | `updated_by_account_id` | `StringUUID` | — | — | — |
| `personal_agent_enabled` | `personal_agent_enabled` | `sa.Boolean` | 非空；默认 `True`（Python 端）；数据库端默认 `sa.text("true")` | — | — |

索引明细：

- `kfs_external_access_policy_space_uq`：唯一约束；列：`tenant_id`、`control_space_id`。

## knowledge_fs_lifecycle_outbox

来源：`api/models/knowledge_fs.py:775-851`（模型类 `KnowledgeFSLifecycleOutbox`），22 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。 复合外键 kfs_lifecycle_outbox_space_fk：(tenant_id, control_space_id) → (knowledge_fs_control_spaces.tenant_id, knowledge_fs_control_spaces.id)，ondelete RESTRICT。 多列检查约束：`"(status = 'processing' AND lease_owner IS NOT NULL AND lease_expires_at IS NOT NULL) " "OR (status != 'processing' AND lease_owner IS NULL AND lease_expires_at IS NULL)"`（`kfs_lifecycle_outbox_lease_state_ck`）；`"(status IN ('succeeded', 'dead_letter') AND completed_at IS NOT NULL) " "OR (status NOT IN ('succeeded', 'dead_letter') AND completed_at IS NULL)"`（`kfs_lifecycle_outbox_terminal_state_ck`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`kfs_lifecycle_outbox_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | `kfs_lifecycle_outbox_dispatch_idx`（复合） | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | `kfs_lifecycle_outbox_space_created_idx`（复合） | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空；复合外键 → `knowledge_fs_control_spaces.tenant_id`（`kfs_lifecycle_outbox_space_fk`），ondelete RESTRICT | `kfs_lifecycle_outbox_operation_uq`（唯一，复合） `kfs_lifecycle_outbox_idempotency_uq`（唯一，复合） `kfs_lifecycle_outbox_space_created_idx`（复合） | — |
| `control_space_id` | `control_space_id` | `StringUUID` | 非空；复合外键 → `knowledge_fs_control_spaces.id`（`kfs_lifecycle_outbox_space_fk`），ondelete RESTRICT | `kfs_lifecycle_outbox_space_created_idx`（复合） | — |
| `operation_id` | `operation_id` | `StringUUID` | 非空 | `kfs_lifecycle_outbox_operation_uq`（唯一，复合） | — |
| `idempotency_key` | `idempotency_key` | `String(255)` | 非空 | `kfs_lifecycle_outbox_idempotency_uq`（唯一，复合） | — |
| `operation` | `operation` | `EnumText(KnowledgeFSLifecycleOperation, length=32)` | 非空 | — | — |
| `command_payload` | `command_payload` | `sa.JSON` | 非空 | — | — |
| `expected_control_space_version` | `expected_control_space_version` | `sa.BigInteger` | 非空；检查 `expected_control_space_version >= 0`（`kfs_lifecycle_outbox_expected_version_ck`） | — | — |
| `expected_knowledge_space_revision` | `expected_knowledge_space_revision` | `sa.BigInteger` | — | — | — |
| `command_schema_version` | `command_schema_version` | `sa.Integer` | 非空；默认 `1`（Python 端）；数据库端默认 `sa.text("1")`；检查 `command_schema_version >= 1`（`kfs_lifecycle_outbox_schema_version_ck`） | — | — |
| `status` | `status` | `EnumText(KnowledgeFSLifecycleOutboxStatus, length=32)` | 非空；默认 `KnowledgeFSLifecycleOutboxStatus.PENDING`（Python 端）；数据库端默认 `sa.text("'pending'")`；检查 `status IN ('pending', 'processing', 'succeeded', 'retry', 'dead_letter')`（`kfs_lifecycle_outbox_status_ck`） | `kfs_lifecycle_outbox_dispatch_idx`（复合） | — |
| `attempt_count` | `attempt_count` | `sa.Integer` | 非空；默认 `0`（Python 端）；数据库端默认 `sa.text("0")`；检查 `attempt_count >= 0`（`kfs_lifecycle_outbox_attempt_count_ck`） | — | — |
| `next_attempt_at` | `next_attempt_at` | `DateTime` | — | `kfs_lifecycle_outbox_dispatch_idx`（复合） | — |
| `last_attempt_at` | `last_attempt_at` | `DateTime` | — | — | — |
| `lease_owner` | `lease_owner` | `String(255)` | — | — | — |
| `lease_expires_at` | `lease_expires_at` | `DateTime` | — | — | — |
| `last_error_code` | `last_error_code` | `String(255)` | — | — | — |
| `last_error_message` | `last_error_message` | `LongText` | — | — | — |
| `completed_at` | `completed_at` | `DateTime` | — | — | — |
| `retain_until` | `retain_until` | `DateTime` | — | — | — |

索引明细：

- `kfs_lifecycle_outbox_operation_uq`：唯一约束；列：`tenant_id`、`operation_id`。
- `kfs_lifecycle_outbox_idempotency_uq`：唯一约束；列：`tenant_id`、`idempotency_key`。
- `kfs_lifecycle_outbox_dispatch_idx`：列：`status`、`next_attempt_at`、`id`。
- `kfs_lifecycle_outbox_space_created_idx`：列：`tenant_id`、`control_space_id`、`created_at`。

## knowledge_fs_migration_issues

来源：`api/models/knowledge_fs_cutover.py:318-352`（模型类 `KnowledgeFSMigrationIssue`），15 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。 复合外键 kfs_migration_issue_ledger_fk：(tenant_id, ledger_id) → (knowledge_fs_workspace_cutover_ledgers.tenant_id, knowledge_fs_workspace_cutover_ledgers.id)，ondelete CASCADE。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`kfs_migration_issue_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空；复合外键 → `knowledge_fs_workspace_cutover_ledgers.tenant_id`（`kfs_migration_issue_ledger_fk`），ondelete CASCADE | `kfs_migration_issue_key_uq`（唯一，复合） `kfs_migration_issue_gate_idx`（复合） | — |
| `ledger_id` | `ledger_id` | `StringUUID` | 非空；复合外键 → `knowledge_fs_workspace_cutover_ledgers.id`（`kfs_migration_issue_ledger_fk`），ondelete CASCADE | `kfs_migration_issue_key_uq`（唯一，复合） `kfs_migration_issue_gate_idx`（复合） | — |
| `issue_key` | `issue_key` | `String(255)` | 非空 | `kfs_migration_issue_key_uq`（唯一，复合） | — |
| `kind` | `kind` | `EnumText(KnowledgeFSMigrationIssueKind, length=48)` | 非空 | `kfs_migration_issue_gate_idx`（复合） | — |
| `status` | `status` | `EnumText(KnowledgeFSMigrationIssueStatus, length=32)` | 非空；默认 `KnowledgeFSMigrationIssueStatus.OPEN`（Python 端）；数据库端默认 `sa.text("'open'")` | `kfs_migration_issue_gate_idx`（复合） | — |
| `resource_type` | `resource_type` | `String(64)` | — | — | — |
| `resource_id` | `resource_id` | `String(255)` | — | — | — |
| `details` | `details` | `sa.JSON` | 非空；默认 `dict`（Python 端） | — | — |
| `approved_by_account_id` | `approved_by_account_id` | `StringUUID` | — | — | — |
| `approved_at` | `approved_at` | `DateTime` | — | — | — |
| `resolved_by_account_id` | `resolved_by_account_id` | `StringUUID` | — | — | — |
| `resolved_at` | `resolved_at` | `DateTime` | — | — | — |

索引明细：

- `kfs_migration_issue_key_uq`：唯一约束；列：`tenant_id`、`ledger_id`、`issue_key`。
- `kfs_migration_issue_gate_idx`：列：`tenant_id`、`ledger_id`、`status`、`kind`。

## knowledge_fs_migration_quarantine

来源：`api/models/knowledge_fs_cutover.py:355-402`（模型类 `KnowledgeFSMigrationQuarantine`），15 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。 复合外键 kfs_migration_quarantine_ledger_fk：(tenant_id, ledger_id) → (knowledge_fs_workspace_cutover_ledgers.tenant_id, knowledge_fs_workspace_cutover_ledgers.id)，ondelete CASCADE。 多列检查约束：`"(disposition = 'resolved' " "AND resolved_by_operator IS NOT NULL AND resolved_by_account_id IS NOT NULL " "AND evidence IS NOT NULL AND resolved_at IS NOT NULL) OR " "(disposition <> 'resolved' " "AND resolved_by_operator IS NULL AND resolved_by_account_id IS NULL " "AND evidence IS NULL AND resolved_at IS NULL)"`（`kfs_migration_quarantine_resolution_fields_ck`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`kfs_migration_quarantine_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空；复合外键 → `knowledge_fs_workspace_cutover_ledgers.tenant_id`（`kfs_migration_quarantine_ledger_fk`），ondelete CASCADE | `kfs_migration_quarantine_source_uq`（唯一，复合） `kfs_migration_quarantine_disposition_idx`（复合） | — |
| `ledger_id` | `ledger_id` | `StringUUID` | 非空；复合外键 → `knowledge_fs_workspace_cutover_ledgers.id`（`kfs_migration_quarantine_ledger_fk`），ondelete CASCADE | `kfs_migration_quarantine_source_uq`（唯一，复合） `kfs_migration_quarantine_disposition_idx`（复合） | — |
| `source_kind` | `source_kind` | `EnumText(KnowledgeFSMigrationQuarantineKind, length=32)` | 非空 | `kfs_migration_quarantine_source_uq`（唯一，复合） | — |
| `source_id` | `source_id` | `String(255)` | 非空 | `kfs_migration_quarantine_source_uq`（唯一，复合） | — |
| `reason_code` | `reason_code` | `String(64)` | 非空 | — | — |
| `disposition` | `disposition` | `EnumText(KnowledgeFSMigrationQuarantineDisposition, length=32)` | 非空 | `kfs_migration_quarantine_disposition_idx`（复合） | — |
| `details` | `details` | `sa.JSON` | 非空；默认 `dict`（Python 端） | — | — |
| `resolved_by_operator` | `resolved_by_operator` | `String(255)` | — | — | — |
| `resolved_by_account_id` | `resolved_by_account_id` | `StringUUID` | — | — | — |
| `evidence` | `evidence` | `sa.JSON(none_as_null=True)` | — | — | — |
| `resolved_at` | `resolved_at` | `DateTime` | — | — | — |
| `row_version` | `row_version` | `sa.BigInteger` | 非空；默认 `0`（Python 端）；数据库端默认 `sa.text("0")`；检查 `row_version >= 0`（`kfs_migration_quarantine_version_ck`） | — | — |

索引明细：

- `kfs_migration_quarantine_source_uq`：唯一约束；列：`tenant_id`、`ledger_id`、`source_kind`、`source_id`。
- `kfs_migration_quarantine_disposition_idx`：列：`tenant_id`、`ledger_id`、`disposition`。

## knowledge_fs_shadow_authorization_diffs

来源：`api/models/knowledge_fs_cutover.py:405-443`（模型类 `KnowledgeFSShadowAuthorizationDiff`），21 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。 复合外键 kfs_shadow_authorization_diff_ledger_fk：(tenant_id, ledger_id) → (knowledge_fs_workspace_cutover_ledgers.tenant_id, knowledge_fs_workspace_cutover_ledgers.id)，ondelete CASCADE。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`kfs_shadow_authorization_diff_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空；复合外键 → `knowledge_fs_workspace_cutover_ledgers.tenant_id`（`kfs_shadow_authorization_diff_ledger_fk`），ondelete CASCADE | `kfs_shadow_authorization_diff_key_uq`（唯一，复合） `kfs_shadow_authorization_diff_gate_idx`（复合） | — |
| `ledger_id` | `ledger_id` | `StringUUID` | 非空；复合外键 → `knowledge_fs_workspace_cutover_ledgers.id`（`kfs_shadow_authorization_diff_ledger_fk`），ondelete CASCADE | `kfs_shadow_authorization_diff_key_uq`（唯一，复合） `kfs_shadow_authorization_diff_gate_idx`（复合） | — |
| `diff_key` | `diff_key` | `String(255)` | 非空 | `kfs_shadow_authorization_diff_key_uq`（唯一，复合） | — |
| `principal` | `principal` | `String(255)` | 非空 | — | — |
| `dify_allowed` | `dify_allowed` | `sa.Boolean` | 非空 | — | — |
| `decision` | `decision` | `EnumText(KnowledgeFSShadowAuthorizationDecision, length=32)` | 非空 | `kfs_shadow_authorization_diff_gate_idx`（复合） | — |
| `reason` | `reason` | `LongText` | 非空 | — | — |
| `observed_revision` | `observed_revision` | `sa.JSON` | 非空 | — | — |
| `status` | `status` | `EnumText(KnowledgeFSMigrationIssueStatus, length=32)` | 非空 | `kfs_shadow_authorization_diff_gate_idx`（复合） | — |
| `current_evidence_digest` | `current_evidence_digest` | `String(71)` | 非空 | — | — |
| `last_observed_at` | `last_observed_at` | `DateTime` | 非空 | — | — |
| `control_space_id` | `control_space_id` | `StringUUID` | — | — | — |
| `legacy_allowed` | `legacy_allowed` | `sa.Boolean` | — | — | — |
| `approved_by_account_id` | `approved_by_account_id` | `StringUUID` | — | — | — |
| `approved_at` | `approved_at` | `DateTime` | — | — | — |
| `resolved_by_account_id` | `resolved_by_account_id` | `StringUUID` | — | — | — |
| `resolved_at` | `resolved_at` | `DateTime` | — | — | — |
| `row_version` | `row_version` | `sa.BigInteger` | 非空；默认 `0`（Python 端）；数据库端默认 `sa.text("0")`；检查 `row_version >= 0`（`kfs_shadow_authorization_diff_version_ck`） | — | — |

索引明细：

- `kfs_shadow_authorization_diff_key_uq`：唯一约束；列：`tenant_id`、`ledger_id`、`diff_key`。
- `kfs_shadow_authorization_diff_gate_idx`：列：`tenant_id`、`ledger_id`、`status`、`decision`。

## knowledge_fs_shadow_authorization_observations

来源：`api/models/knowledge_fs_cutover.py:446-487`（模型类 `KnowledgeFSShadowAuthorizationObservation`），16 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。 复合外键 kfs_shadow_authorization_observation_ledger_fk：(tenant_id, ledger_id) → (knowledge_fs_workspace_cutover_ledgers.tenant_id, knowledge_fs_workspace_cutover_ledgers.id)，ondelete CASCADE。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`kfs_shadow_authorization_observation_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空；复合外键 → `knowledge_fs_workspace_cutover_ledgers.tenant_id`（`kfs_shadow_authorization_observation_ledger_fk`），ondelete CASCADE | `kfs_shadow_authorization_observation_evidence_uq`（唯一，复合） `kfs_shadow_authorization_observation_window_idx`（复合） | — |
| `ledger_id` | `ledger_id` | `StringUUID` | 非空；复合外键 → `knowledge_fs_workspace_cutover_ledgers.id`（`kfs_shadow_authorization_observation_ledger_fk`），ondelete CASCADE | `kfs_shadow_authorization_observation_evidence_uq`（唯一，复合） `kfs_shadow_authorization_observation_window_idx`（复合） | — |
| `diff_key` | `diff_key` | `String(255)` | 非空 | `kfs_shadow_authorization_observation_evidence_uq`（唯一，复合） | — |
| `producer` | `producer` | `String(255)` | 非空 | — | — |
| `principal` | `principal` | `String(255)` | 非空 | — | — |
| `dify_allowed` | `dify_allowed` | `sa.Boolean` | 非空 | — | — |
| `decision` | `decision` | `EnumText(KnowledgeFSShadowAuthorizationDecision, length=32)` | 非空 | — | — |
| `reason` | `reason` | `LongText` | 非空 | — | — |
| `observed_revision` | `observed_revision` | `sa.JSON` | 非空 | — | — |
| `observed_at` | `observed_at` | `DateTime` | 非空 | `kfs_shadow_authorization_observation_window_idx`（复合） | — |
| `evidence_digest` | `evidence_digest` | `String(71)` | 非空 | `kfs_shadow_authorization_observation_evidence_uq`（唯一，复合） | — |
| `control_space_id` | `control_space_id` | `StringUUID` | — | — | — |
| `legacy_allowed` | `legacy_allowed` | `sa.Boolean` | — | — | — |

索引明细：

- `kfs_shadow_authorization_observation_evidence_uq`：唯一约束；列：`tenant_id`、`ledger_id`、`diff_key`、`evidence_digest`。
- `kfs_shadow_authorization_observation_window_idx`：列：`tenant_id`、`ledger_id`、`observed_at`。

## knowledge_fs_space_tag_bindings

来源：`api/models/knowledge_fs.py:338-368`（模型类 `KnowledgeFSSpaceTagBinding`），7 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。 复合外键 kfs_space_tag_binding_space_fk：(tenant_id, control_space_id) → (knowledge_fs_control_spaces.tenant_id, knowledge_fs_control_spaces.id)，ondelete CASCADE。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`kfs_space_tag_binding_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空；复合外键 → `knowledge_fs_control_spaces.tenant_id`（`kfs_space_tag_binding_space_fk`），ondelete CASCADE | `kfs_space_tag_binding_identity_uq`（唯一，复合） `kfs_space_tag_binding_tag_idx`（复合） | — |
| `control_space_id` | `control_space_id` | `StringUUID` | 非空；复合外键 → `knowledge_fs_control_spaces.id`（`kfs_space_tag_binding_space_fk`），ondelete CASCADE | `kfs_space_tag_binding_identity_uq`（唯一，复合） | — |
| `tag_id` | `tag_id` | `StringUUID` | 非空；外键 → `tags.id`（kfs_space_tag_binding_tag_fk），ondelete CASCADE | `kfs_space_tag_binding_identity_uq`（唯一，复合） `kfs_space_tag_binding_tag_idx`（复合） | — |
| `created_by` | `created_by` | `StringUUID` | 非空 | — | — |

索引明细：

- `kfs_space_tag_binding_identity_uq`：唯一约束；列：`tenant_id`、`control_space_id`、`tag_id`。
- `kfs_space_tag_binding_tag_idx`：列：`tenant_id`、`tag_id`。

## knowledge_fs_staged_uploads

来源：`api/models/knowledge_fs.py:685-772`（模型类 `KnowledgeFSStagedUpload`），20 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。 复合外键 kfs_staged_upload_space_fk：(tenant_id, control_space_id) → (knowledge_fs_control_spaces.tenant_id, knowledge_fs_control_spaces.id)，ondelete RESTRICT。 多列检查约束：`"(status = 'claimed' AND control_space_id IS NOT NULL " "AND knowledge_space_id IS NOT NULL AND upload_session_id IS NOT NULL " "AND document_asset_id IS NOT NULL AND compilation_job_id IS NOT NULL " "AND claimed_at IS NOT NULL) OR " "(status != 'claimed' AND claimed_at IS NULL)"`（`kfs_staged_upload_claimed_fields_ck`）；`"(upload_session_id IS NULL AND knowledge_space_id IS NULL) OR " "(upload_session_id IS NOT NULL AND knowledge_space_id IS NOT NULL " "AND control_space_id IS NOT NULL)"`（`kfs_staged_upload_session_scope_ck`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`kfs_staged_upload_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | `kfs_staged_upload_owner_status_expiry_idx`（复合） `kfs_staged_upload_expiry_idx`（复合） | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空；外键 → `tenants.id`（kfs_staged_upload_workspace_fk），ondelete RESTRICT；复合外键 → `knowledge_fs_control_spaces.tenant_id`（`kfs_staged_upload_space_fk`），ondelete RESTRICT | `kfs_staged_upload_owner_status_expiry_idx`（复合） | — |
| `account_id` | `account_id` | `StringUUID` | 非空 | `kfs_staged_upload_owner_status_expiry_idx`（复合） | — |
| `upload_file_id` | `upload_file_id` | `StringUUID` | 非空；唯一（`kfs_staged_upload_file_uq`）；外键 → `upload_files.id`（kfs_staged_upload_file_fk），ondelete RESTRICT | — | — |
| `file_name` | `file_name` | `String(512)` | 非空 | — | — |
| `content_type` | `content_type` | `String(255)` | 非空 | — | — |
| `size_bytes` | `size_bytes` | `sa.BigInteger` | 非空；检查 `size_bytes > 0`（`kfs_staged_upload_size_ck`） | — | — |
| `checksum_sha256_base64` | `checksum_sha256_base64` | `String(255)` | 非空 | — | — |
| `expires_at` | `expires_at` | `DateTime` | 非空 | `kfs_staged_upload_owner_status_expiry_idx`（复合） `kfs_staged_upload_expiry_idx`（复合） | — |
| `status` | `status` | `EnumText(KnowledgeFSStagedUploadStatus, length=16)` | 非空；默认 `KnowledgeFSStagedUploadStatus.UPLOADED`（Python 端）；数据库端默认 `sa.text("'uploaded'")`；检查 `status IN ('uploaded', 'claiming', 'claimed', 'failed', 'aborted', 'expired')`（`kfs_staged_upload_status_ck`） | `kfs_staged_upload_owner_status_expiry_idx`（复合） `kfs_staged_upload_expiry_idx`（复合） | — |
| `control_space_id` | `control_space_id` | `StringUUID` | 复合外键 → `knowledge_fs_control_spaces.id`（`kfs_staged_upload_space_fk`），ondelete RESTRICT | — | — |
| `knowledge_space_id` | `knowledge_space_id` | `StringUUID` | — | — | — |
| `upload_session_id` | `upload_session_id` | `StringUUID` | — | — | — |
| `document_asset_id` | `document_asset_id` | `StringUUID` | — | — | — |
| `compilation_job_id` | `compilation_job_id` | `StringUUID` | — | — | — |
| `claimed_at` | `claimed_at` | `DateTime` | — | — | — |
| `last_error_code` | `last_error_code` | `String(128)` | — | — | — |
| `row_version` | `row_version` | `sa.BigInteger` | 非空；默认 `0`（Python 端）；数据库端默认 `sa.text("0")`；检查 `row_version >= 0`（`kfs_staged_upload_version_ck`） | — | — |

索引明细：

- `kfs_staged_upload_owner_status_expiry_idx`：列：`tenant_id`、`account_id`、`status`、`expires_at`、`id`。
- `kfs_staged_upload_expiry_idx`：列：`status`、`expires_at`、`id`。

## knowledge_fs_upgrade_documents

来源：`api/models/knowledge_fs.py:929-980`（模型类 `KnowledgeFSUpgradeDocument`），27 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`kfs_upgrade_document_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | `kfs_upgrade_document_dispatch_idx`（复合） | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `job_id` | `job_id` | `StringUUID` | 非空；外键 → `knowledge_fs_upgrade_jobs.id`（kfs_upgrade_document_job_fk），ondelete CASCADE | `kfs_upgrade_document_identity_uq`（唯一，复合） `kfs_upgrade_document_dispatch_idx`（复合） | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | — | — |
| `old_document_id` | `old_document_id` | `StringUUID` | 非空 | `kfs_upgrade_document_identity_uq`（唯一，复合） | — |
| `name` | `name` | `String(255)` | 非空 | — | — |
| `data_source_type` | `data_source_type` | `String(32)` | 非空 | — | — |
| `data_source_info` | `data_source_info` | `sa.JSON` | 非空 | — | — |
| `metadata_snapshot` | `metadata_snapshot` | `sa.JSON` | 非空 | — | — |
| `desired_enabled` | `desired_enabled` | `sa.Boolean` | 非空 | — | — |
| `legacy_archived` | `legacy_archived` | `sa.Boolean` | 非空 | — | — |
| `legacy_indexing_status` | `legacy_indexing_status` | `String(32)` | 非空 | — | — |
| `legacy_display_status` | `legacy_display_status` | `String(32)` | — | — | — |
| `old_upload_file_id` | `old_upload_file_id` | `StringUUID` | — | — | — |
| `source_key` | `source_key` | `String(255)` | — | — | — |
| `status` | `status` | `EnumText(KnowledgeFSUpgradeItemStatus, length=16)` | 非空；默认 `KnowledgeFSUpgradeItemStatus.PENDING`（Python 端）；数据库端默认 `sa.text("'pending'")` | `kfs_upgrade_document_dispatch_idx`（复合） | — |
| `staged_upload_id` | `staged_upload_id` | `StringUUID` | — | — | — |
| `new_document_asset_id` | `new_document_asset_id` | `StringUUID` | — | — | — |
| `new_logical_document_id` | `new_logical_document_id` | `StringUUID` | — | — | — |
| `compilation_job_id` | `compilation_job_id` | `StringUUID` | — | — | — |
| `state_reconcile_attempt_count` | `state_reconcile_attempt_count` | `sa.Integer` | 非空；默认 `0`（Python 端）；数据库端默认 `sa.text("0")`；检查 `state_reconcile_attempt_count >= 0`（`kfs_upgrade_document_reconcile_attempt_ck`） | — | — |
| `state_reconciled_at` | `state_reconciled_at` | `DateTime` | — | — | — |
| `availability_reconciled_at` | `availability_reconciled_at` | `DateTime` | — | — | — |
| `state_reconcile_error` | `state_reconcile_error` | `LongText` | — | — | — |
| `last_error_code` | `last_error_code` | `String(128)` | — | — | — |
| `last_error_message` | `last_error_message` | `LongText` | — | — | — |

索引明细：

- `kfs_upgrade_document_identity_uq`：唯一约束；列：`job_id`、`old_document_id`。
- `kfs_upgrade_document_dispatch_idx`：列：`job_id`、`status`、`id`。

## knowledge_fs_upgrade_file_leases

来源：`api/models/knowledge_fs.py:1016-1042`（模型类 `KnowledgeFSUpgradeFileLease`），9 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`kfs_upgrade_file_lease_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `job_id` | `job_id` | `StringUUID` | 非空；外键 → `knowledge_fs_upgrade_jobs.id`（kfs_upgrade_file_lease_job_fk），ondelete CASCADE | `kfs_upgrade_file_lease_identity_uq`（唯一，复合） | — |
| `old_upload_file_id` | `old_upload_file_id` | `StringUUID` | 非空 | `kfs_upgrade_file_lease_identity_uq`（唯一，复合） `kfs_upgrade_file_lease_active_idx`（复合） | — |
| `expires_at` | `expires_at` | `DateTime` | 非空 | `kfs_upgrade_file_lease_active_idx`（复合） | — |
| `status` | `status` | `EnumText(KnowledgeFSUpgradeFileLeaseStatus, length=16)` | 非空；默认 `KnowledgeFSUpgradeFileLeaseStatus.ACTIVE`（Python 端）；数据库端默认 `sa.text("'active'")` | `kfs_upgrade_file_lease_active_idx`（复合） | — |
| `released_at` | `released_at` | `DateTime` | — | — | — |
| `cleanup_requested_at` | `cleanup_requested_at` | `DateTime` | — | — | — |

索引明细：

- `kfs_upgrade_file_lease_identity_uq`：唯一约束；列：`job_id`、`old_upload_file_id`。
- `kfs_upgrade_file_lease_active_idx`：列：`old_upload_file_id`、`status`、`expires_at`。

## knowledge_fs_upgrade_jobs

来源：`api/models/knowledge_fs.py:854-926`（模型类 `KnowledgeFSUpgradeJob`），29 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。 复合外键 kfs_upgrade_job_space_fk：(tenant_id, new_control_space_id) → (knowledge_fs_control_spaces.tenant_id, knowledge_fs_control_spaces.id)，ondelete RESTRICT。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`kfs_upgrade_job_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | `kfs_upgrade_job_dataset_created_idx`（复合） | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | `kfs_upgrade_job_status_updated_idx`（复合） | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空；外键 → `tenants.id`（kfs_upgrade_job_workspace_fk），ondelete RESTRICT；复合外键 → `knowledge_fs_control_spaces.tenant_id`（`kfs_upgrade_job_space_fk`），ondelete RESTRICT | `kfs_upgrade_job_idempotency_uq`（唯一，复合） `kfs_upgrade_job_active_dataset_uq`（唯一，复合，带条件） `kfs_upgrade_job_dataset_created_idx`（复合） | — |
| `old_dataset_id` | `old_dataset_id` | `StringUUID` | 非空 | `kfs_upgrade_job_active_dataset_uq`（唯一，复合，带条件） `kfs_upgrade_job_dataset_created_idx`（复合） | — |
| `requested_by_account_id` | `requested_by_account_id` | `StringUUID` | 非空 | — | — |
| `owner_account_id` | `owner_account_id` | `StringUUID` | 非空 | — | — |
| `idempotency_key` | `idempotency_key` | `String(255)` | 非空 | `kfs_upgrade_job_idempotency_uq`（唯一，复合） | — |
| `snapshot_at` | `snapshot_at` | `DateTime` | 非空 | — | — |
| `config_snapshot` | `config_snapshot` | `sa.JSON` | 非空 | — | — |
| `permission_snapshot` | `permission_snapshot` | `sa.JSON` | 非空 | — | — |
| `app_binding_snapshot` | `app_binding_snapshot` | `sa.JSON` | 非空 | — | — |
| `tag_ids_snapshot` | `tag_ids_snapshot` | `sa.JSON` | 非空 | — | — |
| `status` | `status` | `EnumText(KnowledgeFSUpgradeJobStatus, length=16)` | 非空；默认 `KnowledgeFSUpgradeJobStatus.QUEUED`（Python 端）；数据库端默认 `sa.text("'queued'")` | `kfs_upgrade_job_status_updated_idx`（复合） | — |
| `stage` | `stage` | `EnumText(KnowledgeFSUpgradeStage, length=32)` | 非空；默认 `KnowledgeFSUpgradeStage.VALIDATING`（Python 端）；数据库端默认 `sa.text("'validating'")` | — | — |
| `new_control_space_id` | `new_control_space_id` | `StringUUID` | 复合外键 → `knowledge_fs_control_spaces.id`（`kfs_upgrade_job_space_fk`），ondelete RESTRICT | — | — |
| `resolved_configuration` | `resolved_configuration` | `sa.JSON` | — | — | — |
| `total_documents` | `total_documents` | `sa.Integer` | 非空；默认 `0`（Python 端）；数据库端默认 `sa.text("0")`；检查 `total_documents >= 0`（`kfs_upgrade_job_document_total_ck`） | — | — |
| `completed_documents` | `completed_documents` | `sa.Integer` | 非空；默认 `0`（Python 端）；数据库端默认 `sa.text("0")`；检查 `completed_documents >= 0`（`kfs_upgrade_job_document_done_ck`） | — | — |
| `total_sources` | `total_sources` | `sa.Integer` | 非空；默认 `0`（Python 端）；数据库端默认 `sa.text("0")`；检查 `total_sources >= 0`（`kfs_upgrade_job_source_total_ck`） | — | — |
| `completed_sources` | `completed_sources` | `sa.Integer` | 非空；默认 `0`（Python 端）；数据库端默认 `sa.text("0")`；检查 `completed_sources >= 0`（`kfs_upgrade_job_source_done_ck`） | — | — |
| `attempt_count` | `attempt_count` | `sa.Integer` | 非空；默认 `0`（Python 端）；数据库端默认 `sa.text("0")`；检查 `attempt_count >= 0`（`kfs_upgrade_job_attempt_count_ck`） | — | — |
| `celery_task_id` | `celery_task_id` | `String(255)` | — | — | — |
| `reconciliation_task_id` | `reconciliation_task_id` | `String(255)` | — | — | — |
| `reconciliation_started_at` | `reconciliation_started_at` | `DateTime` | — | — | — |
| `reconciliation_lease_expires_at` | `reconciliation_lease_expires_at` | `DateTime` | — | — | — |
| `last_error_code` | `last_error_code` | `String(128)` | — | — | — |
| `last_error_message` | `last_error_message` | `LongText` | — | — | — |
| `completed_at` | `completed_at` | `DateTime` | — | — | — |

索引明细：

- `kfs_upgrade_job_idempotency_uq`：唯一约束；列：`tenant_id`、`idempotency_key`。
- `kfs_upgrade_job_active_dataset_uq`：唯一；列：`tenant_id`、`old_dataset_id`；条件：`status IN ('queued', 'running')`。
- `kfs_upgrade_job_dataset_created_idx`：列：`tenant_id`、`old_dataset_id`、`created_at`。
- `kfs_upgrade_job_status_updated_idx`：列：`status`、`updated_at`。

## knowledge_fs_upgrade_sources

来源：`api/models/knowledge_fs.py:983-1013`（模型类 `KnowledgeFSUpgradeSource`），13 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`kfs_upgrade_source_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | `kfs_upgrade_source_dispatch_idx`（复合） | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `job_id` | `job_id` | `StringUUID` | 非空；外键 → `knowledge_fs_upgrade_jobs.id`（kfs_upgrade_source_job_fk），ondelete CASCADE | `kfs_upgrade_source_identity_uq`（唯一，复合） `kfs_upgrade_source_dispatch_idx`（复合） | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | — | — |
| `source_key` | `source_key` | `String(255)` | 非空 | `kfs_upgrade_source_identity_uq`（唯一，复合） | — |
| `payload_snapshot` | `payload_snapshot` | `sa.JSON` | 非空 | — | — |
| `status` | `status` | `EnumText(KnowledgeFSUpgradeItemStatus, length=16)` | 非空；默认 `KnowledgeFSUpgradeItemStatus.PENDING`（Python 端）；数据库端默认 `sa.text("'pending'")` | `kfs_upgrade_source_dispatch_idx`（复合） | — |
| `new_connection_id` | `new_connection_id` | `StringUUID` | — | — | — |
| `new_source_id` | `new_source_id` | `StringUUID` | — | — | — |
| `initial_sync_task_id` | `initial_sync_task_id` | `StringUUID` | — | — | — |
| `last_error_code` | `last_error_code` | `String(128)` | — | — | — |
| `last_error_message` | `last_error_message` | `LongText` | — | — | — |

索引明细：

- `kfs_upgrade_source_identity_uq`：唯一约束；列：`job_id`、`source_key`。
- `kfs_upgrade_source_dispatch_idx`：列：`job_id`、`status`、`id`。

## knowledge_fs_workspace_cutover_ledgers

来源：`api/models/knowledge_fs_cutover.py:141-315`（模型类 `KnowledgeFSWorkspaceCutoverLedger`），60 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。 多列检查约束：`"source_task_watermark >= 0 AND applied_task_watermark >= 0 " "AND (final_task_watermark IS NULL OR final_task_watermark >= 0)"`（`kfs_workspace_cutover_task_watermark_ck`）；`cutover_at IS NULL OR freeze_at IS NOT NULL`（`kfs_workspace_cutover_freeze_before_cutover_ck`）；`rollback_cutoff_at IS NULL OR cutover_at IS NOT NULL`（`kfs_workspace_cutover_rollback_cutoff_ck`）；`shadow_window_ended_at IS NULL OR shadow_window_started_at IS NOT NULL`（`kfs_workspace_cutover_shadow_window_ck`）；`"(shadow_completed_at IS NULL " "AND shadow_evidence_digest IS NULL AND shadow_producer IS NULL " "AND shadow_completed_by_operator IS NULL AND shadow_completed_by_account_id IS NULL " "AND shadow_window_started_at IS NULL AND shadow_window_ended_at IS NULL " "AND shadow_traffic_zero = false AND shadow_traffic_zero_evidence IS NULL " "AND shadow_latest_observed_revision IS NULL) OR " "(shadow_completed_at IS NOT NULL AND shadow_started_at IS NOT NULL " "AND shadow_evidence_digest IS NOT NULL AND shadow_producer IS NOT NULL " "AND shadow_completed_by_operator IS NOT NULL AND shadow_completed_by_account_id IS NOT NULL " "AND ((shadow_traffic_zero = true AND shadow_observation_count = 0 " "AND shadow_traffic_zero_evidence IS NOT NULL AND shadow_window_started_at IS NULL " "AND shadow_window_ended_at IS NULL AND shadow_latest_observed_revision IS NULL) OR " "(shadow_traffic_zero = false AND shadow_observation_count > 0 " "AND shadow_traffic_zero_evidence IS NULL AND shadow_window_started_at IS NOT NULL " "AND shadow_window_ended_at IS NOT NULL AND shadow_latest_observed_revision IS NOT NULL)))"`（`kfs_workspace_cutover_shadow_completion_fields_ck`）；`"(remote_freeze_id IS NULL AND remote_freeze_revision IS NULL " "AND remote_freeze_digest IS NULL AND remote_freeze_task_watermark IS NULL " "AND remote_freeze_control_space_id IS NULL AND remote_freeze_frozen_at IS NULL " "AND remote_freeze_updated_at IS NULL AND remote_freeze_acknowledged_at IS NULL " "AND remote_freeze_applied IS NULL AND remote_freeze_replayed IS NULL) OR " "(remote_freeze_id IS NOT NULL AND remote_freeze_revision BETWEEN 1 AND 9007199254740991 " "AND remote_freeze_digest IS NOT NULL AND remote_freeze_task_watermark >= 0 " "AND remote_freeze_control_space_id IS NOT NULL AND remote_freeze_frozen_at IS NOT NULL " "AND remote_freeze_updated_at IS NOT NULL AND remote_freeze_acknowledged_at IS NOT NULL " "AND ((remote_freeze_applied = true AND remote_freeze_replayed = false) " "OR (remote_freeze_applied = false AND remote_freeze_replayed = true)))"`（`kfs_workspace_cutover_remote_freeze_fields_ck`）；`remote_freeze_updated_at IS NULL OR remote_freeze_updated_at >= remote_freeze_frozen_at`（`kfs_workspace_cutover_remote_freeze_time_ck`）；`"(remote_activation_id IS NULL AND remote_activation_revision IS NULL " "AND remote_activation_digest IS NULL AND remote_activation_control_space_id IS NULL " "AND remote_activation_activated_at IS NULL AND remote_activation_updated_at IS NULL " "AND remote_activation_acknowledged_at IS NULL AND remote_activation_applied IS NULL " "AND remote_activation_replayed IS NULL) OR " "(remote_activation_id IS NOT NULL AND remote_activation_revision BETWEEN 1 AND 9007199254740991 " "AND remote_activation_digest IS NOT NULL AND remote_activation_control_space_id IS NOT NULL " "AND remote_activation_activated_at IS NOT NULL AND remote_activation_updated_at IS NOT NULL " "AND remote_activation_acknowledged_at IS NOT NULL " "AND ((remote_activation_applied = true AND remote_activation_replayed = false) " "OR (remote_activation_applied = false AND remote_activation_replayed = true)))"`（`kfs_workspace_cutover_remote_activation_fields_ck`）；`remote_activation_updated_at IS NULL OR remote_activation_updated_at >= remote_activation_activated_at`（`kfs_workspace_cutover_remote_activation_time_ck`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`kfs_workspace_cutover_ledger_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | `kfs_workspace_cutover_ledger_tenant_id_uq`（唯一，复合） | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | `kfs_workspace_cutover_ledger_phase_updated_idx`（复合） | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空；唯一（`kfs_workspace_cutover_ledger_tenant_uq`） | `kfs_workspace_cutover_ledger_tenant_id_uq`（唯一，复合） | — |
| `source_revision_watermark` | `source_revision_watermark` | `sa.JSON` | 非空 | — | — |
| `applied_revision_watermark` | `applied_revision_watermark` | `sa.JSON` | 非空 | — | — |
| `phase` | `phase` | `EnumText(KnowledgeFSWorkspaceCutoverPhase, length=32)` | 非空；默认 `KnowledgeFSWorkspaceCutoverPhase.INVENTORY`（Python 端）；数据库端默认 `sa.text("'inventory'")` | `kfs_workspace_cutover_ledger_phase_updated_idx`（复合） | — |
| `final_revision_watermark` | `final_revision_watermark` | `sa.JSON` | — | — | — |
| `source_task_watermark` | `source_task_watermark` | `sa.BigInteger` | 非空；默认 `0`（Python 端）；数据库端默认 `sa.text("0")` | — | — |
| `final_task_watermark` | `final_task_watermark` | `sa.BigInteger` | — | — | — |
| `applied_task_watermark` | `applied_task_watermark` | `sa.BigInteger` | 非空；默认 `0`（Python 端）；数据库端默认 `sa.text("0")` | — | — |
| `shadow_started_at` | `shadow_started_at` | `DateTime` | — | — | — |
| `shadow_completed_at` | `shadow_completed_at` | `DateTime` | — | — | — |
| `shadow_evidence_digest` | `shadow_evidence_digest` | `String(71)` | — | — | — |
| `shadow_observation_count` | `shadow_observation_count` | `sa.BigInteger` | 非空；默认 `0`（Python 端）；数据库端默认 `sa.text("0")`；检查 `shadow_observation_count >= 0`（`kfs_workspace_cutover_shadow_count_ck`） | — | — |
| `shadow_window_started_at` | `shadow_window_started_at` | `DateTime` | — | — | — |
| `shadow_window_ended_at` | `shadow_window_ended_at` | `DateTime` | — | — | — |
| `shadow_traffic_zero` | `shadow_traffic_zero` | `sa.Boolean` | 非空；默认 `False`（Python 端）；数据库端默认 `sa.text("false")` | — | — |
| `shadow_traffic_zero_evidence` | `shadow_traffic_zero_evidence` | `sa.JSON(none_as_null=True)` | — | — | — |
| `shadow_latest_observed_revision` | `shadow_latest_observed_revision` | `sa.JSON(none_as_null=True)` | — | — | — |
| `shadow_producer` | `shadow_producer` | `String(255)` | — | — | — |
| `shadow_completed_by_operator` | `shadow_completed_by_operator` | `String(255)` | — | — | — |
| `shadow_completed_by_account_id` | `shadow_completed_by_account_id` | `StringUUID` | — | — | — |
| `remote_freeze_id` | `remote_freeze_id` | `String(255)` | — | — | — |
| `remote_freeze_revision` | `remote_freeze_revision` | `sa.BigInteger` | — | — | — |
| `remote_freeze_digest` | `remote_freeze_digest` | `String(71)` | — | — | — |
| `remote_freeze_task_watermark` | `remote_freeze_task_watermark` | `sa.BigInteger` | — | — | — |
| `remote_freeze_control_space_id` | `remote_freeze_control_space_id` | `StringUUID` | — | — | — |
| `remote_freeze_frozen_at` | `remote_freeze_frozen_at` | `DateTime` | — | — | — |
| `remote_freeze_updated_at` | `remote_freeze_updated_at` | `DateTime` | — | — | — |
| `remote_freeze_acknowledged_at` | `remote_freeze_acknowledged_at` | `DateTime` | — | — | — |
| `remote_freeze_applied` | `remote_freeze_applied` | `sa.Boolean` | — | — | — |
| `remote_freeze_replayed` | `remote_freeze_replayed` | `sa.Boolean` | — | — | — |
| `remote_activation_id` | `remote_activation_id` | `String(255)` | — | — | — |
| `remote_activation_revision` | `remote_activation_revision` | `sa.BigInteger` | — | — | — |
| `remote_activation_digest` | `remote_activation_digest` | `String(71)` | — | — | — |
| `remote_activation_control_space_id` | `remote_activation_control_space_id` | `StringUUID` | — | — | — |
| `remote_activation_activated_at` | `remote_activation_activated_at` | `DateTime` | — | — | — |
| `remote_activation_updated_at` | `remote_activation_updated_at` | `DateTime` | — | — | — |
| `remote_activation_acknowledged_at` | `remote_activation_acknowledged_at` | `DateTime` | — | — | — |
| `remote_activation_applied` | `remote_activation_applied` | `sa.Boolean` | — | — | — |
| `remote_activation_replayed` | `remote_activation_replayed` | `sa.Boolean` | — | — | — |
| `freeze_at` | `freeze_at` | `DateTime` | — | — | — |
| `cutover_at` | `cutover_at` | `DateTime` | — | — | — |
| `rolled_back_at` | `rolled_back_at` | `DateTime` | — | — | — |
| `rollback_cutoff_at` | `rollback_cutoff_at` | `DateTime` | — | — | — |
| `observation_started_at` | `observation_started_at` | `DateTime` | — | — | — |
| `observation_window_ends_at` | `observation_window_ends_at` | `DateTime` | — | — | — |
| `observation_completed_at` | `observation_completed_at` | `DateTime` | — | — | — |
| `maximum_task_expires_at` | `maximum_task_expires_at` | `DateTime` | — | — | — |
| `irreversible_cleanup_at` | `irreversible_cleanup_at` | `DateTime` | — | — | — |
| `product_routes_enabled` | `product_routes_enabled` | `sa.Boolean` | 非空；默认 `False`（Python 端）；数据库端默认 `sa.text("false")` | — | — |
| `capability_v2_enabled` | `capability_v2_enabled` | `sa.Boolean` | 非空；默认 `False`（Python 端）；数据库端默认 `sa.text("false")` | — | — |
| `integrated_mode_enabled` | `integrated_mode_enabled` | `sa.Boolean` | 非空；默认 `False`（Python 端）；数据库端默认 `sa.text("false")` | — | — |
| `legacy_acl_read_only` | `legacy_acl_read_only` | `sa.Boolean` | 非空；默认 `False`（Python 端）；数据库端默认 `sa.text("false")` | — | — |
| `smoke_results` | `smoke_results` | `sa.JSON` | — | — | — |
| `legacy_dependency_report` | `legacy_dependency_report` | `sa.JSON` | — | — | — |
| `legacy_dependency_checked_at` | `legacy_dependency_checked_at` | `DateTime` | — | — | — |
| `legacy_dependency_ready` | `legacy_dependency_ready` | `sa.Boolean` | 非空；默认 `False`（Python 端）；数据库端默认 `sa.text("false")` | — | — |
| `cas_version` | `cas_version` | `sa.BigInteger` | 非空；默认 `0`（Python 端）；数据库端默认 `sa.text("0")`；检查 `cas_version >= 0`（`kfs_workspace_cutover_cas_version_ck`） | — | — |

索引明细：

- `kfs_workspace_cutover_ledger_tenant_id_uq`：唯一约束；列：`tenant_id`、`id`。
- `kfs_workspace_cutover_ledger_phase_updated_idx`：列：`phase`、`updated_at`。

## knowledge_agent_clients

来源：`api/models/knowledge_agent.py:22-48`（模型类 `KnowledgeAgentClient`），9 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`knowledge_agent_client_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `client_id` | `client_id` | `LongText` | 非空 | — | — |
| `client_id_hash` | `client_id_hash` | `sa.String(64)` | 非空；唯一（`knowledge_agent_client_id_hash_uq`） | — | — |
| `kind` | `kind` | `sa.String(16)` | 非空；检查 `kind IN ('cimd', 'dcr')`（`knowledge_agent_client_kind_ck`） | — | — |
| `name` | `name` | `sa.String(255)` | 非空 | — | — |
| `redirect_uris` | `redirect_uris` | `AdjustedJSON` | 非空 | — | — |
| `metadata_fetched_at` | `metadata_fetched_at` | `sa.DateTime(timezone=True)` | — | — | — |
| `last_used_at` | `last_used_at` | `sa.DateTime(timezone=True)` | — | — | — |
| `created_at` | `created_at` | `sa.DateTime(timezone=True)` | 非空；数据库端默认 `func.now()` | — | — |

## knowledge_agent_grants

来源：`api/models/knowledge_agent.py:51-81`（模型类 `KnowledgeAgentGrant`），12 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`knowledge_agent_grant_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `knowledge_agent_grant_account_idx`（复合） `knowledge_agent_grant_tenant_idx` | — |
| `account_id` | `account_id` | `StringUUID` | 非空；外键 → `accounts.id`（knowledge_agent_grant_account_fk），ondelete CASCADE | `knowledge_agent_grant_account_idx`（复合） | — |
| `kind` | `kind` | `sa.String(16)` | 非空；检查 `kind IN ('oauth', 'personal')`（`knowledge_agent_grant_kind_ck`） | — | — |
| `name` | `name` | `sa.String(255)` | 非空 | — | — |
| `scope` | `scope` | `sa.String(64)` | 非空 | — | — |
| `client_ref` | `client_ref` | `StringUUID` | — | — | — |
| `expires_at` | `expires_at` | `sa.DateTime(timezone=True)` | — | — | — |
| `revoked_at` | `revoked_at` | `sa.DateTime(timezone=True)` | — | — | — |
| `last_used_at` | `last_used_at` | `sa.DateTime(timezone=True)` | — | — | — |
| `token_hint` | `token_hint` | `sa.String(8)` | — | — | — |
| `created_at` | `created_at` | `sa.DateTime(timezone=True)` | 非空；数据库端默认 `func.now()` | — | — |

索引明细：

- `knowledge_agent_grant_account_idx`：列：`account_id`、`tenant_id`。

## knowledge_agent_grant_spaces

来源：`api/models/knowledge_agent.py:84-97`（模型类 `KnowledgeAgentGrantSpace`），3 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `grant_id` | `grant_id` | `StringUUID` | 主键（`knowledge_agent_grant_space_pkey`）；非空；外键 → `knowledge_agent_grants.id`（knowledge_agent_grant_space_grant_fk），ondelete CASCADE | — | — |
| `control_space_id` | `control_space_id` | `StringUUID` | 主键（`knowledge_agent_grant_space_pkey`）；非空 | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | — | — |

## knowledge_agent_refresh_tokens

来源：`api/models/knowledge_agent.py:100-125`（模型类 `KnowledgeAgentRefreshToken`），6 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`knowledge_agent_refresh_token_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `grant_id` | `grant_id` | `StringUUID` | 非空；外键 → `knowledge_agent_grants.id`（knowledge_agent_refresh_token_grant_fk），ondelete CASCADE | `knowledge_agent_refresh_token_grant_idx` | — |
| `token_hash` | `token_hash` | `sa.String(64)` | 非空；唯一（`knowledge_agent_refresh_token_hash_uq`） | — | — |
| `expires_at` | `expires_at` | `sa.DateTime(timezone=True)` | 非空 | — | — |
| `rotated_at` | `rotated_at` | `sa.DateTime(timezone=True)` | — | — | — |
| `created_at` | `created_at` | `sa.DateTime(timezone=True)` | 非空；数据库端默认 `func.now()` | — | — |

## knowledge_agent_workspace_settings

来源：`api/models/knowledge_agent.py:128-143`（模型类 `KnowledgeAgentWorkspaceSetting`），4 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `tenant_id` | `tenant_id` | `StringUUID` | 主键（`knowledge_agent_workspace_setting_pkey`）；非空 | — | — |
| `enabled` | `enabled` | `sa.Boolean` | 非空；默认 `True`（Python 端）；数据库端默认 `sa.text("true")` | — | — |
| `updated_by_account_id` | `updated_by_account_id` | `StringUUID` | — | — | — |
| `updated_at` | `updated_at` | `sa.DateTime(timezone=True)` | 非空；数据库端默认 `func.now()`；更新时刷新 `func.now()` | — | — |

## 来源

- [1] [oss] langgenius/dify（修改版 Apache 2.0：附加多租户运营与 LOGO 条款，其余遵循 Apache 2.0）commit `c352bd2` 的 `api/models/`：各表的「来源」行给出模型类定义所在的文件与行号。列继承：`id`、`created_at`、`updated_at` 三列可继承自 DefaultFieldsMixin（`api/models/base.py:27-53`）、DefaultFieldsDCMixin（`api/models/base.py:60-90`）、AgentDefaultFieldsDCMixin（`api/models/agent.py:155-180`），继承它们的表在表注里写明。 可空性、默认值语义按 SQLAlchemy 2.0.49（`api/uv.lock` 锁定）的 `orm/properties.py` 移植，类型方言映射在 `api/models/types.py`，约束命名约定在 `api/models/engine.py`。
