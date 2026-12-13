# 模板方法与钩子：骨架用可见性钉死，钩子靠契约和失败语义站住

> 解决什么问题：宿主把流程骨架或调用时机定死，只留出若干位置让别人填；钩子该有几个、契约怎么写、多模块的顺序与失败怎么定。
> 何时读：要写 AbstractXxx 基类或模块生命周期回调；给插件定启动停止顺序；评审 AI 生成的模板方法骨架。
> 核对时的版本：jetcache `1854aae`、openmrs-core `9119330`、spring-cloud-gateway `50e1fc2`、matomo `0a36ed9`、ruoyi-vue-pro `5fdb85d`、jeepay `e1ac908`、immich `a703878`、open-ai-canvas `037b5833`；NestJS 官方文档 Lifecycle Events 页（当前版）。
> 状态：定稿

## 1. 先判断：用不用，用哪种

出现这些信号才值得做：一整套横切逻辑（校验、计时、统计、发事件）必须发生在每个实现上，漏一处就是事故；多个模块有依赖的启动与收尾，顺序和失败语义需要宿主裁决；扩展点交给第三方，骨架不能指望实现者自觉。最土写法是每个实现各复制一份横切逻辑，模块各自 init 各自停。疼在三处：横切逻辑随实现数线性复制，改错误模型要同步 N 处；没有机制保证「统计一定被调用」，实现作者会忘；模块启停顺序随扫描和登记顺序漂移。

按键选哪个实现、分发点怎么失败，是 `strategy-and-dispatch.md` 的事，那张卡已用 ruoyi-vue-pro 的支付客户端讲过「入口 final、钩子 protected abstract」的骨架 [5]，本卡不重复摘。多个监听器对同一事件各自贡献一段，是 `events-and-observers.md` 和 `pipeline-and-middleware.md` 的事。本卡的钩子是宿主定死的调用时机，调用方通常只有一个实现。

| 变体 | 什么时候选 | 弱点 |
| --- | --- | --- |
| 模板方法基类（入口 final 包住 doXxx） | 每次调用都要过校验、计时这类横切逻辑，实现与骨架同仓发布 | 继承把流程焊死，骨架改动波及所有子类 |
| 框架扩展点基类（配置管道加少数抽象步骤） | 框架定契约，第三方或用户填实现 | 基类演进受兼容约束，新增钩子必须带默认实现 |
| 生命周期钩子（模块激活器、插件安装启停） | 多模块有依赖的启动与收尾，失败要隔离 | 顺序、失败隔离、停止级联都得宿主显式定 |
| 框架回调接口（NestJS 的 OnModuleInit 一类） | 语言没继承，或实现者只想接个别阶段 | 接口加方法会破坏既有实现类，要 default 方法或另设可选接口 |

判断：Go 这类没有继承的语言，惯用形态不是基类而是函数槽。open-ai-canvas 的协议适配器把 create、parseCreate、poll、parsePoll、cancel 声明成 struct 的函数字段，没填的槽在调用点判 nil 返回「不可用」[8]。

## 2. AI 最常写错的

| 错写 | 改成 | 为什么 |
| --- | --- | --- |
| 钩子声明成 public | protected abstract，入口 public final（jetcache 的 GET 与 do_GET [1]、ruoyi-vue-pro 的 init 与 doInit [5]） | public 钩子允许调用方绕过空值保护、统计和监控，直接踩子类步骤 |
| 默认实现只给空方法，不写契约 | 每个钩子注明调用时机、拿得到什么上下文、失败语义；matomo 连「install 失败会抛异常」都写进 docstring [4] | 空方法本身没有信息量，子类作者只能猜 |
| 用 null 或 nil 表达「不支持」，不写语义 | 在骨架调用点写明并兜底：jeepay 的 customPayOrderId 返回 null 注明「使用系统默认支付订单号」[6]；open-ai-canvas 判 nil 槽返回 unavailable [8] | 「没实现」和「结果为空」是两回事，调用方会把 null 当数据用 |
| 钩子抛异常没有定失败语义 | 按阶段定：openmrs 启动失败记错误、回滚该模块、其余继续；停止失败只警告不挡收尾 [2] | 启动期要快速暴露可恢复，停止期要保证收尾跑完 |
| 生命周期钩子里做慢 IO 不设防 | NestJS 逐模块 await 钩子，一个慢钩子拖住整个启动 [9]；openmrs 干脆把模块启动丢进新线程 [2] | 同步钩子阻塞的是宿主关键路径，先问这段耗时归谁 |
| 启动顺序靠扫描、注册顺序隐式表达 | 显式拓扑排序加环检测（openmrs 的 getModulesInStartupOrder）[2] | 隐式顺序随文件系统漂移，成环要在启动期报出来 |
| 名字带 Abstract 就当有模板方法 | 先分清共享管道和流程骨架：spring-cloud-gateway 的 AbstractGatewayFilterFactory 只是配置管道，真骨架在 AbstractChangeRequestUriGatewayFilterFactory 的 apply 里 [3] | 没有 final 入口包住钩子的「基类」没有模板语义，别往里加钩子 |
| 只有一个实现就先抽 doXxx | 等第二个真实变体出现再抽：ruoyi-vue-pro 的 AbstractSmsClient.init 是 final 却没有 doInit，因为没有变体 [5] | 钩子为变体服务，没有变体的钩子是死代码 |

## 3. 落地时必须回答的问题

| 问题 | 真实项目怎么选 | 取舍 |
| --- | --- | --- |
| 哪些该做成钩子，哪些留在骨架 | jetcache `jetcache-core/src/main/java/com/alicp/jetcache/AbstractCache.java:97-110`：骨架只做空值保护、计时、发事件三件事，每个公开操作配一个 do_*，共 7 个 [1] | 骨架必须是所有实现都要过的横切逻辑；钩子与公开操作一一对应就不乱 |
| 钩子粒度 | ruoyi-vue-pro `yudao-module-system/src/main/java/cn/iocoder/yudao/module/system/framework/sms/core/client/impl/AbstractSmsClient.java:28-30`：final init 里只有一行日志，没有钩子，同仓库支付客户端的 init 就有 doInit [5]；jeepay `jeepay-payment/src/main/java/com/jeequan/jeepay/pay/channel/AbstractPaymentService.java:35-57`：基类只放共享依赖和默认值钩子，不编排下单流程 [6] | 钩子跟着真实差异走，没有变体的步骤不开槽；流程在分发器手里 |
| 能不能不实现 | matomo `core/Plugin.php:266-295`：install、uninstall 给空默认，docstring 写明「需要建表才实现」「失败抛异常」[4]；openmrs-core `api/src/main/java/org/openmrs/module/ModuleActivator.java:66-77`：2.9.0 新增的两个钩子直接在接口里给 default 空实现 [2] | 空默认等于显式可选，契约写在注释里；openmrs 的老钩子仍全抽象，逼出 Adapter 基类（`BaseModuleActivator.java:19-33`）[2] |
| 「不参与」怎么表达 | spring-cloud-gateway `spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/filter/factory/AbstractChangeRequestUriGatewayFilterFactory.java:49-59`：钩子返回 Optional，empty 表示「不改 URI」，骨架照常放行 [3]；jeepay `jeepay-payment/src/main/java/com/jeequan/jeepay/pay/channel/AbstractPaymentService.java:41-44`：默认实现返回 null，注释写明 null 表示「使用系统默认支付订单号」[6] | 「不参与」不是失败：能用类型化表达就用，兜底返回 null 时语义必须写在调用点 |
| 可见性由什么保证 | jetcache 读写入口全部 public final（`AbstractCache.java:97,113,265`）、钩子 protected abstract（`AbstractCache.java:110,278`）[1]；matomo 的 getVersion 是 final public（`core/Plugin.php:322-326`）[4] | 都靠语言机制，不靠评审自觉；关键数据来源也用 final 钉死 |
| 多模块的启动顺序与依赖 | openmrs-core `api/src/main/java/org/openmrs/module/ModuleFactory.java:238-245,309-330`：按 requiredModules 建图拓扑排序，成环报错并通知管理员 [2]；NestJS：onModuleInit 按模块依赖序逐模块 await，关闭钩子按相反顺序跑 [9] | 顺序是依赖图的输出，不是注册顺序；框架替你排序，但每个钩子都在关键路径上 |
| 启动期一个钩子失败怎么办 | openmrs-core `ModuleFactory.java:264-271`：单模块失败记 startupError、通知管理员、其余继续；`:748-765` 失败模块回滚 stop [2]；matomo `core/Plugin/Manager.php:1431-1438`：install 抛异常包成 PluginException 往外抛，插件不会被标记为已安装（`core/Plugin/Manager.php:1503-1505`）[4] | 隔离到模块粒度，回滚要有现成路径；安装是激活的前置条件，失败就别往下走 |
| 停止期一个钩子失败怎么办 | openmrs `ModuleFactory.java:1025-1032,1119-1125` willStop 与 stopped 失败仅警告；matomo 卸载吞异常继续删维度（`core/Plugin/Manager.php:1652-1656`）[2][4] | 停止钩子不允许挡住收尾，残留靠幂等兜底 |
| 钩子里能不能做慢操作 | openmrs `ModuleFactory.java:591-592`：注释写明模块启动在新线程里以 Daemon 用户身份跑 [2]；NestJS 每个 onModuleInit 被 await，慢钩子拖住整个启动 [9] | 启动钩子天然慢（建表、迁移），宿主给线程隔离；异步钩子不解决慢，只改变谁等谁 |
| 宿主新增钩子，既有实现会不会坏 | openmrs-core `ModuleActivator.java:66-67`：default 空实现 [2]；jetcache `jetcache-core/src/main/java/com/alicp/jetcache/Cache.java:39-46`：接口加 default get() 包住 final GET()，实现类零改动 [1] | 接口加钩子的兼容成本由宿主承担；新 API 面放接口 default，骨架变化放基类 |
| 钩子的次数和顺序怎么测 | openmrs-core `api/src/test/java/org/openmrs/module/ModuleActivatorTest.java:25-62,79-99`：五个假激活器记录每个钩子的调用次数和时间戳，断言次数为一、按依赖序；停 module1 级联停 module2、module3 且 willStop 顺序钉死 [2] | 钩子次数和顺序用记录加时间戳断言，不靠 sleep；级联和顺序都要有专门用例 |
| 骨架流程怎么测 | jetcache `jetcache-test/src/main/java/com/alicp/jetcache/test/AbstractCacheTest.java:46-80`：骨架流程在抽象测试基类里测一遍，各后端子类只提供 cache 实例 [1] | 流程测试写一次，实现类不复制 |

## 4. 真实项目的落地骨架

三段都原样摘自快照，省略与决定无关的行。

**jetcache**：`jetcache-core/src/main/java/com/alicp/jetcache/AbstractCache.java:96-110`（commit `1854aae`）

```java
    @Override
    public final CacheGetResult<V> GET(K key) {
        long t = System.currentTimeMillis();
        CacheGetResult<V> result;
        if (key == null) {
            result = new CacheGetResult<V>(CacheResultCode.FAIL, CacheResult.MSG_ILLEGAL_ARGUMENT, null);
        } else {
            result = do_GET(key);
        }
        CacheGetEvent event = new CacheGetEvent(this, System.currentTimeMillis() - t, key, result);
        notify(result, event);
        return result;
    }

    protected abstract CacheGetResult<V> do_GET(K key);
```

一句话：模板方法基类的标准密度——入口 final 负责参数保护、计时和事件，后端实现只写 do_GET，想漏发监控都没有入口。

**openmrs-core**：`api/src/main/java/org/openmrs/module/ModuleFactory.java:238-272`（commit `9119330`）

```java
			try {
				modules = getModulesInStartupOrder(modules);
			} catch (CycleException ex) {
				// ...
				log.error(message, ex);
				notifySuperUsersAboutCyclicDependencies(ex);
				modules = (List<Module>) ex.getExtraData();
			}
			// ...
			for (Module mod : modules) {
				// ...
				// Skip module if required ones are not started
				if (!requiredModulesStarted(mod)) {
					String message = getFailedToStartModuleMessage(mod);
					log.error(message);
					mod.setStartupErrorMessage(message);
					notifySuperUsersAboutModuleFailure(mod);
					continue;
				}
				// ...
				try {
					log.debug("starting module: {}", mod.getModuleId());
					startModule(mod);
				} catch (Exception e) {
					log.error("Error while starting module: " + mod.getName(), e);
					mod.setStartupErrorMessage("Error while starting module", e);
					notifySuperUsersAboutModuleFailure(mod);
				}
			}
```

一句话：生命周期宿主循环的全部决定——顺序来自拓扑排序、成环报错降级、依赖没起就跳过、单模块失败不挡其它模块。

**immich**：`server/src/app.module.ts:99-119`（commit `a703878`）

```ts
  async onModuleInit() {
    this.telemetryRepository.setup({ repositories });

    this.queueService.setServices(services);

    // ...
    this.eventRepository.setup({ services });
    await this.eventRepository.emit('AppBootstrap');
  }

  async onModuleDestroy() {
    await this.eventRepository.emit('AppShutdown');
    await teardownTelemetry();
  }
```

一句话：框架回调接口落在基类骨架上——ApiModule 和 MicroservicesModule 继承 BaseModule 只填 provider 配置，启停接线只写一次。

## 5. 真实项目怎么做

| 项目 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| openmrs-core | `api/src/main/java/org/openmrs/module/BaseModuleActivator.java:19-33` | 六个回调全抽象的接口逼出 Adapter 基类，模块声明自己的 Activator 类 | 子类只覆盖关心的钩子；老代码用基类空默认，新钩子走接口 default [2] |
| openmrs-core | `api/src/main/java/org/openmrs/module/ModuleFactory.java:1025-1053` | 停某模块时级联停掉依赖它的模块：先给被停的模块发 willStop，再逐个递归停依赖者，递归返回后才拆自己 | 拆除顺序是依赖者先拆完、被依赖者最后，和启动相反；willStop 通知却是被依赖者先收到，测试钉住的是通知顺序 [2] |
| spring-cloud-gateway | `spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/filter/factory/AbstractChangeRequestUriGatewayFilterFactory.java:40-61` | apply() 骨架定死过滤器 order 和属性写入，子类钩子返回 Optional.empty 即「不改 URI」 | 顺序这种易错配置收进基类构造器（默认取 ROUTE_TO_URL_FILTER_ORDER + 1），子类想配错都难 [3] |
| ruoyi-vue-pro | `yudao-module-system/src/main/java/cn/iocoder/yudao/module/system/framework/sms/core/client/impl/AbstractSmsClient.java:28-41` | init、refresh 都是 final；refresh 用 equals 判断配置变了才重 init；没有业务钩子 | 骨架里没有差异的步骤不设钩子；配置比较走单一入口 [5] |
| matomo | `core/Plugin.php:277-315` | install、uninstall、activate、deactivate、postLoad 空默认加 docstring 契约 | 生命周期钩子每个插件只有一个实现，空默认合理；别照搬到多监听者场景 [4] |
| immich | `server/src/app.module.ts:86-119,156,228` | BaseModule 定 onModuleInit、onModuleDestroy 骨架（接线加发 AppBootstrap、AppShutdown 事件），ApiModule、MicroservicesModule 只填配置继承 | 框架回调接口加继承骨架混用：时机归 Nest，内容归 BaseModule，子模块只给 provider [7] |
| open-ai-canvas | `backend/internal/protocol/builtin.go:14-30` | Go 没有继承：五个钩子是 struct 函数槽，适配器方法判 nil 兜底 unavailable | 函数槽加 nil 兜底是继承方案的 Go 等价物；新增槽位不破坏既有实现 [8] |

## 6. 怎么验证

- **开闭实测**：新增一个实现，数改动点。jetcache 新后端是一个 AbstractCache 子类，只填 7 个 do_*（`AbstractCache.java:110-342`）[1]；openmrs 新模块是一个继承 BaseModuleActivator 的类，只覆盖关心的钩子（`BaseModuleActivator.java:19`）[2]。改动点超出「填钩子」，就说明骨架没收口。
- **钩子被调的顺序、次数和失败**：造几个假实现，记录调用序和时间戳。openmrs 五个假激活器各记 count 和时间，断言次数恰为一、willStart 按依赖序（`ModuleActivatorTest.java:25-62`）；让钩子抛异常，断言启动期该模块记错回滚、其余继续，停止期收尾照常、停 A 级联停 B 且顺序钉死（`ModuleFactory.java:264-271,1025-1032`、`ModuleActivatorTest.java:79-99`）[2]。
- **接口演化**：给接口加一个无 default 的新钩子再编译，所有实现类立即坏；加 default 后零改动（openmrs `ModuleActivator.java:66-77`）[2]。函数槽方案同验：加一个槽位，既有实现不填即为不可用（open-ai-canvas `protocol/builtin.go:14-30`）[8]。
- **骨架流程**：流程行为在抽象测试基类里测一次，实现类只提供实例——jetcache 的 `jetcache-test/src/main/java/com/alicp/jetcache/test/AbstractCacheTest.java:46-80` 是样板 [1]。

## 7. 什么时候不该这么做

- 只有一个实现且看不到第二个变体，或流程本身还没稳定：不设钩子。ruoyi-vue-pro 的 AbstractSmsClient 把 init 定成 final 却不设 doInit，骨架里没有差异的步骤就留空 [5]；继承把骨架焊死后改一步波及所有子类，先让流程在调用方长稳定再抽骨架。
- 多个监听者要对同一事件各自贡献：那是事件与观察者、管道与中间件；matomo 的通用扩展点是事件总线而不是子类方法（`core/Plugin/Manager.php:1517` 处 postEvent）[4]。
- 判断：钩子数量本身不是漏抽象的信号——jetcache 七个 do_* 钩子与公开操作一一对应，骨架照样可读 [1]；把一个操作切成多条 before、after 缝才是信号，读者要横跨基类和全部子类才敢改。缝超过一条操作一条时，把整段步骤并回一个钩子，或改用组合的小函数。
- 该不该抽象的判断框架在 `skills/playbook-ai-coding/references/rigor/design-principles.md`，本卡不重复。

## 面试追问

- 同一个钩子在启动期和停止期失败，为什么语义不同？→ 启动期隔离：openmrs 记 startupError、回滚该模块、其余继续 [2]；停止期只警告不挡收尾，保证其它模块的清理跑完 [2][4]
- 停止是启动的逆序吗？→ 拆除是：NestJS 关闭钩子按初始化相反顺序跑 [9]；openmrs 先递归停依赖者，递归返回后才拆被停的模块。不同的只有通知：willStop 先发给被停的模块，再发给依赖者 [2]
- Go 里模板方法怎么落？→ 结构体函数槽加 nil 兜底（open-ai-canvas `protocol/builtin.go:14-30`）[8]，流程与钩子的分界靠约定和调用点判空，不是语言机制

## 来源

- [1] [oss] alibaba/jetcache，Apache-2.0，commit `1854aae`。`jetcache-core/src/main/java/com/alicp/jetcache/AbstractCache.java`、`jetcache-core/src/main/java/com/alicp/jetcache/Cache.java`、`jetcache-test/src/main/java/com/alicp/jetcache/test/AbstractCacheTest.java`。https://github.com/alibaba/jetcache
- [2] [oss] openmrs/openmrs-core，MPL-2.0，commit `9119330`。`api/src/main/java/org/openmrs/module/ModuleActivator.java`、`api/src/main/java/org/openmrs/module/BaseModuleActivator.java`、`api/src/main/java/org/openmrs/module/ModuleFactory.java`、`api/src/test/java/org/openmrs/module/ModuleActivatorTest.java`。https://github.com/openmrs/openmrs-core
- [3] [oss] spring-cloud/spring-cloud-gateway，Apache-2.0，commit `50e1fc2`。`spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/filter/factory/AbstractGatewayFilterFactory.java`、`spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/filter/factory/AbstractChangeRequestUriGatewayFilterFactory.java`。https://github.com/spring-cloud/spring-cloud-gateway
- [4] [oss] matomo-org/matomo，GPL-3.0，commit `0a36ed9`。`core/Plugin.php`、`core/Plugin/Manager.php`。https://github.com/matomo-org/matomo
- [5] [oss] YunaiV/ruoyi-vue-pro，MIT，commit `5fdb85d`。`yudao-module-pay/src/main/java/cn/iocoder/yudao/module/pay/framework/pay/core/client/impl/AbstractPayClient.java`、`yudao-module-system/src/main/java/cn/iocoder/yudao/module/system/framework/sms/core/client/impl/AbstractSmsClient.java`。https://github.com/YunaiV/ruoyi-vue-pro
- [6] [oss] jeequan/jeepay，LGPL-3.0，commit `e1ac908`。`jeepay-payment/src/main/java/com/jeequan/jeepay/pay/channel/AbstractPaymentService.java`。https://github.com/jeequan/jeepay
- [7] [oss] immich-app/immich，AGPL-3.0，commit `a703878`。`server/src/app.module.ts`。https://github.com/immich-app/immich
- [8] [oss] ddcat-ai/open-ai-canvas，MIT，commit `037b5833`。`backend/internal/protocol/builtin.go`。https://github.com/ddcat-ai/open-ai-canvas
- [9] [doc] NestJS 官方文档 — Lifecycle Events。钩子次序表（onModuleInit、onApplicationBootstrap、onModuleDestroy、beforeApplicationShutdown、onApplicationShutdown）、每个模块的钩子被逐个 await、关闭钩子按初始化相反顺序跑。https://docs.nestjs.com/fundamentals/lifecycle-events

## 延伸阅读

- 书《设计模式：可复用面向对象软件的基础》（GoF）—— Template Method 一章
- 书《Effective Java》（Joshua Bloch）—— 「要么为继承而设计并提供文档，要么禁止继承」一条
- NestJS 文档 Lifecycle Events 页：生命周期钩子次序与 await 语义
