# 方案库指南：模板、证据、来源与覆盖范围

> 解决什么问题：往经典技术方案库里写一篇、改一篇或核对一篇时，按什么规格写、证据怎么放、来源怎么用、调研过哪些同类项目、还有哪些专题没覆盖。
> 何时读：要往库里加一篇卡片或一篇精编；评审别人写的卡片；想知道某个专题为什么归在这一翼、为什么还没写。

## 1. 这个库是什么

后端这条线上分三样东西：后端工程技能管流程（分层、建表清单、性能方法），行业数据建模库回答「表怎么建」，本库回答「方案怎么选、怎么落地」。

| 一翼 | 目录 | 收什么 |
| --- | --- | --- |
| 业务与技术场景 | `references/scenarios/` | 从业务问题出发的路线图，跨 Redis、数据库、消息队列多种技术：秒杀、Feed、登录、多租户、计费 |
| Redis 经典场景 | `references/redis/` | 以 Redis 为工具的专题 |
| 高并发高可用 SQL | `references/sql/` | 以关系库为工具的专题，MySQL 为主、PostgreSQL 并列 |
| advanced-java 精编 | `references/digests/` | 一份中文进阶资料按主题摘编，保留工程问答的细节 |

归类规则是**一个问题一篇卡片**：跨多种技术的按业务问题归场景翼，以 Redis 为工具的归 Redis 翼，以关系库为工具的归 SQL 翼。同一个问题不写两篇；场景卡片给路线图，路线里某一环的细节链到 Redis 翼或 SQL 翼。

本库和另外两个技能的衔接：建表前的检查清单在后端工程技能；成熟项目某类业务的表怎么建，查建模库。

## 2. 读卡片的约定

- 头部的「解决什么问题」「何时读」由 `scripts/build-solutions-index.mjs` 汇成技能入口里的索引，不要手改索引。
- 「状态」只有两种：**草稿**是存量内容，已迁进库里但还没按模板补全；**定稿**七段齐全，「真实项目怎么做」至少两行。引用草稿时留意。
- 「核对时的版本」写卡片核对时依据的软件与文档版本。数据库与中间件的行为随版本变化，跨版本先查官方文档。
- 落地骨架是说明性示例，每段开头写明验证到哪一步：「实跑」是在本机跑过并附步骤；「编译通过」只保证代码能编译，没有连真实的 Redis 或数据库运行；「未实跑」只对照了官方文档。用之前按自己的环境再核一遍。
- 判断性内容以「判断：」开头；事实性内容有出处。

## 3. 卡片模板

卡片是给强模型看的引导，不是教程。读者是加载这份技能的模型和有经验的工程师，他们本来就会写这些代码；卡片只写不看就会做错、会写出过时写法、或者会越界的地方。每句话问一遍：删掉以后，模型会不会做错？不会就删。

### 头部

```
# <专题>：<一句话结论>

> 解决什么问题：一句话。
> 何时读：一句话，写清触发场景。
> 核对时的版本：Redis 7.x 文档、MySQL 8.x 文档等。
> 状态：草稿 | 定稿（草稿要注明原因）
```

标题冒号前是专题名，索引里显示的就是它。

### 七段

```
## 1. 先判断：用不用，用哪种      量级分界、劝退与替代做法、方案对比表、决策规则
## 2. AI 最常写错的              表：错写 | 改成 | 为什么。评审 AI 代码的清单
## 3. 容易记错或过时的事实        模型的知识可能过期或记错的事实，一句一条
## 4. 落地骨架                  只给决定性的片段：命令、Lua、SQL、几行代码
## 5. 怎么验证                  能执行的命令、SQL、监控指标、压测方法
## 6. 线上事故速查              表：现象 | 常见根因 | 先做什么
## 7. 真实项目怎么做            表：项目 | 位置 | 做法 | 取舍
## 面试追问                    可选，不超过 3 条，一行一条
## 来源                    [n] 编号，类型标签与仓库约定一致
## 延伸阅读                书与专栏只写名称与作者
```

对各段的要求：

- **先判断**：多数专题在量级不够时是负收益。写清量级分界（并发、数据量、一致性要求）、「不该这么做的时候用什么代替」、方案对比（`方案 | 什么时候选 | 弱点`）和按优先级排的决策规则。判断句以「判断：」开头。
- **AI 最常写错的**：全卡最重要的部分。AI 生成这块代码时最常犯的错，每条给出错写法和正确写法的差别，一句话说清原因，带出处。可以合并明显重复的条目，不能悄悄删。
- **容易记错或过时的事实**：只收版本默认值、已弃用的 API、官方文档的现行口径、反直觉的行为。定义、教科书式的机制讲解、推导过程、算法步骤不写。
- **落地骨架**：Redis 给命令序列与 Lua 全文；SQL 给语句与建表语句；应用层代码只留决定性的几行到十几行。不写 import、构造器、字段声明、辅助方法和完整的类，模型自己会补。每段前面一句话说清这段骨架替读者做了哪个决定，并写明验证到哪一步：实跑、编译通过、未实跑。Java 能编译的用本机 JDK 按卡片原文编译，版本写进 `[exp]` 来源；没有 jar 的库把方法名对照快照源码核对；Go、Lua、SQL 没有工具链，如实写「未实跑」。
- **怎么验证**：写读者能直接执行的东西。实跑过的标「实跑」并给出步骤与输出；没条件实跑的写明「未实跑」。
- **真实项目怎么做**：至少两个开源实现。「位置」写 `路径:行号`，行号基于「来源」里声明的 commit；「取舍」写对方为什么这么做、照搬前要确认的约束。「项目」一栏写 GitHub 上的仓库名，保留原大小写（如 `ShedLock`、`ruoyi-vue-pro`、`open-ai-canvas`），不带 owner；owner、许可证与 commit 写在「来源」里。真实实现索引按这一格的写法归并同一项目，同一个仓库在不同卡片里必须同名。找不到可引用的实现就如实写「未找到可引用的开源实现」，不凑数。
- **不新增事实**：改写和压缩只能用已经核实过的内容，不引入新的数字、版本、默认值和 API 名称。
- **语气**：短句，一条一个意思。不写教学口吻，不称呼读者。
- **行数**：正文（「来源」之前）通常 100 到 150 行，整篇 150 到 230 行。写长了回到本节开头的那个问题继续删。

### 精编的模板

精编是「拿」：原文的干货保留，只做重排、合并、删站点噪音。文件开头写明出处、取用了哪些文件、做了哪些改动、删掉了什么。过时的说法不删，在原处紧跟一行「编注：」。精编同样有头部三行与状态；它不要求「真实项目怎么做」。

## 4. 证据规则

- **出处类型**：`[doc]` 官方文档，`[paper]` 论文，`[oss]` 开源仓库（写许可证、commit、路径），`[book]` 书，`[exp]` 可复现实验（写步骤），`[case]` 本仓库的案例拆解。正文用 `[n]` 指向文末「来源」。
- **代码位置**：`路径:行号`，行号只对声明的 commit 有效，必须对着带行号的原文数出来。写完用 `skills/playbook-project-research/scripts/audit-citations.mjs` 对着本地快照核一遍。
- **官方文档是事实依据**：事实与命令语义以官方文档为准。二手资料与官方文档不一致时，以官方文档为准，并把出入写进卡片。
- **不编造**：版本号、参数默认值、许可证、行号都要核实过才写；没核实的写「未核实」。
- **不写本机路径**：快照路径不进仓库，只写仓库相对路径与 commit。

## 5. 来源怎么用

这个库是个人学习手册，自用不商用，原则是拿来主义：好的资料直接拿，不重复造轮子。按来源能不能取用分两类：

| 来源 | 怎么用 |
| --- | --- |
| 带开源或知识共享许可证的资料：advanced-java、JavaGuide、system-design-primer、Redis 与微软的官方技能、各类实现仓库 | 整段拿、改着拿都行。文件头或「来源」留一行出处，方便回查和更新 |
| 没有许可证的资料（小林 coding、CS-Notes）与付费专栏、书籍 | 通读，吃透后用自己的话写进卡片，署名，不贴原文 |

写一篇卡片的流程是**先拿后补**：

1. **拿**：把各来源里这个专题最好的部分拼齐——结论、取舍、坑。
2. **补**：补落地骨架、真实项目怎么做、AI 最常写错的、怎么验证。这四样是二手资料通常没有的。
3. **核对**：对着官方文档核实事实，标出过时内容。
4. **删**：把教程体的内容删掉——定义、机制讲解、推导过程、完整的类。标准只有一个：删掉以后，强模型会不会做错。不会就删。
5. **查重**：用了无许可证来源或付费内容的卡片，与本地语料做一次长片段重合扫描，确保没有贴原文。

## 6. 调研与对标记录

建库之前调研了市面上同类项目。结论：方法论类技能已经饱和，后端方案知识是空的，所以本库只做后者。逐项记录借了什么：

| 项目 | 是什么 | 许可证 | 借了什么 |
| --- | --- | --- | --- |
| [anthropics/skills](https://github.com/anthropics/skills) | Agent Skills 规范与官方示例 | README 声明 Apache-2.0 | 技能目录结构（入口加参考文件）与规范本身 |
| [obra/superpowers](https://github.com/obra/superpowers) | 开发方法论技能库 | MIT | TDD 技能里「先看到测试失败、跑全量测试」的做法，用于验证地基 |
| [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills) | Vercel 官方技能库 | README 声明 MIT | 规则快照固定到上游 commit 加 SHA-256；与「固定 commit 取证」是同一个做法 |
| [github/spec-kit](https://github.com/github/spec-kit)、[Fission-AI/OpenSpec](https://github.com/Fission-AI/OpenSpec)、[bmad-code-org/BMAD-METHOD](https://github.com/bmad-code-org/BMAD-METHOD) | 规格驱动与流程方法论 | 均为 MIT，BMAD 另附商标声明 | 按任务轻重分级的做法（小改动直接做，大改动才上规格），用于合并后的 AI coding 入口 |
| [redis/agent-skills](https://github.com/redis/agent-skills) | Redis 官方技能库，快照里有 14 个技能目录：8 个讲 Redis 用法，6 个讲 Agent 应用（记忆、意图路由、上下文网关等） | MIT | 讲 Redis 用法的 8 个入口多在 120 行以内，仓库带评测；它的技能表当对账清单。它偏客户端用法与 AI 应用，没有锁、限流、延迟队列、缓存一致性这些业务场景，正是本库 Redis 翼要做的 |
| [microsoft/postgres-skills](https://github.com/microsoft/postgres-skills) | 微软 PostgreSQL 技能，3 个技能、60 余篇参考文档 | MIT | 每个专题标「LLM 会写错什么」，卡片里「AI 最常写错的」取自这个做法；PostgreSQL 专题与它对照 |
| [wshobson/agents](https://github.com/wshobson/agents) | 90 多个领域插件 | MIT | `postgresql-table-design` 技能的骨架（何时用、核心规则、易错点、类型、约束、索引、示例、深入阅读）与本库模板一致；它的测试与 CI 插件用于验证地基 |
| [microsoft/skills](https://github.com/microsoft/skills) | 面向 Azure SDK 与 Microsoft Foundry 的技能库，README 称有 175 个技能 | MIT | 每个技能带验收标准与测试场景；评测列为后续可选项 |
| [Harness engineering](https://openai.com/index/harness-engineering/)、[Claude Code 最佳实践](https://code.claude.com/docs/en/best-practices) | 两家的一手文章 | 文章 | 「给 agent 一个能跑出通过或失败的检查」「lint 报错里写修复说明」，验证地基的依据 |
| [donnemartin/system-design-primer](https://github.com/donnemartin/system-design-primer) | 系统设计入门 | CC BY 4.0 | 缓存与数据库两章的专题清单 |
| [doocs/advanced-java](https://github.com/doocs/advanced-java) | Java 进阶面试与架构资料 | CC BY-SA 4.0 | 精编的底本 |
| [Snailclimb/JavaGuide](https://github.com/Snailclimb/JavaGuide) | Java 面试指南 | Apache-2.0 | MySQL 与 Redis 目录对照，可取用的中文深度来源 |
| [xiaolincoder/CS-Base](https://github.com/xiaolincoder/CS-Base)、[CyC2018/CS-Notes](https://github.com/CyC2018/CS-Notes) | 图解网络、系统、MySQL、Redis | 无许可证 | 只当选题清单与通读材料，用自己的话写 |
| [ByteByteGoHq/system-design-101](https://github.com/ByteByteGoHq/system-design-101) | 系统设计图卡 | CC BY-NC-ND 4.0 | 只看专题，不取图 |
| [ashishps1/awesome-system-design-resources](https://github.com/ashishps1/awesome-system-design-resources) | 系统设计资源清单 | GPL-3.0 | 链接清单，用来找专题与延伸文章 |
| 极客时间各专栏 | 见「延伸阅读」 | 付费 | 选题与通读材料，只署名 |

Redis 官方那篇[介绍文章](https://redis.io/blog/we-built-an-agent-skill-so-ai-writes-redis-code)把 AI 写中间件代码的三类毛病说得很准：拿几年前的旧写法、有成熟方案却现场拼一个、不知道自己不知道（循环里用 `KEYS *`）。本库每篇卡片的「AI 最常写错的」就是对着这三类毛病写的。

## 7. 覆盖范围

### 业务与技术场景（12）

| 专题 | 文件 | 状态 |
| --- | --- | --- |
| 秒杀 | seckill.md | 草稿，自后端工程技能迁入 |
| Feed 流、计数与 IM 消息 | feed-and-im.md | 草稿，自后端工程技能迁入 |
| 任务队列 | task-queue.md | 草稿，自后端工程技能迁入 |
| 工作流、Saga 与 Outbox | workflow-saga-outbox.md | 草稿，自后端工程技能迁入 |
| 计费与账本 | billing-ledger.md | 草稿，自后端工程技能迁入 |
| 单点登录与 OAuth | sso-oauth.md | 草稿，自后端工程技能迁入 |
| 多租户 | multi-tenant.md | 草稿，自后端工程技能迁入 |
| 唯一 ID | unique-id.md | 待写（内容暂在 Redis 翼的 rate-limiting.md 里） |
| 真实项目模式目录 | patterns-catalog.md | 草稿，自后端工程技能迁入 |
| 熔断、降级与隔离 | circuit-breaking-and-degradation.md | 待写 |
| 消息队列选型 | message-queue-selection.md | 待写 |
| 分布式调度 | distributed-scheduling.md | 待写 |

### Redis 经典场景（23）

| 专题 | 文件 | 状态 |
| --- | --- | --- |
| 数据结构选型 | data-structures.md | 待写 |
| 原子性：单命令、MULTI、Lua、Pipeline、WATCH | atomicity-lua-pipeline.md | 待写 |
| 过期删除、内存淘汰与碎片 | memory-and-eviction.md | 待写 |
| 持久化：RDB、AOF 与混合持久化 | persistence.md | 待写 |
| 主从、哨兵、Cluster 与脑裂 | replication-and-ha.md | 待写 |
| key 规范、连接池、超时重试与排障 | client-and-troubleshooting.md | 待写 |
| 缓存读写策略与 TTL 设计 | cache-read-write-strategies.md | 待写 |
| 缓存穿透、击穿与雪崩 | cache-penetration-breakdown-avalanche.md | 定稿 |
| 缓存与数据库一致性 | cache-consistency.md | 待写 |
| 热 key 与大 key | hot-key-big-key.md | 待写 |
| 分布式锁 | distributed-lock.md | 定稿 |
| 限流 | rate-limiting.md | 草稿，自后端工程技能迁入（唯一 ID 部分将拆到场景翼） |
| 幂等键与去重 | idempotency-dedup.md | 待写 |
| 延迟队列与定时任务 | delay-queue.md | 待写 |
| 排行榜 | leaderboard.md | 草稿，自后端工程技能迁入 |
| 计数器与未读数 | counter-and-unread.md | 待写 |
| 位图：签到、活跃与布尔标签 | bitmap.md | 待写 |
| HyperLogLog：UV 去重 | hyperloglog.md | 待写 |
| GEO：附近的人与店 | geo.md | 待写 |
| Pub/Sub、List 与 Stream：通知与轻量队列 | pubsub-stream-queue.md | 待写 |
| 补全与集合运算 | autocomplete-and-set.md | 待写 |
| 库存扣减 | inventory-deduction.md | 待写 |
| 登录态、会话与令牌黑名单 | session-and-token.md | 待写 |

### 高并发高可用 SQL（16）

| 专题 | 文件 | 状态 |
| --- | --- | --- |
| SQL 评审清单 | sql-review-checklist.md | 待写 |
| 索引设计 | index-design.md | 定稿 |
| 读懂执行计划 | execution-plan.md | 待写 |
| 查询改写：深分页、count、排序、join、批量写 | query-rewriting.md | 待写 |
| 事务隔离级别与三大日志 | transactions-and-isolation.md | 待写 |
| 锁与死锁 | locks-and-deadlocks.md | 定稿 |
| 幂等写入与 upsert | idempotent-writes-and-upsert.md | 定稿 |
| 写路径的正确写法（应用层） | write-path-correctness.md | 草稿，自后端工程技能迁入 |
| 慢查询治理 | slow-query-triage.md | 待写 |
| 高并发写入：热点行、批量、自增、队列化 | high-concurrency-writes.md | 待写 |
| 大表与分库分表 | large-tables-and-sharding.md | 待写 |
| 主从复制与读写分离 | replication-and-read-write-splitting.md | 待写 |
| 高可用：切换、备份恢复、误删恢复 | high-availability.md | 待写 |
| 在线改表 | online-schema-change.md | 待写 |
| 连接池、超时与重试 | pooling-timeouts-retries.md | 待写 |
| PostgreSQL 性能专题 | postgresql-performance.md | 待写 |

`db-performance-tuning.md` 是从后端工程技能迁入的排查路径，按小节拆进上面各篇；全部拆完后删除。

### advanced-java 精编（4）

| 专题 | 文件 | 状态 |
| --- | --- | --- |
| 缓存与 Redis | advanced-java-cache-and-redis.md | 定稿 |
| 消息队列 | advanced-java-message-queue.md | 待写 |
| 分库分表与读写分离 | advanced-java-sharding-read-replica.md | 待写 |
| 限流、熔断、降级与高可用 | advanced-java-rate-limit-ha.md | 待写 |

### 已知缺口

- 实跑验证：本机没有 Redis、MySQL、PostgreSQL、Go 工具链与 Docker。方案库卡片里的命令、Lua、SQL、Go 都没有运行过，Java 骨架摘自已按原文编译通过的完整类；真正运行过的只有精编里的 LRU 示例和 AI coding 技能「单元测试与 TDD」里的测试示例。有条件时优先补这一项。
- Redis 官方技能有而本库没做的三个专题：全文与向量检索、LLM 语义缓存、Agent 记忆。它们偏 AI 应用方向，等有真实项目可引时再补。
- 通知与推送、搜索、文件存储三个业务场景还没排期。
- 位图、HyperLogLog、GEO、Stream、订阅 binlog 更新缓存这几个专题，已拆解的 17 个项目里没有可引用的实现，需要另找开源项目。

## 8. 一手来源总表

写卡片时按专题找来源。链接都是核对过能打开的；版本以打开时的官方文档为准。

| 专题 | 一手来源 |
| --- | --- |
| MySQL 索引、执行计划、优化 | [MySQL 8.0 Reference Manual：Optimization](https://dev.mysql.com/doc/refman/8.0/en/)；[EXPLAIN Output Format](https://dev.mysql.com/doc/refman/8.0/en/explain-output.html)；[ORDER BY Optimization](https://dev.mysql.com/doc/refman/8.0/en/order-by-optimization.html)；[LIMIT Optimization](https://dev.mysql.com/doc/refman/8.0/en/limit-optimization.html)；[Use The Index, Luke](https://use-the-index-luke.com/) |
| MySQL 事务、锁与 MVCC | [InnoDB Locking](https://dev.mysql.com/doc/refman/8.0/en/innodb-locking.html)；[InnoDB Multi-Versioning](https://dev.mysql.com/doc/refman/8.0/en/innodb-multi-versioning.html)；[InnoDB Change Buffer](https://dev.mysql.com/doc/refman/8.0/en/innodb-change-buffer.html)；[InnoDB Limits](https://dev.mysql.com/doc/refman/8.0/en/innodb-restrictions-limitations.html) |
| MySQL 写入、刷脏与慢查询 | [Buffer Pool Flushing](https://dev.mysql.com/doc/refman/8.0/en/innodb-buffer-pool-flushing.html)；[The Slow Query Log](https://dev.mysql.com/doc/refman/8.0/en/slow-query-log.html)；[Statement Summary Tables](https://dev.mysql.com/doc/refman/8.0/en/performance-schema-statement-summary-tables.html) |
| MySQL 复制与高可用 | [Semisynchronous Replication](https://dev.mysql.com/doc/refman/8.0/en/replication-semisync.html) |
| PostgreSQL 并发与调优 | [Concurrency Control](https://www.postgresql.org/docs/current/mvcc.html)；[Explicit Locking](https://www.postgresql.org/docs/current/explicit-locking.html)；[Transaction Isolation](https://www.postgresql.org/docs/current/transaction-iso.html)；[Using EXPLAIN](https://www.postgresql.org/docs/current/using-explain.html)；[Index Types](https://www.postgresql.org/docs/current/indexes-types.html)；[Routine Vacuuming](https://www.postgresql.org/docs/current/routine-vacuuming.html)；[pg_stat_statements](https://www.postgresql.org/docs/current/pgstatstatements.html)；[Number Of Database Connections](https://wiki.postgresql.org/wiki/Number_Of_Database_Connections)；[Row Level Security](https://www.postgresql.org/docs/current/ddl-rowsecurity.html) |
| Redis 数据结构与延迟 | [Sorted sets](https://redis.io/docs/latest/develop/data-types/sorted-sets/)；[Latency](https://redis.io/docs/latest/operate/oss_and_stack/management/optimization/latency/)；[SLOWLOG](https://redis.io/docs/latest/commands/slowlog/)；[ZADD](https://redis.io/commands/zadd/) |
| 登录、SSO 与 OAuth | [RFC 6749](https://www.rfc-editor.org/rfc/rfc6749)；[RFC 7636](https://www.rfc-editor.org/rfc/rfc7636)；[RFC 9700](https://www.rfc-editor.org/rfc/rfc9700)；[OpenID Connect Core 1.0](https://openid.net/specs/openid-connect-core-1_0.html)；[keycloak](https://github.com/keycloak/keycloak)（Apache-2.0）；[ory/hydra](https://github.com/ory/hydra)（Apache-2.0） |
| 多租户 | [Architect multitenant solutions](https://learn.microsoft.com/en-us/azure/architecture/guide/multitenant/overview)；[Approaches for storage and data](https://learn.microsoft.com/en-us/azure/architecture/guide/multitenant/approaches/storage-data) |
| 分布式锁与 Redlock 之争 | [Martin Kleppmann：How to do distributed locking](https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html)；[Antirez：Is Redlock safe?](http://antirez.com/news/101)；[redisson](https://github.com/redisson/redisson)（Apache-2.0） |
| 幂等 | [Stripe：Idempotent requests](https://docs.stripe.com/api/idempotent_requests)；[Stripe：Designing robust and predictable APIs with idempotency](https://stripe.com/blog/idempotency)；[IETF Draft：Idempotency-Key HTTP Header Field](https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/) |
| 分布式事务、Saga 与 Outbox | [microservices.io：Saga](https://microservices.io/patterns/data/saga.html)；[Transactional outbox](https://microservices.io/patterns/data/transactional-outbox.html)；[Debezium：Outbox Event Router](https://debezium.io/documentation/reference/stable/transformations/outbox-event-router.html)；[temporal](https://github.com/temporalio/temporal)（MIT） |
| 唯一 ID | [RFC 9562](https://www.rfc-editor.org/rfc/rfc9562)；[Meituan-Dianping/Leaf](https://github.com/Meituan-Dianping/Leaf)（Apache-2.0） |
| 限流 | [Stripe：Scaling your API with rate limiters](https://stripe.com/blog/rate-limiters)；[Cloudflare：Rate limiting rules](https://developers.cloudflare.com/waf/rate-limiting-rules/)；[bucket4j](https://github.com/bucket4j/bucket4j)（Apache-2.0）；[golang/time](https://github.com/golang/time)（BSD-3-Clause）；[redis-cell](https://github.com/brandur/redis-cell)（MIT） |
| 任务队列与延迟任务 | [BullMQ 文档](https://docs.bullmq.io/)；[river](https://github.com/riverqueue/river)（MPL-2.0） |
| 排行榜 | [阿里面试：亿级 Redis 排行榜如何设计](https://www.cnblogs.com/crazymakercircle/p/18560129)；[深度剖析排行榜设计：从基础到亿级用户场景](https://cloud.tencent.com/developer/article/2501278) |
| Feed 与 IM | [The Architecture Twitter Uses to Deal with 150M Active Users](https://highscalability.com/the-architecture-twitter-uses-to-deal-with-150m-active-users)；[open-im-server](https://github.com/openimsdk/open-im-server)（Apache-2.0）；[turms](https://github.com/turms-im/turms)（Apache-2.0） |
| 计费与账本、秒杀 | [killbill](https://github.com/killbill/killbill)（Apache-2.0）；[macrozheng/mall](https://github.com/macrozheng/mall)（Apache-2.0，教学项目） |
| 性能方法 | [Brendan Gregg：The USE Method](https://www.brendangregg.com/usemethod.html)；[Flame Graphs](https://www.brendangregg.com/flamegraphs.html)；[Google SRE Book：Monitoring Distributed Systems](https://sre.google/sre-book/monitoring-distributed-systems/)；[The Tail at Scale](https://cacm.acm.org/research/the-tail-at-scale/)；[Tom Wilkie：The RED Method](https://grafana.com/blog/the-red-method-how-to-instrument-your-services)；[Go Blog：Profiling Go Programs](https://go.dev/blog/pprof)；[openjdk/jmh](https://github.com/openjdk/jmh)；[Grafana k6：Test types](https://grafana.com/docs/k6/latest/testing-guides/test-types/) |
| 共识与分布式系统 | [MIT 6.824（现编号 6.5840）](https://pdos.csail.mit.edu/6.824/) |

### 中文深度资料去哪找

写卡片时「拿」的主要是这几份。路径是各仓库里的目录；许可证核对自仓库里的 LICENSE 文件或 GitHub 的许可证标识。

| 资料 | 许可证 | 写哪些专题时去翻 |
| --- | --- | --- |
| [doocs/advanced-java](https://github.com/doocs/advanced-java) | CC BY-SA 4.0；README 注明大部分内容来自中华石杉 | `docs/high-concurrency/` 下 Redis 12 篇、分库分表 4 篇、消息队列、限流；`docs/high-availability/`（Hystrix 与 Sentinel）；`docs/distributed-system/`（分布式锁、幂等、session、事务、CAP）；`docs/big-data/`（海量数据处理题） |
| [Snailclimb/JavaGuide](https://github.com/Snailclimb/JavaGuide) | Apache-2.0 | `docs/database/mysql/`（索引、执行计划、日志、事务隔离、MVCC、备份恢复、建表规范）与 `docs/database/redis/`（数据结构、持久化、集群、内存碎片、延迟任务、Stream、三种读写策略）；`docs/high-performance/`（深分页、SQL 优化、读写分离与分库分表）；`docs/high-availability/`（限流、熔断降级、幂等、超时重试、冗余）；`docs/distributed-system/`（分布式锁、ID、事务、API 网关） |
| [xiaolincoder/CS-Base](https://github.com/xiaolincoder/CS-Base) | 无许可证，只用自己的话写 | `mysql/`（索引、锁、日志、事务、缓冲池）与 `redis/`（数据结构、持久化、集群）的图解讲解 |
| [CyC2018/CS-Notes](https://github.com/CyC2018/CS-Notes) | 无许可证，只用自己的话写 | `notes/MySQL.md`、`notes/Redis.md`、`notes/Redis - 进阶.md` 的提纲式笔记 |
| [dunwu/db-tutorial](https://github.com/dunwu/db-tutorial) | CC BY-SA 4.0 | `docs/12.数据库` 下按数据库类型分的笔记（关系型、文档、KV、列式、搜索引擎） |
| [yongxinz/backend-interview](https://github.com/yongxinz/backend-interview) | MIT | `MySQL/`、`Redis/`、`MongoDB/`、`中间件/`、`项目与架构/` 下的面试题汇总，当自测清单 |
| [donnemartin/system-design-primer](https://github.com/donnemartin/system-design-primer) | CC BY 4.0 | 英文的系统设计入门，按主题索引，用来补方案对比的框架 |
| [ByteByteGoHq/system-design-101](https://github.com/ByteByteGoHq/system-design-101) | CC BY-NC-ND 4.0 | 只看专题与讲法，不取图 |
| [ashishps1/awesome-system-design-resources](https://github.com/ashishps1/awesome-system-design-resources) | GPL-3.0 | 找延伸文章与系统设计面试题 |

### 实现仓库

「落地骨架」和「真实项目怎么做」优先从这些仓库里找，取 `路径:行号` 时固定 commit。许可证核对自仓库里的 LICENSE 文件。业务系统的表结构去建模库对照，见第 9 节。

| 仓库 | 许可证 | 能引什么 |
| --- | --- | --- |
| [redisson](https://github.com/redisson/redisson) | Apache-2.0 | 分布式锁、限流器、布隆过滤器、延迟队列的 Java 实现 |
| [spring-cloud-gateway](https://github.com/spring-cloud/spring-cloud-gateway) | Apache-2.0 | 网关层的 Redis 限流：请求速率键的设计与 Lua 脚本 |
| [JetCache](https://github.com/alibaba/jetcache) | Apache-2.0 | 多级缓存、自动刷新与缓存注解 |
| [Sa-Token](https://github.com/dromara/Sa-Token) | Apache-2.0 | 登录态、令牌与权限校验 |
| [ruoyi-vue-pro](https://github.com/YunaiV/ruoyi-vue-pro) | MIT | 国内业务系统的完整做法：多租户、数据权限、任务调度、幂等与限流组件、商城与支付模块 |
| [bucket4j](https://github.com/bucket4j/bucket4j) | Apache-2.0 | 令牌桶限流 |
| [resilience4j](https://github.com/resilience4j/resilience4j) | Apache-2.0 | 熔断、隔离、重试、限流器 |
| [redis-cell](https://github.com/brandur/redis-cell) | MIT | GCRA 限流的 Redis 模块 |
| [ShedLock](https://github.com/lukas-krecan/ShedLock) | Apache-2.0 | 定时任务的分布式锁 |
| [BullMQ](https://github.com/taskforcesh/bullmq) | MIT | 基于 Redis 的任务队列：延迟、重试、优先级 |
| [XiaoMi/soar](https://github.com/XiaoMi/soar) | Apache-2.0 | SQL 评审与改写的规则清单 |
| [Meituan-Dianping/Leaf](https://github.com/Meituan-Dianping/Leaf) | Apache-2.0 | 号段模式与 Snowflake 的发号器 |

**延伸阅读（只列名称与作者）**：专栏《MySQL 实战 45 讲》（林晓斌）、《Redis 核心技术与实战》（蒋德钧）、《高并发系统设计 40 问》（唐扬）、《分布式技术原理与算法解析》（聂鹏程）、《消息队列高手课》（李玥）、《深入拆解消息队列 47 讲》（文强）、《Java 业务开发常见错误 100 例》（朱晔）、《如何设计一个秒杀系统》（许令波）、《手把手带你搭建秒杀系统》（志东）、《OAuth 2.0 实战课》（王新栋）、《即时消息技术剖析与实战》（袁武林）、《从 0 开始学架构》、《性能优化高手课》《高楼的性能工程实战课》《系统性能调优必知必会》。

## 9. 与建模库的对照

行业数据建模库（`skills/playbook-data-modeling/SKILL.md`）把专题落到真实项目的表上。先读本库的卡片建立取舍框架，再读建模库的卡片看一个成熟项目在约束下实际选了什么；两者不一致的地方最值得想——那通常是规模、团队或历史造成的。

| 想看的专题 | 可对照的项目卡片 |
| --- | --- |
| 秒杀、库存扣减、订单 | 电商 mall、电商 saleor、库存与制造 InvenTree、支付 jeepay |
| 计费、账本、订阅 | 计费 Kill Bill、CMS Ghost（会员与套餐）、AI 网关 LiteLLM（预算与花费）、游戏 Nakama（钱包） |
| 多租户与租户内角色 | 客服 Chatwoot、AI 平台 Dify、IM Zulip、统计分析 Matomo |
| 身份、凭据、令牌 | 相册 Immich、AI 网关 LiteLLM、CMS Ghost |
| 权限与角色 | 项目管理 Redmine、医疗 OpenMRS、CMS Ghost |
| 自定义字段与灵活字段 | 项目管理 Redmine、客服 Chatwoot、医疗 OpenMRS、库存与制造 InvenTree |
| 历史版本与审计 | 项目管理 Redmine、医疗 OpenMRS、相册 Immich |
| 层级树 | 库存与制造 InvenTree |
| 幂等与去重 | 相册 Immich、短链 Shlink |
| 队列与任务 | CMS Ghost |
| 分析与预聚合 | 统计分析 Matomo |
| 租户内业务编号 | 客服 Chatwoot、短链 Shlink |

判断：面试更看「能否把问题拆成读写路径、一致性要求与兜底方案」，而不是背结论。

## 10. 维护流程

1. **加一篇卡片**：按「覆盖范围」确认归属哪一翼、文件名是否已定；按第 5 节的流程先拿后补；头部三行写全；没写完标「状态：草稿」。Java 骨架要先写成完整的类并编译通过，再从里面摘，版本写进 `[exp]` 来源。
2. **挂上链接**：运行 `node scripts/build-solutions-index.mjs` 重建索引，入口和真实实现索引都会更新。卡片不需要手工挂链接。
3. **核对**：`node scripts/check-skills.mjs` 零 error 零 warning；`node scripts/build-solutions-index.mjs --check` 通过；`路径:行号` 用审计脚本对快照核一遍；新外链用 `--urls` 或手动打开核对。
4. **更新本指南**：改了覆盖范围、来源或对标记录，同步改这份文件；在 `CHANGELOG.md` 的「未发布」下加一行。

内容过期时（上游代码、文档版本变化）：直接更新对应条目和来源，不要在旁边追加「注意已过期」。
