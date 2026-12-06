# InvenTree 表结构：订单域

> 表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/inventory-inventree.mjs` 从源码提取，不做概括。 [1]

> 基线：inventree/InvenTree @ commit 09fc2a3（master 只读快照，经 GitHub tarball 获取）。本文 `路径:行号` 相对快照内 `src/backend/InvenTree/` 目录，只对该 commit 有效 [1]。

本子域 14 张表。读法与取舍见 [orders](../orders.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`，其余列与字段同名；写 `db_column=` 或 `Meta.db_table` 时以声明为准。
- **Django 字段**：模型类里的字段名。继承自 abstract 基类与 mixin（`InvenTreeMetadataMixin`、`BaseInvenTreeSetting`、`Order`、`PriceBreak` 等）的字段按继承顺序排在最前面；django-mptt 由 metaclass 注入的树列（level/lft/rght/tree_id/parent）排在本模型自己的列之后。
- **字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、max_digits 等，类内常量已展开）。主数据库 PostgreSQL 下列类型的映射（Django 5.2）：AutoField→serial、BigAutoField→bigserial、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、BigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、TextField→text、URLField→varchar(max_length)、UUIDField→uuid、JSONField→jsonb、DateTimeField→timestamp with time zone、DateField→date、DecimalField/RoundingDecimalField→numeric(max_digits, decimal_places)、GenericIPAddressField→inet、TreeForeignKey（django-mptt）随目标主键；InvenTree 自定义字段（InvenTreeURLField、InvenTreeQuantityField 等）的类型随其 Django 基类；MoneyField（djmoney）是 numeric 并自动生成 `<列>_currency` 币种列；BitField 不在本项目使用。
- **约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now_add`/`auto_now` 的列由 Django 在创建/保存时写入。`blank`、`validators`、`verbose_name` 只影响校验与展示，不进列清单。
- **索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`；ForeignKey 默认带单列索引，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`（摘要 = names_digest：对表名、列名、后缀做 MD5 取前缀）；`unique_together` 生成无名的唯一约束。复合、带条件、表达式索引在「索引明细」里展开列顺序与条件。

## order_purchaseorder

来源：`order/models.py:689-1491`（模型 `PurchaseOrder`），29 列。迁移账本核对：迁移里还建着模型源码已不声明的列 `status_custom_key`（order/migrations/0031_auto_20200426_0612_squashed_0112_alter_salesorderlineitem_part.py:959 建）；截至 `order/migrations/0124_purchaseorder_delivery_address.py` 的迁移账本里没有删除这些列的迁移，列清单仍按模型源码照录。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `reference_int` | `reference_int` | `BigIntegerField` | 非空；默认 `0` | — | — |
| `barcode_data` | `barcode_data` | `CharField(max_length=500)` | 非空 | — | Third party barcode data |
| `barcode_hash` | `barcode_hash` | `CharField(max_length=128)` | 非空 | — | Unique hash of barcode data |
| `description` | `description` | `CharField(max_length=250)` | 非空 | — | Order description (optional) |
| `project_code_id` | `project_code` | `models.ForeignKey` | 外键 → `common_projectcode.id`（SET_NULL） | `order_purchaseorder_project_code_id_355d11a9`（Django 自动建） | Select project code for this order |
| `link` | `link` | `InvenTreeURLField(max_length=2000)` | 非空 | — | Link to external page |
| `start_date` | `start_date` | `DateField` | — | — | Scheduled start date for this order |
| `target_date` | `target_date` | `DateField` | — | — | Expected date for order delivery. Order will be overdue after this date. |
| `creation_date` | `creation_date` | `DateField` | — | — | — |
| `created_by_id` | `created_by` | `models.ForeignKey` | 外键 → `auth_user.id`（SET_NULL） | `order_purchaseorder_created_by_id_2766f843`（Django 自动建） | — |
| `issue_date` | `issue_date` | `DateField` | — | — | Date order was issued |
| `updated_at` | `updated_at` | `DateTimeField` | — | — | Timestamp of last update |
| `responsible_id` | `responsible` | `models.ForeignKey` | 外键 → `users_owner.id`（SET_NULL） | `order_purchaseorder_responsible_id_3ce611b8`（Django 自动建） | User or group responsible for this order |
| `contact_id` | `contact` | `models.ForeignKey` | 外键 → `company_contact.id`（SET_NULL） | `order_purchaseorder_contact_id_c62aabc1`（Django 自动建） | Point of contact for this order |
| `address_id` | `address` | `models.ForeignKey` | 外键 → `company_address.id`（SET_NULL） | `order_purchaseorder_address_id_6e1749b0`（Django 自动建） | Supplier address for this order |
| `total_price` | `total_price` | `InvenTreeModelMoneyField` | — | — | Total price for this order |
| `total_price_currency` | `total_price_currency` | `djmoney CurrencyField(max_length=3)` | 非空；默认 `''`；自动生成（djmoney） | — | MoneyField `total_price` 自动生成的币种列 |
| `order_currency` | `order_currency` | `CharField(max_length=3)` | — | — | Currency for this order (leave blank to use company default) |
| `reference` | `reference` | `CharField(max_length=64)` | 非空；唯一；默认 `order.validators.generate_next_purchase_order_reference` | — | Order reference |
| `status` | `status` | `InvenTreeCustomStatusModelField(choices=PurchaseOrderStatus.items())` | 非空；默认 `PurchaseOrderStatus.PENDING.value` | — | Purchase order status |
| `supplier_id` | `supplier` | `models.ForeignKey` | 外键 → `company_company.id`（SET_NULL） | `order_purchaseorder_supplier_id_dafda74c`（Django 自动建） | Company from which the items are being ordered |
| `supplier_reference` | `supplier_reference` | `CharField(max_length=64)` | 非空 | — | Supplier order reference code |
| `received_by_id` | `received_by` | `models.ForeignKey` | 外键 → `auth_user.id`（SET_NULL） | `order_purchaseorder_received_by_id_8ea8270b`（Django 自动建） | — |
| `complete_date` | `complete_date` | `DateField` | — | — | Date order was completed |
| `destination_id` | `destination` | `TreeForeignKey` | 外键 → `stock_stocklocation.id`（SET_NULL） | `order_purchaseorder_destination_id_811615be`（Django 自动建） | Destination for received items |
| `receiving_company_id` | `receiving_company` | `models.ForeignKey` | 默认 `default_internal_company`；外键 → `company_company.id`（SET_NULL） | `order_purchaseorder_receiving_company_id_73f23fb3`（Django 自动建） | Internal company which is receiving the items |
| `delivery_address_id` | `delivery_address` | `models.ForeignKey` | 外键 → `company_address.id`（SET_NULL） | `order_purchaseorder_delivery_address_id_38a2a6c3`（Django 自动建） | Delivery address for this order |

关联字段（不建列）：

- `tags`（django-taggit TaggableManager，经共享中间表 `taggit_taggeditem`，不建本表列）
- `notes_list`（GenericRelation GenericRelation( 'common.Note', content_type_field='model_type', object_id_field='model_id' )，不建列）
- `parameters_list`（GenericRelation GenericRelation( 'common.Parameter', content_type_field='model_type', object_id_field='model_id' )，不建列）

## order_salesorder

来源：`order/models.py:1506-2183`（模型 `SalesOrder`），26 列。迁移账本核对：迁移里还建着模型源码已不声明的列 `status_custom_key`（order/migrations/0031_auto_20200426_0612_squashed_0112_alter_salesorderlineitem_part.py:964 建）；截至 `order/migrations/0124_purchaseorder_delivery_address.py` 的迁移账本里没有删除这些列的迁移，列清单仍按模型源码照录。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `reference_int` | `reference_int` | `BigIntegerField` | 非空；默认 `0` | — | — |
| `barcode_data` | `barcode_data` | `CharField(max_length=500)` | 非空 | — | Third party barcode data |
| `barcode_hash` | `barcode_hash` | `CharField(max_length=128)` | 非空 | — | Unique hash of barcode data |
| `description` | `description` | `CharField(max_length=250)` | 非空 | — | Order description (optional) |
| `project_code_id` | `project_code` | `models.ForeignKey` | 外键 → `common_projectcode.id`（SET_NULL） | `order_salesorder_project_code_id_e5d59ce0`（Django 自动建） | Select project code for this order |
| `link` | `link` | `InvenTreeURLField(max_length=2000)` | 非空 | — | Link to external page |
| `start_date` | `start_date` | `DateField` | — | — | Scheduled start date for this order |
| `target_date` | `target_date` | `DateField` | — | — | Expected date for order delivery. Order will be overdue after this date. |
| `creation_date` | `creation_date` | `DateField` | — | — | — |
| `created_by_id` | `created_by` | `models.ForeignKey` | 外键 → `auth_user.id`（SET_NULL） | `order_salesorder_created_by_id_1d505e87`（Django 自动建） | — |
| `issue_date` | `issue_date` | `DateField` | — | — | Date order was issued |
| `updated_at` | `updated_at` | `DateTimeField` | — | — | Timestamp of last update |
| `responsible_id` | `responsible` | `models.ForeignKey` | 外键 → `users_owner.id`（SET_NULL） | `order_salesorder_responsible_id_9baf98e3`（Django 自动建） | User or group responsible for this order |
| `contact_id` | `contact` | `models.ForeignKey` | 外键 → `company_contact.id`（SET_NULL） | `order_salesorder_contact_id_30e6ba72`（Django 自动建） | Point of contact for this order |
| `address_id` | `address` | `models.ForeignKey` | 外键 → `company_address.id`（SET_NULL） | `order_salesorder_address_id_44a9a939`（Django 自动建） | Company address for this order |
| `total_price` | `total_price` | `InvenTreeModelMoneyField` | — | — | Total price for this order |
| `total_price_currency` | `total_price_currency` | `djmoney CurrencyField(max_length=3)` | 非空；默认 `''`；自动生成（djmoney） | — | MoneyField `total_price` 自动生成的币种列 |
| `order_currency` | `order_currency` | `CharField(max_length=3)` | — | — | Currency for this order (leave blank to use company default) |
| `reference` | `reference` | `CharField(max_length=64)` | 非空；唯一；默认 `order.validators.generate_next_sales_order_reference` | — | Order reference |
| `customer_id` | `customer` | `models.ForeignKey` | 外键 → `company_company.id`（SET_NULL） | `order_salesorder_customer_id_4af66abf`（Django 自动建） | Company to which the items are being sold |
| `status` | `status` | `InvenTreeCustomStatusModelField(choices=SalesOrderStatus.items())` | 非空；默认 `SalesOrderStatus.PENDING.value` | — | Sales order status |
| `customer_reference` | `customer_reference` | `CharField(max_length=64)` | 非空 | — | Customer order reference code |
| `shipment_date` | `shipment_date` | `DateField` | — | — | — |
| `shipped_by_id` | `shipped_by` | `models.ForeignKey` | 外键 → `auth_user.id`（SET_NULL） | `order_salesorder_shipped_by_id_cb5d079a`（Django 自动建） | — |

关联字段（不建列）：

- `tags`（django-taggit TaggableManager，经共享中间表 `taggit_taggeditem`，不建本表列）
- `notes_list`（GenericRelation GenericRelation( 'common.Note', content_type_field='model_type', object_id_field='model_id' )，不建列）
- `parameters_list`（GenericRelation GenericRelation( 'common.Parameter', content_type_field='model_type', object_id_field='model_id' )，不建列）

## order_returnorder

来源：`order/models.py:3446-3772`（模型 `ReturnOrder`），25 列。迁移账本核对：迁移里还建着模型源码已不声明的列 `status_custom_key`（order/migrations/0031_auto_20200426_0612_squashed_0112_alter_salesorderlineitem_part.py:716 建）；截至 `order/migrations/0124_purchaseorder_delivery_address.py` 的迁移账本里没有删除这些列的迁移，列清单仍按模型源码照录。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `reference_int` | `reference_int` | `BigIntegerField` | 非空；默认 `0` | — | — |
| `barcode_data` | `barcode_data` | `CharField(max_length=500)` | 非空 | — | Third party barcode data |
| `barcode_hash` | `barcode_hash` | `CharField(max_length=128)` | 非空 | — | Unique hash of barcode data |
| `description` | `description` | `CharField(max_length=250)` | 非空 | — | Order description (optional) |
| `project_code_id` | `project_code` | `models.ForeignKey` | 外键 → `common_projectcode.id`（SET_NULL） | `order_returnorder_project_code_id_31dc78db`（Django 自动建） | Select project code for this order |
| `link` | `link` | `InvenTreeURLField(max_length=2000)` | 非空 | — | Link to external page |
| `start_date` | `start_date` | `DateField` | — | — | Scheduled start date for this order |
| `target_date` | `target_date` | `DateField` | — | — | Expected date for order delivery. Order will be overdue after this date. |
| `creation_date` | `creation_date` | `DateField` | — | — | — |
| `created_by_id` | `created_by` | `models.ForeignKey` | 外键 → `auth_user.id`（SET_NULL） | `order_returnorder_created_by_id_223fd55c`（Django 自动建） | — |
| `issue_date` | `issue_date` | `DateField` | — | — | Date order was issued |
| `updated_at` | `updated_at` | `DateTimeField` | — | — | Timestamp of last update |
| `responsible_id` | `responsible` | `models.ForeignKey` | 外键 → `users_owner.id`（SET_NULL） | `order_returnorder_responsible_id_19db2f48`（Django 自动建） | User or group responsible for this order |
| `contact_id` | `contact` | `models.ForeignKey` | 外键 → `company_contact.id`（SET_NULL） | `order_returnorder_contact_id_a843848f`（Django 自动建） | Point of contact for this order |
| `address_id` | `address` | `models.ForeignKey` | 外键 → `company_address.id`（SET_NULL） | `order_returnorder_address_id_87bbe495`（Django 自动建） | Company address for this order |
| `total_price` | `total_price` | `InvenTreeModelMoneyField` | — | — | Total price for this order |
| `total_price_currency` | `total_price_currency` | `djmoney CurrencyField(max_length=3)` | 非空；默认 `''`；自动生成（djmoney） | — | MoneyField `total_price` 自动生成的币种列 |
| `order_currency` | `order_currency` | `CharField(max_length=3)` | — | — | Currency for this order (leave blank to use company default) |
| `reference` | `reference` | `CharField(max_length=64)` | 非空；唯一；默认 `order.validators.generate_next_return_order_reference` | — | Return Order reference |
| `customer_id` | `customer` | `models.ForeignKey` | 外键 → `company_company.id`（SET_NULL） | `order_returnorder_customer_id_4fcc3aea`（Django 自动建） | Company from which items are being returned |
| `status` | `status` | `InvenTreeCustomStatusModelField(choices=ReturnOrderStatus.items())` | 非空；默认 `ReturnOrderStatus.PENDING.value` | — | Return order status |
| `customer_reference` | `customer_reference` | `CharField(max_length=64)` | 非空 | — | Customer order reference code |
| `complete_date` | `complete_date` | `DateField` | — | — | Date order was completed |

关联字段（不建列）：

- `tags`（django-taggit TaggableManager，经共享中间表 `taggit_taggeditem`，不建本表列）
- `notes_list`（GenericRelation GenericRelation( 'common.Note', content_type_field='model_type', object_id_field='model_id' )，不建列）
- `parameters_list`（GenericRelation GenericRelation( 'common.Parameter', content_type_field='model_type', object_id_field='model_id' )，不建列）

## order_transferorder

来源：`order/models.py:3923-4252`（模型 `TransferOrder`），23 列。迁移账本核对：迁移里还建着模型源码已不声明的列 `status_custom_key`（order/migrations/0118_transferorder.py:298 建）；截至 `order/migrations/0124_purchaseorder_delivery_address.py` 的迁移账本里没有删除这些列的迁移，列清单仍按模型源码照录。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `reference_int` | `reference_int` | `BigIntegerField` | 非空；默认 `0` | — | — |
| `barcode_data` | `barcode_data` | `CharField(max_length=500)` | 非空 | — | Third party barcode data |
| `barcode_hash` | `barcode_hash` | `CharField(max_length=128)` | 非空 | — | Unique hash of barcode data |
| `description` | `description` | `CharField(max_length=250)` | 非空 | — | Order description (optional) |
| `project_code_id` | `project_code` | `models.ForeignKey` | 外键 → `common_projectcode.id`（SET_NULL） | `order_transferorder_project_code_id_a44f9f87`（Django 自动建） | Select project code for this order |
| `link` | `link` | `InvenTreeURLField(max_length=2000)` | 非空 | — | Link to external page |
| `start_date` | `start_date` | `DateField` | — | — | Scheduled start date for this order |
| `target_date` | `target_date` | `DateField` | — | — | Expected date for order delivery. Order will be overdue after this date. |
| `creation_date` | `creation_date` | `DateField` | — | — | — |
| `created_by_id` | `created_by` | `models.ForeignKey` | 外键 → `auth_user.id`（SET_NULL） | `order_transferorder_created_by_id_bd4b6fba`（Django 自动建） | — |
| `issue_date` | `issue_date` | `DateField` | — | — | Date order was issued |
| `updated_at` | `updated_at` | `DateTimeField` | — | — | Timestamp of last update |
| `responsible_id` | `responsible` | `models.ForeignKey` | 外键 → `users_owner.id`（SET_NULL） | `order_transferorder_responsible_id_81717e55`（Django 自动建） | User or group responsible for this order |
| `contact_id` | `contact` | `models.ForeignKey` | 外键 → `company_contact.id`（SET_NULL） | `order_transferorder_contact_id_ae95f490`（Django 自动建） | Point of contact for this order |
| `address_id` | `address` | `models.ForeignKey` | 外键 → `company_address.id`（SET_NULL） | `order_transferorder_address_id_90723d33`（Django 自动建） | Company address for this order |
| `reference` | `reference` | `CharField(max_length=64)` | 非空；唯一；默认 `order.validators.generate_next_transfer_order_reference` | — | Transfer Order Reference |
| `status` | `status` | `InvenTreeCustomStatusModelField(choices=TransferOrderStatus.items())` | 非空；默认 `TransferOrderStatus.PENDING.value` | — | Transfer order status |
| `take_from_id` | `take_from` | `models.ForeignKey` | 外键 → `stock_stocklocation.id`（SET_NULL） | `order_transferorder_take_from_id_c8e297fa`（Django 自动建） | Source for transferred items |
| `destination_id` | `destination` | `models.ForeignKey` | 外键 → `stock_stocklocation.id`（SET_NULL） | `order_transferorder_destination_id_681f27e0`（Django 自动建） | Destination for transferred items |
| `consume` | `consume` | `BooleanField` | 非空；默认 `False` | — | Rather than transfer the stock to the destination, "consume" it, by removing transferred quantity from the allocated stock item |
| `complete_date` | `complete_date` | `DateField` | — | — | Date order was completed |

关联字段（不建列）：

- `tags`（django-taggit TaggableManager，经共享中间表 `taggit_taggeditem`，不建本表列）
- `notes_list`（GenericRelation GenericRelation( 'common.Note', content_type_field='model_type', object_id_field='model_id' )，不建列）
- `parameters_list`（GenericRelation GenericRelation( 'common.Parameter', content_type_field='model_type', object_id_field='model_id' )，不建列）

## order_purchaseorderlineitem

来源：`order/models.py:2384-2577`（模型 `PurchaseOrderLineItem`），18 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `quantity` | `quantity` | `RoundingDecimalField(max_digits=15, decimal_places=5)` | 非空；默认 `1` | — | Item quantity |
| `discount` | `discount` | `DecimalField(max_digits=5, decimal_places=2)` | 非空；默认 `0` | — | Discount percentage applied to this line item (0-100) |
| `line` | `line` | `CharField(max_length=20)` | 非空；默认 `''` | — | Line number for this item (optional) |
| `line_int` | `line_int` | `IntegerField` | 非空；默认 `0` | — | — |
| `reference` | `reference` | `CharField(max_length=100)` | 非空 | — | Line item reference |
| `notes` | `notes` | `CharField(max_length=500)` | 非空 | — | Line item notes |
| `link` | `link` | `InvenTreeURLField(max_length=2000)` | 非空 | — | Link to external page |
| `target_date` | `target_date` | `DateField` | — | — | Target date for this line item (leave blank to use the target date from the order) |
| `project_code_id` | `project_code` | `models.ForeignKey` | 外键 → `common_projectcode.id`（SET_NULL） | `order_purchaseorderlineitem_project_code_id_4a91afd0`（Django 自动建） | Select project code for this order |
| `order_id` | `order` | `models.ForeignKey` | 非空；外键 → `order_purchaseorder.id`（CASCADE） | `order_purchaseorderlineitem_order_id_04c66f05`（Django 自动建） | Purchase Order |
| `part_id` | `part` | `models.ForeignKey` | 外键 → `part_supplierpart.id`（SET_NULL） | `order_purchaseorderlineitem_part_id_e2d39c35`（Django 自动建） | Supplier part |
| `received` | `received` | `DecimalField(max_digits=15, decimal_places=5)` | 非空；默认 `0` | — | Number of items received |
| `purchase_price` | `purchase_price` | `InvenTreeModelMoneyField(max_digits=19, decimal_places=6)` | — | — | Unit purchase price |
| `purchase_price_currency` | `purchase_price_currency` | `djmoney CurrencyField(max_length=3)` | 非空；默认 `''`；自动生成（djmoney） | — | MoneyField `purchase_price` 自动生成的币种列 |
| `build_order_id` | `build_order` | `models.ForeignKey` | 外键 → `build_build.id`（SET_NULL） | `order_purchaseorderlineitem_build_order_id_169fa66f`（Django 自动建） | External Build Order to be fulfilled by this line item |
| `destination_id` | `destination` | `TreeForeignKey` | 外键 → `stock_stocklocation.id`（SET_NULL） | `order_purchaseorderlineitem_destination_id_9c9ac5aa`（Django 自动建） | Destination for received items |

## order_salesorderlineitem

来源：`order/models.py:2606-2743`（模型 `SalesOrderLineItem`），16 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `quantity` | `quantity` | `RoundingDecimalField(max_digits=15, decimal_places=5)` | 非空；默认 `1` | — | Item quantity |
| `discount` | `discount` | `DecimalField(max_digits=5, decimal_places=2)` | 非空；默认 `0` | — | Discount percentage applied to this line item (0-100) |
| `line` | `line` | `CharField(max_length=20)` | 非空；默认 `''` | — | Line number for this item (optional) |
| `line_int` | `line_int` | `IntegerField` | 非空；默认 `0` | — | — |
| `reference` | `reference` | `CharField(max_length=100)` | 非空 | — | Line item reference |
| `notes` | `notes` | `CharField(max_length=500)` | 非空 | — | Line item notes |
| `link` | `link` | `InvenTreeURLField(max_length=2000)` | 非空 | — | Link to external page |
| `target_date` | `target_date` | `DateField` | — | — | Target date for this line item (leave blank to use the target date from the order) |
| `project_code_id` | `project_code` | `models.ForeignKey` | 外键 → `common_projectcode.id`（SET_NULL） | `order_salesorderlineitem_project_code_id_2d5a9e25`（Django 自动建） | Select project code for this order |
| `order_id` | `order` | `models.ForeignKey` | 非空；外键 → `order_salesorder.id`（CASCADE） | `order_salesorderlineitem_order_id_0b95f54d`（Django 自动建） | Sales Order |
| `part_id` | `part` | `models.ForeignKey` | 外键 → `part_part.id`（SET_NULL） | `order_salesorderlineitem_part_id_589eb5de`（Django 自动建） | Part |
| `sale_price` | `sale_price` | `InvenTreeModelMoneyField(max_digits=19, decimal_places=6)` | — | — | Unit sale price |
| `sale_price_currency` | `sale_price_currency` | `djmoney CurrencyField(max_length=3)` | 非空；默认 `''`；自动生成（djmoney） | — | MoneyField `sale_price` 自动生成的币种列 |
| `shipped` | `shipped` | `RoundingDecimalField(max_digits=15, decimal_places=5)` | 非空；默认 `0` | — | Shipped quantity |

## order_returnorderlineitem

来源：`order/models.py:3775-3898`（模型 `ReturnOrderLineItem`），17 列。迁移账本核对：迁移里还建着模型源码已不声明的列 `outcome_custom_key`（order/migrations/0031_auto_20200426_0612_squashed_0112_alter_salesorderlineitem_part.py:925 建）；截至 `order/migrations/0124_purchaseorder_delivery_address.py` 的迁移账本里没有删除这些列的迁移，列清单仍按模型源码照录。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `quantity` | `quantity` | `DecimalField(max_digits=15, decimal_places=5)` | 非空；默认 `1` | — | Quantity to return |
| `discount` | `discount` | `DecimalField(max_digits=5, decimal_places=2)` | 非空；默认 `0` | — | Discount percentage applied to this line item (0-100) |
| `line` | `line` | `CharField(max_length=20)` | 非空；默认 `''` | — | Line number for this item (optional) |
| `line_int` | `line_int` | `IntegerField` | 非空；默认 `0` | — | — |
| `reference` | `reference` | `CharField(max_length=100)` | 非空 | — | Line item reference |
| `notes` | `notes` | `CharField(max_length=500)` | 非空 | — | Line item notes |
| `link` | `link` | `InvenTreeURLField(max_length=2000)` | 非空 | — | Link to external page |
| `target_date` | `target_date` | `DateField` | — | — | Target date for this line item (leave blank to use the target date from the order) |
| `project_code_id` | `project_code` | `models.ForeignKey` | 外键 → `common_projectcode.id`（SET_NULL） | `order_returnorderlineitem_project_code_id_4e453368`（Django 自动建） | Select project code for this order |
| `order_id` | `order` | `models.ForeignKey` | 非空；外键 → `order_returnorder.id`（CASCADE） | `order_returnorderlineitem_order_id_c89168a1`（Django 自动建） | Return Order |
| `item_id` | `item` | `models.ForeignKey` | 非空；外键 → `stock_stockitem.id`（CASCADE） | `order_returnorderlineitem_item_id_e262e5c2`（Django 自动建） | Select item to return from customer |
| `received_date` | `received_date` | `DateField` | — | — | The date this return item was received |
| `outcome` | `outcome` | `InvenTreeCustomStatusModelField(choices=ReturnOrderLineStatus.items())` | 非空；默认 `ReturnOrderLineStatus.PENDING.value` | — | Outcome for this line item |
| `price` | `price` | `InvenTreeModelMoneyField` | — | — | Cost associated with return or repair for this line item |
| `price_currency` | `price_currency` | `djmoney CurrencyField(max_length=3)` | 非空；默认 `''`；自动生成（djmoney） | — | MoneyField `price` 自动生成的币种列 |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`order_id`、`item_id`。

## order_transferorderlineitem

来源：`order/models.py:4255-4348`（模型 `TransferOrderLineItem`），14 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `quantity` | `quantity` | `RoundingDecimalField(max_digits=15, decimal_places=5)` | 非空；默认 `1` | — | Item quantity |
| `discount` | `discount` | `DecimalField(max_digits=5, decimal_places=2)` | 非空；默认 `0` | — | Discount percentage applied to this line item (0-100) |
| `line` | `line` | `CharField(max_length=20)` | 非空；默认 `''` | — | Line number for this item (optional) |
| `line_int` | `line_int` | `IntegerField` | 非空；默认 `0` | — | — |
| `reference` | `reference` | `CharField(max_length=100)` | 非空 | — | Line item reference |
| `notes` | `notes` | `CharField(max_length=500)` | 非空 | — | Line item notes |
| `link` | `link` | `InvenTreeURLField(max_length=2000)` | 非空 | — | Link to external page |
| `target_date` | `target_date` | `DateField` | — | — | Target date for this line item (leave blank to use the target date from the order) |
| `project_code_id` | `project_code` | `models.ForeignKey` | 外键 → `common_projectcode.id`（SET_NULL） | `order_transferorderlineitem_project_code_id_42968746`（Django 自动建） | Select project code for this order |
| `order_id` | `order` | `models.ForeignKey` | 非空；外键 → `order_transferorder.id`（CASCADE） | `order_transferorderlineitem_order_id_842e0e67`（Django 自动建） | Transfer Order |
| `part_id` | `part` | `models.ForeignKey` | 外键 → `part_part.id`（SET_NULL） | `order_transferorderlineitem_part_id_849ddd6a`（Django 自动建） | Part |
| `transferred` | `transferred` | `RoundingDecimalField(max_digits=15, decimal_places=5)` | 非空；默认 `0` | — | transferred quantity |

## order_purchaseorderextraline

来源：`order/models.py:2580-2603`（模型 `PurchaseOrderExtraLine`），16 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `quantity` | `quantity` | `RoundingDecimalField(max_digits=15, decimal_places=5)` | 非空；默认 `1` | — | Item quantity |
| `discount` | `discount` | `DecimalField(max_digits=5, decimal_places=2)` | 非空；默认 `0` | — | Discount percentage applied to this line item (0-100) |
| `line` | `line` | `CharField(max_length=20)` | 非空；默认 `''` | — | Line number for this item (optional) |
| `line_int` | `line_int` | `IntegerField` | 非空；默认 `0` | — | — |
| `reference` | `reference` | `CharField(max_length=100)` | 非空 | — | Line item reference |
| `notes` | `notes` | `CharField(max_length=500)` | 非空 | — | Line item notes |
| `link` | `link` | `InvenTreeURLField(max_length=2000)` | 非空 | — | Link to external page |
| `target_date` | `target_date` | `DateField` | — | — | Target date for this line item (leave blank to use the target date from the order) |
| `project_code_id` | `project_code` | `models.ForeignKey` | 外键 → `common_projectcode.id`（SET_NULL） | `order_purchaseorderextraline_project_code_id_07726df8`（Django 自动建） | Select project code for this order |
| `description` | `description` | `CharField(max_length=250)` | 非空 | — | Line item description (optional) |
| `context` | `context` | `JSONField` | — | — | Additional context for this line |
| `price` | `price` | `InvenTreeModelMoneyField(max_digits=19, decimal_places=6)` | — | — | Unit price |
| `price_currency` | `price_currency` | `djmoney CurrencyField(max_length=3)` | 非空；默认 `''`；自动生成（djmoney） | — | MoneyField `price` 自动生成的币种列 |
| `order_id` | `order` | `models.ForeignKey` | 非空；外键 → `order_purchaseorder.id`（CASCADE） | `order_purchaseorderextraline_order_id_aa106bf9`（Django 自动建） | Purchase Order |

## order_salesorderextraline

来源：`order/models.py:3267-3290`（模型 `SalesOrderExtraLine`），16 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `quantity` | `quantity` | `RoundingDecimalField(max_digits=15, decimal_places=5)` | 非空；默认 `1` | — | Item quantity |
| `discount` | `discount` | `DecimalField(max_digits=5, decimal_places=2)` | 非空；默认 `0` | — | Discount percentage applied to this line item (0-100) |
| `line` | `line` | `CharField(max_length=20)` | 非空；默认 `''` | — | Line number for this item (optional) |
| `line_int` | `line_int` | `IntegerField` | 非空；默认 `0` | — | — |
| `reference` | `reference` | `CharField(max_length=100)` | 非空 | — | Line item reference |
| `notes` | `notes` | `CharField(max_length=500)` | 非空 | — | Line item notes |
| `link` | `link` | `InvenTreeURLField(max_length=2000)` | 非空 | — | Link to external page |
| `target_date` | `target_date` | `DateField` | — | — | Target date for this line item (leave blank to use the target date from the order) |
| `project_code_id` | `project_code` | `models.ForeignKey` | 外键 → `common_projectcode.id`（SET_NULL） | `order_salesorderextraline_project_code_id_02f00ad0`（Django 自动建） | Select project code for this order |
| `description` | `description` | `CharField(max_length=250)` | 非空 | — | Line item description (optional) |
| `context` | `context` | `JSONField` | — | — | Additional context for this line |
| `price` | `price` | `InvenTreeModelMoneyField(max_digits=19, decimal_places=6)` | — | — | Unit price |
| `price_currency` | `price_currency` | `djmoney CurrencyField(max_length=3)` | 非空；默认 `''`；自动生成（djmoney） | — | MoneyField `price` 自动生成的币种列 |
| `order_id` | `order` | `models.ForeignKey` | 非空；外键 → `order_salesorder.id`（CASCADE） | `order_salesorderextraline_order_id_07fad15c`（Django 自动建） | Sales Order |

## order_returnorderextraline

来源：`order/models.py:3901-3920`（模型 `ReturnOrderExtraLine`），16 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `quantity` | `quantity` | `RoundingDecimalField(max_digits=15, decimal_places=5)` | 非空；默认 `1` | — | Item quantity |
| `discount` | `discount` | `DecimalField(max_digits=5, decimal_places=2)` | 非空；默认 `0` | — | Discount percentage applied to this line item (0-100) |
| `line` | `line` | `CharField(max_length=20)` | 非空；默认 `''` | — | Line number for this item (optional) |
| `line_int` | `line_int` | `IntegerField` | 非空；默认 `0` | — | — |
| `reference` | `reference` | `CharField(max_length=100)` | 非空 | — | Line item reference |
| `notes` | `notes` | `CharField(max_length=500)` | 非空 | — | Line item notes |
| `link` | `link` | `InvenTreeURLField(max_length=2000)` | 非空 | — | Link to external page |
| `target_date` | `target_date` | `DateField` | — | — | Target date for this line item (leave blank to use the target date from the order) |
| `project_code_id` | `project_code` | `models.ForeignKey` | 外键 → `common_projectcode.id`（SET_NULL） | `order_returnorderextraline_project_code_id_35ebb04f`（Django 自动建） | Select project code for this order |
| `description` | `description` | `CharField(max_length=250)` | 非空 | — | Line item description (optional) |
| `context` | `context` | `JSONField` | — | — | Additional context for this line |
| `price` | `price` | `InvenTreeModelMoneyField(max_digits=19, decimal_places=6)` | — | — | Unit price |
| `price_currency` | `price_currency` | `djmoney CurrencyField(max_length=3)` | 非空；默认 `''`；自动生成（djmoney） | — | MoneyField `price` 自动生成的币种列 |
| `order_id` | `order` | `models.ForeignKey` | 非空；外键 → `order_returnorder.id`（CASCADE） | `order_returnorderextraline_order_id_f0823508`（Django 自动建） | Return Order |

## order_salesordershipment

来源：`order/models.py:2768-3264`（模型 `SalesOrderShipment`），14 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `barcode_data` | `barcode_data` | `CharField(max_length=500)` | 非空 | — | Third party barcode data |
| `barcode_hash` | `barcode_hash` | `CharField(max_length=128)` | 非空 | — | Unique hash of barcode data |
| `order_id` | `order` | `models.ForeignKey` | 非空；外键 → `order_salesorder.id`（CASCADE） | `order_salesordershipment_order_id_a8ee0056`（Django 自动建） 唯一约束 `` | Sales Order |
| `shipment_address_id` | `shipment_address` | `models.ForeignKey` | 外键 → `company_address.id`（SET_NULL） | `order_salesordershipment_shipment_address_id_84afa540`（Django 自动建） | Shipping address for this shipment |
| `contact_id` | `contact` | `models.ForeignKey` | 外键 → `company_contact.id`（SET_NULL） | `order_salesordershipment_contact_id_be159d57`（Django 自动建） | Point of contact for this shipment |
| `shipment_date` | `shipment_date` | `DateField` | — | — | Date of shipment |
| `delivery_date` | `delivery_date` | `DateField` | — | — | Date of delivery of shipment |
| `checked_by_id` | `checked_by` | `models.ForeignKey` | 外键 → `auth_user.id`（SET_NULL） | `order_salesordershipment_checked_by_id_c5cb6faf`（Django 自动建） | User who checked this shipment |
| `reference` | `reference` | `CharField(max_length=100)` | 非空；默认 `'1'` | 唯一约束 `` | Shipment number |
| `tracking_number` | `tracking_number` | `CharField(max_length=100)` | 非空 | — | Shipment tracking information |
| `invoice_number` | `invoice_number` | `CharField(max_length=100)` | 非空 | — | Reference number for associated invoice |
| `link` | `link` | `InvenTreeURLField(max_length=2000)` | 非空 | — | Link to external page |

关联字段（不建列）：

- `tags`（django-taggit TaggableManager，经共享中间表 `taggit_taggeditem`，不建本表列）
- `notes_list`（GenericRelation GenericRelation( 'common.Note', content_type_field='model_type', object_id_field='model_id' )，不建列）
- `parameters_list`（GenericRelation GenericRelation( 'common.Parameter', content_type_field='model_type', object_id_field='model_id' )，不建列）

## order_salesorderallocation

来源：`order/models.py:3293-3443`（模型 `SalesOrderAllocation`），5 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `line_id` | `line` | `models.ForeignKey` | 非空；外键 → `order_salesorderlineitem.id`（CASCADE） | `order_salesorderallocation_line_id_91c23327`（Django 自动建） | — |
| `shipment_id` | `shipment` | `models.ForeignKey` | 外键 → `order_salesordershipment.id`（CASCADE） | `order_salesorderallocation_shipment_id_48b7bae7`（Django 自动建） | Sales order shipment reference |
| `item_id` | `item` | `models.ForeignKey` | 非空；外键 → `stock_stockitem.id`（CASCADE） | `order_salesorderallocation_item_id_2a5c092f`（Django 自动建） | Select stock item to allocate |
| `quantity` | `quantity` | `RoundingDecimalField(max_digits=15, decimal_places=5)` | 非空；默认 `1` | — | Enter stock allocation quantity |

## order_transferorderallocation

来源：`order/models.py:4351-4548`（模型 `TransferOrderAllocation`），4 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `line_id` | `line` | `models.ForeignKey` | 非空；外键 → `order_transferorderlineitem.id`（CASCADE） | `order_transferorderallocation_line_id_70fee565`（Django 自动建） | — |
| `item_id` | `item` | `models.ForeignKey` | 非空；外键 → `stock_stockitem.id`（CASCADE） | `order_transferorderallocation_item_id_ae19fd51`（Django 自动建） | Select stock item to allocate |
| `quantity` | `quantity` | `RoundingDecimalField(max_digits=15, decimal_places=5)` | 非空；默认 `1` | — | Enter stock allocation quantity |

## 来源

- [1] [oss] inventree/InvenTree（MIT）commit `09fc2a3` 的 `src/backend/InvenTree/` 下各 app 的 `models.py` 与 `generic/models/`：各表的「来源」行给出模型类所在的文件与行号（路径相对 `src/backend/InvenTree/`，与全景、深读同一口径）。表名、列名、索引与约束名的派生规则移植自 InvenTree 固定的 Django 5.2（`django/db/models/options.py`、`django/db/models/fields/related.py`、`django/db/models/indexes.py`、`django/db/backends/base/schema.py`、`django/db/backends/utils.py`）。django-mptt（0.21.1）、djmoney、django-auditlog、rest-framework-token 注入的列与 django-auditlog Meta 里的索引，定义逐条对照本项目各 app 迁移文件的记录。
