# 缓存穿透、击穿与雪崩：默认套餐是「TTL 打散 + 空值缓存 + 参数校验 + 进程内合并」，其余手段按量级再上

> 解决什么问题：缓存 miss 之后流量全部落到数据库的三种事故形态——大量 key 同时失效（雪崩）、查不存在的数据永远 miss（穿透）、热点 key 失效瞬间的高并发回源（击穿）——各自的触发链路、解法、代价与组合方式。
> 何时读：给读路径加缓存或评审 AI 生成的缓存代码、评估数据库能扛多少回源流量、排查「数据库周期性被打满」类故障，或准备缓存三件套的面试题。
> 核对时的版本：Redis 官方文档（redis.io/docs/latest；redis.conf 默认值取 8.2 分支样例）、RedisBloom `BF.RESERVE` 文档、Redisson 文档（仓库快照 a7024c9）、resilience4j 官方文档、Spring Framework 官方文档、Go `golang.org/x/sync/singleflight` 文档。
> 状态：定稿

## 1. 先判断：用不用，用哪种

先看三个数字：**命中率**（`INFO stats` 的 `keyspace_hits` / `keyspace_misses` [1]）、**数据库余量**（当前 QPS 与实测上限的差距——三个问题的底线都是「全量回源时数据库死不死」，这个数字决定做到哪一层）、**key 数量与访问分布**（集中度越高越值得做击穿防护，越分散越值得做穿透防护）。

| 方案 | 什么时候选 | 弱点 |
| --- | --- | --- |
| TTL 打散（基础 TTL + 随机抖动，或按 key hash 出确定性偏移 [17]） | 默认必做，防同批 key 集中到期 | 只是错峰，挡不住冷缓存 |
| 空值缓存 + 短 TTL + 入口参数校验 | 默认必做，防相同不存在 key 的重复请求 [2] | 占内存；短窗口内插入的新数据读不到；随机 key 攻击下无上限增长，触发淘汰挤掉正常 key [1] |
| 进程内合并（singleflight） | 默认必做，防同实例并发回源 [9] | 多实例下数据库并发 = 实例数 |
| 布隆过滤器前置 | key 空间大到无法枚举校验、穿透流量真实存在、空值缓存会撑爆内存 [2][6] | 有误判率；不能删除，写路径要同步 add [7]；超容量后查询劣化或直接报错 |
| 分布式互斥重建 | 回源贵（联表、调外部服务）、更新少、热点集中 [2] | 只是等锁延迟；锁租约要覆盖回源耗时；等待必须有上限 |
| 逻辑过期 + 异步重建 | 热点、宁旧勿慢 | 请求拿到旧值；冷启动没有旧值可返回，只能同步回源 |
| 热点不过期 + 定时刷新 | 更新频繁或回源慢的热点 [2] | 刷新周期内陈旧；刷新要拿分布式锁 |
| 多级缓存（本地 + 远端） | 热 key 读放大明显，或 Redis 抖动直接影响核心路径 | 陈旧窗口 = 本地 TTL；多实例一致性要广播失效；维护负担大，只在数据稳定、访问量极大的场景值得 [13] |
| 限流 + 降级 + 熔断 | 数据库被打死会演变成全站事故的系统都要有预案 [2] | 丢弃或降级部分请求 |

判断：默认套餐（校验 + 空值缓存 + 抖动 + 进程内合并）对绝大多数系统够用；热点集中再上分布式互斥或逻辑过期；穿透流量真实存在再上布隆过滤器；数据库余量小或有硬性 SLA，把熔断限流和预热配齐。三条问题链最后都收敛到「数据库能扛多少回源」，先压测出这个数，再决定加哪层。TTL 不抖、不做合并，靠数据库余量硬扛 miss 也是成立的工程决策——前提是余量测过，不是猜的。

| 不该这么做的时候 | 用什么代替 |
| --- | --- |
| 量级不够，数据库扛得住全量 miss | 什么都不加。每个机制自带故障模式（误判、锁故障、一致性广播），复杂度先付 |
| 数据删除频繁 | 短 TTL 直查。布隆过滤器不能删 [7]，空值缓存会被频繁更新搅乱 |
| 强一致读、写多读少 | 不缓存，或写路径显式失效；一致性成本高，归属「缓存与数据库的一致性」「缓存读写策略」专题 |
| 内存预算紧张又面临随机 key 攻击 | 校验 + 布隆过滤器挡在缓存之前。空值缓存的 key 数无上限，此时是负债不是防线 |

## 2. AI 最常写错的

| 错写 | 改成 | 为什么 |
| --- | --- | --- |
| `redis.set(key, "")`——空值标记不带过期 | `set(key, NULL_MARKER, Duration.ofSeconds(30))` | 永久标记让 TTL 内插入的新数据永远读不到，还会持续占内存 [2] |
| `catch (Exception e) { cache.set(key, NULL_MARKER, ttl); }`——把缓存异常当成数据不存在 | 空值只在数据库明确返回查无此行时写；缓存超时等异常必须上抛或走降级 | 缓存异常意味着「不知道」，不是「没有」；JavaGuide 把这一条列为红线 [13] |
| 用空值缓存硬扛随机不存在 key 的攻击 | 校验 + 布隆过滤器挡在缓存之前 [2] | 攻击者每次换 key，空值标记无上限增长，触发淘汰把正常 key 挤出去 [1] |
| `if (tryLock()) { db.load(); cache.set(); }`——拿到锁不再查一次缓存 | 拿锁后先 `get(key)`，命中直接返回 | 等锁期间多半已有人回填；litellm、jetcache 都这么写 [14][16] |
| `setIfAbsent(lock, token, 3, SECONDS)` 而回源要 10 秒 | lease ≥ p99 回源耗时，或用带续期的锁；锁模式见官方 SET 文档 [3] 与 `references/redis/distributed-lock.md` | 锁先过期，第二个请求也进数据库；先完成者 `DEL` 时删的还是后继者的锁 |
| 批任务写入的 key 统一 `EXPIRE key 3600` | TTL 加随机抖动，或按 key hash 出确定性偏移错峰（ghost 的写法）[17] | 过期时间存的是绝对时刻，同批 key 带着相近 TTL 到期即集体 miss [4] |
| 布隆过滤器只建不更：启动灌入后新增数据不 `BF.ADD` | 写路径同步 add，容量到顶按重建计划双缓冲切换 [6][7] | 新数据被过滤器误拦，正常用户查不到 |
| `synchronized` / `ReentrantLock` 包住回源 | 多实例用 Redis 分布式锁；或明确接受「每实例一次」的 singleflight 语义并确认数据库扛得住 N 倍 [9] | 单机锁挡不住多实例，每个实例各放一个请求到数据库 |
| 插入数据后不动空值标记 | 写路径成功后 `DEL` 该 key（先库后删，mall 的写法）[18] | 标记还在 TTL 内，新数据被挡住 |
| `setIfAbsent(lockKey, "1")` + finally `delete(lockKey)` | `SET key token NX PX lease` + Lua 比对 token 后删除 [3] | 不带过期，持锁方崩溃就死锁；不比对 token，会删掉别人的锁 |
| `while (!tryLock()) Thread.sleep(50);` | 等锁上限 + 超时降级（jetcache 的 `penetrationProtectTimeout` 同思路）[14] | 热点 key 回源慢时线程池被占满，故障从数据库转移到应用 |
| 预热或批量清理用 `KEYS` | `SCAN` 游标分批 [21] | `KEYS` 是 O(N) 全库扫描，官方明确警告不要在常规代码中使用 [22] |

## 3. 容易记错或过时的事实

- **故障切换或重启之后是冷缓存**：持久化恢复只解决数据不丢，不解决命中率——重启后 `keyspace_hits` 从零开始，全量读直接压库；「Redis 重启把数据库打死、数据库重启又被新流量打死」是没有限流降级时的经典事故链 [2]。
- **布隆过滤器无假阴性、有可调假阳性、只增不删** [7]：会删除的数据集要么容忍误判（查询照常走空值缓存兜底），要么用「SCAN 全量回源灌入新过滤器 + 原子改名切换」双缓冲重建，避免重建期间查空；`BF.RESERVE` 超容量后默认自动扩（追加子过滤器，`EXPANSION` 默认 2），查询性能随子过滤器数量线性劣化，`NONSCALING` 则在超容量时直接报错 [6]。
- **逻辑过期的去重是两级**：进程内 in-flight 集合防同实例重复排队——没有它，热点过期后的每个读请求都会往重建队列塞一个任务；Redis 锁防跨实例重复重建；锁的租约仍要大于回源耗时，否则两次重建的结果可能先后覆盖（ghost 的工程化变体：剩余 TTL 低于 `refreshAheadFactor` 就提前刷新）[17]。
- **Spring Cache 的 `@Cacheable(sync = true)` 是 JVM 内的锁**：多实例部署下每个实例仍会各回源一次 [8]。
- **resilience4j 断路器默认按大流量设计**：失败率阈值 50%、OPEN 等待 60s、HALF_OPEN 试探 10 次、`minimumNumberOfCalls` 与滑动窗口默认 100——调用频率到不了 100 次的小流量系统永远到不了熔断条件，`minimumNumberOfCalls` 必须调小 [10][12]。
- **resilience4j RateLimiter 的默认值**：`limitForPeriod` 50、`limitRefreshPeriod` 500ns、等令牌 `timeoutDuration` 5s——缓存回源要把它改到几十毫秒级快速失败 [11]。

## 4. 落地骨架

空值缓存、互斥重建、逻辑过期三段摘自本机 JDK 21 对着 spring-data-redis 3.5.4 编译通过的完整类 [24]，没有连接 Redis 运行；布隆过滤器与 resilience4j 片段未实跑，方法名对照 Redisson 与 resilience4j 的源码核对过。

**空值缓存 + TTL 抖动**：决定「数据库确认不存在」与「缓存异常」怎么区分、同批 key 的到期时间怎么打散。

```java
private static final String NULL_MARKER = "\u0000null"; // 占位符避开正常值域
private static final Duration NULL_TTL  = Duration.ofSeconds(30);
// 只有数据库确认不存在才写空值标记；缓存超时等异常必须上抛或走降级，不能当成不存在
redis.opsForValue().set(key, NULL_MARKER, jitter(NULL_TTL));
/** TTL 加抖动：在 [base, base + 10%) 内随机，把同批 key 的到期时间打散。 */
private Duration jitter(Duration base) {
    long delta = (long) (base.toMillis() * 0.10);
    return base.plusMillis(ThreadLocalRandom.current().nextLong(delta + 1));
}
```

**互斥重建**：决定抢锁、拿锁后重查、释放的完整顺序；抢锁与 Lua 释放取自官方 SET 文档的 locking pattern [3]。loader 约定不返回 null，查不到的数据走空值缓存，不走这条互斥重建。

```java
private static final Duration LOCK_LEASE = Duration.ofSeconds(15); // 必须大于 p99 回源耗时
private static final RedisScript<Long> UNLOCK = new DefaultRedisScript<>(
    "if redis.call(\"get\", KEYS[1]) == ARGV[1] then " +
    "return redis.call(\"del\", KEYS[1]) else return 0 end", Long.class);
String token = UUID.randomUUID().toString();
if (Boolean.TRUE.equals(redis.opsForValue().setIfAbsent(lockKey, token, LOCK_LEASE))) { // 抢锁；等锁要有上限，超时自己查库或返回降级值
    try {
        String v = redis.opsForValue().get(key);   // 拿到锁后再查一次缓存：等锁期间多半已有人回填
        if (v == null) {
            v = loader.get();
            redis.opsForValue().set(key, v, jitter(BASE_TTL));
        }
        return v;
    } finally {
        redis.execute(UNLOCK, List.of(lockKey), token);
    }
}
```

**逻辑过期**：key 不设 TTL、过期时间写在 value 里，过期读触发异步重建并先返回旧值，冷启动没有旧值时只能同步回源（配合互斥锁）。骨架保留决定「谁去重建」的两个判断。

```java
private final Set<String> rebuilding = ConcurrentHashMap.newKeySet(); // 本实例在途的重建

private void triggerAsyncRebuild(String key, Supplier<String> loader) {
    if (!rebuilding.add(key)) return; // 判断一：本实例已有一次重建在排队或执行，不再追加任务
    // 交给重建执行器执行 rebuild(key, loader)，finally 里 rebuilding.remove(key)
}
private void rebuild(String key, Supplier<String> loader) {
    String lockKey = "cache:lock:" + key;
    String token = UUID.randomUUID().toString();
    if (!Boolean.TRUE.equals(redis.opsForValue().setIfAbsent(lockKey, token, LOCK_LEASE))) {
        return;           // 判断二：跨实例只重建一次，别的实例正在重建
    }
    try {
        redis.opsForValue().set(key, serialize(new Entry(loader.get(), System.currentTimeMillis() + TTL_MILLIS)));
    } finally {
        redis.execute(UNLOCK, List.of(lockKey), token);
    }
}
```

**布隆过滤器的建立与查询**：决定判空挡在缓存之前、写路径同步 add；过滤器只该是优化，不能是唯一判据。

RedisBloom 模块命令（参数语义取自 `BF.RESERVE` 文档 [6]）：

```
BF.RESERVE user:exists 0.001 50000000   # 误判率 0.1%，预期 5000 万条
BF.ADD user:exists 10086
BF.EXISTS user:exists 99999             # 0：一定不存在，直接返回，不打数据库
```

Redisson 客户端（Java 侧自实现，不是 `BF.*` 命令）：

```java
// 用法取自 Redisson 文档示例（Apache-2.0）[7]。tryInit 按 -n·ln(p)/(ln2)^2 定位数、
// max(1, m/n·ln2) 定哈希次数（RedissonBloomFilter.java:79-87）。
RBloomFilter<Long> filter = redisson.getBloomFilter("user:exists");
filter.tryInit(50_000_000L, 0.001); // 预期插入数 + 目标误判率
filter.add(userId);                 // 写路径同步调用，否则新数据会被误拦
if (!filter.contains(userId)) {
    return Optional.empty();        // 无假阴性：说没有就一定没有 [7]
}
```

**数据库兜底的熔断与限流**：决定哪些默认值必须改；数值对照过 resilience4j 文档 [10][11] 与源码默认常量 [12]，接入前对着自己用的版本再核一遍。

```java
CircuitBreakerConfig cb = CircuitBreakerConfig.custom()
        .minimumNumberOfCalls(20)                          // 默认 100；小流量必须调小，否则永远统计不满
        .slidingWindowSize(20)                             // 默认 100（计数窗口）
        .build();
RateLimiterConfig rl = RateLimiterConfig.custom()
        .limitForPeriod(200)                       // 每周期放行数（默认 50），按数据库余量定
        .limitRefreshPeriod(Duration.ofSeconds(1)) // 默认 500ns
        .timeoutDuration(Duration.ofMillis(50))    // 等令牌上限（默认 5s），缓存回源要改小、快速失败
        .build();
```

## 5. 怎么验证

以下命令与语句未实跑（本机无 Redis 实例），输出列与默认值以官方文档为准。观测面：

- **命中率与淘汰**：`INFO stats` 读 `keyspace_hits`、`keyspace_misses`、`evicted_keys`、`expired_keys`，命中率 = hits ÷ (hits + misses) × 100 [1]；`evicted_keys` 持续增长说明内存压力在挤掉正常 key。
- **慢命令**：`SLOWLOG GET 10`。慢日志只记命令执行耗时（不含网络 IO），阈值 `slowlog-log-slower-than` 默认 10000 微秒，容量 `slowlog-max-len` 默认 128 [23][5]。
- **应用侧指标**（自己打点，Redis 侧看不到）：回源次数（按 key 维度）、singleflight 合并比例、等锁时长直方图、逻辑过期的异步重建队列长度。
- **数据库侧**：每秒查询数、活跃连接数——三条问题链的最终受害者指标。

压测「同一个 key 过期瞬间高并发」：`SET hot:key <value> EX 2`，固定并发（如 500）从过期前 1 秒持续打到过期后 5 秒，数数据库侧同一条查询的执行次数——无防护 ≈ 并发数，进程内合并（单实例）≈ 1，分布式互斥 ≈ 锁重建次数；同一压测在全合并、纯互斥、无防护三种配置下各跑一遍，写进容量文档。

故障演练（重启 Redis 看数据库负载）：低峰期执行，先确认限流/熔断规则已生效；重启测试环境 Redis（或 `FLUSHALL` 模拟冷缓存），观察数据库每秒查询数峰值、应用 P99、命中率回到稳态的时间；验证限流把数据库 QPS 压在阈值内（对应 resilience4j 的 `limitForPeriod` [11]）、预热把命中率拉回稳态的耗时在可接受范围。预热要点：热点清单必须来自 Redis 之外（重启后没有 key 可扫，如离线统计的「昨日 Top N」表），逐条读库回填 `SET <key> <json> EX <30m ± 10%>` 并限速（如每秒 200 条），避免预热本身打爆数据库；巡检遍历用 `SCAN`，不要用 `KEYS` [21][22]。记录演练结果作为容量基线；生产演练要给数据库留应急出口（可直接关闭入口限流的 kill switch）。

## 6. 线上事故速查

| 现象 | 常见根因 | 先做什么 |
| --- | --- | --- |
| 凌晨整点数据库 CPU 尖刺几十秒，每天同一时间出现 | 同一批预热的 key 用了固定 TTL，绝对时间戳到期即集体 miss [4] | TTL 打散 + 预热错峰 |
| 被扫描攻击后数据库慢查询堆积、连接池耗尽 | 不存在 key 永远 miss，每次都打库 [2] | 入口校验 + 空值缓存 + 布隆过滤器，量级再高在网络层封 |
| 大促热点 key 失效瞬间数据库连接数暴涨 | 击穿无互斥，所有请求同时回源 [2] | 互斥重建或逻辑过期；热点常驻则定时刷新 |
| Redis 重启或主从切换完成后数据库 QPS 直接顶满，比故障期间更危险 | 冷缓存 + 无限流，全量读直接压库（重启后被二次打死的事故链）[2] | 限流降级预案 + 预热；把「命中率恢复速度」做成监控 |
| 上线布隆过滤器后，新注册用户登录必报「用户不存在」 | 过滤器建好后写路径没有同步 add [6] | 写路径同步 add + 重建方案；应急先把过滤器下线（它只该是优化，不能是唯一判据） |
| 写入缓存开始报错，业务写入失败 | `maxmemory` 打满且策略是默认 `noeviction`，写入被拒绝 [1][5] | 缓存用途配 `allkeys-lru` 或扩容，并确认写入的数据都可重算 |

## 7. 真实项目怎么做

| 项目 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| JetCache | `jetcache-anno-api/src/main/java/com/alicp/jetcache/anno/Cached.java:114-118`、`jetcache-core/src/main/java/com/alicp/jetcache/AbstractCache.java:141-149` | `@Cached` 的 `cacheNullValue` 开关决定 loader 返回 null 是否写缓存（默认 false），`needUpdate` 里 `loadedValue == null && !cacheNullWhenLoaderReturnNull` 直接跳过写入 | 空值缓存做成显式开关而不是默认行为，让业务自己承担 null 的短窗不一致；照搬前确认业务能接受 |
| JetCache | `jetcache-core/src/main/java/com/alicp/jetcache/AbstractCache.java:177-182`、`:188-245`（注解入口 `jetcache-anno-api/src/main/java/com/alicp/jetcache/anno/CachePenetrationProtect.java:15-19`） | `penetrationProtect` 开启后同一 key 只有一个线程回源（`computeIfAbsent(lockKey)` + `CountDownLatch`），其余线程 `await`；`penetrationProtectTimeout` 到点就自己查库 | 进程内互斥只解决单实例：多实例下数据库并发 = 实例数，跨实例要另配分布式锁 |
| JetCache | `jetcache-core/src/main/java/com/alicp/jetcache/RefreshCache.java:111-130`、`:214-219` | `@CacheRefresh` 按 `refresh` 间隔 `scheduleWithFixedDelay` 主动刷新热点 key（空闲即停）；刷新经 `tryLockAndRun` 拿分布式锁，未抢到的多级缓存延后 `0.2 * refreshMillis` 从远端同步到本地 | 「热点不过期 + 定时刷新」与「分布式锁内回源」的成品组合；刷新间隔与锁超时都要按回源耗时配 |
| open-ai-canvas | `backend/internal/platform/read_cache.go:46-53`、`:63-76`、`:103-106` | 进程内有界读缓存：miss 后建带 `ready` channel 的条目，后续请求等在同一 channel；同时回源数有上限，超了返回 busy；回源失败的条目按 1 秒短 TTL 缓存 | 进程内合并等待者 + 有界并发回源，防 singleflight 变成无界队列；「失败短冷却」是空值缓存思路在错误路径上的变体，固定短 TTL 未加抖动 [20] |
| open-ai-canvas | `backend/internal/platform/coordination.go:301-327`、`backend/internal/platform/runtime_policy.go:207-208` | Redis 熔断器：失败计数 `INCR canvas:circuit:failures:{渠道}`（60s 过期），达阈值（默认 5）就 `SET canvas:circuit:open:{渠道} 1 EX openDuration`（默认 60s），调用前先查 open key | 熔断状态放 Redis 而不是进程内存，多实例共享同一个断路器；阈值与环境变量都显式配置，不写死兜底 [20] |
| zulip | `zerver/lib/cache.py:886-954`、`:552` | `read_through_cache`：miss 时用 memcached `add()` 写入 30 秒 sentinel 占位抢回源权（`CACHE_FILL_SENTINEL_TIMEOUT = 30`），抢到者查库后用 `cas` 提交——期间有 writer 删除过该 key 则提交原子失败；抢不到的调用者直接查库、不写缓存 | mark-then-fill 同时防击穿（合并回源）与防旧值回写；抢不到者绕过缓存直查库是有意取舍：保读可用而非严格互斥 [15] |
| litellm | `litellm/proxy/db/spend_counter_reseed.py:347-351`、`:356-363` | 每个计数器一把进程内 `asyncio.Lock`（有界 LRU 注册表），拿锁后先重读缓存再查库；数据库读到 0 也回填缓存，用 `SET NX` 跨 pod 只种一次 | 锁内重校验防「等锁期间别人已完成回源」；「为 0 也缓存」防零值反复穿库——零值与缺失值必须可区分 |
| ghost | `ghost/core/server/services/automations/scheduler-poll-time.ts:34-38` | 用 `fnv1a32(siteIdentifier) % 窗口` 给每个站点算出确定性偏移，把 15 分钟轮询错开到窗口内不同时刻 | 「错峰」落地为确定性 hash 而非随机数：重启后偏移不变，天然幂等；TTL 打散同理可按 key hash 出偏移 |
| ghost | `ghost/core/server/adapters/lib/redis/AdapterCacheRedis.ts:360-388`、`:393-417` | 命中且剩余 TTL 低于 `refreshAheadFactor` 比例时返回旧值并触发后台刷新（集合去重）；真 miss 时把并发请求合并到同一个 Promise 上，只执行一次回源 | 逻辑过期的工程化变体（提前刷新而非过期后刷新）；合并用进程内 Promise 表，多实例仍各回源一次 |
| mall | `mall-security/src/main/java/com/macro/mall/security/aspect/RedisCacheAspect.java:31-48` | 切面包住所有 `*CacheService` 方法，Redis 抛异常只记日志、返回 null；加了 `@CacheException` 注解的方法（如验证码）才向上抛 | 缓存挂了不阻断主流程是「降级优先」；代价是缓存故障被吞掉，必须配命中率与异常监控兜底 |
| mall | `mall-portal/src/main/java/com/macro/mall/portal/service/impl/UmsMemberServiceImpl.java:57-70`、`:135-136` | 读：先查缓存，miss 查库回填（带 TTL）；写：先更新库，紧接删缓存（`updateByPrimaryKeySelective` + `delMember`） | Cache Aside 先库后删；写路径删缓存意味着空值标记也会被一并清掉——这是空值缓存不挡新数据的正确配套 |
| redisson | `redisson/src/main/java/org/redisson/RedissonBloomFilter.java:79-87`、`:377-402` | `tryInit(expectedInsertions, falseProbability)` 按公式算位数与哈希次数，经 Lua 原子写入 config（已存在则拒绝重建） | 客户端自实现布隆过滤器的参数推导参考；注意它不是 `BF.*` 原生命令，容量规划公式两者一致 [6] |
| resilience4j | `resilience4j-circuitbreaker/src/main/java/io/github/resilience4j/circuitbreaker/CircuitBreakerConfig.java:43-48`、`resilience4j-ratelimiter/src/main/java/io/github/resilience4j/ratelimiter/RateLimiterConfig.java:152-154` | 断路器默认：失败率 50%、OPEN 等待 60s、HALF_OPEN 放行 10 次、最少 100 次调用、计数窗口 100；限流器默认 50 许可 / 500ns、等令牌 5s | 默认值按大流量设计：`minimumNumberOfCalls = 100` 意味着小流量系统几乎永远到不了熔断条件，接入前必须改 |
| ruoyi-vue-pro | `yudao-framework/yudao-spring-boot-starter-mybatis/src/main/java/cn/iocoder/yudao/framework/mybatis/config/YudaoMybatisAutoConfiguration.java:47-51` | SQL 解析器前加 Caffeine 进程内缓存：`maximumSize(1024)` + `expireAfterWrite(5s)`，给高频 SQL 解析挡重复计算 | 短 TTL 本地缓存是「挡重复计算」的最低成本形态；5 秒陈旧对解析结果无业务风险，换有业务语义的数据要重估 [19] |
| ruoyi-vue-pro | `script/sentinel/src/main/resources/sentinel/demo-degrade-rules.json:1-11`、`script/sentinel/src/main/java/cn/iocoder/yudao/module/infra/sentineldemo/controller/admin/DemoSentinelController.java:43-54`、`:70-73` | Sentinel 熔断规则：10s 统计窗口内至少 3 次请求、RT 超 200ms 的慢调用占比超 0.5 时熔断 10s；`@SentinelResource(blockHandler=...)` 对 `DegradeException` 返回 503、限流返回 429 | 注意这是 `script/sentinel/` 下的示例工程，主框架未接入熔断；引用它的规则形态可以，当作生产配置不行 [19] |

证据笔记如实记录的三点：业务仓库里没有找到「缓存 TTL 字面加随机量」的写法，只有按同一思路错峰的实现（ghost、litellm、canvas，见上表）；「查不到就写空值」的字面写法也没有，最接近的是 canvas 的 1 秒失败冷却与 litellm 的「为 0 也回填」，字面开关只有 jetcache 的 `cacheNullValue`；布隆过滤器在业务代码里零命中，可引的只有 Redisson 的实现与文档 [7]。mall 是教学项目，引的是写法不是规模。

## 面试追问

- 三者的一句话区别与第一优先解法？→ 雪崩=集中失效（TTL 打散）、穿透=不存在数据永远 miss（空值缓存+布隆）、击穿=热点失效瞬间并发回源（互斥重建/逻辑过期）（见「1. 先判断」）
- 布隆过滤器为什么不能删除？→ 一个 bit 被多个 key 共享，清零会连带破坏别的 key 的判定；无假阴性、有假阳性，只该当优化不能当唯一判据，要删除的数据集走定期双缓冲重建 [6][7]
- 互斥重建有哪些竞态细节？→ 拿锁后重查缓存、锁 lease 要覆盖 p99 回源耗时、等待者必须有超时出口（见「2. AI 最常写错的」）[3][14][16]

## 来源

- [1] [doc] Redis 官方文档 — Key eviction：`maxmemory`、全部淘汰策略、近似 LRU 与 `maxmemory-samples` 默认 5、`INFO stats` 的 `keyspace_hits`/`keyspace_misses`/`evicted_keys`/`expired_keys` 与命中率公式。https://redis.io/docs/latest/develop/reference/eviction/
- [2] [oss] doocs/advanced-java，CC BY-SA 4.0，commit `9ea42df`：`docs/high-concurrency/redis-caching-avalanche-and-caching-penetration.md`（雪崩事前/事中/事后三层与限流降级收益、穿透空值+布隆初筛、击穿按更新频率三方案）、`why-cache.md`。本文雪崩/穿透/击穿的方案框架取自该文并按现行生态改写。
- [3] [doc] Redis 官方文档 — SET：`EX`/`PX`/`NX` 语义、返回值，以及官方给出的 `SET key token NX PX` 锁模式与「比对 value 再 DEL」的解锁 Lua（本文 `UNLOCK` 脚本同文）。https://redis.io/docs/latest/commands/set/
- [4] [doc] Redis 官方文档 — EXPIRE：passive + active 两种过期方式、过期时间存绝对 Unix 毫秒时间戳、非正数 TTL 等于删除、NX/XX/GT/LT 选项。https://redis.io/docs/latest/commands/expire/
- [5] [doc] Redis 官方文档 — Redis configuration（含 redis.conf 样例链接）与 8.2 分支 redis.conf：`maxmemory-policy` 默认 `noeviction`、缓存配置建议 `allkeys-lru`、`slowlog-log-slower-than 10000`、`slowlog-max-len 128`。https://redis.io/docs/latest/operate/oss_and_stack/management/config/
- [6] [doc] Redis 官方文档 — BF.RESERVE：`error_rate`/`capacity`、`EXPANSION` 默认 2 与 `NONSCALING` 超容量报错、哈希函数数与每元素位数公式、1%/0.1%/0.01% 对应的 9.585/14.378/19.170 bit。https://redis.io/docs/latest/commands/bf.reserve/
- [7] [oss] redisson/redisson，Apache-2.0，commit `a7024c9`：`docs/data-and-services/probabilistic-structures.md`（`tryInit` 用法、无假阴性、只增不删）、`docs/data-and-services/bloom-filter-native.md`（`BF.*` 封装）、`redisson/src/main/java/org/redisson/RedissonBloomFilter.java`。
- [8] [doc] Spring Framework 官方文档 — Declarative cache annotations：`@Cacheable` 的 `sync`（锁住条目只算一次，框架自带 CacheManager 均支持）、`unless`（方法调用后求值、可引用 `#result`）、`key` 与 `keyGenerator` 互斥。https://docs.spring.io/spring-framework/reference/integration/cache/annotations.html
- [9] [doc] golang.org/x/sync/singleflight（pkg.go.dev，v0.25.0 页面）：`Do` 的合并语义（同 key 只一个在执行、等待者共享结果、`shared` 返回值）、`DoChan`、`Forget`。https://pkg.go.dev/golang.org/x/sync/singleflight
- [10] [doc] resilience4j 官方文档 — CircuitBreaker：CLOSED/OPEN/HALF_OPEN 状态机与配置默认值（50%、60s、10 次、100 次、窗口 100）。https://resilience4j.readme.io/docs/circuitbreaker
- [11] [doc] resilience4j 官方文档 — RateLimiter：`limitForPeriod`（默认 50）/`limitRefreshPeriod`（默认 500ns）/`timeoutDuration`（默认 5s）的语义与默认值。https://resilience4j.readme.io/docs/ratelimiter
- [12] [oss] resilience4j/resilience4j，Apache-2.0，commit `87b88b1`：`resilience4j-circuitbreaker/src/main/java/io/github/resilience4j/circuitbreaker/CircuitBreakerConfig.java`、`resilience4j-ratelimiter/src/main/java/io/github/resilience4j/ratelimiter/RateLimiterConfig.java`。
- [13] [oss] Snailclimb/JavaGuide，Apache-2.0，commit `2396368`：`docs/database/redis/cache-basics.md`（多级缓存的适用场景与维护负担、空值标记只在数据库确认不存在时写）。
- [14] [oss] alibaba/jetcache，Apache-2.0，commit `1854aae`：`jetcache-anno-api/src/main/java/com/alicp/jetcache/anno/Cached.java`、`CachePenetrationProtect.java`；`jetcache-core/src/main/java/com/alicp/jetcache/AbstractCache.java`、`RefreshCache.java`；`jetcache-anno/src/main/java/com/alicp/jetcache/anno/method/CacheHandler.java`。
- [15] [oss] zulip/zulip，Apache-2.0，commit `a33a3a5`：`zerver/lib/cache.py`（`read_through_cache` 的 sentinel 抢占 + cas 提交、删除缓冲）。
- [16] [oss] BerriAI/litellm，MIT（`litellm/enterprise/` 目录另有授权），commit `8a9378c`：`litellm/proxy/db/spend_counter_reseed.py`（每 counter 锁 + 锁内重校验 + 「为 0 也回填」）。
- [17] [oss] TryGhost/Ghost，MIT，commit `9502144`：`ghost/core/server/services/automations/scheduler-poll-time.ts`、`ghost/core/server/adapters/lib/redis/AdapterCacheRedis.ts`（后台刷新、miss 合并、前缀 key 依赖淘汰策略的注释）。
- [18] [oss] macrozheng/mall，Apache-2.0，commit `dcaa93b`：`mall-security/src/main/java/com/macro/mall/security/aspect/RedisCacheAspect.java`、`mall-portal/src/main/java/com/macro/mall/portal/service/impl/UmsMemberServiceImpl.java`。
- [19] [oss] YunaiV/ruoyi-vue-pro，MIT，commit `5fdb85d`：`yudao-framework/yudao-spring-boot-starter-mybatis/src/main/java/cn/iocoder/yudao/framework/mybatis/config/YudaoMybatisAutoConfiguration.java`、`script/sentinel/` 下的降级规则与示例控制器。
- [20] [oss] ddcat-ai/open-ai-canvas，MIT，commit `037b583`：`backend/internal/platform/read_cache.go`、`coordination.go`、`runtime_policy.go`、`backend/internal/app/text_replay_cache.go`。
- [21] [doc] Redis 官方文档 — SCAN：游标迭代、`COUNT` 默认 10、完整迭代的保证与元素可能重复、单次调用 O(1) 不阻塞。https://redis.io/docs/latest/commands/scan/
- [22] [doc] Redis 官方文档 — KEYS：O(N)、生产环境警告「不要在常规应用代码中使用，遍历考虑 SCAN」。https://redis.io/docs/latest/commands/keys/
- [23] [doc] Redis 官方文档 — SLOWLOG GET：只记命令执行耗时、阈值与容量配置项。https://redis.io/docs/latest/commands/slowlog-get/
- [24] [exp] 本机 JDK 21.0.11：对着 Maven 缓存里的 spring-data-redis 3.5.4 与 jackson-databind 2.17.2 的 jar 编译 4 节的 NullSafeCache、MutexRebuildCache、LogicalTtlCache 三段 Java，均编译通过；只做了编译，没有连接 Redis 运行。

## 延伸阅读

- 专栏《Redis 核心技术与实战》（蒋德钧）
- 专栏《后端存储实战课》（李玥）
