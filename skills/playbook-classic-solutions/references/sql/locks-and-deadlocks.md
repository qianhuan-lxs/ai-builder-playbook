# 锁与死锁：先想清楚一条语句锁住了什么，死锁靠锁顺序、小事务和幂等重试兜底

> 解决什么问题：数据库里有哪些锁、一条语句到底锁住什么、什么时候需要显式加锁、死锁怎么产生与排查、遇到死锁和序列化失败怎么正确重试。
> 何时读：事务里有跨语句的「读改写」；写 `SELECT ... FOR UPDATE` 前要确认锁范围；线上出现 Lock wait timeout / Deadlock found / could not serialize access；评审 AI 生成的「先查再改」代码。
> 核对时的版本：MySQL 8.0 参考手册、PostgreSQL current（19；`log_lock_waits` 默认值另核对过 PG 18 页面）、Spring Framework javadoc 与 sql-error-codes.xml（main 分支）、resilience4j Retry 文档、pgx v5 godoc。本文 SQL、Go 与代码运行均未实跑，Java 片段的编译情况见第 4 节开头。
> 状态：定稿

## 1. 先判断：用不用，用哪种

判断：绝大多数事务不需要显式加锁。单条 `UPDATE` / `INSERT` / `DELETE` 由引擎自动加行锁、原子完成；普通 `SELECT` 是快照读（InnoDB）或 MVCC 读（PostgreSQL），不加行锁也不阻塞写入。给这些语句加 `FOR UPDATE` 只是拉长锁持有窗口。

需要显式加锁或条件更新的信号：**同一事务里存在跨语句的「读出来 → 计算 → 写回」，且写回的值依赖刚读到的值**——余额、库存、配额、状态迁移、领任务都是典型。普通 SELECT 读到旧快照，写回会覆盖并发提交的更新（丢失更新）。能写成一句条件更新就不要拆成两句。

| 场景 | 首选手段 | 说明 |
| --- | --- | --- |
| 单行防负数扣减（余额、库存、配额） | 条件更新 `UPDATE ... WHERE balance >= ?` | 一句话原子完成，无显式锁窗口，无新增死锁面 |
| 读改写要带业务校验或联动多表 | `SELECT ... FOR UPDATE` 锁内重校验后更新 | 锁必须走索引，范围见第 3 节 |
| 状态机迁移（回调/重放幂等） | 条件更新 `WHERE state = 期望值` | 按影响行数判定迁移是否成功 |
| 并发重复插入去重 | 唯一约束 + 捕获冲突 | 「先查后插」是死锁反模式，见第 2 节 |
| 队列/任务领取（多 worker 抢任务） | `FOR UPDATE SKIP LOCKED` | 跳过被锁行，不排队，只适合队列型访问 [11] |
| 跨行跨表的临界区（没有自然的行可锁） | PostgreSQL 咨询锁 | MySQL 事务内没有等价物（`GET_LOCK` 是会话级的命名锁）；用唯一哨兵行或应用层锁替代 |
| 多实例协调、慢任务互斥 | 应用层锁（Redis 等） | 数据库锁随连接走，长临界区不该占着连接，见 `references/redis/distributed-lock.md` |
| 只读对账、导出 | 普通 MVCC 快照读事务 | 一致视图由快照保证，显式锁是纯开销 |

判断（怎么选）：先用条件更新和唯一约束解决「能一句话写完」的场景；只有读改写跨多条语句时才用 `FOR UPDATE`，并保证走唯一索引；PG 上没有自然行可锁的临界区用事务级咨询锁；跨进程、跨实例的协调不放在数据库里。乐观锁（版本号）只适合冲突概率低、允许重试的更新，热点行上会重试风暴；SERIALIZABLE 只留给一致性要求极高的短事务，PG 下的序列化失败（40001）要整事务重试，吞吐明显下降。调隔离级别不是死锁的解药——官方文档明确死锁的可能性不受隔离级别影响 [12]。RC（MySQL）锁更少、间隙锁基本关闭，是高并发场景降低锁冲突的常用选择，但要配 row 格式 binlog [19]。

判断（量级分界）：单键并发不高（每秒几十次以内）时条件更新基本够用；真正的热点行（秒杀同款 SKU）不该在数据库层排队——行锁会串行化所有请求，死锁检测本身还吃 CPU，正确做法是把并发挡在数据库之外，见 `references/scenarios/seckill.md`。事务边界、锁内重校验、幂等插入三件套的完整代码在 `references/sql/write-path-correctness.md`，本文不重复。

## 2. AI 最常写错的

| 错写 | 改成 | 为什么 |
| --- | --- | --- |
| 事务里先 `SELECT` 再 `UPDATE` 不加锁，读出 `balance` 算好写回 | 条件更新 `UPDATE ... WHERE balance >= ?`，或先 `FOR UPDATE` 锁内重校验 | 普通 SELECT 是快照读，写回覆盖并发提交的更新（丢失更新）；「先查再改」模板的最高频缺陷 |
| `FOR UPDATE` 的 WHERE 用非唯一索引、范围条件或没索引的列，以为只锁几行 | 先 `EXPLAIN` 确认命中唯一索引；范围锁定是刻意为之再写 | 锁范围跟扫描走：非唯一索引锁一段，没索引全表扫描扫到哪锁到哪 |
| `SELECT ... FOR UPDATE` 做存在性检查再 `INSERT` 的「防重」模板 | 唯一约束 + 捕获冲突 | 两个事务各自拿到间隙锁（兼容），各自 INSERT 的插入意向锁互斥，互相等对方先释放，双双死锁 |
| `autocommit=1` 下单独执行 `SELECT ... FOR UPDATE` [11] | 放进显式事务（`START TRANSACTION` 或框架事务边界） | 语句即提交，锁立即释放，防了个寂寞 |
| 事务里调外部接口、发消息、写文件 | 短事务落库，副作用移出事务（Outbox 见 `references/scenarios/workflow-saga-outbox.md`） | 锁窗口跟着外部延迟走，锁等待与连接池耗尽连锁发生 |
| 条件更新不看影响行数：`UPDATE ... WHERE state = 'INIT'` 返回 0 行当成功继续走 | `affected == 1` 才是迁移成功；0 行区分「已迁移过」（幂等）与「状态不对」（失败） | 迁移成功与否只能靠影响行数判断 |
| 批量更新 `IN` 列表不排序，两个批量语句顺序相反 | 排序后逐行加锁（骨架见第 4 节；开源做法见第 7 节 zulip [5]） | `IN` 列表按扫描顺序逐值加锁，顺序相反即死锁；配合拆小事务、尽量按主键更新 [9] |
| 把 1205 锁等待超时当死锁原样重试 [14] | 超时后先回滚整个事务，再从事务边界重试 | 1205 默认只回滚当前语句，事务前半段的写还挂在连接上，直接重试会叠加未回滚的修改 |
| 在非幂等事务上重试死锁（事务里有「扣外部接口 + 落库」） | 重试单元只包含幂等的数据库操作，副作用移出事务 | 死锁重试会重复调用外部接口 |
| 想防死锁去调高隔离级别 [12] | 固定锁顺序、缩短事务、给 `FOR UPDATE` 的条件建索引 | 官方文档：死锁的可能性不受隔离级别影响 |
| PG 会话级 `pg_advisory_lock` 后忘 `pg_advisory_unlock`，连接归还池 | 默认用事务级 `pg_advisory_xact_lock` [21]；必须会话级时 try/finally 保证释放 | 会话级锁跟随连接存活，其他拿到同一连接的代码全部被锁 |
| MySQL 排查时用 5.7 的 `information_schema.innodb_locks` | `performance_schema.data_locks` / `data_lock_waits` [15] | 8.0 已删除旧表 |
| PG 事务里 `CREATE INDEX CONCURRENTLY` 或 `REINDEX CONCURRENTLY` | 事务外执行（在线改表细节见「在线改表」专题） | 这两条语句不能在事务块内运行 |

## 3. 容易记错或过时的事实

- **锁范围取决于走没走索引**：条件列没索引或索引失效时全表扫描扫到哪锁到哪，效果等同锁全表（逐行锁而非真表锁）；可用 `EXPLAIN` 预检、`FORCE INDEX` 纠偏，或开 `sql_safe_updates=1` 拒绝既没走索引也没带 `LIMIT` 的更新与删除 [10]。
- **间隙锁之间互相兼容**：两个事务可以同时持有同一间隙的间隙锁，插入意向锁与已被持有的间隙锁冲突——「对不存在的行 FOR UPDATE 再插入」的死锁由此而来；RC 下搜索与扫描基本关闭间隙锁（外键与唯一键检查除外）[10]。RR 与 RC 的差别只在 ReadView 生成时机与间隙锁有无 [8][19]。
- **1205 与 1213 是两回事**：死锁（ERROR 1213，SQLSTATE 40001）立即发生、回滚整个事务；锁等待超时（ERROR 1205，`innodb_lock_wait_timeout` 默认 50 秒）默认只回滚当前语句，除非开 `innodb_rollback_on_timeout` [12][14]。
- **死锁检测可关但有代价**：`innodb_deadlock_detect` 默认 ON；热点行高并发下每个被堵线程都做等待图搜索，检测本身能吃满 CPU，官方认可此时关掉检测、把 `innodb_lock_wait_timeout` 调小到秒级兜底——死锁要等超时才解开，且误伤正常等待 [12]。
- **`innodb_autoinc_lock_mode` MySQL 8.0 默认 2**（交错模式），设 2 必须配 row 格式 binlog，否则主从不一致 [14]。
- **MDL 锁事务提交才释放**；DDL 的 `lock_wait_timeout` 默认 31536000 秒（约一年）[13][14]。
- **PG 死锁检测是延迟生效的**：锁等待超过 `deadlock_timeout`（默认 1 秒）才检测，发现后报 SQLSTATE 40P01 [23][26]；可重复读下撞并发已提交更新则报 40001 序列化失败、整事务回滚，应用必须重试整个事务 [22]。
- **PG `log_lock_waits` 的默认值 18 与 19 不同**：PG 18 及之前默认 off，PG 19 起默认 on [24]。
- **`FOR UPDATE SKIP LOCKED` 的适用边界**：MySQL 8.0 与 PostgreSQL 9.5 起才有 [11][33]；它跳过被锁行，返回的是「不完整的可见集合」，两个官方文档都明确只适合队列型访问、不适合一般事务工作。
- **咨询锁分会话级与事务级**：会话级（`pg_advisory_lock` / `pg_try_advisory_lock` / `pg_advisory_unlock`）不随事务回滚释放、重入计数，忘 unlock 会持有到断连；事务级（`pg_advisory_xact_lock` / `pg_try_advisory_xact_lock`）事务结束自动释放，没有 unlock 函数。PgBouncer transaction 模式下不能用会话级咨询锁——事务结束后连接可能换到另一个后端 [21]。
- **`LIMIT` 与加锁函数的求值顺序有坑**：`SELECT pg_advisory_lock(id) FROM t WHERE ... LIMIT n` 不保证 LIMIT 在加锁函数求值前生效，可能锁了多余的行 [21]。

## 4. 落地骨架

Java 片段假定所在类里有 `jdbc`、`txTemplate` 等项目内字段；补上桩之后，用 JDK 21 对着 spring-jdbc 与 spring-tx 6.2.11 编译通过，没有连数据库运行；resilience4j 那段只对照源码核对了方法名（本机没有它的 jar）[34]；SQL 与 Go 未实跑，运行语义以官方文档为准。

**余额读改写的三种写法**（替读者决定：读改写按场景选哪种加锁方式；表含 `id`、`balance`、`version` 列）：

```java
// 写法一：跨行转账、锁内重校验（@Transactional）；加锁必须走唯一索引，否则锁范围失控；
// 批量更新多行同理：先排序再逐行加锁，不要把顺序交给 IN 列表的扫描
@Transactional
public void transfer(long fromId, long toId, long amount) {
    List<Long> ids = Stream.of(fromId, toId).sorted().toList();
    for (long id : ids) {  // 固定顺序加锁：交叉转账不会死锁
        jdbc.queryForObject("SELECT balance FROM accounts WHERE id = ? FOR UPDATE", Long.class, id);
    }
    jdbc.update("UPDATE accounts SET balance = balance - ? WHERE id = ?", amount, fromId);
    jdbc.update("UPDATE accounts SET balance = balance + ? WHERE id = ?", amount, toId);
}

// 写法二：单行扣减，一句条件更新，按影响行数判定成功，返回 false 即余额不足，不能先读后算
public boolean withdraw(long id, long amount) {
    return jdbc.update(
        "UPDATE accounts SET balance = balance - ? WHERE id = ? AND balance >= ?",
        amount, id, amount) == 1;
}

// 写法三：版本号乐观锁（冲突低、可容忍重试）；更新 0 行说明版本已被并发改走，重读后整体重试；热点行上会造成重试风暴，不如写法二
public boolean withdrawOptimistic(long id, long amount) {
    Account a = read(id);   // 不加锁的快照读
    return jdbc.update("UPDATE accounts SET balance = ?, version = version + 1 WHERE id = ? AND version = ?",
        a.balance - amount, id, a.version) == 1;
}
```

判断：单行防负用写法二；跨行、要联动多表或锁内重校验用写法一；离线批处理、冲突少用写法三。

**领任务：`FOR UPDATE SKIP LOCKED`**（替读者决定：多 worker 抢占不排队；MySQL 8.0 与 PostgreSQL 9.5 起 [11][33]）：

```sql
START TRANSACTION;
SELECT id, payload FROM gen_tasks
 WHERE status = 'queued'
 ORDER BY created_at
 LIMIT 1
 FOR UPDATE SKIP LOCKED;          -- 被别的 worker 锁住的行直接跳过
UPDATE gen_tasks SET status = 'running', lease_owner = :worker, lease_expires_at = :ts
 WHERE id = :pickedId;
COMMIT;
```

PostgreSQL 可以写成单语句 CTE（`WITH picked AS (SELECT id ... FOR UPDATE SKIP LOCKED) UPDATE ... FROM picked RETURNING t.id`），拿行即置位，事务更短。方言不支持时的兜底是「读一个候选 + 条件更新回查状态」（影响行数为 0 就换下一个），见 `references/sql/write-path-correctness.md`。判断：SKIP LOCKED 返回的是「不完整的可见集合」，只适合队列型访问 [11][33]。

**死锁与序列化失败的重试**（替读者决定：重试的边界、异常翻译与退避）。三条铁律：**只在幂等事务上重试**；**有次数上限**；**带抖动的退避**。重试必须包在事务边界之外——先让整个事务回滚，再从头执行。Spring 不需要按方言判断错误码，异常翻译对应关系：

| 错误码 | 翻译成的异常 | 备注 |
| --- | --- | --- |
| MySQL 1213 / 149 | `DeadlockLoserDataAccessException` | 该类自 6.0.3 标注 deprecated，建议改捕获父类 `PessimisticLockingFailureException` [27] |
| MySQL 1205 / 3572 | `CannotAcquireLockException` | 锁等待超时，默认只回滚当前语句 |
| PG 40001 | `CannotSerializeTransactionException` | 序列化失败 |
| PG 40P01 | `DeadlockLoserDataAccessException` | PG 死锁 |

以上都属于「重试可能成功」的瞬态异常家族 `TransientDataAccessException` [28]，错误码映射配置见 spring-jdbc 的 sql-error-codes.xml [31]。用 resilience4j 包事务方法（配置默认值：maxAttempts 3、waitDuration 500ms [29]）：

```java
Retry retry = Retry.of("tx", RetryConfig.<Void>custom()
    .maxAttempts(3)                                   // 显式写出，默认也是 3
    .intervalFunction(IntervalFunction.ofExponentialRandomBackoff(Duration.ofMillis(200), 2.0)) // 指数退避带抖动
    .retryExceptions(PessimisticLockingFailureException.class, CannotSerializeTransactionException.class)
    .build());

// executeSupplier 包住整个事务作为一个重试单元：任何一句抛出，事务回滚，从头再来
Void result = retry.executeSupplier(() -> txTemplate.execute(status -> {
    deduct(fromId, amount);
    credit(toId, amount);
    return null;
}));
```

Spring Retry（`@Retryable(retryFor = ..., backoff = @Backoff(delay = 100, multiplier = 2, random = true))`）也能做同样的事，但该项目已归档，官方建议新代码用 Spring Framework 7 内建的 resilience 能力 [32]。Go（pgx）按 SQLSTATE 判断 [30]；nakama 把 SQLSTATE 类 40 整体视为可重试，回滚后整事务重跑、最多 5 次 [2]，骨架：

```go
for attempt := 0; attempt < 5; attempt++ {          // 上限 5 次；非冲突错误直接失败
    tx, err := db.Begin(ctx)
    if err != nil { return err }
    last := fn(tx)
    if last == nil { return tx.Commit(ctx) }
    _ = tx.Rollback(ctx)                            // 先完整回滚
    var pgErr *pgconn.PgError
    if errors.As(last, &pgErr) && (pgErr.Code[:2] == "40" || pgErr.Code == pgerrcode.DeadlockDetected) {
        backoff := time.Duration(50<<attempt) * time.Millisecond
        time.Sleep(backoff/2 + time.Duration(rand.Int63n(int64(backoff)))) // 抖动后整事务重跑
        continue
    }
    return last
}
```

判断：把 `Code[:2] == "40"` 一类整体归类重试是务实做法（覆盖 40001/40P01/40003），但重试单元必须是完整事务；非幂等事务（内部发了消息、扣了外部接口）不能用这套。

**PostgreSQL 事务级咨询锁**（替读者决定：没有自然行可锁的临界区怎么互斥）：

```sql
BEGIN;
SELECT pg_advisory_xact_lock(:key);      -- bigint 键；或 pg_advisory_xact_lock(:k1, :k2) 两参数形式
COMMIT;                                  -- 锁随事务自动释放，不会泄漏
```

open-ai-canvas 用 `pg_advisory_xact_lock(hashtext(?)::bigint)` 把字符串键散列成 bigint [1]；会话级版本（`pg_try_advisory_lock` + `pg_advisory_unlock`）用于不能包在事务里的场景，比如 `CREATE INDEX CONCURRENTLY` 的迁移协调（litellm，见第 7 节 [7]）。

## 5. 怎么验证

以下命令与语句均未实跑（本机无 MySQL / PostgreSQL 实例）。执行环境假设：MySQL 8.0、PostgreSQL 10+。

**复现死锁（MySQL）**：两个会话按相反顺序更新同样的两行，后动手的会话收到 `ERROR 1213 (40001): Deadlock found`。

任一会话执行 `SHOW ENGINE INNODB STATUS`，读 `LATEST DETECTED DEADLOCK` 段 [12]：两个事务的当前语句、各自的 `HOLDS THE LOCK(S)` 与 `WAITING FOR THIS LOCK TO BE GRANTED`，结尾 `WE ROLL BACK TRANSACTION (n)` 指出被回滚的牺牲者。`innodb_print_all_deadlocks=ON` 把每次死锁写进错误日志 [12]。

**查谁在等谁（MySQL 8.0）** [15][16][17][18]：

```sql
-- 人读版本：等待者语句、阻塞者语句与现成的 KILL 语句
SELECT waiting_pid, waiting_query, wait_age_secs,
       blocking_pid, blocking_query, sql_kill_blocking_connection
FROM sys.innodb_lock_waits;
```

长事务（MDL 与锁堆积的源头）查 `information_schema.innodb_trx` [17]，DDL 卡在 MDL 上时 `sys.schema_table_lock_waits` 给出持锁者、等待者与现成的 KILL 语句 [18]。`data_locks.LOCK_MODE` 判型 [15]：`X` 是临键锁、`X,REC_NOT_GAP` 是记录锁、`X,GAP` 是间隙锁，`LOCK_DATA` 是锁范围的右边界（`supremum pseudo-record` 表示最大值之后的间隙）。行锁等待累计计数 [20]：`SHOW GLOBAL STATUS LIKE 'Innodb_row_lock%';`——`current_waits` 正在等待数、`time` 累计毫秒、`time_avg`、`waits` 累计次数；死锁次数看 `INNODB_METRICS` 的 `lock_deadlocks` [12]。

**PostgreSQL** [21][22][24][25]：

```sql
-- 阻塞链（pg_blocking_pids 同时算硬阻塞与排队软阻塞）
SELECT pid, wait_event_type, wait_event, state,
       left(query, 80) AS query, pg_blocking_pids(pid) AS blocked_by
FROM pg_stat_activity WHERE wait_event_type = 'Lock';

-- 事后要定位持锁者，得先开 log_lock_waits（默认值随版本变，见第 3 节）
```

SQLSTATE：40P01（deadlock_detected）与 40001（serialization_failure）[26]；可重复读撞上并发更新时客户端收到 `could not serialize access due to concurrent update`（40001），整事务回滚 [22]。

**该监控的指标**：MySQL——`Innodb_row_lock_waits` 增速、`Innodb_row_lock_time_avg`、`data_lock_waits` 行数、`innodb_trx` 中运行超过 60 秒的事务数、死锁错误计数；PG——`pg_stat_database.deadlocks`（open-ai-canvas 把它暴露给管理端 [1]）、`pg_locks` 未授予数、`wait_event_type = 'Lock'` 的会话数、idle in transaction 会话数。锁等待平均时长持续上升、死锁错误分钟级出现、长事务数大于 0，都值得先看再动。

## 6. 线上事故速查

| 现象 | 常见根因 | 先做什么 |
| --- | --- | --- |
| 高峰期 DDL 拖垮连接池，整库查询卡死 | 长事务持 MDL 读锁，DDL 等 MDL 写锁；写锁请求优先级高于读锁，后续所有查询排在 DDL 后全部阻塞 [13] | 查 `information_schema.innodb_trx` 处理长事务 [17]；给 DDL 会话设小的 `lock_wait_timeout` 拿不到就重试；大表走在线改表工具 |
| 一条后台批量 `UPDATE` 后除普通 SELECT 外全部阻塞 | 条件列没索引，全表扫描逐行加临键锁，事务不提交不释放 | 上线前 `EXPLAIN` 预检；开 `sql_safe_updates=1`；必要时 `FORCE INDEX`；批量删除分批提交 |
| 偶发大量锁等待超时，阻塞源连接 State 是 Sleep | 框架 autocommit=0 或事务方法异常路径没走到 commit/rollback，行锁持有到连接断开 | 显式事务边界；`sys.innodb_lock_waits` 找阻塞源后 kill [16]；连接池设归还校验；PG 侧设 `idle_in_transaction_session_timeout`（open-ai-canvas 默认 5 分钟，第 7 节 [1]） |
| 秒杀类活动 CPU 100% 但 TPS 极低 | 同键并发更新，每个被堵线程都做死锁检测，检测开销是 CPU 大头 | 入口限流或应用层排队；热点行拆多行；确认确有必要后按官方建议关检测 + 调小 `innodb_lock_wait_timeout` 兜底 [12] |
| 夜间批量任务偶发 1213 死锁 | 唯一键冲突的共享锁等待链、批量插入顺序不定 | 插入前去重、按固定顺序插入、冲突后尽快提交或回滚当前事务 |
| `ALTER TABLE` 拿不到锁、表持续膨胀 | 表级锁持有到事务结束 [21]，一个 idle in transaction 的会话长期持锁并阻塞 VACUUM | `idle_in_transaction_session_timeout` + `log_lock_waits` 定位持锁者 |

锁问题定位到具体语句后的慢查询排查路径见 `references/sql/db-performance-tuning.md`。

## 7. 真实项目怎么做


| 项目 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| open-ai-canvas | `backend/internal/repository/repository_tasks.go:59-69` | 任务领取用 `FOR UPDATE SKIP LOCKED`，仅 PostgreSQL 方言启用；SQLite 降级为条件更新回查（`:79-81`） | 多实例 worker 抢任务不排队；SKIP LOCKED 只用于队列语义，非队列路径不照搬 [1] |
| open-ai-canvas | `backend/internal/repository/team_wallet.go:193-200` | 团队积分划转前把两个账户 ID 排序后逐个 `FOR UPDATE` | 锁顺序写在代码注释里（同类约定还有 `backend/internal/repository/cloud_agent.go:403-404`、`backend/internal/repository/finance.go:183`），没有设计文档——约定必须让每个新写路径都能看见 [1] |
| open-ai-canvas | `backend/internal/repository/team_wallet.go:204-211` | 已持行锁仍用 `WHERE available_microcredits >= ?` 条件更新扣款，按 RowsAffected 判定 | 双保险：行锁防并发，条件更新兜底余额不足；照搬前确认表有 version 或等价的防覆盖手段 |
| open-ai-canvas | `backend/internal/repository/upload_reservations.go:15-24` | 存储配额用 `pg_advisory_xact_lock(hashtext(?)::bigint)`；SQLite 用 `UPDATE ... WHERE 1=0` 抢写锁等效 | 事务级咨询锁随事务自动释放，无泄漏面；无咨询锁的引擎需要等效的写锁手段 |
| open-ai-canvas | `backend/internal/database/postgres_connection.go:15-17` | 默认给每个物理连接设 `idle_in_transaction_session_timeout=5min`（DSN 显式配置优先，见 `:31-38`） | 防「卡住的 idle in transaction 长期持锁」；全局默认值要保守，业务真有长事务时在 DSN 里显式放宽 [1] |
| nakama | `server/db.go:315-345` | 事务执行器把 SQLSTATE 类 40 当可重试错误，回滚后整事务重跑、封顶 5 次；CockroachDB 走 retry savepoint（`:347-350`） | 只对数据库冲突错误重试且必须有上限；配合幂等设计才敢默认重试 [2] |
| nakama | `server/core_wallet.go:117-131` | 批量钱包更新先一条 `SELECT ... FOR UPDATE`（id 为 ANY 数组）锁全部钱包行再统一算 | 集中加锁缩短窗口；批量键顺序由调用方保证，配合上面的重试兜底 [2] |
| ruoyi-vue-pro | `yudao-module-pay/src/main/java/cn/iocoder/yudao/module/pay/dal/mysql/wallet/PayWalletMapper.java:53-60` | 钱包扣款与冻结用 `SET balance = balance - ? WHERE balance >= ?` 条件更新，注释自标「cas 逻辑」 | 不加显式锁、无死锁面；失败语义就是返回 0 行映射为余额不足 [3] |
| ruoyi-vue-pro | `yudao-module-wms/src/main/java/cn/iocoder/yudao/module/wms/service/inventory/WmsInventoryServiceImpl.java:138-142` | 批量变更库存：先建缺失行，再一次 `selectListByIdsForUpdate` 锁全部库存行，内存校验后批量覆盖 | FOR UPDATE 统一收在框架层注入器里防散写；IN 集合未显式排序，照搬前确认键冲突频率 [3] |
| jeepay | `jeepay-service/src/main/java/com/jeequan/jeepay/service/impl/PayOrderService.java:76-86` | 支付订单状态迁移全部用 `WHERE state = STATE_ING` 条件更新，返回布尔表示是否迁移成功 | 状态机幂等：渠道回调重放只会命中一次；无锁、无死锁面 [4] |
| zulip | `zerver/models/messages.py:658-677` | 批量改消息标记的统一入口按 `message_id` 排序取 `FOR UPDATE`，docstring 全文解释防死锁动机 | 全仓库强制走同一入口保证顺序；排序键选了查询能命中的索引列 [5] |
| saleor | `saleor/checkout/lock_objects.py:6-11` | 结账车与行项目统一 `order_by("pk").select_for_update(of=["self"])` 加锁 | 主键排序无歧义；`of=["self"]` 避免把 join 进来的行一起锁住 [6] |
| litellm | `litellm/proxy-extras/litellm_proxy_extras/migration_lock.py:99-104` | 多副本迁移协调用 `pg_try_advisory_xact_lock`，拿不到直接放弃而非排队 | 迁移类低频操作「试一次就放弃」比排队稳；不能包事务的场景用会话级 `pg_try_advisory_lock`（`:213-228`） [7] |
| litellm | `litellm/proxy-extras/litellm_proxy_extras/request_log_indexes.py:235-258` | 跑 DDL 前设 `lock_timeout = 200ms`，LockNotAvailable 就带抖动指数退避重试至多 10 次，结束恢复 0（常量见 `:90-93`） | 把「DDL 长时间拖住写入」变成「最多拖 200ms，让路后重试」；这是高峰期改表的安全姿势 [7] |

## 面试追问

- RR 下普通 SELECT 不加锁，丢失更新发生在哪？→ 快照读不加锁；丢更新要「读到旧快照 + 写回依赖它」，写是当前读。解法是条件更新或显式当前读，不是调隔离级别。
- 两个事务对同一批不存在的行 `FOR UPDATE` 再插入，为什么死锁？→ 间隙锁之间是兼容的，双方都拿到；INSERT 需要的插入意向锁与对方持有的间隙锁冲突，互相等对方先释放。改唯一约束 + 冲突处理。
- 同样的业务迁到 PostgreSQL，可重复读有什么不同？→ 没有间隙锁，防幻读靠事务首语句快照；写写冲突报 40001 序列化失败、整事务回滚，应用必须实现整事务重试。

## 来源

- [1] [oss] ddcat-ai/open-ai-canvas（MIT，commit 037b5833）：backend/internal/repository/repository_tasks.go、team_wallet.go、upload_reservations.go、cloud_agent.go、finance.go、system_performance.go、backend/internal/database/postgres_connection.go、backend/internal/app/channel_model_pricing.go
- [2] [oss] heroiclabs/nakama（Apache-2.0，commit 0425901）：server/db.go、server/core_wallet.go
- [3] [oss] YunaiV/ruoyi-vue-pro（MIT，commit 5fdb85d）：yudao-module-pay/src/main/java/cn/iocoder/yudao/module/pay/dal/mysql/wallet/PayWalletMapper.java、yudao-module-wms/src/main/java/cn/iocoder/yudao/module/wms/service/inventory/WmsInventoryServiceImpl.java
- [4] [oss] jeequan/jeepay（LGPL-3.0，commit e1ac908）：jeepay-service/src/main/java/com/jeequan/jeepay/service/impl/PayOrderService.java
- [5] [oss] zulip/zulip（Apache-2.0，commit a33a3a5）：zerver/models/messages.py
- [6] [oss] saleor/saleor（BSD-3-Clause，commit f2f4d44）：saleor/checkout/lock_objects.py
- [7] [oss] BerriAI/litellm（MIT，enterprise 子目录另有授权；commit 8a9378c）：litellm/proxy-extras/litellm_proxy_extras/migration_lock.py、request_log_indexes.py
- [8] [oss] Snailclimb/JavaGuide（Apache-2.0，commit 2396368）：docs/database/mysql/mysql-questions-01.md（锁与事务章）、transaction-isolation-level.md、innodb-implementation-of-mvcc.md
- [9] [oss] dunwu/db-tutorial（CC BY-SA 4.0，commit 47d7d15）：docs/12.数据库/03.关系型数据库/02.Mysql/03.Mysql事务.md、04.Mysql锁.md
- [10] [doc] MySQL 8.0 Reference Manual, InnoDB Locking：https://dev.mysql.com/doc/refman/8.0/en/innodb-locking.html
- [11] [doc] MySQL 8.0 Reference Manual, Locking Reads（FOR SHARE / FOR UPDATE / NOWAIT / SKIP LOCKED）：https://dev.mysql.com/doc/refman/8.0/en/innodb-locking-reads.html
- [12] [doc] MySQL 8.0 Reference Manual, InnoDB Deadlocks 及 Deadlock Detection、Deadlock Example 两节：https://dev.mysql.com/doc/refman/8.0/en/innodb-deadlocks.html 、https://dev.mysql.com/doc/refman/8.0/en/innodb-deadlock-detection.html 、https://dev.mysql.com/doc/refman/8.0/en/innodb-deadlock-example.html
- [13] [doc] MySQL 8.0 Reference Manual, Metadata Locking：https://dev.mysql.com/doc/refman/8.0/en/metadata-locking.html
- [14] [doc] MySQL 8.0 Reference Manual, System Variables（innodb_lock_wait_timeout 默认 50、innodb_autoinc_lock_mode 默认 2、lock_wait_timeout 默认 31536000）：https://dev.mysql.com/doc/refman/8.0/en/innodb-parameters.html
- [15] [doc] MySQL 8.0 Reference Manual, performance_schema data_locks / data_lock_waits 表：https://dev.mysql.com/doc/refman/8.0/en/performance-schema-data-locks-table.html
- [16] [doc] MySQL 8.0 Reference Manual, sys.innodb_lock_waits 视图：https://dev.mysql.com/doc/refman/8.0/en/sys-innodb-lock-waits.html
- [17] [doc] MySQL 8.0 Reference Manual, INFORMATION_SCHEMA INNODB_TRX 表：https://dev.mysql.com/doc/refman/8.0/en/information-schema-innodb-trx-table.html
- [18] [doc] MySQL 8.0 Reference Manual, sys.schema_table_lock_waits 视图：https://dev.mysql.com/doc/refman/8.0/en/sys-schema-table-lock-waits.html
- [19] [doc] MySQL 8.0 Reference Manual, InnoDB Transaction Isolation Levels：https://dev.mysql.com/doc/refman/8.0/en/innodb-transaction-isolation-levels.html
- [20] [doc] MySQL 8.0 Reference Manual, Server Status Variables（Innodb_row_lock_* 计数）：https://dev.mysql.com/doc/refman/8.0/en/server-status-variables.html
- [21] [doc] PostgreSQL Documentation, Explicit Locking：https://www.postgresql.org/docs/current/explicit-locking.html
- [22] [doc] PostgreSQL Documentation, Transaction Isolation：https://www.postgresql.org/docs/current/transaction-iso.html
- [23] [doc] PostgreSQL Documentation, Locks Management（deadlock_timeout 默认 1s）：https://www.postgresql.org/docs/current/runtime-config-locks.html
- [24] [doc] PostgreSQL Documentation, Error Reporting and Logging（log_lock_waits；PG 18 默认 off、19 默认 on，两个版本页分别核对）：https://www.postgresql.org/docs/18/runtime-config-logging.html 、https://www.postgresql.org/docs/current/runtime-config-logging.html
- [25] [doc] PostgreSQL Documentation, System Information Functions（pg_blocking_pids）：https://www.postgresql.org/docs/current/functions-info.html
- [26] [doc] PostgreSQL Documentation, Error Codes（40001 serialization_failure、40P01 deadlock_detected）：https://www.postgresql.org/docs/current/errcodes-appendix.html
- [27] [doc] Spring Framework javadoc, DeadlockLoserDataAccessException（6.0.3 起建议改用 PessimisticLockingFailureException / CannotAcquireLockException）：https://docs.spring.io/spring-framework/docs/current/javadoc-api/org/springframework/dao/DeadlockLoserDataAccessException.html
- [28] [doc] Spring Framework javadoc, TransientDataAccessException（瞬态错误层次，重试可能成功）：https://docs.spring.io/spring-framework/docs/current/javadoc-api/org/springframework/dao/TransientDataAccessException.html
- [29] [doc] resilience4j Retry 文档（maxAttempts 默认 3、waitDuration、IntervalFunction 退避）：https://resilience4j.readme.io/docs/retry
- [30] [doc] pgx v5 pgconn godoc（PgError.Code / SQLState，pgerrcode 常量 23505/40001/40P01）：https://pkg.go.dev/github.com/jackc/pgx/v5/pgconn
- [31] [oss] spring-projects/spring-framework（Apache-2.0，main 分支 sql-error-codes.xml，读取时未固定 commit）：spring-jdbc/src/main/resources/org/springframework/jdbc/support/sql-error-codes.xml（MySQL deadlockLoserCodes 149,1213、cannotAcquireLockCodes 1205,3572；PostgreSQL useSqlStateForTranslation，cannotSerializeTransactionCodes 40001、deadlockLoserCodes 40P01、cannotAcquireLockCodes 55P03）
- [32] [oss] spring-attic/spring-retry（原 spring-projects/spring-retry，Apache-2.0，仓库已归档，官方建议迁移到 Spring Framework 7 内建的 resilience 能力；`@Retryable` 与 `@Backoff` 的 delay、multiplier、random 参数）：https://github.com/spring-attic/spring-retry
- [33] [doc] PostgreSQL Documentation, SELECT（行级锁子句 NOWAIT / SKIP LOCKED 的语义与「不适合一般事务工作、适合队列」提示；SKIP LOCKED 自 9.5 引入，见 9.5.0 发布说明）：https://www.postgresql.org/docs/current/sql-select.html 、https://www.postgresql.org/docs/release/9.5.0
- [34] [exp] 本机 JDK 21.0.11：把第 4 节里的几个 JdbcTemplate 片段原样放进一个补了桩字段的类，对着 Maven 缓存里的 spring-jdbc 与 spring-tx 6.2.11 的 jar 编译，编译通过；只做了编译，没有连接数据库运行。4.3 的 resilience4j 片段没有 jar 可用，只对照 [29] 同仓库的 `RetryConfig.java` 与 `IntervalFunction.java` 核对了方法名。

## 延伸阅读

- 《MySQL 实战 45 讲》（林晓斌）：第 06 讲（MDL 与安全 DDL）、07 讲（行锁、死锁检测与热点行）、20/21/30 讲（间隙锁与加锁规则案例）、40 讲（insert 的锁与唯一键冲突死锁）
- 小林 coding《图解 MySQL》：锁篇对「一条语句到底锁了什么」的逐步实验（next-key 退化条件、无索引锁全表、间隙锁兼容性）
- 《高性能 MySQL》（Baron Schwartz 等）：锁与并发调优章节
