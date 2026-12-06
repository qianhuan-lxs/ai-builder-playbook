# Java 工程师的 React / TypeScript 学习路线

目标读者：3 年以上经验的 Java 后端工程师，React / TypeScript 入门水平，目标岗位是 AI-Builder 工程师——用 AI coding 工具高效交付全栈产品。你不需要成为前端专家，但必须能读懂前端项目结构、判断状态放哪、验证自己的改动。本文给四样东西：心智模型对照、四组必须重新理解的概念、按入门 → 进阶排序的官方文档清单（链接均已核实可打开 [1]）配每阶段可运行的练习、常见误区对照表。案例仓库 ddcat-ai/open-ai-canvas（React 19 + TypeScript strict + Vite 8 + Zustand + TanStack Query + AntD 6 + Bun）[2]；各阶段练习统一用「墨水台」这个示例产品（左侧栏项目/草稿/素材库 + 中间编辑区 + 右侧 AI 助手面板），练习只依赖 react.dev 与各官方文档，不需要案例仓库也能做。

## 先换心智模型

React 与 Spring 最大的差异不在语法，在「执行模型」：Java 里你的代码调用框架；React 里框架调用你的代码去「描述某一时刻的 UI」，状态一变就重新调用。下表「关键差异」列是重点。

| React 概念 | Java 世界最接近的概念 | 关键差异 |
| --- | --- | --- |
| 组件 | 一个返回视图描述的函数 / JSP 自定义标签 | 组件是函数不是类；同一组件会被反复调用，函数体每次都重新执行 |
| props | 构造参数 / 不可变值对象 | 只读；子组件改 props 是错误方向，向上回调才是 |
| state | 可变字段 | 直接赋值不触发界面更新，必须走 setter 式 API，且更新是异步批处理 |
| 重渲染 | 重新执行 render 方法 | 不是重新挂载：虚拟 DOM diff 后打补丁；所以大对象放进 state 会拖慢每次 diff |
| useEffect | `@PostConstruct` + `@PreDestroy` + 事件监听 | 由「依赖数组」决定何时重跑；思维要从「生命周期钩子」转向「与某份状态保持同步」 |
| Zustand store | 会话级单例 bean | 无容器管理的序列化；持久化要自己配 adapter 和 merge 校验 [2] |
| TanStack Query | Spring Cache + `@CacheEvict` | 缓存在客户端内存；失效按 key 前缀声明式批量执行，不靠过期时间兜底 [2] |
| http 封装 + ApiError | WebClient + `ResponseBodyAdvice` + 业务异常体系 | 业务失败编码在 HTTP 200 的 `code` 里，靠错误对象字段分支，不解析文案 [2] |
| 会话版本断言 | ThreadLocal 请求上下文 + 乐观锁版本号 | JS 无线程绑定但有异步：用「代数计数 + AbortSignal」拦截旧账号晚响应 [2] |

判断：上手阶段最大的坑是「用 Java 的 mutable 思维写 React」——直接改对象字段、在渲染路径里发请求、用 useEffect 链式手动同步状态。下面四组概念专门拆这三个，再加一个列表 key。

## 四组必须重新理解的概念

### 1. 不可变性：state 里的对象是只读的

Java 直觉是「改字段 + 通知监听器」。React 的规则是放进 state 的对象一律当只读：直接改字段不触发渲染（React 不知道对象变了），还会污染过去渲染的快照，破坏调试与撤销/重做类功能；正确做法是创建替换用的副本 [19]。展开运算符是浅拷贝，改嵌套字段要「从改动处向上逐层复制」[19]。

```tsx
// Java 直觉：直接改
draft.tags.push("短剧");        // 不触发渲染
setDraft(draft);                 // 引用没变，白改

// React：换新对象
setDraft({ ...draft, tags: [...draft.tags, "短剧"] });
```

### 2. 渲染模型：state 是快照，事件是批处理的

每次渲染，props、事件处理函数、局部变量都是用「当时那份 state」算出来的快照；set 之后变的是下一次渲染，不是当前变量 [17]。所以同一事件里连写三次 `setNumber(number + 1)` 只加 1（三次用的是同一快照 0）；要连加必须用 updater 函数 `setNumber(n => n + 1)`，React 排队依次执行 [18]。React 会等事件处理函数全部跑完才更新 UI（批处理），跨多次点击不合并 [18]。给 `setTimeout` 里读 state 会读到点击那一刻的快照 [17]——这不是 bug，是模型本身。

### 3. 闭包与 effect：每次渲染有自己的函数实例

JS 闭包是「函数与其词法环境的打包」：函数记住创建时的外部变量 [23]。React 组件每次渲染都重新执行函数体，因此每次渲染的事件处理、effect 都是**那一次渲染**的新函数实例，捕获当次的 props 和 state [21]。推论：

- effect 的依赖数组用 `Object.is` 逐项比较，变了就先跑上一次的 cleanup、再跑新的 setup；cleanup 在组件卸载时也会跑最后一次 [21]；
- 依赖数组不能「凭感觉选」：少写了 effect 里用到的值，lint 会报错 [21]；
- 开发模式 StrictMode 会挂载 → 卸载 → 再挂载一次，故意暴露缺 cleanup 的 effect；正确的问题不是「怎么只跑一次」，而是「怎么让 effect 在重挂载后依然正确」[21]。

墨水台的对应物：AI 续写的 SSE 流必须放在「依赖 draftId」的 effect 里并在 cleanup 关流——切草稿时旧流的闭包还捕获着旧 draftId，不关就会往新编辑器里写旧草稿的增量（完整写法见 data-fetching-and-api.md）。

### 4. 什么时候才需要 effect

判断句：effect 是「渲染本身引起的副作用」的逃生舱，用于和外部系统（浏览器 API、第三方组件、网络订阅）保持同步；能渲染期算出来的不要用 effect 存，用户事件触发的不要挪进 effect [22]。衍生数据直接在渲染期算（`const fullName = a + " " + b`），昂贵计算用 `useMemo`，重置整棵子树用 `key` [22]。在 effect 里发请求是允许的（订阅外部数据属于同步），但必须带 cleanup 防 race [22]——墨水台把请求交给 TanStack Query，就是为了不手写这段。

### 5. 列表 key：身份要跨渲染稳定

`map` 渲染的 JSX 必须带 key：兄弟间唯一、跨渲染稳定、不要渲染时现场生成（`Math.random()` 会让每次渲染都重建全部子项并丢输入）；数据库 id 天然适合。数组下标作 key 在「会重排、插入、删除」的列表上会出难查的错（状态串行、输入丢失）；只有永不重排的静态列表可以用 [20]。

## 阶段 1：入门（约 1-2 周）

目标：能读懂一个页面组件并安全地做小改动。

读（按序）：

1. [React 19 发布公告](https://react.dev/blog/2024/12/05/react-19) — Actions、use API、ref 作为 prop [3]
2. [Ant Design 介绍（v6.x）](https://ant.design/docs/react/introduce) — 国内业务项目最常遇到的组件库 [4]
3. [Vite Getting Started](https://vite.dev/guide/) — dev server、CLI 与 HMR 基础 [5]
4. [Tailwind CSS v4 安装与 Vite 集成](https://tailwindcss.com/docs/installation) — 原子化 CSS 的接线方式 [6]
5. [Thinking in React](https://react.dev/learn/thinking-in-react) — 从设计稿到组件树的五步法 [16]

练习（墨水台）：

- 练习 1：拿墨水台的线框描述（左栏 / 编辑区 / AI 面板），按五步法走一遍：拆组件 → 纯 props 的静态版 → 找最小 state（哪几个值真的会变且不能算出来）→ 决定 state 放哪 → 加反向回调 [16]。
- 练习 2：复现快照现象——一个按钮连写三次 `setNumber(number + 1)`，界面只 +1；改成 `setNumber(n => n + 1)` 变 +3 [17][18]。
- 练习 3：草稿标题列表用 `map` + key 渲染；再做一个「置顶」按钮观察 key 稳定的意义 [20]。

自测题：

- 组件每次渲染函数体都会重新执行，这意味着函数体里不该放什么？昂贵的计算该怎么办？
- 父组件传下来一个列表，子组件想排序后展示：能改 props 吗？正确做法是什么？
- dev 模式下热更新没有刷新整页，组件里的 state 会保留吗？为什么？

通过标准：不看资料能说出「组件函数体每次渲染都重新执行，所以函数体里不放昂贵计算和请求」；子组件要改数据时能写出「回调上抛」而不是改 props；练习 2 能解释为什么三次只加了一次。

## 阶段 2：状态与服务端数据（约 1-2 周）

目标：能正确回答「这段状态放哪」，这是前端 code review 里最高频的争论点。

读（按序）：

6. [Zustand 文档首页](https://zustand.docs.pmnd.rs/) — create / store 基础 [7]
7. [Zustand persist middleware](https://zustand.docs.pmnd.rs/reference/middlewares/persist) — name / storage / partialize / merge / rehydrate [8]
8. [TanStack Query Overview](https://tanstack.com/query/latest/docs/framework/react/overview) — 为什么服务端状态不该手动缓存 [9]
9. [TanStack Query — Query Invalidation](https://tanstack.com/query/latest/docs/framework/react/guides/query-invalidation) — 前缀匹配 / exact / predicate 失效 [10]

对照案例仓库：`web/src/stores/`（20+ 个 store、13 个持久化）、`web/src/lib/query-client.ts`（全局保守配置）、`web/src/lib/team-query-keys.ts`（key 工厂）[2]。

练习（墨水台）：

- 练习 4：AI 面板偏好（默认模型、语气）进 Zustand + persist，`partialize` 只存数据字段，merge 里校验坏值回退 [7][8]；故意往 localStorage 写一条坏 JSON 再刷新，验证不崩。
- 练习 5：草稿列表接 TanStack Query——key 用 `["drafts", userId, "list", folder]` 工厂，体验改 folder 自动重取；删除一条后 `invalidateQueries` 让列表与详情一起失效 [9][10]。
- 练习 6：把练习 5 的列表错误分支做出来：`retry: false` 下失败展示重试按钮，点按钮 `refetch`。

自测题：

- 接口返回的列表和用户的界面筛选条件，分别放哪？为什么列表不该拷贝进 Zustand？
- `staleTime` 和缓存保留时间是两回事，区别是什么？`retry: false` 意味着谁来负责重试？
- 为什么 open-ai-canvas 的 query key 不带 userId 也不串号？（提示：传输层会话断言，见 state-management.md）

通过标准：能回答自测题的前两问，并说清「key 里带 userId」与「传输层会话断言」是二选一的隔离方案（深入见 state-management.md）。

## 阶段 3：路由与工程化（约 1-2 周）

目标：看懂路由组织、构建产物和测试，能独立交付一个页面。

读（按序）：

10. [React Router Data Mode（自定义框架方式）](https://reactrouter.com/start/data/custom) — `createBrowserRouter` / `RouterProvider` / `lazy`，对照案例仓库 `web/src/router.tsx` [11]
11. [Vite Building for Production](https://vite.dev/guide/build) — rolldownOptions 与代码分割，对照 `web/vite.config.ts:47-88` [12]
12. [Ant Design 定制主题](https://ant.design/docs/react/customize-theme) — ConfigProvider、token、cssVar，对照 `web/src/lib/app-theme.ts` [13]
13. [Bun test runner](https://bun.com/docs/cli/test) — Jest 兼容 API 与 DOM 测试，对照 `web/test/` [14]
14. [TanStack Virtual Overview](https://tanstack.com/virtual/latest/docs/framework/react/overview) — headless 虚拟列表，对照 `web/src/pages/projects/studio/episode-rail.tsx:115` [15]

练习（墨水台）：

- 练习 7：把素材库页 `lazy` 化——`React.lazy` 声明在模块顶层（文档明确警告：写在组件体内会让每次渲染重置状态），配 Suspense fallback；构建后确认它单独成 chunk [25][12]。
- 练习 8：给「登录 → 打开草稿」写一条 Playwright 冒烟，用 `getByRole` 定位（写法见 testing-and-verification.md）。
- 练习 9：把练习 4 的偏好开关写一条组件测试，断言点击后 `aria-pressed` 翻转。

自测题：

- `lazy(() => import(...))` 写在模块顶层和写在函数体内，生产构建产物有什么区别？（案例仓库 DEV-only 路由的注释给了答案）
- `tsc --noEmit` 放在 build 第一步防住了什么？它防不住什么？
- 一个上千行的列表不加虚拟化会发生什么？TanStack Virtual 为什么自己「不渲染 DOM」也算渲染方案？

通过标准：能回答 `lazy` 顶层与组件体内的产物差异；能说清 `tsc --noEmit` 防合同破坏、防不了运行时行为；编辑器大 JSON 知道去 IndexedDB（边界见 state-management.md）。

## 常见误区对照表

| Java 直觉 | React 现实 | 症状 | 修法 |
| --- | --- | --- | --- |
| 改对象字段即生效 | state 对象只读，要换副本 [19] | 界面不动、撤销栈坏 | spread / 逐层复制 + setter |
| set 之后立刻能读到新值 | set 只影响下一次渲染 [17] | 连加只加一次、定时器读旧值 | updater 函数 [18]；或重构数据流 |
| 用 effect 响应 props 算衍生值 | 渲染期直接算 [22] | 多余渲染、effect 循环 | 删 effect，渲染期派生 / `useMemo` |
| effect 不用清理 | cleanup 在重跑前与卸载时执行 [21] | SSE 流叠加、订阅泄漏 | return cleanup，StrictMode 下自测双挂载 |
| 列表 key 用下标 | key 要跨渲染稳定 [20] | 重排/删除时输入串行 | 业务 id 作 key |
| 手动同步接口数据到全局变量 | 服务端状态归 Query | 两份真相、刷新丢失 | `invalidateQueries` 驱动（见 state-management.md） |
| 在渲染路径发请求 | 副作用与渲染分离 [22] | 重复请求、竞态覆盖 | TanStack Query 或 effect + cleanup [22] |
| 测试靠点一遍 | 分层测试 + 闸门 | 回归不可知 | 见 testing-and-verification.md |

## 学习方法

判断：三条建议——(1) 用 AI coding 工具时让它解释「为什么」而不是只要代码，把上面的自测题喂给工具核对理解；(2) 每读一篇文档立刻在案例仓库找对应真实用法（上文给了文件位置），比刷教程快；(3) 不要从 TypeScript 高级类型开始，strict 模式下写两周自然就会读泛型。TypeScript 手册本身几小时能读完，目标是「读懂常见语法、预测类型行为」，它对 Java/C# 背景的读者有专门的入门路径 [24]；React 侧的阅读主线就是 react.dev 的 Learn 系列（上文 [16]-[22] 已按依赖顺序嵌入各阶段）。闭包、事件循环这类语言层概念以 MDN 为准 [23]；前端怎么测、怎么验证改动，交给 testing-and-verification.md。

## 来源

- [1] [exp] 上述阅读清单的官方文档 URL 均经 WebFetch / HTTP 状态码核实为 200：前 13 个为调研当日记录（本文件撰稿时未重新请求），[16] Thinking in React 为本次扩写时核实。
- [2] [oss] ddcat-ai/open-ai-canvas（MIT），`web/` 目录，commit `037b58332f972d37f3d37f5ac29c629d664079d4`；文中 `web/src/...:行号` 均指该 commit 的文件位置。
- [3] [doc] React 19 发布公告：https://react.dev/blog/2024/12/05/react-19
- [4] [doc] Ant Design 介绍：https://ant.design/docs/react/introduce
- [5] [doc] Vite Getting Started：https://vite.dev/guide/
- [6] [doc] Tailwind CSS v4 安装：https://tailwindcss.com/docs/installation
- [7] [doc] Zustand 文档首页：https://zustand.docs.pmnd.rs/
- [8] [doc] Zustand persist middleware：https://zustand.docs.pmnd.rs/reference/middlewares/persist
- [9] [doc] TanStack Query Overview：https://tanstack.com/query/latest/docs/framework/react/overview
- [10] [doc] TanStack Query — Query Invalidation：https://tanstack.com/query/latest/docs/framework/react/guides/query-invalidation
- [11] [doc] React Router Data Mode：https://reactrouter.com/start/data/custom
- [12] [doc] Vite Building for Production：https://vite.dev/guide/build
- [13] [doc] Ant Design 定制主题：https://ant.design/docs/react/customize-theme
- [14] [doc] Bun test runner：https://bun.com/docs/cli/test
- [15] [doc] TanStack Virtual Overview：https://tanstack.com/virtual/latest/docs/framework/react/overview
- [16] [doc] React — Thinking in React（拆组件 → 静态版 → 最小 state → state 放哪 → 反向数据流五步）：https://react.dev/learn/thinking-in-react —— 支撑阶段 1 练习 1 与「先静态后交互」。
- [17] [doc] React — State as a Snapshot（set 只影响下一次渲染、快照语义、setTimeout 读旧值）：https://react.dev/learn/state-as-a-snapshot —— 支撑概念 2 与练习 2。
- [18] [doc] React — Queueing a Series of State Updates（批处理、updater 函数排队执行）：https://react.dev/learn/queueing-a-series-of-state-updates —— 支撑「连加必须 updater 函数」。
- [19] [doc] React — Updating Objects in State（state 对象只读、浅拷贝、嵌套逐层复制、快照污染）：https://react.dev/learn/updating-objects-in-state —— 支撑概念 1。
- [20] [doc] React — Rendering Lists（key 规则、下标反例、不渲染时生成 key）：https://react.dev/learn/rendering-lists —— 支撑概念 5 与练习 3。
- [21] [doc] React — Synchronizing with Effects（依赖数组 Object.is、cleanup 时机、StrictMode 双挂载、闭包捕获）：https://react.dev/learn/synchronizing-with-effects —— 支撑概念 3。
- [22] [doc] React — You Might Not Need an Effect（衍生值渲染期算、事件归 handler、effect 只用于外部系统、fetch 带 cleanup）：https://react.dev/learn/you-might-not-need-an-effect —— 支撑概念 4 与误区表。
- [23] [doc] MDN — Closures（函数与词法环境的打包、每次创建函数即创建闭包）：https://developer.mozilla.org/en-US/docs/Web/JavaScript/Closures —— 支撑概念 3 的闭包定义。
- [24] [doc] TypeScript — The Handbook（静态类型检查器定位、阅读目标、Java/C# Programmer 专门入门）：https://www.typescriptlang.org/docs/handbook/intro.html —— 支撑学习方法第 3 条与 TS 路线。
- [25] [doc] React — lazy（首次渲染才加载、Promise 结果缓存、须 default 导出、必须在模块顶层声明否则重置状态）：https://react.dev/reference/react/lazy —— 支撑练习 7 的写法约束。
