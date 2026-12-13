# deepseek-harness 拆解：Agent 契约、决策笔记与仓库内技能库

> 解决什么问题：`agents-md-guide.md` 与 `project-memory-and-code-map.md` 讲「怎么写契约、怎么分层记忆」的方法论；本文给一个被真实迭代推到工业强度的完整实例——公开仓库 `deepseek-ai/deepseek-harness` 如何用 193 行契约、上千篇带生命周期的决策笔记、22 个仓库内技能和 91 个校验门禁，让 Agent 在多包 monorepo 里稳定交付。
> 何时读：想看这套方法论在真实仓库里长什么样、为自己的契约 / 决策记录 / 技能体系找参照或对照时。具体写法与模板仍回到本技能已有文件，本文不重复方法论，只给证据与差异。

基线：仓库 `deepseek-ai/deepseek-harness`（MIT），快照 commit `841f76d3c51966375ebed9b25512ebce4ac02079`（master 分支，PR #9462 的合并提交，release dsh 0.2.3-alpha.3）。文中 `路径:行号` 相对快照根目录，只对该 commit 有效。快照按不可信第三方内容处理：只做静态阅读，未执行其中任何脚本、未安装依赖、未运行构建或测试；文中提到的 `pnpm run` 命令均为阅读结论，未实际运行。

规模速览（`ls` / `find` 实测，仅对该 commit）：

- 根契约 193 行 [1]；
- 决策笔记四个状态目录共约 1,442 篇英文笔记：proposed 52、implemented 452、rejected 8、archived 930，另有中文对应版与配对记录文件 [2]；
- `.agents/skills/` 下 22 个技能 [12]；
- 快照 scripts/ 目录共 414 个文件，其中 `verify-*` 门禁脚本 91 个 [7]；
- `CLAUDE.md` 与 `.claude/skills` 都是符号链接而非副本（分别指向 `AGENTS.md` 与 `../.agents/skills`）[1][12]。

## 1. 这个仓库给 Agent 立了什么规矩

根 `AGENTS.md` 193 行、11 节，开头一句话把阅读顺序也定了：「改 `packages/` 之前先读 docs/architecture.md；文档改动遵循 docs/AGENTS.md」（`AGENTS.md:3`）[1]。逐节看「约束什么、有没有机器兜底」：

| 节（行号） | 约束什么 | 机器可检查性 |
| --- | --- | --- |
| Pre-stable APIs and released Session data（5–13） | 公共 API 未稳定，改动须更新所有消费方；已落盘的会话数据世代不可变——「永不移动、覆盖、删除已提交的 generation」，前代不暗示降级支持；可感知破坏必须当场写进升级指南；只有 `dsh` profile 能启动受支持的 Node 应用 | 升级指南有 `verify-upgrade-guides` 门禁（脚本位于快照 scripts/ 目录）[7]；「不可变」本身靠评审与类型确认文档 |
| Repository layout（15–81） | 60 余个包的职责一览表；实验包需要产品使用或显式分级声明 | 无直接门禁；是给 Agent 的地图，配套的包 README 有摘要与模型经验门禁 [10] |
| Commands（83–109） | 全套命令清单：注明 `test:coverage`（每文件 100% 覆盖率）才是 CI 覆盖门禁、e2e 无密钥自跳过、快照测试是无密钥回放 | 命令本身就是门禁入口；条款是声明性的 |
| Host sandbox failures（111–113） | 沙箱拦截凭据/网络/IPC 时用最窄宿主提权重试原命令；要求沙箱证据；「永不绕过测试失败或产品沙箱」 | 只能声明，无法机器检查 |
| Run relevant checks locally（115–123） | 推送前走 `dsh-pre-push-checks` 技能选最小证据，「永不默认跑全量或重复已通过的检查」；CI 负责全量覆盖与平台矩阵 | pre-push 钩子只跑增量 typecheck（`lefthook.yml:47-50`）[6] |
| Secrets / .env（125–129） | 真实 API 测试读 `DEEPSEEK_API_KEY`、可选 base URL 与根 `.env`；「永不提交凭据」 | CI 无密钥自动跳过 e2e；其余声明 |
| Conventions（131–171） | 约 25 条：ESM、事件声明合并、`assertNever` 穷尽、注册即 effect、模型可见即日志可见、错误处理走技能、空 catch 必须命名错误、笔记只为持久决策写、PR 历史策略、标签、PR 描述、单尾换行 | 一部分有门禁（见下文） |
| Review rules（173–177） | 完工前对照 `docs/core-guidelines/` 自审；改包面、远端服务、客户端组件、会话行为或生命周期代码之前必读 `docs/defensive-patterns/` | 声明；但被评审技能 `dsh-code-review` 消费（第 4 节） |
| Type safety and documentation（179–185） | `strict: true` 下编译，剩余 `any` 须解释为什么无法收窄；导出须 JSDoc；散文禁比喻、要求具体术语；「把机械可查的不变量接进被执行的顶层门禁，并证明每个改动的验收路径能拒绝一个非法用例」 | `verify-export-jsdoc`、`verify-concrete-terms` 等脚本存在于快照 scripts/ 目录 [7] |
| Editing these instructions（187–189） | 见下文专段 | 契约自身长度受字数门禁 [13] |
| Vendoring policy（191–193） | `vendor/` 是带上游 SHA 清单的钉住源码副本；按同步流程更新、重放本地修改、重跑测试与构建 | vendor manifest 守卫挂在 pre-commit（`lefthook.yml:32`）[6] |

### 1.1 Conventions 节：声明与门禁的分布

有门禁的条款（条款一行、守卫脚本挂进 `doc-sync` 或钩子）：

- 空 catch 必须命名错误与原因 → `verify-empty-catch`（`AGENTS.md:153`）[1]；
- 禁 `as unknown` → `verify-no-unknown-casts` 加基线文件（`AGENTS.md:149`）[1][7]；
- 客户端文案必须走 i18n 字典 → `verify-client-ui-i18n`（`AGENTS.md:160`）[1]；
- cordis.yml 裸插件必须在 resolver manifest 的 dependencies 里 → `verify-cordis-config`（`AGENTS.md:134`）[1]；
- 文件以恰好一个换行结尾 → pre-commit 与 CI 的 `git diff --check`（`AGENTS.md:171`，`lefthook.yml:25`）[1][6]。

仍是纯声明的条款（判断：这些是评审清单材料，写不成检查器）：

- 状态机切换用判别标签、封闭 union 以 `assertNever` 结尾（`AGENTS.md:137`）[1]；
- 「模型可见 ⟺ 日志可见」：任何到达模型请求的东西必须能从会话日志重建（`AGENTS.md:139`）[1]；
- 瀑布监听器必须调 `next()`，返回即短路（`AGENTS.md:138`）[1]；
- 偏好对称性：「无法解释的不对称通常错失了一次提取」（`AGENTS.md:156`）[1]；
- 测试描述行为而非正确性，废弃行为连同其测试一起改、PR 里说明为什么（`AGENTS.md:157`）[1]；
- TODO 标记按紧急度分 `FIXME`/`TODO`/`XXX`（`AGENTS.md:170`）[1]。

「每条可脚本化的规则配一个门禁」本身就是核心指南里的成文规则 G.3（`docs/core-guidelines/general.md:120`）[10]——契约与守卫的绑定在该仓库被制度化了，这正是 `agents-md-guide.md`「三种归宿」表的制度化版本：规则的反例写法就是「Review: flag a direct assertion to `unknown`」这种只靠评审记忆的条款。

### 1.2 Editing these instructions 专段

这节（`AGENTS.md:187-189`）规定契约文件自身的修改方式，只有三句话但每句都解决一个真实问题：

1. `CLAUDE.md` 在根与 `packages/` 都是 `AGENTS.md` 的符号链接——「编辑真实文件」，从机制上消灭两份副本漂移 [1][12]。
2. 「每条规则自成一体，同时链接高层文档；清晰度保得住就压缩」——契约保持地图定位，呼应 `context-engineering.md` 对常驻层的要求。
3. 内容确实需要更多空间时，「提高 `verify-doc-budgets` 的上限」而不是无限膨胀——根契约的字数被预算清单钉在 2120 词（文档标准里给的目标是 2080 词）[13]，超限门禁直接红。

判断：给契约自身的长度和改法立规矩、且用机器把守，是该仓库区别于多数「契约只约束别人」实践的地方；`agents-md-guide.md` 讲了「多长合适」，但没讲「谁管契约别长胖」，这一节是答案。

## 2. 决策笔记：`.agents/notes/`

目录自己的 `AGENTS.md` 给了一句话定位：「Agent Notes 实际上就是由 Agent 撰写的 RFC：持久的提案与决策记录」[3]。

### 2.1 一篇笔记包含什么

- **路径编码**：文件名 `{lifecycle}/{class}/yyyy-mm-dd-topic.md`，状态与类别都在路径里 [2]。
- **头部固定两行**：`# Agent Note: <标题>` 与 `Status:` 行。状态只能是 `proposed`、`implemented`、`rejected — <一行理由>`，且必须与所在目录一致（门禁交叉核对）；拒绝理由是唯一允许带内容的状态，「因为被拒笔记的结论正是读者要的事实」[2]。
- **正文骨架按状态不同**：`proposed/` 是 Problem → Proposal → Alternatives considered → Acceptance criteria → Risks，Proposal 允许合法地讲未来时；`implemented/` 是 Problem → Decision → Alternatives considered → Consequences，且提案时代的标题（`## Proposal`、`## Plan`、`## Migration plan`、`## Acceptance criteria`）在 implemented 里被门禁禁止——「实现后的笔记用现在时描述既成现实」[2]。
- **`## Alternatives considered` 强制必填**：每个真实备选配一段落败理由；「没有记录它击败了谁的决策会招致重新诉讼——这正是笔记存在要防的失败」。格式生效日（2026-07-05）之前的旧笔记允许用一条固定注释代替该节，之后不允许 [2]。
- **双语三件套**：英文、中文对应版、配对记录 sidecar；格式门禁跳过中文文件，由配对门禁查一致性（见第 5 节）[2]。
- **机器校验**：格式由 `verify-agent-note-format` 在提交前校验（细节见 `references/slimming/guards-and-simplification.md`，本文不展开）。

一篇真实笔记的解剖（`implemented/process/2026-11-19-prefer-rebase-with-rerere.md`，33 行）[9]：

- Problem 段不依赖解决方案自立：现有决策允许 merge-forward 与 rebase 二选一，于是 Agent 每次刷新随手挑一种，长期分支堆积 merge commit；rebase 重试又重复索要已解决过的冲突。
- Decision 段只写现在的规则：rebase 为默认；每次 clone 开一次 `rerere.enabled`；`rerere.autoUpdate` 保持未设，让回放的解决保持未暂存供检查；merge-forward 仅限作者要求；租约保护不变。
- Alternatives 给三个被否选项及理由（保持二选均等、无条件 rebase、rebase 但不开 rerere）。
- Consequences 四条正负都写：线性历史；每次刷新改写 OID 所以重写后必须重审；录制的解决可能对已变化的冲突过期；worktree 共享 rr-cache、其他 clone 不共享。

Sidecar（`.i18n.yaml`）则是逐节哈希：每个标题节一行 en/zh 哈希，文件头注释写明「编辑任一侧后把另一侧带上并用 `verify-translation-pairing --write` 重录」[9]。rejected 样例（`rejected/architecture/2026-06-16-typed-event-schemas.md`，76 行）保持提案原貌冻结，Status 行一句话给出结论：「运行时事件 schema 注册表被否决；事件映射保持编译期」[9]。proposed 样例（`2026-11-18-tool-reachability-and-initial-disclosure.md`）用两张表定义工具可达性与初始披露两个维度，Alternatives 里解释了为什么早先的「可见性轴」被否（混合了策略、状态与通道）[9]。archived 样例（`2026-07-05-uniform-agent-note-format.md`）在 `Status: implemented` 下多一行 `Archived:` 日期，Alternatives 里一口气否决了八个备选（含「只有约定没有门禁」——理由是约定 Alone 的时代十九个文件已经烂掉）[9]。

### 2.2 四种状态与流转

- **proposed/**：提案在实现前接受评审；尚未构建或只建了一部分 [2]。
- **implemented/**：决策已落地。文件记录决定与被拒项，并**跟随实现保持新鲜**——代码挪了文件、改了包名或默认值，笔记要在同一改动里更新事实（仅事实，不是决策本身）；推翻决策必须写新笔记并互链，旧笔记只有在被完整接管后才可按合并规则删除，且「不得把旧文件改写成它的反面、不得把 git 历史当理由的唯一副本」（`implemented/AGENTS.md:5-13`）[4]。
- **rejected/**：已考虑并否决。「只在其理由还能阻止一次诱惑性错误时保留，否则连 triplet 一起删」[2]。
- **archived/**：冻结历史。只进 implemented 笔记；归档改动只允许移动完整三件套、插入 `Archived:` 日期行、重录 sidecar、修复入链（`archived/AGENTS.md:3-7`）[5]；此后哈希进 `archived/manifest.json`、永久冻结、不再被视为现行权威，文档门禁跳过归档源（含出链）[5]。

流转规则全部机械化：移动目录 = 同一改动里改 `Status:` 行并重写为目标目录的骨架，「门禁否则让这次移动失败」[2]；proposed → implemented 要把 Proposal 改写成现在时的 Decision、把验收与风险折叠进 Consequences [2]。每篇新笔记还触发一次强制 supersession 检查：搜索同主题旧笔记，够格的同一 PR 里归档，部分接管保持互链（`.agents/notes/AGENTS.md:5`）[3]。

### 2.3 谁在什么时候写、怎么被引用和使用

- **写的前提**：根契约条款「只为持久决策理由创建 Agent Notes；机械性/局部改动豁免，包括局部 UI 变化」（`AGENTS.md:158`）[1]。「实质性未来工作的提案从 proposed/ 起步；已拍的决策从 implemented/ 起步」；更新已有笔记优于新建重复笔记；「笔记永远不会被编辑成另一个决策」[2]。
- **怎么找**：活跃树就是工作清单——按 lifecycle/class 目录浏览或直接搜索，「不要加集中式 INDEX.md：它复制路径元数据，还让无关笔记改动竞争一个生成文件」（`.agents/notes/README.md:19`）[2]。
- **怎么被引用**：契约条款尾部的 `[rationale]`/`[rule]` 链接指向具体笔记（npm 发布顺序、禁 unknown 断言、禁含混出处用语、rerere 策略等，`AGENTS.md:133,149,155,167`）[1]。
- **怎么被使用**：技能把笔记当项目记忆——`dsh-find-simplifications` 要求「查阅相关活跃 Agent Notes 里的有意决策；归档笔记是历史示例而非现行权威，永不检查、验证或修复其出链」（`dsh-find-simplifications/SKILL.md:13`）[19]。
- **怎么退场**：小 UI/纯机械改动实现的笔记直接删（三件套一起删并修入链）；有历史决策价值的走归档技能；精简是持续动作，快照历史里有「prune redundant active decision records」这类提交 [27]。
- **日期语义**：文件名日期是「首次提案日」，其余时间交给 git [2]。

**对照本技能已有的做法**（判断）：`project-memory-and-code-map.md` 的决策层是单目录 ADR + superseded 横幅；这套笔记体系在其上加了四样东西。一是状态进路径且流转被门禁逼着重写骨架，状态与内容永远不会不一致；二是 rejected 是一等公民——否决理由放在 Status 行，专拦「最诱惑的错误重试」，快照里 8 篇 rejected 全是「为什么不做」的完整论证 [9]；三是 implemented 是活文档，有「跟随事实更新」的义务，回应了 Nygard「大文档不会保持最新」担忧里 ADR 从不回写的缺口；四是冻结区带哈希 manifest，把「历史记录不被篡改」也变成机器约束。代价同样明确：每篇笔记三个文件的配对维护成本 [11]，1,400+ 篇的语料需要专门的归档技能与门禁来防腐 [5][19]，格式规则本身长到需要一篇 126 行的 README [2]。判断：小团队抄「路径编码状态 + Alternatives 必填 + 拒绝带理由」三个点即可；冻结哈希、三件套配对、supersession 检查是语料过千才有回报的基础设施。

## 3. 仓库内技能库：`.agents/skills/`

`.claude/skills` 是指向 `../.agents/skills` 的符号链接：一份内容、两个工具入口 [12]。技能的调用元数据（谁能触发）也进了门禁——`verify-skill-invocation-metadata` 脚本的自述是「保持 Claude Code 与 Codex 的调用元数据对齐」[16]。

### 3.1 清单（22 个，用途以各自 SKILL.md 为准，已逐个打开核对）

| 技能 | 一句话用途 |
| --- | --- |
| dsh-pr-description | PR 描述的内容与更新规范；`user-invocable: false`，只由 Agent 触发 [13] |
| dsh-merging-stacked-prs | 经 GitHub 官方堆叠 PR 对象落地依赖 PR 链 [14] |
| dsh-doc-writing | 文档创建/重构/审计全流程，含事实核对程序与 kind 模板系统 [15] |
| dsh-error-handling | 错误处理设计原则：类型化失败、空 catch 纪律、可见报告 [17] |
| dsh-ci-test-reliability | 测试隔离与 flaky 防治的设计与诊断 [18] |
| dsh-pre-push-checks | 选推送前最小证据集——见 `references/slimming/guards-and-simplification.md` |
| dsh-code-review | PR 评审导向——同上 |
| dsh-find-simplifications | 找证据支撑的简化机会——同上 |
| dsh-archive-agent-notes | 笔记归档/精简的校准工作流：语义判断，「字数与年龄只是检索辅助，从不是归档标准」[19] |
| dsh-prose-standard | 行文标准：契约完整、删推理叙述；自述「guidance, not a script」（`SKILL.md:8`）[20] |
| dsh-trim-cot-leakage | 清除推理痕迹泄漏；唯一测试是「HEAD 上的读者能否解析每个引用」（`SKILL.md:12`）[20] |
| dsh-translate-docs | 扩展双语文档工作流；`disable-model-invocation: true`，仅用户显式调用 [21] |
| dsh-create-upgrade-guide | 对外可感知的破坏发生当场写升级指南，不推迟到发布准备 [19] |
| dsh-session-projection | 会话投影的创建/扩展/评审规则：可恢复的会话事实进 Projection [19] |
| dsh-speed-up-perf | 性能调查：把「变快」转成可复现的用户路径测量与小的证据支撑修复 [19] |
| dsh-client-ui-ux | UI 设计与评审入口，拥有工作流与视觉基础，references 按需加载 [19] |
| dsh-responsive-ui | 响应式布局的验收要求（390px 最小视口、截断、触控、焦点保持）[19] |
| dsh-official-plugin-artwork | 官方与官方实验插件图标的绘制与评审，设计师审批不可替代 [19] |
| record-browser-gif | 录制浏览器/Web UI 演示 GIF；每个改 GUI 行为的 PR 必须附真实流程录制 [19] |
| agent-experience | 写模型可见工具定义与技能时的信息设计入口；规则本体在被分发安装的 `dsh-doc` 技能内维护 [12] |
| cordis-styling-nitpicking | Cordis 插件所有权与生命周期的专项评审审计（单例状态、副作用、清理依赖）[12] |
| dsh-cua-macos-signing | macOS Computer Use 开发签名的主动建议、配置与解锁 [12] |

### 3.2 组织方式

三个结构特征：

1. **职责分界写在技能开头**：技能拥有「流程与判断标准」，契约拥有「规则本体」。`dsh-merging-stacked-prs` 开篇明说「根 AGENTS.md 拥有 rebase-with-rerere 默认值与作者要求的 merge-forward 例外」（`SKILL.md:8`）[14]；`dsh-ci-test-reliability` 自述「拥有隔离与可靠性决策，不取代测试分层策略、不替推送选命令」（`SKILL.md:8`）[18]。
2. **幂等的外部真相引用**：多数技能先给一节「Read the owning rules」，把 AGENTS.md、docs/、快照指令列为权威，自己只补流程——规则单一来源在技能层也被执行。
3. **references 按需挂载**：`dsh-doc-writing` 明文「只加载任务需要的 reference，每个 reference 从本文件直链，技能没有深层引用链」（`SKILL.md:103-105`）[15]——正是 `context-engineering.md` 渐进披露的仓库内落地。

调用元数据是一等公民：`dsh-pr-description` 标 `user-invocable: false`（Agent 自动触发，用户不直接点）[13]；`dsh-translate-docs` 标 `disable-model-invocation: true` 加 `user-invocable: true`，对应契约条款「只有显式用户调用才能跑 `dsh-translate-docs`」（`AGENTS.md:185`）[1][21]——高风险高成本操作把触发权收回用户手里，且由门禁脚本核对元数据一致 [16]。另一个反复出现的自律句式是「guidance, not a checklist/script」，评审与流程类技能几乎都带（`dsh-code-review/SKILL.md:8`、`dsh-prose-standard/SKILL.md:8`）[20]：技能承认自己是判断辅助，不冒充完备清单。

### 3.3 五个重点技能

**dsh-pr-description**（250 行，全库最长）[13]。PR 描述固定四节：`## Motivation`（一句话问题 + 至少一个同仓库 Issue 引用，PR 号不算 Issue）、`## Changes`（接口变化 / 行为变化 / 模块职责与依赖边，没有就写 None）、`## Testing`（先测试设计后测试条目）、`## AI Usage`（`SKILL.md:19`）；「行为变化」明文把 README、AGENTS.md、技能的变化也算作对读者可观察的行为变化（`SKILL.md:31`）[13]。两处设计最值得看：

- **模块职责与依赖边**：把评审者读 diff 前要判断的两件事（每包单一职责、每条新增依赖必要）变成描述必填项——职责表、逐条 `A → B` 依赖边（从 diff 的 package manifest 取，不从记忆取）、反向边自查、跨包调用伪代码（`SKILL.md:37-43`）[13]。这项要求是增量长出来的：提交历史里先有「要求模块职责与依赖边」、后有「依赖边改为从每个 workspace manifest 取」的修订 [25]。
- **AI Usage 申报**：把每个 PR 的人工/Agent 分工量化成五级（hint/assist/pair/copilot/auto，0–100%，5% 步进）× 五阶段（问题拆解/方案设计/验收测试/技术实现/评审处理），每阶段有成文判据与灰例裁决规则（例如「人逐次改出来的结构算人供给的设计结构」「仅下令流程不算参与」），并钉住外部声明规范 ai-declaration.md v0.1.2 徽章（`SKILL.md:118-190`）[13]。
- **测试设计按变更类型分四种**：行为变化给「场景 × 前行为 × 后行为 × 覆盖测试」矩阵，性能给带测量条件的先后值，重构给不变性证明，纯文档给内容检查方式（`SKILL.md:84-93`）；测试条目只列跑过的，证据放 `<details>` 折叠块（`SKILL.md:95-99`）[13]。
- **更新时序**：创建时 review 行填 n/a；之后只改受影响的行、「不追加变更历史」；评审轮以修复推送且意见回复完毕为止（`SKILL.md:216-222`）[13]。
- 判断：这是把「AI 参与度披露」从感觉变成可分级、可复核、可审计的申报制度，PR 模板全仓统一执行 [22]。

**dsh-merging-stacked-prs**（127 行）[14]。流程与风险控制：

- 前提硬检查：改任何 GitHub 状态前先跑 `gh stack --version`，官方扩展不可用即硬停，「不许退回逐个 merge + retarget 的手工复刻」；跨 fork 链同样硬停（`SKILL.md:10-12`）。
- 堆叠成员资格的唯一权威是 GitHub 官方 `PullRequest.stack` GraphQL 对象而非 base 分支推断，查询命令直接内嵌在技能里（`SKILL.md:20-46`）。
- 补链只在全体作者一致时自动 `gh stack link`；「永不自动解散、重排或重建已有 stack——link 是增量的，已合并或排队的条目无法 unstack」（`SKILL.md:52-66`）。
- 刷新只在需要时做：默认 rebase 且先开 rerere、逐个检查回放的冲突解决；merge-forward 仅限作者明确要求（`SKILL.md:68-75`）。
- 合并必须经 `gh stack merge` 整链提交，不带 `--delete-branch`、不手工 retarget；「不许绕过合并要求——原生合并报阻塞就去处理阻塞，不许回退到 `gh pr merge`」（`SKILL.md:83-99`）。
- 落地后逐 PR 确认 `MERGED` 才算完成，「排队中不等于落了」（`SKILL.md:101-109`）；分支删除是独立收尾且要求「无开放 PR 以此为 base」的零依赖检查（`SKILL.md:111-117`）。
- 文末 checklist 七项可勾选核对（`SKILL.md:119-127`）[14]。判断：风险控制逻辑一致——不可逆或外部状态操作要么硬停问人，要么全部经官方 API 留痕。

**dsh-doc-writing**（132 行）[15]：

- 八步工作流：读契约 → 分类页面 → 就近放置 → 定义读者起点 → 写元数据与内容 → 双语同步 → 逐条核证 → 跑门禁并重读 diff（`SKILL.md:26-37`）。
- 最硬的是「事实核对程序：测试，不要假设」——「一个操作主张的唯一可采证据是运行过它」：写进文档的每条命令、配置、默认值都要在当前 checkout 上照实执行并记录观察；「依赖你没有的密钥或网络的主张，要说明并指名验证属主，而不是断言行为」；复现不了的删掉，「主张复现失败时，修的是主张不是测试」（`SKILL.md:39-47`）[15]。
- kind 类型系统：每种 `kind` 唯一映射到一个模板文件，文档检查从同一机械事实推导预期类型；新增 kind 必须同时带模板、归属位置和一个专注检查（`SKILL.md:49-62`）[15]。
- 质量标准里有一条专门给 Agent 的：「Agent-readable：元数据、稳定标题、锚点、术语、归属与状态支持不加载全语料的定向检索」（`SKILL.md:82`）[15]——文档的读者模型明确包含检索型 Agent。

**dsh-error-handling**（89 行）[17]：

- 原则：预期失败要类型化（`HarnessError` 基类、稳定 `UPPER_SNAKE_CASE` 码、机器身份与展示文本分离、「永不靠解析消息路由处理」）；在依赖被自己拥有的位置转换外来错误并保留 `cause`，「永不把 HarnessError 再包回普通 Error」；跨进程边界只传 `name`+`code` 再重建（`SKILL.md:12-16`）。
- 工具失败的注册表语义逐类列出：参数错误、上下文缺失、取消、依赖失败各用什么类与码（`SKILL.md:20-29`）[17]。
- 空 catch 纪律最细：`try` 只允许一条语句（一条以上时「理由只覆盖一个预期失败，却把其余连同 TypeError 一起丢掉，且早期语句失败让调用方看到成功」）、绑定必须命名预期失败（`catch (_cleanupFailed)` 而非 `catch {}`）、注释必须说明「丢弃为什么安全」、只豁免部分失败时用非空 catch 测 `code` 再重抛其余（`SKILL.md:41-77`）[17]。
- 分工声明清晰：「检查器查形式，评审查名字和理由是否属实」（`SKILL.md:39`）[17]。
- 报告要求：未受信状态与未知结局必须可见，「永不无保证地声称成功、已回滚或可安全重试」（`SKILL.md:79-85`）[17]。
- 文末列思想源头：Meyer 契约式设计、Sutter 异常安全、Armstrong 的 Erlang 监督（`SKILL.md:89`）[17]。

**dsh-ci-test-reliability**（131 行）[18]：

- 核心模型是「在真实 CI 拓扑下仍正确，而非安静工作站上正确」：文件内、跨文件/worker、同 job 多进程、跨 job 共享主机四层可能重叠，进程隔离不隔离主机端口、可预测路径、外部服务（`SKILL.md:18-29`）[18]。
- 资源用属主的原子分配器：网络夹具 `listen(0)` 后从就绪的服务器读地址，「永不先扫空闲端口再绑定」；进程全局状态（env、cwd、假定时器、locale、模块 mock、全局 fetch 拦截）视为独占可变资源——先记录原值缺失还是存在、精确还原、立即注册还原、最小作用域 `try/finally`（`SKILL.md:31-54`）[18]。
- 平台语义逐条列举：Windows env 名大小写不敏感、句柄异步释放需按观测竞争定容的有界重试、无 POSIX 权限/信号语义的用例要显式平台跳过并写明理由，而不是到处弱化断言（`SKILL.md:56-65`）[18]。
- 超时预算对着 CI lane：套件内收紧的超时会压低 CI 已给的预算，「收紧值必须带为什么更紧的理由」；hook 预算随用例预算一起提（`SKILL.md:67-73`）[18]。
- 「证明目标回归」：新静态或语料守卫要临时引入被拒案例观察失败；竞态测试要用 barrier 证明重叠，重复执行不是竞态测试（`SKILL.md:91-100`）[18]。
- 「拒绝掩盖 flaky 的修法」清单：加超时、加重试、全串行、吞错、弱化断言、normalize 不稳定行为、清理前加 sleep——全部不得作为根因修复呈报（`SKILL.md:102-114`）[18]。

## 4. PR 流程

描述结构与验收字段见第 3.3 节。流程规则由契约条款、决策笔记、技能三层衔接：

- **历史策略**：拆分独立变更、「在扩散前修好引入问题的那个 PR」；刷新分支默认 rebase 且先开 rerere，merge-forward 只在 PR 作者明确要求时用；改写一律 `--force-with-lease`，禁止裸 `--force`（`AGENTS.md:167`）[1]。这条策略本身是一篇决策笔记（Problem 写动机、Decision 写 rerere 的具体设置与例外）[9]，引入提交见 [24]。
- **改写的后续义务**：`dsh-pre-push-checks` 落成操作——改写前记录远端分支确切 OID、用精确租约推送、推送后重取头指针并重审未解决评审线程，「改写前的提交哈希与评论锚点不是现行证据」（`dsh-pre-push-checks/SKILL.md:82-86`）[21]。
- **堆叠 PR**：同仓库依赖链必须用 GitHub 官方堆叠特性落地（拆分与合并的风险控制见 3.3）；评审意见的传播走 cookbook 专页（`dsh-merging-stacked-prs/SKILL.md:8`）[14]。同步后的缺口有专门补法：`gh stack sync` 把级联 rebase 与推送作为一步完成、无法在中间插本地校验，所以事后必须立即逐层重查头指针与改动范围、补跑证据，「证据齐之前保持每个 PR 不合并、校验报 pending」；失败就修了再推正，不许因为 sync 成功就宣称就绪（`dsh-pre-push-checks/SKILL.md:88-97`）[21]。
- **证据面匹配**：契约要求「证据与改动面匹配」（`AGENTS.md:119`）[1]，技能展开成面 → 证据的对照表：包行为跑属主测试文件、文档与笔记跑 `doc-sync`、模型可见输出跑无密钥快照、发布路径跑构建冒烟、供应商行为跑真实 API e2e；「不重复已通过的检查」，全量本地预演只在用户明确要求、诊断 CI 或改动真的横贯全仓时做（`dsh-pre-push-checks/SKILL.md:29-45,78-80`）[21]。
- **失败处理**：推送前相关检查失败就停下修或说明阻塞，「不许推上去指望 CI 结果不同」（`dsh-pre-push-checks/SKILL.md:99-101`）[21]。
- **评审规则衔接**：契约的 Review rules 节（自审核心指南、改面之前读防御模式，`AGENTS.md:175-177`）[1] 被两个消费者落实——`dsh-code-review` 要求评审者「先读要求再读 diff：凭记忆评审规则正是违规通过评审的方式」（`SKILL.md:10`）[23]，并用 `change-scope` 命令核实改动范围而不是目测 diff（`SKILL.md:8`）；防御模式文档每条规则都写「必须成立什么、评审者用什么条件判断、边界与例外谁批、正反例」，开篇就是「改什么 → 读哪页」路由表 [8]。
- **GUI 硬验收**：每个改变产品可见 GUI 行为的 PR 必须附从该 PR 真实服务器与模型流程录制的 GIF（`record-browser-gif/SKILL.md`）[19]，PR 描述的披露表要求无 GIF 时写明原因（`dsh-pr-description/SKILL.md:103-110`）[13]。
- **标签**：一个 `kind/*`、所有实质 `area/*`（`AGENTS.md:168`）[1]。

## 5. 文档维护机制

### 5.1 双语配对

- **三件套**：每个受管文档是三个同目录兄弟文件 `foo.md`、`foo.zh.md`、一致性记录 `foo.i18n.yaml`，「PR 永远不让一种语言单独落地」；两种语言权威平等，中英谁先写都合法，约束是「说同一件事」（`docs/i18n/README.md:9-10`）[11]。
- **一致性记录**：按标题节哈希两侧内容（代码块与生成区域除外），结构镜像逐项核对——标题深度、表格行列、列表种类与计数、链接目标及其 query/fragment 后缀（`docs/i18n/README.md:10`）[11]。
- **存在校验**：`verify-translation-pairing` 属于 `doc-sync` 与 CI；「同一 PR 里直接更新对照语言并用 `--write` 重录」是成文规则，不同步直接红（`docs/i18n/README.md:42`）[11]。
- **门禁的自知之明**：文档明写「绿灯只意味着配对在这些确切内容上被确认过，不意味着确认是可靠的——它查哈希与结构，判断不了两侧是否真的同义；那是评审的一半合同」（`docs/i18n/README.md:44`）[11]。
- **范围与豁免**：覆盖根 CONTRIBUTING、SAFETY、全部非 vendor README 与 `.agents/notes/**`、`docs/**`、`python/**` 下的活跃文档；归档笔记被排除在演化门禁外、由专属校验封存；Agent 指令文件（各 AGENTS.md）明确只维护英文（`docs/i18n/README.md:48`）[11]。

### 5.2 docs/ 目录自己的 AGENTS.md

- **「一个事实一个家」的 tier 表**：根 AGENTS.md 只放「每个会话都要在上下文里的 standing orders，每条一到三行并链接其家」；架构文档放有序地图；决策理由归 Agent Notes；防御模式放评审强制规则；核心指南放带编号的写码规则；事故叙事只准住在 postmortem/（`docs/AGENTS.md:21-37`）[10]。
- **两条机器兜底的写作规则**：一段话一个物理行（编辑器软换行，`verify-md-wrap`）；围栏 `ts` 块必须能编译（`doc-typecheck`），贴的类型声明走专门的 fence 标记防漂移（`docs/AGENTS.md:43-45`）[10]。
- **字数预算**：「搬走 → 压缩 → 只有确需空间才提上限并在 PR 里说明 manifest diff」的顺序政策；「上限是护栏不是削减目标；低于目标时至少留 5% 余量」（`docs/AGENTS.md:50-60`）[10]。
- **slop checklist**：重复规则、越层历史、「已实现！」状态注、手抄目录、推理叙述、加粗通胀、implemented 笔记里的 spec 腔（`docs/AGENTS.md:62-74`）[10]。
- **历史引用的反直觉规定**：维护中的文件拒绝含十六进制字母的 commit 标识符，历史指认用 PR 号或 tag——十六进制 SHA 对读者不可核认，PR 页才是可点开的证据（`docs/AGENTS.md:78`）[10]。判断：这与本知识库「`路径:行号` + commit」的证据格式相反，是两种都成立的取舍——他们的文档面向大量外部读者，PR 号人人可访问；我们的拆解面向要回溯源码的工程师，快照 commit + 行号更精确。

### 5.3 CONTRIBUTING.md 与 SAFETY.md

- **CONTRIBUTING.md**：明确「暂时不接受外部 PR」，贡献路径是 Discussion 报 bug/投票、生态插件（打 `dsh-plugin` topic）、写文章答疑；并声明「仓库是一个想法、一份官方展示、灵感来源，不是命令」（`CONTRIBUTING.md:9-19`）[26]。判断：第 4 节的全部 PR 机制（堆叠 PR、AI Usage 申报、标签）是内部团队的自治流程，公开只是顺带可见——学习时不必假设它依赖 GitHub 开源协作形态，反过来也说明这套机制对小团队同样可用。
- **SAFETY.md**：项目是实验性 developer preview、未经安全审计，能执行模型生成的代码与命令、加载第三方插件、访问网络/进程/凭据/文件；沙箱与审批「降低风险但不保证隔离」，不许当作不可信负载的唯一安全控制；负责任用法五条——最小权限、一次性虚机/容器或专用环境、备份可访问文件、不轻易暴露凭据、放行前审查插件/配置/命令（`SAFETY.md:5-23`）[26]。它与契约第 111–113 节呼应：Agent 遇到沙箱拦截要重试提权，但「永不绕过产品沙箱」（`AGENTS.md:113`）[1]。

## 6. 可迁移的做法

| 这个仓库怎么做 | 证据 | 小团队最小等价物 | 何时不该照搬 |
| --- | --- | --- | --- |
| 契约自身长度进字数门禁（ceiling 2120 词） | 预算清单 `doc-budgets.manifest.json:2`[13] | 契约超 200 行就拆（判据见 `agents-md-guide.md`），可加一行字数检查 | 契约还很小时上预算门禁是仪式感 |
| 决策记录状态进路径、流转强制重写骨架 | `.agents/notes/README.md:9-19,119-121`[2] | 单目录 ADR + `Status:` 行 + 模板里「考虑过的方案」必填（`assets/ADR.template.md`） | 笔记几十篇以内，目录编码与格式门禁都是过度工程 |
| rejected 笔记保留一行否决理由在状态行 | `.agents/notes/README.md:72-74`[2]；样例 [9] | ADR 模板加「已否决」状态，否决理由一句话 | 无 |
| implemented 记录跟随实现更新事实 | `implemented/AGENTS.md:5-13`[4] | 决策条目里的路径/默认值变更时顺手同步 | 纯历史存档型 ADR 无需此义务 |
| 「每条可脚本化的规则配门禁」成文为规则 G.3 | `docs/core-guidelines/general.md:120`[10] | 违规可用 rg 查的条款就挂推送前脚本（`agents-md-guide.md` 三种归宿） | 需要人判断的规则留在评审清单 |
| 技能 = frontmatter 触发描述 + 开头职责分界 + references 按需 | `dsh-doc-writing/SKILL.md:103-105`[15] 等 | 重复流程写成 SKILL.md（`context-engineering.md` 第 5 节） | 项目技能少于约 10 个时不需要调用元数据门禁 [16] |
| 推送前只跑最小证据、CI 兜底全量 | `AGENTS.md:120`[1]；`dsh-pre-push-checks`[21] | 最小充分命令 + 镜像 CI 的推送前脚本（`verification-discipline.md`） | CI 缺位的仓库不能这么省 |
| 测试设计按变更类型给矩阵、守卫要负控制 | `dsh-pr-description/SKILL.md:84-93`[13]；`dsh-ci-test-reliability/SKILL.md:91-100`[18] | PR 模板固定「测试设计」一节，新守卫必须演示过失败 | 无 |
| 文档主张必须实际运行过才可写 | `dsh-doc-writing/SKILL.md:39-47`[15] | 命令与默认值写进文档前先跑一遍 | 纯概念文档无需此程序 |
| PR 强制 AI 参与度五级申报 | `dsh-pr-description/SKILL.md:118-127`[13] | 一行「AI 参与：无/部分/主要」进 PR 模板 | 团队不需要度量或对外声明 AI 参与时是纯开销 |

**任何用 AI coding 的项目都该学**（判断）：

1. 决策记录强制 `Alternatives considered`——「没有记录击败了谁的决策会招致重新诉讼」是对 ADR 实践最有用的一条补丁 [2]。
2. 「声明 + 门禁」双层写法被制度化成 G.3，新规则落地的同一次改动里配检查，而不是「以后再说」[10]。
3. 会话视角泄漏的清理判据——「HEAD 上的读者、无任何会话记录，能否解析每个引用、核验每个主张」（`dsh-trim-cot-leakage/SKILL.md:12`）[20]——适用于一切写给未来读者（人和 Agent）的文本。

**依赖它的规模、不该照搬**（判断）：

1. 1,400+ 篇笔记的三文件配对、冻结哈希 manifest 与专属归档技能——语料上这个量级才有回报 [2][5]。
2. 91 个 `verify-*` 门禁加门禁调度器组成的矩阵——先有真实违规频谱再逐个长出来 [7]。
3. 每文件 100% 覆盖率门禁与官方堆叠 PR 流程——前者是重运营决策，后者依赖 GitHub 原生 stack 特性与 `gh stack` 扩展可用性 [1][14]。

## 7. 与本技能已有文件的对照

- `agents-md-guide.md`：印证「契约一句话 + 守卫脚本」的归宿表——G.3 是它的制度化版本 [10]；补充了它没讲的「契约自身的治理」（Editing these instructions 节 + 字数门禁）[1][13]；嵌套问题上它用符号链接代替内容复制，比「就近优先的嵌套文件」更进一步。
- `project-memory-and-code-map.md`：其五层记忆的「决策层」在这里长出了生命周期、活文档义务与冻结区（第 2 节）；「按需生长、不建集中索引」得到明确印证（`.agents/notes/README.md:19`）[2]；进度层对应它的快照与升级指南体系，机制不同（待验收清单 → 升级指南门禁）。
- `context-engineering.md`：印证渐进披露与「工具做确定性的事」——技能 references 按需加载、门禁吃确定性检查、技能只做判断流程 [15][18]；root AGENTS.md 被 tier 表定义为「每会话常驻的 standing orders」（`docs/AGENTS.md:21`）[10]，正是该文「常驻层要短要硬」的仓库内表述。

## 未核实

- 快照 commit 之后这些文件是否变化；文中所有行号只对 `841f76d` 有效。
- 各 `pnpm run` 命令与门禁的实际行为（含 `verify-upgrade-guides`、`verify-concrete-terms`、`verify-export-jsdoc` 的具体规则）只核对了脚本存在于快照 scripts/ 目录，未执行；「91 个 verify-*」按文件名统计，可能含 spec 副本口径。
- CI 全集（`.gitlab-ci.yml` 与 GitHub workflows 的 gate 矩阵）未逐一核对。
- 外部声明规范 ai-declaration.md v0.1.2 的内容未读取；徽章 URL 是否可达未验证。
- GitHub 官方 PR stack 特性（`PullRequest.stack` GraphQL 对象）的公开可用性未独立核实，仅有技能文本为证。
- 笔记与技能的英文计数含少量边界文件未逐个人工分拣（各状态目录的 AGENTS.md 已排除）。

## 来源

以下 [oss] 均指快照 commit `841f76d3c51966375ebed9b25512ebce4ac02079`（MIT），路径相对快照根目录；`[case]` 为 GitHub 提交永久链接。

1. [oss] 根 `AGENTS.md`（193 行）；`CLAUDE.md` 为其符号链接（`ls -la` 实测）—— https://github.com/deepseek-ai/deepseek-harness/commit/841f76d3c51966375ebed9b25512ebce4ac02079
2. [oss] `.agents/notes/README.md`（126 行：布局命名、分类、归档、格式、流转、双语）
3. [oss] `.agents/notes/AGENTS.md`（RFC 定位与 supersession 检查）
4. [oss] `.agents/notes/implemented/AGENTS.md`（保持新鲜义务）、`.agents/notes/archived/AGENTS.md`（冻结与封存）
5. [oss] `archived/manifest.json`（SHA-256 封存清单）与 `verify-archived-agent-notes` 校验脚本（快照 scripts/ 目录）
6. [oss] `lefthook.yml`（pre-commit 五组检查、pre-push 仅 typecheck）
7. [oss] 快照 scripts/ 目录清单（414 个文件、`verify-*` 91 个，`ls` 实测）
8. [oss] `docs/defensive-patterns/README.md`、`docs/core-guidelines/README.md`
9. [oss] 样例笔记：`implemented/process/2026-11-19-prefer-rebase-with-rerere.md` 及其 `.i18n.yaml`、`rejected/architecture/2026-06-16-typed-event-schemas.md`、`proposed/architecture/2026-11-18-tool-reachability-and-initial-disclosure.md`、`archived/process/2026-07-05-uniform-agent-note-format.md`
10. [oss] `docs/AGENTS.md`（78 行文档标准）、`docs/core-guidelines/general.md`（G.3）、`doc-budgets.manifest.json`
11. [oss] `docs/i18n/README.md`（71 行配对合同）
12. [oss] `.agents/skills/` 与 `.claude/skills` 符号链接（22 个技能，`ls` 实测）；`agent-experience/SKILL.md`、`cordis-styling-nitpicking/SKILL.md`、`dsh-cua-macos-signing/SKILL.md`
13. [oss] `.agents/skills/dsh-pr-description/SKILL.md`（250 行）、`doc-budgets.manifest.json`
14. [oss] `.agents/skills/dsh-merging-stacked-prs/SKILL.md`（127 行）
15. [oss] `.agents/skills/dsh-doc-writing/SKILL.md`（132 行）
16. [oss] `verify-skill-invocation-metadata` 校验脚本（快照 scripts/ 目录）
17. [oss] `.agents/skills/dsh-error-handling/SKILL.md`（89 行）
18. [oss] `.agents/skills/dsh-ci-test-reliability/SKILL.md`（131 行）
19. [oss] 其余技能 SKILL.md：`dsh-archive-agent-notes`、`dsh-create-upgrade-guide`、`dsh-session-projection`、`dsh-speed-up-perf`、`dsh-client-ui-ux`、`dsh-responsive-ui`、`dsh-official-plugin-artwork`、`record-browser-gif`、`dsh-find-simplifications`
20. [oss] `dsh-prose-standard/SKILL.md`、`dsh-trim-cot-leakage/SKILL.md`、`dsh-code-review/SKILL.md`
21. [oss] `dsh-pre-push-checks/SKILL.md`（139 行）；`dsh-translate-docs/SKILL.md`（frontmatter 调用限制）
22. [oss] `.github/pull_request_template.md`
23. [oss] `dsh-code-review/SKILL.md`（先读要求再读 diff）
24. [case] 提交 54f44f3681cd150a8fff5f3bcd8aa7be809e36fe「docs(agents): prefer rebase with rerere for PR branch refreshes」——rerere 偏好进入技能与契约 —— https://github.com/deepseek-ai/deepseek-harness/commit/54f44f3681cd150a8fff5f3bcd8aa7be809e36fe
25. [case] 提交 961a8c7920063bd26019d6cfa4630d2bf89aef2d「docs(skills): require module responsibilities and dependency edges in PR descriptions」及其修订 d97276d87659de0a76abb505e12d1a3065b520cc——PR 描述的依赖边制度是增量长出来的 —— https://github.com/deepseek-ai/deepseek-harness/commit/961a8c7920063bd26019d6cfa4630d2bf89aef2d
26. [oss] `CONTRIBUTING.md`、`SAFETY.md`、`README.md`
27. [case] 提交 c7f66d13a646ae54926bc3784f7544db643d6653「docs(notes): prune redundant active decision records」——活跃笔记语料的主动精简 —— https://github.com/deepseek-ai/deepseek-harness/commit/c7f66d13a646ae54926bc3784f7544db643d6653
