# InvenTree 表结构：供应商与定价域

> 表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/inventory-inventree.mjs` 从源码提取，不做概括。 [1]

> 基线：inventree/InvenTree @ commit 09fc2a3（master 只读快照，经 GitHub tarball 获取）。本文 `路径:行号` 相对快照内 `src/backend/InvenTree/` 目录，只对该 commit 有效 [1]。

本子域 9 张表。读法与取舍见 [company-and-pricing](../company-and-pricing.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`，其余列与字段同名；写 `db_column=` 或 `Meta.db_table` 时以声明为准。
- **Django 字段**：模型类里的字段名。继承自 abstract 基类与 mixin（`InvenTreeMetadataMixin`、`BaseInvenTreeSetting`、`Order`、`PriceBreak` 等）的字段按继承顺序排在最前面；django-mptt 由 metaclass 注入的树列（level/lft/rght/tree_id/parent）排在本模型自己的列之后。
- **字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、max_digits 等，类内常量已展开）。主数据库 PostgreSQL 下列类型的映射（Django 5.2）：AutoField→serial、BigAutoField→bigserial、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、BigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、TextField→text、URLField→varchar(max_length)、UUIDField→uuid、JSONField→jsonb、DateTimeField→timestamp with time zone、DateField→date、DecimalField/RoundingDecimalField→numeric(max_digits, decimal_places)、GenericIPAddressField→inet、TreeForeignKey（django-mptt）随目标主键；InvenTree 自定义字段（InvenTreeURLField、InvenTreeQuantityField 等）的类型随其 Django 基类；MoneyField（djmoney）是 numeric 并自动生成 `<列>_currency` 币种列；BitField 不在本项目使用。
- **约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now_add`/`auto_now` 的列由 Django 在创建/保存时写入。`blank`、`validators`、`verbose_name` 只影响校验与展示，不进列清单。
- **索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`；ForeignKey 默认带单列索引，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`（摘要 = names_digest：对表名、列名、后缀做 MD5 取前缀）；`unique_together` 生成无名的唯一约束。复合、带条件、表达式索引在「索引明细」里展开列顺序与条件。

## company_company

来源：`company/models.py:98-348`（模型 `Company`），17 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `image` | `image` | `StdImageField` | — | — | — |
| `name` | `name` | `CharField(max_length=100)` | 非空 | — | Company name |
| `description` | `description` | `CharField(max_length=500)` | 非空 | — | Description of the company |
| `website` | `website` | `InvenTreeURLField(max_length=2000)` | 非空 | — | Company website URL |
| `phone` | `phone` | `CharField(max_length=50)` | 非空 | — | Contact phone number |
| `email` | `email` | `EmailField` | — | — | Contact email address |
| `contact` | `contact` | `CharField(max_length=100)` | 非空 | — | Point of contact |
| `link` | `link` | `InvenTreeURLField(max_length=2000)` | 非空 | — | Link to external company information |
| `active` | `active` | `BooleanField` | 非空；默认 `True` | — | Is this company active? |
| `is_customer` | `is_customer` | `BooleanField` | 非空；默认 `False` | — | Do you sell items to this company? |
| `is_supplier` | `is_supplier` | `BooleanField` | 非空；默认 `True` | — | Do you purchase items from this company? |
| `is_manufacturer` | `is_manufacturer` | `BooleanField` | 非空；默认 `False` | — | Does this company manufacture parts? |
| `is_internal` | `is_internal` | `BooleanField` | 非空；默认 `False` | — | Does this company represent your own organization? |
| `currency` | `currency` | `CharField(max_length=3)` | 非空；默认 `currency_code_default` | — | Default currency used for this company |
| `tax_id` | `tax_id` | `CharField(max_length=50)` | 非空 | — | Company Tax ID |

索引明细：

- 唯一约束 `unique_name_email_pair`：`name`、`email`。

关联字段（不建列）：

- `tags`（django-taggit TaggableManager，经共享中间表 `taggit_taggeditem`，不建本表列）
- `notes_list`（GenericRelation GenericRelation( 'common.Note', content_type_field='model_type', object_id_field='model_id' )，不建列）
- `parameters_list`（GenericRelation GenericRelation( 'common.Parameter', content_type_field='model_type', object_id_field='model_id' )，不建列）

## company_contact

来源：`company/models.py:351-391`（模型 `Contact`），7 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `company_id` | `company` | `models.ForeignKey` | 非空；外键 → `company_company.id`（CASCADE） | `company_contact_company_id_852620e3`（Django 自动建） | — |
| `name` | `name` | `CharField(max_length=100)` | 非空 | — | — |
| `phone` | `phone` | `CharField(max_length=100)` | 非空 | — | — |
| `email` | `email` | `EmailField` | 非空 | — | — |
| `role` | `role` | `CharField(max_length=100)` | 非空 | — | — |

## company_address

来源：`company/models.py:394-567`（模型 `Address`），15 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `company_id` | `company` | `models.ForeignKey` | 非空；外键 → `company_company.id`（CASCADE） | `company_address_company_id_77796db9`（Django 自动建） | Select company |
| `title` | `title` | `CharField(max_length=100)` | 非空 | — | Title describing the address entry |
| `primary` | `primary` | `BooleanField` | 非空；默认 `False` | — | Set as primary address |
| `line1` | `line1` | `CharField(max_length=50)` | 非空 | — | Address line 1 |
| `line2` | `line2` | `CharField(max_length=50)` | 非空 | — | Address line 2 |
| `postal_code` | `postal_code` | `CharField(max_length=10)` | 非空 | — | Postal code |
| `postal_city` | `postal_city` | `CharField(max_length=50)` | 非空 | — | Postal code city/region |
| `province` | `province` | `CharField(max_length=50)` | 非空 | — | State or province |
| `country` | `country` | `CharField(max_length=50)` | 非空 | — | Address country |
| `phone` | `phone` | `CharField(max_length=50)` | 非空 | — | Phone number for this address |
| `email` | `email` | `EmailField` | 非空 | — | Email address for this address |
| `shipping_notes` | `shipping_notes` | `CharField(max_length=100)` | 非空 | — | Notes for shipping courier |
| `internal_shipping_notes` | `internal_shipping_notes` | `CharField(max_length=100)` | 非空 | — | Shipping notes for internal use |
| `link` | `link` | `InvenTreeURLField(max_length=2000)` | 非空 | — | Link to address information (external) |

## company_manufacturerpart

来源：`company/models.py:570-686`（模型 `ManufacturerPart`），9 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `barcode_data` | `barcode_data` | `CharField(max_length=500)` | 非空 | — | Third party barcode data |
| `barcode_hash` | `barcode_hash` | `CharField(max_length=128)` | 非空 | — | Unique hash of barcode data |
| `part_id` | `part` | `models.ForeignKey` | 非空；外键 → `part_part.id`（CASCADE） | `company_manufacturerpart_part_id_1b9bc349`（Django 自动建） | Select part |
| `manufacturer_id` | `manufacturer` | `models.ForeignKey` | 外键 → `company_company.id`（CASCADE） | `company_manufacturerpart_manufacturer_id_1c61e99f`（Django 自动建） | Select manufacturer |
| `MPN` | `MPN` | `CharField(max_length=100)` | — | — | Manufacturer Part Number |
| `link` | `link` | `InvenTreeURLField(max_length=2000)` | — | — | URL for external manufacturer part link |
| `description` | `description` | `CharField(max_length=250)` | — | — | Manufacturer part description |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`part_id`、`manufacturer_id`、`MPN`。

关联字段（不建列）：

- `tags`（django-taggit TaggableManager，经共享中间表 `taggit_taggeditem`，不建本表列）
- `notes_list`（GenericRelation GenericRelation( 'common.Note', content_type_field='model_type', object_id_field='model_id' )，不建列）
- `parameters_list`（GenericRelation GenericRelation( 'common.Parameter', content_type_field='model_type', object_id_field='model_id' )，不建列）

## part_supplierpart

来源：`company/models.py:689-1099`（模型 `SupplierPart`），21 列。表名 part_supplierpart 来自 `Meta.db_table`（默认命名是 company_supplierpart）。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `updated` | `updated` | `DateTimeField` | 自动更新时间（auto_now） | — | Timestamp of last update |
| `barcode_data` | `barcode_data` | `CharField(max_length=500)` | 非空 | — | Third party barcode data |
| `barcode_hash` | `barcode_hash` | `CharField(max_length=128)` | 非空 | — | Unique hash of barcode data |
| `part_id` | `part` | `models.ForeignKey` | 非空；外键 → `part_part.id`（CASCADE） | `part_supplierpart_part_id_d20a9b93`（Django 自动建） | Select part |
| `supplier_id` | `supplier` | `models.ForeignKey` | 非空；外键 → `company_company.id`（CASCADE） | `part_supplierpart_supplier_id_27f6ba1f`（Django 自动建） | Select supplier |
| `SKU` | `SKU` | `CharField(max_length=100)` | 非空 | — | Supplier stock keeping unit |
| `active` | `active` | `BooleanField` | 非空；默认 `True` | — | Is this supplier part active? |
| `primary` | `primary` | `BooleanField` | 非空；默认 `False` | — | Is this the primary supplier part for the linked Part? |
| `manufacturer_part_id` | `manufacturer_part` | `models.ForeignKey` | 外键 → `company_manufacturerpart.id`（CASCADE） | `part_supplierpart_manufacturer_part_id_a9805a45`（Django 自动建） | Select manufacturer part |
| `link` | `link` | `InvenTreeURLField(max_length=2000)` | — | — | URL for external supplier part link |
| `description` | `description` | `CharField(max_length=250)` | — | — | Supplier part description |
| `note` | `note` | `CharField(max_length=100)` | — | — | Notes |
| `base_cost` | `base_cost` | `DecimalField(max_digits=10, decimal_places=3)` | 非空；默认 `0` | — | Minimum charge (e.g. stocking fee) |
| `packaging` | `packaging` | `CharField(max_length=50)` | — | — | Part packaging |
| `pack_quantity` | `pack_quantity` | `CharField(max_length=25)` | 非空 | — | Total quantity supplied in a single pack. Leave empty for single items. |
| `pack_quantity_native` | `pack_quantity_native` | `RoundingDecimalField(max_digits=20, decimal_places=10)` | 默认 `1` | — | — |
| `multiple` | `multiple` | `PositiveIntegerField` | 非空；默认 `1` | — | Order multiple |
| `available` | `available` | `DecimalField(max_digits=10, decimal_places=3)` | 非空；默认 `0` | — | Quantity available from supplier |
| `availability_updated` | `availability_updated` | `DateTimeField` | — | — | Date of last update of availability data |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`part_id`、`supplier_id`、`SKU`。

关联字段（不建列）：

- `tags`（django-taggit TaggableManager，经共享中间表 `taggit_taggeditem`，不建本表列）
- `notes_list`（GenericRelation GenericRelation( 'common.Note', content_type_field='model_type', object_id_field='model_id' )，不建列）
- `parameters_list`（GenericRelation GenericRelation( 'common.Parameter', content_type_field='model_type', object_id_field='model_id' )，不建列）

## part_supplierpricebreak

来源：`company/models.py:1102-1142`（模型 `SupplierPriceBreak`），6 列。表名 part_supplierpricebreak 来自 `Meta.db_table`（默认命名是 company_supplierpricebreak）。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `updated` | `updated` | `DateTimeField` | 自动更新时间（auto_now） | — | Timestamp of last update |
| `quantity` | `quantity` | `RoundingDecimalField(max_digits=15, decimal_places=5)` | 非空；默认 `1` | — | Price break quantity |
| `price` | `price` | `InvenTreeModelMoneyField(max_digits=19, decimal_places=6)` | — | — | Unit price at specified quantity |
| `price_currency` | `price_currency` | `djmoney CurrencyField(max_length=3)` | 非空；默认 `''`；自动生成（djmoney） | — | MoneyField `price` 自动生成的币种列 |
| `part_id` | `part` | `models.ForeignKey` | 非空；外键 → `part_supplierpart.id`（CASCADE） | `part_supplierpricebreak_part_id_d47c452e`（Django 自动建） | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`part_id`、`quantity`。

## part_partpricing

来源：`pricing/models.py:37-851`（模型 `PartPricing`），41 列。表名 part_partpricing 来自 `Meta.db_table`（默认命名是 pricing_partpricing）。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `updated` | `updated` | `DateTimeField` | 自动更新时间（auto_now） | — | Timestamp of last update |
| `currency` | `currency` | `CharField(max_length=10)` | 非空；默认 `currency_code_default` | — | Currency used to cache pricing calculations |
| `scheduled_for_update` | `scheduled_for_update` | `BooleanField` | 非空；默认 `False` | — | — |
| `part_id` | `part` | `models.OneToOneField` | 非空；唯一；外键 → `part_part.id`（CASCADE） | — | — |
| `bom_cost_min` | `bom_cost_min` | `InvenTreeModelMoneyField` | — | — | Minimum cost of component parts |
| `bom_cost_min_currency` | `bom_cost_min_currency` | `djmoney CurrencyField(max_length=3)` | 非空；默认 `''`；自动生成（djmoney） | — | MoneyField `bom_cost_min` 自动生成的币种列 |
| `bom_cost_max` | `bom_cost_max` | `InvenTreeModelMoneyField` | — | — | Maximum cost of component parts |
| `bom_cost_max_currency` | `bom_cost_max_currency` | `djmoney CurrencyField(max_length=3)` | 非空；默认 `''`；自动生成（djmoney） | — | MoneyField `bom_cost_max` 自动生成的币种列 |
| `purchase_cost_min` | `purchase_cost_min` | `InvenTreeModelMoneyField` | — | — | Minimum historical purchase cost |
| `purchase_cost_min_currency` | `purchase_cost_min_currency` | `djmoney CurrencyField(max_length=3)` | 非空；默认 `''`；自动生成（djmoney） | — | MoneyField `purchase_cost_min` 自动生成的币种列 |
| `purchase_cost_max` | `purchase_cost_max` | `InvenTreeModelMoneyField` | — | — | Maximum historical purchase cost |
| `purchase_cost_max_currency` | `purchase_cost_max_currency` | `djmoney CurrencyField(max_length=3)` | 非空；默认 `''`；自动生成（djmoney） | — | MoneyField `purchase_cost_max` 自动生成的币种列 |
| `internal_cost_min` | `internal_cost_min` | `InvenTreeModelMoneyField` | — | — | Minimum cost based on internal price breaks |
| `internal_cost_min_currency` | `internal_cost_min_currency` | `djmoney CurrencyField(max_length=3)` | 非空；默认 `''`；自动生成（djmoney） | — | MoneyField `internal_cost_min` 自动生成的币种列 |
| `internal_cost_max` | `internal_cost_max` | `InvenTreeModelMoneyField` | — | — | Maximum cost based on internal price breaks |
| `internal_cost_max_currency` | `internal_cost_max_currency` | `djmoney CurrencyField(max_length=3)` | 非空；默认 `''`；自动生成（djmoney） | — | MoneyField `internal_cost_max` 自动生成的币种列 |
| `supplier_price_min` | `supplier_price_min` | `InvenTreeModelMoneyField` | — | — | Minimum price of part from external suppliers |
| `supplier_price_min_currency` | `supplier_price_min_currency` | `djmoney CurrencyField(max_length=3)` | 非空；默认 `''`；自动生成（djmoney） | — | MoneyField `supplier_price_min` 自动生成的币种列 |
| `supplier_price_max` | `supplier_price_max` | `InvenTreeModelMoneyField` | — | — | Maximum price of part from external suppliers |
| `supplier_price_max_currency` | `supplier_price_max_currency` | `djmoney CurrencyField(max_length=3)` | 非空；默认 `''`；自动生成（djmoney） | — | MoneyField `supplier_price_max` 自动生成的币种列 |
| `variant_cost_min` | `variant_cost_min` | `InvenTreeModelMoneyField` | — | — | Calculated minimum cost of variant parts |
| `variant_cost_min_currency` | `variant_cost_min_currency` | `djmoney CurrencyField(max_length=3)` | 非空；默认 `''`；自动生成（djmoney） | — | MoneyField `variant_cost_min` 自动生成的币种列 |
| `variant_cost_max` | `variant_cost_max` | `InvenTreeModelMoneyField` | — | — | Calculated maximum cost of variant parts |
| `variant_cost_max_currency` | `variant_cost_max_currency` | `djmoney CurrencyField(max_length=3)` | 非空；默认 `''`；自动生成（djmoney） | — | MoneyField `variant_cost_max` 自动生成的币种列 |
| `override_min` | `override_min` | `InvenTreeModelMoneyField` | — | — | Override minimum cost |
| `override_min_currency` | `override_min_currency` | `djmoney CurrencyField(max_length=3)` | 非空；默认 `''`；自动生成（djmoney） | — | MoneyField `override_min` 自动生成的币种列 |
| `override_max` | `override_max` | `InvenTreeModelMoneyField` | — | — | Override maximum cost |
| `override_max_currency` | `override_max_currency` | `djmoney CurrencyField(max_length=3)` | 非空；默认 `''`；自动生成（djmoney） | — | MoneyField `override_max` 自动生成的币种列 |
| `overall_min` | `overall_min` | `InvenTreeModelMoneyField` | — | — | Calculated overall minimum cost |
| `overall_min_currency` | `overall_min_currency` | `djmoney CurrencyField(max_length=3)` | 非空；默认 `''`；自动生成（djmoney） | — | MoneyField `overall_min` 自动生成的币种列 |
| `overall_max` | `overall_max` | `InvenTreeModelMoneyField` | — | — | Calculated overall maximum cost |
| `overall_max_currency` | `overall_max_currency` | `djmoney CurrencyField(max_length=3)` | 非空；默认 `''`；自动生成（djmoney） | — | MoneyField `overall_max` 自动生成的币种列 |
| `sale_price_min` | `sale_price_min` | `InvenTreeModelMoneyField` | — | — | Minimum sale price based on price breaks |
| `sale_price_min_currency` | `sale_price_min_currency` | `djmoney CurrencyField(max_length=3)` | 非空；默认 `''`；自动生成（djmoney） | — | MoneyField `sale_price_min` 自动生成的币种列 |
| `sale_price_max` | `sale_price_max` | `InvenTreeModelMoneyField` | — | — | Maximum sale price based on price breaks |
| `sale_price_max_currency` | `sale_price_max_currency` | `djmoney CurrencyField(max_length=3)` | 非空；默认 `''`；自动生成（djmoney） | — | MoneyField `sale_price_max` 自动生成的币种列 |
| `sale_history_min` | `sale_history_min` | `InvenTreeModelMoneyField` | — | — | Minimum historical sale price |
| `sale_history_min_currency` | `sale_history_min_currency` | `djmoney CurrencyField(max_length=3)` | 非空；默认 `''`；自动生成（djmoney） | — | MoneyField `sale_history_min` 自动生成的币种列 |
| `sale_history_max` | `sale_history_max` | `InvenTreeModelMoneyField` | — | — | Maximum historical sale price |
| `sale_history_max_currency` | `sale_history_max_currency` | `djmoney CurrencyField(max_length=3)` | 非空；默认 `''`；自动生成（djmoney） | — | MoneyField `sale_history_max` 自动生成的币种列 |

## part_partsellpricebreak

来源：`pricing/models.py:854-879`（模型 `PartSellPriceBreak`），6 列。表名 part_partsellpricebreak 来自 `Meta.db_table`（默认命名是 pricing_partsellpricebreak）。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `updated` | `updated` | `DateTimeField` | 自动更新时间（auto_now） | — | Timestamp of last update |
| `quantity` | `quantity` | `RoundingDecimalField(max_digits=15, decimal_places=5)` | 非空；默认 `1` | — | Price break quantity |
| `price` | `price` | `InvenTreeModelMoneyField(max_digits=19, decimal_places=6)` | — | — | Unit price at specified quantity |
| `price_currency` | `price_currency` | `djmoney CurrencyField(max_length=3)` | 非空；默认 `''`；自动生成（djmoney） | — | MoneyField `price` 自动生成的币种列 |
| `part_id` | `part` | `models.ForeignKey` | 非空；外键 → `part_part.id`（CASCADE） | `part_partsellpricebreak_part_id_02c2f017`（Django 自动建） | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`part_id`、`quantity`。

## part_partinternalpricebreak

来源：`pricing/models.py:882-906`（模型 `PartInternalPriceBreak`），6 列。表名 part_partinternalpricebreak 来自 `Meta.db_table`（默认命名是 pricing_partinternalpricebreak）。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `updated` | `updated` | `DateTimeField` | 自动更新时间（auto_now） | — | Timestamp of last update |
| `quantity` | `quantity` | `RoundingDecimalField(max_digits=15, decimal_places=5)` | 非空；默认 `1` | — | Price break quantity |
| `price` | `price` | `InvenTreeModelMoneyField(max_digits=19, decimal_places=6)` | — | — | Unit price at specified quantity |
| `price_currency` | `price_currency` | `djmoney CurrencyField(max_length=3)` | 非空；默认 `''`；自动生成（djmoney） | — | MoneyField `price` 自动生成的币种列 |
| `part_id` | `part` | `models.ForeignKey` | 非空；外键 → `part_part.id`（CASCADE） | `part_partinternalpricebreak_part_id_cd598ab5`（Django 自动建） | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`part_id`、`quantity`。

## 来源

- [1] [oss] inventree/InvenTree（MIT）commit `09fc2a3` 的 `src/backend/InvenTree/` 下各 app 的 `models.py` 与 `generic/models/`：各表的「来源」行给出模型类所在的文件与行号（路径相对 `src/backend/InvenTree/`，与全景、深读同一口径）。表名、列名、索引与约束名的派生规则移植自 InvenTree 固定的 Django 5.2（`django/db/models/options.py`、`django/db/models/fields/related.py`、`django/db/models/indexes.py`、`django/db/backends/base/schema.py`、`django/db/backends/utils.py`）。django-mptt（0.21.1）、djmoney、django-auditlog、rest-framework-token 注入的列与 django-auditlog Meta 里的索引，定义逐条对照本项目各 app 迁移文件的记录。
