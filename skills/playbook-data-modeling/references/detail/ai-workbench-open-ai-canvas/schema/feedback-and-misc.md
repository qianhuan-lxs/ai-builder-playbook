# open-ai-canvas 表结构：反馈与其他

> 表由 GORM AutoMigrate 按结构体创建，本文件逐列照录结构体定义，由 `scripts/extract/open-ai-canvas.mjs` 从源码提取，不做概括。 [1]

> 基线：ddcat-ai/open-ai-canvas @ 037b5833（MIT；本地完整克隆）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

本子域 1 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：GORM 的列名。没有 `column:` 标签时，由字段名按蛇形规则派生。
- **类型标签**：照录 `gorm` 标签里的 `type`、`size`、`precision`、`scale`；写「—」表示没有标签，数据库里的列类型由 GORM 按 Go 类型决定。
- **约束与默认值**：来自标签，以及 GORM 的两个隐含规则——名为 `ID` 的整数主键默认自增，名为 `CreatedAt` / `UpdatedAt` 的时间列由 GORM 自动写入。
- **索引**：名字来自 `index` / `uniqueIndex` 标签；没起名时 GORM 生成 `idx_<表名>_<列名>`。

## user_feedbacks

来源：`backend/internal/model/models_feedback.go:33-51`（结构体 `UserFeedback`），17 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:64` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:64` | — | `idx_user_feedbacks_user_id` |
| `user_name` | `UserName` | `string` | `size:128` | — | — |
| `user_email` | `UserEmail` | `string` | `size:128` | — | — |
| `contact` | `Contact` | `string` | `size:256` | — | — |
| `type` | `Type` | `FeedbackType` | `size:32` | — | `idx_user_feedbacks_type` |
| `title` | `Title` | `string` | `size:256` | — | — |
| `content` | `Content` | `string` | `type:text` | — | — |
| `attachments` | `Attachments` | `string` | `type:text` | — | — |
| `environment` | `Environment` | `string` | `type:text` | — | — |
| `status` | `Status` | `FeedbackStatus` | `size:32` | 默认 `'pending'` | `idx_user_feedbacks_status` |
| `admin_reply` | `AdminReply` | `string` | `type:text` | — | — |
| `replied_at` | `RepliedAt` | `*time.Time` | — | — | — |
| `archived` | `Archived` | `bool` | — | 默认 `false` | `idx_user_feedbacks_archived` |
| `archived_at` | `ArchivedAt` | `*time.Time` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | `idx_user_feedbacks_created_at` |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

## 来源

- [1] [oss] ddcat-ai/open-ai-canvas（MIT）commit `037b58332f972d37f3d37f5ac29c629d664079d4` 的 `backend/internal/model/`：各表的「来源」行给出结构体所在的文件与行号。表名、列名、索引名的派生规则与「哪些字段会成列」的判断，移植自 GORM v1.31.2 的 `schema/naming.go`、`schema/field.go`、`schema/index.go` 和 jinzhu/inflection v1.0.0。
