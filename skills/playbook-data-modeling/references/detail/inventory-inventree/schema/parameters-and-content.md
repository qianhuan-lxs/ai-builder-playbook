# InvenTree 表结构：参数化与通用内容域

> 表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/inventory-inventree.mjs` 从源码提取，不做概括。 [1]

> 基线：inventree/InvenTree @ commit 09fc2a3（master 只读快照，经 GitHub tarball 获取）。本文 `路径:行号` 相对快照内 `src/backend/InvenTree/` 目录，只对该 commit 有效 [1]。

本子域 7 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`，其余列与字段同名；写 `db_column=` 或 `Meta.db_table` 时以声明为准。
- **Django 字段**：模型类里的字段名。继承自 abstract 基类与 mixin（`InvenTreeMetadataMixin`、`BaseInvenTreeSetting`、`Order`、`PriceBreak` 等）的字段按继承顺序排在最前面；django-mptt 由 metaclass 注入的树列（level/lft/rght/tree_id/parent）排在本模型自己的列之后。
- **字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、max_digits 等，类内常量已展开）。主数据库 PostgreSQL 下列类型的映射（Django 5.2）：AutoField→serial、BigAutoField→bigserial、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、BigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、TextField→text、URLField→varchar(max_length)、UUIDField→uuid、JSONField→jsonb、DateTimeField→timestamp with time zone、DateField→date、DecimalField/RoundingDecimalField→numeric(max_digits, decimal_places)、GenericIPAddressField→inet、TreeForeignKey（django-mptt）随目标主键；InvenTree 自定义字段（InvenTreeURLField、InvenTreeQuantityField 等）的类型随其 Django 基类；MoneyField（djmoney）是 numeric 并自动生成 `<列>_currency` 币种列；BitField 不在本项目使用。
- **约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now_add`/`auto_now` 的列由 Django 在创建/保存时写入。`blank`、`validators`、`verbose_name` 只影响校验与展示，不进列清单。
- **索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`；ForeignKey 默认带单列索引，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`（摘要 = names_digest：对表名、列名、后缀做 MD5 取前缀）；`unique_together` 生成无名的唯一约束。复合、带条件、表达式索引在「索引明细」里展开列顺序与条件。

## part_partparametertemplate

来源：`common/models.py:2744-2953`（模型 `ParameterTemplate`），11 列。表名 part_partparametertemplate 来自 `Meta.db_table`（默认命名是 common_parametertemplate）。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `model_type_id` | `model_type` | `models.ForeignKey` | 外键 → `django_content_type.id`（SET_NULL） | `part_partparametertemplate_model_type_id_6fbfe53e`（Django 自动建） | Target model type for this parameter template |
| `name` | `name` | `CharField(max_length=100)` | 非空；唯一 | — | Parameter Name |
| `units` | `units` | `CharField(max_length=25)` | 非空 | — | Physical units for this parameter |
| `description` | `description` | `CharField(max_length=250)` | 非空 | — | Parameter description |
| `checkbox` | `checkbox` | `BooleanField` | 非空；默认 `False` | — | Is this parameter a checkbox? |
| `choices` | `choices` | `CharField(max_length=5000)` | 非空 | — | Valid choices for this parameter (comma-separated) |
| `selectionlist_id` | `selectionlist` | `models.ForeignKey` | 外键 → `common_selectionlist.id`（SET_NULL） | `part_partparametertemplate_selectionlist_id_60970340`（Django 自动建） | Selection list for this parameter |
| `enabled` | `enabled` | `BooleanField` | 非空；默认 `True` | — | Is this parameter template enabled? |
| `unique` | `unique` | `PositiveIntegerField(choices=UniqueOptions.choices)` | 非空；默认 `UniqueOptions.NONE` | — | Enforce uniqueness of linked parameter values against this template |

## part_partparameter

来源：`common/models.py:2974-3249`（模型 `Parameter`），10 列。表名 part_partparameter 来自 `Meta.db_table`（默认命名是 common_parameter）。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `updated` | `updated` | `DateTimeField` | — | — | Timestamp of last update |
| `updated_by_id` | `updated_by` | `models.ForeignKey` | 外键 → `auth_user.id`（SET_NULL） | `part_partparameter_updated_by_id_1219c374`（Django 自动建） | User who last updated this object |
| `model_type_id` | `model_type` | `models.ForeignKey` | 非空；外键 → `django_content_type.id`（CASCADE） | `part_partparameter_model_type_id_f10a7cba`（Django 自动建） `part_partpa_model_t_198c9d_idx`（复合）（名字由 Django 生成并冻结在迁移里） | — |
| `model_id` | `model_id` | `PositiveIntegerField` | 非空 | `part_partpa_model_t_198c9d_idx`（复合）（名字由 Django 生成并冻结在迁移里） | ID of the target model for this parameter |
| `template_id` | `template` | `models.ForeignKey` | 非空；外键 → `part_partparametertemplate.id`（CASCADE） | `part_partparameter_template_id_987efa9c`（Django 自动建） | Parameter template |
| `data` | `data` | `CharField(max_length=500)` | 非空 | — | Parameter Value |
| `data_numeric` | `data_numeric` | `FloatField` | — | — | — |
| `note` | `note` | `CharField(max_length=500)` | 非空 | — | Optional note field |

索引明细：

- 索引 `part_partpa_model_t_198c9d_idx`（名字由 Django 生成并冻结在迁移里）：`model_type_id`、`model_id`。

关联字段（不建列）：

- `content_object`（GenericForeignKey，不建列）

## common_attachment

来源：`common/models.py:2040-2399`（模型 `Attachment`），12 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `model_type` | `model_type` | `CharField(max_length=100)` | 非空 | — | Target model type for image |
| `model_id` | `model_id` | `PositiveIntegerField` | 非空 | — | — |
| `attachment` | `attachment` | `FileField` | — | — | Select file to attach |
| `thumbnail` | `thumbnail` | `ImageField` | — | — | Thumbnail image for this attachment |
| `link` | `link` | `InvenTreeURLField(max_length=2000)` | — | — | Link to external URL |
| `comment` | `comment` | `CharField(max_length=250)` | 非空 | — | Attachment comment |
| `upload_user_id` | `upload_user` | `models.ForeignKey` | 外键 → `auth_user.id`（SET_NULL） | `common_attachment_upload_user_id_abb8d038`（Django 自动建） | User |
| `upload_date` | `upload_date` | `DateField` | 自动记录创建时间（auto_now_add） | — | Date the file was uploaded |
| `is_image` | `is_image` | `BooleanField` | 非空；默认 `False` | — | True if this attachment is a valid image file |
| `file_size` | `file_size` | `PositiveIntegerField` | 非空；默认 `0` | — | File size in bytes |

关联字段（不建列）：

- `tags`（django-taggit TaggableManager，经共享中间表 `taggit_taggeditem`，不建本表列）

## common_note

来源：`common/models.py:3252-3548`（模型 `Note`），11 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `updated` | `updated` | `DateTimeField` | — | — | Timestamp of last update |
| `updated_by_id` | `updated_by` | `models.ForeignKey` | 外键 → `auth_user.id`（SET_NULL） | `common_note_updated_by_id_27c2ca04`（Django 自动建） | User who last updated this object |
| `template` | `template` | `BooleanField` | 非空；默认 `False` | — | Is this note a template (not linked to a specific model instance)? |
| `model_type_id` | `model_type` | `models.ForeignKey` | 外键 → `django_content_type.id`（CASCADE） | `common_note_model_type_id_5ce779dd`（Django 自动建） | Target model type for this note |
| `model_id` | `model_id` | `PositiveIntegerField` | — | — | Target model instance ID for this note |
| `primary` | `primary` | `BooleanField` | 非空；默认 `False` | — | Is this the primary note for the associated model? |
| `title` | `title` | `CharField(max_length=100)` | 非空 | — | Note title |
| `description` | `description` | `CharField(max_length=250)` | 非空 | — | Optional description field |
| `content` | `content` | `TextField(max_length=50000)` | 非空 | — | Note content |

索引明细：

- 唯一约束 `unique_primary_note_per_model`：`model_type_id`、`model_id`；条件 `models.Q(primary=True, template=False)`。

关联字段（不建列）：

- `content_object`（GenericForeignKey，不建列）

## common_notesimage

来源：`common/models.py:3557-3576`（模型 `NotesImage`），5 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `image` | `image` | `ImageField` | 非空 | — | Image file |
| `user_id` | `user` | `models.ForeignKey` | 外键 → `auth_user.id`（SET_NULL） | `common_notesimage_user_id_4c60e754`（Django 自动建） | — |
| `date` | `date` | `DateTimeField` | 非空；自动记录创建时间（auto_now_add） | — | — |
| `note_id` | `note` | `models.ForeignKey` | 非空；外键 → `common_note.id`（CASCADE） | `common_notesimage_note_id_f657932d`（Django 自动建） | — |

## common_selectionlist

来源：`common/models.py:2545-2681`（模型 `SelectionList`），11 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `name` | `name` | `CharField(max_length=100)` | 非空；唯一 | — | Name of the selection list |
| `description` | `description` | `CharField(max_length=250)` | 非空 | — | Description of the selection list |
| `locked` | `locked` | `BooleanField` | 非空；默认 `False` | — | Is this selection list locked? |
| `active` | `active` | `BooleanField` | 非空；默认 `True` | — | Can this selection list be used? |
| `source_plugin_id` | `source_plugin` | `models.ForeignKey` | 外键 → `plugin_pluginconfig.id`（SET_NULL） | `common_selectionlist_source_plugin_id_bbf3c52c`（Django 自动建） | Plugin which provides the selection list |
| `source_string` | `source_string` | `CharField(max_length=1000)` | 非空 | — | Optional string identifying the source used for this list |
| `default_id` | `default` | `models.ForeignKey` | 外键 → `common_selectionlistentry.id`（SET_NULL） | `common_selectionlist_default_id_bf3a25e9`（Django 自动建） | Default entry for this selection list |
| `created` | `created` | `DateTimeField` | 非空；自动记录创建时间（auto_now_add） | — | Date and time that the selection list was created |
| `last_updated` | `last_updated` | `DateTimeField` | 非空；自动更新时间（auto_now） | — | Date and time that the selection list was last updated |

## common_selectionlistentry

来源：`common/models.py:2684-2741`（模型 `SelectionListEntry`），6 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `list_id` | `list` | `models.ForeignKey` | 外键 → `common_selectionlist.id`（CASCADE） | `common_selectionlistentry_list_id_ba6acd0b`（Django 自动建） | Selection list to which this entry belongs |
| `value` | `value` | `CharField(max_length=255)` | 非空 | — | Value of the selection list entry |
| `label` | `label` | `CharField(max_length=255)` | 非空 | — | Label for the selection list entry |
| `description` | `description` | `CharField(max_length=250)` | 非空 | — | Description of the selection list entry |
| `active` | `active` | `BooleanField` | 非空；默认 `True` | — | Is this selection list entry active? |

## 来源

- [1] [oss] inventree/InvenTree（MIT）commit `09fc2a3` 的 `src/backend/InvenTree/` 下各 app 的 `models.py` 与 `generic/models/`：各表的「来源」行给出模型类所在的文件与行号（路径相对 `src/backend/InvenTree/`，与全景、深读同一口径）。表名、列名、索引与约束名的派生规则移植自 InvenTree 固定的 Django 5.2（`django/db/models/options.py`、`django/db/models/fields/related.py`、`django/db/models/indexes.py`、`django/db/backends/base/schema.py`、`django/db/backends/utils.py`）。django-mptt（0.21.1）、djmoney、django-auditlog、rest-framework-token 注入的列与 django-auditlog Meta 里的索引，定义逐条对照本项目各 app 迁移文件的记录。
