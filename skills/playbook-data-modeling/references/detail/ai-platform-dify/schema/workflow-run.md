# dify 表结构：工作流定义与运行

> 表由 SQLAlchemy 2.0 声明式模型定义（api/models/*.py 的 mapped_column），本文件逐列照录模型声明，由 `scripts/extract/ai-platform-dify.mjs` 从源码提取，不做概括；生产库的实际结构由 Alembic 迁移链演进，与模型的列级差异由提取脚本的交叉校验报告。 [1]

> 基线：langgenius/dify @ c352bd2（修改版 Apache 2.0；GitHub tarball 只读快照）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

本子域 17 张表。读法与取舍见 [workflow-run](../workflow-run.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列名与字段名**：列名默认等于模型类里的 Python 属性名；个别列显式改名（私有属性映射公开列，如 `_features` → `features`），「Python 字段」列照录属性名。
- **类型**：照录 `mapped_column(...)` 的类型实参写法。自定义类型是 api/models/types.py 里的 TypeDecorator，方言映射照录自它的 `load_dialect_impl`：`StringUUID` 在 PostgreSQL 建为 `UUID`、其余库 `CHAR(36)`；`LongText` 建为 `TEXT`（MySQL `LONGTEXT`）；`EnumText(枚举, length=N)` 建为 `VARCHAR(N)`，不传 length 时取 `max(最长枚举值长度, 20)`；`AdjustedJSON` 在 PostgreSQL 建为 `JSONB`、其余库 `JSON`；`FrozenPydanticModelColumn` 建为 `TEXT`（MySQL `LONGTEXT`）。
- **可空性**：SQLAlchemy 2.0 由注解决定——`Mapped[str | None]` 可空，`Mapped[str]`、`Mapped[Any]` 非空（锁定的 SQLAlchemy 2.0.49 orm/properties.py：`nullable = includes_none(annotation)`），显式 `nullable=` 实参覆盖两者；「非空」按生效结果写。未写类型实参的列按注解推导类型，本项目仅两处 `Mapped[int]` → `Integer`，在类型格标注。
- **约束与默认值**：主键、唯一约束的名称照录 `__table_args__`；未显式命名的按 api/models/engine.py 的命名约定派生（`uq_<表>_<首列>_key`、`<表>_pkey`）。默认值区分两端：Python 端（`insert_default` / 非 None 的 `default` / `default_factory`，构造或 insert 时应用）写「默认 `表达式`（Python 端）」；数据库端（`server_default`，进 DDL）写「数据库端默认 `表达式`」；`default=None` 只做 dataclass 占位，不产生默认。「更新时刷新」是 `onupdate=`，UPDATE 时执行，不进 DDL。
- **索引**：来自 `__table_args__` 的 `sa.Index` / `Index` / `adjusted_json_index(...)`（后者仅在 PostgreSQL 生成 GIN，其他方言该索引为 None）。未显式命名的索引按 api/models/engine.py 的命名约定派生为 `表_列0_列N_idx`（只有纯列参与命名，`sa.desc(...)` 之类的表达式列不参与，SQLAlchemy 2.0.49 sql/naming.py 的 `column_0_N_name` 取 `const.columns` 的名字）；唯一约束由唯一索引支撑，成员列在「索引」格标出；复合、带条件（`postgresql_where`）的在「索引明细」展开。模型里的 relationship() 不建列，在表尾单独列出。

## workflows

来源：`api/models/workflow.py:169-259`（模型类 `Workflow`），18 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `workflow_version_idx`（复合） | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `workflow_version_idx`（复合） `workflow_app_version_number_idx`（唯一，复合，带条件） | — |
| `type` | `type` | `EnumText(WorkflowType, length=255)` | 非空 | — | — |
| `kind` | `kind` | `EnumText(WorkflowKind, length=255)` | 默认 `WorkflowKind.STANDARD`（Python 端） | — | — |
| `version` | `version` | `String(255)` | 非空 | `workflow_version_idx`（复合） | — |
| `id` | `id` | `StringUUID` | 主键（`workflow_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `version_number` | `version_number` | `sa.Integer` | — | `workflow_app_version_number_idx`（唯一，复合，带条件） | — |
| `marked_name` | `marked_name` | `String(255)` | 非空；默认 `""`（Python 端） | — | — |
| `marked_comment` | `marked_comment` | `String(255)` | 非空；默认 `""`（Python 端） | — | — |
| `graph` | `graph` | `LongText` | 非空 | — | — |
| `features` | `_features` | `LongText` | 非空 | — | — |
| `created_by` | `created_by` | `StringUUID` | 非空 | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_by` | `updated_by` | `StringUUID` | — | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `environment_variables` | `_environment_variables` | `LongText` | 非空；默认 `"{}"`（Python 端） | — | — |
| `conversation_variables` | `_conversation_variables` | `LongText` | 非空；默认 `"{}"`（Python 端） | — | — |
| `rag_pipeline_variables` | `_rag_pipeline_variables` | `LongText` | 非空；默认 `"{}"`（Python 端） | — | — |

索引明细：

- `workflow_version_idx`：列：`tenant_id`、`app_id`、`version`。
- `workflow_app_version_number_idx`：唯一；列：`app_id`、`version_number`；条件：`version_number IS NOT NULL`。

## workflow_version_counters

来源：`api/models/workflow.py:750-765`（模型类 `WorkflowVersionCounter`），2 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `app_id` | `app_id` | `StringUUID` | 主键（`workflow_version_counter_pkey`）；非空 | — | — |
| `last_version_number` | `last_version_number` | `sa.Integer` | 非空；默认 `0`（Python 端） | — | — |

## workflow_runs

来源：`api/models/workflow.py:791-883`（模型类 `WorkflowRun`），23 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `workflow_run_triggerd_from_idx`（复合） `workflow_run_end_user_recent_idx`（复合） | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `workflow_run_triggerd_from_idx`（复合） `workflow_run_end_user_recent_idx`（复合） | — |
| `workflow_id` | `workflow_id` | `StringUUID` | 非空 | — | — |
| `type` | `type` | `EnumText(WorkflowType, length=255)` | 非空 | — | — |
| `triggered_from` | `triggered_from` | `EnumText(WorkflowRunTriggeredFrom, length=255)` | 非空 | `workflow_run_triggerd_from_idx`（复合） `workflow_run_end_user_recent_idx`（复合） | — |
| `version` | `version` | `String(255)` | 非空 | — | — |
| `task_id` | `task_id` | `StringUUID` | — | `workflow_run_task_id_idx`（带条件） | — |
| `stop_requested_at` | `stop_requested_at` | `DateTime` | — | — | — |
| `connection_context` | `connection_context` | `LongText` | — | — | — |
| `status` | `status` | `EnumText(WorkflowExecutionStatus, length=255)` | 非空 | — | — |
| `created_by_role` | `created_by_role` | `EnumText(CreatorUserRole, length=255)` | 非空 | `workflow_run_end_user_recent_idx`（复合） | — |
| `created_by` | `created_by` | `StringUUID` | 非空 | `workflow_run_end_user_recent_idx`（复合） | — |
| `id` | `id` | `StringUUID` | 主键（`workflow_run_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | `workflow_run_created_at_id_idx`（复合） | — |
| `graph` | `graph` | `LongText` | — | — | — |
| `inputs` | `inputs` | `LongText` | — | — | — |
| `outputs` | `outputs` | `LongText` | 默认 `"{}"`（Python 端） | — | — |
| `error` | `error` | `LongText` | — | — | — |
| `elapsed_time` | `elapsed_time` | `sa.Float` | 非空；默认 `0`（Python 端） | — | — |
| `total_tokens` | `total_tokens` | `sa.BigInteger` | 非空；默认 `0`（Python 端） | — | — |
| `total_steps` | `total_steps` | `sa.Integer` | 默认 `0`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | `workflow_run_created_at_id_idx`（复合） `workflow_run_end_user_recent_idx`（复合） | — |
| `finished_at` | `finished_at` | `DateTime` | — | — | — |
| `exceptions_count` | `exceptions_count` | `sa.Integer` | 默认 `0`（Python 端） | — | — |

索引明细：

- `workflow_run_triggerd_from_idx`：列：`tenant_id`、`app_id`、`triggered_from`。
- `workflow_run_created_at_id_idx`：列：`created_at`、`id`。
- `workflow_run_end_user_recent_idx`：列：`tenant_id`、`app_id`、`created_by_role`、`created_by`、`triggered_from`、`created_at`。
- `workflow_run_task_id_idx`：条件：`task_id IS NOT NULL`。

关联字段（不建列）：

- `pause` → relationship(lambda: WorkflowPause)

## workflow_node_executions

来源：`api/models/workflow.py:977-1113`（模型类 `WorkflowNodeExecutionModel`），26 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `workflow_node_execution_node_run_idx`（复合） `workflow_node_execution_id_idx`（复合） `workflow_node_executions_tenant_id_workflow_id_node_id_idx`（复合） | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `workflow_node_execution_node_run_idx`（复合） `workflow_node_execution_id_idx`（复合） | — |
| `workflow_id` | `workflow_id` | `StringUUID` | 非空 | `workflow_node_execution_node_run_idx`（复合） `workflow_node_execution_id_idx`（复合） `workflow_node_executions_tenant_id_workflow_id_node_id_idx`（复合） | — |
| `triggered_from` | `triggered_from` | `EnumText(WorkflowNodeExecutionTriggeredFrom, length=255)` | 非空 | `workflow_node_execution_node_run_idx`（复合） `workflow_node_execution_id_idx`（复合） | — |
| `index` | `index` | `sa.Integer` | 非空 | — | — |
| `node_id` | `node_id` | `String(255)` | 非空 | `workflow_node_execution_node_run_idx`（复合） `workflow_node_executions_tenant_id_workflow_id_node_id_idx`（复合） | — |
| `node_type` | `node_type` | `String(255)` | 非空 | — | — |
| `title` | `title` | `String(255)` | 非空 | — | — |
| `status` | `status` | `EnumText(WorkflowNodeExecutionStatus, length=255)` | 非空 | — | — |
| `created_by_role` | `created_by_role` | `EnumText(CreatorUserRole, length=255)` | 非空 | — | — |
| `created_by` | `created_by` | `StringUUID` | 非空 | — | — |
| `id` | `id` | `StringUUID` | 主键（`workflow_node_execution_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `workflow_run_id` | `workflow_run_id` | `StringUUID` | — | `workflow_node_execution_workflow_run_id_idx` | — |
| `predecessor_node_id` | `predecessor_node_id` | `String(255)` | — | — | — |
| `node_execution_id` | `node_execution_id` | `String(255)` | — | `workflow_node_execution_id_idx`（复合） | — |
| `agent_workspace_binding_id` | `agent_workspace_binding_id` | `StringUUID` | — | — | — |
| `inputs` | `inputs` | `LongText` | — | — | — |
| `process_data` | `process_data` | `LongText` | — | — | — |
| `outputs` | `outputs` | `LongText` | — | — | — |
| `error` | `error` | `LongText` | — | — | — |
| `elapsed_time` | `elapsed_time` | `sa.Float` | 非空；默认 `0`（Python 端） | — | — |
| `execution_metadata` | `execution_metadata` | `LongText` | — | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `finished_at` | `finished_at` | `DateTime` | — | — | — |
| `triggered_from_workflow_id` | `triggered_from_workflow_id` | `StringUUID` | — | — | — |
| `triggered_from_node_execution_id` | `triggered_from_node_execution_id` | `String(255)` | — | — | — |

索引明细：

- `workflow_node_execution_node_run_idx`：列：`tenant_id`、`app_id`、`workflow_id`、`triggered_from`、`node_id`。
- `workflow_node_execution_id_idx`：列：`tenant_id`、`app_id`、`workflow_id`、`triggered_from`、`node_execution_id`。
- `workflow_node_executions_tenant_id_workflow_id_node_id_idx`：源码未命名，名字按 api/models/engine.py 的命名约定派生；列：`tenant_id`、`workflow_id`、`node_id`；表达式列：`sa.desc("created_at")`。

关联字段（不建列）：

- `offload_data` → relationship(lambda: WorkflowNodeExecutionOffload)

## workflow_node_execution_offload

来源：`api/models/workflow.py:1264-1335`（模型类 `WorkflowNodeExecutionOffload`），7 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`workflow_node_execution_offload_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | — | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | — | — |
| `node_execution_id` | `node_execution_id` | `StringUUID` | — | `workflow_node_execution_offload_node_execution_id_key`（唯一，复合） | — |
| `type` | `type_` | `EnumText(ExecutionOffLoadType)` | 非空 | `workflow_node_execution_offload_node_execution_id_key`（唯一，复合） | — |
| `file_id` | `file_id` | `StringUUID` | 非空 | `workflow_node_execution_offload_file_id_idx` | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |

索引明细：

- `workflow_node_execution_offload_node_execution_id_key`：源码未命名，名字按 api/models/engine.py 的命名约定派生；唯一约束；列：`node_execution_id`、`type`。

关联字段（不建列）：

- `execution` → relationship(lambda: WorkflowNodeExecutionModel)
- `file` → relationship(UploadFile)

## workflow_app_logs

来源：`api/models/workflow.py:1374-1424`（模型类 `WorkflowAppLog`），9 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`workflow_app_log_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `workflow_app_log_app_idx`（复合） | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `workflow_app_log_app_idx`（复合） | — |
| `workflow_id` | `workflow_id` | `StringUUID` | 非空 | — | — |
| `workflow_run_id` | `workflow_run_id` | `StringUUID` | 非空 | `workflow_app_log_workflow_run_id_idx` | — |
| `created_from` | `created_from` | `EnumText(WorkflowAppLogCreatedFrom, length=255)` | 非空 | — | — |
| `created_by_role` | `created_by_role` | `EnumText(CreatorUserRole, length=255)` | 非空 | — | — |
| `created_by` | `created_by` | `StringUUID` | 非空 | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |

索引明细：

- `workflow_app_log_app_idx`：列：`tenant_id`、`app_id`。

## workflow_archive_logs

来源：`api/models/workflow.py:1451-1507`（模型类 `WorkflowArchiveLog`），22 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`workflow_archive_log_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `workflow_archive_log_app_idx`（复合） | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `workflow_archive_log_app_idx`（复合） | — |
| `workflow_id` | `workflow_id` | `StringUUID` | 非空 | — | — |
| `workflow_run_id` | `workflow_run_id` | `StringUUID` | 非空 | `workflow_archive_log_workflow_run_id_idx` | — |
| `created_by_role` | `created_by_role` | `EnumText(CreatorUserRole, length=255)` | 非空 | — | — |
| `created_by` | `created_by` | `StringUUID` | 非空 | — | — |
| `log_id` | `log_id` | `StringUUID` | — | — | — |
| `log_created_at` | `log_created_at` | `DateTime` | — | — | — |
| `log_created_from` | `log_created_from` | `EnumText(WorkflowAppLogCreatedFrom, length=255)` | — | — | — |
| `run_version` | `run_version` | `String(255)` | 非空 | — | — |
| `run_status` | `run_status` | `EnumText(WorkflowExecutionStatus, length=255)` | 非空 | — | — |
| `run_triggered_from` | `run_triggered_from` | `EnumText(WorkflowRunTriggeredFrom, length=255)` | 非空 | — | — |
| `run_error` | `run_error` | `LongText` | — | — | — |
| `run_elapsed_time` | `run_elapsed_time` | `sa.Float` | 非空；数据库端默认 `sa.text("0")` | — | — |
| `run_total_tokens` | `run_total_tokens` | `sa.BigInteger` | 非空；数据库端默认 `sa.text("0")` | — | — |
| `run_total_steps` | `run_total_steps` | `sa.Integer` | 数据库端默认 `sa.text("0")` | — | — |
| `run_created_at` | `run_created_at` | `DateTime` | 非空 | `workflow_archive_log_run_created_at_idx` | — |
| `run_finished_at` | `run_finished_at` | `DateTime` | — | — | — |
| `run_exceptions_count` | `run_exceptions_count` | `sa.Integer` | 数据库端默认 `sa.text("0")` | — | — |
| `trigger_metadata` | `trigger_metadata` | `LongText` | — | — | — |
| `archived_at` | `archived_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |

索引明细：

- `workflow_archive_log_app_idx`：列：`tenant_id`、`app_id`。

## workflow_run_archive_bundles

来源：`api/models/workflow.py:1520-1555`（模型类 `WorkflowRunArchiveBundle`），13 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`workflow_run_archive_bundle_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | `workflow_run_archive_bundle_month_id_idx`（复合） `workflow_run_archive_bundle_month_shard_id_idx`（复合） | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `workflow_run_archive_bundle_identity_uq`（唯一，复合） `workflow_run_archive_bundle_tenant_month_idx`（复合） | — |
| `year` | `year` | `sa.Integer` | 非空 | `workflow_run_archive_bundle_identity_uq`（唯一，复合） `workflow_run_archive_bundle_tenant_month_idx`（复合） `workflow_run_archive_bundle_month_id_idx`（复合） `workflow_run_archive_bundle_month_shard_id_idx`（复合） | — |
| `month` | `month` | `sa.Integer` | 非空 | `workflow_run_archive_bundle_identity_uq`（唯一，复合） `workflow_run_archive_bundle_tenant_month_idx`（复合） `workflow_run_archive_bundle_month_id_idx`（复合） `workflow_run_archive_bundle_month_shard_id_idx`（复合） | — |
| `shard` | `shard` | `String(32)` | 非空 | `workflow_run_archive_bundle_identity_uq`（唯一，复合） `workflow_run_archive_bundle_month_shard_id_idx`（复合） | — |
| `bundle_id` | `bundle_id` | `String(64)` | 非空 | `workflow_run_archive_bundle_identity_uq`（唯一，复合） | — |
| `workflow_run_count` | `workflow_run_count` | `sa.Integer` | 非空 | — | — |
| `row_count` | `row_count` | `sa.BigInteger` | 非空 | — | — |
| `archive_bytes` | `archive_bytes` | `sa.BigInteger` | 非空 | — | — |
| `archived_at` | `archived_at` | `DateTime` | 非空 | — | — |
| `deletion_status` | `deletion_status` | `String(16)` | — | — | — |

索引明细：

- `workflow_run_archive_bundle_identity_uq`：唯一约束；列：`tenant_id`、`year`、`month`、`shard`、`bundle_id`。
- `workflow_run_archive_bundle_tenant_month_idx`：列：`tenant_id`、`year`、`month`。
- `workflow_run_archive_bundle_month_id_idx`：列：`year`、`month`、`id`。
- `workflow_run_archive_bundle_month_shard_id_idx`：列：`year`、`month`、`shard`、`id`。

## workflow_conversation_variables

来源：`api/models/workflow.py:1558-1570`（模型类 `ConversationVariable`），6 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`workflow_conversation_variables_pkey`）；非空 | — | — |
| `conversation_id` | `conversation_id` | `StringUUID` | 主键（`workflow_conversation_variables_pkey`）；非空 | — | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | — | — |
| `data` | `data` | `LongText` | 非空 | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

## workflow_draft_variables

来源：`api/models/workflow.py:1606-1755`（模型类 `WorkflowDraftVariable`），17 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`workflow_draft_variables_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | — | — |
| `user_id` | `user_id` | `StringUUID` | — | — | — |
| `last_edited_at` | `last_edited_at` | `DateTime` | — | — | — |
| `node_id` | `node_id` | `sa.String(255)` | 非空 | — | — |
| `name` | `name` | `sa.String(255)` | 非空 | — | — |
| `description` | `description` | `sa.String(255)` | 非空；默认 `""`（Python 端） | — | — |
| `selector` | `selector` | `sa.String(255)` | 非空 | — | — |
| `value_type` | `value_type` | `EnumText(SegmentType, length=20)` | 非空 | — | — |
| `value` | `value` | `LongText` | 非空 | — | — |
| `visible` | `visible` | `sa.Boolean` | 非空；默认 `True`（Python 端） | — | — |
| `editable` | `editable` | `sa.Boolean` | 非空；默认 `False`（Python 端） | — | — |
| `node_execution_id` | `node_execution_id` | `StringUUID` | — | — | — |
| `file_id` | `file_id` | `StringUUID` | — | `workflow_draft_variable_file_id_idx` | Reference to WorkflowDraftVariableFile if variable is offloaded to external storage |
| `is_default_value` | `is_default_value` | `sa.Boolean` | 非空；默认 `False`（Python 端） | — | — |

关联字段（不建列）：

- `variable_file` → relationship(lambda: WorkflowDraftVariableFile)

## workflow_draft_variable_files

来源：`api/models/workflow.py:2075-2157`（模型类 `WorkflowDraftVariableFile`），9 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`workflow_draft_variable_files_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | — | The tenant to which the WorkflowDraftVariableFile belongs, referencing Tenant.id |
| `app_id` | `app_id` | `StringUUID` | 非空 | — | The application to which the WorkflowDraftVariableFile belongs, referencing App.id |
| `user_id` | `user_id` | `StringUUID` | 非空 | — | The owner to of the WorkflowDraftVariableFile, referencing Account.id |
| `upload_file_id` | `upload_file_id` | `StringUUID` | 非空 | `workflow_draft_variable_files_upload_file_id_idx` | Reference to UploadFile containing the large variable data |
| `size` | `size` | `sa.BigInteger` | 非空 | — | Size of the original variable content in bytes |
| `length` | `length` | `sa.Integer` | — | — | — |
| `value_type` | `value_type` | `EnumText(SegmentType, length=20)` | 非空 | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |

关联字段（不建列）：

- `upload_file` → relationship(UploadFile)

## workflow_pauses

来源：`api/models/workflow.py:2164-2220`（模型类 `WorkflowPause`），7 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`workflow_pauses_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `workflow_id` | `workflow_id` | `StringUUID` | 非空 | — | — |
| `workflow_run_id` | `workflow_run_id` | `StringUUID` | 非空；唯一（`workflow_pauses_workflow_run_id_key`） | — | — |
| `state_object_key` | `state_object_key` | `String(length=255)` | 非空 | — | — |
| `resumed_at` | `resumed_at` | `sa.DateTime` | — | — | — |

关联字段（不建列）：

- `workflow_run` → relationship(lambda: WorkflowRun)

## workflow_pause_reasons

来源：`api/models/workflow.py:2232-2275`（模型类 `WorkflowPauseReason`），8 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`workflow_pause_reasons_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `pause_id` | `pause_id` | `StringUUID` | 非空 | — | — |
| `type_` | `type_` | `EnumText(PauseReasonType)` | 非空 | — | — |
| `form_id` | `form_id` | `String(36)` | 非空；默认 `""`（Python 端） | — | — |
| `message` | `message` | `String(255)` | 非空；默认 `""`（Python 端） | — | — |
| `node_id` | `node_id` | `String(255)` | 非空；默认 `""`（Python 端） | — | — |

关联字段（不建列）：

- `pause` → relationship()

## workflow_comments

来源：`api/models/comment.py:17-66`（模型类 `WorkflowComment`），12 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`workflow_comments_pkey`）；非空；默认 `gen_uuidv7_string`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `workflow_comments_app_idx`（复合） | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `workflow_comments_app_idx`（复合） | — |
| `position_x` | `position_x` | `sa.Float` | 非空 | — | — |
| `position_y` | `position_y` | `sa.Float` | 非空 | — | — |
| `content` | `content` | `sa.Text` | 非空 | — | — |
| `created_by` | `created_by` | `StringUUID` | 非空 | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | `workflow_comments_created_at_idx` | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `resolved_at` | `resolved_at` | `sa.DateTime` | — | — | — |
| `resolved_by` | `resolved_by` | `StringUUID` | — | — | — |
| `resolved` | `resolved` | `sa.Boolean` | 非空；默认 `False`（Python 端） | — | — |

索引明细：

- `workflow_comments_app_idx`：列：`tenant_id`、`app_id`。

## workflow_comment_replies

来源：`api/models/comment.py:80-113`（模型类 `WorkflowCommentReply`），6 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`workflow_comment_replies_pkey`）；非空；默认 `gen_uuidv7_string`（Python 端） | — | — |
| `comment_id` | `comment_id` | `StringUUID` | 非空；外键 → `workflow_comments.id` | `comment_replies_comment_idx` | — |
| `content` | `content` | `sa.Text` | 非空 | — | — |
| `created_by` | `created_by` | `StringUUID` | 非空 | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | `comment_replies_created_at_idx` | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

## workflow_comment_mentions

来源：`api/models/comment.py:118-145`（模型类 `WorkflowCommentMention`），4 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`workflow_comment_mentions_pkey`）；非空；默认 `gen_uuidv7_string`（Python 端） | — | — |
| `comment_id` | `comment_id` | `StringUUID` | 非空；外键 → `workflow_comments.id` | `comment_mentions_comment_idx` | — |
| `mentioned_user_id` | `mentioned_user_id` | `StringUUID` | 非空 | `comment_mentions_user_idx` | — |
| `reply_id` | `reply_id` | `StringUUID` | 外键 → `workflow_comment_replies.id` | `comment_mentions_reply_idx` | — |

## workflow_agent_node_bindings

来源：`api/models/agent.py:471-521`（模型类 `WorkflowAgentNodeBinding`），17 列。`id`、`created_at`、`updated_at` 三列继承自 AgentDefaultFieldsDCMixin（`api/models/agent.py:155-180`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`workflow_agent_node_binding_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `workflow_agent_node_binding_node_version_unique`（唯一，复合） `workflow_agent_node_binding_agent_idx`（复合） `workflow_agent_node_binding_current_snapshot_idx`（复合） `workflow_agent_node_binding_app_idx`（复合） `workflow_agent_node_binding_workflow_version_idx`（复合） | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `workflow_agent_node_binding_app_idx`（复合） | — |
| `workflow_id` | `workflow_id` | `StringUUID` | 非空 | `workflow_agent_node_binding_node_version_unique`（唯一，复合） `workflow_agent_node_binding_workflow_version_idx`（复合） | — |
| `workflow_version` | `workflow_version` | `String(255)` | 非空 | `workflow_agent_node_binding_node_version_unique`（唯一，复合） `workflow_agent_node_binding_workflow_version_idx`（复合） | — |
| `node_id` | `node_id` | `String(255)` | 非空 | `workflow_agent_node_binding_node_version_unique`（唯一，复合） | — |
| `binding_type` | `binding_type` | `EnumText(WorkflowAgentBindingType, length=32)` | 非空 | — | — |
| `agent_id` | `agent_id` | `StringUUID` | — | `workflow_agent_node_binding_agent_idx`（复合） | — |
| `current_snapshot_id` | `current_snapshot_id` | `StringUUID` | — | `workflow_agent_node_binding_current_snapshot_idx`（复合） | — |
| `node_job_config` | `node_job_config` | `JSONModelColumn(WorkflowNodeJobConfig)` | 非空 | — | — |
| `binding_epoch` | `binding_epoch` | `String(64)` | — | — | — |
| `external_job_config` | `external_job_config` | `AdjustedJSON()` | 非空；默认 `dict`（Python 端）；数据库端默认 `sa.text("('{}')")` | — | — |
| `original_reference` | `original_reference` | `AdjustedJSON()` | — | — | — |
| `created_by` | `created_by` | `StringUUID` | — | — | — |
| `updated_by` | `updated_by` | `StringUUID` | — | — | — |

索引明细：

- `workflow_agent_node_binding_node_version_unique`：唯一约束；列：`tenant_id`、`workflow_id`、`workflow_version`、`node_id`。
- `workflow_agent_node_binding_agent_idx`：列：`tenant_id`、`agent_id`。
- `workflow_agent_node_binding_current_snapshot_idx`：列：`tenant_id`、`current_snapshot_id`。
- `workflow_agent_node_binding_app_idx`：列：`tenant_id`、`app_id`。
- `workflow_agent_node_binding_workflow_version_idx`：列：`tenant_id`、`workflow_id`、`workflow_version`。

## 来源

- [1] [oss] langgenius/dify（修改版 Apache 2.0：附加多租户运营与 LOGO 条款，其余遵循 Apache 2.0）commit `c352bd2` 的 `api/models/`：各表的「来源」行给出模型类定义所在的文件与行号。列继承：`id`、`created_at`、`updated_at` 三列可继承自 DefaultFieldsMixin（`api/models/base.py:27-53`）、DefaultFieldsDCMixin（`api/models/base.py:60-90`）、AgentDefaultFieldsDCMixin（`api/models/agent.py:155-180`），继承它们的表在表注里写明。 可空性、默认值语义按 SQLAlchemy 2.0.49（`api/uv.lock` 锁定）的 `orm/properties.py` 移植，类型方言映射在 `api/models/types.py`，约束命名约定在 `api/models/engine.py`。
