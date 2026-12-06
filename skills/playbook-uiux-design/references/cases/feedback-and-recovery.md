# 反馈与恢复案例：保存状态、Toast、骨架屏、断网、长任务与错误恢复

> **分工**：0.1 / 1 / 10 秒反馈时限、message vs Notification vs Modal 的容器选择、动效降级这些**方法论**在 `references/states-and-feedback.md`；表单场景的自动保存节奏与离开拦截在 `references/cases/forms.md`；乐观更新本身的实现机制与回滚代码在 `references/cases/selection-actions.md`。本文回答成熟产品实际怎么做、证据是什么、在 React + Ant Design 里怎么落地，重点是失败之后的恢复体验。

### 保存状态指示

- **解决什么问题**：自动保存的产品里，用户分不清「改了但没存」「正在存」「已存」「存失败」，编辑器尤其如此。
- **成熟做法**：
  - **未保存用常驻小标记，不弹提示**：VS Code 在标签页上显示圆点（●）标记未保存文件，资源管理器里给未保存文件数的徽标——改动在磁盘上还不存在，但崩溃恢复有备份兜底（Hot Exit）[7]。
  - **自动保存是可配置的策略而非唯一行为**：VS Code 的 `files.autoSave` 支持 `off`（默认，手动 ⌘S）/ `afterDelay`（默认 1000 毫秒）/ `onFocusChange` / `onWindowChange`——默认显式保存、把自动保存作为选项交给用户 [7]。
  - 保存成功的检查点由系统自动维护：Figma 每 30 分钟记录一个 checkpoint，当前版本随时与文件改动保持同步，断网或崩溃时也会补存 [12]。
  - 状态指示放在工作对象旁边（标签页、标题栏），而不是角落 toast——用户随时能对答案「存了吗」（判断）。
  - 「本地缓存成功」与「服务端持久化成功」必须区分措辞，前者是降级不是保存成功（判断，与 `references/states-and-feedback.md` 的立场一致）。
- **案例**：
  - VS Code → 标签页圆点 + Explorer 徽标 + 默认手动保存 + Auto Save 四档策略 + Hot Exit 退出备份 → [7]。
  - Figma → 全自动保存 + 30 分钟周期检查点，用户不需要「保存」这个动作本身 → [12]。
  - Notion → 离线编辑的页面在重连后自动同步；能力降级处才提示（部分块断网时在菜单里显示为不可用）→ [8]。
- **证据与研究**：未读到保存指示位置的对比研究；VS Code 与 Figma 的行为以官方文档为准 [7][12]。
- **在 React + Ant Design 里怎么做**：antd 没有现成的「保存状态」组件，用轻量组合自制：状态机 `saved | saving | unsaved | error`，标题栏右侧渲染一个小 Badge / Tag + 相对时间文字。结构示例（示例）：

```tsx
const labels: Record<SaveState, string> = {
  saved: "已保存", saving: "保存中…", unsaved: "未保存", error: "保存失败",
};
<Tooltip title={lastSavedAt ? `上次保存于 ${lastSavedAt}` : "尚未保存"}>
  <span className={cx("save-badge", state === "error" && "is-error")}>
    {state === "saving" && <LoadingOutlined spin />}   {/* 12px，不抢视觉 */}
    {labels[state]}
    {state === "error" && <Button size="small" onClick={retrySave}>重试</Button>}
  </span>
</Tooltip>
```

  边界：`saving` 用图标级 loading（文字旁 12px Spin），`error` 用文字 + 重试按钮，不用弹窗打断打字（判断）；保存中禁用危险操作（关闭页面）时用 `beforeunload`，挂载时机与限制见 `references/cases/forms.md`。
- **常见做砸的方式**：
  - 每次保存都弹「已保存」toast → 高频自动保存被 toast 淹没，噪声盖过真正的错误 → 改用常驻状态点（判断）。
  - 把「已写入本地缓存」显示成「已保存」→ 刷新后数据丢失，用户被骗一次就再也不信任指示 → 区分「已同步到服务器」与「暂存本机」（判断）。
  - 失败只显示红点不给重试入口 → 保存失败必须能原地恢复 → 状态点旁挂重试按钮（判断）。
- **什么时候不用**：纯只读页面没有保存语义；写操作即时生效（点击即落库）的产品用操作回执代替保存状态。

### Toast 的时长、堆叠与可操作性

- **解决什么问题**：toast 是最高频的反馈通道，太短读不完、太多互相淹没、需要操作的 toast 失效最快。
- **成熟做法**：
  - **默认 3 秒自动关闭、悬停暂停**：antd message 的默认 `duration` 是 3 秒，设 0 不自动关闭；`pauseOnHover` 默认开启 [2]。
  - **堆叠要有上限**：antd 用 `message.config({ maxCount })` 限制最大显示数，「超过限制时，最早的消息会被自动关闭」；6.4.0 起提供 `stack` 堆叠模式，超过阈值时把所有消息收起 [2]。
  - **带操作的 toast 要给足时间**：message 本身没有 closable / 按钮属性，要放「撤销」这类动作得用 `content` ReactNode 自渲染或改用 notification [2]；撤销按钮的存在意味着用户要完成第二个动作，存活时间要比普通确认长（判断，取值依据见 `references/states-and-feedback.md`）。
  - **撤销的可用性由存活时间决定**：NN/g 批评 Google Drive 把撤销放进几秒就消失的 snackbar，并建议撤销放在用户预期找到它的位置（工具栏 / 菜单）配合快捷键——toast 撤销只是快速通道，回收站才是主通道 [11]。
- **案例**：
  - antd message → 3 秒默认、悬停暂停、maxCount 顶掉旧消息、stack 收起模式 → [2]。
  - Google Drive（作为 NN/g 描述的案例转述）→ snackbar 撤销存活短，限制了撤销的价值 → [11]。
- **证据与研究**：未读到 toast 最佳时长的公开 A/B 数据；antd 默认值与堆叠行为以组件文档为准 [2]。
- **在 React + Ant Design 里怎么做**：普通回执（「已复制」）用默认 3 秒 message；带撤销的用 notification（支持按钮、停留更久）或 `content` 里内嵌按钮并调长 `duration`；静态方法不消费 Context，推荐 `App.useApp()` 拿到实例（官方推荐「顶层注册代替静态方法」）[2]。边界：一屏不要超过 2-3 条（maxCount 兜底）；错误类消息不要自动消失或延长到可读完为止——错误不是回执（判断）。
- **常见做砸的方式**：
  - 给每个请求成功都发 toast → 回执应该反映用户关心的操作而不是接口调用 → 只在操作完成点发一条（判断）。
  - 用 toast 承载需要决策的内容 → 3 秒后决策机会消失 → 改 Modal 或常驻通知，容器选择见 `references/states-and-feedback.md`。
  - 多个 toast 同时弹没有上限 → 旧消息顶掉机制是现成解法 → `maxCount` [2]。
- **什么时候不用**：< 0.1 秒的本地交互不加 toast；界面本身有可见状态变化（行内勾选）时不重复发回执。

### 骨架屏还是进度条

- **解决什么问题**：等待反馈有骨架屏、spinner、百分比进度三种主要形态，选错形态要么显得慢、要么没法传达进度。
- **成熟做法**：
  - **循环动画只给 2-9 秒的等待**：NN/g 的结论是「use a looped indicator for delays of 2–9 seconds and a percent-done indicator for delays of 10 seconds or more」[1]。
  - **10 秒以上给粗略剩余时间估计**：宁可报多、提前完成是惊喜；或给步骤数让用户自己形成预期 [1]。
  - **静态「加载中…」不要用**：系统卡住时用户「无从得知需要重启操作」——避免静态进度指示 [1]。
  - **防重复点击靠反馈不靠警告**：NN/g 指出威胁性文案用户「almost never read」，正确做法是让用户看到第一次点击已被接收并正在处理 [1]。
  - **骨架屏匹配最终版式**：antd Skeleton 的适用场景写明是「网络较慢，需要长时间等待加载处理」与图文较多的列表/卡片，且「只在第一次加载数据的时候使用」；`loading` 设为 false 时直接渲染子组件 [3]。
  - 短等待别用骨架屏：骨架屏自身有渲染成本，等它出现操作可能已经结束（判断，与 `references/states-and-feedback.md` 的时限表一致）。
- **案例**：
  - NN/g → 循环 2-9 秒、百分比 10 秒以上、步骤计数、避免静态指示的四段结论 → [1]。
  - antd Skeleton → 场景限定（慢网络、图文列表/卡片、仅首次加载）、`active` 动画、按 `avatar/paragraph/title` 匹配版式 → [3]。
  - antd Progress → `line` / `circle` / `dashboard` 三种形态，`steps` 属性表达步骤计数，`status` 支持 `success / exception / active` [4]。
- **证据与研究**：NN/g 明确警告静态指示与重复点击警告两类反模式 [1]；未读到骨架屏 vs spinner 的公开对照数据。
- **在 React + Ant Design 里怎么做**：按 `references/states-and-feedback.md` 的时限表选型；骨架屏用 `<Skeleton loading={pending} active avatar title paragraph={{ rows: 3 }}>` 包裹内容区，首屏列表配 `Skeleton.Button` / `Skeleton.Input` 占位控件 [3]；10 秒以上任务用 Progress 并给 `format` 文案（「已处理 12/50」示例）[4]。边界：骨架屏的行数与宽度尽量接近真实内容，避免加载完成后版式跳动（判断）；轮询类刷新不换骨架屏（非首次加载），保持旧内容 + 局部 loading [3]。
- **常见做砸的方式**：
  - 10 秒以上的等待配无限循环 spinner → 用户分不清卡死还是在跑 → 换百分比或步骤计数 [1]。
  - 每个卡片用全屏 spinner 逐个遮罩 → 骨架屏是为这类图文列表设计的 → `<Skeleton loading>` 包卡片 [3]。
  - 给进度条写精确到秒的剩余时间 → 估计不准反而失信 → 「至少还需 X」的保守值 [1]。
- **什么时候不用**：< 1 秒的局部刷新什么都不加；操作已被乐观更新即时呈现时不需要等待反馈。

### 乐观更新失败后的恢复

- **解决什么问题**：乐观更新把界面提前推到「已成功」，失败时必须把界面和用户认知一起拉回来。
- **成熟做法**：
  - **回滚是框架默认，恢复体验要自己补**：React `useOptimistic` 在 Action 抛错时自动回到乐观更新前的界面，但「你可以捕获错误来向用户展示消息」——回滚恢复界面，错误提示解释原因 [12]。
  - **恢复后给重试路径**：TanStack Query 的配方在 `onError` 用快照恢复、`onSettled` 无条件失效查询重新拉取——重拉本身就是一种「自动重试」；文档还提醒乐观更新可能失败、有时需要手动回滚 [13]。
  - 失败提示要区分「已回滚」和「进行中」：界面上消失 ≠ 数据已删除成功，文案要能回答「刚才那一下到底有没有生效」（判断）。
  - 重试要带着原参数原地执行，不要求用户重新填一遍（判断，错误恢复原则见 `references/states-and-feedback.md`）。
- **案例**：
  - React 官方文档 → 删除 todo 的乐观示例：失败时「条目自动重新出现在列表中」，catch 里 `setError(e.message)` 显示失败原因 → [12]。
  - TanStack Query → onMutate 快照 / onError 回滚 / onSettled 失效重拉的官方配方 → [13]。
- **证据与研究**：未读到乐观更新失败率与用户信任的公开研究；框架行为以两份官方文档为准 [12][13]。
- **在 React + Ant Design 里怎么做**：机制与代码在 `references/cases/selection-actions.md`；恢复体验的落点：回滚后用 message 说明「已恢复原状态」并用 notification 或行内 Alert 给「重试」按钮（重试调用同一个 mutation）；批量乐观操作失败时提供「已恢复 N 项，M 项失败」的汇总（判断）。边界：乐观期间用户又做了新操作，回滚只针对失败那一项，不把整个列表状态吞掉——TanStack 快照按 query 粒度、React 乐观状态按项粒度设计 [12][13]。
- **常见做砸的方式**：
  - 失败静默回滚 → 用户不知道操作失败了 → catch + message [12]。
  - 失败后把用户跳转回列表页重头再来 → 原地重试，保留上下文（判断）。
  - 用全局「网络错误」糊弄所有失败 → 区分超时（可重试）与业务拒绝（不可重试，说原因）（判断）。
- **什么时候不用**：见 `references/cases/selection-actions.md` 的「什么时候不用」：强校验写路径（权限、额度、支付）不乐观。

### 断网与重连的状态提示

- **解决什么问题**：网络断了用户不知道、重连了界面不恢复、断网期间的功能没有降级说明。
- **成熟做法**：
  - **连接错误要有常驻可见的横幅与恢复动作**：Slack 的连接故障文档列出「Slack cannot connect.」「For some reason, Slack couldn't load.」等错误横幅，并在错误下方直接提供「Click Restart Slack」按钮——错误与恢复动作绑在同一处 [9]。
  - **给用户自查路径而不是只报错**：Slack 文档给出状态页（「是否有正在处理的问题」）、网络自测入口（slack.com/help/test）与清除缓存步骤——把「是不是我这边的问题」变成可回答的 [9]。
  - **断网时降级功能而不是悄悄失败**：Notion 离线时把不可用的块在斜杠菜单里「显示为不可用（until you're back online）」，分享与权限编辑直接不可用——禁用 + 说明，而不是点了才报错 [8]。
  - **恢复要自动且说清楚冲突怎么处理**：Notion 离线编辑在重连后自动同步，文本编辑自动合并冲突；非文本编辑（如属性下拉）明确说明「只有一处更新能被保存」——把合并策略告诉用户 [8]。
  - 断网横幅用常驻组件不用 toast：断网是持续状态，toast 3 秒消失等于没说（判断）。
- **案例**：
  - Slack → 错误横幅 + Restart 按钮 + 状态页 + 网络自测 → [9]。
  - Notion → 离线可用页面标记、斜杠菜单禁用不可用项、重连自动同步与冲突说明、下载进度条 → [8]。
- **证据与研究**：未读到断网提示形态的对比研究。
- **在 React + Ant Design 里怎么做**：全局断网横幅用 `<Alert banner type="warning" showIcon closable={false} action={...}>`——官方描述 banner 是「页面顶部通告形式」，Alert 本身「非浮层的静态展现形式，始终展现，不会自动消失」[5]；监听 `online/offline` 事件切换横幅，重连后触发数据重取（判断）。不可用功能用 `disabled` + Tooltip 说明「恢复网络后可用」。结构示例（示例）：

```tsx
const [offline, setOffline] = useState(!navigator.onLine);
useEffect(() => {
  const on = () => setOffline(false), off = () => setOffline(true);
  window.addEventListener("online", on); window.addEventListener("offline", off);
  return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
}, []);
{offline && (
  <Alert banner type="warning" showIcon title="网络连接已断开，改动保存在本机，恢复后自动同步" />
)}
```

- **常见做砸的方式**：
  - 断网后所有按钮点了才报错 → Notion 的做法是提前禁用并说明恢复条件 [8]。
  - 重连后不刷新数据 → 界面继续展示断网期间的旧数据 → online 事件里失效缓存重取（判断）。
  - 把服务器故障和网络断开混成一个「网络错误」 → 服务器侧问题给状态页链接（Slack 的做法 [9]）。
- **什么时候不用**：纯本地无网络依赖的工具不需要断网态；瞬时抖动（< 2 秒自愈）可以只做细小提示，不打扰（判断）。

### 长任务：进度、可中断与部分完成

- **解决什么问题**：导出、批量处理、大文件上传这类十秒以上的任务，需要进度、能停、且失败后不前功尽弃。
- **成熟做法**：
  - **10 秒以上用百分比或步骤计数**，粗略剩余时间估计宁可保守 [1]。
  - **长任务必须可以停止**：NN/g 原话——「For actions that take a little while, give users the option to stop the process」，否则设计「劫持了系统控制权」让用户无能为力 [1]。
  - **进度要有真实来源**：antd Progress 的 `percent` / `steps`（步骤计数）/ `status`（含 `exception`）是现成载体 [4]；进度事件由任务接口推送，不前端伪造（判断）。
  - **部分完成要保留**：Notion 离线下载按页面逐个进行、有进度条，且能力边界明确（数据库只带第一个视图的前 50 行、子页面要单独下载）——部分可用也是可用，边界写清楚 [8]。
  - 任务结束给汇总（成功 N / 失败 M），失败项单独可重试（判断，模式细节见 `references/ai-product-ux.md` 的长任务模式卡）。
- **案例**：
  - NN/g → 循环 2-9 秒 / 百分比 10 秒以上 / 必须可停止的三段结论 → [1]。
  - Notion → 离线页面下载进度条 + 明确的能力边界（50 行、子页单独下载）→ [8]。
- **证据与研究**：NN/g 强调长等待的估计「Don't try to be exact」，模糊但保守的估计（「至少一分钟」）体验更好 [1]。
- **在 React + Ant Design 里怎么做**：任务卡片常驻（放在 notification 或页面内固定区域，不随路由消失，判断）；进度用 `<Progress percent status steps>`，`status="exception"` 表达失败子项 [4]；取消按钮调用任务接口的取消端点并处理「已取消但部分完成」的展示。结构示例（示例）：

```tsx
<Progress percent={task.progress} status={task.failed ? "exception" : "active"}
          format={() => `已处理 ${task.done}/${task.total}`} />
<Space>
  <Button danger onClick={cancelTask}>取消</Button>
  {task.failed > 0 && <Button onClick={retryFailed}>重试失败项（{task.failed}）</Button>}
</Space>
```

- **常见做砸的方式**：
  - 任务页跳走进度就丢 → 用户不知道任务还活着 → 进度全局可寻回（判断）。
  - 取消后清空已产出的部分 → 部分结果保留并标明「已中断」（判断）。
  - 长任务不给取消只能等 → 违反「必须可停止」[1]。
- **什么时候不用**：2-9 秒的任务循环动画就够 [1]；后台化成本高于前台等待的超短任务直接同步做。

### 错误页与重试

- **解决什么问题**：整页级失败（路由 404、权限不足、加载崩溃）需要解释原因并给下一步出路。
- **成熟做法**：
  - **错误页要说清发生了什么、给出路**：antd Result 定位是「反馈一系列操作任务的处理结果」，适用场景是「重要操作需告知用户处理结果，且反馈内容较为复杂时」，`extra` 属性就是「操作区」——放重试、返回等下一步入口 [6]。
  - **常见失败形态做成预设**：Result 内置 `success / error / info / warning / 403 / 404 / 500` 七种状态，缺省图标与配色，别自造第七种错误形态 [6]。
  - **错误不是 toast**：页面级失败用常驻结构表达，可关闭、可重试；Alert「始终展现，不会自动消失」并支持 `action` 放操作项，banner 模式用于页面顶部 [5]。
  - 重试按钮触发的是「原路径重放」，不是刷新整个应用（判断）。
- **案例**：
  - antd Result → 七种预设 + title/subTitle/extra 三段结构 → [6]。
  - antd Alert → 常驻横幅、四类型、banner 模式、`action` 自定义操作项 → [5]。
  - Slack → 错误下方直接放 Restart 按钮（错误与恢复动作同处）→ [9]。
- **证据与研究**：未读到错误页转化率的公开研究；「写清原因 + 恢复动作」的原则依据见 `references/states-and-feedback.md`（Nielsen 启发式 9）。
- **在 React + Ant Design 里怎么做**：路由级 404 / 403 用 `<Result status="404" title subTitle extra={<Button>返回首页</Button>}>` [6]；请求失败整块用 Alert + 重试按钮或 Result；文案模板沿用 `references/states-and-feedback.md`（动作 + 对象 + 后果 + 出路）。边界：错误页也要有主题一致性（明暗色）与返回链接，别让用户只有关闭标签一条路（判断）。
- **常见做砸的方式**：
  - 404 只有一只猫没有返回按钮 → 出路缺失 → extra 放返回与搜索入口（判断）。
  - 权限不足显示成 500 → 403 状态预设就是为这类区分准备的 [6]。
  - 错误页丢掉用户来路上下文 → 保留面包屑或返回上一页（判断）。
- **什么时候不用**：局部组件失败别整页替换——见下一节；可自动恢复的瞬态错误用横幅不用整页。

### 局部失败不拖垮整页

- **解决什么问题**：一个组件渲染崩溃会把整棵 React 树卸载成白屏，一个卡片失败不该带走整个工作台。
- **成熟做法**：
  - **用 Error Boundary 隔离失败范围**：React 官方机制——边界捕获子树的渲染错误并展示 fallback，没有边界时「React 会把出错组件的整棵 UI 从屏幕上移除」[10]。
  - **边界有明确的捕获范围**：事件处理器、异步回调、SSR、边界自身抛的错都**不**被捕获——数据请求失败走状态分支而不是靠边界兜底 [10]。
  - **粒度按信息架构分层**：React 文档建议给「会话列表」包一个边界、给「每条消息」包一个，而不用给每个头像都包——边界是架构决策不是装饰 [10]。
  - **函数组件写不了边界**：React 明确「currently no way to write an Error Boundary as a function component」，官方建议用现成的 `react-error-boundary` 库而不是自己写类组件 [10]。
  - fallback 里给「重试此区域」入口（重新渲染该子树），并保留该区域之外的一切可用（判断）。
- **案例**：
  - React 官方文档 → Error Boundary 的捕获范围、类组件实现要求、按信息架构分层的建议、react-error-boundary 推荐 → [10]。
- **证据与研究**：未读到边界粒度的量化研究；机制以 react.dev 为准 [10]。
- **在 React + Ant Design 里怎么做**：业务里包一层 `<ErrorBoundary fallback={...}>`（自研类组件一次写好全局复用，或直接用 react-error-boundary [10]）；fallback 用轻量 Alert（「这一块加载失败，重试」）而不是 Result 整页 [5][6]。结构示例（示例）：

```tsx
<ErrorBoundary
  fallback={
    <Alert type="error" showIcon title="评论列表加载失败"
           action={<Button size="small" onClick={reload}>重试</Button>} />
  }>
  <CommentList />
</ErrorBoundary>
```

  边界：请求失败的「空数据」与渲染崩溃的「组件错误」是两回事，前者用状态分支渲染空态/错误态，后者才进边界（判断）。
- **常见做砸的方式**：
  - 整个应用只包一个根级边界 → 任何局部崩溃都是整页白屏 → 按面板/卡片分层 [10]。
  - 把接口报错也塞给边界 → 边界捕获不了异步错误 [10] → 接口失败进状态分支。
  - fallback 是一张静态图没有动作 → 重试入口是 fallback 的最低配置（判断）。
- **什么时候不用**：极小的叶子组件不值得单独包边界；营销页这类无状态页面整页边界足够。

## 什么情况下不该照搬

- 30 分钟检查点、1000 毫秒自动保存延迟这类数值是各产品的工程决策，取值按自己业务定，不照抄 [7][12]。
- toast、骨架屏、进度条三选一按时限与内容形态决定，不要同一页面三种并用（判断，时限表见 `references/states-and-feedback.md`）。
- 错误页是最后手段：绝大多数错误应该在局部恢复，白屏级 Result 只留给路由级失败（判断）。

## 来源

- [1] [doc] https://www.nngroup.com/articles/progress-indicators/ —— NN/g 进度指示专文：循环动画 2-9 秒、10 秒以上百分比或步骤计数、粗略保守的时间估计、静态指示不可用、防重复点击警告不可用、长任务必须可停止。
- [2] [doc] https://ant.design/components/message-cn —— antd message：默认 duration 3 秒、pauseOnHover 默认 true、maxCount 超限自动关闭最早消息、stack 堆叠模式、无内置按钮属性、推荐 App/useMessage 代替静态方法。
- [3] [doc] https://ant.design/components/skeleton-cn —— antd Skeleton：适用场景（慢网络、图文列表/卡片、仅首次加载）、loading 为 false 时渲染子组件、active/avatar/paragraph/title 定制。
- [4] [doc] https://ant.design/components/progress-cn —— antd Progress：line/circle/dashboard 三形态、steps 步进、percent/status（success/exception/active）、format 自定义文案。
- [5] [doc] https://ant.design/components/alert-cn —— antd Alert：非浮层静态展现不会自动消失、四种类型、banner 页顶通告、closable、action 自定义操作项。
- [6] [doc] https://ant.design/components/result-cn —— antd Result：用于反馈重要操作且内容复杂的处理结果、success/error/403/404/500 等七种预设、extra 操作区。
- [7] [doc] https://code.visualstudio.com/docs/editor/codebasics —— VS Code 基础文档：未保存标签页圆点与 Explorer 徽标、files.autoSave 四档与默认关闭、afterDelay 默认 1000 毫秒、Hot Exit 崩溃恢复备份。
- [8] [doc] https://www.notion.com/help/use-pages-offline —— Notion 离线文档：桌面/移动端可用、重连自动同步、文本冲突自动合并而非文本只存一处、斜杠菜单禁用不可用块、下载进度条与数据库 50 行边界。
- [9] [doc] https://slack.com/help/articles/205138367-Troubleshoot-connection-issues —— Slack 连接故障文档：错误横幅文案、错误下方 Restart 按钮、状态页与 slack.com/help/test 网络自测、WebSocket 收信侧说明。
- [10] [doc] https://react.dev/reference/react/Component —— React 官方 Error Boundary：捕获子树渲染错误、不捕获事件处理器/异步/SSR/边界自身、fallback 用法、函数组件无等价物与 react-error-boundary 推荐、按信息架构分层包边界。
- [11] [doc] https://www.nngroup.com/articles/user-control-and-freedom/ —— NN/g 启发式 3 专文：Google Drive snackbar 撤销存活太短限制用处、撤销应放在预期位置并配快捷键。
- [12] [doc] https://help.figma.com/hc/en-us/articles/360038006754-View-a-file-s-version-history —— Figma 版本历史：每 30 分钟自动检查点、断网崩溃补存、当前版本随改动实时同步、订阅档位决定保留时长。
- [13] [doc] https://tanstack.com/query/latest/docs/framework/react/guides/optimistic-updates —— TanStack Query 乐观更新：onMutate 快照、onError 回滚、onSettled 失效重拉、乐观更新可能失败需手动回滚的提醒。

## 未核实

- Gmail「撤销发送」设置档位：本机打不开 support.google.com，未核对，未写入正文。
- Slack 断网时「Reconnecting...」横幅的具体文案：帮助中心文章列出的是连接错误横幅（「Slack cannot connect.」等），客户端横幅的动态行为未核对，未写成论断。
- GitHub Actions 运行页取消工作流的文档 URL：多次 404（docs 站结构改版），未核对，放弃引用。
