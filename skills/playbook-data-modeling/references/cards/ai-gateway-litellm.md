# LiteLLM：LLM 网关的数据建模与数据库优化

> 一句话定位：LiteLLM 是开源 LLM 网关/代理（统一 100+ 供应商接口、虚拟 API Key、预算与限流、花费计量），控制面为 Python + Prisma/PostgreSQL，花交流水另有 ClickHouse（Rust 写入）与 S3/GCS 冷存储。最值得学的是「Key 即配置载体」的宽表设计、预算窗口的滚动计数、流水与预聚合双层记账，以及围绕 Prisma/Postgres 的一整套写入优化。

## 概况

| 项 | 内容 |
| --- | --- |
| 仓库 | BerriAI/litellm，快照 commit `8a9378c`（GitHub tarball 下载的只读快照，无 `.git`；commit 为任务指定） [1] |
| 行业 | LLM 网关 / AI 基础设施（API 网关、计量计费、多租户配额） |
| 技术栈与数据库 | Python + FastAPI + Prisma（prisma-client-py）；控制面唯一声明 PostgreSQL（`litellm/proxy/schema.prisma:1-4`）；花交流水双写 ClickHouse（Rust crate `litellm/rust/crates/spend-clickhouse/`，ReplacingMergeTree）；Redis 做计数与缓冲；S3/GCS 冷存储 |
| 许可证 | 双许可：主仓库为 MIT（Copyright 2023 Berri AI），但 `litellm/enterprise/` 目录内容按 `litellm/enterprise/LICENSE`（BerriAI Enterprise 商业许可，生产使用需订阅条款授权）单独许可——本卡分析的控制面 schema、db、auth 代码均在 MIT 范围内 [1] |
| 规模 | star 约 6.5 万（任务给定值，快照无 GitHub 元数据，未核实）；表数量：126 张＝125 个 Prisma 模型（清点方法：`rg -c "^model " litellm/proxy/schema.prisma`，全部为项目自建业务表）＋ ClickHouse `spend_logs` 一张；Postgres 侧另有视图若干（不计入） |
| Schema 文件在哪 | `litellm/proxy/schema.prisma`（2569 行；与 `litellm/schema.prisma`、`litellm/proxy-extras/litellm_proxy_extras/schema.prisma` 逐字相同，`diff -q` 无差异）；Prisma 迁移在 `litellm/proxy-extras/litellm_proxy_extras/migrations/`（276 项）；ClickHouse 迁移在 `litellm/rust/crates/spend-clickhouse/migrations/`（5 个 SQL） |
| 快照取法 | GitHub tarball 只读快照；文中 `路径:行号` 相对快照根目录，仅对上述 commit 有效 |

## 这个项目要解决的建模难题

1. **Key 即权限与配置的载体**：每次 LLM 调用都带一把虚拟 key，鉴权要在一次查询内拿到「能用哪些模型、限速多少、预算多少、属于哪个团队」——配置放 key 行还是引用链，决定了热路径的查询次数（`litellm/proxy/schema.prisma:715-780`）。
2. **记账三重需求**：每次调用要留请求级流水（对账/审计），又要维护实体上的 spend 计数器（快速判断超预算），还要按天/按维度出报表（账单）——三层数据如何分工与同步（`litellm/proxy/schema.prisma:936-991,1109-1147`）。
3. **预算窗口的准确滚动**：分钟/天/月窗口在多 pod 下如何不重不漏地滚动，直接决定「限流预算」是否可信（`litellm/proxy/db/budget_window_spend_writer.py:1-10`）。
4. **日志膨胀**：prompt/response 全量入库会把 Postgres 撑爆——ClickHouse、冷存储、分区、批量删除各管一段（`litellm/rust/crates/spend-clickhouse/migrations/0006_spend_logs.sql:38-44`、`litellm/proxy/db/db_transaction_queue/spend_logs_partition_manager.py:1-13`）。
5. **管理面审计**：团队/key/模型配置的每次变更要能回答「谁在何时把什么改成了什么」（`litellm/proxy/schema.prisma:1096-1106`）。

## 骨干实体关系

```mermaid
erDiagram
    LiteLLM_OrganizationTable ||--o{ LiteLLM_TeamTable : "组织含团队"
    LiteLLM_TeamTable ||--o{ LiteLLM_TeamMembership : "团队成员"
    LiteLLM_UserTable ||--o{ LiteLLM_TeamMembership : "加入"
    LiteLLM_UserTable ||--o{ LiteLLM_VerificationToken : "签发"
    LiteLLM_TeamTable ||--o{ LiteLLM_VerificationToken : "挂靠"
    LiteLLM_BudgetTable ||--o{ LiteLLM_VerificationToken : "预算复用"
    LiteLLM_ObjectPermissionTable ||--o{ LiteLLM_VerificationToken : "能力包"
    LiteLLM_VerificationToken ||--o{ LiteLLM_SpendLogs : "流水"
    LiteLLM_VerificationToken ||--o{ LiteLLM_DailyUserSpend : "日聚合"
    LiteLLM_TeamTable ||--o{ LiteLLM_DailyTeamSpend : "日聚合"
    LiteLLM_SpendLogs ||--o{ LiteLLM_BudgetWindowSpend : "窗口滚动"
    LiteLLM_VerificationToken ||--o{ LiteLLM_DeletedVerificationToken : "删除副本"
    LiteLLM_UserTable ||--o{ LiteLLM_EndUserTable : "预算挂接"
```

## 子域与深读

| 子域 | 解决什么问题 | 表数量 | 深读 | 表结构 |
| --- | --- | --- | --- | --- |
| 密钥与鉴权 | 虚拟 key、JWT 映射、轮换宽限期、删除审计、终端用户 | 7 | [key-auth.md](../detail/ai-gateway-litellm/key-auth.md) | [schema](../detail/ai-gateway-litellm/schema/key-auth.md) |
| 组织、团队与客户层级 | org/team/project/成员/客户层级/审批与邀请 | 21 | [org-team.md](../detail/ai-gateway-litellm/org-team.md) | [schema](../detail/ai-gateway-litellm/schema/org-team.md) |
| 预算与限额 | 可复用预算对象、窗口滚动、模型组预算、标签预算 | 4 | [budget-spend.md](../detail/ai-gateway-litellm/budget-spend.md) | [schema](../detail/ai-gateway-litellm/schema/budget-spend.md) |
| 流水与聚合 | 请求流水、错误日志、审计日志、16 张 Daily 聚合、工具护栏索引 | 26 | 同上（与预算合写） | [schema](../detail/ai-gateway-litellm/schema/spend-and-aggregates.md) |
| 模型与凭据 | 供应商凭据、代理模型定义、团队模型别名 | 3 | 全景「模型与凭据」小节 | [schema](../detail/ai-gateway-litellm/schema/models-and-credentials.md) |
| MCP 与工具 | MCP 服务器/工具集/用户凭据/环境变量、工具表、搜索工具 | 9 | 全景「MCP 与工具」小节 | [schema](../detail/ai-gateway-litellm/schema/mcp-and-tools.md) |
| 策略与护栏 | 护栏配置、策略与挂载 | 3 | 全景「策略与护栏」小节 | [schema](../detail/ai-gateway-litellm/schema/policies-and-guardrails.md) |
| Agent 与身份 | Agent 注册表、工作负载身份与退役 | 4 | 全景「Agent 与身份」小节 | [schema](../detail/ai-gateway-litellm/schema/agents-and-identity.md) |
| 文件与向量存储 | 托管 files/batches/vector stores 元数据 | 6 | 全景「文件与向量存储」小节 | [schema](../detail/ai-gateway-litellm/schema/files-and-vector-stores.md) |
| 会话与工作流交互 | gateway 侧 workflow run/event、后台响应结算、Agent 记忆 | 7 | 全景「会话与工作流交互」小节 | [schema](../detail/ai-gateway-litellm/schema/sessions-and-workflows.md) |
| 路由与评估 | 自适应/自动路由状态、基线对比、影子评估、按日聚合 | 10 | 全景「路由与评估」小节 | [schema](../detail/ai-gateway-litellm/schema/routing-and-evals.md) |
| 插件与技能市场 | Claude Code 插件、技能提交、下载上传统计 | 6 | 全景「插件与技能市场」小节 | [schema](../detail/ai-gateway-litellm/schema/plugins-and-marketplace.md) |
| 可观测（Lens 与遥测） | Lens 追踪/信号、遥测报告 | 9 | 全景「可观测」小节 | [schema](../detail/ai-gateway-litellm/schema/lens-and-telemetry.md) |
| 平台运维与配置 | config/缓存/UI 设置、心跳、定时任务、告警、健康检查 | 11 | 全景「平台运维与配置」小节 | [schema](../detail/ai-gateway-litellm/schema/platform-ops.md) |

全部 126 张表（125 个 Prisma 模型＋1 张 ClickHouse 表）的逐表清单见[领域对象全景](../detail/ai-gateway-litellm/object-map.md)。上表写「全景某小节」的子域没有单独的深读，到全景文件对应的子域小节里看；子域表数的口径也写在全景开头。每个子域每张表的全部字段见「表结构」一列的文件，由提取脚本从源码生成，不做概括。

## 骨干表逐列解读

### LiteLLM_VerificationToken —— 虚拟 API Key（Key 即配置）

- **用途**：网关签发的每把虚拟 key 一行，鉴权热路径的核心表；主键就是哈希后的 token 本身。
- **结构**：token（String，主键）+ key_id、key_name/key_alias、created_at/updated_at、created_by/updated_by；常规列从略。
- **非显然列**：`spend` 与 `total_spend` 双计数器——spend 参与预算重置（budget_reset_at 到点清零），total_spend 永不归零做累计口径（`schema.prisma:721-722`）；`models String[]` 直接把可用模型列表放 key 行（724）；`permissions/config/router_settings Json` 三列把 key 级行为覆写全量内联（725-727）；`user_id/team_id/agent_id/project_id/organization_id` 五个可空归属列，key 可挂任意层级（728-731,751）；`budget_id` 指向可复用预算对象（750）；轮换五件套 `rotation_count/auto_rotate/rotation_interval/last_rotation_at/key_rotation_at`（759-763）；`last_active` 记最近使用（758）。
- **主要查询与索引**：三条索引的注释**逐条贴出了产生它们的真实 SQL**——(user_id, team_id) 服务「该用户名下非该团队的 key」分页查询、(team_id) 服务团队 key 列表、(budget_reset_at, expires) 服务「预算到点重置」的后台扫描（`schema.prisma:771-779`）。判断：把查询原文写进 DDL 注释是防止索引退化的极好实践。

### LiteLLM_BudgetTable —— 可复用预算对象

- **用途**：一个预算行可同时挂到 org/project/key/end-user/tag/membership 等多类主体——预算与主体解耦。
- **结构**：budget_id（UUID 主键）+ name、created_at/updated_at、created_by/updated_by；常规列从略。
- **非显然列**：`max_budget/soft_budget`（软预算告警线）与 `max_parallel_requests/tpm_limit/rpm_limit/tpd_limit` 并排——预算与限速共享一个对象（`schema.prisma:34-39`）；`model_max_budget/model_tpm_limit/model_rpm_limit Json` 做每模型覆盖（40-42）；`budget_duration`（如 "30d" 字符串）+ `budget_reset_at` + `budget_reset_count` 表达周期重置（43-47）；`temp_budget_increase/temp_budget_expiry` 临时提额与到期（49-50）；`allowed_models String[]` 成员级模型范围（48）；头部 20 行关系声明列出了它挂接的全部主体（15-31,55-62）。
- **主要查询与索引**：本表无二级索引——预算行总是按 budget_id 点查；扫描类查询（到点重置）走 VerificationToken 侧的 (budget_reset_at, expires) 索引（`schema.prisma:779`）。

### LiteLLM_TeamTable —— 团队（prod key 的归属单位）

- **用途**：注释明示设计意图「Assign prod keys to groups, not individuals」——生产 key 挂团队不挂个人（`schema.prisma:382-383`）。
- **结构**：team_id（UUID 主键）+ team_alias、organization_id、created_at/updated_at；常规列从略。
- **非显然列**：`admins/members String[]` 与 `members_with_roles Json` 并存——数组列是旧快照、JSON 是带角色的全量，读取要兼容两者（388-390）；`spend/soft_budget/max_budget/tpm_limit/rpm_limit/tpd_limit/budget_duration/budget_reset_at` 一整套预算限速列内联（392-401），与 BudgetTable 引用并存（有独立预算则走 budget_id）；`model_spend/model_max_budget Json` 每模型计数（405-406）；`team_member_permissions/access_group_ids/policies String[]` 团队级能力数组（408-410）；`model_id` 1:1 引用 LiteLLM_ModelTable 存团队级模型别名（413）。
- **主要查询与索引**：organization_id、team_alias、created_at 三条单列索引——按组织列团队、按别名查找、按创建时间排序三种管理面查询（`schema.prisma:421-423`）。

### LiteLLM_TeamMembership / LiteLLM_OrganizationMembership —— 复合主键成员表

- **用途**：用户在团队/组织内的成员资格，同时是「用户在团队内的预算与花费」载体。
- **结构**：`@@id([user_id, team_id])` 复合主键天然防重复加入（`schema.prisma:1027`）；组织成员表同为复合主键并额外 `@@unique` 同列（`schema.prisma:1067-1068`）。
- **非显然列**：`spend` 与 `total_spend` 双计数器（同 key 的口径设计，`schema.prisma:1022-1023`）；`budget_id` 让「用户在团队内的子预算」成为可能（1024）；`rollover_credit` 结转额度（1018）；组织成员表带 `user_role` 组织内角色（1060）。
- **主要查询与索引**：复合主键即索引，按成员查、按 (team_id) 反查成员列表走主键前缀；团队成员缓存 TTL 只有 5 秒（`litellm/proxy/auth/auth_object_prefetch.py:31`）。

### LiteLLM_UserTable —— 内部用户

- **用途**：控制台/管理面的用户，可拥有 key、加入组织与团队。
- **结构**：user_id（String 主键）+ user_email、created_at/updated_at；常规列从略。
- **非显然列**：`teams String[]` 反范式数组（518）与 membership 表并存——读路径可用数组免 join；`sso_user_id` 唯一（512）对接 SSO；`password/password_reset_required/last_breach_check_at`（515-517）自带密码策略与泄露检查字段；预算限速列再次内联（520-529）。判断：预算限速列在 key/team/user/membership 四层重复出现，是有意为之的「就近可判」——每层都能独立判预算，代价是语义上要定优先级（代码里 key > team > user）。
- **主要查询与索引**：sso_user_id 唯一索引；用户邮箱查找未建索引（列未加索引，未读到说明）。

### LiteLLM_OrganizationTable / LiteLLM_ProjectTable

- **用途**：组织是顶层租户单位，项目「sit between teams and keys for use-case management」（`schema.prisma:426-427`）。
- **非显然列**：org 行同样内联 `spend/models/model_spend`（`schema.prisma:355-356`）；project 行带全套预算限速列与 `object_permission_id`（427-451）。
- **主要查询与索引**：两表均未声明二级索引（org 351-368、project 427-451），管理面按主键点查为主。

### LiteLLM_ObjectPermissionTable —— 共享能力包

- **用途**：把「能访问哪些 MCP 服务器/向量库/Agent/模型/搜索工具」打包成一个对象，被 user/team/key/org/end_user/agent 六类主体引用（`schema.prisma:546-569`）。
- **非显然列**：`mcp_tool_permissions Json` 做「server → 工具名列表」的工具级授权（550）；`blocked_tools String[]` 黑名单列（555）；判断：能力包表是权限的「组合模式」——六类主体共享同一权限结构，避免每类主体各建一张权限表。

### LiteLLM_EndUserTable —— 终端用户

- **用途**：网关服务的最终用户（customer），可挂预算与区域约束。
- **非显然列**：user_id 即外部系统传来的 id（`@id` 无默认，`schema.prisma:885`）；`spend/spend_reset_window` 内联（887-888）；`allowed_model_region/default_model` 强制数据驻留（889-890）；`blocked` 一键封禁（896）。
- **主要查询与索引**：主键即 user_id 点查——调用方传 user 参数时的热路径。

### LiteLLM_SpendLogs —— 请求级花费流水（Postgres）

- **用途**：每次 LLM 调用一行，主键 `request_id` 天然幂等。
- **结构**：request_id（主键）+ startTime/endTime、created_at/updated_at；常规列从略。
- **非显然列**：`api_key` 存哈希后的 key（`schema.prisma:939`）；token 三列 prompt/completion/total（941-943）；`model/model_id/model_group/custom_llm_provider/api_base` 五列同时记「请求用的模型、库内模型 id、公开模型组、供应商、上游地址」（948-952）；`metadata Json`（project_id 在此）、`request_tags Json`；`messages/response Json` 可存全量 prompt 与响应——注释与代码显示这是可选行为，也是内存问题的根源（见性能第 1 条）；`session_id/status/litellm_call_id` 支撑会话聚合与追踪（964-970）。
- **主要查询与索引**：六条索引——startTime、(startTime, request_id)、end_user、session_id、litellm_call_id、(api_key, startTime)：按时间扫账、按终端用户/会话/调用 id 追踪、按 key 拉账单（`schema.prisma:973-978`）。

### LiteLLM_BudgetWindowSpend —— 预算窗口滚动计数

- **用途**：每个配置了预算窗口的主体×窗口一行**滚动 running total**，预算判读不再实时聚合 SpendLogs（`litellm/proxy/db/budget_window_spend_writer.py:1-10`）。
- **结构**：`@@id([entity_type, entity_id, window_duration])` 复合主键 + window_start + spend + created_at/updated_at（`schema.prisma:981-991`）。
- **非显然列/写入语义**：upsert 用条件滚动 SQL——同窗口则 `spend + 增量`，窗口已过期则直接用新值替换，`window_start = GREATEST(...)`；种子行首次创建时读一次 SpendLogs 并扣掉本次待入账增量，保证不重算（`budget_window_spend_writer.py:44-58` 及注释）。判断：这是「计数器窗口化」的标准解法，Postgres 方言写法值得抄。
- **主要查询与索引**：复合主键点查即全部——预算检查只按 (entity_type, entity_id, window_duration) 读一行。

### LiteLLM_DailyTeamSpend / Daily 系列 —— 16 张日聚合表

- **用途**：按实体维度预聚合的账单表（user/team/org/end_user/tag/agent/customer_member/global/model/gateway/guardrail/policy/tool 各一张），日报与账单页直接读聚合不再扫流水。
- **结构**：uuid 主键 + 实体 id 列 + date（String）+ api_key + model/model_group/custom_llm_provider/mcp_namespaced_tool_name/endpoint 维度列 + token 与 spend 计数列（`schema.prisma:1356-1394`）。
- **非显然列**：维度列做到了「唯一的聚合粒度键」——`@@unique([team_id, date, api_key, model, custom_llm_provider, mcp_namespaced_tool_name, endpoint])` 七列唯一（1387）；计数列全是 BigInt 默认 0 的可累加计数器，含 `successful_requests/failed_requests/total_response_time_ms/timed_requests`（均分延迟可算 P50 近似）；省费列组 `compression_savings_spend/prompt_caching_savings_spend/...` 把「网关帮客户省了多少钱」做成一等公民（1370-1376）。
- **主要查询与索引**：(team_id, date)、(api_key)、(model) 等六条索引（1388-1393）；写入走**单条多行 `INSERT ... ON CONFLICT DO UPDATE`**（见性能第 1 条）。

### LiteLLM_AuditLog —— 管理面审计

- **用途**：管理端点每次写操作一行。
- **非显然列**：`changed_by` 与 `changed_by_api_key` 并存——操作者可能是人也可能是 key（`schema.prisma:1099-1100`）；`table_name + object_id` 定位被改对象；`before_value/updated_values Json` 存前后镜像（1104-1105）。判断：before/after 双 JSON 是审计表最通用的形态，配合 table_name 免建多张审计表。
- **主要查询与索引**：模型未声明二级索引（1096-1106），审计查询走全表过滤——判断：对只增不改的表可接受，量大后应加 (table_name, object_id) 或按时间分区。

### LiteLLM_DeletedVerificationToken / LiteLLM_DeletedTeamTable —— 删除审计副本

- **用途**：key/team 删除时把**整行**复制进影子表保留花费与配置历史（`schema.prisma:453-454,817-818`）。
- **非显然列**：全列复制原表 + 删除元数据四件套 `deleted_at/deleted_by/deleted_by_api_key/litellm_changed_by`（870-873；team 表同构 `schema.prisma:487-491`）；影子表按 token/deleted_at/user_id/team_id/organization_id/key_alias/created_at 建了七条索引（875-881）——审计检索需求比活表还全。判断：用「复制行」代替软删除标志，主表保持精简、审计表独立膨胀，两全但 schema 翻倍。
- **主要查询与索引**：按 token、按删除时间、按归属人/组织检索。

### LiteLLM_DeprecatedVerificationToken —— 轮换宽限期

- **用途**：key 轮换时旧 key 不立即失效——旧行存旧 token 哈希 + 指向新 token + `revoke_at` 截止时间，注释「Deprecated keys during grace period - allows old key to work until revoke_at」（`schema.prisma:804-815`）。
- **主要查询与索引**：unique(token) + (token, revoke_at) + (revoke_at)——鉴权点查与到期清理扫描各一条。

### LiteLLM_JWTKeyMapping —— JWT claim 到虚拟 key 的映射

- **用途**：让 JWT 调用方按 claim 值映射到一把虚拟 key 的预算与权限。
- **非显然列**：`jwt_issuer` **故意非空**、默认空串——注释解释 Postgres 唯一约束把 NULL 视为互异，可空会让多条「不限 issuer」的映射绕过防撞约束（`schema.prisma:784-787`）；unique(jwt_issuer, jwt_claim_name, jwt_claim_value) + 含 is_active 的四列索引（800-801）。判断：这是「NULL 与唯一约束互异」陷阱的标准规避写法，与 Dify offload 表对同一语义的相反利用（利用 NULL 可多行做 GC）互为镜像。

### LiteLLM_CredentialsTable / LiteLLM_ProxyModelTable —— 供应商凭据与模型定义

- **用途**：凭据行（credential_values Json）与代理模型行（`litellm_params Json` 即供应商调用参数、`model_info Json`）。
- **非显然列**：模型行把供应商适配参数整个放进 JSON 列——网关的「模型路由配置」不拆列，一行即一个可部署模型（`schema.prisma:255-265`）；凭据行 `credential_name` 唯一（244）。
- **主要查询与索引**：均按主键/唯一名点查；模型路由在内存缓存，DB 只做持久化。

## 性能与数据库优化

1. **按字节+行双预算拆分写入语句**：Prisma 查询引擎（独立 Rust 进程）的 RSS 是高水位、glibc 不归还内存——固定 1000 行的 `create_many` 携带全量 prompt 时会把 pod 内存地板抬高数百 MB，干扰基于内存的自动扩缩容。解法是给每次 flush 设字节与行数双预算，实测同一 10 万行 flush 从 151 MB 常驻降到 25 MB（`litellm/proxy/db/spend_log_batching.py:1-19`）。
2. **日聚合合并为单条 upsert**：每批多行 `INSERT ... ON CONFLICT DO UPDATE` 替代逐行语句——几百条语句对同一批热行各持行锁会拖垮副本回放；合并后语句数与持锁窗口同时收敛（`litellm/proxy/db/daily_spend_bulk_upsert.py:1-7`）。长 ID 的客户身份哈希入 id 列，防索引条目超长（同文件 29-32 注释）。
3. **Redis 写缓冲队列**：spend 增量先入 Redis 队列再批量提交 DB，注释「防止死锁并提升可靠性」；多 pod 场景缓冲天然共享（`litellm/proxy/db/db_transaction_queue/redis_update_buffer.py:1-5`）；提交侧由统一 writer 聚合（`litellm/proxy/db/db_spend_update_writer.py:1-6`）。
4. **预算窗口的条件滚动 upsert**：原生 SQL `ON CONFLICT DO UPDATE` 内做「同窗口累加、过期重置」的条件分支（Raw SQL 因为查询构建器表达不了条件滚）+ 首次播种读一次流水防双算（`litellm/proxy/db/budget_window_spend_writer.py:44-58`）。
5. **Postgres 原生分区（可选启用）**：SpendLogs 按 startTime RANGE 分区后，保留期清理从批量 DELETE（死元组堆积、autovacuum 追不上）变成 DROP TABLE 秒级元数据操作；分区由 runbook 脚本建、管理器按需预建分区（`litellm/proxy/db/db_transaction_queue/spend_logs_partition_manager.py:1-13`、`litellm/scripts/db/partition_spend_logs.sql:118-120,147,174`）。
6. **ClickHouse 花交流水**：`ReplacingMergeTree(end_time)` 引擎 + `PARTITION BY toYYYYMM(start_time)` + `ORDER BY (team_id, start_time, request_id)`（`litellm/rust/crates/spend-clickhouse/migrations/0006_spend_logs.sql:41-44`）；TTL 按天保留（`0007_spend_logs_ttl.sql:1`）；response_id/trace_id/call_id 等点查列用 bloom_filter 索引（0006:38-40、0015、0016）；维度列 LowCardinality、正文列 ZSTD(3)；spend 改为 Nullable 容忍算不出价的调用（0014）。写入由 Rust 桥接批量执行，默认启用（`litellm/proxy/db/rust_spend_log_writer.py:26-31`）。
7. **prompt/response 冷存储**：大正文可移到 S3/GCS，库里留对象键，读取时回捞（`litellm/litellm_core_utils/cold_storage_handler.py:8-11`）。
8. **鉴权热路径缓存**：token 先 SHA-256 哈希再查（`litellm/types/proxy/auth/user_api_key_auth.py:48-52`）；user/team/membership/org/project 五类对象一次 MGET + 一次 DB 查询 + 一次 pipeline 写完成预热，替代逐对象 Redis GET（`litellm/proxy/auth/auth_object_prefetch.py:1-2`）。
9. **花费计数器的 singleflight 重播种**：Redis 计数过期或新 pod 冷启动时，从权威 DB 重播种；per-counter singleflight 锁把并发重播种压成一次 DB 查询，锁表用有界 LRU 防内存膨胀；注释明确「不能信本 pod 缓存，多 pod 下会绕预算」（`litellm/proxy/db/spend_counter_reseed.py:1-10`）。
10. **流水清理的预算化批删**：清理任务带批大小、批间退避、连续失败熔断、单轮时间预算、剩余计数上限等常量——删除任务对在线库的冲击被参数化约束（`litellm/proxy/db/db_transaction_queue/spend_log_cleanup.py:12-25`）。
11. **视图层预聚合**：MonthlyGlobalSpend、Last30dKeysBySpend、Last30dModelsBySpend、Last30dTopEndUsersSpend 等视图在启动时幂等创建，「另一副本已建」视为成功，避免多副本启动竞态打断其余视图创建（`litellm/proxy/db/create_views.py:23-33,102-121,241`）；LiteLLM_VerificationTokenView 把 key 与 team/project 的预算限速 join 成一条宽视图供读（78-95）。
12. **用 DDL 注释固化查询-索引对应**：VerificationToken 三条索引逐条贴出催生它们的 SQL（`schema.prisma:771-779`），后续改动可对照判断索引是否还有效。

## 可迁移的建模模式

| 模式 | 本项目怎么做 | 证据 | 照搬注意 |
| --- | --- | --- | --- |
| 限流与配额 | 预算+限速+并行数做成可复用对象，key/team/user/membership 四层各自内联同构字段，就近判预算 | `schema.prisma:13-63,383-424` | 多层字段要定好覆盖优先级并在文档里写死；周期重置要配后台扫描索引 |
| 账本与流水 | 请求级流水（主键=请求 id 幂等）+ 实体内联 spend 计数器 + 日聚合表三层记账 | `schema.prisma:936-979`；`schema.prisma:1356-1394` | 三层靠异步聚合同步，读账单要接受一个 flush 周期的滞后 |
| 预聚合 | 16 张 Daily 表按七维唯一键 upsert；窗口计数表把「聚合改读一行」 | `schema.prisma:1139,1387`；`budget_window_spend_writer.py:1-10` | 维度一多唯一键就宽，upsert 热点行要合并语句减锁 |
| 分区与分表 | PG RANGE 分区把保留清理变 DROP TABLE；ClickHouse 按月分区 + TTL | `spend_logs_partition_manager.py:1-13`；`0006_spend_logs.sql:41-44` | 分区是可选项，要先有 runbook；DELETE 路径仍要保留给未分区部署 |
| 审计与历史版本 | 管理面 before/after 双 JSON 单表审计；删除走整行复制影子表；key 轮换留宽限期表 | `schema.prisma:1096-1106,817-882,804-815` | 影子表索引要按审计检索形态建；before/after 不适合超宽行 |
| 权限与 ACL | 能力包对象被六类主体共享引用，工具级授权用 JSON、黑名单用数组列 | `schema.prisma:546-569` | 能力包变更是全局生效的，变更审计要覆盖这张表 |
| 身份与凭据映射 | key 存 SHA-256 哈希；JWT claim 映射 issuer 故意非空防唯一约束失效 | `user_api_key_auth.py:48-53`；`schema.prisma:784-787` | hash 列要唯一索引；Claim 映射的 is_active 要进索引 |
| 计数器与反范式 | spend/total_spend 双计数器（可重置与累计双口径）；model_spend Json 按模型细分；teams 数组列免 join | `schema.prisma:721-722,405,518` | 热点计数器 upsert 要批量合并；数组列与关系表并存要定哪个是权威 |
| 缓存与一致性 | 鉴权对象缓存 5 秒 TTL + 一次 MGET 预热；花费计数 singleflight 从 DB 重播种 | `auth_object_prefetch.py:1-2`；`spend_counter_reseed.py:1-10` | 缓存 TTL 即预算判定的最大误差窗口；重播种必须读权威库不信本地 |

## 来源

- [1] [oss] BerriAI/litellm @ commit `8a9378c`，快照经 GitHub tarball 获取；许可证结论依据快照根目录 `LICENSE`（MIT，附 enterprise 目录例外声明）与 `litellm/enterprise/LICENSE.md`（BerriAI Enterprise 许可）。

## 未核实

- star 数（约 6.5 万为任务给定值，快照内无 GitHub 元数据可查）。
- ClickHouse 写入侧 Rust 实现细节（只读了迁移 SQL 与 Python 桥接入口，`litellm/rust/crates/spend-clickhouse/src/` 未读）。
- Prisma 迁移内容（276 个迁移目录未逐个读，schema 现状以 `schema.prisma` 为准）。
- spend 计数器的覆盖优先级（key > team > user）是判断：依据 auth 模块的分层检查注释与字段同构推断，判权代码未通读。
- LiteLLM_DailyCustomerMemberSpend 的 id 哈希算法实现（读到注释说明有界哈希，`daily_spend_bulk_upsert.py:29-32`；实现未读）。
- enterprise 目录功能范围与 MIT 部分的运行时边界（`litellm/enterprise/` 只确认了 LICENSE.md 存在）。
