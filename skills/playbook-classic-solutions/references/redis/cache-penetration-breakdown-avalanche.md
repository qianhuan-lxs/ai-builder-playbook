# 缓存穿透、击穿与雪崩：默认套餐是「TTL 打散 + 空值缓存 + 参数校验 + 进程内合并」，其余手段按量级再上

> 解决什么问题：缓存 miss 之后流量全部落到数据库的三种事故形态——大量 key 同时失效（雪崩）、查不存在的数据永远 miss（穿透）、热点 key 失效瞬间的高并发回源（击穿）——各自的触发链路、解法、代价与组合方式。
> 何时读：给读路径加缓存或评审 AI 生成的缓存代码、评估数据库能扛多少回源流量、排查「数据库周期性被打满」类故障，或准备缓存三件套的面试题。
> 核对时的版本：Redis 官方文档（redis.io/docs/latest；redis.conf 默认值取 8.2 分支样例）、RedisBloom `BF.RESERVE` 文档、Redisson 文档（仓库快照 a7024c9）、resilience4j 官方文档、Spring Framework 官方文档、Go `golang.org/x/sync/singleflight` 文档。
> 状态：定稿

三个问题同一条链：缓存 miss 的流量去了哪里。雪崩是「缓存整体不提供命中」，穿透是「这些 key 永远不会有缓存」，击穿是「一个 key 的失效瞬间集中回源」。分布式锁的完整实现（续期、看门狗、Redlock）不在本文展开，见 `references/redis/distributed-lock.md`；缓存与数据库的写后一致性见「缓存与数据库的一致性」专题。本文命令与示例代码除标注出处外均为示例自拟；Java 三段编译通过，但本机没有可用的 Redis 实例，全部未运行 [24]。

## 1. 先判断规模

先看三个数字再谈方案：

- **缓存命中率**：`INFO stats` 里的 `keyspace_hits` / `keyspace_misses`，命中率 = hits ÷ (hits + misses) × 100，官方文档用这个数判断策略是否选对 [1]。
- **数据库余量**：数据库当前 QPS 与实测上限（连接池、慢查询、锁等待）之间还差多少。判断：三个问题的最终底线都是「全量回源时数据库死不死」，这个数字决定你要做到哪一层。
- **key 数量与访问分布**：总量、同一批预热的 key 有多少、访问是否集中在少数热点（判断：集中度越高，击穿防护越值得做；越分散，穿透防护越值得做）。

按量级分层：

- **多数系统**：过期时间加抖动（防集中失效）+ 空值缓存加短 TTL（防重复不存在 key）+ 入口参数校验 + 进程内请求合并，就够用了。
- **值得上布隆过滤器**：key 空间大到无法枚举校验（如任意字符串）、穿透流量真实存在（有攻击或上游脏数据）、且空值缓存会把内存撑爆的场合。
- **值得上互斥重建 / 逻辑过期**：单个 key 的回源成本高（联表、调外部服务），且热点集中。
- **值得上多级缓存**：热 key 读放大明显，或 Redis 抖动直接影响核心路径。
- **限流降级**：不是「值不值得」而是「什么时候配」——任何数据库被打死会演变成全站事故的系统都该有预案 [2]。

不够时的替代做法：TTL 不抖、不做合并，靠数据库余量硬扛 miss，也是成立的工程决策——前提是余量测过，不是猜的。

## 2. 方案对比

### 雪崩（大量 key 同时失效 / 缓存整体不可用）

| 方案 | 防的失效形态 | 一致性 / 数据代价 | 复杂度 | 适用场景 |
| --- | --- | --- | --- | --- |
| Redis 高可用（主从+哨兵、Cluster） | 缓存服务整体宕机 | 无（基础设施层） | 中 | 生产底座；机制见「持久化：RDB、AOF 与混合持久化」「主从、哨兵、Cluster 与脑裂」两个专题 [2] |
| 过期时间打散（基础 TTL + 随机抖动） | 同批 key 同一时刻到期 | 无（只是错峰） | 极低 | 默认必做 |
| 多级缓存（本地 + 远端） | Redis 抖动、热 key、Redis 不可用 | 陈旧窗口 = 本地 TTL；多实例一致性需广播失效 | 中 | 读极热、能容忍秒级陈旧 [13] |
| 限流 + 降级 | 数据库被打死 | 丢弃或降级部分请求 | 中 | 所有上量系统 [2] |
| 预热（重启后回填） | 冷缓存 | 无 | 低 | key 数量大、重启频繁 |

### 穿透（查不存在的数据，缓存永远 miss）

| 方案 | 防的攻击形态 | 代价 | 复杂度 | 适用场景 |
| --- | --- | --- | --- | --- |
| 入口参数校验 | 明显非法的 key（负数 ID、超界、格式错误） | 无 | 极低 | 必备 [2] |
| 空值缓存（短 TTL） | 相同不存在 key 的重复请求 | 占内存；短窗口内插入的新数据读不到 | 极低 | 默认 [2] |
| 布隆过滤器前置 | 任意不存在 key | 误判率换内存；不能删除；要同步写入或重建 | 中 | key 空间大且可被任意构造 [2][6] |

### 击穿（热点 key 失效瞬间的并发回源）

| 方案 | 防的并发形态 | 一致性代价 | 复杂度 | 适用场景 |
| --- | --- | --- | --- | --- |
| 分布式互斥重建 | 过期瞬间跨实例并发回源 | 无（只是等锁延迟） | 中 | 回源贵、更新少 [2] |
| 进程内合并（singleflight） | 同实例并发回源 | 无 | 低 | 默认；多实例下数据库并发 = 实例数 [9] |
| 逻辑过期 + 异步重建 | 过期瞬间的阻塞与并发回源 | 请求拿到旧值 | 中 | 热点、可容忍陈旧 |
| 热点不过期 + 定时刷新 | 过期本身不发生 | 刷新周期内陈旧 | 中-高 | 更新频繁或回源慢的热点 [2] |

**怎么选**：判断：默认套餐（校验 + 空值 + 抖动 + 进程内合并）对绝大多数系统够用；热点集中再上分布式互斥或逻辑过期；穿透流量真实存在再上布隆过滤器；数据库余量小或有硬性 SLA，把熔断限流和预热配齐。三条问题链最后都收敛到「数据库能扛多少回源」，先压测出这个数，再决定加哪层。

## 3. 原理

### 过期删除与内存淘汰为什么会造成集中失效

- Redis 的过期 key 走两条路：passive（客户端访问时发现已到期才删）+ active（后台周期性地从设了过期时间的 key 里随机抽样检查）[4]。所以「到期」不等于「立刻删除」，但「到期后不再命中」是确定的。
- key 的过期时间存的是绝对 Unix 毫秒时间戳（2.6 起），与写入时刻绑定 [4]。判断：雪崩里最常见的一种不是 Redis 挂了，而是同一批预热的 key 带着相近的 TTL，在同一瞬间集体过期，下一秒全部回源。
- 内存超 `maxmemory` 时触发淘汰策略：默认 `noeviction`（写入直接报错）[5]；当纯缓存用时官方建议 `allkeys-lru`，它是近似 LRU——每次驱逐随机采样 `maxmemory-samples`（默认 5）个 key，不是精确 LRU [1]。判断：空值缓存不设 TTL 的另一重风险就在这里——key 越积越多触发淘汰，把正常热点 key 一起挤出去。

### 故障切换 / 重启之后的冷缓存

缓存宕机把全量流量压给数据库，数据库重启又立刻被新流量打死——这是没有限流降级时重启无效的经典事故链 [2]。持久化恢复只解决数据不丢，不解决命中率：重启后 `keyspace_hits` 从零开始，每一读都是 miss。

### 布隆过滤器：误判率、容量与不可删除

- 布隆过滤器回答「可能存在 / 一定不存在」：无假阴性，有可调的假阳性率；元素只增不删 [7]。
- `BF.RESERVE key error_rate capacity` 建一个单子过滤器；超容量后默认自动扩（追加子过滤器，`EXPANSION` 默认 2），查询性能随子过滤器数量线性劣化；`NONSCALING` 则在超容量时直接报错 [6]。
- 容量公式（官方文档给出）：最优哈希函数数 = `ceil(-ln(error_rate)/ln 2)`；每元素位数 = `-ln(error_rate)/(ln 2)^2`。1% 误判率 ≈ 7 个哈希函数、9.585 bit/元素；0.1% ≈ 10 个、14.378 bit；0.01% ≈ 14 个、19.170 bit [6]。
- 为什么不能删除：一个 bit 被多个 key 共享，清零会连带破坏别的 key 的判定。所以数据会删除的数据集，要么容忍误判不删（查询照常走空值缓存兜底），要么定期重建。判断：重建用「SCAN 全量回源灌入新过滤器 + 原子改名切换」做成双缓冲，避免重建期间查空。

### 互斥重建的竞态细节

- **拿到锁之后再查一次缓存**：等锁期间可能已经有人回填。jetcache 的 `synchronizedLoad` 用 `computeIfAbsent(lockKey)` + `CountDownLatch` 让同 key 只有一个线程回源，其余等待；litellm 的回源拿到每 counter 锁后第一步是重读缓存 [14][16]。
- **锁的过期时间要长于重建耗时**：锁先过期，第二个请求会再进数据库；先完成者用 `DEL` 释放还可能删掉后继者的锁。官方给出的模式是 `SET key token NX PX lease` + 唯一 token + Lua 比对后再删 [3]，锁细节见 `references/redis/distributed-lock.md`。
- **等待者超时怎么办**：jetcache 提供 `penetrationProtectTimeout`，等到超时就自己去查库，避免无限等待拖垮线程池 [14]。判断：等待必须有上限，超时后要么自己回源、要么拿降级值快速失败，二选一按数据库余量定。

### 逻辑过期与定时刷新

逻辑过期把过期时间放进 value（key 本身不设 TTL）：读永远命中，「已过期」只触发一次异步重建，请求拿旧值返回，全程不阻塞。ghost 的缓存实现是同一思路的工程化：命中且剩余 TTL 低于 `refreshAheadFactor` 比例时返回旧值并触发后台刷新（集合去重防重复刷新）[17]。判断：逻辑过期适合「宁旧勿慢」的热点；数据必须新鲜就用互斥重建，慢就慢在回源上。

### 多级缓存为什么能挡热 key 与雪崩

本地缓存不吃 Redis 的网络往返与内存上限，Redis 抖动或宕机时进程内还有一份数据可用 [2]。代价是每个 JVM 一份副本：多实例间的一致性要靠广播失效或短 TTL 兜底，JavaGuide 提醒多级缓存会显著增加维护负担，只在数据稳定、访问量极大的场景（如秒杀）值得 [13]。

### 限流降级怎样保住数据库

限流保证每秒只有固定数量的请求能到达数据库，其余走降级（默认值、友好提示、空值）——数据库活着，系统就没死 [2]。熔断是它的自动形态：resilience4j 的断路器 CLOSED 下统计失败率，达到阈值转 OPEN 直接拒绝，等待 `waitDurationInOpenState`（默认 60s）后进 HALF_OPEN 放行少量试探调用（默认 10 次），成功则回 CLOSED [10]。RateLimiter 按周期发令牌：`limitForPeriod` 个许可 / `limitRefreshPeriod`（默认 50 / 500ns），拿不到令牌最多等 `timeoutDuration`（默认 5s）[11]。

## 4. 参考实现

以下示例自拟。前三段 Java（空值缓存、互斥重建、逻辑过期）用 JDK 21 对着 spring-data-redis 3.5.4 的 jar 编译通过，但没有可用的 Redis 实例，都没有运行过 [24]；Go、SQL、布隆过滤器与 resilience4j 片段未实跑，后两段的方法名对照 Redisson 与 resilience4j 的源码核对过。

### 空值缓存 + TTL 抖动（Java）

```java
// Spring StringRedisTemplate 风格。
import java.time.Duration;
import java.util.Optional;
import java.util.concurrent.ThreadLocalRandom;
import java.util.function.Supplier;

import org.springframework.data.redis.core.StringRedisTemplate;

public class NullSafeCache {
    private static final String NULL_MARKER = "\u0000null"; // 占位符避开正常值域
    private static final Duration BASE_TTL  = Duration.ofMinutes(10);
    private static final Duration NULL_TTL  = Duration.ofSeconds(30);

    private final StringRedisTemplate redis;

    public NullSafeCache(StringRedisTemplate redis) {
        this.redis = redis;
    }

    /** 返回 empty 表示「数据库确认不存在」（空值标记命中，或本次查库为空）。 */
    public Optional<String> getOrLoad(String key, Supplier<Optional<String>> loader) {
        String raw = redis.opsForValue().get(key);
        if (raw != null) {
            return NULL_MARKER.equals(raw) ? Optional.empty() : Optional.of(raw);
        }
        Optional<String> value = loader.get();
        if (value.isEmpty()) {
            // 只有数据库确认不存在才写空值标记；缓存超时等异常必须上抛或走降级，不能当成不存在
            redis.opsForValue().set(key, NULL_MARKER, jitter(NULL_TTL));
        } else {
            redis.opsForValue().set(key, value.get(), jitter(BASE_TTL));
        }
        return value;
    }

    /** TTL 加抖动：在 [base, base + 10%) 内随机，把同批 key 的到期时间打散。 */
    private Duration jitter(Duration base) {
        long delta = (long) (base.toMillis() * 0.10);
        return base.plusMillis(ThreadLocalRandom.current().nextLong(delta + 1));
    }
}
```

Spring Cache 用户可用注解达到同样效果：`unless = "#result == null"` 让 null 不写缓存（unless 在方法调用之后求值、可引用 `#result`）[8]。

### 进程内合并（Go singleflight）

```go
// 示例自拟，未实跑。Do 的合并语义见官方文档：同 key 同时只有一个执行，等待者拿到同一结果 [9]。
var group singleflight.Group

func GetOrLoad(ctx context.Context, key string, load func(context.Context) (string, error)) (string, error) {
	if v, err := cacheGet(key); err == nil {
		return v, nil
	}
	v, err, _ := group.Do(key, func() (any, error) {
		if v, err := cacheGet(key); err == nil { // 拿到执行权后先重查一次缓存
			return v, nil
		}
		val, err := load(ctx)
		if err != nil {
			return nil, err
		}
		cacheSet(key, val, jitter(baseTTL)) // TTL 抖动同上
		return val, nil
	})
	if err != nil {
		return "", err
	}
	return v.(string), nil
}

func jitter(base time.Duration) time.Duration {
	return base + time.Duration(rand.Int64N(int64(base)/10+1))
}
```

### 互斥重建（Java + Redis）

```java
// 加锁与解锁模式取自 Redis 官方 SET 文档的 locking pattern [3]：
// SET key token NX PX lease 抢锁；Lua 比对 token 后才删，防止锁过期后误删后继者的锁。
// loader 约定不返回 null：查不到的数据走上面的空值缓存，不走这条互斥重建。
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import java.util.function.Supplier;

import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.data.redis.core.script.RedisScript;

public class MutexRebuildCache {
    private static final Duration BASE_TTL   = Duration.ofMinutes(10);
    private static final Duration LOCK_LEASE = Duration.ofSeconds(15); // 必须大于 p99 回源耗时
    private static final RedisScript<Long> UNLOCK = new DefaultRedisScript<>(
        "if redis.call(\"get\", KEYS[1]) == ARGV[1] then " +
        "return redis.call(\"del\", KEYS[1]) else return 0 end", Long.class);

    private final StringRedisTemplate redis;

    public MutexRebuildCache(StringRedisTemplate redis) {
        this.redis = redis;
    }

    public String getWithMutex(String key, Supplier<String> loader) throws InterruptedException {
    String lockKey = "cache:lock:" + key;
    for (int i = 0; i < 3; i++) {                       // 等待有上限
        String v = redis.opsForValue().get(key);
        if (v != null) {
            return v;
        }
        String token = UUID.randomUUID().toString();
        if (Boolean.TRUE.equals(redis.opsForValue().setIfAbsent(lockKey, token, LOCK_LEASE))) {
            try {
                v = redis.opsForValue().get(key);       // 拿到锁后再查一次缓存
                if (v == null) {
                    v = loader.get();
                    redis.opsForValue().set(key, v, jitter(BASE_TTL));
                }
                return v;
            } finally {
                redis.execute(UNLOCK, List.of(lockKey), token);
            }
        }
        Thread.sleep(50 + ThreadLocalRandom.current().nextLong(50)); // 等待也要抖动，防羊群
    }
    return loader.get(); // 等锁超时的兜底：自己查库；也可改为返回降级值快速失败
}

    /** TTL 加抖动：在 [base, base + 10%) 内随机，写法同 NullSafeCache。 */
    private Duration jitter(Duration base) {
        long delta = (long) (base.toMillis() * 0.10);
        return base.plusMillis(ThreadLocalRandom.current().nextLong(delta + 1));
    }
}
```

单实例 + Spring Cache 时，`@Cacheable(sync = true)` 让缓存提供方锁住条目、同一时刻只有一个线程计算值，其余阻塞等待更新完成；这是可选特性，需 CacheManager 支持（核心框架自带的都支持）[8]。判断：sync 是 JVM 内的锁，多实例部署下每个实例仍会各回源一次。

### 逻辑过期 + 异步重建（Java）

```java
// key 不设 TTL，过期时间写在 value 里；读永远命中，过期只触发异步重建。
import java.time.Duration;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Supplier;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.data.redis.core.script.RedisScript;

public final class LogicalTtlCache {
    private static final long TTL_MILLIS = Duration.ofMinutes(10).toMillis();
    private static final Duration LOCK_LEASE = Duration.ofSeconds(15); // 必须大于 p99 回源耗时
    private static final RedisScript<Long> UNLOCK = new DefaultRedisScript<>(
        "if redis.call(\"get\", KEYS[1]) == ARGV[1] then " +
        "return redis.call(\"del\", KEYS[1]) else return 0 end", Long.class);

    public record Entry(String data, long expireAtMillis) {}

    private final StringRedisTemplate redis;
    private final ObjectMapper mapper = new ObjectMapper();
    private final ExecutorService rebuildExecutor = Executors.newSingleThreadExecutor(); // 本实例重建串行化
    private final Set<String> rebuilding = ConcurrentHashMap.newKeySet();                // 本实例在途的重建

    public LogicalTtlCache(StringRedisTemplate redis) {
        this.redis = redis;
    }

    public String get(String key, Supplier<String> loader) {
        Entry e = readEntry(key);
        if (e == null) {
            return loader.get(); // 冷启动没有旧值可返回，只能同步回源（配合互斥锁）
        }
        if (e.expireAtMillis() < System.currentTimeMillis()) {
            triggerAsyncRebuild(key, loader);
            return e.data();     // 先返回旧值，请求不阻塞
        }
        return e.data();
    }

    private void triggerAsyncRebuild(String key, Supplier<String> loader) {
        if (!rebuilding.add(key)) {
            return;               // 本实例已有一次重建在排队或执行，不再追加任务
        }
        try {
            rebuildExecutor.execute(() -> {
                try {
                    rebuild(key, loader);
                } finally {
                    rebuilding.remove(key);
                }
            });
        } catch (RuntimeException e) {
            rebuilding.remove(key); // 执行器已关闭之类的情况：让下一次读还能重试
            throw e;
        }
    }

    private void rebuild(String key, Supplier<String> loader) {
        String lockKey = "cache:lock:" + key;
        String token = UUID.randomUUID().toString();
        if (!Boolean.TRUE.equals(redis.opsForValue().setIfAbsent(lockKey, token, LOCK_LEASE))) {
            return;               // 跨实例只重建一次：别的实例正在重建
        }
        try {
            redis.opsForValue().set(key,
                    serialize(new Entry(loader.get(), System.currentTimeMillis() + TTL_MILLIS)));
        } finally {
            redis.execute(UNLOCK, List.of(lockKey), token);
        }
    }

    private Entry readEntry(String key) {
        String json = redis.opsForValue().get(key);
        if (json == null) {
            return null;
        }
        try {
            return mapper.readValue(json, Entry.class);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("缓存值损坏：" + key, e); // 损坏的值不能当成命中
        }
    }

    private String serialize(Entry entry) {
        try {
            return mapper.writeValueAsString(entry);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }
}
```

两级去重各有分工：进程内的 `rebuilding` 集合保证本实例同一个 key 只排一次重建（否则热点 key 过期后的十几秒里，每个读请求都会往单线程执行器里塞一个任务）；Redis 锁保证跨实例只重建一次。锁的租约仍要大于回源耗时，否则两次重建的结果可能先后覆盖。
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

### 数据库兜底的熔断与限流（resilience4j）

```java
// 配置项与默认值取自 resilience4j 文档与源码（见代码块后的说明）。
CircuitBreakerConfig cb = CircuitBreakerConfig.custom()
        .failureRateThreshold(50)                          // 默认 50%：失败率达标即熔断
        .waitDurationInOpenState(Duration.ofSeconds(60))   // 默认 60s，OPEN 期间直接拒绝
        .permittedNumberOfCallsInHalfOpenState(10)         // 默认 10 次试探
        .minimumNumberOfCalls(20)                          // 默认 100；小流量必须调小，否则永远统计不满
        .slidingWindowSize(20)                             // 默认 100（计数窗口）
        .build();

RateLimiterConfig rl = RateLimiterConfig.custom()
        .limitForPeriod(200)                       // 每周期放行数（默认 50），按数据库余量定
        .limitRefreshPeriod(Duration.ofSeconds(1)) // 默认 500ns
        .timeoutDuration(Duration.ofMillis(50))    // 等令牌上限（默认 5s），缓存回源要改小、快速失败
        .build();
```

上面两段配置里写「默认」的数值，同时对照了 resilience4j 文档 [10][11] 与源码里的默认常量 [12]；接入前对着自己用的版本再核一遍。

### 重启后的预热

```
# 示例自拟，未实跑。重启后 Redis 是空的，没有 key 可扫：热点清单必须来自 Redis 之外，
# 例如每天离线统计出的「昨日 Top N 商品」表。预热时限速回源：
#   对清单里的每个 id：读库 → SET product:hot:{id} <json> EX <30m ± 10%>
#   回源限速（如每秒 200 条），避免预热本身把数据库打爆。
# 日常巡检或清理才在 Redis 里遍历：SCAN 0 MATCH product:hot:* COUNT 500
# COUNT 只是提示值，默认 10 [21]，巡检可调大。不要用 KEYS —— O(N) 全库扫描，
# 官方明确警告不要在常规代码中使用，遍历用 SCAN [22]。
```

## 5. 真实项目怎么做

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

证据笔记如实记录的三点：业务仓库里没有找到「缓存 TTL 字面加随机量」的写法，只有按同一思路错峰的实现（ghost、litellm、canvas，见上表）；「查不到就写空值」的字面写法也没有，最接近的是 canvas 的 1 秒失败冷却与 litellm 的「为 0 也回填」，字面开关只有 jetcache 的 `cacheNullValue`；布隆过滤器在业务代码里零命中，可引的只有 Redisson 的实现与文档 [7]。

## 6. 常见坑

**AI 最常写错的**

1. 空值缓存不设过期时间。错：`redis.set(key, "")`。对：`redis.opsForValue().set(key, NULL_MARKER, Duration.ofSeconds(30))`——永久标记会让插入的新数据永远读不到，还会持续占内存 [2]。
2. 把缓存异常当成「数据不存在」写空值。错：`catch (Exception e) { cache.set(key, NULL_MARKER, ttl); return null; }`——缓存超时意味着「不知道」，不是「没有」；对：空值只在数据库明确返回查无此行时写（JavaGuide 也把这一条列为红线）[13]。
3. 用空值缓存硬扛随机不存在 key 的攻击。攻击者每次换 key，空值标记无上限增长，最终触发淘汰把正常 key 挤出去 [1]。对：校验 + 布隆过滤器挡在缓存之前 [2]。
4. 重建时拿到锁不再查一次缓存。错：`if (tryLock()) { db.load(); cache.set(); }`。对：拿锁后先 `get(key)`，命中直接返回——等锁期间多半已有人回填（litellm、jetcache 都是这么写的）[14][16]。
5. 互斥锁的过期时间短于重建耗时。错：`setIfAbsent(lock, token, 3, SECONDS)` 而回源要 10 秒——锁先过期，第二个请求也进数据库，先完成者 `DEL` 时删的还是后继者的锁。对：lease ≥ p99 回源耗时，或用带续期的锁（见 `references/redis/distributed-lock.md`）。
6. 所有 key 用同一个固定过期时间。错：批任务写入的 key 统一 `EXPIRE key 3600`。对：TTL 加随机抖动，或按 key hash 出确定性偏移错峰（ghost 的确定性偏移写法）[17]。
7. 布隆过滤器只建不更。错：启动时全量灌入，之后新增数据不 `BF.ADD`——新数据被过滤器误拦，正常用户查不到。对：写路径同步 add，容量到顶按重建计划双缓冲切换 [6][7]。
8. 用单机锁挡多实例的击穿。错：`synchronized` / `ReentrantLock` 包住回源——每个实例各放一个请求到数据库。对：多实例用 Redis 分布式锁；或明确接受「每实例一次」的 singleflight 语义并确认数据库扛得住 N 倍 [9]。
9. 空值标记挡住新插入的数据。错：插入数据后什么都不做，标记还在 TTL 内。对：写路径成功后 `DEL` 该 key（先库后删，mall 的写法）[18]。
10. `SETNX` 不带过期、不带唯一 token。错：`setIfAbsent(lockKey, "1")` + finally `delete(lockKey)`——持锁方崩溃就死锁，且会删掉别人的锁。对：`SET key token NX PX lease` + Lua 比对 token 后删除 [3]。
11. 等锁没有超时。错：`while (!tryLock()) Thread.sleep(50);`——热点 key 回源慢时线程池被占满，故障从数据库转移到应用。对：等锁上限 + 超时降级（jetcache 的 `penetrationProtectTimeout` 同思路）[14]。
12. 预热或批量清理用 `KEYS`。`KEYS` 是 O(N) 全库扫描，官方明确警告不要在常规代码中使用 [22]。对：`SCAN` 游标分批 [21]。

**线上最常出事的**

1. 现象：凌晨整点数据库 CPU 尖刺几十秒，每天同一时间出现。根因：同一批预热的 key 用了固定 TTL，绝对时间戳到期即集体 miss（过期时间本就是绝对时刻）[4]。修法：TTL 打散 + 预热错峰。
2. 现象：被扫描攻击后数据库慢查询堆积、连接池耗尽。根因：不存在 key 永远 miss，每次都打库 [2]。修法：入口校验 + 空值缓存 + 布隆过滤器，量级再高在网络层封。
3. 现象：大促热点 key 失效瞬间数据库连接数暴涨。根因：击穿无互斥，所有请求同时回源。修法：互斥重建或逻辑过期，热点常驻则定时刷新。
4. 现象：Redis 重启或主从切换完成后数据库 QPS 直接顶满，比故障期间更危险。根因：冷缓存 + 无限流，全量读直接压库（重启后被二次打死的事故链）[2]。修法：限流降级预案 + 预热，把「命中率恢复速度」做成监控。
5. 现象：上线布隆过滤器后，新注册用户登录必报「用户不存在」。根因：过滤器建好后写路径没有同步 add [6]。修法：写路径同步 add + 重建方案；应急先把过滤器下线（它只该是优化，不能是唯一判据）。
6. 现象：写入缓存开始报错，业务写入失败。根因：`maxmemory` 打满且策略是默认 `noeviction`，写入被拒绝 [1][5]。修法：缓存用途配 `allkeys-lru` 或扩容，并确认写入的数据都可重算。

## 7. 怎么验证

以下命令与语句未实跑（本机无 Redis 实例），输出列与默认值以官方文档为准。

观测面：

- **命中率与淘汰**：`INFO stats` 读 `keyspace_hits`、`keyspace_misses`、`evicted_keys`、`expired_keys`，命中率 = hits ÷ (hits + misses) × 100 [1]；`evicted_keys` 持续增长说明内存压力在挤掉正常 key。
- **慢命令**：`SLOWLOG GET 10`。慢日志只记命令执行耗时（不含网络 IO），阈值 `slowlog-log-slower-than` 默认 10000 微秒（10ms），容量 `slowlog-max-len` 默认 128 [23][5]。
- **应用侧指标**（自己打点，Redis 侧看不到）：回源次数（按 key 维度）、singleflight 合并比例、等锁时长直方图、逻辑过期的异步重建队列长度。
- **数据库侧**：每秒查询数、活跃连接数——这是三条问题链的最终受害者指标。

压测「同一个 key 过期瞬间高并发」：

1. `SET hot:key <value> EX 2`，TTL 取 2 秒；
2. 用固定并发（如 500）从过期前 1 秒持续打到过期后 5 秒；
3. 数数据库侧同一条查询的执行次数（应用回源计数器最直观）：无防护 ≈ 并发数；进程内合并（单实例）≈ 1；分布式互斥 ≈ 锁重建次数；
4. 对照实验：同一压测分别在全合并、纯互斥、无任何防护三种配置下跑，得到数据库被打次数的量级差异，写进容量文档。

故障演练（重启 Redis 看数据库负载）：

1. 低峰期执行，先确认数据库侧限流/熔断规则已生效；
2. 对测试环境 Redis 执行重启（或 `FLUSHALL` 模拟冷缓存），观察：数据库每秒查询数峰值、应用 P99 延迟、命中率回到稳态的时间；
3. 验证两件事：限流把数据库 QPS 压在阈值内（对应 resilience4j 的 `limitForPeriod` 配置 [11]）；预热把命中率拉回稳态的耗时在可接受范围；
4. 记录演练结果作为容量基线；生产演练要给数据库留应急出口（可直接关闭入口限流的 kill switch）。

## 8. 什么时候不该这么做

- **量级不够**：数据库能扛住全量 miss 的系统，布隆过滤器、互斥重建、多级缓存都是负收益——每个机制自带故障模式（误判、锁故障、一致性广播），复杂度要先付。
- **数据删除频繁**：布隆过滤器不可删除 [7]，删多的数据集只能靠定期重建，运维成本先算清；空值缓存同样会被频繁更新搅乱，这类数据更适合短 TTL 直查。
- **强一致读**：逻辑过期返回旧值不满足强一致；需要「读到刚写入的值」的场景要么不缓存，要么写路径显式失效并接受击穿防护的复杂度。
- **写多读少**：缓存本身收益有限而一致性成本高，问题归属「缓存读写策略」与「缓存与数据库的一致性」专题，本文不展开。
- **小流量系统配默认熔断**：resilience4j 的 `minimumNumberOfCalls` 默认 100，调用频率到不了 100 次的窗口永远不熔断——不是不需要熔断，而是要先把统计窗口调到能触发。
- **内存预算紧张又面临随机攻击**：空值缓存的 key 数无上限，此时它不是防线是负债；校验 + 布隆过滤器才在正确的层上。

## 面试追问

- 三者的一句话区别与第一优先解法？→ 雪崩=集中失效（TTL 打散）、穿透=不存在数据永远 miss（空值缓存+布隆）、击穿=热点失效瞬间并发回源（互斥重建/逻辑过期）（见「方案对比」）
- 布隆过滤器误判率怎么算、为什么不能删除？→ 最优哈希数 `ceil(-ln p/ln 2)`、每元素 `-ln p/(ln 2)^2` bit，1% 误判约 9.585 bit/元素；bit 被多 key 共享所以不可删，重建走双缓冲（见「原理」）[6][7]
- 互斥重建有哪些竞态细节？→ 拿锁后重查缓存、锁 lease 要覆盖 p99 回源耗时、等待者必须有超时出口（见「原理」与「常见坑」）[3][14][16]
- 逻辑过期和定时刷新怎么选？→ 宁旧勿慢选逻辑过期（读不阻塞拿旧值）；更新频繁或回源慢的热点选定时刷新，刷新本身要拿分布式锁（见「原理」）[2][17]
- 本地缓存为什么能挡雪崩，多实例一致性怎么办？→ 不吃 Redis 的网络与容量上限，Redis 挂了进程内还有数据；一致性靠广播失效或短 TTL 兜底，维护成本高所以只在热数据上用（见「原理」）[2][13]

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
