# 实验平台：分层分流、指标计算与选型

**解决什么问题**：一个团队同时在跑几十上百个实验，互抢流量、互相污染、每个实验自己写一遍分流和统计代码。平台要回答：流量怎么分给多个并发实验（分层模型）、分流决策在哪算（SDK 还是服务）、指标和统计怎么统一、这套东西是自研、用开源还是买 SaaS。

**何时读**：并发实验超过个位数、出现了"等流量"或"实验互斥"的排期问题；要设计分流服务；要做实验平台选型或评审自研方案。

## 1. 平台要解决的问题：More, Better, Faster

Google 的重叠实验基础设施论文（Tang, Agarwal, O'Brien, Meyer, KDD 2010）给出了平台设计的经典问题定义：**More**（更多并发实验）、**Better**（更好的实验质量与统一工具）、**Faster**（更快地上线与评估）[1]。微软 ExP 平台的架构论文（ICSA 2018）表达了同一目标："把任何产品的任何改动都通过 A/B 实验暴露出来"，每年支撑上万场实验，且想法能在分钟级变成运行中的实验、小时级拿到初步可信结果 [2]。

判断：这两个数字（万级实验 / 分钟级启动）是判断你是否需要"平台"的标尺。并发实验个位数时，一个脚手架库加一条统计流水线就是你的"平台"；别按大厂架构图搭。

## 2. 重叠实验与分层模型

Google 论文的核心模型是**流量可分、实验可叠** [1]：

- 流量按 cookie / 用户 ID 的哈希划分为大量 bucket（桶），哈希保证同一用户映射稳定。
- **domain**（域）：对流量的一个切片做整段划分，供不同团队或不同性质（如 launch 类）的实验使用。
- **layer**（层）：域内的参数集合再切成层，**每层内实验互斥**（瓜分本层流量），**跨层的实验互相重叠**（同一用户同时处于每层各一个实验里）。参数归属哪一层，决定哪些实验天然互斥、哪些天然可叠。
- 实验只改本层负责的参数，互不覆盖；需要互斥的参数放进同一层即可。
- **launch layer**：获胜实验的放量通道，按 0.1% → 1% → 10% 阶梯扩大流量，逐级验证效果是真实提升而非噪声 [1]。

设计含义：

- 互斥还是重叠是**参数归属**问题，不是流量大小问题：两个都改推荐排序算法的实验应同层互斥，"改排序"与"改页面配色"应异层重叠。
- 分层要求流量在每个层内独立重新哈希（盐值不同），避免跨层实验的用户构成系统性相关。
- 判断：中小团队最省事的近似是"一层一业务域 + 域内互斥"，先牺牲并发重叠换取正确性；等真的出现排期冲突再引入跨层重叠——Google 的模型是为每天上千实验设计的。

## 3. 分流服务与平台组件

微软 ExP 论文把平台拆成四个组件，可直接作为自研 / 选型的对照表 [2]：

1. **Experimentation portal**：创建与管理实验的界面（配置、受众、指标、状态机）。
2. **Experiment execution service**：运行时的分流 / 变量下发——决策"这个用户在哪些层、落在哪个实验的哪个变体"。
3. **Log processing service**：接收行为日志（曝光、转化），与实验配置对齐。
4. **Analysis service**：算指标与统计结论（含 SRM、护栏检查）。

分流服务的工程要点：

- **一致性**：同一 (用户, 实验) 的分组必须永远一致——用确定性哈希 + 稳定的层盐值；配置变更时已参与用户不得跳组（用户跨组即实验被污染）。
- **就近决策**：客户端 / 服务端 SDK 本地哈希分流，延迟为零、宕机也可用；需要强管控（受众圈选、实时配置）时由决策服务下发配置、SDK 本地执行。判断：分流决策放服务端远程调用是常见反模式——它把每次请求加一跳 RTT，还让实验平台成为全站的单点依赖；正确形态是"配置分发 + 本地计算"。
- **曝光日志**：分流的同时产生 exposure log（谁在哪个变体），它和埋点事件（见 `references/event-tracking-design.md`）一起进入 log processing，用同一用户标识关联 [2]。
- **指标计算**：分析服务把 exposure 与事件 join，按 `references/metrics-and-data-modeling.md` 的治理指标算判读。两条路线：平台自建流水线（ExP 模式 [2]），或 warehouse-native——用你们已有的数仓算指标，实验平台只管分流和分析（Eppo 的产品形态即以连接数仓为中心 [7]；Statsig 同样提供 warehouse-native 方案 [6]）。判断：已经有规范数仓的团队选 warehouse-native 可以省掉一整套 ETL，且指标口径天然与看板一致；没有数仓的团队用内置流水线的 SaaS 更快见效。

## 4. 开源、自研与第三方

按并发实验规模与工程预算选型，先看清许可证：

| 方案 | 形态 | 许可证要点 | 适用判断 |
| --- | --- | --- | --- |
| GrowthBook | 开源，可自托管 | 统计引擎开源（文档注明引擎 MIT）；仓库 LICENSE 为分区许可（部分内容另行许可），GitHub 许可证字段 NOASSERTION，商用前先读 LICENSE [3][4] | 想要开源统计栈 + 自托管，接受分区许可的边界 |
| PostHog | 开源，可自托管 | LICENSE 分区许可：`ee/` 目录单独企业许可，其余部分见 LICENSE 全文；GitHub 字段 NOASSERTION [5] | 想要分析 + 实验 + 回放一体，接受企业功能闭源 |
| Unleash | 开源，可自托管 | GitHub 仓库标注 AGPL-3.0 [8] | 偏 feature flag 管理、实验能力轻；AGPL 对 SaaS 化改造有传染性约束 |
| OpenFeature | 开源规范 + SDK | Apache-2.0，CNCF 孵化项目 [9][10] | 不是平台，是"换平台不用改业务代码"的抽象层 |
| Statsig | SaaS 为主 | 平台闭源；多语言 SDK 开源（statsig-io 仓库组，ISC 许可）[6][11] | 快速起步、不想运维；数据要出境或私有化时先过合规 |
| Eppo | SaaS / warehouse-native | 商业闭源；以连接自家数仓为核心卖点 [7] | 已有规范数仓、要强统计能力（CUPED++、样本量计算）[7] |
| 自研 | — | — | 见下方判断 |

- **何时用第三方 / 开源**：并发实验几十个以内，几乎总是买或用开源。统计正确性（序贯检验、CUPED、SRM、多重校正）是平台里最难写对的部分，GrowthBook / Eppo / Statsig 都把它做成了产品核心 [3][6][7]，自己重写一遍的试错成本远高于license 费。
- **何时自研**：并发实验上千、有特殊合规（数据不出域）、或分流深度耦合核心业务（如推荐系统的在线学习闭环）。自研的最小内核 = 确定性哈希分层 + 配置分发 + exposure 日志 + 一条统计流水线，统计部分直接照 CUPED 与 ExP 论文实现 [1][2][3]。判断：自研的隐性成本不是分流（一周能写完），而是 portal、指标治理、QA 告警这些"平台的平台"；把它们排进排期再下决心。
- **何时套 OpenFeature**：预期会换供应商、或多个业务线各用不同 flag 平台。OpenFeature 提供厂商中立 API，LaunchDarkly、Statsig、GrowthBook、PostHog、Unleash 等都提供官方 provider，一套业务代码可切换底层 [10]。判断：OpenFeature 只标准化 flag 读取，不标准化实验统计与分流分层；把它当防腐层，不当平台。

## 5. 平台落地清单（自研最小版）

1. 配置模型：实验（名、层、盐值、变体、流量比、受众、状态机：草稿 → 运行 → 结束）。
2. 分流 SDK：确定性哈希、层内互斥、本地决策、exposure 日志埋点（复用埋点管道，见 `references/event-tracking-design.md`）。
3. 数据链路：exposure 与行为事件按用户 ID join，进 `references/metrics-and-data-modeling.md` 定义的指标层。
4. 统计与检查：SRM 检查先行（SRM 是数据质量"发烧"症状 [12]），然后功效 / 样本量、CUPED、序贯或固定样本量二选一，护栏指标与告警 [2]。
5. 流程：上线前 OEC 与样本量评审，获胜走 launch 式阶梯放量（0.1% → 1% → 10% [1]），失败归档留证据。

判断：清单里 1-3 是工程活，4 是统计活。工程活可以借开源（GrowthBook 的分流与 SDK 设计可以直接抄架构），统计活建议直接用成熟实现；顺序上先让 SRM 和护栏跑起来，统计引擎可以后置——一个能发现"实验坏了"的简陋平台，胜过一个会给出漂亮错误数字的复杂平台。

## 反模式清单

1. 每个需求独立占 10% 流量，五个需求后对照组混入五个实验的污染。
2. 分流服务远程调用化，实验平台宕机 = 全站不可用。
3. 没有层模型就硬上并发实验，参数互相覆盖。
4. 自研跳过 SRM / 护栏直接做显著性计算 [12]。
5. 用 AGPL 项目魔改后对外提供 SaaS 而不开源 [8]。

## 延伸阅读

- 论文 Overlapping Experiment Infrastructure: More, Better, Faster Experimentation（Google, KDD 2010）。
- 论文 The Anatomy of a Large-Scale Experimentation Platform（Microsoft, ICSA 2018）。
- 书《Trustworthy Online Controlled Experiments》（Kohavi, Tang, Xu）第 12 章前后有平台与组织落地章节。

## 来源

- [1] [paper] Tang, Agarwal, O'Brien, Meyer: Overlapping Experiment Infrastructure: More, Better, Faster Experimentation（KDD 2010；domain / layer / bucket、launch layer 阶梯放量） — https://dl.acm.org/doi/10.1145/1835804.1835810
- [2] [paper] Gupta et al: The Anatomy of a Large-Scale Experimentation Platform（ICSA 2018；portal / execution / log processing / analysis 四组件、年万级实验） — https://www.microsoft.com/en-us/research/publication/the-anatomy-of-a-large-scale-experimentation-platform/
- [3] [doc] ExP Platform: Kohavi 实验平台资源页（CUPED 等论文与工程清单索引） — https://exp-platform.com/
- [4] [oss] growthbook/growthbook（开源实验与 flag 平台；统计引擎 MIT，仓库分区许可，GitHub 字段 NOASSERTION） — https://github.com/growthbook/growthbook
- [5] [oss] PostHog/posthog（分析 + 实验 + 回放；LICENSE 分区许可，`ee/` 目录企业许可，GitHub 字段 NOASSERTION） — https://github.com/PostHog/posthog
- [6] [doc] Statsig Docs（实验模块、sizing 到决策流程、warehouse-native 方案） — https://docs.statsig.com/
- [7] [doc] Eppo Docs（warehouse-native 分析集成；统计文档覆盖置信区间方法、CUPED++、样本量计算） — https://docs.geteppo.com/
- [8] [oss] unleash/unleash（feature 管理平台，GitHub 仓库标注 AGPL-3.0） — https://github.com/unleash/unleash
- [9] [oss] open-feature/spec（OpenFeature 规范仓库，Apache-2.0） — https://github.com/open-feature/spec
- [10] [doc] OpenFeature 官网（CNCF 孵化项目、Apache-2.0、厂商中立 API 与官方 provider 列表） — https://openfeature.dev/
- [11] [oss] statsig-io GitHub 组织（多语言客户端 / 服务端 SDK，ISC 许可） — https://github.com/statsig-io
- [12] [doc] ExP 资源页收录：Diagnosing Sample Ratio Mismatch（KDD 2019，SRM 作为数据质量症状的分类与阈值） — https://exp-platform.com/

## 场景演练：从零搭一个最小实验平台

第一次搭平台按这个顺序走，每步都有可用的退路：

1. **先定分流函数**：`(层盐值, 用户ID)` 确定性哈希分桶，SDK 本地计算。这一步可以完全照开源实现抄架构（GrowthBook 的 SDK 与哈希设计是公开的 [4]），不依赖任何平台产品。
2. **再定配置分发**：实验配置（变体、流量比、受众）走现有配置中心下发，SDK 轮询热更新；不要做"请求时远程问分流服务"的架构（第 3 节的反模式）。
3. **曝光日志接入埋点管道**：exposure 与行为事件同一用户标识，走同一条收集 → 队列 → 明细表链路（见 `references/event-tracking-design.md`）；ExP 四组件里的 log processing 在最小版里就是这条管道 [2]。
4. **统计先做检查后做结论**：第一版统计只输出 SRM 检查、护栏指标、主指标的均值差与区间 [12]。显著性引擎可以晚一个季度——先保证"坏实验被看见"。
5. **接入成熟统计栈**：当要正式判读时，接 GrowthBook 统计引擎（CUPED、序贯、多重校正）[3][4]，或把明细表交给 warehouse-native 的 Eppo / Statsig 计算 [6][7]。
6. **补 portal 与流程**：实验状态机（草稿 → 评审 → 运行 → 结束）、决策记录模板（见 `references/ab-testing.md`）、获胜实验走 launch 式阶梯放量 [1]。

判断：第 1-3 步两周能落地，第 5 步决定了统计正确性上限。自研最容易死在第 6 步——平台没人用不是算法问题，是创建一个实验要填十几个字段还没人教。

## 选型问答

**问：我们有 5 个并发实验，需要分层模型吗？**
判断：需要"一个约定"而不是"一套系统"。用一张表格管理参数归属（哪个实验改哪些参数、是否互斥），把互斥实验排进同一层；流量冲突时按优先级让位。Google 分层模型的工程化（每层独立哈希）[1] 在并发上二十个、排期真的开始打架时再上。

**问：选 SaaS 还是开源自托管？**
看两个约束：数据边界（埋点数据能否出境/出域）和运维预算。能接受数据出域、想快速起步 → Statsig / Eppo 这类 SaaS（前者 SDK 开源 ISC [11]，后者 warehouse-native 连自家数仓 [7]）；数据必须留在自己的数仓 → warehouse-native 路线或自托管 GrowthBook / PostHog，先读清 LICENSE 的分区条款 [4][5]。判断：许可证的坑不在"能不能用"，在"能不能商用化改造"——AGPL 的 Unleash 若被改造成对外 SaaS 服务需要开源 [8]，PostHog 的 `ee/` 目录在企业许可下 [5]，商用前逐条核对。

**问：业务代码怎么不被某个平台绑死？**
业务侧统一走 OpenFeature API，平台只作为 provider 插拔 [10]。判断：绑定成本最高的不是 SDK 调用，而是实验配置与业务参数的耦合方式；OpenFeature 管住 flag 读取这一层，剩下的是纪律问题。

**问：平台要不要自己算指标？**
已有规范数仓 → 不要。warehouse-native 让指标口径与看板同源（指标定义见 `references/metrics-and-data-modeling.md`），Eppo 和 Statsig 的 warehouse-native 形态都是这个逻辑 [6][7]。没有数仓 → 让平台内置流水线顶一阵，同时把数仓排期提前。判断：实验平台自建指标体系是口径分裂的起点，不是能力的证明。

**问：分流需要考虑权限和审计吗？**
要。谁能改线上流量比、谁能把实验推到 100%，属于生产变更权限。ExP 论文把 portal 作为平台一等组件就是因为实验配置是生产配置 [2]。判断：实验平台出事故的方式几乎都是"有人把对照关了"或"两个实验改了同一参数"，权限和参数归属检查比统计引擎更早成为事故源。

## 附录：参数归属表（层模型的纸上版）

并发实验管理的最小工具是一张公开表格，先于任何系统：

| 参数 | 归属层 | 当前实验 | 互斥约束 |
| --- | --- | --- | --- |
| search_ranking | ranking | exp_rank_v3 | 本层内互斥 |
| homepage_banner | growth | exp_banner_red | 本层内互斥 |
| checkout_button | checkout | exp_btn_color | 与 exp_btn_text 互斥 |

- 规则一：一个参数同一时刻只归属一个运行中实验，防止互相覆盖 [1]。
- 规则二：需要互斥的参数放同一层；互不影响的参数异层重叠，流量不二分。
- 规则三：表格变更走评审，变更记录进决策存档 [2]。

判断：这张表格是分层系统的"人类可读层"。它跑通之前不要写分层代码——大多数团队卡住的地方是参数归属没人和他们对齐，而不是哈希函数不会写。

## 附录：平台评审问题清单

选型或评审自研方案时，按顺序问：

1. 同一用户跨请求、跨设备、跨天的分组一致吗？配置变更后已参与用户会跳组吗？
2. 分流决策在哪算？平台宕机时业务请求还能正常走吗？
3. SRM、护栏、多重暴露三类数据质量检查是默认开启的吗 [12]？
4. 统计口径可配置吗（固定样本量 / 序贯 / 贝叶斯）？CUPED 用哪些协变量 [3]？
5. 指标从哪来？和现有看板是同一份定义还是平台内另建一套？
6. 许可证允许我们的使用方式（含商用化改造）吗 [4][5][8]？
7. 曝光日志能不能导出？换平台时数据带走还是留下？
8. 权限模型：谁可以改流量比、把实验推到全量？
