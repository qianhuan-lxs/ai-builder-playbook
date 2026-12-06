# 查找表

「我要解决什么问题 → 读哪个文件」。人和 Agent 共用。技能可能被单独安装，所以这里的路径都从仓库根目录写起；想看每个技能内部的分支逻辑，读它的 `SKILL.md`。

## 设计与界面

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

## 前端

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

## 后端

| 我要解决 | 读 |
| --- | --- |
| 模块怎么分层、依赖往哪指、统一响应与错误码怎么定 | `skills/playbook-backend-engineering/references/layering-and-api-contract.md` |
| 建表或改表前的检查清单 | `skills/playbook-backend-engineering/references/data-modeling-checklist.md` |
| 建表时想看某个行业的成熟项目怎么建模 | `skills/playbook-data-modeling/SKILL.md`（行业数据建模库） |
| 事务边界、行锁、乐观锁、死锁预防、迁移账本 | `skills/playbook-backend-engineering/references/transactions-and-locks.md` |
| 登录态、SSO、OAuth / OIDC，以及身份系统的表 | `skills/playbook-backend-engineering/references/classic-sso-oauth.md` |
| 多租户隔离与租户上下文 | `skills/playbook-backend-engineering/references/classic-multi-tenant.md` |
| 分布式锁选型、fencing、幂等键与去重表 | `skills/playbook-backend-engineering/references/classic-distributed-lock-and-idempotency.md` |
| 全局唯一 ID、限流算法与实现 | `skills/playbook-backend-engineering/references/classic-unique-id-and-rate-limiting.md` |
| 排行榜 | `skills/playbook-backend-engineering/references/classic-leaderboard.md` |
| 秒杀与库存扣减 | `skills/playbook-backend-engineering/references/classic-seckill.md` |
| Feed 流、计数、IM 消息 | `skills/playbook-backend-engineering/references/classic-feed-and-im.md` |
| 异步任务与延时任务：租约、重试、死信 | `skills/playbook-backend-engineering/references/classic-task-queue.md` |
| 长流程：Saga、事务性发件箱、工作流引擎 | `skills/playbook-backend-engineering/references/classic-workflow-saga-outbox.md` |
| 计费、钱包、账本 | `skills/playbook-backend-engineering/references/classic-billing-ledger.md` |
| 租约、冻结-结算、收件箱、准入限流等可迁移模式的目录 | `skills/playbook-backend-engineering/references/patterns-catalog.md` |
| 压测、容量、剖析、尾延迟 | `skills/playbook-backend-engineering/references/performance-engineering.md` |
| 慢查询、索引、锁等待、连接池 | `skills/playbook-backend-engineering/references/db-performance-tuning.md` |
| 有 Java 背景，要补 Go | `skills/playbook-backend-engineering/references/go-for-java-engineers.md` |
| 写或评审 Go 代码要写得地道；给仓库定 Go 的 lint 基线 | `skills/playbook-backend-engineering/references/go-coding-standards.md` |
| 系统补经典专题，或准备后端面试 | `skills/playbook-backend-engineering/references/classic-syllabus.md` |

## 设计模式

| 我要解决 | 读 |
| --- | --- |
| 该不该引入一个模式、一层抽象 | `skills/playbook-design-patterns/references/pattern-selection.md` |
| GoF 各模式在 Go、Java、TypeScript 里长什么样 | `skills/playbook-design-patterns/references/gof-across-go-java-ts.md` |
| worker pool、fan-in / fan-out、取消与超时、singleflight | `skills/playbook-design-patterns/references/concurrency-patterns.md` |
| 分层、六边形、整洁架构、仓储、聚合、CQRS | `skills/playbook-design-patterns/references/enterprise-and-ddd-patterns.md` |
| 具体的重构手法与小步提交 | `skills/playbook-design-patterns/references/refactoring-moves.md` |
| 设计太重、过度抽象，想减回来 | `skills/playbook-design-patterns/references/over-engineering-antidotes.md` |

## 数据与实验

| 我要解决 | 读 |
| --- | --- |
| 设计埋点：事件模型、全链路关联、上报传输、存储管道 | `skills/playbook-data-experiments/references/event-tracking-design.md` |
| 指标口径、维度建模 | `skills/playbook-data-experiments/references/metrics-and-data-modeling.md` |
| 做 AB 测试，或解读实验结果 | `skills/playbook-data-experiments/references/ab-testing.md` |
| 选型或自研实验平台 | `skills/playbook-data-experiments/references/experiment-platform.md` |

## 架构与部署

| 我要解决 | 读 |
| --- | --- |
| 单体还是微服务、同步还是异步、自建还是采购 | `skills/playbook-architecture-deploy/references/architecture-tradeoffs.md` |
| SQLite、PostgreSQL、Redis、对象存储怎么选 | `skills/playbook-architecture-deploy/references/database-and-storage-selection.md` |
| 选部署形态、写反向代理、组织一族 Compose 文件 | `skills/playbook-architecture-deploy/references/deployment-options.md` |
| 发布流程、数据库迁移上线、回滚、备份恢复 | `skills/playbook-architecture-deploy/references/release-migrations-rollback.md` |
| 部署层的安全基线 | `skills/playbook-architecture-deploy/references/security-baseline.md` |

## AI coding

| 我要解决 | 读 |
| --- | --- |
| 给仓库写或重写 `AGENTS.md` | `skills/playbook-ai-coding/references/agents-md-guide.md`，模板 `skills/playbook-ai-coding/assets/AGENTS.template.md` |
| 术语表 | `skills/playbook-ai-coding/assets/CONTEXT.template.md` |
| 项目记忆分层、代码地图、查文档新鲜度 | `skills/playbook-ai-coding/references/project-memory-and-code-map.md`，模板 `skills/playbook-ai-coding/assets/CODE_MAP.template.md` |
| 动手前写规格；判断该不该上重流程 | `skills/playbook-ai-coding/references/spec-driven-development.md` |
| 学 OpenSpec 的增量规格、校验、命令与自定义 schema；设计自己的规格工作流 | `skills/playbook-ai-coding/references/openspec-patterns.md` |
| 上下文不够用；设计技能与参考文件的分层 | `skills/playbook-ai-coding/references/context-engineering.md` |
| 写可判定的验收、Bug 排查流程、推送前验证 | `skills/playbook-ai-coding/references/verification-discipline.md` |
| 评估 AI 的产出，决定要不要做 evals | `skills/playbook-ai-coding/references/evals.md` |
| 评审 AI 生成的代码，把评审规则变成 linter | `skills/playbook-ai-coding/references/reviewing-ai-code.md` |
| 迭代中重构、清理重复与死代码、还债时机 | `skills/playbook-ai-coding/references/refactoring-and-anti-bloat.md` |
| 哪些改动必须同步哪些文档；防死链 | `skills/playbook-ai-coding/references/docs-maintenance.md` |
| 记一次架构决策 | `skills/playbook-ai-coding/assets/ADR.template.md` |
| 找 AI coding 的一手资料 | `skills/playbook-ai-coding/references/ai-coding-sources.md` |
| 想参照一个把契约、决策笔记和仓库内技能做到工业强度的真实仓库 | `skills/playbook-ai-coding/references/agent-notes-and-skills.md` |
| 想总览 `pstack`（Lauren Tan）的方法论，评估哪些零件值得搬进自己的工作流 | `skills/playbook-ai-coding/references/pstack-methodology.md` |

## 严谨模式

| 我要解决 | 读 |
| --- | --- |
| 接到一个要严谨做完的工程任务：选哪套剧本，通用骨架是什么 | `skills/playbook-rigor-mode/SKILL.md` |
| 修难复现的 bug、做新功能、重构、性能问题、只读调查、开 PR、过夜自治：每一类具体怎么做 | `skills/playbook-rigor-mode/references/playbooks.md` |
| 剧本某一步要求先读某条原则；两条原则打架时听谁的；想给一个具体动作找可点名的原则 | `skills/playbook-rigor-mode/references/principles.md` |
| 只读地查清一个疑问：X 怎么工作、当初为什么这么建、这次改动波及什么 | `skills/playbook-rigor-mode/references/investigation.md` |
| 写可判定的完成判据、搭验证台架、核测量数字；给项目生成常驻的「验证技能 + 功能地图」 | `skills/playbook-rigor-mode/references/verification.md` |
| 评审意见不可证伪；同一错误第二次出现怎么升级成机制；把模糊说法问成准确需求 | `skills/playbook-rigor-mode/references/review-and-correction.md` |
| 过夜长跑、队列编排、接续会话、安全暂停；搭记忆循环 | `skills/playbook-rigor-mode/references/memory-and-orchestration.md` |

## 代码瘦身与维护

| 我要解决 | 读 |
| --- | --- |
| 不确定是瘦身、重构还是过度设计；接手一个臃肿的仓库从哪一步开始 | `skills/playbook-code-slimming/SKILL.md` |
| 文件过长、函数过长、复杂度或重复率超标：先量现状，再定预算和 CI 棘轮 | `skills/playbook-code-slimming/references/measure-and-budgets.md` |
| 已定位到症状（死代码、没人用的配置项、透传层、依赖、AI 生成的冗余），要具体手法 | `skills/playbook-code-slimming/references/slimming-playbook.md` |
| 清理跨多个模块或多个 PR：划范围、切批次、与功能并行、看趋势 | `skills/playbook-code-slimming/references/large-scale-cleanup.md` |
| 学提交纪律：拆提交的粒度、净删除提交、测试与文档怎么随行 | `skills/playbook-code-slimming/references/commit-discipline.md` |
| 给仓库配守护钩子；按流程找「可以删掉的维护义务」 | `skills/playbook-code-slimming/references/guards-and-simplification.md` |

## 拆解与调研

| 我要解决 | 读 |
| --- | --- |
| 接手一个陌生仓库，要快速摸清 | `skills/playbook-project-research/references/teardown-method.md` |
| 从一个开源项目里提取数据建模 | 同上，第 7 节 |
| 做竞品或技术方案对比 | `skills/playbook-project-research/references/competitor-research.md` |
| 写调研报告或拆解报告 | `skills/playbook-project-research/assets/research-report.template.md` |
| 把 GitHub 仓库拉成只读快照 | `skills/playbook-project-research/scripts/fetch-snapshot.sh` |
| 导出一个仓库的提交历史，分析它的提交纪律 | `skills/playbook-project-research/scripts/export-commits.sh` |
| 核对拆解文档里的 `路径:行号` 是否指向真实存在的行 | `skills/playbook-project-research/scripts/audit-citations.mjs` |

## 行业数据建模库

技能入口是 `skills/playbook-data-modeling/SKILL.md`，里面按建模问题、行业和下钻层次写了读法。

| 我要解决 | 读 |
| --- | --- |
| 设计某类业务的表，想先看成熟项目怎么建 | `skills/playbook-data-modeling/SKILL.md` 的卡片索引 |
| 同一类建模问题（多租户、乐观锁、账本、历史版本、自定义字段……）在不同行业怎么解 | `skills/playbook-data-modeling/references/patterns-across-projects.md` |
| 要往建模库里加一个项目，或修改卡片、全景、深读 | `skills/playbook-data-modeling/references/library-guide.md` |
| 想照着成熟项目设计一张表，要看它某张表的全部字段（列、类型、约束、索引） | `skills/playbook-data-modeling/references/detail/ai-workbench-open-ai-canvas/schema/`：目前只有 open-ai-canvas，按子域分文件，从全景的分节进入 |
| open-ai-canvas 基线升级后，重新提取全部表的字段 | `skills/playbook-data-modeling/scripts/extract/open-ai-canvas.mjs` |
