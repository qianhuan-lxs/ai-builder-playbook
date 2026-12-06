# Saleor 表结构：属性

> 表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/ecommerce-saleor.mjs` 从源码提取，不做概括。 [1]

> 基线：saleor/saleor @ `f2f4d44`（BSD-3-Clause，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 13 张表。读法与取舍见 [catalog-attributes](../catalog-attributes.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`（`db_column=` 可覆盖），其余列与字段同名。小节标题与全景「表」列都是数据库表名 `app_模型类名小写`（本项目没有 `Meta.db_table` 覆盖；多表继承的 `CustomPeriodicTask` 是自己的表 `schedulers_customperiodictask`，父表字段不复制）；模型类名见「来源」行与全景「用途」列。
- **Django 字段**：模型类里的字段名。继承自抽象基类的列按 bases 声明顺序排在自有列之前（`ModelWithMetadata` 的两列 metadata、`SortableModel` 的 sort_order、`Job`、`PublishableModel`、`ModelWithExternalReference`、`SeoModel`、`Translation`、`BaseDiscount`、django.contrib.auth 的 `AbstractBaseUser`/`PermissionsMixin`）；django-mptt 在类构造完成后追加 `lft`/`rght`/`tree_id`/`level` 四列，排在最后；多表继承只贡献父链列（如 `CustomPeriodicTask.periodictask_ptr_id`）。
- **字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、max_digits、decimal_places、choices、ArrayField 的 base_field/size、MeasurementField 的度量类与 unit_choices）。主数据库 PostgreSQL 下列类型的映射（Django 5.2，`django/db/backends/postgresql/base.py`）：AutoField→integer、BigAutoField→bigint（均以 identity 列自增）、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、BigIntegerField/PositiveBigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、SlugField→varchar(max_length)、EmailField→varchar(254)、URLField→varchar(max_length)、TextField→text、UUIDField→uuid、JSONField/SanitizedJSONField→jsonb、DateTimeField→timestamp with time zone、DateField→date、DurationField→interval、DecimalField→numeric(max_digits, decimal_places)、FloatField 与 MeasurementField（django-measurement 3.2.4，FloatField 子类，按度量标准单位存值）→double precision、ArrayField（django.contrib.postgres）→按 base_field 的数组类型、SearchVectorField→tsvector、CountryField（django-countries）→varchar(max_length)，单国默认 max_length=2，`multiple=True` 的多国字段是逗号分隔的 varchar（如 ShippingZone.countries 的 max_length=749）、ImageField/FileField→varchar(100)、GenericIPAddressField→inet、PossiblePhoneNumberField（django-phonenumber-field 的 PhoneNumberField 子类）→varchar(128)；外键列的类型随目标表的主键。
- **约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now`/`auto_now_add` 的列由 Django 在保存时写入。字段上的 `help_text` 进「说明」列。
- **索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`，抽象基类里的 `%(class)s` 占位按模型类名小写展开（如 `product_p_meta_idx`）；外键默认带单列索引，字段级 `db_index=True` 亦然，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`（摘要 names_digest 是对表名、列名依次拼接做 MD5 取前缀，已用本项目迁移 RunSQL 里记录的 6 个旧索引名核对）；没写 name 的 `Meta.indexes` 的名字以迁移文件里冻结的生成名为准，找不到才退回 5.2 的公式；`unique_together` 是无名的唯一约束。复合、带条件、表达式索引与 opclasses 在「索引明细」展开。

## attribute_attribute

来源：`saleor/attribute/models/base.py:135-225`（模型 `Attribute`），14 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `private_metadata` | `private_metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `attribute_p_meta_idx`（GIN） | — |
| `metadata` | `metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `attribute_meta_idx`（GIN） | — |
| `external_reference` | `external_reference` | `models.CharField(max_length=250)` | 唯一 | — | — |
| `slug` | `slug` | `models.SlugField(max_length=250)` | 非空；唯一 | `attribute_gin`（复合，GIN） | — |
| `name` | `name` | `models.CharField(max_length=255)` | 非空 | `attribute_gin`（复合，GIN） | — |
| `type` | `type` | `models.CharField(max_length=50, choices=AttributeType.CHOICES)` | 非空 | `attribute_gin`（复合，GIN） | — |
| `input_type` | `input_type` | `models.CharField(max_length=50, choices=AttributeInputType.CHOICES)` | 非空；默认 `AttributeInputType.DROPDOWN` | `attribute_gin`（复合，GIN） | — |
| `entity_type` | `entity_type` | `models.CharField(max_length=50, choices=AttributeEntityType.CHOICES)` | — | `attribute_gin`（复合，GIN） | — |
| `unit` | `unit` | `models.CharField(max_length=100, choices=MeasurementUnits.CHOICES)` | — | `attribute_gin`（复合，GIN） | — |
| `value_required` | `value_required` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `is_variant_only` | `is_variant_only` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `visible_in_storefront` | `visible_in_storefront` | `models.BooleanField` | 非空；默认 `True` | — | — |
| `max_sort_order` | `max_sort_order` | `models.IntegerField` | — | — | — |

索引明细：

- 索引 `attribute_p_meta_idx`（GIN）：`private_metadata`。
- 索引 `attribute_meta_idx`（GIN）：`metadata`。
- 索引 `attribute_gin`（GIN）；opclasses=["gin_trgm_ops"] * 6：`slug`、`name`、`type`、`input_type`、`entity_type`、`unit`。

关联字段（不建列）：

- `reference_product_types` → `product_producttype`，自动中间表 `attribute_attribute_reference_product_types`（`attribute_id`、`producttype_id`）
- `reference_page_types` → `page_pagetype`，自动中间表 `attribute_attribute_reference_page_types`（`attribute_id`、`pagetype_id`）
- `product_types` → `product_producttype`，through `attribute_attributeproduct`
- `product_variant_types` → `product_producttype`，through `attribute_attributevariant`
- `page_types` → `page_pagetype`，through `attribute_attributepage`
- `customer_types` → `account_customertype`，through `attribute_attributecustomertype`

## attribute_attributevalue

来源：`saleor/attribute/models/base.py:386-521`（模型 `AttributeValue`），19 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `external_reference` | `external_reference` | `models.CharField(max_length=250)` | 唯一 | — | — |
| `name` | `name` | `models.CharField(max_length=250)` | 非空 | `attribute_search_gin`（复合，GIN） | — |
| `value` | `value` | `models.CharField(max_length=255)` | 非空；默认 `""` | — | — |
| `slug` | `slug` | `models.SlugField(max_length=255)` | 非空 | `attribute_search_gin`（复合，GIN） | — |
| `file_url` | `file_url` | `models.URLField` | — | — | — |
| `content_type` | `content_type` | `models.CharField(max_length=50)` | — | — | — |
| `attribute_id` | `attribute` | `models.ForeignKey` | 非空；外键 → `attribute_attribute.id`（CASCADE） | `attribute_attributevalue_attribute_id_b5bbd6ed`（Django 自动建） | — |
| `rich_text` | `rich_text` | `models.SanitizedJSONField` | — | — | — |
| `plain_text` | `plain_text` | `models.TextField` | — | — | — |
| `boolean` | `boolean` | `models.BooleanField` | — | — | — |
| `date_time` | `date_time` | `models.DateTimeField` | — | — | — |
| `numeric` | `numeric` | `models.FloatField` | — | `attribute_value_numeric_idx` | — |
| `reference_product_id` | `reference_product` | `models.ForeignKey` | 外键 → `product_product.id`（CASCADE） | `attribute_attributevalue_reference_product_id_43329b37`（Django 自动建） | — |
| `reference_variant_id` | `reference_variant` | `models.ForeignKey` | 外键 → `product_productvariant.id`（CASCADE） | `attribute_attributevalue_reference_variant_id_670c09ee`（Django 自动建） | — |
| `reference_collection_id` | `reference_collection` | `models.ForeignKey` | 外键 → `product_collection.id`（CASCADE） | `attribute_attributevalue_reference_collection_id_b2086c1e`（Django 自动建） | — |
| `reference_category_id` | `reference_category` | `models.ForeignKey` | 外键 → `product_category.id`（CASCADE） | `attribute_attributevalue_reference_category_id_2263240d`（Django 自动建） | — |
| `reference_page_id` | `reference_page` | `models.ForeignKey` | 外键 → `page_page.id`（CASCADE） | `attribute_attributevalue_reference_page_id_33727843`（Django 自动建） | — |
| `sort_order` | `sort_order` | `models.IntegerField` | — | `attribute_attributevalue_sort_order_3a836b61`（Django 自动建） | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`slug`、`attribute_id`。
- 索引 `attribute_search_gin`（GIN）；opclasses=["gin_trgm_ops"] * 2：`name`、`slug`。
- 索引 `attribute_value_numeric_idx`（B-tree）：`numeric`。

## attribute_attributeproduct

来源：`saleor/attribute/models/product.py:35-50`（模型 `AttributeProduct`），4 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `sort_order` | `sort_order` | `models.IntegerField` | — | `attribute_attributeproduct_sort_order_bb7aa6b3`（Django 自动建） | — |
| `attribute_id` | `attribute` | `models.ForeignKey` | 非空；外键 → `attribute_attribute.id`（CASCADE） | `attribute_attributeproduct_attribute_id_c072e366`（Django 自动建） | — |
| `product_type_id` | `product_type` | `models.ForeignKey` | 非空；外键 → `product_producttype.id`（CASCADE） | `attribute_attributeproduct_product_type_id_4e0cf3f7`（Django 自动建） | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`attribute_id`、`"product_type"),`。

## attribute_attributevariant

来源：`saleor/attribute/models/product_variant.py:55-78`（模型 `AttributeVariant`），5 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `sort_order` | `sort_order` | `models.IntegerField` | — | `attribute_attributevariant_sort_order_88b134c5`（Django 自动建） | — |
| `attribute_id` | `attribute` | `models.ForeignKey` | 非空；外键 → `attribute_attribute.id`（CASCADE） | `attribute_attributevariant_attribute_id_3914c8fc`（Django 自动建） | — |
| `product_type_id` | `product_type` | `models.ForeignKey` | 非空；外键 → `product_producttype.id`（CASCADE） | `attribute_attributevariant_product_type_id_20c6bed3`（Django 自动建） | — |
| `variant_selection` | `variant_selection` | `models.BooleanField` | 非空；默认 `False` | — | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`attribute_id`、`"product_type"),`。

关联字段（不建列）：

- `assigned_variants` → `product_productvariant`，through `attribute_assignedvariantattribute`

## attribute_attributepage

来源：`saleor/attribute/models/page.py:33-48`（模型 `AttributePage`），4 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `sort_order` | `sort_order` | `models.IntegerField` | — | `attribute_attributepage_sort_order_a6252487`（Django 自动建） | — |
| `attribute_id` | `attribute` | `models.ForeignKey` | 非空；外键 → `attribute_attribute.id`（CASCADE） | `attribute_attributepage_attribute_id_81997221`（Django 自动建） | — |
| `page_type_id` | `page_type` | `models.ForeignKey` | 非空；外键 → `page_pagetype.id`（CASCADE） | `attribute_attributepage_page_type_id_a4e41a5b`（Django 自动建） | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`attribute_id`、`"page_type"),`。

## attribute_attributecustomertype

来源：`saleor/attribute/models/customer.py:33-48`（模型 `AttributeCustomerType`），4 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `sort_order` | `sort_order` | `models.IntegerField` | — | `attribute_attributecustomertype_sort_order_9717b994`（Django 自动建） | — |
| `attribute_id` | `attribute` | `models.ForeignKey` | 非空；外键 → `attribute_attribute.id`（CASCADE） | `attribute_attributecustomertype_attribute_id_9807716a`（Django 自动建） | — |
| `customer_type_id` | `customer_type` | `models.ForeignKey` | 非空；外键 → `account_customertype.id`（CASCADE） | `attribute_attributecustomertype_customer_type_id_6a9d925b`（Django 自动建） | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`attribute_id`、`"customer_type"),`。

## attribute_assignedproductattributevalue

来源：`saleor/attribute/models/product.py:9-32`（模型 `AssignedProductAttributeValue`），4 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `sort_order` | `sort_order` | `models.IntegerField` | — | `attribute_assignedproductattributevalue_sort_order_3f6252d6`（Django 自动建） | — |
| `value_id` | `value` | `models.ForeignKey` | 非空；外键 → `attribute_attributevalue.id`（CASCADE） | `attribute_assignedproductattributevalue_value_id_9b9c0c68`（Django 自动建） | — |
| `product_id` | `product` | `models.ForeignKey` | 非空；外键 → `product_product.id`（CASCADE） | `assignedprodattrval_product_idx` | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`value_id`、`"product"),`。
- 索引 `assignedprodattrval_product_idx`（B-tree）：`product_id`。

## attribute_assignedvariantattribute

来源：`saleor/attribute/models/product_variant.py:35-52`（模型 `AssignedVariantAttribute`），3 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `variant_id` | `variant` | `models.ForeignKey` | 非空；外键 → `product_productvariant.id`（CASCADE） | `attribute_assignedvariantattribute_variant_id_a6f7b549`（Django 自动建） | — |
| `assignment_id` | `assignment` | `models.ForeignKey` | 非空；外键 → `attribute_attributevariant.id`（CASCADE） | `attribute_assignedvariantattribute_assignment_id_5b9e4c71`（Django 自动建） | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`variant_id`、`"assignment"),`。

关联字段（不建列）：

- `values` → `attribute_attributevalue`，through `attribute_assignedvariantattributevalue`

## attribute_assignedvariantattributevalue

来源：`saleor/attribute/models/product_variant.py:8-32`（模型 `AssignedVariantAttributeValue`），5 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `sort_order` | `sort_order` | `models.IntegerField` | — | `attribute_assignedvariantattributevalue_sort_order_3e207536`（Django 自动建） | — |
| `value_id` | `value` | `models.ForeignKey` | 非空；外键 → `attribute_attributevalue.id`（CASCADE） | `attribute_assignedvariantattributevalue_value_id_4bbdc9fa`（Django 自动建） | — |
| `assignment_id` | `assignment` | `models.ForeignKey` | 非空；外键 → `attribute_assignedvariantattribute.id`（CASCADE） | `attribute_assignedvariantattributevalue_assignment_id_040f7499`（Django 自动建） | — |
| `variant_id` | `variant` | `models.ForeignKey` | 外键 → `product_productvariant.id`（CASCADE） | `attribute_assignedvariantattributevalue_variant_id_51b2d179`（Django 自动建） | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`value_id`、`"assignment"),`。

## attribute_assignedpageattributevalue

来源：`saleor/attribute/models/page.py:9-30`（模型 `AssignedPageAttributeValue`），4 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `sort_order` | `sort_order` | `models.IntegerField` | — | `attribute_assignedpageattributevalue_sort_order_4a2a6d66`（Django 自动建） | — |
| `value_id` | `value` | `models.ForeignKey` | 非空；外键 → `attribute_attributevalue.id`（CASCADE） | `attribute_assignedpageattributevalue_value_id_9d9ee1aa`（Django 自动建） | — |
| `page_id` | `page` | `models.ForeignKey` | 非空；外键 → `page_page.id`（CASCADE） | `assignedpageattrvalue_page_idx` | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`value_id`、`"page"),`。
- 索引 `assignedpageattrvalue_page_idx`（B-tree）：`page_id`。

## attribute_assigneduserattributevalue

来源：`saleor/attribute/models/customer.py:9-30`（模型 `AssignedUserAttributeValue`），4 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `sort_order` | `sort_order` | `models.IntegerField` | — | `attribute_assigneduserattributevalue_sort_order_0525f01f`（Django 自动建） | — |
| `value_id` | `value` | `models.ForeignKey` | 非空；外键 → `attribute_attributevalue.id`（CASCADE） | `attribute_assigneduserattributevalue_value_id_3ea765f0`（Django 自动建） | — |
| `user_id` | `user` | `models.ForeignKey` | 非空；外键 → `account_user.id`（CASCADE） | `assigneduserattrvalue_user_idx` | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`value_id`、`"user"),`。
- 索引 `assigneduserattrvalue_user_idx`（B-tree）：`user_id`。

## attribute_attributetranslation

来源：`saleor/attribute/models/base.py:228-248`（模型 `AttributeTranslation`），4 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `language_code` | `language_code` | `models.CharField(max_length=35)` | 非空 | — | — |
| `attribute_id` | `attribute` | `models.ForeignKey` | 非空；外键 → `attribute_attribute.id`（CASCADE） | `attribute_attributetranslation_attribute_id_25c25ef0`（Django 自动建） | — |
| `name` | `name` | `models.CharField(max_length=255)` | 非空 | — | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`language_code`、`"attribute"),`。

## attribute_attributevaluetranslation

来源：`saleor/attribute/models/base.py:524-577`（模型 `AttributeValueTranslation`），6 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `language_code` | `language_code` | `models.CharField(max_length=35)` | 非空 | — | — |
| `attribute_value_id` | `attribute_value` | `models.ForeignKey` | 非空；外键 → `attribute_attributevalue.id`（CASCADE） | `attribute_attributevaluetranslation_attribute_value_id_28d2a8c4`（Django 自动建） | — |
| `name` | `name` | `models.CharField(max_length=250)` | 非空 | — | — |
| `rich_text` | `rich_text` | `models.SanitizedJSONField` | — | — | — |
| `plain_text` | `plain_text` | `models.TextField` | — | — | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`language_code`、`"attribute_value"),`。

## 来源

- [1] [oss] saleor/saleor（BSD-3-Clause）commit `f2f4d44` 的 `saleor/<app>/models.py` 与 `saleor/attribute/models/`（schema 按 Django app 分包）：各表的「来源」行给出模型类所在的文件与行号。表名、列名、索引与约束名的派生规则移植自 Saleor 固定的 Django 5.2（`django/db/models/options.py`、`django/db/models/fields/related.py`、`django/db/models/indexes.py`、`django/db/backends/base/schema.py`、`django/db/backends/utils.py` 的 names_digest），django-mptt 与 django_celery_beat 的派生列按其源码和本项目迁移记录（`saleor/<app>/migrations/`）核对。
