# open-ai-canvas 表结构：用户素材库

> 表由 GORM AutoMigrate 按结构体创建，本文件逐列照录结构体定义，由 `scripts/extract/open-ai-canvas.mjs` 从源码提取，不做概括。 [1]

> 基线：ddcat-ai/open-ai-canvas @ 037b5833（MIT；本地完整克隆）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

本子域 9 张表。读法与取舍见 [assets-and-storage](../assets-and-storage.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：GORM 的列名。没有 `column:` 标签时，由字段名按蛇形规则派生。
- **类型标签**：照录 `gorm` 标签里的 `type`、`size`、`precision`、`scale`；写「—」表示没有标签，数据库里的列类型由 GORM 按 Go 类型决定。
- **约束与默认值**：来自标签，以及 GORM 的两个隐含规则——名为 `ID` 的整数主键默认自增，名为 `CreatedAt` / `UpdatedAt` 的时间列由 GORM 自动写入。
- **索引**：名字来自 `index` / `uniqueIndex` 标签；没起名时 GORM 生成 `idx_<表名>_<列名>`。

## assets

来源：`backend/internal/model/models_project.go:97-110`（结构体 `Asset`），12 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `created_by` | `CreatedBy` | `string` | `size:36` | — | — |
| `id` | `ID` | `string` | `size:80` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_assets_user_id` `idx_assets_user_updated`（复合） |
| `folder_id` | `FolderID` | `string` | `size:36` | — | `idx_assets_folder_id` |
| `kind` | `Kind` | `string` | `size:24` | — | `idx_assets_kind` |
| `category` | `Category` | `AssetCategory` | `size:32` | — | `idx_assets_category` |
| `status` | `Status` | `AssetVersionStatus` | `size:24` | — | `idx_assets_status` |
| `primary_version_id` | `PrimaryVersionID` | `string` | `size:36` | — | `idx_assets_primary_version_id` |
| `title` | `Title` | `string` | `size:240` | — | — |
| `payload_json` | `PayloadJSON` | `string` | `type:text` | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | `idx_assets_user_updated`（复合） |

索引明细：

- `idx_assets_user_updated`：列：`user_id`、`updated_at`。

## asset_folders

来源：`backend/internal/model/models_project.go:113-121`（结构体 `AssetFolder`），7 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_asset_folders_user_id` `idx_asset_folders_user_name`（唯一，复合） |
| `name` | `Name` | `string` | `size:80` | — | — |
| `name_key` | `NameKey` | `string` | `size:80` | — | `idx_asset_folders_user_name`（唯一，复合） |
| `position` | `Position` | `int` | — | — | `idx_asset_folders_position` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_asset_folders_user_name`：唯一；列：`user_id`、`name_key`。

## asset_versions

来源：`backend/internal/model/models_project.go:162-172`（结构体 `AssetVersion`），9 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `asset_id` | `AssetID` | `string` | `size:80` | — | `idx_asset_versions_asset_id` `idx_asset_versions_number`（唯一，复合） |
| `version` | `Version` | `int` | — | — | `idx_asset_versions_number`（唯一，复合） |
| `status` | `Status` | `AssetVersionStatus` | `size:24` | — | `idx_asset_versions_status` |
| `definition_json` | `DefinitionJSON` | `string` | `type:text` | — | — |
| `prompt` | `Prompt` | `string` | `type:text` | — | — |
| `note` | `Note` | `string` | `size:500` | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_asset_versions_number`：唯一；列：`asset_id`、`version`。

## asset_representations

来源：`backend/internal/model/models_project.go:174-183`（结构体 `AssetRepresentation`），8 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `task_id` | `TaskID` | `string` | `size:36` | — | `idx_asset_representations_task_id` `idx_asset_representations_task_role`（唯一，复合） |
| `asset_version_id` | `AssetVersionID` | `string` | `size:36` | — | `idx_asset_representations_asset_version_id` `idx_asset_representations_version_role`（唯一，复合） |
| `resource_id` | `ResourceID` | `string` | `size:36` | — | `idx_asset_representations_resource_id` |
| `media_type` | `MediaType` | `string` | `size:24` | — | `idx_asset_representations_media_type` |
| `role` | `Role` | `string` | `size:32` | — | `idx_asset_representations_task_role`（唯一，复合） `idx_asset_representations_version_role`（唯一，复合） `idx_asset_representations_role` |
| `metadata_json` | `MetadataJSON` | `string` | `type:text` | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |

索引明细：

- `idx_asset_representations_task_role`：唯一；列：`task_id`、`role`。
- `idx_asset_representations_version_role`：唯一；列：`asset_version_id`、`role`。

## project_asset_links

来源：`backend/internal/model/models_project.go:123-130`（结构体 `ProjectAssetLink`），6 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `project_id` | `ProjectID` | `string` | `size:36` | — | `idx_project_asset_links_project_id` `idx_project_asset_links_unique`（唯一，复合） `idx_project_asset_links_project_folder_position`（复合） |
| `asset_id` | `AssetID` | `string` | `size:80` | — | `idx_project_asset_links_unique`（唯一，复合） `idx_project_asset_links_asset_id` |
| `folder_id` | `FolderID` | `string` | `size:36` | — | `idx_project_asset_links_project_folder_position`（复合） `idx_project_asset_links_folder_id` |
| `position` | `Position` | `int` | — | — | `idx_project_asset_links_project_folder_position`（复合） `idx_project_asset_links_position` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |

索引明细：

- `idx_project_asset_links_unique`：唯一；列：`project_id`、`asset_id`。
- `idx_project_asset_links_project_folder_position`：列：`project_id`、`folder_id`、`position`。

## project_asset_folders

来源：`backend/internal/model/models_project.go:133-144`（结构体 `ProjectAssetFolder`），10 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `project_id` | `ProjectID` | `string` | `size:36` | — | `idx_project_asset_folders_project_id` `idx_project_asset_folders_sibling_name`（唯一，复合） |
| `parent_id` | `ParentID` | `string` | `size:36` | — | `idx_project_asset_folders_sibling_name`（唯一，复合） `idx_project_asset_folders_parent_id` |
| `name` | `Name` | `string` | `size:240` | — | — |
| `name_key` | `NameKey` | `string` | `size:240` | — | `idx_project_asset_folders_sibling_name`（唯一，复合） |
| `style` | `Style` | `string` | `size:24` | — | — |
| `theme` | `Theme` | `string` | `size:24` | — | — |
| `position` | `Position` | `int` | — | — | `idx_project_asset_folders_position` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_project_asset_folders_sibling_name`：唯一；列：`project_id`、`parent_id`、`name_key`。

## project_asset_candidates

来源：`backend/internal/model/models_project.go:146-160`（结构体 `ProjectAssetCandidate`），13 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `project_id` | `ProjectID` | `string` | `size:36` | — | `idx_project_asset_candidates_project_id` `idx_project_asset_candidates_project_unit_status`（复合） `idx_project_asset_candidates_project_status_category`（复合） |
| `unit_id` | `UnitID` | `string` | `size:36` | — | `idx_project_asset_candidates_project_unit_status`（复合） `idx_project_asset_candidates_unit_id` |
| `shot_id` | `ShotID` | `string` | `size:36` | — | `idx_project_asset_candidates_shot_id` |
| `name` | `Name` | `string` | `size:240` | — | — |
| `name_key` | `NameKey` | `string` | `size:240` | — | `idx_project_asset_candidates_name_key` |
| `category` | `Category` | `AssetCategory` | `size:32` | — | `idx_project_asset_candidates_project_status_category`（复合） `idx_project_asset_candidates_category` |
| `status` | `Status` | `string` | `size:32` | — | `idx_project_asset_candidates_project_unit_status`（复合） `idx_project_asset_candidates_project_status_category`（复合） `idx_project_asset_candidates_status` |
| `source` | `Source` | `string` | `size:48` | — | `idx_project_asset_candidates_source` |
| `details_json` | `DetailsJSON` | `string` | `type:text` | — | — |
| `resolved_asset_id` | `ResolvedAssetID` | `string` | `size:80` | — | `idx_project_asset_candidates_resolved_asset_id` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_project_asset_candidates_project_unit_status`：列：`project_id`、`unit_id`、`status`。
- `idx_project_asset_candidates_project_status_category`：列：`project_id`、`status`、`category`。

## voice_profiles

来源：`backend/internal/model/models_project.go:186-199`（结构体 `VoiceProfile`），12 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_voice_profiles_user_id` `idx_voice_profiles_user_provider_key`（唯一，复合） |
| `name` | `Name` | `string` | `size:160` | — | — |
| `provider` | `Provider` | `string` | `size:48` | — | `idx_voice_profiles_user_provider_key`（唯一，复合） |
| `voice_key` | `VoiceKey` | `string` | `size:160` | — | `idx_voice_profiles_user_provider_key`（唯一，复合） |
| `language` | `Language` | `string` | `size:80` | — | — |
| `timbre` | `Timbre` | `string` | `size:240` | — | — |
| `sample_resource_id` | `SampleResourceID` | `string` | `size:36` | — | `idx_voice_profiles_sample_resource_id` |
| `compatible_models_json` | `CompatibleModelsJSON` | `string` | `type:text` | — | — |
| `status` | `Status` | `string` | `size:24` | — | `idx_voice_profiles_status` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_voice_profiles_user_provider_key`：唯一；列：`user_id`、`provider`、`voice_key`。

## character_voice_bindings

来源：`backend/internal/model/models_project.go:201-208`（结构体 `CharacterVoiceBinding`），6 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `asset_version_id` | `AssetVersionID` | `string` | `size:36` | 唯一 | `idx_character_voice_bindings_asset_version_id`（唯一） |
| `voice_profile_id` | `VoiceProfileID` | `string` | `size:36` | — | `idx_character_voice_bindings_voice_profile_id` |
| `instructions` | `Instructions` | `string` | `type:text` | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

## 来源

- [1] [oss] ddcat-ai/open-ai-canvas（MIT）commit `037b58332f972d37f3d37f5ac29c629d664079d4` 的 `backend/internal/model/`：各表的「来源」行给出结构体所在的文件与行号。表名、列名、索引名的派生规则与「哪些字段会成列」的判断，移植自 GORM v1.31.2 的 `schema/naming.go`、`schema/field.go`、`schema/index.go` 和 jinzhu/inflection v1.0.0。
