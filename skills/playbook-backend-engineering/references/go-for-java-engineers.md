# Go 给 Java 工程师：学习路线与概念对照

读者是熟练的 Java 后端、Go 入门。目标不是「会写 Go 语法」，而是能在真实 Go 服务里读懂分层、并发与错误处理，并用 AI coding 工具高效改代码。惯用法实例来自 `ddcat-ai/open-ai-canvas`（commit `037b5833`）[1]。示例均出自该项目同一 commit 的实现 [2]。

第 4 节起贯穿使用一个虚构的教学产品「AI 写作工作台」（Go + Gin + GORM + PostgreSQL，按团队多租户，核心对象：项目、草稿版本、AI 生成任务、团队用量配额）。它的示例代码是说明性内容，不来自任何真实项目；Java 对照写法随文标注。所有官方文档 URL 与来源见文末「来源」（原来单独的文档清单与来源完全重复，已合并）。

## 1. 四阶段学习路线

### 阶段 1：语法与惯例（约 1–2 周）

- 读什么：A Tour of Go 全部练习（交互式，含并发基础）[3]；Effective Go（官方风格与惯用法）[4]。注意 Effective Go 官方注明写于 2009、不覆盖泛型等新特性 [4]——当「风格来历」读，语法新特性以 Tour 与 pkg.go.dev 为准。
- 写什么：把一段熟悉的 Java 小工具（解析 + 输出）翻译成 Go，重点体会 error 返回值与切片。
- 自测题：切片和数组有什么区别、append 扩容后底层指针怎么变？error 与 panic 各自的使用边界？标识符首字母大小写如何控制可见性、`internal/` 目录隔离的是什么？

### 阶段 2：工程与数据访问（约 2–3 周）

- 读什么：go.dev 数据库访问总览（database/sql、连接池、事务、context 取消）[5] 与连接池属性专页 [6]；GORM 模型声明文档 [9] 与事务专页 [10]；Gin 仓库 README（gin-gonic.com/docs 核实时返回 404，仓库页即文档入口）[8]。
- 写什么：用 Gin + GORM 写一个小 CRUD，其中一次写入放进函数式事务。
- 自测题：连接池上限为什么要按数据库能力设——参照项目 SQLite 池 8/4、PostgreSQL 30/10，原因是 SQLite 单写者（`backend/internal/database/database.go:52-65`）[1]？GORM 的 `db.Transaction(func(tx)...)` 与项目 `repo.Transaction(fn)` 是什么关系 [10]？Gin 中间件的注册顺序为什么是语义的一部分 [1][8]？

### 阶段 3：并发与 context（约 2 周）

- 读什么：context 包文档（取消/超时/请求作用域值）[7]；golang.org/x/sync/errgroup [12]；singleflight [13]。
- 写什么：把阶段 2 的接口改成 errgroup 并行聚合；给慢接口加 singleflight 或带界缓存。
- 自测题：context 在 Java 里最接近什么（判断：≈ 可取消的请求作用域令牌，Java 没有一等对应物）？参照项目的任务续租 context 为什么故意用 `context.WithoutCancel` 不继承执行超时（父 context 到点取消会误判租约失效、任务被别的 worker 重跑，实测一次上游调用被重跑成三次，`backend/internal/app/task_worker.go:422-429`）[1]？带缓冲 channel 满了怎么办——参照项目选择踢掉慢消费者、让其重连拉快照，而不是排队（`backend/internal/canvas/realtime.go:145-149`）[1]？

### 阶段 4：服务化实战（持续）

- 读什么：真实仓库拆解 [2]；按需读组件文档：go-redis v9（Pub/Sub、Lua）[11]、coder/websocket（Accept/OriginPatterns 语义）[14]、pgx v5（经 stdlib 适配层给 GORM 用）[15]。
- 写什么：给小服务加优雅关闭（信号 → context → HTTP Shutdown → worker 等待）、一个登记在统一 Worker 框架下的后台循环、一个 Redis Lua 限流。
- 自测题：进程信号如何变成 ctx 取消并贯穿所有组件（参照项目 `signal.NotifyContext` + `run(ctx)`，`backend/cmd/server/main.go:35-36`）[1]？优雅关闭的顺序是什么——先 beginDrain 拒新任务，HTTP 30 秒，worker 默认 10 分钟，`errors.Join` 汇总失败（`backend/cmd/server/main.go:167-196`）[1]？

## 2. 概念对照表

| 维度 | Java/Spring | Go（含参照项目实践） |
| --- | --- | --- |
| 构建与依赖 | Maven/Gradle 多模块 | go mod 单模块 + 包/目录组织。判断：跨仓库复用需求出现前不必拆模块 |
| 可见性 | public/private/包级 | 标识符首字母大小写 = 是否导出；`internal/` 目录编译期隔离，等价 Maven 私有模块 |
| Web 框架 | Spring MVC | Gin [8]；中间件只作用于之后注册的路由，注册顺序即语义——参照项目把只读守卫刻意挂在所有业务路由之前（`backend/internal/handler/api.go:13-14`）[1] |
| ORM | JPA/Hibernate、MyBatis | GORM tag 声明模型（索引、部分唯一索引写在 tag 里）[9]；AutoMigrate 只做增量加列建表，危险变更走版本账本 [1]（见 `skills/playbook-classic-solutions/references/sql/write-path-correctness.md` 第 8 节） |
| 事务 | `@Transactional`（AOP 代理） | GORM 函数式事务 [10]、项目 `repo.Transaction(fn)` [1]；无自调用失效问题，边界肉眼可见 |
| 异常 | try/catch、checked exception | error 值返回 + `errors.Is/As` 判型；panic 只留给不可恢复错误，由 Recovery 中间件兜底 [1]；错误→HTTP 的投影集中在一处（`failService`，`backend/internal/handler/response.go:30-48`）[1] |
| 接口 | implements 显式声明 | 隐式满足，惯用小接口；跨层回调由「域包定义接口、组装根实现注入」（auth 的 Host 接口，`backend/internal/auth/host.go:16-29`）[1] |
| 依赖注入 | Spring IoC 容器 | 手写装配在 `app.New`（`backend/internal/app/service.go:185`）[1]。判断：装配点唯一、可 grep、无反射魔法，代价是深依赖图要自己理 |
| 并发原语 | ThreadPoolExecutor、synchronized、BlockingQueue | goroutine + `sync.Mutex` + 带缓冲 channel；后台 goroutine 统一登记进 Worker 框架（mutex+WaitGroup+atomic+drain，`backend/internal/platform/worker_runtime.go:9-95`）[1] |
| 取消与超时 | `Future.cancel`（勉强对应） | context 一等公民 [7]：信号转 ctx、每请求 ctx 贯穿 SSE/WS、每条写带超时 [1] |
| 并行聚合 | `CompletableFuture.allOf` | errgroup，首个错误传播 [12]；参照项目并行读两个仓库查询（`backend/internal/app/project_workbench_read.go:116-137`）[1] |
| 缓存回源合并 | Caffeine LoadingCache | singleflight 思想 [13]；参照项目自实现带并发上限/字节预算/panic 安全的 BoundedReadCache（`backend/internal/platform/read_cache.go:11-123`）[1] |
| 测试 | JUnit、Mockito、ArchUnit | go test 表驱动；手写 fake（参照项目 outboundtest 子包）[1]；架构规则用 go/parser AST 守护测试全仓扫描（`backend/internal/agent/architecture/check.go:197-198`）[1] |

## 3. Java 概念在 Go 里没有直接对应物

判断：继承 → 组合 + 接口；注解与 AOP → 显式中间件与装饰函数（代价是横切逻辑要手工挂载，好处是调用栈可读）；checked exception → error 值沿调用链显式返回（代价是样板 if err != nil，好处是失败路径出现在签名里）；Lombok → 结构体字面量与短字段声明。迁移习惯时最大的坑不是语法，而是「想用 Java 的方式组织 Go」——先读参照项目的包结构再动手。

## 4. 贯穿示例：把一个 Spring 服务翻译成 Go

需求：AI 写作工作台「创建 AI 生成任务并冻结团队配额」，同一个需求两种写法：

```java
@Service
public class GenerationTaskService {
    @Transactional
    public GenerationTask create(UUID teamId, CreateGenerationRequest req) {
        quotaService.freeze(teamId, estimate(req));     // 失败抛 QuotaExceededException
        return repo.save(GenerationTask.queued(teamId, req));
    }
}
```
```go
// internal/generation/service.go：两个字段都是本包定义的最小接口（第 6 节），组合根注入实现
type Service struct {
    tasks Repository
    quota QuotaFreezer
}
func (s *Service) Create(ctx context.Context, teamID string, in CreateInput) (Task, error) {
    var task Task
    err := s.tasks.Transaction(ctx, func(tx Repository) error {
        cost := EstimateCost(in)
        if err := s.quota.Freeze(ctx, tx, teamID, cost); err != nil {
            return fmt.Errorf("freeze quota for team %s: %w", teamID, err)
        }
        task = NewQueuedTask(teamID, in, cost)
        return tx.CreateTask(ctx, &task)
    })
    return task, err // 任一步失败，事务整体回滚，这里拿到同一个 error
}
```

逐点差异：事务边界——Java 藏在注解里，Go 是显式代码块；失败表达——Java 靠异常（签名上看不出），Go 的可预期失败是第二个返回值；依赖获取——Java 靠容器注入字段，Go 在构造函数手工接缝；上下文——Java 版没有取消语义，Go 版 ctx 把请求超时一路传到 SQL（第 8 节）；接口——`QuotaFreezer` 无需任何 implements 声明（第 6 节）。

## 5. 错误处理：异常 vs error 值

Go 官方立场：错误就是普通值，检查与处理错误是普通编程 [16]。`errors.Is` 沿包装链比对哨兵，`errors.As` 按类型取出错误，`fmt.Errorf` 的 `%w` 负责包装保留链条 [17]：

```go
var ErrQuotaExceeded = errors.New("quota exceeded") // 哨兵：调用方只判类别
return fmt.Errorf("create generation task: %w", err) // 中间层只包装上抛

if errors.Is(err, ErrQuotaExceeded) { /* 投影 403 + reason */ }
var appErr *kernel.AppError
if errors.As(err, &appErr) { /* 类型错误可携带字段：status/reason/用户可读消息 */ }
```

**决策表：错误用哪种表示**

| 手段 | 什么条件选它 | 为什么不选另外两个 |
| --- | --- | --- |
| 哨兵错误 `var ErrXxx = errors.New(...)` | 调用方只需要回答「是不是这一类失败」 | 要读字段时信息不够；只透传时定义哨兵是浪费 |
| 错误类型 + `errors.As` | 调用方要读字段或按类型分支（HTTP status、重试提示） | 只判类别时哨兵更轻；每层都定义类型会类型爆炸 |
| 只 `%w` 包装 | 中间层不关心失败原因分类 | 中间层乱分类会把语义下沉到不该管的层；忘 `%w` 会断链 |

**常见反例与修法**：

- 错误：每层都 `log.Errorf(...); return err`。为什么错：同一错误日志刷屏，排障先见噪音。正确：中间层只包装，在最终处理点（handler 投影、goroutine 出口）记一次。
- 错误：`if err == ErrNotFound`。为什么错：任何一层 `%w` 包装后就判不出来了，`==` 不沿链比对。正确：`errors.Is` [17]。
- 错误：`func f() error { var e *MyError; ...; return e }`。为什么错：nil 指针放进 error 接口后接口值非 nil，调用方 `err != nil` 恒真。正确：无错时显式 `return nil`。
- 错误：业务校验失败 `panic("quota exceeded")`。为什么错：官方明确不要把 panic 用于普通错误处理 [22]。正确：返回 error，panic 留给程序级 bug，交 Recovery 中间件兜底转 500 [1]。

## 6. 接口与多态：隐式实现

Java 的接口由提供方声明、实现类显式 `implements`；Go 的接口由**消费方**定义，类型不声明任何关系即自动满足（FAQ：「A type implements an interface by implementing the methods of that interface, nothing more」）[18]。官方 code review 指南：接口一般属于使用它的包，不要为了 mock 在实现方预定义接口 [22]。

```java
public interface TaskStore { Task find(UUID id); }          // 提供方先定接口
public class GormTaskStore implements TaskStore { /* ... */ }
```

```go
// 消费方（generation 包）定义最小接口；repository 包不知道它的存在
type Repository interface {
    Transaction(ctx context.Context, fn func(Repository) error) error
    CreateTask(ctx context.Context, t *Task) error
}
```

**决策表：什么时候定义接口**

| 条件 | 做法 |
| --- | --- |
| 域包需要回调上层能力（权限、加密、发奖励） | 域包定义最小接口，组合根实现注入——参照项目 auth 的 `Host` 接口（`backend/internal/auth/host.go:16-29`）[1] |
| 测试需要替换一个外部依赖 | 在消费方定义只含被用到方法的小接口，测试里写 fake [1] |
| 只有一个实现且无第二用途 | 不定义接口，直接用具体类型；为「以后可能」抽象是提前税 |

选错的代价：该抽不抽，换实现时改动面大；不该抽乱抽，跳转翻倍、Find Implementations 满屏。

## 7. 泛型：类型参数 vs `<T>`

Go 1.18 引入类型参数与约束（接口的新用法：约束一组类型）[19]。官方使用指南三原则：等发现「只有类型不同的重复代码」再参数化（容器函数是首选场景）；能用接口就不用类型参数；不为泛型而泛型 [20]：

```go
func Keys[K comparable, V any](m map[K]V) []K { // 值得泛型化：逻辑对任意类型相同
    keys := make([]K, 0, len(m))
    for k := range m { keys = append(keys, k) } // Java 的 Map.keySet()——内置容器不需要泛型
    return keys
}
```

| 情况 | Java | Go |
| --- | --- | --- |
| 容器 | `Map<String, List<Task>>` | 内置类型 `map[string][]Task`，不需要泛型 |
| 约束 | `<T extends Comparable<T>>` | `[T constraints.Ordered]`（联合类型的接口）[19] |
| 通配符 | `? extends` / `? super` | 没有对应物，用约束接口表达 |

选错会怎样：把「只是调用方法」的函数泛型化（`func Read[T io.Reader](r T)`）没有收益，官方明确反对 [20]；为每种 ID 类型复制粘贴同一转换函数则留下无意义重复。

## 8. 并发：goroutine、channel、context

goroutine 不是线程：运行时把它多路复用到少量 OS 线程上，栈初始几 KB，官方明言「同一地址空间创建数十万 goroutine 是现实的」[18]——这推翻了 Java「线程是贵资源必须池化」的直觉。互斥用 `sync.Mutex`（零值可用、首次使用后不可复制，`defer mu.Unlock()` 保证释放）[23]；并行聚合用 errgroup，首个错误传播并取消兄弟任务 [12]：

```go
g, ctx := errgroup.WithContext(ctx)
g.Go(func() error { return s.loadDraft(ctx, id) })
g.Go(func() error { return s.loadQuota(ctx, teamID) })
if err := g.Wait(); err != nil { return err }
```

context 是跨越 API 边界的一等公民，携带截止时间、取消信号与请求作用域值；官方约定：ctx 作第一个参数显式传递、不存进结构体，服务端每请求建一个 Context、对外调用带上它 [7]。Java 里最接近的是把可取消令牌层层传参，但没有标准库强制。

**决策表：并发工具怎么选**

| 需求 | 选什么 | 为什么不选另外的 |
| --- | --- | --- |
| N 个子任务任一失败即整体失败（并行读多数据源） | errgroup [12] | WaitGroup 不传播错误、不取消兄弟任务 |
| N 个子任务失败互不影响（并发发通知） | WaitGroup 收集各自 error [23] | errgroup 会在首个错误处取消，误杀兄弟任务 |
| 请求级超时/取消 | context [7] | goroutine + stop channel 是手搓 context |
| 生产消费解耦、背压 | 带缓冲 channel，满时策略显式（丢弃/拒绝/阻塞）[1] | 无界排队把 OOM 从「会不会」变成「什么时候」 |
| 常驻后台任务 | 登记进带 drain 的 worker 框架，优雅关闭时等待 [1] | 裸 goroutine 没有退出协议，关机即丢任务 |

**常见反例与修法**：

- 错误：`go func(){ result = call() }()` 后直接读 result。为什么错：数据竞争且不知道何时完成。正确：结果经 channel 返回或等 WaitGroup；CI 用 `go test -race` 兜底。
- 错误：消费 goroutine `for { v := <-ch }` 在生产方停止后永远阻塞。为什么错：goroutine 泄漏，内存句柄持续涨。正确：生产方 `close(ch)` 结束 range，或 select `ctx.Done()`。
- 错误：两个 goroutine 并发写同一个 map「偶尔才崩」。为什么错：map 并发更新不安全，FAQ 明确 [18]。正确：Mutex 包住写或单一 owner goroutine。
- 错误：按值传含 `Mutex` 的结构体。为什么错：锁复制后两份互不相关，包文档禁止复制 [23]。正确：传指针，`go vet` 会报 copies lock。

## 9. 依赖注入：构造函数装配 vs Spring IoC

Go 生态默认没有容器：依赖在组合根（`main` 或 `app.New`）手工构造注入，参照项目全部装配写在 `app.New`（`backend/internal/app/service.go:185`）[1]。手写装配没有反射魔法、装配点唯一可 grep、启动失败即编译期类型错误；代价是依赖深时装配函数变长，且没有 `@Profile` 类运行时开关。判断：绝大多数单体后端手写装配就够；依赖图大到维护不动再考虑 google/wire 这类编译期代码生成，不要引入运行时容器——那等于把 Spring 的不可读性带进 Go，却没有 Spring 生态的收益。

## 10. 项目与包组织

Maven 用多模块隔离边界；Go 用单 module + 包目录 + `internal/`。官方布局指南：尽量多放 `internal/`——「其他项目无法 import internal 目录，于是可以自由重构 API 而不破坏外部用户」；包对外有复用价值时才拆独立 module [21]：

```text
writer/                      # go.mod 在仓库根，等价一个 Maven 聚合工程
├── cmd/server/main.go       # 可执行入口：装配 + 启动，不放业务
├── internal/handler/        # HTTP 层（Gin）
├── internal/generation/     # 生成任务域；internal/quota/、internal/repository/、internal/model/ 同级
└── pkg/…                    # 只放确信对外复用的包；没有就整个目录不要
```

组织纪律（Java 工程最容易踩的三条）：

1. **Go 禁止循环 import**。Java 的类可互相引用、包可成环，运行时才炸；Go 编译期直接报错。拆包前先画依赖方向，「域包不得 import 组合根」在 Go 里是编译器+测试能强制的事实。
2. **包名即命名空间**：`generation.Task`、`quota.Account`；不要 `util`/`common`/`models` 一锅炖。
3. **可见性靠大小写**：`Task` 导出、`estimateCost` 包内私有；跨包要读的字段直接导出，比 getter/setter 更符合 Go 习惯。

## 11. 工具链命令对照

| 任务 | Maven/Gradle | Go |
| --- | --- | --- |
| 编译 / 运行 | `mvn package`；`mvn spring-boot:run` | `go build ./...`；`go run ./cmd/server` |
| 全量 / 单个测试 | `mvn test`；`-Dtest=Foo` | `go test ./...`（加 `-race` 做竞态检查）；`go test -run TestFoo ./pkg/` |
| 格式化 / 静态检查 | spotless / spotbugs | `gofmt -l .`（列未格式化文件）；`go vet ./...`（聚合器：golangci-lint） |
| 依赖增删 / 锁定 | 改 pom；版本即约束 | `go get pkg@v1.2.3` / `go mod tidy`；`go.mod`（版本）+ `go.sum`（哈希） |


## 12. Java 工程师最容易踩的坑清单

1. **未用变量/未用 import 编不过**：不是风格警告，是编译错误。
2. **map 与 slice 是引用语义**：复制结构体不复制底层数据（「Map and slice values behave like pointers」）[18]，传参后函数内 append/改写调用方看得见。
3. **error 接口的 nil 陷阱**：返回有类型的 nil 指针（如 `*MyError`）让 `err != nil` 恒真，见第 5 节反例。
4. **panic 当异常用**：panic 跨 API 边界传染，官方只留它给真正的程序错误 [22]；可预期失败一律 error。
5. **错误双重处理**：每层都 log 再 return，同一条错刷屏；只在一个点处理（第 5 节）。
6. **goroutine 泄漏**：阻塞在没人关的 channel 上（第 8 节反例）。
7. **共享 map 并发写**：偶发 panic [18]；`-race` 必开。
8. **锁被复制**：按值传含 `Mutex` 的结构体后锁失效 [23]。
9. **小写标识符跨包不可见**：Java 包级私有同包可访问；Go 小写=包外完全不可见，测内部函数要放同包 `_test.go`。
10. **把 Spring 的层套在 Go 上**：每个 service 配接口 + impl、处处 DTO 转换器。Go 惯例是接口按需定义（第 6 节）、同构结构体直接传。

## 来源

- [1] [oss] ddcat-ai/open-ai-canvas（MIT），commit `037b5833`：文中 `backend/**` 路径:行号均基于该 commit 的代码阅读。
- [2] [case] `ddcat-ai/open-ai-canvas`（MIT）的 Go 后端实现，commit `037b58332f972d37f3d37f5ac29c629d664079d4`：https://github.com/ddcat-ai/open-ai-canvas/tree/037b58332f972d37f3d37f5ac29c629d664079d4。
- [3] [doc] A Tour of Go：https://go.dev/tour/
- [4] [doc] Effective Go（注明 2009 年写成，不覆盖泛型）：https://go.dev/doc/effective_go
- [5] [doc] Go 数据库访问总览：https://go.dev/doc/database/
- [6] [doc] Go 连接池属性：https://go.dev/doc/database/manage-connections#connection_pool_properties
- [7] [doc] context 包（ctx 作第一参数、不存结构体、每请求一个 Context、WithoutCancel）：https://pkg.go.dev/context
- [8] [oss] gin-gonic/gin（MIT）：https://github.com/gin-gonic/gin
- [9] [doc] GORM 文档：https://gorm.io/docs/
- [10] [doc] GORM 事务文档：https://gorm.io/docs/transactions.html
- [11] [doc] go-redis v9 客户端文档：https://redis.io/docs/latest/develop/clients/go/
- [12] [doc] golang.org/x/sync/errgroup：https://pkg.go.dev/golang.org/x/sync/errgroup
- [13] [doc] golang.org/x/sync/singleflight：https://pkg.go.dev/golang.org/x/sync/singleflight
- [14] [doc] coder/websocket：https://pkg.go.dev/github.com/coder/websocket
- [15] [doc] pgx v5：https://pkg.go.dev/github.com/jackc/pgx/v5
- [16] [doc] Rob Pike, Errors are values（Go 博客）：https://go.dev/blog/errors-are-values —— 支撑「错误是普通值、检查错误是常规编程」的立场。
- [17] [doc] errors 包文档：https://pkg.go.dev/errors —— 支撑 `errors.Is` 沿包装树比对、`errors.As` 按类型取错误、`%w` 包装三个论断。
- [18] [doc] Go FAQ：https://go.dev/doc/faq —— 支撑隐式接口满足、无类型继承、goroutine 便宜且多路复用、map/slice 引用语义与并发写不安全五个论断。
- [19] [doc] An Introduction To Generics（Go 博客，Griesemer & Taylor）：https://go.dev/blog/intro-generics —— 支撑「Go 1.18 引入类型参数与约束接口」。
- [20] [doc] When To Use Generics（Go 博客，Ian Lance Taylor）：https://go.dev/blog/when-generics —— 支撑泛型化三原则（重复代码才参数化、能用接口就不用类型参数、不泛型化不需要的函数）。
- [21] [doc] Organizing a Go module（go.dev）：https://go.dev/doc/modules/layout —— 支撑 internal/ 阻止外部导入与「有复用价值再拆 module」的布局建议。
- [22] [doc] Go Wiki CodeReviewComments：https://go.dev/wiki/CodeReviewComments —— 支撑「不要 panic 做普通错误处理」「接口属于消费方」两条惯例。
- [23] [doc] sync 包文档：https://pkg.go.dev/sync —— 支撑 Mutex 语义（零值可用、不可复制）与 WaitGroup 的 Add/Done/Wait 用法。
