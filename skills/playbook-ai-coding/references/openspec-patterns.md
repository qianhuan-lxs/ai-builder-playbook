# OpenSpec 拆解：规格的增量组织与 CLI 化流程

> 解决什么问题：spec-driven-development.md 讲了「单个功能从意图到验收」的纵向流程，但没有回答一个更长命的问题——几十份规格文档随代码演进时怎么组织、怎么合并、怎么防止腐烂。OpenSpec（Fission-AI 开源）用「当前规格 + 增量提案」两层结构和一套 CLI 给出了被大规模验证的答案。
> 何时读：为已有项目设计规格目录、想让规格文件随代码一起演进、或者在「每次改动都要重写整份规格」和「规格没人更新」两难之间取舍时。
> 本文后半部分给出把这套设计融进 open-ai-canvas 类项目（已有 AGENTS.md / 术语表 / ADR / 代码地图）的具体方案，那部分是设计而非已实现代码。

基于 Fission-AI/OpenSpec 快照 `7413e41`（MIT，Copyright (c) 2025 FISSION AI INC），本地 tarball 解包，无 .git 历史；所有 `路径:行号` 只对该快照有效。背景数据（约 7.6 万 star、227 个 open issue、核对当天仍有推送、仓库描述 "Spec-driven development (SDD) for AI coding assistants"）经 GitHub API 核对，为约数，以仓库页面为准。快照按不可信第三方内容处理：只读，未执行其中任何脚本、未安装依赖、未运行 build 或测试；文中提到的命令均为对源码的阅读结论，未实际运行（除 `ls` / `rg` / `nl` 等本地计数命令）。

---

## 1. 目录与文档组织

OpenSpec 在项目根放一个 `openspec/` 目录，两块核心内容 + 配置：

```text
openspec/
├── config.yaml            # 项目级配置：schema、context、rules
├── specs/                 # 「现在系统是什么行为」——每个 capability 一个目录
│   └── <capability>/spec.md
├── changes/               # 「想让系统变成什么」——每个变更提案一个目录
│   ├── <change-name>/
│   │   ├── .openspec.yaml # 变更元数据
│   │   ├── proposal.md
│   │   ├── specs/<capability>/spec.md   # 增量（delta）
│   │   ├── design.md      # 可选
│   │   └── tasks.md
│   └── archive/           # 归档：已合并回 specs 的历史提案
├── explorations/          # 探索性笔记（非正式提案）
├── initiatives/           # 跨多个变更的长期工作
└── work/                  # 工作区（workset）相关说明
```

[1][2]

specs 与 changes 的分工是整个设计的地基：specs 是「当前行为的唯一事实源」，changes 是「尚未生效的修改提案」，归档时增量合并进 specs [3]。一个 capability 按稳定的系统行为命名（如 `user-auth`、`cli-init`），不按一次任务命名 [4]。

用项目自身的数据感受规模（用 `ls | wc -l` 数出）：

- `openspec/specs/` 下有 **47 个 capability**，覆盖 `cli-init`、`cli-archive`、`schema-resolution`、`context-injection`、`opsx-apply-skill` 等自产能力 [2]；
- `openspec/changes/` 下有 **5 个进行中的变更**（如 `install-skills-globally`、`share-skills-in-agents-folder`）和 **112 个归档变更**，归档名带日期前缀（如 `2025-08-19-adopt-delta-based-changes`）[2]。

一次变更的四个产物各有职责，由 schema 声明依赖 [4]：

| 文件 | 职责 | 依赖 |
| --- | --- | --- |
| `proposal.md` | Why + What Changes + Capabilities + Impact；是后续所有产物的地基 | 无 |
| `specs/<capability>/spec.md` | 增量规格：这条变更让哪几条 Requirement 变成什么样 | proposal |
| `design.md` | How：技术决策、备选、风险；跨模块/新依赖/模糊性大时才写 | proposal |
| `tasks.md` | 实现清单，checkbox 逐条勾选，apply 阶段解析进度 | specs + design |

真实的 proposal 短小克制：`openspec/changes/install-skills-globally/proposal.md` 全文 16 行，三个小节（`## Why` 一段话、`## What Changes` 六条 bullet、`## Impact` 一段话），不含任何实现细节 [5]。

---

## 2. 增量规格（delta spec）

### 2.1 四种操作

变更目录里的 `specs/<capability>/spec.md` 不复制整份规格，只用四个节声明对主规格的修改 [3]：

| 节 | 含义 | 归档时的行为 |
| --- | --- | --- |
| `## ADDED Requirements` | 新行为 | 追加到主规格 |
| `## MODIFIED Requirements` | 修改行为 | 整块替换主规格里的同名 Requirement |
| `## REMOVED Requirements` | 废弃行为 | 从主规格删除；移除最后一条 Requirement 时按声明退役整个 capability |
| `## Purpose` | 仅新 capability | 只在创建新主规格时播种 Purpose，主规格已存在则忽略 |

[3]

一条 Requirement 与 Scenario 的标准写法（真实增量文件摘录，`openspec/changes/install-skills-globally/specs/cli-init/spec.md:1-10`）：

```markdown
## ADDED Requirements

### Requirement: Install the running CLI’s skills for the selected tools

Init SHALL install skills from the running CLI’s GitHub release tag with the package installer, ...

#### Scenario: New project

- **WHEN** a developer initializes a new project with Claude selected
- **THEN** the project SHALL contain its OpenSpec project data and Claude SHALL be able to read the profile’s skills from its global folder
```

[6]

层级约定：Requirement 用三级标题 `### Requirement: <名称>`，Scenario 用四级标题 `#### Scenario: <名称>`，步骤用 `**WHEN**`（或 GIVEN）触发条件、`**THEN**` 结果、`**AND**` 追加断言 [4]。

### 2.2 合并规则（读 src 实现）

CLI 侧有一条确定性合并路径：`src/core/specs-apply.ts` 的 `buildUpdatedSpec` 解析 delta 并重建主规格，其注释明确写着「deterministic spec merge is in maintenance mode. Preserve compatibility and fix correctness issues; don't add merge features」（指向 issue #2033）[7]。也就是说，项目自己已经把「纯文本机械合并」的边界踩过了：简单块替换交给代码，复杂语义合并交回给 Agent。归档命令最终调用 `writeUpdatedSpec` 写回主规格（`src/core/archive.ts:2022`）[8]。

合并的具体规则，全部来自 `specs-apply.ts` 与 validator：

- **MODIFIED 必须整块给出**：指令要求把现有 Requirement 从 `### Requirement:` 到最后一个 Scenario 完整拷入再修改，标题文本与主规格精确匹配（空白不敏感）；「用 MODIFIED 却只写部分内容会在归档时丢失细节」被点名为常见坑 [4]。
- **新规格只允许 ADDED**：目标主规格不存在时，MODIFIED 与 RENAMED 直接报错「only ADDED requirements are allowed for new specs」，REMOVED 给警告并忽略（`src/core/specs-apply.ts:411-421`）[7]。
- **同名冲突一律拒绝**：同一 Requirement 出现在两个节（如既是 MODIFIED 又是 REMOVED）是 ERROR（`src/core/validation/validator.ts:435-443`）；RENAMED 之后 MODIFIED 必须用新名字，RENAMED 的 TO 与 ADDED 撞名也是 ERROR（`src/core/validation/validator.ts:450-453`）[9]。
- **RENAMED 用 `FROM:` / `TO:` 行**：成对出现才有效，不成对的 FROM/TO 在合并时拒绝执行而不是猜（`src/core/specs-apply.ts:233-241`）[7]。
- **delta 的 `## Purpose` 只播种新 capability**：主规格已有 Purpose 时忽略 delta 里的并给警告（`src/core/specs-apply.ts:391-403`）[7]。
- **退役整个 capability 需显式授权**：REMOVED 拿走最后一条 Requirement 时，只有变更的 `.openspec.yaml` 声明 `retire_capabilities: true` 才删整个 spec 文件，否则拒绝写回——注释说明这是「不可从工作区恢复的删除，必须是作者的决定而非从 delta 形状推断」（`src/core/change-metadata/schema.ts:44-56`）[10]。
- **写不出的行宁可拒绝**：退役检查把规格每个非空行分类（标题/Purpose/Requirement 头/正文/Scenario 要点），有一行无法归类就拒绝退役而不是删除，注释记录了七轮被「新伪装」绕过的教训（`src/core/specs-apply.ts:186-230` 一带）[7]。

Agent 侧还有一条并行路径：opsx 技能工作流里，同步（sync）由 Agent「intelligent merge」完成，但模板强制它保留 CLI 的安全护栏——合并后必须跑 `openspec validate --specs` 且失败即停（`src/core/templates/workflows/archive-change.ts:31-34,54-56`）[11]。

---

## 3. 格式约束与 `openspec validate --strict`

为什么给 Markdown 加机器校验：这套规格的消费方一半是 Agent。自由散文 Agent 读得懂，但「Scenario 必须四级标题」「Requirement 必须含 SHALL」这类结构约定只有机器强制才不会在几十个 capability、上百次归档中漂移（判断：这也是 OpenSpec 敢让 Agent 自动归档的前提——先 validate 通过才允许合并）。

`validate` 检查两类对象（主规格 spec 与变更 change），规则来自 `src/core/validation/validator.ts` 与 `src/core/validation/constants.ts`：

主规格（`openspec/specs/<capability>/spec.md`）：

- 必须有 `## Purpose` 与 `## Requirements` 两节，缺节报 ERROR 并附修复示例 [9]；
- Purpose 为空报 ERROR，少于 50 字符报 WARNING，仍是归档自动生成的 `TBD - created by archiving change ...` 占位符报 WARNING（`src/core/validation/constants.ts:15-17,41-47`）[9]；
- 必须至少一条 Requirement；Requirement 文本必须含 SHALL 或 MUST 关键词、必须至少一个 Scenario（ERROR）[9]；
- Requirement 描述超过 500 字符报 WARNING，提示「把例子和边界挪进 Scenario，或按单一行为拆分」（`src/core/validation/constants.ts:11` 与 `validator.ts:878-886` 一带）[9]。

变更（`openspec/changes/<name>/`）：

- `## Why` 少于 50 字符或超过 1000 字符、`## What Changes` 为空均报错（`src/core/validation/constants.ts:5-7,30-32`）[9]；
- 必须至少一个 delta；零 delta 且 `.openspec.yaml` 未设 `skip_specs: true` 报 ERROR，两者同时出现（声明 skip 却又写了 delta 文件）也报 ERROR（`validator.ts:556-569`）[9]；
- ADDED/MODIFIED 里重复的 Requirement、缺 Scenario 的 Requirement、写错的 Scenario 层级（必须是 `####`）均为 ERROR（`validator.ts:306,343,379`）[9]；
- Scenario 有标题但没有 WHEN/GIVEN 或 THEN 步骤：普通模式只给 WARNING，提示补全 [9]；
- delta 数超过 10 个提示拆分变更（WARNING，`src/core/validation/constants.ts:12`）[9]；
- tasks.md 的 checkbox 编号断档、缺失任务编号有专门检查（`src/core/validation/task-numbering.ts`、`task-checkboxes.ts`）[9]。

`--strict` 的语义在 `createReport`：普通模式 `valid = errors === 0`；strict 模式 `valid = errors === 0 && warnings === 0`（`src/core/validation/validator.ts:1062-1064`）[9]。即 strict 把上面所有 WARNING（Purpose 太短、Requirement 太长、Scenario 缺 WHEN/THEN、占位符未填）都变成失败。指令文本还特别警告「Scenario 用 3 个井号或 bullet 写会静默失败」，所以要靠 validate 兜底 [4]。

`.openspec.yaml`（变更元数据）的合法键固定为 `schema / created / goal / affected_areas / initiative / skip_specs / retire_capabilities`，用 Zod 校验，kebab-case 强制（`src/core/change-metadata/schema.ts:12-19`）[10]。真实样例只有两行：`schema: spec-driven` 与 `created: 2026-11-12`（`openspec/changes/install-skills-globally/.openspec.yaml:1-2`）[5]。

---

## 4. 命令与生命周期

### 4.1 命令面

CLI 命令注册集中在 `src/cli/index.ts` 与 `src/cli/commands/`，主要命令（行号均指该快照）[12]：

| 命令 | 作用 | 注册位置 |
| --- | --- | --- |
| `openspec init [path]` | 初始化目录结构 + 安装 Agent 技能/斜杠命令 | `src/cli/index.ts:262` |
| `openspec update [path]` | 刷新已安装的技能与命令文件 | `src/cli/index.ts:333` |
| `openspec list` | 列变更（默认）或 `--specs` 列 capability | `src/cli/index.ts:471` |
| `openspec view` | 交互式仪表盘（specs + changes 总览） | `src/cli/index.ts:521` |
| `openspec status` | 一个变更的 artifact 完成度 | `src/cli/index.ts:791` |
| `openspec show <id>` | 显示变更或规格（`--type spec`、`--json`） | `src/cli/index.ts:557,675` |
| `openspec validate [item]` | 校验变更/规格/全部，`--strict` 收紧 | `src/cli/index.ts:593,648` |
| `openspec archive <name>` | 校验 + 合并增量 + 移入 archive/ | `src/cli/index.ts:615` |
| `openspec new change [name]` | 按 schema 脚手架一个变更目录（`--schema` 覆盖） | `src/commands/workflow/new-change.ts:117,146-156` |
| `openspec instructions [artifact]` | 输出某 artifact 的完整 Agent 指令（`--json`），另有 `create/apply/archive` 三个保留分支 | `src/cli/index.ts:819-844` |
| `openspec schema which/validate/fork/init` | 查询/校验/派生/初始化 schema | `src/cli/commands/schema.ts:18-51` |
| `openspec context` | 输出项目上下文 | `src/cli/commands/context.ts:12` |
| `openspec config / store / doctor / feedback / completion` | 配置、跨仓库 store、诊断、反馈、补全 | `src/cli/commands/` [12] |
| `openspec change ...` | 旧的名词式命令组，已标废弃，提示改用动词式 | `src/cli/index.ts:548-583` |

### 4.2 生命周期

官方概括是一句话：「A change usually goes: explore (optional), propose, apply, verify (optional), archive. Archiving updates the specs and moves the change to `openspec/changes/archive/`」[13]。展开成带命令的顺序：

1. **explore（可选）**——`openspec-explore` 技能，先想清楚再立项；产物可放 `openspec/explorations/` [2][13]。
2. **propose**——`openspec new change`（或 `/opsx:propose` 类技能）生成变更目录；Agent 按 schema 指令写 proposal → delta specs → design → tasks [4][13]。
3. **校验**——`openspec validate <change> --strict`，人审 proposal 与 delta。
4. **apply**——Agent 按 tasks.md 逐条实现并勾选；`openspec status` 看完成度 [12][13]。
5. **verify（可选）**——`openspec-verify-change` 技能对照变更检查代码 [13]。
6. **archive**——`openspec archive`：先强制校验（`--no-validate` 需再补 `--yes` 确认，`src/core/archive.ts:1454,1570-1583`），有未勾任务时警告或询问（`src/core/archive.ts:1615-1650`），然后合并 delta、写回主规格、把变更目录移进 `changes/archive/` [8][13]。

值得注意的顺序细节：propose 技能的模板第一段就写死「planning boundary」——这个工作流只产规划产物，即使用户在请求里说「顺便把代码改了」也不准动代码，实现必须等用户显式发起 apply（`src/core/templates/workflows/propose.ts:24`）[11]。

### 4.3 斜杠命令/技能给 Agent 的指令要点

`openspec init` 按 adapter 给每个工具生成命令文件，Claude Code 的路径是 `.claude/commands/opsx/<id>.md`，文件名调用的工具用 `/opsx-<id>`，正文统一以 `/opsx:<id>` 撰写再按工具改写（`src/core/command-generation/generator.ts:14-16`、`adapters/claude.ts:14-21`）[14]；仓库同时把同一套内容发布为 `skills/openspec-*/SKILL.md` 供 skills.sh 生态安装 [15]。用户文档里则以 `/npropose`、`/napply`、`/narchive` 为示例，并解释「斜杠命令是发给 AI 助手的指令，不是终端命令」[16]。逐个概括核心指令（原文见对应模板文件）：

- **propose**（`src/core/templates/workflows/propose.ts`）：planning boundary（只规划不实现）；先跑 `openspec instructions create --json` 拿权威根目录与项目 context；对影响范围/外部行为的歧义必须先问用户，小决定可自行假设并记录；再按 schema 顺序生成四个 artifact [11]。
- **new-change / continue-change / ff-change**：把「一次生成全部」拆成可中断的粒度——逐个 artifact 写、写完一个立即落盘，「用户能看到进度，中断的运行保住已写文件」；这条纪律写在 schema 的 specs 指令里 [4]。
- **apply**（schema `apply:` 段，`schemas/spec-driven/schema.yaml:268-273`）：「读上下文文件，逐个完成待办任务，随手勾选；遇到阻塞或需要澄清就暂停」[4]。
- **verify-change**：归档前对照变更检查代码（行为见技能表）[13]。
- **archive-change**（`src/core/templates/workflows/archive-change.ts`）：归档前重查目标目录是否已有同名归档（冲突即停）；若由 Agent 做合并（sync 技能缺失时），必须保留安全护栏：`retire_capabilities: true` 才许删整个 spec、路径必须在真实 specs 根内、合并后跑 `openspec validate --specs` 失败即停 [11]。
- **router**（`<快照>/skills/openspec/SKILL.md`；为免与本仓库路径混淆，快照内的 skills/ 路径下同均带此前缀）：总入口技能维护一张「用户想做什么 → 用哪个技能」的路由表，并规定「一次只跑一个技能、做完再下一个、需要用户输入就停」[13]。

---

## 5. AGENTS.md / 上下文注入

**2.x 不再往 AGENTS.md 里注入内容，改发技能文件。** 证据有三：快照根目录的 `AGENTS.md` 是 0 字节空文件；`src/core/legacy-cleanup.ts` 整个模块负责检测并移除旧版写进根 AGENTS.md / 各工具配置的 OpenSpec 标记块（注释直言这些是「legacy config files with OpenSpec markers」）[17]；主规格 `cli-init` 要求 init「generate skills in `.<tool>/skills/` for each selected tool」并为每个工具按各自路径生成斜杠命令 [18]。也就是说 OpenSpec 的「Agent 契约」从「往共享指令文件里塞一段标记文本」演进成「安装一组自带说明的技能 + 命令文件」，由 router 技能承担原来的入口职责。

**项目上下文走 `openspec/config.yaml`，注入到所有 artifact 指令。** schema 定义（`src/core/project-config.ts:34-69`）：`schema`（必填，工作流名）、`context`（可选多行字符串，「注入所有 artifact 指令」，硬上限 50KB，超限告警并忽略，`src/core/project-config.ts:305,400-416`）、`rules`（按 artifact ID 的附加规则数组）、`operations.apply/archive.guidance`（操作级指导）[19]。项目自己的 `config.yaml` 是活例子：`schema: spec-driven`；`context` 写技术栈（TypeScript / Node ≥22.20 / pnpm / Commander.js）+ 产物语言约定（「提案与规格用用户可感知的行为语言」「机制细节放 design.md 或 tasks.md」）+ 跨平台要求（「路径一律 path.join()，别硬编码斜杠」）；`rules.specs/tasks/design` 各挂几条（如「涉及路径必须写 Windows 行为的 Scenario」）（`openspec/config.yaml:1-36`）[20]。

**它自己的 AGENTS.md 为什么是空的**：仓库把全部协作约定搬进了 skills 目录与 docs/，根 AGENTS.md 留空是 `2025-10-14-slim-root-agents-file` 这类归档变更的落点（归档名可见于 [2]）。判断：这代表一种取舍——当工作流本身已经 CLI 化、技能自带触发描述时，单一 AGENTS.md 契约文件的载荷变轻了；但对没有这套基础设施的项目，AGENTS.md 仍是最低成本的契约载体。

---

## 6. 自定义 schema

一个 schema = 一张 artifact 依赖图 + 每个 artifact 的产出路径与 Agent 指令。内置的 `spec-driven`（`schemas/spec-driven/schema.yaml`，全文 273 行）声明：`name/version/description`，四个 artifact（`- id: proposal` 行 5、`- id: specs` 行 50、`- id: design` 行 164、`- id: tasks` 行 199），末尾 `apply:` 段（行 268-269）声明 apply 阶段 `requires: [tasks]` 并追踪 tasks.md 勾选进度 [4]。每个 artifact 的字段：

- `generates`：产出文件（支持 glob，如 `specs/**/*.md`）[4]；
- `requires`：依赖的其他 artifact id（依赖是「使能」不是「门禁」，可以跳过 design）[3]；
- `template`：脚手架模板文件（如 `schemas/spec-driven/templates/proposal.md` 是带 HTML 注释引导的小节骨架）[21]；
- `instruction`：给 Agent 的长指令——写什么、怎么写、常见坑、正反例。proposal 的指令里甚至规定「每个变更必须声明至少一个 capability，或显式 `skip_specs: true`，不许为了过校验编造需求」[4]。

schema 的默认值与解析顺序：`--schema` 参数 > 项目 `config.yaml` 的 `schema` > 根默认（`src/commands/workflow/new-change.ts:151-156`）[22]；校验用 `openspec schema validate <name>`，派生用 `openspec schema fork <source> [name]`，查询用 `openspec schema which`（`src/cli/commands/schema.ts:18-51`）[12]。使用时 `openspec new change my-change --schema <name>`，项目 config.yaml 换 `schema:` 即整体切换工作流 [22]。

一份短小的自定义 schema 示例（精简自内置写法，结构照抄 `schemas/spec-driven/schema.yaml:1-17` 的字段）：

```yaml
name: doc-driven
version: 1
description: 文档类变更工作流
artifacts:
  - id: proposal
    generates: proposal.md
    template: proposal.md
    instruction: |
      写清动机与影响面。Why 一段话 50-200 字。
    requires: []
  - id: tasks
    generates: tasks.md
    requires: [proposal]
apply:
  requires: [tasks]
  tracks: tasks.md
```

---

## 7. 它自己怎么用自己（dogfooding）

- **47 个 capability 规格全是自产行为**：`cli-init`、`cli-archive`、`schema-resolution`、`context-injection`、`opsx-propose-skill` 等，每份都是 `# 标题 + ## Purpose + ## Requirements` 格式（`openspec/specs/cli-init/spec.md:1-7`）[2][18]。
- **112 个归档变更记录了完整演进史**：从 `2025-08-05-initialize-typescript-project` 到近期，包括关键转折 `2025-08-19-adopt-delta-based-changes`（delta 机制的引入点）[2]。
- **技能目录即发布物**：`<快照>/skills/README.md` 声明这些 SKILL.md 与 `openspec init` 写进项目的是同一份，由模板生成、禁止手改，`skillssh-parity.test.ts` 保证不漂移 [15]。
- **文档也有规格**：`docs/agent-contract.md` 自称「machine-readable surfaces of the openspec CLI, verified against src/」，逐命令给出 `--json` 输出形状与根解析优先级 [23]。

判断：dogfooding 到这个深度（用自己的流程管理自己的流程变更，且校验器管得住自己的 47 份规格）是这套机制可扩展性的最强证据。

---

## 8. 它没有解决的问题

1. **规格与代码的长期一致性没有机器保证。** verify 是可选技能、靠 Agent 自觉对照；归档时 CLI 只强制「delta 合法 + 任务勾完」，不检查代码行为是否真符合规格。`openspec-verify-change` 存在恰说明这是已知缺口 [13]。
2. **确定性合并停在维护模式。** `buildUpdatedSpec` 注释明言不再加合并功能（issue #2033），复杂情况宁可拒绝；语义级合并交回 Agent，正确性取决于模型 [7]。
3. **小改动的仪式成本。** 一个纯文档/重构改动也要建变更目录、写 proposal、要么挂一个 delta 要么记得设 `skip_specs: true`，否则 validate 直接拒绝——机制上防「顺手改规格」，代价是琐碎改动也要走全套（校验规则见 [9]，豁免规则见 [4][10]）。
4. **指令文本本身很重。** schema.yaml 273 行里大半是给 Agent 的自然语言指令，工作流模板单条动辄几十行；这些指令的正确执行完全依赖模型遵循度，没有运行时强制 [4][11]。
5. **根 AGENTS.md 为空**：对依赖单一契约文件的协作模式，OpenSpec 没有提供替代的「全局约定」位置，约定散落在技能与 config 里 [17][20]。
6. **归档命名靠约定**：archive 目录名带日期前缀是惯例（[2] 中的样例），未核实是否有命令强制格式。

---

## 9. 值得借的设计

以下每条按「设计 → 解决的问题 → 代价 → 证据」给出：

1. **当前规格与变更提案两目录分离** → 规格不再是一次性文档：并行变更互不冲突、合并前可整体人审、specs 始终是「现在」而非「曾经」[3]。代价：多一层目录心智。证据：`docs/concepts.md:26-50`。
2. **增量 delta 而非整份重写** → 审者只看变化；brownfield 场景改行为是一等公民 [3]。代价：要教会所有人 ADDED/MODIFIED 语义。证据：`docs/concepts.md:391-397,406-409`。
3. **MODIFIED 必须整块拷贝的规则** → 防止「顺手改半句」在合并时静默丢上下文 [4]。代价：delta 变长。证据：`schemas/spec-driven/schema.yaml` specs 段的 MODIFIED workflow。
4. **归档前强制校验、strict 把警告变失败** → 机器守住格式底线，漂移在合并前被拦住 [8][9]。代价：维护一套校验器。证据：`src/core/validation/validator.ts:1062-1064`、`src/core/archive.ts:1454-1583`。
5. **`skip_specs` 显式豁免而非放宽校验** → 「这次不改行为」成为元数据声明，而不是校验器开洞 [10]。代价：多一个要理解的概念。证据：`src/core/change-metadata/schema.ts:40-47`。
6. **删除整个 capability 需 `retire_capabilities: true` 显式授权** → 不可恢复操作由人拍板，不从形状推断 [10]。代价：多一次确认。证据：`src/core/change-metadata/schema.ts:44-56`。
7. **context/rules 写在项目 config、注入所有指令** → 项目约定（技术栈、产物语言、跨平台规则）一处声明、处处生效，Agent 不用每次从代码反推 [19][20]。代价：context 有 50KB 上限要精选。证据：`src/core/project-config.ts:34-69,305`。
8. **schema 把工作流变成数据**（artifact + requires + generates + instruction）→ 换工作流不用改代码，fork 即派生；依赖图让并行可见 [3][4][12]。代价：一套 schema 引擎。证据：`schemas/spec-driven/schema.yaml:1-273`、`src/cli/commands/schema.ts`。
9. **CLI `instructions` 命令按需输出 Agent 指令** → 指令由工具分发而非预埋，模板升级即全工具升级；Agent 用 `--json` 拿权威根路径与上下文 [12][23]。代价：Agent 必须先调一次命令。证据：`src/cli/index.ts:819-844`、`docs/agent-contract.md`。
10. **规划与实现强制分界（planning boundary）** → propose 不顺手写代码，防止「规划会话里夹带实现」造成的越权与不可审 [11]。代价：多一次显式交接。证据：`src/core/templates/workflows/propose.ts:24`。
11. **归档目录按日期前缀留全史** → 112 个归档就是变更日志，每个 diff 可回溯 [2]。代价：仓库体积。证据：`openspec/changes/archive/` 目录列举。
12. **技能文件生成 + parity 测试防漂移** → 同一份工作流多工具分发且不手改，生成物一致性由测试保证 [15]。代价：生成管线。证据：`<快照>/skills/README.md:17-19`。

---

## 10. 「过气」评估（判断）

**判断**：以下全部是作者观点，依据是上文证据。

- **仓库活跃度**：核对当天仍有推送、227 个 open issue、约 7.6 万 star（以仓库页面为准），且快照内 2025-2026 的归档变更密度稳定——不是弃坑项目，设计仍在迭代（比如 2.x 从 AGENTS.md 注入迁到技能分发、确定性合并转维护模式都是近期决定）[背景数据][2][17]。
- **它假设的工作流**：核心假设是「Agent 能可靠执行多步指令、人审发生在合并前」。这两条在今天仍然成立且越来越成立。delta 四操作与 WHEN/THEN 格式不依赖任何特定模型或工具协议，是纯文件约定，没有过气问题。
- **与现代 Agent 能力的匹配度**：
  - 仍然有效的部分：目录结构、delta 语义、validate 门槛、显式豁免/授权元数据——这些是「让行为可校验」的地基，模型越强越能吃到好处（模型自己写 delta、自己过校验）。
  - 仪式感偏重的部分：为每条指令配几百行自然语言说明（schema.yaml + 工作流模板）是为较弱模型写的护栏，对能读仓库自行对齐约定的现代 Agent 显得冗长；`instructions`/`status` 这类「把状态读给 Agent 听」的命令，在 Agent 能直接 `ls` + 读文件的今天价值下降；纯文档改动也要建变更目录的全套流程，小团队容易弃用。
  - 值得警惕的信号：项目自己把确定性合并降级为维护模式、把合并交回 Agent——说明「规格合并的完全自动化」在他们的实践里也未达成。

总体：**结构设计（两层目录 + delta + 校验门槛）长期有效；流程包装（技能分发、指令模板、多工具 adapter）是时代产物，借用时应只取结构，不必复刻包装。**

---

## 11. 融合方案：借给 open-ai-canvas（未实现，本节全部是设计）

以 open-ai-canvas 为原型：已有单一契约 `AGENTS.md`、术语表、ADR（`docs/content/docs/`）、代码地图（`docs/content/docs/backend/code-map.mdx`）、待办与待测（`progress/todo.mdx`、`progress/pending-test.mdx`）。缺的正是「规格的增量组织 + CLI 化流程」。以下方案未写任何代码，是设计稿。

### 11.1 目录布局（最小增量）

不混入面向用户的 `docs/content/docs/`（那是 Fumadocs 用户文档，工程规格与其受众不同），在仓库顶层新建：

```text
openspec/
├── config.yaml           # schema: spec-driven + context（技术栈/分层规则，见 11.5）
├── specs/                # 当前有效规格，按 capability
│   ├── canvas-generation/spec.md
│   ├── api-envelope/spec.md
│   └── agent-runtime/spec.md
└── changes/
    ├── <change-name>/
    │   ├── proposal.md
    │   ├── specs/<capability>/spec.md   # delta
    │   ├── tasks.md                     # design.md 可选
    │   └── .openspec.yaml
    └── archive/YYYY-MM-DD-<change-name>/
```

选顶层 `openspec/` 而不是 `docs/` 子目录的理由：与上游生态目录约定兼容，将来可直接装 OpenSpec CLI 复用其校验器；ADR、代码地图、用户文档留在原位不动。第一期先手工维护这套结构，不引入 CLI 依赖也可运转（校验脚本一期自写，见 11.4）。

### 11.2 生命周期与分工

| 步骤 | 谁 | 做什么 | 产出/判定 |
| --- | --- | --- | --- |
| 1 提案 | Agent 写，人审 | 复制模板建 `changes/<name>/`，写 proposal.md（Why/What/Capabilities/Impact） | 人确认「问题与边界写对了」 |
| 2 增量规格 | Agent 写，人审 | 每个受影响 capability 一份 delta；MODIFIED 整块拷贝 | `canvas-spec validate <name>` 通过 |
| 3 任务 | Agent 写 | tasks.md 按依赖排序、每组自带测试与文档任务；末尾固定 `## Workflow follow-up` 列「更新代码地图 / pending-test / changelog」 | 同上 |
| 4 实现 | Agent | 逐任务做、逐任务勾，遵循 AGENTS.md 验证纪律 | 每条任务自带验证通过 |
| 5 验证 | 工具 + 人 | `canvas-spec validate`；后端 `go test ./...`、前端 `bun run build` 等按 AGENTS.md | 全绿 + pending-test 条目已写 |
| 6 归档合并 | 工具为主 | 脚本执行 ADDED 追加 / MODIFIED 整块替换 / REMOVED 删除（同名冲突、目标缺失一律拒绝）；更新代码地图；目录移入 archive/ | 合并后再次 validate 全绿 |

工具负责确定性的事（脚手架、校验、机械合并、归档移动），Agent 负责判断性的事（写提案、写 delta、判断行为边界），人负责两处签核（提案审、合并前审）——与 spec-driven-development.md 第 2 节的五阶段对齐，这里只补「归档合并」这一段它没有的机制。

### 11.3 与现有机制的衔接

- **AGENTS.md**：仍是唯一协作契约，只加一小节「规格变更走 `openspec/changes/` 流程」并指向目录；不复制规格内容进 AGENTS.md，避免双源。
- **ADR**：记「为什么」。方案级决策（新依赖、分层变化）在 design.md 或 ADR 里二选一：若决策会影响多个未来变更，写 ADR 并在 proposal 里引用；只影响本变更的留在 design.md。
- **增量规格**：记「变成什么」。capability 首选对齐现有代码域（`canvas-generation`、`agent-runtime`），路径沿用 `web/src` / `backend/internal` 的既有分界。
- **代码地图**：归档步骤的固定动作。tasks 模板的 `## Workflow follow-up` 预置「核对 `docs/content/docs/backend/code-map.mdx` 与实际结构是否仍一致」，归档脚本输出提醒。
- **pending-test**：第 5 步写（已实现待用户确认的行为，进 `docs/content/docs/progress/pending-test.mdx`）；归档时不自动清它，仍由用户确认流程移出。
- **changelog / todo**：归档时由 follow-up 提醒更新。

### 11.4 命令设计（一期自写脚本，命名 `canvas-spec`）

| 命令 | 输入 | 输出 | 校验项 | 失败退出码与提示 |
| --- | --- | --- | --- | --- |
| `canvas-spec new <name>` | 变更名（kebab-case） | 建目录 + proposal/tasks 模板 + 空 .openspec.yaml | 名字格式；同名变更已存在 | 2：`changes/<name> 已存在`；1：名字非 kebab-case |
| `canvas-spec validate [name]` | 变更目录或全部 | 逐项问题列表（level + 文件：行号） | 四节标题存在；delta 四操作合法；Requirement 有 SHALL + ≥1 Scenario；Scenario 是 `####` 且有 WHEN/THEN；同名 Requirement 不跨节；无 delta 时必须有 `skip_specs: true` | 1：任何 ERROR（附文件:行号）；0：通过（WARNING 打印不挡） |
| `canvas-spec merge <name>` | 变更名 | 重建后的主规格 diff 预览，确认后写回 | 先跑 validate；MODIFIED 目标 Requirement 必须存在且标题精确匹配；新 capability 只许 ADDED；REMOVED 拿空时要求 `.openspec.yaml` 有 `retire_capabilities: true` | 3：合并冲突（目标缺失/同名冲突，打印能力名与 Requirement 名）；1：校验未过（提示先跑 validate） |
| `canvas-spec archive <name>` | 变更名 | 目录移入 `archive/YYYY-MM-DD-<name>/`，打印 follow-up 清单 | tasks 全勾（未勾需 `--yes`）；merge 已执行或连带执行；输出「更新代码地图/pending-test/changelog」提醒 | 2：tasks 未全勾且无 `--yes`；0：成功 |

每个命令同时输出「给 Agent 的指令要点」到 stderr（类似 `openspec instructions`）：new 提示 proposal 四节与「不许为过校验编造需求」；validate 提示 MODIFIED 整块拷贝规则；merge 提示「冲突时停下问人，不要猜」。原则与 OpenSpec 一致：**校验失败必须给到能定位的 `文件:行号` 与一句修复方法**。

第一期明确不做：schema 引擎（工作流写死为一种）、多工具命令文件分发、store/workset/initiatives、交互式仪表盘、`--json` 机器契约。这些等流程跑顺且证明需要后再说。

### 11.5 config/context 一期内容（直接可抄的取舍）

`openspec/config.yaml` 一期只放三样，对齐 OpenSpec 的实践 [20]：`schema: spec-driven` 风格的工作流名（一期仅作标记）；`context` 写技术栈与分层规则摘要（Go/Gin/GORM、调用链 handler→service→app→域包、`http` 信封约定——从 AGENTS.md 提炼要点，不整段复制，避免双源漂移）；`rules` 按产物挂两条最易违例的（「delta 里不得出现内部类名/函数名」「每个写路径变更必须有一条权限/归属 Scenario」）。

---

## 来源

[oss] 以下均指 Fission-AI/OpenSpec 快照 `7413e41`（MIT License，Copyright (c) 2025 FISSION AI INC），路径相对快照根目录：

1. [oss] `openspec/` 目录结构（本地 `ls` 实测）
2. [oss] `openspec/specs/`（47 项）、`openspec/changes/`（5 项活跃 + 112 项归档，`ls | wc -l` 实测）
3. [oss] `docs/concepts.md:9-50,391-409`（哲学、两区结构、delta 节表）
4. [oss] `schemas/spec-driven/schema.yaml:1-273`（artifact 定义与全部指令）
5. [oss] `openspec/changes/install-skills-globally/`（proposal.md、tasks.md、.openspec.yaml 实例）
6. [oss] `openspec/changes/install-skills-globally/specs/cli-init/spec.md:1-10`（delta 写法实例）
7. [oss] `src/core/specs-apply.ts:166-231,233-241,391-421`（合并实现与拒绝规则）
8. [oss] `src/core/archive.ts:1454-1650,2022`（归档校验、任务检查、写回）
9. [oss] `src/core/validation/validator.ts`、`src/core/validation/constants.ts:1-68`（校验规则与 strict 语义）
10. [oss] `src/core/change-metadata/schema.ts:12-56`（变更元数据键与豁免/授权字段）
11. [oss] `src/core/templates/workflows/propose.ts:24`、`archive-change.ts`（技能指令模板）
12. [oss] `src/cli/index.ts`、`src/cli/commands/`（命令注册）
13. [oss] `<快照>/skills/openspec/SKILL.md:19-44`（生命周期与技能路由表）
14. [oss] `src/core/command-generation/generator.ts:14-16`、`adapters/claude.ts:14-21`（斜杠命令生成）
15. [oss] `<快照>/skills/README.md:13-19`（技能发布与 parity 测试）
16. [oss] `docs/how-commands-work.md`（`/n*` 斜杠命令说明）
17. [oss] `src/core/legacy-cleanup.ts:17-25,680-723`（旧版 AGENTS.md 标记清理）+ 快照根 `AGENTS.md` 为 0 字节（`ls -la` 实测）
18. [oss] `openspec/specs/cli-init/spec.md:1-60`（init 主规格，含 skills/命令生成要求）
19. [oss] `src/core/project-config.ts:34-69,305,400-416`（config.yaml schema 与 50KB 上限）
20. [oss] `openspec/config.yaml:1-36`（项目自身 config 实例）
21. [oss] `schemas/spec-driven/templates/proposal.md`、`templates/tasks.md`、`templates/spec.md`（模板）
22. [oss] `src/commands/workflow/new-change.ts:117-156`（new change 与 schema 解析顺序）
23. [oss] `docs/agent-contract.md:1-30`（机器可读命令契约）

仓库级背景（star 数、issue 数、活跃度、仓库描述）来自任务委托方经 GitHub API 的核对，正文标注「以仓库页面为准」。
