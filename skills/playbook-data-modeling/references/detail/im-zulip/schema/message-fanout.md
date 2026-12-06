# Zulip 表结构：消息与扇出

> 表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/im-zulip.mjs` 从源码提取，不做概括。 [1]

> 基线：zulip/zulip @ a33a3a5（快照经 GitHub tarball 获取，Apache-2.0）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 8 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`，其余列与字段同名；写 `db_column=` 或 `Meta.db_table` 时以声明为准。
- **Django 字段**：模型类里的字段名。继承自 abstract 基类（含 Django 自带的 `AbstractBaseUser` / `PermissionsMixin`）的字段按继承顺序排在最前面。
- **字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、choices 等，类内常量已展开成数值）。主数据库 PostgreSQL 下列类型的映射（Django 5.2，`django/db/backends/postgresql/base.py`）：AutoField→serial、BigAutoField→bigserial、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、PositiveBigIntegerField→bigint、BigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、EmailField→varchar(254)、URLField→varchar(max_length)、TextField→text、UUIDField→uuid、JSONField→jsonb、DateTimeField→timestamp with time zone、BinaryField→bytea、SearchVectorField→tsvector、BitField（django-bitfield）→bigint；外键列的类型随目标表的主键。
- **约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now=True` 的列在每次保存时由 Django 写入。`blank`、`validators`、`related_name` 只影响校验与查询，不进列清单。
- **索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`；ForeignKey 默认带单列索引，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`；没有写 name 的 Meta.index 的名字在 makemigrations 时生成并冻结进迁移文件，本清单以迁移记录为准；两种摘要都是 names_digest（对表名、列名、后缀依次做 MD5 取前缀）；`unique_together` 生成无名的唯一约束。复合、带条件、表达式索引在「索引明细」里展开列顺序与条件。

## zerver_recipient

来源：`zerver/models/recipients.py:15-61`（模型 `Recipient`），3 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField` | 主键；自增 | — |
| `type_id` | `type_id` | `models.IntegerField` | 非空 | `zerver_recipient_type_id_dbad0d89`（Django 自动建） |
| `type` | `type` | `models.PositiveSmallIntegerField` | 非空 | `zerver_recipient_type_139dd891`（Django 自动建） |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`type`、`type`。

## zerver_huddle

来源：`zerver/models/recipients.py:104-134`（模型 `DirectMessageGroup`），4 列。表名 zerver_huddle 来自 `Meta.db_table`（默认命名是 zerver_directmessagegroup）。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `huddle_hash` | `huddle_hash` | `models.CharField(max_length=40)` | 非空 | 唯一约束 `zerver_huddle_huddle_hash_key` |
| `recipient_id` | `recipient` | `models.OneToOneField` | 唯一；外键 → `zerver_recipient.id`（SET_NULL） | — |
| `group_size` | `group_size` | `models.IntegerField` | 非空 | — |

## zerver_message

来源：`zerver/models/messages.py:167-299`（模型 `Message`），18 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField` | 主键；自增 | `zerver_message_realm_recipient_id`（复合） `zerver_message_realm_upper_subject`（复合，带条件，表达式） `zerver_message_realm_recipient_upper_subject`（复合，带条件，表达式） `zerver_message_realm_recipient_subject`（复合，带条件，表达式） `zerver_message_realm_id`（复合，表达式） `zerver_message_edit_history_id`（带条件） |
| `sender_id` | `sender` | `models.ForeignKey` | 非空；外键 → `zerver_userprofile.id`（CASCADE） | `zerver_message_sender_id_77b89151`（Django 自动建） `zerver_message_realm_sender_recipient`（复合） |
| `recipient_id` | `recipient` | `models.ForeignKey` | 非空；外键 → `zerver_recipient.id`（CASCADE） | `zerver_message_recipient_id_5a7b6f03`（Django 自动建） `zerver_message_realm_recipient_id`（复合） `zerver_message_realm_recipient_date_sent`（复合） `zerver_message_realm_sender_recipient`（复合） `zerver_message_realm_recipient_upper_subject`（复合，带条件，表达式） `zerver_message_realm_recipient_subject`（复合，带条件，表达式） |
| `realm_id` | `realm` | `models.ForeignKey` | 非空；外键 → `zerver_realm.id`（CASCADE） | `zerver_message_realm_id_849a39c8`（Django 自动建） `zerver_message_realm_recipient_id`（复合） `zerver_message_realm_recipient_date_sent`（复合） `zerver_message_realm_sender_recipient`（复合） `zerver_message_realm_date_sent`（复合） `zerver_message_realm_upper_subject`（复合，带条件，表达式） `zerver_message_realm_recipient_upper_subject`（复合，带条件，表达式） `zerver_message_realm_recipient_subject`（复合，带条件，表达式） `zerver_message_realm_id`（复合，表达式） |
| `type` | `type` | `models.PositiveSmallIntegerField(choices=MessageType.choices)` | 非空；默认 `MessageType.NORMAL`；默认 `MessageType.NORMAL`（数据库层默认） | — |
| `subject` | `subject` | `models.CharField(max_length=60)` | 非空 | `zerver_message_subject_cbe8c4b9`（Django 自动建） `zerver_message_realm_upper_subject`（复合，带条件，表达式） `zerver_message_realm_recipient_upper_subject`（复合，带条件，表达式） `zerver_message_realm_recipient_subject`（复合，带条件，表达式） |
| `content` | `content` | `models.TextField` | 非空 | — |
| `rendered_content` | `rendered_content` | `models.TextField` | — | — |
| `rendered_content_version` | `rendered_content_version` | `models.IntegerField` | — | — |
| `date_sent` | `date_sent` | `models.DateTimeField` | 非空 | `zerver_message_date_sent_3b5b05d8`（Django 自动建） `zerver_message_realm_recipient_date_sent`（复合） `zerver_message_realm_date_sent`（复合） |
| `sending_client_id` | `sending_client` | `models.ForeignKey` | 非空；外键 → `zerver_client.id`（CASCADE） | `zerver_message_sending_client_id_1c38413f`（Django 自动建） |
| `last_edit_time` | `last_edit_time` | `models.DateTimeField` | — | — |
| `edit_history` | `edit_history` | `models.TextField` | — | — |
| `has_attachment` | `has_attachment` | `models.BooleanField` | 非空；默认 `False` | `zerver_message_has_attachment_a3fd5bf6`（Django 自动建） |
| `has_image` | `has_image` | `models.BooleanField` | 非空；默认 `False` | `zerver_message_has_image_ff9a0b90`（Django 自动建） |
| `has_link` | `has_link` | `models.BooleanField` | 非空；默认 `False` | `zerver_message_has_link_4171c207`（Django 自动建） |
| `is_channel_message` | `is_channel_message` | `models.BooleanField` | 非空；默认 `True` | `zerver_message_is_channel_message_ca4058ca`（Django 自动建） |
| `search_tsvector` | `search_tsvector` | `SearchVectorField` | — | `zerver_message_search_tsvector`（GIN） |

索引明细：

- 索引 `zerver_message_search_tsvector`（GIN）：`search_tsvector`；fastupdate=False。
- 索引 `zerver_message_realm_recipient_id`：`realm_id`、`recipient_id`、`id`。
- 索引 `zerver_message_realm_recipient_date_sent`：`realm_id`、`recipient_id`、`date_sent`。
- 索引 `zerver_message_realm_sender_recipient`：`realm_id`、`sender_id`、`recipient_id`。
- 索引 `zerver_message_realm_date_sent`：`realm_id`、`date_sent`。
- 索引 `zerver_message_realm_upper_subject`：`realm_id`、`subject`（Upper）、`id`（DESC）；条件 `Q(is_channel_message=True)`。
- 索引 `zerver_message_realm_recipient_upper_subject`：`realm_id`、`recipient_id`、`subject`（Upper）、`id`（DESC）；条件 `Q(is_channel_message=True)`。
- 索引 `zerver_message_realm_recipient_subject`：`realm_id`、`recipient_id`、`subject`、`id`（DESC）；条件 `Q(is_channel_message=True)`。
- 索引 `zerver_message_realm_id`：`realm_id`、`id`（DESC）。
- 索引 `zerver_message_edit_history_id`：`id`；条件 `Q(edit_history__isnull=False)`。

## zerver_usermessage

来源：`zerver/models/messages.py:574-691`（模型 `UserMessage`），4 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField` | 主键；自增 | — |
| `user_profile_id` | `user_profile` | `models.ForeignKey` | 非空；外键 → `zerver_userprofile.id`（CASCADE） | `zerver_usermessage_starred_message_id`（复合，带条件） `zerver_usermessage_mentioned_message_id`（复合，带条件） `zerver_usermessage_unread_message_id`（复合，带条件） `zerver_usermessage_has_alert_word_message_id`（复合，带条件） `zerver_usermessage_wildcard_mentioned_message_id`（复合，带条件） `zerver_usermessage_any_mentioned_message_id`（复合，带条件） `zerver_usermessage_is_private_message_id`（复合，带条件） `zerver_usermessage_is_private_unread_message_id`（复合，带条件） `zerver_usermessage_active_mobile_push_notification_id`（复合，带条件） |
| `flags` | `flags` | `BitField` | 非空；默认 `0` | — |
| `message_id` | `message` | `models.ForeignKey` | 非空；外键 → `zerver_message.id`（CASCADE） | `zerver_usermessage_message_id_f6e63a33`（Django 自动建） `zerver_usermessage_starred_message_id`（复合，带条件） `zerver_usermessage_mentioned_message_id`（复合，带条件） `zerver_usermessage_unread_message_id`（复合，带条件） `zerver_usermessage_has_alert_word_message_id`（复合，带条件） `zerver_usermessage_wildcard_mentioned_message_id`（复合，带条件） `zerver_usermessage_any_mentioned_message_id`（复合，带条件） `zerver_usermessage_is_private_message_id`（复合，带条件） `zerver_usermessage_is_private_unread_message_id`（复合，带条件） `zerver_usermessage_active_mobile_push_notification_id`（复合，带条件） `zerver_usermessage_message_active_mobile_push_notification_idx`（带条件） |

索引明细：

- 索引 `zerver_usermessage_starred_message_id`：`user_profile_id`、`message_id`；条件 `Q(flags__andnz=AbstractUserMessage.flags.starred.mask)`。
- 索引 `zerver_usermessage_mentioned_message_id`：`user_profile_id`、`message_id`；条件 `Q(flags__andnz=AbstractUserMessage.flags.mentioned.mask)`。
- 索引 `zerver_usermessage_unread_message_id`：`user_profile_id`、`message_id`；条件 `Q(flags__andz=AbstractUserMessage.flags.read.mask)`。
- 索引 `zerver_usermessage_has_alert_word_message_id`：`user_profile_id`、`message_id`；条件 `Q(flags__andnz=AbstractUserMessage.flags.has_alert_word.mask)`。
- 索引 `zerver_usermessage_wildcard_mentioned_message_id`：`user_profile_id`、`message_id`；条件 `Q(flags__andnz=AbstractUserMessage.flags.mentioned.mask) | Q(flags__andnz=AbstractUserMessage.flags.stream_wildcard_mentioned.mask)`。
- 索引 `zerver_usermessage_any_mentioned_message_id`：`user_profile_id`、`message_id`；条件 `Q( flags__andnz=AbstractUserMessage.flags.mentioned.mask | AbstractUserMessage.flags.stream_wildcard_mentioned.mask | AbstractUserMessage.flags.topic_wildcard_mentioned.mask | AbstractUserMessage.flags.group_mentioned.mask )`。
- 索引 `zerver_usermessage_is_private_message_id`：`user_profile_id`、`message_id`；条件 `Q(flags__andnz=AbstractUserMessage.flags.is_private.mask)`。
- 索引 `zerver_usermessage_is_private_unread_message_id`：`user_profile_id`、`message_id`；条件 `( Q(flags__andnz=AbstractUserMessage.flags.is_private.mask) & Q(flags__andz=AbstractUserMessage.flags.read.mask) )`。
- 索引 `zerver_usermessage_active_mobile_push_notification_id`：`user_profile_id`、`message_id`；条件 `Q( flags__andnz=AbstractUserMessage.flags.active_mobile_push_notification.mask )`。
- 索引 `zerver_usermessage_message_active_mobile_push_notification_idx`：`message_id`；条件 `Q( flags__andnz=AbstractUserMessage.flags.active_mobile_push_notification.mask )`。

## zerver_submessage

来源：`zerver/models/messages.py:331-339`（模型 `SubMessage`），5 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `sender_id` | `sender` | `models.ForeignKey` | 非空；外键 → `zerver_userprofile.id`（CASCADE） | `zerver_submessage_sender_id_b1aa97b8`（Django 自动建） |
| `msg_type` | `msg_type` | `models.TextField` | 非空 | — |
| `content` | `content` | `models.TextField` | 非空 | — |
| `message_id` | `message` | `models.ForeignKey` | 非空；外键 → `zerver_message.id`（CASCADE） | `zerver_submessage_message_id_6d3b8d8e`（Django 自动建） |

## zerver_scheduledmessage

来源：`zerver/models/scheduled_jobs.py:152-275`（模型 `ScheduledMessage`），20 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `sender_id` | `sender` | `models.ForeignKey` | 非空；外键 → `zerver_userprofile.id`（CASCADE） | `zerver_scheduledmessage_sender_id_59505f98`（Django 自动建） `zerver_realm_unsent_scheduled_messages_by_user`（复合，带条件） |
| `recipient_id` | `recipient` | `models.ForeignKey` | 非空；外键 → `zerver_recipient.id`（CASCADE） | `zerver_scheduledmessage_recipient_id_3eeb838b`（Django 自动建） |
| `subject` | `subject` | `models.CharField(max_length=60)` | 非空 | — |
| `content` | `content` | `models.TextField` | 非空 | — |
| `rendered_content` | `rendered_content` | `models.TextField` | 非空 | — |
| `sending_client_id` | `sending_client` | `models.ForeignKey` | 非空；外键 → `zerver_client.id`（CASCADE） | `zerver_scheduledmessage_sending_client_id_5e82bf79`（Django 自动建） |
| `stream_id` | `stream` | `models.ForeignKey` | 外键 → `zerver_stream.id`（CASCADE） | `zerver_scheduledmessage_stream_id_45dc289f`（Django 自动建） |
| `realm_id` | `realm` | `models.ForeignKey` | 非空；外键 → `zerver_realm.id`（CASCADE） | `zerver_scheduledmessage_realm_id_9111bebd`（Django 自动建） `zerver_realm_unsent_scheduled_messages_by_user`（复合，带条件） |
| `scheduled_timestamp` | `scheduled_timestamp` | `models.DateTimeField` | 非空 | `zerver_scheduledmessage_scheduled_timestamp_bdc67eab`（Django 自动建） `zerver_unsent_scheduled_messages_by_time`（带条件） `zerver_realm_unsent_scheduled_messages_by_user`（复合，带条件） |
| `read_by_sender` | `read_by_sender` | `models.BooleanField` | 非空 | — |
| `delivered` | `delivered` | `models.BooleanField` | 非空；默认 `False` | — |
| `delivered_message_id` | `delivered_message` | `models.ForeignKey` | 外键 → `zerver_message.id`（CASCADE） | `zerver_scheduledmessage_delivered_message_id_e971c426`（Django 自动建） |
| `has_attachment` | `has_attachment` | `models.BooleanField` | 非空；默认 `False` | `zerver_scheduledmessage_has_attachment_99be5ced`（Django 自动建） |
| `request_timestamp` | `request_timestamp` | `models.DateTimeField` | 非空；默认 `timezone_now` | — |
| `reminder_target_message_id` | `reminder_target_message_id` | `models.IntegerField` | — | — |
| `reminder_note` | `reminder_note` | `models.TextField` | — | — |
| `failed` | `failed` | `models.BooleanField` | 非空；默认 `False` | — |
| `failure_message` | `failure_message` | `models.TextField` | — | — |
| `delivery_type` | `delivery_type` | `models.PositiveSmallIntegerField(choices=DELIVERY_TYPES)` | 非空；默认 `SEND_LATER` | `zerver_realm_unsent_scheduled_messages_by_user`（复合，带条件） |

索引明细：

- 索引 `zerver_unsent_scheduled_messages_by_time`：`scheduled_timestamp`；条件 `Q( delivered=False, failed=False, )`。
- 索引 `zerver_realm_unsent_scheduled_messages_by_user`：`realm_id`、`sender_id`、`delivery_type`、`scheduled_timestamp`；条件 `Q( delivered=False, )`。

## zerver_draft

来源：`zerver/models/drafts.py:12-36`（模型 `Draft`），6 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `user_profile_id` | `user_profile` | `models.ForeignKey` | 非空；外键 → `zerver_userprofile.id`（CASCADE） | `zerver_draft_user_profile_id_4a215f11`（Django 自动建） |
| `recipient_id` | `recipient` | `models.ForeignKey` | 外键 → `zerver_recipient.id`（SET_NULL） | `zerver_draft_recipient_id_b9b91732`（Django 自动建） |
| `topic` | `topic` | `models.CharField(max_length=60)` | 非空 | `zerver_draft_topic_d26ca08b`（Django 自动建） |
| `content` | `content` | `models.TextField` | 非空 | — |
| `last_edit_time` | `last_edit_time` | `models.DateTimeField` | 非空 | `zerver_draft_last_edit_time_da238c24`（Django 自动建） |

## zerver_onboardingusermessage

来源：`zerver/models/messages.py:828-839`（模型 `OnboardingUserMessage`），4 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `realm_id` | `realm` | `models.ForeignKey` | 非空；外键 → `zerver_realm.id`（CASCADE） | `zerver_onboardingusermessage_realm_id_ef89682e`（Django 自动建） |
| `message_id` | `message` | `models.ForeignKey` | 非空；外键 → `zerver_message.id`（CASCADE） | `zerver_onboardingusermessage_message_id_ec6c709e`（Django 自动建） |
| `flags` | `flags` | `BitField` | 非空；默认 `0` | — |

## 来源

- [1] [oss] zulip/zulip（Apache-2.0）commit `a33a3a5` 的 `zerver/models/`、`analytics/models.py`、`confirmation/models.py`：各表的「来源」行给出模型类所在的文件与行号。表名、列名、索引与约束名的派生规则移植自 zulip 固定的 Django 5.2（`django/db/models/options.py`、`django/db/models/fields/related.py`、`django/db/models/indexes.py`、`django/db/backends/base/schema.py`、`django/db/backends/utils.py`）。
