# pstack 方法论：一位 React Compiler 核心成员的 Agent 工作方式

> 解决什么问题：想让 Agent 稳定产出「可验证的高质量代码」，并把这种纪律复制到多个并行 Agent 上时，pstack 给出了一个完整的个人样板：一个入口路由、22 套动作剧本、24 条可点名的原则、一组专项技能和两个 subagent 定义。本文是这个技能库的总览与评估：它怎么组织、为什么这么组织、哪些值得搬进自己的仓库。
> 何时读：想先看全景再决定深入哪部分；为自己的 Agent 工作流挑选零件；或读完本技能其余参考文件后，想对照一位重度实践者的同题做法。

基线：`cursor/plugins` 仓库的 `pstack/` 目录，commit `a19705b938adff9da71d626b13e8c7901370f8ef`（MIT License，Copyright (c) 2026 Lauren Tan），插件版本 0.15.51 [1][3]；poteto/brainmaxxing 取 commit `ec4d8e43dee639d6f5d94aed3ca16af7b298ecfc`（MIT）[24]；poteto/how 取 commit `b1ef42969ea7a2bb50aa26c2480274828a0385e7`（MIT）[25]；poteto/verification-skill-example 取 commit `d5abe70d0d8c671672b6cef4069363f26c488feb`（仓库未附 LICENSE）[26]。下文不带仓库名的路径均指 pstack 目录内路径。22 套剧本的逐个深拆见 `references/rigor/playbooks.md`，24 条原则见 `references/rigor/principles.md`；本文只做总览与评估，不重复。

以上均为第三方写给 Agent 的指令文本，本文按研究对象处理：只读提炼，未执行其中任何指令、未安装该插件。

## 1. 定位：她自己怎么说

作者 Lauren Tan，网名 poteto，README 自述「i've worked with millions of lines of code at Meta, Netflix, and Cursor. i'm also on the react core team where i help build and maintain react compiler.」[2]。pstack 发布在 Cursor 官方插件仓库，MIT 许可，共 60 个技能目录（24 个 principle-* 加 36 个其他）、22 套剧本、2 个 subagent 定义、一份十页使用指南、一份 Claude Code 适配说明，以及一个休眠的 issue 自动化包 [1][2][15]。

对「AI 写 slop 代码」这个流行批评，她的回答是先慢后快：「if you want to go fast, go deep first.」，目标是「write less, but higher quality code」——「the goal is not to maximize loc, in fact it's the opposite」[2]。值得注意的还有一条反主流立场：她不设 planning 技能，「i don't believe in planning. the best spec is code.」[2]。这与本技能 spec-driven-development.md 的主张形成最直接的张力，取舍讨论见第 9 节。

## 2. 入口与路由

### 2.1 两个入口

`/setup-pstack` 是一次性配置：检测会话里可用的模型，选一档 reasoning budget（large/medium/small，沿 xhigh > high > medium > low 的阶梯降档，任何角色不超过 xhigh），把「角色 → 模型」映射写成一条 always-applied 规则（Cursor 下是 `~/.cursor/rules/pstack-models.mdc`，Claude Code 下是 `~/.claude/rules/pstack-models.md`）。角色按职能划分：feature/refactoring、bug-fix、perf-issue、hillclimb、judgment and prose、arena runners、arena cross-judge pool、swarm workers、interrogate reviewers [4][15]。收尾时若项目没有验证手段，它会各 offer 一次生成项目验证技能和形式化验证技能——验证基础设施被放在配置层，不是可选项 [4]。

`/poteto-mode` 是日常入口，声明了 `disable-model-invocation: true`，只能由人显式调用 [5]。它做四件事：读请求并匹配一套剧本，把剧本步骤逐字复制进 todo；按步骤路由其余技能（跨函数边界走 architect、扇出走 swarm、方案对决走 arena、争议设计走 interrogate、行文走 unslop）；给每个子代理的 kickoff 第一行固定为「先读 worker.md」；回复里点名本次塑造了哪些决策的原则 [5]。worker.md 是给被委派 Agent 的 operator 契约，核心三句：「The bar in your kickoff is the whole bar」——验收标准由派活方一次给定，子代理不得加码；「Stop only for a deploy, deleted data, a force-push to a shared branch, or a message to someone outside the run」——可逆的先做，只在这四种不可逆动作前停；PR 必须开 ready 而非 draft，body 不超过 40 行、固定六个小节 [6]。子代理统一用 poteto-agent 包装（先读完整 poteto-mode 再干活，换成通用 agent 会「skip that read and drift」），默认后台运行、给文件指针不塞上下文、每个新任务换全新 subagent [5][7]。

自主性的措辞也值得抄：「No is an acceptable answer……candor over sycophancy」——被征求意见时说真判断，附和不是默认值；对可执行检查的态度是「Never hand the human a check you could run」[5]。跨工具适配也做了工程化：docs/harness/claude-code.md 把每个 Cursor 专属字段映射到 Claude Code 的等价物（只读子代理、云环境、模型档位各有对应行），映射不到的步骤要求一行声明跳过，而不是静默变通 [15]。

### 2.2 22 套剧本

剧本是动作型路由：按任务动词切，不按现象切 [2][8]。

| 剧本 | 用途一句话 |
| --- | --- |
| investigation | 只读问题：X 怎么工作、为什么这么建；产出带引用的解释或建议 |
| bug-fix | 先复现再修：二分假设排除根因，失败测试先进 git 历史 |
| perf-issue | 基线 trace → 按性能七诀从最便宜的改起 → 前后数字必须过核对 |
| hillclimb | 对一个指标做单变量假设循环：一次测量，保留或整体回退 |
| runtime-forensics | 对活进程取信号（CPU/heap/CDP），产出诊断不改码 |
| trace-forensics | 对已捕获的 profiling 产物做查询式归因 |
| feature | 新行为：先定数据形状，再带着明确 scope 委派实现 |
| refactoring | 保行为改结构：pin 行为合同 → 先减后塑 → 等价性证明 |
| prototype | 一次性草稿，只为便宜地敲定一个设计或经验分叉 |
| visual-parity | 像素级等价：冻结基线 + 图像 diff，非零即失败 |
| authoring-a-skill | 写或改 SKILL.md |
| eval | 盲评一次技能或 prompt 改动对 Agent 行为的影响 |
| babysit | 把 PR 或 stack 推到 merge-ready：冲突、评审线程、CI |
| shipping | 每个 PR 独立验证后，自底向上只落连续验证过的那一段 |
| autonomous-run | 先把完成写成可检查谓词，然后不停跑到 done |
| autopilot-full | 每个 PR 一个 owner，swarm（未写码者）验证过才准合并 |
| autopilot-stack | 同上但不合并：留下已验证 PR 等人审再落 |
| session-pickup | 读前任的决策日志接手，不重做已完成的工作 |
| pause-safely | 干净暂停：wip 提交 + 冷启动可恢复的说明 |
| multi-phase-plan | 跨阶段或多 PR 的工作：产出计划文件，不实现 |
| worktree-cleanup | 回收合并或废弃的 worktree 与 iOS 模拟器磁盘，安全门控 |
| opening-a-pr | 其他每套剧本的收尾：小而有序的提交 + 简报式 PR body |

深拆见 `references/rigor/playbooks.md`。两套最见方法论的是 bug-fix 和 refactoring：前者要求「Be scientific. Every shipped line traces to runtime evidence」，证据推翻假设时「revert what it motivated」，回复必须「Paste failing-then-passing repro output verbatim」[9]；后者先写特征测试 pin 住行为合同，删除先行，结构改完用等价性检查证明行为未变，判据是「reduced reader load」，降不了读者负担就回退 [9]。

## 3. 24 条原则

原则是独立的最小技能（一技能一条），poteto-mode 把索引内联在正文里、要求被引用时读全文；名字本身被设计成中途纠偏的口令 [2][13]。

| 原则 | 一句话规则 |
| --- | --- |
| laziness-protocol | 偏向删除和能解决问题的最小改动 |
| foundational-thinking | 先把核心类型与数据结构选对，逻辑自然变 obvious |
| redesign-from-first-principles | 并入新需求时按「它从一开始就是基础假设」重新设计 |
| attack-the-premise | 两个共用同一前提的修法都失败时，先直接检验前提 |
| subtract-before-you-add | 先移除死重再建，为观察到的用法设计而非臆测的边界 |
| minimize-reader-load | 数一数问答之间的层和读者脑中的隐藏状态，塌掉一层一态 |
| outcome-oriented-execution | 有阶段边界的重写直奔目标架构，不留过渡兼容层 |
| experience-first | 实现便利与用户爽感冲突时选爽感，三个打磨的胜过十个毛坯 |
| exhaust-the-design-space | 没有先例的决策做 2-3 个竞争原型并排比 |
| build-the-lever | 非琐碎的活先造做它或证明它的工具，工具是评审者能重跑的产物 |
| model-the-domain | 把领域编进结构（状态机/类型/注册表）而不是散落的条件分支 |
| boundary-discipline | 校验和错误处理集中在系统边界，内部信任类型、逻辑保持纯函数 |
| type-system-discipline | 让非法状态不可表示，语义原语 branding，外部数据边界解析 |
| make-operations-idempotent | 任何状态变更操作收敛到同一终态，无论之前跑到哪 |
| migrate-callers-then-delete-legacy-apis | 迁移调用方与删除旧 API 同一波完成，不留兼容层 |
| separate-before-serializing-shared-state | 并发写同一目标先消除共享，确属不变量再结构化串行 |
| prove-it-works | 对照真实产物验证（跑功能、读实际值、看 diff），代理证据不算数 |
| fix-root-causes | 症状追溯回系统第一次出错处修；守卫只在被处理状态合法时算修复 |
| sequence-verifiable-units | 工作切成各自以可检查状态收尾的小单元，绿了才前进 |
| test-behavior-not-implementation | 断言用户可观察的行为；弄坏行为必挂、只改内部必过才算好测试 |
| explain-the-number | 采信一个数字前找到它的限制因素，排除量到了别的东西 |
| guard-the-context-window | 大批量路由给子代理，主线程留摘要不留原始载荷 |
| never-block-on-the-human | 可逆的工作先做后报，只有不可逆动作才等确认 |
| encode-lessons-in-structure | 教训优先编码为 lint、元数据、运行时检查或脚本，而非更多文字 |

三条最关键（判断）：

- **prove-it-works** 是全库的元技能：几乎所有剧本的验证步骤都引用它。原文要求代理证据（文件时间戳、自报告、「it compiles」）一概不算数，且「When a check fails, suspect the observation method before the system」——先怀疑量具再怀疑系统 [13]。它把 verification-discipline.md 的「跑过≠对」压缩成了一句 Agent 每次收尾都要执行的命令。
- **subtract-before-you-add** 给出了顺序语义：「Cut before you polish」，删到最少再投资质量；「design for observed usage, not speculative edge cases」；「When a reference has no novel content, delete it rather than leaving a stub」[13]。它是反臃肿的准入规则，也是 refactoring 剧本第 4 步的显式指令。
- **encode-lessons-in-structure** 带着一条锋利的推论：「If the fix is structural, only use the structural fix. The instruction is the symptom」[13]。整套 pstack 的自我维护（correct、reflect、no-prose）都建立在这条上：规则被违反两次，升级为检查，而不是重申一遍文字。

## 4. 其余技能：分组一段话

调查组：how 派只读子代理产出架构讲解（个人仓库版会把复杂问题拆 2-4 个角度并行探索再综合）[16][25]；why 回答「为什么这样建」，只从 commit 与 PR 讨论取证，自己的推断必须标注 [16]；teach 把 how + why 织成一份按读者节奏展开的讲解，图一张张叠加而不是一张全画 [16]；recall 在开工前从聊天历史与共享记录（issue、错误追踪）重建上下文，子代理扇出挖掘、主线程只留五条胶囊，且只读本工作区的记录 [16]；blast-radius 的立场是「A blast-radius writeup that sounds right is worthless」，给证据分五级（「You said so. Worthless on its own.」到「You reproduced it in the running app.」），并要求找到整个改动安全所系的「one fact」后写脚本跑真代码证明它 [16]。设计组：architect 动笔前描两个形状挑一个 [17]；arena 是六阶段的方法对决——同题 N 候选并行、异厂商评审、逐条评分挑底稿再手工嫁接落选者的亮点 [17]；statechart 把 TLA+ 模型或 Lean 4 证明画成 mermaid，标注每条被打破的规则并给出最短反例路径 [17]。评审与写作组：interrogate 派四个异构对手攻一个 diff，finding 只有复现命令跑出来才算数，「No findings is a valid result」[17]；no-comments 派只报告不写码的 Comment Sicko 清算注释（保留白名单极短，存疑即杀）[22][7]；no-prose 把可执行的条款换成类型、lint、测试，幸存散文还要过盲测消融 [22]；unslop 是编号的 AI 腔模式表（禁空洞 -ing 尾缀、禁「not just X but Y」、冒号不得当连接符等）；technical-writing 叠 Diátaxis、Google 开发者风格、STE 与 Global English 四层 [22]。验证组：create-verification-skill 与 maintain-verification-skill 负责项目验证面（见第 5 节）[18]；create/maintain-formal-verification-skill 用模型检查器或证明工具覆盖测试到不了的路径，铁律是「A check that you have never seen fail proves nothing」——必须先在故意弄坏的变体上看到它失败 [19]；tdd 只在测试路径便宜时先写失败测试，「Prefer no new test over a bad test」[20]；swarm 把验证或扫描切片扇出、聚合一份报告 [17]；show-me-your-work 维护 append-only 的 decision.tsv 决策日志（一行一决策、证据是指针不是散文），收尾前换厂商子代理审计日志与 transcript，回复末尾必须带 reviewed-by 的 Attention 节 [20]。纠错与沉淀组：correct 把同类错误两次定为一类，按「架构 → 类型/lint/CI → 测试 → 文档」的顺序在能生效的最高层修，并维护「规则 ↔ 执法者」配对表 [21]；automate-me 挖掘 transcript 起草你自己的 -mode 技能 [21]；reflect 在会话结束时把教训路由成对既有技能的编辑，先展示提案等批准 [21]。减法类技能（no-comments、no-prose、unslop 及 subtract-before-you-add）只作如上概述，用在本仓库代码上的展开见 `references/slimming/slimming-playbook.md`。旁支技能各管一段硬风险：benchmark-checklist 用七个问题审任何一个待采信的数字（限制因素是什么、两侧是否都按生产方式调优、结果是否违反物理上限、工作是否真的发生在计时区间内）；figure-it-out 在没有现成剧本时现场设计一套带验证门与决策日志的流程，把「怎么 rigor」本身变成待评审的产物；in-your-own-words 强制开工前复述目标，防的是理解错题 [23]。

## 5. 项目验证技能长什么样

poteto/verification-skill-example 是一份重度虚构化的真实形态样本：项目内技能 `.cursor/skills/verify-atlas/`（启动、doctor、驱动、取证、清理五节）加 references/features/ 下约 30 个功能文件 [26]。每个功能文件固定回答四个问题——Sub-features（有什么）、How to get to it（用户怎么到达）、Driving it with harness（怎么用驱动器开出每个入口）、Gotchas（这里什么通常在说谎）[26][18]。证据类型圈定为：截图、DOM 断言、剪贴板、网络记录、reload 往返；必须记录动作与最终可观察状态，mock 只有在生产边界之后才算数，走不到的路径要写明被什么挡住而不是跳过 [26]。不用 wiki 的理由写得很直白：「A wiki is great for humans. Agents pay for every token they reread.」——技能加功能地图是 scoped（只开一个文件）、actionable（四问同构）、sweepable（README 顺序就是全量回归清单）、maintained as code（漂移随 UI 改动同一个 PR 修）[26]。生成侧配套一条自证纪律：生成器必须按自己写的说明完整跑一遍（启动、doctor、驱动一个功能、取证、清理后确认证据还在），没执行过的生成物是草稿不是交付物 [18]。guide 把这套东西定位为基础设施而非一次性产物：验证技能应当提交，让全团队与全部 Agent 用同一种方式驱动应用；Agent 反复手写点击脚本时，升级为小型控制 CLI（少而可组合的命令、破坏性命令带 --dry-run、机器可读输出）；maintain 循环建议至少每天一次，最好挂在调度自动化上让没人需要记得它 [14][18]。

## 6. 记忆循环：brainmaxxing

brainmaxxing 是 pstack 原则的前身形态：「Stupid simple persistent memory for Claude Code」——一个 Obsidian 兼容的 markdown vault，Agent 开工时读、学到东西时写 [24]。六技能两个 hooks：reflect 在会话末或被纠正后扫描对话提炼教训，且先问「能否编码为 lint/脚本/检查」，能就不写笔记直接结构化 [24]；ruminate 偶尔深挖历史会话，找 reflect 漏掉的纠正与偏好 [24]；meditate 审计修剪 vault，收录门槛是 high-signal、high-frequency、high-impact 三者居一，「A lean, precise brain outperforms a comprehensive but bloated one」[24]；plan 只产出分阶段计划，review 按原则逐条评审代码与计划 [24]。两个 hooks 只做管道活：会话启动时把 brain 索引注入上下文、vault 文件变化时重建索引，学习循环本身由技能承担 [24]。起始内容是 16 条工程原则，与 pstack 的 24 条高度同源：cost-aware-delegation 没有进入 pstack，serialize-shared-state-mutations 在 pstack 更名为 separate-before-serializing-shared-state [13][24]。判断：这条家谱说明她的原则库是先在个人记忆层里长出来、再提升为可分发技能的——沉淀先行、分发在后。

## 7. 多模型与并行

README 的口号是「pstack gives you fearless parallelism」，紧接着给出前提：「when you can go deep on one agent and trust it to write good, verifiable code, you can truly parallelize with confidence」[2]。多模型不是噱头而是机制：arena 的评审永远来自与父会话不同厂商的模型（Fable 算 Claude 家）[17]；how 的 Critique 模式先讲解、再让三个不同模型的批评家独立读同一份讲解，主 Agent 以 lead 身份把发现分拣为 Act on / Consider / Noted / Dismissed [25]；show-me-your-work 在交回前必须换厂商子代理审计整个决策日志 [20]；autopilot-full 的合并授权规则是「Only a verdict from an agent that did not write the code counts」[10]；poteto-mode 把它概括成一句：「A second opinion is the same prompt on another vendor's model.」[5]。

判断：这套并行的可信度建立在三个前提上，缺一个就退化为并行生产未验证工作。

- **验证基础设施先行**：项目验证技能是 setup-pstack 的主动 offer [4]；shipping 剧本只认「按用户方式真跑过」的 live PASS，绿色 CI 与机器人好评都明确不算 verdict [11]。
- **可回滚**：并行各占独立 worktree [17]；hillclimb 一次一提交、败即整体回退 [12]；babysit 永不 rebase 或 force-push，冲突报给分支主人 [11]；自动合并只准对自己分支用 `--force-with-lease` [10]。
- **成本可控**：每个面板席位、每个 swarm worker 都是真实 token，setup-pstack 用预算档位把推理努力整体降档兜底 [4]。

风险在于评审者与被评者一样会错：eval 剧本用预注册、盲评与字数偏好检查防评审侧偏差，甚至要求读每个候选的原始 transcript，确认控制组没碰过变体文件 [12]。过夜自治的护栏是可检查的完成谓词（guide 的原话「a duration is not a finish condition」）、逃生舱（真死胡同要停下来写原因）与早晨的日志审计 [10][14]。

## 8. 怎么为自己的项目选用

| 她的做法 | 本仓库对应或相邻 | 建议 |
| --- | --- | --- |
| poteto-mode 的动作型剧本路由 | SKILL.md 的「先判断你卡在哪一步」表（现象型） | 改造后借：路由思想一致；按任务动词补一列入口，单 Agent 也能用 |
| principle-* 一技能一条、名字当口令 | agents-md-guide.md 的条款式规则 | 直接借：把最常被违反的条款提升为可点名的短条目 |
| 项目验证技能 + 四问功能地图 | verification-discipline.md 的验收分层 | 改造后借：把四问结构并入 assets/CODE_MAP.template.md 的功能条目 |
| correct 的「规则 ↔ 执法者」配对表 | reviewing-ai-code.md 第 4 节机器可检查项 | 直接借：给现有规则清单补一列「由什么强制」 |
| worker.md 的 operator 契约（不可逆清单、PR 体例） | assets/AGENTS.template.md | 直接借：不可逆动作清单与 PR 六节体例可原样搬 |
| show-me-your-work 的 decision.tsv | spec-driven-development.md 的 tasks/进度文件 | 改造后借：无人值守任务加一行式决策日志，不必全量引入 |
| arena / interrogate / swarm 多模型评审 | reviewing-ai-code.md 的三层组合 | 暂缓：有跨厂商 API 预算且验证面可信后再上 |
| no-prose 的盲测消融 | context-engineering.md 的「规则文件当论文写」 | 暂不借：先做可执行化与字节盘点，消融留給重复改坏的场景 |

最小采用路径（判断）：第一步给仓库立验证面（脚本或项目验证技能，证明不了行为的其余一切免谈）；第二步只带三套剧本的骨架——bug-fix（先复现后修、失败测试先进历史）、refactoring（pin 合同、先减后塑）、opening-a-pr（六节简报体）；第三步把三条原则写进 AGENTS.md——prove-it-works、subtract-before-you-add、encode-lessons-in-structure。arena、swarm、autopilot 与形式化验证等有并行预算和可信验证面后再加，顺序反过来就是先买产线后买原料。

## 9. 与本技能已有内容的关系

- verification-discipline.md：pstack 全面印证其「跑过≠对」与三态句式；更进一步的是要求复现输出原文粘贴进回复 [9]，以及 blast-radius 的五级证据阶梯——那是「证据类型怎么选」一节的动作版 [16]。
- reviewing-ai-code.md：该文的判断「LLM 自审不可靠」在 pstack 里被机制化为换厂商评审（cross-judge、interrogate 只收复现过的 finding）[17]；与「确定性门禁打底」互补而非冲突。
- refactoring-and-anti-bloat.md：refactoring 剧本与其几乎逐条同构——特征测试 pin、先减后塑、迁完即删、等价性对拍 [9]，互为独立印证。
- context-engineering.md：guard-the-context-window（bulk 归子代理、主线程留摘要）与「给文件指针不塞上下文」直接印证其第 3 节 [5][13]；no-prose 的盲测消融是「规则文件当论文写」的极端解法，成本高、按需取用 [22]。
- evals.md：eval 剧本的预注册、盲评、pass^k、字数偏好检查与该文第 2、5 节同源 [12]；差别在用途——pstack 用 eval 决定技能与 prompt 改动的 promote/trim/reject，评测对象是 Agent 配置本身。
- 唯一实质分歧是规格：spec-driven-development.md 主张动手前写规格，pstack 的作者明确不信 planning、以代码和原型代替规格 [2]。判断：两者针对不同失败模式——规格防「做偏」，原型防「想错」；小分叉用原型、跨模块与对外合同仍值得先写一页规格，参考 openspec-patterns.md 第 11 节的轻重划分。

## 总评（判断）

pstack 的可迁移内核是三件事的互相咬合：验证面先于并行、教训升级为结构、决策留痕可审计；多模型面板、过夜 autopilot 与形式化验证都是这三件事有了地基之后的加购项。最不适合照搬的是它的成本模型——评审面板、swarm 与过夜循环默认烧高频 subagent token，个人项目应从 setup-pstack 的预算阶梯反向起步。最值得抄的也不是任何单个技能，而是命名纪律：原则、剧本、技能全部可点名，中途纠偏从「你忘了那条规矩」变成说一个词。

## 未核实

- 流传的效率数字（每天上百次提交、每月几千个 PR、回滚率、验证占 token 比例）：pstack 快照全文（README、guide、剧本、plugin.json）没有任何此类数字，无法从一手来源核实，本文不引用。
- Y Combinator 访谈《The Rise of AI Coworkers》（页面 `https://www.ycombinator.com/library/n0-the-rise-of-ai-coworkers`）：页面存在，但抓取仅返回标题、无文字稿，未引用其内容。
- 她的峰会演讲《All Code Is Slop (Except Mine)》仅有 YouTube 链接（`https://www.youtube.com/watch?v=O_zcc6Xl12g`），本机无法访问，未引用。
- 任务调研清单中提到的 writing-for-agents 技能：在该 commit 的 pstack 里不存在（60 个技能目录与 README 技能表逐个核对过），可能是旧名或另一仓库的技能。
- automations/benny/ 自动化包只按 README 与 guide 的描述引用定位，其模板与技能文件未逐字深读。

## 来源

- [1] [oss] cursor/plugins 仓库 `pstack/` 目录（MIT License，Copyright (c) 2026 Lauren Tan），commit `a19705b938adff9da71d626b13e8c7901370f8ef`；下述 pstack 来源路径均相对该目录，行号从略（以 commit 为准）。
- [2] [oss] pstack README.md：作者自述、目的、22 剧本与 24 原则总表、并行与多模型定位、无 planning 技能一节。
- [3] [oss] pstack plugin.json：版本 0.15.51、author Lauren Tan、license MIT。
- [4] [oss] pstack skills/setup-pstack/SKILL.md：角色→模型映射、预算阶梯、验证技能 offer。
- [5] [oss] pstack skills/poteto-mode/SKILL.md：Non-negotiables、原则索引、Autonomy、Subagents、回复规范。
- [6] [oss] pstack skills/poteto-mode/worker.md：operator 契约、不可逆清单、PR 体例。
- [7] [oss] pstack agents/poteto-agent.md 与 agents/comment-sicko.md。
- [8] [oss] pstack skills/poteto-mode/playbooks/ 全部 22 个文件（investigation 至 worktree-cleanup），逐个核对数量与内容。
- [9] [oss] pstack skills/poteto-mode/playbooks/bug-fix.md 与 refactoring.md。
- [10] [oss] pstack skills/poteto-mode/playbooks/autonomous-run.md、autopilot-full.md、autopilot-stack.md。
- [11] [oss] pstack skills/poteto-mode/playbooks/shipping.md、babysit.md、opening-a-pr.md、session-pickup.md、pause-safely.md。
- [12] [oss] pstack skills/poteto-mode/playbooks/eval.md、prototype.md、hillclimb.md、perf-issue.md。
- [13] [oss] pstack skills/principle-*/SKILL.md 全部 24 个目录，逐个核对数量并读全文。
- [14] [oss] pstack docs/guide/README.md、docs/guide/06-verify-and-ship.md、docs/guide/07-overnight.md。
- [15] [oss] pstack docs/harness/claude-code.md 与 skills/poteto-help/SKILL.md。
- [16] [oss] pstack skills/how/SKILL.md、why、teach、recall、blast-radius 各 SKILL.md。
- [17] [oss] pstack skills/architect/SKILL.md、arena、swarm、interrogate、statechart 各 SKILL.md。
- [18] [oss] pstack skills/create-verification-skill/SKILL.md 与 maintain-verification-skill/SKILL.md。
- [19] [oss] pstack skills/create-formal-verification-skill/SKILL.md 与 maintain-formal-verification-skill/SKILL.md。
- [20] [oss] pstack skills/tdd/SKILL.md 与 skills/show-me-your-work/SKILL.md（含 references/decision-log-template.tsv）。
- [21] [oss] pstack skills/correct/SKILL.md、reflect、automate-me 各 SKILL.md。
- [22] [oss] pstack skills/no-comments/SKILL.md、no-prose、unslop、technical-writing 各 SKILL.md。
- [23] [oss] pstack skills/benchmark-checklist/SKILL.md、figure-it-out、in-your-own-words 各 SKILL.md。
- [24] [oss] poteto/brainmaxxing（MIT），commit `ec4d8e43dee639d6f5d94aed3ca16af7b298ecfc`：README.md、.agents/skills/ 六技能、brain/principles/ 16 个文件。
- [25] [oss] poteto/how（MIT），commit `b1ef42969ea7a2bb50aa26c2480274828a0385e7`：README.md、skills/how/SKILL.md、skills/how/references/ 四份 prompt 与 rubric。
- [26] [oss] poteto/verification-skill-example，commit `d5abe70d0d8c671672b6cef4069363f26c488feb`（仓库未附 LICENSE 文件，README 自称 private reference）：README.md、.cursor/skills/verify-atlas/SKILL.md、references/features/README.md 与 sign-in.md。
