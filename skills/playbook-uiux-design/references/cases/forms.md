# 表单案例：登录注册、多步表单、校验时机、自动保存、选择器、日期范围、危险确认、离开拦截

> **分工**：本文是表单类交互的成熟产品案例、证据与 Ant Design 落地；placeholder 为什么不能当 label、校验时机的方法论基调见 `references/user-flows.md`，确认弹窗与撤销的取舍见 `references/states-and-feedback.md`。

### 登录与注册

- **解决什么问题**：登录注册是转化漏斗的入口，任何摩擦（记不住格式、密码被打错、双重确认框）都直接造成用户流失。
- **成熟做法**：
  - label 常驻输入框上方，提交按钮写动词短语（「Sign in / Create account」而不是「Submit」）[1]
  - 邮箱框用 `autocomplete="username"`、登录密码用 `current-password`、注册/改密用 `new-password`，让密码管理器正确接管 [1]
  - 提供密码可见性切换——「Usability suffers when users can't see the text they've entered」[1]
  - 砍掉「再输一遍密码 / 再输一遍邮箱」的确认字段，官方理由是会「increase abandonment rates」[1]
  - 允许手机号作为标识符，两段式登录（先邮箱后密码）可以用单个 `<form>` 实现 [1]
  - 前端校验只是体验层，后端必须再校验一次 [1]
- **案例**：
  - web.dev（Chrome 团队的登录表单指南）→ 以上逐条出自该指南：autocomplete 属性能被现代浏览器密码管理器识别；重复确认字段提高放弃率；提交后禁用按钮防止重复点击 → [1]
- **证据与研究**：未读到独立 A/B 数据；放弃率结论是 Google 团队在该指南中的经验表述 [1]。
- **在 React + Ant Design 里怎么做**：`Form` + `Input`（`type`/`autocomplete` 用原生属性透传）+ `Input.Password`（自带可见性切换）；提交按钮 `type="primary"` 占满宽度，提交中置 loading；失败保留全部输入，只清空密码字段（判断）。

```tsx
// 示例
<Form onFinish={signIn}>
  <Form.Item name="account" label="邮箱" rules={[{ required: true }]}>
    <Input type="email" autoComplete="username" />
  </Form.Item>
  <Form.Item name="password" label="密码" rules={[{ required: true }]}>
    <Input.Password autoComplete="current-password" />
  </Form.Item>
  <Button type="primary" htmlType="submit" block loading={loading}>登录</Button>
</Form>
```

- **常见做砸的方式**：
  - placeholder 当 label（灰字提示消失后才写规则）→ 违反 label 常驻原则，方法与证据见 `references/user-flows.md` → label 常驻、说明放输入框外。
  - 登录失败清空整个表单 → 用户重新输入邮箱，徒增摩擦 → 只清空密码框并聚焦。
- **什么时候不用**：纯 SSO 跳转的内部工具可以没有表单页，但一旦有表单，以上规则全部适用。

### 多步表单与分步进度

- **解决什么问题**：字段多时一整页表单压垮用户；需要拆步，并让用户知道一共几步、走到哪、能否回改。
- **成熟做法**：
  - 默认一页只问一个问题，帮用户聚焦「现在要答什么」[2]
  - 把多个相关问题合并到一页是例外，要有用户研究支撑（如内部高频服务）[2]
  - 中小规模流程在确认页收尾：分组展示全部答案，每组带「Change」链接 [3]
  - 从确认页点 Change 进入的页面要预填原值，改完「Continue」直接回到确认页而不是从头再来 [3]
  - 可选问题没填的在确认页显示「Not provided」，不留空白 [3]
- **案例**：
  - GOV.UK Design System（Question pages 模式）→ 「Start by asking one question per page」，并给出理由原文：帮助用户理解问题并专注作答；例外要靠 user research 判断 → [2]
  - GOV.UK（Check answers 模式）→ 确认页紧邻最终确认屏，summary list 按「Personal details」等分节，每节配 Change 链接并给读屏用户补上下文文本 → [3]
- **证据与研究**：GOV.UK 的拆页建议基于其用户研究团队的服务设计实践，原文未给具体数字 [2][3]。
- **在 React + Ant Design 里怎么做**：`Steps` 表达进度（已完成可点击回跳、未到的步骤禁点，判断）；每步独立 `<Form>` 实例或共用 `Form` 分区校验；最后一步渲染确认区 + 提交。长流程的「确认页」用 `Descriptions` 按组分节，每节右上角放「修改」。

```tsx
// 示例
const [step, setStep] = useState(0);
<Steps current={step} items={[{ title: "基本信息" }, { title: "内容配置" }, { title: "确认" }]} />
{step === 0 && <StepInfoForm onDone={(values) => { cache.current.info = values; setStep(1); }} />}
{step === 2 && <Descriptions items={buildItems(cache.current)} />}
```

- **常见做砸的方式**：
  - 步骤条上未到的步骤也可点击 → 跳步提交时数据缺失或校验爆炸 → 按完成态开放回跳，前向只能顺序走。
  - 拆页后丢了「一共几步」的预期 → 用户不知道还要填多久 → Steps 或「第 2 步，共 3 步」文案常驻（判断）。
- **什么时候不用**：只有 2-3 个字段时单页表单 + 一次提交更直接 [2]。

### 行内校验的时机（输入中、失焦、提交）

- **解决什么问题**：校验太早会打断输入（打到一半就报错），太晚（只在提交）又让用户返工；时机决定表单的体验上限。
- **成熟做法**：
  - 默认在用户离开字段（blur）时校验，而不是输入途中 [4]
  - 定长输入（邮编、手机号、卡号）达到目标长度后即可即时校验 [4]
  - 字段修正后必须按键级重校验，不能只等下次 blur——否则改对了错误还在 [4]
  - 提交时在页顶给出错误摘要，同时字段旁给具体错误，两处文案一致 [5]
  - 错误文案写「出了什么问题 + 怎么改」，并沿用 label 的语言；禁用「输入无效」这类空话 [5]
  - 出错不清空已填内容，让用户对照修改 [5]
- **案例**：
  - Baymard Institute → 建议「the validity of each field input should be checked when the user leaves the field — for example using an onblur event」，定长输入例外；其基准中 31% 的站点完全没有行内校验；报告引用真实用户对过早报错的抱怨（「我都还没填完，凭什么说我邮箱错了」）→ [4]
  - GOV.UK（Error message 组件）→ 「Show an error message next to the field and in the Error summary component」；错误要「explain what went wrong and how to fix it」，禁止 generic 文案与「valid/invalid」措辞；屏幕阅读器额外播报「Error:」前缀 → [5]
  - Ant Design Form → `validateTrigger` 默认 `onChange`，可在 Form、Form.Item、单条 rule 三级覆盖；`scrollToFirstError` 提交失败时滚动到第一个错误字段 → [6]
- **证据与研究**：Baymard 数字来自其电商 UX 基准 [4]；未读到针对时机的对照实验数据。
- **在 React + Ant Design 里怎么做**：想要「失焦 + 提交」的节奏就把 `validateTrigger="onBlur"`（antd 默认是 `onChange`，会把错误在输入途中顶出来，判断：中文输入法组合期间尤其打断）；错误文案走 `validateMessages` 模板全局统一；提交成功回调只放 `onFinish`，失败处理放 `onFinishFailed` [6]。

```tsx
// 示例
<Form validateTrigger="onBlur" scrollToFirstError
  onFinish={submit} onFinishFailed={({ errorFields }) => report(errorFields)}>
  <Form.Item name="slug" label="标识" rules={[
    { required: true }, { pattern: /^[a-z][a-z0-9-]*$/, message: "以小写字母开头，只能含小写字母、数字和连字符" },
  ]}>
    <Input />
  </Form.Item>
</Form>
```

- **常见做砸的方式**：
  - 输入第一个字符就报「格式不正确」→ 用户被迫先容忍红色错误再继续打字 → blur 时校验，定长字段才即时 [4]。
  - 修正后错误不消失，要等失焦 → 用户以为没改对，反复重试 → 该字段保持「已在监听」状态，输入变化即时重校验 [4]。
- **什么时候不用**：字段极少的一次性表单，只在提交时校验即可（判断：拆太细反而增加跳焦干扰）。

### 自动保存与保存状态指示

- **解决什么问题**：编辑器、画布这类长会话场景，靠手动保存按钮会丢工作；自动保存要解决「保存了没有、能不能反悔」两个疑虑。
- **成熟做法**：
  - 自动保存必须配版本历史出口，且恢复是非破坏的——回退后当前版本仍在历史里 [7]
  - 自动检查点有明确节奏（Figma 每 30 分钟一个 checkpoint），断网、崩溃等异常时也补存 [7]
  - 用户可以主动命名版本，把「自动的时间线」变成「有语义的里程碑」[7]
  - 保存状态对用户可见（「已保存」/「保存中」），不能只默默存（判断：状态不可见时用户会手动 Ctrl+S 求安心）
- **案例**：
  - Figma → 官方帮助文档：自动 checkpoint 每 30 分钟记录一次、当前版本持续跟随改动，断网或崩溃时补 checkpoint；恢复旧版本是安全的——「you can still access the current version in the file's version history」；支持给版本命名与描述 → [7]
- **证据与研究**：未读到 A/B 数据。
- **在 React + Ant Design 里怎么做**：判断：antd 无现成组件；内容变更做防抖提交，页面角落用文字（「已保存 12:03」）或 `Tag` 表状态；保存中失败要红字 + 重试入口；保存动作不要覆盖用户的撤销栈。

```tsx
// 示例
const { mutate } = useMutation(saveDoc, { retry: 2 });
const debouncedSave = useMemo(() => debounce((v) => mutate(v), 800), [mutate]);
// 状态机：idle -> saving -> saved(time) / failed(retry)
```

- **常见做砸的方式**：
  - 自动保存但没有任何状态指示 → 用户不确定内容是否已存 → 明示「保存中 / 已保存 + 时间」。
  - 自动保存了却没有撤销/历史出口 → 用户一次误改无法回退，比不自动保存更可怕 → 起码留 undo 栈或版本快照 [7]。
- **什么时候不用**：字段少、生命周期短的表单用显式保存按钮更清晰，自动保存是长会话编辑场景的工具（判断）。

### 下拉选择与搜索型选择

- **解决什么问题**：选项一多（成员、项目、素材），普通下拉翻页找不到；选择器要能搜索、远程加载，并把加载与空态讲清楚。
- **成熟做法**：
  - 本地小数据集用默认的本地过滤；远程数据必须关掉本地过滤、把搜索交给服务端 [8]
  - 远程搜索要配防抖、请求时序控制（慢请求不能覆盖快请求的结果）与加载状态 [8]
  - 请求中显示 loading；确实无结果才显示「暂无数据」空态 [8]
  - 多选限制最大数量，已选项过多时折叠展示 [8]
  - 提交时同时需要 label 和 value 时用 `labelInValue` 结构 [8]
- **案例**：
  - Ant Design Select → 官方「搜索用户」示例明确标注「远程搜索，防抖控制，请求时序控制，加载状态」；`filterOption` 默认本地过滤，远程场景应设 `false`；`loading`、`notFoundContent`（默认「暂无数据」）、`maxCount`、`maxTagCount`（含 `responsive` 折叠）都有对应 prop → [8]
- **证据与研究**：未读到独立研究；以上为组件 API 层面的官方约定 [8]。
- **在 React + Ant Design 里怎么做**：远程选择器用 `showSearch` + `filterOption={false}` + `onSearch`（防抖后请求）；结果列表项带描述时用 `options` 自定义渲染；防抖期间发新请求要作废旧请求（AbortController 或序号守卫）[8]。

```tsx
// 示例
<Select
  showSearch
  filterOption={false}
  loading={searching}
  notFoundContent={searching ? <Spin size="small" /> : "没有匹配的成员"}
  onSearch={(kw) => searchMembers(kw)}
  options={members.map((m) => ({ value: m.id, label: m.name }))}
/>
```

- **常见做砸的方式**：
  - 远程数据忘了 `filterOption={false}` → 本地过滤把服务端返回的结果二次筛掉，明明搜到了却「无结果」→ 显式关闭本地过滤 [8]。
  - 空态文案「暂无数据」长期常驻 → 加载中也被当成没有 → 用 `loading` 区分两种状态 [8]。
- **什么时候不用**：选项 5 个以内用 Radio，可见即选完，比开下拉快（判断）。

### 日期与时间范围选择

- **解决什么问题**：报表、任务筛选几乎都要时间段；两个独立日期框要靠用户自己保证先后顺序，范围选择器从交互上消灭这类错误。
- **成熟做法**：
  - 范围用专门的 RangePicker：值是二元数组，起止联动（先选起点再选终点）[9]
  - 面板内置预设快捷范围（今天 / 近 7 天 / 自定义），且预设值支持函数（「至今」这类动态终点）[9]
  - 无效日期在面板上直接置灰：`disabledDate` 或 `minDate`/`maxDate`，而不是提交后才报错 [9]
  - 带时间时注意确认步骤（`needConfirm`）与默认格式变化（`showTime` 后格式自动带上时分秒）[9]
  - 展示格式（`format`）与存储值（dayjs 对象）分开处理，别把格式化字符串存进业务数据 [9]
- **案例**：
  - Ant Design DatePicker → `presets` 预设范围，5.8.0 起预设 value 可以是函数，适合「至今」；`disabledDate` 从 5.14.0 起带 `info.from` 支持动态区间限制（如「不超过 30 天」）；`needConfirm` 为 `false` 时失焦即生效；`allowEmpty` 允许起止留空 → [9]
- **证据与研究**：未读到；属组件能力与官方用法 [9]。
- **在 React + Ant Design 里怎么做**：`RangePicker` + `presets`（用函数返回动态值）；限制跨度用 `disabledDate` 配合 `info.from`；业务上必须有值时开 `allowClear={false}`（判断），可空时 onChange 里同时处理 `null`。

```tsx
// 示例
<RangePicker
  allowEmpty={[false, false]}
  presets={[
    { label: "近 7 天", value: () => [dayjs().add(-6, "d"), dayjs()] },
    { label: "至今", value: () => [dayjs("2026-01-01"), dayjs()] },
  ]}
  disabledDate={(d, { from }) => from != null && Math.abs(d.diff(from, "d")) > 90}
  onChange={(range) => setRange(range)}
/>
```

- **常见做砸的方式**：
  - 两个独立 DatePicker 拼「起始」和「结束」 → 用户可以选 start > end，提交时才爆错 → 用 RangePicker 让交互本身防错 [9]。
  - `onChange` 只处理非空 → 允许清空的组件一旦传回 `null` 就崩 → 判空分支写在状态层。
- **什么时候不用**：只需要单日（如「导出某天」）就用单 `DatePicker`，范围面板反而多一步（判断）。

### 危险操作的输入确认

- **解决什么问题**：删除空间、清空数据这类不可撤销的操作，必须给用户一道「确认对象、看清后果」的关卡，同时不能把确认做成可无脑跳过的仪式。
- **成熟做法**：
  - 确认文案写后果与波及范围（「永久删除…不可恢复」「会同时删除 fork」），不写「确定吗」[10]
  - 高危操作用输入对象名确认：原文要求「in the text box, type the name of the repository you want to delete」，并配两步勾选确认理解后果 [10]
  - 确认按钮用 danger 语义色，与普通主操作区分 [10][11]
  - 轻量危险操作用气泡确认（Popconfirm）而不是全屏模态——官方定位「交互形式更轻量」[11]
  - 确认框文案里带上具体对象名，防止用户看错目标（判断）
- **案例**：
  - GitHub（删除仓库）→ 文档原文：「Deleting a repository will permanently delete team permissions. This action cannot be undone.」；删除流程要求先勾选两项后果确认，再手动输入仓库名验证；同时说明部分仓库 90 天内可恢复 → [10]
  - Ant Design Popconfirm → `title`/`description` 分层给后果说明，`okButtonProps` 可传 `danger`，支持确认异步关闭（等删除请求成功再收起气泡）→ [11]
- **证据与研究**：未读到 A/B 数据；「可撤销优先于确认」的取舍原则见 `references/states-and-feedback.md`。
- **在 React + Ant Design 里怎么做**：普通删除（可撤销）走撤销通道不弹窗；不可撤销的删除用 `Modal.confirm`：`okText` 写动词、`okButtonProps={{ danger: true }}`、`content` 写后果与对象名；空间/批量级删除升级为自建对话框 + 输入名称校验（对照 GitHub 模式）[10][11]。

```tsx
// 示例
Modal.confirm({
  title: `删除空间 ${space.name}`,
  content: "空间内全部画布与素材将被永久删除，此操作不可恢复。",
  okText: "删除", okButtonProps: { danger: true },
  onOk: () => deleteSpace(space.id),
});
```

- **常见做砸的方式**：
  - 所有删除一律弹「确定吗？」→ 训练出无脑点确定的用户，真正的危险时刻确认失去防护力（取舍分析见 `references/states-and-feedback.md`）→ 可撤销的做撤销，不可撤销的才确认且写后果 [10]。
  - 确认框标题「删除」但正文不带对象名 → 空间列表误点别行时删错对象 → 标题和正文都含对象名（判断）。
- **什么时候不用**：进回收站、可撤销的删除不需要确认弹窗——撤销比确认更不打断。

### 离开未保存内容时的拦截

- **解决什么问题**：用户在长表单/编辑器里改了一半，误点导航或关标签页会丢工作；拦截要在「丢工作」和「每次离开都被骚扰」之间取平衡。
- **成熟做法**：
  - 只在确有未保存修改时才挂 `beforeunload`，保存后移除监听——MDN 原文建议「listen for beforeunload only when users have unsaved changes」[12]
  - 浏览器原生确认框文案不可自定义，这是安全限制，别指望写引导文案 [12]
  - 现代浏览器要求页面先有用户交互（sticky activation）才会弹框 [12]
  - 移动端可能根本不触发该事件，不能把它当保存手段；可靠的状态保存用 `visibilitychange` 兜底 [12]
  - 应用内路由跳转不触发 beforeunload，要用应用内的确认框（判断：SPA 场景的原生拦截只覆盖关标签/刷新）
- **案例**：
  - MDN（beforeunload 事件）→ 触发条件、`preventDefault()` + `returnValue` 兼容写法、三条限制（sticky activation、文案不可定制、移动端不可靠）均出自该页；并明确「not Baseline」，建议配合 `visibilitychange` 做可靠保存 → [12]
- **证据与研究**：未读到可用性研究数据。
- **在 React + Ant Design 里怎么做**：维护 `dirty` 状态，dirty 时挂监听、保存后移除；应用内跳转用 `useBlocker`（React Router）弹 `Modal.confirm`，文案写「未保存的修改将丢失」[12]。

```tsx
// 示例
useEffect(() => {
  if (!dirty) return;
  const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = true; };
  window.addEventListener("beforeunload", handler);
  return () => window.removeEventListener("beforeunload", handler);
}, [dirty]);
```

- **常见做砸的方式**：
  - 常驻 `beforeunload`（不管有没有修改）→ 每次关闭都被弹框，很快变成肌肉记忆式确认 → 绑定 dirty 状态，干净时移除 [12]。
  - 在 `beforeunload` 里发异步保存请求 → 事件不等待异步，请求大概率发不出去 → 同步写 localStorage，回来时恢复（判断）。
- **什么时候不用**：自动保存 + 版本历史可回退的编辑器可以不做离开拦截（判断：Figma 类模型里离开不丢内容，见上文自动保存案例）。

## 来源

- [1] [doc] https://web.dev/articles/sign-in-form-best-practices —— 登录表单：autocomplete 属性、密码可见性、按钮文案、取消双重确认字段。
- [2] [doc] https://design-system.service.gov.uk/patterns/question-pages/ —— GOV.UK「一页一问」原则与合并分组的例外条件。
- [3] [doc] https://design-system.service.gov.uk/patterns/check-answers/ —— GOV.UK 确认页模式：分节 Change 链接、预填回跳、Not provided。
- [4] [doc] https://baymard.com/blog/inline-form-validation —— Baymard：blur 校验建议、定长输入例外、过早报错的用户证据、31% 站点无行内校验。
- [5] [doc] https://design-system.service.gov.uk/components/error-message/ —— GOV.UK 错误消息：字段旁 + 摘要双通道、文案规则、不清空输入。
- [6] [doc] https://ant.design/components/form-cn —— Form 的 validateTrigger 默认值、rules、onFinish/onFinishFailed、scrollToFirstError、validateMessages。
- [7] [doc] https://help.figma.com/hc/en-us/articles/360038006754-View-a-file-s-version-history —— Figma 自动 checkpoint 节奏、非破坏恢复、命名版本。
- [8] [doc] https://ant.design/components/select-cn —— Select 的 showSearch/filterOption/远程搜索示例（防抖、时序、加载态）、loading、notFoundContent、maxCount。
- [9] [doc] https://ant.design/components/date-picker-cn —— RangePicker 的 presets（函数值）、disabledDate 与 info.from、needConfirm、showTime、allowEmpty。
- [10] [doc] https://docs.github.com/en/repositories/creating-and-managing-repositories/deleting-a-repository —— GitHub 删除仓库：后果文案、勾选确认、输入名称确认、90 天恢复窗口。
- [11] [doc] https://ant.design/components/popconfirm-cn —— Popconfirm 的定位（比模态轻量）、title/description、okButtonProps、异步关闭。
- [12] [doc] https://developer.mozilla.org/en-US/docs/Web/API/Window/beforeunload_event —— beforeunload 的标准行为、三条限制、visibilitychange 建议。

## 未核实

- LukeW「Inline Validation in Web Forms」2009 年对照研究的具体数字（完成率 +22%、错误 -22% 等）：原页面未能打开核实，只引用了 Baymard 对该研究的转述口径之外的自身基准数据 [4]。
- NN/g 关于 autosave 的专题文章：未能找到可打开核实的 URL，「用户畏惧自动保存」的说法没有可靠出处，本文改用 Figma 官方文档作为自动保存证据。
