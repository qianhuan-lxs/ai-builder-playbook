# Matomo 深读：报表归档与调度子域（archive_* + sequence + locks）

> 基线：matomo-org/matomo @ `0a36ed9`（GPL-3.0，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/archive-archiving.md](schema/archive-archiving.md)。

> 解决的问题：报表不能每次都扫亿级日志表，所以要预聚合；预聚合结果要有名字规则、发号规则、失效重算规则、失败退避规则和进程互斥规则。这个子域是 Matomo「写时聚合」架构的完整闭环。本文所有 `路径:行号` 出自快照 [1]。

## 1. 实体与关系

```mermaid
erDiagram
    sequence ||--o{ archive_numeric_YYYY_MM : "idarchive 发号"
    sequence ||--o{ archive_blob_YYYY_MM : "同一 idarchive"
    archive_invalidations }o--|| archive_numeric_YYYY_MM : "指明重算目标"
    archive_failures }o--|| archive_numeric_YYYY_MM : "按 archive_hash 阻塞重试"
    archiving_metrics ||--o{ archive_numeric_YYYY_MM : "按 idarchive 记耗时"
    locks ||--o{ archive_numeric_YYYY_MM : "归档进程互斥"
```

分表规则：`archive_numeric` / `archive_blob` 是基名，运行时每月各建一张 `archive_numeric_YYYY_MM` / `archive_blob_YYYY_MM`（`core/DataAccess/ArchiveTableCreator.php:70-100`）；安装时显式跳过基表创建（`core/Db/Schema/Mysql.php:678-679`）。两表同构：`idarchive` + `name` 复合主键 + 维度列 `idsite, date1, date2, period, ts_archived`；numeric 的 `value DOUBLE`，blob 的 `value LONGBLOB`（`core/Db/Schema/Mysql.php:331-358`）。

## 2. 逐表解读

### archive_numeric / archive_blob（按月分表类）

- 一次归档 = 站点 × 时段 × segment，分得一个 `idarchive`（由 sequence 发放，numeric 与 blob 共用）；该次归档的所有指标在 numeric 各占一行（name 是指标名如 `nb_visits`，或 `done` 状态行），所有报表在 blob 各占一行（name 是报表名，value 是序列化的 DataTable）。
- 「归档是否可信」用特殊 name（`done*` 标记行）的 value 表达，不用独立状态列：`DONE_OK=1 / DONE_ERROR=2 / DONE_INVALIDATED=4 / DONE_PARTIAL=5 / DONE_ERROR_INVALIDATED=6`（core/DataAccess/ArchiveWriter.php:36-70）。读取方只认 `DONE_OK` 等可信值，半成品归档天然不会被读到。
- 索引：`index_idsite_dates_period (idsite, date1, date2, period, name(6))`——报表读取主索引，name 只取前 6 字符做前缀索引省空间（core/Db/Schema/Mysql.php:341）；`index_period_archived (period, ts_archived)`——过期清理任务专用（:342、:356）。

### sequence（core/Db/Schema/Mysql.php:419-424）

- `name VARCHAR(120) PK, value BIGINT UNSIGNED`；每个月份分片表一个序列（名即表名，示例 `archive_numeric_2014_11`，core/Sequence.php:45）。
- 发号是一条 UPDATE：`SET value = LAST_INSERT_ID(value + 1)` 再读 `lastInsertId()`（core/Sequence.php:92-106）——利用 MySQL 连接级 LAST_INSERT_ID 特性做无锁原子自增。
- 序列不存在时补建，并容忍并发补建的重复键错误（core/DataAccess/Model.php:620-634）。

### archive_invalidations（core/Db/Schema/Mysql.php:380-398）

- 非显然列：`name`（报告/段标识）、`status TINYINT`、`processing_host VARCHAR(100)` + `process_id VARCHAR(15)`（谁在处理）、`ts_invalidated / ts_started`。
- 索引：`index_idsite_dates_period_name`、`index_idsite_status_date1_period`（Mysql.php:395-396）——后者是「按站点领取待处理任务」的查询索引。
- 不变量：同一 (站点, 时段, 报告) 的失效任务是幂等的——插入前查已有记录（core/DataAccess/Model.php:347-377），插入时刻意不锁表以免拖慢热路径（core/Archive/ArchiveInvalidator.php:88、113 注释）。

### archive_failures（core/Db/Schema/Mysql.php:400-417）

- 非显然列：`archive_hash CHAR(32)`（把 name/period/date 组合哈希化）、`attempts SMALLINT`、`ts_retry_after DATETIME`（指数退避的下一尝试时间）、`last_error TEXT`。
- 约束：`UNIQUE (idsite, archive_hash, period, date1, date2)`——同一失败只记一行（Mysql.php:415）；6.1.0 迁移注释明确「用一条语句建表，保证失败可记录时唯一键已存在」（core/Updates/6.1.0-b2.php:46-61）。
- 消费端：`holdIfBlocked` 让最近失败的归档及其上游周期暂停重试（core/CronArchive/QueueConsumer.php:216-221）。

### archiving_metrics（core/Db/Schema/Mysql.php:360-378）与 locks（:444-450）

- archiving_metrics 记每次归档的 `ts_started/ts_finished/total_time`，三个索引分别按 idarchive、(idsite, archive_name)、(idsite, date1, period) 查——给「归档本身慢在哪」建观测表。
- locks：`key` 主键 + `expiry_time`，DB 行级咨询锁；拿锁=插入主键行，释放=删行，过期列防死锁残留。判断：适合中等并发调度，不适合高频争用。

## 3. 状态机与不变量

- 归档状态机：写前置 `DONE_*` 标记行，写完改值（core/DataAccess/ArchiveWriter.php:36-70；状态更新走 `updateArchiveStatus`，core/DataAccess/Model.php:643）。不变量：任何时刻读取方都不该取到「未完成」归档的数据——由「先写标记、后写数据、完成才置 OK」的顺序保证。
- 失效流转：数据变更 → `updateArchiveAsInvalidated` 把对应归档标记失效并插入队列行（core/DataAccess/Model.php:144 起）→ QueueConsumer 逐站点领取（core/CronArchive/QueueConsumer.php:130-186）→ 逐条过滤（早于建站时间/插件停用/非自动归档段直接删任务或排除，:194-213）→ 被 archive_failures 阻塞的挂起（:216-221）→ 处理完删除任务行（:196、:205）。
- 不变量：队列行是幂等的（同键去重，:347-377），且处理进程把「本批不可处理」的任务记入排除集、批后重置（core/CronArchive/QueueConsumer.php:171-175 注释），避免同批混算不同周期。

## 4. 典型查询与索引

- 报表读取：按 `(idsite, date1, date2, period)` 走 `index_idsite_dates_period` 取候选 idarchive，状态合并用 `GROUP_CONCAT(CONCAT(idarchive,'|',name,'|',value) ...)` 一行带回全部状态（core/DataAccess/ArchiveSelector.php:286-289）；blob 数读取 `WHERE idarchive IN (...) AND name ...`，按 `ts_archived ASC` 取最新可信版本（core/DataAccess/ArchiveSelector.php:704、:751-760）。
- 跨月查询：按请求时间段拆出涉及的全部月份表名再分别查（ArchiveTableCreator 拼名，:70-100）——读代码可见查询按月分次执行。
- 清理：purger 系列按 `index_period_archived` 找过期/失效/损坏归档批量删（core/Archive/ArchivePurger.php:85-320）；已失效但「还有更早可用完整归档」的 id 由 `getInvalidatedArchiveIdsSafeToDelete` 圈定（core/DataAccess/Model.php:57-123）。

## 5. 归档状态值的完整语义

ArchiveWriter 用特殊 name（`done*` 标记行）的 value 列表达归档可信度，全部取值（core/DataAccess/ArchiveWriter.php:36-70）：

| 值 | 常量 | 含义 |
| --- | --- | --- |
| 1 | DONE_OK | 归档完成，数据可信 |
| 2 | DONE_ERROR | 归档出错，读取方不应采信 |
| 3 | DONE_OK_TEMPORARY | 「进行中时段」的临时归档（已废弃，定期被清） |
| 4 | DONE_INVALIDATED | 归档后被标记失效，等待重算 |
| 5 | DONE_PARTIAL | 只含单个插件/报告的部分归档 |
| 6 | DONE_ERROR_INVALIDATED | 正在重算但又被再次失效 |

读取方（ArchiveSelector）合并同一报表的多个 idarchive 状态取最新可信版本；状态更新经 `updateArchiveStatus`（core/DataAccess/Model.php:643-657）。

## 6. 清理与建表机制

- 月表创建：`Schema::createTable()` 用 `CREATE TABLE IF NOT EXISTS` 并容忍「表已存在」错误码 1050（core/Db/Schema/Mysql.php:636-649）；月表名拼装与「不存在才建」在 core/DataAccess/ArchiveTableCreator.php:70-100 与 core/DataAccess/Model.php:585-618。
- ArchivePurger 的清理面（core/Archive/ArchivePurger.php）：失效归档（:85）、过期归档（:120）、损坏归档（:156）、已删站点归档（:193）、已删段归档（:207）、范围期归档（:311）；「失效但已有更早可用完整归档」的 id 由 core/DataAccess/Model.php:57-123 圈定后才可删。
- 删除按 id 批量执行 numeric/blob 两表（core/DataAccess/Model.php:462-514）。
- QueueConsumer 每轮先触发「需要重算的站点」的失效补记与失败清理（core/CronArchive/QueueConsumer.php:161-166），再进入逐条领取循环（:130-186）。

## 7. archiving_metrics 与 locks 的运维视角

- archiving_metrics（core/Db/Schema/Mysql.php:360-378）：每次归档记 `ts_started / ts_finished / total_time / total_time_exclusive / is_temporary`，索引按 idarchive、(idsite, archive_name)、(idsite, date1, period) 三条——「归档慢在哪」可以按站点×报表×周期切片回答。判断：给调度任务本身建观测表，比翻日志排查可靠得多。
- locks（:444-450）：`key` 主键（长度上限取自 Lock::MAX_KEY_LEN 常量，:445）+ `value` + `expiry_time`（默认极大值 9999999999，:447）；拿锁=插行、释放=删行。判断：适合「每小时几个归档进程」这种低频互斥，不适合秒级争用。

## 8. 取舍与坑

- 学：预聚合表用 `(id, name) 行式 + 状态标记行`，天然支持「部分插件先归档」（DONE_PARTIAL）与「失效重算」（DONE_INVALIDATED）；按月分表让清理变成小批量删除。
- 学：失败记录「一行一失败 + 退避时间列」，比失败日志表更利于调度决策。
- 坑：读报表要懂 DONE 值语义，应用层复杂度比「一张汇总表」高；小规模项目直接物化汇总表更简单。
- 不该照搬：月分表在查询端需要路由逻辑；数据量到不了月级亿行的场景，原生分区或单表 + 分区索引更省事。

## 9. 读取端如何挑选归档

- 入口 `ArchiveSelector::getArchiveIdAndVisits`（core/DataAccess/ArchiveSelector.php:65）返回「一次归档的 id + 归档时的访问数快照」——归档行里存的 visits 数用于一致性展示。
- 候选归档的状态合并（GROUP_CONCAT 一行带回，:286-289）后，由 `findArchiveDataWithLatestTsArchived` 选「最新 ts_archived 的可信版本」（:519）。
- 单个报表 blob 的点查走 `querySingleBlob`（:609）；子表（细分维度的报表树）用 name 前缀编码，解析 SQL 由 `getExtractIdSubtableFromBlobNameSql` 生成（:777），配合 `Archive\Chunk` 的分层命名——判断：报表树按「name 前缀即父 id」编码存 blob，是免建子表关联表的取巧设计，代价是 name 列语义复杂。

## 10. 交接

- 这些表消费的原始日志见[tracking-logs.md](tracking-logs.md)。
- 全部表清单与口径：见[object-map.md](object-map.md)。

## 11. 关键建表要点速览（改写，非原文）

```sql
-- archive_numeric_YYYY_MM（每月一张；blob 表同构，value 为 LONGBLOB）
CREATE TABLE matomo_archive_numeric_YYYY_MM (
  idarchive INTEGER UNSIGNED NOT NULL,
  name VARCHAR(190) NOT NULL,
  idsite INTEGER UNSIGNED NULL,
  date1 DATE NULL, date2 DATE NULL,
  period TINYINT UNSIGNED NULL,
  ts_archived DATETIME NULL,
  value DOUBLE NULL,
  PRIMARY KEY (idarchive, name),
  INDEX index_idsite_dates_period (idsite, date1, date2, period, name(6)),
  INDEX index_period_archived (period, ts_archived)
);

-- sequence（跨月表共享发号）
CREATE TABLE matomo_sequence (
  name VARCHAR(120) PRIMARY KEY,
  value BIGINT UNSIGNED NOT NULL
);
```

要点对应 core/Db/Schema/Mysql.php:331-343（numeric）、:419-424（sequence）；分段归档的待重算清单另有 `core/CronArchive/ReArchiveList.php`（文件存在性已核对，实现未读，进「未核实」）。

## 12. 调度两表的建表要点（改写）

```sql
CREATE TABLE matomo_archive_invalidations (
  idinvalidation BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  idsite INTEGER UNSIGNED NOT NULL,
  name VARCHAR(255) NOT NULL,
  date1 DATE NOT NULL, date2 DATE NOT NULL,
  period TINYINT UNSIGNED NOT NULL,
  status TINYINT(1) UNSIGNED DEFAULT 0,
  processing_host VARCHAR(100) NULL,
  process_id VARCHAR(15) NULL,
  INDEX index_idsite_dates_period_name (idsite, date1, period),
  INDEX index_idsite_status_date1_period (idsite, status, date1, period)
);

CREATE TABLE matomo_locks (
  `key` VARCHAR(<MAX_KEY_LEN>) PRIMARY KEY,
  value VARCHAR(255) NULL,
  expiry_time BIGINT UNSIGNED DEFAULT 9999999999
);
```

要点对应 core/Db/Schema/Mysql.php:380-398（invalidations）、:444-450（locks）。判断：invalidations 把「谁在处理」记成 host+pid 两列而不是进程表外键——自包含、崩溃后可直接按 host/pid 清理。

## 来源

- [1] [oss] matomo-org/matomo 快照 @ commit `0a36ed9`（经 GitHub tarball 获取，GPL-3.0；`路径:行号` 基于该快照根目录）

## 未核实

- 生产规模下归档任务的真实吞吐与锁争用未实测；`processing_host/process_id` 的僵尸任务回收路径只读了领取侧，未核对超时回收代码。
- blob 的 DataTable 序列化格式（:476 `uncompress` 附近）未深入核对。
