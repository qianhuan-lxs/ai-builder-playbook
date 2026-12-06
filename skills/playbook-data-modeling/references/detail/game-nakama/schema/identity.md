# Nakama 表结构：身份与账号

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

## users

来源：`migrate/sql/20180103142001_initial_schema.sql:18-43`（sql-migrate 建表段），23 列。后续修改：`migrate/sql/20200116134800-facebook-instant-games.sql:18-19`（+facebook_instant_game_id）、`migrate/sql/20200615102232-apple.sql:18-19`（+apple_id）、`migrate/sql/20260319134532-add-display-name-index.sql:22-22`（+索引 users_display_name_idx）。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `UUID` | 主键；非空 | — | — |
| `username` | `VARCHAR(128)` | 非空；唯一（`users_username_key`） | — | — |
| `display_name` | `VARCHAR(255)` | — | `users_display_name_idx` | — |
| `avatar_url` | `VARCHAR(512)` | — | — | — |
| `lang_tag` | `VARCHAR(18)` | 非空；默认 `'en'` | — | — |
| `location` | `VARCHAR(255)` | — | — | e.g. "San Francisco, CA" |
| `timezone` | `VARCHAR(255)` | — | — | e.g. "Pacific Time (US & Canada)" |
| `metadata` | `JSONB` | 非空；默认 `'{}'` | — | — |
| `wallet` | `JSONB` | 非空；默认 `'{}'` | — | — |
| `email` | `VARCHAR(255)` | 唯一 | — | — |
| `password` | `BYTEA` | 检查 `length(password) < 32000` | — | — |
| `facebook_id` | `VARCHAR(128)` | 唯一 | — | — |
| `google_id` | `VARCHAR(128)` | 唯一 | — | — |
| `gamecenter_id` | `VARCHAR(128)` | 唯一 | — | — |
| `steam_id` | `VARCHAR(128)` | 唯一 | — | — |
| `custom_id` | `VARCHAR(128)` | 唯一 | — | — |
| `edge_count` | `INT` | 非空；默认 `0`；检查 `edge_count >= 0` | — | — |
| `create_time` | `TIMESTAMPTZ` | 非空；默认 `now()` | — | — |
| `update_time` | `TIMESTAMPTZ` | 非空；默认 `now()` | — | — |
| `verify_time` | `TIMESTAMPTZ` | 非空；默认 `'1970-01-01 00:00:00 UTC'` | — | — |
| `disable_time` | `TIMESTAMPTZ` | 非空；默认 `'1970-01-01 00:00:00 UTC'` | — | — |
| `facebook_instant_game_id` | `VARCHAR(128)` | 唯一 | — | — |
| `apple_id` | `VARCHAR(128)` | 唯一 | — | — |

索引明细：

- `users_display_name_idx`（GIN）：列 `display_name gin_trgm_ops`。

## user_device

来源：`migrate/sql/20180103142001_initial_schema.sql:50-58`（sql-migrate 建表段），9 列。后续修改：`migrate/sql/20201005180855-console.sql:49-55`（+preferences；+push_token_amazon；+push_token_android；+push_token_huawei；+push_token_ios；+push_token_web）、`migrate/sql/20260819141500-add-user-provider.sql:18-18`（+provider）。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `VARCHAR(128)` | 主键；非空 | — | — |
| `user_id` | `UUID` | 非空；外键 → `users.id`（ON DELETE CASCADE） | — | — |
| `preferences` | `JSONB` | 非空；默认 `'{}'` | — | — |
| `push_token_amazon` | `VARCHAR(512)` | 非空；默认 `''` | — | — |
| `push_token_android` | `VARCHAR(512)` | 非空；默认 `''` | — | — |
| `push_token_huawei` | `VARCHAR(512)` | 非空；默认 `''` | — | — |
| `push_token_ios` | `VARCHAR(512)` | 非空；默认 `''` | — | — |
| `push_token_web` | `VARCHAR(512)` | 非空；默认 `''` | — | — |
| `provider` | `VARCHAR(128)` | 非空；默认 `''` | — | — |

索引明细：

- 未命名唯一约束：列 `user_id`、`id`。

## user_tombstone

来源：`migrate/sql/20180103142001_initial_schema.sql:170-175`（sql-migrate 建表段），2 列。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `user_id` | `UUID` | 主键；非空；唯一 | — | — |
| `create_time` | `TIMESTAMPTZ` | 主键；非空；默认 `now()` | — | — |

## users_notes

来源：`migrate/sql/20251015150737-add-user-notes-audit-acl-templates.sql:18-30`（sql-migrate 建表段），7 列。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `UUID` | 主键；非空；唯一 | — | — |
| `user_id` | `UUID` | 主键；非空；外键 → `users.id`（ON DELETE CASCADE） | — | — |
| `create_time` | `TIMESTAMPTZ` | 主键；非空；默认 `NOW()` | — | — |
| `update_time` | `TIMESTAMPTZ` | 非空；默认 `NOW()` | — | — |
| `note` | `TEXT` | 非空 | — | — |
| `create_id` | `UUID` | — | — | — |
| `update_id` | `UUID` | — | — | — |

## 来源

- [1] [oss] heroiclabs/nakama（Apache-2.0）commit `0425901` 的 `migrate/sql/`（20 个迁移文件）：各表的「来源」行给出建表语句的行号范围，表头说明用「路径:行号」列出之后改过它的迁移。
