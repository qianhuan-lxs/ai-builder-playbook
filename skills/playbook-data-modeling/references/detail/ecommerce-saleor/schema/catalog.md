# Saleor 表结构：商品目录

> 表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/ecommerce-saleor.mjs` 从源码提取，不做概括。 [1]

> 基线：saleor/saleor @ `f2f4d44`（BSD-3-Clause，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 17 张表。读法与取舍见 [catalog-attributes](../catalog-attributes.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`（`db_column=` 可覆盖），其余列与字段同名。小节标题与全景「表」列都是数据库表名 `app_模型类名小写`（本项目没有 `Meta.db_table` 覆盖；多表继承的 `CustomPeriodicTask` 是自己的表 `schedulers_customperiodictask`，父表字段不复制）；模型类名见「来源」行与全景「用途」列。
- **Django 字段**：模型类里的字段名。继承自抽象基类的列按 bases 声明顺序排在自有列之前（`ModelWithMetadata` 的两列 metadata、`SortableModel` 的 sort_order、`Job`、`PublishableModel`、`ModelWithExternalReference`、`SeoModel`、`Translation`、`BaseDiscount`、django.contrib.auth 的 `AbstractBaseUser`/`PermissionsMixin`）；django-mptt 在类构造完成后追加 `lft`/`rght`/`tree_id`/`level` 四列，排在最后；多表继承只贡献父链列（如 `CustomPeriodicTask.periodictask_ptr_id`）。
- **字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、max_digits、decimal_places、choices、ArrayField 的 base_field/size、MeasurementField 的度量类与 unit_choices）。主数据库 PostgreSQL 下列类型的映射（Django 5.2，`django/db/backends/postgresql/base.py`）：AutoField→integer、BigAutoField→bigint（均以 identity 列自增）、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、BigIntegerField/PositiveBigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、SlugField→varchar(max_length)、EmailField→varchar(254)、URLField→varchar(max_length)、TextField→text、UUIDField→uuid、JSONField/SanitizedJSONField→jsonb、DateTimeField→timestamp with time zone、DateField→date、DurationField→interval、DecimalField→numeric(max_digits, decimal_places)、FloatField 与 MeasurementField（django-measurement 3.2.4，FloatField 子类，按度量标准单位存值）→double precision、ArrayField（django.contrib.postgres）→按 base_field 的数组类型、SearchVectorField→tsvector、CountryField（django-countries）→varchar(max_length)，单国默认 max_length=2，`multiple=True` 的多国字段是逗号分隔的 varchar（如 ShippingZone.countries 的 max_length=749）、ImageField/FileField→varchar(100)、GenericIPAddressField→inet、PossiblePhoneNumberField（django-phonenumber-field 的 PhoneNumberField 子类）→varchar(128)；外键列的类型随目标表的主键。
- **约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now`/`auto_now_add` 的列由 Django 在保存时写入。字段上的 `help_text` 进「说明」列。
- **索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`，抽象基类里的 `%(class)s` 占位按模型类名小写展开（如 `product_p_meta_idx`）；外键默认带单列索引，字段级 `db_index=True` 亦然，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`（摘要 names_digest 是对表名、列名依次拼接做 MD5 取前缀，已用本项目迁移 RunSQL 里记录的 6 个旧索引名核对）；没写 name 的 `Meta.indexes` 的名字以迁移文件里冻结的生成名为准，找不到才退回 5.2 的公式；`unique_together` 是无名的唯一约束。复合、带条件、表达式索引与 opclasses 在「索引明细」展开。

## product_product

来源：`saleor/product/models.py:183-278`（模型 `Product`），21 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `seo_title` | `seo_title` | `models.CharField(max_length=70)` | — | — | — |
| `seo_description` | `seo_description` | `models.CharField(max_length=300)` | — | — | — |
| `private_metadata` | `private_metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `product_p_meta_idx`（GIN） | — |
| `metadata` | `metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `product_meta_idx`（GIN） | — |
| `external_reference` | `external_reference` | `models.CharField(max_length=250)` | 唯一 | — | — |
| `product_type_id` | `product_type` | `models.ForeignKey` | 非空；外键 → `product_producttype.id`（CASCADE） | `product_product_product_type_id_4bfbbfda`（Django 自动建） | — |
| `name` | `name` | `models.CharField(max_length=250)` | 非空 | `product_gin`（复合，GIN） | — |
| `slug` | `slug` | `models.SlugField(max_length=255)` | 非空；唯一 | `product_gin`（复合，GIN） `product_pro_categor_8de99d_idx`（复合）（名字取自迁移文件里 Django 冻结的生成名） | — |
| `description` | `description` | `models.SanitizedJSONField` | — | — | — |
| `description_plaintext` | `description_plaintext` | `models.TextField` | 非空 | — | — |
| `search_document` | `search_document` | `models.TextField` | 非空；默认 `""` | `product_search_gin`（GIN） | — |
| `search_vector` | `search_vector` | `models.SearchVectorField` | — | `product_tsearch`（GIN） | — |
| `search_index_dirty` | `search_index_dirty` | `models.BooleanField` | 非空；默认 `False` | `product_product_search_index_dirty_724d006b`（Django 自动建） | — |
| `category_id` | `category` | `models.ForeignKey` | 外键 → `product_category.id`（SET_NULL） | `product_product_category_id_0c725779`（Django 自动建） `product_pro_categor_8de99d_idx`（复合）（名字取自迁移文件里 Django 冻结的生成名） | — |
| `created_at` | `created_at` | `models.DateTimeField` | 非空；记录创建时间（auto_now_add） | `product_product_created_at_dd66e55b`（Django 自动建） | — |
| `updated_at` | `updated_at` | `models.DateTimeField` | 非空；每次保存写入当前时间（auto_now） | `product_product_updated_at_0eb084a6`（Django 自动建） | — |
| `weight` | `weight` | `models.MeasurementField(unit_choices=WeightUnits.CHOICES, measurement=Weight)` | — | — | — |
| `default_variant_id` | `default_variant` | `models.OneToOneField` | 唯一；外键 → `product_productvariant.id`（SET_NULL） | — | — |
| `rating` | `rating` | `models.FloatField` | — | — | — |
| `tax_class_id` | `tax_class` | `models.ForeignKey` | 外键 → `tax_taxclass.id`（SET_NULL） | `product_product_tax_class_id_a0476487`（Django 自动建） | — |

索引明细：

- 索引 `product_search_gin`（GIN）；opclasses=["gin_trgm_ops"]：`search_document`。
- 索引 `product_tsearch`（GIN）：`search_vector`。
- 索引 `product_gin`（GIN）；opclasses=["gin_trgm_ops"] * 2：`name`、`slug`。
- 索引 `product_pro_categor_8de99d_idx`（名字取自迁移文件里 Django 冻结的生成名）：`category_id`、`slug`。
- 索引 `product_p_meta_idx`（GIN）：`private_metadata`。
- 索引 `product_meta_idx`（GIN）：`metadata`。

## product_producttype

来源：`saleor/product/models.py:134-180`（模型 `ProductType`），10 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `private_metadata` | `private_metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `producttype_p_meta_idx`（GIN） | — |
| `metadata` | `metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `producttype_meta_idx`（GIN） | — |
| `name` | `name` | `models.CharField(max_length=250)` | 非空 | `product_type_search_gin`（复合，GIN） | — |
| `slug` | `slug` | `models.SlugField(max_length=255)` | 非空；唯一 | `product_type_search_gin`（复合，GIN） | — |
| `kind` | `kind` | `models.CharField(max_length=32, choices=ProductTypeKind.CHOICES)` | 非空 | — | — |
| `is_shipping_required` | `is_shipping_required` | `models.BooleanField` | 非空；默认 `True` | — | — |
| `weight` | `weight` | `models.MeasurementField(unit_choices=WeightUnits.CHOICES, measurement=Weight)` | 非空；默认 `zero_weight` | — | — |
| `tax_class_id` | `tax_class` | `models.ForeignKey` | 外键 → `tax_taxclass.id`（SET_NULL） | `product_producttype_tax_class_id_cc83fe88`（Django 自动建） | — |
| `has_variants` | `has_variants` | `models.BooleanField` | 非空；默认 `True` | — | — |

索引明细：

- 索引 `producttype_p_meta_idx`（GIN）：`private_metadata`。
- 索引 `producttype_meta_idx`（GIN）：`metadata`。
- 索引 `product_type_search_gin`（GIN）；opclasses=["gin_trgm_ops"] * 2：`name`、`slug`。

## product_productvariant

来源：`saleor/product/models.py:362-466`（模型 `ProductVariant`），16 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `sort_order` | `sort_order` | `models.IntegerField` | — | `product_productvariant_sort_order_d4acf89b`（Django 自动建） | — |
| `private_metadata` | `private_metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `productvariant_p_meta_idx`（GIN） | — |
| `metadata` | `metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `productvariant_meta_idx`（GIN） | — |
| `external_reference` | `external_reference` | `models.CharField(max_length=250)` | 唯一 | — | — |
| `sku` | `sku` | `models.CharField(max_length=255)` | 唯一 | `variant_gin`（复合，GIN） | — |
| `name` | `name` | `models.CharField(max_length=255)` | 非空 | `variant_gin`（复合，GIN） | — |
| `product_id` | `product` | `models.ForeignKey` | 非空；外键 → `product_product.id`（CASCADE） | `product_productvariant_product_id_43c5a310`（Django 自动建） | — |
| `track_inventory` | `track_inventory` | `models.BooleanField` | 非空；默认 `True` | — | — |
| `is_preorder` | `is_preorder` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `preorder_end_date` | `preorder_end_date` | `models.DateTimeField` | — | — | — |
| `preorder_global_threshold` | `preorder_global_threshold` | `models.IntegerField` | — | — | — |
| `quantity_limit_per_customer` | `quantity_limit_per_customer` | `models.IntegerField` | — | — | — |
| `created_at` | `created_at` | `models.DateTimeField` | 非空；记录创建时间（auto_now_add） | `product_productvariant_created_at_3a563549`（Django 自动建） | — |
| `updated_at` | `updated_at` | `models.DateTimeField` | 非空；每次保存写入当前时间（auto_now） | `product_productvariant_updated_at_4ed8c13c`（Django 自动建） | — |
| `weight` | `weight` | `models.MeasurementField(unit_choices=WeightUnits.CHOICES, measurement=Weight)` | — | — | — |

索引明细：

- 索引 `productvariant_p_meta_idx`（GIN）：`private_metadata`。
- 索引 `productvariant_meta_idx`（GIN）：`metadata`。
- 索引 `variant_gin`（GIN）；opclasses=["gin_trgm_ops"] * 2：`name`、`sku`。

关联字段（不建列）：

- `media` → `product_productmedia`，through `product_variantmedia`

## product_productchannellisting

来源：`saleor/product/models.py:318-359`（模型 `ProductChannelListing`），10 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `published_at` | `published_at` | `models.DateTimeField` | — | `product_pro_publish_a3c049_idx`（名字取自迁移文件里 Django 冻结的生成名） | — |
| `is_published` | `is_published` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `product_id` | `product` | `models.ForeignKey` | 非空；外键 → `product_product.id`（CASCADE） | `product_productchannellisting_product_id_7838c7a9`（Django 自动建） | — |
| `channel_id` | `channel` | `models.ForeignKey` | 非空；外键 → `channel_channel.id`（CASCADE） | `product_productchannellisting_channel_id_f8b52350`（Django 自动建） | — |
| `visible_in_listings` | `visible_in_listings` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `available_for_purchase_at` | `available_for_purchase_at` | `models.DateTimeField` | — | — | — |
| `currency` | `currency` | `models.CharField(max_length=settings.DEFAULT_CURRENCY_CODE_LENGTH)` | 非空 | — | — |
| `discounted_price_amount` | `discounted_price_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | — | `product_pro_discoun_3145f3_btree`（名字取自迁移文件里 Django 冻结的生成名） | — |
| `discounted_price_dirty` | `discounted_price_dirty` | `models.BooleanField` | 非空；默认 `False` | — | — |

索引明细：

- 索引 `product_pro_publish_a3c049_idx`（名字取自迁移文件里 Django 冻结的生成名）：`published_at`。
- 索引 `product_pro_discoun_3145f3_btree`（B-tree）（名字取自迁移文件里 Django 冻结的生成名）：`discounted_price_amount`。

关联字段（不建列）：

- `discounted_price`（MoneyField，组合列 `"discounted_price_amount"` + `"currency"`，不建列）

## product_productvariantchannellisting

来源：`saleor/product/models.py:492-570`（模型 `ProductVariantChannelListing`），10 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `variant_id` | `variant` | `models.ForeignKey` | 非空；外键 → `product_productvariant.id`（CASCADE） | `product_productvariantchannellisting_variant_id_f8e7abba`（Django 自动建） | — |
| `channel_id` | `channel` | `models.ForeignKey` | 非空；外键 → `channel_channel.id`（CASCADE） | `product_productvariantchannellisting_channel_id_23e849ed`（Django 自动建） `product_pro_price_a_fb6bd3_gin`（复合，GIN）（名字取自迁移文件里 Django 冻结的生成名） | — |
| `currency` | `currency` | `models.CharField(max_length=settings.DEFAULT_CURRENCY_CODE_LENGTH)` | 非空 | — | — |
| `price_amount` | `price_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | — | `product_pro_price_a_fb6bd3_gin`（复合，GIN）（名字取自迁移文件里 Django 冻结的生成名） | — |
| `cost_price_amount` | `cost_price_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | — | — | — |
| `prior_price_amount` | `prior_price_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | — | — | — |
| `discounted_price_amount` | `discounted_price_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | — | — | — |
| `preorder_quantity_threshold` | `preorder_quantity_threshold` | `models.IntegerField` | — | — | — |
| `is_available_for_purchase` | `is_available_for_purchase` | `models.BooleanField` | 非空；默认 `True`；默认 `True`（数据库层默认） | — | — |

索引明细：

- 索引 `product_pro_price_a_fb6bd3_gin`（GIN）（名字取自迁移文件里 Django 冻结的生成名）：`price_amount`、`channel_id`。

关联字段（不建列）：

- `price`（MoneyField，组合列 `"price_amount"` + `"currency"`，不建列）
- `cost_price`（MoneyField，组合列 `"cost_price_amount"` + `"currency"`，不建列）
- `prior_price`（MoneyField，组合列 `"prior_price_amount"` + `"currency"`，不建列）
- `discounted_price`（MoneyField，组合列 `"discounted_price_amount"` + `"currency"`，不建列）
- `promotion_rules` → `discount_promotionrule`，through `product_variantchannellistingpromotionrule`

## product_variantchannellistingpromotionrule

来源：`saleor/product/models.py:573-595`（模型 `VariantChannelListingPromotionRule`），5 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `variant_channel_listing_id` | `variant_channel_listing` | `models.ForeignKey` | 非空；外键 → `product_productvariantchannellisting.id`（CASCADE） | `product_variantchannellistingpromotionrule_variant_cha_44695f64`（Django 自动建） | — |
| `promotion_rule_id` | `promotion_rule` | `models.ForeignKey` | 非空；外键 → `discount_promotionrule.id`（CASCADE） | `product_variantchannellistingpromotionrule_promotion_r_a0e51add`（Django 自动建） | — |
| `discount_amount` | `discount_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal("0.0")` | — | — |
| `currency` | `currency` | `models.CharField(max_length=settings.DEFAULT_CURRENCY_CODE_LENGTH)` | 非空 | — | — |

关联字段（不建列）：

- `discount`（MoneyField，组合列 `"discount_amount"` + `"currency"`，不建列）

## product_category

来源：`saleor/product/models.py:57-90`（模型 `Category`），19 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `private_metadata` | `private_metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `category_p_meta_idx`（GIN） | — |
| `metadata` | `metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `category_meta_idx`（GIN） | — |
| `seo_title` | `seo_title` | `models.CharField(max_length=70)` | — | — | — |
| `seo_description` | `seo_description` | `models.CharField(max_length=300)` | — | — | — |
| `external_reference` | `external_reference` | `models.CharField(max_length=250)` | 唯一 | — | — |
| `name` | `name` | `models.CharField(max_length=250)` | 非空 | `category_search_name_slug_gin`（复合，GIN） | — |
| `slug` | `slug` | `models.SlugField(max_length=255)` | 非空；唯一 | `category_search_name_slug_gin`（复合，GIN） | — |
| `description` | `description` | `models.SanitizedJSONField` | — | — | — |
| `full_description` | `full_description` | `models.SanitizedJSONField` | — | — | — |
| `description_plaintext` | `description_plaintext` | `models.TextField` | 非空 | `category_search_name_slug_gin`（复合，GIN） | — |
| `updated_at` | `updated_at` | `models.DateTimeField` | 每次保存写入当前时间（auto_now） | `updated_at_idx` | — |
| `parent_id` | `parent` | `models.ForeignKey` | 外键 → `product_category.id`（CASCADE） | `product_category_parent_id_f6860923`（Django 自动建） | — |
| `background_image` | `background_image` | `models.ImageField` | — | — | — |
| `background_image_alt` | `background_image_alt` | `models.CharField(max_length=128)` | 非空 | — | — |
| `lft` | `lft` | `models.PositiveIntegerField` | 非空 | `product_category_lft_3708054f`（Django 自动建） | — |
| `rght` | `rght` | `models.PositiveIntegerField` | 非空 | `product_category_rght_fcbf9e79`（Django 自动建） | — |
| `tree_id` | `tree_id` | `models.PositiveIntegerField` | 非空 | `product_category_tree_id_f3c46461`（Django 自动建） | — |
| `level` | `level` | `models.PositiveIntegerField` | 非空 | `product_category_level_b59332d3`（Django 自动建） | — |

索引明细：

- 索引 `category_p_meta_idx`（GIN）：`private_metadata`。
- 索引 `category_meta_idx`（GIN）：`metadata`。
- 索引 `category_search_name_slug_gin`（GIN）；opclasses=["gin_trgm_ops"] * 3：`name`、`slug`、`description_plaintext`。
- 索引 `updated_at_idx`（B-tree）：`updated_at`。

## product_categorytranslation

来源：`saleor/product/models.py:93-131`（模型 `CategoryTranslation`），9 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `language_code` | `language_code` | `models.CharField(max_length=35)` | 非空 | — | — |
| `seo_title` | `seo_title` | `models.CharField(max_length=70)` | — | — | — |
| `seo_description` | `seo_description` | `models.CharField(max_length=300)` | — | — | — |
| `slug` | `slug` | `models.SlugField(max_length=255)` | — | — | — |
| `category_id` | `category` | `models.ForeignKey` | 非空；外键 → `product_category.id`（CASCADE） | `product_categorytranslation_category_id_aa8d0917`（Django 自动建） | — |
| `name` | `name` | `models.CharField(max_length=128)` | — | — | — |
| `description` | `description` | `models.SanitizedJSONField` | — | — | — |
| `full_description` | `full_description` | `models.SanitizedJSONField` | — | — | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`language_code`、`"category"),`。
- 唯一约束 `uniq_lang_slug_categorytransl`：`language_code`、`slug`。

## product_collection

来源：`saleor/product/models.py:688-723`（模型 `Collection`），12 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `seo_title` | `seo_title` | `models.CharField(max_length=70)` | — | — | — |
| `seo_description` | `seo_description` | `models.CharField(max_length=300)` | — | — | — |
| `private_metadata` | `private_metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `collection_p_meta_idx`（GIN） | — |
| `metadata` | `metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `collection_meta_idx`（GIN） | — |
| `external_reference` | `external_reference` | `models.CharField(max_length=250)` | 唯一 | — | — |
| `name` | `name` | `models.CharField(max_length=250)` | 非空 | `collection_search_gin`（复合，GIN） | — |
| `slug` | `slug` | `models.SlugField(max_length=255)` | 非空；唯一 | `collection_search_gin`（复合，GIN） | — |
| `background_image` | `background_image` | `models.ImageField` | — | — | — |
| `background_image_alt` | `background_image_alt` | `models.CharField(max_length=128)` | 非空 | — | — |
| `description` | `description` | `models.SanitizedJSONField` | — | — | — |
| `full_description` | `full_description` | `models.SanitizedJSONField` | — | — | — |

索引明细：

- 索引 `collection_p_meta_idx`（GIN）：`private_metadata`。
- 索引 `collection_meta_idx`（GIN）：`metadata`。
- 索引 `collection_search_gin`（GIN）；opclasses=["gin_trgm_ops"] * 2：`name`、`slug`。

关联字段（不建列）：

- `products` → `product_product`，through `product_collectionproduct`

## product_collectionchannellisting

来源：`saleor/product/models.py:726-744`（模型 `CollectionChannelListing`），5 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `published_at` | `published_at` | `models.DateTimeField` | — | — | — |
| `is_published` | `is_published` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `collection_id` | `collection` | `models.ForeignKey` | 非空；外键 → `product_collection.id`（CASCADE） | `product_collectionchannellisting_collection_id_2ce1b16b`（Django 自动建） | — |
| `channel_id` | `channel` | `models.ForeignKey` | 非空；外键 → `channel_channel.id`（CASCADE） | `product_collectionchannellisting_channel_id_5e167702`（Django 自动建） | — |

## product_collectionproduct

来源：`saleor/product/models.py:673-685`（模型 `CollectionProduct`），4 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `sort_order` | `sort_order` | `models.IntegerField` | — | `product_collectionproduct_sort_order_5e7b55bb`（Django 自动建） | — |
| `collection_id` | `collection` | `models.ForeignKey` | 非空；外键 → `product_collection.id`（CASCADE） | `product_collectionproduct_collection_id_f07159b3`（Django 自动建） | — |
| `product_id` | `product` | `models.ForeignKey` | 非空；外键 → `product_product.id`（CASCADE） | `product_collectionproduct_product_id_2ac03f4e`（Django 自动建） | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`collection_id`、`"product"),`。

## product_collectiontranslation

来源：`saleor/product/models.py:747-785`（模型 `CollectionTranslation`），9 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `language_code` | `language_code` | `models.CharField(max_length=35)` | 非空 | — | — |
| `seo_title` | `seo_title` | `models.CharField(max_length=70)` | — | — | — |
| `seo_description` | `seo_description` | `models.CharField(max_length=300)` | — | — | — |
| `slug` | `slug` | `models.SlugField(max_length=255)` | — | — | — |
| `collection_id` | `collection` | `models.ForeignKey` | 非空；外键 → `product_collection.id`（CASCADE） | `product_collectiontranslation_collection_id_cfbbd453`（Django 自动建） | — |
| `name` | `name` | `models.CharField(max_length=128)` | — | — | — |
| `description` | `description` | `models.SanitizedJSONField` | — | — | — |
| `full_description` | `full_description` | `models.SanitizedJSONField` | — | — | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`language_code`、`"collection"),`。
- 唯一约束 `uniq_lang_slug_collectiontransl`：`language_code`、`slug`。

## product_productmedia

来源：`saleor/product/models.py:598-632`（模型 `ProductMedia`），12 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `sort_order` | `sort_order` | `models.IntegerField` | — | `product_productmedia_sort_order_d9f18acb`（Django 自动建） | — |
| `private_metadata` | `private_metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `productmedia_p_meta_idx`（GIN） | — |
| `metadata` | `metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `productmedia_meta_idx`（GIN） | — |
| `external_reference` | `external_reference` | `models.CharField(max_length=250)` | 唯一 | — | — |
| `product_id` | `product` | `models.ForeignKey` | 外键 → `product_product.id`（CASCADE） | `product_productmedia_product_id_b83ecd16`（Django 自动建） | — |
| `image` | `image` | `models.ImageField` | — | — | — |
| `alt` | `alt` | `models.CharField(max_length=250)` | 非空 | — | — |
| `type` | `type` | `models.CharField(max_length=32, choices=ProductMediaTypes.CHOICES)` | 非空；默认 `ProductMediaTypes.IMAGE` | — | — |
| `external_url` | `external_url` | `models.CharField(max_length=MEDIA_URL_CHAR_LIMIT)` | — | — | — |
| `oembed_data` | `oembed_data` | `models.JSONField` | 非空；默认 `dict` | — | — |
| `to_remove` | `to_remove` | `models.BooleanField` | 非空；默认 `False` | — | — |

索引明细：

- 索引 `productmedia_p_meta_idx`（GIN）：`private_metadata`。
- 索引 `productmedia_meta_idx`（GIN）：`metadata`。

## product_productmediatranslation

来源：`saleor/product/models.py:635-658`（模型 `ProductMediaTranslation`），4 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `language_code` | `language_code` | `models.CharField(max_length=35)` | 非空 | — | — |
| `product_media_id` | `product_media` | `models.ForeignKey` | 非空；外键 → `product_productmedia.id`（CASCADE） | `product_productmediatranslation_product_media_id_9126a504`（Django 自动建） | — |
| `alt` | `alt` | `models.CharField(max_length=250)` | 非空 | — | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`language_code`、`"product_media"),`。

## product_producttranslation

来源：`saleor/product/models.py:281-315`（模型 `ProductTranslation`），8 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `language_code` | `language_code` | `models.CharField(max_length=35)` | 非空 | — | — |
| `seo_title` | `seo_title` | `models.CharField(max_length=70)` | — | — | — |
| `seo_description` | `seo_description` | `models.CharField(max_length=300)` | — | — | — |
| `slug` | `slug` | `models.SlugField(max_length=255)` | — | — | — |
| `product_id` | `product` | `models.ForeignKey` | 非空；外键 → `product_product.id`（CASCADE） | `product_producttranslation_product_id_2c2c7532`（Django 自动建） | — |
| `name` | `name` | `models.CharField(max_length=250)` | — | — | — |
| `description` | `description` | `models.SanitizedJSONField` | — | — | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`language_code`、`"product"),`。
- 唯一约束 `uniq_lang_slug_producttransl`：`language_code`、`slug`。

## product_productvarianttranslation

来源：`saleor/product/models.py:469-489`（模型 `ProductVariantTranslation`），4 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `language_code` | `language_code` | `models.CharField(max_length=35)` | 非空 | — | — |
| `product_variant_id` | `product_variant` | `models.ForeignKey` | 非空；外键 → `product_productvariant.id`（CASCADE） | `product_productvarianttranslation_product_variant_id_1b144a85`（Django 自动建） | — |
| `name` | `name` | `models.CharField(max_length=255)` | 非空 | — | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`language_code`、`"product_variant"),`。

## product_variantmedia

来源：`saleor/product/models.py:661-670`（模型 `VariantMedia`），3 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `variant_id` | `variant` | `models.ForeignKey` | 非空；外键 → `product_productvariant.id`（CASCADE） | `product_variantmedia_variant_id_2a29a589`（Django 自动建） | — |
| `media_id` | `media` | `models.ForeignKey` | 非空；外键 → `product_productmedia.id`（CASCADE） | `product_variantmedia_media_id_e94208c4`（Django 自动建） | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`variant_id`、`media_id`。

## 来源

- [1] [oss] saleor/saleor（BSD-3-Clause）commit `f2f4d44` 的 `saleor/<app>/models.py` 与 `saleor/attribute/models/`（schema 按 Django app 分包）：各表的「来源」行给出模型类所在的文件与行号。表名、列名、索引与约束名的派生规则移植自 Saleor 固定的 Django 5.2（`django/db/models/options.py`、`django/db/models/fields/related.py`、`django/db/models/indexes.py`、`django/db/backends/base/schema.py`、`django/db/backends/utils.py` 的 names_digest），django-mptt 与 django_celery_beat 的派生列按其源码和本项目迁移记录（`saleor/<app>/migrations/`）核对。
