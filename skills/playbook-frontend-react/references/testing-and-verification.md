# 前端测试与交付前验证

> 代码证据基于 `ddcat-ai/open-ai-canvas`（MIT）commit `037b58332f972d37f3d37f5ac29c629d664079d4`；文中 `路径:行号` 只对该 commit 有效。完整拆解见案例 [4]。

> **贯穿示例「墨水台」**：AI 写作工作台（编辑区 + 左侧草稿列表 + 右侧 AI 续写面板）。本篇用墨水台回答三个问题：每一层测试各防什么、Mock 网络与 SSE 流怎么造、交付前按什么清单验证。示例代码是说明性骨架，按核对时的 Testing Library / Vitest / Playwright 官方文档 API 写成。

## 测试分层：每层防什么、不防什么

**问题**：前端测试常走两个极端——只靠手点（不可重复、不可回归），或追求覆盖率数字（维护成本爆炸）。先想清楚每层防什么，再决定写多少。

| 层 | 测什么 | 不测什么 | 工具 | 墨水台的例子 |
| --- | --- | --- | --- | --- |
| 类型闸门 | 类型合同：api 返回类型、props 形状 | 运行时行为 | `tsc --noEmit` 进 build 第一步 [1] | `saveDraft(draft)` 改签名后所有调用点编译报错 |
| 纯函数单测 | 算法与协议数学 | DOM、网络 | Vitest / bun test [7] | SSE 游标推进、字数统计、信封解包分支 |
| 组件 / DOM 测试 | 用户可见的交互与状态 | 组件内部 state、子组件实现 [5] | Testing Library 或 bun test + happy-dom | 草稿卡片点击回调、AI 面板开合的 `aria-*` 状态 |
| hook / 服务端状态 | loading / error / data 三态与失效 | 真实后端返回值 | `renderHook` + 独立 QueryClient [11] | 草稿列表失败后展示重试按钮 |
| 端到端 | 关键路径冒烟 | 样式细节、全量回归 | Playwright [9] | 登录 → 打开草稿 → 点「AI 续写」→ 流式文字出现 |
| 源码断言锁 | 退场 API 不复发 | 首次引入的 bug | 读源码文本断言 [1] | 面板必须用 `AppModal` 不用 `Drawer` |

open-ai-canvas 的分层（561 个测试文件）[1]：`build` 第一步是 `tsc --noEmit`（`web/package.json:8`）；`pretest` 先跑 8 个固定回归测试；组件 / DOM 测试用 bun test + happy-dom 手动注入全局；另有静态标记测试与源码断言锁。

判断：这份清单里没有 E2E 与视觉回归——不是不需要，而是组件级测试在该仓库已覆盖主要回归面；要不要补 E2E 由「回归成本 vs 工具链成本」决定。墨水台有真实登录态和 SSE 长连接，这两条手点最烦也最容易漏，值得用 E2E 锁住。

## 运行环境选型

runner 与 DOM 环境是两件事，分开选：

| 决策 | 选项 A | 选项 B | 判断依据 |
| --- | --- | --- | --- |
| runner | Vitest（Vite 生态同构，配置复用 [7]） | bun test（启动最快，无 Jest/Testing Library 生态 [1][3]） | 已是 Vite 项目、团队要 Testing Library → Vitest；存量 bun 项目继续 bun test |
| DOM 环境 | jsdom（兼容面广） | happy-dom（官方口径「比 jsdom 快但缺部分 API」[8]） | 组件只用常见 DOM API → happy-dom；用到生僻 API 再换 jsdom |

Vitest 默认环境是 node（没有 `window`），要全局配 `test.environment: "happy-dom"` 或在单文件头加 `// @vitest-environment jsdom` 注释 [8]。open-ai-canvas 选了 bun test + 手动装配 happy-dom 全局（`new Window(...)` 后逐项 `Object.defineProperty` 到 `globalThis`，`afterAll` 恢复，并设 `IS_REACT_ACT_ENVIRONMENT: true` 后动态 `import("react-dom/client")` 配合 `act` 渲染，`web/test/ecommerce-creative-ui.test.tsx:2-56`）[1]。判断：这套手搓装配适合「已有大量 happy-dom 测试、追求启动速度」的存量项目；新项目直接用 Testing Library 更省事——机制相同（合成 DOM + act），查询 API 更好用。

## 组件测试：Testing Library 最小示例

原则一句话：测试越贴近用户的使用方式，给的信心越多；查询优先用可访问角色和名称（`getByRole`），不测内部 state、内部方法、生命周期——这样重构组件不会弄断测试 [5]。

```tsx
// test/draft-card.test.tsx
import { render, screen, fireEvent } from "@testing-library/react";
import { DraftCard } from "@/pages/drafts/components/draft-card";

test("点击卡片打开草稿；菜单里「移入回收站」触发回调", () => {
  const onOpen = vi.fn();
  const onTrash = vi.fn();
  render(<DraftCard title="第一章 初稿" onOpen={onOpen} onTrash={onTrash} />);

  fireEvent.click(screen.getByRole("button", { name: "第一章 初稿" }));
  expect(onOpen).toHaveBeenCalledWith(expect.any(String));

  fireEvent.click(screen.getByRole("menuitem", { name: "移入回收站" }));
  expect(onTrash).toHaveBeenCalledTimes(1);
});
```

要点：

- 用 `getByRole + name` 定位，等于替用户问「这个按钮叫什么」；文案改动会失败，而 DOM 结构重构不会 [5]；
- `cleanup`（卸载 render 出的组件树）在测试框架提供全局 `afterEach` 时自动执行，不用手写 [6]；
- 组件依赖 Provider（QueryClient、主题）时，用 `render` 的 `wrapper` 选项包一层，封装成项目统一的 `renderWithProviders` [6]；
- `screen.getByText` 只用于实在没有角色的元素；全文用 `getByRole` 优先。

## hook 与纯函数：墨水台的游标数学

纯函数不需要 DOM 环境，直接测；这是投入产出最高的一层：

```ts
import { describe, expect, test } from "vitest";
import { nextCursor } from "@/lib/continuation-cursor";

test("游标只接受连续递增的 seq；丢号不推进", () => {
  expect(nextCursor(0, 1)).toBe(1);
  expect(nextCursor(1, 3)).toBe(1); // 丢号：保持原游标，交由重放补齐
});
```

带服务端状态的 hook，用官方测试指南的做法 [11]：每个测试**新建一个 QueryClient**（共享客户端会把缓存状态泄漏进下一个测试，除非每次清空且禁止并行）；测试客户端里 `retry: false`（默认三次指数退避会让错误用例超时，重试默认值见 data-fetching-and-api.md）；断言等 `isSuccess` / `isError` 而不是 sleep。

```tsx
function renderHookWithClient(hook: () => unknown) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderHook(hook, { wrapper: ({ children }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )});
}

test("草稿列表失败时暴露 error 供页面重试", async () => {
  vi.mock("@/services/api/drafts", () => ({
    listDrafts: vi.fn().mockRejectedValue(new ApiError({ code: 5001, reason: "DRAFT_LOCKED" })),
  }));
  const { result } = renderHookWithClient(() => useDraftList("all"));
  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(result.current.error).toMatchObject({ reason: "DRAFT_LOCKED" });
});
```

`vi.mock` 替换整个 api 模块属于 Vitest 的模块 mock 能力（函数、模块、定时器、请求都有对应设施 [7]）。

## Mock 网络与 SSE：mock 在哪一层

| mock 层 | 手段 | 适用 | 风险 |
| --- | --- | --- | --- |
| 函数层：替换 api 模块 | `vi.mock` [7] | hook / 组件测试，不关心协议 | 假函数签名与真实函数漂移，靠类型对齐 |
| 网络层：拦截 HTTP | nock（Query 官方指南用例）或 MSW（指南文末给出的替代路线）[11] | 要测信封解包、`ApiError` 分类本身 | 拦截规则要和真实代理行为一致 |
| 传输层：真服务 | 本地 stub 后端 | E2E 冒烟 | 慢、环境敏感 |

判断：信封解包和错误分类是请求层的核心合同，值得在**网络层**mock 一次（拦截 `GET /api/drafts` 返回 `{code: 5001, reason: ...}`，断言抛出的 `ApiError.reason` 正确）；组件与 hook 测试一律用**函数层** mock，别为了测一个按钮去配 HTTP 拦截。

SSE 的 mock 不在 socket 层：把「事件 → 状态」的纯函数（游标推进、增量拼接）抽出来直接测（上节）；组件测试注入假 source，按脚本回放事件；E2E 才走真流。

```ts
// test/fake-continuation.ts —— 组件测试里的假流，回放带游标的事件序列
export function fakeContinuationSource(script: DeltaEvent[][]) {
  let round = 0;
  return {
    open(onDelta: (e: DeltaEvent) => void) {
      script[round++]?.forEach(onDelta); // 第 1 次连接给前半段，模拟断线后第 2 次从续传点接着放
    },
  };
}
```

回放脚本要覆盖三件事：正常增量、**丢号帧**（断言渲染层丢弃不拼错）、**断线续传**（第二段从上次游标接着放）。这三个用例锁住了 data-fetching-and-api.md 里整条 SSE 合同。

## 「源码断言锁」的用途与局限

有些约定很难用行为测试表达——「这个面板必须用 AdminModal 而不是 Drawer」「图片上传必须走统一函数」。行为写不出来，就在文本层锁住：`Bun.file(...).text()` 读源码，断言「包含 `<AdminModal`」「不包含 `<Drawer`」，`compactSource` 先压空白再比对降低格式化误伤（`web/test/admin-ui-regressions.test.ts:7-56`）[1]。它把 code review 结论变成可执行检查，防「复发」不防「首次引入」。

局限 [1][判断]：只验证文本形态不验证行为（等价包装组件会误报）；对格式敏感；锁越多重构越痛，只锁「退场 API」级别的高价值锚点。数量纪律比写法重要：锁超过两屏，说明它在替代类型检查和运行时测试。

## 端到端：Playwright 只锁关键路径

```ts
import { test, expect } from "@playwright/test";

test("登录后打开草稿，AI 续写流式出现", async ({ page }) => {
  await page.goto("/drafts/d1");
  await page.getByRole("button", { name: "AI 续写" }).click();
  await expect(page.getByTestId("editor-body")).toContainText("他推开门", { timeout: 10_000 });
});
```

Playwright 的价值在两件事 [9]：动作前自动等待元素可操作（不用手写 sleep）；`expect` 的 web-first 断言会重试直到条件满足，天然抗抖动。最佳实践 [10]：每个测试用自己的 localStorage / session / cookie，测试间完全隔离；只验证用户可见行为，不依赖 CSS class 和函数名；第三方依赖用 `page.route` mock；定位器优先 `getByRole` 这类贴近用户视角的形式，DOM 结构变了测试不跟着断。

E2E 写多少：墨水台只锁三条手点最贵的路径——登录进工作台、新建草稿到 AI 续写出字、草稿进回收站再恢复。判断：E2E 的成本在环境与数据准备，不在断言；一个用例横跨 6 个页面不如三个单页用例好定位。

## 什么进 CI，什么只在本机

| 检查 | 进 CI | 理由 |
| --- | --- | --- |
| `tsc --noEmit`（含在 build 里） | 必须 | 秒级成本，防合同破坏，收益最大 [1] |
| 单元 + 组件 + hook 测试 | 必须 | 分钟级、确定性结果 |
| lint 闸门 | 必须 | 退场 API 防复发（canvas 的 lint 自我定位「不是风格检查」，`web/eslint.config.js:3` [1]） |
| E2E 冒烟（3-5 条） | 推荐少量 | 慢且受环境影响；Playwright 支持 CI 运行与 trace 排查 [10] |
| 全量 E2E、视觉回归 | 定时任务或仅本地 | 误报率高，阻塞合并得不偿失 |

## 交付前验证清单

open-ai-canvas 的口径 [1]（以下命令按脚本定义核对，撰稿时未执行 [2]）：`bun run build` = `tsc --noEmit && vite build`，是交付最低门槛；`bun run lint` 只是退场 API 闸门；`bun test`，`pretest` 先跑固定回归集。

墨水台的等价清单，逐项打勾：

- [ ] `tsc --noEmit` 过（或直接 `bun run build` / `vitest run` 前置）；
- [ ] 单元 + 组件 + hook 测试全绿，新增测试覆盖了本次改动的错误分支而不只是成功分支；
- [ ] lint 闸门过；
- [ ] 关键路由浏览器过一遍：明暗主题、空态、AI 面板开合、SSE 中途切页无残留——UI 变更只有静态阅读时，如实说明，不写成已运行验证 [判断]；
- [ ] 交付说明列出哪些执行了、哪些只静态核对。

迁移到任何项目的三个不变量：「类型进构建闸门」「lint 只做防复发闸门」「推送前跑一次全量测试」；runner、目录、是否上 Testing Library 按团队现状定。

与 react-learning-path.md 的分工：那篇管「学什么、按什么顺序学」，本篇管「改完怎么验证」；两篇共享同一条判断——验证必须针对真实实现，独立 HTML 或静态仿制页面不能作为通过的依据。

## 来源

- [1] [oss] ddcat-ai/open-ai-canvas（MIT），`web/` 目录，commit `037b58332f972d37f3d37f5ac29c629d664079d4`；文中 `web/src|web/test/...:行号` 均指该 commit 的文件位置。
- [2] [exp] 本文件撰稿时未执行 `bun test` / `bun run build`，仅核对了 `web/package.json` 脚本定义与测试源码文本；复现步骤：clone 仓库至上述 commit 后运行 `cd web && bun install && bun test`。
- [3] [doc] Bun test runner（Jest 兼容、mock、DOM 测试）：https://bun.com/docs/cli/test
- [4] `ddcat-ai/open-ai-canvas`（MIT）的 React 前端实现，commit `037b58332f972d37f3d37f5ac29c629d664079d4`：https://github.com/ddcat-ai/open-ai-canvas/tree/037b58332f972d37f3d37f5ac29c629d664079d4。
- [5] [doc] Testing Library 文档索引：https://testing-library.com/docs/ —— 支撑「测试越贴近用户使用方式信心越多」「查询优先可访问角色」「不测内部 state 与实现细节」。
- [6] [doc] React Testing Library API：https://testing-library.com/docs/react-testing-library/api —— 支撑 render 的 wrapper 选项、cleanup 随全局 afterEach 自动执行、renderHook。
- [7] [doc] Vitest — Getting Started：https://vitest.dev/guide/ —— 支撑 Vitest 配置复用、mock 能力面（函数、模块、定时器、请求）、`vitest run`。
- [8] [doc] Vitest — Test Environment：https://vitest.dev/guide/environment —— 支撑默认 node 环境、happy-dom「快但缺部分 API」、`@vitest-environment` 单文件注释。
- [9] [doc] Playwright — Writing tests：https://playwright.dev/docs/writing-tests —— 支撑 test/expect 结构、getByRole 定位、动作前自动等待、web-first 断言重试。
- [10] [doc] Playwright — Best Practices：https://playwright.dev/docs/best-practices —— 支撑每测试独立存储/数据、只验用户可见行为、`page.route` mock 第三方、定位器抗 DOM 变化、CI 运行。
- [11] [doc] TanStack Query — Testing：https://tanstack.com/query/latest/docs/framework/react/guides/testing —— 支撑每测试新建 QueryClient、测试配置 `retry: false`、nock 拦截与 MSW 替代路线、`waitFor` 等状态断言。
