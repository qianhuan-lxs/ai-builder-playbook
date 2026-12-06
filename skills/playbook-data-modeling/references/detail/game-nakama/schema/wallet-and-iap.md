# Nakama 表结构：钱包与 IAP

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

## wallet_ledger

来源：`migrate/sql/20180103142001_initial_schema.sql:158-168`（sql-migrate 建表段），6 列。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `UUID` | 主键；非空；唯一 | — | — |
| `user_id` | `UUID` | 主键；非空；外键 → `users.id`（ON DELETE CASCADE） | — | — |
| `changeset` | `JSONB` | 非空 | — | — |
| `metadata` | `JSONB` | 非空 | — | — |
| `create_time` | `TIMESTAMPTZ` | 主键；非空；默认 `now()` | — | — |
| `update_time` | `TIMESTAMPTZ` | 非空；默认 `now()` | — | — |

## purchase

来源：`migrate/sql/20210416090601-purchase.sql:20-33`（sql-migrate 建表段），10 列。后续修改：`migrate/sql/20210416090601-purchase.sql:34-35`（+索引 purchase_user_id_purchase_time_transaction_id_idx）、`migrate/sql/20221027145900-subscription-raw-columns.sql:23-24`（+refund_time）、`migrate/sql/20230222172540-purchases-not-null-uid-1.sql:20-22`（-约束 purchase_user_id_fkey；-约束 fk_user_id_ref_users）、`migrate/sql/20230222172540-purchases-not-null-uid-2.sql:20-22`（user_id:SET NOT；user_id:SET DEFAULT）、`migrate/sql/20230222172540-purchases-not-null-uid-2.sql:27-28`（+外键 purchase_user_id_fkey）、`migrate/sql/20240725115145-purchase-index-change.sql:18-18`（-索引 purchase_user_id_purchase_time_transaction_id_idx）、`migrate/sql/20240725115145-purchase-index-change.sql:21-22`（+索引 purchase_time_user_id_transaction_id_idx）。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `create_time` | `TIMESTAMPTZ` | 非空；默认 `now()` | — | — |
| `environment` | `SMALLINT` | 非空；默认 `0` | — | Unknown(0), Sandbox(1), Production(2) |
| `product_id` | `VARCHAR(512)` | 非空 | — | — |
| `purchase_time` | `TIMESTAMPTZ` | 非空；默认 `now()` | `purchase_time_user_id_transaction_id_idx`（复合） | — |
| `raw_response` | `JSONB` | 非空；默认 `'{}'` | — | — |
| `store` | `SMALLINT` | 非空；默认 `0` | — | AppleAppStore(0), GooglePlay(1), Huawei(2) |
| `transaction_id` | `VARCHAR(512)` | 主键；非空；检查 `length(transaction_id) > 0` | `purchase_time_user_id_transaction_id_idx`（复合） | — |
| `update_time` | `TIMESTAMPTZ` | 非空；默认 `now()` | — | — |
| `user_id` | `UUID` | 非空；默认 `'00000000-0000-0000-0000-000000000000'`；外键 → `users.id`（ON DELETE SET DEFAULT） | `purchase_time_user_id_transaction_id_idx`（复合） | — |
| `refund_time` | `TIMESTAMPTZ` | 非空；默认 `'1970-01-01 00:00:00 UTC'` | — | — |

索引明细：

- `purchase_time_user_id_transaction_id_idx`：列 `purchase_time DESC`、`user_id DESC`、`transaction_id DESC`。

## subscription

来源：`migrate/sql/20220426122825-subscription.sql:18-31`（sql-migrate 建表段），12 列。后续修改：`migrate/sql/20220426122825-subscription.sql:32-33`（+索引 subscription_user_id_purchase_time_transaction_id_idx）、`migrate/sql/20221027145900-subscription-raw-columns.sql:18-21`（+raw_response；+raw_notification；+refund_time）、`migrate/sql/20230222172540-purchases-not-null-uid-1.sql:23-25`（-约束 subscription_user_id_fkey；-约束 fk_user_id_ref_users）、`migrate/sql/20230222172540-purchases-not-null-uid-2.sql:23-25`（user_id:SET NOT；user_id:SET DEFAULT）、`migrate/sql/20230222172540-purchases-not-null-uid-2.sql:29-30`（+外键 subscription_user_id_fkey）、`migrate/sql/20240725115145-purchase-index-change.sql:19-19`（-索引 subscription_user_id_purchase_time_transaction_id_idx）、`migrate/sql/20240725115145-purchase-index-change.sql:23-24`（+索引 subscription_time_user_id_transaction_id_idx）。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `original_transaction_id` | `VARCHAR(512)` | 主键；非空；检查 `length(original_transaction_id) > 0` | `subscription_time_user_id_transaction_id_idx`（复合） | — |
| `create_time` | `TIMESTAMPTZ` | 非空；默认 `now()` | — | — |
| `update_time` | `TIMESTAMPTZ` | 非空；默认 `now()` | — | — |
| `environment` | `SMALLINT` | 非空；默认 `0` | — | Unknown(0), Sandbox(1), Production(2) |
| `product_id` | `VARCHAR(512)` | 非空 | — | — |
| `purchase_time` | `TIMESTAMPTZ` | 非空；默认 `now()` | `subscription_time_user_id_transaction_id_idx`（复合） | — |
| `store` | `SMALLINT` | 非空；默认 `0` | — | AppleAppStore(0), GooglePlay(1), Huawei(2) |
| `user_id` | `UUID` | 非空；默认 `'00000000-0000-0000-0000-000000000000'`；外键 → `users.id`（ON DELETE SET DEFAULT） | `subscription_time_user_id_transaction_id_idx`（复合） | — |
| `expire_time` | `TIMESTAMPTZ` | 非空 | — | — |
| `raw_response` | `JSONB` | 非空；默认 `'{}'` | — | — |
| `raw_notification` | `JSONB` | 非空；默认 `'{}'` | — | — |
| `refund_time` | `TIMESTAMPTZ` | 非空；默认 `'1970-01-01 00:00:00 UTC'` | — | — |

索引明细：

- `subscription_time_user_id_transaction_id_idx`：列 `purchase_time DESC`、`user_id DESC`、`original_transaction_id DESC`。

## 来源

- [1] [oss] heroiclabs/nakama（Apache-2.0）commit `0425901` 的 `migrate/sql/`（20 个迁移文件）：各表的「来源」行给出建表语句的行号范围，表头说明用「路径:行号」列出之后改过它的迁移。
