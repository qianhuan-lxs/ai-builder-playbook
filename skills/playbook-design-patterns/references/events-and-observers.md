# 事件与观察者：选型只解决「通知给谁」，事务阶段、顺序、隔离、契约才决定生产可用

> 解决什么问题：一方变化要通知若干不知具体是谁的订阅方时，五种形态怎么选；监听器的事务阶段、顺序、异常隔离、事件契约怎么定。
> 何时读：要加进程内事件、钩子分发、事件总线或按游标拉取的事件流；评审 AI 生成的 `@EventListener` / `@OnEvent` / 信号代码；排查「事务回滚了通知却发出去了」「一个监听器拖垮全部」。
> 核对时的版本：openmrs-core `9119330`、ruoyi-vue-pro `5fdb85d`、zulip `a33a3a5`、matomo `0a36ed9`、immich `a703878`、litellm `8a9378c`、spring-cloud-gateway `50e1fc2`、Ghost `9502144`、redmine `59a66ef`、killbill `66ad031`。
> 状态：定稿

## 1. 先判断：用不用，用哪种

出现这些信号才值得做：触发方不知道也不该知道全部受影响方；订阅方会继续增多，或由插件、其他模块动态登记；同一变化要触发推送、审计、缓存失效这类互不相干的副作用。

最土写法是发布方逐个调用已知组件。疼在三处：加订阅方要改发布方并回归主流程；发布方方法越写越长，事务越拖越久；订阅方抛错直接打断主流程。

| 变体 | 什么时候选 | 弱点 |
| --- | --- | --- |
| 进程内框架事件（Spring `ApplicationEventPublisher`、NestJS `@OnEvent`、Rails 回调） | 同进程解耦，订阅方是内部模块 | 默认在发布线程同步执行；事务阶段要显式选，选错就是回滚了还发、没提交先读 [1][2] |
| 按名登记的钩子分发（matomo `EventDispatcher`、redmine `Hook`、litellm 回调管理器） | 订阅方是插件或集成商，能力参差 | 事件名是字符串，拼错运行期才发现；顺序常退化为登记顺序 [4][6][9] |
| 跨进程事件总线（killbill 的 `@Subscribe` 总线） | 事件要跨服务传播 | 要额外的投递设施与重试语义；killbill 的投递与重试实现在平台库里，本卡只引它的使用方 [10] |
| 事件队列 + 长连接推送（zulip） | 订阅方是客户端，断线后要按游标补事件 | 队列有寿命，游标落后超过保留窗口就得整体重同步 [3] |
| 事务发件箱（openmrs `outbox/`） | 事件必须和业务写入同事务落库，异步可靠投递 | 投递有轮询延迟（默认 15 秒一轮）；监听器必须快，长活另起任务 [1] |

判断：只有「发布方真的不该知道订阅方是谁」时才用观察者，否则直接调用更诚实。
判断：同步观察者是强耦合的隐式调用链，出错难追；异步观察者换来时序与投递保证问题（至少一次、可丢失）。immich 的分发就是前者，一个监听器抛错中断后面全部 [5]；openmrs 用发件箱逐监听器重试兜住后者 [1]。

## 2. AI 最常写错的

| 错写 | 改成 | 为什么 |
| --- | --- | --- |
| 事务里 publish，监听器用普通 `@EventListener`，跨模块通知 | 跨模块通知用 `@TransactionalEventListener(AFTER_COMMIT)`；要随事务一起回滚的才留在事务内 | 回滚后通知已发出去就是幽灵消息；ruoyi 的 IM 推送注释写明「事务提交后触发，避免回滚误推幽灵通知 / Consumer 抢在 commit 前读旧值」[2] |
| 以为 AFTER_COMMIT 监听器失败还能回滚事务 | 失败处置写进监听器自己：重试、告警或落到表里 | 事务已提交，监听器抛错没有任何东西可回滚；ruoyi 的推送监听器整体 catch 只记日志，按「丢了就丢了」处理 [2] |
| 监听器循环里不隔离异常，`await handler(...)` 裸跑 | 要继续跑后面的就逐个 catch；要整体原子就显式设计 | immich 的分发就是裸 `await` 循环：一个 handler 抛错，后面全部跳过，错误上抛给发布方 [5] |
| 发布一个事件对象，多个消费方共享它随便改 | 每个消费方拿副本 | zulip 的 `push` 注释写明逐队列浅拷贝，「因为事件队列系统随后要改这个字典（加 event_id）」[3] |
| 事件名字符串手写，两处拼写不一致 | 类型化事件表：immich 的 `EventMap` 把事件名与参数类型一一对应，`emit` 按键名收参 [5] | 字符串事件拼错要到运行期对不上才发现；immich 拼错事件名编译不过 |
| payload 只带 ID，每个订阅方各自回查同一张表 | 高频消费的字段进事件（ruoyi 的消息带 userId 加变更后的昵称/头像，订阅方仍回查好友关系）[2] | 全带把整行实体拖进事件，契约一改全线崩；只带 ID 把回查成本摊给每个订阅方 |
| 异步通道里的事件携带完整 ORM 实体 | 发件箱事件先过序列化边界（openmrs 要求能 Jackson 序列化或实现 `EventPayload`）[1] | 带懒加载实体的对象会在轮询线程里才炸，位置离发布点很远 |
| 监听器里做秒级以上的重活 | 监听器只干快事，重活另派任务 | openmrs 的发件箱 javadoc 要求监听器「尽快完成（理想在一秒内）」，否则事件在系统里排队，长活用调度器另起 [1] |
| 重试时整个事件从头发给所有监听器 | 记录每个监听器的完成进度，只补发没完成的 | openmrs 把已完成监听器名存回事件行，重试只补失败的监听器 [1] |
| 往回调列表里塞监听器不去重 | 注册时去重并设上限 | litellm 管理器的目标第一条就是防重复回调，`MAX_CALLBACKS = 30` 防回调列表膨胀吃 CPU [6]；Ghost 用「按函数名找已注册监听器」挡测试里的重复注册 [8] |
| 源头事件风暴照单全发 | 发布前去重：值没变就不发 | spring-cloud-gateway 的 `RouteRefreshListener` 用 `HeartbeatMonitor.update` 判断心跳值变了才发刷新事件 [7] |
| 用观察者做编排：发事件、等某个监听器的结果再继续 | 要结果就用直接调用；必须异步就显式发结果事件 | spring-cloud-gateway 刷新路由后显式发 `RefreshRoutesResultEvent`，失败也发（带 Throwable），而不是让调用方从异常里猜 [7] |

## 3. 落地时必须回答的问题

| 问题 | 真实项目怎么选 | 取舍 |
| --- | --- | --- |
| 同步还是异步 | immich `server/src/repositories/event.repository.ts:235-249`：`emit` 逐个 `await`，监听器跑完才算发完 [5] | 时序确定；慢监听器拖住发布方，异常沿调用链上抛 |
| 同步还是异步 | ruoyi-vue-pro `yudao-module-im/src/main/java/cn/iocoder/yudao/module/im/mq/consumer/friend/AdminUserProfileUpdateConsumer.java:34-35`：`AFTER_COMMIT` 加 `@Async`，注释写明 Spring 事件默认在发布线程跑 [2] | 同步链换异步就没了失败回传，监听器自己兜错误 |
| 事务边界：提交前还是提交后 | openmrs-core `api/src/main/java/org/openmrs/event/TransactionalEventAggregator.java:92-109`：聚合器挂在 `beforeCommit`，先 `flushSession` 发完 DB 实体事件再发聚合事件，order 取最高优先级 [1] | 提交前发的事件随回滚一起消失；要自己保证先于其他提交后监听器执行 |
| 事务边界 | openmrs-core `api/src/main/java/org/openmrs/event/outbox/OutboxEventInterceptor.java:71-72`：发件箱行与业务写入同一事务落库（注释写明 Guaranteed to run within the existing wrapping transaction）[1] | 事件与业务原子；积压查询、状态机、清理都成了自己的事 |
| 事务边界 | zulip `zerver/lib/queue.py:493-494`：`queue_event_on_commit` 把发布包进 `transaction.on_commit`，回滚即不发 [3] | 发布点必须在事务内；无事务路径要单独想清楚 |
| 事务边界 | Ghost `ghost/core/server/models/base/plugins/events.js:82-93`：事务内事件先攒在 `model.ghostEvents`，`once('committed')` 且提交成功才补发，回滚直接丢弃 [8] | 与 on_commit 同思路，但要自己管理缓冲列表的生命周期 |
| 顺序 | openmrs-core `api/src/main/java/org/openmrs/event/outbox/tasks/OutboxPollingTaskHandler.java:62-67,92-103`：单线程轮询保严格时序，碰到别的线程在处理的事件直接 return [1] | 严格有序吞吐就低；一个卡住的事件挡住后面全部 |
| 顺序 | matomo `core/EventDispatcher.php:29-31,136-143`：回调只分 before / normal / after 三组，`ksort` 后逐组执行 [4] | 不提供组内优先级，组内顺序跟着插件加载顺序走 |
| 隔离：一个监听器失败会怎样 | immich `event.repository.ts:239-249`：不隔离，`await` 循环里谁抛错后面的都不跑 [5] | 便宜、可预测；代价是监听器必须自兜异常 |
| 隔离 | openmrs-core `OutboxPollingTaskHandler.java:116-129,134-165`：逐监听器记录完成进度，失败只补发该监听器；错误计数达上限（默认 16）置 FAILED 并发异常事件 [1] | 投递至少一次，监听器必须幂等 |
| 隔离 | spring-cloud-gateway `spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/route/CachingRouteLocator.java:87-106,125-131`：监听器 catch 住 Throwable，失败也转成结果事件发布 [7] | 分发器语义不被单个订阅方污染；错误被压成事件，得有人消费 |
| 事件契约：带全量还是带 ID 回查 | ruoyi-vue-pro `yudao-module-system/src/main/java/cn/iocoder/yudao/module/system/api/message/user/AdminUserProfileUpdateMessage.java:7-12,21-30`：只带 userId 和变更后的昵称/头像，javadoc 写明「仅当真的发生变化时才发送」，好友关系订阅方回查 [2] | payload 最小化；回查成本落在每个订阅方头上 |
| 事件契约 | openmrs-core `api/src/main/java/org/openmrs/event/EntityEvent.java:24-28,40-41`：实体事件带整个实体，序列化带 `@class` 类型信息，发件箱消费端按类名反序列化 [1] | 订阅方零回查；序列化形态成了对外契约，实体改字段会波及订阅方 |
| 事件契约 | zulip `zerver/tornado/event_queue.py:115-143`：注册时把客户端能力（narrow、特性开关、超时）快照进 `ClientDescriptor`，事件按各客户端声明过滤 [3] | 老客户端不因服务端加字段而坏；能力快照自身也要跟着版本迁移 |
| 类型安全：拼错在什么时候发现 | immich `event.repository.ts:25-117,235-237`：一张 `EventMap` 定义全部事件名与参数类型，`emit` 泛型约束 [5] | 编译期发现；集中类型表是唯一真相源 |
| 类型安全 | redmine `lib/redmine/hook.rb:44-46`：钩子名即方法名，`respond_to?` 匹配，没人响应就静默空转 [9] | 注册零成本；拼错没有任何报错，只能靠测试兜 |
| 可观测 | openmrs-core `OutboxPollingTaskHandler.java:88,138-162`：积压告警、错误堆栈截断到 1024 存回事件行、失败发 `OutboxExceptionEvent` [1] | 状态全在事件行上，查库即排查；其他组件不用自建监控 |
| 可观测 | immich `server/src/services/telemetry.service.ts:8,29,35,45`：遥测本身就是一组 `@OnEvent` 订阅者，挂在 JobStart / JobSuccess / JobError 上 [5] | 观测与业务共用同一条分发链，链挂了观测也挂 |
| 注册与生命周期 | killbill `invoice/src/main/java/org/killbill/billing/invoice/api/DefaultInvoiceService.java:62-90`：`INIT_SERVICE` 注册、`STOP` 反注册，注册失败抛 RuntimeException 让启动失败 [10] | 订阅方生命周期跟服务走；忘反注册就是泄漏 |
| 注册与生命周期 | openmrs-core `OutboxEventRegistry.java:66-84`：全部单例就绪后扫 bean、按 `@Order` 排序，有监听器才排轮询任务，开关关闭则删任务 [1] | 注册期校验放启动末尾，避免 bean 未就绪 |
| 发布方与监听器怎么分开测 | spring-cloud-gateway `spring-cloud-gateway-server-webflux/src/test/java/org/springframework/cloud/gateway/route/RouteRefreshListenerTests.java:37,48,58,80`：mock 发布器，断言收到的框架事件触发了几次 `RefreshRoutesEvent` [7] | 发布侧测「该不该发、发几次」，监听器行为另测 |
| 测试 | zulip `zerver/lib/queue.py:476-490`：无 RabbitMQ 时事件经 orjson 往返，序列化路径与生产一致 [3] | 测试不依赖中间件；事件必须可 JSON 化，等于给契约加了约束 |
| 测试 | openmrs-core `api/src/test/java/org/openmrs/event/outbox/OutboxEventServiceTest.java:58-69`、`OutboxEventInterceptorTest.java:41-46`：重试状态机与「发件箱自身事件不入发件箱」各有用例 [1] | 状态机每个迁移都要有用例，防重入逻辑最容易漏 |

## 4. 真实项目的落地骨架

**openmrs-core**：`api/src/main/java/org/openmrs/event/outbox/tasks/OutboxPollingTaskHandler.java:116-133`（commit `9119330`）

```java
					// Dispatch ONLY to registered outbox listeners, bypassing the ApplicationEventPublisher
					// If one of listeners fails, the event will be re-tried only for the failing listener and continue
					// with the remaining listeners.
					registry.dispatchOutboxEvent(event, completedListeners, () -> {
						// Update processing so that it is not considered stuck after each listener completes
						item.setCompletedListeners(String.join(",", completedListeners));
						log.debug("Successfully dispatched outbox event {} to {}", event.getClass(),
						    item.getCompletedListeners());
						outboxEventService.saveOutboxEvent(item);
					});

					item.setStatus(OutboxEvent.Status.COMPLETED);
					log.debug("Completed dispatching outbox event {} to {}", event.getClass(), item.getCompletedListeners());
					outboxEventService.saveOutboxEvent(item);
```

一句话：每跑完一个监听器就把完成名单持久化一次——重试只补失败的监听器，不是整个事件从头再来。

**Ghost**：`ghost/core/server/models/base/plugins/events.js:68-93`（commit `9502144`）

```javascript
        if (!options.transacting) {
          return _emit(event, model, options);
        }
        // ...
        options.transacting.once('committed', (committed) => {
            if (!committed) {
              return;
            }

            _.each(this.ghostEvents, (obj) => {
              _emit(obj.event, model, obj.options);
            });

            delete model.ghostEvents;
          });
        }
```

一句话：事务内不发事件，攒到 `committed` 回调为真才补发，回滚即丢弃——事务边界长在模型层钩子里。

**immich**：`server/src/repositories/event.repository.ts:239-249`（commit `a703878`）

```typescript
  async onEvent<T extends EmitEvent>(event: { name: T; args: ArgsOf<T>; server: boolean }): Promise<void> {
    const handlers = this.emitHandlers[event.name] || [];
    for (const { handler, server } of handlers) {
      // exclude handlers that ignore server events
      if (!server && event.server) {
        continue;
      }

      await handler(...event.args);
    }
  }
```

一句话：分发就是顺序 `await`，没有 try/catch——隔离语义是「一个失败中断全部」，选它就要接受监听器自兜异常。

## 5. 真实项目怎么做

| 项目 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| openmrs-core | `api/src/main/java/org/openmrs/event/outbox/OutboxEventListener.java:24-37` | 有 `@OutboxEventListener` 订阅方的事件自动进发件箱表、同一事务落库、按发布顺序加 `@Order` 投递、失败按监听器重试 | 同一事件可以同时有同步、提交后、发件箱三种监听器；语义不同别混用同名事件 |
| ruoyi-vue-pro | `yudao-module-im/src/main/java/cn/iocoder/yudao/module/im/mq/consumer/friend/AdminUserProfileUpdateConsumer.java:34-36` | 跨模块通知：`AFTER_COMMIT` 加 `fallbackExecution = true`（无事务也执行）加 `@Async` | 三个注解参数各答一个问题：回滚不发、无事务照发、发布线程不阻塞 |
| zulip | `zerver/tornado/event_queue.py:798-841` | 客户端凭 `queue_id` 加递增 `last_event_id` 拉事件；游标落后于已修剪水位、或对不上队首，都显式报错让客户端重新注册 | 断线重连靠游标；游标校验失败必须整队列重来，不能静默跳事件 |
| zulip | `zerver/tornado/event_queue.py:403-429` | 高频小事件（已读标记）压缩成一条聚合事件，注释承认该压缩在 mark-as-unread 场景有顺序 BUG | 聚合省带宽但破坏事件一一对应；带顺序语义的事件不能聚合 |
| immich | `server/src/repositories/event.repository.ts:174-217` | 启动时反射扫描带 `@OnEvent` 的方法，按 worker 类型过滤（Api / Microservices / Maintenance）、按 priority 排序注册 | 同一事件在不同进程形态下订阅方不同，注册期就裁剪，运行期不判断 |
| litellm | `litellm/proxy/hooks/cache_control_check.py:24-30,51-54` | 请求前钩子校验 key 权限，不允许就抛 403 直接拒绝请求 | 钩子不只是旁观者，可以否决调用；能否决的钩子和纯日志钩子要分开对待 |
| Ghost | `ghost/core/server/lib/common/events.js:1-12` | 全局单例事件注册表，文件头自述「massively overuse … coupling together bits of the codebase in unexpected ways」，并拒绝把它抽成共享模块以免强化这个习惯 | 事件枢纽自己会长成隐式耦合中心；出现这种注释时该修边界，不是再造一层 |
| killbill | `payment/src/main/java/org/killbill/billing/payment/bus/PaymentBusEventHandler.java:126-140,146-160` | 总线监听器区分可重试失败（锁冲突转 `QueueRetryException` 重新排期）与不可重试失败（warn 后放弃） | 失败先分类再定重试策略；全部异常一视同仁重试会把 poison message 打爆队列 |
| spring-cloud-gateway | `spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/route/RouteRefreshListener.java:58-77` | 把四个框架事件（刷新、注册、心跳）翻译成一个内部 `RefreshRoutesEvent`，心跳值没变就不翻译 | 订阅方只听一个业务事件；框架事件噪声在翻译层消化 |

## 6. 怎么验证

- 新增订阅方的改动点：immich 加一个 `@OnEvent` 方法即被自动发现（`event.repository.ts:183-215`），分发器零改动 [5]；matomo 插件在 `registerEvents()` 加一个名字映射即收到事件，晚激活的插件还能收到 pending 重放（`core/Plugin/Manager.php:797`）[4]。
- 启动期检查：killbill 注册失败抛 RuntimeException，启动直接失败 [10]；openmrs 启动扫完 bean 才决定是否排轮询任务，无订阅方就不建任务 [1]。
- 失败隔离实测：往分发器塞一个抛错的监听器再发事件。immich 语义是后面监听器全部不跑 [5]；openmrs 发件箱语义是只补发失败监听器 [1]。同一段断言套不到两种机制上——隔离语义是机制的一部分，不是通用约定。
- 已有测试参照：openmrs 的重试迁移（FAILED 回 PENDING）与「发件箱自身事件不入发件箱」各有用例（`OutboxEventServiceTest.java:58-69`、`OutboxEventInterceptorTest.java:41-46`）[1]；spring-cloud-gateway mock 发布器断言发布次数（`RouteRefreshListenerTests.java:48,58,80`）[7]；litellm 回调增删、异步分流、重置各有用例（`tests/unit/litellm_core_utils/test_logging_callback_manager.py:36-188`）[6]；zulip 桩掉队列分配、断言 narrow 原样传到注册（`zerver/tests/test_event_system.py:59-70`）[3]。

## 7. 什么时候不该这么做

- 判断：中介者与观察者的分界——前者集中协调多方交互，后者单向广播；要「多方协商出一个结果」是中介者的活，单向通知才是观察者。
- 判断：逻辑全堆进一个事件枢纽，说明边界切错了。Ghost 的事件注册表被自家文件头点名「过度使用、把不相干的代码耦合到一起」[8]。
- 事件当 RPC 用：发出去、等某个监听器的返回值继续流程。要回值就同步调用；异步等结果要显式建模成结果事件（spring-cloud-gateway 的 `RefreshRoutesResultEvent` [7]），不能靠异常猜。
- 只是单一副作用（失效一个缓存、写一条审计）：服务方法里直接调用，别为一次调用建事件。
- 该不该抽象的判断框架在 `skills/playbook-ai-coding/references/rigor/design-principles.md`；事务性发件箱与 Saga 的完整方案在 `skills/playbook-classic-solutions/references/scenarios/workflow-saga-outbox.md`，本卡不重复。

## 面试追问

- AFTER_COMMIT 监听器失败怎么办？→ 事务已提交无可回滚；处置是监听器自己的事：openmrs 用发件箱逐监听器重试加 FAILED 终态 [1]，ruoyi 的推送按 at-most-once 只记日志 [2]
- 多个监听器的顺序由什么定？→ 三种答法：显式优先级（immich priority、openmrs `@Order`）[5][1]；固定分组（matomo before / normal / after）[4]；单线程串行保严格时序（openmrs 发件箱轮询）[1]
- 事件带全量数据还是只带 ID？→ 权衡回查放大与契约耦合：ruoyi 只带变更字段、订阅方回查关系数据 [2]；openmrs 发件箱事件带可序列化实体 [1]；zulip 按注册时的客户端能力快照过滤 [3]

## 来源

- [1] [oss] openmrs/openmrs-core，MPL-2.0（另含 Healthcare Disclaimer），commit `9119330`。`api/src/main/java/org/openmrs/event/EventPublisher.java`、`TransactionalEventAggregator.java`、`EntityEvent.java`、`api/src/main/java/org/openmrs/event/outbox/OutboxEventListener.java`、`OutboxEventInterceptor.java`、`OutboxEventRegistry.java`、`api/src/main/java/org/openmrs/event/outbox/tasks/OutboxPollingTaskHandler.java`、`api/src/test/java/org/openmrs/event/outbox/OutboxEventServiceTest.java`、`OutboxEventInterceptorTest.java`。https://github.com/openmrs/openmrs-core
- [2] [oss] YunaiV/ruoyi-vue-pro，MIT，commit `5fdb85d`。`yudao-module-im/src/main/java/cn/iocoder/yudao/module/im/mq/consumer/friend/AdminUserProfileUpdateConsumer.java`、`yudao-module-system/src/main/java/cn/iocoder/yudao/module/system/mq/producer/user/AdminUserProducer.java`、`yudao-module-system/src/main/java/cn/iocoder/yudao/module/system/api/message/user/AdminUserProfileUpdateMessage.java`。https://github.com/YunaiV/ruoyi-vue-pro
- [3] [oss] zulip/zulip，Apache-2.0，commit `a33a3a5`。`zerver/lib/queue.py`、`zerver/tornado/event_queue.py`、`zerver/tornado/django_api.py`、`zerver/tests/test_event_system.py`。https://github.com/zulip/zulip
- [4] [oss] matomo-org/matomo，GPL-3.0，commit `0a36ed9`。`core/EventDispatcher.php`、`core/Plugin/Manager.php`。https://github.com/matomo-org/matomo
- [5] [oss] immich-app/immich，AGPL-3.0，commit `a703878`。`server/src/repositories/event.repository.ts`、`server/src/utils/event.ts`、`server/src/decorators.ts`、`server/src/services/telemetry.service.ts`。https://github.com/immich-app/immich
- [6] [oss] BerriAI/litellm，MIT（`litellm/enterprise/` 目录另行授权），commit `8a9378c`。`litellm/litellm_core_utils/logging_callback_manager.py`、`litellm/proxy/hooks/cache_control_check.py`、`tests/unit/litellm_core_utils/test_logging_callback_manager.py`。https://github.com/BerriAI/litellm
- [7] [oss] spring-cloud/spring-cloud-gateway，Apache-2.0，commit `50e1fc2`。`spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/route/RouteRefreshListener.java`、`.../route/CachingRouteLocator.java`、`.../event/RefreshRoutesEvent.java`、`spring-cloud-gateway-server-webflux/src/test/java/org/springframework/cloud/gateway/route/RouteRefreshListenerTests.java`。https://github.com/spring-cloud/spring-cloud-gateway
- [8] [oss] TryGhost/Ghost，MIT，commit `9502144`。`ghost/core/server/lib/common/events.js`、`ghost/core/server/models/base/plugins/events.js`。https://github.com/TryGhost/Ghost
- [9] [oss] redmine/redmine，GPL-2.0-or-later，commit `59a66ef`。`lib/redmine/hook.rb`、`lib/redmine/hook/listener.rb`。https://github.com/redmine/redmine
- [10] [oss] killbill/killbill，Apache-2.0，commit `66ad031`。`invoice/src/main/java/org/killbill/billing/invoice/api/DefaultInvoiceService.java`、`payment/src/main/java/org/killbill/billing/payment/bus/PaymentBusEventHandler.java`。https://github.com/killbill/killbill

## 延伸阅读

- 《设计模式：可复用面向对象软件的基础》（GoF）—— Observer 一章
- 《数据密集型应用系统设计》（Martin Kleppmann）—— 第 11 章消息系统（至少一次语义与幂等消费）
