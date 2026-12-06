# dify 表结构：对话与消息

> 表由 SQLAlchemy 2.0 声明式模型定义（api/models/*.py 的 mapped_column），本文件逐列照录模型声明，由 `scripts/extract/ai-platform-dify.mjs` 从源码提取，不做概括；生产库的实际结构由 Alembic 迁移链演进，与模型的列级差异由提取脚本的交叉校验报告。 [1]

> 基线：langgenius/dify @ c352bd2（修改版 Apache 2.0；GitHub tarball 只读快照）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

本子域 14 张表。读法与取舍见 [conversation-message](../conversation-message.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列名与字段名**：列名默认等于模型类里的 Python 属性名；个别列显式改名（私有属性映射公开列，如 `_features` → `features`），「Python 字段」列照录属性名。
- **类型**：照录 `mapped_column(...)` 的类型实参写法。自定义类型是 api/models/types.py 里的 TypeDecorator，方言映射照录自它的 `load_dialect_impl`：`StringUUID` 在 PostgreSQL 建为 `UUID`、其余库 `CHAR(36)`；`LongText` 建为 `TEXT`（MySQL `LONGTEXT`）；`EnumText(枚举, length=N)` 建为 `VARCHAR(N)`，不传 length 时取 `max(最长枚举值长度, 20)`；`AdjustedJSON` 在 PostgreSQL 建为 `JSONB`、其余库 `JSON`；`FrozenPydanticModelColumn` 建为 `TEXT`（MySQL `LONGTEXT`）。
- **可空性**：SQLAlchemy 2.0 由注解决定——`Mapped[str | None]` 可空，`Mapped[str]`、`Mapped[Any]` 非空（锁定的 SQLAlchemy 2.0.49 orm/properties.py：`nullable = includes_none(annotation)`），显式 `nullable=` 实参覆盖两者；「非空」按生效结果写。未写类型实参的列按注解推导类型，本项目仅两处 `Mapped[int]` → `Integer`，在类型格标注。
- **约束与默认值**：主键、唯一约束的名称照录 `__table_args__`；未显式命名的按 api/models/engine.py 的命名约定派生（`uq_<表>_<首列>_key`、`<表>_pkey`）。默认值区分两端：Python 端（`insert_default` / 非 None 的 `default` / `default_factory`，构造或 insert 时应用）写「默认 `表达式`（Python 端）」；数据库端（`server_default`，进 DDL）写「数据库端默认 `表达式`」；`default=None` 只做 dataclass 占位，不产生默认。「更新时刷新」是 `onupdate=`，UPDATE 时执行，不进 DDL。
- **索引**：来自 `__table_args__` 的 `sa.Index` / `Index` / `adjusted_json_index(...)`（后者仅在 PostgreSQL 生成 GIN，其他方言该索引为 None）。未显式命名的索引按 api/models/engine.py 的命名约定派生为 `表_列0_列N_idx`（只有纯列参与命名，`sa.desc(...)` 之类的表达式列不参与，SQLAlchemy 2.0.49 sql/naming.py 的 `column_0_N_name` 取 `const.columns` 的名字）；唯一约束由唯一索引支撑，成员列在「索引」格标出；复合、带条件（`postgresql_where`）的在「索引明细」展开。模型里的 relationship() 不建列，在表尾单独列出。

## conversations

来源：`api/models/model.py:1126-1217`（模型类 `Conversation`），25 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `app_id` | `app_id` | `StringUUID` | 非空 | `conversation_app_from_user_idx`（复合） `conversation_app_created_at_idx`（带条件） `conversation_app_updated_at_idx`（带条件） | — |
| `mode` | `mode` | `EnumText(AppMode, length=255)` | 非空 | — | — |
| `name` | `name` | `String(255)` | 非空 | — | — |
| `from_source` | `from_source` | `EnumText(ConversationFromSource, length=255)` | 非空 | `conversation_app_from_user_idx`（复合） | — |
| `id` | `id` | `StringUUID` | 主键（`conversation_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `inputs` | `_inputs` | `sa.JSON` | 非空；默认 `dict`（Python 端） | — | — |
| `app_model_config_id` | `app_model_config_id` | `StringUUID` | — | — | — |
| `agent_workspace_binding_id` | `agent_workspace_binding_id` | `StringUUID` | — | — | — |
| `model_provider` | `model_provider` | `String(255)` | — | — | — |
| `override_model_configs` | `override_model_configs` | `LongText` | — | — | — |
| `model_id` | `model_id` | `String(255)` | — | — | — |
| `summary` | `summary` | `LongText` | — | — | — |
| `introduction` | `introduction` | `LongText` | — | — | — |
| `system_instruction` | `system_instruction` | `LongText` | — | — | — |
| `system_instruction_tokens` | `system_instruction_tokens` | `sa.Integer` | 非空；默认 `0`（Python 端）；数据库端默认 `sa.text("0")` | — | — |
| `status` | `status` | `EnumText(ConversationStatus, length=255)` | 非空；默认 `ConversationStatus.NORMAL`（Python 端） | — | — |
| `invoke_from` | `invoke_from` | `EnumText(InvokeFrom, length=255)` | — | — | — |
| `from_end_user_id` | `from_end_user_id` | `StringUUID` | — | `conversation_app_from_user_idx`（复合） | — |
| `from_account_id` | `from_account_id` | `StringUUID` | — | — | — |
| `read_at` | `read_at` | `sa.DateTime` | — | — | — |
| `read_account_id` | `read_account_id` | `StringUUID` | — | — | — |
| `dialogue_count` | `dialogue_count` | `:Mapped[int（注解推导）` | 非空；默认 `0`（Python 端） | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | `conversation_is_deleted_updated_at_idx`（复合，带条件） | — |
| `is_deleted` | `is_deleted` | `sa.Boolean` | 非空；默认 `False`（Python 端）；数据库端默认 `sa.false()` | `conversation_is_deleted_updated_at_idx`（复合，带条件） | — |

索引明细：

- `conversation_app_from_user_idx`：列：`app_id`、`from_source`、`from_end_user_id`。
- `conversation_app_created_at_idx`：表达式列：`sa.text("created_at DESC")`；条件：`is_deleted IS false`。
- `conversation_app_updated_at_idx`：表达式列：`sa.text("updated_at DESC")`；条件：`is_deleted IS false`。
- `conversation_is_deleted_updated_at_idx`：列：`is_deleted`、`updated_at`；条件：`is_deleted IS true`。

## messages

来源：`api/models/model.py:1474-1545`（模型类 `Message`），32 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `app_id` | `app_id` | `StringUUID` | 非空 | `message_app_id_idx`（复合） `message_end_user_idx`（复合） `message_account_idx`（复合） `message_app_workflow_run_idx`（复合） | — |
| `conversation_id` | `conversation_id` | `StringUUID` | 非空；外键 → `conversations.id` | `message_conversation_id_idx` `message_workflow_run_id_idx`（复合） `message_app_workflow_run_idx`（复合） | — |
| `query` | `query` | `LongText` | 非空 | — | — |
| `message` | `message` | `sa.JSON` | 非空 | — | — |
| `answer` | `answer` | `LongText` | 非空 | — | — |
| `from_source` | `from_source` | `EnumText(ConversationFromSource, length=255)` | 非空 | `message_end_user_idx`（复合） `message_account_idx`（复合） | — |
| `id` | `id` | `StringUUID` | 主键（`message_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | `message_created_at_id_idx`（复合） | — |
| `inputs` | `_inputs` | `sa.JSON` | 非空；默认 `dict`（Python 端） | — | — |
| `model_provider` | `model_provider` | `String(255)` | — | — | — |
| `model_id` | `model_id` | `String(255)` | — | — | — |
| `override_model_configs` | `override_model_configs` | `LongText` | — | — | — |
| `message_tokens` | `message_tokens` | `sa.Integer` | 非空；默认 `0`（Python 端）；数据库端默认 `sa.text("0")` | — | — |
| `message_unit_price` | `message_unit_price` | `sa.Numeric(10, 4)` | 非空；默认 `Decimal(0)`（Python 端） | — | — |
| `message_price_unit` | `message_price_unit` | `sa.Numeric(10, 7)` | 非空；默认 `Decimal("0.001")`（Python 端）；数据库端默认 `sa.text("0.001")` | — | — |
| `answer_tokens` | `answer_tokens` | `sa.Integer` | 非空；默认 `0`（Python 端）；数据库端默认 `sa.text("0")` | — | — |
| `answer_unit_price` | `answer_unit_price` | `sa.Numeric(10, 4)` | 非空；默认 `Decimal(0)`（Python 端） | — | — |
| `answer_price_unit` | `answer_price_unit` | `sa.Numeric(10, 7)` | 非空；默认 `Decimal("0.001")`（Python 端）；数据库端默认 `sa.text("0.001")` | — | — |
| `parent_message_id` | `parent_message_id` | `StringUUID` | — | — | — |
| `provider_response_latency` | `provider_response_latency` | `sa.Float` | 非空；默认 `0`（Python 端）；数据库端默认 `sa.text("0")` | — | — |
| `total_price` | `total_price` | `sa.Numeric(10, 7)` | — | — | — |
| `currency` | `currency` | `String(255)` | 非空；默认 `"USD"`（Python 端） | — | — |
| `status` | `status` | `EnumText(MessageStatus, length=255)` | 非空；默认 `MessageStatus.NORMAL`（Python 端） | — | — |
| `error` | `error` | `LongText` | — | — | — |
| `message_metadata` | `message_metadata` | `LongText` | — | — | — |
| `invoke_from` | `invoke_from` | `EnumText(InvokeFrom, length=255)` | — | — | — |
| `from_end_user_id` | `from_end_user_id` | `StringUUID` | — | `message_end_user_idx`（复合） | — |
| `from_account_id` | `from_account_id` | `StringUUID` | — | `message_account_idx`（复合） | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | `message_app_id_idx`（复合） `message_created_at_id_idx`（复合） | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `agent_based` | `agent_based` | `sa.Boolean` | 非空；默认 `False`（Python 端）；数据库端默认 `sa.false()` | — | — |
| `workflow_run_id` | `workflow_run_id` | `StringUUID` | — | `message_workflow_run_id_idx`（复合） `message_app_workflow_run_idx`（复合） | — |
| `app_mode` | `app_mode` | `EnumText(AppMode, length=255)` | — | `message_app_mode_idx` | — |

索引明细：

- `message_app_id_idx`：列：`app_id`、`created_at`。
- `message_end_user_idx`：列：`app_id`、`from_source`、`from_end_user_id`。
- `message_account_idx`：列：`app_id`、`from_source`、`from_account_id`。
- `message_workflow_run_id_idx`：列：`conversation_id`、`workflow_run_id`。
- `message_app_workflow_run_idx`：列：`app_id`、`workflow_run_id`、`conversation_id`。
- `message_created_at_id_idx`：列：`created_at`、`id`。

## message_feedbacks

来源：`api/models/model.py:1793-1822`（模型类 `MessageFeedback`），11 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`message_feedback_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `message_feedback_app_idx` | — |
| `conversation_id` | `conversation_id` | `StringUUID` | 非空 | `message_feedback_conversation_idx`（复合） | — |
| `message_id` | `message_id` | `StringUUID` | 非空 | `message_feedback_message_idx`（复合） | — |
| `rating` | `rating` | `EnumText(FeedbackRating, length=255)` | 非空 | `message_feedback_conversation_idx`（复合） | — |
| `from_source` | `from_source` | `EnumText(FeedbackFromSource, length=255)` | 非空 | `message_feedback_message_idx`（复合） `message_feedback_conversation_idx`（复合） | — |
| `content` | `content` | `LongText` | — | — | — |
| `from_end_user_id` | `from_end_user_id` | `StringUUID` | — | — | — |
| `from_account_id` | `from_account_id` | `StringUUID` | — | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

索引明细：

- `message_feedback_message_idx`：列：`message_id`、`from_source`。
- `message_feedback_conversation_idx`：列：`conversation_id`、`from_source`、`rating`。

## message_files

来源：`api/models/model.py:1843-1869`（模型类 `MessageFile`），10 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`message_file_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `message_id` | `message_id` | `StringUUID` | 非空 | `message_file_message_idx` | — |
| `type` | `type` | `EnumText(FileType, length=255)` | 非空 | — | — |
| `transfer_method` | `transfer_method` | `EnumText(FileTransferMethod, length=255)` | 非空 | — | — |
| `created_by_role` | `created_by_role` | `EnumText(CreatorUserRole, length=255)` | 非空 | — | — |
| `created_by` | `created_by` | `StringUUID` | 非空 | `message_file_created_by_idx` | — |
| `belongs_to` | `belongs_to` | `EnumText(MessageFileBelongsTo, length=255)` | — | — | — |
| `url` | `url` | `LongText` | — | — | — |
| `upload_file_id` | `upload_file_id` | `StringUUID` | — | `message_file_upload_file_id_idx` | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |

## message_annotations

来源：`api/models/model.py:1872-1903`（模型类 `MessageAnnotation`），10 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`message_annotation_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `message_annotation_app_idx` | — |
| `question` | `question` | `LongText` | 非空 | — | — |
| `content` | `content` | `LongText` | 非空 | — | — |
| `hit_count` | `hit_count` | `sa.Integer` | 非空；数据库端默认 `sa.text("0")` | — | — |
| `account_id` | `account_id` | `StringUUID` | 非空 | — | — |
| `conversation_id` | `conversation_id` | `StringUUID` | 外键 → `conversations.id` | `message_annotation_conversation_idx` | — |
| `message_id` | `message_id` | `StringUUID` | — | `message_annotation_message_idx` | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

## app_annotation_hit_histories

来源：`api/models/model.py:1917-1941`（模型类 `AppAnnotationHitHistory`），11 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`app_annotation_hit_histories_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `app_annotation_hit_histories_app_idx` | — |
| `annotation_id` | `annotation_id` | `StringUUID` | 非空 | `app_annotation_hit_histories_annotation_idx` | — |
| `source` | `source` | `LongText` | 非空 | — | — |
| `question` | `question` | `LongText` | 非空 | — | — |
| `account_id` | `account_id` | `StringUUID` | 非空 | `app_annotation_hit_histories_account_idx` | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `score` | `score` | `Float` | 非空；数据库端默认 `sa.text("0")` | — | — |
| `message_id` | `message_id` | `StringUUID` | 非空 | `app_annotation_hit_histories_message_idx` | — |
| `annotation_question` | `annotation_question` | `LongText` | 非空 | — | — |
| `annotation_content` | `annotation_content` | `LongText` | 非空 | — | — |

## app_annotation_settings

来源：`api/models/model.py:1954-1978`（模型类 `AppAnnotationSetting`），8 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`app_annotation_settings_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `app_annotation_settings_app_idx` | — |
| `score_threshold` | `score_threshold` | `Float` | 非空；数据库端默认 `sa.text("0")` | — | — |
| `collection_binding_id` | `collection_binding_id` | `StringUUID` | 非空 | — | — |
| `created_user_id` | `created_user_id` | `StringUUID` | 非空 | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_user_id` | `updated_user_id` | `StringUUID` | 非空 | — | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

## message_agent_thoughts

来源：`api/models/model.py:2437-2476`（模型类 `MessageAgentThought`），27 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`message_agent_thought_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `message_id` | `message_id` | `StringUUID` | 非空 | `message_agent_thought_message_id_idx` | — |
| `position` | `position` | `sa.Integer` | 非空 | — | — |
| `created_by_role` | `created_by_role` | `EnumText(CreatorUserRole, length=255)` | 非空 | — | — |
| `created_by` | `created_by` | `StringUUID` | 非空 | — | — |
| `message_chain_id` | `message_chain_id` | `StringUUID` | — | `message_agent_thought_message_chain_id_idx` | — |
| `thought` | `thought` | `LongText` | — | — | — |
| `tool` | `tool` | `LongText` | — | — | — |
| `tool_labels_str` | `tool_labels_str` | `LongText` | 非空；默认 `sa.text("'{}'")`（Python 端） | — | — |
| `tool_meta_str` | `tool_meta_str` | `LongText` | 非空；默认 `sa.text("'{}'")`（Python 端） | — | — |
| `tool_input` | `tool_input` | `LongText` | — | — | — |
| `observation` | `observation` | `LongText` | — | — | — |
| `tool_process_data` | `tool_process_data` | `LongText` | — | — | — |
| `message` | `message` | `LongText` | — | — | — |
| `message_token` | `message_token` | `sa.Integer` | — | — | — |
| `message_unit_price` | `message_unit_price` | `sa.Numeric` | — | — | — |
| `message_price_unit` | `message_price_unit` | `sa.Numeric(10, 7)` | 非空；默认 `Decimal("0.001")`（Python 端） | — | — |
| `message_files` | `message_files` | `LongText` | — | — | — |
| `answer` | `answer` | `LongText` | — | — | — |
| `answer_token` | `answer_token` | `sa.Integer` | — | — | — |
| `answer_unit_price` | `answer_unit_price` | `sa.Numeric` | — | — | — |
| `answer_price_unit` | `answer_price_unit` | `sa.Numeric(10, 7)` | 非空；默认 `Decimal("0.001")`（Python 端） | — | — |
| `tokens` | `tokens` | `sa.Integer` | — | — | — |
| `total_price` | `total_price` | `sa.Numeric` | — | — | — |
| `currency` | `currency` | `String(255)` | — | — | — |
| `latency` | `latency` | `sa.Float` | — | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `sa.func.current_timestamp()` | — | — |

## message_chains

来源：`api/models/model.py:2418-2434`（模型类 `MessageChain`），6 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`message_chain_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `message_id` | `message_id` | `StringUUID` | 非空 | `message_chain_message_id_idx` | — |
| `type` | `type` | `EnumText(MessageChainType, length=255)` | 非空 | — | — |
| `input` | `input` | `LongText` | — | — | — |
| `output` | `output` | `LongText` | — | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `sa.func.current_timestamp()` | — | — |

## pinned_conversations

来源：`api/models/web.py:43-66`（模型类 `PinnedConversation`），6 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`pinned_conversation_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `pinned_conversation_conversation_idx`（复合） | — |
| `conversation_id` | `conversation_id` | `StringUUID` | 非空 | `pinned_conversation_conversation_idx`（复合） | — |
| `created_by_role` | `created_by_role` | `EnumText(CreatorUserRole, length=255)` | 非空；数据库端默认 `sa.text("'end_user'")` | `pinned_conversation_conversation_idx`（复合） | — |
| `created_by` | `created_by` | `StringUUID` | 非空 | `pinned_conversation_conversation_idx`（复合） | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |

索引明细：

- `pinned_conversation_conversation_idx`：列：`app_id`、`conversation_id`、`created_by_role`、`created_by`。

## saved_messages

来源：`api/models/web.py:15-37`（模型类 `SavedMessage`），6 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`saved_message_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `saved_message_message_idx`（复合） | — |
| `message_id` | `message_id` | `StringUUID` | 非空 | `saved_message_message_idx`（复合） `saved_message_message_id_idx` | — |
| `created_by_role` | `created_by_role` | `EnumText(CreatorUserRole, length=255)` | 非空；数据库端默认 `sa.text("'end_user'")` | `saved_message_message_idx`（复合） | — |
| `created_by` | `created_by` | `StringUUID` | 非空 | `saved_message_message_idx`（复合） | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |

索引明细：

- `saved_message_message_idx`：列：`app_id`、`message_id`、`created_by_role`、`created_by`。

## end_users

来源：`api/models/model.py:2039-2085`（模型类 `EndUser`），11 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `end_user_tenant_session_id_idx`（复合） `end_user_app_account_key`（唯一，复合） `end_user_account_apps_idx`（复合） | — |
| `type` | `type` | `EnumText(EndUserType, length=255)` | 非空 | `end_user_session_id_idx`（复合） `end_user_tenant_session_id_idx`（复合） `end_user_app_account_key`（唯一，复合） `end_user_account_apps_idx`（复合） | — |
| `session_id` | `session_id` | `String(255)` | 非空 | `end_user_session_id_idx`（复合） `end_user_tenant_session_id_idx`（复合） | — |
| `id` | `id` | `StringUUID` | 主键（`end_user_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | `end_user_account_apps_idx`（复合） | — |
| `app_id` | `app_id` | `StringUUID` | — | `end_user_app_account_key`（唯一，复合） `end_user_account_apps_idx`（复合） | — |
| `external_user_id` | `external_user_id` | `String(255)` | — | — | — |
| `name` | `name` | `String(255)` | — | — | — |
| `is_anonymous` | `_is_anonymous` | `sa.Boolean` | 非空；默认 `True`（Python 端）；数据库端默认 `sa.true()` | — | — |
| `account_id` | `account_id` | `StringUUID` | — | `end_user_app_account_key`（唯一，复合） `end_user_account_apps_idx`（复合） | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

索引明细：

- `end_user_session_id_idx`：列：`session_id`、`type`。
- `end_user_tenant_session_id_idx`：列：`tenant_id`、`session_id`、`type`。
- `end_user_app_account_key`：唯一约束；列：`tenant_id`、`app_id`、`type`、`account_id`。
- `end_user_account_apps_idx`：列：`account_id`、`type`、`tenant_id`、`app_id`、`id`。

## execution_extra_contents

来源：`api/models/execution_extra_content.py:17-51`（模型类 `ExecutionExtraContent`），6 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsMixin（`api/models/base.py:27-53`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`execution_extra_contents_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `type` | `type` | `EnumText(ExecutionContentType, length=30)` | 非空 | — | — |
| `workflow_run_id` | `workflow_run_id` | `StringUUID` | 非空 | — | — |
| `message_id` | `message_id` | `StringUUID` | — | — | — |

## im_message_event

来源：`api/models/human_input_v2.py:344-443`（模型类 `IMMessageEvent`），13 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`im_message_event_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `sa.func.current_timestamp()` | — | — |
| `channel_id` | `channel_id` | `StringUUID` | 非空 | — | Logical local Channel routing identifier without physical ownership. |
| `provider` | `provider` | `EnumText(_IMProvider)` | 非空 | `im_message_event_provider_event_uq`（唯一，复合） | Authenticated Provider discriminator. |
| `tenant_id` | `tenant_id` | `sa.String(IM_INBOX_PROVIDER_METADATA_MAX_LENGTH)` | 非空 | — | Stable authenticated Provider tenant identifier. |
| `event_id` | `event_id` | `sa.String(IM_INBOX_PROVIDER_METADATA_MAX_LENGTH)` | — | `im_message_event_provider_event_uq`（唯一，复合） | Real Provider event ID when supplied. |
| `provider_event_time` | `provider_event_time` | `sa.DateTime` | — | — | Provider event timestamp when supplied. |
| `received_at` | `received_at` | `sa.DateTime` | 非空 | — | Dify receive timestamp for this delivery. |
| `provider_event_type` | `provider_event_type` | `sa.String(IM_INBOX_PROVIDER_METADATA_MAX_LENGTH)` | — | — | Provider-owned event discriminator. |
| `ingress_kind` | `ingress_kind` | `EnumText(_IMEventIngressKind)` | 非空 | — | Ingress contract used to construct the Provider payload snapshot. |
| `payload` | `payload` | `LongText` | 非空 | — | Authenticated Provider-native payload. |
| `request_ip_address` | `request_ip_address` | `sa.Text` | — | — | HTTP request IP when available; absent for stream and historical events. |
| `processed_at` | `processed_at` | `sa.DateTime` | — | — | Timestamp when callback processing completed successfully. |

索引明细：

- `im_message_event_provider_event_uq`：唯一约束；列：`provider`、`event_id`。

## 来源

- [1] [oss] langgenius/dify（修改版 Apache 2.0：附加多租户运营与 LOGO 条款，其余遵循 Apache 2.0）commit `c352bd2` 的 `api/models/`：各表的「来源」行给出模型类定义所在的文件与行号。列继承：`id`、`created_at`、`updated_at` 三列可继承自 DefaultFieldsMixin（`api/models/base.py:27-53`）、DefaultFieldsDCMixin（`api/models/base.py:60-90`）、AgentDefaultFieldsDCMixin（`api/models/agent.py:155-180`），继承它们的表在表注里写明。 可空性、默认值语义按 SQLAlchemy 2.0.49（`api/uv.lock` 锁定）的 `orm/properties.py` 移植，类型方言映射在 `api/models/types.py`，约束命名约定在 `api/models/engine.py`。
