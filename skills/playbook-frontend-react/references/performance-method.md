# 前端性能方法论：先定指标、再测量、后优化

> 解决什么问题：把「页面慢」变成可度量的指标体系，掌握实验室与真实用户两套测量手段，按加载/渲染/脚本/React 分层做优化，并用预算与 CI 防回归。
> 何时读：立项定性能目标；页面被反馈卡顿或加载慢；做 React 应用重渲染优化；搭建前端性能 CI；或回答「前端性能怎么优化」这类面试题。

## 1. 先定指标：Core Web Vitals

三个核心指标各管一摊，阈值以第 75 百分位统计、移动端与桌面端分开看 [1]：

| 指标 | 衡量什么 | 好 | 差 |
| --- | --- | --- | --- |
| LCP（Largest Contentful Paint） | 视口内最大内容元素渲染完成的时间 [3] | ≤ 2.5s | > 4.0s |
| INP（Interaction to Next Paint） | 用户交互到下一次绘制的延迟 [2] | ≤ 200ms | > 500ms |
| CLS（Cumulative Layout Shift） | 整个生命周期内最大的一次布局偏移爆发 [4] | ≤ 0.1 | > 0.25 |

- **LCP 细节**：候选元素是 `<img>`、`<svg>` 内的 `<image>`、`<video>` 海报/首帧、CSS `url()` 背景图和含文本的块级元素；计时包含重定向与 TTFB [3]。判断：LCP 元素不一定是视觉上最重要的元素，需要自定义时用 Element Timing API 补充。
- **INP 细节**：取观测期内最差交互的延迟。一次交互由三段组成——输入延迟（事件回调开始前）、处理时长（回调执行）、呈现延迟（下一帧绘制）[2]。交互包括点击、按键、轻点，不包括悬停 [2]。
- **CLS 细节**：分数 = impact fraction（移动前后可见区域并集占视口比例）× distance fraction（移动距离/视口最大尺寸），按「间隔 <1s、窗口最长 5s」的会话窗口取最大爆发；用户输入后 500ms 内的偏移会被排除 [4]。
- **INP 与长任务的关系**：主线程一次只能跑一个任务，JavaScript 是 run-to-completion 模型——任务不跑完浏览器无法响应交互；超过 50ms 的任务即长任务，是高 INP 的直接原因 [2][7]。INP 于 2024 年取代 FID 成为稳定核心指标；实验室里没有真实用户输入，Lighthouse 测不了 INP，用 TBT（Total Blocking Time）做代理 [1]。

判断：指标先于优化。没有这组数字，「感觉变快了」既无法证也无法伪。

### 口径上的三个坑

1. **75 分位、按端分开**：阈值全部按移动端/桌面端分别在第 75 百分位上判定，均值达标不等于达标 [1]。判断：发版评估也照这个口径取数，别拿均值汇报。
2. **代理指标只是代理**：实验室测不了 INP，TBT 只是间接信号 [1]；TBT 好看但现场 INP 差，说明被测交互没有覆盖到真实用户路径。
3. **LCP 候选会变**：LCP 元素在加载过程中可能被更大的元素取代，页面首屏「看起来最大」的元素不一定是测出来的那个 [3]。判断：先从 RUM 里拿到真实 LCP 元素再谈优化，方向错了后面全白做。

## 2. 怎么测：实验室数据与真实用户数据

两套数据回答不同的问题（判断：现场数据告诉你「谁慢、慢在哪一档」，实验室数据告诉你「为什么慢、改哪行代码」）：

- **现场（field）数据**：CrUX（Chrome 用户体验报告）匿名采集真实用户数据，支撑 PageSpeed Insights 和 Search Console；这是 CWV 的官方计分口径 [1]。
- **实验室（lab）数据**：Lighthouse 在受控环境跑评分与审计清单；无法测 INP，用 TBT 代理 [1]。
- **RUM**：用官方 `web-vitals` 库在页面里测量并上报——`onLCP()`、`onCLS()` 等一行注册回调即可，它还自动处理后台标签页、bfcache、iframe 等口径差异 [1][3]。判断：RUM 数据应该带上页面模板、设备和网络分段字段，否则聚合数字无法归因。
- **React DevTools Profiler / `<Profiler>`**：`<Profiler id="..." onRender={...}>` 测量子树每次提交的 `actualDuration`（实际渲染耗时，反映 memo 化效果）与 `baseDuration`（无优化时全子树渲染的最坏估计），两者对比能判断记忆化是否生效；profiling 有开销，生产测量需要专用 profiling 构建，交互式分析用 React Developer Tools 的 Profiler 标签页 [10]。
- **Chrome Performance 面板**：录制后按帧检查主线程活动和丢帧，官方渲染性能指南用它定位动画 jank [6]。判断：分析脚本耗时时重点看 Main 线程火焰图里超过 50ms 的任务块及其调用栈。

诊断顺序（判断）：先 RUM/CrUX 定位「哪类页面、哪个指标差」，再进实验室复现，最后用 Performance 面板或 React Profiler 下钻到具体函数。官方 INP 指南也是这个顺序 [2]。

### 一次性能排查的标准动作（判断）

1. 从 CrUX/PSI 或自有 RUM 拉出分页面模板的三指标分布，圈定最差的模板和最差的指标 [1]。
2. 在受控环境（限速、低端设备模拟）用 Lighthouse 复现，拿到审计清单做候选线索 [1]。
3. 打开 Performance 面板录制关键路径：找长任务、强制同步布局和丢帧区间 [6]。
4. 指标指向交互时，用 React Profiler 对嫌疑子树包一层，对比 `actualDuration` 与 `baseDuration` 判断是「渲染贵」还是「渲染次数多」[10]。
5. 修改后同一环境重跑实验室数据确认，再观察下一个发布周期的现场数据收敛 [2]。
6. 把结论沉淀成预算与门禁（见第 4 节），防止同一个问题回潮。

## 3. 优化手段分级

先对症状归层，再选手段（判断）：

| 症状 | 优先怀疑的层 | 第一工具 |
| --- | --- | --- |
| 首屏白屏久 / LCP > 2.5s | 加载（关键渲染路径） | LCP 四段拆解 [5] |
| 点击后没反应 / INP > 200ms | 脚本（长任务）+ React 重渲染 | Performance 面板 + React Profiler [2][10] |
| 内容跳动 / CLS > 0.1 | 加载（资源尺寸）+ 渲染（动画属性） | CLS 原因清单 [4] |
| 滚动掉帧 | 渲染（layout 触发） | Performance 面板逐帧检查 [6] |
| 页面越用越卡 | 脚本（内存泄漏，判断） | Performance 面板内存录制 |

### 3.1 加载：关键渲染路径

### 3.1 加载：关键渲染路径

官方 LCP 拆解把一次加载分成四段并给出理想占比：TTFB 约 40%、资源加载延迟 <10%、资源加载时长约 40%、元素渲染延迟 <10%——四个段都要治，只压一段可能只是把时间「转移」到另一段 [5]：

- **让 LCP 资源可被发现**：直接写在初始 HTML 里让 preload scanner 找到；CSS 背景图或 JS 注入的图片用 `<link rel="preload" fetchpriority="high">` 预加载；原文警告「永远不要懒加载 LCP 图片」（`loading="lazy"` 会引入延迟）[5]。
- **资源优先级**：关键图片 `fetchpriority="high"`；关键资源与 HTML 同源以复用连接 [5]。
- **字体**：用 `font-display` 避免渲染被字体请求阻塞 [5]。
- **图片**：压缩、现代格式（AVIF/WebP）、合适尺寸、CDN [5]。
- **渲染阻塞**：减少或内联阻塞渲染的 CSS、避免 `<head>` 里的同步脚本、考虑 SSR/预渲染 [5]。
- **降低 TTFB**：减少重定向链、避免带分析参数的 URL 打穿 CDN 缓存 [5]。
- **代码分割**：`React.lazy(() => import(...))` 把组件代码推迟到首次渲染加载，必须配 `<Suspense>`；注意 lazy 组件要在模块顶层声明，写在组件体内会因每次重渲染创建新组件类型而重置状态 [11]。

### 3.2 渲染：布局、绘制与合成

渲染流水线是 JavaScript → Style → Layout → Paint → Composite，成本递减 [6]：

- 改几何属性（宽度、top/left）触发全流水线，且一个元素的尺寸会级联影响其他元素，Layout 最贵 [6]。
- 只改 paint 属性（`color`、`box-shadow`）跳过 Layout；改 `transform` 和 `opacity` 直接进 Composite，是动画的最佳路径 [6]。
- 每帧预算约 10ms（60Hz 下 16.66ms 扣除浏览器自身开销），超了就掉帧 [6]。
- 布局抖动（layout thrashing）：循环里交错「读布局、写样式」会反复强制 Layout；对策是把读和写分批批量做 [6]。

改哪个属性走哪条路，动手前先对表（判断，分层依据来自 [6]）：

| 想做的事 | 属性/手段 | 触发流水线 |
| --- | --- | --- |
| 移动、缩放元素 | `transform: translate()/scale()` | 只到 Composite |
| 淡入淡出 | `opacity` | 只到 Composite |
| 换颜色、阴影 | `color`、`background`、`box-shadow` | Layout + Paint |
| 改宽高、位置、字号 | `width`、`top/left`、`font-size` | 全流水线 |
| 显隐大量内容 | `content-visibility` 懒渲染 | 视口外免渲染 [2] |

判断：还有两个高频关联问题——scroll 事件回调里同步读布局（`offsetHeight` 等）是 layout thrashing 的最大来源，改用 IntersectionObserver 或先攒批再读；`will-change` 提升图层是把双刃剑，图层过多反而增加合成与内存开销，只在确认卡顿的元素上用。

- 判断：动画和滚动一律走 `transform`/`opacity`；CLS 优化同理——用 `scale()`/`translate()` 代替改布局属性 [4]。

### 3.3 脚本：包体积与执行耗时

- **长任务治理**：超过 50ms 即长任务，超出部分叫「阻塞期」[7]。让出主线程的手段按推荐度排：`scheduler.yield()`（返回 Promise，续段带优先级、不被第三方脚本插队；Chrome/Edge 129+、Firefox 142+，Safari 需回退到 `setTimeout 0`）> 手动 `setTimeout(fn, 0)`（嵌套 5 层后浏览器强制每次至少 5ms 延迟，且任务排到队尾）> Web Workers（能脱离 DOM 的计算）[7]。文档明确不再推荐 `isInputPending()`（可能在用户已交互时误报 false）[7]。
- **批量让出模式**：scheduler.yield 有开销，任务太碎得不偿失；按约 50ms 截止时间攒批，到点再让出 [7]。
- **包体积**（判断）：体积决定下载与解析时长，用 bundle 分析工具找「进了包但很少执行」的依赖，先删再拆，最后才压缩。动手顺序：淘汰没用的依赖 → 把低频路由/组件转 `React.lazy` 动态导入 [11] → 检查 tree-shaking 是否被副作用写法破坏 → 换轻量替代实现。每一步用 bundle diff 工具量化收益，避免「感觉变小了」。

### 3.5 优化验收的最小闭环（判断）

1. 优化前后同一环境跑 Lighthouse，记录目标指标与分数变化 [1]。
2. 用 React Profiler 或 Performance 面板录制同一交互，对比长任务数量与总阻塞时长 [6][10]。
3. 发布后跟踪一个周期的 RUM 分位数，确认现场数据同向变化 [1]。
4. 变化显著且方向正确的，沉淀为预算与 CI 门禁（见第 4 节）；不显著的，回滚并记录排除项。

### 3.4 React 特有问题

- **重渲染的三个来源**：父组件重渲染、自身 state 变化、context 变化——即便组件被 memo 包住，后两者照样触发重渲染 [9]。
- **状态位置优先于 memo**：官方给出的减少 memo 需求的原则是——状态放局部、把 JSX 作为 children 传递、保持渲染纯净、避免 Effect 链式更新；能下沉的状态就别放在会频繁变化的父组件里 [9]。
- **memo 的正确用法**：仅当组件「经常以完全相同的 props 重渲染且渲染逻辑昂贵」时才有价值；文档原话是「只能把 memo 当作性能优化——代码没有它就不能工作时，先找到并修复根本问题，然后再加 memo」[9]。默认浅比较用 `Object.is`，所以渲染时新建的对象/数组/函数 props 会让 memo 失效，需要 `useMemo`/`useCallback` 配合；自定义比较函数必须比较包括函数在内的每个 prop，否则闭包旧值产生难查的 bug，深比较本身又可能非常慢 [9]。
- **传递最小 props**：能传 `name` 就别传整个对象，能传派生布尔值就别传对象本身 [9]。
- **测量**：用 React Profiler 的 `actualDuration`/`baseDuration` 验证优化是否生效 [10]。
- **长列表**（判断）：视口外内容用虚拟化（只渲染可见行）解决 DOM 数量问题；配合 CSS `content-visibility` 懒渲染视口外元素是官方 INP 指南提到的补充手段 [2]。

判断：React 交互卡顿的排查顺序基本固定——先用 Profiler 确认「渲染次数多」还是「单次渲染贵」：

1. 次数多：找每次输入都重渲染整棵树的状态放太高的组件，把状态下沉（memo 文档点名的第一原则）[9]；列表项用 `key` 稳定身份，避免整表重建（判断）。
2. 单次贵：子树里找昂贵计算，用 `useMemo` 缓存；渲染节点数实在降不下来再上虚拟化（判断）。
3. 拆任务：优化后仍超预算的长任务，用 `scheduler.yield()` 让出主线程保住输入响应 [7]。
4. 都无效：考虑 React Compiler（memo 文档提到启用后等价于自动 memo，可移除手动 memo）[9]，或把大块 UI 拆成独立路由级代码分割 [11]。

## 4. 防回归：性能预算与 Lighthouse CI

性能不会自动保持。Web.dev 的预算框架分三类指标 [8]：

1. **数量型**：图片最大尺寸、字体数量、脚本体积、第三方请求总数；适合开发早期，设计师也能理解 [8]。
2. **里程碑时间型**：用户中心的 FCP、TTI 等，用浏览器 API 或 Lighthouse 采集 [8]。
3. **规则型**：Lighthouse/WebPageTest 的最佳实践评分 [8]。

基准怎么定（判断 + 文档参考值）：预算按页面类型分别设（产品页 JS 上限、首页可交互时间、博客 Lighthouse 分数各自不同）；没有竞品数据时文档给的默认参考是 TTI < 5s、关键路径压缩后资源 < 170KB[8]。

落进 CI：Lighthouse CI 和 bundlesize 是文档点名的开源工具，超阈值时可选「优化现有资源、移除现有功能或拒绝新增」[8]。判断：脚本体积门禁对「新增依赖」最有效（PR 里 bundle diff 超 10KB 就拦），时间类指标受环境噪声影响，更适合在稳定的预发环境跑、按周看趋势而不是逐 PR 卡分。

一份可抄的预算模板（判断，数值按自家基线调整）：

| 预算项 | 类型 | 示例阈值 | 执行点 |
| --- | --- | --- | --- |
| 单页 JS（压缩后） | 数量型 | ≤ 200KB，新增 diff ≤ 10KB | CI bundle diff |
| 首屏图片总量 | 数量型 | ≤ 500KB，LCP 图带 fetchpriority | CI + 代码评审 |
| LCP（移动端 p75） | 里程碑型 | ≤ 2.5s [1] | RUM 周报 + 发布后观察 |
| INP（移动端 p75） | 里程碑型 | ≤ 200ms [1] | RUM 周报 |
| Lighthouse 性能分 | 规则型 | 预发 ≥ 85 | Lighthouse CI 定时任务 [8] |

## 5. 常见误区

- **过早优化**（判断）：先测后改——预算先行（第 4 节），用数据决定动哪一层；没有测量就按经验清单全量优化，通常一半努力是在不慢的地方打转。反例是预算本身：好的性能很少是「附带效果」，必须显式定目标 [8]。
- **只看实验室分数**：CWV 官方口径是 CrUX 现场数据第 75 百分位，Lighthouse 分数只是代理；实验室无法测 INP（无真实输入），TBT 只是间接信号 [1]。判断：实验室分数 90 分而现场数据差的页面，差异通常在低端设备、真实网络和缓存状态上——优化方向要从现场数据来。
- **用 memo 掩盖状态设计问题**：文档的顺序是先修根本问题再加 memo [9]；到处包 memo 加 useCallback 的页面，真正的病灶往往是状态放得太高或 props 传得太肥。
- **优化只是转移时间**：LCP 四段中只优化一段，时间常常转移到另一段，四个子部分都要治理 [5]。
- **把函数拆小等于拆任务**：文档专门澄清——`saveSettings()` 调五个子函数仍是一个长任务，拆任务要显式让出主线程 [7]。
- **只在办公室网络验收**（判断）：现场数据的差档往往来自移动网络与低端安卓机；开发机千兆 Wi-Fi 加桌面 CPU 是全场最好的设备组合，实验室复现要主动限速降配。
- **优化首屏不管后续路径**（判断）：CWV 只盯首屏三项，SPA 的路由切换、列表翻页、弹窗打开同样吃主线程；把「交互到下一帧」的验收标准延伸到关键路径的每一步，不只盯首页。
- **只加缓存不加失效**（判断）：前端缓存（HTTP 缓存、状态缓存）没有失效策略就是把 bug 延期；缓存策略要与数据新鲜度需求一起评审。

### 什么时候不该死磕 CWV（判断）

- 内部工具、后台系统没有转化漏斗，LCP 达标即可，把预算花在 INP（高频交互的跟手度）上更划算。
- 页面首屏由第三方广告或嵌入式组件主导时，CLS/LCP 的大头不在自家代码里；先推动第三方按约定尺寸占位加载，否则自家优化收益被掩盖。
- 长停留的 WebGL/编辑器类应用，加载指标天然偏离常规阈值，应自建「打开工程耗时 + 首次交互延迟」的业务指标，CWV 只作参照。
- 数据已达标且无业务诉求时，停止投入（同「过早优化」一节的逻辑）：指标是手段不是 KPI。

## 常见问题速查（判断为主）

- LCP 差先查什么？→ 按四段占比拆：TTFB、发现延迟、加载时长、渲染延迟，从占比最大的段下手 [5]。
- INP 差先查什么？→ Performance 面板找长任务与强制同步布局，交互回调瘦身 + scheduler.yield [2][7]。
- CLS 差先查什么？→ 无尺寸的图片/广告/动态插入内容，先占位再加载 [4]。
- React 页面输入卡顿？→ Profiler 找 `baseDuration` 大且频繁重渲染的子树，先下沉状态再 memo [10][9]。
- 预算定多少？→ 按页面类型与竞品实测，无数据用 TTI < 5s、关键路径 < 170KB 起点 [8]。
- 优化后实验室变好、现场没变？→ 检查样本构成：低端设备占比、真实 LCP 元素是否与实验室一致、缓存命中的用户是否被计入对照 [1][3]。
- 新页面要先做什么？→ 先定预算和指标口径，再写第一行业务代码；事后补预算必然引发功能与性能的拉锯（判断）。
- memo、useMemo、useCallback 全加会不会更快？→ 不一定：记忆化本身有比较与缓存成本，官方口径是仅在高频同 props 重渲染且渲染昂贵的组件上使用 [9]。
- 代码分割是不是越细越好？→ 不是：过度拆分产生大量小请求与瀑布式加载，先按路由边界拆，再按交互时机（弹窗、抽屉）拆（判断，机制见 [11]）。
- 长任务拆到多小合适？→ 文档给的实践是按约 50ms 截止时间攒批再让出，任务太碎会让出开销本身变得可见 [7]。
- 升级框架版本算优化吗？→ 算工程演进不算性能优化：没有前后同口径测量就不能承诺收益，按预算流程单独立项（判断）。

## 来源

- [1] [doc] web.dev《Core Web Vitals》：三指标定义与阈值、第 75 百分位与分端统计、CrUX/PSI/Lighthouse 分工、Lighthouse 测不了 INP 需 TBT 代理、INP 2024 年取代 FID、web-vitals JS 库。https://web.dev/articles/vitals
- [2] [doc] web.dev《Optimize INP》：交互三段（输入延迟/处理时长/呈现延迟）、200ms 阈值、交互不含悬停、长任务与主线程阻塞、RUM 优先的诊断流程、content-visibility。https://web.dev/articles/optimize-inp
- [3] [doc] web.dev《LCP》：最大内容元素定义与候选元素清单、计时含重定向与 TTFB、2.5s/4.0s 阈值、onLCP() 与口径差异处理。https://web.dev/articles/lcp
- [4] [doc] web.dev《CLS》：impact fraction × distance fraction 计分、会话窗口规则、hadRecentInput 排除、无尺寸媒体与字体等常见原因、transform 优化。https://web.dev/articles/cls
- [5] [doc] web.dev《Optimize LCP》：四段拆解与理想占比（TTFB 40%/加载延迟 <10%/加载时长 40%/渲染延迟 <10%）、preload + fetchpriority、禁止懒加载 LCP 图、font-display、SSR、TTFB 手段、「只优化一段会转移时间」。https://web.dev/articles/optimize-lcp
- [6] [doc] web.dev《Rendering Performance》：JS→Style→Layout→Paint→Composite 流水线、Layout 级联最贵、paint-only 属性、transform/opacity 直达合成、每帧约 10ms 预算、读写分批避免 layout thrashing、Performance 面板逐帧检查。https://web.dev/articles/rendering-performance
- [7] [doc] web.dev《Optimize Long Tasks》：长任务 50ms 定义与阻塞期、run-to-completion、scheduler.yield 优先级与兼容性回退、setTimeout 嵌套 5ms 钳制与队尾排队、isInputPending 不再推荐、Workers、50ms 批量让出模式、「拆小函数不等于拆任务」。https://web.dev/articles/optimize-long-tasks
- [8] [doc] web.dev《Performance Budgets 101》：数量/里程碑/规则三类预算、TTI < 5s 与关键路径 170KB 参考值、按页面类型设预算、Lighthouse CI 与 bundlesize、「好的性能很少是附带效果」。https://web.dev/articles/performance-budgets-101
- [9] [doc] React 官方文档 memo API：Object.is 浅比较、自身 state/context 变化仍重渲染、「memo 只是性能优化不是保证」、仅同 props 高频重渲染且渲染昂贵时使用、自定义比较须比较全部 props、状态下沉/children/最小 props 等减少 memo 需求的原则、React Compiler 的影响。https://react.dev/reference/react/memo
- [10] [doc] React 官方文档 `<Profiler>`：onRender 回调参数、actualDuration 与 baseDuration 的对比用法、生产需 profiling 构建、交互式分析用 React Developer Tools 的 Profiler 标签页。https://react.dev/reference/react/Profiler
- [11] [doc] React 官方文档 lazy API：动态 import 与 Suspense 搭配、模块顶层声明的状态重置陷阱。https://react.dev/reference/react/lazy

## 延伸阅读

- 《High Performance Browser Networking》Ilya Grigorik
- web.dev「Learn Performance」课程
- React 官方文档「You Might Not Need an Effect」等 state 系列章节
