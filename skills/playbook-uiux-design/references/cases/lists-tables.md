# 列表与表格案例：筛选、搜索、排序、分页、批量操作、虚拟滚动、列配置、行内编辑

> **分工**：本文是列表表格类交互的成熟产品案例、证据与 Ant Design 落地；加载/错误/空状态的方法论见 `references/states-and-feedback.md` 与 `references/user-flows.md`，返回列表时的状态恢复细节见 `references/cases/navigation.md`。

### 筛选器（已选条件可清除、保存视图）

- **解决什么问题**：用户要在几百上千条记录里圈出相关子集，需要多维度组合筛选，并随时看清「现在生效的是哪些条件」、能单独撤销其中一个。
- **成熟做法**：
  - 多个独立维度的筛选（faceted navigation）比单一筛选灵活，但每个维度都要建元数据与 UI，成本显著更高，先确认用户真的需要再投入 [1]
  - 筛选条件生效后立即更新列表，不等「应用」按钮 [2]
  - 高级筛选支持 AND/OR 分组与每个维度的操作符（等于 / 不等于 / 包含任一 / 早于晚于），操作符可直接点击切换 [2]
  - 筛选态写进 URL：复制地址给同事，对方打开就是同一批筛选 [2]
  - 高频筛选组合保存成命名视图，与团队共享，常用的加入侧栏收藏 [3]
- **案例**：
  - NN/g → 「Filter means anything that analyzes a set of content and excludes some items」，多维 facet「more flexible and more useful」但「significantly more expensive to create and maintain」→ [1]
  - Linear → 按 `F` 或筛选菜单选条件，列表即时更新；高级筛选支持嵌套的 AND/OR 分组；筛选主条件随 URL 传递，「opening the link applies the same filters」→ [2]
  - Linear Custom Views → 「durable filtered views…that you can save and share with others in your workspace」；任何筛选过的列表可用快捷键存为视图，加入收藏显示在侧栏 → [3]
- **证据与研究**：未读到 A/B 数据；NN/g 的判断出自其搜索与筛选专题研究 [1]。
- **在 React + Ant Design 里怎么做**：判断：表头列筛选（Table 的 `filters`）只适合单列枚举值；多维筛选放表格上方的筛选条——用 `Select` 选维度、已选条件渲染成 `Tag closable`（点叉单独清除）；视图保存把查询参数序列化进后端。

```tsx
// 示例
{conditions.map((c) => (
  <Tag key={c.id} closable onClose={() => removeCondition(c.id)}>
    {c.label}: {c.display}
  </Tag>
))}
```

- **常见做砸的方式**：
  - 筛选条件生效后不显示已选了什么 → 结果变了但原因不可见，用户不知道怎么改回去 → 已选条件常驻展示且可单独清除。
  - 没有任何维度值得筛也上了四五个筛选控件 → 维护成本高于使用频率（对照 [1] 的成本判断）→ 先上搜索 + 单一筛选，有需求再扩。
- **什么时候不用**：数据量小到一屏看完时不做筛选器。

### 搜索即筛选

- **解决什么问题**：比起逐个点筛选条件，打字最快；搜索框应把结果集实时缩到匹配项，并与既有筛选叠加而不是互斥。
- **成熟做法**：
  - 区分「视图内查找」与「全局搜索」两个入口：前者只搜当前列表，后者跨工作区 [4]
  - 输入即过滤、无需回车确认（判断：type-to-filter 是任务型列表的通行预期）
  - 支持属性直搜：输入属性名（团队、状态、优先级）直接把它变成筛选条件 [4]
  - 精确 ID 或引号短语优先匹配，英文停用词不参与匹配以减少噪音 [4]
  - 筛选面板里的候选项多时，面板内部也要能搜索 [5]
- **案例**：
  - Linear → Cmd/Ctrl+F 只在当前视图内搜问题标题；全局搜索（`/`）覆盖 issue ID、标题、描述与评论；「a, the, and」等停用词除非加引号否则被排除 → [4]
  - Ant Design Table → 列筛选菜单可开 `filterSearch`，让筛选项自身可搜索 → [5]
- **证据与研究**：未读到。
- **在 React + Ant Design 里怎么做**：搜索词与筛选条件放在同一个查询状态对象里，请求时合并生效；大列表走服务端搜索（防抖 + 取消旧请求），命中数用 `Pagination` 的 `showTotal` 或结果条头展示 [5][10]。

```tsx
// 示例
const query = { ...filters, keyword }; // 搜索与筛选同源合并
useEffect(() => { fetchRows(debounced(query)); }, [debouncedKeyword, filters]);
```

- **常见做砸的方式**：
  - 搜索时整页 loading 闪烁 → 上下文全丢，无法边看边改 → 只给列表区轻量反馈，保留旧结果直到新结果到达。
  - 中文输入法组合期间每个拼音字母都触发过滤 → 结果闪跳、请求爆炸 → 监听 composition 事件，组合结束后再过滤（判断）。
- **什么时候不用**：列表不到 50 条时滚动比打字快，不需要搜索（判断）。

### 排序

- **解决什么问题**：用户需要按自己的关心点（时间、金额、名称）重排列表找目标；排序控件要说明「现在按什么排、什么方向」，且可取消。
- **成熟做法**：
  - 点表头在升序 / 降序间切换，再次点击可取消回到默认顺序 [6][5]
  - 只有当前排序列显示方向图标；未排序列的图标仅 hover 时出现，避免整行图标噪音 [6]
  - 多列排序时用序号标注各列优先级 [5]
  - 表头用 `aria-sort` 向辅助技术声明排序状态 [7]
  - 服务端排序用受控 `sortOrder`，前端排序传比较函数，两条路径不同实现 [5]
- **案例**：
  - IBM Carbon（Data table）→ 列头排序三态（未排 / 升 / 降），原文「Only the sorted column displays an icon, and unsorted icons are only visible on hover」→ [6]
  - Ant Design Table → `sorter`（函数 = 本地排序；`{ multiple: n }` = 多列优先级）、受控 `sortOrder`（`ascend | descend | null`，null 即取消）→ [5]
  - WAI-ARIA APG（Grid 模式）→ 排序列的表头应带 `aria-sort` → [7]
- **证据与研究**：未读到独立可用性研究；Carbon 的图标策略出自其组件规范原文 [6]。
- **在 React + Ant Design 里怎么做**：数值列必须给数值 `sorter`，别让字符串按字典序排（1,10,2 的经典事故）；排序变化时把页码重置到第 1 页并把 `sortOrder` 写进 URL（判断：顺序也是易失状态）。

```tsx
// 示例
const columns = [{
  title: "金额", dataIndex: "amount",
  sorter: (a, b) => a.amount - b.amount,
  sortOrder: sortedInfo.columnKey === "amount" ? sortedInfo.order : null,
}];
```

- **常见做砸的方式**：
  - 字符串列直接排 ISO 日期或数字 → 顺序错乱（9 月排在 10 月后）→ 数值/日期解析后再比较。
  - 每列都常驻排序图标 → 视觉噪音且暗示都可排序 → 只在 hover 与当前列显示 [6]。
- **什么时候不用**：列表有固定业务顺序（如流程步骤）时禁用排序，别给一个会打乱流程的功能。

### 分页与无限滚动

- **解决什么问题**：数据超过一屏后，要在「整页翻页、加载更多、无限滚动」里选一种；选错会让用户失去位置感或回不到刚才的位置。
- **成熟做法**：
  - 用户带着明确目标（找某条、比较、核对）的列表用分页；无限滚动适合无目标的浏览流（信息流、社媒）[8]
  - 无限滚动的已知问题：页脚永远够不着、缺少定位地标、「加载中」造成已到结尾的错觉、对键盘与读屏不友好 [8]
  - 折中方案「加载更多」按钮可以同时解决页脚不可达与错觉问题 [8]
  - 返回列表必须恢复位置：分页天然满足；无限滚动若不存位置，后退后回到顶部，用户被迫重滚（NN/g 点名的 pogo sticking 问题）[8]
  - 分页栏显示总数与当前范围；条数超过阈值再显示每页条数切换器（antd 默认 50 条才出现）[10]
  - 页码过长时折叠省略号，小屏最多 7 页（含省略号）[9]
- **案例**：
  - NN/g（Infinite scrolling）→ 列出无限滚动的四类问题与「Load More」「integrated pagination」两种缓解方案；结论是「It always depends on…the goals that your users want to accomplish」→ [8]
  - Atlassian Design System → 「Use pagination when there are too many results to show on one page」；小屏最多 7 页、大屏 14 页；省略号不可点击，只能逐步靠近 [9]
  - Ant Design Pagination → `showTotal(total, range)` 显示「第 x-y 条/共 z 条」；`showSizeChanger` 由 `totalBoundaryShowSizeChanger`（默认 50）控制；`hideOnSinglePage` 单页时隐藏 [10]
- **证据与研究**：NN/g 的结论出自其无限滚动专题的用户测试与评审 [8]；未读到对照 A/B。
- **在 React + Ant Design 里怎么做**：工作台/管理列表默认 `Table` + `pagination`（`showTotal` 常开、`showQuickJumper` 服务端分页时开）；单页隐藏分页栏；浏览流（素材库瀑布流）可用 List 的 `loadMore` 自定义「加载更多」而不是真无限滚动 [10][11]。

```tsx
// 示例
<Table
  pagination={{
    current: page, pageSize, total,
    showTotal: (t, r) => `第 ${r[0]}-${r[1]} 条 / 共 ${t} 条`,
    showQuickJumper: true,
    onChange: (p, ps) => setPageQuery({ page: p, pageSize: ps }),
  }}
/>
```

- **常见做砸的方式**：
  - 管理后台用无限滚动 → 找特定记录像大海捞针、返回必回顶 → 换成分页 [8]。
  - 分页只有「上一页/下一页」没有总数 → 用户不知道还有多少 → `showTotal` [10]。
- **什么时候不用**：单页能放下的列表直接隐藏分页栏（`hideOnSinglePage`）[10]。

### 批量选择与批量操作条

- **解决什么问题**：要对几十条记录做同一操作（改状态、移入项目、删除），逐条操作不可接受；批量模式要让「选了什么、能干什么、影响多大」一目了然。
- **成熟做法**：
  - 选中任一行即出现批量操作条（置于表格顶部），显示已选数量与可用操作 [6]
  - 批量模式激活时禁用行级操作与溢出菜单，避免两种操作语义打架 [6]
  - 表头全选框三态：全选 / 未选 / 半选（部分选中）[6]
  - 操作条上显式给出取消通道，或清空选择退出批量模式 [6]
  - 键盘批量选择：Shift+Space 选行、Shift+方向键扩展、Ctrl+A 全选 [7]
  - 跨页翻页保留已选集合，删除数据行时不清空用户选择 [5]
- **案例**：
  - IBM Carbon → 选中条目后批量操作条出现在表格顶部；「When batch mode is active, single action icons and overflow menus on the row should be disabled」；check-all 复选框三态由组件保证；退出用最右侧 cancel 或清空选择 → [6]
  - WAI-ARIA APG（Grid）→ 选择键位表：`Shift+Space` 选整行、`Ctrl+A` 全选、`Shift+Arrow` 扩展选择；选中态用 `aria-selected` 声明 → [7]
  - Ant Design Table → `rowSelection`（checkbox/radio）+ 受控 `selectedRowKeys` + `onChange`；`preserveSelectedRowKeys` 让翻页/数据变化时保留选中 key；`hideSelectAll`、自定义 `selections` 菜单 → [5]
- **证据与研究**：未读到 A/B 数据；键盘模型出自 APG 规范 [7]。
- **在 React + Ant Design 里怎么做**：`rowSelection.selections` 放常用批量项；批量条建议放在 Table 上方（替换原工具栏位置，对照 Carbon 布局）；批量删除这类危险操作先弹确认并写明数量与后果（细节见 `references/cases/forms.md` 的危险确认一节）[5][6]。

```tsx
// 示例
<Table
  rowSelection={{
    selectedRowKeys, onChange: setSelectedRowKeys,
    preserveSelectedRowKeys: true,
    selections: [Table.SELECTION_ALL, Table.SELECTION_INVERT, Table.SELECTION_NONE],
  }}
/>
{selectedRowKeys.length > 0 && (
  <Space>已选 {selectedRowKeys.length} 项 <Button onClick={batchMove}>移入项目</Button>
  <Button danger onClick={batchDelete}>删除</Button></Space>
)}
```

- **常见做砸的方式**：
  - 批量条出现时把工具栏挤下去，布局跳动 → 用户点击落空 → 占位替换而非追加（判断）。
  - 批量删除不显示数量（「删除所选」） → 用户不知道影响范围 → 写「删除所选的 12 项」。
- **什么时候不用**：列表少于 10 行且操作单一时，直接逐行操作更直观（判断）。

### 长列表的虚拟滚动

- **解决什么问题**：几千行渲染进 DOM 会拖死页面；虚拟滚动只渲染可视区，让长列表保持流畅。
- **成熟做法**：
  - 虚拟模式必须给定滚动区域高度（行高恒定才好定位）[5]
  - 自定义行/单元格组件要转发 ref，虚拟容器靠 ref 管理行渲染 [5]
  - 数据未全量加载时向辅助技术声明总量（`aria-rowcount` + `aria-rowindex`），让读屏器能报「第几条/共几条」[7]
  - 提供按 key/index 滚动定位的 API，供「跳转到某行」使用 [5]
- **案例**：
  - Ant Design Table → `virtual` 于 5.9.0 引入，开启后 `scroll.x` 与 `scroll.y` 必须设且为 number；固定行高透传 `listItemHeight`；行组件需 `React.forwardRef`；table ref 的 `scrollTo({ index | key | top })` 支持定位（虚拟模式不支持 center 对齐）→ [5]
  - Ant Design List → List 组件本身不带 virtual 参数，虚拟滚动能力在继任组件 Listy（配 `height` 开启），或用 `@rc-component/virtual-list` 自组 → [11]
  - WAI-ARIA APG（Grid）→ 「partially loaded grids」要求 `aria-colcount`/`aria-rowcount` 与每行的 `aria-rowindex`，保证虚拟化不破坏读屏 → [7]
- **证据与研究**：未读到；以上为组件规范与 ARIA 规范原文 [5][7]。
- **在 React + Ant Design 里怎么做**：超过数百行的表格开 `virtual + scroll={{ x: number, y: number }}`；行高用固定值，别在行内放不定高内容；配合 `expandable` 时注意展开行的额外高度要计入行高策略（判断）。

```tsx
// 示例
<Table
  virtual
  rowKey="id"
  scroll={{ x: 1200, y: 560 }}
  pagination={false}
  columns={columns}
  dataSource={rows} // 可能上万行
/>
```

- **常见做砸的方式**：
  - 行高不定（图文混排、换行标题）→ 虚拟定位计算错位、滚动跳动 → 固定行高或两行截断（判断）。
  - 虚拟列表里没有 `aria-rowcount` → 读屏用户听到「第 3 行」却不知道共几千行 → 补总量声明 [7]。
- **什么时候不用**：几百行以内没必要，虚拟化的复杂度（固定行高、ref 约束）不划算（判断）。

### 列显示配置与密度切换

- **解决什么问题**：同一张表，有人关心金额列有人关心状态列，有人要一屏塞更多行；把「看哪些列、多密」交给用户，而不是替所有人做决定。
- **成熟做法**：
  - 行高密度分档（Carbon 提供 24/32/40/48/64px 五档，默认 40px），全表统一取值 [6]
  - 表格工具栏、批量操作条、分页栏高度必须与行高档位联动匹配 [6]
  - 最大档（xl）只在行内容确实要两行展示时使用 [6]
  - 列显示配置放表格工具栏的 settings 里，与导出、复杂筛选同区；工具栏动作控制在 5 个以内 [6]
  - 密度与列配置持久化为用户偏好，下次进入还原（判断）
- **案例**：
  - IBM Carbon → Data table 规范给出行高五档与联动规则：「Use consistent component sizes throughout a layout to maintain alignment and visual harmony」；工具栏「Include up to five actions within the table toolbar」，settings（列配置）与 search 是工具栏标准成员 → [6]
- **证据与研究**：未读到。
- **在 React + Ant Design 里怎么做**：判断：antd Table 没有内置列配置与密度，需要自组——列开关用 `Dropdown` + `Checkbox` 生成 `columns` 数组；密度切换控制行 padding 的 size 变量；两项偏好写 localStorage 并作为 `columns` 的初始 state。

```tsx
// 示例
const [columnKeys, setColumnKeys] = useState(loadPreference("columns", defaultKeys));
const columns = allColumns.filter((c) => columnKeys.includes(c.key));
<Dropdown menu={{ items: columnToggleItems, onClick: toggleColumn }}>
  <Button icon={<SettingOutlined />} />
</Dropdown>
```

- **常见做砸的方式**：
  - 密度切换只改行高不改单元格 padding → 文字贴边挤压 → 行高与 padding 成对调整（对照 [6] 的联动规则）。
  - 默认 20 列全开 → 横向滚动找信息 → 默认只开核心列，其余进列配置（判断）。
- **什么时候不用**：列少于 6 个时不需要列配置，开关按钮比列本身还多（判断）。

### 行内编辑

- **解决什么问题**：小改（改名、调数量、改状态）不值得开详情页；行内编辑让改动在列表里直接完成，但要处理「网格导航」与「编辑模式」的冲突。
- **成熟做法**：
  - 网格导航模式与编辑模式分离：Enter 或 F2 进入单元格编辑，Esc 或再次 F2 退出回到导航 [7]
  - 单一无方向键冲突的控件（checkbox、link、普通文本按钮）可以直接嵌在网格里，不必进入编辑模式 [7]
  - 网格里只有内容或单个控件时，方向键直接聚焦单元格本身，保持键盘路径最短 [7]
  - 编辑保存失败要恢复原值并把错误呈现给用户，不能静默回滚（判断）
  - 触发编辑要有明确入口（点击文本/编辑按钮），不能把整行都做成编辑触发区（判断：误触率高）
- **案例**：
  - WAI-ARIA APG（Grid）→ 原文对单元格内交互给出两种最优设计与编辑模式进入/退出键位（Enter/F2 进入，Esc 恢复导航），并警告：焦点落在单元格而非内嵌按钮时，读屏器「announce the button label but do not tell users a button is present」→ [7]
- **证据与研究**：未读到 A/B 数据。
- **在 React + Ant Design 里怎么做**：判断：antd Table 无内置行内编辑，官方示例模式是 `components.body` 注入 `EditableRow`/`EditableCell`，单元格用 `Form.Item` 包输入控件；只读态渲染文本、点击切换编辑态；保存用乐观更新 + 失败回滚并 `message.error`。

```tsx
// 示例
const EditableCell = ({ editing, dataIndex, children, ...rest }) => (
  <td {...rest}>
    {editing ? (
      <Form.Item name={dataIndex} style={{ margin: 0 }}
        rules={[{ required: true, message: "不能为空" }]}>
        <Input />
      </Form.Item>
    ) : children}
  </td>
);
<Table components={{ body: { cell: EditableCell } }} ... />
```

- **常见做砸的方式**：
  - 点击行任意位置进入编辑 → 用户想选中/查看却进了编辑态 → 编辑入口限定在可编辑单元格本身。
  - 每次保存成功都整表重新请求 → 焦点丢失、页面闪烁 → 只更新该行状态。
- **什么时候不用**：编辑字段多、校验复杂时用详情页或抽屉表单，行内编辑只适合一两个轻字段（判断）。

## 来源

- [1] [doc] https://www.nngroup.com/articles/filters-vs-facets/ —— NN/g：filter 与 facet 的定义、facet 的收益与维护成本、投入前先确认需求。
- [2] [doc] https://linear.app/docs/filters —— Linear 筛选：即时生效、AND/OR 分组、操作符、筛选态随 URL 分享。
- [3] [doc] https://linear.app/docs/custom-views —— Linear Custom Views：保存视图、团队共享、收藏到侧栏。
- [4] [doc] https://linear.app/docs/search —— Linear 搜索：视图内查找与全局搜索的分工、属性直搜、停用词、ID 直达。
- [5] [doc] https://ant.design/components/table-cn —— Table：filters/filterSearch、sorter/sortOrder、rowSelection 与 preserveSelectedRowKeys、virtual、scrollTo。
- [6] [doc] https://carbondesignsystem.com/components/data-table/usage/ —— Carbon Data table：五档行高与联动、排序图标策略、批量操作条行为、工具栏上限。
- [7] [doc] https://www.w3.org/WAI/ARIA/apg/patterns/grid/ —— APG Grid：选择键位、aria-sort、编辑模式 Enter/F2、aria-rowcount。
- [8] [doc] https://www.nngroup.com/articles/infinite-scrolling-tips/ —— NN/g：无限滚动的问题清单、Load More 与集成分页、返回位置问题。
- [9] [doc] https://atlassian.design/components/pagination/usage —— Atlassian Pagination：适用时机、页数上限与截断规则、可访问性标签。
- [10] [doc] https://ant.design/components/pagination-cn —— Pagination：showTotal、showSizeChanger 阈值、showQuickJumper、hideOnSinglePage、simple。
- [11] [doc] https://ant.design/components/list-cn —— List 的 pagination/loadMore 与虚拟滚动的去向（Listy、rc-virtual-list）。

## 未核实

- Shopify Polaris 的批量操作（BulkActions/ResourceList）模式页：Polaris 文档已迁移到 shopify.dev，本次只打开了 API 参考落地页，未找到可核对的批量操作模式正文；如需引用先在 shopify.dev 上定位现行页面。
- GitHub 列表页的筛选/搜索语法文档（docs.github.com）：多次访问 404 或超时，未能核对，本文相关论断只引用了 Linear 与组件文档。
