# Saleor 表结构：结账

> 表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/ecommerce-saleor.mjs` 从源码提取，不做概括。 [1]

> 基线：saleor/saleor @ `f2f4d44`（BSD-3-Clause，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 6 张表。读法与取舍见 [checkout-payment](../checkout-payment.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`（`db_column=` 可覆盖），其余列与字段同名。小节标题与全景「表」列都是数据库表名 `app_模型类名小写`（本项目没有 `Meta.db_table` 覆盖；多表继承的 `CustomPeriodicTask` 是自己的表 `schedulers_customperiodictask`，父表字段不复制）；模型类名见「来源」行与全景「用途」列。
- **Django 字段**：模型类里的字段名。继承自抽象基类的列按 bases 声明顺序排在自有列之前（`ModelWithMetadata` 的两列 metadata、`SortableModel` 的 sort_order、`Job`、`PublishableModel`、`ModelWithExternalReference`、`SeoModel`、`Translation`、`BaseDiscount`、django.contrib.auth 的 `AbstractBaseUser`/`PermissionsMixin`）；django-mptt 在类构造完成后追加 `lft`/`rght`/`tree_id`/`level` 四列，排在最后；多表继承只贡献父链列（如 `CustomPeriodicTask.periodictask_ptr_id`）。
- **字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、max_digits、decimal_places、choices、ArrayField 的 base_field/size、MeasurementField 的度量类与 unit_choices）。主数据库 PostgreSQL 下列类型的映射（Django 5.2，`django/db/backends/postgresql/base.py`）：AutoField→integer、BigAutoField→bigint（均以 identity 列自增）、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、BigIntegerField/PositiveBigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、SlugField→varchar(max_length)、EmailField→varchar(254)、URLField→varchar(max_length)、TextField→text、UUIDField→uuid、JSONField/SanitizedJSONField→jsonb、DateTimeField→timestamp with time zone、DateField→date、DurationField→interval、DecimalField→numeric(max_digits, decimal_places)、FloatField 与 MeasurementField（django-measurement 3.2.4，FloatField 子类，按度量标准单位存值）→double precision、ArrayField（django.contrib.postgres）→按 base_field 的数组类型、SearchVectorField→tsvector、CountryField（django-countries）→varchar(max_length)，单国默认 max_length=2，`multiple=True` 的多国字段是逗号分隔的 varchar（如 ShippingZone.countries 的 max_length=749）、ImageField/FileField→varchar(100)、GenericIPAddressField→inet、PossiblePhoneNumberField（django-phonenumber-field 的 PhoneNumberField 子类）→varchar(128)；外键列的类型随目标表的主键。
- **约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now`/`auto_now_add` 的列由 Django 在保存时写入。字段上的 `help_text` 进「说明」列。
- **索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`，抽象基类里的 `%(class)s` 占位按模型类名小写展开（如 `product_p_meta_idx`）；外键默认带单列索引，字段级 `db_index=True` 亦然，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`（摘要 names_digest 是对表名、列名依次拼接做 MD5 取前缀，已用本项目迁移 RunSQL 里记录的 6 个旧索引名核对）；没写 name 的 `Meta.indexes` 的名字以迁移文件里冻结的生成名为准，找不到才退回 5.2 的公式；`unique_together` 是无名的唯一约束。复合、带条件、表达式索引与 opclasses 在「索引明细」展开。

## checkout_checkout

来源：`saleor/checkout/models.py:110-431`（模型 `Checkout`），49 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `created_at` | `created_at` | `models.DateTimeField` | 非空；记录创建时间（auto_now_add） | `idx_checkout_created_at` | — |
| `last_change` | `last_change` | `models.DateTimeField` | 非空；每次保存写入当前时间（auto_now） | `checkout_checkout_last_change_dfde0b31`（Django 自动建） | — |
| `completing_started_at` | `completing_started_at` | `models.DateTimeField` | — | — | — |
| `last_transaction_modified_at` | `last_transaction_modified_at` | `models.DateTimeField` | — | — | — |
| `automatically_refundable` | `automatically_refundable` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `last_automatic_completion_attempt` | `last_automatic_completion_attempt` | `models.DateTimeField` | — | `automaticcompletionattempt_idx` | — |
| `user_id` | `user` | `models.ForeignKey` | 外键 → `account_user.id`（CASCADE） | `checkout_checkout_user_id_8b2fe298`（Django 自动建） | — |
| `email` | `email` | `models.EmailField` | — | — | — |
| `token` | `token` | `models.UUIDField` | 主键；默认 `uuid4` | — | — |
| `channel_id` | `channel` | `models.ForeignKey` | 非空；外键 → `channel_channel.id`（PROTECT） | `checkout_checkout_channel_id_3b1a1e12`（Django 自动建） | — |
| `save_billing_address` | `save_billing_address` | `models.BooleanField` | 非空；默认 `True` | — | — |
| `billing_address_id` | `billing_address` | `models.ForeignKey` | 外键 → `account_address.id`（SET_NULL） | `checkout_checkout_billing_address_id_c6523065`（Django 自动建） | — |
| `save_shipping_address` | `save_shipping_address` | `models.BooleanField` | 非空；默认 `True` | — | — |
| `shipping_address_id` | `shipping_address` | `models.ForeignKey` | 外键 → `account_address.id`（SET_NULL） | `checkout_checkout_shipping_address_id_bd7667b0`（Django 自动建） | — |
| `shipping_method_id` | `shipping_method` | `models.ForeignKey` | 外键 → `shipping_shippingmethod.id`（SET_NULL） | `checkout_checkout_shipping_method_id_8796abd0`（Django 自动建） | — |
| `shipping_method_name` | `shipping_method_name` | `models.CharField(max_length=255)` | — | — | — |
| `external_shipping_method_id` | `external_shipping_method_id` | `models.CharField(max_length=1024)` | — | — | — |
| `collection_point_id` | `collection_point` | `models.ForeignKey` | 外键 → `warehouse_warehouse.id`（SET_NULL） | `checkout_checkout_collection_point_id_2dfc8e33`（Django 自动建） | — |
| `note` | `note` | `models.TextField` | 非空；默认 `""` | — | — |
| `currency` | `currency` | `models.CharField(max_length=settings.DEFAULT_CURRENCY_CODE_LENGTH)` | 非空 | — | — |
| `country` | `country` | `models.CountryField` | 非空；默认 `get_default_country` | — | — |
| `total_net_amount` | `total_net_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal(0)` | — | — |
| `total_gross_amount` | `total_gross_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal(0)` | — | — |
| `base_total_amount` | `base_total_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal(0)` | — | — |
| `subtotal_net_amount` | `subtotal_net_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal(0)` | — | — |
| `subtotal_gross_amount` | `subtotal_gross_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal(0)` | — | — |
| `base_subtotal_amount` | `base_subtotal_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal(0)` | — | — |
| `shipping_price_net_amount` | `shipping_price_net_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal(0)` | — | — |
| `shipping_price_gross_amount` | `shipping_price_gross_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal(0)` | — | — |
| `shipping_tax_rate` | `shipping_tax_rate` | `models.DecimalField(max_digits=5, decimal_places=4)` | 非空；默认 `Decimal("0.0")` | — | — |
| `undiscounted_base_shipping_price_amount` | `undiscounted_base_shipping_price_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal(0)` | — | — |
| `authorize_status` | `authorize_status` | `models.CharField(max_length=32, choices=CheckoutAuthorizeStatus.CHOICES)` | 非空；默认 `CheckoutAuthorizeStatus.NONE` | `checkout_checkout_authorize_status_27351893`（Django 自动建） | — |
| `charge_status` | `charge_status` | `models.CharField(max_length=32, choices=CheckoutChargeStatus.CHOICES)` | 非空；默认 `CheckoutChargeStatus.NONE` | `checkout_checkout_charge_status_bd143b33`（Django 自动建） | — |
| `delivery_methods_stale_at` | `delivery_methods_stale_at` | `models.DateTimeField` | — | — | — |
| `price_expiration` | `price_expiration` | `models.DateTimeField` | 非空；默认 `timezone.now` | — | — |
| `discount_expiration` | `discount_expiration` | `models.DateTimeField` | 非空；默认 `timezone.now` | — | — |
| `assigned_delivery_id` | `assigned_delivery` | `models.ForeignKey` | 外键 → `checkout_checkoutdelivery.id`（SET_NULL） | `checkout_checkout_assigned_delivery_id_13ba46e0`（Django 自动建） | — |
| `discount_amount` | `discount_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal("0.0")` | — | — |
| `discount_name` | `discount_name` | `models.CharField(max_length=255)` | — | — | — |
| `translated_discount_name` | `translated_discount_name` | `models.CharField(max_length=255)` | — | — | — |
| `voucher_code` | `voucher_code` | `models.CharField(max_length=255)` | — | — | — |
| `is_voucher_usage_increased` | `is_voucher_usage_increased` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `redirect_url` | `redirect_url` | `models.URLField` | — | — | — |
| `tracking_code` | `tracking_code` | `models.CharField(max_length=255)` | — | — | — |
| `language_code` | `language_code` | `models.CharField(max_length=35, choices=settings.LANGUAGES)` | 非空；默认 `settings.LANGUAGE_CODE` | — | — |
| `tax_exemption` | `tax_exemption` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `tax_error` | `tax_error` | `models.CharField(max_length=TAX_ERROR_FIELD_LENGTH)` | — | — | — |
| `search_vector` | `search_vector` | `models.SearchVectorField` | — | `checkout_tsearch`（GIN） | — |
| `search_index_dirty` | `search_index_dirty` | `models.BooleanField` | 非空；默认 `True`；默认 `True`（数据库层默认） | — | — |

索引明细：

- 索引 `automaticcompletionattempt_idx`（B-tree）：`last_automatic_completion_attempt`。
- 索引 `idx_checkout_created_at`：`created_at`。
- 索引 `checkout_tsearch`（GIN）：`search_vector`。

关联字段（不建列）：

- `total`（TaxedMoneyField，组合列 `"total_net_amount"` + `"total_gross_amount"` + `currency`，不建列）
- `base_total`（MoneyField，组合列 `"base_total_amount"` + `"currency"`，不建列）
- `subtotal`（TaxedMoneyField，组合列 `"subtotal_net_amount"` + `"subtotal_gross_amount"` + `currency`，不建列）
- `base_subtotal`（MoneyField，组合列 `"base_subtotal_amount"` + `"currency"`，不建列）
- `shipping_price`（TaxedMoneyField，组合列 `"shipping_price_net_amount"` + `"shipping_price_gross_amount"` + `currency`，不建列）
- `undiscounted_base_shipping_price`（MoneyField，组合列 `"undiscounted_base_shipping_price_amount"` + `"currency"`，不建列）
- `discount`（MoneyField，组合列 `"discount_amount"` + `"currency"`，不建列）
- `gift_cards` → `giftcard_giftcard`，自动中间表 `checkout_checkout_gift_cards`（`checkout_id`、`giftcard_id`）

## checkout_checkoutline

来源：`saleor/checkout/models.py:434-535`（模型 `CheckoutLine`），17 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `private_metadata` | `private_metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `checkoutline_p_meta_idx`（GIN） | — |
| `metadata` | `metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `checkoutline_meta_idx`（GIN） | — |
| `id` | `id` | `models.UUIDField` | 主键；默认 `uuid4` | — | — |
| `old_id` | `old_id` | `models.PositiveIntegerField` | 唯一 | — | — |
| `created_at` | `created_at` | `models.DateTimeField` | 非空；记录创建时间（auto_now_add） | — | — |
| `checkout_id` | `checkout` | `models.ForeignKey` | 非空；外键 → `checkout_checkout.token`（CASCADE） | `checkout_checkoutline_checkout_id_69a3f8ed`（Django 自动建） | — |
| `variant_id` | `variant` | `models.ForeignKey` | 非空；外键 → `product_productvariant.id`（CASCADE） | `checkout_checkoutline_variant_id_f8a6fcbe`（Django 自动建） | — |
| `quantity` | `quantity` | `models.PositiveIntegerField` | 非空 | — | — |
| `is_gift` | `is_gift` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `price_override` | `price_override` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | — | — | — |
| `price_override_reason` | `price_override_reason` | `models.CharField(max_length=255)` | — | — | — |
| `currency` | `currency` | `models.CharField(max_length=settings.DEFAULT_CURRENCY_CODE_LENGTH)` | 非空 | — | — |
| `undiscounted_unit_price_amount` | `undiscounted_unit_price_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal(0)` | — | — |
| `prior_unit_price_amount` | `prior_unit_price_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | — | — | — |
| `total_price_net_amount` | `total_price_net_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal(0)` | — | — |
| `total_price_gross_amount` | `total_price_gross_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal(0)` | — | — |
| `tax_rate` | `tax_rate` | `models.DecimalField(max_digits=5, decimal_places=4)` | 非空；默认 `Decimal("0.0")` | — | — |

索引明细：

- 索引 `checkoutline_p_meta_idx`（GIN）：`private_metadata`。
- 索引 `checkoutline_meta_idx`（GIN）：`metadata`。

关联字段（不建列）：

- `undiscounted_unit_price`（MoneyField，组合列 `"undiscounted_unit_price_amount"` + `"currency"`，不建列）
- `prior_unit_price`（MoneyField，组合列 `"prior_unit_price_amount"` + `"currency"`，不建列）
- `total_price`（TaxedMoneyField，组合列 `"total_price_net_amount"` + `"total_price_gross_amount"` + `currency`，不建列）

## checkout_checkoutdelivery

来源：`saleor/checkout/models.py:38-107`（模型 `CheckoutDelivery`），22 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.UUIDField` | 主键；默认 `uuid4` | — | — |
| `checkout_id` | `checkout` | `models.ForeignKey` | 非空；外键 → `checkout_checkout.token`（CASCADE） | `checkout_checkoutdelivery_checkout_id_e9e2b6eb`（Django 自动建） | — |
| `external_shipping_method_id` | `external_shipping_method_id` | `models.CharField(max_length=1024)` | — | `checkout_checkoutdelivery_external_shipping_method_id_55751488`（Django 自动建） | — |
| `built_in_shipping_method_id` | `built_in_shipping_method_id` | `models.IntegerField` | — | `checkout_checkoutdelivery_built_in_shipping_method_id_5d9ed35a`（Django 自动建） | — |
| `name` | `name` | `models.CharField(max_length=255)` | 非空 | — | — |
| `description` | `description` | `models.TextField` | — | — | — |
| `price_amount` | `price_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空 | — | — |
| `currency` | `currency` | `models.CharField(max_length=settings.DEFAULT_CURRENCY_CODE_LENGTH)` | 非空 | — | — |
| `maximum_delivery_days` | `maximum_delivery_days` | `models.PositiveIntegerField` | — | — | — |
| `minimum_delivery_days` | `minimum_delivery_days` | `models.PositiveIntegerField` | — | — | — |
| `metadata` | `metadata` | `models.JSONField` | 非空；默认 `dict` | — | — |
| `private_metadata` | `private_metadata` | `models.JSONField` | 非空；默认 `dict` | — | — |
| `active` | `active` | `models.BooleanField` | 非空；默认 `True` | — | — |
| `message` | `message` | `models.TextField` | — | — | — |
| `is_external` | `is_external` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `is_valid` | `is_valid` | `models.BooleanField` | 非空；默认 `True` | — | — |
| `created_at` | `created_at` | `models.DateTimeField` | 非空；记录创建时间（auto_now_add） | — | — |
| `updated_at` | `updated_at` | `models.DateTimeField` | 非空；每次保存写入当前时间（auto_now） | — | — |
| `tax_class_id` | `tax_class_id` | `models.IntegerField` | — | — | — |
| `tax_class_name` | `tax_class_name` | `models.CharField(max_length=255)` | — | — | — |
| `tax_class_private_metadata` | `tax_class_private_metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | — | — |
| `tax_class_metadata` | `tax_class_metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | — | — |

索引明细：

- 唯一约束 `unique_for_checkout`：`checkout_id`、`external_shipping_method_id`、`built_in_shipping_method_id`、`is_valid`；nulls_distinct=False。

关联字段（不建列）：

- `price`（MoneyField，组合列 `"price_amount"` + `"currency"`，不建列）

## discount_checkoutdiscount

来源：`saleor/discount/models.py:617-634`（模型 `CheckoutDiscount`），14 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.UUIDField` | 主键；默认 `uuid4` | — | — |
| `created_at` | `created_at` | `models.DateTimeField` | 非空；记录创建时间（auto_now_add） | `discount_checkoutdiscount_created_at_c8166ad7`（Django 自动建） | — |
| `type` | `type` | `models.CharField(max_length=64, choices=DiscountType.CHOICES)` | 非空；默认 `DiscountType.MANUAL` | — | — |
| `value_type` | `value_type` | `models.CharField(max_length=10, choices=DiscountValueType.CHOICES)` | 非空；默认 `DiscountValueType.FIXED` | — | — |
| `value` | `value` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal("0.0")` | — | — |
| `amount_value` | `amount_value` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal("0.0")` | — | — |
| `currency` | `currency` | `models.CharField(max_length=settings.DEFAULT_CURRENCY_CODE_LENGTH)` | 非空 | — | — |
| `name` | `name` | `models.CharField(max_length=255)` | — | `discount_ch_name_64e096_gin`（复合，GIN）（名字取自迁移文件里 Django 冻结的生成名） | — |
| `translated_name` | `translated_name` | `models.CharField(max_length=255)` | — | `discount_ch_name_64e096_gin`（复合，GIN）（名字取自迁移文件里 Django 冻结的生成名） | — |
| `reason` | `reason` | `models.TextField` | — | — | — |
| `promotion_rule_id` | `promotion_rule` | `models.ForeignKey` | 外键 → `discount_promotionrule.id`（SET_NULL） | `checkoutdiscount_rule_idx` | — |
| `voucher_id` | `voucher` | `models.ForeignKey` | 外键 → `discount_voucher.id`（SET_NULL） | `discount_checkoutdiscount_voucher_id_1ef32adb`（Django 自动建） | — |
| `voucher_code` | `voucher_code` | `models.CharField(max_length=255)` | — | `checkoutdiscount_voucher_idx`（GIN） | — |
| `checkout_id` | `checkout` | `models.ForeignKey` | 外键 → `checkout_checkout.token`（CASCADE） | `discount_checkoutdiscount_checkout_id_e5063abc`（Django 自动建） | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`checkout_id`、`promotion_rule_id`。
- 索引 `checkoutdiscount_rule_idx`（B-tree）：`promotion_rule_id`。
- 索引 `discount_ch_name_64e096_gin`（GIN）（名字取自迁移文件里 Django 冻结的生成名）：`name`、`translated_name`。
- 索引 `checkoutdiscount_voucher_idx`（GIN）：`voucher_code`。

关联字段（不建列）：

- `amount`（MoneyField，组合列 `"amount_value"` + `"currency"`，不建列）

## discount_checkoutlinediscount

来源：`saleor/discount/models.py:637-666`（模型 `CheckoutLineDiscount`），15 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.UUIDField` | 主键；默认 `uuid4` | — | — |
| `created_at` | `created_at` | `models.DateTimeField` | 非空；记录创建时间（auto_now_add） | `discount_checkoutlinediscount_created_at_000ed677`（Django 自动建） | — |
| `type` | `type` | `models.CharField(max_length=64, choices=DiscountType.CHOICES)` | 非空；默认 `DiscountType.MANUAL` | — | — |
| `value_type` | `value_type` | `models.CharField(max_length=10, choices=DiscountValueType.CHOICES)` | 非空；默认 `DiscountValueType.FIXED` | — | — |
| `value` | `value` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal("0.0")` | — | — |
| `amount_value` | `amount_value` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal("0.0")` | — | — |
| `currency` | `currency` | `models.CharField(max_length=settings.DEFAULT_CURRENCY_CODE_LENGTH)` | 非空 | — | — |
| `name` | `name` | `models.CharField(max_length=255)` | — | — | — |
| `translated_name` | `translated_name` | `models.CharField(max_length=255)` | — | — | — |
| `reason` | `reason` | `models.TextField` | — | — | — |
| `promotion_rule_id` | `promotion_rule` | `models.ForeignKey` | 外键 → `discount_promotionrule.id`（SET_NULL） | `checklinedisc_promotion_rule_idx` | — |
| `voucher_id` | `voucher` | `models.ForeignKey` | 外键 → `discount_voucher.id`（SET_NULL） | `discount_checkoutlinediscount_voucher_id_66a61d93`（Django 自动建） | — |
| `voucher_code` | `voucher_code` | `models.CharField(max_length=255)` | — | `checklinedisc_voucher_code_idx`（GIN） | — |
| `line_id` | `line` | `models.ForeignKey` | 外键 → `checkout_checkoutline.id`（CASCADE） | `discount_checkoutlinediscount_line_id_b93245a9`（Django 自动建） | — |
| `unique_type` | `unique_type` | `models.CharField(max_length=64, choices=DiscountType.CHOICES)` | — | — | — |

索引明细：

- 唯一约束 `unique_checkoutline_discount_type`：`line_id`、`unique_type`。
- 索引 `checklinedisc_promotion_rule_idx`（B-tree）：`promotion_rule_id`。
- 索引 `checklinedisc_voucher_code_idx`（GIN）：`voucher_code`。

关联字段（不建列）：

- `amount`（MoneyField，组合列 `"amount_value"` + `"currency"`，不建列）

## checkout_checkoutmetadata

来源：`saleor/checkout/models.py:536-539`（模型 `CheckoutMetadata`），4 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `private_metadata` | `private_metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | — | — |
| `metadata` | `metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | — | — |
| `checkout_id` | `checkout` | `models.OneToOneField` | 非空；唯一；外键 → `checkout_checkout.token`（CASCADE） | — | — |

## 来源

- [1] [oss] saleor/saleor（BSD-3-Clause）commit `f2f4d44` 的 `saleor/<app>/models.py` 与 `saleor/attribute/models/`（schema 按 Django app 分包）：各表的「来源」行给出模型类所在的文件与行号。表名、列名、索引与约束名的派生规则移植自 Saleor 固定的 Django 5.2（`django/db/models/options.py`、`django/db/models/fields/related.py`、`django/db/models/indexes.py`、`django/db/backends/base/schema.py`、`django/db/backends/utils.py` 的 names_digest），django-mptt 与 django_celery_beat 的派生列按其源码和本项目迁移记录（`saleor/<app>/migrations/`）核对。
