# 设计系统选型：主流系统对照与本栈基线

> **解决什么问题**：决定「借哪套体系」——用现成设计系统做基线而不是自造组件；为特定场景（数据密集、AI 界面、协作工具）找第二参考；判断什么时候直接用默认、什么时候值得换或只借做法。
> **何时读**：项目起手选基线时；有人提议引入第二套组件库或自建体系时；找某类界面的规范参照时；评估「换一套设计系统」的成本时。

## 怎么用这张表

判断：你只借鉴「规范的组织方式、命名与默认值」，不引入第二套组件库——同一项目并存 Ant Design 与 shadcn/ui 两套体系，交互惯例会互相冲突。主力技术栈是 React + Ant Design + Tailwind 时，Ant Design 就是第一规范，多数视觉决策先查它再自行发挥。

贯穿示例：**墨水台**，AI 写作工作台（React + Ant Design + TypeScript，无专职设计师）。本篇最后用它走一遍完整选型。

## 对照表

| 系统 | 定位 | 最值得借鉴 | 适用场景 |
| --- | --- | --- | --- |
| **Ant Design** | 蚂蚁企业级设计系统；规范页含四大设计价值观（自然 / 确定性 / 意义感 / 生长性）、全局样式章节（色彩、布局、字体、图标、暗色模式、阴影）与设计模式章节（反馈 / 导航 / 数据录入）[1] | 本栈第一规范：组件默认值不做无理由覆盖；色彩、布局、字体、暗色、动效决策先查规范页；设计模式章节直接回答「这类页面该怎么组织」；新页面对默认样式的覆盖控制在 3 处以内（判断） | React 中后台与工具型产品的默认选择。判断：本技能读者的大部分问题这里已有官方答案，先查它再考虑别的 |
| **Ant Design X** | 蚂蚁官方 AI 界面方案：`@ant-design/x` 聊天 UI 组件、`@ant-design/x-markdown` 高性能流式 Markdown 渲染（公式、代码高亮、mermaid）、`@ant-design/x-sdk` 数据流管理；模型接入示例覆盖 OpenAI、Qwen [2] | AI 对话与生成界面的现成组件——不手写聊天气泡和流式渲染 | AI 工作台的对话、生成面板 |
| Material Design 3 | Google 官方设计系统站点（当前版本 M3 / Material You），按样式（color / typography / motion）、组件、自适应布局组织 [3] | 「设计规范如何结构化成文档」的最佳范本；color roles 词汇（primary、on-primary、surface） | 参照大厂规范的组织方式；移动端气质产品 |
| Apple HIG | 苹果官方平台惯例（Foundations / Patterns / Components / Technologies 板块）[4] | 平台惯例与无障碍口径的权威参照 | 移动 / 桌面原生气质产品的惯例对照 |
| Atlassian Design System | 面向协作工具的统一设计语言；foundations 覆盖 Color、Typography、AI Patterns、Accessibility、Tokens、Iconography [5] | token 命名直接表达语义与用途（`color.text.accent.red`、`elevation.surface.overlay`）；面向 AI 产品的设计模式板块 | 协作型工具；学习「token 名字说明用途」 |
| IBM Carbon | IBM 开源企业设计系统；把 Data visualization 列为独立板块（图表类型、图表解剖、坐标轴与标签、配色盘、图例、仪表盘）；提供 Carbon MCP 把组件、token、图标暴露给 AI 应用 [6] | 数据密集界面的规范级指导；表格与图表的 anatomy 思路 | 表格、图表密集的管理界面与统计面板 |
| Shopify Polaris | Shopify 统一 UI 框架（官方描述为基于 web components），文档主体已迁移到 shopify.dev [7] | 「商家后台」类运营界面的组件组织思路 | 电商 / 运营后台参照。内容指南现状已核实，见文末与来源 [15] |
| Fluent 2 | 微软跨平台（Web / iOS / Android / Windows）设计语言；提供 Figma UI kits 与无障碍插件（A11y Focus Order、Color Contrast Checker）[8] | 跨端统一思路；官方无障碍配套工具 | 跨平台产品；找现成的无障碍检查插件 |
| Radix Themes | WorkOS 出品的开源 React 组件库，`<Theme>` 包裹即完成主题配置，定位快速开发、易维护、无障碍 [9] | 「无头行为层 + 成品主题」的分层思路（Radix Primitives 提供无样式的无障碍行为组件） | 不用 antd 的 React 项目 |
| shadcn/ui | 官方定位「你的设计系统的地基」：可组合、无障碍、默认值讲究；底层依赖 Radix 与 Tailwind；组件代码复制进你的仓库、归你所有 [10] | copy-in 所有权哲学；作为自建体系的起点 | 深度定制 Tailwind、要完全掌控组件源码的团队 |
| Radix Colors | 12 阶语义色板（每阶有背景 / 交互 / 边框 / 实色 / 文字的语义映射）[11] | 阶梯色板的教科书（详见 `references/color-and-tokens.md`） | primitive 色板来源 |
| Open Color | MIT 协议的中立色板（13 色系 × 10 阶）[12] | 直接可抄的 primitive 色值 | primitive 色板来源 |
| Tailwind v4 调色板 | OKLCH 色彩空间的默认调色板，token 以原生 CSS 变量暴露 [13] | 感知均匀的阶梯色 + 原生变量 | Tailwind 项目的 primitive 层 |

### 对照维度速查（判断结论）

| 维度 | 最强 | 说明 |
| --- | --- | --- |
| 中后台组件覆盖广度 | Ant Design | 表格、表单、上传、级联这类中后台重件最全；换其他体系这些要自己拼 |
| AI 界面专用组件 | Ant Design X | 聊天气泡、流式 Markdown、AI 数据流开箱即用；M3/HIG 只有概念无实现 |
| token 体系的分层范本 | antd（Seed→Map→Alias）与 Atlassian | antd 三层派生文档化最完整 [17]；Atlassian 命名表达语义 [16] |
| 暗色主题工程化 | antd | `darkAlgorithm` 一行切换 + 暗色色板生成工具 [17][18] |
| 数据可视化规范 | IBM Carbon | 图表解剖、配色盘独立成章 [6] |
| 文案与内容指南 | Shopify Polaris | 从语气到 CTA 动词的成体系指南 [15] |
| 无障碍配套工具 | Fluent 2 | 官方 Figma 无障碍检查插件 [8] |

## 两种所有权哲学（决定你「借」的方式）

- **shadcn/ui 模式**：组件源码进你的仓库，完全自控，升级靠手动合并 [10]。
- **Ant Design 模式**：依赖升级、开箱即用，视觉决策外包给官方规范 [1]。

判断：有专职前端长期维护，两种都行；靠 AI coding 工具快速交付的独行者选依赖式（antd）更省——源码进仓库意味着上游的每一次改进都要自己搬。具体代价：上游的无障碍修复、新增状态、键盘导航修正，在 copy-in 模式下都要手动合并回你的仓库副本；依赖模式下一行升级命令完成。

### 第二参考怎么找：从页面问题到参照位置

| 手头的问题 | 去哪找答案 | 不要做的事 |
| --- | --- | --- |
| 「这类页面该怎么组织」（列表、详情、结果页） | antd 设计模式章节的对应模板 [1] | 不去 M3 找——它是移动端概念框架，没有中后台模板 |
| 「这个 token 该叫什么」 | Atlassian 命名规范 + antd 的 Seed/Map/Alias 分层 [16][17] | 不发明第四层 token |
| 「图表怎么选型、怎么配色」 | Carbon Data visualization 章节 + `references/design-tools.md` 的 From Data to Viz [6] | 不从「好看」出发选图表 |
| 「按钮文案、空态文案怎么写」 | Polaris 内容指南 [15] | 不临场拍文案，术语不一致是慢性的 |
| 「AI 交互该怎么呈现」（流式、不确定、审批） | antd X 组件 [2] + `references/ai-product-ux.md` 的 Microsoft HAX 组织法 | 不手写流式渲染再打补丁 |
| 「焦点顺序、对比度怎么查」 | Fluent 官方 Figma 插件粗检 [8] + CI 断言精检 | 不靠肉眼过一遍就算检查完 |

## 评估任何候选体系的 8 个检查点

拿不准「值不值得换 / 值不值得引入」时，逐条打分（判断：前 4 条是硬门槛，任何一条不过就放弃）：

1. **重件覆盖**：Table、Form、Upload、Tree、日期选择有没有？缺一件就是数周级的自建。
2. **主题机制**：能不能不 fork 源码换主题？暗色是不是一等公民（antd 是 `darkAlgorithm` [17]，shadcn 是 CSS 变量 [10]）？
3. **无障碍基线**：键盘导航、焦点管理、ARIA 是否声明为官方承诺（Radix [9]、shadcn [10] 明确承诺；自建组件库几乎都缺这块）。
4. **维护活力**：发布节奏、issue 响应、破坏性变更频率——判断：这一条核实不了就写「未核实」，不要凭印象下结论。
5. **TypeScript 质量**：props 类型是否完整，泛型组件（Select、Table）类型体验。
6. **与 AI 编码代理的亲和度**：训练语料密度决定生成质量（判断：antd 的语料密度在中文语境最高）。
7. **生态配套**：Pro 组件、模板、Charts、社区答疑。
8. **退出成本**：样式是 CSS-in-JS 还是 CSS 变量、类名是否可覆盖、能不能渐进替换。

## 决策：直接用 antd 默认、换体系、还是混用

## 决策：直接用 antd 默认、换体系、还是混用

| 条件 | 选择 | 为什么 | 选错的后果 |
| --- | --- | --- | --- |
| React 中后台 / 工具型 / 内部产品 | 直接用 antd 默认 | 组件覆盖与设计模式章节已消化大部分决策 [1] | 自造组件吃掉交付时间，还缺状态覆盖（加载/错误/禁用） |
| 视觉差异化是核心卖点的设计驱动产品（面向 C 端的品牌工具） | shadcn/ui + Tailwind 自建 | copy-in 所有权让每一像素可控 [10] | 用 antd 会被默认样式拖回「中后台脸」，改造成本高于自建 |
| 极致无障碍优先、团队有设计能力 | Radix Themes 或 Radix Primitives | 无障碍行为层是官方强项 [9] | 用 antd 的默认焦点样式不够时，逐组件覆盖成本高 |
| antd 项目里加 AI 对话/生成面板 | antd 主体 + Ant Design X | 同厂体系，token 与动效一致 [2] | 引入第二套聊天组件库，两套浮层/动效惯例打架 |
| 产品横跨 Web 与原生 App | 保持 antd 做 Web，参照 Fluent 的跨端思路对齐惯例 [8] | 没有一套 React 系统能同时覆盖两端 | 用 Web 组件库硬套移动端，手势与导航惯例错位 |

判断：混用的唯一可接受形态是「一套组件体系 + 若干规范参照」，且第二体系圈死在独立路由子树（如营销落地页单独用 Tailwind 手写），公共壳里永远只有 antd。两套组件体系并存于同一个业务壳，按钮 hover 行为、弹层层级、表单错误提示三处一定先冲突。

## 换设计系统的迁移成本清单

从 antd 换到任何其他体系（或反向）前，逐条估算；判断：任何一条答不上来就先别立项。

1. **组件 API 面积**：Table 的列定义、Form 的受控模式、Upload/Tree/Cascader 这些重件在目标体系里的等价物与迁移工作量。
2. **主题机制差异**：antd 是 CSS-in-JS token 三层派生（`ConfigProvider` + algorithm）[17]；目标是 CSS 变量 / Tailwind config 时，主题逻辑要整体重写，不是换个前缀。
3. **中后台惯例缺件**：筛选区、详情页模板、ProTable 这类「模式级」资产在目标体系里是否要自建 [1][13]。
4. **表单校验与错误提示**：错误文案位置、触发时机、多语言宽度差异。
5. **浮层与动效惯例**：弹层层级、动画时长、hover 语言，逐个对照 `references/states-and-feedback.md` 的口径。
6. **团队与 AI 工具熟悉度**：判断：AI 编码代理对 antd 的生成质量显著好于小众体系（训练语料密度），换体系等于放弃这笔隐性资产。
7. **双轨期成本**：迁移期两套体系并存，bundle 与心智双倍；策略是 token 先行（先把 semantic 层立起来）、逐页灰度、不同时迁两页（判断）。
8. **换完之后**：semantic token 层原样保留——它是你自己的一层，不随组件库走；组件库更换只应体现在「semantic 取值映射到新体系」这一步，业务组件引用的 `var(--color-*)` 名字零改动（与 `references/color-and-tokens.md` 的三层纪律一致）。

## 从其他体系「只借一个做法」清单

| 来源系统 | 借什么 | 落到墨水台怎么做 |
| --- | --- | --- |
| Material 3 | 状态层：状态用内容色的固定透明度覆盖层表达（hover +8%、focus +10%、press +10%、drag +16%），且每个容器色有对应 on 色 [14] | 自绘列表项、草稿卡的 hover/选中不再手调配景色，统一用 `--text-primary` 的 8%/10% 透明度叠加 |
| Material 3 | color roles 的成对组织（容器色 + on 色） | semantic 层每个「色 + on 色」成对登记，见 `references/color-and-tokens.md` |
| Shopify Polaris | 内容指南：语气与措辞成体系——用平实语言、目标阅读难度（美国 7 年级）、CTA 以动词开头、保持术语一致 [15] | 写完功能后把全部按钮与空态文案过一遍这份清单：动词开头吗、术语一致吗、有没有行话 |
| Atlassian | token 是「命名字并存储设计决策的唯一事实源」[16] | token 命名规范（用途命名、三层纪律）直接对齐这条原则 |
| IBM Carbon | 把图表规范独立成章（图表类型、anatomy、配色盘）[6]；把组件与 token 经 MCP 暴露给 AI 应用 | 做用量统计面板时按 Carbon 的图表章节选型；给 AI 代理喂 token 数据时参照 Carbon MCP 的思路 |
| antd 自家 | 暗色色板生成工具：输入主色 + 背景色生成暗色梯度（如蓝 #1890ff 在 #141414 底上派生为 #177ddc）[18] | 品牌色的暗色梯度不自造，用工具生成后回填 primitive 层 |
| Fluent 2 | 官方无障碍 Figma 插件（焦点顺序检查、对比度检查）[8] | 画稿时把 Contrast Checker 插件作为对比度粗检，精确断言仍走 CI（见 `references/color-and-tokens.md`） |
| shadcn/ui | copy-in 哲学 [10] | 只有当某个组件需要深度改造且不再跟随上游时，才把该组件的交互逻辑（不是样式）参照实现；判断：整包引入对独行否则是维护负债 |

## 墨水台选型走一遍

输入：AI 写作工作台、React + antd + TypeScript、无设计师、三个核心任务（写草稿、AI 续写/改写、导出分享）+ 用量额度展示。

1. **基线**：Ant Design 默认值 + 官方规范页 [1]。不覆盖默认样式的承诺写进评审标准：新页面覆盖 ≤3 处。
2. **AI 界面**：续写/改写面板与流式输出用 Ant Design X 的气泡与 Markdown 渲染组件 [2]，不手写流式渲染。
3. **暗色**：`darkAlgorithm` + 暗色色板生成工具产出品牌色梯度 [17][18]，semantic token 层见 `references/color-and-tokens.md`。
4. **借三个做法**：M3 状态层（自绘卡片的 hover/选中）[14]、Polaris 内容指南（按钮与空态文案）[15]、Carbon 图表章节（用量面板）[6]。
5. **明确不做的**：不引入 shadcn/ui、不自建组件体系、不因「看起来专业」上第二套断点或间距。

判断：这个组合的关键收益是「所有视觉决策都有唯一出处」——antd 默认值、官方规范页、或已登记的 token，三者之外不存在合法的视觉来源。

反事实推演：如果墨水台起手选 shadcn/ui 自建，按「迁移成本清单」逐条会怎样——草稿列表要自己拼 Table 与批量操作（清单 1）；暗色要手写 CSS 变量双主题（清单 2，能做但费时）；流式 AI 面板没有现成气泡组件（清单 7）；多人协作产生的空态、加载骨架逐个自建。结论：对无设计师、AI coding 交付的独行者，自建把这些时间全部换成视觉可控性，而墨水台的卖点不在视觉——这就是「不换」的完整论证链。

## 常见错误与反例

- **错误**：「我们用 antd，但按钮全部换成自己的样式」——为什么错：失去默认值等于失去状态覆盖（hover/loading/disabled 各自要补），视觉决策重新变成无源之水——**正确**：语义映射进 `theme.token`（如 `colorPrimary`），组件默认样式不动 [17]。
- **错误**：「这个页面用 Tailwind 手写，反正更灵活」——为什么错：同一壳里两套间距与断点来源，4px/8px 与 Tailwind 的 2px 步长并存，页面永远对不齐——**正确**：Tailwind 只做工具型样式的辅助（工具类覆盖），布局与间距走 antd 档位，或把 Tailwind 的间距 scale 配置成与 antd 一致（判断）。
- **错误**：「先抄 M3 的规范文档结构来做我们自己的设计系统文档」——为什么错：M3 的文档结构服务于大团队分工（角色、组件、平台适配三层受众），独行照抄会产生大量没人维护的空章节——**正确**：只抄「按决策类型组织」的思想，文档规模与你的团队规模成正比（判断）。
- **错误**：「Polaris 的文案指南是英文的，我们产品是中文的，不适用」——为什么错：指南的骨架（CTA 动词开头、术语一致、平实语言）是跨语言的，只有阅读年级基准是英语特定——**正确**：借骨架，丢弃年级指标，中文场景用「能否一句话读懂」代替 [15]。

## 待核实（不要当作已核实引用）

- Material 3 与 Apple HIG 的深层子页正文（站点与页面标题已确认，正文为 SPA 未渲染；引用具体数值前需打开原页核对）[3][4]。
- Ant Design 规范子页中尚未打开的部分（设计价值观、色彩子页等；字体、暗色、Grid、主题定制、详情页模板子页已核对，见来源 [17][18] 与排版篇来源）。
- Shopify Polaris 组件层文档现状（polaris.shopify.com 已 301 到 shopify.dev 的 API 参考页 [7]）；内容指南页已在 shopify.dev 核实并引用 [15]。

## 来源

- [1] https://ant.design/docs/spec/introduce-cn —— [doc] Ant Design 设计规范：价值观、全局样式章节与设计模式章节。
- [2] https://x.ant.design/docs/react/introduce-cn —— [doc] Ant Design X：AI 界面组件与流式 Markdown 渲染。
- [3] https://m3.material.io/ —— [doc] Material Design 3 官方站点（本次调研核对到站点与部分页面标题）。
- [4] https://developer.apple.com/design/human-interface-guidelines —— [doc] Apple Human Interface Guidelines（本次调研仅确认入口页标题，正文为 SPA 未渲染）。
- [5] https://atlassian.design/ —— [doc] Atlassian Design System：foundations 板块与语义 token 命名。
- [6] https://carbondesignsystem.com/ —— [doc] IBM Carbon Design System：含 Data visualization 独立板块与 Carbon MCP。
- [7] https://shopify.dev/docs/api/polaris —— [doc] Shopify Polaris（polaris.shopify.com 301 重定向目标）：基于 web components 的统一 UI 框架。
- [8] https://fluent2.microsoft.design/ —— [doc] Microsoft Fluent 2：跨平台设计语言与无障碍 Figma 插件。
- [9] https://www.radix-ui.com/themes —— [doc] Radix Themes：WorkOS 出品的开源 React 组件库。
- [10] https://ui.shadcn.com/ —— [doc] shadcn/ui：copy-in 模式组件集合，底层 Radix + Tailwind。
- [11] https://www.radix-ui.com/colors —— [doc] Radix Colors：12 阶语义色板。
- [12] https://yeun.github.io/open-color/ —— [oss] Open Color：MIT 协议，13 色系 × 10 阶（核对时版本 1.9.1）。
- [13] https://tailwindcss.com/blog/tailwindcss-v4 —— [doc] Tailwind CSS v4.0 发布公告：OKLCH 调色板与 CSS 变量。
- [14] https://m3.material.io/foundations/interaction/states/state-layers —— [doc] Material 3 State layers：状态层用内容色 + 固定透明度（hover 8% / focus 10% / press 10% / drag 16%）、每个容器色有对应 on 色。
- [15] https://shopify.dev/docs/apps/design-guidelines/content —— [doc] Shopify Polaris 内容指南：语气与措辞、平实语言、美国 7 年级阅读难度基准、CTA 以动词开头、术语一致。
- [16] https://atlassian.design/foundations/tokens —— [doc] Atlassian Design Tokens：设计 token 是「命名字并存储设计决策的唯一事实源」。
- [17] https://ant.design/docs/react/customize-theme-cn —— [doc] Ant Design 定制主题文档（核对时 v5.24.5）：Seed/Map/Alias 三层派生、darkAlgorithm/compactAlgorithm、组件级 token、useToken。
- [18] https://ant.design/docs/spec/dark-cn —— [doc] Ant Design 暗黑模式规范：舒适性 / 一致性原则、暗色色板生成工具。
