# 编辑器与画布案例：工具栏、属性面板、缩放平移、吸附对齐、图层树、命令面板、自动保存与协同

> **分工**：键盘可达清单、焦点管理、颜色角色这些**通用方法论**在 `references/states-and-feedback.md`；应用级导航壳与通用命令面板模式在 `references/cases/navigation.md`；设计工具参考词汇表在 `references/design-tools.md`。本文回答编辑器与画布类界面的成熟做法：Figma、VS Code 这些产品实际怎么做、证据是什么、在 React + Ant Design 里怎么落地（Ant Design 只提供外壳，画布内核要自己选型）。

### 工具栏与工具状态

- **解决什么问题**：画布产品靠「当前处于哪个工具」决定指针行为，用户必须随时知道当前工具是什么、怎么换、怎么临时借用另一个工具。
- **成熟做法**：
  - 工具栏按「选择类 → 创建类 → 绘制类 → 注释类」分组陈列，每个工具一个图标按钮：Figma 的工具栏列出 Move（含 Hand/Scale）、Region（Frame/Section/Slice）、Shape、Pen、Pencil、Text、Comment 等组，官方描述它是「交互与添加对象的枢纽」[1]。
  - 当前工具用激活态常驻显示：Figma 文档说明「Move tool is enabled by default」、形状创建时「Rectangle tool is selected by default」——工具是持久状态，不是一次性命令 [1]。
  - 高频工具配单键快捷键，且文档直接写在对应工具段落里（Figma 文本工具段落写「press T to add text layers」、Dev Mode 是 Shift+D）[1]。
  - **临时借用工具**：按住空格临时切到 Hand 平移、松开回到原工具——Figma 官方写明「press and hold the space bar to temporarily activate the Hand tool」[1]。
  - 快捷键在界面上持续可学：Figma 的快捷键面板可从「Help and resources」菜单打开（或 ⌘⇧?），面板按类别分页、高亮已用过的快捷键，且打开后可以继续工作 [2]。
  - 工具的可用性随权限变化：Figma 说明「Most tools in the toolbar require edit access to the file」——只读用户的工具栏自动降级 [1]。
- **案例**：
  - Figma → 工具栏分组 + 默认激活 Move + 空格临时 Hand + 快捷键面板 → [1][2]。
  - Figma（键盘可达）→ 面向键盘用户的「Keyboard box selection」工具默认开启且不可禁用；文档同时明示「some functionality can only be performed using a mouse or trackpad」——键盘覆盖是部分而非全部，这一点公开说清 [2]。
- **证据与研究**：未读到工具栏分组方式的对比研究。
- **在 React + Ant Design 里怎么做**：antd 没有画布工具栏组件；工具组用一组 Button + 图标，激活态按 `references/states-and-feedback.md` 的持久切换约定做（`aria-pressed` + 选中底色，不用 primary 实底）。临时工具（空格平移）是 window 级 keydown/keyup 状态，注意输入框聚焦时跳过（判断）。结构示例（示例）：

```tsx
const [tool, setTool] = useState<Tool>("move");
<Tooltip title={`框选工具 (F)`}>
  <Button aria-pressed={tool === "select"} onClick={() => setTool("select")}
          icon={<SelectOutlined />} className={cx(tool === "select" && "tool-active")} />
</Tooltip>
```

- **常见做砸的方式**：
  - 工具按钮点击后没有任何激活标记 → 用户不知道现在拖动是画框还是平移 → `aria-pressed` + 常驻高亮（判断）。
  - 快捷键只写在文档不进 Tooltip → 参考 Figma「hover 一个设置就能看到快捷键」的做法 [2]。
  - 把临时工具做成切换式的 Hand 锁定 → 空格是按住即用、松手即回，切换式会让用户卡在平移模式（判断）。
- **什么时候不用**：只有两三个动作（选择/移动）的简单画布不需要工具状态机，一个常驻指针就够。

### 属性面板（检查器）

- **解决什么问题**：选中对象后在哪看和改它的属性；面板宽度、分栏与属性排布决定编辑效率。
- **成熟做法**：
  - 属性面板放主区右侧、只显示选中对象可编辑的属性（Figma 的属性在右侧栏，视图选项也在右侧栏的菜单里 [3]——属性与视图同侧分层）。
  - 面板宽度可拖拽、可给最小最大值：antd Splitter 的使用场景写明「当需要自由拖拽调整各区域大小」「当需要指定区域的最大最小宽高时」，Panel 支持 `min/max/defaultSize/collapsible/resizable` [4]。
  - 分隔条键盘可操作是规范要求：APG Window Splitter 模式定义左右/上下箭头移动分隔条、Enter 折叠主面板、`role="separator"` + `aria-valuenow` 表达位置 [5]。
  - 属性控件用受控组件实时写回画布，数值输入支持方向键微调（判断）；面板为空时显示环境属性或留白说明，不要塞满（判断）。
- **案例**：
  - Figma → 属性与视图选项集中在右栏，缩放百分比也在右栏顶部 [3]。
  - antd Splitter → 官方场景即「分割区域 + 拖拽调宽 + min/max」，`onResize` / `onCollapse` 事件可同步布局状态 → [4]。
  - WAI-ARIA APG → Window Splitter 的键盘行为表 [5]。
- **证据与研究**：未读到左右栏占比的公开研究。
- **在 React + Ant Design 里怎么做**：布局用 `<Splitter><Splitter.Panel defaultSize="240" min="180" max="400">画布</Splitter.Panel><Splitter.Panel defaultSize="280" min="240">属性表单</Splitter.Panel></Splitter>`（示例）[4]；属性表单用 antd Form 受控绑定选中对象，字段按对象类型条件渲染。边界：antd Splitter 是指针拖拽优先，键盘调整分隔条要按 APG 模式自己补（Splitter 文档未声明键盘行为 [4]），或至少给面板折叠按钮提供键盘路径 [5]；属性面板内容随选中变化频繁重建时注意 Form 实例复用，避免丢焦点（判断）。
- **常见做砸的方式**：
  - 面板固定宽度不能收 → 小屏上画布被挤到不可用 → min/max + collapsible [4]。
  - 所有属性永远全列出来 → 按选中对象的类型只显示有效属性，无效属性禁用并说明（判断）。
  - 数值输入不支持方向键微调与单位 → 高频属性每次都要手打完整数值（判断）。
- **什么时候不用**：属性少于三个时用 Popover 就地编辑，不养一个常驻面板。

### 画布：缩放、平移与框选

- **解决什么问题**：无限画布上用户要在「看清全局」和「操作细节」之间流畅切换，还要能一次框住一批对象。
- **成熟做法**：
  - **缩放有键盘快捷键与预设档**：Figma 的缩放快捷键是 Shift + / Shift −，「Zoom to fit: Shift 1」「Zoom to selection: Shift 2」，缩放百分比可手输或选预设；打开文件时默认 Zoom to fit [3]。
  - **触控板手势与鼠标滚轮并存**：双指张合缩放、⌘/Ctrl + 滚轮缩放 [3]。
  - **临时平移不换工具**：空格按住切 Hand [1]——平移是高频借用的临时态。
  - **框选（marquee）与单选并存**：Figma 提供键盘驱动的框选工具「Keyboard box selection」且默认开启 [2]；鼠标框选是空白处按下拖动（判断）。
  - **视图状态按文件 + 标签页生效**：「Zoom changes only apply in the current tab for that file」[3]。
  - 视图选项（吸附、像素网格、协作光标显隐等）集中在右栏一个菜单里管理 [3]。
- **案例**：
  - Figma → Shift+1/2 拟合与选区缩放、手输百分比、触控板手势、视图选项菜单 → [3]。
  - tldraw → 开源画布 SDK，文档把「Camera system / Snapping / Selection / Tools / Culling」列为独立特性章节，Editor API 可编程执行 `zoomToSelection` 等操作——自研画布的参考实现 [6]。
- **证据与研究**：未读到缩放档位粒度的公开研究。
- **在 React + Ant Design 里怎么做**：Ant Design 只提供外壳（Splitter 布局、按钮），缩放/平移/框选的几何全部自实现或用成熟库。自实现要点（判断）：用 `transform: translate(x,y) scale(k)` 表达相机状态，缩放围绕指针位置换算原点；框选用起点/终点矩形与对象包围盒求交。边界：滚轮默认缩放还是滚动要跟随同类产品惯例并在首用时提示；触屏双指手势要 `touch-action: none` 防止页面跟着滚（判断）。
- **常见做砸的方式**：
  - 缩放没有键盘路径也不给「适应窗口」按钮 → Shift+1 / Shift+2 这两个拟合快捷键是最高频的缩放入口 [3]。
  - 框选把背景点击当成「取消选中」之外还改了相机 → 三种手势（点击选、拖动框选、滚轮缩放）要严格按按下位置与修饰键分流（判断）。
  - 缩放后线宽图标不随之变化导致视觉噪声 → UI 层与内容层分开渲染（判断）。
- **什么时候不用**：对象总数少且固定（单个表单画板）不需要无限画布，滚动容器就够。

### 对齐与吸附

- **解决什么问题**：手动摆对象永远歪，吸附让相邻元素自动对齐、等距，但要可控——拖到哪吸到哪、怎么关掉、吸附提示是什么。
- **成熟做法**：
  - 吸附开关放在视图菜单里，是可切换的选项：Figma 的 Zoom/view options 菜单里有「Snap to pixel grid」「Pixel grid」「Layout guides」等独立开关 [3]。
  - 成熟画布库把吸附做成独立特性：tldraw 文档有专门的 Snapping 章节，与 Selection、Handles 等并列——吸附是几何系统的一部分而不是渲染附属 [6]。
  - 吸附目标是「相邻对象 + 画布/框架边界 + 等距分布」三类（判断，通行做法）；吸附激活时要给可见提示（对齐线/等距标注），松手提示即消失（判断）。
  - 精确对位给数值兜底：吸附解决「差不多」，X/Y 坐标输入与对齐命令（左对齐、分布）解决「精确」（判断）。
- **案例**：
  - Figma → 视图菜单中的 Snap to pixel grid 等开关 → [3]。
  - tldraw → Snapping 独立特性章节，Editor API 可编程控制 → [6]。
- **证据与研究**：未读到吸附阈值大小的公开研究。
- **在 React + Ant Design 里怎么做**：吸附逻辑自实现（判断）：拖动时把候选边的坐标差与阈值（随缩放比例缩放）比较，命中则改写目标坐标并渲染 1px 对齐线；按住修饰键（如 Ctrl/⌘）临时禁用吸附，反向于默认状态。边界：吸附只改「松手位置」，不改变拖动过程中的指针跟随——否则手感发涩（判断）；参考 tldraw 的 Snapping 章节与开源实现的阈值设定 [6]。
- **常见做砸的方式**：
  - 吸附无提示线 → 用户不知道为什么松手后对象「自己动了」 → 命中即渲染对齐线（判断）。
  - 吸附无法关闭 → 精确摆放成了对抗系统 → 视图菜单给开关 + 修饰键临时反悔 [3]。
  - 吸附阈值写死像素 → 缩小时吸附太强、放大时吸附太弱 → 阈值乘以缩放系数（判断）。
- **什么时候不用**：表单式的固定布局界面没有自由摆放，吸附无从谈起。

### 图层面板与对象树

- **解决什么问题**：画布对象互相遮挡，用户需要一个按层级组织的树来选择、命名、排序对象——尤其被遮挡或锁定的对象。
- **成熟做法**：
  - 树反映画布的父子与叠放结构：Figma 把子对象嵌套在父级 group/frame 下展示，新图层出现在列表顶部；每类对象有专属图标（Frame/Group/Text/Shape 等）[7]。
  - **折叠语义服务选择**：Figma 的「Collapse layers」会收起全部展开层「except for your selection」——收起时保住当前选中不被藏起来 [7]。
  - 键盘行为按 APG Tree 模式：右箭头展开（焦点不动）或进入第一个子节点、左箭头收起或回到父节点、上下移动、Enter 激活、type-ahead 按 label 跳转，多选树与列表同样的 Space/Shift 组合 [8]。
  - 树内可以选中画布上不可选的对象：Figma 明确「You can still select a locked layer in the Layers Panel or adjust any properties」——面板是绕过遮挡与锁定的后门 [9]。
  - 全文搜索与替换深入图层内容（Figma 的 Find 可搜文本、图片、组件并支持批量替换文本）[7]。
  - 侧栏宽度可拖拽调整 [7]。
- **案例**：
  - Figma → 左侧栏图层树 + 类型图标 + 折叠保选中 + 锁定对象仍可在面板选择调整 → [7][9]。
  - WAI-ARIA APG → Tree 模式的完整键位与 `aria-expanded / aria-selected` 要求（`aria-selected` 与 `aria-checked` 二选一）[8]。
- **证据与研究**：未读到图层树 vs 画布直接选择的使用占比研究。应用级树形导航（目录树、懒加载）的展开收起与懒加载细节见 `references/cases/navigation.md`，对象树复用同一键盘模型但服务画布语义。
- **在 React + Ant Design 里怎么做**：antd `Tree` 组件承担展示层（`treeData` 映射对象树、`selectedKeys` 受控、`titleRender` 自定义名称与锁定图标），展开收起用 `expandedKeys` 受控并实现「折叠保留选中」（折叠后自动展开选中项的祖先链，判断）；重命名用 `titleRender` 里的受控 Input，入口给铅笔按钮（命名可编辑要求见 `references/user-flows.md`，判断）。边界：antd Tree 自带的键盘行为未在其文档中逐条声明，按 APG Tree 键位表走查一遍再上线 [8]；节点几千个时开虚拟滚动（判断）。
- **常见做砸的方式**：
  - 树与画布选中不同步 → 两边状态应单向同步（画布选择是源，树跟随滚动定位）（判断）。
  - 折叠时把选中项一起藏掉 → Figma 折叠「except for your selection」[7]。
  - 锁定对象在面板里也动不了 → 锁定的意义是画布防误触，属性编辑仍应开放 [9]。
- **什么时候不用**：对象少于十个且从不遮挡的界面（简单图表）不需要图层树。

### 编辑器命令与快捷键：命令面板与快捷键面板

- **解决什么问题**：编辑器命令几百个，快捷键背不完——导航级的命令面板通用模式（打开即聚焦、`?` 求助、命令与跳转分离）在 `references/cases/navigation.md`；本文补编辑器特有的部分：AI 动作进面板、快捷键面板常驻可学。
- **成熟做法**：
  - **命令面板收录全部命令**：VS Code 命令面板 ⌘⇧P，「you have access to all functionality within VS Code, including keyboard shortcuts」[10]。
  - **AI 动作与普通命令并列进面板**：Figma 的 actions menu 用 ⌘/Ctrl+K 打开，内含 AI 工具（生成设计、重命名图层、替换内容、生成图片）、常用操作、资产搜索与插件四个区域 [11]。
  - **关键词搜索过滤**：Figma 面板「Type relevant keywords into the Search field」，输入 align 即筛出对齐动作 [11]。
  - **快捷键面板是独立入口**：Figma 的快捷键面板从帮助菜单或 ⌘⇧? 打开，分页分组、高亮已用过的快捷键、可以边工作边开着 [2]。
  - 快捷键提示随使用浮现：Figma「many shortcuts appear when you hover over a setting」[2]。
- **案例**：
  - VS Code → ⌘⇧P 命令面板 + `?` 列输入模式 + 键盘等可达声明 → [10]。
  - Figma → ⌘K actions menu（含 AI 动作区）+ 快捷键面板（分页、高亮已用、可边用边开）→ [2][11]。
- **证据与研究**：未读到命令面板对命令使用分布影响的公开研究。
- **在 React + Ant Design 里怎么做**：通用面板骨架（Modal + Input + List + 键盘导航）见 `references/cases/navigation.md` 的落地代码；编辑器侧的增量是命令表设计：每条命令带「标题 / 关键词别名 / 快捷键 / 适用上下文 / 执行函数」，同一张表同时渲染右键菜单与工具栏——单一事实源（判断）。结构示例（示例）：

```tsx
const commands: Command[] = [
  { id: "alignLeft", title: "左对齐", alias: ["align", "left"], shortcut: "⇧A",
    when: (sel) => sel.length > 1, run: alignLeft },
  { id: "rename", title: "AI 重命名图层", alias: ["ai", "rename"], run: aiRename },
];
// 面板按 when 过滤当前上下文可用命令；执行后关闭面板并回焦画布
```

  边界：面板要 Esc 关闭、上下键选择、Enter 执行（沿用 `references/states-and-feedback.md` 的浮层键盘清单）；禁用命令保持可见但不执行（判断）。
- **常见做砸的方式**：
  - 命令面板只收录「菜单里有的」命令 → VS Code 的标准是全部功能 [10]，把深藏的调试命令也放进去。
  - 搜索只匹配标题不匹配关键词 → 给命令配别名与同义词（判断）。
  - 打开面板丢焦点、关闭后焦点没还给画布 → 按浮层键盘清单归还焦点（判断）。
- **什么时候不用**：命令少于二十个的页面，导航菜单加快捷键提示就够，不要为仪式感加 ⌘K。

### 自动保存与版本对比

- **解决什么问题**：编辑器改动手脚密集，保存时机、历史版本与「改坏了退回去」的体验决定用户敢不敢大胆改。
- **成熟做法**：
  - **保存全自动 + 周期性检查点**：Figma「records a new checkpoint every 30 minutes and keeps the current version up to date with your file changes」，断网或崩溃时也会补存检查点 [12]。
  - **命名版本是显式动作，有自己的快捷键**：Figma 用 Ctrl/Cmd+Alt+S 创建并命名版本（标题、描述），把「重要时刻」和「自动检查点」分开 [12]。
  - **恢复是非破坏的**：Figma 明确 restore 是「non-destructive action」——恢复旧版本后当前版本仍在历史里，且恢复动作本身会生成两个自动检查点（恢复前 + 恢复后）[12]。
  - **历史可看可取不可删**：可以浏览旧版本画布快照、复制导出资产，但「It's not possible to remove checkpoints from the file's history」[12]。
  - **历史保留时长是订阅档位的一部分**：Starter 档位只有 30 天历史，付费档位全量保留 [12]。
  - 未保存态的常驻标记与自动保存策略（何时落盘）见 `references/cases/feedback-and-recovery.md` 与 `references/cases/forms.md`——本文不重复。
- **案例**：
  - Figma → 30 分钟自动检查点 + ⌘⌥S 命名版本 + 非破坏恢复 + 历史不可删 → [12]。
  - tldraw → 内建 undo/redo 与 `persistenceKey` 本地持久化（跨标签页恢复），是自研编辑器保存层的参考实现 [6]。
- **证据与研究**：未读到自动保存频率与用户信任的公开研究。
- **在 React + Ant Design 里怎么做**：保存层自实现：内容变更进防抖队列（示例：800 毫秒示例取值）批量 PATCH，成功后更新「已保存」状态点（见 `references/cases/feedback-and-recovery.md`）；版本快照在服务端落历史表，UI 提供「历史版本」抽屉（antd Drawer + Timeline 列检查点）与「查看此版本」的只读预览。结构示例（示例）：

```tsx
const save = useMemo(() => debounce(async (doc: Doc) => {
  await api.putDoc(doc);           // 失败时保存状态转 error，正文不动
  setSaveState("saved");
}, 800), []);
// 版本恢复：POST /restore 后当前版本入历史，界面回到「已保存」而不是清空编辑器
```

  边界：恢复必须走服务端并把恢复前状态留档（学 Figma 的双检查点 [12]）；多人同时编辑时的合并策略要先于版本功能设计（判断）。
- **常见做砸的方式**：
  - 恢复 = 直接覆盖当前内容 → 丢失的是「恢复之后才想起要的东西」 → 恢复前自动存检查点 [12]。
  - 自动保存每次击键都发请求 → 防抖 + 脏标记合并（判断）。
  - 历史记录只能整文件回滚不能浏览 → 「看快照 + 抽资产」比「一键回滚」更高频 [12]。
- **什么时候不用**：一次性导入的配置页不需要版本历史；内容价值低、重做成本小的工具可以只做撤销栈。

### 协同编辑：在线状态与协作光标

- **解决什么问题**：多人同时编辑时，用户要知道谁在线、谁在动哪、以及怎么跟上别人的视角——同时不被视觉噪声淹没。
- **成熟做法**：
  - **光标带名字常驻显示**：Figma 默认显示协作者的名字与光标，「names and cursors appear next to collaborators' canvas locations」[3]。
  - **显示数量有上限**：Figma 与 FigJam「will only show up to 200 multiplayer cursors」同时显示；被跟随的人的光标不计入上限——用上限防止大房间变成光标海洋 [13]。
  - **参与规模有明确的容量声明**：单文件 500 名参与者、200 人可同时编辑，超过后新进来的人看到静态版本——容量与降级行为都是官方口径 [13]。
  - **跟随模式（follow）做成一键入口**：点菜单栏的头像即可跟随该用户视角；被跟随者的光标对所有人强制可见 [13]。
  - **光标显隐交给用户**：视图选项菜单里可开关协作光标（快捷键 ⌘⌥\）——演示、录屏时需要干净画布 [3]。
- **案例**：
  - Figma → 名字光标常驻、200 上限、500/200 容量、头像一键跟随、显隐开关 → [3][13]。
  - tldraw → `@tldraw/sync` 提供实时协作与「live cursors, user names, viewport following, cursor chat」，自研协同画布的参考实现 [6]。
- **证据与研究**：未读到光标数量对协作体验影响的公开研究；上限值以 Figma 官方文档为准 [13]。
- **在 React + Ant Design 里怎么做**：协同传输与状态合并不在 Ant Design 范围内，成熟路径是现成协同层（tldraw sync [6]，或 Yjs / Liveblocks 类库，判断）；界面层落地：协作者头像列在顶栏（Avatar.Group + Tooltip 名字），画布上远端光标是独立的 absolutely-positioned 图层（名字标签 + 光标图形），带平滑插值（判断）。边界：离线成员的头像置灰并标「离线」（在线状态的区分要不止颜色，判断）；远端用户正在编辑的区域给浅色「他人选中」描边并带名字——与自己的选中（描边 + 操作把手）在视觉上分开（判断，规则见 `references/states-and-feedback.md` 颜色角色）。
- **常见做砸的方式**：
  - 只显示彩色光标没有名字 → 多人彩色光标无法区分是谁 → 名字随光标常驻 [3]。
  - 无上限渲染所有协作者光标 → 大房间性能与可读性双输 → 上限 + 聚合，学 Figma 的 200 上限 [13]。
  - 「跟随」没有退出入口或退出后不提醒 → 跟随态要有明显的「正在跟随 X」指示与一键退出（判断）。
- **什么时候不用**：单人工具不需要 presence；异步协作（评论制）用评论与通知代替光标。

### 选中、悬停、锁定三类视觉状态的区分

- **解决什么问题**：画布对象同时存在「可点的」「正被操作的」「不许动的」三种语义，视觉混用会让误操作率飙升。
- **成熟做法**：
  - **悬停 = 预告可交互**：指针悬停给出轻度反馈，帮助指针定位目标但不改变状态（判断；Figma 的工具与设置 hover 时显示快捷键同属 hover 反馈 [2]）。
  - **选中 = 操作目标，配把手**：选中对象用描边 + 尺寸把手表达「当前操作对象」，与 `aria-selected` 程序化状态对应（APG Grid/List 模式：选中是显式状态，与 DOM 焦点分离 [14]）。
  - **锁定 = 画布内不可交互，但面板内仍可选可改属性**：Figma 明确锁定后「you can't interact with or move it around in the canvas」，而「You can still select a locked layer in the Layers Panel」——锁定降低误触，不冻结编辑 [9]。
  - **锁定态要有专属图标**：Figma 的锁定层在图层旁显示挂锁图标 [9]；解锁入口在右键菜单与图层面板 [9]。
  - **锁定有专属快捷键**：Shift+⌘/Ctrl+L 一键锁定/解锁 [9]。
  - 三态的颜色与线型分别取自不同 token（悬停底色 / 选中描边 / 禁用透明度），不能共用同一个高亮（判断，角色划分见 `references/states-and-feedback.md`）。
- **案例**：
  - Figma → 锁定行为与挂锁图标、Shift+⌘/Ctrl+L 快捷键、右键解锁 → [9]。
  - WAI-ARIA APG → 焦点与选中分离、`aria-selected` 表达选中 → [14]。
- **证据与研究**：未读到三态视觉差异阈值的公开研究。
- **在 React + Ant Design 里怎么做**：自研画布对象渲染三套样式类（示例）：`is-hovered`（0.1 秒过渡的底色）、`is-selected`（2px 描边 + 8 个把手 + `aria-selected`）、`is-locked`（挂锁角标 + `pointer-events: none` 但保留面板路径）；键盘焦点的对象再加焦点框（第四态，透明度虚线，判断）。锁定快捷键与右键菜单共用同一命令表（判断）。
- **常见做砸的方式**：
  - 悬停样式和选中一样重 → 用户分不清「碰到了」还是「选中了」 → 悬停只用底色微变，描边与把手留给选中（判断）。
  - 锁定对象在画布上毫无提示 → 没挂锁标识时用户反复点击以为坏了 → 挂锁角标 [9]。
  - 锁定做成「完全只读」连属性面板都不给改 → 超出防误触的本意 [9]。
- **什么时候不用**：无遮挡、无共享编辑的简单画布可以省锁定态，保留选中与悬停两态即可。

## 什么情况下不该照搬

- Figma 的 200 光标上限、500 参与者容量是它自己服务端能力的声明，自研产品应按自己的并发能力定容量并公开降级行为，不照抄数字 [13]。
- 30 分钟检查点、订阅档位 30 天历史这类数值是产品决策不是规范，取值按自己业务定 [12]。
- 画布产品普遍「部分功能仅鼠标可用」——Figma 公开声明这一点 [2]；如果你的产品定位包含键盘完整可达，不要拿这句话当借口。

## 来源

- [1] [doc] https://help.figma.com/hc/en-us/articles/360041064174-Access-design-tools-from-the-toolbar —— Figma 工具栏：工具分组陈列、Move 默认启用、工具段落的单键快捷键、空格临时切 Hand、工具需要编辑权限。
- [2] [doc] https://help.figma.com/hc/en-us/articles/360040328653-Use-Figma-products-with-a-keyboard —— Figma 键盘支持：快捷键面板（帮助菜单 / ⌘⇧?）、面板分页高亮、hover 显示快捷键、默认开启的键盘框选工具、部分功能仅鼠标可用的声明。
- [3] [doc] https://help.figma.com/hc/en-us/articles/360041065034-Adjust-your-zoom-and-view-options —— Figma 缩放与视图：Shift+/−、Shift+1 fit、Shift+2 选区缩放、手输百分比、触控板与 ⌘+滚轮、光标名字随位置显示、光标显隐开关与 ⌘⌥\、Snap to pixel grid 等视图开关、视图按文件+标签页生效。
- [4] [doc] https://ant.design/components/splitter-cn —— antd Splitter：自由拖拽调整与 min/max 场景、Panel 的 size/defaultSize/min/max/collapsible/resizable、onResize/onCollapse、orientation 默认 horizontal。
- [5] [doc] https://www.w3.org/WAI/ARIA/apg/patterns/windowsplitter/ —— APG Window Splitter：方向键移动分隔条、Enter 折叠主面板、role=separator 与 aria-valuenow/min/max。
- [6] [doc] https://tldraw.dev/docs —— tldraw 文档：React 无限画布 SDK、Camera/Snapping/Selection/Tools/Culling 特性章节、Editor 可编程 API（zoomToSelection）、persistenceKey 本地持久化、@tldraw/sync 的 live cursors/user names/viewport following。
- [7] [doc] https://help.figma.com/hc/en-us/articles/360039831974-Explore-the-navigation-bar-and-left-sidebar —— Figma 左侧栏：图层树嵌套结构、新层在列表顶部、类型图标、Collapse 保留选中、Find 搜索与批量替换、侧栏宽度可拖拽。
- [8] [doc] https://www.w3.org/WAI/ARIA/apg/patterns/treeview/ —— APG Tree：左右箭头展开收起语义、上下移动、Enter 激活、type-ahead、多选键位、role=tree/treeitem、aria-expanded 与 aria-selected/checked 二选一。
- [9] [doc] https://help.figma.com/hc/en-us/articles/360041596573-Lock-and-unlock-layers —— Figma 锁定层：画布不可交互但面板可选可改属性、挂锁图标、Shift+⌘/Ctrl+L、右键 Lock/Unlock。
- [10] [doc] https://code.visualstudio.com/docs/getstarted/userinterface —— VS Code 用户界面：⌘⇧P 命令面板访问全部功能、输入 `?` 列出可用命令、「equally accessible from the keyboard」。
- [11] [doc] https://help.figma.com/hc/en-us/articles/23570416033943-Use-the-actions-menu-in-Figma-Design —— Figma actions menu：⌘/Ctrl+K 打开、AI 动作/常用操作/资产/插件四区、关键词搜索过滤、含「View keyboard shortcuts」入口。
- [12] [doc] https://help.figma.com/hc/en-us/articles/360038006754-View-a-file-s-version-history —— Figma 版本历史：每 30 分钟自动检查点、断网崩溃补存、⌘⌥S 命名版本、restore 非破坏并生成双检查点、检查点不可删除、订阅档位决定保留时长。
- [13] [doc] https://help.figma.com/hc/en-us/articles/1500006775761-How-many-people-can-be-in-a-file-at-once —— Figma 协作容量：单文件 500 参与者 / 200 同时编辑、最多显示 200 个协作光标、被跟随者光标强制可见且不计上限、点击头像即跟随。
- [14] [doc] https://www.w3.org/WAI/ARIA/apg/patterns/grid/ —— APG Grid：焦点与选中分离、aria-selected 表达选中状态（与 selection-actions.md 共用的选择状态依据）。

## 未核实

- Excalidraw 官方文档站的吸附与选中细节：docs.excalidraw.com 本轮未能打开核实，自研参考里只保留了已核实的 tldraw [6]。
- Figma 智能参考线（smart guides）的官方专文：Zendesk 搜索命中的「Measure distances between layers」等文章本轮未逐篇打开，吸附间距提示的细节未写入正文。
- Google Docs「所有更改已保存至云端」状态条与版本历史的官方帮助页：本机打不开 support.google.com，未写入正文。
