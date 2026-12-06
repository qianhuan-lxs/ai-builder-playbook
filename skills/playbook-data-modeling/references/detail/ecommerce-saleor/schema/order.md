# Saleor 表结构：订单与履约

> 表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/ecommerce-saleor.mjs` 从源码提取，不做概括。 [1]

> 基线：saleor/saleor @ `f2f4d44`（BSD-3-Clause，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 7 张表。读法与取舍见 [order-fulfillment](../order-fulfillment.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`（`db_column=` 可覆盖），其余列与字段同名。小节标题与全景「表」列都是数据库表名 `app_模型类名小写`（本项目没有 `Meta.db_table` 覆盖；多表继承的 `CustomPeriodicTask` 是自己的表 `schedulers_customperiodictask`，父表字段不复制）；模型类名见「来源」行与全景「用途」列。
- **Django 字段**：模型类里的字段名。继承自抽象基类的列按 bases 声明顺序排在自有列之前（`ModelWithMetadata` 的两列 metadata、`SortableModel` 的 sort_order、`Job`、`PublishableModel`、`ModelWithExternalReference`、`SeoModel`、`Translation`、`BaseDiscount`、django.contrib.auth 的 `AbstractBaseUser`/`PermissionsMixin`）；django-mptt 在类构造完成后追加 `lft`/`rght`/`tree_id`/`level` 四列，排在最后；多表继承只贡献父链列（如 `CustomPeriodicTask.periodictask_ptr_id`）。
- **字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、max_digits、decimal_places、choices、ArrayField 的 base_field/size、MeasurementField 的度量类与 unit_choices）。主数据库 PostgreSQL 下列类型的映射（Django 5.2，`django/db/backends/postgresql/base.py`）：AutoField→integer、BigAutoField→bigint（均以 identity 列自增）、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、BigIntegerField/PositiveBigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、SlugField→varchar(max_length)、EmailField→varchar(254)、URLField→varchar(max_length)、TextField→text、UUIDField→uuid、JSONField/SanitizedJSONField→jsonb、DateTimeField→timestamp with time zone、DateField→date、DurationField→interval、DecimalField→numeric(max_digits, decimal_places)、FloatField 与 MeasurementField（django-measurement 3.2.4，FloatField 子类，按度量标准单位存值）→double precision、ArrayField（django.contrib.postgres）→按 base_field 的数组类型、SearchVectorField→tsvector、CountryField（django-countries）→varchar(max_length)，单国默认 max_length=2，`multiple=True` 的多国字段是逗号分隔的 varchar（如 ShippingZone.countries 的 max_length=749）、ImageField/FileField→varchar(100)、GenericIPAddressField→inet、PossiblePhoneNumberField（django-phonenumber-field 的 PhoneNumberField 子类）→varchar(128)；外键列的类型随目标表的主键。
- **约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now`/`auto_now_add` 的列由 Django 在保存时写入。字段上的 `help_text` 进「说明」列。
- **索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`，抽象基类里的 `%(class)s` 占位按模型类名小写展开（如 `product_p_meta_idx`）；外键默认带单列索引，字段级 `db_index=True` 亦然，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`（摘要 names_digest 是对表名、列名依次拼接做 MD5 取前缀，已用本项目迁移 RunSQL 里记录的 6 个旧索引名核对）；没写 name 的 `Meta.indexes` 的名字以迁移文件里冻结的生成名为准，找不到才退回 5.2 的公式；`unique_together` 是无名的唯一约束。复合、带条件、表达式索引与 opclasses 在「索引明细」展开。

## order_order

来源：`saleor/order/models.py:109-564`（模型 `Order`），62 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `private_metadata` | `private_metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `order_p_meta_idx`（GIN） | — |
| `metadata` | `metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `order_meta_idx`（GIN） | — |
| `external_reference` | `external_reference` | `models.CharField(max_length=250)` | 唯一 | — | — |
| `id` | `id` | `models.UUIDField` | 主键；默认 `uuid4` | — | — |
| `number` | `number` | `models.IntegerField` | 非空；唯一；默认 `get_order_number` | — | — |
| `use_old_id` | `use_old_id` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `created_at` | `created_at` | `models.DateTimeField` | 非空；默认 `now` | `idx_order_created_at` | — |
| `updated_at` | `updated_at` | `models.DateTimeField` | 非空；每次保存写入当前时间（auto_now） | `order_order_updated_at_6d31c2bd`（Django 自动建） | — |
| `expired_at` | `expired_at` | `models.DateTimeField` | — | — | — |
| `status` | `status` | `models.CharField(max_length=32, choices=OrderStatus.CHOICES)` | 非空；默认 `OrderStatus.UNFULFILLED` | `order_status_idx` | — |
| `authorize_status` | `authorize_status` | `models.CharField(max_length=32, choices=OrderAuthorizeStatus.CHOICES)` | 非空；默认 `OrderAuthorizeStatus.NONE` | `order_order_authorize_status_3d7fd7b0`（Django 自动建） | — |
| `charge_status` | `charge_status` | `models.CharField(max_length=32, choices=OrderChargeStatus.CHOICES)` | 非空；默认 `OrderChargeStatus.NONE` | `order_order_charge_status_d96729ef`（Django 自动建） | — |
| `user_id` | `user` | `models.ForeignKey` | 外键 → `account_user.id`（SET_NULL） | `order_order_user_id_7cf9bc2b`（Django 自动建） `order_user_email_user_id_idx`（复合，GIN） | — |
| `language_code` | `language_code` | `models.CharField(max_length=35, choices=settings.LANGUAGES)` | 非空；默认 `settings.LANGUAGE_CODE` | — | — |
| `tracking_client_id` | `tracking_client_id` | `models.CharField(max_length=36)` | 非空 | — | — |
| `billing_address_id` | `billing_address` | `models.ForeignKey` | 外键 → `account_address.id`（SET_NULL） | `order_order_billing_address_id_8fe537cf`（Django 自动建） | — |
| `shipping_address_id` | `shipping_address` | `models.ForeignKey` | 外键 → `account_address.id`（SET_NULL） | `order_order_shipping_address_id_57e64931`（Django 自动建） | — |
| `draft_save_billing_address` | `draft_save_billing_address` | `models.BooleanField` | — | — | — |
| `draft_save_shipping_address` | `draft_save_shipping_address` | `models.BooleanField` | — | — | — |
| `user_email` | `user_email` | `models.EmailField` | 非空；默认 `""` | `order_email_search_gin`（GIN） `order_user_email_user_id_idx`（复合，GIN） | — |
| `original_id` | `original` | `models.ForeignKey` | 外键 → `order_order.id`（SET_NULL） | `order_order_original_id_1dd680dd`（Django 自动建） | — |
| `origin` | `origin` | `models.CharField(max_length=32, choices=OrderOrigin.CHOICES)` | 非空 | — | — |
| `currency` | `currency` | `models.CharField(max_length=settings.DEFAULT_CURRENCY_CODE_LENGTH)` | 非空 | — | — |
| `shipping_method_id` | `shipping_method` | `models.ForeignKey` | 外键 → `shipping_shippingmethod.id`（SET_NULL） | `order_order_shipping_method_id_2a742834`（Django 自动建） | — |
| `collection_point_id` | `collection_point` | `models.ForeignKey` | 外键 → `warehouse_warehouse.id`（SET_NULL） | `order_order_collection_point_id_0762767b`（Django 自动建） | — |
| `shipping_method_name` | `shipping_method_name` | `models.CharField(max_length=255)` | — | — | — |
| `collection_point_name` | `collection_point_name` | `models.CharField(max_length=255)` | — | — | — |
| `channel_id` | `channel` | `models.ForeignKey` | 非空；外键 → `channel_channel.id`（PROTECT） | `order_order_channel_id_4dacf8a4`（Django 自动建） | — |
| `shipping_price_net_amount` | `shipping_price_net_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal("0.0")` | — | — |
| `shipping_price_gross_amount` | `shipping_price_gross_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal("0.0")` | — | — |
| `base_shipping_price_amount` | `base_shipping_price_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal("0.0")` | — | — |
| `undiscounted_base_shipping_price_amount` | `undiscounted_base_shipping_price_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal("0.0")` | — | — |
| `shipping_tax_rate` | `shipping_tax_rate` | `models.DecimalField(max_digits=5, decimal_places=4)` | — | — | — |
| `shipping_tax_class_id` | `shipping_tax_class` | `models.ForeignKey` | 外键 → `tax_taxclass.id`（SET_NULL） | `order_order_shipping_tax_class_id_ec0a5734`（Django 自动建） | — |
| `shipping_tax_class_name` | `shipping_tax_class_name` | `models.CharField(max_length=255)` | — | — | — |
| `shipping_tax_class_private_metadata` | `shipping_tax_class_private_metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | — | — |
| `shipping_tax_class_metadata` | `shipping_tax_class_metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | — | — |
| `shipping_method_private_metadata` | `shipping_method_private_metadata` | `models.JSONField` | 默认 `dict` | — | — |
| `shipping_method_metadata` | `shipping_method_metadata` | `models.JSONField` | 默认 `dict` | — | — |
| `checkout_token` | `checkout_token` | `models.CharField(max_length=36)` | 非空 | `checkout_token_btree_idx` | — |
| `lines_count` | `lines_count` | `models.PositiveIntegerField` | 非空 | `lines_count_idx` | — |
| `total_net_amount` | `total_net_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal("0.0")` | `order_totalnetamount_idx` | — |
| `undiscounted_total_net_amount` | `undiscounted_total_net_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal("0.0")` | — | — |
| `total_gross_amount` | `total_gross_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal("0.0")` | `order_totalgrossamount_idx` | — |
| `undiscounted_total_gross_amount` | `undiscounted_total_gross_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal("0.0")` | — | — |
| `total_charged_amount` | `total_charged_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal("0.0")` | — | — |
| `total_authorized_amount` | `total_authorized_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal("0.0")` | — | — |
| `subtotal_net_amount` | `subtotal_net_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal(0)` | — | — |
| `subtotal_gross_amount` | `subtotal_gross_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal(0)` | — | — |
| `base_subtotal_amount` | `base_subtotal_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal(0)`；默认 `Decimal(0)`（数据库层默认） | — | — |
| `base_total_amount` | `base_total_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal(0)`；默认 `Decimal(0)`（数据库层默认） | — | — |
| `voucher_id` | `voucher` | `models.ForeignKey` | 外键 → `discount_voucher.id`（SET_NULL） | `order_order_voucher_id_0748ca22`（Django 自动建） | — |
| `voucher_code` | `voucher_code` | `models.CharField(max_length=255)` | — | `order_voucher_code_idx`（GIN） | — |
| `display_gross_prices` | `display_gross_prices` | `models.BooleanField` | 非空；默认 `True` | — | — |
| `customer_note` | `customer_note` | `models.TextField` | 非空；默认 `""` | — | — |
| `weight` | `weight` | `models.MeasurementField(unit_choices=WeightUnits.CHOICES, measurement=Weight)` | 非空；默认 `zero_weight` | — | — |
| `redirect_url` | `redirect_url` | `models.URLField` | — | — | — |
| `search_document` | `search_document` | `models.TextField` | 非空；默认 `""` | `order_search_gin`（GIN） | — |
| `search_vector` | `search_vector` | `models.SearchVectorField` | — | `order_tsearch`（GIN） | — |
| `should_refresh_prices` | `should_refresh_prices` | `models.BooleanField` | 非空；默认 `True` | — | — |
| `tax_exemption` | `tax_exemption` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `tax_error` | `tax_error` | `models.CharField(max_length=TAX_ERROR_FIELD_LENGTH)` | — | — | — |

索引明细：

- 索引 `order_p_meta_idx`（GIN）：`private_metadata`。
- 索引 `order_meta_idx`（GIN）：`metadata`。
- 索引 `order_search_gin`（GIN）；opclasses=["gin_trgm_ops"]：`search_document`。
- 索引 `order_tsearch`（GIN）：`search_vector`。
- 索引 `order_email_search_gin`（GIN）；opclasses=["gin_trgm_ops"]：`user_email`。
- 索引 `idx_order_created_at`：`created_at`。
- 索引 `order_voucher_code_idx`（GIN）：`voucher_code`。
- 索引 `order_user_email_user_id_idx`（GIN）：`user_email`、`user_id`。
- 索引 `checkout_token_btree_idx`（B-tree）：`checkout_token`。
- 索引 `lines_count_idx`（B-tree）：`lines_count`。
- 索引 `order_totalgrossamount_idx`（B-tree）：`total_gross_amount`。
- 索引 `order_totalnetamount_idx`（B-tree）：`total_net_amount`。
- 索引 `order_status_idx`（B-tree）：`status`。

关联字段（不建列）：

- `shipping_price_net`（MoneyField，组合列 `"shipping_price_net_amount"` + `"currency"`，不建列）
- `shipping_price_gross`（MoneyField，组合列 `"shipping_price_gross_amount"` + `"currency"`，不建列）
- `shipping_price`（TaxedMoneyField，组合列 `"shipping_price_net_amount"` + `"shipping_price_gross_amount"` + `"currency"`，不建列）
- `base_shipping_price`（MoneyField，组合列 `"base_shipping_price_amount"` + `"currency"`，不建列）
- `undiscounted_base_shipping_price`（MoneyField，组合列 `"undiscounted_base_shipping_price_amount"` + `"currency"`，不建列）
- `total_net`（MoneyField，组合列 `"total_net_amount"` + `"currency"`，不建列）
- `undiscounted_total_net`（MoneyField，组合列 `"undiscounted_total_net_amount"` + `"currency"`，不建列）
- `total_gross`（MoneyField，组合列 `"total_gross_amount"` + `"currency"`，不建列）
- `undiscounted_total_gross`（MoneyField，组合列 `"undiscounted_total_gross_amount"` + `"currency"`，不建列）
- `total`（TaxedMoneyField，组合列 `"total_net_amount"` + `"total_gross_amount"` + `"currency"`，不建列）
- `undiscounted_total`（TaxedMoneyField，组合列 `"undiscounted_total_net_amount"` + `"undiscounted_total_gross_amount"` + `"currency"`，不建列）
- `total_authorized`（MoneyField，组合列 `"total_authorized_amount"` + `"currency"`，不建列）
- `total_charged`（MoneyField，组合列 `"total_charged_amount"` + `"currency"`，不建列）
- `subtotal`（TaxedMoneyField，组合列 `"subtotal_net_amount"` + `"subtotal_gross_amount"` + `currency`，不建列）
- `base_subtotal`（MoneyField，组合列 `"base_subtotal_amount"` + `"currency"`，不建列）
- `base_total`（MoneyField，组合列 `"base_total_amount"` + `"currency"`，不建列）
- `gift_cards` → `giftcard_giftcard`，自动中间表 `order_order_gift_cards`（`order_id`、`giftcard_id`）

## order_orderline

来源：`saleor/order/models.py:567-773`（模型 `OrderLine`），44 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `private_metadata` | `private_metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `orderline_p_meta_idx`（GIN） | — |
| `metadata` | `metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `orderline_meta_idx`（GIN） | — |
| `id` | `id` | `models.UUIDField` | 主键；默认 `uuid4` | — | — |
| `old_id` | `old_id` | `models.PositiveIntegerField` | 唯一 | — | — |
| `created_at` | `created_at` | `models.DateTimeField` | 非空；记录创建时间（auto_now_add） | — | — |
| `order_id` | `order` | `models.ForeignKey` | 非空；外键 → `order_order.id`（CASCADE） | `order_orderline_order_id_eb04ec2d`（Django 自动建） | — |
| `variant_id` | `variant` | `models.ForeignKey` | 外键 → `product_productvariant.id`（SET_NULL） | `order_orderline_variant_id_866774cb`（Django 自动建） | — |
| `product_name` | `product_name` | `models.CharField(max_length=386)` | 非空 | — | — |
| `variant_name` | `variant_name` | `models.CharField(max_length=255)` | 非空；默认 `""` | — | — |
| `translated_product_name` | `translated_product_name` | `models.CharField(max_length=386)` | 非空；默认 `""` | — | — |
| `translated_variant_name` | `translated_variant_name` | `models.CharField(max_length=255)` | 非空；默认 `""` | — | — |
| `product_sku` | `product_sku` | `models.CharField(max_length=255)` | — | — | — |
| `product_variant_id` | `product_variant_id` | `models.CharField(max_length=255)` | — | — | — |
| `product_type_id` | `product_type_id` | `models.IntegerField` | — | `product_type_id_btree_idx` | — |
| `is_shipping_required` | `is_shipping_required` | `models.BooleanField` | 非空 | — | — |
| `is_gift_card` | `is_gift_card` | `models.BooleanField` | 非空 | — | — |
| `quantity` | `quantity` | `models.IntegerField` | 非空 | — | — |
| `quantity_fulfilled` | `quantity_fulfilled` | `models.IntegerField` | 非空；默认 `0` | — | — |
| `is_gift` | `is_gift` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `currency` | `currency` | `models.CharField(max_length=settings.DEFAULT_CURRENCY_CODE_LENGTH)` | 非空 | — | — |
| `unit_discount_amount` | `unit_discount_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal("0.0")` | — | — |
| `unit_discount_type` | `unit_discount_type` | `models.CharField(max_length=10, choices=DiscountValueType.CHOICES)` | — | — | — |
| `unit_discount_reason` | `unit_discount_reason` | `models.TextField` | — | — | — |
| `unit_price_net_amount` | `unit_price_net_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空 | — | — |
| `unit_discount_value` | `unit_discount_value` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal("0.0")` | — | — |
| `unit_price_gross_amount` | `unit_price_gross_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空 | — | — |
| `total_price_net_amount` | `total_price_net_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空 | — | — |
| `total_price_gross_amount` | `total_price_gross_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空 | — | — |
| `undiscounted_unit_price_gross_amount` | `undiscounted_unit_price_gross_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal("0.0")` | — | — |
| `undiscounted_unit_price_net_amount` | `undiscounted_unit_price_net_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal("0.0")` | — | — |
| `undiscounted_total_price_gross_amount` | `undiscounted_total_price_gross_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal("0.0")` | — | — |
| `undiscounted_total_price_net_amount` | `undiscounted_total_price_net_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal("0.0")` | — | — |
| `base_unit_price_amount` | `base_unit_price_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal("0.0")` | — | — |
| `undiscounted_base_unit_price_amount` | `undiscounted_base_unit_price_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal("0.0")` | — | — |
| `tax_rate` | `tax_rate` | `models.DecimalField(max_digits=5, decimal_places=4)` | — | — | — |
| `tax_class_id` | `tax_class` | `models.ForeignKey` | 外键 → `tax_taxclass.id`（SET_NULL） | `order_orderline_tax_class_id_bc719d4f`（Django 自动建） | — |
| `tax_class_name` | `tax_class_name` | `models.CharField(max_length=255)` | — | — | — |
| `tax_class_private_metadata` | `tax_class_private_metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | — | — |
| `tax_class_metadata` | `tax_class_metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | — | — |
| `is_price_overridden` | `is_price_overridden` | `models.BooleanField` | — | — | — |
| `price_override_reason` | `price_override_reason` | `models.CharField(max_length=255)` | — | — | — |
| `voucher_code` | `voucher_code` | `models.CharField(max_length=255)` | — | — | — |
| `sale_id` | `sale_id` | `models.CharField(max_length=255)` | — | — | — |
| `draft_base_price_expire_at` | `draft_base_price_expire_at` | `models.DateTimeField` | — | — | — |

索引明细：

- 索引 `orderline_p_meta_idx`（GIN）：`private_metadata`。
- 索引 `orderline_meta_idx`（GIN）：`metadata`。
- 索引 `product_type_id_btree_idx`（B-tree）：`product_type_id`。

关联字段（不建列）：

- `unit_discount`（MoneyField，组合列 `"unit_discount_amount"` + `"currency"`，不建列）
- `unit_price_net`（MoneyField，组合列 `"unit_price_net_amount"` + `"currency"`，不建列）
- `unit_price_gross`（MoneyField，组合列 `"unit_price_gross_amount"` + `"currency"`，不建列）
- `unit_price`（TaxedMoneyField，组合列 `"unit_price_net_amount"` + `"unit_price_gross_amount"` + `"currency"`，不建列）
- `total_price_net`（MoneyField，组合列 `"total_price_net_amount"` + `"currency"`，不建列）
- `total_price_gross`（MoneyField，组合列 `"total_price_gross_amount"` + `"currency"`，不建列）
- `total_price`（TaxedMoneyField，组合列 `"total_price_net_amount"` + `"total_price_gross_amount"` + `"currency"`，不建列）
- `undiscounted_unit_price`（TaxedMoneyField，组合列 `"undiscounted_unit_price_net_amount"` + `"undiscounted_unit_price_gross_amount"` + `"currency"`，不建列）
- `undiscounted_total_price`（TaxedMoneyField，组合列 `"undiscounted_total_price_net_amount"` + `"undiscounted_total_price_gross_amount"` + `"currency"`，不建列）
- `base_unit_price`（MoneyField，组合列 `"base_unit_price_amount"` + `"currency"`，不建列）
- `undiscounted_base_unit_price`（MoneyField，组合列 `"undiscounted_base_unit_price_amount"` + `"currency"`，不建列）

## order_fulfillment

来源：`saleor/order/models.py:776-853`（模型 `Fulfillment`），12 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `private_metadata` | `private_metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `fulfillment_p_meta_idx`（GIN） | — |
| `metadata` | `metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `fulfillment_meta_idx`（GIN） | — |
| `fulfillment_order` | `fulfillment_order` | `models.PositiveIntegerField` | 非空 | — | — |
| `order_id` | `order` | `models.ForeignKey` | 非空；外键 → `order_order.id`（CASCADE） | `order_fulfillment_order_id_02695111`（Django 自动建） | — |
| `status` | `status` | `models.CharField(max_length=32, choices=FulfillmentStatus.CHOICES)` | 非空；默认 `FulfillmentStatus.FULFILLED` | `fulfillment_status_idx` | — |
| `tracking_number` | `tracking_number` | `models.CharField(max_length=255)` | 非空；默认 `""` | — | — |
| `created_at` | `created_at` | `models.DateTimeField` | 非空；记录创建时间（auto_now_add） | — | — |
| `reason` | `reason` | `models.TextField` | 非空；默认 `""` | — | — |
| `reason_reference_id` | `reason_reference` | `models.ForeignKey` | 外键 → `page_page.id`（SET_NULL） | `fulfillment_reason_ref_idx`（带条件） | — |
| `shipping_refund_amount` | `shipping_refund_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | — | — | — |
| `total_refund_amount` | `total_refund_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | — | — | — |

索引明细：

- 索引 `fulfillment_p_meta_idx`（GIN）：`private_metadata`。
- 索引 `fulfillment_meta_idx`（GIN）：`metadata`。
- 索引 `fulfillment_status_idx`（B-tree）：`status`。
- 索引 `fulfillment_reason_ref_idx`（B-tree）：`reason_reference_id`；条件 `Q(reason_reference__isnull=False)`。

## order_fulfillmentline

来源：`saleor/order/models.py:856-890`（模型 `FulfillmentLine`），7 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `order_line_id` | `order_line` | `models.ForeignKey` | 非空；外键 → `order_orderline.id`（CASCADE） | `order_fulfillmentline_order_line_id_7d40e054`（Django 自动建） | — |
| `fulfillment_id` | `fulfillment` | `models.ForeignKey` | 非空；外键 → `order_fulfillment.id`（CASCADE） | `order_fulfillmentline_fulfillment_id_68f3291d`（Django 自动建） | — |
| `quantity` | `quantity` | `models.PositiveIntegerField` | 非空 | — | — |
| `stock_id` | `stock` | `models.ForeignKey` | 外键 → `warehouse_stock.id`（SET_NULL） | `order_fulfillmentline_stock_id_da5a99fe`（Django 自动建） | — |
| `reason` | `reason` | `models.TextField` | 非空；默认 `""` | — | — |
| `reason_reference_id` | `reason_reference` | `models.ForeignKey` | 外键 → `page_page.id`（SET_NULL） | `fulfillmentline_reason_ref_idx`（带条件） | — |

索引明细：

- 索引 `fulfillmentline_reason_ref_idx`（B-tree）：`reason_reference_id`；条件 `Q(reason_reference__isnull=False)`。

## order_orderevent

来源：`saleor/order/models.py:893-937`（模型 `OrderEvent`），8 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `date` | `date` | `models.DateTimeField` | 非空；默认 `now` | `order_orderevent_date_idx` | — |
| `type` | `type` | `models.CharField(max_length=255, choices=[ (type_name.upper(), type_name) for type_name, _ in OrderEvents.CHOICES ])` | 非空 | `order_order_type_37fa0c_idx`（名字取自迁移文件里 Django 冻结的生成名） | — |
| `order_id` | `order` | `models.ForeignKey` | 非空；外键 → `order_order.id`（CASCADE） | `order_orderevent_order_id_09aa7ccd`（Django 自动建） | — |
| `parameters` | `parameters` | `models.JSONField` | 非空；默认 `dict` | — | — |
| `user_id` | `user` | `models.ForeignKey` | 外键 → `account_user.id`（SET_NULL） | `order_orderevent_user_id_1056ac9c`（Django 自动建） | — |
| `app_id` | `app` | `models.ForeignKey` | 外键 → `app_app.id`（SET_NULL） | `order_orderevent_app_id_2d642e9c`（Django 自动建） | — |
| `related_id` | `related` | `models.ForeignKey` | 外键 → `order_orderevent.id`（SET_NULL） | `order_orderevent_related_id_idx` | — |

索引明细：

- 索引 `order_orderevent_related_id_idx`（B-tree）：`related_id`。
- 索引 `order_order_type_37fa0c_idx`（名字取自迁移文件里 Django 冻结的生成名）：`type`。
- 索引 `order_orderevent_date_idx`（B-tree）：`date`。

## order_ordergrantedrefund

来源：`saleor/order/models.py:940-989`（模型 `OrderGrantedRefund`），13 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `created_at` | `created_at` | `models.DateTimeField` | 非空；默认 `now` | — | — |
| `updated_at` | `updated_at` | `models.DateTimeField` | 非空；每次保存写入当前时间（auto_now） | `order_ordergrantedrefund_updated_at_3aa80ec9`（Django 自动建） | — |
| `amount_value` | `amount_value` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal(0)` | — | — |
| `currency` | `currency` | `models.CharField(max_length=settings.DEFAULT_CURRENCY_CODE_LENGTH)` | 非空 | — | — |
| `reason` | `reason` | `models.TextField` | 非空；默认 `""` | — | — |
| `reason_reference_id` | `reason_reference` | `models.ForeignKey` | 外键 → `page_page.id`（SET_NULL） | `order_ordergrantedrefund_reason_reference_id_d5e34bac`（Django 自动建） | — |
| `user_id` | `user` | `models.ForeignKey` | 外键 → `account_user.id`（SET_NULL） | `order_ordergrantedrefund_user_id_f344f8ec`（Django 自动建） | — |
| `app_id` | `app` | `models.ForeignKey` | 外键 → `app_app.id`（SET_NULL） | `order_ordergrantedrefund_app_id_38ac1ecf`（Django 自动建） | — |
| `order_id` | `order` | `models.ForeignKey` | 非空；外键 → `order_order.id`（CASCADE） | `order_ordergrantedrefund_order_id_2905d3e7`（Django 自动建） | — |
| `shipping_costs_included` | `shipping_costs_included` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `transaction_item_id` | `transaction_item` | `models.ForeignKey` | 外键 → `payment_transactionitem.id`（SET_NULL） | `order_ordergrantedrefund_transaction_item_id_13928191`（Django 自动建） | — |
| `status` | `status` | `models.CharField(max_length=128, choices=OrderGrantedRefundStatus.CHOICES)` | 非空；默认 `OrderGrantedRefundStatus.NONE` | — | — |

关联字段（不建列）：

- `amount`（MoneyField，组合列 `"amount_value"` + `"currency"`，不建列）

## order_ordergrantedrefundline

来源：`saleor/order/models.py:992-1021`（模型 `OrderGrantedRefundLine`），6 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `order_line_id` | `order_line` | `models.ForeignKey` | 非空；外键 → `order_orderline.id`（CASCADE） | `order_ordergrantedrefundline_order_line_id_c2b8e4af`（Django 自动建） | — |
| `quantity` | `quantity` | `models.PositiveIntegerField` | 非空 | — | — |
| `granted_refund_id` | `granted_refund` | `models.ForeignKey` | 非空；外键 → `order_ordergrantedrefund.id`（CASCADE） | `order_ordergrantedrefundline_granted_refund_id_cd1bb9f6`（Django 自动建） | — |
| `reason` | `reason` | `models.TextField` | 默认 `""` | — | — |
| `reason_reference_id` | `reason_reference` | `models.ForeignKey` | 外键 → `page_page.id`（SET_NULL） | `grantedrefundline_reason_ref_idx`（带条件） | — |

索引明细：

- 索引 `grantedrefundline_reason_ref_idx`（B-tree）：`reason_reference_id`；条件 `Q(reason_reference__isnull=False)`。

## 来源

- [1] [oss] saleor/saleor（BSD-3-Clause）commit `f2f4d44` 的 `saleor/<app>/models.py` 与 `saleor/attribute/models/`（schema 按 Django app 分包）：各表的「来源」行给出模型类所在的文件与行号。表名、列名、索引与约束名的派生规则移植自 Saleor 固定的 Django 5.2（`django/db/models/options.py`、`django/db/models/fields/related.py`、`django/db/models/indexes.py`、`django/db/backends/base/schema.py`、`django/db/backends/utils.py` 的 names_digest），django-mptt 与 django_celery_beat 的派生列按其源码和本项目迁移记录（`saleor/<app>/migrations/`）核对。
