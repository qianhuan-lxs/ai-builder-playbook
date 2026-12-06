# open-ai-canvas 表结构：媒体资源与存储

> 表由 GORM AutoMigrate 按结构体创建，本文件逐列照录结构体定义，由 `scripts/extract/open-ai-canvas.mjs` 从源码提取，不做概括。 [1]

> 基线：ddcat-ai/open-ai-canvas @ 037b5833（MIT；本地完整克隆）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

本子域 14 张表。读法与取舍见 [assets-and-storage](../assets-and-storage.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：GORM 的列名。没有 `column:` 标签时，由字段名按蛇形规则派生。
- **类型标签**：照录 `gorm` 标签里的 `type`、`size`、`precision`、`scale`；写「—」表示没有标签，数据库里的列类型由 GORM 按 Go 类型决定。
- **约束与默认值**：来自标签，以及 GORM 的两个隐含规则——名为 `ID` 的整数主键默认自增，名为 `CreatedAt` / `UpdatedAt` 的时间列由 GORM 自动写入。
- **索引**：名字来自 `index` / `uniqueIndex` 标签；没起名时 GORM 生成 `idx_<表名>_<列名>`。

## resources

来源：`backend/internal/model/models_project.go:31-65`（结构体 `Resource`），28 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_resources_user_id` `idx_resources_user_created`（复合） `idx_resources_user_upload_key`（唯一，复合） |
| `kind` | `Kind` | `string` | `size:24` | — | `idx_resources_kind` |
| `status` | `Status` | `ResourceStatus` | `size:24` | — | `idx_resources_status` |
| `provider` | `Provider` | `string` | `size:24` | — | — |
| `endpoint` | `Endpoint` | `string` | — | — | — |
| `bucket` | `Bucket` | `string` | `size:160` | — | — |
| `storage_setting_id` | `StorageSettingID` | `string` | `size:36` | — | `idx_resources_storage_setting_id` |
| `object_key` | `ObjectKey` | `string` | — | — | `idx_resources_object_key` |
| `public_url` | `PublicURL` | `string` | — | — | — |
| `mime_type` | `MimeType` | `string` | `size:120` | — | — |
| `size` | `Size` | `int64` | — | — | — |
| `width` | `Width` | `int` | — | — | — |
| `height` | `Height` | `int` | — | — | — |
| `duration_ms` | `DurationMs` | `int64` | — | — | — |
| `e_tag` | `ETag` | `string` | `size:160` | — | — |
| `playback_status` | `PlaybackStatus` | `string` | `size:24` | — | `idx_resources_playback_status` |
| `playback_object_key` | `PlaybackObjectKey` | `string` | — | — | — |
| `playback_error` | `PlaybackError` | `string` | `type:text` | — | — |
| `thumbnail_status` | `ThumbnailStatus` | `string` | `size:24` | — | — |
| `thumbnail_mime_type` | `ThumbnailMimeType` | `string` | `size:120` | — | — |
| `thumbnail_size` | `ThumbnailSize` | `int64` | — | — | — |
| `thumbnail_width` | `ThumbnailWidth` | `int` | — | — | — |
| `thumbnail_height` | `ThumbnailHeight` | `int` | — | — | — |
| `upload_key` | `UploadKey` | `*string` | `size:64` | — | `idx_resources_user_upload_key`（唯一，复合） |
| `error` | `Error` | `string` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | `idx_resources_user_created`（复合） |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_resources_user_created`：列：`user_id`、`created_at`。
- `idx_resources_user_upload_key`：唯一；列：`user_id`、`upload_key`。

## storage_locations

来源：`backend/internal/model/models_platform.go:133-145`（结构体 `StorageLocation`），11 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `scope` | `Scope` | `string` | `size:16` | — | `idx_storage_locations_scope_owner_active`（复合） `idx_storage_locations_identity`（唯一，复合） |
| `owner_id` | `OwnerID` | `string` | `size:36` | — | `idx_storage_locations_scope_owner_active`（复合） `idx_storage_locations_identity`（唯一，复合） |
| `provider` | `Provider` | `string` | `size:24` | — | `idx_storage_locations_identity`（唯一，复合） `idx_storage_locations_provider` |
| `location_digest` | `LocationDigest` | `string` | `size:64` | — | `idx_storage_locations_identity`（唯一，复合） |
| `value_json` | `ValueJSON` | `string` | `type:text` | — | — |
| `tested_digest` | `TestedDigest` | `string` | `size:64` | — | — |
| `tested_at` | `TestedAt` | `*time.Time` | — | — | — |
| `active` | `Active` | `bool` | — | — | `idx_storage_locations_scope_owner_active`（复合） |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_storage_locations_scope_owner_active`：列：`scope`、`owner_id`、`active`。
- `idx_storage_locations_identity`：唯一；列：`scope`、`owner_id`、`provider`、`location_digest`。

## resource_deletion_jobs

来源：`backend/internal/model/models_project.go:70-87`（结构体 `ResourceDeletionJob`），16 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_resource_deletion_jobs_user_id` |
| `resource_id` | `ResourceID` | `string` | `size:36` | — | `idx_resource_deletion_jobs_resource_id` |
| `provider` | `Provider` | `string` | `size:24` | — | — |
| `endpoint` | `Endpoint` | `string` | — | — | — |
| `bucket` | `Bucket` | `string` | `size:160` | — | — |
| `storage_setting_id` | `StorageSettingID` | `string` | `size:36` | — | `idx_resource_deletion_jobs_storage_setting_id` |
| `object_key` | `ObjectKey` | `string` | — | — | `idx_resource_deletion_jobs_object_key` |
| `status` | `Status` | `ResourceDeletionStatus` | `size:24` | — | `idx_resource_deletion_jobs_due`（复合） |
| `attempts` | `Attempts` | `int` | — | — | — |
| `last_error` | `LastError` | `string` | `type:text` | — | — |
| `next_attempt_at` | `NextAttemptAt` | `time.Time` | — | — | `idx_resource_deletion_jobs_due`（复合） |
| `lease_owner` | `LeaseOwner` | `string` | `size:120` | — | `idx_resource_deletion_jobs_lease_owner` |
| `lease_expires_at` | `LeaseExpiresAt` | `*time.Time` | — | — | `idx_resource_deletion_jobs_lease_expires_at` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_resource_deletion_jobs_due`：列：`status`、`next_attempt_at`。

## resource_offload_jobs

来源：`backend/internal/model/models_resource_offload.go:20-45`（结构体 `ResourceOffloadJob`），23 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_resource_offload_jobs_user_id` |
| `resource_id` | `ResourceID` | `string` | `size:36` | 唯一 | `idx_resource_offload_jobs_resource_id`（唯一） |
| `task_id` | `TaskID` | `string` | `size:36` | — | `idx_resource_offload_jobs_task_id` |
| `size` | `Size` | `int64` | — | — | — |
| `local_object_key` | `LocalObjectKey` | `string` | — | — | — |
| `target_provider` | `TargetProvider` | `string` | `size:24` | — | — |
| `target_endpoint` | `TargetEndpoint` | `string` | — | — | — |
| `target_bucket` | `TargetBucket` | `string` | `size:160` | — | — |
| `target_storage_setting_id` | `TargetStorageSettingID` | `string` | `size:36` | — | — |
| `target_object_key` | `TargetObjectKey` | `string` | — | — | — |
| `status` | `Status` | `ResourceOffloadStatus` | `size:24` | — | `idx_resource_offload_jobs_due`（复合） |
| `attempts` | `Attempts` | `int` | — | — | — |
| `last_error_code` | `LastErrorCode` | `string` | `size:80` | — | — |
| `last_error` | `LastError` | `string` | `type:text` | — | — |
| `next_attempt_at` | `NextAttemptAt` | `time.Time` | — | — | `idx_resource_offload_jobs_due`（复合） |
| `lease_owner` | `LeaseOwner` | `string` | `size:120` | — | — |
| `lease_expires_at` | `LeaseExpiresAt` | `*time.Time` | — | — | — |
| `local_playback_key` | `LocalPlaybackKey` | `string` | — | — | — |
| `local_delete_after` | `LocalDeleteAfter` | `*time.Time` | — | — | `idx_resource_offload_jobs_local_delete_after` |
| `local_deleted_at` | `LocalDeletedAt` | `*time.Time` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_resource_offload_jobs_due`：列：`status`、`next_attempt_at`。

## upload_reservations

来源：`backend/internal/model/upload_reservation.go:7-13`（结构体 `UploadReservation`），5 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:64` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:64` | 非空 | `idx_upload_reservations_user_id` |
| `size` | `Size` | `int64` | — | 非空 | — |
| `day` | `Day` | `string` | `size:10` | 非空 | — |
| `expires_at` | `ExpiresAt` | `time.Time` | — | 非空 | `idx_upload_reservations_expires_at` |

## user_storage_grants

来源：`backend/internal/model/models_storage.go:14-34`（结构体 `UserStorageGrant`），17 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | 非空 | `idx_user_storage_grant_active`（复合） |
| `source` | `Source` | `UserStorageGrantSource` | `size:24` | 非空 | `idx_user_storage_grants_source` |
| `payment_order_id` | `PaymentOrderID` | `string` | `size:36` | — | `idx_user_storage_grants_payment_order_id` |
| `product_id` | `ProductID` | `string` | `size:36` | — | `idx_user_storage_grants_product_id` |
| `product_name` | `ProductName` | `string` | `size:120` | — | — |
| `bytes` | `Bytes` | `int64` | — | 非空 | — |
| `duration_days` | `DurationDays` | `int` | — | 非空；默认 `0` | — |
| `starts_at` | `StartsAt` | `time.Time` | — | — | — |
| `expires_at` | `ExpiresAt` | `*time.Time` | — | — | `idx_user_storage_grant_active`（复合） |
| `revoked_at` | `RevokedAt` | `*time.Time` | — | — | `idx_user_storage_grants_revoked_at` |
| `revoked_by` | `RevokedBy` | `string` | `size:36` | — | — |
| `revoke_reason` | `RevokeReason` | `string` | `size:500` | — | — |
| `reference_key` | `ReferenceKey` | `*string` | `size:200` | 唯一 | `idx_user_storage_grants_reference_key`（唯一） |
| `note` | `Note` | `string` | `size:500` | — | — |
| `created_by` | `CreatedBy` | `string` | `size:36` | — | `idx_user_storage_grants_created_by` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | `idx_user_storage_grants_created_at` |

索引明细：

- `idx_user_storage_grant_active`：列：`user_id`、`expires_at`。

## user_storage_states

来源：`backend/internal/model/models_storage.go:38-42`（结构体 `UserStorageState`），3 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `user_id` | `UserID` | `string` | `size:36` | 主键 | — |
| `over_limit_since` | `OverLimitSince` | `*time.Time` | — | — | `idx_user_storage_states_over_limit_since` |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

## user_daily_upload_usages

来源：`backend/internal/model/models_platform.go:147-154`（结构体 `UserDailyUploadUsage`），6 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:64` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_user_daily_upload_usages_user_id` `idx_user_daily_upload_day`（唯一，复合） |
| `day` | `Day` | `string` | `size:10` | — | `idx_user_daily_upload_day`（唯一，复合） `idx_user_daily_upload_usages_day` |
| `bytes` | `Bytes` | `int64` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_user_daily_upload_day`：唯一；列：`user_id`、`day`。

## user_oss_settings

来源：`backend/internal/model/models_platform.go:122-129`（结构体 `UserOSSSetting`），6 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_user_oss_settings_user_id` `idx_user_oss_settings_user_created`（复合） |
| `enabled` | `Enabled` | `bool` | — | — | `idx_user_oss_settings_enabled` |
| `value_json` | `ValueJSON` | `string` | `type:text` | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | `idx_user_oss_settings_user_created`（复合） |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_user_oss_settings_user_created`：列：`user_id`、`created_at`。

## ark_private_asset_bindings

来源：`backend/internal/model/models_platform.go:31-42`（结构体 `ArkPrivateAssetBinding`），10 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_ark_private_asset_bindings_user_id` |
| `resource_id` | `ResourceID` | `string` | `size:36` | — | `idx_ark_private_asset_bindings_resource_id` `idx_ark_private_asset_binding_resource_project`（唯一，复合） |
| `project_name` | `ProjectName` | `string` | `size:160` | — | `idx_ark_private_asset_binding_resource_project`（唯一，复合） |
| `asset_group_id` | `AssetGroupID` | `string` | `size:120` | — | `idx_ark_private_asset_bindings_asset_group_id` |
| `ark_asset_id` | `ArkAssetID` | `string` | `size:120` | — | `idx_ark_private_asset_bindings_ark_asset_id` |
| `status` | `Status` | `string` | `size:24` | — | `idx_ark_private_asset_bindings_status` |
| `error` | `Error` | `string` | `type:text` | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_ark_private_asset_binding_resource_project`：唯一；列：`resource_id`、`project_name`。

## ark_portrait_sessions

来源：`backend/internal/model/models_platform.go:47-66`（结构体 `ArkPortraitSession`），18 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_ark_portrait_sessions_user_id` |
| `scope` | `Scope` | `string` | `size:16` | 非空；默认 `user` | — |
| `state` | `State` | `string` | `size:64` | 唯一 | `idx_ark_portrait_sessions_state`（唯一） |
| `name` | `Name` | `string` | `size:80` | — | — |
| `description` | `Description` | `string` | `size:500` | 非空；默认 `''` | — |
| `site` | `Site` | `string` | `size:24` | — | — |
| `region` | `Region` | `string` | `size:40` | — | — |
| `project_name` | `ProjectName` | `string` | `size:160` | — | — |
| `byted_token_cipher` | `BytedTokenCipher` | `string` | `type:text` | — | — |
| `status` | `Status` | `string` | `size:24` | — | `idx_ark_portrait_sessions_status` |
| `result_code` | `ResultCode` | `string` | `size:40` | — | — |
| `group_id` | `GroupID` | `string` | `size:120` | — | — |
| `error` | `Error` | `string` | `size:1000` | — | — |
| `billing_order_id` | `BillingOrderID` | `string` | `size:36` | 非空；默认 `''` | — |
| `expires_at` | `ExpiresAt` | `time.Time` | — | — | `idx_ark_portrait_sessions_expires_at` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

## ark_portrait_groups

来源：`backend/internal/model/models_platform.go:71-89`（结构体 `ArkPortraitGroup`），17 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_ark_portrait_groups_user_id` |
| `kind` | `Kind` | `string` | `size:16` | 非空；默认 `real` | `idx_ark_portrait_groups_kind` |
| `scope` | `Scope` | `string` | `size:16` | 非空；默认 `user` | `idx_ark_portrait_groups_scope` |
| `name` | `Name` | `string` | `size:80` | — | — |
| `description` | `Description` | `string` | `size:500` | 非空；默认 `''` | — |
| `site` | `Site` | `string` | `size:24` | — | — |
| `region` | `Region` | `string` | `size:40` | — | — |
| `project_name` | `ProjectName` | `string` | `size:160` | — | `idx_ark_portrait_group_project`（唯一，复合） |
| `group_id` | `GroupID` | `string` | `size:120` | — | `idx_ark_portrait_group_project`（唯一，复合） |
| `source` | `Source` | `string` | `size:24` | — | — |
| `grant_all` | `GrantAll` | `bool` | — | 非空；默认 `false` | — |
| `authorized_at` | `AuthorizedAt` | `*time.Time` | — | — | — |
| `expires_at` | `ExpiresAt` | `*time.Time` | — | — | — |
| `billing_order_id` | `BillingOrderID` | `string` | `size:36` | 非空；默认 `''` | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_ark_portrait_group_project`：唯一；列：`project_name`、`group_id`。

## ark_portrait_assets

来源：`backend/internal/model/models_platform.go:93-108`（结构体 `ArkPortraitAsset`），14 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_ark_portrait_assets_user_id` |
| `group_id` | `GroupID` | `string` | `size:36` | — | `idx_ark_portrait_assets_group_id` |
| `resource_id` | `ResourceID` | `string` | `size:36` | — | `idx_ark_portrait_assets_resource_id` |
| `ark_asset_id` | `ArkAssetID` | `string` | `size:120` | — | `idx_ark_portrait_assets_ark_asset_id` |
| `asset_type` | `AssetType` | `string` | `size:16` | — | — |
| `name` | `Name` | `string` | `size:120` | — | — |
| `status` | `Status` | `string` | `size:24` | — | `idx_ark_portrait_assets_status` |
| `error` | `Error` | `string` | `size:1000` | — | — |
| `library_asset_id` | `LibraryAssetID` | `string` | `size:80` | 非空；默认 `''` | `idx_ark_portrait_assets_library_asset_id` |
| `reviewed_by` | `ReviewedBy` | `string` | `size:36` | 非空；默认 `''` | — |
| `reviewed_at` | `ReviewedAt` | `*time.Time` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

## ark_portrait_group_grants

来源：`backend/internal/model/models_platform.go:114-120`（结构体 `ArkPortraitGroupGrant`），5 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `group_id` | `GroupID` | `string` | `size:36` | — | `idx_ark_portrait_grant_group_user`（唯一，复合） |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_ark_portrait_grant_group_user`（唯一，复合） `idx_ark_portrait_group_grants_user_id` |
| `created_by` | `CreatedBy` | `string` | `size:36` | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |

索引明细：

- `idx_ark_portrait_grant_group_user`：唯一；列：`group_id`、`user_id`。

## 来源

- [1] [oss] ddcat-ai/open-ai-canvas（MIT）commit `037b58332f972d37f3d37f5ac29c629d664079d4` 的 `backend/internal/model/`：各表的「来源」行给出结构体所在的文件与行号。表名、列名、索引名的派生规则与「哪些字段会成列」的判断，移植自 GORM v1.31.2 的 `schema/naming.go`、`schema/field.go`、`schema/index.go` 和 jinzhu/inflection v1.0.0。
