# 项目记忆与代码地图：给每次失忆的读者搭入口层

AI 每次会话都从零开始，仓库文本是它唯一的持久记忆。本文讲怎么把这个记忆分成五层（规则 / 术语 / 决策 / 入口地图 / 进度），每层防什么失败、何时更新、怎么查新鲜度。样本取自 `ddcat-ai/open-ai-canvas`（MIT，下称「案例」）commit `037b58332f972d37f3d37f5ac29c629d664079d4` [1]。

**贯穿示例**：本文的地图、术语、ADR 条目都作用在「墨水台」——假想的 AI 写作工作台仓库（前端 React + TypeScript 在 `web/`，后端 Go 在 `backend/`，用户与开发者文档在 `docs/`）。所有墨水台路径与条目均为示例。

## 先讲问题：记忆缺层时的四类失败

1. **命名漂移**：同一概念在不同会话里被叫成两个名字，旧名回潮，检索和讨论都错位。
2. **决策遗忘**：AI 重新提议几个月前已否决的方案，团队重复讨论、走回头路。
3. **把提案当现状**：把「提案未实施」的设计文档、「历史归档」的方案当代码事实来引用。
4. **入口靠猜**：没有地图时，AI 从文件名猜架构，把业务写进错误的层。

另一面，记忆不是越全越好：全量文件清单和全域术语表会膨胀失修，AI 读不起、人也维护不起。设计目标是按需生长、每条有真实事故背书（判断）。

## 五层记忆

| 层 | 载体 | 防什么 | 维护时机 |
| --- | --- | --- | --- |
| 规则 | AGENTS.md | 行为越界、幻觉 API | 事故发生后 |
| 术语 | CONTEXT.md | 命名漂移 | 混淆实际发生时 |
| 决策 | ADR | 重新提议已否决方案 | 决策拍板时 |
| 入口地图 | 代码地图 | 入口靠猜、地图膨胀 | 入口/调用链变化时 |
| 进度 | features、pending-test、CHANGELOG | 「已实现」冒充「已确认」 | 每次交付 |

规则层的写法见 `references/workflow/agents-md-guide.md`，下面讲其余各层。

### 术语层：CONTEXT.md——带 Avoid 反例的微型术语表

open-ai-canvas 的 `CONTEXT.md` 只有 17 行、3 个词条（产出模型 / 选用模型 / 媒体信息），每条是「术语 + 一句定义 + `_Avoid_` 禁止别名」，三个术语互为禁止别名（`CONTEXT.md:7-17`）[2]。起点是真实事故：一个模型字段承担两种语义导致产出事实被覆盖（ADR-0009，`docs/adr/0009-produced-model-separate-from-selection.md:5`）[2]。

两个工程要点：

- **与实现同提交**：commit `3ef40e1d` 同时落地 ADR-0009、`CONTEXT.md`、实现文件（49 行）和 162 行测试 [2]——术语不会先于实现悬空，也不会落后实现太久。
- **按需增长**：只在混淆实际发生、旧名回潮时新增词条。判断：这种「每条都有事故背书」的微型表，比预防性的全域术语表更适合 10 人以下加 AI 协作者的团队。

墨水台对应词条（示例）：**草稿快照**：用户手动保存时冻结的正文版本，回答「投稿时看到的是什么」；_Avoid_: 自动保存版本（语义不同：自动保存版本随输入滚动覆盖，不构成投稿依据）。

### 决策层：ADR——标题即结论，否决理由必填

open-ai-canvas 的 10 份 ADR 格式统一：标题即决策一句话，正文为状态/日期、背景、决策、考虑过的方案、后果 [1]。Nygard 的原始论证支撑这两个设计：不记动机，后来者只剩「盲从或盲改」，两者都有害；每份 ADR 一两个决定、一两页长，「大文档永远不会保持最新」；编号连续单调、不复用，状态在 proposed/accepted 之上可以 superseded [10]。

- **「考虑过的方案」必填**，每条写「方案 → 否决理由」。AI 每次会话失忆，看到架构问题时最自然的想法往往就是被否决过的那一个——这段是唯一能拦住它的东西。Nygard 的对应设计是后果段必须写全（不只写正面的），且「一个 ADR 的后果常常成为后来 ADR 的背景」[10]——所以按编号顺序读就是决策演化史。
- **废弃不删除，加横幅**：已废弃的 ADR 文件头加「已被 XX 取代，仅保留历史记录」（`docs/adr/0001-editor-integration-boundary.md:5`）[2]。与 Nygard 的处理一致：保留旧件、标注 superseded、指向替代者 [10]。

触发标准是「决策会被后来的协作者（含 AI）问为什么」，不是变更量：单一语义拆分的 0009 只有 11 行也成文 [2]。写法与模板见 `assets/ADR.template.md`。

### 入口层：代码地图——功能到入口文件，不列全量

open-ai-canvas 的代码地图（`docs/content/docs/backend/code-map.mdx`，404 行）按「产品功能 → 入口文件」组织：每节给该功能的后端调用链（HTTP 链 → app → repository）与前端入口（页面/服务/纯函数），配责任边界表和调用链图（:202-242,310-334）[2]。两条自维护规则写在文内：「这是一张入口地图，不罗列所有文件」（:186）、「新增功能时只更新本页的主要入口，不增加逐文件清单」（:372）[2]。调研抽查 12 个条目指向的文件，12/12 存在 [1]。

#### 完整示例：墨水台的代码地图（示例节选）

```markdown
# CODE_MAP.md
本文件是入口地图，不罗列所有文件。新增功能时只更新对应小节的主要入口。

## 导出为 Markdown 包
- 后端：backend/internal/handler/export.go -> backend/internal/export/assemble.go
  -> backend/internal/repository/export_job.go
- 前端：web/src/pages/project/ExportDialog.tsx、web/src/services/api/export.ts、
  web/src/lib/markdown-pack.ts
- 边界与陷阱：导出读从库，主从延迟下刚保存的文章可能缺页；取消语义见 docs/export.md

## 协作与评论
- 后端：backend/internal/handler/comment.go -> backend/internal/service/comment.go
  -> backend/internal/repository/comment.go
- 前端：web/src/pages/editor/CommentPanel.tsx、web/src/stores/comment.ts
- 边界与陷阱：删除评论是软删（deleted_at），物理清理由夜间任务处理

## 查法
1. 先按问题找功能小节，再从入口文件顺调用链读。
2. 本文件没有对应小节时，先怀疑地图过期：用 git log 核对该功能最近改动，确认后再补条目。
```

#### 「我要解决 X → 读哪个文件」条目的写法标准

| 标准 | 反例（墨水台，示例） | 正例 |
| --- | --- | --- |
| 问题用使用者措辞，不用内部模块名 | 「export 聚合器」（要先懂内部命名才能查） | 「导出为 Markdown 包」 |
| 入口给到文件级，链路顺序 = 请求方向 | 「导出相关代码在 backend/internal/export/」（目录级，还要猜） | handler -> assemble -> repository 三级链 |
| 每节带一句边界陷阱 | 「评论模块比较复杂，注意各种情况」（无信息量） | 「删除评论是软删，物理清理由夜间任务处理」 |
| 粒度 O(功能)，不罗列全量文件 | 逐文件清单节（必然失修） | 每节三五行 |

代码地图在 Diátaxis 分类里是典型「参考」类文档：中立描述是关键要求，结构应镜像产品的结构（像地图对应疆域），准确与一致是底线 [8]。推论：地图里不夹教程（教程放用户文档）、不带观点（观点放 ADR）、每节格式统一（读者靠位置预期找内容）。

### 进度层：features、pending-test、CHANGELOG

「已实现」与「已确认」在这里被制度性分开：

- 契约条款：「已实现但未由用户确认的变化先写入 pending-test.mdx」（`AGENTS.md:185`）[2]。
- 三态句式：「已实现：…」「已验证：附命令与数字」「待人工验收：checkbox」（该仓 pending-test.mdx 6178 行、653 节统一此句式）[1]。把「没跑」也写出来，比含糊带过诚实。
- 面向用户的变更进 CHANGELOG，且该仓用 CI 强制「tag == VERSION 文件 == CHANGELOG 版本节」三方一致（`.github/workflows/publish-images.yml:66-69`）[2]。

验证语义的展开见 `references/workflow/verification-discipline.md`；CHANGELOG 与专题文档的分工见 references/docs-maintenance.md。

### 横切层：索引状态标注

文档多于十份后，需要一张索引给每份文档标生命周期：该仓 `docs/index.md` 给设计文档带括号注——「（提案，未实施）」「（核心代码已实施，待真实链路验收）」「（历史归档，停止实施）」（`docs/index.md:16-58`）[2]。没有状态注，AI 会把提案当现状、把归档方案当代码事实。反例：该仓有一份计划文档把维护者本机绝对路径写成「AI 必读权威源」，外部不可达（案例「规格与计划」节 [1]）。

## 记忆的三个加载档：持久的、会话内的、工具自动的

五层按**内容**分；按**加载时机**分是另外三档，混用会导致「该持久的丢在聊天里、该轻量的塞进持久层」：

| 档 | 载体 | 谁写 | 谁在什么时候读 | 墨水台示例 |
| --- | --- | --- | --- | --- |
| 持久 | AGENTS.md、CONTEXT、ADR、代码地图、CHANGELOG | 人签核，AI 执行 | 每会话常驻（规则）或按需（其余） | 规则文件、docs/adr/ |
| 会话内 | 任务简报、notes / progress 文件 | 派活时人给，agent 更新 | 本会话与续接会话 | 导出功能的进度文件 |
| 工具自动 | auto memory 等 | 工具自己判断 | 启动加载索引，正文按需 | —— |

会话内文件的形态有实证参照。Anthropic 的长任务实践里，每个编码会话开头先读 git log 与进度文件再动手，特性清单存 JSON、每项带 `passes` 字段、agent 只允许改这个字段 [6]；结构化笔记（NOTES.md 类文件）正是 Anthropic 给「里程碑式迭代」推荐的长任务手段 [5]。Cline 的 Memory Bank 是反面参照：六文件层级（projectbrief / productContext / systemPatterns / techContext / activeContext / progress）可行，但要求「每个任务开始时读全部记忆文件，这不是可选项」——全量重读的 token 代价随文件增长线性上升 [3]。

选档的判断分支：

- **小仓库（文档总量一屏读完）**：全量读便宜，直接一个 AGENTS.md + 一个 README，别建机制——上机制的维护成本超过内容本身。
- **中等（十到几十份文档）**：本篇的五层 + 按需加载；入口文件当索引用。
- **大仓库或跨会话长任务**：索引 + 主题文件两段式——Claude Code 的 auto memory 只在会话启动加载 `MEMORY.md` 索引的前 200 行（25KB 上限），主题文件用到再读，且「跳过任何能从代码推导的内容」[4]；这正是 Cline 全量读的改良方向 [3]。

选错的代价：小仓库照搬大仓库机制，索引比内容还长；大仓库靠全量重读，token 与失修双双失控。压缩、子代理等 token 机制细节归 references/context-engineering.md；规格工件（spec/plan/tasks）归 references/spec-driven-development.md，本篇不重复。

## 上下文预算：入口文件多长合适

可用的公开锚点：OpenAI 的 AGENTS.md 压在约 100 行，明确是「地图不是千页手册」[9]；Claude Code 建议规则文件 200 行内 [4]。墨水台的预算分配（示例，判断）：

| 文件 | 目标长度 | 加载方式 | 超长怎么办 |
| --- | --- | --- | --- |
| AGENTS.md | ≤ 200 行 | 常驻 | 条款下沉专题文档或守卫脚本 |
| CODE_MAP.md | ≤ 150 行（约 20-25 个功能节） | 任务相关时整体读 | 功能节按产品域拆二级地图 |
| CONTEXT.md | ≤ 一屏（约 10 词条） | 混淆发生时读 | 超了优先改命名，不继续登记 |
| docs/ 专题文档 | 不设上限 | 按需单篇读 | —— |

原则：越常驻的文件越短；越按需的文件越可以长。入口文件写「路径 + 一句话」，正文留在被指向的文件里——这正是 just-in-time 检索的仓库版：上下文里存轻量标识符，运行时才取本体 [5]。

## 保持新鲜的机制

### 谁在什么时候更新

| 层 | 更新时机 | 与谁同提交 |
| --- | --- | --- |
| 术语 | 混淆发生的那次 PR（与实现、测试、ADR 同提交）[2] | 实现 + 测试 |
| ADR | 决策拍板时，实现前后皆可（该仓有「规格早 40 分钟」的实证 [1]） | 实现（尽量） |
| 代码地图 | 入口文件或调用链变化的同一次 PR | 被移动的入口 |
| pending-test | 每个已实现未确认的变化写入；用户确认后翻转状态 | 功能代码 |
| CHANGELOG | 面向用户的变更，随版本发布 | 发布流程 |

### 怎么发现过期

1. **存在性抽查（机器）**：地图/索引里每个路径必须存在——最低标准，几十行脚本可查。该仓恰恰缺这个护栏：文档站索引列出了不存在的页面（案例「不一致」第 2 条）[1]。墨水台的检查脚本示例（示意，非真实代码）：

```text
// scripts/check-code-map.mjs（示例）
// 1. 读 CODE_MAP.md，正则提取所有反引号内的仓库路径（去重）
// 2. 逐个 fs.existsSync；缺失则打印条目所在小节并退出码 1
// 3. 挂进推送前脚本与 CI，地图里一条死路径都推不上去
```

2. **状态注核对（人工抽查）**：索引括号注与实际实现进度是否一致。
3. **commit 日期核对（便宜的人工）**：记忆条目与实现是否同提交或接近——同提交的实践让这一步只是顺手翻一下该提交 [2]。
4. **内容级核对（只能人工）**：条目说「此文件负责 X」，文件内容是否仍负责 X，机器查不了——这是代码地图与 AST 守卫的本质差距（判断）。
5. **升级项（文档量大时）**：OpenAI 的 doc-gardening 后台 agent 周期性找「与代码行为不再匹配」的文档开修复 PR [9]；量没到之前不要养它。

### 自动生成的地图算不算记忆

DeepWiki 这类工具把 GitHub URL 里的 github.com 换成 deepwiki.com 就得到自动生成的仓库 wiki，发布时已索引五万多个头部公共仓库，定位是「Devin Wiki / Devin Search 的免费公开版」[7]。判断：自动生成的地图适合**陌生仓库起步**（接手、调研、快速定位），不适合当项目记忆本体——它不承担术语、决策这类需要人签核的层，内容随模型重生成而不随本地代码演进。选错的后果：把生成 wiki 当事实源，幻觉条目会顺着「权威地图」的权威性扩散进每个会话。手工地图与自动地图可以并用：自动的管「从零到有印象」，手工的管「从印象到正确」。

## 常见错误与反例

1. 条目写目录不写文件（「导出相关代码在 backend/internal/export/」）——为什么错：AI 还要做一层猜测，猜测正是地图要消灭的东西。正确写法：链路到文件，顺序 = 请求方向。
2. 进度文件写成聊天流水（「今天我们讨论了要不要支持 PDF……」）——为什么错：恢复会话时需要的是状态不是叙事，叙事里关键约束混在闲聊里。正确写法：固定字段——当前目标、已完成、下一步、已知坑、不许动的部分；参照 Anthropic 进度文件 + JSON 特性清单的形态 [6]。
3. ADR 只写决定不写否决理由——为什么错：挡不住「重新提议已否决方案」，决策层退化为决定清单。正确写法：每条写「方案 → 否决理由」，后果写全（含负面的）[10]。
4. 术语表预防性收录「可能混淆」的词——为什么错：没有事故背书的词条无法维持定义与实现一致，先于实现悬空。正确写法：混淆实际发生才登记，与实现同提交 [2]；模板见 `assets/CONTEXT.template.md`。
5. 用自动生成 wiki 替代手工地图——为什么错：见上一节。正确写法：自动 wiki 作起步参考并标注来源，事实源留在仓库内手工地图。

## 为什么入口层比注释更有效（AI 时代）

判断为主：

1. 注释是局部的，回答「这行代码在做什么」；AI 最缺的是「我要解决的问题，入口在哪个文件」——这是地图层独有的能力。
2. AI 每次会话都要重建对仓库的理解，检索成本按「从问题到文件」的距离计费；入口地图把这个距离从 O(文件) 压到 O(功能)。
3. 注释会静默撒谎（代码改了注释没改）；地图过期至少能被「路径必须存在」这类机械检查抓住——可核验性完全不同。
4. 记忆层人机共用：给 AI 建的地图和术语表，就是新人 onboarding 文档，一份投入两份收益。

## 模板

起步用 `assets/CONTEXT.template.md`、`assets/CODE_MAP.template.md`、`assets/ADR.template.md`；本文示例条目可直接填进对应模板的占位符。

## 来源

- [1] [case] `ddcat-ai/open-ai-canvas`（MIT）commit `037b58332f972d37f3d37f5ac29c629d664079d4` 的 AI 协作工程化产物（AGENTS.md、CONTEXT.md、ADR、代码地图、CI 守卫），下称「案例」：https://github.com/ddcat-ai/open-ai-canvas/tree/037b58332f972d37f3d37f5ac29c629d664079d4。
- [2] [oss] ddcat-ai/open-ai-canvas（MIT），commit `037b58332f972d37f3d37f5ac29c629d664079d4`；文中路径与行号指该 commit。
- [3] [doc] The Complete Guide to Cline Memory Bank（Cline 官方文档）—— https://docs.cline.bot/prompting/cline-memory-bank —— 支撑「六文件层级与各自内容、每任务开始全量读取所有记忆文件、更新触发条件」。
- [4] [doc] How Claude remembers your project（Claude Code 官方文档 Memory）—— https://code.claude.com/docs/en/memory —— 支撑「auto memory 索引前 200 行 / 25KB 启动加载、主题文件按需、跳过可从代码推导的内容、规则文件 200 行内」。
- [5] [doc] Effective context engineering for AI agents（Anthropic Engineering）—— https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents —— 支撑「结构化笔记适合里程碑式迭代、just-in-time 检索存轻量标识符、按需加载」。
- [6] [doc] Effective harnesses for long-running agents（Anthropic Engineering）—— https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents —— 支撑「会话开头先读 git log 与进度文件、JSON 特性清单与 passes 字段、agent 只许改 passes」。
- [7] [doc] DeepWiki: AI docs for any repo（Cognition 博客）—— https://cognition.com/blog/deepwiki —— 支撑「URL 替换生成仓库 wiki、五万仓库索引规模、免费公开版定位」。
- [8] [doc] Diátaxis: Reference —— https://diataxis.fr/reference/ —— 支撑「参考类文档的中立描述要求、结构镜像产品、准确与一致是底线」。
- [9] [doc] Harness engineering: leveraging Codex in an agent-first world（OpenAI）—— https://openai.com/index/harness-engineering —— 支撑「约 100 行 AGENTS.md 当地图、docs/ 为知识库、doc-gardening agent 保鲜」。
- [10] [doc] Documenting Architecture Decisions（Michael Nygard，cognitect.com）—— https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions —— 支撑「避免盲从或盲改、大文档不会保持最新、编号单调不复用、后果写全且成为后续决策背景、superseded 保留」。
