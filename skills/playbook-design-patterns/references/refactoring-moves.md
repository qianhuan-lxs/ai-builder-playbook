# 重构手法：坏味道定位与执行节奏

**解决什么问题**：知道代码臭，但不知道从哪下手。本篇给四条线：动手前的铁律（测试先行）、坏味道到手法的映射、常用手法的前后对照、一段臃肿代码的连续重构演示；最后是 AI 生成代码的专用收编顺序。

**何时读**：准备动手改一段没人看懂的代码之前；Code Review 里要指出别人的坏味道时（先核对它是不是真问题）；把 AI 生成的代码收编进代码库时。

**贯穿示例**：本篇用「通知发送」模块里一段臃肿的 `SendNotification`（渠道开关、渲染、发送、重试、日志、指标挤在一个函数里）做连续重构演示：输入是第五节开头那段「能跑但没法看」的代码，产出是每步可提交、可验证的小改动。示例代码均为示意。

## 一、铁律：先有测试，再动刀

重构的定义：在不改变可观察行为的前提下调整内部结构，名词版是「让软件更易理解、更易修改的结构性改动」，动词版是「以一系列保持行为的重构步骤完成重组」[1]。

为什么测试先行：没有行为基线，你无法区分「重构改坏了」和「原来就坏」。测试网不用完美——先给你要改的那一小片补上特征测试（characterization test，记录现状行为的测试），再动刀（判断）。

两顶帽子：Fowler 的 TDD/重构工作流强调一次只戴一顶——戴「加功能」帽子时只加测试和功能代码，戴「重构」帽子时只做保持行为的小步调整，绝不同时做 [4]。混淆两顶帽子是「重构导致 bug」传闻的主要来源（判断）。

特征测试怎么做（判断）：不改代码，先写「记录现状」的用例——包括那些看起来像 bug 的行为；断言写「现状是什么」而不是「应该是什么」；绿灯后再动刀，期间任何一条变红都是重构改坏了行为。Feathers 把没有测试的代码定义为遗留代码，特征测试正是他给出的开刀前置手续 [10]。

何时不该重构，按情形分支：

| 情形 | 动作 | 为什么 |
| --- | --- | --- |
| 没有测试，但代码还会被改 | 先补特征测试再重构 | 没有网就没有「保持行为」的判据 [10] |
| 没有测试，补测试成本高于收益（一次性脚本、即将删除的代码） | 不重构 | 重构是投资决策，不是道德义务 [4] |
| 行为改变和结构改变混在同一个需求里 | 拆提交：行为改变先行，重构随后 | 两顶帽子不能同时戴 [4]；混提交出问题无法二分定位 |
| 整个模块已列入重写策略 | 不做局部重构，走重写决策菜单 | 见 `references/over-engineering-antidotes.md` 重写一节 |
| 同一处代码第三次返工 | 停手，查需求理解 | 见第八节 |

## 二、五种重构工作流：什么时候动刀

Fowler 把重构按触发时机分成几种工作流 [4]：

- **TDD 重构**：红绿循环的第三步，测试刚绿时顺手整平。
- **顺手清理（litter-pickup）**： campsite rule——让代码比你来时更干净。改动面前顺手小规模清理，不扩大范围。
- **理解式重构**：终于读懂一段代码后，把理解固化回代码（改名、提炼函数），让下一个人不用重新在脑内重建同样的理解 [4]。
- **预备式重构**：加新功能前发现现有结构别扭，先把结构改到「新功能可以自然放进来的形状」，常让整体改动更快——像刷墙前贴胶带 [4]。
- **计划式 / 长期重构**：跨迭代的架构级调整，靠重构故事排期或 Branch By Abstraction（建一个抽象层同时承载新旧实现，让主干始终可发布）[4]。Fowler 的警告：大部分重构都要靠排期完成，说明日常几种工作流没用起来，是坏信号 [4]。

经济性判断：只有「预期日后工作更快、能收回投入」才值得重构 [4]。重构不是道德义务，是投资决策。

## 三、坏味道目录：闻到 ≠ 有问题

坏味道是「表面迹象，通常对应系统更深的问题」，但 Fowler 明确说 smells don't always indicate a problem——有些长方法完全没问题，味道只是提醒你去看一眼 [3]。Kent Beck 首创这个术语（他在协助 Fowler 写《重构》时提出）[3]。

常见坏味道与首选手法映射（名称按 refactoring.guru 的目录口径）[2]：

| 坏味道 | 典型信号 | 首选手法 |
| --- | --- | --- |
| 长函数 Long Method | 一屏放不下、注释当分段 | 提炼函数 |
| 重复代码 Duplicate Code | 同 knowledge 多处表达 | 提炼后归一（先核对变化轴是否相同） |
| 大函数/大类 | 职责数 > 1 | 提炼函数 / 提炼类 |
| 长参数列表 | 5+ 个参数、布尔开关参数 | 引入参数对象 / 以对象取代参数 |
| 数据泥团 Data Clumps | 几个字段总一起出现 | 提炼类（把它们收编成对象） |
| 基本类型偏执 Primitive Obsession | 用 string/int 承载领域概念 | 以对象取代基本类型（值对象） |
| 依恋情节 Feature Envy | 函数大量访问别的对象的数据 | 搬移函数到数据所在地 |
| 消息链（火车代码） | `a.getB().getC().getD()` | 隐藏委托 |
| 中间人 Middle Man | 类一半方法纯转发 | 移除中间人 |
| switch/if-else 爆炸 | 同一判据的分支散布多处 | 以多态取代条件式 / 查表 |
| 散弹式修改 Shotgun Surgery | 一个变化要改 N 个文件 | 搬移函数/内联，让变化聚拢 |
| 发散式变化 Divergent Change | 一个类因多种原因被改 | 提炼类按原因拆分 |
| 注释滥用 | 注释在解释烂代码 | 提炼函数后让名字说话 |
| 夸夸其谈通用性 Speculative Generality | 为「将来」预留的抽象 | 删（见 over-engineering 篇） |

## 四、常用手法速查（前后对照）

以下代码示例均为原创示意。

**提炼函数 Extract Function**：把一段有明确意图的代码收进有名函数。手名是关键——能用一句话说清这段在做什么，才提得对（官方条目与标准示例见 refactoring.com 目录 [9]）。

```java
// 之前：注释当分段
void printOwing() {
    // 打印账单头
    System.out.println("---- Bill ----");
    double outstanding = calcOutstanding();
    // 打印明细
    ...
}

// 之后：名字取代注释
void printOwing() {
    printBanner();
    double outstanding = calcOutstanding();
    printDetails(outstanding);
}
```

**提炼变量 Extract Variable / 内联 Inline Variable**：表达式复杂时给中间值命名；名字比表达式还长时反过来内联。

**改名 Rename**：最廉价的重构。Go 侧遵循短名惯例与 initialisms 大小写（`URL` 不写 `Url`），离声明越远的名字越要描述性 [6]。

**搬移函数 Move Function/Method**：函数与其数据不在一个模块/类（依恋情节的直接解法）。判断方向：看它引用谁的数据更多，就搬向谁 [2]。

**提炼类 Extract Class**：一个类长出两组不相关的字段/方法时按变化轴拆开（数据泥团、发散式变化的解法）[2]。

**引入参数对象 Introduce Parameter Object**：一组参数总一起出现时收成对象，顺带发现它们身上的行为无处安放——常和提炼类连环。

```ts
// 之前
function createMeeting(start: Date, end: Date, city: string, street: string) { ... }

// 之后
interface Meeting { slot: TimeRange; venue: Address }
function createMeeting(slot: TimeRange, venue: Address) { ... }
```

**以查表取代条件式 Replace Conditional with Table**：分支只选数据（配置、函数）时，Go 的惯用路径常常不是多态而是 map。适用信号：同一判据的分支只在一处出现、每个分支只是取不同的值。

```go
// 之前:加渠道要改函数体
func retryFor(ch Channel) int {
    switch ch {
    case ChannelEmail:  return 3
    case ChannelInApp:  return 1
    case ChannelWebhook: return 5
    }
    return 0
}

// 之后:加渠道只改表
var retryPolicy = map[Channel]int{
    ChannelEmail: 3, ChannelInApp: 1, ChannelWebhook: 5,
}
```

分支是行为（每个 case 一段逻辑）时，表里存函数值；分支散布多处时升级为策略/多态（见 `references/gof-across-go-java-ts.md`）。只有一个 switch、分支稳定时不做 [7]。

**以多态取代条件式 Replace Conditional with Polymorphism**：同一判据的 switch 在多处重复时，把分支搬进类型体系（策略/状态模式的入口，见 `references/gof-across-go-java-ts.md`）。Go 的等价物常是查表 map 或接口 + 类型实现；只有一个 switch、分支稳定时不要做 [7]。

**隐藏委托 Hide Delegate**：调用方穿过 `a.getB().getC()` 链条时，给 a 加一个 `getC()` 转发，减少调用方对结构的依赖（消息链的解法）[2]。反向手法「移除中间人」在转发过多时使用。

**分解条件 Decompose Conditional**：把复杂 if 的条件与分支各自提炼成函数，先让逻辑可读，再谈进一步抽象 [2]。

**以查询取代临时变量 Replace Temp with Query**：反复出现的中间值提炼成函数；注意性能敏感路径别滥用（判断）。

## 五、连续重构实例：一段臃肿的通知发送代码

起点（示意，Go，节选骨架）——渠道开关、模板渲染、发送、重试、日志、指标全部挤在一个函数里：

```go
func SendNotification(userID int64, title, body string) error {
    u, _ := userRepo.Find(userID)
    ch := u.NotifChannel // "email" | "in_app" | "webhook"
    if ch == "email" && !u.EmailEnabled { return nil }
    if ch == "in_app" && !u.InAppEnabled { return nil }
    if ch == "webhook" && !u.WebhookEnabled { return nil }
    content := strings.ReplaceAll(u.NotifTemplate, "{{title}}", title)
    content = strings.ReplaceAll(content, "{{body}}", body)
    var err error
    for i := 0; i < 3; i++ {
        if ch == "email" {
            err = smtpClient.Send(u.Email, content)
        } else if ch == "in_app" {
            err = inAppRepo.Insert(userID, content)
        } else {
            err = httpPost(u.WebhookURL, content)
        }
        if err == nil { break }
        time.Sleep(time.Second << i)
    }
    log.Printf("sent to %d via %s err=%v", userID, ch, err)
    metrics.Count("notif_sent")
    return err
}
```

按以下步骤拆。每步一个手法、可独立提交，提交前跑同一组测试：

| 步 | 手法 | 改动 | 验证 | 提交信息 |
| --- | --- | --- | --- | --- |
| 0 | 特征测试 | 对三渠道各写一条「现状行为」用例（含 Webhook 失败重试 3 次）；`smtpClient` 换成进程内假实现计数调用 | `go test ./notify` 绿 | `test(notify): 给 SendNotification 补特征测试` |
| 1 | 提炼函数 | 三行开关 if 提成 `enabled(u) bool` | 步骤 0 的测试仍绿 | `refactor(notify): 提炼 enabled()` |
| 2 | 提炼函数 | 渲染两行提成 `render(tpl, title, body)` | 同上仍绿 | `refactor(notify): 提炼 render()` |
| 3 | 提炼函数 | for 循环提成 `withRetry(n int, op func() error)`，退避进新函数 | 新增 `TestWithRetry`：假实现计数 | `refactor(notify): 提炼 withRetry()` |
| 4 | 以查表取代条件式 | 发送分支提成 `var senders = map[string]func(string) error`；骨架里 `send := senders[ch]` 取函数再调用 | 三渠道特征用例仍绿 | `refactor(notify): 渠道查表,骨架与渠道解耦` |
| 5 | 引入参数对象 | `(userID, title, body)` 收成 `Notification`；魔法字符串提成 `Channel` 类型 | 全量 `go test ./notify` | `refactor(notify): 引入 Notification/Channel 类型` |
| 6 | 改名 + 内联 | `content` → `payload`；删掉只出现一次的中间变量 | 全量绿 + `go vet` | `refactor(notify): 命名对齐领域词` |

每步的产出都可核对：步骤 0 的测试网是后面六步的保险；步骤 3、4 之后，「加一种渠道」从「改两处函数体」变成「表里加一项 + 一条用例」。整个过程没有新建任何接口——`senders` 这张 map 就是变化轴的落点，这是「为可测而造接口」的替代路线（判断，对照 `references/pattern-selection.md` 例 A）。

## 六、执行节奏：小步 + 高频验证

- 每一步只做一个手法，每步之间跑一次相关测试；改动粒度以「一分钟内能完成并验证」为佳（判断，与《重构》的小步原则同向 [5]）。
- 版本控制节奏：一个重构意图一个提交，提交信息说「做了什么手法、为什么」。大提交 = 无法回滚的赌注。
- 长函数的拆法不是匀分：先找「意图断层」（两段代码目的不同的边界），把断层处提炼成函数，一段 300 行的函数通常 3-5 刀就能从「不可读」到「可导航」（判断）。
- Go 侧顺手项：错误处理收紧（不丢弃 error、先处理错误再走正常路径缩进）[7]；避免 util/common 这类包名，按职责命名包 [8]。
- Go 侧的验证形态：表驱动测试把「每步重跑」的成本压到最低——用例表一次写好，失败信息自带用例名与 got/want [12]。Beck 的 tidyings 把这条节奏推到极致：整理步小到几分钟一提交，让每一步的收益与风险都可见，整理（结构）与行为改变分开提交 [11]。

## 七、AI 生成代码的重构顺序（判断）

AI 生成的代码常见形态是「能跑、快、形状乱」。收编顺序：

1. **先读后信**：通读一遍，标出与项目约定冲突处（错误处理、命名、分层）。不要直接跑测试通过就合入——测试可能也被 AI 按错误假设生成了。
2. **补特征测试**：对核心路径固化当前行为，之后再动结构。
3. **删冗余抽象**：AI 爱生成预防性接口、空壳基类、防御性包装层。用三次原则倒查：只有一个实现的接口先内联掉（对照 `references/pattern-selection.md` 四问）。
4. **提炼长函数**：AI 输出的函数常一气呵成几百行，按意图断层切分。
5. **统一命名与错误流**：对齐项目的命名惯例、错误码与日志规范。
6. **收尾跑全量验证**，确认行为没被夹带改变。

**与 AI 协作的节奏：让 AI 先列计划，人来执行每一步**：

1. 给 AI 的输入限定为一个函数 + 它的测试文件，第一轮只要「重构步骤计划」：每步一个手法、改动范围、如何验证。不要在第一轮就要最终代码。
2. 人工审计划：删掉其中「顺手加接口/加抽象」的步骤（对照 `references/pattern-selection.md` 四问），确认每步可独立提交。
3. 一次执行一步：每步拿到 diff 后先读再跑测试，绿了提交，再要下一步。
4. AI 在某步提出「顺便升级」（换错误处理范式、改公共签名）时，拒绝并记成独立任务——两顶帽子 [4]。

错误写法 → 为什么错 → 正确写法（协作流程）：

```
错误:把 200 行函数丢给 AI,「帮我重构」,整个 diff 一次合入。
为什么错:无法逐行核对行为是否被夹带改变;出了问题不可二分;
        AI 爱顺手加抽象层,一次合入等于没有评审。
正确:先要计划 → 审计划 → 一步一 diff → 每步跑测试并提交。
```

判断：AI 时代「生成」便宜了，「收编」成了人工的瓶颈环节——重构手法就是收编的手艺，这正是本篇在 AI 时代的核心价值。

## 八、何时停下来

- 测试全绿但行为语义说不清时，先补理解再继续。
- 重构开始引入新的抽象层时，回到 `references/pattern-selection.md` 重新过四问——重构的终点是「更容易修改」，不是「更多模式」。
- 同一处代码第三次返工时，停手：可能问题不在代码形状，在需求理解（判断）。

## 来源

- [1] [doc] refactoring.com（《Refactoring》第 2 版官网），https://refactoring.com/ （重构名词/动词定义、重构目录说明）
- [2] [doc] refactoring.guru，《Refactoring》目录（重构手法与代码坏味道清单），https://refactoring.guru/refactoring
- [3] [doc] Martin Fowler，《CodeSmell》，https://martinfowler.com/bliki/CodeSmell.html （2006；定义、闻到≠有问题、术语归功 Kent Beck）
- [4] [doc] Martin Fowler，《Workflows of Refactoring》，2014，https://martinfowler.com/articles/workflowsOfRefactoring/fallback.html （五种工作流、两顶帽子、Branch By Abstraction、经济性原则）
- [5] [book] Martin Fowler，《Refactoring: Improving the Design of Existing Code, 2nd Edition》, Addison-Wesley, 2018
- [6] [doc] Effective Go，https://go.dev/doc/effective_go （命名与惯用法）
- [7] [doc] Go Wiki《Go Code Review Comments》，https://go.dev/wiki/CodeReviewComments （错误处理与包命名惯例）
- [8] [oss] uber-go/guide（Uber Go Style Guide），https://github.com/uber-go/guide ，Apache-2.0，正文 `style.md`
- [9] [doc] refactoring.com，《Extract Function》，https://refactoring.com/catalog/extractFunction.html （提炼函数的官方条目：标准示例、与内联函数互逆，核对于 2026-12）
- [10] [book] Michael Feathers，《Working Effectively with Legacy Code》，Prentice Hall, 2004（遗留代码定义与特征测试工作法）
- [11] [book] Kent Beck，《Tidy First?: A Personal Exercise in Empirical Software Design》，O'Reilly, 2023（「先整理后行为」的小步提交节奏与结构/行为变更分离）
- [12] [doc] Go Wiki，《TableDrivenTests》，https://go.dev/wiki/TableDrivenTests （表驱动测试的写法与失败可读性，核对于 2026-12）
