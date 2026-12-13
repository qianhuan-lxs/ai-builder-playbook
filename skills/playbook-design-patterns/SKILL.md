---
name: playbook-design-patterns
description: 设计模式的工业级落地方案库。每个模式族一篇卡片，内容从开源项目的生产代码里提取，不写自拟示例：什么时候用哪种变体、AI 最常写错的、落地时必须回答的问题（每个问题至少两个真实项目的选择）、原样摘录的真实项目骨架（带仓库路径、行号和 commit）。已覆盖注册表与扩展点、策略与分发、管道与中间件、事件与观察者、状态机、分层与模块边界、进程内并发、模板方法与钩子、适配器与端口、数据访问与仓储、装饰器、拦截器与代理。该不该抽象、该不该引入模式的判断框架在「驾驭 AI coding」技能。触发场景：要加第二个渠道、算法或节点实现；按渠道码、存储类型或插件 ID 找实现；给框架或插件定扩展点；给一组路由加中间件、过滤器或守卫；加进程内事件、钩子分发或事件总线；给订单、任务、会话定状态迁移；给仓库定包结构或做多模块拆分；评审 AI 生成的工厂、注册表、策略接口、中间件、事件监听或「读出来、判状态、再保存」的代码；写下第一段线程池、`go func` 或生命周期回调之前；接第二家上游或做防腐层；给新仓库定 mapper、repository 骨架；给一类调用加日志、计时、幂等或鉴权。
---

# 设计模式的工业级落地方案

读者是能力很强的模型和有经验的工程师。模型本来就知道每个模式的定义和教科书写法，库里不写这些；每张卡片只写不看就会做错的地方。卡片里的代码都从开源项目的生产代码里原样摘录，带仓库路径、行号和 commit，想看完整实现就按地址去读。

「该不该抽象、该不该用某个模式」不在这个技能，在「驾驭 AI coding」技能：拿不准时先过 `skills/playbook-ai-coding/SKILL.md` 的设计原则判断框架（变化轴、四个问题、成本清单、否决清单、信号决策表）；觉得设计太重、想删抽象时看同一个技能的过度设计篇；重构与瘦身的执行也在那里。

## 判断流程

1. **先过判断框架，再来查形态。** 确认变化轴真实存在、决定引入模式之后，才查下面的卡片。只有一个实现，或者差异只是几个参数时，多数时候不需要任何模式。
2. **按手上出现的信号查卡片：**

| 出现什么信号 | 模式族 | 读这个 |
| --- | --- | --- |
| 要加第二个渠道、算法或节点实现；分发处每加一个实现都要改；查不到实现时想返回 null | 策略与分发 | `references/strategy-and-dispatch.md` |
| 按渠道码、存储类型、插件 ID 找实现；每个租户要一份带自己凭据的客户端实例；实现要交给第三方开发安装 | 注册表与扩展点 | `references/registry-and-plugins.md` |
| 给一组路由加横切能力；中间件、过滤器、守卫的顺序和短路怎么定；排查「守卫没拦住」「流式响应被缓冲」「异常被吞」 | 管道与中间件 | `references/pipeline-and-middleware.md` |
| 要加进程内事件、钩子分发、事件总线或按游标拉取的事件流；排查「事务回滚了通知却发出去了」「一个监听器拖垮全部」 | 事件与观察者 | `references/events-and-observers.md` |
| 同一个「能不能 X」的判断写进了两处；要接支付回调、审批、工单这类会重复推送的外部状态源；并发下迁移被跳过 | 状态机 | `references/state-machine.md` |
| 给仓库定包结构或做多模块拆分；评审「这层不该 import 那层」；模块互相 import、handler 里长出 SQL | 分层与模块边界 | `references/layering-and-module-boundaries.md` |
| 写下第一段线程池、`go func`、`@Async` 之前；排查 goroutine 泄漏、线程池打满、关闭时丢任务 | 进程内并发 | `references/in-process-concurrency.md` |
| 要写 AbstractXxx 基类或模块生命周期回调；给插件定启动停止顺序；钩子该有几个、默认实现给什么 | 模板方法与钩子 | `references/template-method-and-hooks.md` |
| 要接第二家上游、第二个存储或消息实现；评审防腐层；排查「上游一改字段就炸」「超时被判成失败」 | 适配器与端口 | `references/adapter-and-ports.md` |
| 给新仓库定 mapper、repository 骨架；评审「每表一个仓储接口」和万能基类；事务开在仓储还是上层 | 数据访问与仓储 | `references/data-access-repository.md` |
| 要给一类调用加日志、计时、幂等、限流、鉴权；写切面、装饰器、`http.RoundTripper` 包装或动态代理；排查「切面没生效」「线程上下文串了」 | 装饰器、拦截器与代理 | `references/decorator-interceptor-proxy.md` |

3. **只知道 GoF 的名字时，按这张表找：**

| GoF 模式 | 在哪张卡 |
| --- | --- |
| 策略 Strategy | `references/strategy-and-dispatch.md` |
| 模板方法 Template Method | `references/template-method-and-hooks.md` |
| 工厂方法 Factory Method、抽象工厂 Abstract Factory；单例 Singleton（作为登记实例的注册表） | `references/registry-and-plugins.md` |
| 职责链 Chain of Responsibility | `references/pipeline-and-middleware.md` |
| 观察者 Observer、中介者 Mediator | `references/events-and-observers.md` |
| 状态 State | `references/state-machine.md` |
| 门面 Facade（模块对外只露契约模块或 api 包） | `references/layering-and-module-boundaries.md` |
| 不属于 GoF：分层、六边形 / 整洁架构、限界上下文、模块之间怎么调用 | `references/layering-and-module-boundaries.md` |
| 不属于 GoF：Repository、Unit of Work、查询对象 | `references/data-access-repository.md` |
| 不属于 GoF：线程池、worker 池、取消与超时 | `references/in-process-concurrency.md` |
| 适配器 Adapter、桥接 Bridge | `references/adapter-and-ports.md` |
| 装饰器 Decorator、代理 Proxy | `references/decorator-interceptor-proxy.md` |
| 其余（组合、享元、建造者、原型、命令、迭代器、访问者、备忘录、解释器） | 还没成卡，先看下面的三篇形态对照 |

4. **读卡片。** 先读「先判断：用不用，用哪种」；要落地就把「落地时必须回答的问题」逐条给自己的项目定答案；写代码时对照「AI 最常写错的」；做完按「怎么验证」自查。
5. **落地后复查。** 新引入的抽象至少服务两个真实调用点；测试全绿，没有为了「可测」新建只剩一个实现的接口；给同事三句话讲不清新结构，说明间接层过深，回 `skills/playbook-ai-coding/SKILL.md` 的瘦身部分减回来。

## 卡片的约定

- 七段固定：先判断：用不用，用哪种；AI 最常写错的；落地时必须回答的问题；真实项目的落地骨架；真实项目怎么做；怎么验证；什么时候不该这么做。
- 「落地时必须回答的问题」是核心。每个问题至少给两个真实项目的选择，取舍不是谁对谁错，是对方的约束照搬前要在自己的场景里确认一遍。
- 代码是原样摘的决定性片段，省略处标 `// ...`。行号只对卡片头部写的 commit 有效。
- 引用的都是开源项目的生产代码；`macrozheng/mall` 这类教学项目不当工业级实现引。

## 还没成卡的主题

下面三篇是自写的形态对照，示例不是真实项目的代码，正在按族替换成卡片。替换完成之前可以先查：

- `references/gof-across-go-java-ts.md`：GoF 23 种模式在 Go、Java、TypeScript 里的惯用形态与常见误用，哪些模式被 Go 的语言特性取代。
- `references/concurrency-patterns.md`：worker pool、fan-in / fan-out、context 取消与超时、singleflight、限流、重试退避、锁与通道的选择。
- `references/enterprise-and-ddd-patterns.md`：分层、六边形、整洁架构、仓储、聚合、限界上下文、CQRS、Saga、事务性发件箱、防腐层。

## 延伸阅读

- 《设计模式：可复用面向对象软件的基础》—— GoF（Erich Gamma 等）
- 《Pattern of Enterprise Application Architecture（PoEAA）》—— Martin Fowler
- 《Domain-Driven Design》—— Eric Evans；《Implementing Domain-Driven Design》—— Vaughn Vernon
- 《Architecture Patterns with Python》（Cosmic Python）—— Harry Percival & Bob Gregory，官网可免费在线阅读
- 《100 Go Mistakes and How to Avoid Them》—— Teiva Harsanyi
