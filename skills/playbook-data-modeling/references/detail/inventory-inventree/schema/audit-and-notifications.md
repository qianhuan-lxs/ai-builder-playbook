# InvenTree 表结构：审计与通知域

> 表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/inventory-inventree.mjs` 从源码提取，不做概括。 [1]

> 基线：inventree/InvenTree @ commit 09fc2a3（master 只读快照，经 GitHub tarball 获取）。本文 `路径:行号` 相对快照内 `src/backend/InvenTree/` 目录，只对该 commit 有效 [1]。

本子域 8 张表。读法与取舍见 [stock](../stock.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`，其余列与字段同名；写 `db_column=` 或 `Meta.db_table` 时以声明为准。
- **Django 字段**：模型类里的字段名。继承自 abstract 基类与 mixin（`InvenTreeMetadataMixin`、`BaseInvenTreeSetting`、`Order`、`PriceBreak` 等）的字段按继承顺序排在最前面；django-mptt 由 metaclass 注入的树列（level/lft/rght/tree_id/parent）排在本模型自己的列之后。
- **字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、max_digits 等，类内常量已展开）。主数据库 PostgreSQL 下列类型的映射（Django 5.2）：AutoField→serial、BigAutoField→bigserial、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、BigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、TextField→text、URLField→varchar(max_length)、UUIDField→uuid、JSONField→jsonb、DateTimeField→timestamp with time zone、DateField→date、DecimalField/RoundingDecimalField→numeric(max_digits, decimal_places)、GenericIPAddressField→inet、TreeForeignKey（django-mptt）随目标主键；InvenTree 自定义字段（InvenTreeURLField、InvenTreeQuantityField 等）的类型随其 Django 基类；MoneyField（djmoney）是 numeric 并自动生成 `<列>_currency` 币种列；BitField 不在本项目使用。
- **约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now_add`/`auto_now` 的列由 Django 在创建/保存时写入。`blank`、`validators`、`verbose_name` 只影响校验与展示，不进列清单。
- **索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`；ForeignKey 默认带单列索引，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`（摘要 = names_digest：对表名、列名、后缀做 MD5 取前缀）；`unique_together` 生成无名的唯一约束。复合、带条件、表达式索引在「索引明细」里展开列顺序与条件。

## audit_auditlogentry

来源：`audit/models.py:322-404`（模型 `AuditLogEntry`），21 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — | — |
| `object_pk` | `object_pk` | `models.CharField(max_length=255)` | 非空 | `audit_auditlogentry_object_pk_d85c0653`（Django 自动建） `audit_object_idx`（复合，表达式） | — |
| `object_id` | `object_id` | `models.BigIntegerField` | — | `audit_auditlogentry_object_id_b73d3f64`（Django 自动建） | — |
| `object_repr` | `object_repr` | `models.TextField` | 非空 | — | — |
| `serialized_data` | `serialized_data` | `models.JSONField` | — | — | — |
| `action` | `action` | `models.PositiveSmallIntegerField(choices=[(0, 'create'), (1, 'update'), (2, 'delete'), (3, 'access')])` | 非空 | `audit_auditlogentry_action_f0f92e8d`（Django 自动建） | — |
| `changes_text` | `changes_text` | `models.TextField` | 非空 | — | — |
| `changes` | `changes` | `models.JSONField` | — | — | — |
| `cid` | `cid` | `models.CharField(max_length=255)` | — | `audit_auditlogentry_cid_e1054b84`（Django 自动建） | — |
| `remote_addr` | `remote_addr` | `models.GenericIPAddressField` | — | — | — |
| `remote_port` | `remote_port` | `models.PositiveIntegerField` | — | — | — |
| `timestamp` | `timestamp` | `models.DateTimeField` | 非空；默认 `django.utils.timezone.now` | `audit_auditlogentry_timestamp_1a55e4ce`（Django 自动建） `audit_object_idx`（复合，表达式） `audit_parent_idx`（复合，表达式） | — |
| `additional_data` | `additional_data` | `models.JSONField` | — | — | — |
| `actor_id` | `actor` | `models.ForeignKey` | 外键 → `auth_user.id`（SET_NULL） | `audit_auditlogentry_actor_id_2d2c5668`（Django 自动建） | — |
| `actor_email` | `actor_email` | `models.CharField(max_length=254)` | — | — | — |
| `content_type_id` | `content_type` | `models.ForeignKey` | 非空；外键 → `django_content_type.id`（CASCADE） | `audit_auditlogentry_content_type_id_327d6926`（Django 自动建） `audit_object_idx`（复合，表达式） | — |
| `parent_content_type_id` | `parent_content_type` | `models.ForeignKey` | 外键 → `django_content_type.id`（SET_NULL） | `audit_auditlogentry_parent_content_type_id_105bd7c5`（Django 自动建） `audit_parent_idx`（复合，表达式） | — |
| `parent_object_pk` | `parent_object_pk` | `CharField(max_length=255)` | — | `audit_parent_idx`（复合，表达式） | — |
| `actor_username` | `actor_username` | `CharField(max_length=150)` | — | — | — |
| `event_type` | `event_type` | `PositiveIntegerField` | — | — | — |
| `notes` | `notes` | `CharField(max_length=512)` | — | — | Notes associated with this entry |

索引明细：

- 索引 `audit_object_idx`：`content_type_id`、`object_pk`、`timestamp`（DESC）。
- 索引 `audit_parent_idx`：`parent_content_type_id`、`parent_object_pk`、`timestamp`（DESC）。

## common_notificationentry

来源：`common/models.py:1731-1767`（模型 `NotificationEntry`），4 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `updated` | `updated` | `DateTimeField` | 自动更新时间（auto_now） | — | Timestamp of last update |
| `key` | `key` | `CharField(max_length=250)` | 非空 | — | — |
| `uid` | `uid` | `CharField(max_length=255)` | 非空 | — | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`key`、`uid`。

## common_notificationmessage

来源：`common/models.py:1770-1846`（模型 `NotificationMessage`），12 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `target_content_type_id` | `target_content_type` | `models.ForeignKey` | 非空；外键 → `django_content_type.id`（CASCADE） | `common_notificationmessage_target_content_type_id_e4b576d3`（Django 自动建） | — |
| `target_object_id` | `target_object_id` | `CharField(max_length=255)` | 非空 | — | — |
| `source_content_type_id` | `source_content_type` | `models.ForeignKey` | 外键 → `django_content_type.id`（SET_NULL） | `common_notificationmessage_source_content_type_id_17935bc3`（Django 自动建） | — |
| `source_object_id` | `source_object_id` | `CharField(max_length=255)` | — | — | — |
| `user_id` | `user` | `models.ForeignKey` | 外键 → `auth_user.id`（CASCADE） | `common_notificationmessage_user_id_4b3b9ae8`（Django 自动建） | User |
| `category` | `category` | `CharField(max_length=250)` | 非空 | — | — |
| `name` | `name` | `CharField(max_length=250)` | 非空 | — | — |
| `message` | `message` | `CharField(max_length=250)` | — | — | — |
| `link` | `link` | `URLField(max_length=500)` | — | — | Optional explicit URL associated with this notification |
| `creation` | `creation` | `DateTimeField` | 非空；自动记录创建时间（auto_now_add） | — | — |
| `read` | `read` | `BooleanField` | 非空；默认 `False` | — | — |

关联字段（不建列）：

- `target_object`（GenericForeignKey，不建列）
- `source_object`（GenericForeignKey，不建列）

## common_webhookendpoint

来源：`common/models.py:1514-1668`（模型 `WebhookEndpoint`），7 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `endpoint_id` | `endpoint_id` | `CharField(max_length=255)` | 非空；默认 `uuid.uuid4` | — | Endpoint at which this webhook is received |
| `name` | `name` | `CharField(max_length=255)` | — | — | Name for this webhook |
| `active` | `active` | `BooleanField` | 非空；默认 `True` | — | Is this webhook active |
| `user_id` | `user` | `models.ForeignKey` | 外键 → `auth_user.id`（SET_NULL） | `common_webhookendpoint_user_id_50166018`（Django 自动建） | User |
| `token` | `token` | `CharField(max_length=255)` | 默认 `uuid.uuid4` | — | Token for access |
| `secret` | `secret` | `CharField(max_length=255)` | — | — | Shared secret for HMAC |

## common_webhookmessage

来源：`common/models.py:1671-1728`（模型 `WebhookMessage`），6 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `message_id` | `message_id` | `InvenTreeUUIDField` | 主键；默认 `uuid.uuid4` | — | Unique identifier for this message |
| `host` | `host` | `CharField(max_length=255)` | 非空 | — | Host from which this message was received |
| `header` | `header` | `CharField(max_length=255)` | — | — | Header of this message |
| `body` | `body` | `JSONField` | — | — | Body of this message |
| `endpoint_id` | `endpoint` | `models.ForeignKey` | 外键 → `common_webhookendpoint.id`（SET_NULL） | `common_webhookmessage_endpoint_id_f6bc7499`（Django 自动建） | Endpoint on which this message was received |
| `worked_on` | `worked_on` | `BooleanField` | 非空；默认 `False` | — | Was the work on this message finished? |

## common_newsfeedentry

来源：`common/models.py:1849-1876`（模型 `NewsFeedEntry`），8 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `feed_id` | `feed_id` | `CharField(max_length=250)` | 非空；唯一 | — | — |
| `title` | `title` | `CharField(max_length=250)` | 非空 | — | — |
| `link` | `link` | `URLField(max_length=250)` | 非空 | — | — |
| `published` | `published` | `DateTimeField(max_length=250)` | 非空 | — | — |
| `author` | `author` | `CharField(max_length=250)` | 非空 | — | — |
| `summary` | `summary` | `CharField(max_length=250)` | 非空 | — | — |
| `read` | `read` | `BooleanField` | 非空；默认 `False` | — | Was this news item read? |

## common_emailmessage

来源：`common/models.py:3780-3926`（模型 `EmailMessage`），18 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `global_id` | `global_id` | `InvenTreeUUIDField` | 主键；默认 `uuid.uuid4` | — | Unique identifier for this message |
| `message_id_key` | `message_id_key` | `CharField(max_length=250)` | — | — | Identifier for this message (might be supplied by external system) |
| `thread_id_key` | `thread_id_key` | `CharField(max_length=250)` | — | — | Identifier for this message thread (might be supplied by external system) |
| `thread_id` | `thread` | `models.ForeignKey` | 外键 → `common_emailthread.global_id`（SET_NULL） | `common_emailmessage_thread_id_b26306ea`（Django 自动建） | Linked thread for this message |
| `subject` | `subject` | `CharField(max_length=250)` | 非空 | — | — |
| `body` | `body` | `TextField` | 非空 | — | — |
| `to` | `to` | `EmailField` | 非空 | — | — |
| `sender` | `sender` | `EmailField` | 非空 | — | — |
| `status` | `status` | `CharField(max_length=50, choices=EmailStatus.choices)` | — | — | — |
| `timestamp` | `timestamp` | `DateTimeField` | 非空；自动记录创建时间（auto_now_add） | — | — |
| `headers` | `headers` | `JSONField` | — | — | — |
| `full_message` | `full_message` | `TextField` | — | — | — |
| `direction` | `direction` | `CharField(max_length=50, choices=EmailDirection.choices)` | — | — | — |
| `priority` | `priority` | `IntegerField(choices=Priority)` | 非空 | — | — |
| `delivery_options` | `delivery_options` | `JSONField` | — | — | — |
| `error_code` | `error_code` | `CharField(max_length=50)` | — | — | — |
| `error_message` | `error_message` | `TextField` | — | — | — |
| `error_timestamp` | `error_timestamp` | `DateTimeField` | — | — | — |

## common_emailthread

来源：`common/models.py:3929-3973`（模型 `EmailThread`），6 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `key` | `key` | `CharField(max_length=250)` | — | — | Unique key for this thread (used to identify the thread) |
| `global_id` | `global_id` | `InvenTreeUUIDField` | 主键；默认 `uuid.uuid4` | — | Unique identifier for this thread |
| `started_internal` | `started_internal` | `BooleanField` | 非空；默认 `False` | — | Was this thread started internally? |
| `created` | `created` | `DateTimeField` | 非空；自动记录创建时间（auto_now_add） | — | Date and time that the thread was created |
| `updated` | `updated` | `DateTimeField` | 非空；自动更新时间（auto_now） | — | Date and time that the thread was last updated |

## 来源

- [1] [oss] inventree/InvenTree（MIT）commit `09fc2a3` 的 `src/backend/InvenTree/` 下各 app 的 `models.py` 与 `generic/models/`：各表的「来源」行给出模型类所在的文件与行号（路径相对 `src/backend/InvenTree/`，与全景、深读同一口径）。表名、列名、索引与约束名的派生规则移植自 InvenTree 固定的 Django 5.2（`django/db/models/options.py`、`django/db/models/fields/related.py`、`django/db/models/indexes.py`、`django/db/backends/base/schema.py`、`django/db/backends/utils.py`）。django-mptt（0.21.1）、djmoney、django-auditlog、rest-framework-token 注入的列与 django-auditlog Meta 里的索引，定义逐条对照本项目各 app 迁移文件的记录。
