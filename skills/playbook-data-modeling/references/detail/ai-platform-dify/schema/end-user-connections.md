# dify 表结构：终端用户连接

> 表由 SQLAlchemy 2.0 声明式模型定义（api/models/*.py 的 mapped_column），本文件逐列照录模型声明，由 `scripts/extract/ai-platform-dify.mjs` 从源码提取，不做概括；生产库的实际结构由 Alembic 迁移链演进，与模型的列级差异由提取脚本的交叉校验报告。 [1]

> 基线：langgenius/dify @ c352bd2（修改版 Apache 2.0；GitHub tarball 只读快照）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

本子域 4 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列名与字段名**：列名默认等于模型类里的 Python 属性名；个别列显式改名（私有属性映射公开列，如 `_features` → `features`），「Python 字段」列照录属性名。
- **类型**：照录 `mapped_column(...)` 的类型实参写法。自定义类型是 api/models/types.py 里的 TypeDecorator，方言映射照录自它的 `load_dialect_impl`：`StringUUID` 在 PostgreSQL 建为 `UUID`、其余库 `CHAR(36)`；`LongText` 建为 `TEXT`（MySQL `LONGTEXT`）；`EnumText(枚举, length=N)` 建为 `VARCHAR(N)`，不传 length 时取 `max(最长枚举值长度, 20)`；`AdjustedJSON` 在 PostgreSQL 建为 `JSONB`、其余库 `JSON`；`FrozenPydanticModelColumn` 建为 `TEXT`（MySQL `LONGTEXT`）。
- **可空性**：SQLAlchemy 2.0 由注解决定——`Mapped[str | None]` 可空，`Mapped[str]`、`Mapped[Any]` 非空（锁定的 SQLAlchemy 2.0.49 orm/properties.py：`nullable = includes_none(annotation)`），显式 `nullable=` 实参覆盖两者；「非空」按生效结果写。未写类型实参的列按注解推导类型，本项目仅两处 `Mapped[int]` → `Integer`，在类型格标注。
- **约束与默认值**：主键、唯一约束的名称照录 `__table_args__`；未显式命名的按 api/models/engine.py 的命名约定派生（`uq_<表>_<首列>_key`、`<表>_pkey`）。默认值区分两端：Python 端（`insert_default` / 非 None 的 `default` / `default_factory`，构造或 insert 时应用）写「默认 `表达式`（Python 端）」；数据库端（`server_default`，进 DDL）写「数据库端默认 `表达式`」；`default=None` 只做 dataclass 占位，不产生默认。「更新时刷新」是 `onupdate=`，UPDATE 时执行，不进 DDL。
- **索引**：来自 `__table_args__` 的 `sa.Index` / `Index` / `adjusted_json_index(...)`（后者仅在 PostgreSQL 生成 GIN，其他方言该索引为 None）。未显式命名的索引按 api/models/engine.py 的命名约定派生为 `表_列0_列N_idx`（只有纯列参与命名，`sa.desc(...)` 之类的表达式列不参与，SQLAlchemy 2.0.49 sql/naming.py 的 `column_0_N_name` 取 `const.columns` 的名字）；唯一约束由唯一索引支撑，成员列在「索引」格标出；复合、带条件（`postgresql_where`）的在「索引明细」展开。模型里的 relationship() 不建列，在表尾单独列出。

## end_user_connections

来源：`api/models/end_user_connection.py:103-179`（模型类 `EndUserConnection`），20 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。 多列检查约束：`(account_id IS NOT NULL AND end_user_id IS NULL) OR (account_id IS NULL AND end_user_id IS NOT NULL)`（`end_user_connection_owner_check`）；`credential_type = 'oauth2' OR account_label IS NULL`（`end_user_connection_account_label_check`）；`"(credential_type = 'api-key' AND oauth_client_source IS NULL " "AND oauth_client_configuration_id IS NULL AND oauth_client_id IS NULL AND expires_at IS NULL) OR " "(credential_type = 'oauth2' AND oauth_client_source IS NOT NULL " "AND oauth_client_source IN ('workspace', 'platform'))"`（`end_user_connection_oauth_check`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`end_user_connections_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | `end_user_connection_scope_key`（唯一，复合） `end_user_connection_account_idx`（复合） `end_user_connection_consumer_idx`（复合） `end_user_connection_end_user_idx`（复合） `end_user_connection_activity_idx`（复合） | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `end_user_connection_scope_key`（唯一，复合） `end_user_connection_account_idx`（复合） `end_user_connection_end_user_idx`（复合） | — |
| `account_id` | `account_id` | `StringUUID` | — | `end_user_connection_account_idx`（复合） `end_user_connection_consumer_idx`（复合） | — |
| `end_user_id` | `end_user_id` | `StringUUID` | — | `end_user_connection_end_user_idx`（复合） | — |
| `provider` | `provider` | `sa.String(255)` | 非空 | `end_user_connection_scope_key`（唯一，复合） `end_user_connection_consumer_idx`（复合） | — |
| `credential_type` | `credential_type` | `EnumText(ConnectionCredentialType)` | 非空；检查 `credential_type IN ('api-key', 'oauth2')`（`end_user_connection_credential_type_check`） | `end_user_connection_consumer_idx`（复合） | — |
| `name` | `name` | `sa.String(100)` | 非空；检查 `sa.func.char_length(sa.column("name")).between(1, 100)`（`end_user_connection_name_check`） | — | — |
| `encrypted_credentials` | `encrypted_credentials` | `LongText` | 非空 | — | — |
| `status` | `status` | `EnumText(ConnectionCredentialStatus)` | 非空；检查 `status IN ('connected', 'reconnect_required', 'invalid')`（`end_user_connection_status_check`） | — | — |
| `oauth_client_source` | `oauth_client_source` | `EnumText(OAuthClientSource)` | — | — | — |
| `oauth_client_configuration_id` | `oauth_client_configuration_id` | `StringUUID` | — | — | — |
| `oauth_client_id` | `oauth_client_id` | `LongText` | — | — | — |
| `expires_at` | `expires_at` | `sa.DateTime` | — | — | — |
| `account_label` | `account_label` | `LongText` | — | — | — |
| `oauth_plugin_unique_identifier` | `oauth_plugin_unique_identifier` | `sa.String(512)` | — | — | — |
| `oauth_client_fingerprint` | `oauth_client_fingerprint` | `sa.String(64)` | — | — | — |
| `revision` | `revision` | `sa.Integer` | 非空；默认 `1`（Python 端）；数据库端默认 `sa.text("1")`；检查 `revision > 0`（`end_user_connection_revision_check`） | — | — |
| `last_active_at` | `last_active_at` | `sa.DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `sa.func.current_timestamp()` | `end_user_connection_activity_idx`（复合） | — |

索引明细：

- `end_user_connection_scope_key`：唯一约束；列：`id`、`tenant_id`、`provider`。
- `end_user_connection_account_idx`：列：`tenant_id`、`account_id`、`id`。
- `end_user_connection_consumer_idx`：列：`account_id`、`provider`、`credential_type`、`id`。
- `end_user_connection_end_user_idx`：列：`tenant_id`、`end_user_id`、`id`。
- `end_user_connection_activity_idx`：列：`last_active_at`、`id`。

## end_user_connection_revisions

来源：`api/models/end_user_connection.py:26-50`（模型类 `EndUserConnectionRevision`），6 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`end_user_connection_revisions_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | `end_user_connection_revision_scope_key`（唯一，复合） | — |
| `fingerprint` | `fingerprint` | `sa.String(64)` | 非空 | `end_user_connection_revision_content_key`（唯一，复合） | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `end_user_connection_revision_content_key`（唯一，复合） `end_user_connection_revision_scope_key`（唯一，复合） | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `end_user_connection_revision_content_key`（唯一，复合） `end_user_connection_revision_scope_key`（唯一，复合） | — |
| `snapshot` | `snapshot` | `LongText` | 非空 | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `sa.func.current_timestamp()` | — | — |

索引明细：

- `end_user_connection_revision_content_key`：唯一约束；列：`tenant_id`、`app_id`、`fingerprint`。
- `end_user_connection_revision_scope_key`：唯一约束；列：`id`、`tenant_id`、`app_id`。

## end_user_connection_revision_acceptances

来源：`api/models/end_user_connection.py:53-100`（模型类 `EndUserConnectionRevisionAcceptance`），8 列。复合外键 end_user_revision_acceptance_scope_fkey：(revision_id, tenant_id, app_id) → (end_user_connection_revisions.id, end_user_connection_revisions.tenant_id, end_user_connection_revisions.app_id)。 复合外键 end_user_revision_acceptance_source_scope_fkey：(source_revision_id, tenant_id, app_id) → (end_user_connection_revisions.id, end_user_connection_revisions.tenant_id, end_user_connection_revisions.app_id)。 多列检查约束：`"(reason = 'approved' AND source_revision_id IS NULL) OR " "(reason = 'inherited' AND source_revision_id IS NOT NULL AND source_revision_id <> revision_id)"`（`end_user_revision_acceptance_reason_check`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`end_user_connection_revision_acceptances_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空；复合外键 → `end_user_connection_revisions.tenant_id`（`end_user_revision_acceptance_scope_fkey`）；复合外键 → `end_user_connection_revisions.tenant_id`（`end_user_revision_acceptance_source_scope_fkey`） | `end_user_revision_acceptance_end_user_key`（唯一，复合） | — |
| `app_id` | `app_id` | `StringUUID` | 非空；复合外键 → `end_user_connection_revisions.app_id`（`end_user_revision_acceptance_scope_fkey`）；复合外键 → `end_user_connection_revisions.app_id`（`end_user_revision_acceptance_source_scope_fkey`） | `end_user_revision_acceptance_end_user_key`（唯一，复合） | — |
| `end_user_id` | `end_user_id` | `StringUUID` | 非空 | `end_user_revision_acceptance_end_user_key`（唯一，复合） | — |
| `revision_id` | `revision_id` | `StringUUID` | 非空；复合外键 → `end_user_connection_revisions.id`（`end_user_revision_acceptance_scope_fkey`） | `end_user_revision_acceptance_end_user_key`（唯一，复合） | — |
| `reason` | `reason` | `EnumText(ConnectionRevisionAcceptanceReason)` | 非空 | — | — |
| `source_revision_id` | `source_revision_id` | `StringUUID` | 复合外键 → `end_user_connection_revisions.id`（`end_user_revision_acceptance_source_scope_fkey`） | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `sa.func.current_timestamp()` | — | — |

索引明细：

- `end_user_revision_acceptance_end_user_key`：唯一约束；列：`tenant_id`、`app_id`、`end_user_id`、`revision_id`。

## session_connections

来源：`api/models/end_user_connection.py:219-255`（模型类 `SessionConnection`），10 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。 复合外键 session_connection_scope_fkey：(connection_id, tenant_id, provider) → (end_user_connections.id, end_user_connections.tenant_id, end_user_connections.provider)，ondelete CASCADE。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`session_connections_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空；复合外键 → `end_user_connections.tenant_id`（`session_connection_scope_fkey`），ondelete CASCADE | — | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `session_connection_selection_key`（唯一，复合） | — |
| `workflow_id` | `workflow_id` | `StringUUID` | 非空 | — | — |
| `node_id` | `node_id` | `sa.String(255)` | 非空；检查 `sa.func.char_length(sa.column("node_id")).between(1, 255)`（`session_connection_node_id_check`） | `session_connection_selection_key`（唯一，复合） | — |
| `session_id` | `session_id` | `StringUUID` | 非空 | `session_connection_selection_key`（唯一，复合） | — |
| `provider` | `provider` | `sa.String(255)` | 非空；复合外键 → `end_user_connections.provider`（`session_connection_scope_fkey`），ondelete CASCADE | — | — |
| `connection_id` | `connection_id` | `StringUUID` | 非空；复合外键 → `end_user_connections.id`（`session_connection_scope_fkey`），ondelete CASCADE | `session_connection_connection_idx` | — |

索引明细：

- `session_connection_selection_key`：唯一约束；列：`app_id`、`session_id`、`node_id`。

## 来源

- [1] [oss] langgenius/dify（修改版 Apache 2.0：附加多租户运营与 LOGO 条款，其余遵循 Apache 2.0）commit `c352bd2` 的 `api/models/`：各表的「来源」行给出模型类定义所在的文件与行号。列继承：`id`、`created_at`、`updated_at` 三列可继承自 DefaultFieldsMixin（`api/models/base.py:27-53`）、DefaultFieldsDCMixin（`api/models/base.py:60-90`）、AgentDefaultFieldsDCMixin（`api/models/agent.py:155-180`），继承它们的表在表注里写明。 可空性、默认值语义按 SQLAlchemy 2.0.49（`api/uv.lock` 锁定）的 `orm/properties.py` 移植，类型方言映射在 `api/models/types.py`，约束命名约定在 `api/models/engine.py`。
