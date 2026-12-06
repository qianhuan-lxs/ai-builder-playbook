---
name: playbook-frontend-react
description: React + TypeScript 前端工程手册：目录分层与依赖方向、状态管理（Zustand / TanStack Query）、数据请求与缓存、SSE 流式与断线续传、前端性能、前端测试与交付前验证、编码规范与代码预算（组件 / 文件 / 函数 / hook 的规模上限、TypeScript 与 ESLint 开关）、Ant Design 实战（主题 token、表单、表格、弹窗）、Java 工程师转前端学习路线。适用于新建 React 前端项目、接手陌生前端项目、组件设计、排查状态串号或性能问题、前端工程化选型、定 lint 基线或争论「组件该不该超过多少行」、用 Ant Design 写业务代码。做法有官方文档和公开项目代码（带 commit）作证据。
---

# React 前端工程手册

面向有后端经验（尤其 Java）、React / TypeScript 入门水平的工程师：先讲问题与取舍，再讲操作。做法与证据来自官方文档，以及开源工作台 ddcat-ai/open-ai-canvas（MIT，commit `037b5833`）的代码；各 reference 用 `路径:行号` 标注代码出处。贯穿示例是一个假想的 AI 写作工作台「墨水台」。

## 什么时候用

- 新建 React + TypeScript 前端项目：定目录结构、API 封装、状态方案
- 接手陌生前端项目：快速摸清分层、依赖方向和真实约定
- 排查状态问题：账号串数据、缓存不失效、旧响应覆盖新状态
- 排查性能问题：首屏慢、导航闪加载态、列表卡顿
- 前端测试与交付前验证策略
- 定编码规范与代码预算：组件、文件、函数、hook 的规模上限，TypeScript / ESLint 开关，每个数字的出处
- 用 Ant Design 写业务代码：主题 token、`Form`、`Table`、弹窗的正确用法、弃用 API 与样式覆盖纪律
- Java 工程师转前端：学习路线与心智模型对照

## 工作流（按场景选路）

1. **接手项目**：先用 `references/architecture-and-layering.md` 的 rg 核查命令摸清分层与依赖方向，再读业务代码——不要凭目录名猜约定。
2. **新建项目**：先定 API 封装与错误合同（`references/data-fetching-and-api.md`），再定状态归属（`references/state-management.md`），最后建目录。顺序反了通常返工：错误合同决定 api 模块签名，状态归属决定目录。
3. **状态问题**：走 `references/state-management.md` 的状态分类决策树，先确认状态属于五类中的哪一类，再选工具。
4. **性能问题**：先测量（`references/performance-method.md`），再按场景选手段；不要凭感觉优化。
5. **需要浏览器原理或工程化选型**（构建、SSR、微前端、安全、可访问性）：读 `references/browser-and-rendering.md`、`references/engineering-landscape.md`。
6. **交付前**：按 `references/testing-and-verification.md` 定验证策略，再跑命令。
7. **写或改组件前**：文件已经超出 `references/coding-standards.md` 的预算时先拆再改，并按该篇「拆分动作的顺序」做；用 Ant Design 时对照 `references/antd-in-practice.md` 的反例与 `rg` 检查，别凭印象写。

React / TypeScript 基础不熟：先读 `references/react-learning-path.md` 建立心智模型，再回来按上面的流程干活。给团队定规范时，先读 `references/coding-standards.md` 第一节：公开风格指南里没有「组件不超过 600 行」这类规定，预算表的数字要么有出处、要么标了「判断」，按自己团队的代码形态调整后写进仓库约定。

## References

| 文件 | 何时读 |
| --- | --- |
| `references/architecture-and-layering.md` | 接手项目摸分层、新建项目定目录；核查依赖方向违例的 rg 命令；Provider 装配顺序；路由组织与三层懒加载 |
| `references/state-management.md` | 决定一段状态放哪；Zustand 与 TanStack Query 的分工；query key 组织与失效策略；账号切换隔离；localStorage 与 IndexedDB 边界 |
| `references/data-fetching-and-api.md` | 封装唯一 HTTP 入口与错误合同；处理 HTTP 200 但业务失败；AbortSignal 取消；SSE 游标与断线续传；写路径失败处理 |
| `references/testing-and-verification.md` | 定测试分层：各层测什么、用什么工具（Testing Library / Vitest / Playwright / bun test）；Mock 网络与 SSE；什么进 CI；交付前验证清单 |
| `references/react-learning-path.md` | Java 工程师补 React / TypeScript：心智模型对照表、官方文档路线、每阶段自测题 |
| `references/performance-method.md` | 出现性能问题先读：怎么测量、怎么定位瓶颈，避免无依据优化 |
| `references/browser-and-rendering.md` | 需要浏览器渲染原理、事件循环、缓存机制支撑判断时读 |
| `references/engineering-landscape.md` | 做构建工具、SSR、微前端、安全、可访问性等工程化选型时读 |
| `references/coding-standards.md` | 定组件 / 文件 / 函数 / hook 的行数与复杂度预算、TS 严格开关与 ESLint 配置；每个数字标出处或判断；含 700 行组件的拆分贯穿示例 |
| `references/antd-in-practice.md` | 写 antd 业务代码前读：主题 token 唯一入口、`App.useApp()` 反馈实例、`Form` / `Table` 大数据做法、弃用 API 与迁移清单、样式覆盖白名单、故障速查 |
