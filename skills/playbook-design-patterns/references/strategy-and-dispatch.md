# 策略与分发：接口不是难点，分发点的失败路径和错误模型才是

> 解决什么问题：同一件事有多种做法、运行时按一个键选一种时，接口形状、模板方法钩子、错误模型、未知键行为和实现的状态纪律怎么定。
> 何时读：要加第二个渠道、算法或节点实现；评审 AI 生成的策略接口、switch 分发或查表分发；排查「实现加了却没被分发到」；准备策略与模板方法的落地类面试题。
> 核对时的版本：ruoyi-vue-pro `5fdb85d`、jeepay `e1ac908`、open-ai-canvas `037b5833`、dify `c352bd2`、saleor `f2f4d44`。
> 状态：定稿

## 1. 先判断：用不用，用哪种

出现这些信号才值得做：同一操作的真实变体有 2 个以上、还会按渠道或配置继续涨；选择键来自配置、数据库或用户输入，而不是调用方写死；各变体只有步骤实现不同，流程骨架相同。

最土写法是调用方写 switch。它疼在三处：新增变体要改调用方并回归整条链路；校验、异常翻译这类横切逻辑在每个分支重复；分发和业务流程搅在同一个方法里，两边都没法单独测。

| 变体 | 什么时候选 | 弱点 |
| --- | --- | --- |
| Map 查表（枚举或字符串键） | 键来自配置或数据，实现数量会涨 | 漏注册和键拼错编译期查不出来，要靠启动或入口校验兜底 [1] |
| 分发器内 switch | 变体封闭且少，或语言能按类型分发 | 新增变体必改分发点；每个分支各自重复公共流程 [3] |
| DI 容器按 bean 名分发 | 已全量用 Spring，想省一层注册表代码 | 键是字符串命名约定，改名静默失配 [2] |
| Python 字典分发 / getattr | 方法名与键同构，或要依次过一遍插件链 | 分发错位静态检查发现不了 [5] |
| 模板方法 + 策略 | 每次调用都要过校验、异常翻译这类横切逻辑 | 继承把流程焊死在基类，钩子一多基类难读 [1] |

判断：键是数据选 Map 查表，键是封闭类型选 switch，调用期有横切逻辑再叠模板方法；三者经常同时成立——ruoyi-vue-pro 的支付客户端就是查表加模板方法，再按渠道缓存实例 [1]。

## 2. AI 最常写错的

| 错写 | 改成 | 为什么 |
| --- | --- | --- |
| 只有当前这一个实现就抽接口 | 第二个真实变体出现再抽 | 第二个实现几乎必然要求改签名；`isParamRequired` 这类钩子是多种策略并存后才需要的 [1] |
| 每个分支各写一遍校验、异常翻译，分发和业务流程搅在同一个方法里 | 分发点只做选择：键来自数据用 Map 查表，键是封闭类型用 switch；公共流程上提到模板方法 | 新增变体要改调用方并回归整条链路，分发和业务都没法单独测 [1] |
| 校验、异常翻译、日志在每个实现里复制 | 模板方法入口 final，子类只实现 doXxx [1] | 复制 N 份后改错误模型要同步 N 处，漏一处行为就不一致 |
| 钩子方法（doXxx）声明成 public | protected abstract，入口 final | public 钩子允许调用方绕过校验和异常翻译直接踩子类步骤 [1] |
| 查不到实现返回 null | 抛带键值的领域异常，或落到显式注册的默认实现 | ruoyi-vue-pro 的工厂查不到只记日志然后返回 null，NPE 推迟到调用方几行之外；同仓库的分发器用 Assert 当场报「策略(%s) 不存在」[1] |
| 接口方法直接声明抛 SDK 异常 | 实现内翻译成业务异常，模板方法兜底包装技术异常 | 业务错误码要原样上抛，技术异常统一类型，两类的处理路径不同 [1] |
| 请求级数据放进实现字段 | 实现无状态，请求数据走参数 | 实现通常是 singleton，并发请求共享字段必然串数据 [2] |
| 一个胖接口列齐所有渠道的全部操作 | 按操作切小接口，渠道类按需实现 | jeepay 把下单、退款、查询、关单、转账、分账、回调各立一个接口；渠道能力参差时不逼实现写空方法 [2] |
| 逼每个实现给用不到的操作写空方法或返回 null；共享行为在每个实现里各写一遍 | 共享行为等第二个实现出现再提炼成 default 方法；不支持的组合显式抛 UnsupportedOperationException（ruoyi 的钱包、模拟支付客户端对回调就是这样）| 显式失败好过静默走错；提前写 default 方法和提前抽接口是一回事 [1] |
| 分发器 catch 住一切异常返回默认值 | 业务异常直抛，技术异常按统一模型包装，或明确传播 | saleor 的分发只处理 NotImplemented，插件异常原样上抛，调用方才知道失败了 [5] |
| 把容器注入的 List 直接当注册表，每次调用遍历比对键 | 构造时转成 Map，put 时查重 | 遍历比对时键冲突要到撞上的那次调用才暴露；构造期查重在启动时就失败 [1] |

## 3. 落地时必须回答的问题

| 问题 | 真实项目怎么选 | 取舍 |
| --- | --- | --- |
| 接口形状：散参数还是上下文对象，返回统一还是各返回各 | jeepay `jeepay-payment/src/main/java/com/jeequan/jeepay/pay/channel/IPaymentService.java:33-46`：三个散参数（请求、已落库订单、商户配置上下文），统一返回 `AbstractRS` [2] | 参数少而稳定用散参数，编译器替你查；返回统一才能在分发器做统一后处理 |
| 接口形状 | saleor `saleor/payment/interface.py:376-382`：一个 `PaymentData` dataclass 装全部支付信息，docstring 写明统一表示，惰性字段推迟行数据求值 [5] | 字段多、可空、要跨实现传递就用上下文对象，但要控制构造成本 |
| 接口形状 | open-ai-canvas `backend/internal/app/provider.go:19-37`：一个 `canvasGenerationInput` struct 进；各 runner 统一返回 `(map[string]interface{}, error)` [3] | Go 可以不为分发建接口：同签名函数加 switch 就是策略加分发 |
| 公共流程放抽象基类还是分发器 | ruoyi-vue-pro `yudao-module-pay/src/main/java/cn/iocoder/yudao/module/pay/framework/pay/core/client/impl/AbstractPayClient.java:84-103`：入口 public final（校验、doXxx、异常翻译），钩子 protected abstract [1] | 每次调用都要过的横切逻辑放模板方法，钩子是唯一的子类入口 |
| 公共流程 | jeepay `jeepay-payment/src/main/java/com/jeequan/jeepay/pay/channel/AbstractPaymentService.java:35-44`：基类只放公共依赖和可覆盖默认值；下单流程编排在分发器 `jeepay-payment/src/main/java/com/jeequan/jeepay/pay/ctrl/payorder/AbstractPayOrderController.java:187-205` [2] | 业务步骤顺序放分发器；基类不感知订单库，只管工具和默认值 |
| 错误模型：异常怎么统一，错误码留不留 | ruoyi-vue-pro `AbstractPayClient.java:89-98`（同上路径）：实现类已翻译的业务异常直接抛，其余 Throwable 包装成 `PayClientException` [1] | 业务异常保错误码直抛，技术异常统一类型，调用方只见一种分类 |
| 错误模型 | jeepay `jeepay-payment/src/main/java/com/jeequan/jeepay/pay/rqrs/msg/ChannelRetMsg.java:63-70`：渠道结果归一六态枚举，`UNKNOWN` 显式表达超时与验签失败，错误码留在 `channelErrCode` 字段 [2] | 调用方按状态机推进而不是按异常分支；每个状态都要有后续处理 |
| 错误模型 | jeepay `IPaymentService.java:39`：`preCheck` 约定返回错误信息字符串而不是抛异常，抛不抛由分发器决定 [2] | 可恢复的前置校验返回消息，业务失败才抛异常 |
| 未知键：启动期失败、调用期失败，还是落默认实现 | ruoyi-vue-pro `yudao-module-bpm/src/main/java/cn/iocoder/yudao/module/bpm/framework/flowable/core/candidate/BpmTaskCandidateInvoker.java:197-203`：调用期 Assert，消息带键值 [1] | 键来自用户配置就必须在入口给可读错误；Assert 的消息里带键值方便定位 |
| 未知键 | jeepay `AbstractPayOrderController.java:292-294`（同上路径）：bean 不存在抛「无此支付通道接口」业务异常，再 `isSupport` 过滤支付方式 [2] | 容器分发的失败路径也要翻译成业务异常，不能裸抛 NoSuchBeanDefinitionException |
| 未知键 | dify `api/core/workflow/node_factory.py:176-178`：类型未知抛 ValueError；版本未知回退 latest 版本 `:190-194` [4] | 版本键可以有默认值，类型键不该有；回退要写进文档和测试 |
| 未知键（反例） | ruoyi-vue-pro `yudao-module-pay/src/main/java/cn/iocoder/yudao/module/pay/framework/pay/core/client/impl/PayClientFactoryImpl.java:65-71`：查不到只 log.error 然后返回 null [1] | 返回 null 把失败推迟给调用方；兜底实现要走显式注册（同文件 `:61` 注册 `MockPayClient`） |
| 实现持有多少状态 | jeepay `jeepay-payment/src/main/java/com/jeequan/jeepay/pay/channel/alipay/AlipayPaymentService.java:35-36`：Spring singleton，请求态全走参数 [2] | 单例实现放请求字段，并发下必然串数据 |
| 实现持有多少状态 | ruoyi-vue-pro `AbstractPayClient.java:40,61-70`（同上路径）：实例按 channelId 缓存复用，唯一可变字段是 config，只能经 `refresh()` 换 [1] | 实例级配置可以有，请求级状态不行；可变字段要有唯一变更入口 |
| 实现持有多少状态 | open-ai-canvas `backend/internal/app/provider_text.go:16`：分发目标是包级纯函数，没有实例可放状态 [3] | 函数分发天然无状态；状态放输入 struct，随调用走 |
| 接口按操作切还是按渠道切 | jeepay `IPaymentService.java:30-48`、`IRefundService.java:31-45`（同上路径）：按操作切，下单、退款、查询、关单、转账、分账、回调各一个接口 [2] | 渠道能力参差时小接口不逼实现写空方法；代价是接口数量多 |
| 接口按操作切还是按渠道切 | ruoyi-vue-pro `yudao-module-pay/src/main/java/cn/iocoder/yudao/module/pay/framework/pay/core/client/PayClient.java:33-124`：按渠道切胖接口，一个接口分区列出支付、退款、转账全部操作 [1] | 渠道 SDK 能力齐时胖接口省类；新增操作要改所有实现 |
| 配置变更或重建时，进行中的请求怎么办 | ruoyi-vue-pro `PayClientFactoryImpl.java:77-85`（同上路径）：同一 channelId 复用实例，配置变了走 `refresh()` 换字段重新 init [1] | 换配置不原子，进行中的请求可能读到新 config；短请求场景可接受 |
| 配置变更 | open-ai-canvas `backend/internal/app/provider.go:174-182`：任务执行前把渠道、模型、协议注册表解析进输入结构并钉住；`:421-427` 历史任务缺可核验的插件版本直接拒绝 [3] | 长任务把配置快照进任务；解析失败明确报错，不带错配置往下走 |
| 配置变更 | dify `node_factory.py:190-194`（同上路径）：旧版本节点类保留在注册表，历史图按存的 version 解析 [4] | 版本化是配置兼容的另一种答法：不换配置，换解析器 |
| 分发器和单个实现各怎么测 | ruoyi-vue-pro `yudao-module-bpm/src/test/java/cn/iocoder/yudao/module/bpm/framework/flowable/core/candidate/BpmTaskCandidateInvokerTest.java:46-70`：分发器测试手工构造两个假策略注入 invoker，不起 Flowable [1] | 分发器测试只测键解析和失败路径，实现行为另测 |
| 分发器和单个实现各怎么测 | ruoyi-vue-pro `yudao-module-pay/src/test/java/cn/iocoder/yudao/module/pay/framework/pay/core/client/impl/PayClientFactoryImplIntegrationTest.java:26-51`：工厂测试用真实渠道类加随机 channelId，验证注册与获取 [1] | 工厂缓存逻辑用真实类测；渠道协议行为另有单测 |
| 分发器和单个实现各怎么测 | dify `api/tests/unit_tests/core/workflow/test_node_factory.py:128-163`：未知类型、映射为空、latest 缺失三条失败路径各有断言；`:165-178` 单独测版本选择 [4] | 未知键的每种失败路径都值得一个独立用例 |

## 4. 真实项目的落地骨架

三段都原样摘自快照，只省略与决定无关的行。

**ruoyi-vue-pro**：`yudao-module-pay/src/main/java/cn/iocoder/yudao/module/pay/framework/pay/core/client/impl/AbstractPayClient.java:84-103`（commit `5fdb85d`）

```java
@Override
public final PayOrderRespDTO unifiedOrder(PayOrderUnifiedReqDTO reqDTO) {
    ValidationUtils.validate(reqDTO);
    // 执行统一下单
    PayOrderRespDTO resp;
    try {
        resp = doUnifiedOrder(reqDTO);
    } catch (ServiceException ex) { // 业务异常，都是实现类已经翻译，所以直接抛出即可
        throw ex;
    } catch (Throwable ex) {
        // 系统异常，则包装成 PayException 异常抛出
        log.error("[unifiedOrder][客户端({}) request({}) 发起支付异常]",
                getId(), toJsonString(reqDTO), ex);
        throw buildPayException(ex);
    }
    return resp;
}

protected abstract PayOrderRespDTO doUnifiedOrder(PayOrderUnifiedReqDTO reqDTO)
        throws Throwable;
```

一句话：模板方法的骨架——入口 final 负责校验和异常漏斗，子类只碰 doXxx 钩子。

**jeepay**：`jeepay-payment/src/main/java/com/jeequan/jeepay/pay/ctrl/payorder/AbstractPayOrderController.java:287-298`（commit `e1ac908`）

```java
private IPaymentService checkMchWayCodeAndGetService(MchAppConfigContext mchAppConfigContext, MchPayPassage mchPayPassage){

    // 接口代码
    String ifCode = mchPayPassage.getIfCode();
    IPaymentService paymentService = SpringBeansUtil.getBean(ifCode + "PaymentService", IPaymentService.class);
    if(paymentService == null){
        throw new BizException("无此支付通道接口");
    }

    if(!paymentService.isSupport(mchPayPassage.getWayCode())){
        throw new BizException("接口不支持该支付方式");
    }
```

一句话：容器当注册表用——键是命名约定，分发点负责把查不到和 capability 不匹配翻译成业务异常。

**dify**：`api/core/workflow/node_factory.py:176-194`（commit `c352bd2`）

```python
node_mapping = get_node_type_classes_mapping().get(node_type)
if not node_mapping:
    raise ValueError(f"No class mapping found for node type: {node_type}")
# ...
latest_node_class = node_mapping.get(LATEST_VERSION)
matched_node_class = node_mapping.get(node_version)
node_class = matched_node_class or latest_node_class
if not node_class:
    raise ValueError(f"No latest version class found for node type: {node_type}")
```

一句话：两级键的分发——类型键必须命中，版本键允许回退到 latest，两种失败分开报错。

## 5. 真实项目怎么做

| 项目 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| ruoyi-vue-pro | `yudao-module-bpm/src/main/java/cn/iocoder/yudao/module/bpm/framework/flowable/core/candidate/BpmTaskCandidateInvoker.java:38,44-47` | Spring 注入全部策略 List，构造器建 `Map<枚举, 策略>`，put 前查重，重复直接断言失败 [1] | 注册冲突在启动期暴露；DB 里存的是数字键，读出先过枚举再查表 |
| ruoyi-vue-pro | `yudao-module-pay/src/main/java/cn/iocoder/yudao/module/pay/framework/pay/core/client/impl/AbstractPayClient.java:61-70` | 配置变更走 `refresh()`：equals 没变就跳过，变了换字段重新 init [1] | 实例复用省重建；换配置不原子，进行中的请求可能读到新 config |
| jeepay | `jeepay-payment/src/main/java/com/jeequan/jeepay/pay/ctrl/payorder/AbstractPayOrderController.java:291-298` | 按 ifCode 拼 bean 名从容器取实现，取不到抛业务异常，再 `isSupport` 过滤支付方式 [2] | 注册交给 Spring，零注册表代码；键是命名约定，改 bean 名要搜拼接点 |
| jeepay | `jeepay-payment/src/main/java/com/jeequan/jeepay/pay/rqrs/msg/ChannelRetMsg.java:63-70` | 全渠道结果归一六态：明确成功、明确失败、处理中、UNKNOWN、渠道异常、系统异常 [2] | 调用方按状态机推进；UNKNOWN 必须能被补单查询兜住 |
| open-ai-canvas | `backend/internal/app/provider.go:281-312` | `switch input.Mode` 分发到 `runImageTask` 等同签名函数，default 返回带键值的错误 [3] | Go 的隐式接口让策略可以只是一组同签名函数；新增模式改一处 switch |
| open-ai-canvas | `backend/internal/app/provider.go:174-182` | 分发前先把渠道配置、能力声明、协议注册表解析进输入结构，失败即拒绝执行 [3] | 解析和分发分离；配置不可信时不带着错配置往下走 |
| dify | `api/core/workflow/node_factory.py:159-195` | 节点类按（类型，版本）解析；类型未知抛 ValueError，版本未知回退 latest [4] | 版本化让历史图可重放；回退 latest 是显式决策，不是所有键都配拥有默认值 |
| saleor | `saleor/plugins/manager.py:211-231,247-255` | getattr 按方法名分发到激活插件链，未实现返回 previous_value，插件异常原样上抛 [5] | 这是责任链不是按键选一；用链的地方套策略模板会把「全都要跑」写成「只跑一个」 |
| saleor | `saleor/payment/interface.py:376-382` | `PaymentData` dataclass 统一全部网关入参，惰性字段推迟开销大的求值 [5] | 上下文对象要控制构造成本；跨网关字段语义靠文档对齐 |

## 6. 怎么验证

- 开闭实测：新增一个实现，数改动点。jeepay 新增渠道是一个实现类，`@Service` 的 bean 名即键，分发器与既有实现零改动（`jeepay-payment/src/main/java/com/jeequan/jeepay/pay/channel/alipay/AlipayPaymentService.java:35-40`）[2]；ruoyi-vue-pro 新增支付渠道是实现类加构造器里一行 Class 注册（`yudao-module-pay/src/main/java/cn/iocoder/yudao/module/pay/framework/pay/core/client/impl/PayClientFactoryImpl.java:45-61`）[1]。
- 重复注册：构造器 put 查重能在启动期挡下同键实现（`BpmTaskCandidateInvoker.java:44-47`，同上路径）[1]。测试里塞两个同键策略，断言构造失败。
- 失败隔离：分发器测试注入一个抛 RuntimeException 的假实现。策略语义是中断并按统一错误模型上抛——模板方法把 Throwable 包装后调用方只见统一类型 [1]；要不要继续跑其他实现是责任链语义，别混用。
- 未知键的失败路径逐条断言：dify 对未知类型、映射为空、latest 缺失、版本选择分别有测试（`api/tests/unit_tests/core/workflow/test_node_factory.py:128-163,165-178`）[4]。
- 对应真实项目的测试：ruoyi-vue-pro 的分发器测试 `BpmTaskCandidateInvokerTest.java:46-70`（注入两个假策略，不起 Flowable）、工厂集成测试 `PayClientFactoryImplIntegrationTest.java:26-51`（真实渠道类加随机 channelId）[1]。

## 7. 什么时候不该这么做

- 变体就两个且看不到第三个：调用点 switch 更直白。「消灭 if/else」本身不是目的：把二十行分支换成六个策略类加一个注册表，代码量翻几倍，抽象后还多出键管理、注册、测试三层固定成本，只在分支会持续增长时值得。
- 差异是数据不是行为：不同做法只差几个参数或阈值，配置表就够，不为每种配置建一个类。
- 只有一个调用点且无独立测试需求：策略的收益在替换和组合，单点使用体会不到。
- 多个实现要依次协作而不是按键选一：那是责任链，saleor 的 previous_value 链就是这种 [5]；套策略模板会把「全都要跑」写成「只跑一个」。
- 该不该抽象的判断框架在 `skills/playbook-ai-coding/references/rigor/design-principles.md`，本卡不重复。

## 面试追问

- 模板方法怎么防子类绕过公共流程？→ 入口 public final、钩子 protected abstract；init 和 refresh 也是 final，配置只能走统一入口换（ruoyi-vue-pro 的支付客户端）[1]
- 未知键应该在什么时候失败？→ 注册冲突在启动期，键不存在在调用期；键存 DB 里时启动期只能校验「配置里出现的键」，ruoyi-vue-pro 在流程部署时校验全部候选策略 [1]
- 策略和责任链怎么选？→ 按键选一个用策略；每个实现依次加工、可以缺席用责任链（saleor 的 previous_value）[5]

## 来源

- [1] [oss] YunaiV/ruoyi-vue-pro，MIT，commit `5fdb85d`。`yudao-module-bpm/src/main/java/cn/iocoder/yudao/module/bpm/framework/flowable/core/candidate/BpmTaskCandidateInvoker.java`、`yudao-module-bpm/src/main/java/cn/iocoder/yudao/module/bpm/framework/flowable/core/candidate/BpmTaskCandidateStrategy.java`、`yudao-module-pay/src/main/java/cn/iocoder/yudao/module/pay/framework/pay/core/client/PayClient.java`、`yudao-module-pay/src/main/java/cn/iocoder/yudao/module/pay/framework/pay/core/client/impl/AbstractPayClient.java`、`yudao-module-pay/src/main/java/cn/iocoder/yudao/module/pay/framework/pay/core/client/impl/PayClientFactoryImpl.java`、`yudao-module-bpm/src/test/java/cn/iocoder/yudao/module/bpm/framework/flowable/core/candidate/BpmTaskCandidateInvokerTest.java`、`yudao-module-pay/src/test/java/cn/iocoder/yudao/module/pay/framework/pay/core/client/impl/PayClientFactoryImplIntegrationTest.java`。https://github.com/YunaiV/ruoyi-vue-pro
- [2] [oss] jeequan/jeepay，LGPL-3.0，commit `e1ac908`。`jeepay-payment/src/main/java/com/jeequan/jeepay/pay/channel/IPaymentService.java`、`jeepay-payment/src/main/java/com/jeequan/jeepay/pay/channel/IRefundService.java`、`jeepay-payment/src/main/java/com/jeequan/jeepay/pay/channel/AbstractPaymentService.java`、`jeepay-payment/src/main/java/com/jeequan/jeepay/pay/channel/alipay/AlipayPaymentService.java`、`jeepay-payment/src/main/java/com/jeequan/jeepay/pay/ctrl/payorder/AbstractPayOrderController.java`、`jeepay-payment/src/main/java/com/jeequan/jeepay/pay/rqrs/msg/ChannelRetMsg.java`。https://github.com/jeequan/jeepay
- [3] [oss] ddcat-ai/open-ai-canvas，MIT，commit `037b5833`。`backend/internal/app/provider.go`、`backend/internal/app/provider_text.go`。https://github.com/ddcat-ai/open-ai-canvas
- [4] [oss] langgenius/dify，Apache-2.0 修改版（附加条件，见仓库 LICENSE），commit `c352bd2`。`api/core/workflow/node_factory.py`、`api/tests/unit_tests/core/workflow/test_node_factory.py`。https://github.com/langgenius/dify
- [5] [oss] saleor/saleor，BSD-3-Clause，commit `f2f4d44`。`saleor/payment/interface.py`、`saleor/plugins/manager.py`。https://github.com/saleor/saleor

## 延伸阅读

- 《设计模式：可复用面向对象软件的基础》（GoF）—— Strategy 与 Template Method 两章
- 《Pattern of Enterprise Application Architecture》（Martin Fowler）—— Plugin 一节
- 《Architecture Patterns with Python》（Cosmic Python）—— 依赖倒置与组件章节，官网可免费在线阅读
