# LiteLLM 子域深读：组织、团队与客户层级

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/org-team.md](schema/org-team.md)。

子域范围：org/team/project/用户/成员关系/能力包/邀请审批/客户层级/App 归集，共 21 张。证据基于快照 commit `8a9378c` [1]，`路径:行号` 相对快照根目录；App 归集与客户层级的部分表只读了 schema 定义。

## 1. 子域要解决的业务问题

网关要同时服务两类组织形态：公司内部（org → team → user → key）与对外 SaaS（app → customer org → customer team/member）。前者要「生产 key 挂团队不挂个人」，后者要「每个客户、每个成员都有独立预算与账单」。此外：权限要可组合（能力包）、成员进出要留审批与邀请痕迹。

## 2. 实体与关系

```mermaid
erDiagram
    LiteLLM_OrganizationTable ||--o{ LiteLLM_TeamTable : "含团队"
    LiteLLM_TeamTable ||--o{ LiteLLM_ProjectTable : "含项目"
    LiteLLM_OrganizationTable ||--o{ LiteLLM_OrganizationMembership : "组织成员"
    LiteLLM_TeamTable ||--o{ LiteLLM_TeamMembership : "团队成员"
    LiteLLM_UserTable ||--o{ LiteLLM_TeamMembership : "成员"
    LiteLLM_UserTable ||--o{ LiteLLM_InvitationLink : "受邀"
    LiteLLM_ObjectPermissionTable ||--o{ LiteLLM_TeamTable : "能力包"
    LiteLLM_CustomerOrganizationTable ||--o{ LiteLLM_CustomerTeamTable : "客户团队"
    LiteLLM_CustomerOrganizationTable ||--o{ LiteLLM_CustomerMemberTable : "客户成员"
    LiteLLM_AppGroupTable ||--o{ LiteLLM_AppTable : "应用组"
    LiteLLM_AppTable }o--|| LiteLLM_AppTable : "resource 对"
```

## 3. 每张表的非显然列、约束与索引

### LiteLLM_OrganizationTable（`schema.prisma:349-368`）

- `models String[]`（组织级模型白名单）、`spend/model_spend` 内联计数（355-356）——组织也是预算主体；`budget_id/object_permission_id` 复用预算与能力包。
- 无二级索引：管理面按主键点查为主。

### LiteLLM_TeamTable（`schema.prisma:382-424`）

- 注释即设计意图：「Assign prod keys to groups, not individuals」（382）。
- **成员双轨**：`admins/members String[]` 旧快照 + `members_with_roles Json` 全量（388-390）——读取方要兼容两份；判断：数组列迁移到结构化 JSON 的中间态会长期共存， schema 审查时两处都要看。
- 预算限速列全套内联（392-401）+ `budget_limits Json`（每模型预算，412）+ `blocked` 一键封禁（402）。
- `router_settings Json` 团队级路由覆写（407）；`team_member_permissions/access_group_ids/policies` 三个能力数组（408-410）；`model_id` 1:1 挂 LiteLLM_ModelTable 存团队模型别名（413,416）。
- 索引：organization_id、team_alias、created_at（421-423）。

### LiteLLM_UserTable（`schema.prisma:502-544`）

- `sso_user_id @unique`（512）对接 SSO；`password/password_reset_required/last_breach_check_at`（515-517）——密码策略与泄露检查字段直接建模。
- `teams String[]` 反范式数组（518）与 TeamMembership 表并存；预算限速列再次内联（520-529）。
- `lens_self_opted_out/lens_admin_excluded @ignore`（503-504）：Prisma `@ignore` 字段不落库、只在应用层——注释可见这是 Lens 可观测模块的运行时开关。

### LiteLLM_TeamMembership / LiteLLM_OrganizationMembership（`schema.prisma:1017-1028,1056-1077`）

- 复合主键 `@@id([user_id, team_id])` 天然防重复加入；组织成员表复合主键外**再加一条同列 unique**（1067-1068）——Prisma 复合主键在 PG 里已生成唯一约束，这条 `@@unique` 是冗余保险，判断：可能是迁移工具兼容的历史产物。
- `spend/total_spend` 双计数器 + `budget_id`（用户在团队内的子预算）+ `rollover_credit`（结转额度，1018）。
- 组织成员表带 `user_role`（组织内角色），团队内角色则不在此表——团队角色在 TeamTable.members_with_roles，两处角色体系不对称，读取方要分头处理。

### LiteLLM_ProjectTable（`schema.prisma:426-451`）

- 注释「Projects sit between teams and keys for use-case management」：项目是比团队更细的归集层（一个用例一个项目），带全套预算限速列与 keys 关系。

### LiteLLM_ObjectPermissionTable（`schema.prisma:546-569`）

- 一行=一个能力包：`mcp_servers/mcp_access_groups/vector_stores/agents/agent_access_groups/models/blocked_tools/mcp_toolsets/search_tools/apps` 十个 String[] + `mcp_tool_permissions Json`（server→工具名列表的工具级授权，550）+ `skills String[]`。
- 被 user/team/key/org/end_user/agent 六类主体以 `object_permission_id` 引用——权限组合免建六张表。
- 判断：能力包的变更影响面是全部引用者，变更审计必须覆盖本表（AuditLog 有 table_name/object_id 字段支撑）。

### LiteLLM_InvitationLink（`schema.prisma:1077-1095`）

- 列清单（改写）：id（UUID）、user_id（受邀人，FK）、`is_accepted` 布尔 + `accepted_at` 时间（接受两列并存，既方便过滤又留精确时刻）、`expires_at`（有效期）、created_at/created_by、updated_at/updated_by。
- 三个 FK 指向同一张用户表但角色不同：`liteLLM_user_table_user`（受邀人）、`…created`（创建者）、`…updated`（最后更新者）——Prisma 里同表多重关系必须逐个命名关系，读 schema 时容易看漏。
- 判断：`is_accepted` 与 `accepted_at` 双列是「布尔派生自时间戳」的冗余，换来过滤查询免函数调用；过期邀请（expires_at 已过但未接受）的失效是读取侧判断，未见清理任务。

### 客户层级三表（`schema.prisma:156-239`）

- `LiteLLM_CustomerOrganizationTable`：`budget_template_ids String[]` + `default_budget_template_id`——客户组织可批量套用预算模板；`@@index([spend])` 直接按花费给客户排序（173）。
- `LiteLLM_CustomerTeamTable`：`budget_id` 与 `budget_override_id` 双引用 + `budget_override_expires_at`——**覆盖预算带过期时间**，到期回落到基础预算（185-187）；`spend_reset_window` 在客户团队层也有（178）——客户层级的窗口口径可以不同于内部团队。
- `LiteLLM_CustomerMemberTable`：`parent_team_ids String[]` 且在其上建 **GIN 索引**（218）——「这个客户团队有哪些成员」的反查走数组 GIN；同样双预算引用带过期；`budget_increase_requests` 关系直通审批表。
- `LiteLLM_CustomerBudgetIncreaseRequest`（224-239）：`requested_max_budget`（Float）+ `expires_at`（提额有效期）+ `reason`；提交方 `submitted_by/submitted_at`、审核方 `reviewed_by/reviewed_at/review_notes` 两组字段；`status` 默认 pending_review，两个索引（status、customer_member_id）分别服务审批队列与成员历史。

### App 归集四表 + SubscriptionAccountTable

- `LiteLLM_AppTable`（95-120）：`@@unique([resource_type, resource_id])` 把「应用」定义为任意资源对的别名归集；`alias` 全局唯一；`auto_create_customers`（默认 true）+ `customer_margin`（加价列）——B2B 场景下调用方自动建档与加价策略直接建模；default_tier_budget_id/default_customer_member_budget_id 两个「默认预算」指针。
- `LiteLLM_AppGroupTable`（65-80）：name 全局唯一、metadata Json、spend/spend_reset_window 关系行自带计数、budget 引用 onDelete Restrict（有花费的组不许删预算行）。
- `LiteLLM_AppGroupCustomerOrgTable`（82-93）：复合主键 + 关系行自带 spend 与 spend_reset_window——**关系表也是计费主体**。
- 判断：App 体系是「账单归集团」——同一逻辑应用可能对应多个 resource，用一个 alias 行聚合花费；读代码前容易被误解为部署单元。
- `LiteLLM_SubscriptionAccountTable`：未读到（`schema.prisma:2520` 起）。

### LiteLLM_UserNotifications（`schema.prisma:1008-1015`）

- 模型访问申请：request_id 主键、user_id、models String[]（申请哪些模型）、justification 文本、status（approved/disapproved/pending）——一张表的轻量审批流，注释标 Beta。

### LiteLLM_DeletedTeamTable（`schema.prisma:453-502`）

- 整行复制 + 删除元数据四件套（487-491），五条审计索引（492-497）。注释「Audit table for deleted teams - preserves spend and team information for historical tracking」（453）。

## 4. 状态机与不变量

- 邀请：创建（expires_at 生效）→ accepted_at/is_accepted 落定 → 过期失效；状态由两列表达，未见到「过期未接受」的扫描任务（未核实）。
- 提额审批：pending_review →（reviewed_by/reviewed_at/review_notes）→ 通过或驳回；通过后是否自动调 budget 未读。
- 客户预算覆盖：override 在 `budget_override_expires_at` 前生效、之后回落基础 budget——不变量「覆盖必带过期」由双列结构表达， enforcement 在写入侧（未读）。
- 成员不变量：一个用户在一个团队/组织各至多一行（复合主键）；团队角色的权威源是 members_with_roles，数组列是兼容快照。

## 5. 典型查询与支撑索引

| 查询 | 索引/机制 | 证据 |
| --- | --- | --- |
| 组织下团队列表 | TeamTable.organization_id 索引 | `schema.prisma:421` |
| 按别名找团队 | team_alias 索引 | `schema.prisma:422` |
| 用户在团队内的预算判读 | TeamMembership 复合主键点查 | `schema.prisma:1027` |
| 团队成员反查（客户层级） | parent_team_ids GIN | `schema.prisma:218` |
| 客户按花费排序 | CustomerOrganizationTable.spend 索引 | `schema.prisma:173` |
| 待审提额单列表 | status 索引 | `schema.prisma:237` |
| 邀请链路追溯 | created_by/updated_by FK | `schema.prisma:1086-1088` |
| 应用组预算读取 | AppGroupTable.budget FK（Restrict） | `schema.prisma:71` |
| 应用按资源对定位 | unique(resource_type, resource_id) | `schema.prisma:115` |
| 客户团队覆盖预算生效判断 | budget_override_id + budget_override_expires_at | `schema.prisma:185-187` |
| 组织成员角色读取 | OrganizationMembership.user_role | `schema.prisma:1060` |
| 团队护栏配置权限 | TeamTable.allow_team_guardrail_config 布尔 | `schema.prisma:414` |
| 成员级工具花费 | TeamMembership.ai_tool_spend 关系 | `schema.prisma:1026` |
| 能力包 auth profile | ObjectPermissionTable.mcp_auth_profiles（@ignore，应用层字段） | `schema.prisma:559` |
| 邀请接受状态过滤 | is_accepted 布尔列 | `schema.prisma:1081` |
| 客户成员按团队反查 | parent_team_ids GIN 索引 | `schema.prisma:218` |
| 团队级路由覆写读取 | TeamTable.router_settings Json | `schema.prisma:407` |
| 提额单按成员追溯 | CustomerBudgetIncreaseRequest customer_member_id 索引 | `schema.prisma:238` |
| 团队别名检索 | team_alias 索引 | `schema.prisma:422` |
| 应用组按名查找 | AppGroupTable.name 全局唯一 | `schema.prisma:67` |
| 客户组织预算模板读取 | budget_template_ids / default_budget_template_id | `schema.prisma:160,165` |
| 组织成员角色判读 | user_role 列 + 复合主键点查 | `schema.prisma:1058-1060` |
| 邀请接受状态过滤 | is_accepted 布尔列 | `schema.prisma:1081` |
| 应用默认预算读取 | AppTable.default_tier_budget / default_customer_member_budget | `schema.prisma:107-110` |

## 6. 取舍与坑

1. **预算限速列四层内联**（org/team/user/membership/key）让每层可独立判预算，但「改了 team 预算为什么没生效」类工单的答案总在覆盖优先级里——照搬必须配一张优先级说明表并在 UI 层展示生效值来源。
2. **数组列 + 关系表双轨**（teams、admins/members）是迁移中间态长期共存的样子；新设计应只留一种，至少注释权威源（本项目 TeamMembership 是权威，数组是缓存性快照——判断）。
3. **能力包**是最值得抄的权限结构：六类主体一套权限、引用计数清晰；坑是「包级变更全局生效」，变更要过审计。
4. **客户层级的覆盖预算带过期**：临时提额自动回落，比「改完再改回来」的运维操作安全得多；临时值本身也进了审计链路（CustomerBudgetIncreaseRequest）。
5. **spend 建索引**（客户组织表）是明确的业务查询（排行/回款催办），不是随手加的索引——先有查询再建索引的好例子。
6. App 归集体系（App/AppGroup/CustomerOrg/Member 关系表）行数多且关系行自带 spend 列，写入聚合的复杂度高；只有做对外 SaaS 计费才需要这套。
7. **onDelete 策略有讲究**：预算行被引用时 Restrict（不许删正在用的预算，`schema.prisma:71,186,208`），成员关系级联 Cascade（`schema.prisma:1027` 复合主键天然级联语义）——删除路径在引用声明里就地定义，比在 service 层散布检查可靠。
8. **组织角色与团队角色不对称**：组织角色在 OrganizationMembership.user_role，团队角色在 TeamTable.members_with_roles JSON——两套角色两个存储位置，读取方要分头处理；照搬前先统一。
9. **Project 是可选项**：project_id 在 key 上可空、团队可以没有项目——归集层是按需启用的，schema 不强迫分层；简单部署可以 org→team→key 三层跑通。

## 来源

- [1] [oss] BerriAI/litellm @ commit `8a9378c`，快照经 GitHub tarball 获取；许可证见快照 `LICENSE`（MIT，enterprise 目录除外）。

## 未核实

- 团队角色（members_with_roles）的读取优先级与数组列的废弃计划。
- 邀请过期扫描与提额审批通过后的自动调额写路径。
- App 归集与 customer 层级的运行时写入（`litellm/proxy/auth/customer_*` 只见了文件名）。
- `LiteLLM_SubscriptionAccountTable`、`LiteLLM_AccessGroupTable` 的列级设计。
- TeamMembership 缓存 TTL 5 秒（`auth_object_prefetch.py:31`）是否为最终值（常量定义未读）。
