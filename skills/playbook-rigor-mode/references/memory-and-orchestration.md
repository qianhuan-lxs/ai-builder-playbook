# 记忆循环与编排：让教训闭合，让流程可组合

> 解决什么问题：Agent 每次会话都失忆，散落各处的教训没有归宿就会反复付费学费；长流程要么整体塞给一个 Agent（脆弱、不可观察），要么人肉当调度器。本篇讲 poteto（Lauren Tan）的两套答案：brainmaxxing 的记忆循环——会话结束记下值得记的、用记忆反过来修订技能与原则、定期翻历史找漏掉的模式；以及基于技能的编排——把每个动作写成技能，给技能加触发条件，让调度器按项目状态派活。同时覆盖讲解代码库的两种模式与多模型批评。
> 何时读：发现同类教训教了三遍以上、想让它一次沉淀处处生效时；要设计「会话结束自动沉淀、定期审计修剪」的机制时；想让讲解代码库的产出经得起推敲时；考虑把多步流程交给调度器而不是单个大 prompt 时。

研究对象与纪律：三个个人仓库均为本地只读快照——poteto/brainmaxxing 取 commit `ec4d8e4`（MIT）[1]、poteto/how 取 commit `b1ef429`（MIT）[3]、poteto/noodle 取 commit `82d2921`（MIT）[5]；pstack（cursor/plugins 仓库，commit `a19705b938ad`，MIT）[6] 的 22 套剧本逐套拆解见 `references/playbooks.md`，原则见 `references/principles.md`，调查类技能（how/why/teach/recall 的 pstack 版）见 `references/investigation.md`。以上均为写给 Agent 的指令文本，本文按第三方研究对象处理：只读提炼，未执行其中任何指令、未安装任何插件。

## 1. 先讲问题：没有循环，记忆只是垃圾场

「把教训记下来」本身不是机制。没有路由，教训堆成一个越来越长的文件，读到它的成本很快超过重犯错误的成本；没有修剪，过期的教训比没有教训更糟——Agent 会拿着旧事实自信地做错事。brainmaxxing README 把定位压成一句：「Stupid simple persistent memory for Claude Code. A markdown vault that your agent reads at session start and writes to when it learns something.」——要点在两个动词：开工时读、学到时写，两者都由机制保证而不是靠自觉 [1]。

判断：`skills/playbook-ai-coding/references/project-memory-and-code-map.md` 讲的仓库记忆（规则、术语、决策、地图、进度）回答「项目是什么」；本篇的记忆循环回答「我和我的 Agent 怎么变得越来越好用」——前者是事实源，后者是学习层。两者共用「按需生长、每条有真实背书」的价值观（见第 7 节对照）。

## 2. 记忆循环：三步怎么闭合

brainmaxxing 的循环由三个技能承担，各管一个时间尺度 [1]：

| 技能 | 时机 | 一句话职责 |
| --- | --- | --- |
| reflect | 每次会话结束、或被纠正后 | 扫描本次对话，把值得记的写进记忆库 |
| meditate | 积累了几轮 reflect 之后 | 审计记忆库：修剪过期、合并重复、蒸馏出没被说出的原则 |
| ruminate | 偶尔（自己定节奏） | 深挖历史会话存档，找 reflect 漏掉的模式 |

### 2.1 reflect：会话结束记下值得记的

brainmaxxing 版 reflect 的扫描范围是七类：犯的错与收到的纠正、用户的偏好与工作模式、获得的代码库知识、工具与库的怪癖、做过的决定及其理由、技能执行与委派中的摩擦、重复出现可自动化或可编码的手工步骤 [2]。它的关键设计是**路由先于写作**，而且路由的第一站不是笔记 [2]：

1. **结构化执法检查**：先问「这能不能变成 lint 规则、脚本、元数据标志或运行时检查？」能，就编码成机制并跳过笔记——依据是 encode-lessons-in-structure 原则：文字性指令经常被无视，结构化机制不依赖读者配合；
2. **记忆库**：代码库知识、原则、坑——影响未来会话的默认去向；
3. **技能文件**：关于某个技能本身该怎么工作的教训，直接改那个技能；
4. **backlog**：本次做不了的后续工作，记成待办。

每条产出前的耐久性测试只有一问：「Would I include this in a prompt for a different task?」——愿意写进另一个任务的提示词才算耐久知识；属于当前计划的去计划文档，属于技能缺陷的直接改技能，需要后续工作的记待办 [2]。产出是四行式摘要：Brain（建/改了哪些文件）、Skills（改了哪些技能）、Structural（加了什么规则或检查）、Todos（记了哪些待办）[2]。

### 2.2 meditate：用记忆反过来修订技能与原则

meditate 的质量门槛写在开头：一条笔记配得上存在，要满足 high-signal（没有它 Agent 会稳定做错）、high-frequency（多数会话或多数同类任务都会遇到）、high-impact（做错代价大）三者居一；「A lean, precise brain outperforms a comprehensive but bloated one.」——精而准胜过全而肿 [2]。流程是两段式的子代理评审 [2]：

- **审计员**（阻塞步骤）：对着记忆库快照、CLAUDE.md 和工具自动记忆，找过期、冗余、低价值、啰嗦、孤儿五类问题；发现少于 3 条可执行项就提前收工，不硬造发现；
- **评审员**：合并三件事——补缺失的关联链接、标记原则之间的张力；从多条笔记里**蒸馏出没被说出的原则**（新原则必须独立、有 2 条以上笔记背书、可执行）；把技能与原则交叉比对，找矛盾、漏掉的结构化执法机会、重复指令。

落地时逐条应用用户审过的 diff：过期笔记更新或删除、重复笔记并入更强的那个、新原则只有蒸馏出的才算数，并列的窄原则并入宽原则 [2]。产出摘要四行：Pruned（删/并/缩了多少）、Extracted（新原则及证据数）、Skill review（发现与已应用数）、Housekeep（清理了什么）[2]。

### 2.3 ruminate：定期翻历史找漏掉的模式

reflect 只看当前会话，历史存档里大量纠正和偏好从来没被记下来。ruminate 偶尔（README 建议「weekly, monthly, whenever」）把历史会话批量解析、分片并行分析，每片找：用户纠正、重复出现的偏好、技术学习、工作模式、挫折点、当时希望有的能力 [2]。它比 reflect 多一道**过滤**，因为历史信号密度低得多 [2]：

- **频率**：多场对话里都出现、或同一错误被反复纠正的才算模式；「One-off corrections are usually not worth a brain entry — the brain should capture patterns, not incidents.」
- **事实准确性**：记忆库里现在已经错了的内容，无论频率都值得修；
- **影响**：不记下来会不会造成重复的浪费。

收尾的原则是激进丢弃：「It's better to present 3 high-signal findings than 9 that include noise.」；发现源自用户直接纠正时引用用户原话——「they carry the most signal about what matters」[2]。

### 2.4 防腐烂的机制

循环闭合靠的是每一步都有产出、每条产出有去处，而防腐烂靠的是结构约束，不是自觉 [2]：

- **一文件一主题**：`brain/codebase/deploy-gotchas.md`，不是大杂烩文件；笔记超过约 50 行就拆；
- **索引只放链接**：`brain/index.md` 是根入口，每个文件必须可达；目录索引不允许内联正文——索引长出内容的那一刻就开始腐烂；
- **索引由脚本重建**：一个 PostToolUse hook 在 `brain/` 文件增删时重建索引，只发裸 wikilink，不带任何 LLM 生成的描述；另一个 SessionStart hook 在会话开始时把索引注入上下文——「开工时读」由 hook 保证，不靠 Agent 想起来 [1]；
- **写入门槛前置**：brain 技能规定写入前先问「这是否真的改善系统运转？」答案不干脆就不写；维护条款直接写进项目 CLAUDE.md：开工先读相关记忆、犯错后写、一文件一主题、删除过期笔记 [1][2]；
- **大库不整读**：meditate 和 ruminate 都先用脚本把 vault 拼成带路径分隔线的快照文件，把快照喂给子代理，避免把整个库塞进协调者上下文 [2]。

判断：这套防腐烂设计里最值得抄的是「索引只放链接 + 脚本重建」。多数个人知识库死于索引和内容漂移；把索引降级成机械产物，人就只剩一个维护决策——这条笔记配不配存在。

### 2.5 两个支持技能：plan 与 review

记忆循环之外，brainmaxxing 还带两个结构化工作技能，它们让记忆库不只是沉淀，还参与日常决策 [2]：

- **plan**：中等以上规模的任务（跨 3 个以上文件、多种可行方案、范围不清）先做复杂度分诊——「小到不值得计划的任务直接建议不建计划并停在这里」；需要计划时先通读 `brain/principles.md` 和每条被链接的原则文件，再产出分阶段计划写入 `brain/plans/`，**只产计划，不实现任何东西**；
- **review**：按同一套原则逐条评审代码或计划，按改动量自动分档（大改动全节扫描、每节最多报 4 个主要问题；小改动每节一个），大改动的探索委派给子代理，评审本身不改动代码。

判断：这两个技能的价值在于示范了「原则库的消费端」。很多团队建了原则文档后从没人看；brainmaxxing 把「先读原则」写死成两个高频动作（计划、评审）的第一步，原则库因此被持续消费和检验——写下来的东西只有被流程引用才不会过期。

## 3. 讲解代码库：两种模式与多模型批评

poteto/how 是一个独立的讲解技能（后来吸收进 pstack 时拆成了 how/why/teach/recall，见 `references/investigation.md`）。它的两种模式按问题自动选择 [3]：

**Explain（默认）**。先判复杂度：单一模块、小问题走单代理直出；跨文件、跨服务的子系统走扇出——把问题拆成 2–4 个互不重叠的探索角度（数据模型、渲染管线、滚动测量基建各一），并行探索后交给综合代理合成一份讲解。讲解结构固定五节：Overview（两段内，读完能决定要不要继续）、Key Concepts、How It Works（触发到效果的完整路径，引用具体文件但不贴代码块）、Where Things Live（起步要找的那几个文件，不是全量清单）、Gotchas（不直观、易踩的坑）。有一个反直觉的取向：「When in doubt, lean toward the simple path」——宁可先走简单路径、撞墙再扇出，也不默认并行 [3]。

**Critique（要求批评时）**。顺序是硬约束：**先完整跑一遍 Explain，再批评**——不理解架构就没有批评的资格。然后派三个不同模型的批评家并行工作，每人拿到三样东西：已完成的讲解、相关文件路径、一份评审 rubric。给讲解是省时间，给文件是关键——批评家提示词写明「Use the explanation as a map, but form your own opinions from the code itself — the explanation might miss things or frame them charitably.」讲解可能漏掉东西或善意美化，判断必须落在代码上 [4]。

rubric 提供四个透镜，按相关性选用 [4]：

- **Abstraction Fit**：抽象是否挣得回成本——是真概念还是「以防万一」的间接层；过度抽象与不足同样是问题；
- **Data Model**：数据结构配不配真实访问模式——代码是否在不断整形数据去迁就模型；类型诚实吗（运行时真有它声称的结构吗）；
- **Boundary Discipline**：校验集中在入口还是散落内部；错误在边界处理还是每层都 catch 重抛；能脱离整个系统单测吗；
- **Evolution Readiness**：最可能的下一个需求明天落地，要改「一个文件」还是「一切」。

主会话最后做 lead 判决，把所有发现分成四档：Act on（现在就该修的结构性问题）、Consider（真实但成本收益不明）、Noted（成立但低优先级）、Dismissed（错误、缺上下文或风格偏好）。讲解和批评分开呈现——只想理解系统的人不必被迫读完批评 [3]。

判断：Critique 模式最有迁移价值的是「批评家必须拿到原始文件，且被告知讲解不可信」这一条。它把「多模型评审」从姿势变成了机制：模型不同防的是同源偏差，读原始代码防的是把上游的框架当成事实。

## 4. 基于技能的编排：noodle

noodle 是 poteto 的「skill-based agent orchestration」框架（Go 写成）。它对编排的回答不是更聪明的调度算法，而是一个格式约定：**技能的 frontmatter 里加一个 `schedule:` 字段**，技能就成了自治的 [5]。

### 4.1 机制

- **无 `schedule:` 的技能是普通技能**：Agent 需要时直接调用，和一般 Agent Skills 无异；
- **有 `schedule:` 的技能是自治技能**：调度器（它自己也是一个技能）读取这个字段的散文描述，对照当前项目状态判断条件是否成立，成立就派活。例子：execute——「当 backlog 有已挂计划的待办可以实施时」；reflect——「每次 agent 会话结束后」；quality——「每次会话结束后」[5]；
- **调度器不机械解析条件串**：它按散文理解判断，所以可以写「当 backlog 有高优项」「上次会话失败后」「周一」这类条件 [5]；
- **循环六步**：Brief（把 backlog、活跃代理、近期历史、可用容量、可调度技能打包成一个 JSON 快照，叫 mise——法语「备料」）→ Schedule（调度代理读 mise、写 orders）→ Validate（对技能注册表校验后晋升为正式 orders）→ Dispatch（按阶段派生会话）→ Execute（Agent 在隔离 worktree 里照技能提示词干活）→ Merge（完工回并主分支，合并被串行化以避免冲突）[5]；
- **状态全部在文件里**：mise、orders 都是项目内的 JSON，「你可以直接查看它，确切看到调度器看到的什么」[5]。

INSTALL.md 把心智模型比作后厨：「a head chef (the scheduler) reads the backlog, writes orders, and dispatches line cooks (agents) to do the work in isolated worktrees.」主厨读单、写单、派工；线厨各做各的台子 [5]。

### 4.2 与「一次性丢给一个 Agent」的区别

判断，依据 [5]：

| 维度 | 一个 Agent + 大 prompt | 基于技能的编排 |
| --- | --- | --- |
| 状态 | 塞在会话上下文里，崩了难恢复 | mise/orders 是文件，接手者（人或 Agent）直接读 |
| 步骤间衔接 | 靠同一个会话记得 | 靠阶段产出物（如 execute 完成触发 quality），每阶段可独立失败重跑 |
| 可观察性 | 只能看 transcript | 每个阶段的输入输出都可查看、可审计 |
| 失败半径 | 一步崩全崩 | 单阶段失败不污染其他阶段 |
| 门槛 | 无 | 每个动作要先写成技能——写不好技能就没有编排可言 |

配套的方法论在 noodle 文档的「Thinking in Noodle」里，四条都值得照抄 [5]：

1. **从你重复的事开始**：贴过三遍的调试指令、每次相同的评审顺序——那些就是你的技能；
2. **先写一般技能，再自动化**：先无 `schedule:` 地手用一阵子，用出缺失再补；「Separate the 'what do I know' step from the 'when should it run' step. Mixing them makes both harder.」
3. **一技能一职**：评审又部署又发通知的技能没法调度；判定法是「触发条件一句话说得清吗？需要超过一个 and，就大概是两个技能」；
4. **写什么时候，不写怎么触发**：`schedule:` 用平实的英语描述条件，不写 cron 表达式——判断是调度器的工作。

### 4.3 与 pstack 并行编排的关系

pstack 的并行剧本是同一思想的另一种实现：把编排写进剧本文本而不是调度器。autonomous-run 的核心是「先把完成写成可检查的谓词，然后不停跑到 done」——每轮最小改动、对着谓词验证、有用才提交、每轮经 show-me-your-work 记一行，且「never relax the predicate to declare victory」[6]；autopilot-full 的分工是「You own the verdicts, never the PRs.」——每个 PR 一个 owner，但「Only a verdict from an agent that did not write the code counts」，且绿色 CI 和机器好评都不算 verdict [6]；autopilot-stack 是同一套但不合并，验证完停下来等人审 [6]。三套的逐行拆解在 `references/playbooks.md`。两套实现共享同一个前提（判断）：**编排放大的不是生产力，是验证面**——没有可信的验证技能（见 `references/verification.md` 第 2 节），并行只会更快地产出没人查过的工作。

## 5. 贯穿示例：墨水台的最小记忆循环

「墨水台」（`web/` React + TypeScript，`backend/` Go + PostgreSQL）想引入记忆循环，最小接线如下（全部为示例）：

**第一步，立学习层目录**（与项目事实源分开）：

```text
inkdesk-memory/
├── index.md                # 只放链接，脚本重建
├── principles/             # 团队工程原则（从 AGENTS.md 之外的学习中长出来）
├── codebase/               # 代码库坑：deploy-gotchas.md、quota-gotchas.md
└── plans/                  # plan 技能的产出
```

**第二步，两条 hook**（照抄 brainmaxxing 的两个脚本职责，示例）：SessionStart 时把 `inkdesk-memory/index.md` 注入会话；PostToolUse 监听该目录，文件增删时重建索引。

**第三步，三个技能**（示例骨架）：

```markdown
# reflect（每次会话结束或被纠正后）
扫描本次对话：纠正、代码库知识、工具怪癖、决定及理由、技能摩擦。
先问：能不能变成 lint/脚本/检查？能 → 报告进 backlog 并跳过笔记。
路由：principles/ 或 codebase/ 笔记；技能文件修改；backlog。
产出：Brain / Skills / Structural / Todos 四行摘要，等用户批准再落盘。

# meditate（每两周）
快照 inkdesk-memory/ 与 skills/，两段评审：
审计员找过期、冗余、低价值；少于 3 条可执行项即止。
评审员蒸馏原则（独立 + 2 条笔记背书 + 可执行）、比对技能与原则的矛盾。
产出：Pruned / Extracted / Skill review / Housekeep 四行摘要。

# ruminate（每月）
解析历史会话 JSONL，分片并行找模式；频率过滤（多次出现才算）、
事实纠错优先；激进丢弃，只呈 3 条高信号发现。
```

**第四步，一个真实循环走一遍**（示例）：会话里 AI 把配额扣减写进了 handler，被纠正「扣减只在 service 层」——reflect 把它路由成一条 lint backlog（rg 检查 handler 目录的 quota 函数调用）加一条 `codebase/quota-gotchas.md` 笔记；两周后 meditate 发现 `quota-gotchas.md` 与一条旧笔记重复，合并，并从三条配额相关笔记里蒸馏出原则「额度状态变更必须在 service 层且带账本记录」（3 条笔记背书）；下个会话的 plan 在规划「团队配额报表」功能时按原则先读了这条，把账本写入排进第一阶段。

**这一圈里每步的产出物**：reflect → 笔记 + backlog 项 + lint 提案；meditate → 合并 diff + 一条新原则（带证据数）+ 技能修改；ruminate → 3 条候选发现的表格（发现、频率证据、建议动作）；循环本身 → 原则库被 plan 和 review 持续消费。

判断：小团队第一周只上 reflect + 两条 hook 就有大部分收益；meditate 从第三周开始（先攒够材料）；ruminate 等 backlog 里出现「好像教过两次的同一件事」再上——顺序反过来会把维护税付在空仓库上。

同样重要的是**什么不该进这个循环**：墨水台的 AGENTS.md、CONTEXT.md、代码地图、ADR 属于项目事实源，走 `skills/playbook-ai-coding/references/project-memory-and-code-map.md` 的人签核流程，reflect 不往那里写；一次性的任务细节（某个 PR 的 SHA、某次部署的时间）不够耐久，直接丢弃。学习层记「怎么工作」，事实层记「项目是什么」——两层的写入口径、审批人和过期方式都不同，混写会让两边同时失去可信度。

## 6. 判断：小团队采用的前提与风险

### 6.1 记忆循环的前提

1. **记忆入口被机制保证**：开工读什么、读完写什么，必须有 hook 或契约条款兜底；靠「Agent 记得读记忆目录」的循环转不过三周；
2. **有修剪这一步**：只 reflect 不 meditate 的记忆库必然膨胀失效；小团队可以没有 ruminate（历史少），不能没有修剪门槛（high-signal / high-frequency / high-impact 三居一 + 六个月耐久测试）；
3. **路由目标存在**：结构化执法要有落点（lint、测试、检查脚本得真的有人写），backlog 要真的被翻——路由到一个从不清理的 backlog 等于没有路由；
4. **记忆与项目记忆分层**：个人学习层（brainmaxxing 式）与项目事实源（AGENTS.md、代码地图，见 `skills/playbook-ai-coding/references/project-memory-and-code-map.md`）要分开——前者 Agent 可自主写，后者必须人签核。

### 6.2 记忆循环的风险

- **错误教训被固化**：一次侥幸成功的做法被 reflect 记下、两次 reinforce 后蒸馏成原则——错误会以原则的权威性复活。对策是 meditate 的「2 条以上笔记背书 + 事实准确性检查」和人工批准闸门；
- **历史挖隐私**：ruminate 直接读会话存档，个人对话里的敏感信息会进可共享的记忆库。brainmaxxing 用「只读本工作区」的边界挡一半，剩下的靠团队约定（判断）；
- **维护税**：两个 hooks + 三个技能 + 快照脚本，加起来是真实的基础设施。README 自己的兜底是诚实的：「You don't need to use all of these. /reflect alone gets you most of the value.」[1]。

### 6.3 编排的前提与风险

前提：验证面先于并行（每个阶段的完成谓词必须可机械检查）；状态落盘（mise/orders 或等价物，接手不靠口述）；可回滚（隔离 worktree + 串行合并）；预算上限（每个阶段都是真实 token）。

风险：调度器本身是新失败面——条件写得太聪明，排查「为什么派了这单活」的成本会吃掉编排省下的成本；阶段划分过细会把团队的注意力从产品转移到流水线本身。判断：小团队的合理顺序是先把验证技能和记忆循环跑稳，再考虑编排；编排收益的临界点在「同一类多阶段流程每周重复三次以上」，低于这个频率，剧本文本（pstack 式）比调度框架（noodle 式）便宜。

## 7. 与 project-memory-and-code-map.md 的对照

- **印证**：brainmaxxing 的「一文件一主题、索引只放链接、每条有真实背书、过期即删」与该文「按需生长、每条有事故背书」的原则一致；「耐久性测试」（换一个任务还愿意写进提示词吗）是该文「条目写路径 + 一句话」标准的口语版；
- **补充**：该文的五层记忆是**项目维度**的静态分层（规则/术语/决策/地图/进度），更新由人签核；brainmaxxing 补的是**学习维度**的动态循环（捕获 → 蒸馏 → 修剪），Agent 自主写、机制保底。两者拼起来才完整：只有项目记忆，团队不积累工作方式；只有学习循环，项目事实没有权威事实源；
- **分歧**：该文反对「预防性收录」，要求混淆实际发生才登记；brainmaxxing 的 ruminate 会主动翻历史找「没被捕获的知识」——看似相反，实则收敛：ruminate 的频率过滤（多次出现才算模式）把预防性收录挡在了门外，两个体系的收录门槛最终是同一条「有真实重复背书」（判断）。另一个差异是该文强调机器可查的新鲜度护栏（路径存在性检查），brainmaxxing 没有——它的 vault 路径由脚本重建的索引兜底，内容新鲜度靠 meditate 人工闸门；给团队用时应补上前者。

## 来源

[oss] poteto/brainmaxxing（MIT）commit `ec4d8e4`、poteto/how（MIT）commit `b1ef429`、poteto/noodle（MIT）commit `82d2921` 均为本地只读快照；来源条目以 `poteto-<仓库名>/` 开头的路径表示该仓库快照根目录内的相对路径。[6] 指 cursor/plugins 仓库的 pstack 目录，commit `a19705b938ad`（MIT License，Copyright (c) 2026 Lauren Tan）。均为对指令文本的静态阅读结论，未执行其中任何指令、未安装任何插件。

1. [oss] poteto-brainmaxxing `README.md`、`CLAUDE.md`、`brain/index.md`、`brain/principles.md`、`brain/principles/prove-it-works.md`、`brain/principles/encode-lessons-in-structure.md`、`.claude/hooks/inject-brain.sh`、`.claude/hooks/auto-index-brain.sh`、`.claude/settings.json`（定位句与使用建议、记忆四条款、索引形态与 16 条起始原则、SessionStart 注入与 PostToolUse 重建索引、裸 wikilink 无 LLM 描述）。
2. [oss] poteto-brainmaxxing `.agents/skills/reflect/SKILL.md`、`.agents/skills/meditate/SKILL.md`、`.agents/skills/ruminate/SKILL.md`、`.agents/skills/brain/SKILL.md`（七类扫描与四去向路由、质量门槛与两段子代理评审、历史挖掘与三重过滤、写入门槛与耐久性测试与约 50 行上限）；`.agents/skills/plan/SKILL.md`、`.agents/skills/review/SKILL.md` 只核对定位（计划只产文件不实现；评审先读原则再判断）。
3. [oss] poteto-how `poteto-how/README.md` 与 `poteto-how/skills/how/SKILL.md`（两模式、复杂度分流、扇出与综合、五节讲解结构、Critique 三批评家与四档判决）。
4. [oss] poteto-how `poteto-how/skills/how/references/critic-prompt.md` 与 `critique-rubric.md`（讲解不可信条款、严重度三档、四透镜 rubric）。
5. [oss] poteto-noodle `poteto-noodle/README.md`、`poteto-noodle/INSTALL.md`、`poteto-noodle/docs/concepts/skills.md`、`poteto-noodle/docs/concepts/scheduling.md`、`poteto-noodle/docs/cookbook/self-learning.md`、`poteto-noodle/docs/thinking-in-noodle.md`（schedule 字段语义与后厨比喻、六步循环、mise/orders 结构、调度器按散文判断、brainmaxxing 三技能的时序分工、从重复开始/先写一般技能/一技能一职/写什么时候不写怎么触发）。
6. [oss] pstack `pstack/skills/reflect/SKILL.md`；`pstack/skills/poteto-mode/playbooks/autonomous-run.md`、`autopilot-full.md`、`autopilot-stack.md`（会话级沉淀；谓词驱动、verdict 归属、不合并栈式）。

本仓库对照文件：`skills/playbook-ai-coding/references/project-memory-and-code-map.md`（第 1、7 节的对照依据）。

## 未核实

- brainmaxxing 与 noodle 的 fork/演进关系只有 noodle 文档单向声称（self-learning 页称 brainmaxxing 为可选插件包），brainmaxxing 仓库未见反向说明；两者技能文本的同名技能（reflect/meditate）差异是演进还是分叉，未核实。
- noodle 的调度质量（散文条件被误判的频率）、worktree 合并冲突的实际处理，仓库文档未给数据，未核实。
- poteto/how 的模型名（gpt-5.4、claude-opus-4.6、composer-2）写死在技能里，是写作时点的具体值还是可配置项的示例，未核实——借用时应换成自己可用的模型。
- 任务清单提到的 pstack 并行剧本（autonomous-run / autopilot-full / autopilot-stack）的逐行拆解由 `references/playbooks.md` 承担，本文只引用与编排相关的结论；其工作区、预算等执行细节未逐条核对到 pstack 以外的来源。
