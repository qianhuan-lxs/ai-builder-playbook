# 选择与操作案例：选择模型、快捷键、右键菜单、拖拽、确认撤销与乐观更新

> **分工**：撤销分级（L1-L4）、反馈时限、键盘可达清单这些**方法论**在 `references/states-and-feedback.md`；本文回答成熟产品实际怎么做、证据是什么、在 React + Ant Design 里怎么落地。列表的「批量选择 + 批量操作条」整体模式在 `references/cases/lists-tables.md`，输入确认的表单侧细节在 `references/cases/forms.md`，本文只讲选择模型本身与键盘、拖拽、操作分级。

### 焦点与选中是两个状态

- **解决什么问题**：列表、树、画布对象都同时存在「键盘焦点在谁身上」和「谁被选中」两个概念；混成一个高亮会让键盘用户找不到位置、屏幕阅读器读不出选中。
- **成熟做法**：
  - 把 DOM 焦点与选中态当作功能上不同的两个状态，分别渲染（焦点用焦点框，选中用选中底色）[1]。
  - 容器整体只占一个 Tab 位，内部用方向键移动焦点（roving tabindex，Grid 模式）；进入网格后方向键移动焦点而不是滚动页面，数据网格边缘不换行 [2]。
  - 单选可以用「选中跟随焦点」；多选绝不能跟随——规范明确警告这样会严重损害可访问性 [1]。
  - 选中用 `aria-selected` 表达，多选容器加 `aria-multiselectable="true"`；`aria-selected` 与 `aria-checked` 二选一，不要同时用 [1]。
  - 单选容器获得焦点时，焦点落在已选中项上；多选容器落在第一项且不改变选中 [1]。
- **案例**：
  - WAI-ARIA APG（规范）→ Listbox 与 Grid 两个模式分别定义了焦点/选中分离与逐键行为 → [1][2]。
  - Slack → 消息的单键操作（E 编辑、T 开线程、Delete 删除）只在消息获得焦点后生效，快捷键是「焦点门控」的 → [9]。
  - GitHub → 快捷键按页面区域分组，部分快捷键要求焦点先落在特定元素（如先点击某行）→ [7]。
- **证据与研究**：APG Listbox 明确写着 "DOM focus (the active element) is functionally distinct from the selected state"，并警告 selection-follows-focus 在多选场景 "can severely degrade accessibility in others" [1]；Grid 模式要求每个可交互单元格可聚焦，因为屏幕阅读器只朗读可聚焦元素 [2]。
- **在 React + Ant Design 里怎么做**：antd 的 Menu、Tree、Select 内部已实现 roving tabindex 与方向键导航，用组件默认行为即可（判断，未逐一核对源码）。自己在 List 上实现选择模型时：容器 `tabIndex={0}` + 键盘处理，子项不进 Tab 序列；焦点项与选中项用不同的 CSS（焦点框 `outline`，选中用 `controlItemBgActive` 类 token）。结构示例（示例）：

```tsx
function SelectableList({ items }: { items: Item[] }) {
  const [focusIdx, setFocusIdx] = useState(0);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  // 焦点框跟随 focusIdx（滚动到可见），选中底色跟 selected —— 两个状态分开渲染
  return (
    <ul tabIndex={0} role="listbox" aria-multiselectable="true"
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { setFocusIdx((i) => Math.min(i + 1, items.length - 1)); e.preventDefault(); }
          if (e.key === " ") { setSelected((s) => toggle(s, focusIdx)); e.preventDefault(); }
        }}>
      {items.map((it, i) => (
        <li key={it.id} role="option" aria-selected={selected.has(i)}
            className={cx(i === focusIdx && "is-focused", selected.has(i) && "is-selected")}>
          {it.name}
        </li>
      ))}
    </ul>
  );
}
```

- **常见做砸的方式**：
  - 用 `:hover` 高亮当选中 → 鼠标移开就丢，键盘完全失效 → 焦点与选中分离渲染 [1]。
  - 给每个列表项都设 `tabIndex={0}` → Tab 要按 N 次才走完列表，方向键又不起作用 → 容器占一个 Tab 位 + roving tabindex [2]。
  - 多选时选中跟随焦点 → 移动一次焦点就把选好的多项清空 → 按 APG 的多选键位表实现 [1]。
- **什么时候不用**：纯展示、无操作的列表不需要选择模型；选项互斥且少于一屏时，直接用 Select / Radio，不用自造。

### 多选与范围选择

- **解决什么问题**：用户要「选这一段」「再加一个」「全选」，键盘鼠标要有一套可预期、不会误清空已选的组合。
- **成熟做法**：
  - APG 推荐的**无修饰键模型**：Space 切换焦点项选中；Shift+方向键移动并切换相邻项；Shift+Space「从最近选中项到焦点项连续选中」；Ctrl+A 全选（再按可全不选）[1]。
  - 修饰键模型是替代方案：Ctrl+方向键只移焦点不改选中，Ctrl+Space 切换当前项；两种模型都要写进组件文档，不要混用 [1]。
  - 鼠标组合：Shift+点击选区间（锚点是上次点击项），Ctrl/⌘+点击切换单项 [1]。
  - 选中数量变化时立即给反馈（「已选 3 项」），并提供明确的清除入口；APG 建议给独立的 Select All / Unselect All 按钮 [1]。
  - 翻页、滚动、过滤后保持锚点与已选集合稳定，不要静默清空（判断）。
- **案例**：
  - Notion → 块多选：⌘/Ctrl+Shift+点击选或取消单个块；Shift+点击选中间所有块（区间）→ [8]。
  - Notion → 选中块之后 ⌘/Ctrl+Shift+方向键整体移动——选择模型与批量移动命令衔接 → [8]。
  - WAI-ARIA APG → Listbox 多选键位表是各类表格与文件管理器通行的键盘方案 → [1]。
- **证据与研究**：未读到专门的多选 A/B 研究；APG 键位表是规范级共识 [1]。
- **在 React + Ant Design 里怎么做**：antd Table 的勾选列已内置区间勾选与跨页保留，但整体模式（勾选列 + 批量条）归 `references/cases/lists-tables.md` 讲。自定义卡片流、画布对象的多选：用一个 `Set` 存选中、一个索引存锚点，Shift+点击时取 `[anchor, current]` 区间；容器上拦 Ctrl+A 避免和浏览器全选冲突（判断）。边界：Shift+点击要 `e.preventDefault()` 阻止浏览器把点击解释成文本选择，容器加 `user-select: none`（判断）。
- **常见做砸的方式**：
  - 点击任意处就清空多选 → 用户没法累加选择 → 只在点击空白处时清空（判断）。
  - Shift+区间选择后锚点丢失 → 下次 Shift+点击从错误的锚点开始 → 显式保存锚点索引（判断）。
  - Ctrl+A 全选了页面文本而不是列表项 → 容器获得焦点时接管 Ctrl+A（判断）。
- **什么时候不用**：单选语义（选一个文件打开）不要硬做多选；选项少于三个时 Checkbox 组更直接。

### 快捷键体系：可发现性与冲突处理

- **解决什么问题**：快捷键是效率工具型产品的核心加速器，但没人发现的快捷键等于没有，乱设的快捷键会误触甚至违反无障碍硬指标。
- **成熟做法**：
  - 同一个键在不同上下文承担不同职责，且**每页都能呼出当前页的快捷键清单**：GitHub 任意页面按 `?` 弹出该页可用快捷键的对话框 [7]。
  - 单键留给高频局部操作，且**只在对应焦点范围内生效**：Slack 的 E / T / Delete 等单键只在消息聚焦时触发 [9]；GitHub 的快捷键按站点 / 仓库 / 代码浏览 / 列表等区域分组 [7]。
  - 用**序列键**扩容（先 g 后 n 跳到通知 [7]），用**修饰键组合**承载全局命令：Slack ⌘/Ctrl+K 快速切换器、⌘/ 呼出快捷键面板 [9]；Notion ⌘/Ctrl+K 打开搜索、`/` 呼出块插入菜单、⌘/Ctrl+/ 编辑选中块 [8]。
  - **字符快捷键必须能被关闭或重映射**——WCAG 2.1.4（A 级）硬要求：纯字符快捷键要能关掉、能改绑修饰键、或仅在组件聚焦时生效；g+n 这类序列同样算字符快捷键；语音输入用户的风险是听写软件把语音转成模拟按键、造成意外触发 [6]。
  - GitHub 的无障碍设置允许禁用字符键快捷键、只保留带修饰键的——官方产品对 2.1.4 的直接落地 [7]。
  - 快捷键是加速通道不是唯一通道：每个快捷键都要有对应的可见按钮或菜单项（识别优于回忆，见 `references/states-and-feedback.md`）（判断）。
- **案例**：
  - GitHub → `?` 呼出上下文相关的快捷键对话框；g+字母 的站点级序列；无障碍设置可禁用字符快捷键 → [7]。
  - Slack → ⌘/ 打开快捷键面板；聚焦消息后的单键动作；官方不支持自定义快捷键 → [9]。
  - Notion → `/` 斜杠菜单把「记不住快捷键」变成「打字就能搜」；⌘/Ctrl+K 搜索 → [8]。
- **证据与研究**：WCAG 2.1.4 的理解文档给出了三条通过路线（关闭 / 重映射 / 仅聚焦时生效）与失败案例（语音输入意外触发）[6]；未读到快捷键数量与学习曲线的量化研究。
- **在 React + Ant Design 里怎么做**：写一个全局 `useHotkeys` hook（示例）：`keydown` 里先判断 `e.target` 是否 `input / textarea / [contenteditable]`，是则直接返回（不打字区）；序列键用带 1 秒超时的状态机；清单浮层用 Modal 或 Drawer，入口放在界面上（不要只靠 `?`）；按钮的 Tooltip 里展示快捷键。边界：不要劫持浏览器保留键（Ctrl/Cmd+S、Ctrl/Cmd+W、F5）；单键监听务必挂 `keydown` 并检查 `e.isComposing`，中文输入法组合键期间不触发（判断）。
- **常见做砸的方式**：
  - 页面任意处按单键直接触发删除 → 打字、语音输入都会误触，违反 WCAG 2.1.4 → 焦点门控 + 可关闭 [6][9]。
  - 快捷键只写进文档不进界面 → `?` / ⌘/ 的清单入口是最低成本的发现手段 [7][9]。
  - 改了快捷键不提示 → 至少在清单里标注变更（判断）。
- **什么时候不用**：低频后台页面不必造单键体系，给修饰键组合和清单入口就够。

### 右键上下文菜单

- **解决什么问题**：把当前对象的常用动作放到指针位置就近可达，同时键盘用户也有等效入口。
- **成熟做法**：
  - 菜单承载**一组动作**，不承载导航——APG 明确 menu 用于 actions/functions，混入导航项要非常小心 [3]。
  - 打开对话框的菜单项按惯例**加省略号**（"Save as …"），表示还有下一步 [3]。
  - 键盘行为按规范走：Esc 关闭菜单并把焦点还给打开它的元素；Tab 关闭菜单并把焦点移出；输入字符可按首字母跳转（type-ahead）[3]。
  - 作为按钮的菜单用 Enter/Space 打开、焦点落第一项，上箭头打开时落最后一项 [4]；上下文菜单也要有键盘唤起路径（如 Shift+F10 这类系统命令）[3]。
  - 禁用的菜单项**保持可聚焦但不可激活**（`aria-disabled`），屏幕阅读器用户才知道有这个功能 [3]。
  - 菜单出现在指针位置：antd Dropdown 的 `trigger` 支持 `contextMenu`，文档明确「弹出菜单位置会跟随右键点击位置变动」[13]。
- **案例**：
  - Slack → 右键消息弹出常用操作菜单，与聚焦后的单键动作是同一组 → [9]。
  - WAI-ARIA APG → Menu / Menu Button 两个模式定义焦点归还、Tab 行为与省略号约定 → [3][4]。
- **证据与研究**：未读到右键菜单使用率的量化研究；键盘路径要求来自 APG [3][4]。
- **在 React + Ant Design 里怎么做**：普通列表/树右键用 `Dropdown` + `trigger={['contextMenu']}`，`menu={{ items }}` 与工具栏共用一份 items 数据保证动作一致（判断）。画布场景 antd 只提供外壳：自己监听 `onContextMenu` + `preventDefault`，把点击坐标存入 state，用 Dropdown 或浮动面板定位到坐标处；注意 `autoAdjustOverflow` 默认开启，贴边会自动翻转 [13]。结构示例（示例）：

```tsx
const onContextMenu = (e: React.MouseEvent, node: CanvasNode) => {
  e.preventDefault();
  setMenu({ x: e.clientX, y: e.clientY, node });   // 打开时同步记录触发对象
};
<Dropdown open={!!menu} trigger={["contextMenu"]}
          menu={{ items: nodeActions(menu?.node) }}
          onOpenChange={(open) => !open && setMenu(null)}>
  <div className="canvas-layer" onContextMenu={onContextMenu} />
</Dropdown>
```

- **常见做砸的方式**：
  - 右键菜单里的动作和工具栏不一致 → 用户学了两套动作表 → 同一份动作定义渲染两处（判断）。
  - 只做右键没有替代入口 → 触屏与新用户发现不了 → 动作同时进「…」溢出菜单（判断）。
  - 菜单项点开后弹确认框再弹二级菜单 → 层级失控 → 扁平化到一级（判断）。
- **什么时候不用**：对象只有一两个动作时直接放按钮；移动端优先的产品右键没有意义，长按另做方案。

### 拖拽排序：把手、放置指示与键盘替代

- **解决什么问题**：重排序用拖拽最直觉，但拖拽对键盘、屏幕阅读器和触屏用户不友好，且「会落在哪」必须看得见。
- **成熟做法**：
  - **放置指示是必需品**：目标插入位置要有可见指示——Atlassian 的 Pragmatic drag and drop 把 drop indicator 列为配套的可选视觉输出，供跨产品统一 [16]。
  - **拖拽过程中自动滚动**：拖到容器边缘要持续滚动才能放到视野外——Atlassian 明确把 Automatic scrolling 列为能力之一 [16]。
  - **必须有无拖拽的替代路径**：WCAG 2.2 的 2.5.7（AA）要求「用拖拽完成的功能，可以用不拖拽的单指针操作完成」，官方示例就包括「可排序列表：点按项目后出现上移/下移控件」[5]。
  - 规范还特别指出**键盘等价不自动满足 2.5.7**，两者独立评估——即鼠标用户也需要可点击的替代控件 [5]。
  - **键盘移动用显式命令**：Notion 用 ⌘/Ctrl+Shift+方向键移动选中的块 [8]。
  - **修饰键改变拖拽语义要一致**：Notion 的 Alt+拖拽表示「拖拽但复制而非移动」[8]。
  - 实现库把「输入方式」抽象成 sensors：dnd-kit 的 sensors 概念覆盖鼠标、触摸、键盘三类输入，排序场景内建 Sortable 抽象 [17]。
- **案例**：
  - Notion → 块的拖拽移动、Alt+拖拽复制、⌘/Ctrl+Shift+方向键键盘移动 → [8]。
  - Atlassian（Trello 等）→ 开源 Pragmatic drag and drop：约 4.7kB 核心、drop indicator、自动滚动、以及给不能使用指针拖拽的用户准备的辅助技术操作流 → [16]。
  - dnd-kit → sensors（鼠标/触摸/键盘）与 Sortable 预设 → [17]。
- **证据与研究**：WCAG 2.5.7 的理解文档列出了地图平移加方向按钮、任务板加弹出菜单替代等七类示例，并给出失败技术 F108（不提供无拖拽替代即不达标）[5]；未读到放置指示样式的对比实验。
- **在 React + Ant Design 里怎么做**：antd 的 Table / List 没有内建拖拽排序，自实现的成熟路径是 dnd-kit 或 Atlassian Pragmatic drag and drop（两者都是无头库，视觉全部自己做）。自己做时三件套不能省：拖拽把手（`DragHandle` 限定可拖区域，避免与文本选择冲突，判断）、插入位置的指示线（绝对定位的一条 2px 高亮线）、每行的上移/下移按钮（同时满足键盘与 2.5.7 [5]）。面板分栏用 antd `Splitter`（5.21.0 起提供）。结构示例（示例）：

```tsx
// 列表行：把手 + 无拖拽替代（上/下移按钮），两个路径触发同一个 move 函数
<li className="row">
  <button className="drag-handle" aria-label={`拖拽移动 ${item.name}`} />
  <span>{item.name}</span>
  <Button size="small" onClick={() => move(item.id, -1)} icon={<ArrowUpOutlined />} />
  <Button size="small" onClick={() => move(item.id, +1)} icon={<ArrowDownOutlined />} />
</li>
```

- **常见做砸的方式**：
  - 整行可拖 → 双击选词、点击行进详情、拖拽三种手势互相打架 → 限定把手（判断）。
  - 只有拖拽没有替代控件 → 违反 WCAG 2.5.7 且触屏体验差 → 上移/下移按钮 [5]。
  - 拖拽没有放置指示 → 用户松手后才知道落到哪 → 指示线 + 目标行高亮 [16]。
  - 拖拽提交即生效且失败无反馈 → 把排序接口做成可重试，失败时顺序回滚并提示（判断）。
- **什么时候不用**：排序是低频操作时，上下移按钮就够了，拖拽是锦上添花；两三个固定区块之间不需要排序。

### 确认与撤销的分级：成熟产品的做法

- **解决什么问题**：什么操作配什么级别的确认与撤销——分级方法论（L1 可撤销 → L4 高危双轨）在 `references/states-and-feedback.md`，这里看成熟产品的证据与 Ant Design 落地。输入确认在表单场景的完整拆解（勾选后果 + 输入名称的两步流程）见 `references/cases/forms.md`。
- **成熟做法**：
  - **先给「紧急出口」再谈确认**：NN/g 对启发式 3 的解读是支持撤销与重做、让人能离开不想要的状态，顺畅的退出还会鼓励用户探索功能 [11]。
  - **撤销要可见且存活够久**：NN/g 批评把撤销塞进几秒就消失的 snackbar（如 Google Drive 的做法）限制了它的用处，建议把撤销放在用户预期找到它的位置（工具栏 / 菜单）配合快捷键 [11]。
  - **不可逆 + 大范围才升级到输入对象名确认**：GitHub 删除仓库要求输入仓库名，文档明示「will permanently delete … cannot be undone」，同时把后果列清楚 [10]。
  - **「永久」之外留恢复窗口**：GitHub 同一页说明部分已删除仓库可在 90 天内恢复——界面说「无法撤销」的产品层，底层仍有恢复通道兜底 [10]。
  - 撤销与确认的选择依据是「能不能延迟物理生效 × 影响范围」，不按感觉严不严重（判断，方法论见 `references/states-and-feedback.md` 的分级决策表）。
- **案例**：
  - GitHub → 删除仓库：输入对象名的强确认 + 文案写后果 + 90 天恢复窗口 → [10]。
  - Google Drive → snackbar 撤销（作为 NN/g 描述的案例转述：存活太短，限制用处）→ [11]。
- **证据与研究**：NN/g 启发式 3 专文：iOS 摇动撤销因「难发现」而长期少用——撤销设计的最大风险不是没有，而是不可发现 [11]。
- **在 React + Ant Design 里怎么做**：轻确认用 Popconfirm——官方定位就是「和 confirm 弹出的全屏居中模态对话框相比，交互形式更轻量」，支持 `title` + `description`（5.1.0 起）写后果 [14]；重确认用 `Modal.confirm`，破坏性动作把 `okButtonProps` 设为 danger，`autoFocusButton` 改成 `'cancel'`（默认聚焦 ok，破坏性确认应聚焦破坏性最低的按钮，依据见 `references/states-and-feedback.md` 键盘清单）[15]。注意 `Modal.confirm` 静态方法无法消费 Context（读不到动态主题），应使用 `App.useApp()` 提供的实例 [15]。输入对象名确认 antd 没有现成组件，用 Modal + Input 自己校验（判断）。示例（示例）：

```tsx
const { modal } = App.useApp();
modal.confirm({
  title: `删除项目「${project.name}」？`,
  content: "项目内 12 篇草稿与分享链接将一并删除，无法恢复。",
  okText: "删除", okButtonProps: { danger: true },
  autoFocusButton: "cancel",            // 焦点落在破坏性最低的一侧
  onOk: () => deleteProject(project.id), // 返回 Promise 时确认按钮自动进入 loading
});
```

- **常见做砸的方式**：
  - 所有删除都弹同一个「确定吗」→ 训练用户无脑点确定，真出事时确认形同虚设 → 按 L1-L4 分级（判断，见 `references/states-and-feedback.md`）。
  - 输入确认要求输入固定短语（如「DELETE」）→ 短语会被复制粘贴，输入对象名才能证明看清了要删什么（判断，与 `references/cases/forms.md` 的拆解一致）。
  - 撤销按钮随 toast 一起 3 秒消失 → 延长撤销 toast 的存活并保留回收站主通道 [11]。
- **什么时候不用**：高频低危操作（重命名、移动）不确认；能软删的对象一律走 L1 可撤销，不弹窗。

### 乐观更新与失败回滚

- **解决什么问题**：点赞、归档、移除这类小写操作，等服务器回来再更新界面会显得迟钝；乐观更新又引入「失败了界面怎么办」的新问题。
- **成熟做法**：
  - **立即呈现预期结果**，把网络往返藏起来：React 官方的 `useOptimistic` 就是为此设计——在 Action 进行期间展示临时值，完成时与真实状态在同一个渲染里收敛 [12]。
  - **失败自动回滚是框架默认**：`useOptimistic` 的行为是「Action 抛错时 Transition 结束，若真实值未更新，界面回到乐观更新之前的样子」，官方删除示例里被删的项「自动重新出现在列表中」[12]。
  - **回滚之后要给解释**：官方示例在 catch 里 `setError(e.message)` 展示失败原因——回滚恢复界面，错误提示解释原因，两者缺一不可 [12]。
  - **快照回滚是通用模式**：TanStack Query 的乐观更新配方是 `onMutate` 里取消进行中的查询 → 快照旧值 → 写入乐观值并返回快照；`onError` 用快照恢复；`onSettled` 无条件失效查询重新拉取兜底 [18]。
  - 乐观期间要有「未落库」的视觉线索（行内 spinner、降透明度），完成或回滚后移除（判断）。
- **案例**：
  - React 官方文档 → 点赞按钮示例：点击立即显示已赞，请求返回后与服务器结果对齐 [12]。
  - TanStack Query → 官方指南的 todos 乐观更新配方（取消查询 / 快照 / 回滚 / 失效重拉）→ [18]。
- **证据与研究**：未读到乐观更新对感知速度影响的公开 A/B 数据；框架行为以两份官方文档为准 [12][18]。
- **在 React + Ant Design 里怎么做**：小状态用 React 19 `useOptimistic`（结构示例，示例）：

```tsx
const [optimisticDone, setOptimisticDone] = useOptimistic(done);
const toggle = () => startTransition(async () => {
  setOptimisticDone(!optimisticDone);          // 立即勾上
  try { await updateTodo(id, !optimisticDone); }
  catch (e) { message.error("保存失败，已恢复"); } // 自动回滚后解释原因
});
```

  列表级用 TanStack Query 的快照配方 [18]；错误提示用 `message`（回执）或 `notification`（需要停留与重试入口时），容器选择见 `references/states-and-feedback.md`；失败后的恢复体验在 `references/cases/feedback-and-recovery.md` 展开。边界：乐观更新只用于「失败可恢复」的操作——支付、权限变更、外部生效的动作不要乐观（判断）；并发多次操作时乐观值要用函数式更新，避免基于过期副本计算 [12]。
- **常见做砸的方式**：
  - 乐观更新后不处理失败 → 用户以为已保存，实际没有 → onError 回滚 + 提示 [18]。
  - 失败后只回滚不解释 → 界面恢复了但用户不知道刚才发生了什么 → catch 里给 message [12]。
  - 把乐观更新用到强校验写路径上 → 权限、额度、发布类操作必须等服务器结果（判断）。
- **什么时候不用**：操作本身快于感知（< 0.1 秒本地接口）不需要乐观；失败概率高或后果不可逆的操作不乐观。

## 什么情况下不该照搬

- 单键快捷键、右键菜单、拖拽是桌面工具型产品的惯例，搬到移动端优先的产品前要重新设计输入方式（判断）。
- 快捷键数量不是越多越好：先覆盖高频路径，清单能被 `?` / ⌘/ 呼出即可 [7][9]。
- 输入对象名的强确认（GitHub 式）只用于不可逆且影响面大的低频操作，日常操作用它就是骚扰 [10]。

## 来源

- [1] [doc] https://www.w3.org/WAI/ARIA/apg/patterns/listbox/ —— Listbox 模式：焦点与选中分离、多选两套键位模型（Space/Shift/Ctrl+A）、aria-selected 与 aria-multiselectable、type-ahead 建议。
- [2] [doc] https://www.w3.org/WAI/ARIA/apg/patterns/grid/ —— Grid 模式：roving tabindex、方向键移动焦点不换行、Enter/F2 进入编辑 Esc 恢复导航、每个可交互单元格可聚焦的原因。
- [3] [doc] https://www.w3.org/WAI/ARIA/apg/patterns/menu/ —— Menu 模式：Esc 关闭并归还焦点、Tab 关闭并移出、type-ahead、Shift+F10 唤起上下文菜单、禁用项可聚焦、省略号约定、菜单用于动作集。
- [4] [doc] https://www.w3.org/WAI/ARIA/apg/patterns/menu-button/ —— Menu Button 模式：Enter/Space 打开焦点落第一项、上箭头落最后一项、aria-haspopup 与 aria-expanded。
- [5] [doc] https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html —— WCAG 2.2 SC 2.5.7：拖拽功能必须有非拖拽的单指针替代、键盘等价不自动满足、可排序列表的上移/下移控件示例、失败技术 F108。
- [6] [doc] https://www.w3.org/WAI/WCAG22/Understanding/character-key-shortcuts.html —— WCAG 2.2 SC 2.1.4：字符快捷键可关闭/重映射/仅聚焦时生效、序列键也算字符快捷键、语音输入误触背景。
- [7] [doc] https://docs.github.com/en/get-started/accessibility/keyboard-shortcuts —— GitHub 快捷键文档：`?` 呼出当前页清单、按区域分组、g+n 序列键、无障碍设置可禁用字符快捷键。
- [8] [doc] https://www.notion.com/help/keyboard-shortcuts —— Notion 快捷键文档：块多选（⌘/Ctrl+Shift+点击、Shift+点击区间）、⌘/Ctrl+Shift+方向键移动块、Alt+拖拽复制、`/` 斜杠菜单、⌘/Ctrl+K 搜索。
- [9] [doc] https://slack.com/help/articles/201374536-Slack-keyboard-shortcuts —— Slack 快捷键文档：⌘/ 呼出快捷键面板、⌘K 快速切换器、聚焦消息后的单键动作（E/T/Delete 等）、右键菜单、不支持自定义快捷键。
- [10] [doc] https://docs.github.com/en/repositories/creating-and-managing-repositories/deleting-a-repository —— GitHub 删除仓库文档：要求输入仓库名确认、cannot be undone 与后果说明、部分仓库 90 天内可恢复。
- [11] [doc] https://www.nngroup.com/articles/user-control-and-freedom/ —— NN/g 启发式 3 专文：紧急出口与撤销、Google Drive snackbar 撤销存活太短的反面描述、iOS 摇动撤销难发现、撤销放在预期位置。
- [12] [doc] https://react.dev/reference/react/useOptimistic —— React useOptimistic：Action 期间展示临时值、失败自动回滚并恢复原界面、catch 展示错误、点赞示例与并发更新建议。
- [13] [doc] https://ant.design/components/dropdown-cn —— antd Dropdown：trigger 支持 contextMenu 且菜单位置跟随右键点击点、placement 默认 bottomLeft、autoAdjustOverflow 默认开启。
- [14] [doc] https://ant.design/components/popconfirm-cn —— antd Popconfirm：官方定位比全屏居中确认对话框更轻量、title/description/okText/disabled 等 props、placement 默认 top。
- [15] [doc] https://ant.design/components/modal-cn —— antd Modal：Modal.confirm 的 autoFocusButton 默认 ok、maskClosable 默认 false、静态方法无法消费 Context 需用 App.useApp、okButtonProps 可设 danger。
- [16] [doc] https://atlassian.design/components/pragmatic-drag-and-drop/about —— Atlassian Pragmatic drag and drop：性能定位与约 4.7kB 核心、drop indicator 视觉输出、自动滚动、辅助技术操作流。
- [17] [doc] https://dndkit.com/ —— dnd-kit：TypeScript 拖拽工具包、sensors 覆盖鼠标/触摸/键盘输入、Sortable 抽象与可扩展架构。
- [18] [doc] https://tanstack.com/query/latest/docs/framework/react/guides/optimistic-updates —— TanStack Query 乐观更新指南：onMutate 取消查询/快照/写乐观值、onError 快照回滚、onSettled 失效重拉兜底。

## 未核实

- Gmail「撤销发送」的设置档位（5-30 秒）与交互细节：本机打不开 support.google.com，未核对一手来源，未写入正文。
- Linear 官方的快捷键文档页面：未能打开核实，未写入正文。
- Slack 消息删除后带撤销按钮的具体行为：凭使用印象成立，未核对一手来源。
