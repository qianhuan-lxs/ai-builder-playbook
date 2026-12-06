# open-ai-canvas 表结构：Agent 运行时与记忆

> 表由 GORM AutoMigrate 按结构体创建，本文件逐列照录结构体定义，由 `scripts/extract/open-ai-canvas.mjs` 从源码提取，不做概括。 [1]

> 基线：ddcat-ai/open-ai-canvas @ 037b5833（MIT；本地完整克隆）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

本子域 16 张表。读法与取舍见 [agent-runtime](../agent-runtime.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：GORM 的列名。没有 `column:` 标签时，由字段名按蛇形规则派生。
- **类型标签**：照录 `gorm` 标签里的 `type`、`size`、`precision`、`scale`；写「—」表示没有标签，数据库里的列类型由 GORM 按 Go 类型决定。
- **约束与默认值**：来自标签，以及 GORM 的两个隐含规则——名为 `ID` 的整数主键默认自增，名为 `CreatedAt` / `UpdatedAt` 的时间列由 GORM 自动写入。
- **索引**：名字来自 `index` / `uniqueIndex` 标签；没起名时 GORM 生成 `idx_<表名>_<列名>`。

## cloud_agent_executions

来源：`backend/internal/model/cloud_agent.go:6-30`（结构体 `CloudAgentExecution`），20 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:80` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_cloud_agent_executions_user_id` |
| `status` | `Status` | `string` | `size:32` | — | `idx_cloud_agent_executions_status` |
| `revision` | `Revision` | `int64` | — | — | — |
| `checkpoint_version` | `CheckpointVersion` | `int` | — | 非空；默认 `0` | — |
| `conversation_id` | `ConversationID` | `string` | `size:80` | — | `idx_cloud_agent_executions_conversation_id` |
| `parent_id` | `ParentID` | `string` | `size:80` | — | `idx_cloud_agent_executions_parent_id` |
| `title` | `Title` | `string` | `size:240` | — | — |
| `event_count` | `EventCount` | `int` | — | — | — |
| `message_count` | `MessageCount` | `int` | — | — | — |
| `canvas_id` | `CanvasID` | `string` | `size:80` | — | — |
| `active_task_id` | `ActiveTaskID` | `string` | `size:80` | — | — |
| `media_task_id` | `MediaTaskID` | `string` | `size:80` | — | — |
| `cleanup_pending` | `CleanupPending` | `bool` | — | 非空；默认 `false` | `idx_cloud_agent_executions_cleanup_pending` |
| `history_compacted` | `HistoryCompacted` | `bool` | — | 非空；默认 `false` | `idx_cloud_agent_executions_history_compacted` |
| `compacted_at` | `CompactedAt` | `*time.Time` | — | — | — |
| `failure_message` | `FailureMessage` | `string` | `size:1000` | — | — |
| `state_json` | `StateJSON` | `string` | `type:text` | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

关联字段（不建列）：

- `Journal []CloudAgentEventRecord`：`gorm:"foreignKey:RunID;references:ID"`
- `Transcript []CloudAgentMessageRecord`：`gorm:"foreignKey:RunID;references:ID"`

## cloud_agent_history_archives

来源：`backend/internal/model/cloud_agent.go:35-42`（结构体 `CloudAgentHistoryArchive`），6 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `run_id` | `RunID` | `string` | `size:80` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | 非空 | `idx_cloud_agent_history_archives_user_id` |
| `original_bytes` | `OriginalBytes` | `int64` | — | 非空；默认 `0` | — |
| `compressed_bytes` | `CompressedBytes` | `int64` | — | 非空；默认 `0` | — |
| `payload_gz_ip` | `PayloadGZIP` | `[]byte` | — | 非空 | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |

## cloud_agent_pi_sessions

来源：`backend/internal/model/cloud_agent.go:47-53`（结构体 `CloudAgentPiSession`），5 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `run_id` | `RunID` | `string` | `size:80` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | 非空 | `idx_cloud_agent_pi_sessions_user_id` |
| `session_jsonl` | `SessionJSONL` | `string` | `type:text` | 非空 | — |
| `revision` | `Revision` | `int64` | — | 非空；默认 `1` | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

## cloud_agent_event_records

来源：`backend/internal/model/cloud_agent.go:56-62`（结构体 `CloudAgentEventRecord`），5 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `run_id` | `RunID` | `string` | `size:80` | 主键 | — |
| `sequence` | `Sequence` | `int` | — | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_cloud_agent_event_records_user_id` |
| `event_json` | `EventJSON` | `string` | `type:text` | 非空 | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |

## cloud_agent_message_records

来源：`backend/internal/model/cloud_agent.go:66-72`（结构体 `CloudAgentMessageRecord`），5 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `run_id` | `RunID` | `string` | `size:80` | 主键 | — |
| `kind` | `Kind` | `string` | `size:24` | 主键 | — |
| `sequence` | `Sequence` | `int` | — | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_cloud_agent_message_records_user_id` |
| `message_json` | `MessageJSON` | `string` | `type:text` | 非空 | — |

## cloud_agent_canvas_mutations

来源：`backend/internal/model/cloud_agent.go:77-91`（结构体 `CloudAgentCanvasMutation`），13 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:80` | 主键 | — |
| `run_id` | `RunID` | `string` | `size:80` | — | `idx_cloud_agent_canvas_mutations_run_id` |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_cloud_agent_canvas_mutations_user_id` |
| `canvas_id` | `CanvasID` | `string` | `size:80` | — | `idx_cloud_agent_canvas_mutations_canvas_id` |
| `step_id` | `StepID` | `string` | `size:160` | — | `idx_cloud_agent_canvas_mutations_step_id` |
| `operation` | `Operation` | `string` | `size:64` | — | — |
| `before_snapshot_hash` | `BeforeSnapshotHash` | `string` | `size:64` | — | — |
| `after_snapshot_hash` | `AfterSnapshotHash` | `string` | `size:64` | — | — |
| `before_json` | `BeforeJSON` | `string` | `type:text` | — | — |
| `has_submitted_task` | `HasSubmittedTask` | `bool` | — | — | — |
| `status` | `Status` | `string` | `size:24` | — | `idx_cloud_agent_canvas_mutations_status` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | `idx_cloud_agent_canvas_mutations_created_at` |
| `undone_at` | `UndoneAt` | `*time.Time` | — | — | — |

## cloud_agent_resource_leases

来源：`backend/internal/model/cloud_agent_resource_lease.go:7-13`（结构体 `CloudAgentResourceLease`），5 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `user_id` | `UserID` | `string` | `size:36` | 主键 | — |
| `run_id` | `RunID` | `string` | `size:80` | — | `idx_cloud_agent_resource_leases_run_id` |
| `owner_id` | `OwnerID` | `string` | `size:160` | 主键 | — |
| `resource_id` | `ResourceID` | `string` | `size:36` | 主键 | `idx_cloud_agent_resource_leases_resource_id` |
| `expires_at` | `ExpiresAt` | `time.Time` | — | — | `idx_cloud_agent_resource_leases_expires_at` |

## cloud_agent_gemini_caches

来源：`backend/internal/model/cloud_agent_gemini_cache.go:8-19`（结构体 `CloudAgentGeminiCache`），10 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:80` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | 非空 | `idx_cloud_agent_gemini_caches_user_id` `idx_cloud_agent_gemini_cache_user_key`（唯一，复合） |
| `cache_key` | `CacheKey` | `string` | `size:64` | 非空 | `idx_cloud_agent_gemini_cache_user_key`（唯一，复合） |
| `base_url` | `BaseURL` | `string` | `size:500` | 非空 | — |
| `model` | `Model` | `string` | `size:200` | 非空 | — |
| `credential_hash` | `CredentialHash` | `string` | `size:64` | 非空 | — |
| `resource_name` | `ResourceName` | `string` | `size:300` | 非空 | — |
| `expire_time` | `ExpireTime` | `time.Time` | — | 非空 | `idx_cloud_agent_gemini_caches_expire_time` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_cloud_agent_gemini_cache_user_key`：唯一；列：`user_id`、`cache_key`（同优先级，按字段声明顺序）。

## agent_storage_usages

来源：`backend/internal/model/agent_storage_usage.go:46-50`（结构体 `AgentStorageUsage`），3 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `user_id` | `UserID` | `string` | `size:36` | 主键 | — |
| `stored_bytes` | `StoredBytes` | `int64` | — | 非空；默认 `0` | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

## agent_profiles

来源：`backend/internal/model/models_agent_profile.go:13-24`（结构体 `AgentProfile`），10 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_agent_profiles_scope`（唯一，复合） `idx_agent_profiles_user_id` |
| `scope` | `Scope` | `string` | `size:16` | — | `idx_agent_profiles_scope`（唯一，复合） |
| `project_id` | `ProjectID` | `string` | `size:36` | — | `idx_agent_profiles_scope`（唯一，复合） |
| `canvas_id` | `CanvasID` | `string` | `size:80` | — | `idx_agent_profiles_scope`（唯一，复合） |
| `content` | `Content` | `string` | `type:text` | — | — |
| `revision` | `Revision` | `int64` | — | — | — |
| `hash` | `Hash` | `string` | `size:64` | — | `idx_agent_profiles_hash` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_agent_profiles_scope`：唯一；列：`user_id`、`scope`、`project_id`、`canvas_id`。

## agent_lessons

来源：`backend/internal/model/models_agent_lesson.go:20-37`（结构体 `AgentLesson`），16 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `topic` | `Topic` | `string` | `size:120` | — | `idx_agent_lessons_topic` |
| `category` | `Category` | `string` | `size:32` | — | `idx_agent_lessons_category` |
| `situation` | `Situation` | `string` | `type:text` | — | — |
| `lesson` | `Lesson` | `string` | `type:text` | — | — |
| `source` | `Source` | `string` | `size:200` | — | — |
| `steps_json` | `StepsJSON` | `string` | `type:text` | — | — |
| `origin_run_id` | `OriginRunID` | `string` | `size:80` | — | `idx_agent_lessons_origin_run_id` |
| `evidence_json` | `EvidenceJSON` | `string` | `type:text` | — | — |
| `status` | `Status` | `string` | `size:16` | — | `idx_agent_lessons_author_status`（复合） `idx_agent_lessons_status` |
| `author_user_id` | `AuthorUserID` | `string` | `size:36` | — | `idx_agent_lessons_author_status`（复合） `idx_agent_lessons_author_user_id` |
| `hits` | `Hits` | `int64` | — | — | — |
| `injected` | `Injected` | `int64` | — | — | — |
| `last_verified_at` | `LastVerifiedAt` | `*time.Time` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_agent_lessons_author_status`：列：`author_user_id`、`status`。

## agent_memory_settings

来源：`backend/internal/model/models_agent_memory_setting.go:23-40`（结构体 `AgentMemorySetting`），16 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `user_id` | `UserID` | `string` | `size:36` | 主键 | — |
| `compact_interval` | `CompactInterval` | `string` | `size:16` | — | `idx_agent_memory_settings_compact_interval` |
| `logical_model_id` | `LogicalModelID` | `string` | `size:36` | — | — |
| `channel_id` | `ChannelID` | `string` | `size:36` | — | — |
| `channel_model_key` | `ChannelModelKey` | `string` | `size:160` | — | — |
| `model` | `Model` | `string` | `size:240` | — | — |
| `last_compact_at` | `LastCompactAt` | `*time.Time` | — | — | — |
| `compact_started_at` | `CompactStartedAt` | `*time.Time` | — | — | — |
| `compact_task_id` | `CompactTaskID` | `string` | `size:36` | — | `idx_agent_memory_settings_compact_task_id` |
| `compact_proposal_id` | `CompactProposalID` | `string` | `size:36` | — | `idx_agent_memory_settings_compact_proposal_id` |
| `compact_cursor` | `CompactCursor` | `string` | `size:36` | — | — |
| `last_status` | `LastStatus` | `string` | `size:16` | — | `idx_agent_memory_settings_last_status` |
| `last_summary_json` | `LastSummaryJSON` | `string` | `type:text` | — | — |
| `last_error` | `LastError` | `string` | `type:text` | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

## agent_memory_proposals

来源：`backend/internal/model/models_agent_memory_proposal.go:21-33`（结构体 `AgentMemoryProposal`），11 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | 非空 | `idx_memory_proposal_owner_created`（复合） |
| `task_id` | `TaskID` | `string` | `size:36` | — | `idx_agent_memory_proposals_task_id` |
| `status` | `Status` | `string` | `size:16` | 非空 | `idx_agent_memory_proposals_status` |
| `version` | `Version` | `int64` | — | 非空 | — |
| `input_json` | `InputJSON` | `string` | `type:text` | 非空 | — |
| `changes_json` | `ChangesJSON` | `string` | `type:text` | 非空 | — |
| `summary_json` | `SummaryJSON` | `string` | `type:text` | 非空 | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | `idx_memory_proposal_owner_created`（复合） |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |
| `decided_at` | `DecidedAt` | `*time.Time` | — | — | — |

索引明细：

- `idx_memory_proposal_owner_created`：列：`user_id`、`created_at`。

## agent_memory_revisions

来源：`backend/internal/model/models_agent_memory_proposal.go:37-46`（结构体 `AgentMemoryRevision`），8 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | 非空 | `idx_memory_revision_owner_created`（复合） |
| `proposal_id` | `ProposalID` | `string` | `size:36` | 非空；唯一 | `idx_agent_memory_revisions_proposal_id`（唯一） |
| `version` | `Version` | `int64` | — | 非空 | — |
| `before_json` | `BeforeJSON` | `string` | `type:text` | 非空 | — |
| `after_json` | `AfterJSON` | `string` | `type:text` | 非空 | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | `idx_memory_revision_owner_created`（复合） |
| `restored_at` | `RestoredAt` | `*time.Time` | — | — | — |

索引明细：

- `idx_memory_revision_owner_created`：列：`user_id`、`created_at`。

## agent_memory_documents

来源：`backend/internal/model/models_agent_memory_document.go:40-52`（结构体 `AgentMemoryDocument`），10 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `user_id` | `UserID` | `string` | `size:36` | 主键 | — |
| `entries_json` | `EntriesJSON` | `string` | `type:text` | — | — |
| `next_entry_seq` | `NextEntrySeq` | `int64` | — | — | — |
| `revision` | `Revision` | `int64` | — | — | — |
| `hash` | `Hash` | `string` | `size:64` | — | — |
| `char_count` | `CharCount` | `int` | — | — | — |
| `mode` | `Mode` | `string` | `size:16` | — | — |
| `capacity` | `Capacity` | `int` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | `idx_agent_memory_documents_updated_at` |

## agent_memory_document_revisions

来源：`backend/internal/model/models_agent_memory_document.go:55-72`（结构体 `AgentMemoryDocumentRevision`），15 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_agent_memory_doc_revisions_owner`（复合） |
| `base_revision` | `BaseRevision` | `int64` | — | — | — |
| `revision` | `Revision` | `int64` | — | — | — |
| `actor` | `Actor` | `string` | `size:16` | — | — |
| `run_id` | `RunID` | `string` | `size:80` | — | `idx_agent_memory_document_revisions_run_id` |
| `call_id` | `CallID` | `string` | `size:120` | — | `idx_agent_memory_document_revisions_call_id` |
| `status` | `Status` | `string` | `size:16` | — | `idx_agent_memory_document_revisions_status` |
| `summary` | `Summary` | `string` | `size:500` | — | — |
| `ops_json` | `OpsJSON` | `string` | `type:text` | — | — |
| `before_json` | `BeforeJSON` | `string` | `type:text` | — | — |
| `after_json` | `AfterJSON` | `string` | `type:text` | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | `idx_agent_memory_doc_revisions_owner`（复合） |
| `decided_at` | `DecidedAt` | `*time.Time` | — | — | — |
| `restored_at` | `RestoredAt` | `*time.Time` | — | — | — |

索引明细：

- `idx_agent_memory_doc_revisions_owner`：列：`user_id`、`created_at`。

## 来源

- [1] [oss] ddcat-ai/open-ai-canvas（MIT）commit `037b58332f972d37f3d37f5ac29c629d664079d4` 的 `backend/internal/model/`：各表的「来源」行给出结构体所在的文件与行号。表名、列名、索引名的派生规则与「哪些字段会成列」的判断，移植自 GORM v1.31.2 的 `schema/naming.go`、`schema/field.go`、`schema/index.go` 和 jinzhu/inflection v1.0.0。
