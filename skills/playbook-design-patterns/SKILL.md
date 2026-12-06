---
name: playbook-design-patterns
description: 设计模式的取舍与重构实践：何时用、何时别用设计模式，以及 Go / Java / TypeScript 三种语言的惯用形态对照。触发场景：该不该抽象、接口设计、代码坏味道（长函数、重复代码、依恋情节、数据泥团）、重构手法与小步提交、过度设计与 YAGNI、DDD 与限界上下文、贫血 vs 充血模型、六边形 / 整洁架构、CQRS、Saga、事务性发件箱、防腐层、并发模式（worker pool、pipeline、fan-in/fan-out、singleflight、限流、重试退避）、遗留系统重写 vs 渐进改造。
---

# 设计模式的取舍

针对三类问题：这段代码该怎么抽象、该不该用某个设计模式；代码开始变臭了怎么办；系统边界和领域建模该怎么定。读者画像：有 Java 后端经验、Go/TypeScript 入门水平的工程师。所有结论先讲问题与取舍，再讲操作。

## 判断流程

**第一步：定位异味，再选手法。** 先判断问题的类别，不要从「我想用某个模式」出发。常见异味及归属：

- 长函数、重复代码、长参数列表、数据泥团、依恋情节（Feature Envy）、消息链（火车代码）、散弹式修改 → 这是重构问题，走 `references/refactoring-moves.md`。
- 分支膨胀、每加一种类型就要改一串 if/else、回调嵌套、通知扩散 → 先看是不是缺一个「变化轴」，走 `references/pattern-selection.md` 判断，再查具体模式在三种语言里的形态 `references/gof-across-go-java-ts.md`。
- 多个 goroutine/线程的协作、超时、取消、重复请求打爆下游 → 走 `references/concurrency-patterns.md`。
- 分层混乱、领域逻辑散在 controller、跨服务一致性、读写模型不对称 → 走 `references/enterprise-and-ddd-patterns.md`。
- 觉得当前设计太重、为了将来而写的代码越来越多 → 走 `references/over-engineering-antidotes.md`。

**第二步：引入模式前，先过四个问题**（详见 `references/pattern-selection.md`）：

1. 变化轴是真的吗——第二个实例已经出现或可以具体指认，还是只是想象中的需求？
2. 不用模式、写得最土的版本是什么？它会具体在哪里疼？
3. 用了模式，间接层的成本（类型数、文件数、跳转次数、新人理解时间）由谁付、付多久？
4. 如果选错了，用重构退回来的成本是多少？

四个问题有一个答不上来，就先不引入模式，写下变化轴假设，等它出现再说。

**第三步：按问题类别查对应 reference：**

| 问题域 | 读这个 |
| --- | --- |
| 并发与异步 | `references/concurrency-patterns.md` |
| 系统边界、分层、领域建模、跨服务一致性 | `references/enterprise-and-ddd-patterns.md` |
| 某个 GoF 模式在 Go / Java / TS 里的惯用形态 | `references/gof-across-go-java-ts.md` |
| 重构的执行（先测试、小步、手法目录） | `references/refactoring-moves.md` |
| 怀疑设计过重、想删抽象 | `references/over-engineering-antidotes.md` |

**第四步：执行后复查。** 重构和抽象落地后自查三条：

- 测试是否仍然全绿、没有为了「可测」而新建只剩一个实现的接口？
- 新引入的抽象是否至少服务两个真实调用点？
- 能否给同事用三句话讲清楚新结构（讲不清说明间接层过深，回到 `references/over-engineering-antidotes.md`）。

## references

- `references/pattern-selection.md` —— 选型框架。读它来回答「该不该用模式」：出现什么信号时考虑哪个模式的决策表、变化轴识别、模式的成本清单、三次原则、面向对象 vs 面向过程、组合 vs 继承、接口 vs 抽象类在三种语言里的判断标准、同一模式在三种语言里的态度差异。
- `references/gof-across-go-java-ts.md` —— GoF 23 种模式按创建型/结构型/行为型分组的速查。读它来查某个具体模式的意图、三种语言惯用形态和常见误用；重点讲清哪些模式被 Go 的语言特性（隐式接口、闭包、一等函数）取代。
- `references/concurrency-patterns.md` —— 并发模式对照。读它来处理 worker pool、pipeline、fan-in/fan-out、context 取消、errgroup、singleflight、限流、幂等与重试退避、锁 vs channel 的选择；含 Java JUC 与虚拟线程对照。
- `references/enterprise-and-ddd-patterns.md` —— 企业应用与 DDD 模式。读它来定分层、六边形/整洁架构、仓储/工作单元、聚合、限界上下文、CQRS、Saga、事务性发件箱、防腐层；含 DDD 适用规模判断与落地误区。
- `references/refactoring-moves.md` —— 重构手法目录。读它来执行重构：先有测试、坏味道到手法的映射、常用手法的前后对照、一段臃肿代码的七步连续重构演示（每步带验证与提交信息）、小步提交节奏、AI 生成代码的重构顺序、什么时候不该重构。
- `references/over-engineering-antidotes.md` —— 过度设计的解药。读它来删抽象、判断重写还是渐进改造：YAGNI、KISS、Worse is Better、Simple Made Easy、Chesterton's Fence、Hyrum's Law、技术债原始定义、AI 时代为什么更容易过度设计。

## 延伸阅读

- 《设计模式：可复用面向对象软件的基础》—— GoF（Erich Gamma 等）
- 《重构：改善既有代码的设计（第 2 版）》—— Martin Fowler
- 《Pattern of Enterprise Application Architecture（PoEAA）》—— Martin Fowler
- 《Domain-Driven Design》—— Eric Evans；《Implementing Domain-Driven Design》—— Vaughn Vernon
- 《Architecture Patterns with Python》（Cosmic Python）—— Harry Percival & Bob Gregory，官网可免费在线阅读
- 《100 Go Mistakes and How to Avoid Them》—— Teiva Harsanyi
- 极客时间专栏《设计模式之美》—— 王争；《DDD实战课》—— 欧创新；《如何落地业务建模》—— 徐昊
