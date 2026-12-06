# InvenTree 表结构：生产工单域

> 表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/inventory-inventree.mjs` 从源码提取，不做概括。 [1]

> 基线：inventree/InvenTree @ commit 09fc2a3（master 只读快照，经 GitHub tarball 获取）。本文 `路径:行号` 相对快照内 `src/backend/InvenTree/` 目录，只对该 commit 有效 [1]。

本子域 3 张表。读法与取舍见 [build](../build.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`，其余列与字段同名；写 `db_column=` 或 `Meta.db_table` 时以声明为准。
- **Django 字段**：模型类里的字段名。继承自 abstract 基类与 mixin（`InvenTreeMetadataMixin`、`BaseInvenTreeSetting`、`Order`、`PriceBreak` 等）的字段按继承顺序排在最前面；django-mptt 由 metaclass 注入的树列（level/lft/rght/tree_id/parent）排在本模型自己的列之后。
- **字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、max_digits 等，类内常量已展开）。主数据库 PostgreSQL 下列类型的映射（Django 5.2）：AutoField→serial、BigAutoField→bigserial、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、BigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、TextField→text、URLField→varchar(max_length)、UUIDField→uuid、JSONField→jsonb、DateTimeField→timestamp with time zone、DateField→date、DecimalField/RoundingDecimalField→numeric(max_digits, decimal_places)、GenericIPAddressField→inet、TreeForeignKey（django-mptt）随目标主键；InvenTree 自定义字段（InvenTreeURLField、InvenTreeQuantityField 等）的类型随其 Django 基类；MoneyField（djmoney）是 numeric 并自动生成 `<列>_currency` 币种列；BitField 不在本项目使用。
- **约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now_add`/`auto_now` 的列由 Django 在创建/保存时写入。`blank`、`validators`、`verbose_name` 只影响校验与展示，不进列清单。
- **索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`；ForeignKey 默认带单列索引，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`（摘要 = names_digest：对表名、列名、后缀做 MD5 取前缀）；`unique_together` 生成无名的唯一约束。复合、带条件、表达式索引在「索引明细」里展开列顺序与条件。

## build_build

来源：`build/models.py:105-2191`（模型 `Build`），31 列。迁移账本核对：迁移里还建着模型源码已不声明的列 `status_custom_key`（build/migrations/0017_auto_20200426_0612_squashed_0058_buildline_consumed.py:292 建）；截至 `build/migrations/0060_remove_build_notes.py` 的迁移账本里没有删除这些列的迁移，列清单仍按模型源码照录。本表还带 django-mptt 的树列（parent 列由 mptt 注入）。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `reference_int` | `reference_int` | `BigIntegerField` | 非空；默认 `0` | — | — |
| `barcode_data` | `barcode_data` | `CharField(max_length=500)` | 非空 | — | Third party barcode data |
| `barcode_hash` | `barcode_hash` | `CharField(max_length=128)` | 非空 | — | Unique hash of barcode data |
| `reference` | `reference` | `CharField(max_length=64)` | 非空；唯一；默认 `generate_next_build_reference` | — | Build Order Reference |
| `title` | `title` | `CharField(max_length=100)` | 非空 | — | Brief description of the build (optional) |
| `parent_id` | `parent` | `TreeForeignKey` | 外键 → `build_build.id`（SET_NULL） | `build_build_parent_id_9a1ef723`（Django 自动建） | Build Order to which this build is allocated |
| `part_id` | `part` | `models.ForeignKey` | 非空；外键 → `part_part.id`（CASCADE） | `build_build_part_id_de034254`（Django 自动建） | Select part to build |
| `sales_order_id` | `sales_order` | `models.ForeignKey` | 外键 → `order_salesorder.id`（SET_NULL） | `build_build_sales_order_id_5ea49fff`（Django 自动建） | Sales Order to which this build is allocated |
| `take_from_id` | `take_from` | `models.ForeignKey` | 外键 → `stock_stocklocation.id`（SET_NULL） | `build_build_take_from_id_3b071c1b`（Django 自动建） | Select location to take stock from for this build (leave blank to take from any stock location) |
| `external` | `external` | `BooleanField` | 非空；默认 `False` | — | This build order is fulfilled externally |
| `destination_id` | `destination` | `models.ForeignKey` | 外键 → `stock_stocklocation.id`（SET_NULL） | `build_build_destination_id_1b885edf`（Django 自动建） | Select location where the completed items will be stored |
| `quantity` | `quantity` | `PositiveIntegerField` | 非空；默认 `1` | — | Number of stock items to build |
| `completed` | `completed` | `PositiveIntegerField` | 非空；默认 `0` | — | Number of stock items which have been completed |
| `status` | `status` | `InvenTreeCustomStatusModelField(choices=BuildStatus.items())` | 非空；默认 `BuildStatus.PENDING.value` | — | Build status code |
| `batch` | `batch` | `CharField(max_length=100)` | — | — | Batch code for this build output |
| `creation_date` | `creation_date` | `DateField` | 非空；自动记录创建时间（auto_now_add） | — | — |
| `start_date` | `start_date` | `DateField` | — | — | Scheduled start date for this build order |
| `target_date` | `target_date` | `DateField` | — | — | Target date for build completion. Build will be overdue after this date. |
| `completion_date` | `completion_date` | `DateField` | — | — | — |
| `completed_by_id` | `completed_by` | `models.ForeignKey` | 外键 → `auth_user.id`（SET_NULL） | `build_build_completed_by_id_6d8274af`（Django 自动建） | — |
| `issued_by_id` | `issued_by` | `models.ForeignKey` | 外键 → `auth_user.id`（SET_NULL） | `build_build_issued_by_id_a0427f3c`（Django 自动建） | User who issued this build order |
| `responsible_id` | `responsible` | `models.ForeignKey` | 外键 → `users_owner.id`（SET_NULL） | `build_build_responsible_id_49af6fa1`（Django 自动建） | User or group responsible for this build order |
| `link` | `link` | `InvenTreeURLField(max_length=2000)` | 非空 | — | Link to external URL |
| `priority` | `priority` | `PositiveIntegerField` | 非空；默认 `0` | — | Priority of this build order |
| `project_code_id` | `project_code` | `models.ForeignKey` | 外键 → `common_projectcode.id`（SET_NULL） | `build_build_project_code_id_c56dd27e`（Django 自动建） | Project code for this build order |
| `level` | `level` | `models.PositiveIntegerField(default=0)` | 非空；默认 `0` | — | — |
| `lft` | `lft` | `models.PositiveIntegerField(default=0)` | 非空；默认 `0` | — | — |
| `rght` | `rght` | `models.PositiveIntegerField(default=0)` | 非空；默认 `0` | — | — |
| `tree_id` | `tree_id` | `models.PositiveIntegerField(default=0)` | 非空；默认 `0` | `build_build_tree_id_a094a3a8`（Django 自动建） | — |

关联字段（不建列）：

- `tags`（django-taggit TaggableManager，经共享中间表 `taggit_taggeditem`，不建本表列）
- `notes_list`（GenericRelation GenericRelation( 'common.Note', content_type_field='model_type', object_id_field='model_id' )，不建列）
- `parameters_list`（GenericRelation GenericRelation( 'common.Parameter', content_type_field='model_type', object_id_field='model_id' )，不建列）

## build_buildline

来源：`build/models.py:2245-2362`（模型 `BuildLine`），5 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `build_id` | `build` | `models.ForeignKey` | 非空；外键 → `build_build.id`（CASCADE） | `build_buildline_build_id_8a9eaba2`（Django 自动建） | Build object |
| `bom_item_id` | `bom_item` | `models.ForeignKey` | 非空；外键 → `part_bomitem.id`（CASCADE） | `build_buildline_bom_item_id_043ad466`（Django 自动建） | — |
| `quantity` | `quantity` | `DecimalField(max_digits=15, decimal_places=5)` | 非空；默认 `1` | — | Required quantity for build order |
| `consumed` | `consumed` | `DecimalField(max_digits=15, decimal_places=5)` | 非空；默认 `0` | — | Quantity of consumed stock |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`build_id`、`bom_item_id`。

## build_builditem

来源：`build/models.py:2365-2618`（模型 `BuildItem`），6 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `build_line_id` | `build_line` | `models.ForeignKey` | 外键 → `build_buildline.id`（CASCADE） | `build_builditem_build_line_id_6b4d207d`（Django 自动建） | — |
| `stock_item_id` | `stock_item` | `models.ForeignKey` | 非空；外键 → `stock_stockitem.id`（CASCADE） | `build_builditem_stock_item_id_ec4665bb`（Django 自动建） | Source stock item |
| `quantity` | `quantity` | `DecimalField(max_digits=15, decimal_places=5)` | 非空；默认 `1` | — | Stock quantity to allocate to build |
| `install_into_id` | `install_into` | `models.ForeignKey` | 外键 → `stock_stockitem.id`（SET_NULL） | `build_builditem_install_into_id_f4efa78a`（Django 自动建） | Destination stock item |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`build_line_id`、`stock_item_id`、`install_into_id`。

## 来源

- [1] [oss] inventree/InvenTree（MIT）commit `09fc2a3` 的 `src/backend/InvenTree/` 下各 app 的 `models.py` 与 `generic/models/`：各表的「来源」行给出模型类所在的文件与行号（路径相对 `src/backend/InvenTree/`，与全景、深读同一口径）。表名、列名、索引与约束名的派生规则移植自 InvenTree 固定的 Django 5.2（`django/db/models/options.py`、`django/db/models/fields/related.py`、`django/db/models/indexes.py`、`django/db/backends/base/schema.py`、`django/db/backends/utils.py`）。django-mptt（0.21.1）、djmoney、django-auditlog、rest-framework-token 注入的列与 django-auditlog Meta 里的索引，定义逐条对照本项目各 app 迁移文件的记录。
