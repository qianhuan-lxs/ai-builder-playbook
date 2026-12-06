# Zulip 表结构：租户与组织

> 表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/im-zulip.mjs` 从源码提取，不做概括。 [1]

> 基线：zulip/zulip @ a33a3a5（快照经 GitHub tarball 获取，Apache-2.0）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 5 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`，其余列与字段同名；写 `db_column=` 或 `Meta.db_table` 时以声明为准。
- **Django 字段**：模型类里的字段名。继承自 abstract 基类（含 Django 自带的 `AbstractBaseUser` / `PermissionsMixin`）的字段按继承顺序排在最前面。
- **字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、choices 等，类内常量已展开成数值）。主数据库 PostgreSQL 下列类型的映射（Django 5.2，`django/db/backends/postgresql/base.py`）：AutoField→serial、BigAutoField→bigserial、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、PositiveBigIntegerField→bigint、BigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、EmailField→varchar(254)、URLField→varchar(max_length)、TextField→text、UUIDField→uuid、JSONField→jsonb、DateTimeField→timestamp with time zone、BinaryField→bytea、SearchVectorField→tsvector、BitField（django-bitfield）→bigint；外键列的类型随目标表的主键。
- **约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now=True` 的列在每次保存时由 Django 写入。`blank`、`validators`、`related_name` 只影响校验与查询，不进列清单。
- **索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`；ForeignKey 默认带单列索引，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`；没有写 name 的 Meta.index 的名字在 makemigrations 时生成并冻结进迁移文件，本清单以迁移记录为准；两种摘要都是 names_digest（对表名、列名、后缀依次做 MD5 取前缀）；`unique_together` 生成无名的唯一约束。复合、带条件、表达式索引在「索引明细」里展开列顺序与条件。

## zerver_realm

来源：`zerver/models/realms.py:171-1315`（模型 `Realm`），95 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField` | 主键；自增 | — |
| `name` | `name` | `models.CharField(max_length=40)` | 非空 | — |
| `description` | `description` | `models.TextField` | 非空；默认 `""` | — |
| `rendered_description` | `rendered_description` | `models.TextField` | — | — |
| `rendered_description_version` | `rendered_description_version` | `models.IntegerField` | — | — |
| `string_id` | `string_id` | `models.CharField(max_length=40)` | 非空；唯一 | — |
| `uuid` | `uuid` | `models.UUIDField` | 非空；唯一；默认 `uuid4` | — |
| `uuid_owner_secret` | `uuid_owner_secret` | `models.TextField` | 非空；默认 `generate_realm_uuid_owner_secret` | — |
| `push_notifications_enabled` | `push_notifications_enabled` | `models.BooleanField` | 非空；默认 `False` | `zerver_realm_push_notifications_enabled_f806b849`（Django 自动建） |
| `push_notifications_enabled_end_timestamp` | `push_notifications_enabled_end_timestamp` | `models.DateTimeField` | — | — |
| `require_e2ee_push_notifications` | `require_e2ee_push_notifications` | `models.BooleanField` | 非空；默认 `False`；默认 `False`（数据库层默认） | — |
| `date_created` | `date_created` | `models.DateTimeField` | 非空；默认 `timezone_now` | — |
| `scheduled_deletion_date` | `scheduled_deletion_date` | `models.DateTimeField` | — | `zerver_realm_scheduled_deletion_date_5a66dac5`（Django 自动建） |
| `demo_organization_scheduled_deletion_date` | `demo_organization_scheduled_deletion_date` | `models.DateTimeField` | — | — |
| `deactivated` | `deactivated` | `models.BooleanField` | 非空；默认 `False` | — |
| `deactivated_redirect` | `deactivated_redirect` | `models.URLField(max_length=128)` | — | — |
| `emails_restricted_to_domains` | `emails_restricted_to_domains` | `models.BooleanField` | 非空；默认 `False` | — |
| `invite_required` | `invite_required` | `models.BooleanField` | 非空；默认 `True` | — |
| `max_invites` | `_max_invites` | `models.IntegerField` | — | — |
| `disallow_disposable_email_addresses` | `disallow_disposable_email_addresses` | `models.BooleanField` | 非空；默认 `True` | — |
| `enable_spectator_access` | `enable_spectator_access` | `models.BooleanField` | 非空；默认 `False` | — |
| `want_advertise_in_communities_directory` | `want_advertise_in_communities_directory` | `models.BooleanField` | 非空；默认 `False` | `zerver_realm_want_advertise_in_communities_directory_0776d2a9`（Django 自动建） |
| `inline_image_preview` | `inline_image_preview` | `models.BooleanField` | 非空；默认 `True` | — |
| `inline_url_embed_preview` | `inline_url_embed_preview` | `models.BooleanField` | 非空；默认 `False` | — |
| `media_preview_size` | `media_preview_size` | `models.PositiveSmallIntegerField` | 非空；默认 `RealmMediaPreviewSizeEnum.SMALL.value` | — |
| `digest_emails_enabled` | `digest_emails_enabled` | `models.BooleanField` | 非空；默认 `False` | — |
| `digest_weekday` | `digest_weekday` | `models.SmallIntegerField` | 非空；默认 `1` | — |
| `send_channel_events_messages` | `send_channel_events_messages` | `models.BooleanField` | 非空；默认 `False` | — |
| `send_welcome_emails` | `send_welcome_emails` | `models.BooleanField` | 非空；默认 `True` | — |
| `message_content_allowed_in_email_notifications` | `message_content_allowed_in_email_notifications` | `models.BooleanField` | 非空；默认 `True` | — |
| `owner_full_content_access` | `owner_full_content_access` | `models.BooleanField` | 非空；默认 `False`；默认 `False`（数据库层默认） | — |
| `topics_policy` | `topics_policy` | `models.PositiveSmallIntegerField` | 非空；默认 `RealmTopicsPolicyEnum.allow_empty_topic.value` | — |
| `require_unique_names` | `require_unique_names` | `models.BooleanField` | 非空；默认 `False` | — |
| `name_changes_disabled` | `name_changes_disabled` | `models.BooleanField` | 非空；默认 `False` | — |
| `email_changes_disabled` | `email_changes_disabled` | `models.BooleanField` | 非空；默认 `False` | — |
| `avatar_changes_disabled` | `avatar_changes_disabled` | `models.BooleanField` | 非空；默认 `False` | — |
| `welcome_message_custom_text` | `welcome_message_custom_text` | `models.TextField` | 非空；默认 `""` | — |
| `move_messages_within_stream_limit_seconds` | `move_messages_within_stream_limit_seconds` | `models.PositiveIntegerField` | 默认 `DEFAULT_MOVE_MESSAGE_LIMIT_SECONDS` | — |
| `move_messages_between_streams_limit_seconds` | `move_messages_between_streams_limit_seconds` | `models.PositiveIntegerField` | 默认 `DEFAULT_MOVE_MESSAGE_LIMIT_SECONDS` | — |
| `can_add_custom_emoji_group_id` | `can_add_custom_emoji_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_realm_can_add_custom_emoji_group_id_b6f75c21`（Django 自动建） |
| `can_create_public_channel_group_id` | `can_create_public_channel_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_realm_can_create_public_channel_group_id_6eb35b68`（Django 自动建） |
| `can_create_private_channel_group_id` | `can_create_private_channel_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_realm_can_create_private_channel_group_id_ba294d86`（Django 自动建） |
| `can_create_web_public_channel_group_id` | `can_create_web_public_channel_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_realm_can_create_web_public_channel_group_id_725f9aa6`（Django 自动建） |
| `can_delete_any_message_group_id` | `can_delete_any_message_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_realm_can_delete_any_message_group_id_3a19fdec`（Django 自动建） |
| `can_delete_own_message_group_id` | `can_delete_own_message_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_realm_can_delete_own_message_group_id_f5a22b08`（Django 自动建） |
| `can_move_messages_between_topics_group_id` | `can_move_messages_between_topics_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_realm_can_move_messages_between_topics_group_id_894ec9a1`（Django 自动建） |
| `can_invite_users_group_id` | `can_invite_users_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_realm_can_invite_users_group_id_79a5cd08`（Django 自动建） |
| `can_summarize_topics_group_id` | `can_summarize_topics_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_realm_can_summarize_topics_group_id_0c954718`（Django 自动建） |
| `create_multiuse_invite_group_id` | `create_multiuse_invite_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_realm_create_multiuse_invite_group_id_28a8b9cb`（Django 自动建） |
| `direct_message_initiator_group_id` | `direct_message_initiator_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_realm_direct_message_initiator_group_id_e7f0ea74`（Django 自动建） |
| `direct_message_permission_group_id` | `direct_message_permission_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_realm_direct_message_permission_group_id_df6cc218`（Django 自动建） |
| `can_access_all_users_group_id` | `can_access_all_users_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_realm_can_access_all_users_group_id_692c7cc6`（Django 自动建） |
| `can_create_groups_id` | `can_create_groups` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_realm_can_create_groups_id_03f8febb`（Django 自动建） |
| `can_manage_all_groups_id` | `can_manage_all_groups` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_realm_can_manage_all_groups_id_76b03cf7`（Django 自动建） |
| `can_add_subscribers_group_id` | `can_add_subscribers_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_realm_can_add_subscribers_group_id_a48fb661`（Django 自动建） |
| `can_move_messages_between_channels_group_id` | `can_move_messages_between_channels_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_realm_can_move_messages_between__35537010`（Django 自动建） |
| `can_resolve_topics_group_id` | `can_resolve_topics_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_realm_can_resolve_topics_group_id_24551ba1`（Django 自动建） |
| `can_create_bots_group_id` | `can_create_bots_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_realm_can_create_bots_group_id_f031e505`（Django 自动建） |
| `can_create_write_only_bots_group_id` | `can_create_write_only_bots_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_realm_can_create_write_only_bots_group_id_db352a71`（Django 自动建） |
| `can_manage_billing_group_id` | `can_manage_billing_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_realm_can_manage_billing_group_id_5d2b10c3`（Django 自动建） |
| `can_mention_many_users_group_id` | `can_mention_many_users_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_realm_can_mention_many_users_group_id_f23d5db8`（Django 自动建） |
| `can_set_delete_message_policy_group_id` | `can_set_delete_message_policy_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_realm_can_set_delete_message_policy_group_id_a47ab1f1`（Django 自动建） |
| `can_set_topics_policy_group_id` | `can_set_topics_policy_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_realm_can_set_topics_policy_group_id_f58aee2d`（Django 自动建） |
| `waiting_period_threshold` | `waiting_period_threshold` | `models.PositiveIntegerField` | 非空；默认 `0` | — |
| `message_content_delete_limit_seconds` | `message_content_delete_limit_seconds` | `models.PositiveIntegerField` | 默认 `DEFAULT_MESSAGE_CONTENT_DELETE_LIMIT_SECONDS` | — |
| `allow_message_editing` | `allow_message_editing` | `models.BooleanField` | 非空；默认 `True` | — |
| `message_content_edit_limit_seconds` | `message_content_edit_limit_seconds` | `models.PositiveIntegerField` | 默认 `DEFAULT_MESSAGE_CONTENT_EDIT_LIMIT_SECONDS` | — |
| `message_edit_history_visibility_policy` | `message_edit_history_visibility_policy` | `models.PositiveSmallIntegerField` | 非空；默认 `MessageEditHistoryVisibilityPolicyEnum.all.value` | — |
| `default_language` | `default_language` | `models.CharField(max_length=MAX_LANGUAGE_ID_LENGTH)` | 非空；默认 `"en"` | — |
| `moderation_request_channel_id` | `moderation_request_channel` | `models.ForeignKey` | 外键 → `zerver_stream.id`（SET_NULL） | `zerver_realm_moderation_request_channel_id_1fd26794`（Django 自动建） |
| `new_stream_announcements_stream_id` | `new_stream_announcements_stream` | `models.ForeignKey` | 外键 → `zerver_stream.id`（SET_NULL） | `zerver_realm_new_stream_announcements_stream_id_dc0a0303`（Django 自动建） |
| `signup_announcements_stream_id` | `signup_announcements_stream` | `models.ForeignKey` | 外键 → `zerver_stream.id`（SET_NULL） | `zerver_realm_signup_announcements_stream_id_9bdc4b8b`（Django 自动建） |
| `zulip_update_announcements_stream_id` | `zulip_update_announcements_stream` | `models.ForeignKey` | 外键 → `zerver_stream.id`（SET_NULL） | `zerver_realm_zulip_update_announcements_stream_id_b7809c68`（Django 自动建） |
| `zulip_update_announcements_level` | `zulip_update_announcements_level` | `models.PositiveIntegerField` | — | — |
| `message_retention_days` | `message_retention_days` | `models.IntegerField` | 非空；默认 `-1` | — |
| `message_visibility_limit` | `message_visibility_limit` | `models.IntegerField` | — | — |
| `first_visible_message_id` | `first_visible_message_id` | `models.IntegerField` | 非空；默认 `0` | — |
| `org_type` | `org_type` | `models.PositiveSmallIntegerField(choices=[(t["id"], t["name"]) for t in ORG_TYPES.values()])` | 非空；默认 `ORG_TYPES["unspecified"]["id"]` | — |
| `plan_type` | `plan_type` | `models.PositiveSmallIntegerField` | 非空；默认 `PLAN_TYPE_SELF_HOSTED` | — |
| `custom_upload_quota_gb` | `custom_upload_quota_gb` | `models.IntegerField` | — | — |
| `video_chat_provider` | `video_chat_provider` | `models.PositiveSmallIntegerField` | 非空；默认 `VIDEO_CHAT_PROVIDERS["jitsi_meet"]["id"]` | — |
| `jitsi_server_url` | `jitsi_server_url` | `models.URLField` | — | — |
| `gif_rating_policy` | `gif_rating_policy` | `models.PositiveSmallIntegerField` | 非空；默认 `GIF_RATING_POLICY_OPTIONS["g"]["id"]` | — |
| `default_code_block_language` | `default_code_block_language` | `models.TextField` | 非空；默认 `""` | — |
| `enable_read_receipts` | `enable_read_receipts` | `models.BooleanField` | 非空；默认 `False` | — |
| `enable_guest_user_indicator` | `enable_guest_user_indicator` | `models.BooleanField` | 非空；默认 `True` | — |
| `enable_guest_user_dm_warning` | `enable_guest_user_dm_warning` | `models.BooleanField` | 非空；默认 `True` | — |
| `workplace_users_group_id` | `workplace_users_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_realm_workplace_users_group_id_83201916`（Django 自动建） |
| `default_avatar_source` | `default_avatar_source` | `models.CharField(max_length=1, choices=AVATAR_SOURCES)` | 非空；默认 `AVATAR_FROM_JDENTICON` | — |
| `icon_source` | `icon_source` | `models.CharField(max_length=1, choices=ICON_SOURCES)` | 非空；默认 `ICON_FROM_GRAVATAR` | — |
| `icon_version` | `icon_version` | `models.PositiveSmallIntegerField` | 非空；默认 `1` | — |
| `logo_source` | `logo_source` | `models.CharField(max_length=1, choices=LOGO_SOURCES)` | 非空；默认 `LOGO_DEFAULT` | — |
| `logo_version` | `logo_version` | `models.PositiveSmallIntegerField` | 非空；默认 `1` | — |
| `night_logo_source` | `night_logo_source` | `models.CharField(max_length=1, choices=LOGO_SOURCES)` | 非空；默认 `LOGO_DEFAULT` | — |
| `night_logo_version` | `night_logo_version` | `models.PositiveSmallIntegerField` | 非空；默认 `1` | — |

## zerver_realmdomain

来源：`zerver/models/realms.py:1422-1432`（模型 `RealmDomain`），4 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `realm_id` | `realm` | `models.ForeignKey` | 非空；外键 → `zerver_realm.id`（CASCADE） | `zerver_realmdomain_realm_id_06e7fec3`（Django 自动建） |
| `domain` | `domain` | `models.CharField(max_length=80)` | 非空 | `zerver_realmdomain_domain_cbae9d44`（Django 自动建） |
| `allow_subdomains` | `allow_subdomains` | `models.BooleanField` | 非空；默认 `False` | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`realm_id`、`domain`。

## zerver_realmauthenticationmethod

来源：`zerver/models/realms.py:57-69`（模型 `RealmAuthenticationMethod`），3 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `realm_id` | `realm` | `models.ForeignKey` | 非空；外键 → `zerver_realm.id`（CASCADE） | `zerver_realmauthenticationmethod_realm_id_0ca07cff`（Django 自动建） |
| `name` | `name` | `models.CharField(max_length=80)` | 非空 | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`realm_id`、`name`。

## zerver_realmexport

来源：`zerver/models/realms.py:1480-1513`（模型 `RealmExport`），14 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `realm_id` | `realm` | `models.ForeignKey` | 非空；外键 → `zerver_realm.id`（CASCADE） | `zerver_realmexport_realm_id_3f314ca8`（Django 自动建） |
| `type` | `type` | `models.PositiveSmallIntegerField` | 非空；默认 `EXPORT_PUBLIC` | — |
| `status` | `status` | `models.PositiveSmallIntegerField` | 非空；默认 `REQUESTED` | — |
| `date_requested` | `date_requested` | `models.DateTimeField` | 非空 | — |
| `date_started` | `date_started` | `models.DateTimeField` | — | — |
| `date_succeeded` | `date_succeeded` | `models.DateTimeField` | — | — |
| `date_failed` | `date_failed` | `models.DateTimeField` | — | — |
| `date_deleted` | `date_deleted` | `models.DateTimeField` | — | — |
| `acting_user_id` | `acting_user` | `models.ForeignKey` | 外键 → `zerver_userprofile.id`（SET_NULL） | `zerver_realmexport_acting_user_id_5d48fd1c`（Django 自动建） |
| `export_path` | `export_path` | `models.TextField` | — | — |
| `sha256sum_hex` | `sha256sum_hex` | `models.CharField(max_length=64)` | — | — |
| `tarball_size_bytes` | `tarball_size_bytes` | `models.PositiveBigIntegerField` | — | — |
| `stats` | `stats` | `models.JSONField` | — | — |

## zerver_realmuserdefault

来源：`zerver/models/users.py:463-468`（模型 `RealmUserDefault`），67 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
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
| `realm_id` | `realm` | `models.OneToOneField` | 非空；唯一；外键 → `zerver_realm.id`（CASCADE） | — |

## 来源

- [1] [oss] zulip/zulip（Apache-2.0）commit `a33a3a5` 的 `zerver/models/`、`analytics/models.py`、`confirmation/models.py`：各表的「来源」行给出模型类所在的文件与行号。表名、列名、索引与约束名的派生规则移植自 zulip 固定的 Django 5.2（`django/db/models/options.py`、`django/db/models/fields/related.py`、`django/db/models/indexes.py`、`django/db/backends/base/schema.py`、`django/db/backends/utils.py`）。
