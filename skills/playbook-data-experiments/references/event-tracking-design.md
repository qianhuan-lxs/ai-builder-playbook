# 埋点体系设计：事件模型、采集、上报与管道

**解决什么问题**：业务方要"看用户行为"，工程师要回答采什么、在哪采、怎么传、怎么存。埋点做错的结果不是缺数据，而是数据没人信：口径对不上、卸载丢数据、事件名各端不一致、管道里一半脏事件没人管。

**何时读**：要为产品新增埋点体系或重构老埋点；要设计客户端 / 服务端采集 SDK；要用 traceId 把前端行为和后端服务串成全链路；要搭收集 → 队列 → 数仓的管道。只想算指标或跑实验，先读 `references/metrics-and-data-modeling.md` 或 `references/ab-testing.md`。

## 1. 事件模型：一条事件至少回答五个问题

一条可分析的事件 = 谁 / 做了什么 / 何时 / 何地 / 上下文。行业方案（Segment Spec、Snowplow）的公共结构都收敛在这五个槽位上：

- **谁**：`userId`（登录后稳定 ID）或 `anonymousId`（无唯一标识时的伪唯一替代，如 cookie / 设备 ID）。Segment 规定两者必须提供一个 [1]。登录时刻要同时带两个 ID，便于把匿名行为归并到真人（identity stitching）[2]。
- **做了什么**：事件名 + 属性。Segment Spec 用六种调用区分意图：`identify`（谁）、`track`（在做什么）、`page` / `screen`（在哪个页面 / 屏幕）、`group`（属于哪个组织）、`alias`（旧身份），并给出电商、B2B SaaS 等行业的推荐事件集 [1]。
- **何时**：ISO-8601 UTC 时间戳。客户端时钟不可信，Segment 用 `timestamp = receivedAt - (sentAt - originalTimestamp)` 修正设备时钟偏差，并建议分析时用服务端接收时间做排序键 [2]。判断：后端落地时至少同时存「客户端发送时间」和「服务端接收时间」，时钟漂移和延迟上报都要靠这两个字段还原。
- **何地**：页面 / 屏幕 / 路由，加上来源（referrer、campaign）。
- **上下文**：设备、OS、locale、userAgent、IP 等，Segment 定义了 `context` 字段的标准键 [2]。

**自描述事件优于固定槽位事件**。Snowplow 把事件分成"内置无 schema"（page view、page ping、结构化事件）和"自描述事件"（schema 引用 + data 两部分），并明确说结构化事件是遗留方案、推荐自描述事件：每个事件指向具体 schema 版本，下游永远清楚每个字段的含义，事件演进也不破坏老数据 [4]。判断：新体系直接选「事件名 + JSON Schema 校验 + 附加 context 实体」的模型；只有对接必须用固定字段的老下游时才用 `action + label + value` 式结构化事件。

**何时不该过度设计**：一次活动页的临时埋点，不必为它建模实体关系；但要给事件名加前缀和过期时间，防止活动下线后死事件在管道里堆积。判断：埋点数量不是资产，被 Tracking Plan 覆盖且有人消费的事件才是资产。

## 2. Tracking Plan：先写计划，再写代码

Tracking Plan 是"你打算在哪些数据源里收集哪些事件和属性的数据规格"，这是 Segment 的原始定义 [3]。它至少包含：

- 事件清单：每个事件对应哪个业务指标、触发条件、owner；
- 属性清单：名称、数据类型（Segment 支持 string / integer / boolean / array / object / ISO-8601 日期等）、必填还是可选、字符串值可用正则约束取值 [3]；
- 版本与校验：底层用 JSON Schema 实现，事件不匹配计划就产生 violation，云端目的地可以配置成直接阻断违规事件 [3]。

为什么必须先写计划：埋点的修改成本分布极不均匀——客户端埋点要等发版、要等用户升级，错了可能几周都改不回来；而 Tracking Plan 是纯文本评审，改起来分钟级。判断：凡是"让 AI 生成埋点代码"的流程，更应该把 Tracking Plan 放在代码前面，因为生成代码便宜，但生成无人校验的死事件更便宜。

命名约定要在计划里定死（例如动词过去式 + 对象：`order_submitted`），因为 Segment 明确指出事件名的大小写、空格、拼写会被严格校验，不一致就是不同事件 [3]。判断：不要指望下游 ETL 修命名，四个端（Web / iOS / Android / 服务端）写出四个事件名是埋点腐化的头号来源。

## 3. 在哪采：客户端、服务端与全链路

**默认在服务端采**：可靠性高（不怕用户关 JS / 杀进程）、数据可信（不会被篡改）、能拿到服务端状态。**交互与渲染细节只能在客户端采**：点击、曝光、页面停留、Web Vitals。取舍是"可信度 vs 细节"，两边都采时，以服务端事件为对账基准。

**用 traceId 串联前后端（全链路）**。OpenTelemetry 的模型是：trace 表示一次请求走过的完整路径，span 是其中一个工作单元，span context（trace ID + span ID + 标志位）是不可变对象，被序列化后跨服务传播 [6]。默认传播协议是 W3C Trace Context：HTTP 头 `traceparent: 00-<trace-id>-<parent-id>-<trace-flags>`，发送方注入、接收方提取，日志 SDK 会把 trace/span ID 注进日志，使日志能反查链路 [7]。落到埋点上：

- 前端在发起 API 请求时注入 `traceparent`，服务端提取并延续同一个 trace，前端事件与服务端调用就落在同一条链路上 [7]；
- 服务端之间（微服务调用、消息队列）继续传播 context；OpenTelemetry 警告 context 里不要放凭据、API Key 或 PII，外部来的 context 要清洗 [7]；
- span 有 Client / Server / Internal / Producer / Consumer 五种 kind，帮助后端正确拼装链路 [6]。

判断：埋点体系和可观测体系不必共用一套存储，但应该共用同一个 traceId 生成与传播规则，否则"用户点了按钮为什么没下埋点"这类问题永远要人工对时间戳。指纹 ID（用 canvas、字体、UA 等特征给设备生成伪 ID）只在没有 cookie 的场景作为兜底，精度随浏览器隐私策略持续劣化，不要作为主关联键。判断：优先用第一方 cookie 存 `anonymousId`，指纹做补充信号。

## 4. 采集 SDK 设计

客户端 SDK 的核心循环是「采集 → 本地队列 → 批量上报」：

- **缓存与批量**：事件先进内存 / 本地存储队列，攒够条数或超时后合并成一次请求。批量同时降低请求数和电池 / 流量开销。
- **flush 时机**：页面隐藏时必须 flush。规范做法是监听 `visibilitychange` 且 `visibilityState === "hidden"` 时触发上报，而不是 `unload` / `beforeunload`——移动端切后台再关浏览器时 unload 经常不触发，带 unload 监听的页面还会被排除出 back/forward cache [9]。
- **性能数据用标准接口**：`PerformanceObserver` 订阅 `paint`、`largest-contentful-paint`、`event`（交互延迟）、`longtask`、`resource`、`navigation`、`layout-shift` 等条目类型；加载即发生的指标要用 `buffered: true` 拿到观察器注册前已缓冲的条目；先用 `supportedEntryTypes` 做特性检测 [10]。MDN 给出的 RUM 模式正是"observer 回调里攒批、sendBeacon 发出" [10]。
- **错误与弃用采集**：`ReportingObserver` 能拿到弃用、干预、CSP 违规等浏览器报告，但页面崩溃时拿不到；更彻底的做法是配置 `Reporting-Endpoints` 响应头，让浏览器自己向端点 POST `application/reports+json` 报告，崩溃类报告（crash）也只有这条路能收到，且不依赖页面存活 [11]。
- **不打扰用户**：上报频率、包大小、是否在弱网退避，都按"用户可感知成本"设计。判断：SDK 的第一 KPI 是自身出错率和性能开销，其次才是数据完整率；一个拖慢首屏的 SDK 会让业务方反过来关掉埋点。

服务端 SDK 便宜得多：进程内异步队列 + 定时批量即可，但要保证进程退出时不丢批次（关机钩子 + 短超时）。判断：不要在请求主线程里同步发埋点，延迟会乘到每个用户请求上。

## 5. 上报传输：批量、信标、重试与采样

- **sendBeacon 的定位**：`navigator.sendBeacon()` 异步 POST 少量数据，浏览器保证排队后在合适时机发出，不阻塞卸载和下一次导航；返回 `true` 只代表成功入队，不保证送达；整个队列有 64 KiB（65,536 字节）上限，更大的数据用 `fetch` + `keepalive: true` [9]。判断：sendBeacon 是"页面要死了"的兜底通道，不是日常主通道；日常走 fetch 批量，只有 `visibilitychange` 兜底那一次走 sendBeacon / keepalive。
- **失败重试与去重**：客户端按指数退避重试，但重试会产生重复事件，所以每条事件要带唯一 `messageId`（Segment 每条消息自动生成、上限 100 字符 [2]），服务端按 ID 去重。判断：宁可下游幂等去重，也不要在客户端做"确认后才删队列"的重协议——移动端网络环境下这种协议自己就会变成故障源。
- **采样**：OpenTelemetry 把采样分成 head sampling（尽早、基于 trace ID 做一致性概率采样，简单高效但无法"保留所有错误链路"）和 tail sampling（看完整个链路再决定，可保留错误 / 高延迟链路，但需要有状态组件、实现和运维成本高）；官方给出经验阈值：每秒 1000 条以下通常不需要采样，1% 的采样率也常能准确代表其余 99%，高流量系统可以先 head 砍量再 tail 精选 [8]。判断：业务转化漏斗不要概率采样——转化率本身就是小概率事件，采样会系统性破坏它；采样适合 trace、日志这类以"代表性"为目标的诊断流。真实流量才会做"按用户百分比"采样并明确记录采样率。
- **丢数据的正确姿势**：明确每类事件的丢失预算（如页面卸载兜底事件允许丢），把丢弃计数器作为指标上报。判断：假装零丢失的埋点系统只是还没发现丢失。

## 6. 存储与管道：收集 → 队列 → 数仓 / OLAP

参考管线（Snowplow 的组件划分）：tracker 发事件 → collector 接收原始事件 → enrich 做解析、校验、增强 → warehouse / lake loader 装载进数仓或湖，无法处理的事件进独立的失败事件表，schema 由 Iglu 注册表统一治理 [5]。

- **收集端**：只做鉴权、解压、写队列、返回 204，不要做业务转换。它是唯一暴露公网的组件，必须按不可信输入处理。
- **队列**：Kafka 是典型选择——事件按 topic 组织，topic 天然多生产者多消费者，事件按 key 进 partition 且分区内保序，按 topic 配置保留期、消费不删除，常见生产配置 replication factor 3，生产者 / 消费者完全解耦 [12]。判断：埋点流量峰值（大促、推送触达）可达日常十倍，没有队列的直连管道会在你最需要数据的当天挂掉。
- **落地**：事件明细表是 append-only 宽表（一行一个事件），列式 OLAP（如 ClickHouse，GitHub 上 Apache-2.0 许可的实时分析数据库）适合这种"写多、按列聚合"的负载 [13]；再往上按 `references/metrics-and-data-modeling.md` 的分层建模出会话、用户、业务实体表。
- **schema 演进**：事件 schema 版本化，旧版本只增不删字段；校验失败的事件单独落表并监控失败率，不要静默丢弃 [4][5]。

判断：小团队不要照抄大厂管线。单机阶段「SDK 批量 → 一个收集服务 → 直接写 ClickHouse」三件套就能支撑到相当大的量，队列是出现多消费者或峰值击穿时再加的第二层。

## 7. 埋点 QA

- **上线前**：对照 Tracking Plan 逐条验收（事件名、属性类型、触发次数）；用 violation 机制自动校验线上流，Schema 级校验能在事件不匹配时生成 violation 甚至阻断 [3]。
- **上线后**：监控三类哨兵指标——失败事件率（schema 校验失败 [5]）、事件量突降（某个端停止上报）、关键字段空值率。判断：埋点 QA 的本质是把"数据可信"变成可监控的信号，而不是一次性的手工对数。
- **变更管理**：埋点删除和改名走和 API 变更同样的评审流程，先确认下游（看板、实验、模型特征）无引用再动。

## 反模式清单

1. 先写代码后补文档，Tracking Plan 永远滞后于现实。
2. 客户端采一切，服务端只收数据——数据可被篡改且丢包率高。
3. 在 `unload` 里发同步 XHR——拖慢导航且经常发不出去，正确做法见 `visibilitychange` + sendBeacon [9]。
4. 无 messageId 重试——管道里重复事件翻倍，转化率虚高 [2]。
5. 对漏斗事件做概率采样——小概率事件被系统性稀释（采样适用边界见上文 [8]）。
6. 指纹 ID 当主键——随隐私策略漂移，用户合并混乱；匿名 ID 走第一方 cookie（见上文取舍）。

## 延伸阅读

- 专栏《前端全链路优化实战课》，三水清——全链路数据模型、指纹 ID 关联日志、Web Vitals 与上报方案的中文实战视角。
- 书《Trustworthy Online Controlled Experiments》（Kohavi, Tang, Xu）第 2 章前后有实验数据与埋点质量的关联论述。

## 来源

- [1] [doc] Segment Spec: API 调用与语义事件 — https://www.twilio.com/docs/segment/connections/spec
- [2] [doc] Segment Spec: Common Fields（userId / anonymousId / timestamp / context / messageId） — https://www.twilio.com/docs/segment/connections/spec/common
- [3] [doc] Segment Protocols: Tracking Plan 创建与 violation 校验 — https://www.twilio.com/docs/segment/protocols/tracking-plan/create
- [4] [doc] Snowplow: 事件类型与自描述事件（schema + data） — https://docs.snowplow.io/docs/fundamentals/events/
- [5] [doc] Snowplow: 管线组件（tracker → collector → enrich → warehouse/lake loader） — https://docs.snowplow.io/docs/pipeline-components-and-applications/
- [6] [doc] OpenTelemetry: Traces（trace / span / span context） — https://opentelemetry.io/docs/concepts/signals/traces/
- [7] [doc] OpenTelemetry: Context Propagation（W3C TraceContext / traceparent / baggage 安全约束） — https://opentelemetry.io/docs/concepts/context-propagation/
- [8] [doc] OpenTelemetry: Sampling（head / tail、适用阈值） — https://opentelemetry.io/docs/concepts/sampling/
- [9] [doc] MDN: Navigator.sendBeacon()（64 KiB 上限、visibilitychange、fetch keepalive） — https://developer.mozilla.org/en-US/docs/Web/API/Navigator/sendBeacon
- [10] [doc] MDN: PerformanceObserver（entry types、buffered、RUM 模式） — https://developer.mozilla.org/en-US/docs/Web/API/PerformanceObserver
- [11] [doc] MDN: Reporting API（Reporting-Endpoints、报告类型、崩溃报告不依赖页面存活） — https://developer.mozilla.org/en-US/docs/Web/API/Reporting_API
- [12] [doc] Apache Kafka: Introduction（topic / partition / retention / replication） — https://kafka.apache.org/intro
- [13] [oss] ClickHouse（实时分析数据库，Apache-2.0 许可） — https://github.com/clickhouse/clickhouse

## 场景演练

### 场景一：活动页"领券 → 用券"漏斗

1. Tracking Plan 先登记三个事件：`coupon_page_viewed`、`coupon_claimed`、`coupon_redeemed`，属性含 `coupon_id`（string）、`position`（integer）、来源 `campaign`（string），并写明触发时机与 owner [3]。
2. 采集端：曝光与点击在客户端（需要知道页面结构交互），`coupon_redeemed` 必须在服务端订单链路发——券核销只有服务端知道。
3. 三个事件都带 `anonymousId` 和登录后的 `userId`，服务端事件同时带两者，便于归并 [2]。
4. 上报：客户端事件走批量 fetch；页面隐藏兜底用 sendBeacon；每条带 `messageId` 供服务端去重 [2][9]。
5. 管道：schema 校验失败进失败事件表并监控失败率 [5]。上线后先抽查 10 条明细对齐 Tracking Plan，再接看板。

判断：这个漏斗最大的坑是"领了没用"归因到人——如果客户端和服务端标识不一致，转化率会被拆成两套互相对不上的数字。先对身份再对漏斗。

### 场景二：用户反馈接口慢，但服务端监控显示正常

1. 前端在 API 请求上注入 `traceparent` 头，网关与服务端延续同一个 trace [7]。
2. 前端用 `PerformanceObserver` 订阅 `resource` 与 `event` 条目，拿到从用户视角出发的资源加载与交互延迟 [10]；把 entry 与 trace ID 一起上报。
3. 分析时按 trace ID join 前端条目与服务端 span：若前端 RTT 长、服务端 span 短，差异在网络或网关；若服务端 span 也长，进入服务端链路定位 [6]。
4. 网络类长尾与资源类问题，补充 Reporting API 的崩溃 / 干预报告作为旁证 [11]。

判断：这类问题的本质是"用户的时间线"和"服务端的时间线"不是同一条线；traceId 是把它们钉在一起的那颗钉子。只看服务端 APM 找不到 40% 的慢——那一半发生在浏览器里。

### 场景三：要不要给全站加设备指纹

判断：先不加。指纹能解决的是"cookie 被清后还能认出设备"，但它随浏览器隐私策略漂移，且触发合规审查。先用第一方 cookie 存 `anonymousId`（Segment 的公共字段方案 [2]），登录场景靠 `identify` + `alias` 归并身份 [1]；确认身份归并缺口真实存在、且有法务结论后，才把指纹作为补充信号字段，不当主键。

## 与 AI 协作时的埋点纪律

- 让 AI 生成埋点代码时，把 Tracking Plan 文本一起给它，并要求生成结果逐条回指计划条目；缺失或超出计划的字段都是 violation 候选 [3]。
- AI 最容易编造事件名和属性拼写。用 schema 校验（JSON Schema 级 [3][4]）挡在收集端，而不是靠人眼审。
- 判断：AI 批量产出的埋点让"先写计划再写代码"从良好习惯变成硬性前提——生成一百个事件只要一分钟，验收一百个事件的正确性还是要靠计划和管道校验。

## 上线检查清单

- [ ] 每个事件在 Tracking Plan 有条目、类型、触发条件、owner [3]
- [ ] 客户端批量上报 + visibilitychange 兜底 sendBeacon [9]
- [ ] messageId 去重键存在，服务端幂等 [2]
- [ ] schema 校验开启，失败事件落表并监控 [4][5]
- [ ] 前后端共享 traceId 传播规则（traceparent）[7]
- [ ] 采样策略只用于诊断流，漏斗事件全量 [8]
- [ ] 事件量、失败率、空值率三个哨兵指标进监控
