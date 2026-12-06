# Saleor 表结构：应用与 Webhook

> 表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/ecommerce-saleor.mjs` 从源码提取，不做概括。 [1]

> 基线：saleor/saleor @ `f2f4d44`（BSD-3-Clause，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 8 张表。读法与取舍见 [account-integration](../account-integration.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`（`db_column=` 可覆盖），其余列与字段同名。小节标题与全景「表」列都是数据库表名 `app_模型类名小写`（本项目没有 `Meta.db_table` 覆盖；多表继承的 `CustomPeriodicTask` 是自己的表 `schedulers_customperiodictask`，父表字段不复制）；模型类名见「来源」行与全景「用途」列。
- **Django 字段**：模型类里的字段名。继承自抽象基类的列按 bases 声明顺序排在自有列之前（`ModelWithMetadata` 的两列 metadata、`SortableModel` 的 sort_order、`Job`、`PublishableModel`、`ModelWithExternalReference`、`SeoModel`、`Translation`、`BaseDiscount`、django.contrib.auth 的 `AbstractBaseUser`/`PermissionsMixin`）；django-mptt 在类构造完成后追加 `lft`/`rght`/`tree_id`/`level` 四列，排在最后；多表继承只贡献父链列（如 `CustomPeriodicTask.periodictask_ptr_id`）。
- **字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、max_digits、decimal_places、choices、ArrayField 的 base_field/size、MeasurementField 的度量类与 unit_choices）。主数据库 PostgreSQL 下列类型的映射（Django 5.2，`django/db/backends/postgresql/base.py`）：AutoField→integer、BigAutoField→bigint（均以 identity 列自增）、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、BigIntegerField/PositiveBigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、SlugField→varchar(max_length)、EmailField→varchar(254)、URLField→varchar(max_length)、TextField→text、UUIDField→uuid、JSONField/SanitizedJSONField→jsonb、DateTimeField→timestamp with time zone、DateField→date、DurationField→interval、DecimalField→numeric(max_digits, decimal_places)、FloatField 与 MeasurementField（django-measurement 3.2.4，FloatField 子类，按度量标准单位存值）→double precision、ArrayField（django.contrib.postgres）→按 base_field 的数组类型、SearchVectorField→tsvector、CountryField（django-countries）→varchar(max_length)，单国默认 max_length=2，`multiple=True` 的多国字段是逗号分隔的 varchar（如 ShippingZone.countries 的 max_length=749）、ImageField/FileField→varchar(100)、GenericIPAddressField→inet、PossiblePhoneNumberField（django-phonenumber-field 的 PhoneNumberField 子类）→varchar(128)；外键列的类型随目标表的主键。
- **约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now`/`auto_now_add` 的列由 Django 在保存时写入。字段上的 `help_text` 进「说明」列。
- **索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`，抽象基类里的 `%(class)s` 占位按模型类名小写展开（如 `product_p_meta_idx`）；外键默认带单列索引，字段级 `db_index=True` 亦然，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`（摘要 names_digest 是对表名、列名依次拼接做 MD5 取前缀，已用本项目迁移 RunSQL 里记录的 6 个旧索引名核对）；没写 name 的 `Meta.indexes` 的名字以迁移文件里冻结的生成名为准，找不到才退回 5.2 的公式；`unique_together` 是无名的唯一约束。复合、带条件、表达式索引与 opclasses 在「索引明细」展开。

## app_app

来源：`saleor/app/models.py:54-137`（模型 `App`），24 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `private_metadata` | `private_metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `app_p_meta_idx`（GIN） | — |
| `metadata` | `metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `app_meta_idx`（GIN） | — |
| `uuid` | `uuid` | `models.UUIDField` | 非空；唯一；默认 `uuid4` | — | — |
| `name` | `name` | `models.CharField(max_length=60)` | 非空 | — | — |
| `created_at` | `created_at` | `models.DateTimeField` | 非空；记录创建时间（auto_now_add） | — | — |
| `is_active` | `is_active` | `models.BooleanField` | 非空；默认 `True` | — | — |
| `removed_at` | `removed_at` | `models.DateTimeField` | — | — | — |
| `type` | `type` | `models.CharField(max_length=60, choices=AppType.CHOICES)` | 非空；默认 `AppType.LOCAL` | — | — |
| `identifier` | `identifier` | `models.CharField(max_length=256)` | 非空 | — | — |
| `about_app` | `about_app` | `models.TextField` | — | — | — |
| `data_privacy` | `data_privacy` | `models.TextField` | — | — | — |
| `data_privacy_url` | `data_privacy_url` | `models.URLField` | — | — | — |
| `homepage_url` | `homepage_url` | `models.URLField` | — | — | — |
| `support_url` | `support_url` | `models.URLField` | — | — | — |
| `configuration_url` | `configuration_url` | `models.URLField` | — | — | — |
| `app_url` | `app_url` | `models.URLField` | — | — | — |
| `manifest_url` | `manifest_url` | `models.URLField(max_length=URL_MAX_LENGTH)` | — | — | — |
| `version` | `version` | `models.CharField(max_length=60)` | — | — | — |
| `audience` | `audience` | `models.CharField(max_length=256)` | — | — | — |
| `is_installed` | `is_installed` | `models.BooleanField` | 非空；默认 `True` | — | — |
| `author` | `author` | `models.CharField(max_length=60)` | — | — | — |
| `deprecation_reason` | `deprecation_reason` | `models.CharField(max_length=DEPRECATION_REASON_MAX_LENGTH)` | — | — | — |
| `brand_logo_default` | `brand_logo_default` | `models.ImageField` | — | — | — |

索引明细：

- 索引 `app_p_meta_idx`（GIN）：`private_metadata`。
- 索引 `app_meta_idx`（GIN）：`metadata`。

关联字段（不建列）：

- `permissions` → `permission_permission`，自动中间表 `app_app_permissions`（`app_id`、`permission_id`）

## app_apptoken

来源：`saleor/app/models.py:151-161`（模型 `AppToken`），5 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `app_id` | `app` | `models.ForeignKey` | 非空；外键 → `app_app.id`（CASCADE） | `app_apptoken_app_id_68561141`（Django 自动建） | — |
| `name` | `name` | `models.CharField(max_length=128)` | 非空；默认 `""` | — | — |
| `auth_token` | `auth_token` | `models.CharField(max_length=128)` | 非空；唯一 | — | — |
| `token_last_4` | `token_last_4` | `models.CharField(max_length=4)` | 非空 | — | — |

## app_appextension

来源：`saleor/app/models.py:164-196`（模型 `AppExtension`），9 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `app_id` | `app` | `models.ForeignKey` | 非空；外键 → `app_app.id`（CASCADE） | `app_appextension_app_id_4b2d27e9`（Django 自动建） | — |
| `label` | `label` | `models.CharField(max_length=256)` | 非空 | — | — |
| `url` | `url` | `models.URLField` | 非空 | — | — |
| `mount` | `mount` | `models.CharField(max_length=256)` | 非空 | — | — |
| `target` | `target` | `models.CharField(max_length=128)` | 非空；默认 `DEFAULT_APP_TARGET` | — | — |
| `http_target_method` | `http_target_method` | `models.CharField(choices=DeprecatedAppExtensionHttpMethod.CHOICES)` | — | — | — |
| `settings` | `settings` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | — | — |
| `identifier` | `identifier` | `models.CharField(max_length=256)` | — | — | — |

索引明细：

- 唯一约束 `unique_app_extension_identifier`：`app_id`、`identifier`。
- 检查约束 `app_extension_identifier_not_blank`：`~models.Q(identifier="")`。

关联字段（不建列）：

- `permissions` → `permission_permission`，自动中间表 `app_appextension_permissions`（`appextension_id`、`permission_id`）

## app_appinstallation

来源：`saleor/app/models.py:238-260`（模型 `AppInstallation`），9 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `status` | `status` | `models.CharField(max_length=50, choices=JobStatus.CHOICES)` | 非空；默认 `JobStatus.PENDING` | — | — |
| `message` | `message` | `models.CharField(max_length=255)` | — | — | — |
| `created_at` | `created_at` | `models.DateTimeField` | 非空；记录创建时间（auto_now_add） | — | — |
| `updated_at` | `updated_at` | `models.DateTimeField` | 非空；每次保存写入当前时间（auto_now） | — | — |
| `uuid` | `uuid` | `models.UUIDField` | 非空；唯一；默认 `uuid4` | — | — |
| `app_name` | `app_name` | `models.CharField(max_length=60)` | 非空 | — | — |
| `manifest_url` | `manifest_url` | `models.URLField(max_length=URL_MAX_LENGTH)` | 非空 | — | — |
| `brand_logo_default` | `brand_logo_default` | `models.ImageField` | — | — | — |

关联字段（不建列）：

- `permissions` → `permission_permission`，自动中间表 `app_appinstallation_permissions`（`appinstallation_id`、`permission_id`）

## app_appproblem

来源：`saleor/app/models.py:199-235`（模型 `AppProblem`），11 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `app_id` | `app` | `models.ForeignKey` | 非空；外键 → `app_app.id`（CASCADE） | `app_appproblem_app_id_65a68d93`（Django 自动建） | — |
| `created_at` | `created_at` | `models.DateTimeField` | 非空；记录创建时间（auto_now_add） | — | — |
| `updated_at` | `updated_at` | `models.DateTimeField` | 非空；每次保存写入当前时间（auto_now） | — | — |
| `message` | `message` | `models.CharField(max_length=2048)` | 非空 | — | — |
| `key` | `key` | `models.CharField(max_length=128)` | 非空 | — | — |
| `count` | `count` | `models.PositiveIntegerField` | 非空；默认 `1` | — | — |
| `is_critical` | `is_critical` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `dismissed` | `dismissed` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `dismissed_by_user_email` | `dismissed_by_user_email` | `models.EmailField(max_length=256)` | — | — | — |
| `dismissed_by_user_id` | `dismissed_by_user` | `models.ForeignKey` | 外键 → `account_user.id`（SET_NULL） | `app_appproblem_dismissed_by_user_id_5a656db2`（Django 自动建） | — |

## webhook_webhook

来源：`saleor/webhook/models.py:28-88`（模型 `Webhook`），11 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `name` | `name` | `models.CharField(max_length=255)` | — | — | — |
| `app_id` | `app` | `models.ForeignKey` | 非空；外键 → `app_app.id`（CASCADE） | `webhook_webhook_app_id_604d7610`（Django 自动建） | — |
| `target_url` | `target_url` | `models.WebhookURLField(max_length=255)` | 非空 | — | — |
| `is_active` | `is_active` | `models.BooleanField` | 非空；默认 `True` | — | — |
| `secret_key` | `secret_key` | `models.CharField(max_length=255)` | — | — | — |
| `subscription_query` | `subscription_query` | `models.TextField` | — | — | — |
| `custom_headers` | `custom_headers` | `models.JSONField` | 默认 `dict` | — | — |
| `filterable_channel_slugs` | `filterable_channel_slugs` | `models.ArrayField(models.CharField(max_length=255), size=MAX_FILTERABLE_CHANNEL_SLUGS_LIMIT)` | 非空；默认 `list` | `filterable_channel_slugs_idx`（GIN） | — |
| `identifier` | `identifier` | `models.CharField(max_length=256)` | — | — | — |
| `payload_generation` | `payload_generation` | `models.CharField(max_length=32, choices=WebhookPayloadGeneration.CHOICES)` | 非空；默认 `WebhookPayloadGeneration.DEFERRED`；默认 `WebhookPayloadGeneration.DEFERRED`（数据库层默认） | — | — |

索引明细：

- 唯一约束 `unique_webhook_identifier`：`app_id`、`identifier`。
- 检查约束 `webhook_identifier_not_blank`：`~models.Q(identifier="")`。
- 索引 `filterable_channel_slugs_idx`（GIN）：`filterable_channel_slugs`。

## webhook_webhookevent

来源：`saleor/webhook/models.py:91-98`（模型 `WebhookEvent`），3 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `webhook_id` | `webhook` | `models.ForeignKey` | 非空；外键 → `webhook_webhook.id`（CASCADE） | `webhook_webhookevent_webhook_id_73b5c9e1`（Django 自动建） | — |
| `event_type` | `event_type` | `models.CharField(max_length=128)` | 非空 | `webhook_webhookevent_event_type_cd6b8c13`（Django 自动建） | — |

## permission_permission

来源：`saleor/permission/models.py:42-87`（模型 `Permission`），4 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `name` | `name` | `models.CharField(max_length=255)` | 非空 | — | — |
| `content_type_id` | `content_type` | `models.ForeignKey` | 非空；外键 → `django_content_type.id`（CASCADE） | `permission_permission_content_type_id_e526e8f2`（Django 自动建） | — |
| `codename` | `codename` | `models.CharField(max_length=100)` | 非空 | — | — |

## 来源

- [1] [oss] saleor/saleor（BSD-3-Clause）commit `f2f4d44` 的 `saleor/<app>/models.py` 与 `saleor/attribute/models/`（schema 按 Django app 分包）：各表的「来源」行给出模型类所在的文件与行号。表名、列名、索引与约束名的派生规则移植自 Saleor 固定的 Django 5.2（`django/db/models/options.py`、`django/db/models/fields/related.py`、`django/db/models/indexes.py`、`django/db/backends/base/schema.py`、`django/db/backends/utils.py` 的 names_digest），django-mptt 与 django_celery_beat 的派生列按其源码和本项目迁移记录（`saleor/<app>/migrations/`）核对。
