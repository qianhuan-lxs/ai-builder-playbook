# 导航案例：应用壳、命令面板、全局搜索、面包屑、标签页、树形导航、状态恢复

> **分工**：本文回答「成熟产品实际怎么做、证据是什么、在 Ant Design 里怎么落地」；导航分组与信息架构的方法论（卡片分类、tree testing、每页五状态）见 `references/user-flows.md`，壳的类型选择见 `../SKILL.md` 第 2 步。

### 应用壳：侧栏 + 顶栏、可折叠、当前项指示

- **解决什么问题**：工具型产品入口多且跨页面共享，需要一层位置稳定、能持续回答「我在哪」的壳；壳每页都出现，返工成本随页面数线性上涨。
- **成熟做法**：
  - 顶栏承载全局类目与跨页面辅助入口，侧栏收纳多级功能结构，两层职责分开 [1][2]
  - 侧栏可折叠，折叠后只留图标、悬浮出现名称提示 [1][2]
  - 长内容页把侧栏与头部固定，内容区独立滚动 [1]
  - 当前项持久高亮（受控 `selectedKeys` 跟随路由），不是点击瞬间变色 [2]
  - 窄视窗按断点自动收起，而不是出现横向滚动 [1]
- **案例**：
  - Ant Design 布局规范 → 「顶部-侧边布局-通栏」被官方标注为「多用于应用型的网站」；侧边布局「层级扩展性强」、固定后「内容较长时体验更好」，代价是占横向空间 → [1]
  - Ant Design Menu → horizontal 模式定位是「顶部导航…提供全局类目与功能」，inline 模式收纳侧边多级结构；折叠时以图标呈现并可配 tooltip → [2]
  - VS Code、Linear 等工具型产品 → 都是左侧栏 + 顶部全局搜索的同构壳（判断：依公开界面归纳，未逐一核对官方文档）
- **证据与研究**：未读到针对壳布局的 A/B 数据；导航分组方法不在这里重复。
- **在 React + Ant Design 里怎么做**：结构用 `Layout > Sider + Layout > Header + Content`；Sider 配 `collapsible`、受控 `collapsed`、`breakpoint="lg"`、`onCollapse`；`collapsedWidth` 默认 80，设 0 会出现贴边特殊 trigger。`trigger={null}` 隐藏默认触发器、换成自绘按钮。折叠状态持久化到 localStorage（判断：antd 不代管）。Menu 用 `mode="inline"`，当前项由路由派生 `selectedKeys`——用 `defaultSelectedKeys` 的话路由变了高亮不跟 [2]。

```tsx
// 示例
function AppShell() {
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem("sider-collapsed") === "1");
  return (
    <Layout style={{ minHeight: "100vh" }}>
      <Sider collapsible collapsed={collapsed} breakpoint="lg"
        onCollapse={(v) => { setCollapsed(v); localStorage.setItem("sider-collapsed", v ? "1" : "0"); }}>
        <Menu mode="inline" selectedKeys={[location.pathname]}
          items={[
            { key: "/tasks", label: "任务" },
            { type: "group", label: "素材", children: [{ key: "/assets", label: "素材库" }] },
          ]} />
      </Sider>
      <Layout>
        <Header>…全局搜索、账号…</Header>
        <Content style={{ overflow: "auto" }}>…</Content>
      </Layout>
    </Layout>
  );
}
```

- **常见做砸的方式**：
  - 折叠状态不持久化 → 高频用户每次进来都被弹回展开态 → 存 localStorage 并在初始化读取。
  - 用 `defaultSelectedKeys` 标当前项 → 换路由后高亮停在旧项 → 改受控 `selectedKeys`。
- **什么时候不用**：一级页面不超过 3 个时顶栏足够，不要为了「像专业产品」硬上侧栏（判断，同 `../SKILL.md` 第 2 步）。

### 命令面板与快速操作（Cmd/Ctrl+K）

- **解决什么问题**：功能超过一屏菜单后，用户找不到命令在哪；命令面板把「记住入口」变成「输入想做的事」，是键盘用户效率最高的路径。
- **成熟做法**：
  - 一个入口聚合全部命令，官方文档直接把它称为最重要的快捷键 [3]
  - 打开即聚焦输入框，Esc 关闭，方向键移动、回车执行 [3]
  - 输入 `?` 时不执行搜索，而是列出可用命令或帮助 [3]
  - 「命令」与「跳转」分开：文件/目标跳转有独立入口（如 Quick Open）[3]
  - 快捷键固定不变，且在帮助文档中列出完整清单 [3]
- **案例**：
  - VS Code → ⇧⌘P 打开命令面板，官方描述「从这里你可以使用 VS Code 内的所有功能」；⌘P 是独立的 Quick Open，按名称直达文件或符号；在面板输入 `?` 会给出可用命令列表 → [3]
  - Linear → `/` 打开搜索菜单，菜单里同时包含「查找」与命令式操作（在视图中查找、按 ID 直达等）→ [4]
- **证据与研究**：未读到 A/B 数据。
- **在 React + Ant Design 里怎么做**：判断：antd 没有现成命令面板组件，用 `Modal`（`AppModal` 风格、无标题栏）+ `Input` + `List` 自组，或引入 cmdk 之类的专用库再套 antd 主题。全局 `keydown` 监听时区分 `e.target` 是不是输入控件，避免普通打字误触。

```tsx
// 示例
useEffect(() => {
  const onKey = (e: KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      setOpen(true);
    }
  };
  window.addEventListener("keydown", onKey);
  return () => window.removeEventListener("keydown", onKey);
}, []);
```

- **常见做砸的方式**：
  - 在纯文本输入场景里也监听 Ctrl+K 并拦截默认行为 → 用户想输入字面内容被劫持 → 带 meta 键触发，或仅编辑器外触发。
  - 面板里塞大量置灰的「不可用」命令 → 命令列表变成噪音 → 只收录当前上下文真正可执行的命令。
- **什么时候不用**：功能少于 10 个的产品不值得养一个命令面板（判断：维护命令注册的成本大于收益）。

### 全局搜索框（最近访问、结果分组）

- **解决什么问题**：用户带着目标来找东西但不知道它在哪个菜单下；全局搜索要能从任何页面直达对象，并靠「最近访问」覆盖最高频的返回场景。
- **成熟做法**：
  - 打开即显示最近搜索与最近访问的对象，零输入也有价值 [4]
  - 结果按类型分组（问题 / 项目 / 文档 / 人员），各有数量上限 [4]
  - 输入「前缀 + 空格」缩小搜索范围（如 `i ` 只搜 issue、`p ` 只搜项目）[4]
  - 支持精确 ID 直达（如 `LIN-123` 或简写 `lin123`）[4]
  - 搜索范围默认是当前工作区/项目，跨区搜索要显式扩大（判断：默认全库搜索的噪音更大）
- **案例**：
  - Linear → 打开搜索菜单即显示「recent searches as well as a list of recent issues」；`i `/`p `/`u `/`t `/`l `/`f `/`d ` 分别切到问题、项目、用户、团队、标签、收藏、文档；结果上限 500 条，英文停用词不参与匹配 → [4]
- **证据与研究**：未读到。
- **在 React + Ant Design 里怎么做**：判断：`AutoComplete`/`Select showSearch` 只适合单层选项，分组 + 前缀语法 + 最近访问的面板建议用 Popover + Input + 分组 List 自组；远程请求做防抖，请求中与「无结果」用不同文案区分。

```tsx
// 示例
const [kw, setKw] = useState("");
const debounced = useDebouncedValue(kw, 300); // 防抖
useEffect(() => { if (debounced) searchAll(debounced).then(setGroups); }, [debounced]);
// 打开时不请求，先渲染 recentSearches / recentIssues
```

- **常见做砸的方式**：
  - 加载中与无结果都显示「暂无数据」 → 用户以为没有，实际在加载 → `loading` 态显示 spinner，空结果才显示空态。
  - 每次按键都发请求 → 抖动且浪费配额 → 防抖 + 取消上一次请求。
- **什么时候不用**：只有一类可搜对象时，一个搜索输入框就够，不需要分组面板。

### 面包屑

- **解决什么问题**：层级深的内容里，用户（尤其是从外部链接直接落进深层页的人）不知道自己在整体结构的哪一层、上层还有什么。
- **成熟做法**：
  - 面包屑补充但不替代全局导航 [5]
  - 显示层级路径，不是浏览历史，不能当「返回」用 [5]
  - 末项是当前页：保留文本但不可点击、视觉上区分开 [5]
  - 放在页面顶部、全局导航下方，分隔符用 `>` 或 `/` [5]
  - 移动端不换行，可以只留最后一级 [5]
- **案例**：
  - NN/g → 11 条准则的核心：对只有 1-2 层的扁平站点面包屑「没有必要也没有用」；「You should never have a link that does nothing」——当前页做成死链接是明确反模式；从外部链接落进深层页的用户靠它回到父级 → [5]
  - Ant Design Breadcrumb → `items` 定义层级（`title` + `path`），`separator` 默认 `/`，`itemRender` 官方用法正是「最后一项渲染纯文本、其余渲染链接」→ [6]
- **证据与研究**：NN/g 说明其结论来自对真实站点的专家评审（1995 年起的长期跟踪），未读到对照实验数据 [5]。
- **在 React + Ant Design 里怎么做**：`items` 由路由层级生成而不是手写；`itemRender` 判断最后一项渲染纯文本；接 react-router 时在 `itemRender` 里返回 `Link`，`path` 会逐层拼接前缀 [6]。

```tsx
// 示例
<Breadcrumb
  items={[{ path: "/projects", title: "项目" }, { path: "/projects/42", title: project.name }]}
  itemRender={(route, _params, routes) =>
    route === routes[routes.length - 1] ? <span>{route.title}</span>
      : <Link to={route.path!}>{route.title}</Link>}
/>
```

- **常见做砸的方式**：
  - 把面包屑当「返回上一页」用（显示来路而不是层级） → 用户从搜索进来的路径和面包屑对不上，失去方向感 → 显示结构层级，「返回」交给浏览器/页面按钮。
  - 当前页也是链接 → 点击毫无反应，违反「链接必须有用」→ `itemRender` 里末项渲染纯文本 [5][6]。
- **什么时候不用**：层级只有 1-2 层，或页面结构是线性的（向导流程）[5]。

### 页内视图切换的标签页

- **解决什么问题**：同一页面要在多个平级视图（概览 / 详情 / 日志）间切换，需要既省空间又明确「当前显示的是哪一类」。
- **成熟做法**：
  - 标签栏常驻可见，当前项有明确的选中态（`aria-selected`）[7]
  - 方向键在标签间移动焦点，Tab 键离开标签栏进入内容区 [7]
  - 面板渲染无明显延迟时，官方推荐「焦点即激活」（自动激活）；有延迟就用手动激活（Enter/Space 确认后才切换）[7]
  - 当前标签进 URL，刷新、分享、后退都能回到同一视图（判断：工具型产品的通行做法）
- **案例**：
  - WAI-ARIA APG Tabs 模式 → 原文推荐：「It is recommended that tabs activate automatically when they receive focus as long as their associated tab panels are displayed without noticeable latency」；理由是面板有延迟时自动激活会明显拖慢键盘导航；方向键循环、Home/End 到首尾 → [7]
  - Ant Design Tabs → `activeKey` 受控 + `onChange` 同步路由；可增删的页签用 `type="editable-card"` + `onEdit`；旧的 `destroyInactiveTabPane` 已废弃，改用 `destroyOnHidden` → [8]
- **证据与研究**：自动激活的建议出自 APG 键盘交互规范的原文 [7]；未读到独立 A/B 数据。
- **在 React + Ant Design 里怎么做**：`items` 数组 + 受控 `activeKey`；视图状态写进 URL query；表单重、渲染贵的面板给 `forceRender` 或切走时 `destroyOnHidden` 释放 [8]。

```tsx
// 示例
const [searchParams, setSearchParams] = useSearchParams();
const active = searchParams.get("tab") ?? "overview";
<Tabs activeKey={active} onChange={(k) => setSearchParams({ tab: k })}
  items={[{ key: "overview", label: "概览", children: <Overview /> },
          { key: "logs", label: "日志", children: <Logs /> }]} />
```

- **常见做砸的方式**：
  - 面板要发请求加载数据还用「焦点即激活」 → 键盘用户移动焦点就被卡住（正对应 APG 警告的延迟场景）→ 这种面板用手动激活或预加载 [7]。
  - 同一页面里嵌套两组横向标签 → 分不清哪组控制哪块内容 → 第二层改用下拉、分段控制或拆页（判断）。
- **什么时候不用**：需要两个视图并排对照时用分栏，硬塞进标签页就没法对比了。

### 树形导航（懒加载、键盘操作）

- **解决什么问题**：文件目录、类目树这类多层级结构，需要既能逐层展开又能高效定位，且子节点可以在展开时才加载。
- **成熟做法**：
  - 方向键有固定语义：右箭头展开未展开节点（焦点不动）或进入首子节点；左箭头收起或回到父节点 [9]
  - Home/End 跳首尾；逐字输入按首字母跳转（type-ahead），根节点超过 7 个时尤其推荐 [9]
  - 子节点懒加载：展开时请求，`aria-level/setsize/posinset` 标注位置，让读屏器能报「第几个/共几个」[9]
  - 展开态、选中态与数据分离管理，受控 `expandedKeys` 才能跨刷新恢复 [10]
  - 叶子节点明确标 `isLeaf`，避免用户在不可能有子级的节点上等加载 [10]
- **案例**：
  - WAI-ARIA APG Tree View → 键盘交互表是树形导航的规范答案（右展开/左收起/Home/End/type-ahead/`*` 展开同级）；对动态加载明确要求补 `aria-level, aria-setsize, and aria-posinset` → [9]
  - Ant Design Tree → `loadData` 异步加载子节点、`loadedKeys` 记录已加载；官方 FAQ 明确 `defaultExpandAll` 与 `loadData` 冲突（default 只在初始化生效），应改用受控 `expandedKeys` → [10]
- **证据与研究**：键盘模型出自 APG 规范原文 [9]；未读到独立可用性研究数据。
- **在 React + Ant Design 里怎么做**：`loadData` 返回 Promise，展开时拉子节点；`expandedKeys` 受控并持久化，返回页面时按存的 keys 恢复展开态；大列表直接开 `virtual` + `height` [10]。

```tsx
// 示例
<Tree
  loadData={(node) => fetchChildren(node.key as string).then((children) => {
    setTreeData((prev) => mergeChildren(prev, node.key, children));
  })}
  expandedKeys={expanded}
  onExpand={(keys) => { setExpanded(keys); saveExpanded(keys); }}
  treeData={treeData}
/>
```

- **常见做砸的方式**：
  - `defaultExpandAll` + 异步 `loadData` → 异步数据回来时初始化已结束，树默认全收起，官方 FAQ 点名的冲突 → 受控 `expandedKeys`，或等数据齐了再渲染 [10]。
  - 懒加载节点不标 `isLeaf` → 叶子节点还显示展开箭头，点了没有内容 → 数据里明确叶子标记 [10]。
- **什么时候不用**：层级只有两级时用 Menu 分组或级联选择，树的交互成本不划算。

### 离开再返回时的位置与状态恢复

- **解决什么问题**：用户从列表点进详情、再返回，期待回到原来的滚动位置、筛选和分页；回到顶部等于让用户重做一次查找。
- **成熟做法**：
  - 浏览器层面前进/后退占比很高（Chrome 数据：桌面约 1/10、移动约 1/5 的导航是前进/后退），值得专门处理 [11]
  - 浏览器的往返缓存（bfcache）会保存整页内存快照（含 JS 堆），恢复近乎即时；监听 `unload` 会让页面失去缓存资格 [11]
  - SPA 自己接管滚动时，用 `history.scrollRestoration = "manual"` 关掉浏览器默认恢复，避免两边打架 [12]
  - 筛选、分页、标签等易失状态放进 URL，返回、刷新、分享三种场景同时解决 [13]
  - 用 `pageshow` 事件的 `persisted` 标记区分「快照恢复」和「全新加载」，恢复时不要重置状态 [11]
- **案例**：
  - web.dev（bfcache 指南）→ 「bfcache is a snapshot of the entire page in memory, including the JavaScript heap」；「never use the unload event. Ever!」；`Cache-Control: no-store` 也会使页面失去资格 → [11]
  - MDN（`History.scrollRestoration`）→ `auto` 时浏览器恢复滚动位置；SPA 自管滚动应设 `manual`，该属性 2020 年起全主流浏览器可用 → [12]
  - Linear → 把筛选态写进浏览器地址，「copy a link…opening the link applies the same filters」，链接打开即还原同一批筛选 → [13]
- **证据与研究**：前进/后退占比与缓存条件出自 web.dev 对 Chrome 使用数据的引用 [11]；未读到独立 UX 研究。
- **在 React + Ant Design 里怎么做**：列表页把分页/筛选/排序放进 query，返回时从 query 还原（判断：配合组件受控 props）；需要精确滚动位置时在详情页记录 `scrollTop`，返回后恢复并设 `scrollRestoration`；不要给页面加 `no-store` 或 `unload` 监听，否则 bfcache 失效 [11][12]。

```tsx
// 示例
useEffect(() => {
  const saved = readScroll();
  if (saved != null) listRef.current?.scrollTo?.({ top: saved });
  return () => saveScroll(listRef.current?.scrollTop ?? 0);
}, []);
```

- **常见做砸的方式**：
  - 每次进入列表页都重置到第一页 + 顶部 → 用户找不到刚才看的那条 → 从 query 还原分页与筛选。
  - 在 `beforeunload`/`unload` 里做清理 → 页面进不了 bfcache，后退变成整页重载 → 换 `pagehide`，且只做轻操作 [11]。
- **什么时候不用**：向导、支付这类一次性流程故意重置状态是合理的（判断：流程完成后旧状态已无意义）。

## 来源

- [1] [doc] https://ant.design/components/layout-cn —— Layout/Sider 的 collapsible、breakpoint、collapsedWidth、trigger、固定侧栏与各布局模式的官方定位。
- [2] [doc] https://ant.design/components/menu-cn —— Menu 的 selectedKeys/defaultSelectedKeys、inlineCollapsed、mode 三模式与分组。
- [3] [doc] https://code.visualstudio.com/docs/getstarted/userinterface —— VS Code 命令面板快捷键、覆盖范围、`?` 帮助与 Quick Open。
- [4] [doc] https://linear.app/docs/search —— Linear 搜索菜单：最近搜索/最近问题、前缀范围、ID 直达、结果上限。
- [5] [doc] https://www.nngroup.com/articles/breadcrumbs/ —— NN/g 面包屑 11 条准则与适用条件。
- [6] [doc] https://ant.design/components/breadcrumb-cn —— Breadcrumb 的 items、separator、itemRender（末项纯文本）。
- [7] [doc] https://www.w3.org/WAI/ARIA/apg/patterns/tabs/ —— APG Tabs 键盘模型与「自动激活推荐 + 延迟例外」原文。
- [8] [doc] https://ant.design/components/tabs-cn —— Tabs 的 activeKey/onChange、destroyOnHidden、editable-card。
- [9] [doc] https://www.w3.org/WAI/ARIA/apg/patterns/treeview/ —— APG Tree View 键盘交互与动态加载的 aria 属性要求。
- [10] [doc] https://ant.design/components/tree-cn —— Tree 的 loadData、loadedKeys、受控 expandedKeys 与 defaultExpandAll 冲突 FAQ、virtual。
- [11] [doc] https://web.dev/articles/bfcache —— bfcache 快照内容、前进/后退占比、unload 与 no-store 的排除条件、pageshow persisted。
- [12] [doc] https://developer.mozilla.org/en-US/docs/Web/API/History/scrollRestoration —— scrollRestoration 的 auto/manual 语义与适用场景。
- [13] [doc] https://linear.app/docs/filters —— Linear 筛选态进 URL 与「打开链接即还原筛选」。

## 未核实

- GitHub 命令面板（Cmd/Ctrl+K 打开、`#`/`@` 等范围前缀）：docs.github.com 相关页面多次访问 404/超时，未能读到一手正文，暂不作为证据；想引用时先打开 docs.github.com 现行页面核对。
- Notion、Slack 的 Cmd/Ctrl+K 搜索/跳转行为：帮助中心页面未能打开核实，仅以「判断」口径提及同类产品惯例。
