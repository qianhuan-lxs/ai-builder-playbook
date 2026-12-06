# dify 表结构：工具与插件

> 表由 SQLAlchemy 2.0 声明式模型定义（api/models/*.py 的 mapped_column），本文件逐列照录模型声明，由 `scripts/extract/ai-platform-dify.mjs` 从源码提取，不做概括；生产库的实际结构由 Alembic 迁移链演进，与模型的列级差异由提取脚本的交叉校验报告。 [1]

> 基线：langgenius/dify @ c352bd2（修改版 Apache 2.0；GitHub tarball 只读快照）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

本子域 11 张表。读法与取舍见 [tool-trigger](../tool-trigger.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列名与字段名**：列名默认等于模型类里的 Python 属性名；个别列显式改名（私有属性映射公开列，如 `_features` → `features`），「Python 字段」列照录属性名。
- **类型**：照录 `mapped_column(...)` 的类型实参写法。自定义类型是 api/models/types.py 里的 TypeDecorator，方言映射照录自它的 `load_dialect_impl`：`StringUUID` 在 PostgreSQL 建为 `UUID`、其余库 `CHAR(36)`；`LongText` 建为 `TEXT`（MySQL `LONGTEXT`）；`EnumText(枚举, length=N)` 建为 `VARCHAR(N)`，不传 length 时取 `max(最长枚举值长度, 20)`；`AdjustedJSON` 在 PostgreSQL 建为 `JSONB`、其余库 `JSON`；`FrozenPydanticModelColumn` 建为 `TEXT`（MySQL `LONGTEXT`）。
- **可空性**：SQLAlchemy 2.0 由注解决定——`Mapped[str | None]` 可空，`Mapped[str]`、`Mapped[Any]` 非空（锁定的 SQLAlchemy 2.0.49 orm/properties.py：`nullable = includes_none(annotation)`），显式 `nullable=` 实参覆盖两者；「非空」按生效结果写。未写类型实参的列按注解推导类型，本项目仅两处 `Mapped[int]` → `Integer`，在类型格标注。
- **约束与默认值**：主键、唯一约束的名称照录 `__table_args__`；未显式命名的按 api/models/engine.py 的命名约定派生（`uq_<表>_<首列>_key`、`<表>_pkey`）。默认值区分两端：Python 端（`insert_default` / 非 None 的 `default` / `default_factory`，构造或 insert 时应用）写「默认 `表达式`（Python 端）」；数据库端（`server_default`，进 DDL）写「数据库端默认 `表达式`」；`default=None` 只做 dataclass 占位，不产生默认。「更新时刷新」是 `onupdate=`，UPDATE 时执行，不进 DDL。
- **索引**：来自 `__table_args__` 的 `sa.Index` / `Index` / `adjusted_json_index(...)`（后者仅在 PostgreSQL 生成 GIN，其他方言该索引为 None）。未显式命名的索引按 api/models/engine.py 的命名约定派生为 `表_列0_列N_idx`（只有纯列参与命名，`sa.desc(...)` 之类的表达式列不参与，SQLAlchemy 2.0.49 sql/naming.py 的 `column_0_N_name` 取 `const.columns` 的名字）；唯一约束由唯一索引支撑，成员列在「索引」格标出；复合、带条件（`postgresql_where`）的在「索引明细」展开。模型里的 relationship() 不建列，在表尾单独列出。

## tool_builtin_providers

来源：`api/models/tools.py:73-119`（模型类 `BuiltinToolProvider`），12 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`tool_builtin_provider_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `name` | `name` | `String(256)` | 非空；数据库端默认 `sa.text("'API KEY 1'")` | `unique_builtin_tool_provider`（唯一，复合） | — |
| `tenant_id` | `tenant_id` | `StringUUID` | — | `unique_builtin_tool_provider`（唯一，复合） | — |
| `user_id` | `user_id` | `StringUUID` | 非空 | — | — |
| `provider` | `provider` | `String(256)` | 非空 | `unique_builtin_tool_provider`（唯一，复合） | — |
| `encrypted_credentials` | `encrypted_credentials` | `LongText` | — | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `is_default` | `is_default` | `sa.Boolean` | 非空；默认 `False`（Python 端） | — | — |
| `credential_type` | `credential_type` | `EnumText(CredentialType, length=32)` | 非空；默认 `CredentialType.API_KEY`（Python 端） | — | — |
| `expires_at` | `expires_at` | `sa.BigInteger` | 非空；默认 `-1`（Python 端） | — | — |
| `visibility` | `visibility` | `EnumText(PermissionEnum, length=40)` | 非空；默认 `PermissionEnum.ALL_TEAM`（Python 端） | — | — |

索引明细：

- `unique_builtin_tool_provider`：唯一约束；列：`tenant_id`、`provider`、`name`。

## tool_api_providers

来源：`api/models/tools.py:128-179`（模型类 `ApiToolProvider`），14 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`tool_api_provider_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `name` | `name` | `String(255)` | 非空；数据库端默认 `sa.text("'API KEY 1'")` | `unique_api_tool_provider`（唯一，复合） | — |
| `icon` | `icon` | `String(255)` | 非空 | — | — |
| `schema` | `schema` | `LongText` | 非空 | — | — |
| `schema_type_str` | `schema_type_str` | `EnumText(ApiProviderSchemaType, length=40)` | 非空 | — | — |
| `user_id` | `user_id` | `StringUUID` | 非空 | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `unique_api_tool_provider`（唯一，复合） | — |
| `description` | `description` | `LongText` | 非空 | — | — |
| `tools_str` | `tools_str` | `LongText` | 非空 | — | — |
| `credentials_str` | `credentials_str` | `LongText` | 非空 | — | — |
| `privacy_policy` | `privacy_policy` | `String(255)` | — | — | — |
| `custom_disclaimer` | `custom_disclaimer` | `LongText` | 非空；默认 `""`（Python 端） | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

索引明细：

- `unique_api_tool_provider`：唯一约束；列：`name`、`tenant_id`。

## tool_mcp_providers

来源：`api/models/tools.py:288-343`（模型类 `MCPToolProvider`），17 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`tool_mcp_provider_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `name` | `name` | `String(40)` | 非空 | `unique_mcp_provider_name`（唯一，复合） | — |
| `server_identifier` | `server_identifier` | `String(64)` | 非空 | `unique_mcp_provider_server_identifier`（唯一，复合） | — |
| `server_url` | `server_url` | `LongText` | 非空 | — | — |
| `server_url_hash` | `server_url_hash` | `String(64)` | 非空 | `unique_mcp_provider_server_url`（唯一，复合） | — |
| `icon` | `icon` | `String(255)` | — | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `unique_mcp_provider_server_url`（唯一，复合） `unique_mcp_provider_name`（唯一，复合） `unique_mcp_provider_server_identifier`（唯一，复合） | — |
| `user_id` | `user_id` | `StringUUID` | 非空 | — | — |
| `encrypted_credentials` | `encrypted_credentials` | `LongText` | — | — | — |
| `authed` | `authed` | `sa.Boolean` | 非空；默认 `False`（Python 端） | — | — |
| `tools` | `tools` | `LongText` | 非空；默认 `"[]"`（Python 端） | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `timeout` | `timeout` | `sa.Float` | 非空；默认 `30.0`（Python 端） | — | — |
| `sse_read_timeout` | `sse_read_timeout` | `sa.Float` | 非空；默认 `300.0`（Python 端） | — | — |
| `encrypted_headers` | `encrypted_headers` | `LongText` | — | — | — |
| `identity_mode` | `identity_mode` | `sa.String(32)` | 非空；默认 `"off"`（Python 端） | — | — |

索引明细：

- `unique_mcp_provider_server_url`：唯一约束；列：`tenant_id`、`server_url_hash`。
- `unique_mcp_provider_name`：唯一约束；列：`tenant_id`、`name`。
- `unique_mcp_provider_server_identifier`：唯一约束；列：`tenant_id`、`server_identifier`。

## tool_workflow_providers

来源：`api/models/tools.py:224-269`（模型类 `WorkflowToolProvider`），13 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`tool_workflow_provider_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `name` | `name` | `String(255)` | 非空 | `unique_workflow_tool_provider`（唯一，复合） | — |
| `label` | `label` | `String(255)` | 非空；数据库端默认 `""` | — | — |
| `icon` | `icon` | `String(255)` | 非空 | — | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `unique_workflow_tool_provider_app_id`（唯一，复合） | — |
| `version` | `version` | `String(255)` | 非空；数据库端默认 `""` | — | — |
| `user_id` | `user_id` | `StringUUID` | 非空 | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `unique_workflow_tool_provider`（唯一，复合） `unique_workflow_tool_provider_app_id`（唯一，复合） | — |
| `description` | `description` | `LongText` | 非空 | — | — |
| `parameter_configuration` | `parameter_configuration` | `LongText` | 非空；默认 `"[]"`（Python 端） | — | — |
| `privacy_policy` | `privacy_policy` | `String(255)` | 数据库端默认 `""` | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

索引明细：

- `unique_workflow_tool_provider`：唯一约束；列：`name`、`tenant_id`。
- `unique_workflow_tool_provider_app_id`：唯一约束；列：`tenant_id`、`app_id`。

## tool_files

来源：`api/models/tools.py:471-501`（模型类 `ToolFile`），9 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`tool_file_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `user_id` | `user_id` | `StringUUID` | 非空 | `tool_file_owner_idx`（复合） | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `tool_file_owner_idx`（复合） | — |
| `conversation_id` | `conversation_id` | `StringUUID` | — | `tool_file_conversation_id_idx` | — |
| `file_key` | `file_key` | `String(255)` | 非空 | — | — |
| `mimetype` | `mimetype` | `String(255)` | 非空 | — | — |
| `original_url` | `original_url` | `String(2048)` | — | — | — |
| `name` | `name` | `String(255)` | 非空；默认 `""`（Python 端） | — | — |
| `size` | `size` | `sa.Integer` | 非空；默认 `-1`（Python 端） | — | — |

索引明细：

- `tool_file_owner_idx`：列：`tenant_id`、`user_id`。

## tool_label_bindings

来源：`api/models/tools.py:202-221`（模型类 `ToolLabelBinding`），4 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`tool_label_bind_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `tool_id` | `tool_id` | `String(64)` | 非空 | `unique_tool_label_bind`（唯一，复合） | — |
| `tool_type` | `tool_type` | `EnumText(ToolProviderType, length=40)` | 非空 | — | — |
| `label_name` | `label_name` | `String(40)` | 非空 | `unique_tool_label_bind`（唯一，复合） | — |

索引明细：

- `unique_tool_label_bind`：唯一约束；列：`tool_id`、`label_name`。

## tool_model_invokes

来源：`api/models/tools.py:380-426`（模型类 `ToolModelInvoke`），18 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`tool_model_invoke_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `user_id` | `user_id` | `StringUUID` | 非空 | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | — | — |
| `provider` | `provider` | `String(255)` | 非空 | — | — |
| `tool_type` | `tool_type` | `EnumText(ToolProviderType, length=40)` | 非空 | — | — |
| `tool_name` | `tool_name` | `String(128)` | 非空 | — | — |
| `model_parameters` | `model_parameters` | `LongText` | 非空 | — | — |
| `prompt_messages` | `prompt_messages` | `LongText` | 非空 | — | — |
| `model_response` | `model_response` | `LongText` | 非空 | — | — |
| `prompt_tokens` | `prompt_tokens` | `sa.Integer` | 非空；数据库端默认 `sa.text("0")` | — | — |
| `answer_tokens` | `answer_tokens` | `sa.Integer` | 非空；数据库端默认 `sa.text("0")` | — | — |
| `answer_unit_price` | `answer_unit_price` | `sa.Numeric(10, 4)` | 非空 | — | — |
| `answer_price_unit` | `answer_price_unit` | `sa.Numeric(10, 7)` | 非空；数据库端默认 `sa.text("0.001")` | — | — |
| `provider_response_latency` | `provider_response_latency` | `sa.Float` | 非空；数据库端默认 `sa.text("0")` | — | — |
| `total_price` | `total_price` | `sa.Numeric(10, 7)` | — | — | — |
| `currency` | `currency` | `String(255)` | 非空 | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

## tool_published_apps

来源：`api/models/tools.py:505-545`（模型类 `DeprecatedPublishedAppTool`），11 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`published_app_tool_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `app_id` | `app_id` | `StringUUID` | 非空；外键 → `apps.id` | `unique_published_app_tool`（唯一，复合） | — |
| `user_id` | `user_id` | `StringUUID` | 非空 | `unique_published_app_tool`（唯一，复合） | — |
| `description` | `description` | `LongText` | 非空 | — | — |
| `llm_description` | `llm_description` | `LongText` | 非空 | — | — |
| `query_description` | `query_description` | `LongText` | 非空 | — | — |
| `query_name` | `query_name` | `String(40)` | 非空 | — | — |
| `tool_name` | `tool_name` | `String(40)` | 非空 | — | — |
| `author` | `author` | `String(40)` | 非空 | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

索引明细：

- `unique_published_app_tool`：唯一约束；列：`app_id`、`user_id`。

## tool_conversation_variables

来源：`api/models/tools.py:430-464`（模型类 `ToolConversationVariables`），7 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`tool_conversation_variables_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `user_id` | `user_id` | `StringUUID` | 非空 | `user_id_idx` | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | — | — |
| `conversation_id` | `conversation_id` | `StringUUID` | 非空 | `conversation_id_idx` | — |
| `variables_str` | `variables_str` | `LongText` | 非空 | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

## tool_oauth_system_clients

来源：`api/models/tools.py:33-46`（模型类 `ToolOAuthSystemClient`），4 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`tool_oauth_system_client_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `plugin_id` | `plugin_id` | `String(512)` | 非空 | `tool_oauth_system_client_plugin_id_provider_idx`（唯一，复合） | — |
| `provider` | `provider` | `String(255)` | 非空 | `tool_oauth_system_client_plugin_id_provider_idx`（唯一，复合） | — |
| `encrypted_oauth_params` | `encrypted_oauth_params` | `LongText` | 非空 | — | — |

索引明细：

- `tool_oauth_system_client_plugin_id_provider_idx`：唯一约束；列：`plugin_id`、`provider`。

## tool_oauth_tenant_clients

来源：`api/models/tools.py:50-66`（模型类 `ToolOAuthTenantClient`），6 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`tool_oauth_tenant_client_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `unique_tool_oauth_tenant_client`（唯一，复合） | — |
| `plugin_id` | `plugin_id` | `String(255)` | 非空 | `unique_tool_oauth_tenant_client`（唯一，复合） | — |
| `provider` | `provider` | `String(255)` | 非空 | `unique_tool_oauth_tenant_client`（唯一，复合） | — |
| `enabled` | `enabled` | `sa.Boolean` | 非空；数据库端默认 `sa.true()` | — | — |
| `encrypted_oauth_params` | `encrypted_oauth_params` | `LongText` | 非空 | — | — |

索引明细：

- `unique_tool_oauth_tenant_client`：唯一约束；列：`tenant_id`、`plugin_id`、`provider`。

## 来源

- [1] [oss] langgenius/dify（修改版 Apache 2.0：附加多租户运营与 LOGO 条款，其余遵循 Apache 2.0）commit `c352bd2` 的 `api/models/`：各表的「来源」行给出模型类定义所在的文件与行号。列继承：`id`、`created_at`、`updated_at` 三列可继承自 DefaultFieldsMixin（`api/models/base.py:27-53`）、DefaultFieldsDCMixin（`api/models/base.py:60-90`）、AgentDefaultFieldsDCMixin（`api/models/agent.py:155-180`），继承它们的表在表注里写明。 可空性、默认值语义按 SQLAlchemy 2.0.49（`api/uv.lock` 锁定）的 `orm/properties.py` 移植，类型方言映射在 `api/models/types.py`，约束命名约定在 `api/models/engine.py`。
