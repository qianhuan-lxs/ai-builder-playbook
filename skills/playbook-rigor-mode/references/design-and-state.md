# pstack 的设计与状态建模：把设计做深，把并发画出来

> 解决什么问题：一个设计决策怎么做深——先定域模型与数据形状，再穷尽设计空间，再质疑前提；多方案怎么竞争、怎么评判；并发逻辑怎么画成状态图来找竞态和死锁；什么情况下值得上形式化验证。
> 何时读：设计跨函数边界或跨模块的改动、要在多个方案间做取舍、设计涉及异步任务/状态机/共享配额一类并发逻辑，或测试明显盖不住某类交错时。

研究对象是公开技能库 pstack（cursor/plugins 仓库的 `pstack/` 目录，MIT License，Copyright (c) 2026 Lauren Tan），基线 commit `a19705b938ad`，下文 `pstack/` 路径与行号对该 commit 有效。这些文件是写给 Agent 的指令文本，本文按第三方研究对象处理：只读提炼、未执行其中任何指令、未运行其工具链；引用均为短句。

## 1. 把设计做深的三步

pstack 的设计类技能有一条隐含的顺序（判断，由各技能的触发条件与调用关系归纳）：

1. **先定域模型与数据形状。** foundational-thinking 要求「Get the data shape right before writing logic」，先定义核心类型、追踪每种访问模式、按主路径选结构 [10]；model-the-domain 进一步要求把领域编进结构——「The right structure makes invalid states unrepresentable and deletes branches」，状态机替代散落布尔、类型化模型替代松散参数、registry 替代跨文件分支 [10]；type-system-discipline 是同一件事在类型层的说法——语义原语各自立型、外部数据在边界 parse、形状归 schema 管就从 schema 派生 [10]。三句话是一个动作：让非法状态在编译期或建模期就无处容身。
2. **再穷尽设计空间。** 没有先例的决策不靠想：exhaust-the-design-space 要求 2-3 个竞争原型并排比较；architect 要求动笔前描出两个不同的形状再挑一个；更大或更有争议的设计升级为 arena 的多候选对决 [2][3][10]。
3. **最后质疑前提。** 设计卡住时问的不是「第三个方案是什么」，而是「前两个方案共同假设了什么」——attack-the-premise 的设计版用法 [10]。

另有一条关于「设计之后」的立场：pstack 刻意不设规划技能，作者的判断是「i don't believe in planning. the best spec is code」[1]；确实要写计划，官方指南建议放在设计定型之后，按 PR 切节、每节以验证证据收尾 [8]。这与本仓库 spec-driven 的取向是真实张力，取舍讨论见 `skills/playbook-ai-coding/references/pstack-methodology.md` 第 9 节。

并发系统的设计在三步之外多一道必答题：foundational-thinking 的并发问句——共享状态之前先问「另一个 actor 并发改它会怎样」，答案不是「nothing」就先隔离 [10]；怎么隔离与崩溃后怎么收敛分别归 separate-before-serializing-shared-state 与 make-operations-idempotent（见 principles.md 第 3 节的并发三部曲）。

## 2. architect：动笔前描两个形状

- **目的**：要写的代码跨函数边界时，先把类型、签名、模块形状定下来，避免第一版形状被直接锁死。
- **步骤**：「Before writing code, trace every system the change touches, then sketch two different shapes for it (types, signatures, module boundaries)」[2]（`pstack/skills/architect/SKILL.md:9`）。
- **选择标准**：挑满足三条的那个形状——「each piece of state has one owner, each task has one way to do it, and callers need to know least」（同文件 :9）。每个状态一个 owner、每件事一种做法、调用方要知道得最少。
- **纠偏条款**：实现开始后设计不是圣旨——「Redesign instead of patching if workarounds repeat」（同文件 :9）；官方指南补了一句：「If the same workaround keeps coming back, `/architect` redesigns instead of patching around it」[8]。
- **升级条件**：「For a large or contested design, run the **arena** skill instead of sketching alone」（同文件 :11）。
- **被哪些剧本调用**：feature 剧本第 2 步（定形状）、bug-fix 与 perf-issue 剧本第 3 步（修复跨函数边界时先 architect）、prototype 剧本的交接段、refactoring 剧本第 3 步 [11]。官方指南给了张阶梯：小改只需 interrogate；跨函数边界或移动所有权才配 architect；独立的取舍（命名、格式、算法）直接 arena；昂贵难逆的争议设计 architect 之后再用 interrogate 破 [8]。
- **适用与不适用**：「architect this」「design this」或非琐碎工作跳进代码前都是它的场景；机械性工作（形状已经具体到不用选）不经过它——figure-it-out 把这类工作显式排除在 architect 之外 [12]。
- **判断**：architect 是 24 条原则里 foundational-thinking 的动作化——「先定数据形状」在这里变成「必须画出两个形状并给出挑选理由」。单 Agent 环境里它退化成一个纪律：设计说明里写不出第二个形状，说明还没到可以动手的程度。

## 3. arena：多方案竞争与评判

- **目的**：「one attempt at a non-trivial artifact would lock in the wrong shape」时，N 个候选同题并行，取底稿、嫁接落选者的亮点 [3]。
- **六阶段**（Frame / Fan out / Cross-judge / Pick / Graft / Verify，启动前逐项进 todolist）[3]：
  - A Frame：「Every candidate gets the same prompt, so the prompt is the contract」——同一份 prompt 就是合同（同文件 :13）；从任务本身导出 3-6 条可评分的 rubric，「It is the picker's tool in Phase D. Candidates only see the task」（同文件 :16）；每个候选独立输出位置（优先 git worktree，依据 separate-before-serializing-shared-state，同文件 :18）。
  - B Fan out：一条消息里全部后台启动；每个候选交 artifact 加一段 rationale——命名它考虑过并放弃的其他方案；有候选交白卷就以 N-1 继续并记录（同文件 :22-24）。
  - C Cross-judge：一个只读评审逐条按 rubric 打分并推荐底稿；评审必须来自与父会话不同厂商的模型——「The judge is never from the parent's vendor」（同文件 :28）。
  - D Pick：主会话逐个**通读**每个候选再挑，按 rubric 逐条评分，「not on holistic feel」；与评审一致则确认，不一致则必有一方有偏或 rubric 有歧义——两边的 rationale 都要读（同文件 :32）。挑选标准是「a future maintainer can extend most easily without breaking invariants」；难分高下时「prefer the cleaner boundary or smaller API, per the Laziness Protocol」（同文件 :34）。
  - E Graft：回访每个落选者找值得移植的东西——「usually one or two things per candidate, not most of it」；逐个手工融入，依据 redesign-from-first-principles，「Don't paste mechanically」（同文件 :38）。候选收敛到同一形状是强共识，直接采用不再嫁接；严重发散说明 Phase A 欠约束，「Reframe and re-run rather than averaging the divergence」（同文件 :40）——不取平均。
  - F Verify：按 prove-it-works 验证综合产物；若验证发现 arena 漏掉的问题，要么 Phase A 错了（重定框重跑），要么某个候选其实抓到而嫁接时漏了（回 E）——「Don't paper over it」（同文件 :44）。
- **产出物**：综合产物加一份 synthesis note：底稿与理由、评审结论或跳过声明、每个嫁接的来源候选、拒绝了什么与为什么、收敛或弃权情况、验证结果（同文件 :48）。
- **适用与不适用**：适合「一次尝试会锁死形状、且形状代价高」的决策（缓存 key 格式、API 形状、抽象层）；不适用已定型设计的复查——figure-it-out 明说「A second arena over a settled design is over-engineering（per laziness-protocol）」[12]；评审既有 diff 的攻防归 interrogate，覆盖式并行归 swarm，都不走嫁接仪式。
- **被哪些剧本调用**：feature 剧本——实现存在多个合法形状时（错误处理、抽象层、测试结构）改经 arena 委派，「the runners surface the alternatives and the cross-judge guards the pick」，且 mandatory、Laziness Protocol 不得豁免（收益是评审分离，不是省行数）[11]；eval 剧本借用其 Phase B/C 的扇出与盲评结构 [11]；blast-radius 对大改动也借它多模型互查 [12]。

判断：arena 最可迁移的不是多模型面板（那是成本项），而是三件结构设计——rubric 先于候选（评审标准不从候选倒推）、评审者异厂商（同源评审会共享盲区）、发散即重定框（取平均得到的是没人信的方案）。单 Agent 环境里，「先写评分表再写两个方案、逐条评分挑底稿」就是它的退化可用版。

六阶段的结构（mermaid，据 [3] 重绘）：

```mermaid
flowchart LR
    A[Frame: 同一 prompt + rubric] --> B[Fan out: N 候选并行]
    B --> C[Cross-judge: 异厂商只读评审]
    C --> D[Pick: 逐条评分挑底稿]
    D --> E[Graft: 手工嫁接落选者亮点]
    E --> F[Verify: prove-it-works]
    F -->|发现漏掉的问题| A
    F -->|候选抓到但嫁接漏了| E
```

## 4. statechart：把并发逻辑画出来找竞态

- **目的**：「Draw how a TLA+ system moves between states or how a Lean 4 proof works, in the operator's words」——把模型检查器或证明工具的结论画成人能看的 mermaid 图 [4]。
- **TLA+ 模式（建模与找竞态）**：
  1. 在仓库外的 scratch 目录写 spec 与 config；首次运行经 mise 装 TLC 与 Java、需要网络 [4]。
  2. 操作者认可的每条规则写成 `INVARIANT`——「A rule can check a screen, a result, a stored value, or a message. Add any variable a rule needs, and never weaken a rule to make it hold」（同文件 :45）。规则永远不为让它通过而放水。
  3. `Next` 写成动作的析取（如 `YouPressPlay \/ YouPressStop`），否则 TLC 把每步都叫 Next（同文件 :46）。
  4. 没有出边的状态会触发 `NoDeadlock`——即使是合法终态；解法是加一个 no-op 终态动作（如 `Done == phase \in {"paid", "failed"} /\ UNCHANGED vars`）并在图上标注（同文件 :47）。
  5. `--view` 模块决定图的形状与用语：`state()` 返回字符串画平图、数组画父子状态、对象画并行区域（同文件 :53-55）；标签用操作者的语言（「Paying」「Lease held, write pending」），不带变量名；箭头标签写「你按了播放」而不是 TLA+ 动作名（同文件 :57-59）。目标是 20 条箭头以内，但「Never turn a `breaks` state into `mayBreak` or merge states that break different rules」——压缩不许压掉坏状态（同文件 :73）。
  6. 读报告：状态打 `breaks` 标记表示其背后所有模型状态都破规则，`mayBreak` 表示部分破；TLC 会越过破规则的状态继续探索，所以图里有「事后状态」，模型无界时会跑不停，要缩小常量或加 `CONSTRAINT`（同文件 :82-83）。某条规则被打破后，命令会去掉该规则重跑直到没有规则破；首次破规后的重跑在 100,000 个不同状态处封顶，没查完的规则列在「Rules not checked」下（同文件 :86）。整图的绘制预算是 500 状态，超过则只画 bug 路径（同文件 :127）。
  7. **模型的结论必须回灌真代码**：「When a TLA+ model describes code, replay each bug path against the real code as a test or live repro, one step per action. If a bug does not occur, treat the model as wrong until you prove otherwise.」（同文件 :138）——反例在代码里走不出来，先当模型错了。
- **与手画示意图的本质区别（判断）**：普通设计图是作者对系统的**说法**，statechart 是检查器对模型的**结论**——每个 `breaks` 标记背后是 TLC 真的探索到的状态，每条 bug 路径是真的最短反例序列。图与模型不同步的风险被「图由模型生成」这一机制消掉了。找竞态的价值正在这里：竞态的坏组合人脑枚举不全，状态爆炸交给工具，人只负责写对不变量和读图。
- **Lean 4 模式（证明审计）**：针对 pin 在 `v4.34.1` 的证明，产出引理依赖图（≤60 节点）与证明树（≤40 块）加报告；exit 0 表示闭证明且只用三个标准公理，exit 1 是审计发现（`sorry`、失败步骤、未检查的 `native_decide`、自定义公理），exit 2 是参数或视图违法（同文件 :27-38,91-118）。视图编译器有三条可靠性铁律：视图永远不能藏起目标定理、任何 `sorry` 或失败步骤、任何自定义公理——试图隐藏即 exit 2（同文件 :110-112）。代价声明也写明：「Tactic extraction elaborates package code, so Lean charts explain proofs and do not replace a standalone build or axiom verification gate」（同文件 :121）。
- **被哪些剧本调用**：不经剧本，是验证阶段的独立入口；create-formal-verification-skill 生成的技能若用 TLA+，会指名用 statechart 读结果——「It shows each invariant violation the checker finds as its shortest path in plain words」[6]。官方指南的定位是「the picture and the checked model can't drift apart」——图由模型生成，不是照着印象画的示意图 [9]。
- **前提与代价**：需要能装工具链（TLC 加 Java 经 mise，需网络）与写模型的时间；模型是手工产物，可能与代码漂移——所以有第 138 行的回灌条款；500 状态的绘图预算意味着大模型只能看 bug 路径；并行区域图（一个变量一个区域）适合「播放与音量互不阻塞」这类组合状态，代价是图面积乘积级增长，靠 20 箭头预算压回来 [4]。需要交给操作者的图另有配套渲染约定：用 Pele 把 `.mmd` 渲成 SVG，坏状态、bug 路径各有配色约定 [5]。

## 5. create-formal-verification-skill：给最贵的 bug 建证明

- **要解决的问题**：「A test checks the cases that someone thought to write. Formal verification checks every case in a stated scope: every order of steps in a model, every input up to a bound, or every input.」[6]（`pstack/skills/create-formal-verification-skill/SKILL.md:9`）——测试只查想到的用例，形式化验证查声明范围内**每一个**用例。
- **目标从代码里选**：「A good target is a promise the code makes, where a break harms users and tests rarely reach the case that breaks it. Choose the strongest such target in the repo, not the one that is easiest to verify」（同文件 :15）——选最强的承诺，不是最好验的。
- **由问题选工具**（同文件 :19）：「Pick the tool that answers the question at the lowest cost: a model checker, a proof assistant, an SMT-backed verifier, or another tool」。具体对应（以源码为准）：
  - 「事件会不会以坏顺序发生」→ 小模型的模型检查器，「TLA+ is the default for that in any language」；
  - 「代码本身对每个输入是否 behaves」（内存安全、溢出、数据结构不变量）→ 跑在代码上的 verifier；
  - 该语言没有可用 verifier → 明说，并用生成的输入测**真代码**，「not a hand model of the function」；
  - 「任何规模都得成立、界不够」的性质 → 可能需要证明；
  - 优先选仓库开发者装得起跑得动的工具，并说明为什么选它。
- **七条好标准**（同文件 :22-29）：忠于代码（模型里的一个不可分步对应代码里一个不可分步，名字来自本仓库）；**能失败**（「A check that you have never seen fail proves nothing」——每个性质都要在故意弄坏的变体上看到失败）；发现保持为发现（代码破性质时带反例上报，「Do not weaken the property or the model until it passes」）；对 scope 诚实（pass 只覆盖模型或界，不是整个系统）；不装工具也能读（性质与危害各一句话，反例是代码语言下的步骤序列）；重跑便宜（一条命令、可复现的版本、短到下次 agent 会真跑）；与代码同步（记录覆盖哪些文件函数、最后一次确认吻合的 commit）。
- **前提与代价**：需要团队装得动、跑得动所选工具（工具选择标准里的硬约束）；模型与 harness 是新维护面——coverage 记录加 sync commit 就是为此付出的记账成本；「能失败」标准要求每个性质至少多跑一次故意弄坏的变体。这些代价换来的是测试到不了的用例类（判断）。
- **生成物**：一个项目本地 skill——下一个 Agent 仅凭它就能判断改动是否触到被验代码、跑检查、区分真 bug 与建模错误、在有意变更时更新验证；coverage 记录与 sync commit 写进技能，sync commit 只在确认验证描述了新代码后才前移（同文件 :33）。
- **交付前自证**：「Follow the generated skill once, as the next agent would, on a scratch change that breaks the property in the real code. It must catch the break... A verify skill that was never run is a draft.」（同文件 :39）——没跑过一次的验证技能是草稿。

## 6. maintain-formal-verification-skill：防止「像证明的过期通过」

- **要解决的问题**：「A formal check proves a property of what it describes. When the code changes and the verification does not, the check can keep passing while it describes code that no longer exists. That pass is the dangerous case, because it looks like a proof.」[7]（`pstack/skills/maintain-formal-verification-skill/SKILL.md:9`）——它管的是绕过验证技能发生的漂移：merge、绕过技能的编辑、多个 commit 积累的漂移。
- **四种结论**（同文件 :15-20）：in sync（无变化且通过）/ updated（验证已跟上新代码且通过）/ **bug**（验证描述着当前代码而代码破了性质——这是关于代码的发现，不是漂移）/ blocked（跑不起来或拉不齐，明说原因）。updated 与 bug 可以同时成立。
- **编辑范围铁律**：只动验证（模型、harness、性质文件、技能本身），运行中不动产品代码；性质在当前代码上失败时不许减弱性质或模型让它通过——上报失败（同文件 :24）。
- **六步流程**（同文件 :28-44）：
  1. 找检查（按功能找，不按名字）；没有验证技能就停，指向 create。
  2. **先原样跑一遍**再改任何东西；此时通过只说明旧描述仍成立，失败可能是漂移也可能是 bug——先不定性。
  3. 逐个读覆盖代码的每次变更（含改名、拆分、移动的代码与新写入受守卫状态的新代码），每处归四类之一：无影响 / 验证不再描述代码（一个不可分步变两步、分支增删、新路径到达受守卫状态）/ 承诺有意变更（须引用证据：doc comment、测试、changelog、commit message）/ 承诺可能已破（bug 候选）。
  4. **从代码更新，不从结果更新**——「Write the update from the code before you rerun, and do not shape it by what makes the check pass」（同文件 :38）；改性质必须有意的承诺变更加证据，写下旧表述、新表述与证据；减界要在报告里说明。
  5. 重跑并判定每个结果。通过：验证可能已丧失失败能力——把新代码弄坏（删掉新加的检查、重排新步骤）确认检查抓得住，然后撤掉破坏。失败：把反例对真代码逐步重放，「If a step cannot happen in the code, the verification is wrong... If every step can happen, it is a bug. Name the commit that introduced it」（同文件 :42）。
  6. 更新验证技能与 sync commit；blocked 的检查不前移 sync commit 并明说；最后按技能跑一遍确认步骤仍可执行。
- **报告纪律**（同文件 :48-58）：明说哪些失败是验证的漂移、哪些是代码的 bug；「改之前通过、改之后失败」的检查要说明旧通过是建立在过期描述上的；验证更新单独成一个 change，不与产品修复混在一起。
- **与 create 的分工**：项目本地技能处理「用技能时发生的变更」，本技能处理「绕过技能发生的变更」[7]。
- **判断**：这个技能补的是形式化验证运维里最阴的一类坑——检查在绿灯，但绿灯证明的是一段已经不存在的代码。四分法（无影响/不再描述/有意变更/可能已破）里最有用的是第三类：承诺有意变更必须引用证据，这一条防止了「顺手放宽性质让检查变绿」的静默放水，与 create 的「findings stay findings」首尾呼应。

## 7. 四条原则在设计阶段的用法

- **exhaust-the-design-space**：触发条件是「no precedent in the codebase」——有先例就先抄先例，没有先例才值得 2-3 个竞争原型；产品手感类决策（取决于 feel 而非 logic）同样适用 [10]。它的便宜版就是 prototype 剧本：一次性草稿放在隔离 scratch 目录、变体挂同一个切换器、观察即测试 [11]。
- **attack-the-premise**：设计语境下，「两个方案都倒在同一道评审意见/同一约束」就是信号——写下一句共同假设（例：「租约必须在 worker 侧管理」），找一个若假设为假结果不同的观察直接检验，再谈第三个方案 [10]。
- **model-the-domain**：设计阶段的具体动作是给每块有状态逻辑选结构：状态机还是布尔组、typed model 还是散参数、registry 还是分支；同时记得原则自带的刹车——形状清晰、局部、不会长的无聊代码不强行抽象 [10]。
- **boundary-discipline**：设计阶段画边界的两问——这份数据此刻正在跨界吗（不是就不加校验）、这能是壳直接调的纯函数吗（能就抽出来）[10]。落到示例服务上：HTTP 载荷在 handler 层 parse 成领域类型，账本规则以纯函数住在 service 之下，Gin 与 GORM 的类型不出现在账本纯函数的签名里。

四条原则在时序上也有分工（判断）：model-the-domain 与 boundary-discipline 是「构图」原则，第一遍设计就要用；exhaust-the-design-space 是「扩图」原则，在构图出现分叉时用；attack-the-premise 是「破图」原则，在扩图失败后用。顺序反了会把成本花在错误的对象上。

## 8. 贯穿示例：把配额冻结与结算画成状态图

示例服务的用量配额按团队先冻结后结算。按第 1 节的顺序走（示例为虚构演示，机制按示例服务设定构造）：

**第一步：定域模型。** 账本条目（`quota_ledger` 行）是核心对象，其状态只取决于「冻结额已被谁处置」，画出状态机而不是给任务表加一组布尔（`is_frozen`、`is_settled`、`is_cancelled` 三布尔要人肉维护一致性——正是 model-the-domain 点名的反指征）。

**第二步：把状态与转移画出来。** 标签按 statechart 的要求用操作者的语言——写「任务成功，按实际用量结算差额」而不是「`UpdateLedgerStatus(SUCCEEDED)`」，写条件就加括注「[持租约]」；20 条箭头以内的预算对这张图绰绰有余，但 `breaks` 类标注（竞态 1 的 Frozen 双出边）在任何压缩下都必须保留。

```mermaid
stateDiagram-v2
    [*] --> Frozen: 任务创建，按预估用量冻结配额
    Frozen --> Settled: 任务成功，按实际用量结算差额 [持租约]
    Frozen --> Released: 任务失败或被取消，解冻余额 [持租约]
    Frozen --> Expired: 租约到期无人续期，冻结滞留
    Expired --> Released: 对账任务回收过期冻结
    Settled --> [*]
    Released --> [*]
```

**第三步：按 statechart 的方法写不变量、找竞态。** 竞态 1 与竞态 3 的不变量写成模型语言大致是下面的形状（示意，非可运行 spec）：

```text
INVARIANT
  LedgerOnceFinal ==      \* 每个冻结条目至多进入一个终态
    \A e \in frozen : ~((e.state = "settled") /\ (e.state = "released"))
  NoDoubleCharge ==       \* 结算与释放互斥
    \A e \in frozen : (e.settledBy =/= NIL) => (e.releasedBy = NIL)
  QuotaBounded ==         \* 未决冻结总额不超过剩余配额
    SumFrozen(team) + PendingFreeze(team) <= Remaining(team)

property
  EventuallyFinal ==      \* 有界性：冻结条目终达终态（配 CONSTRAINT 限步）
    []<>(e.state \in {"settled", "released"})
```

每条竞态对应一条会被打破的 INVARIANT：

| # | 交错场景 | 违反的不变量 | 状态图上的表现 |
| --- | --- | --- | --- |
| 1 | 取消与任务成功并发：释放与结算都从 Frozen 出发且无原子守卫 | 每个冻结条目恰好进入终态一次 | Frozen 出两条边同时可行；guard 是「持租约者才能触发转移」 |
| 2 | worker 在冻结后、结算前崩溃 | 有界性：任何冻结条目在时间 T 内到达终态 | Frozen 可能永远滞留——无出边可达终态即 NoDeadlock 类失败 |
| 3 | 取消一个排队任务：创建时已冻结，但租约从未创建 | 「取消路径处置所有已冻结条目」 | 事件「取消」在排队态没有指向 Released 的边——见 investigation.md 第 4 节，此例的泄漏根源 |
| 4 | 两个任务并发「检查余量再冻结」，check-then-act 非原子 | 团队未决冻结总额不超过剩余配额 | 创建动作间缺少互斥；修法是把冻结写入与唯一约束绑进同一事务 |
| 5 | 结算回调重试投递 | Settled 是吸收态，重复结算非法 | 转移必须从当前状态派生——已 Settled 则重放无害（make-operations-idempotent 的收敛要求） |

**第四步：死锁检查。** 逐状态问「有没有出边、终态可达吗」：Settled 与 Released 是合法终态，配 no-op 动作满足 NoDeadlock；真正要抓的是 Expired——若对账任务不存在，Expired 无出边，图直接指出这条规则会破。这正是 statechart 的设计：「A state with no step out breaks `NoDeadlock`, even when it is a valid end state」要靠显式的终态动作来声明 [4]。

**第五步：竞态 1 的设计空间（穷尽后选型）。** 「结算点放在哪」至少两个形状：A. worker 完成回调内联结算；B. 独立对账进程按账本驱动结算。按 architect 的三条标准比：每个状态一个 owner——B 让 Settled/Released 只有一个写入者；调用方知道最少——A 让取消/成功两条路径都要懂账本规则。B 胜出。两个形状若值得认真验证，就按 arena 摆：同 prompt、3-6 条 rubric、异源评审、逐条评分（判断：本例规模单 Agent 退化版足够）。

**第六步：形式化验证要不要上。** 按第 5 节的标准判：竞态 1 与竞态 3 属于「事件以坏顺序发生」——模型检查器的问题域，TLA+ 是默认；不变量就写上表四条，模型里的一个不可分步对应代码里一个事务。测试够不够由「测试很少到达破坏用例吗」回答：并发交错恰是测试盖不住的类——值得上。若只取其一，最强目标是不变量 1（恰好一次），它破时用户直接看到账。交付时按 create 的纪律说明工具选择理由、界与不覆盖面；只有确实发现了近邻的第二个高价值目标才顺带建议，不为「看起来完整」加目标 [6]。

**第七步：回灌真代码。** 模型跑出的每条反例路径（如「取消在结算提交后落地」的两步序列）在真代码上按步重放为测试或现场复现；走不出来就当模型建错了修模型——顺序不许颠倒 [4]。

**第八步：交付。** 图加文字一起交：状态图（带竞态标注）、四条不变量的代码语言表述、每条竞态的最短触发序列、以及「模型没建什么」（例如：租约续期的墙钟时间被抽象成一个 tick 动作，未建重试退避）。最后这项对应 create-formal-verification-skill 的「honest about scope」——pass 只覆盖模型，不覆盖系统 [6]。

## 9. 设计阶段的检查清单

把第 1-8 节收拢成动手前的自查表（判断，依据为上文各节引用的原文）：

| 检查项 | 依据 |
| --- | --- |
| 核心类型与数据形状写在逻辑之前，访问模式逐条对过 | foundational-thinking |
| 有状态逻辑选定了结构（状态机/typed model/registry），没有需要人工同步的第二布尔 | model-the-domain |
| 并发共享处答过「另一 actor 并发改它会怎样」，答案不是 nothing 的都隔离了 | foundational-thinking 并发问句 |
| 校验只出现在数据跨界处，业务逻辑是纯函数 | boundary-discipline |
| 无先例的决策有 2-3 个被比较的形状与落选理由，不是只有一个方案 | exhaust-the-design-space + architect |
| 候选按先写的 rubric 逐条评分挑出，评审不与候选同源 | arena |
| 两个方案倒在同一约束时，共同假设被写下并被直接检验过 | attack-the-premise |
| 并发逻辑有状态图，每条竞态对应一条不变量，终态可达性核对过 | statechart |
| 形式化验证的目标是「最强且测试盖不住的承诺」，且检查被证明能失败 | create-formal-verification-skill |
| 验证有 coverage 记录与 sync commit，代码改动后有维护路径 | create + maintain |
| 形式化验证跑出的每条反例路径都在真代码上重放过，走不出就修模型 | statechart 回灌条款 |
| 计划（若需要）写在设计定型之后，每节以验证证据收尾 | guide 04 |

顺带一条排序判断：清单从上往下大致就是投入顺序——前四项是零成本的思考纪律，中间三项要多花设计时间，最后三项只有当「做错的代价 × 回头的成本」够高时才值得付。

表里没有出现的两个信号也值得记住：其一，设计说明里写不出第二个形状时不要动手（architect 的门槛）；其二，候选收敛是共识不是浪费——arena 明说收敛时直接采用共识形状、无需嫁接，竞争的成本花在分歧处才回本 [3]。其三，设计不是一次性的：实现开始后同一个 workaround 第二次出现，按 architect 的条款回去重设计，而不是第三遍绕过去。

## 10. 与本技能其他文件的关系

原则逐条拆解见同目录 principles.md（本节引用的四条在那里有小节）；调查类技能与「取消排队任务」示例的前半段见同目录 investigation.md；验证类与评审类的展开见同目录 verification.md、review-and-correction.md（同事丙撰写）；总览与整体评估见 `skills/playbook-ai-coding/references/pstack-methodology.md`。

判断：本节贯穿示例刻意走完全部三步——域模型先行（第一、二步）、竞争选型（第五步）、质疑前提（investigation.md 第 4 节是同一服务上的前提翻案）——因为三步的顺序不可换：没定域模型就穷尽空间，比的是草图；没穷尽空间就质疑前提，质疑的只是第一个想法。

## 未核实

- statechart 的工具链（TLC 安装、Java、Lean `v4.34.1` pin、Pele 渲染器）本文只读其指令文本，未实际运行任何一步；500 状态绘图预算与 100,000 状态重跑封顶均来自源码文本。
- arena 的默认模型档位（`claude-fable-5-2-high` 等）是 Cursor 环境的模型 slug，在其他环境需按可用模型替换；本文未验证这些 slug 的可用性。
- 第 8 节示例是虚构演示：表名、状态与竞态按示例服务设定构造，用于演示方法，不对应任何真实仓库代码。
- 各文件行号只对 pstack commit `a19705b938ad` 有效。

## 来源

- [1] [oss] cursor/plugins 仓库 pstack/ 目录（MIT License，Copyright (c) 2026 Lauren Tan），commit `a19705b938ad`；下述 pstack 路径均相对该目录。
- [2] [oss] `pstack/skills/architect/SKILL.md:9-11`：先 trace 再描两个形状、三条选择标准、arena 升级条件。
- [3] [oss] `pstack/skills/arena/SKILL.md:9-48`：六阶段、prompt 即合同、rubric、异厂商评审、挑选与嫁接标准、synthesis note。
- [4] [oss] `pstack/skills/statechart/SKILL.md`：INVARIANT 写法与不放水条款（:45-47）、view 与标签用语（:53-69）、压缩边界（:71-78）、breaks/mayBreak 与重跑封顶（:82-86,127）、Lean 模式与可靠性铁律（:91-121）、回灌真代码（:138）。
- [5] [oss] `pstack/skills/statechart/references/render.md`：Pele 渲染与配色（本文仅确认其存在与职责，未逐行展开）。
- [6] [oss] `pstack/skills/create-formal-verification-skill/SKILL.md`：测试 vs 形式化验证的边界（:9）、目标选择（:15）、工具选择（:19）、七条好标准（:22-29）、生成技能要求（:33）、交付前自证（:39）。
- [7] [oss] `pstack/skills/maintain-formal-verification-skill/SKILL.md`：危险 pass（:9）、四种结论（:15-20）、编辑范围（:24）、六步流程（:28-44）、报告纪律（:48-58）。
- [8] [oss] `pstack/docs/guide/04-design.md`：architect/arena/interrogate 分工与设计阶梯（:9-17,113-125）、原型代替争论（:67-83）。
- [9] [oss] `pstack/docs/guide/06-verify-and-ship.md:101-126`：create/maintain-formal-verification-skill 与 statechart 的定位；`pstack/docs/guide/01-setup.md:41`：setup 时的 offer 时机。
- [10] [oss] `pstack/skills/principle-foundational-thinking/SKILL.md:9-13`、`principle-model-the-domain/SKILL.md:9-15`、`principle-type-system-discipline/SKILL.md:9-15`、`principle-exhaust-the-design-space/SKILL.md:3,9`、`principle-attack-the-premise/SKILL.md:9-15`、`principle-boundary-discipline/SKILL.md:9-11`：设计阶段相关原则的原文。
- [11] [oss] `pstack/skills/poteto-mode/playbooks/`：`feature.md`（architect 与 arena 调用）、`bug-fix.md`、`perf-issue.md`、`prototype.md`、`refactoring.md` 的调用关系。
- [12] [oss] `pstack/skills/blast-radius/SKILL.md:38`：大改动借 arena 多模型互查。
