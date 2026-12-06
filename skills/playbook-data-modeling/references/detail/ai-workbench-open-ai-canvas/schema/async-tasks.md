# open-ai-canvas 表结构：异步任务与创作运行时

> 表由 GORM AutoMigrate 按结构体创建，本文件逐列照录结构体定义，由 `scripts/extract/open-ai-canvas.mjs` 从源码提取，不做概括。 [1]

> 基线：ddcat-ai/open-ai-canvas @ 037b5833（MIT；本地完整克隆）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

本子域 9 张表。读法与取舍见 [async-tasks](../async-tasks.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：GORM 的列名。没有 `column:` 标签时，由字段名按蛇形规则派生。
- **类型标签**：照录 `gorm` 标签里的 `type`、`size`、`precision`、`scale`；写「—」表示没有标签，数据库里的列类型由 GORM 按 Go 类型决定。
- **约束与默认值**：来自标签，以及 GORM 的两个隐含规则——名为 `ID` 的整数主键默认自增，名为 `CreatedAt` / `UpdatedAt` 的时间列由 GORM 自动写入。
- **索引**：名字来自 `index` / `uniqueIndex` 标签；没起名时 GORM 生成 `idx_<表名>_<列名>`。

## tasks

来源：`backend/internal/model/models_task.go:9-71`（结构体 `Task`），55 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `agent_execution_ready` | `AgentExecutionReady` | `bool` | — | 非空；默认 `false`；仅创建时可写 | — |
| `agent_run_id` | `AgentRunID` | `string` | `size:36` | — | `idx_tasks_agent_run_id` |
| `generation_id` | `GenerationID` | `string` | `size:36` | — | `idx_tasks_generation_id` |
| `approval_id` | `ApprovalID` | `string` | `size:160` | — | — |
| `authorized_charge_microcredits` | `AuthorizedChargeMicrocredits` | `int64` | — | — | — |
| `execution_diagnostic_json` | `ExecutionDiagnosticJSON` | `string` | `type:text` | — | — |
| `cancellation_source` | `CancellationSource` | `string` | `size:40` | — | — |
| `cancellation_actor_id` | `CancellationActorID` | `string` | `size:36` | — | — |
| `cancellation_requested_at` | `CancellationRequestedAt` | `*time.Time` | — | — | — |
| `creation_submission_id` | `CreationSubmissionID` | `*string` | `size:36` | 唯一 | `idx_tasks_creation_submission_id`（唯一） |
| `submission_hash` | `SubmissionHash` | `string` | `size:64` | — | — |
| `workbench_kind` | `WorkbenchKind` | `string` | `size:16` | — | `idx_tasks_workbench_kind` |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_tasks_user_id` `idx_tasks_user_created`（复合） `idx_tasks_user_project_created`（复合） |
| `trace_id` | `TraceID` | `string` | `size:96` | — | `idx_tasks_trace_id` |
| `request_id` | `RequestID` | `string` | `size:96` | — | `idx_tasks_request_id` |
| `project_id` | `ProjectID` | `string` | `size:80` | — | `idx_tasks_user_project_created`（复合） `idx_tasks_project_id` |
| `type` | `Type` | `string` | `size:64` | — | `idx_tasks_type` |
| `status` | `Status` | `TaskStatus` | `size:24` | — | `idx_tasks_status` `idx_tasks_status_created`（复合） `idx_tasks_claim`（复合） `idx_tasks_provider_cancel`（复合） |
| `stage` | `Stage` | `string` | `size:80` | — | — |
| `progress` | `Progress` | `int` | — | — | — |
| `prompt` | `Prompt` | `string` | — | — | — |
| `operation` | `Operation` | `string` | `size:64` | — | — |
| `provider` | `Provider` | `string` | `size:64` | — | — |
| `model` | `Model` | `string` | `size:120` | — | — |
| `logical_model_id` | `LogicalModelID` | `string` | `size:36` | — | `idx_tasks_logical_model_id` |
| `logical_model_revision_id` | `LogicalModelRevisionID` | `string` | `size:36` | — | `idx_tasks_logical_model_revision_id` |
| `route_id` | `RouteID` | `string` | `size:36` | — | `idx_tasks_route_id` |
| `channel_model_id` | `ChannelModelID` | `string` | `size:36` | — | `idx_tasks_channel_model_id` |
| `protocol_binding_json` | `ProtocolBindingJSON` | `string` | `type:text` | — | — |
| `route_run` | `RouteRun` | `int` | — | — | `idx_tasks_route_run` |
| `billing_order_id` | `BillingOrderID` | `string` | `size:36` | — | `idx_tasks_billing_order_id` |
| `provider_request_id` | `ProviderRequestID` | `string` | `size:160` | — | `idx_tasks_provider_request_id` |
| `provider_cancel_status` | `ProviderCancelStatus` | `ProviderCancelStatus` | `size:24` | — | `idx_tasks_provider_cancel`（复合） `idx_tasks_provider_cancel_status` |
| `provider_cancel_error` | `ProviderCancelError` | `string` | `type:text` | — | — |
| `provider_cancel_attempts` | `ProviderCancelAttempts` | `int` | — | — | — |
| `provider_cancel_requested_at` | `ProviderCancelRequestedAt` | `*time.Time` | — | — | — |
| `provider_cancelled_at` | `ProviderCancelledAt` | `*time.Time` | — | — | — |
| `provider_cancel_next_check_at` | `ProviderCancelNextCheckAt` | `*time.Time` | — | — | `idx_tasks_provider_cancel`（复合） |
| `poll_stage` | `PollStage` | `string` | `size:32` | — | — |
| `next_poll_at` | `NextPollAt` | `*time.Time` | — | — | `idx_tasks_next_poll_at` |
| `lease_owner` | `LeaseOwner` | `string` | `size:120` | — | `idx_tasks_lease_owner` |
| `lease_expires_at` | `LeaseExpiresAt` | `*time.Time` | — | — | `idx_tasks_claim`（复合） `idx_tasks_lease_expires_at` |
| `input_json` | `InputJSON` | `string` | `type:text` | — | — |
| `result_json` | `ResultJSON` | `string` | `type:text` | — | — |
| `media_recovery_json` | `MediaRecoveryJSON` | `string` | `type:text` | — | — |
| `media_stage` | `MediaStage` | `string` | `size:24` | — | — |
| `text_draft` | `TextDraft` | `string` | `type:text` | — | — |
| `error` | `Error` | `string` | — | — | — |
| `attempts` | `Attempts` | `int` | — | — | — |
| `started_at` | `StartedAt` | `*time.Time` | — | — | — |
| `completed_at` | `CompletedAt` | `*time.Time` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | `idx_tasks_user_created`（复合） `idx_tasks_user_project_created`（复合） `idx_tasks_status_created`（复合） `idx_tasks_claim`（复合） |
| `created_at_epoch` | `CreatedAtEpoch` | `int64` | — | — | `idx_tasks_created_epoch` |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_tasks_user_created`：列：`user_id`、`created_at`。
- `idx_tasks_user_project_created`：列：`user_id`、`project_id`、`created_at`。
- `idx_tasks_status_created`：列：`status`、`created_at`。
- `idx_tasks_claim`：列：`status`、`lease_expires_at`、`created_at`。
- `idx_tasks_provider_cancel`：列：`status`、`provider_cancel_status`、`provider_cancel_next_check_at`。

## task_text_delta

来源：`backend/internal/model/models_task.go:85-94`（结构体 `TaskTextDelta`），8 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_task_text_delta_user_id` `idx_task_text_deltas_user_created`（复合） |
| `task_id` | `TaskID` | `string` | `size:36` | — | `idx_task_text_delta_task_id` `idx_task_text_deltas_sequence`（唯一，复合） |
| `sequence` | `Sequence` | `int64` | — | — | `idx_task_text_deltas_sequence`（唯一，复合） |
| `content` | `Content` | `string` | `type:text` | — | — |
| `byte_count` | `ByteCount` | `int64` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | `idx_task_text_deltas_user_created`（复合） |
| `expires_at` | `ExpiresAt` | `time.Time` | — | — | `idx_task_text_delta_expires_at` |

索引明细：

- `idx_task_text_deltas_user_created`：列：`user_id`、`created_at`。
- `idx_task_text_deltas_sequence`：唯一；列：`task_id`、`sequence`。

## task_logs

来源：`backend/internal/model/models_task.go:96-106`（结构体 `TaskLog`），9 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_task_logs_user_id` |
| `task_id` | `TaskID` | `string` | `size:36` | — | `idx_task_logs_task_id` |
| `trace_id` | `TraceID` | `string` | `size:96` | — | `idx_task_logs_trace_id` |
| `request_id` | `RequestID` | `string` | `size:96` | — | `idx_task_logs_request_id` |
| `level` | `Level` | `string` | `size:24` | — | — |
| `message` | `Message` | `string` | — | — | — |
| `payload` | `Payload` | `string` | `type:text` | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |

## results

来源：`backend/internal/model/models_task.go:108-116`（结构体 `Result`），7 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_results_user_id` |
| `task_id` | `TaskID` | `string` | `size:36` | — | `idx_results_task_id` |
| `kind` | `Kind` | `string` | `size:64` | — | — |
| `url` | `URL` | `string` | — | — | — |
| `payload` | `Payload` | `string` | `type:text` | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |

## creation_runs

来源：`backend/internal/model/models_creation.go:6-25`（结构体 `CreationRun`），18 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_creation_runs_user_id` `idx_creation_client`（唯一，复合） |
| `client_key` | `ClientKey` | `string` | `size:120` | — | `idx_creation_client`（唯一，复合） |
| `create_hash` | `CreateHash` | `string` | `size:64` | — | — |
| `canvas_id` | `CanvasID` | `string` | `size:80` | — | — |
| `revision` | `Revision` | `int64` | — | — | — |
| `execution_epoch` | `ExecutionEpoch` | `int64` | — | — | — |
| `execution_owner` | `ExecutionOwner` | `string` | `size:120` | — | — |
| `lease_expires_at` | `LeaseExpiresAt` | `*time.Time` | — | — | — |
| `status` | `Status` | `string` | `size:32` | — | — |
| `state_json` | `StateJSON` | `string` | `type:text` | — | — |
| `approved_proposal_version` | `ApprovedProposalVersion` | `int64` | — | — | — |
| `approved_proposal_hash` | `ApprovedProposalHash` | `string` | `size:64` | — | — |
| `approved_operations_json` | `ApprovedOperationsJSON` | `string` | `type:text` | — | — |
| `approved_canvas_json` | `ApprovedCanvasJSON` | `string` | `type:text` | — | — |
| `approved_at` | `ApprovedAt` | `*time.Time` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_creation_client`：唯一；列：`user_id`、`client_key`。

## creation_submissions

来源：`backend/internal/model/models_creation.go:27-44`（结构体 `CreationSubmission`），16 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_creation_submissions_user_id` |
| `run_id` | `RunID` | `string` | `size:36` | — | `idx_creation_item`（唯一，复合） |
| `item_key` | `ItemKey` | `string` | `size:160` | — | `idx_creation_item`（唯一，复合） |
| `proposal_version` | `ProposalVersion` | `int64` | — | — | — |
| `proposal_hash` | `ProposalHash` | `string` | `size:64` | — | — |
| `request_json` | `RequestJSON` | `string` | `type:text` | — | — |
| `request_hash` | `RequestHash` | `string` | `size:64` | — | — |
| `quote_json` | `QuoteJSON` | `string` | `type:text` | — | — |
| `price_signature` | `PriceSignature` | `string` | `type:text` | — | — |
| `expires_at` | `ExpiresAt` | `time.Time` | — | — | — |
| `approved_at` | `ApprovedAt` | `*time.Time` | — | — | — |
| `revoked_at` | `RevokedAt` | `*time.Time` | — | — | — |
| `task_id` | `TaskID` | `*string` | `size:36` | 唯一 | `idx_creation_submissions_task_id`（唯一） |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_creation_item`：唯一；列：`run_id`、`item_key`。

## creation_conversations

来源：`backend/internal/model/creation_history.go:6-15`（结构体 `CreationConversation`），8 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `user_id` | `UserID` | `string` | `size:64` | 主键 | — |
| `id` | `ID` | `string` | `size:160` | 主键 | — |
| `title` | `Title` | `string` | `size:480` | — | — |
| `canvas_id` | `CanvasID` | `string` | `size:160` | — | — |
| `revision` | `Revision` | `int64` | — | — | — |
| `metadata_revision` | `MetadataRevision` | `int64` | — | — | — |
| `deleted` | `Deleted` | `bool` | — | — | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

## creation_conversation_messages

来源：`backend/internal/model/creation_history.go:17-26`（结构体 `CreationConversationMessage`），8 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `user_id` | `UserID` | `string` | `size:64` | 主键 | — |
| `conversation_id` | `ConversationID` | `string` | `size:160` | 主键 | — |
| `id` | `ID` | `string` | `size:160` | 主键 | — |
| `revision` | `Revision` | `int64` | — | — | — |
| `deleted` | `Deleted` | `bool` | — | — | — |
| `sequence` | `Sequence` | `int64` | — | — | — |
| `payload_json` | `PayloadJSON` | `string` | `type:text` | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |

## creation_conversation_resources

来源：`backend/internal/model/creation_history.go:28-33`（结构体 `CreationConversationResource`），4 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `user_id` | `UserID` | `string` | `size:64` | 主键 | — |
| `conversation_id` | `ConversationID` | `string` | `size:160` | 主键 | — |
| `message_id` | `MessageID` | `string` | `size:160` | 主键 | — |
| `resource_id` | `ResourceID` | `string` | `size:160` | 主键 | `idx_creation_conversation_resources_resource_id` |

## 来源

- [1] [oss] ddcat-ai/open-ai-canvas（MIT）commit `037b58332f972d37f3d37f5ac29c629d664079d4` 的 `backend/internal/model/`：各表的「来源」行给出结构体所在的文件与行号。表名、列名、索引名的派生规则与「哪些字段会成列」的判断，移植自 GORM v1.31.2 的 `schema/naming.go`、`schema/field.go`、`schema/index.go` 和 jinzhu/inflection v1.0.0。
