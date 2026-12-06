# dify 表结构：评测

> 表由 SQLAlchemy 2.0 声明式模型定义（api/models/*.py 的 mapped_column），本文件逐列照录模型声明，由 `scripts/extract/ai-platform-dify.mjs` 从源码提取，不做概括；生产库的实际结构由 Alembic 迁移链演进，与模型的列级差异由提取脚本的交叉校验报告。 [1]

> 基线：langgenius/dify @ c352bd2（修改版 Apache 2.0；GitHub tarball 只读快照）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

本子域 3 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列名与字段名**：列名默认等于模型类里的 Python 属性名；个别列显式改名（私有属性映射公开列，如 `_features` → `features`），「Python 字段」列照录属性名。
- **类型**：照录 `mapped_column(...)` 的类型实参写法。自定义类型是 api/models/types.py 里的 TypeDecorator，方言映射照录自它的 `load_dialect_impl`：`StringUUID` 在 PostgreSQL 建为 `UUID`、其余库 `CHAR(36)`；`LongText` 建为 `TEXT`（MySQL `LONGTEXT`）；`EnumText(枚举, length=N)` 建为 `VARCHAR(N)`，不传 length 时取 `max(最长枚举值长度, 20)`；`AdjustedJSON` 在 PostgreSQL 建为 `JSONB`、其余库 `JSON`；`FrozenPydanticModelColumn` 建为 `TEXT`（MySQL `LONGTEXT`）。
- **可空性**：SQLAlchemy 2.0 由注解决定——`Mapped[str | None]` 可空，`Mapped[str]`、`Mapped[Any]` 非空（锁定的 SQLAlchemy 2.0.49 orm/properties.py：`nullable = includes_none(annotation)`），显式 `nullable=` 实参覆盖两者；「非空」按生效结果写。未写类型实参的列按注解推导类型，本项目仅两处 `Mapped[int]` → `Integer`，在类型格标注。
- **约束与默认值**：主键、唯一约束的名称照录 `__table_args__`；未显式命名的按 api/models/engine.py 的命名约定派生（`uq_<表>_<首列>_key`、`<表>_pkey`）。默认值区分两端：Python 端（`insert_default` / 非 None 的 `default` / `default_factory`，构造或 insert 时应用）写「默认 `表达式`（Python 端）」；数据库端（`server_default`，进 DDL）写「数据库端默认 `表达式`」；`default=None` 只做 dataclass 占位，不产生默认。「更新时刷新」是 `onupdate=`，UPDATE 时执行，不进 DDL。
- **索引**：来自 `__table_args__` 的 `sa.Index` / `Index` / `adjusted_json_index(...)`（后者仅在 PostgreSQL 生成 GIN，其他方言该索引为 None）。未显式命名的索引按 api/models/engine.py 的命名约定派生为 `表_列0_列N_idx`（只有纯列参与命名，`sa.desc(...)` 之类的表达式列不参与，SQLAlchemy 2.0.49 sql/naming.py 的 `column_0_N_name` 取 `const.columns` 的名字）；唯一约束由唯一索引支撑，成员列在「索引」格标出；复合、带条件（`postgresql_where`）的在「索引明细」展开。模型里的 relationship() 不建列，在表尾单独列出。

## evaluation_configurations

来源：`api/models/evaluation.py:43-88`（模型类 `EvaluationConfiguration`），14 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`evaluation_configuration_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `evaluation_configuration_target_unique`（唯一，复合） `evaluation_configuration_evaluator_app_idx`（复合） | — |
| `target_type` | `target_type` | `EnumText(EvaluationTargetType, length=32)` | 非空 | `evaluation_configuration_target_unique`（唯一，复合） | — |
| `target_id` | `target_id` | `StringUUID` | 非空 | `evaluation_configuration_target_unique`（唯一，复合） | — |
| `evaluation_framework` | `evaluation_framework` | `EnumText(EvaluationFrameworkEnum, length=20)` | 非空；默认 `EvaluationFrameworkEnum.RAGAS`（Python 端）；数据库端默认 `"ragas"` | — | — |
| `evaluation_model_provider` | `evaluation_model_provider` | `String(255)` | — | — | — |
| `evaluation_model` | `evaluation_model` | `String(255)` | — | — | — |
| `metrics_config` | `metrics_config` | `LongText` | — | — | — |
| `judgment_conditions` | `judgment_conditions` | `LongText` | — | — | — |
| `evaluator_app_id` | `evaluator_app_id` | `StringUUID` | — | `evaluation_configuration_evaluator_app_idx`（复合） | — |
| `created_by` | `created_by` | `StringUUID` | 非空 | — | — |
| `updated_by` | `updated_by` | `StringUUID` | 非空 | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

索引明细：

- `evaluation_configuration_target_unique`：唯一约束；列：`tenant_id`、`target_type`、`target_id`。
- `evaluation_configuration_evaluator_app_idx`：列：`tenant_id`、`evaluator_app_id`。

## evaluation_runs

来源：`api/models/evaluation.py:113-168`（模型类 `EvaluationRun`），25 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`evaluation_run_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `evaluation_run_target_created_idx`（复合） `evaluation_run_tenant_status_idx`（复合） | — |
| `target_type` | `target_type` | `EnumText(EvaluationTargetType, length=32)` | 非空 | `evaluation_run_target_created_idx`（复合） | — |
| `target_id` | `target_id` | `StringUUID` | 非空 | `evaluation_run_target_created_idx`（复合） | — |
| `target_workflow_version_id` | `target_workflow_version_id` | `StringUUID` | — | — | — |
| `target_agent_config_snapshot_id` | `target_agent_config_snapshot_id` | `StringUUID` | — | — | — |
| `evaluation_config_id` | `evaluation_config_id` | `StringUUID` | 非空 | — | — |
| `config_snapshot` | `config_snapshot` | `LongText` | 非空 | — | — |
| `status` | `status` | `EnumText(EvaluationRunStatus, length=20)` | 非空；默认 `EvaluationRunStatus.PENDING`（Python 端） | `evaluation_run_tenant_status_idx`（复合） `evaluation_run_status_heartbeat_idx`（复合） | — |
| `dataset_file_id` | `dataset_file_id` | `StringUUID` | — | — | — |
| `result_file_id` | `result_file_id` | `StringUUID` | — | — | — |
| `total_items` | `total_items` | `Integer` | 非空；默认 `0`（Python 端） | — | — |
| `completed_items` | `completed_items` | `Integer` | 非空；默认 `0`（Python 端） | — | — |
| `failed_items` | `failed_items` | `Integer` | 非空；默认 `0`（Python 端） | — | — |
| `progress_rate` | `progress_rate` | `Float` | 非空；默认 `0.0`（Python 端） | — | — |
| `metrics_summary` | `metrics_summary` | `LongText` | — | — | — |
| `error` | `error` | `Text` | — | — | — |
| `celery_task_id` | `celery_task_id` | `String(255)` | — | — | — |
| `execution_token` | `execution_token` | `StringUUID` | — | — | — |
| `created_by` | `created_by` | `StringUUID` | 非空 | — | — |
| `started_at` | `started_at` | `DateTime` | — | — | — |
| `heartbeat_at` | `heartbeat_at` | `DateTime` | — | `evaluation_run_status_heartbeat_idx`（复合） | — |
| `completed_at` | `completed_at` | `DateTime` | — | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | `evaluation_run_target_created_idx`（复合） | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

索引明细：

- `evaluation_run_target_created_idx`：列：`tenant_id`、`target_type`、`target_id`、`created_at`。
- `evaluation_run_tenant_status_idx`：列：`tenant_id`、`status`。
- `evaluation_run_status_heartbeat_idx`：列：`status`、`heartbeat_at`。

## evaluation_run_items

来源：`api/models/evaluation.py:186-226`（模型类 `EvaluationRunItem`），17 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`evaluation_run_item_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `evaluation_run_id` | `evaluation_run_id` | `StringUUID` | 非空 | `evaluation_run_item_run_index_unique`（唯一，复合） | — |
| `workflow_run_id` | `workflow_run_id` | `StringUUID` | — | `evaluation_run_item_workflow_run_idx` | — |
| `agent_backend_run_id` | `agent_backend_run_id` | `String(255)` | — | `evaluation_run_item_agent_backend_run_idx` | — |
| `agent_workspace_binding_id` | `agent_workspace_binding_id` | `StringUUID` | — | — | — |
| `item_index` | `item_index` | `Integer` | 非空 | `evaluation_run_item_run_index_unique`（唯一，复合） | — |
| `status` | `status` | `EnumText(EvaluationRunItemStatus, length=20)` | 非空；默认 `EvaluationRunItemStatus.COMPLETED`（Python 端） | — | — |
| `inputs` | `inputs` | `LongText` | — | — | — |
| `expected_output` | `expected_output` | `LongText` | — | — | — |
| `actual_output` | `actual_output` | `LongText` | — | — | — |
| `metrics` | `metrics` | `LongText` | — | — | — |
| `judgment` | `judgment` | `LongText` | — | — | — |
| `metadata_json` | `metadata_json` | `LongText` | — | — | — |
| `target_result_json` | `target_result_json` | `LongText` | — | — | — |
| `error` | `error` | `Text` | — | — | — |
| `overall_score` | `overall_score` | `Float` | — | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |

索引明细：

- `evaluation_run_item_run_index_unique`：唯一约束；列：`evaluation_run_id`、`item_index`。

## 来源

- [1] [oss] langgenius/dify（修改版 Apache 2.0：附加多租户运营与 LOGO 条款，其余遵循 Apache 2.0）commit `c352bd2` 的 `api/models/`：各表的「来源」行给出模型类定义所在的文件与行号。列继承：`id`、`created_at`、`updated_at` 三列可继承自 DefaultFieldsMixin（`api/models/base.py:27-53`）、DefaultFieldsDCMixin（`api/models/base.py:60-90`）、AgentDefaultFieldsDCMixin（`api/models/agent.py:155-180`），继承它们的表在表注里写明。 可空性、默认值语义按 SQLAlchemy 2.0.49（`api/uv.lock` 锁定）的 `orm/properties.py` 移植，类型方言映射在 `api/models/types.py`，约束命名约定在 `api/models/engine.py`。
