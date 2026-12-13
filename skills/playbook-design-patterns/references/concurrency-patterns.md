# 并发模式：Go 与 Java 对照

**解决什么问题**：并发协作的九个标准问题——要不要并发、pipeline、worker pool、超时与取消、并发错误收集、重复请求合并、限流、幂等与重试、锁还是 channel。每节先讲取舍再给代码。

**何时读**：写出第一个 `go func` 之前；排查 goroutine 泄漏、下游被打爆、缓存击穿、超时不生效时；把 Java JUC 经验迁移到 Go（或反向）时。

## 一、先回答：要不要并发

并发 ≠ 更快。并发是「处理结构」，并行是「同时执行」，两者不能混为一谈；以为并发总是更快是常见错误 [9]。判断依据：

- **I/O 密集**（调下游、查库、读文件）：并发有价值，等待时间可以重叠。
- **CPU 密集**：加 goroutine/线程只增加调度和切换开销，收益封顶于核数 [9]。
- **顺序依赖**（后一步需要前一步的完整结果）：并发化需要拆步骤，先确认拆得开。

何时不该并发：共享可变状态多到锁的复杂度超过收益时；任务本身小于调度开销时（微任务批量化优先）。Go 并发还有一条隐性成本：goroutine 不会被垃圾回收，泄漏的 goroutine 永远占着内存和句柄——启动它之前必须知道它何时退出 [1][9]。

## 二、pipeline：用 channel 串起阶段

Go 官方博客对 pipeline 的非正式定义：由 channel 连接的一系列阶段（stage），每个阶段是运行同一函数的一组 goroutine，从上游 channel 收值、变换、向下游 channel 发值 [1]。

- **fan-out**：多个 goroutine 从同一 channel 读取直到它关闭，把工作分发给一组 worker 以并行化 CPU 和 I/O [1]。
- **fan-in**：一个函数从多个输入 channel 读取（多路复用到一个 channel），直到所有输入关闭 [1]。

为什么必须显式取消：当下游提前退出、不再接收时，上游发送 goroutine 会永久阻塞——这就是泄漏。核心机制是对已关闭 channel 的接收总能立即返回零值，所以「关闭一个 channel」可以作为向任意数量 goroutine 广播 done 信号的机制 [1]。两条构建准则：阶段在所有发送完成后关闭出站 channel；阶段持续接收直到入站 channel 关闭或发送方被解除阻塞（缓冲足够，或显式通知放弃）[1]。

```go
func gen(nums ...int) <-chan int {
    out := make(chan int)
    go func() {
        defer close(out)
        for _, n := range nums {
            select {
            case out <- n:
            case <-done:
                return
            }
        }
    }()
    return out
}
```

## 三、worker pool：有界并行

问题：`for` 循环里每个元素开一个 goroutine，任务量大时瞬间打爆下游或内存。解法是固定数量的 worker 从队列取活。Go 惯用 `errgroup`：`Go(f)` 提交任务、`SetLimit(n)` 限制活跃 goroutine 数、`Wait()` 等待并返回第一个非 nil 错误；`WithContext` 派生的 context 在首次出错或 Wait 返回时取消 [4]。

```go
g, ctx := errgroup.WithContext(ctx)
g.SetLimit(8)

for _, u := range urls {
    g.Go(func() error {
        return fetch(ctx, u)
    })
}
if err := g.Wait(); err != nil {
    return fmt.Errorf("fetch: %w", err)
}
```

取舍：`SetLimit` 有界但不保序（完成顺序不定，结果要自己按索引归位）；`TryGo` 在满载时直接拒绝而不是排队。何时不该：任务量小到一次全开也没压力时，pool 是仪式；需要严格 FIFO 顺序处理时用单 worker 或显式队列。

## 四、context：超时与取消的标准协议

`context.Context` 携带 deadline、取消信号和请求级数据，方法并发安全 [2]。四个方法：`Done()` 返回取消时关闭的 channel；`Err()` 说明取消原因；`Deadline()` 返回取消时间；`Value()` 取请求级数据 [2]。

- Context 组成树：`WithCancel`/`WithTimeout` 派生子 context，父取消时所有派生子一起取消 [2]。这正好对应请求作用域：外层请求超时，内层所有下游调用同步放弃。
- Context 故意没有 Cancel 方法，取消权只能由派生函数返回的 `CancelFunc` 持有——子操作不能取消父操作 [2]。
- Google 内部约定沿调用链把 context 作为第一个参数传递 [2]；把 context 存进 struct 是被官方后续文章点名反对的做法（该建议出自博客的进一步阅读链接，本文未直接核对其正文，判断按第一参数传递）[2]。
- 何时不该：纯后台、与请求无关的常驻任务用 `context.Background()`；不要把无关的超时值塞进与请求生命期不匹配的层。

```go
ctx, cancel := context.WithTimeout(reqCtx, 3*time.Second)
defer cancel()

req, _ := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
resp, err := http.DefaultClient.Do(req)
```

## 五、singleflight：合并同 key 的并发请求

问题：热门 key 缓存过期瞬间，成百上千个请求同时打到数据库（缓存击穿）。`golang.org/x/sync/singleflight` 提供「重复函数调用抑制」：同一个 key 并发调用只有一个在执行，其余等待并共享同一结果；`Do` 返回 `shared` 标志，`DoChan` 返回 channel 版本，`Forget` 主动丢弃 key [7]。

```go
var g singleflight.Group

func GetUser(ctx context.Context, id string) (*User, error) {
    v, err, _ := g.Do("user:"+id, func() (any, error) {
        return loadUserFromDB(ctx, id)
    })
    if err != nil {
        return nil, err
    }
    return v.(*User), nil
}
```

取舍：等待者共享的是「第一个请求的结果与错误」——一个慢请求会拖住所有同 key 等待者，所以要配合外层超时；错误也要共享（防止错误风暴扩散时可以考虑 `Forget`，判断）。何时不该：key 数量巨大且并发度低时，group 的锁开销没有回报；跨实例的击穿需要分布式方案，singleflight 只在单进程内有效。

## 六、限流

`golang.org/x/time/rate` 是令牌桶：桶容量 b（burst，单次最多消耗的令牌数），以每秒 r 的速率补充。三种取令牌姿势：`Allow()` 没令牌立即 false（适合丢弃/快速失败）；`Wait(ctx)` 阻塞等待或随 context 取消（多数调用方的默认）；`Reserve()` 预约未来令牌（精细控制延迟）[6]。Limiter 并发安全 [6]。

```go
var lim = rate.NewLimiter(rate.Every(100*time.Millisecond), 10) // 10 QPS, burst 10

if !lim.Allow() {
    return ErrRateLimited
}
```

判断取舍：`Allow` 做「保护自己」的入口限流（超了就拒绝），`Wait` 做「尊重别人」的出口限流（调用下游前排队）。何时不该：不要对每个请求新建 limiter——限流器必须是共享单例才有意义；需要跨实例全局配额时，进程内令牌桶不够，要用集中式配额（Redis 等，判断）。

集中式做法的 Lua 全文与取舍查经典技术方案库：限流 `skills/playbook-classic-solutions/references/redis/rate-limiting.md`，跨进程的互斥 `skills/playbook-classic-solutions/references/redis/distributed-lock.md`；第五节的击穿合并换成跨实例方案时，从方案库入口 `skills/playbook-classic-solutions/SKILL.md` 的 Redis 翼查。

## 七、幂等与重试退避

问题：网络世界只有 at-least-once 语义。消息中继可能在发出消息后、记录「已发送」前崩溃，重启后重发；消息代理本身也可能重复投递——所以消费者必须幂等，例如追踪已处理消息 ID [10]。重试同理：能重试的前提是「做两次无害」。

操作顺序：先让操作幂等（幂等键、唯一约束、条件写、去重表），再加重试；顺序反了就是把放大器接到故障上。

退避要点（判断，工程共识）：指数退避 + 随机抖动，避免所有客户端同步重试形成波次；只重试幂等或可回滚的操作；重试预算要封顶；区分「可重试错误」（超时、503）与「不可重试错误」（400、业务校验失败）。

```ts
async function fetchWithRetry(url: string, tries = 4): Promise<Response> {
  let lastErr: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
      if (res.status >= 500 && i < tries - 1) throw new Error(`upstream ${res.status}`);
      return res;
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, (2 ** i) * 250 + Math.random() * 250));
    }
  }
  throw lastErr;
}
```

何时不该：非幂等写操作（扣款）靠重试 = 双倍扣款风险，改为幂等键 + 服务端去重；上游已经超时但你不知道它是否成功时，盲目重试前先查状态。

## 八、锁 vs channel

Go 的口号：不要通过共享内存来通信，而要通过通信来共享内存——传统线程模型用锁保护共享数据，Go 鼓励用 goroutine + channel 传递数据的引用，让同一时刻只有一个 goroutine 拥有该数据（思想源自 Hoare 的 CSP）[3]。

实践中怎么选（判断 + 官方口径）：

- **保护一份共享状态的读写**（计数器、缓存、配置表）：mutex 更直白。`sync.Mutex`/`RWMutex` 零值可用；标准库明确说这些是低层原语，「更高级的同步用 channel 更有表达力」[5]。「channel 还是 mutex 的选择困惑」被列入常见错误清单 [9]。
- **转移所有权**（这块数据的处理权从一个阶段交给下一个阶段）：channel。所有权转移不需要锁，因为永远只有一个持有者 [3]。
- **广播事件**（一个通知唤醒多个等待者）：close channel 或 `sync.Cond`。

何时不该用 channel：把 channel 当 mutex 用（发送 + 等待回执来「保护」变量）会让代码更绕；简单的字段保护，两行锁代码胜过一对 goroutine（判断）。

```go
// 保护状态：mutex
mu.Lock()
s.count++
mu.Unlock()

// 转移所有权：channel
worker <- job
```

## 九、Java 对照：JUC 与虚拟线程

Java 21 的虚拟线程（JEP 444 正式转正）是 `java.lang.Thread` 的轻量实现：不绑定 OS 线程，由 JVM 调度、挂载到载体线程上，阻塞 I/O 时卸载，单个 JVM 可支撑数百万条 [8]。关键结论 [8]：

- 虚拟线程**不是更快的线程**——它们提供吞吐量（规模）而非速度；收益来自「等待阻塞 I/O 的任务以同步阻塞风格书写」。
- 适用：每请求一线程（thread-per-request）的服务端 I/O 密集场景；不适用：CPU 密集长任务、异步框架（CompletableFuture 链）内部，且并发少于万级时难以获益。
- **不要池化虚拟线程**；限制并发用 `Semaphore` 而不是线程池。避免 `synchronized` 中的长阻塞（pinning 占住载体线程），必要时换 `ReentrantLock`；不要用 ThreadLocal 缓存昂贵对象（虚拟线程不复用）[8]。

模式对照（判断）：Go 的 worker pool ≈ Java 固定大小线程池 + 队列；Go 的 errgroup ≈ `CompletableFuture.allOf`/`ExecutorCompletionService`；Go 的 context ≈ `InterruptedException` + 超时参数的组合，但传播是显式传参的。虚拟线程让 Java 回到「同步阻塞写法 + 海量线程」，与 Go 的 goroutine 模型趋同；差异在 Go 的取消是显式数据流（context 树），Java 的取消是中断异常。

何时不该换虚拟线程：现有异步框架运行良好、或瓶颈是 CPU 时——换线程模型不改变瓶颈位置 [8]。

## 十、常见坑清单

- 启动 goroutine 却不知道它何时停止——泄漏的直接原因 [9]。
- 混淆并发与并行、以为并发总是更快 [9]。
- 循环变量捕获的历史坑：goroutine 里引用循环变量要注意你所用 Go 版本的语义（旧版本共享一个变量，新版本每次迭代独立；判断，写码前核对版本）[9]。
- `sync.WaitGroup` 用错（Add 时机、复制 WaitGroup）[9]；复制任何 sync 类型都是错误 [9]。
- 不用 errgroup 而手写 wait + 错误收集 [9]。
- channel 容量拍脑袋（缓冲大小应该有理由）[9]、忽略 nil channel 的 select 语义 [9]。
- 用 `_` 丢弃 error、用 panic 做常规错误流 [11]。
- 传播不合适的 context（该取消的不取消、不该继承的超时继承进来）[9]。

## 来源

- [1] [doc] Sameer Ajmani，《Go Concurrency Patterns: Pipelines and cancellation》，Go 官方博客，2014，https://go.dev/blog/pipelines
- [2] [doc] Sameer Ajmani，《Go Concurrency Patterns: Context》，Go 官方博客，2014，https://go.dev/blog/context
- [3] [doc] Andrew Gerrand，《Share Memory By Communicating》，Go 官方博客，2010，https://go.dev/blog/codelab-share
- [4] [doc] `golang.org/x/sync/errgroup` 文档，https://pkg.go.dev/golang.org/x/sync/errgroup （Go/Wait/SetLimit/TryGo/WithContext，BSD-3-Clause）
- [5] [doc] `sync` 包文档，https://pkg.go.dev/sync （Once/Mutex/RWMutex 语义与「低层原语 vs channel」定位）
- [6] [doc] `golang.org/x/time/rate` 文档，https://pkg.go.dev/golang.org/x/time/rate （令牌桶、Allow/Wait/Reserve，BSD-3-Clause）
- [7] [doc] `golang.org/x/sync/singleflight` 文档，https://pkg.go.dev/golang.org/x/sync/singleflight （重复调用抑制、shared 标志）
- [8] [doc] Oracle，《Virtual Threads》，Java SE 21 核心库指南，https://docs.oracle.com/en/java/javase/21/core/virtual-threads.html （虚拟线程语义、适用/不适用、不池化、pinning）
- [9] [book] Teiva Harsanyi，《100 Go Mistakes and How to Avoid Them》，Manning, 2022；配套清单站点 https://100go.co （#55-#74 并发章节条目）
- [10] [doc] Chris Richardson，《Transactional outbox》，microservices.io，https://microservices.io/patterns/data/transactional-outbox.html （消息重复投递与幂等消费者）
- [11] [doc] Go Wiki《Go Code Review Comments》，https://go.dev/wiki/CodeReviewComments （不丢弃 error、不用 panic 做常规错误处理）
