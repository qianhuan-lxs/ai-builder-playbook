---
name: playbook-design-patterns
description: 设计模式与系统结构的落地方案库：GoF 各模式在 Go、Java、TypeScript 里的惯用形态对照与常见误用，并发模式（worker pool、pipeline、fan-in/fan-out、singleflight、限流、重试退避），企业应用与 DDD 模式（分层、六边形 / 整洁架构、仓储、聚合、限界上下文、贫血 vs 充血模型、CQRS、Saga、事务性发件箱、防腐层）。何时用、何时别用设计模式的判断框架在「驾驭 AI coding」技能。触发场景：查某个模式在特定语言的地道写法、多 goroutine/线程协作与超时取消、新服务定分层骨架、领域逻辑散在 controller、跨服务一致性、读写模型不对称、评估 CQRS/Saga 值不值。
---

# 设计模式与系统结构的落地方案

针对两类问题：某个具体模式在 Go / Java / TypeScript 里怎么落地；并发协作与系统边界（分层、领域建模、跨服务一致性）的结构怎么定。读者画像：有 Java 后端经验、Go/TypeScript 入门水平的工程师。

「该不该抽象、该不该用某个模式」的判断框架不在本技能，在「驾驭 AI coding」技能：拿不准时先过 `skills/playbook-ai-coding/SKILL.md`（变化轴、四个问题、成本清单、否决清单、信号决策表）；觉得设计太重、想删抽象时看同一个技能的过度设计篇；重构与瘦身的执行也在那里。

## 判断流程

1. **先过判断框架，再来查形态。** 确认变化轴真实存在、决定引入模式之后，才按问题域查下面的 reference；顺序不能反。
2. **按问题域查对应 reference：**

| 问题域 | 读这个 |
| --- | --- |
| 某个 GoF 模式在 Go / Java / TS 里的惯用形态与常见误用 | `references/gof-across-go-java-ts.md` |
| 多个 goroutine/线程的协作、超时、取消、重复请求打爆下游 | `references/concurrency-patterns.md` |
| 分层混乱、领域逻辑散在 controller、跨服务一致性、读写模型不对称 | `references/enterprise-and-ddd-patterns.md` |

3. **落地后复查**：新引入的抽象至少服务两个真实调用点；测试全绿，没有为了「可测」新建只剩一个实现的接口；给同事三句话讲不清新结构，说明间接层过深，回 `skills/playbook-ai-coding/SKILL.md` 的瘦身部分减回来。

## references

- `references/gof-across-go-java-ts.md` —— GoF 23 种模式按创建型/结构型/行为型分组的速查。查某个具体模式的意图、三种语言惯用形态和常见误用；重点讲清哪些模式被 Go 的语言特性（隐式接口、闭包、一等函数）取代。
- `references/concurrency-patterns.md` —— 并发模式对照。处理 worker pool、pipeline、fan-in/fan-out、context 取消、errgroup、singleflight、限流、幂等与重试退避、锁 vs channel 的选择；含 Java JUC 与虚拟线程对照。
- `references/enterprise-and-ddd-patterns.md` —— 企业应用与 DDD 模式。定分层、六边形/整洁架构、仓储/工作单元、聚合、限界上下文、CQRS、Saga、事务性发件箱、防腐层；含 DDD 适用规模判断与落地误区。

## 延伸阅读

- 《设计模式：可复用面向对象软件的基础》—— GoF（Erich Gamma 等）
- 《Pattern of Enterprise Application Architecture（PoEAA）》—— Martin Fowler
- 《Domain-Driven Design》—— Eric Evans；《Implementing Domain-Driven Design》—— Vaughn Vernon
- 《Architecture Patterns with Python》（Cosmic Python）—— Harry Percival & Bob Gregory，官网可免费在线阅读
- 《100 Go Mistakes and How to Avoid Them》—— Teiva Harsanyi
- 极客时间专栏《设计模式之美》—— 王争；《DDD实战课》—— 欧创新；《如何落地业务建模》—— 徐昊
