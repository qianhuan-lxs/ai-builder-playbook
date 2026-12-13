# 索引设计：索引为查询而建——列序跟着查询形态走，每个索引都要付写入税

> 解决什么问题：给定一条查询，索引该怎么建、列怎么排、主键怎么选、什么时候用覆盖/部分/表达式/唯一索引、哪些写法让索引用不上、索引带来多少写入代价、怎么验证索引真的被用上。
> 何时读：建表或评审 AI 生成的 DDL 与查询、给线上慢 SQL 补索引、清理无用与重复索引、准备索引相关的面试追问。
> 核对时的版本：MySQL 8.0 参考手册、PostgreSQL 19 官方文档（docs/current）、Use The Index, Luke（Markus Winand）。
> 状态：定稿

索引是数据库性能里杠杆最大、也最容易被 AI 写错的一层：AI 建索引时常不看查询长什么样、不分等值与排序列的顺序、不查已有索引能否复用、也不管写放大。本文 MySQL（InnoDB）为主、PostgreSQL 并列对照；除标注出处外，SQL 均为示例自拟、未实跑。慢查询的定位路径与执行计划全貌见 `references/sql/db-performance-tuning.md`；应用层写路径与幂等写法见 `references/sql/write-path-correctness.md`，本文不复述。

## 1. 先判断规模

- **行数**：几千行以内的小表不值得为它精心设计联合索引——全表顺序扫描比「索引定位 + 回表」更快，优化器自己也会选 `ALL`（数据量太小是索引失效清单里的第一条 [23]）。
- **选择性**：用 `SELECT COUNT(DISTINCT col) / COUNT(*) FROM t;` 估区分度（公式取自 JavaGuide 收录的高性能规范 [23]，同款 SQL 亦见 dunwu 索引篇 [26]）。命中行占比高（经验值约 20%~30%，非官方保证，随数据分布变化）时，顺序扫描比大量随机回表便宜，优化器会主动放弃索引——这不是失效，是正确决策 [23]。性别这类区分度极低的列，单独建索引大概率负收益。
- **读写比**：写多读少的表（原始日志、埋点）每个索引都是写放大。CS-Notes 的实测：50 万行插入，无二级索引约 2.0 秒，带 4 个二级索引约 5.2 秒，索引共占 73MB 而数据 89MB（署名 CS-Notes，见延伸阅读）。
- **不够量级时的替代做法**：小表直接扫；低频管理后台查询接受它慢；高频模糊搜索交给搜索引擎，不是索引问题；量级真到亿级再谈分库分表（另卡，不展开）。

判断：先回答「这条查询每天跑多少次、表每年涨多少行」，再回答「建什么索引」。两个答案都不大的表，索引设计就是「主键 + 唯一约束」，到此为止。

## 2. 方案对比

主键形态（InnoDB 是索引组织表，主键即数据组织本身）：

| 形态 | 插入行为 | 二级索引体积 | 风险 | 适用 |
| --- | --- | --- | --- | --- |
| 自增 `BIGINT` | 追加写，几乎不页分裂 | 最小（8 字节键） | 单库无冲突问题；分布式下要靠号段/步长分配 | 单库默认选择 [23] |
| Snowflake、UUIDv7 等趋势递增 ID | 近似追加 | 中（整数或紧凑字符串） | 时钟回拨、位分配要自己管 | 分布式 ID 的常见折中 |
| 随机 `UUIDv4`、MD5 | 随机插入点，频繁页分裂、缓冲池污染 | 最大（16 字节起，进每个二级索引叶子） | 写放大传染全部二级索引 [1] | 仅当 UUID 必须当对外标识且量小时 |
| 业务键（订单号、手机号） | 视键是否趋势递增 | 随键长放大 | KV 型单唯一索引场景可省一次回表；键长与可变更性要先评估 | 一表一个业务键、按键点查为主 |

索引形态：

| 形态 | 解决什么 | 代价 | 什么时候用 |
| --- | --- | --- | --- |
| 普通二级索引 | 等值/范围/排序的最小支持 | 写放大、占空间 | 默认起点 |
| 唯一索引 | 业务规则与幂等由数据库兜底；MySQL 允许多个 NULL [3]，PG 默认同样允许多 NULL、`NULLS NOT DISTINCT` 可改为视为相等（PostgreSQL 15 起 [37]）[20] | 更新时唯一性检查多一次页读 | 有唯一性语义的列组合必建，见第 3 节 |
| 联合索引 | 一个索引顶多个最左前缀 [2][17] | 键变宽 | 高频查询的等值 + 排序组合 |
| 覆盖索引（PG 用 `INCLUDE` 载荷列 [22]） | 定位后免回表：MySQL 看 `Extra: Using index` [7]，PG 是 index-only scan [21] | 索引变宽、写放大增加 [24] | 高频点查/聚合且返回列少 |
| 部分索引（PG 原生 [18]；MySQL 没有，替代做法见第 4 节） | 只索引热子集，体积与写放大同步变小 | 查询谓词必须能蕴含索引谓词，否则计划器不用 [18][24] | 状态机表只查活跃行、软删除表 |
| 表达式/函数索引（MySQL 8.0.13 起 [3]；PG 原生 [19]） | 对列加工后的值仍可走索引 | 表达式必须与查询逐字匹配 [3][24] | 大小写折叠、JSON 取值、日期截断 |
| 前缀索引（`col(N)`） | 长字符串省空间 [3] | 无法完整解析 `ORDER BY` [9]，无法做覆盖索引 | 长字符列 + 空间敏感 |

索引类型：

| 类型 | 擅长 | 不擅长 | 场景 |
| --- | --- | --- | --- |
| B-tree | 等值、范围、排序，两家的默认 [16] | 无（通用标量列的答案） | 默认选择 |
| Hash（PG `USING HASH`） | 仅简单等值 [16] | 范围、排序、部分前缀 | 等值点查 |
| GIN（PG） | 容器与多值：jsonb、数组、tsvector、trigram [16] | 普通标量等值——不要给等值查询上 GIN [24] | 全文检索、JSONB、模糊匹配 |
| GiST（PG） | 范围类型、地理、KNN [16] | — | 空间与邻近检索 |
| BRIN（PG） | 物理有序大表的块区间摘要，体积极小 | 物理相关性被随机 UPDATE 静默破坏，用前查 `pg_stats.correlation` [24] | 时序追加型大表 |
| MySQL FULLTEXT | 文档型全文检索 | OLTP 高频写路径不适用（常见规范直接禁止 [23]） | 搜索走引擎，表内全文慎用 |

**怎么选**：

1. 先给「必须唯一」的列组合上唯一索引——这是业务规则，不是性能优化。
2. 高频查询从等值列推联合索引：等值在前、范围与排序列收尾（规则见第 3 节）；单列索引只在查询真的只有单列谓词时建。
3. 查询只取少数列且跑得极频繁才考虑覆盖索引；返回列多或查询不频繁，别为覆盖把索引撑宽。
4. PG 里 JSONB/全文/数组用 GIN，普通等值回到 B-tree；时序大表且确认物理有序才考虑 BRIN。
5. 每张表的索引数量有意识地封顶：常见规范建议单表不超过 5 个（经验值 [23]）；小米 soar 的 KEY.005 检查项就是「表建的索引过多」[25]。

## 3. 原理

- **聚簇索引与二级索引**：InnoDB 行数据存在聚簇索引（通常即主键）里；二级索引的每条索引记录除键列外还带主键值，要取其他列时用它回聚簇索引找整行（回表）[1]。两个推论：主键越长所有二级索引越大，主键要短 [1]；无主键时 InnoDB 用第一个非空唯一索引当聚簇索引，再没有就生成 6 字节 row_id 的隐藏聚簇索引 [1]。
- **B+ 树与树高**：整键 B+ 树扇出千级，三层可容纳千万行级（《MySQL 实战 45 讲》第 04 讲概括；小林 coding《图解 MySQL》的「单表 2000 万行」推导与 CS-Notes 三层实测是同一结论，见延伸阅读）。判断：加宽联合索引键对树高影响远小于行数与行宽，真正的成本是写入与空间，不是「树变高了」。
- **最左前缀**：联合索引按定义列序排序，可用前缀是最左连续列：`(col1, col2, col3)` 服务 `(col1)`、`(col1, col2)`、`(col1, col2, col3)`，单独查 `col2` 用不上 [2]。PG 同规则：等值约束的前导列，加上第一个非等值列上的范围约束，恒可用于限定扫描区间；其右侧列仍可在索引内过滤，但不缩小要扫的索引区间 [17]。范围列之后的列在 MySQL 里虽不能精确定位，仍可被索引条件下推（ICP）在引擎层过滤，`Extra: Using index condition` [6]；ICP 只用于 InnoDB 二级索引 [6]。
- **列顺序规则**：等值列在前，范围与排序列收尾。PG 官方的 exact rule 就是「前导列上的等值约束 + 第一个非等值列上的不等式约束恒被用于限定扫描区间」[17]；小米 soar 的评审规则 KEY.004 要求「索引属性顺序与查询对齐」，其源码 TODO 还写明「复合索引字段按散粒度由大到小排序，区分度最高的在最左边」[25]。区分度用 `COUNT(DISTINCT col)/COUNT(*)` 量化 [23][26]。注意：等值条件在 SQL 里的书写顺序无关（优化器会重排，CS-Notes 概括），关键是索引定义顺序。
- **覆盖索引与回表**：查询所需列全部在一个索引里即可免回表，MySQL 判据是 `Extra: Using index` [7]；PG 是 index-only scan，但能否真免堆访问取决于 visibility map（页面全部可见才免），刚被更新的表要等 VACUUM 后才稳定受益 [21]。PG 的 `INCLUDE` 列不参与搜索条件、不参与唯一性，只为 index-only scan 提供载荷 [22]；它不加速写入，反而增加写放大 [24]。
- **前缀索引**：`col(N)` 只索引前 N 个字符；InnoDB 前缀上限 767 字节（REDUNDANT/COMPACT 行格式）或 3072 字节（DYNAMIC/COMPRESSED）[3]；TEXT/BLOB 必须用前缀 [3]。两个硬限制：无法完全解析 `ORDER BY`——官方例子：CHAR(20) 只索引前 10 字节时超出部分无法区分，需 filesort [9]；被截断的列做不了覆盖索引（《MySQL 实战 45 讲》第 11 讲概括）。前缀长度按区分度选：`COUNT(DISTINCT LEFT(col, n)) / COUNT(DISTINCT col)` [26]。
- **降序索引**：MySQL 8.0 起 `DESC` 真按降序存键，此前被解析但忽略，只能倒序扫描且有性能代价 [4]；混合方向排序（`ORDER BY c1 DESC, c2 ASC`）要有匹配方向的索引才能避免 filesort [4][9]。方向不匹配时优化器仍可能用 Backward index scan 硬扫 [4][7]。降序索引仅 InnoDB、仅 BTREE [4]。PG 的 `CREATE INDEX` 一直支持 `ASC/DESC` 键序 [22]。
- **函数/表达式索引**：MySQL 8.0.13 起 functional key parts，如 `CREATE INDEX idx ON t ((LOWER(email)));`，查询表达式必须与索引定义逐字一致（含参数与 cast），且不能用于外键 [3]。PG 表达式索引里的函数必须 IMMUTABLE [22]；`lower(email)` 索引帮不了 `upper(email)` 或裸 `email` 查询 [24]。
- **唯一索引与 NULL**：MySQL 唯一索引允许多个 NULL [3]；PG 默认把 NULL 视为互不相等（多个 NULL 合法），`NULLS NOT DISTINCT` 改为视为相等 [20]（PostgreSQL 15 起 [37]）。两家的唯一性都只有 B-tree 能承担 [20]。判断：「先查到就插」挡不住并发——两个请求同时查都返回没有；唯一性屏障只能是唯一索引 + 冲突处理语句，应用层写法见 `references/sql/write-path-correctness.md`。
- **普通索引与唯一索引的写入差别**：唯一索引更新必须先读页判重，用不上 change buffer；普通索引在目标页不在内存时可先记 change buffer，写多读少的场景更快——但业务无法保证唯一时必须唯一索引，正确性优先（《MySQL 实战 45 讲》第 09 讲概括）。版本差异要知道：`innodb_change_buffering` 在 MySQL 8.0 默认是 `all`，8.4 起默认改为 `none`，源码里两处默认值不同 [38]；在默认关闭的版本上，这条写入差别并不存在。
- **索引失效的两类机理**：一类是写法破坏 B+ 树有序性——对列套函数或算术、隐式类型转换、前导通配 `LIKE '%x'`、违反最左前缀；另一类是优化器按成本主动放弃——回表太多、`OR` 任一侧无索引、`IN` 列表过长（等值区间数达到 `eq_range_index_dive_limit`，默认 200，就从 index dive 切换为统计估算 [10][11]）。后者不是失效，是正确决策 [23]。
- **字符集与排序规则**：utf8mb4 的 varchar 每字符按 4 字节进 key_len；关联列字符集或排序规则不一致会让 join 对列套隐式转换，索引失效（《MySQL 实战 45 讲》第 18 讲概括；JavaGuide 收录的规范要求「存储相同数据的列名和列类型必须一致」[23]）。PG 的文本索引与查询的 collation/opclass 必须一致，否则索引不可用 [24]；immich 为精确字节序比较把列改成 `COLLATE "C"` 并重建索引 [31]。
- **PG 的索引与 MVCC、膨胀**：PG 的 MVCC 把旧版本留在堆内，索引条目要等 VACUUM 清理；index-only scan 依赖 visibility map，写频繁的表会退化为普通 index scan [21]。生产重建索引用 `REINDEX CONCURRENTLY`（PG 12+），不能在事务块内 [22][24]。

## 4. 参考实现

以下 DDL 与查询均为示例自拟、未实跑。目标：一张订单表的联合索引同时服务「等值过滤、范围过滤、按时间倒序、分页」。

### 4.1 MySQL（InnoDB）

```sql
CREATE TABLE orders (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id    BIGINT UNSIGNED NOT NULL,
  channel_id BIGINT UNSIGNED NOT NULL,
  status     TINYINT UNSIGNED NOT NULL DEFAULT 0,
  amount     DECIMAL(12,2)    NOT NULL DEFAULT 0,
  remark     VARCHAR(255)     NOT NULL DEFAULT '',
  created_at DATETIME(3)      NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3)      NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
               ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  -- 等值(user_id) + 等值(status) + 范围/排序(created_at)
  KEY idx_user_status_created (user_id, status, created_at),
  -- 降序索引（MySQL 8.0，InnoDB/B-tree）[4]
  KEY idx_channel_created (channel_id, created_at DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 这条查询被上面第一个索引完整服务：
SELECT id, amount, status, created_at FROM orders
WHERE user_id = ? AND status = ?            -- 两个等值列精确定位
  AND created_at >= ? AND created_at < ?    -- 范围列收尾
ORDER BY created_at DESC                    -- 与索引内顺序一致，免 filesort [9]
LIMIT 20;
```

覆盖索引（高频统计查询免回表）：

```sql
ALTER TABLE orders
  ADD KEY idx_user_created_amount (user_id, created_at, amount);

-- WHERE 两列 + 聚合列都在索引里（id 是主键，天然在二级索引叶子 [1]）
-- EXPLAIN 应显示 Extra: Using index [7]
SELECT COUNT(*), MAX(amount) FROM orders
WHERE user_id = ? AND created_at >= ?;
```

函数索引（8.0.13+；查询必须写一模一样的表达式）[3]：

```sql
CREATE INDEX idx_users_email_lower ON users ((LOWER(email)));
SELECT * FROM users WHERE LOWER(email) = ?;   -- 走索引
SELECT * FROM users WHERE email = ?;          -- 不走这个索引
```

「部分唯一索引」的 MySQL 替代（MySQL 没有部分索引）：利用「唯一索引允许多个 NULL」[3]，把软删时间放进唯一键：

```sql
-- deleted_at 为 NULL 表示活跃行：活跃行受唯一性约束；
-- 软删行各自带不同时间戳，互不冲突。
-- 注意：同一条语句批量软删的多行会拿到相同的 deleted_at 而撞唯一键。
-- 要么逐行写不同的时间戳，要么加一列可空的"软删代次"一起进唯一键，
-- 要么换下面 PostgreSQL 的部分唯一索引。
ALTER TABLE inventory_items
  ADD UNIQUE KEY uk_user_sku_alive (user_id, sku, deleted_at);
```

### 4.2 PostgreSQL 对照

```sql
-- 部分唯一索引：键窄，且直接表达业务规则 [18][20]
CREATE UNIQUE INDEX inventory_items_user_sku_alive_uk
  ON inventory_items (user_id, sku) WHERE deleted_at IS NULL;

-- 覆盖索引：INCLUDE 载荷列不参与搜索与唯一性 [22]
CREATE INDEX orders_user_created_amount_idx
  ON orders (user_id, created_at) INCLUDE (amount);

-- 表达式索引（函数需 IMMUTABLE [22]）
CREATE INDEX users_email_lower_idx ON users (LOWER(email));
```

对照第 4.1 节的软删方案：MySQL 方案把 `deleted_at` 排进键（键变宽、NULL 占位），PG 方案键窄且语义直白。判断：两种都能用，评审时要求写明选的是哪种、为什么。

### 4.3 给已有查询补索引的上线步骤

MySQL（在线建二级索引是 INPLACE 且允许并发 DML [12]；不可见索引优化器忽略但持续维护，建的时候就指定，不会出现「先被选中再隐身」的窗口 [5]）：

```sql
-- 1. 直接建成不可见索引：优化器不会选它，但写入照常维护它 [5]
ALTER TABLE orders
  ADD INDEX idx_user_status_created (user_id, status, created_at),
  ALGORITHM=INPLACE, LOCK=NONE, INVISIBLE;
-- 2. 核对：它会不会被优化器选中（不可见索引的验证办法见官方 Invisible Indexes 一节 [5]）；
--    业务跑一个周期后查使用统计（见第 7 节）
EXPLAIN SELECT ...;
-- 3. 转正
ALTER TABLE orders ALTER INDEX idx_user_status_created VISIBLE;
```

PostgreSQL（`CONCURRENTLY` 不阻塞写，但不能在事务块内；失败会留下 `INVALID` 索引，需 DROP 后重来 [22]）：

```sql
-- 1. 不锁写地建
CREATE INDEX CONCURRENTLY orders_user_status_created_idx
  ON orders (user_id, status, created_at);
-- 2. 核对：计划里出现 Index Scan using orders_user_status_created_idx
EXPLAIN SELECT ...;
-- 3. PG 没有不可见索引；CONCURRENTLY 建好即生效，
--    若发现无用则 DROP INDEX CONCURRENTLY（同样不阻塞写）
```

大表 DDL 的锁与等待控制还有一套上线纪律（低峰、备库先做、主从延迟评估），属「在线改表」专题，本文不展开。

## 5. 真实项目怎么做

| 项目 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| open-ai-canvas | `backend/internal/repository/analytics.go:135-141`（查询）；`backend/internal/model/models_channel.go:154,160,191`（索引） | 模型可用性面板按 `request_kind='create'`、`status IN (...)` 等值过滤后按 `created_at desc` 取 limit；gorm tag 组出 `idx_api_logs_kind_status_created (request_kind, status, created_at)`，等值列 priority 1/2 在前、时间列 priority 3 收尾 | 同表还并行存在多组「状态+时间」联合索引，用前缀复用一顶多，代价是日志表每行写多个索引；照搬前确认自己的高频查询带固定等值前缀 [28] |
| open-ai-canvas | `backend/internal/repository/drama_settings_presets.go:12`（查询）；`backend/internal/model/models_drama.go:89-97`（索引） | 列表查询 `WHERE user_id = ? ORDER BY updated_at DESC, id DESC`；索引 `(user_id, updated_at DESC)` 的排序列显式 `sort:desc`，与查询方向一致 | 依赖 MySQL 8.0 降序索引 [4]；8.0 之前 `DESC` 被忽略只能倒序扫描，照搬前确认库版本 [28] |
| chatwoot | `app/finders/notification_finder.rb:17-24`、`app/finders/notification_finder.rb:69-75`（查询）；`db/migrate/20250805160307_add_notifications_performance_index.rb:5-9`（索引） | 未读计数走 `user_id + account_id + read_at IS NULL (+ snoozed_until IS NULL)`；联合索引把 NULL 谓词列排进键序 `(user_id, account_id, snoozed_until, read_at)`，迁移注释直接写明服务的查询模式 | 用 `algorithm: :concurrently` 在线建。判断：迁移注释写「服务哪条查询」是低成本评审习惯，AI 生成的迁移很少带 [29] |
| matomo | `core/Tracker/Model.php:528-535`（查询）；`core/Db/Schema/Mysql.php:218-220`（索引） | 访客识别三套「等值 + 时间窗」查询对应三条联合索引：`(idsite, config_id, visit_last_action_time)`、`(idsite, visit_last_action_time)`、`(idsite, idvisitor, visit_last_action_time DESC)`——等值列在前、时间列收尾，第三条显式 DESC | 高频写入的统计表只为识别路径建索引；照搬前确认自己查询的等值列集合 [30] |
| immich | `server/src/repositories/asset.repository.ts:546-553`（查询）；`server/src/schema/migrations/1795654396198-AssetOriginalPathByteOrder.ts:4-8`（索引） | 等值定位 `libraryId + originalPath` 后要取 id/status 等 5 列，PG `INCLUDE` 挂成非键载荷列实现 index-only scan [21][22]；同一迁移把首列从低选择性的 originalPath 反转为 libraryId，并把列改成 `COLLATE "C"` | 列序反转 + INCLUDE + collation 三件事一次迁移做完；INCLUDE 增加写放大 [24]，是读路径换来的，照搬前确认查询确实取这批列 [31] |
| zulip | `zerver/models/messages.py:681-690`（查询）；`zerver/models/messages.py:585-651`（索引） | UserMessage 大表按位掩码 flags 建 8 个 `condition=Q(...)` 部分索引（mentioned/unread/is_private/推送等），键列固定 `(user_profile, message)`，由谓词裁剪行集；查询处注释写明用哪个索引 | 未读/提及行只占少数，部分索引远小于全量索引；代价是每个谓词一个索引，且查询谓词必须能蕴含索引谓词才被计划器采用 [18][24][32] |
| zulip | `zerver/lib/users.py:257-272`（查询）；`zerver/models/users.py:742-755`（索引） | 跨 realm bot 邮箱大小写不敏感匹配用 `upper(email::text)`，模型层建 `Upper("email")` 表达式索引与 `Upper(F("email"))` 唯一约束，表达式与查询逐字一致 | 表达式索引必须逐字匹配 [3][24]；顺序是让索引适配既有查询习惯，而不是让所有查询改写法 [32] |
| chatwoot | `db/migrate/20261009094528_create_copilot_runs.rb:69-74`（索引） | 恢复任务只关心 queued/running 两态：`index_copilot_runs_claimable ON status WHERE status IN ('queued','running')`；注释写明「表会一直增长」所以只索引活跃行 | 部分索引体积与写放大只随活跃行增长；谓词枚举值写死在迁移里，照搬前确认值域稳定 [29] |
| jeepay | `jeepay-service/src/main/java/com/jeequan/jeepay/service/impl/PayOrderService.java:137-147`（查询）；`docs/sql/init.sql:288-290`（索引） | 支付订单表 `UNIQUE KEY Uni_MchNo_MchOrderNo (mch_no, mch_order_no)` 承担商户单号幂等；`queryMchOrder` 的查询列序与唯一键列序完全对齐 | 唯一索引既是约束又是查询路径，一石二鸟；项目用 `Uni_` 前缀（soar 建议 `uk_`，规则 STA.003 [25]）。判断：先想清楚唯一键的列序服务哪类查询再定 [33] |
| shlink | `module/Core/src/Visit/Listener/ShortUrlVisitsCountTracker.php:90-98`（查询）；`module/Core/migrations/Version20240306132518.php:53-59`（索引） | 短链计数用 `(short_url_id, potential_bot, slot_id)` 唯一索引 + `ON CONFLICT ... DO UPDATE SET count = count + 1`（MySQL 分支 `ON DUPLICATE KEY UPDATE`，同文件 78-85 行）；slot 由 `random()*100` 打散同一短链的写热点 | 用唯一键把计数原子化，写并发靠 100 个槽位摊薄；读侧要聚合 100 行——写热点与读放大的交换 [34] |
| open-ai-canvas | `backend/internal/repository/canvas_mutation_receipts.go:20-31`（查询）；`backend/internal/model/models_canvas_sync.go:25-30`（索引） | 画布变更回执以 `(user_id, canvas_id, mutation_id)` 唯一索引定义「同一 mutation 只处理一次」，写入用 `ON CONFLICT ... DO NOTHING`，按受影响行数判重放 | 唯一索引承担幂等规则，应用层先查只是优化不是屏障（详见 `references/sql/write-path-correctness.md`）[28] |
| killbill | `invoice/src/main/resources/org/killbill/billing/invoice/ddl.sql:79-84`（索引） | invoice_items 的 subscription_id/invoice_id/account_id/linked_item_id 四个引用列各建单列索引，另有 `(tenant_record_id, account_record_id)` 租户前缀复合索引 | 外键列无索引时父表删除/更新会全扫子表，MySQL 不自动补二级索引，DDL 手工建；照搬前确认这些方向真有查询 [35] |
| immich | `server/src/schema/tables/tag.table.ts:17`、`server/src/schema/tables/tag.table.ts:22-28`（索引） | tag 表 userId 外键声明 `index: false`，注释 `[userId, value] makes this redundant`——唯一索引 `(userId, value)` 的最左前缀已覆盖按 userId 查询 | 「外键列必须有索引」的完备形态是「有查询路径可达的索引」，不一定是单列索引；给每个 FK 默认建单列索引是常见浪费 [31] |
| litellm | `litellm/proxy-extras/litellm_proxy_extras/request_log_indexes.py:1-9`、`litellm/proxy-extras/litellm_proxy_extras/request_log_indexes.py:65-87`（索引） | Prisma 声明不了 WHERE 谓词，受限用户查询的部分索引（`("user_id") WHERE blocked OR budget_id IS NOT NULL ...`）由自建 DDL 清单接管，索引名与 Prisma 推导名对齐避免重建；启动时检测同列序重复索引并给出 DROP 语句（`litellm/proxy-extras/litellm_proxy_extras/request_log_indexes.py:340-361`） | DDL 以 `SET lock_timeout = 200ms` 有界等待执行（`litellm/proxy-extras/litellm_proxy_extras/request_log_indexes.py:90`、`litellm/proxy-extras/litellm_proxy_extras/request_log_indexes.py:235-258`），等不到锁就留给下次——宁可延迟建索引也不长时间挡写。判断：ORM 表达力不够时，「自建清单 + 命名对齐」比散落的手写迁移好维护 [36] |

## 6. 常见坑

**AI 最常写错的**（评审 AI 生成的 DDL 与查询时逐条对照）：

1. 按 WHERE 列逐个建单列索引：错——`CREATE INDEX idx_status ON orders(status); CREATE INDEX idx_channel ON orders(channel_id);` 配 `WHERE channel_id=? AND status=?`。根因：每查询只能有效用一个索引，两个单列索引合并（Index Merge）成本也高。修法：`CREATE INDEX idx_channel_status ON orders (channel_id, status);`（[2][23]）。
2. 联合索引把范围/排序列夹在中间：错——`KEY (user_id, created_at, status)` 配 `WHERE user_id=? AND status=? ORDER BY created_at DESC`。根因：范围列之后的等值列不能精确定位，status 白排在后面。修法：`(user_id, status, created_at)`，等值在前、范围排序收尾（[17][25]）。
3. 对列套函数：错——`WHERE DATE(created_at) = '2026-01-01'`。根因：函数破坏列值的有序性。修法：`WHERE created_at >= '2026-01-01' AND created_at < '2026-01-02'`；改不动时用函数索引，且查询表达式必须与索引逐字一致（[3][23]）。
4. 隐式类型转换：错——`WHERE phone = 1300000001`（phone 是 varchar）。根因：转换发生在字符串列一侧，等于对列套 CAST。修法：`WHERE phone = '1300000001'`；方向规律是「数字列配字符串常量安全，字符串列配数字值危险」（[23]）。
5. 前导通配：错——核心搜索写 `WHERE name LIKE '%foo%'`。根因：无法定位扫描起点。修法：前缀匹配 `LIKE 'foo%'` 可用索引；全模糊是检索问题，换搜索引擎（[23][25]）。
6. 排序方向与索引不符：错——`ORDER BY created_at DESC, id ASC` 配全升序索引还指望免排序。根因：混合方向需要匹配方向的键序（8.0 前 `DESC` 被忽略）。修法：8.0 起建 `INDEX (created_at DESC, id ASC)`，或让排序方向一致（[4][9]）。
7. 随机 UUID 当 InnoDB 主键：根因：随机插入点导致页分裂，且 16 字节键进每一个二级索引叶子。修法：自增或趋势递增 ID；确需 UUID 对外暴露时主键另用自增（[1][23]）。
8. OR 混搭无索引列：错——`WHERE a=1 OR b=2` 而 b 无索引。根因：任一侧无索引即全表扫描，官方多列索引文档明确列出这种 OR 不走索引 [2]。修法：两侧都有索引、或改 `UNION ALL`；同列多值用 `IN`（[23]）。
9. 把成本决策当失效：`status != 0`、`IS NOT NULL`、大 `IN`、`SELECT *` 不一定走不了索引——优化器按代价决定。根因：背「失效口诀」不看数据分布。修法：看 EXPLAIN 的 rows/filtered 再下结论（[7][23]）。
10. 低区分度列单独建索引：错——`CREATE INDEX idx_gender ON user(gender)`。根因：命中一半的行全部回表随机读，比全扫还慢。修法：并入联合索引靠前导列缩小范围，或干脆不建（[23]）。
11. 「先查到就插」当幂等屏障：根因：并发下两个请求同时 miss 同时插。修法：唯一索引 + `INSERT ... ON DUPLICATE KEY UPDATE` / `ON CONFLICT DO NOTHING`（见 `references/sql/write-path-correctness.md`）。
12. 冗余索引不清理：已有 `idx(a, b, c)` 又建 `idx(a, b)`、`idx(a)`。根因：前缀冗余，纯写税。修法：`sys.schema_redundant_indexes` 找出来删（[14]），litellm 还会在启动时对同列序重复索引报警 [36]。
13. 关联列类型/字符集不一致：错——`a.user_id varchar(32) utf8mb4` join `b.user_id varchar(64) utf8`。根因：join 时隐式字符集转换套在列上。修法：列名与列类型规范一致（[23]）。
14. PG 特有四连：给标量等值上 GIN、宣称 `INCLUDE` 消除所有回表、表达式索引与查询不逐字匹配、生产 `REINDEX` 不带 `CONCURRENTLY`——全部是 microsoft/postgres-skills 点名的模型高频错误 [24]。

**线上最常出事的**：

1. 现象：把普通索引改成唯一索引后，插入吞吐雪崩、内存命中率下降。根因：唯一性检查必须读页判重，用不上 change buffer（《MySQL 实战 45 讲》第 09 讲案例概括；这只发生在 change buffer 开启的版本上，8.4 起默认关闭 [38]）。修法：业务确实允许重复时改回普通索引；写后立即读的场景本就不该指望 change buffer。
2. 现象：大表建/重建索引期间业务写入大面积等待、主从延迟飙升。根因：普通 `CREATE INDEX` 会挡写（PG），或长事务压着 DDL 等锁。修法：MySQL 在线 DDL [12]、PG `CREATE INDEX CONCURRENTLY` 且不在事务块内 [22]；litellm 的做法是给 DDL 设 `SET lock_timeout`，等不到锁就退避重试，绝不长时间挡写 [36]。
3. 现象：一直很快的 SQL 偶发走全表扫。根因：统计信息陈旧（删除+插入交替、长事务干扰采样），行数估算失真误导优化器（《MySQL 实战 45 讲》第 10 讲概括）。修法：`ANALYZE TABLE t`（MySQL）[10]；PG 查 `pg_stat_user_tables.n_mod_since_analyze` 再 `ANALYZE` [24]。
4. 现象：删了不少行，表与索引文件却不缩小，索引比数据还大。根因：删除只标记不回收，留下空洞（《MySQL 实战 45 讲》第 13 讲概括）。修法：MySQL 重建表（`ALTER TABLE t ENGINE=InnoDB`）；PG `REINDEX CONCURRENTLY` + 归还膨胀给 autovacuum [22][24]。
5. 现象：唯一索引在线变更时部分行凭空消失。根因：上线前没查数据唯一性，部分在线变更工具对重复行的处理可能删数据——soar 规则 KEY.009 专门警告这一点 [25]。修法：建唯一索引前先 `SELECT col, COUNT(*) FROM t GROUP BY col HAVING COUNT(*) > 1`。
6. 现象：`DROP PRIMARY KEY` 再 `ADD PRIMARY KEY` 两条 DDL 跑了两遍全表重建。根因：InnoDB 改主键 = 重建整张表（《MySQL 实战 45 讲》第 05 讲概括）。修法：主键设计在建模期定好；确要改，评估重建窗口并一次完成。

## 7. 怎么验证

本节命令与语句均未实跑（本机无 MySQL/PostgreSQL 实例），语法与输出列以官方文档为准。执行计划的全貌解读与慢查询定位流程见 `references/sql/db-performance-tuning.md`，这里只写与索引判定直接相关的部分。

**MySQL：确认索引被用上**

```sql
EXPLAIN SELECT ... ;            -- 静态计划，不执行 [7]
EXPLAIN FORMAT=TREE SELECT ...; -- 8.0.16+ [8]
EXPLAIN ANALYZE SELECT ...;     -- 8.0.18+，真实执行，看 actual time/rows/loops [8]
```

- `EXPLAIN ANALYZE` 会真的执行语句，给出实际的行数、耗时与循环次数，估算与实际的差距一眼就能看出来（8.0.18 起；`FORMAT=TREE` 8.0.16 起）[8]。
- `type`：`system > const > eq_ref > ref > range > index > ALL`；`index` 是全索引扫描，只有配合 `Using index` 才是好形态 [7]。
- `key` / `key_len`：实际用的索引与「用到几列」；联合索引靠 key_len 反推列数 [7]。
- `rows` / `filtered`：估算扫描行数与过滤比例，InnoDB 的 rows 是采样估算，不是精确值 [7]。
- `Extra`：`Using index` = 覆盖索引 [7]；`Using index condition` = ICP [6]；`Using filesort` / `Using temporary` = 排序或分组没用上索引 [7][9]；`Backward index scan` = 倒序扫描 [7]。
- 优化器对 `IN` 长列表的估算在 `eq_range_index_dive_limit`（默认 200）处从 index dive 切换为统计 [10][11]，列表超长时先 `ANALYZE TABLE` 再看计划。

**MySQL：找没用过的索引与重复索引**

三个入口：`sys.schema_unused_indexes` 汇总服务器启动以来零使用的索引，要运行足够久、负载有代表性才有意义 [13]；`table_io_waits_summary_by_index_usage` 给每个索引的读写计数，`INDEX_NAME` 为 NULL 的行是不走索引的表 I/O [15]；`sys.schema_redundant_indexes` 直接列出冗余索引并给出可执行的 DROP 语句 [14]。

```sql
-- 长期未使用的索引（要求服务器运行足够久、负载有代表性 [13]）
SELECT * FROM sys.schema_unused_indexes
WHERE object_schema NOT IN ('mysql', 'performance_schema', 'sys');

-- 每个索引的读写计数：COUNT_STAR = 0 即零使用；
-- INDEX_NAME IS NULL 的行是没用索引的表 I/O（全表扫描与插入）[15]
SELECT OBJECT_SCHEMA, OBJECT_NAME, INDEX_NAME,
       COUNT_READ, COUNT_WRITE, COUNT_STAR
FROM performance_schema.table_io_waits_summary_by_index_usage
WHERE OBJECT_SCHEMA = 'app' AND INDEX_NAME IS NOT NULL
ORDER BY COUNT_STAR;

-- 重复/冗余索引，直接给出 DROP 语句 [14]
SELECT table_schema, table_name, redundant_index_name,
       dominant_index_name, sql_drop_index
FROM sys.schema_redundant_indexes;

-- 下线流程：先隐形观察（索引仍维护写入 [5]），确认无影响再删
ALTER TABLE orders ALTER INDEX idx_suspect INVISIBLE;
-- 观察一个业务周期后：
ALTER TABLE orders DROP INDEX idx_suspect;
```

**PostgreSQL**

```sql
EXPLAIN (ANALYZE, BUFFERS) SELECT ...;
-- rows= 与 actual rows= 差一个量级时先修统计再动索引 [24]
SELECT n_mod_since_analyze, last_analyze FROM pg_stat_user_tables WHERE relname = 't';
ANALYZE t;
-- 零使用的索引（注意计数会被统计重置清零，观察周期要够长）
SELECT schemaname, relname, indexrelname, idx_scan
FROM pg_stat_user_indexes WHERE idx_scan = 0;
```

- 时间要乘 loops：`0.1 ms × 10,000 loops = 1 秒`（pg-skills 点名的模型高频错误之一）[24]。
- 确认部分/表达式索引被选中：计划里出现对应索引名的 `Index Scan using ...`；部分索引只有查询谓词能蕴含索引谓词时才可能被选中 [18][24]。
- index-only scan 要看 `Heap Fetches`：刚写入多的表该值高，visibility map 还没跟上 [21]。

**索引对写入的影响怎么量**

- 压测对比（示例自拟）：同一份种子数据、同一并发度，对比加索引前后 insert/update 吞吐与 P99；结论只在同数据量下成立。
- 空间账：`SHOW TABLE STATUS LIKE 'orders'` 的 `Index_length` 与 `Data_length` 之比；PG 用 `pg_relation_size('idx_name')`。CS-Notes 的参照值：4 个二级索引让 50 万行插入从约 2.0 秒涨到约 5.2 秒、索引约占数据体积的八成（署名 CS-Notes）。
- 数量账：把「每张表的索引个数」纳入例行巡检（soar KEY.005 的思路 [25]），重复索引用 `sys.schema_redundant_indexes` [14] 或 litellm 式启动检查 [36] 找出来。

**加索引之前先回答（评审清单）**

| 问题 | 不合格的回答 |
| --- | --- |
| 这条查询的等值列、范围列、排序列分别是什么 | 「给 status 建个索引」 |
| 已有索引的最左前缀能不能复用 | 没看现有索引清单就新建 |
| 表多少行、谓词命中率多少 | 千行小表也要建 |
| 这条查询每天跑多少次 | 一年跑一次的后台查询也建 |
| 这个索引能服务几条查询 | 为一条低频查询建第 N 个索引 |
| 唯一索引上线前查重了吗 | 直接 `CREATE UNIQUE INDEX` |
| 大表的上线方式是什么 | 高峰期直接建、不评估锁与延迟 |
| 单表索引数量封顶了吗 | 每个 WHERE 列一个 |
| 怎么验证它被用上了 | 「应该会走吧」 |
| 索引的命名与回滚方案是什么 | 名字随手起，不行就删了重建 |

## 8. 什么时候不该这么做

- 表只有几千行：全表扫描更快，索引是负收益（优化器也会自己放弃）[23]。
- 写多读少的原始流水表：索引压到「主键 + 必要唯一约束」，分析进汇总表或另建读侧存储；CS-Notes 的插入实测（见第 1 节）就是这条的量级依据。
- 低频管理后台查询：为它建索引会让每条写入持续付税；先走慢查询治理（`references/sql/db-performance-tuning.md`），确认频率与收益再动。
- 命中占比高（经验值 20%~30% 以上）的谓词：优化器本来就会选全扫，建了也白建 [23]。
- 全模糊搜索、复杂多条件检索：这是搜索引擎的活，B-tree 救不了 `'%x%'`。
- PG 里物理无序、随机 UPDATE 频繁的表上 BRIN：相关性被静默破坏后索引名存实亡 [24]。
- 覆盖索引要把大量列挂进去才覆盖得了：写放大超过收益，考虑读侧物化或搜索引擎。
- 业务真的允许重复的列组合：别为了「防重」上唯一索引——错误约束会让线上写入直接失败；唯一性是业务规则，先确认规则再说。
- 「以防万一」的索引：没有对应查询就不该存在；上线方式（第 4.3 节）保证了它可以先灰度再转正，不要跳过核对直接建死。

## 面试追问

1. **InnoDB 二级索引叶子为什么存主键而不存行地址？** 行会因页分裂而移动，存主键只需维护聚簇索引一处；代价是主键越长二级索引越大，所以主键要短 [1]。
2. **联合索引 `(a, b, c)`，`WHERE a=1 AND c=3` 能用到什么？** 只有 `a` 精确定位；`c` 不能缩小索引扫描区间，但可作为索引内过滤条件（MySQL 下可被 ICP 下推）[2][6][17]。
3. **普通索引和唯一索引怎么选？** 查询性能几乎无差（按页读，多判断一次可忽略）；差别在写入——唯一索引用不上 change buffer（8.4 起默认关闭 [38]）；业务无法保证唯一时必须唯一索引，正确性优先（《MySQL 实战 45 讲》第 09 讲概括）。
4. **为什么推荐自增主键？随机 UUID 的代价链条是什么？** 追加写不分裂页；随机键导致页分裂 + 缓冲池污染 + 所有二级索引叶子变大，写放大是全表性的（[1][23]，《MySQL 实战 45 讲》第 04 讲概括；树高与扇出的量级推导另见 [27]）。
5. **给一张两亿行的表加索引，你怎么上线？** MySQL：在线 DDL 低峰执行、可选不可见索引灰度、评估主从延迟与磁盘 [12][5]；PG：`CREATE INDEX CONCURRENTLY`、不在事务块内、失败清理 INVALID 索引 [22]；两边都要先回答第 7 节的评审清单。

## 来源

- [1] [doc] MySQL 8.0 Reference Manual, InnoDB Index Types（聚簇索引、二级索引存主键、GEN_CLUST_INDEX、主键宜短）：https://dev.mysql.com/doc/refman/8.0/en/innodb-index-types.html
- [2] [doc] MySQL 8.0 Reference Manual, Multiple-Column Indexes（最左前缀、OR 不走索引的反例）：https://dev.mysql.com/doc/refman/8.0/en/multiple-column-indexes.html
- [3] [doc] MySQL 8.0 Reference Manual, CREATE INDEX Statement（functional key parts 8.0.13+、前缀索引 767/3072 字节、BLOB/TEXT 必须前缀、唯一索引允许多个 NULL、函数索引不能用于外键）：https://dev.mysql.com/doc/refman/8.0/en/create-index.html
- [4] [doc] MySQL 8.0 Reference Manual, Descending Indexes（8.0 真降序、仅 InnoDB/B-tree、混合方向排序）：https://dev.mysql.com/doc/refman/8.0/en/descending-indexes.html
- [5] [doc] MySQL 8.0 Reference Manual, Invisible Indexes（优化器忽略、持续维护、主键不可隐身、建索引时即可指定 INVISIBLE）：https://dev.mysql.com/doc/refman/8.0/en/invisible-indexes.html
- [6] [doc] MySQL 8.0 Reference Manual, Index Condition Pushdown Optimization（仅 InnoDB 二级索引、`Using index condition`）：https://dev.mysql.com/doc/refman/8.0/en/index-condition-pushdown-optimization.html
- [7] [doc] MySQL 8.0 Reference Manual, EXPLAIN Output Format（type/key/key_len/rows/filtered/Extra 各值定义）：https://dev.mysql.com/doc/refman/8.0/en/explain-output.html
- [8] [doc] MySQL 8.0 Reference Manual, EXPLAIN Statement（EXPLAIN ANALYZE 8.0.18+、TREE 8.0.16+）：https://dev.mysql.com/doc/refman/8.0/en/explain.html
- [9] [doc] MySQL 8.0 Reference Manual, ORDER BY Optimization（索引无法解析 ORDER BY 的情形清单、前缀索引用不了排序、Using filesort）：https://dev.mysql.com/doc/refman/8.0/en/order-by-optimization.html
- [10] [doc] MySQL 8.0 Reference Manual, Range Optimization（index dive 与 IN 等值区间估算）：https://dev.mysql.com/doc/refman/8.0/en/range-optimization.html
- [11] [doc] MySQL 8.0 Reference Manual, Server System Variables（`eq_range_index_dive_limit` 默认 200）：https://dev.mysql.com/doc/refman/8.0/en/server-system-variables.html#sysvar_eq_range_index_dive_limit
- [12] [doc] MySQL 8.0 Reference Manual, Online DDL Operations（加二级索引 INPLACE、允许并发 DML、不重建表）：https://dev.mysql.com/doc/refman/8.0/en/innodb-online-ddl-operations.html
- [13] [doc] MySQL 8.0 Reference Manual, sys Schema — The schema_unused_indexes View（列定义与「运行够久才有意义」的告警）：https://dev.mysql.com/doc/refman/8.0/en/sys-schema-unused-indexes.html
- [14] [doc] MySQL 8.0 Reference Manual, sys Schema — The schema_redundant_indexes View（冗余/重复索引与 `sql_drop_index`）：https://dev.mysql.com/doc/refman/8.0/en/sys-schema-redundant-indexes.html
- [15] [doc] MySQL 8.0 Reference Manual, The table_io_waits_summary_by_index_usage Table（按索引的 I/O 等待计数、NULL INDEX_NAME 语义）：https://dev.mysql.com/doc/mysql-perfschema-excerpt/8.0/en/performance-schema-table-io-waits-summary-by-index-usage-table.html
- [16] [doc] PostgreSQL Documentation, Index Types（B-tree/Hash/GIN/GiST/SP-GiST/BRIN 各自适用面）：https://www.postgresql.org/docs/current/indexes-types.html
- [17] [doc] PostgreSQL Documentation, Multicolumn Indexes（exact rule、32 列上限、联合索引宜少用）：https://www.postgresql.org/docs/current/indexes-multicolumn.html
- [18] [doc] PostgreSQL Documentation, Partial Indexes（谓词蕴含要求、参数化查询不可用）：https://www.postgresql.org/docs/current/indexes-partial.html
- [19] [doc] PostgreSQL Documentation, Indexes on Expressions（表达式索引维护代价与查询匹配）：https://www.postgresql.org/docs/current/indexes-expressional.html
- [20] [doc] PostgreSQL Documentation, Unique Indexes（仅 B-tree 可唯一、NULL 默认互不相等、NULLS NOT DISTINCT）：https://www.postgresql.org/docs/current/indexes-unique.html
- [21] [doc] PostgreSQL Documentation, Index-Only Scans（visibility map 决定免堆访问、INCLUDE 载荷列）：https://www.postgresql.org/docs/current/indexes-index-only-scans.html
- [22] [doc] PostgreSQL Documentation, CREATE INDEX（CONCURRENTLY 两遍扫描与事务块限制、INCLUDE 语义、IMMUTABLE 要求、ASC/DESC 键序）：https://www.postgresql.org/docs/current/sql-createindex.html
- [23] [oss] Snailclimb/JavaGuide（Apache-2.0），commit `2396368`：`docs/database/mysql/mysql-index.md`、`docs/database/mysql/mysql-index-invalidation.md`、`docs/database/mysql/index-invalidation-caused-by-implicit-conversion.md`、`docs/database/mysql/mysql-high-performance-optimization-specification-recommendations.md`（索引优缺点、失效两类机理、隐式转换实测、主键与索引规范、区分度公式、单表索引数量建议）
- [24] [oss] microsoft/postgres-skills（MIT），commit `b10cde4`：`plugin/skills/postgresql-best-practices/references/postgresql-advanced-indexing.md`、`plugin/skills/postgresql-best-practices/references/postgresql-query-performance.md`、`plugin/skills/postgresql-best-practices/SKILL.md`（GIN 滥用、INCLUDE 写放大、BRIN 相关性、REINDEX CONCURRENTLY、表达式逐字匹配、collation 一致、统计先行、乘 loops）
- [25] [oss] XiaoMi/soar（Apache-2.0），commit `5ed8574`：`advisor/rules.go`（KEY.004 索引列序对齐与区分度注释、KEY.005 索引过多、KEY.008 排序方向、KEY.009 唯一索引查重、STA.003 索引命名前缀、ARG.001 前导通配、ARG.003 隐式转换）
- [26] [oss] dunwu/db-tutorial（CC BY-SA 4.0），commit `47d7d15`：`docs/12.数据库/03.关系型数据库/02.Mysql/05.Mysql索引.md`（区分度 SQL、前缀索引与覆盖索引、最左前缀）
- [27] [oss] yongxinz/backend-interview（MIT），commit `888e5d4`：`MySQL/mysql-index-b-plus.md`（B+ 树特性与层数推导）
- [28] [oss] ddcat-ai/open-ai-canvas（MIT），commit `037b5833`：文中 `backend/**` 路径:行号均基于该 commit 阅读
- [29] [oss] chatwoot/chatwoot（MIT，`enterprise/` 目录另有授权），commit `c9204f1`：`app/finders/notification_finder.rb`、`db/migrate/20250805160307_add_notifications_performance_index.rb`、`db/migrate/20261009094528_create_copilot_runs.rb`、`db/migrate/20261029104503_add_index_to_conversations_sla_policy_id.rb`
- [30] [oss] matomo-org/matomo（GPL-3.0），commit `0a36ed9`：`core/Tracker/Model.php`、`core/Db/Schema/Mysql.php`
- [31] [oss] immich-app/immich（AGPL-3.0），commit `a703878`：`server/src/schema/tables/asset.table.ts`、`server/src/schema/tables/tag.table.ts`、`server/src/schema/migrations/1795654396198-AssetOriginalPathByteOrder.ts`、`server/src/repositories/asset.repository.ts`
- [32] [oss] zulip/zulip（Apache-2.0），commit `a33a3a5`：`zerver/models/messages.py`、`zerver/models/users.py`、`zerver/lib/users.py`
- [33] [oss] jeequan/jeepay（LGPL-3.0），commit `e1ac908`：`docs/sql/init.sql`、`jeepay-service/src/main/java/com/jeequan/jeepay/service/impl/PayOrderService.java`
- [34] [oss] shlinkio/shlink（MIT），commit `80599b8`：`module/Core/src/Visit/Listener/ShortUrlVisitsCountTracker.php`、`module/Core/migrations/Version20240306132518.php`
- [35] [oss] killbill/killbill（Apache-2.0），commit `66ad031`：`invoice/src/main/resources/org/killbill/billing/invoice/ddl.sql`
- [36] [oss] BerriAI/litellm（MIT，`litellm/enterprise/` 目录另有授权），commit `8a9378c`：`litellm/proxy-extras/litellm_proxy_extras/request_log_indexes.py`、`litellm/proxy-extras/litellm_proxy_extras/schema.prisma`
- [37] [doc] PostgreSQL 15 Release Notes（新增 `UNIQUE NULLS NOT DISTINCT`）：https://www.postgresql.org/docs/15/release-15.html
- [38] [oss] mysql/mysql-server（GPL-2.0，许可证以仓库声明为准）的 `storage/innobase/handler/ha_innodb.cc`：8.0 分支里 `change_buffering` 的默认值是 `IBUF_USE_ALL`，8.4 分支是 `IBUF_USE_NONE`。https://github.com/mysql/mysql-server/blob/8.0/storage/innobase/handler/ha_innodb.cc ；https://github.com/mysql/mysql-server/blob/8.4/storage/innobase/handler/ha_innodb.cc

## 延伸阅读

- 《MySQL 实战 45 讲》（林晓斌）——第 04/05/09/10/11/13/18 讲：索引模型、回表与覆盖、普通与唯一索引、change buffer、优化器选错索引、字符串加索引、空洞与重建、函数与隐式转换。
- 小林 coding《图解 MySQL》索引篇：B+ 树选型、单表 2000 万行的推导、页与行格式。
- CS-Notes（CyC2018）MySQL 部分：三层树高实测、插入与索引数量的写入实测、key_len 计算。
- Use The Index, Luke（Markus Winand）：Anatomy of an Index、The Where Clause、Index-Only Scan 各章。
