# 分布式锁：先分清「重复干活」和「坏数据」，正确性要靠下游兜底

> 解决什么问题：多实例进程竞争同一外部资源时的跨进程互斥——选哪种锁、Redis 锁怎么写才真正互斥、租约过期后怎么兜底。
> 何时读：给定时任务、聚合点或扣减类临界区加跨进程互斥；评审 AI 生成的 Redis 锁代码；排查「锁没生效」事故；准备 Redlock、看门狗类面试题。
> 核对时的版本：Redis 官方文档（Distributed Locks 模式页、SET 与 DELEX 命令页、Cluster 规范、INFO 命令页，DELEX 自 8.4.0）、Redisson Reference Guide 与 redisson master 源码（a7024c9）、ShedLock master（66c5b8d）、BullMQ master（dd6439c）、PostgreSQL current（advisory locks）、ZooKeeper 3.8 recipes、etcd v3.5 API 文档。
> 状态：定稿

## 1. 先判断：用不用，用哪种

**先回答「锁失效会怎样」**，只有两类 [5]：

- **效率锁**：失效只是重复算一遍（重复回源、重复发一次报表）。单实例 Redis `SET NX PX` 就够，不必上 Redlock。
- **正确性锁**：失效直接坏数据（双扣款、超卖、退款超限）。任何基于租约的锁都有「客户端以为自己还持锁」的窗口，进程暂停、网络延迟、时钟跳变都能撕开它 [5]。正确性要交给数据库约束或 fencing token，锁本身不承担。

**不该用分布式锁的时候**：

| 想挡的事 | 用什么代替 |
| --- | --- |
| 资源都在同一个库里（创建去重、扣减守卫） | 唯一约束、条件更新、行锁。jeepay 的退款守卫、open-ai-canvas 的任务领取都没有引 Redis 锁 [18][19] |
| 同库跨行资源串行化 | `pg_advisory_xact_lock`，事务结束自动释放 [13] |
| 防重复提交、回调只执行一次 | 幂等键加唯一约束，见 `references/sql/idempotent-writes-and-upsert.md`。锁挡不住互斥窗口外的重放 |
| 定时任务防重 | ShedLock 或任务表租约字段，不必手写锁 [9] |
| 单实例部署 | 进程内锁。多实例下 `synchronized` 是几个互不相干的锁 [14] |
| 为了「看起来分布式」给小工具引入 Redis 或 ZooKeeper | 通常得不偿失 [14] |

**锁放哪、怎么选**：

| 方案 | 什么时候选 | 弱点 |
| --- | --- | --- |
| Redis 单实例 `SET NX PX` 加比对释放 | 效率锁、短临界区 | 租约过期即可能双持；过期按墙钟算，时钟跳变会让两个进程同时持锁 [1]；主从切换会丢锁，因为复制是异步的 [1] |
| Redisson `RLock` | Java 生态的默认选择 | 同为单实例语义；默认开启副本同步检查，降低切换时丢锁的概率 [7] |
| Redlock | 一般不选 | 安全性有争议 [5][6]；Redisson 已弃用这个实现 [7] |
| ZooKeeper、etcd | 正确性锁，且已有这类集群 | 进程暂停导致 session 或 lease 过期时同样双持 [14]；自带单调 token（zxid、revision）[5][12]；ZooKeeper 的加锁协议见官方 recipes [11] |
| 数据库行锁、咨询锁、唯一约束 | 资源在同一个库里 | 锁等待、长事务 |

判断：正确性优先回到数据库约束；确实需要跨资源互斥时用共识存储，或者用 Redisson `RFencedLock` 配一个能校验 token 的下游 [7]。

## 2. AI 最常写错的

| 错写 | 改成 | 为什么 |
| --- | --- | --- |
| `setIfAbsent(key)` 之后再 `expire(key, ttl)` | `setIfAbsent(key, token, ttl)` 一条命令 | 两步之间崩溃会留下永久锁；`SET` 自 2.6.12 起能在一条命令里带 `NX` 和 `PX` [3] |
| 释放时直接 `DEL` | `DELEX key IFEQ token`（Redis 8.4 起）[2]，低版本用 Lua 比对再删 [1]；返回 0 要按「失去锁」告警 | 锁过期后可能已经易主，`DEL` 删掉的是别人的锁 |
| value 写死成 `"1"` | 每次加锁生成唯一 token | 所有客户端的「校验相等」都会通过 [1] |
| 拿到锁直接干活 | 进临界区后重读业务状态再决定 | 等锁期间状态可能已经变了；ruoyi-vue-pro 的钱包创建就是锁内再查一次 [17] |
| 锁 TTL 3 秒，业务要跑 5 秒 | 不传 leaseTime 交给看门狗；或者把 leaseTime 配成业务 P99 的 2 到 3 倍并压测 | TTL 短于业务耗时时，两个实例同时在临界区里 |
| 先释放锁，后提交事务 | 先提交事务再释放锁；ruoyi-vue-pro 另开 `REQUIRES_NEW` 事务，注释写明「在释放锁之前提交」[17] | 下一个进临界区的客户端读不到上一步的写入 |
| `lock.lock(10, SECONDS)` 之后以为会自动续期 | 要么不传 leaseTime，要么配足 leaseTime，并在 unlock 前判断 `isHeldByCurrentThread()` [17] | 传了 leaseTime，看门狗就不工作 [8] |
| 拿不到锁就 `while (true)` 重试，或者吞掉失败直接返回成功 | 有限等待加随机退避；定时任务拿不到就跳过本轮，交互请求返回「处理中」 | 没有失败出口，线程池会被占满 |
| 临界区里包着慢的外部 RPC | 移出临界区；必须持锁调用时用可续租的锁，续租间隔小于租约的一半（dify 的刷新锁 [16]） | 临界区的长度跟着外部延迟走，租约到期就双持 |
| 用锁保证「回调只执行一次」 | 唯一索引加幂等记录兜底 | 锁是互斥原语，不是去重原语 |
| 把多把锁的比对删除写进一个 Lua，线上报 `CROSSSLOT` | key 用 hash tag（`{agg:1001}:lock`），或者拆成多次调用 [4] | Cluster 要求多 key 操作落在同一个 slot |
| 续租请求复用业务的超时 context | 续租单独用一份不继承取消的 context，再给它自己的超时（Go 的 `context.WithoutCancel`）[19] | 业务 context 到点取消，会被误判成租约失效，任务被别的 worker 重跑 |
| 用 `DELEX IFEQ` 释放 Redisson 的锁 | 用 `unlock()` | 带条件的 `DELEX` 要求 key 是 string 类型，Redisson 的锁是 hash，会报错 [2] |

## 3. 容易记错或过时的事实

- **Redisson 的看门狗只在没传 leaseTime 时工作**：租期默认 30 秒，每隔三分之一（10 秒）续一次 [7][8]。
- **Redisson 已弃用 RedLock**：理由是安全性有争议、还要维护多个独立实例。替代做法是 `RLock` 加副本同步检查；需要 fencing token 时用 `RFencedLock`，它每次加锁返回一个单调递增的 token [7]。
- **副本同步检查默认开启**：`checkLockSyncedSlaves` 默认 true，`slavesSyncTimeout` 默认 1000 毫秒。副本没有在超时内确认，Redisson 会释放锁并让这次加锁失败 [7][8]。
- **Redisson 的可重入边界是同一 JVM 的同一线程**（hash 的 field 是 `uuid:threadId`），不等于业务身份可重入 [8][14]。
- **Redisson 续期失败**打的是错误日志 `Can't update locks ... expiration` [8]。
- **ShedLock**：`lockAtMostFor` 是持锁进程崩溃时的兜底，要远大于正常耗时；`lockAtLeastFor` 用来盖住节点间的时钟差；同一把锁下别的任务不会被阻塞，而是直接跳过 [9]。
- **ShedLock 的 Redis provider** 关掉 `safeUpdate` 之后，解锁是直接删 key，会误删别人的锁 [9]。
- **Antirez 的反驳**：能校验 token 排序的下游本身就是线性一致的存储，可以直接给它发自增 ID，这时锁的互斥价值退居其次 [6]。

## 4. 落地骨架

骨架摘自用 JDK 21 对着 spring-data-redis 3.5.4 与 redisson 4.2.0 编译通过的完整类 [21]，没有连接 Redis 运行；Lua、SQL 与注解片段未实跑。

**原生命令**（效率锁）：加锁用 `SET key token NX PX <租期>`，返回 `OK` 才算拿到。

```lua
-- 释放：值相等才删
if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end
-- 续期：值相等才续
if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("pexpire", KEYS[1], ARGV[2]) else return 0 end
```

两个脚本的返回值都是 1 或 0；返回 0 一律按「失去锁」处理，不能重试删除。

**Redisson**（Java）：

```java
boolean ok = lock.tryLock(3, 30, TimeUnit.SECONDS);   // 等 3 秒、租 30 秒；tryLock 会抛 InterruptedException
try {
    if (!ok) throw new BusyException();
    doBusiness();                                      // 业务写入与事务提交都在锁内完成
} finally {
    if (lock.isHeldByCurrentThread()) lock.unlock();   // 业务超过 leaseTime 时锁已经自动释放
}
```

需要自动续期就不传 leaseTime，直接 `lock.lock()`。业务耗时不固定又必须持锁时，用「租约加续租线程」：dify 的凭据刷新锁是租约 60 秒、每 20 秒续租一次、续租失败就置 lost 标志让业务感知 [16]。

**fencing token**（正确性锁，PostgreSQL）：

```sql
CREATE TABLE fence_counter (scope text PRIMARY KEY, v bigint NOT NULL DEFAULT 0);
INSERT INTO fence_counter (scope, v) VALUES ('pay_order', 0);   -- 每个 scope 先插一行，否则下面取不到值
UPDATE fence_counter SET v = v + 1 WHERE scope = 'pay_order' RETURNING v;

ALTER TABLE pay_order ADD COLUMN fencing_token bigint NOT NULL DEFAULT 0;
UPDATE pay_order SET status = :status, fencing_token = :token
 WHERE id = :id AND :token > fencing_token;   -- 影响行数是 0，说明这次写入被挡掉了
```

下游只接受比它见过的最大 token 更大的写入 [5]。这套校验所在的库本身要线性一致 [6]。

**定时任务**：ShedLock 的注解落在定时方法上。

```java
@EnableSchedulerLock(defaultLockAtMostFor = "10m")
@SchedulerLock(name = "daily-report", lockAtMostFor = "30m", lockAtLeastFor = "5m")
```

**任务表租约**（PostgreSQL）：能领的只有排队中的任务和租约已过期的任务。

```sql
UPDATE task SET status = 'running', lease_owner = :worker, lease_expires_at = now() + interval '45 seconds'
 WHERE id = (SELECT id FROM task
              WHERE (status = 'queued' OR (status = 'running' AND lease_expires_at <= now()))
                AND (next_poll_at IS NULL OR next_poll_at <= now())
              ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED)
   AND (status = 'queued' OR (status = 'running' AND lease_expires_at <= now()));

UPDATE task SET lease_expires_at = now() + interval '45 seconds'
 WHERE id = :id AND lease_owner = :worker AND status = 'running' AND lease_expires_at > now();
```

续租要同时带「持有者」和「租约未过期」两个条件。只带 `lease_owner` 时，租约过期后只要还没人接手，旧 worker 的迟到写仍然能成功 [19]。

## 5. 怎么验证

以下命令未实跑（本机没有 Redis 实例），语义依据官方文档 [1][2][3]。

```bash
# 终端 A
SET lock:demo token-a NX PX 5000      # OK
PTTL lock:demo                        # 约 5000，随时间递减
# 终端 B，5 秒内执行，应被互斥
SET lock:demo token-b NX PX 5000      # (nil)
```

- **复现双持**：终端 A `SET lock:demo a NX PX 2000` 后停住，模拟进程暂停；2 秒后终端 B `SET lock:demo b NX PX 5000` 返回 `OK`。A 恢复后 `DELEX lock:demo IFEQ a` 返回 0，说明锁已经不属于 A。
- **并发计数**：写一个端点，每次请求「拿锁、读计数、加一写回、释放」，用 `ab -n 1000 -c 50` 压完，断言计数恰好是 1000。去掉锁，或者把 TTL 调到小于请求耗时，能看到计数偏小。
- **查重复数据**：`SELECT 业务键, count(*) FROM t GROUP BY 业务键 HAVING count(*) > 1`。
- **该监控的指标**：加锁失败率与等待时长；释放和续期返回 0 的次数；Redisson 的 `Can't update locks ... expiration` [8]；主从延迟，看 `INFO replication` 里 master 的 `master_repl_offset` 减去副本的 `slave_repl_offset` [20]；`PTTL` 返回 -1 的锁 key，那是两步写留下的永久锁。

## 6. 线上事故速查

| 现象 | 常见根因 | 先做什么 |
| --- | --- | --- |
| 正确性场景偶发双写（重复扣款、超卖） | 把效率锁当正确性锁用，租约过期加上进程暂停 [5] | 查下游有没有唯一约束或 token 校验；复盘时先问「锁失效的后果是什么」 |
| 误删别人的锁之后连锁放大 | 释放时不比对持有者，比对失败也没有告警 | 改成比对再删，给比对失败加计数监控（litellm 的 Lua 注释写了同一个顾虑 [15]） |
| 主从切换后互斥失效 | 复制是异步的，锁写入没有到新主 [1] | 效率锁接受偶发双持并让业务幂等；正确性锁换共识存储或加 fencing [7] |
| 持锁调用慢 RPC，租约到期后双持 | 临界区的长度跟着外部延迟走 | 把外部调用移出临界区，或者改用可续租的锁 [16] |
| 定时任务多实例后重复执行，或者偶尔跳过一轮 | `lockAtMostFor` 比任务耗时短，或者节点间有时钟差 [9] | 调大 `lockAtMostFor`，用 `lockAtLeastFor` 盖住时钟差，业务侧再做幂等兜底 |

## 7. 真实项目怎么做


| 项目 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| ShedLock | `providers/redis/shedlock-support-redis/src/main/java/net/javacrumbs/shedlock/provider/redis/support/InternalRedisLockProvider.java:47-61,72-83,104-114` | 加锁 `SET NX PX`；解锁与续期用比对 value 的 Lua（`delLuaScript`、`updLuaScript`） | 框架级样板：value 是「时间@主机:UUID」保证每次加锁唯一；照搬前确认 `safeUpdate` 开着——关掉时 `deleteLock` 直接删 key，会误删别人的锁 |
| ruoyi-vue-pro | `yudao-module-pay/src/main/java/cn/iocoder/yudao/module/pay/dal/redis/wallet/PayWalletLockRedisDAO.java:24-36` | 钱包操作统一 `getLock` + `lock(120s)` + finally `unlock()` | 按业务 ID 粒度加锁、显式传 leaseTime 不依赖看门狗；锁内调 DB 更新，模板代码可直接抄 |
| ruoyi-vue-pro | `yudao-module-im/src/main/java/cn/iocoder/yudao/module/im/dal/redis/rtc/ImRtcCallLockRedisDAO.java:31-35,62-77` | `tryLock(5s, 30s)`：拿不到抛「通话忙」；unlock 前 `isHeldByCurrentThread()` 判断 | 注释写明「业务超过 leaseTime 时锁已自动释放，不再抛 IllegalMonitorStateException」——把 leaseTime 当业务最坏耗时的兜底来配 |
| litellm | `litellm/proxy/db/db_transaction_queue/pod_lock_manager.py:37-42,86-94,134-135` | cron 任务锁：`SET NX EX`（value 用 pod_id）+ compare-and-delete Lua | 注释明说 Lua 是防 TOCTOU 下旧 owner 删掉新 owner 的锁；value 存 pod_id 便于排查是谁持有；默认 TTL 60s，长任务显式传 ttl |
| bullmq | `src/commands/releaseLock-1.lua:15-19`、`src/commands/extendLocks-1.lua:31-45` | job 锁 `GET == token` 才 `DEL`；批量续期逐个比对 token [10] | 框架把「续期失败/锁易主」显式建模成 stalled 集合并移回队列——锁失效要有可恢复路径，不能只有静默失败 |
| dify | `api/services/credentials/redis_refresh_lock.py:17-19,42-74` | OAuth 凭据刷新租约：租约 60s、等待 30s、每 20s 续租；续租失败置 lost 标志给业务感知 | 三参数对齐：续租间隔小于租约一半；finally 停线程、join、释放——可续租锁的完整生命周期模板 |
| jeepay | `jeepay-service/src/main/java/com/jeequan/jeepay/service/mapper/PayOrderMapper.xml:86-96` | 退款金额累加不用分布式锁，一条守卫条件 UPDATE：`WHERE state = 2 AND refund_amount + 本次 <= amount AND refund_state IN (0,1)` | 条件不满足影响行数为 0，并发/重复退款天然被数据库拒掉——正确性场景优先让数据库仲裁 |
| open-ai-canvas | `backend/internal/repository/repository_tasks.go:60-108` | 任务领取：PostgreSQL 用 `FOR UPDATE SKIP LOCKED` 锁行领取，SQLite 用带同样 status/租约条件的 UPDATE 并检查 `RowsAffected` | 注释写明「任务领取以数据库租约为真相」；没引入 Redis 锁，把互斥交给行锁与条件更新 |
| open-ai-canvas | `backend/internal/app/task_worker.go:126,149-162,422-429` | 任务租约 45 秒、每 15 秒续一次；续租 context 用 `WithoutCancel` 不继承执行超时 | 注释记录实测教训：父 context 到点取消会把续租请求误判成租约失效，任务被其它 worker 重跑——「实测一次上游调用被重跑成三次」 |

## 面试追问

- Redlock 之争双方论点，生产怎么选？→ Kleppmann：安全性依赖半同步时钟假设，又没有 fencing 设施，对效率锁太重、对正确性锁不够安全；Antirez：能校验 token 的存储本身就是线性一致的。生产先分效率锁和正确性锁，正确性回到数据库约束或共识存储 [5][6][7]
- Redisson 看门狗什么时候失效？→ 传了 leaseTime 就不续期；默认 30 秒租期、每 10 秒续一次 [7][8]
- 可重入的边界在哪？→ 同一 JVM 的同一线程，hash 的 field 是 `uuid:threadId` [8][14]

## 来源

- [1] [doc] Redis 官方文档 — Distributed Locks with Redis（模式页）。`SET NX PX` 写法与随机值要求、比对再删的 Lua、Redlock 步骤与一致性免责声明（含 Kleppmann/Antirez 链接、fencing 建议、非单调时钟警告）。https://redis.io/docs/latest/develop/clients/patterns/distributed-locks/
- [2] [doc] Redis 官方文档 — DELEX 命令。条件删除语义（IFEQ/IFNE/IFDEQ/IFDNE）、Available since: Redis Open Source 8.4.0。https://redis.io/docs/latest/commands/delex/
- [3] [doc] Redis 官方文档 — SET 命令。NX/XX 与 EX/PX 选项自 2.6.12、GET 自 6.2.0、返回值语义。https://redis.io/docs/latest/commands/set/
- [4] [doc] Redis 官方文档 — Redis Cluster specification。hash tags（`{...}` 内才参与 slot 计算）与多 key 操作需同一 slot。https://redis.io/docs/latest/operate/oss_and_stack/reference/cluster-spec/
- [5] [doc] Martin Kleppmann — How to do distributed locking（2016-02-08）。效率/正确性二分、GC 暂停与 HBase 案例、「写回前检查锁过期」无效、fencing token 定义与 ZooKeeper zxid、Redlock 无 token 设施与结论。https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html
- [6] [doc] Salvatore Sanfilippo（Antirez）— Is Redlock safe?（2016-02）。半同步系统模型、随机 token + check-and-set、fencing 依赖线性一致存储的反驳。http://antirez.com/news/101
- [7] [doc] Redisson Reference Guide — Locks and synchronizers。锁类型对比表、看门狗与 `lockWatchdogTimeout`、`checkLockSyncedSlaves`/`slavesSyncTimeout` 默认值、副本同步检查、`RFencedLock` 单调 token、RedLock 对象 deprecated 声明。https://redisson.pro/docs/data-and-services/locks-and-synchronizers
- [8] [oss] redisson/redisson，Apache-2.0，commit `a7024c9`。`redisson/src/main/java/org/redisson/RedissonLock.java`（`:62` internalLockLeaseTime=watchdog、`:275-285` 加锁 Lua、`:424-445` 解锁 Lua）、`redisson/src/main/java/org/redisson/renewal/LockTask.java:79-93`（续期 Lua）、`redisson/src/main/java/org/redisson/renewal/RenewalTask.java:269`（续期失败的错误日志）、`redisson/src/main/java/org/redisson/config/Config.java:82,88,90,663-688`（默认 30s、`checkLockSyncedSlaves` 与 `slavesSyncTimeout` 默认值、javadoc）。https://github.com/redisson/redisson
- [9] [oss] lukas-krecan/ShedLock，Apache-2.0，commit `66c5b8d`。`README.md:96-150,412`（lockAtMostFor/lockAtLeastFor 语义）、`spring/shedlock-spring/src/main/java/net/javacrumbs/shedlock/spring/annotation/SchedulerLock.java:20-51`、`providers/redis/shedlock-support-redis/src/main/java/net/javacrumbs/shedlock/provider/redis/support/InternalRedisLockProvider.java:47-61,72-83,104-114,130-143,159-161`。https://github.com/lukas-krecan/ShedLock
- [10] [oss] taskforcesh/bullmq，MIT，commit `dd6439c`。`src/commands/releaseLock-1.lua:15-19`、`src/commands/extendLocks-1.lua:31-45`、`src/classes/lock-manager.ts:96-127`（每 lockRenewTime/2 检查、剩余寿命不足一半才续）。https://github.com/taskforcesh/bullmq
- [11] [doc] Apache ZooKeeper 3.8 — ZooKeeper Recipes and Solutions（Locks 一节）。临时顺序节点加锁协议、watch 前一节点避免 herd、解锁即删节点。https://zookeeper.apache.org/doc/r3.8.4/recipes.html
- [12] [doc] etcd 官方文档 — etcd API（v3.5）。Lease 检测客户端存活、lease 过期删除挂接的 key、Txn 的 Compare 条件事务、ResponseHeader 的 revision。https://etcd.io/docs/v3.5/learning/api/
- [13] [doc] PostgreSQL 官方文档 — Explicit Locking（13.3.5 Advisory Locks）。session 级与事务级咨询锁的区别：事务级在事务结束自动释放、无显式解锁。https://www.postgresql.org/docs/current/explicit-locking.html
- [14] [oss] Snailclimb/JavaGuide，Apache-2.0，commit `2396368`。`docs/distributed-system/distributed-lock.md`（本地锁管不住多实例、数据库优先、锁要覆盖完整临界区）、`docs/distributed-system/distributed-lock-implementations.md`（SETNX+EXPIRE 两步问题、看门狗 30s/10s、可重入边界、ZK session 过期同样双持、Redlock 时钟假设）。https://github.com/Snailclimb/JavaGuide
- [15] [oss] BerriAI/litellm，MIT（`litellm/enterprise/` 目录另行授权），commit `8a9378c`。`litellm/proxy/db/db_transaction_queue/pod_lock_manager.py:37-42,86-94,134-135`（compare-and-delete Lua 及其防 TOCTOU 的注释、SET NX EX）。https://github.com/BerriAI/litellm
- [16] [oss] langgenius/dify，Apache-2.0 修改版（附加条件，见仓库 LICENSE），commit `c352bd2`。`api/services/credentials/redis_refresh_lock.py:17-19,42-74`（租约/等待/续租三参数与 lost 标志）。https://github.com/langgenius/dify
- [17] [oss] YunaiV/ruoyi-vue-pro，MIT，commit `5fdb85d`。`yudao-module-pay/src/main/java/cn/iocoder/yudao/module/pay/dal/redis/wallet/PayWalletLockRedisDAO.java:24-36`、`yudao-module-im/src/main/java/cn/iocoder/yudao/module/im/dal/redis/rtc/ImRtcCallLockRedisDAO.java:31-35,62-77`、`yudao-module-pay/src/main/java/cn/iocoder/yudao/module/pay/service/wallet/PayWalletServiceImpl.java:47,66-90`（120 秒 leaseTime、双重检查锁、新事务在释放锁前提交）。https://github.com/YunaiV/ruoyi-vue-pro
- [18] [oss] jeequan/jeepay，LGPL-3.0，commit `e1ac908`。`jeepay-service/src/main/java/com/jeequan/jeepay/service/mapper/PayOrderMapper.xml:86-96`（退款守卫条件 UPDATE）。https://github.com/jeequan/jeepay
- [19] [oss] ddcat-ai/open-ai-canvas，MIT，commit `037b5833`。`backend/internal/repository/repository_tasks.go:60-108,110-120`（任务领取租约、带持有者与未过期条件的续租）、`backend/internal/app/task_worker.go:126,149-162,422-429`（45s 租约 + 15s 续租 + WithoutCancel 注释）。https://github.com/ddcat-ai/open-ai-canvas
- [20] [doc] Redis 官方文档 — INFO 命令。replication 一节的字段：`master_repl_offset`、副本侧的 `slave_repl_offset`、`slaveXXX` 行的 offset 与 lag。https://redis.io/docs/latest/commands/info/
- [21] [exp] 用本机 JDK 21.0.11 对着 Maven 缓存里的 spring-data-redis 3.5.4 与 redisson 4.2.0 的 jar 编译第 4 节 Redisson 骨架与原生命令写法所在的两个完整类，均编译通过；只做了编译，没有连接 Redis 运行。

## 延伸阅读

- 书《数据密集型应用系统设计》（Martin Kleppmann），第 8 章容错与分布式系统模型
- 专栏《分布式技术原理与算法解析》（聂鹏程）
- JavaGuide《分布式锁实现方案详解》（Apache-2.0）
