# ai-builder-playbook

用 Agent Skills 格式写的个人工程手册：把设计、前端、服务端、架构与部署、数据与实验、设计模式、AI coding 驾驭、项目调研，以及行业数据建模和经典技术方案两个知识库，沉淀成可被 AI 按需加载的技能，同时是一份可读、可核对的知识库。

写给有后端经验、想用 AI coding 工具独立交付全栈产品的工程师。每个主题都先讲问题与取舍，再讲操作，并回答「什么情况下不该这么做」。

## 里面有什么

**十个技能，分三层**。每个技能是一个目录：`SKILL.md` 写工作流与路由，`references/` 里的参考文件按需加载。

**工作方法**：做事的顺序。

| 技能 | 解决什么问题 |
| --- | --- |
| [`playbook-ai-coding`](skills/playbook-ai-coding/SKILL.md) | 驾驭 AI coding，四部分叠在一起：验证地基（静态检查、CI、单元测试，Agent 能自主运行的前提）、交付工作流（仓库契约、项目记忆与代码地图、规格驱动、上下文工程、验证与 evals、代码评审、文档维护）、严谨模式（按任务类型选剧本）、代码瘦身（度量与预算、删除手法、大规模清理）；附 `pstack` 方法论的评估与 deepseek-harness 的真实参照 |
| [`playbook-project-research`](skills/playbook-project-research/SKILL.md) | 拆解陌生项目与做竞品调研的方法，附只读快照、提交历史导出、引用审计三个脚本和报告模板 |

**领域手册**：按方向讲取舍与规范。

| 技能 | 解决什么问题 |
| --- | --- |
| [`playbook-uiux-design`](skills/playbook-uiux-design/SKILL.md) | 没有设计师时做出合格界面：token 与配色、排版布局、用户动线、页面状态、AI 产品交互；通用组件与交互的案例集、数据可视化、配色方案库、设计网站索引、上线自查 |
| [`playbook-frontend-react`](skills/playbook-frontend-react/SKILL.md) | React + TypeScript 工程手册：分层、状态归属、请求封装、性能方法论、浏览器原理、工程化选型、编码规范与代码预算、Ant Design 实战、学习路线 |
| [`playbook-backend-engineering`](skills/playbook-backend-engineering/SKILL.md) | 后端流程主干：接到任务先定规模与一致性要求，再定分层与 API 合同、按清单建表、定性能指标；Java 工程师转 Go 的学习路线、概念对照与编码规范 |
| [`playbook-design-patterns`](skills/playbook-design-patterns/SKILL.md) | 模式的取舍：何时用、何时别用，以及在 Go、Java、TypeScript 里的惯用形态 |
| [`playbook-data-experiments`](skills/playbook-data-experiments/SKILL.md) | 埋点体系、指标建模、AB 测试、实验平台 |
| [`playbook-architecture-deploy`](skills/playbook-architecture-deploy/SKILL.md) | 架构取舍、数据库选型、部署形态、发布迁移与回滚、安全基线 |

**知识库**：按问题查。

| 技能 | 解决什么问题 |
| --- | --- |
| [`playbook-data-modeling`](skills/playbook-data-modeling/SKILL.md) | 行业数据建模库，回答「表怎么建」：17 个开源项目的数据表建模拆解，分卡片、领域对象全景、子域深读三层，另有跨项目对照 |
| [`playbook-classic-solutions`](skills/playbook-classic-solutions/SKILL.md) | 经典技术方案库，回答「方案怎么选、怎么落地」：Redis 经典业务场景、高并发高可用 SQL、业务与技术场景（秒杀、Feed 与 IM、任务队列、Saga 与 Outbox、计费账本、SSO、多租户……），另有 advanced-java 的精编 |

**行业数据建模库**。17 个开源项目，覆盖电商、支付、计费、短链、统计分析、即时通讯、客服、AI 平台、AI 网关、AI 创作工作台、项目管理、库存与制造、内容平台、相册、游戏、医疗共 16 个行业。分四层读：

- **卡片**：这个行业的建模难题、骨干实体关系、12–18 张骨干表的逐列解读、性能与数据库优化、可迁移的模式，每条带行号证据。
- **领域对象全景**：每个项目自己建的全部业务表，按子域分组，一表一行；17 个项目合计约 1500 张表。
- **表结构**：每个子域每张表的原始字段定义——列、类型、约束、索引，逐列照录，由脚本从源码提取，不概括。17 个项目都有这一层，合计 173 个子域文件、1499 张表、16682 列。
- **子域深读**：表多的项目按核心子域各写一篇，讲清约束、状态机由哪段代码保证、典型查询靠哪些索引、什么情况下不该照搬。

[跨项目对照](skills/playbook-data-modeling/references/patterns-across-projects.md) 把同一类建模问题（多租户、乐观锁、账本、历史版本……）在不同行业的解法并排放。

**经典技术方案库**。分三翼：以业务问题出发的**场景**（秒杀、Feed 与 IM、任务队列、Saga 与 Outbox、计费、SSO、多租户），以 Redis 为工具的**Redis 经典场景**（缓存读写策略、穿透击穿雪崩、与数据库的一致性、分布式锁、限流、延迟队列、排行榜等），以关系库为工具的**高并发高可用 SQL**（索引设计、执行计划、事务隔离、锁与死锁、大表与分库分表、主从与读写分离、高可用等）。一个问题一篇卡片，每篇固定八段：先判断规模、方案对比、原理、参考实现、真实项目怎么做、常见坑（含 AI 最常写错的）、怎么验证、什么时候不该这么做。「真实项目怎么做」给出开源实现的 `路径:行号` 与 commit，可以按项目查。这个库是新建的：已迁入的卡片有一部分还是草稿，入口索引的「状态」一栏会标出来；全部专题、排期、每篇该去哪份资料里找，见[方案库指南](skills/playbook-classic-solutions/references/library-guide.md)。

## 三条设计原则

1. **可追溯**。事实性论断用 `[n]` 指向来源，并标注类型：官方文档、论文、开源仓库、书、实验、案例。代码位置写成 `路径:行号` 并声明基于哪个 commit。没有来源的判断以「判断：」开头。
2. **按需加载**。技能入口只放工作流与路由，细节拆到参考文件。Agent 触发技能时先读入口，需要时才读其中某一篇。
3. **机器可检查**。结构、链接、引用编号由脚本检查；建模库与方案库的索引由脚本生成，不手改；`路径:行号` 可以对着源码快照逐条审计。

## 怎么用

**人读**：从 [CODE_MAP.md](CODE_MAP.md) 开始，它是「我要解决什么问题 → 读哪个文件」的查找表。

**给 Agent 用**：本仓库遵循 [Agent Skills 规范](https://agentskills.io/specification)。

- 在本仓库里工作时，技能位于 `skills/` 下。运行 `./scripts/link-skills.sh` 可以把它们链接到 `~/.agents/skills/`，在其他项目里也能用；加 `--copy` 则复制实体目录。
- 技能可以单独安装。AI coding 驾驭的四个部分在同一个技能里，装它一个就够。后端工程、架构与部署、设计模式、项目拆解的参考文件会引用两个库（行业数据建模库、经典技术方案库）里的文件；希望交叉链接可用，就把相关的库一起安装。
- ZCode 从用户目录的 `~/.agents/skills/` 和项目里的 `.agents/skills/` 发现技能。
- 说明：软链接这种方式没有在本机验证过（本机已安装的技能都是实体目录）。如果发现不了，用 `--copy`。

## 维护

- 约定见 [AGENTS.md](AGENTS.md)，变更记录见 [CHANGELOG.md](CHANGELOG.md)。
- `node scripts/check-skills.mjs` 检查结构、链接与引用；加 `--urls` 检查外链。
- `node scripts/build-pattern-index.mjs` 重建建模库索引，`node scripts/build-solutions-index.mjs` 重建方案库索引。
- 改了卡片或深读里的 `路径:行号` 后，用 `skills/playbook-project-research/scripts/audit-citations.mjs` 对着本地快照核对（用法见脚本头部）。
- 持续集成在每次推送时运行以上检查，并额外检查外链（本机网络不稳定时核不了的站点由它兜底，外链失败不阻断合并）。

## 已知的薄弱处

首版如实记录：

- 一部分来源因为网络原因没能核实。它们都列在各文件的「未核实」「待核实」小节里，没有写成事实。
- 参考文件里的建表语句和代码片段是说明性示例，没有在真实数据库或项目上运行验证。方案库的参考实现同理：Redis 命令与 SQL 没有在真实实例上跑过的，卡片里标「未实跑」。
- 经典技术方案库是新建的，多数专题还没写，已迁入的卡片一部分还是草稿。排期与已知缺口见方案库指南的「覆盖范围」。
- 界面案例里不少模式的「证据与研究」一栏写的是「未读到」：真实产品的交互设计很少有公开的可用性研究，多数只能以官方规范为依据。预算表和阈值里没有出处的数字都标为判断。
- 行业数据建模库只拆了 17 个项目。逐列解读只覆盖每个项目的骨干表，其余的表只在全景里各占一行；逐表列出全部字段的「表结构」17 个项目都有。表数量都是对着源码静态清点的，没有在真实安装的数据库上核对。`路径:行号` 已逐条对着源码快照核过文件存在与行号范围；被引用的行是否支撑正文论断只做了抽查。尚未拆解但值得排期的名单见建模库指南（`skills/playbook-data-modeling/references/library-guide.md`）的「覆盖范围」。
- `pstack` 与 deepseek-harness 都基于固定的 commit，它们迭代很快，上游变了要重新核对。AI coding 驾驭里严谨模式的剧本与原则是对第三方技能库的改写，其中的工具名与模型名只是快照里的默认值。围绕这些项目流传的效率数字没有一手来源，没有写进本仓库。

## 许可证

本仓库是一份个人学习手册，自用、不商用。

原创内容以 [MIT 许可证](LICENSE) 发布：可以自由使用、修改和分发，保留版权声明与许可声明即可。

方案库的卡片与精编整理自公开资料，做法是拿来主义，来源分两类：

- **带开源或知识共享许可证的资料**（如 advanced-java、JavaGuide、system-design-primer、Redis 与微软的官方技能、各类开源实现）：整段取用或改写，文件头或「来源」注明出处。取用知识共享许可证资料的文件沿用对方的许可证，例如整理自 CC BY-SA 4.0 资料的精编按 CC BY-SA 4.0 共享。各处的来源与许可证见[方案库指南](skills/playbook-classic-solutions/references/library-guide.md)。
- **没有许可证的资料，以及付费专栏、书籍**：只用自己的话概括并署名，不贴原文、图表或 PDF；引用专栏或书籍只写名称与作者，作为延伸阅读。

被拆解的第三方项目（`pstack`、OpenSpec、deepseek-harness，以及建模库里的 17 个开源项目）版权归各自的作者，按各自的许可证使用。本仓库用自己的话描述它们，短句引用都注明了出处。
