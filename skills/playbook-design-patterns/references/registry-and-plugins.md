# 注册表与扩展点：先定冲突、缺键、失败、重建四个语义，登记表本身只是查表

> 解决什么问题：按一个键（渠道码、存储类型、插件 ID）分发到多个实现，新增实现只加一个类或一个文件，不改分发代码。
> 何时读：要接第二个实现；每个租户要一份带自己凭据的客户端实例；实现要交给第三方开发安装；评审 AI 生成的工厂和注册表代码。
> 核对时的版本：ruoyi-vue-pro `5fdb85d`、spring-cloud-gateway `50e1fc2`、InvenTree `09fc2a3`、saleor `f2f4d44`、open-ai-canvas `037b5833`、redmine `59a66ef`。全部对照快照源码，未引官方文档。
> 状态：定稿

## 1. 先判断：用不用，用哪种

**信号**：分发处的 if/else 或 switch 每加一个实现都要改；同一接口要按配置出多个实例；实现来自不同模块、不同部署单元甚至第三方。

**最土写法**：`switch (code) { case ...: return new XxxClient(...) }`。疼点用 ruoyi-vue-pro 自己对照：同为「按渠道出客户端」，支付 14 个渠道用 Map 登记 [1]，加渠道是构造器里一行 put（`PayClientFactoryImpl.java:45-61`）；短信 5 个渠道还是 switch [1]，加渠道要改工厂类再整包发布（`SmsClientFactoryImpl.java:78-87`）。阈值不是实现个数，是「新增实现会不会来自你不一起发布的代码」。

| 变体 | 什么时候选 | 弱点 |
| --- | --- | --- |
| 手写注册表：Map 存实现类或实例，按键取 | 键是项目自己的枚举，实现在同一制品里 | 登记集中在一处，漏登记到运行时才暴露；冲突语义靠作者自觉 |
| 工厂注册表：登记类，按配置创建并缓存实例 | 实例持有连接、凭据、每租户配置 | 缓存键选错会串别人的凭据；配置变更要回答 refresh 还是重建 |
| 发现式登记：Spring 注入同接口全部 Bean、入口文件、配置清单、ServiceLoader | 实现在同进程，由模块作者或框架使用者提供 | 键常由命名约定推导，改名即换键；重复键多数框架只警告或静默覆盖 |
| 插件系统：第三方或独立仓库，带安装、激活、卸载生命周期 | 实现独立安装升级，发布节奏与主程序解耦 | 失败隔离、热更新、跨进程一致、安装竞态都要自己做，复杂度陡增 |

判断：实现会增长、或来自你管不到的代码路径，才值得建注册表；同模块、列表稳定时 switch 就是工业级答案。

## 2. AI 最常写错的

| 错写 | 改成 | 为什么 |
| --- | --- | --- |
| 分发收口到注册表了，登记处还写 if/else 造实现 | 登记与取用共用同一套键 | 两套键空间迟早漂移；ruoyi 支付工厂登记和创建都走 `PayChannelEnum` 一个键源 [1] |
| 发现重复键默默覆盖 | 明确二选一：拒绝（open-ai-canvas `protocol/registry.go:100-102`）或警告后覆盖（spring-cloud-gateway `RouteDefinitionRouteLocator.java:84-88`） | 默认覆盖是静默丢实现；默认抛异常会让两个第三方插件互踩时整批加载失败 |
| 按「渠道类型」缓存实例 | 类型键只存类，实例键用配置标识；ruoyi 用枚举选类、`channelId` 缓存实例两张表 [1] | 同类型出现第二份凭据（多商户）时，类型键实例把 A 的密钥发给 B |
| 配置改了只换配置对象 | 存活实例走 `refresh(config)`，新实例才 `init()`（ruoyi `PayClientFactoryImpl.java:77-84`） | 已连接的客户端不会因为配置对象换了实例就重连 |
| 未登记的键返回 null 继续走 | 按调用方定口径：配置入口抛错，查询路径返回缺失值加日志 | ruoyi 漏键只 log.error 返回 null，把 NPE 留给调用方 [1]；gateway 直接 `IllegalArgumentException`（`RouteDefinitionRouteLocator.java:212-216`） |
| 发现式登记靠类名推键，重构随手改名 | 改名前查键的推导规则；gateway 的键是类名去掉 `RoutePredicateFactory` 后缀（`support/NameUtils.java:47-49`） | 配置里的键是字符串，改名后路由静默失效，报错只在「找不到工厂」那一步 |
| 一个插件构造抛异常，整批加载中断 | 单个失败重试后记录并跳过（InvenTree `plugin/_internal/registry.py:1059-1083`） | 第三方实现质量不可控，隔离是注册表的责任，不是插件作者的责任 |
| 懒加载注册表不加锁 | 非阻塞锁，等待方登记「稍后重载一次」（InvenTree `plugin/_internal/registry.py:535-548`） | 两个请求同时触发首载、或加载中被改状态，调用方拿到半个注册表 |
| 工厂「查缓存没有就建」不加同步 | 确认并发首调重复 init 无害，或加锁；ruoyi 的查缓存再放回是 check-then-put 无锁 [1] | 并发下两个线程对同一渠道都 `init()`，后写入的实例覆盖先写入的 |
| 跨进程对账的哈希按遍历顺序算 | 先按 slug 排序再算（InvenTree `plugin/_internal/registry.py:1289`） | 各进程发现顺序不同，哈希永远不相等，互相触发对方重载 |
| 键改名后旧键直接删，或登记时键不 trim、允许空 | 旧键留别名兜底（open-ai-canvas `protocol/registry.go:135-149` 的 `LegacyAliases`）；新键 trim、空 ID 拒绝（`protocol/registry.go:93-97`） | 已分发的配置和引用不会跟着你的重构改名；带空格的键查找永远对不上 |

## 3. 落地时必须回答的问题

| 问题 | 真实项目怎么选 | 取舍 |
| --- | --- | --- |
| 重复键怎么发现 | spring-cloud-gateway 启动期警告并覆盖（`RouteDefinitionRouteLocator.java:84-88`）[2]；open-ai-canvas `Register` 返回错误、内置表直接 panic [5]（`protocol/registry.go:100-102`、`protocol/builtin.go:80-87`）；redmine 静默 last-wins，只有设置面板冲突才警告 [6]（`plugin.rb:126-135,138`） | 内置实现 fail-fast；第三方共存表给明确的覆盖语义加可观测 |
| 登记时机：启动期还是运行期 | ruoyi 类登记在构造器、实例按配置懒建 [1]（`PayClientFactoryImpl.java:43-62,75-86`）；saleor 启动只存点路径清单，首次用到渠道才 import 并建实例 [4]（`manager.py:131-146,151-198`）；InvenTree 启动全量收集，运行期按库里的 registry hash 决定重载 [3]（`plugin/_internal/registry.py:192,1309-1344`） | 启动期早失败；懒加载把开销挪到首请求，要接受首请求慢 |
| 实例缓存与配置变更后的重建 | ruoyi 有实例 refresh、没有才 init+put [1]（`PayClientFactoryImpl.java:77-84`），短信工厂同构（`SmsClientFactoryImpl.java:62-72`）；saleor 建实例时用 DB 配置盖默认值，按渠道缓存 [4]（`manager.py:104-129,197-198`）；InvenTree 开关变更触发整表重载 [3]（`plugin/_internal/registry.py:366-376`） | 轻配置 refresh、重凭据重建；整表重载简单但贵，配 hash 防误触发 |
| 未登记的键怎么处理 | gateway 抛 `IllegalArgumentException`，路由级错误可用开关降级为跳过 [2]（`RouteDefinitionRouteLocator.java:110-129,143-147`，默认值在 `GatewayProperties.java:69`）；InvenTree 查询路径 warning 加 None、后台任务路径抛 AttributeError [3]（`plugin/_internal/registry.py:218-220,392-396`）；redmine 抛 `PluginNotFound` [6]（`plugin.rb:148-150`） | 同一注册表两种口径并存是常态，按调用方定，不按注册表定 |
| 单个实现初始化失败怎么隔离 | InvenTree 重试后记录进错误表并继续加载后面的插件 [3]（`plugin/_internal/registry.py:1059-1083`），坏插件夹具回归（`plugin/test_plugin.py:424-466`）；gateway 默认整批失败，开关关掉后 onErrorContinue 跳过坏路由 [2]（`RouteDefinitionRouteLocator.java:110-129`） | 插件生态选隔离；用户自己写的配置选 fail-fast 让错误立刻暴露 |
| 激活顺序与依赖 | InvenTree mixin 按固定清单激活、停用反序，依赖插件集的 registry 用计数感知上游变化 [3]（`plugin/_internal/registry.py:90,1121-1141`）；gateway filter 按 order 排序成链 [2]（`RouteDefinitionRouteLocator.java:195`） | 有依赖就显式定序（固定清单或 order 值），不靠登记顺序隐式表达 |
| 版本兼容 | open-ai-canvas 旧键走别名，锁定发行包不可用给专门错误 [5]（`protocol/registry.go:65-76,135-149`）；InvenTree 插件声明 MIN/MAX_VERSION，不满足就停用并记错 [3]（`plugin/_internal/registry.py:1021-1035`）；redmine 注册时校验宿主版本，不满足抛 `PluginRequirementError` [6]（`plugin.rb:225-243`） | 键改名留别名；版本门禁在登记期做，失败是停用加可见错误，不带病运行 |
| 可观测 | gateway 每个登记的工厂打 info、覆盖打 warn [2]（`RouteDefinitionRouteLocator.java:85-91`）；InvenTree 把清单加开关加版本算 hash 发布到库，多进程复现不了就报错并附双方清单 [3]（`plugin/_internal/registry.py:1270-1307,1389-1450`） | 散装日志不够排查跨进程漂移，注册表要能整体 dump 排序后的键清单 |
| 怎么测 | gateway 往配置塞坏路由断言降级 [2]（`RouteDefinitionRouteLocatorTests.java:186-210`）；open-ai-canvas 断言内置目录、旧别名与按 surface 过滤 [5]（`builtin_test.go:11-59`）；ruoyi 连上游的链路测试标 `@Disabled`，登记与连接分开验 [1]（`PayClientFactoryImplIntegrationTest.java:25-26`） | 分三层各测各的：键冲突、键查找、失败隔离；连真实上游是另一层，要凭据，可以整类停用 |

## 4. 真实项目的落地骨架

**spring-cloud-gateway**：`spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/route/RouteDefinitionRouteLocator.java:71-93`（commit `50e1fc2`）

```java
	public RouteDefinitionRouteLocator(RouteDefinitionLocator routeDefinitionLocator,
			List<RoutePredicateFactory> predicates, List<GatewayFilterFactory> gatewayFilterFactories,
			GatewayProperties gatewayProperties, ConfigurationService configurationService) {
		this.routeDefinitionLocator = routeDefinitionLocator;
		this.configurationService = configurationService;
		initFactories(predicates);
		gatewayFilterFactories.forEach(factory -> this.gatewayFilterFactories.put(factory.name(), factory));
		// ...
	}
	// ...
	private void initFactories(List<RoutePredicateFactory> predicates) {
		predicates.forEach(factory -> {
			String key = factory.name();
			if (this.predicates.containsKey(key)) {
				this.logger.warn("A RoutePredicateFactory named " + key + " already exists, class: "
						+ this.predicates.get(key) + ". It will be overwritten.");
			}
			this.predicates.put(key, factory);
			// ...
		});
	}
```

一句话：发现式登记的全部骨架——容器把同接口的实现全部注入，键由 `factory.name()` 从类名推导，重复键的语义在登记处写死为警告后覆盖 [2]。

**ruoyi-vue-pro**：`yudao-module-pay/src/main/java/cn/iocoder/yudao/module/pay/framework/pay/core/client/impl/PayClientFactoryImpl.java:75-96`（commit `5fdb85d`）

```java
    public <Config extends PayClientConfig> PayClient createOrUpdatePayClient(Long channelId, String channelCode,
                                                                              Config config) {
        AbstractPayClient<Config> client = (AbstractPayClient<Config>) clients.get(channelId);
        if (client == null) {
            client = this.createPayClient(channelId, channelCode, config);
            client.init();
            clients.put(client.getId(), client);
        } else {
            client.refresh(config);
        }
        return client;
    }
    // ...
        PayChannelEnum channelEnum = PayChannelEnum.getByCode(channelCode);
        Assert.notNull(channelEnum, String.format("支付渠道(%s) 为空", channelCode));
        Class<?> payClientClass = clientClass.get(channelEnum);
        Assert.notNull(payClientClass, String.format("支付渠道(%s) Class 为空", channelCode));
        return (AbstractPayClient<Config>) ReflectUtil.newInstance(payClientClass, channelId, config);
```

一句话：工厂注册表的双键结构——`channelCode` 只选类，`channelId` 缓存实例；配置变更走 `refresh` 不重建，未登记的键在创建入口断言失败 [1]。

**InvenTree**：`src/backend/InvenTree/plugin/_internal/registry.py:1059-1083`（commit `09fc2a3`）

```python
        for plg in self.plugin_modules:
            # Attempt to load each individual plugin
            attempts = settings.PLUGIN_RETRY
            # ...
            while attempts > 0:
                attempts -= 1
                # ...
                try:
                    self._init_plugin(plg, plugin_configs)
                    break
                except Exception as error:
                    # Handle the error, log it and try again
                    if attempts == 0:
                        # Record the error, but do not let it propagate - a single
                        # ...
                        handle_error(error, log_name='init_plugins', do_raise=False)
```

一句话：插件系统的失败隔离——单个插件初始化失败只记录不传播，后面排队的插件继续加载 [3]。

## 5. 真实项目怎么做

| 项目 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| ruoyi-vue-pro | `yudao-module-pay/src/main/java/cn/iocoder/yudao/module/pay/framework/pay/core/client/impl/PayClientFactoryImpl.java:36-41` | 两张表分工：枚举到实现类，channelId 到实例缓存 | 照搬前先定自己的实例键：按配置标识缓存，不按类型缓存 [1] |
| ruoyi-vue-pro | `yudao-module-system/src/main/java/cn/iocoder/yudao/module/system/framework/sms/core/client/impl/SmsClientFactoryImpl.java:39-49` | 构造器用假配置把每个渠道先建占位实例，按 code 查永不落空 | 「查到不等于可用」，真正初始化仍要等真实配置；渠道多时启动开销线性涨 [1] |
| ruoyi-vue-pro | `yudao-module-infra/src/main/java/cn/iocoder/yudao/module/infra/framework/file/core/enums/FileStorageEnum.java:31-38,61-63` | 键、配置类、实现类三元组直接挂在枚举常量上，线性查 | 最省代码的封闭集合写法；实现还会增长就不要用 [1] |
| spring-cloud-gateway | `spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/route/RouteDefinitionRouteLocator.java:71-93` | 构造器注入同接口 List 自动发现全部工厂，重复键警告后覆盖 | 新增工厂零分发改动；代价是键由类名推导（`support/NameUtils.java:47-49`），改名即换键；装配失败按 `GatewayProperties.java:69` 的开关选整批失败还是跳过 [2] |
| saleor | `saleor/plugins/manager.py:151-198` | 配置清单是点路径字符串，首次用到某渠道才 import 建实例，按渠道缓存 | 懒加载省启动但把 import 错误挪到首请求；DB 配置在 `_load_plugin` 盖默认值（`:104-129`）[4] |
| saleor | `saleor/plugins/manager.py:233-255` | 插件没实现某方法或返回 `NotImplemented` 时，管理器把 previous_value 继续传给下一个 | 插件链的「让位」协议进基类约定，不是每处调用各写一个 if [4] |
| InvenTree | `src/backend/InvenTree/plugin/_internal/registry.py:124-130` | active、inactive、full 三张表分开，外层方法过装饰器挡未就绪调用（`:51-79`） | 状态分开后「存在但不活跃」可表达；就绪门避免启动中收到业务调用 [3] |
| InvenTree | `src/backend/InvenTree/plugin/_internal/registry.py:1270-1307` | 清单按 slug 排序算 hash 发布到库，各进程对账，复现不了报错并停止重载 | 多进程插件一致性的可行解；重载循环要有熔断（`plugin/_internal/registry.py:1389-1450`）[3] |
| open-ai-canvas | `backend/internal/protocol/registry.go:88-105` | 登记 trim 键、要求 ID 和版本非空，重复登记返回错误 | 注册表语义越严安装期问题越少；适合内置表，第三方互踩要配发行包隔离（`protocol/registry.go:26-46`）；键迁移的兼容层放注册表（`protocol/registry.go:135-149`），不放每个调用点 [5] |
| redmine | `lib/redmine/plugin.rb:93-138` | 每个插件在 `init.rb` 里调 `register :id do ... end` 声明自己，加载器扫目录逐个执行（`plugin_loader.rb:56-61`） | DSL 登记对插件作者最友好；重复 ID 静默 last-wins，需要运维纪律兜底 [6] |

## 6. 怎么验证

- **开闭实测**：新增一个实现，数改动点。spring-cloud-gateway：一个类注册成 Bean，分发代码零改动 [2]；ruoyi 支付：一个类加构造器一行 put（`PayClientFactoryImpl.java:45-61`）[1]；ruoyi 短信：一个类加一个 case 加 import（`SmsClientFactoryImpl.java:78-87`）[1]；open-ai-canvas 内置表：一个适配器函数加 `NewRegistry` 参数一行（`protocol/builtin.go:74-90`）[5]。改动点不止登记处，就说明分发没真正收口。
- **重复键**：测试里把同一 ID 登记两次。open-ai-canvas 的 `NewRegistry` 返回错误（`protocol/registry.go:78-86`）[5]；gateway 只 warn，用日志断言守住这个语义 [2]。
- **失败隔离**：故意放一个写坏的实现。InvenTree 有现成夹具目录 `src/backend/InvenTree/plugin/broken/`（bad_actor、broken_file、broken_sample）和回归测试 `src/backend/InvenTree/plugin/test_plugin.py:424-466`：断言正好 3 条错误被记录、其余插件继续加载 [3]。
- **降级路径**：spring-cloud-gateway `RouteDefinitionRouteLocatorTests.java:186-210` 往配置塞坏路由，断言开关关掉时其余路由照常装配 [2]。
- **跨进程对账**：多进程部署下比较各进程加载清单。InvenTree 用排序 hash（`plugin/_internal/registry.py:1270-1307`），不一致报 INVE-E20 并附双方清单（`plugin/_internal/registry.py:1435-1450`）[3]；手工版做法是管理接口暴露排序后的键清单再 diff。
- **键查找与兼容**：旧键、带空格键、空键各打一遍查找断言。open-ai-canvas 断言旧别名能解析（`builtin_test.go:27-28`）[5]。

## 7. 什么时候不该这么做

- 实现稳定在两三个且同模块：switch 就是全部，别为它们建表。ruoyi-vue-pro 短信 5 个渠道至今是 switch（`SmsClientFactoryImpl.java:74-88`），同项目支付用 Map——依据是变更频率和实现来源，不是实现个数 [1]。
- 「多实现」其实是「同类的配置差异」：用配置表驱动一个类，不为每份配置造实现类。saleor 一个插件类配 DB 配置盖默认值（`manager.py:104-129`），没有按配置复制类 [4]。
- 实现都随主程序发布：不要引入插件系统。InvenTree 为第三方插件付出安装租约（`plugin/_internal/registry.py:897-910`）、重载熔断（`plugin/_internal/registry.py:1389-1424`）、跨进程 hash 对账的全部复杂度，前提只有一条——实现来自主程序之外。没有这个前提不要付这个钱。
- 键来自命名约定而配置可被用户编辑：把键改成显式登记，或把推导规则写进文档并加改名检查。gateway 的键由类名推导（`support/NameUtils.java:47-49`），类改名要同步改所有路由配置 [2]。
- 只是为了「以后可能扩展」：没有第二个真实实现之前，最土的分发写法就是全部。

## 面试追问

- 四种登记方式的冲突各在哪一步被发现？→ 手写靠评审；发现式在启动期：gateway 警告覆盖（`RouteDefinitionRouteLocator.java:84-88`），open-ai-canvas 注册报错加内置表 panic（`protocol/registry.go:100-102`、`protocol/builtin.go:80-87`）；插件系统在加载期校验，运行期靠 hash 对账兜底（InvenTree `plugin/_internal/registry.py:1389-1450`）
- 按类型缓存实例什么时候错？→ 同类型出现第二份凭据时；ruoyi 用 channelId 缓存实例、枚举只选类（`PayClientFactoryImpl.java:36-41,77-84`）
- 插件注册表多进程怎么保证一致？→ 清单加开关加版本算排序 hash 存库，各进程对账，复现不了就报错停止重载（InvenTree `plugin/_internal/registry.py:1270-1307,1389-1450`）

## 来源

- [1] [oss] YunaiV/ruoyi-vue-pro，MIT，commit `5fdb85d`。`yudao-module-pay/src/main/java/cn/iocoder/yudao/module/pay/framework/pay/core/client/impl/PayClientFactoryImpl.java`、`yudao-module-system/src/main/java/cn/iocoder/yudao/module/system/framework/sms/core/client/impl/SmsClientFactoryImpl.java`、`yudao-module-infra/src/main/java/cn/iocoder/yudao/module/infra/framework/file/core/enums/FileStorageEnum.java`、`yudao-module-pay/src/test/java/cn/iocoder/yudao/module/pay/framework/pay/core/client/impl/PayClientFactoryImplIntegrationTest.java`。https://github.com/YunaiV/ruoyi-vue-pro
- [2] [oss] spring-cloud/spring-cloud-gateway，Apache-2.0，commit `50e1fc2`。`spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/route/RouteDefinitionRouteLocator.java`、`spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/support/NameUtils.java`、`spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/config/GatewayProperties.java`、`spring-cloud-gateway-server-webflux/src/test/java/org/springframework/cloud/gateway/route/RouteDefinitionRouteLocatorTests.java`。https://github.com/spring-cloud/spring-cloud-gateway
- [3] [oss] inventree/InvenTree，MIT，commit `09fc2a3`。`src/backend/InvenTree/plugin/_internal/registry.py`、`src/backend/InvenTree/plugin/test_plugin.py`、`src/backend/InvenTree/plugin/broken/`（坏插件夹具目录）。https://github.com/inventree/InvenTree
- [4] [oss] saleor/saleor，BSD-3-Clause，commit `f2f4d44`。`saleor/plugins/manager.py`。https://github.com/saleor/saleor
- [5] [oss] ddcat-ai/open-ai-canvas，MIT，commit `037b5833`。`backend/internal/protocol/registry.go`、`backend/internal/protocol/builtin.go`、`backend/internal/protocol/builtin_test.go`。https://github.com/ddcat-ai/open-ai-canvas
- [6] [oss] redmine/redmine，GPL-2.0-or-later，commit `59a66ef`。`lib/redmine/plugin.rb`、`lib/redmine/plugin_loader.rb`。https://github.com/redmine/redmine

## 延伸阅读

- 书《设计模式：可复用面向对象软件的基础》（GoF），Singleton 与 Abstract Factory 两章里「用一个注册表存实例/类」的实现
- JDK 文档 `java.util.ServiceLoader`：JVM 内发现式登记的标准机制
