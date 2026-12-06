# 设计工具与 AI 协作：Figma、Penpot、画布与图表参考

> **解决什么问题**：没有设计师时，设计工具链怎么用（要不要画稿、token 怎么对齐、AI 编码代理怎么读设计）；画布类和图表类界面去哪找权威词汇表。
> **何时读**：决定要不要为某个功能画设计稿时；设计端与代码端 token 两边漂移时；让 AI 编码代理读 Figma 之前；做无限画布或统计图表功能时。

贯穿示例：**墨水台**——AI 写作工作台（React + Ant Design + TypeScript，无专职设计师，单人开发）。本篇所有目录结构与映射表都是示例，不是来自某个真实项目。

## 判断：没有设计师，还需要设计稿吗

判断：默认不需要——token + 组件库 + 真实页面就是你的设计稿，真实页面不会像设计稿那样腐烂。设计稿只在三种情况值得画：画布 / 编辑器类复杂交互要先验证布局；要和他人对齐视觉方向；要给 AI 编码代理喂精确的设计上下文。常规后台页不要维护 Figma。

墨水台按这三条过一遍功能清单：

| 功能 | 画不画稿 | 依据 |
| --- | --- | --- |
| 三栏壳（侧栏 + 编辑器 + AI 面板） | 画一张 | 编辑器类复杂布局，收起逻辑多，改代码试错慢 |
| 草稿列表、回收站 | 不画 | antd Table/List 默认值 + token 即可 |
| 额度告警条 | 不画 | Alert/Progress 现成组件，配色走 token（见 `references/color-and-tokens.md`） |
| 分享落地页（给团队外的人看） | 画 | 需要和潜在用户对齐视觉方向 |
| AI 续写面板的流式交互 | 不画整稿，画状态草图 | 状态机是关键（生成中/可采纳/可丢弃），布局是现成组件；状态定义见 `references/ai-product-ux.md` |

## 没有设计师的最小工具链

单人工程师的最小链路是四件东西，其中没有 Figma：

```
design/
  tokens/primitive.json      # 原始色阶（DTCG 格式）
  tokens/semantic.json       # 业务语义层，明暗两套取值
  check/contrast.mjs         # 对比度断言，读 token JSON 输出 pass/fail
web/src/theme/antd-theme.ts  # semantic → antd ConfigProvider 映射
```

1. **token JSON 是唯一事实源**：颜色、字号、间距都从这两个文件出发。DTCG 草案格式定义了 `$value`/`$type` 保留属性与 `{group.token}` 别名引用，草案明确警告不要按草案直接实现，生产以工具的稳定支持为准 [9]。
2. **Style Dictionary 做构建**：单一 token 源导出 CSS 变量、JS 等多平台产物，宣称向前兼容 DTCG，站点内置「DTCG JSON → CSS 变量」实时演示 [10]。
3. **antd-theme.ts 是唯一映射点**：semantic token 映射进 `ConfigProvider` 的 theme 配置（字段见 `references/color-and-tokens.md` 第 5 步）。
4. **对比度脚本进 CI**：配对断言不靠肉眼（做法见 `references/color-and-tokens.md` 第 3 步）。

| 情况 | 工具链 | 为什么 |
| --- | --- | --- |
| 单人、页面少、无暗色 | 跳过流水线，直接 antd 默认 | 两层 token 都是过度工程 |
| 单人、明暗双主题（墨水台） | 上面四件套，不上 Figma | 设计稿会腐烂，JSON + 真实页面不会 |
| 要和他人对齐视觉、或画布类复杂交互 | 四件套 + Figma/Penpot 局部画稿 | 稿子是沟通载体，不是长期资产 |

判断：Figma 在这条链路里是「按需启用的沟通工具」，不是常驻环节；token JSON 才是常驻资产。

## Figma 三件套（需要设计稿时）

- **Variables（变量）**：变量存储可复用值，按 collection 组织；mode 提供同一变量的多套取值（典型用途：明暗主题），切换 mode 即切换整套主题；支持通过 REST / 插件 API 与代码库同步，官方示例含用 GitHub Action 同步变量 [1]。注意一个独行者容易踩的点：把变量发布到团队 library 需要 Professional 及以上计划，个人免费计划可用变量但不能发布共享（判断：单人项目用不到发布，本地引用即可）。
- **Dev Mode**：检查（代码片段、组件属性、结构化图层数据）、Compare changes（版本对比）、Focus view（只看本次要实现的 frame）、把 GitHub / Jira / Storybook 关联到图层、Code Connect（设计组件映射到真实代码组件）[2]。（该页面的提效数字是 Figma 自述营销数据，不作依据。）
- **Figma MCP Server**：通过 MCP 把 Figma 接入 AI 编码代理——读取选中 frame 生成代码、提取变量 / 组件 / 布局数据到 IDE，也支持反向写入画布（创建 frame、组件、变量、auto layout）；提供远程与桌面本地两种接入（远程为官方推荐、功能最全；桌面本地面向组织与企业需求，需要 Dev/Full 席位），支持 Claude Code、Cursor、VS Code 等客户端 [3]。

### 画稿时的文件组织约定（真要画稿时）

官方文档明确：文件结构决定出码与代理读取的质量 [3]。墨水台的画稿文件按这套约定组织（示例约定）：

- 一个功能一页（Page），页面名与仓库功能目录同名（如 `editor-ai-panel`）；不留「杂稿」混页。
- frame 命名 = 组件语义名（如 `panel/collapsed`、`panel/streaming`），不写「画框 12 拷贝 3」；代理与 Dev Mode 都按名字定位结构 [3]。
- 画稿内组件与 antd 组件同名对齐：稿子里的「按钮」就叫 button（primary / default / text 三种变体对应 antd 的 type），出码映射零翻译。
- 颜色、间距只允许引用变量（上一节映射表里的名字），frame 里出现手填色值即视为稿子无效——稿子和代码共用同一套「裸值即返工」纪律。
- 三种画布状态（默认 / 生成中 / 已完成）画在同一父 frame 下平铺，不靠「点交互预览」表达状态——代理读取的是静态结构 [3]。

判断：这些约定本质上是把「代码评审标准」前移到设计文件；不画稿时它们自动消失，不产生维护负担。

## Figma 变量 → 代码 token 的映射表

设计端变量与代码端 token 两边漂移是常态，靠一张映射表约束。原则（判断）：**代码端 semantic token 是正名，设计端变量照抄这个名字**——代码是长期事实源，设计稿生命周期短，让长命的迁就短命的。

| Figma 变量（示例命名） | 代码端 token | 类型 | mode 处理 | 同步机制 |
| --- | --- | --- | --- | --- |
| `color/bg/canvas` | `--bg-canvas` | color | Light/Dark 两个 mode 各一值 | 手动导出或 REST |
| `color/text/primary` | `--text-primary` | color | 同上 | 同上 |
| `color/action/primary` | `--action-primary` | color | 同上 | 同上 |
| `space/4` | `--space-4` | number | 无 mode | 手动导出 |
| `font/size/body` | `--font-body-size` | number | 无 mode | 手动导出 |

同步机制三档选择：

| 方式 | 适用 | 代价 |
| --- | --- | --- |
| 手动导出 JSON（Figma 导出变量 JSON，经 Style Dictionary 构建）| 单人、变量少（墨水台）| 漂移靠纪律约束；免费计划可用 |
| REST API 同步（变量接口支持查询、创建、更新、删除）[1] | 变量多、要求低漂移 | 要写并维护同步脚本 |
| Tokens Studio 插件 + Git 同步（支持 GitHub/GitLab/Bitbucket/Azure DevOps 存储、push/pull、分支切换；支持 DTCG 与 legacy 两种格式）[8] | 已在用插件生态 | 核心主题（themes）功能是 Pro 付费点 |

坑（判断，均为实测常见的失败模式）：Figma 变量名不允许某些代码端字符（如 `--` 前缀），映射要写一层转换并纳入脚本，不靠人脑翻译；alias（变量引用变量）导出后要解引用，否则构建工具收到的是引用而非值；明暗两套 mode 导出成两份值时，目录结构要和 Style Dictionary 的构建约定对齐，否则暗色静默不生效。

## 让 AI 读懂设计稿的几种做法

| 做法 | 怎么做 | 主要的坑 |
| --- | --- | --- |
| Figma MCP | 代理直接读选中 frame 的结构与变量生成代码；写画布需远程服务 + Full 席位 [3] | 生成的代码不认识 antd 与项目 token；先在代理上下文里声明组件与 token 规范（判断） |
| 喂导出物：token JSON + 截图 + 结构说明 | JSON 给数值锚点（色值、间距、字号），截图给布局关系，说明写清组件对应关系（哪个块是 antd 的什么组件） | 让 AI 从截图自由发挥色值与间距——必须声明「数值只取自 JSON」 |
| Penpot 开放格式 | 导出原生 design tokens JSON（遵循 DTCG 草案格式）+ 开放标准的 SVG 画稿 [4][7] | SVG 给布局关系但不含 token 绑定，token 仍要走 JSON |

MCP 具体用法上的四个坑（出自官方文档）[3]：

1. 文件结构决定生成质量：结构化的 Figma 文件（命名清晰、组件化）比散装图层出码好得多；先整理文件再连代理。
2. 不要选「大而重的 frame」喂给代理——文档明确建议避免；按区块选中小 frame。
3. 服务有速率限制，批量出码要分批。
4. Code Connect 能把设计组件映射到真实代码组件，是让生成代码落在你的组件体系上的官方机制——映射没建之前，把「使用 antd 组件」写进代理的规则文件里兜底。

反例：**错误**——整页 Figma 丢给代理说「照这个做」——为什么错：代理会逐像素复刻设计稿的偶然值（14.5px、#4A90D9 这种稿子里手滑的值），绕过你的 token 体系——**正确**——稿子只表达结构与层级，数值全部锚定 token JSON，出码后按「裸色值即返工」验收。

## Penpot 适用场景

Penpot：开源设计平台（Kaleidos 出品，Digital Public Goods 名录），CSS Grid / Flex 布局、原生 design tokens、开放 MCP server、code-to-design 与 design-to-code 双向工作流，基于开放标准（CSS / HTML / SVG / JSON），支持云服务与自托管两种部署 [4]。

原生 tokens 的能力细节（出自官方用户指南）[7]：token 类型覆盖颜色、尺寸、间距、排版（字体族/字号/字重/行高）、阴影等；遵循 W3C DTCG 草案格式，支持导入导出 JSON 文件、目录结构（含 `$themes.json`）与 ZIP；token 集合（sets）按顺序覆盖，主题（themes）是多维切换（官方示例即 Mode: Light/Dark）；别名用 `{token.name}` 引用且支持算式；token 存放在文件里，跨文件共享靠把某文件设为 tokens 源的共享 library；插件 API 尚未开放（官方标注 coming soon）。

| 场景 | 选 Penpot 还是 Figma | 理由 |
| --- | --- | --- |
| 预算为零、偶尔画稿 | Penpot | 免费且无席位概念（判断：以官方站点当前定价说明为准，签约前核实）|
| 要私有部署 / 数据不出内网 | Penpot 自托管 | 开放源码 + 自部署是硬需求时 Figma 无解 |
| 已有 AI 代理工作流要接 MCP | 两者皆可：Figma 官方 MCP [3]，Penpot 开放 MCP [4] | 看代理生态对哪个支持成熟 |
| 团队协作、插件生态、交付链成熟度 | Figma | 插件、Dev Mode、CI 集成生态最深 [1][2] |
| 深度依赖变量发布与 Code Connect | Figma | Penpot 无对应机制（判断） |

判断：墨水台单人开发、预算敏感，画稿需求只有三张图——Penpot 完全够；若日后要和外包设计师长期协作，Figma 的协作生态值得付费。

## 画布类界面：先学业界交互词汇表

无限画布产品的交互词汇——camera（平移 / 缩放）、selection（点选 / 框选 / 多选）、transform（移动 / 缩放 / 旋转）、undo / redo、hit-testing、协作光标、无障碍与键盘导航——在 tldraw（source-available 的 React 无限画布 SDK）文档中有完整公开定义 [5]。判断：做画布功能前先对照这套词汇，不要发明第二种「框选」语义；滚轮缩放还是滚动、空格拖拽平移这类手势边界，要在帮助文档里各有一句话定义且互不歧义。

## 图表选型：先判数据形态

From Data to Viz 是按数据形态组织的图表选型决策树：约 40 种图表，按分布 / 相关 / 排名 / 构成 / 演化 / 地图 / 流向分组，每种给出适用场景与实现代码链接；配套 Caveats 页列常见错误（截断 Y 轴、彩虹色盘、overplotting 等）[6][11]。判断：统计面板选图表时，把数据形态代入决策树得到候选，不要从「好看」出发。墨水台的用量面板只有「剩余额度随天数变化」一类数据——形态是时间演化，决策树指向折线/面积图，额度上限用水平参考线，不做饼图。

## AI 做设计探索的分工

判断：让 AI 产出「变体 + 取舍理由」，人做决策与收敛；不让 AI 直接定稿视觉细节，更不让它在没有 token 约束的情况下自由发挥整页视觉——产出的裸色值与散装间距无法维护。AI 生成的代码必须引用现有组件与 token；出现裸色值即返工。

## 什么情况下不该这么做

- 单人项目不要为「显得专业」引入完整 Figma 流程；Variables 对齐 token 只在双端都要改主题时才值得。
- 不把 Figma 自动生成的代码直接粘进仓库——要经过组件化与 token 化改造（判断）。
- 画布原型不要从零发明交互词汇——先用成熟 SDK 或对照成熟产品。

## 常见错误与反例

- **错误**：设计稿里的色值和代码 token 各改各的——为什么错：三个月后没人知道哪个是准的，暗色主题必现两边不一致——**正确**：映射表 + 单向改名规则（代码端改名时同步设计端），同步走三档机制之一（见映射表一节）。
- **错误**：把设计稿截图直接丢给 AI「还原这个页面」——为什么错：截图没有 token 锚点，AI 会幻觉出成套裸色值与间距，还原得越像越难维护——**正确**：截图 + token JSON + 组件对应说明三件套一起给，并声明数值来源。
- **错误**：Penpot/Figma 里维护一套「设计专用色值」——为什么错：第二事实源，与 primitive 层竞争权威——**正确**：设计端只引用与代码同名的变量/token，设计稿里不出现独立色板。
- **错误**：MCP 连上就整文件批量出码——为什么错：大 frame 出码质量差且触发速率限制 [3]——**正确**：按区块选中小 frame，逐块出码、逐块对照组件库验收。

## 来源

- [1] https://help.figma.com/hc/en-us/articles/15339657135383-Guide-to-variables-in-Figma —— [doc] Figma 官方变量指南：collection / mode、REST 与插件 API、GitHub 同步示例、发布到 team library 需 Professional 及以上计划。
- [2] https://www.figma.com/dev-mode/ —— [doc] Figma Dev Mode 产品页：检查、Compare changes、Focus view、Code Connect。
- [3] https://developers.figma.com/docs/figma-mcp-server/ —— [doc] Figma MCP Server 官方文档：远程与桌面两种接入及席位要求、读写能力、文件结构与 frame 大小建议、速率限制、Code Connect。
- [4] https://penpot.app/ —— [doc] Penpot 官方站点：开源设计平台、原生 design tokens、开放 MCP、自托管。
- [5] https://tldraw.dev/ —— [doc] tldraw（source-available 的 React 无限画布 SDK）官方文档：画布交互概念模型。
- [6] https://www.data-to-viz.com/ —— [doc] From Data to Viz：按数据形态组织的图表选型决策树与常见错误清单。
- [7] https://help.penpot.app/user-guide/design-systems/design-tokens/ —— [doc] Penpot Design Tokens 用户指南：DTCG 草案格式遵循、JSON/目录/ZIP 导入导出、sets 与 themes（Mode: Light/Dark）、别名与算式、library 共享、插件 API 尚未开放。
- [8] https://docs.tokens.studio/ —— [doc] Tokens Studio for Figma 文档：DTCG 与 legacy 格式、GitHub/GitLab/Bitbucket/Azure DevOps 等同步存储、themes（Pro）、导出为 Figma 变量/样式。
- [9] https://www.designtokens.org/TR/drafts/format/ —— [doc] W3C Design Tokens Community Group 格式草案：`$value`/`$type` 保留属性、别名引用、草案「勿直接实现」警告。
- [10] https://styledictionary.com/ —— [doc] Style Dictionary 官方站点：单一 token 源导出多平台产物、向前兼容 DTCG、DTCG→CSS 实时演示。
- [11] https://www.data-to-viz.com/caveats.html —— [doc] From Data to Viz Caveats 页：截断 Y 轴、彩虹色盘、overplotting 等图表常见错误。
