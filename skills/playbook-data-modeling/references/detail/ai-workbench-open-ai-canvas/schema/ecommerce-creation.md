# open-ai-canvas 表结构：电商创作

> 表由 GORM AutoMigrate 按结构体创建，本文件逐列照录结构体定义，由 `scripts/extract/open-ai-canvas.mjs` 从源码提取，不做概括。 [1]

> 基线：ddcat-ai/open-ai-canvas @ 037b5833（MIT；本地完整克隆）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

本子域 9 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：GORM 的列名。没有 `column:` 标签时，由字段名按蛇形规则派生。
- **类型标签**：照录 `gorm` 标签里的 `type`、`size`、`precision`、`scale`；写「—」表示没有标签，数据库里的列类型由 GORM 按 Go 类型决定。
- **约束与默认值**：来自标签，以及 GORM 的两个隐含规则——名为 `ID` 的整数主键默认自增，名为 `CreatedAt` / `UpdatedAt` 的时间列由 GORM 自动写入。
- **索引**：名字来自 `index` / `uniqueIndex` 标签；没起名时 GORM 生成 `idx_<表名>_<列名>`。

## ecommerce_projects

来源：`backend/internal/model/models_ecommerce.go:10-26`（结构体 `EcommerceProject`），10 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | 非空 | `idx_ecommerce_owner_updated`（复合） |
| `name` | `Name` | `string` | `size:160` | 非空 | — |
| `status` | `Status` | `string` | `size:32` | 非空 | — |
| `draft_json` | `DraftJSON` | `string` | `type:text` | 非空 | — |
| `plan_json` | `PlanJSON` | `string` | `type:text` | 非空 | — |
| `active_round_id` | `ActiveRoundID` | `string` | `size:64` | — | `idx_ecommerce_projects_active_round_id` |
| `revision` | `Revision` | `int64` | — | 非空；默认 `1` | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | `idx_ecommerce_owner_updated`（复合） |

索引明细：

- `idx_ecommerce_owner_updated`：列：`user_id`、`updated_at`。

## ecommerce_rounds

来源：`backend/internal/model/models_ecommerce.go:32-44`（结构体 `EcommerceRound`），11 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:64` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | 非空 | `idx_ecommerce_round_list`（复合） |
| `project_id` | `ProjectID` | `string` | `size:36` | 非空 | `idx_ecommerce_round_list`（复合） `idx_ecommerce_round_ordinal`（唯一，复合） `idx_ecommerce_round_dedup`（唯一，复合） |
| `ordinal` | `Ordinal` | `int` | — | 非空 | `idx_ecommerce_round_list`（复合） `idx_ecommerce_round_ordinal`（唯一，复合） |
| `dedup_key` | `DedupKey` | `string` | `size:64` | 非空 | `idx_ecommerce_round_dedup`（唯一，复合） |
| `draft_json` | `DraftJSON` | `string` | `type:text` | 非空 | — |
| `plan_json` | `PlanJSON` | `string` | `type:text` | 非空 | — |
| `image_count` | `ImageCount` | `int` | — | 非空 | — |
| `version` | `Version` | `int64` | — | 非空；默认 `1` | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_ecommerce_round_list`：列：`user_id`、`project_id`、`ordinal`。
- `idx_ecommerce_round_ordinal`：唯一；列：`project_id`、`ordinal`。
- `idx_ecommerce_round_dedup`：唯一；列：`project_id`、`dedup_key`。

## ecommerce_knowledge_sources

来源：`backend/internal/model/models_ecommerce.go:48-63`（结构体 `EcommerceKnowledgeSource`），14 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:80` | 主键 | — |
| `name` | `Name` | `string` | `size:160` | 非空 | — |
| `url` | `URL` | `string` | `size:500` | 非空 | — |
| `repository` | `Repository` | `string` | `size:240` | — | — |
| `commit` | `Commit` | `string` | `size:80` | — | — |
| `license` | `License` | `string` | `size:120` | — | — |
| `license_text` | `LicenseText` | `string` | `type:text` | — | — |
| `version` | `Version` | `string` | `size:120` | — | — |
| `status` | `Status` | `string` | `size:32` | 非空 | `idx_ecommerce_knowledge_sources_status` |
| `last_synced_at` | `LastSyncedAt` | `*time.Time` | — | — | — |
| `error_message` | `ErrorMessage` | `string` | `type:text` | — | — |
| `last_duplicate_count` | `LastDuplicateCount` | `int64` | — | 非空；默认 `0` | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

## ecommerce_knowledge_entries

来源：`backend/internal/model/models_ecommerce.go:67-99`（结构体 `EcommerceKnowledgeEntry`），28 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:80` | 主键 | — |
| `source_id` | `SourceID` | `string` | `size:80` | 非空 | `idx_ecommerce_knowledge_entries_source_id` |
| `knowledge_domain` | `KnowledgeDomain` | `string` | `size:16` | — | `idx_ecommerce_knowledge_domain` |
| `knowledge_type` | `KnowledgeType` | `string` | `size:48` | 非空 | `idx_ecommerce_knowledge_entries_knowledge_type` |
| `title` | `Title` | `string` | `size:240` | 非空 | — |
| `content_json` | `ContentJSON` | `string` | `type:text` | 非空 | — |
| `category` | `Category` | `string` | `size:120` | — | `idx_ecommerce_knowledge_entries_category` |
| `platforms_json` | `PlatformsJSON` | `string` | `type:text` | — | — |
| `languages_json` | `LanguagesJSON` | `string` | `type:text` | — | — |
| `regions_json` | `RegionsJSON` | `string` | `type:text` | — | — |
| `applicability_json` | `ApplicabilityJSON` | `string` | `type:text` | — | — |
| `exclusions_json` | `ExclusionsJSON` | `string` | `type:text` | — | — |
| `related_cases_json` | `RelatedCasesJSON` | `string` | `type:text` | — | — |
| `related_quality_rules_json` | `RelatedQualityRulesJSON` | `string` | `type:text` | — | — |
| `styles_json` | `StylesJSON` | `string` | `type:text` | — | — |
| `image_types_json` | `ImageTypesJSON` | `string` | `type:text` | — | — |
| `tags_json` | `TagsJSON` | `string` | `type:text` | — | — |
| `source_url` | `SourceURL` | `string` | `size:500` | — | — |
| `source_commit` | `SourceCommit` | `string` | `size:80` | — | — |
| `license` | `License` | `string` | `size:120` | — | — |
| `version` | `Version` | `string` | `size:120` | — | — |
| `verified_at` | `VerifiedAt` | `*time.Time` | — | — | — |
| `valid_until` | `ValidUntil` | `*time.Time` | — | — | — |
| `trust_level` | `TrustLevel` | `string` | `size:24` | — | `idx_ecommerce_knowledge_entries_trust_level` |
| `review_status` | `ReviewStatus` | `string` | `size:24` | — | `idx_ecommerce_knowledge_entries_review_status` |
| `dedup_hash` | `DedupHash` | `string` | `size:64` | 唯一 | `idx_ecommerce_knowledge_entries_dedup_hash`（唯一） |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

## ecommerce_creative_recommendations

来源：`backend/internal/model/models_ecommerce.go:102-117`（结构体 `EcommerceCreativeRecommendation`），14 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:80` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | 非空 | `idx_ecommerce_recommendation_owner`（复合） |
| `project_id` | `ProjectID` | `string` | `size:80` | 非空 | `idx_ecommerce_recommendation_owner`（复合） |
| `input_signature` | `InputSignature` | `string` | `size:128` | 非空 | — |
| `product_category` | `ProductCategory` | `string` | `size:120` | — | — |
| `platform` | `Platform` | `string` | `size:80` | — | — |
| `region` | `Region` | `string` | `size:80` | — | — |
| `language` | `Language` | `string` | `size:40` | — | — |
| `directions_json` | `DirectionsJSON` | `string` | `type:text` | 非空 | — |
| `evidence_json` | `EvidenceJSON` | `string` | `type:text` | — | — |
| `selected_direction_id` | `SelectedDirectionID` | `string` | `size:120` | — | — |
| `status` | `Status` | `string` | `size:24` | 非空 | `idx_ecommerce_creative_recommendations_status` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_ecommerce_recommendation_owner`：列：`user_id`、`project_id`。

## ecommerce_agent_analyses

来源：`backend/internal/model/models_ecommerce_agent.go:5-11`（结构体 `EcommerceAgentAnalysis`），5 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | 非空 | `idx_ecommerce_agent_analysis`（唯一，复合） |
| `signature` | `Signature` | `string` | `size:64` | 非空 | `idx_ecommerce_agent_analysis`（唯一，复合） |
| `payload_json` | `PayloadJSON` | `string` | `type:jsonb` | 非空 | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |

索引明细：

- `idx_ecommerce_agent_analysis`：唯一；列：`user_id`、`signature`。

## ecommerce_agent_runs

来源：`backend/internal/model/models_ecommerce_agent.go:16-38`（结构体 `EcommerceAgentRun`），21 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | 非空 | `idx_ecommerce_agent_user_key`（唯一，复合） `idx_ecommerce_agent_runs_user_id` |
| `idempotency_key` | `IdempotencyKey` | `string` | `size:160` | 非空 | `idx_ecommerce_agent_user_key`（唯一，复合） |
| `project_id` | `ProjectID` | `string` | `size:36` | — | `idx_ecommerce_agent_runs_project_id` |
| `billing_order_id` | `BillingOrderID` | `string` | `size:36` | — | `idx_ecommerce_agent_runs_billing_order_id` |
| `status` | `Status` | `string` | `size:24` | — | `idx_ecommerce_agent_runs_status` |
| `mode` | `Mode` | `string` | `size:12` | — | — |
| `platform` | `Platform` | `string` | `size:48` | — | — |
| `language` | `Language` | `string` | `size:48` | — | — |
| `generate_type` | `GenerateType` | `int` | — | — | — |
| `page_count` | `PageCount` | `int` | — | — | — |
| `success_pages` | `SuccessPages` | `int` | — | — | — |
| `cancel_requested` | `CancelRequested` | `bool` | — | 非空；默认 `false` | — |
| `unit_microcredits` | `UnitMicrocredits` | `int64` | — | — | — |
| `brief_json` | `BriefJSON` | `string` | `type:text` | — | — |
| `copy_json` | `CopyJSON` | `string` | `type:text` | — | — |
| `canvas_json` | `CanvasJSON` | `string` | `type:jsonb` | — | — |
| `error_code` | `ErrorCode` | `string` | `size:48` | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |
| `finished_at` | `FinishedAt` | `*time.Time` | — | — | — |

索引明细：

- `idx_ecommerce_agent_user_key`：唯一；列：`user_id`、`idempotency_key`。

## ecommerce_agent_pages

来源：`backend/internal/model/models_ecommerce_agent.go:40-56`（结构体 `EcommerceAgentPage`），15 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `run_id` | `RunID` | `string` | `size:36` | 非空 | `idx_ecommerce_agent_page`（唯一，复合） `idx_ecommerce_agent_pages_run_id` |
| `index` | `Index` | `int` | — | — | `idx_ecommerce_agent_page`（唯一，复合） |
| `role` | `Role` | `string` | `size:32` | — | — |
| `title` | `Title` | `string` | `size:160` | — | — |
| `headline` | `Headline` | `string` | `size:500` | — | — |
| `prompt` | `Prompt` | `string` | `type:text` | — | — |
| `url` | `URL` | `string` | `type:text` | — | — |
| `status` | `Status` | `string` | `size:24` | — | — |
| `error` | `Error` | `string` | `size:500` | — | — |
| `ratio` | `Ratio` | `string` | `size:12` | — | — |
| `need_text` | `NeedText` | `bool` | — | — | — |
| `latency_ms` | `LatencyMs` | `int64` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_ecommerce_agent_page`：唯一；列：`run_id`、`index`。

## ecommerce_agent_canvas_versions

来源：`backend/internal/model/models_ecommerce_agent.go:58-65`（结构体 `EcommerceAgentCanvasVersion`），6 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | 非空 | `idx_ecommerce_agent_canvas_versions_user_id` |
| `project_id` | `ProjectID` | `string` | `size:36` | 非空 | `idx_ecommerce_agent_canvas_version`（唯一，复合） |
| `version` | `Version` | `int64` | — | — | `idx_ecommerce_agent_canvas_version`（唯一，复合） |
| `canvas_json` | `CanvasJSON` | `string` | `type:jsonb` | 非空 | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |

索引明细：

- `idx_ecommerce_agent_canvas_version`：唯一；列：`project_id`、`version`。

## 来源

- [1] [oss] ddcat-ai/open-ai-canvas（MIT）commit `037b58332f972d37f3d37f5ac29c629d664079d4` 的 `backend/internal/model/`：各表的「来源」行给出结构体所在的文件与行号。表名、列名、索引名的派生规则与「哪些字段会成列」的判断，移植自 GORM v1.31.2 的 `schema/naming.go`、`schema/field.go`、`schema/index.go` 和 jinzhu/inflection v1.0.0。
