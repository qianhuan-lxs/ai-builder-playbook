# Zulip 表结构：用户与身份

> 表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/im-zulip.mjs` 从源码提取，不做概括。 [1]

> 基线：zulip/zulip @ a33a3a5（快照经 GitHub tarball 获取，Apache-2.0）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 13 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`，其余列与字段同名；写 `db_column=` 或 `Meta.db_table` 时以声明为准。
- **Django 字段**：模型类里的字段名。继承自 abstract 基类（含 Django 自带的 `AbstractBaseUser` / `PermissionsMixin`）的字段按继承顺序排在最前面。
- **字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、choices 等，类内常量已展开成数值）。主数据库 PostgreSQL 下列类型的映射（Django 5.2，`django/db/backends/postgresql/base.py`）：AutoField→serial、BigAutoField→bigserial、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、PositiveBigIntegerField→bigint、BigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、EmailField→varchar(254)、URLField→varchar(max_length)、TextField→text、UUIDField→uuid、JSONField→jsonb、DateTimeField→timestamp with time zone、BinaryField→bytea、SearchVectorField→tsvector、BitField（django-bitfield）→bigint；外键列的类型随目标表的主键。
- **约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now=True` 的列在每次保存时由 Django 写入。`blank`、`validators`、`related_name` 只影响校验与查询，不进列清单。
- **索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`；ForeignKey 默认带单列索引，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`；没有写 name 的 Meta.index 的名字在 makemigrations 时生成并冻结进迁移文件，本清单以迁移记录为准；两种摘要都是 names_digest（对表名、列名、后缀依次做 MD5 取前缀）；`unique_together` 生成无名的唯一约束。复合、带条件、表达式索引在「索引明细」里展开列顺序与条件。

## zerver_userprofile

来源：`zerver/models/users.py:471-999`（模型 `UserProfile`），101 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `enter_sends` | `enter_sends` | `models.BooleanField` | 非空；默认 `False` | — |
| `left_side_userlist` | `left_side_userlist` | `models.BooleanField` | 非空；默认 `False` | — |
| `default_language` | `default_language` | `models.CharField(max_length=MAX_LANGUAGE_ID_LENGTH)` | 非空；默认 `"en"` | — |
| `web_home_view` | `web_home_view` | `models.TextField` | 非空；默认 `"inbox"` | — |
| `web_escape_navigates_to_home_view` | `web_escape_navigates_to_home_view` | `models.BooleanField` | 非空；默认 `True` | — |
| `fluid_layout_width` | `fluid_layout_width` | `models.BooleanField` | 非空；默认 `False` | — |
| `high_contrast_mode` | `high_contrast_mode` | `models.BooleanField` | 非空；默认 `False` | — |
| `translate_emoticons` | `translate_emoticons` | `models.BooleanField` | 非空；默认 `False` | — |
| `display_emoji_reaction_users` | `display_emoji_reaction_users` | `models.BooleanField` | 非空；默认 `True` | — |
| `twenty_four_hour_time` | `twenty_four_hour_time` | `models.BooleanField` | 非空；默认 `False` | — |
| `starred_message_counts` | `starred_message_counts` | `models.BooleanField` | 非空；默认 `True` | — |
| `web_suggest_update_timezone` | `web_suggest_update_timezone` | `models.BooleanField` | 非空；默认 `True` | — |
| `color_scheme` | `color_scheme` | `models.PositiveSmallIntegerField` | 非空；默认 `COLOR_SCHEME_AUTOMATIC` | — |
| `web_font_size_px` | `web_font_size_px` | `models.PositiveSmallIntegerField` | 非空；默认 `WEB_FONT_SIZE_PX_DEFAULT` | — |
| `web_line_height_percent` | `web_line_height_percent` | `models.PositiveSmallIntegerField` | 非空；默认 `WEB_LINE_HEIGHT_PERCENT_DEFAULT` | — |
| `web_animate_image_previews` | `web_animate_image_previews` | `models.TextField` | 非空；默认 `"on_hover"` | — |
| `demote_inactive_streams` | `demote_inactive_streams` | `models.PositiveSmallIntegerField` | 非空；默认 `DEMOTE_STREAMS_AUTOMATIC` | — |
| `web_left_sidebar_show_channel_folders` | `web_left_sidebar_show_channel_folders` | `models.BooleanField` | 非空；默认 `True`；默认 `True`（数据库层默认） | — |
| `web_left_sidebar_topics_order` | `web_left_sidebar_topics_order` | `models.PositiveSmallIntegerField` | 非空；默认 `WEB_LEFT_SIDEBAR_TOPICS_ORDER_RECENT_ACTIVITY`；默认 `WEB_LEFT_SIDEBAR_TOPICS_ORDER_RECENT_ACTIVITY`（数据库层默认） | — |
| `web_mark_read_on_scroll_policy` | `web_mark_read_on_scroll_policy` | `models.SmallIntegerField` | 非空；默认 `MARK_READ_ON_SCROLL_ALWAYS` | — |
| `web_channel_default_view` | `web_channel_default_view` | `models.SmallIntegerField` | 非空；默认 `WEB_CHANNEL_DEFAULT_VIEW_FIRST_TOPIC`；默认 `WEB_CHANNEL_DEFAULT_VIEW_FIRST_TOPIC`（数据库层默认） | — |
| `emojiset` | `emojiset` | `models.CharField(max_length=20, choices=EMOJISET_CHOICES)` | 非空；默认 `GOOGLE_EMOJISET` | — |
| `user_list_style` | `user_list_style` | `models.PositiveSmallIntegerField` | 非空；默认 `USER_LIST_STYLE_WITH_AVATAR` | — |
| `web_stream_unreads_count_display_policy` | `web_stream_unreads_count_display_policy` | `models.PositiveSmallIntegerField` | 非空；默认 `WEB_STREAM_UNREADS_COUNT_DISPLAY_POLICY_UNMUTED_STREAMS` | — |
| `web_left_sidebar_unreads_count_summary` | `web_left_sidebar_unreads_count_summary` | `models.BooleanField` | 非空；默认 `True`；默认 `True`（数据库层默认） | — |
| `web_navigate_to_sent_message` | `web_navigate_to_sent_message` | `models.BooleanField` | 非空；默认 `True` | — |
| `web_right_click_opens_message_actions_menu` | `web_right_click_opens_message_actions_menu` | `models.BooleanField` | 非空；默认 `False`；默认 `False`（数据库层默认） | — |
| `email_notifications_batching_period_seconds` | `email_notifications_batching_period_seconds` | `models.IntegerField` | 非空；默认 `120` | — |
| `enable_stream_desktop_notifications` | `enable_stream_desktop_notifications` | `models.BooleanField` | 非空；默认 `False` | — |
| `enable_stream_email_notifications` | `enable_stream_email_notifications` | `models.BooleanField` | 非空；默认 `False` | — |
| `enable_stream_push_notifications` | `enable_stream_push_notifications` | `models.BooleanField` | 非空；默认 `False` | — |
| `enable_stream_audible_notifications` | `enable_stream_audible_notifications` | `models.BooleanField` | 非空；默认 `False` | — |
| `notification_sound` | `notification_sound` | `models.CharField(max_length=20)` | 非空；默认 `"zulip"` | — |
| `wildcard_mentions_notify` | `wildcard_mentions_notify` | `models.BooleanField` | 非空；默认 `True` | — |
| `enable_followed_topic_desktop_notifications` | `enable_followed_topic_desktop_notifications` | `models.BooleanField` | 非空；默认 `True` | — |
| `enable_followed_topic_email_notifications` | `enable_followed_topic_email_notifications` | `models.BooleanField` | 非空；默认 `True` | — |
| `enable_followed_topic_push_notifications` | `enable_followed_topic_push_notifications` | `models.BooleanField` | 非空；默认 `True` | — |
| `enable_followed_topic_audible_notifications` | `enable_followed_topic_audible_notifications` | `models.BooleanField` | 非空；默认 `True` | — |
| `enable_followed_topic_wildcard_mentions_notify` | `enable_followed_topic_wildcard_mentions_notify` | `models.BooleanField` | 非空；默认 `True` | — |
| `enable_desktop_notifications` | `enable_desktop_notifications` | `models.BooleanField` | 非空；默认 `True` | — |
| `pm_content_in_desktop_notifications` | `pm_content_in_desktop_notifications` | `models.BooleanField` | 非空；默认 `True` | — |
| `enable_sounds` | `enable_sounds` | `models.BooleanField` | 非空；默认 `True` | — |
| `enable_offline_email_notifications` | `enable_offline_email_notifications` | `models.BooleanField` | 非空；默认 `True` | — |
| `message_content_in_email_notifications` | `message_content_in_email_notifications` | `models.BooleanField` | 非空；默认 `True` | — |
| `enable_offline_push_notifications` | `enable_offline_push_notifications` | `models.BooleanField` | 非空；默认 `True` | — |
| `enable_online_push_notifications` | `enable_online_push_notifications` | `models.BooleanField` | 非空；默认 `True` | — |
| `desktop_icon_count_display` | `desktop_icon_count_display` | `models.PositiveSmallIntegerField` | 非空；默认 `DESKTOP_ICON_COUNT_DISPLAY_MESSAGES` | — |
| `enable_digest_emails` | `enable_digest_emails` | `models.BooleanField` | 非空；默认 `True` | — |
| `enable_login_emails` | `enable_login_emails` | `models.BooleanField` | 非空；默认 `True` | — |
| `enable_marketing_emails` | `enable_marketing_emails` | `models.BooleanField` | 非空；默认 `True` | — |
| `presence_enabled` | `presence_enabled` | `models.BooleanField` | 非空；默认 `True` | — |
| `realm_name_in_email_notifications_policy` | `realm_name_in_email_notifications_policy` | `models.PositiveSmallIntegerField` | 非空；默认 `REALM_NAME_IN_EMAIL_NOTIFICATIONS_POLICY_AUTOMATIC` | — |
| `automatically_follow_topics_policy` | `automatically_follow_topics_policy` | `models.PositiveSmallIntegerField` | 非空；默认 `AUTOMATICALLY_CHANGE_VISIBILITY_POLICY_ON_INITIATION` | — |
| `automatically_unmute_topics_in_muted_streams_policy` | `automatically_unmute_topics_in_muted_streams_policy` | `models.PositiveSmallIntegerField` | 非空；默认 `AUTOMATICALLY_CHANGE_VISIBILITY_POLICY_ON_SEND` | — |
| `automatically_follow_topics_where_mentioned` | `automatically_follow_topics_where_mentioned` | `models.BooleanField` | 非空；默认 `True` | — |
| `resolved_topic_notice_auto_read_policy` | `resolved_topic_notice_auto_read_policy` | `models.PositiveSmallIntegerField` | 非空；默认 `ResolvedTopicNoticeAutoReadPolicyEnum.except_followed.value`；默认 `ResolvedTopicNoticeAutoReadPolicyEnum.except_followed.value`（数据库层默认） | — |
| `enable_drafts_synchronization` | `enable_drafts_synchronization` | `models.BooleanField` | 非空；默认 `True` | — |
| `send_stream_typing_notifications` | `send_stream_typing_notifications` | `models.BooleanField` | 非空；默认 `True` | — |
| `send_private_typing_notifications` | `send_private_typing_notifications` | `models.BooleanField` | 非空；默认 `True` | — |
| `send_read_receipts` | `send_read_receipts` | `models.BooleanField` | 非空；默认 `True` | — |
| `allow_private_data_export` | `allow_private_data_export` | `models.BooleanField` | 非空；默认 `False` | — |
| `receives_typing_notifications` | `receives_typing_notifications` | `models.BooleanField` | 非空；默认 `True` | — |
| `web_inbox_show_channel_folders` | `web_inbox_show_channel_folders` | `models.BooleanField` | 非空；默认 `True`；默认 `True`（数据库层默认） | — |
| `email_address_visibility` | `email_address_visibility` | `models.PositiveSmallIntegerField` | 非空；默认 `EMAIL_ADDRESS_VISIBILITY_EVERYONE` | — |
| `hide_ai_features` | `hide_ai_features` | `models.BooleanField` | 非空；默认 `False` | — |
| `is_superuser` | `is_superuser` | `models.BooleanField` | 非空；默认 `False` | — |
| `password` | `password` | `models.CharField(max_length=128)` | 非空 | — |
| `last_login` | `last_login` | `models.DateTimeField` | — | — |
| `id` | `id` | `models.AutoField` | 主键；自增 | — |
| `delivery_email` | `delivery_email` | `models.EmailField` | 非空 | `zerver_userprofile_delivery_email_d4f2145b`（Django 自动建） |
| `email` | `email` | `models.EmailField` | 非空 | `zerver_userprofile_email_d1230b80`（Django 自动建） `upper_userprofile_email_idx`（表达式） |
| `realm_id` | `realm` | `models.ForeignKey` | 非空；外键 → `zerver_realm.id`（CASCADE） | `zerver_userprofile_realm_id_d8908535`（Django 自动建） |
| `full_name` | `full_name` | `models.CharField(max_length=100)` | 非空 | — |
| `date_joined` | `date_joined` | `models.DateTimeField` | 非空；默认 `timezone_now` | — |
| `tos_version` | `tos_version` | `models.CharField(max_length=10)` | — | — |
| `api_key` | `api_key` | `models.CharField(max_length=32)` | 非空；唯一；默认 `generate_api_key` | — |
| `uuid` | `uuid` | `models.UUIDField` | 非空；唯一；默认 `uuid4` | — |
| `is_staff` | `is_staff` | `models.BooleanField` | 非空；默认 `False` | — |
| `is_active` | `is_active` | `models.BooleanField` | 非空；默认 `True` | `zerver_userprofile_is_active_d6236522`（Django 自动建） |
| `is_deleted` | `is_deleted` | `models.BooleanField` | 非空；默认 `False`；默认 `False`（数据库层默认） | — |
| `is_bot` | `is_bot` | `models.BooleanField` | 非空；默认 `False` | `zerver_userprofile_is_bot_a00f598e`（Django 自动建） |
| `bot_type` | `bot_type` | `models.PositiveSmallIntegerField` | — | `zerver_userprofile_bot_type_9ad9b625`（Django 自动建） |
| `bot_owner_id` | `bot_owner` | `models.ForeignKey` | 外键 → `zerver_userprofile.id`（SET_NULL） | `zerver_userprofile_bot_owner_id_01a815f5`（Django 自动建） |
| `role` | `role` | `models.PositiveSmallIntegerField` | 非空；默认 `ROLE_MEMBER` | `zerver_userprofile_role_c0a137e0`（Django 自动建） |
| `long_term_idle` | `long_term_idle` | `models.BooleanField` | 非空；默认 `False` | `zerver_userprofile_long_term_idle_5c9c49af`（Django 自动建） |
| `last_active_message_id` | `last_active_message_id` | `models.IntegerField` | — | — |
| `is_mirror_dummy` | `is_mirror_dummy` | `models.BooleanField` | 非空；默认 `False` | — |
| `is_imported_stub` | `is_imported_stub` | `models.BooleanField` | 非空；默认 `False` | — |
| `can_forge_sender` | `can_forge_sender` | `models.BooleanField` | 非空；默认 `False` | `zerver_userprofile_can_forge_sender_7f82274b`（Django 自动建） |
| `can_create_users` | `can_create_users` | `models.BooleanField` | 非空；默认 `False` | `zerver_userprofile_can_create_users_7a0f136d`（Django 自动建） |
| `can_change_user_emails` | `can_change_user_emails` | `models.BooleanField` | 非空；默认 `False` | `zerver_userprofile_can_change_user_emails_f1463466`（Django 自动建） |
| `last_reminder` | `last_reminder` | `models.DateTimeField` | — | — |
| `rate_limits` | `rate_limits` | `models.CharField(max_length=100)` | 非空；默认 `""` | — |
| `default_sending_stream_id` | `default_sending_stream` | `models.ForeignKey` | 外键 → `zerver_stream.id`（SET_NULL） | `zerver_userprofile_default_sending_stream_id_3ba7368b`（Django 自动建） |
| `default_events_register_stream_id` | `default_events_register_stream` | `models.ForeignKey` | 外键 → `zerver_stream.id`（SET_NULL） | `zerver_userprofile_default_events_register_stream_id_40e28493`（Django 自动建） |
| `default_all_public_streams` | `default_all_public_streams` | `models.BooleanField` | 非空；默认 `False` | — |
| `timezone` | `timezone` | `models.CharField(max_length=40)` | 非空；默认 `""` | — |
| `avatar_source` | `avatar_source` | `models.CharField(max_length=1, choices=AVATAR_SOURCES)` | 非空；默认 `DEFAULT_AVATAR_SOURCE` | — |
| `avatar_version` | `avatar_version` | `models.PositiveSmallIntegerField` | 非空；默认 `1` | — |
| `avatar_hash` | `avatar_hash` | `models.CharField(max_length=64)` | — | — |
| `third_party_api_state` | `third_party_api_state` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | — |

索引明细：

- 唯一约束 `zerver_userprofile_realm_id_email_uniq`：`realm_id`、`email`。
- 唯一约束 `zerver_userprofile_realm_id_delivery_email_uniq`：`realm_id`、`delivery_email`。
- 索引 `upper_userprofile_email_idx`：`email`（Upper）。

关联字段（不建列）：

- `groups` → `auth_group`，自动中间表 `zerver_userprofile_groups`（`userprofile_id`、`group_id`）（来自 django.contrib.auth.models.PermissionsMixin）
- `user_permissions` → `auth_permission`，自动中间表 `zerver_userprofile_user_permissions`（`userprofile_id`、`permission_id`）（来自 django.contrib.auth.models.PermissionsMixin）

## zerver_externalauthid

来源：`zerver/models/users.py:1294-1322`（模型 `ExternalAuthID`），6 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `user_id` | `user` | `models.ForeignKey` | 非空；外键 → `zerver_userprofile.id`（CASCADE） | `zerver_externalauthid_user_id_eac79da4`（Django 自动建） |
| `realm_id` | `realm` | `models.ForeignKey` | 非空；外键 → `zerver_realm.id`（CASCADE） | `zerver_externalauthid_realm_id_ea4a0d13`（Django 自动建） |
| `date_created` | `date_created` | `models.DateTimeField` | 非空；默认 `timezone_now` | — |
| `external_auth_method_name` | `external_auth_method_name` | `models.TextField` | 非空 | — |
| `external_auth_id` | `external_auth_id` | `models.TextField` | 非空 | — |

索引明细：

- 唯一约束 `zerver_externalauthid_uniq`：`realm_id`、`external_auth_method_name`、`external_auth_id`。
- 唯一约束 `zerver_user_externalauth_uniq`：`user_id`、`external_auth_method_name`。

## zerver_preregistrationrealm

来源：`zerver/models/prereg_users.py:14-57`（模型 `PreregistrationRealm`），10 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `name` | `name` | `models.CharField(max_length=Realm.MAX_REALM_NAME_LENGTH)` | 非空 | — |
| `org_type` | `org_type` | `models.PositiveSmallIntegerField(choices=[(t["id"], t["name"]) for t in Realm.ORG_TYPES.values()])` | 非空；默认 `Realm.ORG_TYPES["unspecified"]["id"]` | — |
| `default_language` | `default_language` | `models.CharField(max_length=MAX_LANGUAGE_ID_LENGTH)` | 非空；默认 `"en"` | — |
| `string_id` | `string_id` | `models.CharField(max_length=Realm.MAX_REALM_SUBDOMAIN_LENGTH)` | 非空 | — |
| `email` | `email` | `models.EmailField` | 非空 | — |
| `status` | `status` | `models.IntegerField` | 非空；默认 `0` | — |
| `created_realm_id` | `created_realm` | `models.ForeignKey` | 外键 → `zerver_realm.id`（SET_NULL） | `zerver_preregistrationrealm_created_realm_id_0c7c7c75`（Django 自动建） |
| `created_user_id` | `created_user` | `models.ForeignKey` | 外键 → `zerver_userprofile.id`（SET_NULL） | `zerver_preregistrationrealm_created_user_id_6d6d4d55`（Django 自动建） |
| `data_import_metadata` | `data_import_metadata` | `models.JSONField` | 非空；默认 `dict` | — |

## zerver_preregistrationuser

来源：`zerver/models/prereg_users.py:60-136`（模型 `PreregistrationUser`），19 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `email` | `email` | `models.EmailField` | 非空 | `upper_preregistration_email_idx`（表达式） |
| `full_name` | `full_name` | `models.CharField(max_length=UserProfile.MAX_NAME_LENGTH)` | — | — |
| `full_name_validated` | `full_name_validated` | `models.BooleanField` | 非空；默认 `False` | — |
| `referred_by_id` | `referred_by` | `models.ForeignKey` | 外键 → `zerver_userprofile.id`（CASCADE） | `zerver_preregistrationuser_referred_by_id_51f0a793`（Django 自动建） |
| `notify_referrer_on_join` | `notify_referrer_on_join` | `models.BooleanField` | 非空；默认 `True` | — |
| `invited_at` | `invited_at` | `models.DateTimeField` | 非空；自动更新时间（auto_now） | — |
| `realm_creation` | `realm_creation` | `models.BooleanField` | 非空；默认 `False` | — |
| `welcome_message_custom_text` | `welcome_message_custom_text` | `models.TextField` | — | — |
| `password_required` | `password_required` | `models.BooleanField` | 非空；默认 `True` | — |
| `status` | `status` | `models.IntegerField` | 非空；默认 `0` | — |
| `realm_id` | `realm` | `models.ForeignKey` | 外键 → `zerver_realm.id`（CASCADE） | `zerver_preregistrationuser_realm_id_fd5aff83`（Django 自动建） |
| `invited_as` | `invited_as` | `models.PositiveSmallIntegerField` | 非空；默认 `INVITE_AS["MEMBER"]` | — |
| `multiuse_invite_id` | `multiuse_invite` | `models.ForeignKey` | 外键 → `zerver_multiuseinvite.id`（SET_NULL） | `zerver_preregistrationuser_multiuse_invite_id_7747603e`（Django 自动建） |
| `created_user_id` | `created_user` | `models.ForeignKey` | 外键 → `zerver_userprofile.id`（SET_NULL） | `zerver_preregistrationuser_created_user_id_2c23181e`（Django 自动建） |
| `include_realm_default_subscriptions` | `include_realm_default_subscriptions` | `models.BooleanField` | 非空；默认 `True` | — |
| `is_realm_importer` | `is_realm_importer` | `models.BooleanField` | 非空；默认 `False` | — |
| `external_auth_method_name` | `external_auth_method_name` | `models.TextField` | — | — |
| `external_auth_id` | `external_auth_id` | `models.TextField` | — | — |

索引明细：

- 索引 `upper_preregistration_email_idx`：`email`（Upper）。

关联字段（不建列）：

- `streams` → `zerver_stream`，自动中间表 `zerver_preregistrationuser_streams`（`preregistrationuser_id`、`stream_id`）
- `groups` → `zerver_namedusergroup`，自动中间表 `zerver_preregistrationuser_groups`（`preregistrationuser_id`、`namedusergroup_id`）

## zerver_multiuseinvite

来源：`zerver/models/prereg_users.py:164-179`（模型 `MultiuseInvite`），7 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `referred_by_id` | `referred_by` | `models.ForeignKey` | 非空；外键 → `zerver_userprofile.id`（CASCADE） | `zerver_multiuseinvite_referred_by_id_8970bd5c`（Django 自动建） |
| `realm_id` | `realm` | `models.ForeignKey` | 非空；外键 → `zerver_realm.id`（CASCADE） | `zerver_multiuseinvite_realm_id_8eb19d52`（Django 自动建） |
| `invited_as` | `invited_as` | `models.PositiveSmallIntegerField` | 非空；默认 `PreregistrationUser.INVITE_AS["MEMBER"]` | — |
| `include_realm_default_subscriptions` | `include_realm_default_subscriptions` | `models.BooleanField` | 非空；默认 `True` | — |
| `welcome_message_custom_text` | `welcome_message_custom_text` | `models.TextField` | — | — |
| `status` | `status` | `models.IntegerField` | 非空；默认 `0` | — |

关联字段（不建列）：

- `streams` → `zerver_stream`，自动中间表 `zerver_multiuseinvite_streams`（`multiuseinvite_id`、`stream_id`）
- `groups` → `zerver_namedusergroup`，自动中间表 `zerver_multiuseinvite_groups`（`multiuseinvite_id`、`namedusergroup_id`）

## zerver_emailchangestatus

来源：`zerver/models/prereg_users.py:182-192`（模型 `EmailChangeStatus`），7 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `new_email` | `new_email` | `models.EmailField` | 非空 | — |
| `old_email` | `old_email` | `models.EmailField` | 非空 | — |
| `updated_at` | `updated_at` | `models.DateTimeField` | 非空；自动更新时间（auto_now） | — |
| `user_profile_id` | `user_profile` | `models.ForeignKey` | 非空；外键 → `zerver_userprofile.id`（CASCADE） | `zerver_emailchangestatus_user_profile_id_908b1af2`（Django 自动建） |
| `status` | `status` | `models.IntegerField` | 非空；默认 `0` | — |
| `realm_id` | `realm` | `models.ForeignKey` | 非空；外键 → `zerver_realm.id`（CASCADE） | `zerver_emailchangestatus_realm_id_a68b9be8`（Django 自动建） |

## zerver_realmreactivationstatus

来源：`zerver/models/prereg_users.py:195-200`（模型 `RealmReactivationStatus`），3 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `status` | `status` | `models.IntegerField` | 非空；默认 `0` | — |
| `realm_id` | `realm` | `models.ForeignKey` | 非空；外键 → `zerver_realm.id`（CASCADE） | `zerver_realmreactivationstatus_realm_id_05a03673`（Django 自动建） |

## zerver_realmcreationstatus

来源：`zerver/models/prereg_users.py:203-211`（模型 `RealmCreationStatus`），4 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `status` | `status` | `models.IntegerField` | 非空；默认 `0` | — |
| `date_created` | `date_created` | `models.DateTimeField` | 非空；默认 `timezone_now` | — |
| `presume_email_valid` | `presume_email_valid` | `models.BooleanField` | 非空；默认 `False` | — |

## zerver_userstatus

来源：`zerver/models/presence.py:103-114`（模型 `UserStatus`），8 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `user_profile_id` | `user_profile` | `models.OneToOneField` | 非空；唯一；外键 → `zerver_userprofile.id`（CASCADE） | — |
| `emoji_name` | `emoji_name` | `models.TextField` | 非空；默认 `""` | — |
| `reaction_type` | `reaction_type` | `models.CharField(max_length=30, choices=REACTION_TYPES)` | 非空；默认 `UNICODE_EMOJI` | — |
| `emoji_code` | `emoji_code` | `models.TextField` | 非空；默认 `""` | — |
| `timestamp` | `timestamp` | `models.DateTimeField` | 非空 | — |
| `client_id` | `client` | `models.ForeignKey` | 非空；外键 → `zerver_client.id`（CASCADE） | `zerver_userstatus_client_id_9010b464`（Django 自动建） |
| `status_text` | `status_text` | `models.CharField(max_length=255)` | 非空；默认 `""` | — |

## zerver_muteduser

来源：`zerver/models/muted_users.py:11-21`（模型 `MutedUser`），4 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `user_profile_id` | `user_profile` | `models.ForeignKey` | 非空；外键 → `zerver_userprofile.id`（CASCADE） | `zerver_muteduser_user_profile_id_aeb57a40`（Django 自动建） |
| `muted_user_id` | `muted_user` | `models.ForeignKey` | 非空；外键 → `zerver_userprofile.id`（CASCADE） | `zerver_muteduser_muted_user_id_d4b66dff`（Django 自动建） |
| `date_muted` | `date_muted` | `models.DateTimeField` | 非空；默认 `timezone_now` | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`user_profile_id`、`muted_user_id`。

## zerver_client

来源：`zerver/models/clients.py:11-53`（模型 `Client`），2 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField` | 主键；自增 | — |
| `name` | `name` | `models.CharField(max_length=30)` | 非空；唯一 | — |

## zerver_device

来源：`zerver/models/devices.py:12-70`（模型 `Device`），9 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `user_id` | `user` | `models.ForeignKey` | 非空；外键 → `zerver_userprofile.id`（CASCADE） | `zerver_device_user_id_0420cd51`（Django 自动建） `zerver_device_user_push_token_id_idx`（复合，带条件） |
| `push_key` | `push_key` | `models.BinaryField` | — | — |
| `push_key_id` | `push_key_id` | `models.PositiveBigIntegerField` | — | — |
| `push_token_id` | `push_token_id` | `models.BigIntegerField` | — | `zerver_device_user_push_token_id_idx`（复合，带条件） |
| `pending_push_token_id` | `pending_push_token_id` | `models.BigIntegerField` | — | — |
| `push_token_last_updated_timestamp` | `push_token_last_updated_timestamp` | `models.DateTimeField` | — | — |
| `push_token_kind` | `push_token_kind` | `models.CharField(max_length=4, choices=PushTokenKind.choices)` | — | — |
| `push_registration_error_code` | `push_registration_error_code` | `models.CharField(max_length=100, choices=PushRegistrationErrorCode.choices)` | — | — |

索引明细：

- 检查约束 `push_key_id_lte_max_push_key_id`：`Q(push_key_id__lte=2**32 - 1)`。
- 索引 `zerver_device_user_push_token_id_idx`：`user_id`、`push_token_id`；条件 `Q(push_token_id__isnull=False)`。

## zerver_pushdevicetoken

来源：`zerver/models/push_notifications.py:38-58`（模型 `PushDeviceToken`），6 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `kind` | `kind` | `models.PositiveSmallIntegerField(choices=KINDS)` | 非空 | — |
| `token` | `token` | `models.CharField(max_length=4096)` | 非空 | `zerver_pushdevicetoken_token_24d13308`（Django 自动建） |
| `last_updated` | `last_updated` | `models.DateTimeField` | 非空；自动更新时间（auto_now） | — |
| `ios_app_id` | `ios_app_id` | `models.TextField` | — | — |
| `user_id` | `user` | `models.ForeignKey` | 非空；外键 → `zerver_userprofile.id`（CASCADE） | `zerver_pushdevicetoken_user_id_015e5dc1`（Django 自动建） |

索引明细：

- 唯一约束 `zerver_pushdevicetoken_apns_user_kind_token`：`user_id`、`kind`、`token`；条件 `Q(kind=AbstractPushDeviceToken.APNS)`。
- 唯一约束 `zerver_pushdevicetoken_fcm_user_kind_token`：`user_id`、`kind`、`token`；条件 `Q(kind=AbstractPushDeviceToken.FCM)`。

## 来源

- [1] [oss] zulip/zulip（Apache-2.0）commit `a33a3a5` 的 `zerver/models/`、`analytics/models.py`、`confirmation/models.py`：各表的「来源」行给出模型类所在的文件与行号。表名、列名、索引与约束名的派生规则移植自 zulip 固定的 Django 5.2（`django/db/models/options.py`、`django/db/models/fields/related.py`、`django/db/models/indexes.py`、`django/db/backends/base/schema.py`、`django/db/backends/utils.py`）。
