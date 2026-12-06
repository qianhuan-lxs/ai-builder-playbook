# matomo 表结构：追踪日志

> 表定义集中在 `core/Db/Schema/Mysql.php` 的 `getTablesCreateSql()`——31 张表的 MySQL 建表语句以 PHP 字符串数组逐表给出，新装执行的就是这份数组；本文件逐列照录，由 `scripts/extract/analytics-matomo.mjs` 从源码提取，不做概括。 [1]

> 基线：matomo-org/matomo @ `0a36ed9`（GPL-3.0，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 6 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：CREATE TABLE 里的列定义照录，列顺序就是建表顺序；`{$prefixTables}` 是运行时表前缀占位符（默认为空），表名照录不带前缀。
- **类型**：MySQL/MariaDB 的 DDL 类型照录（含 `UNSIGNED`、`CHARACTER SET` / `COLLATE`、括号里的空格）。整个项目只有 `core/Db/Schema/Mysql.php` 一份建表定义，`core/Db/Schema/Mariadb.php` 继承它、只改版本支持与查询行为，没有 PostgreSQL 等其他数据库的实现。
- **约束与默认值**：`NOT NULL` 写「非空」，`AUTO_INCREMENT` 写「自增」，`DEFAULT` 按字面照录（`'0'` 带引号、`0` 不带引号照旧，`DEFAULT NULL` 写「默认 `NULL`」）；没写 `NOT NULL` 即可空。全库没有 FOREIGN KEY 约束，引用一致性由代码维护。
- **索引**：`PRIMARY KEY` / `UNIQUE KEY|INDEX` / `INDEX` 的名字照录；`name(100)` 是前缀长度、`DESC` 是降序，在「索引明细」里展开；没起名的索引标注（无名），名字由 MySQL 生成。插件维度机制给 log_* 表动态加的列不在静态 CREATE TABLE 里（`core/Columns/Dimension.php`），本清单按全景口径只列静态定义。
- **来源**：每张表给 `getTablesCreateSql()` 数组条目的行号范围；两处由 PHP 常量拼接的列长度按常量值还原并在来源行注明。Matomo 为 GPL-3.0，本清单只照录事实、不复制建表语句。

## log_visit

来源：`core/Db/Schema/Mysql.php:210-222`（getTablesCreateSql() 里的 CREATE TABLE），6 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `idvisit` | `BIGINT(10) UNSIGNED` | 主键；自增；非空 | — |
| `idsite` | `INTEGER(10) UNSIGNED` | 非空 | `index_idsite_config_datetime`（复合） `index_idsite_datetime`（复合） `index_idsite_idvisitor_time`（复合） |
| `idvisitor` | `BINARY(8)` | 非空 | `index_idsite_idvisitor_time`（复合） |
| `visit_last_action_time` | `DATETIME` | 非空 | `index_idsite_config_datetime`（复合） `index_idsite_datetime`（复合） `index_idsite_idvisitor_time`（复合） |
| `config_id` | `BINARY(8)` | 非空 | `index_idsite_config_datetime`（复合） |
| `location_ip` | `VARBINARY(16)` | 非空 | — |

索引明细：

- 索引 `index_idsite_config_datetime`：列 `idsite`、`config_id`、`visit_last_action_time`。
- 索引 `index_idsite_datetime`：列 `idsite`、`visit_last_action_time`。
- 索引 `index_idsite_idvisitor_time`：列 `idsite`、`idvisitor`、`visit_last_action_time` DESC；DESC 为降序索引。

## log_link_visit_action

来源：`core/Db/Schema/Mysql.php:269-281`（getTablesCreateSql() 里的 CREATE TABLE），8 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `idlink_va` | `BIGINT(10) UNSIGNED` | 主键；自增；非空 | — |
| `idsite` | `int(10) UNSIGNED` | 非空 | — |
| `idvisitor` | `BINARY(8)` | 非空 | — |
| `idvisit` | `BIGINT(10) UNSIGNED` | 非空 | `index_idvisit` |
| `idaction_url_ref` | `INTEGER(10) UNSIGNED` | 默认 `0` | — |
| `idaction_name_ref` | `INTEGER(10) UNSIGNED` | — | — |
| `custom_float` | `DOUBLE` | 默认 `NULL` | — |
| `pageview_position` | `MEDIUMINT UNSIGNED` | 默认 `NULL` | — |

## log_action

来源：`core/Db/Schema/Mysql.php:199-208`（getTablesCreateSql() 里的 CREATE TABLE），5 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `idaction` | `INTEGER(10) UNSIGNED` | 主键；自增；非空 | — |
| `name` | `VARCHAR(4096)` | — | — |
| `hash` | `INTEGER(10) UNSIGNED` | 非空 | `index_type_hash`（复合） |
| `type` | `TINYINT UNSIGNED` | — | `index_type_hash`（复合） |
| `url_prefix` | `TINYINT(2)` | — | — |

索引明细：

- 索引 `index_type_hash`：列 `type`、`hash`。

## log_conversion

来源：`core/Db/Schema/Mysql.php:245-267`（getTablesCreateSql() 里的 CREATE TABLE），17 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `idvisit` | `BIGINT(10) unsigned` | 主键；非空 | — |
| `idsite` | `int(10) unsigned` | 非空 | `unique_idsite_idorder`（唯一，复合） `index_idsite_datetime`（复合） |
| `idvisitor` | `BINARY(8)` | 非空 | — |
| `server_time` | `datetime` | 非空 | `index_idsite_datetime`（复合） |
| `idaction_url` | `INTEGER(10) UNSIGNED` | 默认 `NULL` | — |
| `idlink_va` | `BIGINT(10) UNSIGNED` | 默认 `NULL` | — |
| `idgoal` | `int(10)` | 主键；非空 | — |
| `buster` | `int unsigned` | 主键；非空 | — |
| `idorder` | `varchar(100)` | 默认 `NULL` | `unique_idsite_idorder`（唯一，复合） |
| `items` | `SMALLINT UNSIGNED` | 默认 `NULL` | — |
| `url` | `VARCHAR(4096)` | 非空 | — |
| `revenue` | `DOUBLE` | 默认 `NULL` | — |
| `revenue_shipping` | `DOUBLE` | 默认 `NULL` | — |
| `revenue_subtotal` | `DOUBLE` | 默认 `NULL` | — |
| `revenue_tax` | `DOUBLE` | 默认 `NULL` | — |
| `revenue_discount` | `DOUBLE` | 默认 `NULL` | — |
| `pageviews_before` | `SMALLINT UNSIGNED` | 默认 `NULL` | — |

索引明细：

- 主键（复合）：`idvisit`、`idgoal`、`buster`。
- 唯一键 `unique_idsite_idorder`：列 `idsite`、`idorder`。
- 索引 `index_idsite_datetime`：列 `idsite`、`server_time`。

## log_conversion_item

来源：`core/Db/Schema/Mysql.php:224-243`（getTablesCreateSql() 里的 CREATE TABLE），15 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `idsite` | `int(10) UNSIGNED` | 非空 | `index_idsite_servertime`（复合） |
| `idvisitor` | `BINARY(8)` | 非空 | — |
| `server_time` | `DATETIME` | 非空 | `index_idsite_servertime`（复合） |
| `idvisit` | `BIGINT(10) UNSIGNED` | 主键；非空 | — |
| `idorder` | `varchar(100)` | 主键；非空 | — |
| `idaction_sku` | `INTEGER(10) UNSIGNED` | 主键；非空 | — |
| `idaction_name` | `INTEGER(10) UNSIGNED` | 非空 | — |
| `idaction_category` | `INTEGER(10) UNSIGNED` | 非空 | — |
| `idaction_category2` | `INTEGER(10) UNSIGNED` | 非空 | — |
| `idaction_category3` | `INTEGER(10) UNSIGNED` | 非空 | — |
| `idaction_category4` | `INTEGER(10) UNSIGNED` | 非空 | — |
| `idaction_category5` | `INTEGER(10) UNSIGNED` | 非空 | — |
| `price` | `DOUBLE` | 非空 | — |
| `quantity` | `INTEGER(10) UNSIGNED` | 非空 | — |
| `deleted` | `TINYINT(1) UNSIGNED` | 非空 | — |

索引明细：

- 主键（复合）：`idvisit`、`idorder`、`idaction_sku`。
- 索引 `index_idsite_servertime`：列 `idsite`、`server_time`。

## log_page_view_time

来源：`core/Db/Schema/Mysql.php:283-301`（getTablesCreateSql() 里的 CREATE TABLE），9 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `idpageviewtime` | `BIGINT(10) UNSIGNED` | 主键；自增；非空 | — |
| `idsite` | `INTEGER(10) UNSIGNED` | 非空 | `index_idsite_server_time`（复合） |
| `idvisit` | `BIGINT(10) UNSIGNED` | 非空 | `unique_idvisit_idlink_va`（唯一，复合） `index_idvisit_idpageview`（复合） `index_idvisit_server_time`（复合） `index_idvisit_idaction_url_time`（复合） `index_idvisit_idaction_name_time`（复合） |
| `idlink_va` | `BIGINT(10) UNSIGNED` | 非空 | `unique_idvisit_idlink_va`（唯一，复合） |
| `idpageview` | `CHAR(6) CHARACTER SET ascii COLLATE ascii_bin` | 默认 `NULL` | `index_idvisit_idpageview`（复合） |
| `idaction_url` | `INTEGER(10) UNSIGNED` | 默认 `NULL` | `index_idvisit_idaction_url_time`（复合） |
| `idaction_name` | `INTEGER(10) UNSIGNED` | 默认 `NULL` | `index_idvisit_idaction_name_time`（复合） |
| `server_time` | `DATETIME` | 非空 | `index_idvisit_server_time`（复合） `index_idsite_server_time`（复合） |
| `time_spent` | `INTEGER(10) UNSIGNED` | 非空；默认 `0` | `index_idvisit_idaction_url_time`（复合） `index_idvisit_idaction_name_time`（复合） |

索引明细：

- 唯一键 `unique_idvisit_idlink_va`：列 `idvisit`、`idlink_va`。
- 索引 `index_idvisit_idpageview`：列 `idvisit`、`idpageview`。
- 索引 `index_idvisit_server_time`：列 `idvisit`、`server_time`。
- 索引 `index_idsite_server_time`：列 `idsite`、`server_time`。
- 索引 `index_idvisit_idaction_url_time`：列 `idvisit`、`idaction_url`、`time_spent`。
- 索引 `index_idvisit_idaction_name_time`：列 `idvisit`、`idaction_name`、`time_spent`。

## 来源

- [1] [oss] matomo-org/matomo（GPL-3.0）commit `0a36ed9` 的 `core/Db/Schema/Mysql.php`（getTablesCreateSql()；archive 按月分表的动态建表与安装时跳过基表见 `core/DataAccess/ArchiveTableCreator.php` 与 `core/Db/Schema/Mysql.php:678-679`）：各表的「来源」行给出数组条目所在的行号。两处 PHP 常量拼接的列长度按 `core/Concurrency/Lock.php` 与 `plugins/UsersManager/Model.php` 的常量值还原。
