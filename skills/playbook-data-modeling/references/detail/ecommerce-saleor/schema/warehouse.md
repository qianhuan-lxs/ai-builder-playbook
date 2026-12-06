# Saleor 表结构：仓库与库存

> 表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/ecommerce-saleor.mjs` 从源码提取，不做概括。 [1]

> 基线：saleor/saleor @ `f2f4d44`（BSD-3-Clause，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 7 张表。读法与取舍见 [inventory-warehouse](../inventory-warehouse.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`（`db_column=` 可覆盖），其余列与字段同名。小节标题与全景「表」列都是数据库表名 `app_模型类名小写`（本项目没有 `Meta.db_table` 覆盖；多表继承的 `CustomPeriodicTask` 是自己的表 `schedulers_customperiodictask`，父表字段不复制）；模型类名见「来源」行与全景「用途」列。
- **Django 字段**：模型类里的字段名。继承自抽象基类的列按 bases 声明顺序排在自有列之前（`ModelWithMetadata` 的两列 metadata、`SortableModel` 的 sort_order、`Job`、`PublishableModel`、`ModelWithExternalReference`、`SeoModel`、`Translation`、`BaseDiscount`、django.contrib.auth 的 `AbstractBaseUser`/`PermissionsMixin`）；django-mptt 在类构造完成后追加 `lft`/`rght`/`tree_id`/`level` 四列，排在最后；多表继承只贡献父链列（如 `CustomPeriodicTask.periodictask_ptr_id`）。
- **字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、max_digits、decimal_places、choices、ArrayField 的 base_field/size、MeasurementField 的度量类与 unit_choices）。主数据库 PostgreSQL 下列类型的映射（Django 5.2，`django/db/backends/postgresql/base.py`）：AutoField→integer、BigAutoField→bigint（均以 identity 列自增）、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、BigIntegerField/PositiveBigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、SlugField→varchar(max_length)、EmailField→varchar(254)、URLField→varchar(max_length)、TextField→text、UUIDField→uuid、JSONField/SanitizedJSONField→jsonb、DateTimeField→timestamp with time zone、DateField→date、DurationField→interval、DecimalField→numeric(max_digits, decimal_places)、FloatField 与 MeasurementField（django-measurement 3.2.4，FloatField 子类，按度量标准单位存值）→double precision、ArrayField（django.contrib.postgres）→按 base_field 的数组类型、SearchVectorField→tsvector、CountryField（django-countries）→varchar(max_length)，单国默认 max_length=2，`multiple=True` 的多国字段是逗号分隔的 varchar（如 ShippingZone.countries 的 max_length=749）、ImageField/FileField→varchar(100)、GenericIPAddressField→inet、PossiblePhoneNumberField（django-phonenumber-field 的 PhoneNumberField 子类）→varchar(128)；外键列的类型随目标表的主键。
- **约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now`/`auto_now_add` 的列由 Django 在保存时写入。字段上的 `help_text` 进「说明」列。
- **索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`，抽象基类里的 `%(class)s` 占位按模型类名小写展开（如 `product_p_meta_idx`）；外键默认带单列索引，字段级 `db_index=True` 亦然，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`（摘要 names_digest 是对表名、列名依次拼接做 MD5 取前缀，已用本项目迁移 RunSQL 里记录的 6 个旧索引名核对）；没写 name 的 `Meta.indexes` 的名字以迁移文件里冻结的生成名为准，找不到才退回 5.2 的公式；`unique_together` 是无名的唯一约束。复合、带条件、表达式索引与 opclasses 在「索引明细」展开。

## warehouse_warehouse

来源：`saleor/warehouse/models.py:284-326`（模型 `Warehouse`），10 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `private_metadata` | `private_metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `warehouse_p_meta_idx`（GIN） | — |
| `metadata` | `metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `warehouse_meta_idx`（GIN） | — |
| `external_reference` | `external_reference` | `models.CharField(max_length=250)` | 唯一 | — | — |
| `id` | `id` | `models.UUIDField` | 主键；默认 `uuid.uuid4` | — | — |
| `name` | `name` | `models.CharField(max_length=250)` | 非空 | — | — |
| `slug` | `slug` | `models.SlugField(max_length=255)` | 非空；唯一 | — | — |
| `address_id` | `address` | `models.ForeignKey` | 非空；外键 → `account_address.id`（PROTECT） | `warehouse_warehouse_address_id_d46e1096`（Django 自动建） | — |
| `email` | `email` | `models.EmailField` | 非空；默认 `""` | — | — |
| `click_and_collect_option` | `click_and_collect_option` | `models.CharField(max_length=30, choices=WarehouseClickAndCollectOption.CHOICES)` | 非空；默认 `WarehouseClickAndCollectOption.DISABLED` | `click_and_collect_option_idx` | — |
| `is_private` | `is_private` | `models.BooleanField` | 非空；默认 `True` | — | — |

索引明细：

- 索引 `warehouse_p_meta_idx`（GIN）：`private_metadata`。
- 索引 `warehouse_meta_idx`（GIN）：`metadata`。
- 索引 `click_and_collect_option_idx`（B-tree）：`click_and_collect_option`。

关联字段（不建列）：

- `channels` → `channel_channel`，through `warehouse_channelwarehouse`
- `shipping_zones` → `shipping_shippingzone`，自动中间表 `warehouse_warehouse_shipping_zones`（`warehouse_id`、`shippingzone_id`）

## warehouse_channelwarehouse

来源：`saleor/warehouse/models.py:265-278`（模型 `ChannelWarehouse`），4 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `sort_order` | `sort_order` | `models.IntegerField` | — | `warehouse_channelwarehouse_sort_order_c572ec34`（Django 自动建） | — |
| `channel_id` | `channel` | `models.ForeignKey` | 非空；外键 → `channel_channel.id`（CASCADE） | `warehouse_channelwarehouse_channel_id_2f2a1c85`（Django 自动建） | — |
| `warehouse_id` | `warehouse` | `models.ForeignKey` | 非空；外键 → `warehouse_warehouse.id`（CASCADE） | `warehouse_channelwarehouse_warehouse_id_c24ea29a`（Django 自动建） | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`channel_id`、`"warehouse"),`。

## warehouse_stock

来源：`saleor/warehouse/models.py:527-550`（模型 `Stock`），5 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `warehouse_id` | `warehouse` | `models.ForeignKey` | 非空；外键 → `warehouse_warehouse.id`（CASCADE） | `warehouse_stock_warehouse_id_cc9d4e5d`（Django 自动建） | — |
| `product_variant_id` | `product_variant` | `models.ForeignKey` | 非空；外键 → `product_productvariant.id`（CASCADE） | `warehouse_stock_product_variant_id_bea58a82`（Django 自动建） | — |
| `quantity` | `quantity` | `models.IntegerField` | 非空；默认 `0` | — | — |
| `quantity_allocated` | `quantity_allocated` | `models.IntegerField` | 非空；默认 `0` | — | — |

## warehouse_allocation

来源：`saleor/warehouse/models.py:573-594`（模型 `Allocation`），4 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `order_line_id` | `order_line` | `models.ForeignKey` | 非空；外键 → `order_orderline.id`（CASCADE） | `warehouse_allocation_order_line_id_693dcb84`（Django 自动建） | — |
| `stock_id` | `stock` | `models.ForeignKey` | 非空；外键 → `warehouse_stock.id`（CASCADE） | `warehouse_allocation_stock_id_73541542`（Django 自动建） | — |
| `quantity_allocated` | `quantity_allocated` | `models.PositiveIntegerField` | 非空；默认 `0` | — | — |

## warehouse_reservation

来源：`saleor/warehouse/models.py:668-693`（模型 `Reservation`），5 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `checkout_line_id` | `checkout_line` | `models.ForeignKey` | 非空；外键 → `checkout_checkoutline.id`（CASCADE） | `warehouse_reservation_checkout_line_id_54daacb7`（Django 自动建） `warehouse_r_checkou_b66369_idx`（复合）（名字取自迁移文件里 Django 冻结的生成名） | — |
| `stock_id` | `stock` | `models.ForeignKey` | 非空；外键 → `warehouse_stock.id`（CASCADE） | `warehouse_reservation_stock_id_5d178c00`（Django 自动建） | — |
| `quantity_reserved` | `quantity_reserved` | `models.PositiveIntegerField` | 非空；默认 `0` | — | — |
| `reserved_until` | `reserved_until` | `models.DateTimeField` | 非空 | `warehouse_r_checkou_b66369_idx`（复合）（名字取自迁移文件里 Django 冻结的生成名） | — |

索引明细：

- 索引 `warehouse_r_checkou_b66369_idx`（名字取自迁移文件里 Django 冻结的生成名）：`checkout_line_id`、`reserved_until`。

## warehouse_preorderallocation

来源：`saleor/warehouse/models.py:597-618`（模型 `PreorderAllocation`），4 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `order_line_id` | `order_line` | `models.ForeignKey` | 非空；外键 → `order_orderline.id`（CASCADE） | `warehouse_preorderallocation_order_line_id_a37726e3`（Django 自动建） | — |
| `quantity` | `quantity` | `models.PositiveIntegerField` | 非空；默认 `0` | — | — |
| `product_variant_channel_listing_id` | `product_variant_channel_listing` | `models.ForeignKey` | 非空；外键 → `product_productvariantchannellisting.id`（CASCADE） | `warehouse_preorderallocation_product_variant_channel_l_c0403319`（Django 自动建） | — |

## warehouse_preorderreservation

来源：`saleor/warehouse/models.py:638-665`（模型 `PreorderReservation`），5 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `checkout_line_id` | `checkout_line` | `models.ForeignKey` | 非空；外键 → `checkout_checkoutline.id`（CASCADE） | `warehouse_preorderreservation_checkout_line_id_d13d1466`（Django 自动建） `warehouse_p_checkou_3abf41_idx`（复合）（名字取自迁移文件里 Django 冻结的生成名） | — |
| `product_variant_channel_listing_id` | `product_variant_channel_listing` | `models.ForeignKey` | 非空；外键 → `product_productvariantchannellisting.id`（CASCADE） | `warehouse_preorderreservation_product_variant_channel__32ad967c`（Django 自动建） | — |
| `quantity_reserved` | `quantity_reserved` | `models.PositiveIntegerField` | 非空；默认 `0` | — | — |
| `reserved_until` | `reserved_until` | `models.DateTimeField` | 非空 | `warehouse_p_checkou_3abf41_idx`（复合）（名字取自迁移文件里 Django 冻结的生成名） | — |

索引明细：

- 索引 `warehouse_p_checkou_3abf41_idx`（名字取自迁移文件里 Django 冻结的生成名）：`checkout_line_id`、`reserved_until`。

## 来源

- [1] [oss] saleor/saleor（BSD-3-Clause）commit `f2f4d44` 的 `saleor/<app>/models.py` 与 `saleor/attribute/models/`（schema 按 Django app 分包）：各表的「来源」行给出模型类所在的文件与行号。表名、列名、索引与约束名的派生规则移植自 Saleor 固定的 Django 5.2（`django/db/models/options.py`、`django/db/models/fields/related.py`、`django/db/models/indexes.py`、`django/db/backends/base/schema.py`、`django/db/backends/utils.py` 的 names_digest），django-mptt 与 django_celery_beat 的派生列按其源码和本项目迁移记录（`saleor/<app>/migrations/`）核对。
