# ai-builder-playbook

用 Agent Skills 格式写的个人工程手册：把设计、前端、服务端、数据与实验、设计模式、架构与部署、AI coding 驾驭、代码瘦身、严谨模式、项目调研、行业数据建模，沉淀成可被 AI 按需加载的技能，同时是一份可读、可核对的知识库。

写给有后端经验、想用 AI coding 工具独立交付全栈产品的工程师。每个主题都先讲问题与取舍，再讲操作，并回答「什么情况下不该这么做」。

## 里面有什么

**十一个技能**。每个技能是一个目录：`SKILL.md` 写工作流与路由，`references/` 里的参考文件按需加载。

| 技能 | 解决什么问题 |
| --- | --- |
| [`playbook-uiux-design`](skills/playbook-uiux-design/SKILL.md) | 没有设计师时做出合格界面：token 与配色、排版布局、用户动线、页面状态、AI 产品交互；通用组件与交互的案例集、数据可视化、配色方案库、设计网站索引、上线自查 |
| [`playbook-frontend-react`](skills/playbook-frontend-react/SKILL.md) | React + TypeScript 工程手册：分层、状态归属、请求封装、性能方法论、浏览器原理、工程化选型、编码规范与代码预算、Ant Design 实战、学习路线 |
| [`playbook-backend-engineering`](skills/playbook-backend-engineering/SKILL.md) | 后端手册：分层与 API 合同、建表清单、事务与锁、经典方案、Go 编码规范、性能与数据库调优、Go 学习路线、面试大纲 |
| [`playbook-design-patterns`](skills/playbook-design-patterns/SKILL.md) | 模式的取舍：何时用、何时别用，以及在 Go、Java、TypeScript 里的惯用形态 |
| [`playbook-data-experiments`](skills/playbook-data-experiments/SKILL.md) | 埋点体系、指标建模、AB 测试、实验平台 |
| [`playbook-architecture-deploy`](skills/playbook-architecture-deploy/SKILL.md) | 架构取舍、数据库选型、部署形态、发布迁移与回滚、安全基线 |
| [`playbook-ai-coding`](skills/playbook-ai-coding/SKILL.md) | 驾驭 AI coding：仓库契约、项目记忆与代码地图、规格驱动（含 OpenSpec 拆解与融合方案）、上下文工程、验证与 evals、代码评审、重构防腐、文档维护；附 `pstack` 方法论的评估与 deepseek-harness 的真实参照 |
| [`playbook-code-slimming`](skills/playbook-code-slimming/SKILL.md) | 给代码瘦身：度量与预算、删除与合并的手法（Go、TypeScript、Java）、大规模清理怎么组织、守住成果；从一个高水准仓库的提交历史与守护脚本学维护纪律 |
| [`playbook-rigor-mode`](skills/playbook-rigor-mode/SKILL.md) | 严谨模式：按任务类型选剧本，把一个工程任务从头做到有证据——修难复现的 bug、做新功能、重构、性能问题、只读调查、开 PR、过夜自治。方法提炼自公开技能库 `pstack` |
| [`playbook-project-research`](skills/playbook-project-research/SKILL.md) | 拆解陌生项目与做竞品调研的方法，附只读快照、提交历史导出、引用审计三个脚本和报告模板 |
| [`playbook-data-modeling`](skills/playbook-data-modeling/SKILL.md) | 行业数据建模库：17 个开源项目的数据表建模拆解，分卡片、领域对象全景、子域深读三层，另有跨项目对照 |

**行业数据建模库**是其中专门做数据建模的技能。17 个开源项目，覆盖电商、支付、计费、短链、统计分析、即时通讯、客服、AI 平台、AI 网关、AI 创作工作台、项目管理、库存与制造、内容平台、相册、游戏、医疗共 16 个行业。分四层读：

- **卡片**：这个行业的建模难题、骨干实体关系、12–18 张骨干表的逐列解读、性能与数据库优化、可迁移的模式，每条带行号证据。
- **领域对象全景**：每个项目自己建的全部业务表，按子域分组，一表一行；17 个项目合计约 1500 张表。
- **表结构**：每个子域每张表的原始字段定义——列、类型、约束、索引，逐列照录，由脚本从源码提取，不概括。17 个项目都有这一层，合计 173 个子域文件、1499 张表、16682 列。
- **子域深读**：表多的项目按核心子域各写一篇，讲清约束、状态机由哪段代码保证、典型查询靠哪些索引、什么情况下不该照搬。

[跨项目对照](skills/playbook-data-modeling/references/patterns-across-projects.md) 把同一类建模问题（多租户、乐观锁、账本、历史版本……）在不同行业的解法并排放。

## 三条设计原则

1. **可追溯**。事实性论断用 `[n]` 指向来源，并标注类型：官方文档、论文、开源仓库、书、实验、案例。代码位置写成 `路径:行号` 并声明基于哪个 commit。没有来源的判断以「判断：」开头。
2. **按需加载**。技能入口只放工作流与路由，细节拆到参考文件。Agent 触发技能时先读入口，需要时才读其中某一篇。
3. **机器可检查**。结构、链接、引用编号由脚本检查；建模库的索引由脚本生成，不手改；`路径:行号` 可以对着源码快照逐条审计。

## 怎么用

**人读**：从 [CODE_MAP.md](CODE_MAP.md) 开始，它是「我要解决什么问题 → 读哪个文件」的查找表。

**给 Agent 用**：本仓库遵循 [Agent Skills 规范](https://agentskills.io/specification)。

- 在本仓库里工作时，技能位于 `skills/` 下。运行 `./scripts/link-skills.sh` 可以把它们链接到 `~/.agents/skills/`，在其他项目里也能用；加 `--copy` 则复制实体目录。
- 技能可以单独安装。有两处联系较紧，希望交叉链接可用就和对方一起安装：AI coding、严谨模式、代码瘦身互相引用；后端工程、项目拆解的参考文件引用行业数据建模库的内容。
- ZCode 从用户目录的 `~/.agents/skills/` 和项目里的 `.agents/skills/` 发现技能。
- 说明：软链接这种方式没有在本机验证过（本机已安装的技能都是实体目录）。如果发现不了，用 `--copy`。

## 维护

- 约定见 [AGENTS.md](AGENTS.md)，变更记录见 [CHANGELOG.md](CHANGELOG.md)。
- `node scripts/check-skills.mjs` 检查结构、链接与引用；加 `--urls` 检查外链。
- `node scripts/build-pattern-index.mjs` 重建建模库索引。
- 改了卡片或深读里的 `路径:行号` 后，用 `skills/playbook-project-research/scripts/audit-citations.mjs` 对着本地快照核对（用法见脚本头部）。
- 持续集成在每次推送时运行以上检查，并额外检查外链（本机网络不稳定时核不了的站点由它兜底，外链失败不阻断合并）。

## 已知的薄弱处

首版如实记录：

- 一部分来源因为网络原因没能核实。它们都列在各文件的「未核实」「待核实」小节里，没有写成事实。
- 参考文件里的建表语句和代码片段是说明性示例，没有在真实数据库或项目上运行验证。
- 界面案例里不少模式的「证据与研究」一栏写的是「未读到」：真实产品的交互设计很少有公开的可用性研究，多数只能以官方规范为依据。预算表和阈值里没有出处的数字都标为判断。
- 行业数据建模库只拆了 17 个项目。逐列解读只覆盖每个项目的骨干表，其余的表只在全景里各占一行；逐表列出全部字段的「表结构」17 个项目都有。表数量都是对着源码静态清点的，没有在真实安装的数据库上核对。`路径:行号` 已逐条对着源码快照核过文件存在与行号范围；被引用的行是否支撑正文论断只做了抽查。尚未拆解但值得排期的名单见建模库指南（`skills/playbook-data-modeling/references/library-guide.md`）的「覆盖范围」。
- `pstack` 与 deepseek-harness 都基于固定的 commit，它们迭代很快，上游变了要重新核对。严谨模式的剧本与原则是对第三方技能库的改写，其中的工具名与模型名只是快照里的默认值。围绕这些项目流传的效率数字没有一手来源，没有写进本仓库。

## 许可证

本仓库的原创内容以 [MIT 许可证](LICENSE) 发布：可以自由使用、修改和分发，保留版权声明与许可声明即可。

文中引用、拆解的第三方项目不在此列。它们版权归各自的作者，按各自的许可证使用：AI coding 与严谨模式技能参考的 `pstack`、OpenSpec、deepseek-harness，以及建模库里的 17 个开源项目。本仓库只用自己的话描述它们，短句引用都注明了出处，没有整段复制的代码。借鉴设计思路不受影响；要复制它们的代码或建表语句，先看对方的许可证。
