# dify 表结构：触发器与自动化

> 表由 SQLAlchemy 2.0 声明式模型定义（api/models/*.py 的 mapped_column），本文件逐列照录模型声明，由 `scripts/extract/ai-platform-dify.mjs` 从源码提取，不做概括；生产库的实际结构由 Alembic 迁移链演进，与模型的列级差异由提取脚本的交叉校验报告。 [1]

> 基线：langgenius/dify @ c352bd2（修改版 Apache 2.0；GitHub tarball 只读快照）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

本子域 8 张表。读法与取舍见 [tool-trigger](../tool-trigger.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列名与字段名**：列名默认等于模型类里的 Python 属性名；个别列显式改名（私有属性映射公开列，如 `_features` → `features`），「Python 字段」列照录属性名。
- **类型**：照录 `mapped_column(...)` 的类型实参写法。自定义类型是 api/models/types.py 里的 TypeDecorator，方言映射照录自它的 `load_dialect_impl`：`StringUUID` 在 PostgreSQL 建为 `UUID`、其余库 `CHAR(36)`；`LongText` 建为 `TEXT`（MySQL `LONGTEXT`）；`EnumText(枚举, length=N)` 建为 `VARCHAR(N)`，不传 length 时取 `max(最长枚举值长度, 20)`；`AdjustedJSON` 在 PostgreSQL 建为 `JSONB`、其余库 `JSON`；`FrozenPydanticModelColumn` 建为 `TEXT`（MySQL `LONGTEXT`）。
- **可空性**：SQLAlchemy 2.0 由注解决定——`Mapped[str | None]` 可空，`Mapped[str]`、`Mapped[Any]` 非空（锁定的 SQLAlchemy 2.0.49 orm/properties.py：`nullable = includes_none(annotation)`），显式 `nullable=` 实参覆盖两者；「非空」按生效结果写。未写类型实参的列按注解推导类型，本项目仅两处 `Mapped[int]` → `Integer`，在类型格标注。
- **约束与默认值**：主键、唯一约束的名称照录 `__table_args__`；未显式命名的按 api/models/engine.py 的命名约定派生（`uq_<表>_<首列>_key`、`<表>_pkey`）。默认值区分两端：Python 端（`insert_default` / 非 None 的 `default` / `default_factory`，构造或 insert 时应用）写「默认 `表达式`（Python 端）」；数据库端（`server_default`，进 DDL）写「数据库端默认 `表达式`」；`default=None` 只做 dataclass 占位，不产生默认。「更新时刷新」是 `onupdate=`，UPDATE 时执行，不进 DDL。
- **索引**：来自 `__table_args__` 的 `sa.Index` / `Index` / `adjusted_json_index(...)`（后者仅在 PostgreSQL 生成 GIN，其他方言该索引为 None）。未显式命名的索引按 api/models/engine.py 的命名约定派生为 `表_列0_列N_idx`（只有纯列参与命名，`sa.desc(...)` 之类的表达式列不参与，SQLAlchemy 2.0.49 sql/naming.py 的 `column_0_N_name` 取 `const.columns` 的名字）；唯一约束由唯一索引支撑，成员列在「索引」格标出；复合、带条件（`postgresql_where`）的在「索引明细」展开。模型里的 relationship() 不建列，在表尾单独列出。

## trigger_subscriptions

来源：`api/models/trigger.py:67-126`（模型类 `TriggerSubscription`），15 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`trigger_provider_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `name` | `name` | `String(255)` | 非空 | `unique_trigger_provider`（唯一，复合） | Subscription instance name |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `idx_trigger_providers_tenant_provider`（复合） `idx_trigger_providers_tenant_endpoint`（复合） `unique_trigger_provider`（唯一，复合） | — |
| `user_id` | `user_id` | `StringUUID` | 非空 | — | — |
| `provider_id` | `provider_id` | `String(255)` | 非空 | `idx_trigger_providers_tenant_provider`（复合） `unique_trigger_provider`（唯一，复合） | Provider identifier (e.g., plugin_id/provider_name) |
| `endpoint_id` | `endpoint_id` | `String(255)` | 非空；唯一 | `idx_trigger_providers_endpoint`（唯一） `idx_trigger_providers_tenant_endpoint`（复合） | Subscription endpoint |
| `parameters` | `parameters` | `sa.JSON` | 非空 | — | Subscription parameters JSON |
| `properties` | `properties` | `sa.JSON` | 非空 | — | Subscription properties JSON |
| `credentials` | `credentials` | `sa.JSON` | 非空 | — | Subscription credentials JSON |
| `credential_type` | `credential_type` | `EnumText(CredentialType, length=50)` | 非空 | — | oauth or api_key |
| `credential_expires_at` | `credential_expires_at` | `Integer` | 非空；默认 `-1`（Python 端） | — | OAuth token expiration timestamp, -1 for never |
| `expires_at` | `expires_at` | `Integer` | 非空；默认 `-1`（Python 端） | — | Subscription instance expiration timestamp, -1 for never |
| `visibility` | `visibility` | `EnumText(PermissionEnum, length=40)` | 非空；默认 `PermissionEnum.ALL_TEAM`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

索引明细：

- `idx_trigger_providers_tenant_provider`：列：`tenant_id`、`provider_id`。
- `idx_trigger_providers_tenant_endpoint`：列：`tenant_id`、`endpoint_id`。
- `unique_trigger_provider`：唯一约束；列：`tenant_id`、`provider_id`、`name`。

## trigger_oauth_system_clients

来源：`api/models/trigger.py:145-168`（模型类 `TriggerOAuthSystemClient`），6 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`trigger_oauth_system_client_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `plugin_id` | `plugin_id` | `String(255)` | 非空 | `trigger_oauth_system_client_plugin_id_provider_idx`（唯一，复合） | — |
| `provider` | `provider` | `String(255)` | 非空 | `trigger_oauth_system_client_plugin_id_provider_idx`（唯一，复合） | — |
| `encrypted_oauth_params` | `encrypted_oauth_params` | `LongText` | 非空 | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

索引明细：

- `trigger_oauth_system_client_plugin_id_provider_idx`：唯一约束；列：`plugin_id`、`provider`。

## trigger_oauth_tenant_clients

来源：`api/models/trigger.py:172-198`（模型类 `TriggerOAuthTenantClient`），8 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`trigger_oauth_tenant_client_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `unique_trigger_oauth_tenant_client`（唯一，复合） | — |
| `plugin_id` | `plugin_id` | `String(255)` | 非空 | `unique_trigger_oauth_tenant_client`（唯一，复合） | — |
| `provider` | `provider` | `String(255)` | 非空 | `unique_trigger_oauth_tenant_client`（唯一，复合） | — |
| `enabled` | `enabled` | `sa.Boolean` | 非空；默认 `True`（Python 端） | — | — |
| `encrypted_oauth_params` | `encrypted_oauth_params` | `LongText` | 非空；默认 `"{}"`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

索引明细：

- `unique_trigger_oauth_tenant_client`：唯一约束；列：`tenant_id`、`plugin_id`、`provider`。

## app_triggers

来源：`api/models/trigger.py:419-465`（模型类 `AppTrigger`），10 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`app_trigger_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `app_trigger_tenant_app_idx`（复合） | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `app_trigger_tenant_app_idx`（复合） | — |
| `node_id` | `node_id` | `String(64)` | 非空 | — | — |
| `trigger_type` | `trigger_type` | `EnumText(AppTriggerType, length=50)` | 非空 | — | — |
| `title` | `title` | `String(255)` | 非空 | — | — |
| `provider_name` | `provider_name` | `String(255)` | 默认 `""`（Python 端） | — | — |
| `status` | `status` | `EnumText(AppTriggerStatus, length=50)` | 非空；默认 `AppTriggerStatus.ENABLED`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now()`（Python 端）；更新时刷新 `naive_utc_now()` | — | — |

索引明细：

- `app_trigger_tenant_app_idx`：列：`tenant_id`、`app_id`。

## workflow_trigger_logs

来源：`api/models/trigger.py:205-275`（模型类 `WorkflowTriggerLog`），23 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`workflow_trigger_log_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `workflow_trigger_log_tenant_app_idx`（复合） | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `workflow_trigger_log_tenant_app_idx`（复合） | — |
| `workflow_id` | `workflow_id` | `StringUUID` | 非空 | `workflow_trigger_log_workflow_id_idx` | — |
| `workflow_run_id` | `workflow_run_id` | `StringUUID` | — | `workflow_trigger_log_workflow_run_idx` | — |
| `root_node_id` | `root_node_id` | `String(255)` | — | — | — |
| `trigger_metadata` | `trigger_metadata` | `LongText` | 非空 | — | — |
| `trigger_type` | `trigger_type` | `EnumText(AppTriggerType, length=50)` | 非空 | — | — |
| `trigger_data` | `trigger_data` | `LongText` | 非空 | — | — |
| `inputs` | `inputs` | `LongText` | 非空 | — | — |
| `outputs` | `outputs` | `LongText` | — | — | — |
| `status` | `status` | `EnumText(WorkflowTriggerStatus, length=50)` | 非空 | `workflow_trigger_log_status_idx` | — |
| `error` | `error` | `LongText` | — | — | — |
| `queue_name` | `queue_name` | `String(100)` | 非空 | — | — |
| `celery_task_id` | `celery_task_id` | `String(255)` | — | — | — |
| `created_by_role` | `created_by_role` | `EnumText(CreatorUserRole, length=255)` | 非空 | — | — |
| `created_by` | `created_by` | `String(255)` | 非空 | — | — |
| `retry_count` | `retry_count` | `sa.Integer` | 非空；默认 `0`（Python 端） | — | — |
| `elapsed_time` | `elapsed_time` | `sa.Float` | — | — | — |
| `total_tokens` | `total_tokens` | `sa.Integer` | — | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | `workflow_trigger_log_created_at_idx` | — |
| `triggered_at` | `triggered_at` | `DateTime` | — | — | — |
| `finished_at` | `finished_at` | `DateTime` | — | — | — |

索引明细：

- `workflow_trigger_log_tenant_app_idx`：列：`tenant_id`、`app_id`。

## workflow_webhook_triggers

来源：`api/models/trigger.py:316-356`（模型类 `WorkflowWebhookTrigger`），8 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`workflow_webhook_trigger_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `uniq_node`（唯一，复合） | — |
| `node_id` | `node_id` | `String(64)` | 非空 | `uniq_node`（唯一，复合） | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `workflow_webhook_trigger_tenant_idx` | — |
| `webhook_id` | `webhook_id` | `String(24)` | 非空；唯一（`uniq_webhook_id`） | — | — |
| `created_by` | `created_by` | `StringUUID` | 非空 | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

索引明细：

- `uniq_node`：唯一约束；列：`app_id`、`node_id`。

## workflow_plugin_triggers

来源：`api/models/trigger.py:373-416`（模型类 `WorkflowPluginTrigger`），9 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`workflow_plugin_trigger_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `uniq_app_node_subscription`（唯一，复合） | — |
| `node_id` | `node_id` | `String(64)` | 非空 | `uniq_app_node_subscription`（唯一，复合） | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `workflow_plugin_trigger_tenant_subscription_idx`（复合） | — |
| `provider_id` | `provider_id` | `String(512)` | 非空 | — | — |
| `event_name` | `event_name` | `String(255)` | 非空 | `workflow_plugin_trigger_tenant_subscription_idx`（复合） | — |
| `subscription_id` | `subscription_id` | `String(255)` | 非空 | `workflow_plugin_trigger_tenant_subscription_idx`（复合） | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

索引明细：

- `workflow_plugin_trigger_tenant_subscription_idx`：列：`tenant_id`、`subscription_id`、`event_name`。
- `uniq_app_node_subscription`：唯一约束；列：`app_id`、`node_id`。

## workflow_schedule_plans

来源：`api/models/trigger.py:468-516`（模型类 `WorkflowSchedulePlan`），9 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`workflow_schedule_plan_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `uniq_app_node`（唯一，复合） | — |
| `node_id` | `node_id` | `String(64)` | 非空 | `uniq_app_node`（唯一，复合） | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | — | — |
| `cron_expression` | `cron_expression` | `String(255)` | 非空 | — | — |
| `timezone` | `timezone` | `String(64)` | 非空 | — | — |
| `next_run_at` | `next_run_at` | `DateTime` | — | `workflow_schedule_plan_next_idx` | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

索引明细：

- `uniq_app_node`：唯一约束；列：`app_id`、`node_id`。

## 来源

- [1] [oss] langgenius/dify（修改版 Apache 2.0：附加多租户运营与 LOGO 条款，其余遵循 Apache 2.0）commit `c352bd2` 的 `api/models/`：各表的「来源」行给出模型类定义所在的文件与行号。列继承：`id`、`created_at`、`updated_at` 三列可继承自 DefaultFieldsMixin（`api/models/base.py:27-53`）、DefaultFieldsDCMixin（`api/models/base.py:60-90`）、AgentDefaultFieldsDCMixin（`api/models/agent.py:155-180`），继承它们的表在表注里写明。 可空性、默认值语义按 SQLAlchemy 2.0.49（`api/uv.lock` 锁定）的 `orm/properties.py` 移植，类型方言映射在 `api/models/types.py`，约束命名约定在 `api/models/engine.py`。
