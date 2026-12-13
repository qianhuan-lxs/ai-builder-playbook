---
name: playbook-ai-coding
description: 用 AI coding 工具交付全栈项目的驾驭手册，四部分合一：验证地基（静态检查、CI、单元测试，Agent 能自主运行的前提）、交付工作流（AGENTS.md 契约与术语表、项目记忆与代码地图、规格驱动与 OpenSpec、上下文工程、可判定的验证与 evals、评审 AI 生成的代码、文档防漂移）、严谨模式（按任务类型选剧本）、代码瘦身（度量与预算、删除手法、大规模清理、提交纪律）；并收有 pstack（Lauren Tan，土豆姐）方法论的评估与 deepseek-harness 的真实参照。Use whenever the user 要给仓库接入 AI 协作，写或改进 AGENTS.md / CLAUDE.md，建代码地图或项目记忆，动手前写规格或变更提案，给仓库配静态检查、单元测试或 CI，评审 AI 写的代码，维护迭代中的文档，说「严谨模式」「认真做」「用心修」，要修难复现的 bug、排查性能、做只读调查、定多阶段计划、跑过夜任务、接续会话、开 PR，或要清理臃肿代码、给仓库定代码预算、学 pstack 或看成熟仓库怎么治理契约与决策笔记。
---

# AI coding 驾驭手册

写给用 AI coding 工具交付全栈项目的工程师。四部分叠在一起，上面的站在下面的上面：

1. **验证地基**：静态检查、CI、单元测试。Agent 能自己往前走，前提是有一个它自己能跑、结果只有通过或失败的检查。
2. **交付工作流**：给仓库立契约、写规格、管上下文、评审 AI 写的代码、防文档漂移。
3. **严谨模式**：任务做错的代价高时，按任务类型选一套剧本，从头做到有证据。
4. **代码瘦身**：度量、删除、守护，把 AI 堆出来的代码减回去。

每篇参考文件都带出处（`路径:行号` 加 commit，或一手文档）；判断性内容以「判断：」开头。

## 先判断走哪条路

| 你面对的情况 | 走法 | 读哪篇 |
| --- | --- | --- |
| 仓库没有能一键跑通的 lint、测试或 CI，AI 说「做完了」你没法核对 | 先补地基 | 下文「地基」 |
| 仓库还没有给 AI 的约定，或 AI 总违反同样的规矩 | 接入：写 `AGENTS.md` | `references/workflow/agents-md-guide.md`，配合 `assets/AGENTS.template.md` |
| 同一个词前后指代不同东西；AI 每次从零摸索代码；做过的决定被反复重提 | 术语表、代码地图 | `references/workflow/project-memory-and-code-map.md` |
| 文案、样式、小修 | 直接改，跑一遍验证，记 CHANGELOG | — |
| 单个功能，不跨模块 | 轻量交付循环：一页规格（目标 / 非目标 / 验收）+ 任务清单 | `references/workflow/spec-driven-development.md` |
| 跨模块、改数据、改对外合同 | 完整交付循环 + ADR + 增量规格 | 下文「一个完整的交付循环」 |
| AI 一上来就写代码、做偏了；规格和计划散落 | 先写规格 | `references/workflow/spec-driven-development.md`、`references/workflow/openspec-patterns.md` |
| 上下文不够用，AI 读了一堆无关文件 | 上下文工程 | `references/workflow/context-engineering.md` |
| AI 说做完了但拿不出证据；推送之后 CI 才红 | 验证纪律 | `references/workflow/verification-discipline.md` |
| 代码能跑但不对味；想找 AI 生成代码的典型问题 | 评审 | `references/workflow/reviewing-ai-code.md` |
| 拿不准一段代码该不该抽象、该不该引入某个模式 | 设计原则判断框架 | `references/rigor/design-principles.md`；设计过重要删时读 `references/slimming/over-engineering.md` |
| 文档和代码对不上 | 文档维护 | `references/workflow/docs-maintenance.md` |
| 难复现的 Bug、性能、只读调查、重构、开 PR、过夜长跑 | 严谨模式：先选剧本 | 下文「严谨模式」 |
| 代码越来越臃肿，或想立预算、做一轮清理 | 瘦身：量 → 定位 → 排序 → 动手 → 守住 → 组织 | 下文「代码瘦身」 |
| 对象是别人的仓库（拆解、选型对比） | 项目拆解与调研技能 `skills/playbook-project-research/SKILL.md` | — |

判断：流程的重量与「做错的代价 × 回头的成本」成正比。数据、计费、权限、对外合同属于做错代价最高的一类，值得最重的流程；一行小修改走全流程是浪费。

## 地基：先有能跑出通过或失败的检查

Agent 的自我纠错全靠判定：它改完代码，要有一个它自己能跑、结果只有通过或失败的东西告诉它对没对——测试文件、构建的退出码、linter，或一张和设计稿并排的截图。没有这层，「让 AI 自己做完」只是一句愿望。地基分三层，缺哪层补哪层：

| 层 | 是什么 | 现在在哪讲 |
| --- | --- | --- |
| 静态检查 | 类型检查、lint、格式化。规则能被机器查，就不要只写在文档里靠 AI 自觉 | `references/workflow/agents-md-guide.md`「每条规则的三种归宿」；`references/workflow/reviewing-ai-code.md` 第四节（把评审规则变成 linter 或守护测试） |
| 单元测试 | 说真话的测试、红绿循环、防跳过与防变脆；可判定的验收先于实现 | `references/foundation/unit-testing.md`；验收怎么写见 `references/workflow/verification-discipline.md` |
| CI 与钩子 | 本地镜像 CI、推送前验证、守护钩子、预算棘轮 | `references/workflow/verification-discipline.md`「推送前验证」；`references/slimming/guards-and-simplification.md`；`references/slimming/measure-and-budgets.md` 第四、五节 |

判断：规则反复被违反时，往上挪一层——写进提示、变成检查、变成钩子或 CI 门禁，一级比一级不靠自觉。

## 一个完整的交付循环

1. **接入（一次性）**：写 `AGENTS.md`（边界、依赖方向、数据与错误合同、验证命令、交付清单）、术语表、代码地图，加一个本地能跑的验证脚本。模板在 `assets/`，写法见 `references/workflow/agents-md-guide.md` 与 `references/workflow/project-memory-and-code-map.md`。
2. **接到需求，先写规格**：目标、非目标、交互面、约束、验收标准、开放问题。验收要写成能变成断言的句子（`references/workflow/spec-driven-development.md` 第 3–4 节、`references/workflow/verification-discipline.md`）。
3. **人确认问题与边界**，再往下走。这一步省不得：后面所有工作都建立在「问题理解对了」上。
4. **拆任务**：按依赖排序，每组任务自带测试与文档任务。
5. **实现**：小步进行，遵守 `AGENTS.md` 的验证纪律；上下文按需加载（`references/workflow/context-engineering.md`）。
6. **验证**：本地镜像 CI 的口径跑一遍，如实列出没覆盖的部分。
7. **评审**：人审清单加机器可检查项（`references/workflow/reviewing-ai-code.md`）；重复性任务再考虑上 evals（`references/workflow/evals.md`）。
8. **收尾**：更新代码地图；有架构级决策就写 ADR；待用户确认的行为进待验收清单；更新 CHANGELOG。有规格库时，把本次的增量规格合并回当前规格。

## 严谨模式

方法提炼自开源技能库 pstack（`cursor/plugins` @ `a19705b938ad`，MIT，作者 Lauren Tan），全部用自己的话重写；出处与逐套拆解见 `references/rigor/playbooks.md`。要不要用这套方法、它与规格驱动的取舍对比，见 `references/workflow/pstack-methodology.md` 第 9 节。

**用**：任务的成败可被检查，但做错代价高或回头成本大——难复现 Bug、性能问题、行为不变的重构、跨阶段计划、无人值守长跑、接管别人的在途工作、把 PR 推到可合并、给技能或提示改动做盲测。

**不用**：一行小修与文案改动（直接改，跑一遍验证即可）；纯知识问答与外部项目调研（查 `skills/playbook-project-research/SKILL.md`）；给仓库建立长期协作约定、写规格、建代码地图（走上面的交付循环）。

说法到剧本的对应：「修一个复现不出来的 bug」→ Bug fix；「认真做 / 严谨点」→ 按下面的决策表对号；「我要睡了，明早要看结果」→ Autonomous run（单任务）或 Autopilot-stack（多 PR 不合并）；「接着上次的继续」→ Session pickup；「帮我开个 PR」「把这个 PR 弄到能合」→ Opening a PR / Babysit；「先查清楚是怎么回事，别改代码」→ Investigation 或两类取证。

### 六步骨架

每套剧本都是这六步的领域特化，执行中跑丢了回到这里对表。注意「拥有什么结果」与「验收标准是什么」是两件事：前者由剧本声明，后者由派活方在任务简报里一次定死，执行中不得自行加码或放宽。每步的完整做法见 `references/rigor/playbooks.md` 第 1 节。

| 步 | 做什么 | 完成判据 |
| --- | --- | --- |
| 1. 声明所有权与边界 | 一句话写清这个任务对什么结果负责、什么不做 | 停机点（什么停下来问人）已写明 |
| 2. 固定事实基础 | 动手前先钉住现状：复现用例、基线测量、行为契约测试或既有决策轨迹 | 没有这个工件，下一步不许开始 |
| 3. 假设驱动收敛 | 候选假设逐个用运行时证据排除，一次只改一件事 | 存活的是机制，不是猜测 |
| 4. 小步实施 | 工作切成小单元，每个单元以一个能过的检查收尾 | 失败单元整体回滚，无「可能有帮助」的搭车改动 |
| 5. 在真实表面上证明 | 验证发生在用户真正经过的表面 | 「结果不确定」或错误表面不算通过，编译通过不是证据 |
| 6. 固定收尾 | 汇报按剧本规定的证据清单给全；代码任务以开 PR 收尾 | 每个论断带证据或标注 measured / inferred / guess |

六步跑完，汇报要让人不重跑任何东西就能回答三个问题：改了什么、怎么知道它是对的、什么还没被证明。两个任务的完整走法见 `references/rigor/playbooks.md` 第 11 节。

### 两条硬规则

- **原则名是路由指令**：剧本正文里嵌着原则名（如「先减后加」指向 subtract-before-you-add），含义是「该步开工前先读对应原则条目再继续」，不是修辞。各步对应哪条原则见 `references/rigor/playbooks.md` 各剧本的步骤标注；逐条拆解见 `references/rigor/principles.md`。
- **否定式约束不许在执行中丢掉**：每套剧本明令禁止的事（Babysit 永不 rebase 也不代行合并、Visual parity 不许改基线、Multi-phase plan 不许实现、Pause safely 只在用户明说时触发、Session pickup 不重做已完成的工作）是剧本的骨架而非细节。

### 选剧本决策表

| 任务类型 | 剧本 | 必做的验证 | 读哪篇 |
| --- | --- | --- | --- |
| 只读问题：「怎么工作」「为什么这样建」「我们确定吗」 | Investigation | 无代码改动；结论可回溯到代码位置 | `references/rigor/playbooks.md` 第 3 节 |
| 活进程症状（泄漏、空转、卡顿） | Runtime forensics | 抓真实工件并证明机制，不交付修复 | 同上 |
| 已有的 profiling 捕获要归因 | Trace forensics | 归因到源码符号；无配对捕获时明说只是假设 | 同上 |
| 难复现或偶发的 Bug | Bug fix | 原始复现脚本失败→通过，同一表面验证 | 第 4 节 |
| 一次可测量的慢 | Perf issue | 基线与改后 trace、差值、工件路径 | 同上 |
| 对同一指标持续压到目标值 | Hillclimb | 冻结台架 + 停止谓词 + 决策日志，一改一测一留档 | 同上 |
| 新增或改变行为 | Feature | 数据形状先行；吞吐检查点四项；真实表面验证 | 第 5 节 |
| 行为不变的结构变更（重构） | Refactoring | 契约钉子保持绿 + 新旧输出等价证明 | 同上 |
| 用草图定夺一个设计分叉 | Prototype | 观察型验证；产物是决定不是可上线代码 | 同上 |
| 两套 UI 实现要像素级一致 | Visual parity | 基线台架 + 图像差分为零，基线不可改 | 同上 |
| 写或改一个技能/提示 | Authoring a skill + Eval | 结构校验；行为影响要盲测 | 第 6 节 |
| 开一个新 PR | Opening a PR | 正文六节齐全，验证节有真实输出 | 第 7 节 |
| 推进已有 PR 到可合并（冲突、评审线、CI） | Babysit | 机器人评论逐条裁处；永不代行合并 | 同上 |
| 落地一条已验证的 PR 栈 | Shipping | 未写代码的验证者逐 PR 出裁决；patch-id 复核 | 同上 |
| 单任务无人值守推进 | Autonomous run | 可检查的退出谓词 + 每轮决策日志 | 第 8 节 |
| 一批独立 PR 过夜跑到合并（或不合并） | Autopilot-full / Autopilot-stack | 独立裁决 + 会签；不合并版停在已验证 | 同上 |
| 跨阶段或成栈 PR 的规划 | Multi-phase plan | 每个单元/活体/性能三个验证框；不实现 | 同上 |
| 接管或恢复在途工作 | Session pickup | 读轨迹不重做；继承论断在真实工件上复核 | 第 9 节 |
| 干净地挂起在途工作 | Pause safely | `wip:` 提交 + resume note 落盘 | 同上 |
| 清理本地 worktree 与分支 | Worktree cleanup | 脚本建议 ≠ 许可；不可逆处停下问人 | 同上 |

没有剧本能套的大型工作：借用 figure-it-out 的做法现场设计流程——先写可证伪的完成谓词，再设计阶段，跑同一循环，留审计轨迹（`references/rigor/playbooks.md` 第 8 节）。如果只记三件事：先造复现或基线再动手；一次只改一件事、失败整体回滚；汇报带能复查的证据指针。

### 使用纪律

- **先对齐目标再动手**：第一轮先复述目标与达成它的最小改动。误读在复述里纠正最便宜。
- **每步可验证**：接任务时就要一个能过能挂的完成判据；「优化一下」「做个几小时」不是判据，时长不能当退出条件。
- **证据留痕**：长任务逐轮记决策日志（假设、改动、前后测量、去留）；汇报里的数字带基线与限制因素；证据日志落盘成文件，报告里只放指针。
- **什么时候停下来问人**：只有不可逆动作（部署、删数据、强推共享分支、对外发消息）、实验定不了的产品取舍、真死胡同。「我们确定吗」类问题给带理由的真实判断，前提错了要顶回去。
- **能自己跑的检查不抛给人**：永远不要让用户替你跑一条你自己能跑的命令。
- **验收不可加码也不可放宽**：标准以任务简报声明的为准；发现检查过不了，如实报「结果不确定」，不改检查凑通过。
- **剧本之间交接工件，不交接半成品**：诊断类剧本交接给修复类剧本的是诊断、复现与基线，不是顺手改了一半的代码。

## 代码瘦身

只管「减法」：度量与预算、删除与合并的手法、大规模清理的组织、成果的守护。过度设计的识别与停止线见 `references/slimming/over-engineering.md`；「该不该抽象、该不该引入模式」的判断框架见 `references/rigor/design-principles.md`；确认要引入模式后，各模式族在真实项目里的落地方案在设计模式技能 `skills/playbook-design-patterns/SKILL.md`。

**何时用**：文件越来越长；重复代码在扩散，或工具报出一批没人用的导出、依赖；间接层在变厚（透传包装、只有一个实现的接口）；AI 生成的代码能跑但臃肿；想给仓库定代码预算并放进 lint 与 CI；要组织跨模块的大规模清理。

**何时不用**：问题本质是「该不该用某个抽象」——先过 `references/rigor/design-principles.md` 的判断框架，再回来看要不要删（`references/slimming/over-engineering.md`）；AI 生成代码能不能合入的评审（走上面的评审流程）；某个语言内部怎么写才地道（前后端技能的编码规范）；仓库整体推翻重来。

### 工作流：量 → 定位 → 排序 → 动手 → 守住 → 组织

1. **量**：给全库做体检——规模分布、复杂度、重复、死代码、耦合、热点、依赖——得到基线数字与预算起点。指标、工具与命令见 `references/slimming/measure-and-budgets.md`。
2. **定位**：把「臃肿」翻译成具体症状，症状到手法的映射见 `references/slimming/slimming-playbook.md`；AI 生成代码的臃肿模式清单在同篇第五节。
3. **排序**：按变更热点 × 混乱度排批次，稳定区不动。见 `references/slimming/large-scale-cleanup.md`。
4. **动手**：按手法逐条减，一个提交一个意图，每步跑全量验证；每个手法带「何时不该用」。单点小清理到这一步就完成了。
5. **守住**：预算写进 lint 与 CI（棘轮只降不升），提交纪律固化成习惯。见 `references/slimming/measure-and-budgets.md`、`references/slimming/guards-and-simplification.md`、`references/slimming/commit-discipline.md`。
6. **组织**：跨多个模块、多个 PR 的清理写清理章程、切批次、与功能开发错峰。见 `references/slimming/large-scale-cleanup.md`。

### 核心立场

1. **不量不删**：先拿到基线数字；预算从现状分位数出发，不从理想数字出发。
2. **先守住，再收紧**：棘轮基线只许降不许升，先拦住新增，再消化存量。
3. **减法优先**：先删后改，先内联再谈抽象；重复比错误的抽象便宜。
4. **删除要带证据**：每条删除都回答「谁证明没人用」「删错了怎么回来」。
5. **收益要制度化**：成果写进 lint 配置、CI 预算和提交纪律；写不进去的，几周后涨回去。

常见误用（拿瘦身当重构、先加层再慢慢删、用行数汇报成果、全库大扫除、预算一步到位）见 `references/slimming/large-scale-cleanup.md` 第八节。

## 核心论点与证据来源

这份手册的证据来自四个公开项目，各有偏重：

- **open-ai-canvas**（MIT）：一份单一契约 `AGENTS.md`、带反例的术语表、轻量 ADR、功能到入口的代码地图、可判定的验证纪律、把规则变成测试的 CI 守卫。
- **OpenSpec**（MIT）：规格的组织与工具化——增量规格（ADDED / MODIFIED / REMOVED）、机器可校验的格式、由命令驱动的生命周期。
- **pstack**（Lauren Tan，MIT）：一位重度实践者的工作方法——按任务类型选剧本，剧本调用原则与专项技能，验证优先，把纠错固化进结构。她不认同先写计划（README 原话是「最好的规格就是代码」），这是与本手册规格驱动主张唯一的实质分歧，取舍见 `references/workflow/pstack-methodology.md` 第 9 节。
- **deepseek-harness**（MIT）：把契约、决策笔记和仓库内技能做到工业强度的真实样本——契约自身受字数预算和门禁治理，上千篇带生命周期的决策笔记，「每条可脚本化的规则都要配门禁」是成文规则。

四者互相印证的一条主线：规则要可检查，验收要可判定，证据要留痕。

## 分工原则

- **工具做确定性的事**：脚手架、格式校验、机械合并、归档移动、检查脚本。
- **Agent 做判断性的事**：写提案和规格、划定行为边界、拆任务。
- **人做两处签核**：提案时确认问题与边界；合并前确认结果。

这条原则来自 OpenSpec 的实践，落地设计见 `references/workflow/openspec-patterns.md` 第 11 节。

## 如果只做三件事

判断：对多数小团队，以下三件事的投入产出比最高，其余可以后补。

1. **一个能一键跑通的检查**：lint、测试、构建，一条命令出通过或失败。它是其余一切的前提。
2. **一份短而硬的 `AGENTS.md`**：写清边界、依赖方向和验证命令；规则尽量能被机器检查。
3. **一张代码地图**：功能到入口文件，随变更更新——它比任何注释都更能让 AI 快速找对地方。

## 与相邻技能的分工

| 技能 | 分工 | 何时去那边 |
| --- | --- | --- |
| `skills/playbook-project-research/SKILL.md` | 拆解外部项目、竞品与技术方案调研 | 对象是别人的仓库而非本仓库任务 |
| `skills/playbook-design-patterns/SKILL.md` | 真实项目的模式落地方案：每个模式族一篇卡片（注册表与扩展点、策略与分发、管道与中间件、状态机、事件与观察者、分层与模块边界等），代码原样摘录 | 已确认要引入模式、要落地时；并发协作与系统边界（分层、领域建模、跨服务一致性）的结构问题 |
| `skills/playbook-frontend-react/SKILL.md`、`skills/playbook-backend-engineering/SKILL.md` | 前端的编码规范与测试做法；后端的流程主干（分层、API 合同、建表清单、Go） | 语言内部怎么写才地道；后端任务该按什么顺序做决定 |
| `skills/playbook-classic-solutions/SKILL.md`、`skills/playbook-data-modeling/SKILL.md` | 经典技术方案与行业数据建模两个知识库 | 要落地一个后端经典方案（缓存、锁、限流、索引、事务），或要看某类业务在成熟项目里的表 |

判断：设计原则（该不该抽象、该不该引入模式、过度设计的解药）在这个技能，见 `references/rigor/design-principles.md` 与 `references/slimming/over-engineering.md`；设计模式技能只放从真实项目提取的工业级落地方案，不放「何时用、何时别用」的论证。

## 参考文件

### 验证地基

| 文件 | 何时读 |
| --- | --- |
| `references/foundation/unit-testing.md` | 让 Agent 给有分支的领域逻辑补测试；评审 AI 写的测试；给仓库立测试门禁；被问「你的测试到底测了什么」 |

### 交付工作流

| 文件 | 何时读 |
| --- | --- |
| `references/workflow/agents-md-guide.md` | 从零写 `AGENTS.md`，或检查现有约定为什么不管用 |
| `references/workflow/project-memory-and-code-map.md` | 设计项目记忆的分层；建代码地图；查文档新鲜度 |
| `references/workflow/spec-driven-development.md` | 动手前写规格；Spec Kit 与 superpowers 的对照；判断该不该上重流程 |
| `references/workflow/openspec-patterns.md` | 想学 OpenSpec 的增量规格、校验、命令与 schema；要设计自己的 spec 工作流 |
| `references/workflow/context-engineering.md` | 上下文不够用；设计技能与参考文件的分层 |
| `references/workflow/verification-discipline.md` | 写可判定的验收；定 Bug 排查流程；做推送前验证；把验证结果如实写进交付说明 |
| `references/workflow/evals.md` | 重复性任务需要稳定质量；决定要不要投入做 evals |
| `references/workflow/reviewing-ai-code.md` | 评审 AI 生成的代码；把评审规则变成 linter 或守护测试 |
| `references/workflow/refactoring-and-anti-bloat.md` | 渐进重构；重构的触发时机（五种工作流）；清理重复与死代码；决定何时停下功能开发还债 |
| `references/workflow/docs-maintenance.md` | 哪些改动必须同步哪些文档；每类文档的单一事实来源放哪；防死链 |
| `references/workflow/ai-coding-sources.md` | 查一手资料：Agent Skills 规范、上下文工程、harness engineering、evals 等 |
| `references/workflow/agent-notes-and-skills.md` | 为契约、决策笔记或技能体系找真实仓库参照：deepseek-harness 怎样治理契约自身、决策笔记的生命周期、22 个仓库内技能的组织 |
| `references/workflow/pstack-methodology.md` | 总览 `pstack` 的方法论并做评估：入口与路由怎么工作、多模型与并行的风险、怎么为自己的项目选用 |
| `assets/AGENTS.template.md` | 新建或重写仓库约定 |
| `assets/CONTEXT.template.md` | 建术语表 |
| `assets/CODE_MAP.template.md` | 建代码地图 |
| `assets/ADR.template.md` | 记录一次架构决策 |

### 严谨模式

| 文件 | 何时读 |
| --- | --- |
| `references/rigor/playbooks.md` | 选定剧本后、执行前通读对应小节；先读第 1 节共同骨架与第 2 节衔接表 |
| `references/rigor/principles.md` | 剧本步骤要求先读某条原则时；或需要用原则名中途纠偏时 |
| `references/rigor/investigation.md` | 只读调查类剧本要更细的做法：六个调查技能各自怎么用、怎样只读地查到有证据的答案 |
| `references/rigor/design-and-state.md` | Feature / Refactoring 剧本要定数据形状、状态机与领域建模时 |
| `references/rigor/verification.md` | 写完成判据、搭验证台架、核测量数字时；按本篇生成并维护「验证技能 + 功能地图」 |
| `references/rigor/review-and-correction.md` | 评审 diff、裁处评审意见、纠正反复出现的错误；把模糊说法问成准确需求 |
| `references/rigor/memory-and-orchestration.md` | 过夜长跑、队列编排、接续会话与安全暂停的细节；搭「会话结束沉淀、定期审计修剪」的记忆循环 |
| `references/rigor/design-principles.md` | 写新模块前判断该不该抽象、该不该引入模式；评审里有人提议「用一个工厂/策略」时；判断组合 vs 继承、接口 vs 抽象类与 SOLID 取舍时 |

### 代码瘦身

| 文件 | 何时读 |
| --- | --- |
| `references/slimming/measure-and-budgets.md` | 动手前量现状、定预算；给指标挑工具与命令；把预算落进 lint 配置与 CI 棘轮 |
| `references/slimming/slimming-playbook.md` | 已定位到症状，要手法、三语言做法、验证方式与「何时不该用」；AI 生成代码的臃肿模式 |
| `references/slimming/large-scale-cleanup.md` | 清理跨多个模块或多个 PR：划范围、分批、与功能并行、趋势展示；常见错误 |
| `references/slimming/commit-discipline.md` | 从一个高水准仓库的提交历史学维护纪律：拆提交节奏、净删除提交的写法 |
| `references/slimming/guards-and-simplification.md` | 写仓库守护脚本，或看「找简化点」的日常做法 |
| `references/slimming/over-engineering.md` | 怀疑设计过重、在为将来设计；评审里判断必要复杂度还是臆想复杂度；要给抽象数量定停止线 |
