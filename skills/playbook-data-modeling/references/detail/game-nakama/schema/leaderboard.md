# Nakama 表结构：排行榜

> 表由 `migrate/sql/` 下 20 个 sql-migrate 迁移文件累积而成（仅 PostgreSQL 方言），本文件按迁移顺序只应用每个文件的 `-- +migrate Up` 段得到最终结构，再逐列照录，由 `scripts/extract/game-nakama.mjs` 从源码提取，不做概括。 [1]

> 基线：heroiclabs/nakama @ `0425901`（Apache-2.0，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 2 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列顺序**：建表语句里的声明顺序，迁移里 `ADD COLUMN` 的列追加在后面；`DROP COLUMN` 过的列不再出现。
- **类型**：照录迁移文件写法，如 `UUID`、`TIMESTAMPTZ`、`JSONB`、`BYTEA`、`SMALLINT`、`VARCHAR(128)`。
- **约束与默认值**：照录列内联与表级子句——`NOT NULL`、`DEFAULT`、`CHECK`、`UNIQUE`（含约束名）、`PRIMARY KEY`、`FOREIGN KEY ... ON DELETE`；`DEFAULT NULL` 等价于可空无默认，不重复标注。
- **索引**：这一格是 `CREATE INDEX` 建的二级索引；复合、DESC 排序、GIN 在表后「索引明细」展开。Nakama 没有用 `CREATE UNIQUE INDEX`，唯一性都来自 UNIQUE 约束。
- **说明**：建表语句行内的 `--` SQL 注释，照录原文（Postgres 迁移里没有列 COMMENT）。
- 迁移史里的 `purchase_receipt`（收据去重表，建表见 `20201005180855-console.sql:32`）在 `20210416090601-purchase.sql:18` 的 Up 段被 `purchase` 取代，最终 schema 无此表，本文件不收录。

## leaderboard

来源：`migrate/sql/20180103142001_initial_schema.sql:128-138`（sql-migrate 建表段），18 列。后续修改：`migrate/sql/20180805174141-tournaments.sql:18-28`（+category；+description；+duration；+end_time；+join_required；+max_size；+max_num_score；+title；+size；+start_time）、`migrate/sql/20180805174141-tournaments.sql:33-34`（+索引 duration_start_time_end_time_category_idx）、`migrate/sql/20230706095800-leaderboard-list-index.sql:18-19`（+索引 leaderboard_create_time_id_idx）、`migrate/sql/20240715155039-leaderboard-rank-enable.sql:18-18`（+enable_ranks）。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `VARCHAR(128)` | 主键；非空 | `leaderboard_create_time_id_idx`（复合） | — |
| `authoritative` | `BOOLEAN` | 非空；默认 `FALSE` | — | — |
| `sort_order` | `SMALLINT` | 非空；默认 `1` | — | asc(0), desc(1) |
| `operator` | `SMALLINT` | 非空；默认 `0` | — | best(0), set(1), increment(2), decrement(3) |
| `reset_schedule` | `VARCHAR(64)` | — | — | e.g. cron format: "* * * * * * *" |
| `metadata` | `JSONB` | 非空；默认 `'{}'` | — | — |
| `create_time` | `TIMESTAMPTZ` | 非空；默认 `now()` | `leaderboard_create_time_id_idx`（复合） | — |
| `category` | `SMALLINT` | 非空；默认 `0`；检查 `category >= 0` | `duration_start_time_end_time_category_idx`（复合） | — |
| `description` | `VARCHAR(255)` | 非空；默认 `''` | — | — |
| `duration` | `INT` | 非空；默认 `0`；检查 `duration >= 0` | `duration_start_time_end_time_category_idx`（复合） | — |
| `end_time` | `TIMESTAMPTZ` | 非空；默认 `'1970-01-01 00:00:00 UTC'` | `duration_start_time_end_time_category_idx`（复合） | — |
| `join_required` | `BOOLEAN` | 非空；默认 `FALSE` | — | — |
| `max_size` | `INT` | 非空；默认 `100000000`；检查 `max_size > 0` | — | — |
| `max_num_score` | `INT` | 非空；默认 `1000000`；检查 `max_num_score > 0` | — | — |
| `title` | `VARCHAR(255)` | 非空；默认 `''` | — | — |
| `size` | `INT` | 非空；默认 `0` | — | — |
| `start_time` | `TIMESTAMPTZ` | 非空；默认 `now()` | `duration_start_time_end_time_category_idx`（复合） | — |
| `enable_ranks` | `boolean` | 默认 `true` | — | — |

索引明细：

- `duration_start_time_end_time_category_idx`：列 `duration`、`start_time`、`end_time DESC`、`category`。
- `leaderboard_create_time_id_idx`：列 `create_time ASC`、`id ASC`。

## leaderboard_record

来源：`migrate/sql/20180103142001_initial_schema.sql:140-156`（sql-migrate 建表段），11 列。后续修改：`migrate/sql/20180805174141-tournaments.sql:30-31`（+max_num_score）、`migrate/sql/20180805174141-tournaments.sql:35-36`（+索引 owner_id_expiry_time_leaderboard_id_idx）。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `leaderboard_id` | `VARCHAR(128)` | 主键；非空；外键 → `leaderboard.id`（ON DELETE CASCADE） | `owner_id_expiry_time_leaderboard_id_idx`（复合） | — |
| `owner_id` | `UUID` | 主键；非空 | `owner_id_expiry_time_leaderboard_id_idx`（复合） | — |
| `username` | `VARCHAR(128)` | — | — | — |
| `score` | `BIGINT` | 主键；非空；默认 `0`；检查 `score >= 0` | — | — |
| `subscore` | `BIGINT` | 主键；非空；默认 `0`；检查 `subscore >= 0` | — | — |
| `num_score` | `INT` | 非空；默认 `1`；检查 `num_score >= 0` | — | — |
| `metadata` | `JSONB` | 非空；默认 `'{}'` | — | — |
| `create_time` | `TIMESTAMPTZ` | 非空；默认 `now()` | — | — |
| `update_time` | `TIMESTAMPTZ` | 非空；默认 `now()` | — | — |
| `expiry_time` | `TIMESTAMPTZ` | 主键；非空；默认 `'1970-01-01 00:00:00 UTC'` | `owner_id_expiry_time_leaderboard_id_idx`（复合） | — |
| `max_num_score` | `INT` | 非空；默认 `1000000`；检查 `max_num_score > 0` | — | — |

索引明细：

- 未命名唯一约束：列 `owner_id`、`leaderboard_id`、`expiry_time`。
- `owner_id_expiry_time_leaderboard_id_idx`：列 `owner_id`、`expiry_time`、`leaderboard_id`。

## 来源

- [1] [oss] heroiclabs/nakama（Apache-2.0）commit `0425901` 的 `migrate/sql/`（20 个迁移文件）：各表的「来源」行给出建表语句的行号范围，表头说明用「路径:行号」列出之后改过它的迁移。
