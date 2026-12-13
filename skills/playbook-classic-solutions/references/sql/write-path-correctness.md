# 写路径的正确写法：事务边界、锁内重校验与条件更新

> 解决什么问题：钱、库存、配额、状态迁移这类写路径的正确性——事务边界画在哪、行锁与条件更新怎么配合、幂等插入与死锁怎么处理、两种数据库方言怎么适配。
> 何时读：写路径涉及资金、库存、状态迁移或幂等写入；排查死锁与锁等待；设计迁移账本。
> 状态：草稿（内容自后端工程技能迁入，待按方案库模板补全）

写路径（钱、库存、配额、状态迁移）的正确性不靠「小心一点」，靠三个机制：显式的事务边界、锁窗口内的重新校验、按受影响行数判定的条件更新。本文用 `ddcat-ai/open-ai-canvas`（commit `037b5833`）的真实实现作参照；示例均出自该项目同一 commit 的实现 [2]。另用一个虚构教学产品「AI 写作工作台」（Go + Gin + GORM + PostgreSQL，可切 SQLite）把每个模式写到可运行级别：AI 生成任务（queued → running → succeeded/failed/cancelled 状态机）与团队配额（先冻结后结算）；示例代码与 DDL 是说明性内容，不来自真实项目。冻结-结算的完整方案与账本建模见 `references/scenarios/billing-ledger.md` 与 `references/scenarios/patterns-catalog.md`，本文只讲数据库层的正确写法。

## 1. 事务边界怎么写

**问题**：声明式事务（`@Transactional`）省事，但有两个经典坑：自调用不经过代理导致事务失效；事务范围被 AOP 隐藏，读代码看不出边界在哪。

**做法**：参照项目用高阶函数显式开事务——`repo.Transaction(fn)` 接收一个函数，函数内拿到的子 Repository 绑定同一事务（`backend/internal/repository/repository.go:69-80`）[1]；GORM 的函数式事务回调是同一用法 [5]。事务 = 一个代码块，边界肉眼可见，嵌套时显式传递 tx。

**Java 对照**：`TransactionTemplate.execute(...)`——函数式显式边界，无 AOP 自调用失效问题；代价是没有注解那么顺手，嵌套事务要自己想清楚。

**database/sql 的等价写法**：不用 ORM 时官方模式相同——`BeginTx` + `defer tx.Rollback()`，提交成功时 deferred rollback 是空操作，失败时它负责回滚；ctx 取消会作用于事务内的操作 [11]：

```go
tx, err := db.BeginTx(ctx, nil)
if err != nil { return err }
defer tx.Rollback() // Commit 成功后是空操作；中途任何一步返回错误即回滚
// ...tx.ExecContext(ctx, ...) 带着同一个 ctx...
return tx.Commit()
```

**事务该多大**：判断：一个事务 = 一个不变的迁移点（用户行 + 会话行 + 登录日志一起落库），不要把外部网络调用（发邮件、调上游模型）包进事务；需要「事务成功后」才做的事，见下一节。

**事务提交后才发通知**：事务内任何写操作只往共享的 changes map 里去重收集；`Transaction` 返回 nil（提交成功）后才遍历触发 notifier（`backend/internal/repository/repository.go:74-78`、`backend/internal/repository/canvas_change_notifications.go:16-19`）[1]。效果：回滚不发通知，同一事务多次写同一实体合并成一条事件 [1]。Java 里等价 `TransactionSynchronization.afterCommit`。

**长事务为什么危险**：行级锁从加锁那一刻持有到事务提交/回滚 [6]，事务越长，后面排队等锁的请求越多、超时越多；再把一次上游模型调用（秒级）包进事务，等于让数据库锁窗口跟着外部延迟走。判断：跨外部调用的「长事务」要拆成「短事务 + 状态机推进」——事务 A 落库 queued 任务；worker 在事务外调上游；事务 B 推进状态并结算。需要「A 与 B 之间可靠交接」时用 Outbox（见 `references/scenarios/workflow-saga-outbox.md`），不要用拉长事务来代替。

## 2. 行锁 + 锁内重校验 + 条件更新

**为什么三件套一起用**：行锁只解决「同时写」；「校验通过后、写入前凭据被换掉」这类 TOCTOU 要靠锁内重校验；「余额够不够」的判断要靠条件更新，不能先 SELECT 再 UPDATE。

**范例一：发登录会话**（`backend/internal/repository/account.go:32-60`）[1]。事务内先 `SELECT ... FOR UPDATE` 锁用户行，然后**重新校验** status/PasswordHash/Email 与登录验证时一致（41-45 行，注释解释：防止「吊销凭据前已通过验证的登录」在吊销后又插入会话），最后插会话行与登录日志。SQLite 无 `FOR UPDATE`，降级为写一行（`updated_at`）抢写锁代替（23-28 行）。

**范例二：团队积分划转**（`backend/internal/repository/team_wallet.go:192-239`）[1]，教科书式五步：

1. 两个账户按 ID **排序后**依次 `FOR UPDATE`（193-199 行，防交叉转账死锁，见第 6 节）；
2. 先插流水（201-203 行）；
3. 扣款用条件更新：`WHERE id=? AND available_microcredits >= ?` 配 `gorm.Expr` 原子减，`RowsAffected != 1` 即映射为余额不足（204-211 行）——不在应用层先读后写；
4. 加款同样条件更新，防 int64 溢出（212-219 行）；
5. 双边各记一条账本，`ReferenceKey` 唯一索引保证重放幂等（224-237 行）。

**Java 对照**：JPA `@Lock(PESSIMISTIC_WRITE)` 或 MyBatis/JDBC 的 `UPDATE ... WHERE balance >= ?` + affected-rows 判断——条件更新在 Java 生态本来就是常用写法，这里补上了锁排序与锁内重校验两件事。

**贯穿示例：配额冻结与结算**（AI 写作工作台）。冻结是一句原子条件更新，单语句本身就是原子事务，连 `Transaction` 都不需要：

```go
func (r *Repo) FreezeQuota(ctx context.Context, teamID string, amount int64) error {
    res := r.db.WithContext(ctx).Model(&model.QuotaAccount{}).
        Where("team_id = ? AND frozen + settled + ? <= monthly_limit", teamID, amount).
        Updates(map[string]any{
            "frozen":   gorm.Expr("frozen + ?", amount),
            "revision": gorm.Expr("revision + 1"),
        })
    if res.Error != nil {
        return res.Error
    }
    if res.RowsAffected != 1 { // 额度不足；账户行不存在时也是 0 行，见第 4 节
        return ErrQuotaExceeded
    }
    return nil
}
```

要点（GORM 文档语义）[13]：`gorm.Expr("frozen + ?", amount)` 让数据库做原子加减而不是「读出值、内存加、写回」；`Updates` 用 map 而不是 struct，因为 struct 更新默认跳过零值字段；`RowsAffected` 是「条件更新」唯一的成功判据。结算（冻结 → 已用）在事务内锁任务行、锁内重校验状态、插账本行、条件更新账户行：

```go
func (r *Repo) SettleTask(ctx context.Context, taskID int64, actual int64) error {
    return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
        var task model.GenerationTask
        if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&task, taskID).Error; err != nil {
            return err // FOR UPDATE 锁任务行
        }
        if task.Status == StatusSucceeded {
            return nil // 已结算：幂等返回（锁内重校验）
        }
        entry := model.QuotaLedger{TeamID: task.TeamID, // ReferenceKey 唯一索引兜重放
            ReferenceKey: fmt.Sprintf("settle:%d", taskID), Kind: "settle",
            Amount: actual, TaskID: taskID}
        if err := tx.Create(&entry).Error; err != nil { return err }
        return tx.Model(&model.QuotaAccount{}).
            Where("team_id = ? AND frozen >= ?", task.TeamID, task.Cost).
            Updates(map[string]any{ // 冻结转已用，实际消耗可以少于报价
                "frozen": gorm.Expr("frozen - ?", task.Cost), "settled": gorm.Expr("settled + ?", actual),
            }).Error
    })
}
```

`clause.Locking{Strength: "UPDATE"}` 生成 `SELECT ... FOR UPDATE`；GORM 文档给出的正是这个写法（含 `Options: "NOWAIT"` 的变体），并说明 SKIP LOCKED 跳过已被其他事务锁住的行 [12]。

**相关细节**：更新「最后登录时间」这类非关键字段时用字段级 `Updates`，避免整行覆盖抹掉并发修改（`backend/internal/repository/repository_users.go:30-34`）[1]。

## 3. 乐观锁

**为什么**：冲突概率低的文档型编辑（画布、项目）用悲观锁浪费；给行加 `Revision` 版本列，更新时 `WHERE revision = ?`，受影响行数为 0 即冲突。

**示例**：Project 与 CanvasProject 都带 `Revision int64` 列，大 JSON `PayloadJSON` 与 Revision 同步更新（`backend/internal/model/models_project.go:225,389-398`）[1]。

**带重试的可运行写法**（AI 写作工作台的草稿正文编辑）：

```go
var ErrConflict = errors.New("concurrent modification")

func (r *Repo) UpdateDraftContent(ctx context.Context, draftID, expectRev int64, body string) error {
    for attempt := 0; attempt < 5; attempt++ {
        res := r.db.WithContext(ctx).Model(&model.Draft{}).
            Where("id = ? AND revision = ?", draftID, expectRev).
            Updates(map[string]any{"body": body, "revision": expectRev + 1})
        if res.Error != nil { return res.Error }
        if res.RowsAffected == 1 { return nil } // 成功
        expectRev++ // 失败：别人已提交新版本，把「自己的修改」叠加在新版本上再试
    }
    return ErrConflict // 重试耗尽：返回冲突让上层提示用户，而不是无限重试
}
```

**决策表：悲观锁还是乐观锁**

| 条件 | 选什么 | 选错的后果 |
| --- | --- | --- |
| 冲突概率低（草稿通常一人编辑） | 乐观锁（版本号 + 重试） | 用悲观锁：无谓的锁等待把单用户操作排队 |
| 冲突概率高、每次都重读（账户余额、库存扣减） | 悲观行锁 + 条件更新 | 用乐观锁：重试风暴，冲突越多重试越多，雪崩 |
| 跨多个请求的「编辑会话」（打开很久才保存） | 乐观锁 | 悲观锁的锁窗口横跨用户思考时间，连接被占死 |
| 只增不改的流水/账本 | 都不用：append-only + 唯一键 | 引入版本列是多余复杂度 |

**何时不该这么做：** 判断：多字段高频并发写（账户余额）不要乐观锁——重试风暴会比锁更伤；文档单写者场景才用它。

## 4. 幂等插入

**为什么**：网络重试、消息重放、用户双击都会造成重复写入；靠「先查有没有再插」在并发下必然漏（两个请求同时查都返回没有）。幂等屏障必须是唯一索引 + 数据库的冲突处理。

**PostgreSQL 写法**（AI 写作工作台的账本行，`reference_key` 唯一）：

```sql
INSERT INTO quota_ledger (team_id, reference_key, kind, amount, task_id)
VALUES ($1, 'freeze:' || $2, 'freeze', $3, $2)
ON CONFLICT (reference_key) DO NOTHING;
```

**GORM 写法**（PG 渲染为 `ON CONFLICT DO NOTHING`，重复插入静默成功不报错）：

```go
err := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&entry).Error
```

**决策表：防重复写入的三个层级**

| 手段 | 什么条件选它 | 为什么不选另外两个 |
| --- | --- | --- |
| 唯一索引 + `ON CONFLICT DO NOTHING` | 写入可重试、重放应静默接受（账本、事件） | 需要区分「新建」还是「重放」时拿不到反馈（配 `xmax` 或先 SELECT 的变体） |
| 唯一索引 + 捕获唯一冲突报错 | 重放应被拒绝（同一个幂等键带不同 body 的请求） | 静默吞掉会掩盖客户端 bug |
| 先 SELECT 再 INSERT | 只在无并发写入口的脚本里 | 并发下两个请求同时 miss、同时插，挡不住重放 |

**何时不该这么做**：判断：天然最多一条的写入（每团队一行的配额账户，`team_id` 即唯一键）不需要额外幂等键——主键/唯一冲突本身就是屏障；此时重复创建用 `ON CONFLICT DO NOTHING` 兜底即可。配额账户「不存在」与「额度不足」都表现为 `RowsAffected == 0`，所以账户行的创建放在团队开通事务里完成，冻结路径无需处理「半初始化」。

## 5. 死锁：成因、预防、排查

**成因**：事务 T1 锁了行 A 再要行 B，T2 锁了行 B 再要行 A，互等。PostgreSQL 会自动检测并中止其中一个事务（对方收到错误）[6]；官方给的预防手段就是一句话：所有应用按一致顺序获取多对象锁 [6]。

**预防**：同一事务要锁多行时，按全局一致顺序（主键排序）依次加锁。范例二的划转正是先按 ID 排序再 `FOR UPDATE`（`backend/internal/repository/team_wallet.go:193-199`）[1]：A→B 与 B→A 两笔并发转账如果各按自己的顺序锁，就会互等死锁；排序后顺序统一，后来的要么排队要么等超时。

**排查（可运行）**：谁在等谁、等了多久，用 `pg_stat_activity` 配 `pg_blocking_pids()`——官方推荐用这个函数识别「等待进程被谁挡住」，而不是手写 `pg_locks` 自连接（那很难写对）[9]；`pg_locks` 里 `granted = false` 即正在等待锁的进程 [9]：

```sql
SELECT blocked.pid AS blocked_pid, blocked.query AS blocked_query,
       now() - blocked.xact_start AS xact_age,
       pg_blocking_pids(blocked.pid) AS blocked_by, blocker.query AS blocking_query
FROM pg_stat_activity AS blocked
LEFT JOIN pg_stat_activity AS blocker ON blocker.pid = ANY (pg_blocking_pids(blocked.pid))
WHERE blocked.datname = current_database()
  AND cardinality(pg_blocking_pids(blocked.pid)) > 0;
```

`blocking_query` 通常是最后一条执行的语句，但**持锁的元凶是整个未提交事务**——看到 blocker 在 idle，要去应用代码里找它的 open transaction。锁等待的进一步排查（pg_locks 明细、连接池视角）见 `references/sql/db-performance-tuning.md`。

**与死锁/序列化失败共存**：死锁被中止的、以及 REPEATABLE READ/SERIALIZABLE 下「could not serialize access」的事务都要按普通失败重试整个事务 [7]；序列化失败固定返回 SQLSTATE 40001 [7]。判断：交互路径可以给会话设置较短的 `lock_timeout`，让「等锁太久」尽快失败并重试，而不是把用户请求挂死；批处理路径反而要放宽。

**判断**：锁排序是应用层纪律，数据库不会替你做；代码评审时把「多处 FOR UPDATE 的顺序一致性」列为必查项。

## 6. 隔离级别与 MVCC

**常识底座**（详见 PostgreSQL 并发控制章节 [3] 与 MySQL 手册 [4]）：MVCC 让读写互不阻塞（读快照、写加锁）；PostgreSQL 默认 READ COMMITTED，MySQL InnoDB 默认 REPEATABLE READ。

**READ COMMITTED 的行为要知道一件事**：同事务内每条语句取新快照；并发更新同一行时，后到的 UPDATE 会等前一个事务结束，再在新版本行上重新求值 WHERE 条件 [7]——这既是条件更新在默认级别下「天然防丢失更新」的原因，也是「一个事务里两次 SELECT 看到不同结果」的来源，别把它当 bug 修。

**判断：默认隔离级别不消除两类问题**——(1) 丢失更新（两个读-改-写互相覆盖），MVCC 快照读帮不了你；(2) 业务约束违反（余额为负）。两者的解法都不是调隔离级别，而是第 2 节的三件套（条件更新、行锁、锁内重校验）或第 3 节的乐观锁。把隔离级别调到 SERIALIZABLE 是最后手段：它用 SSI（可串行化快照隔离）实现 [7]，代价是大面积串行化冲突与全事务重试 [7]。

**何时不该这么做：** 判断：不要「因为怕并发」就把所有事务升到最高隔离级别。先写条件更新，再看是否真有反例。

## 7. 任务抢占与租约 fencing

**问题**：后台 worker 领取任务执行时，worker 崩溃后任务被其他实例接管；旧 worker 复活后迟到地写入进度/结果，就会污染接管者的执行（重复扣费、重复通知）。

**做法**：任务表自带租约列 `lease_owner/lease_expires_at`，领取用条件更新 + `FOR UPDATE SKIP LOCKED`（`backend/internal/repository/repository_tasks.go:60-108`、`backend/internal/repository/resource_offload.go:33`）[1]；仓储层统一给所有「执行中」写入追加 `lease_owner = ? AND lease_expires_at > now` 条件，旧 worker 的迟到写入因 `RowsAffected != 1` 直接失败（`backend/internal/repository/repository_tasks.go:197-203,216-261`，包注释 1-4 行）[1]。这是 fencing token 思想：语义是「持锁者才能写」，而不是乐观锁的「内容没变才能写」。

**SKIP LOCKED 的语义**：官方 SELECT 文档原话——「any selected rows that cannot be immediately locked are skipped」；文档同时说明它提供不一致的视图、不适合通用用途，但适合「多消费者访问队列型表」[8]。`NOWAIT` 则是立即报错而不是等待 [8]。

**贯穿示例：领取生成任务**（AI 写作工作台，多 worker 并发安全）：

```go
func (r *Repo) ClaimQueuedTask(ctx context.Context, worker string, ttl time.Duration) (*model.GenerationTask, error) {
    var picked *model.GenerationTask
    err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
        var task model.GenerationTask
        err := tx.Clauses(clause.Locking{Strength: "UPDATE", Options: "SKIP LOCKED"}).
            Where("status = ? AND run_after <= now()", StatusQueued).
            Order("id").First(&task).Error
        if err != nil {
            return err // ErrRecordNotFound = 没有可领任务
        }
        res := tx.Model(&task).Updates(map[string]any{
            "status": StatusRunning, "lease_owner": worker,
            "lease_expires_at": time.Now().Add(ttl),
        })
        if res.Error != nil { return res.Error }
        picked = &task
        return nil
    })
    if errors.Is(err, gorm.ErrRecordNotFound) { return nil, nil } // 无任务不是错误
    return picked, err
}
```

SKIP LOCKED 让 N 个 worker 同抢一个队列表时互不等待、各自拿到不同的行 [8]；锁在事务提交后释放，所以「锁定 + 改状态 + 写租约」必须是同一个短事务。

**配套坑**：续租的 context 故意不继承执行超时（`context.WithoutCancel`，`backend/internal/app/task_worker.go:422-429`）[1]——父 context 到点取消会误判租约失效，导致任务被其他 worker 重跑（项目实测过「一次上游调用被重跑成三次」）[1]。并发槽位租约用 Redis ZSET（score=过期时间）实现崩溃自动释放，但「数据库仍是任务与账本的事实源」，Redis 只做协调（`backend/internal/platform/coordination.go:78-85`，文档 `docs/content/docs/backend/task-runtime-stability.mdx:66-72`）[1]。

**Java 对照**：ShedLock / Quartz JDBC JobStore 同族；fencing 与 JPA `@Version` 互补而非替代。任务队列租约的完整设计（重试、退避、毒丸处理）见 `references/scenarios/task-queue.md`。

## 8. 迁移账本（schema_migrations）

**为什么不用 ORM 的 AutoMigrate 一把梭**：AutoMigrate 只做增量加列建表，做不了安全的数据回填与约束变更；多实例同时启动还会重复执行。参照项目用 Flyway 风格的版本账本（Java 对照：`flyway_schema_history`）[1]：

- 账本表 `schema_migrations`：`Version`（主键）、`Name`、`Checksum`、`AppliedAt`（`backend/internal/database/migrations.go:48-55`）；当前版本常量 `CurrentSchemaVersion = 120`（`backend/internal/database/migrations.go:16`）[1]。
- 每个迁移是 `{version, name, checksum, apply}` 结构，集中在切片里按版本顺序执行（61-66 行起）；checksum 是手写的语义校验常量，启动时与账本记录比对，不一致直接拒绝启动（`backend/internal/database/migrations.go:18-36,1585-1593`）[1]。
- 迁移执行：单事务包裹；PostgreSQL 先取 advisory lock（`pg_advisory_xact_lock`），多实例并发迁移只有一人执行（`backend/internal/database/migrations.go:1380-1444,1382-1386`）[1]。
- **advisory lock 为什么选事务级**：`pg_advisory_xact_lock` 在事务结束时自动释放、没有手动解锁一说；`pg_advisory_lock` 是会话级的，必须手动 unlock，忘了解锁就死锁整个迁移流程 [10]。迁移函数里用它就是「取锁 → 跑迁移 → COMMIT 时自动放锁」三步合一。
- **双向版本闸**：`RequireSchemaVersion` 既拦「数据库旧于程序」（要求先跑迁移），也拦「数据库新于程序」（拒绝旧程序连新库，`backend/internal/database/migrations.go:1595-1609`）[1]。判断：第二个方向很多 Java 项目缺失，回滚发布时最容易踩。
- 独立双账本：官方素材迁移走独立的 `yingce_schema_migrations` 账本，历史误入主账本的记录经校验后搬移（`backend/internal/database/migrations.go:57-59,1423-1441,1446-1520`）[1]。
- 运维入口：`cmd/migrate-schema` 提供 `up/status/verify/repair-*` 子命令；repair 类默认只检查、`--apply` 才执行，且强制显式数据目录，「拒绝使用默认数据库」（`backend/cmd/migrate-schema/main.go:26-28,79-89`）[1]。
- AutoMigrate 的正确位置：作为部分迁移的实现手段（建表/加列），被版本账本包住保证只执行一次（`backend/internal/database/migrations.go:80-96`）[1]。

## 9. SQLite 与 PostgreSQL 双方言适配

**策略**：方言差异尽量压到两端——连接层与个别原生 SQL，中间业务代码保持一份 [1]：

- 连接层选驱动与 DSN：SQLite 强制 `_busy_timeout=5000&_journal_mode=WAL&_foreign_keys=on&_synchronous=NORMAL`（WAL 允许读写并发，busy_timeout 等写锁）；连接池 SQLite 8/4、PostgreSQL 30/10——SQLite 单写者，池子大会放大 SQLITE_BUSY（`backend/internal/database/database.go:23-65`，DSN 在 35 行）[1]。
- 行锁降级：SQLite 无 `FOR UPDATE`，统一封装成「写一行抢写锁」的替代实现（`backend/internal/repository/account.go:23-28`；`backend/internal/repository/team.go` 加锁处有注释「SQLite ignores FOR UPDATE; acquire its writer lock」，54-60 行）[1]。
- 原生 SQL 按 `Dialect()` 分支替换聚合函数（如字节长度函数，`backend/internal/repository/repository.go:115-118`）[1]。
- 跨库搬家有专用工具：SQLite 只读打开 + 完整性检查 + 迁移覆盖检查，PostgreSQL 侧单事务建全量结构再逐表复制，任一步失败整体回滚（`backend/cmd/migrate-sqlite-postgres/main.go:40,51-70`）[1]——判断：DDL 进事务是 PostgreSQL 特性，这条「单事务建新库」的写法值得抄。

对贯穿示例的影响：`FreezeQuota`/`ClaimQueuedTask` 这类条件更新在 SQLite 下原样可用（单写者语义天然串行化）；只有显式 `FOR UPDATE` 的 `SettleTask` 需要按参照项目的方式做降级封装。

## 10. 何时不这么做（汇总）

- 判断：单机小工具用 SQLite 时，WAL + busy_timeout + 条件更新就够，行锁/租约那套可以先不上；但要保留「换成条件更新」的写法习惯，别写先读后写。
- 判断：迁移账本只有单一部署实例且无历史包袱时，Flyway/Liquibase 现成工具比自研账本省事；自研账本的价值在于与程序同进程启动、双向版本闸和领域化校验。
- 判断：通知/事件如果允许丢失（前端轮询兜底），事务内收集 + 提交后派发的轻量做法就够；不允许丢失才要真正的 Outbox 表 + 独立投递者。
- 判断：秒杀/抢购这类「先扣后付、高并发短临界区」的写路径有专门方案（预扣库存、削峰），不要拿本文的行锁直接硬扛峰值——见 `references/scenarios/seckill.md`。

## 来源

- [1] [oss] ddcat-ai/open-ai-canvas（MIT），commit `037b5833`：文中 `backend/**`、`docs/**` 路径:行号均基于该 commit 的代码与文档阅读。
- [2] [case] `ddcat-ai/open-ai-canvas`（MIT）的 Go 后端实现，commit `037b58332f972d37f3d37f5ac29c629d664079d4`：https://github.com/ddcat-ai/open-ai-canvas/tree/037b58332f972d37f3d37f5ac29c629d664079d4。
- [3] [doc] PostgreSQL 官方文档，Concurrency Control（MVCC）章节：https://www.postgresql.org/docs/current/mvcc.html
- [4] [doc] MySQL 8.0 Reference Manual：https://dev.mysql.com/doc/refman/8.0/en/
- [5] [doc] GORM 事务文档（函数式事务即本文 `repo.Transaction` 的用法）：https://gorm.io/docs/transactions.html
- [6] [doc] PostgreSQL 官方文档，Explicit Locking：https://www.postgresql.org/docs/current/explicit-locking.html —— 支撑行锁持有到事务结束、死锁自动检测与中止、「按一致顺序加锁」的官方预防建议。
- [7] [doc] PostgreSQL 官方文档，Transaction Isolation：https://www.postgresql.org/docs/current/transaction-iso.html —— 支撑默认 READ COMMITTED、UPDATE 重求值 WHERE、SERIALIZABLE 用 SSI、序列化失败需重试且 SQLSTATE 40001。
- [8] [doc] PostgreSQL 官方文档，SELECT（Locking Clause）：https://www.postgresql.org/docs/current/sql-select.html —— 支撑 SKIP LOCKED 跳过已锁行及其队列适用场景、NOWAIT 立即报错。
- [9] [doc] PostgreSQL 官方文档，pg_locks 视图：https://www.postgresql.org/docs/current/view-pg-locks.html —— 支撑 `granted = false` 表示等待锁、推荐 `pg_blocking_pids()` 识别阻塞关系。
- [10] [doc] PostgreSQL 官方文档，Advisory Lock Functions：https://www.postgresql.org/docs/current/functions-admin.html —— 支撑 `pg_advisory_xact_lock` 事务级自动释放与 `pg_advisory_lock` 会话级需手动解锁。
- [11] [doc] Go 数据库访问：Executing transactions：https://go.dev/doc/database/execute-transactions —— 支撑 BeginTx + defer Rollback 模式与 context 对事务操作的作用。
- [12] [doc] GORM 高级查询文档（Locking）：https://gorm.io/docs/advanced_query.html —— 支撑 `clause.Locking{Strength: "UPDATE", Options: ...}` 生成 FOR UPDATE / NOWAIT 与 SKIP LOCKED 语义。
- [13] [doc] GORM 更新文档：https://gorm.io/docs/update.html —— 支撑 `gorm.Expr` 原子表达式更新、map 更新避免零值跳过、`RowsAffected` 判据。
