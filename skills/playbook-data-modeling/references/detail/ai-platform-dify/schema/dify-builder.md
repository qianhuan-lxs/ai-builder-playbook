# dify 表结构：构建器（Dify Builder）

> 表由 SQLAlchemy 2.0 声明式模型定义（api/models/*.py 的 mapped_column），本文件逐列照录模型声明，由 `scripts/extract/ai-platform-dify.mjs` 从源码提取，不做概括；生产库的实际结构由 Alembic 迁移链演进，与模型的列级差异由提取脚本的交叉校验报告。 [1]

> 基线：langgenius/dify @ c352bd2（修改版 Apache 2.0；GitHub tarball 只读快照）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

本子域 11 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列名与字段名**：列名默认等于模型类里的 Python 属性名；个别列显式改名（私有属性映射公开列，如 `_features` → `features`），「Python 字段」列照录属性名。
- **类型**：照录 `mapped_column(...)` 的类型实参写法。自定义类型是 api/models/types.py 里的 TypeDecorator，方言映射照录自它的 `load_dialect_impl`：`StringUUID` 在 PostgreSQL 建为 `UUID`、其余库 `CHAR(36)`；`LongText` 建为 `TEXT`（MySQL `LONGTEXT`）；`EnumText(枚举, length=N)` 建为 `VARCHAR(N)`，不传 length 时取 `max(最长枚举值长度, 20)`；`AdjustedJSON` 在 PostgreSQL 建为 `JSONB`、其余库 `JSON`；`FrozenPydanticModelColumn` 建为 `TEXT`（MySQL `LONGTEXT`）。
- **可空性**：SQLAlchemy 2.0 由注解决定——`Mapped[str | None]` 可空，`Mapped[str]`、`Mapped[Any]` 非空（锁定的 SQLAlchemy 2.0.49 orm/properties.py：`nullable = includes_none(annotation)`），显式 `nullable=` 实参覆盖两者；「非空」按生效结果写。未写类型实参的列按注解推导类型，本项目仅两处 `Mapped[int]` → `Integer`，在类型格标注。
- **约束与默认值**：主键、唯一约束的名称照录 `__table_args__`；未显式命名的按 api/models/engine.py 的命名约定派生（`uq_<表>_<首列>_key`、`<表>_pkey`）。默认值区分两端：Python 端（`insert_default` / 非 None 的 `default` / `default_factory`，构造或 insert 时应用）写「默认 `表达式`（Python 端）」；数据库端（`server_default`，进 DDL）写「数据库端默认 `表达式`」；`default=None` 只做 dataclass 占位，不产生默认。「更新时刷新」是 `onupdate=`，UPDATE 时执行，不进 DDL。
- **索引**：来自 `__table_args__` 的 `sa.Index` / `Index` / `adjusted_json_index(...)`（后者仅在 PostgreSQL 生成 GIN，其他方言该索引为 None）。未显式命名的索引按 api/models/engine.py 的命名约定派生为 `表_列0_列N_idx`（只有纯列参与命名，`sa.desc(...)` 之类的表达式列不参与，SQLAlchemy 2.0.49 sql/naming.py 的 `column_0_N_name` 取 `const.columns` 的名字）；唯一约束由唯一索引支撑，成员列在「索引」格标出；复合、带条件（`postgresql_where`）的在「索引明细」展开。模型里的 relationship() 不建列，在表尾单独列出。

## dify_builder_sessions

来源：`api/models/dify_builder.py:21-56`（模型类 `DifyBuilderSession`），9 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`dify_builder_session_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `dify_builder_session_app_idx` | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `dify_builder_session_tenant_idx` | — |
| `owner_account_id` | `owner_account_id` | `StringUUID` | 非空 | — | — |
| `entry_mode` | `entry_mode` | `String(50)` | 非空 | — | — |
| `current_state` | `current_state` | `String(50)` | 非空 | — | — |
| `version` | `version` | `sa.Integer` | 非空；数据库端默认 `sa.text("1")` | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

## dify_builder_conversation_items

来源：`api/models/dify_builder.py:217-241`（模型类 `DifyBuilderConversationItem`），7 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`dify_builder_conversation_item_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `session_id` | `session_id` | `StringUUID` | 非空 | `dify_builder_conversation_item_session_seq_key`（唯一，复合） `dify_builder_conversation_item_session_idx` | — |
| `seq` | `seq` | `sa.Integer` | 非空 | `dify_builder_conversation_item_session_seq_key`（唯一，复合） | — |
| `kind` | `kind` | `String(50)` | 非空 | — | — |
| `payload` | `payload` | `AdjustedJSON` | 非空 | — | — |
| `at_version` | `at_version` | `sa.Integer` | 非空 | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |

索引明细：

- `dify_builder_conversation_item_session_seq_key`：唯一约束；列：`session_id`、`seq`。

## dify_builder_snapshots

来源：`api/models/dify_builder.py:99-120`（模型类 `DifyBuilderSnapshot`），5 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`dify_builder_snapshot_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `session_id` | `session_id` | `StringUUID` | 非空 | `dify_builder_snapshot_session_idx` | — |
| `hash` | `hash` | `String(255)` | 非空 | — | — |
| `graph` | `graph` | `AdjustedJSON` | 非空 | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |

## dify_builder_session_commits

来源：`api/models/dify_builder.py:72-96`（模型类 `DifyBuilderSessionCommit`），7 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`dify_builder_session_commit_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `session_id` | `session_id` | `StringUUID` | 非空 | `dify_builder_session_commit_session_idx` | — |
| `version` | `version` | `sa.Integer` | 非空 | — | — |
| `state` | `state` | `String(50)` | 非空 | — | — |
| `context` | `context` | `AdjustedJSON` | 非空 | — | — |
| `actor` | `actor` | `String(50)` | 非空 | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |

## dify_builder_checkpoints

来源：`api/models/dify_builder.py:123-144`（模型类 `DifyBuilderCheckpoint`），5 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`dify_builder_checkpoint_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `session_id` | `session_id` | `StringUUID` | 非空 | `dify_builder_checkpoint_session_idx` | — |
| `state` | `state` | `String(50)` | 非空 | — | — |
| `snapshot_id` | `snapshot_id` | `StringUUID` | 非空 | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |

## dify_builder_runs

来源：`api/models/dify_builder.py:147-180`（模型类 `DifyBuilderRun`），15 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`dify_builder_run_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `session_id` | `session_id` | `StringUUID` | 非空 | `dify_builder_run_session_idx` | — |
| `origin_task_id` | `origin_task_id` | `String(255)` | — | — | — |
| `kind` | `kind` | `String(50)` | 非空 | — | — |
| `dify_run_id` | `dify_run_id` | `String(255)` | — | — | — |
| `status` | `status` | `String(50)` | 非空 | — | — |
| `per_node` | `per_node` | `AdjustedJSON` | — | — | — |
| `verification` | `verification` | `AdjustedJSON` | — | — | — |
| `culprit_node_id` | `culprit_node_id` | `String(255)` | — | — | — |
| `error` | `error` | `sa.Text` | — | — | — |
| `inputs_ref` | `inputs_ref` | `String(255)` | — | — | — |
| `tokens` | `tokens` | `sa.Integer` | — | — | — |
| `elapsed_ms` | `elapsed_ms` | `sa.Integer` | — | — | — |
| `immutable` | `immutable` | `sa.Boolean` | 非空；数据库端默认 `sa.text("false")` | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |

## dify_builder_fix_intents

来源：`api/models/dify_builder.py:183-214`（模型类 `DifyBuilderFixIntent`），19 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`dify_builder_fix_intent_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `builder_fix_intent_owner_idx`（复合） | — |
| `owner_account_id` | `owner_account_id` | `StringUUID` | 非空 | `builder_fix_intent_owner_idx`（复合） | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `builder_fix_intent_owner_idx`（复合） | — |
| `session_id` | `session_id` | `StringUUID` | 非空 | `builder_fix_intent_action_unique`（唯一，复合） `builder_fix_intent_decision_unique`（唯一，复合） `builder_fix_intent_owner_idx`（复合） | — |
| `target_task_id` | `target_task_id` | `String(255)` | 非空 | — | — |
| `client_action_id` | `client_action_id` | `String(128)` | 非空 | `builder_fix_intent_action_unique`（唯一，复合） | — |
| `input_digest` | `input_digest` | `String(64)` | 非空 | — | — |
| `source_digest` | `source_digest` | `String(64)` | 非空 | — | — |
| `source` | `source` | `AdjustedJSON` | 非空 | — | — |
| `model_config` | `model_config` | `AdjustedJSON` | 非空 | — | — |
| `status` | `status` | `String(32)` | 非空 | — | — |
| `decision_id` | `decision_id` | `String(128)` | — | `builder_fix_intent_decision_unique`（唯一，复合） | — |
| `decision_kind` | `decision_kind` | `String(32)` | — | — | — |
| `enqueue` | `enqueue` | `String(16)` | 非空；默认 `"unreserved"`（Python 端） | — | — |
| `command_id` | `command_id` | `StringUUID` | — | — | — |
| `activated_version` | `activated_version` | `sa.Integer` | — | — | — |
| `response` | `response` | `AdjustedJSON` | — | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |

索引明细：

- `builder_fix_intent_action_unique`：唯一约束；列：`session_id`、`client_action_id`。
- `builder_fix_intent_decision_unique`：唯一约束；列：`session_id`、`decision_id`。
- `builder_fix_intent_owner_idx`：列：`tenant_id`、`owner_account_id`、`app_id`、`session_id`。

## dify_builder_test_inputs

来源：`api/models/dify_builder.py:244-268`（模型类 `DifyBuilderTestInput`），7 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`dify_builder_test_input_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `session_id` | `session_id` | `StringUUID` | 非空 | `dify_builder_test_input_session_idx` | — |
| `source` | `source` | `String(50)` | 非空 | — | — |
| `inputs` | `inputs` | `AdjustedJSON` | 非空 | — | — |
| `start_schema_hash` | `start_schema_hash` | `String(255)` | 非空 | — | — |
| `http_fixtures` | `http_fixtures` | `AdjustedJSON` | — | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |

## dify_builder_material

来源：`api/models/dify_builder_material.py:12-34`（模型类 `DifyBuilderMaterial`），15 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`dify_builder_material_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `builder_material_owner_idx`（复合） | — |
| `owner_account_id` | `owner_account_id` | `StringUUID` | 非空 | `builder_material_owner_idx`（复合） | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `builder_material_owner_idx`（复合） | — |
| `session_id` | `session_id` | `StringUUID` | 非空 | `builder_material_turn_unique`（唯一，复合） `builder_material_seq_unique`（唯一，复合） `builder_material_owner_idx`（复合） | — |
| `task_id` | `task_id` | `sa.String(255)` | 非空 | — | — |
| `generation` | `generation` | `sa.Integer` | 非空 | — | — |
| `seq` | `seq` | `sa.Integer` | 非空 | `builder_material_seq_unique`（唯一，复合） | — |
| `client_turn_id` | `client_turn_id` | `sa.String(128)` | 非空 | `builder_material_turn_unique`（唯一，复合） | — |
| `input_digest` | `input_digest` | `sa.String(64)` | 非空 | — | — |
| `text` | `text` | `LongText` | 非空 | — | — |
| `uploads` | `uploads` | `AdjustedJSON` | 非空 | — | — |
| `status` | `status` | `sa.String(20)` | 非空 | — | — |
| `test_candidate` | `test_candidate` | `sa.Boolean` | 非空 | — | — |
| `consumed_version` | `consumed_version` | `sa.Integer` | — | — | — |

索引明细：

- `builder_material_turn_unique`：唯一约束；列：`session_id`、`client_turn_id`。
- `builder_material_seq_unique`：唯一约束；列：`session_id`、`seq`。
- `builder_material_owner_idx`：列：`tenant_id`、`owner_account_id`、`app_id`、`session_id`。

## dify_builder_cognition_policies

来源：`api/models/dify_builder_cognition_policy.py:10-17`（模型类 `DifyBuilderCognitionPolicy`），4 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `tenant_id` | `tenant_id` | `StringUUID` | 主键（`dify_builder_cognition_policies_pkey`）；非空 | — | — |
| `revision` | `revision` | `sa.BigInteger` | 非空；检查 `revision > 0`（`builder_cognition_policy_revision`） | — | — |
| `policy` | `policy` | `sa.JSON` | 非空 | — | — |
| `updated_by` | `updated_by` | `StringUUID` | 非空 | — | — |

## dify_builder_workflow_writers

来源：`api/models/dify_builder.py:59-69`（模型类 `DifyBuilderWorkflowWriter`），6 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `tenant_id` | `tenant_id` | `StringUUID` | 主键（`dify_builder_workflow_writers_pkey`）；非空 | — | — |
| `app_id` | `app_id` | `StringUUID` | 主键（`dify_builder_workflow_writers_pkey`）；非空 | — | — |
| `session_id` | `session_id` | `StringUUID` | 非空 | `builder_workflow_writer_session_idx` | — |
| `token` | `token` | `String(255)` | 非空 | — | — |
| `generation` | `generation` | `sa.Integer` | 非空 | — | — |
| `expires_at` | `expires_at` | `DateTime` | 非空 | — | — |

## 来源

- [1] [oss] langgenius/dify（修改版 Apache 2.0：附加多租户运营与 LOGO 条款，其余遵循 Apache 2.0）commit `c352bd2` 的 `api/models/`：各表的「来源」行给出模型类定义所在的文件与行号。列继承：`id`、`created_at`、`updated_at` 三列可继承自 DefaultFieldsMixin（`api/models/base.py:27-53`）、DefaultFieldsDCMixin（`api/models/base.py:60-90`）、AgentDefaultFieldsDCMixin（`api/models/agent.py:155-180`），继承它们的表在表注里写明。 可空性、默认值语义按 SQLAlchemy 2.0.49（`api/uv.lock` 锁定）的 `orm/properties.py` 移植，类型方言映射在 `api/models/types.py`，约束命名约定在 `api/models/engine.py`。
