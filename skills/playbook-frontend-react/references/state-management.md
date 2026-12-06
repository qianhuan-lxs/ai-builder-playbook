# 状态归属与管理

> 代码证据基于 `ddcat-ai/open-ai-canvas`（MIT）commit `037b58332f972d37f3d37f5ac29c629d664079d4`；文中 `路径:行号` 只对该 commit 有效。完整拆解见案例 [2]。

> **贯穿示例「墨水台」**：AI 写作工作台（左侧栏：项目、草稿、素材库、回收站；中间编辑区；右侧可收起 AI 助手面板）。支持多账号切换，账号之间不能串数据；草稿有浏览器本地缓存（大 JSON 进 IndexedDB，小配置进 localStorage）。本篇用墨水台把「状态分类 → store 拆分与订阅 → key 设计与失效 → 账号隔离 → 持久化边界」走一遍。

## 先分类，再选工具：五种状态

状态混乱的根源几乎都是「把服务端状态当成客户端状态手动管理」：自己存一份接口返回的列表，再在 N 个地方手动刷新，最后没人说得清哪份是新的。所以第一步不是选库，而是回答：这段状态属于五类中的哪一类？

```
这段状态的值由服务端决定？
├─ 是 → 服务端状态 → TanStack Query（缓存、去重、失效都交给它）
└─ 否
   ├─ 刷新后应该还在、可分享、可后退？→ URL 状态（路由参数）
   ├─ 跨页面 / 跨组件共享的客户端状态？→ 全局 store（Zustand）
   ├─ 只属于一个表单 / 一个组件？→ 组件本地 state
   └─ 高频交互（拖拽位置、选中集、视口）？→ 独立 store 或 ref，默认不持久化
```

把墨水台里能数出来的状态全部过一遍这张表，产出如下盘点：

| 墨水台的状态 | 类别 | 放哪 | 判断依据 |
| --- | --- | --- | --- |
| 草稿列表、素材库、回收站内容 | 服务端状态 | TanStack Query | 值由服务端决定，要缓存去重与失效 |
| 当前草稿 id、侧栏选中项、列表筛选词 | URL 状态 | 路由参数 | 刷新还在、可分享、可后退 |
| AI 面板开合、右栏宽度、明暗主题 | 全局 UI | Zustand（小的可持久化） | 跨页面共享的客户端状态 |
| 续写默认模型、语气偏好 | 客户端配置 | Zustand + persist | 按账号不同，落 localStorage |
| 正在编辑的草稿大 JSON | 编辑器大对象 | localforage（IndexedDB） | 超出 localStorage 量级，见「持久化边界」 |
| 新建草稿表单的输入 | 组件本地 | `useState` | 生命周期等于组件 |
| SSE 流进行中的内容、拖拽位置 | 高频会话态 | store / ref，不持久化 | 换账号必须消失 |

判断：URL 能放就放 URL。列表筛选、tab、弹窗开合这类「刷新后应该还在」的状态放 URL，天然获得后退、分享、多标签一致性，一行持久化代码都不用写。open-ai-canvas 的团队空间就是 URL 状态：`/teams/:teamId` 前缀决定整个工作区上下文，带着团队前缀却不在团队上下文时由路由 loader 重定向（`web/src/router.tsx:351-358`、`web/src/router.tsx:199-216`）[1]。

对照 Java：TanStack Query 之于服务端状态 ≈ Spring Cache + `@CacheEvict`（缓存 + 声明式批量失效，失效按 key 前缀匹配）[1][4]；Zustand store ≈ 一个可持久化的会话级单例 bean，但没有容器管理的序列化，merge 校验要自己写；URL 参数 ≈ 页面间的显式契约。关键差异：前端缓存活着的时间是「用户开着页面」，不靠过期时间兜底，靠失效策略 [判断]。

## Zustand 与 TanStack Query 的分工

open-ai-canvas 的口径：接口返回的数据一律进 TanStack Query；跨页面客户端状态（语言、主题、模型渠道配置、创作偏好、画布 UI）进 Zustand；两者不混 [1]。

全局 Query 配置刻意保守（`web/src/lib/query-client.ts:3-11`）[1]：

- `staleTime: 30_000`：30 秒内不重发同一查询；
- `retry: false`：失败不自动重试，交给页面显式重试（重试建议编码在 `ApiError.retryable` 字段，见 data-fetching-and-api.md）；
- `refetchOnWindowFocus: false`：不靠窗口聚焦触发重发。

这相对默认值是显式收紧：TanStack Query 默认 `staleTime: 0`、`gcTime` 5 分钟、客户端失败自动重试 3 次 [8]。保守的理由可从局部覆盖反推：余额这类「不是页面心跳」的数据自己声明更长的 staleTime 并禁 focus 轮询，只在首次进入、显式事件或用户主动刷新时访问服务端（`web/src/hooks/use-wallet-balance.ts:6-8,39-46`）[1]。

规模参考：open-ai-canvas 有 20+ 个跨页 store，其中 13 个带持久化；纯内存 store 包括全局 Agent 面板状态、同步进度、登录弹窗开合——这类「换账号必须消失」的状态明确不持久化，换号时显式 reset（`web/src/lib/user-session.ts:102-103`）[1]。

## Zustand store 的拆分与订阅粒度

Zustand 里「store 就是 hook」，一个 store 可以装基础类型、对象、函数，组件不需要 Provider 就能用 [5]。拆分按领域，不按技术——墨水台拆成 `editor-prefs`（偏好，持久化）、`ai-panel`（面板与流状态，不持久化）、`theme`（主题，持久化）三个 store，而不是一个大 store 装一切：

| 信号 | 决策 | 选错的后果 |
| --- | --- | --- |
| 两个字段总是一起读、一起写（面板开合 + 宽度） | 同一 store，字段级 selector 订阅 | 拆太细：一次交互改两个 store，时序难对齐 |
| 生命周期不同（偏好要持久化，流内容换号即弃） | 必须拆开 | 混在一起：要么把易变状态也持久化，要么偏好跟着丢 |
| 一组字段只被一个页面读 | 留在页面本地 state，别进全局 | 进全局：无人共享的状态污染账号切换的 reset 清单 |

订阅粒度决定重渲染范围。selector 的语义是「选中的那片状态变了，消费它的组件才重渲染」[5]：

```tsx
// 反例：整店订阅——面板里任何字段变化，这个组件都跟着渲染
const store = useAiPanelStore();

// 正确：单字段 selector
const panelOpen = useAiPanelStore((s) => s.panelOpen);

// 正确：派生的数组 / 对象要用 useShallow 包一层
const openStreamIds = useAiPanelStore(useShallow((s) => Object.keys(s.streams)));
```

为什么第三行必须包 `useShallow`：selector 结果按 `Object.is` 判断是否变化 [6]，而 `Object.keys(...)` 每次都返回新数组引用，内容没变也会触发重渲染；`useShallow` 改用浅比较，内容一致就不渲染 [6]。基础类型字段（布尔、字符串）用单字段 selector 就够，不需要包。

判断：store 里存函数（action）不算「状态膨胀」，它让组件不必自己拼 setState；真正的信号是「这个 store 的字段被几类不相关的组件读」——超过两类就该拆或改用 selector 精确订阅。渲染成本怎么量化见 performance-method.md。

持久化 store 的最小模板（墨水台编辑器偏好，可直接照抄结构）：

```ts
// stores/use-editor-prefs-store.ts
interface EditorPrefsState {
  fontFamily: "serif" | "sans";
  fontSize: number;
  autoContinue: boolean;
  setFontSize: (n: number) => void;
}

export const useEditorPrefs = create<EditorPrefsState>()(
  persist(
    (set) => ({
      fontFamily: "serif", fontSize: 16, autoContinue: true,
      setFontSize: (n) => set({ fontSize: n }),
    }),
    {
      name: `inkdesk:prefs:${currentScope()}`, // 键带用户 scope：账号隔离的第一道墙 [1]
      version: 2,                              // 结构变更时 +1，旧数据交给 migrate [3]
      // 只持久化数据字段，action 留在内存
      partialize: (s) => ({ fontFamily: s.fontFamily, fontSize: s.fontSize, autoContinue: s.autoContinue }),
      merge: (persisted, current) => {
        // 持久化数据当「用户可篡改的外部输入」逐字段校验回退 [1][3]；
        // 默认 merge 是浅展开合并，嵌套对象会被整体替换，有嵌套结构时必须自定义 [3]
        const p = persisted as Partial<Omit<EditorPrefsState, "setFontSize">>;
        return {
          ...current, ...p,
          fontSize: typeof p.fontSize === "number" && p.fontSize >= 12 && p.fontSize <= 32 ? p.fontSize : current.fontSize,
          fontFamily: p.fontFamily === "serif" || p.fontFamily === "sans" ? p.fontFamily : current.fontFamily,
        };
      },
    },
  ),
);
```

不该这么做：不要用 Zustand 存接口数据再手动写「刷新函数」——那等于重新实现一遍 Query 的缓存与去重，还没有 loading 状态机。反方向也要警惕：把 Query 的 `data` 拷贝进 store 长期持有，拷贝那一刻它就开始陈旧 [判断]。

## query key 组织

**问题**：key 写散了，失效就是灾难——你得记得每一个字符串变体。

先看官方对 key 本身的规则 [7]：顶层必须是数组；内容是可 JSON 序列化的字符串、数字、对象；哈希是确定性的——**对象里键的顺序无关**（`["assets", { page, tag }]` 和 `["assets", { tag, page }]` 是同一个 key），**数组元素的顺序有意义**（换序就是不同 key）；查询函数里用到的、会变的变量都必须进 key，变量一变自动重取。

做法：每个领域一个 key 工厂对象，数组前缀分层。墨水台草稿域的工厂带 userId（原因见下节）：

```ts
export const draftKeys = {
  all:    (userId: string) => ["drafts", userId] as const,
  list:   (userId: string, folder: string) => [...draftKeys.all(userId), "list", folder] as const,
  detail: (userId: string, draftId: string) => [...draftKeys.all(userId), "detail", draftId] as const,
};
// 「移入回收站」成功后 invalidateQueries(draftKeys.all(userId))：列表与详情整组失效
```

open-ai-canvas 的同构做法 [1]：`teamKeys` / `dramaKeys` 都以 `["teams", userId, ...]` 或领域前缀开头，支持按前缀整组失效（`web/src/lib/team-query-keys.ts:1-7`）；`episodes` 故意不带 episodeId，插入 / 删除一集时整组失效（`web/src/lib/drama/drama-query-keys.ts:5-15`）；需要的维度在 key 里追加（`walletBalanceQueryKey(userId)` 在团队空间时追加 `workspaceTeamId`，`web/src/hooks/use-wallet-balance.ts:8`）。失效的前缀匹配、`exact`、predicate 三种写法见官方 invalidation 文档 [4]。

失效策略三种，都不靠定时器猜测（`invalidateQueries` 全仓 103 处）[1]：

1. 事件驱动：监听 `wallet:updated` 自定义事件，命中即失效对应 key（`use-wallet-balance.ts:39-46`）；
2. 状态跃迁驱动：任务「制作中 → 完成」跃迁时精准失效 cast / extras / takes 等多组 key，并带 `cancelRefetch: false` 防抖（`web/src/hooks/use-drama-cast.ts:29-35`）；
3. 条件轮询：`refetchInterval: active ? 12_000 : false`——只在有运行中任务时 12 秒轮询（`use-drama-cast.ts:21`）。

判断：key 里带不带 userId 是个分水岭。open-ai-canvas 选择不带（避免所有 hook 签名膨胀），前提是传输层有会话断言、且身份变化时 `appQueryClient.clear()`（下节）；墨水台没有这层保障，所以把 userId 放进 key——多写一个参数，换来的隔离是机械成立的。两者只能选一，都不做就是串号。

## 账号切换隔离：在传输层统一断言

**问题**：用户切账号后，旧账号的慢响应回来写进新账号的缓存或状态。JS 单线程也会有「竞态写」——因为响应是异步的。这类 bug 的特点是低频、难复现、后果严重（看到别人的数据）。

open-ai-canvas 的答案是三层，全部收敛在一处，而不是散在每个调用点 [1]：

1. **会话版本 + AbortController**：模块级单例保存 `sessionVersion`（单调递增）与会话 signal。`captureUserSession()` 在请求前取快照 `{userId, scope, version, signal}`，`assertCurrentUserSession()` 在响应到达后校验版本与 abort 状态，不符抛 `AbortError`（`web/src/lib/user-scope.ts:88-97`）。
2. **传输层唯一消费方**：`sendWithSession` 是唯一消费断言的地方——请求头写 `X-Canvas-Expected-User`（服务端也能校验），会话 signal 与请求 signal 任一 abort 都取消请求，响应和错误两条路径都先 assert 再放行（`web/src/services/api/request.ts:143-175`）。
3. **存储侧守卫**：持久化键全部带 `user:<scope>` 前缀（`web/src/lib/user-scope.ts:140-142`），且账号切换的临界区里禁止落盘旧账号数据（suppression 检查）；身份变化时 `appQueryClient.clear()`，并把各 store 显式重置为目标账号的空状态——代码注释原话「Zustand 在目标 scope 没有快照时会保留旧内存，必须显式恢复该 scope 的空状态」，否则新账号会看到旧账号画布（`web/src/lib/user-session.ts:66-67,127-132`）[1]。

跨标签场景：storage 事件只在**其他**标签页触发，做出改动的那个标签自己收不到 [12]。所以本标签被动监听 `storage` / `focus` / `pageshow`，发现别的标签换了账号时，只置 `sessionInvalidated` 让旧请求失效，不接管它的内存数据（`user-scope.ts:37-71`）[1]——事件语义决定了「发现」只能靠监听，「接管」必须靠本标签自己的会话状态。

对照 Java：等价于把「请求所属用户」的校验从每个 service 方法上移到过滤器 + ThreadLocal 上下文，再加一个乐观锁版本号；差别是 JS 没有线程绑定，用「代数计数 + AbortSignal」实现同样的拦截 [1]。

不该这么做：不要在每个 hook 里手动传 userId 再到处 if 判断——签名膨胀且必有漏网；断言点必须只有一个（传输层），key 里的 userId 是缓存隔离，替代不了传输层断言。也不要只清 Query 不清 store：Zustand 的内存残留是另一个独立漏洞面。

墨水台的切换序列（把三层收敛成可执行清单，顺序不能乱）：

1. 用户点「切换账号」，进入临界区：置 switching 标记，落盘守卫生效——此后旧账号数据禁止写入任何持久化键 [1]；
2. 新会话建立：会话版本 +1，旧会话 AbortController abort——所有在途请求的响应回来时被断言拒绝、抛 AbortError [1]；
3. `queryClient.clear()`：Query 缓存整体清空，不留旧账号条目 [1]；
4. 逐个 reset 不持久化的 store（AI 面板、流内容、弹窗）到空状态；
5. 持久化 store 换读新 scope 的键（键带 `user:<scope>` 前缀）；目标 scope 没有快照时显式恢复空状态，不保留旧内存 [1]；
6. 校正 URL 上下文（如退出团队空间前缀），最后才触发导航渲染。

## 持久化边界：localStorage vs IndexedDB

**问题**：localStorage 是同步 API，键和值都是 UTF-16 字符串，没有过期时间、按协议+源隔离 [9]；Web Storage 每源配额约 10 MiB（两个存储各 5 MiB），超限直接抛 `QuotaExceededError` [11]。放大对象进去会阻塞主线程甚至写爆配额。

IndexedDB 是另一极：面向「大量结构化数据」的客户端存储，可以存对象和文件 / Blob，API 异步不阻塞、带事务模型、同样受同源策略约束 [10]。

墨水台按数据形态分流：

| 数据 | 去处 | 理由 |
| --- | --- | --- |
| 主题、语言、面板开合、续写偏好 | localStorage（persist 中间件默认存储 [3]） | 小 JSON，同步读写，启动即用 [1] |
| 草稿全集、素材库元数据、图片二进制 | IndexedDB（localforage 封装）[1] | 结构化大对象与 Blob，异步不阻塞 [10] |
| 崩溃快速恢复 journal | localStorage，但限制在几百 KB | 恢复要快，又要给 IndexedDB 让配额（canvas：画布本体走 localforage，localStorage 只放 ≤450KB journal，`web/src/stores/canvas/use-canvas-store.ts:117`）[1] |
| 会话内存态（弹窗开合、进行中的流） | 不持久化 | 换账号必须消失 [1] |

两个部署侧事实要计入设计：一是存储压力下浏览器按 LRU 逐出**整个源**的数据（IndexedDB 和其他存储一起删，不会删一半），`navigator.storage.persist()` 可以申请豁免，Safari 还会对 7 天无交互的源主动清除脚本写入的数据 [11]——所以「本地缓存」不能当作可靠存档，服务端才是权威副本；二是配额超限是抛异常而不是静默截断，写入要有 `try/catch` 和降级路径 [11]。

open-ai-canvas 的两个容易漏掉的细节 [1]：

- **持久化数据是「用户可篡改的外部输入」**：主题 store 恢复时对坏值回退，避免 `canvasThemes[非法值]` 直接崩溃（`web/src/stores/use-theme-store.ts:16-30`）——和反序列化外部 JSON 同级对待。persist 中间件本身不提供运行时校验（JSON.parse/stringify 直进直出 [3]），merge 钩子就是做这层校验的地方；默认 merge 是浅展开合并，嵌套对象会被整体替换，必要时自定义深合并 [3]。
- **「本地缓存成功」≠「服务端持久化成功」**：直传失败只落本地的图片用 `pendingRemoteUpload` 标记区分，UI 不得把这种结果说成已保存（`web/src/services/image-storage.ts:20-25`）[1]。

判断：会话内存态不要持久化。持久化面越大，账号隔离的证明责任越大——open-ai-canvas 给「换号必须消失」的状态一律不 persist，是刻意的收窄。

墨水台草稿大对象（IndexedDB）的读写路径，三条都要设计：

- **打开**：服务端权威版本进 Query 缓存并渲染；localforage 里同 draftId 的本地副本只用来比较时间戳和在服务端不可达时兜底渲染——此时 UI 标注「本地缓存」，不能装作已同步 [判断]；
- **编辑中**：输入防抖写 localforage + 小摘要 journal 进 localStorage（canvas：画布本体走 localforage、localStorage 只放 ≤450KB journal 的同款分工 [1]）；服务端保存是写路径，失败上抛（见 data-fetching-and-api.md）；
- **关闭 / 切稿**：flush 未落盘增量再关编辑器；「本地已写入」与「服务端已持久化」是两种状态，canvas 用 `pendingRemoteUpload` 标记做同类区分（`web/src/services/image-storage.ts:20-25`）[1]。

## 常见错误与反例

| 错误写法 | 为什么错 | 正确写法 |
| --- | --- | --- |
| 把 Query 的 `data` 拷进 store | 拷贝那一刻开始陈旧，两份真相 [判断] | 同一组件直接 `useQuery` 同一 key |
| `const s = useStore()` 整店订阅 | 任何字段变都连带渲染 | 字段级 selector；派生数组/对象加 `useShallow` [6] |
| 草稿大 JSON persist 进 localStorage | 同步序列化阻塞主线程，撞 10 MiB 配额 [9][11] | localforage 存大对象，`partialize` 只持久化偏好字段 [3] |
| key 不含 userId 又没有会话断言 | 切号后晚到响应写错缓存 | 二选一：key 带 userId，或传输层断言 + `clear()` [1] |
| 恢复持久化状态时直接 `JSON.parse` 使用 | 坏值让 `canvasThemes[非法值]` 式崩溃 | merge / onRehydrateStorage 里校验回退 [3][1] |
| 把「已写入 IndexedDB」当「已保存」 | 存储压力下整源数据可被逐出 [11] | UI 区分本地缓存与云端持久化状态 [1] |

## 来源

- [1] [oss] ddcat-ai/open-ai-canvas（MIT），`web/` 目录，commit `037b58332f972d37f3d37f5ac29c629d664079d4`；文中 `web/src/...:行号` 均指该 commit 的文件位置。
- [2] `ddcat-ai/open-ai-canvas`（MIT）的 React 前端实现，commit `037b58332f972d37f3d37f5ac29c629d664079d4`：https://github.com/ddcat-ai/open-ai-canvas/tree/037b58332f972d37f3d37f5ac29c629d664079d4。
- [3] [doc] Zustand persist middleware（name / storage / partialize / merge / rehydrate / version / migrate / createJSONStorage）：https://zustand.docs.pmnd.rs/reference/middlewares/persist
- [4] [doc] TanStack Query — Query Invalidation（前缀匹配 / exact / predicate）：https://tanstack.com/query/latest/docs/framework/react/guides/query-invalidation
- [5] [doc] Zustand — Getting Started（store 即 hook、无 Provider、selector 触发重渲染的语义）：https://zustand.docs.pmnd.rs/learn/getting-started/introduction
- [6] [doc] Zustand — Preventing re-renders with useShallow（Object.is 比较与新数组引用问题）：https://zustand.docs.pmnd.rs/learn/guides/prevent-rerenders-with-use-shallow
- [7] [doc] TanStack Query — Query Keys（数组结构、确定性哈希、对象键序无关、数组顺序有意义、变量进 key）：https://tanstack.com/query/latest/docs/framework/react/guides/query-keys
- [8] [doc] TanStack Query — useQuery reference（staleTime 0 / gcTime 5 分钟 / 客户端 retry 3 等默认值）：https://tanstack.com/query/latest/docs/framework/react/reference/useQuery
- [9] [doc] MDN — Window.localStorage（UTF-16 字符串、无过期、协议+源隔离）：https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage
- [10] [doc] MDN — IndexedDB API（大量结构化数据与文件/Blob、异步、事务、同源）：https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API
- [11] [doc] MDN — Browser storage quotas and eviction criteria（Web Storage 10 MiB 配额、QuotaExceededError、LRU 整源逐出、persistent storage、Safari 7 天清除）：https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria
- [12] [doc] MDN — Window storage event（事件在其他同源标签触发、改动方自己收不到）：https://developer.mozilla.org/en-US/docs/Web/API/Window/storage_event
