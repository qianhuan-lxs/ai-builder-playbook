# 索引设计：索引为查询而建——列序跟着查询形态走，每个索引都要付写入税

> 解决什么问题：给定一条查询，索引该怎么建、列怎么排、主键怎么选、什么时候用覆盖/部分/表达式/唯一索引、哪些写法让索引用不上、索引带来多少写入代价、怎么验证索引真的被用上。
> 何时读：建表或评审 AI 生成的 DDL 与查询、给线上慢 SQL 补索引、清理无用与重复索引、准备索引相关的面试追问。
> 核对时的版本：MySQL 8.0 参考手册、PostgreSQL 19 官方文档（docs/current）、Use The Index, Luke（Markus Winand）。
> 状态：定稿

## 1. 先判断：用不用，用哪种

**先回答「这条查询每天跑多少次、表每年涨多少行」**，再回答「建什么索引」。本文 MySQL（InnoDB）为主、PostgreSQL 并列对照；慢查询的定位路径见 `references/sql/db-performance-tuning.md`，应用层幂等写法见 `references/sql/write-path-correctness.md`。

- **行数**：几千行以内的小表不值得精心设计联合索引——全表顺序扫描比「索引定位 + 回表」更快，优化器自己也会选 `ALL` [21]。
- **选择性**：用 `SELECT COUNT(DISTINCT col) / COUNT(*) FROM t;` 估区分度。命中占比高（经验值约 20%~30%，非官方保证，随数据分布变化）时顺序扫描比大量随机回表便宜，优化器会主动放弃索引——这不是失效，是正确决策 [21]。
- **读写比**：写多读少的表每个索引都是写放大。CS-Notes 的实测（署名，见延伸阅读）：50 万行插入，无二级索引约 2.0 秒，带 4 个二级索引约 5.2 秒。

判断：两个答案都不大的表，索引设计就是「主键 + 唯一约束」，到此为止。

**不该建索引的时候**：

| 想挡的事 | 用什么代替 |
| --- | --- |
| 全模糊搜索 `'%x%'`、复杂多条件检索 | 搜索引擎的活，B-tree 救不了 |
| 命中占比高（经验值 20%~30% 以上）的谓词 | 优化器本来就会选全扫，建了也白建 [21] |
| 写多读少的原始流水表 | 索引压到「主键 + 必要唯一约束」，分析进汇总表或读侧存储 |
| 低频管理后台查询 | 接受它慢；先走慢查询治理确认频率与收益再动 |
| 业务真的允许重复的列组合 | 别为「防重」上唯一索引——错误约束让线上写入直接失败 |

**主键形态**（主键会进每个二级索引叶子 [1]）：

| 方案 | 什么时候选 | 弱点 |
| --- | --- | --- |
| 自增 `BIGINT` | 单库默认选择 [21] | 分布式下要靠号段/步长分配 |
| Snowflake、UUIDv7 等趋势递增 ID | 分布式 ID 的常见折中 | 时钟回拨、位分配要自己管 |
| 随机 `UUIDv4`、MD5 | 仅当 UUID 必须当对外标识且量小 | 随机插入点频繁页分裂、缓冲池污染，写放大传染全部二级索引 [1] |
| 业务键（订单号、手机号） | 一表一个业务键、按键点查为主 | 键长与可变更性要先评估；KV 型单唯一索引场景可省一次回表 |

**索引形态与类型**：

| 形态 | 什么时候选 | 弱点 |
| --- | --- | --- |
| 普通二级索引 | 默认起点 | 写放大、占空间 |
| 唯一索引 | 有唯一性语义的列组合必建——业务规则，不是性能优化。NULL 怎么算重复见第 3 节 | 更新时唯一性检查多一次页读，用不上 change buffer（第 3 节） |
| 联合索引 | 高频查询的等值 + 排序组合；一个索引顶多个最左前缀 [2][16] | 键变宽 |
| 覆盖索引 | 高频点查/聚合且返回列少。MySQL 判据是 `Extra: Using index` [7]；PG 用 `INCLUDE` [20] 走 index-only scan [19] | 索引变宽、写放大增加 [22]；免堆访问依赖 visibility map [19] |
| 部分索引 | 状态机表只查活跃行、软删除表。PG 原生 [17]；MySQL 没有，替代见第 4 节 | 查询谓词必须能蕴含索引谓词，否则计划器不用 [17][22] |
| 表达式索引 | 大小写折叠、JSON 取值、日期截断。MySQL 8.0.13 起 [3]；PG 原生 | 表达式必须与查询逐字匹配 [3][22]；PG 函数需 IMMUTABLE [20] |
| GIN（PG） | 容器与多值：jsonb、数组、tsvector、trigram [15] | 不要给普通标量等值上 GIN [22] |
| BRIN（PG） | 物理有序的时序追加型大表，体积极小 [15] | 随机 UPDATE 静默破坏相关性，用前查 `pg_stats.correlation` [22] |

**怎么选**：

1. 高频查询从等值列推联合索引：等值列在前，范围与排序列收尾（PG 官方 exact rule 同口径 [16]）；等值条件在 SQL 里的书写顺序无关，关键是索引定义顺序。单列索引只在查询真的只有单列谓词时建。
2. 每张表的索引数量有意识封顶：常见规范建议单表不超过 5 个（经验值 [21]）；小米 soar 的 KEY.005 检查项就是「表建的索引过多」[23]。

## 2. AI 最常写错的

| 错写 | 改成 | 为什么 |
| --- | --- | --- |
| 按 WHERE 列逐个建单列索引：`CREATE INDEX idx_status ON orders(status);` 加 `CREATE INDEX idx_channel ON orders(channel_id);` 配 `WHERE channel_id=? AND status=?` | `CREATE INDEX idx_channel_status ON orders (channel_id, status);` | 每查询只能有效用一个索引，两个单列索引合并（Index Merge）成本也高 [2][21] |
| 联合索引把范围/排序列夹在中间：`KEY (user_id, created_at, status)` 配 `WHERE user_id=? AND status=? ORDER BY created_at DESC` | `(user_id, status, created_at)`，等值在前、范围排序收尾 | 范围列之后的等值列不能精确定位，status 白排在后面；soar 的 KEY.004 要求索引列序与查询对齐 [16][23] |
| 对列套函数：`WHERE DATE(created_at) = '2026-01-01'` | `WHERE created_at >= '2026-01-01' AND created_at < '2026-01-02'`；改不动时用函数索引（8.0.13 起 `CREATE INDEX idx ON t ((LOWER(email)));`），且查询表达式与索引逐字一致 | 函数破坏列值的有序性 [3][21] |
| 隐式类型转换：`WHERE phone = 1300000001`（phone 是 varchar） | `WHERE phone = '1300000001'`；方向规律是「数字列配字符串常量安全，字符串列配数字值危险」 | 转换发生在字符串列一侧，等于对列套 CAST [21] |
| 前导通配：核心搜索写 `WHERE name LIKE '%foo%'` | 前缀匹配 `LIKE 'foo%'` 可用索引；全模糊是检索问题，换搜索引擎 | 无法定位扫描起点 [21][23] |
| 排序方向与索引不符：`ORDER BY created_at DESC, id ASC` 配全升序索引还指望免排序 | 8.0 起建 `INDEX (created_at DESC, id ASC)`，或让排序方向一致 | 混合方向需要匹配方向的键序（8.0 前 `DESC` 被解析但忽略）[4][9] |
| 随机 UUID 当 InnoDB 主键 | 自增或趋势递增 ID；确需 UUID 对外暴露时主键另用自增 | 随机插入点页分裂，16 字节键进每一个二级索引叶子 [1][21] |
| `OR` 混搭无索引列：`WHERE a=1 OR b=2` 而 b 无索引 | 两侧都有索引、或改 `UNION ALL`；同列多值用 `IN` | 任一侧无索引即全表扫描，官方多列索引文档明确列出这种 OR 不走索引 [2][21] |
| 把成本决策当失效：`status != 0`、`IS NOT NULL`、大 `IN`、`SELECT *` 断定走不了索引 | 看 EXPLAIN 的 rows/filtered 再下结论 | 优化器按代价决定；背「失效口诀」不看数据分布 [7][21] |
| 低区分度列单独建索引：`CREATE INDEX idx_gender ON user(gender)` | 并入联合索引靠前导列缩小范围，或干脆不建 | 命中一半的行全部回表随机读，比全扫还慢 [21] |
| 「先查到就插」当幂等屏障 | 唯一索引 + `INSERT ... ON DUPLICATE KEY UPDATE` / `ON CONFLICT DO NOTHING`（写法见 `references/sql/write-path-correctness.md`） | 并发下两个请求同时 miss 同时插 |
| 冗余索引不清理：已有 `idx(a, b, c)` 又建 `idx(a, b)`、`idx(a)` | `sys.schema_redundant_indexes` 找出来删 [14]；litellm 启动时对同列序重复索引报警 [33] | 前缀冗余，纯写税 |
| 关联列类型/字符集不一致：`a.user_id varchar(32) utf8mb4` join `b.user_id varchar(64) utf8` | 列名与列类型规范一致 | join 时隐式字符集转换套在列上 [21] |
| PG 特有四连：给标量等值上 GIN、宣称 `INCLUDE` 消除所有回表、表达式索引与查询不逐字匹配、生产 `REINDEX` 不带 `CONCURRENTLY` | 等值回 B-tree；`INCLUDE` 只是载荷列、免堆访问看 visibility map；表达式逐字一致；`REINDEX CONCURRENTLY` | postgres-skills 点名的模型高频错误 [22] |

## 3. 容易记错或过时的事实

- **降序索引是 MySQL 8.0 才有的**：8.0 起 `DESC` 真按降序存键，此前被解析但忽略，只能倒序扫描；降序索引仅 InnoDB、仅 BTREE [4]。混合方向排序（`ORDER BY c1 DESC, c2 ASC`）要有匹配方向的键序才免 filesort [4][9]，方向不匹配时优化器仍可能用 Backward index scan 硬扫 [4][7]。PG 的 `CREATE INDEX` 一直支持 `ASC/DESC` 键序 [20]。
- **函数索引的匹配是逐字的**：MySQL 8.0.13 起 functional key parts，查询表达式必须与索引定义逐字一致（含参数与 cast），且不能用于外键 [3]；PG 表达式索引里的函数必须 IMMUTABLE [20]；`lower(email)` 的索引帮不了 `upper(email)` 或裸 `email` 查询 [22]。
- **唯一索引与 NULL**：MySQL 唯一索引允许多个 NULL [3]；PG 默认把 NULL 视为互不相等，`NULLS NOT DISTINCT` 才改为视为相等（PostgreSQL 15 起 [34]）[18]；两家的唯一性都只有 B-tree 能承担 [18]。
- **软删表的唯一键陷阱**：把 `deleted_at` 排进唯一键后，同一条语句批量软删的多行会拿到相同的 `deleted_at` 而撞唯一键——要么逐行写不同时间戳，要么加一列可空的「软删代次」一起进唯一键，要么换 PG 部分唯一索引（见第 4 节）。
- **change buffer 的版本差异**：`innodb_change_buffering` 在 MySQL 8.0 默认 `all`，8.4 起默认改为 `none`（源码里两处默认值不同 [35]）。唯一索引更新必须先读页判重、用不上 change buffer；普通索引在目标页不在内存时可先记 change buffer，写多读少的场景更快。在默认关闭的版本上，这条写入差别并不存在。
- **优化器放弃索引不是「失效」**：回表太多、`OR` 任一侧无索引、`IN` 列表的等值区间数达到 `eq_range_index_dive_limit`（默认 200）后从 index dive 切换为统计估算 [10][11]，都是按成本做的正确决策 [21]。范围列之后的列不能精确定位，但仍可被 ICP 在引擎层过滤（`Extra: Using index condition`），ICP 只用于 InnoDB 二级索引 [6]。
- **前缀索引的硬限制**：InnoDB 前缀上限 767 字节（REDUNDANT/COMPACT 行格式）或 3072 字节（DYNAMIC/COMPRESSED），TEXT/BLOB 必须用前缀 [3]；前缀索引无法完整解析 `ORDER BY` [9]，也做不了覆盖索引；前缀长度按 `COUNT(DISTINCT LEFT(col, n)) / COUNT(DISTINCT col)` 选 [24]。
- **index-only scan 的前提**：PG 免堆访问取决于 visibility map，页面全部可见才免，刚被更新的表要等 VACUUM 后才稳定受益 [19]；`INCLUDE` 列不参与搜索、不参与唯一性，只为 index-only scan 提供载荷 [20]，不加速写入反而增加写放大 [22]。
- **collation 与字符集必须一致**：PG 文本索引与查询的 collation/opclass 不一致时索引不可用 [22]，immich 为精确字节序比较把列改成 `COLLATE "C"` 并重建索引 [28]；关联列字符集或排序规则不一致会让 join 把隐式转换套在列上，索引失效 [21]。
- **PG 的膨胀与重建**：索引条目要等 VACUUM 清理；生产重建索引用 `REINDEX CONCURRENTLY`（PG 12+），不能在事务块内 [20][22]。

## 4. 落地骨架

以下 DDL 与查询均为示例自拟、未实跑。目标：一张订单表的联合索引同时服务「等值过滤、范围过滤、按时间倒序、分页」；列序按「等值在前、范围与排序收尾」定义，`ORDER BY` 与索引内顺序一致才免 filesort [9]。

```sql
CREATE TABLE orders (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id    BIGINT UNSIGNED NOT NULL,
  status     TINYINT UNSIGNED NOT NULL DEFAULT 0,
  amount     DECIMAL(12,2)    NOT NULL DEFAULT 0,
  created_at DATETIME(3)      NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  -- 等值(user_id) + 等值(status) + 范围/排序(created_at)
  KEY idx_user_status_created (user_id, status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

SELECT id, amount, status, created_at FROM orders
WHERE user_id = ? AND status = ? AND created_at >= ? AND created_at < ?
ORDER BY created_at DESC LIMIT 20;
```

**软删表的唯一键**：MySQL 没有部分索引，利用「唯一索引允许多个 NULL」[3] 把软删时间排进键，代价是键变宽；PG 直接用部分唯一索引，键窄、语义直白 [17][18]。

```sql
-- MySQL：deleted_at IS NULL 表示活跃行受唯一性约束；批量软删撞键的坑见第 3 节
ALTER TABLE inventory_items
  ADD UNIQUE KEY uk_user_sku_alive (user_id, sku, deleted_at);

CREATE UNIQUE INDEX inventory_items_user_sku_alive_uk
  ON inventory_items (user_id, sku) WHERE deleted_at IS NULL;   -- PG：键窄、语义直白
```

**给已有查询补索引的上线步骤**：MySQL 在线建二级索引是 INPLACE 且允许并发 DML [12]；直接建成不可见索引，优化器忽略但写入照常维护 [5]，不出现「先被选中再隐身」的窗口。

```sql
ALTER TABLE orders
  ADD INDEX idx_user_status_created (user_id, status, created_at),
  ALGORITHM=INPLACE, LOCK=NONE, INVISIBLE;
EXPLAIN SELECT ...;   -- 核对会不会被优化器选中；业务跑一个周期后查使用统计（第 5 节）
ALTER TABLE orders ALTER INDEX idx_user_status_created VISIBLE;
```

PostgreSQL：`CONCURRENTLY` 不阻塞写，但不能在事务块内；失败会留下 `INVALID` 索引，需 DROP 后重来 [20]。

```sql
CREATE INDEX CONCURRENTLY orders_user_status_created_idx
  ON orders (user_id, status, created_at);
EXPLAIN SELECT ...;   -- 计划里出现 Index Scan using orders_user_status_created_idx
-- 发现无用则 DROP INDEX CONCURRENTLY（同样不阻塞写）；PG 没有不可见索引
```

大表 DDL 的锁与等待控制（低峰、备库先做、主从延迟评估）属「在线改表」专题，本文不展开。

## 5. 怎么验证

本节命令与语句均未实跑（本机无 MySQL/PostgreSQL 实例），语法与输出列以官方文档为准；执行计划全貌与慢查询定位流程见 `references/sql/db-performance-tuning.md`。

**MySQL：确认索引被用上**（列语义见 EXPLAIN 文档 [7][8]）：

```sql
EXPLAIN SELECT ... ;            -- 静态计划，不执行
EXPLAIN ANALYZE SELECT ...;     -- 8.0.18+，真实执行；FORMAT=TREE 8.0.16+
```

- `type`：`system > const > eq_ref > ref > range > index > ALL`；`index` 是全索引扫描，只有配 `Using index` 才是好形态 [7]。`key_len` 反推联合索引实际用到几列 [7]；`rows`/`filtered` 是采样估算，不是精确值 [7]。
- `Extra`：`Using index` = 覆盖索引 [7]；`Using index condition` = ICP [6]；`Using filesort` / `Using temporary` = 排序或分组没用上索引 [7][9]；`Backward index scan` = 倒序扫描 [7]。
- `EXPLAIN ANALYZE` 看 actual time/rows/loops，估算与实际的差距一眼可见；`IN` 列表超长先 `ANALYZE TABLE` 再看计划 [8][10]。

**MySQL：找没用过的索引与下线流程**：`SELECT * FROM sys.schema_unused_indexes` 查启动以来零使用的索引，要求服务器运行够久、负载有代表性才有意义 [13]。下线先 `ALTER TABLE orders ALTER INDEX idx_suspect INVISIBLE` 观察一个业务周期（写入仍维护 [5]），确认无影响再 `ALTER TABLE orders DROP INDEX idx_suspect`。

**PostgreSQL**：

```sql
EXPLAIN (ANALYZE, BUFFERS) SELECT ...;
SELECT n_mod_since_analyze, last_analyze FROM pg_stat_user_tables WHERE relname = 't';
ANALYZE t;
SELECT schemaname, relname, indexrelname, idx_scan
FROM pg_stat_user_indexes WHERE idx_scan = 0;   -- 零使用索引；计数会被统计重置清零
```

- `rows=` 与 `actual rows=` 差一个量级时先修统计再动索引 [22]。
- 时间要乘 loops：`0.1 ms × 10,000 loops = 1 秒`（模型高频错误之一）[22]。
- 部分/表达式索引被选中的标志是计划里出现对应索引名的 `Index Scan using ...`；部分索引只有查询谓词能蕴含索引谓词时才可能被选中 [17][22]。
- index-only scan 看 `Heap Fetches`：刚写入多的表该值高，visibility map 还没跟上 [19]。

**写入代价怎么量**：空间账看 `SHOW TABLE STATUS LIKE 'orders'` 的 `Index_length` 与 `Data_length` 之比，PG 用 `pg_relation_size('idx_name')`；吞吐账要在同一份种子数据、同一并发度下对比加索引前后，结论只在同数据量下成立。

判断：评审加索引改动时逐条问——这条查询的等值/范围/排序列是什么、已有索引的前缀能不能复用、这一个索引能服务几条查询、唯一索引上线前查重了吗、大表用什么方式上线、怎么验证被用上、命名与回滚方案是什么；有一条答不出就先别合。

## 6. 线上事故速查

| 现象 | 常见根因 | 先做什么 |
| --- | --- | --- |
| 把普通索引改成唯一索引后，插入吞吐雪崩、内存命中率下降 | 唯一性检查必须读页判重，用不上 change buffer（只发生在 change buffer 开启的版本上，8.4 起默认关闭 [35]） | 业务确实允许重复时改回普通索引；写后立即读的场景本就不该指望 change buffer |
| 大表建/重建索引期间业务写入大面积等待、主从延迟飙升 | 普通 `CREATE INDEX` 会挡写（PG），或长事务压着 DDL 等锁 | MySQL 在线 DDL [12]、PG `CREATE INDEX CONCURRENTLY` 且不在事务块内 [20]；给 DDL 设 `SET lock_timeout`，等不到锁就退避重试，绝不长时间挡写 [33] |
| 一直很快的 SQL 偶发走全表扫 | 统计信息陈旧（删除+插入交替、长事务干扰采样），行数估算失真误导优化器 | `ANALYZE TABLE t`（MySQL）[10]；PG 查 `pg_stat_user_tables.n_mod_since_analyze` 再 `ANALYZE` [22] |
| 删了不少行，表与索引文件却不缩小，索引比数据还大 | 删除只标记不回收，留下空洞 | MySQL 重建表（`ALTER TABLE t ENGINE=InnoDB`）；PG `REINDEX CONCURRENTLY` + 归还膨胀给 autovacuum [20][22] |
| 唯一索引在线变更时部分行凭空消失 | 上线前没查数据唯一性；部分在线变更工具对重复行的处理可能删数据，soar 的 KEY.009 专门警告这一点 [23] | 建唯一索引前先 `SELECT col, COUNT(*) FROM t GROUP BY col HAVING COUNT(*) > 1` |
| `DROP PRIMARY KEY` 再 `ADD PRIMARY KEY` 跑出两遍全表重建 | InnoDB 改主键等于重建整张表 | 主键设计在建模期定好；确要改，评估重建窗口并一次完成 |

## 7. 真实项目怎么做

| 项目 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| open-ai-canvas | `backend/internal/repository/analytics.go:135-141`（查询）；`backend/internal/model/models_channel.go:154,160,191`（索引） | 模型可用性面板按 `request_kind='create'`、`status IN (...)` 等值过滤后按 `created_at desc` 取 limit；gorm tag 组出 `idx_api_logs_kind_status_created (request_kind, status, created_at)`，等值列 priority 1/2 在前、时间列 priority 3 收尾 | 同表还并行存在多组「状态+时间」联合索引，用前缀复用一顶多，代价是日志表每行写多个索引；照搬前确认自己的高频查询带固定等值前缀 [25] |
| open-ai-canvas | `backend/internal/repository/drama_settings_presets.go:12`（查询）；`backend/internal/model/models_drama.go:89-97`（索引） | 列表查询 `WHERE user_id = ? ORDER BY updated_at DESC, id DESC`；索引 `(user_id, updated_at DESC)` 的排序列显式 `sort:desc`，与查询方向一致 | 依赖 MySQL 8.0 降序索引 [4]；8.0 之前 `DESC` 被忽略只能倒序扫描，照搬前确认库版本 [25] |
| chatwoot | `app/finders/notification_finder.rb:17-24`、`app/finders/notification_finder.rb:69-75`（查询）；`db/migrate/20250805160307_add_notifications_performance_index.rb:5-9`（索引） | 未读计数走 `user_id + account_id + read_at IS NULL (+ snoozed_until IS NULL)`；联合索引把 NULL 谓词列排进键序 `(user_id, account_id, snoozed_until, read_at)`，迁移注释直接写明服务的查询模式 | 用 `algorithm: :concurrently` 在线建。判断：迁移注释写「服务哪条查询」是低成本评审习惯，AI 生成的迁移很少带 [26] |
| matomo | `core/Tracker/Model.php:528-535`（查询）；`core/Db/Schema/Mysql.php:218-220`（索引） | 访客识别三套「等值 + 时间窗」查询对应三条联合索引：`(idsite, config_id, visit_last_action_time)`、`(idsite, visit_last_action_time)`、`(idsite, idvisitor, visit_last_action_time DESC)`——等值列在前、时间列收尾，第三条显式 DESC | 高频写入的统计表只为识别路径建索引；照搬前确认自己查询的等值列集合 [27] |
| immich | `server/src/repositories/asset.repository.ts:546-553`（查询）；`server/src/schema/migrations/1795654396198-AssetOriginalPathByteOrder.ts:4-8`（索引） | 等值定位 `libraryId + originalPath` 后要取 id/status 等 5 列，PG `INCLUDE` 挂成非键载荷列实现 index-only scan [19][20]；同一迁移把首列从低选择性的 originalPath 反转为 libraryId，并把列改成 `COLLATE "C"` | 列序反转 + INCLUDE + collation 三件事一次迁移做完；INCLUDE 增加写放大 [22]，是读路径换来的，照搬前确认查询确实取这批列 [28] |
| zulip | `zerver/models/messages.py:681-690`（查询）；`zerver/models/messages.py:585-651`（索引） | UserMessage 大表按位掩码 flags 建 8 个 `condition=Q(...)` 部分索引（mentioned/unread/is_private/推送等），键列固定 `(user_profile, message)`，由谓词裁剪行集；查询处注释写明用哪个索引 | 未读/提及行只占少数，部分索引远小于全量索引；代价是每个谓词一个索引，且查询谓词必须能蕴含索引谓词才被计划器采用 [17][22][29] |
| zulip | `zerver/lib/users.py:257-272`（查询）；`zerver/models/users.py:742-755`（索引） | 跨 realm bot 邮箱大小写不敏感匹配用 `upper(email::text)`，模型层建 `Upper("email")` 表达式索引与 `Upper(F("email"))` 唯一约束，表达式与查询逐字一致 | 表达式索引必须逐字匹配 [3][22]；顺序是让索引适配既有查询习惯，而不是让所有查询改写法 [29] |
| chatwoot | `db/migrate/20261009094528_create_copilot_runs.rb:69-74`（索引） | 恢复任务只关心 queued/running 两态：`index_copilot_runs_claimable ON status WHERE status IN ('queued','running')`；注释写明「表会一直增长」所以只索引活跃行 | 部分索引体积与写放大只随活跃行增长；谓词枚举值写死在迁移里，照搬前确认值域稳定 [26] |
| jeepay | `jeepay-service/src/main/java/com/jeequan/jeepay/service/impl/PayOrderService.java:137-147`（查询）；`docs/sql/init.sql:288-290`（索引） | 支付订单表 `UNIQUE KEY Uni_MchNo_MchOrderNo (mch_no, mch_order_no)` 承担商户单号幂等；`queryMchOrder` 的查询列序与唯一键列序完全对齐 | 唯一索引既是约束又是查询路径，一石二鸟；项目用 `Uni_` 前缀（soar 建议 `uk_`，规则 STA.003 [23]）。判断：先想清楚唯一键的列序服务哪类查询再定 [30] |
| shlink | `module/Core/src/Visit/Listener/ShortUrlVisitsCountTracker.php:90-98`（查询）；`module/Core/migrations/Version20240306132518.php:53-59`（索引） | 短链计数用 `(short_url_id, potential_bot, slot_id)` 唯一索引 + `ON CONFLICT ... DO UPDATE SET count = count + 1`（MySQL 分支 `ON DUPLICATE KEY UPDATE`，同文件 78-85 行）；slot 由 `random()*100` 打散同一短链的写热点 | 用唯一键把计数原子化，写并发靠 100 个槽位摊薄；读侧要聚合 100 行——写热点与读放大的交换 [31] |
| open-ai-canvas | `backend/internal/repository/canvas_mutation_receipts.go:20-31`（查询）；`backend/internal/model/models_canvas_sync.go:25-30`（索引） | 画布变更回执以 `(user_id, canvas_id, mutation_id)` 唯一索引定义「同一 mutation 只处理一次」，写入用 `ON CONFLICT ... DO NOTHING`，按受影响行数判重放 | 唯一索引承担幂等规则，应用层先查只是优化不是屏障（详见 `references/sql/write-path-correctness.md`）[25] |
| killbill | `invoice/src/main/resources/org/killbill/billing/invoice/ddl.sql:79-84`（索引） | invoice_items 的 subscription_id/invoice_id/account_id/linked_item_id 四个引用列各建单列索引，另有 `(tenant_record_id, account_record_id)` 租户前缀复合索引 | 外键列无索引时父表删除/更新会全扫子表，MySQL 不自动补二级索引，DDL 手工建；照搬前确认这些方向真有查询 [32] |
| immich | `server/src/schema/tables/tag.table.ts:17`、`server/src/schema/tables/tag.table.ts:22-28`（索引） | tag 表 userId 外键声明 `index: false`，注释 `[userId, value] makes this redundant`——唯一索引 `(userId, value)` 的最左前缀已覆盖按 userId 查询 | 「外键列必须有索引」的完备形态是「有查询路径可达的索引」，不一定是单列索引；给每个 FK 默认建单列索引是常见浪费 [28] |
| litellm | `litellm/proxy-extras/litellm_proxy_extras/request_log_indexes.py:1-9,65-87`（索引） | Prisma 声明不了 WHERE 谓词，受限用户查询的部分索引（`("user_id") WHERE blocked OR budget_id IS NOT NULL ...`）由自建 DDL 清单接管，索引名与 Prisma 推导名对齐避免重建；启动时检测同列序重复索引并给出 DROP 语句（同文件 `:340-361`） | DDL 以 `SET lock_timeout = 200ms` 有界等待执行（同文件 `:90`、`:235-258`），等不到锁就留给下次——宁可延迟建索引也不长时间挡写。判断：ORM 表达力不够时，「自建清单 + 命名对齐」比散落的手写迁移好维护 [33] |

## 面试追问

- 普通索引和唯一索引怎么选？→ 查询性能几乎无差（按页读，多判断一次可忽略）；差别在写入——唯一索引用不上 change buffer（8.4 起默认关闭 [35]）；业务无法保证唯一时必须唯一索引，正确性优先
- 为什么推荐自增主键？随机 UUID 的代价链条是什么？→ 追加写不分裂页；随机键页分裂 + 缓冲池污染 + 所有二级索引叶子变大，写放大是全表性的 [1][21]
- 给一张两亿行的表加索引，你怎么上线？→ MySQL 在线 DDL 低峰执行、可选不可见索引灰度、评估主从延迟与磁盘 [12][5]；PG `CREATE INDEX CONCURRENTLY`、不在事务块内、失败清理 INVALID 索引 [20]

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
- [15] [doc] PostgreSQL Documentation, Index Types（B-tree/Hash/GIN/GiST/SP-GiST/BRIN 各自适用面）：https://www.postgresql.org/docs/current/indexes-types.html
- [16] [doc] PostgreSQL Documentation, Multicolumn Indexes（exact rule、32 列上限、联合索引宜少用）：https://www.postgresql.org/docs/current/indexes-multicolumn.html
- [17] [doc] PostgreSQL Documentation, Partial Indexes（谓词蕴含要求、参数化查询不可用）：https://www.postgresql.org/docs/current/indexes-partial.html
- [18] [doc] PostgreSQL Documentation, Unique Indexes（仅 B-tree 可唯一、NULL 默认互不相等、NULLS NOT DISTINCT）：https://www.postgresql.org/docs/current/indexes-unique.html
- [19] [doc] PostgreSQL Documentation, Index-Only Scans（visibility map 决定免堆访问、INCLUDE 载荷列）：https://www.postgresql.org/docs/current/indexes-index-only-scans.html
- [20] [doc] PostgreSQL Documentation, CREATE INDEX（CONCURRENTLY 两遍扫描与事务块限制、INCLUDE 语义、IMMUTABLE 要求、ASC/DESC 键序）：https://www.postgresql.org/docs/current/sql-createindex.html
- [21] [oss] Snailclimb/JavaGuide（Apache-2.0），commit `2396368`：`docs/database/mysql/mysql-index.md`、`docs/database/mysql/mysql-index-invalidation.md`、`docs/database/mysql/index-invalidation-caused-by-implicit-conversion.md`、`docs/database/mysql/mysql-high-performance-optimization-specification-recommendations.md`（索引优缺点、失效两类机理、隐式转换实测、主键与索引规范、区分度公式、单表索引数量建议）
- [22] [oss] microsoft/postgres-skills（MIT），commit `b10cde4`：`plugin/skills/postgresql-best-practices/references/postgresql-advanced-indexing.md`、`plugin/skills/postgresql-best-practices/references/postgresql-query-performance.md`、`plugin/skills/postgresql-best-practices/SKILL.md`（GIN 滥用、INCLUDE 写放大、BRIN 相关性、REINDEX CONCURRENTLY、表达式逐字匹配、collation 一致、统计先行、乘 loops）
- [23] [oss] XiaoMi/soar（Apache-2.0），commit `5ed8574`：`advisor/rules.go`（KEY.004 索引列序对齐与区分度注释、KEY.005 索引过多、KEY.008 排序方向、KEY.009 唯一索引查重、STA.003 索引命名前缀、ARG.001 前导通配、ARG.003 隐式转换）
- [24] [oss] dunwu/db-tutorial（CC BY-SA 4.0），commit `47d7d15`：`docs/12.数据库/03.关系型数据库/02.Mysql/05.Mysql索引.md`（区分度 SQL、前缀索引与覆盖索引、最左前缀）
- [25] [oss] ddcat-ai/open-ai-canvas（MIT），commit `037b5833`：文中 `backend/**` 路径:行号均基于该 commit 阅读
- [26] [oss] chatwoot/chatwoot（MIT，`enterprise/` 目录另有授权），commit `c9204f1`：`app/finders/notification_finder.rb`、`db/migrate/20250805160307_add_notifications_performance_index.rb`、`db/migrate/20261009094528_create_copilot_runs.rb`、`db/migrate/20261029104503_add_index_to_conversations_sla_policy_id.rb`
- [27] [oss] matomo-org/matomo（GPL-3.0），commit `0a36ed9`：`core/Tracker/Model.php`、`core/Db/Schema/Mysql.php`
- [28] [oss] immich-app/immich（AGPL-3.0），commit `a703878`：`server/src/schema/tables/asset.table.ts`、`server/src/schema/tables/tag.table.ts`、`server/src/schema/migrations/1795654396198-AssetOriginalPathByteOrder.ts`、`server/src/repositories/asset.repository.ts`
- [29] [oss] zulip/zulip（Apache-2.0），commit `a33a3a5`：`zerver/models/messages.py`、`zerver/models/users.py`、`zerver/lib/users.py`
- [30] [oss] jeequan/jeepay（LGPL-3.0），commit `e1ac908`：`docs/sql/init.sql`、`jeepay-service/src/main/java/com/jeequan/jeepay/service/impl/PayOrderService.java`
- [31] [oss] shlinkio/shlink（MIT），commit `80599b8`：`module/Core/src/Visit/Listener/ShortUrlVisitsCountTracker.php`、`module/Core/migrations/Version20240306132518.php`
- [32] [oss] killbill/killbill（Apache-2.0），commit `66ad031`：`invoice/src/main/resources/org/killbill/billing/invoice/ddl.sql`
- [33] [oss] BerriAI/litellm（MIT，`litellm/enterprise/` 目录另有授权），commit `8a9378c`：`litellm/proxy-extras/litellm_proxy_extras/request_log_indexes.py`、`litellm/proxy-extras/litellm_proxy_extras/schema.prisma`
- [34] [doc] PostgreSQL 15 Release Notes（新增 `UNIQUE NULLS NOT DISTINCT`）：https://www.postgresql.org/docs/15/release-15.html
- [35] [oss] mysql/mysql-server（GPL-2.0，许可证以仓库声明为准）的 `storage/innobase/handler/ha_innodb.cc`：8.0 分支里 `change_buffering` 的默认值是 `IBUF_USE_ALL`，8.4 分支是 `IBUF_USE_NONE`。https://github.com/mysql/mysql-server/blob/8.0/storage/innobase/handler/ha_innodb.cc ；https://github.com/mysql/mysql-server/blob/8.4/storage/innobase/handler/ha_innodb.cc

## 延伸阅读

- 《MySQL 实战 45 讲》（林晓斌）——第 04/05/09/10/11/13/18 讲：索引模型、回表与覆盖、普通与唯一索引、change buffer、优化器选错索引、字符串加索引、空洞与重建、函数与隐式转换。
- CS-Notes（CyC2018）MySQL 部分：三层树高实测、插入与索引数量的写入实测、key_len 计算。
- Use The Index, Luke（Markus Winand）：Anatomy of an Index、The Where Clause、Index-Only Scan 各章。
