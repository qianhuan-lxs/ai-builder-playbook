# Go 编码规范：地道写法与工具守门

概念对照（Java 与 Go 的语法、错误处理、并发如何互相对应）和上手路线在 `go-for-java-engineers.md`；分层、事务与锁、性能调优在各自篇目。本文件只回答两个问题：怎样才算地道的 Go，怎么用工具把规范守住。

## 1. 解决什么问题、何时读

- 写新 Go 代码、评审 Go 改动、给新仓库定 lint 基线时读本文件；被 review 反复纠同类问题时，把对应规则抄进本仓库 `AGENTS.md` 或 lint 配置（见第 12 节）。每条规则统一格式：**规则** / **为什么**（带来源）/ **怎么检查**（工具与规则名）/ **例外**（仅当存在时给）。规则编号 R1 起连续编号，第 13 节示例回指。
- 「怎么检查」默认指 golangci-lint v2 聚合运行的 linter [15]。核对时官方文档版本：go vet 为 go1.27.4 [13]，errors 文档已收录 go1.26 新增的 `errors.AsType` [4]。语言行为按 go.mod 声明的版本生效，涉及处单独标注。

## 2. 格式与静态检查基线

### R1 gofmt 是底线，不接受配置
- **规则**：提交前 `gofmt`（或 goimports）格式化全部代码。
- **为什么**：官方评审清单第一条就是 Gofmt [3]；格式由工具决定，review 才能聚焦语义。
- **怎么检查**：CI 里 `gofmt -l .` 非空即失败；golangci-lint v2 的 formatters 默认含 gofmt、goimports [15]。

### R2 go vet 全量开启
- **规则**：`go vet ./...` 进 CI，保持默认（全部检查开启）；个别误报用检查级 flag 定点豁免并写明原因。
- **为什么**：官方内置约 36 个分析器，覆盖 printf 格式串一致性、锁按值拷贝（copylocks）、循环变量捕获（loopclosure）、context cancel 丢失（lostcancel）等静态肉眼难查的错 [13]；文档同时提醒它是启发式，作指导不作绝对判断 [13]。
- **怎么检查**：vet 退出码非零即失败；golangci-lint 默认启用的五件套里就含 govet [15]。

### R3 staticcheck 作第二道网，golangci-lint 聚合运行
- **规则**：用 golangci-lint 聚合跑 errcheck、govet、ineffassign、staticcheck、unused（即默认集）[15]，不另装一堆独立 linter；linter 覆盖不到的架构约束写守护测试，不堆 linter。
- **为什么**：staticcheck 按 SA（bug）/S（简化）/ST（风格）/QF（快速修复）提供 150+ 检查 [14]，如 ST1005 错误字符串格式、ST1003 标识符命名、SA1019 使用已废弃 API、S1028 该用 `fmt.Errorf` [14]；golangci-lint 并行运行、复用构建缓存、单份 YAML 配置 [15]。
- **怎么检查**：仓库根放 `.golangci.yml`（模板见第 12 节），CI 跑 `golangci-lint run`。

## 3. 命名

### R4 名字长度与作用距离成正比
- **规则**：局部变量偏好短名（`c` 优于 `lineCount`）；名字离声明点越远、越要描述性。
- **为什么**：官方评审清单原话——短是默认，远才加长 [3]。
- **怎么检查**：评审习惯；staticcheck 的 ST1003 只管命名格式不管长度 [14]。包级导出标识符按「包名+名字」连读评估（`bufio.Reader` 而非 `bufio.BufReader`）[1]。

### R5 缩写词大小写一致（initialisms）
- **规则**：`URL`、`ID`、`HTTP` 这类缩写保持同大小写：`ServeHTTP`、`appID`、`userID`，不写 `AppId`。
- **为什么**：评审清单 [3] 与 Google 风格指南均有此条；多个缩写连写时逐个保持各自大小写（如 `XMLAPI`）[21]。
- **怎么检查**：staticcheck ST1003 的 `initialisms` 选项 [14]。生成代码（如 protobuf）不改 [3]。

### R6 getter 不加 Get 前缀
- **规则**：字段 `owner` 的访问器叫 `Owner()`，setter 才叫 `SetOwner()`；可能耗时的取数用 `Compute`/`Fetch` 提示语义。
- **为什么**：Effective Go：「getter 名里放 Get 既不惯用也无必要」[1]；Google 指南补充：优先直接以名词开头（`Counts` 而非 `GetCounts`），重活换更准确的动词 [21]。
- **怎么检查**：评审规则，无现成 linter；可写进 `AGENTS.md` 条款。领域概念本身含 get（如 HTTP GET handler）不受限 [21]。

### R7 包名是职责，不是分类垃圾场
- **规则**：包名小写、单词、短；禁止 `util`、`common`、`misc`、`api`、`types`、`interfaces` 这类无意义名；导出名不重复包名。
- **为什么**：Effective Go 要求包名小写单词、宁短勿长 [1]；评审清单点名禁用 util/common/misc 等并给出反例 `chubby.ChubbyFile` 应为 `chubby.File` [3]；Cheney 也把避免 util/base/common 列为包设计守则 [20]。
- **怎么检查**：评审 + `AGENTS.md` 条款（禁止包名清单）；无通用 linter。「真不知道叫什么」说明职责没想清，先拆职责。

## 4. 错误处理

### R8 错误是值：每一个都要被处理
- **规则**：函数返回的 `error` 必须检查；丢弃用 `_` 在 review 中按缺陷处理；错误分支先行、正常路径保持低缩进。
- **为什么**：errors 是值，可以对它编程（bufio.Scanner、errWriter 都是消掉重复检查的模式），但「无论怎么简化，永远要检查错误」[7]；评审清单要求不得用 `_` 丢错误 [3]。
- **怎么检查**：golangci-lint 默认启用 errcheck [15]；staticcheck 覆盖部分忽略模式 [14]。明确可忽略时（如只读流的 `Close()`）写成显式 `_ = f.Close()` 并注释原因，而不是裸调用。

### R9 包装用 %w，判定用 errors.Is / errors.As
- **规则**：传给下游用 `fmt.Errorf("...: %w", err)` 保留链；判定用 `errors.Is`（值/哨兵）、`errors.As`（类型，Go 1.26 起可 `errors.AsType`）[4]，不做裸 `==` 或裸类型断言。
- **为什么**：`%w` 产生可解包的错误树，`Is`/`As` 沿树匹配，`err ==` 只对未包装值成立 [4]。
- **怎么检查**：第三方 linter `errorlint`（golangci-lint 可选启用）专查 `%w` 误用。判断：默认集之上建议开启。

### R10 哨兵错误与自定义错误类型：按调用方要什么选
- **规则**：调用方只需「判断是否某类失败」→ 包级哨兵 `var ErrXxx = errors.New(...)`；调用方需要携带数据（ID、原因）→ 自定义类型 + `Error()` 方法，可选 `Is`/`As` 参与匹配。错误本身是数据载体（如 SQL 错误要带错误码字段）时直接自定义类型，不必造哨兵。
- **为什么**：errors 文档给出两种形态的标准写法：哨兵复用同一值供 `errors.Is` 匹配；自定义类型实现 `Is(error) bool` 可把结构化错误映射到既有哨兵 [4]。第 13 节的 `ErrQuotaExhausted` 是哨兵 + `%w` 包装的完整示例。

### R11 panic 只留给「程序写错了」
- **规则**：业务失败一律返回 error；panic 留给不变量被破坏、启动期确定性失败（配置缺失时 `log.Fatal`）、以及库内部无法继续的 bug。
- **为什么**：评审清单「Don't Panic」：不要用 panic 做常规错误处理 [3]；FAQ 解释 Go 有意把可预期失败设计为 error 值，panic/recover 只服务真正异常场景 [2]。
- **怎么检查**：评审 + `AGENTS.md` 条款「业务代码禁止 panic」；HTTP 层配 Recovery 中间件兜底（见 `layering-and-api-contract.md`）。`init()` 与进程入口的确定性失败允许 Fatal——此时程序无法继续。

### R12 错误信息写给「要排障的人」
- **规则**：小写开头、不以标点结尾；包含「谁失败了 + 做了什么 + 关键参数」；库内错误带包名前缀；包装时保留底层错误。
- **为什么**：评审清单：错误字符串不大写、不带结尾标点，因为它们通常被拼在前缀后面打印 [3]；Effective Go 的范例是 `image: unknown format` 与 `os.PathError` 的「操作 + 路径 + 原因」三段式 [1]。
- **怎么检查**：staticcheck ST1005 [14]。日志不是错误字符串，可按行自由排版 [3]。

### R13 每个错误只处理一次；defer 里用命名返回值收尾
- **规则**：对同一错误「记日志 + 返回」算处理两次，只选其一；需要合并清理动作的错误时，用命名返回值 + `defer` + `errors.Join`。
- **为什么**：Cheney：handling = 检查并做出一次决定，log 完再 return 产生双份日志且丢失上下文 [20]；`errors.Join` 返回可被 `Is`/`As` 检查的合并错误 [4]。

示例——defer 中不吞清理错误：

```go
func (s *Store) Freeze(ctx context.Context, teamID string, credits int64) (err error) {
    tx, err := s.db.BeginTx(ctx, nil)
    if err != nil {
        return fmt.Errorf("quota: begin tx: %w", err)
    }
    defer func() {
        if cerr := tx.Rollback(); cerr != nil && !errors.Is(cerr, sql.ErrTxDone) {
            err = errors.Join(err, fmt.Errorf("quota: rollback: %w", cerr))
        }
    }()
    ...
}
```

## 5. 接口与抽象

### R14 接口定义在消费方，实现方返回具体类型
- **规则**：谁需要某个能力，谁在自己的包里定义只含所需方法的接口；实现方构造并返回具体 struct。
- **为什么**：官方评审清单原话：接口属于使用它的包，实现方应返回具体类型；不要为 mock 在实现方预定义接口，也不要在没人用之前定义接口 [3]。隐式满足让消费方随时能收敛出接口 [2]。
- **怎么检查**：评审规则 + `AGENTS.md` 条款「禁止 XxxInterface + XxxImpl 成对出现」。多个实现与消费同包稳定共存（如存储的 sql 与 memory 两版）时可就近同包定义。

### R15 接口越小越好；方法名不与标准语义冲突
- **规则**：按需收敛到 1–2 个方法；单方法接口用「方法名+er」命名（`Reader`、`Freezer`）；不复用 `String`/`Read`/`Close` 等标准名，除非签名与语义都一致。
- **为什么**：FAQ：一两个方法甚至零方法的接口就能表达有用概念，且可以事后补定义 [2]；Effective Go 给出 -er 命名法与「转字符串方法叫 String 而非 ToString」的要求 [1]。判断：接口越大，fake 与替换成本越高——「接口越大抽象越弱」的工程含义（见延伸阅读 Go Proverbs）。
- **怎么检查**：评审规则；写在 `AGENTS.md`。适配标准库接口（`io.Reader`、`http.Handler`）按标准库签名实现。

### R16 「接受接口、返回结构体」是库 API 的倾向，不是逐参数教条
- **规则**：导出库函数的参数在确有第二种实现/测试替身需求时才收窄成接口；导出构造函数一律返回具体类型。服务内部分层（handler→service→repository）默认传具体 struct，由调用方测试时定义窄接口。
- **为什么**：评审清单明确「实现方返回具体类型」[3]；「accept interfaces, return structs」作为口号在社区流行，但它是「时机成熟才抽象」的判断题而非硬规则。判断：过度预先接口会产生只有一个实现的接口层，徒增跳转成本。
- **怎么检查**：评审规则；`AGENTS.md` 写成「新导出函数禁止无消费方的接口参数」。标准库边界（`io.Reader`/`io.Writer`）不算预先抽象。

## 6. 并发

### R17 goroutine 的生命周期由创建者负责
- **规则**：每个 `go` 语句都要能回答「它何时退出」；答案不显然时写注释，或改成同步函数、由调用方决定并发。
- **为什么**：评审清单：启动 goroutine 时要写清何时/是否退出，否则可能 panic（向已关 channel 发送）、数据竞争、内存无界增长 [3]；pipelines 文章强调 goroutine 不是垃圾，必须自行退出 [8]。
- **怎么检查**：评审规则；关键后台组件建议用 `goleak` 类测试（判断）。请求作用域内被 ctx/WaitGroup 严格约束的短任务可不注释。

### R18 context 作为第一参数贯穿，不进 struct 字段
- **规则**：`ctx context.Context` 放参数首位；不在结构体里存 ctx；不定义自定义 context 类型；不确定用什么时传 `context.TODO()`。ctx 在服务入口创建、沿调用链传播，中途只用 WithCancel/WithTimeout/WithValue 派生 [5]。
- **为什么**：context 文档原话：「不要把 Context 存进 struct 类型，把 ctx 显式传给每个需要的函数；ctx 应是第一个参数」[5]；评审清单同款规则，并要求签名里不用 ctx 以外的接口类型 [3]。
- **怎么检查**：vet 相关检查 + 评审；`AGENTS.md` 条款。实现标准库/第三方接口签名被迫无 ctx 时，允许 struct 持 ctx（评审清单的既定例外）[3]。

### R19 每个派生 ctx 的 cancel 必须被调用
- **规则**：`ctx, cancel := context.WithTimeout(...)` 后立刻 `defer cancel()`；禁止 `ctx, _ :=` 丢弃 cancel；不每次调用 `context.Background()` 重建。
- **为什么**：文档明确：不调用 CancelFunc 会泄漏派生 context 及其子树，直到父 context 取消 [5]；vet 的 lostcancel 专查此事 [13]。每调用点用 `WithTimeout` 才能让慢操作早停 [5]。
- **怎么检查**：go vet lostcancel（在默认 govet 里）[13][15]。需要「父取消不影响本段」的租约/续租场景用 `context.WithoutCancel` 显式声明并注释原因 [5]。

### R20 channel：谁写谁关，多写者由编排者关
- **规则**：唯一发送者拥有并 `close` 自己的出站 channel；多个 goroutine 写同一 channel 时，任何发送者都不关，由编排方在 `WaitGroup.Wait()` 后关。
- **为什么**：pipelines 文章的规则：每个 stage 用完自己的出站 channel 后关闭；多写者时发送者不关、由主流程安排关闭；向已关闭 channel 发送会 panic，所以必须先确保发送全部结束 [8]。
- **怎么检查**：评审规则；`go test -race` 能暴露典型的关错竞态（判断）。

### R21 并行子任务用 errgroup，别手搓 WaitGroup+error
- **规则**：一组同任务子 goroutine 用 `errgroup.WithContext(ctx)` + `g.Go`；并发量必须封顶时 `g.SetLimit(n)`；最后 `g.Wait()` 拿首个非 nil 错误。
- **为什么**：errgroup 文档：Group 提供「同步 + 错误传播 + ctx 取消」——首个返回错误的子任务取消派生 ctx，错误由 Wait 返回；SetLimit 限制活跃 goroutine 数，超限时 `Go` 阻塞 [16]。手写 WaitGroup 要自己处理「谁记错误、要不要取消其余子任务」。
- **怎么检查**：评审规则。子任务无 error、无取消需求的两三行并行，`sync.WaitGroup` 更直白。

### R22 同 key 并发回源用 singleflight 收敛
- **规则**：缓存失效、配额查询等「同 key 并发重复调下游」的场景，回源前过 `singleflight.Group.Do(key, fn)`；需要超时/异步用 `DoChan`；缓存驱逐后 `Forget` 放行下一次真实调用。
- **为什么**：singleflight 文档：同一 key 同时只有一个在途执行，重复调用方等待并共享同一结果，`shared` 标记是否被多人共享 [17]。这正是防缓存击穿的机制。
- **怎么检查**：评审规则。key 必须含租户/资源 ID，粒度过粗会把无关请求捆在一起（判断）。

### R23 共享状态必须串行化访问
- **规则**：被多个 goroutine 同时读写的数据，要么用 channel 转移所有权，要么用 `sync.Mutex`/`sync/atomic` 保护；不引入「裸 bool 标志 + 循环等待」。
- **为什么**：内存模型：多 goroutine 同时访问的数据必须串行化——用 channel 操作或 sync/sync/atomic 原语保护，否则发生数据竞争，行为无保证 [6]；文档还警告「需要读完这份文档才能理解你的程序，说明你太聪明了」[6]。
- **怎么检查**：`go test -race` / `go build -race`（判断：CI 至少跑一次带 race 的测试）。无例外——宁可加锁也别赌内存模型。

## 7. 结构体与方法

### R24 接收者类型整型一致
- **规则**：一个类型的全部方法统一用值或统一用指针接收者；接收者名用类型短缩写（`s *Store`）且全类型一致，不用 `this`/`self`。
- **为什么**：FAQ：只要有方法需要指针接收者，其余也该用指针，保持方法集一致 [2]；评审清单对接收者名的一致性与禁用 this/self 有明文 [3]。
- **怎么检查**：staticcheck ST1006（接收者名）[14]；ST1016（接收者一致性，判断：可选启用）。纯函数式的小值类型（坐标、金额）可全值接收。

### R25 构造函数 NewXxx；零值尽量可用
- **规则**：需要校验/默认值/依赖注入的类型给 `NewXxx` 构造函数返回 `*T`；设计时让零值「拿出来就能用」，做不到零值可用就强制走 New。
- **为什么**：Effective Go：尽量让零值无需初始化即可使用（`bytes.Buffer`、`sync.Mutex` 是标准范例），构造器可短到 `New`（`ring.New`）[1]。
- **怎么检查**：评审规则；`AGENTS.md` 条款「带依赖的组件一律 New 构造」。`sync.Mutex`、`bytes.Buffer`、`strings.Builder` 等标准库零值可用类型直接声明。

### R26 选项模式是逃生舱，不是默认风格
- **规则**：参数少且稳定时用位置参数；可选参数 ≥3 个或持续增长、且确有「多数调用用默认值」的调用面时，才引入 `Option` 函数切片模式。判断：必填参数永远保留为位置参数，选项模式不收必填项。
- **为什么**：Go 没有默认参数与命名实参，选项模式是社区对此的标准解法（判断：各主流指南均有专节，本机未能打开原文核实措辞）；但它以调用点可读性为代价，滥用会让每个构造函数长出一张 Option 面板。
- **怎么检查**：评审规则。延续标准库风格、字段直配的 API（如 `http.Server`）不套选项模式。

### R27 不暴露内部可变状态
- **规则**：不导出 struct 的 slice/map/指针字段；对外返回副本或提供只读方法。可见性规则只认首字母大小写 [1][2]，导出字段等于把不变量交给所有调用方。
- **为什么**：导出即公共合同 [1]，状态合法性必须由类型自己守住（判断：不给调用方制造「改坏了没人负责」的机会）。
- **怎么检查**：评审 + `AGENTS.md` 条款「导出结构体字段仅限纯数据 DTO」。配置、DTO、GORM model 这类「字段即合同」的数据结构可导出字段。

## 8. 包设计

### R28 internal 是编译期围栏
- **规则**：只服务本模块的代码放进 `internal/`；要被外部 import 的公共 API 放模块顶层。
- **为什么**：go 命令的规则：`internal` 目录下的代码只能被「internal 的父目录为根的子树」import，其他仓库或兄弟目录一律编译期拒绝 [18]。
- **怎么检查**：工具链强制，无需配置。

### R29 不让包互相成环
- **规则**：共享类型下沉到独立底层包；两个互指的包之间抽一个第三包，或用消费方接口（R14）反转依赖。
- **为什么**：Go 编译器直接拒绝 import cycle（`import cycle not allowed`），这是构建行为而非风格选择。判断：官方文档没有把这条单独成文，以工具链行为为准。
- **怎么检查**：编译器；深层环靠评审发现。无例外——编译不通过，谈不上例外。

### R30 控制 API 表面：不导出的就别导出
- **规则**：只在真的有包外消费者时才大写导出；导出符号 = 永久承诺兼容。
- **为什么**：Effective Go：首字母大小写即可见性，导出名进入包的公共合同 [1]。判断：未导出符号留有自由重构空间，这是 Go 控制依赖成本的主要手段，与 Java「常见 public 类」的习惯相反。
- **怎么检查**：主要靠评审（unused linter 查不出「导出但暂无人用」的中间态）。测试需要时用 `export_test.go` 导出，不为此改生产可见性。

## 9. 泛型：什么时候不该用

### R31 类型参数服务「同一段代码多种类型」，其余用接口
- **规则**：三条可用判据——容器/数据结构的通用操作；多类型实现完全同构的逻辑；确需编译期类型保持（存 T 而非 any）。若函数体只调用某方法（如 `Read`），用接口；不要为「编译期检查」或「可能快一点」上泛型；不要为接口造假的具体类型。
- **为什么**：官方博客给出上述判据与反例：只调方法就用 `io.Reader` 这类接口——去掉类型参数让函数更易写易读，性能大概率相同 [10]。
- **怎么检查**：评审规则；`AGENTS.md` 写成「引入类型参数前必须指出重复的具体类型实现」。无例外——「看起来以后可能有用」不是理由。

## 10. 注释与文档

### R32 doc comment 是公共合同，注释写「为什么」
- **规则**：每个导出符号写 doc comment：完整句子、以符号名开头（`// Freeze 冻结……`）、句号结尾；包有包注释。代码能自述的不注释；注释解释非直观算法、外部约束、降级与兜底原因。
- **为什么**：官方评审清单对注释句法与 doc comment 有专节要求（完整句子、godoc 可渲染）[3]；「是什么」看代码，「为什么」才需要人写（判断：与 Cheney「注释解释代码为何存在」的立场一致 [20]）。
- **怎么检查**：staticcheck ST1000（包注释）、ST1020/ST1021/ST1022（注释格式，判断：按需启用）[14]。导出符号的 doc comment 属于合同，可以描述「是什么」。

## 11. 常见错误清单

以下均可在 code review 或 CI 拦截；标注语言版本处以 go.mod 为准。

1. **nil 切片与空切片混用**：`var s []T` 是 nil，`[]T{}` 是空；JSON 序列化分别为 `null` 与 `[]`。仅声明不分配用 `var` [3]；两者 `len` 均为 0，坑主要在序列化与 `== nil` 判断 [19]。
2. **循环变量语义按版本分叉**：Go 1.22 起 `for` 循环每轮创建新变量，闭包捕获不再串值；go.mod 声明 1.22+ 才生效，老模块仍是共享变量语义 [11]。vet 的 loopclosure 在老版本下报警 [13]。
3. **`time.After` 在循环里堆积**：每次调用新建一个 timer。Go 1.23 前未触发且未 Stop 的 timer 不被回收；1.23 起（go.mod ≥ 1.23）未被引用的 timer 立即可回收 [12]，但每轮新建仍是分配与等待堆积，循环超时应改用 `time.NewTimer` + `Reset` 或 `Ticker` [19]。
4. **拷贝含锁结构体**：`sync.Mutex` 作字段时，拷贝整个 struct 会把锁状态一起复制。vet 的 copylocks 专查「锁被按值传递」[13]；值接收者是最常见触发点（见 R24）。
5. **循环里 defer**：`defer` 绑定函数返回，循环内打开的资源要到函数退出才释放。拆成函数或手动成对关闭 [19]。
6. **map 并发读写**：map 不保证并发安全——「并发读写时行为未定义」，现行运行时多以 fatal error 直接崩溃 [9]；nil map 读安全、写则 panic，先 `make` 再写 [9]。
7. **defer 参数立即求值**：`defer logStatus(s.size)` 记录的是 defer 语句执行时的值；需要最终状态时传指针或闭包 [19]。
8. **测试 goroutine 里调 `t.Fatal`**：`FailNow` 依赖 `runtime.Goexit`，只终止当前 goroutine，测试会假通过或挂起；staticcheck SA2002 专查此错 [14]。

## 12. 落到仓库

### 最小 `.golangci.yml`（v2 配置要点）

```yaml
version: "2"

linters:
  # 默认已启用：errcheck, govet, ineffassign, staticcheck, unused [15]
  # enable: 按需追加，如 errorlint（R9 的 %w 检查）
  settings:
    staticcheck:
      checks: ["all", "-ST1000", "-ST1003", "-ST1020", "-ST1021", "-ST1022"] # 起步放开包注释/命名检查，稳定后收紧

formatters:
  enable:
    - gofmt
    - goimports
```

### 接入 CI 的方式

```bash
test -z "$(gofmt -l .)"   # R1：有输出即失败
go vet ./...              # R2
golangci-lint run         # R3（聚合 staticcheck 等）
go test -race ./...       # R23 的执行面
# 判断：golangci-lint run 一条可覆盖大部分职责；gofmt -l 与 -race 保留，表达「格式合同」与「并发回归」两个独立信号
```

### 写进 AGENTS.md 的可检查条款写法

条款 = 「规则 + 工具与规则名 + 例外」，让 Agent 与人都能机械核对，例如：

- 错误字符串小写开头、不以标点结尾，格式检查交给 staticcheck ST1005。
- 业务代码禁止 panic；进程入口与 `init()` 的确定性失败允许 `log.Fatal`。
- 禁止创建 `util`、`common` 包；包名必须是职责单词。

（`AGENTS.md` 的整体方法在 AI coding 技能里，不在此展开。）

## 13. 贯穿示例：AI 写作工作台的配额冻结

示例服务：AI 写作工作台后端（Go + Gin + GORM + PostgreSQL，按团队多租户），这里取「AI 生成任务的用量配额：先冻结后结算」的一段。

### Java 味的写法

```go
package util // R7：util 不是职责

// 为 mock 预先定义的接口 + Impl 后缀（R14 违例）
type QuotaService interface {
    FreezeQuota(taskId string, credits int) (*QuotaOrder, error) // R5：taskId 应为 taskID
}

type QuotaServiceImpl struct {
    DB *gorm.DB // R27：导出可变依赖
}

func (s *QuotaServiceImpl) FreezeQuota(taskId string, credits int) (*QuotaOrder, error) {
    ctx, _ := context.WithTimeout(context.Background(), 3*time.Second) // R18/R19：重建 ctx、丢 cancel
    order := &QuotaOrder{TeamID: taskId, Credits: credits}
    if err := s.DB.WithContext(ctx).Create(order).Error; err != nil {
        panic("freeze quota failed") // R11：业务失败 panic；R12：信息无参数
    }
    go s.notifyTeams(order.TeamID) // R17：生命周期无人负责
    return order, nil              // R8：上游错误被 panic 吞掉
}
```

### 地道的写法

```go
package quota // R7：包名即职责

// ErrQuotaExhausted 是哨兵错误：调用方用 errors.Is 判断（R10）
var ErrQuotaExhausted = errors.New("quota: exhausted")

type Store struct {
    db  *gorm.DB // R27：字段不导出
    now func() time.Time
}

// NewStore 注入依赖（R25）；参数少，不需要 Option 面板（R26）
func NewStore(db *gorm.DB, now func() time.Time) *Store {
    if now == nil {
        now = time.Now
    }
    return &Store{db: db, now: now}
}

// Freeze 在配额账本上冻结 credits；余额不足返回包装的 ErrQuotaExhausted（R9/R10/R12）
func (s *Store) Freeze(ctx context.Context, teamID string, credits int64) (string, error) {
    const q = "UPDATE quota_balances SET frozen = frozen + ? WHERE team_id = ? AND balance - frozen >= ?"
    res := s.db.WithContext(ctx).Exec(q, credits, teamID, credits)
    if res.Error != nil {
        return "", fmt.Errorf("quota: freeze team=%s credits=%d: %w", teamID, credits, res.Error)
    }
    if res.RowsAffected == 0 {
        return "", fmt.Errorf("quota: freeze team=%s credits=%d: %w", teamID, credits, ErrQuotaExhausted)
    }
    freezeID, err := s.insertLedger(ctx, teamID, credits)
    if err != nil {
        return "", fmt.Errorf("quota: freeze team=%s: %w", teamID, err)
    }
    return freezeID, nil
}

// 生成任务完成后并行刷新各团队看板（R21）
func (s *Store) RefreshBoards(ctx context.Context, teamIDs []string) error {
    g, ctx := errgroup.WithContext(ctx)
    g.SetLimit(8) // 并发封顶，防止大租户打爆下游
    for _, id := range teamIDs {
        g.Go(func() error { return s.refreshBoard(ctx, id) })
    }
    if err := g.Wait(); err != nil {
        return fmt.Errorf("quota: refresh boards: %w", err)
    }
    return nil
}
```

逐条对应：包名（R7）→ 接口在消费方且单方法（R14/R15）——本包不定义 `Freezer`，由任务调度器包按需声明、`*Store` 隐式满足，方法签名 ctx 首位（R18）→ 哨兵 + `%w`（R9/R10）→ 错误信息带参数、小写无标点（R12）→ panic 换 error（R11）→ 错误逐层只包装不重复处理（R13）→ 构造函数注入依赖（R25/R26/R27）→ errgroup 封顶并发并传播首个错误（R21）。被删掉的 `GetBalanceById` 版本另对照 R6（Get 前缀）与 R8（丢弃 Scan 错误）。配额扣减的「条件 UPDATE + RowsAffected 判断」属于事务与锁篇目，此处不展开。

## 14. 延伸阅读

- Effective Go 与 Go FAQ：官方风格与设计动机的原始出处（见来源 [1][2]）。Google Go Style Guide（三层结构，decisions 层细则最多）：https://google.github.io/styleguide/go/ [21]。Go Proverbs（Rob Pike，Gopherfest SV 2015）：https://go-proverbs.github.io/ ——「Make the zero value useful」等短语化原则。
- Uber Go Style Guide（uber-go/guide）：社区广泛采用的强制型规范；本机无法打开其仓库核实原文，未引其条目。Practical Go Lessons（免费在线书，作者名未核实）：https://www.practical-go-lessons.com/
- 100 Go Mistakes and How to Avoid Them（Teiva Harsanyi）：配套站 100go.co 按错误类别索引 [19]。
- 极客时间付费专栏（仅有标题清单，未读正文，作主题覆盖对照）：《Go 语言核心 36 讲》《Go 并发编程实战课》（Mutex/WaitGroup/Cond/Once/sync.Map/atomic 等原语专题）、《Go 语言项目开发实战》（规范设计、静态代码检查、错误码与错误包、日志包设计等工程化专题）、《Go 服务开发高手课》（并发安全选型、超时重试、代码陷阱）、Tony Bai《Go 语言第一课》（设计哲学、receiver 类型选择、接口 nil 语义、泛型时机）。其中属「语言规范」的部分已收进本文；错误码与日志设计属 layering 篇目主题。
- 公开的 Go 编码规范 Agent Skill：`cxuu/golang-skills`（Apache-2.0，20 个子技能，规则源自 Google/Effective/Uber/CodeReviewComments，SKILL.md 控制在 225 行内、细节放 references）[22]；另有 `madflojo` 系的 go-style-guide skill（注册表页可见「accept interfaces, return structs」「standard library first」等要点；原始仓库本机打不开，许可证未核实）。

## 来源

- [1] [doc] Effective Go：https://go.dev/doc/effective_go —— MixedCaps 命名、getter 不加 Get、包名小写单词、-er 接口命名、错误字符串带来源前缀、零值可用与 `ring.New` 构造器。
- [2] [doc] Go FAQ：https://go.dev/doc/faq —— errors 与 panic 的边界、隐式接口满足与一方法接口、接收者类型选择规则、方法集与 `*T`。
- [3] [doc] Go wiki: CodeReviewComments：https://go.dev/wiki/CodeReviewComments —— Gofmt、Initialisms、变量短名、包名禁 util/common、接口属于消费方、错误字符串格式、Don't Panic、Goroutine Lifetimes、Contexts 第一参数、Handle Errors、Declaring Empty Slices、Receiver Names/Type。
- [4] [doc] errors 包文档：https://pkg.go.dev/errors —— `%w` 包装、`Is`/`As`/`AsType`（go1.26）、`Join`、哨兵错误与自定义 `Is` 方法的写法。
- [5] [doc] context 包文档：https://pkg.go.dev/context —— ctx 第一参数、不存 struct、CancelFunc 不调用即泄漏、WithTimeout + defer cancel 范式、`WithoutCancel`。
- [6] [doc] The Go Memory Model：https://go.dev/ref/mem —— 共享数据的串行化要求、happens before、channel/锁的同步语义。
- [7] [doc] Go Blog: Errors are values：https://go.dev/blog/errors-are-values —— 错误是值、errWriter 模式、「永远检查错误」。
- [8] [doc] Go Blog: Go Concurrency Patterns: Pipelines and cancellation：https://go.dev/blog/pipelines —— stage 关闭自己的出站 channel、多写者不关由编排者关、向已关 channel 发送 panic、goroutine 不会被 GC。
- [9] [doc] Go Blog: Go maps in action：https://go.dev/blog/maps —— map 并发不安全、nil map 读安全写 panic。
- [10] [doc] Go Blog: When To Use Generics：https://go.dev/blog/when-generics —— 泛型三条判据与三个反例。
- [11] [doc] Go 1.22 Release Notes：https://go.dev/doc/go1.22 —— 循环变量每轮新建、按 go.mod 版本生效、vet loopclosure 联动说明。
- [12] [doc] Go 1.23 Release Notes：https://go.dev/doc/go1.23 —— 未引用 Timer/Ticker 立即可回收、timer channel 改无缓冲、按 go.mod 版本生效。
- [13] [doc] go vet（cmd/vet）文档：https://pkg.go.dev/cmd/vet —— 检查清单（copylocks、loopclosure、lostcancel、printf 等）、默认全量、启发式定位。
- [14] [doc] staticcheck 检查项：https://staticcheck.dev/docs/checks/ —— SA/S/ST/QF 分类，ST1005、ST1003、SA1019、S1028、SA2002 等具体检查。
- [15] [doc] golangci-lint v2 配置文档：https://golangci-lint.run/usage/configuration/ —— `version: "2"` 结构、默认启用 errcheck/govet/ineffassign/staticcheck/unused、formatters 默认 gofmt/goimports。
- [16] [doc] golang.org/x/sync/errgroup：https://pkg.go.dev/golang.org/x/sync/errgroup —— WithContext 首错取消、SetLimit 并发上限、Wait 返回首个非 nil 错误。
- [17] [doc] golang.org/x/sync/singleflight：https://pkg.go.dev/golang.org/x/sync/singleflight —— 同 key 在途去重、shared 共享结果、DoChan/Forget。
- [18] [doc] go 命令文档（cmd/go）：https://pkg.go.dev/cmd/go —— internal 目录的导入可见性规则。
- [19] [book] 100 Go Mistakes 配套站（Teiva Harsanyi《100 Go Mistakes and How to Avoid Them》）：https://100go.co/ —— nil/空切片、循环 defer、defer 参数求值、time.After 内存堆积等错误类别索引。
- [20] [doc] Dave Cheney, Practical Go: real world advice for writing maintainable Go programs：https://dave.cheney.net/practical-go/presentations/qcon-china.html —— 「每个错误只处理一次」、避免 util 类包名、注释立场。
- [21] [doc] Google Go Style Guide（decisions）：https://google.github.io/styleguide/go/decisions —— initialisms 大小写、getter 命名（Counts 优于 GetCounts、Compute/Fetch）、Don't panic。
- [22] [oss] cxuu/golang-skills（Apache-2.0）：https://skillsllm.com/skill/golang-skills —— 公开 Go 编码规范 Agent Skill 的结构与规则来源（Google/Effective/Uber/CodeReviewComments）。

## 未核实

- Uber Go Style Guide 的具体条目与许可证：github.com/uber-go/guide 及其各镜像在本机均连接失败（SSL/超时），正文未引用其条目，仅列入延伸阅读。
- import cycle 的官方文档成文条款：语言规范当前版本未找到独立条款，编译器拒绝行为可复现，正文按工具链行为表述并标注「判断」。
- `madflojo` go-style-guide skill 与 `samber/cc-skills-golang` 的原始仓库与许可证：注册表页可读，仓库不可达。Practical Go Lessons 的作者姓名：站点标题已核实，作者信息未核实，故只写名称。
- staticcheck ST1016（接收者一致性）等个别检查号未逐条打开详情页核对，正文已标注「判断：可选启用」。
