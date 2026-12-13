# 分层与模块边界：目录不产生边界，「谁在守、破了怎么登记」才产生

> 解决什么问题：把代码分成层或模块、规定谁能依赖谁时，依赖方向由什么强制、跨模块调用与数据形状怎么约定、例外怎么登记。
> 何时读：给仓库定包结构或做多模块拆分；评审「这层不该 import 那层」；发现模块互相 import、handler 里长出 SQL；准备架构边界类面试题。
> 核对时的版本：open-ai-canvas `037b5833`、killbill `66ad031`、ruoyi-vue-pro `5fdb85d`、dify `c352bd2`、shlink `80599b8`、jeepay `e1ac908`；Fowler 三篇 bliki 于 2026-12 核对。
> 状态：定稿

## 1. 先判断：用不用，用哪种

出现这些信号才值得做：仓库出现第二条独立调用链（第二个入口、第二个存储、第二个业务域）或两个团队开始在同一棵源码树上互改；改一条业务规则要同时改 3 个以上互不相干的文件；评审反复出现「这个包不该 import 那个包」。

最土写法是全部代码放一个包里，靠命名和口头约定。它疼在：谁都能 import 谁，任何两个用例互相可见，测试只能整体起，改一处要回归全部。

| 变体 | 什么时候选 | 弱点 |
| --- | --- | --- |
| 按技术分层（入口/用例/领域/数据访问各一层） | 小粒度：单个服务内部，入口与存储单一 | 层不隔离业务变化；拿层当大系统的顶层模块，每层都会巨大 [1] |
| 按业务分模块（模块内部再分层，模块间只走暴露面） | 多业务域、多团队、顶层模块化 | 模块间契约要维护；没有工具守就按最差贡献者退化 [10] |
| 两者叠加（顶层域模块 + 模块内分层） | 中大型单体的事实标准，killbill 与 ruoyi-vue-pro 都是 | 职责双轨，文档要写清「域管什么、层管什么」 |
| 六边形/整洁（端口在核心、适配器在外） | 需要测试替身驱动核心，或第二个入口/存储在路上 | 与前两者同构，只是接口位置不同；单入口单存储时是空转 |

判断：层回答「哪些代码可以知道数据库和 HTTP」，模块边界回答「哪些用例可以互改」；两个问题不同，中型以上仓库两种边界并存——顶层按域、域内分层。
判断：层是逻辑划分不是物理部署，只适合小粒度；大系统顶层按域切模块、模块内部再分层 [1]。
判断：先做模块边界清晰的单体。几乎所有成功的微服务案例都始于单体拆分，从零按微服务设计的系统「最终陷入了严重的困境」，边界连经验丰富的架构师都难一次做对 [2]。
判断：模块边界跟着语言与规则的一致性切。大系统完全统一一个领域模型「不可行也不划算」，语言变了就该有新边界 [3]；照组织架构或数据库表切出来的边界守不住（判断）。

## 2. AI 最常写错的

| 错写 | 改成 | 为什么 |
| --- | --- | --- |
| 顶层目录按技术平铺满整仓库（controllers/services/models 各占顶层） | 顶层按业务域切模块，层藏在模块内部 | 层只适合小粒度，顶层应是「域内部分层」的模块 [1]；killbill 顶层是 16 个业务模块 [5] |
| handler 里写业务规则和 SQL | handler 只做入参、鉴权、调用、组装响应 | open-ai-canvas 的 `AGENTS.md:68` 明文这样限制 handler；规则进了 handler 就会在每个入口复制 |
| 层间全是原样转发的 DTO 和 pass-through 方法 | 每层要么转换数据形状、要么承担编排，否则合并 | 只会转发的层不隔离任何变化方向（判断） |
| 跨模块直接 import 对方 service、dal、DO | 只走对方暴露的 api 包或契约模块 | ruoyi 的新模块这么写出了 40 处破界 [10]；shlink Core 反向 import Rest 的实体 52 处 [8][10] |
| 模块 api 层返回持久化对象 | api 层出入参都用独立 DTO | `yudao-module-system/src/main/java/cn/iocoder/yudao/module/system/api/user/AdminUserApi.java:17-25` 返回 RespDTO；漏 DO 等于把表结构变成公共契约 |
| 领域函数签名里出现 Web 框架类型（gin、flask） | 域包只依赖标准库，框架类型止步于入口层 | dify 用禁运清单强制 [7]；open-ai-canvas 域包对 gin 的 import 为 0 [10] |
| 把依赖规则写进文档就认为被守住了 | 规则进文档的同时挂进 CI（导入检查、AST 扫描、架构测试） | ruoyi 只有文档没工具，新模块照样破界 [10]；dify 与 open-ai-canvas 都接进了构建 [7][4] |
| 例外用通配或整目录豁免、清单只增不删 | 例外精确到标识符、逐条带原因；移除违例时同步删条目 | open-ai-canvas 的基线拒绝 `id="*"`（`backend/internal/agent/architecture/check_test.go:135-144`）；dify 把 unmatched 设为 error，注释写明「清单只缩不长」[7] |
| 事务注解随手贴在 controller 或每个 mapper 方法上 | 事务边界放在用例编排层，跨聚合编排再上提一层 | ruoyi-vue-pro 集中在 service（`yudao-module-pay/src/main/java/cn/iocoder/yudao/module/pay/service/wallet/PayWalletServiceImpl.java:90-92`）；open-ai-canvas 分两级 [4] |
| 在业务包里 new 依赖、读全局配置 | 装配集中到组合根或每域装配模块 | killbill 每域一个装配类 [5]；shlink 每模块一个 ConfigProvider 由聚合器收口 [8] |

## 3. 落地时必须回答的问题

| 问题 | 真实项目怎么选 | 取舍 |
| --- | --- | --- |
| 依赖方向由什么强制 | open-ai-canvas：规则写在 `AGENTS.md:70`（域包不得 import `internal/service` 或 `internal/app`），agent 域另有 AST 守卫真扫描（`backend/internal/agent/architecture/check.go:193-203`） | 文档负责全仓库、工具只覆盖 agent 域；宣称「已强制」前先分清哪半有工具 |
| 依赖方向由什么强制 | dify：契约写在 `api/.importlinter:43-62` 等多组，`Makefile:89` 把 lint-imports 接进 `make lint` | Python 没有编译期可见性，边界只能挂在 lint 命令上，CI 必须真跑 |
| 依赖方向由什么强制 | ruoyi-vue-pro：只有贡献文档与评审，未查到 enforcer、ArchUnit 或导入检查 | 没有工具的边界按最差贡献者退化：新增模块直接 import 别人的 DO，40 处 [10] |
| 组合根在哪一层 | open-ai-canvas：`AGENTS.md:70` 指定 `backend/internal/app` 是 HTTP 组合根；`backend/internal/service/doc.go:3-4` 说明 service 只是别名门面 | 装配集中在 app，域包不反向 import app；守卫只覆盖 agent 域，其余靠评审 |
| 组合根在哪一层 | killbill：每个域模块自带 Guice 装配（`account/src/main/java/org/killbill/billing/account/glue/DefaultAccountModule.java:52-65`），装配接口放契约模块（`api/src/main/java/org/killbill/billing/glue/AccountModule.java:21-25`） | 声明与装配分离：接口在 api、绑定在域内，测试可整域替换装配 |
| 组合根在哪一层 | shlink：`config/config.php:12-27` 显式列出每个模块的 ConfigProvider，路由最后加载（`:33-34`） | 装配即配置聚合；新增模块改这一处，模块各自贡献依赖注入定义 |
| 模块之间怎么调用 | killbill：注入契约模块里的接口——`payment/src/main/java/org/killbill/billing/payment/core/PaymentGatewayProcessor.java:30,60-61` 用 `AccountInternalApi`、`InvoiceInternalApi` | 内部接口与插件接口同放 api 模块；照搬前确认内部接口没有跟着插件契约泄漏出去 |
| 模块之间怎么调用 | ruoyi-vue-pro：消费方只 import 对方 `api` 包并注入（`yudao-module-bpm/src/main/java/cn/iocoder/yudao/module/bpm/framework/flowable/core/candidate/BpmTaskCandidateInvoker.java:17,40,43`）；rg 统计 bpm 对 system 的 import 全落在 api 包 [10] | 命名约定边界，靠 `api` 包名自律；没有工具，见第一问的反例 |
| 跨层数据形状怎么分 | killbill：用户态 `CallContext` 与持久层 `InternalCallContext` 两套对象，后者 javadoc 标「Internal use only」（`api/src/main/java/org/killbill/billing/callcontext/InternalCallContext.java:31-34`），转换固定在工厂（`PaymentGatewayProcessor.java:67`） | 内部上下文携带租户与审计字段；DAO 不再翻译，转换点全仓库只有一处 |
| 跨层数据形状怎么分 | open-ai-canvas：`backend/internal/service/aliases_types.go:3-7` 把 app 包的类型用别名再导出给 handler/cmd | 不复制 DTO，类型面单一；别名清单手工维护，改名靠编译器兜底 |
| 事务边界划在哪层 | ruoyi-vue-pro：集中在 service 层，`PayWalletServiceImpl.java:90-92` 用 `REQUIRES_NEW` 建钱包、`:130` 指定隔离级别 | 事务与用例同层；controller 和 mapper 不碰事务注解 |
| 事务边界划在哪层 | open-ai-canvas：单聚合事务在 repository（`backend/internal/repository/tools.go:21` 的 `db.Transaction`），跨 repo 编排上提到 app（`backend/internal/app/channel_catalog_snapshot.go:103` 换 repo 句柄） | 两级事务：repo 管原子性、app 管跨域编排；HTTP 层不出现事务 |
| 公共能力何时抽成独立模块 | jeepay：消息与对象存储抽成 components 独立模块，应用按需依赖（`pom.xml:23-31` 模块注释写明职责、`jeepay-manager/pom.xml:36`）[9] | 在第二个使用方出现后抽，抽的是稳定基础设施而非业务函数 |
| 公共能力何时抽成独立模块 | killbill：公共 util 模块长成全仓库最大（255 个 main Java 文件，account 只有 19 个 [10]） | 反例：公共模块没有准入机制就会吞掉一切；给 util 写准入标准比事后拆容易 |
| 框架无关做到什么程度 | dify：`api/.importlinter:43-62` 禁止 domain 导入 flask、sqlalchemy、celery、configs 等 15 组 | 框架无关不靠自觉，靠禁运清单；域目录只放纯域代码 |
| 框架无关做到什么程度 | open-ai-canvas：域包（canvas/payment/skills/auth/generation）零 gin import [10]，但 repository 直接依赖 GORM | 只解耦最容易换的一侧（Web 框架）；ruoyi-vue-pro 干脆全盘接受 Spring（`PayWalletServiceImpl.java:90`），换框架等于重写，是显式取舍 |
| 例外怎么登记 | open-ai-canvas：逐条登记带原因（`backend/internal/agent/architecture/baseline.json:3-13`），拒绝通配豁免（`backend/internal/agent/architecture/check_test.go:135-144`），基线只能降不能涨（`check_test.go:97-115`） | 例外精确到标识符并写明偿还计划；没有「先临时豁免」的口子 |
| 例外怎么登记 | dify：违例逐条写进 `ignore_imports`，`unmatched_ignore_imports_alerting = error` 让清单只缩不长（`api/.importlinter:105-107`） | 例外随迁移收缩；依赖被删后旧条目会报错，逼人清理 |

## 4. 真实项目的落地骨架

三段都原样摘自快照，只省略与决定无关的行。

**open-ai-canvas**：`backend/internal/agent/architecture/check.go:193-203`（commit `037b5833`）

```go
func (s *scanner) fileFindings(src *source) []Finding {
	findings := []Finding{}
	for _, spec := range src.file.Imports {
		path, _ := strconv.Unquote(spec.Path.Value)
		if strings.Contains(path, "/internal/app") && pathBoundary(path, "/internal/app") || strings.Contains(path, "/internal/service") && pathBoundary(path, "/internal/service") {
			findings = append(findings, Finding{ID: src.path + ":import:" + path, Rule: "dependency", Value: 1, Detail: "Agent domain packages must not import app/service"})
		}
	}
	lines := len(strings.Split(strings.TrimSuffix(string(src.body), "\n"), "\n"))
	if lines > 600 {
		findings = append(findings, Finding{ID: src.path + ":file_lines", Rule: "file_lines", Value: lines, Limit: 600, Detail: "production Go file exceeds 600 lines"})
	}
```

一句话：不用 lint 插件，一个基于 AST 的测试把「域包不得 import 组合根」变成 go test 失败。

**killbill**：`account/src/main/java/org/killbill/billing/account/glue/DefaultAccountModule.java:52-65`（commit `66ad031`）

```java
    protected void installAccountDao() {
        bind(AccountDao.class).to(DefaultAccountDao.class).asEagerSingleton();
    }

    @Override
    public void installAccountUserApi() {
        bind(AccountUserApi.class).to(DefaultAccountUserApi.class).asEagerSingleton();
    }

    @Override
    public void installInternalApi() {
        bind(AccountInternalApi.class).to(DefaultAccountInternalApi.class).asEagerSingleton();
        bind(ImmutableAccountInternalApi.class).to(DefaultImmutableAccountInternalApi.class).asEagerSingleton();
    }
```

一句话：每个域自带装配模块，把契约模块声明的接口绑定到本域实现；跨模块消费方只见接口不见实现。

**dify**：`api/.importlinter:43-62`（commit `c352bd2`）

```ini
[importlinter:contract:domain-boundary]
name = Domain code depends on no application, persistence, framework, configuration, queue, transport, or legacy kernel code
type = forbidden
source_modules =
    domain
forbidden_modules =
    adapters
    celery
    configs
    controllers
    core
    enterprise
    extensions
    flask
    models
    repositories
    services
    sqlalchemy
    tasks
    werkzeug
```

一句话：框架无关写成「domain 禁止导入的 15 组清单」，由 lint-imports 在 `make lint` 里强制。

## 5. 真实项目怎么做

| 项目 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| killbill | `pom.xml:33-50` | 顶层 16 个 Maven 模块按业务域切（account/api/catalog/invoice/payment 等），api 是纯契约模块 | 契约独立成模块给插件与跨模块调用共用；impl 模块间仍有直接依赖（`payment/pom.xml:110` 依赖 api，也依赖 account），api 不等于模块间纪律 |
| killbill | `api/src/main/java/org/killbill/billing/account/api/AccountInternalApi.java:27` | 跨模块内部调用也走 api 模块的 `InternalApi` 接口 | 用户 API 与内部 API 同放契约模块；照搬前确认内部接口没有跟着插件契约泄漏 |
| ruoyi-vue-pro | `yudao-module-system/src/main/java/cn/iocoder/yudao/module/system/api/user/AdminUserApi.java:17-25` | 模块只暴露 `api` 包：接口加 DTO 子包，实现留在本模块 | 对外类型面最小；无工具守，见下一行 |
| ruoyi-vue-pro | `yudao-module-pms/src/main/java/cn/iocoder/yudao/module/pms/dal/dataobject/pm/workitem/PmsWorkItemDO.java:11` | 新增的 pms/oa/hrm 直接 import `system.dal.dataobject` 的 DO，全仓库 40 处 [10] | 约定边界按最差贡献者退化；教训是挂工具，不是更严的评审 |
| dify | `api/.importlinter:43-62` | domain 层禁运 flask/sqlalchemy/celery/configs/services/models 等 15 组 | 框架无关用禁运清单表达；正向白名单更难维护 |
| shlink | `composer.json:74-79` | 三个模块 = 三个 PSR-4 命名空间（CLI/Core/Rest），`config/config.php:12-27` 聚合装配 | 模块是目录与命名约定，语言层不设防；Core 反向 import Rest 的 ApiKey 实体（`module/Core/src/ShortUrl/Spec/BelongsToApiKey.php:11,15,23`） |
| open-ai-canvas | `backend/internal/service/doc.go:3-4` | service 包只做别名再导出（`backend/internal/service/aliases_types.go:3-7`），实现全在 internal/app | 稳定导入面与实现分离，重构时 handler/cmd 的 import 不动；别名清单手工维护 |
| open-ai-canvas | `backend/internal/agent/architecture/check.go:193-203` | AST 守卫禁 agent 域 import app/service，违例让 go test 失败 | 守卫只覆盖 agent 域；其余域的同一条规则在 `AGENTS.md:70` 靠评审 |
| jeepay | `pom.xml:23-31` | 公共基础设施抽成独立 components 模块（mq/oss），应用按需依赖（`jeepay-manager/pom.xml:36`）[9] | 在第二个使用方出现后抽；pom 注释顺手写明每个模块的职责 |

## 6. 怎么验证

- 新增一个违例导入，构建必须失败才算边界存在：dify 跑 `make lint`，其中第 89 行就是 lint-imports（`Makefile:78-89`），billing 边界另有 ruff banned-api 兜底（`api/.ruff.toml:89-102`），新 SQLAlchemy 模型的 TypeBase 规则由 ast-grep 守卫执行（`dify/scripts/check_no_new_base_model.py:2-11`、`dify/scripts/ast_grep_rules/no_new_base_model.yml:1-4`，规则说明在 `api/AGENTS.md:35-38`）；open-ai-canvas 跑 `go test ./internal/agent/architecture`，对真实 backend 目录做检查（`backend/internal/agent/architecture/check_test.go:117-133`）。
- 守卫自身要有负例与棘轮测试：open-ai-canvas 在临时目录构造违例导入并断言被识别（`backend/internal/agent/architecture/check_test.go:36-50`），并断言基线只降不涨（`check_test.go:97-115`）。
- 没有工具时的替代验证是一次性导入审计：`rg -o "import cn\.iocoder\.yudao\.module\.system\.[a-zA-Z.]+" --no-filename yudao-module-bpm` 数出 bpm 对 system 的 import 全落在 api 包 [10]。审计不能替代每次构建都跑的守卫。

## 7. 什么时候不该这么做

- 脚本、CRUD 后台、一次性任务：两层（入口 + 数据访问）足够；层间只剩原样转发的 DTO 和 pass-through 方法时等于没有层，直接合并（判断）。
- 只有一个入口、一种存储且可预见保持如此：端口/适配器的多端口是空转的间接层；它的真实信号是需要测试替身驱动核心，或第二个入口在路上（判断）。
- 现有代码里争论「分层、六边形还是整洁」：三者画出几乎同构的代码，换名字不产生代码价值（判断）。
- 边界还没稳就把模块调用升级成网络调用：模块边界错了能重排，服务边界错了要回滚数据 [2]。
- 单人维护的小系统切多个模块或上下文：给自己制造防腐层与装配工作（判断）。
- 没有第二个使用方就抽公共模块：killbill 的 util 长成 255 个文件的最大模块 [10]；公共模块一旦存在，所有域都往里放（判断）。
- 该不该抽象、抽多细的总框架在 `skills/playbook-ai-coding/references/rigor/design-principles.md`，本卡不重复。

## 面试追问

- Go 的 `internal/` 为什么是硬边界，Java 单体的等价物是什么？→ Go 编译器强制 `internal/` 只能被父目录树 import；Java 单体语言层只有包级私有，工业做法是 Maven 拆模块加契约模块（killbill 的 api [5]）或挂架构测试，纯包约定守不住（ruoyi 的破界 [6]）
- 边界工具化到什么程度算够？→ 至少「新增违例导入让构建失败」：dify 的 lint-imports [7]、open-ai-canvas 的 AST 测试 [4]；只写文档的边界已被 ruoyi 的 40 处破界证伪 [10]

## 来源

- [1] [doc] Martin Fowler — PresentationDomainDataLayering（2015）。三层口径（presentation/domain/data）、「so it's good to get as much logic as you can into a domain layer」、「These layers are logical layers not physical tiers」、「it should only be applied at a relatively small granularity」、「you should split your top level into domain oriented modules which are internally layered」，均于 2026-12 核对。https://martinfowler.com/bliki/PresentationDomainDataLayering.html
- [2] [doc] Martin Fowler — MonolithFirst（2015）。「Almost all the successful microservice stories have started with a monolith that got too big and was broken up」、从零按微服务建的系统「has ended up in serious trouble」、「even experienced architects working in familiar domains have great difficulty getting boundaries right at the beginning」，均于 2026-12 核对。https://martinfowler.com/bliki/MonolithFirst.html
- [3] [doc] Martin Fowler — BoundedContext（2014）。大系统「total unification of the domain model for a large system will not be feasible or cost-effective」、模型需「internally consistent」、边界「Usually the dominant one is human culture」与「you need a different model when the language changes」，均于 2026-12 核对。https://martinfowler.com/bliki/BoundedContext.html
- [4] [oss] ddcat-ai/open-ai-canvas，MIT，commit `037b5833`。`AGENTS.md`、`backend/internal/service/doc.go`、`backend/internal/service/aliases_types.go`、`backend/internal/agent/architecture/check.go`、`backend/internal/agent/architecture/check_test.go`、`backend/internal/agent/architecture/baseline.json`、`backend/internal/agent/architecture/README.md`、`backend/internal/repository/tools.go`、`backend/internal/app/channel_catalog_snapshot.go`。https://github.com/ddcat-ai/open-ai-canvas
- [5] [oss] killbill/killbill，Apache-2.0，commit `66ad031`。`pom.xml`、`api/src/main/java/org/killbill/billing/account/api/AccountInternalApi.java`、`api/src/main/java/org/killbill/billing/callcontext/InternalCallContext.java`、`api/src/main/java/org/killbill/billing/glue/AccountModule.java`、`account/src/main/java/org/killbill/billing/account/glue/DefaultAccountModule.java`、`payment/pom.xml`、`payment/src/main/java/org/killbill/billing/payment/core/PaymentGatewayProcessor.java`。https://github.com/killbill/killbill
- [6] [oss] YunaiV/ruoyi-vue-pro，MIT，commit `5fdb85d`。`yudao-module-system/src/main/java/cn/iocoder/yudao/module/system/api/user/AdminUserApi.java`、`yudao-module-bpm/src/main/java/cn/iocoder/yudao/module/bpm/framework/flowable/core/candidate/BpmTaskCandidateInvoker.java`、`yudao-module-pay/src/main/java/cn/iocoder/yudao/module/pay/service/wallet/PayWalletServiceImpl.java`、`yudao-module-pms/src/main/java/cn/iocoder/yudao/module/pms/dal/dataobject/pm/workitem/PmsWorkItemDO.java`。https://github.com/YunaiV/ruoyi-vue-pro
- [7] [oss] langgenius/dify，Apache-2.0 修改版（附加条件，见仓库 LICENSE），commit `c352bd2`。`api/AGENTS.md`、`api/.importlinter`、`api/.ruff.toml`、`dify/Makefile`、`dify/scripts/check_no_new_base_model.py`、`dify/scripts/ast_grep_rules/no_new_base_model.yml`。https://github.com/langgenius/dify
- [8] [oss] shlinkio/shlink，MIT，commit `80599b8`。`composer.json`、`config/config.php`、`DEVELOPING.md`、`module/Core/src/ShortUrl/Spec/BelongsToApiKey.php`。https://github.com/shlinkio/shlink
- [9] [oss] jeequan/jeepay，LGPL-3.0，commit `e1ac908`。`pom.xml`、`jeepay-manager/pom.xml`、`jeepay-components/`。https://github.com/jeequan/jeepay
- [10] [exp] 本卡在快照上跑的可复现统计（2026-12，rg 导入计数、`find -name '*.java' | wc -l` 文件数）：killbill api/util/payment/invoice/account 的 main Java 文件数为 116/255/123/119/19；ruoyi-vue-pro 的 bpm 对 system 的 import 共 104 处、全部落在 api 包（api.user 56、api.dept 40、api.sms 4、api.permission 4），mall/bpm 对 pay 的 import 只落在 api 与 enums 包（api.refund 11、api.order 10、api.transfer 8、api.notify 3、api.wallet 2）；pms/oa/hrm 对 `system.dal.dataobject` 的 import 40 处（AdminUserDO 32、DeptDO 8）；shlink 的 Core 对 `Shlinkio\Shlink\Rest` 的 import 52 处（ApiKey 43、Role 6、Spec 3）；open-ai-canvas 的 canvas/payment/skills/auth/generation 域包对 gin-gonic 的 import 0 处。

## 延伸阅读

- Alistair Cockburn《Hexagonal Architecture（Ports and Adapters）》原文：https://alistair.cockburn.us/hexagonal-architecture/
- Robert C. Martin《The Clean Architecture》：https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html
- 《Architecture Patterns with Python》（Cosmic Python）分层与 Service Layer 章节，官网可免费在线阅读
