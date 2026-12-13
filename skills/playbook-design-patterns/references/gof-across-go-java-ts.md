# GoF 23 种模式在 Go / Java / TypeScript 里的惯用形态

**解决什么问题**：查一个具体 GoF 模式的意图、在三种语言里的地道写法和常见误用。重点回答：哪些模式在 Go 里被语言特性取代，别再硬搬 Java 姿势。

**何时读**：已在 `skills/playbook-ai-coding/references/rigor/design-principles.md` 确认变化轴真实存在、决定引入模式之后，来这里查形态。先有选型判断，再查本篇，顺序不能反。

模式按创建型 5、结构型 7、行为型 10 分组 [2]；每种意图用一句话概括（原创概括，原始定义见 GoF 原书）[1]。

## 一、Go 的语言特性先扣掉一批模式

Go 没有类型继承，类型靠方法集隐式满足接口，不存在 implements 声明 [4]；复用靠结构体嵌入，嵌入方法的接收者仍是内层类型，是「借用实现」而非子类化 [3]。运行时换行为的唯一途径是接口（具体类型方法都是静态绑定）[4]，函数是一等公民，函数字面量是闭包 [3]。这意味着：

- 一切「为了延迟决定行为而建接口 + 工厂」的写法，先看一个函数类型能不能解决。
- 模板方法、策略、命令这类行为型模式，Go 的默认形态是传函数，不是建类层次 [3]。
- 接口归使用方定义、有第二个实现才定义接口 [6]——这一条直接淘汰了多数「预防性」模式（Uber Go Style Guide 有同向建议）[9]。

TypeScript 侧的关键差异是结构化类型：只要形状匹配即可赋值，接口可以事后由任何对象满足 [8]，所以 Adapter 的成本比 Java 低得多——多数时候写一个形状匹配的对象字面量即可。

## 二、创建型（5）

### 1. 单例 Singleton
意图：保证一个类型只有一个实例，并提供全局访问点 [1]。

Java：枚举（防反射/反序列化破坏）或静态 holder；懒加载双检锁能写对但很少值得。
Go：包级变量 + `sync.Once`，Once 保证并发下只执行首次、其余调用等待完成 [5]。
```go
var (
    once sync.Once
    reg  *Registry
)

func GetRegistry() *Registry {
    once.Do(func() { reg = NewRegistry() })
    return reg
}
```
TypeScript：模块顶层 `export const` 就是单例，模块实例天然唯一。
误用：单例的真问题是全局可变状态——测试要重置、并发要加锁、依赖关系藏进 import。何时不该：实例需要按请求/租户隔离，或测试要替换实现时，改为构造注入；分布式环境下「进程内唯一」不等于「全局唯一」，需要外部锁或数据库约束（判断）。相关但不同的问题——同一 key 的并发调用去重合并（缓存击穿）——不是单例能解决的，Go 用 singleflight 包 [7]，详见 `references/concurrency-patterns.md`。

### 2. 工厂方法 Factory Method
意图：把「创建哪个具体类」的决定权交给子类或调用参数，调用方只依赖抽象 [1]。

Java：`ShapeFactory.create("circle")` 或泛型工厂接口。真实收益在于调用方不 import 具体类。
Go：`NewXxx` 前缀函数就是工厂；按类型分发用 `switch` 或注册 map。
```go
func NewParser(kind string) (Parser, error) {
    switch kind {
    case "json":
        return &JSONParser{}, nil
    case "csv":
        return &CSVParser{}, nil
    default:
        return nil, fmt.Errorf("unknown parser kind %q", kind)
    }
}
```
TypeScript：对象字面量 + 返回接口的普通函数。
误用：只有一个实现、且调用方本来就 import 它时，工厂是纯转发 [6]。何时不该：构造函数已经足够表达时，别加工厂（《设计模式之美》的口号「没事别随便用工厂」是合理的默认，判断）。

### 3. 抽象工厂 Abstract Factory
意图：保证「一族相关对象」出自同一套风格/实现，整体替换整族 [1]。
Java：工厂的工厂，接口嵌接口，是最重的创建型。
Go/TS：一个接口含多个 `NewXxx` 方法即完整表达。
何时不该：族内对象没有「必须配套」约束时不要用；多数「多数据库支持」场景只需要工厂方法。

### 4. 建造者 Builder
意图：分步构造参数多、可选配置多的复杂对象，避免「 telescoping 构造函数」[1]。
Java：链式 builder（Lombok @Builder 或手写），处理 10+ 构造参数。
Go：惯用替代是函数式选项（functional options）——用闭包收集选项，构造函数保持一个入口（判断，社区通行惯用法）。
```go
type Option func(*Server)

func WithTimeout(d time.Duration) Option {
    return func(s *Server) { s.timeout = d }
}

func NewServer(addr string, opts ...Option) *Server {
    s := &Server{addr: addr, timeout: 30 * time.Second}
    for _, o := range opts {
        o(s)
    }
    return s
}
```
TypeScript：对象字面量 + 全可选字段通常就够了，interface 的可选属性天然替代分步构造 [8]。
误用：参数少于 5 个就用 builder 是仪式感。

### 5. 原型 Prototype
意图：通过克隆已有实例创建新对象，省去昂贵的重复初始化 [1]。
Java：实现 Cloneable/拷贝构造；深拷贝是主要坑（嵌套引用共享）。
Go：没有统一的 clone 协议，显式写 `Copy()` 方法或用值拷贝语义；map/slice 字段仍要手动复制。
TypeScript：`{ ...obj }` 浅拷贝 + 嵌套结构手动处理。
何时不该：初始化不贵时直接 new；「配置模板」场景先考虑函数返回新值。

## 三、结构型（7）

### 6. 适配器 Adapter
意图：把不兼容的接口包一层，让它符合调用方期望的形状 [1]。
Java：实现目标接口、内部持有被包对象。
Go：一行方法转发的薄结构体；这是 Go 最常用、成本最低的结构型模式。
TypeScript：结构化类型下最省——写一个形状匹配的对象即可 [8]。
误用：为「将来可能换实现」预写适配器没有意义；适配器服务于「已经在手边的两个真实接口」。

### 7. 桥接 Bridge
意图：把两个独立变化的维度（如形状 × 渲染方式）拆成两条继承/组合轴，避免维度乘积式类爆炸 [1]。
Go/Java/TS 通用形态：一个维度持有另一个维度的接口引用（就是组合）。
判断：桥接 = 意识到「两个变化轴」后用组合；不需要单独记它的写法。何时不需要：两个维度只有一个真实变化时，桥接是提前支付。

### 8. 组合 Composite
意图：让单个对象和树形结构走同一个接口，调用方无差别处理 [1]。
Go：接口 + 递归结构（文件系统目录树是标准场景）。
```go
type Node interface {
    Size() int64
}

type File struct{ bytes int64 }

func (f File) Size() int64 { return f.bytes }

type Dir struct{ children []Node }

func (d Dir) Size() int64 {
    var total int64
    for _, c := range d.children {
        total += c.Size()
    }
    return total
}
```
Java/TS：同构写法。误用：把 Composite 用于只有一层、没有递归语义的「集合」，那只是 slice。

### 9. 装饰器 Decorator
意图：不改原对象，层层包裹追加职责，接口不变 [1]。
Java：Java IO 流的层层包装是教科书案例；手写时要转发全部接口方法。
Go：包一层 struct 实现同接口；HTTP middleware 是它的惯用变体——用闭包串起处理链（判断，社区通行）。
```go
func WithLogging(next http.Handler) http.Handler {
    return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
        log.Printf("req %s %s", r.Method, r.URL.Path)
        next.ServeHTTP(w, r)
    })
}
```
TypeScript：高阶函数包一层返回同签名函数。
误用：包的层数没有上限、顺序隐式约定时，排查 bug 要拆开所有层；超过三层先考虑重构调用关系。

### 10. 门面 Facade
意图：给复杂子系统一个简化的统一入口，控制接口粒度 [1]。
Go：包的公开 API 设计本身就是门面——「导出最小必要的函数/类型」是包设计惯例。
误用：门面加到第三层（Manager、Service、Helper 层层转发）就变成 Middle Man 坏味道；每个方法都只是原样转发时删掉它。

### 11. 享元 Flyweight
意图：共享大量细粒度对象的相同部分，省内存 [1]。
Java：`Integer.valueOf` 的缓存区间和字符串驻留是内置享元（判断，JDK 行为）。
Go/TS：用 map 做对象池/intern。何时不该：现代运行时下，除非 profile 证明对象分配是瓶颈，先不做。

### 12. 代理 Proxy
意图：控制对原对象的访问（懒加载、权限、缓存、远程调用），接口不变 [1]。
Java：JDK 动态代理是 AOP 与 RPC stub 的基础设施（判断，框架机制）。
Go：与装饰器写法相同，区别在意图——代理控制访问，装饰器加职责。远程代理在 Go 里是 RPC client stub（gRPC 生成代码），不用手写。
TypeScript：`Proxy` 内建对象可以拦截属性读写，但生产代码慎用（魔法行为伤害可读性，判断）。
误用：为了「加日志/监控」给每个服务类手写代理——先看框架有没有拦截器机制。

## 四、行为型（10）

### 13. 观察者 Observer
意图：一对多依赖，状态变化时自动通知所有订阅方，双方解耦 [1]。
Java：PropertyChangeListener/事件总线；要注意同步回调阻塞发布方的问题。
Go：channel 是天然的事件流；一个发布方多个订阅者用 fan-out（见 `references/concurrency-patterns.md`）。
TypeScript：EventEmitter 模式或响应式库。
取舍：同步观察者 = 强耦合的隐式调用链，出错难追；异步观察者 = 引入时序和投递保证问题（至少一次？丢失？）。判断：只有「发布方真的不该知道订阅方是谁」时才用观察者，否则直接调用更诚实。中介模式（Mediator）与观察者的分界：前者集中协调多方交互，后者单向广播（判断，常被混用）。

### 14. 模板方法 Template Method
意图：父类定骨架，子类填步骤 [1]。
Java：抽象类 + 钩子方法。缺点：行为变化被绑死在继承树里。
Go：没有继承，惯用形态是「函数参数注入钩子」——主流程接收函数字段/参数 [3]。
```go
func Process(items []Item, transform func(Item) Item) []Item {
    out := make([]Item, 0, len(items))
    for _, it := range items {
        out = append(out, transform(it))
    }
    return out
}
```
TypeScript：高阶函数。取舍：钩子超过 3-4 个时，模板方法变成「必须读完父类和全部子类才能理解流程」；改用组合小的策略函数。

### 15. 策略 Strategy
意图：封装一族可互换算法，运行时选择 [1]。
Java：接口 + 匿名类/lambda；Java 8 后函数式接口就是策略。
Go：函数类型，或接口（需要多个关联方法时）。
```go
type Sorter func(a, b Item) bool

func SortItems(items []Item, less Sorter) []Item {
    sort.SliceStable(items, func(i, j int) bool {
        return less(items[i], items[j])
    })
    return items
}
```
TypeScript：函数参数，或联合类型的 discriminated union。
误用：策略只有两个分支、且不太会加，if/switch 更直白；「消灭 if/else」本身不是目的（判断：把 20 行 if/else 换成 6 个策略类 + 1 个注册 map，代码量乘三，只值得在分支会持续增长时做）。

### 16. 职责链 Chain of Responsibility
意图：请求沿处理者链传递，每个处理者决定处理或传递，调用方不知道链的形状 [1]。
Java：Servlet Filter、拦截器是标准应用。
Go：middleware 切片依次套用（与装饰器变体同构）；链的组装发生在 main/composition root，而不是运行时自寻址。
TypeScript：Koa/Express 中间件、fetch 封装链。
取舍：链上顺序敏感时，隐式注册会埋雷；中间件超过十个，先归并职责。

### 17. 命令 Command
意图：把「一次请求」封装成对象，从而排队、日志、撤销、异步执行 [1]。
Java：命令接口 + 实现，用于队列任务、撤销栈。
Go：闭包或 `func() error` 就是一个命令；需要序列化/跨进程时才升级为 struct + 字段。
TypeScript：`() => Promise<void>` 或带 type 字段的对象（后者才是可序列化消息）。
判断：命令模式的价值在「把请求当数据」，如果不需要排队/撤销/序列化，直接调用函数。

### 18. 迭代器 Iterator
意图：不暴露内部结构地顺序访问聚合元素 [1]。
Java：`Iterable/Iterator`，集合框架标配，日常无需自写。
Go：`for range` 覆盖 slice/map/channel；Go 1.23 起标准 `iter` 包提供 `Seq` 函数式迭代器（判断，注意核对你所用版本）。
TypeScript：`Iterable`/`Symbol.iterator` 协议 + `for...of`。
误用：遍历同时增删元素是集合类操作的经典坑，需要明确语义（fail-fast 还是快照）。

### 19. 访问者 Visitor
意图：在不改元素类的前提下，为对象结构加新操作，靠双分派实现 [1]。
Java：编译器 AST 类库常用；成本是每加一种元素类型要改所有 visitor。
Go：惯用替代是 `switch t := v.(type)` 类型分支——Go 没有 override，双分派没有语言支撑（判断）。
TypeScript：discriminated union + switch，是比 visitor 更扁平的等价物。
何时不该：元素类型集合经常增长时，visitor 的「操作易加、类型难加」取向正好反了。

### 20. 备忘录 Memento
意图：在不破坏封装的前提下保存/恢复对象内部状态（撤销、快照）[1]。
三语言通用形态：不可变快照对象或序列化。坑：大对象快照的内存与拷贝成本（深拷贝整棵对象图不可持续，判断）；Java 里要注意快照逃逸出封装边界。

### 21. 状态 State
意图：状态相关的行为分散到独立状态类，消除巨型 switch，状态迁移显式化 [1]。
Java：状态接口 + 每状态一类，工作流/游戏常用。
Go：小状态机用 `switch state` + 显式迁移表即可；状态行为差异大、迁移复杂时才拆成接口 + 状态类型。
TypeScript：discriminated union 把非法状态变成类型错误（`type State = Idle | Loading | Loaded | Failed`），这是三语言里编译期收益最大的形态（判断）。
何时不该：两三个状态各一行 if 能说清时，状态类是仪式。

### 22. 中介者 Mediator
意图：把多对象间的网状交互集中到一个中介，各对象只认识中介 [1]。
Java：聊天室/表单联动场景；对象互相不引用，全部走中介。
Go/TS：中央 struct/类持有各方引用并转发。
取舍与观察者的分界见第 13 条。误用：中介膨胀成「上帝对象」，所有逻辑堆在一个类——那说明边界切错了，不是中介的错。

### 23. 解释器 Interpreter
意图：为一种小型语言定义文法和解释器 [1]。
现实等价物：表达式引擎、规则 DSL（如接口告警规则）。三语言里通常不该手写解释器——用成熟的表达式库或数据驱动规则表（判断）。何时不该：需求只有几个布尔条件时，配置结构 + 求值函数更便宜；写 DSL 是把维护责任永久转嫁给未来读者。

## 五、查表总结

- Java 侧最有回报的模式：策略（配合 lambda）、装饰器/职责链（框架拦截器）、适配器、模板方法（慎用）、代理（框架级）。
- Go 侧被语言特性取代的：模板方法/策略/命令 → 一等函数与闭包 [3]；单例 → 包级变量 + sync.Once [5]；多数「预防性」接口与工厂 → 使用方小接口 + 具体类型返回 [6]。
- TypeScript 侧被类型系统取代的：部分适配器/组合 → 结构化兼容直接成立 [8]；状态/多态分支 → discriminated union。
- 任何语言通用的误用信号：接口只剩一个实现、抽象层只有一个调用方、为一个分支上策略、为「将来」加的任何东西（对照 `skills/playbook-ai-coding/references/slimming/over-engineering.md`）。

## 来源

- [1] [book] Gamma, Helm, Johnson, Vlissides,《Design Patterns: Elements of Reusable Object-Oriented Software》, Addison-Wesley, 1994（23 种模式的原始定义）
- [2] [doc] refactoring.guru，《The Catalog of Design Patterns》，https://refactoring.guru/design-patterns/catalog （创建型/结构型/行为型 5/7/10 分组）
- [3] [doc] Effective Go，go.dev，https://go.dev/doc/effective_go （隐式接口、嵌入与「借用实现」、函数字面量是闭包）
- [4] [doc] Go 官方 FAQ，https://go.dev/doc/faq （无类型继承；动态派发只经接口）
- [5] [doc] `sync` 包文档，https://pkg.go.dev/sync （Once 语义、Mutex/RWMutex、低层原语与 channel 的分工）
- [6] [doc] Go Wiki《Go Code Review Comments》，https://go.dev/wiki/CodeReviewComments （接口归使用方、返回具体类型、不预定义 mock 接口）
- [7] [doc] `golang.org/x/sync/singleflight` 文档，https://pkg.go.dev/golang.org/x/sync/singleflight （重复调用抑制；详见并发篇）
- [8] [doc] TypeScript Handbook《Object Types》，https://www.typescriptlang.org/docs/handbook/2/objects.html （结构化兼容、interface 合并、type 的可选属性）
- [9] [oss] uber-go/guide（Uber Go Style Guide），https://github.com/uber-go/guide ，Apache-2.0，正文 `style.md`
