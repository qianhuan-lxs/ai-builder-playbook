---
name: playbook-backend-engineering
description: 后端/服务端工程手册：API 设计、分层与依赖方向、表设计与数据建模、事务与锁、MySQL/PostgreSQL/Redis、Go 语言（Java 工程师转 Go）、经典方案（SSO/OAuth、排行榜、秒杀、Feed、IM 消息、任务队列、工作流与 Saga、计费账本、多租户、分布式锁、幂等、唯一 ID、限流）、性能调优、后端面试。适用于：设计一个后端功能或 API、建表、排查数据一致性问题、为新服务选经典方案、Java 后端工程师上手 Go、准备后端系统设计面试。
---

# 后端工程手册

读者画像：有 3 年以上经验的后端工程师（Java/Spring 背景，Go 入门），目标是用 AI coding 工具高效交付全栈产品。所有主题先讲问题与取舍，再讲操作，并回答「什么情况下不该这么做」。

## 使用流程

接到后端任务时按顺序过一遍：

1. **先定规模与一致性要求，再选方案**：读写路径分别是什么？峰值 QPS 与数据量多少？延迟目标？必须强一致还是可接受最终一致？这一步的答案决定后面所有选择——不要拿「高并发」方案套小流量系统，也不要为单机系统预先引入分布式组件。
2. **分层、依赖方向、API 合同** → `references/layering-and-api-contract.md`：模块怎么拆、依赖往哪指、统一响应信封与 HTTP status 怎么定、OpenAPI 怎么维护。
3. **建模** → 先过 `references/data-modeling-checklist.md`（主键、索引、软删除、审计列、租户列、幂等键、状态机、引用保护）；要看成熟项目怎么建表，查行业数据建模库技能 `skills/playbook-data-modeling/SKILL.md`：先在它的跨项目对照里找模式，再读对应行业的卡片。
4. **事务与锁** → `references/transactions-and-locks.md`：事务边界、行锁 + 锁内重校验 + 条件更新、乐观锁、死锁预防、隔离级别与 MVCC、schema 迁移账本、SQLite/PostgreSQL 双方言。
5. **命中经典问题** → 对应 classic 文件：登录/SSO → `references/classic-sso-oauth.md`；排行榜 → `references/classic-leaderboard.md`；秒杀 → `references/classic-seckill.md`；Feed/IM → `references/classic-feed-and-im.md`；任务队列 → `references/classic-task-queue.md`；工作流/Saga/Outbox → `references/classic-workflow-saga-outbox.md`；计费 → `references/classic-billing-ledger.md`；多租户 → `references/classic-multi-tenant.md`；分布式锁/幂等 → `references/classic-distributed-lock-and-idempotency.md`；唯一 ID/限流 → `references/classic-unique-id-and-rate-limiting.md`。
6. **可迁移的工程模式**（租约、冻结-结算、收件箱、准入限流等）→ `references/patterns-catalog.md`。
7. **性能与调优** → `references/performance-engineering.md`（系统级）与 `references/db-performance-tuning.md`（数据库级）。
8. **Go 入门**（Java 工程师视角）→ `references/go-for-java-engineers.md`。
9. **写或评审 Go 代码** → `references/go-coding-standards.md`：32 条带来源和工具规则名的规范（命名、错误、接口、并发、包设计），一份最小的 `golangci.yml` 要点，以及把这些条款写进 `AGENTS.md` 的写法。
10. **系统学习与面试准备** → `references/classic-syllabus.md`：经典主题 → 本技能覆盖文件 → 公开一手来源的总表。

各 reference 以公开的一手来源为证据：官方文档、论文，以及带 commit 的公开项目代码。其中一部分 Go 代码示例出自开源工作台 ddcat-ai/open-ai-canvas（MIT，commit `037b5833`），以 `路径:行号` 标注。贯穿示例统一用一个假想的「AI 写作工作台」后端：项目、草稿与版本、异步生成任务、按团队计的配额与账本。

## References 一览（何时读）

| 文件 | 何时读 |
| --- | --- |
| `references/layering-and-api-contract.md` | 设计模块结构、定 API 错误合同、定分页与兼容策略、纠结「这一层该不该调用那一层」时。 |
| `references/data-modeling-checklist.md` | 任何建表/改表之前，逐项过一遍；含需求到表清单的推导和主键、软删除、租户、金额、枚举、JSON 列的选型分支。 |
| `references/transactions-and-locks.md` | 写路径涉及钱、库存、状态迁移、幂等写入，或要排查死锁与锁等待、规划 schema 迁移时。 |
| `references/go-for-java-engineers.md` | 从 Java 转 Go，或要读懂、评审 Go 后端代码时。 |
| `references/go-coding-standards.md` | 写或评审 Go 代码、给仓库定 Go 的 lint 基线时：32 条带来源与工具规则名的地道规范、最小 `golangci.yml` 要点、「Java 味」改写成地道写法的贯穿示例。 |
| `references/classic-syllabus.md` | 想系统补某个经典专题，或准备后端面试时，用它定位主题与一手资料。 |
| `references/classic-leaderboard.md` | 排行榜/积分榜：数据结构选型、并列名次、分页读取。 |
| `references/classic-seckill.md` | 秒杀/抢购：削峰、防超卖、减库存时机、兜底方案。 |
| `references/classic-feed-and-im.md` | Feed 流与 IM：推拉模式、消息序号、可靠投递、多端同步。 |
| `references/classic-task-queue.md` | 异步/延时任务：租约领取、失败重试、幂等消费。 |
| `references/classic-workflow-saga-outbox.md` | 跨服务长流程：Saga、补偿、事务性 Outbox/Inbox。 |
| `references/classic-billing-ledger.md` | 计费/钱包：报价快照、冻结-结算-退款、账本幂等。 |
| `references/classic-sso-oauth.md` | 登录态、会话管理、SSO、OAuth/OIDC 接入。 |
| `references/classic-multi-tenant.md` | 多租户：隔离级别选择、租户上下文、数据归属。 |
| `references/classic-distributed-lock-and-idempotency.md` | 分布式锁选型、fencing、幂等键设计。 |
| `references/classic-unique-id-and-rate-limiting.md` | 全局唯一 ID 生成、限流算法与放行点。 |
| `references/patterns-catalog.md` | 需要一个模式的准确定义与适用边界时查目录。 |
| `references/performance-engineering.md` | QPS 上不去、延迟毛刺、容量估算等系统级性能问题。 |
| `references/db-performance-tuning.md` | 慢查询、索引失效、连接池、锁等待等数据库级问题。 |

本文件只负责路由与判断流程；所有细节一律进 `references/`，一个文件一个主题。
