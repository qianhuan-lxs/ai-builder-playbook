# 分层、依赖方向与 API 合同

解决什么问题：服务长到几千个文件后，最常出两类事故——(1) 层与层互相穿透，改一个表字段牵动 HTTP 层；(2) HTTP 层把内部错误原文直接吐给用户，泄漏实现与敏感信息。本文用 `ddcat-ai/open-ai-canvas`（Go + Gin + GORM）作参照实现，先讲问题与取舍，再讲做法；Java/Spring 的对照物随文标注。示例均出自该项目同一 commit 的实现 [2]。第 1 节前半给出一个虚构教学产品「AI 写作工作台」的完整分层产出物（目录树、接口签名、一个端点的全链路），示例代码是说明性内容，不来自真实项目；多租户的租户上下文与数据归属细节见 `skills/playbook-classic-solutions/references/scenarios/multi-tenant.md`，本文只讲分层与合同。

## 1. 贯穿示例：从需求到目录树与接口签名

需求：AI 写作工作台「POST /api/projects/:id/generations」——团队成员为一个项目的草稿创建 AI 生成任务，创建时按预估成本冻结团队配额。

**产出物一：目录与依赖方向**（`→` 表示允许的 import 方向）：

```text
writer/
├── cmd/server/main.go        # 组合根：构造 repo → 注入域 service → 注册 handler
├── internal/handler/         # HTTP 层 → generation, quota, kernel
├── internal/generation/      # 生成任务域（编排 + 状态机）→ kernel；经 port 反向依赖存储
├── internal/quota/           # 配额域 → kernel；经 port 反向依赖存储
├── internal/repository/      # GORM，实现各域 port → model, kernel
└── internal/kernel/          # AppError、错误码、reason 枚举 + internal/model 表结构
```

**产出物二：层间接口签名**（消费方定义所需的最小接口，见第 4 节）：

```go
// internal/generation/port.go —— 领域层需要的存储能力
type Store interface {
    CreateTaskWithFreeze(ctx context.Context, in FreezeAndCreateInput) (int64, error)
}
// internal/generation/service.go —— 领域编排入口
func (s *Service) CreateTask(ctx context.Context, teamID string, in CreateInput) (Task, error)
// internal/quota/service.go
func (s *Service) EstimateAndFreeze(ctx context.Context, teamID string, in CreateInput) (int64, error)
// internal/repository/generation.go —— repository 实现 port，不反向 import 域包之外的东西
func (r *Repo) CreateTaskWithFreeze(ctx context.Context, in generation.FreezeAndCreateInput) (int64, error)
```

**产出物三：一个端点的全链路**（每跳只做该层的事）：

1. 路由注册在鉴权中间件**之后**：`api.POST("/projects/:id/generations", h.CreateGeneration)`——中间件顺序即语义。
2. handler 提取身份与团队归属：`teamID, ok := h.requireTeamMember(c, projectID)`，非成员直接投影 403；`ShouldBindJSON` 失败投影 400 + reason `invalid_request`。
3. service 估成本、冻结配额、落 queued 任务（一个事务），领域层保证初始状态只能是 `queued`。
4. repository 执行 GORM 事务，无业务判断；handler 投影 `201 + {code:0, data:TaskDTO, msg:""}`，service 错误统一走 `h.fail(c, err)`。

这个形状与参照项目真实读路径（GET /api/tasks/:id 的七跳，见下节）同构。

## 2. 分层与调用链

**为什么分层**：层的本质是「变更频率与抽象级别的隔离」。HTTP 层频繁变动（参数、文案、协议），业务编排中等变动，数据结构最少变动。层间只允许单向依赖，变更才能被限制在单层内。

参照项目的分层与职责 [1]：

| 层 | 职责 | 不该做 |
| --- | --- | --- |
| handler | HTTP 入参解析、鉴权上下文提取、限流触发、调用 service、组装响应 | 业务判断、SQL 查询 |
| service | 稳定导入面（本项目是纯别名再导出层，见第 3 节） | 承载业务逻辑 |
| app | 组合根：装配依赖 + 尚未拆出的业务编排 | 被域包反向 import |
| 域包 | 单个业务域的实现（auth / canvas / assets / platform 等） | import app 或 service |
| repository | GORM 查询、事务、行锁 | 业务策略 |
| model | 结构、枚举 | 调用外部服务 |

**一条真实读路径**（GET /api/tasks/:id），逐跳看职责怎么落 [1]：

1. 路由注册 `r.GET("/tasks/:id", ...)`（`backend/internal/handler/routes.go:101`）。
2. handler 解析当前用户与内容属主键（`backend/internal/handler/user_data.go:27-33`、`backend/internal/handler/auth.go:664-673`）。
3. 会话校验：读 Cookie、按 sessionID 查会话行、SHA-256 比对 token、查过期与用户状态（`backend/internal/auth/auth.go:489-518`）；多标签页切换账号用 `X-Canvas-Expected-User` header 兜底（`backend/internal/handler/auth.go:669-671`）。
4. 团队场景把个人属主键换成 `t:<teamID>`（`backend/internal/model/models_team.go:8`）。
5. service 查任务：`repo.TaskForUser(userID, id)` 的 SQL 本身带 `user_id = ?` 条件（`backend/internal/app/service.go:321-328`、`backend/internal/repository/repository_tasks.go:34-40`）——**归属校验下沉到查询本身**，而不是查出来再 if 一把。
6. repository 只有 GORM `First`，无业务判断（`backend/internal/repository/repository_tasks.go:19-25`）。
7. handler `ok()` 输出统一信封（`backend/internal/handler/response.go:17-19`）。

**判断：** 「权限/归属校验写在 SQL 条件里」比「先查再判断」更安全也更省事：不存在忘记判断的分支，也不会多查一行。Java 里等价于 MyBatis mapper 里写死 `where user_id = #{userId}`，而不是查出实体后在 service 里比对。

**何时不该这么做：** 管理后台跨用户查询、异步任务按 ID 领取等场景本来就没有「当前用户」语义，硬套 `user_id = ?` 反而写不出查询；此时归属约束应换成「显式的授权上下文对象」传入 service。

## 3. 稳定导入面：service 别名层为何存在

**问题**：参照项目的组合根 `internal/app` 有 883 个 Go 文件 [1]，正在持续向域包拆分。若 handler/cmd 直接 import app，每拆出一个域包，所有调用方都要跟着改 import。

**做法**：`internal/service` 只做「别名再导出」，不写任何业务逻辑。包注释明说「本包是 HTTP 组合根的稳定导入路径。业务实现在 internal/app，这里只再导出类型、常量和包级函数，避免 handler/cmd 改 import」（`backend/internal/service/doc.go:3-4`）[1]。三种再导出形式 [1]：

- 类型别名：`type RegisterRequest = auth.RegisterRequest`，先从域包别名到 app（`backend/internal/app/auth_bridge.go:13-62`），再从 app 别名到 service（`backend/internal/service/aliases_types.go:5-80`，该文件 448 行全是类型别名）；
- 包级变量别名：`var New = app.New` 等 60 余个符号（`backend/internal/service/aliases_funcs.go:41`，文件范围 5-71）；
- 常量别名：`backend/internal/service/aliases_consts.go`（93 行）。

于是 `service.Service` 就是 `app.Service`，没有第二个类型。

**Java 对照**：这等价于 Maven 多模块里 `xxx-api` 与 `xxx-impl` 的关系，但 Go 用类型别名零成本实现，没有接口与多态，编译期强制 `internal/` 外部不可见。

**何时不该这么做：** 判断：小服务（几个包就能装下）不需要别名层——多一层间接就要多一层跳转阅读成本。别名层的价值随「组合根正在拆分、调用方数量多」而增长，它是一项为迁移期服务的投资，不是分层教条。

## 4. 依赖反转：域包定义 Host 接口，组合根桥接

**问题**：域包需要上层能力（管理权限校验、密钥加密、发放注册奖励、限流准入），但「域包不得 import `internal/service` 或 `internal/app`」，否则依赖成环。

**做法**：域包自己定义所需能力的最小接口，组合根实现并注入。`internal/auth` 定义 `Host` 接口（`RequireAdmin`、`EncryptSecret`、`EnsureSignupBonus`、`AllowRequest` 等），注释直接写明「Host 由组合根注入，避免 auth → service 回环」（`backend/internal/auth/host.go:16-29`）；app 侧 `authHost` 桥接结构实现它（`backend/internal/app/auth_bridge.go:64-73`），并在 `app.New` 里显式装配 `auth.New(repo, authHost{...}, nil)`（`backend/internal/app/service.go:185`）[1]。同款桥接还有 workbench、platform、prompts、pose_library、inspiration_feed 等 6 处 bridge/gate [1]。

**Java 对照**：Spring 的依赖倒置——域模块声明 interface，组装模块用 `@Bean` 提供实现。差异：这里没有 IoC 容器，装配全部手写在 `app.New`，可见、可 grep、无反射魔法。

**何时不该这么做：** 判断：接口不是越多越好。只有当「域包需要回调上层」时才定义 Host 接口；域包能自洽的逻辑（密码哈希、会话校验）就留在域包内，不要把每个函数都抽象成接口。

## 5. 用测试强制依赖方向

**问题**：「域包不得 import app/service」如果只靠 code review 约定，一定会漂移——新同事、AI 生成代码、赶工期都会破坏它。

**做法**：把架构规则写成测试。参照项目用 go/parser 扫描整个仓库的 AST，规则 `dependency` 检查域包 import `internal/app` / `internal/service`（`backend/internal/agent/architecture/check.go:197-198`），并对仓库根真实执行（`check_test.go:117-133`）[1]；还带 ratchet 式 baseline 记录存量债务、只许减不许增（`check_test.go:97-115`）[1]。自己的项目最小可用版本——一个约 30 行的表驱动测试：

```go
func TestHandlerLayerImports(t *testing.T) {
    banned := map[string]bool{"writer/internal/repository": true, "gorm.io/gorm": true}
    err := filepath.WalkDir("../handler", func(path string, d fs.DirEntry, err error) error {
        if err != nil || d.IsDir() || !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
            return err
        }
        f, perr := parser.ParseFile(token.NewFileSet(), path, nil, parser.ImportsOnly)
        if perr != nil { return perr }
        for _, imp := range f.Imports {
            if banned[strings.Trim(imp.Path, `"`)] {
                t.Errorf("%s imports banned package %s", path, imp.Path)
            }
        }
        return nil
    })
    if err != nil { t.Fatal(err) }
}
```

**Java 对照**：ArchUnit 单元测试。差异：Go 用 go/parser 源码级扫描而非字节码；ratchet baseline 是两个生态都值得抄的技巧。

**何时不该这么做：** 判断：AST 守护只能查「结构事实」（import 方向、行数、圈复杂度），查不出「语义事实」（这层是否写了业务逻辑）。后者仍要靠分层 review，不要以为有了守护测试就万事大吉。

## 6. 统一响应信封与错误码

**为什么不用 HTTP 200 包一切**：所有失败都返回 200 + 业务码，会让网关、监控、重试策略全部失灵（它们只能看 HTTP status），也让「HTTP 层成功、业务层失败」两种语义混在一起。参照项目明确选择了双通道 [1]。

**信封结构**：`{code, data, msg, reason}`。成功 `code: 0`；失败时 `code` 默认等于 HTTP status，需要区分同一状态的不同原因时用 `status*100+n`（规则写在常量注释里，`backend/internal/kernel/error_codes.go:3-4`）[1]。

**字段分工**：`reason` 是稳定的机器可读枚举（前端按 reason 分支处理，不解析 msg）；`msg` 面向人；`kernel.AppError` 的注释要求 Message 必须可安全展示，`Cause` 只进日志不进响应（`backend/internal/kernel/errors.go:3-13`），`Unwrap` 返回 Cause 支持 `errors.As/Is` 链（`backend/internal/kernel/errors.go:22-27`）[1]。

**贯穿示例：AI 写作工作台的错误码表**（先建表再写 handler，错误码是合同的一部分）：

| HTTP | code | reason | 语义 | 前端分支 |
| --- | --- | --- | --- | --- |
| 400 | 400 | `invalid_request` | JSON 解析/参数形状错误 | 提示重试输入 |
| 401 | 40101 | `unauthenticated` | 未登录或会话过期 | 跳登录 |
| 403 | 403 | `forbidden` | 非团队成员或非属主 | 提示无权限 |
| 403 | 40301 | `quota_exceeded` | 配额不足 | 引导升级/等待重置 |
| 404 | 404 | `not_found` | 项目/任务不存在或不属于你 | 提示不存在 |
| 409 | 40901 | `duplicate_request` | 同一幂等键重复提交（body 不一致） | 提示勿重复提交 |
| 422 | 422 | `unprocessable_content` | 语义校验失败（草稿已锁定） | 展示具体原因 |
| 429 | 42901 | `rate_limited` | 限流命中，带 `Retry-After` 头 [6] | 倒计时重试 |
| 500 | 500 | `internal` | 未分类错误，原文只进日志 | 提示稍后再试 |

**handler 投影**：`failService` 用 `errors.As` 逐级匹配错误类型（带冷却时间的邮件错误 → ModelError → AppError → 兜底），把内部错误类型投影为信封（`backend/internal/handler/response.go:30-48`）；未分类错误走 `failInternal`，保留真实 HTTP status 但绝不把错误原文写进响应（`backend/internal/handler/response.go:80-87`）；5xx 日志只记错误**类型**不记内容，避免密钥或上游响应体进日志（`backend/internal/handler/response.go:63-69,114-129`）[1]。

**Java 对照**：RFC 9457 Problem Details（`application/problem+json`，标准字段 `type/title/status/detail/instance`，允许加扩展成员且客户端必须忽略不认识的扩展）+ `@ControllerAdvice` 全局异常处理 [3]。差异：信封把 `code/reason` 放进 body，比 problem-type URI 更紧凑；两者都满足「机器可读 + 人可读 + 不泄内部细节」。

**何时不该这么做：** 判断：内部服务间调用（无浏览器消费方）不需要 reason/msg 的展示分工，直接用 gRPC status 或标准错误码更简单。信封是为「多端消费同一 API」设计的。

## 7. HTTP status 映射规则

映射规则汇总 [1]：

1. `code` 默认 = HTTP status：404 就是 404，不用 200 套 404。status 的标准语义以 RFC 9110 为准（409 Conflict、422 Unprocessable Content 等都定义在其第 15.5 节）[8]。
2. 同一 status 需要细分原因时用 `status*100+n`（如 `42901` = 429 限流），保证看到 code 就知道 HTTP status 与细分序号。
3. reason 提供默认映射函数 `ReasonForStatus`（status → 默认 reason，`backend/internal/kernel/error_codes.go:68-94`），业务 reason 枚举按接口语义逐个补充（`backend/internal/kernel/error_codes.go:27-66`）。
4. Handler 侧每个敏感操作显式声明自己的失败语义：如限流命中返回 429 + `Retry-After`（429 由 RFC 6585 定义，响应可带 `Retry-After` 头 [6]），协调器不可用返回 503（失败关闭）（`backend/internal/handler/security.go:142-160`）[1]。

**常见反例与修法**：

- 错误：所有校验失败一律 400。为什么错：前端无法区分「语法写错了」和「业务状态不允许」，重试策略只能瞎猜。正确：请求形状错误 400，语义不允许 422，状态冲突（重复提交、状态机非法迁移）409。
- 错误：内部错误把 `err.Error()` 原文塞进 `msg`。为什么错：上游响应体、SQL 片段、路径全泄漏给客户端。正确：`msg` 用固定文案，原文进日志（参照项目 `failInternal`）[1]。
- 错误：403 与 404 混用（怕泄露存在性就全回 404）。为什么错：对协作型产品，成员看得到项目却打不开时返回 404 是反直觉的；正确做法是按接口的安全模型显式选择并写进合同。

**何时不该这么做：** 判断：不要为每个错误都造细分码。细分码是给「前端要按它分支」的场景用的；只是日志排查用的错误，reason 枚举或日志 ID 就够了。

## 8. 分页、过滤、排序参数约定

列表接口的参数是合同的一部分，三个问题各有一个默认答案与例外分支。

**分页怎么选**（游标式设计参考 Google AIP-158：`page_size` 请求字段 + 响应里的不透明 `next_page_token`，超过上限时服务端收敛到上限值）[4]：

| 场景 | 选什么 | 为什么不选另外的 |
| --- | --- | --- |
| 时间线/无限流（任务列表、账本流水） | keyset 游标：`WHERE (created_at, id) < (?, ?) ORDER BY created_at DESC, id DESC LIMIT n` | offset 深翻页扫描全部跳过行；且插入新行会让 offset 页错位 |
| 管理后台小表、需要跳页 | offset + total | keyset 无法跳页；小表 offset 的代价可接受 |
| 对外开放 API | 不透明 token（AIP-158 式）[4] | 暴露内部排序键的实现细节，换索引就破坏客户端 |

**过滤**：归属条件永远是第一个谓词（`team_id = ?`，见第 2 节判断）；业务过滤字段逐个白名单登记，未登记的参数直接忽略并记录，而不是拼进查询。判断：允许任意字段过滤等于把索引规划权交给客户端。

**排序**：排序字段白名单映射到固定 SQL（`sort=created_at → ORDER BY created_at DESC`），不允许客户端传列名——列名拼进 SQL 就是注入面。默认排序必须稳定：排序键相同行的次序要确定，实践上总是追加主键做 tiebreaker（`ORDER BY created_at DESC, id DESC`）。

**常见反例与修法**：错误：`ORDER BY ${req.Sort}`。为什么错：客户端可控内容进了 SQL 结构位。正确：`switch req.Sort { case "created_at": ... default: ... }` 白名单映射。

## 9. API 变更的兼容策略

核心约束：同一大版本内，已有客户端不能被破坏（Google AIP-180 对向后兼容的定义：「Existing client code must not be broken by a service updating to a new minor or patch release」）[5]。

| 变更 | 是否破坏性 | 安全做法 |
| --- | --- | --- |
| 响应加新字段 | 否 | 直接加；客户端忽略未知字段是合同的一部分 |
| 请求加可选字段 | 否 | 直接加，给出默认值 |
| 删字段 / 改字段语义 | 是 | 三步走：文档标 deprecated → 双写或停止写入观察 → 确认无流量后从合同删除 |
| 改 reason 枚举含义 | 是 | reason 只新增、不复用；旧值含义冻结 |
| 收紧校验 | 是 | 宽进严出：旧客户端传的合法值不能突然 400 |
| 改错误码/HTTP status | 是 | 新旧并行一段时间（按 reason 新增），让前端先分支 |

**版本化怎么选**：判断：前后端同一仓库、同节奏部署的内部产品，不需要 URL 版本号——部署是原子的，「兼容窗口」由同一次发布保证；对外多租户 API（第三方拿着旧 token 长期不升级）才需要 `/v2/` 这类显式版本。选错的后果：内部产品上 `/v2/` 会变成永久双实现负担；对外 API 不加版本则每次改字段都是事故。

## 10. OpenAPI：合同怎么维护

参照项目的选择：`//go:embed` 内嵌 7073 行静态 OpenAPI 3.0 规范，`GET /api/openapi.yaml` 直接返回（`backend/internal/handler/openapi_embed.go:5-6`、`backend/internal/handler/api.go:72-76`）[1]；文档明确「不从规范生成 TypeScript 客户端」，用 redocly lint 校验规范质量（`docs/content/docs/backend/http-api.mdx:438`、`http-api.mdx:440`）[1]。OpenAPI 3.0 是「标准的、语言无关的 HTTP API 接口描述」，人和机器都能在不看源码/文档/抓包的情况下发现服务能力 [7]。

**取舍**：codegen（从规范生成客户端）与手写代码 + 静态规范 + lint 是两条路线。前者保证类型一致但生成物常与手写业务类型冲突；后者合同由人审、错误语义（reason 分支）天然表达在文档里，代价是要靠纪律保持规范与实现一致，所以配 lint 兜底 [1]。判断：前端后端同一仓库、错误语义复杂（按 reason 分支）的团队更适合后者；对外卖 API、多语言客户端的场景更适合 codegen。

## 11. 与 Java（Spring）分层对照表

| 本文概念 | Java/Spring 对应 |
| --- | --- |
| handler（Gin） | `@RestController` + `@RequestMapping` |
| 域包 service | `@Service`（差异：Go 无注解扫描，装配手写） |
| repository（GORM） | Spring Data JPA Repository / MyBatis mapper |
| kernel.AppError + `h.fail()` 投影 | 自定义异常体系 + `@RestControllerAdvice` |
| 信封 `{code,data,msg,reason}` | Problem Details（RFC 9457）[3] 或自定义 body + 全局 handler |
| AST 依赖守护测试 / 静态 OpenAPI + lint | ArchUnit；springdoc-openapi 或手写规范 + spectral lint |


## 12. 何时不这么做（汇总）

- 判断：三人以内的小服务：一个 `handler` 包 + 一个 `store` 包足够，别名层、Host 接口、AST 守护都是规模税。
- 判断：面向内部运维的工具 API 不需要 reason/msg 分工和 OpenAPI lint，README + curl 示例更快。
- 判断：别把「分层」执行成「每层只透传参数」。若一层不做任何增值（校验、装配、归属条件、错误投影），先删层再谈架构。

## 来源

- [1] [oss] ddcat-ai/open-ai-canvas（MIT），commit `037b5833`：文中 `backend/**`、`docs/**` 路径:行号均基于该 commit 的代码与文档阅读。
- [2] [case] `ddcat-ai/open-ai-canvas`（MIT）的 Go 后端实现，commit `037b58332f972d37f3d37f5ac29c629d664079d4`：https://github.com/ddcat-ai/open-ai-canvas/tree/037b58332f972d37f3d37f5ac29c629d664079d4。
- [3] [doc] RFC 9457，Problem Details for HTTP APIs：https://www.rfc-editor.org/rfc/rfc9457.html —— 支撑 application/problem+json 媒体类型、type/title/status/detail/instance 标准字段、扩展成员须被客户端忽略。
- [4] [doc] Google AIP-158，Pagination：https://google.aip.dev/158 —— 支撑 page_size/next_page_token 契约、token 必须不透明、超限 page_size 收敛到上限。
- [5] [doc] Google AIP-180，Backwards compatibility：https://google.aip.dev/180 —— 支撑「同一大版本内 minor/patch 更新不得破坏既有客户端」的兼容定义。
- [6] [doc] RFC 6585，Additional HTTP Status Codes：https://www.rfc-editor.org/rfc/rfc6585.html —— 支撑 429 Too Many Requests 定义及响应可含 Retry-After 头。
- [7] [doc] OpenAPI Specification 3.0.3：https://spec.openapis.org/oas/v3.0.3 —— 支撑 OpenAPI 是语言无关的 HTTP API 接口描述标准。
- [8] [doc] RFC 9110，HTTP Semantics：https://www.rfc-editor.org/rfc/rfc9110.html —— HTTP status 语义的规范出处（409/422 定义于其第 15.5 节）。
