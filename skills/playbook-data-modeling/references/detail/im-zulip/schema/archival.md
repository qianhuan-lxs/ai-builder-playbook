# Zulip 表结构：归档与保留

> 表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/im-zulip.mjs` 从源码提取，不做概括。 [1]

> 基线：zulip/zulip @ a33a3a5（快照经 GitHub tarball 获取，Apache-2.0）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 6 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`，其余列与字段同名；写 `db_column=` 或 `Meta.db_table` 时以声明为准。
- **Django 字段**：模型类里的字段名。继承自 abstract 基类（含 Django 自带的 `AbstractBaseUser` / `PermissionsMixin`）的字段按继承顺序排在最前面。
- **字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、choices 等，类内常量已展开成数值）。主数据库 PostgreSQL 下列类型的映射（Django 5.2，`django/db/backends/postgresql/base.py`）：AutoField→serial、BigAutoField→bigserial、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、PositiveBigIntegerField→bigint、BigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、EmailField→varchar(254)、URLField→varchar(max_length)、TextField→text、UUIDField→uuid、JSONField→jsonb、DateTimeField→timestamp with time zone、BinaryField→bytea、SearchVectorField→tsvector、BitField（django-bitfield）→bigint；外键列的类型随目标表的主键。
- **约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now=True` 的列在每次保存时由 Django 写入。`blank`、`validators`、`related_name` 只影响校验与查询，不进列清单。
- **索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`；ForeignKey 默认带单列索引，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`；没有写 name 的 Meta.index 的名字在 makemigrations 时生成并冻结进迁移文件，本清单以迁移记录为准；两种摘要都是 names_digest（对表名、列名、后缀依次做 MD5 取前缀）；`unique_together` 生成无名的唯一约束。复合、带条件、表达式索引在「索引明细」里展开列顺序与条件。

## zerver_archivetransaction

来源：`zerver/models/messages.py:129-155`（模型 `ArchiveTransaction`），7 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `timestamp` | `timestamp` | `models.DateTimeField` | 非空；默认 `timezone_now` | `zerver_archivetransaction_timestamp_95500014`（Django 自动建） |
| `restored` | `restored` | `models.BooleanField` | 非空；默认 `False` | `zerver_archivetransaction_restored_caf08584`（Django 自动建） |
| `restored_timestamp` | `restored_timestamp` | `models.DateTimeField` | — | `zerver_archivetransaction_restored_timestamp_7bf02066`（Django 自动建） |
| `protect_from_deletion` | `protect_from_deletion` | `models.BooleanField` | 非空；默认 `False` | `zerver_archivetransaction_protect_from_deletion_a67491c1`（Django 自动建） |
| `type` | `type` | `models.PositiveSmallIntegerField` | 非空 | `zerver_archivetransaction_type_424c350b`（Django 自动建） |
| `realm_id` | `realm` | `models.ForeignKey` | 外键 → `zerver_realm.id`（CASCADE） | `zerver_archivetransaction_realm_id_81a3b8dd`（Django 自动建） |

## zerver_archivedmessage

来源：`zerver/models/messages.py:158-164`（模型 `ArchivedMessage`），18 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField` | 主键；自增 | — |
| `sender_id` | `sender` | `models.ForeignKey` | 非空；外键 → `zerver_userprofile.id`（CASCADE） | `zerver_archivedmessage_sender_id_1bb891e6`（Django 自动建） |
| `recipient_id` | `recipient` | `models.ForeignKey` | 非空；外键 → `zerver_recipient.id`（CASCADE） | `zerver_archivedmessage_recipient_id_2d004795`（Django 自动建） |
| `realm_id` | `realm` | `models.ForeignKey` | 非空；外键 → `zerver_realm.id`（CASCADE） | `zerver_archivedmessage_realm_id_fab86889`（Django 自动建） |
| `type` | `type` | `models.PositiveSmallIntegerField(choices=MessageType.choices)` | 非空；默认 `MessageType.NORMAL`；默认 `MessageType.NORMAL`（数据库层默认） | — |
| `subject` | `subject` | `models.CharField(max_length=60)` | 非空 | `zerver_archivedmessage_subject_1c8bbb5e`（Django 自动建） |
| `content` | `content` | `models.TextField` | 非空 | — |
| `rendered_content` | `rendered_content` | `models.TextField` | — | — |
| `rendered_content_version` | `rendered_content_version` | `models.IntegerField` | — | — |
| `date_sent` | `date_sent` | `models.DateTimeField` | 非空 | `zerver_archivedmessage_date_sent_cdccea72`（Django 自动建） |
| `sending_client_id` | `sending_client` | `models.ForeignKey` | 非空；外键 → `zerver_client.id`（CASCADE） | `zerver_archivedmessage_sending_client_id_0f31bdd0`（Django 自动建） |
| `last_edit_time` | `last_edit_time` | `models.DateTimeField` | — | — |
| `edit_history` | `edit_history` | `models.TextField` | — | — |
| `has_attachment` | `has_attachment` | `models.BooleanField` | 非空；默认 `False` | `zerver_archivedmessage_has_attachment_241447ff`（Django 自动建） |
| `has_image` | `has_image` | `models.BooleanField` | 非空；默认 `False` | `zerver_archivedmessage_has_image_eda172f6`（Django 自动建） |
| `has_link` | `has_link` | `models.BooleanField` | 非空；默认 `False` | `zerver_archivedmessage_has_link_9a376bd8`（Django 自动建） |
| `is_channel_message` | `is_channel_message` | `models.BooleanField` | 非空；默认 `True` | `zerver_archivedmessage_is_channel_message_3eda715b`（Django 自动建） |
| `archive_transaction_id` | `archive_transaction` | `models.ForeignKey` | 非空；外键 → `zerver_archivetransaction.id`（CASCADE） | `zerver_archivedmessage_archive_transaction_id_3f0a7f7b`（Django 自动建） |

## zerver_archivedusermessage

来源：`zerver/models/messages.py:701-712`（模型 `ArchivedUserMessage`），4 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField` | 主键；自增 | — |
| `user_profile_id` | `user_profile` | `models.ForeignKey` | 非空；外键 → `zerver_userprofile.id`（CASCADE） | — |
| `flags` | `flags` | `BitField` | 非空；默认 `0` | — |
| `message_id` | `message` | `models.ForeignKey` | 非空；外键 → `zerver_archivedmessage.id`（CASCADE） | `zerver_archivedusermessage_message_id_5ef4f254`（Django 自动建） |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`user_profile_id`、`message_id`。

## zerver_archivedsubmessage

来源：`zerver/models/messages.py:342-343`（模型 `ArchivedSubMessage`），5 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `sender_id` | `sender` | `models.ForeignKey` | 非空；外键 → `zerver_userprofile.id`（CASCADE） | `zerver_archivedsubmessage_sender_id_c197a583`（Django 自动建） |
| `msg_type` | `msg_type` | `models.TextField` | 非空 | — |
| `content` | `content` | `models.TextField` | 非空 | — |
| `message_id` | `message` | `models.ForeignKey` | 非空；外键 → `zerver_archivedmessage.id`（CASCADE） | `zerver_archivedsubmessage_message_id_e20a2a2d`（Django 自动建） |

## zerver_archivedreaction

来源：`zerver/models/messages.py:428-455`（模型 `ArchivedReaction`），6 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `user_profile_id` | `user_profile` | `models.ForeignKey` | 非空；外键 → `zerver_userprofile.id`（CASCADE） | `zerver_archivedreaction_user_profile_id_4cb7a2cc`（Django 自动建） |
| `emoji_name` | `emoji_name` | `models.TextField` | 非空 | — |
| `reaction_type` | `reaction_type` | `models.CharField(max_length=30, choices=REACTION_TYPES)` | 非空；默认 `UNICODE_EMOJI` | — |
| `emoji_code` | `emoji_code` | `models.TextField` | 非空 | — |
| `message_id` | `message` | `models.ForeignKey` | 非空；外键 → `zerver_archivedmessage.id`（CASCADE） | `zerver_archivedreaction_message_id_080a41fe`（Django 自动建） |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`user_profile_id`、`message_id`、`reaction_type`、`emoji_code`。

## zerver_archivedattachment

来源：`zerver/models/messages.py:773-791`（模型 `ArchivedAttachment`），10 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `file_name` | `file_name` | `models.TextField` | 非空 | `zerver_archivedattachment_file_name_47581e0b`（Django 自动建） |
| `path_id` | `path_id` | `models.TextField` | 非空；唯一 | — |
| `owner_id` | `owner` | `models.ForeignKey` | 非空；外键 → `zerver_userprofile.id`（CASCADE） | `zerver_archivedattachment_owner_id_abd89ced`（Django 自动建） |
| `realm_id` | `realm` | `models.ForeignKey` | 非空；外键 → `zerver_realm.id`（CASCADE） | `zerver_archivedattachment_realm_id_95fb78cc`（Django 自动建） |
| `create_time` | `create_time` | `models.DateTimeField` | 非空；默认 `timezone_now` | `zerver_archivedattachment_create_time_699c56ce`（Django 自动建） |
| `size` | `size` | `models.IntegerField` | 非空 | — |
| `content_type` | `content_type` | `models.TextField` | — | — |
| `is_realm_public` | `is_realm_public` | `models.BooleanField` | 默认 `False` | — |
| `is_web_public` | `is_web_public` | `models.BooleanField` | 默认 `False` | — |

关联字段（不建列）：

- `messages` → `zerver_archivedmessage`，自动中间表 `zerver_archivedattachment_messages`（`archivedattachment_id`、`archivedmessage_id`）

## 来源

- [1] [oss] zulip/zulip（Apache-2.0）commit `a33a3a5` 的 `zerver/models/`、`analytics/models.py`、`confirmation/models.py`：各表的「来源」行给出模型类所在的文件与行号。表名、列名、索引与约束名的派生规则移植自 zulip 固定的 Django 5.2（`django/db/models/options.py`、`django/db/models/fields/related.py`、`django/db/models/indexes.py`、`django/db/backends/base/schema.py`、`django/db/backends/utils.py`）。
