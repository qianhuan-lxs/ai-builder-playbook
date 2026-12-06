# 上下文工程：把 context window 当稀缺资源管理

> 解决什么问题：模型一次能「看见」的 token 有上限，且注意力质量随长度衰减。把整个仓库、大段文档、整段聊天历史一股脑塞进上下文，是 Agent 长任务质量崩坏的第一根因。本篇讲怎么把上下文当预算管理：什么常驻、什么按需加载、什么隔离出去。
> 何时读：给 Agent 派任务前决定「喂什么材料」时；搭建 skill、规则文件、记忆文件等长期机制时；Agent 在长会话中忘约束、答非所问、越跑越差时。

## 1. 为什么上下文是稀缺资源

Java 后端工程师可以这样类比：context window（模型单次推理能看见的全部 token）像一台固定容量的机器，而它的有效容量远小于标称容量。

- **context rot**：Anthropic 借助 context rot 研究指出，注意力质量随上下文变长而衰减，上下文必须当作边际收益递减的有限资源 [1]。塞进去的多 ≠ 用得上的多。
- **成本与延迟随 token 线性上涨**：即使窗口装得下，每次调用都在为全部 token 付费、付出推理时延（判断）。
- **窗口尺寸本身不是稳定预算**：不同模型、不同运行模式的可用上下文不同，按「当前环境的最小值」做规划，不要按上限（判断）。
- 因此 Anthropic 把 context engineering 定义为「推断时策展最优 token 集合」——重点不是把更多信息塞进去，而是让更高信号的信息留下来 [1]。

这个定义决定了后面所有手段的取舍方向：**每一次向上下文写入内容，都应该有预算理由。** 和做容量规划一样，先算账（这次任务真正需要什么），再扩容（还缺什么），而不是无上限地堆。

## 2. 渐进式披露：按需加载是第一手段

渐进式披露（progressive disclosure）的思路是：启动时只加载最小元数据，任务匹配后才加载正文，用到时才读细节。Agent Skills 规范把它做成了标准三级加载 [2]：

1. 启动时只预载每个 skill 的 `name` + `description` 元数据；
2. 判断与当前任务相关后，才读 SKILL.md 正文；
3. 正文指向的 `references/`、`scripts/`、`assets/` 按需再读。

这样设计的结果是：skill 可以捆绑的上下文量「近似无上界」[2]——因为绝大多数内容根本不常驻。

配套的检索方式是 just-in-time（用时才取）：上下文里只保存文件路径、查询语句这类轻量标识符，运行时才取数据本体 [1]。类比后端：存外键，不把整行数据拷进内存。落到派活上，就是给路径和命令，不给内容——「读 docs/error-codes.md 再处理错误」优于把错误码表全文贴进 prompt。

仓库层面同理。OpenAI 的 harness engineering 实践用约 100 行的 AGENTS.md 充当目录（原文强调它是 map，不是一千页的说明书），细节下沉到结构化的 docs/ 目录，由 CI linter 和后台 agent 保持文档与代码同步 [3]。判断：这条「目录 + 正文」结构对任何规模的仓库都成立——规则文件本身也应该渐进披露。

把这个原则映射到日常会用到的各类机制上，各自的定位就清楚了：

| 机制 | 加载时机 | 该放什么 | 不该放什么 |
| --- | --- | --- | --- |
| 任务简报 | 派活时一次性 | 命令、验收、边界、坑 | 与本任务无关的文档 |
| 规则文件（AGENTS.md 等） | 常驻 | 硬命令、红线、目录地图 | 长篇说明（给路径即可） |
| SKILL.md 正文 | 任务匹配时 | 判断流程、文件索引 | 专题细节 |
| references、docs | 需要时 | 专题细节 | —— |

**何时不该按需加载**：硬命令和红线（构建/测试命令、安全禁止事项）必须常驻。按需加载的内容有可能没被加载——一条「可能缺席」的规则等于没有（判断）。规则文件的分层写法见 agents-md-guide.md。

## 3. 长任务的三种手段

长会话跑着跑着「失忆」，Anthropic 给出三条技术路线 [1]，按任务形态选型：

| 手段 | 机制 | 适用场景 | 代价与注意 |
| --- | --- | --- | --- |
| compaction（压缩） | 把历史对话压缩成摘要后继续会话 | 来回对话型的长任务 | 摘要可能丢关键约束；compact 后要重读关键文件（规则文件、当前目标） |
| 结构化笔记（记忆文件） | 把状态写入固定文件，新会话从文件恢复 | 里程碑式迭代、跨会话任务 | 文件会腐烂，需要维护纪律；记什么、不记什么要有约定 |
| 子代理隔离（sub-agent） | 子 agent 用干净窗口做检索和试验，只回传摘要 | 可并行的调研、噪声大的探索 | 摘要有信息损耗；编排复杂度更高 |

选型口诀：对话越像「开会讨论」用 compaction，越像「分阶段施工」用记忆文件，越像「派组员调研」用子代理（判断，机制依据 [1]）。

Anthropic 给子代理的参考量级：子上下文里做全量搜索，只回传 1000–2000 token 的摘要 [1]。这相当于把「脏活」的 token 消耗隔离在主窗口之外。子代理的分工示例（判断）：

| 派给子代理的事 | 为什么要隔离 | 回传什么 |
| --- | --- | --- |
| 全库检索「哪些地方调用了 X」 | 结果集大、噪声高 | 命中清单 + 一句话结论 |
| 试用三种修复方案 | 中间产物脏、失败尝试多 | 选中的方案与理由 |
| 通读第三方文档 | 文档量远超主窗口预算 | 与本任务相关的 API 摘要 |

compaction 触发后，把一份固定的「必读清单」重新载入主上下文（判断，依据是压缩会丢细节 [1]）：项目规则文件；当前任务的目标与验收标准；进度文件里「已验证通过」的最新状态；本任务的禁区（不许改的目录、不许动的测试）。

Anthropic 同时强调总原则：**用能工作的最简方案** [1]。三件套都是用成本换可靠性，不是默认全上——单会话能完成的任务不需要任何一件。

工程化印证来自 Google ADK 的生产架构：把上下文拆成四层——Working context（单次调用视图）、Session（持久事件日志）、Memory（可检索的长期知识）、Artifacts（命名版本化的大文件）；压缩在 Session 层异步进行，大文件卸载到存储只留轻引用，稳定前缀保持不变以维持 prompt cache 命中，多 agent 交接时用 include_contents 控制新 agent 能看见什么，并把上一个 agent 的话改写成「[For context]」叙述防止归属混淆 [5]。概念可迁移到任何系统，实现绑定 ADK 生态、不可照搬。

落到编码 agent 的长任务，Anthropic 的 harness 实践把「结构化笔记」具体化：固定的进度文件 + 以 JSON 存储的特性清单（每项带 passes 字段，选 JSON 是因为模型较不易随手覆写）+ 每个会话先读 git log 与进度文件再动手 [7]。验证纪律部分展开见 verification-discipline.md。

跨会话记忆文件的分层设计（哪些文件、谁来写、何时加载、如何防腐）见 project-memory-and-code-map.md，本篇不重复。

## 4. 任务开始前：该给什么，不该给什么

**该给**（判据：模型从仓库里推不出来、或推出来代价高的信息）：

- 构建、测试、lint 命令——跑错命令是最大的时间黑洞；
- 本任务的验收标准，写成可判定的形式（见 spec-driven-development.md）；
- 触及模块的边界规则（依赖方向、禁改区）；
- 关键文件的**路径**而不是内容——让 agent 自己按需读；
- 项目特有的坑：错误码语义、隐性约束、历史决定。

**不该给**：

- 整个仓库或大段源码。Agent 有读文件的工具，整仓塞入既超预算又制造 context rot（判断）；
- 与本任务无关的历史聊天记录——聊天记录不是记忆载体，会话结束即消失，下个会话拿不到（判断，机制层面的替代见第 6 节）；
- 长篇架构论文。给文档路径，让 agent 需要时再读 [3]；
- 与规则文件重复的内容。规则文件超长本身会降低遵从度：Claude Code 建议每个规则文件 200 行以内、只写模型读仓库看不出来的事实 [4]；Copilot 的经验是超过约 1000 行指令会引发不一致行为 [8]。

一个可复制的任务简报模板，字段与上文「该给」清单一一对应（判断）：

```text
任务：在订单服务新增「取消超时未支付订单」的定时任务
命令：mvn test（验收）；mvn -pl order-service spring-boot:run（本地起服务）
验收：
  - 下单后满 31 分钟的未支付订单状态变为 CANCELLED，不满 30 分钟的不动
  - 同一批次重复执行不产生重复取消（幂等）
边界：只动 order-service 模块；不修改支付回调代码；不新增依赖
背景：支付回调会写 paid_at，取消逻辑必须跳过已支付订单（历史 bug #482 的教训）
关键路径：order-service/src/main/java/.../schedule/
```

简报里的每一行都应该能回答「为什么是它进上下文」；答不上来的行删掉（判断）。判断：拿不准时先少给，跑一轮看它缺什么再补——上下文可以加，塞进去的噪声却拿不走。这是「按需加载」在派活环节的应用：简报是最小起点，缺口用一轮迭代补齐，比预防式全给便宜。

## 5. SKILL.md 与 references 的分层

Agent Skills 格式是渐进披露的标准化落地，本仓库（playbook-ai-coding）即按此组织 [2]：

- frontmatter 只写 `name` 和 `description`。这是启动时唯一常驻的部分，description 决定 agent 会不会想起这个 skill，要写「做什么 + 什么情况下用」并带触发词；
- SKILL.md 正文只放「何时用 → 判断流程 → 该读哪个文件」，不堆细节；
- 细节按主题拆到 `references/`，一个文件一个主题，文件开头用三五句话写清「解决什么问题、何时读」，让 agent 不读全文也能决定要不要加载；
- 可执行校验放 `scripts/`，用 exit code 给出可判定结果；模板放 `assets/`。

判断：一条内容放正文还是 references，判据是使用频率与普适性——每个任务都要的进正文，偶尔要的按主题进 references。这和写代码时「热路径内联、冷路径下沉」是同一件事。判断：references 的文件名就是 API——命名要能从名字推断主题（如 context-engineering.md、evals.md），agent 靠元数据决定加载什么时，名字是第一信号。反例：把某个专题的全部细节塞进 SKILL.md 正文，结果是每次触发这个 skill 都要付全部 token 成本，分层失效（判断）。

## 6. 常见错误

1. **一次塞进整个仓库**。以为「多给总没错」，实际制造 context rot，模型在噪声里找不到约束 [1]。正确做法：给地图（目录结构、关键路径），让 agent 按需读文件。
2. **靠聊天记录当记忆**。会话一关全丢；下个会话要么从头再来，要么把上会话记录全文粘贴——后者把噪声和过时结论一起带进来。跨会话状态应写入固定的记忆文件。手工维护的记忆层（如 Cline Memory Bank 的六文件结构）依赖每任务全量重读，token 代价高 [6]；趋势是索引 + 按需加载，如 Claude Code 的 auto memory：只加载 MEMORY.md 索引的前 200 行（25KB 上限），主题文件按需再读 [4]。
3. **规则文件当论文写**。超过建议长度后遵从度下降（Claude 建议 200 行内 [4]，Copilot 经验约 1000 行以上失稳 [8]），且稀释关键约束的信号。
4. **把硬约束寄托在提示词上**。Claude Code 官方明确：CLAUDE.md 这类规则文件是上下文，不是强制配置；需要「保证生效」的约束应使用 hooks / deny rules [4]。规则文件的定位详见 agents-md-guide.md。
5. **compaction 后不恢复关键文件**。压缩摘要丢掉的恰恰是长约束和验收标准，压缩后应把「compact 后必读」清单重新载入（判断，做法依据 compaction 机制 [1]）。
6. **子代理回传全文**。子代理的价值在于隔离，回传全文等于白隔离——只回结论、摘要与关键路径 [1]。
7. **给 Agent 的材料里混入过时结论**。贴进上下文的旧方案、已废弃的接口说明会被当作现行事实执行（判断）。给材料前先确认它仍是当前做法；不确定的标注「仅作参考，以代码为准」。

## 7. 什么时候不需要这些

单文件小改动、上下文明显够用的任务，直接派活，不需要任何机制。判断：机制为规模服务——当「重读一遍材料」的成本开始高于「维护一套加载机制」的成本时才建机制。Anthropic 的「最简方案」原则在这里同样适用 [1]：compaction、记忆文件、子代理、skill 分层，每一件都是为了解决已经出现的具体问题，不是提前架构。

一个自检问题：这套机制上个月拦截了什么真实问题？答不出来就先拆掉它。升级顺序参考（判断）：先出现重复劳动（每次都要向 Agent 解释同样的规则）→ 写进规则文件；规则被违反 → 升级为可执行检查；同类检查跑得越来越频繁 → 固化成脚本进 CI。机制沿着「提示 → 规则 → 代码」单向升级，很少需要反向降级。

## 一页速查

- 常驻：规则文件（短、硬命令、红线）；
- 按需：references、docs、文件路径；
- 隔离：子代理跑脏活，只回摘要；
- 跨会话：记忆文件，不靠聊天记录；
- 压缩后：重读必读清单；
- 派活：简报模板起步，缺什么补什么。

## 同技能内相关文件

- agents-md-guide.md：规则文件（AGENTS.md / CLAUDE.md）怎么写、怎么分层。
- project-memory-and-code-map.md：跨会话记忆与代码地图的设计。
- verification-discipline.md：长任务的验证与完成判定。
- [spec-driven-development.md](spec-driven-development.md)：任务开始前的规格准备。
- [evals.md](evals.md)：把「可运行检查」升级成系统化评测。
- [ai-coding-sources.md](ai-coding-sources.md)：本篇全部来源的清单、摘要与待核实项。

## 来源

- [1] Effective context engineering for AI agents（Anthropic Engineering，2025-09-29）— https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents — [doc]
- [2] Equipping agents for the real world with Agent Skills（Anthropic，2025-10-16）— https://www.anthropic.com/research/equipping-agents-for-the-real-world-with-agent-skills — [doc]
- [3] Harness engineering: leveraging Codex in an agent-first world（OpenAI，2026-02-11）— https://openai.com/index/harness-engineering — [doc]
- [4] How Claude remembers your project（Claude Code 官方文档 Memory）— https://code.claude.com/docs/en/memory — [doc]
- [5] Architecting efficient context-aware multi-agent framework for production（Google Developers Blog，2025-12-04）— https://developers.googleblog.com/architecting-efficient-context-aware-multi-agent-framework-for-production — [doc]
- [6] Memory Bank（Cline 官方文档）— https://docs.cline.bot/prompting/cline-memory-bank — [doc]
- [7] Effective harnesses for long-running agents（Anthropic Engineering，2025-11-26）— https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents — [doc]
- [8] Unlocking the full power of Copilot code review: Master your instructions files（GitHub Blog，2025-11-14）— https://blog.github.com/ai-and-ml/github-copilot/unlocking-the-full-power-of-copilot-code-review-master-your-instructions-files/ — [doc]
