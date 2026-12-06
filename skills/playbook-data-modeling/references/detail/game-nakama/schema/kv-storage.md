# Nakama 表结构：KV 存储

> 表由 `migrate/sql/` 下 20 个 sql-migrate 迁移文件累积而成（仅 PostgreSQL 方言），本文件按迁移顺序只应用每个文件的 `-- +migrate Up` 段得到最终结构，再逐列照录，由 `scripts/extract/game-nakama.mjs` 从源码提取，不做概括。 [1]

> 基线：heroiclabs/nakama @ `0425901`（Apache-2.0，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 1 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列顺序**：建表语句里的声明顺序，迁移里 `ADD COLUMN` 的列追加在后面；`DROP COLUMN` 过的列不再出现。
- **类型**：照录迁移文件写法，如 `UUID`、`TIMESTAMPTZ`、`JSONB`、`BYTEA`、`SMALLINT`、`VARCHAR(128)`。
- **约束与默认值**：照录列内联与表级子句——`NOT NULL`、`DEFAULT`、`CHECK`、`UNIQUE`（含约束名）、`PRIMARY KEY`、`FOREIGN KEY ... ON DELETE`；`DEFAULT NULL` 等价于可空无默认，不重复标注。
- **索引**：这一格是 `CREATE INDEX` 建的二级索引；复合、DESC 排序、GIN 在表后「索引明细」展开。Nakama 没有用 `CREATE UNIQUE INDEX`，唯一性都来自 UNIQUE 约束。
- **说明**：建表语句行内的 `--` SQL 注释，照录原文（Postgres 迁移里没有列 COMMENT）。
- 迁移史里的 `purchase_receipt`（收据去重表，建表见 `20201005180855-console.sql:32`）在 `20210416090601-purchase.sql:18` 的 Up 段被 `purchase` 取代，最终 schema 无此表，本文件不收录。

## storage

来源：`migrate/sql/20180103142001_initial_schema.sql:89-102`（sql-migrate 建表段），9 列。后续修改：`migrate/sql/20180103142001_initial_schema.sql:103-103`（+索引 collection_read_user_id_key_idx）、`migrate/sql/20180103142001_initial_schema.sql:104-104`（+索引 collection_read_key_user_id_idx）、`migrate/sql/20180103142001_initial_schema.sql:105-105`（+索引 collection_user_id_read_key_idx）、`migrate/sql/20180103142001_initial_schema.sql:106-106`（+索引 storage_auto_index_fk_user_id_ref_users）。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `collection` | `VARCHAR(128)` | 主键；非空 | `collection_read_user_id_key_idx`（复合） `collection_read_key_user_id_idx`（复合） `collection_user_id_read_key_idx`（复合） | — |
| `key` | `VARCHAR(128)` | 主键；非空 | `collection_read_user_id_key_idx`（复合） `collection_read_key_user_id_idx`（复合） `collection_user_id_read_key_idx`（复合） | — |
| `user_id` | `UUID` | 主键；非空；外键 → `users.id`（ON DELETE CASCADE） | `collection_read_user_id_key_idx`（复合） `collection_read_key_user_id_idx`（复合） `collection_user_id_read_key_idx`（复合） `storage_auto_index_fk_user_id_ref_users` | — |
| `value` | `JSONB` | 非空；默认 `'{}'` | — | — |
| `version` | `VARCHAR(32)` | 非空 | — | md5 hash of value object. |
| `read` | `SMALLINT` | 非空；默认 `1`；检查 `read >= 0` | `collection_read_user_id_key_idx`（复合） `collection_read_key_user_id_idx`（复合） `collection_user_id_read_key_idx`（复合） | — |
| `write` | `SMALLINT` | 非空；默认 `1`；检查 `write >= 0` | — | — |
| `create_time` | `TIMESTAMPTZ` | 非空；默认 `now()` | — | — |
| `update_time` | `TIMESTAMPTZ` | 非空；默认 `now()` | — | — |

索引明细：

- `collection_read_user_id_key_idx`：列 `collection`、`read`、`user_id`、`key`。
- `collection_read_key_user_id_idx`：列 `collection`、`read`、`key`、`user_id`。
- `collection_user_id_read_key_idx`：列 `collection`、`user_id`、`read`、`key`。

## 来源

- [1] [oss] heroiclabs/nakama（Apache-2.0）commit `0425901` 的 `migrate/sql/`（20 个迁移文件）：各表的「来源」行给出建表语句的行号范围，表头说明用「路径:行号」列出之后改过它的迁移。
