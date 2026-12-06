---
name: playbook-data-experiments
description: 数据埋点体系、指标建模与 AB 实验的工程手册。何时用：设计埋点与事件模型（谁 / 做了什么 / 何时 / 何地 / 上下文）、写 Tracking Plan、设计采集 SDK 与数据上报链路（批量、sendBeacon、失败重试、采样）、用 traceId 串联前后端全链路、定义或对齐指标口径（原子指标、维度建模、数据仓库分层、指标治理）、做 AB 测试或解读实验结果（OEC、实验单位、样本量、显著性、SRM、多重检验、辛普森悖论、学习效应）、选型或自研实验平台（分层分流、指标计算、开源 vs 第三方）。适合有后端经验、转向 AI-Builder 岗位的工程师做增长分析与数据基建。
---

# playbook-data-experiments：埋点、指标与实验

数据驱动的改动分三类事，先分清再动手，不要混在一个问题里：

| 类别 | 核心问题 | 失败的样子 |
| --- | --- | --- |
| 埋点 | 采什么、怎么采、怎么传 | 数据到了但口径没人认；关键页面卸载时数据丢了 |
| 指标 | 怎么定义、怎么算 | 同一个"转化率"三个报表三个值；实验判读口径和数据看板不一致 |
| 实验 | 怎么分流、怎么算、怎么决策 | 没算样本量就开跑；SRM 没查就宣布显著；每个需求一条独立分流把流量切碎 |

## 判断流程

1. **要加埋点**：先写 Tracking Plan（事件、属性、类型、触发时机），评审通过再写代码。事件模型、采集端选择、上报传输、管道与 QA → 读 [references/event-tracking-design.md](references/event-tracking-design.md)。
2. **要定义或对齐指标**：先找有没有唯一定义（原子指标 + 维度 + 时间窗），没有就先立口径再讨论数字。维度建模、数仓分层、口径治理 → 读 [references/metrics-and-data-modeling.md](references/metrics-and-data-modeling.md)。
3. **要做实验或解读实验结果**：先问「这个问题适不适合做实验」（流量够不够、能不能随机化、要评估的是不是长期效应）。统计基础、OEC、样本量、分流、结果分析与常见坑 → 读 [references/ab-testing.md](references/ab-testing.md)。
4. **要选型或自研实验平台**：先看并发实验数量和团队规模，再决定买、用开源还是自研。分层分流模型、平台组件、开源项目许可证 → 读 [references/experiment-platform.md](references/experiment-platform.md)。
5. **写事件代码时**若被要求"先埋个点看看"，回到第 1 步：没有 Tracking Plan 的埋点大概率变成无人认领的死数据。

## 步骤速查

- **新增一个事件**：Tracking Plan 登记（名称、属性、类型、触发条件、owner）→ 选采集端（优先服务端，交互细节留客户端）→ 上报走批量 + 页面隐藏时 flush → 收集端校验 schema，失败事件单独落表 → 上线后抽查明细对齐 Tracking Plan。
- **新增一个指标**：写清原子指标（对什么求和 / 计数）、维度、时间窗、去重键 → 挂到唯一的指标定义处（语义层或建模层）→ 与旧报表对数 → 才允许出现在实验判读里。
- **开一个实验**：定 OEC 和护栏 → 定实验单位（尽量用 user）→ 算样本量（或用 CUPED 降方差缩短周期）→ 分流进一个已有层 → 跑 A/A 或查 SRM → 按计划停 → 出决策。
- **解读别人的实验**：先查四件事——实验单位、样本量 / 功效、SRM、多指标挑选痕迹，再看显著性数字。

## 参考文档

- [references/event-tracking-design.md](references/event-tracking-design.md)：事件模型、Tracking Plan、客户端 / 服务端 / 全链路采集、SDK 与上报传输（批量、sendBeacon、重试、采样）、收集 → 队列 → OLAP 管道、埋点 QA。
- [references/metrics-and-data-modeling.md](references/metrics-and-data-modeling.md)：指标的唯一定义（原子指标 + 维度 + 时间窗）、星型模型与事实表 / 维表、数仓分层、指标口径治理。
- [references/ab-testing.md](references/ab-testing.md)：假设检验、OEC 与护栏、实验单位、样本量与功效、A/A 与 SRM、多重检验、辛普森悖论、学习效应、不适合做实验的场景、决策与上线。
- [references/experiment-platform.md](references/experiment-platform.md)：重叠实验与分层模型、分流服务与指标计算的组件拆分、开源（含许可证）vs 自研 vs 第三方选型。

判断：这四篇按依赖顺序读最好——埋点决定数据长什么样，指标决定数字怎么算，实验在两者之上做决策，平台把实验规模化。只想解决问题时按上面判断流程跳读即可。
