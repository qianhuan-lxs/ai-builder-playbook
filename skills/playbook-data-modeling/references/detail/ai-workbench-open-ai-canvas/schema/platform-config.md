# open-ai-canvas 表结构：平台配置与公告

> 表由 GORM AutoMigrate 按结构体创建，本文件逐列照录结构体定义，由 `scripts/extract/open-ai-canvas.mjs` 从源码提取，不做概括。 [1]

> 基线：ddcat-ai/open-ai-canvas @ 037b5833（MIT；本地完整克隆）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

本子域 11 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：GORM 的列名。没有 `column:` 标签时，由字段名按蛇形规则派生。
- **类型标签**：照录 `gorm` 标签里的 `type`、`size`、`precision`、`scale`；写「—」表示没有标签，数据库里的列类型由 GORM 按 Go 类型决定。
- **约束与默认值**：来自标签，以及 GORM 的两个隐含规则——名为 `ID` 的整数主键默认自增，名为 `CreatedAt` / `UpdatedAt` 的时间列由 GORM 自动写入。
- **索引**：名字来自 `index` / `uniqueIndex` 标签；没起名时 GORM 生成 `idx_<表名>_<列名>`。

## system_settings

来源：`backend/internal/model/models_platform.go:21-27`（结构体 `SystemSetting`），5 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `key` | `Key` | `string` | `size:80` | 主键 | — |
| `value_json` | `ValueJSON` | `string` | `type:text` | — | — |
| `updated_by` | `UpdatedBy` | `string` | `size:36` | — | `idx_system_settings_updated_by` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

## announcements

来源：`backend/internal/model/models_project.go:437-451`（结构体 `Announcement`），12 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `title` | `Title` | `string` | `size:120` | — | — |
| `content` | `Content` | `string` | `type:text` | — | — |
| `image_resource_id` | `ImageResourceID` | `string` | `size:36` | — | `idx_announcements_image_resource_id` |
| `level` | `Level` | `AnnouncementLevel` | `size:24` | — | `idx_announcements_level` |
| `pinned` | `Pinned` | `bool` | — | — | `idx_announcements_pinned` |
| `status` | `Status` | `AnnouncementStatus` | `size:24` | — | `idx_announcements_status` `idx_announcements_status_published`（复合） |
| `created_by` | `CreatedBy` | `string` | `size:36` | — | `idx_announcements_created_by` |
| `published_at` | `PublishedAt` | `time.Time` | — | — | `idx_announcements_status_published`（复合） |
| `closed_at` | `ClosedAt` | `*time.Time` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_announcements_status_published`：列：`status`、`published_at`。

## announcement_image_drafts

来源：`backend/internal/model/models_project.go:91-95`（结构体 `AnnouncementImageDraft`），3 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `resource_id` | `ResourceID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_announcement_image_drafts_user_id` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | `idx_announcement_image_drafts_created_at` |

## user_announcement_reads

来源：`backend/internal/model/models_project.go:453-458`（结构体 `UserAnnouncementRead`），4 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_user_announcement_reads_user_id` `idx_user_announcement_read`（唯一，复合） |
| `announcement_id` | `AnnouncementID` | `string` | `size:36` | — | `idx_user_announcement_read`（唯一，复合） `idx_user_announcement_reads_announcement_id` |
| `read_at` | `ReadAt` | `time.Time` | — | — | — |

索引明细：

- `idx_user_announcement_read`：唯一；列：`user_id`、`announcement_id`。

## banner_announcements

来源：`backend/internal/model/models_project.go:470-486`（结构体 `BannerAnnouncement`），12 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `title` | `Title` | `string` | `size:120` | — | — |
| `title_runs` | `TitleRunsJSON` | `string` | `type:text` | — | — |
| `notice_type` | `NoticeType` | `string` | `size:24` | — | — |
| `link` | `Link` | `string` | `size:500` | — | — |
| `status` | `Status` | `string` | `size:24` | — | `idx_banner_announcements_status` |
| `sort_order` | `SortOrder` | `int` | — | — | `idx_banner_announcements_sort_order` |
| `starts_at` | `StartsAt` | `*time.Time` | — | — | `idx_banner_announcements_starts_at` |
| `ends_at` | `EndsAt` | `*time.Time` | — | — | `idx_banner_announcements_ends_at` |
| `created_by` | `CreatedBy` | `string` | `size:36` | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

## prompt_templates

来源：`backend/internal/model/models_project.go:412-423`（结构体 `PromptTemplate`），10 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `operation` | `Operation` | `string` | `size:64` | — | `idx_prompt_templates_operation` `idx_prompt_template_operation_version`（唯一，复合） |
| `name` | `Name` | `string` | `size:120` | — | — |
| `version` | `Version` | `int` | — | — | `idx_prompt_template_operation_version`（唯一，复合） |
| `content` | `Content` | `string` | `type:text` | — | — |
| `output_type` | `OutputType` | `string` | `size:24` | — | — |
| `enabled` | `Enabled` | `bool` | — | — | `idx_prompt_templates_enabled` `idx_prompt_template_active` |
| `created_by` | `CreatedBy` | `string` | `size:36` | — | `idx_prompt_templates_created_by` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_prompt_template_operation_version`：唯一；列：`operation`、`version`。

## user_prompt_customizations

来源：`backend/internal/model/models_project.go:426-435`（结构体 `UserPromptCustomization`），8 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_user_prompt_customizations_user_id` `idx_user_prompt_operation`（唯一，复合） |
| `operation` | `Operation` | `string` | `size:64` | — | `idx_user_prompt_operation`（唯一，复合） `idx_user_prompt_customizations_operation` |
| `mode` | `Mode` | `string` | `size:24` | — | — |
| `content` | `Content` | `string` | `type:text` | — | — |
| `base_template_id` | `BaseTemplateID` | `string` | `size:36` | — | `idx_user_prompt_customizations_base_template_id` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_user_prompt_operation`：唯一；列：`user_id`、`operation`。

## workbench_tools

来源：`backend/internal/model/models_workbench.go:11-29`（结构体 `WorkbenchTool`），17 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `kind` | `Kind` | `string` | `size:16` | — | `idx_workbench_tools_kind_enabled_sort`（复合） |
| `category_id` | `CategoryID` | `string` | `size:64` | — | `idx_workbench_tools_category_id` |
| `name` | `Name` | `string` | `size:120` | 非空 | — |
| `subtitle` | `Subtitle` | `string` | `size:240` | — | — |
| `description` | `Description` | `string` | `type:text` | — | — |
| `icon_resource_id` | `IconResourceID` | `string` | `size:36` | — | — |
| `cover_resource_id` | `CoverResourceID` | `string` | `size:36` | — | — |
| `sort_order` | `SortOrder` | `int` | — | 非空；默认 `0` | `idx_workbench_tools_kind_enabled_sort`（复合） |
| `capability_json` | `CapabilityJSON` | `string` | `type:text` | — | — |
| `guide_json` | `GuideJSON` | `string` | `type:text` | — | — |
| `enabled` | `Enabled` | `bool` | — | — | `idx_workbench_tools_kind_enabled_sort`（复合） |
| `version` | `Version` | `int` | — | 非空；默认 `1` | — |
| `created_by` | `CreatedBy` | `string` | `size:36` | — | `idx_workbench_tools_created_by` |
| `updated_by` | `UpdatedBy` | `string` | `size:36` | — | `idx_workbench_tools_updated_by` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_workbench_tools_kind_enabled_sort`：列：`kind`、`enabled`、`sort_order`。

## workbench_presets

来源：`backend/internal/model/models_workbench.go:32-46`（结构体 `WorkbenchPreset`），13 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `tool_id` | `ToolID` | `string` | `size:36` | — | `idx_workbench_presets_tool_enabled_sort`（复合） |
| `name` | `Name` | `string` | `size:120` | 非空 | — |
| `summary` | `Summary` | `string` | `size:500` | — | — |
| `prompt_template` | `PromptTemplate` | `string` | `type:text` | — | — |
| `default_params_json` | `DefaultParamsJSON` | `string` | `type:text` | — | — |
| `sort_order` | `SortOrder` | `int` | — | 非空；默认 `0` | `idx_workbench_presets_tool_enabled_sort`（复合） |
| `enabled` | `Enabled` | `bool` | — | — | `idx_workbench_presets_tool_enabled_sort`（复合） |
| `version` | `Version` | `int` | — | 非空；默认 `1` | — |
| `created_by` | `CreatedBy` | `string` | `size:36` | — | `idx_workbench_presets_created_by` |
| `updated_by` | `UpdatedBy` | `string` | `size:36` | — | `idx_workbench_presets_updated_by` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_workbench_presets_tool_enabled_sort`：列：`tool_id`、`enabled`、`sort_order`。

## tools

来源：`backend/internal/model/models_platform.go:262-281`（结构体 `Tool`），18 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `int64` | — | 主键；自增 | — |
| `type` | `Type` | `string` | `size:24` | — | `idx_tools_type` |
| `label_en` | `LabelEn` | `string` | `size:120` | — | `idx_tools_label_en` |
| `label` | `Label` | `string` | `size:120` | — | — |
| `desc` | `Desc` | `string` | `size:500` | — | — |
| `tag` | `Tag` | `string` | `size:64` | — | `idx_tools_tag` |
| `cover` | `Cover` | `string` | `size:500` | — | — |
| `extra_info_json` | `ExtraInfoJSON` | `string` | `type:text` | — | — |
| `prompt` | `Prompt` | `string` | `type:text` | — | — |
| `ratio` | `Ratio` | `string` | `size:32` | — | — |
| `media_url` | `MediaURL` | `string` | `size:500` | — | — |
| `owner_id` | `OwnerID` | `string` | `size:36` | — | `idx_tools_owner_id` |
| `source` | `Source` | `string` | `size:16` | — | `idx_tools_source` |
| `enabled` | `Enabled` | `bool` | — | — | `idx_tools_enabled` |
| `visibility` | `Visibility` | `string` | `size:16` | — | `idx_tools_visibility` |
| `sort_weight` | `SortWeight` | `int` | — | — | `idx_tools_sort_weight` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | `idx_tools_created_at` |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | `idx_tools_updated_at` |

## tool_favorites

来源：`backend/internal/model/models_platform.go:284-289`（结构体 `ToolFavorite`），4 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `int64` | — | 主键；自增 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_tool_favorites_user_id` `idx_tool_favorite_user_tool`（唯一，复合） |
| `tool_id` | `ToolID` | `int64` | — | — | `idx_tool_favorite_user_tool`（唯一，复合） `idx_tool_favorites_tool_id` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | `idx_tool_favorites_created_at` |

索引明细：

- `idx_tool_favorite_user_tool`：唯一；列：`user_id`、`tool_id`。

## 来源

- [1] [oss] ddcat-ai/open-ai-canvas（MIT）commit `037b58332f972d37f3d37f5ac29c629d664079d4` 的 `backend/internal/model/`：各表的「来源」行给出结构体所在的文件与行号。表名、列名、索引名的派生规则与「哪些字段会成列」的判断，移植自 GORM v1.31.2 的 `schema/naming.go`、`schema/field.go`、`schema/index.go` 和 jinzhu/inflection v1.0.0。
