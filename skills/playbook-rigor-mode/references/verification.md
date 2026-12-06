# 验证：把验收纪律落成项目里的验证技能

> 解决什么问题：`skills/playbook-ai-coding/references/verification-discipline.md` 回答了「验收怎么写、推送前怎么验」，但那套纪律默认每次验证都由人现场指挥。pstack 补上另一半：给项目生成一个常驻的「验证技能」——启动应用、驱动功能、留下证据的标准做法，配一张按功能拆的验证地图，让任何 Agent 在任何会话里能自己完成「在真实产物上拿到证据」。本篇讲这个形态怎么生成、怎么维护不过期，以及测试驱动、多 Agent 对照、决策留痕、数字核对四个过程技能各自怎么做、产出什么、何时用。
> 何时读：项目还没有任何脚本化方式证明应用行为时；想让「跑一遍真实用户路径」变成 Agent 可独立执行的步骤时；要给无人值守任务配证据链与审计时；拿到一个性能数字要决定采不采信时。

研究对象与纪律：pstack 取自 cursor/plugins 仓库 commit `a19705b938ad`（MIT License，Copyright (c) 2026 Lauren Tan），下文以 `pstack/` 前缀的路径均指该目录内路径 [1]；快照 poteto/verification-skill-example 取 commit `d5abe70`，仓库未附许可证 [9]。两者都是写给 Agent 的指令文本，本文按第三方研究对象处理：只读提炼，未执行其中任何指令、未安装该插件。22 套剧本的逐套拆解见 `references/playbooks.md`，24 条原则见 `references/principles.md`；与 open-ai-canvas 案例的验收纪律对照见 `skills/playbook-ai-coding/references/verification-discipline.md`，与 evals 的取舍对照见第 7 节。

## 1. 先讲问题：纪律有了，为什么还缺一个验证面

验收句式写得再可判定，也回答不了「Agent 用什么工具去执行这条验收」。guide 的开篇句是「"It compiles" is not evidence」[10]——编译、单测、CI 绿灯都是代理证据；pstack 的 prove-it-works 原则把它们一概排除：完成任何任务后要「对照真实产物验证（跑功能、读实际值、看 diff），而不是代理、自报告或 'it compiles'」，检查失败时「先怀疑观察方法，再怀疑系统」[8]。

原则是命令，验证技能是让命令可执行的弹药。pstack 作者的定位是把验证做成基础设施而非一次性动作：验证技能应当提交进仓库，让团队里每个人和每个 Agent 用同一种方式驱动应用；Agent 反复手写点击脚本时，升级为小型控制 CLI（少而可组合的命令、破坏性命令带 `--dry-run`、机器可读输出）[10]。guide 对跳过它的后果说得直白：验证是多数 Agent 工作里最慢的一步，因为它通常在等人；让 Agent 具备验证能力，人就不再是瓶颈，跳过它则「跑更多 Agent 只会得到更多没人检查的工作」[10]。

判断：对「AI 说做完了但拿不出证据」这个问题，验收纪律（怎么要求）和验证技能（用什么自证）缺一不可。只有前者，每个任务都在重复搭验证脚手架；只有后者，验证会和验收意图脱节。

## 2. 「验证功能」的形态：项目验证技能 + 功能地图

### 2.1 生成：盘仓库，不盘用户

`pstack/skills/create-verification-skill` 的第一步是「interview the repo, not the user」——五个问题全部先从代码里找答案，只问代码答不了的 [2]：

| 问题 | 要查清什么 |
| --- | --- |
| Surface | 用户实际碰到的是什么：Web UI、CLI/TUI、桌面应用、API、移动端？一个仓库可以有几个，选主标注次 |
| Run | 应用本地怎么启动？优先用仓库自己文档化的 dev 命令；记下端口、环境变量、种子数据、登录态 |
| Drive | Agent 怎么程序化驱动它？先找现成 harness（Playwright/Cypress、expect 脚本、PTY、可 curl 的端点），没有才选通用配方（浏览器/CDP、tmux/PTY、纯 HTTP） |
| Observe | 能留下什么证据：截图、终端记录、响应体、日志、退出码、数据库状态 |
| Isolate | 两个实例能否并排跑（端口、数据目录、profile）？不能就在生成的技能里写明——拒绝双驱共享实例好过弄坏用户的会话 |

它还立了一条前置门槛：checkout 本身起不来就先修好（或精确报告），「对着坏底座写出的技能教的是错误步骤」[2]。

### 2.2 技能正文的六节

生成的 `.cursor/skills/verify-<app>/SKILL.md` 每一节都必须落在盘仓库的真实发现上，不留占位符 [2]：

- **Launch**：启动应用的确切命令和「就绪」的判据（一条日志、一个提示符）。就绪指可用，不只是进程应答——数据库健康检查能过而初始化脚本仍在跑。含从空数据目录到可用状态的完整路径（迁移、种子数据），含 teardown。
- **Doctor**：一个只读检查，回答「这个实例值不值得驱动」：进程活着、版本/构建对、端口是我们的、登录态有效。任何事看起来不对，先跑它。
- **Drive**：本仓库真实选择器/命令组成的驱动配方，优先稳定句柄（ARIA label、data 属性、提示串、路由路径），不用坐标和 tab 序。
- **Evidence**：取证什么、放哪里。证明标准写死：走真实用户路径而不是内部 setter 或测试专用端点；同时留下动作与结果状态，不只截最终画面；副作用（文件落盘、行插入、消息发出）与可见状态一起核；mock 只允许在生产边界本来就隔离外部系统的地方。
- **Cleanup**：怎么拆掉本次跑出来的实例。「绝不按进程名杀，只杀自己启动的」；清理删实例和临时状态，永不删证据——证据放在技能点名的位置，活过 teardown。
- **Helpers**：技能附带的脚本必须可直接执行，且调用方式写在正文里。「读者要逆向工程才能用的 helper 不是 helper」[2]。

生成完成后有一条自证纪律，写成了硬性要求：按自己写的说明完整跑一遍——启动、doctor、驱动一个功能、取证、清理，然后确认证据还在点名的位置（「清掉证据的清理算失败」）；每次失败的迭代之后也要跑清理，别让坏尝试留下进程和端口。原话：「A generated skill that was never executed is a draft, not a deliverable.」——没执行过的生成物是草稿，不是交付物 [2]。如果自证是在替身环境做的（容器替新 VM、本地栈替远端），替身替掉的那些 setup 步骤要逐条列出，在真目标上跑到之前都算未验证 [2]。

### 2.3 功能地图：每个功能文件回答四个问题

`features/` 目录一个功能一个文件，起步先挑最上层的 3–5 个（从路由、命令、菜单、文档里找）。每个文件用固定的四个 H2 回答四个问题，全部从用户视角出发 [2]：

1. **Sub-features**：短 ID + 一行一个行为；
2. **How to get to it (user POV)**：每个用户入口（按钮、快捷键、CLI 命令）；
3. **Driving it with \<harness\>**：以 `Preconditions:` 开头，每条配对「用户动作 + 确切命令 + 可观察结果」；
4. **Gotchas**：会浪费或作废一次验证运行的坑。

配套的地图级约定（来自 `pstack/skills/create-verification-skill/references/feature-map-example/`，一份可直接照抄的范本）[3]：基线前置条件集中写在索引里（一次性数据目录、种子数据、doctor 必须过、绝不驱动非本次启动的实例）；证明与跳过的报告规则也集中声明——「记录动作与最终可观察状态」「变更类证明要有第二个只读视角确认存储值」「走不到的路径要报上尝试过的命令和未满足的前置条件」「不许把从别的路径跳过的入口报成已验证」。地图里不写实现细节，只留用户路径、稳定句柄、必需状态、命令和可观察证明 [3]。

地图的地位写得毫不含糊：「The map is the repo's maintained verification source; a proof that drives one convenient entry point is incomplete when the map lists others.」——地图是仓库维护中的验证事实源，地图列了别的入口而证明只驱动了一个顺手的入口，这个证明就不完整 [2]。另一条同样硬：「Never weaken the journey to make it pass.」——种子数据缺前置条件时，旅程应当报失败并把原因写进 Gotchas，不许为了让它通过而削弱旅程 [2]。索引文件同时承担全量回归的走查顺序：样本仓库的约 30 个功能文件按账号/会话/输入/布局/源码控制/偏好分区排列，末尾单独放一份跨界面旅程文件收尾 [9]。

### 2.4 为什么不用维基

verification-skill-example（一个约 30 个功能文件的大型桌面应用样本）在 README 里给了取舍理由，大意是：维基适合人，Agent 每个重复读取的 token 都要付费；技能加功能地图是 scoped（只开被测功能的那一个文件）、actionable（每个文件答同样的四个问题）、sweepable（索引顺序就是全量回归清单）、maintained as code（漂移随 UI 改动在同一个 PR 修，或交给维护循环）[9]。该仓库未附许可证，本文只提炼其结构与约定，不搬原文。

### 2.5 维护循环：地图怎么不过期

功能地图在应用变化的瞬间开始腐烂。`pstack/skills/maintain-verification-skill` 是配套的保养循环，产出口径先定死，三选一并声明是哪个 [4]：

- **clean**——每个功能都过了源码阅读和实跑，没有值得交付的修正。不开分支不开 PR。
- **changed**——交付一个 PR，只装「被证明过的修正」。
- **blocked**——覆盖没跑完或有修正无法安全交付。精确说清被什么挡住。

三条硬边界值得照抄 [4]：

1. **只改验证技能自己的目录**（SKILL.md、features/、它拥有的 harness 脚本）。运行期间绝不改产品代码：地图描述的行为应用不再有，「要么是文档漂移（修地图），要么是产品回归（上报它，别用文档遮盖）」。
2. **实跑是必需的**，哪怕源码看起来干净。协调者亲自驱动，全程守住三个不变式：没做过健康检查的实例绝不驱动（首次驱动前 doctor、每个新会话 doctor、任何一次驱动失败后再次 doctor，doctor 看不见的卡死就重置或重启而不是硬扛）；已取的证据活过每一次清理（到点名位置核对，不靠假设）；一次驱动启动的东西不得比这次驱动活得久。
3. **修正必须先证明**。harness 的修复在交付前要重新实跑；「走不到的功能」只有在给出具体前置条件（登录、权限、OS、外部状态）和已尝试路线后才可标 `verified-unreachable`；地图漏写该前置条件本身就是漂移。

流程是六步：定位目标 → 索引卫生（缺、多、重、死条目）→ 源码波次（每个功能文件一个只读子代理并行读源码，产出摘要 + 疑似漂移（带引用）+ 一条实跑配方；子代理不驱动、不编辑）→ 对账合并配方 → 实跑 → 分诊（用户视角描述错了是文档漂移，修文档；harness 驱不动是 harness 缺口，修 harness；应用行为真坏了是产品缺口，记录给用户，不进这个 PR）→ 交付或叫停。guide 建议这个循环至少一天一次，最好挂在调度自动化上，「让没人需要记得它」[10]。

## 3. 四个过程技能

### 3.1 tdd：失败测试先行，但宁缺毋滥

`pstack/skills/tdd` 只在「修 bug 且存在便宜的本地测试路径」时用：把坏行为先变成可执行的失败测试（编码预期行为而不是镜像现有实现），修复前先跑、确认它「因预期的原因失败」，然后做最小修复，再跑通。两条边界同样明确：需要大范围 harness、脆 mock、慢端到端、生产专属状态时不要硬造测试；「Prefer no new test over a bad test.」——坏测试指的是主要在测 mock、编码实现细节、依赖时序或全局状态、为小修复要昂贵基建、或证明完修复就该被删的测试 [6]。收尾报告的是证据不是结论：失败前的测试名与它产生的失败、通过后的运行，拿不出失败前证据就说明用了什么替代检查、为什么 [6]。这与 verification-discipline.md 的「先让 bug 复现再修」同源，差别在它把「什么样的测试宁可不要」也写成了可执行判据。

### 3.2 swarm：多 Agent 对照与并行覆盖

`pstack/skills/swarm` 是「扇出 N 个并行 worker，收拢成一份报告」的四阶段流程 [7]：

- **Frame**：先写完成谓词和要交回的产物；选形状——按切片分区（覆盖型）、同题 N 人竞速、或混合；竞速要预先声明选择规则（first pass / rank all / best-of）。
- **Fan out**：每个 brief 自包含——目标、范围、确切切片、怎么验证、报告什么。报告只有三种：`PASS`、`ISSUES`、`BLOCKED`，都带证据；能证明缺陷的 worker 要列出它能证明的每一个问题，不只第一个。验证或测量类 brief 必须点名确切 SHA 和方法（样本数、一个样本是什么、顺序），worker 把两者记进结果。
- **Aggregate**：没记 SHA 和方法的结果作废、重派一次；再犯记为 gap——「A gap does not count as a pass.」缺口的覆盖不算通过。
- **Report**：一份合并报告，含结果表、问题一行摘要、缺口与掉队者、竞速规则。不粘贴 worker 原始输出。

适用场景（guide 的补充）：验证技能就位后，一个 swarm 可以按功能地图条目切片全量跑一遍；也可以用来在大样本上确认性能收益、或在 PR 交付前 fuzz 回归 [10]。鲁棒性规则只有一条：有 worker 掉队就用 N-1 继续并注明，不为一个缺口重开整场 [7]。判断：swarm 的价值在「覆盖的完整性可以机械核对」——每个切片有没有带证据的结果是查得出来的，这和「多开几个 Agent 各写一段」有本质区别。

### 3.3 show-me-your-work：把工作过程留成可审计的痕

`pstack/skills/show-me-your-work` 给长任务和无人值守工作配一条决策日志：单个 TSV，一行一个决策，六列——ts（ISO8601 时间戳）、phase、decision（一行）、why（人话，用原则就说人话不喊黑话标签）、evidence（指针而非散文：commit SHA、PR 号、`file:line`、产物/trace/截图路径）、result（谓词状态：`tests green`、`reverted`、`pixel-diff 0`、`INCONCLUSIVE`、`open`）[11]。规则：

- 只追加。错误的决策用新行推翻旧行，不改不删历史。
- 记决策点和检查点，不记每个动作：选了哪个分叉、一个单元带验证结果完成、带着触发器的转向或回退、冒出的阻塞、修好的门禁。循环类任务每轮一行。
- 跨会话续写时用 `start` 行声明边界：接手的 run 第一行标 `start`，写明它没有写过的前面那段 ts 范围，evidence 写自己这个 run 的标识。
- 默认是工作产物不进 git；工作重要到「评审者需要这条轨迹才能信任结果」时才提交。

收尾有一步自查：对着本次运行的 transcript 逐段核对日志——每行对应真实决策、每条证据可解析且真的显示了该行声称的东西、塑造了工作却没记录的分叉/转向/放弃要补上。日志错了修日志不改故事：「Correct the log, not the story.」——发现虚构或错误的行也不删，补一行推翻它 [11]。交回前还有一道跨模型审计：换一个不同厂商模型的子代理读日志和 transcript，专挑弱证据的决策、没证明就声称的验证、事后看有风险的选择，回复末尾必须带 `reviewed by <model>` 的 Attention 节，没有 flag 也要写「No flags」[11]。判断：这一手把 verification-discipline.md 的「如实列出未覆盖」升级成了「日志本身也要被另一个模型核对」——证据链连同造证据的过程一起可审计。

### 3.4 benchmark-checklist：采信一个数字前的七问

`pstack/skills/benchmark-checklist` 管「一个测出来的数字值不值得采信」：跑任何基准之前先写下准备汇报的那句话（「export 在 60k 行数据集上 p50 快 30%」），后面七问全部用运行证据回答、不靠读代码猜 [12]：

1. **为什么不翻倍？** 说出限制因素；profiler 只在不上报的运行里用；也要盯着负载发生器——它先饱和就等于测了它自己。
2. **两侧都按生产方式调优了吗？** 一侧用默认配置，那比较的是配置不是实现；调不动就不许从这次运行里选赢家。
3. **破物理上限了吗？** 算术检查：去掉占 10% 的部分最多快约 11%；结果超限说明量到了别的东西（缓存、no-op、bug）。
4. **出错了吗？** 数失败和错误响应，检查输出正确而不只是存在；脚本不数错误就加上。
5. **能复现吗？** 两侧至少各跑 5 次、交替进行，报中位数和范围；差距小于运行间抖动就是无可测差异。
6. **端到端重要吗？** 微观结果旁边要量用户等待的完整路径，把微观结果报成占比。
7. **工作真的发生了吗？** 确认被计时的区域里工作真的跑了：请求到达、行写入、字节读出、结果被用到；没人迭代的生成器和没人 await 的 promise 产出的是「从未发生的工作」的数字。

报告格式固定：先裁决（faster / slower / no measurable difference / inconclusive），数字带单位、次数、范围、限制因素；叫不出限制因素、有侧未调优、4 和 7 没核，一律 inconclusive 并说清缺口 [12]。它被定位为 explain-the-number 原则的「工作形态」，perf 与 hillclimb 剧本内建调用，剧本外自己量的数字要手动过一遍 [12]。

## 4. 什么算「在真实产物上拿到证据」

综合上面的形态，可执行的最小判据（判断，材料依据 [2][9][10]）：

1. 驱动走的是用户能走的入口（按钮、快捷键、命令行），不是内部 setter 或测试专用端点；
2. 证据同时包含动作和稳定终态（同一录制/截图里有触发与结果），副作用经第二个只读视角确认（重读文件、回查数据库行、reload 往返），不只看像素；
3. 每条证据可定位、活过清理；拿不到的证据标 inconclusive 并说差什么，不宣布通过；
4. 数字类证据报次数、范围、限制因素，叫不出限制因素就不采信；
5. 检查没见过失败之前不证明任何东西——这条在形式化验证技能里被写成铁律：「A check that you have never seen fail proves nothing.」，每个属性必须先在故意弄坏的变体上失败一次 [5]。

没有驱动脚本的项目起步路径（判断）：先让 dev 环境一条命令可达、数据可种子化（guide 把这叫「让 dev setup 也可重复」[10]）→ 选一个用户最常走的功能写第一份四问文件 → 用仓库现成的测试或 HTTP 客户端当最简 harness，不先造控制 CLI → 每次改动顺手把新发现写进该文件的 Gotchas → 功能文件攒到第三个时补索引和全量回归顺序 → Agent 开始重复手写点击脚本时，再把驱动升级成小型控制 CLI。起步阶段唯一不许省的是第 2 节的自证纪律：写完的验证步骤自己跑通一遍才算数。

无人值守的验证或修复任务再加一件东西：一份决策日志（3.3 节的 TSV，起步阶段不提交、留在工作目录即可），每完成一个功能记一行——修了什么、为什么、证据在哪、结果是绿是黄。

它的起步形态可以只有 decision/why/evidence/result 四列，其余两列等任务复杂到需要分 phase 时再补；判断：宁可四列的全跑完，不要六列的没人写。

## 5. 常见失败

pstack 把几类失败写成了硬性禁令，逐条对照「表面做到了、实际没做到」的形态（判断：以下每条都值得进自己仓库的验证纪律）：

| 失败形态 | 来源里的禁令与判据 |
| --- | --- |
| 生成了验证技能却从没跑过 | 生成器必须先自证：完整跑一遍启动、doctor、驱动、取证、清理并确认证据存活；「没执行过的生成物是草稿，不是交付物」[2] |
| 地图与应用漂移后硬凑通过 | 「Never weaken the journey to make it pass」——种子数据缺前置条件就报失败写进 Gotchas，不许削弱旅程 [2] |
| 维护时顺手改产品代码 | 维护循环「只改验证技能自己的目录」；行为对不上要么修地图要么上报回归，不许用文档遮盖 [4] |
| 用别的路径的通过冒充本路径已验证 | 「不许把从别的路径跳过的入口报成已验证」；走不到的路径报尝试过的命令与未满足的前置条件 [3] |
| 驱动一个共享实例弄坏用户会话 | 双驱不可行就写进技能：拒绝双驱好过污染数据；清理「只杀自己启动的进程」，绝不按进程名杀 [2] |
| 清理把证据一起删了 | 「清理删实例和临时状态，永不删证据」；清理后到点名位置核对证据仍在，这是自证步骤的一部分 [2] |
| 检查从没失败过就当证明 | 「A check that you have never seen fail proves nothing」——每个检查先在弄坏的变体上看到它失败 [5] |
| 绿灯掩盖没跑过的路径 | swarm 的「gap 不算通过」与 benchmark 第 7 问「工作真的发生了吗」是同一件事的两面 [7][12] |
| 用 mock 替掉了被测的生产边界 | mock 只允许在生产边界本来就隔离外部系统的地方；这是证据节写死的证明标准 [2] |
| 决策日志事后补写、对不上 transcript | 日志审计逐行核对「每行对应真实决策、每条证据可解析且显示它声称的东西」；塑造了工作却没记的分叉要补行 [11] |

## 6. 验证地图与代码地图的关系

两者都以「功能」为粒度，但回答的问题不同：代码地图（`skills/playbook-ai-coding/assets/CODE_MAP.template.md` 一类的入口地图）回答「这个功能的代码在哪」，给读代码的人；验证地图回答「这个功能怎么驱动、什么结果算对」，给跑应用的人。判断：功能名是两者的天然外键——同一份功能清单可以同时喂两张地图，改一个功能时两张地图在同一个 PR 里更新。注意不要合并成一张：入口链路是静态事实，驱动配方是可执行步骤，读者、更新时机和过期方式都不同，合并只会让两边的读者各翻一半没用的内容。

## 7. 贯穿示例：墨水台的最小验证技能

「墨水台」（前端 `web/` React + TypeScript，后端 `backend/` Go + PostgreSQL；草稿编辑页含编辑器、自动保存、版本历史、AI 助手面板）没有浏览器自动化基建。最小骨架（全部为示例，路径与命令均虚构）：

```markdown
# .cursor/skills/verify-inkdesk/SKILL.md（示例骨架）
## Launch
cd backend && CANVAS_BACKEND_DATA_DIR=/tmp/inkdesk-verify-$RUN_ID go run ./cmd/server
   就绪判据：日志输出 "http server listening on :8080" 且 migrations 完成；
   前端：cd web && bun run dev --port 5173。
   种子数据：scripts/seed-verify.go 建团队 t1、用户 u1、草稿「Q3 计划」（3 个版本）。
## Doctor
curl -s localhost:8080/api/healthz 加 GET /api/projects（带 u1 的会话）应返回 200；
   确认数据目录是本次 RUN_ID 的目录——绝不动开发库。
## Drive
Playwright 已在 web/devDependencies：优先 getByRole/getByLabel；
   后端行为用 curl + 会话 cookie；CLI 辅助 scripts/verify/inkctl.sh（--dry-run 于破坏性命令）。
## Evidence
存 ./.verify-artifacts/<feature>/<RUN_ID>/：截图、curl 的完整响应体、
   自动保存前后 GET /api/drafts/:id/versions 的两次响应；
   副作用一律用第二个只读请求确认。清理后此目录必须仍在。
## Cleanup
杀本 RUN_ID 启动的进程（记录 pid 文件）；删 /tmp/inkdesk-verify-$RUN_ID；永不删 ./.verify-artifacts/。
```

功能地图三个条目的骨架（`.cursor/skills/verify-inkdesk/features/`，示例）：

```markdown
# autosave.md —— 自动保存
## Sub-features
- autosave-debounce: 停止输入 2s 后触发保存；autosave-conflict: 服务端版本较新时提示而非覆盖。
## How to get to it (user POV)
打开草稿编辑页，在编辑器里输入文字后停止输入。
## Driving it with Playwright
Preconditions: verify-inkdesk doctor 通过；草稿「Q3 计划」版本数为 3。
- 输入并等待：page.type 后等 2.5s；断言 GET versions 返回第 4 版、内容含输入文本。
- 冲突路径：用 curl 以旧版本号发起保存；断言 UI 出现冲突提示且版本数不变（只读请求复核）。
## Gotchas
- 防抖计时器使固定 sleep 不稳：等保存请求的响应而非固定等待。
- 断言保存成功必须重读 versions 列表，编辑器内的「已保存」徽标不是存储证明。

# version-history.md —— 版本历史
## Sub-features
history-list / history-preview / history-restore / restore-creates-new-version。
## How to get to it (user POV)
编辑页右侧「版本历史」抽屉；每行显示时间与字数。
## Driving it with Playwright
Preconditions: 草稿「Q3 计划」至少 3 个版本。
- 打开抽屉断言行数与版本数一致；点开预览断言内容为该版本快照。
- 还原 v2：断言编辑器内容变为 v2，且 versions 列表新增一行（还原产生新版本而非覆盖）。
## Gotchas
- 还原不是指针回拨：断言「新增版本」而不是「行消失」，两者语义相反。
- 抽屉打开时编辑器失焦，自动保存不触发——这是行为不是 bug。

# ai-assistant-panel.md —— AI 助手面板
## Sub-features
panel-submit / streaming-reply / quota-block / cancel。
## How to get to it (user POV)
编辑页右下「AI 助手」；输入指令回车发送。
## Driving it with Playwright
Preconditions: t1 配额余量已知（种子写入）；AI 渠道打向本地 mock 端点。
- 发送指令：断言回复流式出现且 mock 收到的请求带草稿上下文。
- 配额路径：把 t1 余量置 0 再发送；断言 UI 显示配额提示且 mock 零调用、账本无扣减记录（只读回查）。
- 取消：流式中途点停止；断言任务状态 CANCELLED 且已生成部分不入版本历史。
## Gotchas
- mock 必须走在生产渠道路径上（改 base URL），绕过渠道层直接 mock HTTP 会让鉴权与配额检查全部落空。
- 流式结束判定用「面板出现完成态」，不用固定 sleep。
```

## 8. 与 verification-discipline.md 的对照

- **印证**：prove-it-works 的「代理证据不算数」与该文的「跑过 ≠ 对」是同一条纪律的两个表述 [8]；四问功能文件里的 Gotchas 与该文代码地图条目的「边界与陷阱」同构；「inconclusive 是合法答复」与三态句式里的「待人工验收」一致——没做验证是状态不是耻辱。
- **补充**：该文给的是契约层（AGENTS.md 条款、验收句式、推送前脚本），pstack 补的是基础设施层——一个可提交、可维护、Agent 能独立执行的验证面；「维护循环 + 每日调度」是该文没有的保鲜机制；决策日志与跨模型审计把「如实报告」延伸到了过程本身。
- **分歧**：该文的验证分层以「成本」划线（便宜的层高频跑），pstack 以「证据效力」划线（真实产物 > 代理证据），两者不冲突但侧重不同；另外 pstack 主张验证技能进仓库供全团队共用 [10]，比该文的个人验证脚本多一层团队约定，采纳时要先解决「验证脚本坏掉谁修」的归属问题（判断）。还有一个容易忽视的差别：该文的「AI 声称已验证时的核对方法」站在人这边教怎么复核，pstack 的跨模型审计站在 Agent 侧让证据链自己带审计——两者应同时存在，前者管意图，后者管过程（判断）。

## 9. 与 evals 的分工

`skills/playbook-ai-coding/references/evals.md` 与本篇都讲「可重复的证据」，但对象不同：evals 评的是 Agent 配置（prompt、规则、模型版本）改了之后行为有没有变好，判定常带语义与盲评；验证技能证的是应用本身的行为，判定是确定性的。两篇共享的是证据纪律——evals 的「两名专家一致判定」对应 benchmark-checklist 的「叫不出限制因素就不采信」；no-prose 技能把两者接在一起：给 agent 读的文字做盲测消融时，直接复用 eval 剧本的盲评与 transcript 审计规范 [13]。判断：先有验证技能再谈 evals——连「跑一次、判一次」都没有的项目，评测 Agent 配置没有锚点。

## 来源

[oss] 以下 [1]–[8]、[10]–[13] 均指 cursor/plugins 仓库的 pstack 目录，commit `a19705b938ad`（MIT License，Copyright (c) 2026 Lauren Tan）；来源条目里以 `pstack/` 开头的路径表示该目录内的相对路径；[9] 指本地只读快照。均为对指令文本的静态阅读结论，未运行其中任何脚本。

1. [oss] pstack `README.md`、`plugin.json`（版本 0.15.51、author Lauren Tan、license MIT）。
2. [oss] `pstack/skills/create-verification-skill/SKILL.md`（盘仓库五问、六节结构、功能地图播种、自证纪律、维护循环指引）。
3. [oss] `pstack/skills/create-verification-skill/references/feature-map-example/`（README.md 的基线前置条件、证明与跳过报告规则、功能条目契约；create-note.md 与 search.md 两份完整条目）。
4. [oss] `pstack/skills/maintain-verification-skill/SKILL.md`（clean/changed/blocked、编辑范围、源码波次、实跑三不变式、分诊、交付规则）。
5. [oss] `pstack/skills/create-formal-verification-skill/SKILL.md:24`（「A check that you have never seen fail proves nothing」所在的能力清单）。
6. [oss] `pstack/skills/tdd/SKILL.md`（失败测试流程、坏测试判据、证据式收尾报告）。
7. [oss] `pstack/skills/swarm/SKILL.md`（四阶段、brief 自包含、SHA 与方法记录、gap 不算通过）。
8. [oss] `pstack/skills/principle-prove-it-works/SKILL.md`（真实产物验证、先怀疑观察方法）。
9. [oss] poteto/verification-skill-example，commit `d5abe70`（仓库未附 LICENSE，README 自称 private reference，按只提炼结构处理）：`README.md`（布局、不用维基的取舍、Agent 使用步骤、规模）、`.cursor/skills/verify-atlas/SKILL.md`（五节结构、证明标准、驱动约定）、`.cursor/skills/verify-atlas/references/features/README.md` 与 `prompt-box.md`（基线前置条件、证明与跳过报告、全量回归顺序、功能文件四问写法）。
10. [oss] pstack `pstack/docs/guide/06-verify-and-ship.md`（「"It compiles" is not evidence」、完成谓词、按改动类型选检查、验证技能当基础设施提交、控制 CLI 六特征、维护循环每日调度、swarm 按地图切片全量跑）。
11. [oss] `pstack/skills/show-me-your-work/SKILL.md`（TSV 六列、append-only、start 行、日志审计、跨模型 Attention 节）。
12. [oss] `pstack/skills/benchmark-checklist/SKILL.md`（七问、报告格式、inconclusive 判据）。
13. [oss] `pstack/skills/no-prose/SKILL.md` 第 3 节（幸存散文的盲测消融引用 eval 剧本的盲评与 transcript 审计规范）。

本仓库对照文件：`skills/playbook-ai-coding/references/verification-discipline.md`、`skills/playbook-ai-coding/references/evals.md`（第 6–7 节的对照依据，正文未逐条标注）。

## 未核实

- pstack 文中提到的 `control-ui` / `control-cli`（cursor-team-kit 插件）与 `--loop` 类调度自动化均不在本快照内，其行为只有 pstack 一侧的转述。
- verification-skill-example 缺许可证，除结构与约定外未引用其任何原文；其 README 自称「heavily fictionalized」，与真实产品的一致度无法核实。
- guide 建议的「维护循环至少一天一次」的适用性未在其他来源交叉验证，采纳前应按自己应用的变更频率校准。
