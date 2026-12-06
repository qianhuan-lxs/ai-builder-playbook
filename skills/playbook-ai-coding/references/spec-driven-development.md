# 规格驱动开发：先让 Agent 理解对，再让它写对

> 解决什么问题：Agent 的执行能力远强于意图理解能力——一句话需求进去，得到一个「能跑但不是你要的」实现，返工成本远高于先写规格。本篇讲 brainstorm → spec → plan → implement → verify 工作流、规格粒度、可判定验收标准的写法，以及两套可复用范本（GitHub Spec Kit 与 obra/superpowers）的取舍。
> 何时读：开发新功能、修复杂 bug、把模糊想法变成可执行任务时；评估要不要为团队引入规格驱动流程时。

## 1. 为什么先写规格再写代码

传统开发里 spec 常被当成文档仪式，写完就过期。Agent 时代它的地位变了：**规格是执行输入**，模型照着它写代码，规格的精度直接决定一次通过率（判断）。

- 修正成本随阶段递增：对话里改意图 < 规格里改意图 < 代码里改意图 < 线上改行为（判断）。规格阶段的修改是纯文本编辑，是整条链里最便宜的修正点。
- Claude Code 官方最佳实践给出的做法是两段式：先让 Claude 访谈你、写出 SPEC.md，再开一个新会话照规格实现——刻意隔离「想清楚」和「动手」两个阶段 [3]。开新会话还有个附带好处：实现者不会带着 brainstorm 过程中的错误假设（判断）。
- 反面同样成立：**规格不是免检通行证**。规格本身会错，审规格仍然是人的工作；一份没被人读过的规格只是把误解提前写了下来（判断）。garbage in, garbage out 在这里照常生效。

## 2. 五阶段流程

各阶段的产物、主导方和通过判定：

| 阶段 | 产物 | 谁主导 | 通过判定 |
| --- | --- | --- | --- |
| brainstorm | 意图、边界、非目标 | Agent 提问，人回答 | 人确认「它理解的就是我要的」 |
| spec | 规格文件（what & why + 验收标准） | Agent 写，人审 | 每条验收标准可判定（见第 4 节） |
| plan | 技术方案 + 触及文件清单 + 任务拆分 | Agent 写，人审 | 达到「初级工程师能照做」的信息量（见第 3 节） |
| implement | 代码，一个任务一个 commit | Agent | 每个任务的验收通过 |
| verify | 跑验收测试/脚本 | 机器为主，人抽查 | 全部绿 + 人复核意图 |

两套范本都强调前两个阶段的人参与：superpowers 的 brainstorming skill 是「先逼出意图并分块给出规格」，设计要经过签核（sign-off）才进入实现计划 [2]；Spec Kit 的每一步产出 Markdown 工件、显式喂给下一步，工件就是人审的抓手 [1]。

verify 阶段要区分「验收通过」和「实现正确」：验收命令只覆盖写下的判定点，判定点之外的行为回归靠人抽查——这是机器替代不了的部分（判断）。

brainstorm 阶段 Agent 该问的问题清单（判断，围绕意图与边界设计）：

1. 这个功能的用户是谁？他们现在怎么绕过这个问题？
2. 成功长什么样——有没有一个可以当场演示的场景？
3. 明确不做什么？（逼出非目标，这是后续反超范围改动的依据）
4. 会和哪些既有行为交互？动了它们谁会坏？
5. 有没有硬约束（性能、兼容、合规、不能动的模块）？
6. 你验收时会跑什么命令、做什么操作来判定通过？

问完这六个问题，spec 的骨架（目标、非目标、交互面、约束、验收）就已经成形，剩下的写作可以完全交给 Agent。

工件要落盘到约定位置，任何 agent、任何会话都能续接（判断；工件化思想来自 Spec Kit [1]）：

```text
specs/
  cancel-stale-orders/
    spec.md        # what & why + 可判定验收
    plan.md        # 技术方案、触及文件清单、任务拆分
    tasks.md       # 每任务一行：描述 + 验收命令
    verify.log     # 每轮验收的运行记录
```

新会话接手时读这四个文件即可恢复全部状态——这正是 context-engineering.md 里「结构化笔记」在规格工作流中的具体形态。

## 3. 规格写到什么粒度

- **spec 写 what 和 why，不写 how**。怎么实现是 plan 的事。Spec Kit 把 specify 和 plan 拆成两步正是这个分工 [1]；混在一起的结果是审阅者同时校验需求和技术方案，两头都审不细。
- **粒度基准**来自 superpowers 的写计划标准：详尽到「一个热情但品味差的初级工程师也能照做」[2]。把它当信息量的下限测试，不是文风建议——凡是含糊到初级工程师会自由发挥的地方，就是 Agent 会自由发挥的地方。
- **但不要写到伪代码级**。计划把每一步都定死，等于放弃了 Agent 在实现层面找到更优路径的可能，也让计划维护成本暴涨（判断）。留给实现层的自由度用验收标准兜底。
- **非目标（not goals）必须写**。Agent 超范围改动的最大来源是没人告诉它边界在哪（判断）。「本次不做国际化」「不改无关文件的格式」这类一句话边界，比事后评审拦截便宜得多。

task 拆分的经验规则（判断）：每个任务独立可验收（不依赖「另一个任务做对」才能判定）；任务间的接口先于实现固定下来（先定接口签名再填实现）；第一个任务选「最薄的一条竖切」，尽早暴露集成风险。

粒度自查三问（判断）：换了一个人来执行，会做出不同的东西吗（会 → 信息不够）？审计划的人能指出每一步「为什么这么做」吗（不能 → 方案没讲清）？六个月后重读，还能判断当时的决定是否仍然成立吗（不能 → 缺了关键前提）？

spec.md 最小骨架（判断，各字段与第 2、4 节对应）：

```markdown
# <功能名>

## 目标
<一句话：谁用它解决什么问题>

## 非目标
- <明确不做的 1-3 条>

## 交互面
<触及哪些既有行为/接口，谁会受影响>

## 约束
<性能、兼容、安全等硬约束>

## 验收标准
- [ ] <可判定条目，附判定命令>
- [ ] <反例路径：什么情况不该发生>

## 开放问题
<未决定的事项与默认取向>
```

## 4. 验收标准怎么写才可判定

OpenAI 的 harness engineering 把工程师的日常概括为「把用户反馈翻译成验收标准、验证结果」[4]。可判定的操作定义来自 Anthropic 的 evals 指南：**两名领域专家能对结果得出一致的 pass/fail** [5]。达不到这个标准的就是愿望，不是验收。

| 模糊写法 | 可判定写法 |
| --- | --- |
| 「性能要好」 | 「10 万行数据下列表页 P95 < 300ms（附测量命令）」 |
| 「错误要处理」 | 「传不存在的 id 返回 404，响应含 code 与 reason 字段」 |
| 「界面保持一致」 | 「删除成功后列表不再包含该行；刷新后仍不存在」 |
| 「代码要健壮」 | 「mvn test 全绿；新增逻辑有对应单测且覆盖失败路径」 |
| 「幂等」 | 「同一请求重放两次，第二次返回与第一次相同的结果，库里只有一条记录」 |

翻译成可判定的三个手法（判断）：**量化**（有数字、有测量命令）；**可复现**（给定同样的输入任何人能得到同样结果）；**包含反例路径**（不仅写「应该怎样」，也写「什么情况不该发生」——幂等、权限、空值）。每条验收标准最好能映射到一个命令、一个测试或一个断言；映射不了的部分（视觉、手感）显式标注「人工验收步骤」，不要假装它可判定。

一个自检方法：把验收标准读给另一位工程师听，让他只凭文字判定一个已知的好结果和一个已知的坏结果——两次都判对，这条验收才算可判定（判断）。可判定性是后面 evals 体系的地基，见 evals.md。

## 5. Spec Kit 与 superpowers 对照

两套可复用范本，同一种思想（先写人可审阅的规格与计划，再让 Agent 执行），两种载体：

| | github/spec-kit | obra/superpowers |
| --- | --- | --- |
| 形态 | CLI + 斜杠命令（specify、plan、tasks、implement 等） | 纯 skills 链，按情境自动触发，不绑定特定 CLI |
| 许可证 | MIT [1] | MIT [2] |
| 主流程 | constitution（项目原则，一次）→ specify → plan → tasks → implement → converge 循环至收敛；clarify、checklist 作补充 [1] | brainstorm → 设计签核 → 详尽实现计划（强调 TDD、YAGNI、DRY）→ subagent 逐任务执行并逐一 review → 分支收尾（验证后合并/PR/丢弃）[2] |
| 可选扩展 | bug fixing（assess → fix → test，产出 verified/partial/failed 结论）；idea assessment（go/clarify/stop 决策）[1] | verification-before-completion、systematic-debugging 等配套技能 [2] |
| 集成面 | 官方支持 43 种 agent 集成 [1] | README 宣称支持 Claude Code、Codex、Cursor、Gemini CLI、Copilot CLI 等多种 harness [2] |
| 强项 | 工件格式统一，任何 agent 任何会话都能续接；constitution 把项目级原则固化为流程输入 | 摩擦小；TDD 内建；证明规格驱动不必依赖某个 CLI 的命令体系 |
| 代价 | 仪式感重，小改动开销大；converge 的「收敛」判定依赖实现质量，规格驱动不自动等于高质量 | 依赖 skill 触发的可靠性；没有跨团队统一的工件格式，协作契约弱 |

判断：多 agent、多人协作选 Spec Kit——工件就是合同，谁都能接手；个人或小团队、已经在深度使用 skills 的选 superpowers——流程跟着行为走，阻力最小。判断：constitution 是 Spec Kit 最值得单独借鉴的一件：写三五条项目级永久原则（例如「所有写路径必须校验资源归属」「新接口必须有可判定验收」「不为旧字段加兼容层」），让每个规格从它出发、与它冲突时以它为准——等价于给所有任务预置了一份裁决规则，对应 context-engineering.md 里的常驻上下文层。

判断：两套范本背后是同一组不变量——意图先于实现（brainstorm/spec 前置）、工件先于会话（状态在文件里不在聊天里）、验收先于完成（verify 有独立地位）。将来无论工具怎么变，先迁移的是这三条，而不是具体命令名。

## 6. 什么时候不需要这么重

- **小改动**：改文案、调参数、单函数修复——直接干，验收就是测试通过。走五阶段的开销大于风险。
- **探索性原型**：目标是「学到东西」，规格写在学到东西之前是浪费。先验证可行性，可行之后再回头补规格；不可行就丢弃，规格也不欠着。判断：原型的「规格」可以缩成一条——「这个实验能证明什么就留下、证明不了什么就放弃」，写下来防止事后把失败解释成成功。
- **复杂 bug 修复**走一个压缩版三步（对应 Spec Kit 的 bug 扩展 assess → fix → test [1]）：assess——先复现并写下根因证据（日志、调用链），根因未确认不动代码；fix——最小修复，带上「故意复现一次失败」的测试；test——跑全量验收并记录结论。判断：bug 修复最容易跳过的就是 assess，而 Agent 在没有根因证据时会「猜一个原因改一版」，这是最常见的无效循环。
- 这不是本篇的让步，而是 Spec Kit 自己的设计：它把 bug fixing 和 idea assessment 做成**可选**扩展，主流程留给新功能开发 [1]——流程作者自己承认了「流程重量要匹配任务重量」。
- 判断：一个可用的阈值是「预计触及超过三个文件、或引入新对外接口」就走完整流程；低于它就轻量两件套——两三句话说清意图 + 一条可判定验收。判断「走不走全流程」的时间盒是一杯咖啡：如果说不清这个任务的验收标准是什么，那就不是小改动，老老实实回到 brainstorm（判断）。

## 7. 与 OpenSpec 增量规格的关系

上面两套范本解决「单个功能从意图到验收」的纵向流程；OpenSpec 代表另一个补强方向：把规格按「增量」组织、把流程 CLI 化，让规格文件随代码一起演进，而不是一次性文档。做法与目录约定见 openspec-patterns.md。

## 延伸阅读

- 《Exploring Gen AI》系列，Birgitta Böckeler（martinfowler.com）——对 AI 开发工作流的持续独立观察。

## 同技能内相关文件

- [context-engineering.md](context-engineering.md)：brainstorm 前该给 Agent 准备什么上下文。
- [reviewing-ai-code.md](reviewing-ai-code.md)：implement 产出的评审。
- [evals.md](evals.md)：验收标准升级为可重复评测。
- openspec-patterns.md：规格的增量组织与 CLI 化流程。
- [ai-coding-sources.md](ai-coding-sources.md)：本篇来源的完整清单与摘要。

## 来源

- [1] github/spec-kit（GitHub 开源仓库，MIT）— https://github.com/github/spec-kit — [oss]
- [2] obra/superpowers（GitHub 开源仓库，MIT）— https://github.com/obra/superpowers — [oss]
- [3] Best practices for Claude Code（Claude Code 官方文档）— https://code.claude.com/docs/en/best-practices — [doc]
- [4] Harness engineering: leveraging Codex in an agent-first world（OpenAI，2026-02-11）— https://openai.com/index/harness-engineering — [doc]
- [5] Demystifying evals for AI agents（Anthropic Engineering，2026-01-09）— https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents — [doc]
