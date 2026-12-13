# 管道与中间件：链是容易的部分，生产可用靠四个语义定死——顺序来源、短路出口、异常归属、上下文写权

> 解决什么问题：把认证、日志、恢复这类横切步骤按顺序串成一条链，每个步骤可以在业务前处理、调用下一个、业务后处理，或提前结束。
> 何时读：给一组路由加横切能力；评审 AI 生成的中间件、过滤器、守卫代码；排查「守卫没拦住」「SSE 被缓冲」「异常被吞」。
> 核对时的版本：spring-cloud-gateway `50e1fc2`、immich `a703878`、shlink `80599b8`、saleor `f2f4d44`、matomo `0a36ed9`、redmine `59a66ef`、Ghost `9502144`、open-ai-canvas `037b5833`；框架语义对照 NestJS 与 Gin 的官方文档。
> 状态：定稿

## 1. 先判断：用不用，用哪种

**信号**：同一段横切（日志、恢复、认证、限流）已经在第三个入口复制粘贴；或者一个入口要按配置增删前置检查、按路由换横切组合。

**最土写法**：每个 handler 开头手动调公共函数。疼点有三处：横切加一层要改全部入口；哪个入口忘了调，只有线上知道；前处理和后处理不对称，收尾没有机制兜底。

| 变体 | 什么时候选 | 弱点 |
| --- | --- | --- |
| HTTP 中间件链：Gin 的 Use、Django 的 MIDDLEWARE 清单、Express 的 use 栈、PSR-15 管道、Nest 的 Guard/Interceptor/Pipe/Filter 四类部件 | 每个请求都要过的横切：日志、恢复、认证、限流 | 顺序由登记处决定，错序到运行时才暴露；部件之间只能靠请求对象传上下文 |
| 网关过滤器链：全局 filter 与路由级 filter 合并成一条链再排序（spring-cloud-gateway） | 每条路由要不同的横切组合，同一部件到处复用 | order 是全局数值空间，全局件和路由件互相穿插，新增件要对一遍 order 表 |
| 数据过滤器链：对一份数据依次套用过滤器（matomo 的 DataTable） | 报表、图像这类一份数据套可复用变换，部分变换要可跳过 | 过滤器就地改数据、返回 void，顺序错了不报错，只改错数字 |
| 钩子链：多个监听器对同一个扩展点各自贡献一段输出（redmine 的 call_hook） | 宿主不关心有几个第三方、各贡献什么 | 没有优先级、没有失败隔离；登记顺序即执行顺序（`lib/redmine/hook/listener.rb:23-31`）[6]，一个监听器抛异常炸整条链 |

职责链和中间件的分界：中间件链是「每个请求都过，按登记顺序依次套用」；职责链是「每个处理者自己决定接还是放行」，shlink 的 404 链是后者（`config/autoload/middleware-pipeline.global.php:69-81`）。

判断：横切复用到第三个入口、或步骤来自你管不到的模块，才值得建链；入口固定两三个时直接函数调用。链的形状只在组合根定型——main 函数（`backend/cmd/server/main.go:130-138`）、配置清单（`config/autoload/middleware-pipeline.global.php:17-83`）、容器装配（`spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/handler/FilteringWebHandler.java:65-68`）——运行期只随配置事件重建（`spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/handler/FilteringWebHandler.java:92-96`），不逐请求寻址。

边界：用 Go 的 channel 把多个阶段串起来的数据流管道（fan-out/fan-in、显式关闭与取消）是进程内并发问题，归「进程内并发」卡片；本卡只讲同一进程里调用链形态的管道与中间件。

## 2. AI 最常写错的

| 错写 | 改成 | 为什么 |
| --- | --- | --- |
| 把 providers 数组顺序当执行顺序 | 数组只决定同类型部件的先后；跨类型的先后由框架定，查文档，不猜 | NestJS 固定按中间件、守卫、拦截器、管道、控制器、异常过滤器的顺序执行 [9]。immich 的 apiMiddleware 把 FileUploadInterceptor 排在 AuthGuard 前（`server/src/app.module.ts:53-60`），执行时守卫仍先跑，interceptor 才读得到 guard 写进 request 的 user（`server/src/utils/asset.util.ts:199-206`）[3] |
| 写完失败响应就 return，以为链结束了 | 写完响应还要调框架的短路调用：Gin 是 c.Abort()，它只挡住后面的 handler，不中断当前这个 [10]；PSR-15 是不调 handle | 各框架语义不同：gateway 里不调 chain.filter 是链在索引尽头静默完结，无错误无日志（`spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/handler/FilteringWebHandler.java:150-157`）[1]；shlink 认证失败走抛异常交给错误层（`module/Rest/src/Middleware/AuthenticationMiddleware.php:49-51`）[2] |
| 全局挂 body 解析，每个请求都读体 | 无体方法跳过、已解析跳过，解析器只登记在需要它的阶段 | shlink 的 BodyParserMiddleware 先查已解析状态再查方法（`module/Rest/src/Middleware/BodyParserMiddleware.php:24-37`），只登记在 /rest 阶段（`config/autoload/middleware-pipeline.global.php:48-55`）[2]；全局读体会把上传和 SSE 缓冲进内存 |
| 在前置阶段读后面的件才写的数据 | 依赖后置状态的逻辑挂到 chain.filter 的后置段 | gateway 的写响应件注释明说前置阶段什么都不做：连接属性要等最深 routing 件跑完才有（`spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/filter/NettyWriteResponseFilter.java:84-90`）[1] |
| 错误处理件挂在业务中间 | 错误件要包住全部业务，再拆「记录」和「渲染」两层 | ghost 的两个错误件注册在子应用挂载之后（`ghost/core/server/web/api/app.js:21-26`）[7]；immich 的 interceptor 只记日志和包 500，渲染统一在 filter（`server/src/middleware/error.interceptor.ts:24-35`）[3] |
| 共享可变 map 传上下文，各处随手写 | 写权集中：不可变 attribute 或类型化 getter | shlink 用 withAttribute 返回新 request（`module/Rest/src/Middleware/AuthenticationMiddleware.php:53`），下游经静态 getter 读（`:56-59`）[2]；open-ai-canvas 用 c.Set 加类型断言 getter（`backend/internal/handler/request-context.go:38-45`）[5] |
| 请求 ID 从客户端 header 直接采信 | 服务端生成；客户端提供的 ID 收窄字符集另起名字 | open-ai-canvas 的 requestId 服务端生成不可覆盖，traceId 只收有限字符集，注释写明是防止任意 header 进日志（`backend/internal/handler/request-context.go:19-34`）[5] |
| 每加一个路由就往守卫里加一个 if | 默认拒绝加显式登记豁免 | open-ai-canvas 只读守卫默认拦所有非 GET 写，注释写明「确需放行时在此登记」（`backend/internal/handler/storage_guard.go:12-13`）[5] |
| 认证、授权、校验揉进一个中间件 | 分部件各管一段，认证失败的响应语义单独定 | immich 四类部件各一段（`server/src/app.module.ts:53-60`）[3]；open-ai-canvas 的功能守卫先登录后开关，注释写明避免改未登录请求的认证语义（`backend/internal/handler/feature_availability.go:75-90`）[5] |
| 日志件把 SSE、长连接记成慢请求 | 流式响应排除出慢请求统计 | open-ai-canvas 的 accessLevel 对流式跳过慢阈值，注释写明「耗时不代表慢」（`backend/internal/logging/http.go:71,94-97`）[5] |
| 钩子链当它有失败隔离 | 写监听器时知道抛异常会让整条链失败 | redmine 的 call_hook 循环没有 rescue（`lib/redmine/hook.rb:62-69`）[6] |
| 数据过滤器顺序随意排 | 删数据的先跑，只摆样子的排队到渲染前 | matomo 的可视化组件把 filter 分 priority 和 presentation 两批（`core/Plugin/Visualization.php:554-557,575-578`）[4] |
| 依赖路由信息的守卫挂全局最外层 | 守卫排到路由匹配之后，靠路由结果决定豁免 | shlink 的认证件读路由结果豁免免认证路由（`module/Rest/src/Middleware/AuthenticationMiddleware.php:36-45`）[2]；open-ai-canvas 的组级守卫靠 Gin「只对之后注册的路由生效」的规则定位（`backend/internal/handler/api.go:13-14`）[5] |

## 3. 落地时必须回答的问题

| 问题 | 真实项目怎么选 | 取舍 |
| --- | --- | --- |
| 顺序从哪来 | gateway 每个件自报 order，全局与路由级合并成一张表统一排序（`spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/handler/FilteringWebHandler.java:74-89,119-125`）[1]；shlink 按相位命名阶段，阶段内按清单顺序（`config/autoload/middleware-pipeline.global.php:17-83`）[2]；matomo 不排线性序，按删行、展示分两批（`core/Plugin/Visualization.php:554-557,575-578`）[4] | 显式数值能表达「插在谁前面」，但 order 是共享空间，加件要对表；登记顺序好懂，错序只能靠测试兜 |
| 谁能提前结束，结束后还剩什么 | gateway 不调 chain.filter 就静默完结，链尾返回空（`spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/handler/FilteringWebHandler.java:150-157`）[1]；shlink 不调 handle 直接返回响应，失败抛异常交给错误层（`module/Rest/src/Middleware/AuthenticationMiddleware.php:44,49-51`）[2]；Gin 写完响应再 c.Abort()（`backend/internal/handler/storage_guard.go:88-91`）[5] | 框架不会替你校验「短路前是否已写响应」，每种短路语义都要有整链测试盯着 |
| 异常在哪层转成响应 | ghost 的错误件注册在业务件之后（`ghost/core/server/web/api/app.js:21-26`）[7]；immich 拆两层：interceptor 对 HttpException 原样放行、未知错误记日志后包成 500（`server/src/middleware/error.interceptor.ts:24-35`），filter 统一渲染并保留 HttpException 的状态和 body（`server/src/middleware/global-exception.filter.ts:39-58`）[3]；gateway 把响应超时在最深 routing 处转成 504（`spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/filter/NettyRoutingFilter.java:202-210`）[1] | 「哪些错误原样透传、哪些包掉」要写成一条规则放一处；记录和渲染分层后各改各的 |
| 上下文怎么传、谁可以写 | shlink 不可变 attribute 传 ApiKey，下游静态 getter 读（`module/Rest/src/Middleware/AuthenticationMiddleware.php:53,56-59`）[2]；open-ai-canvas 的 c.Set 配类型断言 getter，requestId 只由服务端生成（`backend/internal/handler/request-context.go:23-36,38-45`）[5]；saleor 内层往 request 写属性，外层中间件收尾读（`saleor/core/middleware.py:21-23`）[8] | 键集中命名、写权集中到登记处；能不可变就不可变，可变共享 map 是「谁改了它」事故的源头 |
| 流式响应和大请求体谁可以碰 | shlink 的 body 解析跳过无体方法和已解析请求，只登记在 /rest 阶段（`module/Rest/src/Middleware/BodyParserMiddleware.php:24-37`）[2]；immich 的上传件给 multer 换自定义 storage，边收流边写盘边算哈希（`server/src/middleware/file-upload.interceptor.ts:54-68,127-143`）[3]；open-ai-canvas 的日志件对流式跳过慢请求阈值（`backend/internal/logging/http.go:71,94-97`）[5] | 部件一碰 body 就有缓冲还是流式的二选一；上传和 SSE 的路径要能整条绕开读体部件 |
| 认证、授权、校验、转换各属哪层 | immich 四类部件各管一段，路由不声明认证姿态直接抛错（`server/src/app.module.ts:53-60`、`server/src/middleware/auth.guard.ts:100-103`）[3]；shlink 认证排在路由阶段之后，按路由清单豁免（`module/Rest/src/Middleware/AuthenticationMiddleware.php:36-45`）[2]；saleor 把认证留在 GraphQL 层，Django MIDDLEWARE 只留 3 项（`saleor/settings.py:281-284`）[8] | 层放错的表现很具体：守卫依赖路由信息却挂全局最外层；关掉一个功能反而改了未登录请求的 401 语义 |
| 超时和收尾放在哪一环 | gateway 的响应超时挂在最深的 routing 件并转 504，收尾用最高优先级件配 doFinally 清理缓存请求体（`spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/filter/NettyRoutingFilter.java:202-210`、`spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/filter/RemoveCachedBodyFilter.java:27-34`）[1]；open-ai-canvas 的日志件把 c.Next() 包进计时，链跑完再读状态码和响应头（`backend/internal/logging/http.go:31-38,54-56`）[5] | 超时语义属于知道「这次调用边界」的那一环；收尾挂最外层才覆盖异常路径，散在各件里的 finally 总有漏网 |
| 例外和豁免登记在哪 | open-ai-canvas 两层豁免：整段前缀加精确路由，注释写明新增写接口默认受约束、放行要登记（`backend/internal/handler/storage_guard.go:12-52`）[5]；shlink 免认证路由清单是认证件构造器注入的配置，不是 if/else 写死（`module/Rest/src/Middleware/AuthenticationMiddleware.php:27-31`）[2] | 豁免是配置不是代码分支；默认拒绝加显式登记，新路由自动受管 |
| 链的形状怎么看 | gateway 在 debug 日志打出排序后的合并清单（`spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/handler/FilteringWebHandler.java:103-105`）[1]；open-ai-canvas 把 request_id 写进每条拒绝日志，测试断言日志与响应头一致（`backend/internal/handler/canvas_operations_test.go:198`）[5]；shlink 用阶段名和 path 让配置自身可读（`config/autoload/middleware-pipeline.global.php:18-32`）[2] | 链要能整体 dump：排序后的清单加每件的 order 值；没有这个，错序事故只能靠二分注释复现 |
| 怎么测 | gateway 用整链集成测试断言路由级合并链的缓存随路由刷新失效（`spring-cloud-gateway-server-webflux/src/test/java/org/springframework/cloud/gateway/handler/FilteringWebHandlerCacheEnabledIntegrationTests.java:54-93`）[1]；open-ai-canvas 级别决策用不起 HTTP 的单测（`backend/internal/logging/logging_test.go:50-91`），整链断言拒绝日志与 X-Request-ID 一致（`backend/internal/handler/canvas_operations_test.go:198`）[5]；redmine 对多监听器的顺序和聚合有专门用例（`test/unit/lib/redmine/hook_test.rb:96-100`）[6] | 部件单测不拉框架；顺序、短路、失败传播用整链集成测试断言，两头都要有 |

## 4. 真实项目的落地骨架

**spring-cloud-gateway**：`spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/handler/FilteringWebHandler.java:119-159`（commit `50e1fc2`）

```java
	protected List<GatewayFilter> getAllFilters(Route route) {
		List<GatewayFilter> gatewayFilters = route.getFilters();
		List<GatewayFilter> combined = new ArrayList<>(this.globalFilters);
		combined.addAll(gatewayFilters);
		AnnotationAwareOrderComparator.sort(combined);
		return combined;
	}
	// ...
			@Override
			public Mono<Void> filter(ServerWebExchange exchange) {
				return Mono.defer(() -> {
					if (this.index < filters.size()) {
						GatewayFilter filter = filters.get(this.index);
						DefaultGatewayFilterChain chain = new DefaultGatewayFilterChain(this, this.index + 1);
						return filter.filter(exchange, chain);
					}
					else {
						return Mono.empty(); // complete
					}
				});
			}
```

一句话：全局件与路由件不过两条管道，合并成一张表按 order 统一排序；链是索引递归，件不调 chain.filter 时链在索引尽头静默完结，没有错误也没有日志 [1]。

**open-ai-canvas**：`backend/internal/handler/storage_guard.go:77-95`（commit `037b5833`）

```go
func StorageReadOnlyGuard(svc *service.Service) gin.HandlerFunc {
	return func(c *gin.Context) {
		if storageReadOnlyExempt(c.Request.Method, c.FullPath()) {
			c.Next()
			return
		}
		user, err := currentUser(c, svc)
		if err != nil || user == nil {
			c.Next()
			return
		}
		if err := svc.RequireStorageWritable(user.ID); err != nil {
			failService(c, err)
			c.Abort()
			return
		}
		c.Next()
	}
}
```

一句话：守卫默认拒绝——非 GET 都算写、豁免要显式登记；短路时先写响应再 Abort；未登录放行，401 留给业务 handler [5]。

## 5. 真实项目怎么做

| 项目 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| spring-cloud-gateway | `spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/handler/FilteringWebHandler.java:74-89` | order 只从两处取：实现 Ordered 接口，或类上的 @Order 注解 | 两个入口都收在装载一处；自己的件二选一并写进约定，别出现既无接口也无注解的件 [1] |
| spring-cloud-gateway | `spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/filter/RemoveCachedBodyFilter.java:27-34` | 收尾件用 chain.filter 加 doFinally 清理缓存的请求体，order 取最高 | 收尾写在最外层的 doFinally，链中途出错也清理；比散在各处的 finally 可靠 [1] |
| spring-cloud-gateway | `spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/filter/NettyWriteResponseFilter.java:55,84-90` | 写响应的件 order 为 -1，注释写明它的后置阶段依赖最深层 routing 先跑 | 前置和后置不是两个接口，是同一个件在链上的两个时刻；order 是全局空间，加件先对表 [1] |
| immich | `server/src/app.module.ts:53-60` | 全局部件按框架部件类型登记：APP_FILTER、APP_PIPE、两个 APP_INTERCEPTOR、APP_GUARD | 数组顺序只在同类型里生效；interceptor 读 guard 写的 request.user（`server/src/utils/asset.util.ts:199-206`），数组不能当执行顺序读 [3] |
| immich | `server/src/middleware/error.interceptor.ts:24-35` | HttpException 原样放行；未知错误在 interceptor 记日志并包成 500 | 记录和渲染分两层，错误口径只写在 interceptor 一处 [3] |
| immich | `server/src/middleware/file-upload.interceptor.ts:54-68,127-143` | 上传件给 multer 换自定义 storage：边收流边写盘、同步算哈希、空文件拒绝 | 大请求体在部件里流式穿过，不整块进内存；空流在这里拒绝而不是到业务层才发现 [3] |
| shlink | `config/autoload/middleware-pipeline.global.php:18-32` | 阶段按相位命名：error-handler、按 /rest 前缀隔离的 ProblemDetails | 阶段把全局顺序变成阶段内顺序；path 隔离让 REST 专用件不碰其他前缀 [2] |
| shlink | `module/Rest/src/Middleware/AuthenticationMiddleware.php:36-53` | 认证件读路由结果，豁免路由和 OPTIONS 放行；通过后把 ApiKey 挂进 request attribute | 依赖路由结果的件必须排在路由之后；豁免清单是构造器注入的配置，不是 if/else 写死 [2] |
| shlink | `config/autoload/routes.config.php:51-55` | 路由级件随路由定义登记：创建短链挂 3 个件，列表动作一个不挂 | 件跟路由走而不是全局开关；照搬前确认全局链已经把认证等公共段做完 [2] |
| saleor | `saleor/settings.py:281-291` | Django 的 MIDDLEWARE 只留 3 项，认证在 GraphQL 层做；运维开关件用 env 判断插到最前 | GraphQL 服务把 HTTP 层横切收窄到最小；临时全局件用前置插入，不改既有顺序 [8] |
| saleor | `saleor/core/middleware.py:18-41` | 闭包式中间件先调 get_response 再收尾：读内层写在 request 上的 refresh_token、写 cookie | 内层写 request 属性、外层收尾读，是 Django 的上下文协议；属性名冲突要自己防 [8] |
| matomo | `core/DataTable.php:531-565` | filter 按类名反射实例化（数据表是第一个构造参数）就地执行；已禁用名单直接跳过（`:546-548`） | 数据过滤器就地改表返回 void；先后顺序是调用方的责任，框架不排 [4] |
| matomo | `core/DataTable.php:636-642,663-668` | 展示类过滤器先 queueFilter 存名排队，渲染前 applyQueuedFilters 统一执行 | 排队让导出等别的视图能整批跳过展示类过滤；queue 只存名字和参数，执行时才实例化 [4] |
| redmine | `lib/redmine/hook.rb:44-46,62-69` | call_hook 按 hook 名选 respond_to? 的监听器（按 hook 记忆化），逐个调用收集返回值 | 钩子链没有优先级、没有隔离：登记顺序即执行顺序，监听器抛异常直接炸到调用方 [6] |
| redmine | `lib/redmine/hook/listener.rb:23-31` | Listener 子类定义即通过 inherited 钩子自动登记，且必须包含 Singleton | 隐式登记把「类加载顺序」变成执行顺序；Singleton 防多实例状态分叉 [6] |
| redmine | `lib/redmine/hook.rb:93-103` | 视图助手的 call_hook 把各监听器的返回值 join 成一个字符串交给模板 | 钩子链的输出协议定在宿主一处：每个监听器只贡献片段，不共享可变状态 [6] |
| Ghost | `ghost/core/server/web/api/app.js:15-26` | Express 栈：版本改写、limit cap、按前缀懒挂子应用，两个错误件最后注册 | 错误件排在业务之后注册；子应用按前缀懒挂载，父栈保持短 [7] |
| open-ai-canvas | `backend/internal/handler/storage_guard.go:12-52` | 豁免两层登记：整段前缀一批、精确路由一批，新写接口默认受约束 | 前缀豁免省登记但边界模糊，精确路由清晰但清单长；查找时精确路由先于前缀 [5] |
| open-ai-canvas | `backend/internal/logging/http.go:31-38` | AccessLog 把 c.Next() 包进计时，链走完再读状态码、响应头里的 X-Request-ID（`:54-56`） | 后置件读「链跑完后的世界」，不依赖挂载顺序；级别按方法加路由加状态分档，轮询请求压到 debug [5] |

## 6. 怎么验证

- **开闭实测**：新增一个横切数改动点。gateway 新 GlobalFilter 是一个 Bean，分发零改动 [1]；open-ai-canvas 新写接口默认被只读守卫覆盖，要豁免才登记一行（`backend/internal/handler/storage_guard.go:12-13`）[5]；redmine 新监听器是继承 Listener 一个类（`lib/redmine/hook/listener.rb:28-30`）[6]。改动点超出登记处，说明链没收口。
- **短路实测**：让守卫拦一个请求，断言三件事——响应码、后面的 handler 没执行（副作用计数）、日志里有这次拒绝。open-ai-canvas 的整链测试断言拒绝日志带 X-Request-ID 且与响应头一致（`backend/internal/handler/canvas_operations_test.go:198`）[5]。
- **顺序实测**：新件插进链，用已知请求断言它的影响位置。gateway 的集成测试把「建路由、刷新、再请求」走一遍，断言每路由合并链的缓存跟着失效重建（`spring-cloud-gateway-server-webflux/src/test/java/org/springframework/cloud/gateway/handler/FilteringWebHandlerCacheEnabledIntegrationTests.java:54-93`）[1]；redmine 的用例断言两个监听器按登记顺序聚合成数组（`test/unit/lib/redmine/hook_test.rb:96-100`）[6]。
- **部件单测**：纯决策逻辑不起 HTTP 直接测。open-ai-canvas 对访问日志的查询降级和慢请求阈值各有单测（`backend/internal/logging/logging_test.go:50-91`）[5]。
- **链形状可 dump**：排错序的第一步是拿到「现在到底排成了什么」。gateway 在 debug 级别输出排序后的合并清单（`spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/handler/FilteringWebHandler.java:103-105`）[1]；给自己的链留一个等价出口，比事后翻日志拼顺序可靠。
- **默认拒绝回归**：新增一个写接口，断言默认被守卫拦下、在清单登记豁免后放行。open-ai-canvas 的豁免清单带注释约定「确需放行时在此登记」（`backend/internal/handler/storage_guard.go:12-13`）[5]。
- **失败传播实测**：部件抛异常后断言响应码和日志，不靠「框架应该会兜」。immich 的非 HttpException 兜底在 interceptor 包 500、filter 渲染，两个入口分开测（`server/src/middleware/error.interceptor.ts:31-34`）[3]。

## 7. 什么时候不该这么做

- 固定顺序的核心业务步骤不要做成链。链适合「每个请求都要、可增可删」的横切；业务步骤之间的数据契约和事务边界要显式写。saleor 把 Django 的 MIDDLEWARE 压到 3 项，认证和权限留给 GraphQL 层（`saleor/settings.py:281-284`）[8]。
- 链的变更走配置和刷新事件，不在请求路径上动态增删件。gateway 的运行期重建只由路由刷新事件触发（`spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/handler/FilteringWebHandler.java:92-96`）；shlink 的路由清单在文件头注释写明顺序影响匹配、改错会路径冲突（`config/autoload/routes.config.php:27-34`）。判断：按请求内容临时拼链的地方，多半是把路由逻辑写散了。
- 全局件数量往两位数涨时先归并职责，不是继续登记。open-ai-canvas 的全局链只有 4 件（`backend/cmd/server/main.go:130-138`），业务语义的守卫按路由组挂（`backend/internal/handler/api.go:14,66-67`、`backend/internal/handler/plugin.go:71-72`）[5]；横切进全局链，业务规则进路由组。
- 步骤之间要传复杂状态、后一步依赖前一步的输出时，用显式参数的管道函数，不用请求对象属性当信箱。判断：钩子链的监听器要互相依赖或共享状态时别用钩子——redmine 的监听器各写各的 HTML 片段，宿主只做拼接（`lib/redmine/hook.rb:93-103`）[6]；有顺序依赖的贡献改成一等公民的显式调用。
- 只有一两个调用点时抽公共函数就好：链的代价（顺序、上下文、短路语义）在第三个入口出现前都是纯支出。「可能以后会有第二种处理」不是建链的理由。

## 面试追问

- NestJS 的 providers 数组顺序和执行顺序什么关系？→ 数组只决定同类型部件的先后，跨类型的先后由框架定 [9]；immich 的 interceptor 在数组里排在 guard 前，执行时仍在 guard 之后 [3]
- 提前结束链在不同框架分别怎么表达？→ PSR-15 不调 handle 直接返回响应；gateway 不调 chain.filter 是链静默完结，链尾返回空 Mono；Gin 写完响应还要 c.Abort() [1][2][5]
- 错误处理件放最里面还是最外面？→ 必须包住业务：ghost 的错误件最后注册，shlink 与日志件同段登记在前，immich 拆成 interceptor 记录加 filter 渲染两层；共同点是业务抛出的错误必达一个统一出口 [3][7]

## 来源

- [1] [oss] spring-cloud/spring-cloud-gateway，Apache-2.0，commit `50e1fc2`。`spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/handler/FilteringWebHandler.java`、`spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/filter/GlobalFilter.java`、`spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/filter/NettyRoutingFilter.java`、`spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/filter/NettyWriteResponseFilter.java`、`spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/filter/RemoveCachedBodyFilter.java`、`spring-cloud-gateway-server-webflux/src/test/java/org/springframework/cloud/gateway/handler/FilteringWebHandlerCacheEnabledIntegrationTests.java`。https://github.com/spring-cloud/spring-cloud-gateway
- [2] [oss] shlinkio/shlink，MIT，commit `80599b8`。`config/autoload/middleware-pipeline.global.php`、`config/autoload/routes.config.php`、`module/Rest/src/Middleware/AuthenticationMiddleware.php`、`module/Rest/src/Middleware/BodyParserMiddleware.php`。https://github.com/shlinkio/shlink
- [3] [oss] immich-app/immich，AGPL-3.0，commit `a703878`。`server/src/app.module.ts`、`server/src/middleware/auth.guard.ts`、`server/src/middleware/error.interceptor.ts`、`server/src/middleware/global-exception.filter.ts`、`server/src/middleware/file-upload.interceptor.ts`、`server/src/utils/asset.util.ts`。https://github.com/immich-app/immich
- [4] [oss] matomo-org/matomo，GPL-3.0，commit `0a36ed9`。`core/DataTable.php`、`core/Plugin/Visualization.php`。https://github.com/matomo-org/matomo
- [5] [oss] ddcat-ai/open-ai-canvas，MIT，commit `037b5833`。`backend/cmd/server/main.go`、`backend/internal/handler/api.go`、`backend/internal/handler/storage_guard.go`、`backend/internal/handler/feature_availability.go`、`backend/internal/handler/request-context.go`、`backend/internal/handler/plugin.go`、`backend/internal/handler/canvas_operations_test.go`、`backend/internal/logging/http.go`、`backend/internal/logging/logging_test.go`。https://github.com/ddcat-ai/open-ai-canvas
- [6] [oss] redmine/redmine，GPL-2.0-or-later，commit `59a66ef`。`lib/redmine/hook.rb`、`lib/redmine/hook/listener.rb`、`test/unit/lib/redmine/hook_test.rb`。https://github.com/redmine/redmine
- [7] [oss] TryGhost/Ghost，MIT，commit `9502144`。`ghost/core/server/web/api/app.js`。https://github.com/TryGhost/Ghost
- [8] [oss] saleor/saleor，BSD-3-Clause，commit `f2f4d44`。`saleor/settings.py`、`saleor/core/middleware.py`。https://github.com/saleor/saleor
- [9] [doc] NestJS Documentation，Request lifecycle：中间件、守卫、拦截器、管道、控制器、异常过滤器的执行顺序，守卫按登记顺序执行。https://docs.nestjs.com/faq/request-lifecycle
- [10] [doc] Gin API 文档，`Context.Abort`：阻止后续 handler 被调用，不中断当前 handler。https://pkg.go.dev/github.com/gin-gonic/gin#Context.Abort

## 延伸阅读

- PSR-15（HTTP Server Request Handlers）：PHP 中间件的标准接口，shlink 的部件都实现它
- GoF《设计模式》职责链一节：本卡四个变体都是它在 HTTP、数据、钩子三个场景的具体化
- GoF《设计模式》装饰器一章：中间件链与装饰器同构，对照读可以看清前后处理怎么挂
- justinas/alice（Go）：中间件链的极简实现，可对照读
