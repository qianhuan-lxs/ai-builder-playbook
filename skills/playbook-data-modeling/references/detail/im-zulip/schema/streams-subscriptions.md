# Zulip 表结构：频道与订阅

> 表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/im-zulip.mjs` 从源码提取，不做概括。 [1]

> 基线：zulip/zulip @ a33a3a5（快照经 GitHub tarball 获取，Apache-2.0）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 6 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`，其余列与字段同名；写 `db_column=` 或 `Meta.db_table` 时以声明为准。
- **Django 字段**：模型类里的字段名。继承自 abstract 基类（含 Django 自带的 `AbstractBaseUser` / `PermissionsMixin`）的字段按继承顺序排在最前面。
- **字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、choices 等，类内常量已展开成数值）。主数据库 PostgreSQL 下列类型的映射（Django 5.2，`django/db/backends/postgresql/base.py`）：AutoField→serial、BigAutoField→bigserial、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、PositiveBigIntegerField→bigint、BigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、EmailField→varchar(254)、URLField→varchar(max_length)、TextField→text、UUIDField→uuid、JSONField→jsonb、DateTimeField→timestamp with time zone、BinaryField→bytea、SearchVectorField→tsvector、BitField（django-bitfield）→bigint；外键列的类型随目标表的主键。
- **约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now=True` 的列在每次保存时由 Django 写入。`blank`、`validators`、`related_name` 只影响校验与查询，不进列清单。
- **索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`；ForeignKey 默认带单列索引，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`；没有写 name 的 Meta.index 的名字在 makemigrations 时生成并冻结进迁移文件，本清单以迁移记录为准；两种摘要都是 names_digest（对表名、列名、后缀依次做 MD5 取前缀）；`unique_together` 生成无名的唯一约束。复合、带条件、表达式索引在「索引明细」里展开列顺序与条件。

## zerver_stream

来源：`zerver/models/streams.py:33-299`（模型 `Stream`），30 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `name` | `name` | `models.CharField(max_length=60)` | 非空 | `zerver_stream_name_2e0a6cd8`（Django 自动建） `upper_stream_name_idx`（表达式） |
| `realm_id` | `realm` | `models.ForeignKey` | 非空；外键 → `zerver_realm.id`（CASCADE） | `zerver_stream_realm_id_0d562dbb`（Django 自动建） |
| `date_created` | `date_created` | `models.DateTimeField` | 非空；默认 `timezone_now` | — |
| `creator_id` | `creator` | `models.ForeignKey` | 外键 → `zerver_userprofile.id`（SET_NULL） | `zerver_stream_creator_id_65aeba7e`（Django 自动建） |
| `deactivated` | `deactivated` | `models.BooleanField` | 非空；默认 `False` | — |
| `description` | `description` | `models.CharField(max_length=1024)` | 非空；默认 `""` | — |
| `rendered_description` | `rendered_description` | `models.TextField` | 非空；默认 `""` | — |
| `subscriber_count` | `subscriber_count` | `models.PositiveIntegerField` | 非空；默认 `0`；默认 `0`（数据库层默认） | — |
| `recipient_id` | `recipient` | `models.OneToOneField` | 唯一；外键 → `zerver_recipient.id`（SET_NULL） | — |
| `folder_id` | `folder` | `models.ForeignKey` | 外键 → `zerver_channelfolder.id`（SET_NULL） | `zerver_stream_folder_id_a1187dbd`（Django 自动建） |
| `invite_only` | `invite_only` | `models.BooleanField` | 非空；默认 `False` | — |
| `history_public_to_subscribers` | `history_public_to_subscribers` | `models.BooleanField` | 非空；默认 `True` | — |
| `is_web_public` | `is_web_public` | `models.BooleanField` | 非空；默认 `False` | — |
| `message_retention_days` | `message_retention_days` | `models.IntegerField` | — | — |
| `default_push_notifications` | `default_push_notifications` | `models.BooleanField` | 非空；默认 `False`；默认 `False`（数据库层默认） | — |
| `can_add_subscribers_group_id` | `can_add_subscribers_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_stream_can_add_subscribers_group_id_7b78ce53`（Django 自动建） |
| `can_administer_channel_group_id` | `can_administer_channel_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_stream_can_administer_channel_group_id_6d9b6d1a`（Django 自动建） |
| `can_create_topic_group_id` | `can_create_topic_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_stream_can_create_topic_group_id_911df775`（Django 自动建） |
| `can_delete_any_message_group_id` | `can_delete_any_message_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_stream_can_delete_any_message_group_id_a968d2e9`（Django 自动建） |
| `can_delete_own_message_group_id` | `can_delete_own_message_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_stream_can_delete_own_message_group_id_5f3cb17a`（Django 自动建） |
| `can_move_messages_out_of_channel_group_id` | `can_move_messages_out_of_channel_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_stream_can_move_messages_out_of_c_3e767869`（Django 自动建） |
| `can_move_messages_within_channel_group_id` | `can_move_messages_within_channel_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_stream_can_move_messages_within_c_6fe387ea`（Django 自动建） |
| `can_remove_subscribers_group_id` | `can_remove_subscribers_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_stream_can_remove_subscribers_group_id_ce4fe4b7`（Django 自动建） |
| `can_send_message_group_id` | `can_send_message_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_stream_can_send_message_group_id_52ab4abe`（Django 自动建） |
| `can_subscribe_group_id` | `can_subscribe_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_stream_can_subscribe_group_id_6e6a3b7e`（Django 自动建） |
| `can_resolve_topics_group_id` | `can_resolve_topics_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_stream_can_resolve_topics_group_id_459ee02d`（Django 自动建） |
| `first_message_id` | `first_message_id` | `models.IntegerField` | — | `zerver_stream_first_message_id_9fa3a185`（Django 自动建） |
| `is_recently_active` | `is_recently_active` | `models.BooleanField` | 非空；默认 `True`；默认 `True`（数据库层默认） | — |
| `topics_policy` | `topics_policy` | `models.PositiveSmallIntegerField` | 非空；默认 `StreamTopicsPolicyEnum.inherit.value` | — |

索引明细：

- 索引 `upper_stream_name_idx`：`name`（Upper）。

## zerver_subscription

来源：`zerver/models/streams.py:365-461`（模型 `Subscription`），14 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `user_profile_id` | `user_profile` | `models.ForeignKey` | 非空；外键 → `zerver_userprofile.id`（CASCADE） | `zerver_subscription_user_profile_id_1773aa42`（Django 自动建） `zerver_subscription_recipient_id_user_profile_id_idx`（复合，带条件） |
| `recipient_id` | `recipient` | `models.ForeignKey` | 非空；外键 → `zerver_recipient.id`（CASCADE） | `zerver_subscription_recipient_id_1e90e2cc`（Django 自动建） `zerver_subscription_recipient_id_user_profile_id_idx`（复合，带条件） |
| `active` | `active` | `models.BooleanField` | 非空；默认 `True` | — |
| `is_user_active` | `is_user_active` | `models.BooleanField` | 非空 | — |
| `is_muted` | `is_muted` | `models.BooleanField` | 非空；默认 `False` | — |
| `color` | `color` | `models.CharField(max_length=10)` | 非空；默认 `DEFAULT_STREAM_COLOR` | — |
| `pin_to_top` | `pin_to_top` | `models.BooleanField` | 非空；默认 `False` | — |
| `web_left_sidebar_topics_order` | `web_left_sidebar_topics_order` | `models.PositiveSmallIntegerField` | 非空；默认 `WEB_LEFT_SIDEBAR_TOPICS_ORDER_INHERIT`；默认 `WEB_LEFT_SIDEBAR_TOPICS_ORDER_INHERIT`（数据库层默认） | — |
| `desktop_notifications` | `desktop_notifications` | `models.BooleanField` | — | — |
| `audible_notifications` | `audible_notifications` | `models.BooleanField` | — | — |
| `push_notifications` | `push_notifications` | `models.BooleanField` | — | — |
| `email_notifications` | `email_notifications` | `models.BooleanField` | — | — |
| `wildcard_mentions_notify` | `wildcard_mentions_notify` | `models.BooleanField` | — | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`user_profile_id`、`recipient_id`。
- 索引 `zerver_subscription_recipient_id_user_profile_id_idx`：`recipient_id`、`user_profile_id`；条件 `Q(active=True, is_user_active=True)`。

## zerver_defaultstream

来源：`zerver/models/streams.py:464-469`（模型 `DefaultStream`），3 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `realm_id` | `realm` | `models.ForeignKey` | 非空；外键 → `zerver_realm.id`（CASCADE） | `zerver_defaultstream_realm_id_b5f0faf3`（Django 自动建） |
| `stream_id` | `stream` | `models.ForeignKey` | 非空；外键 → `zerver_stream.id`（CASCADE） | `zerver_defaultstream_stream_id_9a8e0616`（Django 自动建） |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`realm_id`、`stream_id`。

## zerver_defaultstreamgroup

来源：`zerver/models/streams.py:472-489`（模型 `DefaultStreamGroup`），4 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `name` | `name` | `models.CharField(max_length=60)` | 非空 | `zerver_defaultstreamgroup_name_9d9ad13f`（Django 自动建） |
| `realm_id` | `realm` | `models.ForeignKey` | 非空；外键 → `zerver_realm.id`（CASCADE） | `zerver_defaultstreamgroup_realm_id_b15f3495`（Django 自动建） |
| `description` | `description` | `models.CharField(max_length=1024)` | 非空；默认 `""` | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`realm_id`、`name`。

关联字段（不建列）：

- `streams` → `zerver_stream`，自动中间表 `zerver_defaultstreamgroup_streams`（`defaultstreamgroup_id`、`stream_id`）

## zerver_channelemailaddress

来源：`zerver/models/streams.py:496-522`（模型 `ChannelEmailAddress`），8 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `realm_id` | `realm` | `models.ForeignKey` | 非空；外键 → `zerver_realm.id`（CASCADE） | `zerver_channelemailaddress_realm_id_5d78bd6b`（Django 自动建） `zerver_channelemailaddress_realm_id_channel_id_idx`（复合） |
| `channel_id` | `channel` | `models.ForeignKey` | 非空；外键 → `zerver_stream.id`（CASCADE） | `zerver_channelemailaddress_channel_id_1510d1fc`（Django 自动建） `zerver_channelemailaddress_realm_id_channel_id_idx`（复合） |
| `creator_id` | `creator` | `models.ForeignKey` | 外键 → `zerver_userprofile.id`（CASCADE） | `zerver_channelemailaddress_creator_id_9ff113fe`（Django 自动建） |
| `sender_id` | `sender` | `models.ForeignKey` | 非空；外键 → `zerver_userprofile.id`（CASCADE） | `zerver_channelemailaddress_sender_id_05370b5c`（Django 自动建） |
| `email_token` | `email_token` | `models.CharField(max_length=32)` | 非空；唯一；默认 `generate_email_token_for_stream` | — |
| `date_created` | `date_created` | `models.DateTimeField` | 非空；默认 `timezone_now` | — |
| `deactivated` | `deactivated` | `models.BooleanField` | 非空；默认 `False` | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`channel_id`、`creator_id`、`sender_id`。
- 索引 `zerver_channelemailaddress_realm_id_channel_id_idx`：`realm_id`、`channel_id`。

## zerver_channelfolder

来源：`zerver/models/channel_folders.py:10-32`（模型 `ChannelFolder`），9 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `realm_id` | `realm` | `models.ForeignKey` | 非空；外键 → `zerver_realm.id`（CASCADE） | `zerver_channelfolder_realm_id_926bf4b5`（Django 自动建） |
| `name` | `name` | `models.CharField(max_length=60)` | 非空 | — |
| `description` | `description` | `models.CharField(max_length=1024)` | 非空；默认 `""` | — |
| `rendered_description` | `rendered_description` | `models.TextField` | 非空；默认 `""` | — |
| `order` | `order` | `models.IntegerField` | 非空；默认 `0` | — |
| `date_created` | `date_created` | `models.DateTimeField` | 非空；默认 `timezone_now` | — |
| `creator_id` | `creator` | `models.ForeignKey` | 外键 → `zerver_userprofile.id`（SET_NULL） | `zerver_channelfolder_creator_id_2ef63f8d`（Django 自动建） |
| `is_archived` | `is_archived` | `models.BooleanField` | 非空；默认 `False` | — |

索引明细：

- 唯一约束 `unique_realm_folder_name_when_not_archived`：`name`、`realm_id`；条件 `Q(is_archived=False)`。

## 来源

- [1] [oss] zulip/zulip（Apache-2.0）commit `a33a3a5` 的 `zerver/models/`、`analytics/models.py`、`confirmation/models.py`：各表的「来源」行给出模型类所在的文件与行号。表名、列名、索引与约束名的派生规则移植自 zulip 固定的 Django 5.2（`django/db/models/options.py`、`django/db/models/fields/related.py`、`django/db/models/indexes.py`、`django/db/backends/base/schema.py`、`django/db/backends/utils.py`）。
