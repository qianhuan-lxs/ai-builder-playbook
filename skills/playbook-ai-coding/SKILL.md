---
name: playbook-ai-coding
description: 用 AI coding 工具交付全栈项目的驾驭手册：给仓库写 AGENTS.md 契约与术语表、维护项目记忆与代码地图、规格驱动开发（含 OpenSpec 的增量规格与命令设计）、上下文工程、可判定的验证与 evals、评审 AI 生成的代码、迭代中的重构与防腐、文档防漂移；并收有 pstack（Lauren Tan，土豆姐）方法论的评估，以及 deepseek-harness 的契约治理与决策笔记的真实参照。Use whenever the user 要给仓库接入 AI 协作，写或改进 AGENTS.md / CLAUDE.md，建代码地图或项目记忆，动手前写规格或变更提案，设计 spec 工作流或 CLI 命令，评估 AI 的产出，评审 AI 写的代码，重构或清理 AI 堆出来的代码，维护迭代中的文档，想学 pstack 或土豆姐的工作方法，想看成熟仓库怎么治理契约与决策笔记，或问「怎么让 AI 写出可维护的项目」。
---

# AI coding 驾驭手册

## 核心论点

这份手册的证据来自四个公开项目，各有偏重：

- **open-ai-canvas**（MIT）：一份单一契约 `AGENTS.md`、带反例的术语表、轻量 ADR、功能到入口的代码地图、可判定的验证纪律、把规则变成测试的 CI 守卫。
- **OpenSpec**（MIT）：规格的组织与工具化——增量规格（ADDED / MODIFIED / REMOVED）、机器可校验的格式、由命令驱动的生命周期。
- **pstack**（Lauren Tan，MIT）：一位重度实践者的工作方法——按任务类型选剧本，剧本调用原则与专项技能，验证优先，把纠错固化进结构。她不认同先写计划（README 原话是「最好的规格就是代码」），这是与本技能规格驱动主张唯一的实质分歧，取舍见 `references/pstack-methodology.md` 第 9 节。
- **deepseek-harness**（MIT）：把契约、决策笔记和仓库内技能做到工业强度的真实样本——契约自身受字数预算和门禁治理，上千篇带生命周期的决策笔记，「每条可脚本化的规则都要配门禁」是成文规则。

四者互相印证的一条主线：规则要可检查，验收要可判定，证据要留痕。每篇 reference 都带出处（`路径:行号` 加 commit，或一手文档）。要严谨地做完一个具体任务（修一个难复现的 bug、重构、只读调查、开 PR），用同仓库的严谨模式技能 `skills/playbook-rigor-mode/`。

## 先判断你卡在哪一步

| 现象 | 读哪篇 |
| --- | --- |
| 仓库还没有给 AI 的约定，或 AI 总违反同样的规矩 | `references/agents-md-guide.md`，配合 `assets/AGENTS.template.md` |
| 同一个词前后指代不同东西 | `assets/CONTEXT.template.md`，做法见 `references/project-memory-and-code-map.md` 术语层 |
| AI 每次都从零摸索代码；做过的决定被反复重提 | `references/project-memory-and-code-map.md` |
| AI 一上来就写代码，做偏了，或改了不该改的地方 | `references/spec-driven-development.md` |
| 规格和计划散落、没人知道「现在的规格」是什么 | `references/openspec-patterns.md`（第 11 节是融合方案） |
| 上下文不够用，AI 读了一堆无关文件 | `references/context-engineering.md` |
| AI 说做完了但拿不出证据；推送之后 CI 才红 | `references/verification-discipline.md` |
| 重复性任务的质量时好时坏 | `references/evals.md` |
| 代码能跑，但抽象、重复、降级处理不对味；功能越加越臃肿 | `references/reviewing-ai-code.md`；度量、预算与清理的做法见 `skills/playbook-code-slimming/` |
| 文档和代码对不上，AI 照着过期文档干活 | `references/docs-maintenance.md` |
| 想找一手资料 | `references/ai-coding-sources.md` |
| 想参照一个把契约、决策笔记和仓库内技能做到工业强度的真实仓库 | `references/agent-notes-and-skills.md` |
| 想总览 `pstack` 的方法论，评估哪些零件值得搬进自己的工作流 | `references/pstack-methodology.md`；逐套剧本与逐条原则见 `skills/playbook-rigor-mode/` |
| 要严谨地做完一个具体任务：修一个难复现的 bug、重构、只读调查、开 PR | `skills/playbook-rigor-mode/SKILL.md` |
| 代码越来越臃肿，想度量、定预算、做一轮清理 | `references/refactoring-and-anti-bloat.md` 看原则，`skills/playbook-code-slimming/SKILL.md` 看做法 |

## 一个完整的交付循环

1. **接入（一次性）**：写 `AGENTS.md`（边界、依赖方向、数据与错误合同、验证命令、交付清单）、术语表、代码地图，加一个本地能跑的验证脚本。模板在 `assets/`，写法见 `references/agents-md-guide.md` 与 `references/project-memory-and-code-map.md`。
2. **接到需求，先写规格**：目标、非目标、交互面、约束、验收标准、开放问题。验收要写成能变成断言的句子（`references/spec-driven-development.md` 第 3–4 节、`references/verification-discipline.md`）。
3. **人确认问题与边界**，再往下走。这一步省不得：后面所有工作都建立在「问题理解对了」上。
4. **拆任务**：按依赖排序，每组任务自带测试与文档任务。
5. **实现**：小步进行，遵守 `AGENTS.md` 的验证纪律；上下文按需加载（`references/context-engineering.md`）。
6. **验证**：本地镜像 CI 的口径跑一遍，如实列出没覆盖的部分。
7. **评审**：人审清单加机器可检查项（`references/reviewing-ai-code.md`）；重复性任务再考虑上 evals。
8. **收尾**：更新代码地图；有架构级决策就写 ADR；待用户确认的行为进待验收清单；更新 CHANGELOG。有规格库时，把本次的增量规格合并回当前规格。

## 轻重判断：不是每个改动都走全流程

| 改动类型 | 最低配置 |
| --- | --- |
| 文案、样式、小修 | 验证 + CHANGELOG |
| 单个功能，不跨模块 | 一页规格（目标 / 非目标 / 验收）+ 任务清单 |
| 跨模块、改数据、改对外合同 | 完整流程 + ADR + 增量规格 |
| 纠正性维护、探索性实验 | 不写规格；先确认根因再改，测过了才算完 |

判断：流程的重量应与「做错的代价 × 回头的成本」成正比。数据、计费、权限、对外合同属于做错代价最高的一类，值得最重的流程。

## 分工原则

- **工具做确定性的事**：脚手架、格式校验、机械合并、归档移动、检查脚本。
- **Agent 做判断性的事**：写提案和规格、划定行为边界、拆任务。
- **人做两处签核**：提案时确认问题与边界；合并前确认结果。

这条原则来自 OpenSpec 的实践，落地设计见 `references/openspec-patterns.md` 第 11 节（目录布局、六步生命周期、四个命令的输入输出与退出码）。

## 如果只做三件事

判断：对多数小团队，以下三件事的投入产出比最高，其余可以后补。

1. **一份短而硬的 `AGENTS.md`**：写清边界、依赖方向和验证命令；规则尽量能被机器检查。
2. **一张代码地图**：功能到入口文件，随变更更新——它比任何注释都更能让 AI 快速找对地方。
3. **可判定的验收 + 本地验证脚本**：让「做完了」变成一句可以核对的陈述。

## 参考文件

| 文件 | 何时读 |
| --- | --- |
| `references/agents-md-guide.md` | 从零写 `AGENTS.md`，或检查现有约定为什么不管用 |
| `references/project-memory-and-code-map.md` | 设计项目记忆的分层；建代码地图；查文档新鲜度 |
| `references/spec-driven-development.md` | 动手前写规格；Spec Kit 与 superpowers 的对照；判断该不该上重流程 |
| `references/openspec-patterns.md` | 想学 OpenSpec 的增量规格、校验、命令与 schema；要设计自己的 spec 工作流 |
| `references/context-engineering.md` | 上下文不够用；设计技能与参考文件的分层 |
| `references/verification-discipline.md` | 写可判定的验收；定 Bug 排查流程（含一个全程案例和「还原无关改动」的处理）；做推送前验证；把验证结果如实写进交付说明 |
| `references/evals.md` | 重复性任务需要稳定质量；决定要不要投入做 evals |
| `references/reviewing-ai-code.md` | 评审 AI 生成的代码；把评审规则变成 linter 或守护测试 |
| `references/refactoring-and-anti-bloat.md` | 渐进重构；清理重复与死代码；决定何时停下功能开发还债。度量、预算与大规模清理见 `skills/playbook-code-slimming/` |
| `references/docs-maintenance.md` | 哪些改动必须同步哪些文档；每类文档的单一事实来源放哪；与 CHANGELOG 的分工；防死链 |
| `references/ai-coding-sources.md` | 查一手资料：Agent Skills 规范、上下文工程、harness engineering、evals 等 |
| `references/agent-notes-and-skills.md` | 为自己的契约、决策笔记或技能体系找真实仓库参照：deepseek-harness 怎样治理契约自身、决策笔记的生命周期、22 个仓库内技能的组织、PR 与堆叠 PR 的流程，以及哪些做法小团队该学、哪些依赖它的规模 |
| `references/pstack-methodology.md` | 总览 `pstack`（Lauren Tan）的方法论并做评估：入口与路由怎么工作、多模型与并行的风险、怎么为自己的项目选用、它与本技能各篇的印证与分歧 |
| `assets/AGENTS.template.md` | 新建或重写仓库约定 |
| `assets/CONTEXT.template.md` | 建术语表 |
| `assets/CODE_MAP.template.md` | 建代码地图 |
| `assets/ADR.template.md` | 记录一次架构决策 |
