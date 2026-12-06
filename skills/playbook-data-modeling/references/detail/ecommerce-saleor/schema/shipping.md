# Saleor 表结构：发货

> 表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/ecommerce-saleor.mjs` 从源码提取，不做概括。 [1]

> 基线：saleor/saleor @ `f2f4d44`（BSD-3-Clause，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 5 张表。读法与取舍见 [inventory-warehouse](../inventory-warehouse.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`（`db_column=` 可覆盖），其余列与字段同名。小节标题与全景「表」列都是数据库表名 `app_模型类名小写`（本项目没有 `Meta.db_table` 覆盖；多表继承的 `CustomPeriodicTask` 是自己的表 `schedulers_customperiodictask`，父表字段不复制）；模型类名见「来源」行与全景「用途」列。
- **Django 字段**：模型类里的字段名。继承自抽象基类的列按 bases 声明顺序排在自有列之前（`ModelWithMetadata` 的两列 metadata、`SortableModel` 的 sort_order、`Job`、`PublishableModel`、`ModelWithExternalReference`、`SeoModel`、`Translation`、`BaseDiscount`、django.contrib.auth 的 `AbstractBaseUser`/`PermissionsMixin`）；django-mptt 在类构造完成后追加 `lft`/`rght`/`tree_id`/`level` 四列，排在最后；多表继承只贡献父链列（如 `CustomPeriodicTask.periodictask_ptr_id`）。
- **字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、max_digits、decimal_places、choices、ArrayField 的 base_field/size、MeasurementField 的度量类与 unit_choices）。主数据库 PostgreSQL 下列类型的映射（Django 5.2，`django/db/backends/postgresql/base.py`）：AutoField→integer、BigAutoField→bigint（均以 identity 列自增）、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、BigIntegerField/PositiveBigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、SlugField→varchar(max_length)、EmailField→varchar(254)、URLField→varchar(max_length)、TextField→text、UUIDField→uuid、JSONField/SanitizedJSONField→jsonb、DateTimeField→timestamp with time zone、DateField→date、DurationField→interval、DecimalField→numeric(max_digits, decimal_places)、FloatField 与 MeasurementField（django-measurement 3.2.4，FloatField 子类，按度量标准单位存值）→double precision、ArrayField（django.contrib.postgres）→按 base_field 的数组类型、SearchVectorField→tsvector、CountryField（django-countries）→varchar(max_length)，单国默认 max_length=2，`multiple=True` 的多国字段是逗号分隔的 varchar（如 ShippingZone.countries 的 max_length=749）、ImageField/FileField→varchar(100)、GenericIPAddressField→inet、PossiblePhoneNumberField（django-phonenumber-field 的 PhoneNumberField 子类）→varchar(128)；外键列的类型随目标表的主键。
- **约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now`/`auto_now_add` 的列由 Django 在保存时写入。字段上的 `help_text` 进「说明」列。
- **索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`，抽象基类里的 `%(class)s` 占位按模型类名小写展开（如 `product_p_meta_idx`）；外键默认带单列索引，字段级 `db_index=True` 亦然，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`（摘要 names_digest 是对表名、列名依次拼接做 MD5 取前缀，已用本项目迁移 RunSQL 里记录的 6 个旧索引名核对）；没写 name 的 `Meta.indexes` 的名字以迁移文件里冻结的生成名为准，找不到才退回 5.2 的公式；`unique_together` 是无名的唯一约束。复合、带条件、表达式索引与 opclasses 在「索引明细」展开。

## shipping_shippingzone

来源：`saleor/shipping/models.py:87-108`（模型 `ShippingZone`），7 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `private_metadata` | `private_metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `shippingzone_p_meta_idx`（GIN） | — |
| `metadata` | `metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `shippingzone_meta_idx`（GIN） | — |
| `name` | `name` | `models.CharField(max_length=100)` | 非空 | — | — |
| `countries` | `countries` | `models.CountryField(multiple=True)` | 非空；默认 `[]` | `s_z_countries_idx`（GIN） | — |
| `default` | `default` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `description` | `description` | `models.TextField` | 非空 | — | — |

索引明细：

- 索引 `shippingzone_p_meta_idx`（GIN）：`private_metadata`。
- 索引 `shippingzone_meta_idx`（GIN）：`metadata`。
- 索引 `s_z_countries_idx`（GIN）；opclasses=["gin_trgm_ops"]：`countries`。

关联字段（不建列）：

- `channels` → `channel_channel`，自动中间表 `shipping_shippingzone_channels`（`shippingzone_id`、`channel_id`）

## shipping_shippingmethod

来源：`saleor/shipping/models.py:235-280`（模型 `ShippingMethod`），12 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `private_metadata` | `private_metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `shippingmethod_p_meta_idx`（GIN） | — |
| `metadata` | `metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `shippingmethod_meta_idx`（GIN） | — |
| `name` | `name` | `models.CharField(max_length=100)` | 非空 | — | — |
| `type` | `type` | `models.CharField(max_length=30, choices=ShippingMethodType.CHOICES)` | 非空 | — | — |
| `shipping_zone_id` | `shipping_zone` | `models.ForeignKey` | 非空；外键 → `shipping_shippingzone.id`（CASCADE） | `shipping_shippingmethod_shipping_zone_id_265b7413`（Django 自动建） | — |
| `minimum_order_weight` | `minimum_order_weight` | `models.MeasurementField(unit_choices=WeightUnits.CHOICES, measurement=Weight)` | 默认 `zero_weight` | — | — |
| `maximum_order_weight` | `maximum_order_weight` | `models.MeasurementField(unit_choices=WeightUnits.CHOICES, measurement=Weight)` | — | — | — |
| `maximum_delivery_days` | `maximum_delivery_days` | `models.PositiveIntegerField` | — | — | — |
| `minimum_delivery_days` | `minimum_delivery_days` | `models.PositiveIntegerField` | — | — | — |
| `description` | `description` | `models.SanitizedJSONField` | — | — | — |
| `tax_class_id` | `tax_class` | `models.ForeignKey` | 外键 → `tax_taxclass.id`（SET_NULL） | `shipping_shippingmethod_tax_class_id_59ec5c19`（Django 自动建） | — |

索引明细：

- 索引 `shippingmethod_p_meta_idx`（GIN）：`private_metadata`。
- 索引 `shippingmethod_meta_idx`（GIN）：`metadata`。

关联字段（不建列）：

- `excluded_products` → `product_product`，自动中间表 `shipping_shippingmethod_excluded_products`（`shippingmethod_id`、`product_id`）

## shipping_shippingmethodchannellisting

来源：`saleor/shipping/models.py:299-348`（模型 `ShippingMethodChannelListing`），7 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `shipping_method_id` | `shipping_method` | `models.ForeignKey` | 非空；外键 → `shipping_shippingmethod.id`（CASCADE） | `shipping_shippingmethodchannellisting_shipping_method__d1387eee`（Django 自动建） | — |
| `channel_id` | `channel` | `models.ForeignKey` | 非空；外键 → `channel_channel.id`（CASCADE） | `shipping_shippingmethodchannellisting_channel_id_10933a3c`（Django 自动建） | — |
| `minimum_order_price_amount` | `minimum_order_price_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 默认 `Decimal("0.0")` | — | — |
| `currency` | `currency` | `models.CharField(max_length=settings.DEFAULT_CURRENCY_CODE_LENGTH)` | 非空 | — | — |
| `maximum_order_price_amount` | `maximum_order_price_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | — | — | — |
| `price_amount` | `price_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal("0.0")` | — | — |

关联字段（不建列）：

- `minimum_order_price`（MoneyField，组合列 `"minimum_order_price_amount"` + `"currency"`，不建列）
- `maximum_order_price`（MoneyField，组合列 `"maximum_order_price_amount"` + `"currency"`，不建列）
- `price`（MoneyField，组合列 `"price_amount"` + `"currency"`，不建列）

## shipping_shippingmethodpostalcoderule

来源：`saleor/shipping/models.py:283-296`（模型 `ShippingMethodPostalCodeRule`），5 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `shipping_method_id` | `shipping_method` | `models.ForeignKey` | 非空；外键 → `shipping_shippingmethod.id`（CASCADE） | `shipping_shippingmethodpostalcoderule_shipping_method__aa3f0f47`（Django 自动建） | — |
| `start` | `start` | `models.CharField(max_length=32)` | 非空 | — | — |
| `end` | `end` | `models.CharField(max_length=32)` | — | — | — |
| `inclusion_type` | `inclusion_type` | `models.CharField(max_length=32, choices=PostalCodeRuleInclusionType.CHOICES)` | 非空；默认 `PostalCodeRuleInclusionType.EXCLUDE` | — | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`shipping_method_id`、`start`、`end`。

## shipping_shippingmethodtranslation

来源：`saleor/shipping/models.py:351-368`（模型 `ShippingMethodTranslation`），5 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `language_code` | `language_code` | `models.CharField(max_length=35)` | 非空 | — | — |
| `name` | `name` | `models.CharField(max_length=255)` | — | — | — |
| `shipping_method_id` | `shipping_method` | `models.ForeignKey` | 非空；外键 → `shipping_shippingmethod.id`（CASCADE） | `shipping_shippingmethodtranslation_shipping_method_id_31d925d2`（Django 自动建） | — |
| `description` | `description` | `models.SanitizedJSONField` | — | — | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`language_code`、`"shipping_method"),`。

## 来源

- [1] [oss] saleor/saleor（BSD-3-Clause）commit `f2f4d44` 的 `saleor/<app>/models.py` 与 `saleor/attribute/models/`（schema 按 Django app 分包）：各表的「来源」行给出模型类所在的文件与行号。表名、列名、索引与约束名的派生规则移植自 Saleor 固定的 Django 5.2（`django/db/models/options.py`、`django/db/models/fields/related.py`、`django/db/models/indexes.py`、`django/db/backends/base/schema.py`、`django/db/backends/utils.py` 的 names_digest），django-mptt 与 django_celery_beat 的派生列按其源码和本项目迁移记录（`saleor/<app>/migrations/`）核对。
