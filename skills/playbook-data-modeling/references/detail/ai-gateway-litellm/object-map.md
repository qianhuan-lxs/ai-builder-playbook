# LiteLLM 领域对象全景

> 基线：BerriAI/litellm @ 8a9378c（MIT；`litellm/enterprise/` 目录按 BerriAI Enterprise 许可单独授权，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

口径：数的是 `litellm/proxy/schema.prisma` 里的 Prisma `model` 声明——125 个（`rg -c "^model "` 计数），全部是项目自建的业务表，不含框架会话/缓存表（litellm 没有这类表，也不含数据库内部对象）；另有 ClickHouse 侧 `spend_logs` 一张（`litellm/rust/crates/spend-clickhouse/migrations/0006_spend_logs.sql`）与 Postgres 视图若干（`litellm/proxy/db/create_views.py`），不计入 125。小节表数的合计是 126＝125 个 Prisma model ＋ 1 张 ClickHouse 表；迁移史里出现过的 `LiteLLM_AccountingEvent` / `LiteLLM_AccountingDelivery` 已被后续迁移删除、`LiteLLM_Engine*` 已更名 `LiteLLM_Lens*`，数据库现状与 schema 一一对应。子域按表名前缀与功能归类。本文件与卡片基于同一快照 commit `8a9378c` [1]；「关键关系与约束」一列只写打开 schema 核对过的；列级细节未读到的表写「未读到」。

卡片入口见 [ai-gateway-litellm.md](../../cards/ai-gateway-litellm.md)。快照里 AutoRouter、Lens、Claude Code 插件等是较新的模块，多数表只有 model 声明级信息。

## 密钥与鉴权（7 张）

网关的第一热路径：虚拟 key 的签发、鉴权、轮换、删除审计，以及 JWT 与终端用户两套外部身份。深读见 [key-auth.md](key-auth.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/key-auth.md](schema/key-auth.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 精读 |
| --- | --- | --- | --- | --- |
| LiteLLM_VerificationToken | 虚拟 API key（主键即哈希 token） | (user_id, team_id)/(team_id)/(budget_reset_at, expires) 三索引，注释贴原 SQL | Key 即配置宽表；双 spend 计数器 | 卡片 |
| LiteLLM_JWTKeyMapping | JWT claim → key 映射 | unique(jwt_issuer, jwt_claim_name, jwt_claim_value) | issuer 故意非空防 NULL 唯一失效 | 卡片 |
| LiteLLM_DeprecatedVerificationToken | 轮换宽限期的旧 key | unique(token)；(token, revoke_at)、(revoke_at) 索引 | 旧 key 到 revoke_at 前仍可用 | 卡片 |
| LiteLLM_DeletedVerificationToken | 删除 key 的整行审计副本 | 七条审计索引 | 删除=复制行，主表保持精简 | 卡片 |
| LiteLLM_EndUserTable | 终端用户（customer） | 主键=外部 user_id；budget_id/object_permission_id 引用 | 区域约束与封禁内联 | 卡片 |
| LiteLLM_VerifiedSubject | 已验证主体（SSO） | unique(issuer, tenant_id, oid)；user_id FK CASCADE | SSO 身份与内部用户解耦绑定 | 全景 |
| LiteLLM_SSOIdentityAssertion | SSO 断言记录 | 未读到 | 未读到 | 全景 |

## 组织、团队与客户层级（21 张）

管理面的骨架：org/team/project 三层、成员关系、能力包、邀请审批，以及面向 B2B 的 customer 层级（客户组织→团队/成员）与 App 归集。深读见 [org-team.md](org-team.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/org-team.md](schema/org-team.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 精读 |
| --- | --- | --- | --- | --- |
| LiteLLM_OrganizationTable | 组织 | budget_id/object_permission_id 引用；spend 内联 | 组织也是预算主体 | 卡片 |
| LiteLLM_TeamTable | 团队（prod key 归属单位） | admins/members 数组 + members_with_roles Json 并存 | 数组列与 JSON 双轨兼容 | 卡片 |
| LiteLLM_UserTable | 内部用户 | sso_user_id 唯一；teams 数组反范式 | 密码策略与泄露检查字段内联 | 卡片 |
| LiteLLM_ProjectTable | 项目（team 与 key 之间） | team_id/budget_id/object_permission_id 引用 | 用例级归集层 | 卡片 |
| LiteLLM_DeletedTeamTable | 删除团队的审计副本 | 删除元数据四件套；五条审计索引 | 与 DeletedToken 同构 | 卡片 |
| LiteLLM_TeamMembership | 团队成员（含子预算） | @@id(user_id, team_id)；spend 双计数器 | 复合主键防重复加入 | 卡片 |
| LiteLLM_OrganizationMembership | 组织成员（含角色） | @@id + @@unique(user_id, organization_id) | user_role 在关系行 | 卡片 |
| LiteLLM_ObjectPermissionTable | 共享能力包 | 被 user/team/key/org/end_user/agent 引用 | 六类主体共享一套权限结构 | 卡片 |
| LiteLLM_InvitationLink | 邀请链接 | created_by/updated_by 都 FK 到 user_id | 邀请状态三角色（创建/更新/受邀） | 全景 |
| LiteLLM_AccessGroupTable | 访问组 | 未读到 | 未读到 | 全景 |
| LiteLLM_AppGroupTable | 应用组 | name 唯一；budget 引用 onDelete Restrict | 组级预算复用 | 全景 |
| LiteLLM_AppTable | 应用（网关侧归集单元） | unique(resource_type, resource_id)；alias 唯一 | 应用可挂任意 resource 对 | 全景 |
| LiteLLM_AppGroupCustomerOrgTable | 应用组×客户组织 | @@id(app_group_id, customer_org_id)；spend 列 | 关系行自带 spend | 全景 |
| LiteLLM_AppCustomerOrgTable | 应用×客户组织 | 未读到 | 未读到 | 全景 |
| LiteLLM_AppCustomerMemberTable | 应用×客户成员 | 未读到 | 未读到 | 全景 |
| LiteLLM_CustomerOrganizationTable | 客户组织（B2B 顶层） | budget 模板数组；@@index([spend]) | spend 建索引=按花费排客户 | 全景 |
| LiteLLM_CustomerTeamTable | 客户团队 | parent_org_id 引用；budget 与 budget_override 双引用 | 覆盖预算带 expires_at | 全景 |
| LiteLLM_CustomerMemberTable | 客户成员 | parent_team_ids String[]（GIN 索引） | 数组列上建 GIN 做成员反查 | 全景 |
| LiteLLM_CustomerBudgetIncreaseRequest | 提额审批请求 | status 索引；审核字段组 | 预算变更走审批流 | 全景 |
| LiteLLM_UserNotifications | 模型访问申请通知 | request_id 主键；status: approved/disapproved/pending | 轻量审批流 | 全景 |
| LiteLLM_SubscriptionAccountTable | 订阅账户 | 未读到 | 未读到 | 全景 |

## 预算与限额（4 张）

预算作为独立对象被多类主体复用；窗口滚动与专项预算补齐「周期」维度。深读见 [budget-spend.md](budget-spend.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/budget-spend.md](schema/budget-spend.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 精读 |
| --- | --- | --- | --- | --- |
| LiteLLM_BudgetTable | 可复用预算对象 | 挂接 org/project/key/end_user/tag/membership 等 | 预算与限速同表；每模型 Json 覆盖 | 卡片 |
| LiteLLM_BudgetWindowSpend | 窗口滚动 running total | @@id(entity_type, entity_id, window_duration) | 条件滚动 upsert 原生 SQL | 卡片 |
| LiteLLM_ModelAccessGroupBudgetTable | 模型访问组预算 | 主键=组名字符串（组本身不建行） | 「隐式组」只在有预算时落行 | 全景 |
| LiteLLM_TagTable | 标签预算与花费 | 主键 tag_name；budget_id 引用 | tag 也是预算主体 | 全景 |

## 流水与聚合（26 张）

请求级流水、审计日志与 16 张日聚合表，加专项索引表和投递记录。深读见 [budget-spend.md](budget-spend.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/spend-and-aggregates.md](schema/spend-and-aggregates.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 精读 |
| --- | --- | --- | --- | --- |
| LiteLLM_SpendLogs | 请求级花费流水（PG） | request_id 主键幂等；六索引 | api_key 存哈希；messages/response 可全量入库 | 卡片 |
| LiteLLM_ErrorLogs | 请求错误日志 | request_id 主键；exception_type/string、status_code | 错误与流水分表 | 全景 |
| LiteLLM_AuditLog | 管理面审计 | before/after 双 Json；changed_by + api_key 双操作者 | 单表审计免多张审计表 | 卡片 |
| LiteLLM_DailyUserSpend | 按用户日聚合 | 七维唯一键；六索引 | 省费列组是一等公民 | 卡片 |
| LiteLLM_DailyTeamSpend | 按团队日聚合 | 同上（team 维度） | 卡片 | 卡片 |
| LiteLLM_DailyGlobalSpend | 全局日聚合（无 key 维度） | 注释：DailyUserSpend 的 key-free 卷积 | 聚合表也有层级 | 全景 |
| LiteLLM_DailyOrganizationSpend | 按组织日聚合 | 未读到细节 | 未读到 | 全景 |
| LiteLLM_DailyEndUserSpend | 按终端用户日聚合 | 未读到细节 | 未读到 | 全景 |
| LiteLLM_DailyCustomerMemberSpend | 按客户成员日聚合 | id 用有界哈希身份（写入侧注释） | 长 ID 哈希防索引超长 | 全景 |
| LiteLLM_DailyAgentSpend | 按 Agent 日聚合 | 未读到细节 | 未读到 | 全景 |
| LiteLLM_DailyTagSpend | 按标签日聚合 | 带 request_id 列（其余 Daily 无） | 各聚合表列不完全一致 | 全景 |
| LiteLLM_DailyToolSpend | 按工具日聚合 | 未读到细节 | 未读到 | 全景 |
| LiteLLM_DailyModelUsage | 按模型日用量 | 未读到细节 | 未读到 | 全景 |
| LiteLLM_DailyGatewayRequests | 网关请求日计数 | 未读到细节 | 未读到 | 全景 |
| LiteLLM_DailyGatewayFailedRequests | 网关失败请求日计数 | 未读到细节 | 失败单独成表 | 全景 |
| LiteLLM_DailyRequestErrors | 请求错误日聚合 | 未读到细节 | 未读到 | 全景 |
| LiteLLM_DailyGuardrailMetrics | 护栏日指标 | 未读到细节 | 未读到 | 全景 |
| LiteLLM_DailyGuardrailUsageUnits | 护栏用量单位日聚合 | 未读到细节 | 未读到 | 全景 |
| LiteLLM_DailyPolicyMetrics | 策略日指标 | 未读到细节 | 未读到 | 全景 |
| LiteLLM_ProviderDailyBilledSpend | 供应商侧账单日快照 | @@id(provider, date) | 对账上游账单 | 全景 |
| LiteLLM_TeamAIToolSpend | 团队×工具花费与限额 | @@id(team_id, tool_id)；window_spend/window_end 窗口列 | 工具级预算窗口 | 全景 |
| LiteLLM_TeamMemberAIToolSpend | 团队成员×工具花费 | @@id(team_id, user_id, tool_id)；FK 到 membership CASCADE | 三元组细粒度限额 | 全景 |
| LiteLLM_SpendLogGuardrailIndex | 流水×护栏二级索引 | 未读到细节 | 二级索引表加速按护栏查流水 | 全景 |
| LiteLLM_SpendLogToolIndex | 流水×工具二级索引 | 未读到细节 | 同上 | 全景 |
| LiteLLM_SpendLogDelivery | 流水投递记录 | 未读到 | 未读到 | 全景 |
| spend_logs | 流水的分析库副本（ClickHouse） | ReplacingMergeTree+月分区+TTL+bloom 索引 | PG/CH 双写分工 | 卡片 |

## 模型与凭据（3 张）

供应商凭据、代理模型定义与团队级模型别名。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/models-and-credentials.md](schema/models-and-credentials.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 精读 |
| --- | --- | --- | --- | --- |
| LiteLLM_CredentialsTable | 供应商凭据 | credential_name 唯一；credential_values Json | 凭据值整体 JSON 列 | 全景 |
| LiteLLM_ProxyModelTable | 代理模型定义 | litellm_params Json 即调用参数 | 一行=一个可部署模型配置 | 卡片 |
| LiteLLM_ModelTable | 团队级模型别名 | team 1:1（model_id @unique）；model_aliases Json | 别名表与团队挂接 | 全景 |

## MCP 与工具（9 张）

MCP 服务器接入、工具集、用户级 MCP 凭据与环境变量，以及工具/搜索工具/Prompt 注册表。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/mcp-and-tools.md](schema/mcp-and-tools.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 精读 |
| --- | --- | --- | --- | --- |
| LiteLLM_MCPServerTable | MCP 服务器配置 | 未读到（列未读） | 未读到 | 全景 |
| LiteLLM_MCPToolsetTable | MCP 工具集 | 未读到 | 未读到 | 全景 |
| LiteLLM_MCPUserCredentials | 用户级 MCP 凭据 | 未读到 | 凭据下沉到用户 | 全景 |
| LiteLLM_UserProviderCredentials | 用户级供应商凭据 | 未读到 | 同上思路延伸 | 全景 |
| LiteLLM_MCPUserEnvVars | 用户 MCP 环境变量 | 未读到 | 未读到 | 全景 |
| LiteLLM_MCPServerOAuthClient | MCP OAuth 客户端 | 未读到 | 未读到 | 全景 |
| LiteLLM_ToolTable | 工具注册表 | 未读到 | 未读到 | 全景 |
| LiteLLM_SearchToolsTable | 搜索工具注册 | 未读到 | 未读到 | 全景 |
| LiteLLM_PromptTable | Prompt 注册 | 未读到 | 未读到 | 全景 |

## 策略与护栏（3 张）

护栏配置与策略挂载。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/policies-and-guardrails.md](schema/policies-and-guardrails.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 精读 |
| --- | --- | --- | --- | --- |
| LiteLLM_GuardrailsTable | 护栏配置 | 未读到 | 未读到 | 全景 |
| LiteLLM_PolicyTable | 策略定义 | 未读到 | 未读到 | 全景 |
| LiteLLM_PolicyAttachmentTable | 策略挂载 | 未读到 | 定义与挂载分离 | 全景 |

## Agent 与身份（4 张）

Agent 注册表与工作负载身份（含退役副本）。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/agents-and-identity.md](schema/agents-and-identity.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 精读 |
| --- | --- | --- | --- | --- |
| LiteLLM_AgentsTable | Agent 注册表 | object_permission 引用；session_tpm/rpm 会话级限速列 | Agent 也有独立限速维度 | 全景 |
| LiteLLM_AgentIdentity | Agent 工作负载身份 | unique(provider, tenant_id, client_id) 等三条唯一约束；revision 列 | 身份绑定带修订号 | 全景 |
| LiteLLM_RetiredAgentIdentity | 退役身份副本 | unique(provider, tenant_id, client_id)；agent FK SetNull | 防退役身份被复用 | 全景 |
| LiteLLM_RetiredAgent | 退役 Agent 登记表 | original_agent_id 主键；retired_at | 极简退役台账 | 全景 |

## 文件与向量存储（6 张）

托管 files/batches/vector stores 的元数据（网关代理 OpenAI 文件/批量/向量库 API 时的影子表）。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/files-and-vector-stores.md](schema/files-and-vector-stores.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 精读 |
| --- | --- | --- | --- | --- |
| LiteLLM_ManagedFileTable | 托管文件元数据 | 未读到 | 「托管」=供应商资源的本地影子 | 全景 |
| LiteLLM_ManagedObjectTable | 批量/微调作业的对象影子 | 注释：for batches or finetuning jobs | 影子表按资源类型分表 | 全景 |
| LiteLLM_ManagedFileContentTable | 文件内容元数据 | 未读到 | 未读到 | 全景 |
| LiteLLM_ManagedVectorStoreTable | 向量库影子 | 未读到 | 未读到 | 全景 |
| LiteLLM_ManagedVectorStoresTable | 向量库集合影子 | 未读到 | 单复数两张并存 | 全景 |
| LiteLLM_ManagedVectorStoreIndexTable | 向量库索引影子 | 未读到 | 未读到 | 全景 |

## 会话与工作流交互（7 张）

网关侧的会话/工作流事件流、后台响应结算与 Agent 记忆。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/sessions-and-workflows.md](schema/sessions-and-workflows.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 精读 |
| --- | --- | --- | --- | --- |
| LiteLLM_WorkflowRun | 网关侧工作流运行 | 未读到 | 未读到 | 全景 |
| LiteLLM_WorkflowEvent | 工作流事件 | 未读到 | 未读到 | 全景 |
| LiteLLM_WorkflowMessage | 工作流消息 | 未读到 | 未读到 | 全景 |
| LiteLLM_BackgroundInteractionSettlement | 后台交互结算 | 未读到 | 结算落库 | 全景 |
| LiteLLM_BackgroundResponseSettlement | 后台响应结算 | 未读到 | 未读到 | 全景 |
| LiteLLM_BackgroundResponseCreator | 后台响应创建者 | 未读到 | 未读到 | 全景 |
| LiteLLM_MemoryTable | Agent 记忆存储 | 未读到 | 未读到 | 全景 |

## 路由与评估（10 张）

自适应/自动路由的会话与基线对比、影子评估、按日聚合。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/routing-and-evals.md](schema/routing-and-evals.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 精读 |
| --- | --- | --- | --- | --- |
| LiteLLM_AdaptiveRouterState | 自适应路由状态 | 未读到 | 路由状态落库（跨 pod 共享） | 全景 |
| LiteLLM_AdaptiveRouterSession | 自适应路由会话 | 未读到 | 未读到 | 全景 |
| LiteLLM_AutoRouterSession | 自动路由会话 | 未读到 | 未读到 | 全景 |
| LiteLLM_AutoRouterUserSession | 自动路由用户会话 | 未读到 | 会话两级拆分 | 全景 |
| LiteLLM_AutoRouterDailySpend | 自动路由按 UTC 日的花费聚合 | @@id(date, api_key, user_id, router_name, router_type) | 注释：日行与会话行同语句写入，永不脱节 | 全景 |
| LiteLLM_AutoRouterBaselineComparison | 路由基线对比 | 未读到 | A/B 对比落库 | 全景 |
| LiteLLM_AutoRouterBaselineObservation | 基线观测 | 未读到 | 未读到 | 全景 |
| LiteLLM_ShadowEvalJob | 影子评估任务 | 未读到 | 影子流量评估 | 全景 |
| LiteLLM_ShadowEvalAttempt | 影子评估尝试 | 未读到 | 尝试逐次记录 | 全景 |
| LiteLLM_ShadowEvalFunnel | 影子评估漏斗 | 未读到 | 漏斗统计独立成表 | 全景 |

## 插件与技能市场（6 张）

Claude Code 插件与其版本/下载/上传统计、技能提交。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/plugins-and-marketplace.md](schema/plugins-and-marketplace.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 精读 |
| --- | --- | --- | --- | --- |
| LiteLLM_ClaudeCodePluginTable | 插件注册 | @@map 显式声明 | 未读到 | 全景 |
| LiteLLM_ClaudeCodePluginVersion | 插件版本 | 未读到 | 版本行独立 | 全景 |
| LiteLLM_ClaudeCodePluginDownload | 下载统计 | 未读到 | 事件表 | 全景 |
| LiteLLM_ClaudeCodePluginUpload | 上传统计 | 未读到 | 未读到 | 全景 |
| LiteLLM_SkillSubmission | 技能提交 | 未读到 | 未读到 | 全景 |
| LiteLLM_SkillsTable | 技能注册 | 未读到 | 未读到 | 全景 |

## 可观测（Lens 与遥测）（9 张）

Lens 追踪套件（worker/dataset/信号）与遥测报告。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/lens-and-telemetry.md](schema/lens-and-telemetry.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 精读 |
| --- | --- | --- | --- | --- |
| LiteLLM_Lens | Lens 追踪项目 | 未读到 | 未读到 | 全景 |
| LiteLLM_LensRun | Lens 运行 | 未读到 | 未读到 | 全景 |
| LiteLLM_LensReview | Lens 评审 | 未读到 | 未读到 | 全景 |
| LiteLLM_LensWorker | Lens worker | 未读到 | worker 登记表 | 全景 |
| LiteLLM_LensIngestionKey | 摄取密钥 | 未读到 | 未读到 | 全景 |
| LiteLLM_LensDataset | Lens 数据集 | 未读到 | 未读到 | 全景 |
| LiteLLM_LensSignalConfig | 信号配置 | 未读到 | 未读到 | 全景 |
| LiteLLM_LensTraceSignal | trace 信号 | 未读到 | 未读到 | 全景 |
| LiteLLM_TelemetryReport | 遥测报告 | 未读到 | 未读到 | 全景 |

## 平台运维与配置（11 张）

config/缓存/UI 设置、worker 心跳、定时任务、告警与健康检查。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/platform-ops.md](schema/platform-ops.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 精读 |
| --- | --- | --- | --- | --- |
| LiteLLM_Config | proxy config.yaml 入库 | param_name 主键；reload_revision BigInt | 配置变更带重载修订号 | 全景 |
| LiteLLM_SSOConfig | SSO 配置 | 未读到 | 未读到 | 全景 |
| LiteLLM_CacheConfig | 缓存配置 | 未读到 | 未读到 | 全景 |
| LiteLLM_UISettings | UI 设置 | 未读到 | 未读到 | 全景 |
| LiteLLM_ConfigOverrides | 配置覆盖 | 未读到 | 未读到 | 全景 |
| LiteLLM_ProxyWorkerHeartbeat | worker 心跳 | 未读到 | 多活 worker 存活探测 | 全景 |
| LiteLLM_CronJob | 定时任务注册 | 未读到 | 未读到 | 全景 |
| LiteLLM_ScheduledJobRun | 定时任务运行记录 | 未读到 | 运行留痕 | 全景 |
| LiteLLM_Alert | 告警 | 未读到 | 未读到 | 全景 |
| LiteLLM_PerformanceAlertState | 性能告警状态 | 未读到 | 告警状态去抖 | 全景 |
| LiteLLM_HealthCheckTable | 健康检查结果 | 未读到 | 未读到 | 全景 |

## 来源

- [1] [oss] BerriAI/litellm @ commit `8a9378c`，快照经 GitHub tarball 获取，许可证见快照 `LICENSE`（MIT，enterprise 目录除外）。文中 `路径:行号` 相对快照根目录。
