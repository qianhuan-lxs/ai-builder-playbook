# InvenTree 表结构：库存域

> 表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/inventory-inventree.mjs` 从源码提取，不做概括。 [1]

> 基线：inventree/InvenTree @ commit 09fc2a3（master 只读快照，经 GitHub tarball 获取）。本文 `路径:行号` 相对快照内 `src/backend/InvenTree/` 目录，只对该 commit 有效 [1]。

本子域 4 张表。读法与取舍见 [stock](../stock.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`，其余列与字段同名；写 `db_column=` 或 `Meta.db_table` 时以声明为准。
- **Django 字段**：模型类里的字段名。继承自 abstract 基类与 mixin（`InvenTreeMetadataMixin`、`BaseInvenTreeSetting`、`Order`、`PriceBreak` 等）的字段按继承顺序排在最前面；django-mptt 由 metaclass 注入的树列（level/lft/rght/tree_id/parent）排在本模型自己的列之后。
- **字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、max_digits 等，类内常量已展开）。主数据库 PostgreSQL 下列类型的映射（Django 5.2）：AutoField→serial、BigAutoField→bigserial、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、BigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、TextField→text、URLField→varchar(max_length)、UUIDField→uuid、JSONField→jsonb、DateTimeField→timestamp with time zone、DateField→date、DecimalField/RoundingDecimalField→numeric(max_digits, decimal_places)、GenericIPAddressField→inet、TreeForeignKey（django-mptt）随目标主键；InvenTree 自定义字段（InvenTreeURLField、InvenTreeQuantityField 等）的类型随其 Django 基类；MoneyField（djmoney）是 numeric 并自动生成 `<列>_currency` 币种列；BitField 不在本项目使用。
- **约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now_add`/`auto_now` 的列由 Django 在创建/保存时写入。`blank`、`validators`、`verbose_name` 只影响校验与展示，不进列清单。
- **索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`；ForeignKey 默认带单列索引，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`（摘要 = names_digest：对表名、列名、后缀做 MD5 取前缀）；`unique_together` 生成无名的唯一约束。复合、带条件、表达式索引在「索引明细」里展开列顺序与条件。

## stock_stockitem

来源：`stock/models.py:448-3762`（模型 `StockItem`），31 列。迁移账本核对：迁移里还建着模型源码已不声明的列 `status_custom_key`（stock/migrations/0059_auto_20210404_2016_squashed_0116_alter_stockitem_link.py:389 建）；截至 `stock/migrations/0132_upload_size_validator.py` 的迁移账本里没有删除这些列的迁移，列清单仍按模型源码照录。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `updated` | `updated` | `DateTimeField` | 自动更新时间（auto_now） | — | Timestamp of last update |
| `barcode_data` | `barcode_data` | `CharField(max_length=500)` | 非空 | — | Third party barcode data |
| `barcode_hash` | `barcode_hash` | `CharField(max_length=128)` | 非空 | — | Unique hash of barcode data |
| `parent_id` | `parent` | `models.ForeignKey` | 外键 → `stock_stockitem.id`（SET_NULL） | `stock_stockitem_parent_id_d5bb01e7`（Django 自动建） | — |
| `part_id` | `part` | `models.ForeignKey` | 非空；外键 → `part_part.id`（CASCADE） | `stock_stockitem_part_id_e7807e9a`（Django 自动建） | Base part |
| `supplier_part_id` | `supplier_part` | `models.ForeignKey` | 外键 → `part_supplierpart.id`（SET_NULL） | `stock_stockitem_supplier_part_id_cbdd39e0`（Django 自动建） | Select a matching supplier part for this stock item |
| `location_id` | `location` | `TreeForeignKey` | 外键 → `stock_stocklocation.id`（DO_NOTHING） | `stock_stockitem_location_id_c9ddd15b`（Django 自动建） | Where is this stock item located? |
| `packaging` | `packaging` | `CharField(max_length=50)` | — | — | Packaging this stock item is stored in |
| `belongs_to_id` | `belongs_to` | `models.ForeignKey` | 外键 → `stock_stockitem.id`（CASCADE） | `stock_stockitem_belongs_to_id_21402c06`（Django 自动建） | Is this item installed in another item? |
| `customer_id` | `customer` | `models.ForeignKey` | 外键 → `company_company.id`（SET_NULL） | `stock_stockitem_customer_id_536111ff`（Django 自动建） | Customer |
| `serial` | `serial` | `CharField(max_length=100)` | — | — | Serial number for this item |
| `serial_int` | `serial_int` | `IntegerField` | 非空；默认 `0` | — | — |
| `link` | `link` | `InvenTreeURLField(max_length=2000)` | 非空 | — | Link to external URL |
| `batch` | `batch` | `CharField(max_length=100)` | 默认 `generate_batch_code` | — | Batch code for this stock item |
| `quantity` | `quantity` | `DecimalField(max_digits=15, decimal_places=5)` | 非空；默认 `1` | — | — |
| `build_id` | `build` | `models.ForeignKey` | 外键 → `build_build.id`（SET_NULL） | `stock_stockitem_build_id_9a45ed8e`（Django 自动建） | Build for this stock item |
| `consumed_by_id` | `consumed_by` | `models.ForeignKey` | 外键 → `build_build.id`（CASCADE） | `stock_stockitem_consumed_by_id_34cab2e1`（Django 自动建） | Build order which consumed this stock item |
| `is_building` | `is_building` | `BooleanField` | 非空；默认 `False` | — | — |
| `purchase_order_id` | `purchase_order` | `models.ForeignKey` | 外键 → `order_purchaseorder.id`（SET_NULL） | `stock_stockitem_purchase_order_id_1fb0e19a`（Django 自动建） | Purchase order for this stock item |
| `sales_order_id` | `sales_order` | `models.ForeignKey` | 外键 → `order_salesorder.id`（SET_NULL） | `stock_stockitem_sales_order_id_82bfcc30`（Django 自动建） | — |
| `expiry_date` | `expiry_date` | `DateField` | — | — | Expiry date for stock item. Stock will be considered expired after this date |
| `stocktake_date` | `stocktake_date` | `DateField` | — | — | — |
| `stocktake_user_id` | `stocktake_user` | `models.ForeignKey` | 外键 → `auth_user.id`（SET_NULL） | `stock_stockitem_stocktake_user_id_470598d1`（Django 自动建） | — |
| `creation_date` | `creation_date` | `DateTimeField` | 自动记录创建时间（auto_now_add） | — | Date that this stock item was created |
| `delete_on_deplete` | `delete_on_deplete` | `BooleanField` | 非空；默认 `default_delete_on_deplete` | — | Delete this Stock Item when stock is depleted |
| `status` | `status` | `InvenTreeCustomStatusModelField(choices=StockStatus.items())` | 非空；默认 `StockStatus.OK.value` | — | — |
| `purchase_price` | `purchase_price` | `InvenTreeModelMoneyField(max_digits=19, decimal_places=6)` | — | — | Single unit purchase price at time of purchase |
| `purchase_price_currency` | `purchase_price_currency` | `djmoney CurrencyField(max_length=3)` | 非空；默认 `''`；自动生成（djmoney） | — | MoneyField `purchase_price` 自动生成的币种列 |
| `owner_id` | `owner` | `models.ForeignKey` | 外键 → `users_owner.id`（SET_NULL） | `stock_stockitem_owner_id_4ac4e2fb`（Django 自动建） | Select Owner |

索引明细：

- 唯一约束 `stock_item_unique_part_serial`：`part_id`、`serial`；条件 `Q(serial__isnull=False) & ~Q(serial='')`。

关联字段（不建列）：

- `tags`（django-taggit TaggableManager，经共享中间表 `taggit_taggeditem`，不建本表列）
- `notes_list`（GenericRelation GenericRelation( 'common.Note', content_type_field='model_type', object_id_field='model_id' )，不建列）

## stock_stocklocation

来源：`stock/models.py:140-361`（模型 `StockLocation`），18 列。本表还带 django-mptt 的树列（parent 列由 mptt 注入）。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `name` | `name` | `CharField(max_length=100)` | 非空 | — | Name |
| `description` | `description` | `CharField(max_length=250)` | 非空 | — | Description (optional) |
| `parent_id` | `parent` | `TreeForeignKey` | 外键 → `stock_stocklocation.id`（DO_NOTHING） | `stock_stocklocation_parent_id_4bb2659b`（Django 自动建） | — |
| `pathstring` | `pathstring` | `CharField(max_length=250)` | 非空 | — | Path |
| `barcode_data` | `barcode_data` | `CharField(max_length=500)` | 非空 | — | Third party barcode data |
| `barcode_hash` | `barcode_hash` | `CharField(max_length=128)` | 非空 | — | Unique hash of barcode data |
| `icon` | `custom_icon` | `CharField(max_length=100)` | — | — | Icon (optional) |
| `owner_id` | `owner` | `models.ForeignKey` | 外键 → `users_owner.id`（SET_NULL） | `stock_stocklocation_owner_id_4e88b86d`（Django 自动建） | Select Owner |
| `structural` | `structural` | `BooleanField` | 非空；默认 `False` | — | Stock items may not be directly located into a structural stock locations, but may be located to child locations. |
| `external` | `external` | `BooleanField` | 非空；默认 `False` | — | This is an external stock location |
| `exclude_from_stock` | `exclude_from_stock` | `BooleanField` | 非空；默认 `False` | — | If checked, stock items in this location will not be counted in available stock |
| `location_type_id` | `location_type` | `models.ForeignKey` | 外键 → `stock_stocklocationtype.id`（SET_NULL） | `stock_stocklocation_location_type_id_d6d51279`（Django 自动建） | Stock location type of this location |
| `level` | `level` | `models.PositiveIntegerField(default=0)` | 非空；默认 `0` | — | — |
| `lft` | `lft` | `models.PositiveIntegerField(default=0)` | 非空；默认 `0` | — | — |
| `rght` | `rght` | `models.PositiveIntegerField(default=0)` | 非空；默认 `0` | — | — |
| `tree_id` | `tree_id` | `models.PositiveIntegerField(default=0)` | 非空；默认 `0` | `stock_stocklocation_tree_id_abdc982a`（Django 自动建） | — |

关联字段（不建列）：

- `tags`（django-taggit TaggableManager，经共享中间表 `taggit_taggeditem`，不建本表列）
- `parameters_list`（GenericRelation GenericRelation( 'common.Parameter', content_type_field='model_type', object_id_field='model_id' )，不建列）

## stock_stocklocationtype

来源：`stock/models.py:71-119`（模型 `StockLocationType`），5 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `name` | `name` | `CharField(max_length=100)` | 非空 | — | Name |
| `description` | `description` | `CharField(max_length=250)` | 非空 | — | Description (optional) |
| `icon` | `icon` | `CharField(max_length=100)` | 非空 | — | Default icon for all locations that have no icon set (optional) |

关联字段（不建列）：

- `parameters_list`（GenericRelation GenericRelation( 'common.Parameter', content_type_field='model_type', object_id_field='model_id' )，不建列）

## stock_stockitemtestresult

来源：`stock/models.py:3825-3964`（模型 `StockItemTestResult`），13 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `stock_item_id` | `stock_item` | `models.ForeignKey` | 非空；外键 → `stock_stockitem.id`（CASCADE） | `stock_stockitemtestresult_stock_item_id_78242344`（Django 自动建） | — |
| `template_id` | `template` | `models.ForeignKey` | 非空；外键 → `part_parttesttemplate.id`（CASCADE） | `stock_stockitemtestresult_template_id_5e08120e`（Django 自动建） | — |
| `result` | `result` | `BooleanField` | 非空；默认 `False` | — | Test result |
| `value` | `value` | `CharField(max_length=500)` | 非空 | — | Test output value |
| `attachment` | `attachment` | `FileField` | — | — | Test result attachment |
| `notes` | `notes` | `CharField(max_length=500)` | 非空 | — | Test notes |
| `user_id` | `user` | `models.ForeignKey` | 外键 → `auth_user.id`（SET_NULL） | `stock_stockitemtestresult_user_id_91b70ae0`（Django 自动建） | — |
| `test_station` | `test_station` | `CharField(max_length=500)` | 非空 | — | The identifier of the test station where the test was performed |
| `started_datetime` | `started_datetime` | `DateTimeField` | — | — | The timestamp of the test start |
| `finished_datetime` | `finished_datetime` | `DateTimeField` | — | — | The timestamp of the test finish |
| `date` | `date` | `DateTimeField` | 非空；默认 `InvenTree.helpers.current_time` | — | — |

## 来源

- [1] [oss] inventree/InvenTree（MIT）commit `09fc2a3` 的 `src/backend/InvenTree/` 下各 app 的 `models.py` 与 `generic/models/`：各表的「来源」行给出模型类所在的文件与行号（路径相对 `src/backend/InvenTree/`，与全景、深读同一口径）。表名、列名、索引与约束名的派生规则移植自 InvenTree 固定的 Django 5.2（`django/db/models/options.py`、`django/db/models/fields/related.py`、`django/db/models/indexes.py`、`django/db/backends/base/schema.py`、`django/db/backends/utils.py`）。django-mptt（0.21.1）、djmoney、django-auditlog、rest-framework-token 注入的列与 django-auditlog Meta 里的索引，定义逐条对照本项目各 app 迁移文件的记录。
