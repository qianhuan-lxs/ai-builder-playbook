# 后端模式目录：从 open-ai-canvas 提炼的可迁移模式

> 解决什么问题：把一个真实项目（open-ai-canvas）在任务执行、计费、事件回放、Agent 运行时上反复用到的 15 个可迁移模式，逐个讲清解决什么问题、通用形态、常见坑和一个真实实现。
> 何时读：需要一个模式的准确定义与适用边界；实现任务执行器、资金链路、事件回放、带外部副作用的调用这类跨实例流程时。
> 状态：草稿（内容自后端工程技能迁入，待按方案库模板补全）

> 真实实现引用均出自 `ddcat-ai/open-ai-canvas` commit `037b58332f972d37f3d37f5ac29c629d664079d4`（MIT），`路径:行号` 只对该 commit 有效。示例均出自该项目同一 commit 的实现 [1]。

每个模式按固定结构组织：解决什么问题 → 通用形态与取舍 → 常见坑 → 一个真实实现 → 相关深入阅读。判断性内容以「判断：」开头。

## 索引

| 模式 | 解决什么问题 | 一句话做法 |
| --- | --- | --- |
| 1. 数据库租约 + fencing 写入 | 崩溃恢复，且旧执行者不污染状态 | 业务表带 lease 字段，执行中写路径统一追加 owner+未过期条件 |
| 2. 锁 token 粒度 = 工作单元 | 同进程旧执行「复活」覆盖新执行 | 每次领取生成独立 owner，不用进程级身份 |
| 3. 心跳/续租生命周期分离 | 保护机制被它保护的操作超时杀死 | 续租用不继承父 context 取消的独立 context |
| 4. ZSET 过期 score 并发槽 | 跨实例容量控制、崩溃自愈 | 租约过期时间作 score，Lua 原子清理+占用 |
| 5. 游标 + 服务端回放事件流 | 断线重连不丢不重、重启可续 | 事件持久化为单调 sequence，重连带游标查库 |
| 6. 有界读缓存 | 缓存自身不成为故障源 | 限条目/字节/并发回源，超载快速失败 |
| 7. 声明式协议适配 | 集成层不随供应商数量膨胀 | 适配器变成带版本与哈希的数据，宿主解释执行 |
| 8. 统一轮询执行器 + 错误三分类 | 轮询型上游容错不一致 | 集中分类可恢复/有条件恢复/不可恢复 |
| 9. 冻结-结算-退款三段账本 | 先做后付欠费、重复扣费 | 报价快照 + 状态机 + 余额快照流水 |
| 10. 双层幂等 | 重复请求与并发入账 | 请求层唯一键 + 账本层 reference_key |
| 11. durable inbox | 第三方 webhook 重投/乱序/慢处理 | 验签后去重落库，异步消费，入账幂等 |
| 12. 事务内 claim、事务外 IO | 外部副作用不重复、DB 锁不被 IO 拖长 | 短事务占回执，提交后执行，不确定禁止重试 |
| 13. 故障转移不回退 | 本地/远端互替执行器双跑 | 配置了远端绝不回退本地，宁可失败 |
| 14. 数据驱动编排循环 | 长流程多实例安全推进 | tick + 单实体租约 + 分池 + 整数优先级 |
| 15. 策展即供应链校验 | 内置不可信上游内容 | 固定 commit + 内容哈希 + 路径/frontmatter 校验 |

## 1. 数据库租约 + fencing 写入

- **解决什么问题**：worker 崩溃后任务可被接管；接管后旧执行者的迟到写入不能污染状态、不能重复扣费。
- **通用形态与取舍**：业务表自带 `lease_owner / lease_expires_at`；领取 = 条件更新（PostgreSQL 加 `FOR UPDATE SKIP LOCKED`，SQLite 靠同一 WHERE 条件）；所有「执行中」写路径统一经过一个 writer，追加 `owner = ? AND expires_at > now` 条件，`RowsAffected != 1` 即冲突。等价于带 fencing token 的分布式锁写入，但只需要数据库，不需要锁服务。与 JPA `@Version` 乐观锁的区别：语义是「持锁者才能写」而非「内容没变才能写」。取舍：依赖条件更新与时间比较，多实例时钟漂移会影响有效租约长度（判断）。
- **常见坑**：fencing 只挡本地状态写入，挡不住已发出的上游副作用——已提交上游的任务接管后要「回查」而不是「重建」，文档明确「租约不是外部供应商的幂等保障」[3]；SQLite 上测试通过不等于验证了 PostgreSQL 并发 [3]。
- **真实实现**：`backend/internal/repository/repository_tasks.go:59-108`（领取）、`:197-203`（fencing writer）[2]。
- **相关深入阅读**：`references/scenarios/task-queue.md`、`references/redis/distributed-lock.md`。

## 2. 锁 token 粒度 = 工作单元（每次领取独立 owner）

- **解决什么问题**：同一进程内旧 goroutine「复活」后覆盖新执行者——进程级身份（PID/host）挡不住这种场景。
- **通用形态与取舍**：owner 在每次领取时重新生成（随 attempts 变化），锁主体从「进程」细化为「本次执行」。成本几乎为零；粒度过粗（进程级）留复活窗口，过细（每步一个）让日志关联变难（判断）。
- **常见坑**：复用全局 owner 时，同进程两个 worker 线程互相通过 fencing 校验，等于没有 fencing。
- **真实实现**：`backend/internal/app/task_worker.go:77-78`，注释「每次领取使用独立 owner，防止同一进程内旧执行者恢复后覆盖新执行者」[2]。
- **相关深入阅读**：`references/redis/distributed-lock.md`。

## 3. 心跳/续租生命周期分离

- **解决什么问题**：保护机制（续租）被它所保护的操作（执行时限）连带取消，租约被误判失效，任务被其他 worker 重跑。
- **通用形态与取舍**：心跳/续租用不继承父 context 取消与时限的独立 context（Go `context.WithoutCancel`，等价于 Java 里「心跳线程不订阅任务的中断标志」）；心跳失败要显式标记并取消执行，不能静默。原则：心跳的生命周期必须长于它所保护的操作 [4]。
- **常见坑**：反向坑同样致命——心跳永远不取消，失联 worker 的槽位泄漏。真实事故：续租被父 context 连带取消，任务停在 running 被重跑，代码注释记录「实测一次上游调用被重跑成三次」[2]。
- **真实实现**：`backend/internal/app/task_worker.go:422-429`（独立续租 context + 事故注释）、`:148-172`（续租失败写 `leaseLost` 并取消执行）[2]。
- **相关深入阅读**：`references/scenarios/task-queue.md`。

## 4. ZSET 过期 score 并发槽

- **解决什么问题**：跨实例容量控制（全局 worker 数、渠道并发）；实例崩溃后槽位不能被永久占用。
- **通用形态与取舍**：有序集合 score = 租约过期毫秒；Lua 脚本原子执行「清过期 → 判满 → 占用」；键 TTL 取 max(配置, 集合内最晚租约余量)，防短任务提前删键影响长任务 [7]。比「键级 TTL 锁」多出容量语义。单 Redis + 过期自愈 + 数据库真相源，不用 Redlock 多节点共识（判断：中小规模够用，跨机房容灾场景才需要共识锁）。
- **常见坑**：释放用 `ZREM` 成员而不是删键；满载等待要指数退避加随机抖动，避免固定频率争抢；Redis 故障时宁可拒绝请求，不能降级成「本机无限执行」。
- **真实实现**：`backend/internal/platform/coordination.go:78-85`（槽位脚本）、`:157-196`（获取/续租/释放）、`:271-299`（退避抖动）、`:399-432`（失败不降级）[2]。
- **相关深入阅读**：`references/redis/distributed-lock.md`。

## 5. 游标 + 服务端回放事件流

- **解决什么问题**：事件流断线重连不丢不重；进程重启、多实例下仍可续传。
- **通用形态与取舍**：事件持久化为 `(topic, sequence)` 唯一，sequence 在事务内 `max+1`（对主题行加锁）；连接层只做「按游标查库 + 转发 + 心跳」；客户端重连带 `Last-Event-ID` / `?after=`（WHATWG SSE 标准重放语义）[5]。等价于 Kafka offset 的业务表版。取舍：用轮询粒度的延迟换确定性；低延迟推送场景（协作光标）用 pub/sub 更合适（判断）。
- **常见坑**：读缓存 key 必须含游标与用户，否则重连读到别人越过的窗口；反向代理要对该路径关缓冲/缓存/gzip；慢消费者靠「轮询合并增量」而不是无限积压。
- **真实实现**：`backend/internal/repository/text_replay.go:26-65`（存储与查询）、`backend/internal/handler/routes.go:271-361`（SSE 端点与游标解析）、`backend/internal/app/text_replay_cache.go:25-27`（缓存 key 设计）、`nginx.conf:117-133`（代理配置）[2]。
- **相关深入阅读**：`references/scenarios/task-queue.md`。

## 6. 有界读缓存（LRU + singleflight + 拒绝排队）

- **解决什么问题**：热点读需要缓存，但缓存自身不能成为故障源（击穿演变成雪崩）。
- **通用形态与取舍**：在常见「LRU + singleflight」之上加第三个上限——并发回源数；超过任何预算直接返回繁忙错误而不是排队。这是「容量的容量」设计：缓存消耗的每个资源维度都有预算。强校验路径（计费、配额）不进缓存，直读数据库 [3]。
- **常见坑**：singleflight 不限并发回源数，等于把热点放大成全量回源；缓存 key 遗漏权限维度（用户 ID）会造成越权读。
- **真实实现**：`backend/internal/platform/read_cache.go:11-37`（三重上限）、`backend/internal/app/text_replay_cache.go:25-27`（key 含用户与游标）[2]。
- **相关深入阅读**：判断：本目录暂无专门延伸，可直接读真实实现（约 30 行）。

## 7. 声明式协议适配（manifest 数据化 + 版本化插件包）

- **解决什么问题**：集成层随供应商数量线性膨胀；新增一个上游要改代码、发版。
- **通用形态与取舍**：适配器 = 数据（manifest + 映射表达式 DSL）+ 解释器（宿主统一执行）；插件包带版本与内容哈希，多版本共存，调用方可钉住历史版本。把「适配器代码」变成「数据 + 版本化发布」，新增上游是运维动作。取舍：DSL 表达力有边界，无法映射的协议仍需手写路径；解释器路径调试难，靠 golden 测试补。
- **常见坑**：插件升级破坏旧任务——必须多版本共存 + 任务钉版本摘要；给插件开放宿主代码执行权——官方包禁止 `runtime.backend = "host:"` 一类的宿主执行后门。
- **真实实现**：`backend/internal/protocol/manifest_adapter.go:24-158`（解释器）、`backend/internal/protocol/registry.go:10-24`（多版本注册）、`backend/internal/app/protocol_plugins.go:193-195`（安全边界）、`plugin-packages/dashscope-wan3-video/manifest.json`（真实 manifest）[2]。
- **相关深入阅读**：判断：本目录暂无专门延伸。

## 8. 统一轮询执行器 + 错误三分类

- **解决什么问题**：多个轮询型上游各自写容错，分类不一致；一次网络抖动就把已提交（已计费）的任务判死。
- **通用形态与取舍**：集中一处实现：统一轮询间隔与首查延迟；错误三分类（可恢复：429/5xx/网络错误/熔断，有条件恢复：连续 N 次 404，不可恢复：鉴权/参数类）；失败计数器（非法 JSON 最多 M 次）；遵守 `Retry-After`；总超时兜底。边界：「创建请求不自动重试」——上游缺少幂等保证时，重发创建会重复计费。
- **常见坑**：只看 Go `net.Error.Temporary()` 不够——读写阶段的 ECONNRESET 返回 `Temporary() = false`，会把一次抖动当永久失败，需要专门的传输层判断；上游「创建成功但异步可见」窗口内的 404 不算失败，要连续多次才判失败。
- **真实实现**：`backend/internal/app/provider_video_polling.go:74-146`（轮询循环）、`:194-261`（错误分类与传输层判断）、`:290-306`（not-ready 识别）[2]。
- **相关深入阅读**：`references/scenarios/task-queue.md`。

## 9. 冻结-结算-退款三段账本

- **解决什么问题**：「先做后付」会欠费，「先扣后付」体验差且失败要退；任务重跑不能重复扣费。
- **通用形态与取舍**：报价（下单固化单价/倍率/汇率快照）→ 冻结（条件扣减 available 增 reserved）→ 结算（锁订单 + 真实用量 + 补扣/退差额）→ 退款；每笔变动写账本流水并带变动后余额快照（对账友好）。等价于手写 TCC（Try/Confirm/Cancel），不依赖分布式事务框架。
- **常见坑**：结算的「最终状态更新必须匹配读取时的状态，没有命中则整笔回滚」[3]；结算与退款互斥（settled 幂等返回、refunded 报错）；自动退款是批处理，必须减载（防重入、每轮限额、稳定游标、失败退避）；用量型计费按「最大输出冻结、真实清单结算」，超预授权要补扣并留痕。
- **真实实现**：`backend/internal/app/finance.go:620-652`（报价快照）、`backend/internal/repository/finance_billing.go:21-67`（冻结）、`:370-481`（结算）、`:780-830`（退款）、`backend/internal/model/models_finance.go:22-45`（账本与余额快照）[2]。
- **相关深入阅读**：`references/scenarios/billing-ledger.md`。

## 10. 双层幂等（请求唯一键 + 账本 reference_key）

- **解决什么问题**：请求重放挡住了，但回调、查单等「不同入口生成不同幂等键」的路径仍可能重复入账。
- **通用形态与取舍**：第一层请求唯一键（如 `(user_id, idempotency_key)` 唯一索引）挡重复订单；第二层账本 `reference_key` 唯一索引挡最终资金写入——不管从哪条路径进来，落到账本的键必须一致。语义对照 Stripe 的 Idempotency-Key（保存首次响应、参数冲突报错）[6]。
- **常见坑**：reference_key 的构成要含业务维度（如 provider + 订单号），保证回调与查单两条路径算出同一个键；只有第一层幂等时，「并发但不同键」的双入账防不住。
- **真实实现**：`backend/internal/repository/payment.go:330`（入账按 reference_key 幂等）、`backend/internal/model/models_finance.go:43`（账本唯一索引）[2]。
- **相关深入阅读**：`references/scenarios/billing-ledger.md`、`references/redis/distributed-lock.md`。

## 11. 支付回调 durable inbox

- **解决什么问题**：第三方 webhook 会重投、乱序；回调同步处理一慢，对方重投形成风暴，还会与主动查单并发。
- **通用形态与取舍**：验签 → 按 `(provider, event_id)` 唯一去重落库（`ON CONFLICT DO NOTHING`）→ 异步 job 退避重试消费 → 本地入账幂等；再配兜底三件套（过期关单、主动查单、周期对账）。把「第三方投递」与「本地入账」解耦成两个独立阶段。
- **常见坑**：同步处理回调会把第三方超时放大成本地事务超时；上游没有事件 ID 时用业务单号（trade_no）兜底唯一；入账按「实收金额」校验而不是商品金额（可能经过汇率换算）。
- **真实实现**：`backend/internal/repository/payment.go:268-284`（去重落库与消费）、`:300-364`（幂等入账事务）、`:470-513`（关单/查单兜底）、`backend/internal/model/models_payment.go:144-161`（通知表唯一索引）[2]。
- **相关深入阅读**：`references/scenarios/workflow-saga-outbox.md`。

## 12. 事务内 claim、事务外 IO

- **解决什么问题**：外部副作用（HTTP 调用）不能进本地事务，但要与本地状态一致；超时重试、并发竞争会导致外部操作执行两次。
- **通用形态与取舍**：回执表先行——`ID = hash(调用方 + 调用标识)`、`Fingerprint = hash(参数)`；短事务内锁主体、校验授权、claim 回执；事务提交后才做网络 IO（"Network IO never holds database locks"）；竞争者发现回执已存在则在所有事务外等待真实回执，不用「失败」提前推进流程；结果不确定标 `uncertain`，禁止自动重试，转人工核对。这是事务性 Outbox 的对偶（先 claim 后执行）。
- **常见坑**：事务内做网络 IO 拖长锁持有是反面教材；把超时一律当可重试——对有副作用的调用，未知结果必须升级为人工核对；竞争者提前写「工具失败」会让整个流程基于错误前提推进。
- **真实实现**：`backend/internal/integrations/mcp/execution.go:212-241`（两段式与回执构造）、`:249-297`（claim 事务）、`:153-162`（`UncertainExecutionError`）、`:178-210`（事务外等待回执）[2]。MCP 协议本体见 [8]。
- **相关深入阅读**：`references/scenarios/workflow-saga-outbox.md`、`references/redis/distributed-lock.md`。

## 13. 故障转移不回退

- **解决什么问题**：执行器有「本地内嵌」和「远程服务」两种形态；远程失败时回退本地，会让同一步在两处各执行一次（两次模型调用、两次计费）。
- **通用形态与取舍**：配置了远端就绝不回退本地，失败向上传播，由上层决定重试语义；切换点收敛到一个 if。原则：故障转移不能破坏幂等——宁可这一步失败让人重试，也不能赌它没执行。
- **常见坑**：「回退提高可用性」的直觉对只读路径成立，对副作用执行器是错的；降级只适用于无副作用路径。
- **真实实现**：`backend/internal/agent/yingceagent/client.go:80-83`（注释原文 "A configured remote endpoint never falls back to an embedded Node process: doing so can run the same step twice"）、`backend/internal/app/cloud_agent_pi_runtime.go:45-48`（唯一切换点）[2]。
- **相关深入阅读**：`references/redis/distributed-lock.md`。

## 14. 数据驱动编排循环（tick + 单实体锁 + 分池 + 整数优先级）

- **解决什么问题**：跨天长流程（多步骤、有预算、可暂停）跑在通用任务队列上，多实例安全推进。
- **通用形态与取舍**：一个通用 tick 循环读数据库状态推进所有实体（不是每流程一个实例）；单实体租约保证同一实体只有一个推进者；循环三段「同步终态 → 规划新作业 → 派发」；并发分池防慢类型堵快类型；优先级编码成一个整数（层级权重组合，如 `(10000-集号)*1000 + 类型 rank`）；慢操作移出循环用独立 worker + 跨实例租约；补偿动作绑定在「绑定」事务内（本地补偿）。取舍：tick 粒度牺牲实时性换崩溃安全；对比 Temporal 缺持久化事件历史与自动重试策略，但零额外集群（判断：适合流程快速变化的阶段）。
- **常见坑**：每流程一个实例会让进程数爆炸；共享一个并发池会让长任务堵死短任务；多级队列表达不了「作品级 > 集号 > 类型」的复合优先级；唤醒要过滤条件（只在终态唤醒），否则空转。
- **真实实现**：`backend/internal/app/drama_orchestrator.go:25-37`（tick 与租约常量）、`:88-111`（单项目互斥）、`:1005-1042`（补偿随绑定事务回滚）；`backend/internal/app/drama_dispatch.go:13-86`（分池与优先级编码）；`backend/internal/app/drama_tail_worker.go:9-18`（慢操作出循环）[2]。
- **相关深入阅读**：`references/scenarios/workflow-saga-outbox.md`。

## 15. 策展即供应链校验

- **解决什么问题**：要把不可信的第三方内容（Agent 技能、插件、模板）内置进自己的发行包。
- **通用形态与取舍**：固定 commit 下载快照 + 归档元数据核验（zip comment 等于 commit）+ `--check` 逐文件比对；许可证按「正文归一化后哈希白名单」校验而不是只看文件名；路径穿越、符号链接、frontmatter 必填字段校验；升级后旧版本保留，旧消费者不受影响。
- **常见坑**：只看 license 文件名不校验正文（内容可能被篡改）；zip 内符号链接逃逸出解压目录；内容随分支漂移——必须 pin commit 而不是 pin 分支。
- **真实实现**：`scripts/refresh-curated-skills.py:22-44`（manifest 校验）、`:47-52`（许可证正文哈希）、`:55-77`（打包校验）、`:81-106`（固定 commit 与 --check）[2]。
- **相关深入阅读**：判断：本目录暂无专门延伸。

## 使用建议

- 按索引表的问题列定位模式；1/2/3 通常组合出现（任务执行器三件套），9/10/11 组合出现（资金链路三件套）。
- 这些模式共同的底座是「数据库当事实源 + 条件更新」；如果你的系统已经是事件驱动架构（broker + outbox），模式 1、5 需要按事件语义改写后再用。
- 判断：模式 12、13 是 AI 应用后端新出现的约束（外部副作用 + 可互替执行器），传统后端书里覆盖最少，值得优先内化。

## 来源

1. [case] `ddcat-ai/open-ai-canvas`（MIT）commit `037b58332f972d37f3d37f5ac29c629d664079d4` 的任务、计费与 Agent 运行时实现：https://github.com/ddcat-ai/open-ai-canvas/tree/037b58332f972d37f3d37f5ac29c629d664079d4
2. [oss] `ddcat-ai/open-ai-canvas`（MIT License）commit `037b58332f972d37f3d37f5ac29c629d664079d4`——文中引用的 `路径:行号` 均出自该仓库
3. [doc] 同仓库 `docs/content/docs/backend/task-runtime-stability.mdx`（任务运行时稳定性文档）
4. [doc] Go `context` 包（`WithoutCancel` 语义）：https://pkg.go.dev/context
5. [doc] WHATWG HTML Standard, Server-sent events（`Last-Event-ID` 重放语义）：https://html.spec.whatwg.org/multipage/server-sent-events.html
6. [doc] Stripe Docs, Idempotent Requests（幂等键语义对照）：https://docs.stripe.com/api/idempotent_requests
7. [doc] Redis Docs, ZADD（有序集合 score 设计基础）：https://redis.io/commands/zadd/
8. [oss] Model Context Protocol（GitHub 仓库与规范）：https://github.com/modelcontextprotocol/modelcontextprotocol
