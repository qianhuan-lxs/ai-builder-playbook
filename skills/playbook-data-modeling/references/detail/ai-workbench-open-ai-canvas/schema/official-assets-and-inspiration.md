# open-ai-canvas 表结构：官方素材与灵感

> 表由 GORM AutoMigrate 按结构体创建，本文件逐列照录结构体定义，由 `scripts/extract/open-ai-canvas.mjs` 从源码提取，不做概括。 [1]

> 基线：ddcat-ai/open-ai-canvas @ 037b5833（MIT；本地完整克隆）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

本子域 6 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：GORM 的列名。没有 `column:` 标签时，由字段名按蛇形规则派生。
- **类型标签**：照录 `gorm` 标签里的 `type`、`size`、`precision`、`scale`；写「—」表示没有标签，数据库里的列类型由 GORM 按 Go 类型决定。
- **约束与默认值**：来自标签，以及 GORM 的两个隐含规则——名为 `ID` 的整数主键默认自增，名为 `CreatedAt` / `UpdatedAt` 的时间列由 GORM 自动写入。
- **索引**：名字来自 `index` / `uniqueIndex` 标签；没起名时 GORM 生成 `idx_<表名>_<列名>`。

## official_assets

来源：`backend/internal/model/models_official_asset.go:88-116`（结构体 `OfficialAsset`），19 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `character_snapshot_json` | `CharacterSnapshotJSON` | `string` | `type:text` | — | — |
| `resource_id` | `ResourceID` | `string` | `size:36` | — | `idx_official_assets_resource_id` `idx_official_assets_resource` |
| `title` | `Title` | `string` | `size:240` | — | — |
| `description` | `Description` | `string` | `type:text` | — | — |
| `media_type` | `MediaType` | `string` | `size:24` | — | `idx_official_assets_media_type` |
| `category` | `Category` | `AssetCategory` | `size:32` | — | `idx_official_assets_category` |
| `tags_json` | `TagsJSON` | `string` | `type:text` | — | — |
| `source_name` | `SourceName` | `string` | `size:240` | — | — |
| `source_url` | `SourceURL` | `string` | `size:500` | — | — |
| `license_note` | `LicenseNote` | `string` | `type:text` | — | — |
| `usage_note` | `UsageNote` | `string` | `type:text` | — | — |
| `status` | `Status` | `OfficialAssetStatus` | `size:24` | — | `idx_official_assets_status` `idx_official_assets_status_sort`（复合） |
| `sort_order` | `SortOrder` | `int` | — | — | `idx_official_assets_status_sort`（复合） |
| `created_by` | `CreatedBy` | `string` | `size:36` | — | `idx_official_assets_created_by` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | `idx_official_assets_status_sort`（复合） |
| `published_at` | `PublishedAt` | `*time.Time` | — | — | — |
| `deleted_at` | `DeletedAt` | `*time.Time` | — | — | `idx_official_assets_deleted_at` |

索引明细：

- `idx_official_assets_status_sort`：列：`status`、`sort_order`、`updated_at`。

## official_asset_imports

来源：`backend/internal/model/models_official_asset.go:187-197`（结构体 `OfficialAssetImport`），6 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `official_asset_id` | `OfficialAssetID` | `string` | `size:36` | — | `idx_official_asset_imports_official_asset_id` `idx_official_asset_imports_unique`（唯一，复合） |
| `scope` | `Scope` | `string` | `size:16` | — | `idx_official_asset_imports_unique`（唯一，复合） |
| `owner_id` | `OwnerID` | `string` | `size:36` | — | `idx_official_asset_imports_unique`（唯一，复合） |
| `asset_id` | `AssetID` | `string` | `size:80` | — | `idx_official_asset_imports_asset_id` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |

索引明细：

- `idx_official_asset_imports_unique`：唯一；列：`scope`、`owner_id`、`official_asset_id`。

## official_asset_recommendations

来源：`backend/internal/model/models_official_asset.go:60-76`（结构体 `OfficialAssetRecommendation`），15 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `asset_id` | `AssetID` | `string` | `size:80` | — | `idx_official_asset_recommendations_asset_id` |
| `submitter_id` | `SubmitterID` | `string` | `size:36` | — | `idx_official_asset_recommendations_submitter_id` |
| `title` | `Title` | `string` | `size:240` | — | — |
| `note` | `Note` | `string` | `type:text` | — | — |
| `snapshot_json` | `SnapshotJSON` | `string` | `type:text` | — | — |
| `consent_version` | `ConsentVersion` | `string` | `size:40` | — | — |
| `consent_at` | `ConsentAt` | `*time.Time` | — | — | — |
| `status` | `Status` | `OfficialAssetRecommendationStatus` | `size:32` | — | `idx_official_asset_recommendations_status` |
| `reviewer_id` | `ReviewerID` | `string` | `size:36` | — | `idx_official_asset_recommendations_reviewer_id` |
| `reviewer_note` | `ReviewerNote` | `string` | `type:text` | — | — |
| `official_asset_id` | `OfficialAssetID` | `string` | `size:36` | — | `idx_official_asset_recommendations_official_asset_id` |
| `reviewed_at` | `ReviewedAt` | `*time.Time` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

## inspiration_feed_entries

来源：`backend/internal/model/models_inspiration.go:7-24`（结构体 `InspirationFeedEntry`），16 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:200` | 主键 | — |
| `source_id` | `SourceID` | `string` | `size:32` | 非空 | `idx_inspiration_feed_entries_source_id` |
| `mode` | `Mode` | `string` | `size:16` | 非空 | — |
| `title` | `Title` | `string` | `size:200` | 非空 | — |
| `description` | `Description` | `string` | `size:200` | — | — |
| `image` | `Image` | `string` | `size:1000` | 非空 | — |
| `prompt` | `Prompt` | `string` | `type:text` | 非空 | — |
| `category` | `Category` | `string` | `size:80` | — | — |
| `tags` | `Tags` | `[]string` | `type:text` | — | — |
| `credit` | `Credit` | `string` | `size:200` | — | — |
| `source_url` | `SourceURL` | `string` | `size:1000` | — | — |
| `content_hash` | `ContentHash` | `string` | `size:64` | 非空 | — |
| `published_at` | `PublishedAt` | `*time.Time` | — | — | — |
| `first_seen_at` | `FirstSeenAt` | `time.Time` | — | 非空 | `idx_inspiration_feed_entries_first_seen_at` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

## pose_library_sources

来源：`backend/internal/model/models_pose_library.go:13-22`（结构体 `PoseLibrarySource`），8 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `key` | `Key` | `string` | `size:64` | 主键 | — |
| `name` | `Name` | `string` | `size:120` | 非空 | — |
| `attribution` | `Attribution` | `string` | `size:300` | — | — |
| `homepage` | `Homepage` | `string` | `size:500` | — | — |
| `base_url` | `BaseURL` | `string` | `size:500` | — | — |
| `created_by` | `CreatedBy` | `string` | `size:36` | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

## pose_library_items

来源：`backend/internal/model/models_pose_library.go:26-55`（结构体 `PoseLibraryItem`），28 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `source_key` | `SourceKey` | `string` | `size:64` | 非空 | `idx_pose_library_items_source_external`（唯一，复合） |
| `external_key` | `ExternalKey` | `string` | `size:160` | 非空 | `idx_pose_library_items_source_external`（唯一，复合） |
| `group_key` | `GroupKey` | `string` | `size:240` | 非空 | `idx_pose_library_items_group_key` |
| `code` | `Code` | `string` | `size:40` | — | — |
| `system` | `System` | `string` | `size:80` | 非空 | `idx_pose_library_items_visible`（复合） |
| `category` | `Category` | `string` | `size:80` | 非空 | — |
| `name` | `Name` | `string` | `size:160` | 非空 | — |
| `angle` | `Angle` | `string` | `size:20` | 非空 | — |
| `search_text` | `SearchText` | `string` | `size:1000` | — | — |
| `sort_order` | `SortOrder` | `int` | — | 非空；默认 `0` | `idx_pose_library_items_sort_order` |
| `enabled` | `Enabled` | `bool` | — | 非空 | `idx_pose_library_items_visible`（复合） |
| `status` | `Status` | `string` | `size:16` | 非空 | `idx_pose_library_items_visible`（复合） |
| `error` | `Error` | `string` | `size:500` | — | — |
| `remote_thumb` | `RemoteThumb` | `string` | `size:800` | — | — |
| `remote_image` | `RemoteImage` | `string` | `size:800` | — | — |
| `thumb_file` | `ThumbFile` | `string` | `size:200` | — | — |
| `thumb_mime` | `ThumbMime` | `string` | `size:40` | — | — |
| `image_file` | `ImageFile` | `string` | `size:200` | — | — |
| `image_mime` | `ImageMime` | `string` | `size:40` | — | — |
| `image_sha256` | `ImageSHA256` | `string` | `size:64` | — | — |
| `image_bytes` | `ImageBytes` | `int64` | — | — | — |
| `width` | `Width` | `int` | — | — | — |
| `height` | `Height` | `int` | — | — | — |
| `created_by` | `CreatedBy` | `string` | `size:36` | — | — |
| `synced_at` | `SyncedAt` | `*time.Time` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_pose_library_items_source_external`：唯一；列：`source_key`、`external_key`。
- `idx_pose_library_items_visible`：列：`enabled`、`status`、`system`。

## 来源

- [1] [oss] ddcat-ai/open-ai-canvas（MIT）commit `037b58332f972d37f3d37f5ac29c629d664079d4` 的 `backend/internal/model/`：各表的「来源」行给出结构体所在的文件与行号。表名、列名、索引名的派生规则与「哪些字段会成列」的判断，移植自 GORM v1.31.2 的 `schema/naming.go`、`schema/field.go`、`schema/index.go` 和 jinzhu/inflection v1.0.0。
