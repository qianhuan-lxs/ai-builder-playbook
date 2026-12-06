# AI 产品交互：Microsoft HAX 四阶段落到具体界面模式

> **解决什么问题**：AI 功能特有的三个难题——等待（生成以十秒计）、不确定性（输出可能错）、新颖的出错方式（幻觉而非崩溃）——该怎么在界面上处理。
> **何时读**：设计 AI 生成、对话、Agent、审批功能时；争论「AI 输出要不要确认」「失败了怎么办」时。
> **贯穿示例**：「墨水台」AI 写作工作台的右侧 AI 助手面板：续写 / 改写选中段落（流式输出）、事实改写附素材引用、项目级分享与成员邀请走审批。每个模式给出触发条件、界面要素、失败时的表现、可访问性要求。

## 问题与骨架

AI 功能用通用 UI 规则覆盖不了：等待更长、结果不可靠、出错方式是「说得像真的但错了」。微软把这类问题整理成 HAX Toolkit（Human-AI eXperience Toolkit）：Guidelines 基于 20 余年 HCI 研究与 2019 年 CHI 论文（Amershi et al.），配套 HAX Workbook（按团队情况选择适用准则）与 HAX Playbook（演练故障场景）[1]。

评审骨架就用它：

- Guidelines for Human-AI Interaction 共 18 条，按用户体验四阶段组织：**初次交互时 / 交互过程中 / AI 出错时 / 长期使用中** [2]。18 条的官方条目名已逐条核对过（见 [8]），引用条目时以官方原文为准。
- HAX Design Patterns 对其中 8 条准则给出可复用解法，模式编号继承所属准则号（G1 开头的模式实现准则 1），每个模式统一按 Problem / Solution / When to use / How / User benefits / Common pitfalls / 示例 的结构描述 [3]。

四阶段 × 墨水台的对照（评审时按此表逐格过，不留未讨论项）：

| 阶段 | 该阶段要回答的问题 | 对应准则（官方条目名 [8]） | 墨水台落点 |
| --- | --- | --- | --- |
| 初次交互时 | 系统能做什么、能做到什么程度 | Make clear what the system can do；Make clear how well the system can do what it can do | AI 面板空态：示例 prompt + 常驻能力说明 |
| 交互过程中 | 请求是否被接收、正在做什么、能否打断 | Support efficient invocation；Support efficient dismissal | 流式输出 + 随时取消（模式 A） |
| AI 出错时 | 出错可否发现、纠正、恢复 | Support efficient correction | 失败保留上下文 + 产出三选（模式 B） |
| 长期使用中 | 记忆、个性化、变化是否透明 | Remember recent interactions；Encourage granular feedback；Notify users about changes | 生成历史可检索、单次输出可点赞点踩、用量透明 |

判断：评审时把 18 条逐条标注「适用 / 不适用 + 理由」，不留未讨论项——这套流程本身比任何单条准则都重要。上表「对应准则」列的归组按准则编号惯例填写，官方的逐条阶段归属以 guidelines 页面的四阶段视图为准 [2]。

## 18 条准则速查（条目名核对自官方 Design Library [8]）

评审时逐条过，不要只挑认识的几条。条目名如下，编号沿用官方顺序：

1. Make clear what the system can do
2. Make clear how well the system can do what it can do
3. Time services based on context
4. Show contextually relevant information
5. Match relevant social norms
6. Mitigate social biases
7. Support efficient invocation
8. Support efficient dismissal
9. Support efficient correction
10. Scope services when in doubt
11. Make clear why the system did what it did
12. Remember recent interactions
13. Learn from user behavior
14. Update and adapt cautiously
15. Encourage granular feedback
16. Convey the consequences of user actions
17. Provide global controls
18. Notify users about changes

评审工作表长什么样（墨水台摘两行示例）：

| 准则 | 适用？ | 理由与落点 |
| --- | --- | --- |
| 8. Support efficient dismissal | 适用 | 建议「丢弃」按钮一步可达；收起面板不清空草稿 |
| 13. Learn from user behavior | 暂不适用 | 当前版本无个性化训练；若引入，先满足记忆可见、可清除 |

## 初次交互时

- 产品名与入口要暗示功能；机器人被问「你能做什么」时如实自报能力——这来自 NN/g 对低 AI 素养用户的定性研究 [4]。
- 新手引导要短、能省则省：避免弹窗轮播（用户会当广告关掉），把提示延迟到首次使用该功能的场景；示例给通用型任务（如「帮我生成文案」）而非小众示例 [4]。
- 设定合理预期（四阶段第一组的主题 [2]）：明示能力边界与「结果可能不准确」。判断：落到界面上，用生成面板里一句常驻说明，而不是一次性弹窗。

墨水台 AI 面板的空态文案（示例，可直接改写）：

```
试试这些：
· 帮我续写这一段
· 把这段改得更口语
· 总结这篇草稿的要点
以上是示例，你可以输入任何写作指令。
AI 输出可能不准确，采纳前请核对事实与引用。
```

判断：前三行是通用型示例 [4]，最后一行是常驻的预期设定——它始终渲染在面板底部，不靠用户「第一次打开」记得住。

## 交互过程中

- 等待设计：响应时限要求超过 10 秒的等待必须有可中断的进度指示 [5]；多步骤长任务用步骤计数或百分比（模式 F）。流式输出正是把大于 1 秒的等待改造成 0.1 秒级即时反馈的手段——判断：流式是 AI 产品单个最重要的 UX 决策。
- 生成中：流式呈现 + 明确的「正在生成」状态 + 随时可取消。判断：取消后不要清空已生成部分，转为草稿。
- 组件层不手写：Ant Design X 提供 `@ant-design/x` 聊天 UI 组件、`@ant-design/x-markdown` 高性能流式 Markdown 渲染（公式、代码高亮、mermaid）、`@ant-design/x-sdk` 数据流管理，模型接入示例覆盖 OpenAI、Qwen [6]。判断：先查它的组件清单再决定自研。
- 判断：中途展示部分结果时要标明「未完成」，避免用户把半成品当终稿。

### 流式输出的四个具体问题（墨水台落法）

| 问题 | 做法 | 依据 / 判断 |
| --- | --- | --- |
| 自动滚动 | 用户停在输出底部时跟随滚动；一旦向上滚动看前文，立即停止自动滚动，给「回到最新」按钮 | 判断；页面自己滚动属于自动更新内容，需要可暂停、可控制 [11] |
| 中断 | 取消按钮显式调用流的 `close()`——EventSource 断线默认自动重连 [12]，不 close 的话「取消」会变成「重连」；已生成部分转「未完成」草稿，不清空 | 机制依据 [12]；转草稿是判断 |
| 重连后的状态 | 断线时显示「连接中断，正在恢复」；服务端给每个事件一个 `id:`，浏览器重连时自动携带 last event ID，服务端从该事件之后续发，内容衔接不重复 [12]；重连超过上限（示例取值 3 次）才转失败态 | 机制依据 [12] |
| 复制半截内容 | 流式期间就允许复制已生成部分（写作场景用户边等边用）；复制按钮复制「截至当前」文本；「未完成」标记放在文本区外，不混进复制内容 | 判断 |

判断：以上四条都是「流式接上了之后才暴露」的问题，一次性 demo 看不出来，必须拿真实长文本生成试过才算验证。

## AI 出错时

- 生成失败必须保留用户输入与上下文、原地重试，而不是把用户打回表单（判断；对应 Nielsen 错误恢复 [7]）。
- 生成请求的 UI 状态机（墨水台，示例可抄）：

| 状态 | 进入条件 | 界面表现 | 可访问性 |
| --- | --- | --- | --- |
| 空闲 | 初始 / 上次操作结束 | 输入框 + 空态示例 prompt | 常规 |
| 生成中 | 用户提交 | 流式文本 +「正在生成」+ 取消按钮 | 状态变化经 `role="status"` 播报一次 [13] |
| 完成 | 流正常结束 | 建议卡片 + 三选按钮 | 播报「已完成」，焦点不动 |
| 失败 | 断网 / 上游错 / 超时 | 保留 prompt 与已生成部分 + 错误文案 + 重试 | 播报失败原因 |
| 已取消 | 用户点取消 | 已生成部分标记「未完成」，转草稿卡片 | 播报「已取消，内容已保留」 |
| 额度不足 | 用量校验失败 | 剩余额度 + 恢复时间 + 管理入口；不用错误样式——这不是故障 | 播报额度状态 |

判断：失败态是界面的一等状态，不是 `console.error`——上表每个分支都要有对应 UI 与文案；额度不足从「错误」里拆出来单列，避免吓到用户。
- 不确定性显式呈现：置信度措辞、来源引用、「结果可能不准确」类提示；不用确定口吻呈现不可靠输出（详见模式 D）。判断：幻觉风险下，「虚假确定」是最贵的 UX 错误。
- 每个产出物给三选：采纳 / 修改 / 丢弃，不静默落库（判断）。

## 长期使用中

- 生成历史可检索、可再次打开（判断）。
- 用户反馈闭环：对单次输出提供赞同 / 反对并可附言（判断）。
- 个性化与记忆要可见、可清除。判断：不可见的记忆会变成「它怎么知道这个」的惊悚时刻。
- 用量额度是长期透明性的典型需求。墨水台落法：面板常驻剩余额度（「本月还剩 42 次」示例取值）；用量到 80%（示例取值）时提醒一次，不要每次生成都催；用尽后生成入口转成「说明 + 管理入口」而不是直接消失。判断：额度提醒放在生成动作旁边（面板底部），用户要的是「够不够用」的可预期，不是打断。

## 确认 / 撤销 / 审批：按风险分三档

判断（综合 HAX 四阶段中的「AI 出错时」关注点 [2] 与可撤销原则 [7]）：

- 低风险生成（草稿、建议）：直接产出，默认可撤销。
- 中风险（覆盖用户已有内容）：可撤销优先；撤销不了的加确认。
- 高风险（发布、对外分享、花钱、覆盖唯一文件）：事前审批门槛 + 事后撤销双轨。只做阻塞式审批弹窗而没有事后撤销通道，是最常见的做错方式。
- 审批界面要说清「批的是什么」：展示 diff 或预览，不给抽象描述（判断）。

## 六个落地模式卡

按 HAX Design Patterns 的结构写 [3]，内容为实践建议（判断，依据随标注）。

### 模式 A：流式输出

- **触发条件**：任何预计超过 2 秒的文本 / 代码生成（判断；响应时限依据 [5]）。
- **界面要素**：token 级流式渲染、「正在生成」状态、取消按钮；完成后「重新生成」；自动滚动 / 中断 / 重连 / 复制的具体做法见上文表格。
- **失败时的表现**：断线先自动重连并显示恢复中（EventSource 默认行为 [12]），重连失败转失败态，保留已生成部分与原始 prompt，可原地重试。
- **可访问性**：状态变化（开始 / 完成 / 失败 / 已取消）放进一个常驻的 `role="status"` 区域播报 [13][14]；流式正文本身不进 live region——逐 token 更新会持续轰炸读屏用户（判断；live region 的 polite / assertive 语义与「先建区、后更新」要求见 MDN [13]，WCAG 4.1.3 同时提醒避免过度播报 [14]）。
- **Common pitfalls**：流式期间禁止编辑却不提示；取消时清空全部已生成内容；把打字机光标当核心体验（判断：状态可见优先于「AI 感」动效）。

### 模式 B：产出三选

- **触发条件**：任何会写入用户数据的 AI 产出（续写插入正文、批量整理落稿）。
- **界面要素**：采纳 / 修改 / 丢弃三个动作 + 采纳前「建议态」视觉（墨水台用建议色块，与正文区分）；采纳后 toast 提示可撤销。
- **失败时的表现**：产出动作本身失败（插入失败、额度不足）时，建议卡片保留在面板，提示原因，不丢已生成内容。
- **可访问性**：三个动作是标准按钮组，键盘可达；「建议色块」与正文的区分不能只靠颜色，加边框或「AI 建议」文字标签（判断）。
- **Common pitfalls**：只给「重新生成」没有「丢弃」；产出静默写入正式数据；三选按钮藏在溢出菜单里（判断：丢弃和采纳应该是同级动作，不是「更多」里的次级选项）。

### 模式 C：能力自报

- **触发条件**：AI 面板空态、用户首次打开、用户询问能力时。
- **界面要素**：空态给三条通用型示例 prompt；被问「你能做什么」时如实回答；常驻预期设定一句话（见「初次交互时」的空态文案）。
- **失败时的表现**：用户输入超出能力范围（如「帮我画图」）时，明确说做不到并给最接近的替代（改用素材库插图），不硬答。
- **可访问性**：示例 prompt 是可点击按钮而非纯装饰文本，屏幕阅读器用户同样能一键填入。
- **Common pitfalls**：示例只给小众玩法；用营销话术夸大能力（依据：NN/g onboarding 研究 [4]）。

### 模式 D：不确定性呈现

- **触发条件**：输出包含事实性断言、引用外部素材，或输出质量波动大时。纯文学润色不需要置信信息（判断）。
- **界面要素**：四件可选用法，按场景挑：第一人称不确定措辞（「我不完全确定，但…」）；高 / 中 / 低档位标签；多候选并列 + 一致性对照；来源引用。全部来自 NN/g 对幻觉的对策研究 [10]——并注意它提醒的「光环效应」：展示引用会让用户放松核查，所以引用必须可点开验证。
- **何时显示置信信息**：高风险断言（事实、数据、引用）逐条给来源与低置信标记；一般改写不显示数字置信度——数字给不出来，假数字本身就是幻觉（判断 + [10]）。
- **失败时的表现**：拿不到引用素材时，改写说明降级为「未找到素材，仅做语言润色」，不假装有引用（判断）。
- **可访问性**：置信标签不能只靠红黄绿颜色，同时给文字（「低置信」）；提示常驻面板内，读屏用户可达。

### 模式 E：审批通道

- **触发条件**：操作对外生效或不可逆——墨水台里是「分享链接公开到互联网」与「邀请成员为可编辑者」。
- **谁批、批什么**：单人场景申请人与审批人重合，审批退化为有意识的二次确认（写后果的确认弹窗）；团队场景区分两者：邀请可编辑者需项目拥有者批准。审批界面必须展示内容本身——分享出去的预览、权限变更 diff——不给「将分享该项目」一句抽象话（判断；对应 HAX 准则「让用户看到行为的后果」[8]）。
- **批后追溯**：审批记录（谁、何时、批了什么、当前状态）+ 批后撤销入口（收回链接、移除成员）。判断：没有追溯记录的审批在出事时无法回答「这条链接是谁批的」，等于没有审批。
- **失败时的表现**：审批人拒绝时写明原因回传给申请人；审批服务不可用时操作停在「待审批」，不绕过通道直接执行（判断：审批宁可阻塞、不可绕过）。
- **可访问性**：审批列表是标准列表组件，键盘可达；diff 用颜色 + 加减号双通道标记增删。

### 模式 F：Agent 长任务

- **触发条件**：预计超过 10 秒、多步骤、可能部分失败的任务——墨水台例：「把项目里 12 篇草稿按主题整理成一份大纲」。
- **界面要素**：步骤计数进度（「处理 3/12 篇」，10 秒以上的任务用百分比或步骤计数，且可中断 [5][9]）；任务卡片常驻可找到，不随面板收起而消失；「取消」随时可用；已完成的子项即时落为「建议态」列表项。
- **失败时的表现**：单项失败不阻塞整体——失败子项标记 + 单项重试；整批失败（额度、网络）显示原因 + 重试按钮，已完成项保留；整体结束给汇总「成功 N / 失败 M」（判断；错误恢复原则 [7]）。
- **部分完成**：取消或失败后显示「完成 3 项，已中断」（示例），重跑只补未完成项（判断）。
- **可访问性**：进度经 `role="status"` 播报阶段变化（开始 / 过半 / 完成 / 失败），不逐条播报每个子项（判断，依据同模式 A 的播报原则 [13][14]）。

## 什么情况下不该这么做

- 传统 CRUD 页面不硬套 HAX——四阶段评审针对 AI 行为，普通表单和列表用通用规则（`references/states-and-feedback.md`）。
- 内部实验性功能可以砍掉审批通道，但撤销通道不能砍（判断）。
- 别把「AI 感」动效（打字机光标、闪烁）当必需品；先满足状态可见（判断）。
- 面向单人写的短生成（一句话续写）不需要多候选并列与置信标签，按模式 D 的触发条件跳过（判断）。

## 来源

- [1] https://www.microsoft.com/en-us/haxtoolkit/ —— [doc] Microsoft HAX Toolkit 总入口：Guidelines 的研究基础（CHI 2019，Amershi et al.）与配套 Workbook / Playbook。
- [2] https://www.microsoft.com/en-us/haxtoolkit/ai-guidelines —— [doc] Microsoft Guidelines for Human-AI Interaction：18 条准则与四阶段分组（初次交互 / 过程中 / 出错时 / 长期使用）。
- [3] https://www.microsoft.com/en-us/haxtoolkit/design-patterns —— [doc] Microsoft HAX Design Patterns：覆盖 18 条中的 8 条，模式结构 Problem / Solution / When to use / How / User benefits / Common pitfalls。
- [4] https://www.nngroup.com/articles/new-AI-users-onboarding —— [doc] NN/g 生成式 AI 工具的新用户 onboarding 研究。
- [5] https://www.nngroup.com/articles/response-times-3-important-limits/ —— [doc] NN/g Response Times: The 3 Important Limits（0.1 / 1 / 10 秒）。
- [6] https://x.ant.design/docs/react/introduce-cn —— [doc] Ant Design X：`@ant-design/x` / `x-markdown` / `x-sdk` 包与模型接入示例。
- [7] https://www.nngroup.com/articles/ten-usability-heuristics/ —— [doc] NN/g 十条可用性启发式（用户控制与自由、错误恢复）。
- [8] https://www.microsoft.com/en-us/haxtoolkit/library/ —— [doc] Microsoft HAX Design Library：18 条准则的官方条目名与简述（本文引用的条目名逐条取自此页）。
- [9] https://www.nngroup.com/articles/progress-indicators/ —— [doc] NN/g Progress Indicators：10 秒以上用百分比或步骤计数、给粗略剩余时间估计。
- [10] https://www.nngroup.com/articles/ai-hallucinations —— [doc] NN/g AI Hallucinations：第一人称不确定措辞、置信档位标签、多候选一致性对照、来源引用及其光环效应、情境化警告。
- [11] https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html —— [doc] WCAG 2.2.2 Pause, Stop, Hide：自动更新内容须可暂停或可控制更新频率，用户主动触发的内容属例外。
- [12] https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events —— [doc] MDN：EventSource 断线默认自动重连、`retry` 字段、`id:` 字段与 last event ID 续传机制。
- [13] https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/ARIA_Live_Regions —— [doc] MDN ARIA Live Regions：polite / assertive 语义、`role="status"` / `"alert"` / `"log"` 的隐含行为、先建区后更新。
- [14] https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html —— [doc] WCAG 4.1.3 Status Messages：状态消息经 role/属性程序化暴露且不夺焦；提醒避免过度播报（`aria-live="assertive"` 只留给重要信息）。
