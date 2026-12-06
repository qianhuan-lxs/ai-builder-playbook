# Saleor 表结构：页面与菜单

> 表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/ecommerce-saleor.mjs` 从源码提取，不做概括。 [1]

> 基线：saleor/saleor @ `f2f4d44`（BSD-3-Clause，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 6 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`（`db_column=` 可覆盖），其余列与字段同名。小节标题与全景「表」列都是数据库表名 `app_模型类名小写`（本项目没有 `Meta.db_table` 覆盖；多表继承的 `CustomPeriodicTask` 是自己的表 `schedulers_customperiodictask`，父表字段不复制）；模型类名见「来源」行与全景「用途」列。
- **Django 字段**：模型类里的字段名。继承自抽象基类的列按 bases 声明顺序排在自有列之前（`ModelWithMetadata` 的两列 metadata、`SortableModel` 的 sort_order、`Job`、`PublishableModel`、`ModelWithExternalReference`、`SeoModel`、`Translation`、`BaseDiscount`、django.contrib.auth 的 `AbstractBaseUser`/`PermissionsMixin`）；django-mptt 在类构造完成后追加 `lft`/`rght`/`tree_id`/`level` 四列，排在最后；多表继承只贡献父链列（如 `CustomPeriodicTask.periodictask_ptr_id`）。
- **字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、max_digits、decimal_places、choices、ArrayField 的 base_field/size、MeasurementField 的度量类与 unit_choices）。主数据库 PostgreSQL 下列类型的映射（Django 5.2，`django/db/backends/postgresql/base.py`）：AutoField→integer、BigAutoField→bigint（均以 identity 列自增）、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、BigIntegerField/PositiveBigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、SlugField→varchar(max_length)、EmailField→varchar(254)、URLField→varchar(max_length)、TextField→text、UUIDField→uuid、JSONField/SanitizedJSONField→jsonb、DateTimeField→timestamp with time zone、DateField→date、DurationField→interval、DecimalField→numeric(max_digits, decimal_places)、FloatField 与 MeasurementField（django-measurement 3.2.4，FloatField 子类，按度量标准单位存值）→double precision、ArrayField（django.contrib.postgres）→按 base_field 的数组类型、SearchVectorField→tsvector、CountryField（django-countries）→varchar(max_length)，单国默认 max_length=2，`multiple=True` 的多国字段是逗号分隔的 varchar（如 ShippingZone.countries 的 max_length=749）、ImageField/FileField→varchar(100)、GenericIPAddressField→inet、PossiblePhoneNumberField（django-phonenumber-field 的 PhoneNumberField 子类）→varchar(128)；外键列的类型随目标表的主键。
- **约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now`/`auto_now_add` 的列由 Django 在保存时写入。字段上的 `help_text` 进「说明」列。
- **索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`，抽象基类里的 `%(class)s` 占位按模型类名小写展开（如 `product_p_meta_idx`）；外键默认带单列索引，字段级 `db_index=True` 亦然，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`（摘要 names_digest 是对表名、列名依次拼接做 MD5 取前缀，已用本项目迁移 RunSQL 里记录的 6 个旧索引名核对）；没写 name 的 `Meta.indexes` 的名字以迁移文件里冻结的生成名为准，找不到才退回 5.2 的公式；`unique_together` 是无名的唯一约束。复合、带条件、表达式索引与 opclasses 在「索引明细」展开。

## page_page

来源：`saleor/page/models.py:28-54`（模型 `Page`），14 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `private_metadata` | `private_metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `page_p_meta_idx`（GIN） | — |
| `metadata` | `metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `page_meta_idx`（GIN） | — |
| `seo_title` | `seo_title` | `models.CharField(max_length=70)` | — | — | — |
| `seo_description` | `seo_description` | `models.CharField(max_length=300)` | — | — | — |
| `published_at` | `published_at` | `models.DateTimeField` | — | — | — |
| `is_published` | `is_published` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `slug` | `slug` | `models.SlugField(max_length=255)` | 非空；唯一 | `page_slug_btree_idx` | — |
| `title` | `title` | `models.CharField(max_length=250)` | 非空 | — | — |
| `page_type_id` | `page_type` | `models.ForeignKey` | 非空；外键 → `page_pagetype.id`（CASCADE） | `page_page_page_type_id_06acc00e`（Django 自动建） | — |
| `content` | `content` | `models.SanitizedJSONField` | — | — | — |
| `created_at` | `created_at` | `models.DateTimeField` | 非空；记录创建时间（auto_now_add） | `page_page_created_at_86e521f7`（Django 自动建） | — |
| `search_vector` | `search_vector` | `models.SearchVectorField` | — | `page_tsearch`（GIN） | — |
| `search_index_dirty` | `search_index_dirty` | `models.BooleanField` | 非空；默认 `True`；默认 `True`（数据库层默认） | — | — |

索引明细：

- 索引 `page_p_meta_idx`（GIN）：`private_metadata`。
- 索引 `page_meta_idx`（GIN）：`metadata`。
- 索引 `page_tsearch`（GIN）：`search_vector`。
- 索引 `page_slug_btree_idx`（B-tree）：`slug`。

## page_pagetranslation

来源：`saleor/page/models.py:57-92`（模型 `PageTranslation`），8 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `language_code` | `language_code` | `models.CharField(max_length=35)` | 非空 | — | — |
| `seo_title` | `seo_title` | `models.CharField(max_length=70)` | — | — | — |
| `seo_description` | `seo_description` | `models.CharField(max_length=300)` | — | — | — |
| `slug` | `slug` | `models.SlugField(max_length=255)` | — | — | — |
| `page_id` | `page` | `models.ForeignKey` | 非空；外键 → `page_page.id`（CASCADE） | `page_pagetranslation_page_id_60216ef5`（Django 自动建） | — |
| `title` | `title` | `models.CharField(max_length=255)` | — | — | — |
| `content` | `content` | `models.SanitizedJSONField` | — | — | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`language_code`、`"page"),`。
- 唯一约束 `uniq_lang_slug_pagetransl`：`language_code`、`slug`。

## page_pagetype

来源：`saleor/page/models.py:95-107`（模型 `PageType`），5 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `private_metadata` | `private_metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `pagetype_p_meta_idx`（GIN） | — |
| `metadata` | `metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `pagetype_meta_idx`（GIN） | — |
| `name` | `name` | `models.CharField(max_length=250)` | 非空 | `page_pagety_name_7c1cb8_gin`（复合，GIN）（名字取自迁移文件里 Django 冻结的生成名） | — |
| `slug` | `slug` | `models.SlugField(max_length=255)` | 非空；唯一 | `page_pagety_name_7c1cb8_gin`（复合，GIN）（名字取自迁移文件里 Django 冻结的生成名） | — |

索引明细：

- 索引 `pagetype_p_meta_idx`（GIN）：`private_metadata`。
- 索引 `pagetype_meta_idx`（GIN）：`metadata`。
- 索引 `page_pagety_name_7c1cb8_gin`（GIN）（名字取自迁移文件里 Django 冻结的生成名）：`name`、`slug`。

## menu_menu

来源：`saleor/menu/models.py:12-21`（模型 `Menu`），5 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `private_metadata` | `private_metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `menu_p_meta_idx`（GIN） | — |
| `metadata` | `metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `menu_meta_idx`（GIN） | — |
| `name` | `name` | `models.CharField(max_length=250)` | 非空 | — | — |
| `slug` | `slug` | `models.SlugField(max_length=255)` | 非空；唯一 | — | — |

索引明细：

- 索引 `menu_p_meta_idx`（GIN）：`private_metadata`。
- 索引 `menu_meta_idx`（GIN）：`metadata`。

## menu_menuitem

来源：`saleor/menu/models.py:24-60`（模型 `MenuItem`），15 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `private_metadata` | `private_metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `menuitem_p_meta_idx`（GIN） | — |
| `metadata` | `metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `menuitem_meta_idx`（GIN） | — |
| `sort_order` | `sort_order` | `models.IntegerField` | — | `menu_menuitem_sort_order_f96ed184`（Django 自动建） | — |
| `menu_id` | `menu` | `models.ForeignKey` | 非空；外键 → `menu_menu.id`（CASCADE） | `menu_menuitem_menu_id_f466b139`（Django 自动建） | — |
| `name` | `name` | `models.CharField(max_length=128)` | 非空 | — | — |
| `parent_id` | `parent` | `models.ForeignKey` | 外键 → `menu_menuitem.id`（CASCADE） | `menu_menuitem_parent_id_439f55a5`（Django 自动建） | — |
| `url` | `url` | `models.URLField(max_length=256)` | — | — | — |
| `category_id` | `category` | `models.ForeignKey` | 外键 → `product_category.id`（CASCADE） | `menu_menuitem_category_id_af353a3b`（Django 自动建） | — |
| `collection_id` | `collection` | `models.ForeignKey` | 外键 → `product_collection.id`（CASCADE） | `menu_menuitem_collection_id_b913b19e`（Django 自动建） | — |
| `page_id` | `page` | `models.ForeignKey` | 外键 → `page_page.id`（CASCADE） | `menu_menuitem_page_id_a0c8f92d`（Django 自动建） | — |
| `lft` | `lft` | `models.PositiveIntegerField` | 非空 | `menu_menuitem_lft_ee554b30`（Django 自动建） | — |
| `rght` | `rght` | `models.PositiveIntegerField` | 非空 | `menu_menuitem_rght_f86bd5c2`（Django 自动建） | — |
| `tree_id` | `tree_id` | `models.PositiveIntegerField` | 非空 | `menu_menuitem_tree_id_0d2e9c9a`（Django 自动建） | — |
| `level` | `level` | `models.PositiveIntegerField` | 非空 | `menu_menuitem_level_235a7959`（Django 自动建） | — |

索引明细：

- 索引 `menuitem_p_meta_idx`（GIN）：`private_metadata`。
- 索引 `menuitem_meta_idx`（GIN）：`metadata`。

## menu_menuitemtranslation

来源：`saleor/menu/models.py:63-86`（模型 `MenuItemTranslation`），4 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `language_code` | `language_code` | `models.CharField(max_length=35)` | 非空 | — | — |
| `menu_item_id` | `menu_item` | `models.ForeignKey` | 非空；外键 → `menu_menuitem.id`（CASCADE） | `menu_menuitemtranslation_menu_item_id_3445926c`（Django 自动建） | — |
| `name` | `name` | `models.CharField(max_length=128)` | 非空 | — | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`language_code`、`"menu_item"),`。

## 来源

- [1] [oss] saleor/saleor（BSD-3-Clause）commit `f2f4d44` 的 `saleor/<app>/models.py` 与 `saleor/attribute/models/`（schema 按 Django app 分包）：各表的「来源」行给出模型类所在的文件与行号。表名、列名、索引与约束名的派生规则移植自 Saleor 固定的 Django 5.2（`django/db/models/options.py`、`django/db/models/fields/related.py`、`django/db/models/indexes.py`、`django/db/backends/base/schema.py`、`django/db/backends/utils.py` 的 names_digest），django-mptt 与 django_celery_beat 的派生列按其源码和本项目迁移记录（`saleor/<app>/migrations/`）核对。
