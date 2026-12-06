# Zulip 表结构：互动与附件

> 表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/im-zulip.mjs` 从源码提取，不做概括。 [1]

> 基线：zulip/zulip @ a33a3a5（快照经 GitHub tarball 获取，Apache-2.0）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 3 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`，其余列与字段同名；写 `db_column=` 或 `Meta.db_table` 时以声明为准。
- **Django 字段**：模型类里的字段名。继承自 abstract 基类（含 Django 自带的 `AbstractBaseUser` / `PermissionsMixin`）的字段按继承顺序排在最前面。
- **字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、choices 等，类内常量已展开成数值）。主数据库 PostgreSQL 下列类型的映射（Django 5.2，`django/db/backends/postgresql/base.py`）：AutoField→serial、BigAutoField→bigserial、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、PositiveBigIntegerField→bigint、BigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、EmailField→varchar(254)、URLField→varchar(max_length)、TextField→text、UUIDField→uuid、JSONField→jsonb、DateTimeField→timestamp with time zone、BinaryField→bytea、SearchVectorField→tsvector、BitField（django-bitfield）→bigint；外键列的类型随目标表的主键。
- **约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now=True` 的列在每次保存时由 Django 写入。`blank`、`validators`、`related_name` 只影响校验与查询，不进列清单。
- **索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`；ForeignKey 默认带单列索引，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`；没有写 name 的 Meta.index 的名字在 makemigrations 时生成并冻结进迁移文件，本清单以迁移记录为准；两种摘要都是 names_digest（对表名、列名、后缀依次做 MD5 取前缀）；`unique_together` 生成无名的唯一约束。复合、带条件、表达式索引在「索引明细」里展开列顺序与条件。

## zerver_reaction

来源：`zerver/models/messages.py:406-425`（模型 `Reaction`），6 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `user_profile_id` | `user_profile` | `models.ForeignKey` | 非空；外键 → `zerver_userprofile.id`（CASCADE） | `zerver_reaction_user_profile_id_468ce1ef`（Django 自动建） |
| `emoji_name` | `emoji_name` | `models.TextField` | 非空 | — |
| `reaction_type` | `reaction_type` | `models.CharField(max_length=30, choices=REACTION_TYPES)` | 非空；默认 `UNICODE_EMOJI` | — |
| `emoji_code` | `emoji_code` | `models.TextField` | 非空 | — |
| `message_id` | `message` | `models.ForeignKey` | 非空；外键 → `zerver_message.id`（CASCADE） | `zerver_reaction_message_id_e5e820a6`（Django 自动建） |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`user_profile_id`、`message_id`、`reaction_type`、`emoji_code`。

## zerver_attachment

来源：`zerver/models/messages.py:794-821`（模型 `Attachment`），10 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `file_name` | `file_name` | `models.TextField` | 非空 | `zerver_attachment_file_name_25dddc06`（Django 自动建） |
| `path_id` | `path_id` | `models.TextField` | 非空；唯一 | — |
| `owner_id` | `owner` | `models.ForeignKey` | 非空；外键 → `zerver_userprofile.id`（CASCADE） | `zerver_attachment_owner_id_b40072c4`（Django 自动建） |
| `realm_id` | `realm` | `models.ForeignKey` | 非空；外键 → `zerver_realm.id`（CASCADE） | `zerver_attachment_realm_id_f8e3c906`（Django 自动建） `zerver_attachment_realm_create_time`（复合） |
| `create_time` | `create_time` | `models.DateTimeField` | 非空；默认 `timezone_now` | `zerver_attachment_create_time_c6bc68e6`（Django 自动建） `zerver_attachment_realm_create_time`（复合） |
| `size` | `size` | `models.IntegerField` | 非空 | — |
| `content_type` | `content_type` | `models.TextField` | — | — |
| `is_realm_public` | `is_realm_public` | `models.BooleanField` | 默认 `False` | — |
| `is_web_public` | `is_web_public` | `models.BooleanField` | 默认 `False` | — |

索引明细：

- 索引 `zerver_attachment_realm_create_time`：`realm_id`、`create_time`。

关联字段（不建列）：

- `messages` → `zerver_message`，自动中间表 `zerver_attachment_messages`（`attachment_id`、`message_id`）
- `scheduled_messages` → `zerver_scheduledmessage`，自动中间表 `zerver_attachment_scheduled_messages`（`attachment_id`、`scheduledmessage_id`）

## zerver_imageattachment

来源：`zerver/models/messages.py:715-725`（模型 `ImageAttachment`），8 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `realm_id` | `realm` | `models.ForeignKey` | 非空；外键 → `zerver_realm.id`（CASCADE） | `zerver_imageattachment_realm_id_297cef1f`（Django 自动建） |
| `path_id` | `path_id` | `models.TextField` | 非空；唯一 | — |
| `content_type` | `content_type` | `models.TextField` | — | — |
| `original_width_px` | `original_width_px` | `models.IntegerField` | 非空 | — |
| `original_height_px` | `original_height_px` | `models.IntegerField` | 非空 | — |
| `frames` | `frames` | `models.IntegerField` | 非空 | — |
| `thumbnail_metadata` | `thumbnail_metadata` | `models.JSONField` | 非空；默认 `list` | — |

## 来源

- [1] [oss] zulip/zulip（Apache-2.0）commit `a33a3a5` 的 `zerver/models/`、`analytics/models.py`、`confirmation/models.py`：各表的「来源」行给出模型类所在的文件与行号。表名、列名、索引与约束名的派生规则移植自 zulip 固定的 Django 5.2（`django/db/models/options.py`、`django/db/models/fields/related.py`、`django/db/models/indexes.py`、`django/db/backends/base/schema.py`、`django/db/backends/utils.py`）。
