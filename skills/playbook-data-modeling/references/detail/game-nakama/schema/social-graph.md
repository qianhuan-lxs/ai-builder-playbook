# Nakama 表结构：社交图谱

> 表由 `migrate/sql/` 下 20 个 sql-migrate 迁移文件累积而成（仅 PostgreSQL 方言），本文件按迁移顺序只应用每个文件的 `-- +migrate Up` 段得到最终结构，再逐列照录，由 `scripts/extract/game-nakama.mjs` 从源码提取，不做概括。 [1]

> 基线：heroiclabs/nakama @ `0425901`（Apache-2.0，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 3 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列顺序**：建表语句里的声明顺序，迁移里 `ADD COLUMN` 的列追加在后面；`DROP COLUMN` 过的列不再出现。
- **类型**：照录迁移文件写法，如 `UUID`、`TIMESTAMPTZ`、`JSONB`、`BYTEA`、`SMALLINT`、`VARCHAR(128)`。
- **约束与默认值**：照录列内联与表级子句——`NOT NULL`、`DEFAULT`、`CHECK`、`UNIQUE`（含约束名）、`PRIMARY KEY`、`FOREIGN KEY ... ON DELETE`；`DEFAULT NULL` 等价于可空无默认，不重复标注。
- **索引**：这一格是 `CREATE INDEX` 建的二级索引；复合、DESC 排序、GIN 在表后「索引明细」展开。Nakama 没有用 `CREATE UNIQUE INDEX`，唯一性都来自 UNIQUE 约束。
- **说明**：建表语句行内的 `--` SQL 注释，照录原文（Postgres 迁移里没有列 COMMENT）。
- 迁移史里的 `purchase_receipt`（收据去重表，建表见 `20201005180855-console.sql:32`）在 `20210416090601-purchase.sql:18` 的 Up 段被 `purchase` 取代，最终 schema 无此表，本文件不收录。

## user_edge

来源：`migrate/sql/20180103142001_initial_schema.sql:60-72`（sql-migrate 建表段），6 列。后续修改：`migrate/sql/20180103142001_initial_schema.sql:73-73`（+索引 user_edge_auto_index_fk_destination_id_ref_users）、`migrate/sql/20250113112512_add_user_edge_metadata.sql:18-19`（+metadata）。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `source_id` | `UUID` | 主键；非空；外键 → `users.id`（ON DELETE CASCADE）；检查 `source_id <> '00000000-0000-0000-0000-000000000000'` | — | — |
| `position` | `BIGINT` | 主键；非空 | — | Used for sort order on rows. |
| `update_time` | `TIMESTAMPTZ` | 非空；默认 `now()` | — | — |
| `destination_id` | `UUID` | 非空；外键 → `users.id`（ON DELETE CASCADE）；检查 `destination_id <> '00000000-0000-0000-0000-000000000000'` | `user_edge_auto_index_fk_destination_id_ref_users` | — |
| `state` | `SMALLINT` | 主键；非空；默认 `0` | — | friend(0), invite_sent(1), invite_received(2), blocked(3) |
| `metadata` | `JSONB` | 非空；默认 `'{}'` | — | — |

索引明细：

- 未命名唯一约束：列 `source_id`、`destination_id`。

## groups

来源：`migrate/sql/20180103142001_initial_schema.sql:177-194`（sql-migrate 建表段），13 列。后续修改：`migrate/sql/20180103142001_initial_schema.sql:195-195`（+索引 edge_count_update_time_id_idx）、`migrate/sql/20180103142001_initial_schema.sql:196-196`（+索引 update_time_edge_count_id_idx）。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `UUID` | 主键；非空；唯一 | `edge_count_update_time_id_idx`（复合） `update_time_edge_count_id_idx`（复合） | — |
| `creator_id` | `UUID` | 非空 | — | — |
| `name` | `VARCHAR(255)` | 非空；唯一（`groups_name_key`） | — | — |
| `description` | `VARCHAR(255)` | — | — | — |
| `avatar_url` | `VARCHAR(512)` | — | — | — |
| `lang_tag` | `VARCHAR(18)` | 主键；非空；默认 `'en'` | — | — |
| `metadata` | `JSONB` | 非空；默认 `'{}'` | — | — |
| `state` | `SMALLINT` | 非空；默认 `0`；检查 `state >= 0` | — | open(0), closed(1) |
| `edge_count` | `INT` | 主键；非空；默认 `0`；检查 `edge_count >= 1 AND edge_count <= max_count` | `edge_count_update_time_id_idx`（复合） `update_time_edge_count_id_idx`（复合） | — |
| `max_count` | `INT` | 非空；默认 `100`；检查 `max_count >= 1` | — | — |
| `create_time` | `TIMESTAMPTZ` | 非空；默认 `now()` | — | — |
| `update_time` | `TIMESTAMPTZ` | 非空；默认 `now()` | `edge_count_update_time_id_idx`（复合） `update_time_edge_count_id_idx`（复合） | — |
| `disable_time` | `TIMESTAMPTZ` | 主键；非空；默认 `'1970-01-01 00:00:00 UTC'` | `edge_count_update_time_id_idx`（复合） `update_time_edge_count_id_idx`（复合） | — |

索引明细：

- `edge_count_update_time_id_idx`：列 `disable_time`、`edge_count`、`update_time`、`id`。
- `update_time_edge_count_id_idx`：列 `disable_time`、`update_time`、`edge_count`、`id`。

## group_edge

来源：`migrate/sql/20180103142001_initial_schema.sql:198-208`（sql-migrate 建表段），5 列。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `source_id` | `UUID` | 主键；非空；检查 `source_id <> '00000000-0000-0000-0000-000000000000'` | — | — |
| `position` | `BIGINT` | 主键；非空 | — | Used for sort order on rows. |
| `update_time` | `TIMESTAMPTZ` | 非空；默认 `now()` | — | — |
| `destination_id` | `UUID` | 非空；检查 `destination_id <> '00000000-0000-0000-0000-000000000000'` | — | — |
| `state` | `SMALLINT` | 主键；非空；默认 `0` | — | superadmin(0), admin(1), member(2), join_request(3), banned(4) |

索引明细：

- 未命名唯一约束：列 `source_id`、`destination_id`。

## 来源

- [1] [oss] heroiclabs/nakama（Apache-2.0）commit `0425901` 的 `migrate/sql/`（20 个迁移文件）：各表的「来源」行给出建表语句的行号范围，表头说明用「路径:行号」列出之后改过它的迁移。
