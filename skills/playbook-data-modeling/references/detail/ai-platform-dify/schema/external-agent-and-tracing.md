# dify 表结构：外部 Agent 与追踪

> 表由 SQLAlchemy 2.0 声明式模型定义（api/models/*.py 的 mapped_column），本文件逐列照录模型声明，由 `scripts/extract/ai-platform-dify.mjs` 从源码提取，不做概括；生产库的实际结构由 Alembic 迁移链演进，与模型的列级差异由提取脚本的交叉校验报告。 [1]

> 基线：langgenius/dify @ c352bd2（修改版 Apache 2.0；GitHub tarball 只读快照）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

本子域 21 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列名与字段名**：列名默认等于模型类里的 Python 属性名；个别列显式改名（私有属性映射公开列，如 `_features` → `features`），「Python 字段」列照录属性名。
- **类型**：照录 `mapped_column(...)` 的类型实参写法。自定义类型是 api/models/types.py 里的 TypeDecorator，方言映射照录自它的 `load_dialect_impl`：`StringUUID` 在 PostgreSQL 建为 `UUID`、其余库 `CHAR(36)`；`LongText` 建为 `TEXT`（MySQL `LONGTEXT`）；`EnumText(枚举, length=N)` 建为 `VARCHAR(N)`，不传 length 时取 `max(最长枚举值长度, 20)`；`AdjustedJSON` 在 PostgreSQL 建为 `JSONB`、其余库 `JSON`；`FrozenPydanticModelColumn` 建为 `TEXT`（MySQL `LONGTEXT`）。
- **可空性**：SQLAlchemy 2.0 由注解决定——`Mapped[str | None]` 可空，`Mapped[str]`、`Mapped[Any]` 非空（锁定的 SQLAlchemy 2.0.49 orm/properties.py：`nullable = includes_none(annotation)`），显式 `nullable=` 实参覆盖两者；「非空」按生效结果写。未写类型实参的列按注解推导类型，本项目仅两处 `Mapped[int]` → `Integer`，在类型格标注。
- **约束与默认值**：主键、唯一约束的名称照录 `__table_args__`；未显式命名的按 api/models/engine.py 的命名约定派生（`uq_<表>_<首列>_key`、`<表>_pkey`）。默认值区分两端：Python 端（`insert_default` / 非 None 的 `default` / `default_factory`，构造或 insert 时应用）写「默认 `表达式`（Python 端）」；数据库端（`server_default`，进 DDL）写「数据库端默认 `表达式`」；`default=None` 只做 dataclass 占位，不产生默认。「更新时刷新」是 `onupdate=`，UPDATE 时执行，不进 DDL。
- **索引**：来自 `__table_args__` 的 `sa.Index` / `Index` / `adjusted_json_index(...)`（后者仅在 PostgreSQL 生成 GIN，其他方言该索引为 None）。未显式命名的索引按 api/models/engine.py 的命名约定派生为 `表_列0_列N_idx`（只有纯列参与命名，`sa.desc(...)` 之类的表达式列不参与，SQLAlchemy 2.0.49 sql/naming.py 的 `column_0_N_name` 取 `const.columns` 的名字）；唯一约束由唯一索引支撑，成员列在「索引」格标出；复合、带条件（`postgresql_where`）的在「索引明细」展开。模型里的 relationship() 不建列，在表尾单独列出。

## external_agent_heads

来源：`api/models/external_agent.py:18-33`（模型类 `ExternalAgentHead`），12 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `agent_id` | `agent_id` | `StringUUID` | 主键（`external_agent_heads_pkey`）；非空 | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `external_agent_head_tenant_enabled_idx`（复合） | — |
| `active_connection_revision_id` | `active_connection_revision_id` | `StringUUID` | — | — | — |
| `enabled` | `enabled` | `sa.Boolean` | 非空；默认 `True`（Python 端） | `external_agent_head_tenant_enabled_idx`（复合） | — |
| `tracing_enabled` | `tracing_enabled` | `sa.Boolean` | 非空；默认 `False`（Python 端） | — | — |
| `metadata_revision` | `metadata_revision` | `sa.Integer` | 非空；默认 `1`（Python 端） | — | — |
| `row_version` | `row_version` | `sa.Integer` | 非空；默认 `1`（Python 端） | — | — |
| `test_display_generation` | `test_display_generation` | `sa.Integer` | 非空；默认 `1`（Python 端） | — | — |
| `overrides` | `overrides` | `AdjustedJSON()` | 非空；默认 `list`（Python 端） | — | — |
| `deleted_at` | `deleted_at` | `sa.DateTime` | — | `external_agent_head_tenant_enabled_idx`（复合） | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；默认 `naive_utc_now`（Python 端） | — | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空；默认 `naive_utc_now`（Python 端） | — | — |

索引明细：

- `external_agent_head_tenant_enabled_idx`：列：`tenant_id`、`enabled`、`deleted_at`。

## external_agent_invocations

来源：`api/models/external_agent.py:97-157`（模型类 `ExternalAgentInvocation`），49 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`external_agent_invocations_pkey`）；非空 | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `external_agent_invocation_request_uq`（唯一，复合） `external_agent_invocation_asset_time_idx`（复合） `external_agent_invocation_app_time_idx`（复合） `external_agent_invocation_run_idx`（复合） `external_agent_invocation_execution_idx`（复合） | — |
| `agent_id` | `agent_id` | `StringUUID` | 非空 | `external_agent_invocation_asset_time_idx`（复合） `external_agent_invocation_app_time_idx`（复合） | — |
| `request_key` | `request_key` | `sa.String(255)` | 非空 | `external_agent_invocation_request_uq`（唯一，复合） | — |
| `execution_key` | `execution_key` | `sa.String(64)` | 非空 | `external_agent_invocation_execution_idx`（复合） | — |
| `origin` | `origin` | `sa.String(32)` | 非空 | — | — |
| `initiator_id` | `initiator_id` | `StringUUID` | — | — | — |
| `app_id` | `app_id` | `StringUUID` | — | `external_agent_invocation_app_time_idx`（复合） | — |
| `workflow_run_id` | `workflow_run_id` | `StringUUID` | — | `external_agent_invocation_run_idx`（复合） | — |
| `node_execution_id` | `node_execution_id` | `StringUUID` | — | `external_agent_invocation_run_idx`（复合） | — |
| `node_id` | `node_id` | `sa.String(255)` | — | — | — |
| `frame_id` | `frame_id` | `sa.String(255)` | 非空；默认 `"root"`（Python 端） | — | — |
| `binding_epoch` | `binding_epoch` | `sa.String(255)` | — | — | — |
| `context_slot_key` | `context_slot_key` | `sa.String(64)` | — | — | — |
| `connection_revision_id` | `connection_revision_id` | `StringUUID` | — | — | — |
| `sequence` | `sequence` | `sa.Integer` | 非空；默认 `1`（Python 端） | `external_agent_invocation_execution_idx`（复合） | — |
| `retry_of` | `retry_of` | `StringUUID` | — | — | — |
| `message_id` | `message_id` | `sa.String(255)` | — | — | — |
| `remote_task_id` | `remote_task_id` | `sa.String(512)` | — | — | — |
| `remote_context_id` | `remote_context_id` | `sa.String(512)` | — | — | — |
| `submission_state` | `submission_state` | `sa.String(32)` | 非空；默认 `"prepared"`（Python 端） | — | — |
| `local_state` | `local_state` | `sa.String(32)` | 非空；默认 `"queued"`（Python 端） | `external_agent_invocation_local_budget_idx`（复合） | — |
| `remote_state` | `remote_state` | `sa.String(32)` | — | — | — |
| `cancel_state` | `cancel_state` | `sa.String(32)` | 非空；默认 `"not_requested"`（Python 端） | — | — |
| `version` | `version` | `sa.Integer` | 非空；默认 `1`（Python 端） | — | — |
| `test_generation` | `test_generation` | `sa.Integer` | — | — | — |
| `tracing_enabled` | `tracing_enabled` | `sa.Boolean` | 非空；默认 `False`（Python 端） | — | — |
| `request_payload` | `request_payload` | `AdjustedJSON()` | 非空；默认 `dict`（Python 端） | — | — |
| `runtime_snapshot` | `runtime_snapshot` | `AdjustedJSON()` | 非空；默认 `dict`（Python 端） | — | — |
| `job_config` | `job_config` | `AdjustedJSON()` | 非空；默认 `dict`（Python 端） | — | — |
| `response_payload` | `response_payload` | `AdjustedJSON()` | — | — | — |
| `outputs` | `outputs` | `AdjustedJSON()` | — | — | — |
| `asset_snapshot` | `asset_snapshot` | `AdjustedJSON()` | 非空；默认 `dict`（Python 端） | — | — |
| `error_code` | `error_code` | `sa.String(96)` | — | — | — |
| `error_message` | `error_message` | `sa.Text` | — | — | — |
| `started_at` | `started_at` | `sa.DateTime` | — | — | — |
| `dispatched_at` | `dispatched_at` | `sa.DateTime` | — | `external_agent_invocation_asset_time_idx`（复合） `external_agent_invocation_app_time_idx`（复合） | — |
| `ended_at` | `ended_at` | `sa.DateTime` | — | — | — |
| `local_wait_ended_at` | `local_wait_ended_at` | `sa.DateTime` | — | — | — |
| `wait_deadline` | `wait_deadline` | `sa.DateTime` | — | — | — |
| `logical_deadline` | `logical_deadline` | `sa.DateTime` | — | `external_agent_invocation_local_budget_idx`（复合） | — |
| `tracking_deadline` | `tracking_deadline` | `sa.DateTime` | — | — | — |
| `cancellation_deadline` | `cancellation_deadline` | `sa.DateTime` | — | — | — |
| `retention_expires_at` | `retention_expires_at` | `sa.DateTime` | — | `external_agent_invocation_retention_idx`（复合） | — |
| `test_expires_at` | `test_expires_at` | `sa.DateTime` | — | `external_agent_invocation_retention_idx`（复合） | — |
| `deleted_at` | `deleted_at` | `sa.DateTime` | — | — | — |
| `background_queries` | `background_queries` | `sa.Integer` | 非空；默认 `0`（Python 端） | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；默认 `naive_utc_now`（Python 端） | — | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空；默认 `naive_utc_now`（Python 端） | — | — |

索引明细：

- `external_agent_invocation_request_uq`：唯一约束；列：`tenant_id`、`request_key`。
- `external_agent_invocation_asset_time_idx`：列：`tenant_id`、`agent_id`、`dispatched_at`。
- `external_agent_invocation_app_time_idx`：列：`tenant_id`、`agent_id`、`app_id`、`dispatched_at`。
- `external_agent_invocation_run_idx`：列：`tenant_id`、`workflow_run_id`、`node_execution_id`。
- `external_agent_invocation_execution_idx`：列：`tenant_id`、`execution_key`、`sequence`。
- `external_agent_invocation_retention_idx`：列：`retention_expires_at`、`test_expires_at`。
- `external_agent_invocation_local_budget_idx`：列：`local_state`、`logical_deadline`。

## external_agent_operations

来源：`api/models/external_agent.py:80-94`（模型类 `ExternalAgentOperation`），9 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`external_agent_operations_pkey`）；非空 | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `external_agent_operation_key_uq`（唯一，复合） | — |
| `actor_id` | `actor_id` | `StringUUID` | 非空 | `external_agent_operation_key_uq`（唯一，复合） | — |
| `kind` | `kind` | `sa.String(32)` | 非空 | `external_agent_operation_key_uq`（唯一，复合） | — |
| `idempotency_key` | `idempotency_key` | `sa.String(255)` | 非空 | `external_agent_operation_key_uq`（唯一，复合） | — |
| `fingerprint` | `fingerprint` | `sa.String(64)` | 非空 | — | — |
| `resource_id` | `resource_id` | `StringUUID` | 非空 | — | — |
| `result` | `result` | `AdjustedJSON()` | 非空 | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；默认 `naive_utc_now`（Python 端） | — | — |

索引明细：

- `external_agent_operation_key_uq`：唯一约束；列：`tenant_id`、`actor_id`、`kind`、`idempotency_key`。

## external_agent_commands

来源：`api/models/external_agent.py:182-207`（模型类 `ExternalAgentCommand`），16 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`external_agent_commands_pkey`）；非空 | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `external_agent_command_key_uq`（唯一，复合） `external_agent_command_io_capacity_idx`（复合） `external_agent_command_invocation_idx`（复合） | — |
| `invocation_id` | `invocation_id` | `StringUUID` | 非空 | `external_agent_command_invocation_idx`（复合） | — |
| `command_key` | `command_key` | `sa.String(255)` | 非空 | `external_agent_command_key_uq`（唯一，复合） | — |
| `kind` | `kind` | `sa.String(32)` | 非空 | `external_agent_command_io_capacity_idx`（复合） `external_agent_command_invocation_idx`（复合） | — |
| `next_run_at` | `next_run_at` | `sa.DateTime` | 非空 | `external_agent_command_due_idx`（复合） `external_agent_command_publish_idx`（复合） | — |
| `state` | `state` | `sa.String(24)` | 非空；默认 `"ready"`（Python 端） | `external_agent_command_due_idx`（复合） `external_agent_command_publish_idx`（复合） `external_agent_command_io_capacity_idx`（复合） | — |
| `lease_token` | `lease_token` | `StringUUID` | — | — | — |
| `lease_until` | `lease_until` | `sa.DateTime` | — | `external_agent_command_io_capacity_idx`（复合） | — |
| `fence` | `fence` | `sa.Integer` | 非空；默认 `0`（Python 端） | — | — |
| `attempts` | `attempts` | `sa.Integer` | 非空；默认 `0`（Python 端） | — | — |
| `background` | `background` | `sa.Boolean` | 非空；默认 `False`（Python 端） | — | — |
| `publish_after` | `publish_after` | `sa.DateTime` | — | `external_agent_command_publish_idx`（复合） | — |
| `endpoint_key` | `endpoint_key` | `sa.String(64)` | — | — | — |
| `payload` | `payload` | `AdjustedJSON()` | 非空；默认 `dict`（Python 端） | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；默认 `naive_utc_now`（Python 端） | — | — |

索引明细：

- `external_agent_command_key_uq`：唯一约束；列：`tenant_id`、`command_key`。
- `external_agent_command_due_idx`：列：`state`、`next_run_at`。
- `external_agent_command_publish_idx`：列：`state`、`publish_after`、`next_run_at`。
- `external_agent_command_io_capacity_idx`：列：`tenant_id`、`state`、`kind`、`lease_until`。
- `external_agent_command_invocation_idx`：列：`tenant_id`、`invocation_id`、`kind`。

## external_agent_context_slots

来源：`api/models/external_agent.py:160-179`（模型类 `ExternalAgentContextSlot`），16 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `key` | `key` | `sa.String(64)` | 主键（`external_agent_context_slots_pkey`）；非空 | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `external_agent_context_conversation_idx`（复合） | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | — | — |
| `conversation_id` | `conversation_id` | `StringUUID` | 非空 | `external_agent_context_conversation_idx`（复合） | — |
| `node_id` | `node_id` | `sa.String(255)` | 非空 | — | — |
| `agent_id` | `agent_id` | `StringUUID` | 非空 | — | — |
| `connection_revision_id` | `connection_revision_id` | `StringUUID` | 非空 | — | — |
| `binding_epoch` | `binding_epoch` | `sa.String(255)` | 非空 | — | — |
| `frame_scope` | `frame_scope` | `sa.String(255)` | 非空；默认 `"root"`（Python 端） | — | — |
| `server_context_id` | `server_context_id` | `sa.String(512)` | — | — | — |
| `reserved_invocation_id` | `reserved_invocation_id` | `StringUUID` | — | — | — |
| `unresolved` | `unresolved` | `sa.Boolean` | 非空；默认 `False`（Python 端） | — | — |
| `version` | `version` | `sa.Integer` | 非空；默认 `1`（Python 端） | — | — |
| `deleted_at` | `deleted_at` | `sa.DateTime` | — | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；默认 `naive_utc_now`（Python 端） | — | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空；默认 `naive_utc_now`（Python 端） | — | — |

索引明细：

- `external_agent_context_conversation_idx`：列：`tenant_id`、`conversation_id`。

## external_agent_file_leases

来源：`api/models/external_agent.py:223-251`（模型类 `ExternalAgentFileLease`），22 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`external_agent_file_leases_pkey`）；非空 | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | — | — |
| `file_id` | `file_id` | `StringUUID` | 非空 | — | — |
| `owner_id` | `owner_id` | `StringUUID` | 非空 | — | — |
| `purpose` | `purpose` | `sa.String(24)` | 非空 | — | — |
| `expires_at` | `expires_at` | `sa.DateTime` | 非空 | `external_agent_file_lease_expiry_idx`（复合） | — |
| `invocation_id` | `invocation_id` | `StringUUID` | — | `external_agent_stored_part_uq`（唯一，复合） | — |
| `agent_id` | `agent_id` | `StringUUID` | — | — | — |
| `page_session_id` | `page_session_id` | `sa.String(255)` | — | — | — |
| `artifact_id` | `artifact_id` | `sa.String(512)` | — | `external_agent_stored_part_uq`（唯一，复合） | — |
| `part_index` | `part_index` | `sa.Integer` | — | `external_agent_stored_part_uq`（唯一，复合） | — |
| `file_value` | `file_value` | `AdjustedJSON()` | — | — | — |
| `size` | `size` | `sa.BigInteger` | — | — | — |
| `media_type` | `media_type` | `sa.String(255)` | — | — | — |
| `storage_key` | `storage_key` | `sa.Text` | — | — | — |
| `content_hash` | `content_hash` | `sa.String(64)` | — | — | — |
| `write_state` | `write_state` | `sa.String(16)` | 非空；默认 `"committed"`（Python 端） | — | — |
| `write_lease_until` | `write_lease_until` | `sa.DateTime` | — | — | — |
| `cleanup_after` | `cleanup_after` | `sa.DateTime` | — | — | — |
| `temporary_copy` | `temporary_copy` | `sa.Boolean` | 非空；默认 `True`（Python 端） | — | — |
| `released_at` | `released_at` | `sa.DateTime` | — | `external_agent_file_lease_expiry_idx`（复合） | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；默认 `naive_utc_now`（Python 端） | — | — |

索引明细：

- `external_agent_file_lease_expiry_idx`：列：`expires_at`、`released_at`。
- `external_agent_stored_part_uq`：唯一约束；列：`invocation_id`、`artifact_id`、`part_index`。

## external_agent_data_tombstones

来源：`api/models/external_agent_trace.py:152-160`（模型类 `ExternalAgentDataTombstone`），5 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`external_agent_data_tombstones_pkey`）；非空 | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `external_data_tombstone_uq`（唯一，复合） | — |
| `owner_kind` | `owner_kind` | `sa.String(32)` | 非空 | `external_data_tombstone_uq`（唯一，复合） | — |
| `owner_id` | `owner_id` | `sa.String(255)` | 非空 | `external_data_tombstone_uq`（唯一，复合） | — |
| `deleted_at` | `deleted_at` | `sa.DateTime` | 非空 | — | — |

索引明细：

- `external_data_tombstone_uq`：唯一约束；列：`tenant_id`、`owner_kind`、`owner_id`。

## external_agent_connection_revisions

来源：`api/models/external_agent.py:36-55`（模型类 `ExternalAgentConnectionRevision`），16 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`external_agent_connection_revisions_pkey`）；非空 | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `external_agent_revision_owner_idx`（复合） | — |
| `agent_id` | `agent_id` | `StringUUID` | 非空 | `external_agent_revision_owner_idx`（复合） | — |
| `endpoint` | `endpoint` | `sa.Text` | 非空 | — | — |
| `interface_url` | `interface_url` | `sa.Text` | 非空 | — | — |
| `auth_type` | `auth_type` | `sa.String(16)` | 非空 | — | — |
| `credential_ciphertext` | `credential_ciphertext` | `sa.Text` | — | — | — |
| `agent_card` | `agent_card` | `AdjustedJSON()` | 非空 | — | — |
| `capabilities` | `capabilities` | `AdjustedJSON()` | 非空 | — | — |
| `fingerprint` | `fingerprint` | `sa.String(64)` | 非空 | — | — |
| `auth_check` | `auth_check` | `sa.String(32)` | 非空 | — | — |
| `created_by` | `created_by` | `StringUUID` | 非空 | — | — |
| `verified_at` | `verified_at` | `sa.DateTime` | 非空 | — | — |
| `profile` | `profile` | `sa.String(64)` | 非空；默认 `"a2a-1.0-http-json.v1"`（Python 端） | — | — |
| `secret_cleared_at` | `secret_cleared_at` | `sa.DateTime` | — | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；默认 `naive_utc_now`（Python 端） | `external_agent_revision_owner_idx`（复合） | — |

索引明细：

- `external_agent_revision_owner_idx`：列：`tenant_id`、`agent_id`、`created_at`。

## external_agent_verifications

来源：`api/models/external_agent.py:58-77`（模型类 `ExternalAgentVerification`），16 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`external_agent_verifications_pkey`）；非空 | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | — | — |
| `actor_id` | `actor_id` | `StringUUID` | 非空 | — | — |
| `endpoint` | `endpoint` | `sa.Text` | 非空 | — | — |
| `interface_url` | `interface_url` | `sa.Text` | 非空 | — | — |
| `auth_type` | `auth_type` | `sa.String(16)` | 非空 | — | — |
| `credential_ciphertext` | `credential_ciphertext` | `sa.Text` | — | — | — |
| `auth_check` | `auth_check` | `sa.String(32)` | 非空 | — | — |
| `agent_card` | `agent_card` | `AdjustedJSON()` | 非空 | — | — |
| `capabilities` | `capabilities` | `AdjustedJSON()` | 非空 | — | — |
| `fingerprint` | `fingerprint` | `sa.String(64)` | 非空 | — | — |
| `expires_at` | `expires_at` | `sa.DateTime` | 非空 | `external_agent_verification_expiry_idx` | — |
| `agent_id` | `agent_id` | `StringUUID` | — | — | — |
| `expected_connection_revision_id` | `expected_connection_revision_id` | `StringUUID` | — | — | — |
| `consumed_at` | `consumed_at` | `sa.DateTime` | — | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；默认 `naive_utc_now`（Python 端） | — | — |

## external_agent_tracing_configs

来源：`api/models/external_agent_trace.py:87-99`（模型类 `ExternalAgentTracingConfig`），9 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`external_agent_tracing_configs_pkey`）；非空 | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `external_trace_config_uq`（唯一，复合） | — |
| `agent_id` | `agent_id` | `StringUUID` | 非空 | `external_trace_config_uq`（唯一，复合） | — |
| `provider` | `provider` | `sa.String(32)` | 非空 | `external_trace_config_uq`（唯一，复合） | — |
| `encrypted_config` | `encrypted_config` | `AdjustedJSON()` | 非空 | — | — |
| `enabled` | `enabled` | `sa.Boolean` | 非空；默认 `False`（Python 端） | — | — |
| `capture_content` | `capture_content` | `sa.Boolean` | 非空；默认 `False`（Python 端） | — | — |
| `revision` | `revision` | `sa.Integer` | 非空；默认 `1`（Python 端） | — | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空；默认 `naive_utc_now`（Python 端） | — | — |

索引明细：

- `external_trace_config_uq`：唯一约束；列：`tenant_id`、`agent_id`、`provider`。

## external_agent_trace_records

来源：`api/models/external_agent_trace.py:19-32`（模型类 `ExternalAgentTraceRecord`），10 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `invocation_id` | `invocation_id` | `StringUUID` | 主键（`external_agent_trace_records_pkey`）；非空 | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `external_agent_trace_owner_idx`（复合） | — |
| `agent_id` | `agent_id` | `StringUUID` | 非空 | `external_agent_trace_owner_idx`（复合） | — |
| `state` | `state` | `sa.String(24)` | 非空 | — | — |
| `revision` | `revision` | `sa.Integer` | 非空；默认 `0`（Python 端） | — | — |
| `targets_frozen` | `targets_frozen` | `sa.Boolean` | 非空；默认 `False`（Python 端） | — | — |
| `payload_bytes` | `payload_bytes` | `sa.BigInteger` | 非空；默认 `0`（Python 端） | — | — |
| `diagnostics` | `diagnostics` | `AdjustedJSON()` | 非空；默认 `list`（Python 端） | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；默认 `naive_utc_now`（Python 端） | `external_agent_trace_owner_idx`（复合） | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空；默认 `naive_utc_now`（Python 端） | — | — |

索引明细：

- `external_agent_trace_owner_idx`：列：`tenant_id`、`agent_id`、`created_at`。

## external_agent_trace_steps

来源：`api/models/external_agent_trace.py:51-72`（模型类 `ExternalAgentTraceStep`），18 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`external_agent_trace_steps_pkey`）；非空 | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `external_trace_step_uq`（唯一，复合） | — |
| `invocation_id` | `invocation_id` | `StringUUID` | 非空 | `external_trace_step_uq`（唯一，复合） | — |
| `step_key` | `step_key` | `sa.String(64)` | 非空 | `external_trace_step_uq`（唯一，复合） | — |
| `payload_hash` | `payload_hash` | `sa.String(64)` | 非空 | — | — |
| `trace_path` | `trace_path` | `AdjustedJSON()` | 非空 | — | — |
| `remote_trace_id` | `remote_trace_id` | `sa.String(512)` | 非空 | — | — |
| `remote_step_id` | `remote_step_id` | `sa.String(512)` | 非空 | — | — |
| `parent_step_id` | `parent_step_id` | `sa.String(512)` | — | — | — |
| `resolved_parent_key` | `resolved_parent_key` | `sa.String(64)` | — | — | — |
| `kind` | `kind` | `sa.String(32)` | — | — | — |
| `name` | `name` | `sa.String(512)` | — | — | — |
| `started_at` | `started_at` | `sa.DateTime` | — | — | — |
| `ended_at` | `ended_at` | `sa.DateTime` | — | — | — |
| `status` | `status` | `sa.String(64)` | — | — | — |
| `error` | `error` | `sa.Text` | — | — | — |
| `total_tokens` | `total_tokens` | `sa.BigInteger` | — | — | — |
| `raw_data` | `raw_data` | `AdjustedJSON()` | 非空 | — | — |

索引明细：

- `external_trace_step_uq`：唯一约束；列：`tenant_id`、`invocation_id`、`step_key`。

## external_agent_trace_targets

来源：`api/models/external_agent_trace.py:133-149`（模型类 `ExternalAgentTraceTarget`），10 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`external_agent_trace_targets_pkey`）；非空 | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `external_trace_target_uq`（唯一，复合） | — |
| `invocation_id` | `invocation_id` | `StringUUID` | 非空 | `external_trace_target_uq`（唯一，复合） | — |
| `target_kind` | `target_kind` | `sa.String(16)` | 非空 | `external_trace_target_uq`（唯一，复合） | — |
| `target_id` | `target_id` | `StringUUID` | 非空 | `external_trace_target_uq`（唯一，复合） | — |
| `provider` | `provider` | `sa.String(32)` | 非空 | — | — |
| `config_revision` | `config_revision` | `sa.String(64)` | 非空 | — | — |
| `encrypted_config` | `encrypted_config` | `AdjustedJSON()` | 非空 | — | — |
| `capture_content` | `capture_content` | `sa.Boolean` | 非空 | — | — |
| `capture_policy` | `capture_policy` | `AdjustedJSON()` | — | — | — |

索引明细：

- `external_trace_target_uq`：唯一约束；列：`tenant_id`、`invocation_id`、`target_kind`、`target_id`。

## external_agent_trace_deliveries

来源：`api/models/external_agent_trace.py:102-130`（模型类 `ExternalAgentTraceDelivery`），21 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`external_agent_trace_deliveries_pkey`）；非空 | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `external_trace_delivery_uq`（唯一，复合） `external_trace_delivery_invocation_idx`（复合） | — |
| `invocation_id` | `invocation_id` | `StringUUID` | 非空 | `external_trace_delivery_invocation_idx`（复合） | — |
| `delivery_key` | `delivery_key` | `sa.String(64)` | 非空 | `external_trace_delivery_uq`（唯一，复合） | — |
| `target_kind` | `target_kind` | `sa.String(16)` | 非空 | — | — |
| `target_id` | `target_id` | `StringUUID` | 非空 | — | — |
| `provider` | `provider` | `sa.String(32)` | 非空 | — | — |
| `config_revision` | `config_revision` | `sa.String(64)` | 非空 | — | — |
| `payload_revision` | `payload_revision` | `sa.Integer` | 非空 | — | — |
| `encrypted_config` | `encrypted_config` | `AdjustedJSON()` | 非空 | — | — |
| `trace_payload` | `trace_payload` | `AdjustedJSON()` | 非空 | — | — |
| `capture_content` | `capture_content` | `sa.Boolean` | 非空 | — | — |
| `state` | `state` | `sa.String(24)` | 非空；默认 `"pending"`（Python 端） | `external_trace_delivery_due_idx`（复合） | — |
| `attempts` | `attempts` | `sa.Integer` | 非空；默认 `0`（Python 端） | — | — |
| `lease_token` | `lease_token` | `StringUUID` | — | — | — |
| `lease_until` | `lease_until` | `sa.DateTime` | — | — | — |
| `next_attempt_at` | `next_attempt_at` | `sa.DateTime` | — | `external_trace_delivery_due_idx`（复合） | — |
| `error_code` | `error_code` | `sa.String(96)` | — | — | — |
| `trace_url` | `trace_url` | `sa.Text` | — | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；默认 `naive_utc_now`（Python 端） | — | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空；默认 `naive_utc_now`（Python 端） | — | — |

索引明细：

- `external_trace_delivery_uq`：唯一约束；列：`tenant_id`、`delivery_key`。
- `external_trace_delivery_due_idx`：列：`state`、`next_attempt_at`。
- `external_trace_delivery_invocation_idx`：列：`tenant_id`、`invocation_id`。

## external_agent_trace_receipts

来源：`api/models/external_agent_trace.py:35-48`（模型类 `ExternalAgentTraceReceipt`），8 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`external_agent_trace_receipts_pkey`）；非空 | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `external_trace_receipt_uq`（唯一，复合） | — |
| `invocation_id` | `invocation_id` | `StringUUID` | 非空 | `external_trace_receipt_uq`（唯一，复合） | — |
| `receipt_key` | `receipt_key` | `sa.String(64)` | 非空 | `external_trace_receipt_uq`（唯一，复合） | — |
| `payload_hash` | `payload_hash` | `sa.String(64)` | 非空 | — | — |
| `source_id` | `source_id` | `sa.String(512)` | 非空 | — | — |
| `dialect` | `dialect` | `sa.String(32)` | 非空 | — | — |
| `received_at` | `received_at` | `sa.DateTime` | 非空 | — | — |

索引明细：

- `external_trace_receipt_uq`：唯一约束；列：`tenant_id`、`invocation_id`、`receipt_key`。

## external_agent_trace_usage_summaries

来源：`api/models/external_agent_trace.py:75-84`（模型类 `ExternalAgentTraceUsageSummary`），7 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `invocation_id` | `invocation_id` | `StringUUID` | 主键（`external_agent_trace_usage_summaries_pkey`）；非空 | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | — | — |
| `total_tokens` | `total_tokens` | `sa.BigInteger` | 非空 | — | — |
| `source_path` | `source_path` | `sa.String(512)` | 非空 | — | — |
| `adapter` | `adapter` | `sa.String(128)` | 非空 | — | — |
| `revision` | `revision` | `sa.Integer` | 非空 | — | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空 | — | — |

## external_workflow_budgets

来源：`api/models/external_agent.py:210-220`（模型类 `ExternalWorkflowBudget`），6 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `workflow_run_id` | `workflow_run_id` | `StringUUID` | 主键（`external_workflow_budgets_pkey`）；非空 | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | — | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | — | — |
| `deadline` | `deadline` | `sa.DateTime` | 非空 | — | — |
| `human_pause_started_at` | `human_pause_started_at` | `sa.DateTime` | — | — | — |
| `version` | `version` | `sa.Integer` | 非空；默认 `0`（Python 端） | — | — |

## application_trace_runs

来源：`api/models/application_trace.py:18-55`（模型类 `ApplicationTraceRun`），30 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`application_trace_runs_pkey`）；非空 | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `application_trace_source_unique`（唯一，复合） | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `application_trace_source_unique`（唯一，复合） | — |
| `source_kind` | `source_kind` | `sa.String(16)` | 非空 | `application_trace_source_unique`（唯一，复合） | — |
| `source_id` | `source_id` | `StringUUID` | 非空 | `application_trace_source_unique`（唯一，复合） | — |
| `provider` | `provider` | `sa.String(32)` | 非空 | — | — |
| `config_revision` | `config_revision` | `sa.String(64)` | 非空 | — | — |
| `provider_config` | `provider_config` | `sa.JSON` | 非空 | — | — |
| `trace_id` | `trace_id` | `sa.String(32)` | 非空 | — | — |
| `root_span_id` | `root_span_id` | `sa.String(16)` | 非空 | — | — |
| `session_id` | `session_id` | `sa.String(255)` | 非空 | — | — |
| `capture_content` | `capture_content` | `sa.Boolean` | 非空 | — | — |
| `capture_agent` | `capture_agent` | `sa.Boolean` | 非空；默认 `True`（Python 端） | — | — |
| `state` | `state` | `sa.String(24)` | 非空；默认 `"collecting"`（Python 端） | `application_trace_delivery_idx`（复合） | — |
| `outer_trace` | `outer_trace` | `sa.JSON` | — | — | — |
| `span_count` | `span_count` | `sa.Integer` | 非空；默认 `0`（Python 端） | — | — |
| `payload_bytes` | `payload_bytes` | `sa.BigInteger` | 非空；默认 `0`（Python 端） | — | — |
| `attempts` | `attempts` | `sa.Integer` | 非空；默认 `0`（Python 端） | — | — |
| `error_code` | `error_code` | `sa.String(96)` | — | — | — |
| `trace_url` | `trace_url` | `sa.Text` | — | — | — |
| `provider_trace_id` | `provider_trace_id` | `sa.String(255)` | — | — | — |
| `span_urls` | `span_urls` | `sa.JSON` | 非空；默认 `dict`（Python 端） | — | — |
| `export_token` | `export_token` | `StringUUID` | — | — | — |
| `export_started_at` | `export_started_at` | `sa.DateTime` | — | — | — |
| `export_heartbeat_at` | `export_heartbeat_at` | `sa.DateTime` | — | — | — |
| `next_attempt_at` | `next_attempt_at` | `sa.DateTime` | — | `application_trace_delivery_idx`（复合） | — |
| `accepted_at` | `accepted_at` | `sa.DateTime` | — | — | — |
| `terminal_at` | `terminal_at` | `sa.DateTime` | — | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；默认 `naive_utc_now`（Python 端） | `application_trace_retention_idx` | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空；默认 `naive_utc_now`（Python 端） | — | — |

索引明细：

- `application_trace_source_unique`：唯一约束；列：`tenant_id`、`app_id`、`source_kind`、`source_id`。
- `application_trace_delivery_idx`：列：`state`、`next_attempt_at`。

## application_trace_invocations

来源：`api/models/application_trace.py:58-71`（模型类 `ApplicationTraceInvocation`），10 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`application_trace_invocations_pkey`）；非空 | — | — |
| `run_id` | `run_id` | `StringUUID` | 非空 | `application_trace_invocation_run_idx` | — |
| `agent_id` | `agent_id` | `StringUUID` | 非空 | — | — |
| `parent_span_id` | `parent_span_id` | `sa.String(16)` | 非空 | — | — |
| `span_id` | `span_id` | `sa.String(16)` | 非空 | — | — |
| `node_execution_id` | `node_execution_id` | `StringUUID` | — | — | — |
| `attempt` | `attempt` | `sa.Integer` | 非空 | — | — |
| `finalized` | `finalized` | `sa.Boolean` | 非空；默认 `False`（Python 端） | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；默认 `naive_utc_now`（Python 端） | — | — |
| `finalized_at` | `finalized_at` | `sa.DateTime` | — | — | — |

## application_trace_batches

来源：`api/models/application_trace.py:74-84`（模型类 `ApplicationTraceBatch`），7 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`application_trace_batches_pkey`）；非空 | — | — |
| `run_id` | `run_id` | `StringUUID` | 非空 | `application_trace_batch_run_idx`（复合） | — |
| `invocation_id` | `invocation_id` | `StringUUID` | 非空 | — | — |
| `payload_hash` | `payload_hash` | `sa.String(64)` | 非空 | — | — |
| `spans` | `spans` | `sa.JSON` | 非空 | — | — |
| `final` | `final` | `sa.Boolean` | 非空 | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；默认 `naive_utc_now`（Python 端） | `application_trace_batch_run_idx`（复合） | — |

索引明细：

- `application_trace_batch_run_idx`：列：`run_id`、`created_at`。

## trace_app_config

来源：`api/models/model.py:2628-2652`（模型类 `TraceAppConfig`），7 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`tracing_app_config_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `trace_app_config_app_id_idx` `trace_app_config_app_provider_uq`（唯一，复合） | — |
| `tracing_provider` | `tracing_provider` | `String(255)` | — | `trace_app_config_app_provider_uq`（唯一，复合） | — |
| `tracing_config` | `tracing_config` | `sa.JSON` | — | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `is_active` | `is_active` | `sa.Boolean` | 非空；默认 `True`（Python 端） | — | — |

索引明细：

- `trace_app_config_app_provider_uq`：唯一；列：`app_id`、`tracing_provider`。

## 来源

- [1] [oss] langgenius/dify（修改版 Apache 2.0：附加多租户运营与 LOGO 条款，其余遵循 Apache 2.0）commit `c352bd2` 的 `api/models/`：各表的「来源」行给出模型类定义所在的文件与行号。列继承：`id`、`created_at`、`updated_at` 三列可继承自 DefaultFieldsMixin（`api/models/base.py:27-53`）、DefaultFieldsDCMixin（`api/models/base.py:60-90`）、AgentDefaultFieldsDCMixin（`api/models/agent.py:155-180`），继承它们的表在表注里写明。 可空性、默认值语义按 SQLAlchemy 2.0.49（`api/uv.lock` 锁定）的 `orm/properties.py` 移植，类型方言映射在 `api/models/types.py`，约束命名约定在 `api/models/engine.py`。
