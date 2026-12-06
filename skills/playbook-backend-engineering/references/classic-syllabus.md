# 经典专题大纲

> 解决什么问题：业内公认的后端经典专题有哪些，每个专题在本手册里读哪个文件、公开的一手来源是什么、行业建模库里可以对照哪个真实项目。何时读：系统补专题，或按主题准备面试。

主题清单参考了业内经典付费专栏的目录标题 [45]（只取标题作覆盖面参考，正文不引用）。来源列只写已核实过的链接；没有合适公开来源的写「待补」，不凑数。

**怎么用**：按「典型问题」自测，答不上再进覆盖文件；用一手来源核对权威细节；最后到建模库对照里看成熟项目是怎么把这些专题落成表的。判断：面试更看「能否把问题拆成读写路径、一致性要求与兜底方案」，而不是背结论。

## A. 数据库与存储

| 主题 | 典型问题 | 覆盖文件 | 公开一手来源 |
| --- | --- | --- | --- |
| MySQL 索引与执行计划 | 为什么会选错索引、字符串字段怎么加索引、count(*) 为什么慢、order by 原理、深分页 | `references/db-performance-tuning.md` | [1][4] |
| MySQL 事务、锁与 MVCC | 隔离级别、幻读、行锁与间隙锁、死锁 | `references/transactions-and-locks.md`、`references/db-performance-tuning.md` | [1] |
| MySQL 运维面 | 刷脏造成的抖动、change buffer、删除后空间不回收、主备延迟 | `references/db-performance-tuning.md` | [1] |
| PostgreSQL 并发与调优 | 显式锁、隔离级别、EXPLAIN、索引类型、vacuum 与膨胀、连接数上限 | `references/transactions-and-locks.md`、`references/db-performance-tuning.md` | [2][5] |
| Redis 数据结构与延迟 | ZSET、慢日志、持久化对延迟的影响 | `references/classic-leaderboard.md`、`references/db-performance-tuning.md` | [3] |

## B. 身份、租户与正确性

| 主题 | 典型问题 | 覆盖文件 | 公开一手来源 |
| --- | --- | --- | --- |
| OAuth 2.0、OIDC、单点登录 | 授权码加 PKCE、JWT 与会话、refresh token 轮换、公共客户端安全 | `references/classic-sso-oauth.md` | [6][7][8][9] |
| 身份系统的表设计 | client、token、consent、key 怎么建 | `references/classic-sso-oauth.md` | [10][11] |
| 多租户 | 三档隔离、租户列、行级安全、配额与归属 | `references/classic-multi-tenant.md` | [2][12] |
| 分布式锁 | 效率锁与正确性锁、fencing token、Redlock 之争、数据库行锁 | `references/classic-distributed-lock-and-idempotency.md` | [13][14][2] |
| 幂等 | 幂等键、去重表、本地消息表、请求指纹 | `references/classic-distributed-lock-and-idempotency.md` | [15][16][17] |
| 分布式事务、Saga、Outbox | 补偿、隔离性缺失、可靠消息交接、消费者去重 | `references/classic-workflow-saga-outbox.md` | [18][19][20] |
| CAP 与共识 | 一致性与可用性的权衡、共识的作用 | `references/classic-distributed-lock-and-idempotency.md` | [46] |
| 唯一 ID | 号段、Snowflake、UUIDv7、ULID、索引局部性 | `references/classic-unique-id-and-rate-limiting.md` | [22][23] |
| 限流 | 四种算法、分布式限流、失败放行还是关闭 | `references/classic-unique-id-and-rate-limiting.md` | [24][25][26][27] |

## C. 异步、消息与资金

| 主题 | 典型问题 | 覆盖文件 | 公开一手来源 |
| --- | --- | --- | --- |
| 任务队列 | 租约、可见性超时、重试与退避、死信 | `references/classic-task-queue.md` | [28][29] |
| 工作流引擎 | 状态推进、历史表、乐观并发 | `references/classic-workflow-saga-outbox.md` | [21] |
| 排行榜 | 分桶与近似排名、时间窗榜单、亿级用户 | `references/classic-leaderboard.md` | [3][30][31] |
| 秒杀与库存扣减 | 防超卖、热点 key、预扣与对账、幂等下单 | `references/classic-seckill.md` | [36] |
| Feed、计数与 IM | 推拉取舍、计数器、读扩散与写扩散 | `references/classic-feed-and-im.md` | [32][33][34] |
| 计费与账本 | 冻结—结算—退款、幂等入账、对账 | `references/classic-billing-ledger.md` | [35] |
| 通用工程模式 | 租约、收件箱、准入限流、声明式协议 | `references/patterns-catalog.md` | [47] |

## D. 性能

| 主题 | 典型问题 | 覆盖文件 | 公开一手来源 |
| --- | --- | --- | --- |
| 性能工程方法 | 指标与场景、压测的坑、尾延迟、什么时候停止优化 | `references/performance-engineering.md` | [37][38][39][40][41][44] |
| 剖析与基准测试 | pprof、JMH、基准比较 | `references/performance-engineering.md` | [42][43] |
| 数据库调优 | 慢查询定位、执行计划、索引、连接池 | `references/db-performance-tuning.md` | [1][2][4][5] |

## E. 架构与建模

| 主题 | 典型问题 | 覆盖文件 | 公开一手来源 |
| --- | --- | --- | --- |
| 表设计 | 主键与索引、幂等键、状态机、租户列、引用保护 | `references/data-modeling-checklist.md` | [1][2] |
| 业务建模与 DDD | 聚合边界、当前表加修订表、审计 | `references/data-modeling-checklist.md`；设计模式技能的领域建模篇 | 待补 |
| 架构取舍 | 模块化单体与微服务、SQLite 与 PostgreSQL、自建与采购 | 架构与部署技能的取舍篇 | 见该技能 |
| Go 语言与并发 | goroutine、channel、context、错误处理、包组织 | `references/go-for-java-engineers.md` | 该文件第 4 节 |

## F. 建模库对照

行业数据建模库（`skills/playbook-data-modeling/SKILL.md`）把专题落到真实项目上。对照入口：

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

判断：先读专题文件建立取舍框架，再读卡片看一个成熟项目在约束下实际选了什么；两者不一致的地方最值得想——那通常是规模、团队或历史造成的。

## 来源

- [1] [doc] MySQL 8.0 Reference Manual。本手册引用的章节：Optimization https://dev.mysql.com/doc/refman/8.0/en/ ；EXPLAIN Output Format https://dev.mysql.com/doc/refman/8.0/en/explain-output.html ；InnoDB Locking https://dev.mysql.com/doc/refman/8.0/en/innodb-locking.html ；InnoDB Multi-Versioning https://dev.mysql.com/doc/refman/8.0/en/innodb-multi-versioning.html ；InnoDB Change Buffer https://dev.mysql.com/doc/refman/8.0/en/innodb-change-buffer.html ；Buffer Pool Flushing https://dev.mysql.com/doc/refman/8.0/en/innodb-buffer-pool-flushing.html ；InnoDB Limits https://dev.mysql.com/doc/refman/8.0/en/innodb-restrictions-limitations.html ；Semisynchronous Replication https://dev.mysql.com/doc/refman/8.0/en/replication-semisync.html ；Slow Query Log https://dev.mysql.com/doc/refman/8.0/en/slow-query-log.html ；Statement Summary Tables https://dev.mysql.com/doc/refman/8.0/en/performance-schema-statement-summary-tables.html ；ORDER BY Optimization https://dev.mysql.com/doc/refman/8.0/en/order-by-optimization.html ；LIMIT Optimization https://dev.mysql.com/doc/refman/8.0/en/limit-optimization.html
- [2] [doc] PostgreSQL 官方文档。本手册引用的章节：Concurrency Control https://www.postgresql.org/docs/current/mvcc.html ；Explicit Locking https://www.postgresql.org/docs/current/explicit-locking.html ；Transaction Isolation https://www.postgresql.org/docs/current/transaction-iso.html ；Using EXPLAIN https://www.postgresql.org/docs/current/using-explain.html ；Index Types https://www.postgresql.org/docs/current/indexes-types.html ；Routine Vacuuming https://www.postgresql.org/docs/current/routine-vacuuming.html ；pg_stat_statements https://www.postgresql.org/docs/current/pgstatstatements.html ；Row Level Security https://www.postgresql.org/docs/current/ddl-rowsecurity.html
- [3] [doc] Redis 官方文档：Sorted sets https://redis.io/docs/latest/develop/data-types/sorted-sets/ ；Latency https://redis.io/docs/latest/operate/oss_and_stack/management/optimization/latency/ ；SLOWLOG https://redis.io/docs/latest/commands/slowlog/
- [4] [doc] Use The Index, Luke（Markus Winand）：https://use-the-index-luke.com/
- [5] [doc] PostgreSQL Wiki，Number Of Database Connections：https://wiki.postgresql.org/wiki/Number_Of_Database_Connections
- [6] [doc] RFC 6749，The OAuth 2.0 Authorization Framework：https://www.rfc-editor.org/rfc/rfc6749
- [7] [doc] RFC 7636，Proof Key for Code Exchange：https://www.rfc-editor.org/rfc/rfc7636
- [8] [doc] RFC 9700，OAuth 2.0 Security Best Current Practice：https://www.rfc-editor.org/rfc/rfc9700
- [9] [doc] OpenID Connect Core 1.0：https://openid.net/specs/openid-connect-core-1_0.html
- [10] [oss] keycloak/keycloak，Apache-2.0：https://github.com/keycloak/keycloak
- [11] [oss] ory/hydra，Apache-2.0：https://github.com/ory/hydra
- [12] [doc] Microsoft Azure Architecture Center，Architect multitenant solutions：https://learn.microsoft.com/en-us/azure/architecture/guide/multitenant/overview ；Architectural approaches for storage and data：https://learn.microsoft.com/en-us/azure/architecture/guide/multitenant/approaches/storage-data
- [13] [doc] Martin Kleppmann，How to do distributed locking：https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html
- [14] [doc] Antirez，Is Redlock safe?：http://antirez.com/news/101
- [15] [doc] Stripe Docs，Idempotent requests：https://docs.stripe.com/api/idempotent_requests
- [16] [doc] Stripe 工程博客，Designing robust and predictable APIs with idempotency：https://stripe.com/blog/idempotency
- [17] [doc] IETF Internet-Draft，Idempotency-Key HTTP Header Field（尚未定稿）：https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/
- [18] [doc] microservices.io，Saga：https://microservices.io/patterns/data/saga.html
- [19] [doc] microservices.io，Transactional outbox：https://microservices.io/patterns/data/transactional-outbox.html
- [20] [doc] Debezium，Outbox Event Router：https://debezium.io/documentation/reference/stable/transformations/outbox-event-router.html
- [21] [oss] temporalio/temporal，MIT：https://github.com/temporalio/temporal
- [22] [doc] RFC 9562，Universally Unique IDentifiers：https://www.rfc-editor.org/rfc/rfc9562
- [23] [oss] Meituan-Dianping/Leaf，Apache-2.0：https://github.com/Meituan-Dianping/Leaf
- [24] [doc] Stripe 工程博客，Scaling your API with rate limiters：https://stripe.com/blog/rate-limiters
- [25] [doc] Cloudflare，Rate limiting rules：https://developers.cloudflare.com/waf/rate-limiting-rules/
- [26] [oss] bucket4j/bucket4j，Apache-2.0：https://github.com/bucket4j/bucket4j
- [27] [oss] golang/time（rate 包），BSD-3-Clause：https://github.com/golang/time
- [28] [doc] BullMQ 文档：https://docs.bullmq.io/
- [29] [oss] riverqueue/river，MPL-2.0：https://github.com/riverqueue/river
- [30] [doc]（工程文章）《阿里面试：亿级 Redis 排行榜如何设计》：https://www.cnblogs.com/crazymakercircle/p/18560129
- [31] [doc]（工程文章）《深度剖析排行榜设计：从基础到亿级用户场景》，腾讯云开发者社区：https://cloud.tencent.com/developer/article/2501278
- [32] [doc]（工程文章）High Scalability，The Architecture Twitter Uses to Deal with 150M Active Users：https://highscalability.com/the-architecture-twitter-uses-to-deal-with-150m-active-users
- [33] [oss] openimsdk/open-im-server，Apache-2.0：https://github.com/openimsdk/open-im-server
- [34] [oss] turms-im/turms，Apache-2.0：https://github.com/turms-im/turms
- [35] [oss] killbill/killbill，Apache-2.0。DDL 位置见 `references/classic-billing-ledger.md`
- [36] [oss] macrozheng/mall，Apache-2.0（教学项目）：https://github.com/macrozheng/mall
- [37] [doc] Brendan Gregg，The USE Method：https://www.brendangregg.com/usemethod.html
- [38] [doc] Brendan Gregg，Flame Graphs：https://www.brendangregg.com/flamegraphs.html
- [39] [doc] Google SRE Book，Monitoring Distributed Systems：https://sre.google/sre-book/monitoring-distributed-systems/
- [40] [doc] The Tail at Scale，Communications of the ACM：https://cacm.acm.org/research/the-tail-at-scale/
- [41] [doc] Tom Wilkie，The RED Method：https://grafana.com/blog/the-red-method-how-to-instrument-your-services
- [42] [doc] Go Blog，Profiling Go Programs：https://go.dev/blog/pprof
- [43] [oss] openjdk/jmh：https://github.com/openjdk/jmh
- [44] [doc] Grafana k6 文档，Test types：https://grafana.com/docs/k6/latest/testing-guides/test-types/
- [45] [book] 极客时间付费专栏（延伸阅读，只列名称、不链接正文）：《MySQL实战45讲》《Redis核心技术与实战》《高并发系统设计40问》《从0开始学架构》《分布式技术原理与算法解析》《OAuth 2.0实战课》《如何设计一个秒杀系统》《手把手带你搭建秒杀系统》《即时消息技术剖析与实战》《消息队列高手课》《深入拆解消息队列47讲》《性能优化高手课》《高楼的性能工程实战课》《系统性能调优必知必会》
- [46] [doc] MIT 6.824（现编号 6.5840）Distributed Systems 课程主页：https://pdos.csail.mit.edu/6.824/
- [47] [exp] 通用工程模式的真实实现出自公开项目 ddcat-ai/open-ai-canvas（MIT）commit `037b58332f972d37f3d37f5ac29c629d664079d4`，逐条证据见 `references/patterns-catalog.md`
