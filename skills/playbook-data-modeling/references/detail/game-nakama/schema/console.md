# Nakama 表结构：管理控制台

> 表由 `migrate/sql/` 下 20 个 sql-migrate 迁移文件累积而成（仅 PostgreSQL 方言），本文件按迁移顺序只应用每个文件的 `-- +migrate Up` 段得到最终结构，再逐列照录，由 `scripts/extract/game-nakama.mjs` 从源码提取，不做概括。 [1]

> 基线：heroiclabs/nakama @ `0425901`（Apache-2.0，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 4 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列顺序**：建表语句里的声明顺序，迁移里 `ADD COLUMN` 的列追加在后面；`DROP COLUMN` 过的列不再出现。
- **类型**：照录迁移文件写法，如 `UUID`、`TIMESTAMPTZ`、`JSONB`、`BYTEA`、`SMALLINT`、`VARCHAR(128)`。
- **约束与默认值**：照录列内联与表级子句——`NOT NULL`、`DEFAULT`、`CHECK`、`UNIQUE`（含约束名）、`PRIMARY KEY`、`FOREIGN KEY ... ON DELETE`；`DEFAULT NULL` 等价于可空无默认，不重复标注。
- **索引**：这一格是 `CREATE INDEX` 建的二级索引；复合、DESC 排序、GIN 在表后「索引明细」展开。Nakama 没有用 `CREATE UNIQUE INDEX`，唯一性都来自 UNIQUE 约束。
- **说明**：建表语句行内的 `--` SQL 注释，照录原文（Postgres 迁移里没有列 COMMENT）。
- 迁移史里的 `purchase_receipt`（收据去重表，建表见 `20201005180855-console.sql:32`）在 `20210416090601-purchase.sql:18` 的 Up 段被 `purchase` 取代，最终 schema 无此表，本文件不收录。

## console_user

来源：`migrate/sql/20201005180855-console.sql:18-30`（sql-migrate 建表段），12 列。后续修改：`migrate/sql/20240801100859-add-console-user-mfa.sql:18-21`（+mfa_secret；+mfa_recovery_codes；+mfa_required）、`migrate/sql/20250926112031-console-fine-grained-acl.sql:18-18`（+acl）、`migrate/sql/20250926112031-console-fine-grained-acl.sql:29-29`（-role）。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `create_time` | `TIMESTAMPTZ` | 非空；默认 `now()` | — | — |
| `disable_time` | `TIMESTAMPTZ` | 非空；默认 `'1970-01-01 00:00:00 UTC'` | — | — |
| `email` | `VARCHAR(255)` | 非空；唯一（`console_user_email_uniq`） | — | — |
| `id` | `UUID` | 主键；非空 | — | — |
| `metadata` | `JSONB` | 非空；默认 `'{}'` | — | — |
| `password` | `BYTEA` | 检查 `length(password) < 32000` | — | — |
| `update_time` | `TIMESTAMPTZ` | 非空；默认 `now()` | — | — |
| `username` | `VARCHAR(128)` | 非空；唯一（`console_user_username_uniq`） | — | — |
| `mfa_secret` | `BYTEA` | — | — | — |
| `mfa_recovery_codes` | `BYTEA` | — | — | — |
| `mfa_required` | `BOOLEAN` | 默认 `FALSE` | — | — |
| `acl` | `JSONB` | 非空；默认 `'{"admin":false}'::JSONB` | — | — |

## console_audit_log

来源：`migrate/sql/20251015150737-add-user-notes-audit-acl-templates.sql:32-45`（sql-migrate 建表段），9 列。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `create_time` | `TIMESTAMPTZ` | 主键；非空；默认 `NOW()` | — | — |
| `id` | `UUID` | 主键；非空；唯一 | — | — |
| `console_user_id` | `UUID` | 非空 | — | — |
| `console_username` | `TEXT` | 主键；非空 | — | — |
| `email` | `TEXT` | 非空 | — | — |
| `action` | `TEXT` | 主键；非空 | — | — |
| `resource` | `TEXT` | 主键；非空 | — | — |
| `message` | `TEXT` | 非空 | — | — |
| `metadata` | `JSONB` | 非空；默认 `'{}'` | — | — |

## console_acl_template

来源：`migrate/sql/20251015150737-add-user-notes-audit-acl-templates.sql:47-56`（sql-migrate 建表段），6 列。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `UUID` | 主键；非空 | — | — |
| `name` | `VARCHAR(64)` | 非空；唯一（`template_name_uniq`）；检查 `length("name") > 0` | — | — |
| `description` | `VARCHAR(64)` | 非空；默认 `''` | — | — |
| `acl` | `JSONB` | 非空；默认 `'{}'` | — | — |
| `create_time` | `TIMESTAMPTZ` | 非空；默认 `now()` | — | — |
| `update_time` | `TIMESTAMPTZ` | 非空；默认 `now()` | — | — |

## setting

来源：`migrate/sql/20250703094700-add-console-settings.sql:18-24`（sql-migrate 建表段），3 列。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `name` | `VARCHAR(64)` | 主键；非空；唯一（`setting_name_uniq`）；检查 `length("name") > 0` | — | — |
| `value` | `JSONB` | 非空；默认 `'{}'` | — | — |
| `update_time` | `TIMESTAMPTZ` | 非空；默认 `now()` | — | — |

## 来源

- [1] [oss] heroiclabs/nakama（Apache-2.0）commit `0425901` 的 `migrate/sql/`（20 个迁移文件）：各表的「来源」行给出建表语句的行号范围，表头说明用「路径:行号」列出之后改过它的迁移。
