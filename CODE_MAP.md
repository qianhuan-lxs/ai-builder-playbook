# 查找表

「我要解决什么问题 → 读哪个文件」。人和 Agent 共用。技能可能被单独安装，所以这里的路径都从仓库根目录写起；想看每个技能内部的分支逻辑，读它的 `SKILL.md`。

十个技能分三层。**工作方法**是做事的顺序：AI coding 驾驭（验证地基、交付工作流、严谨模式与设计原则、代码瘦身）、项目拆解与调研。**领域手册**按方向讲取舍与规范：界面设计、React 前端、后端工程、设计模式（从真实项目提取的落地方案库）、数据与实验、架构与部署。**知识库**按问题查：行业数据建模库回答「表怎么建」，经典技术方案库回答「方案怎么选、怎么落地」。最后一节是仓库自己的文件和维护脚本。

两张卡片表（方案库、设计模式库）由脚本从卡片头部生成，卡片增删或状态变化后运行 `scripts/build-codemap-tables.mjs`。

## 工作方法

### AI coding 驾驭

技能入口是 `skills/playbook-ai-coding/SKILL.md`，先按任务有多重选走法。四部分叠在一起，上面的站在下面的上面。

#### 先看地基

| 我要解决 | 读 |
| --- | --- |
| 接到一个任务，不知道该走轻流程还是严谨模式 | `skills/playbook-ai-coding/SKILL.md` |
| 仓库没有能一键跑通的 lint、测试或 CI，AI 说「做完了」你没法核对；要给仓库配静态检查、单元测试或 CI | `skills/playbook-ai-coding/SKILL.md` 的「地基」一节 |
| 让 AI 给代码补测试；检查 AI 写的测试是不是怎么改都能通过；测试里该断言什么、期望值怎么来 | `skills/playbook-ai-coding/references/foundation/unit-testing.md` |

#### 交付工作流

| 我要解决 | 读 |
| --- | --- |
| 给仓库写或重写 `AGENTS.md` | `skills/playbook-ai-coding/references/workflow/agents-md-guide.md`，模板 `skills/playbook-ai-coding/assets/AGENTS.template.md` |
| 术语表 | `skills/playbook-ai-coding/assets/CONTEXT.template.md` |
| 项目记忆分层、代码地图、查文档新鲜度 | `skills/playbook-ai-coding/references/workflow/project-memory-and-code-map.md`，模板 `skills/playbook-ai-coding/assets/CODE_MAP.template.md` |
| 动手前写规格；判断该不该上重流程 | `skills/playbook-ai-coding/references/workflow/spec-driven-development.md` |
| 学 OpenSpec 的增量规格、校验、命令与自定义 schema；设计自己的规格工作流 | `skills/playbook-ai-coding/references/workflow/openspec-patterns.md` |
| 上下文不够用；设计技能与参考文件的分层 | `skills/playbook-ai-coding/references/workflow/context-engineering.md` |
| 写可判定的验收、Bug 排查流程、推送前验证 | `skills/playbook-ai-coding/references/workflow/verification-discipline.md` |
| 评估 AI 的产出，决定要不要做 evals | `skills/playbook-ai-coding/references/workflow/evals.md` |
| 评审 AI 生成的代码，把评审规则变成 linter | `skills/playbook-ai-coding/references/workflow/reviewing-ai-code.md` |
| 迭代中重构、清理重复与死代码、还债时机 | `skills/playbook-ai-coding/references/workflow/refactoring-and-anti-bloat.md` |
| 哪些改动必须同步哪些文档；防死链 | `skills/playbook-ai-coding/references/workflow/docs-maintenance.md` |
| 记一次架构决策 | `skills/playbook-ai-coding/assets/ADR.template.md` |
| 找 AI coding 的一手资料 | `skills/playbook-ai-coding/references/workflow/ai-coding-sources.md` |
| 想参照一个把契约、决策笔记和仓库内技能做到工业强度的真实仓库 | `skills/playbook-ai-coding/references/workflow/agent-notes-and-skills.md` |
| 想总览 `pstack`（Lauren Tan）的方法论，评估哪些零件值得搬进自己的工作流 | `skills/playbook-ai-coding/references/workflow/pstack-methodology.md` |

#### 严谨模式

任务做错的代价高时，按任务类型选一套剧本，从头做到有证据。入口是 `skills/playbook-ai-coding/SKILL.md` 的「严谨模式」一节。

| 我要解决 | 读 |
| --- | --- |
| 修难复现的 bug、做新功能、重构、性能问题、只读调查、开 PR、过夜自治：每一类具体怎么做 | `skills/playbook-ai-coding/references/rigor/playbooks.md` |
| 剧本某一步要求先读某条原则；两条原则打架时听谁的；想给一个具体动作找可点名的原则 | `skills/playbook-ai-coding/references/rigor/principles.md` |
| 只读地查清一个疑问：X 怎么工作、当初为什么这么建、这次改动波及什么 | `skills/playbook-ai-coding/references/rigor/investigation.md` |
| 设计跨模块的改动：把域模型与数据形状定深、在多个方案间取舍、把并发逻辑画成状态图找竞态 | `skills/playbook-ai-coding/references/rigor/design-and-state.md` |
| 该不该抽象、该不该引入一个模式或一层抽象：变化轴、四个问题、成本清单、否决清单、信号决策表 | `skills/playbook-ai-coding/references/rigor/design-principles.md` |
| 写可判定的完成判据、搭验证台架、核测量数字；给项目生成常驻的「验证技能 + 功能地图」 | `skills/playbook-ai-coding/references/rigor/verification.md` |
| 评审意见不可证伪；同一错误第二次出现怎么升级成机制；把模糊说法问成准确需求 | `skills/playbook-ai-coding/references/rigor/review-and-correction.md` |
| 过夜长跑、队列编排、接续会话、安全暂停；搭记忆循环 | `skills/playbook-ai-coding/references/rigor/memory-and-orchestration.md` |

#### 代码瘦身

度量、删除、守护，把 AI 堆出来的代码减回去。入口是 `skills/playbook-ai-coding/SKILL.md` 的「代码瘦身」一节。

| 我要解决 | 读 |
| --- | --- |
| 不确定是瘦身、重构还是过度设计；接手一个臃肿的仓库从哪一步开始 | `skills/playbook-ai-coding/SKILL.md` 的「代码瘦身」一节 |
| 文件过长、函数过长、复杂度或重复率超标：先量现状，再定预算和 CI 棘轮 | `skills/playbook-ai-coding/references/slimming/measure-and-budgets.md` |
| 已定位到症状（死代码、没人用的配置项、透传层、依赖、AI 生成的冗余），要具体手法 | `skills/playbook-ai-coding/references/slimming/slimming-playbook.md` |
| 清理跨多个模块或多个 PR：划范围、切批次、与功能并行、看趋势 | `skills/playbook-ai-coding/references/slimming/large-scale-cleanup.md` |
| 设计太重、过度抽象：识别信号、在什么规模停止抽象、评审时判断必要复杂度还是臆想复杂度 | `skills/playbook-ai-coding/references/slimming/over-engineering.md` |
| 学提交纪律：拆提交的粒度、净删除提交、测试与文档怎么随行 | `skills/playbook-ai-coding/references/slimming/commit-discipline.md` |
| 给仓库配守护钩子；按流程找「可以删掉的维护义务」 | `skills/playbook-ai-coding/references/slimming/guards-and-simplification.md` |

### 项目拆解与调研

技能入口是 `skills/playbook-project-research/SKILL.md`。

| 我要解决 | 读 |
| --- | --- |
| 接手一个陌生仓库，要快速摸清 | `skills/playbook-project-research/references/teardown-method.md` |
| 从一个开源项目里提取数据建模 | 同上，第 7 节 |
| 做竞品或技术方案对比 | `skills/playbook-project-research/references/competitor-research.md` |
| 写调研报告或拆解报告 | `skills/playbook-project-research/assets/research-report.template.md` |
| 把 GitHub 仓库拉成只读快照 | `skills/playbook-project-research/scripts/fetch-snapshot.sh` |
| 导出一个仓库的提交历史，分析它的提交纪律 | `skills/playbook-project-research/scripts/export-commits.sh` |
| 核对拆解文档或卡片里的 `路径:行号` 是否指向真实存在的行 | `skills/playbook-project-research/scripts/audit-citations.mjs` |

## 领域手册

### 设计与界面

技能入口是 `skills/playbook-uiux-design/SKILL.md`。

| 我要解决 | 读 |
| --- | --- |
| 从零定一套配色和设计 token（三层怎么分、暗色模式怎么定） | `skills/playbook-uiux-design/references/color-and-tokens.md` |
| 定字号、行高、间距、栅格与断点 | `skills/playbook-uiux-design/references/typography-layout-spacing.md` |
| 梳理用户动线：核心任务、页面清单、每页的状态 | `skills/playbook-uiux-design/references/user-flows.md` |
| 设计空态、加载、错误、表单校验、破坏性操作 | `skills/playbook-uiux-design/references/states-and-feedback.md` |
| 设计 AI 产品的交互：流式输出、不确定性、确认与撤销 | `skills/playbook-uiux-design/references/ai-product-ux.md` |
| 选设计系统，或弄清 Ant Design 值得借什么 | `skills/playbook-uiux-design/references/design-systems-catalog.md` |
| 用 Figma、Penpot，或打通设计稿到代码 | `skills/playbook-uiux-design/references/design-tools.md` |
| 找设计网站、配色工具、图标、字体、插图或参考书 | `skills/playbook-uiux-design/references/design-resources-index.md` |
| 画图前选图表类型；评审一张图的配色或坐标轴 | `skills/playbook-uiux-design/references/visualization/charts.md` |
| 搭仪表盘：指标卡、布局、时间范围、加载与失败 | `skills/playbook-uiux-design/references/visualization/dashboards.md` |
| 定成套配色：有哪几族方案、色阶怎么生成、怎么选、怎么验证对比度 | `skills/playbook-uiux-design/references/color-schemes-catalog.md` |
| 搭导航壳，或做命令面板、面包屑、标签页、树形导航 | `skills/playbook-uiux-design/references/cases/navigation.md` |
| 写表单：登录注册、多步、校验时机、自动保存、危险确认 | `skills/playbook-uiux-design/references/cases/forms.md` |
| 做列表或表格：筛选、排序、分页、批量操作、虚拟滚动 | `skills/playbook-uiux-design/references/cases/lists-tables.md` |
| 做选择与操作：多选、范围选择、快捷键、右键菜单、拖拽排序、确认与撤销分级 | `skills/playbook-uiux-design/references/cases/selection-actions.md` |
| 做加载、保存、失败后的恢复体验：保存状态、toast、骨架屏、断网重连、错误页 | `skills/playbook-uiux-design/references/cases/feedback-and-recovery.md` |
| 做编辑器或画布：工具栏、属性面板、缩放平移、对齐吸附、图层树、命令面板 | `skills/playbook-uiux-design/references/cases/editors-canvases.md` |
| 对照 ChatGPT、Claude、Cursor、Copilot 等 AI 产品的界面做法 | `skills/playbook-uiux-design/references/cases/ai-interfaces.md` |
| 上线前做一遍界面自查 | `skills/playbook-uiux-design/references/ui-review-checklist.md` |

### React 前端

技能入口是 `skills/playbook-frontend-react/SKILL.md`。

| 我要解决 | 读 |
| --- | --- |
| 接手或新建 React 项目：目录分层、依赖方向、路由与懒加载 | `skills/playbook-frontend-react/references/architecture-and-layering.md` |
| 决定一段状态放哪里；账号切换串数据；查询键怎么组织 | `skills/playbook-frontend-react/references/state-management.md` |
| 封装唯一的请求入口；HTTP 200 但业务失败；流式接口断线续传 | `skills/playbook-frontend-react/references/data-fetching-and-api.md` |
| 页面慢、卡：先测什么、再优化什么 | `skills/playbook-frontend-react/references/performance-method.md` |
| 需要浏览器渲染、事件循环、缓存、XSS / CSRF 的原理支撑判断 | `skills/playbook-frontend-react/references/browser-and-rendering.md` |
| 选构建工具、SSR 方案、状态库、微前端、monorepo、样式方案、测试工具 | `skills/playbook-frontend-react/references/engineering-landscape.md` |
| 定前端测试分层与交付前验证 | `skills/playbook-frontend-react/references/testing-and-verification.md` |
| 有 Java 背景，要补 React 与 TypeScript | `skills/playbook-frontend-react/references/react-learning-path.md` |
| 定组件 / 文件 / 函数 / hook 的行数与复杂度预算，或给前端仓库定 lint 基线 | `skills/playbook-frontend-react/references/coding-standards.md` |
| 用 Ant Design 写业务代码：主题、表单、表格、弹窗、样式覆盖、版本迁移 | `skills/playbook-frontend-react/references/antd-in-practice.md` |

### 后端工程

技能入口是 `skills/playbook-backend-engineering/SKILL.md`。这个技能只管流程；方案的细节在两个库里。

| 我要解决 | 读 |
| --- | --- |
| 接到一个后端任务，不知道该先决定什么 | `skills/playbook-backend-engineering/SKILL.md` |
| 模块怎么分层、依赖往哪指、统一响应与错误码怎么定 | `skills/playbook-backend-engineering/references/layering-and-api-contract.md` |
| 建表或改表前的检查清单 | `skills/playbook-backend-engineering/references/data-modeling-checklist.md` |
| 压测、容量、剖析、尾延迟 | `skills/playbook-backend-engineering/references/performance-engineering.md` |
| 有 Java 背景，要补 Go | `skills/playbook-backend-engineering/references/go-for-java-engineers.md` |
| 写或评审 Go 代码要写得地道；给仓库定 Go 的 lint 基线 | `skills/playbook-backend-engineering/references/go-coding-standards.md` |
| 建表时想看某个行业的成熟项目怎么建模 | `skills/playbook-data-modeling/SKILL.md`（行业数据建模库） |
| 缓存、分布式锁、限流、索引、事务与锁、大表、高可用，以及秒杀、Feed、SSO 这类经典方案怎么选、怎么做 | 下面的「经典技术方案库」 |

### 设计模式

技能入口是 `skills/playbook-design-patterns/SKILL.md`。每个模式族一篇卡片，内容从开源项目的生产代码里提取：什么时候用哪种变体、AI 最常写错的、落地时必须回答的问题（每个问题至少两个真实项目的选择）、原样摘录的骨架（带仓库路径、行号和 commit）。该不该抽象、该不该引入模式，先看上面「严谨模式」里的设计原则。

| 我要解决 | 读 |
| --- | --- |
| 拿不准手上的问题该走哪个模式族，或者想按 GoF 的名字找 | `skills/playbook-design-patterns/SKILL.md` |
| 还没成卡的主题：GoF 各模式在 Go、Java、TypeScript 里的形态对照（自写示例） | `skills/playbook-design-patterns/references/gof-across-go-java-ts.md` |
| 还没成卡的主题：worker pool、fan-in / fan-out、取消与超时、singleflight（自写示例） | `skills/playbook-design-patterns/references/concurrency-patterns.md` |
| 还没成卡的主题：分层、六边形、整洁架构、仓储、聚合、CQRS（自写示例） | `skills/playbook-design-patterns/references/enterprise-and-ddd-patterns.md` |

<!-- codemap:pattern-cards:start -->
<!-- 本块由 scripts/build-codemap-tables.mjs 生成，不要手改；卡片变了重新运行 -->

设计模式库的全部卡片。按卡片头部「何时读」一列查；该不该引入模式，先看上面「严谨模式」里的设计原则。

| 出现什么信号 | 状态 | 读 |
| --- | --- | --- |
| 要接第二家上游、第二个存储或消息实现；评审 AI 生成的适配器代码；排查「上游一改字段就炸」「超时被判成失败」类事故 | 定稿 | `skills/playbook-design-patterns/references/adapter-and-ports.md` |
| 给新仓库定 mapper/repository 骨架；评审 AI 生成的「每表一个仓储接口」和万能基类；列表查询堆进 service 要收口；准备 Repository、Unit of Work 类面试题 | 定稿 | `skills/playbook-design-patterns/references/data-access-repository.md` |
| 要加日志、计时、幂等、限流、鉴权这类横切逻辑；写 `http.RoundTripper` 包装、AOP 切面、Python 装饰器或动态代理；排查「切面没生效」「包装层数多了排不出错」「线程上下文串到下一个请求」 | 定稿 | `skills/playbook-design-patterns/references/decorator-interceptor-proxy.md` |
| 要加进程内事件、钩子分发、事件总线或按游标拉取的事件流；评审 AI 生成的 `@EventListener` / `@OnEvent` / 信号代码；排查「事务回滚了通知却发出去了」「一个监听器拖垮全部」 | 定稿 | `skills/playbook-design-patterns/references/events-and-observers.md` |
| 写下第一段 `go func`、`@Async` 或 `asyncio.create_task` 之前；评审 AI 生成的线程池与 worker 循环；排查 goroutine 泄漏、线程池打满、关闭丢任务 | 定稿 | `skills/playbook-design-patterns/references/in-process-concurrency.md` |
| 给仓库定包结构或做多模块拆分；评审「这层不该 import 那层」；发现模块互相 import、handler 里长出 SQL；准备架构边界类面试题 | 定稿 | `skills/playbook-design-patterns/references/layering-and-module-boundaries.md` |
| 给一组路由加横切能力；评审 AI 生成的中间件、过滤器、守卫代码；排查「守卫没拦住」「SSE 被缓冲」「异常被吞」 | 定稿 | `skills/playbook-design-patterns/references/pipeline-and-middleware.md` |
| 要接第二个实现；每个租户要一份带自己凭据的客户端实例；实现要交给第三方开发安装；评审 AI 生成的工厂和注册表代码 | 定稿 | `skills/playbook-design-patterns/references/registry-and-plugins.md` |
| 同一个「能不能 X」的判断写进了两处且开始互相矛盾；要接支付回调、审批、工单这类会重放的外部状态源；评审 AI 生成的 enum 加 if 校验代码 | 定稿 | `skills/playbook-design-patterns/references/state-machine.md` |
| 要加第二个渠道、算法或节点实现；评审 AI 生成的策略接口、switch 分发或查表分发；排查「实现加了却没被分发到」；准备策略与模板方法的落地类面试题 | 定稿 | `skills/playbook-design-patterns/references/strategy-and-dispatch.md` |
| 要写 AbstractXxx 基类或模块生命周期回调；给插件定启动停止顺序；评审 AI 生成的模板方法骨架 | 定稿 | `skills/playbook-design-patterns/references/template-method-and-hooks.md` |
<!-- codemap:pattern-cards:end -->

### 数据与实验

技能入口是 `skills/playbook-data-experiments/SKILL.md`。

| 我要解决 | 读 |
| --- | --- |
| 设计埋点：事件模型、全链路关联、上报传输、存储管道 | `skills/playbook-data-experiments/references/event-tracking-design.md` |
| 指标口径、维度建模 | `skills/playbook-data-experiments/references/metrics-and-data-modeling.md` |
| 做 AB 测试，或解读实验结果 | `skills/playbook-data-experiments/references/ab-testing.md` |
| 选型或自研实验平台 | `skills/playbook-data-experiments/references/experiment-platform.md` |

### 架构与部署

技能入口是 `skills/playbook-architecture-deploy/SKILL.md`。

| 我要解决 | 读 |
| --- | --- |
| 单体还是微服务、同步还是异步、自建还是采购 | `skills/playbook-architecture-deploy/references/architecture-tradeoffs.md` |
| SQLite、PostgreSQL、Redis、对象存储怎么选 | `skills/playbook-architecture-deploy/references/database-and-storage-selection.md` |
| 选部署形态、写反向代理、组织一族 Compose 文件 | `skills/playbook-architecture-deploy/references/deployment-options.md` |
| 发布流程、数据库迁移上线、回滚、备份恢复 | `skills/playbook-architecture-deploy/references/release-migrations-rollback.md` |
| 部署层的安全基线 | `skills/playbook-architecture-deploy/references/security-baseline.md` |

## 知识库

### 行业数据建模库

技能入口是 `skills/playbook-data-modeling/SKILL.md`，里面按建模问题、行业和下钻层次写了读法。

| 我要解决 | 读 |
| --- | --- |
| 设计某类业务的表，想先看成熟项目怎么建 | `skills/playbook-data-modeling/SKILL.md` 的卡片索引 |
| 同一类建模问题（多租户、乐观锁、账本、历史版本、自定义字段……）在不同行业怎么解 | `skills/playbook-data-modeling/references/patterns-across-projects.md` |
| 要往建模库里加一个项目，或修改卡片、全景、深读 | `skills/playbook-data-modeling/references/library-guide.md` |
| 想照着成熟项目设计一张表，要看它某张表的全部字段（列、类型、约束、索引） | `skills/playbook-data-modeling/references/detail/<项目>/schema/`：17 个项目都有，按子域分文件，从全景的分节进入 |
| 某个项目的基线升级后，重新提取它的表结构 | `skills/playbook-data-modeling/scripts/extract/` 下该项目的脚本；哪个项目用哪个脚本，见建模库指南的「重新提取表结构」 |

### 经典技术方案库

技能入口是 `skills/playbook-classic-solutions/SKILL.md`。每个专题一篇卡片，固定七段：先判断用不用与用哪种、AI 最常写错的、容易记错或过时的事实、落地骨架、怎么验证、线上事故速查、真实项目怎么做。卡片是给强模型看的引导，不是教程。

| 我要解决 | 读 |
| --- | --- |
| 一个 Redis 用法、一条 SQL 写法，或一个业务功能（秒杀、Feed、登录、多租户、计费）的经典方案 | 下面的卡片表；想按「解决什么问题」分三翼浏览，看入口的专题索引 |
| 想知道某个开源项目在这个专题下是怎么做的，位置在哪一行 | `skills/playbook-classic-solutions/references/real-world-index.md` |
| 要往库里加一篇卡片；想知道还有哪些专题没写、写一篇时去哪份资料里找、同类项目是怎么做的 | `skills/playbook-classic-solutions/references/library-guide.md` |

<!-- codemap:solutions-cards:start -->
<!-- 本块由 scripts/build-codemap-tables.mjs 生成，不要手改；卡片变了重新运行 -->

方案库的全部卡片。「状态」是定稿的可以直接照着做；草稿是从别处迁入的存量内容，还没按卡片模板补全。

| 我要解决 | 状态 | 读 |
| --- | --- | --- |
| 设计钱包、计费、订阅系统；评估 Kill Bill、Lago、OpenMeter 这类开源方案时 | 草稿 | `skills/playbook-classic-solutions/references/scenarios/billing-ledger.md` |
| 设计信息流、计数服务、IM 系统，或准备对应面试题时 | 草稿 | `skills/playbook-classic-solutions/references/scenarios/feed-and-im.md` |
| 新 SaaS 的存储选型、把单体改多租户、评审「要不要上 RLS/分库」；或回答「三种隔离模型怎么选」 | 草稿 | `skills/playbook-classic-solutions/references/scenarios/multi-tenant.md` |
| 需要一个模式的准确定义与适用边界；实现任务执行器、资金链路、事件回放、带外部副作用的调用这类跨实例流程时 | 草稿 | `skills/playbook-classic-solutions/references/scenarios/patterns-catalog.md` |
| 设计抢购、秒杀、限量发放；或回答「怎么防超卖」这类面试题 | 草稿 | `skills/playbook-classic-solutions/references/scenarios/seckill.md` |
| 设计登录/授权服务、给 SPA 或移动端接第三方登录、评审别人的 token 方案，或准备「JWT 与 session 怎么选」类面试题 | 草稿 | `skills/playbook-classic-solutions/references/scenarios/sso-oauth.md` |
| 为业务选后台任务队列；排查任务丢失、重复执行、堆积 | 草稿 | `skills/playbook-classic-solutions/references/scenarios/task-queue.md` |
| 设计订单履约等跨服务长流程；选工作流引擎；实现可靠事件发布 | 草稿 | `skills/playbook-classic-solutions/references/scenarios/workflow-saga-outbox.md` |
| 给读路径加缓存或评审 AI 生成的缓存代码、评估数据库能扛多少回源流量、排查「数据库周期性被打满」类故障，或准备缓存三件套的面试题 | 定稿 | `skills/playbook-classic-solutions/references/redis/cache-penetration-breakdown-avalanche.md` |
| 给定时任务、聚合点或扣减类临界区加跨进程互斥；评审 AI 生成的 Redis 锁代码；排查「锁没生效」事故；准备 Redlock、看门狗类面试题 | 定稿 | `skills/playbook-classic-solutions/references/redis/distributed-lock.md` |
| 设计积分榜、战力榜、热门榜；或准备「亿级排行榜怎么设计」这类面试题时 | 草稿 | `skills/playbook-classic-solutions/references/redis/leaderboard.md` |
| 做主键/发号器选型、给对外 API 设计 ID 与限流、评估限流库；或准备「Snowflake 时钟回拨」「令牌桶和漏桶区别」类面试题 | 草稿 | `skills/playbook-classic-solutions/references/redis/rate-limiting.md` |
| 慢查询治理、索引设计评审、写入抖动排查、分页与统计查询优化、主从读写分离选型，或 Redis 延迟毛刺排查 | 草稿 | `skills/playbook-classic-solutions/references/sql/db-performance-tuning.md` |
| 设计创建/扣减/回调类写接口；评审 AI 生成的 upsert SQL；排查「重复数据」「重复入账」事故；准备幂等键与 upsert 语义类面试题 | 定稿 | `skills/playbook-classic-solutions/references/sql/idempotent-writes-and-upsert.md` |
| 建表或评审 AI 生成的 DDL 与查询、给线上慢 SQL 补索引、清理无用与重复索引、准备索引相关的面试追问 | 定稿 | `skills/playbook-classic-solutions/references/sql/index-design.md` |
| 事务里有跨语句的「读改写」；写 `SELECT ... FOR UPDATE` 前要确认锁范围；线上出现 Lock wait timeout / Deadlock found / could not serialize access；评审 … | 定稿 | `skills/playbook-classic-solutions/references/sql/locks-and-deadlocks.md` |
| 写路径涉及资金、库存、状态迁移或幂等写入；排查死锁与锁等待；设计迁移账本 | 草稿 | `skills/playbook-classic-solutions/references/sql/write-path-correctness.md` |
| 想系统过一遍缓存与 Redis 的取舍和推理；想知道哪些流传很广的说法已经过时；准备面试时想把「为什么」讲清楚。要落地某一种做法、要看参考实现与真实项目证据，读本库里对应的专题卡片 | 定稿 | `skills/playbook-classic-solutions/references/digests/advanced-java-cache-and-redis.md` |
<!-- codemap:solutions-cards:end -->

## 仓库文件与维护脚本

| 我要解决 | 读 |
| --- | --- |
| 了解仓库定位、怎么安装技能、许可证的边界 | `README.md`、`LICENSE` |
| 往仓库里写内容：结构、写作规范、维护流程、验证纪律 | `AGENTS.md` |
| 看最近改了什么 | `CHANGELOG.md` |
| 改完文件后检查结构与引用（路径存在、新文件有入口、来源编号对得上）；核对外链 | `scripts/check-skills.mjs`，外链加 `--urls` |
| 改了方案库或设计模式库的卡片（增删、改头部、改状态）后，刷新查找表里的卡片表 | `scripts/build-codemap-tables.mjs` |
| 改了方案库卡片的头部或「真实项目怎么做」后，刷新入口的专题索引与按项目查的真实实现索引 | `scripts/build-solutions-index.mjs` |
| 改了建模库的卡片或细读后，刷新入口的卡片索引与跨项目对照 | `scripts/build-pattern-index.mjs` |
| 把本仓库的技能装进本机的 Agent 工具 | `scripts/link-skills.sh` |
| 持续集成跑了哪些检查 | `.github/workflows/check.yml` |
