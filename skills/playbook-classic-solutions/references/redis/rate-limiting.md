# 全局唯一 ID 与限流：主键形态决定索引性能，限流是分层防御系统

> 解决什么问题：分库分表/多节点后自增主键不再全局唯一，主键形态还影响索引局部性、可排序性与可枚举性；限流则要保护服务不被突发流量与重试风暴打垮。
> 何时读：做主键/发号器选型、给对外 API 设计 ID 与限流、评估限流库；或准备「Snowflake 时钟回拨」「令牌桶和漏桶区别」类面试题。
> 状态：草稿（内容自后端工程技能迁入，待按方案库模板补全）

## 先判断规模与威胁模型

- **ID 需要什么**：全局唯一是底线；其次按需回答四个问题——要不要按时间排序（订单列表、游标分页）、索引局部性要求多高（写入吞吐）、多长（索引与内存开销）、对外是否可枚举（订单量泄露）。
- **ID 防谁**：防时钟回拨（趋势递增 ID 的时间部分倒流）、防 workerID 冲突（两台机器发出相同 ID）、防 ID 可枚举被爬（判断：可排序 ID 天然泄露规模，见「常见坑」）。
- **限流防谁**：防恶意刷量、防正常用户的突发重试、防自己代码的重试风暴。限流的目的是保住系统可用性，不是精确计费——所以 fail-open 与降级比算法精度更重要 [5]。
- **限流的口径先于算法**：按谁限（用户/租户/IP/接口）、限多少、超了怎么办（拒绝/排队/降级）——这三个答案定了，算法只是实现细节（判断）。
- **发号器的可用性**：号段模式依赖 DB 可用，Snowflake 无中心但要管 workerID，UUIDv7 无任何外部依赖；对「发号器挂了业务就得停」敏感的系统优先无中心方案（判断）。
- **小规模别过度设计**：单库单表用自增主键就够；单实例限流用进程内令牌桶就够。分布式发号与分布式限流都是容量上来之后的功课（判断）。

## 方案对比

判断：选型先回答「ID 用在哪」——数据库主键看局部性，对外标识看可排序与可枚举性，两者常常分开选不同的方案。

### 全局唯一 ID

| 方案 | 有序性 | 长度 | 索引局部性 | 适用场景 |
| --- | --- | --- | --- | --- |
| 数据库自增 / 号段 | 全局递增 | 8 字节 | 最优 | 单点 DB 可用性内；号段模式可横向缓冲 [3] |
| Snowflake | 毫秒级趋势递增 | 8 字节 | 好 | 无中心、高 QPS 发号；需处理时钟回拨与 workerID 分配 [3] |
| UUIDv4（纯随机） | 无 | 16 字节（36 字符） | 差：随机插入 | 不做主键的关联标识；RFC 9562 明确安全能力型场景用 v4 [1] |
| UUIDv7 | 毫秒级单调可选（含 counter 机制） | 16 字节（36 字符） | 好：RFC 明示与随机插入可有数量级差距 [1] | 要「时间可排序 + 分布式生成 + 标准」 |
| ULID | 毫秒级单调（同毫秒可递增） | 16 字节（26 字符文本） | 好 | 文本环境友好、想肉眼读时间 [2] |
| 业务前缀 + 随机 | 无 | 可变长字符串 | 中 | 多类型对象 API，ID 自带类型信息（该设计出自 Stripe 文章，本次未能核实原文，属设计转述） |

### 限流

| 方案 | 一致性/精度 | 性能 | 复杂度 | 适用场景 |
| --- | --- | --- | --- | --- |
| 固定窗口计数器 | 边界突刺：窗口切换双倍流量 | 最低开销 | 低 | 粗粒度保护、配额 |
| 滑动窗口（计数器数组/对数桶） | 平滑无突刺 | 中 | 中 | API 网关常见折中 |
| 漏桶（恒定速率出队） | 输出速率严格恒定 | 中 | 中 | 整流：对外调用节奏 |
| 令牌桶（速率 + 突发容量） | 允许受控突发 | 高，无状态可本地化 | 低-中 | 绝大多数 API 限流（Stripe、Bucket4j、x/time/rate）[5][7][8] |
| GCRA（虚拟调度漏桶变体） | 精确，单键单值（TAT） | 高：一次 Lua 往返 | 中 | Redis 分布式限流（redis_rate）[9] |

## 推荐方案与数据模型

### ID 选型决策

- **内部数据库主键**：优先 64-bit 趋势递增（Snowflake）或号段模式，索引局部性好、join 便宜（判断：索引大小是主键选型的第一性约束）。
- **对外 API 标识**：UUIDv7 或 ULID，时间可排序又不可枚举计数；敏感场景（安全凭证）用 UUIDv4——RFC 9562 §8 强调 UUID 不可当安全能力，v4 才适合敏感场景 [1]。
- **号段模式**（发号服务）：建表范式来自 Meituan Leaf 的 `leaf_alloc`（`biz_tag` 主键 + `max_id` + `step`，见其 README 内嵌建表 SQL）[3]，改写为通用示例：

```sql
CREATE TABLE id_segment (
  biz_tag     VARCHAR(128) PRIMARY KEY,  -- 业务线隔离：各业务步进互不影响，也不互相拖垮
  max_id      BIGINT       NOT NULL DEFAULT 1,   -- 当前已发到的游标，一次取号直接跳 step
  step        INT          NOT NULL DEFAULT 1000, -- 每次 DB 交互摊销的号数：太小 DB 压力大，太大重启跳号多
  description VARCHAR(256) NOT NULL DEFAULT '',
  update_time TIMESTAMP    NOT NULL
);
```

### UUIDv7 与 ULID 的关键设计

- UUIDv7 布局：`unix_ts_ms(48) | ver(4)=0111 | rand_a(12) | var(2)=10 | rand_b(62)`；`rand_a/rand_b` 可放亚毫秒时间片与单调 counter（RFC 给出固定长度计数器与 monotonic random 两种方法，counter 建议 12-42 bit、每 tick 随机播种并带 rollover guard）；§6.9 要求 CSPRNG；§6.11 明确按不透明字节排序即可改善数据库索引局部性，性能差异原文称可达数量级 [1]。
- ULID：128-bit 兼容 UUID；48-bit 毫秒时间戳 + 80-bit CSPRNG 随机；规范字符串 26 字符 Crockford Base32（排除 I/L/O/U），字典序 = 时间序 [2]。

### 限流的 Redis 键设计

```
rate:bucket:{subject}    # 令牌桶：string 存 (tokens, last_refill_ts)，Lua 内惰性补充
rate:gcra:{subject}      # GCRA：单值存理论到达时间 TAT，判定 + 写回一次完成 [9]
rate:fixed:{subject}:{window_start}   # 固定窗口：INCR + EXPIRE，注意两步写的坑（见「常见坑」）
```

- 判定与计数必须放进 Lua 脚本保证原子；**时间取 Redis 服务端时钟**，规避应用机之间的钟差（redis_rate 即此做法）[9]。
- Java 参考实现 Bucket4j：`Bandwidth`（容量 + `Refill` 策略）组合成 `BucketConfiguration`，同一桶可配多条带宽（如「每分钟 1000 且每秒 10」）；同仓库提供 Redis/Hazelcast 等分布式后端集成（分布式语义由后端保证）[7]。
- Go 参考实现 `golang.org/x/time/rate`：`rate.Limit`（每秒事件数）+ burst，惰性计算、无后台线程；`Wait/Allow/Reserve` 分别对应阻塞、探测、预留 [8]。
- **key 的 subject 选谁**：防刷用 IP 或设备指纹，商业配额用租户，账号安全用用户——口径混用会误伤正常大客户（判断）。

自拟的令牌桶 Lua 骨架（思路同 redis_rate：服务端时钟 + 脚本原子）[9]：

```lua
-- KEYS[1] = rate:bucket:{subject}；ARGV：burst（容量）、rate（每秒补充）、n（本次消耗）
-- 1) 读出 (tokens, last_ts)，按流逝时间惰性补充令牌，上限 burst
-- 2) tokens >= n 则扣减并写回新状态，返回放行
-- 3) 否则返回拒绝与下次可用时间，供客户端计算 Retry-After
-- 全过程单脚本原子执行；当前时间取 Redis 服务端钟，不用应用机钟
```

## 关键流程

### 发号

1. **号段模式**：服务启动时按 `biz_tag` 取一段（`max_id += step`）放内存双 buffer 消化 DB 抖动；当前 buffer 消耗过半即异步取下一段（判断：双 buffer 是 Leaf 的核心工程手段）[3]。
2. **Snowflake 模式**：workerID 由 ZooKeeper 注册分配；Leaf README 警告其「直接取第一张网卡 IP 解析 workerID」在容器/多网卡环境会浪费号段 [3]。
3. **时钟回拨**：NTP 步进、虚拟机挂起都会触发；处理手段是回拨检测、等待、借用未来位或改单调钟语义（判断：三选一按业务对重复 ID 的容忍度定）。
4. **UUIDv7 生成**：毫秒时间戳 + counter 保证同毫秒递增；直接用标准库/成熟库实现，不要自己发明「时间戳+随机」却漏掉同毫秒并发递增（判断）[1]。
5. **号段发号的连续性**：服务重启会丢弃内存号段产生跳号；对内主键无害，但对外不能拿 ID 连续性做任何业务判断（判断）。
6. **双 buffer 的兜底**：异步取号线程失败时要能退化为同步取号，否则 buffer 耗尽直接拒发（判断：Leaf 双 buffer 思路的工程补充）[3]。

### 限流请求处理

1. 请求到达 → 组装 key（用户/租户/IP 按业务定）→ Lua 脚本原子判定 + 计数，时间用 Redis 服务端钟 [9]。
2. 被拒返回清晰错误码：限流用 429，过载削减用 503——两者语义不同，客户端重试策略也不同 [5]。
3. Redis 挂了必须 fail-open：限流器不能连 API 一起打死；配 kill switch 可随时关闭限流，新策略先 dark launch 观察再生效 [5]。
4. 分层防御（Stripe 四件套）：request rate limiter（每用户 N req/s，容忍短暂突发）→ concurrent requests limiter（限制在途请求数，保护重端点免遭重试风暴）→ fleet usage load shedder（按方法重要性保留容量）→ worker utilization load shedder（事故期按优先级分层削减，缓慢增减防 flapping）[5]。
5. 分布式精度现实：Cloudflare 官方文档承认「检测请求与更新计数器之间最多几秒延迟」，且计数按数据中心计而非全局聚合——绝对精度换延迟与可用性是产品级取舍 [6]。

## 常见坑

**ID**

- UUIDv4 当主键：B+ 树随机插入、页分裂、缓存命中率下降——RFC 9562 §6.11 的动机 [1]。
- 自己发明「时间戳+随机」主键却没处理同毫秒并发递增，排序退化；用 v7 的 counter 机制 [1]。
- Snowflake 时钟回拨没兜底；workerID 放任自流（Leaf 的网卡 IP 方案在容器环境浪费 ID 段）[3]。
- 号段模式 DB 单点：step 太小 DB 压力大、太大重启后跳号严重；双 buffer 与多 biz_tag 是缓解不是根治 [3]。
- 可排序 ID 天然可枚举（订单量泄露）：对外暴露要加一层短随机或不透出 ID（判断）。
- 原始 Snowflake 仓库已归档只读（2021-09-18），其许可证本次未核实；Twitter 原始实现的精确位布局（常见说法 41/10/12）在本次调研未从一手来源核对，引用时只说「毫秒时间戳 + 机器号 + 序列」的定性结构即可 [4]。

**限流**

- 把限流做成 fail-closed：Redis 一挂全站 503（Stripe 明确建议 fail-open + kill switch）[5]。
- `INCR` + `EXPIRE` 两步写：崩溃或窗口边界会产生永久计数键或漏计，应放进 Lua 一步完成 [9]。
- 固定窗口在整点/整分被定时任务打穿（双倍突刺）。
- 只限请求数不限并发数：慢查询堆积时请求数不高照样打垮——Stripe 的 concurrent limiter 就为此设计 [5]。
- 分布式桶的 TTL 与窗口不对齐、时钟回拨导致桶瞬时空或满。
- 给重试风暴加限流但不带 jitter，越限越齐 [5]。
- 重试风暴的根治在客户端：指数退避 + 抖动 + 幂等键三件套，服务端限流只是最后闸门（判断）。

## 面试追问

- Snowflake 结构与三大问题？→ 趋势递增但不保证严格单调；时钟回拨、workerID 分配、序列耗尽（见「关键流程·发号」「常见坑」）[3]
- UUIDv7 相比 v4/v1 的取舍？单调 counter 怎么工作？→ 48-bit 毫秒时间戳 + counter 两种方法 + CSPRNG 要求（见「UUIDv7 与 ULID」）[1]
- 号段模式与 Snowflake 怎么选？→ 可用性（号段依赖 DB）、有序性（号段严格递增）、部署复杂度（Snowflake 无中心但要管 workerID）（见「方案对比」「发号」）[3]
- UUIDv7/ULID 为什么对 B+ 树友好？→ 按字节排序改善索引局部性，RFC 原文称与随机插入可有数量级差距（见「方案对比」）[1]
- 令牌桶和漏桶的本质区别？→ 突发 vs 整流；GCRA 为什么单键单值就够（TAT 虚拟调度）（见「方案对比」「限流的 Redis 键设计」）[9]
- 限流、熔断、load shedding 怎么分工？→ Stripe 四件套：速率、并发、舰队配额、worker 分层，加 fail-open 与 dark launch（见「限流请求处理」）[5]
- Redis 限流的时间取谁的钟？→ 服务端时钟规避应用机钟差（见「限流的 Redis 键设计」）[9]
- 8 字节 BIGINT 主键与 36 字符 UUID 在索引与 join 上的差距怎么估？→ 行宽、二级索引都要带主键、buffer pool 命中率三处放大（判断，见「方案对比」）

## 来源

- [1] [doc] RFC 9562 — Universally Unique IDentifiers (UUIDs)（IETF Standards Track，2024-05，废止 RFC 4122）。v7 位布局、单调 counter 方法、§6.9 CSPRNG、§6.11 索引局部性、§8 安全注意事项。https://www.rfc-editor.org/rfc/rfc9562
- [2] [oss] ulid/spec，GPL-3.0。ULID 规范：48-bit 毫秒时间戳 + 80-bit 随机、26 字符 Crockford Base32。https://github.com/ulid/spec
- [3] [oss] Meituan-Dianping/Leaf，Apache-2.0（未 archived）。`README.md` 内嵌 `leaf_alloc` 建表 SQL 与双 buffer 说明；`leaf-core/`、`leaf-server/`、`leaf-server/src/main/resources/leaf.properties`。号段/Snowflake 双模式、ZK workerID、网卡 IP 坑、README 实测约 5w QPS。https://github.com/Meituan-Dianping/Leaf
- [4] [oss] twitter-archive/snowflake，仓库已归档（2021-09-18，只读），**许可证未核实**。`snowflake-2010` tag 为 2010 原始实现；原始博客与精确位布局未从一手来源核对。https://github.com/twitter-archive/snowflake
- [5] [doc] Stripe 工程博客 — Scaling your API with rate limiters（Paul Tarjan，2017-03-30）。集中式令牌桶（Redis）、四层限流/削减器、fail-open、429 vs 503、kill switch、dark launch。https://stripe.com/blog/rate-limiters
- [6] [doc] Cloudflare 官方文档 — Rate limiting rules (WAF)。characteristics 计数、最多几秒的计数延迟、按数据中心计数、套餐窗口限制。https://developers.cloudflare.com/waf/rate-limiting-rules/
- [7] [oss] bucket4j/bucket4j，Apache-2.0（master）。核心：`bucket4j-core/src/main/java/io/github/bucket4j/`（`Bucket.java`、`Bandwidth.java`、`Refill.java`、`BucketConfiguration.java` 等）；分布式后端 Lua/事务细节未逐字核对。https://github.com/bucket4j/bucket4j
- [8] [oss] golang/time，BSD-3-Clause（master）。`rate/rate.go`（同目录 `rate_test.go`、`sometimes.go`）。惰性令牌桶、Wait/Allow/Reserve 语义。https://github.com/golang/time
- [9] [oss] go-redis/redis_rate，BSD-2-Clause（default branch: v10）。`lua.go`（内嵌 Lua）+ `rate.go`。GCRA（基于 rwz/redis-gcra）、单键单值 TAT、Lua 原子、要求 Redis 3.2+。https://github.com/go-redis/redis_rate

## 延伸阅读

- 专栏《后端存储实战课》
- 专栏《Redis核心技术与实战》
