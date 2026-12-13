# AGENTS.md

本文件是 `ai-builder-playbook` 的 AI 协作约定。读者有两类：使用这些技能的 Agent，以及维护本仓库的人和 AI。用户当前任务优先于本文件。

## 1. 仓库是什么

一套用 Agent Skills 格式写的个人工程手册：把「设计 / 前端 / 服务端 / 架构与部署 / 数据与实验 / 设计模式 / AI coding 驾驭（含严谨模式、代码瘦身与设计原则）/ 项目调研 / 行业数据建模 / 经典技术方案」沉淀成可被 Agent 按需加载的技能，同时是一份可读、可核对的知识库。

所有改动都要服务两个硬性目标之一：

1. **可追溯**：每个非显然的结论都能回到一手来源——代码位置、官方文档、论文、开源仓库或可复现的实验。
2. **可维护**：内容按主题拆成小文件、按需加载；索引和检查脚本保证加内容不会让仓库腐烂。

## 2. 目录职责

| 路径 | 职责 |
| --- | --- |
| `skills/<name>/SKILL.md` | 技能入口：只写「何时用 → 判断流程 → 该读哪个 reference」。不堆细节 |
| `skills/<name>/references/` | 按主题拆的参考文档，Agent 需要时才读。一个文件只讲一个主题 |
| `skills/<name>/assets/` | 模板（AGENTS.md、ADR、代码地图等），供直接复制使用 |
| `skills/playbook-data-modeling/references/cards/` | 行业数据建模库：各行业优秀开源项目的数据表建模、性能与数据库优化拆解。每张卡片带 `路径:行号`，并声明基于哪个 commit |
| `skills/playbook-data-modeling/references/detail/<项目>/` | 卡片的细读，目录名与卡片文件名同名。`object-map.md` 是该项目全部业务表的全景，其余文件是按子域展开的深读。卡片里必须有链接指向它们 |
| `skills/playbook-data-modeling/references/patterns-across-projects.md` | 跨项目对照：同一类建模问题，不同行业的项目分别怎么解。由脚本生成，不手改 |
| `skills/playbook-data-modeling/references/library-guide.md` | 建模库指南：读卡片的约定、卡片 / 全景 / 表结构 / 深读的编写规格、维护流程、覆盖范围 |
| `skills/playbook-data-modeling/references/detail/<项目>/schema/` | 表结构：每个子域每张表的原始字段定义，只照录不解读。由本技能的提取脚本从源码生成，不手改 |
| `skills/playbook-data-modeling/scripts/extract/` | 建模库的表结构提取脚本，一个项目一个；读卡片声明的 commit 上的源码，输出到对应项目的 `schema/` 目录 |
| `skills/playbook-ai-coding/references/` | AI coding 驾驭的参考文件，四部分各占一个子目录：`workflow/` 交付工作流、`rigor/` 严谨模式、`slimming/` 代码瘦身；验证地基的专题文件放 `foundation/` |
| `skills/playbook-classic-solutions/references/scenarios/`、`redis/`、`sql/` | 经典技术方案库的三翼：业务与技术场景、Redis 经典场景、高并发高可用 SQL。一个问题一篇卡片，头部三行与「真实项目怎么做」由脚本读取 |
| `skills/playbook-classic-solutions/references/digests/` | 精编：一份中文进阶资料按主题摘编，保留工程问答的细节，过时处加编注 |
| `skills/playbook-classic-solutions/references/library-guide.md` | 方案库指南：卡片模板、证据规则、来源怎么用、调研与对标记录、覆盖范围与排期 |
| `skills/playbook-design-patterns/references/` | 设计模式库：每个模式族一篇卡片，从开源项目的生产代码里提取落地方案，不写自拟示例；卡片头部由脚本读取 |
| `skills/playbook-classic-solutions/references/real-world-index.md` | 按项目查「真实项目怎么做」。由脚本生成，不手改 |
| `CODE_MAP.md` | 「我要解决什么问题 → 读哪个文件」的查找表，人和 Agent 共用 |
| `scripts/check-skills.mjs` | 结构、内链、引用完整性检查；`--urls` 额外检查外链 |
| `scripts/build-pattern-index.mjs` | 汇总各卡片的模式，生成跨项目对照，并刷新建模库技能入口里的卡片索引；`--check` 校验索引是否最新 |
| `scripts/build-solutions-index.mjs` | 汇总方案库卡片的头部与「真实项目怎么做」，刷新方案库入口里的专题索引和按项目查的真实实现索引；`--check` 校验是否最新 |
| `scripts/build-codemap-tables.mjs` | 按方案库与设计模式库卡片的头部，刷新根目录 `CODE_MAP.md` 里的两张卡片表；`--check` 校验是否最新 |
| `skills/playbook-project-research/scripts/` | 拆解工具：只读快照下载、提交历史导出、`路径:行号` 引用审计 |

依赖方向：`SKILL.md` → 自己的 `references/` / `assets/`。技能可能被单独安装，所以技能入口（`SKILL.md`）指向别的技能时，只指向对方的 `SKILL.md` 或技能目录；参考文件可以引用别的技能的内部文件，但要写成仓库相对路径（`skills/<name>/references/...`），让读者知道那是另一个技能的文件。技能内部的参考文件分子目录时（`playbook-ai-coding` 的四个部分、`playbook-classic-solutions` 的三翼），子目录之间仍写相对技能根目录的路径。两个技能的参考文件来回引用得多了，说明它们该合并，或者该在 README 的「怎么用」里注明要一起安装。

十个技能分三层：工作方法（AI coding 驾驭、项目拆解与调研）、领域手册（界面设计、React 前端、后端工程、设计模式、数据与实验、架构与部署）、知识库（行业数据建模库、经典技术方案库）。领域手册写流程与规范；一个专题的完整方案只写在知识库里，别处需要时给一行指向。

路径写法：技能内部文件写相对技能根目录的路径（`references/xxx.md`）；仓库根的文档写相对仓库根的路径（`skills/...`）。检查脚本按这两种规则解析。引用外部仓库（被拆解的项目、pstack、deepseek-harness 等）的文件时，把能区分的仓库前缀放进反引号里（`pstack/skills/tdd/SKILL.md`、`.agents/notes/...`），否则外部仓库里恰好同名的 `scripts/`、`skills/` 目录会被当成本仓库文件报错。

本仓库只收可复用的通用知识。针对某个项目的学习笔记、拆解和实测记录放在别的仓库；这里的做法可以引用公开项目的代码作证据（`路径:行号` + commit），但不收录项目专属的整篇拆解。

## 3. 写作规范

- **证据分级**：在 `references/` 里（含建模库的卡片、全景与深读），事实性论断后用 `[n]` 指向文末 `## 来源`。来源条目写成 `- [1] [doc] …` 或 `1. [doc] …`，类型标签有：`[doc]` 官方文档、`[paper]` 论文、`[oss]` 开源仓库（写许可证和路径）、`[book]` 书、`[exp]` 可复现实验（写步骤）、`[case]` 本仓库的案例拆解。没有来源的判断以「判断：」开头，表明是作者观点。
- **代码位置**：写成 `路径:行号`。行号只对文件开头声明的 commit 有效，必须对着带行号的原文数出来，不估：引用一段结构体时，范围是 `type X struct {` 到它对应的 `}`。写完用 `skills/playbook-project-research/scripts/audit-citations.mjs` 对着本地快照核一遍。
- **约定与索引类文件**：两个库的指南（`skills/playbook-data-modeling/references/library-guide.md`、`skills/playbook-classic-solutions/references/library-guide.md`）、生成物 `patterns-across-projects.md`，以及以 `-index.md` 结尾的资源索引，本身是撰写约定或链接清单，不要求 `## 来源`，但每个链接都要打开核实过；本机打不开的放进文内的「未核实」小节，由持续集成里的外链检查兜底。
- **拿来主义**：本仓库是个人学习手册，自用不商用，好的资料直接拿，不重复造轮子。带开源或知识共享许可证的资料可以整段取用或改写，在文件头或「来源」留一行出处；沿用对方许可证的要求，取用知识共享许可证资料的文件按同一个许可证共享。没有许可证的资料和付费专栏、书籍只用自己的话写，署名，不贴原文、图表、PDF；引用专栏或书籍只写名称与作者，作为延伸阅读。
- **先拿后补**：写方案卡片的顺序是，先把各来源里这个专题最好的部分拼齐，再补落地骨架、真实项目怎么做、AI 最常写错的和验证方法，最后对着官方文档核对事实。来源清单与各自怎么用见方案库指南。
- **引导，不教学**：读者是能力很强的模型和有经验的工程师，卡片是实操方案，不是入门教程。只写不看就会做错、会写出过时写法、会越界的地方：判断与边界、容易记错或过时的事实、AI 最常写错的写法、落地骨架、怎么验证、真实实现的指针。定义、教科书式的机制讲解、模型本来就会的 API 用法不写；应用层代码只留决定性的几行，不写完整的类。每句话问一遍：删掉以后，模型会不会做错？不会就删。
- **代码要真核对**：落地骨架每段写明验证到哪一步（实跑、编译通过、未实跑），依据的版本写进 `[exp]` 来源。骨架摘自真编译或真运行过的代码：本机有工具链的就编译或运行，没有的把方法名对着来源仓库的源码核对并写明；第三方库的方法名不凭印象写。
- **许可证**：本仓库的原创内容以 MIT 许可证发布（根目录 `LICENSE`），整理自公开资料的文件沿用来源的许可证。被拆解的第三方项目按它们各自的许可证使用，写明出处与许可证。
- **不编造**：URL、行号、star 数、许可证、版本号必须核实过才写；没核实就写「未核实」或删掉。
- **语言**：中文为主，术语、代码、命令保留英文。读者是有后端经验的工程师：先讲问题与取舍，再讲操作。
- **不写过期时间**：正文写「核对时的版本」（如「React 19.2 文档」），不写「上周」「今年」。变动记录进 `CHANGELOG.md`。

## 4. SKILL.md 怎么写

- frontmatter 只用 `name` 和 `description`。`name` 与目录同名；`description` 写清「做什么 + 什么情况下用」，让 Agent 能判断何时触发。
- 正文不超过 500 行：先给判断流程（什么情况走哪条路），再按步骤给做法，最后用相对路径列出 references 并说明各自何时读。
- 细节放 `references/`。文中出现的 `references/xxx.md`、`assets/xxx`、`scripts/xxx` 路径必须真实存在。

## 5. 维护流程

1. 在 `CODE_MAP.md` 找到主题归属；没有合适位置就先讨论，不新建顶层目录。
2. 核实来源（打开链接、读代码），再写内容。
3. 新文件要在对应 `SKILL.md` 或同目录其他文件里挂上链接，否则 Agent 找不到它。根目录 `CODE_MAP.md` 里也要能按「我要解决什么问题」找到它：方案库与设计模式库的卡片由脚本生成，其他文件手写一行。
4. 运行 `node scripts/check-skills.mjs`，错误清零；改动涉及外链时加 `--urls`。改动了建模库（`skills/playbook-data-modeling/references/`）的卡片或细读时，运行 `node scripts/build-pattern-index.mjs` 更新入口里的卡片索引；改动了方案库（`skills/playbook-classic-solutions/references/`）卡片的头部或「真实项目怎么做」时，运行 `node scripts/build-solutions-index.mjs` 更新专题索引与真实实现索引；增删了方案库或设计模式库的卡片、改了它们的头部或状态时，运行 `node scripts/build-codemap-tables.mjs` 更新查找表里的卡片表。本地有对应快照时再跑一次引用审计 `node skills/playbook-project-research/scripts/audit-citations.mjs <目录> <快照根>`。提交后把提交导出到一个空目录（`git archive HEAD | tar -x -C <空目录>`）再跑一遍以上检查：空目录不会进 Git，工作区里的检查发现不了指向它的引用。
5. 在 `CHANGELOG.md` 的「未发布」下加一行。

内容过期时（上游代码、文档版本变化）：直接更新对应条目和来源，不要在旁边追加「注意已过期」——读者要的是当前正确的说法。

## 6. 禁止事项

- 不提交密钥、Token、Cookie、本机绝对路径和真实账号信息。
- 会话中的临时文件（包括下载来作研究的第三方仓库）放在仓库根的 `.local/` 下，它已被 Git 忽略，检查脚本也会跳过它；研究完可以删掉。
- 不为了「看起来完整」保留没核实的条目。
- 不把没跑过的验证写成已验证。
