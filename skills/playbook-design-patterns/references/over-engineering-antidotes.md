# 过度设计的解药：删抽象、防膨胀、重写 vs 渐进

**解决什么问题**：设计过重的识别与退路。什么时候该忍住不抽象、什么时候该删掉已有抽象、遗留系统该重写还是渐进改造、以及为什么 AI 时代这个问题变得更严重。

**何时读**：写代码时发现自己「在为将来设计」；接手的代码库抽象层层叠叠想拆；有人提议「推倒重写」；评估「这段技术债还不还」。

**贯穿示例**：本篇把「通知发送」模块的过度设计版本当减法对象——配置中心驱动的重试参数、三渠道插件注册框架、全库唯一的 `Transport` 接口。第九节列识别信号，第十节逐项减回来，第十一节定停止线。示例代码均为示意。

## 一、为什么聪明人更容易过度设计

Brooks 的经典区分：软件工程中没有银弹，困难分「本质复杂度」（问题本身的复杂性）与「偶然复杂度」（工具和实现带来的复杂性）；本质部分不会因为更好的工具或方法而消失 [7]。过度设计的定义正是后者：为了对抗想象中的本质复杂度，提前支付了实际的偶然复杂度。

判断：过度设计不是能力问题，是概率问题——「将来可能需要」对聪明人来说想象起来太容易，而想象出来的变化大多不会发生（下一节的 YAGNI 有数据）。

## 二、YAGNI：预建功能的四类成本

Fowler 对 YAGNI（You Aren't Gonna Need It，源自 XP，据说来自 Kent Beck 与 Chet Hendrickson 在 C3 项目的对话）的展开：不要现在构建你推测将来才需要的能力 [1]。预建一个「推测性功能」要付四类钱 [1]：

1. **构建成本**：分析、编码、测试全部白费，如果它没被用上。
2. **延迟成本**：投入挤占了当下高价值工作。
3. **携带成本**：多出来的复杂度让之后每个功能都变慢变贵——这笔账按「后续所有改动」计息。
4. **修复成本**：即使方向猜对了，实现往往已随认知演进过时。

Fowler 引用的微软研究（Kohavi 等）：即使经过仔细的前期分析，也只有约三分之一的预建功能真正改善了目标指标 [1]。

YAGNI 的边界（同样出自 [1]）：它**不适用于**让代码更易修改的投入——重构、自测试代码、持续交付是 YAGNI 可行的前提，"Yagni requires (and enables) malleable code"。别拿 YAGNI 拒绝写测试。

何时不该用 YAGNI 拒绝：变化轴已被合同/协议/标准钉死（如必须支持的第三种格式写进了需求文档）——那不是预测，是现状。

## 三、KISS 与 Worse is Better

KISS（Keep It Simple）：同等正确性下选更简单的方案。它常被用错成「功能砍掉」，实际砍的是实现路径——需求完整，路径简单（判断）。

Richard Gabriel 的 Worse is Better 论点：Unix/ C 风格的「New Jersey 风格」把简单性排在正确性与完整性之上——接口要简单，实现可以妥协；这种设计更容易被接受、更早投入使用、进而在演化中胜出 [9]。它不是教唆写烂代码，而是指出「完整而复杂的正确」经常输给「简单而略欠的够用」。

判断：两者合起来的操作标准——第一版只做「当前需求的最短正确路径」，把扩展点留给重构，而不是预留接口。Simple 优于 Easy 的区分：Rich Hickey 在 2011 年演讲 Simple Made Easy 中主张 simple 是「不缠绕（complect）」——一个东西不与其他东西交织在一起才叫简单；easy 只是「离手近」，碰得到不等于简单。缠绕起来的东西（状态与时间、模块与模块）才是复杂的根源（演讲见延伸阅读）。

## 四、Chesterton's Fence：删代码前先问它为什么在

Chesterton 在 1929 年《The Thing》中提出的栅栏原则：看到路上有一道栅栏，别因为「看不出它有什么用」就拆掉——先弄清当初为什么立它；只有对「立栅栏的理由」有了完整认识的人，才有资格拆 [8]。

工程化翻译：删掉一段「看起来没用」的代码/抽象/配置之前，先回答「它防过什么事故」。找不到答案时去 git 考古或问老成员，而不是直接删。为什么这么做：你看不见用途，通常只是因为事故不发生时防御措施隐形。

何时不该信：栅栏原则是防御性启发式，不是永恒保守的借口——「理由已查清且已失效」就该拆，否则就轮到过度设计那一侧了（判断）。

## 五、Hyrum's Law：接口的另一面

Hyrum's Law：当一个 API 有足够多的使用者时，它所有可观察的行为——不管是否在契约里——都会有人依赖 [10]。推论：你以为的「私有细节」在规模面前都会变成公共契约；而这也意味着改动行为永远有隐形成本，越是底层 API 越要收敛可观察面（返回更少的行为差异），而不是更防御性地兼容一切（判断）。与过度设计的关联：既然所有行为终将被依赖，就更不该在无需求时扩大可观察面（判断）。

## 六、技术债的原始定义与误用

Ward Cunningham 在 1992 年 OOPSLA 的一份经验报告里首次提出这个隐喻；Fowler 把「利息」定义清楚：cruft（混乱代码）让修改变慢的额外成本——结构清晰时加功能 4 天、混乱时 6 天，差的 2 天就是利息 [2]。

两个关键澄清 [2]：

- **利息只在触碰代码时产生**。这是与金融债的根本差异（Fowler 称之为隐喻失效之处）：混乱但稳定的代码可以不管；活跃改动区的混乱要零容忍。所以「全库大还债」是错误策略，按「改动频率 × 混乱度」定优先级。
- **举债分四象限**（审慎/鲁莽 × 有意/无意）。多数自称「故意举债加速交付」的团队分析做得很差，结局是「刷爆了信用卡还是交付得更晚」[2]。

判断：把「我们没时间做好设计」说成「我们欠了技术债」，是把鲁莽包装成审慎。真正的技术债决策要写清：欠什么、利息在哪触发、什么时候还。

## 七、Big Ball of Mud：先承认它是事实标准

Foote & Yoder 的 Big Ball of Mud（1997）：大泥球是「事实上的标准软件架构」——以最省事而非设计为导向组织起来的偶然结构；作者的态度不是嘲讽，而是承认它的「不可否认的有效性」值得研究，并引用 Kent Beck 的「先能运行、再求正确、再求快速」与 Worse is Better，主张领域理解尚浅时混乱可能是不可避免的中间状态 [3]。

判断：这篇论文的价值是校准预期——你会在任何长寿命系统里遇到大泥球，问题不是「消灭它」而是「在哪些区域不允许它」（活跃改动区，见上节利息逻辑）。

## 八、重写还是渐进改造

重写的诱惑与陷阱：旧系统「行为细节难以弄清、很多行为根本不需要」恰恰说明整体替换会长期不可交付；Fowler 总结的失败模式与绞杀者路线（Strangler Fig）相对——在旧代码之上但与之分离地构建新功能，逐步把行为从旧系统迁入新代码库，让投入渐进可见 [4]。

Spolsky 对 Netscape 整体重写的复盘把代价说得更实：旧代码「被用过、被测过、大量 bug 已被发现并修复」，扔掉代码等于扔掉所有这些知识；「读代码比写代码难」，所以重写者读不懂那些怪异写法背后的修复动机，于是丢掉它们——三年后新版本才出来，市场份额已经崩了 [13]。

判断用的策略菜单（原创概括，按激进度排序）：

1. **原地修缮**：活跃区小步重构 + 测试补齐（`references/refactoring-moves.md`）。
2. **模块内重构**：不改边界，重排一个模块的内部结构。
3. **绞杀替换**：按业务能力切片，新实现绕着旧系统长，配防腐层隔离旧模型（见 `references/enterprise-and-ddd-patterns.md`）[4]。
4. **平台/框架搬迁**：结构不动，底座升级（先有自动化测试再动）。
5. **整体重写**：仅当「行为本身已无价值、领域规则可从需求重新推导、测试可以重建」时才成立；历史上大型整体重写的失败率高得可疑，重写丢掉的不是代码，是沉淀在代码里的每一处已修复的边界条件 [13]。

MonolithFirst 的同一逻辑适用于「微服务化改造」：不要假设任意系统都能拆成微服务——大多数系统的模块间积累了太多依赖 [5]。改造顺序：先在单体里把模块边界做干净，再谈拆分 [5]。

何时不该渐进：系统小到重写一周能完成、且测试可以快速重建——那不叫重写，叫迭代。渐进是给「不可能停下交付」的系统准备的策略（判断）。

## 九、识别信号清单与对应减法

| 信号 | 危险度 | 减法动作 |
| --- | --- | --- |
| 全库只有一个实现的接口 | 高 | 内联：调用直接指到实现；测试替身需要的接口定义到调用方包（见 `references/pattern-selection.md` 例 A） |
| 配置项发布以来没人改过 | 中 | 退回常量；真出现多环境差异再配置化（第十节对比一） |
| 自制「框架/管道/中间件」只有一个调用者 | 高 | 退回具体函数（第十节对比二） |
| 插件机制没有第三方插件、只有内置几个 | 中 | 退回查表 map；真出现外部扩展者再定契约 |
| 特性开关已过发版窗口 | 低 | 删开关与死分支，git 里找得回来 |
| 层层同名转发（handler → service → manager → dao） | 高 | 合并层，让调用直指实现 |
| 为「未来协议」预留的字段/钩子没人用 | 中 | Speculative Generality 的标准处置：Collapse Hierarchy、Inline Class/Method、Remove Parameter、直接删未用字段 [15] |
| 构造参数 5 个以上且多为可选 | 低 | 参数对象或默认值，别上 Builder 全家桶 |

判断：信号是筛查工具，不是判决书——删之前过 Chesterton's Fence（第四节），每个信号都要回答「它防过什么」。

## 十、三个「减回来」的前后对比

均以贯穿示例为底，Go 示意。

**对比一：配置化退回常量**

```go
// 之前:重试次数走配置中心,带热加载与校验
type RetryConfig struct{ Email, InApp, Webhook int }
func (s *ConfigSource) RetryFor(ch Channel) int { /* 监听变更、加锁、fallback */ }

// 之后:回到代码里
var retryByChannel = map[Channel]int{
    ChannelEmail: 3, ChannelInApp: 1, ChannelWebhook: 5,
}
```

为什么减：配置的价值是「不改代码就能变」，前提是它真的会变。没人改过的配置只是把常量搬进更贵的地方，还带来加载顺序、热更新一致性、配置错误监控三笔新账——全是 YAGNI 的携带成本 [1]。真有人提出「大促期间 Webhook 要调到 10」时，再把这一个值配置化：按需扩张，不是预付。

**对比二：通用管道框架退回具体实现**

```go
// 之前:为三渠道造的「发送管道」
type Stage interface{ Handle(ctx context.Context, msg Msg, next Handler) error }
var pipeline = NewPipeline(LogStage{}, MetricsStage{}, RetryStage{}, RenderStage{}, DispatchStage{})
err := pipeline.Send(ctx, msg)

// 之后:函数组合,一眼看到全部行为
func sendNotification(n Notification) error {
    if !enabled(n) {
        return nil
    }
    payload := render(n)
    send := senders[n.Channel]
    return withRetry(retryByChannel[n.Channel], func() error {
        return send(payload)
    })
}
```

为什么减：Stage 接口 + 注册器服务过谁？调用点只有这一个函数。读者要从五个 Stage 文件里拼出「一次发送发生了什么」，而那件事 8 行就说得清。McKinley 的账法：每种自选技术（自制框架也算）都有永久运维成本，「加上去容易，一直跟着它活很难」，而团队的创新能力是有限的令牌，应该花在业务问题上 [12]。框架退场不等于永远不抽象：第二个「发送类」流程（如营销群发）出现且步骤真的一致时再提炼，那时目标形状由两个真实调用点决定（判断）。

**对比三：接口退回函数**

```go
// 之前:单实现接口
type Transport interface{ Deliver(payload []byte) error }
type httpTransport struct{ /* 全库唯一实现 */ }
func NewSender(t Transport) *Sender

// 之后:函数参数表达同样的「可替换」,不引入类型
func newSender(deliver func([]byte) error) *sender
```

为什么减：接口只有一个实现时，它没有隔离任何变化，只是把「找真逻辑」变成「先找实现」（第九节信号一）。需要测试替身时，测试包里定义小接口，函数值天然满足。Metz 的同一逻辑：错误的抽象要付双份（间接层 + 特判），具体和重复反而是便宜的那边，发现抽象错了就退回去 [14]。

## 十一、在什么规模停止抽象

按「已证实的变化轴数量」定停止线，不按代码行数：

| 规模信号 | 停止线 |
| --- | --- |
| 单包单文件、一个维护者、无外部调用方 | 不建接口不建层；函数 + 查表够用 |
| 模块有 2 个真实调用点 | 允许提炼函数与小类型；接口仍需测试替身或外部使用者背书 |
| 第二、第三个实现已落地（如三渠道齐了） | 允许接口 + 注册表；仍不需要「框架」 |
| 多团队并行修改、发布节奏互不相同 | 才谈模块边界、防腐层、事件化（`references/enterprise-and-ddd-patterns.md`） |

判断：抽象数量 ≤ 已证实的实现数量。Ousterhout 的标尺是「深模块」——接口窄、实现厚；宽接口（每个使用者都要理解实现细节）是浅模块，正是抽象用反方向的形态 [11]。再叠加 McKinley 的复杂度预算：自选方案花掉的每一枚创新令牌，都来自某个业务功能 [12]。

## 十二、评审中判断：必要复杂度还是臆想复杂度

五个必答题，答不上「是」就按臆想处理：

1. 指认出两个真实调用点（或已排期的第二个实现）了吗？「以后可能」不算 [1]。
2. 最土写法疼在哪？能具体到函数吗？答不出说明没写过最土版本。
3. 新增类型/文件的账（`references/pattern-selection.md` 第三节）算过吗？
4. 这段复杂度防过真实事故（Chesterton），还是防想象的事故？
5. 删掉它的最坏后果是什么？答案必须是具体的脏数据/事故，而不是「不好扩展」。

反例（错误写法 → 为什么错 → 正确写法）：

```
错误:PR 为「未来可能换 Kafka」给通知模块加 Broker 接口 + 内存实现,300 行实现配 80 行业务。
为什么错:变化轴没有需求背书;接口把「发通知」变成「部署消息系统」;读者要读懂两套代码才能改一行。
正确:直调 SMTP/HTTP;在 PR 描述里写「如果出现 X,这里引入 Broker 抽象,预估两天」——赌注写成文字,不写进代码。
```

判断：必要复杂度的特征是「删掉它会立刻出事」；臆想复杂度的特征是「删掉它只是将来要再写一次」。评审只对前者放行。

## 十三、降低认知负载：过重设计的反向标尺

判断一个设计是否过重，最直接的标尺是新人读懂它的时间。Ousterhout 把复杂度定义为「任何让软件更难理解或修改的结构性因素」，症状是改动放大（一个小改动牵动多处）、认知负载（要装多少东西才能改一行）与未知未知（不知道必须知道什么）[11]。判断：与其争论「架构好不好」，不如测「读懂一个改动要翻几个文件」。减少认知负载的手段按性价比排序：删除（最便宜）、改名（次之）、合并重复、最后才是增加抽象。给遗留系统建立「活文档」（随代码更新的结构地图）比全面重构先做——先能导航，再动刀（判断）。

## 十四、Speculative Generality 与删抽象手法

「夸夸其谈通用性」是坏味道目录（refactoring.guru 口径）里的正式成员 [6]：定义就是「没人用的类、方法、字段或参数」，成因是「为永远不会到来的未来功能预先建造」，后果是代码更难理解与维护；处置手法按对象分支——未用抽象类用 Collapse Hierarchy、无用委托用 Inline Class、未用方法用 Inline Method、多余参数用 Remove Parameter、未用字段直接删 [15]。删除之前过一遍 Chesterton's Fence（第四节）：确认「没人用」不是「还没到使用季节」。两者合用：先考古，后删除，git 里永远找得回来（判断）。

## 十五、AI 时代为什么更容易过度设计

判断（结合前面已核实的事实推演）：

- **生成成本趋零，携带成本不变**。AI 几秒生成一个「支持多策略、可扩展、带防腐层」的模块，YAGNI 的四类成本里构建成本被大幅压低，但延迟、携带、修复成本一分不少——代码还是要有人维护。过度设计的经济约束松了，后果约束没松。
- **AI 主动迎合「完备性」偏好**。提问里带「架构」「扩展性」字样，回答几乎必然给出接口 + 策略 + 工厂的组合拳。预防动作是：明确要求「最直接可运行的实现，不预留扩展点」，或在生成后按 `references/refactoring-moves.md` 的 AI 收编流程删掉单实现抽象。
- **重复生成放大重复代码，评审注意力成了稀缺资源**。相似代码瞬间超过三次原则的阈值，正确应对是「停下提炼」；人审不过来的间接层会以「看起来都挺对」的姿态进入主干，防御动作是把第十二节的五问设为 review 门槛。

防法清单：生成前声明「不要预留扩展点」；合并前过四问（`references/pattern-selection.md`）；每周安排一次「删代码日」，专门处理 AI 累积的推测性抽象（判断）。

## 十六、自查清单

- 这个抽象能指认出两个真实使用者吗？不能 → 三次原则伺候。
- 我在为「想象中的需求」付四类成本中的哪几类？[1]
- 这段「没用」的代码防过什么事故？答不出先考古再删。[8]
- 这个接口的「可观察行为面」我还能不能再收窄？[10]
- 活跃改动区的混乱度，配得上「零容忍」吗？稳定区呢？[2]
- 要重写的系统，测试能重建吗？领域规则能从需求重新推导吗？[4]
- 新抽象的接口面比实现窄吗？宽接口是浅模块，抽象方向反了 [11]。

## 延伸阅读

- 《No Silver Bullet: Essence and Accidents of Software Engineering》—— Frederick P. Brooks Jr.（后收入《人月神话（ anniversary 版）》）
- 《The Rise of "Worse is Better"》—— Richard P. Gabriel
- 演讲《Simple Made Easy》—— Rich Hickey，StrangeLoop 2011
- 《A Philosophy of Software Design》—— John Ousterhout（深模块与认知负载）
- 极客时间专栏《遗留系统现代化实战》—— 遗留系统改造的增量演进与认知负载视角

## 来源

- [1] [doc] Martin Fowler，《Yagni》，https://martinfowler.com/bliki/Yagni.html （2015；XP 出处、四类成本、Kohavi 研究引用、malleable code 边界）
- [2] [doc] Martin Fowler，《TechnicalDebt》，https://martinfowler.com/bliki/TechnicalDebt.html （2003 首发/2019 重写；Cunningham 1992 OOPSLA 出处、利息定义、债务象限）
- [3] [doc] Brian Foote & Joseph Yoder，《Big Ball of Mud》，PLoP 1997，https://www.laputan.org/mud/
- [4] [doc] Martin Fowler，《StranglerFigApplication》，https://martinfowler.com/bliki/StranglerFigApplication.html （2004 首发条目，2024 更新）
- [5] [doc] Martin Fowler，《MonolithFirst》，https://martinfowler.com/bliki/MonolithFirst.html （2015）
- [6] [doc] refactoring.guru，《Refactoring》目录（Speculative Generality 等坏味道清单），https://refactoring.guru/refactoring
- [7] [paper] Frederick P. Brooks Jr.,《No Silver Bullet: Essence and Accidents of Software Engineering》, IEEE Computer 20(4), 1987
- [8] [book] G. K. Chesterton,《The Thing: Why I Am a Catholic》, 1929（栅栏原则出自其中「The Drifters」一章；本文凭原书条目概述其思想，未逐字核对某网络转载文本）
- [9] [paper] Richard P. Gabriel,《The Rise of "Worse is Better"》, Lisp Pointers, 1991（后收入《Patterns of Software》, Oxford University Press, 1996）
- [10] [book] Titus Winters, Tom Manshreck, Hyrum Wright,《Software Engineering at Google》, O'Reilly, 2020（Hyrum's Law 的表述）
- [11] [book] John Ousterhout，《A Philosophy of Software Design》，Yaknyam Press，第 2 版 2021（复杂度定义、改动放大/认知负载/未知未知三症状、深/浅模块；第 2 版信息见作者书页 https://web.stanford.edu/~ouster/cgi-bin/aposd.php ，核对于 2026-12）
- [12] [doc] Dan McKinley，《Choose Boring Technology》，https://boringtechnology.club/ （innovation tokens、每种选择的永久运维成本，核对于 2026-12）
- [13] [doc] Joel Spolsky，《Things You Should Never Do, Part I》，https://www.joelonsoftware.com/2000/04/06/things-you-should-never-do-part-i/ （Netscape 重写复盘、旧代码承载已修复 bug 的知识，核对于 2026-12）
- [14] [doc] Sandi Metz，《The Wrong Abstraction》，https://www.sandimetz.com/blog/2016/1/20/the-wrong-abstraction （错误抽象的双份成本与「最快的路是退回去」，核对于 2026-12）
- [15] [doc] refactoring.guru，《Speculative Generality》，https://refactoring.guru/smells/speculative-generality （该坏味道的定义、成因与按对象分支的处置手法，核对于 2026-12）
