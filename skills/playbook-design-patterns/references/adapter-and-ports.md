# 适配器与端口：第三方类型不出实现，错误归类、未知状态和不支持的操作都要有显式表达

> 解决什么问题：第三方 SDK、协议和数据形状各不相同，让核心代码只依赖自己定义的端口；形状、错误、状态和「不支持」在边界两侧显式翻译。
> 何时读：要接第二家上游、第二个存储或消息实现；评审 AI 生成的适配器代码；排查「上游一改字段就炸」「超时被判成失败」类事故。
> 核对时的版本：open-ai-canvas `037b5833`、jeepay `e1ac908`、Ghost `9502144`、litellm `8a9378c`、ruoyi-vue-pro `5fdb85d`。全部对照快照源码，未引官方文档。
> 状态：定稿

## 1. 先判断：用不用，用哪种

出现这些信号才值得立边界：第二个上游或第二个存储真的要接；第三方的类型开始出现在 service 签名里；错误文案和 catch 分支在每个渠道里各写各的。

最土写法是核心直接 import 第三方 SDK：签名里是 SDK 类型，catch 里是 SDK 异常，响应字段直接写进自己的表。疼在三处：第三方升级或换一家，核心跟着改；测试必须连真实上游；同一件事（比如「超时算什么」）在 N 个渠道里有 N 个答案。

| 变体 | 什么时候选 | 弱点 |
| --- | --- | --- |
| 薄适配器：实现统一接口，包住第三方 SDK | 内部统一接口已存在，新上游只是形状不同 | 只翻形状不翻语义；错误与状态若各实现自翻，N 份不一致 [2] |
| 防腐层：翻译加归一，第三方类型不过边界 | 上游世界观与自己模型冲突（状态词表、错误语义、金额单位），且上游会变 | 最重：每个字段都要决定翻不翻，漏翻的静默穿透 |
| 端口与可替换实现：核心定义所需能力，实现在外侧 | 存储、缓存、邮件这类「能力」，要换实现或要测试替身 | 接口容易按最全实现设计；实例缓存与重建自己负责（见 `references/registry-and-plugins.md`） |
| 声明式映射：清单描述请求与响应字段的对应关系 | 大量外部接口只差字段映射，代码适配器数量爆炸 | 表达力有上限，特殊逻辑要逃逸回代码；映射表要契约测试兜住 [1] |

判断：适配器服务于已经在手边的两个真实接口，为「将来可能换实现」预写的适配器是空转。防腐层只在世界观冲突时值钱，两边模型几乎同构时它是重复翻译；遗留系统改造中它是绞杀者路线的前哨（`skills/playbook-ai-coding/references/workflow/refactoring-and-anti-bloat.md`）。

判断：防腐层放自己模型一侧：核心定义接口、第三方形状在实现内死掉，不是把第三方的类再包一层换个名字。

判断：桥接与适配器的分工：桥接把两个独立变化的维度拆成两条组合轴，适配器让两个已经存在的接口互相咬合；后端代码里桥接几乎总是表现为「核心持有端口的接口引用」这条规则本身，不需要单独实现。

按渠道码找适配器并缓存实例是《注册表与扩展点》的事，分发点的失败路径与错误模型是《策略与分发》的事；本卡只管边界两侧和中间的翻译。

## 2. AI 最常写错的

| 错写 | 改成 | 为什么 |
| --- | --- | --- |
| 端口接口照抄第三方 SDK：入参出参都是 SDK 类型 | 接口签名用自己模型的类型，SDK 类型只活在实现体内 | 第三方一升级核心全要改。jeepay 渠道方法收内部 rq/rs 类型，SDK 请求在方法体内构造 [2]；open-ai-canvas 的 RequestContext/RequestSpec 都是宿主类型 [1] |
| 错误翻译散在每个适配器里，各翻各的 | 收敛到一个统一结果类型加一个分类入口 | N 份翻译必然漂移。jeepay 全渠道结果收敛到 ChannelRetMsg [2]；litellm 所有提供方异常统一过 exception_type 翻成 OpenAI 形状 [4] |
| 超时和结果未知当失败处理（catch 到什么就当失败） | 归类成可重试、业务失败、结果未知、系统异常几档；未知落「处理中」等回查 | 调用方的重试与补单只能建立在归类上，litellm 的 RetryPolicy 就是按映射后的异常类配次数 [4]；jeepay 的 UNKNOWN 与 WAITING、API_RET_ERROR 一样进「支付中」并触发补单查询（`AbstractPayOrderController.java:346-365`）[2]，把超时判成失败会把已支付订单打成失败单 |
| 丢掉上游原始错误码，只留翻译后的文案 | 翻译后的类型挂原始码或来源状态码字段 | 向上游报 case 要拿原始码。litellm 把上游真实 HTTP 状态挂在 litellm_provider_origin_status，自己合成的状态码不保留 [4]；jeepay 保留 channelErrCode 和原始报文 [2] |
| 上游响应原文直接进错误消息和日志 | 原文只参与归类，不回传用户、不写日志 | 正文会回显提示词、密钥或内部诊断。open-ai-canvas 归类失败退回通用文案，不把正文当错误信息 [1]；litellm 兜底路径的 traceback 先过 redact_string [4] |
| 不支持的操作返回 null、false 或静默跳过 | 显式表达：带原因的 Unavailable 错误、default 方法抛 UnsupportedOperationException、分发前能力检查 | 静默假成功最贵。open-ai-canvas 插件加载失败也注册 UnavailableAdapter，调用时报「协议不可用+原因」[1]；ruoyi-vue-pro 预签名只有 S3 支持，default 方法直接抛 [5] |
| 超时、重试、熔断写进适配器 | 收敛到宿主的一个出站 chokepoint，或调用方按映射后的错误类配置 | 每个适配器自己配必然漂移。open-ai-canvas 的统一出站边界做并发、熔断、SSRF、超时、响应上限 [1]；litellm 把重试放 Router（`litellm/router.py:147` 默认 2 次）[4] |
| 端口合同只写在文档里 | 实例化或启动期机械检查：基类 instanceof、requiredFns 逐个 typeof、缺方法即抛 | Ghost 只在首次使用时校验，缺方法的存储适配器拖到第一次上传才炸，所以另配镜像构建期校验脚本 [3] |
| 上游改了靠线上报错才发现 | 翻译层的 Build/Parse 写离线契约测试；上游状态词表收进一个函数并测试 | open-ai-canvas 每个上游一份测试断言 method/path/header/body；状态词表漏一个枚举值会让失败任务轮询到超时 [1] |
| 每个适配器各 new 第三方 client，凭据与超时各管各的 | client 构建收敛到一个 wrapper，SDK 异常在这里单点归类 | jeepay 的 AlipayClientWrapper 是 AlipayApiException 的唯一翻译点，支付宝 client 全部经它执行 [2] |

## 3. 落地时必须回答的问题

| 问题 | 真实项目怎么选 | 取舍 |
| --- | --- | --- |
| 接口归谁定义，边界两侧用什么类型 | open-ai-canvas `backend/internal/protocol/adapter.go:5-14`：Adapter 接口定义在宿主的 protocol 包，注释写死分工——适配器只管协议翻译，凭据、出站安全、轮询租约、计费、下载、恢复全归宿主 [1] | 接口归核心，第三方形状进不了接口签名，否则防腐层名存实亡 |
| 接口归谁定义 | Ghost `ghost/bootstrap/adapters/base-classes.ts:12-25`：端口是宿主声明的基类清单（每域一个），外部适配器 extend 基类，实例化时 instanceof 校验（`adapter-manager.ts:145-152`）[3] | 用基类不用接口，因为适配器来自第三方包：基类还能携带共享行为与 requiredFns 合同 |
| 第三方错误怎么翻译，原始码留不留 | litellm `litellm/litellm_core_utils/exception_mapping_utils.py:2915-2923`：映射后的异常挂 litellm_provider_origin_status 保留上游真实状态码；状态码是自己合成的（Anthropic 529 映射成 500）就不保留 [4] | 「来源状态」单独存，不被映射值覆盖；下游要区分「上游说的」和「我猜的」 |
| 第三方错误怎么翻译 | open-ai-canvas `backend/internal/app/provider_errors.go:26-33`：providerPayloadError 在进程内保留 raw 正文供机器判断，Error() 只返回过滤后的 message [1] | 原文和文案分开持有：机器分支用 raw，用户只见归类后的固定文案 |
| 超时、重试、限流放哪 | open-ai-canvas `backend/internal/app/provider_http_client.go:262-264,294-310`：统一出站边界做渠道并发槽、熔断检查、SSRF 校验、超时、响应上限 [1] | 横切策略离开适配器，适配器只回答「这次结果属于哪一类」 |
| 超时、重试、限流放哪 | litellm `litellm/types/router.py:185-200`：RetryPolicy 按翻译后的异常类型配重试次数（RateLimitErrorRetries、TimeoutErrorRetries 等），重试在 Router 不在提供方适配器 [4] | 统一错误模型的回报：重试策略按类别表达，不用为每家上游各写一遍 |
| 不支持的操作怎么表达 | open-ai-canvas `backend/internal/app/protocol_plugins.go:514-529`：插件加载失败或被禁用仍注册 UnavailableAdapter，调用时报 UnavailableError 带原因 [1] | 「存在但不可用」是一等状态，注册表不缺键、调用方拿到明确失败 |
| 不支持的操作怎么表达 | Ghost `framework/foundation/src/adapter-manager/adapter-manager.ts:154-166`：反向选择——requiredFns 全部必须实现，缺一个就不给实例 [3] | 不做部分支持：能力缺口在加载期暴露，而不是运行到一半 |
| 实现或上游变了，什么时候发现 | Ghost `ghost/bin/validate-adapters.ts:1-10`：注释明说「只在首次使用时校验会让缺方法拖到首次上传才炸」，镜像构建期跑同一套校验让构建失败 [3] | 校验挪到构建期：CI 挡住，不靠第一个用户 |
| 实现或上游变了，什么时候发现 | open-ai-canvas `backend/internal/protocol/dashscope_qwen_image_test.go:8-19`：每个上游一份离线契约测试，断言 BuildCreate 产出的 method/path/headers/body，注释记录网关「模型与端点不匹配」的踩坑 [1] | 契约测试挡形状变化；测试注释是上游交互教训的存档 |
| 上游正文能进哪里 | open-ai-canvas `backend/internal/app/provider_errors.go:1-4`：文件头写死——原始上游错误只进诊断与调用日志，用户文案按类别归一，不泄露密钥、内部地址或冗长响应体 [1] | 红线写在文件头并落进类型设计（raw 字段不参与 Error()），不靠人记 |
| 上游正文能进哪里 | litellm `litellm/litellm_core_utils/exception_mapping_utils.py:3299-3306`：未映射异常兜底成 APIConnectionError 时，traceback 先过 redact_string 再进消息 [4] | 兜底路径最容易被塞进原文，redact 放在构造消息的那一刻 |
| 调用超时、结果未知怎么处理 | jeepay `jeepay-payment/src/main/java/com/jeequan/jeepay/pay/ctrl/payorder/AbstractPayOrderController.java:346-365`：UNKNOWN、WAITING、API_RET_ERROR 全落「支付中」，isNeedQuery 时发补单 MQ 五秒后查渠道 [2] | 未知宁可多轮询，不能猜成失败；补单是恢复路径不是重试路径 |
| 调用超时、结果未知怎么处理 | open-ai-canvas `backend/internal/protocol/manifest_adapter.go:423-430`：上游状态词对不上词表时落 StatusPending 继续轮询，不猜终态 [1] | 词表归一函数返回空值就是「不认识」，调用方对不认识的状态走最保守路径 |
| 适配器多了怎么治理 | open-ai-canvas `backend/internal/protocol/manifest_adapter.go:1-4`：内置适配器是 Go 代码，外部插件走声明式 manifest，manifestAdapter 在运行期按清单组装请求、解析响应 [1] | 字段映射先声明式，行为差异仍用代码；两种形态并存时要共享同一套测试基建 |
| 适配器多了怎么治理 | Ghost `ghost/bootstrap/adapters/base-classes.ts:12-25`：foundation 提供通用 AdapterManager，Ghost 只声明每域基类清单，八类适配器共用加载、校验、缓存 [3] | 通用机制上提（manager），领域语义下放（基类）；宿主代码里每域只剩一行注册 |

## 4. 真实项目的落地骨架

**open-ai-canvas**：`backend/internal/protocol/adapter.go:5-14`（commit `037b5833`）

```go
// Adapter owns only protocol translation. The host owns credentials, outbound
// security, polling leases, billing, result downloads and task recovery.
type Adapter interface {
	Metadata() Metadata
	BuildCreate(context.Context, RequestContext) (RequestSpec, error)
	ParseCreate(context.Context, []byte) (CreateResult, error)
	BuildPoll(context.Context, PollContext) (RequestSpec, error)
	ParsePoll(context.Context, PollContext, []byte) (PollResult, error)
	BuildCancel(context.Context, PollContext) (RequestSpec, error)
}
```

一句话：端口接口的第一行不是方法列表，是注释里写死的职责分工——适配器只做协议翻译，凭据、出站、轮询、计费、恢复都在宿主。

**Ghost**：`framework/foundation/src/adapter-manager/adapter-manager.ts:142-170`（commit `9502144`）

```ts
    const AdapterClass = Adapter as new (config?: object) => Adapter;
    const adapter = new AdapterClass(adapterConfig);
    // ...
    const BaseClass = this.baseClasses[adapterType]!;
    if (!(adapter instanceof BaseClass)) {
      if (Object.getPrototypeOf(Adapter).name !== BaseClass.name) {
        throw new errors.IncorrectUsageError({
          message: `${adapterType} adapter ${adapterClassName} does not inherit from the base class.`,
        });
      }
    }
    // ...
    for (const requiredFn of adapter.requiredFns) {
      if (typeof (adapter as unknown as Record<string, unknown>)[requiredFn] !== 'function') {
        throw new errors.IncorrectUsageError({
          message: `${adapterType} adapter ${adapterClassName} is missing the ${requiredFn} method.`,
        });
      }
    }
    adapterCache[adapterCacheKey] = adapter;
```

一句话：加载即合同检查——基类 instanceof（失效时退回类名比较）加 requiredFns 逐个 typeof，缺一个方法就不给实例。

**jeepay**：`jeepay-payment/src/main/java/com/jeequan/jeepay/pay/channel/alipay/payway/AliQr.java:70-97`（commit `e1ac908`）

```java
        //调起支付宝 （如果异常， 将直接跑出   ChannelException ）
        AlipayTradePrecreateResponse alipayResp = configContextQueryService.getAlipayClientWrapper(mchAppConfigContext).execute(req);
        // ...
        // 构造函数响应数据
        AliQrOrderRS res = ApiResBuilder.buildSuccess(AliQrOrderRS.class);
        ChannelRetMsg channelRetMsg = new ChannelRetMsg();
        res.setChannelRetMsg(channelRetMsg);
        // ...
        channelRetMsg.setChannelAttach(alipayResp.getBody());
        // ...
        if(alipayResp.isSuccess()){ //处理成功
        // ...
            channelRetMsg.setChannelState(ChannelRetMsg.ChannelState.WAITING);
        // ...
        }else{  //其他状态, 表示下单失败
            res.setOrderState(PayOrder.STATE_FAIL);  //支付失败
            channelRetMsg.setChannelErrCode(AlipayKit.appendErrCode(alipayResp.getCode(), alipayResp.getSubCode()));
            channelRetMsg.setChannelErrMsg(AlipayKit.appendErrMsg(alipayResp.getMsg(), alipayResp.getSubMsg()));
```

一句话：翻译层的完整形状——SDK 请求在方法内构造，响应归一成 ChannelRetMsg，原文挂在 channelAttach 供后续使用，失败带拼接后的原始错误码。

## 5. 真实项目怎么做

| 项目 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| open-ai-canvas | `backend/internal/protocol/builtin.go:667-684` | NormalizeStatus 是上游状态词表的唯一来源，注释要求旁路判断（调用日志、取消回查）复用它 | 否则同一份响应会被任务和账单判成不同终态；词表加词要过测试 |
| open-ai-canvas | `backend/internal/protocol/image_request_mapping.go:61-64,132-135` | 通用图片参数与目标协议形状对不上就报错（「缺少目标接口的尺寸转换」「缺少可执行映射」），不借标准字段硬发 | 宁可显式失败也不发语义错误的请求；形状判定从真实端点推导，不信任插件声明的 ID [1] |
| open-ai-canvas | `backend/internal/app/provider_errors.go:238-247` | 正文归类的类目有排序：工具消息错配排在额度类之前，因为 DeepSeek 原文含 insufficient，会落进「余额不足」 | 错误归类是顺序敏感的字符串匹配，类目排序要有注释和测试守护 |
| jeepay | `jeepay-payment/src/main/java/com/jeequan/jeepay/pay/rqrs/msg/ChannelRetMsg.java:63-70` | 六态枚举含 UNKNOWN，注释写明来源：接口超时、网络异常、验签失败、上游接口变更 | 「结果未知」是一等状态不是异常；每个状态都要有后续处理路径 |
| jeepay | `jeepay-payment/src/main/java/com/jeequan/jeepay/pay/model/AlipayClientWrapper.java:65-74` | AlipayApiException 在 wrapper 里单点翻译成 ChannelException，注释要求验签异常按 UNKNOWN | 注释与实现有出入（实际抛 sysError）——照搬前想清楚自己的验签失败归哪档，别把注释当实现 |
| Ghost | `framework/foundation/src/adapter-manager/adapter-manager.ts:186-211,226-273` | loadAdapter 每次调用重新读配置再解析类，类型未注册报 NotFound；init() 启动期把每个配置的适配器校验一遍，失败聚合成一个错误 | 配置是活的，运行时改配置即时生效；启动期校验配置、懒加载校验合同两层都不缺，聚合报错避免修一个起一次 |
| Ghost | `ghost/bootstrap/adapters/base-classes.ts:27-36` | 基类包被适配器自带一份时 instanceof 失效（两个函数对象），退回类名比较，构建期对重复依赖直接报错 | 第三方实现可能带自己的基类拷贝，端口合同要设计成跨拷贝可校验 |
| litellm | `litellm/llms/anthropic/chat/handler.py:744-758` | 提供方 handler 先把 httpx 异常包成 AnthropicError（保状态码、headers、正文），再交统一映射 | 两段翻译：提供方特有类型是中间层，统一类型是对外层；各留各的信息 |
| litellm | `litellm/litellm_core_utils/exception_mapping_utils.py:3286-3306` | 映射本身抛错不让用户收不到错误：已映射的原样上抛，未映射的兜底 APIConnectionError，traceback 先脱敏 | 映射器自己坏了不能把真实错误吞掉；兜底语义选连接错误，对调用方可重试 |
| ruoyi-vue-pro | `yudao-module-infra/src/main/java/cn/iocoder/yudao/module/infra/framework/file/core/client/FileClient.java:65-85` | 预签名地址等 S3 特有能力放 default 方法，注释标「目前仅 S3 支持」，实现直接抛 UnsupportedOperationException | 接口里写「默认不支持」比拆接口省类，但调用方要能处理这个异常 |

## 6. 怎么验证

- 开闭实测：新增一家上游，数改动点。Ghost：一个类加配置里指名（新类型才动 `base-classes.ts:16-25`）[3]；litellm：一个提供方目录加一个异常映射函数 [4]；open-ai-canvas 声明式：一份 manifest 插件加对应的契约测试 [1]。要同时改适配器和别的调用点，说明边界漏了。
- 端口合同：把 Ghost 的两条断言抄成自己项目的合同测试——缺方法抛「is missing the someMethod method」（`adapter-manager.test.ts:176`），缺 requiredFns 抛对应消息（`:297`）[3]。测试里塞一个半成品实现，加载必须失败。
- 翻译回归：open-ai-canvas 的状态词表测试（`builtin_test.go:272-283`，覆盖各上游枚举加大小写变体）[1] 和离线契约测试（`dashscope_qwen_image_test.go:12-45`，断言 method/path/headers/body，不起网络）[1]。给自己的每个上游建同款，上游文档里的坑写进测试注释。
- 启动期：配一个坏适配器，断言 boot 报错把全部问题列出来（Ghost init() 的聚合语义，`adapter-manager.ts:253-273`）[3]，而不是只报第一个。
- 日志红线：构造一个长得像密钥的上游错误正文，断言用户文案和日志都不含；归类失败要退回通用提示（open-ai-canvas `provider_errors.go:216-219`）[1]。
- jeepay 的空白不要照抄：`jeepay-payment/src/test/` 只有占位文件 [2]，UNKNOWN 加补单是运行期兜底不是验证；新增渠道时契约测试要从第一天建。

## 7. 什么时候不该这么做

- 两边模型几乎同构：防腐层是重复翻译，直接用第三方类型或只做薄适配。值钱的是世界观冲突，不是「规范一点」。
- 只有「将来可能换」，没有第二个真实实现：不预写适配器。变换真实发生时再抽，那时才知道哪些字段真的会变。
- 只有一个上游：直接调用就是全部。第二个上游出现再立边界；接口从第二个实现的差异里长出来，不从想象里长出来。
- 桥接的两个轴只有一轴真的在变：持有一个实现的组合就够了，不要两套抽象。
- 不要把适配器当业务层：翻译层出现订单状态机、计费逻辑就是越界——宿主与适配器的分工见骨架 [1]。该不该抽象的总判断框架在 `skills/playbook-ai-coding/references/rigor/design-principles.md`，本卡不重复。

## 面试追问

- UNKNOWN 为什么不能当失败处理？→ jeepay 把 UNKNOWN、WAITING、API_RET_ERROR 都落「支付中」并触发补单查询；把超时判成失败会把已支付订单打成失败单，钱货两清的凭据就没了 [2]
- 原始错误码要不要透传给用户？→ 类别归一给调用方决策，原始码挂属性给排障；litellm 连「上游真实状态码」和「自己合成的状态码」都分开保留 [4]
- 防腐层和端口接口是什么关系？→ 端口定义边界（核心定义接口），防腐层是边界上翻译加归一的完整实现；薄适配器只翻形状不翻语义，N 个薄适配器各翻错误必然不一致 [1][2]

## 来源

- [1] [oss] ddcat-ai/open-ai-canvas，MIT，commit `037b5833`。`backend/internal/protocol/adapter.go`、`backend/internal/protocol/errors.go`、`backend/internal/protocol/builtin.go`、`backend/internal/protocol/builtin_test.go`、`backend/internal/protocol/manifest_adapter.go`、`backend/internal/protocol/image_request_mapping.go`、`backend/internal/protocol/dashscope_qwen_image_test.go`、`backend/internal/app/provider_errors.go`、`backend/internal/app/provider_http_client.go`、`backend/internal/app/protocol_plugins.go`。https://github.com/ddcat-ai/open-ai-canvas
- [2] [oss] jeequan/jeepay，LGPL-3.0，commit `e1ac908`。`jeepay-payment/src/main/java/com/jeequan/jeepay/pay/rqrs/msg/ChannelRetMsg.java`、`jeepay-payment/src/main/java/com/jeequan/jeepay/pay/channel/alipay/payway/AliQr.java`、`jeepay-payment/src/main/java/com/jeequan/jeepay/pay/model/AlipayClientWrapper.java`、`jeepay-payment/src/main/java/com/jeequan/jeepay/pay/ctrl/payorder/AbstractPayOrderController.java`、`jeepay-payment/src/test/`（占位文件）。https://github.com/jeequan/jeepay
- [3] [oss] TryGhost/Ghost，MIT，commit `9502144`。`framework/foundation/src/adapter-manager/adapter-manager.ts`、`framework/foundation/test/adapter-manager/adapter-manager.test.ts`、`packages/adapters/storage-base/src/base.ts`、`ghost/bootstrap/adapters/base-classes.ts`、`ghost/bootstrap/adapters/index.ts`、`ghost/bin/validate-adapters.ts`。https://github.com/TryGhost/Ghost
- [4] [oss] BerriAI/litellm，MIT（`litellm/enterprise/` 目录另有授权），commit `8a9378c`。`litellm/litellm_core_utils/exception_mapping_utils.py`、`litellm/llms/anthropic/chat/handler.py`、`litellm/main.py`、`litellm/types/router.py`、`litellm/router.py`。https://github.com/BerriAI/litellm
- [5] [oss] YunaiV/ruoyi-vue-pro，MIT，commit `5fdb85d`。`yudao-module-infra/src/main/java/cn/iocoder/yudao/module/infra/framework/file/core/client/FileClient.java`。https://github.com/YunaiV/ruoyi-vue-pro

## 延伸阅读

- 《设计模式：可复用面向对象软件的基础》（GoF）—— Adapter 与 Bridge 两章（适配器调和既有接口，桥接分离两个变化轴）
- 《Domain-Driven Design》（Eric Evans）—— 防腐层一节（转换发生在两个模型的边界内）
- 《Architecture Patterns with Python》（Cosmic Python）—— 依赖倒置与适配器章节，官网可免费在线阅读
- Alistair Cockburn，《Hexagonal Architecture (Ports and Adapters)》原文，https://alistair.cockburn.us/hexagonal-architecture/
