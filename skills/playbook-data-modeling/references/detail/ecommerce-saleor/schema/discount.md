# Saleor 表结构：折扣与促销

> 表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/ecommerce-saleor.mjs` 从源码提取，不做概括。 [1]

> 基线：saleor/saleor @ `f2f4d44`（BSD-3-Clause，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 13 张表。读法与取舍见 [channel-discount](../channel-discount.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`（`db_column=` 可覆盖），其余列与字段同名。小节标题与全景「表」列都是数据库表名 `app_模型类名小写`（本项目没有 `Meta.db_table` 覆盖；多表继承的 `CustomPeriodicTask` 是自己的表 `schedulers_customperiodictask`，父表字段不复制）；模型类名见「来源」行与全景「用途」列。
- **Django 字段**：模型类里的字段名。继承自抽象基类的列按 bases 声明顺序排在自有列之前（`ModelWithMetadata` 的两列 metadata、`SortableModel` 的 sort_order、`Job`、`PublishableModel`、`ModelWithExternalReference`、`SeoModel`、`Translation`、`BaseDiscount`、django.contrib.auth 的 `AbstractBaseUser`/`PermissionsMixin`）；django-mptt 在类构造完成后追加 `lft`/`rght`/`tree_id`/`level` 四列，排在最后；多表继承只贡献父链列（如 `CustomPeriodicTask.periodictask_ptr_id`）。
- **字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、max_digits、decimal_places、choices、ArrayField 的 base_field/size、MeasurementField 的度量类与 unit_choices）。主数据库 PostgreSQL 下列类型的映射（Django 5.2，`django/db/backends/postgresql/base.py`）：AutoField→integer、BigAutoField→bigint（均以 identity 列自增）、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、BigIntegerField/PositiveBigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、SlugField→varchar(max_length)、EmailField→varchar(254)、URLField→varchar(max_length)、TextField→text、UUIDField→uuid、JSONField/SanitizedJSONField→jsonb、DateTimeField→timestamp with time zone、DateField→date、DurationField→interval、DecimalField→numeric(max_digits, decimal_places)、FloatField 与 MeasurementField（django-measurement 3.2.4，FloatField 子类，按度量标准单位存值）→double precision、ArrayField（django.contrib.postgres）→按 base_field 的数组类型、SearchVectorField→tsvector、CountryField（django-countries）→varchar(max_length)，单国默认 max_length=2，`multiple=True` 的多国字段是逗号分隔的 varchar（如 ShippingZone.countries 的 max_length=749）、ImageField/FileField→varchar(100)、GenericIPAddressField→inet、PossiblePhoneNumberField（django-phonenumber-field 的 PhoneNumberField 子类）→varchar(128)；外键列的类型随目标表的主键。
- **约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now`/`auto_now_add` 的列由 Django 在保存时写入。字段上的 `help_text` 进「说明」列。
- **索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`，抽象基类里的 `%(class)s` 占位按模型类名小写展开（如 `product_p_meta_idx`）；外键默认带单列索引，字段级 `db_index=True` 亦然，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`（摘要 names_digest 是对表名、列名依次拼接做 MD5 取前缀，已用本项目迁移 RunSQL 里记录的 6 个旧索引名核对）；没写 name 的 `Meta.indexes` 的名字以迁移文件里冻结的生成名为准，找不到才退回 5.2 的公式；`unique_together` 是无名的唯一约束。复合、带条件、表达式索引与 opclasses 在「索引明细」展开。

## discount_voucher

来源：`saleor/discount/models.py:122-258`（模型 `Voucher`），16 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `private_metadata` | `private_metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | — | — |
| `metadata` | `metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | — | — |
| `external_reference` | `external_reference` | `models.CharField(max_length=250)` | 唯一 | — | — |
| `type` | `type` | `models.CharField(max_length=20, choices=VoucherType.CHOICES)` | 非空；默认 `VoucherType.ENTIRE_ORDER` | — | — |
| `name` | `name` | `models.CharField(max_length=255)` | — | — | — |
| `usage_limit` | `usage_limit` | `models.PositiveIntegerField` | — | — | — |
| `start_date` | `start_date` | `models.DateTimeField` | 非空；默认 `timezone.now` | — | — |
| `end_date` | `end_date` | `models.DateTimeField` | — | — | — |
| `apply_once_per_order` | `apply_once_per_order` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `apply_once_per_customer` | `apply_once_per_customer` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `single_use` | `single_use` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `only_for_staff` | `only_for_staff` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `discount_value_type` | `discount_value_type` | `models.CharField(max_length=10, choices=DiscountValueType.CHOICES)` | 非空；默认 `DiscountValueType.FIXED` | — | — |
| `countries` | `countries` | `models.CountryField(multiple=True)` | 非空 | — | — |
| `min_checkout_items_quantity` | `min_checkout_items_quantity` | `models.PositiveIntegerField` | — | — | — |

关联字段（不建列）：

- `products` → `product_product`，自动中间表 `discount_voucher_products`（`voucher_id`、`product_id`）
- `variants` → `product_productvariant`，自动中间表 `discount_voucher_variants`（`voucher_id`、`productvariant_id`）
- `collections` → `product_collection`，自动中间表 `discount_voucher_collections`（`voucher_id`、`collection_id`）
- `categories` → `product_category`，自动中间表 `discount_voucher_categories`（`voucher_id`、`category_id`）

## discount_vouchercode

来源：`saleor/discount/models.py:261-273`（模型 `VoucherCode`），6 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.UUIDField` | 主键；默认 `uuid4` | — | — |
| `code` | `code` | `models.CharField(max_length=255)` | 非空；唯一 | — | — |
| `used` | `used` | `models.PositiveIntegerField` | 非空；默认 `0` | — | — |
| `is_active` | `is_active` | `models.BooleanField` | 非空；默认 `True` | — | — |
| `voucher_id` | `voucher` | `models.ForeignKey` | 非空；外键 → `discount_voucher.id`（CASCADE） | `vouchercode_voucher_idx` | — |
| `created_at` | `created_at` | `models.DateTimeField` | 非空；记录创建时间（auto_now_add） | — | — |

索引明细：

- 索引 `vouchercode_voucher_idx`（B-tree）：`voucher_id`。

## discount_voucherchannellisting

来源：`saleor/discount/models.py:276-309`（模型 `VoucherChannelListing`），6 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `voucher_id` | `voucher` | `models.ForeignKey` | 非空；外键 → `discount_voucher.id`（CASCADE） | `discount_voucherchannellisting_voucher_id_7963fcbd`（Django 自动建） | — |
| `channel_id` | `channel` | `models.ForeignKey` | 非空；外键 → `channel_channel.id`（CASCADE） | `discount_voucherchannellisting_channel_id_09f3ed34`（Django 自动建） | — |
| `discount_value` | `discount_value` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空 | — | — |
| `currency` | `currency` | `models.CharField(max_length=settings.DEFAULT_CURRENCY_CODE_LENGTH)` | 非空 | — | — |
| `min_spent_amount` | `min_spent_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | — | — | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`voucher_id`、`"channel"),`。

关联字段（不建列）：

- `discount`（MoneyField，组合列 `"discount_value"` + `"currency"`，不建列）
- `min_spent`（MoneyField，组合列 `"min_spent_amount"` + `"currency"`，不建列）

## discount_vouchercustomer

来源：`saleor/discount/models.py:312-326`（模型 `VoucherCustomer`），3 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `voucher_code_id` | `voucher_code` | `models.ForeignKey` | 非空；外键 → `discount_vouchercode.id`（CASCADE） | `vouchercustomer_voucher_code_idx` | — |
| `customer_email` | `customer_email` | `models.EmailField` | 非空 | — | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`voucher_code_id`、`"customer_email"),`。
- 索引 `vouchercustomer_voucher_code_idx`（B-tree）：`voucher_code_id`。

## discount_vouchertranslation

来源：`saleor/discount/models.py:329-343`（模型 `VoucherTranslation`），4 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `language_code` | `language_code` | `models.CharField(max_length=35)` | 非空 | — | — |
| `voucher_id` | `voucher` | `models.ForeignKey` | 非空；外键 → `discount_voucher.id`（CASCADE） | `discount_vouchertranslation_voucher_id_288246a9`（Django 自动建） | — |
| `name` | `name` | `models.CharField(max_length=255)` | — | — | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`language_code`、`"voucher"),`。

## discount_promotion

来源：`saleor/discount/models.py:363-403`（模型 `Promotion`），13 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `private_metadata` | `private_metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | — | — |
| `metadata` | `metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | — | — |
| `external_reference` | `external_reference` | `models.CharField(max_length=250)` | 唯一 | — | — |
| `id` | `id` | `models.UUIDField` | 主键；默认 `uuid4` | — | — |
| `name` | `name` | `models.CharField(max_length=255)` | 非空 | — | — |
| `type` | `type` | `models.CharField(max_length=255, choices=PromotionType.CHOICES)` | 非空；默认 `PromotionType.CATALOGUE` | — | — |
| `description` | `description` | `models.SanitizedJSONField` | — | — | — |
| `old_sale_id` | `old_sale_id` | `models.IntegerField` | 唯一 | — | — |
| `start_date` | `start_date` | `models.DateTimeField` | 非空；默认 `timezone.now` | `start_date_idx` | — |
| `end_date` | `end_date` | `models.DateTimeField` | — | `end_date_idx` | — |
| `created_at` | `created_at` | `models.DateTimeField` | 非空；记录创建时间（auto_now_add） | `discount_promotion_created_at_8775e81a`（Django 自动建） | — |
| `updated_at` | `updated_at` | `models.DateTimeField` | 非空；每次保存写入当前时间（auto_now） | `discount_promotion_updated_at_680bf304`（Django 自动建） | — |
| `last_notification_scheduled_at` | `last_notification_scheduled_at` | `models.DateTimeField` | — | — | — |

索引明细：

- 索引 `start_date_idx`（B-tree）：`start_date`。
- 索引 `end_date_idx`（B-tree）：`end_date`。

## discount_promotionrule

来源：`saleor/discount/models.py:423-482`（模型 `PromotionRule`），11 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.UUIDField` | 主键；默认 `uuid4` | — | — |
| `name` | `name` | `models.CharField(max_length=255)` | — | — | — |
| `description` | `description` | `models.SanitizedJSONField` | — | — | — |
| `promotion_id` | `promotion` | `models.ForeignKey` | 非空；外键 → `discount_promotion.id`（CASCADE） | `discount_promotionrule_promotion_id_6deaa086`（Django 自动建） | — |
| `catalogue_predicate` | `catalogue_predicate` | `models.JSONField` | 非空；默认 `dict` | — | — |
| `order_predicate` | `order_predicate` | `models.JSONField` | 非空；默认 `dict` | — | — |
| `reward_value_type` | `reward_value_type` | `models.CharField(max_length=255, choices=RewardValueType.CHOICES)` | — | — | — |
| `reward_value` | `reward_value` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | — | — | — |
| `reward_type` | `reward_type` | `models.CharField(max_length=255, choices=RewardType.CHOICES)` | — | — | — |
| `old_channel_listing_id` | `old_channel_listing_id` | `models.IntegerField` | 唯一 | — | — |
| `variants_dirty` | `variants_dirty` | `models.BooleanField` | 非空；默认 `False` | — | — |

关联字段（不建列）：

- `channels` → `channel_channel`，自动中间表 `discount_promotionrule_channels`（`promotionrule_id`、`channel_id`）
- `variants` → `product_productvariant`，through `discount_promotionrule_variants`
- `gifts` → `product_productvariant`，自动中间表 `discount_promotionrule_gifts`（`promotionrule_id`、`productvariant_id`）

## discount_promotionrule_variants

来源：`saleor/discount/models.py:485-494`（模型 `PromotionRule_Variants`），3 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField` | 主键；自增 | — | — |
| `promotionrule_id` | `promotionrule` | `models.ForeignKey` | 非空；外键 → `discount_promotionrule.id`（CASCADE） | `discount_promotionrule_variants_promotionrule_id_d16c1004`（Django 自动建） | — |
| `productvariant_id` | `productvariant` | `models.ForeignKey` | 非空；外键 → `product_productvariant.id`（CASCADE） | `discount_promotionrule_variants_productvariant_id_e715ba55`（Django 自动建） | — |

## discount_promotionevent

来源：`saleor/discount/models.py:669-693`（模型 `PromotionEvent`），7 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.UUIDField` | 主键；默认 `uuid4` | — | — |
| `date` | `date` | `models.DateTimeField` | 非空；记录创建时间（auto_now_add） | `discount_promotionevent_date_37b2d832`（Django 自动建） | — |
| `type` | `type` | `models.CharField(max_length=255, choices=PromotionEvents.CHOICES)` | 非空 | — | — |
| `parameters` | `parameters` | `models.JSONField` | 非空；默认 `dict` | — | — |
| `user_id` | `user` | `models.ForeignKey` | 外键 → `account_user.id`（SET_NULL） | `discount_promotionevent_user_id_935d264f`（Django 自动建） | — |
| `app_id` | `app` | `models.ForeignKey` | 外键 → `app_app.id`（SET_NULL） | `discount_promotionevent_app_id_bf6964c4`（Django 自动建） | — |
| `promotion_id` | `promotion` | `models.ForeignKey` | 非空；外键 → `discount_promotion.id`（CASCADE） | `discount_promotionevent_promotion_id_df51584a`（Django 自动建） | — |

## discount_promotiontranslation

来源：`saleor/discount/models.py:406-420`（模型 `PromotionTranslation`），5 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `language_code` | `language_code` | `models.CharField(max_length=35)` | 非空 | — | — |
| `name` | `name` | `models.CharField(max_length=255)` | — | — | — |
| `description` | `description` | `models.SanitizedJSONField` | — | — | — |
| `promotion_id` | `promotion` | `models.ForeignKey` | 非空；外键 → `discount_promotion.id`（CASCADE） | `discount_promotiontranslation_promotion_id_bc72ea07`（Django 自动建） | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`language_code`、`"promotion"),`。

## discount_promotionruletranslation

来源：`saleor/discount/models.py:497-511`（模型 `PromotionRuleTranslation`），5 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `language_code` | `language_code` | `models.CharField(max_length=35)` | 非空 | — | — |
| `name` | `name` | `models.CharField(max_length=255)` | — | — | — |
| `description` | `description` | `models.SanitizedJSONField` | — | — | — |
| `promotion_rule_id` | `promotion_rule` | `models.ForeignKey` | 非空；外键 → `discount_promotionrule.id`（CASCADE） | `discount_promotionruletranslation_promotion_rule_id_e2ab38d7`（Django 自动建） | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`language_code`、`"promotion_rule"),`。

## discount_orderdiscount

来源：`saleor/discount/models.py:563-582`（模型 `OrderDiscount`），15 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.UUIDField` | 主键；默认 `uuid4` | — | — |
| `created_at` | `created_at` | `models.DateTimeField` | 非空；记录创建时间（auto_now_add） | `discount_orderdiscount_created_at_8ee20efc`（Django 自动建） | — |
| `type` | `type` | `models.CharField(max_length=64, choices=DiscountType.CHOICES)` | 非空；默认 `DiscountType.MANUAL` | — | — |
| `value_type` | `value_type` | `models.CharField(max_length=10, choices=DiscountValueType.CHOICES)` | 非空；默认 `DiscountValueType.FIXED` | — | — |
| `value` | `value` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal("0.0")` | — | — |
| `amount_value` | `amount_value` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal("0.0")` | — | — |
| `currency` | `currency` | `models.CharField(max_length=settings.DEFAULT_CURRENCY_CODE_LENGTH)` | 非空 | — | — |
| `name` | `name` | `models.CharField(max_length=255)` | — | `discount_or_name_d16858_gin`（复合，GIN）（名字取自迁移文件里 Django 冻结的生成名） | — |
| `translated_name` | `translated_name` | `models.CharField(max_length=255)` | — | `discount_or_name_d16858_gin`（复合，GIN）（名字取自迁移文件里 Django 冻结的生成名） | — |
| `reason` | `reason` | `models.TextField` | — | — | — |
| `promotion_rule_id` | `promotion_rule` | `models.ForeignKey` | 外键 → `discount_promotionrule.id`（SET_NULL） | `orderdiscount_promotion_rule_idx` | — |
| `voucher_id` | `voucher` | `models.ForeignKey` | 外键 → `discount_voucher.id`（SET_NULL） | `discount_orderdiscount_voucher_id_10f0a1db`（Django 自动建） | — |
| `voucher_code` | `voucher_code` | `models.CharField(max_length=255)` | — | `orderdiscount_voucher_code_idx`（GIN） | — |
| `order_id` | `order` | `models.ForeignKey` | 外键 → `order_order.id`（CASCADE） | `discount_orderdiscount_order_id_fcff1737`（Django 自动建） | — |
| `old_id` | `old_id` | `models.PositiveIntegerField` | 唯一 | — | — |

索引明细：

- 索引 `orderdiscount_promotion_rule_idx`（B-tree）：`promotion_rule_id`。
- 索引 `discount_or_name_d16858_gin`（GIN）（名字取自迁移文件里 Django 冻结的生成名）：`name`、`translated_name`。
- 索引 `orderdiscount_voucher_code_idx`（GIN）：`voucher_code`。

关联字段（不建列）：

- `amount`（MoneyField，组合列 `"amount_value"` + `"currency"`，不建列）

## discount_orderlinediscount

来源：`saleor/discount/models.py:585-614`（模型 `OrderLineDiscount`），15 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.UUIDField` | 主键；默认 `uuid4` | — | — |
| `created_at` | `created_at` | `models.DateTimeField` | 非空；记录创建时间（auto_now_add） | `discount_orderlinediscount_created_at_acd29d5a`（Django 自动建） | — |
| `type` | `type` | `models.CharField(max_length=64, choices=DiscountType.CHOICES)` | 非空；默认 `DiscountType.MANUAL` | — | — |
| `value_type` | `value_type` | `models.CharField(max_length=10, choices=DiscountValueType.CHOICES)` | 非空；默认 `DiscountValueType.FIXED` | — | — |
| `value` | `value` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal("0.0")` | — | — |
| `amount_value` | `amount_value` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal("0.0")` | — | — |
| `currency` | `currency` | `models.CharField(max_length=settings.DEFAULT_CURRENCY_CODE_LENGTH)` | 非空 | — | — |
| `name` | `name` | `models.CharField(max_length=255)` | — | — | — |
| `translated_name` | `translated_name` | `models.CharField(max_length=255)` | — | — | — |
| `reason` | `reason` | `models.TextField` | — | — | — |
| `promotion_rule_id` | `promotion_rule` | `models.ForeignKey` | 外键 → `discount_promotionrule.id`（SET_NULL） | `orderlinedisc_promotion_rule_idx` | — |
| `voucher_id` | `voucher` | `models.ForeignKey` | 外键 → `discount_voucher.id`（SET_NULL） | `discount_orderlinediscount_voucher_id_07e8fb8a`（Django 自动建） | — |
| `voucher_code` | `voucher_code` | `models.CharField(max_length=255)` | — | `orderlinedisc_voucher_code_idx`（GIN） | — |
| `line_id` | `line` | `models.ForeignKey` | 外键 → `order_orderline.id`（CASCADE） | `discount_orderlinediscount_line_id_045244c7`（Django 自动建） | — |
| `unique_type` | `unique_type` | `models.CharField(max_length=64, choices=DiscountType.CHOICES)` | — | — | — |

索引明细：

- 唯一约束 `unique_orderline_discount_type`：`line_id`、`unique_type`。
- 索引 `orderlinedisc_promotion_rule_idx`（B-tree）：`promotion_rule_id`。
- 索引 `orderlinedisc_voucher_code_idx`（GIN）：`voucher_code`。

关联字段（不建列）：

- `amount`（MoneyField，组合列 `"amount_value"` + `"currency"`，不建列）

## 来源

- [1] [oss] saleor/saleor（BSD-3-Clause）commit `f2f4d44` 的 `saleor/<app>/models.py` 与 `saleor/attribute/models/`（schema 按 Django app 分包）：各表的「来源」行给出模型类所在的文件与行号。表名、列名、索引与约束名的派生规则移植自 Saleor 固定的 Django 5.2（`django/db/models/options.py`、`django/db/models/fields/related.py`、`django/db/models/indexes.py`、`django/db/backends/base/schema.py`、`django/db/backends/utils.py` 的 names_digest），django-mptt 与 django_celery_beat 的派生列按其源码和本项目迁移记录（`saleor/<app>/migrations/`）核对。
