# 目录分层与依赖方向

> 代码证据基于 `ddcat-ai/open-ai-canvas`（MIT）commit `037b58332f972d37f3d37f5ac29c629d664079d4`；文中 `路径:行号` 只对该 commit 有效。完整拆解见案例 [3]。

> **贯穿示例「墨水台」**：AI 写作工作台（左栏项目/草稿/素材库/回收站 + 中间编辑区 + 右侧 AI 助手面板）。本篇用墨水台的「草稿」模块演示一个功能从页面到 API 的完整文件组织、依赖方向的三种核查手段、路由与懒加载的代码模板，以及页面私有组件的提升判断。

## 为什么前端也要谈分层

后端工程师熟悉「handler → service → repository」的分层纪律，但很多前端项目没有对应约束，症状很典型：

- 每个模块自己 `axios.create`，baseURL、超时、错误处理各不相同，改一次登录态要全仓搜索；
- 页面直接拼 URL、解析响应字段，后端改信封结构时所有页面同时受影响；
- 组件反向 import 页面，想复用时先碰到环。

判断：前端分层的核心目标只有一个——把「和后端的合同」收敛到一层，让其余代码只依赖类型和函数名。open-ai-canvas 用 500+ 个页面文件的规模验证了这套约束可以被长期执行（下文有实测）。

## 目录职责与依赖方向

| 目录 | 职责 | 关键约束 |
| --- | --- | --- |
| `pages/` | 路由页面与页面私有 hook / 组件 | 只 import `services/api/*` 的函数，不直接用 `http`、不拼协议 |
| `components/` | 跨页面复用的 UI 与交互能力 | 不 import `pages/` |
| `services/` | API、媒体、同步、缓存等跨页面副作用 | 不依赖 JSX、路由、UI 组件库 |
| `stores/` | 跨页面客户端状态 | 不 import react-router / antd |
| `lib/` | 纯函数、协议转换、可独立测试的基础能力 | 不含 UI 与副作用 |
| `hooks/` | 可复用 hook | 只做组合，不承载协议细节 |

规模参考：`components/` 425 个文件、`pages/` 522、`services/` 176、`hooks/` 22、`lib/` 436 [1]。

这套口径来自 open-ai-canvas 的项目约定与其仓库 AGENTS.md 的分层规定，并经调研逐条用 rg 实测 [1][2]。目录名不重要，重要的是每条「关键约束」都能写成核查命令——这是下面两节的内容。

## 一个完整功能模块的文件组织：墨水台的「草稿」域

从路由到纯函数，草稿域共 10 个文件；树里每个文件一句话职责，请求链路随后走一遍：

```text
web/src/
├─ router.tsx                        # 唯一路由表：/drafts、/drafts/:draftId 声明在此，页面 lazy 化
├─ lib/
│  ├─ draft-query-keys.ts            # 草稿域 Query key 工厂（设计规则见 state-management.md）
│  └─ continuation-cursor.ts         # SSE 游标推进纯函数（无副作用，可单测，见 testing-and-verification.md）
├─ services/
│  └─ api/
│     └─ drafts.ts                   # 草稿 API：导出类型 + listDrafts/saveDraft/deleteDraft（signal 为末参）
├─ stores/
│  └─ use-editor-prefs-store.ts      # 编辑器偏好（字号、自动续写开关），persist 到 localStorage
├─ hooks/
│  └─ use-draft-list.ts              # 组合 useQuery + key 工厂 + signal 透传，页面唯一的取数入口
├─ pages/
│  └─ drafts/
│     ├─ draft-list-page.tsx         # 列表页：只调 use-draft-list 和页面私有组件，不碰 http
│     ├─ draft-editor-page.tsx       # 编辑页：编辑器 + AI 续写流的 effect 与 cleanup
│     └─ components/
│        ├─ draft-card.tsx           # 页面私有：卡片交互（草稿域之外没人用）
│        └─ word-count-badge.tsx     # 页面私有：字数徽标，props 进、展示出
└─ components/
   └─ empty-placeholder.tsx          # 共享空态：列表页与素材库页都在用（提升上来的）
```

每个文件的准入条件（对照上表「关键约束」）：

- `services/api/drafts.ts`：定义并导出接口类型；import `http` 门面；不出现 JSX、路由、AntD——后端改信封只动这一层；
- `hooks/use-draft-list.ts`：只组合（Query + key + signal），不写协议分支；错误对象原样交给页面；
- `pages/drafts/*`：只消费 hook 与 api 的类型；页面私有组件与页面同目录，不放全局 `components/`；
- `lib/continuation-cursor.ts`：纯函数，输入 `(cursor, incomingSeq)` 输出新游标，测试不需要渲染任何东西。

打开草稿列表页时，一次请求经过的文件就是上面这条链：`router`（懒加载 chunk）→ `draft-list-page` → `use-draft-list` → `http.get`（拦截器加会话头）→ 信封解包 → `ApiError` 或 `data`。排查问题时按这条链问「哪一层先错」，不用全仓搜。

## 用 rg 核查违例

分层规则不写进机器可查的命令就会腐烂。以下命令都在 `web/src` 下只读执行（调研时全部跑过并得到标注结果 [2]；撰稿时未重跑）：

```bash
# 1. 页面层协议收敛：页面只经 services/api 调接口
rg -l "from \"@/services/api" pages/ | wc -l     # 期望 293
rg -l "import \{ http" pages/ | wc -l            # 期望 0
rg -n "axios\.create" src/                       # 期望仅 src/services/api/request.ts:47 一处

# 2. api 层无 UI 依赖
rg -n "from \"(react|react-router|antd)\"" src/services/api/   # 期望 0 条

# 3. stores 不依赖路由与 UI 库
rg -n "from \"(react-router|antd)\"" src/stores/               # 期望 0 条
```

调研在这些口径上的实测结果：522 个页面文件中 293 个 import `@/services/api/*`；`import { http` 在 pages 下 0 次；`axios.create` 全仓仅 `web/src/services/api/request.ts:47` 一处；`services/api/` 对 react / react-router / antd 的运行时依赖为 0（仅两处 `import type` 例外，不产生运行时依赖）；stores 对 react-router / antd 的 import 为 0 [1][2]。

把这套命令放进 CI 或 pre-push 脚本，比在 code review 里反复强调有效得多 [判断]。

### 真实存在的违例，以及怎么对待它们

约束没有被 100% 遵守，以下是调研发现的真实违例 [1]：

- `components → pages` 反向引用 3 处，全在画布域（如 `web/src/components/canvas/canvas-workspace-panel.tsx:14` import 了 `@/pages/canvas/use-canvas-workspace-tasks`）；
- `lib → components` 运行时依赖 1 处：`web/src/lib/preloadable-lazy.ts:2` import 了页面级错误边界组件；
- `stores → services`：个别 store 直接发请求（如 `web/src/stores/use-auth-settings-store.ts:3`）；反方向 `services → stores` 有 62 处，属「副作用服务读写跨页状态」的预期形态，说明 services 层不是纯函数层。

判断：看到违例先问「它是域内的合理耦合，还是会扩散的坏味道」。画布这类复杂交互域，lib 与 components 的边界模糊是常见现象，可以按域裁剪规则；真正不能让步的是协议收敛（页面不拼请求）和 `http` 单例——这两条在该仓库是 0 违例，也是收益最大的两条。

## 用 ESLint 把边界变成机器可查

rg 是事后体检；`no-restricted-imports` 让违例在写代码时就报错。规则能力 [4]：`paths` 精确禁模块、`patterns` 用 gitignore 风格的 `group` 或 `regex` 批量禁、`importNames` 可只禁某个导出、`allowTypeImports` 放行 `import type`（api 层允许纯类型依赖时有用）、`message` 自定义提示。注意它只拦静态 import，动态 `import()` 拦不住——动态导入的边界仍要靠 rg 或 review [4]。

```js
// eslint.config.js（说明性节选，把三条边界写进规则）
{
  files: ["src/services/api/**"],
  rules: { "no-restricted-imports": ["error", {
    patterns: [{ group: ["react", "react-dom", "react-router", "antd"], message: "api 层不依赖 UI 与路由" }],
  }] },
},
{
  files: ["src/components/**"],
  rules: { "no-restricted-imports": ["error", {
    patterns: [{ group: ["**/pages/**"], message: "共享组件不得反向依赖页面" }],
  }] },
},
{
  files: ["src/stores/**"],
  rules: { "no-restricted-imports": ["error", {
    patterns: [{ group: ["react-router", "antd"], message: "store 不依赖路由与组件库" }],
  }] },
},
```

两种手段按时机选：接手陌生项目先用 rg 做一次性体检（覆盖动态导入）；日常开发靠 ESLint 常驻报错；CI 里两者都留，rg 兜动态导入的盲区 [判断]。

## 应用装配：Provider 顺序

**问题**：Provider 顺序决定「谁能取到谁的 context」。顺序错了，症状往往是运行时取值失败或主题不生效，很难从报错直接定位。

open-ai-canvas 的装配链固定为（外 → 内）[1]：`I18nextProvider`（最外层，让 antd 浮层和懒加载模块都能取到同一 i18n 实例）→ `ConfigProvider`（antd 主题与文案）→ `AppFeedbackProvider`（`App.useApp()` 反馈上下文）→ `QueryClientProvider`（全局唯一 `appQueryClient`）→ `AuthSessionHydrator`（会话恢复，登录后才拉取工作台数据模块）→ `ClientRootBoundary`（登录后 Suspense 懒加载初始化）。墨水台的等价链：i18n/主题 → QueryClient → 会话恢复，写成一个 `AppProviders` 组件，页面永远不自己包全局 Provider。

判断：可以类比 Spring 的过滤器链顺序——i18n 相当于最外层的编码过滤器，谁都要用；Query 在 Auth 内层，因为缓存清空依赖身份变化事件。启动前的非 React 初始化（外观配置预取）放 `main.tsx`，不放 Provider effect——Provider effect 执行时首帧已经发生，会闪换肤 [1]。

## 路由组织与懒加载的代码模式

### 墨水台的最小模板

页面不多时，`createBrowserRouter` + 路由级 `lazy` 属性就够：路由的大多数定义（含 Component）可以懒加载声明，`lazy` 里动态 import 哪个模块、导出什么名字都由你决定 [6]：

```tsx
// router.tsx —— React Router data mode 最小骨架
import { createBrowserRouter, RouterProvider } from "react-router";

const router = createBrowserRouter([
  {
    path: "/",
    Component: AppShell, // 左栏 + 编辑区 + 右栏外壳
    children: [
      { path: "drafts", lazy: { Component: async () => (await import("./pages/drafts/draft-list-page")).DraftListPage } },
      { path: "drafts/:draftId", lazy: { Component: async () => (await import("./pages/drafts/draft-editor-page")).DraftEditorPage } },
      { path: "assets", lazy: { Component: async () => (await import("./pages/assets/asset-library-page")).AssetLibraryPage } },
    ],
  },
]);
```

组件级再拆（比如编辑页里的重型 Markdown 预览）用 `React.lazy`：首次渲染到它才加载，Promise 与结果都会被缓存；组件必须 default 导出；**声明必须在模块顶层**——写在组件体内，每次渲染都会重建并重置其状态 [5]。加载期间它挂起（suspend），由最近的 `<Suspense fallback>` 显示占位；已显示过的内容再次挂起时 fallback 会闪一下，导航引起的挂起用 `startTransition` 包住可避免 [8]。

部署侧的坑：Vite 生产构建按动态 import 分包（核对时的 Vite 用 Rolldown 打包、分割行为由 `build.rolldownOptions.output.codeSplitting` 配置）[7]；发新版本后旧 chunk 文件名失效，用户停在旧页面点导航会动态 import 失败——Vite 会发出 `vite:preloadError` 事件，社区惯例是监听后整页刷新拿到新 HTML 与新 chunk 名 [7]。

页面规模上来后（路由渲染与导航预取要共用同一份模块清单），用 `import.meta.glob` 集中声明：默认产物就是 `() => import(路径)` 的懒加载映射，天然按页分包；`eager: true` 才转静态 import；模式参数必须是字面量 [9]：

```ts
// lib/page-modules.ts —— 路由渲染与预取共用
const modules = import.meta.glob("./pages/**/*.tsx"); // { 路径: () => import(路径) } [9]
```

### open-ai-canvas 的三层做法（何时才需要）

1. **基础层：`preloadableLazy` 替代裸 `React.lazy`**（`web/src/lib/preloadable-lazy.ts:11-46`）：路由关闭 startTransition 后，lazy 组件即使模块已缓存仍会挂起一次造成白屏；它记住已解析组件让预取过的页面同步渲染，并统一包错误边界处理 chunk 加载失败 [1]。
2. **组织层：集中声明页面模块**（`web/src/lib/workspace-route-modules.ts:5-23`）：路由渲染与「导航意图预取」用同一个组件实例 [1]。
3. **包装层：按空间变体**：admin 用 `lazyAdminPage` 包装并配合空闲预取逐个预热子页面（`web/src/pages/admin/admin-page-loader.ts:22`）[1]。

配套：DEV-only 路由的 `lazy(() => import(...))` 必须写在返回路由数组的函数体内，提到模块顶层会被静态分析成真实 chunk 打进生产包（`web/src/router.tsx:126-133` 注释）[1]；预取失败静默，真正打开时交给路由错误页（`web/src/lib/workspace-route-modules.ts:41`）[1]。

判断：预取的收益是「导航零加载态」，代价是流量与并发复杂度。内部工具、少于十几个页面的项目，上面的最小模板足够，不要复制三层管线；它是给「页面多、模块大、导航频繁」的工作台准备的。构建选型（Vite / Rolldown / 产物分析）见 engineering-landscape.md，包体积预算见 performance-method.md。

## 页面私有组件何时提升到 components/

决策分支（按序问，命中即停）：

1. 第二个页面要用了？还没有 → 留在 `pages/<域>/components/`。
2. 即将要用了？已经复制过两次相似实现（三次法则）→ 提升。
3. 它依赖页面 store、路由参数或本域 API 类型？→ 先把依赖改成 props（数据进、事件出），改不动就别提升。
4. 提升动作：移动文件 → 全量改 import → 用 rg 确认 `components → pages` 没有新增反向引用（命令见上节）。

反着选错的症状：过早提升会让 `components/` 变成「什么都往里扔的抽屉」，组件带着域知识被别处误用；不提升则复制粘贴扩散，改一处空态样式要改五处。open-ai-canvas 的 425 个 `components/` 文件是多年沉淀的规模参考，不是新项目的起点目标 [1]。

## 反例速查

| 反例 | 症状 | 修法 |
| --- | --- | --- |
| 页面里 `axios.create` | 超时、错误处理各自为政，改登录态全仓搜 | 收敛到 `http` 门面（见 data-fetching-and-api.md）[1] |
| 页面拼 URL、解字段 | 后端改信封全页面崩 | api 模块封装类型与函数 |
| `components/` import `pages/` | 复用先碰环 | 下沉交互或上提页面私有部分；canvas 里仅画布域 3 处存量 [1] |
| store 里发请求藏副作用 | 状态与协议耦合、测试要 mock 网络 | 请求进 `services/api`；`services → stores` 62 处引用是预期形态，反方向才是坏味道 [1] |
| Provider 在页面里重复包 | 主题/Query 上下文不一致 | 全局装配收敛到一个 `AppProviders` [1] |

## 来源

- [1] [oss] ddcat-ai/open-ai-canvas（MIT），`web/` 目录，commit `037b58332f972d37f3d37f5ac29c629d664079d4`；文中 `web/src/...:行号` 均指该 commit 的文件位置。
- [2] [exp] 「用 rg 核查违例」一节的命令与期望值为对 commit `037b583` 工作区的只读 rg 实测（调研时执行，本文件撰稿时未重跑，可按文中命令复现）。
- [3] `ddcat-ai/open-ai-canvas`（MIT）的 React 前端实现，commit `037b58332f972d37f3d37f5ac29c629d664079d4`：https://github.com/ddcat-ai/open-ai-canvas/tree/037b58332f972d37f3d37f5ac29c629d664079d4。
- [4] [doc] ESLint — no-restricted-imports（paths/patterns/importNames/allowTypeImports/message、只拦静态 import）：https://eslint.org/docs/latest/rules/no-restricted-imports —— 支撑「ESLint 把边界变成机器可查」一节的全部规则能力论断。
- [5] [doc] React — lazy（首次渲染才加载、Promise 缓存、default 导出、必须模块顶层声明）：https://react.dev/reference/react/lazy —— 支撑组件级懒加载模板与其约束。
- [6] [doc] React Router — Data Mode custom（createBrowserRouter / RouterProvider / 路由 lazy 属性）：https://reactrouter.com/start/data/custom —— 支撑墨水台路由最小模板。
- [7] [doc] Vite — Building for Production（Rolldown 打包与 codeSplitting 配置、vite:preloadError 事件与刷新惯例）：https://vite.dev/guide/build —— 支撑部署侧 chunk 失效的处理模式。
- [8] [doc] React — Suspense（fallback 语义、最近边界、startTransition 防导航闪烁）：https://react.dev/reference/react/Suspense —— 支撑 Suspense 与 lazy 配合的论断。
- [9] [doc] Vite — Features: Glob Import（默认动态 import 映射、eager 转静态、模式须字面量）：https://vite.dev/guide/features —— 支撑集中声明页面模块的做法。
