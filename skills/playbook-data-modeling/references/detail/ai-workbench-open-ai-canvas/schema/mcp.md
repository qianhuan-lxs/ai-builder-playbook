# open-ai-canvas 表结构：MCP 连接与外部工具

> 表由 GORM AutoMigrate 按结构体创建，本文件逐列照录结构体定义，由 `scripts/extract/open-ai-canvas.mjs` 从源码提取，不做概括。 [1]

> 基线：ddcat-ai/open-ai-canvas @ 037b5833（MIT；本地完整克隆）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

本子域 5 张表。读法与取舍见 [mcp](../mcp.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：GORM 的列名。没有 `column:` 标签时，由字段名按蛇形规则派生。
- **类型标签**：照录 `gorm` 标签里的 `type`、`size`、`precision`、`scale`；写「—」表示没有标签，数据库里的列类型由 GORM 按 Go 类型决定。
- **约束与默认值**：来自标签，以及 GORM 的两个隐含规则——名为 `ID` 的整数主键默认自增，名为 `CreatedAt` / `UpdatedAt` 的时间列由 GORM 自动写入。
- **索引**：名字来自 `index` / `uniqueIndex` 标签；没起名时 GORM 生成 `idx_<表名>_<列名>`。

## mcp_server_templates

来源：`backend/internal/model/models_mcp.go:6-12`（结构体 `MCPServerTemplate`），5 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `definition` | `Definition` | `string` | `type:text` | 非空 | — |
| `published` | `Published` | `bool` | — | 非空；默认 `false` | `idx_mcp_server_templates_published` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

## mcp_connections

来源：`backend/internal/model/models_mcp.go:14-33`（结构体 `MCPConnection`），18 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | 非空 | `idx_mcp_connections_user_id` |
| `scope` | `Scope` | `string` | `size:16` | 非空 | `idx_mcp_connections_scope` |
| `template_id` | `TemplateID` | `string` | `size:36` | — | `idx_mcp_connections_template_id` |
| `name` | `Name` | `string` | `size:100` | 非空 | — |
| `transport` | `Transport` | `string` | `size:24` | 非空 | — |
| `server_url` | `ServerURL` | `string` | `type:text` | 非空 | — |
| `parameters_ciphertext` | `ParametersCiphertext` | `string` | `type:text` | 非空 | — |
| `enabled` | `Enabled` | `bool` | — | 非空；默认 `false` | `idx_mcp_connections_enabled` |
| `tools_json` | `ToolsJSON` | `string` | `type:text` | 非空；默认 `'[]'` | — |
| `tools_summary_json` | `ToolsSummaryJSON` | `string` | `type:text` | 非空；默认 `'[]'` | — |
| `allowed_tools_json` | `AllowedToolsJSON` | `string` | `type:text` | 非空；默认 `'[]'` | — |
| `allowed_user_ids_json` | `AllowedUserIDsJSON` | `string` | `type:text` | 非空；默认 `'[]'` | — |
| `tool_policies_json` | `ToolPoliciesJSON` | `string` | `type:text` | 非空；默认 `'{}'` | — |
| `revision` | `Revision` | `int64` | — | 非空；默认 `1` | — |
| `last_test_at` | `LastTestAt` | `*time.Time` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

## mcp_connection_grants

来源：`backend/internal/model/models_mcp.go:37-40`（结构体 `MCPConnectionGrant`），2 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `connection_id` | `ConnectionID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | 主键 | `idx_mcp_connection_grants_user_id` |

## mcp_storage_usages

来源：`backend/internal/model/models_mcp.go:42-45`（结构体 `MCPStorageUsage`），2 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `user_id` | `UserID` | `string` | `size:36` | 主键 | — |
| `bytes` | `Bytes` | `int64` | — | 非空；默认 `0` | — |

## mcp_tool_executions

来源：`backend/internal/model/models_mcp.go:49-59`（结构体 `MCPToolExecution`），9 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:64` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | 非空 | `idx_mcp_tool_executions_user_id` |
| `run_id` | `RunID` | `string` | `size:80` | 非空 | `idx_mcp_tool_executions_run_id` |
| `connection_id` | `ConnectionID` | `string` | `size:36` | 非空 | `idx_mcp_tool_executions_connection_id` |
| `fingerprint` | `Fingerprint` | `string` | `size:64` | 非空 | — |
| `status` | `Status` | `string` | `size:20` | 非空 | — |
| `result_json` | `ResultJSON` | `string` | `type:text` | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

## 来源

- [1] [oss] ddcat-ai/open-ai-canvas（MIT）commit `037b58332f972d37f3d37f5ac29c629d664079d4` 的 `backend/internal/model/`：各表的「来源」行给出结构体所在的文件与行号。表名、列名、索引名的派生规则与「哪些字段会成列」的判断，移植自 GORM v1.31.2 的 `schema/naming.go`、`schema/field.go`、`schema/index.go` 和 jinzhu/inflection v1.0.0。
