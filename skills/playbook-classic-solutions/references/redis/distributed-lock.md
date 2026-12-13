# 分布式锁：先分清「重复干活」和「坏数据」，正确性要靠下游兜底

> 解决什么问题：多实例进程竞争同一外部资源时的跨进程互斥——选哪种锁、Redis 锁怎么写才真正互斥、租约过期后怎么兜底。
> 何时读：给定时任务、聚合点或扣减类临界区加跨进程互斥；评审 AI 生成的 Redis 锁代码；排查「锁没生效」事故；准备 Redlock、看门狗类面试题。
> 核对时的版本：Redis 官方文档（Distributed Locks 模式页、SET 与 DELEX 命令页、Cluster 规范、Programmability，DELEX 自 8.4.0）、Redisson Reference Guide 与 redisson master 源码（a7024c9）、ShedLock master（66c5b8d）、BullMQ master（dd6439c）、PostgreSQL current（advisory locks）、ZooKeeper 3.8 recipes、etcd v3.5 API 文档。
> 状态：定稿

## 1. 先判断规模

- **判断：先回答「锁失效会怎样」，再谈方案。** 锁只有两类用途 [6]：
  - **效率锁**：失效只是重复算一遍（重复回源、重复发一次报表），代价是钱和一点乱序。单实例 Redis `SET NX PX` 就够，不必上 Redlock [1][6]。
  - **正确性锁**：失效直接坏数据（双扣款、超卖、退款超限）。任何基于租约的锁都存在「客户端以为自己还持锁」的窗口——进程 GC、网络延迟、时钟跳变都能撕开它；正确性场景必须配 fencing token 或让数据库约束兜底 [6]。
- **威胁模型防谁**：防 GC/进程暂停把持锁时间拉长（HBase 历史上真实发生过 [6]）；防误删别人的锁；防 Redis 主从切换丢锁（异步复制 [1]）；防拿不到锁时无限等待拖垮上游。
- **量级分界（判断）**：资源都在同一个库里时，数据库自身手段（条件更新、唯一约束、行锁、咨询锁）最便宜也最可靠，先考虑它们而不是任何外部锁；只有「多实例必须串行执行一段非 DB 逻辑」才需要外部锁。为一个小功能引入 ZooKeeper 这类新组件通常得不偿失 [16]。
- **不够时的替代做法**：创建去重用唯一约束；扣减守卫用条件更新；任务领取用租约字段 + `FOR UPDATE SKIP LOCKED`；跨行资源串行化用 `pg_advisory_xact_lock`（事务结束自动释放 [14]）。

## 2. 方案对比

| 方案 | 互斥保证 | 性能 | 运维复杂度 | 自带 fencing | 适用场景 |
| --- | --- | --- | --- | --- | --- |
| Redis 单实例 `SET NX PX` + 比对释放 | 弱：租约过期即可能双持；TTL 用墙钟，非单调 [1] | 最高 | 低（多半已有 Redis） | 无 | 效率锁、短临界区 |
| Redlock（N 个独立 master 多数派） | 依赖半同步时钟假设，安全性有争议 [6][7]；Redisson 已弃用其实现 [8] | 中：N 次往返 | 中：维护 N 个独立实例 | 无 | 一般不推荐；正确性场景直接看 fencing/共识 |
| Redisson `RLock`（看门狗 + 可重入 + pub/sub） | 弱-中：单实例语义；Redisson 默认开启副本同步检查收窄故障切换窗口 [8] | 高 | 低（Java 客户端即用） | `RFencedLock` 有 [8] | Java 生态默认选择 |
| ZooKeeper 临时顺序节点 | 强：session 失效自动删节点；但 session 因 GC 误判过期时同样双持 [16] | 较低：ZAB 写入 + watch | 中：要维护 ZK 集群 | zxid / znode version 可当 token [6] | 正确性锁、已有 ZK（加锁协议见官方 recipes [12]） |
| etcd Lease + Txn | 强：Raft 线性一致；lease 过期自动删 key [13] | 较低 | 中：K8s 生态常见 | revision 单调可做 token [13] | 正确性锁、云原生 |
| 数据库行锁 `FOR UPDATE` | 强：锁持有到事务提交 | 中：锁等待、长事务危险 | 低 | 不需要 | 同库资源互斥；写法见 `references/sql/locks-and-deadlocks.md` |
| 数据库咨询锁 `pg_advisory_xact_lock` | 强：事务级锁提交/回滚自动释放，无手动解锁 [14][15] | 中 | 低 | 不需要 | 同库跨行资源串行化 |
| 数据库唯一约束 / 条件更新 | 强：数据库就是仲裁者 | 高 | 低 | 数据库本身就是「校验者」 | 创建去重、扣减守卫（不是锁，但常替代锁） |
| 租约字段（任务表） | 强：条件更新 + `RowsAffected` 判定 | 高 | 低 | 携带 `lease_owner` 条件即近似 fencing | 任务领取类；写法见 4.5 节 |
| 进程内锁（synchronized / ReentrantLock） | 只约束本 JVM | 最高 | 零 | — | 单实例保护；多实例下互相不可见 [16] |

**怎么选**：

1. 数据库一层能仲裁的（唯一约束、条件更新、咨询锁），不引外部锁。
2. 效率锁：单实例 Redis，Java 直接用 Redisson `RLock`，别手写续期；定时任务用 ShedLock 或租约字段。
3. 正确性锁：优先数据库约束兜底；确需跨资源互斥时用共识存储（ZK/etcd），或 Redisson `RFencedLock` + 能校验 token 的下游，不要指望锁本身。

## 3. 原理

1. **加锁的原子性**：`SET resource_name my_random_value NX PX 30000` 在一条命令里完成「不存在才写 + 设 TTL」；`NX` 与 `EX`/`PX` 选项自 Redis 2.6.12 起可用 [3]。先 `SETNX` 再 `EXPIRE` 是两步，客户端在两步之间崩溃就留下没有 TTL 的永久锁 [16]。
2. **value 必须唯一，释放要「比对再删」**：官方建议 value 是 20 字节随机值，每个客户端、每次请求都不同 [1]。释放不能直接 `DEL`——锁可能早已过期并被别人持有；比对与删除必须原子：Redis 8.4 起用 `DELEX key IFEQ value`（条件删除，`IFEQ` 表示仅当值相等才删，值不等返回 0）[2]；更早版本用 Lua `GET == ARGV[1]` 才 `DEL` [1]。带条件删除时 key 必须是 string 类型，类型不对会报错——Redisson 的锁是 hash，不能拿 `DELEX IFEQ` 去释放它 [2]。
3. **脚本原子性**：Lua/脚本执行期间 Redis 阻塞所有其他客户端，效果要么全发生要么没发生——这是「比对 + 删除」「校验 + 续期」放进一个脚本的依据 [4]。
4. **续期（看门狗）**：Redisson 不传 `leaseTime` 时，锁的租期等于 `lockWatchdogTimeout`（默认 30000ms，`RedissonLock.java:62` 初始化为该值）[9]；看门狗每「该间隔的三分之一」（默认 10 秒）把 TTL 续回 30 秒，让业务没做完的锁不会中途过期；客户端崩溃后看门狗随之消失，锁至多再过 30 秒自动释放 [8][9]。**一旦显式传了 `leaseTime`，看门狗完全不工作**——javadoc 原话：该参数只在未传 leaseTime 获得锁时使用 [9]。
5. **可重入**：Redisson 的锁是一个 Redis hash，field 是 `uuid:threadId`：加锁 Lua 里 `hincrby` 计数 + `pexpire` 原子完成（`RedissonLock.java:275-285`）[9]；解锁 Lua 先 `hexists` 校验持锁者，计数减到 0 才 `del` 并通过 pub/sub 唤醒等待者（`RedissonLock.java:424-445`）[9]。可重入边界是「同一 JVM 的同一线程」，不等于业务身份可重入 [16]。
6. **Redlock 与它的争议**：算法要求向 N 个（示例 5 个）互不相关的 master 依次用相同 key/value/TTL 加锁，拿到多数派且总耗时小于 TTL 才算成功，失败要向所有节点释放 [1]。Kleppmann 的批评：它的安全性依赖「有界时钟漂移、有界延迟、有界停顿」的半同步假设；算法本身不生成单调递增的 fencing token，即使算法本身正确也无法拦截旧持有者的迟到写；结论是「对效率锁太重、对正确性锁不够安全」[6]。Antirez 的反驳：锁的正确性一旦被打破多数场景已经出事，fencing 依赖的下游若能校验 token 排序，它本身就是线性一致存储——直接给它生成自增 ID 即可；且多数资源不支持 token 校验，可以用随机 token 做 check-and-set 代替 [7]。Redisson 官方文档现已把 RedLock 对象标记为 deprecated，理由正是「安全性有争议、运维成本高」，建议改用 `RLock` + 副本同步检查，需要 fencing 时用 `RFencedLock` [8]。
7. **fencing token 是什么、下游怎么校验**：锁服务每次发锁发放一个单调递增数字，下游保存见过的最大值，拒绝比它小的写 [6]。ZooKeeper 的 zxid/znode version、etcd 的 revision 天然可当 token [6][13]；用 Redis 时只能自己造——例如让「能线性一致校验 token 的数据库」当记账者，写入侧 `UPDATE t SET fencing_token = ? WHERE id = ? AND ? > fencing_token`（示例自拟）。注意 Antirez 指出的边界：能校验 token 的存储已经线性一致，此时锁的互斥价值退居其次 [7]。
8. **锁的范围要覆盖事务提交**：临界区从「校验」开始到「事务 commit」结束。先释放锁再提交事务，等于把「事务可见前」的窗口开放给下一个进临界区的客户端——它会在旧事务的结果不可见时做出错误判断（判断；事务边界与行锁的写法见 `references/sql/locks-and-deadlocks.md`，以及「写路径的正确写法」卡片 `references/sql/write-path-correctness.md`）。
9. **Redis Cluster 异步复制与故障切换**：官方文档明确：master 写入锁后立即返回、异步同步给副本；master 在同步前宕机、副本被提升，锁就丢了，另一个客户端可以再次加锁——这正是 Redlock 想解决的问题 [1]。Redisson 的缓解：`checkLockSyncedSlaves` 默认开启，拿到锁后等锁同步到副本（`slavesSyncTimeout` 默认 1000ms），超时则放弃并释放 [8]。
10. **集群模式多 key 脚本要落在同一 slot**：Redis Cluster 只支持「key 都 hash 到同一 slot」的多 key 操作；hash tag 让 `{...}` 里的内容决定 slot，例如 `{user1000}.following` 与 `{user1000}.followers` 同 slot [5]。给多把锁写合并 Lua 时要么用 hash tag，要么分开多次调用。

## 4. 参考实现

以下示例自拟。Java 两段（4.1、4.2）用 JDK 21 对着 spring-data-redis 3.5.4 与 redisson 4.2.0 的 jar 编译通过，但没有可用的 Redis 实例，没有连库运行过；Lua、Go、SQL 与 4.4 的注解用法未实跑，语义依据官方文档 [1][2][3][10][23]。

### 4.1 原生命令三件套（Java + Spring Data Redis / Lettuce）

```lua
-- 释放锁：值相等才删（Redis 8.4 以下用 Lua；8.4+ 可用 DELEX key IFEQ value [2]）
if redis.call("get", KEYS[1]) == ARGV[1] then
    return redis.call("del", KEYS[1])
else
    return 0
end
```

```lua
-- 续期：值相等才把 TTL 续回 leaseMs（思路同 Redisson LockTask 的续期脚本 [9]）
if redis.call("get", KEYS[1]) == ARGV[1] then
    return redis.call("pexpire", KEYS[1], ARGV[2])
else
    return 0
end
```

```java
// Spring Data Redis：释放与续期脚本就是上面两段 Lua
import java.time.Duration;
import java.util.List;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;

public final class RedisLock {
    private static final DefaultRedisScript<Long> RELEASE = new DefaultRedisScript<>("""
            if redis.call("get", KEYS[1]) == ARGV[1] then
                return redis.call("del", KEYS[1])
            else
                return 0
            end""", Long.class);
    private static final DefaultRedisScript<Long> RENEW = new DefaultRedisScript<>("""
            if redis.call("get", KEYS[1]) == ARGV[1] then
                return redis.call("pexpire", KEYS[1], ARGV[2])
            else
                return 0
            end""", Long.class);

    private final StringRedisTemplate redis;

    public RedisLock(StringRedisTemplate redis) {
        this.redis = redis;
    }

    /** SET key token NX PX lease：一条命令完成「不存在才写 + 设过期」[3] */
    public boolean tryAcquire(String key, String token, Duration lease) {
        return Boolean.TRUE.equals(redis.opsForValue().setIfAbsent(key, token, lease));
    }

    /** 返回 false：锁已易主或不存在，调用方要当作「失去锁」处理，不能重试删除 */
    public boolean release(String key, String token) {
        Long deleted = redis.execute(RELEASE, List.of(key), token);
        return deleted != null && deleted == 1L;
    }

    /** 返回 false：续期失败，同样说明锁已经不属于自己 */
    public boolean renew(String key, String token, Duration lease) {
        Long renewed = redis.execute(RENEW, List.of(key), token, lease.toMillis());
        return renewed != null && renewed == 1L;
    }
}
```

```go
// Go：go-redis
func Acquire(ctx context.Context, rdb *redis.Client, key, token string, lease time.Duration) (bool, error) {
    return rdb.SetNX(ctx, key, token, lease).Result()
}

var releaseLua = redis.NewScript(`
if redis.call("get", KEYS[1]) == ARGV[1] then
    return redis.call("del", KEYS[1])
else
    return 0
end`)

func Release(ctx context.Context, rdb *redis.Client, key, token string) error {
    n, err := releaseLua.Run(ctx, rdb, []string{key}, token).Int64()
    if n == 0 {
        return ErrLockLost // 锁已过期或易主：上游要当作「失去锁」处理，而不是静默成功
    }
    return err
}
```

### 4.2 Redisson 的正确用法与参数

```java
import java.util.concurrent.TimeUnit;
import org.redisson.api.RLock;

public class StockService {
    private final RLock lock;

    public StockService(RLock lock) {  // 传入 redissonClient.getLock("agg:stock:1001")
        this.lock = lock;
    }

    // 写法一：不传 leaseTime，看门狗续期（默认 30s，每 10s 续一次）[8][9]
    public void deductWithWatchdog() {
        lock.lock();
        try {
            doBusiness();
        } finally {
            lock.unlock();
        }
    }

    // 写法二：传 leaseTime，看门狗不工作；leaseTime 必须覆盖业务最坏耗时（P99 再留余量）
    public void deductWithFixedLease() throws InterruptedException { // tryLock 的受检异常要往外抛
        boolean ok = lock.tryLock(3, 30, TimeUnit.SECONDS); // 等 3s、租 30s
        try {
            if (!ok) { throw new BusyException(); }
            doBusiness();
        } finally {
            if (lock.isHeldByCurrentThread()) {   // 业务超过 leaseTime 时锁已自动释放，
                lock.unlock();                    // 不判断会在 unlock 处抛 IllegalMonitorStateException
            }
        }
    }

    private void doBusiness() {}

    static class BusyException extends RuntimeException {}
}
```

配置项：`lockWatchdogTimeout`（默认 30000ms，只对未传 leaseTime 的锁生效）[9]；`checkLockSyncedSlaves`（默认 true，拿锁后等锁同步到副本）与 `slavesSyncTimeout`（默认 1000ms）[8]；需要下游校验时改用 `RFencedLock`，每次拿锁返回单调递增 token [8]。

### 4.3 用数据库生成 fencing token（示例自拟）

```sql
-- 计数表：行锁串行化保证 v 严格单调。DEFAULT 0 不可省——行不存在时 UPDATE 取不到值
CREATE TABLE fence_counter (scope text PRIMARY KEY, v bigint NOT NULL DEFAULT 0);
-- 每个 scope 先插一行；忘了插，下面的 UPDATE 影响行数是 0、取不到 token
INSERT INTO fence_counter (scope, v) VALUES ('pay_order', 0);

-- 发 token：一条原子 UPDATE，返回的新 v 即 fencing token
UPDATE fence_counter SET v = v + 1 WHERE scope = 'pay_order' RETURNING v;
```

```sql
-- 被保护的资源要记住「见过的最大 token」
ALTER TABLE pay_order ADD COLUMN fencing_token bigint NOT NULL DEFAULT 0;

-- 下游校验：只接受比已见过的最大 token 更大的写入
UPDATE pay_order SET status = :status, fencing_token = :token
 WHERE id = :id AND :token > fencing_token;   -- 影响行数为 0 即被 fence 掉
```

前提照旧：这套校验所在的库本身要线性一致 [7]；没有这样的下游时，正确性兜底应回到数据库约束。

### 4.4 定时任务锁：ShedLock

```java
@EnableSchedulerLock(defaultLockAtMostFor = "10m")
@Configuration
public class SchedulerConfig { }

@Scheduled(cron = "0 0 2 * * *")
@SchedulerLock(name = "daily-report", lockAtMostFor = "30m", lockAtLeastFor = "5m")
public void dailyReport() { ... }
```

语义以注解定义为准 [10]：`lockAtMostFor` 是持锁人崩溃时的兜底过期，**必须远大于正常执行时间**，否则任务还在跑锁就过期、另一个节点重复执行 [10]；`lockAtLeastFor` 要求至少持锁多久——任务比节点间时钟差还短时，防止前一个节点刚解锁、后一个节点因时钟差立刻又跑一遍 [10]。Redis provider 的实现正是第 4.1 节的三件套：加锁 `SET NX PX`，解锁/续期 Lua 比对 value（`InternalRedisLockProvider.java:47-61`），value 为「时间@主机:UUID」唯一值（`:159-160`），解锁时若 `lockAtLeastFor` 未到则改成续期而非删除（`:130-143`）[10]。

### 4.5 租约字段领取任务（示例自拟）

```sql
-- 领取：一条带子查询的 UPDATE。能领的只有两类——排队中的，或者租约已过期的「僵尸任务」
UPDATE task SET status = 'running', lease_owner = :worker,
       lease_expires_at = now() + interval '45 seconds'
 WHERE id = (SELECT id FROM task
              WHERE (status = 'queued'
                     OR (status = 'running' AND lease_expires_at <= now()))
                AND (next_poll_at IS NULL OR next_poll_at <= now())
              ORDER BY created_at LIMIT 1
              FOR UPDATE SKIP LOCKED)
   AND (status = 'queued' OR (status = 'running' AND lease_expires_at <= now()));
-- 影响行数 0 = 没抢到

-- 续租与回写都带「持有者 + 租约未过期」两个条件：旧 worker 的迟到写会因条件不满足而失败
UPDATE task SET lease_expires_at = now() + interval '45 seconds'
 WHERE id = :id AND lease_owner = :worker AND status = 'running' AND lease_expires_at > now();
```

只带 `lease_owner` 条件还不够：租约过期后只要还没人接手，旧 worker 仍然写得进去；再加 `lease_expires_at > now()` 才能把自己的迟到写挡掉——open-ai-canvas 的续租语句就是这两个条件一起带（`backend/internal/repository/repository_tasks.go:110-120`）[21]。这仍是近似 fencing：它挡得住「租约已过期的旧持有者」，挡不住时钟与事务可见性带来的所有窗口，正确性要求高的回写要以数据库约束为准。

真实落地见 `open-ai-canvas` 的任务领取与续租（`backend/internal/repository/repository_tasks.go:60-108`、`backend/internal/app/task_worker.go:126,149-162`）[21]。

## 5. 真实项目怎么做

| 项目 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| ShedLock | `providers/redis/shedlock-support-redis/src/main/java/net/javacrumbs/shedlock/provider/redis/support/InternalRedisLockProvider.java:47-61,72-83,104-114` | 加锁 `SET NX PX`；解锁与续期用比对 value 的 Lua（`delLuaScript`、`updLuaScript`） | 框架级样板：value 是「时间@主机:UUID」保证每次加锁唯一；照搬前确认 `safeUpdate` 开着——关掉时 `deleteLock` 直接删 key，会误删别人的锁 |
| ruoyi-vue-pro | `yudao-module-pay/src/main/java/cn/iocoder/yudao/module/pay/dal/redis/wallet/PayWalletLockRedisDAO.java:24-36` | 钱包操作统一 `getLock` + `lock(120s)` + finally `unlock()` | 按业务 ID 粒度加锁、显式传 leaseTime 不依赖看门狗；锁内调 DB 更新，模板代码可直接抄 |
| ruoyi-vue-pro | `yudao-module-im/src/main/java/cn/iocoder/yudao/module/im/dal/redis/rtc/ImRtcCallLockRedisDAO.java:31-35,62-77` | `tryLock(5s, 30s)`：拿不到抛「通话忙」；unlock 前 `isHeldByCurrentThread()` 判断 | 注释写明「业务超过 leaseTime 时锁已自动释放，不再抛 IllegalMonitorStateException」——把 leaseTime 当业务最坏耗时的兜底来配 |
| litellm | `litellm/proxy/db/db_transaction_queue/pod_lock_manager.py:37-42,86-94,134-135` | cron 任务锁：`SET NX EX`（value 用 pod_id）+ compare-and-delete Lua | 注释明说 Lua 是防 TOCTOU 下旧 owner 删掉新 owner 的锁；value 存 pod_id 便于排查是谁持有；默认 TTL 60s，长任务显式传 ttl |
| bullmq | `src/commands/releaseLock-1.lua:15-19`、`src/commands/extendLocks-1.lua:31-45` | job 锁 `GET == token` 才 `DEL`；批量续期逐个比对 token [11] | 框架把「续期失败/锁易主」显式建模成 stalled 集合并移回队列——锁失效要有可恢复路径，不能只有静默失败 |
| dify | `api/services/credentials/redis_refresh_lock.py:17-19,42-74` | OAuth 凭据刷新租约：租约 60s、等待 30s、每 20s 续租；续租失败置 lost 标志给业务感知 | 三参数对齐：续租间隔小于租约一半；finally 停线程、join、释放——可续租锁的完整生命周期模板 |
| jeepay | `jeepay-service/src/main/java/com/jeequan/jeepay/service/mapper/PayOrderMapper.xml:86-96` | 退款金额累加不用分布式锁，一条守卫条件 UPDATE：`WHERE state = 2 AND refund_amount + 本次 <= amount AND refund_state IN (0,1)` | 条件不满足影响行数为 0，并发/重复退款天然被数据库拒掉——正确性场景优先让数据库仲裁 |
| open-ai-canvas | `backend/internal/repository/repository_tasks.go:60-108` | 任务领取：PostgreSQL 用 `FOR UPDATE SKIP LOCKED` 锁行领取，SQLite 用带同样 status/租约条件的 UPDATE 并检查 `RowsAffected` | 注释写明「任务领取以数据库租约为真相」；没引入 Redis 锁，把互斥交给行锁与条件更新 |
| open-ai-canvas | `backend/internal/app/task_worker.go:126,149-162,422-429` | 任务租约 45 秒、每 15 秒续一次；续租 context 用 `WithoutCancel` 不继承执行超时 | 注释记录实测教训：父 context 到点取消会把续租请求误判成租约失效，任务被其它 worker 重跑——「实测一次上游调用被重跑成三次」 |

## 6. 常见坑

**AI 最常写错的**

1. **现象**：客户端在 `SETNX` 之后、`EXPIRE` 之前崩溃，锁永远不过期。
   **根因**：两步写不是原子操作。
   **修法**：一条 `SET key value NX PX ttl` 完成设置与过期 [3]。错：`setIfAbsent(key)` 再 `expire(key, ttl)`；对：`setIfAbsent(key, value, ttl)`。
2. **现象**：A 的锁过期后 B 拿到锁，A 醒来直接 `DEL`，把 B 的锁删了。
   **根因**：释放不校验持有者。
   **修法**：`DELEX key IFEQ token`（Redis 8.4+）[2]，或 Lua 比对再删 [1]；比对失败（返回 0）要当作「失去锁」告警而不是忽略。
3. **现象**：比对逻辑存在，但 value 是写死的 `"1"`。
   **根因**：固定 value 让所有客户端「校验相等」必然通过。
   **修法**：每次加锁生成唯一 token（UUID/`uuid:threadId`）[1]。
4. **现象**：拿到锁直接干活，等锁期间别人已把状态改掉。
   **根因**：拿锁前查过的状态在等锁窗口内可能已变化。
   **修法**：锁内重校验（双检查）：进入临界区后重读业务状态再决定是否继续。ruoyi-vue-pro 钱包创建正是「锁内再查一次」（`PayWalletServiceImpl.java:66-76`，注释写着「使用双重检查锁」）[19]。
5. **现象**：锁 TTL 3 秒，业务 5 秒，两个实例同时进临界区。
   **根因**：TTL 短于业务耗时。
   **修法**：不传 leaseTime 用看门狗续期；或把 leaseTime 配成业务 P99 的 2-3 倍并压测验证。
6. **现象**：释放锁成功，事务还没提交，下一个客户端进临界区读不到上一步的写入。
   **根因**：临界区没覆盖事务提交。
   **修法**：先提交事务再释放锁；锁内不要包外部 RPC。ruoyi-vue-pro 的钱包创建用 `REQUIRES_NEW` 另开事务，注释写明「使用新事务，在释放锁之前提交」（`PayWalletServiceImpl.java:78-90`）[19]。
7. **现象**：`lock.lock(10, TimeUnit.SECONDS)` 之后业务超过 10 秒仍以为持锁。
   **根因**：传了 leaseTime，看门狗不再续期（javadoc 明确该参数只用于未传 leaseTime 的锁）[9]。
   **修法**：要么不传 leaseTime 交给看门狗，要么把 leaseTime 配足并在业务侧感知锁丢失（unlock 前判断 `isHeldByCurrentThread()`）[19]。
8. **现象**：拿不到锁就 `while(true)` 重试或吞掉返回成功。
   **根因**：没有「拿不到锁」的出口。
   **修法**：有限等待 + 明确失败语义：定时任务拿不到就跳过本轮（下轮再来），交互请求返回「处理中/繁忙」，等待要带随机退避与上限。
9. **现象**：集群模式下把 `lock:1` 与 `lock:2` 的比对删除写进一个 Lua，报 `CROSSSLOT` 错误。
   **根因**：多 key 操作要求所有 key 落在同一 slot。
   **修法**：key 用 hash tag（`{agg:1001}:lock:1`）或拆成多次调用 [5]。
10. **现象**：用分布式锁保证「回调只执行一次」，锁失效后重复入账。
    **根因**：锁是互斥原语不是去重原语，互斥窗口外照样重复。
    **修法**：唯一索引 + 幂等记录兜底（见 `references/sql/idempotent-writes-and-upsert.md`），锁只是减少并发冲突的概率。
11. **现象**：单机验证一切正常，多实例上线后同一任务并发执行。
    **根因**：用了 `synchronized`/本地 `ReentrantLock`——两个 JVM 是两把独立的锁 [16]。
    **修法**：跨进程互斥必须放外部存储；代码评审时把「锁对象是否外部化」列为多实例发布的必查项。

**线上最常出事的**

1. **现象**：正确性场景下偶发双写（重复扣款/超卖）。
   **根因**：把效率锁当正确性锁用；租约过期 + 进程暂停窗口被踩中 [6]。
   **修法**：数据库约束兜底（条件更新/唯一约束）或 fencing token；复盘时先问「锁失效的后果是什么」。
2. **现象**：误删别人的锁后连锁放大——B 被删锁后 C 又拿到锁。
   **根因**：同坑 2，且没有比对失败的告警。
   **修法**：比对再删 + 失败计数监控；litellm 的 compare-and-delete Lua 注释就写明防 TOCTOU 误删 [17]。
3. **现象**：Redis 主从切换后互斥失效。
   **根因**：复制是异步的，锁写入可能没到新主 [1]。
   **修法**：接受偶发双持（效率锁）并让业务幂等兜底；正确性场景换共识存储或 fencing [8]。
4. **现象**：锁内调用慢的下游 RPC，租约到期双持。
   **根因**：临界区长度跟着外部延迟走。
   **修法**：外部调用移出临界区；确需持锁调用时用可续租的锁（租约 + 续租线程，如 dify 的刷新锁 [18]），并保证续租间隔小于租约一半。
5. **现象**：定时任务上线多实例后偶发重复执行，或偶发单轮跳过。
   **根因**：`lockAtMostFor` 配得比任务实际耗时短，任务还在跑锁就释放；或时钟差导致任务刚结束就被下一节点重复领取 [10]。
   **修法**：`lockAtMostFor` 远大于正常耗时、`lockAtLeastFor` 盖住时钟差 [10]；重复执行的业务后果用幂等兜底。

## 7. 怎么验证

以下命令与语句未实跑（本机没有 Redis 实例），语义依据官方文档 [1][2][3]。

**两个客户端竞争同一把锁**（两个终端各开一个 `redis-cli`）：

```bash
# 终端 A：拿锁并查看剩余存活时间
SET lock:demo token-a NX PX 5000      # 期望 OK
PTTL lock:demo                        # 期望约 5000，随时间递减

# 终端 B（5 秒内执行）：应被互斥
SET lock:demo token-b NX PX 5000      # 期望 (nil)
```

**演示「锁过期了业务还没做完」导致双持**：终端 A `SET lock:demo a NX PX 2000` 后暂停（模拟 GC/慢调用）；2 秒后终端 B 同 key `SET ... NX PX 5000` 返回 OK——A 与 B 同时「持锁」。A 恢复后若直接 `DEL`，删掉的是 B 的锁。

**演示释放时误删别人的锁与修法**（把上例重做一遍再试，每条命令单独跑）：

```bash
DEL lock:demo                          # 错误示范：返回 1，B 的锁被误删
DELEX lock:demo IFEQ a                 # Redis 8.4+：值为 a 才删；锁已易主返回 0 [2]
EVAL "if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) else return 0 end" 1 lock:demo a
                                       # 8.4 以下等价写法，同样返回 0，说明锁已不属于 A
```

**并发压测加锁的计数器**：写一个端点，每次请求「拿锁 → 读计数 → +1 写回 → 释放」，用压测工具（如 `ab -n 1000 -c 50` 或 JMeter）打 1000 个请求，断言最终计数恰好等于 1000；去掉锁或把 TTL 调到小于请求耗时再压一遍，能观察到计数少于期望（写覆盖）。重复数据检查用 `SELECT ... GROUP BY 业务键 HAVING count(*) > 1`。

**该监控的指标**：锁获取失败率与等待时长分布；释放/续期 Lua 返回 0 的次数（失去锁/续期失败）；Redisson 看门狗续期失败的错误日志（`Can't update locks ... expiration`）[9]；Redis 主从延迟（`INFO replication`：master 的 `master_repl_offset` 减去副本的 `slave_repl_offset`，或在 master 上看各副本行的 `offset` 与 `lag`）[22]；`PTTL` 返回 -1（永久 key）的锁 key——两步写的残留。

## 8. 什么时候不该这么做

- 单实例部署：进程内锁就够，分布式锁是纯开销。
- 资源都在同一个数据库里：唯一约束、条件更新、行锁、咨询锁能仲裁的不要外置——jeepay 的退款守卫、canvas 的任务领取都是这么做的 [20][21]。
- 目的只是「防重复提交/重复点击」：用幂等键 + 唯一约束（见 `references/sql/idempotent-writes-and-upsert.md`），锁挡不住互斥窗口外的重放。
- 定时任务防重：ShedLock、数据库租约字段是现成方案，不必手写锁 [10]。
- 正确性敏感但下游不支持 token 校验：别指望锁本身——换共识存储或把仲裁放回数据库 [7]。
- 为了「看起来分布式」给单机小工具引入 Redis/ZK 锁：为一个小功能增加系统复杂度通常得不偿失 [16]。

## 面试追问

- Redlock 之争双方论点？生产怎么选？→ Kleppmann：半同步时钟假设 + 无 fencing 设施，「效率锁太重、正确性锁不够安全」；Antirez：能校验 token 的存储本身线性一致，可用随机 token 做 check-and-set；生产先分效率/正确性，正确性回到数据库约束或共识存储（见「原理」第 6-7 条）[6][7]
- Redisson 看门狗什么时候失效？→ 传了 leaseTime 就不续期；默认 30 秒、每 10 秒续一次，只对未传 leaseTime 的锁生效（见「原理」第 4 条）[8][9]
- 可重入怎么实现？→ hash 结构 field=`uuid:threadId`，加锁 `hincrby` 计数、解锁减到 0 删 key 并 pub/sub 唤醒；边界是同 JVM 同线程（见「原理」第 5 条）[9][16]
- 效率锁和正确性锁怎么定？→ 问「锁失效的后果」：重复算一遍 vs 坏数据；后者必须 fencing 或数据库约束兜底（见「先判断规模」）[6]
- `SET NX PX` 为什么不能拆成 `SETNX` + `EXPIRE`？释放为什么要比对 value？→ 原子性（2.6.12 起单条命令完成）与防误删（8.4 的 `DELEX IFEQ` 或 Lua）（见「原理」第 1-2 条）[1][2][3]

## 来源

- [1] [doc] Redis 官方文档 — Distributed Locks with Redis（模式页）。`SET NX PX` 写法与随机值要求、比对再删的 Lua、Redlock 步骤与一致性免责声明（含 Kleppmann/Antirez 链接、fencing 建议、非单调时钟警告）。https://redis.io/docs/latest/develop/clients/patterns/distributed-locks/
- [2] [doc] Redis 官方文档 — DELEX 命令。条件删除语义（IFEQ/IFNE/IFDEQ/IFDNE）、Available since: Redis Open Source 8.4.0。https://redis.io/docs/latest/commands/delex/
- [3] [doc] Redis 官方文档 — SET 命令。NX/XX 与 EX/PX 选项自 2.6.12、GET 自 6.2.0、返回值语义。https://redis.io/docs/latest/commands/set/
- [4] [doc] Redis 官方文档 — Programmability。脚本原子执行、执行期间阻塞所有客户端。https://redis.io/docs/latest/develop/programmability/
- [5] [doc] Redis 官方文档 — Redis Cluster specification。hash tags（`{...}` 内才参与 slot 计算）与多 key 操作需同一 slot。https://redis.io/docs/latest/operate/oss_and_stack/reference/cluster-spec/
- [6] [doc] Martin Kleppmann — How to do distributed locking（2016-02-08）。效率/正确性二分、GC 暂停与 HBase 案例、「写回前检查锁过期」无效、fencing token 定义与 ZooKeeper zxid、Redlock 无 token 设施与结论。https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html
- [7] [doc] Salvatore Sanfilippo（Antirez）— Is Redlock safe?（2016-02）。半同步系统模型、随机 token + check-and-set、fencing 依赖线性一致存储的反驳。http://antirez.com/news/101
- [8] [doc] Redisson Reference Guide — Locks and synchronizers。锁类型对比表、看门狗与 `lockWatchdogTimeout`、`checkLockSyncedSlaves`/`slavesSyncTimeout` 默认值、副本同步检查、`RFencedLock` 单调 token、RedLock 对象 deprecated 声明。https://redisson.pro/docs/data-and-services/locks-and-synchronizers
- [9] [oss] redisson/redisson，Apache-2.0，commit `a7024c9`。`redisson/src/main/java/org/redisson/RedissonLock.java`（`:62` internalLockLeaseTime=watchdog、`:275-285` 加锁 Lua、`:424-445` 解锁 Lua）、`redisson/src/main/java/org/redisson/renewal/LockTask.java:79-93`（续期 Lua）、`redisson/src/main/java/org/redisson/renewal/RenewalTask.java:269`（续期失败的错误日志）、`redisson/src/main/java/org/redisson/config/Config.java:82,88,90,663-688`（默认 30s、`checkLockSyncedSlaves` 与 `slavesSyncTimeout` 默认值、javadoc）。https://github.com/redisson/redisson
- [10] [oss] lukas-krecan/ShedLock，Apache-2.0，commit `66c5b8d`。`README.md:96-150,412`（lockAtMostFor/lockAtLeastFor 语义）、`spring/shedlock-spring/src/main/java/net/javacrumbs/shedlock/spring/annotation/SchedulerLock.java:20-51`、`providers/redis/shedlock-support-redis/src/main/java/net/javacrumbs/shedlock/provider/redis/support/InternalRedisLockProvider.java:47-61,72-83,104-114,130-143,159-161`。https://github.com/lukas-krecan/ShedLock
- [11] [oss] taskforcesh/bullmq，MIT，commit `dd6439c`。`src/commands/releaseLock-1.lua:15-19`、`src/commands/extendLocks-1.lua:31-45`、`src/classes/lock-manager.ts:96-127`（每 lockRenewTime/2 检查、剩余寿命不足一半才续）。https://github.com/taskforcesh/bullmq
- [12] [doc] Apache ZooKeeper 3.8 — ZooKeeper Recipes and Solutions（Locks 一节）。临时顺序节点加锁协议、watch 前一节点避免 herd、解锁即删节点。https://zookeeper.apache.org/doc/r3.8.4/recipes.html
- [13] [doc] etcd 官方文档 — etcd API（v3.5）。Lease 检测客户端存活、lease 过期删除挂接的 key、Txn 的 Compare 条件事务、ResponseHeader 的 revision。https://etcd.io/docs/v3.5/learning/api/
- [14] [doc] PostgreSQL 官方文档 — Explicit Locking（13.3.5 Advisory Locks）。session 级与事务级咨询锁的区别：事务级在事务结束自动释放、无显式解锁。https://www.postgresql.org/docs/current/explicit-locking.html
- [15] [doc] PostgreSQL 官方文档 — Functions: Advisory Lock Functions。`pg_advisory_xact_lock`/`pg_try_advisory_lock` 等函数签名与语义。https://www.postgresql.org/docs/current/functions-admin.html
- [16] [oss] Snailclimb/JavaGuide，Apache-2.0，commit `2396368`。`docs/distributed-system/distributed-lock.md`（本地锁管不住多实例、数据库优先、锁要覆盖完整临界区）、`docs/distributed-system/distributed-lock-implementations.md`（SETNX+EXPIRE 两步问题、看门狗 30s/10s、可重入边界、ZK session 过期同样双持、Redlock 时钟假设）。https://github.com/Snailclimb/JavaGuide
- [17] [oss] BerriAI/litellm，MIT（`litellm/enterprise/` 目录另行授权），commit `8a9378c`。`litellm/proxy/db/db_transaction_queue/pod_lock_manager.py:37-42,86-94,134-135`（compare-and-delete Lua 及其防 TOCTOU 的注释、SET NX EX）。https://github.com/BerriAI/litellm
- [18] [oss] langgenius/dify，Apache-2.0 修改版（附加条件，见仓库 LICENSE），commit `c352bd2`。`api/services/credentials/redis_refresh_lock.py:17-19,42-74`（租约/等待/续租三参数与 lost 标志）。https://github.com/langgenius/dify
- [19] [oss] YunaiV/ruoyi-vue-pro，MIT，commit `5fdb85d`。`yudao-module-pay/src/main/java/cn/iocoder/yudao/module/pay/dal/redis/wallet/PayWalletLockRedisDAO.java:24-36`、`yudao-module-im/src/main/java/cn/iocoder/yudao/module/im/dal/redis/rtc/ImRtcCallLockRedisDAO.java:31-35,62-77`、`yudao-module-pay/src/main/java/cn/iocoder/yudao/module/pay/service/wallet/PayWalletServiceImpl.java:47,66-90`（120 秒 leaseTime、双重检查锁、新事务在释放锁前提交）。https://github.com/YunaiV/ruoyi-vue-pro
- [20] [oss] jeequan/jeepay，LGPL-3.0，commit `e1ac908`。`jeepay-service/src/main/java/com/jeequan/jeepay/service/mapper/PayOrderMapper.xml:86-96`（退款守卫条件 UPDATE）。https://github.com/jeequan/jeepay
- [21] [oss] ddcat-ai/open-ai-canvas，MIT，commit `037b5833`。`backend/internal/repository/repository_tasks.go:60-108,110-120`（任务领取租约、带持有者与未过期条件的续租）、`backend/internal/app/task_worker.go:126,149-162,422-429`（45s 租约 + 15s 续租 + WithoutCancel 注释）。https://github.com/ddcat-ai/open-ai-canvas
- [22] [doc] Redis 官方文档 — INFO 命令。replication 一节的字段：`master_repl_offset`、副本侧的 `slave_repl_offset`、`slaveXXX` 行的 offset 与 lag。https://redis.io/docs/latest/commands/info/
- [23] [exp] 用本机 JDK 21.0.11 对着 Maven 缓存里的 spring-data-redis 3.5.4 与 redisson 4.2.0 的 jar 编译 4.1、4.2 两段 Java 代码，均编译通过；只做了编译，没有连接 Redis 运行。

## 延伸阅读

- 书《数据密集型应用系统设计》（Martin Kleppmann）——第 8 章容错与分布式系统模型
- 专栏《分布式技术原理与算法解析》（聂鹏程）
- JavaGuide《分布式锁实现方案详解》——Redis/ZooKeeper/etcd 实现与 Redisson 看门狗（Apache-2.0）
