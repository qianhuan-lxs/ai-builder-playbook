# pstack 的调查类技能：只读地弄清「怎么工作」与「为什么这样建」

> 解决什么问题：接到一个陌生代码里的疑问——X 怎么工作、当初为什么这么建、这次改动会波及什么——时，怎样只读地查到有证据的答案，而不是边猜边改。
> 何时读：要调查一个 bug 或行为的根因、接手别人（或自己上周）没做完的工作、评估一个小改动的风险面，或在设计自己的调查流程时想对照一套现成做法。

研究对象是公开技能库 pstack（cursor/plugins 仓库的 `pstack/` 目录，MIT License，Copyright (c) 2026 Lauren Tan），基线 commit `a19705b938ad` [1]，下文 `pstack/` 路径与行号对该 commit 有效。这些文件是写给 Agent 的指令文本，本文按第三方研究对象处理：只读提炼、未执行其中任何指令。

## 1. 只读调查的共同纪律

pstack 的调查入口是 poteto-mode 的 investigation 剧本，它先立规矩再动手 [8]：

- **只读是身份，不只是限制。**
  「Investigation requests are read-only. They produce a cited explanation or a recommendation, not a code change」；吞吐检查点固定一行「n/a, read-only investigation」，明确这一步不产码。
- **产出有固定形状。**
  解释类按五节输出：Overview / Key Concepts / How It Works / Where Things Live / Gotchas；选择题输出带 tradeoffs 表的建议 [8]。
- **产出过文风门。**
  剧本最后一步是「Apply the **unslop** skill to the reply」[8]——调查结论也是要被人读的文字，AI 腔按同一套减法规则处理（unslop 技能的细节归 `skills/playbook-code-slimming/`）。
- **调查不越界成设计。**
  「No PR, no babysit, no `architect` unless the investigation precedes a code change. If it does, hand back to the user and re-route to Bug fix or Feature」[8]——发现要修，就作为新任务交接，不在调查会话里顺手改。
- **证据与猜测分离。**
  官方指南给的示范问法是「give me what we know, what data you used, and your best hypotheses. don't change any code yet」——最后一句触发只读剧本，中间一句逼 Agent 把证据和猜测分开摆 [9]。
- **「are we sure?」要给真判断。**
  剧本要求这类问题附上带理由的真实判断，前提错了就把前提推回去 [8]。

六个技能之间不是并列而是互补：how 与 why 自称 companion——「`how` tells you what the code does. `why` tells you why it's shaped that way. Blast radius tells you what it breaks somewhere else」[6]；teach 是前两者的编排层；recall 服务调查开始前的状态装载；figure-it-out 管流程本身的缺席。理解一条链路用 how+why，续作一段工作先 recall，评估改动用 blast-radius，全都套不上时才轮到 figure-it-out。

在 pstack 的路由里，这六个技能各有明确位置：how、why、teach、recall 是官方指南「理解代码」一页的四个入口——「`/how` explains what the code does now. `/why` digs up the reasons it's shaped that way. `/teach` blends both into one explanation. `/recall` rebuilds your own recent context on a topic」[9]；blast-radius 挂在 verify-and-ship 一页，服务评审；figure-it-out 是 poteto-mode 的剧本兜底路由。选型按问题类型定：

| 你手里的问题 | 用哪个 | 一句话理由 |
| --- | --- | --- |
| 这段代码现在怎么工作 | how | 面向新人的心智模型讲解 |
| 当初为什么这样建 | why | 从 commits 与 PR 讨论作答，不从代码猜 |
| 我要真的理解它，不只是摘要 | teach | how + why 编织成讲解，逐图叠加 |
| 我上周（或前任 Agent）做到哪了 | recall | 自己的历史 + 共享记录，状态标签化 |
| 这个小改动会打破什么 | blast-radius | 找 one fact 并跑码证明 |
| 没有任何现成剧本合适 | figure-it-out | 先设计剧本，再执行 |

## 2. 六个调查技能逐个拆

### 2.1 how：行为层 walkthrough

- **目的**：回答「how does X work」、改动前的 subsystem walkthrough、归属与分层问题（这该放哪、哪个包拥有它、这是不是正确的层）[2]。
- **步骤**：
  1. 范围不明时先声明自己的理解再探索——「If the scope is ambiguous, state your interpretation and explore. The user can redirect」[2]（`pstack/skills/how/SKILL.md:11`）。
  2. 派一个只读子代理一次性探索并解释。brief 的核心是写给「a senior engineer unfamiliar with this area」的架构讲解，读完能建立心智模型并「confidently」开始在此工作（同文件 :17）。
  3. 主线程对子代理产出只做轻度编辑，「Do not substantially rewrite it」（同文件 :21）。
- **产出物**：一份面向「即将在此工作的资深工程师」的心智模型讲解——运行时流程、关键类型、非显然的部分——不是文件清单式的流水账。
- **适用与不适用**：适合「我要在改它之前先懂它」；它不回答动机问题（那是 why 的地盘），也不给修改建议——只读身份在先（判断）。
- **被哪些剧本调用**：作为独立命令直接用；investigation 剧本自己 trace 代码而不按名调用它（只按名调 why）[8]；官方指南把它列为理解代码的四个入口之一 [9]。
- **判断**：how 的两个设计点值得单独学——brief 面向「还没懂但即将动手的人」而不是面向提问者自己，这让产出天然可复用；「声明理解后即走」把澄清成本从阻塞变成事后纠正，是 never-block-on-the-human 原则在调查场景的落法。

### 2.2 why：动机层考古

- **目的**：「为什么这样建、为什么当初选 Y」、设计动机、回归、postmortem、数据阈值的来历 [3]。
- **步骤**：整个技能只有九行，核心一句：「Answer from the record, not the code: read the commits and PR discussions that introduced the target and each later change, and other sources if the trail is thin」[3]（`pstack/skills/why/SKILL.md:9`）。展开成动作就是三步：
  1. 找到引入目标及其后每次变更的 commits 与 PR 讨论；
  2. 线索太薄再扩到其他来源（issue、文档、邮件列表——原文只说「other sources」，没有限定）；
  3. 作答时引用作者写下的原话，自己的推断标注为推断，记录答不了的问题明说。
- **三条配套纪律**：引用作者写下的原话；自己的推断必须标为推断；说出记录答不了什么。
- **产出物**：带引用的裁定。「nobody wrote down why」本身就是答案，不是调查失败 [9]。
- **被哪些剧本调用**：investigation 剧本对动机类问题显式路由走 why [8]；bug-fix 剧本第 2 步用它给候选假设补回归史——「Seed them with a trace of the affected subsystem and the **why** skill for regression history」[8]。
- **判断**：why 与本仓库 teardown-method.md 第 5 节的 git 考古是同一件事的两个表述，但它多出两条可迁移的纪律——推断必须显式标注、答不了要明说。这两条把「考古失败」也变成有效产出，能防止 Agent 用脑补填补记录空白。

### 2.3 teach：把 how 与 why 织成一份讲解

- **目的**：「真的理解」而非「拿到摘要」，服务「teach me this」「help me really understand X」「explain this change to me」。
- **步骤**：
  1. 自己先读代码定方位，然后真调用 how 与 why——「Those are real skill invocations that do their own digging」，不重做它们的工作 [4]（`pstack/skills/teach/SKILL.md:11`）。子系统两个都跑，小改动跑一个可能就够。
  2. 决定听众该带走的几件事：从「为什么问」（要改它、在评审它、在 debug 它、初次接触）和「已经知道什么」读出来，不靠考问；把深度放在对方的问题所在。
  3. 先给一两句的最小完整答案，然后停住，按请求加深，「Never a wall of text」。
  4. 图一张张叠加：三块以上运动部件不用一张全画的大图，「Draw a short series instead, where each diagram redraws the last and adds a single part」；mermaid 适合流与结构，空间概念（布局、前后对比）用图像生成画白板风 [4]（同文件 :17）。
- **关键纪律**：措辞可自由改写，唯独「Keep `why`'s confidence language intact (its hedges are findings, not style)」[4]（同文件 :11）——hedge 是调查结论的一部分，不是文体。另有反表演条款：不测验、不喊「注意这里是重点」、不打印「TL;DR」类框架标签。
- **产出物**：讲解本身。「**Reply:** the explanation itself, never a report about what you did or delivered」[4]（同文件 :21）。一次性运行（没有真人在场）时，干净交付，把「可以再深入」的邀请放到末尾。
- **被哪些剧本调用**：不经剧本，是理解阶段的独立入口。官方指南的示范「/teach me how this PR changes retries. convince me it fixes the cause and not the symptom」把讲解变成可检验的论证；teach 也作用于 Agent 自己的设计选择（「teach me why you implemented it this way and not with a queue」）[9]。
- **判断**：teach 的价值不在讲解技巧而在调用结构——它是把两个只读技能（how、why）编排成一次交付的薄层，且唯一不许改写的是上游的 hedge。指南那句评语值得记：「Teaching helps the agent as much as you. An agent that has to explain its work must read the code and back each claim with evidence.」[9]——「讲一遍」本身就是质量机制。

### 2.4 recall：重建自己的工作上下文

- **目的**：开工或续作前，从自己的聊天历史和共享记录重建「现状简报」，服务「catch me up」「where did I leave off」「what have I been working on」。
- **两条记录**：自己的 chat 记录（做了什么、决定了什么）与共享记录（用户反复报的症状、上过又回滚的修复、还在报错的线上错误）。后者散落在源码控制、issue tracker、chat 频道、长文档、错误追踪里——「A feature with a long bug tail keeps most of its story there, so don't reconstruct it from your transcripts alone」[5]（`pstack/skills/recall/SKILL.md:13`）。
- **步骤**：
  1. 先分类路由：续一个具体会话是 session-pickup 剧本不是 recall；把习惯沉淀成技能是 automate-me；委托人已给全状态胶囊（路径、分支、改动）就直接用、不挖 [5]（同文件 :17）。
  2. 锁范围：时间窗（「recent」默认近 7 天）、主题、workspace，向委托人复述；绝不静默把「all」缩成「recent N」；绝不读其他项目的 transcripts（同文件 :18）。
  3. 扇出并行子代理挖 chat 历史：按真实修改时间排序（`ls -t`）不按 UUID 名、先 grep 主题再只读命中会话的命中区段、跳过子代理与评测会话、同 schema 交回且每条引用 chat UUID；一两个会话就不扇出直接搜。原始 transcript 留在子代理里，主线程只要 findings（同文件 :19）。
  4. 只要主题点名了某个 feature、文件、子系统、区域或 bug，就**默认**扫共享记录——「This is the default, not a judgment call」「Null results are findings」；每个来源一个调查子代理，问「现状如何、试过什么没站住、用户还在报什么」（同文件 :20）。
  5. 对活状态核对：挖出的 PR、分支、票用 git 与 gh 验证；答案取决于 Agent 实际做过什么时，读完整 transcript 而非裁剪副本（同文件 :21）。
- **产出物**：固定合同的简报 [5]（同文件 :26-31）：
  - Capsule：至多 5 条，这项工作是什么、整体到哪了。
  - Threads：每行一个状态标签——`[merged #N]`、`[open PR #N]`、`[in flight <branch>]`、`[verified, uncommitted]`、`[reverted #N]`、`[planned, not started]`；没有标签的线程视为未完成。
  - Problems：至多 5 个反复出现的，必须包含用户还在报的症状和上过又回滚的修复——「so the next attempt starts where the last one failed」。
  - Next move：单条最有效的下一步，具体。
  - 篇幅超屏时「cut detail before you cut threads」：砍细节不砍线程。
- **被哪些剧本调用**：独立入口。指南建议在续作旧话题时先 recall 再交付新输入；「resume one specific chat」归 session-pickup 剧本，不归它 [9]。
- **判断**：recall 是六个技能里唯一调查「自己」的：它承认 Agent 的历史会话是证据源，并且共享记录（issue、回滚的修复、还在报的错）比自己记的更诚实。状态标签合同是它最可迁移的部分——把「我大概做完了」翻译成 `[verified, uncommitted]`，续作者就不需要重挖。

### 2.5 blast-radius：改动影响面

- **目的**：「小改动上线前会打破别处的什么」，用于不信任的小 diff 评审。
- **立场**：「Listing the callers is not the job. The agent can grep those in a second. The job is the breakage grep won't show you.」[6]（`pstack/skills/blast-radius/SKILL.md:13`）；以及「A blast-radius writeup that sounds right is worthless」——听起来对的分析无论真假都显得有说服力，所以结论所系的一两个事实必须跑代码证明（同文件 :17）。
- **步骤**：
  1. 读改动：diff、新增改删的符号、行为现在有何不同——包括 diff 没写明的部分；拉 PR 与其 commits。
  2. 找「the one fact it's safe because of」——「Most changes that look risky are safe because of a single fact... Spend your time here, not on a long list of maybes」（同文件 :34）。
  3. 到 grep 停止处去查：所调库的源码与 pinned 版本及本地补丁、microtask 与 teardown 时机、API 返回的 JSON、数据库列、wire format、读同一字节的另一种语言、feature flag、三跳下游（同文件 :35）。
  4. 每个风险给真实概率与真实代价；确认的风险与查过排除的风险分开列——「a search that finds nothing is still an answer」，绝不编造 caller 或 API（同文件 :36）。
  5. 写脚本或测试跑真代码，证明那个事实，贴出结果（同文件 :37）。
  6. 大而宽的改动改跑 arena：多模型问同一个问题再合并答案，「Different models catch different real bugs」（同文件 :38）。
- **确信度阶梯**（同文件 :23-27，从弱到强）：
  1. 你说了——「Worthless on its own」。
  2. 你指到行——真实的 `file:line` 或库自身源码。
  3. 你走查了坏情形到不了。
  4. 你跑了——调真代码、失败会响的脚本或测试；通常是「one small script that imports the same library the app ships and calls the exact function you're worried about」（同文件 :29）。
  5. 你在运行的应用里复现了。
- **产出物**：固定五节 [6]（同文件 :40-46）：What it does / The one fact（附证明，证不了就写 unproven）/ Risks（怎么破、`file:line`、概率与代价、怎么再查）/ Cleared（查过什么、为什么没事）/ Before you merge（能抓住真 bug 的最便宜手段，含写好的脚本）。
- **适用与不适用**：适合「改动小、牵连未知、又不值得开完整评审」的场景；它不是完整的安全审计——one-fact 法刻意收窄，确认的风险之外还有长尾，长尾归常规测试与评审管（判断）。
- **被哪些剧本调用**：独立入口；官方指南放在 verify-and-ship 一节——「For a small diff you don't fully trust」[9]。
- **判断**：blast-radius 的立场句应整体抄走：「写出来的影响面分析本身也要被怀疑」。五级阶梯给「核实」这个词一个刻度，one-fact 法把无限枚举压成单点证明——两者合起来，是「评估影响面」从散文变成工程的分界线。

### 2.6 figure-it-out：没有剧本时设计剧本

- **目的**：大迁移、有野心的多部分改动、人离开后回来看的工作——当 22 个剧本没有一个合适时，先设计一个。「The deliverable before any code is the workflow itself: a sequence of phases that scales rigor to the task, runs the scientific method, and leaves a decision trail a human can audit after stepping away」[7]（`pstack/skills/figure-it-out/SKILL.md:9`）。
- **步骤**：五阶段。
  - A Frame：完成定义写成可证伪谓词（prove-it-works 原则）；scope 量化（粗略单元与工作量加已暴露的阻塞）；定 rigor level——「biased high. One-way doors and high blast radius get more. Reversible low-stakes steps get less. Rigor is gates and artifacts, not "try harder"」（同文件 :21）。可逆工作继续推进（never-block-on-the-human），但多小时的长跑值得一次 checkpoint。
  - B 设计工作流：拆成原子、可独立落地的单元；风险最大的未知排最前；验证 harness 建在工作之前且基线取自改前状态——「so the check reads as "old value vs new value"」（同文件 :29）；单向门设计决策跑 architect（内含 arena），机械工作跳过；决定扇出——只在 seam 处并行、每个 worker 独立 worktree；把阶段清单写下来，那就是人审的对象。
  - C 假设循环：每单元一次实验——假设、最小变更、对谓词测真实产物、有进展就保留否则回退；「Verify by inspecting the artifact, never a self-report」；委派出去的活配 judge，worker 绕过门禁就重置并加固合同；verdict 三值 VERIFIED / NOT VERIFIED / INCONCLUSIVE，「Inconclusive is not a pass. Don't hide a negative」（同文件 :40-42）。
  - D 审计轨迹：用 show-me-your-work 记决策日志，「The trail plus the diff is what lets the human come back and trust the work」（同文件 :46）。
  - E 验证交回：对 Phase A 谓词在真实产品上整体验证；反复出现的纠正编码为 gate、lint、检查或脚本（encode-lessons-in-structure）。
- **产出物**：设计的剧本本身、rigor level 与理由、决策日志路径、对谓词已验证的部分、仍开放的部分 [7]。
- **被哪些剧本调用**：poteto-mode 的兜底路由——「Large, cross-cutting, or unattended work, or a task no playbook fits, routes to the **figure-it-out** skill」[8]；refactoring 剧本把大型结构性工作显式让给它 [8]。
- **判断**：figure-it-out 把「怎么保持严谨」本身变成可评审的产物——rigor level 是一个要给理由的参数（门禁与产物，不是「多加把劲」），阶段清单是人审的对象。这解决了「流程重量与任务不匹配」的老问题：重的不是流程，是任务值多少门禁。它名义上不属于「只读调查」，但它的 Phase A/B 全是调查动作（定量 scope、建 harness、拍基线），所以归入本文；它与本文其余技能的关系是「其余技能回答问题，它回答『该用什么流程回答』」。

## 3. 提炼：一套通用的「只读调查」流程

从六个技能可以抽出一个与具体技能无关的调查骨架（判断，各步的原文依据见第 2 节对应小节）：

1. **先分问题层。** 行为问题（怎么工作、现在发生了什么）读代码与执行痕迹；动机问题（为什么这样建）只读记录——commits、PR 讨论、issue。「怎么」与「为什么」混在一句里问，是最常见的低效根源。
   报障人的措辞往往自带一层框架（本节第 4 步的例子），分层的另一个作用就是把这层框架剥掉。
2. **范围不明，声明后即走。** 写下自己对范围的解读然后开始，让委托人事后纠正；不要停下来等澄清。
   声明要放在交付开头，让人第一眼就能发现「你答的不是我问的」。
3. **三栏分离证据。** 交付里分开摆：读到的事实（每条带 `路径:行号`）、自己的推断（标 inferred）、记录答不了的部分。hedge 是结论的一部分，删掉它就是篡改结论。
4. **追历史用工具不用猜。** `git log -S '<符号>'` 找引入点、`git log -L` 看函数演进、`git show --stat` 看一次提交的波及面；线索薄是常态，「没人写下为什么」也是发现。
   注意 tarball 快照与浅克隆没有历史，考古前先确认克隆方式完整。
5. **影响面收拢到 one fact。** 找到整个安全性所系的单个承重事实，把它证明到阶梯第 4 级（脚本跑真代码）；grep 查不到的通道（序列化格式、另一种语言、下游消费方、feature flag）单独过一遍。
   证明脚本本身要进交付——「Before you merge」一节的常客就是它，评审者重跑一次等于复核了整个分析。
6. **历史结论对活状态再验。** 挖出来的 PR、分支、票，用 git/gh 对当前状态核对；「做过」不等于「还在」，状态标签比记忆可靠。
7. **上下文卫生。** 大批量阅读扇出给子代理，主线程只收 findings；共享记录的空结果也是发现，要写进结论。

两点落地提醒（判断）：其一，第 1 步的分层的产出要显式——开头一句话声明「本次回答的是行为层/动机层」，委托人才能发现你答错了层；其二，第 5 步的阶梯不必每次跑到第 5 级，跑到「便宜能到的最深处」并在交付里声明停在哪一级即可——这保留了成本理性，也保留了诚实。

## 4. 贯穿示例：取消排队任务后，租约为什么没被释放

示例服务是「AI 写作工作台」后端（Go + Gin + GORM + PostgreSQL，按团队多租户）：AI 生成任务异步执行，状态机为排队/运行/成功/失败/取消，带租约；配额按团队先冻结后结算。用户报障：取消一个排队中的任务后，它的租约没有被释放。以下走一遍第 3 节的流程（示例为本仓库虚构，机制按示例服务设定构造，用于演示流程）：

1. **分问题层。** 现象句「租约没有释放」预设了「取消时存在租约」——先当作行为问题追链路，动机问题留到后面。
2. **how 式追踪。** 取消链路：`POST /tasks/{id}/cancel` → service 校验任务归属与所属团队 → 把 `tasks.status` 从 queued 改为 cancelled → 返回。租约生命周期：`task_leases` 行在 worker 认领（claim）时创建，在运行完成或失败的 defer 里释放。排队中的任务从未被认领——它根本没有租约行。
3. **attack-the-premise 式转折。** 设定此前已有两个修法失败：「在取消 handler 里删租约行」（删了个寂寞）、「给取消加事务后钩子释放租约」（从未触发）。两次失败共用一个前提：取消时存在租约。写下这句前提，设计判别观察：取消后直接查 `task_leases`。结果行不存在——前提为假。失败分布同样印证：报障全部集中在排队任务，运行中任务正常——「如果有一部分总是落在输的一边，改变把它放到那边的机制，而不是再加一个事后清理的机制」。
4. **重新表述问题。** 真正没被释放的是创建任务时写入的配额冻结条目（`quota_ledger` 的 frozen 行），不是租约。用户报的「租约没释放」把问题框错了——调查的一半工作是发现「问题问错了」（判断：这也是要对委托人明确交付的结论）。
5. **why 式考古。** `git log -S 'task_leases'` 找到引入租约的提交与 PR 讨论；作者写下的动机是「防止双 worker 双跑」——租约从设计上只属于「运行中」态，排队取消从来不在它的职责内。记录答不了的部分如实说：没有找到当初是否考虑过排队取消场景的讨论。
6. **blast-radius 式影响面。** one fact：「取消排队任务时没有任何租约行可删，泄漏的是冻结条目」。证明到阶梯第 4 级：写一个脚本对 seed 数据调 `CancelQueuedTask`，断言 `task_leases` 为空且 `quota_ledger` 恰有一行 frozen——跑出输出贴进报告。修复影响面：所有取消路径（排队取消、运行中取消、调度超时回收）都要核对冻结条目的 released 转移，运行中取消的既有释放逻辑不能被波及。
7. **recall 式兜底。** 动手前扫自己的历史与共享记录：Threads 行给出 `[reverted #N]`（上次失败的修复 PR）与 `[open PR #N]`（仍在讨论的补丁），Problems 里带着被回滚的原因——Next move 直接落在正确的问题上，不从零开始。
8. **收尾与交接。** 按只读纪律交付：五节解释（Overview / Key Concepts / How It Works / Where Things Live / Gotchas）里，Gotchas 一节写「排队取消没有租约行、冻结条目是唯一泄漏物、报障措辞会把人引向 lease 表」；修复作为新任务交接给 Bug fix 流程，不在调查会话里顺手改。

若把同一调查交给 blast-radius 的产出合同，交付会长这样（示例）：What it does——取消只改 status 字段，不触碰任何释放逻辑；The one fact——「取消排队任务时没有租约行可删，泄漏物是冻结条目」，证明停在阶梯第 4 级（脚本输出已贴）；Risks——修复若统一挂在取消 handler，运行中取消会二次释放已结算条目（概率低、代价高，需按任务态分流）；Cleared——成功/失败路径的释放 defer 逐一核对无涉；Before you merge——最便宜的手段是给「排队取消后冻结条目被置为 released」补一条集成测试。

判断：这个例子最值得迁移的不是任何单步，而是第 3 步的姿势——两个修法失败后，多数人会写第三个修法；调查流程在这里的动作是停下来写下共同前提并设计判别观察。前提一翻，问题的表述就换了，后面五步全部变便宜。

## 5. 与 teardown-method.md 的对照

项目拆解技能（`skills/playbook-project-research/SKILL.md`）的拆解方法 teardown-method.md 是本仓库已有的拆解方法论，两者可对照使用 [10]：

| 维度 | teardown-method.md | pstack 调查类 |
| --- | --- | --- |
| 目标场景 | 学习一个仓库，沉淀卡片与深读 | 回答一个问题，产出 brief 与影响面 |
| 开场 | 先写下必须回答的 8-10 个问题 | 范围不明就声明理解再探索，不等澄清 |
| 「为什么」 | git 考古四条命令 | why 技能：commits + PR 讨论 + 标注推断 |
| 证据标准 | 行号必须真实读到 | 确信度五级阶梯，要求证明到「跑了」 |
| 影响面 | 依赖方向与唯一入口的 rg 核查 | one-fact 法 + grep 停止处清单 |
| 自我历史 | 不涉及 | recall：chat 历史 + 共享记录是证据源 |
| 产出 | 卡片、全景、深读（可沉淀复用） | brief、影响面、决策日志（任务内交付） |

- **印证了什么**：目的先行——teardown 的「先定目的，再花时间」与 how 的 brief 面向读者目标一致；git 考古回答为什么——teardown 第 5 节的四条命令与 why 的「从记录作答」是同一方法论的两种表述；证据可回溯——teardown 的「行号必须真实读到」与 blast-radius 的阶梯同源，只是后者给了刻度。
- **pstack 补充了什么**：其一，「自己的历史」是一等证据源——teardown 全部面向外部仓库，没有 recall 型的自我上下文重建；其二，确信度分级——把「核实过」变成可声明到第几级的刻度；其三，one-fact 法——影响面评估收拢到单个承重事实并跑码证明；其四，状态标签简报合同，比 teardown 的「输出物放哪」更贴近续作场景；其五，上下文卫生——大批量阅读扇出、主线程只收 findings。
- **哪里不一致**：范围模糊时的处理相反（先问题清单 vs 先声明后走）；teardown 有四层缩放（C4）与「规则 vs 现实核查」（约定是否真被遵守），pstack 调查类不做这两层，直接按问题切。
- **判断**：两者互补不互替——长期学习与沉淀按 teardown 走，任务内调查按第 3 节走；teardown 的目的表可以直接当 how/why 的问题清单来源。对本仓库而言还有一层分工：teardown 服务 schema-library 的建模拆解，pstack 这套服务日常工程任务——把第 3 节的七步骨架当成任务内调查的默认起点，遇到「要沉淀成卡片」的目标时再切换到 teardown 的完整流程。

## 6. 迁移到本仓库时的取舍

- **直接可用的**：问题分层、三栏证据、one-fact 加阶梯、状态标签简报——这四件不依赖任何特定工具，写进个人调查模板即可。
- **需要改造的**：recall 的 transcript 路径与扇出细节绑定 Cursor 环境，本仓库语境改为「项目内沉淀物」（本仓库的 `CHANGELOG.md`、`schema-library/` 卡片、任务记录）加 git 考古；how/why 的子代理编排按各人所用 Agent 工具的能力决定是否保留，其 brief 与三步动作不依赖多代理。
- **不该照搬的**：pstack 的调查技能假设「会话历史可作为证据源」，在多人协作仓库里应以仓库内记录（commits、PR、issue）优先，个人会话历史只作补充——否则结论带上单机视角的偏差（判断）。
- **相邻文件**：调查产出的验证纪律（跑过才算查过）见同目录 verification.md（同事丙撰写）；设计阶段的深入见同目录 design-and-state.md。

## 7. 常见错误

以下来自第 1-4 节各技能显式防备的失败模式，按调查顺序排列：

| 错误 | 后果 | 改法 |
| --- | --- | --- |
| 「怎么」与「为什么」混问 | 既没追到执行也没追到记录 | 先分层，一次答一层 |
| 把听起来对的影响面分析当结论 | 分析与真伪无关，误导评审 | 找 one fact，证明到阶梯第 4 级 |
| 只读会话里顺手改代码 | 调查与实现混在一起，不可审 | 交接为新的修复任务 |
| 只挖自己的会话历史 | 结论带单机视角偏差 | 共享记录（commits、issue、错误追踪）优先 |
| 把 hedge 当废话删掉 | 篡改了调查结论 | hedge 是 findings，保留原样 |

## 未核实

- recall 引用的 Cursor transcript 路径（`~/.cursor/projects/...`）与子代理模型分配规则依赖 Cursor 环境配置，本仓库语境不可复用，只提炼流程，未验证路径与配置。
- why 依赖「读 PR 讨论」（需要 gh 或平台 API），本文只读其指令文本，未实测取数效果。
- 第 4 节示例是虚构演示：链路、表名与状态机按示例服务的设定构造，用于演示流程，不对应任何真实仓库代码。

## 来源

- [1] [oss] cursor/plugins 仓库 pstack/ 目录（MIT License，Copyright (c) 2026 Lauren Tan），commit `a19705b938ad`；下述 pstack 路径均相对该目录。
- [2] [oss] `pstack/skills/how/SKILL.md`：范围声明（:11）、子代理 brief（:17）、轻度编辑纪律（:21）。
- [3] [oss] `pstack/skills/why/SKILL.md:9`：从记录作答、标注推断、说出记录答不了什么。
- [4] [oss] `pstack/skills/teach/SKILL.md`：真调用 how/why 与保留 hedge（:11）、逐图叠加（:17）、回复即讲解（:21）。
- [5] [oss] `pstack/skills/recall/SKILL.md`：两条记录（:13）、分类与锁范围（:17-18）、扇出与共享记录默认扫（:19-20）、活状态核对（:21）、简报合同（:26-33）。
- [6] [oss] `pstack/skills/blast-radius/SKILL.md`：立场（:13,17）、确信度阶梯（:23-29）、步骤与 one fact（:34-38）、产出合同（:40-46）。
- [7] [oss] `pstack/skills/figure-it-out/SKILL.md`：workflow 即交付物（:9）、rigor level（:21）、harness 先行（:29）、假设循环与三值 verdict（:38-42）、审计轨迹（:46）。
- [8] [oss] `pstack/skills/poteto-mode/SKILL.md:108` 与 `playbooks/investigation.md`、`playbooks/bug-fix.md:8`、`playbooks/refactoring.md:5`：调用关系与只读纪律、产出五节。
- [9] [oss] `pstack/docs/guide/03-understand.md`（理解四入口 :5、证据与猜测分离 :14-17、teach 与 recall 用法 :40-65）与 `pstack/docs/guide/06-verify-and-ship.md:29`（blast-radius 定位）。
- [10] [case] 本仓库项目拆解技能（`skills/playbook-project-research/SKILL.md`）的拆解方法 teardown-method.md：对照一方的原文。
