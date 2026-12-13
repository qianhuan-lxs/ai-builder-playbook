# 锁与死锁：先想清楚一条语句锁住了什么，死锁靠锁顺序、小事务和幂等重试兜底

> 解决什么问题：数据库里有哪些锁、一条语句到底锁住什么、什么时候需要显式加锁、死锁怎么产生与排查、遇到死锁和序列化失败怎么正确重试。
> 何时读：事务里有跨语句的「读改写」；写 `SELECT ... FOR UPDATE` 前要确认锁范围；线上出现 Lock wait timeout / Deadlock found / could not serialize access；评审 AI 生成的「先查再改」代码。
> 核对时的版本：MySQL 8.0 参考手册、PostgreSQL current（19；`log_lock_waits` 默认值另核对过 PG 18 页面）、Spring Framework javadoc 与 sql-error-codes.xml（main 分支）、resilience4j Retry 文档、pgx v5 godoc。本文 SQL、Go 与代码运行均未实跑，Java 片段的编译情况见第 4 节开头。
> 状态：定稿

死锁和锁等待是线上最常见的一类数据库事故，也是 AI 写「先查再改」代码时最容易埋雷的地方：事务里先 `SELECT` 再 `UPDATE` 却不加锁造成丢失更新；以为 `FOR UPDATE` 走了索引实际锁住大量行；拿到死锁异常后原样重试一个不幂等的事务。事务边界本身画在哪、锁内怎么重校验、幂等插入的完整写法，见 `references/sql/write-path-correctness.md`；锁问题定位到具体语句后的慢查询排查路径见 `references/sql/db-performance-tuning.md`。

## 1. 先判断规模

判断：绝大多数事务不需要显式加锁。单条 `UPDATE` / `INSERT` / `DELETE` 由引擎自动加行锁、原子完成；普通 `SELECT` 是快照读（InnoDB）或 MVCC 读（PostgreSQL），既不加行锁也不阻塞写入。给这些语句加 `FOR UPDATE` 只是拉长锁持有窗口。

需要考虑显式加锁或条件更新的信号：**同一个事务里存在跨语句的「读出来 → 计算 → 写回」，且写回的值依赖刚读到的值**——余额、库存、配额、状态迁移、领任务都是典型。此时普通 SELECT 读到的是旧快照，写回会覆盖并发提交的更新（丢失更新）。但「读改写」也未必需要显式行锁：能写成一句条件更新就不要拆成两句。

| 场景 | 首选手段 | 说明 |
| --- | --- | --- |
| 单行防负数扣减（余额、库存、配额） | 条件更新 `UPDATE ... WHERE balance >= ?` | 一句话原子完成，无显式锁窗口，无新增死锁面 |
| 读改写要带业务校验或联动多表 | `SELECT ... FOR UPDATE` 锁内重校验后更新 | 锁必须走索引，范围见第 3 节 |
| 状态机迁移（回调/重放幂等） | 条件更新 `WHERE state = 期望值` | 按影响行数判定迁移是否成功 |
| 并发重复插入去重 | 唯一约束 + 捕获冲突 | 「先查后插」是死锁反模式，见第 6 节 |
| 队列/任务领取（多 worker 抢任务） | `FOR UPDATE SKIP LOCKED` | 跳过被锁行，不排队，适合队列型访问 [11] |
| 跨行跨表的临界区（没有自然的行可锁） | PostgreSQL 咨询锁 | MySQL 的事务内没有等价物（`GET_LOCK` 是会话级的命名锁）；用唯一哨兵行或应用层锁替代 |
| 多实例协调、慢任务互斥 | 应用层锁（Redis 等） | 数据库锁随连接走，长临界区不该占着连接 |

量级分界（判断）：单键并发不高（每秒几十次以内）时条件更新基本够用；真正的热点行（秒杀同款 SKU）不该在数据库层排队——行锁会串行化所有请求，死锁检测本身还会吃掉 CPU，正确做法是把并发挡在数据库之外，见 `references/scenarios/seckill.md`。事务边界、锁内重校验、幂等插入三件套的完整代码在 `references/sql/write-path-correctness.md`，本文不重复。

## 2. 方案对比

| 方案 | 锁粒度与持锁时长 | 死锁与失败模式 | 吞吐 | 适用场景 |
| --- | --- | --- | --- | --- |
| 悲观行锁 `SELECT ... FOR UPDATE` | 行（走索引时）；持锁到事务结束 | 有死锁面；索引不准会锁大范围 | 冲突高时排队，吞吐骤降 | 跨语句读改写、锁内重校验、批量任务领取 |
| 条件更新（`WHERE balance >= ?` 等） | 行，单语句内持锁 | 无显式锁窗口，基本无死锁 | 最好 | 单行原子写、状态迁移、扣减类 |
| 乐观锁版本号 | 无锁，更新时校验 `version` | 失败需重读重试；冲突高时重试风暴 | 冲突低时最好 | 冲突概率低、允许重试的更新 |
| 唯一约束 | 索引上插入冲突检测 | 并发插入同值有死锁模式（见 3.2） | 好 | 幂等插入、防重 |
| PostgreSQL 咨询锁 | 应用自定义键 | 会话级锁忘记释放会一直占着 | 好 | 无行可锁的临界区、迁移协调 |
| 应用层 / Redis 锁 | 分布式 | 锁服务故障、超时误释放 | 取决于实现 | 多实例长临界区，见 `references/redis/distributed-lock.md` |
| 调高隔离级别到 SERIALIZABLE | 全事务读集 | PG 下序列化失败（40001）需整事务重试 | 明显下降 | 一致性要求极高的短事务 |

怎么选：先用条件更新和唯一约束解决「能一句话写完」的场景，它们没有锁窗口；只有读改写跨多条语句时才用 `FOR UPDATE`，并保证走唯一索引；PG 上没有自然行可锁的临界区用事务级咨询锁；跨进程、跨实例的协调不放在数据库里。调隔离级别不是死锁的解药——官方文档明确：死锁的可能性不受隔离级别影响，因为隔离级别改变的是读行为，而死锁源于写操作 [12]。RC（MySQL）锁更少、间隙锁基本关闭，是高并发场景降低锁冲突的常用选择，但要配 row 格式 binlog [19]。

## 3. 原理

### 3.1 MySQL（InnoDB）：一条语句锁住了什么

InnoDB 实现所有锁的层次如下 [10][8]：

- **意向表锁 IS/IX**：行锁之前自动加的表级标记，让「锁全表」的请求不用逐行检查。意向锁之间互相兼容，也不与行锁冲突，只挡真正的表锁请求 [10]。
- **记录锁**：锁在**索引记录**上，不是「行」上。没有索引的表也会用隐藏聚簇索引逐条加锁 [10]。
- **间隙锁**：锁索引记录之间的空隙（不含记录本身），唯一目的是阻止往间隙插入；官方原话是 "purely inhibitive"——间隙锁之间互相兼容，两个事务可以同时持有同一间隙的间隙锁 [10]。RC 隔离下搜索与扫描基本关闭间隙锁（外键与唯一键检查除外）[10]。
- **临键锁（next-key lock）**：记录锁 + 该记录之前的间隙，前开后闭区间；RR 下是加锁的基本单位，用于当前读时阻止新行插入（防幻读）[10][8]。
- **插入意向锁**：INSERT 前设置的间隙锁变体；同一间隙内不同位置的插入互不等待，但与已被持有的间隙锁冲突 [10]。
- **自增锁**：AUTO_INCREMENT 列插入专用表级锁，由 `innodb_autoinc_lock_mode` 控制，MySQL 8.0 默认 2（交错模式，轻量锁并发最好），设 2 时必须配 row 格式 binlog，否则主从不一致 [14][8]。
- **元数据锁 MDL**：增删改查自动加 MDL 读锁，DDL 自动加 MDL 写锁；**事务提交才释放** [13]。

RR 下的加锁规则（官方给出原则 [10]，完整退化细节是社区实验总结，署名小林 coding《图解 MySQL》与《MySQL 实战 45 讲》第 21 讲，丁奇注明验证版本上限 8.0.13）：

- 加锁基本单位是临键锁，能退化就退化：**唯一索引等值命中**退化为纯记录锁（唯一性保证并发插入同值必然冲突，无需间隙）；**查不到**退化为间隙锁（锁两侧记录之间）；非唯一索引、范围查询锁到第一条不满足的值；`LIMIT` 能缩小加锁范围（删数据尽量带 limit）。
- 条件列没索引或索引失效时，全表扫描扫到哪锁到哪，效果等同锁全表（是逐行锁而非真表锁，这句讹传常见于 AI 生成代码的注释里）；可用 `EXPLAIN` 预检、`FORCE INDEX` 纠偏，或开 `sql_safe_updates=1` 拒绝既没走索引也没带 `LIMIT` 的更新与删除。

快照读与当前读 [8][19]：普通 SELECT 走 MVCC 快照，不加锁；`SELECT ... FOR UPDATE` / `FOR SHARE` / 所有 DML 是当前读，读最新版本并加锁。RR 与 RC 的差别只在 ReadView 生成时机与间隙锁有无。锁定读只在显式事务里有意义：`autocommit=1` 下语句即提交，锁立即释放，等于白锁 [11]。

MDL 与 DDL 的经典事故链 [13]：长事务持有某表的 MDL 读锁 → `ALTER TABLE` 排队等 MDL 写锁（`lock_wait_timeout` 默认 31536000 秒，约一年）→ **写锁请求优先级高于读锁**，之后该表的所有查询都排在 DDL 后面全部阻塞 → 客户端带重试时连接池爆满。

### 3.2 死锁：成因、检测与关闭检测的代价

死锁是多个事务互相持有对方需要的锁、全部无法推进 [12]。InnoDB 常见成因：

- **加锁顺序相反**：两个事务各锁一行后，又要对方持有的那一行 [12]。
- **间隙锁兼容 + 插入意向锁互斥**：两个事务对同一批「不存在的行」做 `FOR UPDATE`，各自拿到间隙锁（兼容），随后各自 INSERT 时都要等对方先释放间隙锁 → 循环等待。「先查后插」的幂等校验是这个模式的高发地。
- **唯一键冲突**：并发插入同一唯一值，冲突检查会给已存在记录加共享锁；多个持有者再互相等待 [12]。外键检查同样会锁关联记录——这也是 RC 下少数保留间隙锁的场景（外键与唯一键检查除外条款见 [10]）。《MySQL 实战 45 讲》第 40 讲（林晓斌）补充了 `INSERT ... ON DUPLICATE KEY UPDATE` 与批量导入场景下唯一键 S 锁等待链的死锁形态，并提醒冲突后应尽快结束事务。
- **批量更新顺序不定**：`IN` 列表逐值加锁，按扫描顺序进行；两个批量语句顺序相反即死锁，修法是按固定顺序（排序后）加锁，配合拆小事务、尽量按主键更新的预防清单 [9]。

检测与处置 [12]：`innodb_deadlock_detect` 默认 ON，InnoDB 沿锁等待图找环，发现后回滚「小」事务（按插入/更新/删除行数衡量）并返回 ERROR 1213（SQLSTATE 40001）。检测有代价：每个被堵线程要做等待图搜索，热点行高并发下 CPU 会被检测本身打满——官方文档明确：此时可以关掉检测，靠 `innodb_lock_wait_timeout`（默认 50 秒，建议调小到秒级）回滚，代价是死锁要等超时才解开且误伤正常等待 [12][14]。

**死锁与锁等待超时是两回事**：死锁（1213）立即发生、回滚**整个事务**；锁等待超时（ERROR 1205，`innodb_lock_wait_timeout`）只是等得太久，默认只回滚**当前语句**（除非开 `innodb_rollback_on_timeout`），事务里前半段的修改还在连接里挂着 [14]。把 1205 当死锁原样重试，是事故级错误。

PostgreSQL 侧 [23][26]：锁等待超过 `deadlock_timeout`（默认 1 秒）才做死锁检测，发现后中止一个事务报 SQLSTATE 40P01；可重复读下并发更新已提交行则报 40001 序列化失败（见 3.3）。

### 3.3 PostgreSQL：MVCC、行锁、表锁与咨询锁

- **读写互不阻塞**：普通 SELECT 拿 ACCESS SHARE 表锁，表级只有 ACCESS EXCLUSIVE 能挡住它 [21]。行级锁「不影响查询，只阻塞写同一行的事务」[21]。这是与 InnoDB 直觉差异最大的一点：PG 没有间隙锁，防幻读交给可重复读快照。
- **行级锁四档**：`FOR UPDATE`（最强）、`FOR NO KEY UPDATE`（普通 UPDATE 的档位）、`FOR SHARE`、`FOR KEY SHARE`（只挡键值变更）；外键校验常用 KEY SHARE 减少冲突 [21]。
- **写写冲突**：读已提交（默认）下，UPDATE 撞上并发已提交的修改会对新版本**重查 WHERE 条件**再决定是否更新；可重复读下则整个事务回滚，报 `could not serialize access due to concurrent update`，SQLSTATE 40001，应用必须**重试整个事务** [22]。
- **表级锁模式**：`DROP` / `TRUNCATE` / `VACUUM FULL` / `CLUSTER` / `REINDEX` / 大多数 `ALTER` 拿 ACCESS EXCLUSIVE，挡一切；普通 `CREATE INDEX` 拿 SHARE，挡写入；`VACUUM` / `ANALYZE` / `CREATE INDEX CONCURRENTLY` 拿 SHARE UPDATE EXCLUSIVE，自相冲突 [21]。长事务阻塞 DDL、DDL 再阻塞一切的机理与 MySQL 相同：表级锁「通常持有到事务结束」[21]。
- **咨询锁**：系统不强制用途，语义由应用约定 [21]。**会话级**（`pg_advisory_lock` / `pg_try_advisory_lock` / `pg_advisory_unlock`）不随事务回滚释放，重入计数，忘记 unlock 会一直持有到断连；**事务级**（`pg_advisory_xact_lock` / `pg_try_advisory_xact_lock`）事务结束自动释放，没有 unlock 函数。键有 `bigint` 单参数和两个 `int` 两种形式；锁槽容量是 `max_locks_per_transaction` 乘 `max_connections`。注意 `SELECT pg_advisory_lock(id) FROM t WHERE ... LIMIT n` 有坑：LIMIT 不保证在加锁函数求值前生效，可能锁了多余的行 [21]。

## 4. 参考实现

本节代码与 SQL 为示例自拟。Java 片段假定所在的类里有 `jdbc`、`txTemplate` 等项目内字段；给这些片段补上桩之后，用 JDK 21 对着 spring-jdbc 6.2.11 编译通过，resilience4j 那一段只对照源码核对了方法名（本机没有它的 jar）[34]。SQL 与 Go 未实跑，全部运行语义以官方文档为准；引用真实项目的地方单独标了出处。

### 4.1 余额读改写：三种写法

```sql
CREATE TABLE accounts (
  id      BIGINT PRIMARY KEY,
  balance BIGINT NOT NULL,
  version INT    NOT NULL DEFAULT 0
) ENGINE=InnoDB;
```

写法一：`FOR UPDATE` + 更新（读改写带校验、跨行转账）。判断：加锁必须走唯一索引，否则锁范围失控（3.1 节）；跨多行按 ID 排序加锁防死锁。

```java
@Transactional
public void transfer(long fromId, long toId, long amount) {
    List<Long> ids = Stream.of(fromId, toId).sorted().toList();
    for (long id : ids) {  // 固定顺序加锁：交叉转账不会死锁
        jdbc.queryForObject("SELECT balance FROM accounts WHERE id = ? FOR UPDATE", Long.class, id);
    }
    jdbc.update("UPDATE accounts SET balance = balance - ? WHERE id = ?", amount, fromId);
    jdbc.update("UPDATE accounts SET balance = balance + ? WHERE id = ?", amount, toId);
}
```

写法二：条件更新（单行扣减，不需要事务包装）。必须按影响行数判定成功，不成功即余额不足，不能先读后算。

```java
public boolean withdraw(long id, long amount) {
    return jdbc.update(
        "UPDATE accounts SET balance = balance - ? WHERE id = ? AND balance >= ?",
        amount, id, amount) == 1;
}
```

写法三：版本号乐观锁（冲突低、可容忍重试）。更新 0 行说明版本已被并发改走，重读后整体重试；热点行上会造成重试风暴，不如写法二。

```java
public boolean withdrawOptimistic(long id, long amount) {
    Account a = read(id);                                   // 不加锁的快照读
    int updated = jdbc.update(
        "UPDATE accounts SET balance = ?, version = version + 1 WHERE id = ? AND version = ?",
        a.balance - amount, id, a.version);
    return updated == 1;        // false：版本已被并发改走，由调用方决定重读重试还是失败
}
```

三种写法怎么选：单行防负用写法二；跨行、要联动多表或锁内重校验用写法一；离线批处理、冲突少用写法三。

### 4.2 领任务：`FOR UPDATE SKIP LOCKED`（MySQL 8.0 与 PostgreSQL 9.5 起 [11][33]）

```sql
-- 两个方言通用的排队式领取（在显式事务里执行）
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

PostgreSQL 也可以写成单语句的 CTE 领取（拿行即置位，事务更短）：

```sql
WITH picked AS (
  SELECT id FROM gen_tasks
   WHERE status = 'queued'
   ORDER BY created_at
   LIMIT 1
   FOR UPDATE SKIP LOCKED
)
UPDATE gen_tasks t
   SET status = 'running', lease_owner = :worker, lease_expires_at = :ts
 FROM picked WHERE t.id = picked.id
RETURNING t.id;
```

方言不支持时的兜底是「读一个候选 + 条件更新回查状态」（受影响行数为 0 就换下一个），见 `references/sql/write-path-correctness.md`。判断：SKIP LOCKED 跳过被锁行，返回的是「不完整的可见集合」，MySQL 与 PostgreSQL 的官方文档都明确它不适合一般事务工作、只适合队列型访问 [11][33]。

### 4.3 死锁与序列化失败的重试

三条铁律：**只在幂等事务上重试**；**有次数上限**；**带抖动的退避**，避免全体线程同一拍再撞。重试必须包在事务边界之外——先让整个事务回滚，再从头执行。

Spring 里不需要按方言判断错误码：异常翻译会把 MySQL 1205/1213、PostgreSQL 40001/40P01 分别转成 `CannotAcquireLockException`、`DeadlockLoserDataAccessException`（该类自 6.0.3 标注 deprecated，建议改捕获其父类 `PessimisticLockingFailureException` [27]）、`CannotSerializeTransactionException`——三者都属于「重试可能成功」的瞬态异常家族 `TransientDataAccessException` [28]，错误码映射配置见 [31]。用 resilience4j 包事务方法（配置默认值：maxAttempts 3、waitDuration 500ms [29]）：

```java
// 片段。RetryConfig、Retry 在 io.github.resilience4j.retry 包，IntervalFunction 在 io.github.resilience4j.core 包；
// 方法名对照 resilience4j 源码核对过（RetryConfig.java 的 Builder：maxAttempts、intervalFunction、retryExceptions）
Retry retry = Retry.of("tx", RetryConfig.<Void>custom()
    .maxAttempts(3)                                   // 显式写出，默认也是 3
    .intervalFunction(IntervalFunction.ofExponentialRandomBackoff(Duration.ofMillis(200), 2.0)) // 指数退避带抖动
    .retryExceptions(PessimisticLockingFailureException.class, CannotSerializeTransactionException.class)
    .build());

Void result = retry.executeSupplier(() -> txTemplate.execute(status -> {
    // 整个事务作为一个重试单元：任何一句抛出，事务回滚，从头再来
    deduct(fromId, amount);
    credit(toId, amount);
    return null;
}));
```

判断：捕获父类 `PessimisticLockingFailureException` 顺带覆盖了锁等待超时（MySQL 1205 翻译成 `CannotAcquireLockException`，也属于该家族）——它默认只回滚当前语句 [14]，所以重试同样必须发生在事务边界外、整事务从头执行。Spring Retry（`@Retryable(retryFor = ..., backoff = @Backoff(delay = 100, multiplier = 2, random = true))`）也能做同样的事，但该项目已归档，官方建议新代码用 Spring Framework 7 内建的 resilience 能力 [32]。Go（pgx）按 SQLSTATE 判断 [30]，思路与 nakama 的实现一致：它把 SQLSTATE 类 40（40001/40P01 及同类）整体视为可重试，回滚后整事务重跑、最多 5 次 [2]：

```go
func withTxRetry(ctx context.Context, db *pgxpool.Pool, fn func(pgx.Tx) error) error {
    var last error
    for attempt := 0; attempt < 5; attempt++ {          // 上限 5 次
        tx, err := db.Begin(ctx)
        if err != nil { return err }
        last = fn(tx)
        if last == nil { return tx.Commit(ctx) }
        _ = tx.Rollback(ctx)                            // 先完整回滚
        var pgErr *pgconn.PgError
        if errors.As(last, &pgErr) &&
            (pgErr.Code[:2] == "40" || pgErr.Code == pgerrcode.DeadlockDetected) {
            backoff := time.Duration(50<<attempt) * time.Millisecond
            time.Sleep(backoff/2 + time.Duration(rand.Int63n(int64(backoff))))  // 抖动
            continue
        }
        return last                                     // 非冲突错误直接失败
    }
    return last
}
```

判断：把 `Code[:2] == "40"` 一类整体归类重试是务实做法（覆盖 40001/40P01/40003），但重试单元必须是完整事务；非幂等事务（内部发了消息、扣了外部接口）不能用这套。

### 4.4 PostgreSQL 事务级咨询锁

没有自然行可锁的临界区（按用户维度的配额结算、注册唯一性校验），用事务级咨询锁，事务结束自动释放、不会泄漏：

```sql
BEGIN;
SELECT pg_advisory_xact_lock(:key);      -- bigint 键；或 pg_advisory_xact_lock(:k1, :k2) 两参数形式
-- 临界区：读配额、写计数、插流水
COMMIT;                                  -- 锁自动释放
```

真实用法见第 5 节 open-ai-canvas：`pg_advisory_xact_lock(hashtext(?)::bigint)` 把字符串键散列成 bigint [1]；连接池是 PgBouncer transaction 模式时**不能用会话级咨询锁**，因为事务结束后连接可能换到另一个后端 [21]。会话级版本（`pg_try_advisory_lock` + `pg_advisory_unlock`）用于不能包在事务里的场景，比如 `CREATE INDEX CONCURRENTLY` 的迁移协调（第 5 节 litellm [7]）。

### 4.5 按固定顺序批量加锁

批量更新多行时，先排序再加锁，顺序与应用无关、天然无歧义：

```java
List<Long> sorted = new ArrayList<>(ids);
Collections.sort(sorted);
for (Long id : sorted) {
    jdbc.queryForObject("SELECT balance FROM accounts WHERE id = ? FOR UPDATE", Long.class, id);
}
// 全部锁住后再统一计算、统一更新
```

单条 SQL 版本是把排序交给查询（`SELECT ... WHERE id IN (...) ORDER BY id FOR UPDATE`），但两引擎对 IN 列表的加锁顺序都跟扫描走，排序后循环加锁是可读性与确定性最好的写法。开源项目里的同款做法见第 5 节 zulip 与 saleor [5][6]。

## 5. 真实项目怎么做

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

## 6. 常见坑

**AI 最常写错的**

1. 事务里先 `SELECT` 再 `UPDATE` 不加锁 → 丢失更新。错：`balance = rs.getLong("balance")` 然后写回 `balance = balance - x`。对：条件更新 `UPDATE ... WHERE balance >= ?` 或先 `FOR UPDATE`。这是 AI 生成「先查再改」模板的最高频缺陷。
2. `FOR UPDATE` 的 WHERE 用非唯一索引、范围条件或没索引的列，以为只锁几行实际锁了一段甚至全表。对：先 `EXPLAIN` 确认命中唯一索引；范围锁定是刻意为之再写。
3. 用 `SELECT ... FOR UPDATE` 做存在性检查再 `INSERT` 的「防重」模板 → 并发下间隙锁兼容 + 插入意向锁互斥，双双死锁。对：唯一约束 + 捕获冲突（见「幂等写入与 upsert」专题）。
4. `autocommit=1` 下单独执行 `SELECT ... FOR UPDATE`——语句即提交，锁立刻释放，防了个寂寞 [11]。对：放进显式事务（`START TRANSACTION` 或框架事务边界）。
5. 事务里调外部接口、发消息、写文件 → 锁窗口跟着外部延迟走，锁等待与连接池耗尽连锁发生。对：短事务落库，事务外做副作用（Outbox 模式见 `references/scenarios/workflow-saga-outbox.md`）。
6. 条件更新不看影响行数：`UPDATE ... WHERE state = 'INIT'` 返回 0 行却当成功继续走。对：`affected == 1` 才是迁移成功，0 行要区分「已迁移过」（幂等）与「状态不对」（失败）。
7. 批量更新不排序：两个批量语句 `IN` 列表顺序相反互锁。对：排序后加锁（4.5 节；开源做法见第 5 节 zulip [5]）。
8. 把 1205 锁等待超时当死锁重试：MySQL 超时只回滚当前语句，事务前半段的写还挂在连接上 [14]，此时再开新事务重试会叠加未回滚的修改。对：超时后先回滚整个事务，再从事务边界重试。
9. 在非幂等事务上重试死锁：事务里有「扣外部接口 + 落库」，死锁重试会重复调用外部接口。对：重试单元只包含幂等的数据库操作，副作用移出事务。
10. 想防死锁去调高隔离级别：官方文档明确死锁可能性与隔离级别无关 [12]。对：固定锁顺序、缩短事务、给 `FOR UPDATE` 的条件建索引。
11. PG 会话级咨询锁 `pg_advisory_lock` 后忘了 `pg_advisory_unlock`：锁跟随会话存活，连接归还池后其他拿同一连接的代码全部被锁。对：默认用事务级 `pg_advisory_xact_lock` [21]；必须会话级时用 try/finally 保证释放。
12. MySQL 排查时用 5.7 的 `information_schema.innodb_locks`：8.0 已删除，换 `performance_schema.data_locks` / `data_lock_waits` [15]。
13. PG 事务里 `CREATE INDEX CONCURRENTLY` 或 `REINDEX CONCURRENTLY`：不能在事务块内运行。对：事务外执行（在线改表细节见「在线改表」专题）。

**线上最常出事的**

1. **高峰期 DDL 拖垮连接池**。现象：给小表加字段，整库查询卡死、连接数飙升。根因：长事务持有 MDL 读锁，DDL 等 MDL 写锁，后续所有查询（写锁请求优先级高于读锁）排在 DDL 后面全部阻塞 [13]。修法：DDL 前查 `information_schema.innodb_trx` 处理长事务 [17]、给 DDL 会话设小的 `lock_wait_timeout` 拿不到就重试、大表走在线改表工具（见「在线改表」专题）；litellm 的 `lock_timeout=200ms` + 退避重试是 PG 上的同款思路 [7]。
2. **无索引 UPDATE 锁全表**。现象：一条后台批量 `UPDATE` 执行后除普通 SELECT 外全部语句阻塞。根因：条件列没索引，全表扫描逐行加临键锁，事务不提交不释放（3.1 节）。修法：上线前 `EXPLAIN` 预检；开 `sql_safe_updates=1`；必要时 `FORCE INDEX`；批量删除分批提交。
3. **长事务与连接未归还**。现象：偶发大量锁等待超时，`SHOW PROCESSLIST` 里大量会话等同一个连接的行锁；该连接 State 是 Sleep。根因：框架 autocommit=0 或事务方法异常路径没走到 commit/rollback，行锁持有到连接断开。修法：显式事务边界；`sys.innodb_lock_waits` 找阻塞源后 kill [16]；连接池设归还校验；PG 侧设 `idle_in_transaction_session_timeout`（第 5 节 open-ai-canvas 默认 5 分钟 [1]）。
4. **热点行死锁检测风暴**。现象：秒杀类活动 CPU 100% 但 TPS 极低。根因：同键并发更新时每个被堵线程都做死锁检测，检测本身是 CPU 开销的大头（《MySQL 实战 45 讲》第 7 讲，林晓斌）。修法：入口限流或把并发在应用层排队；热点行拆多行；确认确有必要后按官方建议关检测 + 调小 `innodb_lock_wait_timeout` 兜底 [12]。
5. **批量导入/唯一键并发插入死锁**。现象：夜间批量任务偶发 1213 死锁。根因：唯一键冲突的共享锁等待链、或批量插入顺序不定（《MySQL 实战 45 讲》第 40 讲分析）。修法：插入前去重、按固定顺序插入、冲突后尽快提交或回滚当前事务。
6. **PG 长事务阻塞 DDL 与清理**。现象：`ALTER TABLE` 拿不到锁、表持续膨胀。根因：表级锁持有到事务结束 [21]，一个 idle in transaction 的会话就能长期持锁并阻塞 VACUUM。修法：`idle_in_transaction_session_timeout` + `log_lock_waits` 定位持锁者（见第 7 节）。

## 7. 怎么验证

以下命令与语句均未实跑（本机无 MySQL / PostgreSQL 实例）。执行环境假设：MySQL 8.0、PostgreSQL 10+。

**制造并观察一个死锁（MySQL，两个会话）**：

```sql
-- 会话 A                          -- 会话 B
START TRANSACTION;                 START TRANSACTION;
UPDATE accounts SET balance = balance - 10 WHERE id = 1;
                                   UPDATE accounts SET balance = balance - 10 WHERE id = 2;
UPDATE accounts SET balance = balance + 10 WHERE id = 2;  -- 等 B 的行锁
                                   UPDATE accounts SET balance = balance + 10 WHERE id = 1;
                                   -- 此句触发：ERROR 1213 (40001): Deadlock found
```

随后任一会话执行 `SHOW ENGINE INNODB STATUS`，读 `LATEST DETECTED DEADLOCK` 段 [12]：`*** (1) TRANSACTION` 与 `*** (2) TRANSACTION` 给出两个事务的当前语句；各自 `*** HOLDS THE LOCK(S)` 段是已持锁（在上面这个例子里是 `lock_mode X locks rec but not gap`），`*** WAITING FOR THIS LOCK TO BE GRANTED` 段是等锁（如 `lock_mode X locks rec but not gap waiting`）；结尾 `*** WE ROLL BACK TRANSACTION (n)` 指出被回滚的牺牲者。开 `innodb_print_all_deadlocks=ON` 可把每次死锁写进错误日志 [12]。

**查谁在等谁（MySQL 8.0）** [15][16][17][18]：

```sql
-- 原始等待关系：请求者 -> 阻塞者
SELECT w.REQUESTING_ENGINE_TRANSACTION_ID AS waiter_trx,
       b.ENGINE_TRANSACTION_ID     AS blocker_trx,
       r.OBJECT_NAME, r.LOCK_MODE, r.LOCK_DATA
FROM performance_schema.data_lock_waits w
JOIN performance_schema.data_locks b ON w.BLOCKING_ENGINE_LOCK_ID  = b.ENGINE_LOCK_ID
JOIN performance_schema.data_locks r ON w.REQUESTING_ENGINE_LOCK_ID = r.ENGINE_LOCK_ID;

-- 人读版本：等待者语句、阻塞者语句与现成的 KILL 语句
SELECT waiting_pid, waiting_query, wait_age_secs,
       blocking_pid, blocking_query, sql_kill_blocking_connection
FROM sys.innodb_lock_waits;

-- 长事务：MDL 与锁堆积的源头
SELECT trx_id, trx_state, trx_started, trx_mysql_thread_id, trx_rows_locked, trx_query
FROM information_schema.innodb_trx ORDER BY trx_started;

-- DDL 卡在 MDL 上时：谁持锁、谁在等
SELECT object_schema, object_name, waiting_pid, waiting_query,
       blocking_pid, sql_kill_blocking_connection
FROM sys.schema_table_lock_waits;
```

`data_locks.LOCK_MODE` 判型 [15]：官方取值是 `S[,GAP]`、`X[,GAP]`、`IS[,GAP]`、`IX[,GAP]`、`AUTO_INC`、`UNKNOWN`，另有 `REC_NOT_GAP` 后缀表示纯记录锁。实践映射：`X` 为临键锁、`X,REC_NOT_GAP` 为记录锁、`X,GAP` 为间隙锁；`LOCK_DATA` 是锁范围的右边界（`supremum pseudo-record` 表示最大值之后的间隙）。

**InnoDB 行锁等待的累计计数** [20]：`SHOW GLOBAL STATUS LIKE 'Innodb_row_lock%';`——`Innodb_row_lock_current_waits`（正在等待的行锁数）、`Innodb_row_lock_time`（累计等待毫秒）、`Innodb_row_lock_time_avg`、`Innodb_row_lock_waits`（累计等待次数）。死锁次数可用 `INNODB_METRICS` 的 `lock_deadlocks` 计数器 [12]。

**PostgreSQL** [21][22][23][24][25][26]：

```sql
-- 当前锁等待与阻塞链（pg_blocking_pids 同时算硬阻塞与排队软阻塞）
SELECT pid, wait_event_type, wait_event, state,
       left(query, 80) AS query, pg_blocking_pids(pid) AS blocked_by
FROM pg_stat_activity WHERE wait_event_type = 'Lock';

-- 未授予的锁明细
SELECT locktype, relation::regclass, mode, pid FROM pg_locks WHERE NOT granted;

-- 把超过 deadlock_timeout（默认 1s）的锁等待写进日志，便于事后定位持锁者
ALTER SYSTEM SET log_lock_waits = on;  SELECT pg_reload_conf();
-- PG 18 及之前该参数默认 off，PG 19 起默认 on；日志会给出等待的锁、持锁进程与每次推进的时长

-- 死锁与序列化失败的 SQLSTATE：40P01（deadlock_detected）与 40001（serialization_failure）
-- 可重复读事务撞上并发更新时客户端收到：
--   ERROR: could not serialize access due to concurrent update（SQLSTATE 40001），整事务回滚
```

**该监控的指标**：MySQL——`Innodb_row_lock_waits` 增速、`Innodb_row_lock_time_avg`、`data_lock_waits` 行数、`innodb_trx` 中运行超过 60 秒的事务数、死锁错误计数；PG——`pg_stat_database.deadlocks`（open-ai-canvas 把它暴露给管理端 [1]）、`pg_locks` 未授予数、`pg_stat_activity` 中 `wait_event_type = 'Lock'` 的会话数、idle in transaction 会话数。告警阈值参考：锁等待平均时长持续上升、死锁错误分钟级出现、长事务数大于 0，都值得先看再动。

## 8. 什么时候不该这么做

- 单条语句能原子完成的写（条件更新、自增、upsert），不要加 `FOR UPDATE`——锁窗口是纯开销。
- 没有跨语句读改写的事务，不需要显式锁；普通快照读已经一致。
- 热点行（秒杀同键）不要用数据库锁硬扛：行锁串行化 + 死锁检测开销会让 CPU 先于 TPS 到顶，把并发挡在数据库之外（见 `references/scenarios/seckill.md`）。
- 跨进程、跨实例、跨数据源的互斥不是数据库锁的职责：行锁随连接、咨询锁随会话/事务，长临界区应使用专门锁服务（见 `references/redis/distributed-lock.md`）。
- SKIP LOCKED 的「跳过被锁行」语义只属于队列领取，不能用于要求完整结果集的业务读。
- 调高隔离级别不是死锁解药：官方文档明确死锁可能性与隔离级别无关 [12]；PG 的 SERIALIZABLE 带来的是序列化失败重试，不是更少的锁。
- 只读对账、导出不需要显式锁：MVCC 快照（MySQL RR / PG `REPEATABLE READ` 只读事务）即可拿一致视图。

## 面试追问

1. **RR 下普通 SELECT 不加锁，那丢失更新发生在哪？** 快照读不加锁；丢更新要「读到旧快照 + 写回依赖它」，写是当前读，覆盖了并发提交的值。解法是条件更新或显式当前读，不是调隔离级别。
2. **唯一索引等值命中为什么退化为记录锁就够？** 唯一性让并发插入同值必然报冲突，记录锁挡住删除/更新，两者合起来结果集已定，间隙锁（防插入）是多余的 [10]。
3. **两个事务对同一批不存在的行 `FOR UPDATE` 再插入，为什么死锁？** 间隙锁互不兼容是错的——它们兼容，双方都拿到；INSERT 需要的插入意向锁与对方持有的间隙锁冲突，互相等对方先释放 [10]。改唯一约束 + 冲突处理。
4. **秒杀扣单行库存，CPU 打满但 TPS 很低，为什么？** 每个被堵线程都在参与死锁检测，热点行下检测开销本身吃满 CPU；关检测 + 秒级锁等待超时是官方认可的兜底，根治是应用层排队或拆行 [12]。
5. **同样的业务迁到 PostgreSQL，可重复读有什么不同？** 没有间隙锁，防幻读靠事务首语句快照；写写冲突不再排队等锁而是报 40001 序列化失败、整事务回滚，应用必须实现整事务重试 [22]。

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
- [34] [exp] 本机 JDK 21.0.11：把 4.1 与 4.5 的四个 JdbcTemplate 片段原样放进一个补了桩字段的类，对着 Maven 缓存里的 spring-jdbc 与 spring-tx 6.2.11 的 jar 编译，编译通过；只做了编译，没有连接数据库运行。4.3 的 resilience4j 片段没有 jar 可用，只对照 [29] 同仓库的 `RetryConfig.java` 与 `IntervalFunction.java` 核对了方法名。

## 延伸阅读

- 《MySQL 实战 45 讲》（林晓斌）：第 06 讲（MDL 与安全 DDL）、07 讲（行锁、死锁检测与热点行）、20/21/30 讲（间隙锁与加锁规则案例）、40 讲（insert 的锁与唯一键冲突死锁）
- 小林 coding《图解 MySQL》：锁篇对「一条语句到底锁了什么」的逐步实验（next-key 退化条件、无索引锁全表、间隙锁兼容性）
- 《高性能 MySQL》（Baron Schwartz 等）：锁与并发调优章节
