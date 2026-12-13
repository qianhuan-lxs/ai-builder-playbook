# 进程内并发：并发度、生命周期、取消传播，三件事没有答案就别启动 worker

> 解决什么问题：在一个进程里让多段工作同时进行——worker 池、fan-out/fan-in、定时批量、有界队列、同 key 回源合并——每个决定在生产代码里由谁拍板、代价是什么。
> 何时读：写下第一段 `go func`、`@Async` 或 `asyncio.create_task` 之前；评审 AI 生成的线程池与 worker 循环；排查 goroutine 泄漏、线程池打满、关闭丢任务。
> 核对时的版本：open-ai-canvas `037b5833`、nakama `0425901`、bullmq `dd6439c`、ruoyi-vue-pro `5fdb85d`、litellm `8a9378c`、immich `a703878`，全部对照快照源码；管道与取消语义另对照 Go 官方博客 [7]。
> 状态：定稿

## 1. 先判断：用不用，用哪种

值得并发的信号：等待可以重叠（调下游、查库、读文件）；突发需要削峰；热点 key 会同时回源；周期扫描可以批量做。最土写法是循环里每个元素起一个并发单元，不设上限。疼在四处：下游被打爆；内存随输入规模涨；单个失败没有出口，只能打日志；关闭时没人知道还剩多少活。

判断：并发是处理结构，并行是同时执行；CPU 密集任务加并发单元只增加调度开销，收益封顶于核数。顺序依赖拆不开就不要并发化；任务耗时小于调度开销时批量化优先。
判断：启动任何并发单元之前，先写下它何时退出；goroutine 不会被垃圾回收，必须自己退出 [7]。没有所有者的循环靠 ctx.Done、停止标志或 WaitGroup 归属，靠自觉必泄漏。
判断：保护一份共享状态用锁；转移数据所有权用 channel 或队列；广播完成用 close。Java 线程池里跨线程传上下文靠显式包装（任务装饰器），原生 ThreadLocal 不会跟过去 [2]。

| 变体 | 什么时候选 | 弱点 |
| --- | --- | --- |
| 固定 worker 池从队列领活 | 任务量大、下游承受力有限 | 池参数三件套（并发度、队列、拒绝）都要显式回答 [1][2] |
| fan-out 与 fan-in，分支各自聚合 | 分支数已知、互相独立 | 失败聚合方式要显式决定：谁停、谁继续、错误给谁 [5] |
| 阶段管道 | 流式数据、各阶段速率不同 | 下游不再接收时上游必须有解除阻塞的通路，否则永久挂起 [7] |
| 定时批量（ticker 与快照） | 周期扫描、聚合 | 单轮处理量要可控，轮次不能堆叠 [1][3] |
| 有界事件队列，满则丢 | 事件可丢、调用方不能被拖住 | 丢弃是语义不是事故，要有计数指标 [3] |
| 同 key 合并回源 | 热点回源、击穿防护 | 合并点自己会变成瓶颈：等待数、失败缓存都要有上限 [1] |

跨进程互斥、限流、幂等写、任务队列不在本卡：`skills/playbook-classic-solutions/references/redis/distributed-lock.md`、`skills/playbook-classic-solutions/references/redis/rate-limiting.md`、`skills/playbook-classic-solutions/references/scenarios/task-queue.md`。HTTP 中间件链见 `references/pipeline-and-middleware.md`。

## 2. AI 最常写错的

| 错写 | 改成 | 为什么 |
| --- | --- | --- |
| 循环里每个元素起一个并发单元，无上限 | 固定池、信号量或槽位 channel 先于任务存在 | litellm 用模块级 `Semaphore(20)` 包住每一次远程抓取 [5]；open-ai-canvas 用固定容量 slots channel 占坑再执行 [1] |
| 启动并发单元却说不清它何时退出 | 循环体写明退出条件：ctx.Done、停止标志、队列关闭 | goroutine 不会被垃圾回收，必须自己退出 [7]；nakama 每个 worker 循环第一分支都是 ctx.Done [3] |
| 续租、心跳、收尾落库复用业务超时的派生 context | 用不继承取消的 context 再配自己的超时 | open-ai-canvas 实测：父 context 到点取消把续租误判成租约失效，一次上游调用被重跑成三次 [1] |
| 并发分支失败只打日志，调用方不知道 | 失败走带缓冲的 error channel 或统一出口 | open-ai-canvas 的 `leaseLost` 缓冲 1，主流程保存结果前先查 [1]；发不出去的失败等于没报 |
| 向有界 channel 直接发送，满了阻塞调用方 | 事件类用 select 加 default 丢弃并计数 | nakama 事件队列满则丢弃并打点 [3]；open-ai-canvas 唤醒信号同样非阻塞 [1] |
| 线程池只配 core/max，不配队列和拒绝策略 | 队列有界、拒绝策略显式选 | ruoyi-vue-pro 支付通知池 core、max、队列、CallerRuns 四件套齐全 [2] |
| 以为 max 配大就会扩容 | 队列满之前 JDK 池不建新线程；短平快任务用零容量队列 | ruoyi-vue-pro SSE 池注释写明用 SynchronousQueue，否则「线程池在队列未满前不会扩容到 maxPoolSize」[2] |
| ThreadLocal 直接跨线程池读 | TTL 上下文加任务装饰器统一包装 | ruoyi-vue-pro 用 BeanPostProcessor 给全部 executor 挂 `TtlRunnable`，散装包装必然漏 [2] |
| 关闭只停接活，不等在途 | 停接活、取消在途、限时等待、超时强停四步走全 | ruoyi-vue-pro stop 按此顺序执行 [2]；nakama 宽限到点强停 [3] |
| 一个分支失败，其余兄弟任务泄漏在跑 | 取消其余分支并等它们退完再上抛 | litellm 先 cancel 全部，再 `gather(..., return_exceptions=True)` 收尸，最后 raise [5] |
| 单轮处理时长超过轮询间隔，轮次堆叠 | 快照后锁外处理；处理入口先查 drain 标志 | nakama 匹配器锁内复制快照、锁外跑匹配 [3]；open-ai-canvas dispatch 每次先查 ctx 与 drain [1] |
| graceful 关闭没有第二出口 | 预留强制路径：二次信号、force 参数 | nakama 二次信号跳过优雅关闭 [3]；bullmq `close(force)` 跳过等待在途 [4] |

## 3. 落地时必须回答的问题

| 问题 | 真实项目怎么选 | 取舍 |
| --- | --- | --- |
| 并发度从哪来 | bullmq 默认并发 1（`src/classes/worker.ts:303-304`），setter 只接受大于 0 的有限数（`src/classes/worker.ts:590-598`），支持运行期热改 [4] | 校验放在 setter，0 和 NaN 进不来；改并发度不用改代码 |
| 并发度 | open-ai-canvas worker 并发度来自运行期策略，同时受全局槽位租约约束：按策略值补本进程槽位，再向协调器租全局名额，租不到就暂停派发并打日志 [1]（`backend/internal/app/task_worker.go:57,62-75`，租约实现 `backend/internal/platform/coordination.go:157-186`） | 本进程上限管住自己，跨实例上限靠带 TTL 的租约，实例崩溃不永久占槽 |
| 并发度 | immich 每个队列的并发度读系统配置，顺序队列强制为 1，配置更新即热生效 [6]（`server/src/services/queue.service.ts:98-105`） | 「可不可以并发」是队列属性，「并发多少」才是配置项 |
| 队列有没有界，满了怎么办 | nakama 事件队列容量与 worker 数都来自配置；入队用 select 加 default，满了丢弃并计数告警 [3]（`server/runtime_event.go:38,43-54,59-68`） | 丢事件好过拖死调用方；前提是事件可丢，且丢失必须可见 |
| 队列 | ruoyi-vue-pro 支付通知池 core 8、max 16、队列 100、CallerRunsPolicy [2]（`yudao-module-pay/src/main/java/cn/iocoder/yudao/module/pay/framework/job/config/PayJobConfiguration.java:17-22`） | CallerRuns 是天然背压，把活退回提交线程；慢任务会把请求线程拖住 |
| 队列 | bullmq 主循环用在途数小于 `_concurrency` 闸住取任务，进程内不囤任务，等待队列留在 Redis [4]（`src/classes/worker.ts:688-693`） | 队列放进程外，进程崩溃没有排队损失 |
| 生命周期：谁启动、关闭时在途等多久、超时后呢 | ruoyi-vue-pro 用 SmartLifecycle 而非 @PostConstruct，容器刷新完成才启动；stop 依次置标志、锁内快照在途上下文、逐个取消、join 带超时、最后 shutdown 执行器 [2]（`AiSessionStreamRuntime.java:295,320-328,338-370`） | 启动顺序是生命周期的一半；join 必须带超时，一个卡死任务不能拖住整个停机 |
| 生命周期 | nakama 关闭三分支 select：优雅完成；宽限到点 `Stop(0)` 强停全部对局；二次信号直接跳过优雅关闭 [3]（`server/shutdown.go:53-69`，注册表侧 `server/match_registry.go:659-679,685`） | 强停出口必须真实存在且可触发；宽限期是承诺不是「尽量等」 |
| 生命周期 | bullmq close 先等在途任务（force 跳过），再依次执行锁管理器、子进程池、后端连接清理；每步失败吞掉继续 [4]（`src/classes/worker.ts:1400-1417`） | 等在途和释放资源分两步；清理函数互相独立，单步失败不断链 |
| 取消与超时怎么传 | open-ai-canvas 每类任务有独立执行时限，按任务类型分档并来自运行期策略 [1]（`backend/internal/app/task_worker.go:446-464`） | 超时粒度跟任务类型走，一个全局值必然错一半 |
| 取消 | open-ai-canvas 续租 context 用 `WithoutCancel` 剥离继承再配 5 秒超时；注释记录实测：父 context 到点取消把续租误判成租约失效，任务被其它 worker 重跑 [1]（`backend/internal/app/task_worker.go:422-429`） | 比父 context 活得久的操作（续租、对账、收尾落库）单独配 context |
| 取消 | nakama 注册的 shutdown 函数拿 `WithoutCancel` 加宽限超时的新 context 执行 [3]（`server/shutdown.go:34-39`） | 收尾逻辑不该被业务取消连带取消；宽限期就是它的超时 |
| 多分支失败怎么聚合 | litellm：任一分支失败立即取消其余分支，`gather(..., return_exceptions=True)` 等它们退完再上抛 [5]（`litellm/litellm_core_utils/prompt_templates/image_handling.py:573-580`） | 请求路径选「第一个失败就停」；不等取消完成就是泄漏 |
| 失败聚合 | nakama 匹配成功通知按组 fan-out，单组回调失败只记日志，其余组照发，WaitGroup 收齐 [3]（`server/matchmaker.go:545-561,617`） | 通知路径选「尽力而为」；聚合语义跟着业务走，没有默认答案 |
| 失败聚合 | open-ai-canvas：租约失效向缓冲 error channel 发信号并 cancel 执行；保存上游结果前先查租约是否已易主，易主就不写 [1]（`backend/internal/app/task_worker.go:146,163-167,289-293`） | 失主继续写库会覆盖接管者的终态 |
| 同一 key 的并发调用怎么合并 | open-ai-canvas 自实现有界合并：miss 后建带 ready channel 的条目，等待者等在同一 channel；同时回源数有上限，超限返回 busy；失败条目只缓存 1 秒；panic 也释放等待者与容量 [1]（`backend/internal/platform/read_cache.go:63-66,78-93,103-105`） | 合并点不设上限就变成无界队列；错误也要共享，否则等待者各自回源 |
| 合并 | nakama 把互斥校验结果按查询对缓存在并发安全 Map，同对只算一次，未登记直接判不匹配 [3]（`server/matchmaker.go:1315-1341`） | 记忆化是合并的轻量形态；作用域是单轮还是进程级，语义差很多 |
| 共享状态与上下文怎么跨并发单元传播 | ruoyi-vue-pro：SecurityContext 与租户 ID 换成 TTL 实现，再用 BeanPostProcessor 给全部 executor 挂 `TtlRunnable::get` 装饰器，单点兜住所有提交路径 [2]（`yudao-framework/yudao-spring-boot-starter-security/src/main/java/cn/iocoder/yudao/framework/security/core/context/TransmittableThreadLocalSecurityContextHolderStrategy.java:9-20`、`yudao-framework/yudao-spring-boot-starter-job/src/main/java/cn/iocoder/yudao/framework/quartz/config/YudaoAsyncAutoConfiguration.java:19-43`） | 在每个提交点散装包装必然漏；装饰器是唯一入口 |
| 共享状态 | nakama 匹配器锁内只复制快照，匹配在锁外跑，结果回锁校验票据仍在才生效 [3]（`server/matchmaker.go:425-439,472-483,501-517`） | 大计算不持锁；用「处理前重校验」替代长锁，代价是可能白算 |
| 并发单元的归属与守管 | open-ai-canvas 后台循环与任务统一登记进 Worker：GoTask 在 drain 时拒绝并返回 false，Stop 用 WaitGroup 限时等待，调用方拿到 DeadlineExceeded [1]（`backend/internal/platform/worker_runtime.go:47-62,73-91`） | 「现在能不能启动」由运行时统一回答；等待方拿超时而不是无限挂起 |
| 归属 | ruoyi-vue-pro 的 Redisson 订阅回调不直接执行取消，转投单线程检查器 [2]（`AiSessionStreamRuntime.java:312-318`） | 回调线程不归你管，别在上面做慢活 |

## 4. 真实项目的落地骨架

两段都原样摘自快照，只省略与决定无关的行。

**open-ai-canvas**：`backend/internal/app/task_worker.go:145-173`（commit `037b5833`）

```go
	leaseDone := make(chan struct{})
	leaseLost := make(chan error, 1)
	taskID, leaseOwner := task.ID, task.LeaseOwner
	go func() {
		ticker := time.NewTicker(15 * time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-ticker.C:
				renewCtx, cancelRenew := taskLeaseRenewContext(ctx)
				var err error
				if globalSlot != nil {
					err = globalSlot.Renew(renewCtx)
				}
				if err == nil {
					err = s.repo.WithContext(renewCtx).RenewTaskLease(taskID, leaseOwner, 45*time.Second)
				}
				cancelRenew()
				if err != nil {
					leaseLost <- err
					cancel()
					return
				}
			case <-leaseDone:
				return
			}
		}
	}()
	defer close(leaseDone)
```

一句话：租约续期独立成一个 goroutine——失败写给缓冲 channel 并 cancel 主流程，正常退出靠 defer close，退出路径全部显式 [1]。

**litellm**：`litellm/litellm_core_utils/prompt_templates/image_handling.py:563-580`（commit `8a9378c`）

```python
async def _fetch_data_url(url: str, in_flight: asyncio.Semaphore, timeout: float | httpx.Timeout | None) -> str:
    async with in_flight:
        return await async_convert_url_to_base64(url, timeout=timeout)
# ...
async def _gather_or_cancel_all(fetches: tuple["asyncio.Task[_Fetched]", ...]) -> tuple[_Fetched, ...]:
    try:
        return tuple(await asyncio.gather(*fetches))
    except BaseException:
        for fetch in fetches:
            fetch.cancel()
        await asyncio.gather(*fetches, return_exceptions=True)
        raise
```

一句话：并发上限在提交侧用信号量包住每个任务；失败聚合先取消全部兄弟任务、等它们真正退出、再上抛 [5]。

## 5. 真实项目怎么做

| 项目 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| open-ai-canvas | `backend/internal/app/task_worker.go:43-47,108-121` | 唤醒信号非阻塞发送，满了就放弃；派发循环由唤醒、ticker、ctx.Done 三个事件驱动 | 周期扫描是跨进程兜底，唤醒只求低延迟；dispatch 可重入，两条路汇合 |
| open-ai-canvas | `backend/internal/platform/read_cache.go:63-66,103-105` | 同时回源数有上限，超限直接返回 busy；失败条目只缓存 1 秒 | 宁可让调用方重试，不让合并点变成无界队列 [1] |
| open-ai-canvas | `backend/internal/platform/worker_runtime.go:47-62,73-91` | GoTask 在 drain 时拒绝新任务；Stop 用 WaitGroup 限时等待 | 提交方必须处理「没启动」这个返回值 [1] |
| bullmq | `src/classes/worker.ts:303-308,688-693` | 默认并发 1、drainDelay 5 秒；主循环在途数小于并发度才取新任务 | 进程内只留执行中任务，排队交给 Redis [4] |
| bullmq | `src/classes/child-pool.ts:70-86,90-93` | 初始化失败的子进程 SIGKILL 且绝不回自由池；正常的释放回池复用 | 坏进程回池会变成「每个任务都秒失败」的僵尸，注释写明 [4] |
| nakama | `server/runtime_event.go:38,43-54,59-68` | 有界事件队列加固定 worker 数，满则丢弃并计数告警 | 队列大小和 worker 数都是显式配置，不是默认值 [3] |
| nakama | `server/matchmaker.go:425-439,472-483,501-517` | 锁内复制快照、锁外跑匹配、回锁校验票据仍在才删除生效 | 匹配是大计算，持锁跑会堵住加票；白算一轮可接受 [3] |
| ruoyi-vue-pro | `yudao-framework/yudao-spring-boot-starter-job/src/main/java/cn/iocoder/yudao/framework/quartz/config/YudaoAsyncAutoConfiguration.java:19-43` | BeanPostProcessor 给全部 ThreadPoolTaskExecutor 和 SimpleAsyncTaskExecutor 挂 TTL 装饰器 | 新加的 executor 自动被覆盖，不需要作者记得包装 [2] |
| ruoyi-vue-pro | `AiSessionStreamRuntime.java:297-330,338-370` | SmartLifecycle 启动；stop 置标志、锁内快照、逐个取消、join 带超时、shutdown 执行器 | 注释写明为何不用 @PostConstruct：worker 依赖其他 Bean 与 Redis [2] |
| ruoyi-vue-pro | `yudao-module-pay/src/main/java/cn/iocoder/yudao/module/pay/framework/job/config/PayJobConfiguration.java:17-22` | 支付通知池 core 8、max 16、队列 100、CallerRunsPolicy | 通知是快任务，CallerRuns 退回调度线程是可接受的背压 [2] |
| litellm | `litellm/litellm_core_utils/prompt_templates/image_handling.py:31,563-565,586-589` | 模块级 `Semaphore(20)` 作为全部远程媒体抓取的全局上限，每个任务进信号量执行 | 上限是常量不是配置；只护自己出站的抓取，不依赖调用方自律 [5] |
| immich | `server/src/services/queue.service.ts:98-105` | 每队列并发度读系统配置，非并发队列强制 1 | 顺序性收在队列属性里，用户配置改不了顺序队列 [6] |

## 6. 怎么验证

- 合并正确性：open-ai-canvas `backend/internal/platform/read_cache_test.go:12-40` 放 100 个 goroutine 并发读同一个 key，断言回源函数恰好执行一次；失败路径同样断言错误被共享、回源也只有一次 [1]。
- 边界与泄漏：同文件 `read_cache_test.go:42,75,107,119` 四个用例分别守住回源数上限、不返回过期成功值、取消后可重试、panic 不泄漏容量 [1]。
- 关闭路径：open-ai-canvas `backend/internal/platform/worker_runtime_test.go:10-40` 给 Stop 20 毫秒预算，断言在途任务被等待、到点返回 DeadlineExceeded、循环已观察到 drain 取消 [1]；drain 期间写请求被拒在 `backend/internal/app/worker_runtime_test.go:10` [1]。nakama `server/shutdown_test.go:27-60` 断言宽限为 0 时 shutdown 函数不执行、立即返回 [3]。
- 并发度上限实测：bullmq `tests/concurrency.test.ts:62,75-81,93,109-110` 把 worker 自身并发配 10、队列全局并发压到 1，逐 job 断言没有第二个任务同时在跑——上限分两层时，每层都要能被独立测到 [4]。
- 竞态：Go 后台循环相关包用 `go test -race` 跑一遍；上述用例都并发触发同一段代码，不带 -race 就测不到竞态。

## 7. 什么时候不该这么做

- 任务耗时小于调度开销，或输入规模小：串行或批量化，并发化只是仪式。
- 事件必须有序且一条不丢：有界丢队列语义不成立，改持久化队列，见 `skills/playbook-classic-solutions/references/scenarios/task-queue.md`。
- 上限要跨实例生效：进程内有界并发只管本进程，全局配额要外部存储；open-ai-canvas 的做法是本进程策略加 Redis 全局槽位租约两层并存 [1]。
- 请求路径里的扇出没有想好失败语义：先回答「第一个失败就停还是全部收集」，再写 gather；默认的 gather 语义既不是全停也不是全收集。
- 判断：锁和 channel 都不是默认答案——保护共享状态两行锁代码胜过一对 goroutine；转移所有权才用 channel。

## 面试追问

- 为什么续租不能继承业务 context？→ 父 context 到点取消会把续租失败误判成租约失效，任务停在 running 被其它 worker 重跑；open-ai-canvas 注释记录实测一次上游调用被重跑成三次 [1]
- JDK 线程池 core 配小、max 配大，为什么不扩容？→ 队列满之前不建新线程；短平快任务用零容量队列加 Abort，由上游返回「服务繁忙」[2]
- graceful shutdown 要预留哪些出口？→ 宽限到点强停、二次信号强停（nakama 三分支 select）[3]；等在途与释放资源分开、清理函数单步失败不断链（bullmq close）[4]

## 来源

- [1] [oss] ddcat-ai/open-ai-canvas，MIT，commit `037b5833`。`backend/internal/app/task_worker.go`、`backend/internal/platform/worker_runtime.go`、`backend/internal/platform/coordination.go`、`backend/internal/platform/read_cache.go`、`backend/internal/platform/read_cache_test.go`、`backend/internal/platform/worker_runtime_test.go`、`backend/internal/app/worker_runtime_test.go`。https://github.com/ddcat-ai/open-ai-canvas
- [2] [oss] YunaiV/ruoyi-vue-pro，MIT，commit `5fdb85d`。`yudao-framework/yudao-spring-boot-starter-job/src/main/java/cn/iocoder/yudao/framework/quartz/config/YudaoAsyncAutoConfiguration.java`、`yudao-framework/yudao-spring-boot-starter-security/src/main/java/cn/iocoder/yudao/framework/security/core/context/TransmittableThreadLocalSecurityContextHolderStrategy.java`、`yudao-module-pay/src/main/java/cn/iocoder/yudao/module/pay/framework/job/config/PayJobConfiguration.java`、`yudao-module-ai1-springai/src/main/java/cn/iocoder/yudao/module/ai1/service/session/runtime/AiSessionStreamRuntime.java`。https://github.com/YunaiV/ruoyi-vue-pro
- [3] [oss] heroiclabs/nakama，Apache-2.0，commit `0425901`。`server/shutdown.go`、`server/shutdown_test.go`、`server/runtime_event.go`、`server/matchmaker.go`、`server/match_registry.go`、`server/matchmaker_process.go`。https://github.com/heroiclabs/nakama
- [4] [oss] taskforcesh/bullmq，MIT，commit `dd6439c`。`src/classes/worker.ts`、`src/classes/child-pool.ts`、`tests/concurrency.test.ts`。https://github.com/taskforcesh/bullmq
- [5] [oss] BerriAI/litellm，MIT（`litellm/enterprise/` 目录另行授权），commit `8a9378c`。`litellm/litellm_core_utils/prompt_templates/image_handling.py`。https://github.com/BerriAI/litellm
- [6] [oss] immich-app/immich，AGPL-3.0，commit `a703878`。`server/src/services/queue.service.ts`。https://github.com/immich-app/immich
- [7] [doc] Sameer Ajmani，《Go Concurrency Patterns: Pipelines and cancellation》，Go 官方博客，2014。管道的阶段定义、fan-out/fan-in、两条构建准则、goroutine 不被垃圾回收必须自行退出、close 作为广播信号。https://go.dev/blog/pipelines

## 延伸阅读

- Go 官方博客《Go Concurrency Patterns: Context》（Sameer Ajmani）——取消树与第一参数约定
- 书《100 Go Mistakes and How to Avoid Them》（Teiva Harsanyi）——并发章节的常见错误清单
