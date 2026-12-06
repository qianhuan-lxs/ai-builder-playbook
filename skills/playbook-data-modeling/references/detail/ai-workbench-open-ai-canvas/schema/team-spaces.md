# open-ai-canvas 表结构：团队空间

> 表由 GORM AutoMigrate 按结构体创建，本文件逐列照录结构体定义，由 `scripts/extract/open-ai-canvas.mjs` 从源码提取，不做概括。 [1]

> 基线：ddcat-ai/open-ai-canvas @ 037b5833（MIT；本地完整克隆）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

本子域 4 张表。读法与取舍见 [identity-team-plugin](../identity-team-plugin.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：GORM 的列名。没有 `column:` 标签时，由字段名按蛇形规则派生。
- **类型标签**：照录 `gorm` 标签里的 `type`、`size`、`precision`、`scale`；写「—」表示没有标签，数据库里的列类型由 GORM 按 Go 类型决定。
- **约束与默认值**：来自标签，以及 GORM 的两个隐含规则——名为 `ID` 的整数主键默认自增，名为 `CreatedAt` / `UpdatedAt` 的时间列由 GORM 自动写入。
- **索引**：名字来自 `index` / `uniqueIndex` 标签；没起名时 GORM 生成 `idx_<表名>_<列名>`。

## teams

来源：`backend/internal/model/models_team.go:24-32`（结构体 `Team`），7 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `name` | `Name` | `string` | `size:80` | 非空 | — |
| `owner_user_id` | `OwnerUserID` | `string` | `size:36` | 非空 | `idx_teams_owner_user_id` |
| `parent_id` | `ParentID` | `string` | `size:36` | 非空；默认 `''` | `idx_teams_parent_id` |
| `status` | `Status` | `string` | `size:16` | 非空 | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

## team_memberships

来源：`backend/internal/model/models_team.go:34-42`（结构体 `TeamMembership`），7 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `team_id` | `TeamID` | `string` | `size:36` | 非空 | `idx_team_active_member`（唯一，复合，带条件） |
| `user_id` | `UserID` | `string` | `size:36` | 非空 | `idx_team_active_member`（唯一，复合，带条件） `idx_team_memberships_user_id` |
| `role` | `Role` | `string` | `size:16` | 非空 | — |
| `status` | `Status` | `string` | `size:16` | 非空 | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `ended_at` | `EndedAt` | `*time.Time` | — | — | — |

索引明细：

- `idx_team_active_member`：唯一；列：`team_id`、`user_id`（同优先级，按字段声明顺序）；`where:status = 'active'`。

## team_invitations

来源：`backend/internal/model/models_team.go:44-53`（结构体 `TeamInvitation`），8 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `team_id` | `TeamID` | `string` | `size:36` | 非空 | `idx_team_invitations_team_id` `idx_team_pending_invite`（唯一，复合，带条件） |
| `inviter_user_id` | `InviterUserID` | `string` | `size:36` | 非空 | — |
| `invitee_user_id` | `InviteeUserID` | `string` | `size:36` | 非空 | `idx_team_pending_invite`（唯一，复合，带条件） `idx_team_invitations_invitee_user_id` |
| `status` | `Status` | `string` | `size:16` | 非空 | — |
| `expires_at` | `ExpiresAt` | `time.Time` | — | 非空 | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `responded_at` | `RespondedAt` | `*time.Time` | — | — | — |

索引明细：

- `idx_team_pending_invite`：唯一；列：`team_id`、`invitee_user_id`（同优先级，按字段声明顺序）；`where:status = 'pending'`。

## team_asset_publications

来源：`backend/internal/model/team_assets.go:11-30`（结构体 `TeamAssetPublication`），16 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `team_id` | `TeamID` | `string` | `size:36` | 非空 | `idx_team_asset_publications_team_id` `idx_team_asset_publication_key`（唯一，复合） |
| `published_by` | `PublishedBy` | `string` | `size:36` | 非空 | — |
| `batch_key` | `BatchKey` | `string` | `size:128` | 非空 | `idx_team_asset_publications_batch_key` |
| `idempotency_key` | `IdempotencyKey` | `string` | `size:128` | 非空 | `idx_team_asset_publication_key`（唯一，复合） |
| `request_hash` | `RequestHash` | `string` | `size:64` | 非空 | — |
| `source_asset_id` | `SourceAssetID` | `string` | `size:80` | 非空 | `idx_team_asset_publications_source_asset_id` |
| `source_resource_id` | `SourceResourceID` | `*string` | `size:36` | — | `idx_team_asset_publications_source_resource_id` |
| `asset_id` | `AssetID` | `string` | `size:36` | — | — |
| `version_id` | `VersionID` | `string` | `size:36` | — | — |
| `status` | `Status` | `string` | `size:16` | 非空 | `idx_team_asset_publications_status` |
| `reserved_bytes` | `ReservedBytes` | `int64` | — | 非空 | — |
| `error` | `Error` | `string` | `type:text` | — | — |
| `expires_at` | `ExpiresAt` | `time.Time` | — | 非空 | `idx_team_asset_publications_expires_at` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_team_asset_publication_key`：唯一；列：`team_id`、`idempotency_key`。

关联字段（不建列）：

- `SourceResource *Resource`：`gorm:"foreignKey:SourceResourceID;constraint:OnDelete:RESTRICT"`

## 来源

- [1] [oss] ddcat-ai/open-ai-canvas（MIT）commit `037b58332f972d37f3d37f5ac29c629d664079d4` 的 `backend/internal/model/`：各表的「来源」行给出结构体所在的文件与行号。表名、列名、索引名的派生规则与「哪些字段会成列」的判断，移植自 GORM v1.31.2 的 `schema/naming.go`、`schema/field.go`、`schema/index.go` 和 jinzhu/inflection v1.0.0。
