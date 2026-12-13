# 数据库性能调优：MySQL、PostgreSQL 与 Redis

> 解决什么问题：数据库变慢时，从找慢查询、读执行计划，到索引、写入锁、查询改写、连接池、主备延迟和 Redis 的系统性排查路径。MySQL 与 PostgreSQL 并列对照。
> 何时读：慢查询治理、索引设计评审、写入抖动排查、分页与统计查询优化、主从读写分离选型，或 Redis 延迟毛刺排查。
> 状态：草稿（内容自后端工程技能迁入，待按方案库模板补全）

## 1. 先找慢查询，再谈优化

### MySQL

慢查询日志默认是关的（`slow_query_log=OFF`），阈值 `long_query_time` 默认 10 秒，多数线上库要调成 1 秒甚至更低才有效；`min_examined_row_limit` 可过滤小查询，`log_queries_not_using_indexes` 可把没走索引的查询也记进来（注意配 `log_throttle_queries_not_using_indexes` 限流，否则日志会被打爆）。每条记录头部的四个字段最有用：`Query_time`、`Lock_time`、`Rows_sent`、`Rows_examined`；注意获取锁的时间不计入执行时间，且语句在锁释放后才写入，日志顺序可能与执行顺序不同 [2]。

更高口径用 performance_schema 的语句摘要表 `events_statements_summary_by_digest`：语句被规范化成 digest（字面量替换为 `?` 后哈希），同类语句聚合到一行，提供 `COUNT_STAR`、平均/最大耗时以及 `QUANTILE_95/99/999` 分位数和 `QUERY_SAMPLE_TEXT` 样例语句，直接按 `SUM_TIMER_WAIT` 排序找 Top N[3]。两个坑：表满后新 digest 全部落入 `DIGEST = NULL` 的兜底行，看它的 `COUNT_STAR` 占比就能判断摘要表有没有代表性（约 5% 很有代表性，约 50% 说明要调大 `performance_schema_digests_size`）；`TRUNCATE` 会把所有行删掉而不只是清零 [3]。

```sql
-- MySQL：按总耗时找 Top 10 语句（digest 表，单位皮秒，除以 1e12 换算毫秒）[3]
SELECT SCHEMA_NAME, DIGEST_TEXT, COUNT_STAR,
       AVG_TIMER_WAIT/1e12 AS avg_ms, QUANTILE_95/1e12 AS p95_ms,
       SUM_ROWS_EXAMINED, SUM_NO_INDEX_USED
FROM performance_schema.events_statements_summary_by_digest
ORDER BY SUM_TIMER_WAIT DESC LIMIT 10;
```

```sql
-- PostgreSQL：按总执行时间找 Top 5 语句，附带缓冲区命中率 [13]
SELECT query, calls, total_exec_time, rows,
       100.0 * shared_blks_hit /
       nullif(shared_blks_hit + shared_blks_read, 0) AS hit_percent
FROM pg_stat_statements
ORDER BY total_exec_time DESC LIMIT 5;
```

判断：两边的口径差异要知道——MySQL digest 表的耗时统计含锁等待之外的全部执行期（锁时间在慢日志里单独一列 [2]），PG 的 `total_exec_time` 不含规划时间（规划统计要单独开 `track_planning` [13]）。跨库对齐「慢」的定义时，统一用「平均耗时 × 调用次数 = 总耗时」这个乘积排序最不容易走偏。

### PostgreSQL

`pg_stat_statements` 需要先 `shared_preload_libraries` 重启，再 `CREATE EXTENSION`；它按归一化语句统计 `calls`、`total_exec_time`/`mean_exec_time`、行数、缓冲区命中与读取（`shared_blks_hit/read`），默认最多跟踪 5000 条语句，超限丢弃最不常执行的条目。按 `total_exec_time` 排序取 Top 5 是起步姿势 [13]。

## 2. 读执行计划

### MySQL：EXPLAIN 关键字段

- **type**（访问类型，从好到差）：`system`/`const`（唯一行）→ `eq_ref`（联接时按主键/唯一键取一行）→ `ref`（最左前缀或非唯一索引匹配）→ `range`（索引范围）→ `index`（扫整棵索引树，若同时有 `Using index` 通常比 ALL 快）→ `ALL`（全表扫描）。官方原话：第一个非 const 表是 ALL 很糟，其他位置的 ALL 通常非常糟糕 [1]。
- **rows / filtered**：rows 是预计检查行数（InnoDB 是估算值），filtered 是条件过滤百分比，两者乘积是与下一表联接的行数；各表 rows 的乘积大致就是查询要检查的总行数，官方文档用一个列类型不匹配导致 74×2135×74×3872 ≈ 450 亿行笛卡尔积的例子说明：把列长度改成一致并 `ANALYZE TABLE` 更新统计后，计划恢复到 `eq_ref`/`ref`[1]。
- **key_len**：判断联合索引实际用了几列；**Extra**：`Using index`（覆盖索引，无需回表）、`Using filesort`、`Using temporary` 是三个必须盯的信号 [1]。

### PostgreSQL：EXPLAIN 关键字段

- **cost=startup..total**：startup 是输出第一行前的代价（如排序节点的预热），total 是节点完整执行的代价，单位相对 `seq_page_cost=1.0`；上层节点成本包含全部子节点 [12]。
- **rows**：来自 `ANALYZE` 抽样统计的估算值，每次 ANALYZE 后可能变化；`EXPLAIN ANALYZE` 真实执行并给出 `actual time` 和 `actual rows`，注意这两个值是每次循环的**平均值**，要乘 `loops` 才是总量 [12]。
- **BUFFERS**：显示每节点 shared hit/read，判断命中率的直接证据；`ANALYZE` 会隐式开启 BUFFERS [12]。
- 嵌套循环对 outer 的每一行执行一次 inner 扫描（`loops=N`）；Sort 节点会标注内存排序还是落盘 [12]。

判断：两家的共同读法都是「先看估算行数与实际行数的偏差」——偏差大说明统计陈旧或相关性问题，优化器后续的所有选择都会基于这个错误的前提。

## 3. 索引

### 原理：B+ 树与回表

索引由平衡树组织，叶子节点之间是双向链表——这是范围扫描能沿链表走的基础 [16]。回表指先走二级索引拿到主键，再回聚簇索引取整行；覆盖索引（index-only scan）让查询只靠索引就完成，避免回表，这是 USE THE INDEX, LUKE 全书反复强调的「避免表访问」手段 [16]，对应 MySQL EXPLAIN 里的 `Using index`[1]。判断：MySQL 的覆盖索引在 InnoDB 二级索引记录被标记删除或页面被更新时可能失效，需要回查聚簇索引校验版本，这是文档明说的行为 [5]。

### 联合索引与最左前缀

联合索引按「第一列、第二列……」逐层排序，只能自左向右连续使用：等值条件列放前面，范围条件列放后面，范围之后的列无法继续用于定位 [16]。MySQL 侧对应规则：`WHERE key_part1 = 常量 ORDER BY key_part2` 可以用索引避免 filesort；排序跨多个索引、排序列带表达式（`ORDER BY ABS(key)`）、只索引了列前缀等情况都无法用索引排序 [8]。

```sql
-- 最左前缀速查（对照 [8][16] 的规则自拟示例）
CREATE INDEX idx_status_created ON orders (status, created_at);

-- 能用索引定位 + 有序读取：等值列在前，排序列在后
SELECT id FROM orders WHERE status = 'paid' ORDER BY created_at LIMIT 20;

-- 查询缺最左列 status：定位失效，只能全扫或走其他索引
SELECT id FROM orders WHERE created_at > '2026-01-01';

-- 范围列在前、等值列在后：范围之后无法继续定位（判断：改建索引把等值列提前）
SELECT id FROM orders WHERE created_at > '2026-01-01' AND status = 'paid';
```

判断：前缀索引省空间但牺牲覆盖能力和排序能力，字符串字段要先用选择性计算决定前缀长度。另一个常被忽略的约束：ORDER BY 的排序列值相同时行序是非确定性的，加 LIMIT 前必须补唯一列（如主键）保证结果稳定 [9]。

### 选择性与优化器选错索引

判断：选择性 = 不同值数量 / 总行数，决定这个列值不值得建索引；优化器基于统计信息估算 rows，估算错了就会选错索引。MySQL 的处置顺序：先 `ANALYZE TABLE` 刷新统计 [1]，仍不对再用索引提示干预——`FORCE INDEX` 与 `USE INDEX` 的区别是前者假定全表扫描代价极高，只有用不上任何命名索引才允许表扫描；不过这类写法自 8.0.20 起官方更推荐索引级优化器提示（`INDEX`/`NO_INDEX` 系列）取代（判断，语法细节以手册为准）。

### PostgreSQL 索引类型

| 类型 | 适用场景 |
| --- | --- |
| B-tree（默认） | 可排序数据的等值与范围，还能按序返回数据；锚定开头的 `LIKE 'foo%'` 也能用 [15] |
| Hash | 只支持简单等值 `=`[15] |
| GiST | 基础设施型，标准发行版覆盖二维几何与最近邻（`<->` 排序）[15] |
| SP-GiST | 四叉树、k-d 树、radix 树等非平衡结构，也支持最近邻 [15] |
| GIN | 倒排索引，适合数组等「包含多个组件值」的数据（`@>`、`&&`）[15] |
| BRIN | 记录连续物理块范围的 min/max，适合值与物理顺序高度相关的列（如时间序列），体积极小 [15] |

判断：MySQL 没有等价的 GIN，全文和 JSON 场景要分别用 FULLTEXT 和生成列+索引的思路处理，别把 PG 的经验直接照搬。

判断：索引不是越多越好——每个索引都是一份要同步维护的数据结构，写入路径为它付出代价，见下一节 change buffer 的机制。

## 4. 写入与锁

### MVCC：读不阻塞写的基础

InnoDB 每行带 `DB_TRX_ID`（6 字节最后修改事务号）和 `DB_ROLL_PTR`（7 字节回滚指针，指向 undo log），一致性读沿 undo 链逐版本重建到当前事务可见的版本 [5]。Insert undo 提交后即可丢弃；update undo 还要供一致性读使用，只有没有任何快照需要它时才能清除——**长期不提交的事务会阻止 undo 回收，让回滚段持续膨胀**，所以文档专门提醒读事务也要定期提交 [5]。

### 行锁、间隙锁与死锁

- Record lock 锁索引记录；gap lock 锁记录之间的间隙；next-key lock = 记录锁 + 记录前的间隙锁。默认 REPEATABLE READ 下搜索和索引扫描用 next-key lock 防幻读 [4]。
- **用唯一索引搜索唯一一行时不需要 gap lock**（只加记录锁）；例外：多列唯一索引只匹配部分列、或条件列没有唯一索引时仍会锁间隙；READ COMMITTED 下搜索与扫描的 gap lock 被禁用（外键与唯一键检查除外）[4]。
- 死锁的典型来源是不同顺序加锁和索引范围锁（gap lock）竞争 [4]。判断：降低死锁的顺序是——固定多行访问顺序（都按 id 升序）、缩小事务、给 `SELECT ... FOR UPDATE` 的条件建好索引（没索引会锁更大范围）、应用层捕获死锁错误重试；开启死锁日志便于事后分析。
- 判断：插入意向锁让同一间隙内不同位置的插入互不阻塞，这是高并发插入还能保持吞吐的机制之一 [4]。

### 唯一索引与普通索引的写入代价

change buffer 只对**普通（非唯一）二级索引**生效：目标索引页不在缓冲池时，先把变更缓存起来，等页被读入时再合并，避免随机读 I/O。唯一索引插入前必须读页校验唯一性，缓冲没有意义，所以不适用 [6]。判断：写多读少的表用普通二级索引收益明显；如果工作集本来就全在内存，收益趋近于零。

### 刷脏与「抖一下」

延迟抖动的典型链条：写密集负载让 redo 快速增长或脏页堆积 → 触发 sharp checkpoint（日志文件要复用必须批量刷脏）或脏页达到 `innodb_max_dirty_pages_pct`（默认 90%）的激进刷新 → 突发 I/O 挤占前台读写 → 吞吐骤降。文档强调日志写满导致的 sharp checkpoint **即使脏页比例不高也会发生**；缓解靠低水位提前刷新（`innodb_max_dirty_pages_pct_lwm`，默认 10%）、自适应刷新（`innodb_adaptive_flushing` 基于 redo 生成速度动态调节）、以及把 `innodb_io_capacity` 配到与磁盘真实 IOPS 匹配 [7]。

### 删除数据为什么文件不缩小

- MySQL：DELETE 只把行标记删除（delete-mark），物理清理交给后台 purge [5]；purge 后页内空间可复用，但页不会归还操作系统（判断：表空间按页/段管理，收缩要靠重建表，如 `ALTER TABLE ... ENGINE=InnoDB`）。
- PostgreSQL：MVCC 的旧元组靠 VACUUM 回收，标准 VACUUM 把空间标记为**表内可复用、不归还 OS**；要真正缩小文件只有 VACUUM FULL——它重写整表、需要约等于表大小的新副本空间，并持有 ACCESS EXCLUSIVE 锁阻塞一切访问，官方建议「力求用标准 VACUUM、避免 VACUUM FULL」。bloat 的成因是按固定时间表跑 vacuum 时遭遇更新激增；autovacuum 按更新活动动态调度来缓解，文档明确不建议完全禁用它 [14]。另有细节：分区表/继承父表不会被 autoanalyze（子表变更不触发父表统计更新），需要手动处理 [14]。

## 5. 查询改写

### order by 与深分页

`ORDER BY` 想走索引需要满足：排序列在同一索引内且连续、方向同质（可整体反向扫描），WHERE 的范围条件与排序方向一致 [8]。走不了索引就 filesort，8.0.12 起排序缓冲按需增量分配，`sort_buffer_size` 上限内可放心调大；结果集超内存会落临时文件，`Sort_merge_passes` 是归并次数的监控指标 [8]。

深分页 `LIMIT 1000000, 10` 慢的根源是 **offset 行仍要被读取，只是被丢弃**；配合无索引的 ORDER BY 还要先排序全部匹配行。官方给的出路是让起点定位走索引（子查询先取第 100 万行的 id，或基于游标的 `WHERE id > last_seen`）；文档还提醒 `prefer_ordering_index` 的反例——有序索引不一定更快，某些场景应允许优化器用范围索引加 filesort [9]。判断：给业务端做「只允许翻 100 页」的产品限制，比任何 SQL 优化都便宜。

### join 与 count(*)

join 规模用各表 rows 乘积预估 [1]；实现上嵌套循环对小结果集最优，但要警惕应用层的 N+1 查询（USE THE INDEX, LUKE 把它列在 join 章节的首要问题）[16]。判断：让过滤后行数少的一侧做驱动表，join 键两端类型一致（MySQL 文档案例里 CHAR(10) vs CHAR(15) 直接让索引失效 [1]）。

`COUNT(*)` 在 InnoDB 慢有明确文档依据：**InnoDB 不维护表内部行数，因为并发事务在同一时刻看到的行数可能不同**，无 WHERE 的 `SELECT COUNT(*)` 必须走索引扫描 [10]。判断：不要求精确值用 `EXPLAIN` 的 rows 估算；要求精确且高频，就在业务事务里维护计数表。注意 `COUNT(*)` 统计行数（含 NULL），`COUNT(col)` 只统计该列非 NULL 的行数（判断：基本语义，容易在统计口径上踩坑）。

### 临时表与分区表

MySQL 的 `Using temporary` 典型触发是 GROUP BY 与 ORDER BY 列不一致 [1]；PostgreSQL 看执行计划外的 `temp_blks_read/written` 统计判断临时文件压力 [13]。判断：内部临时表的第一优化方向是让分组/排序走索引，而不是调大临时表 buffer。

分区表（判断）：收益在按分区裁剪扫描范围和分区级维护（drop 分区替代大 DELETE）；代价是唯一约束必须包含分区键、跨分区查询可能放大。PostgreSQL 侧注意分区父表统计不随子表自动更新，要手动 ANALYZE [14]。

## 6. 连接池与关键配置

PostgreSQL wiki 给出的池大小出发点是 `((core_count * 2) + effective_spindle_count)`（核数不含超线程；数据全在缓存里时有效主轴数取 0）。更重要的结论是：连接数超过资源饱和点后吞吐**不升反降**，原因包括磁盘寻道、每连接内存分配、锁争用、上下文切换和内部结构扩展性；宁可让请求在池前排小队，也不要放更多连接进来争抢——排队后稍后启动的事务反而可能更早完成。公式针对的是活跃执行工作的连接，监控类几乎空闲的连接不算；max_connections 应略大于池大小给运维留直连槽位；生产上靠增量调整找甜点 [19]。判断：MySQL 侧同理，池大小用压测验证而不是拍脑袋；`innodb_io_capacity` 要配到与磁盘真实 IOPS 匹配，刷新限速才不会失真 [7]。判断：连接池必须暴露活跃/等待/超时指标进监控，池参数的变更都要过压测（见 `skills/playbook-backend-engineering/references/performance-engineering.md`）。

## 7. 高可用带来的性能副作用

- **半同步复制的代价**：主库至少等到一个从库确认收到 binlog 事件才提交，等待点默认在 sync binlog 之后、引擎提交之前；代价是每事务至少一次 TCP 往返，适合近距离快速网络，慢网络下最差。超时收不到确认会**自动降级为异步复制**，等从库追上再恢复；故障切换后原主库可能含有未被确认的事务，官方明确要求**废弃而不是重新启用**它 [11]。
- **读写分离的一致性坑**（判断）：从库回放是单线程或有限并行，写高峰后延迟窗口内读到旧数据是常态。业务侧的对策按一致性要求分级：强一致读走主库；「读己之写」用会话粘主库或按 GTID/位点等待从库追平再放行读；展示类数据接受最终一致。监控上要对 `Seconds_Behind` 类延迟指标按业务时段设阈值，而不是只盯连接是否存活。
- 判断：主备延迟同时是高可用切换的数据损失上限——RPO 取决于复制模式（异步、半同步、Group Replication 各不同），性能与一致性在这里是一对明码标价的取舍。

## 8. Redis：延迟敏感型的另一套规则

- **慢查询**：慢日志记录超过 `slowlog-log-slower-than` 阈值的命令，只统计命令本身的执行时间（不含与客户端的 I/O），日志长度由 `slowlog-max-len` 控制；这是排查 Redis 慢的第一入口 [17]。
- **单线程与慢命令**：Redis 主要单线程服务所有请求，一个慢命令会阻塞所有客户端；`KEYS` 这类遍历命令是文档点名的常见生产事故来源，应改用 SCAN 系列增量遍历；不熟悉命令时先查它的时间复杂度 [18]。
- **大 key 与 fork**：大集合操作和持久化 fork 都受数据量拖累。fork 要复制页表，24GB 实例约需复制 48MB 页表；文档给的量级对比：物理机/VMware 约 10–13ms/GB，而某些 Xen 虚拟机高达 239–424ms/GB——所以上云要选 fork 友好的实例类型。内存换页（swap）是另一大毛刺源，排查路径是 `/proc/<pid>/smaps` 里的 `Swap` 字段配合 `vmstat` 的 si/so 列；内核透明大页（THP）会让 fork 后的写时复制放大成全局延迟，必须 `echo never` 关闭 [18]。
- **热 key**（判断）：单分片吞吐有上限，热 key 用本地缓存拦截读流量，或多级拆分（按后缀分片）写流量；监控用客户端采样或代理层统计识别。
- **持久化对延迟的影响**：RDB 的 BGSAVE 和 AOF 重写都靠 fork + 写时复制，fork 本身就有停顿；AOF 的 `appendfsync` 三档——`always`（每写必 fsync，文档原话「非常慢」）、`everysec`（后台线程每秒 fsync，官方推荐的默认折中）、`no`（交给内核）。文档按「更安全 → 更快」给出排序：AOF+always 最慢，AOF+everysec 是好折中，RDB 视 save 配置而定 [18]。判断：缓存场景可关持久化换延迟，但要想清楚冷启动与雪崩兜底。
- **过期删除**：主动过期每 100ms 采样一批键，样本中超过 25% 已过期就继续循环——同一秒大量键集中过期会让这个循环持续占住主线程，这是文档明确列出的延迟来源 [18]。判断：给过期时间加随机抖动是标准对策。
- 诊断工具：`redis-cli --latency` 看延迟，`--intrinsic-latency` 在服务器本机测环境固有延迟（虚拟机噪声邻居可能直接给出毫秒级基线），latency monitor 给出人类可读的延迟事件归因 [18]。

## 9. 一页纸排查顺序（判断为主）

1. 定现象：分位数劣化还是吞吐上不去？哪张表/哪个接口/哪个时段？（对照 `skills/playbook-backend-engineering/references/performance-engineering.md` 的指标方法）
2. 慢查询清单：MySQL 慢日志 + digest 表 Top N [2][3]；PG `pg_stat_statements` Top N [13]。
3. 逐条 EXPLAIN：MySQL 看 type/rows/Extra [1]；PG 看 cost/rows 偏差/BUFFERS [12]。
4. 索引与统计：估算行数失真先 `ANALYZE` [1]；再考虑联合索引列序、覆盖索引、改写查询。
5. 写入抖动：查刷脏水位与 redo 利用率 [7]、长事务是否阻碍 undo/vacuum [5][14]、死锁与锁等待日志 [4]。
6. 连接层：池是否过小排队或过大争用 [18]，超时配置是否让小慢演变成雪崩。
7. 架构层：读写分离延迟窗口 [11]、热点数据是否需要缓存或拆分（判断）。
8. Redis 单列：slowlog → 慢命令/大 key → fork 与持久化 → 过期集中 → 环境固有延迟 [17][18]。
9. 记录基线与报告，把结论沉淀成压测场景防回归（判断）。

## 常见问题速查（判断为主）

- 为什么删了一半数据文件不变？→ 标记删除 + purge（MySQL）或 VACUUM 只回收不复用归还（PG），收缩都要重建 [5][14]。
- 为什么 count(*) 慢？→ InnoDB 不存行数，MVCC 下没有对所有人都正确的缓存值 [10]。
- 为什么优化器选错索引？→ 统计估算失真，先 ANALYZE 再考虑提示 [1]。
- 为什么高峰后读从库有旧数据？→ 复制延迟窗口，按一致性要求分级路由（判断）。
- 为什么 Redis 每天固定时刻卡顿？→ 优先怀疑集中过期或持久化 fork（判断，机制见 [18]）。
- 深分页除了游标还有什么路？→ 限制翻页深度、缩窄结果集、离线预计算（判断）。

## 来源

- [1] [doc] MySQL 8.0 Reference Manual《EXPLAIN Output Format》：type 级别体系、rows/filtered 估算与 rows 乘积、key_len、Extra 三个信号、列类型不匹配 450 亿行案例与 ANALYZE TABLE 修复。https://dev.mysql.com/doc/refman/8.0/en/explain-output.html
- [2] [doc] MySQL 8.0 Reference Manual《The Slow Query Log》：默认关闭与 10 秒阈值、min_examined_row_limit、log_queries_not_using_indexes 与限流、Query_time/Lock_time/Rows_sent/Rows_examined、锁时间不计入执行时间。https://dev.mysql.com/doc/refman/8.0/en/slow-query-log.html
- [3] [doc] MySQL 8.0 Reference Manual《Statement Summary Tables》：digest 规范化、COUNT_STAR 与 QUANTILE_95/99/999、QUERY_SAMPLE_TEXT、DIGEST=NULL 兜底行代表性判据、TRUNCATE 行为。https://dev.mysql.com/doc/refman/8.0/en/performance-schema-statement-summary-tables.html
- [4] [doc] MySQL 8.0 Reference Manual《InnoDB Locking》：record/gap/next-key/insert intention 锁定义、RR 下 next-key 防幻读、唯一索引等值不加 gap lock 及例外、RC 关闭 gap locking。https://dev.mysql.com/doc/refman/8.0/en/innodb-locking.html
- [5] [doc] MySQL 8.0 Reference Manual《InnoDB Multi-Versioning》：DB_TRX_ID/DB_ROLL_PTR、undo 链重建旧版本、insert/update undo 的回收条件、长事务导致回滚段膨胀、二级索引 delete-mark 与 purge、覆盖索引失效场景。https://dev.mysql.com/doc/refman/8.0/en/innodb-multi-versioning.html
- [6] [doc] MySQL 8.0 Reference Manual《InnoDB Change Buffer》：只缓存普通二级索引页变更、唯一索引必须读页校验故不适用、收益场景（I/O-bound、批量插入）与无效场景（工作集全在内存）、innodb_change_buffering/max_size。https://dev.mysql.com/doc/refman/8.0/en/innodb-change-buffer.html
- [7] [doc] MySQL 8.0 Reference Manual《Configuring Buffer Pool Flushing》：sharp checkpoint 定义与「日志写满时即使脏页不高也发生」、dirty pages 低水位/高水位、adaptive flushing、innodb_io_capacity(_max)、75% 日志利用率硬编码点。https://dev.mysql.com/doc/refman/8.0/en/innodb-buffer-pool-flushing.html
- [8] [doc] MySQL 8.0 Reference Manual《ORDER BY Optimization》：索引可用/不可用排序的条件清单、混合 ASC/DESC、filesort 与 sort_buffer_size 增量分配、Sort_merge_passes 监控、sort_mode 三种模式。https://dev.mysql.com/doc/refman/8.0/en/order-by-optimization.html
- [9] [doc] MySQL 8.0 Reference Manual《LIMIT Query Optimization》：offset 行被读取后丢弃的机制、子查询定位起点示例、prefer_ordering_index 反例、ORDER BY 需唯一列保证确定性。https://dev.mysql.com/doc/refman/8.0/en/limit-optimization.html
- [10] [doc] MySQL 8.0 Reference Manual《InnoDB Restrictions and Limitations》：InnoDB 不维护表内部行数的原因（并发事务可见行数不同），COUNT(*) 需索引扫描。https://dev.mysql.com/doc/refman/8.0/en/innodb-restrictions-limitations.html
- [11] [doc] MySQL 8.0 Reference Manual《Semisynchronous Replication》：等待至少一个从库确认才提交、默认等待点在 sync binlog 后、超时降级异步与自动恢复、每事务一次 TCP 往返的性能代价、failover 后废弃原主库的要求。https://dev.mysql.com/doc/refman/8.0/en/replication-semisync.html
- [12] [doc] PostgreSQL Documentation《Using EXPLAIN》：cost startup/total 与 seq_page_cost 基准、rows 是 ANALYZE 抽样估算、EXPLAIN ANALYZE 的 actual time 与 loops 均值语义、BUFFERS、嵌套循环与 Sort 内存/落盘标注。https://www.postgresql.org/docs/current/using-explain.html
- [13] [doc] PostgreSQL Documentation《pg_stat_statements》：shared_preload_libraries 安装、calls/total_exec_time/mean/rows、shared_blks_hit/read、track 设置与默认 5000 条上限、按 total_exec_time 排序的常用查询。https://www.postgresql.org/docs/current/pgstatstatements.html
- [14] [doc] PostgreSQL Documentation《Routine Vacuuming》：标准 VACUUM 与 VACUUM FULL 的空间/锁/代价对比、「力求标准 VACUUM 避免 VACUUM FULL」、bloat 成因、autovacuum 动态调度与阈值公式、分区父表不自动统计、freeze 与回卷要点。https://www.postgresql.org/docs/current/routine-vacuuming.html
- [15] [doc] PostgreSQL Documentation《Index Types》：B-tree/Hash/GiST/SP-GiST/GIN/BRIN 各自适用场景与支持操作符、锚定开头的 LIKE 走 B-tree、BRIN 的物理顺序相关性要求。https://www.postgresql.org/docs/current/indexes-types.html
- [16] [book] Markus Winand《Use The Index, Luke》（网站免费全文版）：B+ 树叶子双向链表、联合索引列序与范围条件、index-only scan 避免表访问、嵌套循环与 N+1、分页 offset 与 seek 方法。https://use-the-index-luke.com/
- [17] [doc] Redis 文档 SLOWLOG：记录超过 slowlog-log-slower-than 阈值的命令、只统计命令执行不含客户端 I/O、slowlog-max-len 控制条数。https://redis.io/docs/latest/commands/slowlog/
- [18] [doc] Redis 文档《Diagnosing latency issues》：单线程下一个慢命令阻塞所有客户端、KEYS 事故与 SCAN 替代、fork 页表复制成本与各虚拟机 fork 时间表、swap 排查（smaps/vmstat）、透明大页关闭、appendfsync always/everysec/no 与持久化-延迟排序表、主动过期 25% 循环、intrinsic-latency 与 latency monitor。https://redis.io/docs/latest/operate/oss_and_stack/management/optimization/latency/
- [19] [doc] PostgreSQL Wiki《Number Of Database Connections》：池大小公式 ((core_count*2)+effective_spindle_count)、饱和拐点后吞吐下降的六个原因、「排队优于争抢」、max_connections 留直连槽位。https://wiki.postgresql.org/wiki/Number_Of_Database_Connections

## 延伸阅读

- 《High Performance MySQL》Baron Schwartz 等
- 《Use The Index, Luke》Markus Winand（付费印刷版为《SQL Performance Explained》）
- 《数据密集型应用系统设计》Martin Kleppmann
- 专栏《MySQL 实战 45 讲》
- 专栏《系统性能调优必知必会》
