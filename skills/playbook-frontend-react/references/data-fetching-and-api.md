# 数据请求与 API 封装

> 代码证据基于 `ddcat-ai/open-ai-canvas`（MIT）commit `037b58332f972d37f3d37f5ac29c629d664079d4`；文中 `路径:行号` 只对该 commit 有效。完整拆解见案例 [3]。

> **贯穿示例「墨水台」**：一个 AI 写作工作台前端（React 19 + TypeScript + Vite + React Router + Ant Design + Zustand + TanStack Query）。后端是自部署服务，业务接口统一返回 `{ code, data, msg, reason }`（HTTP 200 不代表业务成功，`code !== 0` 要抛错，失败时按 `reason` 分支）；AI 续写是 SSE 文本流（GET，事件带递增 id）；支持多账号切换。本篇用墨水台把「请求层骨架 → 查询参数与取消 → React Query 接入 → SSE 流 → 写路径」从头走一遍。文中的示例代码是说明性骨架，按核对时的各官方文档 API 写成，不摘自任何真实项目。

## 为什么必须有一个唯一入口

**问题**：后端统一返回信封 `{code, data, msg, reason}`，HTTP 200 只代表传输完成。如果每个模块自己发请求、自己解包，很快会出现：有的模块忘了判 `code`、有的把「用户取消」当成失败上报、有的把后端文案当协议解析。

open-ai-canvas 的对策是一条硬规则：业务 JSON 的唯一调用入口是 `http` 门面，文件头注释原话「模块不要再写 `request(apiClient.get(...))`，也不要再 `axios.create`」（`web/src/services/api/request.ts:178-181`）[1]。全仓实测 `axios.create` 仅 `request.ts:47` 一处 [1]。`http` 暴露 `get / post / put / patch / delete / deleteWithBody / raw`；`raw` 用于二进制或非信封响应，仍走会话包装与错误转换（`:188-194`）[1]。

对照 Java：等价于在 RestTemplate / WebClient 之上叠一层全局 `ResponseBodyAdvice` + 统一 `Result<T>` + 业务异常翻译——区别是前端这套逻辑写在一个可 import 的模块里，靠分层规则（而非容器）保证所有调用都经过它。分层规则怎么核查见 architecture-and-layering.md。

## 信封合同：HTTP 200 不等于业务成功

`request<T>()` 是唯一解包边界（`web/src/services/api/request.ts:54-72`）[1]：

- `code !== 0` 一律抛 `ApiError`；展示文案经本地化，但分支逻辑不用文案；
- `ApiError` 携带机器可读字段：`status / code / reason / details / retryable / retryAfterMs / cause`（`:23-43`）；
- `retryable` 自动推导：HTTP 408 / 425 / 429 / 5xx，或业务 code 落在同一区间（`:113-115`）；`Retry-After` 头解析成毫秒供退避使用（`:117-130`）；
- **没有 response 的传输错误**（断网、连接重置、DNS、超时）标记 `retryable: true`——注释原话「对保存来说通常是暂时性的，应交给上层有限退避重试」（`:90-92`）。

错误码表在 `web/src/services/api/error-codes.ts:8-35`，与后端 `backend/internal/kernel/error_codes.go` 对齐；页面按 `reason` / `code` 分支，不解析 `msg`（`:5-6`）[1]。`reason` 是稳定枚举而非自由文本，这是「机器可读链路」的关键一环。

重试决策的分工值得注意：全局 Query `retry: false`，重试语义由错误对象携带、是否重试由上层决定——相当于 Spring Retry 的异常分类与 Retry-After 由调用方显式消费，而不是框架静默重试掩盖问题 [1][判断]。

## 墨水台的请求层骨架

分四块：错误对象、信封解包、`http` 门面、查询参数工具。约束与 open-ai-canvas 相同：业务模块只 import `http`，全仓只允许一处客户端实例 [1]。

```ts
// services/api/request.ts —— 唯一请求层。业务模块只 import http，不再自己建客户端。

export class ApiError extends Error {
  readonly status?: number;   // HTTP 状态码；无响应的传输失败不带
  readonly code?: number;     // 业务码，与后端错误码表对齐
  readonly reason?: string;   // 机器可读枚举，分支判断只认它
  readonly retryable: boolean;

  constructor(fields: { status?: number; code?: number; reason?: string }) {
    super(fields.reason ?? `request failed (code=${fields.code ?? fields.status ?? "network"})`);
    this.status = fields.status;
    this.code = fields.code;
    this.reason = fields.reason;
    // 与 open-ai-canvas 同口径：408/425/429/5xx 可重试；没有 status 的传输失败按暂时性处理 [1]
    this.retryable = fields.status === undefined || fields.status >= 500 ||
      fields.status === 408 || fields.status === 425 || fields.status === 429;
  }
}

const apiClient = axios.create({ baseURL: "/api", withCredentials: true });

// 拦截器只放「每一个请求都必须做」的事（会话断言头）；错误提示、登录跳转、字段改写都不放这里
apiClient.interceptors.request.use((config) => {
  const session = captureUserSession();            // 返回 { userId, version, signal } 或 null
  if (session) config.headers["X-Expected-User"] = session.userId;
  return config;
});

async function request<T>(config: AxiosRequestConfig): Promise<T> {
  try {
    const res = await apiClient.request<ApiEnvelope<T>>(config);
    const body = res.data;
    if (body.code !== 0) {
      throw new ApiError({ status: res.status, code: body.code, reason: body.reason });
    }
    return body.data;
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err; // 取消原样穿透 [7]
    if (axios.isCancel(err) || err instanceof ApiError) throw err;
    throw new ApiError({ status: (err as AxiosError).response?.status });    // 传输失败，retryable=true
  }
}

export const http = {
  get:  <T>(url: string, params?: Record<string, unknown>, signal?: AbortSignal) => request<T>({ url, method: "get", params, signal }),
  post: <T>(url: string, data?: unknown, signal?: AbortSignal) => request<T>({ url, method: "post", data, signal }),
  // put / patch / delete 同型；带 body 的 delete 单列 deleteWithBody
  raw:  <T>(config: AxiosRequestConfig): Promise<T> => request<T>(config), // 二进制 / 非信封响应
};
```

「拦截器里只放什么」的取舍：

| 放进拦截器 | 不放进拦截器，放哪 | 为什么 |
| --- | --- | --- |
| 会话头、credentials、超时这类每个请求都相同的横切配置 | —— | 一处声明，处处生效 |
| —— | 业务字段改写 → api 模块的函数 | 只有该接口知道自己的协议 |
| —— | 错误 toast / 登录跳转 → React Query 的 `onError` 或路由层 | 预取、轮询、后台请求不该弹窗；不是所有调用方都要同样的反应 |
| —— | 重试 → 调用方按 `ApiError.retryable` 决定 | 拦截器静默重试会把写请求发两遍 |

判断：在拦截器里统一弹 toast 是最常见的过度设计——墨水台的 SSE 心跳、导航预取、余额轮询都会变成随机弹窗；提示责任应该在「有用户在等的调用点」。

### 查询参数序列化

```ts
export function serializeApiParams(params: Record<string, unknown>): string {
  const q = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === "" || (Array.isArray(value) && !value.length)) continue;
    if (Array.isArray(value)) value.forEach((v) => q.append(key, String(v))); // append 产生重复键
    else q.append(key, String(value));
  }
  return q.toString();
}
```

`URLSearchParams.append` 对同名键追加，得到 `tag=a&tag=b` 的重复键形式；`get` 只返回第一个值，`getAll` 才取全量，`set` 会清掉多余值 [8]。所以墨水台和 open-ai-canvas 的约定一致：过滤空串 / undefined / 空数组，数组展开为重复键（`compactApiParams` / `serializeApiParams`，`request.ts:197-209`）[1]，并且「数组=多值」的语义要和后端解析方式对齐，不要用逗号拼接自造协议。`304 + allowNotModified` 这类条件请求支持见 `request.ts:57` [1]。

## 取消语义：AbortSignal 一路透传

**问题**：页面切换后，已发出的请求没有理由继续占用带宽，其响应更不该写进缓存。取消必须「一键到底」，且不能被误报为业务失败。

做法 [1]：

- `AbortError` 在解包层原样穿透，注释明确「否则页面切换会被误报为错误」（`request.ts:50-51`；axios cancel 统一转成 `DOMException(AbortError)`，`:74-80`）；abort 一个 fetch 时 promise 以 `AbortError` DOMException 拒绝，用 `err.name === "AbortError"` 识别 [7]；
- React Query 的 `queryFn` 把 `({ signal })` 一路传进 `http.get`（`web/src/hooks/use-drama-cast.ts:19`、`web/src/hooks/use-wallet-balance.ts:13`）；api 模块的函数普遍以 `signal?` 作为最后一个参数 [1]；
- 会话 signal 与调用方 signal 任一 abort 都取消底层请求（`request.ts:158-162`）[1]。

一个 `AbortController` 的 signal 可以同时交给多个请求，`abort()` 一次全部取消 [7]——墨水台的「切换项目」就用一个控制器同时取消草稿列表、素材库、回收站三处在途请求，而不是各 hook 自建。

判断：不是所有请求都值得传 signal。写路径（保存、发布）切页时中断反而危险，让它们走完或显式撤销；只给「结果没人再要」的读请求传。

## React Query 接入：缓存时间、失效与乐观更新

读路径统一进 TanStack Query；key 的组织（工厂函数、userId 维度）见 state-management.md，此处只讲请求侧决策。

TanStack Query 的默认值：`staleTime: 0`（数据随时算脏）、`gcTime` 5 分钟（无 observer 后 5 分钟清出内存）、客户端失败自动重试 3 次（指数退避）[9]。默认值对「内容站」友好，对工作台太激进，墨水台和 open-ai-canvas 一样全局收紧（`web/src/lib/query-client.ts:3-11`）[1]：

```ts
new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,            // 30 秒内不重发同一查询
      retry: false,                 // 不静默重试，交给页面按 retryable 显式重试
      refetchOnWindowFocus: false,  // 不靠窗口聚焦触发重发
    },
  },
});
```

默认值还是覆盖，按数据性质定：

| 数据 | staleTime | 为什么 |
| --- | --- | --- |
| 草稿列表、回收站 | 30s（全局默认）；素材库 60s 局部覆盖 | 编辑入口频繁，30 秒旧值可容忍；素材库变化少、列表大，重发成本高 |
| 余额、配额 | 更长 + 禁 focus 重发 | 不是页面心跳，只在显式事件或用户刷新时访问服务端（canvas 同款做法 [1]） |
| 运行中任务状态 | 0 + `refetchInterval: active ? 12_000 : false` | 条件轮询，只在有活动任务时 12 秒一跳（`web/src/hooks/use-drama-cast.ts:21`）[1] |

失效策略三种，都不靠定时器猜测（canvas 的 `invalidateQueries` 全仓 103 处）[1]：事件驱动（监听 `wallet:updated` 自定义事件命中即失效）、状态跃迁驱动（任务「制作中 → 完成」时精准失效多组 key）、条件轮询（见上表）。细节与 key 设计一起放在 state-management.md。

写操作要不要乐观更新：

| 方案 | 适用条件 | 代价与选错后果 |
| --- | --- | --- |
| 悲观（默认）：请求成功后 invalidate | 一切默认场景 | 列表操作有一拍延迟；不会错 |
| UI 层乐观：`useMutation` 在 `isPending` 时用 `variables` 渲染临时项 | 单个新增项；失败可以自然消失 | 不动缓存所以无需回滚 [4]；选错场景：用户以为删掉了，刷新又回来 |
| 缓存层乐观：`onMutate` 里 `cancelQueries` + 快照 + `setQueryData`，`onError` 回滚，`onSettled` 重新失效 | 多处同显一份数据、交互必须即时 | 官方模板五步缺一不可：不 `cancelQueries` 会被在途 refetch 覆盖，不 `onSettled` 失效会停在假值 [4] |

墨水台的选择：「移入回收站」用 UI 层乐观（可撤销、失败无损害）；「彻底删除素材」用悲观 + invalidate（不可逆，宁可慢半拍）。乐观更新与信封合同的接口点：`onError` 拿到的是 `ApiError`，按 `reason` 决定提示文案，回滚逻辑则与 `reason` 无关。

## 流式 SSE：游标与续传

**问题**：生成式任务（文本流、Agent 事件流）用 SSE 推增量。断线重连后怎么办？从头收会重复，跳过会丢。核心是「游标」必须定位流内位置，而不是流本身。

墨水台的流合同沿用 open-ai-canvas 的文本任务流约定 [2]：端点 `GET /api/tasks/:id/text-events`；**游标是递增的事件 id**；断线重连用 `Last-Event-ID` 请求头或 `?after=` 查询参数从断点续传；明确警告「不能把任务 ID 当游标」——任务 ID 定位的是流，事件 id 定位的是流内位置。

SSE 事件流本身是行式文本协议，四个字段 [6]：

| 字段 | 作用 | 墨水台的用法 |
| --- | --- | --- |
| `event:` | 事件类型；缺省触发 `message`，有值时要用 `addEventListener` 按名监听 [5][6] | `event: delta` 增量、`event: done` 完成标记 |
| `data:` | 载荷；连续多行 `data:` 会被拼成一帧 [6] | 一行 JSON |
| `id:` | 设置 EventSource 的 last event ID；重连时浏览器带回给服务端 [6] | 递增 seq，服务端据此续传 |
| `retry:` | 重连等待毫秒数（整数），不填用浏览器默认 [6] | 不设置，交给浏览器 |

`EventSource` 是浏览器原生能力，不需要引库：构造后保持持久连接直到 `close()`，`onmessage` 收无名事件、`addEventListener` 收命名事件；与 WebSocket 不同它是单向的（服务器 → 浏览器）[5]。完整示例：

```tsx
// services/ink/continuation-stream.ts —— 建流返回关闭函数；游标校验放 hook 里
export interface DeltaEvent { seq: number; delta: string }

export function openContinuationStream(draftId: string, onDelta: (e: DeltaEvent) => void, getLastSeq: () => number) {
  const es = new EventSource(`/api/drafts/${draftId}/continuation-events`, { withCredentials: true });
  es.addEventListener("delta", (ev) => onDelta(JSON.parse((ev as MessageEvent<string>).data) as DeltaEvent));
  es.addEventListener("done", () => es.close());
  let failures = 0;
  es.onerror = () => {
    if (++failures >= 3) {
      es.close();
      openContinuationStream(draftId, onDelta, getLastSeq); // 连续失败：close 后手动重建
    }
    // 少于 3 次：不做任何事。手动重建时用 ?after=<getLastSeq()> 传游标 [2]；
    // 默认的浏览器自动重连会自动带上最后收到的 id 续传 [6]
  };
  return () => es.close();
}

function useAiContinuation(draftId: string) {
  const [text, setText] = useState("");
  const lastSeq = useRef(0);
  useEffect(() => {
    lastSeq.current = 0;
    const close = openContinuationStream(draftId, (e) => {
      if (e.seq !== lastSeq.current + 1) return;  // 丢号：丢弃本帧，等重放补齐，不渲染错位内容
      lastSeq.current = e.seq;
      setText((t) => t + e.delta);                // updater 函数，不读闭包里的旧 text
    }, () => lastSeq.current);
    return close;                                 // 卸载 → cleanup 关流，否则切草稿后流还开着
  }, [draftId]);
  return text;
}
```

重连按场景选：网络闪断什么都不做（浏览器自动重连，服务端从收到的 `id:` 续传 [6]）；服务端 401/403 时 `close()` 停止自动重连、交给登录流程（否则无限空转 [5]）；连续失败要退避时 close 后用 `?after=<lastSeq>` 重建、游标走查询参数 [2]；切换草稿 / 卸载时 cleanup 里 `close()` 并重置游标。

两个部署侧注意：代理层只对事件流路径关闭缓冲与缓存，否则事件被攒成一块到达；HTTP/1.1 下浏览器对同一域名只有 6 条连接，多个 SSE 面板会互相挤占，上 HTTP/2 缓解（canvas 的 dev 代理对 `/api` 开 `ws: true`，`web/vite.config.ts:27-41`；只对事件流路径关缓冲的约定见其仓库 AGENTS.md [1][2]，Network 面板读法见 browser-and-rendering.md）。

判断：不是所有任务都要 SSE。轮询在「低频、可容忍秒级延迟」的场景更简单；SSE 留给字节级增量（文本流、Agent 事件流）；WebSocket 只在双向通道是硬需求时上。另外按约定，原始 `fetch` 仅用于媒体、资源、Worker 或 SSE 这类非信封场景，且必须检查 `response.ok` 并传正确的 `credentials` 与 `signal` [2]。

## 写路径失败必须上抛

写路径（保存、删除、上传、授权、额度）失败必须向上抛，让调用方决定提示、重试或回滚；`catch` 后返回默认值会把「保存失败」伪装成「保存成功」。

```tsx
async function handleSave() {
  try {
    await http.post(`/api/drafts/${draftId}`, draft);
    message.success("已保存");
  } catch {
    return; // 反例：静默吞掉。标题栏显示「已保存」，实际一行都没落库
  }
}
```

正确写法是失败向上抛——如 `await saveDraftMutation.mutateAsync(draft)`（失败抛 `ApiError`，`isError` 驱动 UI），由调用方决定提示 / 重试 / 回滚。为什么：用户基于假成功继续写作，关页即丢稿，比直接报错伤害大得多。正面例子：模型目录加载失败置 error 状态给页面重试，注释强调「不把网络故障当成空模型目录」（`web/src/lib/user-session.ts:142`）[1]。

判断：唯一可以吞掉的失败是「预取」——open-ai-canvas 的导航意图预取失败静默，真正打开页面时再交给路由错误页（`web/src/lib/workspace-route-modules.ts:41`）[1]。区分标准：吞掉失败的前提是失败在后续主路径上还会再暴露一次；写路径没有第二次机会。

## 常见错误速查

| 错误写法 | 症状 | 修法 |
| --- | --- | --- |
| 解析 `msg` 做分支 | 后端改文案全线崩 | 只认 `reason` / `code` [1] |
| 全局 `retry: true` | 保存请求重复提交、错误测试超时 | `retry: false`，按 `retryable` 显式重试 [1] |
| `EventSource` 不关闭 | 切换草稿后多条流叠加写同一编辑器 | effect cleanup 里 `close()` [5] |
| 数组参数拼成 `tags=a,b` | 后端只收到一个字符串 | `URLSearchParams.append` 重复键 [8][1] |

## 来源

- [1] [oss] ddcat-ai/open-ai-canvas（MIT），`web/` 目录，commit `037b58332f972d37f3d37f5ac29c629d664079d4`；文中 `web/src/...:行号` 均指该 commit 的文件位置。
- [2] [doc] open-ai-canvas 仓库 AGENTS.md（前端 API 与流式请求的项目内约定：SSE 端点与游标、代理缓冲边界、原始 fetch 使用约束、写路径失败上抛），commit 同上。
- [3] `ddcat-ai/open-ai-canvas`（MIT）的 React 前端实现，commit `037b58332f972d37f3d37f5ac29c629d664079d4`：https://github.com/ddcat-ai/open-ai-canvas/tree/037b58332f972d37f3d37f5ac29c629d664079d4。
- [4] [doc] TanStack Query — Optimistic Updates：https://tanstack.com/query/latest/docs/framework/react/guides/optimistic-updates —— 支撑「UI 层 variables 临时渲染」与「onMutate 快照 + cancelQueries + onError 回滚 + onSettled 失效」两条乐观更新路线及其代价。
- [5] [doc] MDN — EventSource：https://developer.mozilla.org/en-US/docs/Web/API/EventSource —— 支撑 SSE 持久连接与 close()、命名事件监听方式、单向性、HTTP/1.1 每域名 6 连接限制。
- [6] [doc] MDN — Using server-sent events：https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events —— 支撑 event/data/id/retry 四字段语义、断线自动重连、id 字段与续传游标。
- [7] [doc] MDN — AbortController：https://developer.mozilla.org/en-US/docs/Web/API/AbortController —— 支撑 signal 取消 fetch、AbortError DOMException 判别、一个 signal 同时取消多个请求。
- [8] [doc] MDN — URLSearchParams：https://developer.mozilla.org/en-US/docs/Web/API/URLSearchParams —— 支撑 append 重复键、get 只取首个值、set 覆盖的语义。
- [9] [doc] TanStack Query — useQuery reference：https://tanstack.com/query/latest/docs/framework/react/reference/useQuery —— 支撑 staleTime 0、gcTime 5 分钟、客户端 retry 3 次等默认值论断。
