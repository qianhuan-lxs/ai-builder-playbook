# InvenTree 表结构：物料目录与 BOM 域

> 表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/inventory-inventree.mjs` 从源码提取，不做概括。 [1]

> 基线：inventree/InvenTree @ commit 09fc2a3（master 只读快照，经 GitHub tarball 获取）。本文 `路径:行号` 相对快照内 `src/backend/InvenTree/` 目录，只对该 commit 有效 [1]。

本子域 10 张表。读法与取舍见 [part-and-bom](../part-and-bom.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`，其余列与字段同名；写 `db_column=` 或 `Meta.db_table` 时以声明为准。
- **Django 字段**：模型类里的字段名。继承自 abstract 基类与 mixin（`InvenTreeMetadataMixin`、`BaseInvenTreeSetting`、`Order`、`PriceBreak` 等）的字段按继承顺序排在最前面；django-mptt 由 metaclass 注入的树列（level/lft/rght/tree_id/parent）排在本模型自己的列之后。
- **字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、max_digits 等，类内常量已展开）。主数据库 PostgreSQL 下列类型的映射（Django 5.2）：AutoField→serial、BigAutoField→bigserial、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、BigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、TextField→text、URLField→varchar(max_length)、UUIDField→uuid、JSONField→jsonb、DateTimeField→timestamp with time zone、DateField→date、DecimalField/RoundingDecimalField→numeric(max_digits, decimal_places)、GenericIPAddressField→inet、TreeForeignKey（django-mptt）随目标主键；InvenTree 自定义字段（InvenTreeURLField、InvenTreeQuantityField 等）的类型随其 Django 基类；MoneyField（djmoney）是 numeric 并自动生成 `<列>_currency` 币种列；BitField 不在本项目使用。
- **约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now_add`/`auto_now` 的列由 Django 在创建/保存时写入。`blank`、`validators`、`verbose_name` 只影响校验与展示，不进列清单。
- **索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`；ForeignKey 默认带单列索引，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`（摘要 = names_digest：对表名、列名、后缀做 MD5 取前缀）；`unique_together` 生成无名的唯一约束。复合、带条件、表达式索引在「索引明细」里展开列顺序与条件。

## part_partcategory

来源：`part/models.py:77-345`（模型 `PartCategory`），14 列。本表还带 django-mptt 的树列（parent 列由 mptt 注入）。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `name` | `name` | `CharField(max_length=100)` | 非空 | — | Name |
| `description` | `description` | `CharField(max_length=250)` | 非空 | — | Description (optional) |
| `parent_id` | `parent` | `TreeForeignKey` | 外键 → `part_partcategory.id`（DO_NOTHING） | `part_partcategory_parent_id_ba19e587`（Django 自动建） | — |
| `pathstring` | `pathstring` | `CharField(max_length=250)` | 非空 | — | Path |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `default_location_id` | `default_location` | `TreeForeignKey` | 外键 → `stock_stocklocation.id`（SET_NULL） | `part_partcategory_default_location_id_b77b13cc`（Django 自动建） | Default location for parts in this category |
| `structural` | `structural` | `BooleanField` | 非空；默认 `False` | — | Parts may not be directly assigned to a structural category, but may be assigned to child categories. |
| `default_keywords` | `default_keywords` | `CharField(max_length=250)` | — | — | Default keywords for parts in this category |
| `icon` | `_icon` | `CharField(max_length=100)` | — | — | Icon (optional) |
| `level` | `level` | `models.PositiveIntegerField(default=0)` | 非空；默认 `0` | — | — |
| `lft` | `lft` | `models.PositiveIntegerField(default=0)` | 非空；默认 `0` | — | — |
| `rght` | `rght` | `models.PositiveIntegerField(default=0)` | 非空；默认 `0` | — | — |
| `tree_id` | `tree_id` | `models.PositiveIntegerField(default=0)` | 非空；默认 `0` | `part_partcategory_tree_id_c0fb1d01`（Django 自动建） | — |

关联字段（不建列）：

- `parameters_list`（GenericRelation GenericRelation( 'common.Parameter', content_type_field='model_type', object_id_field='model_id' )，不建列）

## part_part

来源：`part/models.py:477-2639`（模型 `Part`），43 列。本表还带 django-mptt 的树列（MPTTMeta.parent_attr 指向 variant_of，不注入 parent 列）。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `image` | `image` | `StdImageField` | — | — | — |
| `barcode_data` | `barcode_data` | `CharField(max_length=500)` | 非空 | — | Third party barcode data |
| `barcode_hash` | `barcode_hash` | `CharField(max_length=128)` | 非空 | — | Unique hash of barcode data |
| `name` | `name` | `CharField(max_length=100)` | 非空 | — | Part name |
| `is_template` | `is_template` | `BooleanField` | 非空；默认 `part_settings.part_template_default` | — | Is this part a template part? |
| `variant_of_id` | `variant_of` | `models.ForeignKey` | 外键 → `part_part.id`（SET_NULL） | `part_part_variant_of_id_1e7426ae`（Django 自动建） | Is this part a variant of another part? |
| `description` | `description` | `CharField(max_length=250)` | 非空 | — | Part description (optional) |
| `keywords` | `keywords` | `CharField(max_length=250)` | — | — | Part keywords to improve visibility in search results |
| `category_id` | `category` | `TreeForeignKey` | 外键 → `part_partcategory.id`（DO_NOTHING） | `part_part_category_id_706d5f2b`（Django 自动建） | Part category |
| `IPN` | `IPN` | `CharField(max_length=100)` | — | — | Internal Part Number |
| `revision` | `revision` | `CharField(max_length=100)` | — | — | Part revision or version number |
| `revision_of_id` | `revision_of` | `models.ForeignKey` | 外键 → `part_part.id`（SET_NULL） | `part_part_revision_of_id_21815546`（Django 自动建） | Is this part a revision of another part? |
| `link` | `link` | `InvenTreeURLField(max_length=2000)` | — | — | Link to external URL |
| `default_location_id` | `default_location` | `TreeForeignKey` | 外键 → `stock_stocklocation.id`（SET_NULL） | `part_part_default_location_id_6ed47d96`（Django 自动建） | Where is this item normally stored? |
| `default_expiry` | `default_expiry` | `PositiveIntegerField` | 非空；默认 `0` | — | Expiry time (in days) for stock items of this part |
| `minimum_stock` | `minimum_stock` | `DecimalField(max_digits=19, decimal_places=6)` | 非空；默认 `0` | — | Minimum allowed stock level |
| `maximum_stock` | `maximum_stock` | `DecimalField(max_digits=19, decimal_places=6)` | 非空；默认 `0` | — | Maximum allowed stock level |
| `units` | `units` | `CharField(max_length=20)` | 默认 `''` | — | Units of measure for this part |
| `assembly` | `assembly` | `BooleanField` | 非空；默认 `part_settings.part_assembly_default` | — | Can this part be built from other parts? |
| `component` | `component` | `BooleanField` | 非空；默认 `part_settings.part_component_default` | — | Can this part be used to build other parts? |
| `trackable` | `trackable` | `BooleanField` | 非空；默认 `part_settings.part_trackable_default` | — | Does this part have tracking for unique items? |
| `testable` | `testable` | `BooleanField` | 非空；默认 `False` | — | Can this part have test results recorded against it? |
| `purchaseable` | `purchaseable` | `BooleanField` | 非空；默认 `part_settings.part_purchaseable_default` | — | Can this part be purchased from external suppliers? |
| `salable` | `salable` | `BooleanField` | 非空；默认 `part_settings.part_salable_default` | — | Can this part be sold to customers? |
| `active` | `active` | `BooleanField` | 非空；默认 `True` | — | Is this part active? |
| `locked` | `locked` | `BooleanField` | 非空；默认 `False` | — | Locked parts cannot be edited |
| `virtual` | `virtual` | `BooleanField` | 非空；默认 `part_settings.part_virtual_default` | — | Is this a virtual part, such as a software product or license? |
| `consumable` | `consumable` | `BooleanField` | 非空；默认 `False` | — | Is this part consumable, such as glue or a fastener? |
| `bom_validated` | `bom_validated` | `BooleanField` | 非空；默认 `False` | — | Is the BOM for this part valid? |
| `bom_checksum` | `bom_checksum` | `CharField(max_length=128)` | 非空 | — | Stored BOM checksum |
| `bom_checked_by_id` | `bom_checked_by` | `models.ForeignKey` | 外键 → `auth_user.id`（SET_NULL） | `part_part_bom_checked_by_id_7c47203e`（Django 自动建） | — |
| `bom_checked_date` | `bom_checked_date` | `DateField` | — | — | — |
| `creation_date` | `creation_date` | `DateField` | 自动记录创建时间（auto_now_add） | — | — |
| `creation_user_id` | `creation_user` | `models.ForeignKey` | 外键 → `auth_user.id`（SET_NULL） | `part_part_creation_user_id_d2d15fb4`（Django 自动建） | — |
| `responsible_owner_id` | `responsible_owner` | `models.ForeignKey` | 外键 → `users_owner.id`（SET_NULL） | `part_part_responsible_owner_id_ba100ea7`（Django 自动建） | Owner responsible for this part |
| `base_cost` | `base_cost` | `DecimalField(max_digits=19, decimal_places=6)` | 非空；默认 `0` | — | Minimum charge (e.g. stocking fee) |
| `multiple` | `multiple` | `PositiveIntegerField` | 非空；默认 `1` | — | Sell multiple |
| `level` | `level` | `models.PositiveIntegerField(default=0)` | 非空；默认 `0` | — | — |
| `lft` | `lft` | `models.PositiveIntegerField(default=0)` | 非空；默认 `0` | — | — |
| `rght` | `rght` | `models.PositiveIntegerField(default=0)` | 非空；默认 `0` | — | — |
| `tree_id` | `tree_id` | `models.PositiveIntegerField(default=0)` | 非空；默认 `0` | `part_part_tree_id_61dd7214`（Django 自动建） | — |

索引明细：

- 唯一约束 `unique_part`：`name`、`IPN`、`revision`。

关联字段（不建列）：

- `tags`（django-taggit TaggableManager，经共享中间表 `taggit_taggeditem`，不建本表列）
- `notes_list`（GenericRelation GenericRelation( 'common.Note', content_type_field='model_type', object_id_field='model_id' )，不建列）
- `parameters_list`（GenericRelation GenericRelation( 'common.Parameter', content_type_field='model_type', object_id_field='model_id' )，不建列）

## part_bomitem

来源：`part/models.py:2944-3590`（模型 `BomItem`），18 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `part_id` | `part` | `models.ForeignKey` | 非空；外键 → `part_part.id`（CASCADE） | `part_bomitem_part_id_0707d333`（Django 自动建） | Select parent part |
| `sub_part_id` | `sub_part` | `models.ForeignKey` | 非空；外键 → `part_part.id`（CASCADE） | `part_bomitem_sub_part_id_c0feb44f`（Django 自动建） | Select part to be used in BOM |
| `raw_amount` | `raw_amount` | `CharField(max_length=25)` | 非空 | — | Amount of sub-part consumed to produce one part |
| `quantity` | `quantity` | `DecimalField(max_digits=15, decimal_places=5)` | 非空；默认 `1.0` | — | BOM quantity for this BOM item |
| `optional` | `optional` | `BooleanField` | 非空；默认 `False` | — | This BOM item is optional |
| `consumable` | `consumable` | `BooleanField` | 非空；默认 `False` | — | This BOM item is consumable (it is not tracked in build orders) |
| `setup_quantity` | `setup_quantity` | `DecimalField(max_digits=15, decimal_places=5)` | 非空；默认 `0` | — | Extra required quantity for a build, to account for setup losses |
| `attrition` | `attrition` | `DecimalField(max_digits=6, decimal_places=3)` | 非空；默认 `0` | — | Estimated attrition for a build, expressed as a percentage (0-100) |
| `rounding_multiple` | `rounding_multiple` | `DecimalField(max_digits=15, decimal_places=5)` | — | — | Round up required production quantity to nearest multiple of this value |
| `piece_count` | `piece_count` | `PositiveIntegerField` | 非空；默认 `1` | — | Number of pieces required (for cut-to-length items). Total material = quantity x piece_count. |
| `reference` | `reference` | `CharField(max_length=5000)` | 非空 | — | BOM item reference |
| `note` | `note` | `CharField(max_length=500)` | 非空 | — | BOM item notes |
| `checksum` | `checksum` | `CharField(max_length=128)` | 非空 | — | BOM line checksum |
| `validated` | `validated` | `BooleanField` | 非空；默认 `False` | — | This BOM item has been validated |
| `inherited` | `inherited` | `BooleanField` | 非空；默认 `False` | — | This BOM item is inherited by BOMs for variant parts |
| `allow_variants` | `allow_variants` | `BooleanField` | 非空；默认 `False` | — | Stock items for variant parts can be used for this BOM item |

## part_bomitemsubstitute

来源：`part/models.py:3633-3760`（模型 `BomItemSubstitute`），4 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `bom_item_id` | `bom_item` | `models.ForeignKey` | 非空；外键 → `part_bomitem.id`（CASCADE） | `part_bomitemsubstitute_bom_item_id_ebe7a540`（Django 自动建） | Parent BOM item |
| `part_id` | `part` | `models.ForeignKey` | 非空；外键 → `part_part.id`（CASCADE） | `part_bomitemsubstitute_part_id_b4d1ba7e`（Django 自动建） | Substitute part |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`part_id`、`bom_item_id`。

## part_partrelated

来源：`part/models.py:3763-3814`（模型 `PartRelated`），5 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `part_1_id` | `part_1` | `models.ForeignKey` | 非空；外键 → `part_part.id`（CASCADE） | `part_partrelated_part_1_id_f12341fa`（Django 自动建） | — |
| `part_2_id` | `part_2` | `models.ForeignKey` | 非空；外键 → `part_part.id`（CASCADE） | `part_partrelated_part_2_id_11f08c1c`（Django 自动建） | Select Related Part |
| `note` | `note` | `CharField(max_length=500)` | 非空 | — | Note for this relationship |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`part_1_id`、`part_2_id`。

## part_parttesttemplate

来源：`part/models.py:2779-2941`（模型 `PartTestTemplate`），11 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `part_id` | `part` | `models.ForeignKey` | 非空；外键 → `part_part.id`（CASCADE） | `part_parttesttemplate_part_id_b20ccf9e`（Django 自动建） | — |
| `test_name` | `test_name` | `CharField(max_length=100)` | 非空 | — | Enter a name for the test |
| `key` | `key` | `CharField(max_length=100)` | 非空 | — | Simplified key for the test |
| `description` | `description` | `CharField(max_length=100)` | — | — | Enter description for this test |
| `enabled` | `enabled` | `BooleanField` | 非空；默认 `True` | — | Is this test enabled? |
| `required` | `required` | `BooleanField` | 非空；默认 `True` | — | Is this test required to pass? |
| `requires_value` | `requires_value` | `BooleanField` | 非空；默认 `False` | — | Does this test require a value when adding a test result? |
| `requires_attachment` | `requires_attachment` | `BooleanField` | 非空；默认 `False` | — | Does this test require a file attachment when adding a test result? |
| `choices` | `choices` | `CharField(max_length=5000)` | 非空 | — | Valid choices for this test (comma-separated) |

## part_partstocktake

来源：`part/models.py:2669-2718`（模型 `PartStocktake`），9 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `part_id` | `part` | `models.ForeignKey` | 非空；外键 → `part_part.id`（CASCADE） | `part_partstocktake_part_id_5bc49d71`（Django 自动建） | Part for stocktake |
| `item_count` | `item_count` | `IntegerField` | 非空；默认 `1` | — | Number of individual stock entries at time of stocktake |
| `quantity` | `quantity` | `DecimalField(max_digits=19, decimal_places=5)` | 非空 | — | Total available stock at time of stocktake |
| `date` | `date` | `DateField` | 非空；自动记录创建时间（auto_now_add） | — | Date stocktake was performed |
| `cost_min` | `cost_min` | `InvenTreeModelMoneyField` | — | — | Estimated minimum cost of stock on hand |
| `cost_min_currency` | `cost_min_currency` | `djmoney CurrencyField(max_length=3)` | 非空；默认 `''`；自动生成（djmoney） | — | MoneyField `cost_min` 自动生成的币种列 |
| `cost_max` | `cost_max` | `InvenTreeModelMoneyField` | — | — | Estimated maximum cost of stock on hand |
| `cost_max_currency` | `cost_max_currency` | `djmoney CurrencyField(max_length=3)` | 非空；默认 `''`；自动生成（djmoney） | — | MoneyField `cost_max` 自动生成的币种列 |

## part_partstar

来源：`part/models.py:2721-2748`（模型 `PartStar`），3 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `part_id` | `part` | `models.ForeignKey` | 非空；外键 → `part_part.id`（CASCADE） | `part_partstar_part_id_ad2de1bf`（Django 自动建） 唯一约束 `` | — |
| `user_id` | `user` | `models.ForeignKey` | 非空；外键 → `auth_user.id`（CASCADE） | `part_partstar_user_id_ecc1041e`（Django 自动建） 唯一约束 `` | — |

## part_partcategorystar

来源：`part/models.py:2751-2776`（模型 `PartCategoryStar`），3 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `category_id` | `category` | `models.ForeignKey` | 非空；外键 → `part_partcategory.id`（CASCADE） | `part_partcategorystar_category_id_0b58a151`（Django 自动建） 唯一约束 `` | — |
| `user_id` | `user` | `models.ForeignKey` | 非空；外键 → `auth_user.id`（CASCADE） | `part_partcategorystar_user_id_76c6a9c5`（Django 自动建） 唯一约束 `` | — |

## part_partcategoryparametertemplate

来源：`part/models.py:364-441`（模型 `PartCategoryParameterTemplate`），5 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `category_id` | `category` | `models.ForeignKey` | 非空；外键 → `part_partcategory.id`（CASCADE） | `part_partcategoryparametertemplate_category_id_e231ed26`（Django 自动建） | Part Category |
| `template_id` | `template` | `models.ForeignKey` | 非空；外键 → `part_partparametertemplate.id`（CASCADE） | `part_partcategoryparametertemplate_template_id_dc582c2d`（Django 自动建） | — |
| `default_value` | `default_value` | `CharField(max_length=500)` | 非空 | — | Default Parameter Value |

索引明细：

- 唯一约束 `unique_category_parameter_pair`：`category_id`、`template_id`。

## 来源

- [1] [oss] inventree/InvenTree（MIT）commit `09fc2a3` 的 `src/backend/InvenTree/` 下各 app 的 `models.py` 与 `generic/models/`：各表的「来源」行给出模型类所在的文件与行号（路径相对 `src/backend/InvenTree/`，与全景、深读同一口径）。表名、列名、索引与约束名的派生规则移植自 InvenTree 固定的 Django 5.2（`django/db/models/options.py`、`django/db/models/fields/related.py`、`django/db/models/indexes.py`、`django/db/backends/base/schema.py`、`django/db/backends/utils.py`）。django-mptt（0.21.1）、djmoney、django-auditlog、rest-framework-token 注入的列与 django-auditlog Meta 里的索引，定义逐条对照本项目各 app 迁移文件的记录。
