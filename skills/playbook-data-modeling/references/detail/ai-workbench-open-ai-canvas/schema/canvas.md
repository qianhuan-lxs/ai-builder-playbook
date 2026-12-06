# open-ai-canvas 表结构：画布

> 表由 GORM AutoMigrate 按结构体创建，本文件逐列照录结构体定义，由 `scripts/extract/open-ai-canvas.mjs` 从源码提取，不做概括。 [1]

> 基线：ddcat-ai/open-ai-canvas @ 037b5833（MIT；本地完整克隆）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

本子域 6 张表。读法与取舍见 [canvas](../canvas.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：GORM 的列名。没有 `column:` 标签时，由字段名按蛇形规则派生。
- **类型标签**：照录 `gorm` 标签里的 `type`、`size`、`precision`、`scale`；写「—」表示没有标签，数据库里的列类型由 GORM 按 Go 类型决定。
- **约束与默认值**：来自标签，以及 GORM 的两个隐含规则——名为 `ID` 的整数主键默认自增，名为 `CreatedAt` / `UpdatedAt` 的时间列由 GORM 自动写入。
- **索引**：名字来自 `index` / `uniqueIndex` 标签；没起名时 GORM 生成 `idx_<表名>_<列名>`。

## canvas_projects

来源：`backend/internal/model/models_project.go:389-398`（结构体 `CanvasProject`），8 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:80` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_canvas_projects_user_id` `idx_canvas_projects_user_updated`（复合） `idx_canvas_projects_user_project_updated`（复合） |
| `project_id` | `ProjectID` | `string` | `size:36` | — | `idx_canvas_projects_user_project_updated`（复合） `idx_canvas_projects_project_id` |
| `title` | `Title` | `string` | `size:240` | — | — |
| `payload_json` | `PayloadJSON` | `string` | `type:text` | — | — |
| `revision` | `Revision` | `int64` | — | 非空；默认 `1` | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | `idx_canvas_projects_user_updated`（复合） `idx_canvas_projects_user_project_updated`（复合） |

索引明细：

- `idx_canvas_projects_user_updated`：列：`user_id`、`updated_at`。
- `idx_canvas_projects_user_project_updated`：列：`user_id`、`project_id`、`updated_at`。

## canvas_snapshots

来源：`backend/internal/model/models_canvas_history.go:6-19`（结构体 `CanvasSnapshot`），12 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `canvas_id` | `CanvasID` | `string` | `size:80` | 非空 | `idx_canvas_snapshot_revision`（唯一，复合） `idx_canvas_snapshot_created`（复合） |
| `user_id` | `UserID` | `string` | `size:36` | 非空 | `idx_canvas_snapshots_user_id` |
| `revision` | `Revision` | `int64` | — | 非空 | `idx_canvas_snapshot_revision`（唯一，复合） |
| `title` | `Title` | `string` | `size:240` | — | — |
| `node_count` | `NodeCount` | `int` | — | — | — |
| `connection_count` | `ConnectionCount` | `int` | — | — | — |
| `payload_bytes` | `PayloadBytes` | `int` | — | — | — |
| `payload_json` | `PayloadJSON` | `string` | `type:text` | 非空 | — |
| `reason` | `Reason` | `string` | `size:24` | — | — |
| `content_updated_at` | `ContentUpdatedAt` | `time.Time` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 非空；自动记录创建时间 | `idx_canvas_snapshot_created`（复合） |

索引明细：

- `idx_canvas_snapshot_revision`：唯一；列：`canvas_id`、`revision`。
- `idx_canvas_snapshot_created`：列：`canvas_id`、`created_at`。

## canvas_snapshot_resources

来源：`backend/internal/model/models_canvas_history.go:21-25`（结构体 `CanvasSnapshotResource`），2 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `snapshot_id` | `SnapshotID` | `string` | `size:36` | 主键 | — |
| `resource_id` | `ResourceID` | `string` | `size:36` | 主键 | `idx_canvas_snapshot_resources_resource_id` |

关联字段（不建列）：

- `Resource *Resource`：`gorm:"foreignKey:ResourceID;constraint:OnDelete:RESTRICT"`

## canvas_mutation_receipts

来源：`backend/internal/model/models_canvas_sync.go:25-34`（结构体 `CanvasMutationReceipt`），8 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:80` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_canvas_mutation_receipts_user_id` `idx_canvas_mutation_receipt_identity`（唯一，复合） |
| `canvas_id` | `CanvasID` | `string` | `size:80` | — | `idx_canvas_mutation_receipt_identity`（唯一，复合） `idx_canvas_mutation_receipts_canvas_id` |
| `mutation_id` | `MutationID` | `string` | `size:160` | — | `idx_canvas_mutation_receipt_identity`（唯一，复合） |
| `payload_digest` | `PayloadDigest` | `string` | `size:64` | — | `idx_canvas_mutation_receipts_payload_digest` |
| `result_json` | `ResultJSON` | `string` | `type:text` | — | — |
| `revision` | `Revision` | `int64` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | `idx_canvas_mutation_receipts_created_at` |

索引明细：

- `idx_canvas_mutation_receipt_identity`：唯一；列：`user_id`、`canvas_id`、`mutation_id`。

## canvas_edit_leases

来源：`backend/internal/model/models_canvas_sync.go:12-19`（结构体 `CanvasEditLease`），6 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `user_id` | `UserID` | `string` | `size:36` | 主键 | — |
| `canvas_id` | `CanvasID` | `string` | `size:80` | 主键 | — |
| `node_id` | `NodeID` | `string` | `size:160` | 主键 | — |
| `session_id` | `SessionID` | `string` | `size:160` | — | — |
| `token` | `Token` | `string` | `size:80` | — | — |
| `expires_at` | `ExpiresAt` | `time.Time` | — | — | `idx_canvas_edit_leases_expires_at` |

## canvas_shares

来源：`backend/internal/model/models_project.go:400-410`（结构体 `CanvasShare`），9 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_canvas_shares_user_id` `idx_canvas_share_owner_project`（唯一，复合） |
| `project_id` | `ProjectID` | `string` | `size:80` | — | `idx_canvas_share_owner_project`（唯一，复合） `idx_canvas_shares_project_id` |
| `token_hash` | `TokenHash` | `string` | `size:64` | 唯一 | `idx_canvas_shares_token_hash`（唯一） |
| `token_cipher` | `TokenCipher` | `string` | `type:text` | — | — |
| `enabled` | `Enabled` | `bool` | — | — | `idx_canvas_shares_enabled` |
| `expires_at` | `ExpiresAt` | `*time.Time` | — | — | `idx_canvas_shares_expires_at` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_canvas_share_owner_project`：唯一；列：`user_id`、`project_id`。

## 来源

- [1] [oss] ddcat-ai/open-ai-canvas（MIT）commit `037b58332f972d37f3d37f5ac29c629d664079d4` 的 `backend/internal/model/`：各表的「来源」行给出结构体所在的文件与行号。表名、列名、索引名的派生规则与「哪些字段会成列」的判断，移植自 GORM v1.31.2 的 `schema/naming.go`、`schema/field.go`、`schema/index.go` 和 jinzhu/inflection v1.0.0。
