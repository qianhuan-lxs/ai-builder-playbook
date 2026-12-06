# Ant Design 实战规范

> 本篇是组件库层的「正确用法 + 坑 + 检查」：主题 token、`ConfigProvider` / `App` 装配、`Form`、`Table` 大数据、浮层、加载与迁移、样式覆盖纪律。Provider 装配顺序与懒加载分层见 `references/architecture-and-layering.md`；重渲染的测量方法见 `references/performance-method.md`；组件与文件预算见 `references/coding-standards.md`。

> 版本口径：按核对时的 antd 官网文档（v6.7；文档与组件页同时覆盖自 v5 起的机制）与官方迁移文档写成，涉及版本分界的行为都标注了引入版本。5.x 时代的迁移文档以 GitHub `5.x-stable` 分支为准（来源 [13]）。

## 主题与 token：唯一入口是 `ConfigProvider theme`

**正确做法**：所有定制走 `<ConfigProvider theme={{ token, components, algorithm, cssVar }}>`。

- token 分四层：Seed（如 `colorPrimary`）派生 Map（hover / 背景梯度）再派生 Alias（`colorLink` 等）；组件级差异放 `theme.components`（如 `Button`），只影响该组件 [1]；
- 明暗主题用 `theme.darkAlgorithm` / `defaultAlgorithm` 切换，紧凑布局叠加 `compactAlgorithm`（可数组组合）；Map 级梯度关系建议走 `theme.algorithm` 调整，而不是逐个覆盖派生色 [1]；
- v6 起 CSS 变量默认启用；`cssVar.prefix`（默认 `ant`）与 `cssVar.key`（主题唯一键，React 18 下默认 `useId`）可配；`hashed` 控制是否生成 hash className 样式补丁 [1]；
- `zeroRuntime`（6.0+）把样式预编译成静态 CSS 文件 [1][8]；
- React 生命周期之外取 token 值（如给图表映射色板）用 `getDesignToken()` 或 `useToken` hook；调试种子值与派生结果用官方 Theme Editor [1]。

**为什么**：token 模型的价值是「改一个种子值，整组派生色同步变化」；手动写死 hover / border 色，换主题时必然漏 [1]。暗色主题用算法而非两套手写样式，是因为派生关系由算法保证，手写永远对不齐 [1]。

**反例**：

- 全局 CSS 里 `.ant-btn { color: #xxx }` 改主色；
- 组件里散落 `style={{ borderRadius: 8 }}` 字面值；
- 每次渲染内联新建 theme 对象传给 `ConfigProvider`——官方文档警告 `theme` 在 `undefined` 与对象之间翻转会导致重挂载，应保持稳定引用（要传就传 `{}`，不要条件传 `undefined`）[1]。

**怎么检查**：`rg -n "\.ant-" web/src --glob "*.css"`，业务样式出现 `.ant-*` 选择器即违例（白名单审批制）；主题定义收敛在一个文件。开源工作台 open-ai-canvas 的做法可参照：全仓只有 `web/src/lib/app-theme.ts:88` 的 `getAntThemeConfig(dark, skin)` 一个主题工厂，内部按明暗切换算法（`app-theme.ts:145`）、按组件写 token 覆盖（`app-theme.ts:204`），装配点只有 `app-providers.tsx:110` 一处 `ConfigProvider` [14]。

## `ConfigProvider` 与 `App`：成对出现，反馈实例不再静态调

**正确做法**：

- 应用根部 `ConfigProvider`（主题、locale、`direction`、`componentSize`、`componentDisabled`，以及每组件默认配置项如 `button` / `wave`）内再包一层 `App` 组件 [2]；
- 业务代码通过 `App.useApp()` 拿 `message` / `notification` / `modal` 实例；两者「必须成对出现」——`App.useApp()` 只有在 `ConfigProvider` 内才能拿到主题 token [3]；
- 嵌套 `ConfigProvider` 会继承外层配置，适合局部换肤（例如给 AI 助手面板单独 compact）；非必要不嵌套 `App` [1][2][3]；
- 子树里读全局尺寸 / 禁用态用 `ConfigProvider.useConfig()`（5.3+）[2]；
- `App` 的 `message` / `notification` 属性做全局反馈配置（时长、条数上限、位置，5.3+）；`component={false}` 不渲染根 DOM 只提供 context——但 v6 的 CSS 变量需要真实元素承载，该模式下 `className` / `style` 不生效并告警，要样式就保留默认 `div` [3]；
- locale 挂在 `ConfigProvider locale`，注意 antd locale 与 dayjs locale 是两套：配套映射要自己维护（open-ai-canvas 在装配文件里维护了 `ANTD_LOCALES` / `DAYJS_LOCALES` 两张表并一起切换，`app-providers.tsx:39-40`）[2][14]。

**为什么**：静态方法 `message.info` / `Modal.confirm` 会动态创建一个独立 React 实例渲染，不在你的组件树里，**消费不到 `ConfigProvider` 的任何 context**（主题、locale、prefixCls 全部丢失）；静态方法在 5.x 已标记弃用 [2][3][9]。hooks 版还独占能力：`modal.confirm` 返回 Promise 可 `await`，RTL 仅 hooks 支持 [6]。确实要给静态方法兜底时，`ConfigProvider.config({ holderRender })`（5.13+）可以包裹静态方法渲染的子树，但官方注明它对 hooks 不生效——所以正解仍是 hooks / `App` [2]。

**反例**：业务组件里 `import { Modal, message } from "antd"` 然后 `Modal.confirm(...)`、`message.success(...)`；换肤后确认弹窗还是默认蓝，排查半天发现是静态方法。

**怎么检查**：`rg -n "Modal\.(confirm|info|warning|error)|message\.(success|error|info|warning)|notification\.open" web/src` 期望 0 处（`App.useApp()` 解构出的 `modal.confirm` / `message.success` 调用者是变量，不匹配这些模式）。open-ai-canvas 的对应做法：`app-feedback.tsx` 用 `<App message={...} notification={...}>` 做全站唯一反馈入口，统一 Toast 时长与条数上限 [14]。

## `Form`：值不离开表单实例

**正确做法**（`Form.Item` 带 `name` 后控件转为受控，官方给的三条铁律 [4]）：

1. 不在每个控件上用 `onChange` 收集值——监听统一走 `Form` 的 `onValuesChange`；
2. 不给控件设 `value` / `defaultValue`——默认值用 `Form` 的 `initialValues`；
3. 不手动 `setState` 同步表单值——程序化改值用 `form.setFieldsValue`。

校验时机 [4]：

- `validateTrigger` 默认 `onChange`；
- 异步校验压力大的场景用 `validateDebounce` 降频（5.9+）或 `validateFirst` 短路；
- 只要校验结果不要 UI 报错用 `validateFields` 的 `validateOnly`（5.5+）；`warningOnly` 规则只提示不阻塞提交。

动态数组字段用 `Form.List`（`add/remove/move`），整组错误用 `Form.ErrorList`；不要在 List 内层的 `Form.Item` 上配 `initialValue`，初值归 `Form.List initialValue` 或 Form [4]。

联动分两种，语义不同 [4]：

- **校验联动**：`dependencies`——上游字段变化触发下游重新校验（典型：密码与确认密码）；
- **渲染联动**：`shouldUpdate`（函数形式最常见，子内容必须以函数返回）或 `Form.useWatch` 订阅字段值，可与请求库组合做「值变化 → 拉选项」；
- 两者不混用，会冲突；`dependencies` 不响应 `setFieldsValue`（联动只为用户交互设计），程序化设值后的联动只能走 `shouldUpdate` / `useWatch` [4]。

其他常用件 [4]：

- 多表单联动用 `Form.Provider` 的 `onFormChange` / `onFormFinish`；提交按钮在 Form 外时用 `form.submit()` 或原生 `htmlType="submit"`；
- 错误文案模板用 `validateMessages`（支持 `${label}` 变量），全局配置挂在 `ConfigProvider` 的 `form` 键上；
- 深层子组件操作表单用 `Form.useFormInstance()`（4.20+），不要把 form 实例逐层下传；自定义控件内取校验状态用 `Form.Item.useStatus()`（4.22+）；
- 自定义控件接入 Form 的约定：受控属性 `value`（或 `valuePropName` 指定如 `checked`）、触发事件 `onChange`（或 `trigger` 指定）、支持 ref 或透传 `id` 以配合 `scrollToField` / `scrollToFirstError`；
- 控件带说明文字或一拖二时，内层 `<Form.Item name noStyle>` 绑控件、外层只留 label，外层 `htmlFor` + 控件 `id` 保持可访问性关联。

**为什么**：Form 为性能做增量更新——只更新变化的字段，所以渲染里调 `getFieldsValue()` 拿不到实时值，官方明确建议渲染期订阅用 `Form.useWatch` [4]。`initialValues` 只在初始化和 reset 生效，动态更新必须 `setFieldsValue` [4]。

**反例**：

- 把表单值用 `onValuesChange` 同步进 Zustand / Redux——官方对「把表单数据存入上层组件 / 全局 store」的评价是「不是好的实践，非必要应避免」[4]；表单值出表单的合法时机是提交（`onFinish`）。状态归属的判断在 `references/state-management.md`；
- Modal 里 `useForm` 报「Instance created by useForm is not connected to any Form element」：Modal 打开前子树不存在，需要 `forceRender` 预渲染 [4]；
- Modal + Form 关闭后残留旧值：内容默认常驻，`destroyOnHidden` 也不清 Form 值，需要 `<Form preserve={false}>` [6]；
- 控件 `value` 传 `undefined` 后失去响应：React 里 value 从有值变 `undefined` 是从受控切到非受控，官方 FAQ 建议自定义控件兜底 `value = ''`；`undefined`（未受控）与 `null`（显式空值）的语义区别同样适用于 Select 等组件，选项值避免用两者 [9]；
- 在 `onValuesChange` 里调 `setFieldsValue` 试图回写：`setFieldsValue` 不触发 `onFieldsChange` / `onValuesChange` 是设计如此——官方说明该设计正是为了避免在 change 事件里改值造成无限循环 [4]。

**怎么检查**：`rg -n "onChange=\{.*=>.*setFields|value=\{" web/src` 对 Form 区域人工抽查；渲染期调用 `getFieldsValue()`（非事件回调内）人工审查；提交统一 `onFinish`（判断：无 lint 规则可精确锁定，靠 review 清单）。

## `Table`：大数据量三个开关

**正确做法**：

- 分页数据在服务端：`pagination` 配 `total` / `pageSize`，翻页排序过滤统一在 `onChange(pagination, filters, sorter, extra)` 里发请求 [5]；
- 行数大时开 `virtual`（5.9+）虚拟滚动，前提是 `scroll.x` 与 `scroll.y` 同时设为 number 类型；固定行高再给 `listItemHeight`；虚拟模式下自定义行包装组件必须 `forwardRef` [5]；
- 列渲染可控：官方原文「Table 无法知道 `columns.render` 用了什么状态，为避免不同步只能整体重渲染；可用 `column.shouldCellUpdate` 控制渲染」[5]；
- `rowKey` 必给（记录无 `key` 字段时）；跨页保留选中用 `rowSelection.preserveSelectedRowKeys` [5]。

固定列 / 吸顶 [5]：

- 固定列必须配 `scroll.x`，显式指定各列宽度且至少留一列不设宽；
- 固定列与固定头把布局强制成 `tableLayout: fixed`；
- 页面级滚动用 `sticky` 保持表头可见；翻页换排序时 `scroll.scrollToFirstRowOnChange` 让视口回到第一行；
- 选中列与展开列的位置用 `Table.SELECTION_COLUMN` / `Table.EXPAND_COLUMN` 显式指定；
- 树形数据用记录的 `children` 字段（字段名可改），父子勾选是否关联由 `checkStrictly` 控制。

**为什么**：服务端分页把数据规模从「全量 DOM」压到「一页 DOM」；`virtual` 再把一页内几百行的渲染压到视口行数；`shouldCellUpdate` 把行级重渲染压到列级 [5]。三个开关作用在不同维度，大数据量常需要同时用。

**反例**：`dataSource` 一次灌几千行靠浏览器硬扛；`columns.render` 里内联箭头函数 + 每次新建对象，配 `shouldCellUpdate` 也无法命中；筛选后页码停在超出范围的页（官方 FAQ：过滤后总数小于当前页时表格会回第 1 页，翻页保留逻辑要用 `extra.action` 自行处理）[5]。尺寸切换器默认在 `total > 50` 时出现，不要当 bug 修 [5]。

**怎么检查**：code review 清单——服务端分页、`rowKey`、`virtual` 三个问题逐条过；重渲染问题用 React Profiler 按 `references/performance-method.md` 的流程测量。

## `Modal` / `Drawer`：受控、销毁与包装

**正确做法**：

- 开合用受控 `open` + `onClose`，动画结束回调是 `afterOpenChange` [6][7]；
- 每次打开要全新内容用 `destroyOnHidden`（5.25+；取代弃用的 `destroyOnClose`）——默认内容**常驻**组件生命周期，状态会保留 [6][7]；
- 弃用 API 一律不用：`maskClosable` → `mask.closable`（6.3+）、`maskStyle` / `bodyStyle` / `headerStyle` → 语义化的 `styles.*` / `classNames.*`（5.10+ 起）[6][7][8]；
- 确认弹窗统一 `App.useApp()` 的 `modal` 实例（context、Promise、RTL 三重理由见上文）[3][6]；异步关闭用 `confirmLoading` 让 OK 按钮进入 loading，避免用户双击重复提交 [6]；
- 产品级弹窗统一包一层项目组件收敛默认值。open-ai-canvas 的 `web/src/components/ui/product/app-modal/app-modal.tsx` 用 `flush` 属性接管「内容自带外壳时的内边距清零」，默认 `destroyOnHidden: true`，对 `styles` 做函数式合并而不是全局 CSS 覆盖 [14]。

**为什么**：内容常驻是 Modal 的默认设计（关闭时用 memo 避免内容跳动）；不知道这一点就会遇到「关了再开还是旧值」。弃用 API 在 v6 仍能用但只是给 v7 留缓冲，新代码写弃用属性等于预埋升级债 [8]。

**反例**：

- 每个业务弹窗各自复制 `styles={{ body: { padding: 0 } }}`；
- 用 `destroyOnClose` 修「状态残留」却在 Modal 里套 Form（见 Form 节的 `preserve={false}`）；
- `getPopupContainer` 全局设成 `triggerNode.parentNode` 把 Modal 弄坏——官方文档明确提醒该写法对 Modal 无 `triggerNode`，需要兜底 `document.body` [2]。

**怎么检查**：`rg -n "destroyOnClose|maskClosable|bodyStyle|headerStyle|dropdownClassName" web/src` 期望 0 处；弹窗内边距覆盖只允许出现在项目包装组件里（源码断言可锁，见 `references/testing-and-verification.md`）。

Drawer 同口径 [7]：受控 `open`；`destroyOnHidden`；预设 `size`（`default` 378px / `large` 736px；6.0+ 有 `maxSize`，6.1+ 可 `resizable`）；`styles` / `classNames` 语义 API；自定义挂载容器要手动 `rootStyle={{ position: "absolute" }}`；Drawer 套 Drawer 用 `push` 推挤下层（默认 180px）。

抽屉内提交表单是官方文档的标准示例场景（Submit form in Drawer）：提交按钮放 Drawer footer、`Form.Provider` 或 `form.submit()` 触发提交，成功后再关抽屉 [7]。加载态用 `loading` 属性（5.17 引入、5.18 起改用 Skeleton 实现，只接受 boolean）[7]。

### 何时不该用 antd

- 移动端主界面：antd 不是为移动端优化，官方 FAQ 指向 Ant Design Mobile [9]；
- 深度定制视觉的产品页（营销页、作品集）：token 体系服务的是企业中后台的一致性，强视觉差异化需求用自建组件更省（判断：取舍依据是「覆盖 token 的收益 vs 对抗默认样式的成本」，与样式覆盖一节的优先级一致）；
- 依赖内部 API、未在文档出现的 props/state（官方 FAQ 明确不推荐，升级即碎）[9]。

## 按需加载、SSR 与仅客户端组件

**正确做法**：

- v5+ 采用 CSS-in-JS，样式按组件按需生成，`babel-plugin-import` 之类的按需加载插件不再需要（v5 迁移文档明确移除）[13]；
- Next.js App Router：antd 是客户端组件库，在服务端组件里直接用会报错——把用 antd 的模块标 `'use client'`，或做统一客户端 wrapper 再导出子组件（官方 FAQ 的两种修法）[9]；首屏样式用 `@ant-design/nextjs-registry` 注入 HTML，避免「第一屏无样式闪烁」（官方 use-with-next 指南的做法）[12]；
- 其他 SSR：服务端包 `<StyleProvider cache>` 渲染后 `extractStyle(cache)` 注入 `<head>`（inline 模式，无额外样式请求但 HTML 变大拖慢首屏）；或用 `@ant-design/static-style-extract` 预先烘焙整包静态 CSS（复用 HTTP 缓存，但多主题要多次烘焙）[11]；
- 非路由级的重组件（图编辑器、巨型表格）用 `React.lazy` + `Suspense`，懒加载的分层组织见 `references/architecture-and-layering.md`。

**为什么**：antd v5 起样式是运行时生成，SSR 场景若不在服务端收集样式，首帧必然无样式；两条路线（inline / 整包导出）是官方给出的取舍，没有免费选项 [11]。

**反例**：在 App Router 的服务端组件里 import antd 组件；为「减小体积」重新配置早已无用的 `babel-plugin-import` [13]；把 antd 用于移动端主界面——官方 FAQ 明确 antd 不是为移动端优化，移动场景应使用 Ant Design Mobile [9]。

**怎么检查**：构建产物跑一遍 SSR 冒烟（首帧有样式、无 hydration 报错）；`rg -n "babel-plugin-import" .` 期望 0 处。

## 版本迁移：最容易踩的变化

**v4 → v5**（对照 `5.x-stable` 分支迁移文档 [13]）：

- less 全部移除改 CSS-in-JS，less 变量不再导出，`antd/dist/antd.css` 废弃——基础 reset 改引 `antd/dist/reset.css`，或用 `App` 组件给原生元素兜底规范样式；
- 内置 Moment.js 换成 Day.js（时间控件的值是 dayjs 对象，提交前要转换）；
- 不再支持 IE；`babel-plugin-import` 不再支持；主题从 less 变量改为 Design Token；
- 弹层类名 API 统一 `popupClassName`（原 `dropdownClassName` 系列）；主色从 `#1890ff` 变 `#1677ff`；圆角从单一 2px 变 2/4/6/8 四档。

**v5 → v6**（对照官方 v6 迁移指南 [8]）：

- React >= 18，`@ant-design/icons` 必须 >= 6 一起升级；移除 `@ant-design/v5-patch-for-react-19`；
- CSS 变量默认启用，不再支持 IE 等旧浏览器；
- **DOM 结构调整**是最大隐性破坏源——针对内部节点的自定义样式选择器可能整体失效；
- `size` 枚举统一为 `'large' | 'medium' | 'small'`（6.3+）：多数组件 `default` → `medium`，个别映射不同（Descriptions 的 `default`→`large`、Table/Divider 的 `middle`→`medium`）；
- API 替换清单：`destroyOnClose` → `destroyOnHidden`；`bodyStyle` / `headStyle` / `bordered` → `styles.*` / `variant`；`Tabs.TabPane` / `Timeline.Item` / `Menu` children → `items`；`BackTop` → `FloatButton.BackTop`；`Button.Group` / `Input.Group` → `Space.Compact`；Tag 默认尾部 margin 移除；Form.List 未注册字段不再出现在 `onFinish` 值里；
- 弃用 API 在 v6 仍可用但会警告，v7 移除。

**迁移策略**（v6 指南推荐路径 [8]）：先升到当前大版本最新并清空 console 的 deprecation 警告，再装新版本；用官方 Ant Design CLI 扫描弃用 API 与组件用法；升级 PR 重点回归自定义样式（DOM 变化）与 `size` 传值。

**怎么检查**：升级分支里跑 CLI 扫描 + `rg -n "destroyOnClose|TabPane|BackTop|bodyStyle|dropdownClassName" web/src` 清零。

## 样式覆盖：哪些方式不该用

**正确做法的优先级**（从上到下，能高不低）：

1. Design Token（`token` / `theme.components`）[1]；
2. 组件的语义化 `styles` / `classNames` props [6][7]；
3. 项目包装组件（如 AppModal）收敛重复覆盖 [14]；
4. CSS 覆盖——最后手段，且必须限定在具体组件作用域内并记录白名单。

**为什么**：antd 的 CSS-in-JS 默认用 `:where()` 选择器**降低**特异性，让用户样式更容易覆盖——这是设计意图，不是 bug [10]。也因此：全局 CSS 覆盖一旦写深就能压过组件样式，而组件内部 DOM 一升级就碎（v6 明确警告 DOM 结构调整会破坏自定义选择器 [8]）；官方 FAQ 对「全局样式覆盖」的立场是「这是全量应用组件库的有意行为，不可移除」——所以别从外部对抗它，走 token 体系 [9]。

**反例**：

- `!important` 堆栈；`.ant-modal .ant-modal-content .ant-modal-body` 三层深选择器；
- 给现代浏览器开 `hashPriority="high"`（移除 `:where` 包裹、特异性升高）——官方定位它只用于旧浏览器兼容，并提醒开启后可能要手动调整部分样式优先级 [10]；
- `@layer` 降级（5.17+，`StyleProvider layer`）开启后子元素必须包 `ConfigProvider` 更新图标样式；`zeroRuntime` 的静态 CSS 也要放进同一 layer，否则降级失效 [10]；
- Shadow DOM 场景样式不进 shadow root：要 `StyleProvider container` 指定插入位置 [10]。

**怎么检查**：`rg -n "\.ant-" web/src --glob "*.css" --glob "*.tsx"`（排除 `prefixCls` 配置与包装组件）→ 白名单审批；`rg -n "!important" web/src` 期望 0 处。

## 性能注意事项

- **theme 对象引用稳定**：`ConfigProvider` 的 `theme` 在 `undefined` 与对象间翻转会导致重挂载；从 store / context 派生主题时用 `useMemo` 或模块级常量 [1]；
- **Modal 内容默认常驻**：重型内容（大表格、编辑器）用 `destroyOnHidden` 或把内容做成 `open` 时的条件渲染 [6]；
- **Table 列渲染用 `shouldCellUpdate` 精确控制**；`columns` 数组避免在渲染体内每次重建；排查复杂表格时先排除 React DevTools 的额外开销（官方文档的提醒）[5]；
- **Form 是增量更新模型**：联动区域用函数式 `shouldUpdate` 限定重渲染范围；字段订阅用 `Form.useWatch` 而不是把值提升到父组件引发大范围重渲染 [4]；
- **关动画**：低性能设备或高频弹层场景 `<ConfigProvider theme={{ token: { motion: false } }}>`（官方 FAQ 给法）[9]；
- 测量工具与判定顺序（Profiler、长任务）统一见 `references/performance-method.md`，本篇不重复方法论。

## 常见故障速查

| 症状 | 根因与正解 | 出处 |
| --- | --- | --- |
| 弹层随页面滚动飞走、嵌套弹层中消失 | 宿主不是滚动容器：`getPopupContainer={trigger => trigger.parentElement}` 且父级有定位 | [9] |
| 确认弹窗换肤后样式不对 | 静态方法吃不到 context：改用 `App.useApp()` 的实例 | [2][3][9] |
| 控件改了值但不更新 | 受控组件没在 `onChange` 里回写 `value`；或 `defaultValue` 写在受控路径上 | [9] |
| Form 提交拿不到最新字段值 | 渲染期读了 `getFieldsValue()`：改用 `onFinish` 的 values 或 `Form.useWatch` | [4] |
| Modal 里的表单警告 not connected | Modal 未打开时子树不存在：`forceRender` | [4] |
| Switch / Checkbox 绑不上值 | 绑定属性是 `checked`：`valuePropName="checked"` | [4] |
| 首屏组件无样式闪烁（Next.js） | 服务端没收集样式：接 `@ant-design/nextjs-registry` | [12] |
| 表单值残留 / 没更新 | `initialValues` 只在初始化生效：动态值用 `setFieldsValue`；Modal + Form 用 `preserve={false}` | [4][6] |
| `dependencies` 联动对 `setFieldsValue` 无反应 | 联动只响应交互：程序化设值后的联动用 `shouldUpdate` / `Form.useWatch` | [4] |
| `onFieldsChange` 一次改动触发三次 | 校验是值更新的一部分（validating false→true→false 三段都会触发）：按 `isFieldValidating` 过滤 | [4] |
| 自定义遮罩盖不住固定列 | 固定列靠 z-index 分层：给自定义遮罩更高的 z-index | [5] |

## 可放进 AGENTS.md 的 Ant Design 使用条款

1. 主题定制只经 `ConfigProvider theme`（`token` / `components` / `algorithm`），全仓一个主题工厂文件；业务 CSS 出现 `.ant-*` 选择器需白名单审批。
2. `ConfigProvider` 与 `App` 成对出现在应用根部；业务代码禁止 `Modal.confirm` / `message.*` / `notification.*` 静态调用（`rg` 为 0），反馈实例一律来自 `App.useApp()`。
3. 表单值不出 Form：控件上不写 `value` / `defaultValue`、不用控件 `onChange` 收集值；默认值用 `initialValues`，程序化改值用 `setFieldsValue`，提交走 `onFinish`；表单值不进全局 store。
4. 校验联动用 `dependencies`，渲染联动用函数式 `shouldUpdate` 或 `Form.useWatch`，两者不混用；动态数组字段用 `Form.List`，其子 `Form.Item` 不写 `initialValue`。
5. 表格必给 `rowKey`；分页数据服务端管理（`pagination` + `onChange`）；大数据量开 `virtual` 并同时设 `scroll.x` / `scroll.y` 为 number。
6. 弹层受控用 `open`；重置内容用 `destroyOnHidden`；弃用 API（`destroyOnClose`、`maskClosable`、`bodyStyle`、`dropdownClassName`、`TabPane` 等）出现即打回。
7. 产品弹窗 / 抽屉统一走项目包装组件，不在业务代码逐处复制 `styles` 覆盖。
8. 颜色、圆角、间距不写 CSS 字面值：全局差异进 token，组件级差异进 `theme.components`，局部差异进语义 `styles` / `classNames` props。
9. Next.js App Router 下 antd 组件只出现在 `'use client'` 模块或统一客户端 wrapper；SSR 首屏样式接 `@ant-design/nextjs-registry`。
10. 升级 antd 大版本：先升到上一版本最新、清空 console deprecation 警告，跑官方 CLI 扫描，再装新版本；升级 PR 必须回归自定义样式（DOM 结构变化）。

## 来源

- [1] [doc] antd「Customize Theme」（Seed/Map/Alias/Component token 四层模型、algorithm 明暗与紧凑、cssVar prefix/key 与 hashed、zeroRuntime、theme 翻转重挂载警告、useToken/getDesignToken、Theme Editor）——支撑主题定制一节全部论断：https://ant.design/docs/react/customize-theme
- [2] [doc] antd ConfigProvider（theme/locale/direction/componentSize/每组件默认配置；useConfig；静态方法不吃 context、holderRender 及其 hooks 限制；getPopupContainer 弄坏 Modal 的提醒）——支撑装配与反例：https://ant.design/components/config-provider
- [3] [doc] antd App 组件（App.useApp 提供 message/notification/modal；「ConfigProvider 与 App 必须成对出现」；message/notification 全局配置；component=false 在 v6 CSS 变量下的限制）——支撑反馈实例规则：https://ant.design/components/app
- [4] [doc] antd Form（三条受控铁律、validateTrigger 默认 onChange、validateDebounce/validateFirst/validateOnly/warningOnly、Form.List 与 ErrorList、dependencies 与 shouldUpdate 语义及冲突、Form.useWatch、Form.Provider、useFormInstance/useStatus、noStyle 嵌套写法、validateMessages 全局配置、自定义控件约定、initialValues 只在初始化生效、Modal 中 useForm 警告、getFieldsValue 渲染期不可靠、「全局保存表单数据不是好实践」）——支撑 Form 一节全部论断：https://ant.design/components/form
- [5] [doc] antd Table（pagination+onChange 服务端数据、virtual 自 5.9 且需 scroll.x/scroll.y number、columns.render 无法感知状态需 shouldCellUpdate、rowKey、preserveSelectedRowKeys、total>50 默认显示尺寸切换器、过滤后回第 1 页行为、固定列 scroll.x 与 tableLayout、sticky、SELECTION_COLUMN、树形数据与 checkStrictly、React DevTools 开销提醒）——支撑 Table 一节全部论断：https://ant.design/components/table
- [6] [doc] antd Modal（静态方法吃不到 context 的原文说明、hooks 版 Promise 与 RTL、destroyOnHidden 5.25+ 取代 destroyOnClose、默认内容常驻与 memo、Modal+Form 需 Form preserve=false、maskClosable 弃用、forceRender）——支撑浮层一节：https://ant.design/components/modal
- [7] [doc] antd Drawer（open 受控、destroyOnHidden、size 378/736 与 maxSize/resizable、styles/classNames 语义 API、自定义容器需 rootStyle absolute、嵌套 Drawer push 推挤）——支撑浮层一节：https://ant.design/components/drawer
- [8] [doc] antd「Migration v5 to v6」（React>=18 与 icons>=6 联动、CSS 变量默认、DOM 结构调整破坏自定义样式、size 枚举统一及各组件映射、destroyOnHidden/items/Space.Compact 等 API 替换清单、Tag margin 移除、Form.List 行为变化、迁移步骤与 Ant Design CLI）——支撑 v5→v6 迁移一节：https://ant.design/docs/react/migration-v6
- [9] [doc] antd FAQ（undefined 与 null 的受控语义、defaultValue 只在首渲染生效、getPopupContainer、静态方法 context 丢失的修法、motion:false 关动画、全局样式覆盖是有意行为、Next.js App Router 子组件报错修法、移动端应使用 Ant Design Mobile、不推荐依赖内部 API）——支撑装配、覆盖、SSR 各节反例与速查表：https://ant.design/docs/react/faq
- [10] [doc] antd「CSS Compatible」（:where 降特异性的设计意图、hashPriority="high" 仅旧浏览器兼容并需手动调优先级、@layer 自 5.17 且子元素需包 ConfigProvider、zeroRuntime 静态 CSS 需入同一 layer、Shadow DOM 用 StyleProvider container）——支撑样式覆盖一节：https://ant.design/docs/react/compatible-style
- [11] [doc] antd「Server Side Rendering」（StyleProvider cache + extractStyle 的 inline 模式及其 HTML 体积代价、@ant-design/static-style-extract 整包导出及多主题烘焙代价、按需提取变体）——支撑 SSR 一节两条路线：https://ant.design/docs/react/server-side-rendering
- [12] [doc] antd「Usage with Next.js」（App Router 下用 @ant-design/nextjs-registry 提取并注入首屏样式防闪烁）——支撑 Next.js 接入做法：https://ant.design/docs/react/use-with-next
- [13] [oss] ant-design/ant-design 仓库 `5.x-stable` 分支 docs/react/migration-v5.en-US.md（MIT；less→CSS-in-JS、reset.css、Moment→Day.js、弃 IE、babel-plugin-import 移除、popupClassName 统一、主色与圆角规范变更）——支撑 v4→v5 迁移一节：https://github.com/ant-design/ant-design/blob/5.x-stable/docs/react/migration-v5.en-US.md
- [14] [oss] ddcat-ai/open-ai-canvas（MIT），commit `037b58332f972d37f3d37f5ac29c629d664079d4`：`web/src/lib/app-theme.ts:88,145,204`（唯一主题工厂与算法切换）、`web/src/components/layout/app-providers.tsx:110`（唯一 ConfigProvider 装配点）、`web/src/components/layout/app-feedback.tsx`（App 组件统一反馈实例）、`web/src/components/ui/product/app-modal/app-modal.tsx`（弹窗包装组件合并 styles 而非全局覆盖）——支撑主题收敛、反馈实例与包装组件三条实践。

## 未核实

- `@ant-design/nextjs-registry` 的 npm 包元数据（版本、依赖）未单独打开包页核对，结论仅来自官方 use-with-next 文档。
- antd 官网 `5x.ant.design` 版本站本机打不开；v5 迁移文档改从 GitHub `5.x-stable` 分支核对（来源 [13]），以仓库分支内容为准。
- antd v6 各 minor 间的行为微调（如 `mask.blur` 默认值在 6.0–6.2 与 6.3+ 之间变化）来自迁移文档 [8] 的记录，读者应以升级时点的官方迁移文档为准。

## 延伸阅读

- 极客时间专栏《React Hooks 核心原理与实战》：其「Form」「使用浮动层」「按需加载」章节主题与本篇 Form、浮层、加载各节对应。
- 极客时间专栏《重学前端》（程劭非）：其「持续集成」章节主题与本篇迁移检查、条款落地方式对应。
