# 企业应用与 DDD 模式：分层、六边形、CQRS、Saga

**解决什么问题**：业务系统长大后的结构问题——分层怎么定、领域逻辑放哪、数据库与领域怎么解耦、跨服务一致性怎么保、读写不对称怎么拆。每个模式先讲适用规模与代价，再讲形态。

**何时读**：新服务定骨架时；发现 controller 里有 SQL、领域规则散在三个服务类里时；要上 CQRS/Saga 而拿不准值不值时。模式数量少时不要读这个文件——先读 `skills/playbook-ai-coding/references/rigor/design-principles.md`。

**贯穿示例**：本篇用「AI 写作工作台」的**草稿发布**模块画各种骨架：草稿（Draft）→ 提交审核（Review）→ 定时发布（PublishSchedule）→ 通知关注者，中间有状态流转与失败回退。每个模式先在这个模块上摆出包结构与依赖方向，再谈取舍。示例代码为示意。

## 一、先判断规模：这些模式为「大」而生

本篇所有模式都有共同前提：系统复杂到「一条业务规则要跨多个模块/服务/团队」才需要它们。小系统上全套 DDD 分层是负资产——这是与 `skills/playbook-ai-coding/references/slimming/over-engineering.md` 联动判断的入口。

微服务的判断：几乎所有成功的微服务案例都始于单体再拆分，而一开始就按微服务设计的系统「最终陷入了严重的困境」；启动期最需要的是速度与反馈，分布式复杂度是拖累；边界设计连经验丰富的架构师都难一次做对，单体可以先帮你找到正确的限界上下文 [11]。

判断：先做模块边界清晰的单体，让「按领域拆模块」成为习惯，服务边界是模块边界的后裔，不是前置条件。

## 二、分层：历史最久的骨架

经典分层：表现层 → 应用层 → 领域层 → 基础设施层，依赖只能向下 [12]。Fowler 的三层口径（presentation / domain / data）与此同源，并给了一个硬理由：「尽可能把逻辑推进领域层，因为领域层最容易测」；他把层看作逻辑划分而非物理部署，还提醒大系统不要拿「三层」当顶层模块，顶层应按领域切、层藏在内（判断，转述）[15]。它回答的问题：哪些代码可以知道数据库、哪些代码可以知道 HTTP。

取舍与误区：

- 分层的价值是「隔离变化方向」，不是「每层必须有个基类」。层间全是原样转发的 DTO 和 pass-through 方法，等于没有层。
- 贫血陷阱：把领域层做成只有 getter/setter 的数据类 + 全部逻辑堆在应用服务里，就承担了领域模型全部成本却拿不到封装收益，本质是过程式设计 [7]。
- Go 侧的惯用取向是「包即层」：领域包不 import HTTP 与 ORM，handler 薄、服务层编排（判断，与主流 Go 服务实践一致）。Go 的接口使用方定义惯例天然促成「高层定义端口、低层实现」[见 skills/playbook-ai-coding/references/rigor/design-principles.md]。

何时不该分层：脚本、CRUD 后台、一次性任务，两层（入口 + 数据访问）已经足够。

## 三、六边形架构（Ports and Adapters）

Cockburn 2005 年的原始表述：真正的不对称不在应用的左右两侧，而在内部与外部之间；属于内部的代码不应泄漏到外部 [1]。应用通过「端口」（接口）与外部机构通信，每个外部机构配一个「适配器」把端口协议翻译成该设备的信号；同一端口可以挂多个可互换的适配器——GUI、测试框架、生产数据库、内存 mock [1]。

为什么这么做：核心业务逻辑对「谁调用我、数据存在哪」保持无知，测试时换内存适配器，迁移时换数据库适配器。

何时不该：只有一种入口、一种存储，且可预见保持如此时，六边形的多端口是空转的间接层。它的真实适用信号：需要用测试替身驱动核心逻辑、或有第二个入口/存储在路上。

## 四、整洁架构与依赖规则

Uncle Bob 对六边形、洋葱、Screaming 等架构的归纳：它们都在做关注点分离，都通过分层把业务规则包起来；共同的依赖规则是「源码依赖只能指向内层」——内层不知道外层的任何函数、类、变量名 [2]。圈层从内到外：Entities（企业级业务规则）→ Use Cases（应用级业务规则）→ Interface Adapters（格式转换）→ Frameworks & Drivers（框架与数据库）[2]。控制流可以向外，靠内层定义接口、外层实现（依赖倒置）把源码依赖拉回内向 [2]。

判断：六边形、洋葱、整洁是同一个思想的三种表述，选一个名字在团队内统一即可；争论三者差异不产生代码价值。

## 五、同一个模块的三种画法：分层 vs 六边形 vs 整洁

对「草稿发布」分别套三种骨架。模块行为：提交审核校验状态、定时发布到点改状态并发事件、发布失败回退状态、通知关注者异步进行。

**分层画法**（依赖向下 [12]）：

```
handler/publish.go → service/publish.go → domain/draft.go(不 import 任何上层) ↘ repo/draft_gorm.go → db
handler = HTTP 入参、鉴权;service = 校验、事务、发事件;repo = GORM 持久化
```

**六边形画法**（端口在核心、适配器在外 [1]）：

```
adapter/http ─→ core/draft.go(状态机不变量) ←─ adapter/gorm(实现 DraftRepository)
adapter/...  ─→ core/ports.go(端口:DraftRepository、Notifier、Clock) ←─ adapter/webhook
```

**整洁画法**（依赖只能向内 [2]）：

```
frameworks/gorm → adapters(controller、gateway) → usecases/publish(用例编排) → entities/draft(状态机不变量)
控制流向外,源码依赖靠内圈接口拉回内向 [2]
```

| 维度 | 分层 | 六边形 | 整洁 |
| --- | --- | --- | --- |
| 依赖规则 | 只能向下 | 指向核心 | 只能向内 |
| 端口/接口放哪 | 各层自己定义 | 核心定义端口 | 内圈定义接口 |
| 与 DB 解耦方式 | repo 层隔离 | 换适配器 | 换适配器 |
| 表达成本 | 最低，3 个包名 | 中，要维护端口文件 | 最高，4 个圈层名词 |
| 什么时候选 | 单体服务、单一入口 | 第二入口/存储在路上，或核心要用内存适配器测试 | 同六边形，换一套名字 |

判断：三者真正的差别只有一个——「接口放在哪、叫什么」。同一个「草稿发布」模块，六边形和整洁画出来几乎同构；分层的 repo 层与六边形的端口适配器，在 Go 里经常是同一批文件。选一个名字在团队内统一，不要为了「升级架构」改包名。

## 六、Repository 与 Unit of Work

**Repository**：用「类集合」接口在领域层与数据映射层之间做中介，让领域层以内存对象集合的方式访问持久化，实现领域与数据映射的单向依赖 [3]。价值：查询构造集中、领域层可脱离数据库测试。

**Unit of Work**：维护业务事务中所有受影响对象的清单，在事务结束时统一协调写出与并发冲突处理 [4]。价值：避免每改一个字段就发一条 SQL、避免长事务悬挂，把「保存」变成一次原子决策。

Cosmic Python（《Architecture Patterns with Python》，O'Reilly，官网免费在线全文，代码每章一分支）按「Repository → Service Layer → Unit of Work → 事件驱动 → CQRS」的顺序递进演示这套组合，适合作为三语言外第三种参照实现 [5]。

**有 ORM 还要 Repository 吗**：先承认 ORM 自己已经是映射层。Fowler 对「ORM 是泄漏抽象所以该恨」的回应是：对象/关系映射问题本来就难，解决 80% 的框架就值回票价，错在使用者假装它是 100%；该下 SQL 时就下 SQL，别把数据库当「关在阁楼里的疯姑姑」[14]。在这个前提下按条件分支：

| 条件 | 结论 |
| --- | --- |
| CRUD 后台、无领域规则 | 不要 Repository，直接用 ORM；active-record 风格更短 |
| 领域规则要在无 DB 环境下单元测试（状态机、不变量） | 要——接口定义在领域包，实现在基础设施包 |
| 同一聚合的查询散落多处 | 要——「类集合」接口让查询构造集中 [3] |
| Repository 里长出「万能查询对象」 | 它已退化成 SQL 的 JSON 化（leaking abstraction），砍掉或回归直接查询（判断，为复杂领域模型付 Repository 的成本才换得回收益 [3]） |

Go 落地（示意）：

```go
// domain/draft.go —— 接口归使用方(领域层),只有领域需要的两个方法
type DraftRepository interface {
    ByID(ctx context.Context, id DraftID) (*Draft, error)
    Save(ctx context.Context, d *Draft) error
}
// infra/draft_gorm.go —— 实现知道 GORM,领域不知道
```

选错的分支：为 CRUD 表也配 Repository，每个「查一条改一条」都要穿过接口 + 实现两跳，成本纯负；复杂聚合不做 Repository，领域测试必须起数据库，状态机回归全靠手工冒烟。简单 CRUD 直接用 ORM 的 active-record 风格更短（判断）。

## 七、领域服务、应用服务与充血模型

- **实体/值对象持有规则**（充血）：不变量由聚合自己守护。
- **领域服务**：规则确实不属于单个实体时（跨聚合计算）才有它，且应无状态。
- **应用服务**：用例编排（事务、权限、发事件），保持薄；服务里的行为越多，领域模型被掏空得越狠 [7]。

错误写法 → 为什么错 → 正确写法（示意，Java）：

```java
// 错误:状态规则散在 service,实体只有 getter/setter
class PublishService {
    void publish(Long draftId) {
        Draft d = repo.find(draftId);
        if (!"SCHEDULED".equals(d.getStatus()))        // 规则 1 在 service
            throw new IllegalStateException();
        if (d.getPublishAt().isAfter(Instant.now()))   // 规则 2 也在 service
            throw new IllegalStateException();
        d.setStatus("PUBLISHED");                      // 任何代码都能绕过这两条
        repo.save(d);
    }
}
// 正确:规则收进实体,service 只做编排
class Draft {
    void publishAt(Instant now) {
        if (state != SCHEDULED) throw new NotSchedulable();
        if (publishAt.isAfter(now)) throw new TooEarly();
        this.state = PUBLISHED;
    }
}
```

为什么错：这是 Fowler 定义的贫血领域模型——承担了领域模型全部成本（映射、对象图），却把不变量的守护外包给每个调用点；第三处调用点出现时，规则就复制成三份 [7]。

判断「贫血还是充血」的操作方法：找一个业务规则（如「定时发布时间必须在未来」），问它在几个类里实现。一处 = 充血有效；多处或全在 service = 贫血，先收敛规则再谈架构。

## 八、聚合与聚合根

DDD 把聚合定义为一致性边界的集群，外部只能通过聚合根引用内部，聚合根负责守护边界内的不变量 [12][13]。它回答的问题：哪些数据「必须同时一致」。

- 设计动作：把「写操作必须同时满足的规则」圈进同一个聚合；聚合之外用最终一致（领域事件）。
- 事务边界：一个事务只改一个聚合。跨聚合的联动用事件补偿，而不是大事务。
- Go/Java 落地判断：聚合根是持久化与锁的天然单元；聚合太大（一次加载整棵对象图）会拖垮性能，聚合太小会失去不变量保护——以「不变量」为唯一标准切分，不以表结构为标准。

**走例：给「草稿发布」划聚合**。操作顺序是列不变量 → 圈对象图 → 定事务边界。

第一步，列出「必须同时成立」的规则：

| 不变量 | 涉及对象 | 进同一个聚合吗 |
| --- | --- | --- |
| 已提交审核的草稿不能再改正文 | Draft.body、Review 状态 | 是——违反即脏数据 |
| 定时发布时间必须晚于当前时间 | Draft.publishSchedule | 是——值对象，随根一起存取 |
| 审核结论只能由审核人写出 | Review、Reviewer | 否——审核是独立子域，按 ID 引用 |
| 发布成功后通知关注者不允许丢 | PublishedEvent、Follower | 否——跨聚合用事件 + 发件箱（见第十二节） |

第二步，得到边界：`Draft` 是聚合根，`PublishSchedule` 是值对象；`Review` 是另一个聚合；关注者订阅归关注者上下文。对象图上 Draft 持有 Review 的 ID，加载 Draft 不加载 Review。

第三步，事务随之确定：提交审核 = 一个事务只改 Draft 聚合（状态 → IN_REVIEW）+ 往发件箱写一条「审核已创建」事件；审核回调再把 Draft 推到 SCHEDULED。跨聚合联动不用大事务圈住两个聚合，用事件补偿 [12][13]。

选错的分支：把 Review 塞进 Draft 聚合，每次改正文都锁住审核任务，两个子域的并发冲突全落在一张行上；把 PublishSchedule 拆出聚合，「时间在未来」这条不变量没人守护，脏数据只能靠定时任务兜底。判断：聚合划错的最早信号是「保存一个对象要顺手 save 另一个聚合」。

何时不该：报表类只读数据没有不变量，不需要聚合；纯 CRUD 的字典表同理。

## 九、限界上下文与统一语言

限界上下文是 DDD 战略设计的核心模式：同一个模型只在上下文内部保持一致、无矛盾，并作为开发者和领域专家之间的统一语言；大系统「完全统一的领域模型既不可行也不划算」，因此按上下文拆分，边界常由人的组织与文化决定，上下文之间用 context map 描绘集成关系 [6]。

Evans 的官方参考把限界上下文定义为「对一个边界的描述（通常是一个子系统，或某个团队的工作），特定模型在该边界内被定义并适用」；统一语言是「围绕领域模型构造、由限界上下文内全体团队成员使用、把团队活动与软件连接起来的语言」；并明确「关于模型的陈述只能在上下文中被理解」——拆分是定义自带的，不是工程偏好 [16]。

为什么必须拆：同一个词（"商品"、"用户"）在不同环节有不同字段和规则，强行统一模型会让每个需求都牵动全局。

- **业务建模入口**：事件风暴等协作式建模（把领域事件按时间线铺开，再从中提炼命令、角色与聚合）是低成本获得统一语言的手段；建模的产出首先是「语言与边界」，其次才是类图（判断）。
- 何时不该：单人维护的小系统强行切多个上下文，是在给自己制造防腐层工作。

## 十、战略设计：小团队值得借的部分

DDD 的三点官方摘要：聚焦核心域；领域专家与软件实践者协作探索模型；在显式限界上下文内讲统一语言 [16]。它自我定位就是「面向复杂软件的开发方法」——这条定位正是小团队取舍的标准：

| 值得借 | 为什么 | 不值得借 | 为什么 |
| --- | --- | --- | --- |
| 统一语言：同一个词在代码、需求、测试里同义 | 成本最低、收益每天发生；Fowler：在对话里用这套语言本身就是对模型的测试 [19] | 为每个子域建全套战术模型（实体/值对象/聚合） | 支撑子域规则简单，建模成本收不回 |
| 限界上下文作为**模块**边界（单体里的包边界） | 单体模块边界是未来服务边界的祖先 [11] | 上下文 = 微服务，一步拆到位 | 边界未稳就拆，把模块调用升级成网络调用 [11] |
| context map 一张图/一句话：上下文之间怎么集成 | 集成关系是防腐层的选址依据 | 大而全的全景类图工程 | 画着贵、过期更快 |
| 半天版事件风暴：铺事件时间线，提炼命令与聚合 | 产出首先是语言与边界（判断） | 为建模而建模的长期工作坊 | 没有代码产出的建模会漂移 |

判断：小团队借的是「语言 + 边界」两个词；聚合、仓储这些战术模式只在核心域上用。分界问题：「这块逻辑坏了会赔钱吗？」——会，才值得整套战术建模。

## 十一、防腐层（Anti-Corruption Layer）

在两个模型之间放一层翻译：旧系统/第三方/遗留模型的概念不直接渗透进你的领域模型，转换发生在 ACL 里 [12][13]。适配器模式是它的战术实现（见 `references/gof-across-go-java-ts.md`）。

何时不该：两边模型几乎同构时，防腐层是重复翻译；只有「模型世界观冲突」时它才值钱（判断）。遗留系统改造中它是绞杀者路线的标配前哨（绞杀者路线见 `skills/playbook-ai-coding/references/workflow/refactoring-and-anti-bloat.md` 第 3 节）。

## 十二、CQRS

Fowler 的定义：可以用与更新信息不同的模型来读取信息；配套常用事件驱动机制 [8]。适用：复杂领域（往往也是 DDD 有收益的领域）+ 读写负载悬殊需要独立扩展。警告原话要点：「对多数系统 CQRS 增加有风险的复杂度」「很多系统 CRUD 心智就够」「只应在系统的特定部分（DDD 术语的限界上下文内）使用」；他见过的多数案例并不成功 [8]。

**轻量与重量分两档**（Microsoft 的实现指南同样按两档组织 [17]）：

| | 轻量 CQRS | 重量 CQRS |
| --- | --- | --- |
| 形态 | 同一个库：读模型与写模型是不同的对象/投影（读写各自的 DTO、物化视图） | 独立读存储：写侧发事件，读侧消费事件建投影 |
| 一致性 | 强（同库同事务） | 最终一致，读侧滞后 |
| 额外组件 | 无 | 事件管道 + 中继 + 幂等消费者 [18] |
| 适用 | 查询字段与写入字段不对称、复杂 join 想沉成视图 | 读写负载悬殊要独立扩缩、多团队并行、要做事件溯源 [17] |

对贯穿示例：关注者时间线（「我关注的作者发布了什么」）读多写少、要跨 Draft 与关注两块数据 join——先做轻量：同库里一张按作者冗余的物化视图；只有当时间线查询把写库压到不可接受、或需要独立扩容时才升重量档。草稿编辑本身是典型写场景，不需要 CQRS。

选错的分支：为「架构先进」直接上重量档，付出事件管道运维 + 读侧滞后的产品解释成本，收益却只是「查询快一点」。不适用信号与 Fowler 的警告同向：读写结构对称、查询用索引就快、领域规则简单 CRUD 够用、团队没有事件基础设施 [17]。成本清单：两套模型同步、事件管道运维、最终一致性对前端的设计反噬（判断）。

## 十三、Saga：跨服务一致性

Saga 是「可靠协调的本地事务序列」：每一步是服务内本地事务，某步失败时用补偿事务撤销之前已完成步骤的更改 [9]。没有分布式事务时的替代品，两种协调方式 [9]：

- **Choreography（编舞）**：每个本地事务发布领域事件，触发下一服务的本地事务。松耦合，但流程散落各处，规模一大没人说得清全貌。
- **Orchestration（编排）**：一个协调者对象指挥各参与者执行本地事务。流程集中可读，代价是协调者成为中心依赖。

Saga 的两个固有缺口 [9]：无自动回滚（补偿逻辑要显式设计，且补偿本身也可能失败）；无隔离性（并发 saga 交错会读到中间状态，需要业务侧对策）。何时不该：单库可完成的流程用本地事务，不要为了「未来拆服务」预付 Saga 的复杂度 [11]。对贯穿示例：草稿 → 审核 → 定时发布在单库内用一个本地事务 + 状态机就够；只有「发布」拆成独立服务、要跨服务撤销已发通知时才需要 Saga。

## 十四、事务性发件箱与幂等消费者

问题：服务需要「原子地更新数据库 + 发出事件」——事务中途发消息不可靠（可能回滚），提交后发消息也不可靠（进程可能先崩溃）[10]。解法：把消息作为一行记录在同一个本地事务里写进 outbox 表，再由独立进程（轮询或读事务日志）中继到消息代理 [10]。Microsoft 的实现指南把同一机制拆成三件事：业务对象与事件**同一事务**落库；独立 worker 轮询 outbox 转发到消息代理；投递是至少一次，消费侧必须幂等去重 [18]。

连锁要求：中继至少一次投递必然重复，消费者必须幂等（按消息 ID 去重）[10][18]。这直接呼应 `references/concurrency-patterns.md` 的幂等与重试一节——分布式一致性方案的正确性最终落在「每个端点幂等」上（判断）。对贯穿示例：发布事务里往 outbox 写 `DraftPublished` 事件，中继投递，通知消费者按事件 ID 去重；发布失败回退时，已入 outbox 的事件按业务语义作废或补发，规则提前写下来（判断）。

何时不该：不依赖消息事件流的服务不需要 outbox；能在单库内用一个事务 + 本地事件表解决的，别引入中继进程。

## 十五、落地误区清单（判断汇总）

- 把 DDD 等同于「四层 + Repository」，跳过统一语言与边界建模——剩下的只是更贵的分层；Evans 的三点摘要里没有「分层模板」这一项 [16]。
- 全领域充血：给报表、日志、配置也造聚合。充血模型服务于「有不变量要守护」的领域。
- 聚合按表结构切，而不是按不变量切——「保存 A 要顺手 save B」是划错的信号（判断）。
- 上下文切分照着组织架构或数据库表走，而不是照着语言与规则的一致性走 [6]。
- 上 CQRS 前没算过两套模型的同步成本 [8]；上 Saga 前没设计过补偿与隔离对策 [9]。
- 微服务先行：边界未稳就拆服务，把单体里的「模块间调用」升级成「网络调用」[11]。
- 防腐层缺失：把第三方 API 的 DTO 直接当领域模型用，外部变更直穿核心 [12]。

## 来源

- [1] [doc] Alistair Cockburn，《Hexagonal Architecture（Ports and Adapters）》原文（2005），https://alistair.cockburn.us/hexagonal-architecture/
- [2] [doc] Robert C. Martin，《The Clean Architecture》，Clean Coder Blog，2012，https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html
- [3] [doc] Fowler & Hieatt & Mee，《Repository》，PoEAA 目录，https://martinfowler.com/eaaCatalog/repository.html
- [4] [doc] Martin Fowler，《Unit of Work》，PoEAA 目录，https://martinfowler.com/eaaCatalog/unitOfWork.html
- [5] [book] Harry Percival & Bob Gregory，《Architecture Patterns with Python》（Cosmic Python），O'Reilly, 2020；官网免费在线全文（CC BY-NC-ND），https://www.cosmicpython.com/book/preface.html
- [6] [doc] Martin Fowler，《BoundedContext》，https://martinfowler.com/bliki/BoundedContext.html （2014；引用 Evans「大系统完全统一模型不可行也不划算」）
- [7] [doc] Martin Fowler，《Anemic Domain Model》，https://martinfowler.com/bliki/AnemicDomainModel.html （2003）
- [8] [doc] Martin Fowler，《CQRS》，https://martinfowler.com/bliki/CQRS.html （2011）
- [9] [doc] Chris Richardson，《Saga》，microservices.io，https://microservices.io/patterns/data/saga.html
- [10] [doc] Chris Richardson，《Transactional outbox》，microservices.io，https://microservices.io/patterns/data/transactional-outbox.html
- [11] [doc] Martin Fowler，《MonolithFirst》，https://martinfowler.com/bliki/MonolithFirst.html （2015）
- [12] [book] Eric Evans，《Domain-Driven Design: Tackling Complexity in the Heart of Software》，Addison-Wesley, 2003（聚合、限界上下文、防腐层的原始定义）
- [13] [book] Vaughn Vernon，《Implementing Domain-Driven Design》，Addison-Wesley, 2013
- [14] [doc] Martin Fowler，《OrmHate》，https://martinfowler.com/bliki/OrmHate.html （2012；ORM 解决 80% 即值回、错在假装 100%、该下 SQL 时下 SQL，核对于 2026-12）
- [15] [doc] Martin Fowler，《PresentationDomainDataLayering》，https://martinfowler.com/bliki/PresentationDomainDataLayering.html （2015；三层口径、领域层最可测、层是逻辑划分不是顶层模块，核对于 2026-12）
- [16] [doc] Eric Evans，《Domain-Driven Design Reference》（2015），https://www.domainlanguage.com/wp-content/uploads/2016/05/DDD_Reference_2015-03.pdf （限界上下文/统一语言/上下文的官方定义、DDD 三点摘要，核对于 2026-12）
- [17] [doc] Microsoft Azure Architecture Center，《CQRS pattern》，https://learn.microsoft.com/en-us/azure/architecture/patterns/cqrs （单库两模型与独立库两模型两档、适用与不适用清单，核对于 2026-12）
- [18] [doc] Microsoft Azure Architecture Center，《Implement the Transactional Outbox Pattern》，https://learn.microsoft.com/en-us/azure/architecture/databases/guide/transactional-out-box-cosmos （同事务落业务对象与事件、worker 转发、至少一次投递与幂等消费，核对于 2026-12）
- [19] [doc] Martin Fowler，《UbiquitousLanguage》，https://martinfowler.com/bliki/UbiquitousLanguage.html （2006；统一语言基于领域模型、对话即对模型的测试，核对于 2026-12）
