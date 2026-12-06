# dify 表结构：人工输入（HITL）

> 表由 SQLAlchemy 2.0 声明式模型定义（api/models/*.py 的 mapped_column），本文件逐列照录模型声明，由 `scripts/extract/ai-platform-dify.mjs` 从源码提取，不做概括；生产库的实际结构由 Alembic 迁移链演进，与模型的列级差异由提取脚本的交叉校验报告。 [1]

> 基线：langgenius/dify @ c352bd2（修改版 Apache 2.0；GitHub tarball 只读快照）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

本子域 21 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列名与字段名**：列名默认等于模型类里的 Python 属性名；个别列显式改名（私有属性映射公开列，如 `_features` → `features`），「Python 字段」列照录属性名。
- **类型**：照录 `mapped_column(...)` 的类型实参写法。自定义类型是 api/models/types.py 里的 TypeDecorator，方言映射照录自它的 `load_dialect_impl`：`StringUUID` 在 PostgreSQL 建为 `UUID`、其余库 `CHAR(36)`；`LongText` 建为 `TEXT`（MySQL `LONGTEXT`）；`EnumText(枚举, length=N)` 建为 `VARCHAR(N)`，不传 length 时取 `max(最长枚举值长度, 20)`；`AdjustedJSON` 在 PostgreSQL 建为 `JSONB`、其余库 `JSON`；`FrozenPydanticModelColumn` 建为 `TEXT`（MySQL `LONGTEXT`）。
- **可空性**：SQLAlchemy 2.0 由注解决定——`Mapped[str | None]` 可空，`Mapped[str]`、`Mapped[Any]` 非空（锁定的 SQLAlchemy 2.0.49 orm/properties.py：`nullable = includes_none(annotation)`），显式 `nullable=` 实参覆盖两者；「非空」按生效结果写。未写类型实参的列按注解推导类型，本项目仅两处 `Mapped[int]` → `Integer`，在类型格标注。
- **约束与默认值**：主键、唯一约束的名称照录 `__table_args__`；未显式命名的按 api/models/engine.py 的命名约定派生（`uq_<表>_<首列>_key`、`<表>_pkey`）。默认值区分两端：Python 端（`insert_default` / 非 None 的 `default` / `default_factory`，构造或 insert 时应用）写「默认 `表达式`（Python 端）」；数据库端（`server_default`，进 DDL）写「数据库端默认 `表达式`」；`default=None` 只做 dataclass 占位，不产生默认。「更新时刷新」是 `onupdate=`，UPDATE 时执行，不进 DDL。
- **索引**：来自 `__table_args__` 的 `sa.Index` / `Index` / `adjusted_json_index(...)`（后者仅在 PostgreSQL 生成 GIN，其他方言该索引为 None）。未显式命名的索引按 api/models/engine.py 的命名约定派生为 `表_列0_列N_idx`（只有纯列参与命名，`sa.desc(...)` 之类的表达式列不参与，SQLAlchemy 2.0.49 sql/naming.py 的 `column_0_N_name` 取 `const.columns` 的名字）；唯一约束由唯一索引支撑，成员列在「索引」格标出；复合、带条件（`postgresql_where`）的在「索引明细」展开。模型里的 relationship() 不建列，在表尾单独列出。

## human_input_forms

来源：`api/models/human_input.py:28-76`（模型类 `HumanInputForm`），19 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsMixin（`api/models/base.py:27-53`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`human_input_forms_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | `human_input_forms_status_created_at_idx`（复合） | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | — | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | — | — |
| `workflow_run_id` | `workflow_run_id` | `StringUUID` | — | `human_input_forms_workflow_run_id_node_id_idx`（复合） | — |
| `conversation_id` | `conversation_id` | `StringUUID` | — | — | — |
| `form_kind` | `form_kind` | `EnumText(HumanInputFormKind)` | 非空；默认 `HumanInputFormKind.RUNTIME`（Python 端） | — | — |
| `node_id` | `node_id` | `sa.String(60)` | 非空 | `human_input_forms_workflow_run_id_node_id_idx`（复合） | — |
| `form_definition` | `form_definition` | `sa.Text` | 非空 | — | — |
| `rendered_content` | `rendered_content` | `sa.Text` | 非空 | — | — |
| `status` | `status` | `EnumText(HumanInputFormStatus)` | 非空；默认 `HumanInputFormStatus.WAITING`（Python 端） | `human_input_forms_status_expiration_time_idx`（复合） `human_input_forms_status_created_at_idx`（复合） | — |
| `expiration_time` | `expiration_time` | `sa.DateTime` | 非空 | `human_input_forms_status_expiration_time_idx`（复合） | — |
| `selected_action_id` | `selected_action_id` | `sa.String(200)` | — | — | — |
| `submitted_data` | `submitted_data` | `sa.Text` | — | — | — |
| `submitted_at` | `submitted_at` | `sa.DateTime` | — | — | — |
| `submission_user_id` | `submission_user_id` | `StringUUID` | — | — | — |
| `submission_end_user_id` | `submission_end_user_id` | `StringUUID` | — | — | — |
| `completed_by_recipient_id` | `completed_by_recipient_id` | `StringUUID` | — | — | — |

索引明细：

- `human_input_forms_workflow_run_id_node_id_idx`：列：`workflow_run_id`、`node_id`。
- `human_input_forms_status_expiration_time_idx`：列：`status`、`expiration_time`。
- `human_input_forms_status_created_at_idx`：列：`status`、`created_at`。

## human_input_form_deliveries

来源：`api/models/human_input.py:93-111`（模型类 `HumanInputDelivery`），7 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsMixin（`api/models/base.py:27-53`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`human_input_form_deliveries_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `form_id` | `form_id` | `StringUUID` | 非空 | `human_input_form_deliveries_form_id_idx` | — |
| `delivery_method_type` | `delivery_method_type` | `EnumText(DeliveryMethodType)` | 非空 | — | — |
| `delivery_config_id` | `delivery_config_id` | `StringUUID` | — | — | — |
| `channel_payload` | `channel_payload` | `sa.Text` | 非空 | — | — |

索引明细：

- `human_input_form_deliveries_form_id_idx`：源码未命名，名字按 api/models/engine.py 的命名约定派生。

## human_input_form_recipients

来源：`api/models/human_input.py:239-263`（模型类 `HumanInputFormRecipient`），8 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsMixin（`api/models/base.py:27-53`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`human_input_form_recipients_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `form_id` | `form_id` | `StringUUID` | 非空 | `human_input_form_recipients_form_id_idx` | — |
| `delivery_id` | `delivery_id` | `StringUUID` | 非空 | `human_input_form_recipients_delivery_id_idx` | — |
| `recipient_type` | `recipient_type` | `EnumText(RecipientType)` | 非空 | — | — |
| `recipient_payload` | `recipient_payload` | `sa.Text` | 非空 | — | — |
| `access_token` | `access_token` | `sa.VARCHAR(_token_field_length)` | 非空；唯一（`human_input_form_recipients_access_token_key`）；默认 `_generate_token`（Python 端） | — | — |

索引明细：

- `human_input_form_recipients_form_id_idx`：源码未命名，名字按 api/models/engine.py 的命名约定派生。
- `human_input_form_recipients_delivery_id_idx`：源码未命名，名字按 api/models/engine.py 的命名约定派生。

## human_input_form_upload_files

来源：`api/models/human_input.py:332-350`（模型类 `HumanInputFormUploadFile`），8 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsMixin（`api/models/base.py:27-53`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`human_input_form_upload_files_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | — | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | — | — |
| `form_id` | `form_id` | `StringUUID` | 非空 | `human_input_form_upload_files_form_id_idx` | — |
| `upload_file_id` | `upload_file_id` | `StringUUID` | 非空；唯一（`human_input_form_upload_files_upload_file_id_key`） | — | — |
| `upload_token_id` | `upload_token_id` | `StringUUID` | 非空 | `human_input_form_upload_files_upload_token_id_idx` | — |

## human_input_form_upload_tokens

来源：`api/models/human_input.py:301-321`（模型类 `HumanInputFormUploadToken`），8 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsMixin（`api/models/base.py:27-53`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`human_input_form_upload_tokens_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | — | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | — | — |
| `form_id` | `form_id` | `StringUUID` | 非空 | `human_input_form_upload_tokens_form_id_idx` | — |
| `recipient_id` | `recipient_id` | `StringUUID` | 非空 | — | — |
| `token` | `token` | `sa.String(255)` | 非空；唯一（`human_input_form_upload_tokens_token_key`） | — | — |

## human_input_contact_identities

来源：`api/models/human_input_v2.py:166-203`（模型类 `HumanInputContactIdentity`），5 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。 多列检查约束：`"(subject_type = 'account' AND account_id IS NOT NULL) OR " "(subject_type = 'external' AND account_id IS NULL)"`（`human_input_contact_identities_subject_type_ck`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`human_input_contact_identities_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `subject_type` | `subject_type` | `EnumText(ContactSubjectType)` | 非空 | — | Immutable Account or External subject discriminator. |
| `account_id` | `account_id` | `StringUUID` | 唯一（`human_input_contact_identities_account_id_uq`） | — | Logical accounts.id reference for Account subjects only. |

## human_input_external_contact_profiles

来源：`api/models/human_input_v2.py:218-291`（模型类 `HumanInputExternalContactProfile`），9 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `contact_id` | `contact_id` | `StringUUID` | 主键（`human_input_external_contact_profiles_pkey`）；非空 | — | Logical human_input_contact_identities.id reference for one External subject. |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `hiecp_tenant_normalized_email_uq`（唯一，复合） `hiecp_tenant_normalized_name_idx`（复合） | Owning tenants.id used by every current External Contact lookup. |
| `name` | `name` | `sa.String(255)` | 非空 | — | Workspace-managed display name. |
| `normalized_name` | `normalized_name` | `sa.String(255)` | 非空 | `hiecp_tenant_normalized_name_idx`（复合） | Canonical search value maintained by External Contact writes. |
| `email` | `email` | `sa.String(320)` | 非空 | — | Workspace-managed deliverable Email address. |
| `normalized_email` | `normalized_email` | `sa.String(320)` | 非空 | `hiecp_tenant_normalized_email_uq`（唯一，复合） | Canonical Email equality value maintained by External Contact writes. |
| `avatar_file_id` | `avatar_file_id` | `StringUUID` | — | — | Logical upload_files.id reference owned by the same workspace. |
| `created_at` | `created_at` | `sa.DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `sa.func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `sa.func.current_timestamp()`；更新时刷新 `sa.func.current_timestamp()` | — | — |

索引明细：

- `hiecp_tenant_normalized_email_uq`：唯一约束；列：`tenant_id`、`normalized_email`。
- `hiecp_tenant_normalized_name_idx`：列：`tenant_id`、`normalized_name`。

## human_input_email_providers

来源：`api/models/human_input_v2.py:446-492`（模型类 `HumanInputEmailProvider`），10 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`human_input_email_providers_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `provider` | `provider` | `EnumText(_EmailProviderType)` | 非空 | — | Configured email provider discriminator. |
| `sender_email` | `sender_email` | `sa.String(320)` | 非空 | — | Configured sender email address. |
| `encrypted_credentials` | `encrypted_credentials` | `FrozenPydanticModelColumn(_ChannelEncryptedCredentials)` | 非空 | — | Encrypted complete Channel credentials stored as JSON. |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空；唯一（`human_input_email_providers_tenant_uq`） | — | Logical foreign key to tenants.id. |
| `config_version` | `config_version` | `sa.Integer` | 非空；默认 `1`（Python 端） | — | Monotonic Email configuration revision used for compare-and-swap. |
| `sender_name` | `sender_name` | `sa.String(255)` | 非空；默认 `""`（Python 端） | — | Optional sender display name. |
| `configured_by_account_id` | `configured_by_account_id` | `StringUUID` | — | — | Logical foreign key to accounts.id for the latest configuration write. |

## human_input_im_channels

来源：`api/models/human_input_v2.py:495-578`（模型类 `HumanInputIMChannel`），13 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`human_input_im_channels_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `owner_key` | `owner_key` | `sa.String(50)` | 非空；唯一（`human_input_im_channels_owner_key_uq`） | — | Canonical owner slot: workspace:&lt;tenant_id> or deployment. |
| `provider` | `provider` | `EnumText(_IMProvider)` | 非空 | — | Configured IM provider discriminator. |
| `provider_tenant_id` | `provider_tenant_id` | `sa.String(255)` | 非空 | — | Confirmed provider-side organization, tenant, or workspace identifier. |
| `encrypted_credentials` | `encrypted_credentials` | `FrozenPydanticModelColumn(_ChannelEncryptedCredentials)` | 非空 | — | Versioned opaque encrypted IM Channel credential envelope. |
| `app_identifier` | `app_identifier` | `sa.String(255)` | 非空 | — | Safe provider application identifier used by credential-free projections. |
| `webhook_id` | `webhook_id` | `sa.String(32)` | 非空；唯一（`human_input_im_channels_webhook_id_uq`） | — | Server-generated globally unique route ID used to derive webhook URLs. |
| `status` | `status` | `EnumText(IMChannelStatus)` | 非空；默认 `IMChannelStatus.CONNECTED`（Python 端） | — | Stored credential-safe Channel status snapshot. |
| `config_version` | `config_version` | `sa.Integer` | 非空；默认 `1`（Python 端）；检查 `config_version > 0`（`human_input_im_channels_config_version_positive_ck`） | — | Monotonic numeric version paired with the Channel ID for CAS. |
| `configured_by_account_id` | `configured_by_account_id` | `StringUUID` | — | — | Latest configuring Dify Account; null for deployment-owned writes. |
| `status_reason` | `status_reason` | `LongText` | — | — | Operator-safe status explanation without provider payload or credentials. |

## human_input_im_bindings

来源：`api/models/human_input_v2.py:668-706`（模型类 `HumanInputIMBinding`），7 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`human_input_im_bindings_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `channel_id` | `channel_id` | `StringUUID` | 非空 | `human_input_im_bindings_channel_contact_uq`（唯一，复合） `human_input_im_bindings_channel_identity_uq`（唯一，复合） | Logical human_input_im_channels.id reference. |
| `contact_id` | `contact_id` | `StringUUID` | 非空 | `human_input_im_bindings_channel_contact_uq`（唯一，复合） | Logical human_input_contact_identities.id reference. |
| `im_identity_id` | `im_identity_id` | `StringUUID` | 非空 | `human_input_im_bindings_channel_identity_uq`（唯一，复合） | Logical human_input_im_identities.id reference. |
| `bound_by_account_id` | `bound_by_account_id` | `StringUUID` | — | — | Latest Dify Account that manually selected this Binding, when available. |

索引明细：

- `human_input_im_bindings_channel_contact_uq`：唯一约束；列：`channel_id`、`contact_id`。
- `human_input_im_bindings_channel_identity_uq`：唯一约束；列：`channel_id`、`im_identity_id`。

## human_input_im_identities

来源：`api/models/human_input_v2.py:581-665`（模型类 `HumanInputIMIdentity`），13 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`human_input_im_identities_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | `hiimi_channel_id_idx`（复合） | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `channel_id` | `channel_id` | `StringUUID` | 非空 | `human_input_im_identities_channel_provider_user_uq`（唯一，复合） `hiimi_channel_id_idx`（复合） `hiimi_channel_email_idx`（复合） `hiimi_channel_name_idx`（复合） | Logical human_input_im_channels.id reference. |
| `provider_user_id` | `provider_user_id` | `sa.String(255)` | 非空；检查 `length(trim(provider_user_id)) > 0`（`human_input_im_identities_provider_user_nonblank`） | `human_input_im_identities_channel_provider_user_uq`（唯一，复合） | Provider-native user identifier within the owning Channel. |
| `raw_payload` | `raw_payload` | `FrozenPydanticModelColumn(IMIdentityRawPayload)` | 非空 | — | Latest opaque Provider payload retained for diagnostics. |
| `last_seen_sync_run_id` | `last_seen_sync_run_id` | `StringUUID` | 非空 | — | Logical human_input_im_sync_runs.id reference for the latest observation. |
| `last_seen_at` | `last_seen_at` | `sa.DateTime` | 非空 | — | Timestamp of the latest successful Provider observation. |
| `display_name` | `display_name` | `sa.String(255)` | — | — | Latest canonical non-blank Provider display name. |
| `normalized_name` | `normalized_name` | `sa.String(255)` | — | `hiimi_channel_name_idx`（复合） | Canonical display name used by persistence queries. |
| `email` | `email` | `sa.String(320)` | — | — | Latest canonical non-blank Provider email. |
| `normalized_email` | `normalized_email` | `sa.String(320)` | — | `hiimi_channel_email_idx`（复合） | Canonical email used by matching and persistence queries. |
| `avatar_file_id` | `avatar_file_id` | `StringUUID` | — | — | Logical upload_files.id reference for the current IM avatar. |

索引明细：

- `human_input_im_identities_channel_provider_user_uq`：唯一约束；列：`channel_id`、`provider_user_id`。
- `hiimi_channel_id_idx`：列：`channel_id`、`id`。
- `hiimi_channel_email_idx`：列：`channel_id`、`normalized_email`。
- `hiimi_channel_name_idx`：列：`channel_id`、`normalized_name`。

## human_input_im_sync_runs

来源：`api/models/human_input_v2.py:758-875`（模型类 `HumanInputIMSyncRun`），18 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。 多列检查约束：`"(started_by_account_id IS NOT NULL AND started_by_sys_user_id IS NULL) OR " "(started_by_account_id IS NULL AND started_by_sys_user_id IS NOT NULL)"`（`initiator_exclusive`）；`"added_count >= 0 AND not_matched_count >= 0 AND failed_count >= 0 AND removed_count >= 0 " "AND skipped_count >= 0"`（`result_counts_nonnegative`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`human_input_im_sync_runs_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | `hiimsr_channel_created_idx`（复合） | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | `hiimsr_channel_created_idx`（复合） `hiimsr_channel_status_created_idx`（复合） | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `channel_id` | `channel_id` | `StringUUID` | 非空 | `hiimsr_channel_created_idx`（复合） `hiimsr_channel_status_created_idx`（复合） | Logical foreign key to human_input_im_channels.id. |
| `channel_config_version` | `channel_config_version` | `sa.Integer` | 非空；检查 `channel_config_version > 0`（`captured_version_positive`） | — | Channel configuration revision captured when this synchronization was created. |
| `provider` | `provider` | `EnumText(_IMProvider)` | 非空 | — | Provider snapshot used by this synchronization. |
| `status` | `status` | `EnumText(_IMSyncRunStatus)` | 非空 | `hiimsr_channel_status_created_idx`（复合） | Current synchronization lifecycle state. |
| `added_count` | `added_count` | `sa.Integer` | 非空；默认 `0`（Python 端） | — | Number of entries newly matched and bound. |
| `not_matched_count` | `not_matched_count` | `sa.Integer` | 非空；默认 `0`（Python 端） | — | Number of entries requiring later manual handling. |
| `failed_count` | `failed_count` | `sa.Integer` | 非空；默认 `0`（Python 端） | — | Number of entries that failed reconciliation. |
| `removed_count` | `removed_count` | `sa.Integer` | 非空；默认 `0`（Python 端） | — | Number of removed binding facts, including one unbound-identity fact when applicable. |
| `skipped_count` | `skipped_count` | `sa.Integer` | 非空；默认 `0`（Python 端） | — | Number of entries intentionally skipped. |
| `started_by_account_id` | `started_by_account_id` | `StringUUID` | — | — | Logical accounts.id reference for CE/SaaS initiators; null only for EE sys_user initiators. |
| `started_by_sys_user_id` | `started_by_sys_user_id` | `StringUUID` | — | — | Logical reference to upstream EE sys_users.id; mutually exclusive with started_by_account_id. |
| `started_at` | `started_at` | `sa.DateTime` | — | — | Timestamp when a worker started processing the run. |
| `finished_at` | `finished_at` | `sa.DateTime` | — | — | Terminal completion timestamp. |
| `error_code` | `error_code` | `sa.String(100)` | — | — | Machine-readable terminal failure code. |
| `error_message` | `error_message` | `LongText` | — | — | Operator-safe terminal failure summary. |

索引明细：

- `hiimsr_channel_created_idx`：列：`channel_id`、`created_at`、`id`。
- `hiimsr_channel_status_created_idx`：列：`channel_id`、`status`、`created_at`。

## human_input_im_sync_results

来源：`api/models/human_input_v2.py:887-1028`（模型类 `HumanInputIMSyncResult`），20 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`human_input_im_sync_results_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | `hiimsres_run_type_created_idx`（复合） | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | `hiimsres_run_type_created_idx`（复合） `hiimsres_channel_contact_created_idx`（复合） `hiimsres_channel_identity_created_idx`（复合） | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `channel_id` | `channel_id` | `StringUUID` | 非空 | `hiimsres_channel_contact_created_idx`（复合） `hiimsres_channel_identity_created_idx`（复合） | — |
| `sync_run_id` | `sync_run_id` | `StringUUID` | 非空 | `human_input_im_sync_results_run_operation_uq`（唯一，复合） `hiimsres_run_type_created_idx`（复合） | Logical foreign key to human_input_im_sync_runs.id. |
| `result_type` | `result_type` | `EnumText(_IMSyncResultType)` | 非空 | `hiimsres_run_type_created_idx`（复合） | Stable result bucket used by pagination. |
| `operation_key` | `operation_key` | `sa.String(255)` | — | `human_input_im_sync_results_run_operation_uq`（唯一，复合） | Deterministic run-local idempotency key; null only for historical results. |
| `provider_user_id` | `provider_user_id` | `sa.String(255)` | — | — | External provider user identifier observed for this result; not a logical foreign key. |
| `display_name` | `display_name` | `sa.String(255)` | — | — | Provider display name observed for this result. |
| `email` | `email` | `sa.String(320)` | — | — | Provider email observed for this result. |
| `normalized_email` | `normalized_email` | `sa.String(320)` | — | — | Lower-cased provider email used during matching. |
| `contact_id` | `contact_id` | `StringUUID` | — | `hiimsres_channel_contact_created_idx`（复合） | Logical foreign key to human_input_contact_identities.id, when a contact was matched. |
| `im_identity_id` | `im_identity_id` | `StringUUID` | — | `hiimsres_channel_identity_created_idx`（复合） | — |
| `im_binding_id` | `im_binding_id` | `StringUUID` | — | — | — |
| `removal_reason` | `removal_reason` | `EnumText(_IMSyncRemovalReason)` | — | — | Stable removal reason for removed results only. |
| `reason_code` | `reason_code` | `sa.String(100)` | — | — | Machine-readable failure, skip, or mismatch reason. |
| `reason_message` | `reason_message` | `LongText` | — | — | Operator-safe detail for diagnostics. |
| `directory_entry_payload` | `directory_entry_payload` | `FrozenPydanticModelColumn(IMSyncDirectoryEntryPayload)` | — | — | Immutable provider entry payload Pydantic model observed during this run. |
| `contact_snapshot` | `contact_snapshot` | `FrozenPydanticModelColumn(IMSyncContactSnapshot)` | — | — | Immutable contact snapshot Pydantic model used for historical display. |
| `identity_snapshot` | `identity_snapshot` | `FrozenPydanticModelColumn(IMSyncIdentitySnapshot)` | — | — | Immutable last-known IM identity Pydantic model for removed results. |

索引明细：

- `human_input_im_sync_results_run_operation_uq`：唯一约束；列：`sync_run_id`、`operation_key`。
- `hiimsres_run_type_created_idx`：列：`sync_run_id`、`result_type`、`created_at`、`id`。
- `hiimsres_channel_contact_created_idx`：列：`channel_id`、`contact_id`、`created_at`。
- `hiimsres_channel_identity_created_idx`：列：`channel_id`、`im_identity_id`、`created_at`。

## human_input_im_reconciliation_changes

来源：`api/models/human_input_v2.py:1054-1135`（模型类 `HumanInputIMReconciliationChange`），15 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。 多列检查约束：`before_snapshot IS NOT NULL OR after_snapshot IS NOT NULL`（`snapshot_present`）；`"(operation = 'create' AND before_snapshot IS NULL AND after_snapshot IS NOT NULL) OR " "(operation = 'delete' AND before_snapshot IS NOT NULL AND after_snapshot IS NULL) OR " "(operation NOT IN ('create', 'delete') AND before_snapshot IS NOT NULL AND after_snapshot IS NOT NULL)"`（`snapshot_operation_shape`）；`"(subject_kind = 'identity' AND im_binding_id IS NULL) OR " "(subject_kind = 'binding' AND im_binding_id IS NOT NULL)"`（`subject_identifier_shape`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`human_input_im_reconciliation_changes_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | `hiimrc_run_subject_committed_idx`（复合） `hiimrc_channel_committed_idx`（复合） | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `channel_id` | `channel_id` | `StringUUID` | 非空 | `hiimrc_channel_committed_idx`（复合） | Logical foreign key to human_input_im_channels.id. |
| `sync_run_id` | `sync_run_id` | `StringUUID` | 非空 | `human_input_im_reconciliation_changes_run_operation_uq`（唯一，复合） `hiimrc_run_subject_committed_idx`（复合） | Logical foreign key to human_input_im_sync_runs.id. |
| `operation_key` | `operation_key` | `sa.String(255)` | 非空 | `human_input_im_reconciliation_changes_run_operation_uq`（唯一，复合） | Deterministic run-local idempotency key. |
| `subject_kind` | `subject_kind` | `EnumText(_IMReconciliationSubjectKind)` | 非空 | `hiimrc_run_subject_committed_idx`（复合） | — |
| `operation` | `operation` | `EnumText(_IMReconciliationOperation)` | 非空 | — | — |
| `reason_code` | `reason_code` | `sa.String(100)` | 非空 | — | — |
| `im_identity_id` | `im_identity_id` | `StringUUID` | 非空 | — | — |
| `committed_at` | `committed_at` | `sa.DateTime` | 非空 | `hiimrc_run_subject_committed_idx`（复合） `hiimrc_channel_committed_idx`（复合） | — |
| `im_binding_id` | `im_binding_id` | `StringUUID` | — | — | — |
| `contact_id` | `contact_id` | `StringUUID` | — | — | — |
| `before_snapshot` | `before_snapshot` | `FrozenPydanticModelColumn( _IM_RECONCILIATION_SNAPSHOT_ADAPTER, model_types=( IMIdentityReconciliationSnapshot, IMBindingReconciliationSnapshot, ), )` | — | — | — |
| `after_snapshot` | `after_snapshot` | `FrozenPydanticModelColumn( _IM_RECONCILIATION_SNAPSHOT_ADAPTER, model_types=( IMIdentityReconciliationSnapshot, IMBindingReconciliationSnapshot, ), )` | — | — | — |

索引明细：

- `human_input_im_reconciliation_changes_run_operation_uq`：唯一约束；列：`sync_run_id`、`operation_key`。
- `hiimrc_run_subject_committed_idx`：列：`sync_run_id`、`subject_kind`、`committed_at`、`id`。
- `hiimrc_channel_committed_idx`：列：`channel_id`、`committed_at`、`id`。

## human_input_im_workspace_binding_overrides

来源：`api/models/human_input_v2.py:709-755`（模型类 `HumanInputIMBindingWorkspaceOverride`），8 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`human_input_im_workspace_binding_overrides_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `channel_id` | `channel_id` | `StringUUID` | 非空 | `hiimwbo_channel_tenant_contact_uq`（唯一，复合） `hiimwbo_channel_tenant_identity_uq`（唯一，复合） `hiimwbo_channel_identity_idx`（复合） | Logical human_input_im_channels.id reference. |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `hiimwbo_channel_tenant_contact_uq`（唯一，复合） `hiimwbo_channel_tenant_identity_uq`（唯一，复合） | Target tenants.id whose effective Binding is overridden. |
| `contact_id` | `contact_id` | `StringUUID` | 非空 | `hiimwbo_channel_tenant_contact_uq`（唯一，复合） | Logical human_input_contact_identities.id reference. |
| `im_identity_id` | `im_identity_id` | `StringUUID` | 非空 | `hiimwbo_channel_tenant_identity_uq`（唯一，复合） `hiimwbo_channel_identity_idx`（复合） | Logical human_input_im_identities.id reference. |
| `bound_by_account_id` | `bound_by_account_id` | `StringUUID` | — | — | Dify Account that selected this workspace override. |

索引明细：

- `hiimwbo_channel_tenant_contact_uq`：唯一约束；列：`channel_id`、`tenant_id`、`contact_id`。
- `hiimwbo_channel_tenant_identity_uq`：唯一约束；列：`channel_id`、`tenant_id`、`im_identity_id`。
- `hiimwbo_channel_identity_idx`：列：`channel_id`、`im_identity_id`。

## human_input_platform_contact_workspace_entries

来源：`api/models/human_input_v2.py:303-341`（模型类 `HumanInputPlatformContactWorkspaceEntry`），6 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`human_input_platform_contact_workspace_entries_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | `hipcwe_tenant_created_at_id_idx`（复合） | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | `hipcwe_tenant_created_at_id_idx`（复合） | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `hipcwe_tenant_contact_uq`（唯一，复合） `hipcwe_tenant_created_at_id_idx`（复合） | Logical foreign key to tenants.id. |
| `contact_id` | `contact_id` | `StringUUID` | 非空 | `hipcwe_tenant_contact_uq`（唯一，复合） `hipcwe_contact_id_idx` | Logical foreign key to human_input_contact_identities.id. |
| `added_by_account_id` | `added_by_account_id` | `StringUUID` | 非空 | — | Logical foreign key to accounts.id for the administrator who added this directory entry. |

索引明细：

- `hipcwe_tenant_contact_uq`：唯一约束；列：`tenant_id`、`contact_id`。
- `hipcwe_tenant_created_at_id_idx`：列：`tenant_id`、`created_at`、`id`。

## hitlv2_forms

来源：`api/models/human_input_v2.py:1138-1198`（模型类 `HumanInputForm`），18 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`hitlv2_forms_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | `hitlv2_forms_run_id_idx`（复合） `hitlv2_forms_expiration_scan_idx`（复合） `hitlv2_forms_node_deadline_idx`（复合） `hitlv2_forms_global_deadline_idx`（复合） | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `hitlv2_forms_expiration_scan_idx`（复合） | — |
| `app_id` | `app_id` | `StringUUID` | 非空 | `hitlv2_forms_expiration_scan_idx`（复合） | — |
| `workflow_run_id` | `workflow_run_id` | `StringUUID` | — | `hitlv2_forms_execution_uq`（唯一，复合） `hitlv2_forms_run_id_idx`（复合） | — |
| `node_execution_id` | `node_execution_id` | `StringUUID` | — | `hitlv2_forms_execution_uq`（唯一，复合） | — |
| `form_kind` | `form_kind` | `EnumText(HumanInputFormKind)` | 非空；默认 `HumanInputFormKind.RUNTIME`（Python 端） | `hitlv2_forms_expiration_scan_idx`（复合） `hitlv2_forms_node_deadline_idx`（复合） `hitlv2_forms_global_deadline_idx`（复合） | — |
| `status` | `status` | `EnumText(HumanInputFormStatus)` | 非空；默认 `HumanInputFormStatus.WAITING`（Python 端）；数据库端默认 `HumanInputFormStatus.WAITING.value` | `hitlv2_forms_expiration_scan_idx`（复合） `hitlv2_forms_node_deadline_idx`（复合） `hitlv2_forms_global_deadline_idx`（复合） | Persisted form outcome; terminal states are not recomputed from deadlines. |
| `expiration_time` | `expiration_time` | `sa.DateTime` | 非空 | `hitlv2_forms_node_deadline_idx`（复合） | — |
| `global_timeout_deadline` | `global_timeout_deadline` | `sa.DateTime` | 非空 | `hitlv2_forms_global_deadline_idx`（复合） | — |
| `resolved_form` | `resolved_form` | `FrozenPydanticModelColumn(ResolvedForm)` | 非空 | — | — |
| `submitted_at` | `submitted_at` | `sa.DateTime` | — | — | — |
| `submitted_by_recipient_id` | `submitted_by_recipient_id` | `StringUUID` | — | — | — |
| `submitted_by_delivery_id` | `submitted_by_delivery_id` | `StringUUID` | — | — | — |
| `selected_action_id` | `selected_action_id` | `sa.String(200)` | — | — | — |
| `raw_submission_inputs` | `raw_submission_inputs` | `sa.Text` | — | — | — |
| `normalized_submission_data` | `normalized_submission_data` | `sa.Text` | — | — | — |

索引明细：

- `hitlv2_forms_execution_uq`：唯一约束；列：`workflow_run_id`、`node_execution_id`。
- `hitlv2_forms_run_id_idx`：列：`workflow_run_id`、`id`。
- `hitlv2_forms_expiration_scan_idx`：列：`tenant_id`、`app_id`、`form_kind`、`status`、`id`。
- `hitlv2_forms_node_deadline_idx`：列：`form_kind`、`status`、`expiration_time`、`id`。
- `hitlv2_forms_global_deadline_idx`：列：`form_kind`、`status`、`global_timeout_deadline`、`id`。

## hitlv2_recipients

来源：`api/models/human_input_v2.py:1220-1251`（模型类 `HumanInputRecipient`），9 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`hitlv2_recipients_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | — | — |
| `form_id` | `form_id` | `StringUUID` | 非空 | `hitlv2_recipients_subject_uq`（唯一，复合） | — |
| `subject_type` | `subject_type` | `EnumText(RecipientSubjectType)` | 非空 | `hitlv2_recipients_subject_uq`（唯一，复合） | — |
| `subject_value` | `subject_value` | `sa.String(255)` | 非空 | `hitlv2_recipients_subject_uq`（唯一，复合） | — |
| `sources` | `sources` | `FrozenPydanticModelColumn(RecipientSources)` | 非空 | — | — |
| `snapshot` | `snapshot` | `FrozenPydanticModelColumn(RecipientSnapshot)` | 非空 | — | — |

索引明细：

- `hitlv2_recipients_subject_uq`：唯一约束；列：`form_id`、`subject_type`、`subject_value`。

## hitlv2_deliveries

来源：`api/models/human_input_v2.py:1263-1288`（模型类 `HumanInputDelivery`），10 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`hitlv2_deliveries_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | `hitlv2_deliveries_form_id_idx`（复合） | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | — | — |
| `form_id` | `form_id` | `StringUUID` | 非空 | `hitlv2_deliveries_form_id_idx`（复合） `hitlv2_deliveries_form_target_idx`（复合） | — |
| `token_hash` | `token_hash` | `sa.String(64)` | 非空 | `hitlv2_deliveries_token_idx` | — |
| `recipient_id` | `recipient_id` | `StringUUID` | 非空 | — | — |
| `auth_type` | `auth_type` | `EnumText(SubmissionAuthType)` | 非空 | — | — |
| `target_type` | `target_type` | `EnumText(DeliveryTargetType)` | 非空 | `hitlv2_deliveries_form_target_idx`（复合） | — |
| `target_snapshot` | `target_snapshot` | `FrozenPydanticModelColumn( _TARGET_SNAPSHOT_ADAPTER, model_types=(IMUserTargetSnapshot, EmailTargetSnapshot, InitiatorSnapshot), )` | 非空 | — | — |

索引明细：

- `hitlv2_deliveries_form_id_idx`：列：`form_id`、`id`。
- `hitlv2_deliveries_form_target_idx`：列：`form_id`、`target_type`。

## hitlv2_delivery_attempts

来源：`api/models/human_input_v2.py:1295-1304`（模型类 `HumanInputDeliveryAttempt`），9 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`hitlv2_delivery_attempts_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | — | — |
| `form_id` | `form_id` | `StringUUID` | 非空 | — | — |
| `delivery_id` | `delivery_id` | `StringUUID` | 非空 | — | — |
| `status` | `status` | `EnumText(DeliveryStatus)` | 非空 | — | — |
| `error_message` | `error_message` | `sa.String(200)` | — | — | — |
| `response` | `response` | `FrozenPydanticModelColumn(DeliveryResponse)` | 非空 | — | — |

## hitlv2_audit_events

来源：`api/models/human_input_v2.py:1372-1390`（模型类 `HumanInputAuditEvent`），6 列。`id`、`created_at`、`updated_at` 三列继承自 DefaultFieldsDCMixin（`api/models/base.py:60-90`）。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`hitlv2_audit_events_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；默认 `naive_utc_now`（Python 端）；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | — | — |
| `form_id` | `form_id` | `StringUUID` | 非空 | — | — |
| `payload` | `payload` | `FrozenPydanticModelColumn( AUDIT_EVENT_ADAPTER, model_types=( FormViewEvent, OtpSendEvent, OtpVerificationEvent, IMCallbackVerificationEvent, ServiceAPIFormSubmissionEvent, ), )` | 非空 | — | — |

## 来源

- [1] [oss] langgenius/dify（修改版 Apache 2.0：附加多租户运营与 LOGO 条款，其余遵循 Apache 2.0）commit `c352bd2` 的 `api/models/`：各表的「来源」行给出模型类定义所在的文件与行号。列继承：`id`、`created_at`、`updated_at` 三列可继承自 DefaultFieldsMixin（`api/models/base.py:27-53`）、DefaultFieldsDCMixin（`api/models/base.py:60-90`）、AgentDefaultFieldsDCMixin（`api/models/agent.py:155-180`），继承它们的表在表注里写明。 可空性、默认值语义按 SQLAlchemy 2.0.49（`api/uv.lock` 锁定）的 `orm/properties.py` 移植，类型方言映射在 `api/models/types.py`，约束命名约定在 `api/models/engine.py`。
