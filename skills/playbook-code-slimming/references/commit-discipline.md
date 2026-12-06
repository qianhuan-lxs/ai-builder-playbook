# 提交纪律：deepseek-harness 的提交历史怎么维持

> 解决什么问题：一套人和 Agent 半年后还能复查的提交历史——说明写什么、粒度切多大、测试和文档怎么随行、决策何时入史——靠什么纪律维持。
> 何时读：给团队或个人项目定提交规范时；发现自己的仓库回答不了「这行代码当年为什么这么改」时。

基线：仓库 `deepseek-ai/deepseek-harness`（MIT），快照 master @ 841f76d3c51966375ebed9b25512ebce4ac02079（清单导出时间 2026-11-28T12:36:09Z）。`路径:行号` 相对快照根目录，只对该 commit 有效。提交数据于核对时从 GitHub 导出。

## 1 规模与节奏

统计方法（可复算）：

- 底稿 A：全量 30,122 条提交说明，列依次为 sha、作者时间、提交者时间、作者、父提交数、说明，说明内的换行已折叠为占位符。按制表符拆列；第 6 列起全部视为说明，防止说明正文里出现制表符时错位。
- 底稿 B：「每 100 条抽 1 条」的 302 行粒度样本（列：sha、新增行、删除行、总变更、文件数），其中 1 行取数失败已剔除，有效样本 301 条。与底稿 A 按 sha 关联后：merge 提交 94 条、文件数被截断为 300 的 1 条、普通提交 206 条。
- 类型识别：正则 `^([a-z]+)(\([^)]*\))?(!?): `，不匹配则记为「无约定前缀」。
- 分位数：排序后取第 `ceil(q*n)` 位；节奏按作者时间统计 [3][4]。

总量与速度：

- 30,122 条提交，作者时间从 2026-06-10 到 2026-11-28，约五个半月（172 天），日均约 175 条 [3]。
- 72 个作者；前三名合计占 46.4%（6,955 / 3,897 / 3,128 条），前十名占 78.3% [3]。
- merge 提交（父提交数大于 1）10,771 条，占 35.8% [3]。

月度节奏（作者时间）[3]：

| 月份 | 提交数 |
| --- | --- |
| 2026-06（自 10 日起） | 585 |
| 2026-07 | 8,297 |
| 2026-08 | 6,197 |
| 2026-09 | 6,131 |
| 2026-10 | 4,714 |
| 2026-11（至 28 日） | 4,198 |

7 月的峰值出现在仓库公开的最初一个整月；此后每月稳定在四千到六千条，没有断崖。判断：这说明节奏由工作流（并行的分支与 Agent）承载，不依赖个别冲刺。

读这些基数时注意三点：

- 这是一个多 Agent 并行的仓库（35.8% 的 merge、72 个作者、`codex/`/`worktree/` 分支前缀都指向这一点），个人项目照搬它的绝对速度没有意义，要看结构。
- fix:test:docs:feat 的比例形态比总量更可迁移；它回答「一个健康仓库的时间花在哪」。
- 约定式覆盖率的分母剔除了 merge——merge 提交沿用 Git 默认格式，不算失守。

类型分布（占全部提交）[3]：

| 类型 | 条数 | 占比 | 类型 | 条数 | 占比 |
| --- | --- | --- | --- | --- | --- |
| fix | 6,876 | 22.8% | ci | 279 | 0.9% |
| test | 3,585 | 11.9% | perf | 229 | 0.8% |
| docs | 2,865 | 9.5% | release | 88 | 0.3% |
| feat | 2,191 | 7.3% | style | 77 | 0.3% |
| refactor | 1,494 | 5.0% | build | 67 | 0.2% |
| chore | 502 | 1.7% | revert | 53 | 0.2% |

（另有 `merge:` 前缀 121 条等长尾；非 merge 提交共 19,351 条。）fix、test、docs 都明显高于 feat，§4 专门解释。

约定式覆盖：非 merge 提交中 95.3% 带 `type(scope): ` 前缀；不带前缀的 902 条（4.7%）多为杂项说明与手写合并说明 [3]。反过来，217 条 merge 提交却被标上了约定前缀——其中就有 §2 的反例「`chore: merge master into …`」[3]。breaking 变更用 `!` 标记（`refactor!` 17 条、`feat!` 15 条）[3]。

scope：共 760 个不同 scope，前五名 web（1,922）、client（725）、cua（672）、desktop（555）、subagent（509），随后是 session、ci、ptc、llm、tools、subprocess 等 [3]。scope 基本就是一个包名或产品子域；跨包改动用逗号组合，如 `fix(tool-ask-user,tool-workflow)` 一条把两个工具包的错误分类统一 [10]。

正文：40.8% 的提交说明带正文；剔除 merge 后为 36.3%。正文长度中位数 265 字符、九成分位 980 字符；说明总长中位数 78 字符——一行说明是常态，正文是例外，但例外出现得非常规律。带 `Refs/Fixes/Closes #issue` 的只有 1.9%：上下文主要内联在正文里，而不是寄存在 issue 里 [3]。

## 2 提交说明怎么写

约定（自底稿归纳 [3]）：

- 类型即意图：feat / fix / refactor / perf / test / docs / ci / chore / release / revert / vendor，与常见约定式提交一致。
- scope 即归属：一个包名或子域；组合 scope 表达跨包。
- 正文写三类信息：动机或根因（这个 bug 的机制是什么）、行为决定（做了什么、放弃了什么）、配套证据（哪个测试、README、决策笔记、快照随行）。
- merge 提交用 Git 默认格式（`Merge branch 'X' into Y` / `Merge pull request #N from …`），冲突文件清单留在正文，不另写说明。

好例五条（要点转述，永久链接见来源 [6][7][8][9][10]）：

1. `feat(agent-loop)` 配置驱动的会话恢复 [6]：正文先给机制（config 里的 `resumeSessionId` 让 agent 续接持久化会话而不是开新会话），再给边界（id 缺失或不可读时告警且不启动 agent），最后给证据（一个真 API 的 resume e2e 证明跨进程连续性）。动机、边界、证据各占两三行。
2. `fix(scripts)` manifest 路径归一化 [7]：根因（Node 的 globSync 在 Windows 返回反斜杠路径，前缀匹配失败）、后果（dev 区清单被静默错分层）、修法（入口处归一化为正斜杠）三句讲完，一句废话没有。
3. `fix(acp)` 保留无终结记录的失败 [8]：先写两种失败形态（turn/start 追加失败报了旧的完成态；turn/end 追加失败被当成取消），再写保留策略（活跃失败被后续终结事件取代），最后一句「加确定性回归，两条在此改动前都复现失败」——回归测试本身就是证据。
4. `fix(ui-agent-preset)` 恢复 Creator 入口 [9]：指认引入回归的重构提交（哈希），选择性恢复（名册卡片、帮助与选择行恢复；删除与定位操作明确不恢复，因为注册表只暴露 `list` 和 `select`），并交代 spec 覆盖四条路径。恢复什么、不恢复什么、为什么，全在正文里。
5. `feat(cua)` 把 Computer Use 作为 MCP 服务开放 [10]：99 个文件的大功能，正文仍写清产品动机（训练数据应来自多个 harness）、所有权决定（一条 stdio 连接拥有一个 Agent，创建先于传输层打开）、客户端实测预算（某客户端只转发前 4,096 字符的工具描述，所以 API 参考放进首个结果）。决策笔记三件套、e2e、期望输出在同一提交 [5]。

好例的共同结构（判断）：第一句定位行为差异，中间给机制或所有权决定，结尾点名随行的证据。没有一个好例靠「更新代码」「优化逻辑」这类不可证伪的动词存活。

正文里还常见一类「诚实声明」，值得单独学 [3]：

- 「Not exercised on a Windows desktop. On macOS the row was forced on through a profile patch…」——明确写出验证了什么平台、没验证什么平台、用变通方式验证到了哪一步。
- 「Both failed before this change」——回归测试在改动前确实失败，证据可复算 [8]。
- 「record mode skips the lane anyway, so the probe stays inert there」——顺手交代这条改动在录制模式下不生效，防止读者误判影响面。

这类句子不增加行数负担，但把「我验证了什么」从口头承诺变成可检查的文字。

反例三条（永久链接见来源 [11][12][13]）：

1. `chore: run primary CI before push` [11]——说明不承载任何信息，读者只能点进 diff。它的存在说明说明质量靠习惯而非门禁：这个仓库也没有「说明质量」的机器守卫。
2. `chore: merge master into account provider branch` [12]——merge 提交却标了 `chore:`，类型语义被污染。这类「merge 带约定前缀」共 217 条 [3]。
3. `🐛 fix(session): …` [13]——emoji 前缀破坏按类型做的机器解析。此类破坏一致性的提交是少数派，但不是零。

几类例行提交的说明形态 [3]：

- `release(dsh): 0.2.2-alpha.2`——说明就是版本号，版本号由脚本 bump（`package.json:219-221`）[2]。
- `release(vendor): cordis 4.2.0-alpha.1, cosmokit 1.10.0-alpha.1, …`——vendor 一族单独发版，一条提交列全所有包版本。
- `docs(notes): propose stable API policy` 加一行 issue 引用——提案的正文在笔记文件里，提交说明只负责定位它。
- `test(scripts)` 修 flaky 超时预算——正文给出测量依据（套件实际需要多少秒、在哪个平台观察到超时）。

正文提及率佐证习惯：feat 正文 14% 提到文档/快照/决策笔记，fix 正文 18% 提到回归/测试/spec [3]。不是每条都写散文，而是「有值得记录的决定才写」——README、快照、决策笔记的更新是随提交走的义务（见 §4），正文只是把「这次改了哪些配套」点名出来。

## 3 提交粒度

抽样粒度（301 条有效样本；剔除 94 条 merge 和 1 条文件数截断后余 206 条普通提交）[4]：

| 指标 | p50 | p90 | p99 | max |
| --- | --- | --- | --- | --- |
| 新增行 | 44 | 488 | 3,442 | 15,378 |
| 删除行 | 15 | 221 | 1,156 | 5,064 |
| 总变更行 | 67 | 953 | 4,887 | 15,393 |
| 文件数 | 7 | 42 | 99 | 140 |

「文件数=300」是数据源的文件列表上限截断，不代表恰好改了 300 个文件；截断出现在 merge 与个别大提交上（见下文极端值）[4]。

抽样构成决定了这些数字的适用范围：

- 94 条 merge 不计入下表的分位数——merge 的 diff 相对第一父提交展开，行数反映的是「分支吸收了多少外部工作」，不是变更制作本身。
- 每 100 条抽 1 的系统抽样对「按时间聚集的批量操作」（如一次 vendored 更新会连续占用多个样本位）不敏感，但小类型的条数（chore 3、ci 4）不足以支撑比率结论。
- 若要复算：对同一 commit 范围重新导出后，先按父提交数剔除 merge，再算分位数即可对上本文表格。

按类型的粒度（普通提交抽样，条数即样本量）[4]：

| 类型 | 条数 | 总变更 p50 | 总变更 p90 | 文件数 p50 | 净删除占比 |
| --- | --- | --- | --- | --- | --- |
| fix | 78 | 79 | 454 | 7 | 10% |
| test | 38 | 16 | 185 | 2 | 24% |
| feat | 31 | 519 | 4,028 | 20 | 6% |
| docs | 25 | 18 | 110 | 3 | 20% |
| refactor | 13 | 412 | 2,077 | 22 | 31% |
| ci | 4 | 26 | 884 | 2 | 0% |
| chore | 3 | 4 | 14 | 1 | 33% |

类型样本小（refactor 13、chore 3），比例只看趋势。能读出的形态：test 和 docs 是最小的一类提交（中位数 16–18 行、2–3 个文件）；feat 中位数最大（519 行）且净删除占比最低——功能以「加」为主；refactor 的净删除占比最高（31%）——重构提交里删代码是常态。

净删除提交（删除行大于新增行）占普通提交的 15.0%；总变更不少于 20 行的净删除占 10.7% [4]。普通提交里的净删除样例（自抽样）[4]：

- `feat(creator)` 把持久插件迁到插件管理器：+2,168/-2,719，净 -551 行——新功能同时删掉旧路径。
- `fix(web)` 把 web 提供商的开关收敛到模型路由：+283/-700，净 -417 行。
- `fix(boot)` 稳定 profile 模块回退：+12/-235，净 -223 行。
- `test(web)` 重录 golden：+0/-74，纯删除。

极端值要单独说，不能混进「粒度大」的结论：

- vendored 源码合并是最大绝对值的来源：一条 vendored cordis 更新的 merge 提交 +377,301/-697,316（文件数截断为 300）[14][4]。这类行数是「引入外部源码副本」，不是人写的变更；该仓库用 `vendor/` 目录和专门的 `release(vendor)` 提交类型把这类流量隔离出去（`AGENTS.md:191-193`）[1]。
- 最大净删除来自 refactor：把 ACP bridge 缩回自动化协议的一条提交 +3,879/-21,324（净 -17,445 行，文件数同样触到截断），同时批量修正散布的决策笔记引用 [15][5]。
- 工具链切换（迁 pnpm，+4,697/-5,064、46 文件）与新子系统（typert 类型管线 +15,378、84 文件）是另外两类大提交 [4]。

判断：可学的不是「提交都很小」，而是「常规提交小（中位数 67 行、7 个文件），大改动只出现在三类——新子系统、删代码的 refactor、机械同步」，且三类都不伪装成常规提交。中型改动（p90 约 950 行）也基本能在一个说明里讲清单一目的。

## 4 为什么 fix、test、docs 都比 feat 多

三个机制，各有证据：

**第一层：功能提交自带测试和文档。** 用 gh api 抽查：`feat(workflow)` 一条 12 文件、+48/-36 的提交里同时有行为 spec、README 三件套和 i18n 侧车 [19][5]；`feat(cua)` 一条 99 文件的提交里同时有决策笔记三件套、e2e、期望输出和清单 [10][5]。仓库规则也这么要求：非平凡的模型/用户可见改动更新录制的会话快照（`AGENTS.md:163`），TypeScript 与 Python SDK 的期望输出同 PR 更新（`AGENTS.md:166`），文档随每次代码改动走（`AGENTS.md:185`）[1]。

**第二层：独立的 test/docs 提交另有分工，而且都很小。** 抽样里 test 提交中位数 16 行、2 个文件；docs 提交 18 行、3 个文件 [4]。test 提交的典型形态：

- 补一条行为场景（`test(panel)` 让剩余浏览器场景从新的面板入口打开子代理，因为旧入口删了）。
- 对齐 merge 后的 golden（`test(acp)` 合并后刷新两处 fixture，说明写明哪侧来自本分支、哪侧来自 master）。
- 修 flaky 的预算（`test(scripts)` 把 15 秒的 describe 级超时对齐到覆盖流水线实际给的 90 秒，并引用 issue）。

docs 提交的典型形态是决策记录的生命周期：`docs(notes)` 类提交共 116 条，说明首词分布 record=27、archive=6、propose=4、retire=2，对应提案、实现、归档各成提交 [3]。提案→实现→归档走完一轮，至少三笔 `docs(notes)` 提交；笔记文件本身怎么写是另一个话题（技能 `playbook-ai-coding` 的 agent-notes-and-skills.md）。

**第三层：修 bug 是日常主旋律。** fix 占 22.8%，其中 18% 的正文明确提到回归/测试/spec [3]；覆盖率门是每文件 100%（`AGENTS.md:89`）[1]，删测试或绕过覆盖过不了 CI，所以每个修复必须带着能失败的测试落地。

抽查一条完整链（cua-mcp，2026-11-09 至 11-13 之间）：`feat` 开功能（99 文件）[10] → `feat` 迭代（低层 handler 承载工具注册，正文记录决策笔记里的实测预算）[16] → `fix` 收尾（拒绝未列出的工具、失败时也释放 Agent，顺手删掉未使用的 zod 依赖、同步更新决策笔记与测试）[17] → 文档补充 → PR merge [18]。功能在分支上以多个自带证据的提交推进，测试和文档不是事后补的独立提交。

另一条 workflow 链同构：`feat(workflow)` 给取消/失败的运行补结构化错误码（同一提交带 spec 与 README，[19]）→ `fix(workflow)` 保留终结运行的 fatal 语义（[21]）→ `test(workflow-ptc)` 对齐 fixture 里更名后的字段（[22]）。feature、fix、test 三类提交在几天内围绕同一行为接力。

判断：fix/test/docs 高于 feat 不是「测试和文档被拆出去单独提交」的统计假象，而是「功能内嵌证据」+「决策记录生命周期各成小提交」+「修复驱动的日常节奏」三层叠加。feat 只占 7.3% 也和产品处在快速演进期一致：五个多月里两成多的提交在修 bug。这个模式是普遍的——两条抽查链（cua-mcp、workflow）相隔一个月、不同作者，形态一致。抄作业的重点在第一层：测试和文档跟功能同一提交落地；独立提交只留给补场景、对齐 golden 和决策记录。

这个模式也有边界，照抄前要想清楚：

- 「功能内嵌证据」依赖测试跑得快、golden 可以确定性重放。如果一条功能提交要等 40 分钟的端到端套件，「同一提交带测试」会拖慢节奏，那时退到「同一 PR、相邻提交」仍然保住可回溯性。
- 决策记录的生命周期提交适合「决定值得长期记住」的场景；纯口味取舍写 ADR 会制造噪声。该仓库自己也规定机械改动豁免（`AGENTS.md:158`）[1]。
- 快照/golden 随功能更新需要录制与重放机制；没有这个机制的团队，等价物是「验收截图或命令输出贴进 PR 描述」。

## 5 分支、合并与发布

- worktree 工作流：安装脚本给每个 worktree 配本地钩子（`docs/development.md:35`）[2]；release 分支命名 `worktree/release-dsh-*` 且经 PR 合回——快照 HEAD 本身就是 `Merge pull request #9462 from deepseek-harness/worktree-release-dsh-0.2.3-alpha.3` [3]。
- 分支命名：merge 目标分支的高频前缀有 `codex/`、`worktree/`、`feat/`、`fix/`、`xtr/`、`simp-` 与带序号的系列（如 `plugin-mgmt-4-web`）；`simp-` 系列专门承载简化类改动（`simp-trim-hook-snapshot-noise`、`simp-compaction-surface`、`simp-hide-concrete-agent-loop` 等），删除工作有自己的分支序列，不混在功能分支里 [3]。
- merge 说明的两种主流形态 [3]：
  - `Merge branch 'X' into <特性分支>`——把别的分支同步进来，同名形态最多的一条出现 86 次（同步进 `codex/simp-hide-concrete-agent-loop`）。
  - `Merge pull request #N from deepseek-harness/<分支>`——PR 合并；被合并分支常以 `worktree-` 连字符形式出现（worktree 目录名进 PR 标题）。
  - 冲突文件清单保留在 merge 提交正文里，一眼能看到当时哪些文件在竞争。
- 合并策略：根 `AGENTS.md:167` 写明拆分独立变更、在引入问题的 PR 里修而不是扩散后修、rebase 为默认并开启 rerere，merge-forward 只在作者明确要求时用，强推必须 `--force-with-lease` [1]；配套技能细化了 lease 保护与改写后的复核流程（`.agents/skills/dsh-pre-push-checks/SKILL.md:84-97`）。历史里 merge 占 35.8%，主要是把 master 同步进长命分支。判断：这与其说是策略矛盾，不如说是分工——PR 内 rebase，跨分支同步用 merge；35.8% 是多 agent 并行的产物，不是对小团队的推荐。
- 发布：`release(...)` 提交共 88 条，说明就是版本号本身（如 `release(dsh): 0.2.2-alpha.2` [20]）；版本号由脚本 bump（`package.json:219-221`）[2]。vendor 一族单独发版，一条提交列全所有包版本 [3]。发布走 PR，alpha/rc 节奏密集——五个月 88 条发布提交，平均约两天一条。偶发的对账型提交也直白命名，如 `release(dsh): align master packages with 0.2.1-rc.3`——master 上的包版本落后于已发布版本时，一条提交拉齐 [3]。
- 决策记录提交：116 条 `docs(notes)` 提交维护一棵 454 条 implemented、52 条 proposed、8 条 rejected、931 条 archived 的笔记树（不含中文对等文件）[3]。决策入史是一个频繁、小粒度、带类型的提交类别，而不是 wiki 上的游离文档。

从 merge 历史里还能读出三条对小团队有用的观察（判断）：

- 冲突清单写在 merge 正文里是低成本习惯：哪些文件在两个分支间竞争、竞争多频繁，`git log --merges` 一眼可见；竞争密集的文件往往就是该拆分的模块。
- `simp-` 分支系列说明「简化」在这个仓库是被当成一类正式工作组织的——有分支、有 PR、有对应的 simplification 决策笔记类别；不是顺手改改。
- release 分支以 `worktree/release-dsh-*` 命名并走 PR，说明发布也纳入与普通变更相同的评审通道，不搞特权通道。

## 6 可迁移的做法

| 这个仓库怎么做 | 证据 | 小团队最小等价 | 何时不要照搬 |
| --- | --- | --- | --- |
| `type(scope): ` 前缀，scope=包名 | 非 merge 覆盖 95.3% [3] | 同一套约定，scope 词表跟代码地图走 | 成本极低，无豁免场景 |
| 正文三要素：根因、决定、证据 | §2 好例 [6][7][8][9] | fix 必须答「为什么会错」；一行说明的 fix 不进主干 | 原型库可放宽 |
| 功能+测试+文档同一提交 | §4 抽查 [5] | PR 内不单开「add tests」提交；golden 同 PR | 大型 monorepo 另有评审分工时 |
| 决策记录是提交类别 | `docs(notes)` 116 条 [3] | 一个 ADR 目录加 `docs(adr):` 提交类型 | 已有正式评审系统的团队可留在 PR 里 |
| 净删除常态化 | 普通提交 15.0% 净删除 [4] | 每季度一个「只删不加」的 PR | 代码库小于一万行时收益有限 |
| 简化改动有独立分支系列 | `simp-` 前缀 [3] | 简化工作单开分支/单开 PR，不夹带功能 | 无 |
| revert 是专门类型 | `revert:` 前缀 53 条 [3]；如一条撤销 bash 执行器方言守卫的 revert 净 -66 行 [4] | 回滚用 `revert(scope): …` 指回被撤的提交 | 无 |
| 正文写明验证边界 | §2「诚实声明」[3][8] | 没测的平台/模式在说明里明说 | 无 |
| release 提交=版本号，bump 靠脚本 | [20][2] | `release: x.y.z` 一条提交加 tag | 无 |
| 多 worktree 并行、高频同步 merge | merge 占 35.8% [3] | 不照搬：单 worktree 加小步 rebase 就够 | 有 CI 完整矩阵兜底才玩得起 |
| 每文件 100% 覆盖率门 | `AGENTS.md:89` [1] | 改增量：新代码必须覆盖，存量记基线只减不增 | 测试资产稀缺的老库硬上会卡死交付 |

三条使用建议（判断）：

1. 先抄「说明三要素」和「功能内嵌证据」——它们只改习惯，不加基础设施，是这张表里性价比最高的两行。
2. 「决策记录入史」从小做起：一个目录、一个提交类型，比模板重要；提案、实现、归档各成一笔提交，历史自己会讲生命周期。
3. merge 率和覆盖率门背后是重基础设施（CI 矩阵、worktree 编排、按平台分片），小团队照搬形态不照搬规模——增量覆盖率门比 100% 门现实得多。

## 来源

- [1] [oss] deepseek-ai/deepseek-harness @ 841f76d3，MIT（快照 `LICENSE`），根 `AGENTS.md`（`:89`、`:163`、`:166`、`:167`、`:185`、`:191-193`）。
- [2] [oss] 同上快照 `docs/development.md:35`（worktree 本地钩子）、`package.json:219-221`（release 脚本）。
- [3] [exp] 全量提交说明统计：30,122 条；类型识别正则 `^([a-z]+)(\([^)]*\))?(!?): `；正文判定用说明内的换行占位；分位数取 `ceil(q*n)` 位；节奏按作者时间。
- [4] [exp] 粒度抽样统计：每 100 条抽 1 的 302 行样本，1 行取数失败剔除，有效 301 条（merge 94、截断 1、普通 206）；「净删除」定义为删除行大于新增行。
- [5] [exp] `gh api repos/deepseek-ai/deepseek-harness/commits/<sha>` 核对 4 个提交的文件构成与增删行数（核对时执行）。
- [6] [case] <https://github.com/deepseek-ai/deepseek-harness/commit/0000cdb2c2584ffdf13ca91e947ec0fa737631db>（feat(agent-loop)）。
- [7] [case] <https://github.com/deepseek-ai/deepseek-harness/commit/00148eea9732fe73ae4fdaf2932d35c4e708bf81>（fix(scripts)）。
- [8] [case] <https://github.com/deepseek-ai/deepseek-harness/commit/57226b392b198530d4ede419b15a33e98227cac0>（fix(acp)）。
- [9] [case] <https://github.com/deepseek-ai/deepseek-harness/commit/d52227c1351f4fe63acc4e0ca99629d220904c9d>（fix(ui-agent-preset)）。
- [10] [case] <https://github.com/deepseek-ai/deepseek-harness/commit/7ed4b56940d3452d8b300eec1639a93da75ba009>（feat(cua)）。
- [11] [case] <https://github.com/deepseek-ai/deepseek-harness/commit/00d5b69882961c8136334cc04e5c512825e68c0a>（反例：chore 无信息）。
- [12] [case] <https://github.com/deepseek-ai/deepseek-harness/commit/2fc9262f3efb83363aa0c1a1c0f5bc39278979c0>（反例：merge 标 chore）。
- [13] [case] <https://github.com/deepseek-ai/deepseek-harness/commit/aad0cc94e5852b7b0c2871aceb9a85087973e7f8>（反例：emoji 前缀）。
- [14] [case] <https://github.com/deepseek-ai/deepseek-harness/commit/c1dbb40ced5bc681b6822bbe2b43aa04e3141822>（vendored cordis 合并，+377,301/-697,316）。
- [15] [case] <https://github.com/deepseek-ai/deepseek-harness/commit/e819a586b0d7e4478c8846144038af0a2a5cd651>（refactor(acp)，净 -17,445 行）。
- [16] [case] <https://github.com/deepseek-ai/deepseek-harness/commit/14b826f062139107469a18d487c76439f7f1023b>（feat(cua-mcp) 迭代）。
- [17] [case] <https://github.com/deepseek-ai/deepseek-harness/commit/2085a236cc7b519b2bb91e398eac6fa72f41b4af>（fix(cua-mcp)，删 zod）。
- [18] [case] <https://github.com/deepseek-ai/deepseek-harness/commit/300f3f3498f43975e3de0b1c6ae0caa7fa1b9040>（merge PR #8200 feat/cua-mcp）。
- [19] [case] <https://github.com/deepseek-ai/deepseek-harness/commit/551e5ce51a88b92c400f54bcd1e7c243f26045fc>（feat(workflow)，自带 spec 与 README）。
- [20] [case] <https://github.com/deepseek-ai/deepseek-harness/commit/00d541438b9beabb4d876a14371aea69f58c397a>（release(dsh): 0.2.2-alpha.2）。
- [21] [case] <https://github.com/deepseek-ai/deepseek-harness/commit/1784d23da9a07d579fe9d407d3e1b08e301d60f2>（fix(workflow) 保留 fatal 语义）。
- [22] [case] <https://github.com/deepseek-ai/deepseek-harness/commit/e93e8e266a3388a8590bb2b4f27bbd4994fc16d4>（test(workflow-ptc) 对齐 fixture）。

## 未核实

- `codex/` 分支前缀是否对应某个特定编码工具：仅形态观察，无仓内文字佐证。
- 样本中「文件数=300」推断为 GitHub API 文件列表上限截断（依据：恰好 300 的样本行很多；gh api 单提交返回也停在 300），未找到官方说明原文。
- 各类型净删除比例与粒度中位数的小样本（refactor n=13、chore n=3、ci n=4）只反映趋势，不能当比率引用。
- 2026-07 的提交峰值与该产品发布节奏的对应关系未核对。
- 「每文件 100% 覆盖率」以 `AGENTS.md:89` 的命令注释与配套技能描述为据，未读覆盖率配置实现。
- workflow 链的 fix 与 test 两条提交按说明与时间线归入同一接力，未逐条核对文件构成。
