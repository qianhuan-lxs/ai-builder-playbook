# Zulip 表结构：审计

> 表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/im-zulip.mjs` 从源码提取，不做概括。 [1]

> 基线：zulip/zulip @ a33a3a5（快照经 GitHub tarball 获取，Apache-2.0）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 1 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`，其余列与字段同名；写 `db_column=` 或 `Meta.db_table` 时以声明为准。
- **Django 字段**：模型类里的字段名。继承自 abstract 基类（含 Django 自带的 `AbstractBaseUser` / `PermissionsMixin`）的字段按继承顺序排在最前面。
- **字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、choices 等，类内常量已展开成数值）。主数据库 PostgreSQL 下列类型的映射（Django 5.2，`django/db/backends/postgresql/base.py`）：AutoField→serial、BigAutoField→bigserial、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、PositiveBigIntegerField→bigint、BigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、EmailField→varchar(254)、URLField→varchar(max_length)、TextField→text、UUIDField→uuid、JSONField→jsonb、DateTimeField→timestamp with time zone、BinaryField→bytea、SearchVectorField→tsvector、BitField（django-bitfield）→bigint；外键列的类型随目标表的主键。
- **约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now=True` 的列在每次保存时由 Django 写入。`blank`、`validators`、`related_name` 只影响校验与查询，不进列清单。
- **索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`；ForeignKey 默认带单列索引，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`；没有写 name 的 Meta.index 的名字在 makemigrations 时生成并冻结进迁移文件，本清单以迁移记录为准；两种摘要都是 names_digest（对表名、列名、后缀依次做 MD5 取前缀）；`unique_together` 生成无名的唯一约束。复合、带条件、表达式索引在「索引明细」里展开列顺序与条件。

## zerver_realmauditlog

来源：`zerver/models/realm_audit_logs.py:216-313`（模型 `RealmAuditLog`），13 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `event_time` | `event_time` | `models.DateTimeField` | 非空 | `zerver_realmauditlog_event_time_799bd0ca`（Django 自动建） `zerver_realmauditlog_realm__event_type__event_time`（复合） `zerver_realmauditlog_user_activations_idx`（复合，带条件） |
| `backfilled` | `backfilled` | `models.BooleanField` | 非空；默认 `False` | — |
| `extra_data` | `extra_data` | `models.JSONField` | 非空；默认 `dict` | — |
| `event_type` | `event_type` | `models.PositiveSmallIntegerField` | 非空 | `zerver_realmauditlog_realm__event_type__event_time`（复合） |
| `realm_id` | `realm` | `models.ForeignKey` | 非空；外键 → `zerver_realm.id`（CASCADE） | `zerver_realmauditlog_realm_id_7d25fe8b`（Django 自动建） `zerver_realmauditlog_realm__event_type__event_time`（复合） |
| `acting_user_id` | `acting_user` | `models.ForeignKey` | 外键 → `zerver_userprofile.id`（CASCADE） | `zerver_realmauditlog_acting_user_id_6d709cd1`（Django 自动建） |
| `modified_user_id` | `modified_user` | `models.ForeignKey` | 外键 → `zerver_userprofile.id`（CASCADE） | `zerver_realmauditlog_modified_user_id_fa063d3c`（Django 自动建） `zerver_realmauditlog_user_subscriptions_idx`（复合，带条件） `zerver_realmauditlog_user_activations_idx`（复合，带条件） |
| `modified_stream_id` | `modified_stream` | `models.ForeignKey` | 外键 → `zerver_stream.id`（CASCADE） | `zerver_realmauditlog_modified_stream_id_4de0252c`（Django 自动建） `zerver_realmauditlog_user_subscriptions_idx`（复合，带条件） |
| `modified_user_group_id` | `modified_user_group` | `models.ForeignKey` | 外键 → `zerver_namedusergroup.usergroup_ptr_id`（CASCADE） | `zerver_realmauditlog_modified_user_group_id_56329312`（Django 自动建） |
| `modified_channel_folder_id` | `modified_channel_folder` | `models.ForeignKey` | 外键 → `zerver_channelfolder.id`（CASCADE） | `zerver_realmauditlog_modified_channel_folder_id_7f950cfd`（Django 自动建） |
| `event_last_message_id` | `event_last_message_id` | `models.IntegerField` | — | — |
| `scrubbed` | `scrubbed` | `models.BooleanField` | 非空；默认 `False`；默认 `False`（数据库层默认） | — |

索引明细：

- 索引 `zerver_realmauditlog_realm__event_type__event_time`：`realm_id`、`event_type`、`event_time`。
- 索引 `zerver_realmauditlog_user_subscriptions_idx`：`modified_user_id`、`modified_stream_id`；条件 `Q( event_type__in=[ AuditLogEventType.SUBSCRIPTION_CREATED, AuditLogEventType.SUBSCRIPTION_ACTIVATED, AuditLogEventType.SUBSCRIPTION_DEACTIVATED, ] )`。
- 索引 `zerver_realmauditlog_user_activations_idx`：`modified_user_id`、`event_time`；条件 `Q( event_type__in=[ AuditLogEventType.USER_CREATED, AuditLogEventType.USER_ACTIVATED, AuditLogEventType.USER_DEACTIVATED, AuditLogEventType.USER_REACTIVATED, ] )`。

## 来源

- [1] [oss] zulip/zulip（Apache-2.0）commit `a33a3a5` 的 `zerver/models/`、`analytics/models.py`、`confirmation/models.py`：各表的「来源」行给出模型类所在的文件与行号。表名、列名、索引与约束名的派生规则移植自 zulip 固定的 Django 5.2（`django/db/models/options.py`、`django/db/models/fields/related.py`、`django/db/models/indexes.py`、`django/db/backends/base/schema.py`、`django/db/backends/utils.py`）。
