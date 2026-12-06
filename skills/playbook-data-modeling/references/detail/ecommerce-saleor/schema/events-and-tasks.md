# Saleor 表结构：事件投递与后台任务

> 表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/ecommerce-saleor.mjs` 从源码提取，不做概括。 [1]

> 基线：saleor/saleor @ `f2f4d44`（BSD-3-Clause，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 7 张表。读法与取舍见 [account-integration](../account-integration.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`（`db_column=` 可覆盖），其余列与字段同名。小节标题与全景「表」列都是数据库表名 `app_模型类名小写`（本项目没有 `Meta.db_table` 覆盖；多表继承的 `CustomPeriodicTask` 是自己的表 `schedulers_customperiodictask`，父表字段不复制）；模型类名见「来源」行与全景「用途」列。
- **Django 字段**：模型类里的字段名。继承自抽象基类的列按 bases 声明顺序排在自有列之前（`ModelWithMetadata` 的两列 metadata、`SortableModel` 的 sort_order、`Job`、`PublishableModel`、`ModelWithExternalReference`、`SeoModel`、`Translation`、`BaseDiscount`、django.contrib.auth 的 `AbstractBaseUser`/`PermissionsMixin`）；django-mptt 在类构造完成后追加 `lft`/`rght`/`tree_id`/`level` 四列，排在最后；多表继承只贡献父链列（如 `CustomPeriodicTask.periodictask_ptr_id`）。
- **字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、max_digits、decimal_places、choices、ArrayField 的 base_field/size、MeasurementField 的度量类与 unit_choices）。主数据库 PostgreSQL 下列类型的映射（Django 5.2，`django/db/backends/postgresql/base.py`）：AutoField→integer、BigAutoField→bigint（均以 identity 列自增）、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、BigIntegerField/PositiveBigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、SlugField→varchar(max_length)、EmailField→varchar(254)、URLField→varchar(max_length)、TextField→text、UUIDField→uuid、JSONField/SanitizedJSONField→jsonb、DateTimeField→timestamp with time zone、DateField→date、DurationField→interval、DecimalField→numeric(max_digits, decimal_places)、FloatField 与 MeasurementField（django-measurement 3.2.4，FloatField 子类，按度量标准单位存值）→double precision、ArrayField（django.contrib.postgres）→按 base_field 的数组类型、SearchVectorField→tsvector、CountryField（django-countries）→varchar(max_length)，单国默认 max_length=2，`multiple=True` 的多国字段是逗号分隔的 varchar（如 ShippingZone.countries 的 max_length=749）、ImageField/FileField→varchar(100)、GenericIPAddressField→inet、PossiblePhoneNumberField（django-phonenumber-field 的 PhoneNumberField 子类）→varchar(128)；外键列的类型随目标表的主键。
- **约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now`/`auto_now_add` 的列由 Django 在保存时写入。字段上的 `help_text` 进「说明」列。
- **索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`，抽象基类里的 `%(class)s` 占位按模型类名小写展开（如 `product_p_meta_idx`）；外键默认带单列索引，字段级 `db_index=True` 亦然，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`（摘要 names_digest 是对表名、列名依次拼接做 MD5 取前缀，已用本项目迁移 RunSQL 里记录的 6 个旧索引名核对）；没写 name 的 `Meta.indexes` 的名字以迁移文件里冻结的生成名为准，找不到才退回 5.2 的公式；`unique_together` 是无名的唯一约束。复合、带条件、表达式索引与 opclasses 在「索引明细」展开。

## core_eventpayload

来源：`saleor/core/models.py:177-209`（模型 `EventPayload`），4 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `payload` | `payload` | `models.TextField` | 非空；默认 `""` | — | — |
| `payload_file` | `payload_file` | `models.FileField` | — | — | — |
| `created_at` | `created_at` | `models.DateTimeField` | 非空；记录创建时间（auto_now_add） | — | — |

## core_eventdelivery

来源：`saleor/core/models.py:212-226`（模型 `EventDelivery`），6 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `created_at` | `created_at` | `models.DateTimeField` | 非空；记录创建时间（auto_now_add） | — | — |
| `status` | `status` | `models.CharField(max_length=255, choices=EventDeliveryStatus.CHOICES)` | 非空；默认 `EventDeliveryStatus.PENDING` | — | — |
| `event_type` | `event_type` | `models.CharField(max_length=255)` | 非空 | — | — |
| `payload_id` | `payload` | `models.ForeignKey` | 外键 → `core_eventpayload.id`（CASCADE） | `core_eventdelivery_payload_id_34de9fbd`（Django 自动建） | — |
| `webhook_id` | `webhook` | `models.ForeignKey` | 非空；外键 → `webhook_webhook.id`（CASCADE） | `core_eventdelivery_webhook_id_1ff668bb`（Django 自动建） | — |

## core_eventdeliveryattempt

来源：`saleor/core/models.py:229-247`（模型 `EventDeliveryAttempt`），10 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `delivery_id` | `delivery` | `models.ForeignKey` | 外键 → `core_eventdelivery.id`（CASCADE） | `core_eventdeliveryattempt_delivery_id_278cb539`（Django 自动建） | — |
| `created_at` | `created_at` | `models.DateTimeField` | 非空；记录创建时间（auto_now_add） | — | — |
| `task_id` | `task_id` | `models.CharField(max_length=255)` | — | — | — |
| `duration` | `duration` | `models.FloatField` | — | — | — |
| `response` | `response` | `models.TextField` | — | — | — |
| `response_headers` | `response_headers` | `models.TextField` | — | — | — |
| `response_status_code` | `response_status_code` | `models.PositiveSmallIntegerField` | — | — | — |
| `request_headers` | `request_headers` | `models.TextField` | — | — | — |
| `status` | `status` | `models.CharField(max_length=255, choices=EventDeliveryStatus.CHOICES)` | 非空；默认 `EventDeliveryStatus.PENDING` | — | — |

## csv_exportevent

来源：`saleor/csv/models.py:22-36`（模型 `ExportEvent`），7 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `date` | `date` | `models.DateTimeField` | 非空；默认 `timezone.now` | — | — |
| `type` | `type` | `models.CharField(max_length=255, choices=ExportEvents.CHOICES)` | 非空 | — | — |
| `parameters` | `parameters` | `models.JSONField` | 非空；默认 `dict` | — | — |
| `export_file_id` | `export_file` | `models.ForeignKey` | 非空；外键 → `csv_exportfile.id`（CASCADE） | `csv_exportevent_export_file_id_35f6c448`（Django 自动建） | — |
| `user_id` | `user` | `models.ForeignKey` | 外键 → `account_user.id`（SET_NULL） | `csv_exportevent_user_id_6111f193`（Django 自动建） | — |
| `app_id` | `app` | `models.ForeignKey` | 外键 → `app_app.id`（SET_NULL） | `csv_exportevent_app_id_8637fcc5`（Django 自动建） | — |

## csv_exportfile

来源：`saleor/csv/models.py:12-19`（模型 `ExportFile`），8 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `status` | `status` | `models.CharField(max_length=50, choices=JobStatus.CHOICES)` | 非空；默认 `JobStatus.PENDING` | — | — |
| `message` | `message` | `models.CharField(max_length=255)` | — | — | — |
| `created_at` | `created_at` | `models.DateTimeField` | 非空；记录创建时间（auto_now_add） | — | — |
| `updated_at` | `updated_at` | `models.DateTimeField` | 非空；每次保存写入当前时间（auto_now） | — | — |
| `user_id` | `user` | `models.ForeignKey` | 外键 → `account_user.id`（CASCADE） | `csv_exportfile_user_id_2c9071e6`（Django 自动建） | — |
| `app_id` | `app` | `models.ForeignKey` | 外键 → `app_app.id`（CASCADE） | `csv_exportfile_app_id_bc900999`（Django 自动建） | — |
| `content_file` | `content_file` | `models.FileField` | — | — | — |

## schedulers_customperiodictask

来源：`saleor/schedulers/models.py:84-136`（模型 `CustomPeriodicTask`），2 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `periodictask_ptr_id` | `periodictask_ptr` | `models.OneToOneField` | 主键；外键 → `django_celery_beat_periodictask.id`（CASCADE） | — | — |
| `custom_id` | `custom` | `models.ForeignKey` | 外键 → `schedulers_customschedule.id`（CASCADE） | `schedulers_customperiodictask_custom_id_2ce85a70`（Django 自动建） | Custom Schedule to run the task on. Set only one schedule type, leave the others null. |

## schedulers_customschedule

来源：`saleor/schedulers/models.py:16-71`（模型 `CustomSchedule`），2 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `schedule_import_path` | `schedule_import_path` | `models.CharField(max_length=255)` | 非空；唯一 | — | The python import path where the Celery scheduler is defined at |

## 来源

- [1] [oss] saleor/saleor（BSD-3-Clause）commit `f2f4d44` 的 `saleor/<app>/models.py` 与 `saleor/attribute/models/`（schema 按 Django app 分包）：各表的「来源」行给出模型类所在的文件与行号。表名、列名、索引与约束名的派生规则移植自 Saleor 固定的 Django 5.2（`django/db/models/options.py`、`django/db/models/fields/related.py`、`django/db/models/indexes.py`、`django/db/backends/base/schema.py`、`django/db/backends/utils.py` 的 names_digest），django-mptt 与 django_celery_beat 的派生列按其源码和本项目迁移记录（`saleor/<app>/migrations/`）核对。
