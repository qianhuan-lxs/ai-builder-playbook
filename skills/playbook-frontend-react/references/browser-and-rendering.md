# 浏览器与渲染：影响工程决策的那部分原理

> 解决什么问题：后端工程师排查前端「慢」「卡」「白屏」「请求打不出去」时，缺的不是 CSS 语法，而是浏览器怎么把 URL 变成像素、怎么调度 JS、怎么缓存的底层模型。这篇只讲对写代码决策有直接影响的部分，每节末尾给「对写代码的影响」。
>
> 何时读：做性能优化（首屏、动画、长列表）、排查缓存/网络问题、设计安全策略（XSS/CSRF/CSP）、读 Network 和 Performance 面板之前。如果只是想写业务代码，先读 SKILL.md 的判断流程即可。
>
> 说明：事实性论断标注 `[n]`，对应文末「来源」；个人经验性结论以「判断：」开头。核对时以上述官方文档的当前版本为准。

## 1. 从输入 URL 到页面呈现：导航与缓存

一次导航的固定开销在请求发出之前就开始了：先做 DNS 解析把域名变成 IP（结果会缓存，但页面引用的每个新主机名都要再查一次）；然后是 TCP 三次握手；如果是 HTTPS 还要 TLS 协商——选定密码套件并校验服务器身份。TLS 1.3 一次往返、TLS 1.2 两次，所以首字节发出前就有 2–3 个往返的固定成本 [1]。请求发出后，到收到第一个字节的时间叫 TTFB，服务器第一个返回的数据块通常约 14KB [1]；TCP 慢启动期间拥塞窗口逐轮翻倍，连接用得越久越快 [1][11]。

这些固定成本正是 HTTP 缓存存在的原因。缓存分两层：浏览器内的私有缓存，和 CDN、反向代理、Service Worker 这类共享/托管缓存 [2]。核心机制是两步：

1. **强缓存（不发请求）**：`Cache-Control: max-age=N` 内直接复用本地副本；`immutable` 告诉浏览器连重载时都不必重新校验 [2]。
2. **协商缓存（发请求，可能省 body）**：过期后带上 `If-None-Match`（配 `ETag`）或 `If-Modified-Since`（配 `Last-Modified`），资源没变就返回 304 无 body；两者都在时 `If-None-Match` 优先 [2]。

两个容易踩的语义：`no-cache` 是「可以存，但用前必须重新校验」，`no-store` 是「完全不存」——后者还会让浏览器失去 back/forward 缓存等优化 [2]。没有显式过期信息时缓存会用启发式（典型是 `Last-Modified` 距今时长的 10%），这就是老页面「第二次打开变快」却改不动的原因之一 [2]。另外强刷（Ctrl+Shift+R）发的是不带校验器的请求，必然拿 200 新内容；普通刷新带校验器，可能 304 [2]。

缓存头速查（全部为 `Cache-Control` / 校验器语义 [2]）：

| 头 / 指令 | 语义 | 典型用法 |
| --- | --- | --- |
| `max-age=N` | N 秒内强缓存，直接复用不发请求 | 带 hash 的静态资源设很长 |
| `immutable` | 重载也不重新校验 | 配合长 `max-age` 给版本化资源 |
| `no-cache` | 可存储，但用前必须校验（可能 304） | HTML 主文档 |
| `no-store` | 完全不存储，且失去 back/forward 缓存 | 真正敏感的一次性响应 |
| `private` | 仅浏览器私有缓存可存，防共享缓存保留 | 含个人化内容的响应 |
| `ETag` + `If-None-Match` | 协商缓存，未变返回 304 无 body | 与 `max-age=0/no-cache` 组合 |
| `Last-Modified` + `If-Modified-Since` | 同上的时间戳版，`If-None-Match` 优先时让位 | 一般与 `ETag` 同时下发 [2] |

判断：这就是「带 content hash 的静态资源 + 长 max-age + HTML 用 no-cache」这套组合拳的原理——HTML 不能改名所以只能每次校验，静态资源改了名所以可以放心终身缓存。

### 对写代码的影响

- 构建产物带内容 hash，配合 `max-age=31536000, immutable`；HTML 文档用 `no-cache`（按需个性化再加 `private`）[2]。
- 不要图省事全站 `no-store`：它同时杀掉了缓存和 back/forward 缓存，是常见性能事故来源 [2]。
- 关键路径资源（HTML + 首屏 CSS）争取挤进第一个 14KB，减少慢启动往返 [1]。
- 多进程架构下每个站点常在独立渲染进程中运行（崩溃互不拖累），这是判断：对工程的意义是——别在一个页面上压测出结论后直接外推到「整个浏览器慢」。

## 2. 渲染流水线：DOM → 布局 → 绘制 → 合成

解析 HTML 生成 DOM，解析 CSS 生成 CSSOM（从浏览器默认样式出发逐层级联）；两者合出渲染树（只含可见节点），再经过布局（计算几何位置，首次叫 layout、后续叫 reflow/reflow 成本高）、绘制（把盒子变成像素）、合成（把重叠图层按正确顺序拼起来）[1]。以 60Hz 屏幕为例，主线程每帧预算是 16.67ms [1]。

两个关键阻塞规则：

- CSS 不阻塞 HTML 解析，但**阻塞渲染**——浏览器要等 HTML 和 CSS 都解析完才画第一帧，这就是 CSS 未就绪时白屏的原因 [1]。
- 同步 `<script>` 会暂停 HTML 解析；`async` 让脚本不阻塞，`defer` 在此之上还保持执行顺序 [1]。主解析器之外有个预加载扫描器，会提前把 CSS、JS、字体等高优先级资源发出去 [1]。

重排（改布局，如 `top`/`left`、改宽高）和重绘（改颜色、阴影）发生在主线程，代价从几何计算到像素填充；而 `transform` 和 `opacity` 动画可以只走合成阶段——实测里触发布局的动画会掉一半帧，合成动画几乎不掉帧 [3]。某些元素（`<video>`、`<canvas>`、3D `transform`、`opacity`、`will-change` 等）会被提升为独立合成层，绘制卸载出主线程 [1]。

`will-change` 是让浏览器提前把这个元素准备到新图层上；但**图层是内存昂贵的**，浏览器明确建议不要滥用——只在确认图形问题、且元素会持续变化时用，用 JavaScript 在变化前加上、变化后移除 [1][3]。

判断：React 的虚拟 DOM 要解决的问题本质是「直接频繁操作 DOM 每次都可能触发重排」。虚拟 DOM 先在 JS 对象层面 diff，再把最小改动批量提交——它不是免费的（diff 本身是 JS 计算），买的是「声明式写法 + 把改动合并成少量真实 DOM 操作」。

### 对写代码的影响

- 动画只用 `transform: translate/scale` 和 `opacity`；移动位置不用 `top/left`，缩放不用宽高，显隐不用 `display` 之外还能用 `opacity` 配合过渡 [3]。
- 必须动布局属性时，接受「大概率做不到流畅动画」的现实，或改设计 [3]。
- `will-change` 不作为预防手段堆上去；先用 Performance 面板确认问题再加 [3]。
- 图片提前声明宽高，避免加载完成后二次 reflow（布局后到达的图片若没声明尺寸会触发重排）[1]。
- 白屏排查顺序：先看 CSS 是否阻塞（关键 CSS 内联/预加载），再看同步脚本是否挡住解析 [1]。

## 3. 事件循环：宏任务、微任务与 rAF 时机

JavaScript 在一个 agent（线程）上一次只执行一段代码，且**run-to-completion**：函数一旦运行就不会被打断 [5]。这让 JS 天然免于线程竞态，但代价是——一个跑不完的函数会阻塞点击、滚动等一切交互（浏览器最后只能弹「页面无响应」）[5]。`alert()` 和同步 XHR 是历史遗留的阻塞 API，应避免 [5]。

事件循环里有两个队列 [5][6]：

- **任务（宏任务）**：`setTimeout` 回调、事件处理、I/O 等。每轮循环取一个任务执行。
- **微任务**：Promise 回调、`queueMicrotask()`、MutationObserver 回调。每个任务结束后**清空整个微任务队列**，然后才取下一个任务、才可能更新渲染 [6]。微任务里再产生微任务也会在本轮排空——递归注册微任务可以让事件循环永远到不了渲染 [6]。

`requestAnimationFrame` 的回调在**下一次重绘之前**调用，频率跟随屏幕刷新率（常见 60Hz，也有 75/120/144Hz）[4]。它比 `setTimeout` 适合做动画的原因就在时机：与绘制节奏对齐，而不是碰运气般的固定间隔；回调是单次的，要持续动画必须在回调里再次请求；后台标签页里 rAF 会被暂停以省电 [4]。回调参数是帧时间戳，必须用它算进度，否则高刷屏上动画会变快 [4]。

**长任务**指主线程上超过 50ms 的任务，超出部分叫 blocking period；长任务期间浏览器无法处理交互，用户直接感知为卡死，这正是 INP 变差的原因 [7]。拆分任务有讲究：把代码拆成函数没用（run-to-completion，嵌套函数仍在同一个任务里）；`setTimeout(fn, 0)` 能开新任务，但嵌套五层后浏览器强制最小 4–5ms 延迟；`scheduler.yield()` 是更现代的选择，await 之后的续体会在下一个任务里且优先级更高（Chrome/Edge 129+、Firefox 142 支持，Safari 还没有，需要回退到 setTimeout）[7]。

把一轮事件循环的顺序固定下来（依据 [5][6][4]）：

1. 从任务队列取一个任务执行（事件回调、`setTimeout`、I/O 等）[5]；
2. 清空全部微任务（Promise 回调、`queueMicrotask`、MutationObserver），包括执行期间新产生的微任务 [6]；
3. 浏览器决定是否更新渲染：更新前调用 rAF 回调（频率跟刷新率），随后执行 style/layout/paint/composite [4]；
4. 回到第 1 步。

判断：记住「微任务在渲染前清空、rAF 在绘制前调用」这两个锚点，大多数「为什么 setState 没有立即生效」「为什么动画不流畅」的疑惑都能定位到顺序问题。

React 18 之后，promise、setTimeout、原生事件里的多次 setState 会自动批处理成一次重渲染（此前只有 React 事件处理器里才批处理）[8]。

### 对写代码的影响

- 微任务适合「当前脚本之后、下一个任务之前」必须跑的逻辑（Promise 链天然如此）；要「让出主线程给输入和渲染」必须用任务/`scheduler.yield()`，不能堆微任务 [6][7]。
- 大列表渲染、大数据处理放进分片循环（配合 rAF 或 `scheduler.yield()`），别一个函数跑 500ms [7]。
- 动画统一用 rAF 驱动并读时间戳；setInterval 驱动动画在高刷屏和后台标签都会出错 [4]。
- 判断：React 自动批处理意味着「连续 setState 触发几次渲染」的心智模型要按 18+ 更新；但 await 之后不在 React 事件内的更新在旧版本可能不批处理，排查多余渲染时先确认 React 版本。

## 4. JavaScript 执行与垃圾回收

V8 用多层执行策略：`Ignition` 解释器先跑，函数变热、且对象形状（shape）反馈稳定后才交给 `TurboFan` 优化编译——提前优化不安全，因为还没拿到稳定的形状反馈 [9]。中间还有一层非优化的基线编译器 `Sparkplug`（V8 v9.1 引入），直接从字节码快速编译机器码，让短会话也能尽快离开纯解释执行 [9]。解释器的固有开销在操作数解码和字节码分发（依赖 CPU 分支预测）[9]。

属性访问为什么快？V8 为函数维护 **feedback vector**，记录对象形状等信息；形状稳定时优化代码走特化路径，形状一旦变化就 **deoptimize** 降回解释器 [9]。判断：对 Java 工程师，这套 tiering 与 HotSpot 的「解释 → C1 → C2」几乎同构，连「profile-guided 优化 + 推测性去优化」的思路都一样；所以「别在热路径上频繁改变对象形状/类型分布」在 JS 里同样成立。

垃圾回收按**代际假设**（大多数对象朝生夕死）设计 [10]：

- **新生代**：半空间设计，Minor GC（Scavenger）把存活对象从 From-Space 复制到 To-Space；熬过两次 GC 晋升老生代；老生代到新生代的指针用 write barrier 追踪，避免全堆扫描 [10]。
- **老生代**：Major GC 做标记—清扫—可选压缩；清扫把死内存挂进按块大小分类的空闲链表，只压缩碎片化严重的页（复制长命对象太贵）[10]。
- **停顿控制**：完全 stop-the-world 的 GC 会让 JS 卡顿；Orinoco 项目用并行（多线程分摊）、增量（切小块插进 JS 执行间隙）、并发（后台线程做标记/清扫，短停顿收尾）把停顿压下去；还有空闲时间 GC——利用 60fps 帧间隙（约 16.6ms）的空档干活，Chrome 里能让 Gmail 空闲时堆内存降约 45% [10]。

判断：GC 停顿对前端不是理论问题—— Major GC 收尾停顿和长任务叠加时就是一次可测的掉帧。与 JVM 不同，浏览器没有 GC 调优参数，唯一的调优面是「分配行为」。

### 对写代码的影响

- 短命小对象很便宜（新生代复制回收），不要为了「怕 GC」在 JS 里写对象池；该警惕的是长命大对象和被闭包/全局持有的引用。判断：事件监听器忘移除、定时器忘清理、全局 Map 缓存无限增长，是前端内存泄漏的三大惯犯。
- 热路径保持对象形状稳定：同一处代码处理的对象尽量同构（不要一会儿加字段一会儿不加），否则 feedback 退化、反复 deopt [9]。
- 怀疑 GC 引起卡顿时，用 Performance 面板找 Major GC 标记，而不是靠感觉 [10]。

## 5. HTTP 演进（1.1 / 2 / 3）对前端的影响

**HTTP/1.1**：持久连接（keep-alive）复用 TCP，避免反复握手——建连是昂贵操作，慢启动也偏爱长命连接 [11]。它加了管道化（pipelining），但响应必须按序返回，队头阻塞没有解决；浏览器的现实方案是对同一域名开最多 6 条 TCP 连接 [11]。Host 头让一台服务器托管多个域名 [11]。

**HTTP/2**：二进制协议；一条连接上多路复用并行请求，消除了 1.x 的并发限制；头部压缩去掉重复头开销 [11]。但传输层还是单条 TCP——丢包检测和重传在 TCP 层进行，一次丢包会阻塞所有流，**队头阻塞只是从 HTTP 层挪到了 TCP 层** [11]。

**HTTP/3**：改用 QUIC（跑在 UDP 上），每个流独立做丢包检测与重传，丢包只阻塞所在流；目标是更低的连接延迟 [11]。语义与之前的 HTTP 版本一致，RFC 9114 定义 [11]。配合 TLS 1.3 的单次往返（见第 1 节），移动网络下的连接建立明显更快 [1]。

判断：对前端工程的影响集中在两点。其一，HTTP/2 时代「域名分片、雪碧图、文件合并」这些为 6 连接限制发明的技巧变成负优化（单连接上多路复用即可），但每域 6 连接的认知仍是排查 HTTP/1.1 环境慢的钥匙。其二，HTTP/3 的收益在弱网/移动端最明显，但要不要开启是部署决策（服务端/CDN 支持），前端代码本身通常不用改。

### 对写代码的影响

- 新项目不要做域名分片和资源合并；按路由做代码分割，让 HTTP/2 多路复用发挥 [11]（判断：分割粒度以「首屏需要」为准，不是越碎越好——请求数再多也不该以阻塞渲染为代价 [1]）。
- 排查「接口慢」时先确认协议版本和 TTFB，区分是网络/服务器慢还是前端渲染慢 [1][15]。
- 判断：HTTPS 不是可选项——TLS 校验服务器身份并提供加密通道是同源策略之外浏览器安全模型的另一半地基 [1]；本地开发遇到私网/内网域名问题属于部署配置，见后端仓库的安全约定。

## 6. 安全：同源策略、XSS、CSRF、CSP

**同源策略**是浏览器的默认隔离线：两个 URL 只有协议、域名、端口都相同才是同源（`http://store.company.com:80/dir/` 和 `https://store.company.com` 不同源——协议不同；和 `:81` 不同源——端口不同）[12]。它限制的是**读**：跨源的 `fetch`/XHR 响应默认读不到，Web Storage、IndexedDB 按源隔离，跨源 `Window` 对象只暴露极少数方法 [12]。但「写」和「嵌入」放得很开：表单提交、`<script src>`、`<img>`、`<iframe>` 都可以跨源 [12]。CORS 是服务器用 HTTP 头声明「允许哪些源读我」的标准机制 [12]。注意 cookie 用的是另一套域规则：页面可以给自己或父域（非公共后缀）设 cookie，可用性受 `Domain`、`Path`、`Secure`、`HttpOnly` 属性约束 [12]。

**XSS**（注入恶意脚本执行）的主要载体是内联脚本、内联事件处理器和 `javascript:` URL。**CSP**（`Content-Security-Policy` 响应头）是对 XSS 的纵深防御：`script-src`/`default-src` 限定哪些脚本可加载执行；推荐做法是每响应生成随机 **nonce**（服务器把 nonce 同时写进 CSP 头和 `<script nonce>`，对不上的内联脚本不执行），静态内容用内容 **hash**；`unsafe-inline` 强烈不推荐，写了 nonce/hash 时它会被忽略 [13]。公认推荐形态是 `script-src 'nonce-{随机}'; object-src 'none'; base-uri 'none'` 的严格 CSP——白名单式 CSP 极难维护（Google Analytics 就要配 187 个域名）[13]。CSP 不是输入清洗的替代品，两层都要做 [13]。

**CSRF**（跨站请求伪造）利用的是：浏览器发请求时**自动携带 cookie**，攻击者诱导用户在 A 站登录状态下向 A 站发请求。第一道现代防线是 cookie 的 `SameSite`：默认行为已改为按 Lax 处理（跟随 IETF「Incrementally Better Cookies」提案）[14]——Lax 下安全方法（GET）的顶级导航会带 cookie，跨站 POST 不带 [14]；跨站必须的 cookie（如第三方场景）要显式 `SameSite=None; Secure`，缺 `Secure` 直接被拒收 [14]。判断：SameSite 不是完整方案（GET 类副作用请求仍会被带上 cookie），关键写操作仍需 CSRF token 或要求非 GET 方法——和后端同事对齐这块是前端的责任边界。另外 `HttpOnly` 的 cookie JS 读不到 [12]，能被 XSS 偷走的就只剩非 HttpOnly 的会话信息。

CSP 违规可以上报：`Content-Security-Policy-Report-Only` 只报告不拦截，适合灰度；推荐走 Reporting API（`Reporting-Endpoints` 声明端点 + `report-to` 指令引用），报告以 POST `application/reports+json` 发送 [13]。

### 对写代码的影响

- 任何把用户输入拼进 `innerHTML`、模板字符串、`eval`、`style` 的地方都是 XSS 候选；默认用文本节点/框架转义，必须渲染富文本时先净化（判断：净化库选型另行评估，此处只强调「拼接即危险」）。
- 上线前给文档响应配 CSP，先用 Report-Only 观察违规再强制 [13]；新库评估时把「是否依赖 `eval`/`unsafe-inline`」当作否决项之一 [13]。
- 与后端约定会话 cookie 属性：`HttpOnly`、`Secure`、合理 `SameSite` [12][14]；前端登录态不放 `localStorage`（判断：可被 XSS 直接读取）。
- 跨域报错排查先分清：CORS 失败（浏览器拦响应）与请求没发出去（预检失败）是两类问题，都在服务端配置解决 [12]。

## 7. 读 Network 与 Performance 面板

先建立「实验室数据 vs 真实用户数据」的概念，核心指标定义 [15]：

| 指标 | 含义 |
| --- | --- |
| TTFB | 网络响应第一个字节的时间 |
| FCP | 页面首次画出任何内容的时间 |
| LCP | 最大文本块或图片元素渲染出来的时间 |
| INP | 统计每次点击/点击/键盘交互的延迟，取最差（或近最差）值 |
| CLS | 页面生命周期内意外布局偏移的累计分数 |
| TBT | FCP 到可交互之间主线程被阻塞到影响输入响应的时间 |

**Performance 面板**的正确读法：录一段轨迹后看主线程火焰图（每格是一个函数调用栈），找超过 50ms 的长任务和它们的调用栈 [7][3]；Summary/Waterfall 里 `Recalculate Style`、`Layout`、`Paint` 条目分别对应第 2 节的流水线阶段，哪个阶段异常膨胀就优化哪个 [3]；FPS 表看掉帧，Paint Flashing 开关能实时标出正在重绘的区域 [3]。加载类问题看 TTFB 和 LCP 时间点，交互类问题看长任务和 INP [15][7]。

**Network 面板**读什么（判断：以下操作细节基于通用使用经验，Chrome 文档本机未核实成功）：按 Waterfall 排序找串行等待；看 Size 列区分「从缓存来」与「从网络来」，用禁用缓存复现真实首访；节流（Slow 3G/自定义）是复现弱网的标配；结合第 1 节：HTML 请求是否 TTFB 高、静态资源是否命中 304 或本地缓存、有没有被 `no-store` 误伤 [2]。判断：一个常见的误判是把「我这边有缓存所以快」当成「用户也快」，面板结论必须配合禁缓存/节流来验证。

判断：两块面板的分工——Network 回答「数据什么时候到」，Performance 回答「数据到了之后 CPU 在干什么」。首屏慢先 Network，交互卡先 Performance。

常见症状的排查起点（面板操作按上述已核实能力组织；标「判断」的是经验顺序）：

| 症状 | 先看什么 | 对应原理 |
| --- | --- | --- |
| 首屏白屏久 | Network 里 HTML 的 TTFB、CSS 到达时间；Performance 里 first paint 前 CPU 在做什么 | CSS 阻塞渲染、同步脚本阻塞解析 [1] |
| 二次打开没有更快 | 禁缓存对比；看响应头 `Cache-Control` 与 Size 列缓存命中（判断：面板操作） | 强缓存与协商缓存 [2] |
| 滚动/动画掉帧 | Performance 火焰图找 50ms+ 长任务；看有没有 `Recalculate Style`/`Layout` 膨胀；开 Paint Flashing | 长任务 [7]、布局属性动画 [3] |
| 点击响应慢、INP 差 | 找交互后的长任务及其调用栈 | 长任务阻塞交互 [7]，INP 取最差交互 [15] |
| 页面越用越卡（内存） | Performance 录长时段轨迹看 Major GC 频率与堆曲线（判断：结合内存面板） | GC 停顿与泄漏 [10] |

### 对写代码的影响

- 性能问题先用面板定位到阶段（网络/主线程 JS/布局/绘制/合成），再改代码；不定位就优化是猜测 [3][7]。
- 把 INP、LCP 当回归指标：发布后用真实用户监控（第 7 节工具在 engineering-landscape.md 的监控一节）对比线上分位值 [15]。
- 修复后用同一操作重录轨迹对比长任务时长和掉帧，作为「已修复」的证据 [3][7]。

## 来源

1. [doc] MDN, *Populating the page: how browsers work* — https://developer.mozilla.org/en-US/docs/Web/Performance/How_browsers_work
2. [doc] MDN, *HTTP caching* — https://developer.mozilla.org/en-US/docs/Web/HTTP/Caching
3. [doc] web.dev, *Animations and performance (animations guide)* — https://web.dev/articles/animations-guide
4. [doc] MDN, *Window.requestAnimationFrame* — https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame
5. [doc] MDN, *Event loop* — https://developer.mozilla.org/en-US/docs/Web/JavaScript/Event_loop
6. [doc] MDN, *Microtask guide* — https://developer.mozilla.org/en-US/docs/Web/API/HTML_DOM_API/Microtask_guide
7. [doc] web.dev, *Optimize long tasks* — https://web.dev/articles/optimize-long-tasks
8. [doc] React Blog, *React v18.0* — https://react.dev/blog/2022/03/29/react-v18
9. [doc] V8 blog, *Sparkplug, a non-optimizing JavaScript compiler* — https://v8.dev/blog/sparkplug
10. [doc] V8 blog, *Trash talk: the Orinoco garbage collector* — https://v8.dev/blog/trash-talk
11. [doc] MDN, *Evolution of HTTP* — https://developer.mozilla.org/en-US/docs/Web/HTTP/Evolution_of_HTTP
12. [doc] MDN, *Same-origin policy* — https://developer.mozilla.org/en-US/docs/Web/Security/Same-origin_policy
13. [doc] MDN, *Content Security Policy* — https://developer.mozilla.org/en-US/docs/Web/HTTP/CSP
14. [doc] web.dev, *SameSite cookies explained* — https://web.dev/articles/samesite-cookie-recipes
15. [doc] web.dev, *User-centric performance metrics* — https://web.dev/articles/user-centric-performance-metrics

## 延伸阅读

- 专栏《浏览器工作原理与实践》，李兵（极客时间）：与本篇第 1–6 节几乎逐条对应，含多进程架构与安全沙箱细节。
- 书 *High Performance Browser Networking*，Ilya Grigorik：网络层（TCP/TLS/HTTP）的完整展开。
- 书 *JavaScript: The Good Parts*，Douglas Crockford：语言核心与作用域/闭包的经典参考。
