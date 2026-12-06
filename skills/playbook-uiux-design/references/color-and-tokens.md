# 颜色与 Design Token：三层体系、对比度硬指标与暗色模式

> **解决什么问题**：为 React 项目建立一套「换主题零改动、对比度可断言、新增颜色有唯一去处」的颜色体系，并让暗色模式不发灰、不刺眼。
> **何时读**：动手配色之前；新增颜色不知道放哪一层；对比度检查不通过；暗色模式下文字难读、层级糊掉；要把颜色检查接进 CI。

贯穿示例：**墨水台**——一个面向个人开发者和小团队的 AI 写作工作台（React + Ant Design + TypeScript，明暗双主题，左侧栏 + 编辑区 + 右侧 AI 助手面板）。本篇所有色值均为示例值，照抄前先过第 3 步检查。

## 为什么不直接写色值

在页面里写死 `#1890ff` 这类色值，短期最快，但三笔账迟早要还：换暗色模式要全局替换；对比度无法批量校验；「这个蓝色能不能再深一点」永远没有唯一答案。三层 token 一次结清这些账：

| 层 | 装什么 | 例子 | 纪律 |
| --- | --- | --- | --- |
| primitive | 原始色阶，只有颜色没有用途 | `gray-3`、`blue-6` | 直接抄现成色板，不自创阶数 |
| semantic | 业务语义，只有用途没有颜色 | `--color-text-primary` | 组件只允许引用这一层 |
| component | 高复用组件的私有变量 | `--button-padding-x` | 只给复用度高的组件建，不滥用 |

成熟系统的共性印证这个分法：Atlassian 的 token 名直接表达语义与用途（如 `color.text.accent.red`、`elevation.surface.overlay`）[5]；Material 3 用「角色」（primary、on-primary、surface 等）而非色值指代颜色，color roles 页把角色称为「UI 元素与颜色去向之间的连接组织」[6]。命名铁律：**名字描述用途，不描述色值**——`--blue500` 这类名字在换主题的那一刻失效。

代价也说清楚：三层体系对只有几个页面的小项目是过度工程。判断：页面少、近期不做暗色主题时，先用组件库默认主题，只立「不写裸色值」的纪律，semantic 层和流水线以后再补。

## 起手六步

一个下午可以完成。引用的客观数据均注明出处；标注「示例值」的色值是演示值，照抄前先过第 3 步检查。

### 第 1 步：选 primitive 色板（约 10 分钟）

中立色 + 品牌色 + success / warning / error 三个功能色，全部采用现成阶梯色板：

| 色板 | 规模 | 选它的理由 |
| --- | --- | --- |
| Radix Colors | 30+ 色系 × 每系 12 阶 | 每阶有官方语义分组（背景 / 交互组件 / 边框分隔 / 实色 / 可读文字）；加一个 class 即切换暗色；对比度目标基于 APCA；支持 P3 广色域 [1] |
| Open Color | 13 色系 × 10 阶（0-9），共 130 色值 | 中立、MIT 协议，带 Figma library 与 VS Code snippets [2] |
| Tailwind v4 默认调色板 | 全面迁移到 OKLCH | 感知均匀色彩空间，同明度不同色相视觉更一致，适合做可预测的阶梯；token 经 `@theme` 以原生 CSS 变量暴露 [3] |

判断：三选一，不要混用。已在用 Tailwind 的项目选 v4 调色板摩擦最小；对暗色模式要求高的选 Radix（每阶语义映射最完整）。

产出 `tokens/primitive.json`，格式对齐 DTCG 约定：token 是带 `$value` 的 JSON 对象，`$value` / `$type` 是保留属性，支持 `$description`、`$deprecated` 与 `{group.token}` 形式的别名引用 [4]。注意该格式当前是社区组草案，草案页明确警告不要按此版本直接实现，生产使用以工具的稳定支持为准 [4]。

墨水台的产出（示例值，节选；灰阶取 4 阶、每个功能色先取主阶）：

```json
{
  "gray":  { "100": "#F7F8FA", "300": "#E6E8EB", "500": "#98A2B3", "900": "#1A1D21" },
  "blue":  { "600": "#2563EB", "700": "#1D4ED8" },
  "green": { "600": "#16A34A" },
  "amber": { "600": "#D97706", "800": "#92400E" },
  "red":   { "600": "#DC2626" }
}
```

判断：小项目按「用到哪阶补哪阶」起步，不必预造满 10 阶；缺阶时回到现成色板补抄，永远不插自创中间值。

### 第 2 步：定义 semantic 层（约 30 分钟）

一套名字、两套取值（light / dark）。机制示例（色值为示例值）：

```css
:root {
  --color-bg-canvas: #F7F8FA;      /* 示例值：页面底色 */
  --color-text-primary: #1A1D21;   /* 示例值：主文本 */
}
.dark {
  --color-bg-canvas: #101214;      /* 示例值 */
  --color-text-primary: #E8EAED;   /* 示例值 */
}
```

墨水台的最小 semantic token 表（示例值）。组件代码只允许出现左列的名字：

| token | 用途 | light | dark |
| --- | --- | --- | --- |
| `--bg-canvas` | 页面底 | `#F7F8FA` | `#101214` |
| `--bg-surface` | 编辑区 / 卡片底 | `#FFFFFF` | `#16191D` |
| `--bg-panel` | 侧栏 / AI 面板底 | `#FFFFFF` | `#14171B` |
| `--bg-hover` | 列表项悬停 | `rgba(16,24,40,0.04)` | `rgba(255,255,255,0.06)` |
| `--border-subtle` | 分割线 | `#E6E8EB` | `#262B31` |
| `--border-strong` | 输入框边 | `#CFD4DA` | `#333A42` |
| `--text-primary` | 正文 / 标题 | `#1A1D21` | `#E8EAED` |
| `--text-secondary` | 次要说明 | `#4B5563` | `#A6ADB4` |
| `--text-disabled` | 禁用文本 | `#98A2B3` | `#6A7178` |
| `--action-primary` | 主按钮底 | `#2563EB` | `#3B82F6` |
| `--on-action-primary` | 主按钮字 | `#FFFFFF` | `#FFFFFF` |
| `--accent-subtle` | 选中淡底 / 链接淡底 | `#EAF1FE` | `#1B2A44` |
| `--success-text` / `--success-bg` | 保存成功 | `#15803D` / `#EAF7EE` | `#4ADE80` / `#12271A` |
| `--warning-text` / `--warning-bg` | 通用告警 | `#92400E` / `#FEF3C7` | `#FBBF24` / `#2A2213` |
| `--danger-text` / `--danger-bg` | 删除 / 回收站 | `#B91C1C` / `#FDECEC` | `#F87171` / `#2C1517` |

必配清单：画布底、表面底、次级边框、主文本、次文本、禁用文本、品牌主色（配成对的 on-action 前景色）、success / warning / error（各配成对前景色）。「颜色 + on 颜色」成对组织的依据是 Material 3 的角色体系：每个容器色都有自己的对应 on 色 [15]，角色作为「UI 元素与颜色去向的连接组织」[6]。

component 层只在出现第二个复用点时才建。墨水台最后只立了两个：`--ai-stream-cursor`（AI 面板流式光标色）和 `--editor-selection`（编辑器选区底色）。

### 第 3 步：对比度检查（约 20 分钟）

整套体系里唯一不可妥协的环节。硬指标出自 WCAG 2.2（W3C Recommendation）[7]：

| 内容 | 级别（条款） | 最低比例 |
| --- | --- | --- |
| 正文文本 | AA（1.4.3） | 4.5:1 |
| 大号文本 | AA（1.4.3） | 3:1 |
| 正文文本 | AAA（1.4.6） | 7:1 |
| UI 组件边界与非文本图形 | AA（1.4.11） | 与相邻色 3:1 |

执行口径的四个细节（出自 1.4.3 / 1.4.11 的 Understanding 文档）：

- 「大号文本」指 ≥18pt，或 ≥14pt 且加粗；不是「看起来挺大」[12]。
- 比例不四舍五入：4.499:1 就是不通过；hover、focus、placeholder 文本同样受 1.4.3 约束 [12]。
- 1.4.11 比的是「与相邻色」：输入框边框与它的直接底色比，不是与任意远处的背景比 [13]。
- 豁免项：纯装饰、非活跃（禁用）控件、logo [12]；hover 反馈色只要不破坏控件基础对比度，不单独要求 3:1 [13]。

把「前景/背景」配对登记成表，CI 逐对断言。墨水台登记的配对（节选）：

| 配对 | 用途 | 目标 |
| --- | --- | --- |
| text-primary × bg-surface | 正文 | 4.5:1，明暗各测 |
| on-action-primary × action-primary | 主按钮字 | 4.5:1，明暗各测 |
| border-strong × bg-surface | 输入框边 | 3:1（1.4.11），明暗各测 |
| text-disabled × bg-surface | 禁用文本 | 免检（非活跃控件豁免 [12]） |

暗色模式在 WCAG 之上加测 APCA。APCA 是 WCAG 3 的候选对比度算法，按感知计算且区分明暗极性（浅底深字、深底浅字分开计）。其文档给出的参考线：正文（约 ≥14px/400）偏好 Lc 90、下限 Lc 75；非正文文字 Lc 60；大标题 Lc 45；placeholder 与禁用文字 Lc 30 起步；非文本元素可辨识最低 Lc 15 [8]。它对 WCAG 2.x 的核心批评：深色背景上按 4.5:1 通过的配对依然可能难读 [8]。

### 第 4 步：暗色模式（约 20 分钟）

- 机制：根节点切 class，semantic 变量在两个 class 下重映射取值，组件代码零改动。Radix Colors 的官方用法就是加一个 class 整体切换暗色 [1]。
- 跟随系统：`prefers-color-scheme` 媒体查询检测用户系统明暗偏好（取值 `light` / `dark`），官方示例的用法就是媒体查询叠加 opt-in class，与手动 class 切换共存 [14]。墨水台做成三态「浅 / 深 / 跟随系统」：首次进入用媒体查询当默认值，用户手动选择后覆盖（判断）。
- 底色不用纯黑：纯黑上的文字光晕更刺眼，也压缩了用「表面亮度」表达层级的空间；用带少量色温的深灰，层级靠表面亮度阶差表达而不是靠阴影，深色表面之间按 WCAG 1.4.11 的 3:1 保底可辨 [7]。判断：「避免纯黑、表面阶差表达层级」是业界通行实践，本次调研未核对到某条官方规范原文，按通行做法处理即可。
- 功能色不照搬亮色值：antd 暗色规范对暗色的两条原则是「内容的舒适性」（避免对比很强的色彩，久用疲劳）与「信息的一致性」（层级关系不因换主题而变）[11]；它还提供暗色色板生成工具，输入主色与页面背景色即可生成暗色梯度——墨水台的品牌蓝经它生成后 blue-6 从 `#1890ff` 变为 `#177ddc`（以 `#141414` 为底）[11]。
- 暗色不是把亮色反转：对比极性反转后 WCAG 2.x 的比例法会失真，每组配对都要按第 3 步用 APCA 复核 [8]。

### 第 5 步：接构建流水线（约 40 分钟）

用 Style Dictionary 从 token JSON 生成多端产物（CSS 变量、iOS、Android、JS 等），它宣称向前兼容 DTCG 格式，站点内置「DTCG JSON → CSS 变量」的实时演示 [9]。输出 `:root` 与 `.dark` 两组变量后，把 semantic 变量映射进 Ant Design 的主题配置（以下 API 出自核对时的 antd v5 文档）[10]：

```ts
<ConfigProvider
  theme={{
    algorithm: isDark ? theme.darkAlgorithm : theme.defaultAlgorithm,
    token: { colorPrimary: '#2563EB' }, // 示例值：seed token，派生出整组色阶
  }}
>
```

- antd 的 token 是 Seed → Map → Alias 三层派生：改 `colorPrimary`（seed）即可自动派生整组梯度；`algorithm` 支持 `darkAlgorithm` 与 `compactAlgorithm` 组合；`components` 下可对单个组件覆盖 Component Token；`useToken` hook 与静态 `getDesignToken` 用于在组件外消费当前主题的派生值 [10]。
- 陷阱：`message.xxx`、`Modal.xxx`、`notification.xxx` 这类静态方法读不到 ConfigProvider 的主题——antd 通过 `ReactDOM.render` 动态创建新实体，拿不到 context；文档给出的解法是用 `Modal.useModal` + contextHolder 或 `App` 包裹组件 [10]。墨水台因此把所有确认弹窗统一走 `App.useApp()` 实例方法，暗色下才不会弹出亮色弹窗。
- 组件层纪律：组件样式只允许 `var(--color-*)` 与间距 token，出现裸色值即评审不通过。判断：这条值得配 lint 或 CI 检查强制执行，靠自觉必破。

### 第 6 步：回归检查（约 20 分钟）

1. 明暗各截三张关键页面，肉眼过一遍层级。
2. 抽查 5 组文字/背景配对，手工计算对比度，与 CI 断言一致。
3. 全局搜索十六进制色值字面量，确认没有绕过 token 的漏网色。

## 实战：新增「额度告警」色的完整推导

墨水台需求：AI 用量额度接近上限时要提醒（剩余额度条 + 面板里的告警条）。第 0 步先决定该不该新增：

| 情况 | 决定 | 选错的后果 |
| --- | --- | --- |
| 只是一个普通警告提示（Badge、一句话提醒） | 不新增任何色，复用 `--warning-*` 语义 | 新增一种「几乎一样的黄」，下一版没人分得清用哪个 |
| 该状态需要成组的视觉身份（额度仪表盘、进度条、面板告警条同时出现） | 走下面全流程，但只新增 semantic，不新增色相 | 直接发明新色相（如紫色告警），用户无法归入「警告」心智 |
| 只是因为「想跟 warning 黄有点区别」 | 停：先证明是层级安排错了 | 层级失控的第一信号 |

墨水台是第二种情况，五步走完：

1. **选 primitive 阶，不新造色**：沿用 amber 阶 `amber-600 #D97706`、`amber-800 #92400E`（示例值）。
2. **定义 semantic 四件套**（示例值）：

```css
:root {
  --quota-warning-text: #92400E;   /* 示例值 */
  --quota-warning-bg: #FEF3C7;     /* 示例值 */
  --quota-warning-border: #FCD34D; /* 示例值 */
}
.dark {
  --quota-warning-text: #FBBF24;   /* 示例值 */
  --quota-warning-bg: #2A2213;     /* 示例值 */
  --quota-warning-border: #4A3B15; /* 示例值 */
}
```

3. **登记对比度配对**：`quota-warning-text × quota-warning-bg`、`text-primary × quota-warning-bg` 各 ≥4.5:1，`quota-warning-border × quota-warning-bg` ≥3:1，明暗各测。数值让脚本断言，不口算。
4. **接进 antd**：antd 组件内的「告警」继续用 antd 自己的 warning 梯度（Tag / Alert 的 warning 语义来自 seed token `colorWarning`）[10]；只有额度仪表盘这类自绘组件引用 `--quota-warning-*`。判断：同一个「接近上限」概念在两条色源里必须同出一个色系，否则同一屏幕出现两种黄。
5. **回归第 6 步**，明暗各截一张额度面板。

## 对比度不达标时，按这个顺序调

| 顺序 | 动作 | 为什么在这个位置 |
| --- | --- | --- |
| 1 | 查配对登记：前景背景是否写反、相邻色是否取错（1.4.11 是与「相邻色」比）[13] | 零改动，最常见的假失败 |
| 2 | 前景在同色系内移阶（light 把 blue-600 换 blue-700，dark 反向换浅阶） | 只动一个 token，语义与层级不变 |
| 3 | 动背景 / 表面（accent-subtle、surface 阶） | 影响该表面上的全部前景，牵连面仍在 semantic 层内 |
| 4 | 换语义角色：这段文字本该用 text-secondary 还是 text-primary？ | 大量「对比度差」其实是层级安排错 |
| 5 | 最后才新增 primitive 阶或特批 | 全局影响面最大，且是「现有档位不够」的证据，要记录 |

判断：三条被禁止的捷径——给文字加 text-shadow、靠降透明度凑比例、把普通字号硬说成「大号文本」套 3:1（大号文本的判定是 ≥18pt 或 ≥14pt bold [12]）。这三条在暗色模式或换屏幕时全部反弹。

## 暗色模式症状对照

| 症状 | 根因 | 修法 |
| --- | --- | --- |
| 整体发灰、层级糊 | 表面亮度阶差太小，canvas / surface / panel 挤在一起 | 拉开亮度阶差（示例值：`#101214` / `#16191D` / `#1D2229`），层级靠亮度表达而非阴影 |
| 刺眼、看久疲劳 | 纯黑底 × 纯白字，或高饱和原色照搬 | 底色用带色温深灰，文字用弱白（`#E8EAED` 级，示例值）；antd 暗色规范明确「避免对比很强的色彩」[11] |
| 亮色通过、暗色不通过 | 照搬亮色 alpha 与色值；WCAG 2.x 比例法在深底上失真 | 每组配对按 APCA 复核 [8]；文字基色从黑系换成白系 |
| 浮层和底面粘在一起 | 容器色与浮层色混用 | antd 的 `colorBgElevated` 在暗色下应比 `colorBgContainer` 亮，`colorBgLayout` 只给页面级布局底，按用途选对 token [10] |

## 什么情况下不该这么做

- 项目只有几个静态页面、明确不做主题切换：直接用组件库默认主题，跳过流水线。
- 营销活动页需要强品牌表达：semantic 层照常，但允许在页面目录内使用特批样式，范围圈死、不进公共样式。
- 现有色板里找不到合适颜色时，不要插自创阶数——先换一套更合适的现成色板。

## 常见错误

- semantic 变量名写颜色（`--blue500`）而不是用途（`--color-action-primary`），换主题即失效。修法：名字一律描述用途，色值只存在于 primitive 层。
- 暗色模式纯黑底 + 照搬亮色色值，不做极性复核 [8]。修法：带色温深灰起底，配对逐组过 APCA。
- 用红绿作为错误/成功的唯一信号——至少同时给图标或文字（判断：色盲用户不可辨红绿差异，这也是通行的可访问性要求）。
- 组件直接引用 primitive 阶名、跳过 semantic 层——换主题时这些组件成为漏网之鱼。修法：CI 里禁止在组件文件中出现 `gray-` / `blue-` 类阶名。
- 用 `Modal.confirm()` / `message.error()` 静态方法配自定义主题：静态方法读不到 ConfigProvider 主题，暗色下弹亮色弹窗 [10]。修法：统一走 `App.useApp()` 的实例方法。
- 只做手动明暗开关、不提供「跟随系统」：系统偏好是大多数用户的默认入口 [14]。修法：三态切换，媒体查询当初始值。

## 来源

- [1] https://www.radix-ui.com/colors —— [doc] Radix Colors 官方站点：12 阶语义分组、class 切换暗色、APCA 对比度目标、P3 支持。
- [2] https://yeun.github.io/open-color/ —— [oss] Open Color：MIT 协议，13 色系 × 10 阶共 130 色值（核对时版本 1.9.1），站点即文档。
- [3] https://tailwindcss.com/blog/tailwindcss-v4 —— [doc] Tailwind CSS v4.0 发布公告（发布于 2025-01）：默认调色板迁移 OKLCH，`@theme` 暴露原生 CSS 变量。
- [4] https://www.designtokens.org/TR/drafts/format/ —— [doc] W3C Design Tokens Community Group 格式（草案）：`$value`/`$type` 保留属性、别名语法、草案状态警告。
- [5] https://atlassian.design/ —— [doc] Atlassian Design System：token 语义命名示例。
- [6] https://m3.material.io/styles/color/roles —— [doc] Material 3「Color roles」页：页面描述把角色称为「UI 元素与颜色去向之间的连接组织」；正文为 SPA 未渲染，具体角色清单未核对。
- [7] https://www.w3.org/TR/WCAG22/ —— [doc] WCAG 2.2（W3C Recommendation，2024-12-12 版）：1.4.3 / 1.4.6 / 1.4.11 对比度条款。
- [8] https://git.apcacontrast.com/documentation/APCAeasyIntro —— [doc] APCA Easy Intro（APCA 研究负责人 Andrew Somers 撰写）：Lc 参考线与对 WCAG 2.x 深色背景失真的批评。
- [9] https://styledictionary.com/ —— [doc] Style Dictionary 官方文档：单一 token 源生成多平台产物，宣称向前兼容 DTCG。
- [10] https://ant.design/docs/react/customize-theme-cn —— [doc] Ant Design 定制主题文档（核对时 v5.24.5）：Seed/Map/Alias 三层派生、darkAlgorithm/compactAlgorithm、组件级 token、useToken/getDesignToken、静态方法读不到 ConfigProvider 的警告。
- [11] https://ant.design/docs/spec/dark-cn —— [doc] Ant Design 暗黑模式规范：舒适性 / 一致性原则、12 基础色板、暗色色板生成工具。
- [12] https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html —— [doc] WCAG 2.2 Understanding SC 1.4.3：4.5:1 与 3:1 的适用范围、大号文本定义、不四舍五入、豁免项。
- [13] https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html —— [doc] WCAG 2.2 Understanding SC 1.4.11：3:1 与「相邻色」的口径、hover 反馈的豁免逻辑。
- [14] https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-color-scheme —— [doc] MDN prefers-color-scheme：`light`/`dark` 取值、媒体查询叠加 opt-in class 的用法。
- [15] https://m3.material.io/foundations/interaction/states/state-layers —— [doc] Material 3 State layers：每个容器色有对应 on 色、状态层用内容色 + 固定透明度（hover 8% / focus 10% / press 10% / drag 16%）。
