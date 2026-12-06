# 前端工程化选型地图

> 解决什么问题：从 Java 后端转 AI-Builder，前端工具链的选型多到无从下手——构建、lint、包管理、SSR、状态、测试、a11y……这篇按「要解决什么问题 → 主流选择与取舍 → 判断标准」的固定结构给出全景图，并明确每类工具「什么时候不该用」。
>
> 何时读：新建项目搭脚手架、接手不熟悉的前端仓库、被 AI 工具生成的依赖列表看花眼时。只想写业务代码请先读 SKILL.md。
>
> 说明：事实性论断标注 `[n]`（对应文末「来源」），个人推荐以「判断：」开头。工具版本以各官方文档核对时为准，不写具体小版本号。

## 1. 模块系统：ESM 与 CommonJS

**要解决什么问题**：JS 曾有两种模块格式并存——Node 生态的 CommonJS（`require()`，可以动态拼路径）和语言标准的 ESM（`import`/`export`，语法静态）。React 组件代码现在一律写 ESM，但 Node 端、脚本和大量老依赖仍是 CJS，两种格式如何共存是构建配置的第一个问题。

**主流选择与取舍**：

| 选择 | 取舍 |
| --- | --- |
| 全 ESM（`import`/`export`） | 语法静态可分析，浏览器和构建工具都能直接处理；对只支持 CJS 的老工具需要兼容层 |
| CJS | 动态加载灵活，但静态分析困难，前端生态已不再首选 |
| TS 双格式输出 | 复杂度高，除非发布 npm 库，应用项目不必考虑 |

判断：ESM 静态的本质（import 路径是写死的声明）是整个工具链的地基——打包器的 tree-shaking、Vite 的按需转换都依赖它。Java 类比：ESM 像 Maven 显式依赖声明，CJS require 像运行时 Class.forName 反射，能静态就别动态。

**判断标准**：新项目一律 ESM；写库时再看目标运行时。TypeScript 侧用 `module`/`moduleResolution` 表达目标：文档明确建议 Node 项目用 `nodenext`（按文件扩展名和最近 `package.json` 的 `type` 字段决定 CJS/ESM），要打包的代码用 `preserve` 或 `esnext`；`bundler` 解析模式支持 `package.json` 的 `imports`/`exports` 且不要求相对路径写扩展名 [2]。

## 2. 构建与打包：Vite / esbuild / Rollup（Rolldown）

**要解决什么问题**：浏览器要的是 JS/HTML/CSS，开发者要写的是 TS、JSX、npm 依赖和上千个模块。构建层负责转换、合并、压缩和按需分割；开发期还要提供秒级热更新。

**主流选择与取舍**：

| 工具 | 定位与取舍 |
| --- | --- |
| Vite | 开发服务器 + 构建一体的默认选择。开发期按需以原生 ESM 提供源码，启动和热更新几乎不随应用规模变慢 [1] |
| esbuild | Go 实现的高速转换器，历史上负责 Vite 的依赖预打包（官方现称「快速原生工具链」）[1] |
| Rollup | 成熟打包器，历史上负责 Vite 的生产构建；Vite 正用 Rust 的 Rolldown 统一两者以消除行为差异 [1] |
| webpack | 配置面大、生态老牌；新项目已非首选（判断） |

为什么生产环境必须打包而不像开发期那样裸发 ESM？因为未打包的 ESM 会产生大量嵌套 import 的网络往返，效率低 [1]。

**判断标准**：AI-Builder 场景默认 Vite——它同时是 Vitest 和 React Router framework mode 的底座（见第 6、11 节），工具链是同一套。不该这么做：拿 webpack 配置思维去配 Vite（Vite 的约定是「约定即默认，配置是例外」）；以及为极小项目上 Monorepo 式多包构建（见第 9 节）。

## 3. TypeScript 配置与严格度

**要解决什么问题**：TS 的类型检查强度由 tsconfig 决定，而 tsconfig 文件在一个目录存在即宣告项目根与编译选项 [2]。严格度开少了等于没有类型系统，开多了迁移期成本高——这是后端工程师最容易低估的开关。

**主流选择与取舍**：

| 配置 | 作用与取舍 |
| --- | --- |
| `strict: true` | 一键开启整个严格族：`noImplicitAny`、`strictNullChecks`、`strictFunctionTypes`、`strictBindCallApply`、`strictPropertyInitialization`、`noImplicitThis`、`useUnknownInCatchVariables`、`alwaysStrict` 等 [2] |
| 严格族之外的高级开关 | `noUncheckedIndexedAccess`（索引访问加 `undefined`，TS 4.1 起）、`exactOptionalPropertyTypes`、`noImplicitOverride` 等——不在 `strict` 内，需单独开启 [2] |
| `module` / `moduleResolution` | 决定 TS 怎么解析模块，见第 1 节 [2] |
| `exclude` | 只影响 `include` 的匹配结果，**不能阻止**被 import 进来的文件参与编译 [2] |

判断：`strict: true` 是新项目的起跑线，没有理由不开。Java 类比：`strictNullChecks` 相当于给 `null` 一个独立类型（近似 Kotlin），不开等于所有字段都可空——`NullPointerException` 会原样重演成运行时 `undefined` 错误。

**判断标准**：新项目 `strict: true` + `noUncheckedIndexedAccess: true`（判断：索引访问在数据密集场景太多，这个开关抓的是真实线上错误）；存量项目按文件逐步收敛而不是一次性全开。不该这么做：用 `any` 和类型断言把报警静音——那只是把编译错误变成运行时错误。

## 4. 包管理与锁文件

**要解决什么问题**：依赖解析、可复现安装、多包仓库（monorepo）内的互相引用。npm/Yarn/pnpm 三选一要考虑磁盘占用、安装速度和「幽灵依赖」治理。

**主流选择与取舍**：

| 工具 | 取舍 |
| --- | --- |
| pnpm | 内容寻址存储 + 硬链接，100 个项目共享一份包文件；`node_modules` 用符号链接只暴露直接依赖 [19] |
| npm / Yarn classic | hoist 所有包到顶层 node_modules，源码能 import 没声明过的依赖（幽灵依赖）[19] |
| workspace 协议 | monorepo 内用 `"foo": "workspace:*"` 强制解析本地包，发布时自动替换成真实 semver 范围 [18] |

pnpm 的严格布局默认阻止「没写进 package.json 的包被 import」——这正是幽灵依赖问题；对不兼容符号链接的工具提供了 `nodeLinker: hoisted` 退路 [19]。workspace 里各包共用根目录一份 `pnpm-lock.yaml`，可用 `pnpm --filter=<pkg> test` 按包过滤执行 [18]。

**判断标准**：一个仓库一份锁文件、锁文件必须提交（判断：等价于 Gradle/Maven 的锁定版本机制，缺了它 CI 和同事机器装出的树可能不同）。不该这么做：monorepo 里各包自带独立锁文件——装两遍、还可能版本漂移；以及把「间接依赖」直接 import（先声明再使用）。

## 5. Lint 与 Format：ESLint / Prettier / Biome

**要解决什么问题**：两类不同的事——lint 找错误和可疑模式，formatter 管排版。混在一起会导致规则无穷无尽、评审吵架。

**主流选择与取舍**：

| 工具 | 取舍 |
| --- | --- |
| ESLint（flat config） | 事实标准 linter。ESLint v9.0.0 起 `eslint.config.(js/mjs/cjs)` 的 flat config 成为默认配置格式 [4]；配置文件导出配置对象数组，含 `files`/`ignores`/`languageOptions`/`plugins`/`rules`，插件直接 import 进来、配置可组合复用 [3]；flat config 表现如同内置 `root: true`，向上层目录搜索到此为止 [4] |
| Prettier | 「有主见的格式化器」：只排版、不做代码转换，明确拒绝 import 排序这类带副作用的变换 [5] |
| Biome | 判断：Rust 实现的 lint+format 一体工具，单配置文件、`check` 一条命令，速度快、与 Prettier 输出高兼容；规则与插件生态仍比 ESLint 年轻，选它主要是为速度和省依赖 |

ESLint 报告未使用的 eslint-disable 注释默认警告（`reportUnusedDisableDirectives`）[3]；TS 配置文件需要 jiti（Node 上）或 Node ≥ 22.13 的原生类型支持 [3]。

**判断标准**：lint 和 format 分工——排版归 formatter（甚至关闭 ESLint 的风格类规则），ESLint 只管正确性与项目约定。不该这么做：在 ESLint 里堆格式规则和 Prettier 对着干；把 Prettier 当 linter 用（它不做代码转换，排序 import 这类需求不是它的目标 [5]）。AI-Builder 场景判断：把「lint clean + format 通过」写进 Agent 的完成标准，生成代码的风格噪音会显著下降。

## 6. SSR、水合与 Server Components

**要解决什么问题**：纯 SPA 首屏要等 JS 下载执行才出内容，弱网下白屏时间长、SEO 弱。服务端渲染让浏览器先拿到 HTML；但 HTML 是死的，要靠**水合**（hydration，React 把事件处理器挂到 DOM 上让静态 HTML 变可交互的过程 [9]）恢复交互能力——所以有「首屏快了、可交互还是等 JS」的取舍。

**主流选择与取舍**：

| 方案 | 定位与取舍 |
| --- | --- |
| Next.js App Router | 默认组件是 Server Component：可就近取数、持有密钥不进浏览器包、减少下发 JS、利于 FCP 与流式输出 [9]；需要交互再打 `'use client'` [9] |
| React Server Components 机制 | 服务端组件先渲染成序列化的 RSC Payload（含客户端组件占位与 props），跨界 props 必须可序列化 [9]；服务端组件不能用 state/事件、不能建 context [9] |
| React 18/19 流式 SSR | HTML 可乱序流式发送（`renderToPipeableStream` 等），配合 Suspense 与选择性水合，页面各部分就绪即水合 [10] |
| React Router framework mode | 与 Framework/Data/Declarative 三种模式并列的框架模式，`create-react-router` 脚手架，约定 `root.tsx`/`routes.ts`/路由模块，自带数据加载（loader/action）、自动代码分割与 SSR/SPA/预渲染多种渲染策略 [11] |

React 18 同时带来自动批处理（promise/setTimeout/原生事件内的更新合并渲染）和可中断的并发渲染（`startTransition` 标记非紧急更新，可被输入打断、过期渲染被丢弃）[10]。

**判断标准**：面向公网的内容页、SEO 相关页面 → SSR/RSC；登录后的内部工具、看板、画布类应用 → 纯 SPA 足够（判断：水合本身有成本——服务端画一遍、客户端再画一遍，「先出 HTML」对键盘操作为主的工具页价值有限）。不该这么做：把整个页面标成 `'use client'`——官方建议把边界下沉到真正交互的叶子组件，静态部分留在服务端 [9]；以及从服务端组件往客户端组件传整个大对象（只传用到的字段 [9]）。

## 7. 状态库全景：TanStack Query / Zustand / Jotai / Redux Toolkit

**要解决什么问题**：React 的 `useState` 只管组件内状态。真正的难点是分清两类状态：**服务器状态**（远端数据，会过期、会被别人改、需要缓存去重）和**客户端状态**（UI 状态）。用错工具是状态管理混乱的根源 [15]。

**主流选择与取舍**：

| 库 | 定位与取舍 |
| --- | --- |
| TanStack Query | 服务器状态：缓存、请求去重、后台刷新、过期跟踪、分页与内存回收，`useQuery`（queryKey + queryFn）+ QueryClientProvider [15] |
| Zustand | 极小、无 Provider、可在 React 与非 React 环境共用的单一 store，按 selector 订阅控制重渲染 [14] |
| Redux Toolkit | 官方推荐的 Redux 标准写法：`configureStore`/`createSlice`（Immer 让你能写「可变」更新代码）[13]；RTK Query 提供取数缓存，可替代手写取数逻辑 [13] |
| Jotai | 判断：原子化状态，自下而上组合小 atom，适合按依赖细粒度更新的场景；与 Zustand 同属 pmnd 系，心智模型不同 |

**判断标准**：先分类再选型——服务器数据归 TanStack Query（它解决的就是「你控制不了的远端数据」[15]）；全局客户端状态（主题、登录态 UI、跨页开关）归 Zustand 这类轻库；复杂领域规则、需要严格 action 审计的才上 Redux Toolkit（判断：多数中小应用用不到）。不该这么做：把接口返回的数据再拷贝进本地状态库——等于手写了一份劣化版缓存；以及用一个全局 store 装所有状态（回到第 6 节的边界思想，状态也该分层）。

## 8. 微前端与 Module Federation：什么时候不该用

**要解决什么问题**：多个独立团队独立交付前端碎片，拼成一个整体 [16]。微前端的核心交换是「用协调成本换部署独立」——它首先是一种组织架构，其次才是技术。

**主流选择与取舍**：

| 方案 | 取舍 |
| --- | --- |
| 运行时 JS 集成 | 容器应用调用各子应用的渲染函数，最灵活、最常见的默认选择 [16] |
| Web Components 集成 | 同上但封装成 custom element（判断：多技术栈并存时更干净，细节成本自行评估） |
| iframe | 隔离最彻底，但路由、深链、自适应都要额外处理 [16] |
| 构建期集成（npm 包） | 官方强烈不推荐——任何子项变更都要全量重发 [16] |
| webpack Module Federation | 多个独立构建在运行时互为宿主/远端：`exposes` 暴露模块、`shared` 共享依赖（按版本协商选副本）、`uniqueName` 必须全局唯一；页面级拆分后各页面可独立部署 [17] |

**代价**（Fowler 文章列得很清楚）：依赖重复导致包体膨胀，外部化共享依赖又把版本契约拉回来；环境差异让「单测通过、集成就碎」；仓库、流水线、运维复杂度全面上升；「没有免费的架构午餐」[16]。跨应用共享 domain 模型会造成重耦合，共享组件库只该放 UI 逻辑 [16]。

**判断标准**：不该用的情形——单团队单产品（部署独立的价值不存在，全是成本）；后端工程师主导的全栈小团队用 AI 工具快速交付（恰恰是反方向：要的是少边界）；页面间高度共享状态和设计系统（耦合已经存在，拆开是伪装）。判断：Module Federation 的合理入口场景是「多团队、多发布节奏、页面级边界清晰」，三者缺一都先考虑单仓分包（第 9 节）。

## 9. Monorepo：pnpm workspaces / Turborepo / Nx

**要解决什么问题**：一个产品多个包（web、组件库、工具库、BFF），要统一版本、互相引用、共享构建缓存。

**主流选择与取舍**：

| 工具 | 取舍 |
| --- | --- |
| pnpm workspaces | 根目录 `pnpm-workspace.yaml` 的 `packages` 字段声明包目录；`workspace:*` 协议链接本地包；根级共享锁文件 [18] |
| Turborepo | 基于现有 package.json 脚本加一个 `turbo.json` 描述任务流水线（build → test → lint），按依赖图跨核并行调度；Remote Cache 存储任务结果，让 CI 不重复做同样的工作；兼容 npm/yarn/pnpm，可增量接入 [20] |
| Nx | 判断：能力面更宽（项目图分析、代码生成器、插件生态），适合大型多团队；小仓库先不要上 |

**判断标准**：包 ≥ 3 且互相依赖 → pnpm workspaces 起步；构建/测试耗时开始让 CI 抓狂 → 加 Turborepo 远程缓存 [20]。不该这么做：为「目录整洁」拆包——单包能解决就不引入 workspace（判断：monorepo 的真实成本是发布协调，不是目录）。

## 10. 样式方案：CSS Modules / Tailwind / CSS-in-JS

**要解决什么问题**：CSS 全局作用域导致类名冲突与失控级联。方案光谱从「编译期生成」到「运行时生成」。

**主流选择与取舍**：

| 方案 | 取舍 |
| --- | --- |
| CSS Modules | 判断：构建期把类名哈希成局部作用域，零运行时成本；生态默认安全牌 |
| Tailwind | 判断：utility-first，编译期产出静态 CSS、无运行时；代价是类名字符串较长与原子类的记忆成本 |
| CSS-in-JS（styled-components 等） | 有运行时代价：Next.js 官方明确——依赖运行时 JS 的 CSS-in-JS 需要库适配 React 新特性（并发渲染、Server Components、流式）才能继续用 [12]；在 App Router 里要在客户端组件上挂 style registry、用 `useServerInsertedHTML` 在服务端注入样式 [12] |

**判断标准**：React Server Components 时代，运行时 CSS-in-JS 是明确的前进阻力（官方文档把 emotion 等仍列在「适配中」[12]）；判断：新项目在 CSS Modules 或 Tailwind 里选，CSS-in-JS 只在存量代码里维护，或选编译期方案。不该这么做：为了「样式也组件化」的洁癖引入运行时方案，再为 SSR 专门搭样式注册表——复杂度买了两次。

## 11. 测试工具：Vitest / Testing Library / Playwright

**要解决什么问题**：按测试金字塔（判断：大量单元/组件测试在下，少量端到端测试在上）分层验证。工具要覆盖「快、稳定、贴近真实使用」三件事，且彼此不冲突。

**主流选择与取舍**：

| 工具 | 定位与取舍 |
| --- | --- |
| Vitest | 「Vite 驱动的下一代测试框架」：默认读你现有的 `vite.config.*`，插件配置直接复用；默认 watch，`vitest run` 单次执行；官方提供 Jest 迁移指南；另有 Browser Mode 支持组件级真浏览器测试与视觉回归 [6] |
| Testing Library | 方法论工具：核心原则是「测试越贴近软件的真实使用方式，给你的信心越多」；鼓励面向 DOM 行为而非组件实例/内部实现写断言 [7] |
| Playwright | 端到端测试框架：跨 Chromium/Firefox/WebKit 三引擎与三平台运行；内置测试运行器、断言、隔离与并行化；Trace viewer、截图/视频、UI Mode 时间旅行调试与 Codegen 生成用例 [8] |

**判断标准**：单元/组件测试用 Vitest + Testing Library（按用户行为断言，重构成不烂 [7]）；关键用户路径（登录、下单、生成流程）用 Playwright 补端到端；真浏览器组件测试是 Vitest Browser Mode 的地盘 [6]。不该这么做：全部用 E2E 覆盖（慢且脆，反馈环以分钟计）；或测试断言实现细节（内部 state、私有方法）——改个内部结构测试就红，测的不是用户价值 [7]。AI-Builder 场景判断：让 Agent 写「行为级断言」而不是「快照断言」，快照测试对生成代码的回归信号最弱。

## 12. 可访问性：WCAG 2.2 与 ARIA 的正确用法

**要解决什么问题**：Web 内容要能被键盘用户和读屏器使用。这不是合规装饰——判断：AI-Builder 交付的产品若有公网用户，a11y 缺陷（焦点丢失、无 label 的输入框）就是功能 bug。

**核心事实**：WCAG 是 W3C WAI 制定的无障碍指南；WCAG 2.2 是 W3C Recommendation（2023-10-05 发布，2024-12-12 更新），成功标准分 A、AA、AAA 三级，准则围绕可感知、可操作、可理解、健壮（POUR）四原则；2.2 相对 2.1 新增 9 条成功标准，未改动既有条目（仅 4.1.1 Parsing 已过时）[21]。ARIA 是补语义的机制：**ARIA 只改变读屏器对元素的感知，不改变行为与功能**——`role="menuitem"` 会让链接被感知为菜单项而不再是链接；角色即承诺：`role="button"` 的 div 意味着你必须自己用 JS 实现按钮的全部键盘交互，ARIA 不会让浏览器自动补 [22]。官方口号是「错误的 ARIA 不如没有 ARIA」[22]。

**判断标准**：先用原生 HTML（button、input、label 自带语义与键盘行为），ARIA 只在原生表达不了时用，且加了角色就要补键盘逻辑 [22]；目标定 WCAG 2.2 AA [21]。不该这么做：给 div 加 `role="button"` 却不做 Tab 聚焦和 Enter 触发；用 `aria-label` 覆盖可见文本造成读屏内容与视觉不一致 [22]。判断：测试上优先用可访问性查询（第 11 节 Testing Library 思路）倒逼语义化。

## 13. i18n 与错误/性能监控

**要解决什么问题**：文案、日期、数字、复数规则因语言而异；线上报错发生在用户浏览器里，看不到堆栈就修不了。前者有语言内建能力，后者需要上报管道。

**i18n 基础**：`Intl` 是语言内建的 ECMAScript 国际化 API（ECMA-402），提供语言敏感的字符串比较（`Intl.Collator`）、日期时间（`Intl.DateTimeFormat`）、数字（`Intl.NumberFormat`）、复数规则（`Intl.PluralRules`）等 [23]。构造器按 BCP 47 语言标签做 locale 协商（lookup/best fit 匹配），不传 locale 则用默认，也可直接传 `navigator.languages` [23]。

**监控**：浏览器侧有通用上报管道 Reporting API——浏览器把 CSP 违规、弃用 API 使用、崩溃、干预行为等报告 POST 成 `application/reports+json` 到 `Reporting-Endpoints` 声明的端点（无对应头的类型走名为 `default` 的端点），且**不保证送达** [24]。应用级错误监控用 Sentry：自动捕获错误、未捕获异常与崩溃（注意浏览器控制台报错是沙箱内报错，SDK 收不到 [25]）；压缩代码的堆栈要在构建时上传 source maps 才能还原 [25]；性能侧用 `browserTracingIntegration()` 加 `tracesSampleRate` 开启追踪，可把一个请求从前端 span 追到后端再回来 [25]。

**判断标准**：i18n 第一步永远是用 `Intl` 处理格式化、外部化文案，日期绝不手工拼字符串 [23]；监控的起点是错误监控 + source maps，性能追踪等有流量了再开（采样率控制成本 [25]）。不该这么做：上线零监控（判断：AI 工具生成的代码更需要线上错误信号兜底）；把 Reporting API 当可靠的错误通道——它明确不保证送达，应用错误请走专门 SDK [24]。

## 快速决策表

| 场景 | 默认组合 |
| --- | --- |
| 新全栈产品 | Vite + TS `strict` + pnpm + ESLint flat config/Prettier + Vitest/Testing Library + Playwright 关键路径 |
| 公网内容页 | 上面的组合 + Next.js App Router（RSC/流式 SSR） |
| 内部工具/画布 | SPA + React Router 或 Next.js client 模式，状态用 TanStack Query + Zustand |
| 多团队大产品 | 先审视组织边界，再考虑 monorepo 与微前端（默认不用微前端） |

## 来源

1. [doc] Vite 官方文档, *Why Vite* — https://vite.dev/guide/why
2. [doc] TypeScript, *TSConfig Reference* — https://www.typescriptlang.org/tsconfig/
3. [doc] ESLint, *Configuration Files (flat config)* — https://eslint.org/docs/latest/use/configure/configuration-files
4. [doc] ESLint, *Migrate to flat config* — https://eslint.org/docs/latest/use/configure/migration-guide
5. [doc] Prettier, *Rationale* — https://prettier.io/docs/en/rationale
6. [doc] Vitest, *Getting Started / Guide* — https://vitest.dev/guide/
7. [doc] Testing Library, *Guiding Principles* — https://testing-library.com/docs/guiding-principles
8. [doc] Playwright, *Installation / Docs intro* — https://playwright.dev/docs/intro
9. [doc] Next.js, *Server and Client Components* — https://nextjs.org/docs/app/getting-started/server-and-client-components
10. [doc] React Blog, *React v18.0* — https://react.dev/blog/2022/03/29/react-v18
11. [doc] React Router, *Framework mode installation* — https://reactrouter.com/start/framework/installation
12. [doc] Next.js, *How to use CSS-in-JS libraries* — https://nextjs.org/docs/app/guides/css-in-js
13. [doc] Redux, *Redux Toolkit: Getting Started* — https://redux.js.org/toolkit/introduction/getting-started
14. [doc] Zustand 官方文档 — https://zustand.docs.pmnd.rs
15. [doc] TanStack Query, *Overview* — https://tanstack.com/query/latest/docs/framework/react/overview
16. [doc] M. Fowler, *Micro Frontends* — https://martinfowler.com/articles/micro-frontends.html
17. [doc] webpack, *Module Federation* — https://webpack.js.org/concepts/module-federation/
18. [doc] pnpm, *workspaces* — https://pnpm.io/workspaces
19. [doc] pnpm, *Motivation* — https://pnpm.io/motivation
20. [doc] Turborepo, *Docs* — https://turborepo.dev/docs
21. [doc] W3C WAI, *Web Content Accessibility Guidelines (WCAG) Overview* — https://www.w3.org/WAI/standards-guidelines/wcag/
22. [doc] W3C WAI, *ARIA Authoring Practices Guide: Read Me First* — https://www.w3.org/WAI/ARIA/apg/practices/read-me-first/
23. [doc] MDN, *Intl* — https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl
24. [doc] MDN, *Reporting API* — https://developer.mozilla.org/en-US/docs/Web/API/Reporting_API
25. [doc] Sentry, *JavaScript Platform Docs* — https://docs.sentry.io/platforms/javascript/

## 延伸阅读

- 专栏《现代React Web开发实战》（极客时间）：React 组件化、状态管理与测试金字塔的中文系统课。
- 专栏《浏览器工作原理与实践》，李兵（极客时间）：与工程化配套的浏览器底层原理。
- 文集 *Micro Frontends*（martinfowler.com，多个作者署名文章）：本篇第 8 节的主要出处，适合决策前通读。
