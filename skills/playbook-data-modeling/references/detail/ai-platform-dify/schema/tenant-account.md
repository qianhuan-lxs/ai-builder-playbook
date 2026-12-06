# dify 表结构：租户、账号与身份

> 表由 SQLAlchemy 2.0 声明式模型定义（api/models/*.py 的 mapped_column），本文件逐列照录模型声明，由 `scripts/extract/ai-platform-dify.mjs` 从源码提取，不做概括；生产库的实际结构由 Alembic 迁移链演进，与模型的列级差异由提取脚本的交叉校验报告。 [1]

> 基线：langgenius/dify @ c352bd2（修改版 Apache 2.0；GitHub tarball 只读快照）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

本子域 20 张表。读法与取舍见 [tenant-account](../tenant-account.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列名与字段名**：列名默认等于模型类里的 Python 属性名；个别列显式改名（私有属性映射公开列，如 `_features` → `features`），「Python 字段」列照录属性名。
- **类型**：照录 `mapped_column(...)` 的类型实参写法。自定义类型是 api/models/types.py 里的 TypeDecorator，方言映射照录自它的 `load_dialect_impl`：`StringUUID` 在 PostgreSQL 建为 `UUID`、其余库 `CHAR(36)`；`LongText` 建为 `TEXT`（MySQL `LONGTEXT`）；`EnumText(枚举, length=N)` 建为 `VARCHAR(N)`，不传 length 时取 `max(最长枚举值长度, 20)`；`AdjustedJSON` 在 PostgreSQL 建为 `JSONB`、其余库 `JSON`；`FrozenPydanticModelColumn` 建为 `TEXT`（MySQL `LONGTEXT`）。
- **可空性**：SQLAlchemy 2.0 由注解决定——`Mapped[str | None]` 可空，`Mapped[str]`、`Mapped[Any]` 非空（锁定的 SQLAlchemy 2.0.49 orm/properties.py：`nullable = includes_none(annotation)`），显式 `nullable=` 实参覆盖两者；「非空」按生效结果写。未写类型实参的列按注解推导类型，本项目仅两处 `Mapped[int]` → `Integer`，在类型格标注。
- **约束与默认值**：主键、唯一约束的名称照录 `__table_args__`；未显式命名的按 api/models/engine.py 的命名约定派生（`uq_<表>_<首列>_key`、`<表>_pkey`）。默认值区分两端：Python 端（`insert_default` / 非 None 的 `default` / `default_factory`，构造或 insert 时应用）写「默认 `表达式`（Python 端）」；数据库端（`server_default`，进 DDL）写「数据库端默认 `表达式`」；`default=None` 只做 dataclass 占位，不产生默认。「更新时刷新」是 `onupdate=`，UPDATE 时执行，不进 DDL。
- **索引**：来自 `__table_args__` 的 `sa.Index` / `Index` / `adjusted_json_index(...)`（后者仅在 PostgreSQL 生成 GIN，其他方言该索引为 None）。未显式命名的索引按 api/models/engine.py 的命名约定派生为 `表_列0_列N_idx`（只有纯列参与命名，`sa.desc(...)` 之类的表达式列不参与，SQLAlchemy 2.0.49 sql/naming.py 的 `column_0_N_name` 取 `const.columns` 的名字）；唯一约束由唯一索引支撑，成员列在「索引」格标出；复合、带条件（`postgresql_where`）的在「索引明细」展开。模型里的 relationship() 不建列，在表尾单独列出。

## tenants

来源：`api/models/account.py:177-194`（模型类 `Tenant`），8 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`tenant_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `name` | `name` | `String(255)` | 非空 | — | — |
| `encrypt_public_key` | `encrypt_public_key` | `LongText` | — | — | — |
| `plan` | `plan` | `String(255)` | 非空；默认 `"basic"`（Python 端） | — | — |
| `status` | `status` | `EnumText(TenantStatus, length=255)` | 非空；默认 `TenantStatus.NORMAL`（Python 端） | — | — |
| `custom_config` | `custom_config` | `LongText` | — | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

## accounts

来源：`api/models/account.py:29-63`（模型类 `Account`），19 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`account_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `name` | `name` | `String(255)` | 非空 | — | — |
| `email` | `email` | `String(255)` | 非空 | `account_email_idx` | — |
| `normalized_email` | `normalized_email` | `String(255)` | — | `account_normalized_email_idx` | — |
| `password` | `password` | `String(255)` | — | — | — |
| `password_salt` | `password_salt` | `String(255)` | — | — | — |
| `avatar` | `avatar` | `String(255)` | — | — | — |
| `interface_language` | `interface_language` | `String(255)` | — | — | — |
| `interface_theme` | `interface_theme` | `String(255)` | — | — | — |
| `timezone` | `timezone` | `String(255)` | — | — | — |
| `last_login_at` | `last_login_at` | `DateTime` | — | — | — |
| `last_login_ip` | `last_login_ip` | `String(255)` | — | — | — |
| `last_active_at` | `last_active_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `status` | `status` | `EnumText(AccountStatus, length=16)` | 非空；默认 `AccountStatus.ACTIVE`（Python 端） | — | — |
| `initialized_at` | `initialized_at` | `DateTime` | — | — | — |
| `first_workspace_created_at` | `first_workspace_created_at` | `DateTime` | — | — | — |
| `be_end_user_at` | `be_end_user_at` | `DateTime` | — | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

## tenant_account_joins

来源：`api/models/account.py:214-239`（模型类 `TenantAccountJoin`），9 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`tenant_account_join_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `tenant_account_join_tenant_id_idx` `unique_tenant_account_join`（唯一，复合） | — |
| `account_id` | `account_id` | `StringUUID` | 非空 | `tenant_account_join_account_id_idx` `unique_tenant_account_join`（唯一，复合） | — |
| `current` | `current` | `sa.Boolean` | 非空；默认 `False`（Python 端） | — | — |
| `role` | `role` | `EnumText(TenantAccountRole, length=16)` | 非空；默认 `TenantAccountRole.NORMAL`（Python 端） | — | — |
| `invited_by` | `invited_by` | `StringUUID` | — | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `last_opened_at` | `last_opened_at` | `DateTime` | — | — | — |

索引明细：

- `unique_tenant_account_join`：唯一约束；列：`tenant_id`、`account_id`。

## account_integrates

来源：`api/models/account.py:242-262`（模型类 `AccountIntegrate`），7 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`account_integrate_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `account_id` | `account_id` | `StringUUID` | 非空 | `unique_account_provider`（唯一，复合） | — |
| `provider` | `provider` | `String(16)` | 非空 | `unique_account_provider`（唯一，复合） `unique_provider_open_id`（唯一，复合） | — |
| `open_id` | `open_id` | `String(255)` | 非空 | `unique_provider_open_id`（唯一，复合） | — |
| `encrypted_token` | `encrypted_token` | `String(255)` | 非空 | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

索引明细：

- `unique_account_provider`：唯一约束；列：`account_id`、`provider`。
- `unique_provider_open_id`：唯一约束；列：`provider`、`open_id`。

## account_webapps

来源：`api/models/account_webapp.py:12-29`（模型类 `AccountWebApp`），9 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。 多列检查约束：`removed_at IS NULL OR favorited_at IS NULL`（`account_webapp_removed_favorite_check`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`account_webapps_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `account_id` | `account_id` | `StringUUID` | 非空 | `account_webapp_owner_key`（唯一，复合） `account_webapp_recent_idx`（复合） `account_webapp_favorite_idx`（复合） | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `account_webapp_owner_key`（唯一，复合） `account_webapp_app_idx`（复合） | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `account_webapp_owner_key`（唯一，复合） `account_webapp_recent_idx`（复合） `account_webapp_favorite_idx`（复合） `account_webapp_app_idx`（复合） | — |
| `last_used_at` | `last_used_at` | `sa.DateTime` | — | `account_webapp_recent_idx`（复合） | — |
| `favorited_at` | `favorited_at` | `sa.DateTime` | — | `account_webapp_favorite_idx`（复合） | — |
| `removed_at` | `removed_at` | `sa.DateTime` | — | `account_webapp_recent_idx`（复合） `account_webapp_favorite_idx`（复合） | — |

索引明细：

- `account_webapp_owner_key`：唯一约束；列：`account_id`、`tenant_id`、`app_id`。
- `account_webapp_recent_idx`：列：`account_id`、`removed_at`、`last_used_at`、`app_id`。
- `account_webapp_favorite_idx`：列：`account_id`、`removed_at`、`favorited_at`、`app_id`。
- `account_webapp_app_idx`：列：`tenant_id`、`app_id`。

## invitation_codes

来源：`api/models/account.py:270-291`（模型类 `InvitationCode`），9 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `sa.Integer` | 主键（`invitation_code_pkey`）；非空 | — | — |
| `batch` | `batch` | `String(255)` | 非空 | `invitation_codes_batch_idx` | — |
| `code` | `code` | `String(32)` | 非空 | `invitation_codes_code_idx`（复合） | — |
| `status` | `status` | `EnumText(InvitationCodeStatus, length=16)` | 非空；默认 `InvitationCodeStatus.UNUSED`（Python 端） | `invitation_codes_code_idx`（复合） | — |
| `used_at` | `used_at` | `DateTime` | — | — | — |
| `used_by_tenant_id` | `used_by_tenant_id` | `StringUUID` | — | — | — |
| `used_by_account_id` | `used_by_account_id` | `StringUUID` | — | — | — |
| `deprecated_at` | `deprecated_at` | `DateTime` | — | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `sa.func.current_timestamp()` | — | — |

索引明细：

- `invitation_codes_code_idx`：列：`code`、`status`。

## dify_setups

来源：`api/models/model.py:374-384`（模型类 `DifySetup`），5 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `version` | `version` | `String(255)` | 主键（`dify_setup_pkey`）；非空 | — | — |
| `instance_id` | `instance_id` | `String(255)` | — | — | — |
| `install_reported_at` | `install_reported_at` | `sa.DateTime` | — | — | — |
| `last_heartbeat_at` | `last_heartbeat_at` | `sa.DateTime` | — | — | — |
| `setup_at` | `setup_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |

## oauth_access_tokens

来源：`api/models/oauth.py:94-130`（模型类 `OAuthAccessToken`），13 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`oauth_access_tokens_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `subject_email` | `subject_email` | `sa.String(255)` | 非空 | — | — |
| `client_id` | `client_id` | `sa.String(64)` | 非空 | — | — |
| `device_label` | `device_label` | `sa.String(255)` | 非空 | — | — |
| `prefix` | `prefix` | `sa.String(8)` | 非空 | — | — |
| `expires_at` | `expires_at` | `sa.DateTime(timezone=True)` | 非空 | — | — |
| `subject_issuer` | `subject_issuer` | `sa.String(255)` | — | — | — |
| `account_id` | `account_id` | `StringUUID` | — | — | — |
| `token_hash` | `token_hash` | `sa.String(64)` | — | — | — |
| `last_used_at` | `last_used_at` | `sa.DateTime(timezone=True)` | — | — | — |
| `revoked_at` | `revoked_at` | `sa.DateTime(timezone=True)` | — | — | — |
| `knowledge_agent_grant_id` | `knowledge_agent_grant_id` | `StringUUID` | — | — | — |
| `created_at` | `created_at` | `sa.DateTime(timezone=True)` | 非空；数据库端默认 `func.now()` | — | — |

## oauth_provider_apps

来源：`api/models/model.py:1092-1123`（模型类 `OAuthProviderApp`），9 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`oauth_provider_app_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `app_icon` | `app_icon` | `String(255)` | 非空 | — | — |
| `client_id` | `client_id` | `String(255)` | 非空 | `oauth_provider_app_client_id_idx` | — |
| `client_secret` | `client_secret` | `String(255)` | 非空 | — | — |
| `app_label` | `app_label` | `sa.JSON` | 非空；默认 `dict`（Python 端） | — | — |
| `redirect_uris` | `redirect_uris` | `sa.JSON` | 非空；默认 `list`（Python 端） | — | — |
| `scope` | `scope` | `String(255)` | 非空；默认 `"read:name read:email read:avatar read:interface_language read:timezone"`（Python 端） | — | — |
| `auto_authorize` | `auto_authorize` | `sa.Boolean` | 非空；默认 `False`（Python 端） | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |

## personal_access_tokens

来源：`api/models/personal_access_token.py:12-34`（模型类 `PersonalAccessToken`），15 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`personal_access_tokens_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `account_id` | `account_id` | `StringUUID` | 非空 | `personal_access_token_account_idx` `personal_access_token_creation_unique`（唯一，复合） | — |
| `name` | `name` | `sa.String(255)` | 非空 | — | — |
| `secret_digest` | `secret_digest` | `sa.String(64)` | 非空；唯一 | `personal_access_token_digest_idx`（唯一） | — |
| `secret_last_four` | `secret_last_four` | `sa.String(4)` | 非空 | — | — |
| `expires_at` | `expires_at` | `sa.DateTime` | — | — | — |
| `resource_scope_mode` | `resource_scope_mode` | `sa.String(16)` | 非空；默认 `"all"`（Python 端）；检查 `resource_scope_mode IN ('all', 'selected', 'none')`（`pat_resource_scope_mode`） | — | — |
| `workspace_scope_mode` | `workspace_scope_mode` | `sa.String(16)` | 非空；默认 `"all"`（Python 端）；检查 `workspace_scope_mode IN ('all', 'selected', 'none')`（`pat_workspace_scope_mode`） | — | — |
| `revoked_at` | `revoked_at` | `sa.DateTime` | — | — | — |
| `last_used_at` | `last_used_at` | `sa.DateTime` | — | — | — |
| `creation_key` | `creation_key` | `sa.String(128)` | — | `personal_access_token_creation_unique`（唯一，复合） | — |
| `creation_fingerprint` | `creation_fingerprint` | `sa.String(64)` | — | — | — |
| `version` | `version` | `sa.Integer` | 非空；默认 `1`（Python 端）；检查 `version >= 1`（`pat_version`） | — | — |

索引明细：

- `personal_access_token_creation_unique`：唯一约束；列：`account_id`、`creation_key`。

## personal_access_token_resources

来源：`api/models/personal_access_token.py:37-50`（模型类 `PersonalAccessTokenResource`），9 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`personal_access_token_resources_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `token_id` | `token_id` | `StringUUID` | 非空 | `personal_access_token_resource_unique`（唯一，复合） `personal_access_token_resource_token_idx` | — |
| `resource_id` | `resource_id` | `StringUUID` | 非空 | `personal_access_token_resource_unique`（唯一，复合） | — |
| `resource_type` | `resource_type` | `sa.String(16)` | 非空；检查 `resource_type IN ('app', 'dataset', 'app_deployment')`（`pat_resource_type`） | `personal_access_token_resource_unique`（唯一，复合） | — |
| `workspace_id` | `workspace_id` | `StringUUID` | 非空 | — | — |
| `display_name_snapshot` | `display_name_snapshot` | `sa.Text` | 非空 | — | — |
| `workspace_name_snapshot` | `workspace_name_snapshot` | `sa.String(255)` | 非空 | — | — |

索引明细：

- `personal_access_token_resource_unique`：唯一约束；列：`token_id`、`resource_type`、`resource_id`。

## personal_access_token_workspaces

来源：`api/models/personal_access_token.py:53-62`（模型类 `PersonalAccessTokenWorkspace`），6 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`personal_access_token_workspaces_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `token_id` | `token_id` | `StringUUID` | 非空 | `personal_access_token_workspace_unique`（唯一，复合） `personal_access_token_workspace_token_idx` | — |
| `workspace_id` | `workspace_id` | `StringUUID` | 非空 | `personal_access_token_workspace_unique`（唯一，复合） | — |
| `display_name_snapshot` | `display_name_snapshot` | `sa.String(255)` | 非空 | — | — |

索引明细：

- `personal_access_token_workspace_unique`：唯一约束；列：`token_id`、`workspace_id`。

## resource_access_tokens

来源：`api/models/resource_access_token.py:17-38`（模型类 `ResourceAccessToken`），8 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`resource_access_token_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `resource_access_token_tenant_idx` | — |
| `name` | `name` | `String(255)` | 非空 | — | — |
| `track_id` | `track_id` | `String(32)` | 非空；唯一 | `resource_access_token_track_id_idx`（唯一） | — |
| `token` | `token` | `String(255)` | 非空；唯一 | `resource_access_token_token_idx`（唯一） | — |
| `created_by` | `created_by` | `StringUUID` | 非空 | — | — |
| `last_used_at` | `last_used_at` | `DateTime` | — | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |

## resource_access_tokens_relation

来源：`api/models/resource_access_token.py:41-75`（模型类 `ResourceAccessTokenRelation`），6 列。多列检查约束：`"(resource_type = 'app' AND app_id IS NOT NULL AND dataset_id IS NULL) OR " "(resource_type = 'knowledge' AND dataset_id IS NOT NULL AND app_id IS NULL)"`（`resource_access_token_relation_resource_check`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`resource_access_token_relation_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `token_id` | `token_id` | `StringUUID` | 非空 | `resource_access_token_relation_token_idx` `resource_access_token_relation_app_unique`（唯一，复合） `resource_access_token_relation_dataset_unique`（唯一，复合） | — |
| `resource_type` | `resource_type` | `EnumText(ResourceAccessTokenResourceType, length=16)` | 非空 | `resource_access_token_relation_app_unique`（唯一，复合） `resource_access_token_relation_dataset_unique`（唯一，复合） | — |
| `app_id` | `app_id` | `StringUUID` | — | `resource_access_token_relation_app_idx` `resource_access_token_relation_app_unique`（唯一，复合） | — |
| `dataset_id` | `dataset_id` | `StringUUID` | — | `resource_access_token_relation_dataset_idx` `resource_access_token_relation_dataset_unique`（唯一，复合） | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |

索引明细：

- `resource_access_token_relation_app_unique`：唯一约束；列：`token_id`、`resource_type`、`app_id`。
- `resource_access_token_relation_dataset_unique`：唯一约束；列：`token_id`、`resource_type`、`dataset_id`。

## account_step_by_step_tour_states

来源：`api/models/onboarding.py:13-59`（模型类 `AccountStepByStepTourState`），9 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`account_step_by_step_tour_state_pkey`）；非空；默认 `gen_uuidv7_string`（Python 端） | — | — |
| `account_id` | `account_id` | `StringUUID` | 非空；唯一（`account_step_by_step_tour_state_account_id_key`） | — | — |
| `first_workspace_id` | `first_workspace_id` | `StringUUID` | — | — | — |
| `skipped` | `skipped` | `sa.Boolean` | 非空；默认 `False`（Python 端） | — | — |
| `completed_task_ids` | `completed_task_ids` | `AdjustedJSON` | 非空；默认 `list`（Python 端） | — | — |
| `manually_enabled_workspace_ids` | `manually_enabled_workspace_ids` | `AdjustedJSON` | 非空；默认 `list`（Python 端） | — | — |
| `manually_disabled_workspace_ids` | `manually_disabled_workspace_ids` | `AdjustedJSON` | 非空；默认 `list`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

## account_plugin_permissions

来源：`api/models/account.py:306-326`（模型类 `TenantPluginPermission`），4 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`account_plugin_permission_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空；唯一（`unique_tenant_plugin`） | — | — |
| `install_permission` | `install_permission` | `EnumText(TenantPluginInstallPermission, length=16)` | 非空；默认 `TenantPluginInstallPermission.ADMINS`（Python 端） | — | — |
| `debug_permission` | `debug_permission` | `EnumText(TenantPluginDebugPermission, length=16)` | 非空；默认 `TenantPluginDebugPermission.NOBODY`（Python 端） | — | — |

## tenant_plugin_auto_upgrade_strategies

来源：`api/models/account.py:350-385`（模型类 `TenantPluginAutoUpgradeStrategy`），10 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`tenant_plugin_auto_upgrade_strategy_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `unique_tenant_plugin_auto_upgrade_strategy`（唯一，复合） | — |
| `category` | `category` | `EnumText(TenantPluginAutoUpgradeCategory, length=32)` | 非空；默认 `TenantPluginAutoUpgradeCategory.TOOL`（Python 端） | `unique_tenant_plugin_auto_upgrade_strategy`（唯一，复合） | — |
| `strategy_setting` | `strategy_setting` | `EnumText(TenantPluginAutoUpgradeStrategySetting, length=16)` | 非空；默认 `TenantPluginAutoUpgradeStrategySetting.FIX_ONLY`（Python 端） | — | — |
| `upgrade_mode` | `upgrade_mode` | `EnumText(TenantPluginAutoUpgradeMode, length=16)` | 非空；默认 `TenantPluginAutoUpgradeMode.EXCLUDE`（Python 端） | — | — |
| `exclude_plugins` | `exclude_plugins` | `sa.JSON` | 非空；默认 `list`（Python 端） | — | — |
| `include_plugins` | `include_plugins` | `sa.JSON` | 非空；默认 `list`（Python 端） | — | — |
| `upgrade_time_of_day` | `upgrade_time_of_day` | `sa.Integer` | 非空；默认 `0`（Python 端） | `idx_tenant_plugin_auto_upgrade_strategy_time` | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

索引明细：

- `unique_tenant_plugin_auto_upgrade_strategy`：唯一约束；列：`tenant_id`、`category`。

## account_trial_app_records

来源：`api/models/model.py:1047-1063`（模型类 `AccountTrialAppRecord`），5 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`user_trial_app_pkey`）；非空；默认 `gen_uuidv4_string`（Python 端） | — | — |
| `account_id` | `account_id` | `StringUUID` | 非空 | `account_trial_app_record_account_id_idx` `unique_account_trial_app_record`（唯一，复合） | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `account_trial_app_record_app_id_idx` `unique_account_trial_app_record`（唯一，复合） | — |
| `count` | `count` | `sa.Integer` | 非空；默认 `0`（Python 端） | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |

索引明细：

- `unique_account_trial_app_record`：唯一约束；列：`account_id`、`app_id`。

## operation_logs

来源：`api/models/model.py:2012-2036`（模型类 `OperationLog`），8 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`operation_log_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `operation_log_account_action_idx`（复合） | — |
| `account_id` | `account_id` | `StringUUID` | 非空 | `operation_log_account_action_idx`（复合） | — |
| `action` | `action` | `String(255)` | 非空 | `operation_log_account_action_idx`（复合） | — |
| `content` | `content` | `sa.JSON` | — | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `created_ip` | `created_ip` | `String(255)` | 非空 | — | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

索引明细：

- `operation_log_account_action_idx`：列：`tenant_id`、`account_id`、`action`。

## tenant_credit_pools

来源：`api/migrations/versions/2025_12_25_1039-7df29de0f6be_add_credit_pool.py:29-38`（迁移 create_table（模型无对应类，PostgreSQL 分支）），7 列。本表不在 api/models 里，仅由迁移 7df29de0f6be 的 upgrade 建表（api/migrations/env.py 的 include_object 把它标为 retired 的迁移/回滚产物，autogenerate 对比时忽略）。upgrade 有 PostgreSQL 与其他数据库两个分支，这里照录 PostgreSQL 分支；其他分支的差异是 `id` 无数据库端默认、`created_at`/`updated_at` 的默认写法为 `sa.func.current_timestamp()`。两条单列索引在该建表块之后的 batch_alter_table 里创建。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`tenant_credit_pool_pkey`）；非空；数据库端默认 `sa.text('uuid_generate_v4()')` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | — | — |
| `pool_type` | `pool_type` | `sa.String(length=40)` | 非空；数据库端默认 `'trial'` | — | — |
| `quota_limit` | `quota_limit` | `sa.BigInteger` | 非空 | — | — |
| `quota_used` | `quota_used` | `sa.BigInteger` | 非空 | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `sa.text('CURRENT_TIMESTAMP')` | — | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空；数据库端默认 `sa.text('CURRENT_TIMESTAMP')` | — | — |

## 来源

- [1] [oss] langgenius/dify（修改版 Apache 2.0：附加多租户运营与 LOGO 条款，其余遵循 Apache 2.0）commit `c352bd2` 的 `api/models/`：各表的「来源」行给出模型类定义所在的文件与行号。列继承：`id`、`created_at`、`updated_at` 三列可继承自 DefaultFieldsMixin（`api/models/base.py:27-53`）、DefaultFieldsDCMixin（`api/models/base.py:60-90`）、AgentDefaultFieldsDCMixin（`api/models/agent.py:155-180`），继承它们的表在表注里写明。 可空性、默认值语义按 SQLAlchemy 2.0.49（`api/uv.lock` 锁定）的 `orm/properties.py` 移植，类型方言映射在 `api/models/types.py`，约束命名约定在 `api/models/engine.py`。
