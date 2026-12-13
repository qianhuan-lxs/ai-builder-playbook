# 装饰器、拦截器与代理：接口不变是底线，顺序要显式，失败语义逐层定

> 解决什么问题：不改动原实现，给一组调用加上横切行为，或者用同接口的对象控制对原对象的访问；横切怎么挂上去、包装后的类型还认不认、多个包装的顺序谁定、异常在哪一层定生死。
> 何时读：要加日志、计时、幂等、限流、鉴权这类横切逻辑；写 `http.RoundTripper` 包装、AOP 切面、Python 装饰器或动态代理；排查「切面没生效」「包装层数多了排不出错」「线程上下文串到下一个请求」。
> 核对时的版本：resilience4j `87b88b1`、open-ai-canvas `037b5833`、ruoyi-vue-pro `5fdb85d`、openmrs-core `9119330`、immich `a703878`、chatwoot `c9204f1`、redisson `a7024c9`、killbill `66ad031`、nakama `0425901`、jeepay `e1ac908`、zulip `a33a3a5`、dify `c352bd2`、saleor `f2f4d44`；Spring Framework Reference 的 AOP 三页（当前版）。
> 状态：定稿

## 1. 先判断：用不用，用哪种

出现这些信号才值得做：同一段横切逻辑（登录校验、幂等、限流、出站地址校验、计时）正在被复制进一个个调用点；这段逻辑不允许任何调用点漏掉，漏一处就是事故；要给第三方客户端或远端服务统一加一层，又不能改它的代码。

最土写法是每个调用点自己写一遍这段逻辑。疼在三处：新调用点忘了写，编译和测试都不会提醒；横切逻辑要改口径时改 N 处；调用点的业务逻辑被样板代码埋住。

HTTP 请求的中间件链在 `pipeline-and-middleware.md`，继承式的流程骨架在 `template-method-and-hooks.md`，把第三方的类型翻译成自己的类型在 `adapter-and-ports.md`。本卡只管包装一次函数调用、一个对象或一类方法。

| 变体 | 什么时候选 | 弱点 |
| --- | --- | --- |
| 显式装饰：包住一个函数，或者包一层实现同接口的 struct | 包装点要看得见，要按调用点挑组合（这一个调用要重试加熔断，那一个不要） | 调用方得记得包，漏包不报错 [1][2] |
| 注解加切面（AOP） | 一类方法都要同一段逻辑，不让调用方和实现方知道 | 只对经过代理的调用生效；自调用、final 方法、private 方法不生效 [3][5] |
| 按约定切：方法名前缀、目标类型 | 服务层有统一的命名约定，逐个加注解成本高 | 改方法名就悄悄脱离切面，约定要写明并有人守 [4] |
| 框架拦截器、控制器回调 | Web 框架自带（NestJS 的 interceptor、Rails 的 `before_action` 与 `around_action`） | 只覆盖框架内的调用点，后台任务和消息消费者不经过它 [6][7] |
| 动态代理 | 接口方法很多，或者实现在远端；要给所有方法统一加计时、缓存、诊断 | JDK 只能代理接口；Object 的方法也会进 handler；受检异常要重新包 [8][9] |

判断：代理和装饰器的代码形状一样，区别只在意图。装饰器加职责（计时、重试），代理控制访问（凭据往哪转发、谁能调、等不等结果）。先定意图，它决定失败时是抛错、拒绝还是兜底。[2][8]

判断：框架已经有拦截机制（切面、interceptor、控制器回调），就不要给每个服务类手写包装类。jeepay、ruoyi-vue-pro、openmrs-core 的日志、幂等、事件都挂在切面上 [3][4][11]；immich 和 chatwoot 用框架自带的拦截点 [6][7]。

## 2. AI 最常写错的

| 错写 | 改成 | 为什么 |
| --- | --- | --- |
| 装饰器不保留原函数的元信息（不写 `@wraps`） | 照 zulip、dify、saleor：都写 `@wraps`；zulip 记日志靠的就是 `view_func.__name__` | 框架和日志按函数名找视图、记调用，名字丢了行为跟着变 [12][13][14] |
| 装饰器改了返回类型却不声明 | 照 dify：`login_required` 可能返回错误响应，就用两个 `@overload` 把它写进类型 | 调用方按原签名用，类型不说谎才查得出错 [13] |
| 装饰器栈的签名接不上 | 外层多注入的参数，内层要接住：zulip 的 `authenticated_json_view` 把 `user_profile` 传给内层，`require_realm_admin` 的第二个参数就是它 | 装饰器按顺序套，签名是一根接力棒 [12] |
| 在包装器里就地修改调用方的请求或上下文 | 照 open-ai-canvas：先 `req.Clone`、`Header.Clone`，再写入自己的凭据 | 包装器被很多调用点共用，就地修改会把凭据带到别的请求上 [2] |
| 切面里设置了线程上下文，不在 `finally` 里恢复 | 照 ruoyi-vue-pro：先存旧值，`finally` 里恢复；chatwoot 在 around_action 的 `ensure` 里清线程变量 | 应用服务器复用线程，不恢复就串到下一个请求 [3][7] |
| 以为同类里的内部调用也会走切面 | Spring 官方：自调用绕过 advice；对策是避免自调用，或者注入自身的引用 | 新加的校验、日志在内部调用上悄悄缺席 [5] |
| 多个切面的先后靠碰 | 照 openmrs-core：用 `@Order(50)` 把事件切面排在事务 advice 之后，并写注释；Spring 官方：不指定顺序就不确定 | 事务、事件、日志的先后错了，会出现事务回滚了事件已发出 [4][15] |
| 包装器改了异常类型而不说明 | 照 openmrs-core：监听器的异常穿过 advice，注释写明是有意的；照 killbill：逐层拆 cause，非运行时异常重新包，并注明原因 | 调用方按异常类型做决策，类型一变分支全错 [4][9] |
| 旁路逻辑（日志、审计）的失败拖垮主流程 | 照 jeepay：先执行业务，再在 try/catch 里把日志交给线程池异步落库 | 旁路的失败语义是不影响返回值 [11] |
| 把动态代理当万能：以为能代理任何类，Object 的方法也照常发给远端 | 照 redisson：只对接口生成代理，handler 开头先把 `toString`、`equals`、`hashCode` 本地处理掉；Spring 文档：CGLIB 下 final 类不能代理，final 方法和 private 方法不能被 advice | 要拦的类不实现接口就拦不到；Object 的方法也会进 handler [5][8] |
| 该拒绝的请求先转发再说 | 照 open-ai-canvas：跨域或非 HTTPS 直接返回错误，根本不调 `base.RoundTrip` | 代理的价值在调用之前拦，转发之后补救不了 [2] |
| 切面写完不测 | 照 resilience4j：用熔断器的 metrics 和 mock 的调用次数断言装饰生效；ruoyi-vue-pro 的幂等、限流切面在仓库里没有测试文件 | 切面靠「挂上去」生效，漏挂、绕过都不会报错 [1][3] |

## 3. 落地时必须回答的问题

| 问题 | 真实项目怎么选 | 取舍 |
| --- | --- | --- |
| 横切怎么挂上去 | resilience4j：调用点显式链式包装 [1]；ruoyi-vue-pro：方法上加注解，切面 `@Around` 拦截 [3]；openmrs-core：按方法名前缀加目标类型切 [4]；chatwoot：控制器基类挂回调 [7] | 显式的看得见，但要记得写；注解省事，但只对走代理的调用生效 |
| 切点怎么表达 | openmrs-core `api/src/main/java/org/openmrs/aop/OpenmrsServiceEventAdvice.java:63-66`：`execution(* *.save*(..))` 加 `target(org.openmrs.api.OpenmrsService)` [4]；ruoyi-vue-pro `@within(TenantIgnore)` 与 `@annotation(TenantIgnore)` 都匹配，方法级注解优先于类级 [3]；Spring 文档：`execution` 是首要的指示符，表达式可以用 `&&`、`\|\|`、`!` 组合并按名字引用，推荐用小的命名切点拼 [16] | 按注解切最精确；按名字约定切覆盖面大，但改名就脱钩 |
| 包装后的类型还认不认原类型 | resilience4j：每个 `withX` 都返回 this，类型不变；只有 `withCache`、`withThreadPoolBulkhead` 换成了别的 builder [1]；redisson：只对接口生成代理，产物就是那个接口 [8]；killbill：生成代理后用 `newSqlDaoClass.cast` 转回接口类型 [9]；dify：装饰后多一种返回值，用 `@overload` 写进签名 [13] | 同类型进出是默认；换了类型就必须在签名里说出来 |
| 多个包装的顺序谁定 | resilience4j `resilience4j-all/src/main/java/io/github/resilience4j/decorators/Decorators.java:94-107`：每个 `withX` 包住当前的函数，后写的在最外层 [1]；openmrs-core `OpenmrsServiceEventAdvice.java:49-51`：`@Order(50)` 排在事务 advice 之后 [4]；Spring 文档：不同切面不指定顺序就不确定，`@Order` 数值小的先进 [15] | 顺序决定语义：重试包在熔断外面还是里面，事务和事件谁先 |
| 异常在哪一层定生死 | openmrs-core：同步监听器的异常穿过 advice 中断调用，注释写明是有意的 [4]；jeepay：先执行业务，日志失败只捕获 [11]；ruoyi-vue-pro：重复请求抛业务异常，业务抛异常时按配置删掉幂等 key 再原样抛 [3]；killbill：逐层拆 cause，非运行时异常包成运行时异常 [9] | 每一层都写明三选一：透传、翻译、吞掉 |
| 要不要调原函数 | ruoyi-vue-pro `yudao-framework/yudao-spring-boot-starter-protection/src/main/java/cn/iocoder/yudao/framework/idempotent/core/aop/IdempotentAspect.java:47-53`：幂等 key 占不上就抛异常，不执行 [3]；open-ai-canvas：跨域或非 HTTPS 直接返回错误，不调 base [2]；dify：未登录返回错误响应，账号未初始化抛错 [13]；nakama：消息前钩子可以拒绝消息 [10] | 前置拦截的条件写成可测试的谓词，不要散在业务方法里 |
| 上下文怎么不泄漏 | ruoyi-vue-pro：存旧值、`finally` 恢复 [3]；chatwoot `app/controllers/concerns/request_exception_handler.rb:19-36`：around_action 的 `ensure` 里清线程变量，注释写明是防线程变量泄漏 [7]；nakama `server/runtime_go.go:218-227`：注册时把用户函数包一层，上下文和带字段的日志器由宿主建好再传进去 [10] | 设置和恢复写在同一层，不指望调用方善后 |
| 横切里看得到敏感信息怎么办 | immich `server/src/middleware/logging.interceptor.ts:7-47`：敏感键名换成占位，URL 先脱敏，超长数组截断，默认级别不打请求体 [6]；jeepay `jeepay-manager/src/main/java/com/jeequan/jeepay/mgr/aop/MethodLogAop.java:83-95`：返回值整体序列化后写进日志表 [11] | 拦截层看得见所有入参和返回值，写日志前先决定哪些不落 |
| 怎么测 | resilience4j `resilience4j-all/src/test/java/io/github/resilience4j/decorators/DecoratorsTest.java:198-216`：跑一次装饰后的 supplier，断言 metrics 和 mock 次数 [1]；open-ai-canvas `backend/internal/integrations/mcp/client_test.go:21-28`：跨域的几种写法逐个断言 [2]；zulip `zerver/tests/test_decorators.py:480-564`：发真实请求测限流装饰器 [12] | 织入之后的行为才算数；只测切面类本身证明不了它挂上去了 |

## 4. 真实项目的落地骨架

三段都原样摘自快照。

**resilience4j**：`resilience4j-all/src/main/java/io/github/resilience4j/decorators/Decorators.java:94-107`（commit `87b88b1`）

```java
        public DecorateSupplier<T> withTimer(Timer timer) {
            supplier = Timer.decorateSupplier(timer, supplier);
            return this;
        }

        public DecorateSupplier<T> withCircuitBreaker(CircuitBreaker circuitBreaker) {
            supplier = CircuitBreaker.decorateSupplier(circuitBreaker, supplier);
            return this;
        }

        public DecorateSupplier<T> withRetry(Retry retryContext) {
            supplier = Retry.decorateSupplier(retryContext, supplier);
            return this;
        }
```

一句话：装饰器的全部机制就是这三行——把当前的函数再包一层，返回自身；类型不变，所以能一路链下去，后写的在最外层。

**ruoyi-vue-pro**：`yudao-framework/yudao-spring-boot-starter-biz-tenant/src/main/java/cn/iocoder/yudao/framework/tenant/core/aop/TenantIgnoreAspect.java:29-46`（commit `5fdb85d`）

```java
    @Around("@within(cn.iocoder.yudao.framework.tenant.core.aop.TenantIgnore)"
            + " || @annotation(cn.iocoder.yudao.framework.tenant.core.aop.TenantIgnore)")
    public Object around(ProceedingJoinPoint joinPoint) throws Throwable {
        TenantIgnore tenantIgnore = getTenantIgnoreAnnotation(joinPoint);
        Boolean oldIgnore = TenantContextHolder.isIgnore();
        try {
            // 计算条件，满足的情况下，才进行忽略
            Object enable = SpringExpressionUtils.parseExpression(tenantIgnore.enable());
            if (Boolean.TRUE.equals(enable)) {
                TenantContextHolder.setIgnore(true);
            }

            // 执行逻辑
            return joinPoint.proceed();
        } finally {
            TenantContextHolder.setIgnore(oldIgnore);
        }
    }
```

一句话：around advice 的标准形状——切点同时认类级和方法级注解，线程上下文先存后改，`finally` 里一定恢复。

**open-ai-canvas**：`backend/internal/integrations/mcp/client.go:48-64`（commit `037b5833`）

```go
func (t guardedTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	if req.URL.Scheme != t.origin.Scheme || !strings.EqualFold(req.URL.Host, t.origin.Host) {
		return nil, errors.New("MCP 跨域请求已拒绝")
	}
	// ...
	copy := req.Clone(req.Context())
	copy.Header = req.Header.Clone()
	for name, value := range t.headers {
		copy.Header.Set(name, value)
	}
	response, err := t.base.RoundTrip(copy)
	// ...
}
```

一句话：访问控制型代理的标准形状——先判断该不该转发，不该就直接拒绝；要转发就克隆请求再加工，调完还顺手给响应体限长。

## 5. 真实项目怎么做

| 项目 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| resilience4j | `resilience4j-all/src/main/java/io/github/resilience4j/decorators/Decorators.java:109-111,147-149` | `withCache` 返回另一种 builder，`withThreadPoolBulkhead` 返回异步形态的 builder | 同文件为十种函数形态各写了一个 builder，用重复换类型安全 [1] |
| redisson | `redisson/src/main/java/org/redisson/remote/SyncRemoteProxy.java:42-62,129-150` | options 先拷贝一份再用，Object 的三个方法本地处理；响应为空抛超时异常，远端的错误对象原样抛回 | 远程调用的契约比本地接口多出超时、要不要确认、要不要结果；调用方看到的异常取决于远端有没有把错误带回来 [8] |
| killbill | `util/src/main/java/org/killbill/billing/util/entity/dao/EntitySqlDaoWrapperInvocationHandler.java:106-148,199-204` | 每次 DAO 调用都包在计时里；出错时逐层拆 cause 找出 JDBC 异常，把 SQL 和绑定参数写进错误日志；按方法名拦 `getById`，取到结果就填缓存 | 代理层是唯一看得见所有 SQL 调用的位置，诊断信息放这里最省事，日志里因此会出现绑定参数；缓存填充靠方法名约定，不要求 DAO 作者记得做 [9] |
| openmrs-core | `api/src/main/java/org/openmrs/aop/OpenmrsServiceEventAdvice.java:31-66` | 事件切面用 `@Order` 排在事务 advice 之后；同步监听器的异常会中断 service 调用 | 监听器因此能当前置守卫；不该阻塞的监听器另走提交后或异步通道 [4] |
| jeepay | `jeepay-manager/src/main/java/com/jeequan/jeepay/mgr/aop/MethodLogAop.java:74-95` | 切点单独声明成一个方法；around 里先执行业务，再把日志交给线程池异步落库 | 日志失败不影响返回值；返回值被整体写进日志表 [11] |
| open-ai-canvas | `backend/internal/auth/oidc.go:68-84` | OIDC 的发现、令牌、公钥请求共用一个传输层：非 HTTPS 拒绝，地址过出站校验，响应体限 1 MiB | 同一类出口共用一个包装，新调用点只要用这个 client 就自动带上 [2] |
| dify | `api/controllers/console/wraps.py:110-132` | `account_initialization_required` 用两个 overload 保留原函数的类型，账号未初始化就抛错 | 同文件的 `only_edition_cloud` 用的是 `abort(404)`：抛错还是直接出响应，看调用方要不要接住 [13] |
| immich | `server/src/middleware/logging.interceptor.ts:26-47` | 拦截返回的 Observable，在 `finalize` 里记日志 | 成功和出错都会记；这是 Web 层的拦截点，后台任务不经过它 [6] |
| chatwoot | `app/controllers/application_controller.rb:10-12` | 控制器基类挂一个 `before_action` 和两个 `around_action`，异常翻译集中在其中一个里 | 错误口径全站一致；只覆盖控制器，后台任务要另配 [7] |
| nakama | `server/runtime_go.go:110-113,218-227` | 事件钩子用切片，多个监听者；消息前钩子用按消息 ID 的映射，每种消息一个 | 一对多和多对一用不同的容器表达；顺序和失败由宿主在调用处定 [10] |
| zulip | `zerver/decorator.py:931-957` | `authenticated_json_view` 把 `user_profile` 注入给内层视图；未登录、限流、子域校验、webhook 机器人拒绝都在这一层 | 装饰器链是签名接力：外层多给一个参数，内层就得接 [12] |

## 6. 怎么验证

- 织入后的行为才算数：触发一次被拦截的调用，断言横切逻辑的副作用真的发生。resilience4j 的样板是断言熔断器 metrics 的缓冲调用数为一、mock 只被调用一次（`DecoratorsTest.java:198-216`）[1]。
- 该拦的拦住：每个「必须拒绝」的条件各写一个用例。open-ai-canvas 对跨主机、降级到 http、伪装的子域、内网地址逐个断言凭据不外发（`backend/internal/integrations/mcp/client_test.go:21-28`）[2]。
- 自调用：在同一个 bean 里调用自己带注解的方法，断言 advice 没跑；这是官方写明的行为 [5]。把这类内部调用改成走代理，或者拆到另一个 bean。
- 顺序：多个切面共存时断言先后，例如事务回滚时事件没有发出。openmrs-core 靠 `@Order(50)` 保证排在事务 advice 之后 [4]；不指定顺序时先后不确定 [15]。
- 上下文恢复：连续两次调用，第一次触发上下文修改、第二次不触发，断言第二次没被带偏。ruoyi-vue-pro 的 `TenantIgnoreAspect.java:29-46` 在仓库里找不到对应测试，这段要自己补 [3]。
- 动态代理的 Object 方法：对代理调用 `toString()`、`equals()`，断言没有产生远程调用 [8]。
- 装饰后的签名：用类型检查器核对 `@wraps` 和 overload 写全了没有 [12][13]。
- 发真实请求：zulip 的 `zerver/tests/test_decorators.py` 是样板，限流一组在 `zerver/tests/test_decorators.py:480-564` [12]。没有测试的不要照抄：ruoyi-vue-pro 的幂等切面和限流切面在仓库里没有测试文件 [3]。

## 7. 什么时候不该这么做

- 框架已经有拦截机制，就不要给每个服务类手写包装类。jeepay、ruoyi-vue-pro、openmrs-core 把日志、幂等、事件挂在切面上 [3][4][11]；immich、chatwoot 用框架的拦截器和控制器回调 [6][7]。
- 包装层数多、顺序又只靠口头约定时，排错要把每一层拆开看。把顺序写在一处：resilience4j 的链式写法让顺序一眼可见 [1]；两段总是同时出现的逻辑合成一层。
- 只有一个调用点需要的逻辑，直接写在调用点。显式装饰的价值在于调用点能挑组合，没有组合需求时多一层只是多一层间接。
- 拦不到的地方别用注解切面：不经过容器的对象没有代理；类的内部调用、final 方法、private 方法代理式 AOP 做不到，Spring 文档给的对策是改掉自调用，或者换编译期、加载期织入 [5]。
- 装饰器改了签名或返回类型，却没法在类型里表达：先解决类型，再上装饰器。
- 该不该抽象的判断框架在 `skills/playbook-ai-coding/references/rigor/design-principles.md`，本卡不重复。

## 面试追问

- 装饰器和代理有什么区别？→ 代码形状相同，区别在意图：装饰器加职责，代理控制访问。open-ai-canvas 的传输层两种职责都有，先判断该不该转发，再包装请求 [2]
- 切面为什么有时不生效？→ 自调用绕过代理；CGLIB 下 final 方法和 private 方法不能被 advice；不经过容器的对象没有代理 [5]
- 多个切面的顺序怎么保证？→ 不指定就不确定；用 `@Order`，数值小的先进。openmrs-core 用它把事件切面排在事务之后 [15][4]

## 来源

- [1] [oss] resilience4j/resilience4j，Apache-2.0，commit `87b88b1`。`resilience4j-all/src/main/java/io/github/resilience4j/decorators/Decorators.java`、`resilience4j-all/src/test/java/io/github/resilience4j/decorators/DecoratorsTest.java`。https://github.com/resilience4j/resilience4j
- [2] [oss] ddcat-ai/open-ai-canvas，MIT，commit `037b5833`。`backend/internal/integrations/mcp/client.go`、`backend/internal/integrations/mcp/client_test.go`、`backend/internal/auth/oidc.go`。https://github.com/ddcat-ai/open-ai-canvas
- [3] [oss] YunaiV/ruoyi-vue-pro，MIT，commit `5fdb85d`。`yudao-framework/yudao-spring-boot-starter-protection/src/main/java/cn/iocoder/yudao/framework/idempotent/core/aop/IdempotentAspect.java`、`yudao-framework/yudao-spring-boot-starter-biz-tenant/src/main/java/cn/iocoder/yudao/framework/tenant/core/aop/TenantIgnoreAspect.java`。https://github.com/YunaiV/ruoyi-vue-pro
- [4] [oss] openmrs/openmrs-core，MPL-2.0，commit `9119330`。`api/src/main/java/org/openmrs/aop/OpenmrsServiceEventAdvice.java`。https://github.com/openmrs/openmrs-core
- [5] [doc] Spring Framework Reference，Core Technologies 的 AOP Proxies 一页：自调用绕过 advice 及三条对策；CGLIB 不能代理 final 类，final 方法和 private 方法不能被 advice。https://docs.spring.io/spring-framework/reference/core/aop/proxying.html
- [6] [oss] immich-app/immich，AGPL-3.0，commit `a703878`。`server/src/middleware/logging.interceptor.ts`。https://github.com/immich-app/immich
- [7] [oss] chatwoot/chatwoot，MIT（`enterprise/` 目录另有授权），commit `c9204f1`。`app/controllers/application_controller.rb`、`app/controllers/concerns/request_exception_handler.rb`、`app/controllers/concerns/switch_locale.rb`。https://github.com/chatwoot/chatwoot
- [8] [oss] redisson/redisson，Apache-2.0，commit `a7024c9`。`redisson/src/main/java/org/redisson/remote/SyncRemoteProxy.java`。https://github.com/redisson/redisson
- [9] [oss] killbill/killbill，Apache-2.0，commit `66ad031`。`util/src/main/java/org/killbill/billing/util/entity/dao/EntitySqlDaoWrapperFactory.java`、`util/src/main/java/org/killbill/billing/util/entity/dao/EntitySqlDaoWrapperInvocationHandler.java`。https://github.com/killbill/killbill
- [10] [oss] heroiclabs/nakama，Apache-2.0，commit `0425901`。`server/runtime_go.go`。https://github.com/heroiclabs/nakama
- [11] [oss] jeequan/jeepay，LGPL-3.0，commit `e1ac908`。`jeepay-manager/src/main/java/com/jeequan/jeepay/mgr/aop/MethodLogAop.java`。https://github.com/jeequan/jeepay
- [12] [oss] zulip/zulip，Apache-2.0，commit `a33a3a5`。`zerver/decorator.py`、`zerver/tests/test_decorators.py`。https://github.com/zulip/zulip
- [13] [oss] langgenius/dify，Apache-2.0 修改版（附加条件，见仓库 LICENSE），commit `c352bd2`。`api/libs/login.py`、`api/controllers/console/wraps.py`。https://github.com/langgenius/dify
- [14] [oss] saleor/saleor，BSD-3-Clause，commit `f2f4d44`。`saleor/graphql/core/tracing.py`。https://github.com/saleor/saleor
- [15] [doc] Spring Framework Reference，Declaring Advice 一页的 Advice Ordering 一节：不同切面之间不指定顺序则执行顺序不确定，用 `Ordered` 或 `@Order` 指定，数值小的优先级高。https://docs.spring.io/spring-framework/reference/core/aop/ataspectj/advice.html
- [16] [doc] Spring Framework Reference，Declaring a Pointcut 一页：各切点指示符的含义，`execution` 是首要的，表达式可用 `&&`、`||`、`!` 组合并按名字引用。https://docs.spring.io/spring-framework/reference/core/aop/ataspectj/pointcuts.html

## 延伸阅读

- 《设计模式：可复用面向对象软件的基础》（GoF）—— Decorator、Proxy 两章
- 《Effective Java》（Joshua Bloch）—— 「优先用组合而不是继承」一条里对装饰者的说明
- Spring Framework Reference，Core Technologies：AOP Proxies、Declaring a Pointcut、Declaring Advice 三页
- NestJS 文档的 Interceptors 一页；Go 标准库 `net/http` 里 `RoundTripper` 的接口说明
