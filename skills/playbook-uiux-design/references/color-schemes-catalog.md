# 配色方案案例库：成套方案长什么样、怎么选、怎么验证

> **解决什么问题**：要给产品定一套配色时，不知道成套的方案长什么样、业界有哪几族、每族怎么构造；选完不知道按什么标准验证，以及怎么把方案写进 Ant Design 的 token。
> **何时读**：动手配色之前选参考系；评审「这套配色行不行」；给暗色模式、无障碍或合规约束找依据；把选定的方案落进 antd 主题之前。

分工说明：颜色 token 的三层机制、对比度算法口径与暗色模式的工程接口见 `references/color-and-tokens.md`；图表用色（类别色 / 顺序色 / 发散色）见 `references/visualization/charts.md`；配色工具网站清单见 `references/design-resources-index.md`。本篇回答剩下的部分：成套方案的样子与构造法、选型、验证与 antd 落地，不重复上面三篇的内容。

## 怎么读一套方案：拆成六部分

不管哪族方案，一套完整配色都由六部分组成。评审或借鉴时先数这六项各有没有、各几档：

| 部分 | 回答的问题 | 看什么 |
| --- | --- | --- |
| 品牌主色 | 什么颜色代表产品与主操作 | 是否成阶（hover、active、淡底），不是孤零零一个色值 |
| 中性灰阶 | 页面骨架用什么灰 | 几档、是否带品牌倾向、文字与边框是否同一来源 |
| 语义色 | 成功 / 警告 / 错误 / 信息怎么表达 | 是否各自成阶，是否配了「淡底 + 文字」两档 |
| 表面层级 | 页面底、容器、浮层各用什么底色 | 层级靠亮度差还是靠阴影表达 |
| 文本色阶 | 正文、次要、占位、禁用分几档 | 每档与所在表面过不过对比度 |
| 数据色 | 图表、标签、状态点用哪组颜色 | 是否独立于品牌色管理 |

拿 Ant Design 官方文档拆一遍做示例（色彩数字出自设计规范 [1]，token 名出自定制主题文档，核对时站点版本 v6.7.2 [2]）：

- **品牌主色**：基础色板 120 个 = 12 个主色系 × 每系 11 阶（0–10），官方建议「选择色板从浅至深的第六个颜色作为主色」，默认品牌蓝 `#1677ff` 即 blue-6；第 5 阶 hover、第 7 阶 active [1]。
- **中性灰阶**：中性色板「从白到黑的 13 个颜色」，文字按透明度实现（如一级文本 `#000000E0`）[1]。灰阶也可以带品牌倾向——TDesign 把品牌蓝按 8%–12% 混进灰阶得到「品牌灰」，供页面模板使用 [3]。
- **语义色**：成功 / 警告 / 错误 / 信息对应 `colorSuccess` / `colorWarning` / `colorError` / `colorInfo` [2]。
- **表面层级**：页面底 `colorBgLayout`、容器 `colorBgContainer`、浮层 `colorBgElevated` 三档 [2]。
- **文本色阶**：`colorText` / `colorTextSecondary` / `colorTextTertiary` [2]。
- **数据色**：数据可视化色板与基础色板、中性色板并列，同属系统级色彩体系 [1]；具体用法见 `references/visualization/charts.md`。

判断：借任何一套方案，先核这六项；缺项（最常见的两个是表面层级只有一档、语义色没有淡底）就是要补课的清单。

## 方案族案例：七族

每族给真实样本，讲构造法而非抄色表。对某个产品的结论均以该产品官方文档为据。

### 族 1：中性灰阶 + 单一强调色（开发者工具、基础设施）

构造法：界面几乎全部交给一档灰阶（文字、边框、底色同源），只留一种强调色给主操作与链接；强调色也做成小色阶。

- **Vercel Geist**：官方明确「Gray for text, icons, fills, borders, and dividers by default」——灰是默认主角。每套色 10 阶（100–1000），阶号绑定固定角色：100–300 背景、400–600 边框、700–800 高对比背景、900–1000 文字与图标；背景 token 只有两个（default / secondary，后者「should be used sparingly」）；灰另配 alpha 版本专给阴影与浮层；支持的浏览器上用 P3 [4]。
- **GitHub Primer**：中性色承担界面，功能语义（accent / success / attention / danger / done 等）每个都横跨前景 / 背景 / 边框三种角色，且 emphasis（强填充）与 muted（淡底）成对出现，如 `--fgColor-accent` `#0969da`、`--bgColor-accent-muted` `#ddf4ff` [5]。

判断：产品气质是纯工具、没有品牌表达诉求时，这一族维护成本最低——颜色只做信息与操作，不做装饰。

### 族 2：高饱和品牌主色 + 冷灰（通用 SaaS）

构造法：一个高辨识度品牌色占据主按钮、链接、选中态，其余交给冷灰压场；品牌色由算法或工具派生成阶。

- **Atlassian**：官方把颜色分成「饱和色」与「中性色」两组——饱和色注入含义与高亮，「Neutral colors apply to most backgrounds, text, and shapes」；强调色被刻意设计成可互换（「You should be able to exchange one accent color for another, and the experience would remain unchanged」）；token 名编码角色与状态（如 `color.text.selected`）[6]。
- **IBM Carbon**：「The neutral gray family is dominant in the default themes」，核心蓝承担所有 IBM 产品的主动作色；色系统一 12 阶（黑、白 + 每色相 10 阶）；四套主题以不同灰度起底：`#ffffff` / `#f4f4f4` / `#262626` / `#161616` [7]。
- **Ant Design**：默认品牌蓝取自基础色板 blue 系（`#1677ff`），官方对色彩的定性是「克制的」——用于信息传递、操作引导和交互反馈，不铺品牌 [1]。

### 族 3：暖色纸感（文档、笔记、长文阅读）

构造法：把「灰阶」换成带暖倾向的低饱和底色（米、沙、暖灰），文字保持近黑，强调色少而轻；阅读面积越大，底色越值得偏暖。

- **Radix Colors** 提供六套中性色系（gray / mauve / slate / sage / olive / sand），冷暖成排供产品按气质选底，每系同样 12 阶 [8]；**Tailwind** 的中性色系里 stone、taupe 就是暖灰档位，与 gray、zinc、neutral 并列 [9]。
- **iA Writer**：官方页面把设计立场写成「Minimal Design, Maximum Focus」「No buttons, no popups, no title bar」，整体被用户评价引述为「essentially, a white rectangle」——极简近无色 [10]。判断：Notion、Bear 等笔记产品常见的米白「纸感」是同一思路的暖色变体，未核对一手来源，不当作事实引用。

判断：内容型、长文阅读占比高的产品适合；工具型慎用大面积暖底，信息密度会被稀释，只宜在阅读区局部用。

### 族 4：语义化功能色阶（灰阶和功能色都编号成阶）

构造法：不只品牌色成阶——灰阶与每个功能色都定义成带编号的完整色阶，阶号即用途；组件只引用语义角色，不直接抄阶内色值。这是最「工程化」的一族，与 `references/color-and-tokens.md` 的三层 token 直接对应。

- **GitHub Primer**（见族 1）：同一语义角色在明暗主题下变量名不变、取值按主题解析，页面自己说明只显示当前主题的颜色、全主题取值看 Storybook [5]。
- **IBM Carbon**：hover 走「半步」（Gray 10 → 15），active 走两整步（Blue 60 → 80），selected 走一步；focus 是 2px 描边且须过 3:1 [7]。
- **USWDS**：24 个系统色系 × 每系 10 阶，grade 按「0 是纯白、100 是纯黑」校准，同 grade 跨色系明度一致；于是配对变成算术——grade 差 ≥40 保证 WCAG 大字号 AA、≥50 保证 AA、≥70 保证 AAA，官方称这套「magic number」体系 [11]。
- **Radix Colors**：每系 12 阶，官方给每阶绑定用途——1–2 背景、3–5 交互组件底（常态 / hover / 按下选中）、6–8 边框分隔、9–10 实色、11–12 文字；11、12 阶对同系第 2 阶底色保证 APCA Lc 60 / Lc 90 [12]。

### 族 5：暗色优先与暗色构造规则

构造规则以各家官方文档为准：

- **不用纯黑纯白**：Material 暗色规范建议表面用 `#121212`——纯黑让深度感失效、加重视觉疲劳；文字用带透明度的白（高强调 87%、中 60%、禁用 38%）而非纯白 [13]。
- **降饱和、限强调色**：Material 指出高饱和色在深底上会「振动」，暗色下应去饱和并限制强调色数量 [13]。
- **明暗不是反转**：Apple 的表述是暗色调色板 = 「dimmer background colors and brighter foreground colors」，且「aren't necessarily inversions of their light counterparts」；语义色随外观自动适配；对比度至少 4.5:1，自定义前景背景争取 7:1；内容图的白底要压暗以免在暗色环境里「发光」[14]。
- **层级换表达方式**：Material 在暗色下用白色透明度叠加（elevation overlay）表达层级 [13]；antd 的对应原则是「内容的舒适性」（避免对比很强的色彩，久用疲劳）与「信息的一致性」（层级关系不因换主题改变）[15]。
- **切换机制**：Radix 整体切暗色「as simple as applying a class to a container」，每阶的语义角色在明暗两套取值下保持 [12]；antd 提供输入主色 + 背景色生成暗色色板的工具（如 `#1890ff` 在 `#141414` 底上派生 color-6 `#177ddc`）[15]。

判断：纯「暗色优先的产品」样本（Linear、终端类工具）官方页没有公开色彩构造文档（Linear 首页核对过，只有营销文案），不硬举；做暗色按上面五条规则走即可。

### 族 6：公共部门与强无障碍约束

构造法：色板小、每个 token 有指定用途、对比度写进规范本体；用法上禁止抄色值，必须走 token 或函数。

- **GOV.UK**：功能色直接绑定用途——正文 `#0b0c0c`、链接 `#1a65a6`、focus 黄 `#ffdd00`（「Only use this colour to indicate which element is focused on」）、品牌 `#1d70b8`、错误 `#ca3535`、成功 `#0f7a52`；色系带 tint（25/50/80/95%）与 shade（25/50%）变体；文档明确「Do not copy the specific hexadecimal colour values」，一律用 Sass 函数引用；对比度要求指向 WCAG 2.2 AA [16]。
- **USWDS**：system / theme / state 三层 token，state 族（info / error / warning / success / emergency / disabled）独立成族；grade 体系让无障碍配对不用逐对计算（见族 4 的 magic number）[11]。

判断：政府、医疗、教育等要过合规审计的场景，正确做法是整族采用 GOV.UK 或 USWDS，不要自造——这类体系的价值就在「每个决定都有出处」。

### 族 7：国内体系

- **Ant Design**：见族 2 与上文拆解；暗色见族 5；token 派生见下文落地节 [1][2][15]。
- **Arco Design**：色彩分四类——主色、中性色、功能色、遮罩色；默认主色 `#165DFF`；提供 13 种通用主色并经「动态梯度色彩算法」派生 13 套基础色板；遮罩色默认 `#1D2129`、透明度 60% [17]。
- **TDesign**：官方色板 = 主题色 + 功能色 + 中性色 + 扩展色；默认主题色腾讯蓝 `#0052d9`；功能色各扩 10 级色阶，「色阶的制定采用了 HCT 色彩空间」，文档直接标注每个功能色的对比度（Blue7 6.54:1、Red6 4.32:1、Orange5 3.12:1、Green5 3.16:1）；中性色按 CIELab 亮度排 14 级（L96–L8）[3]。
- **Semi Design**：官方主打的路线是主题化——首页写明「提供高达 3000+ Design Token，快速克隆或深度定制」[18]；色板生成规则的文档页未能打开，见文末未核实。

判断：四家同构（主色 → 算法派生色板 → 功能色 → 中性色），差异只在派生算法与色板数量。已经用 antd 的项目直接遵守 antd 自家规则，不跨借。

数据可视化的配色（类别色、顺序色、发散色的选法与色盲安全）不在此篇展开，见 `references/visualization/charts.md`。

## 从品牌色生成色阶：原理与工具

**为什么感知均匀空间比 HSL 适合做色阶**：

- OKLab / OKLCH 由 Björn Ottosson 提出，设计目标是更好地「predicting perceived lightness, chroma and hue」，让 L、C、h 三个分量「should be perceived as orthogonal」——单独调一个分量，另两个不漂移 [20]；`oklch()` / `oklab()` 已进入 CSS Color Module Level 4 [19]。L 相同的一串色肉眼亮度一致，这是「同阶可比」的前提。
- HCT：Material 3 用 HCT（hue / chroma / tone）构造色调色板，官方明确「Unlike other color spaces (like HSL or RGB), HCT allows the manipulation of a color's hue and chroma without affecting its tone」，tone 0–100 直接决定对比度 [21]；TDesign 的功能色阶同样声明采用 HCT [3]。
- 判断：HSL 的毛病是「HSL 明度不等于感知亮度」——同 S/L 的黄色和蓝色肉眼亮度差一截，直接按 HSL 等距排阶会忽明忽暗。逐条对比 HSL 与 OKLCH 的工程文章本次未核实到（见文末），但上面两套空间的动机说明足以支撑结论。

**公开的生成方法与工具**：

| 方法 | 构造原理 |
| --- | --- |
| Radix 12 步色阶 | 每阶绑定固定用途（见族 4），文字阶按 APCA 目标校准，暗色整组切换 [12] |
| Material 主题构造 | 单一来源色经 HCT 生成 tone 阶并映射到 color roles，支持动态换源（换壁纸即换主题）[21] |
| Adobe Leonardo | 方向反过来：先定目标对比度再生成色卡——「Color swatches are generated by target contrast ratios so you no longer need to manually check contrast」，并支持按色觉缺陷类型评估色差 [22] |
| Tailwind 调色板 | 全部色系 11 阶（50–950）以 OKLCH 定义，经 `@theme` 以原生 CSS 变量暴露 [9] |
| USWDS grade | 阶号即明度坐标，无障碍配对靠 grade 差的 magic number [11] |
| antd Seed 派生 | `colorPrimary`（seed）经算法自动派生整组梯度（`colorPrimaryHover` / `colorPrimaryBg` / `colorPrimaryTextActive` 等）[2] |

判断：生成器只解决「阶内均匀」，不解决「每阶给谁用」。先抄一套带语义的阶定义（Radix 或 antd 的阶用途），再用任意感知空间工具填色值；Leonardo 适合把「必须过 4.5:1」这类硬约束当输入的场景。

## 怎么选：决策表

判断（综合本篇各族适用条件；无障碍阈值出处见下文验证节）：

| 产品类型 | 品牌约束 | 明暗主题 | 无障碍要求 | 推荐族 | 先定 | 后定 |
| --- | --- | --- | --- | --- | --- | --- |
| 工具 / 后台 | 无 | 双 | WCAG AA | 族 1 + 4 | 表面三档 + 灰阶 | 一种强调色 |
| 工具 / 后台 | 有主色 | 双 | WCAG AA | 族 2 + 4 | 主色 + 生成色阶 | 语义色、表面色 |
| 内容 / 长文阅读 | 要气质 | 单或双 | 正文争取 AAA | 族 3 | 暖灰底色阶 | 近黑文字、少量强调 |
| 多状态密集后台 | 弱 | 双 | AA 且进 CI | 族 4 | 阶定义（每阶用途） | 色值填充 |
| 政府 / 合规审计 | 强 | 不一定 | 强（逐条审计） | 族 6 | 整族采用 GOV.UK / USWDS | 仅替换品牌项 |
| 已用 React + antd | 无或弱 | 双 | WCAG AA | 族 7（antd 规则） | `colorPrimary` seed | 组件级覆盖 |

通则（判断）：**先表面与灰阶，再主色，再语义色，最后特例**。文字与表面的配对决定大部分对比度是否通过，主色只是其中一个前景色——顺序反了会反复返工。

## 怎么验证

**对比度**（阈值以 WCAG 2.2 条款为准 [23][24]）：

| 对象 | 条款 | 阈值 |
| --- | --- | --- |
| 正文文本 | 1.4.3 AA | 4.5:1 |
| 大号文本（≥18pt，或 ≥14pt 加粗） | 1.4.3 AA | 3:1 |
| 正文文本 | 1.4.6 AAA | 7:1 |
| 图标与控件边界 | 1.4.11 AA | 与相邻色 3:1 |

- 比例是阈值不四舍五入；placeholder、hover 态文字同受 1.4.3 约束；禁用控件与纯装饰豁免 [23]。
- 1.4.11 比的是「相邻色」：输入框边框与紧贴它的底色比，不是与远处背景比；hover 反馈色不单独要求 3:1，但不能让控件本身失去对比；各状态之间不要求互相可辨，但控件在任何状态下不得丢失识别所需的视觉信息 [24]。

**检查手段**：

- 对比度数值：WebAIM 对比度检查器，输入前景 / 背景十六进制，输出 ratio 与 Normal Text / Large Text / Graphical Objects and UI Components 三栏的 AA、AAA pass/fail [25]。
- 色觉缺陷：Coblis 上传截图本地模拟红绿色盲（protanopia / deuteranopia）、蓝黄色盲（tritanopia）与全色盲，检查状态是否只靠红绿区分 [26]。
- 灰度与强光：判断——把截图临时去色看层级是否仍成立；明暗两套主题各过一遍关键页；这是通行做法，本篇未核对到单一规范条款。
- 状态色（悬停 / 选中 / 禁用 / 聚焦）：判断——至少让相邻状态在色阶上「步数」不同（参照 Carbon 的半步 hover、一步 selected、两步 active [7]），并叠加非颜色线索（边框、字重、图标）；1.4.11 不要求状态间互相可辨，但产品可用性要求用户看得见变化 [24]。

## 在 Ant Design 里落地

token 名以核对时官方文档为准（站点版本 v6.7.2）[2]：

| 你的语义 | antd token | 说明 |
| --- | --- | --- |
| 品牌主色 | `colorPrimary` | seed token，hover / active / 淡底由算法派生，不手填 |
| 语义色 | `colorSuccess` / `colorWarning` / `colorError` / `colorInfo` | 各自也是种子，派生各自梯度 |
| 链接 | `colorLink` | 链接与主色分开控制 |
| 表面层级 | `colorBgLayout` / `colorBgContainer` / `colorBgElevated` | 页面底 / 容器 / 浮层 |
| 文本色阶 | `colorText` / `colorTextSecondary` / `colorTextTertiary` | 与你的文本 token 对齐 |
| 边框 | `colorBorder` / `colorBorderSecondary` | 输入框边 / 分割线 |
| 明暗切换 | `theme.darkAlgorithm` | 与 `defaultAlgorithm` 二选一，可与 `compactAlgorithm` 组合 |

映射要点：

- 三层 token（见 `references/color-and-tokens.md`）里，你的 primitive 色阶不进 antd；把 semantic 层的「用途」映射到 antd 的 seed / map token，梯度派生交给算法。自绘组件才消费自己的 CSS 变量。
- 单组件例外走 `components` 配置覆盖 Component Token，组件之间互不影响 [2]；组件外用 `useToken` 或静态 `getDesignToken` 取当前主题派生值 [2]。
- 陷阱：`message.xxx` / `Modal.xxx` / `notification.xxx` 静态方法读不到 ConfigProvider 主题（antd 动态创建 React 实体拿不到 context），官方解法是 `Modal.useModal` + contextHolder 或 `App` 包裹 [2]。
- 暗色梯度不手抄：用官方暗色色板生成工具按主色 + 背景色生成后回填（见族 5）[15]。

## 什么情况下不该自造方案

- **已用组件库、没有品牌色 → 直接用默认**。antd 默认就是族 2 + 族 4 的成品（默认蓝 + 算法派生梯度 + 功能色），自造等于放弃「Seed 之间保持梯度关系」的派生能力 [2]。
- **有一个品牌色 → 只改 `colorPrimary`**。派生交给算法；对比度不达标时才覆写个别 map token [2]。
- **该换参考系而不是自造的情形**：强品牌表达的设计驱动产品（借族 1 / 族 3 的构造法重排）、合规审计场景（整族采用族 6）、组件库语义覆盖不了领域约定（如金融的涨跌色）。判断：自造的真实成本不在第一版色值，而在六部分各自的档位定义与 CI 校验——参考系能借就借，色值能生成就不手调。

## 贯穿示例：墨水台从零到 token

产品设定见 `references/color-and-tokens.md` 开头。以下色值全部为**示例取值**，经 WCAG 公式（(L1+0.05)/(L2+0.05) [23]）手算抽查，照抄前先重测。

**第 1 步 选族**（判断）：工具型 + 无品牌色 + 明暗双主题 → 族 1 + 族 4：中性冷灰 + 一种蓝色强调 + 全部成阶；长文阅读区保留局部暖底的可能，第一版不做。

**第 2 步 定主色与生成色阶**：主色取蓝 `#2563EB`（示例取值，与 token 篇示例同源）。按 Radix 的阶语义分组（每阶给谁用 [12]）生成强调色阶：

| 阶（语义 [12]） | 用途 | light | dark |
| --- | --- | --- | --- |
| 2 | 选中 / 链接淡底 | `#EAF1FE` | `#16233B` |
| 3 | 淡底 hover | `#DCE7FB` | `#1B2C4A` |
| 7 | 交互边框 / 焦点环 | `#6E86C9` | `#5D7BB8` |
| 9 | 主按钮实色 | `#2563EB` | `#2E63D6` |
| 10 | 实色 hover | `#1D54D2` | `#3D6FC4` |
| 11 | 彩底上的可读文字 | `#1E4FC4` | `#9DC0FB` |

判断：暗色主按钮实色选了比亮色更深的 `#2E63D6` 而不是直觉上的「提亮」——白字叠在实色上，提亮会跌破 4.5:1（`#3B7BEA` 上白字约 4.0:1，不通过）；要提亮就得换成深色文字，二选一。

**第 3 步 定灰阶与表面色**（示例取值）：

| 表面 | light | dark |
| --- | --- | --- |
| 页面底 | `#F7F8FA` | `#101214` |
| 编辑区 / 容器 | `#FFFFFF` | `#16191D` |
| 侧栏 / AI 面板 | `#FFFFFF` | `#14171B` |
| 浮层 | `#FFFFFF` + 阴影 | `#1D2229` |
| 主文本 / 次文本 | `#1A1D21` / `#4B5563` | `#E8EAED` / `#A6ADB4` |
| 输入框边 / 分割线 | `#6E86C9`（交互）/ `#E6E8EB` | `#5D7BB8` / `#262B31` |

完整的 semantic token 表与命名纪律见 `references/color-and-tokens.md`，此处不重复。

**第 4 步 验证对比度**（登记配对，工具步骤见上文验证节）：

| 配对 | 目标 | 结果（示例取值的手算抽查） |
| --- | --- | --- |
| 主文本 × 容器（明） | ≥4.5:1 | `#1A1D21` × `#FFFFFF` ≈ 17:1，通过 |
| 主文本 × 容器（暗） | ≥4.5:1 | `#E8EAED` × `#16191D` ≈ 14.6:1，通过 |
| 白字 × 主按钮实色（明 / 暗） | ≥4.5:1 | `#2563EB` ≈ 5.2:1；`#2E63D6` ≈ 5.4:1，通过 |
| 输入框边 × 容器（明 / 暗） | ≥3:1（相邻色 [24]） | ≈ 3.5:1 / ≈ 3.3:1，通过 |
| 禁用文本 × 容器 | 免检（非活跃控件豁免 [23]） | 不测 |

再跑一遍色觉模拟（Coblis [26]）确认「额度告警」不靠红绿单通道表达（图标 + 文字兜底），明暗各截一张关键页。

**第 5 步 写成 antd token**（API 均为官方文档所载 [2]）：

```tsx
<ConfigProvider
  theme={{
    algorithm: isDark ? theme.darkAlgorithm : theme.defaultAlgorithm,
    token: {
      colorPrimary: isDark ? '#2E63D6' : '#2563EB', // 示例取值
      colorLink: '#1E4FC4',                          // 示例取值
      colorBgLayout: isDark ? '#101214' : '#F7F8FA', // 示例取值
    },
  }}
>
```

明暗两套只改 semantic 取值，业务组件零改动；自绘的额度仪表盘消费自己的 CSS 变量，antd 组件走上面映射；暗色下确认弹窗统一走 `App.useApp()` 实例方法，避免静态方法弹出亮色弹窗 [2]。

## 来源

- [1] [doc] https://ant.design/docs/spec/colors-cn —— Ant Design 色彩规范：系统级 / 产品级两层、120 基础色板（12 主色 × 11 阶）、第 6 阶为主色、默认品牌蓝 #1677ff、中性色板 13 个与透明度文字实现、数据可视化色板、「克制」原则。
- [2] [doc] https://ant.design/docs/react/customize-theme-cn —— Ant Design 定制主题（核对时站点版本 v6.7.2）：Seed → Map → Alias 派生、colorPrimary 派生梯度、darkAlgorithm / compactAlgorithm、components 组件级 token、useToken / getDesignToken、colorBgLayout / colorBgContainer / colorBgElevated / colorText 系 / colorBorder 系、静态方法读不到主题的警告与解法。
- [3] [doc] https://tdesign.tencent.com/design/color —— TDesign 色彩：官方色板四部分、腾讯蓝 #0052d9、功能色 10 级色阶采用 HCT、逐色标注对比度、中性色 14 级 CIELab、8%–12% 品牌混灰。
- [4] [doc] https://vercel.com/geist/colors —— Geist（Vercel）颜色页：灰默认承担文字 / 图标 / 填充 / 边框 / 分割线、10 阶 100–1000 的角色绑定、两个背景 token、灰 alpha 版本、P3。
- [5] [doc] https://primer.style/design/foundations/color —— GitHub Primer 颜色：fgColor / bgColor / borderColor 角色组、emphasis / muted 成对、accent 等语义角色、按主题解析取值。
- [6] [doc] https://atlassian.design/foundations/color —— Atlassian 颜色：饱和色与中性色分组、强调色可互换、token 命名编码角色与状态、WCAG AA 要求。
- [7] [doc] https://www.carbondesignsystem.com/building-blocks/foundations/color —— IBM Carbon 颜色：12 阶体系、中性灰主导、核心蓝主动作色、四套主题底色、hover 半步 / active 两步 / selected 一步、focus 2px 且 3:1、4.5:1 / 3:1 口径。
- [8] [doc] https://www.radix-ui.com/colors —— Radix Colors：六套中性色系（gray / mauve / slate / sage / olive / sand）与 24 套强调色系、加 class 切暗色、APCA 对比度目标、P3。
- [9] [doc] https://tailwindcss.com/docs/customizing-colors —— Tailwind 默认调色板：每色系 11 阶（50–950）全部 OKLCH、stone / taupe 等中性色系、CSS 变量暴露。
- [10] [doc] https://ia.net/writer —— iA Writer 官方产品页：「Minimal Design, Maximum Focus」、无按钮无标题栏的极简立场、「essentially, a white rectangle」的用户评价。
- [11] [doc] https://designsystem.digital.gov/design-tokens/color/overview/ —— USWDS 颜色 token：system / theme / state 三层、24 色系 × 10 阶、grade 0 白 100 黑、magic number（≥40 AA 大字号、≥50 AA、≥70 AAA）。
- [12] [doc] https://www.radix-ui.com/colors/docs/palette-composition/understanding-the-scale —— Radix 12 阶语义：1–2 背景、3–5 交互组件底、6–8 边框分隔、9–10 实色、11–12 文字（对同系第 2 阶保证 APCA Lc 60 / 90）、暗色 class 切换。
- [13] [doc] https://m2.material.io/design/color/dark-theme.html —— Material 暗色主题：#121212 不用纯黑的理由、87% / 60% / 38% 文字透明度、去饱和与限制强调色、elevation overlay。
- [14] [doc] https://developer.apple.com/design/human-interface-guidelines/dark-mode —— Apple HIG Dark Mode：更暗背景 + 更亮前景、不一定是反相、语义色自适应、4.5:1 起步争取 7:1、压暗白底、Increase Contrast 下测试。
- [15] [doc] https://ant.design/docs/spec/dark-cn —— Ant Design 暗黑模式规范：舒适性 / 一致性两原则、12 套基础色板的暗色版、暗色色板生成工具（#1890ff 在 #141414 底派生 #177ddc）。
- [16] [doc] https://design-system.service.gov.uk/styles/colour/ —— GOV.UK 颜色：功能色绑定用途、focus 黄专用、tint / shade 变体、禁止抄色值须走 Sass 函数、WCAG 2.2 AA 要求。
- [17] [doc] https://arco.design/docs/spec/style-guideline —— Arco 样式指南色彩节：主色 / 中性色 / 功能色 / 遮罩色四类、默认主色 #165DFF、13 种主色与动态梯度色彩算法、遮罩 #1D2129 60%。
- [18] [doc] https://semi.design/ —— Semi Design 官方首页：「提供高达 3000+ Design Token，快速克隆或深度定制」的主题化路线。
- [19] [doc] https://www.w3.org/TR/css-color-4/ —— CSS Color Module Level 4：oklab() / oklch() 函数定义（Oklab Lightness / Chroma / Hue 坐标）。
- [20] [doc] https://bottosson.github.io/posts/oklab/ —— Björn Ottosson 的 OKLab 原文：设计目标为预测感知亮度 / 色品 / 色相、三分量感知正交、对 CIELAB 色相预测问题的改进。
- [21] [doc] https://m3.material.io/styles/color/system/how-the-system-works —— Material 3 色彩系统：HCT 定义（hue / chroma / tone）、与 HSL 的区别、tone 决定对比度、动态配色从单一来源生成整组角色。
- [22] [doc] https://leonardocolor.io/ —— Adobe Leonardo：按目标对比度生成色卡、感知均匀的顺序与发散色阶、色觉缺陷色差评估、CSS 变量与 Design Token 输出。
- [23] [doc] https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html —— WCAG 2.2 Understanding SC 1.4.3：4.5:1 / 3:1 阈值、大号文本定义、不四舍五入、豁免项、对比度计算公式。
- [24] [doc] https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html —— WCAG 2.2 Understanding SC 1.4.11：3:1 与「相邻色」口径、focus / hover 的处理、状态间不要求互辨但不得失去对比、豁免项。
- [25] [doc] https://webaim.org/resources/contrastchecker/ —— WebAIM 对比度检查器：前景 / 背景输入、ratio 输出、Normal / Large / Graphical Objects 三栏 AA 与 AAA 判定。
- [26] [doc] https://www.color-blindness.com/coblis-color-blindness-simulator/ —— Coblis 色觉模拟器：protanopia / deuteranopia / tritanopia / 全色盲模拟、本地处理不上传。

## 未核实

- Evil Martians 的 OKLCH 工程文章（https://evilmartians.com/chronicles/oklch-in-css-why-quit-rgb-hsl）——多次请求超时未读到正文；oklch.com 选择器可打开（https://oklch.com），但正文说明在上述文章里。
- HSL 与 OKLCH 的逐条对比类工程文章——未找到并核实到具体篇目，正文相关结论只基于 [20][21] 的动机说明。
- Notion、Bear 的「暖色纸感」配色——未找到官方设计 / 品牌文档，正文只作判断引用。
- Linear、Stripe 的品牌色构造——Linear 首页已打开但只有营销文案；Stripe 官方品牌页未能打开核实。
- Semi Design 的色板生成规则——`semi.design` 的色彩文档路径重定向到首页，仅首页的 3000+ token 表述已核对 [18]。
