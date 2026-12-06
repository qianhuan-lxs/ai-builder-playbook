# dify 表结构：模型供应商与凭据

> 表由 SQLAlchemy 2.0 声明式模型定义（api/models/*.py 的 mapped_column），本文件逐列照录模型声明，由 `scripts/extract/ai-platform-dify.mjs` 从源码提取，不做概括；生产库的实际结构由 Alembic 迁移链演进，与模型的列级差异由提取脚本的交叉校验报告。 [1]

> 基线：langgenius/dify @ c352bd2（修改版 Apache 2.0；GitHub tarball 只读快照）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

本子域 10 张表。读法与取舍见 [provider-credential](../provider-credential.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列名与字段名**：列名默认等于模型类里的 Python 属性名；个别列显式改名（私有属性映射公开列，如 `_features` → `features`），「Python 字段」列照录属性名。
- **类型**：照录 `mapped_column(...)` 的类型实参写法。自定义类型是 api/models/types.py 里的 TypeDecorator，方言映射照录自它的 `load_dialect_impl`：`StringUUID` 在 PostgreSQL 建为 `UUID`、其余库 `CHAR(36)`；`LongText` 建为 `TEXT`（MySQL `LONGTEXT`）；`EnumText(枚举, length=N)` 建为 `VARCHAR(N)`，不传 length 时取 `max(最长枚举值长度, 20)`；`AdjustedJSON` 在 PostgreSQL 建为 `JSONB`、其余库 `JSON`；`FrozenPydanticModelColumn` 建为 `TEXT`（MySQL `LONGTEXT`）。
- **可空性**：SQLAlchemy 2.0 由注解决定——`Mapped[str | None]` 可空，`Mapped[str]`、`Mapped[Any]` 非空（锁定的 SQLAlchemy 2.0.49 orm/properties.py：`nullable = includes_none(annotation)`），显式 `nullable=` 实参覆盖两者；「非空」按生效结果写。未写类型实参的列按注解推导类型，本项目仅两处 `Mapped[int]` → `Integer`，在类型格标注。
- **约束与默认值**：主键、唯一约束的名称照录 `__table_args__`；未显式命名的按 api/models/engine.py 的命名约定派生（`uq_<表>_<首列>_key`、`<表>_pkey`）。默认值区分两端：Python 端（`insert_default` / 非 None 的 `default` / `default_factory`，构造或 insert 时应用）写「默认 `表达式`（Python 端）」；数据库端（`server_default`，进 DDL）写「数据库端默认 `表达式`」；`default=None` 只做 dataclass 占位，不产生默认。「更新时刷新」是 `onupdate=`，UPDATE 时执行，不进 DDL。
- **索引**：来自 `__table_args__` 的 `sa.Index` / `Index` / `adjusted_json_index(...)`（后者仅在 PostgreSQL 生成 GIN，其他方言该索引为 None）。未显式命名的索引按 api/models/engine.py 的命名约定派生为 `表_列0_列N_idx`（只有纯列参与命名，`sa.desc(...)` 之类的表达式列不参与，SQLAlchemy 2.0.49 sql/naming.py 的 `column_0_N_name` 取 `const.columns` 的名字）；唯一约束由唯一索引支撑，成员列在「索引」格标出；复合、带条件（`postgresql_where`）的在「索引明细」展开。模型里的 relationship() 不建列，在表尾单独列出。

## providers

来源：`api/models/provider.py:32-73`（模型类 `Provider`），12 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`provider_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `provider_tenant_id_provider_idx`（复合） `unique_provider_name_type_quota`（唯一，复合） | — |
| `provider_name` | `provider_name` | `String(255)` | 非空 | `provider_tenant_id_provider_idx`（复合） `unique_provider_name_type_quota`（唯一，复合） | — |
| `provider_type` | `provider_type` | `EnumText(ProviderType, length=40)` | 非空；默认 `ProviderType.CUSTOM`（Python 端） | `unique_provider_name_type_quota`（唯一，复合） | — |
| `is_valid` | `is_valid` | `sa.Boolean` | 非空；默认 `False`（Python 端） | — | — |
| `last_used` | `last_used` | `DateTime` | — | — | — |
| `credential_id` | `credential_id` | `StringUUID` | — | — | — |
| `quota_type` | `quota_type` | `EnumText(ProviderQuotaType, length=40)` | 数据库端默认 `text("''")` | `unique_provider_name_type_quota`（唯一，复合） | — |
| `quota_limit` | `quota_limit` | `sa.BigInteger` | — | — | — |
| `quota_used` | `quota_used` | `sa.BigInteger` | 默认 `0`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

索引明细：

- `provider_tenant_id_provider_idx`：列：`tenant_id`、`provider_name`。
- `unique_provider_name_type_quota`：唯一约束；列：`tenant_id`、`provider_name`、`provider_type`、`quota_type`。

## provider_credentials

来源：`api/models/provider.py:290-317`（模型类 `ProviderCredential`），9 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`provider_credential_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `provider_credential_tenant_provider_idx`（复合） | — |
| `provider_name` | `provider_name` | `String(255)` | 非空 | `provider_credential_tenant_provider_idx`（复合） | — |
| `credential_name` | `credential_name` | `String(255)` | 非空 | — | — |
| `encrypted_config` | `encrypted_config` | `LongText` | 非空 | — | — |
| `user_id` | `user_id` | `StringUUID` | — | — | — |
| `visibility` | `visibility` | `EnumText(PermissionEnum, length=40)` | 非空；默认 `PermissionEnum.ALL_TEAM`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

索引明细：

- `provider_credential_tenant_provider_idx`：列：`tenant_id`、`provider_name`。

## provider_models

来源：`api/models/provider.py:121-149`（模型类 `ProviderModel`），9 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`provider_model_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `provider_model_tenant_id_provider_idx`（复合） `unique_provider_model_name`（唯一，复合） | — |
| `provider_name` | `provider_name` | `String(255)` | 非空 | `provider_model_tenant_id_provider_idx`（复合） `unique_provider_model_name`（唯一，复合） | — |
| `model_name` | `model_name` | `String(255)` | 非空 | `unique_provider_model_name`（唯一，复合） | — |
| `model_type` | `model_type` | `EnumText(ModelType, length=40)` | 非空 | `unique_provider_model_name`（唯一，复合） | — |
| `credential_id` | `credential_id` | `StringUUID` | — | — | — |
| `is_valid` | `is_valid` | `sa.Boolean` | 非空；默认 `False`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

索引明细：

- `provider_model_tenant_id_provider_idx`：列：`tenant_id`、`provider_name`。
- `unique_provider_model_name`：唯一约束；列：`tenant_id`、`provider_name`、`model_name`、`model_type`。

## provider_model_credentials

来源：`api/models/provider.py:320-351`（模型类 `ProviderModelCredential`），9 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`provider_model_credential_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `provider_model_credential_tenant_provider_model_idx`（复合） | — |
| `provider_name` | `provider_name` | `String(255)` | 非空 | `provider_model_credential_tenant_provider_model_idx`（复合） | — |
| `model_name` | `model_name` | `String(255)` | 非空 | `provider_model_credential_tenant_provider_model_idx`（复合） | — |
| `model_type` | `model_type` | `EnumText(ModelType, length=40)` | 非空 | `provider_model_credential_tenant_provider_model_idx`（复合） | — |
| `credential_name` | `credential_name` | `String(255)` | 非空 | — | — |
| `encrypted_config` | `encrypted_config` | `LongText` | 非空 | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

索引明细：

- `provider_model_credential_tenant_provider_model_idx`：列：`tenant_id`、`provider_name`、`model_name`、`model_type`。

## provider_model_settings

来源：`api/models/provider.py:229-254`（模型类 `ProviderModelSetting`），9 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`provider_model_setting_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `provider_model_setting_tenant_provider_model_idx`（复合） | — |
| `provider_name` | `provider_name` | `String(255)` | 非空 | `provider_model_setting_tenant_provider_model_idx`（复合） | — |
| `model_name` | `model_name` | `String(255)` | 非空 | — | — |
| `model_type` | `model_type` | `EnumText(ModelType, length=40)` | 非空 | `provider_model_setting_tenant_provider_model_idx`（复合） | — |
| `enabled` | `enabled` | `sa.Boolean` | 非空；默认 `True`（Python 端） | — | — |
| `load_balancing_enabled` | `load_balancing_enabled` | `sa.Boolean` | 非空；默认 `False`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

索引明细：

- `provider_model_setting_tenant_provider_model_idx`：列：`tenant_id`、`provider_name`、`model_type`。

## tenant_default_models

来源：`api/models/provider.py:152-172`（模型类 `TenantDefaultModel`），7 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`tenant_default_model_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `tenant_default_model_tenant_id_provider_type_idx`（复合） `unique_tenant_default_model_type`（唯一，复合） | — |
| `provider_name` | `provider_name` | `String(255)` | 非空 | `tenant_default_model_tenant_id_provider_type_idx`（复合） | — |
| `model_name` | `model_name` | `String(255)` | 非空 | — | — |
| `model_type` | `model_type` | `EnumText(ModelType, length=40)` | 非空 | `tenant_default_model_tenant_id_provider_type_idx`（复合） `unique_tenant_default_model_type`（唯一，复合） | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

索引明细：

- `tenant_default_model_tenant_id_provider_type_idx`：列：`tenant_id`、`provider_name`、`model_type`。
- `unique_tenant_default_model_type`：唯一约束；列：`tenant_id`、`model_type`。

## tenant_preferred_model_providers

来源：`api/models/provider.py:175-193`（模型类 `TenantPreferredModelProvider`），6 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`tenant_preferred_model_provider_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `tenant_preferred_model_provider_tenant_provider_idx`（复合） | — |
| `provider_name` | `provider_name` | `String(255)` | 非空 | `tenant_preferred_model_provider_tenant_provider_idx`（复合） | — |
| `preferred_provider_type` | `preferred_provider_type` | `EnumText(ProviderType, length=40)` | 非空 | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

索引明细：

- `tenant_preferred_model_provider_tenant_provider_idx`：列：`tenant_id`、`provider_name`。

## provider_orders

来源：`api/models/provider.py:196-226`（模型类 `ProviderOrder`），16 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`provider_order_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `provider_order_tenant_provider_idx`（复合） | — |
| `provider_name` | `provider_name` | `String(255)` | 非空 | `provider_order_tenant_provider_idx`（复合） | — |
| `account_id` | `account_id` | `StringUUID` | 非空 | — | — |
| `payment_product_id` | `payment_product_id` | `String(191)` | 非空 | — | — |
| `payment_id` | `payment_id` | `String(191)` | — | — | — |
| `transaction_id` | `transaction_id` | `String(191)` | — | — | — |
| `quantity` | `quantity` | `sa.Integer` | 非空；数据库端默认 `text("1")` | — | — |
| `currency` | `currency` | `String(40)` | — | — | — |
| `total_amount` | `total_amount` | `sa.Integer` | — | — | — |
| `payment_status` | `payment_status` | `EnumText(PaymentStatus, length=40)` | 非空；数据库端默认 `text("'wait_pay'")` | — | — |
| `paid_at` | `paid_at` | `DateTime` | — | — | — |
| `pay_failed_at` | `pay_failed_at` | `DateTime` | — | — | — |
| `refunded_at` | `refunded_at` | `DateTime` | — | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

索引明细：

- `provider_order_tenant_provider_idx`：列：`tenant_id`、`provider_name`。

## load_balancing_model_configs

来源：`api/models/provider.py:257-287`（模型类 `LoadBalancingModelConfig`），12 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`load_balancing_model_config_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `load_balancing_model_config_tenant_provider_model_idx`（复合） | — |
| `provider_name` | `provider_name` | `String(255)` | 非空 | `load_balancing_model_config_tenant_provider_model_idx`（复合） | — |
| `model_name` | `model_name` | `String(255)` | 非空 | — | — |
| `model_type` | `model_type` | `EnumText(ModelType, length=40)` | 非空 | `load_balancing_model_config_tenant_provider_model_idx`（复合） | — |
| `name` | `name` | `String(255)` | 非空 | — | — |
| `encrypted_config` | `encrypted_config` | `LongText` | — | — | — |
| `credential_id` | `credential_id` | `StringUUID` | — | — | — |
| `credential_source_type` | `credential_source_type` | `EnumText(CredentialSourceType, length=40)` | — | — | — |
| `enabled` | `enabled` | `sa.Boolean` | 非空；默认 `True`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

索引明细：

- `load_balancing_model_config_tenant_provider_model_idx`：列：`tenant_id`、`provider_name`、`model_type`。

## credential_permissions

来源：`api/models/credential_permission.py:22-51`（模型类 `CredentialPermission`），7 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`credential_permission_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `credential_id` | `credential_id` | `StringUUID` | 非空 | `idx_credential_permissions_credential`（复合） | — |
| `credential_type` | `credential_type` | `String(40)` | 非空 | `idx_credential_permissions_credential`（复合） | — |
| `account_id` | `account_id` | `StringUUID` | 非空 | `idx_credential_permissions_account_id` | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `idx_credential_permissions_tenant_id` | — |
| `has_permission` | `has_permission` | `sa.Boolean` | 非空；默认 `True`（Python 端）；数据库端默认 `sa.true()` | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |

索引明细：

- `idx_credential_permissions_credential`：列：`credential_id`、`credential_type`。

## 来源

- [1] [oss] langgenius/dify（修改版 Apache 2.0：附加多租户运营与 LOGO 条款，其余遵循 Apache 2.0）commit `c352bd2` 的 `api/models/`：各表的「来源」行给出模型类定义所在的文件与行号。列继承：`id`、`created_at`、`updated_at` 三列可继承自 DefaultFieldsMixin（`api/models/base.py:27-53`）、DefaultFieldsDCMixin（`api/models/base.py:60-90`）、AgentDefaultFieldsDCMixin（`api/models/agent.py:155-180`），继承它们的表在表注里写明。 可空性、默认值语义按 SQLAlchemy 2.0.49（`api/uv.lock` 锁定）的 `orm/properties.py` 移植，类型方言映射在 `api/models/types.py`，约束命名约定在 `api/models/engine.py`。
