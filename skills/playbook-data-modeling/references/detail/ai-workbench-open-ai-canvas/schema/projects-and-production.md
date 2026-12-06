# open-ai-canvas 表结构：项目与生产

> 表由 GORM AutoMigrate 按结构体创建，本文件逐列照录结构体定义，由 `scripts/extract/open-ai-canvas.mjs` 从源码提取，不做概括。 [1]

> 基线：ddcat-ai/open-ai-canvas @ 037b5833（MIT；本地完整克隆）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

本子域 13 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：GORM 的列名。没有 `column:` 标签时，由字段名按蛇形规则派生。
- **类型标签**：照录 `gorm` 标签里的 `type`、`size`、`precision`、`scale`；写「—」表示没有标签，数据库里的列类型由 GORM 按 Go 类型决定。
- **约束与默认值**：来自标签，以及 GORM 的两个隐含规则——名为 `ID` 的整数主键默认自增，名为 `CreatedAt` / `UpdatedAt` 的时间列由 GORM 自动写入。
- **索引**：名字来自 `index` / `uniqueIndex` 标签；没起名时 GORM 生成 `idx_<表名>_<列名>`。

## projects

来源：`backend/internal/model/models_project.go:211-228`（结构体 `Project`），16 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_projects_user_id` `idx_projects_user_name`（唯一，复合） |
| `name` | `Name` | `string` | `size:240` | — | `idx_projects_user_name`（唯一，复合） |
| `type` | `Type` | `string` | `size:32` | — | `idx_projects_type` |
| `aspect_ratio` | `AspectRatio` | `string` | `size:16` | — | — |
| `source_type` | `SourceType` | `string` | `size:32` | — | — |
| `description` | `Description` | `string` | `type:text` | — | — |
| `cover_resource_id` | `CoverResourceID` | `string` | `size:36` | — | `idx_projects_cover_resource_id` |
| `style_preset_id` | `StylePresetID` | `string` | `size:64` | — | — |
| `style_profile_json` | `StyleProfileJSON` | `string` | `type:text` | — | — |
| `default_image_model` | `DefaultImageModel` | `string` | `size:500` | — | — |
| `default_video_model` | `DefaultVideoModel` | `string` | `size:500` | — | — |
| `status` | `Status` | `ProjectStatus` | `size:24` | — | `idx_projects_status` |
| `revision` | `Revision` | `int64` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | `idx_projects_updated_at` |

索引明细：

- `idx_projects_user_name`：唯一；列：`user_id`、`name`。

## project_units

来源：`backend/internal/model/models_project.go:246-258`（结构体 `ProjectUnit`），11 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `project_id` | `ProjectID` | `string` | `size:36` | — | `idx_project_units_project_id` `idx_project_units_project_position`（复合） |
| `parent_id` | `ParentID` | `string` | `size:36` | — | `idx_project_units_parent_id` |
| `kind` | `Kind` | `ProjectUnitKind` | `size:24` | — | `idx_project_units_kind` |
| `title` | `Title` | `string` | `size:240` | — | — |
| `source_text` | `SourceText` | `string` | `type:text` | — | — |
| `word_count` | `WordCount` | `int` | — | — | — |
| `status` | `Status` | `ProjectUnitStatus` | `size:24` | — | `idx_project_units_status` |
| `position` | `Position` | `int` | — | — | `idx_project_units_project_position`（复合） |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_project_units_project_position`：列：`project_id`、`position`。

## style_profiles

来源：`backend/internal/model/models_project.go:231-244`（结构体 `StyleProfile`），12 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_style_profiles_user_id` `idx_style_profiles_user_updated`（复合） |
| `name` | `Name` | `string` | `size:160` | — | — |
| `description` | `Description` | `string` | `size:500` | — | — |
| `cover_url` | `CoverURL` | `string` | `type:text` | — | — |
| `tags_json` | `TagsJSON` | `string` | `type:text` | — | — |
| `profile_json` | `ProfileJSON` | `string` | `type:text` | — | — |
| `favorite` | `Favorite` | `bool` | — | — | `idx_style_profiles_favorite` |
| `last_used_at` | `LastUsedAt` | `*time.Time` | — | — | `idx_style_profiles_last_used_at` |
| `revision` | `Revision` | `int64` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | `idx_style_profiles_user_updated`（复合） |

索引明细：

- `idx_style_profiles_user_updated`：列：`user_id`、`updated_at`。

## canvas_unit_links

来源：`backend/internal/model/models_project.go:260-267`（结构体 `CanvasUnitLink`），6 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `project_id` | `ProjectID` | `string` | `size:36` | — | `idx_canvas_unit_links_project_id` `idx_canvas_unit_links_unique`（唯一，复合） `idx_canvas_unit_links_project_unit`（复合） |
| `canvas_id` | `CanvasID` | `string` | `size:80` | — | `idx_canvas_unit_links_unique`（唯一，复合） `idx_canvas_unit_links_canvas_id` |
| `unit_id` | `UnitID` | `string` | `size:36` | — | `idx_canvas_unit_links_unique`（唯一，复合） `idx_canvas_unit_links_project_unit`（复合） `idx_canvas_unit_links_unit_id` |
| `role` | `Role` | `string` | `size:32` | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |

索引明细：

- `idx_canvas_unit_links_unique`：唯一；列：`project_id`、`canvas_id`、`unit_id`。
- `idx_canvas_unit_links_project_unit`：列：`project_id`、`unit_id`。

## shots

来源：`backend/internal/model/models_project.go:269-281`（结构体 `Shot`），11 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `project_id` | `ProjectID` | `string` | `size:36` | — | `idx_shots_project_id` `idx_shots_project_unit_position`（复合） |
| `unit_id` | `UnitID` | `string` | `size:36` | — | `idx_shots_project_unit_position`（复合） `idx_shots_unit_id` |
| `current_revision_id` | `CurrentRevisionID` | `string` | `size:36` | — | `idx_shots_current_revision_id` |
| `title` | `Title` | `string` | `size:240` | — | — |
| `description` | `Description` | `string` | `type:text` | — | — |
| `position` | `Position` | `int` | — | — | `idx_shots_project_unit_position`（复合） |
| `duration_ms` | `DurationMs` | `int64` | — | — | — |
| `status` | `Status` | `string` | `size:24` | — | `idx_shots_status` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_shots_project_unit_position`：列：`project_id`、`unit_id`、`position`。

## shot_revisions

来源：`backend/internal/model/models_project.go:284-302`（结构体 `ShotRevision`），17 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `shot_id` | `ShotID` | `string` | `size:36` | — | `idx_shot_revisions_shot_id` `idx_shot_revisions_version`（唯一，复合） |
| `version` | `Version` | `int` | — | — | `idx_shot_revisions_version`（唯一，复合） |
| `plot_description` | `PlotDescription` | `string` | `type:text` | — | — |
| `action` | `Action` | `string` | `type:text` | — | — |
| `dialogue` | `Dialogue` | `string` | `type:text` | — | — |
| `shot_size` | `ShotSize` | `string` | `size:80` | — | — |
| `camera_angle` | `CameraAngle` | `string` | `size:80` | — | — |
| `camera_movement` | `CameraMovement` | `string` | `size:120` | — | — |
| `duration_ms` | `DurationMs` | `int64` | — | — | — |
| `image_prompt` | `ImagePrompt` | `string` | `type:text` | — | — |
| `video_prompt` | `VideoPrompt` | `string` | `type:text` | — | — |
| `negative_prompt` | `NegativePrompt` | `string` | `type:text` | — | — |
| `continuity_notes` | `ContinuityNotes` | `string` | `type:text` | — | — |
| `action_beats_json` | `ActionBeatsJSON` | `string` | `type:text` | — | — |
| `created_by` | `CreatedBy` | `string` | `size:36` | — | `idx_shot_revisions_created_by` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |

索引明细：

- `idx_shot_revisions_version`：唯一；列：`shot_id`、`version`。

## shot_artifacts

来源：`backend/internal/model/models_project.go:305-320`（结构体 `ShotArtifact`），14 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `project_id` | `ProjectID` | `string` | `size:36` | — | `idx_shot_artifacts_project_id` `idx_shot_artifacts_project_unit`（复合） |
| `unit_id` | `UnitID` | `string` | `size:36` | — | `idx_shot_artifacts_project_unit`（复合） `idx_shot_artifacts_unit_id` |
| `shot_id` | `ShotID` | `string` | `size:36` | — | `idx_shot_artifacts_shot_id` `idx_shot_artifacts_version`（唯一，复合） |
| `revision_id` | `RevisionID` | `string` | `size:36` | — | `idx_shot_artifacts_revision_id` |
| `task_id` | `TaskID` | `string` | `size:36` | — | `idx_shot_artifacts_task_id` |
| `type` | `Type` | `string` | `size:40` | — | `idx_shot_artifacts_version`（唯一，复合） `idx_shot_artifacts_type` |
| `version` | `Version` | `int` | — | — | `idx_shot_artifacts_version`（唯一，复合） |
| `resource_id` | `ResourceID` | `string` | `size:36` | — | `idx_shot_artifacts_resource_id` |
| `status` | `Status` | `string` | `size:24` | — | `idx_shot_artifacts_status` |
| `selected` | `Selected` | `bool` | — | — | `idx_shot_artifacts_selected` |
| `metadata_json` | `MetadataJSON` | `string` | `type:text` | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_shot_artifacts_project_unit`：列：`project_id`、`unit_id`。
- `idx_shot_artifacts_version`：唯一；列：`shot_id`、`type`、`version`。

## shot_asset_references

来源：`backend/internal/model/models_project.go:322-329`（结构体 `ShotAssetReference`），6 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `shot_id` | `ShotID` | `string` | `size:36` | — | `idx_shot_asset_references_shot_id` `idx_shot_asset_reference_unique`（唯一，复合） |
| `asset_version_id` | `AssetVersionID` | `string` | `size:36` | — | `idx_shot_asset_reference_unique`（唯一，复合） `idx_shot_asset_references_asset_version_id` |
| `role` | `Role` | `string` | `size:32` | — | `idx_shot_asset_reference_unique`（唯一，复合） `idx_shot_asset_references_role` |
| `status` | `Status` | `string` | `size:24` | — | `idx_shot_asset_references_status` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |

索引明细：

- `idx_shot_asset_reference_unique`：唯一；列：`shot_id`、`asset_version_id`、`role`。

## production_task_links

来源：`backend/internal/model/models_project.go:376-387`（结构体 `ProductionTaskLink`），10 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `task_id` | `TaskID` | `string` | `size:36` | — | `idx_production_task_links_task_id` `idx_production_task_context`（唯一，复合） |
| `project_id` | `ProjectID` | `string` | `size:36` | — | `idx_production_task_links_project_id` |
| `canvas_id` | `CanvasID` | `string` | `size:80` | — | `idx_production_task_links_canvas_id` |
| `unit_id` | `UnitID` | `string` | `size:36` | — | `idx_production_task_links_unit_id` |
| `shot_id` | `ShotID` | `string` | `size:36` | — | `idx_production_task_context`（唯一，复合） `idx_production_task_links_shot_id` |
| `workflow_step_id` | `WorkflowStepID` | `string` | `size:36` | — | `idx_production_task_links_workflow_step_id` |
| `artifact_type` | `ArtifactType` | `string` | `size:40` | — | `idx_production_task_context`（唯一，复合） `idx_production_task_links_artifact_type` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_production_task_context`：唯一；列：`task_id`、`shot_id`、`artifact_type`。

## workflow_template_versions

来源：`backend/internal/model/models_project.go:331-338`（结构体 `WorkflowTemplateVersion`），6 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `template_key` | `TemplateKey` | `string` | `size:80` | — | `idx_workflow_template_version`（唯一，复合） |
| `name` | `Name` | `string` | `size:160` | — | — |
| `version` | `Version` | `int` | — | — | `idx_workflow_template_version`（唯一，复合） |
| `definition_json` | `DefinitionJSON` | `string` | `type:text` | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |

索引明细：

- `idx_workflow_template_version`：唯一；列：`template_key`、`version`。

## workflow_instances

来源：`backend/internal/model/models_project.go:340-350`（结构体 `WorkflowInstance`），9 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `project_id` | `ProjectID` | `string` | `size:36` | — | `idx_workflow_instances_project_id` `idx_workflow_instance_scope`（唯一，复合） |
| `unit_id` | `UnitID` | `string` | `size:36` | — | `idx_workflow_instance_scope`（唯一，复合） `idx_workflow_instances_unit_id` |
| `template_version_id` | `TemplateVersionID` | `string` | `size:36` | — | `idx_workflow_instance_scope`（唯一，复合） `idx_workflow_instances_template_version_id` |
| `scope` | `Scope` | `string` | `size:24` | — | `idx_workflow_instances_scope` |
| `status` | `Status` | `WorkflowStatus` | `size:24` | — | `idx_workflow_instances_status` |
| `revision` | `Revision` | `int64` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_workflow_instance_scope`：唯一；列：`project_id`、`unit_id`、`template_version_id`。

## workflow_step_instances

来源：`backend/internal/model/models_project.go:352-366`（结构体 `WorkflowStepInstance`），13 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `workflow_instance_id` | `WorkflowInstanceID` | `string` | `size:36` | — | `idx_workflow_step_instances_workflow_instance_id` `idx_workflow_steps_instance_key`（唯一，复合） |
| `step_key` | `StepKey` | `string` | `size:80` | — | `idx_workflow_steps_instance_key`（唯一，复合） |
| `name` | `Name` | `string` | `size:160` | — | — |
| `position` | `Position` | `int` | — | — | — |
| `status` | `Status` | `WorkflowStepStatus` | `size:24` | — | `idx_workflow_step_instances_status` |
| `input_json` | `InputJSON` | `string` | `type:text` | — | — |
| `output_json` | `OutputJSON` | `string` | `type:text` | — | — |
| `error` | `Error` | `string` | `type:text` | — | — |
| `started_at` | `StartedAt` | `*time.Time` | — | — | — |
| `completed_at` | `CompletedAt` | `*time.Time` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_workflow_steps_instance_key`：唯一；列：`workflow_instance_id`、`step_key`。

## workflow_step_tasks

来源：`backend/internal/model/models_project.go:368-373`（结构体 `WorkflowStepTask`），4 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `workflow_step_id` | `WorkflowStepID` | `string` | `size:36` | — | `idx_workflow_step_tasks_workflow_step_id` `idx_workflow_step_tasks_unique`（唯一，复合） |
| `task_id` | `TaskID` | `string` | `size:36` | — | `idx_workflow_step_tasks_unique`（唯一，复合） `idx_workflow_step_tasks_task_id` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |

索引明细：

- `idx_workflow_step_tasks_unique`：唯一；列：`workflow_step_id`、`task_id`。

## 来源

- [1] [oss] ddcat-ai/open-ai-canvas（MIT）commit `037b58332f972d37f3d37f5ac29c629d664079d4` 的 `backend/internal/model/`：各表的「来源」行给出结构体所在的文件与行号。表名、列名、索引名的派生规则与「哪些字段会成列」的判断，移植自 GORM v1.31.2 的 `schema/naming.go`、`schema/field.go`、`schema/index.go` 和 jinzhu/inflection v1.0.0。
