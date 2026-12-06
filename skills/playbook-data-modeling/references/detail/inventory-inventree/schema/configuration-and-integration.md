# InvenTree 表结构：配置与集成域

> 表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/inventory-inventree.mjs` 从源码提取，不做概括。 [1]

> 基线：inventree/InvenTree @ commit 09fc2a3（master 只读快照，经 GitHub tarball 获取）。本文 `路径:行号` 相对快照内 `src/backend/InvenTree/` 目录，只对该 commit 有效 [1]。

本子域 20 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`，其余列与字段同名；写 `db_column=` 或 `Meta.db_table` 时以声明为准。
- **Django 字段**：模型类里的字段名。继承自 abstract 基类与 mixin（`InvenTreeMetadataMixin`、`BaseInvenTreeSetting`、`Order`、`PriceBreak` 等）的字段按继承顺序排在最前面；django-mptt 由 metaclass 注入的树列（level/lft/rght/tree_id/parent）排在本模型自己的列之后。
- **字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、max_digits 等，类内常量已展开）。主数据库 PostgreSQL 下列类型的映射（Django 5.2）：AutoField→serial、BigAutoField→bigserial、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、BigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、TextField→text、URLField→varchar(max_length)、UUIDField→uuid、JSONField→jsonb、DateTimeField→timestamp with time zone、DateField→date、DecimalField/RoundingDecimalField→numeric(max_digits, decimal_places)、GenericIPAddressField→inet、TreeForeignKey（django-mptt）随目标主键；InvenTree 自定义字段（InvenTreeURLField、InvenTreeQuantityField 等）的类型随其 Django 基类；MoneyField（djmoney）是 numeric 并自动生成 `<列>_currency` 币种列；BitField 不在本项目使用。
- **约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now_add`/`auto_now` 的列由 Django 在创建/保存时写入。`blank`、`validators`、`verbose_name` 只影响校验与展示，不进列清单。
- **索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`；ForeignKey 默认带单列索引，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`（摘要 = names_digest：对表名、列名、后缀做 MD5 取前缀）；`unique_together` 生成无名的唯一约束。复合、带条件、表达式索引在「索引明细」里展开列顺序与条件。

## common_inventreesetting

来源：`common/models.py:1287-1410`（模型 `InvenTreeSetting`），6 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `updated` | `updated` | `DateTimeField` | — | — | Timestamp of last update |
| `updated_by_id` | `updated_by` | `models.ForeignKey` | 外键 → `auth_user.id`（SET_NULL） | `common_inventreesetting_updated_by_id_57a6c0e0`（Django 自动建） | User who last updated this object |
| `key` | `key` | `CharField(max_length=50)` | 非空；唯一 | — | Settings key |
| `value` | `value` | `CharField(max_length=2000)` | 非空 | — | Settings value |
| `touched` | `touched` | `BooleanField` | 非空；默认 `False` | — | Indicates whether the setting has been modified by the user |

## common_inventreeusersetting

来源：`common/models.py:1413-1449`（模型 `InvenTreeUserSetting`），7 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `updated` | `updated` | `DateTimeField` | — | — | Timestamp of last update |
| `updated_by_id` | `updated_by` | `models.ForeignKey` | 外键 → `auth_user.id`（SET_NULL） | `common_inventreeusersetting_updated_by_id_fd3df0ad`（Django 自动建） | User who last updated this object |
| `key` | `key` | `CharField(max_length=50)` | 非空 | — | Settings key |
| `value` | `value` | `CharField(max_length=2000)` | 非空 | — | Settings value |
| `touched` | `touched` | `BooleanField` | 非空；默认 `False` | — | Indicates whether the setting has been modified by the user |
| `user_id` | `user` | `models.ForeignKey` | 外键 → `auth_user.id`（CASCADE） | `common_inventreeusersetting_user_id_fa74a403`（Django 自动建） | User |

索引明细：

- 唯一约束 `unique key and user`：`key`、`user_id`。

## common_projectcode

来源：`common/models.py:161-215`（模型 `ProjectCode`），6 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `code` | `code` | `CharField(max_length=50)` | 非空；唯一 | — | Unique project code |
| `description` | `description` | `CharField(max_length=200)` | 非空 | — | Project description |
| `active` | `active` | `BooleanField` | 非空；默认 `True` | — | Is this project code active? |
| `responsible_id` | `responsible` | `models.ForeignKey` | 外键 → `users_owner.id`（SET_NULL） | `common_projectcode_responsible_id_befa707b`（Django 自动建） | User or group responsible for this project |

## common_customunit

来源：`common/models.py:1879-2003`（模型 `CustomUnit`），4 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `name` | `name` | `CharField(max_length=50)` | 非空；唯一 | — | Unit name |
| `symbol` | `symbol` | `CharField(max_length=10)` | 非空 | — | Optional unit symbol |
| `definition` | `definition` | `CharField(max_length=50)` | 非空 | — | Unit definition |

## common_inventreecustomuserstatemodel

来源：`common/models.py:2402-2542`（模型 `InvenTreeCustomUserStateModel`），8 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `reference_status` | `reference_status` | `CharField(max_length=250)` | 非空 | — | Status set that is extended with this custom state |
| `logical_key` | `logical_key` | `IntegerField` | 非空 | — | State logical key that is equal to this custom state in business logic |
| `key` | `key` | `IntegerField` | 非空 | — | Numerical value that will be saved in the models database |
| `name` | `name` | `CharField(max_length=250)` | 非空 | — | Name of the state |
| `label` | `label` | `CharField(max_length=250)` | 非空 | — | Label that will be displayed in the frontend |
| `color` | `color` | `CharField(max_length=10, choices=state_color_mappings())` | 非空；默认 `ColorEnum.secondary.value` | — | Color that will be displayed in the frontend |
| `model_id` | `model` | `models.ForeignKey` | 外键 → `django_content_type.id`（SET_NULL） | `common_inventreecustomuserstatemodel_model_id_2e8cc010`（Django 自动建） | Model this state is associated with |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`reference_status`、`key`。
- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`reference_status`、`name`。

## common_barcodescanresult

来源：`common/models.py:3596-3657`（模型 `BarcodeScanResult`），8 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `data` | `data` | `CharField(max_length=250)` | 非空 | — | Barcode data |
| `user_id` | `user` | `models.ForeignKey` | 外键 → `auth_user.id`（SET_NULL） | `common_barcodescanresult_user_id_918030a8`（Django 自动建） | User who scanned the barcode |
| `timestamp` | `timestamp` | `DateTimeField` | 非空；自动记录创建时间（auto_now_add） | — | Date and time of the barcode scan |
| `endpoint` | `endpoint` | `CharField(max_length=250)` | — | — | URL endpoint which processed the barcode |
| `context` | `context` | `JSONField(max_length=1000)` | — | — | Context data for the barcode scan |
| `response` | `response` | `JSONField(max_length=1000)` | — | — | Response data from the barcode scan |
| `result` | `result` | `BooleanField` | 非空；默认 `False` | — | Was the barcode scan successful? |

## common_dataoutput

来源：`common/models.py:3660-3742`（模型 `DataOutput`），11 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `created` | `created` | `DateField` | 非空；自动记录创建时间（auto_now_add） | — | — |
| `user_id` | `user` | `models.ForeignKey` | 外键 → `auth_user.id`（SET_NULL） | `common_dataoutput_user_id_5b077b1d`（Django 自动建） | — |
| `total` | `total` | `PositiveIntegerField` | 非空；默认 `1` | — | — |
| `progress` | `progress` | `PositiveIntegerField` | 非空；默认 `0` | — | — |
| `complete` | `complete` | `BooleanField` | 非空；默认 `False` | — | — |
| `output_type` | `output_type` | `CharField(max_length=100)` | — | — | — |
| `template_name` | `template_name` | `CharField(max_length=100)` | — | — | — |
| `plugin` | `plugin` | `CharField(max_length=100)` | — | — | — |
| `output` | `output` | `FileField` | — | — | — |
| `errors` | `errors` | `JSONField` | — | — | — |

## plugin_pluginconfig

来源：`plugin/models.py:21-319`（模型 `PluginConfig`），6 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `key` | `key` | `CharField(max_length=255)` | 非空；唯一 | — | Key of plugin |
| `name` | `name` | `CharField(max_length=255)` | — | — | Name of the plugin |
| `package_name` | `package_name` | `CharField(max_length=255)` | — | — | Name of the installed package, if the plugin was installed via PIP |
| `active` | `active` | `BooleanField` | 非空；默认 `False` | — | Is the plugin active |

## plugin_pluginsetting

来源：`plugin/models.py:322-402`（模型 `PluginSetting`），7 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `updated` | `updated` | `DateTimeField` | — | — | Timestamp of last update |
| `updated_by_id` | `updated_by` | `models.ForeignKey` | 外键 → `auth_user.id`（SET_NULL） | `plugin_pluginsetting_updated_by_id_de788d46`（Django 自动建） | User who last updated this object |
| `key` | `key` | `CharField(max_length=50)` | 非空 | — | Settings key |
| `value` | `value` | `CharField(max_length=2000)` | 非空 | — | Settings value |
| `touched` | `touched` | `BooleanField` | 非空；默认 `False` | — | Indicates whether the setting has been modified by the user |
| `plugin_id` | `plugin` | `models.ForeignKey` | 非空；外键 → `plugin_pluginconfig.id`（CASCADE） | `plugin_pluginsetting_plugin_id_7e2ebfab`（Django 自动建） | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`plugin_id`、`key`。

## plugin_pluginusersetting

来源：`plugin/models.py:405-461`（模型 `PluginUserSetting`），8 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `updated` | `updated` | `DateTimeField` | — | — | Timestamp of last update |
| `updated_by_id` | `updated_by` | `models.ForeignKey` | 外键 → `auth_user.id`（SET_NULL） | `plugin_pluginusersetting_updated_by_id_0fcd35c4`（Django 自动建） | User who last updated this object |
| `key` | `key` | `CharField(max_length=50)` | 非空 | — | Settings key |
| `value` | `value` | `CharField(max_length=2000)` | 非空 | — | Settings value |
| `touched` | `touched` | `BooleanField` | 非空；默认 `False` | — | Indicates whether the setting has been modified by the user |
| `plugin_id` | `plugin` | `models.ForeignKey` | 非空；外键 → `plugin_pluginconfig.id`（CASCADE） | `plugin_pluginusersetting_plugin_id_0a742bf1`（Django 自动建） | — |
| `user_id` | `user` | `models.ForeignKey` | 非空；外键 → `auth_user.id`（CASCADE） | `plugin_pluginusersetting_user_id_03cc90c0`（Django 自动建） | User |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`plugin_id`、`user_id`、`key`。

## machine_machineconfig

来源：`machine/models.py:18-132`（模型 `MachineConfig`），5 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `InvenTreeUUIDField` | 主键；默认 `uuid.uuid4` | — | — |
| `name` | `name` | `CharField(max_length=255)` | 非空；唯一 | — | Name of machine |
| `machine_type` | `machine_type` | `CharField(max_length=255)` | 非空 | — | Type of machine |
| `driver` | `driver` | `CharField(max_length=255)` | 非空 | — | Driver used for the machine |
| `active` | `active` | `BooleanField` | 非空；默认 `True` | — | Machines can be disabled |

## machine_machinesetting

来源：`machine/models.py:135-207`（模型 `MachineSetting`），8 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `updated` | `updated` | `DateTimeField` | — | — | Timestamp of last update |
| `updated_by_id` | `updated_by` | `models.ForeignKey` | 外键 → `auth_user.id`（SET_NULL） | `machine_machinesetting_updated_by_id_cfb0ddbd`（Django 自动建） | User who last updated this object |
| `key` | `key` | `CharField(max_length=50)` | 非空 | — | Settings key |
| `value` | `value` | `CharField(max_length=2000)` | 非空 | — | Settings value |
| `touched` | `touched` | `BooleanField` | 非空；默认 `False` | — | Indicates whether the setting has been modified by the user |
| `machine_config_id` | `machine_config` | `models.ForeignKey` | 非空；外键 → `machine_machineconfig.id`（CASCADE） | `machine_machinesetting_machine_config_id_dee29951`（Django 自动建） | — |
| `config_type` | `config_type` | `CharField(max_length=1, choices=ConfigType.choices)` | 非空 | — | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`machine_config_id`、`config_type`、`key`。

## report_reporttemplate

来源：`report/models.py:458-800`（模型 `ReportTemplate`），16 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `updated` | `updated` | `DateTimeField` | — | — | Timestamp of last update |
| `updated_by_id` | `updated_by` | `models.ForeignKey` | 外键 → `auth_user.id`（SET_NULL） | `report_reporttemplate_updated_by_id_844ff951`（Django 自动建） | User who last updated this object |
| `name` | `name` | `CharField(max_length=100)` | 非空 | — | Template name |
| `description` | `description` | `CharField(max_length=250)` | 非空 | — | Template description |
| `revision` | `revision` | `PositiveIntegerField` | 非空；默认 `1` | — | Revision number (auto-increments) |
| `attach_to_model` | `attach_to_model` | `BooleanField` | 非空；默认 `False` | — | Save report output as an attachment against linked model instance when printing |
| `filename_pattern` | `filename_pattern` | `CharField(max_length=100)` | 非空；默认 `'output.pdf'` | — | Pattern for generating filenames |
| `enabled` | `enabled` | `BooleanField` | 非空；默认 `True` | — | Template is enabled |
| `model_type` | `model_type` | `CharField(max_length=100)` | 非空 | — | Target model type for template |
| `filters` | `filters` | `CharField(max_length=250)` | 非空 | — | Template query filters (comma-separated list of key=value pairs) |
| `template` | `template` | `FileField` | 非空 | — | Template file |
| `page_size` | `page_size` | `CharField(max_length=20)` | 非空；默认 `report.helpers.report_page_size_default` | — | Page size for PDF reports |
| `landscape` | `landscape` | `BooleanField` | 非空；默认 `False` | — | Render report in landscape orientation |
| `merge` | `merge` | `BooleanField` | 非空；默认 `False` | — | Render a single report against selected items |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`name`、`model_type`。

## report_labeltemplate

来源：`report/models.py:803-953`（模型 `LabelTemplate`），15 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `updated` | `updated` | `DateTimeField` | — | — | Timestamp of last update |
| `updated_by_id` | `updated_by` | `models.ForeignKey` | 外键 → `auth_user.id`（SET_NULL） | `report_labeltemplate_updated_by_id_6613ff30`（Django 自动建） | User who last updated this object |
| `name` | `name` | `CharField(max_length=100)` | 非空 | — | Template name |
| `description` | `description` | `CharField(max_length=250)` | 非空 | — | Template description |
| `revision` | `revision` | `PositiveIntegerField` | 非空；默认 `1` | — | Revision number (auto-increments) |
| `attach_to_model` | `attach_to_model` | `BooleanField` | 非空；默认 `False` | — | Save report output as an attachment against linked model instance when printing |
| `filename_pattern` | `filename_pattern` | `CharField(max_length=100)` | 非空；默认 `'output.pdf'` | — | Pattern for generating filenames |
| `enabled` | `enabled` | `BooleanField` | 非空；默认 `True` | — | Template is enabled |
| `model_type` | `model_type` | `CharField(max_length=100)` | 非空 | — | Target model type for template |
| `filters` | `filters` | `CharField(max_length=250)` | 非空 | — | Template query filters (comma-separated list of key=value pairs) |
| `template` | `template` | `FileField` | 非空 | — | Template file |
| `width` | `width` | `FloatField` | 非空；默认 `50` | — | Label width, specified in mm |
| `height` | `height` | `FloatField` | 非空；默认 `20` | — | Label height, specified in mm |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`name`、`model_type`。

## report_reportsnippet

来源：`report/models.py:956-979`（模型 `ReportSnippet`），3 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `snippet` | `snippet` | `FileField` | 非空 | — | Report snippet file |
| `description` | `description` | `CharField(max_length=250)` | 非空 | — | Snippet file description |

## report_reportasset

来源：`report/models.py:982-1006`（模型 `ReportAsset`），3 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `asset` | `asset` | `FileField` | 非空 | — | Report asset file |
| `description` | `description` | `CharField(max_length=250)` | 非空 | — | Asset file description |

## importer_dataimportsession

来源：`importer/models.py:33-531`（模型 `DataImportSession`），13 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — | — |
| `timestamp` | `timestamp` | `DateTimeField` | 非空；自动记录创建时间（auto_now_add） | — | — |
| `data_file` | `data_file` | `FileField` | 非空 | — | Data file to import |
| `columns` | `columns` | `JSONField` | — | — | — |
| `model_type` | `model_type` | `CharField(max_length=100)` | 非空 | — | Target model type for this import session |
| `status` | `status` | `PositiveIntegerField(choices=DataImportStatusCode.items())` | 非空；默认 `DataImportStatusCode.INITIAL.value` | — | Import status |
| `user_id` | `user` | `models.ForeignKey` | 外键 → `auth_user.id`（SET_NULL） | `importer_dataimportsession_user_id_3b63cd3b`（Django 自动建） | — |
| `field_defaults` | `field_defaults` | `JSONField` | — | — | — |
| `field_overrides` | `field_overrides` | `JSONField` | — | — | — |
| `field_filters` | `field_filters` | `JSONField` | — | — | — |
| `update_records` | `update_records` | `BooleanField` | 非空；默认 `False` | — | If enabled, existing records will be updated with new data |
| `completed_row_count_history` | `completed_row_count_history` | `PositiveIntegerField` | — | — | — |
| `row_count_history` | `row_count_history` | `PositiveIntegerField` | — | — | — |

## importer_dataimportcolumnmap

来源：`importer/models.py:534-670`（模型 `DataImportColumnMap`），5 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — | — |
| `session_id` | `session` | `models.ForeignKey` | 非空；外键 → `importer_dataimportsession.id`（CASCADE） | `importer_dataimportcolumnmap_session_id_8aea1d32`（Django 自动建） | — |
| `field` | `field` | `CharField(max_length=100)` | 非空 | — | — |
| `column` | `column` | `CharField(max_length=100)` | 非空 | — | — |
| `lookup_field` | `lookup_field` | `CharField(max_length=100)` | — | — | Database field to use for foreign-key lookup. Leave blank for automatic lookup. |

## importer_dataimportrow

来源：`importer/models.py:673-1180`（模型 `DataImportRow`），8 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — | — |
| `session_id` | `session` | `models.ForeignKey` | 非空；外键 → `importer_dataimportsession.id`（CASCADE） | `importer_dataimportrow_session_id_5df660c6`（Django 自动建） | — |
| `row_index` | `row_index` | `PositiveIntegerField` | 非空；默认 `0` | — | — |
| `row_data` | `row_data` | `JSONField` | — | — | — |
| `data` | `data` | `JSONField` | — | — | — |
| `errors` | `errors` | `JSONField` | — | — | — |
| `valid` | `valid` | `BooleanField` | 非空；默认 `False` | — | — |
| `complete` | `complete` | `BooleanField` | 非空；默认 `False` | — | — |

## scim_scimconfiguration

来源：`scim/models.py:21-101`（模型 `ScimConfiguration`），5 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — | — |
| `enabled` | `enabled` | `BooleanField` | 非空；默认 `False` | — | Enable the SCIM provisioning endpoint |
| `secret_digest` | `secret_digest` | `CharField(max_length=64)` | 非空 | — | HMAC digest of the current SCIM bearer secret |
| `secret_generated` | `secret_generated` | `DateTimeField` | — | — | — |
| `last_used` | `last_used` | `DateTimeField` | — | — | — |

## 来源

- [1] [oss] inventree/InvenTree（MIT）commit `09fc2a3` 的 `src/backend/InvenTree/` 下各 app 的 `models.py` 与 `generic/models/`：各表的「来源」行给出模型类所在的文件与行号（路径相对 `src/backend/InvenTree/`，与全景、深读同一口径）。表名、列名、索引与约束名的派生规则移植自 InvenTree 固定的 Django 5.2（`django/db/models/options.py`、`django/db/models/fields/related.py`、`django/db/models/indexes.py`、`django/db/backends/base/schema.py`、`django/db/backends/utils.py`）。django-mptt（0.21.1）、djmoney、django-auditlog、rest-framework-token 注入的列与 django-auditlog Meta 里的索引，定义逐条对照本项目各 app 迁移文件的记录。
