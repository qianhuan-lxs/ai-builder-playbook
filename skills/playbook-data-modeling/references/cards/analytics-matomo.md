# Matomo：网站统计分析的数据建模与数据库优化

> 一句话定位：Matomo 是可自托管的 Google Analytics 替代品（PHP + MySQL/MariaDB），它最值得学的是「原始事件日志表（log_*）+ 按月分片的预聚合归档表（archive_*）」这套两层模型，以及为支撑它服务的维表去重、发号器和失效重算队列。

## 概况

| 项 | 内容 |
| --- | --- |
| 仓库 | matomo-org/matomo，快照 commit `0a36ed9`（任务给定的 tarball 快照，无 .git）[1] |
| 行业 | 网站统计分析（Web Analytics，自托管） |
| 技术栈与数据库 | PHP 8；数据库只有 MySQL / MariaDB 两种 Schema 实现（`core/Db/Schema/Mariadb.php` 继承 `Mysql.php`）；无 ORM，全部手写 SQL 与 PDO 适配层 |
| 许可证 | GPL-3.0：`LICENSE` 文件全文为「GNU GENERAL PUBLIC LICENSE Version 3, 29 June 2007」（LICENSE:1-3），`core/Db/Schema/Mysql.php:5-7` 头注释亦标注 GPL v3 or later |
| 规模 | GitHub star 22,083、license GPL-3.0（GitHub API `repos/matomo-org/matomo`，2026-12 核对）[2]；代码版本 6.1.0-b2（core/Version.php:25）；表数量：31 张（口径：核心 Schema 静态定义的 31 个键，即 `getTablesCreateSql()` 全部表定义；`archive_numeric`/`archive_blob` 按月分表各算一类并写明规则，详见[领域对象全景](../detail/analytics-matomo/object-map.md)） |
| Schema 文件 | 集中在 `core/Db/Schema/Mysql.php`（997 行，全部建表 SQL 以 PHP 字符串数组定义）；归档分片表的动态建表在 `core/DataAccess/ArchiveTableCreator.php` |

## 这个项目要解决的建模难题

1. **海量事件写入不能阻塞追踪**。每个页面浏览都要立刻落一次 visit 和一次 action（`matomo.php` 单像素请求），写入吞吐就是产品上限，所以 tracker 路径上的 SQL 都是单行 INSERT / INSERT IGNORE，绝不做聚合查询（`core/Tracker/Model.php:377-384`）。
2. **URL、页面标题这类维度字符串怎么存**。同一 URL 会被上百万次访问重复触发，若每行日志都存完整 URL 字符串，存储和索引都不可承受——它必须回答「维表怎么去重、超长字符串怎么建索引」。
3. **无登录状态的访客归并**。要把匿名请求归到同一次 visit、同一个 visitor（跨回访），必须在亿级日志表上支持「按站点+指纹+时间」的识别查询。
4. **任意时间范围、任意维度的报表**。用户会查「过去 30 天每个渠道的转化」，直接扫原始日志表不可行，所以必须有预聚合层，并回答「聚合结果放哪、怎么命名、怎么失效重算」。
5. **数据生命周期管理**。原始日志要能按天清理（合规/容量），预聚合结果在数据被修正后要能精确失效并重算，多进程并行归档要防重入——这些都是表结构必须内置的能力。

## 核心实体关系

```mermaid
erDiagram
    site ||--o{ log_visit : "idsite"
    site ||--o{ goal : "idsite"
    site ||--o{ site_url : "别名 URL"
    user ||--o{ access : "login + idsite"
    user ||--o{ user_token_auth : "API Token"
    log_visit ||--o{ log_link_visit_action : "idvisit"
    log_action ||--o{ log_link_visit_action : "idaction_url_ref / name_ref"
    log_action ||--o{ log_conversion : "idaction_url"
    log_action ||--o{ log_conversion_item : "sku/name/category*"
    log_visit ||--o{ log_conversion : "idvisit"
    goal ||--o{ log_conversion : "idgoal"
    log_visit ||--o{ log_conversion_item : "idvisit"
    archive_numeric_YYYY_MM }o--|| sequence : "idarchive 发号"
    archive_blob_YYYY_MM }o--|| sequence : "同一 idarchive"
    archive_invalidations }o--|| archive_numeric_YYYY_MM : "失效重算队列"
```

注：`log_action` 是 URL / 页面标题 / 事件名 / 电商 SKU、类目的统一维表（用 `type` 列区分）；`archive_numeric_YYYY_MM` 与 `archive_blob_YYYY_MM` 是每月两张的运行时分片表，图上合并视为一类。全库无 FOREIGN KEY 约束，引用一致性由代码维护。

## 子域与深读

31 张表按业务含义分四个子域；前两个是核心子域，各配深读。

| 子域 | 解决什么问题 | 表数量 | 深读 | 表结构 |
| --- | --- | --- | --- | --- |
| 追踪日志 | 匿名访客的访问/动作/转化如何高效落库、归并、去重 | 6 张 | [tracking-logs.md](../detail/analytics-matomo/tracking-logs.md) | [schema](../detail/analytics-matomo/schema/tracking-logs.md) |
| 报表归档与调度 | 预聚合结果的分片、发号、失效重算、失败退避、进程互斥 | 7 张 | [archive-archiving.md](../detail/analytics-matomo/archive-archiving.md) | [schema](../detail/analytics-matomo/schema/archive-archiving.md) |
| 站点、目标、用户与权限 | 多站点租户锚点、目标定义、登录与站点级授权 | 8 张 | [site-user-access.md](../detail/analytics-matomo/site-user-access.md) | [schema](../detail/analytics-matomo/schema/site-user-access.md) |
| 配置、会话与运维 | 全局 KV、插件设置、会话与内部运维小表 | 10 张 | [config-ops.md](../detail/analytics-matomo/config-ops.md) | [schema](../detail/analytics-matomo/schema/config-ops.md) |

全部 31 张表的清单、口径与逐表职责见[领域对象全景](../detail/analytics-matomo/object-map.md)。每个子域每张表的全部字段见「表结构」一列的文件，由提取脚本从源码生成，不做概括。

## 数据模型地图

| 领域 | 核心表 | 一句话职责 |
| --- | --- | --- |
| 原始访问日志 | `log_visit` | 一次访问一行，含访客指纹、地理、设备等维度列 |
| 原始动作日志 | `log_link_visit_action` | 一次页面浏览/事件一行，通过 idaction 引用维表 |
| 动作维表 | `log_action` | URL、标题、事件名、SKU、类目的去重字典表 |
| 转化 | `log_conversion` | 目标转化/电商订单一行，带收入与订单唯一键 |
| 电商明细 | `log_conversion_item` | 订单内商品行项，SKU/类目引用维表 |
| 页面停留 | `log_page_view_time` | 页面停留时长，与动作表 (idvisit, idlink_va) 对齐 |
| 站点与目标 | `site`、`site_url`、`site_setting`、`goal` | 站点主档、别名域名、插件级设置、转化目标定义 |
| 用户与权限 | `user`、`user_token_auth`、`twofactor_recovery_code`、`access` | 登录账号、API Token、两步恢复码、站点级权限矩阵 |
| 配置与状态 | `option`、`plugin_setting`、`session`、`changes` | 全局 KV 配置、插件/用户设置、会话、版本变更提示 |
| 报表归档 | `archive_numeric_YYYY_MM`、`archive_blob_YYYY_MM`、`archiving_metrics` | 数值指标 + 序列化报表 blob 的按月分片预聚合表，及归档耗时自观测 |
| 归档调度 | `archive_invalidations`、`archive_failures`、`sequence`、`locks` | 失效重算队列、失败重试退避、归档 id 发号、进程级锁 |
| 运维与安全 | `logger_message`、`brute_force_log`、`tracking_failure`、`annotations`、`log_profiling` | 日志、暴力破解记录、追踪错误、人工注释、SQL 自 profiling |

## 骨干表逐列解读

常规列（自增主键、`idsite`/`idvisit` 等引用列、时间列）每张表都有，逐列解读只展开非显然列；每张表末尾给「主要查询与索引」。表结构用自己的话改写自快照 [1] 的 `core/Db/Schema/Mysql.php`，未照搬整份建表语句。

### 1. log_visit —— 访问事实表（core/Db/Schema/Mysql.php:210-222）

**表结构**：`idvisit BIGINT UNSIGNED AUTO_INCREMENT` 主键；骨架列 `idsite INTEGER UNSIGNED`、`visit_last_action_time DATETIME`；非显然列 `idvisitor BINARY(8)`（访客 ID 用 8 字节二进制而非 CHAR 十六进制，索引键减半）、`config_id BINARY(8)`（设备/浏览器指纹，同设备多次 visit 相同）、`location_ip VARBINARY(16)`（IP 二进制存储，兼容 v4/v6）。地理、设备等几十个维度列不在建表语句里，由插件维度机制动态 ALTER TABLE 加列（维度声明 columnName/type 后 `Dimension::install()` 建列，core/Columns/Dimension.php:253-271；卸载即 DROP COLUMN，:324-331）。

**设计意图**：把「访客识别」这条每请求一次的最热查询压成索引点查——`BINARY(8)` 比字符串短一半；骨架列刻意少，宽表列由「维度注册制」管理，防止随便加列撑爆行宽。

**主要查询与索引**：新请求按「站点+指纹+时间窗」查最近 visit 判断续接，走 `index_idsite_config_datetime (idsite, config_id, visit_last_action_time)`（识别入口 `core/Tracker/Model.php:504`、config 路径 :620，识别逻辑 `core/Tracker/VisitorRecognizer.php:86-130`）；按访客 ID 回访查 `index_idsite_idvisitor_time (idsite, idvisitor, visit_last_action_time DESC)`（VisitorRecognizer.php:191-244 控制只查一个字段与回看窗口）；归档按站点+时间段拉取走 `index_idsite_datetime`。写入只有单行 INSERT（core/Tracker/Model.php:377-384）与续接 UPDATE（:403-410）。

### 2. log_action —— 超长字符串维表 + CRC32 哈希去重（core/Db/Schema/Mysql.php:199-208）

**表结构**：`idaction INTEGER UNSIGNED AUTO_INCREMENT` 主键；非显然列 `name VARCHAR(4096)`（URL/标题原文，长到无法整列进索引）、`hash INTEGER UNSIGNED`（`CRC32(name)`）、`type TINYINT`（URL/标题/事件/SKU/类目等类别）、`url_prefix TINYINT(2)`（协议前缀编码）。

**设计意图**：URL 全文不能进 B-tree 索引，先用 4 字节 CRC32 把「等值匹配」变成索引点查，把字符串比较留给极少数碰撞场景。判断：CRC32 只 32 位，热点大站必有碰撞，它靠「查到 id 后仍可用 name 比对」与重复清理兜底；自己抄这个模式时若字符串规模更大，应换 xxHash64 或加唯一键。

**主要查询与索引**：`index_type_hash (type, hash)`（Mysql.php:206）支撑写入前批量查 id 的「先查后插」（core/Tracker/TableLogAction.php:122-133），未命中才 `INSERT ... VALUES (?, CRC32(?), ?, ?)`（core/Tracker/Model.php:227-230），重复行由 `deleteDuplicateAction` 兜底（core/Tracker/Model.php:700）；segment 引擎对「精确等于」也走同一 lookup（TableLogAction.php:181-207）。

### 3. log_link_visit_action —— 动作事实表（core/Db/Schema/Mysql.php:269-281）

**表结构**：`idlink_va BIGINT UNSIGNED AUTO_INCREMENT` 主键；非显然列 `idaction_url_ref / idaction_name_ref`（当前页 URL 与标题的维表逻辑外键）、`custom_float DOUBLE NULL`（页面加载时间等每动作浮点指标，一列一义避免按类型拆表）、`pageview_position MEDIUMINT`（访问内浏览序号）；冗余列 `idsite / idvisitor / idvisit` 让按站点的聚合不用 join visit 表。

**设计意图**：动作表只服务「按 visit 一起取」的主读路径，索引极简——判断：这种「事实表索引只覆盖主读路径，其余靠冗余列」的克制值得高写入系统参考。

**主要查询与索引**：唯一索引 `index_idvisit`（Mysql.php:279）支撑「一次访问取全部动作」；归档时电商/内容指标从本表与 log_action JOIN（core/DataAccess/LogAggregator.php:1089-1132）；写入是 INSERT + 偶发 UPDATE（core/Tracker/Model.php:437-448）。

### 4. log_conversion —— 转化与电商订单（core/Db/Schema/Mysql.php:245-266）

**表结构**：无自增主键，`PRIMARY KEY (idvisit, idgoal, buster)`；非显然列 `buster`（制造键差异，使同一 visit 对同一目标可存多条转化记录）、`idorder VARCHAR(100)`（订单号，配合 `UNIQUE KEY unique_idsite_idorder (idsite, idorder)` 做订单幂等）、收入五列 `revenue / revenue_shipping / revenue_subtotal / revenue_tax / revenue_discount`（Mysql.php:257-261，下单时一次快照全部金额分量）、`items SMALLINT` 与 `pageviews_before SMALLINT`（行项数与转化前浏览数，报表免 count 子查询）。

**设计意图**：转化是「追踪端写入、报表端聚合」的数据，用唯一键 + INSERT IGNORE 把幂等交给数据库；金额快照冗余在转化行内，报表按列 SUM 即可。

**主要查询与索引**：归档按 `index_idsite_datetime (idsite, server_time)`（Mysql.php:265）做时间范围聚合；订单幂等由 unique_idsite_idorder + `INSERT IGNORE`（core/Tracker/Model.php:54-61）与已存在时的 UPDATE（:82-105，WHERE 带 idsite）共同保证。

### 5. log_conversion_item —— 订单商品行项（core/Db/Schema/Mysql.php:224-242）

**表结构**：`PRIMARY KEY (idvisit, idorder, idaction_sku)`；非显然列：`idaction_sku / idaction_name / idaction_category ~ category5` 七个列全部引用 log_action 维表（Mysql.php:230-236，商品类目层级在字典表里是普通行）；`price DOUBLE`、`quantity`、`deleted TINYINT`（购物车删除商品走标记不删行，保住「曾加购」语义）。

**设计意图**：电商类目不冗余字符串进事实表，全部字典化；删除语义用标记保留。

**主要查询与索引**：`index_idsite_servertime (idsite, server_time)`（Mysql.php:241）支撑按站点时间聚合；写入整单 `INSERT IGNORE`（core/Tracker/Model.php:155-157），购物车变化 `UPDATE` 原地改（:349-360），加购清单查询 `getAllItemsCurrentlyInTheCart`（:128）。

### 6. log_page_view_time —— 页面停留时长（core/Db/Schema/Mysql.php:283-301）

**表结构**：`idpageviewtime BIGINT UNSIGNED AUTO_INCREMENT` 主键；非显然列 `idpageview CHAR(6) ascii_bin`（页面视图短 id）、`time_spent INTEGER UNSIGNED`、`idlink_va`（与主动作行的关联）。

**设计意图**：停留时长是低频回填、按页面聚合的热查询，独立成表避免膨胀主动作表；`UNIQUE (idvisit, idlink_va)`（Mysql.php:294）防止同一动作重复计时。

**主要查询与索引**：五个索引全部以 idvisit/idsite 开头（Mysql.php:295-299），其中 `(idvisit, idaction_url, time_spent)` 与 `(idvisit, idaction_name, time_spent)` 是覆盖索引——按页面聚合停留时长不用回表；`(idsite, server_time)` 服务站点级时间扫描。

### 7. archive_numeric / archive_blob —— 按月分片的预聚合报表表（core/Db/Schema/Mysql.php:331-358 + 运行时分片）

**表结构**（两类一张月表一套，规则：每月建 `archive_numeric_YYYY_MM` / `archive_blob_YYYY_MM`，安装时显式跳过基表，core/Db/Schema/Mysql.php:678-679、`core/DataAccess/ArchiveTableCreator.php:70-100`）：`idarchive` + `name VARCHAR(190)` 复合主键；维度列 `idsite, date1, date2, period, ts_archived`；numeric 的 `value DOUBLE`（每个指标一行），blob 的 `value LONGBLOB`（序列化 DataTable 报表）。一次归档（站点×时段×段）分得一个 idarchive，其所有指标/报表行共用。

**设计意图**：报表「写一次、读千万次」，行式 DOUBLE 便于 SQL 再聚合（日→周→月），LONGBLOB 保存整张报表树；「归档是否可信」用特殊 name（`done*` 状态行）的 value 表达（`DONE_OK=1 / DONE_INVALIDATED=4 / DONE_PARTIAL=5` 等，core/DataAccess/ArchiveWriter.php:36-70），半成品归档天然读不到。

**主要查询与索引**：报表读取走 `index_idsite_dates_period (idsite, date1, date2, period, name(6))`（Mysql.php:341，name 只取前 6 字符做前缀索引）；候选 idarchive 的状态用 `GROUP_CONCAT(CONCAT(idarchive,'|',name,'|',value))` 一行带回（core/DataAccess/ArchiveSelector.php:286-289）；blob 取数 `WHERE idarchive IN (...)` 按 `ts_archived ASC` 取最新（core/DataAccess/ArchiveSelector.php:704、751-760）；清理走 `index_period_archived (period, ts_archived)`（Mysql.php:342、356）。

### 8. sequence —— 发号器表（core/Db/Schema/Mysql.php:419-424 + core/Sequence.php）

**表结构**：`name VARCHAR(120) PRIMARY KEY, value BIGINT UNSIGNED`；每个月份分片表一个序列，序列名即表名（示例 `archive_numeric_2014_11`，core/Sequence.php:45）。

**设计意图**：idarchive 要同时插进 numeric 和 blob 两张表且表按月更换，AUTO_INCREMENT 无法跨表共享——发号器表是通用解；序列不存在时补建并容忍并发补建的重复键（core/DataAccess/Model.php:620-634）。

**主要查询与索引**：主键点查/更新；`getNextId()` 一条语句 `UPDATE sequence SET value = LAST_INSERT_ID(value + 1) WHERE name = ?` 再读 `lastInsertId()`（core/Sequence.php:92-106），利用 MySQL 连接级 LAST_INSERT_ID 特性做无锁原子发号。

### 9. archive_invalidations —— 失效重算队列表（core/Db/Schema/Mysql.php:380-398）

**表结构**：`idinvalidation BIGINT AUTO_INCREMENT` 主键；维度列 `idsite, name（报告/段标识）, date1, date2, period`；调度列 `status TINYINT, ts_invalidated, ts_started, processing_host VARCHAR(100), process_id VARCHAR(15)`。

**设计意图**：用「队列表 + 状态列 + host/pid」替代外部消息队列，降低自托管部署复杂度；任务行幂等（同键去重，core/DataAccess/Model.php:347-377），插入时刻意不锁表（core/Archive/ArchiveInvalidator.php:88、113 注释）。判断：代价是要自己处理并发领取与僵尸任务。

**主要查询与索引**：领取查询走 `index_idsite_status_date1_period`（Mysql.php:396）；消费端逐站点循环领取并按「早于建站/插件停用/被失败阻塞」过滤或挂起（core/CronArchive/QueueConsumer.php:130-221，「本批不可处理」任务进排除集、批后重置，:171-175）。

### 10. archive_failures —— 失败记录与重试退避（core/Db/Schema/Mysql.php:400-417）

**表结构**：`idfailure BIGINT AUTO_INCREMENT` 主键；非显然列 `archive_hash CHAR(32)`（name/period/date 组合哈希）、`attempts SMALLINT`、`ts_retry_after DATETIME`（退避的下一尝试时间）、`last_error TEXT`；`UNIQUE (idsite, archive_hash, period, date1, date2)`（Mysql.php:415）让同一失败只记一行。

**设计意图**：失败记录做成「一行一失败 + 退避列」，调度端可直接据它阻塞相关归档；6.1.0 迁移注释明确「一条语句建表，保证失败可记录时唯一键已存在」（core/Updates/6.1.0-b2.php:46-61）。

**主要查询与索引**：唯一键防重；消费端 `hasFailures / holdIfBlocked` 按站点查失败并挂起相关任务（core/CronArchive/QueueConsumer.php:181、216-221）。

### 11. option —— 全局配置 KV 表（core/Db/Schema/Mysql.php:313-320 + core/Option.php）

**表结构**：`option_name VARCHAR(191) PRIMARY KEY`（191 是 utf8mb4 索引长度的旧约束妥协）、`option_value LONGTEXT`、`autoload TINYINT`；`INDEX autoload(autoload)`。

**设计意图**：典型的 WordPress 式 KV 配置表——版本号、安装时间等「读极频写偶尔」的小状态全进 autoload；判断：适合量小读频的配置，autoload 行总大小决定每次启动成本，大对象不要 autoload。

**主要查询与索引**：启动时按 `INDEX autoload` 一次性捞取 `autoload=1` 行进进程内缓存（core/Option.php:276），此后读写走缓存；写库是 UPDATE 失败再 `INSERT IGNORE`（core/Option.php:186-200）；未 autoload 的键走主键点查。

### 12. user —— 登录账号（core/Db/Schema/Mysql.php:57-78）

**表结构**：`login VARCHAR(100)` 字符串自然主键（全库以 login 引用用户）；非显然列 `password VARCHAR(255)`、`superuser_access TINYINT`（超管旗标）、`ts_password_modified / ts_sessions_invalidated TIMESTAMP`（改密后全端会话失效）、邀请组列 `invited_by / invite_token / invite_link_token / invite_expired_at / invite_accept_at`；`UNIQUE INDEX uniq_email (email)`（Mysql.php:76）。

**设计意图**：自然主键省大量 join，代价是不允许改 login；邀请状态用一组时间戳列而非状态机表。判断：预期用户模型会变的新项目，用不可变数字 id + login 唯一键更稳。

**主要查询与索引**：登录与后台请求按 login 主键点查；邮箱唯一键用于注册/找回；种子数据 anonymous 用户 `INSERT IGNORE` 幂等写入（core/Db/Schema/Mysql.php:698-705）。

### 13. user_token_auth —— API Token（core/Db/Schema/Mysql.php:79-96）

**表结构**：`idusertokenauth BIGINT` 自增主键；非显然列 `password VARCHAR(191)`（存 Token 哈希）+ `hash_algo VARCHAR(30)`（算法随行存）、`UNIQUE KEY uniq_password(password)`（Mysql.php:94，哈希唯一即同 Token 不可重复签发）、`system_token / access_level / secure_only / last_used / date_expired`（类型与生命周期）。

**设计意图**：Token 只存哈希、算法可演进、生命周期列齐全；认证路径仍是点查。

**主要查询与索引**：认证按 `uniq_password` 哈希唯一键点查一行（行内带 login 与 access_level）；「某用户全部 Token」按 login 过滤。

### 14. access —— 站点级权限矩阵（core/Db/Schema/Mysql.php:106-114）

**表结构**：`idaccess` 自增主键；`login + idsite + access VARCHAR(50)` 三元组即一条授权；`INDEX index_loginidsite (login, idsite)`（Mysql.php:112）。

**设计意图**：不建 role 表、不建 user_site 关联表，「角色」就是 access 列的枚举值。判断：前提是权限粒度只有「站点 × 少数角色」，要按功能模块授权时必须重构。

**主要查询与索引**：后台每请求按 (login, idsite) 走 `index_loginidsite` 校验授权，超管走 user.superuser_access 短路。

### 15. site —— 站点主档（租户锚点）（core/Db/Schema/Mysql.php:116-138；别名表 site_url :165-170）

**表结构**：`idsite INTEGER UNSIGNED AUTO_INCREMENT` 主键；常规列 name/timezone/currency 略；非显然列 `ecommerce / sitesearch TINYINT`（站点级功能开关）、`exclude_unknown_urls TINYINT` 与排除规则四列 `excluded_ips / excluded_parameters / excluded_user_agents / excluded_referrers TEXT`（规则按「一行文本列表」存，不拆子表）、`creator_login VARCHAR(100)`（软引用）。别名表 site_url 只有 `PRIMARY KEY (idsite, url)` 两列。

**设计意图**：`idsite` 是全库事实表与归档表的租户外键；排除规则条数少、只在追踪端整块读入内存匹配，文本列表换零 join。判断：拿维护性换简单性，规则多了没有行级管理粒度。

**主要查询与索引**：站点主档全量小，整表缓存读；追踪请求按 url 查 site_url 组合主键做归属判定。

### 16. goal —— 转化目标定义（core/Db/Schema/Mysql.php:172-187）

**表结构**：`PRIMARY KEY (idsite, idgoal)`——目标编号站点内自增（应用层分配）；非显然列 `match_attribute VARCHAR(20) + pattern VARCHAR(255) + pattern_type VARCHAR(25)`（把「转化定义」数据化：访问某 URL/包含/事件名等匹配规则）、`revenue DOUBLE`（每次转化默认收入）、`allow_multiple / case_sensitive / event_value_as_revenue` 等行为开关。

**设计意图**：目标即「规则行」，追踪端逐请求评估；idgoal 站点内唯一由组合主键硬保证。删除目标后历史 log_conversion 行仍按 id 引用（无外键）。

**主要查询与索引**：按 idsite 取全部目标（组合主键左前缀）；追踪端逐请求在内存中匹配规则。

## 性能与数据库优化

以下手法均直接来自 DDL、迁移、查询代码或代码内注释：

1. **维表 CRC32 哈希索引**：`log_action` 用 `(type, hash)` 复合索引替代长字符串索引，先查后插（`core/Db/Schema/Mysql.php:202-206`、`core/Tracker/TableLogAction.php:122-166`、`core/Tracker/Model.php:230`）。
2. **访客识别三索引**：`log_visit` 的三个复合索引精确覆盖「识别、站点时间扫描、访客回访」三条最热查询（`core/Db/Schema/Mysql.php:217-221`），识别入口 `core/Tracker/Model.php:504-640`。
3. **幂等写入用 INSERT IGNORE + 唯一键**：转化 `unique_idsite_idorder`（`core/Db/Schema/Mysql.php:264`）、conversion 写入 `INSERT IGNORE`（`core/Tracker/Model.php:61`）、电商行项 `INSERT IGNORE`（`core/Tracker/Model.php:157`）、option 写入兜底 `INSERT IGNORE`（`core/Option.php:200`）、anonymous 用户种子数据（`core/Db/Schema/Mysql.php:698-705`）。
4. **批量插入 LOAD DATA INFILE**：`core/Db/BatchInsert.php:74-75` 注释明确「MySQL 上 LOAD DATA INFILE 比逐条 INSERT 快 20 倍」，`tableInsertBatch()` 优先走 LOAD DATA、失败回退批量 INSERT（:86-131）。
5. **归档写入 50 条一 spool**：`ArchiveWriter::MAX_SPOOL_SIZE = 50`（`core/DataAccess/ArchiveWriter.php:91`），numeric/blob 分池攒批；写入状态机用 DONE_* 标记列值表达「完成/出错/失效/部分」（:36-70）。
6. **报表按月分片 + 发号器**：月度建表 `core/DataAccess/ArchiveTableCreator.php:70-100`，idarchive 跨 numeric/blob 两表共享、由 `sequence` 表一条 UPDATE 原子发号（`core/Sequence.php:92-106`）。
7. **前缀索引**：`index_idsite_dates_period` 里 `name(6)` 只索引前 6 字符（`core/Db/Schema/Mysql.php:341`）；changes 表的唯一键 `title(100)`（:471）、log_profiling 的 `query(100)`（:309）同理。
8. **清理专用索引**：`(period, ts_archived)` 直接服务「找过期归档删除」（`core/Db/Schema/Mysql.php:342、356`），`ArchivePurger` 的各类 purge 都按它扫（`core/Archive/ArchivePurger.php:85-320`）；失效归档的安全删除集合由 `getInvalidatedArchiveIdsSafeToDelete` 圈定（`core/DataAccess/Model.php:57-123`）。
9. **聚合查询用子查询隔离 segment**：带 segment 的报表把 segment 先算成 `distinct log_visit.idvisit` 子查询再聚合（`core/DataAccess/LogAggregator.php:468-474`）；电商指标直接从 `log_conversion_item` JOIN `log_action` 取维度标签（:1089-1132）。
10. **归档状态一行带回**：候选归档的多个状态用 `GROUP_CONCAT(CONCAT(idarchive,'|',name,'|',value))` 一次取回，避免逐行往返（`core/DataAccess/ArchiveSelector.php:286-289`）。
11. **KV 配置 autoload 缓存**：`option` 表 autoload 列 + 索引 + 进程内缓存（`core/Db/Schema/Mysql.php:313-319`、`core/Option.php:276`）。
12. **SQL 自 profiling**：tracker 层 Db 封装把每条 SQL 的执行次数与耗时记回 `log_profiling` 表（`core/Tracker/Db.php:98-114`，表定义 `core/Db/Schema/Mysql.php:303-311`）。
13. **死锁规避写法**：失效记录的删除刻意不用 `deleteLike`，注释给出对应 deadlock issue 链接（`core/Archive/ArchiveInvalidator.php:236`）；失效任务插入「不锁表」（:88、113）。
14. **失败重试退避列**：`archive_failures.attempts + ts_retry_after`（`core/Db/Schema/Mysql.php:409-413`）。
15. **进程级 DB 锁表**：`locks` 表以主键 `key` + `expiry_time` 做带过期时间的咨询锁（`core/Db/Schema/Mysql.php:444-450`）。
16. **大表删除分批**：原始日志按时间范围清理时 `iterationStep = 2000` 逐批取 id 再删（`core/LogDeleter.php:64-90`），删除级联到全部 log_* 表（:28-48）。
17. **覆盖索引按读路径定制**：`log_page_view_time` 的 `(idvisit, idaction_url, time_spent)` 等覆盖索引让按页面聚合停留时长不回表（`core/Db/Schema/Mysql.php:295-299`）。

未读到：分区语法（MySQL 原生 PARTITION BY）未在 Schema 中使用——分片是「按月建新表」的应用层实现；未读到连接池/读写分离配置。

## 可迁移的建模模式

| 模式 | 一句话 | 本项目证据 |
| --- | --- | --- |
| 预聚合 | 原始明细与报表分离，报表按时段预算一次、读时直接取 | `archive_numeric`/`archive_blob` 结构与 DONE 标记（core/Db/Schema/Mysql.php:331-358；core/DataAccess/ArchiveWriter.php:36-70） |
| 分区与分表 | 大表按时间切月表，清理=小批量删除 | 运行时建 `archive_numeric_YYYY_MM`（core/DataAccess/ArchiveTableCreator.php:70-100），安装时跳过基表（core/Db/Schema/Mysql.php:678-679） |
| 幂等与去重（含维表去重） | 唯一键 + INSERT IGNORE 把重复请求挡在数据库层；长字符串维度存字典表、哈希列做等值索引 | 订单唯一键（core/Db/Schema/Mysql.php:264）、INSERT IGNORE 写入（core/Tracker/Model.php:61、157）；log_action 的 (type, hash) 先查后插（core/Db/Schema/Mysql.php:199-208；core/Tracker/TableLogAction.php:122-166） |
| 租户内业务编号 | 跨表共享的自增号用发号器表 + `LAST_INSERT_ID(expr)` 原子发号 | sequence 表（core/Db/Schema/Mysql.php:419-424；core/Sequence.php:92-106） |
| 计数器与反范式 | 事实表冗余 idsite/idvisitor 等维度列与行项数列，省 join 和 count | log_link_visit_action 冗余列（core/Db/Schema/Mysql.php:271-273）、log_conversion 的 items/pageviews_before（:255、:262） |
| 任务与队列 | 用「队列表+状态列+host/pid」做分布式任务分派与失效重算 | archive_invalidations（core/Db/Schema/Mysql.php:380-398）、失败退避 archive_failures（:400-417） |
| 身份与凭据映射 | 匿名身份用定长二进制指纹列；Token 只存哈希 | idvisitor/config_id BINARY(8)、location_ip VARBINARY(16)（core/Db/Schema/Mysql.php:213-216）；user_token_auth 哈希唯一键（:94） |
| 缓存与一致性 | 配置 KV 带 autoload 标志，启动一次捞取进内存 | option 表与 autoload 索引（core/Db/Schema/Mysql.php:313-320；core/Option.php:276） |
| 权限与 ACL | 权限矩阵一行一条「人×站点×角色」，枚举值即角色 | access 表（core/Db/Schema/Mysql.php:106-114）+ user.superuser_access（:62） |
| 其他（插件化宽表） | 核心表只留骨架列，插件通过维度机制 ALTER TABLE 加列/删列，形成「协议化宽表」 | core/Columns/Dimension.php 的 install/uninstall（:253-271、:324-331，uninstall 执行 `ALTER TABLE ... DROP COLUMN`） |

判断：对 Java 后端工程师最直接可抄的三件事是——(1) CRC32 哈希维表去重（任何 URL/标签类去重场景通用）；(2) 发号器表的一条 UPDATE 原子发号（比 SELECT FOR UPDATE 轻）；(3) 预聚合表的「(id, name) 主键 + DONE 状态值」组织方式，天然支持失效重算。

## 来源

- [1] [oss] matomo-org/matomo 快照 @ commit `0a36ed9`（经 GitHub tarball 获取，GPL-3.0；本卡所有 `路径:行号` 均基于该快照根目录）
- [2] [doc] GitHub API `repos/matomo-org/matomo`：star 22,083、license GPL-3.0（2026-12 核对）

## 未核实

- 真实运行库中的表总数：31 张是核心 Schema 的静态定义数；每站点每月的两张 archive 分片表、各插件自建表（如有）未在真实数据库上数过。
- `core/Db/Schema/Mariadb.php` 与 `Mysql.php` 的逐行差异未核对（仅确认文件存在与继承关系）。
- 各 `log_*` 表的完整列清单（插件维度列合并后的最终 DDL）未逐一展开，卡中仅覆盖 Schema 文件声明的骨架列与已读维度机制。
- 20 倍性能差、spool=50 等数字是代码注释/常量的原文，未做实测验证。
