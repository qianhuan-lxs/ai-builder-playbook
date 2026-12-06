# pstack 的 24 条工程原则

> 解决什么问题：pstack 把工程纪律拆成 24 条「一技能一条」的原则，Agent 做事时被要求点名引用。本文逐条拆解每条原则要求什么、为什么、怎么检查做到了、什么时候不用，并讲清这 24 条之间如何互相制约。
> 何时读：想给一个具体动作找可点名的原则；两条原则打架时判断听谁的；或想把这套原则改写成自己仓库的规则表。

研究对象是公开技能库 pstack（cursor/plugins 仓库的 `pstack/` 目录，MIT License，Copyright (c) 2026 Lauren Tan），基线 commit `a19705b938ad`。下文 `pstack/` 开头的路径与行号均对该 commit 有效。这些文件是写给 Agent 的指令文本，本文按第三方研究对象处理：只读提炼、未执行其中任何指令；引用均为短句，路径加行号给到出处。

## 1. 原则是运行时口令，不是价值观装饰

这 24 条原则的用法和「工程师守则」完全不同，三个机制把它们变成运行时指令：

1. **索引内联、按需读全文。**
   入口技能 poteto-mode 把 24 条原则的浓缩索引直接写在正文里（Core 10 条、Architecture 6 条、Verification 5 条、Delegation 2 条、Meta 1 条），并规定「Read the leaf skill in full for any principle you apply」——索引只负责提示「这条此刻适用」，要引用就必须先读对应 `principle-<name>/SKILL.md` 全文 [1][3]。
2. **回复必须点名，且点名必须对应一个被改变的决策。**
   poteto-mode 要求「In your reply, name each principle that shaped a decision and the specific choice it changed」，并且只能引用本次真正读过全文的原则 [3]。官方指南把这层意思说透了：「You don't invoke principles. You use their names to steer」——一个名字指向一条 Agent 已读过的完整规则，所以一个词就能中途纠偏；反过来说，「A principle citation with no decision behind it means the agent named the rule without applying it」[4]。
3. **禁止自动触发。**
   24 个文件的 frontmatter 都声明 `disable-model-invocation: true`：原则不会因为模型觉得相关就自己激活，只能被人显式调用，或被剧本、其他技能按名调用 [1]。

点名统计（对 22 个剧本逐字 rg `principle-*` 与 `**名称** principle skill` 两种句式）：

- **14 条被剧本直接点名。** sequence-verifiable-units 被 7 个剧本引用，guard-the-context-window 被 5 个引用，refactoring 一个剧本就点名了 8 条，是原则密度最高的剧本 [5]。
- **10 条未被任何剧本直接点名**：attack-the-premise、outcome-oriented-execution、experience-first、boundary-discipline、type-system-discipline、make-operations-idempotent、fix-root-causes、test-behavior-not-implementation、explain-the-number、never-block-on-the-human。它们只通过 poteto-mode 的内联索引、或 figure-it-out / arena 等技能的间接调用生效 [5][7][8]。

判断：未点名不等于不常用——fix-root-causes 的精神贯穿 bug-fix 剧本全文，只是没按名引用。这套设计里剧本承载流程、原则承载判断，是两层路由：剧本步骤负责「做什么」，原则名字负责「拿不准时按哪条判断」。

## 2. 家谱：从 16 条到 24 条

24 条不是一次写出来的。前身是她个人仓库 poteto/brainmaxxing（MIT）的 `brain/principles/`——一个 Obsidian vault 里的 16 条原则，按 Core 6 / Architecture 4 / Verification 2 / Delegation 3 / Meta 1 分组 [9]。演进到 pstack 的完整清单：

| 演进 | 条目 | 说明 |
| --- | --- | --- |
| 保留（14 条） | boundary-discipline、encode-lessons-in-structure、exhaust-the-design-space、experience-first、fix-root-causes、foundational-thinking、guard-the-context-window、make-operations-idempotent、migrate-callers-then-delete-legacy-apis、never-block-on-the-human、outcome-oriented-execution、prove-it-works、redesign-from-first-principles、subtract-before-you-add | 正文普遍压缩，触发条件移入 frontmatter 的 description |
| 落选（1 条） | cost-aware-delegation | 「预算与硬上限」没有消失：limit files per phase、turn budgets 这两行并入了 guard-the-context-window 的 Pattern [1]；按角色配模型档位的预算制则上移到入口配置层（setup-pstack）[3] |
| 更名且反转（1 条） | serialize-shared-state-mutations → separate-before-serializing-shared-state | 前身的顺序是「有共享就结构化串行，串行不现实才消除共享」；pstack 把默认值反过来：默认给每个 actor 独立文件，只有共享写目标是真不变量才串行 [1][9] |
| 新增（9 条） | laziness-protocol、attack-the-premise、minimize-reader-load、build-the-lever、model-the-domain、type-system-discipline、sequence-verifiable-units、test-behavior-not-implementation、explain-the-number | 多数是把前身文件里隐含的做法升格为独立条目：如前身 foundational-thinking 已有「Well-tested (behavior and edge cases, not line coverage)」的雏形，后来独立成 test-behavior-not-implementation [9] |

判断：这条家谱说明她的原则库是「从实际纠错里长出来、再提升为可分发技能的」。最能说明问题的两处：

- **反转 separate-before-serializing 的默认值。** 锁昂贵且容易错，只有吃透了「共享本身才是问题」的教训，才会把消除共享设为默认、把加锁降级为例外。
- **cost-aware-delegation 的消失是升层而不是遗忘。** 预算从「委派时记得算一下」变成入口层的模型档位制——规则从原则下沉为配置，执行不再依赖当事 Agent 的自觉。

另一个观察（判断）：pstack 叶子文件普遍比 vault 版本更短、理由更少——前身 fix-root-causes 的「Restart Bugs: Suspect State Before Code」整节、exhaust-the-design-space 的「When It Doesn't Apply」清单都没有存活。这是把 trigger 前置到 description、把解释让位给规则的改写取向；代价是叶子文件单读时常显得武断，要靠 index 行和调用点补上下文。

## 3. 24 条怎么互相咬合

按 README 的分组：Core 10 条管「建多少、何时推翻设计」，Architecture 6 条管「状态、校验和兼容层放哪」，Verification 5 条管「什么算证明」，Delegation 2 条管「并行时人和上下文怎么办」，Meta 1 条管「教训怎么沉淀」[2]。分组之上，几组关系值得专门记住（判断，依据是各条原文与其调用点）：

- **省行数，不省证明。**
  laziness-protocol 要求最小 diff，prove-it-works 与 sequence-verifiable-units 要求每单元验证。两者不冲突：省的是代码量和抽象层，从不省的是检查。
  prototype 剧本甚至明说自己是「The one playbook where the Laziness Protocol's 'smallest change' and the verification bar invert」——一次性草稿里两条同时反转，因为草稿的价值只在回答设计问题 [6]。
- **默认前进 vs 质疑前提。**
  never-block-on-the-human 说可逆工作不要停下来问人；attack-the-premise 说共用同一前提的修法反复失败时必须停下来写下前提。合起来是一条完整的自主性边界：失败没重复，继续走；失败指向共同假设，停下检验假设——「Do not start the next fix before the premise is written down and tested」[1]。
- **删与证的夹角。**
  subtract-before-you-add 要求「Cut before you polish」，删到最少再投资质量；prove-it-works 要求留下来的每件事都被证明。两条夹出同一类交付物：小、且每行都可信。只有证明没有减法，产出「证明过的臃肿」；只有减法没有证明，产出「干净的未知」。
- **同一件事的两面。**
  migrate-callers-then-delete-legacy-apis 与 outcome-oriented-execution 都反对兼容层——前者是 API 演进的动作版，后者是重写的阶段版。
  minimize-reader-load 与 laziness-protocol 常落在同一个动作上：塌掉单 caller 的 wrapper 同时服务两者。
  foundational-thinking 与 experience-first 的分工原文自己写了：「Foundational thinking governs the *sequence* of work. This principle governs the *target*」[1]。
- **并发三部曲。**
  foundational-thinking 的并发问句（「ask what happens if another actor modifies it concurrently」）决定要不要隔离；separate-before-serializing-shared-state 决定怎么隔离；make-operations-idempotent 兜底隔离与顺序都失效时（崩溃、重试）的收敛。设计任何多 actor 系统按这个顺序过一遍。
- **meta 回路。**
  encode-lessons-in-structure 是其余 23 条的沉淀机制：任何一条原则被人工执行到第二次，就该升级为 lint、检查或脚本——「If the fix is structural, only use the structural fix. The instruction is the symptom」[1]。

### 按工作阶段查原则

分档是整理者判断，触发条件来自各条原文的 Apply-when 描述 [1]：

| 阶段 | 优先看 |
| --- | --- |
| 对齐（理解问题） | experience-first、attack-the-premise、never-block-on-the-human |
| 调查 | guard-the-context-window、build-the-lever、explain-the-number |
| 计划 | foundational-thinking、exhaust-the-design-space、subtract-before-you-add、outcome-oriented-execution、separate-before-serializing-shared-state |
| 实现 | model-the-domain、boundary-discipline、type-system-discipline、make-operations-idempotent、migrate-callers-then-delete-legacy-apis、minimize-reader-load、laziness-protocol |
| 验证 | prove-it-works、sequence-verifiable-units、test-behavior-not-implementation、explain-the-number、fix-root-causes |
| 收尾 | encode-lessons-in-structure、subtract-before-you-add（再减一轮）、migrate-callers-then-delete-legacy-apis（删干净） |

## 4. 逐条拆解

每条六项：要求 / 理由 / 检查 / 不适用 / 点名 / 出处。「怎么检查」凡标「判断」的是整理者推导的可观察行为或产出物，其余源自原文自带的测试句。

### 4.1 laziness-protocol（偷懒协议：偏向删除与最小改动）

- 要求：同一个决策不写多处，收敛到单一事实源后用简单 flag 传递；选能解决问题的最小改动。
- 理由：「Fewer lines beat "elegant" boilerplate」[1]。
- 检查（判断）：diff 行数与新增抽象层数是评审第一问；同一选择在代码里只出现一处。
- 不适用：prototype 剧本显式反转本条 [6]。
- 点名：refactoring、hillclimb 剧本 [5]。
- 出处：`pstack/skills/principle-laziness-protocol/SKILL.md:9-10`。

### 4.2 foundational-thinking（根基思维：先定数据形状与工作顺序）

- 要求：写逻辑前定义核心类型、追踪每种访问模式、按主路径选数据结构；脚手架（CI、测试、共享类型）在功能之前；提交小而单一。
- 理由：「Get the data shape right before writing logic」[1]；并发共享前先问「If the answer is not "nothing", isolate」。
- 检查（判断）：设计与 PR 先出现类型和数据形状；共享状态处有一句并发分析。
- 不适用：形状已定死的机械改动。
- 点名：refactoring 剧本；figure-it-out Phase B [5][7]。
- 出处：`pstack/skills/principle-foundational-thinking/SKILL.md:9-13`。

### 4.3 redesign-from-first-principles（第一性重设计：新需求按「第一天就在」来设计）

- 要求：读全部受影响文件，问「If we were writing this from scratch with this new requirement, what would we build?」，把变更传播到每个引用（类型、文档、示例、rationale）；整体思考、增量交付。
- 理由：「Think about the whole redesign, then deliver it incrementally」[1]——保留选项价值的方法。
- 检查（判断）：受影响引用有清单且逐项更新；没有 bolt-on 补丁。
- 不适用：外部用户依赖旧契约时受约束，需与 migrate-callers 的适用条件一起看。
- 点名：refactoring 剧本；arena 嫁接阶段 [5][8]。
- 出处：`pstack/skills/principle-redesign-from-first-principles/SKILL.md:9-14`。

### 4.4 attack-the-premise（质疑前提：同前提的修法反复失败，先验前提）

- 要求：两个以上共用一个前提的修法倒在同一道关卡时，怀疑前提而不是再改修法——写下那句前提，设计一个「若前提为假结果会不同」的观察并执行；看失败怎么分布，而不只看失败有多大；证据推翻前提时，换机制而不是再加清理机制。
- 理由：「suspect the premise, not the fixes」[1]；「Do not start the next fix before the premise is written down and tested」。
- 检查：修复记录里能找到前提句与检验观察的结果（判断）。
- 不适用：第一次失败——触发条件明确要求「two or more fixes」。
- 点名：未被剧本直接引用 [5]。
- 出处：`pstack/skills/principle-attack-the-premise/SKILL.md:9-15`。

### 4.5 subtract-before-you-add（先减后加：删出更简单的地基再建设）

- 要求：移除先于构建；cut before polish；为观察到的用法设计而非臆测边界；不留规格之外的投机校验器、解析器、守卫；无新内容的 reference 删掉而不是留 stub。
- 理由：「When evolving a system, remove complexity first, then build. Default to subtraction」[1]。
- 检查（判断）：变更序列里删除先于新增；diff 有真实删除行。
- 不适用：无可减死重的绿地。
- 点名：refactoring 剧本 [5]。
- 出处：`pstack/skills/principle-subtract-before-you-add/SKILL.md:9-17`。减法家族的展开（no-comments、no-prose、unslop 等技能）归 `skills/playbook-code-slimming/`，本文不重复。

### 4.6 minimize-reader-load（最小化读者负担：层数与隐藏状态两轴）

- 要求：塌掉只转发的层（单 caller wrapper、无第二实现的 adapter、透传方法）；收缩状态作用域（returns over mutations、locals over fields、fields over module state、module state over globals）；不变量只在边界命名一次，不散在每个消费方。
- 理由：「The test: can a new reader answer "where does X come from?" and "what can change X?" in under 30 seconds?」[1]。
- 检查：新代码里没有单 caller wrapper；拿一个新人做 30 秒测试（判断）。
- 不适用（判断）：第二实现即将落地的抽象有真实存在理由。
- 点名：refactoring 剧本 [5]。
- 出处：`pstack/skills/principle-minimize-reader-load/SKILL.md:9-15`。

### 4.7 outcome-oriented-execution（结果导向执行：直奔终态，不留过渡兼容）

- 要求：终态完整性优先于过渡稳定；计划内、有范围、可逆的中间破坏可接受；迁移中保住触碰区域的高信号检查；计划完成时全量静态与运行时验证。
- 理由：「Keeping every intermediate step fully stable often creates temporary compatibility code that becomes long-lived debt」[1]。
- 检查（判断）：阶段边界与「哪里允许暂时坏」有书面声明；没有 throwaway 兼容层活到终点。
- 不适用：原则自带护栏——「Use this for planned rewrites and migrations with explicit phase boundaries」，日常小改不算。
- 点名：未被剧本直接引用 [5]。
- 出处：`pstack/skills/principle-outcome-oriented-execution/SKILL.md:9-20`。

### 4.8 experience-first（体验优先：爽感压过实现便利）

- 要求：每个功能、控件、选项都要证明自己值得存在；先原型再承诺（一次性 HTML 里的设计决策比生产代码里便宜）；抠转场、对齐、间距、反馈、错误态；收紧核心循环。
- 理由：「Ship less, ship better (polished experience with three features beats rough one with ten)」[1]；关键扩展：「The user is whoever consumes the work」——库的使用者是同事，下一个维护代码的工程师也是用户。
- 检查（判断）：有被砍掉的功能清单；有原型产物。
- 不适用（判断）：一次性内部脚本——「用户」就是自己，权衡退化。
- 点名：未被剧本直接引用 [5]。
- 出处：`pstack/skills/principle-experience-first/SKILL.md:9-19`。

### 4.9 exhaust-the-design-space（穷尽设计空间：无先例就 2-3 个竞争原型）

- 要求：面对代码库里没有先例的新交互或架构决策，先做 2-3 个竞争原型并排比较，然后才承诺。
- 理由：规则本身写在 frontmatter description [1]，正文只有一句扩展：「It also applies to product design decisions where user experience depends on feel, not logic」——24 条里唯一规则几乎全在 description 的条目。
- 检查（判断）：决策记录里有多个被比较的方案与落选理由；没有「只有一个方案的决定」。
- 不适用（判断）：有先例、或约束决定唯一可行路径的机械改动。
- 点名：prototype 剧本 [5]。
- 出处：`pstack/skills/principle-exhaust-the-design-space/SKILL.md:3,9`。

### 4.10 build-the-lever（造杠杆：非琐碎工作先造做它或证明它的工具）

- 要求：门槛是琐碎与否，不是重复次数；手做第一个单元，造工具后在同一单元重跑证明可安全重跑；确定性工具胜过扇出，要扇出时把配方、验证合同和围栏写成一个 delegate 只读的技能。
- 理由：「The bar is triviality, not repetition」[1]；「No script, codemod, generator, or delegate skill in the diff means you didn't apply it」——工具是评审者能重跑的产物。
- 检查：diff 里有脚本、codemod、生成器或 delegate 技能；跑一遍确认结果一致（判断）。
- 不适用：「Skip the tool only for a couple of obvious edits」。
- 点名：hillclimb、worktree-cleanup 剧本 [5]。
- 出处：`pstack/skills/principle-build-the-lever/SKILL.md:9-14`。

### 4.11 model-the-domain（建模领域：把领域编进结构而非散落条件分支）

- 要求：用状态机替代散落布尔与阶段检查、类型化模型替代松散参数、map/registry/判别联合替代跨文件分支、reducer 替代临时变更、按访问模式选索引或队列。
- 理由：「The right structure makes invalid states unrepresentable and deletes branches」[1]；同时自带刹车：「Do not force it. Keep boring code when the shape is clear, local, and unlikely to grow」。
- 检查（判断）：新增分支时结构吞掉了它，而不是 if/else 链又长一格；没有需要人工同步的第二布尔。原文的反指征：「a feature that grows an if/else chain by one more branch」。
- 不适用：形状清晰、局部、不会生长的无聊代码——原则自己踩了刹车。
- 点名：feature、refactoring 剧本 [5]。
- 出处：`pstack/skills/principle-model-the-domain/SKILL.md:9-15`。

### 4.12 boundary-discipline（边界纪律：守卫集中在边界，内部信任类型）

- 要求：在数据跨界处（CLI 参数、配置文件、外部 API、网络）校验、收窄类型、处理错误；内部不重复校验、不多余 nil check；transport 与框架类型不进公共面；业务逻辑是无框架依赖的纯函数，调用壳要薄。
- 理由自带两个测试：「Is this data crossing a boundary right now? If not, the validation is redundant. Can this be a pure function the shell just calls? If yes, extract it.」[1]。
- 检查（判断）：rg 统计内部重复校验；纯函数能脱离框架测试。
- 不适用（判断）：数据正在跨界的时刻——那时校验是本职不是冗余。
- 点名：未被剧本直接引用 [5]。
- 出处：`pstack/skills/principle-boundary-discipline/SKILL.md:9-11`。

### 4.13 type-system-discipline（类型系统纪律：让非法状态不可表示）

- 要求：两个参数同型不同义就各自立型并在创建时校验一次（branding）；JSON、RPC 载荷、CLI 参数、配置、环境变量、数据库行都在边界过一个返回类型化模型的 parse 函数；形状归 schema 管时从 schema 派生类型，不手写平行版本。
- 理由：「Make the compiler reject impossible states, mismatched primitives, and unhandled variants」[1]；「External data is untyped until parsed」。
- 检查（判断）：无手写平行类型；分支穷尽由编译器保证。
- 不适用：原则自限「any statically-typed language」；TypeScript 语法层细节她另立 typescript-best-practices 技能 [1]。
- 点名：未被剧本直接引用 [5]。
- 出处：`pstack/skills/principle-type-system-discipline/SKILL.md:9-15`。

### 4.14 make-operations-idempotent（操作幂等：无论跑几次、从哪断，收敛同一终态）

- 要求：每一步从现存状态派生（读当前状态、对比目标、只做差量），不从「上一次想做什么」派生；运行遗留物（锁、临时文件、半写记录、认领的任务）必须能被下一次运行凭证据识别为过期；写临时路径再 rename 落位。
- 理由自带测试：「The test: what happens if this runs twice? What if the previous run crashed at every possible point? If the answer depends on what was left behind, add a reconciliation step.」[1]。
- 检查（判断）：重放测试存在且通过；每个可能的崩溃点之后重跑都收敛。
- 不适用（判断）：天然单次且不可重试的外部副作用——那属于 never-block-on-the-human 的不可逆清单。
- 点名：未被剧本直接引用 [5]。
- 出处：`pstack/skills/principle-make-operations-idempotent/SKILL.md:9-15`。

### 4.15 migrate-callers-then-delete-legacy-apis（迁完调用方就删旧 API）

- 要求：新 API 定案后，同一波迁移调用方并删除旧 API，不保兼容层；测试改为断言新合同，删除只保护重构前实现细节的测试；临时 adapter 例外且有期限，不是默认架构。
- 理由：核心规则在 description：「Migrate callers and delete the old API in the same wave instead of preserving compatibility layers.」[1]
- 检查：旧 API 零残留调用方，rg 可验（判断）。
- 不适用：原文列明三条适用前提，缺一不用：无外部用户依赖向后兼容、项目吃得下协调性破坏、新 API 属于简化/重构计划。
- 点名：refactoring 剧本 [5]。
- 出处：`pstack/skills/principle-migrate-callers-then-delete-legacy-apis/SKILL.md:3,9-14`。

### 4.16 separate-before-serializing-shared-state（先消除共享，确属不变量再串行化）

- 要求：并发 actor 可能写同一文件、分支、key、对象时，先问它们是需要一个共享对象还是在发布各自独立的事实；默认各给各的文件、key、分支或状态目录，只在读取处合并。
- 理由：「Two workers writing their own field into one `state.json` is still shared mutation」[1]；只有共享写目标是真不变量才结构化串行（lockfile、单写者、顺序阶段、compare-and-swap），且「Instructions are not concurrency control, and "we need a lock" is a smell to check first」。
- 检查（判断）：每个扇出有独立 worktree 或目录；锁出现之前先有「共享无法消除」的论证。
- 不适用：共享写目标本身就是系统不变量（单一账本、单一分支）。
- 点名：feature、hillclimb、visual-parity 剧本；arena、figure-it-out 技能 [5][7][8]。
- 出处：`pstack/skills/principle-separate-before-serializing-shared-state/SKILL.md:9-11`。

### 4.17 prove-it-works（证明它能工作：对真实产物验证）

- 要求：跑真实功能、读实际值、看真实 diff；代理证据一概不算数；检查失败时先怀疑观察方法再怀疑系统；能脚本化就脚本化，可重跑的比较胜过一次性查看；输出放在人看得见的地方，需要事后审计才提交。
- 理由：「Proxies (file mtimes, self-reports, cached output, "it compiles") do not count. When a check fails, suspect the observation method before the system.」[1]
- 检查：验证输出来自真实产物；比较脚本可重跑（判断）。
- 不适用（判断）：验证结论只覆盖其声明的范围——形式化验证一系对 scope 的诚实要求是它的补充面，见 design-and-state.md。
- 点名：refactoring、hillclimb、session-pickup、worktree-cleanup 剧本；arena、figure-it-out 技能 [5][7][8]。
- 出处：`pstack/skills/principle-prove-it-works/SKILL.md:9-11`。

### 4.18 fix-root-causes（修根因：追溯到系统第一次出错的地方）

- 要求：先复现，问「why」直到答案是代码里一个错误决策；被触发状态合法就在断掉处处理，不该存在就找生产它的东西；修模式不修实例，找出所有同型位置。
- 理由点名列出隐藏 bug 的惯犯：「Guards, retries, swallowed errors, clamped values, and discarded state are the usual ways to hide a bug.」[1]；深挖才定位的事实，顺手提议一个便宜常开的信号让下次一眼看见。
- 检查（判断）：修复位置在首次出错处而非症状冒出处；没有新守卫在掩盖非法状态。
- 不适用：原则自己给了分支——状态合法时就地处理就是对的修法。
- 点名：未被剧本直接引用（bug-fix 剧本与其同源展开，但未按名调用）[5]。
- 出处：`pstack/skills/principle-fix-root-causes/SKILL.md:9-14`。

### 4.19 sequence-verifiable-units（把工作串成可验证单元）

- 要求：每个单元是一个 bracket：known-good 状态、一处变更、跑检查、再前进；工具批量做编辑也要跑每单元检查；交付顺序要能自我证明——失败测试先于修复、减法先于重塑、基线先于处理，每个 commit 独立落地。
- 理由：「Run the per-unit check even when a tool does the edits. Deliver in the order that proves the work: the failing test first, then the fix.」[1]
- 检查（判断）：commit 序列每步落在可检查状态，评审者可逐 commit 验证；sweep 有每单元检查记录。
- 不适用（判断）：单个原子小改是它的退化情形（一个 bracket 就完），谈不上违反。
- 点名：被引用最多——bug-fix、feature、hillclimb、multi-phase-plan、perf-issue、refactoring、autonomous-run 七个剧本加 figure-it-out [5][7]。
- 出处：`pstack/skills/principle-sequence-verifiable-units/SKILL.md:9-11`。

### 4.20 test-behavior-not-implementation（测行为，不测实现）

- 要求：测试是对「代码使用者能观察到什么」的断言——返回值、错误、可读回的状态、对外部系统的影响；私有 helper、内部调用顺序、中间数据是实现。每个测试过两个思想实验，保留过双关的、重写或删除其余；经公共接口以具体输入驱动；期望值取自需求而非被测代码；「this never happens」配一个真的发生的 case；断言调用方据以分支的错误类型，不是消息文本。
- 理由：「A test is a claim about what users of the code can observe through its interface」[1]。
- 检查（判断）：对存量测试抽跑两个思想实验（弄坏行为必挂、只改内部必过）。
- 不适用（判断）：refactoring 的特征测试恰要 pin 当前行为含怪癖——那是临时的行为合同，属另一用途，与「好的测试」标准不同。
- 点名：未被剧本直接引用 [5]。
- 出处：`pstack/skills/principle-test-behavior-not-implementation/SKILL.md:9-14`。

### 4.21 explain-the-number（解释数字：找到限制因素再采信）

- 要求：跑之前写下决策——什么结果会改变决策、噪声地板多大，run 间离散度大于效应就停；问「why not double?」并从运行中的 profile 或计数器命名限制资源；列出这个数字还可能在量什么（错误、被跳过或缓存的工作、没跑到的代码、没调优的一侧、噪声、小到不重要的部分）并逐一用证据排除；run 数、离散度、限制因素与数字放在一起。
- 理由：「A guess from reading the code is not a limiter.」[1]；性能数字跑 benchmark-checklist 技能，eval 结果要问是否每次都完成了任务、差距是否跨试次与模型成立、场景是否重要。
- 检查（判断）：被报告的数字旁带 limiter、run 数与 spread 三件套。
- 不适用（判断）：非测量得来的数字（配置值、常量）。
- 点名：未被剧本直接引用；perf-issue 与 hillclimb 剧本以 benchmark-checklist 技能落实它 [5]。
- 出处：`pstack/skills/principle-explain-the-number/SKILL.md:9-14`。

### 4.22 guard-the-context-window（守住上下文窗口：批量给子代理，主线程留摘要）

- 要求：大输出、长文件、重复读取、扇出规划时把批量路由给子代理，主线程只留摘要不留原始载荷；给阶段定尺寸并封顶范围——每阶段限文件数、设轮次预算、计入机制成本。
- 理由：「Context overflow degrades reasoning quality, creates compression artifacts, and halts progress.」[1]
- 检查（判断）：主线程 transcript 里没有原始大载荷；每个阶段有文件数与轮次上限。
- 不适用（判断）：小任务——扇出自身的成本超过收益。
- 点名：hillclimb、runtime-forensics、session-pickup、trace-forensics、worktree-cleanup 五个剧本 [5]。
- 出处：`pstack/skills/principle-guard-the-context-window/SKILL.md:9-12`。

### 4.23 never-block-on-the-human（不等人类：可逆工作先做后报）

- 要求：人是异步监督者，Agent 保持不阻塞——做合理决策、前进、让人事后纠偏；发现问题记下来下一轮修（系统自愈）；产品方向归人，执行不阻塞。
- 理由：「Since code changes are reversible and reviewable, a wrong decision usually costs less than blocking.」[1]；「Proceed, then present. Do the work, show the result. Don't ask "should I do X?" Do X, explain why.」
- 检查（判断）：会话记录里没有「要不要我 X？」式停顿；不可逆动作前有确认痕迹。
- 不适用：不可逆动作本身——「Irreversible actions (force-push, delete production data, send external messages) still require confirmation」；与 attack-the-premise 的分工见第 3 节。
- 点名：未被剧本直接引用；figure-it-out 技能引用它放行可逆工作 [5][7]。
- 出处：`pstack/skills/principle-never-block-on-the-human/SKILL.md:9-14`。

### 4.24 encode-lessons-in-structure（把教训编码进结构：规则升级为机制）

- 要求：第二次写下同一条指令、或注意到反复出现的纠正时，把它编码为 lint、元数据开关、运行时检查或脚本；确实需要判断力而无法编码的，把指令放显眼处并补一个失败模式示例。
- 理由是一条锋利的推论：「**Corollary:** If the fix is structural, only use the structural fix. The instruction is the symptom.」[1]
- 检查（判断）：重复纠正变成机器检查；每条软规则有对应的执法者——与 correct 技能的「规则↔执法者」配对表同源。
- 不适用：原则自限——需要判断力的教训不硬编码，只加强显著性与示例。
- 点名：authoring-a-skill、worktree-cleanup 剧本；figure-it-out Phase E [5][7]。
- 出处：`pstack/skills/principle-encode-lessons-in-structure/SKILL.md:9-11`。

## 5. 与本技能其他文件的关系

验证类五条（prove-it-works、fix-root-causes、sequence-verifiable-units、test-behavior-not-implementation、explain-the-number）在剧本里的逐条落地与机器可检查化，见同目录 verification.md（同事丙撰写）；delegation 两条在多 Agent 编排里的用法见同目录 memory-and-orchestration.md；design-and-state.md 展示 model-the-domain、boundary-discipline、exhaust-the-design-space、attack-the-premise 在设计阶段的组合用法。总览与整体评估见 `skills/playbook-ai-coding/references/pstack-methodology.md`。

## 未核实

- poteto/brainmaxxing 本地快照无 .git 目录，其 commit 号（总览核对为 `ec4d8e43`）本文未能独立复核；家谱的保留/落选/更名/新增结论以本地快照文件逐条实际比对为准。
- 「14 条点名 / 10 条未点名」的统计基于对 22 个剧本的两种逐字句式 rg（`principle-*` 与 `**名称** principle skill`），不含同义散文提及（如 arena Phase D 有散文「per the Laziness Protocol」，本文按点名叙述但不影响上述口径）。
- 各 leaf 文件行号只对 pstack commit `a19705b938ad` 有效。

## 来源

- [1] [oss] cursor/plugins 仓库 pstack/ 目录（MIT License，Copyright (c) 2026 Lauren Tan），commit `a19705b938ad`：`skills/principle-*/SKILL.md` 全部 24 个文件逐个打开读全文，行号见正文各节出处；frontmatter 的 `disable-model-invocation` 与 description 触发条件亦在其中。
- [2] [oss] 同上，`pstack/README.md`：24 条原则总表与分组、22 剧本列表。
- [3] [oss] 同上，`pstack/skills/poteto-mode/SKILL.md:15,31-72,88`：原则索引内联、「读全文再引用」、回复点名要求、setup-pstack 预算档位。
- [4] [oss] 同上，`pstack/docs/guide/08-principles.md:3-27`：「用名字驾驶」与「点名必须有决策」。
- [5] [oss] 同上，`pstack/skills/poteto-mode/playbooks/` 全部 22 个文件：原则点名句式逐字统计；`prototype.md` 的 laziness 反转声明。
- [6] [oss] 同上，`pstack/skills/poteto-mode/playbooks/prototype.md:1-2`：laziness 与验证门槛双反转的原文。
- [7] [oss] 同上，`pstack/skills/figure-it-out/SKILL.md:19-50`：对 prove-it-works、never-block-on-the-human、foundational-thinking、laziness-protocol、separate-before-serializing-shared-state、sequence-verifiable-units、encode-lessons-in-structure 的按名调用。
- [8] [oss] 同上，`pstack/skills/arena/SKILL.md:18,34,44`：对 separate-before-serializing-shared-state、redesign-from-first-principles、prove-it-works 的按名调用。
- [9] [oss] poteto/brainmaxxing（MIT），本地快照 `brain/principles/` 全部 16 个文件与 `brain/principles.md` 索引：与 pstack 24 条逐条比对得出保留/落选/更名/新增；快照无 .git，commit 记录见 `skills/playbook-ai-coding/references/pstack-methodology.md`。
