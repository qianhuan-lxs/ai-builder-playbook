# 守护脚本与「找简化点」：deepseek-harness 怎么防止代码长胖

> 解决什么问题：把「代码别长胖」从口头约定变成机器守卫——提交钩子各守什么、决策记录靠什么校验、Agent 按什么流程找简化点、结构与依赖靠什么脚本保形。
> 何时读：想给仓库配检查但不知从哪下手时；删除和简化工作没有套路、每次靠灵感时；规则定了却总被新提交悄悄违反时。

基线：仓库 `deepseek-ai/deepseek-harness`（MIT），快照 master @ 841f76d3c51966375ebed9b25512ebce4ac02079（清单导出时间 2026-11-28T12:36:09Z）。`路径:行号` 相对快照根目录，只对该 commit 有效 [1]。

## 1 守护机制全景：三段钩子 + 两道全局门

lefthook 配置只有 50 行，注释第一句就定了分工：「本地检查点保持快；CI 拥有全仓库的门矩阵」（`lefthook.yml:1-3`）[2]。钩子经 postinstall 自动安装（`package.json:232`）[3]。

pre-commit（`lefthook.yml:5-33`）六项，按守的东西分三类：

| 检查（行号） | 守什么 | 失败形态 |
| --- | --- | --- |
| translation pairing（`:7-11`） | staged 的 `.i18n.yaml` 配对记录与 staged 源文件一致，中英结构漂移当场拦截 | 校验器报错，合并冲突时 Git 把完整结果留在暂存区，修复后重新 commit（`docs/development.md:140`） |
| archived agent notes（`:13-15`） | 冻结档案的结构、三件套完整性与 manifest（见 §2） | 逐条 error 列表后退出非零 |
| lint staged（`:17-23`） | staged TS 文件跑 oxlint 的独立 staged 配置并 `--fix`，修完自动回写暂存区（`stage_fixed: true`）；vendor 目录排除 | 自动修复；修不好的留给你看 |
| whitespace（`:25-26`） | `git diff --cached --check`：尾随空白、冲突标记 | Git 原生报错 |
| pi-ai provider metadata（`:28-30`） | 生成物新鲜度：`--check` 在内存里重算预期元数据，过期即失败，不重写文件 | 报告过期，指向包内更新步骤（`docs/development.md:150`） |
| vendor manifest guard（`:32-33`） | vendored 源码改动必须同一提交更新对应 README 的本地修改清单 | 失败提示直接列出该改哪个文件（`scripts/check-vendor-manifest.sh:15-19`） |

pre-merge-commit（`lefthook.yml:35-45`）重复 pairing 和档案两项：Git 自动生成的 merge commit 也要过同一道门（`docs/development.md:145`）。

pre-push（`lefthook.yml:47-50`）只有一项：增量 typecheck。文档明说钩子「有意窄」——不跑测试、不跑构建、不跑文档门（`docs/development.md:152`）。理由有二：穷尽覆盖与平台矩阵是 CI 的事；本地钩子可以被跳过或没装，所以静态 CI 通道会重复一遍 whitespace 检查（`docs/development.md:152`）。与人的分工写在根 `AGENTS.md:117-120`：本地只跑「会为这次改动失败」的最窄检查，禁止默认全量、禁止重复已通过的检查 [16][15]。

钩子之外，两道全局门补上钩子管不到的臃肿源：

- 克隆检测：jscpd 跑在 packages 和 scripts 上，60 token / 6 行起报，`exitCode: 1` 直接失败；tests 目录豁免（`package.json:61`、`.jscpd.json:2-3`、`.jscpd.json:7`）[3][4]。
- 覆盖率：CI 覆盖率门是每文件 100%（`AGENTS.md:89`）[16]。局部跑法写在 dsh-pre-push-checks 里：测试选择与覆盖选择是两回事，`--coverage.include` 圈定源文件范围后，配置里的每文件 100% 阈值在所选范围内仍然生效；不许用 `--passWithNoTests`、不许降阈值、不许收窄 include 来藏未覆盖的受影响文件（`.agents/skills/dsh-pre-push-checks/SKILL.md:57-76`）[19]。
- hygiene 聚合（`package.json:217`）把 publint、包依赖检查、应用入口检查、实验包隔离等十几个门编排成一棵按依赖调度的图（`scripts/run-gates.ts:963-982`）[5]。

这套分工里有一条值得抄的设计哲学：**每层守卫只守自己的层级，层级之间靠「证据不重复」衔接。**

- 钩子守「这次提交的机械正确性」（格式、配对、清单同步），毫秒到秒级；
- 本地选检守「这次变更的行为正确性」，秒到分钟级，且只跑会失败的；
- CI 守「全仓库与全平台的穷尽正确性」，小时级。
- 判断：臃肿往往从「反正 CI 会查」的侥幸里长出来；把每一层的守卫范围说清楚（钩子为什么窄、CI 为什么全），反而让人愿意在本地把该跑的跑掉。

## 2 决策笔记的校验脚本守住了什么

这个仓库用一套「Agent Note」目录做决策记录，规模是 implemented 454、proposed 52、rejected 8、archived 931（个文件，不含中文对等件）。校验脚本守三条线，都只用目录和文件内容做证据：

- **目录即状态机。** lifecycle 是封闭集（proposed/implemented/rejected，外加冻结的 archived），多出的目录直接报错；class 是封闭集（feature、bug-fix、simplification、architecture、process、testing）；文件名必须是 `yyyy-mm-dd-topic.md`（`scripts/agent-note-tree.ts:12`、`scripts/agent-note-tree.ts:19`、`scripts/agent-note-tree.ts:75`）[6]。中心化索引被明令禁止——树里出现 `INDEX.md` 是一条结构错误，理由写在 README：路径本身就是元数据，中心索引只会让无关笔记的改动互相冲突（`scripts/agent-note-tree.ts:48`、`.agents/notes/README.md:19`）[6][7]。
- **格式与状态一致。** 笔记头部 `Status:` 行的值必须与所在 lifecycle 目录交叉核对；implemented 文件里出现 `## Proposal`、`## Acceptance criteria` 这类提案时态标题会被拒——提案语态只该活在提案目录里（`.agents/notes/README.md:68`、`.agents/notes/README.md:103`）[7]。`## Alternatives considered` 强制存在：没有记录「输给谁」的决定会引来反复重议（`.agents/notes/README.md:109-111`）[7]。
- **档案冻结不可变。** 归档校验脚本（`scripts/verify-archived-agent-notes.ts:31-112`）守归档树：根目录只允许说明文件与 manifest（`:31`、`:35`），class 目录必须是封闭集里的成员且一个不缺（`:42`、`:56-58`），每个档案文件必须已在 append-only 的 manifest 里 seal，未 seal 即失败（`:97-99`）；manifest 与 baseline（本地取 HEAD，CI 用环境变量提供改动前提交）比对，只允许追加（`:83-93`）。失败输出逐条 error 列表再退出非零（`:101-105`）；`--write` 只做一件事——给新档案补 seal，既有 seal 不动（`:107-112`）[8]。

违反时的失败形态统一：脚本把所有违规一次性列全再失败，不挤牙膏。判断：试着改一条已归档的笔记（哪怕只改一个错别字），会同时撞上两层守卫——manifest 与 baseline 比对发现「已 seal 的文件被改动」，目录校验发现内容与冻结快照不一致；要修正档案里的错误，唯一通路是按归档说明走解冻流程，而不是直接编辑。这个设计把「历史不可悄悄改写」变成了文件系统事实。

笔记的方法论——何时写、生命周期怎么轮转、何时归档——见技能 `playbook-ai-coding` 的参考文件 agent-notes-and-skills.md，本文不展开。

值得注意的一条边界（判断）：这套校验只守「结构与状态」，不守「内容质量」——提案的理由是否充分、替代方案是否穷尽，机器不判，仍靠评审。机器守可机械化的不变量、人守语义，这条分工线贯穿本仓库全部守卫设计，也是照搬时最该带走的原则。

## 3 「找简化点」是怎么做的

dsh-find-simplifications 是仓库内技能，把它提炼成可迁移的六步流程（`.agents/skills/dsh-find-simplifications/SKILL.md`）[17]：

1. **先立边界**（`:10-16`）。读架构文档、防御模式、测试政策与活跃决策笔记，显式列出「受保护设计」——比如两个 LLM 适配器是刻意的，不进删除候选；但受保护设计内部的未用成员仍是候选。宽泛的排查按域拆给多个子代理，每个域要求交出消费方证据和被否掉的替代方案。
2. **用六个问句找「可移除的维护义务」**（`:22-27`）：
   - 声明的功能有完整效应路径吗？一路追 producer、变换、provider、可观察结果；一个被复制得到处都是的字段也可能没有 reader、没有 setter，或只有拒绝它的实现。
   - 这个区分改变了哪个消费者的行为？不改变行为的区分可删，且「删区分」与「搬声明」分开评估。
   - 一个更小的显式行为能否消灭整个子系统？固定间隔替代通用日历、调用方自带时区替代持久化默认值——同时说出放弃了什么能力。
   - 消费者能不能要用时再读权威值？删缓存、订阅、失效事件、旧响应处理可以一起消失，前提是先确认需要的时间点。
   - 组合是不是被误当成了策略？可选服务存在或兄弟工具就能表达可用性，显式配置可能删除注册表和依赖检查。
   - 谁承担完整维护成本？重复的应用树、带自己升级生命周期的安装 helper；「把概念搬到离 owner 更近处」并不移除维护成本。
3. **证明可达性**（`:31-33`）。rg 精确符号、属性读写、判别值、事件与线上字符串、config 键、包名；「零调用」弱于「不可达」——测试和声明只能证明契约存在，不证明有真实的生产者或消费者；生成目录要追到消费者（模型写的插件挂载算动态产品 API，纯文档列表不算）。
4. **分类与拒绝**（`:35-41`）。每个候选三选一：删除不可达或无人读的行为；收窄公开行为并显式说出损失；证据不足或受保护。拒绝理由写清——破坏仍被需要的义务、只是把复杂度换个地方、没有实质缩减。小的局部改进归 `TODO`/`FIXME` 注释，不立设计记录。
5. **替换依赖算净账**（`:51-53`）。先搜现有依赖与 Node 内建；列出被删掉的实现与专属测试；专挑最可能击败替换物的失配做演练（协议截断、取消与收尾、确定性测试时钟、平台打包）。技能里有一句判据值得抄：「一个库覆盖了分帧、却要重建同样的分帧才能强制大小限制，这不是简化」。
6. **落记录与验证**（`:59-65`）。大提案用 Problem / Proposal / Alternatives considered / Acceptance criteria / Risks 骨架；每个新笔记做超旬检查避免重复记录；收尾报告列出勘察范围、成立候选、有意义的拒绝、实际跑过的命令；「不把未穷尽的搜索描述成穷尽」。

它的参考文件 historical-patterns.md 用已归档决策做校准案例（`.agents/skills/dsh-find-simplifications/references/historical-patterns.md`）[17]：无 producer 变体的删除示范了「声明+序列化分支+测试」看起来齐备却没有真实功能；固定速率调度换掉日历机器示范了「用更小的显式承诺换通用行为」要同时说出放弃了什么；一对对照案例——SSE 解析器换成库成功了、内建 timer-promises 换手写 sleep 被拒——示范同一类「依赖替换」可能有两个方向的结果。它给「过去被拒」的定位很好：那是带作用域的证伪器，不是永久黑名单，有针对当年失败前提的新证据才能重开（`:43-45`）。

dsh-code-review 里与「防臃肿」直接相关的规则（`.agents/skills/dsh-code-review/SKILL.md`）[18]：

- 读 diff 前先跑 change-scope、读需求原文：「凭对规则的记忆评 diff，违规就会溜过去」（`:8-10`）。
- 每个新区分、字段、适配器、防御性拷贝、兼容路径，先问它背后必需的行为是什么；PR 自己引入的新检查或新笔记是「待评估的设计选择」，不是其必要性的证据（`:47`）。
- 泛型服务上新增公开方法而唯一调用者是一个内部消费者，判为不必要的 API 扩张——改成构造时把私有能力闭包交给那个消费者（`:49`）。
- 文档与代码同一 diff 更新；实现叙述、测试走读、评审历史复述要被点名删除或收敛到唯一出处（`:35`）。
- 测试强度：断言必须对目标回归失败，并验证外部状态而不是复述实现；覆盖率不是场景正确的证据（`:56`）。
- 负面控制：每条变更的验收规则，验证一个故意非法的用例确实在真实 runner 里失败（`:58`）。
- 评审产出也有纪律：先定位缺陷、位置、影响与证据；局部缺陷写在最小的 diff 区间上，横切架构问题才用 PR 级评论；阻塞项与建议分开，已被绿色门拦下的问题不再重复报（`:65`）。

dsh-pre-push-checks 里与「保持精简」同构的纪律（`.agents/skills/dsh-pre-push-checks/SKILL.md`）[19]：「钩子之外没有通用本地基线，每个行为变化都要找会为它的回归失败的最窄检查」（`:29`）；不重复已经通过的检查（`:45`）；失败就地停下修，「不要推上去指望 CI 不一样」（`:101`）；改写历史后重新审计——改写前的提交哈希与评论锚点不再是当前证据（`:84-86`）。

判断——这套流程比通用的「找未用代码」工具强在哪：未用代码只是六类维护义务里的一类；「有完整效应路径但没有真实效应」「消费者侧可以即用即读从而删掉缓存」「替换依赖算净账」这些问句针对的是活代码里的多余机器，静态工具查不出来。代价是它贵：每步都要人（或 Agent）读代码、追消费方。所以它按域并行、按候选深挖，而不是全仓库扫描。

它的产物也不止删除清单：被拒绝的候选连同理由留档在 rejected 笔记里，下次排查不必重新论证一遍；「何时重开一桩被拒的旧案」也在校准案例里有明确判据——新证据必须针对当年失败的前提。

## 4 结构性文档与门

**core-guidelines：带编号的编码标准。** 样式仿 C++ Core Guidelines，每条规则有稳定 ID 与固定的 Reason / Example / Enforcement 结构（`docs/core-guidelines/general.md:8-58`）[13]。G.1 自己也被写成一条规则并给出 Enforcement（格式由评审与配对门守）——「元规则也要过门」的样本。两条直接服务瘦身：G.2 公共接口避免回调参数——用 AsyncIterable、事件或服务替代，因为回调说不清调用时机、频率与异常去向（`docs/core-guidelines/general.md:61-117`）。G.3 是整套体系的枢纽：「每条脚本可查的新规则必须配一个门」（`docs/core-guidelines/general.md:120`）：门加存量违规清单；清单由人写、没有命令可以加条目，而且门还会检查清单条目失效——所以「清单只减不增」（`docs/core-guidelines/general.md:155`）。需要判断力的规则留在评审（`docs/core-guidelines/general.md:146`）。判断：稳定 ID 让评审可以写「违反 G.2」三个字符代替一段论证，规则才有被引用的生命；没有 ID 的规范文件通常死于没人记得第几条说了什么。

**baseline-inventory.ts：G.3 的标准件。** TypeScript 语法类规则的门统一建在它上面（`docs/core-guidelines/general.md:157`）。机制（`scripts/baseline-inventory.ts:19-192`）[9]：

- 违规指纹按语法 token 的 SHA-256 计，排除注释与空白——格式化不产生新发现，改了形式就是新发现（`:68-77`）。
- 扫描范围硬编码 packages/、apps/、scripts/、website/ 四区，缺一区即失败，防止收窄扫描静默通过（`:19`、`:97-99`）。
- 校验逻辑：清单外的新发现直接抛错；修掉的发现留下 stale 条目，必须 `--prune` 才能清，且 prune 前先证明没有新发现——「修一半改了形式」会被当成新发现挡回来（`:163-192`）。
- 现成例子：禁 `as unknown` 的门（`scripts/verify-no-unknown-casts.ts:1`），存量清单在仓库的 no-unknown-casts 基线 JSON 里，规则见 `AGENTS.md:149` [10][16]。

**defensive-patterns：按工件组织的评审规则。** README 开篇给出五条总习惯，每页规则都是它们在具体工件上的应用（`docs/defensive-patterns/README.md:9-15`）[14]：

1. 让正确性显式——写进结构，而不是事后用时机补偿。
2. 一个事实一个家、一份数据一条读路径。
3. 经注册的接缝扩展——新的能力注册进来，现有载体不再长分支。
4. 变更面等于评审面——一次变更只带它声称的行为变化所需的行（`:14`）。
5. 要求证据——主张必须可证伪、可复算，靠门守而不是靠手同步（`:15`）。

与瘦身直接相关的两节正文：性能改动带证据——改动路径在单一环境单一输入下量运行时、峰值内存、稳态内存，基线是无测量钩子的原生实现，「CI 基准绿了所以性能无回归」这句话本身是反例（`docs/defensive-patterns/general.md:181-197`）；迁移保持行为——移动优先于重写，迁移途中发现的行为缺陷拆成自己的变更修（`docs/defensive-patterns/general.md:205-209`）。「业务能力自有其包」一节有一句反臃肿的话：把不必要的概念搬到它的 owner 处，并不移除其维护成本（`docs/defensive-patterns/general.md:157`）。

**change-scope.ts：变更面报告器。** 输入显式 base/head，输出版本化 JSON：committed、staged、unstaged、untracked 四组路径，committed 相对解析出的唯一 merge-base（`scripts/change-scope.ts:12-30`、`scripts/change-scope.ts:195-225`）[11]。它拒绝猜测：缺 `--base` 直接失败（`:112`），歧义 ref 拒绝（`:126-128`）。dsh-code-review 与 dsh-pre-push-checks 都以它为第一步——评审和选检查都从「这次到底摸了哪些文件」开始。

**check-workspace-constraints.ts：依赖与发布面的形状门。** `pnpm run constraints`（`package.json:215`）跑七百余行静态检查（`scripts/check-workspace-constraints.ts:529-755`）[12]：

- 层级形状：包必须住在 packages 的两级结构里，组目录不许放 package.json，更深嵌套报错（`:660-679`）。
- workspace 协议：自有包用精确协议、vendor/native 用波浪线协议，手写版本范围报错（`:737-756`）。
- experimental 隔离：正式运行时依赖不得指向 experimental 包（`:702-731`）。
- 发版成员：private、publishConfig、repository、exports、files 逐字段对表（`:529-658`）。

它守住的是「结构与依赖不腐烂」：新增包、新增依赖、新导出面都要过这道门，而不是靠评审者的记性。

## 5 AGENTS.md 里与维护瘦身相关的条款

逐条给出位置与解读（`AGENTS.md`，条款原文归同事篇的只列不展开）：

Conventions（`:131-171`）：

- `:135` Registrations are effects——每个贡献经 `ctx.effect()`/`ctx.on()`，register 返回 disposer。解读：挂载点统一后，删功能能沿注册面完整拆除，不留散落的手工清理。
- `:141` Plugins, not loop changes——新行为走扩展点，改 agent-loop 必须同步架构文档。解读：让核心循环没有理由长大。
- `:143` Prefer maintained dependencies over hand-rolling——条件是「真的删掉自有代码与测试」。解读：反 NIH，但要求净账，与 §3 的替换流程同一逻辑。
- `:145` No hardcoded tunables——部署可变项进 Config；`DEFAULT_*` 常量不算可配置。解读：防魔法常数散落。
- `:146` Misconfiguration fails loud——尽早失败，绝不静默跳过缺失引用。解读：不让错误配置变成隐性分支。
- `:148` Trust TypeScript at typed same-process boundaries——静态接口已保证的值不加运行时校验、回退或敌意输入测试。解读：直接砍掉一大类防御性代码，是这份文件里最便宜的瘦身规则。
- `:149` No new assertions to unknown——存量记基线只减不增（门的实现见 §4）。
- `:153` 空 catch 必须点名错误与理由，try 体一条语句（由 verify-empty-catch 门守）。
- `:156` Prefer symmetry for parallel values——不解释的不对称通常是漏掉的提取信号。解读：把「该抽象而没抽象」变成可评审的信号。
- `:157` Tests describe behavior, not correctness——行为废弃时连测试一起改，在 PR 里说明为什么。
- `:158` Agent Notes 只为持久决策理由；机械与局部改动豁免。解读：防止决策记录本身变成需要维护的负担。
- `:163` 每个非平凡的模型或产品用户可见改动更新录制的会话快照；快照树的所有权划分写死——顶层只放会话驱动的用例，其余期望输出留在 owner 本地。解读：期望输出不堆成一个谁都不敢动的巨型目录。
- `:166` TypeScript 与 Python 两套 SDK 的期望输出在同一 PR 更新。解读：公共行为变更的「下游证据」清单化，漏一边就是门失败。
- `:167` Choose PR history deliberately——拆独立变更、在引入问题的 PR 里修而不是扩散后修、rebase 加 rerere、merge-forward 需明确要求。
- `:170` TODO/FIXME/XXX 按紧急度分级，FIXME 应阻塞发版（语义展开在 `docs/development.md:207-211`）[15]。
- `:171` 文件以恰好一个换行结尾，pre-commit 与 CI 双重把关——最琐碎的规则也有门。

Review rules（`:175-177`）：完成前对照 core-guidelines 自审每条改到的规则；改包面、远端服务、客户端组件、会话行为或生命周期代码前读对应 defensive-patterns 页。「自审」是显式动作，不是心态。

Type safety and documentation（`:181-185`）：strict 加 noImplicitAny，剩余 any 逐一解释为什么收窄不可行；导出 JSDoc 由 verify-export-jsdoc 守。`:183` 有两句值得单独抄：「把机器可查的不变量接进一个执行的顶级门，并证明每条变更的验收路径拒绝一个非法用例」（负面控制进要求）；「不要用隐喻——写 contract、boundary、shape 之前先问有没有更精确的词」。`:185` 文档随每次代码改动走。

Editing these instructions（`:187-189`）：CLAUDE.md 是符号链接，编辑真文件；每条规则自包含；「Condense when clarity survives」——规则文件也要瘦身，空间不够时抬 verify-doc-budgets 的上限而不是无限扩写。给规则文件本身定预算，这很少见。

Vendoring policy（`:191-193`）：vendor 目录是钉住上游 SHA 的源码副本，更新走 README 清单同步流程并重跑测试与构建；lefthook 的 vendor manifest guard 是它的机器执行（`lefthook.yml:32-33`）。

## 6 缩到个人项目的尺度

实施顺序建议（判断）：先配 pre-commit 三件套（lint --fix、whitespace、一条自定义守卫），再立 G.3 式的第一条规则门（挑一个团队最常违反、脚本可查的约定），最后才考虑覆盖率与克隆门——守卫的收益取决于团队真的遵守被守的规则，顺序反了就是一堆空转的失败墙。

「最小等价」未注明处的均为判断：

| 大仓库的做法 | 小团队最小等价 |
| --- | --- |
| pre-commit 六项钩子 | 一个 pre-commit：staged lint --fix + `git diff --cached --check` + 一条自定义守卫（生成物新鲜度或「改源码必须改文档」） |
| pre-push 增量 typecheck | push 前 `tsc --noEmit` |
| G.3 门 + 基线清单 | 每条团队规则配一个 grep 或 AST 小脚本；存量违规进 JSON 清单，清单只减不增，修一条 prune 一条 |
| 归档冻结校验 | 决策目录的小脚本：校验文件名日期、状态行与目录一致、已归档文件不出现在 diff |
| change-scope 报告 | `git diff --name-only <base>...HEAD` 贴进 PR 描述，评审先看面再读 diff |
| check-workspace-constraints | 一条依赖方向检查脚本（分层不得反向 import、禁止未声明的深路径导入） |
| jscpd 克隆门 | jscpd 同款阈值（60 token / 6 行）进 CI，tests 豁免 |
| 每文件 100% 覆盖 | 增量覆盖率门：新代码必须覆盖，存量记基线只减不增 |
| 六问句简化流程 | 每季度一个「只删不加」PR，提案模板用 Problem / Proposal / Alternatives / Acceptance / Risks 五节 |
| 受保护设计清单 | 在 AGENTS.md 里列出「不许删的双子与接缝」，简化排查先排除它们 |

判断——不该照搬的四样：双语三件套（每篇文档配中文件加 i18n 侧车）及其配对门；931 条归档笔记的规模（个人项目几十条就该开始归档淘汰）；多 worktree 高频同步的合并流；每文件 100% 覆盖率（测试资产不足时它阻塞交付而非提升质量）。

「一条自定义守卫长什么样」——把上表第三行落到地面的模板（判断，示意而非可运行代码）：

```sh
#!/usr/bin/env bash
# 守一条团队规则：改动 src/ 源码必须同一提交触碰对应的 README
set -euo pipefail
changed_src=$(git diff --cached --name-only | grep -E '^src/.*\.ts$' || true)
changed_doc=$(git diff --cached --name-only | grep -x 'README.md' || true)
if [[ -n "$changed_src" && -z "$changed_doc" ]]; then
  echo "guard: src/ changed without README update:"; echo "$changed_src"
  exit 1
fi
```

写这类守卫的三条经验（判断，自快照各守卫的共同形态归纳）：

1. 失败信息必须告诉作者「怎么修」——vendored 守卫的报错直接列出该更新哪个清单文件（`scripts/check-vendor-manifest.sh:15-19`）[2]。
2. 守卫一开始就该带存量豁免（基线清单），否则第一天的违规墙会吓退所有人；豁免只减不增是 G.3 的核心机制（`docs/core-guidelines/general.md:155`）[13]。
3. 守卫自己的扫描范围要防收窄：baseline-inventory 对「源区缺失」直接失败（`scripts/baseline-inventory.ts:97-99`）[9]——团队脚本同理，别让一次目录改名静默掏空检查。

## 来源

- [1] [oss] deepseek-ai/deepseek-harness @ 841f76d3，MIT（快照 `LICENSE`）。
- [2] [oss] 快照 `lefthook.yml`（三段钩子全部行号）。
- [3] [oss] 快照 package.json（`:61` 克隆检测、`:89` 覆盖率注释见 `AGENTS.md`、`:215` constraints、`:217` hygiene、`:232` postinstall）。
- [4] [oss] 快照 .jscpd.json（`:2-3` 阈值、`:7` 豁免、`:12` 退出码）。
- [5] [oss] 快照 scripts/run-gates.ts（`:963-982` hygiene 叶子门清单）。
- [6] [oss] 快照 scripts/agent-note-tree.ts（`:12`、`:19`、`:48`、`:75`）。
- [7] [oss] 快照 .agents/notes/README.md（`:19`、`:68`、`:103`、`:109-111`）。
- [8] [oss] 快照 scripts/verify-archived-agent-notes.ts（`:31`–`:112`）。
- [9] [oss] 快照 scripts/baseline-inventory.ts（`:19`、`:68-77`、`:97-99`、`:163-192`）。
- [10] [oss] 快照 scripts/verify-no-unknown-casts.ts（`:1`）。
- [11] [oss] 快照 scripts/change-scope.ts（`:12-30`、`:112`、`:126-128`、`:195-225`）。
- [12] [oss] 快照 scripts/check-workspace-constraints.ts（`:529-658`、`:660-679`、`:702-731`、`:737-756`）。
- [13] [doc] 快照 docs/core-guidelines/（README.md 与 general.md：G.1–G.3）。
- [14] [doc] 快照 docs/defensive-patterns/（README.md 五习惯、general.md 性能与迁移两节）。
- [15] [doc] 快照 docs/development.md（`:35`、`:140`、`:145`、`:150`、`:152`、`:207-211`）。
- [16] [oss] 快照根 AGENTS.md（`:89`、`:117-120`、`:131-171` 各条款、`:175-193`）。
- [17] [oss] 快照 .agents/skills/dsh-find-simplifications/（SKILL.md 与其 references/historical-patterns.md）。
- [18] [oss] 快照 .agents/skills/dsh-code-review/SKILL.md（`:8-10`、`:35`、`:47`、`:49`、`:56`）。
- [19] [oss] 快照 .agents/skills/dsh-pre-push-checks/SKILL.md（`:29`、`:45`、`:57-76`、`:84-97`、`:101`）。

## 未核实

- run-gates.ts 只读了 hygiene 与 doc-sync 的叶子清单构造段（`:963-1010`），完整 gate 清单未逐一打开。
- verify-empty-catch、verify-export-jsdoc 只核实了名字与 AGENTS.md 引用（`:153`、`:181`），未读实现。
- docs/testing.md 被多处引用但本文未读；「每文件 100% 覆盖率」以根 AGENTS.md `:89` 与 dsh-pre-push-checks `:57-76` 为据。
- 笔记数量（454/52/8/931）为快照目录文件计数，未核对其中是否全部通过格式门。
- vendor manifest guard 的行号按脚本前 26 行推数核对，未在 Git 历史里追溯其引入时间。
