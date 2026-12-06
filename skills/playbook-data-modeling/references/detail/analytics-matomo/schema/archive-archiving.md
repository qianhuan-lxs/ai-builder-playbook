# matomo 表结构：报表归档与调度

> 表定义集中在 `core/Db/Schema/Mysql.php` 的 `getTablesCreateSql()`——31 张表的 MySQL 建表语句以 PHP 字符串数组逐表给出，新装执行的就是这份数组；本文件逐列照录，由 `scripts/extract/analytics-matomo.mjs` 从源码提取，不做概括。 [1]

> 基线：matomo-org/matomo @ `0a36ed9`（GPL-3.0，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 7 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：CREATE TABLE 里的列定义照录，列顺序就是建表顺序；`{$prefixTables}` 是运行时表前缀占位符（默认为空），表名照录不带前缀。
- **类型**：MySQL/MariaDB 的 DDL 类型照录（含 `UNSIGNED`、`CHARACTER SET` / `COLLATE`、括号里的空格）。整个项目只有 `core/Db/Schema/Mysql.php` 一份建表定义，`core/Db/Schema/Mariadb.php` 继承它、只改版本支持与查询行为，没有 PostgreSQL 等其他数据库的实现。
- **约束与默认值**：`NOT NULL` 写「非空」，`AUTO_INCREMENT` 写「自增」，`DEFAULT` 按字面照录（`'0'` 带引号、`0` 不带引号照旧，`DEFAULT NULL` 写「默认 `NULL`」）；没写 `NOT NULL` 即可空。全库没有 FOREIGN KEY 约束，引用一致性由代码维护。
- **索引**：`PRIMARY KEY` / `UNIQUE KEY|INDEX` / `INDEX` 的名字照录；`name(100)` 是前缀长度、`DESC` 是降序，在「索引明细」里展开；没起名的索引标注（无名），名字由 MySQL 生成。插件维度机制给 log_* 表动态加的列不在静态 CREATE TABLE 里（`core/Columns/Dimension.php`），本清单按全景口径只列静态定义。
- **来源**：每张表给 `getTablesCreateSql()` 数组条目的行号范围；两处由 PHP 常量拼接的列长度按常量值还原并在来源行注明。Matomo 为 GPL-3.0，本清单只照录事实、不复制建表语句。

## archive_numeric

来源：`core/Db/Schema/Mysql.php:331-344`（getTablesCreateSql() 里的 CREATE TABLE），8 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `idarchive` | `INTEGER UNSIGNED` | 主键；非空 | — |
| `name` | `VARCHAR(190)` | 主键；非空 | `index_idsite_dates_period`（复合） |
| `idsite` | `INTEGER UNSIGNED` | — | `index_idsite_dates_period`（复合） |
| `date1` | `DATE` | — | `index_idsite_dates_period`（复合） |
| `date2` | `DATE` | — | `index_idsite_dates_period`（复合） |
| `period` | `TINYINT UNSIGNED` | — | `index_idsite_dates_period`（复合） `index_period_archived`（复合） |
| `ts_archived` | `DATETIME` | — | `index_period_archived`（复合） |
| `value` | `DOUBLE` | — | — |

索引明细：

- 主键（复合）：`idarchive`、`name`。
- 索引 `index_idsite_dates_period`：列 `idsite`、`date1`、`date2`、`period`、`name`(6)。
- 索引 `index_period_archived`：列 `period`、`ts_archived`。

## archive_blob

来源：`core/Db/Schema/Mysql.php:346-358`（getTablesCreateSql() 里的 CREATE TABLE），8 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `idarchive` | `INTEGER UNSIGNED` | 主键；非空 | — |
| `name` | `VARCHAR(190)` | 主键；非空 | — |
| `idsite` | `INTEGER UNSIGNED` | — | — |
| `date1` | `DATE` | — | — |
| `date2` | `DATE` | — | — |
| `period` | `TINYINT UNSIGNED` | — | `index_period_archived`（复合） |
| `ts_archived` | `DATETIME` | — | `index_period_archived`（复合） |
| `value` | `LONGBLOB` | — | — |

索引明细：

- 主键（复合）：`idarchive`、`name`。
- 索引 `index_period_archived`：列 `period`、`ts_archived`。

## archiving_metrics

来源：`core/Db/Schema/Mysql.php:360-378`（getTablesCreateSql() 里的 CREATE TABLE），12 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `metadataid` | `BIGINT UNSIGNED` | 主键；自增；非空 | — |
| `idarchive` | `BIGINT UNSIGNED` | 非空 | `index_idarchive` |
| `idsite` | `INTEGER UNSIGNED` | 非空 | `index_idsite_archive_name`（复合） `index_idsite_date1_period`（复合） |
| `archive_name` | `VARCHAR(255)` | 非空 | `index_idsite_archive_name`（复合） |
| `date1` | `DATE` | 非空 | `index_idsite_date1_period`（复合） |
| `date2` | `DATE` | 非空 | — |
| `period` | `TINYINT UNSIGNED` | 非空 | `index_idsite_date1_period`（复合） |
| `ts_started` | `DATETIME` | 非空 | — |
| `ts_finished` | `DATETIME` | 非空 | — |
| `total_time` | `BIGINT UNSIGNED` | 非空 | — |
| `total_time_exclusive` | `BIGINT UNSIGNED` | 非空 | — |
| `is_temporary` | `TINYINT(1) UNSIGNED` | 非空；默认 `0` | — |

索引明细：

- 索引 `index_idsite_archive_name`：列 `idsite`、`archive_name`。
- 索引 `index_idsite_date1_period`：列 `idsite`、`date1`、`period`。

## archive_invalidations

来源：`core/Db/Schema/Mysql.php:380-398`（getTablesCreateSql() 里的 CREATE TABLE），13 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `idinvalidation` | `BIGINT UNSIGNED` | 主键；自增；非空 | — |
| `idarchive` | `INTEGER UNSIGNED` | — | — |
| `name` | `VARCHAR(255)` | 非空 | — |
| `idsite` | `INTEGER UNSIGNED` | 非空 | `index_idsite_dates_period_name`（复合） `index_idsite_status_date1_period`（复合） |
| `date1` | `DATE` | 非空 | `index_idsite_dates_period_name`（复合） `index_idsite_status_date1_period`（复合） |
| `date2` | `DATE` | 非空 | — |
| `period` | `TINYINT UNSIGNED` | 非空 | `index_idsite_dates_period_name`（复合） `index_idsite_status_date1_period`（复合） |
| `ts_invalidated` | `DATETIME` | — | — |
| `ts_started` | `DATETIME` | — | — |
| `status` | `TINYINT(1) UNSIGNED` | 默认 `0` | `index_idsite_status_date1_period`（复合） |
| `report` | `VARCHAR(255)` | — | — |
| `processing_host` | `VARCHAR(100)` | 默认 `NULL` | — |
| `process_id` | `VARCHAR(15)` | 默认 `NULL` | — |

索引明细：

- 索引 `index_idsite_dates_period_name`：列 `idsite`、`date1`、`period`。
- 索引 `index_idsite_status_date1_period`：列 `idsite`、`status`、`date1`、`period`。

## archive_failures

来源：`core/Db/Schema/Mysql.php:400-417`（getTablesCreateSql() 里的 CREATE TABLE），13 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `idfailure` | `BIGINT UNSIGNED` | 主键；自增；非空 | — |
| `idsite` | `INTEGER UNSIGNED` | 非空 | `unique_archive`（唯一，复合） |
| `name` | `VARCHAR(255)` | 非空 | — |
| `period` | `TINYINT UNSIGNED` | 非空 | `unique_archive`（唯一，复合） |
| `date1` | `DATE` | 非空 | `unique_archive`（唯一，复合） |
| `date2` | `DATE` | 非空 | `unique_archive`（唯一，复合） |
| `report` | `VARCHAR(255)` | 非空；默认 `''` | — |
| `archive_hash` | `CHAR(32)` | 非空 | `unique_archive`（唯一，复合） |
| `attempts` | `SMALLINT UNSIGNED` | 非空；默认 `0` | — |
| `last_error` | `TEXT` | — | — |
| `ts_first_failed` | `DATETIME` | 非空 | — |
| `ts_last_failed` | `DATETIME` | 非空 | — |
| `ts_retry_after` | `DATETIME` | 非空 | — |

索引明细：

- 唯一键 `unique_archive`：列 `idsite`、`archive_hash`、`period`、`date1`、`date2`。

## sequence

来源：`core/Db/Schema/Mysql.php:419-424`（getTablesCreateSql() 里的 CREATE TABLE），2 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `name` | `VARCHAR(120)` | 主键；非空 | — |
| `value` | `BIGINT(20) UNSIGNED` | 非空 | — |

## locks

来源：`core/Db/Schema/Mysql.php:444-450`（getTablesCreateSql() 里的 CREATE TABLE），3 列。列长度由 PHP 常量拼接：`Lock::MAX_KEY_LEN`（`core/Concurrency/Lock.php:17`）= 70，已按值还原。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `key` | `VARCHAR(70)` | 主键；非空 | — |
| `value` | `VARCHAR(255)` | 默认 `NULL` | — |
| `expiry_time` | `BIGINT UNSIGNED` | 默认 `9999999999` | — |

## 来源

- [1] [oss] matomo-org/matomo（GPL-3.0）commit `0a36ed9` 的 `core/Db/Schema/Mysql.php`（getTablesCreateSql()；archive 按月分表的动态建表与安装时跳过基表见 `core/DataAccess/ArchiveTableCreator.php` 与 `core/Db/Schema/Mysql.php:678-679`）：各表的「来源」行给出数组条目所在的行号。两处 PHP 常量拼接的列长度按 `core/Concurrency/Lock.php` 与 `plugins/UsersManager/Model.php` 的常量值还原。
