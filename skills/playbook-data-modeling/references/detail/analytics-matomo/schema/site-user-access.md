# matomo 表结构：站点、目标、用户与权限

> 表定义集中在 `core/Db/Schema/Mysql.php` 的 `getTablesCreateSql()`——31 张表的 MySQL 建表语句以 PHP 字符串数组逐表给出，新装执行的就是这份数组；本文件逐列照录，由 `scripts/extract/analytics-matomo.mjs` 从源码提取，不做概括。 [1]

> 基线：matomo-org/matomo @ `0a36ed9`（GPL-3.0，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 8 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：CREATE TABLE 里的列定义照录，列顺序就是建表顺序；`{$prefixTables}` 是运行时表前缀占位符（默认为空），表名照录不带前缀。
- **类型**：MySQL/MariaDB 的 DDL 类型照录（含 `UNSIGNED`、`CHARACTER SET` / `COLLATE`、括号里的空格）。整个项目只有 `core/Db/Schema/Mysql.php` 一份建表定义，`core/Db/Schema/Mariadb.php` 继承它、只改版本支持与查询行为，没有 PostgreSQL 等其他数据库的实现。
- **约束与默认值**：`NOT NULL` 写「非空」，`AUTO_INCREMENT` 写「自增」，`DEFAULT` 按字面照录（`'0'` 带引号、`0` 不带引号照旧，`DEFAULT NULL` 写「默认 `NULL`」）；没写 `NOT NULL` 即可空。全库没有 FOREIGN KEY 约束，引用一致性由代码维护。
- **索引**：`PRIMARY KEY` / `UNIQUE KEY|INDEX` / `INDEX` 的名字照录；`name(100)` 是前缀长度、`DESC` 是降序，在「索引明细」里展开；没起名的索引标注（无名），名字由 MySQL 生成。插件维度机制给 log_* 表动态加的列不在静态 CREATE TABLE 里（`core/Columns/Dimension.php`），本清单按全景口径只列静态定义。
- **来源**：每张表给 `getTablesCreateSql()` 数组条目的行号范围；两处由 PHP 常量拼接的列长度按常量值还原并在来源行注明。Matomo 为 GPL-3.0，本清单只照录事实、不复制建表语句。

## site

来源：`core/Db/Schema/Mysql.php:116-139`（getTablesCreateSql() 里的 CREATE TABLE），20 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `idsite` | `INTEGER(10) UNSIGNED` | 主键；自增；非空 | — |
| `name` | `VARCHAR(90)` | 非空 | — |
| `description` | `VARCHAR(255)` | 非空；默认 `''` | — |
| `main_url` | `VARCHAR(255)` | 非空 | — |
| `ts_created` | `TIMESTAMP` | — | — |
| `ecommerce` | `TINYINT` | 默认 `0` | — |
| `sitesearch` | `TINYINT` | 默认 `1` | — |
| `sitesearch_keyword_parameters` | `TEXT` | 非空 | — |
| `sitesearch_category_parameters` | `TEXT` | 非空 | — |
| `timezone` | `VARCHAR( 50 )` | 非空 | — |
| `currency` | `CHAR( 3 )` | 非空 | — |
| `exclude_unknown_urls` | `TINYINT(1)` | 默认 `0` | — |
| `excluded_ips` | `TEXT` | 非空 | — |
| `excluded_parameters` | `TEXT` | 非空 | — |
| `excluded_user_agents` | `TEXT` | 非空 | — |
| `excluded_referrers` | `TEXT` | 非空 | — |
| `group` | `VARCHAR(250)` | 非空 | — |
| `type` | `VARCHAR(255)` | 非空 | — |
| `keep_url_fragment` | `TINYINT` | 非空；默认 `0` | — |
| `creator_login` | `VARCHAR(100)` | — | — |

## site_url

来源：`core/Db/Schema/Mysql.php:165-170`（getTablesCreateSql() 里的 CREATE TABLE），2 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `idsite` | `INTEGER(10) UNSIGNED` | 主键；非空 | — |
| `url` | `VARCHAR(190)` | 主键；非空 | — |

索引明细：

- 主键（复合）：`idsite`、`url`。

## goal

来源：`core/Db/Schema/Mysql.php:172-187`（getTablesCreateSql() 里的 CREATE TABLE），12 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `idsite` | `int(11)` | 主键；非空 | — |
| `idgoal` | `int(11)` | 主键；非空 | — |
| `name` | `varchar(50)` | 非空 | — |
| `description` | `varchar(255)` | 非空；默认 `''` | — |
| `match_attribute` | `varchar(20)` | 非空 | — |
| `pattern` | `varchar(255)` | 非空 | — |
| `pattern_type` | `varchar(25)` | 非空 | — |
| `case_sensitive` | `tinyint(4)` | 非空 | — |
| `allow_multiple` | `tinyint(4)` | 非空 | — |
| `revenue` | `DOUBLE` | 非空 | — |
| `deleted` | `tinyint(4)` | 非空；默认 `'0'` | — |
| `event_value_as_revenue` | `tinyint(4)` | 非空；默认 `'0'` | — |

索引明细：

- 主键（复合）：`idsite`、`idgoal`。

## user

来源：`core/Db/Schema/Mysql.php:57-78`（getTablesCreateSql() 里的 CREATE TABLE），17 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `login` | `VARCHAR(100)` | 主键；非空 | — |
| `password` | `VARCHAR(255)` | 非空 | — |
| `email` | `VARCHAR(100)` | 非空 | `uniq_email`（唯一） |
| `twofactor_secret` | `VARCHAR(40)` | 非空；默认 `''` | — |
| `superuser_access` | `TINYINT(2) unsigned` | 非空；默认 `'0'` | — |
| `date_registered` | `TIMESTAMP` | — | — |
| `ts_password_modified` | `TIMESTAMP` | — | — |
| `ts_sessions_invalidated` | `TIMESTAMP` | — | — |
| `idchange_last_viewed` | `INTEGER UNSIGNED` | — | — |
| `invited_by` | `VARCHAR(100)` | — | — |
| `invite_token` | `VARCHAR(191)` | — | — |
| `invite_link_token` | `VARCHAR(191)` | — | — |
| `invite_expired_at` | `TIMESTAMP` | — | — |
| `invite_accept_at` | `TIMESTAMP` | — | — |
| `ts_changes_shown` | `TIMESTAMP` | — | — |
| `ts_last_seen` | `TIMESTAMP` | — | — |
| `ts_inactivity_notified` | `TIMESTAMP` | — | — |

索引明细：

- 唯一键 `uniq_email`：列 `email`。

## user_token_auth

来源：`core/Db/Schema/Mysql.php:79-96`（getTablesCreateSql() 里的 CREATE TABLE），13 列。列长度由 PHP 常量拼接：`Model::MAX_LENGTH_TOKEN_DESCRIPTION`（`plugins/UsersManager/Model.php:61`）= 100，已按值还原。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `idusertokenauth` | `BIGINT UNSIGNED` | 主键；自增；非空 | — |
| `login` | `VARCHAR(100)` | 非空 | — |
| `description` | `VARCHAR(100)` | 非空 | — |
| `password` | `VARCHAR(191)` | 非空 | `uniq_password`（唯一） |
| `hash_algo` | `VARCHAR(30)` | 非空 | — |
| `system_token` | `TINYINT(1)` | 非空；默认 `0` | — |
| `last_used` | `DATETIME` | — | — |
| `date_created` | `DATETIME` | 非空 | — |
| `date_expired` | `DATETIME` | — | — |
| `secure_only` | `TINYINT(2) unsigned` | 非空；默认 `'0'` | — |
| `access_level` | `VARCHAR(50)` | — | — |
| `ts_rotation_notified` | `DATETIME` | — | — |
| `ts_expiration_warning_notified` | `DATETIME` | — | — |

索引明细：

- 唯一键 `uniq_password`：列 `password`。

## twofactor_recovery_code

来源：`core/Db/Schema/Mysql.php:98-104`（getTablesCreateSql() 里的 CREATE TABLE），3 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `idrecoverycode` | `BIGINT UNSIGNED` | 主键；自增；非空 | — |
| `login` | `VARCHAR(100)` | 非空 | — |
| `recovery_code` | `VARCHAR(40)` | 非空 | — |

## access

来源：`core/Db/Schema/Mysql.php:106-114`（getTablesCreateSql() 里的 CREATE TABLE），4 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `idaccess` | `INTEGER(10) UNSIGNED` | 主键；自增；非空 | — |
| `login` | `VARCHAR(100)` | 非空 | `index_loginidsite`（复合） |
| `idsite` | `INTEGER UNSIGNED` | 非空 | `index_loginidsite`（复合） |
| `access` | `VARCHAR(50)` | — | — |

索引明细：

- 索引 `index_loginidsite`：列 `login`、`idsite`。

## plugin_trial_request

来源：`core/Db/Schema/Mysql.php:451-460`（getTablesCreateSql() 里的 CREATE TABLE），4 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `idrequest` | `INTEGER UNSIGNED` | 主键；自增；非空 | — |
| `plugin_name` | `VARCHAR(60)` | 非空 | `index_login_plugin_name`（唯一，复合） `index_plugin_name_ts_requested`（复合） |
| `login` | `VARCHAR(100)` | — | `index_login_plugin_name`（唯一，复合） |
| `ts_requested` | `DATETIME` | 非空 | `index_plugin_name_ts_requested`（复合） |

索引明细：

- 唯一键 `index_login_plugin_name`：列 `login`、`plugin_name`。
- 索引 `index_plugin_name_ts_requested`：列 `plugin_name`、`ts_requested`。

## 来源

- [1] [oss] matomo-org/matomo（GPL-3.0）commit `0a36ed9` 的 `core/Db/Schema/Mysql.php`（getTablesCreateSql()；archive 按月分表的动态建表与安装时跳过基表见 `core/DataAccess/ArchiveTableCreator.php` 与 `core/Db/Schema/Mysql.php:678-679`）：各表的「来源」行给出数组条目所在的行号。两处 PHP 常量拼接的列长度按 `core/Concurrency/Lock.php` 与 `plugins/UsersManager/Model.php` 的常量值还原。
