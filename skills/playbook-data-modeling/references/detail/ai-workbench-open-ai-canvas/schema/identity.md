# open-ai-canvas 表结构：账号与身份

> 表由 GORM AutoMigrate 按结构体创建，本文件逐列照录结构体定义，由 `scripts/extract/open-ai-canvas.mjs` 从源码提取，不做概括。 [1]

> 基线：ddcat-ai/open-ai-canvas @ 037b5833（MIT；本地完整克隆）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

本子域 12 张表。读法与取舍见 [identity-team-plugin](../identity-team-plugin.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：GORM 的列名。没有 `column:` 标签时，由字段名按蛇形规则派生。
- **类型标签**：照录 `gorm` 标签里的 `type`、`size`、`precision`、`scale`；写「—」表示没有标签，数据库里的列类型由 GORM 按 Go 类型决定。
- **约束与默认值**：来自标签，以及 GORM 的两个隐含规则——名为 `ID` 的整数主键默认自增，名为 `CreatedAt` / `UpdatedAt` 的时间列由 GORM 自动写入。
- **索引**：名字来自 `index` / `uniqueIndex` 标签；没起名时 GORM 生成 `idx_<表名>_<列名>`。

## users

来源：`backend/internal/model/models_identity.go:5-25`（结构体 `User`），18 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `username` | `Username` | `string` | `size:80` | 唯一 | `idx_users_username`（唯一） |
| `email` | `Email` | `string` | `size:160` | — | — |
| `phone` | `Phone` | `string` | `size:24` | — | — |
| `email_verified_at` | `EmailVerifiedAt` | `*time.Time` | — | — | — |
| `phone_verified_at` | `PhoneVerifiedAt` | `*time.Time` | — | — | — |
| `display_name` | `DisplayName` | `string` | `size:80` | — | — |
| `avatar_mode` | `AvatarMode` | `string` | `size:16` | — | — |
| `avatar_preset` | `AvatarPreset` | `string` | `size:16` | — | — |
| `avatar_version` | `AvatarVersion` | `string` | `size:36` | — | — |
| `role` | `Role` | `UserRole` | `size:24` | — | `idx_users_role` |
| `status` | `Status` | `UserStatus` | `size:24` | — | `idx_users_status` |
| `is_promoter` | `IsPromoter` | `bool` | — | 非空；默认 `false` | `idx_users_is_promoter` |
| `user_group` | `UserGroup` | `string` | `size:40` | 非空；默认 `''` | `idx_users_user_group` |
| `password_hash` | `PasswordHash` | `string` | — | — | — |
| `last_login_at` | `LastLoginAt` | `*time.Time` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

## user_identities

来源：`backend/internal/model/models_identity.go:37-46`（结构体 `UserIdentity`），8 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_user_identities_user_id` |
| `provider` | `Provider` | `string` | `size:32` | — | `idx_user_identity_provider_subject`（唯一，复合） |
| `subject` | `Subject` | `string` | `size:160` | — | `idx_user_identity_provider_subject`（唯一，复合） |
| `provider_username` | `ProviderUsername` | `string` | `size:160` | — | — |
| `avatar_url` | `AvatarURL` | `string` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_user_identity_provider_subject`：唯一；列：`provider`、`subject`。

## auth_sessions

来源：`backend/internal/model/models_identity.go:27-35`（结构体 `AuthSession`），7 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `reauthenticated_at` | `ReauthenticatedAt` | `*time.Time` | — | — | — |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_auth_sessions_user_id` |
| `token_hash` | `TokenHash` | `string` | — | — | — |
| `expires_at` | `ExpiresAt` | `time.Time` | — | — | `idx_auth_sessions_expires_at` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

## o_auth_states

来源：`backend/internal/model/models_identity.go:48-63`（结构体 `OAuthState`），14 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `purpose` | `Purpose` | `string` | `size:16` | — | — |
| `client_id` | `ClientID` | `string` | `size:80` | — | — |
| `profile_json` | `ProfileJSON` | `string` | — | — | — |
| `reauth_user_id` | `ReauthUserID` | `string` | `size:36` | — | — |
| `reauth_session_id` | `ReauthSessionID` | `string` | `size:36` | — | — |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `provider` | `Provider` | `string` | `size:32` | — | `idx_o_auth_states_provider` |
| `state_hash` | `StateHash` | `string` | `size:64` | 唯一 | `idx_o_auth_states_state_hash`（唯一） |
| `code_verifier` | `CodeVerifier` | `string` | `size:160` | — | — |
| `next_path` | `NextPath` | `string` | — | — | — |
| `accepted_terms` | `AcceptedTerms` | `bool` | — | 非空；默认 `false` | — |
| `expires_at` | `ExpiresAt` | `time.Time` | — | — | `idx_o_auth_states_expires_at` |
| `used_at` | `UsedAt` | `*time.Time` | — | — | `idx_o_auth_states_used_at` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |

## email_verification_codes

来源：`backend/internal/model/models_identity.go:65-74`（结构体 `EmailVerificationCode`），8 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `attempts` | `Attempts` | `int` | — | — | — |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `email` | `Email` | `string` | `size:160` | — | `idx_email_verification_codes_email` |
| `code_hash` | `CodeHash` | `string` | `size:64` | — | — |
| `purpose` | `Purpose` | `string` | `size:32` | — | `idx_email_verification_codes_purpose` |
| `expires_at` | `ExpiresAt` | `time.Time` | — | — | `idx_email_verification_codes_expires_at` |
| `used_at` | `UsedAt` | `*time.Time` | — | — | `idx_email_verification_codes_used_at` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | `idx_email_verification_codes_created_at` |

## auth_verifications

来源：`backend/internal/model/models_notifications.go:45-63`（结构体 `AuthVerification`），17 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `session_id` | `SessionID` | `string` | `size:36` | — | — |
| `credential_hash` | `CredentialHash` | `string` | `size:64` | — | — |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `token_hash` | `TokenHash` | `string` | `size:64` | — | — |
| `purpose` | `Purpose` | `string` | `size:24` | — | — |
| `method` | `Method` | `string` | `size:24` | — | — |
| `user_id` | `UserID` | `string` | `size:36` | — | — |
| `email` | `Email` | `string` | `size:160` | — | — |
| `phone` | `Phone` | `string` | `size:24` | — | — |
| `email_hash` | `EmailHash` | `string` | `size:64` | — | — |
| `phone_hash` | `PhoneHash` | `string` | `size:64` | — | — |
| `policy_hash` | `PolicyHash` | `string` | `size:64` | — | — |
| `ready` | `Ready` | `bool` | — | — | — |
| `attempts` | `Attempts` | `int` | — | — | — |
| `expires_at` | `ExpiresAt` | `time.Time` | — | — | `idx_auth_verifications_expires_at` |
| `used_at` | `UsedAt` | `*time.Time` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |

## notification_quota

来源：`backend/internal/model/models_notifications.go:66-71`（结构体 `NotificationQuota`），4 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `key` | `Key` | `string` | `size:180` | 主键 | — |
| `count` | `Count` | `int` | — | — | — |
| `next_at` | `NextAt` | `time.Time` | — | — | — |
| `expires_at` | `ExpiresAt` | `time.Time` | — | — | `idx_notification_quota_expires_at` |

## sms_channels

来源：`backend/internal/model/models_notifications.go:8-23`（结构体 `SMSChannel`），14 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `name` | `Name` | `string` | `size:80` | — | — |
| `provider` | `Provider` | `string` | `size:32` | — | `idx_sms_channels_provider` |
| `enabled` | `Enabled` | `bool` | — | — | — |
| `priority` | `Priority` | `int` | — | — | — |
| `daily_limit` | `DailyLimit` | `int` | — | — | — |
| `sign_name` | `SignName` | `string` | `size:80` | — | — |
| `app_id` | `AppID` | `string` | `size:80` | — | — |
| `credentials` | `Credentials` | `string` | — | — | — |
| `templates_json` | `TemplatesJSON` | `string` | — | — | — |
| `version` | `Version` | `int` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |
| `deleted_at` | `DeletedAt` | `gorm.DeletedAt` | — | 软删除标记 | `idx_sms_channels_deleted_at` |

## sms_records

来源：`backend/internal/model/models_notifications.go:26-41`（结构体 `SMSRecord`），14 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `channel_id` | `ChannelID` | `string` | `size:36` | — | `idx_sms_records_channel_id` |
| `channel_name` | `ChannelName` | `string` | `size:80` | — | — |
| `provider` | `Provider` | `string` | `size:32` | — | — |
| `purpose` | `Purpose` | `string` | `size:24` | — | `idx_sms_records_purpose` |
| `masked_phone` | `MaskedPhone` | `string` | `size:32` | — | — |
| `target_hash` | `TargetHash` | `string` | `size:64` | — | `idx_sms_records_target_hash` |
| `state` | `State` | `string` | `size:24` | — | `idx_sms_records_state` |
| `request_id` | `RequestID` | `string` | `size:160` | — | — |
| `message_id` | `MessageID` | `string` | `size:160` | — | — |
| `error_code` | `ErrorCode` | `string` | `size:160` | — | — |
| `duration_ms` | `DurationMS` | `int64` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | `idx_sms_records_created_at` |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

## user_avatars

来源：`backend/internal/model/models_user_avatar.go:6-10`（结构体 `UserAvatar`），3 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `user_id` | `UserID` | `string` | `size:36` | 主键 | — |
| `data` | `Data` | `[]byte` | — | 非空 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

## user_groups

来源：`backend/internal/model/models_user_group.go:26-41`（结构体 `UserGroup`），14 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `code` | `Code` | `string` | `size:40` | 唯一 | `idx_user_groups_code`（唯一） |
| `name` | `Name` | `string` | `size:80` | — | — |
| `description` | `Description` | `string` | `size:500` | 非空；默认 `''` | — |
| `badge_label` | `BadgeLabel` | `string` | `size:16` | 非空；默认 `''` | — |
| `badge_style` | `BadgeStyle` | `string` | `size:16` | 非空；默认 `none` | — |
| `sort_order` | `SortOrder` | `int` | — | 非空；默认 `0` | — |
| `ratio_basis_points` | `RatioBasisPoints` | `int64` | — | 非空；默认 `10000` | — |
| `points_per_usd` | `PointsPerUSD` | `int64` | — | 非空；默认 `0` | — |
| `points_per_cny` | `PointsPerCNY` | `int64` | — | 非空；默认 `0` | — |
| `all_channels` | `AllChannels` | `bool` | — | 非空；默认 `false` | — |
| `model_overrides_json` | `ModelOverridesJSON` | `string` | `type:text` | 非空；默认 `'[]'` | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

## user_group_channels

来源：`backend/internal/model/models_user_group.go:44-48`（结构体 `UserGroupChannel`），3 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `group_id` | `GroupID` | `string` | `size:36` | 主键 | — |
| `channel_id` | `ChannelID` | `string` | `size:36` | 主键 | `idx_user_group_channels_channel_id` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |

## 来源

- [1] [oss] ddcat-ai/open-ai-canvas（MIT）commit `037b58332f972d37f3d37f5ac29c629d664079d4` 的 `backend/internal/model/`：各表的「来源」行给出结构体所在的文件与行号。表名、列名、索引名的派生规则与「哪些字段会成列」的判断，移植自 GORM v1.31.2 的 `schema/naming.go`、`schema/field.go`、`schema/index.go` 和 jinzhu/inflection v1.0.0。
