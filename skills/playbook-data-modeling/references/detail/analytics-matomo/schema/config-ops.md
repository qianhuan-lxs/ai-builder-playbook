# matomo 表结构：配置、会话与运维

> 表定义集中在 `core/Db/Schema/Mysql.php` 的 `getTablesCreateSql()`——31 张表的 MySQL 建表语句以 PHP 字符串数组逐表给出，新装执行的就是这份数组；本文件逐列照录，由 `scripts/extract/analytics-matomo.mjs` 从源码提取，不做概括。 [1]

> 基线：matomo-org/matomo @ `0a36ed9`（GPL-3.0，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 10 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：CREATE TABLE 里的列定义照录，列顺序就是建表顺序；`{$prefixTables}` 是运行时表前缀占位符（默认为空），表名照录不带前缀。
- **类型**：MySQL/MariaDB 的 DDL 类型照录（含 `UNSIGNED`、`CHARACTER SET` / `COLLATE`、括号里的空格）。整个项目只有 `core/Db/Schema/Mysql.php` 一份建表定义，`core/Db/Schema/Mariadb.php` 继承它、只改版本支持与查询行为，没有 PostgreSQL 等其他数据库的实现。
- **约束与默认值**：`NOT NULL` 写「非空」，`AUTO_INCREMENT` 写「自增」，`DEFAULT` 按字面照录（`'0'` 带引号、`0` 不带引号照旧，`DEFAULT NULL` 写「默认 `NULL`」）；没写 `NOT NULL` 即可空。全库没有 FOREIGN KEY 约束，引用一致性由代码维护。
- **索引**：`PRIMARY KEY` / `UNIQUE KEY|INDEX` / `INDEX` 的名字照录；`name(100)` 是前缀长度、`DESC` 是降序，在「索引明细」里展开；没起名的索引标注（无名），名字由 MySQL 生成。插件维度机制给 log_* 表动态加的列不在静态 CREATE TABLE 里（`core/Columns/Dimension.php`），本清单按全景口径只列静态定义。
- **来源**：每张表给 `getTablesCreateSql()` 数组条目的行号范围；两处由 PHP 常量拼接的列长度按常量值还原并在来源行注明。Matomo 为 GPL-3.0，本清单只照录事实、不复制建表语句。

## option

来源：`core/Db/Schema/Mysql.php:313-320`（getTablesCreateSql() 里的 CREATE TABLE），3 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `option_name` | `VARCHAR( 191 )` | 主键；非空 | — |
| `option_value` | `LONGTEXT` | 非空 | — |
| `autoload` | `TINYINT` | 非空；默认 `'1'` | `autoload` |

## plugin_setting

来源：`core/Db/Schema/Mysql.php:141-151`（getTablesCreateSql() 里的 CREATE TABLE），6 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `plugin_name` | `VARCHAR(60)` | 非空 | `INDEX（无名）`（复合） |
| `setting_name` | `VARCHAR(255)` | 非空 | — |
| `setting_value` | `LONGTEXT` | 非空 | — |
| `json_encoded` | `TINYINT UNSIGNED` | 非空；默认 `0` | — |
| `user_login` | `VARCHAR(100)` | 非空；默认 `''` | `INDEX（无名）`（复合） |
| `idplugin_setting` | `BIGINT UNSIGNED` | 主键；自增；非空 | — |

索引明细：

- 索引 （无名，名字由 MySQL 生成）：列 `plugin_name`、`user_login`。

## site_setting

来源：`core/Db/Schema/Mysql.php:153-163`（getTablesCreateSql() 里的 CREATE TABLE），6 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `idsite` | `INTEGER(10) UNSIGNED` | 非空 | `INDEX（无名）`（复合） |
| `plugin_name` | `VARCHAR(60)` | 非空 | `INDEX（无名）`（复合） |
| `setting_name` | `VARCHAR(255)` | 非空 | — |
| `setting_value` | `LONGTEXT` | 非空 | — |
| `json_encoded` | `TINYINT UNSIGNED` | 非空；默认 `0` | — |
| `idsite_setting` | `BIGINT UNSIGNED` | 主键；自增；非空 | — |

索引明细：

- 索引 （无名，名字由 MySQL 生成）：列 `idsite`、`plugin_name`。

## session

来源：`core/Db/Schema/Mysql.php:322-329`（getTablesCreateSql() 里的 CREATE TABLE），4 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `VARCHAR( 191 )` | 主键；非空 | — |
| `modified` | `INTEGER` | — | — |
| `lifetime` | `INTEGER` | — | — |
| `data` | `MEDIUMTEXT` | — | — |

## changes

来源：`core/Db/Schema/Mysql.php:461-473`（getTablesCreateSql() 里的 CREATE TABLE），8 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `idchange` | `INTEGER UNSIGNED` | 主键；自增；非空 | — |
| `created_time` | `DATETIME` | 非空 | — |
| `plugin_name` | `VARCHAR(60)` | 非空 | `unique_plugin_version_title`（唯一，复合） |
| `version` | `VARCHAR(20)` | 非空 | `unique_plugin_version_title`（唯一，复合） |
| `title` | `VARCHAR(255)` | 非空 | `unique_plugin_version_title`（唯一，复合） |
| `description` | `TEXT` | — | — |
| `link_name` | `VARCHAR(255)` | — | — |
| `link` | `VARCHAR(255)` | — | — |

索引明细：

- 唯一键 `unique_plugin_version_title`：列 `plugin_name`、`version`、`title`(100)。
- 前缀长度：`title(100)`（只索引前几个字符）。

## annotations

来源：`core/Db/Schema/Mysql.php:474-484`（getTablesCreateSql() 里的 CREATE TABLE），6 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `BIGINT UNSIGNED` | 主键；自增；非空 | — |
| `idsite` | `INTEGER UNSIGNED` | 非空 | `index_idsite_date`（复合） |
| `date` | `DATETIME` | 非空 | `index_idsite_date`（复合） |
| `note` | `TEXT` | 非空 | — |
| `starred` | `TINYINT(1)` | 非空；默认 `0` | — |
| `user` | `VARCHAR(100)` | 非空 | — |

索引明细：

- 索引 `index_idsite_date`：列 `idsite`、`date`。

## logger_message

来源：`core/Db/Schema/Mysql.php:189-197`（getTablesCreateSql() 里的 CREATE TABLE），5 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `idlogger_message` | `INTEGER UNSIGNED` | 主键；自增；非空 | — |
| `tag` | `VARCHAR(50)` | — | — |
| `timestamp` | `TIMESTAMP` | — | — |
| `level` | `VARCHAR(16)` | — | — |
| `message` | `TEXT` | — | — |

## brute_force_log

来源：`core/Db/Schema/Mysql.php:426-434`（getTablesCreateSql() 里的 CREATE TABLE），4 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id_brute_force_log` | `bigint(11)` | 主键；自增；非空 | — |
| `ip_address` | `VARCHAR(60)` | 默认 `NULL` | `index_ip_address` |
| `attempted_at` | `datetime` | 非空 | — |
| `login` | `VARCHAR(100)` | — | — |

## tracking_failure

来源：`core/Db/Schema/Mysql.php:436-443`（getTablesCreateSql() 里的 CREATE TABLE），4 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `idsite` | `BIGINT(20) UNSIGNED` | 主键；非空 | — |
| `idfailure` | `SMALLINT UNSIGNED` | 主键；非空 | — |
| `date_first_occurred` | `DATETIME` | 非空 | — |
| `request_url` | `MEDIUMTEXT` | 非空 | — |

索引明细：

- 主键（复合）：`idsite`、`idfailure`。

## log_profiling

来源：`core/Db/Schema/Mysql.php:303-311`（getTablesCreateSql() 里的 CREATE TABLE），4 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `query` | `TEXT` | 非空 | `query`（唯一） |
| `count` | `INTEGER UNSIGNED` | — | — |
| `sum_time_ms` | `FLOAT` | — | — |
| `idprofiling` | `BIGINT UNSIGNED` | 主键；自增；非空 | — |

索引明细：

- 唯一键 `query`：列 `query`(100)。
- 前缀长度：`query(100)`（只索引前几个字符）。

## 来源

- [1] [oss] matomo-org/matomo（GPL-3.0）commit `0a36ed9` 的 `core/Db/Schema/Mysql.php`（getTablesCreateSql()；archive 按月分表的动态建表与安装时跳过基表见 `core/DataAccess/ArchiveTableCreator.php` 与 `core/Db/Schema/Mysql.php:678-679`）：各表的「来源」行给出数组条目所在的行号。两处 PHP 常量拼接的列长度按 `core/Concurrency/Lock.php` 与 `plugins/UsersManager/Model.php` 的常量值还原。
