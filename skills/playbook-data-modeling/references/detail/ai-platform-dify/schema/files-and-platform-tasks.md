# dify 表结构：文件与平台任务

> 表由 SQLAlchemy 2.0 声明式模型定义（api/models/*.py 的 mapped_column），本文件逐列照录模型声明，由 `scripts/extract/ai-platform-dify.mjs` 从源码提取，不做概括；生产库的实际结构由 Alembic 迁移链演进，与模型的列级差异由提取脚本的交叉校验报告。 [1]

> 基线：langgenius/dify @ c352bd2（修改版 Apache 2.0；GitHub tarball 只读快照）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

本子域 7 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列名与字段名**：列名默认等于模型类里的 Python 属性名；个别列显式改名（私有属性映射公开列，如 `_features` → `features`），「Python 字段」列照录属性名。
- **类型**：照录 `mapped_column(...)` 的类型实参写法。自定义类型是 api/models/types.py 里的 TypeDecorator，方言映射照录自它的 `load_dialect_impl`：`StringUUID` 在 PostgreSQL 建为 `UUID`、其余库 `CHAR(36)`；`LongText` 建为 `TEXT`（MySQL `LONGTEXT`）；`EnumText(枚举, length=N)` 建为 `VARCHAR(N)`，不传 length 时取 `max(最长枚举值长度, 20)`；`AdjustedJSON` 在 PostgreSQL 建为 `JSONB`、其余库 `JSON`；`FrozenPydanticModelColumn` 建为 `TEXT`（MySQL `LONGTEXT`）。
- **可空性**：SQLAlchemy 2.0 由注解决定——`Mapped[str | None]` 可空，`Mapped[str]`、`Mapped[Any]` 非空（锁定的 SQLAlchemy 2.0.49 orm/properties.py：`nullable = includes_none(annotation)`），显式 `nullable=` 实参覆盖两者；「非空」按生效结果写。未写类型实参的列按注解推导类型，本项目仅两处 `Mapped[int]` → `Integer`，在类型格标注。
- **约束与默认值**：主键、唯一约束的名称照录 `__table_args__`；未显式命名的按 api/models/engine.py 的命名约定派生（`uq_<表>_<首列>_key`、`<表>_pkey`）。默认值区分两端：Python 端（`insert_default` / 非 None 的 `default` / `default_factory`，构造或 insert 时应用）写「默认 `表达式`（Python 端）」；数据库端（`server_default`，进 DDL）写「数据库端默认 `表达式`」；`default=None` 只做 dataclass 占位，不产生默认。「更新时刷新」是 `onupdate=`，UPDATE 时执行，不进 DDL。
- **索引**：来自 `__table_args__` 的 `sa.Index` / `Index` / `adjusted_json_index(...)`（后者仅在 PostgreSQL 生成 GIN，其他方言该索引为 None）。未显式命名的索引按 api/models/engine.py 的命名约定派生为 `表_列0_列N_idx`（只有纯列参与命名，`sa.desc(...)` 之类的表达式列不参与，SQLAlchemy 2.0.49 sql/naming.py 的 `column_0_N_name` 取 `const.columns` 的名字）；唯一约束由唯一索引支撑，成员列在「索引」格标出；复合、带条件（`postgresql_where`）的在「索引明细」展开。模型里的 relationship() 不建列，在表尾单独列出。

## upload_files

来源：`api/models/model.py:2308-2358`（模型类 `UploadFile`），16 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`upload_file_pkey`）；非空；默认 `lambda: str(uuid4())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `upload_file_owner_idx`（复合） | — |
| `storage_type` | `storage_type` | `EnumText(StorageType, length=255)` | 非空 | — | — |
| `key` | `key` | `String(255)` | 非空 | — | — |
| `name` | `name` | `String(255)` | 非空 | — | — |
| `size` | `size` | `sa.Integer` | 非空 | — | — |
| `extension` | `extension` | `String(255)` | 非空 | — | — |
| `mime_type` | `mime_type` | `String(255)` | — | — | — |
| `created_by` | `created_by` | `StringUUID` | 非空 | `upload_file_owner_idx`（复合） | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `used` | `used` | `sa.Boolean` | 非空；数据库端默认 `sa.false()` | — | — |
| `created_by_role` | `created_by_role` | `EnumText(CreatorUserRole, length=255)` | 非空；默认 `CreatorUserRole.ACCOUNT`（Python 端） | `upload_file_owner_idx`（复合） | — |
| `used_by` | `used_by` | `StringUUID` | — | — | — |
| `used_at` | `used_at` | `sa.DateTime` | — | — | — |
| `hash` | `hash` | `String(255)` | — | — | — |
| `source_url` | `source_url` | `LongText` | 非空；默认 `""`（Python 端） | — | — |

索引明细：

- `upload_file_owner_idx`：列：`tenant_id`、`created_by_role`、`created_by`。

## file_transfers

来源：`api/models/file_transfer.py:15-38`（模型类 `FileTransfer`），13 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`file_transfers_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | `file_transfer_owner_created_idx`（复合） | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `owner_id` | `owner_id` | `sa.String(64)` | 非空 | `file_transfer_owner_created_idx`（复合） | — |
| `token_digest` | `token_digest` | `sa.String(64)` | 非空 | — | — |
| `direction` | `direction` | `sa.String(8)` | 非空；检查 `direction IN ('in', 'out')`（`file_transfer_direction`） | — | — |
| `folder` | `folder` | `sa.Boolean` | 非空 | — | — |
| `expires_at` | `expires_at` | `sa.DateTime` | 非空 | `file_transfer_expires_idx` | — |
| `name` | `name` | `sa.String(NAME_MAX_LENGTH)` | — | — | — |
| `mime_type` | `mime_type` | `sa.String(MIME_TYPE_MAX_LENGTH)` | — | — | — |
| `size` | `size` | `sa.BigInteger` | — | — | — |
| `sha256` | `sha256` | `sa.String(64)` | — | — | — |
| `received_at` | `received_at` | `sa.DateTime` | — | — | — |

索引明细：

- `file_transfer_owner_created_idx`：列：`owner_id`、`created_at`。

## file_scan_providers

来源：`api/models/file_scan.py:39-60`（模型类 `FileScanProvider`），12 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`file_scan_provider_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `file_scan_provider_tenant_name_uq`（唯一，复合） `file_scan_provider_tenant_idx` | — |
| `name` | `name` | `String(255)` | 非空 | `file_scan_provider_tenant_name_uq`（唯一，复合） | — |
| `provider_type` | `provider_type` | `String(32)` | 非空 | — | — |
| `config` | `config` | `sa.JSON` | 非空；默认 `dict`（Python 端） | — | — |
| `encrypted_credentials` | `encrypted_credentials` | `LongText` | — | — | — |
| `status` | `status` | `EnumText(FileScanProviderStatus, length=16)` | 非空；默认 `FileScanProviderStatus.ACTIVE`（Python 端）；数据库端默认 `sa.text("'active'")` | — | — |
| `last_error` | `last_error` | `String(255)` | — | — | — |
| `last_tested_at` | `last_tested_at` | `DateTime` | — | — | — |
| `created_by` | `created_by` | `StringUUID` | — | — | — |

索引明细：

- `file_scan_provider_tenant_name_uq`：唯一约束；列：`tenant_id`、`name`。

## file_scan_policies

来源：`api/models/file_scan.py:63-88`（模型类 `FileScanPolicy`），11 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`file_scan_policy_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `file_scan_policy_scope_uq`（唯一，复合） `file_scan_policy_provider_idx`（复合） | — |
| `scope_type` | `scope_type` | `String(64)` | 非空 | `file_scan_policy_scope_uq`（唯一，复合） | — |
| `scope_id` | `scope_id` | `String(255)` | 非空 | `file_scan_policy_scope_uq`（唯一，复合） | — |
| `enabled` | `enabled` | `sa.Boolean` | 非空；默认 `False`（Python 端）；数据库端默认 `sa.false()` | — | — |
| `provider_id` | `provider_id` | `StringUUID` | — | `file_scan_policy_provider_idx`（复合） | — |
| `on_unavailable` | `on_unavailable` | `EnumText(FileScanFallbackAction, length=16)` | 非空；默认 `FileScanFallbackAction.BLOCK`（Python 端）；数据库端默认 `sa.text("'block'")` | — | — |
| `on_unscannable` | `on_unscannable` | `EnumText(FileScanFallbackAction, length=16)` | 非空；默认 `FileScanFallbackAction.BLOCK`（Python 端）；数据库端默认 `sa.text("'block'")` | — | — |
| `updated_by` | `updated_by` | `StringUUID` | — | — | — |

索引明细：

- `file_scan_policy_scope_uq`：唯一约束；列：`tenant_id`、`scope_type`、`scope_id`。
- `file_scan_policy_provider_idx`：列：`tenant_id`、`provider_id`。

## file_scan_records

来源：`api/models/file_scan.py:91-117`（模型类 `FileScanRecord`），21 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`file_scan_record_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | `file_scan_record_hash_idx`（复合） `file_scan_record_upload_file_idx`（复合） `file_scan_record_scope_idx`（复合） | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `file_scan_record_hash_idx`（复合） `file_scan_record_upload_file_idx`（复合） `file_scan_record_scope_idx`（复合） | — |
| `provider_id` | `provider_id` | `StringUUID` | 非空 | `file_scan_record_hash_idx`（复合） | — |
| `provider_type` | `provider_type` | `String(32)` | 非空 | — | — |
| `provider_name` | `provider_name` | `String(255)` | 非空 | — | — |
| `file_hash` | `file_hash` | `String(255)` | 非空 | `file_scan_record_hash_idx`（复合） | — |
| `file_name` | `file_name` | `String(255)` | 非空 | — | — |
| `file_size` | `file_size` | `sa.BigInteger` | 非空 | — | — |
| `status` | `status` | `EnumText(FileScanRecordStatus, length=16)` | 非空 | — | — |
| `allowed` | `allowed` | `sa.Boolean` | 非空 | — | — |
| `upload_file_id` | `upload_file_id` | `StringUUID` | — | `file_scan_record_upload_file_idx`（复合） | — |
| `scope_type` | `scope_type` | `String(64)` | — | `file_scan_record_scope_idx`（复合） | — |
| `scope_id` | `scope_id` | `String(255)` | — | `file_scan_record_scope_idx`（复合） | — |
| `problem` | `problem` | `String(32)` | — | — | — |
| `threats` | `threats` | `sa.JSON` | 非空；默认 `list`（Python 端） | — | — |
| `engine` | `engine` | `String(255)` | — | — | — |
| `message` | `message` | `LongText` | — | — | — |
| `external_id` | `external_id` | `String(255)` | — | — | — |
| `size_limit` | `size_limit` | `sa.BigInteger` | — | — | — |

索引明细：

- `file_scan_record_hash_idx`：列：`tenant_id`、`provider_id`、`file_hash`、`created_at`。
- `file_scan_record_upload_file_idx`：列：`tenant_id`、`upload_file_id`、`created_at`。
- `file_scan_record_scope_idx`：列：`tenant_id`、`scope_type`、`scope_id`、`created_at`。

## celery_taskmeta

来源：`api/models/task.py:14-38`（模型类 `CeleryTask`），12 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `sa.Integer` | 主键（`celery_taskmeta_pkey`）；非空 | — | — |
| `task_id` | `task_id` | `String(155)` | 非空；唯一（`celery_taskmeta_task_id_key`） | — | — |
| `status` | `status` | `String(50)` | 非空；默认 `states.PENDING`（Python 端） | — | — |
| `result` | `result` | `BinaryData` | — | — | — |
| `date_done` | `date_done` | `DateTime` | 默认 `naive_utc_now`（Python 端）；更新时刷新 `naive_utc_now` | — | — |
| `traceback` | `traceback` | `LongText` | — | — | — |
| `name` | `name` | `String(155)` | — | — | — |
| `args` | `args` | `BinaryData` | — | — | — |
| `kwargs` | `kwargs` | `BinaryData` | — | — | — |
| `worker` | `worker` | `String(155)` | — | — | — |
| `retries` | `retries` | `sa.Integer` | — | — | — |
| `queue` | `queue` | `String(155)` | — | — | — |

## celery_tasksetmeta

来源：`api/models/task.py:41-53`（模型类 `CeleryTaskSet`），4 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `sa.Integer` | 主键（`celery_tasksetmeta_pkey`）；非空 | — | — |
| `taskset_id` | `taskset_id` | `String(155)` | 非空；唯一（`celery_tasksetmeta_taskset_id_key`） | — | — |
| `result` | `result` | `BinaryData` | — | — | — |
| `date_done` | `date_done` | `DateTime` | 默认 `naive_utc_now`（Python 端） | — | — |

## 来源

- [1] [oss] langgenius/dify（修改版 Apache 2.0：附加多租户运营与 LOGO 条款，其余遵循 Apache 2.0）commit `c352bd2` 的 `api/models/`：各表的「来源」行给出模型类定义所在的文件与行号。列继承：`id`、`created_at`、`updated_at` 三列可继承自 DefaultFieldsMixin（`api/models/base.py:27-53`）、DefaultFieldsDCMixin（`api/models/base.py:60-90`）、AgentDefaultFieldsDCMixin（`api/models/agent.py:155-180`），继承它们的表在表注里写明。 可空性、默认值语义按 SQLAlchemy 2.0.49（`api/uv.lock` 锁定）的 `orm/properties.py` 移植，类型方言映射在 `api/models/types.py`，约束命名约定在 `api/models/engine.py`。
