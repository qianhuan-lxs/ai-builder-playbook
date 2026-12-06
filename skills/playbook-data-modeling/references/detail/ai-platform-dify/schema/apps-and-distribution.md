# dify 表结构：应用与分发

> 表由 SQLAlchemy 2.0 声明式模型定义（api/models/*.py 的 mapped_column），本文件逐列照录模型声明，由 `scripts/extract/ai-platform-dify.mjs` 从源码提取，不做概括；生产库的实际结构由 Alembic 迁移链演进，与模型的列级差异由提取脚本的交叉校验报告。 [1]

> 基线：langgenius/dify @ c352bd2（修改版 Apache 2.0；GitHub tarball 只读快照）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

本子域 16 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列名与字段名**：列名默认等于模型类里的 Python 属性名；个别列显式改名（私有属性映射公开列，如 `_features` → `features`），「Python 字段」列照录属性名。
- **类型**：照录 `mapped_column(...)` 的类型实参写法。自定义类型是 api/models/types.py 里的 TypeDecorator，方言映射照录自它的 `load_dialect_impl`：`StringUUID` 在 PostgreSQL 建为 `UUID`、其余库 `CHAR(36)`；`LongText` 建为 `TEXT`（MySQL `LONGTEXT`）；`EnumText(枚举, length=N)` 建为 `VARCHAR(N)`，不传 length 时取 `max(最长枚举值长度, 20)`；`AdjustedJSON` 在 PostgreSQL 建为 `JSONB`、其余库 `JSON`；`FrozenPydanticModelColumn` 建为 `TEXT`（MySQL `LONGTEXT`）。
- **可空性**：SQLAlchemy 2.0 由注解决定——`Mapped[str | None]` 可空，`Mapped[str]`、`Mapped[Any]` 非空（锁定的 SQLAlchemy 2.0.49 orm/properties.py：`nullable = includes_none(annotation)`），显式 `nullable=` 实参覆盖两者；「非空」按生效结果写。未写类型实参的列按注解推导类型，本项目仅两处 `Mapped[int]` → `Integer`，在类型格标注。
- **约束与默认值**：主键、唯一约束的名称照录 `__table_args__`；未显式命名的按 api/models/engine.py 的命名约定派生（`uq_<表>_<首列>_key`、`<表>_pkey`）。默认值区分两端：Python 端（`insert_default` / 非 None 的 `default` / `default_factory`，构造或 insert 时应用）写「默认 `表达式`（Python 端）」；数据库端（`server_default`，进 DDL）写「数据库端默认 `表达式`」；`default=None` 只做 dataclass 占位，不产生默认。「更新时刷新」是 `onupdate=`，UPDATE 时执行，不进 DDL。
- **索引**：来自 `__table_args__` 的 `sa.Index` / `Index` / `adjusted_json_index(...)`（后者仅在 PostgreSQL 生成 GIN，其他方言该索引为 None）。未显式命名的索引按 api/models/engine.py 的命名约定派生为 `表_列0_列N_idx`（只有纯列参与命名，`sa.desc(...)` 之类的表达式列不参与，SQLAlchemy 2.0.49 sql/naming.py 的 `column_0_N_name` 取 `const.columns` 的名字）；唯一约束由唯一索引支撑，成员列在「索引」格标出；复合、带条件（`postgresql_where`）的在「索引明细」展开。模型里的 relationship() 不建列，在表尾单独列出。

## apps

来源：`api/models/model.py:420-472`（模型类 `App`），26 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `app_tenant_id_idx` `app_tenant_maintainer_idx`（复合） | — |
| `name` | `name` | `String(255)` | 非空 | — | — |
| `mode` | `mode` | `EnumText(AppMode, length=255)` | 非空 | — | — |
| `enable_site` | `enable_site` | `sa.Boolean` | 非空 | — | — |
| `enable_api` | `enable_api` | `sa.Boolean` | 非空 | — | — |
| `id` | `id` | `StringUUID` | 主键（`app_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `description` | `description` | `LongText` | 非空；默认 `sa.text("''")`（Python 端）；默认 `""`（Python 端） | — | — |
| `icon_type` | `icon_type` | `EnumText(IconType, length=255)` | — | — | — |
| `icon` | `icon` | `String(255)` | — | — | — |
| `icon_background` | `icon_background` | `String(255)` | — | — | — |
| `app_model_config_id` | `app_model_config_id` | `StringUUID` | — | — | — |
| `workflow_id` | `workflow_id` | `StringUUID` | — | — | — |
| `status` | `status` | `EnumText(AppStatus, length=255)` | 非空；默认 `AppStatus.NORMAL`（Python 端） | — | — |
| `api_rpm` | `api_rpm` | `sa.Integer` | 非空；默认 `0`（Python 端）；数据库端默认 `sa.text("0")` | — | — |
| `api_rph` | `api_rph` | `sa.Integer` | 非空；默认 `0`（Python 端）；数据库端默认 `sa.text("0")` | — | — |
| `is_demo` | `is_demo` | `sa.Boolean` | 非空；默认 `False`（Python 端）；数据库端默认 `sa.false()` | — | — |
| `is_public` | `is_public` | `sa.Boolean` | 非空；默认 `False`（Python 端）；数据库端默认 `sa.false()` | — | — |
| `is_universal` | `is_universal` | `sa.Boolean` | 非空；默认 `False`（Python 端）；数据库端默认 `sa.false()` | — | — |
| `tracing` | `tracing` | `LongText` | — | — | — |
| `max_active_requests` | `max_active_requests` | `:Mapped[int\|None（注解推导）` | — | — | — |
| `created_by` | `created_by` | `StringUUID` | — | — | — |
| `maintainer` | `maintainer` | `StringUUID` | — | `app_tenant_maintainer_idx`（复合） | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_by` | `updated_by` | `StringUUID` | — | — | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `use_icon_as_answer_icon` | `use_icon_as_answer_icon` | `sa.Boolean` | 非空；默认 `False`（Python 端）；数据库端默认 `sa.false()` | — | — |

索引明细：

- `app_tenant_maintainer_idx`：列：`tenant_id`、`maintainer`。

## app_model_configs

来源：`api/models/model.py:744-789`（模型类 `AppModelConfig`），28 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`app_model_config_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `app_app_id_idx` | — |
| `provider` | `provider` | `String(255)` | — | — | — |
| `model_id` | `model_id` | `String(255)` | — | — | — |
| `configs` | `configs` | `sa.JSON` | — | — | — |
| `created_by` | `created_by` | `StringUUID` | — | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_by` | `updated_by` | `StringUUID` | — | — | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `opening_statement` | `opening_statement` | `LongText` | — | — | — |
| `suggested_questions` | `suggested_questions` | `LongText` | — | — | — |
| `suggested_questions_after_answer` | `suggested_questions_after_answer` | `LongText` | — | — | — |
| `speech_to_text` | `speech_to_text` | `LongText` | — | — | — |
| `text_to_speech` | `text_to_speech` | `LongText` | — | — | — |
| `more_like_this` | `more_like_this` | `LongText` | — | — | — |
| `model` | `model` | `LongText` | — | — | — |
| `user_input_form` | `user_input_form` | `LongText` | — | — | — |
| `dataset_query_variable` | `dataset_query_variable` | `String(255)` | — | — | — |
| `pre_prompt` | `pre_prompt` | `LongText` | — | — | — |
| `agent_mode` | `agent_mode` | `LongText` | — | — | — |
| `sensitive_word_avoidance` | `sensitive_word_avoidance` | `LongText` | — | — | — |
| `retriever_resource` | `retriever_resource` | `LongText` | — | — | — |
| `prompt_type` | `prompt_type` | `EnumText(PromptType, length=255)` | 非空；默认 `PromptType.SIMPLE`（Python 端） | — | — |
| `chat_prompt_config` | `chat_prompt_config` | `LongText` | — | — | — |
| `completion_prompt_config` | `completion_prompt_config` | `LongText` | — | — | — |
| `dataset_configs` | `dataset_configs` | `LongText` | — | — | — |
| `external_data_tools` | `external_data_tools` | `LongText` | — | — | — |
| `file_upload` | `file_upload` | `LongText` | — | — | — |

## app_stars

来源：`api/models/model.py:716-737`（模型类 `AppStar`），5 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `app_star_tenant_account_app_unique`（唯一，复合） `app_star_tenant_account_idx`（复合） | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `app_star_tenant_account_app_unique`（唯一，复合） `app_star_app_idx` | — |
| `account_id` | `account_id` | `StringUUID` | 非空 | `app_star_tenant_account_app_unique`（唯一，复合） `app_star_tenant_account_idx`（复合） | — |
| `id` | `id` | `StringUUID` | 主键（`app_star_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |

索引明细：

- `app_star_tenant_account_app_unique`：唯一约束；列：`tenant_id`、`account_id`、`app_id`。
- `app_star_tenant_account_idx`：列：`tenant_id`、`account_id`。

## app_connections

来源：`api/models/end_user_connection.py:182-216`（模型类 `AppConnection`），10 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。 复合外键 app_connection_scope_fkey：(connection_id, tenant_id, provider) → (end_user_connections.id, end_user_connections.tenant_id, end_user_connections.provider)，ondelete CASCADE。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`app_connections_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空；复合外键 → `end_user_connections.tenant_id`（`app_connection_scope_fkey`），ondelete CASCADE | — | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `app_connection_selection_key`（唯一，复合） | — |
| `workflow_id` | `workflow_id` | `StringUUID` | 非空 | — | — |
| `node_id` | `node_id` | `sa.String(255)` | 非空；检查 `sa.func.char_length(sa.column("node_id")).between(1, 255)`（`app_connection_node_id_check`） | `app_connection_selection_key`（唯一，复合） | — |
| `end_user_id` | `end_user_id` | `StringUUID` | 非空 | `app_connection_selection_key`（唯一，复合） | — |
| `provider` | `provider` | `sa.String(255)` | 非空；复合外键 → `end_user_connections.provider`（`app_connection_scope_fkey`），ondelete CASCADE | — | — |
| `connection_id` | `connection_id` | `StringUUID` | 非空；复合外键 → `end_user_connections.id`（`app_connection_scope_fkey`），ondelete CASCADE | `app_connection_connection_idx` | — |

索引明细：

- `app_connection_selection_key`：唯一约束；列：`app_id`、`end_user_id`、`node_id`。

## app_dataset_joins

来源：`api/models/dataset.py:645-664`（模型类 `AppDatasetJoin`），4 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`app_dataset_join_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `app_dataset_join_app_dataset_idx`（复合） | — |
| `dataset_id` | `dataset_id` | `StringUUID` | 非空 | `app_dataset_join_app_dataset_idx`（复合） | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `sa.func.current_timestamp()` | — | — |

索引明细：

- `app_dataset_join_app_dataset_idx`：列：`dataset_id`、`app_id`。

## app_knowledge_fs_space_joins

来源：`api/models/knowledge_fs.py:493-531`（模型类 `AppKnowledgeFSSpaceJoin`），12 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。 复合外键 app_kfs_space_join_space_fk：(tenant_id, control_space_id) → (knowledge_fs_control_spaces.tenant_id, knowledge_fs_control_spaces.id)，ondelete RESTRICT。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`app_kfs_space_join_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空；复合外键 → `knowledge_fs_control_spaces.tenant_id`（`app_kfs_space_join_space_fk`），ondelete RESTRICT | `app_kfs_space_join_identity_uq`（唯一，复合） `app_kfs_space_join_app_status_idx`（复合） | — |
| `control_space_id` | `control_space_id` | `StringUUID` | 非空；复合外键 → `knowledge_fs_control_spaces.id`（`app_kfs_space_join_space_fk`），ondelete RESTRICT | `app_kfs_space_join_identity_uq`（唯一，复合） | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `app_kfs_space_join_identity_uq`（唯一，复合） `app_kfs_space_join_app_status_idx`（复合） | — |
| `join_type` | `join_type` | `EnumText(KnowledgeFSAppSpaceJoinType, length=32)` | 非空 | `app_kfs_space_join_identity_uq`（唯一，复合） | — |
| `status` | `status` | `EnumText(KnowledgeFSAppSpaceJoinStatus, length=32)` | 非空；默认 `KnowledgeFSAppSpaceJoinStatus.ACTIVE`（Python 端）；数据库端默认 `sa.text("'active'")` | `app_kfs_space_join_app_status_idx`（复合） | — |
| `revision` | `revision` | `sa.BigInteger` | 非空；默认 `0`（Python 端）；数据库端默认 `sa.text("0")`；检查 `revision >= 0`（`app_kfs_space_join_revision_ck`） | — | — |
| `created_by_account_id` | `created_by_account_id` | `StringUUID` | — | — | — |
| `revoked_at` | `revoked_at` | `DateTime` | — | — | — |
| `revoked_by_account_id` | `revoked_by_account_id` | `StringUUID` | — | — | — |

索引明细：

- `app_kfs_space_join_identity_uq`：唯一约束；列：`tenant_id`、`app_id`、`control_space_id`、`join_type`。
- `app_kfs_space_join_app_status_idx`：列：`tenant_id`、`app_id`、`status`。

## app_mcp_servers

来源：`api/models/model.py:2088-2116`（模型类 `AppMCPServer`），10 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`app_mcp_server_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `unique_app_mcp_server_tenant_app_id`（唯一，复合） | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `unique_app_mcp_server_tenant_app_id`（唯一，复合） | — |
| `name` | `name` | `String(255)` | 非空 | — | — |
| `description` | `description` | `String(255)` | 非空 | — | — |
| `server_code` | `server_code` | `String(255)` | 非空；唯一（`unique_app_mcp_server_server_code`） | — | — |
| `status` | `status` | `String(255)` | 非空；数据库端默认 `sa.text("'normal'")` | — | — |
| `parameters` | `parameters` | `LongText` | 非空 | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

索引明细：

- `unique_app_mcp_server_tenant_app_id`：唯一约束；列：`tenant_id`、`app_id`。

## installed_apps

来源：`api/models/model.py:995-1015`（模型类 `InstalledApp`），8 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`installed_app_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `installed_app_tenant_id_idx` `unique_tenant_app`（唯一，复合） | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `installed_app_app_id_idx` `unique_tenant_app`（唯一，复合） | — |
| `app_owner_tenant_id` | `app_owner_tenant_id` | `StringUUID` | 非空 | — | — |
| `position` | `position` | `sa.Integer` | 非空；默认 `0`（Python 端） | — | — |
| `is_pinned` | `is_pinned` | `sa.Boolean` | 非空；默认 `False`（Python 端） | — | — |
| `last_used_at` | `last_used_at` | `sa.DateTime` | — | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |

索引明细：

- `unique_tenant_app`：唯一约束；列：`tenant_id`、`app_id`。

## installed_app_connection_configurations

来源：`api/models/installed_app_connection.py:10-23`（模型类 `InstalledAppConnectionConfiguration`），10 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`installed_app_connection_configurations_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `installed_connection_app_idx`（复合） | — |
| `installed_app_id` | `installed_app_id` | `StringUUID` | 非空 | `installed_connection_owner_key`（唯一，复合） | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `installed_connection_app_idx`（复合） | — |
| `account_id` | `account_id` | `StringUUID` | 非空 | `installed_connection_owner_key`（唯一，复合） | — |
| `scope_id` | `scope_id` | `sa.String(36)` | 非空 | `installed_connection_owner_key`（唯一，复合） | — |
| `connection_revision` | `connection_revision` | `StringUUID` | 非空 | — | — |
| `connections` | `connections` | `LongText` | 非空 | — | — |

索引明细：

- `installed_connection_owner_key`：唯一约束；列：`installed_app_id`、`account_id`、`scope_id`。
- `installed_connection_app_idx`：列：`tenant_id`、`app_id`。

## recommended_apps

来源：`api/models/model.py:948-989`（模型类 `RecommendedApp`），16 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`recommended_app_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `recommended_app_app_id_idx` | — |
| `description` | `description` | `sa.JSON` | 非空 | — | — |
| `copyright` | `copyright` | `String(255)` | 非空 | — | — |
| `privacy_policy` | `privacy_policy` | `String(255)` | 非空 | — | — |
| `category` | `category` | `String(255)` | 非空 | — | — |
| `categories` | `categories` | `sa.JSON` | — | — | — |
| `custom_disclaimer` | `custom_disclaimer` | `LongText` | 非空；默认 `""`（Python 端） | — | — |
| `position` | `position` | `sa.Integer` | 非空；默认 `0`（Python 端） | — | — |
| `is_listed` | `is_listed` | `sa.Boolean` | 非空；默认 `True`（Python 端） | `recommended_app_is_listed_idx`（复合） | — |
| `is_learn_dify` | `is_learn_dify` | `sa.Boolean` | 非空；默认 `False`（Python 端） | — | — |
| `is_cloud_only` | `is_cloud_only` | `sa.Boolean` | 非空；默认 `False`（Python 端） | — | — |
| `install_count` | `install_count` | `sa.Integer` | 非空；默认 `0`（Python 端） | — | — |
| `language` | `language` | `String(255)` | 非空；默认 `"en-US"`（Python 端） | `recommended_app_is_listed_idx`（复合） | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

索引明细：

- `recommended_app_is_listed_idx`：列：`is_listed`、`language`。

## trial_apps

来源：`api/models/model.py:1024-1041`（模型类 `TrialApp`），5 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`trial_app_pkey`）；非空；默认 `gen_uuidv4_string`（Python 端） | — | — |
| `app_id` | `app_id` | `StringUUID` | 非空；唯一（`unique_trail_app_id`） | `trial_app_app_id_idx` | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `trial_app_tenant_id_idx` | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `trial_limit` | `trial_limit` | `sa.Integer` | 非空；默认 `3`（Python 端） | — | — |

## sites

来源：`api/models/model.py:2134-2188`（模型类 `Site`），25 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `app_id` | `app_id` | `StringUUID` | 非空 | `site_app_id_idx` | — |
| `title` | `title` | `String(255)` | 非空 | — | — |
| `default_language` | `default_language` | `String(255)` | 非空 | — | — |
| `customize_token_strategy` | `customize_token_strategy` | `EnumText(CustomizeTokenStrategy, length=255)` | 非空 | — | — |
| `id` | `id` | `StringUUID` | 主键（`site_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `icon_type` | `icon_type` | `EnumText(IconType, length=255)` | — | — | — |
| `icon` | `icon` | `String(255)` | — | — | — |
| `icon_background` | `icon_background` | `String(255)` | — | — | — |
| `description` | `description` | `LongText` | — | — | — |
| `copyright` | `copyright` | `String(255)` | — | — | — |
| `privacy_policy` | `privacy_policy` | `String(255)` | — | — | — |
| `input_placeholder` | `input_placeholder` | `String(255)` | — | — | — |
| `created_by` | `created_by` | `StringUUID` | — | — | — |
| `updated_by` | `updated_by` | `StringUUID` | — | — | — |
| `code` | `code` | `String(255)` | — | `site_code_idx`（复合） | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `customize_domain` | `customize_domain` | `String(255)` | — | — | — |
| `chat_color_theme` | `chat_color_theme` | `String(255)` | — | — | — |
| `prompt_public` | `prompt_public` | `sa.Boolean` | 非空；默认 `False`（Python 端） | — | — |
| `chat_color_theme_inverted` | `chat_color_theme_inverted` | `sa.Boolean` | 非空；默认 `False`（Python 端） | — | — |
| `show_workflow_steps` | `show_workflow_steps` | `sa.Boolean` | 非空；默认 `True`（Python 端） | — | — |
| `use_icon_as_answer_icon` | `use_icon_as_answer_icon` | `sa.Boolean` | 非空；默认 `False`（Python 端） | — | — |
| `custom_disclaimer` | `custom_disclaimer` | `LongText` | 非空；默认 `""`（Python 端） | — | — |
| `status` | `status` | `EnumText(AppStatus, length=255)` | 非空；默认 `AppStatus.NORMAL`（Python 端） | `site_code_idx`（复合） | — |

索引明细：

- `site_code_idx`：列：`code`、`status`。

## exporle_banners

来源：`api/models/model.py:1072-1089`（模型类 `ExporleBanner`），7 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`exporler_banner_pkey`）；非空；默认 `gen_uuidv4_string`（Python 端） | — | — |
| `content` | `content` | `sa.JSON` | 非空 | — | — |
| `link` | `link` | `String(255)` | 非空 | — | — |
| `sort` | `sort` | `sa.Integer` | 非空 | — | — |
| `status` | `status` | `EnumText(BannerStatus, length=255)` | 非空；默认 `BannerStatus.ENABLED`（Python 端） | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `language` | `language` | `String(255)` | 非空；默认 `"en-US"`（Python 端） | — | — |

## tags

来源：`api/models/model.py:2586-2605`（模型类 `Tag`），6 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`tag_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | — | — | — |
| `type` | `type` | `EnumText(TagType, length=16)` | 非空 | `tag_type_idx` | — |
| `name` | `name` | `String(255)` | 非空 | `tag_name_idx` | — |
| `created_by` | `created_by` | `StringUUID` | 非空 | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |

## tag_bindings

来源：`api/models/model.py:2608-2625`（模型类 `TagBinding`），6 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`tag_binding_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | — | — | — |
| `tag_id` | `tag_id` | `StringUUID` | — | `tag_bind_tag_id_idx` | — |
| `target_id` | `target_id` | `StringUUID` | — | `tag_bind_target_id_idx` | — |
| `created_by` | `created_by` | `StringUUID` | 非空 | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |

## api_based_extensions

来源：`api/models/api_based_extension.py:20-36`（模型类 `APIBasedExtension`），6 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`api_based_extension_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `api_based_extension_tenant_idx` | — |
| `name` | `name` | `String(255)` | 非空 | — | — |
| `api_endpoint` | `api_endpoint` | `String(255)` | 非空 | — | — |
| `api_key` | `api_key` | `LongText` | 非空 | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |

## 来源

- [1] [oss] langgenius/dify（修改版 Apache 2.0：附加多租户运营与 LOGO 条款，其余遵循 Apache 2.0）commit `c352bd2` 的 `api/models/`：各表的「来源」行给出模型类定义所在的文件与行号。列继承：`id`、`created_at`、`updated_at` 三列可继承自 DefaultFieldsMixin（`api/models/base.py:27-53`）、DefaultFieldsDCMixin（`api/models/base.py:60-90`）、AgentDefaultFieldsDCMixin（`api/models/agent.py:155-180`），继承它们的表在表注里写明。 可空性、默认值语义按 SQLAlchemy 2.0.49（`api/uv.lock` 锁定）的 `orm/properties.py` 移植，类型方言映射在 `api/models/types.py`，约束命名约定在 `api/models/engine.py`。
