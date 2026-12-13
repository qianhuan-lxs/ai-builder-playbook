---
name: playbook-backend-engineering
description: 后端工程流程主干：接到一个后端任务后按什么顺序做决定——先定规模与一致性要求，再定分层与 API 合同、按清单建表、定性能指标；另有 Java 工程师转 Go 的学习路线与概念对照、32 条带工具规则名的 Go 编码规范。经典方案的细节不在本技能：缓存、分布式锁、限流、索引、事务与锁、秒杀、Feed、SSO、多租户、计费等查经典技术方案库；成熟项目某类业务的表怎么建查行业数据建模库。适用于：设计一个后端功能或 API、定模块边界与依赖方向、建表或改表前过检查清单、定性能指标与压测方案、Java 后端工程师上手 Go、写或评审 Go 代码。
---

# 后端工程：流程主干

读者画像：有 3 年以上经验的后端工程师（Java/Spring 背景，Go 入门），目标是用 AI coding 工具高效交付全栈产品。所有主题先讲问题与取舍，再讲操作，并回答「什么情况下不该这么做」。

本技能只管流程：接到后端任务后按什么顺序做决定，每一步的检查清单在哪。方案细节分在两个库里，同一个专题只在一处写全：

| 你需要什么 | 去哪 |
| --- | --- |
| 一个经典方案怎么选、怎么落地：缓存、分布式锁、限流、索引、事务与锁、幂等、大表与分库分表、高可用 | 经典技术方案库 `skills/playbook-classic-solutions/SKILL.md` |
| 一个业务功能的整体路线：秒杀、Feed 与 IM、任务队列、Saga 与 Outbox、计费账本、SSO、多租户 | 同上，场景翼 |
| 成熟项目在某类业务上把表建成了什么样、为什么 | 行业数据建模库 `skills/playbook-data-modeling/SKILL.md` |
| 单元测试、静态检查、CI 怎么搭 | AI coding 驾驭技能的地基一节 `skills/playbook-ai-coding/SKILL.md` |

## 使用流程

接到后端任务时按顺序过一遍：

1. **先定规模与一致性要求，再选方案**：读写路径分别是什么？峰值 QPS 与数据量多少？延迟目标？必须强一致还是可接受最终一致？这一步的答案决定后面所有选择——不要拿「高并发」方案套小流量系统，也不要为单机系统预先引入分布式组件。
2. **分层、依赖方向、API 合同** → `references/layering-and-api-contract.md`：模块怎么拆、依赖往哪指、统一响应信封与 HTTP status 怎么定、OpenAPI 怎么维护、怎样用测试强制依赖方向。
3. **建表或改表** → 先过 `references/data-modeling-checklist.md`（主键、索引、软删除、审计列、租户列、幂等键、状态机、引用保护）。索引怎么设计、大表怎么拆，查方案库的 SQL 翼；要看成熟项目怎么建表，查建模库。
4. **写路径涉及钱、库存、配额、状态迁移** → `skills/playbook-classic-solutions/references/sql/write-path-correctness.md`：事务边界画在哪、行锁内重校验与条件更新、幂等插入、死锁预防、两种数据库方言的适配。
5. **命中经典问题** → 方案库入口 `skills/playbook-classic-solutions/SKILL.md`：按「解决什么问题」找卡片。每张卡片给方案对比、参考实现、真实项目的做法、AI 最常写错的地方和验证方法。
6. **性能** → `references/performance-engineering.md` 管系统级（定指标、压测、定位瓶颈、防回归）；SQL 慢、锁等待、连接池这类数据库级问题，从 `skills/playbook-classic-solutions/references/sql/db-performance-tuning.md` 的排查路径进。
7. **Go 入门**（Java 工程师视角）→ `references/go-for-java-engineers.md`。
8. **写或评审 Go 代码** → `references/go-coding-standards.md`：32 条带来源和工具规则名的规范（命名、错误、接口、并发、包设计），一份最小的 `golangci.yml` 要点，以及把这些条款写进 `AGENTS.md` 的写法。
9. **交付前怎么验证** → AI coding 驾驭技能的地基一节：先有能跑出通过或失败的检查，再让 AI 改代码。

各 reference 以公开的一手来源为证据：官方文档、论文，以及带 commit 的公开项目代码。其中一部分 Go 代码示例出自开源工作台 ddcat-ai/open-ai-canvas（MIT，commit `037b5833`），以 `路径:行号` 标注。贯穿示例统一用一个假想的「AI 写作工作台」后端：项目、草稿与版本、异步生成任务、按团队计的配额与账本。

## References 一览（何时读）

| 文件 | 何时读 |
| --- | --- |
| `references/layering-and-api-contract.md` | 设计模块结构、定 API 错误合同、定分页与兼容策略、纠结「这一层该不该调用那一层」时。 |
| `references/data-modeling-checklist.md` | 任何建表或改表之前逐项过一遍；含从需求推出表清单，以及主键、软删除、租户、金额、枚举、JSON 列的选型分支。 |
| `references/performance-engineering.md` | QPS 上不去、延迟毛刺、容量估算；做压测之前；要把性能纳入 CI 门禁时。 |
| `references/go-for-java-engineers.md` | 从 Java 转 Go，或要读懂、评审 Go 后端代码时。 |
| `references/go-coding-standards.md` | 写或评审 Go 代码、给仓库定 Go 的 lint 基线时。 |

## 分工原则

- 本技能写顺序与边界：先做什么、后做什么、什么时候不该做。
- 方案库一个问题一篇卡片，写全方案的对比、实现与真实项目证据。
- 建模库把专题落到具体行业项目的表上。
- 同一专题在别处需要时只给一行指向，不复述。

本文件只负责路由与判断流程；所有细节一律进 `references/`，一个文件一个主题。
