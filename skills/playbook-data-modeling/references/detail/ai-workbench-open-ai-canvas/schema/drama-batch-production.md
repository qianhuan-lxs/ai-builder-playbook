# open-ai-canvas 表结构：短剧批产

> 表由 GORM AutoMigrate 按结构体创建，本文件逐列照录结构体定义，由 `scripts/extract/open-ai-canvas.mjs` 从源码提取，不做概括。 [1]

> 基线：ddcat-ai/open-ai-canvas @ 037b5833（MIT；本地完整克隆）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

本子域 8 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：GORM 的列名。没有 `column:` 标签时，由字段名按蛇形规则派生。
- **类型标签**：照录 `gorm` 标签里的 `type`、`size`、`precision`、`scale`；写「—」表示没有标签，数据库里的列类型由 GORM 按 Go 类型决定。
- **约束与默认值**：来自标签，以及 GORM 的两个隐含规则——名为 `ID` 的整数主键默认自增，名为 `CreatedAt` / `UpdatedAt` 的时间列由 GORM 自动写入。
- **索引**：名字来自 `index` / `uniqueIndex` 标签；没起名时 GORM 生成 `idx_<表名>_<列名>`。

## drama_productions

来源：`backend/internal/model/models_drama.go:66-87`（结构体 `DramaProduction`），18 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `project_id` | `ProjectID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_drama_productions_user_id` |
| `status` | `Status` | `string` | `size:24` | — | `idx_drama_productions_status` |
| `stage` | `Stage` | `string` | `size:24` | — | — |
| `settings_json` | `SettingsJSON` | `string` | `type:text` | — | — |
| `bible_json` | `BibleJSON` | `string` | `type:text` | — | — |
| `budget_microcredits` | `BudgetMicrocredits` | `int64` | — | — | — |
| `spent_microcredits` | `SpentMicrocredits` | `int64` | — | — | — |
| `plan_cursor` | `PlanCursor` | `int` | — | — | — |
| `plan_done` | `PlanDone` | `bool` | — | — | — |
| `sample_approved` | `SampleApproved` | `bool` | — | — | — |
| `assets_released` | `AssetsReleased` | `bool` | — | — | — |
| `pause_reason` | `PauseReason` | `string` | `size:500` | — | — |
| `draft_json` | `DraftJSON` | `string` | `type:text` | — | — |
| `revision` | `Revision` | `int64` | — | — | — |
| `last_tick_at` | `LastTickAt` | `*time.Time` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

## drama_settings_presets

来源：`backend/internal/model/models_drama.go:89-97`（结构体 `DramaSettingsPreset`），7 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | 非空 | `idx_drama_settings_presets_user_updated`（复合） `idx_drama_settings_presets_user_name`（唯一，复合） |
| `name` | `Name` | `string` | `size:80` | 非空 | `idx_drama_settings_presets_user_name`（唯一，复合） |
| `settings_json` | `SettingsJSON` | `string` | `type:text` | 非空 | — |
| `budget_microcredits` | `BudgetMicrocredits` | `int64` | — | 非空 | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | `idx_drama_settings_presets_user_updated`（复合） |

索引明细：

- `idx_drama_settings_presets_user_updated`：列：`user_id`、`updated_at`；`sort:desc`。
- `idx_drama_settings_presets_user_name`：唯一；列：`user_id`、`name`。

## drama_casts

来源：`backend/internal/model/models_drama.go:100-140`（结构体 `DramaCast`），31 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `revision` | `Revision` | `int64` | — | — | — |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `project_id` | `ProjectID` | `string` | `size:36` | — | `idx_drama_casts_project_id` `idx_drama_casts_project_kind`（复合） `idx_drama_cast_source`（唯一，复合，带条件） |
| `kind` | `Kind` | `string` | `size:16` | — | `idx_drama_casts_project_kind`（复合） |
| `category` | `Category` | `string` | `size:32` | — | — |
| `name` | `Name` | `string` | `size:120` | — | — |
| `aliases_json` | `AliasesJSON` | `string` | `type:text` | — | — |
| `role` | `Role` | `string` | `size:120` | — | — |
| `description` | `Description` | `string` | `type:text` | — | — |
| `appearance` | `Appearance` | `string` | `type:text` | — | — |
| `image_prompt` | `ImagePrompt` | `string` | `type:text` | — | — |
| `image_style_id` | `ImageStyleID` | `string` | `size:64` | — | — |
| `image_style_name` | `ImageStyleName` | `string` | `size:120` | — | — |
| `image_style_prompt` | `ImageStylePrompt` | `string` | `type:text` | — | — |
| `source_project_id` | `SourceProjectID` | `string` | `size:36` | — | — |
| `source_cast_id` | `SourceCastID` | `string` | `size:36` | — | `idx_drama_cast_source`（唯一，复合，带条件） |
| `voice_instructions` | `VoiceInstructions` | `string` | `type:text` | — | — |
| `voice_profile_id` | `VoiceProfileID` | `string` | `size:36` | — | — |
| `voice_sample_resource_id` | `VoiceSampleResourceID` | `string` | `size:36` | — | — |
| `parent_id` | `ParentID` | `string` | `size:36` | — | `idx_drama_casts_parent_id` |
| `look_name` | `LookName` | `string` | `size:60` | — | — |
| `look_from_chapter` | `LookFromChapter` | `int` | — | — | — |
| `look_to_chapter` | `LookToChapter` | `int` | — | — | — |
| `importance` | `Importance` | `int` | — | — | — |
| `image_resource_id` | `ImageResourceID` | `string` | `size:36` | — | — |
| `image_status` | `ImageStatus` | `string` | `size:16` | — | — |
| `image_version` | `ImageVersion` | `int` | — | — | — |
| `locked` | `Locked` | `bool` | — | — | — |
| `position` | `Position` | `int` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_drama_casts_project_kind`：列：`project_id`、`kind`。
- `idx_drama_cast_source`：唯一；列：`project_id`、`source_cast_id`；`where:source_cast_id <> ''`。

## drama_episodes

来源：`backend/internal/model/models_drama.go:142-171`（结构体 `DramaEpisode`），25 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `project_id` | `ProjectID` | `string` | `size:36` | — | `idx_drama_episodes_project_number`（唯一，复合） |
| `number` | `Number` | `int` | — | — | `idx_drama_episodes_project_number`（唯一，复合） |
| `title` | `Title` | `string` | `size:240` | — | — |
| `synopsis` | `Synopsis` | `string` | `type:text` | — | — |
| `hook` | `Hook` | `string` | `type:text` | — | — |
| `cliffhanger` | `Cliffhanger` | `string` | `type:text` | — | — |
| `chapter_ids_json` | `ChapterIDsJSON` | `string` | `type:text` | — | — |
| `source_windows_json` | `SourceWindowsJSON` | `string` | `type:text` | — | — |
| `source_format` | `SourceFormat` | `string` | `size:16` | — | — |
| `passthrough` | `Passthrough` | `bool` | — | — | — |
| `novel_dialogue_mode` | `NovelDialogueMode` | `string` | `size:16` | — | — |
| `stage` | `Stage` | `string` | `size:16` | — | `idx_drama_episodes_stage` |
| `error` | `Error` | `string` | `type:text` | — | — |
| `shot_count` | `ShotCount` | `int` | — | — | — |
| `duration_ms` | `DurationMs` | `int64` | — | — | — |
| `approved` | `Approved` | `bool` | — | — | — |
| `media_released` | `MediaReleased` | `bool` | — | — | — |
| `rewrite_review_required` | `RewriteReviewRequired` | `bool` | — | 非空；默认 `false` | — |
| `final_resource_id` | `FinalResourceID` | `string` | `size:36` | — | — |
| `final_stale` | `FinalStale` | `bool` | — | — | — |
| `subtitle_srt` | `SubtitleSRT` | `string` | `type:text` | — | — |
| `revision` | `Revision` | `int64` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_drama_episodes_project_number`：唯一；列：`project_id`、`number`。

## drama_shots

来源：`backend/internal/model/models_drama.go:179-211`（结构体 `DramaShot`），25 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `project_id` | `ProjectID` | `string` | `size:36` | — | `idx_drama_shots_project_id` |
| `episode_id` | `EpisodeID` | `string` | `size:36` | — | `idx_drama_shots_episode_position`（复合） |
| `position` | `Position` | `int` | — | — | `idx_drama_shots_episode_position`（复合） |
| `source_number` | `SourceNumber` | `string` | `type:text` | — | — |
| `delete_after` | `DeleteAfter` | `*time.Time` | — | — | `idx_drama_shots_delete_after` |
| `segment_index` | `SegmentIndex` | `int` | — | — | — |
| `segment_title` | `SegmentTitle` | `string` | `size:240` | — | — |
| `scene` | `Scene` | `string` | `size:240` | — | — |
| `scene_cast_id` | `SceneCastID` | `string` | `size:36` | — | — |
| `cast_ids_json` | `CastIDsJSON` | `string` | `type:text` | — | — |
| `prop_ids_json` | `PropIDsJSON` | `string` | `type:text` | — | — |
| `look_cast_ids_json` | `LookCastIDsJSON` | `string` | `type:text` | — | — |
| `speaker` | `Speaker` | `string` | `size:120` | — | — |
| `dialogue` | `Dialogue` | `string` | `type:text` | — | — |
| `action` | `Action` | `string` | `type:text` | — | — |
| `shot_size` | `ShotSize` | `string` | `size:40` | — | — |
| `camera` | `Camera` | `string` | `size:80` | — | — |
| `transition` | `Transition` | `string` | `size:16` | — | — |
| `duration_ms` | `DurationMs` | `int64` | — | — | — |
| `image_prompt` | `ImagePrompt` | `string` | `type:text` | — | — |
| `video_prompt` | `VideoPrompt` | `string` | `type:text` | — | — |
| `source_quote` | `SourceQuote` | `string` | `type:text` | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_drama_shots_episode_position`：列：`episode_id`、`position`。

## drama_segments

来源：`backend/internal/model/models_drama.go:219-251`（结构体 `DramaSegment`），24 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `prompt_content_duration_ms` | `PromptContentDurationMs` | `int64` | — | — | — |
| `video_content_duration_ms` | `VideoContentDurationMs` | `int64` | — | — | — |
| `prompt_seconds` | `PromptSeconds` | `int` | — | — | — |
| `revision` | `Revision` | `int64` | — | — | — |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `project_id` | `ProjectID` | `string` | `size:36` | — | `idx_drama_segments_project_id` |
| `episode_id` | `EpisodeID` | `string` | `size:36` | — | `idx_drama_segments_episode_index`（唯一，复合） |
| `segment_index` | `SegmentIndex` | `int` | — | — | `idx_drama_segments_episode_index`（唯一，复合） |
| `video_prompt` | `VideoPrompt` | `string` | `type:text` | — | — |
| `prompt_status` | `PromptStatus` | `string` | `size:16` | — | `idx_drama_segments_prompt_status` |
| `prompt_error` | `PromptError` | `string` | `type:text` | — | — |
| `video_prompt_override` | `VideoPromptOverride` | `string` | `type:text` | — | — |
| `video_model_json` | `VideoModelJSON` | `string` | `type:text` | — | — |
| `reference_cast_ids_json` | `ReferenceCastIDsJSON` | `string` | `type:text` | — | — |
| `reference_images_json` | `ReferenceImagesJSON` | `string` | `type:text` | — | — |
| `reference_order_json` | `ReferenceOrderJSON` | `string` | `type:text` | — | — |
| `audio_cast_ids_json` | `AudioCastIDsJSON` | `string` | `type:text` | — | — |
| `video_status` | `VideoStatus` | `string` | `size:16` | — | — |
| `video_resource_id` | `VideoResourceID` | `string` | `size:36` | — | — |
| `tail_frame_resource_id` | `TailFrameResourceID` | `string` | `size:36` | — | — |
| `video_seconds` | `VideoSeconds` | `int` | — | — | — |
| `video_error` | `VideoError` | `string` | `type:text` | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_drama_segments_episode_index`：唯一；列：`episode_id`、`segment_index`。

## drama_takes

来源：`backend/internal/model/models_drama.go:259-271`（结构体 `DramaTake`），11 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `project_id` | `ProjectID` | `string` | `size:36` | — | `idx_drama_takes_project_id` |
| `owner_id` | `OwnerID` | `string` | `size:36` | — | `idx_drama_takes_owner_kind`（复合） |
| `kind` | `Kind` | `string` | `size:16` | — | `idx_drama_takes_owner_kind`（复合） |
| `version` | `Version` | `int` | — | — | — |
| `resource_id` | `ResourceID` | `string` | `size:36` | — | — |
| `task_id` | `TaskID` | `string` | `size:36` | — | — |
| `prompt` | `Prompt` | `string` | `type:text` | — | — |
| `duration_ms` | `DurationMs` | `int64` | — | — | — |
| `content_duration_ms` | `ContentDurationMs` | `int64` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |

索引明细：

- `idx_drama_takes_owner_kind`：列：`owner_id`、`kind`。

## drama_jobs

来源：`backend/internal/model/models_drama.go:274-299`（结构体 `DramaJob`），23 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `project_id` | `ProjectID` | `string` | `size:36` | — | `idx_drama_jobs_project_status`（复合） |
| `status` | `Status` | `string` | `size:16` | — | `idx_drama_jobs_project_status`（复合） |
| `kind` | `Kind` | `string` | `size:16` | — | — |
| `episode_id` | `EpisodeID` | `string` | `size:36` | — | `idx_drama_jobs_episode_id` |
| `shot_id` | `ShotID` | `string` | `size:36` | — | `idx_drama_jobs_shot_id` |
| `cast_id` | `CastID` | `string` | `size:36` | — | — |
| `task_id` | `TaskID` | `string` | `size:36` | — | `idx_drama_jobs_task_id` |
| `priority` | `Priority` | `int` | — | — | — |
| `attempt` | `Attempt` | `int` | — | — | — |
| `auto_retry` | `AutoRetry` | `int` | — | — | — |
| `retry_limit` | `RetryLimit` | `int` | — | — | — |
| `next_retry_at` | `NextRetryAt` | `*time.Time` | — | — | — |
| `label` | `Label` | `string` | `size:240` | — | — |
| `payload_json` | `PayloadJSON` | `string` | `type:text` | — | — |
| `run_while_paused` | `RunWhilePaused` | `bool` | — | 非空；默认 `false` | — |
| `attempts_json` | `AttemptsJSON` | `string` | `type:text` | — | — |
| `error` | `Error` | `string` | `type:text` | — | — |
| `cost_microcredits` | `CostMicrocredits` | `int64` | — | — | — |
| `started_at` | `StartedAt` | `*time.Time` | — | — | — |
| `finished_at` | `FinishedAt` | `*time.Time` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_drama_jobs_project_status`：列：`project_id`、`status`。

## 来源

- [1] [oss] ddcat-ai/open-ai-canvas（MIT）commit `037b58332f972d37f3d37f5ac29c629d664079d4` 的 `backend/internal/model/`：各表的「来源」行给出结构体所在的文件与行号。表名、列名、索引名的派生规则与「哪些字段会成列」的判断，移植自 GORM v1.31.2 的 `schema/naming.go`、`schema/field.go`、`schema/index.go` 和 jinzhu/inflection v1.0.0。
