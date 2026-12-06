# 设计资源索引：按场景找设计网站与可直接使用的资源

> **解决什么问题**：没有设计师时，不知道「这类问题全网有哪些网站可去、哪些能直接拿来用」。本文件是按场景分类的资源索引，每条回答四件事：有哪些、什么时候去、要不要钱、许可证是什么。
> **何时读**：动手做某个页面或功能，需要案例参照、现成字体/图标/插画、配色工具或权威指南时；按「我现在要做什么」表检索对应分类，不必通读。

本文件是索引，方法与选型结论在相邻文件里：设计系统选型见 `references/design-systems-catalog.md`，配色与 token 见 `references/color-and-tokens.md`，排版与间距见 `references/typography-layout-spacing.md`，设计与原型工具的用法见 `references/design-tools.md`，反馈与动效规则见 `references/states-and-feedback.md`，用户动线方法见 `references/user-flows.md`，AI 交互模式见 `references/ai-product-ux.md`。图表与仪表盘另有专题文件，本索引只收给图表配色、出图的资源。

所有正式表格里的站点都在核对时实际打开过首页，费用与许可证以核对时官网页面（或官方仓库 LICENSE）为准；只作参考的站点标注「仅作参考，不复制其截图与设计稿」。本机打不开的站点一律放进文末「未核实」，不在正式表格出现。

## 我现在要做什么 → 去哪里

| 我要做的事 | 去哪里 |
| --- | --- |
| 做登录/注册/订阅/设置页，想看同类产品的真实界面与流程 | 1 类：Mobbin、Page Flows |
| 做 SaaS 后台或产品官网/落地页，按页面与行业找参照 | 1 类：Nicelydone、Land-book |
| 选设计系统基线、决定要不要自建体系 | 2 类开头指到 `references/design-systems-catalog.md`；国内备选看 3 类 |
| 写 tabs/dialog/combobox 等交互组件，键盘行为拿不准 | 4 类：WAI-ARIA APG |
| 优化注册/结账转化，想知道改法有没有实验证据 | 4 类：GoodUI、Baymard |
| 想要某条实践的研究依据或心理学解释 | 5 类：NN/g、Laws of UX |
| 给界面配色、定暗色模式 | 6 类：Realtime Colors、Coolors；方法见 `references/color-and-tokens.md` |
| 挑可免费商用的中文字体 | 7 类：猫啃网、MiSans、阿里巴巴普惠体、Noto Sans SC |
| 选一套图标放进 React 项目；空态配插画 | 8 类：Lucide、Iconify；unDraw、Open Peeps |
| 压缩图片、做产品截图 mockup、画草图 | 9 类：Squoosh、shots.so、Excalidraw |
| 检查对比度、色盲可用性、自动扫无障碍问题 | 10 类：WebAIM、WhoCanUse、axe |
| 选过渡曲线、找 CSS 动画或 React 动画库 | 11 类：easings.net、Motion |
| 给统计图表和地图选色 | 12 类：ColorBrewer、Data Color Picker |
| 设计 AI 功能，找成体系的公开指南与现成组件 | 13 类：Microsoft HAX、Google PAIR、Ant Design X |
| 校准审美、找中文资源入口，或系统读书上课 | 14 类：Awwwards、Httpster、优设导航；15 类：Refactoring UI |

## 1. 界面与用户流程案例库

先模仿同类最成熟的产品再谈差异化——动线与页面五状态的推导方法见 `references/user-flows.md`。

| 名称 | 是什么 | 什么时候去 | 费用与使用限制 | 链接 |
| --- | --- | --- | --- | --- |
| Mobbin | 真实上线产品的界面截图与流程库（60 万+ 屏，覆盖移动/Web 应用与网站），可按 onboarding、paywall、设置等流程类型浏览 | 做登录、订阅、设置等页面，想看大量真实产品怎么排、流程怎么拆 | 免费账号访问受限；完整库需 Pro 付费（核对时页面未列具体价格） | [Mobbin](https://mobbin.com) |
| Page Flows | 真实产品的用户流程录屏，逐步标注关键交互，覆盖注册、结算、搜索、升级等 | 想看完整流程一步一步怎么走（录屏比截图直观） | 3 天试用；之后订阅付费 | [Page Flows](https://pageflows.com) |
| Nicelydone | SaaS 应用界面与组件模式库（20 万+ 屏），案例来自 Linear、Notion、Stripe 等产品 | 做 SaaS 工作台，想按空态、弹窗、账单等组件类型找参照 | 部分内容免费搜索浏览；完整访问付费 | [Nicelydone](https://nicelydone.club) |
| Land-book | 精选网页设计画廊（约 1 万条），可按行业、风格、颜色、平台筛选 | 做产品官网或营销页，按行业找落地页参照 | 免费档访问受限；Pro $6/月（核对时价格） | [Land-book](https://land-book.com) |

判断：查案例先限定「同类产品 + 同类页面」，不要全库漫游。案例截图只作参考，不复制其截图与设计稿。案例库展示的都是别人已上线的产品，落地时仍要回到自己的 token 与组件体系。

## 2. 设计系统（国际通用）

选型对照与「借哪套体系」的结论在 `references/design-systems-catalog.md`（Ant Design、Material、Apple HIG、Carbon、Fluent 等都在那里）；本表只收目录之外的补充参照。

| 名称 | 是什么 | 什么时候去 | 费用与使用限制 | 链接 |
| --- | --- | --- | --- | --- |
| GitHub Primer | GitHub 官方设计系统：Product UI / Brand UI 双线，含 Primitives tokens 与 Octicons 图标；React 实现 `@primer/react` | 想看大型开发者产品如何组织规范与 token | 文档免费；React 组件库 MIT | [Primer](https://primer.style) |
| GitLab Pajamas | GitLab 设计系统，Brand 与 Product 双板块，覆盖 tokens、组件、patterns、数据可视化与内容规范 | 后台密集表单与权限界面的参照 | 文档与站点开源免费（仓库见站内链接） | [Pajamas](https://design.gitlab.com) |
| US Web Design System | 美国联邦政府设计系统：40+ 组件、tokens、模式与整页模板，无障碍要求极严格 | 做表单类服务时，对照无障碍与「政府级保守」的默认值 | 免费开源（仓库 LICENSE 为自定义条款，使用前查看 uswds/uswds 仓库） | [USWDS](https://designsystem.digital.gov) |
| GOV.UK Design System | 英国政府设计系统：样式指南、可复用无障碍组件、按任务组织的模式（填地址、创建账户等） | 做「填地址、多步账户流程」这类常见任务模式时 | 内容 Open Government Licence v3.0；组件代码公开在 GitHub | [GOV.UK DS](https://design-system.service.gov.uk) |

判断：这些站点的作用是对照「规范的组织方式与无障碍口径」，不是引入第二套组件库。政府系（USWDS、GOV.UK）的 patterns 章节按任务组织，对工具型产品的复杂表单最有参考价值。

## 3. 设计系统（国内厂商）

本栈第一规范是 Ant Design（见 `references/design-systems-catalog.md`）；国内其他大厂体系用于对照中文界面密度、文案语气，或作为非 antd 项目（Vue、小程序）的备选实现。

| 名称 | 是什么 | 什么时候去 | 费用与使用限制 | 链接 |
| --- | --- | --- | --- | --- |
| Arco Design | 字节跳动企业级设计系统，React 版 60+ 组件全 TypeScript，含 Design Lab 主题工具 | 想对照字节的组件划分与中文企业级界面 | MIT | [Arco](https://arco.design) |
| TDesign | 腾讯开源企业级设计体系，覆盖 Vue2/Vue3、React、小程序、Flutter 等多技术栈 | 多端项目（含小程序）想用同一套体系 | MIT | [TDesign](https://tdesign.tencent.com) |
| Semi Design | 抖音前端与 UED 团队维护的 React 组件库与设计系统，3000+ design token，有 DSM 主题编辑器与主题商店 | 想看「token + 主题商店」这套玩法怎么落地 | MIT | [Semi](https://semi.design) |
| Element Plus | 饿了么 Vue 3 组件库（Vue 2 老项目用 Element UI），带设计指南与设计资源下载 | Vue 项目的成熟国内组件库选择 | MIT（页面标注） | [Element Plus](https://element-plus.org) |
| Vant | 有赞开源的移动端 Vue 组件库，80+ 组件，支持 Vue2/3 与暗色模式 | 移动 H5 页面组件 | MIT | [Vant](https://vant-ui.github.io/vant/) |

判断：同一项目不要并存两套组件体系；看国内系统主要是对照中文产品的信息密度与文案语气，不是换掉 antd。

## 4. 组件行为与交互模式参考

颜色角色、反馈时限、破坏性操作等硬规则在 `references/states-and-feedback.md`；本类收「组件该怎么表现」的一手参考。

| 名称 | 是什么 | 什么时候去 | 费用与使用限制 | 链接 |
| --- | --- | --- | --- | --- |
| WAI-ARIA Authoring Practices | W3C 官方组件模式指南：每类组件给角色/状态/属性、键盘交互与可运行示例 | 写 tabs、dialog、combobox、菜单等任何交互组件之前，先对标准答案 | 免费开放 | [ARIA APG](https://www.w3.org/WAI/ARIA/apg/) |
| The Component Gallery | 60 个组件 × 95 个设计系统的名称、别名与定义对照（如 Accordion = Collapse/Disclosure） | 团队对同一组件叫法不一致，或要定组件名与行为边界时 | 免费浏览 | [Component Gallery](https://component.gallery) |
| Open UI | W3C 社区组对浏览器内置控件的 anatomy 与行为研究（select、dialog、popover 等 30+ 项） | 深究某组件「原生行为长什么样」、要复刻原生语义时 | 免费开放 | [Open UI](https://open-ui.org) |
| GoodUI | 用 A/B 测试验证过的 UI 模式与真实实验案例（含样本量），可按注册、结账等场景筛 | 优化注册/结账等转化路径，想确认「这个改法有没有实验证据」 | 75 条基础思路免费；完整测试数据需会员 | [GoodUI](https://goodui.org) |
| Baymard Institute | 电商 UX 研究机构：700+ 条准则、18000+ 案例截图、330+ 电商站点基准 | 做电商或结账流程，对照系统性研究而不是凭感觉 | 450+ 文章免费；完整研究库付费 | [Baymard](https://baymard.com) |
| Checklist Design | 按网站/Web 应用/移动端/组件/流程组织的交付清单，覆盖 paywall、onboarding、billing 等 | 交付前确认「这类页面该有什么、别漏什么」 | 网页版免费（另有 Figma 插件与移动端） | [Checklist Design](https://www.checklist.design) |

判断：查这类参考的顺序是先 APG（行为正确），再 Component Gallery（命名一致），最后 GoodUI/Baymard（增长与转化证据）。GoodUI 与 Baymard 的结论多来自营销页和电商，套到工具型后台时要打折。

## 5. 可用性原则与研究机构

| 名称 | 是什么 | 什么时候去 | 费用与使用限制 | 链接 |
| --- | --- | --- | --- | --- |
| Nielsen Norman Group | UX 研究机构，发表大量带研究依据的免费文章（IA、表单、可用性测试方法等） | 想为某条设计决策找研究依据，或学可用性测试怎么做 | 文章免费；自学课程约 $199/门、会员 $249/年、认证另计（核对时价格） | [NN/g](https://www.nngroup.com) |
| Laws of UX | 约 30 条 UX 定律卡片（Fitts、Hick、Jakob、Miller 等），每条附解释与出处 | 评审争论时找心理学依据，或给团队讲「为什么这样设计」 | 免费浏览 | [Laws of UX](https://lawsofux.com) |
| Digital.gov「Usability」主题页 | 美国政府数字服务平台的可用性入门与测量方法（原 usability.gov 已并入） | 给团队扫盲可用性测试的基本方法与指标 | 免费（美国政府作品） | [Digital.gov Usability](https://digital.gov/topics/usability/) |

判断：定律卡片用于说服与自查，不能替代对自家用户的测试；引用研究机构结论时注意其样本多基于欧美用户与英文界面。

## 6. 配色工具与色板

三层 token、对比度硬指标与暗色模式的做法见 `references/color-and-tokens.md`；Radix Colors、Open Color、Tailwind 调色板的 primitive 选型对照也在该文件与本目录 `references/design-systems-catalog.md`。本表收工具与灵感色板。

| 名称 | 是什么 | 什么时候去 | 费用与使用限制 | 链接 |
| --- | --- | --- | --- | --- |
| Realtime Colors | 把颜色与字体套到模拟真实页面上预览，支持明暗切换，可导出 CSS/Tailwind | 配色敲定前看真实效果、快速试暗色组合 | 工具 100% 免费，站点 FAQ 声明生成的颜色可商用 | [Realtime Colors](https://www.realtimecolors.com) |
| Coolors | 快速配色生成器（空格出方案），1000 万+ 现成色板，可从图片取色、查无障碍 | 头脑风暴阶段快速出一组候选色板 | 免费为主；Pro 付费 | [Coolors](https://coolors.co) |
| Leonardo | Adobe 开源的对比度驱动色彩工具：按目标对比度生成色阶，支持暗色自适应与 CSS 变量/W3C token 导出 | 认真建 semantic 色阶、要求每档对比度可断言时 | 免费开源（GitHub adobe/leonardo） | [Leonardo](https://leonardocolor.io) |
| Adobe Color | Adobe 配色工具（现归入 Adobe Express）：色轮、图片取色、对比度检查 | 要从品牌图片提取色板或查色轮关系 | 免费使用，需 Adobe 账号；自动应用色板等高级功能需付费计划 | [Adobe Color](https://color.adobe.com) |
| Happy Hues | 17 套色板，页面本身即「每颗色用在哪」的真实示例（背景/标题/按钮），点击复制 hex | 会选色但不会用：哪个色做背景、哪个做按钮拿不准时 | 免费；商用授权未在页面声明，使用前以站点为准 | [Happy Hues](https://www.happyhues.co) |
| Color Hunt | 人工精选色板流，按颜色、主题（Pastel/Vintage/Neon 等）筛选 | 只想快速翻现成搭配找感觉 | 免费浏览；页面未附色板使用许可声明 | [Color Hunt](https://colorhunt.co) |
| 中国色 | 500+ 中国传统色百科：中文名、拼音、RGB/CMYK/HEX，数据基于 1957 年版色谱标准 | 给产品找有文化气质的点缀色、做中国风主题 | 核对时主要功能可直接使用；站点已叠加 AI 配色等公司化运营功能，未见付费墙 | [中国色](https://zhongguose.com) |

判断：工具生成的是候选，最终必须收敛进 primitive → semantic 两层，而不是每页临时挑色。从 Happy Hues、Color Hunt 抄来的现成色板，进项目前仍要过对比度断言。

## 7. 排版与字体

字号阶梯、行长、间距与中文排版规则见 `references/typography-layout-spacing.md`。本类每一条都写清许可证——字体是唯一会出法律问题的地方。

| 名称 | 是什么 | 什么时候去 | 费用与使用限制 | 链接 |
| --- | --- | --- | --- | --- |
| Google Fonts | 开源网页字体库，含 Noto Sans SC 等中文字族；官方仓库按 OFL/Apache 等开源许可分目录存放 | 找西文字体与开源中文字体的第一站 | 字体按各字族的开源许可发布（多为 OFL/Apache），以字体详情页标注为准 | [Google Fonts](https://fonts.google.com) |
| Fontsource | 2100+ 开源/可变字体的自托管分发：npm 包 + CSS + CDN，含 Noto Sans SC | 要把字体装进项目、不依赖第三方 CDN 时 | 字体沿用上游开源许可 | [Fontsource](https://fontsource.org) |
| Typewolf | 独立排版资源站：字体榜单、搭配建议、替代方案（「XX 的替代品」），标注真实网站在用什么字体 | 选标题/正文搭配，或想查某款字体的近似替代 | 浏览免费；另有付费课程产品（$399） | [Typewolf](https://www.typewolf.com) |
| 猫啃网 | 可免费商用中文字体目录（892 款），逐款标注授权类型（OFL/公众授权等），设有版权存疑栏目 | 找免费可商用中文字体，先看授权再下载 | 站内字体免费；逐款查看授权说明，存疑栏目谨慎使用 | [猫啃网](https://www.maoken.com) |
| 阿里巴巴普惠体 | 阿里官方字体家族，178 个语种，定位「全场景免费商用正文字体」 | 商用中文界面/正文需要一份无授权风险的黑体 | 官方开放商业授权给个人与商家 | [阿里巴巴普惠体](https://www.alibabafonts.com) |
| MiSans | 小米主导的全球免费商用字体（联合蒙纳、汉仪），10 万+ 字形、20+ 书写系统 | 想要现代观感的界面黑体且免费商用 | 官方标注全球免费商用 | [MiSans](https://hyperos.mi.com/font/) |
| 得意黑 | 开源窄斜体中文黑体，覆盖 GB 2312 与通用规范汉字表共 8335 字 | 标题、海报等展示性中文场景（官方注明不适合正文与手机界面） | SIL OFL-1.1 | [得意黑](https://github.com/atelier-anchor/smiley-sans) |

判断：界面正文默认 Noto Sans SC / 系统字栈，展示场景再上个性字体；个性字体只加一个，层级靠字重和字号。任何中文字体上线前，逐款确认「免费商用」条款与授权主体。

## 8. 图标、插画与图形资源

可直接引入项目的资源必须核对许可证——本类每条都注明。

| 名称 | 是什么 | 什么时候去 | 费用与使用限制 | 链接 |
| --- | --- | --- | --- | --- |
| Lucide | 2181 个社区维护 SVG 图标，描边风格统一，tree-shakable，全框架包 | React 项目选默认图标库 | ISC | [Lucide](https://lucide.dev) |
| Tabler Icons | 6898 个开源 SVG 图标（24×24 网格、2px 描边，outline/filled 双风格） | Lucide 覆盖不到的图标在这里补 | MIT（官网付费的只是 PNG/webfont 打包等增值品） | [Tabler Icons](https://tabler.io/icons) |
| Phosphor Icons | 同一图标的多种字重（细/常规/粗/填充等） | 需要同形状不同字重的图标族 | MIT | [Phosphor Icons](https://phosphoricons.com) |
| Heroicons | Tailwind 团队的 316 个图标，outline/solid/mini/micro 四风格 | Tailwind 项目配套图标 | MIT | [Heroicons](https://heroicons.com) |
| Remix Icon | 开源中性风格图标库（GitHub 8000+ star） | 备选整套图标 | 自有许可（Remix Icon License v1.0，允许个人/商业/客户项目使用与修改；核对时已不再是 Apache 2.0，以仓库 LICENSE 为准） | [Remix Icon](https://remixicon.com) |
| Material Symbols | Google 可变图标：字重、填充、等级可通过可变字体轴调节 | 需要「一套图标调粗细」的系统性图标方案 | Apache-2.0 | [Material Symbols](https://fonts.google.com/icons) |
| Iconify | 30 万+ 开源图标聚合框架，统一 API 按需引入 | 跨多个图标集搜索、项目里要混用多个开源集时 | 框架开源（MIT/Apache）；每个图标集许可各自标注，逐集查看 | [Iconify](https://iconify.design) |
| unDraw | 开源 SVG 插画库，可实时改主色适配品牌色 | 空态、引导页要插画且要贴合品牌色 | 免费商用、无需署名 | [unDraw](https://undraw.co) |
| Open Peeps | 手绘人物插画库，部件化组合（发型/表情/姿势），58 万+ 种组合 | 角色化的空态插画、文档与用户故事配图 | CC0 | [Open Peeps](https://www.openpeeps.com) |
| SVG Repo | 50 万+ 开源许可 SVG 图标与插画聚合，可在线改色，标注每项许可 | 前面都找不到时的兜底搜索库 | 站内资源许可不一，逐个核对单项许可 | [SVG Repo](https://www.svgrepo.com) |

判断：一个项目定一个图标来源，避免混搭描边粗细。插画用于空态时压低视觉重量，别抢主操作的注意力。SVG Repo 的散装资源务必逐项核对许可再进仓库。

## 9. 设计与原型工具

Figma Variables / Dev Mode / MCP、Penpot 的深入用法，以及「要不要画稿」的判断，见 `references/design-tools.md`。本表只登记入口与费用。

| 名称 | 是什么 | 什么时候去 | 费用与使用限制 | 链接 |
| --- | --- | --- | --- | --- |
| Figma | 行业主流界面设计协作工具 | 有协作方要对稿，或要给 AI 编码代理喂精确设计上下文 | Starter 免费；Professional 全席位 $16/月（Dev 席 $12、Collab 席 $3）等，核对时价格 | [Figma](https://www.figma.com/pricing/) |
| Penpot | 开源设计平台（Kaleidos 维护），原生 design tokens、可自托管 | 预算敏感或要求私有部署 | 开源免费；云托管版以官网为准 | [Penpot](https://penpot.app) |
| Excalidraw | 手绘风虚拟白板 | 画流程、架构、交互草图给协作者看 | 开源免费（GitHub excalidraw/excalidraw，MIT）；托管协作版以官网为准 | [Excalidraw](https://excalidraw.com) |
| Photopea | 浏览器版图像编辑器，完整支持 PSD 打开与保存 | 收到 PSD 设计稿、装不起 Photoshop 时 | 免费（页面标注 premium features 免费，带广告；高级档以官网为准） | [Photopea](https://www.photopea.com) |
| Squoosh | 图片压缩工具，全部在本地处理、图片不上传 | 导出图片资源后压体积、对比压缩格式画质 | 免费开源（GoogleChromeLabs/squoosh） | [Squoosh](https://squoosh.app) |
| shots.so | 在线设备 mockup 生成器（iPhone、浏览器框架等） | 给交付说明、README 配好看的产品截图 | 核对时页面标注免费（结构化数据价格 0） | [shots.so](https://shots.so) |

判断：单人项目默认不画稿，token + 组件库 + 真实页面就是设计稿。需要时 Figma Starter 免费档足够，不要为「显得专业」买席位。图片资源交付前过一遍 Squoosh。

## 10. 无障碍

上线前逐条自查见 `references/ui-review-checklist.md`；对比度数字（WCAG/APCA）见 `references/color-and-tokens.md`。

| 名称 | 是什么 | 什么时候去 | 费用与使用限制 | 链接 |
| --- | --- | --- | --- | --- |
| WebAIM | 无障碍权威资源：对比度检查器、WCAG checklist、WAVE 页面检测工具、年度百万站点报告 | 查对比度、用 WAVE 扫页面、看无障碍现状数据 | 资源与工具免费；培训与评估服务付费 | [WebAIM](https://webaim.org) |
| MDN Accessibility | 无障碍系统教程与 ARIA 完整参考（含中文） | 系统学入门概念、查 aria-* 属性语义 | 免费（CC 许可开放内容） | [MDN Accessibility](https://developer.mozilla.org/en-US/docs/Web/Accessibility) |
| The A11Y Project | 社区维护的无障碍入门站：基于 WCAG 的清单、资源汇总 | 想要一份「人话版」无障碍检查单 | 免费浏览（站点代码 Apache-2.0） | [A11Y Project](https://www.a11yproject.com) |
| axe（Deque） | axe-core 开源规则引擎 + 免费 DevTools 浏览器扩展，可发现大量自动化可测问题 | 开发时在 DevTools 里自动扫无障碍问题 | 引擎与扩展免费；axe DevTools Pro 与企业平台付费 | [Deque axe](https://www.deque.com/axe/) |
| WhoCanUse | 对比度计算 + 九种色觉障碍与低视力模拟 + 受影响人口比例 | 判定「这组色对色盲用户可不可辨」 | 免费开源 | [WhoCanUse](https://www.whocanuse.com) |
| Inclusive Components | Heydon Pickering 的无障碍组件模式博客（tabs、tables、toggle 等 11 篇） | 写组件时想看无障碍实现思路与反模式 | 博客免费；成书版本付费 | [Inclusive Components](https://inclusive-components.design) |

判断：流程固定为 axe 自动扫 → WAVE 复核 → 关键路径手动键盘走查。对比度以 CI 断言为准，工具截图不作为发布依据。

## 11. 动效

反馈时限分级与「这个动效帮用户理解了什么」的判断标准见 `references/states-and-feedback.md`。

| 名称 | 是什么 | 什么时候去 | 费用与使用限制 | 链接 |
| --- | --- | --- | --- | --- |
| easings.net | 约 30 种缓动函数速查表，附 CSS/PostCSS/TypeScript 代码 | 选 transition 曲线时对照标准曲线 | 免费开源 | [easings.net](https://easings.net) |
| cubic-bezier.com | 贝塞尔曲线可视化调试器（Lea Verou 出品），可对比曲线、导出分享链接 | 微调自定义缓动曲线 | 免费 | [cubic-bezier](https://cubic-bezier.com) |
| Animista | CSS 动画试验场：调时长/缓动/延迟后只复制用得上的代码 | 找现成 CSS 关键帧动画并按需裁剪 | 免费商用（生成的 CSS 以 FreeBSD 许可发布） | [Animista](https://animista.net) |
| Motion | React/JavaScript 动画库（原 Framer Motion）：布局动画、手势、滚动联动 | React 项目做布局与滚动动画 | 核心库 MIT 开源；Motion+（组件与工具）付费 | [Motion](https://motion.dev) |
| LottieFiles | Lottie 动画的制作、托管与素材市场 | 要轻量矢量动画（配合 lottie-web 播放） | 基础功能免费；单个动画素材的许可逐个以素材页为准 | [LottieFiles](https://lottiefiles.com) |

判断：工具型产品默认少动效，入场/退场与状态过渡用统一缓动即可，不要每处自定曲线。从 LottieFiles 取素材必须逐个核对作者许可，市场素材不等于可商用。

## 12. 数据可视化

图表选型与仪表盘设计由本技能的图表专题文件覆盖；本表只收给图表配色与出图的资源。

| 名称 | 是什么 | 什么时候去 | 费用与使用限制 | 链接 |
| --- | --- | --- | --- | --- |
| ColorBrewer 2.0 | 地图/分类数据配色的权威工具：按 sequential/diverging/qualitative 与色盲安全、打印安全筛选，可导出 ASE/GIMP/JS/CSS | 给地图与分类图表选一组色盲安全的颜色 | 免费使用（版权 Penn State，源码开源在 GitHub axismaps/colorbrewer） | [ColorBrewer](https://colorbrewer2.org) |
| Data Visualization Color Picker | Learn UI Design 出品的图表配色生成器：多色系/单色阶/发散色阶三模式，可指定品牌色端点 | 给仪表盘生成一组和谐的系列色 | 工具免费（站点推广付费课程） | [Data Color Picker](https://www.learnui.design/tools/data-color-picker.html) |
| Datawrapper | 在线图表/地图/表格制作工具，默认配色考虑无障碍，可免注册试用 | 临时出图、给报告或文档嵌一张标准图表 | 免费档可用；团队协作与品牌定制付费 | [Datawrapper](https://www.datawrapper.de) |
| RAWGraphs | 开源数据可视化工具：近 30 种视觉模型（层级、流向、轨迹），数据只在浏览器本地处理，可导出矢量图 | 把表格数据快速变成层级图/流向图的探索 | 免费开源（rawgraphs-app 仓库为 Apache-2.0） | [RAWGraphs](https://rawgraphs.io) |

判断：先定图表类型再来配色，顺序不要反。同一仪表盘的系列色固定一组（可从 ColorBrewer qualitative 组抄），不要每张图临时选色。

## 13. AI 产品界面设计参考

流式输出、不确定性呈现、审批通道等落地模式见 `references/ai-product-ux.md`；本类收成体系的公开指南与本栈组件。

| 名称 | 是什么 | 什么时候去 | 费用与使用限制 | 链接 |
| --- | --- | --- | --- | --- |
| Microsoft HAX Toolkit | 微软人机交互指南（18 条 Guidelines）+ Design Patterns + Workbook + Playbook 四件套 | 设计评审时按指南逐条过 AI 行为，规划失败场景应对 | 免费开放 | [HAX Toolkit](https://www.microsoft.com/en-us/haxtoolkit/) |
| Google PAIR | Google People + AI Research：Guidebook、Explorables、工具与研究文章 | 想深入 AI 可解释性、人机协作的设计框架与研究 | 免费开放 | [Google PAIR](https://pair.withgoogle.com) |
| Ant Design X | 蚂蚁官方 AI 界面组件：聊天 UI、流式 Markdown 渲染、数据流 SDK | 本栈（React + antd）直接搭 AI 对话与生成界面 | MIT（`@ant-design/x`） | [Ant Design X](https://x.ant.design) |

判断：HAX 是评审框架，PAIR 是研究纵深，Ant Design X 是本栈实现，三者不互相替代。真实 AI 产品的界面案例可在 Mobbin 按 AI 类应用筛选（见第 1 类）。

## 14. 作品集、奖项与灵感站

仅作参考与审美校准，不复制其截图与设计稿。工具型产品的界面参照优先用第 1 类案例库，本类看的是视觉上限与风格多样性。

| 名称 | 是什么 | 什么时候去 | 费用与使用限制 | 链接 |
| --- | --- | --- | --- | --- |
| Awwwards | 网页设计评奖站（Site of the Day/月/年与提名流） | 校准视觉上限、看趋势 | 免费浏览；Pro 会员付费 | [Awwwards](https://www.awwwards.com) |
| Dribbble | 设计师作品展示社区，单张视觉稿为主 | 看 UI 视觉风格的多样性、找视觉方向 | 免费浏览；招聘服务与 Pro 付费 | [Dribbble](https://dribbble.com) |
| Behance | Adobe 旗下作品集平台，完整项目案例多 | 想看端到端设计过程而不只是单张图 | 免费浏览；Behance Pro 付费 | [Behance](https://www.behance.net) |
| siteInspire | 精选网页设计画廊（2400+ 案例按风格/类型/主题筛） | 找克制、排版驱动的网站参照 | 免费浏览；付费订阅内容另有标注 | [siteInspire](https://www.siteinspire.com) |
| Httpster | 排版/极简/粗野主义风格的精选站点（3100+） | 找「不像模板」的排版与布局灵感 | 免费浏览 | [Httpster](https://httpster.net) |
| Dark Mode Design | 暗色模式网站精选画廊 | 暗色主题发灰、没层次时找同类产品的暗色参照 | 免费浏览 | [Dark Mode Design](https://www.darkmodedesign.com) |
| Recent | 设计灵感站（godly.website 改版迁移而来），界面/品牌/动线案例流 | 高质量网站案例流式浏览 | 免费浏览（有赞助位） | [Recent](https://recent.design) |
| 优设 UISDC | 中文设计社区：文章、教程，子站 hao.uisdc.com 精选 520 个设计网站导航 | 中文教程、找中文设计资源入口 | 内容免费；付费课程另计 | [优设](https://www.uisdc.com) |

判断：灵感站是审美输入，不要把营销页的大留白直接搬进工具型后台；暗色层次问题优先回 `references/color-and-tokens.md` 用表面阶差解决，再看画廊找感觉。中文语境先逛优设导航，再补英文源。

## 15. 书与系统课程

只列书名、作者与定位，不搬运内容；延伸阅读请购原书或图书馆借阅。

| 名称 | 是什么 | 什么时候去 | 费用与使用限制 | 链接 |
| --- | --- | --- | --- | --- |
| Don't Make Me Think（Steve Krug） | 可用性入门第一书：可用性测试的常识与方法；作者官网提供样章与测试演示视频 | 建立「别让用户思考」的可用性常识 | 书付费；官网样章与视频免费 | [sensible.com](https://sensible.com) |
| The Design of Everyday Things（Don Norman） | 设计心理学经典：示能、映射、反馈等底层概念 | 建立设计思维底座，理解「为什么门会开错」 | 书付费；作者官网文章 CC BY-NC | [jnd.org](https://jnd.org) |
| Refactoring UI（Adam Wathan & Steve Schoger） | 给开发者的战术性 UI 书：层次、间距、颜色的具体操作，附组件灵感库/配色/图标包 | 读完就能改自己的页面，投入产出比最高 | 基础版 $99、完整包 $149（核对时价格，DRM-free） | [refactoringui.com](https://www.refactoringui.com) |
| Google UX Design 专业证书（Coursera） | 8 门课的系统课，教 Figma 与完整 UX 流程 | 想要体系化课程与作业练习 | 订阅 $49/月，7 天免费试用（核对时价格） | [Coursera](https://www.coursera.org/professional-certificates/google-ux-design) |
| Interaction Design Foundation | UX 会员制课程平台：44 门课 + 166 个大师课，带证书 | 按专题进修（有中文内容） | 会员制付费，价格以官网加入页为准 | [IxDF](https://ixdf.org) |
| NN/g 培训与认证 | 研究导向的直播/自学课程与 UX 认证体系 | 系统进阶并需要行业认证 | 课程与认证付费（见第 5 类核对时价格） | [NN/g](https://www.nngroup.com) |

判断：独行者优先 Refactoring UI 加 Krug 一本，两本覆盖日常八成问题。证书类课程对在职设计师求职价值更高，按需选，不要为「学完所有课」而学。

## 没有设计师时的最小组合

每类挑一个默认选择；其他条目在默认选择不满足时再换。

| 场景 | 默认选择 | 为什么是它 |
| --- | --- | --- |
| 查同类产品界面与流程 | Mobbin | 覆盖面最大，免费档够日常查询 |
| 交互组件行为 | WAI-ARIA APG | 唯一权威源，键盘交互直接对照 |
| 设计系统基线 | Ant Design 官方规范页 | 本栈第一规范，选型结论已在 `references/design-systems-catalog.md` |
| 配色与暗色预览 | Realtime Colors | 免费、所见即所得，生成颜色官方声明可商用 |
| 中文字体 | MiSans 或 Noto Sans SC | 官方免费商用，无授权风险 |
| 图标 | Lucide | ISC 许可，风格统一，React 包完善 |
| 空态插画 | unDraw | 免费商用免署名，可改主色适配品牌 |
| 无障碍检查 | WebAIM 对比度检查 + axe 扩展 | 免费组合覆盖人工与自动两条线 |
| 动效 | easings.net + Motion | 曲线速查免费；库 MIT，React 生态熟 |
| 图表配色 | ColorBrewer | 分类数据色盲安全的行业标准 |
| AI 指南 | Microsoft HAX Toolkit | 免费且成体系，可直接当评审清单 |
| 一本书 | Refactoring UI | 专为开发者写的战术书，见效最快 |

## 未核实

以下站点值得收录，但本机核对时未能打开或读取完整内容，不进正式表格：

- Salesforce Lightning Design System（lightningdesignsystem.com）：Salesforce 开源设计系统，对后台类产品有参考价值；本机两次连接被远端重置，未能打开核对费用与内容。
- patterns.dev：免费的在线前端/设计模式书（patterns.dev 与 www.patterns.dev 本机均无法解析连接）；未能核对现状。
- Refero（refero.design）：首页标题确认为 UI/UX 设计参考库，正文与定价未能在本机读取；补充核对后再入表。
- Material 3 Motion（m3.material.io/styles/motion）：动效规范章节（easing、时长、转场模式）；站点本体已在 `references/design-systems-catalog.md` 核实，本子页正文本机未渲染成功。

核对时确认已失效或易主、从正式表格剔除的站点：Screenlane（screenlane.com 已 301 到 Page Flows）、UX Archive（uxarchive.com 域名解析故障）、Khroma（khroma.xyz 域名在售）、Palettte App（palettte.app 301 到第三方工具页）、Godly（godly.website 301 到 Recent，已收录 Recent）。
