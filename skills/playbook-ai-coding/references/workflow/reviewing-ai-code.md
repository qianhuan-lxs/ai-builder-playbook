# 评审 AI 生成的代码

> 解决什么问题：AI 生成的代码「能跑、像样、有毒」——局部正确但结构在腐化：过度抽象、静默降级、超范围改动。人肉逐行评审在高吞吐下必然失效，本篇讲 AI 代码的典型问题清单、人审检查表，以及如何把规则变成机器可检查项、用小步 PR 控制风险。
> 何时读：合并任何 Agent 产出的 PR 之前；为团队搭建 AI 代码质量门禁（分层 linter、CI 检查、评审流程）时。

## 1. 为什么不能只靠「看起来能跑」

- **LLM 自审不可靠**。让模型「自己再检查一遍」，得到的只是又一次随机抽样，不是确定性结论。CodeScene 的论点：Agent 输掉的地方往往不是写代码，而是跨会话维持结构质量；每次自审都是新抽样，能谈判的必须是确定性指标 [2]。
- **熵增速率变了**。OpenAI 的 agent-first 实验（约 5 个月、约 1500 个合并 PR、3 名工程师起步）发现偏差积累远快于人工时代，以至于要派后台 Agent 周期性扫描仓库偏差、自动开重构 PR——也就是清理「AI slop」[1]。产出速度乘上没人评审的部分，就是腐化速度。
- Birgitta Böckeler 把这类 harness 实践归成三类：context engineering（策展知识）、architectural constraints（LLM 与确定性 linter 双重执行）、garbage collection（周期性对抗熵增）[6]。一个可持续的评审体系三类都要有——本篇的检查表属于人审，机器门禁属于第二、三类。
- **测试不再是天然安全网**。人类工程师的代码至少有 CI 兜底；Agent 高产出的仓库如果测试本身被稀释（mock 掉被测行为、删断言），所有层同时失守（判断）。所以本篇把「测试真实性」放进检查表的最后一遍，它比风格问题重要一个量级。

## 2. AI 代码的典型问题

1. **过度抽象**：为单一用例搭三层接口、留五个扩展点。识别信号：接口只有一个实现、抽象层只做参数透传（判断：Agent 对「好工程」的模仿偏向可见的结构复杂度，而不是恰到好处的简单）。
2. **重复造轮子**：无视已有 helper，再写一个近似实现。识别信号：同名或近名工具方法在多个文件出现、行为有微妙差异——几周后仓库里出现三个「工具函数」，没人敢删（判断，属 AI slop 的常见堆积形态 [1]）。
3. **幻觉 API**：调用不存在或已废弃的方法/参数；被发现后不是改调正确 API，而是再生成一层包装把调用「修好」。识别信号：依赖树里没有的包、本地新出现的 util 类。
4. **静默降级**：失败路径 catch 之后返回默认值或空集合，界面看起来正常，数据已经错了。Agent 优化的是「别报错」，不是「如实失败」（判断）。
5. **吞异常**：catch 后 log 一句继续跑，错误码和 reason 不向上传播，调用方无从感知失败。
6. **无意义兼容层**：为「将来可能」预留的参数、配置分支、抽象基类——教科书式 YAGNI 违例，Agent 特别爱写（判断）。
7. **超范围改动**：顺手重构无关文件、统一无关格式、升级无关依赖。单个 diff 看都合理，合起来没人能审——这是 OpenAI 需要后台 Agent 做垃圾回收的主要输入 [1]。

判断：这些问题的共同根因有两条。其一，Agent 的目标函数是「让当前这轮 diff 通过」，没有「让仓库整体变好」；其二，上下文里没有写边界规则，它只能按训练数据里的通用惯例行事。两条都指向同一结论：规则要显式写出来，且尽量变成机器可检查。

## 3. 人审检查表

判断：先花一分钟做 triage 再决定评审深度——看 PR 尺寸、触及文件是否在声明的模块内、有没有附验收结果。三项都好的可以走快速通道（只读失败路径与红线）；任何一项存疑的走全流程。人的评审预算应该花在存疑的 PR 上。

拿到一个 Agent PR，按 diff 读三遍：

**第一遍读意图**

- PR 描述是否说清 what 与 why；触及文件是否超出声明的任务范围；
- 有没有「顺手」的改动混进来（格式化、重命名、依赖变更）。

**第二遍读结构**

- 新代码放对了层吗（对照仓库的分层规则，如 handler 不写业务查询）；
- 有没有绕过既有抽象另起炉灶；与既有逻辑重复了几处；
- 新增 helper 是消除了真实重复，还是只多了一层透传（判断：后者一律打回，这是最有效的反堆积准入规则之一）。

**第三遍读失败路径与安全**

- 每个 catch 都向上抛或显式处理了吗；HTTP 状态码和业务错误码是否如实表达失败；
- 测试是真断言还是恒真；有没有 mock 掉被测行为本身；
- 凭证有没有可能进日志和 URL；对象读写校验了归属吗；有没有用默认用户/默认权限兜底；
- 新增的输入有没有做校验与长度限制；出网点（新域名、新第三方调用）是否在声明范围内。

红线清单（碰到即打回，不进入讨论流程；判断，逐条对应第 2 节的失效模式与各来源的强制项）：

- 删除或空化了既有测试断言；
- catch 后既不 log、不 rethrow、也不设置错误码；
- 失败路径返回默认值掩盖错误；
- 引入新的外部依赖或出网调用而未在 PR 描述声明；
- 硬编码凭证，或把 token/Cookie 写进 URL、日志、localStorage；
- 混入任务范围之外的文件改动。

判断：检查表超过一页，评审者就不会执行。把能自动化的条目全部下沉给机器门禁（下一节），人表只留意图、边界和失败路径——这张表之所以能压到一页，前提是 linter 和 CI 已经把结构类问题拦在了前面。

评审意见本身也按 Agent 能执行的格式写（判断）：位置 + 规则 + 修复方法，和分层 linter 的报错同一结构。反例是「这里感觉有点绕」——Agent 无法执行感觉。

```text
# review comment 模板
位置：OrderService.java:88
问题：handler 直连 repository，违反分层规则（出处：AGENTS.md 依赖方向表）
修复：把查询下沉到 OrderQueryService；参考 docs/layering.md
```

## 4. 把规则变成机器可检查项

按投入产出排序（判断）：

1. **分层/依赖方向 linter**。OpenAI 的做法：固定分层（Types → Config → Repo → Service → Runtime → UI）由自定义 linter 校验依赖方向，并把修复指引直接写进报错信息——报错即文档，Agent 看到报错就知道怎么改 [1]。Java 生态用 ArchUnit 把同类规则写成单元测试（判断），例如：

```java
@ArchTest
static final ArchRule handlerNotQueryDb = noClasses()
    .that().resideInAPackage("..handler..")
    .should().dependOnClassesThat().resideInAPackage("..repository..");
```

失败输出也按「报错即文档」来写（判断，做法依据 [1]）：

```text
Rule violated: class web.OrderHandler depends on repo.OrderRepository
允许路径：handler -> service -> repository
修复方法见 docs/layering.md#handler
```

Agent 读到这段输出不需要人解释就知道怎么改——这是把修复指引写进报错的价值，也是它和普通 lint 输出的区别。

2. **确定性代码健康门禁**。CodeScene 在会话内、本机 CLI、PR/MR 三处强制 CodeHealth（1–10 分，25+ 静态因素聚合）检查；引用数据：39 个代码库的研究中健康代码缺陷少 15 倍、交付快 124%；5000 个真实程序上，AI 变更在不健康代码中失败率高至少 60%，多耗 35–45% token [2]。注意：阈值（如 ≥9.5 算 AI-ready）是厂商定义的复合分数，采纳前先在自己的仓库上校准（判断）。
3. **fitness functions 进 CI**。《Building Evolutionary Architectures》的框架：把要保护的架构特征写成可自动执行的适应度函数（依赖方向、复杂度上限、重复率、文件长度），挂进部署流水线，让架构治理随演化不劣化 [3]。门禁本身没必然用专门框架，一组脚本加 exit code 就是适应度函数的最小实现（判断）。
4. **硬约束交给 hooks / deny rules**。需要「保证生效」的规则（禁删测试、禁碰某些目录）不写提示词——Claude Code 官方明确规则文件只是上下文，deny rules 才在任何权限模式下生效 [7]。
5. **用指令文件定制 AI review**。按路径拆小规则文件（如只管 TypeScript 的规则）、祈使句、带示例；不放外部链接（reviewer 不会跟链接）；超过约 1000 行会失稳 [5]。适合把「本项目在意的模式」教给平台级 AI 评审。
6. **平台 AI review 当第一道筛**。Copilot code review 支持 ruleset 自动触发（PR 打开、draft 转 open、可选每次 push），多角度检查并给一键修复建议；但官方明确其非确定性本质，无 Actions 环境还会降级为有限 review [4]。判断：它能兜住常见模式问题，替代不了人对意图与边界的判断——把它当自动化 lint 的加强版，不当评审员。

门禁误报不要绕过（加豁免、临时调阈值），要么修规则要么修代码（判断）。绕过一次，规则在所有人眼里就变成「可以商量」，门禁的威慑力归零。确属规则过时的，先修规则再合，并把「为什么过时」写进规则文件的变更说明。

## 5. 小步 PR

- OpenAI 的合并哲学随吞吐调整：少阻塞门禁、短命分支 PR、**廉价修正贵等待**——修正成本低就让它重跑，不要排队等人裁 [1]。
- 为什么小步：人的评审注意力是固定预算，大 PR 的审查密度必然下降，问题从缝里漏过去（判断）；小步还有一个机器没有的好处——bad case 可以精确回滚，git 描述性提交让「撤掉这一个改动」成为可执行操作 [1]。
- 判断：一个 PR 应该能在十分钟内完成三遍式评审（第 3 节）；做不到就拆。拆法是按任务切片（一个任务一个 commit，粒度由规格驱动的 tasks 划定，见 spec-driven-development.md），而不是按文件切——按文件切的 diff 读不出意图。
- PR 描述本身按固定模板写（判断，配合第 3 节的三遍式）：

```text
## 做了什么
<一两句：解决什么问题>
## 为什么这么做
<备选方案与取舍，一句话级>
## 验收结果
<验收命令 + 运行输出摘要（含 exit code）>
## 范围声明
触及：a、b、c；未触及：d（理由）
## 风险与回滚
<哪类行为变了；回滚方式：revert 具体提交>
```

- 实操：Agent 无法把 diff 控制在任务范围内时，先回规格补「非目标」，而不是靠评审拦（判断）。

## 6. 三层组合

判断：可持续的体系是「确定性门禁 + Agent 互审 + 人类抽审」三层。分工与失效形态：

| 层 | 兜什么 | 失效时的表现 | 对策 |
| --- | --- | --- | --- |
| 确定性门禁 | 结构、依赖方向、复杂度、红线 | 规则过时导致误报 | 规则进版本管理，随架构演进修剪 |
| Agent 互审 | 常见模式问题、重复实现 | 抽样偏差，同一类问题漏放 | 人抽审校准，把漏放模式写进指令文件 |
| 人类抽审 | 意图、边界、安全、行为正确性 | 成为吞吐瓶颈 | 说明下两层没建够，回补门禁 |

人只审机器和 Agent 都审不了的东西，评审吞吐才跟得上生成吞吐。缺任何一层都会把压力推回最贵的那层。

## 7. 什么时候不用这么严

原型期和一次性脚本：跑通即合，别上分层 linter 和健康门禁。判断：门禁密度匹配「代码要活多久」——预计活过两周、会被别人改的代码才值得配置门禁；为一段三天后就会删的脚本搭 CI 治理是反向浪费。但要守住一条：原型代码转正（被别的功能依赖）的那一刻，门禁必须补齐——「以后再补」的债利滚利（判断）。

## 同技能内相关文件

- [spec-driven-development.md](spec-driven-development.md)：用规格与「非目标」从源头减少超范围改动。
- [evals.md](evals.md)：把验收从单次检查升级为可重复评测。
- [refactoring-and-anti-bloat.md](refactoring-and-anti-bloat.md)：已经堆起来的重复与死代码怎么清。
- verification-discipline.md：验证纪律与完成判定。
- agents-md-guide.md：把仓库规则写成 Agent 能读的文件。
- [ai-coding-sources.md](ai-coding-sources.md)：本篇来源的完整清单与摘要。

## 来源

- [1] Harness engineering: leveraging Codex in an agent-first world（OpenAI，2026-02-11）— https://openai.com/index/harness-engineering — [doc]
- [2] Why AI Coding Agents Need a Deterministic Code Health Gate（CodeScene，2026-09-15）— https://codescene.com/blog/deterministic-code-health-gate-for-ai-agents — [doc]
- [3] Building Evolutionary Architectures, Second Edition（Neal Ford、Rebecca Parsons、Patrick Kua、Pramod Sadalage，O'Reilly，2022-11）— https://nealford.com/books/bea2e.html — [book]
- [4] GitHub Copilot code review（GitHub 官方文档）— https://docs.github.com/copilot/concepts/agents/code-review — [doc]
- [5] Unlocking the full power of Copilot code review: Master your instructions files（GitHub Blog，2025-11-14）— https://blog.github.com/ai-and-ml/github-copilot/unlocking-the-full-power-of-copilot-code-review-master-your-instructions-files/ — [doc]
- [6] Harness Engineering - first thoughts（Birgitta Böckeler，martinfowler.com，2026-02-17）— https://martinfowler.com/articles/exploring-gen-ai/harness-engineering-memo.html — [doc]
- [7] Best practices for Claude Code（Claude Code 官方文档）— https://code.claude.com/docs/en/best-practices — [doc]
