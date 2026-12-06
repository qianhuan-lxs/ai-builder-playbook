# open-ai-canvas 表结构：日志与统计

> 表由 GORM AutoMigrate 按结构体创建，本文件逐列照录结构体定义，由 `scripts/extract/open-ai-canvas.mjs` 从源码提取，不做概括。 [1]

> 基线：ddcat-ai/open-ai-canvas @ 037b5833（MIT；本地完整克隆）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

本子域 7 张表。读法与取舍见 [logs-and-observability](../logs-and-observability.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：GORM 的列名。没有 `column:` 标签时，由字段名按蛇形规则派生。
- **类型标签**：照录 `gorm` 标签里的 `type`、`size`、`precision`、`scale`；写「—」表示没有标签，数据库里的列类型由 GORM 按 Go 类型决定。
- **约束与默认值**：来自标签，以及 GORM 的两个隐含规则——名为 `ID` 的整数主键默认自增，名为 `CreatedAt` / `UpdatedAt` 的时间列由 GORM 自动写入。
- **索引**：名字来自 `index` / `uniqueIndex` 标签；没起名时 GORM 生成 `idx_<表名>_<列名>`。

## api_call_logs

来源：`backend/internal/model/models_channel.go:131-193`（结构体 `ApiCallLog`），47 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `protocol_plugin_id` | `ProtocolPluginID` | `string` | — | — | — |
| `protocol_plugin_name` | `ProtocolPluginName` | `string` | — | — | — |
| `protocol_plugin_version` | `ProtocolPluginVersion` | `string` | — | — | — |
| `protocol_provider_id` | `ProtocolProviderID` | `string` | — | — | — |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_api_call_logs_user_id` `idx_api_logs_user_created`（复合） |
| `trace_id` | `TraceID` | `string` | `size:96` | — | `idx_api_call_logs_trace_id` |
| `request_id` | `RequestID` | `string` | `size:96` | — | `idx_api_call_logs_request_id` |
| `channel_id` | `ChannelID` | `string` | `size:36` | — | `idx_api_call_logs_channel_id` `idx_api_logs_channel_created`（复合） |
| `task_id` | `TaskID` | `string` | `size:36` | — | `idx_api_call_logs_task_id` |
| `billing_order_id` | `BillingOrderID` | `string` | `size:36` | — | `idx_api_call_logs_billing_order_id` |
| `source` | `Source` | `string` | `size:64` | — | `idx_api_call_logs_source` |
| `capability` | `Capability` | `string` | `size:32` | — | `idx_api_call_logs_capability` |
| `operation` | `Operation` | `string` | `size:64` | — | — |
| `request_kind` | `RequestKind` | `string` | `size:24` | — | `idx_api_call_logs_request_kind` `idx_api_logs_kind_status_created`（复合） |
| `billable` | `Billable` | `bool` | — | — | `idx_api_call_logs_billable` |
| `api_format` | `APIFormat` | `string` | `size:24` | — | — |
| `method` | `Method` | `string` | `size:16` | — | — |
| `path` | `Path` | `string` | — | — | — |
| `model` | `Model` | `string` | `size:120` | — | `idx_api_logs_model_created`（复合） |
| `status` | `Status` | `ApiCallStatus` | `size:24` | — | `idx_api_logs_kind_status_created`（复合） `idx_api_call_logs_status` `idx_api_logs_status_created`（复合） |
| `status_code` | `StatusCode` | `int` | — | — | — |
| `duration_ms` | `DurationMs` | `int64` | — | — | — |
| `poll_count` | `PollCount` | `int` | — | — | — |
| `provider_status` | `ProviderStatus` | `string` | `size:32` | — | — |
| `input_tokens` | `InputTokens` | `int64` | — | — | — |
| `output_tokens` | `OutputTokens` | `int64` | — | — | — |
| `cached_tokens` | `CachedTokens` | `int64` | — | — | — |
| `cache_write_tokens` | `CacheWriteTokens` | `int64` | — | 非空；默认 `0` | — |
| `usage_available` | `UsageAvailable` | `bool` | — | — | — |
| `media_count` | `MediaCount` | `int` | — | — | — |
| `video_seconds` | `VideoSeconds` | `int` | — | — | — |
| `provider_request_id` | `ProviderRequestID` | `string` | `size:160` | — | — |
| `estimated_cost_micros` | `EstimatedCostMicros` | `int64` | — | — | — |
| `cost_available` | `CostAvailable` | `bool` | — | — | — |
| `currency` | `Currency` | `string` | `size:12` | — | — |
| `error_code` | `ErrorCode` | `string` | `size:80` | — | `idx_api_call_logs_error_code` |
| `error` | `Error` | `string` | — | — | — |
| `concurrency_limit` | `ConcurrencyLimit` | `int` | — | — | — |
| `upstream_url` | `UpstreamURL` | `string` | — | — | — |
| `request_content_type` | `RequestContentType` | `string` | `size:160` | — | — |
| `request_body` | `RequestBody` | `string` | `type:text` | — | — |
| `response_body` | `ResponseBody` | `string` | `type:text` | — | — |
| `generation_content_json` | `GenerationContentJSON` | `string` | `type:text` | — | — |
| `started_at` | `StartedAt` | `time.Time` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | `idx_api_logs_user_created`（复合） `idx_api_logs_channel_created`（复合） `idx_api_logs_kind_status_created`（复合） `idx_api_logs_model_created`（复合） `idx_api_logs_status_created`（复合） `idx_api_call_logs_created_at` |
| `created_at_epoch` | `CreatedAtEpoch` | `int64` | — | — | `idx_api_logs_created_epoch` |

索引明细：

- `idx_api_logs_user_created`：列：`user_id`、`created_at`。
- `idx_api_logs_channel_created`：列：`channel_id`、`created_at`。
- `idx_api_logs_kind_status_created`：列：`request_kind`、`status`、`created_at`。
- `idx_api_logs_model_created`：列：`model`、`created_at`。
- `idx_api_logs_status_created`：列：`status`、`created_at`。

## login_logs

来源：`backend/internal/model/models_login_log.go:6-22`（结构体 `LoginLog`），15 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `*string` | `size:36` | — | `idx_login_logs_user_id` |
| `username` | `Username` | `string` | `size:80` | — | — |
| `display_name` | `DisplayName` | `string` | `size:80` | — | — |
| `account` | `Account` | `string` | `size:160` | — | — |
| `event` | `Event` | `string` | `size:16` | — | `idx_login_logs_event` |
| `method` | `Method` | `string` | `size:24` | — | `idx_login_logs_method` |
| `source` | `Source` | `string` | `size:24` | — | — |
| `result` | `Result` | `string` | `size:16` | — | `idx_login_logs_result` |
| `ip` | `IP` | `string` | `size:64` | — | `idx_login_logs_ip` |
| `user_agent` | `UserAgent` | `string` | `size:512` | — | — |
| `session_ref` | `SessionRef` | `string` | `size:64` | — | `idx_login_logs_session_ref` |
| `reason` | `Reason` | `string` | `size:64` | — | — |
| `message` | `Message` | `string` | `size:500` | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | `idx_login_logs_created_at` |

## email_logs

来源：`backend/internal/model/models_email.go:6-18`（结构体 `EmailLog`），11 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_email_logs_user_id` |
| `purpose` | `Purpose` | `string` | `size:32` | — | `idx_email_logs_purpose` |
| `recipient` | `Recipient` | `string` | `size:160` | — | `idx_email_logs_recipient` |
| `subject` | `Subject` | `string` | `size:200` | — | — |
| `status` | `Status` | `string` | `size:16` | — | `idx_email_logs_status` |
| `stage` | `Stage` | `string` | `size:32` | — | — |
| `reason` | `Reason` | `string` | `size:500` | — | — |
| `smtp_host` | `SMTPHost` | `string` | `size:160` | — | — |
| `duration_ms` | `DurationMS` | `int64` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | `idx_email_logs_created_at` |

## user_notification_settings

来源：`backend/internal/model/models_email.go:21-27`（结构体 `UserNotificationSetting`），5 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `user_id` | `UserID` | `string` | `size:36` | 主键 | — |
| `consumption_report_enabled` | `ConsumptionReportEnabled` | `bool` | — | 非空；默认 `false` | `idx_user_notification_settings_consumption_report_enabled` |
| `last_consumption_report_date` | `LastConsumptionReportDate` | `string` | `size:10` | 非空；默认 `''` | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

## site_traffic_events

来源：`backend/internal/model/models_site_traffic.go:4-12`（结构体 `SiteTrafficEvent`），7 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `visitor_hash` | `VisitorHash` | `string` | `size:64` | 非空 | — |
| `session_hash` | `SessionHash` | `string` | `size:64` | 非空 | — |
| `received_at_epoch` | `ReceivedAtEpoch` | `int64` | — | 非空 | `idx_site_traffic_received_at` `idx_site_traffic_type_received_at`（复合） |
| `type` | `Type` | `string` | `size:16` | 非空 | `idx_site_traffic_type_received_at`（复合） |
| `page` | `Page` | `string` | `size:32` | 非空 | — |
| `action` | `Action` | `string` | `size:40` | 非空 | — |

索引明细：

- `idx_site_traffic_type_received_at`：列：`type`、`received_at_epoch`。

## user_daily_activities

来源：`backend/internal/model/models_platform.go:5-19`（结构体 `UserDailyActivity`），13 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:64` | 主键 | — |
| `day` | `Day` | `time.Time` | `type:date` | — | `idx_user_daily_activity_day_user`（唯一，复合） `idx_user_daily_activities_day` |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_user_daily_activity_day_user`（唯一，复合） `idx_user_daily_activities_user_id` |
| `first_active_at` | `FirstActiveAt` | `*time.Time` | — | — | — |
| `last_active_at` | `LastActiveAt` | `*time.Time` | — | — | — |
| `login_count` | `LoginCount` | `int` | — | — | — |
| `task_count` | `TaskCount` | `int` | — | — | — |
| `agent_message_count` | `AgentMessageCount` | `int` | — | — | — |
| `canvas_active` | `CanvasActive` | `bool` | — | — | — |
| `asset_count` | `AssetCount` | `int` | — | — | — |
| `resource_count` | `ResourceCount` | `int` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_user_daily_activity_day_user`：唯一；列：`day`、`user_id`。

## admin_audit_events

来源：`backend/internal/model/models.go:30-39`（结构体 `AdminAuditEvent`），8 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `actor_user_id` | `ActorUserID` | `string` | `size:36` | — | `idx_admin_audit_events_actor_user_id` |
| `action` | `Action` | `string` | `size:80` | — | `idx_admin_audit_events_action` |
| `target_type` | `TargetType` | `string` | `size:40` | — | `idx_admin_audit_events_target_type` |
| `target_id` | `TargetID` | `string` | `size:160` | — | `idx_admin_audit_events_target_id` |
| `summary` | `Summary` | `string` | `size:500` | — | — |
| `metadata_json` | `MetadataJSON` | `string` | `type:text` | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | `idx_admin_audit_events_created_at` |

## 来源

- [1] [oss] ddcat-ai/open-ai-canvas（MIT）commit `037b58332f972d37f3d37f5ac29c629d664079d4` 的 `backend/internal/model/`：各表的「来源」行给出结构体所在的文件与行号。表名、列名、索引名的派生规则与「哪些字段会成列」的判断，移植自 GORM v1.31.2 的 `schema/naming.go`、`schema/field.go`、`schema/index.go` 和 jinzhu/inflection v1.0.0。
