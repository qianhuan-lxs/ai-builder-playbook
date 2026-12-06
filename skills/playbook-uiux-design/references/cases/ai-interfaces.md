# AI 产品界面拆解：ChatGPT、Claude、Cursor、Copilot、Notion AI、v0

> **分工**：AI 交互的**方法论**（HAX 四阶段、流式输出的具体问题、审批通道、模式卡）在 `references/ai-product-ux.md`；反馈时限与恢复原则在 `references/states-and-feedback.md`。本文逐个拆解真实 AI 产品的界面：输入方式 → 过程呈现 → 结果的可操作性与可追溯性 → 失败与恢复 → 值得学与不该照搬。行为描述均核对自官方文档或官方博客（来源附后），未核对到的明确标注「判断」或放进文末「未核实」。

### ChatGPT：对话流之上叠加可编辑的 Canvas 工作区

- **输入方式**：
  - 主输入是对话框；Canvas 有两条进入通道：显式触发（在 prompt 里输入 "use canvas"）与自动触发（ChatGPT 判断场景后自动打开独立窗口）[1]。
  - 自动触发是训练出来的：针对写作与编码请求训练（触发准确率分别为 83% 与 94%），并刻意抑制在一般问答上误触发 [1]。
  - 编码场景的自动触发被额外调低，官方原话是避免「disrupting power users」——高频用户被误打断的成本被显式计入产品决策 [1]。
- **过程呈现**：
  - Canvas 内的编辑透明度官方直言还在投入：「plans to keep improving transparency into these kinds of edits」[1]。
  - 对话流的流式输出细节未在本页描述（判断：以主流流式呈现为准，具体未核对）。
- **结果的可操作性与可追溯性**：
  - 选中一段文字后给出定向编辑快捷项：建议修改、调整长度、调整阅读水平（从幼儿园到研究生）、润色、加 emoji [1]。
  - 代码侧的快捷项：代码评审（行内建议）、加日志、加注释、找 bug、修 bug、在 JavaScript / TypeScript / Python / Java / C++ / PHP 之间移植 [1]。
  - 用户可以直接手动改文本——AI 与人共享同一个编辑面 [1]。
  - 版本可回退：提供返回按钮恢复较早的版本 [1]。
  - 「选中即定向编辑」是训练目标的一部分：显式选中文本时做定向修改、否则倾向整体重写，定向编辑比 zero-shot 基线高 18% [1]。
- **失败与恢复**：
  - 改坏了用版本历史回退 [1]。
  - 记忆出错时可以告诉 ChatGPT「这条记忆不对」，或在设置里查看「memory summary」并删除单条已存记忆 [2]。
  - 记忆有临时通道：Temporary chat 不产生也不更新记忆；发送前还可选「Unpersonalized」模式，不使用既有记忆与自定义指令 [2]。
  - 记忆是选择性的：官方说明「Memory does not retain every detail from every conversation」，memory summary 只是「high-level view」，不一定包含每个细节 [2]；已存记忆与聊天历史是分开存储的两套数据 [2]。
  - 删除语义有延迟：删除聊天「不一定删除由此保存的记忆」，删除的记忆日志可能被保留最多 30 天——这是产品自己写在文档里的复杂点 [2]。
- **值得学**：
  - 显式触发词 + 自动识别的双通道进入；且为自动触发设定了「宁可少触发」的方向。
  - 「选中即定向编辑」：交互（选中）与模型行为（定向改）对齐，而不是一律全文重写。
  - 常用 AI 动作做成快捷菜单，用户不用每次组织 prompt。
  - 记忆可查看、可单删、可整体关闭、可临时绕过——记忆管理的四个操作都齐 [2]。
- **不该照搬**：
  - 记忆与聊天删除是解耦的——「删除聊天不一定删除由此保存的记忆」[2]；自研产品做记忆时要避免这种「删了还在」的惊悚时刻。
  - 自动打开工作区的判断依赖大量训练数据，规则系统模仿它容易误触发，先只做显式入口更稳（判断）。

### Claude：Artifacts 产出与对话并排、Projects 沉淀上下文

- **输入方式**：
  - 对话为主；在 Docs 类 artifact 里可以高亮文字用「Edit with Claude」做定向编辑 [3]。
  - 「编辑较早的一条消息」会创建不同的版本分支，各自的 artifact 相互独立——回溯输入即回溯产出 [3]。
  - 自动记忆是另一条上下文通道：Claude 在对话中按主题自行保存记忆（角色、项目背景、沟通偏好、编码风格），用户也可以直接说「remember this」显式存一条 [12]。
  - 记忆的管理入口是设置页的「Manage」：每条主题可读、可编辑、可删除，也可以在对话里直接说「改掉/忘掉某条」[12]。
- **过程呈现**：
  - artifact「updates live as you work」——对话中的修改实时反映到旁边的产出上 [3]。
- **结果的可操作性与可追溯性**：
  - artifact 在对话旁的独立窗口打开，触发条件是「内容显著且自包含，通常超过 15 行」，全部存档在统一入口（claude.ai/artifacts）[3]。
  - 用户可以直接编辑：在文档里打字、编辑幻灯片、在设计画布上移动元素 [3]。
  - 类型覆盖文档、代码、单页网站、图片、图表、仪表盘与小型交互工具 [3]。
  - 导出格式齐全：Word、PDF、Markdown、Google Docs、PowerPoint/Google Slides、HTML、.zip、MP4（按类型）[3]。
  - 提供类型模板：Docs、Slides、Design、Data，另有 beta 的 Sheets、Whiteboards、Motion——「产出长什么样」由模板兜底 [3]。
  - 分享是分级权限：多数「Anyone with the link」的 artifact 无需登录即可打开，Docs 和 Sheets 仅登录用户可看 [4]。
  - 官方给出明确的安全警告：「Only open shared artifacts from people you trust. Treat someone else's artifact the way you'd treat a file from an unknown sender」，并提醒分享前检查 artifact 是否使用共享存储、聊天附件是否会被一并可见 [4]。
  - 长期上下文用 Projects 承载：项目 = 项目知识（上传文件）+ 项目说明（自定义指令），对项目内所有会话生效 [5]。
  - 项目的形态还在演进：官方提到 beta 改版里「a project is one conversation」，并支持关闭笔记本后仍在云端并行运行的线程——项目与对话的边界由版本决定，引用时注明核对版本 [5]。
  - 知识接近上下文上限时自动启用 RAG 扩容（官方称最高 10 倍）；免费档位有 5 个项目的上限 [5]。
- **失败与恢复**：
  - 编辑早期消息生成的版本分支让用户可以「探索不同方向而不丢失先前的工作」[3]。
  - 发布的 artifact 可被他人用「Copy」按钮复制为自己的起点——产出可迁移 [3]。
  - 记忆的开关分三层：账号级可「Pause memory」（保留既有记忆但停用）或「Reset memory」（不可逆清空）；单次对话可在发送首条消息前关闭记忆（中途不可改）；还有不产生记忆、事后不可搜索的 incognito 聊天 [12]。
  - 边界同样写在文档里：敏感话题（健康、种族、政治、宗教）默认不入记忆；身份证号、犯罪记录、金融账号、移民状态「即使用户要求也不保存」[12]。
  - 与 ChatGPT 相同的解耦问题：删除对话不删除由此生成的记忆条目 [12]。
  - 删除 artifact 本体则会让所有分享对象立即失去访问 [4]。
- **值得学**：
  - 产出与对话并排、实时更新、统一存档入口——大产出不埋在聊天记录里。
  - 「编辑历史消息 = 分支」把试错变成可回溯的结构。
  - 项目把「说明」和「知识」分成两类可管理的上下文，边界清晰 [5]。
- **不该照搬**：
  - 分享权限矩阵（组织级开关、外部分享白名单、过期邀请）是多人产品的需求，单人工具起步时不需要。
  - 对外可打开的 artifact 本质是内容分发，官方的信任警告说明这类功能自带攻击面，自研要在功能之前先想清楚信任模型（判断）。

### Cursor：编码 Agent 的「计划先行 + diff 审查」

- **输入方式**：
  - prompt 之外提供 Plan Mode（Shift+Tab 切换）：Agent 先研究代码库、提出澄清问题、等用户批准再动手 [6]。
  - 计划本身是可编辑的 Markdown 文件，可保存到工作区（`.cursor/plans/`）供团队共用与续跑 [6]。
- **过程呈现**：
  - 生成过程中「The diff view shows changes as they happen」——改动以 diff 形式实时可见 [6]。
  - 有 Stop 按钮随时打断并改变方向 [6]。
- **结果的可操作性与可追溯性**：
  - 事后审查有专用入口：Review → Find Issues 对改动做逐行分析 [6]。
  - Agent Review 在源代码管理里与主分支对比 [6]。
  - 上下文管理是显式操作：长会话积累「noise」时应新开会话；用 @Chats 引用过去的会话而不是复制粘贴 [6]。
  - 让 Agent 自己通过搜索找文件，而不是人工锁定文件清单——官方把它列为上下文管理的一条 [6]。
  - 并行 Agent 用 git worktrees 隔离改动，再通过「Apply」合并回来 [6]。
  - PR 场景有独立的自动评审线：Bugbot 自动审查 PR [6]。
  - TDD 路径上有显式节点：「Commit the tests when you're satisfied」——测试先落库再进入实现 [6]。
- **失败与恢复**：
  - 结果不对时的官方建议是「Revert the changes, refine the plan to be more specific」再重跑——并指出这「often [is] faster than fixing an in-progress agent」[6]。
  - 遇到难缠的 bug 用 Debug Mode：给代码插桩打日志、分析运行时数据，而不是让 Agent 猜 [6]。
- **值得学**：
  - 计划是一等公民——可编辑、可审批、可保存、可重跑。
  - 生成中 diff 常驻可见 + 打断入口就在生成流旁边。
  - 「改计划重跑」优于「修补进行中的产物」这条官方经验，直接可以写进团队的 Agent 使用规范。
  - 「会话也是上下文」：新开会话控噪、@Chats 复用历史，长会话不无限膨胀 [6]。
- **不该照搬**：
  - 博客同时建议规则进 git、worktrees 并行多 Agent——这些是工程配套而不是界面功能，界面照抄「并行 Agent」而没有隔离机制会互相踩踏（判断）。

### GitHub Copilot：从对话补全到 Agent 模式与代码评审

- **输入方式**：
  - 聊天框支持三类结构化输入：`/` 斜杠命令（如 `/explain`，「避免为常见场景写复杂 prompt」）、`#` 上下文变量（指定文件、行号，或 `#web` 引入网络）、`@` 参与者 [7]。
  - 行内聊天在编辑器选区上直接发起（VS Code 是 ⌘/Ctrl+I）[7]。
  - 部分能力（如 `@github`）标注为「public preview and subject to change」——不稳定能力在界面与文档里都明示预览状态 [7]。
- **过程呈现**：
  - Agent 模式「streams the edits in the editor, updates the working set, and runs terminal commands if necessary」——编辑流式进入编辑器、工作集同步更新 [8]。
  - 默认情况下每条终端命令都要用户批准后才执行（管理员或设置可放行部分命令）[8]。
  - 过程中可「Submit a follow-up prompt to redirect the agent before it finishes」——中途纠偏是一等能力 [8]。
  - 适用边界官方直接给出：适合「复杂的多步任务，带迭代与错误处理」；大型或模糊的任务先起草实现计划（plan mode）[8]。
  - 治理是显式开关：管理员策略可以禁用 Agent 模式；「each prompt you enter consumes GitHub AI Credits」——成本按 prompt 计 [8]。
- **结果的可操作性与可追溯性**：
  - 回答里的代码块带交互元素：插入、复制或预览按钮 [7]。
  - JetBrains 的编辑模式要求先选「working set」文件，再「逐文件 Accept 或 Discard」改动 [7]。
  - 溯源是显式控件：回答顶部有「Used *n* references」下拉列出用到的文件；仓库的自定义指令文件也会被列明 [7]。
  - 代码评审场景：Copilot 评审 PR 默认发「Comment」级评论而非 Approve / Request changes——不占用人工审批名额 [9]。
  - 评审通常「less than 30 seconds」内完成，且默认不随新 push 自动重评——自动重评要显式配置 [9]。
  - 各 IDE 的载体一致但形态不同：Xcode 用「working set」视图圈定要协作的文件 [8]。
  - 指令读取范围超出自家格式：会读 `CLAUDE.md`、`GEMINI.md`、`REVIEW.md`，支持 agent skills（`.github/skills`）与 MCP server，并在评论末尾标注用量 [9]。
  - 评审评论可以像人类评论一样回复、resolve、隐藏，常带可一键应用的建议，或用「Fix with Copilot」处理 [9]。
  - 评审规则分层配置：`.github/copilot-instructions.md`（仓库级）、`AGENTS.md`、路径级 instructions 文件；注意指令「read from the head branch, not the base branch」[9]。
- **失败与恢复**：
  - 评审 Agent 的边界写得很清楚：你看不到的它也看不到——「Any replies you add are visible to other people but not to Copilot」[9]。
  - 重新评审时「Copilot may repeat previous comments, even if you resolved or downvoted them」——已知缺陷直接写在文档里 [9]。
  - 逐条命令审批（默认）本身就是最高风险的熔断机制 [8]。
- **值得学**：
  - 引用透明（Used n references 可展开）——「AI 用了什么」永远给得出答案。
  - 终端命令默认逐条审批，放行要显式配置。
  - AI 评审的权限降级（只评论、不计入必需审批）——AI 可以参与流程但不接管决定权。
  - 指令文件按仓库/路径分层，规则跟着代码走 [9]。
- **不该照搬**：
  - Agent 模式的「自动迭代直到完成」依赖编辑器级 diff 基础设施，没有 diff 审查面的自研产品先做「逐条建议 + 逐条采纳」的编辑模式更安全（判断）。
  - 提示消耗 AI Credits 的计费与 Agent 模式耦合，自研时要把成本反馈放进界面（判断，文档仅提及消耗事实）。

### Notion AI：嵌进既有操作点的就地 AI 与工作区引用

- **输入方式**：
  - AI 入口嵌在用户已有的操作点上：光标处敲空格触发、高亮文字后调 AI、整块用 `/AI Block`、全局快捷键 shift+⌘/Ctrl+J（在 Notion 之外也可用）[10]。
  - 提问时 `@` 提及具体页面或人来显式给上下文 [10]。
  - `/AI Block` 让一个块持续按指令自动维护内容（如自动摘要）——AI 是块的属性而不只是次动作 [10]。
- **过程呈现**：
  - 官方 FAQ 未详细描述生成过程的界面呈现（判断：以流式输出为主，具体动效未核对）。
- **结果的可操作性与可追溯性**：
  - 能力覆盖编辑修订（语法、长短、语气）、页面摘要与翻译、跨工作区问答（含 Slack、Google Drive 等连接器）、数据库 Autofill 与公式编写 [10]。
  - 会议场景由 Notetaker 承担：转录会议并生成会议纪要摘要 [10]。
  - 回答可引用「你有权限访问的工作区页面」，权限继承是明确承诺：「only uses information it has permission to see」[10]。
  - 网络请求可以由工作区开启「Require confirmation for web requests」——外部取数要确认 [10]。
  - 数据与训练边界显式：「Your feedback isn't used to train Notion AI」；数据共享用于改进是 owner 控制的 opt-in 设置 [10]。
- **失败与恢复**：
  - 能力上限显式声明而不是失败后才告知：图像生成限额「每 24 小时 10 次」写在功能说明里 [10]。
  - 部分能力明确不支持离线使用（与 `references/cases/feedback-and-recovery.md` 的断网降级衔接）[8]。
- **值得学**：
  - 入口跟着用户操作走（空格、选区、斜杠），不为 AI 另造一个孤立的聊天面板。
  - `@` 提及作为显式上下文机制，比「AI 自己猜范围」可控。
  - 权限继承与「网页请求需确认」两个安全默认 [10]。
- **不该照搬**：
  - 跨应用全局快捷键依赖桌面客户端权限，Web 产品做不到。
  - 把企业搜索（连接 Slack/Drive）当成基础能力——它背后是连接器体系，起步阶段先做当前页面内 AI（判断）。

### v0：全栈生成应用的实时预览与部署出口

- **输入方式**：
  - 自然语言描述需求，官方定位「Ship features, refine designs, update copy, and create live prototypes, all with a prompt」[11]。
  - 多模态：结合浏览、调试与代码生成 [11]。
  - 技术栈有明确默认：Next.js、Tailwind、shadcn/ui [11]。
- **过程呈现**：
  - 文档明确「Real-time preview of your app, with visual progress indicators and rich UI feedback for all agent actions」——实时预览 + 每个 Agent 动作都有可视进度与反馈 [11]。
  - 这是「Agent 过程可见性」最直接的官方表述之一，可直接对照 `references/ai-product-ux.md` 模式 F。
- **结果的可操作性与可追溯性**：
  - 结果是一个可运行的应用，可继续用 prompt 迭代（改功能、调设计、改文案）[11]。
  - 出口直接通向部署：「Deploy to production immediately, or open a pull request for review」，一键部署到托管基础设施 [11]。
  - 支持接入自有 API 与数据库，产出不是玩具沙箱 [11]。
- **失败与恢复**：
  - 错误处理内建：「error fixing」由「intelligent diagnostics」承担，Agent 自诊断修复而不是把报错甩给用户 [11]。
- **值得学**：
  - 把「实时预览 + 每动作反馈」作为产品的核心承诺写进文档 [11]。
  - 给产出安排两个出口（部署 / PR），结果永远是可运行物而不是一段孤立的代码。
- **不该照搬**：
  - 深绑定特定部署栈与托管服务。
  - 「自动修错」没有展示诊断依据前不要让用户无感地接受修复（判断，该页未披露诊断过程的可见性）。

## 跨产品共性（判断，依据见上文各来源）

| 维度 | ChatGPT | Claude | Cursor | Copilot | Notion AI | v0 |
| --- | --- | --- | --- | --- | --- | --- |
| 大产出放在哪 | Canvas 独立窗口 [1] | Artifact 旁窗 [3] | 编辑器 diff [6] | 编辑器 diff [8] | 页面内就地 [10] | 实时预览应用 [11] |
| 过程可见性 | 承诺提升中 [1] | 实时更新 [3] | 实时 diff + Stop [6] | 流式编辑 + 命令审批 [8] | 未详细披露 | 逐动作进度反馈 [11] |
| 撤销与恢复 | 版本回退按钮 [1] | 编辑历史消息 = 分支 [3] | revert + 改计划重跑 [6] | 逐条 undo + 命令审批 [8] | 限额前置声明 [10] | 自动诊断修错 [11] |
| 上下文管理 | 记忆可查删关 [2] | 项目说明/知识分离 [5]；记忆按主题可编辑 [12] | 会话控噪 + @Chats [6] | `#` 变量 + 引用下拉 [7] | `@` 提及 [10] | prompt 直给 [11] |
| 输入结构化 | "use canvas" 触发词 [1] | 高亮定向编辑 [3] | Plan Mode 快捷键 [6] | `/`、`#`、`@` 三类语法 [7] | 空格/`/` 块/`@` 提及 [10] | prompt 直给 [11] |

- **产出不落回对话流**：ChatGPT Canvas、Claude Artifacts、v0 都把「大产出」放进对话之外的可编辑工作区（独立窗口 / 旁窗 / 实时预览）[1][3][11]——对话只承载讨论，产出承载迭代。
- **过程可见性是共同投入点**：Cursor 的实时 diff、Copilot 的编辑流与命令审批、v0 的逐动作进度反馈 [6][8][11]；OpenAI 在 Canvas 发布页直言要提升「编辑透明度」[1]。
- **撤销与分支先于确认**：Canvas 版本回退 [1]、Claude 编辑历史消息即分支 [3]、Cursor revert + 改计划重跑 [6]——成熟产品几乎不靠「二次确认弹窗」保护用户，靠的是随时可退。
- **上下文都是显式可管理的**：Copilot 的 `#` 变量与引用下拉 [7]、Claude 项目的说明/知识分离 [5] 与按主题编辑的记忆 [12]、Notion 的 `@` 提及 [10]、ChatGPT 记忆的查看与删除 [2]——「AI 用了什么上下文」永远给得出答案。
- **失败的边界公开写进文档**：Copilot 评审「看不到你的回复、可能重复评论」[9]、Claude 分享的信任警告 [4] 与「即使用户要求也不保存」的记忆红线 [12]、ChatGPT 记忆与删除解耦的说明 [2]——把已知局限写成文档而不是等用户踩坑。
- **能力都有容量与档位声明**：RAG 扩容与免费项目数 [5]、每 24 小时图像限额 [10]、AI Credits 按 prompt 计费 [8]——上限前置，而不是失败时才暴露。

### 上下文与记忆的三条路线：项目工作区、跨会话记忆、规则文件

- **解决什么问题**：「AI 记住什么」有三种产品化路线，选错路线会导致「它怎么知道这个」的失控感或「每次都要重新解释」的疲劳。
- **三条路线的产品证据**：
  - **项目工作区（显式组织）**：Claude Projects 把上下文分成「项目说明 + 项目知识」两类，用户显式上传与管理，对项目内所有会话生效 [5]。优点是范围清晰；缺点是要用户主动维护。
  - **跨会话记忆（自动积累）**：ChatGPT 记忆自动从聊天中提炼偏好与细节，可查看、单删、关闭、临时绕过 [2]；Claude 记忆按主题保存并可编辑，且划出「永不保存」的红线 [12]。优点是零维护；缺点是「记了什么」不直观，删除语义复杂（删聊天不删记忆 [2][12]）。
  - **规则文件（随代码走）**：Copilot 评审读 `.github/copilot-instructions.md`、`AGENTS.md` 与路径级 instructions [9]；Cursor 建议把规则与命令存进 git [6]。优点是规则进版本管理、团队共享；缺点是只适合代码场景。

| 路线 | 谁在用 | 用户要做什么 | 风险点 |
| --- | --- | --- | --- |
| 项目工作区 | Claude Projects [5] | 上传知识、写说明、选范围 | 维护成本；免费档位数量上限 [5] |
| 跨会话记忆 | ChatGPT [2]、Claude [12] | 事后查看/编辑/删除，或临时绕过 | 「删了还在」；红线要写进文档 [2][12] |
| 规则文件 | Copilot [9]、Cursor [6] | 在仓库里维护规则文件并提交 | 仅代码场景；指令分支口径（head branch）[9] |
- **取舍（判断）**：
  - 三条路线解决不同问题：规则文件定「怎么做事」，项目定「在哪个范围内做」，记忆定「用户是谁、偏好什么」——它们是互补而非互斥，但小产品先做项目工作区，因为它最可控、最好解释。
  - 自动记忆的最低门槛是四个操作：查看、单删、关闭、临时绕过（ChatGPT 的四件套 [2]）——缺任何一个都不要上记忆。
  - 记忆的红线要在文档里写死（Claude 的四类永不保存 [12]），不能只靠界面开关。
  - 所有路线共享同一个界面要求：回答里能回答「你用了什么」（引用下拉 [7]、来源说明 [10]）。



把上面的产品行为映射到 React + Ant Design 工作台，按投入顺序排：

1. **过程可见性先行**（对应 `references/ai-product-ux.md` 模式 A）：流式输出 + 「正在生成」状态 + 取消按钮；长任务用步骤计数进度 + 逐动作反馈（v0 的承诺 [11]、Copilot 的流式编辑 [8]）。组件层先查 Ant Design X 的现成组件再自研。
2. **产出与对话分离**：AI 面板里只放建议卡片（采纳 / 修改 / 丢弃三选），会落库的大产出进独立工作区（Canvas / Artifacts 的共同结构 [1][3]）；产出默认「建议态」视觉，采纳后才转正。
3. **随时可退**：产出带版本或快照（Canvas 版本回退 [1]、Claude 分支 [3]、Figma 非破坏恢复 [12，见 `references/cases/editors-canvases.md`]）；失败自动回滚 + 原地重试（机制见 `references/cases/selection-actions.md`，恢复体验见 `references/cases/feedback-and-recovery.md`）。
4. **上下文显式化**：`@` 提及或 `#` 变量式引用（Notion [10]、Copilot [7]）；回答区给「本次用了哪些来源/文件」的下拉（Copilot 的 Used n references [7]）；记忆做齐「查看 / 单删 / 关闭 / 临时绕过」四个操作（ChatGPT [2]、Claude [12]）——做不齐四个就先不做记忆。
5. **危险动作熔断**：写终端命令、删文件、对外发布这类动作逐条审批（Copilot 默认逐条批准 [8]）；对外产出带预览的确认（`references/ai-product-ux.md` 审批通道）。
6. **局限写成文档**：每个 AI 功能在帮助文档里写清「做不到什么、已知缺陷」（Copilot 评审局限 [9]、Claude 记忆红线 [12]）；界面内用常驻一句话提示补「结果可能不准确」。
7. **额度与成本放在动作旁边**：限额前置声明（Notion 的每 24 小时 10 次 [10]），用量按动作计费时在界面可见（Copilot 的 per-prompt 计费 [8]）；额度用尽转「说明 + 管理入口」而不是按钮消失，规则见 `references/ai-product-ux.md` 的长期使用一节。

## 什么时候不该照搬整段产品行为

- 各产品的「数字」（15 行触发 artifact [3]、10 次图像限额 [10]）都是各自服务能力与商业档位的决策，自研按自己的容量定并写进文档，不照抄（判断）。
- 编码 Agent（Cursor、Copilot）的 diff 审查面依赖 IDE 基础设施；通用 Web 工作台的对应物是「建议卡片 + 三选」，映射方法见 `references/ai-product-ux.md` 模式 B（判断）。
- 记忆（ChatGPT）与项目知识（Claude）是两条不同的上下文路线：前者跨会话自动积累、后者用户显式组织——先选一条做对，不要同时上（判断）。

## 来源

- [1] [doc] https://openai.com/index/introducing-canvas/ —— OpenAI Canvas 发布页：双通道触发（"use canvas" / 自动识别及 83%/94% 触发准确率、抑制误触发）、选中定向编辑与快捷项清单、代码快捷项、版本回退按钮、定向编辑 18% 提升、提升编辑透明度的承诺。
- [2] [doc] https://help.openai.com/en/articles/8590148-memory-faq —— OpenAI 记忆 FAQ：记忆可查看/删除/关闭、memory summary、删除聊天不删除已存记忆、Temporary chat 与 Unpersonalized 模式、可纠正错误记忆。
- [3] [doc] https://support.claude.com/en/articles/17153992-what-are-artifacts-and-how-do-i-use-them —— Claude Artifacts：独立窗口、超过 15 行触发、实时更新、直接编辑、类型清单、导出格式、编辑历史消息创建版本分支、Copy 复用。
- [4] [doc] https://support.claude.com/en/articles/9547008-share-artifacts —— Claude 分享 artifact：链接权限分级（免登录/需登录）、信任来源警告、共享存储与附件的敏感信息提醒。
- [5] [doc] https://support.claude.com/en/articles/9517075-what-are-projects —— Claude Projects：项目知识 + 项目说明两类上下文、跨会话生效、RAG 扩容、免费版 5 个项目上限。
- [6] [doc] https://cursor.com/blog/agent-best-practices —— Cursor 官方博客（Agent 最佳实践）：Plan Mode（Shift+Tab、计划为可编辑 Markdown 存 `.cursor/plans/`）、生成中 diff 与 Stop、Review → Find Issues、Agent Review 对比主分支、revert + 改计划重跑、会话控噪与 @Chats、worktrees 并行、Debug Mode。
- [7] [doc] https://docs.github.com/en/copilot/how-tos/copilot-in-your-ide/chat-with-copilot/chat-in-ide —— GitHub Docs Copilot Chat（IDE）：`/` 斜杠命令、`#` 上下文变量与 `#web`、`@` 参与者、行内聊天、插入/复制/预览交互、JetBrains working set 逐文件 Accept/Discard、「Used *n* references」引用下拉。
- [8] [doc] https://docs.github.com/en/copilot/how-tos/copilot-in-your-ide/use-copilot-agents/use-agent-mode —— GitHub Docs Agent 模式：自主多文件编辑与终端命令、默认逐条命令审批、编辑流式呈现并可 undo、中途 follow-up 纠偏、计划模式建议。
- [9] [doc] https://docs.github.com/en/copilot/how-tos/copilot-on-github/use-copilot-agents/copilot-code-review —— GitHub Docs Copilot 代码评审：默认 Comment 级评审不计入 Approve、可回复/resolve 的评论、一键应用建议与 Fix with Copilot、指令文件分层（copilot-instructions.md / AGENTS.md / 路径级）、读不到回复与重复评论的局限。
- [10] [doc] https://www.notion.com/help/notion-ai-faqs —— Notion AI FAQ：空格/选区//AI Block/全局快捷键的入口、@-mention 上下文、工作区引用与权限继承、网页请求确认设置、每 24 小时 10 次图像限额、反馈不用于训练与 opt-in 数据共享。
- [11] [doc] https://v0.app/docs/introduction —— v0 文档：prompt 驱动的全栈生成与多模态、实时预览与逐动作可视进度反馈、intelligent diagnostics 自动修错、一键部署或开 PR、接入自有 API 与数据库。
- [12] [doc] https://support.claude.com/en/articles/11817273-use-claude-s-chat-search-and-memory-to-build-on-previous-context —— Claude 聊天搜索与记忆：按主题自动保存与「remember this」显式保存、Manage 页可读/改/删、Pause 与 Reset 两档关闭、单对话关闭与 incognito、敏感话题默认不入记忆与四类永不保存、删除对话不删记忆条目。

## 未核实

- Perplexity 的来源引用呈现与 Pro Search 行为：perplexity.ai 在本机网络不可达，未核对一手来源，放弃该小节。
- ChatGPT / Copilot 的「回答可能不准确」警示专文：本轮打开的页面均未包含该表述（说明在各自文档的其他页面），未写成论断。
- Cursor 的 checkpoints（恢复 Agent 改动、不跟踪手动编辑、自动清理）细节：官方 docs 在本机被重定向到无法访问的宿主，仅核实了官方博客 [6]；checkpoints 相关论断未写入正文。
- ChatGPT Canvas 的流式输出细节：发布页未描述，未写入正文。
- GitHub Copilot 的准确率警示文案：本轮打开的三个 Copilot 页面均未含「回答可能不准确」类表述（相关说明在文档其他页面），未写成论断。
