# AI coding 权威来源总表

> 解决什么问题：AI coding 领域来源鱼龙混杂，厂商博客、独立观察、开源规范混在一起，不标等级就会被当成同等可信。本篇把调研核实过的权威来源按主题分组，每条给 URL、类型和一句话定位，作为其他 references 的引用底座和后续自查入口。
> 何时读：需要为某个论点找一手来源时；引用前核对 URL、许可证、日期时；想系统补某个主题的阅读时。

使用说明：条目按主题分组编号，方便其他文件引用「第 X 组」；每条含标题、URL、类型标签（[doc] 官方文档/工程博客、[oss] 开源仓库含许可证、[book] 书）。全部 URL 于 2026-12-05 经 WebFetch / GitHub API / curl 实际打开核对；GitHub star 数为当日读数，仅标年份不做稳定性承诺。文末「待核实」列出核对失败的条目——引用它们前必须自行重验。

## 第 1 组：Agent Skills 规范

1. **Equipping agents for the real world with Agent Skills** — https://www.anthropic.com/research/equipping-agents-for-the-real-world-with-agent-skills — [doc]（Anthropic，2025-10-16）
   回答：skill 是什么、SKILL.md 结构、渐进披露三级加载、skills 与 MCP 的关系。
   摘要：把 skill 定义为「含 SKILL.md 的目录 + 可捆绑的指令、脚本与资源」，启动只预载 name/description 元数据，判定相关后才读正文，因此可捆绑的上下文量近似无上界。skills 可捆绑可执行脚本，让 Agent 用确定性脚本替代自己现写代码。文中还给出安全提醒：skills 可能引入漏洞或数据外泄，只装可信来源并先审计。

2. **anthropics/skills** — https://github.com/anthropics/skills — [oss]（仓库根无统一 LICENSE 文件；README 说明多数 skills 以 Apache-2.0 开源，含 THIRD_PARTY_NOTICES.md）
   回答：生产级 skill 仓库的目录组织与官方 skill 长什么样。
   摘要：顶层分 skills、spec、template 与插件元数据目录；spec 里的规范文件只是一行指针，声明正文已迁移到 agentskills.io/specification——规范与示例库分离维护。适合作为「官方 skill 目录结构」的参照样板。

3. **Agentic AI Foundation Announces Four New Projects** — https://www.linuxfoundation.org/press/agentic-ai-foundation-announces-four-new-projects-agent-skills-open-responses-openenv-and-opensandbox — [doc]（Linux Foundation 新闻稿，2026-10-22）
   回答：Agent Skills 开放标准的治理归属与跨厂商定位。
   摘要：确认 Agent Skills 由 Anthropic 捐入 AAIF，同批进入的还有 Open Responses、OpenEnv、OpenSandbox；官方描述强调「指令、脚本与资源打包并按需加载，专业知识可跨 agent 产品移植」。稿中回顾 AAIF 于 2025-12 以 MCP、goose、AGENTS.md 三个创始项目起步，一年托管十个项目。这是「skill 写一次、多 harness 复用」的组织保障。

4. **OpenAI are quietly adopting skills, now available in ChatGPT and Codex CLI** — https://simonwillison.net/2025/Dec/12/openai-skills/ — [doc]（Simon Willison 个人博客，2025-12-12，独立观察者）
   回答：skills 格式如何被 OpenAI 生态采纳、跨 agent 兼容是否真实可用。
   摘要：作者实测确认 ChatGPT 的 Code Interpreter 新增 skills 目录、Codex CLI 经实验性开关支持 skills，并把一个 Claude 写的 skill 直接放进 Codex 即跑通，证明跨工具复用真实成立。作者判断 skills 的重要性可能超过 MCP，并建议把这份轻量规范正式文档化。

5. **Donating the Model Context Protocol and establishing of the Agentic AI Foundation** — https://www.anthropic.com/news/donating-the-model-context-protocol-and-establishing-of-the-agentic-ai-foundation — [doc]（Anthropic，2025-12-09）
   回答：MCP 捐入 AAIF 的时间点、采用面数据与治理起点。
   摘要：Anthropic 宣布 MCP 进入 Linux Foundation 旗下 AAIF，同仓治理的还有 goose 与 AGENTS.md。公告给出的采用面数据：一万多个活跃公共 MCP server，ChatGPT、Cursor、Gemini、Microsoft Copilot、VS Code 等采纳，SDK 月下载近亿次。

## 第 2 组：上下文工程

6. **Effective context engineering for AI agents** — https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents — [doc]（Anthropic Engineering，2025-09-29）
   回答：context engineering 的定义、为什么上下文是有限资源、长任务的三条技术路线。
   摘要：把 context engineering 定义为「推断时策展最优 token 集合」，借 context rot 研究论证注意力随长度衰减。核心手段：系统提示写在「正确海拔」、just-in-time 检索；长任务三路径——compaction 适合对话型、结构化笔记适合里程碑式迭代、sub-agent 适合可并行研究（只回 1000–2000 token 摘要）。总原则是用能工作的最简方案。展开见 context-engineering.md。

7. **Architecting efficient context-aware multi-agent framework for production** — https://developers.googleblog.com/architecting-efficient-context-aware-multi-agent-framework-for-production — [doc]（Google Developers Blog，2025-12-04）
   回答：上下文工程如何落成生产级架构（分层、压缩、卸载、缓存、多 agent 隔离）。
   摘要：以开源 ADK 为例提出「上下文是持久状态系统之上的编译视图」：Working / Session / Memory / Artifacts 四层分离存储与呈现；压缩在 Session 层异步进行，大文件卸载只留轻引用，稳定前缀保持不变以维持缓存命中；多 agent 交接用 include_contents 控制可见范围。概念可迁移，实现绑定 ADK。

8. **A practical guide to building agents** — https://cdn.openai.com/business-guides-and-resources/a-practical-guide-to-building-agents.pdf — [doc]（OpenAI 官方指南 PDF，34 页）
   回答：OpenAI 视角的 agent 定义、何时该/不该建 agent、设计基础与 guardrails。
   摘要：面向首次构建 agent 的产品与工程团队，章节覆盖 agent 定义、适用判断、设计基础与护栏。与 Anthropic 的 building-effective-agents 对照阅读，可覆盖两大官方口径，避免只押一家。

## 第 3 组：项目规则文件（AGENTS.md / CLAUDE.md）

9. **AGENTS.md 官方站点** — https://agents.md — [doc]（开放约定官方文档，现由 AAIF / Linux Foundation 管理）
   回答：AGENTS.md 的格式约定、嵌套与优先级、哪些工具采纳。
   摘要：AGENTS.md 被定义为「给 agent 看的 README」：仓库根部的普通 Markdown，无 schema 无必填字段，写「你会告诉新同事的一切」。monorepo 支持子目录嵌套、就近优先，显式对话指令优先级最高。站点列出数十个采纳工具（Codex、Jules、Gemini CLI、Cursor、Copilot coding agent、Devin、Aider 等），称有六万多个开源项目使用。

10. **How Claude remembers your project** — https://code.claude.com/docs/en/memory — [doc]（Claude Code 官方文档）
    回答：CLAUDE.md 的层级与加载顺序、rules 目录、auto memory 的工程细节。
    摘要：给出四级记忆位置与拼接顺序；核心纪律是每文件 200 行以内、只写模型读仓库看不出来的事实；多步流程移去 skills，单区域规则放进带路径 glob 的 rules 目录。auto memory 让 Claude 自己写四类笔记到 MEMORY.md 索引加主题文件，会话启动只加载索引前 200 行。明确告诫：CLAUDE.md 是上下文不是强制配置，硬约束要用 hooks 与 deny rules。展开见 agents-md-guide.md 与 project-memory-and-code-map.md。

11. **Best practices for Claude Code** — https://code.claude.com/docs/en/best-practices — [doc]（Claude Code 官方文档）
    回答：当前版本的 Claude Code 使用最佳实践。
    摘要：现行建议围绕三件事：告诉 Claude 它看不见的、给它一个可运行的检查、把不能有例外的规则交给强制机制。具体包括 /init 生成并持续精简 CLAUDE.md、先访谈出 SPEC.md 再开新会话实现、Stop hook 强制检查、worktree 隔离并行任务。文档还附「可以停止做的事」表，退休了 ALL-CAPS 强调等旧技巧——引用 2025 年旧博文需注意时效。展开见 spec-driven-development.md、evals.md。

12. **google-gemini/gemini-cli** — https://github.com/google-gemini/gemini-cli — [oss]（Apache-2.0）
    回答：Google 侧 CLI 工具的项目级上下文文件约定。
    摘要：README 将 Context Files（GEMINI.md）列为官方特性，用于给 Gemini CLI 提供持久项目上下文。结合 agents.md 站点采纳者名单（Jules、Gemini CLI 在列），说明 Google 系工具同时维护自有约定并向 AGENTS.md 靠拢。

13. **Unlocking the full power of Copilot code review: Master your instructions files** — https://blog.github.com/ai-and-ml/github-copilot/unlocking-the-full-power-of-copilot-code-review-master-your-instructions-files/ — [doc]（GitHub Blog，2025-11-14 发布，2026-04-17 更新）
    回答：GitHub 体系的规则文件怎么写、怎么按路径作用域拆分。
    摘要：规定仓库级 copilot-instructions.md 放通用标准，路径级 instructions 文件用 applyTo glob 限定作用域。经验值：超过约 1000 行会失稳；指令要短、结构化、祈使句、带示例；禁止外部链接（reviewer 不会跟链接）和「更准确一点」式模糊要求。与 Claude Code 的 rules 体系互为印证：两家都走向按路径拆分的小规则文件。

## 第 4 组：规格驱动开发

14. **github/spec-kit** — https://github.com/github/spec-kit （文档站：https://github.github.com/spec-kit/ ）— [oss]（MIT）
    回答：规格驱动开发的完整命令化流程与多 agent 集成方式。
    摘要：GitHub 官方 SDD 工具包，核心流程 constitution → specify → plan → tasks → implement → converge，每步产出 Markdown 工件喂给下一步，循环至收敛；clarify、checklist 作补充。可选扩展覆盖 bug fixing（assess → fix → test，产出 verified/partial/failed）与 idea assessment（go/clarify/stop）。支持 43 种 agent 集成。展开见 spec-driven-development.md。

15. **obra/superpowers** — https://github.com/obra/superpowers — [oss]（MIT）
    回答：不依赖 GitHub 官方 CLI 的、纯 skill 实现的 brainstorm → plan → TDD 执行工作流。
    摘要：自述为可组合 skills 加使用指令的完整开发方法论，技能按 Testing / Debugging / Collaboration / Meta 分类。核心链路：brainstorming 逼出意图并分块出规格 → 设计签核后写「一个热情但品味差的初级工程师也能照做」的详尽计划（强调 TDD、YAGNI、DRY）→ subagent 逐任务执行逐一 review → 分支收尾。README 宣称支持 Claude Code、Codex、Cursor、Gemini CLI、Copilot CLI 等多种 harness，skills 自动触发。

## 第 5 组：harness engineering

16. **Harness engineering: leveraging Codex in an agent-first world** — https://openai.com/index/harness-engineering — [doc]（OpenAI，2026-02-11）
    回答：agent-first 开发的完整工厂实践：环境、验证回路、架构强制、文档治理、合并哲学。
    摘要：从空 git 仓库起步的实验：约 5 个月达约百万行代码、约 1500 个合并 PR，3 名工程师起步增至 7 人，估算为手写十分之一耗时。实践包括每 worktree 一份可启动应用、分层 linter 校验依赖方向并把修复指引写进报错、约 100 行 AGENTS.md 做目录加 docs/ 正文并由 CI 与后台 doc-gardening agent 保鲜、后台任务扫描偏差开重构 PR。合并哲学：少阻塞门禁、短命 PR、廉价修正贵等待。文末承认结论依赖其仓库结构，泛化需谨慎。展开见 reviewing-ai-code.md、refactoring-and-anti-bloat.md。

17. **Effective harnesses for long-running agents** — https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents — [doc]（Anthropic Engineering，2025-11-26）
    回答：长会话/跨会话 agent 的 harness 设计：初始化器、进度文件、特性清单、端到端验证。
    摘要：即便强模型加 compaction，「克隆 claude.ai」级任务仍失败于四种模式：一次吞下整个应用、过早宣布完成、未端到端测试就标完成、浪费时间想怎么跑起来。解法是 initializer agent 产出 init.sh、进度文件与以 JSON 存储的 200 多项特性清单（带 passes 字段），后续每个编码会话先读状态、选一个未完成特性、先跑基础端到端测试再动手。展开见 context-engineering.md、verification-discipline.md。

18. **Harness Engineering - first thoughts** — https://martinfowler.com/articles/exploring-gen-ai/harness-engineering-memo.html — [doc]（Birgitta Böckeler，martinfowler.com，2026-02-17）
    回答：对 OpenAI harness engineering 的批判性第二意见与行业影响推演。
    摘要：把 harness 实践归为 context engineering、architectural constraints、garbage collection 三类；肯定「纪律迁移到脚手架」的叙事，但指出关键缺失——全文只谈内部质量，未谈功能与行为的验证；并提醒 OpenAI 有让读者相信 AI 可维护代码的利益相关。行业推演：harness 可能成为新的「服务模板」并遭遇同步难题；行业可能收敛到少数 AI 友好技术栈。

## 第 6 组：evals

19. **Demystifying evals for AI agents** — https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents — [doc]（Anthropic Engineering，2026-01-09）
    回答：agent eval 怎么建：任务选择、grader 三层、结果 vs 轨迹、数量与成本、维护。
    摘要：起步只需 20–50 个来自真实失败的任务；好任务判据是两名领域专家能得出一致 pass/fail；0% 通过率通常是任务写坏了。grader 分 code-based、model-based（要给 judge「不确定」出口）、human 三层；优先评 outcome 而非固定轨迹；把 eval 当有明确归属的活文档维护（文中案例：修掉 grading bug 后某基准成绩从 42% 跳到 95%），并实践 eval-driven development。展开见 evals.md。

## 第 7 组：工具设计 / MCP

20. **Building effective agents** — https://www.anthropic.com/engineering/building-effective-agents — [doc]（Anthropic，2024-12-19；页面现挂提示称生态已演进）
    回答：workflow 与 agent 的边界、五个可组合模式、ACI 原则、何时不要用 agent。
    摘要：区分 workflow（预定义代码路径）与 agent（LLM 自主决定流程），给出 prompt chaining、routing、parallelization、orchestrator-workers、evaluator-optimizer 五个模式。核心建议是找最简解：单次调用能解决就不要上 agent。附录强调 ACI 要按 HCI 的投入打磨——SWE-bench 上优化工具比优化 prompt 更花时间，工具要防呆设计。

21. **Writing effective tools for agents — with agents** — https://www.anthropic.com/engineering/writing-tools-for-agents — [doc]（Anthropic Engineering，2025-09-11）
    回答：工具设计的具体规则：工作流选择、命名空间、返回值、token 效率、评测迭代。
    摘要：工具是确定性系统与非确定性 agent 之间的契约：少做薄包装，合并成面向高影响工作流的工具；命名空间划界；返回人类可读的高信号上下文并提供 concise/detailed 档位；分页与截断控 token；错误信息引导自纠；工具描述按给新同事 onboarding 来写。落地流程含 dogfood、可验证评测任务、盯次要指标、held-out 集防过拟合。

22. **modelcontextprotocol/modelcontextprotocol** — https://github.com/modelcontextprotocol/modelcontextprotocol — [oss]（仓库 LICENSE 为 MIT 向 Apache-2.0 迁移的过渡声明；文档贡献按 CC-BY-4.0）
    回答：MCP 的官方规范载体、许可证与治理归属。
    摘要：MCP 规范与文档之家。治理上 Anthropic 已于 2025-12-09 将其捐入 AAIF（见第 1 组条目 5）。给 agent 接外部系统的工具层，选 MCP 已是低风险默认。

## 第 8 组：项目记忆 / 代码地图

23. **Memory Bank** — https://docs.cline.bot/prompting/cline-memory-bank — [doc]（Cline 官方文档，社区广泛复刻的模式）
    回答：无内建记忆的编码 agent 如何用结构化 markdown 层级做跨会话记忆。
    摘要：memory-bank 目录下的六文件层级（projectbrief、productContext、activeContext、systemPatterns、techContext、progress），依赖三条口头指令完成初始化、全量更新与续作。代价是每任务全量读入——正是后来渐进披露与 auto memory 要解决的问题，适合作为手工记忆层的对照样本。展开见 project-memory-and-code-map.md。

24. **DeepWiki: AI docs for any repo** — https://cognition.com/blog/deepwiki — [doc]（Cognition 产品博客，2025-05-05）
    回答：仓库级自动 wiki 的形态与使用方式。
    摘要：把 GitHub URL 中的 github.com 换成 deepwiki.com 即得任意仓库的自动 wiki（架构图 + 可溯源文档 + 问答），发布时已索引五万多个头部公共仓库。局限：生成内容依赖底层模型，是「入口地图」而非事实源。

25. **AsyncFuncAI/deepwiki-open** — https://github.com/AsyncFuncAI/deepwiki-open — [oss]（MIT）
    回答：DeepWiki 的开源实现，可自托管的仓库级 wiki。
    摘要：对 DeepWiki 不想依赖托管服务的团队，可自托管同一形态的仓库问答与文档生成。同样只当入口，不当事实源。

26. **Harness engineering（文档治理视角）** — 见第 5 组条目 16。
    该文的「repo 知识是唯一事实源」实践补足了记忆方案的共同短板——文档腐烂：约 100 行 AGENTS.md 只做目录，细节下沉 docs/ 并由 CI linter 与 doc-gardening 后台 agent 持续校对；判断标准是「不在仓库里的知识对 agent 不存在」。auto memory 视角另见第 3 组条目 10。

## 第 9 组：代码质量与防腐

27. **StranglerFigApplication** — https://martinfowler.com/bliki/StranglerFigApplication.html — [doc]（Martin Fowler，bliki）
    回答：遗留系统/重写项目的增量替换策略。
    摘要：新系统贴着旧系统逐步生长、逐片搬移行为，旧系统逐步消亡；强调需要让新旧共存的过渡架构，成本由更低风险与更早交付补偿。大爆炸式替换通常失败：用户等不起，旧行为既难写清又大半不再需要。展开见 refactoring-and-anti-bloat.md。

28. **OpportunisticRefactoring** — https://martinfowler.com/bliki/OpportunisticRefactoring.html — [doc]（Martin Fowler，bliki，2011-11-01）
    回答：campsite rule 的准确定义、机会性重构的风险边界。
    摘要：顺手改进代码的三条告诫：防 rabbit hole（一个改进引出下一个，要学会停）、弱测试不动手（先补测试并用故意弄坏验证测试能抓）、勿以改天再说拖延别处的修复。健康团队以机会性为主、计划性为辅；抑制小重构的机制（强代码所有权、长命分支）是坏味道。

29. **Building Evolutionary Architectures, Second Edition** — https://nealford.com/books/bea2e.html — [book]（Neal Ford、Rebecca Parsons、Patrick Kua、Pramod Sadalage，O'Reilly，2022-11）
    回答：fitness functions 的定义体系与架构治理自动化的完整框架。
    摘要：用可自动执行的适应度函数保护架构特征随演化不劣化，把架构治理挂进部署流水线——「给 AI 生成代码上架构门禁」的理论出处。目录含 fitness functions 与自动化架构治理章节（书页信息经作者官网核对）。

30. **GitHub Copilot code review** — https://docs.github.com/copilot/concepts/agents/code-review — [doc]（GitHub 官方文档）
    回答：平台级 AI code review 的触发方式、agentic 能力与限制。
    摘要：对 PR 做多角度检查并给一键修复建议；agentic 能力跑在 GitHub Actions runner 上，可跨仓检索并由 cloud agent 开修复 PR。可按 ruleset 自动触发（PR 打开、draft 转 open、可选每次 push），力度分多档。文档明确非确定性本质与降级行为。展开见 reviewing-ai-code.md。

31. **Why AI Coding Agents Need a Deterministic Code Health Gate** — https://codescene.com/blog/deterministic-code-health-gate-for-ai-agents — [doc]（CodeScene，2026-09-15）
    回答：为什么 LLM 自审不可靠、确定性代码健康门禁怎么做、有什么数据支撑。
    摘要：论点是 Agent 输在跨会话维持结构质量，自审每次都是新抽样，不可谈判的必须是确定性指标：CodeHealth（1–10 分）在会话内、本机、PR 三处把关。引用数据：39 个代码库中健康代码缺陷少 15 倍、交付快 124%；五千个真实程序上 AI 变更在不健康代码中失败率高至少 60%、多耗 35–45% token。注意阈值为厂商定义，采纳前自行校准。

## 第 10 组：选型与调研数据

32. **A Market Intelligence Primer** — https://www.pragmaticinstitute.com/resources/articles/product/a-market-intelligence-primer — [doc]（Pragmatic Institute，Ed Crowley）
    回答：竞品/市场情报的分类学与信息来源组织。
    摘要：把 market intelligence 分四类：competitive、product、market、customer，并区分向外看与向内看的情报。来源清单与「garbage in, garbage out」的数据清洗提醒，可直接借用作竞品调研的采集清单与质量门槛。

33. **OpenRouter Rankings** — https://openrouter.ai/rankings — [doc]（LLM 路由平台用量排行，公开数据页）
    回答：真实付费使用量维度的模型/厂商份额。
    摘要：按经其 API 处理的周 token 量排序，是少数可公开核对的「用脚投票」信号。页面不带更新时间戳，引用时必须注明抓取日期；它是用量数据，不能替代质量评测。

34. **GitHub Trending** — https://github.com/trending — [doc]（公开数据页）
    回答：开源工具/框架的社区热度信号与时间窗筛选。
    摘要：列出按 star 增速排名的仓库。用法是与 GitHub 搜索、README、LICENSE、提交活跃度组成选型三角：热度给趋势，README 给能力声明，LICENSE 与活跃度给可用性。热度可被营销推高，需与用量数据交叉验证。

35. **Cursor 官方博客** — https://cursor.com/blog — [doc]（厂商博客列表）
    回答：头部 AI coding 工具的产品方向信号（agent 化、多 agent 协作、长任务效率）。
    摘要：2026 年已核对的节点包括 Agent SDK、更长 agent 运行的 token 效率优化、Rollouts 与 Security Review bot、Projects 与多人协作、自管机器上跑云 agent 等。方向解读：编辑器公司全面转向 agent 基础设施。具体条目时效性强，引用前重新核对列表页。

## 待核实（核对失败，引用前必须自行重验）

- **agentskills.io 规范正文的字段级细则**（name/description 长度上限、命名规则等）：站点在本环境不可达，搜索摘要中的数值属模型记忆，不作依据；写作时以「以 agentskills.io/specification 当前版本为准」表述。
- **Cursor 对 SKILL.md 的官方支持**：仅社区来源声称；Cursor 官方文档域名发生 308 重定向，目标内容未核对。
- **developers.openai.com 的 context engineering cookbook、tools-skills 指南等页面**：全站 403，内容未核实，未采用。
- **LMArena 与 Artificial Analysis**（模型对比平台）：网络不可达，未列入来源。
- **GitClear《AI Assistant Code Quality》研究报告**（AI 代码重复率趋势等常被引用的结论）：页面 403，未采用。
- **modelcontextprotocol.io 文档站**：直连超时；MCP 相关事实以 GitHub 仓库与 Anthropic 捐赠公告为准。
- **CodeScene 2026-10-26 一文（标题含 22–35% fewer tokens）**：仅核对标题与日期，正文未打开；其数字与已核对的 35–45% 口径不同，不要混用。
- **AAIF「300+ 成员」等扩展数字**：来自搜索摘要，未在可抓取页面核对。
- **HN 传播的「4 人团队 4 个月约 3100 个 PR」**：与 OpenAI 原文「3 名工程师起步、约 1500 个 PR」冲突，一律以原文为准。
- **O'Reilly 商城书页**：403；《Building Evolutionary Architectures》2e 的信息以作者 Neal Ford 官网书页为准。
- **Gemini CLI 对 AGENTS.md 的具体读取行为**：仅有 agents.md 采纳者名单与 GEMINI.md README 两项间接证据。
- **Simon Willison 博客的许可证**：未核对，其内容按独立观察者观点引用。

## 来源

本文件本身即来源清单：以上 35 条为已核实条目，「待核实」小节所列条目在核实前不得作为事实引用。核对方式与日期见文首使用说明。
