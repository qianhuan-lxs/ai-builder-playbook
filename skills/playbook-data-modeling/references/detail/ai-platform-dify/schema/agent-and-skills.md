# dify 表结构：Agent 与技能

> 表由 SQLAlchemy 2.0 声明式模型定义（api/models/*.py 的 mapped_column），本文件逐列照录模型声明，由 `scripts/extract/ai-platform-dify.mjs` 从源码提取，不做概括；生产库的实际结构由 Alembic 迁移链演进，与模型的列级差异由提取脚本的交叉校验报告。 [1]

> 基线：langgenius/dify @ c352bd2（修改版 Apache 2.0；GitHub tarball 只读快照）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

本子域 15 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列名与字段名**：列名默认等于模型类里的 Python 属性名；个别列显式改名（私有属性映射公开列，如 `_features` → `features`），「Python 字段」列照录属性名。
- **类型**：照录 `mapped_column(...)` 的类型实参写法。自定义类型是 api/models/types.py 里的 TypeDecorator，方言映射照录自它的 `load_dialect_impl`：`StringUUID` 在 PostgreSQL 建为 `UUID`、其余库 `CHAR(36)`；`LongText` 建为 `TEXT`（MySQL `LONGTEXT`）；`EnumText(枚举, length=N)` 建为 `VARCHAR(N)`，不传 length 时取 `max(最长枚举值长度, 20)`；`AdjustedJSON` 在 PostgreSQL 建为 `JSONB`、其余库 `JSON`；`FrozenPydanticModelColumn` 建为 `TEXT`（MySQL `LONGTEXT`）。
- **可空性**：SQLAlchemy 2.0 由注解决定——`Mapped[str | None]` 可空，`Mapped[str]`、`Mapped[Any]` 非空（锁定的 SQLAlchemy 2.0.49 orm/properties.py：`nullable = includes_none(annotation)`），显式 `nullable=` 实参覆盖两者；「非空」按生效结果写。未写类型实参的列按注解推导类型，本项目仅两处 `Mapped[int]` → `Integer`，在类型格标注。
- **约束与默认值**：主键、唯一约束的名称照录 `__table_args__`；未显式命名的按 api/models/engine.py 的命名约定派生（`uq_<表>_<首列>_key`、`<表>_pkey`）。默认值区分两端：Python 端（`insert_default` / 非 None 的 `default` / `default_factory`，构造或 insert 时应用）写「默认 `表达式`（Python 端）」；数据库端（`server_default`，进 DDL）写「数据库端默认 `表达式`」；`default=None` 只做 dataclass 占位，不产生默认。「更新时刷新」是 `onupdate=`，UPDATE 时执行，不进 DDL。
- **索引**：来自 `__table_args__` 的 `sa.Index` / `Index` / `adjusted_json_index(...)`（后者仅在 PostgreSQL 生成 GIN，其他方言该索引为 None）。未显式命名的索引按 api/models/engine.py 的命名约定派生为 `表_列0_列N_idx`（只有纯列参与命名，`sa.desc(...)` 之类的表达式列不参与，SQLAlchemy 2.0.49 sql/naming.py 的 `column_0_N_name` 取 `const.columns` 的名字）；唯一约束由唯一索引支撑，成员列在「索引」格标出；复合、带条件（`postgresql_where`）的在「索引明细」展开。模型里的 relationship() 不建列，在表尾单独列出。

## agents

来源：`api/models/agent.py:183-263`（模型类 `Agent`），26 列。`id`、`created_at`、`updated_at` 三列继承自 AgentDefaultFieldsDCMixin（`api/models/agent.py:155-180`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`agent_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | `agent_tenant_updated_at_idx`（复合） `agent_tenant_invitable_idx`（复合） | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `agents_tenant_id_key`（唯一，复合） `agent_tenant_updated_at_idx`（复合） `agent_tenant_scope_idx`（复合） `agent_tenant_workflow_id_idx`（复合） `agent_tenant_app_id_idx`（复合） `agent_tenant_backing_app_id_idx`（复合） `agent_tenant_invitable_idx`（复合） | — |
| `name` | `name` | `String(255)` | 非空 | — | — |
| `description` | `description` | `LongText` | 非空；默认 `""`（Python 端） | — | — |
| `role` | `role` | `String(255)` | 非空；默认 `""`（Python 端） | — | — |
| `icon_type` | `icon_type` | `EnumText(AgentIconType, length=32)` | — | — | — |
| `icon` | `icon` | `String(255)` | — | — | Icon payload interpreted by icon_type: emoji character, image file id, or external URL. |
| `icon_background` | `icon_background` | `String(255)` | — | — | — |
| `agent_kind` | `agent_kind` | `EnumText(AgentKind, length=32)` | 非空；默认 `AgentKind.DIFY_AGENT`（Python 端） | — | — |
| `scope` | `scope` | `EnumText(AgentScope, length=32)` | 非空 | `agent_tenant_scope_idx`（复合） `agent_tenant_invitable_idx`（复合） | — |
| `source` | `source` | `EnumText(AgentSource, length=32)` | 非空 | — | — |
| `app_id` | `app_id` | `StringUUID` | — | `agent_tenant_app_id_idx`（复合） | — |
| `backing_app_id` | `backing_app_id` | `StringUUID` | — | `agent_tenant_backing_app_id_idx`（复合） | — |
| `workflow_id` | `workflow_id` | `StringUUID` | — | `agent_tenant_workflow_id_idx`（复合） | — |
| `workflow_node_id` | `workflow_node_id` | `String(255)` | — | — | — |
| `active_config_snapshot_id` | `active_config_snapshot_id` | `StringUUID` | — | `agent_active_config_snapshot_id_idx` | — |
| `active_config_has_model` | `active_config_has_model` | `sa.Boolean` | 非空；默认 `False`（Python 端）；数据库端默认 `sa.false()` | `agent_tenant_invitable_idx`（复合） | — |
| `active_config_is_published` | `active_config_is_published` | `sa.Boolean` | 非空；默认 `False`（Python 端）；数据库端默认 `sa.false()` | — | — |
| `status` | `status` | `EnumText(AgentStatus, length=32)` | 非空；默认 `AgentStatus.ACTIVE`（Python 端） | `agent_tenant_invitable_idx`（复合） | — |
| `roster_unique_name` | `roster_unique_name` | `String(255)` | — | `agents_tenant_id_key`（唯一，复合） | — |
| `created_by` | `created_by` | `StringUUID` | — | — | — |
| `updated_by` | `updated_by` | `StringUUID` | — | — | — |
| `archived_by` | `archived_by` | `StringUUID` | — | — | — |
| `archived_at` | `archived_at` | `DateTime` | — | — | — |

索引明细：

- `agents_tenant_id_key`：源码未命名，名字按 api/models/engine.py 的命名约定派生；唯一约束；列：`tenant_id`、`roster_unique_name`。
- `agent_tenant_updated_at_idx`：列：`tenant_id`、`updated_at`。
- `agent_tenant_scope_idx`：列：`tenant_id`、`scope`。
- `agent_tenant_workflow_id_idx`：列：`tenant_id`、`workflow_id`。
- `agent_tenant_app_id_idx`：列：`tenant_id`、`app_id`。
- `agent_tenant_backing_app_id_idx`：列：`tenant_id`、`backing_app_id`。
- `agent_tenant_invitable_idx`：列：`tenant_id`、`scope`、`status`、`active_config_has_model`、`updated_at`。

## agent_workspaces

来源：`api/models/agent.py:534-569`（模型类 `AgentWorkspace`），12 列。`id`、`created_at`、`updated_at` 三列继承自 AgentDefaultFieldsDCMixin（`api/models/agent.py:155-180`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`agent_workspace_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `agent_workspace_owner_active_unique`（唯一，复合） `agent_workspace_tenant_status_idx`（复合） `agent_workspace_tenant_app_status_idx`（复合） | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `agent_workspace_tenant_app_status_idx`（复合） | — |
| `owner_type` | `owner_type` | `EnumText(AgentWorkspaceOwnerType, length=32)` | 非空 | `agent_workspace_owner_active_unique`（唯一，复合） | — |
| `owner_id` | `owner_id` | `StringUUID` | 非空 | `agent_workspace_owner_active_unique`（唯一，复合） | — |
| `owner_scope_key` | `owner_scope_key` | `String(255)` | 非空 | `agent_workspace_owner_active_unique`（唯一，复合） | — |
| `backend_workspace_ref` | `backend_workspace_ref` | `String(255)` | 非空 | — | — |
| `status` | `status` | `EnumText(AgentWorkingResourceStatus, length=32)` | 非空；默认 `AgentWorkingResourceStatus.ACTIVE`（Python 端）；数据库端默认 `AgentWorkingResourceStatus.ACTIVE.value` | `agent_workspace_tenant_status_idx`（复合） `agent_workspace_tenant_app_status_idx`（复合） `agent_workspace_status_retired_idx`（复合） | — |
| `active_guard` | `active_guard` | `sa.SmallInteger` | 默认 `1`（Python 端）；数据库端默认 `"1"` | `agent_workspace_owner_active_unique`（唯一，复合） | — |
| `retired_at` | `retired_at` | `DateTime` | — | `agent_workspace_status_retired_idx`（复合） | — |

索引明细：

- `agent_workspace_owner_active_unique`：唯一；列：`tenant_id`、`owner_type`、`owner_id`、`owner_scope_key`、`active_guard`。
- `agent_workspace_tenant_status_idx`：列：`tenant_id`、`status`。
- `agent_workspace_tenant_app_status_idx`：列：`tenant_id`、`app_id`、`status`。
- `agent_workspace_status_retired_idx`：列：`status`、`retired_at`。

## agent_workspace_bindings

来源：`api/models/agent.py:572-608`（模型类 `AgentWorkspaceBinding`），16 列。`id`、`created_at`、`updated_at` 三列继承自 AgentDefaultFieldsDCMixin（`api/models/agent.py:155-180`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`agent_workspace_binding_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `agent_workspace_binding_workspace_status_idx`（复合） `agent_workspace_binding_agent_status_idx`（复合） | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | — | — |
| `workspace_id` | `workspace_id` | `StringUUID` | 非空 | `agent_workspace_binding_workspace_status_idx`（复合） | — |
| `agent_id` | `agent_id` | `StringUUID` | 非空 | `agent_workspace_binding_agent_status_idx`（复合） | — |
| `base_home_snapshot_id` | `base_home_snapshot_id` | `StringUUID` | — | — | — |
| `agent_config_version_id` | `agent_config_version_id` | `StringUUID` | 非空 | — | — |
| `agent_config_version_kind` | `agent_config_version_kind` | `EnumText(AgentConfigVersionKind, length=32)` | 非空 | — | — |
| `backend_binding_ref` | `backend_binding_ref` | `String(255)` | 非空 | — | — |
| `session_snapshot` | `session_snapshot` | `LongText` | — | — | — |
| `status` | `status` | `EnumText(AgentWorkingResourceStatus, length=32)` | 非空；默认 `AgentWorkingResourceStatus.ACTIVE`（Python 端）；数据库端默认 `AgentWorkingResourceStatus.ACTIVE.value` | `agent_workspace_binding_workspace_status_idx`（复合） `agent_workspace_binding_agent_status_idx`（复合） `agent_workspace_binding_status_retired_idx`（复合） | — |
| `retired_at` | `retired_at` | `DateTime` | — | `agent_workspace_binding_status_retired_idx`（复合） | — |
| `pending_form_id` | `pending_form_id` | `StringUUID` | — | — | — |
| `pending_tool_call_id` | `pending_tool_call_id` | `String(255)` | — | — | — |

索引明细：

- `agent_workspace_binding_workspace_status_idx`：列：`tenant_id`、`workspace_id`、`status`。
- `agent_workspace_binding_agent_status_idx`：列：`tenant_id`、`agent_id`、`status`。
- `agent_workspace_binding_status_retired_idx`：列：`status`、`retired_at`。

## agent_skill_bindings

来源：`api/models/skill.py:133-153`（模型类 `AgentSkillBinding`），8 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsMixin（`api/models/base.py:27-53`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`agent_skill_binding_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `agent_skill_binding_unique`（唯一，复合） `agent_skill_binding_priority_unique`（唯一，复合） `agent_skill_bindings_skill_idx`（复合） | — |
| `agent_id` | `agent_id` | `StringUUID` | 非空 | `agent_skill_binding_unique`（唯一，复合） `agent_skill_binding_priority_unique`（唯一，复合） | — |
| `skill_id` | `skill_id` | `StringUUID` | 非空 | `agent_skill_binding_unique`（唯一，复合） `agent_skill_bindings_skill_idx`（复合） | — |
| `priority` | `priority` | `sa.Integer` | 非空 | `agent_skill_binding_priority_unique`（唯一，复合） | — |
| `created_by` | `created_by` | `StringUUID` | — | — | — |

索引明细：

- `agent_skill_binding_unique`：唯一约束；列：`tenant_id`、`agent_id`、`skill_id`。
- `agent_skill_binding_priority_unique`：唯一约束；列：`tenant_id`、`agent_id`、`priority`。
- `agent_skill_bindings_skill_idx`：列：`tenant_id`、`skill_id`。

## agent_skill_binding_snapshots

来源：`api/models/skill.py:156-184`（模型类 `AgentSkillBindingSnapshot`），9 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsMixin（`api/models/base.py:27-53`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`agent_skill_binding_snapshot_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `agent_skill_binding_snapshot_skill_unique`（唯一，复合） `agent_skill_binding_snapshot_priority_unique`（唯一，复合） `agent_skill_binding_snapshots_agent_snapshot_idx`（复合） | — |
| `agent_id` | `agent_id` | `StringUUID` | 非空 | `agent_skill_binding_snapshot_skill_unique`（唯一，复合） `agent_skill_binding_snapshot_priority_unique`（唯一，复合） `agent_skill_binding_snapshots_agent_snapshot_idx`（复合） | — |
| `config_snapshot_id` | `config_snapshot_id` | `StringUUID` | 非空 | `agent_skill_binding_snapshot_skill_unique`（唯一，复合） `agent_skill_binding_snapshot_priority_unique`（唯一，复合） `agent_skill_binding_snapshots_agent_snapshot_idx`（复合） | — |
| `skill_id` | `skill_id` | `StringUUID` | 非空 | `agent_skill_binding_snapshot_skill_unique`（唯一，复合） | — |
| `priority` | `priority` | `sa.Integer` | 非空 | `agent_skill_binding_snapshot_priority_unique`（唯一，复合） | — |
| `created_by` | `created_by` | `StringUUID` | — | — | — |

索引明细：

- `agent_skill_binding_snapshot_skill_unique`：唯一约束；列：`tenant_id`、`agent_id`、`config_snapshot_id`、`skill_id`。
- `agent_skill_binding_snapshot_priority_unique`：唯一约束；列：`tenant_id`、`agent_id`、`config_snapshot_id`、`priority`。
- `agent_skill_binding_snapshots_agent_snapshot_idx`：列：`tenant_id`、`agent_id`、`config_snapshot_id`。

## agent_config_drafts

来源：`api/models/agent.py:341-372`（模型类 `AgentConfigDraft`），14 列。`id`、`created_at`、`updated_at` 三列继承自 AgentDefaultFieldsDCMixin（`api/models/agent.py:155-180`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`agent_config_draft_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `agent_config_draft_agent_type_account_unique`（唯一，复合） `agent_config_draft_tenant_agent_idx`（复合） `agent_config_draft_base_snapshot_idx`（复合） | — |
| `agent_id` | `agent_id` | `StringUUID` | 非空 | `agent_config_draft_agent_type_account_unique`（唯一，复合） `agent_config_draft_tenant_agent_idx`（复合） | — |
| `draft_type` | `draft_type` | `EnumText(AgentConfigDraftType, length=32)` | 非空 | `agent_config_draft_agent_type_account_unique`（唯一，复合） | — |
| `account_id` | `account_id` | `StringUUID` | — | — | — |
| `draft_owner_key` | `draft_owner_key` | `String(255)` | 非空；默认 `""`（Python 端） | `agent_config_draft_agent_type_account_unique`（唯一，复合） | — |
| `base_snapshot_id` | `base_snapshot_id` | `StringUUID` | — | `agent_config_draft_base_snapshot_idx`（复合） | — |
| `home_snapshot_id` | `home_snapshot_id` | `StringUUID` | — | — | — |
| `agent_workspace_binding_id` | `agent_workspace_binding_id` | `StringUUID` | — | — | — |
| `config_snapshot` | `config_snapshot` | `JSONModelColumn(AgentSoulConfig)` | 非空 | — | — |
| `created_by` | `created_by` | `StringUUID` | — | — | — |
| `updated_by` | `updated_by` | `StringUUID` | — | — | — |

索引明细：

- `agent_config_draft_agent_type_account_unique`：唯一约束；列：`tenant_id`、`agent_id`、`draft_type`、`draft_owner_key`。
- `agent_config_draft_tenant_agent_idx`：列：`tenant_id`、`agent_id`。
- `agent_config_draft_base_snapshot_idx`：列：`tenant_id`、`base_snapshot_id`。

## agent_config_revisions

来源：`api/models/agent.py:421-468`（模型类 `AgentConfigRevision`），11 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`agent_config_revision_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `agent_config_revision_tenant_agent_created_at_idx`（复合） `agent_config_revision_tenant_current_snapshot_created_at_idx`（复合） | — |
| `agent_id` | `agent_id` | `StringUUID` | 非空 | `agent_config_revision_agent_revision_unique`（唯一，复合） `agent_config_revision_tenant_agent_created_at_idx`（复合） | — |
| `previous_snapshot_id` | `previous_snapshot_id` | `StringUUID` | — | — | — |
| `current_snapshot_id` | `current_snapshot_id` | `StringUUID` | 非空 | `agent_config_revision_tenant_current_snapshot_created_at_idx`（复合） | — |
| `revision` | `revision` | `sa.Integer` | 非空 | `agent_config_revision_agent_revision_unique`（唯一，复合） | — |
| `operation` | `operation` | `EnumText(AgentConfigRevisionOperation, length=64)` | 非空 | — | — |
| `summary` | `summary` | `LongText` | — | — | — |
| `version_note` | `version_note` | `LongText` | — | — | — |
| `created_by` | `created_by` | `StringUUID` | — | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | `agent_config_revision_tenant_agent_created_at_idx`（复合） `agent_config_revision_tenant_current_snapshot_created_at_idx`（复合） | — |

索引明细：

- `agent_config_revision_agent_revision_unique`：唯一约束；列：`agent_id`、`revision`。
- `agent_config_revision_tenant_agent_created_at_idx`：列：`tenant_id`、`agent_id`、`created_at`。
- `agent_config_revision_tenant_current_snapshot_created_at_idx`：列：`tenant_id`、`current_snapshot_id`、`created_at`。

## agent_config_snapshots

来源：`api/models/agent.py:385-408`（模型类 `AgentConfigSnapshot`），11 列。`id`、`created_at`、`updated_at` 三列继承自 AgentDefaultFieldsDCMixin（`api/models/agent.py:155-180`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`agent_config_snapshot_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | `agent_config_snapshot_tenant_agent_created_at_idx`（复合） `agent_config_snapshot_tenant_created_at_idx`（复合） | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `agent_config_snapshot_tenant_agent_created_at_idx`（复合） `agent_config_snapshot_tenant_created_at_idx`（复合） | — |
| `agent_id` | `agent_id` | `StringUUID` | 非空 | `agent_config_snapshot_agent_version_unique`（唯一，复合） `agent_config_snapshot_tenant_agent_created_at_idx`（复合） | — |
| `version` | `version` | `sa.Integer` | 非空 | `agent_config_snapshot_agent_version_unique`（唯一，复合） | — |
| `config_snapshot` | `config_snapshot` | `JSONModelColumn(AgentSoulConfig)` | 非空 | — | — |
| `home_snapshot_id` | `home_snapshot_id` | `StringUUID` | — | — | — |
| `summary` | `summary` | `LongText` | — | — | — |
| `version_note` | `version_note` | `LongText` | — | — | — |
| `created_by` | `created_by` | `StringUUID` | — | — | — |

索引明细：

- `agent_config_snapshot_agent_version_unique`：唯一约束；列：`agent_id`、`version`。
- `agent_config_snapshot_tenant_agent_created_at_idx`：列：`tenant_id`、`agent_id`、`created_at`。
- `agent_config_snapshot_tenant_created_at_idx`：列：`tenant_id`、`created_at`。

## agent_debug_conversations

来源：`api/models/agent.py:306-338`（模型类 `AgentDebugConversation`），9 列。`id`、`created_at`、`updated_at` 三列继承自 AgentDefaultFieldsDCMixin（`api/models/agent.py:155-180`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`agent_debug_conversation_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `agent_debug_conversation_agent_account_draft_type_unique`（唯一，复合） `agent_debug_conversation_account_idx`（复合） | — |
| `agent_id` | `agent_id` | `StringUUID` | 非空 | `agent_debug_conversation_agent_account_draft_type_unique`（唯一，复合） | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | — | — |
| `account_id` | `account_id` | `StringUUID` | 非空 | `agent_debug_conversation_agent_account_draft_type_unique`（唯一，复合） `agent_debug_conversation_account_idx`（复合） | — |
| `draft_type` | `draft_type` | `EnumText(AgentConfigDraftType, length=32)` | 非空；默认 `AgentConfigDraftType.DEBUG_BUILD`（Python 端）；数据库端默认 `sa.text("'debug_build'")` | `agent_debug_conversation_agent_account_draft_type_unique`（唯一，复合） | — |
| `conversation_id` | `conversation_id` | `StringUUID` | 非空 | `agent_debug_conversation_conversation_idx` | — |

索引明细：

- `agent_debug_conversation_agent_account_draft_type_unique`：唯一约束；列：`tenant_id`、`agent_id`、`account_id`、`draft_type`。
- `agent_debug_conversation_account_idx`：列：`tenant_id`、`account_id`。

## agent_home_snapshots

来源：`api/models/agent.py:266-303`（模型类 `AgentHomeSnapshot`），7 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`agent_home_snapshot_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `agent_home_snapshot_tenant_agent_idx`（复合） | — |
| `agent_id` | `agent_id` | `StringUUID` | 非空 | `agent_home_snapshot_tenant_agent_idx`（复合） | — |
| `snapshot_ref` | `snapshot_ref` | `String(255)` | 非空 | — | — |
| `status` | `status` | `EnumText(AgentWorkingResourceStatus, length=32)` | 非空；默认 `AgentWorkingResourceStatus.ACTIVE`（Python 端）；数据库端默认 `AgentWorkingResourceStatus.ACTIVE.value` | `agent_home_snapshot_status_retired_idx`（复合） | — |
| `retired_at` | `retired_at` | `DateTime` | — | `agent_home_snapshot_status_retired_idx`（复合） | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |

索引明细：

- `agent_home_snapshot_tenant_agent_idx`：列：`tenant_id`、`agent_id`。
- `agent_home_snapshot_status_retired_idx`：列：`status`、`retired_at`。

## agent_sandbox_executions

来源：`api/models/agent_sandbox_usage.py:66-117`（模型类 `AgentSandboxExecution`），30 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsMixin（`api/models/base.py:27-53`）。 多列检查约束：`"quality <> 'metered' OR (state = 'closed' AND measurement_source = 'provider_execution' " "AND metered_duration_ms IS NOT NULL AND started_at IS NOT NULL " "AND vcpu_count IS NOT NULL AND memory_mib IS NOT NULL)"`（`sandbox_metered_check`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`agent_sandbox_executions_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `provider` | `provider` | `sa.String(32)` | 非空；默认 `"e2b"`（Python 端） | `sandbox_execution_unique`（唯一，复合） | — |
| `provider_project_id` | `provider_project_id` | `sa.String(128)` | 非空 | `sandbox_execution_unique`（唯一，复合） `sandbox_execution_project_time_idx`（复合） `sandbox_execution_sandbox_idx`（复合） `sandbox_execution_diagnostics_idx`（复合） | — |
| `sandbox_id` | `sandbox_id` | `sa.String(128)` | 非空 | `sandbox_execution_sandbox_idx`（复合） | — |
| `provider_execution_id` | `provider_execution_id` | `sa.String(128)` | 非空 | `sandbox_execution_unique`（唯一，复合） | — |
| `allocation_id` | `allocation_id` | `StringUUID` | — | `sandbox_execution_allocation_idx` | — |
| `tenant_id` | `tenant_id` | `StringUUID` | — | `sandbox_execution_tenant_time_idx`（复合） | — |
| `app_id` | `app_id` | `StringUUID` | — | — | — |
| `agent_id` | `agent_id` | `StringUUID` | — | — | — |
| `binding_id` | `binding_id` | `StringUUID` | — | — | — |
| `workspace_id` | `workspace_id` | `StringUUID` | — | — | — |
| `attribution_status` | `attribution_status` | `sa.String(32)` | 非空；默认 `"unresolved"`（Python 端） | `sandbox_execution_diagnostics_idx`（复合） | — |
| `template_id` | `template_id` | `sa.String(128)` | — | — | — |
| `template_build_id` | `template_build_id` | `sa.String(128)` | — | — | — |
| `vcpu_count` | `vcpu_count` | `sa.Integer` | 检查 `vcpu_count IS NULL OR vcpu_count > 0`（`sandbox_vcpu_check`） | — | — |
| `memory_mib` | `memory_mib` | `sa.BigInteger` | 检查 `memory_mib IS NULL OR memory_mib > 0`（`sandbox_memory_check`） | — | — |
| `started_at` | `started_at` | `sa.DateTime` | — | `sandbox_execution_project_time_idx`（复合） `sandbox_execution_tenant_time_idx`（复合） `sandbox_execution_sandbox_idx`（复合） | — |
| `started_at_source` | `started_at_source` | `sa.String(32)` | — | — | — |
| `started_at_precision_ms` | `started_at_precision_ms` | `sa.Integer` | — | — | — |
| `terminal_event_at` | `terminal_event_at` | `sa.DateTime` | — | — | — |
| `metered_duration_ms` | `metered_duration_ms` | `sa.BigInteger` | 检查 `metered_duration_ms IS NULL OR metered_duration_ms >= 0`（`sandbox_duration_check`） | — | — |
| `measurement_source` | `measurement_source` | `sa.String(32)` | 非空；默认 `"unknown"`（Python 端） | — | — |
| `state` | `state` | `sa.String(16)` | 非空；默认 `"unknown"`（Python 端） | `sandbox_execution_reconcile_idx`（复合） `sandbox_execution_diagnostics_idx`（复合） | — |
| `quality` | `quality` | `sa.String(16)` | 非空；默认 `"pending"`（Python 端） | `sandbox_execution_reconcile_idx`（复合） | — |
| `close_reason` | `close_reason` | `sa.String(64)` | — | — | — |
| `terminal_event_id` | `terminal_event_id` | `StringUUID` | — | — | — |
| `last_reconciled_at` | `last_reconciled_at` | `sa.DateTime` | — | `sandbox_execution_reconcile_idx`（复合） | — |
| `revision` | `revision` | `sa.Integer` | 非空；默认 `1`（Python 端） | — | — |

索引明细：

- `sandbox_execution_unique`：唯一约束；列：`provider`、`provider_project_id`、`provider_execution_id`。
- `sandbox_execution_project_time_idx`：列：`provider_project_id`、`started_at`。
- `sandbox_execution_tenant_time_idx`：列：`tenant_id`、`started_at`。
- `sandbox_execution_sandbox_idx`：列：`provider_project_id`、`sandbox_id`、`started_at`。
- `sandbox_execution_reconcile_idx`：列：`quality`、`state`、`last_reconciled_at`。
- `sandbox_execution_diagnostics_idx`：列：`provider_project_id`、`state`、`attribution_status`。

## agent_sandbox_usage_events

来源：`api/models/agent_sandbox_usage.py:19-63`（模型类 `AgentSandboxUsageEvent`），30 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsMixin（`api/models/base.py:27-53`）。 多列检查约束：`source IN ('application', 'provider')`（`sandbox_usage_event_source_check`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`agent_sandbox_usage_events_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `provider` | `provider` | `sa.String(32)` | 非空；默认 `"e2b"`（Python 端） | `sandbox_usage_event_unique`（唯一，复合） | — |
| `provider_project_id` | `provider_project_id` | `sa.String(128)` | 非空 | `sandbox_usage_event_unique`（唯一，复合） `sandbox_usage_event_sandbox_idx`（复合） `sandbox_usage_event_owner_idx`（复合） `sandbox_usage_checkpoint_idx`（复合） `sandbox_usage_diagnostics_idx`（复合） `sandbox_usage_execution_idx`（复合） | — |
| `source` | `source` | `sa.String(32)` | 非空 | `sandbox_usage_event_unique`（唯一，复合） | — |
| `source_event_id` | `source_event_id` | `sa.String(255)` | 非空 | `sandbox_usage_event_unique`（唯一，复合） | — |
| `event_type` | `event_type` | `sa.String(96)` | 非空 | `sandbox_usage_event_owner_idx`（复合） `sandbox_usage_checkpoint_idx`（复合） | — |
| `sandbox_id` | `sandbox_id` | `sa.String(128)` | — | `sandbox_usage_event_sandbox_idx`（复合） | — |
| `provider_execution_id` | `provider_execution_id` | `sa.String(128)` | — | `sandbox_usage_execution_idx`（复合） | — |
| `allocation_id` | `allocation_id` | `StringUUID` | — | `sandbox_usage_event_allocation_idx`（复合） | — |
| `operation_id` | `operation_id` | `StringUUID` | — | — | — |
| `lease_id` | `lease_id` | `StringUUID` | — | — | — |
| `attempt` | `attempt` | `sa.Integer` | — | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | — | — | — |
| `app_id` | `app_id` | `StringUUID` | — | — | — |
| `agent_id` | `agent_id` | `StringUUID` | — | — | — |
| `binding_id` | `binding_id` | `StringUUID` | — | `sandbox_usage_event_owner_idx`（复合） | — |
| `workspace_id` | `workspace_id` | `StringUUID` | — | — | — |
| `purpose` | `purpose` | `sa.String(32)` | — | `sandbox_usage_checkpoint_idx`（复合） | — |
| `correlation` | `correlation` | `sa.JSON` | 非空；默认 `dict`（Python 端） | — | — |
| `occurred_at` | `occurred_at` | `sa.DateTime` | — | `sandbox_usage_event_sandbox_idx`（复合） `sandbox_usage_checkpoint_idx`（复合） | — |
| `received_at` | `received_at` | `sa.DateTime` | 非空；默认 `naive_utc_now`（Python 端） | `sandbox_usage_event_allocation_idx`（复合） `sandbox_usage_event_pending_idx`（复合） | — |
| `payload` | `payload` | `sa.JSON` | 非空 | — | — |
| `canonical_hash` | `canonical_hash` | `sa.String(64)` | 非空 | — | — |
| `payload_versions` | `payload_versions` | `sa.JSON` | 非空；默认 `list`（Python 端） | — | — |
| `resolution` | `resolution` | `sa.JSON` | 非空；默认 `dict`（Python 端） | — | — |
| `projection_status` | `projection_status` | `sa.String(32)` | 非空；默认 `"pending"`（Python 端） | `sandbox_usage_event_pending_idx`（复合） `sandbox_usage_diagnostics_idx`（复合） | — |
| `projection_error_code` | `projection_error_code` | `sa.String(96)` | — | `sandbox_usage_execution_idx`（复合） | — |
| `processed_at` | `processed_at` | `sa.DateTime` | — | — | — |

索引明细：

- `sandbox_usage_event_unique`：唯一约束；列：`provider`、`provider_project_id`、`source`、`source_event_id`。
- `sandbox_usage_event_sandbox_idx`：列：`provider_project_id`、`sandbox_id`、`occurred_at`。
- `sandbox_usage_event_allocation_idx`：列：`allocation_id`、`received_at`。
- `sandbox_usage_event_owner_idx`：列：`provider_project_id`、`binding_id`、`event_type`。
- `sandbox_usage_event_pending_idx`：列：`projection_status`、`received_at`。
- `sandbox_usage_checkpoint_idx`：列：`provider_project_id`、`event_type`、`purpose`、`occurred_at`。
- `sandbox_usage_diagnostics_idx`：列：`provider_project_id`、`projection_status`。
- `sandbox_usage_execution_idx`：列：`provider_project_id`、`provider_execution_id`、`projection_error_code`。

## skills

来源：`api/models/skill.py:56-83`（模型类 `Skill`），13 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsMixin（`api/models/base.py:27-53`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`skill_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | `skills_tenant_updated_at_idx`（复合） | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `skill_tenant_name_unique`（唯一，复合） `skills_tenant_updated_at_idx`（复合） | — |
| `name` | `name` | `sa.String(64)` | 非空 | `skill_tenant_name_unique`（唯一，复合） | — |
| `display_name` | `display_name` | `sa.String(128)` | 非空 | — | — |
| `icon` | `icon` | `sa.String(16)` | 非空；默认 `"📄"`（Python 端） | — | — |
| `description` | `description` | `sa.String(1024)` | 非空；默认 `""`（Python 端） | — | — |
| `name_manually_edited` | `name_manually_edited` | `sa.Boolean` | 非空；默认 `False`（Python 端） | — | — |
| `visibility` | `visibility` | `sa.String(32)` | 非空；默认 `"workspace"`（Python 端） | — | — |
| `latest_published_version_id` | `latest_published_version_id` | `StringUUID` | — | — | — |
| `created_by` | `created_by` | `StringUUID` | — | — | — |
| `updated_by` | `updated_by` | `StringUUID` | — | — | — |

索引明细：

- `skill_tenant_name_unique`：唯一约束；列：`tenant_id`、`name`。
- `skills_tenant_updated_at_idx`：列：`tenant_id`、`updated_at`。

## skill_versions

来源：`api/models/skill.py:107-130`（模型类 `SkillVersion`），12 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsMixin（`api/models/base.py:27-53`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`skill_version_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | `skill_versions_skill_created_at_idx`（复合） | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `skill_id` | `skill_id` | `StringUUID` | 非空 | `skill_version_skill_number_unique`（唯一，复合） `skill_versions_skill_created_at_idx`（复合） | — |
| `version_number` | `version_number` | `sa.Integer` | 非空 | `skill_version_skill_number_unique`（唯一，复合） | — |
| `version_name` | `version_name` | `sa.String(128)` | 非空；默认 `""`（Python 端） | — | — |
| `publish_note` | `publish_note` | `sa.String(1024)` | 非空；默认 `""`（Python 端） | — | — |
| `manifest` | `manifest` | `JSONModelColumn(SkillVersionManifest)` | 非空 | — | — |
| `archive_tool_file_id` | `archive_tool_file_id` | `StringUUID` | 非空 | — | — |
| `hash_code` | `hash_code` | `sa.String(255)` | 非空 | — | — |
| `archive_size` | `archive_size` | `sa.BigInteger` | 非空 | — | — |
| `published_by` | `published_by` | `StringUUID` | — | — | — |

索引明细：

- `skill_version_skill_number_unique`：唯一约束；列：`skill_id`、`version_number`。
- `skill_versions_skill_created_at_idx`：列：`skill_id`、`created_at`。

## skill_draft_files

来源：`api/models/skill.py:86-104`（模型类 `SkillDraftFile`），12 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsMixin（`api/models/base.py:27-53`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`skill_draft_file_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `skill_id` | `skill_id` | `StringUUID` | 非空 | `skill_draft_file_skill_path_unique`（唯一，复合） `skill_draft_files_skill_path_idx`（复合） | — |
| `path` | `path` | `sa.String(512)` | 非空 | `skill_draft_file_skill_path_unique`（唯一，复合） `skill_draft_files_skill_path_idx`（复合） | — |
| `kind` | `kind` | `EnumText(SkillFileKind, length=32)` | 非空 | — | — |
| `storage` | `storage` | `EnumText(SkillFileStorage, length=32)` | — | — | — |
| `mime_type` | `mime_type` | `sa.String(255)` | — | — | — |
| `content_text` | `content_text` | `LongText` | — | — | — |
| `tool_file_id` | `tool_file_id` | `StringUUID` | — | — | — |
| `size` | `size` | `sa.BigInteger` | — | — | — |
| `hash` | `hash` | `sa.String(255)` | — | — | — |

索引明细：

- `skill_draft_file_skill_path_unique`：唯一约束；列：`skill_id`、`path`。
- `skill_draft_files_skill_path_idx`：列：`skill_id`、`path`。

## 来源

- [1] [oss] langgenius/dify（修改版 Apache 2.0：附加多租户运营与 LOGO 条款，其余遵循 Apache 2.0）commit `c352bd2` 的 `api/models/`：各表的「来源」行给出模型类定义所在的文件与行号。列继承：`id`、`created_at`、`updated_at` 三列可继承自 DefaultFieldsMixin（`api/models/base.py:27-53`）、DefaultFieldsDCMixin（`api/models/base.py:60-90`）、AgentDefaultFieldsDCMixin（`api/models/agent.py:155-180`），继承它们的表在表注里写明。 可空性、默认值语义按 SQLAlchemy 2.0.49（`api/uv.lock` 锁定）的 `orm/properties.py` 移植，类型方言映射在 `api/models/types.py`，约束命名约定在 `api/models/engine.py`。
