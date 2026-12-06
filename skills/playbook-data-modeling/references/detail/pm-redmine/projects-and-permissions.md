# Redmine 项目与权限域深读：树、成员、角色如何拼成一条 SQL

> 本篇涉及的 2 个子域，每张表的全部字段分别见 [schema/projects-and-modules.md](schema/projects-and-modules.md)、[schema/members-and-roles.md](schema/members-and-roles.md)。

基线：redmine/redmine @ commit 59a66ef（master 只读快照，经 GitHub tarball 获取）。本文 `路径:行号` 相对快照根目录，只对该 commit 有效 [1]。全景见 [object-map.md](object-map.md)，卡片见 [pm-redmine.md](../../cards/pm-redmine.md)。

## 1. 这个子域要解决的业务问题

Redmine 的权限模型要同时回答四个问题：

1. **这个用户能看见哪些项目？**——含私有项目、归档项目、匿名访问。
2. **在这个项目里他能做什么？**——按角色勾选的权限，且每个功能模块（issue/wiki/files…）要单独开关。
3. **子项目怎么办？**——子项目可以有自己的成员，也可以显式继承父项目成员。
4. **非成员和匿名用户呢？**——登录但不是成员的人、以及未登录的人，也要有可配置的默认权限。

解法：projects 用嵌套集列把「树」折进 WHERE；members/member_roles/roles 把「谁在哪儿是什么角色」拆成三张小表；enabled_modules 用 EXISTS 子查询把模块开关折进同一条 SQL；builtin 整型让「非成员」「匿名」也走同一条权限路径。

## 2. 实体与关系

```mermaid
erDiagram
    projects ||--o{ projects : "parent/lft/rgt"
    projects ||--o{ enabled_modules : "模块开关"
    projects ||--o{ projects_trackers : "可用类型"
    projects ||--o{ members : "成员"
    users ||--o{ members : "user_id"
    members ||--o{ member_roles : "多角色"
    roles ||--o{ member_roles : ""
    roles ||--o{ roles_managed_roles : "委托"
    projects ||--o{ queries : "共享查询"
    roles ||--o{ queries_roles : "按角色共享"
```

## 3. 每张表的非显然列、约束与索引

### projects（组织树 + 权限边界 + 开关宿主）

常规列带过：id、name、description、homepage、created_on/updated_on。

- `parent_id` + `lft/rgt`（`db/migrate/001_setup.rb:181` 与 `db/migrate/104_add_projects_lft_and_rgt.rb:3-4`）：邻接列负责「直接父子」，嵌套集列负责「整棵子树」。默认排序按 lft——树的中序遍历天然是「父在前、兄弟有序」（`app/models/project.rb:120`）。
- `status` 整型（`db/migrate/051_add_project_status.rb:3`）：active/closed/archived 等多态。归档项目从列表消失但保留历史；读权限的 SQL 放行 ACTIVE+CLOSED、写权限只允许 ACTIVE（`app/models/project.rb:191-196`）。
- `is_public`（001:180）：公开项目的所有模块化动作对匿名/非成员角色开放——权限 SQL 里的 OR 分支。
- `identifier`（`db/migrate/037_add_project_identifier.rb:3`）2010 年代一直是普通列，2024 年才补唯一索引（`db/migrate/20241213003659_add_unique_index_to_projects_identifier.rb:3`）——URL 标识的唯一性长期靠应用层。
- `inherit_members`（`db/migrate/20130202090625_add_projects_inherit_members.rb:3`）：显式继承开关，避免「隐式继承」让父项目成员意外获得子项目权限。
- 三个 default_*（default_version_id、default_assigned_to_id、default_issue_query_id，分别见 20151031095005:5、20170309214320:3、20210705111300:3）：把「新建工单的默认值」配置在项目上，属于典型的「配置数据化到宿主行」。

索引：lft、rgt 单列索引（`db/migrate/20091220183509_add_lft_and_rgt_indexes_to_projects.rb:3-4`）、identifier 唯一索引。项目-类型关联 projects_trackers 有 (project_id, tracker_id) 唯一索引（`db/migrate/20090312194159_add_projects_trackers_unique_index.rb:4`）。

### enabled_modules（功能开关行）

project_id + name 一行一个模块（`db/migrate/068_create_enabled_modules.rb:3-6`），project_id 索引（068:7）。建表迁移在 up 里给存量项目插入全部模块（068:9 附近），保证新列语义对旧数据兼容。选择「白名单行」而不是位图列的原因：模块清单由插件扩展、且要进 EXISTS 子查询——行表对两者都友好。

### members / member_roles / roles（三张小表）

- members：user_id、project_id、created_on、mail_notification（`db/migrate/001_setup.rb:141-146`；mail_notification 见 075 号迁移）。user×project 唯一索引（`db/migrate/20101104182107_add_unique_index_on_members.rb`）；模型校验双保险（`app/models/member.rb:28-29`）。mail_notification 在成员级——同一个人 A 项目收信、B 项目静音。
- member_roles：member_id + role_id（`db/migrate/20090503121501_create_member_roles.rb:3-5`）；同年删除 members.role_id（20090503121510）。「多角色成员」是拆表动机；拆表后角色变更只动子表。
- roles：permissions text 存权限名数组（`app/models/role.rb:79`）；builtin 整型 0/1/2（`app/models/role.rb:37-38`），系统启动时 find_or_create_system_role 保证 Non member/Anonymous 两个内置角色存在（role.rb:293-299）；builtin 还约束可配置的权限集合（role.rb:215-216：非成员角色不能配成员专属权限）。
- roles_managed_roles：自引用 HABTM 表达「该角色可管理哪些角色」，(role_id, managed_role_id) 唯一索引（`db/migrate/20150528093249_add_unique_index_on_roles_managed_roles.rb`）。

### queries 的可见性（与权限域交叉）

共享查询的可见性 SQL 展示了同一套积木的第二种用法：查询自身按 visibility 三值，再拼 Member/MemberRole/Project 的 INNER JOIN 链把「我参与的项目里他人公开的查询」找出来（`app/models/query.rb:387-399`）。queries_roles 唯一索引 (query_id, role_id) 管理按角色共享。

## 4. 状态机与不变量

权限域没有状态机，但有两条**由代码生成 SQL 保证的不变量**：

1. **可见项目集合不变量**：`Project.visible_condition(user)` / `allowed_to_condition(user, permission)` 生成的 SQL 恒为「status 门槛 AND（模块启用 EXISTS）AND（公开 OR 成员身份（经嵌套集范围））」。文档字符串直接给出样例：普通用户是 `((projects.status = 1) AND (projects.is_public = 1 OR projects.id IN (1,3,4)))`，匿名是 `((projects.status = 1) AND (projects.is_public = 1))`（`app/models/project.rb:176-177`），生成逻辑在 189-200。
2. **子树范围不变量**：任何「项目及其子项目」的权限判断都写成 `lft >= ? AND rgt <= ?`（`app/models/project.rb:345-351`）；归档项目在子树遍历中被显式排除（550-551）。嵌套集的 lft/rgt 若与缓存不一致，代码有防御性注释与重算路径（422-447）。

判断：把权限写成「查询生成器」而不是「先查权限再过滤」是这个域最重要的设计——分页、排序、搜索都能复用同一条 WHERE，且永不越权。

## 5. 典型查询与支撑索引

| 查询 | 路径 | 支撑索引 |
| --- | --- | --- |
| 用户可见项目列表 | visible_condition + 按 lft 排序（project.rb:176-180, 120） | projects.lft / projects.rgt |
| 子树内工单/工时聚合 | lft/rgt BETWEEN（project.rb:345-351） | projects.lft、projects.rgt |
| 判断动作权限 | allowed_to_condition：status + enabled_modules EXISTS + 成员链（project.rb:189-200） | enabled_modules.project_id；members、member_roles、roles 主键 |
| 项目成员列表 | members join member_roles join roles（member.rb:21-29） | members 唯一索引 (user_id, project_id) 前缀 |
| 内置角色保证 | find_or_create_system_role（role.rb:293-299） | roles 小表，无额外索引 |
| 共享查询发现 | visibility + Member/MemberRole JOIN（query.rb:387-399） | queries_roles (query_id, role_id) 唯一 |

## 6. 取舍与坑

- **权限数组 vs 权限表**：Redmine 早期用 permissions/permissions_roles 两张表（`db/migrate/001_setup.rb:159-174`），2007 年删除改用 roles.permissions text（`db/migrate/064_drop_permissions.rb:2-4`）。前提是权限清单在代码里静态注册（Redmine::AccessControl）；如果权限是运行时动态创建的（如 SaaS 功能开关），还是要权限表。
- **嵌套集的写代价**：移动子树会更新一批行的 lft/rgt，且要处理缓存失效（project.rb:422-447 的注释展示了真实世界的防御）。树稳定、读密集时才选它。
- **成员继承用显式开关**：inherit_members 让权限边界可预测；隐式继承（沿树递归找成员）会让「谁能访问什么」变得不可审计。照搬时坚持显式。
- **builtin 角色是收纳特殊主体的地方**：匿名、非成员都复用同一张角色表和同一条 SQL，权限系统只有一条路径。自造权限系统最常见的错误是给匿名单独开一条旁路。
- **唯一约束补齐的滞后**：projects.identifier 直到 2024 年才有唯一索引、members 唯一索引 2010 年才补——靠应用层校验的唯一性总有脏数据窗口期；新表应该在迁移里一次性建好唯一约束。

## 7. 一条权限 SQL 的完整分解

以「用户 u 能看到哪些项目」为例，`allowed_to_condition`（`app/models/project.rb:189-200`）生成的条件可分解为四段：

```sql
projects.status IN (1, 5)              -- ① 状态门槛：读权限放行 ACTIVE+CLOSED（191-196）
AND EXISTS (SELECT 1 FROM enabled_modules em   -- ② 模块门槛（197-200）
            WHERE em.project_id = projects.id
              AND em.name = 'issue_tracking')
AND (projects.is_public = 1            -- ③ 公开分支
     OR projects.id IN (…该用户有成员身份的项目集合…))   -- ④ 成员分支
```

- ③④ 的成员分支再展开一层：members → member_roles → roles.permissions 序列化数组在应用层判断——权限名是否在角色的勾选清单里是 Ruby 侧的集合运算，不进 SQL。
- 「项目及其子项目」版本只是把 ③④ 的 `projects.id IN (…)` 换成 `lft/rgt BETWEEN`（`app/models/project.rb:345-351`）。
- 文档字符串里直接给出成品样例：普通用户 `((projects.status = 1) AND (projects.is_public = 1 OR projects.id IN (1,3,4)))`、匿名 `((projects.status = 1) AND (projects.is_public = 1))`（176-177）。

判断：把 ①②③④ 全部折叠进一条 WHERE 意味着分页、搜索、导出天然不越权；代价是每条列表 SQL 都带着 EXISTS 与成员子查询——Redmine 用 members 小表与索引把它压到可接受。

## 8. 嵌套集的维护与自愈

- 分类：`sorted` scope 按 lft 排序就是树的中序展示（`app/models/project.rb:120`）。
- 防御：project.rb:422-447 附近有一段注释说明「防止过期缓存的 lft/rgt 区间被并发移动打穿」的防御逻辑，并给出按 `lft < ? OR rgt > ?` 的查询（447）——嵌套集与 ORM 级缓存共存时，区间失效是真实 bug 来源。
- 历史路径：projects.parent_id 2006 年就有（001:181），lft/rgt 2010 年补（104 号迁移）——先邻接后嵌套集的演进顺序，说明树查询性能是被列表页逼出来的。

## 9. 内置角色与特殊主体的收纳

- builtin=1（Non member）：登录但非任何成员的用户；builtin=2（Anonymous）：未登录（`app/models/role.rb:37-38`）。系统启动时 find_or_create_system_role 保证两者存在（role.rb:293-299）。
- builtin 角色还能配置权限，但可配置集被裁剪：非成员角色不能配「仅成员」权限、匿名不能配「仅登录」权限（role.rb:215-216）。
- users_visibility / issues_visibility / time_entries_visibility 三个维度列让「能看见哪些用户/工单/工时」独立成角色属性（分别见 20141109112308、20110408103312、20150526183158 号迁移）——可见性是角色的属性而不是权限项，这个区分值得记住：权限答「能不能改」，可见性答「能不能看」。

## 10. 用户组的两条路径：身份继承 vs 项目成员

users 表的 type=Group 让「组」成为一等主体（`db/migrate/080_add_users_type.rb:3`），组与人的关系在 groups_users（`db/migrate/20090704172355_create_groups_users.rb:3-5`）。组在权限域有两条介入路径：

1. **作为工单指派对象**：assigned_to_id 可指向组，查询时把组成员展开进 ID 集合（`app/models/issue.rb:104-109`）——这是「身份继承」路径。
2. **作为项目成员**：members.user_id 的语义是 Principal（用户或组，`app/models/member.rb:22`）——整个组可以是一个项目的成员，组挂角色后所有组员在项目内获得该角色。这是比逐人添加便宜得多的授权路径。

判断：两条路径共享 users 单表是 Redmine 权限系统「只有一条路径」原则的延续；代价是 members.user_id 的外键语义要靠约定（指向 Principal 而非 User），新项目可用显式的 member_type/member_id 多态列换取清晰度。

## 11. 典型查询补充

| 查询 | 路径 | 支撑索引 |
| --- | --- | --- |
| 我参与的项目（含组） | members join member_roles，user_id IN (我的 id ∪ 我的组 id) | members 唯一索引 (user_id, project_id) 前缀 |
| 子项目成员继承 | inherit_members=true 时沿父链取成员 | projects 嵌套集列 |
| 项目可用工单类型 | projects_trackers join trackers | (project_id, tracker_id) 唯一索引 |
| 模块开关判断 | enabled_modules EXISTS（project.rb:199-200） | enabled_modules.project_id |
| 角色可管理的角色 | roles_managed_roles 双向 | (role_id, managed_role_id) 唯一索引 |
| 组成员展开为可见项目 | groups_users join members（member.user_id 含组） | groups_users 双外键；members 唯一索引 |

判断：组成员展开在应用层完成（先取组 id 列表再 IN 查询），不在 SQL 里递归——组没有嵌套组（Redmine 不支持组中组，判断：未读到嵌套组支持），所以一次展开即收敛。

## 来源

- [1] [oss] redmine/redmine @ commit 59a66ef（master 分支只读快照，经 GitHub tarball 获取；`路径:行号` 相对快照根目录）

## 未核实

- enabled_modules 建表迁移中对存量项目批量插入的具体实现行（068:9 之后未逐行读）。
- 嵌套集重算的具体触发时机（422-447 的调用方）未完整追踪。
- queries 的 visibility 三值常量定义处未打开确认。
- 权限 SQL 在大型实例上的性能无实测数据。
