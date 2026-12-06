# 前端编码规范与代码预算

> 本篇是「规则 + 预算 + 工具」：把文件、组件、函数、hook 的规模上限和 TypeScript / ESLint 开关写成可检查的条款。分层与目录职责、依赖方向见 `references/architecture-and-layering.md`；状态放哪见 `references/state-management.md`；改完怎么验证见 `references/testing-and-verification.md`；性能测量与剖析方法见 `references/performance-method.md`；Ant Design 组件库的具体用法见 `references/antd-in-practice.md`。

> **贯穿示例「墨水台」**：小团队 AI 写作工作台（左侧项目 / 草稿 / 素材库 / 回收站 + 中间编辑区 + 右侧可收起 AI 助手面板）。本篇用「已经 700 行的草稿编辑页」走一遍完整流程：先量、再定边界拆分、最后落进工具。

## 「不能超过 600 行」这类数字有依据吗

结论先行：**公开来源里找不到「组件不超过 600 行」的权威规定**。可核实的公开口径是这些：

| 来源 | 对代码规模的口径 |
| --- | --- |
| ESLint `max-lines` | 默认上限 300 行；文档说常见建议「从 100 到 500 行」，且明确「没有客观的最大行数」[1] |
| ESLint `max-lines-per-function` | 默认 50 行；动机是长函数做太多事、难读，很多风格指南都设上限 [2] |
| ESLint `complexity` | 默认圈复杂度 20 [3] |
| ESLint `max-depth` | 默认块嵌套 4 层 [4] |
| ESLint `max-params` | 默认参数 3 个 [5] |
| ESLint `max-statements` | 默认语句 10 条 [6] |
| ESLint `max-nested-callbacks` | 默认回调嵌套 10 层 [7] |
| Airbnb JavaScript 风格指南 | **没有**函数 / 文件行数上限；7.1 的口径是「函数大到干扰理解文件其余部分时，提取到自己的模块」；行宽 100 字符；7.12/7.13 禁止改写参数 [8] |
| Google JavaScript 风格指南 | **没有**函数 / 文件长度上限；列宽 80 字符；常量用 CONSTANT_CASE [9] |
| 《Clean Code》Robert C. Martin | 函数应当非常小，书中立场是函数几乎不应超过 20 行（第 3 章结论，此处只取结论）[10] |

两个值得注意的事实：

1. 两份最有影响力的公开风格指南（Airbnb、Google）都**不设行数上限**，靠「影响理解就提取」的原则句约束 [8][9]。行数预算的硬数字主要来自 ESLint 规则的默认值 [1]-[7]。
2. ESLint 官方自己声明「没有客观的最大行数」[1]。所以任何具体数字都必须标明出处或判断，不能写成定论。

据此，600 行只能当**停止增长的红线**（判断：超过即冻结改动、先拆再改），不能当目标值。下方预算表中每个数字标注「出处」或「判断」；判断值附理由，团队可按自己的代码形态调整，但调整要写进仓库约定。

## 预算表

| 对象 | 预算 | 出处 / 理由 |
| --- | --- | --- |
| 组件文件（`.tsx`） | ≤ 250 行（不含空行与注释） | 判断：ESLint 常见建议带 100–500 [1]，组件取中偏下；超过 250 行的组件文件几乎总是混了多种职责 |
| 页面容器文件（路由级装配） | ≤ 400 行；600 为禁增红线 | 判断：页面要装配路由、布局和数据 hook，天然比普通组件长；600 无出处，只作「先拆再改」的触发线 |
| 组件函数体 | ≤ 200 行，目标 ≤ 100 | 判断：`max-lines-per-function` 默认 50 [2] 对 JSX 偏紧（标签与缩进占行多），放大到 200；超限就拆子组件 |
| 非组件函数 | ≤ 50 行 | ESLint 默认 [2]；《Clean Code》方向一致且更严（≈20 行）[10] |
| 自定义 hook | ≤ 50 行，单一职责 | hook 就是函数，同上预算 [2] |
| 圈复杂度（组件 / hook） | ≤ 10 | 判断：ESLint 默认 20 [3] 是宽松底线；React 的条件渲染与守卫返回使路径数易翻倍，取 10 保证可测 |
| 块嵌套深度 | ≤ 4 | ESLint 默认 [4] |
| 函数参数 | ≤ 3，更多改为对象参数并在签名处解构 | ESLint 默认 3 [5]；Airbnb 5.1 要求访问对象多个属性时用解构，对象参数在签名处解构是它的延伸（判断）[8] |
| 回调嵌套 | ≤ 10（ESLint 默认）；异步一律 `await` 拉平 | ESLint 默认 [7]；判断：async/await 之后深层回调没有存在理由 |
| `useState` 数量 / 组件 | ≤ 5，相关状态合并或下沉 | 判断：React 官方要求「最小但完整的状态集」，可从 props/state 算出的值不是状态 [11]；超过 5 个通常藏着未派生的状态 [13] |
| `useEffect` 数量 / 组件 | 新增第 3 个时触发 review | 判断：effect 只用于和外部系统同步 [13]；数量偏多说明在用 effect 拼数据流 |
| props 数量 | ≤ 8；传最小值不传整对象 | 判断：无权威数字；依据 React 官方「传递最小 props」原则 [13] 与 Vercel 技能 rerender 系列 [12]；8 是「超出即难 review」的经验线 |
| JSX 组件嵌套 | ≤ 5 层 | 判断：无出处；超过 5 层通常缺子组件抽象，行宽也撑不住 |

`max-statements` 单独说明：默认 10 条语句 [6] 在 React 代码里误伤率高——每个 `setState` 调用都算一条语句，一个中等组件轻松超过；团队实践一般用 `max-lines-per-function` 承担这项职责（判断），配置里可以不开。

## 规则明细

以下每条按「规则 / 为什么 / 怎么检查 / 例外」给全，编号与预算表对应。

### R1 组件文件 ≤ 250 行，页面容器 ≤ 400 行，600 行禁增

**规则**：普通组件文件（不含空行与注释）≤ 250 行；路由级页面容器 ≤ 400 行；任何文件到 600 行即冻结功能性改动，下一步只能是拆分。

**为什么**：ESLint 文档给出的常见建议区间是 100–500 行且无客观标准 [1]，Airbnb 与 Google 两份风格指南都不设数字、只用「影响理解就提取模块」约束 [8][9]。250/400 是把该区间落到组件库型代码的判断值；600 红线的价值不在数字本身，而在「触发一次强制拆分讨论」。

**怎么检查**：`"max-lines": ["error", { "max": 250, "skipBlankLines": true, "skipComments": true }]`，页面容器用 `overrides` 放宽到 400。

**例外**：测试夹具、生成代码、纯类型声明文件不受此约束（判断：它们不承载行为逻辑，行数与复杂度无关）。

### R2 组件函数体 ≤ 200 行；非组件函数与 hook ≤ 50 行

**规则**：组件函数体 ≤ 200 行（目标 ≤ 100）；工具函数、hook ≤ 50 行。

**为什么**：`max-lines-per-function` 默认 50 [2] 是对普通函数的合理上限；JSX 的标签与缩进天然多占行，直接用 50 会在正常组件上大量误报，故组件侧放大到 200（判断）。hook 是函数，不享受特殊待遇 [2]。

**怎么检查**：`"max-lines-per-function": ["error", { "max": 200, "skipBlankLines": true, "skipComments": true }]`；纯逻辑模块（`lib/`）单独一组用 50。

**例外**：入口装配函数（如 Provider 装配、路由表）可用 `ignoreTopLevelFunctions: true` 豁免 [6] 同款思路，但要单独列出清单。

### R3 复杂度 ≤ 10，嵌套 ≤ 4，参数 ≤ 3

**规则**：圈复杂度 ≤ 10；块嵌套 ≤ 4；函数参数 ≤ 3，超过改对象参数并在签名处解构；回调嵌套 ≤ 10 且异步一律 `await` 拉平。

**为什么**：`complexity` 默认 20 [3] 偏宽，React 条件渲染 + 提前返回很容易让路径数翻倍，10 是可测试性优先的判断值；`max-depth` 默认 4 [4]、`max-params` 默认 3 [5] 直接沿用 ESLint 默认；深层回调在 async/await 时代没有存在理由 [7]（判断）。Airbnb 5.1 要求访问对象多个属性时用对象解构 [8]；对象参数在签名处解构是同一思路（判断）。

**怎么检查**：`complexity: ["error", { max: 10 }]`、`"max-depth": ["error", 4]`、`"max-params": ["error", { max: 3 }]`。

**例外**：协议转换、解析器这类「分支即业务」的纯函数，可以放宽到 15，但必须配同数量的单测分支覆盖（判断，测试策略见 `references/testing-and-verification.md`）。

### R4 props ≤ 8，传最小值不传整对象

**规则**：单个组件 props ≤ 8 个；能传原始值就不传对象（传 `name` 不传整个 `user`）；回调 props 用 `onXxx` 命名，布尔 props 用 `is/has/can` 前缀（判断）。

**为什么**：React 官方的 memo 指南把「传递最小 props」列为减少不必要重渲染的第一性原则 [13]；Vercel 技能的 rerender 系列规则（订阅派生布尔而非原始值等）是同一方向的工程化表达 [12]。8 这个数字无权威出处，是「超过后 review 难以逐项核对」的经验线（判断）。

**怎么检查**：无现成 ESLint 规则可数 props 总数，靠 code review 清单；渲染层副作用由 `react-hooks/exhaustive-deps` 与 memo 指南的判定流程兜底 [13]。

**例外**：`ModalProps` 这类对上游组件的透传包装（props 原样转发）不算新契约，用 `Omit<ModalProps, ...>` 继承类型即可（示例：`type AppModalProps = ModalProps & { flush?: boolean }`）。

示例（说明）：

```tsx
// 反例：传整块对象，组件内只用两个字段，每次上游变动都重渲染
<SummaryCard user={user} preferences={preferences} />

// 正解：传最小值；可派生的布尔在父级算好再传
<SummaryCard name={user.name} plan={user.plan} canExport={!!user.verified} />
```

### R5 `useState` ≤ 5，`useEffect` 第 3 个触发 review

**规则**：组件 `useState` ≤ 5 个，相关状态合并（reducer / 对象）或下沉到子组件；`useEffect` 新增第 3 个时必须在 PR 里说明每个 effect 同步的外部系统是什么。

**为什么**：React 官方要求找出「最小但完整」的状态集：可以从 props / state 算出来的值都不是状态 [11]；effect 只用于和外部系统同步，数据链拼接是用错了工具 [13]。

**怎么检查**：`rg -c "useState" file.tsx` 作粗筛；本质判定靠「You Might Not Need an Effect」的逐条对照 [13]。

**例外**：表单草稿、画布编辑器这类交互密集域，`useState` 可以放宽，但要求状态归属先过一遍 `references/state-management.md` 的五类决策树。

### R6 TypeScript `strict: true` 是底线

**规则**：`strict: true` 全量开启；追加 `noUncheckedIndexedAccess`、`noImplicitOverride`、`noFallthroughCasesInSwitch`、`noUnusedLocals` / `noUnusedParameters`；`exactOptionalPropertyTypes` 缓开。

**为什么**：`strict` 一次打开九项检查——`noImplicitAny`、`strictNullChecks`、`strictFunctionTypes`、`strictBindCallApply`、`strictPropertyInitialization`、`noImplicitThis`、`alwaysStrict`、`useUnknownInCatchVariables`、`strictBuiltinIteratorReturn` [14]。关掉任何一项都是在类型合同上开口子，后端工程师可类比为关掉 Java 的泛型与空值检查。追加的几项都不在 `strict` 里 [14]：索引越界变编译错误、子类漏 `override` 与 switch 漏 `break` 被拦下、死代码被清理。`exactOptionalPropertyTypes` 会和你给 UI 库可选 props 显式传 `undefined` 的写法冲突，建议代码风格统一后再开（判断）。

**怎么检查**：`tsc --noEmit` 进构建第一步（流程见 `references/testing-and-verification.md`）。

**例外**：无。迁移存量项目时允许按目录渐进，但新增代码必须落在全量开关下（判断）。

### R7 命名与文件对应

**规则**：组件与类型 PascalCase；变量与函数 camelCase；常量 CONSTANT_CASE 且仅限「导出的、`const`、可信永不变化」三者同时成立；hook 必须 `use` 前缀加大写；不用下划线开头假装私有；文件名与默认导出的组件名一致，一个组件一个文件。

**为什么**：React 靠首字母大小写区分组件与 DOM 标签，小写组件名会被当成 HTML 标签，`eslint-plugin-react` 的 `jsx-pascal-case` 就是这条 [17]；hook 命名是官方要求（`useState` / `useOnlineStatus`）[16]；camelCase / CONSTANT_CASE 与「常量三条件」分别来自 Google 6.2 系列与 Airbnb 23.10 [8][9]；下划线前缀给人虚假的私有暗示，JS 没有真私有（Airbnb 23.4 [8]）。Airbnb 23.6 要求文件名与默认导出同名、23.7 要求与导出的函数同名 [8]；落到 React 就是「文件名 = 组件名」，`rg -l` 按组件名能直达文件。「一个组件一个文件」是它的延伸（判断）。

**怎么检查**：`"react/jsx-pascal-case": ["error"]`；hook 命名由 `react-hooks/rules-of-hooks` 依赖 `use` 前缀识别 [15][16]；其余靠 review。

**例外**：品牌词、协议缩写按团队词表处理（Airbnb 23.9：缩写要么全大写要么全小写，如 `SMSContainer` / `HTTPRequests` [8]）。

## 组件拆分：什么时候拆、按什么拆

**什么时候拆**——预算表任一数字超限，或出现这些信号（判断）：

1. 同一段 JSX 结构复制到第二处；
2. 一个 `useState` 只被一个分支使用（状态下沉的信号）[13]；
3. 组件名需要用「And」「Panel2」这类词才能说清职责；
4. 新需求需要在组件里再加一个 `if (mode === ...)` 分支（模式 props 在膨胀）。

**按什么拆**：

- **单一职责**：官方教程的口径是「组件理想情况下只关心一件事，长大了就分解成更小的子组件」，和决定「什么时候新建一个函数 / 对象」是同一套判断 [11]。
- **数据边界**：一段状态和读写它的操作走同一个组件或 hook；两处状态互相同步时提升到共同父级 [13]。状态归哪一类、放哪个目录，走 `references/state-management.md` 的决策树。
- **复用边界**：跨页面复用才进 `components/`，页面私有子组件留在页面目录（分层规则见 `references/architecture-and-layering.md`）。

**拆分动作的顺序**（判断，按风险从小到大）：先抽 hook（状态 + 副作用一起走，行为不变）；再抽展示子组件（props 契约清晰、可单独测试）；最后抽纯函数进 `lib/`。不要一次大爆炸重构——先让每个抽出的单元过类型检查和现有测试。

示例（说明）：

```tsx
// 反例：渲染期派生 + effect 改派生值，多一帧旧值
const [initials, setInitials] = useState("");
useEffect(() => { setInitials(fullName.split(" ").map(toInitial).join("")); }, [fullName]);

// 正解：渲染期直接算；只有真的昂贵才包 useMemo（先测量）
const initials = fullName.split(" ").map(toInitial).join("");
```

## hook 使用规则

- **只在顶层调用，只在 React 函数里调用**——Rules of Hooks，由 `eslint-plugin-react-hooks` 强制，官方推荐启用该插件 [15]。
- **自定义 hook 共享的是有状态逻辑，不是状态本身**：每次调用拿到的是独立的状态副本；要在组件间共享状态本身，用提升或全局 store [16]。
- 依赖数组交给 `react-hooks/exhaustive-deps` 管，不靠人眼 [15]。
- 一个 hook 只做一件事；返回值超过 5 个字段时返回命名对象（判断：解构使用仍清晰，调用方不必记顺序）。
- 跨页面复用的 hook 进 `hooks/`，页面私有的留在页面目录（同 `references/architecture-and-layering.md` 的分层）。

## 副作用与派生状态

React 官方把这一组定为**规则**（rules）而非建议：违反会导致 bug 且代码难推理 [15]。

- **渲染必须纯**：同输入同输出；渲染期禁止副作用；props / state 是不可变快照 [15]。
- **派生值在渲染期直接算**，不要 `effect + setState` 链；昂贵计算先测量再 `useMemo` [13]。
- **响应用户操作的逻辑放事件处理器**，不放 effect——effect 不知道「用户做了什么」，重载时还会误触发 [13]。
- **props 变化要重置整棵子树状态时用 `key`**，不要 effect 逐个 `set` [13]。
- **两个状态互相同步时，提升为单一状态**（受控）[13]。
- **订阅外部系统用 `useSyncExternalStore`** 或专用库，不手写 addEventListener + setState [13]。
- **手写数据获取 effect 必须带 cleanup 防竞态**（旧响应后到覆盖新响应）；项目里更推荐收敛到 TanStack Query，见 `references/state-management.md` [13]。
- **不改写函数参数**：mutate 会波及调用方，reassign 会引入意外行为（Airbnb 7.12/7.13，用 ESLint `no-param-reassign` 检查 [8]）。

## 目录与文件组织

分层与目录职责全部在 `references/architecture-and-layering.md`，本篇只补文件粒度的三条：

- **一个组件一个文件**；同目录就近放它的私有子组件与 hook（判断：配合「文件名 = 组件名」，改动半径最小）。
- **少用桶文件（barrel）**：`index.ts` 全量 re-export 会让打包器难以按需摇树，Vercel 技能的建议是直接 import 到具体模块 [12]。
- **测试文件的位置与命名**跟随测试策略，见 `references/testing-and-verification.md`。

## 性能基线

只立规矩；测量与剖析顺序见 `references/performance-method.md`。

- **新组件默认不 memo**：memo 只在高频同 props 重渲染且渲染昂贵的组件上加，该判定的完整方法在 `references/performance-method.md` [12]。
- **与渲染无关的常量提升到模块顶层**：默认值对象、静态 JSX 片段，避免每次渲染新建引用 [12]。
- **组件内不定义组件**：内联组件每次渲染都是新组件类型，子树状态会被重置（Vercel 技能 `rerender-no-inline-components` [12]）。
- **列表渲染给稳定 `key`**；交互频繁、行数预计上百的列表优先虚拟化（判断：虚拟化的收益与实现见 `references/performance-method.md`）。
- **新增依赖过 bundle diff**：体积预算的落点在 `references/performance-method.md` 第 4 节 [12]。

## 贯穿示例：700 行的草稿编辑页

**第一步：先量，不猜。** 对 `draft-editor-page.tsx` 跑一次体检（命令为说明性骨架）：

```bash
wc -l src/pages/drafts/draft-editor-page.tsx              # 700 行
npx eslint src/pages/drafts/draft-editor-page.tsx \
  --rule '{"max-lines-per-function":["error",{"max":50,"skipBlankLines":true,"skipComments":true}]}'
rg -c "useState" src/pages/drafts/draft-editor-page.tsx   # 11 个
rg -c "useEffect" src/pages/drafts/draft-editor-page.tsx  # 6 个
rg -n "props" src/pages/drafts/draft-editor-page.tsx      # 页面容器：props 0 个属正常
```

量出来的结果（示例数据）：组件函数 690 行；`useState` 11 个——草稿正文、自动保存计时、版本列表、AI 对话流、导出进度、分享链接等混在一起；`useEffect` 6 个，其中 2 个是「监听 A 改 B」的派生链；圈复杂度超 30。每项同时踩中预算表的 3–4 条，但这只能证明「超限」，不能直接告诉你怎么拆——拆分边界要按职责重新划，而不是按行数机械切块。

**第二步：定边界。** 用单一职责 [11] + 数据边界切：编辑器、自动保存、版本历史、AI 助手、导出分享各是「一件事」。判断依据：它们的状态集合互不重叠、变更节奏不同（正文每键触发、版本按提交触发、AI 流按会话触发）。其中 AI 面板是独立功能域，可整体懒加载（懒加载分层做法见 `references/architecture-and-layering.md`）。导出与分享是纯命令，不持有状态，不该是 hook——它们是组件 + 回调。

**第三步：拆分后的文件清单**（示例）：

| 新文件 | 职责 | 预算 |
| --- | --- | --- |
| `draft-editor-page.tsx` | 页面容器：路由参数、三栏布局、装配以下单元 | ≤ 150 行 |
| `editor-surface.tsx` | 编辑器 UI 与本地光标态；内容变更向上回调 | ≤ 200 行 |
| `hooks/use-autosave.ts` | 自动保存：防抖定时 + 失败重试状态机 | ≤ 50 行 |
| `hooks/use-draft-versions.ts` | 版本历史数据：TanStack Query + key 工厂 | ≤ 50 行 |
| `assistant-panel/`（目录，`lazy`） | AI 面板域：`index.tsx` + 对话流组件 | 各 ≤ 200 行 |
| `export-menu.tsx` / `share-dialog.tsx` | 命令入口与弹窗，用后即走 | ≤ 120 行 |
| `lib/draft-query-keys.ts` | query key 工厂（键组织见 `references/state-management.md`） | ≤ 30 行 |

**第四步：落进工具。** 每个新文件进 ESLint 预算；「面板必须懒加载」这类结构约定，可用源码断言锁防复发（做法与局限见 `references/testing-and-verification.md`）。原 700 行版本保留 git 历史即可，不做并行维护。

## 工具落地

ESLint flat config 片段（数字与上文预算表一一对应；改预算先改表再改这里）：

```js
// eslint.config.js 片段
import reactHooks from "eslint-plugin-react-hooks";
import react from "eslint-plugin-react";

export default [
  {
    files: ["src/**/*.{ts,tsx}"],
    plugins: { react },
    rules: {
      "max-lines": ["error", { max: 250, skipBlankLines: true, skipComments: true }],
      "max-lines-per-function": ["error", { max: 200, skipBlankLines: true, skipComments: true }],
      complexity: ["error", { max: 10 }],
      "max-depth": ["error", 4],
      "max-params": ["error", { max: 3 }],
      "react/jsx-pascal-case": ["error"],
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
    },
  },
];
```

页面容器需要更大预算时，用 `overrides` 单独把 `max-lines` 放宽到 400，并在注释里写明「600 红线」——规则要跟仓库约定说同一句话（判断）。

可直接放进 `AGENTS.md` 的条款（每条可检查）：

1. 组件文件 ≤ 250 行、页面容器 ≤ 400 行且禁增上限 600（`max-lines`，超限先拆再改）。
2. `strict: true` 全量开启，追加 `noUncheckedIndexedAccess`；`tsc --noEmit` 是构建第一步。
3. 组件与类型 PascalCase，hook `use` 前缀；`eslint-plugin-react-hooks` 两条规则全开。
4. props ≤ 8 且传最小值；`useState` ≤ 5，可派生的值一律渲染期计算，不用 effect 派生。
5. 渲染期无副作用；事件逻辑在事件处理器；数据获取统一走 TanStack Query，不手写 fetch effect。
6. 跨页面组件进 `components/`，页面私有组件留页面目录；不做全量 re-export 桶文件。
7. 新增第 3 个 `useEffect`、或任一预算超限时，在 PR 描述里写拆分方案再继续。
8. 预算数字调整必须同步改本文件与 ESLint 配置，不允许只改一端。

## 来源

- [1] [doc] ESLint `max-lines`（默认 300，常见建议 100–500，skipBlankLines/skipComments）——支撑文件预算与「600 无权威出处」结论：https://eslint.org/docs/latest/rules/max-lines
- [2] [doc] ESLint `max-lines-per-function`（默认 50，IIFEs/跳过空行注释选项，动机）——支撑函数与 hook 行数预算：https://eslint.org/docs/latest/rules/max-lines-per-function
- [3] [doc] ESLint `complexity`（圈复杂度定义、默认 20）——支撑复杂度预算与判断依据：https://eslint.org/docs/latest/rules/complexity
- [4] [doc] ESLint `max-depth`（默认 4）——支撑嵌套深度预算：https://eslint.org/docs/latest/rules/max-depth
- [5] [doc] ESLint `max-params`（默认 3，countThis 选项）——支撑参数预算：https://eslint.org/docs/latest/rules/max-params
- [6] [doc] ESLint `max-statements`（默认 10，ignoreTopLevelFunctions）——支撑「语句预算在 React 代码误伤率高」的说明与 R2 例外：https://eslint.org/docs/latest/rules/max-statements
- [7] [doc] ESLint `max-nested-callbacks`（默认 10）——支撑回调嵌套预算：https://eslint.org/docs/latest/rules/max-nested-callbacks
- [8] [doc] Airbnb JavaScript Style Guide（7.1 影响理解就提取模块、19.13 行宽 100、23 系列命名含 23.4 下划线 / 23.6 与 23.7 文件名跟默认导出同名 / 23.9 缩写 / 23.10 常量三条件、7.12/7.13 禁改参数、5.1 对象解构）——支撑命名与参数规则、佐证「无行数上限惯例」：https://javascript.airbnb.tech/
- [9] [doc] Google JavaScript Style Guide（4.4 列宽 80、6.2 命名系列）——支撑命名与行宽口径：https://google.github.io/styleguide/jsguide.html
- [10] [book] Robert C. Martin《Clean Code》第 3 章结论（函数应当非常小、几乎不应超过 20 行）——作为函数预算的更严参照，只取结论不搬运正文
- [11] [doc] React「Thinking in React」（单一职责拆组件、最小状态集、状态放共同父级）——支撑拆分标准与状态预算：https://react.dev/learn/thinking-in-react
- [12] [oss] vercel-labs/agent-skills 的 react-best-practices 技能（SKILL.md 标注 MIT；70 条规则按影响分级，含 `rerender-no-inline-components`、`rerender-derived-state-no-effect`、`bundle-barrel-imports` 等，仓库内路径为 skills/react-best-practices）——支撑最小 props、常量提升、禁内联组件、桶文件与 bundle diff 条款：https://github.com/vercel-labs/agent-skills/tree/main/skills/react-best-practices
- [13] [doc] React「You Might Not Need an Effect」（effect 只同步外部系统、派生渲染期算、事件逻辑进处理器、key 重置、提升状态、useSyncExternalStore、fetch cleanup 防竞态、传最小 props 原则）——支撑副作用与派生状态全部规则及状态预算：https://react.dev/learn/you-might-not-need-an-effect
- [14] [doc] TypeScript tsconfig（strict 打开的九项；noUncheckedIndexedAccess/noImplicitOverride/noFallthroughCasesInSwitch/noUnusedLocals/exactOptionalPropertyTypes 不在 strict 内）——支撑 R6 全部开关：https://www.typescriptlang.org/tsconfig/
- [15] [doc] React「Rules of React」（纯渲染、副作用出渲染期、props/state 不可变、Hooks 两条规则、推荐 Strict Mode 与 eslint-plugin-react-hooks）——支撑 hook 规则与副作用规则：https://react.dev/reference/rules
- [16] [doc] React「Reusing Logic with Custom Hooks」（hook 命名必须 use 前缀；共享有状态逻辑而非状态本身）——支撑 hook 命名与复用规则：https://react.dev/learn/reusing-logic-with-custom-hooks
- [17] [doc] eslint-plugin-react `jsx-pascal-case` 规则文档（React 靠大小写区分组件与 DOM 标签）——支撑组件 PascalCase 规则：https://github.com/jsx-eslint/eslint-plugin-react/blob/master/docs/rules/jsx-pascal-case.md

## 未核实

- 圈复杂度「经典建议取 10」的说法常被引用，但其原始出处（McCabe 论文及后续工程惯例）本次未打开核实，预算表按「判断」处理。
- ESLint `max-statements` 的 `declare` / `expressionBody` 选项未在规则文档页核实到，本文只使用已核实的默认值 10 与 `ignoreTopLevelFunctions`。

## 延伸阅读

- 极客时间专栏《重学前端》（程劭非）：其「前端架构」「工具链」「持续集成」等章节主题与本篇「工具落地」一节对应。
- 极客时间专栏《现代 React Web 开发实战》：其「组件化」「不可变数据」「自定义 Hooks 与高阶组件」「大型项目扩展」「E2E 与测试金字塔」等章节主题与本篇拆分、副作用、目录组织各节对应。
- 极客时间专栏《React Hooks 核心原理与实战》：其「自定义 Hook 典型场景」「按领域组织文件夹」「Form」「浮动层」等章节主题与本篇 hook 规则、目录组织对应。
