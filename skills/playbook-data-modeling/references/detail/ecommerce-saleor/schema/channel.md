# Saleor 表结构：渠道

> 表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/ecommerce-saleor.mjs` 从源码提取，不做概括。 [1]

> 基线：saleor/saleor @ `f2f4d44`（BSD-3-Clause，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 1 张表。读法与取舍见 [channel-discount](../channel-discount.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`（`db_column=` 可覆盖），其余列与字段同名。小节标题与全景「表」列都是数据库表名 `app_模型类名小写`（本项目没有 `Meta.db_table` 覆盖；多表继承的 `CustomPeriodicTask` 是自己的表 `schedulers_customperiodictask`，父表字段不复制）；模型类名见「来源」行与全景「用途」列。
- **Django 字段**：模型类里的字段名。继承自抽象基类的列按 bases 声明顺序排在自有列之前（`ModelWithMetadata` 的两列 metadata、`SortableModel` 的 sort_order、`Job`、`PublishableModel`、`ModelWithExternalReference`、`SeoModel`、`Translation`、`BaseDiscount`、django.contrib.auth 的 `AbstractBaseUser`/`PermissionsMixin`）；django-mptt 在类构造完成后追加 `lft`/`rght`/`tree_id`/`level` 四列，排在最后；多表继承只贡献父链列（如 `CustomPeriodicTask.periodictask_ptr_id`）。
- **字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、max_digits、decimal_places、choices、ArrayField 的 base_field/size、MeasurementField 的度量类与 unit_choices）。主数据库 PostgreSQL 下列类型的映射（Django 5.2，`django/db/backends/postgresql/base.py`）：AutoField→integer、BigAutoField→bigint（均以 identity 列自增）、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、BigIntegerField/PositiveBigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、SlugField→varchar(max_length)、EmailField→varchar(254)、URLField→varchar(max_length)、TextField→text、UUIDField→uuid、JSONField/SanitizedJSONField→jsonb、DateTimeField→timestamp with time zone、DateField→date、DurationField→interval、DecimalField→numeric(max_digits, decimal_places)、FloatField 与 MeasurementField（django-measurement 3.2.4，FloatField 子类，按度量标准单位存值）→double precision、ArrayField（django.contrib.postgres）→按 base_field 的数组类型、SearchVectorField→tsvector、CountryField（django-countries）→varchar(max_length)，单国默认 max_length=2，`multiple=True` 的多国字段是逗号分隔的 varchar（如 ShippingZone.countries 的 max_length=749）、ImageField/FileField→varchar(100)、GenericIPAddressField→inet、PossiblePhoneNumberField（django-phonenumber-field 的 PhoneNumberField 子类）→varchar(128)；外键列的类型随目标表的主键。
- **约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now`/`auto_now_add` 的列由 Django 在保存时写入。字段上的 `help_text` 进「说明」列。
- **索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`，抽象基类里的 `%(class)s` 占位按模型类名小写展开（如 `product_p_meta_idx`）；外键默认带单列索引，字段级 `db_index=True` 亦然，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`（摘要 names_digest 是对表名、列名依次拼接做 MD5 取前缀，已用本项目迁移 RunSQL 里记录的 6 个旧索引名核对）；没写 name 的 `Meta.indexes` 的名字以迁移文件里冻结的生成名为准，找不到才退回 5.2 的公式；`unique_together` 是无名的唯一约束。复合、带条件、表达式索引与 opclasses 在「索引明细」展开。

## channel_channel

来源：`saleor/channel/models.py:12-88`（模型 `Channel`），27 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `private_metadata` | `private_metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `channel_p_meta_idx`（GIN） | — |
| `metadata` | `metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `channel_meta_idx`（GIN） | — |
| `name` | `name` | `models.CharField(max_length=250)` | 非空 | — | — |
| `is_active` | `is_active` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `slug` | `slug` | `models.SlugField(max_length=255)` | 非空；唯一 | — | — |
| `currency_code` | `currency_code` | `models.CharField(max_length=settings.DEFAULT_CURRENCY_CODE_LENGTH)` | 非空 | — | — |
| `default_country` | `default_country` | `models.CountryField` | 非空 | — | — |
| `allocation_strategy` | `allocation_strategy` | `models.CharField(max_length=255, choices=AllocationStrategy.CHOICES)` | 非空；默认 `AllocationStrategy.PRIORITIZE_SORTING_ORDER` | — | — |
| `order_mark_as_paid_strategy` | `order_mark_as_paid_strategy` | `models.CharField(max_length=255, choices=MarkAsPaidStrategy.CHOICES)` | 非空；默认 `MarkAsPaidStrategy.PAYMENT_FLOW` | — | — |
| `default_transaction_flow_strategy` | `default_transaction_flow_strategy` | `models.CharField(max_length=255, choices=TransactionFlowStrategy.CHOICES)` | 非空；默认 `TransactionFlowStrategy.CHARGE` | — | — |
| `automatically_confirm_all_new_orders` | `automatically_confirm_all_new_orders` | `models.BooleanField` | 默认 `True` | — | — |
| `allow_unpaid_orders` | `allow_unpaid_orders` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `automatically_fulfill_non_shippable_gift_card` | `automatically_fulfill_non_shippable_gift_card` | `models.BooleanField` | 默认 `True` | — | — |
| `expire_orders_after` | `expire_orders_after` | `models.IntegerField` | — | — | — |
| `delete_expired_orders_after` | `delete_expired_orders_after` | `models.DurationField` | 非空；默认 `datetime.timedelta(days=60)` | — | — |
| `include_draft_order_in_voucher_usage` | `include_draft_order_in_voucher_usage` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `use_legacy_error_flow_for_checkout` | `use_legacy_error_flow_for_checkout` | `models.BooleanField` | 非空；默认 `True` | — | — |
| `automatically_complete_fully_paid_checkouts` | `automatically_complete_fully_paid_checkouts` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `automatic_completion_delay` | `automatic_completion_delay` | `models.IntegerField` | — | — | — |
| `automatic_completion_cut_off_date` | `automatic_completion_cut_off_date` | `models.DateTimeField` | — | — | — |
| `draft_order_line_price_freeze_period` | `draft_order_line_price_freeze_period` | `models.PositiveIntegerField` | 默认 `24` | — | — |
| `use_legacy_line_discount_propagation_for_order` | `use_legacy_line_discount_propagation_for_order` | `models.BooleanField` | 非空；默认 `True` | — | — |
| `release_funds_for_expired_checkouts` | `release_funds_for_expired_checkouts` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `checkout_ttl_before_releasing_funds` | `checkout_ttl_before_releasing_funds` | `models.DurationField` | 非空；默认 `datetime.timedelta(hours=6)` | — | — |
| `checkout_release_funds_cut_off_date` | `checkout_release_funds_cut_off_date` | `models.DateTimeField` | — | — | — |
| `allow_legacy_gift_card_use` | `allow_legacy_gift_card_use` | `models.BooleanField` | 非空；默认 `True`；默认 `True`（数据库层默认） | — | — |

索引明细：

- 索引 `channel_p_meta_idx`（GIN）：`private_metadata`。
- 索引 `channel_meta_idx`（GIN）：`metadata`。

## 来源

- [1] [oss] saleor/saleor（BSD-3-Clause）commit `f2f4d44` 的 `saleor/<app>/models.py` 与 `saleor/attribute/models/`（schema 按 Django app 分包）：各表的「来源」行给出模型类所在的文件与行号。表名、列名、索引与约束名的派生规则移植自 Saleor 固定的 Django 5.2（`django/db/models/options.py`、`django/db/models/fields/related.py`、`django/db/models/indexes.py`、`django/db/backends/base/schema.py`、`django/db/backends/utils.py` 的 names_digest），django-mptt 与 django_celery_beat 的派生列按其源码和本项目迁移记录（`saleor/<app>/migrations/`）核对。
