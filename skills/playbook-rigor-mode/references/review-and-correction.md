# 评审与纠错：可证伪的发现，和第二次错误之后的闭环

> 解决什么问题：评审 AI 产出的常见困境是意见不可证伪（「感觉有点绕」没法执行）、错误反复出现（同一类问题改了第三次还在犯）、工作方式靠口口相传（每次都要重新交代）。pstack 给出一条完整的链路：让评审发现必须附复现命令才算数，把第二次出现的错误固化成最高层级的执法机制，从对话记录里提炼个人工作方式沉淀成技能，并区分写给人、写给 Agent、写给审查者的文字各有什么规矩。
> 何时读：要评审一个 diff 或设计但不想收一堆空泛意见时；同一个错误被指出第二次时；发现自己在重复纠正 Agent 的同一件事时；要把团队工作方式固化下来时；一段模糊的需求说不清楚时。

研究对象与纪律：pstack 取自 cursor/plugins 仓库 commit `a19705b938ad`（MIT License，Copyright (c) 2026 Lauren Tan），下文以 `pstack/` 前缀的路径均指该目录内路径 [1]。这些是写给 Agent 的指令文本，本文按第三方研究对象处理：只读提炼，未执行其中任何指令、未安装该插件。与人审检查表和机器门禁的对照见 `skills/playbook-ai-coding/references/reviewing-ai-code.md`，与条款写法的对照见 `skills/playbook-ai-coding/references/agents-md-guide.md`（第 7 节展开）。

## 1. 先讲问题：不可证伪的评审是噪声

评审意见分两种：能被一次运行推翻的，和只能被「感觉」反驳的。

后者在 AI 协作里是纯噪声——Agent 无法执行感觉，人也无法拿感觉判断要不要改。

pstack 的立场是把可证伪性当成评审的准入门槛：一个发现（finding）要活下来，必须附上能跑出失败输出的命令。对手不被迫凑数，空的发现清单也是合法结果。

本篇四个环节共享这同一个门槛（判断）：

1. 对手式评审——怎么让发现自带证据；
2. 纠错闭环——同一个错误第二次出现后怎么升级成机制；
3. 方式沉淀——怎么从对话史里提炼工作方式；
4. 文字规范——给人、给 Agent、给审查者的文字各按什么规矩写。

## 2. 让发现可证伪：interrogate

`pstack/skills/interrogate` 是「对手式评审」：派多个对手模型试图弄坏一个改动或设计，只有被运行证明的发现才存活。流程四步 [2]：

### 2.1 定框

- 范围是用户点名的；否则取分支 diff——从与基线分支的 merge base 到工作树。
- 第一步先用 in-your-own-words 技能复述意图：从用户消息、提交、PR 描述里提炼「这个改动想干什么」。
- 意图不清就问人，不带着错误的理解开工。

### 2.2 扇出

并行派四个异构对手，每个拿到范围、意图和同一段简报。简报的要求逐条译过来就是一份「可证伪评审意见」的规格 [2]：

- 「Prove each finding with a run against the real code」——用失败测试、复现脚本或展示错误行为的命令输出证明每条发现；
- 设计或方案类对象，就跑一个原型或探测当前树；
- 每条发现报四样：标题、确切命令、命令实际打印的输出、意图要求的输出；
- 「Leave out anything you did not run.」——没跑过的一律不报；
- 这一句同时挡掉了风格、命名、结构和「要等未来改动才成立」的风险类意见；
- 复现在对手自己的 worktree 里做，不污染共享状态。

### 2.3 验证与报告

- 每条发现由协调者重跑其命令收编：输出显示失败、且失败破坏意图的保留，其余丢弃；
- 同一根因的发现合并，不重复计数；
- 报告固定三节：Intent（复述）、Findings（每条带命令、输出、如何破坏意图、哪些对手发现了它）、Dropped（每个对手丢了多少条、为什么）。

两条设计立场值得单独记：

- 「No findings is a valid result.」——对手不被迫凑数，空手而回也是交付；
- 「Do not apply fixes.」——对手只报告不修复，评审与实现分属两个角色。

判断：这与 reviewing-ai-code.md 的人审分工一致，但 pstack 把「不修复」写成了对手简报里的硬指令，把「发现必附命令」写成了存活条件——评审质量从依赖评审者的自觉变成了依赖流程的形状。

### 2.4 极端样本：comment-sicko

同库还有一个只报告不写码的极端样本：`pstack/agents/comment-sicko.md`，一个人格化的注释清理子代理 [3]：

- 被派生后第一行输出固定是一句怪笑（「Yes... Ha ha ha... Yes!」）——角色设定本身就是行为约束的一部分；
- 只按一张极短的保留白名单审判注释：许可头、外部依赖强加的非直观行为、lint 抑制、公共 API 契约文档、解释代码无法表达约束的 issue 链接；
- 存疑即杀：拿不准保留条款是否适用时，注释死；
- 长篇辩解被当作供认：「A long justification without a proven keep-list exception is a confession」；
- 要重构的符号被标 `MUST KILL`，但它绝不碰应用代码——报告完就结束。

判断：人格化不是为了可爱，是把「默认立场」（一切注释有罪，除非证明豁免）压进角色设定，让子代理没法被「这些注释很重要」的局部语境说服。`no-comments` 技能负责派生它、审它的报告、落实删除与编码。

## 3. 第二次错误之后：correct 的闭环

`pstack/skills/correct` 管的是「操作者反复纠正 Agent 同一类错误」这个问题。

它的前提模型值得先读一遍 [4]：假设每个贡献者都是「只看得到自己打开的文件、抄手边现成的例子、走最短编译路径」的 Agent，然后把仓库设计成「从一个文件里看是对的改动，对整个仓库也是对的」——防错的主角是仓库的形状，不是 Agent 的记性。

### 3.1 四步闭环

1. **归类**。读近期提交、revert、评审意见、Agent 指令文件和解释 workaround 的注释，把错误聚成类。划线清晰：「A class counts once it has happened twice.」——出现两次就算一类；一次是事故，两次是模式。
2. **在能生效的最高层修**，顺序固定：
   - 架构：状态单一所有者、每件事一条受支持的做法、隐藏内部让错误 import 直接失败、删掉会被抄的旧路和死代码；
   - 类型：让坏状态根本写不出来；坏代码还能编译就加 lint 或 CI 检查，报错必须点名该用哪个文件、类型或函数；模式已常见时只在「新增」时失败，不追溯存量；
   - 测试：修好或删掉「行为坏了它还过、只改内部它却挂」的假测试；
   - **文档和 Agent 规则放最后，只留给真正的判断题**——因为「Nothing fails when an agent skips them.」文档没有执法失败这回事。
3. **修复并证明**。最频繁的类现在就修，一类一个提交；每个新检查必须「在真实的历史错误上失败」——拿过去那次真实事故喂给它，跑出红才算数；本地和 CI 跑同一条命令；豁免写在肇事行上，带原因、过期日期和人的批准。
4. **维护规则表**。在 Agent 指令文件里保留一张「规则 ↔ 执法者」配对表。操作者纠正你时，修掉错误并补规则；「If the rule was already there and nothing enforces it, that's a repeat, so fix it at the highest level.」——规则已在而没人在执法，就算重复犯错，当场升到最高层级。错误不可能再发生时，规则可以退场。

### 3.2 贯穿示例：墨水台的一次完整纠错闭环

示例场景（全部虚构）：墨水台后端的「写路径失败静默吞掉」被评审提出过两次——

- 第一次：草稿自动保存的 handler 在 GORM 错误后 `return nil`，用户以为存上了，刷新后丢字；
- 第二次：新功能「版本还原」又写了同样形状的吞错，还原失败但前端显示成功。

按 correct 的流程走：

**第一步，归类**。检索确认类边界：

```text
rg -n "return nil" backend/internal/handler --after-context 3
# 命中 4 处「err 非空仍返回 nil」，其中 2 处有评审记录
# 类名：写路径 GORM 错误被吞，调用方拿到成功假象
# 两次触发（自动保存、版本还原），成类
```

**第二步，定层级**。逐层过：

- 架构层：Go 类型系统拦不住 `return nil`，做不到「让吞错写不出来」——放弃；
- lint 层：`errcheck` 加作用域配置（精确到 `backend/internal/handler` 的写路径函数），
  报错信息写明「写路径错误必须上抛或显式降级，错误解包只在 service 层做」；
- 测试层：给自动保存和版本还原各补一条「数据库断连时任务必须报错」的回归测试；
- 文档层：只在后端专题文档保留一条判断题（「部分失败可接受时如何向用户表达」），
  不作为第一道防线。

**第三步，证明**。拿第一次事故的原始 diff 喂给新检查，确认它在四处旧错误上全部报红；本地与 CI 同一条命令通过。

**第四步，配对**。AGENTS.md 数据与错误合同节补一行「写路径不得吞 GORM 错误（原因 + 替代动作）」，规则表标注执法者是那条 lint。

```text
| 规则                               | 执法者                        | 状态 |
| 写路径不得吞 GORM 错误             | errcheck（handler 作用域）    | 生效 |
| 组件不直接发业务请求               | ESLint no-restricted-syntax   | 生效 |
| 部分失败的用户表达                 | 无（判断题）                  | 文档 |
```

下次同类意见再出现时，答案不再是再教育一次，而是「表里这条的执法者为什么没拦住」。

判断：这个闭环里最有迁移价值的是配对表——它把「规则为什么没用」从口水仗变成可检查的状态：每条规则要么有执法者，要么明确标记为纯判断题。`skills/playbook-ai-coding/references/agents-md-guide.md` 的「三种归宿」讲的是写规则前选载体，correct 补的是规则落地后的执法状态账。

## 4. 从对话里提炼工作方式：automate-me 与 reflect

### 4.1 automate-me：把「你怎么干活」挖成技能

`pstack/skills/automate-me` 回答「怎么让 Agent 长期按我的方式工作」：挖近期会话记录，起草一份个人 `-mode` 技能（如 `<handle>-mode`）。做法上有五条纪律值得抄 [5]：

- **切片挖掘 + 跨切片交叉验证**。把近几周的 transcript 切成几片并行挖，每片找六类信号：响应偏好、委派习惯、验证姿态、代码与文字纪律、流程约定、元偏好；「Patterns seen in 2+ slices are high-confidence. Lone signals are weak and usually get dropped.」——单切片孤证通常丢弃。
- **挖掘有隐私边界**。只读当前工作区的 transcript 目录，绝不跨工作区 glob——那会读到无关项目的私人会话。
- **挖不到的问人**。用结构化选择题问：一两个问题、每题 4–6 个选项、允许多选，先宽后窄，最后一道自由问答兜底；「Don't dump 20 questions.」
- **防过拟合的护栏写在流程里**。「Don't overfit to one conversation.」一次说过、另一次被反驳的偏好是噪声；「Don't be clever.」不给 Agent 写比喻和文学腔；「Reference, don't inline.」依赖的其他技能用路径引用不粘贴正文；没有真实规则的节整节删掉——「Communicate clearly」不是一节，「短段落、比较用表格、项目真并列才用 bullet」才是。
- **更新而非重写**。已有 `-mode` 技能时只挖上次编辑之后的历史；保留未被推翻的小节，只为有新证据的规则动笔。

### 4.2 reflect：把单次教训路由成技能编辑

`pstack/skills/reflect` 是会话级的沉淀。通读本次 transcript，找六样东西 [6]：

1. 用户给的纠正；
2. Agent 摸出来的命令与怪癖；
3. 本可自取却问了人的上下文；
4. 跳过或没在真实产物上跑过的检查；
5. 本该触发却没触发的技能；
6. 其他摩擦。

三条收录门槛（原文要点）[6]：

- 「Keep a finding only if it will still hold in six months, would change what a future agent does, and routes to a skill the session used.」——六个月后仍成立、会改变未来 Agent 的行为、且路由到本次用过的技能；
- SHA、版本、次数这类会漂移的细节丢弃；
- 能被 lint、脚本或检查执法的进 backlog，而不是写进散文。

产出与流程：先读目标技能、丢掉它已明确写了的内容；产出三张清单——Accepted（问题、提案、目标技能）、Rejected（带理由）、Backlog——**等批准后才动技能文件**；本该触发的技能，修的是它的触发描述 [6]。

判断：automate-me 与 reflect 是同一件事的两个时间尺度——前者一次性挖历史起草整份工作方式，后者每次会话结束增量修补。两者成立的关键都是「路由先于写作」：先问这条知识住哪（技能、lint、backlog、还是丢弃），再决定写不写。这正是 encode-lessons-in-structure 原则的执行层：「If the fix is structural, only use the structural fix. The instruction is the symptom.」——教训的归宿按执法力度排序，文字是最后的选择 [7]。

## 5. 写给人、写给 Agent、写给审查者

pstack 把文字按受众分成三种，各有明确规矩。

### 5.1 写给人的汇报

`pstack/skills/ketchup` 规定 [8]：

- 开头第一句点名「什么在等你决定」，没有就说没有，然后停；
- 每个待决项自带链接、对用户的影响、证据、风险和建议倾向——「只凭这条回复就能做决定」；
- 语言用 plain words：「Say what changed for the user, not how you did it. Say "the tests pass", not "CI is green"」；
- 不出现哈希、路径、命令和测试计数，除非用户行动需要；
- 字数跟着决定走：事情少就短，待决项多回复就长，不许为凑短砍条目。

`pstack/skills/bro` 只有一句话：把上一条消息用没有黑话的人话重说一遍 [9]。`ketchup-video` 是 ketchup 的视频形态——把「发生了什么」做成带字幕的幻灯片短视频，待决事项保持文本，渲染失败就退回纯文本 [10]。

判断：这套对 Agent 日报、站会纪要、PR 描述的「给人读的摘要」直接适用——共同点是替读者把「要决定什么」放在最前面，而不是把「我干了什么」放在最前面。

### 5.2 写给 Agent 的指令

`pstack/skills/technical-writing` 叠了四层标准 [11]：

| 层 | 管什么 | 代表规则 |
| --- | --- | --- |
| Diátaxis | 一份文档一种模式 | 教程/指南/参考/解释不混写；观点只允许出现在解释类 |
| Google 开发者风格 | 句子与口吻 | 对读者用 you、现在时；步骤写祈使句；条件放在指令前 |
| STE 简明技术英语 | 每句一个载荷 | 一句一个指令；警告放在它守护的步骤之前；拆超长句 |
| Global English | 消灭歧义 | only/not 紧贴被修饰词；每个 this 指向明确；一事一名 |

开篇第一句是目标：「Write so a tired engineer understands on the first read.」它同时管 PR 描述和提交信息——PR body 是「评审者一分钟能读完的简报」，贴 swarm 日志和 SHA 清单是违规，链接它们。

而对「写给 Agent 的规则文字」本身，`pstack/skills/no-prose` 的态度是消灭 [12]：

1. 能换成类型、lint、测试的条款全部换成执法机制，且验证新检查在真实违例上失败过，然后删掉被替代的散文——绝不留「检查 + 重复散文」双份；
2. 幸存的散文要过盲测消融：「keep only prose that proves its value under blinded ablation」——按预注册的剪除规则，在多组隔离复现里对比有/无这份文字的 Agent 表现；
3. transcript 审计区分「Agent 真打开过的文件」和「只是躺在系统提示词里的文件」；
4. 输了预注册规则的文字就删，「Never rationalize keeping prose that missed the bar.」。

减法三件套（no-comments、no-prose、unslop——清注释、清规则散文、清 AI 腔）的展开在 `skills/playbook-code-slimming/`。

### 5.3 写给审查者的过程记录

即 verification.md 第 3.3 节的决策日志：一行一决策、证据是指针、日志本身接受另一个模型的审计。

判断：三种受众合起来看——给人的文字优化「决定的成本」，给 Agent 的文字优化「遵循的成本」，给审查者的文字优化「复核的成本」。混用受众是文档失效的常见根因：给 Agent 的规则写得像给人看的散文，遵循度崩；给人的汇报贴满内部标识符，决定成本反而升高。

## 6. 把模糊说法问成准确需求

三个技能作用在任务开始之前，成本一条消息，收益是不用返工。

**in-your-own-words**：只有一句话——让 Agent 用自己的话复述「你的目标和你要解的问题」[13]。误解在复述里暴露的成本是一条消息，在实现后暴露的成本是整个 diff。

**reframe**：管「说不清自己在建什么」[14]。流程：

1. 从你的文件和你自己的话出发，不要摘要；
2. 描述能对应不止一个问题？先列出两三个候选、各自的名字和鉴别征兆，再教最可能的那个并说明为何选它；
3. 给 8–12 个专家术语，按「会多大程度改变你将建的东西」排序；每个术语给：一句定义、它命名了你描述的哪部分、一个真实项目用例（带链接）、以及它能让你向 Agent 提什么新要求；
4. 从两三个用别的名字解过同形问题的邻近领域借词，说清类比在哪里失效；
5. 用新词汇重写你的描述。

硬规矩：「Open every link and confirm it uses the term that way. Cut any citation you can't confirm.」——每个引用都要打开核实，核实不了的删掉。

**sharpen**：管「要求太浅」，原则是「更深，不是更大」[15]。改写前先说四件事：

1. 这个领域的顶尖专业者会做什么而你没要求；
2. 他们会从什么最原始的材料入手，而不是你已消化的二手物；
3. 他们会用什么具体方法和工具；
4. 除了你和 AI 之外，什么会证明结果是对的。

改写后的提示词让 Agent 用原型裁决一切实验能裁决的分叉、基于观察给推荐；产品与偏好取舍留给人。

墨水台示例（虚构）：产品方说「AI 助手要更聪明」。reframe 的候选词可能是「检索增强生成 vs 上下文注入 vs 提示词工程」，各自的鉴别征兆是「答不准是因为找不到材料，还是材料都在却用不好」；sharpen 则会指出顶尖做法里你没要求的：引用溯源、拒答阈值、以及一个外部检验集（如 50 条带标准答案的写作咨询问句）——改写后的要求是「先建检验集，再用它给三种方案排序」。

## 7. 与本仓库已有文件的对照

### 7.1 与 reviewing-ai-code.md

- **印证**：该文「LLM 自审不可靠、能谈判的必须是确定性指标」的判断，在 interrogate 里被机制化——发现必须带可重跑的命令，评审者与实现者分离 [2]；correct 的「规则配执法者」是该文第 4 节「把规则变成机器可检查项」的运行态账本；「报错即文档」在 correct 里成了 lint 层的硬要求 [4]。
- **补充**：该文的三层组合（确定性门禁 / Agent 互审 / 人类抽审）讲静态架构，本篇补了两个动作件：对手式评审的具体参数（几个对手、什么简报、怎么验证、怎么报告丢弃项）和错误升级的具体路径（架构 → 类型/lint → 测试 → 文档，每级何时放弃）[4]。
- **分歧**：该文的红线清单是人审视角的「碰到即打回」，没有给被审方申诉通道；correct 的豁免机制（写明原因、过期日期、人批准）允许带理由的例外存在 [4]。判断：红线适用于安全与数据合同，豁免机制适用于工程取舍——两者应并存，混用会导致红线被「豁免化」。

### 7.2 与 agents-md-guide.md

- **印证**：该文「回改信号」第 1 条是「同一错误第二次出现时写下来」，correct 把这条信号展开成了完整加工线（归类 → 定层级 → 证明 → 配对表）；「禁令 + 替代 + 原因 + 验收」四件套在 correct 的 lint 报错要求里得到印证 [4]。
- **补充**：该文讲条款怎么写（文字工艺），correct 讲条款之外必须有执法状态账（哪条规则由什么机制在守、守不守得住要拿真实旧错误证明）；automate-me 补了该文没有的自上而下来源——条款不只有事故一个来源，还可以从整段工作史里挖 [5]。
- **分歧**：该文主张「写原因，让 AI 在边缘情况正确判断」；correct 主张文档放最后、只留给判断题。判断：不矛盾，是分工——「原因」仍然要写（它约束边缘解释），分歧只在执法顺序：一条规则先问能不能执法，能则执法、原因退为注释；不能执法的才轮到文字承担全部约束。

## 来源

[oss] 以下 [1]–[15] 均指 cursor/plugins 仓库的 pstack 目录，commit `a19705b938ad`（MIT License，Copyright (c) 2026 Lauren Tan）；来源条目里以 `pstack/` 开头的路径表示该目录内的相对路径。均为对指令文本的静态阅读结论，未运行其中任何脚本、未安装该插件。

1. [oss] pstack `README.md`、`plugin.json`（版本 0.15.51、author Lauren Tan、license MIT）。
2. [oss] `pstack/skills/interrogate/SKILL.md`（定框、四对手扇出、简报原文、重跑验证、三节报告、No findings is a valid result）。
3. [oss] pstack `agents/comment-sicko.md`（人格化设定、固定开场、保留白名单、MUST KILL 标记、只报告边界）。
4. [oss] `pstack/skills/correct/SKILL.md`（错误类两次成类、架构→类型/lint→测试→文档的层级、真实旧错误上证明、豁免三要素、规则表与 repeat 升级）。
5. [oss] `pstack/skills/automate-me/SKILL.md`（切片挖掘、跨切片交叉验证、工作区 transcript 边界、结构化提问、护栏、更新模式）。
6. [oss] `pstack/skills/reflect/SKILL.md`（六个月耐久门槛、路由与 backlog、Accepted/Rejected/Backlog、批准后才编辑）。
7. [oss] `pstack/skills/principle-encode-lessons-in-structure/SKILL.md`（结构化执法优先、指令是症状的推论）。
8. [oss] `pstack/skills/ketchup/SKILL.md`（第一句点名待决项、plain words 规则、字数随决定走、待决项字段）。
9. [oss] `pstack/skills/bro/SKILL.md`（全文一句话：无黑话人话重述）。
10. [oss] `pstack/skills/ketchup-video/SKILL.md`（ketchup 的视频形态与只读例外的边界）。
11. [oss] `pstack/skills/technical-writing/SKILL.md`（四层标准、疲惫工程师一句、Diátaxis 模式选择、PR body 简报定位）。
12. [oss] `pstack/skills/no-prose/SKILL.md`（可执行化替换、盲测消融流程、预注册剪除规则、transcript 审计）。
13. [oss] `pstack/skills/in-your-own-words/SKILL.md`（全文一句话：复述目标与问题）。
14. [oss] `pstack/skills/reframe/SKILL.md`（候选问题列表、8–12 术语排序、邻近领域借词、链接必须打开核实）。
15. [oss] `pstack/skills/sharpen/SKILL.md`（更深不是更大的四问、原型裁决实验型分叉、产品偏好留给人）。

本仓库对照文件：`skills/playbook-ai-coding/references/reviewing-ai-code.md`、`skills/playbook-ai-coding/references/agents-md-guide.md`（第 7 节的对照依据，正文未逐条标注）。

## 未核实

- 任务清单提到的 writing-for-agents 技能在该 commit 的 pstack 里不存在（skills/ 目录与 README 技能表均无），本文不引用任何 fork 内容；「写给 Agent 的文字」一节以 technical-writing 与 no-prose 为准。
- no-prose 的盲测消融成本（多组复现、跨厂商 judge）未找到公开实测数据，「多小的仓库值得跑一次」无一手来源，本文未给建议阈值。
- comment-sicko 的实际评审质量只有技能文本自述，未见独立的评测或使用数据。
- ketchup 的字数上限（如摘要 100 词内）是技能对特定场景的规定，未在其他来源交叉验证其普适性，本文只引方向不引数值。
