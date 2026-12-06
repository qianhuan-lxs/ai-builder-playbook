# 字号阶梯、间距与中文排版

> **解决什么问题**：把「无数种字号和间距」收敛成少数几档有名字的 token；处理中文产品特有的排版规则（中西文混排间距、行首行尾禁则、行高）；给列表页、详情页、表单页、三栏工作台四类常见布局一套可以直接抄的尺寸与断点决策。
> **何时读**：搭新页面布局时；文字层级混乱、间距对不齐时；中文界面出现标点粘连、句号跑到行首时；争论「这里该留多少像素」时。

贯穿示例：**墨水台**——AI 写作工作台（React + Ant Design + TypeScript，桌面 Web 为主，明暗双主题，左侧栏 + 编辑区 + 右侧 AI 面板）。示例中所有数值除注明出处外均为示例取值。

## 问题：没有体系的间距是随机数

没有约束时，每个 padding 都是当场拍的随机数，页面之间永远对不齐。解法是两套互相独立的小体系：**字号阶梯**（收敛字号/行高/字重）和**间距步长**（收敛 padding/margin/尺寸）。这两套体系是业界通识；面向开发者的设计书 Refactoring UI 对层级、布局、间距、排版技巧有系统讲解 [3]，本文件的做法与其兼容。

## 字号阶梯：先定角色，再定数值

1. 以「角色」组织阶梯：Display / Headline / Title / Body / Label 是被引用最多的角色划分（Material 3 即按此组织，是常被引用的范本）[4]。
2. 建 4-6 档即可，每档定死 size / line-height / weight / letter-spacing 四个值；不允许「同一档在不同页面有不同行高」。
3. 判断：Ant Design 项目直接从 antd 既有字体档位出发（其规范页含字体章节）[5]，不为「多一种选择」另起一套。
4. 层级不够时，先怀疑层级安排错了（主次、位置、留白），再考虑加档位——大多数「再加一种字号」的需求都属于前者（判断）。

### 墨水台的字号阶梯（示例取值）

| 档位 | token | size / line-height | weight | 用途 |
| --- | --- | --- | --- | --- |
| Title | `--font-title` | 20 / 28 | 600 | 页面标题、空状态标题 |
| Subtitle | `--font-subtitle` | 16 / 24 | 600 | 卡片与面板标题 |
| Body | `--font-body` | 14 / 22 | 400 | 默认正文、控件文字 |
| Small | `--font-small` | 12 / 20 | 400 | 辅助说明、时间戳、表格紧凑模式 |
| Prose | `--font-prose` | 16 / 28 | 400 | 仅编辑器正文（阅读场景） |

为什么 Prose 单独一档：编辑器正文是被长时间阅读的内容，不是控件文字。antd 的字体规范把 14px 定为基准字号（依据 50cm 观看距离与 0.3° 视角的推算），14 号配套行高 22 [7]；工具型壳里的按钮、表单、列表都按 Body 档走，只有编辑器内容区切到 Prose 档。判断：一个「壳工具型 + 中间内容型」的产品允许两套正文字号，前提是两套各有明确辖区——编辑器里永远 Prose，壳里永远 Body。

antd 侧的对应关系：antd 的 seed token `fontSize` 默认 14，文本梯度由它派生；`fontSizeHeading1`-`fontSizeHeading5` 默认 38/30/24/20/16，其中 H1-H3 是给营销和结果页用的，工具型界面一般只用到 20/16 两档，多余的标题档不用即可，不必覆盖（以下均为核对时的 antd v5 默认值）[8]。

### 加档位还是调层级：判断分支

| 症状 | 处理 | 为什么 |
| --- | --- | --- |
| 「这个标题再大一点就好了」 | 先看它和相邻内容的层级关系是否成立（位置、留白、字重） | 多数情况是层级安排错，不是字号档位不够 |
| 同层级元素在不同页面长得不一样 | 回收：统一到既有档位 | 「第三种小标题」是层级失控的第一信号 |
| 表格要塞更多列 | 切整表到 Small 档（或 antd `compactAlgorithm` 密度），不逐处改字号 | 密度是表格级决策，不是单元格级 |
| 确实出现新的长读场景（如新增阅读模式） | 允许新增一档，登记进阶梯表 | 新档位 = 新辖区，必须能一句话说清它管哪 |

反例：

- **错误**：`fontSize: 15`——为什么错：15 不在任何档位里，下一个人会写 15.5，阶梯名存实亡——**正确**：从 Body/Small 两档里选，或走上面的判断分支。
- **错误**：编辑器里用 Body 档 14/22 排长文——为什么错：中文长文在 1.57 行高下标点易与上下行粘连（见下文行高）——**正确**：长读内容用 Prose 档。

## 中文排版：落到 CSS

W3C《中文排版需求》（clreq，Group Note）是中文排版问题的第一引用源 [1]。本节把四条最常踩的规则落成 CSS；示例 CSS 为墨水台的 `globals.css` 节选（示例取值）。

### 字体栈

antd 的 seed token `fontFamily` 默认优先使用系统界面字体（`-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, 'Noto Sans', sans-serif` 等）[8]。中文产品需要补上中文字体位，示例栈：

```css
:root {
  --font-family-ui: -apple-system, BlinkMacSystemFont, 'Segoe UI',
    'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei',
    'Noto Sans SC', sans-serif;
}
```

判断：这个顺序的原则是「系统 UI 字体优先、各平台中文黑体补位」，与 clreq 的字体族结论一致——界面正文用黑体类（笔画均匀、无装饰），宋体类留给长文印刷场景 [1]。同步改 antd 的 `theme.token.fontFamily`，让组件与页面用同一栈 [8]。

### 行高

- 默认档用 antd 的 14 ↔ 22 配套行高（≈1.571）[7]，语义上对应 `theme.token.lineHeight` 的默认值 [8]。
- 中文方块字加全角标点对行高的需求高于纯西文，行高过小会导致标点与上下行粘连 [1]。Prose 档给到 1.75（示例取值）；判断：具体倍数以真实长文案通读为准，但不低于默认档。
- 无障碍口径：WCAG 1.4.12（AA）要求用户把行距覆盖到字号的 1.5 倍、段落间距 2 倍字号时不丢失内容或功能 [9]；AAA 级 1.4.8 提供「行距至少 1.5 倍」的机制参考 [10]。判断：实操含义是不要写死过小的固定像素行高，倍数行高天然满足覆盖要求。

### 行首行尾禁则

句号、逗号等闭合标点不能出现在行首，左引号、左括号不能出现在行尾 [1]。CSS 侧：

```css
.ink-prose { line-break: strict; } /* 阻止「。」等标点出现在行首 [12] */
```

`line-break: strict` 采用最严格的 CJK 断行规则，阻止行首出现句号等标点（各浏览器自 2020 年起普遍支持）[12]。破折号与省略号不得断开拆行属于排版硬规则 [1]；富文本编辑器自己排版时同样要处理（判断：分页或按行渲染的自研排版要在断行点复用同一禁则）。

### 中西文混排间距

汉字与西文字母、阿拉伯数字之间的间隙约不超过一个汉字宽度的四分之一 [1]。CSS 的新属性：

```css
.ink-prose { text-autospace: normal; } /* 汉字与西文/数字自动加间隙 [11] */
```

`text-autospace` 在排版引擎层自动处理 CJK 与非 CJK 字符之间的间距，不需要往文本内容里塞空格；`normal` 等价于 `ideograph-alpha ideograph-numeric`；它与 `letter-spacing` 叠加生效；该属性于 2025 年进入 Baseline（Newly Available），旧浏览器不支持 [11]。降级判断：不支持时接受「无间隙」的现状，不要往正文内容里预插空格——空格会进用户草稿数据，复制出去就是错的。

### 标点挤压与悬挂

连续标点要挤压；不悬挂，除非有明确设计意图 [1]（clreq 分别在「行尾点号悬挂」与「标点符号的宽度调整」小节处理这两件事）。判断：浏览器侧的标点挤压 CSS 支持仍不完整，编辑器场景若需要挤压，属自研排版逻辑，先不做，等真实阅读反馈。

### 数字对齐

额度、字数统计这类并排数字用等宽数字，防止数字变化时列宽跳动：

```css
.ink-num { font-variant-numeric: tabular-nums; }
```

antd 字体规范明确建议数字列设置 `font-variant-numeric: tabular-nums` [7]。墨水台的「剩余额度 12,480 / 20,000」就挂这个类。

## 间距：4/8pt 步长

8pt 网格方法论：所有尺寸、padding、margin 用 8 的倍数（@1x 下 1pt = 1px）；区分 Hard Grid（元素吸附到可见网格）与 Soft Grid（只用 8pt 步长度量间距）；UI 用 8pt 网格，文字排版可配 4pt 基线网格；文中也提到 Material Design 要求 4/8pt 网格 [2]。

收益是把「无数种间距」收敛成「少数几档」，让工程实现有唯一答案 [2]。

操作：

1. 定义 spacing token（如 4 / 8 / 12 / 16 / 24 / 32 / 48），页面上不允许出现步骤之外的值（判断：具体档位是示例，关键是间距只有一个来源）。
2. 验收标准：随机抽查 10 处间距，全部是 4 或 8 的倍数。
3. 高密度区（表格行、紧凑列表）允许用 4pt 微调，其余场景回到 8pt 主步长（判断）。

### 墨水台的间距档位（示例取值）与 antd 对应

| token | 值 | 用途 | antd token（默认值）[8] |
| --- | --- | --- | --- |
| `--space-1` | 4 | 图标与文字间隙、组内微调 | `marginXXS` / `paddingXXS`（4） |
| `--space-2` | 8 | 相关控件组内间距 | `marginXS`（8） |
| `--space-3` | 12 | 控件到控件、紧凑卡片内 | `marginSM`（12） |
| `--space-4` | 16 | 卡片内 padding、区块基础间距 | `margin` / `padding`（16） |
| `--space-5` | 24 | 卡片之间、面板分区间 | `marginLG`（24） |
| `--space-6` | 32 / 48 | 页面级留白 | `marginXL` / `marginXXL`（32 / 48） |

antd 自己的尺寸体系就是 4 的倍数派生：seed token `sizeUnit` 与 `sizeStep` 默认都是 4，紧凑算法把尺寸步长降到 2 [8]；antd 栅格文档还推荐以 (16+8n)px 作栅格间隔 [6]。判断：用 antd 时不要另立一套间距 token 与之竞争——自定义 token 只做「档位重命名」，数值必须落在 antd 既有档位上。

## 栅格、断点与四类常见布局

### 断点

- 响应式使用组件库既有断点体系（本栈即 antd Grid），不要自定义第二套断点。antd 的 Col 断点：`xs` <576px、`sm` ≥576px、`md` ≥768px、`lg` ≥992px、`xl` ≥1200px、`xxl` ≥1600px（文档另列 `xxxl` ≥1920px）；栅格 24 列，超过 24 的列整体换行；断点可经主题 token 自定义 [6]。
- antd 提供 `useBreakpoint` 读当前断点，布局级 JS 判断用它，不要手写 `window.innerWidth` 监听 [6]。

### 墨水台三栏工作台的断点行为（示例取值）

| 断点 | 布局行为 |
| --- | --- |
| ≥1200（xl） | 三栏全开：侧栏 240px + 编辑器自适应（正文栏限宽 720px 居中）+ AI 面板 360px |
| 992-1199（lg） | AI 面板默认收起为浮层按钮，选中文字时弹出 |
| 768-991（md） | 侧栏收为抽屉，编辑器全宽 |
| <768（sm 及以下） | 桌面为主的工具型产品，显示「建议使用更大屏幕」提示，编辑器保持只读可看（判断：不做完整移动版，明示限制优于假自适应） |

编辑器正文栏限宽 720px 的依据：WCAG AAA 级 1.4.8 给出的参考是每行不超过 80 字符（CJK 为 40 字）[10]；16px 的 Prose 档下 40 汉字约 700px 上下（判断：限宽值以真实文案微调，此处为示例取值）。

### 四类常见布局速查

| 布局 | 结构与尺寸（示例取值） | 关键决策 |
| --- | --- | --- |
| 列表页（草稿列表、回收站） | 工具栏（新建 + 批量操作）→ 可选筛选行 → 表格/卡片列表；页边距 24px | 列表页是「扫读 + 进入」：行高紧凑、主要信息左对齐、操作按钮行尾挂出 |
| 详情页（版本历史、分享设置） | 头部（对象名 + 主操作）→ 平铺信息区 → 相关操作区 | antd 详情页模板的原则：直截了当（如无必要不折叠）、层次分明（分组展示）、化繁为简（相似结构）；区隔手段按相关性选：不通栏分割线分相关内容、通栏分割线分大块、卡片承一个主题、页签做顶层组织 [13] |
| 表单页（邀请成员、分享设置） | 表单列占 480-640px 单列（示例取值），label 上置 | 单列优于多列：视线单一路径，错误信息不易错位（判断） |
| 三栏工作台（编辑器） | 见上表断点行为；中间主区必须永远可用，左右可收起 | 侧栏是导航、AI 面板是上下文相关的工具面板，两者收起逻辑分开做（判断） |

判断：四类布局覆盖不了的场景（画布、仪表盘）先找同类成熟产品抄结构，再套本表的间距与字号档位。

## 什么情况下不该这么做

- 营销型页面可以打破 8pt 步长（大留白本身是设计语言），但要成体系地打破，不是每处随手改。
- 数据密集的表格界面可以整体切到紧凑密度档，而不是逐处压缩间距。
- 内容型页面的字号阶梯可以有更大的 Display 档，工具型界面不需要。

## 常见错误

- 同层级的小标题在不同页面用不同档——「第三种小标题」是层级失控的第一信号。修法：回收进既有档位，层级的差异化交给留白与位置。
- 行高过小导致中文标点与上下行粘连 [1]。修法：长读内容用 Prose 档行高，不把默认档行高压到 1.4 以下。
- 忽略行首行尾禁则（句号、逗号出现在行首）[1]。修法：全局 `line-break: strict` [12]；自研排版在断行点实现同一禁则。
- 为「看起来丰富」引入第 7 种字号/字重组合，层级反而失焦。修法：走「加档位还是调层级」分支表。
- 中西文混排不处理间距，英文单词和汉字贴在一起 [1]。修法：支持 `text-autospace` 的浏览器启用之 [11]；不要往内容数据里预插空格。
- 数字列不用等宽数字，额度数字变化时布局跳动。修法：`font-variant-numeric: tabular-nums` [7]。
- 自定义第二套断点，与 antd Grid 的断点对不上。修法：断点值只取自 antd [6]，需要更宽断点时用主题 token 调整 [6]。

## 来源

- [1] https://www.w3.org/TR/clreq/ —— [doc] W3C《中文排版需求》（Group Note）：混排间距（约不超过四分之一汉字宽）、行首行尾禁则、标点挤压悬挂、宋/黑/楷/仿宋字体族用途。
- [2] https://spec.fm/specifics/8-pt-grid —— [doc] The 8-Point Grid System：Hard/Soft Grid、8pt UI 配 4pt 基线。
- [3] https://www.refactoringui.com/ —— [book] Refactoring UI（Adam Wathan & Steve Schoger）：面向开发者的设计书，218 页约 50 个视觉化章节。
- [4] https://m3.material.io/styles/typography/overview —— [doc] Material 3 Typography 总览（本次调研仅核对到页面标题；「以角色组织字号阶梯」为业界通识）。
- [5] https://ant.design/docs/spec/introduce-cn —— [doc] Ant Design 设计规范：全局样式章节（含字体）与设计模式章节。
- [6] https://ant.design/components/grid-cn —— [doc] Ant Design Grid 组件文档：24 列栅格、xs<576 / sm≥576 / md≥768 / lg≥992 / xl≥1200 / xxl≥1600（含 xxxl≥1920）断点、gutter (16+8n)px、useBreakpoint。
- [7] https://ant.design/docs/spec/font-cn —— [doc] Ant Design 字体规范：基准 14px 的由来、14↔22 行高配套、3-5 种字号建议、字重 400/500（英文粗体 600）、`tabular-nums` 建议。
- [8] https://ant.design/docs/react/customize-theme-cn —— [doc] Ant Design 定制主题文档（核对时 v5.24.5）：fontSize/fontFamily/lineHeight 默认值、fontSizeHeading1-5、sizeUnit/sizeStep=4、margin/padding 档位 4-48、compactAlgorithm。
- [9] https://www.w3.org/WAI/WCAG22/Understanding/text-spacing.html —— [doc] WCAG 2.2 Understanding SC 1.4.12：行距 1.5 倍、段距 2 倍字号、字距 0.12 倍、词距 0.16 倍的覆盖容差。
- [10] https://www.w3.org/WAI/WCAG22/Understanding/visual-presentation.html —— [doc] WCAG 2.2 Understanding SC 1.4.8（AAA）：行距 1.5 倍、行长 ≤80 字符（CJK 40 字）、不两端对齐。
- [11] https://developer.mozilla.org/en-US/docs/Web/CSS/text-autospace —— [doc] MDN text-autospace：CJK 与非 CJK 自动加间隙、`normal` 等价 `ideograph-alpha ideograph-numeric`、与 letter-spacing 叠加、2025 年起 Baseline Newly Available。
- [12] https://developer.mozilla.org/en-US/docs/Web/CSS/line-break —— [doc] MDN line-break：`strict` 阻止行首出现句号等标点、各取值语义、浏览器支持口径。
- [13] https://ant.design/docs/spec/detail-page-cn —— [doc] Ant Design 详情页模板：直截了当/层次分明/化繁为简三原则、不通栏分割线/通栏/卡片/页签的区隔选择。
