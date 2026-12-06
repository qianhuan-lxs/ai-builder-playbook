# open-ai-canvas 表结构：插件与技能

> 表由 GORM AutoMigrate 按结构体创建，本文件逐列照录结构体定义，由 `scripts/extract/open-ai-canvas.mjs` 从源码提取，不做概括。 [1]

> 基线：ddcat-ai/open-ai-canvas @ 037b5833（MIT；本地完整克隆）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

本子域 13 张表。读法与取舍见 [identity-team-plugin](../identity-team-plugin.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：GORM 的列名。没有 `column:` 标签时，由字段名按蛇形规则派生。
- **类型标签**：照录 `gorm` 标签里的 `type`、`size`、`precision`、`scale`；写「—」表示没有标签，数据库里的列类型由 GORM 按 Go 类型决定。
- **约束与默认值**：来自标签，以及 GORM 的两个隐含规则——名为 `ID` 的整数主键默认自增，名为 `CreatedAt` / `UpdatedAt` 的时间列由 GORM 自动写入。
- **索引**：名字来自 `index` / `uniqueIndex` 标签；没起名时 GORM 生成 `idx_<表名>_<列名>`。

## plugin_platform_states

来源：`backend/internal/model/models_plugin.go:7-13`（结构体 `PluginPlatformState`），5 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `plugin_id` | `PluginID` | `string` | `size:120` | 主键 | — |
| `available` | `Available` | `bool` | — | — | `idx_plugin_platform_states_available` |
| `updated_by` | `UpdatedBy` | `string` | `size:36` | — | `idx_plugin_platform_states_updated_by` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

## user_plugin_states

来源：`backend/internal/model/models_plugin.go:17-24`（结构体 `UserPluginState`），6 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_user_plugin_states_user_id` `idx_user_plugin_state_user_plugin`（唯一，复合） |
| `plugin_id` | `PluginID` | `string` | `size:120` | — | `idx_user_plugin_state_user_plugin`（唯一，复合） `idx_user_plugin_states_plugin_id` |
| `enabled` | `Enabled` | `bool` | — | — | `idx_user_plugin_states_enabled` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_user_plugin_state_user_plugin`：唯一；列：`user_id`、`plugin_id`。

## skills

来源：`backend/internal/model/models_platform.go:162-201`（结构体 `Skill`），36 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `owner_id` | `OwnerID` | `string` | `size:36` | — | `idx_skills_owner_id` |
| `author_name` | `AuthorName` | `string` | `size:120` | — | `idx_skills_author_name` |
| `author_avatar_url` | `AuthorAvatarURL` | `string` | `size:1000` | — | — |
| `name` | `Name` | `string` | `size:80` | — | `idx_skills_name` |
| `description` | `Description` | `string` | `size:500` | — | — |
| `instruction` | `Instruction` | `string` | `type:text` | — | — |
| `current_version_id` | `CurrentVersionID` | `string` | `size:36` | — | `idx_skills_current_version_id` |
| `version_label` | `VersionLabel` | `string` | `size:64` | — | — |
| `content_hash` | `ContentHash` | `string` | `size:64` | — | `idx_skills_content_hash` |
| `file_count` | `FileCount` | `int` | — | — | — |
| `total_bytes` | `TotalBytes` | `int64` | — | — | — |
| `source_type` | `SourceType` | `string` | `size:24` | — | `idx_skills_source_type` |
| `source_url` | `SourceURL` | `string` | `size:1000` | — | — |
| `source_ref` | `SourceRef` | `string` | `size:255` | — | — |
| `source_subdir` | `SourceSubdir` | `string` | `size:1000` | — | — |
| `source_commit` | `SourceCommit` | `string` | `size:64` | — | — |
| `sync_status` | `SyncStatus` | `string` | `size:24` | — | `idx_skills_sync_status` |
| `sync_error` | `SyncError` | `string` | `type:text` | — | — |
| `auto_update` | `AutoUpdate` | `bool` | — | — | `idx_skills_auto_update` |
| `last_checked_at` | `LastCheckedAt` | `*time.Time` | — | — | — |
| `last_synced_at` | `LastSyncedAt` | `*time.Time` | — | — | — |
| `status` | `Status` | `int` | — | — | `idx_skills_status` |
| `source` | `Source` | `int` | — | — | `idx_skills_source` |
| `tag` | `Tag` | `string` | `size:32` | — | `idx_skills_tag` |
| `sort_weight` | `SortWeight` | `int` | — | — | `idx_skills_sort_weight` |
| `is_private` | `IsPrivate` | `bool` | — | — | `idx_skills_is_private` |
| `markdown_url` | `MarkdownURL` | `string` | `size:500` | — | — |
| `showcase_media_json` | `ShowcaseMediaJSON` | `string` | `type:text` | — | — |
| `extra_info` | `ExtraInfo` | `string` | `type:text` | — | — |
| `initial_like_count` | `InitialLikeCount` | `int64` | — | — | — |
| `initial_added_count` | `InitialAddedCount` | `int64` | — | — | — |
| `admin_info_edited_at` | `AdminInfoEditedAt` | `*time.Time` | — | — | — |
| `admin_content_edited_at` | `AdminContentEditedAt` | `*time.Time` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | `idx_skills_created_at` |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | `idx_skills_updated_at` |

## skill_versions

来源：`backend/internal/model/models_platform.go:203-214`（结构体 `SkillVersion`），10 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `skill_id` | `SkillID` | `string` | `size:36` | — | `idx_skill_versions_skill_id` |
| `version_label` | `VersionLabel` | `string` | `size:64` | — | — |
| `content_hash` | `ContentHash` | `string` | `size:64` | — | `idx_skill_versions_content_hash` |
| `entry_path` | `EntryPath` | `string` | `size:1000` | — | — |
| `package_key` | `PackageKey` | `string` | `size:1000` | — | — |
| `file_count` | `FileCount` | `int` | — | — | — |
| `total_bytes` | `TotalBytes` | `int64` | — | — | — |
| `source_commit` | `SourceCommit` | `string` | `size:64` | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | `idx_skill_versions_created_at` |

## skill_files

来源：`backend/internal/model/models_platform.go:216-225`（结构体 `SkillFile`），8 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `skill_version_id` | `SkillVersionID` | `string` | `size:36` | — | `idx_skill_files_skill_version_id` `idx_skill_version_file_path`（唯一，复合） |
| `path` | `Path` | `string` | `size:1000` | — | `idx_skill_version_file_path`（唯一，复合） |
| `kind` | `Kind` | `string` | `size:24` | — | `idx_skill_files_kind` |
| `mime_type` | `MimeType` | `string` | `size:255` | — | — |
| `size` | `Size` | `int64` | — | — | — |
| `sha256` | `SHA256` | `string` | `size:64` | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |

索引明细：

- `idx_skill_version_file_path`：唯一；列：`skill_version_id`、`path`。

## skill_library_categories

来源：`backend/internal/model/models_platform.go:229-237`（结构体 `SkillLibraryCategory`），7 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `name` | `Name` | `string` | `size:64` | 非空 | — |
| `normalized_name` | `NormalizedName` | `string` | `size:96` | 非空 | `idx_skill_library_category_scope_owner_name`（唯一，复合） |
| `scope` | `Scope` | `string` | `size:16` | 非空 | `idx_skill_library_category_scope_owner_name`（唯一，复合） `idx_skill_library_categories_scope` |
| `owner_id` | `OwnerID` | `string` | `size:36` | 非空 | `idx_skill_library_category_scope_owner_name`（唯一，复合） `idx_skill_library_categories_owner_id` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_skill_library_category_scope_owner_name`：唯一；列：`scope`、`owner_id`、`normalized_name`。

## user_skill_states

来源：`backend/internal/model/models_platform.go:239-255`（结构体 `UserSkillState`），13 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_user_skill_states_user_id` `idx_user_skill_state_user_skill`（唯一，复合） |
| `skill_id` | `SkillID` | `string` | `size:36` | — | `idx_user_skill_state_user_skill`（唯一，复合） `idx_user_skill_states_skill_id` |
| `library_category_id` | `LibraryCategoryID` | `string` | `size:36` | — | `idx_user_skill_states_library_category_id` |
| `installed_version_id` | `InstalledVersionID` | `string` | `size:36` | — | `idx_user_skill_states_installed_version_id` |
| `auto_update` | `AutoUpdate` | `bool` | — | — | — |
| `added` | `Added` | `bool` | — | — | `idx_user_skill_states_added` |
| `liked` | `Liked` | `bool` | — | — | `idx_user_skill_states_liked` |
| `agent_mode` | `AgentMode` | `string` | `size:16` | — | — |
| `agent_use_count` | `AgentUseCount` | `int64` | — | — | — |
| `agent_last_used_at` | `AgentLastUsedAt` | `*time.Time` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_user_skill_state_user_skill`：唯一；列：`user_id`、`skill_id`。

## builtin_skill_tombstones

来源：`backend/internal/model/builtin_skill_tombstone.go:7-11`（结构体 `BuiltinSkillTombstone`），3 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `skill_id` | `SkillID` | `string` | `size:36` | 主键 | — |
| `deleted_by` | `DeletedBy` | `string` | `size:36` | — | — |
| `deleted_at` | `DeletedAt` | `time.Time` | — | — | — |

## skill_curation_settings

来源：`backend/internal/model/skill_curation.go:3-7`（结构体 `SkillCurationSetting`），3 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `int` | — | 主键 | — |
| `enabled` | `Enabled` | `bool` | — | — | — |
| `revision` | `Revision` | `int64` | — | — | — |

## skill_curation_categories

来源：`backend/internal/model/skill_curation.go:9-16`（结构体 `SkillCurationCategory`），6 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `root_tag` | `RootTag` | `string` | `size:36` | 非空 | `idx_curation_category_name`（唯一，复合） |
| `name` | `Name` | `string` | `size:64` | 非空 | — |
| `normalized_name` | `NormalizedName` | `string` | `size:128` | 非空 | `idx_curation_category_name`（唯一，复合） |
| `sort_order` | `SortOrder` | `int` | — | — | — |
| `enabled` | `Enabled` | `bool` | — | — | — |

索引明细：

- `idx_curation_category_name`：唯一；列：`root_tag`、`normalized_name`（同优先级，按字段声明顺序）。

## skill_curation_assignments

来源：`backend/internal/model/skill_curation.go:18-21`（结构体 `SkillCurationAssignment`），2 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `skill_id` | `SkillID` | `string` | `size:36` | 主键 | — |
| `category_id` | `CategoryID` | `string` | `size:36` | 主键 | `idx_skill_curation_assignments_category_id` |

## skill_curation_roots

来源：`backend/internal/model/skill_curation_roots.go:3-10`（结构体 `SkillCurationRoot`），6 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `name` | `Name` | `string` | `size:64` | 非空 | — |
| `normalized_name` | `NormalizedName` | `string` | `size:128` | 非空；唯一 | `idx_skill_curation_roots_normalized_name`（唯一） |
| `icon_key` | `IconKey` | `string` | `size:32` | — | — |
| `sort_order` | `SortOrder` | `int` | — | — | — |
| `enabled` | `Enabled` | `bool` | — | — | — |

## skill_curation_root_assignments

来源：`backend/internal/model/skill_curation_roots.go:12-15`（结构体 `SkillCurationRootAssignment`），2 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `skill_id` | `SkillID` | `string` | `size:36` | 主键 | — |
| `root_id` | `RootID` | `string` | `size:36` | 非空 | `idx_skill_curation_root_assignments_root_id` |

## 来源

- [1] [oss] ddcat-ai/open-ai-canvas（MIT）commit `037b58332f972d37f3d37f5ac29c629d664079d4` 的 `backend/internal/model/`：各表的「来源」行给出结构体所在的文件与行号。表名、列名、索引名的派生规则与「哪些字段会成列」的判断，移植自 GORM v1.31.2 的 `schema/naming.go`、`schema/field.go`、`schema/index.go` 和 jinzhu/inflection v1.0.0。
