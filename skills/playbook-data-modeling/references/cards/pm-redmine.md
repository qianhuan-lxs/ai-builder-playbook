# Redmine：项目管理的数据建模与数据库优化

> 一句话定位：Redmine 是 2006 年起持续演进的 Ruby on Rails 开源项目管理 / Issue 跟踪系统，跑在 MySQL / PostgreSQL（开发也可 SQLite）上；它最值得学的是「EAV 自定义字段 + 审计日志（journals）+ 角色权限 + 嵌套集项目树」这四件事如何叠在一张 issues 大表上协同工作。

## 概况

| 项 | 内容 |
| --- | --- |
| 仓库 | redmine/redmine，commit 59a66ef（master 分支只读快照，经 GitHub tarball 获取，无 .git）[1] |
| 行业 | 项目管理 / 缺陷与工单跟踪 |
| 技术栈 | Ruby on Rails（ActiveRecord ORM）；数据库适配器支持 mysql2（含 trilogy）、pg、sqlite3（`Gemfile:75-84`）[1] |
| 许可证 | GPL-2.0-or-later。依据：快照 `LICENSE.txt` 第 5-8 行写明「GNU General Public License … version 2 … or (at your option) any later version」，全文指向 `doc/COPYING`（GPLv2 正文）[1]。GitHub 侧标记 NOASSERTION 是因为 LICENSE.txt 不是标准 SPDX 文本 |
| 规模 | 约 6.1k star（抓取记录 6105，2026-12-04）；表数量：**59 张**（口径见 [领域对象全景](../detail/pm-redmine/object-map.md)）[1] |
| Schema 文件在哪 | 没有 `db/schema.rb`（快照中该文件不存在）；权威 schema 只能从 `db/migrate/001_setup.rb`（初始建表）加上 331 个增量迁移还原，全库共 332 个迁移文件 [1] |

## 这个项目要解决的建模难题

1. **一套固定表结构服务所有行业**：软件开发、建筑、教研都用 Redmine，但每个团队要的字段不一样。它必须回答「不改表结构怎么让用户自建字段」，答案是 EAV 自定义字段，并且字段要能按 tracker（问题类型）、project、role 三个维度控制可见与必填。
2. **工单的每次变化都要可追溯**：状态流转、字段修改、备注都要能回答「谁在什么时候把什么从 A 改成 B」，且评论和字段变更要按时间顺序合成一条时间线。它的答案是 journals + journal_details 两级审计模型。
3. **权限 = 角色 × 项目 × 模块 × 成员（含用户组），还要沿项目树继承**：私有子项目、公开父项目、「非成员」和「匿名」这两个内置角色，都要能在一条 SQL 里算出来。它的答案是 members/member_roles/roles 三张表 + projects 嵌套集列 + enabled_modules 模块开关。
4. **层级无处不在但形状不同**：项目是树（子项目）、Issue 是树（子任务）、枚举（优先级/状态类）是「全局默认 + 项目级覆盖」的两层。三种层级它用了三种建模方式：parent_id + 嵌套集、parent_id + root_id + 嵌套集、自引用 parent_id + 共享 scope。
5. **任何对象都能挂附件、被关注、被点赞**：Issue、新闻、文档、Wiki 页面都要支持附件和 watcher，答案是两张多态表（attachments、watchers）而不是每张业务表挂子表。

## 骨干实体关系

```mermaid
erDiagram
    users ||--o{ members : "加入项目"
    projects ||--o{ members : "拥有成员"
    members ||--o{ member_roles : "多角色"
    roles ||--o{ member_roles : "授予"
    projects ||--o{ enabled_modules : "模块开关"
    projects ||--o{ issues : "包含"
    trackers ||--o{ issues : "分类"
    issue_statuses ||--o{ issues : "当前状态"
    trackers ||--o{ workflows : "定义流转"
    issue_statuses ||--o{ workflows : "old/new"
    roles ||--o{ workflows : "角色可走"
    issues ||--o{ journals : "变更历史"
    journals ||--o{ journal_details : "字段级 diff"
    custom_fields ||--o{ custom_values : "字段定义"
    issues ||--o{ custom_values : "字段取值"
    issues ||--o{ attachments : "container 多态"
```

（省略 time_entries、watchers、enumerations、queries、repositories 等域，全量表清单见[领域对象全景](../detail/pm-redmine/object-map.md)。）

## 子域与深读

| 子域 | 解决什么问题 | 表数量 | 深读 | 表结构 |
| --- | --- | --- | --- | --- |
| 工单域 | 工单本体、类型/状态/状态机、关联、关注、审计时间线、工时 | 9 张 | [work-items.md](../detail/pm-redmine/work-items.md) | [schema](../detail/pm-redmine/schema/work-items.md) |
| 自定义字段域 | 不改表结构让用户自建字段，并控制字段可见性 | 6 张 | [custom-fields.md](../detail/pm-redmine/custom-fields.md) | [schema](../detail/pm-redmine/schema/custom-fields.md) |
| 项目与权限域 | 项目树、成员、角色权限、模块开关如何组成一条可执行的 SQL | 13 张 | [projects-and-permissions.md](../detail/pm-redmine/projects-and-permissions.md) | [projects-and-modules](../detail/pm-redmine/schema/projects-and-modules.md)、[members-and-roles](../detail/pm-redmine/schema/members-and-roles.md) |
| 身份与凭据域 | 用户/组一体、多邮箱、各类令牌、LDAP | 6 张 | 见全景对应小节 | [schema](../detail/pm-redmine/schema/identity.md) |
| 附件与文档域 | 任意对象挂文件，逻辑名与磁盘名分离 | 2 张 | 见全景对应小节 | [schema](../detail/pm-redmine/schema/attachments-and-documents.md) |
| 查询域 | 用户保存的过滤器（三种 STI），可按角色共享 | 2 张 | 见全景对应小节 | [schema](../detail/pm-redmine/schema/queries.md) |
| 代码集成域 | 版本库提交与工单的关联去重 | 5 张 | 见全景对应小节 | [schema](../detail/pm-redmine/schema/repositories-and-changesets.md) |
| Wiki 与协作内容域 | 页面全版本留痕、论坛、新闻、点赞 | 10 张 | 见全景对应小节 | [schema](../detail/pm-redmine/schema/wiki-and-collaboration.md) |
| 配置与枚举域 | 全局 KV 配置、可共享枚举 | 2 张 | 见全景对应小节 | [schema](../detail/pm-redmine/schema/settings-and-enumerations.md) |
| 数据导入域 | CSV 导入任务与行级结果 | 2 张 | 见全景对应小节 | [schema](../detail/pm-redmine/schema/imports.md) |
| 集成与扩展域 | OAuth2 Provider、webhook、点赞 | 5 张 | 见全景对应小节 | [schema](../detail/pm-redmine/schema/integrations.md) |
| 其他 | 非工作日历 | 1 张 | 见全景对应小节 | [schema](../detail/pm-redmine/schema/misc.md) |

## 骨干表逐列解读

以下 18 张表覆盖全部核心子域。常规列（自增 `id`、`created_on`/`updated_on` 时间戳、无约束的整型外键）合并带过，只展开有设计意图的列。

### 1. issues —— 全系统最大的一张宽表（约 30 列）

用途：问题单本体，几乎所有子域的引用中心。

结构：tracker_id、project_id、subject、description、status_id、priority_id、author_id、assigned_to_id（可空）、fixed_version_id、category_id、start_date/due_date、estimated_hours、done_ratio、is_private、lock_version、parent_id/root_id/lft/rgt、closed_on、created_on/updated_on（`db/migrate/001_setup.rb:122-137`；start_date/done_ratio 见 005 号迁移，estimated_hours 见 069 号，is_private 见 20110412065600，closed_on 见 20130215111127）。

非显然列：

- `lock_version` 从第一天就存在（`db/migrate/001_setup.rb:134`）：Rails 乐观锁约定列，并发编辑工单时后提交者收到 StaleObjectError；Redmine 覆写了 `destroy` 来容忍并发批量删除时的过期版本（`app/models/issue.rb:269-271`）。
- `parent_id/root_id/lft/rgt` 四列并存（`db/migrate/20100313132032_add_issues_nested_sets_columns.rb:3-6`）：Issue 子任务是树，同时存 parent_id（直接父，便于上钻）和嵌套集列（一次 BETWEEN 查整棵子树）。复制工单时显式排除 `root_id lft rgt lock_version` 这类结构性列（`app/models/issue.rb:909`）。
- `assigned_to_id` 不只指向人：模型层把用户组 ID 并入查询集合（`app/models/issue.rb:104-109`），表上没有外键约束，靠应用层语义。
- `closed_on` 是派生冗余列（2013 年才加），状态变为 closed 时写入，避免列表页按「关闭时间排序」时去 join 状态表。

主要查询与索引：按项目列工单（`project_id` 索引，`db/migrate/001_setup.rb:139`）、按时间聚合活动流（`created_on` 索引，`db/migrate/20091025163651_add_activity_indexes.rb:7`）、子任务树查询（(root_id, lft, rgt) 复合索引，`db/migrate/20100313171051_add_index_on_issues_nested_set.rb:3`，parent_id 另有索引见 20161220091118）；status/category/assigned_to/fixed_version/tracker/priority/author 七个外键由 20091017213910 批量补齐。没有唯一约束——工单唯一性就是自增 ID。

### 2. projects —— 嵌套集组织树

用途：项目本体，同时是权限边界和功能开关的宿主。

结构：name、description、homepage、is_public、parent_id、identifier、status、lft/rgt、inherit_members、default_version_id、default_assigned_to_id、default_issue_query_id、created_on/updated_on（`db/migrate/001_setup.rb:176-185`；identifier 见 037 号，status 见 051 号，lft/rgt 见 104 号，inherit_members 见 20130202090625，三个 default_* 见 20151031095005、20170309214320、20210705111300）。

非显然列：

- `lft/rgt` 2010 年加入：子树判断从递归变 BETWEEN（`app/models/project.rb:345-351`）；`parent_id` 与嵌套集列并存。
- `status` 是四值整型（active/closed/archived…）：归档项目从列表和权限计算中消失但保留历史；读权限的 SQL 明确放行 ACTIVE+CLOSED、排除 ARCHIVED（`app/models/project.rb:191-196`）。
- `inherit_members` 布尔：子项目显式声明是否沿用父项目成员，避免「隐式继承」造成的权限意外。
- `identifier` 唯一索引 2024 年才补上（`db/migrate/20241213003659_add_unique_index_to_projects_identifier.rb:3`）——之前靠应用层校验。

主要查询与索引：可见项目集合（status + is_public + 嵌套集范围）、子树统计（`lft`、`rgt` 单列索引，`db/migrate/20091220183509_add_lft_and_rgt_indexes_to_projects.rb:3-4`）、按 identifier 路由（唯一索引）。项目可启用哪些 tracker 由 projects_trackers 关联表（唯一索引 (project_id, tracker_id)，`db/migrate/20090312194159_add_projects_trackers_unique_index.rb:4`）。

### 3. enabled_modules —— 每项目的功能开关行

用途：哪些功能模块（issue/ wiki / files / news…）在该项目启用，一行一个模块。

结构：project_id、name（`db/migrate/068_create_enabled_modules.rb:3-6`）。

非显然列/设计：

- 用「白名单行」而非 projects 上的位图/JSON 列：权限 SQL 里一个 `EXISTS (SELECT 1 FROM enabled_modules …)` 就能把「模块未启用」折进 WHERE（`app/models/project.rb:199-200`）。
- 建表迁移在 up 里给存量项目批量插入全部模块（`db/migrate/068_create_enabled_modules.rb:9` 附近的注释），保证语义向后兼容。

主要查询与索引：`(project_id)` 索引（`db/migrate/068_create_enabled_modules.rb:7`）；查询模式固定为「项目 × 模块名存在性」。

### 4. members —— 用户 × 项目的成员关系

用途：一个人（或组）在一个项目里的成员资格。

结构：user_id、project_id、created_on、mail_notification（`db/migrate/001_setup.rb:141-146`；mail_notification 见 075 号迁移）。

非显然列/设计：

- 初版直接带 `role_id`，2009 年拆出 member_roles 后删除（`db/migrate/20090503121510_drop_members_role_id.rb`）——「一个成员多角色」是后来才承认的需求。
- `mail_notification` 放在成员级别而非用户级别：同一个人可以在 A 项目收邮件、B 项目静音，通知偏好是「人 × 项目」的属性。
- user×project 唯一性由唯一索引保证（`db/migrate/20101104182107_add_unique_index_on_members.rb`），模型层再有 validates_uniqueness_of（`app/models/member.rb:28`）。

主要查询与索引：按用户反查「我在哪些项目」（member.rb:21-29 的关联方向），按项目取成员列表；唯一索引同时覆盖这两个方向的前缀。

### 5. member_roles —— 成员与角色的拆分表

用途：一个成员在一个项目里的多个角色，一行一个。

结构：member_id、role_id（`db/migrate/20090503121501_create_member_roles.rb:3-5`）。

设计意图：权限计算要的是「用户在某项目所有角色的权限并集」，先按 user+project 定位成员行，再展开角色，两个方向都是小集合；拆表后角色增删不重写 members 行，审计粒度也更细。

主要查询与索引：无唯一约束（同一成员重复挂同一角色靠模型校验拦截）；查询固定沿 member_id 展开。

### 6. roles —— 权限是序列化数组，不是权限表

用途：角色定义 + 该角色勾选的权限集合。

结构：name、position、assignable、builtin、permissions text、issues_visibility、users_visibility、time_entries_visibility、settings text、all_roles_managed、default_time_entry_activity_id（001 建表 `db/migrate/001_setup.rb:187-189`；其余列分别见 020、059、061、063、20110408103312、20141109112308、20150526183158、20160529063352、20220806215628 号迁移）。

非显然列：

- `permissions` 是 text 列存序列化的权限名数组（`app/models/role.rb:79`），权限清单本身是代码里的静态注册表（Redmine::AccessControl），数据库只存「该角色勾了哪些」。
- `builtin` 整型标记内置角色：0 普通、1 Non member（登录但非成员）、2 Anonymous（`app/models/role.rb:37-38`）——匿名访问的权限也走同一张表，避免权限系统出现第二条路径。
- 三列可见性枚举（issues_visibility 等）把「能看哪些工单/用户/工时」表达成角色上的独立维度，配合行级布尔实现行级 ACL（`db/migrate/20110408103312_add_roles_issues_visibility.rb:3`）。
- `settings` text（2016 年加）存角色级杂项偏好，避免继续加列。

主要查询与索引：角色表很小（个位数到几十行），基本整表缓存；roles_managed_roles 自引用关联有 (role_id, managed_role_id) 唯一索引（`db/migrate/20150528093249_add_unique_index_on_roles_managed_roles.rb`）。最早一版权限是 permissions/permissions_roles 两张表（`db/migrate/001_setup.rb:159-174`），064 号迁移整体删除——从「权限入库」退到「权限在代码、勾选入库」。

### 7. users —— 单表 STI 承载用户、用户组和匿名

用途：所有可登录/可见的主体：真实用户、用户组、匿名用户、系统主体。

结构：login、hashed_password、firstname/lastname、mail_notification（字符串）、admin、status、language、auth_source_id、salt、type、must_change_passwd、passwd_changed_on、twofa_scheme/twofa_totp_key/twofa_totp_last_used_at/twofa_required、avatar_id、last_login_on（`db/migrate/001_setup.rb:203-217`；type 见 080 号，salt 见 20110223180944，mail_notification 从布尔改字符串见 20100129193402，2FA 见 20200826153401/02 与 20210704125704，avatar_id 见 20261020084609）。

非显然列：

- `type` STI：User / Group / AnonymousUser / SystemEntry 共表，组与用户在权限计算里可互换（`db/migrate/080_add_users_type.rb:3`）。
- `mail_notification` 从布尔演进为字符串枚举（only_my_events / none / all…），通知策略数据化而不再加列。
- `mail` 列 2015 年整体删除，邮箱移入 email_addresses 表（`db/migrate/20150113213922_remove_users_mail.rb`）——一个用户多个邮箱、每个邮箱独立通知开关。
- 认证可外置：`auth_source_id` 指向 LDAP 等（001:214），密码列在 LDAP 模式下留空。

主要查询与索引：登录按 login 精确查，PostgreSQL/SQLite 上另有 `lower(login)` 功能索引（`db/migrate/20260319062845_add_index_to_users_lower_login_on_postgres_and_sqlite.rb:4`）；STI 按 type 过滤有 (id, type) 复合索引（`db/migrate/20091017214336_add_missing_indexes_to_users.rb:3`）。

### 8. trackers —— 工单类型 + 类型级默认值

用途：Bug/Feature/Support 这类工单类型，决定可用自定义字段、工作流和默认行为。

结构：name、position、is_in_roadmap、default_status_id、fields_bits、description、private_by_default（`db/migrate/001_setup.rb:198-201`；其余见 021、023、20141029181752、20120705074331、20190315102101、20260520164915 号迁移）。

非显然列：

- `fields_bits` 位标志（2012 年加）：每个 tracker 控制某些核心字段（如 estimated_hours）是否可用，用整数位而不是关联表——选项少且稳定的开关不值得一张表。
- `default_status_id` 2014 年加，同期 issue_statuses.is_default 被删除（`db/migrate/20141029181824_remove_issue_statuses_is_default.rb`）：「新建工单的默认状态」本质是 tracker 的属性（Bug 新建是 New，Support 新建可能是 Waiting），归属修正比保留两处配置更好。
- `is_in_chlog` 列 2021 年被删除（`db/migrate/20210728131544_drop_is_in_chlog_column.rb`）——被版本/路线图取代的死配置敢于移除。

主要查询与索引：表很小，整表读；与项目的适用关系在 projects_trackers。

### 9. issue_statuses —— 状态字典

用途：New / In Progress / Closed 等状态定义。

结构：name、position、is_closed（`db/migrate/001_setup.rb:115-120`；html_color 已删除见 077 号，is_default 已删除见 20141029181824）。

非显然列/设计：

- `is_closed` 是「打开/关闭」语义的唯一判定：列表页 open scope 直接 join 状态表按它过滤（`app/models/issue.rb:89-93`），不开侧表、不冗余 issues.closed 布尔。
- 颜色列 `html_color` 曾入库、后被删除——展示属性从数据退回主题/CSS。

主要查询与索引：小字典表，无专门索引（主键即可）。

### 10. workflows —— 一张表三种规则（STI）

用途：状态机规则 + 字段级权限规则，四个模型共享一张表。

结构：tracker_id、old_status_id、new_status_id、role_id、assignee、author、type、field_name、rule（`db/migrate/001_setup.rb:230-235`；assignee/author 见 20110220160626，type 见 20120714122000，field_name/rule 见 20120714122200）。

非显然列/设计：

- `type` STI 后一张表存两类规则：WorkflowTransition（状态流转）与 WorkflowPermission（字段只读/必填/隐藏），结构差异用 field_name/rule 两列吸收。
- `assignee`/`author` 布尔：把「仅当指派人/报告人变更时才允许该流转」这类条件规则折进行内，而不是新表。
- 组合键语义 = (tracker, role, old_status, new_status)：「某角色在某类型下能否从 A 状态走到 B 状态」，权限和状态机在同一条规则里相遇。

主要查询与索引：(role_id, tracker_id, old_status_id) 复合索引（001 setup 部分各单列索引，复合索引见 init 系列 `wkfs_role_tracker_old_status`）；加载方式是按 tracker+role 整块取回后内存组装状态图。

### 11. journals —— 工单时间线（评论 + 变更合流）

用途：一次保存产生一条 journal（可带评论 notes），是评论与字段变更的统一载体。

结构：journalized_id、journalized_type、user_id、notes、private_notes、updated_on、updated_by_id、created_on（`db/migrate/007_create_journals.rb:8-14`；private_notes 见 20120930112914，updated_on/by 见 20220714093000/93010）。

非显然列：

- journalized_id/type 多态：同一套审计覆盖 Issue 及衍生对象，复合索引 (journalized_id, journalized_type)（`db/migrate/007_create_journals.rb:23`）。
- `private_notes` 行级布尔：同一条时间线里部分笔记只对有权限的角色可见（`app/models/journal.rb:68` 的 visible scope 按角色过滤）。
- `updated_on/updated_by_id` 2022 年才补：编辑笔记要显示「谁最后改了评论」时才发现审计表自身也需要审计字段。
- 旧版审计 issue_histories 只能记状态，007 上线时建新表、迁数据、drop 旧表一步完成（`db/migrate/007_create_journals.rb:36`）。

主要查询与索引：按工单取时间线（复合索引）、跨表按时间聚合活动流（`created_on` 索引，`db/migrate/20091025163651_add_activity_indexes.rb:3`）。

### 12. journal_details —— 字段级 diff

用途：每个变化的字段一条记录：property（attr/attachment）、prop_key（字段名）、old_value、value。

结构：journal_id、property、prop_key、old_value、value（`db/migrate/007_create_journals.rb:15-21`）。

设计意图：property 级 diff 让前端能精确渲染「状态从 New 改为 Closed」而不是重放全量快照；value 统一存字符串（外键值存 ID，显示时翻译）。无唯一约束，按 journal_id 索引 + `order(:id)` 还原顺序（`app/models/journal.rb:31`）——审计追加写不需要去重。

主要查询与索引：`journal_details_journal_id` 索引（`db/migrate/007_create_journals.rb:24`）；按字段过滤历史（如「所有状态变更」）走 journal_detail JOIN（`app/models/query.rb:1507`）。

### 13. custom_fields —— 字段定义是元数据行（STI）

用途：用户自建字段的全局注册表；type 列区分 IssueCustomField / TimeEntryCustomField / ProjectCustomField 等。

结构：type、name、field_format、possible_values text、regexp、min_length/max_length、is_required、is_for_all、is_filter、searchable、editable、visible、multiple、default_value、description、format_store text（`db/migrate/001_setup.rb:54-64`；其余列见 038、086、088、102、20101107130441、20120127174243、20131124175346、20131210180802 号迁移）。

非显然列：

- **字段定义是行不是列**：新增字段 = insert 一行，零 DDL；`field_format` 选择渲染器，校验规则（regexp/长度）也数据化在行上。
- `format_store` text 存每种 field_format 的私有配置（如 user 格式的默认项目角色），避免为每种格式加列（`db/migrate/20131124175346_add_custom_fields_format_store.rb:3`）。
- 可见性三级收敛：visible=true 全可见；false 时只有 custom_fields_roles 里列出的角色可见，查询时生成子查询 SQL 拼进 WHERE（`app/models/custom_field.rb:279-291`）。
- 适用范围：is_for_all 全项目，否则 custom_fields_projects 精选；custom_fields_trackers 限定工单类型；custom_field_enumerations 存枚举型字段的候选值（`db/migrate/20151025072118_create_custom_field_enumerations.rb:3-8`）。

主要查询与索引：按 type 列出字段（(id, type) 索引，`db/migrate/20091017214107_add_missing_indexes_to_custom_fields.rb:3`）；与 tracker/project/role 的关联表各有唯一索引（`db/migrate/20130207181455_add_unique_index_on_custom_fields_projects.rb:15`、20130207175206:15、`db/migrate/20130713104233_create_custom_fields_roles.rb:7`）。

### 14. custom_values —— 多态 EAV 值表

用途：所有对象的全部自定义字段取值。

结构：customized_type、customized_id、custom_field_id、value text（`db/migrate/001_setup.rb:76-81`）。

非显然列/设计：

- 值统一 text：数值/日期都是字符串，过滤和排序在应用层或 SQL 里做类型转换——灵活性换掉严格类型。
- (customized_type, customized_id) 复合索引由专门迁移补建（`db/migrate/066_add_custom_value_customized_index.rb:3`），是「取回某对象所有字段值」的主路径。
- 代价同样教科书：列表页按自定义字段过滤/排序只能 LEFT OUTER JOIN custom_values（`app/models/query.rb:1223`），value 无索引、比较是字符串。

主要查询与索引：按宿主对象取全部值（复合索引）；按字段统计（custom_field_id 索引，`db/migrate/20091017214519_add_missing_indexes_to_custom_values.rb:3`）；删除对象时按复合索引批量清理。

### 15. attachments —— 单表多态 + 磁盘名/逻辑名分离

用途：所有对象的文件挂载。

结构：container_id、container_type、filename、disk_filename、filesize、content_type、digest、downloads、author_id、disk_directory、description、created_on（`db/migrate/001_setup.rb:26-37`；description 见 089 号，disk_directory 见 20121213084931）。

非显然列：

- 逻辑名与物理名分离：用户上传同名文件不冲突，磁盘名带随机串，保存前检查撞车（`app/models/attachment.rb:199`）。
- `digest` 存内容哈希，为增量备份与重复识别留数据。
- `downloads` 行内计数（001:34）：下载热点是单行 UPDATE，接受热点写入换零 join。
- `disk_directory` 按时间分桶，表内只存相对路径（`app/models/attachment.rb:206` 拼路径）。

主要查询与索引：复合 (container_id, container_type)、created_on、author_id、disk_filename——多态反查、活动流、按人找文件、按磁盘名定位四个方向各一条。

### 16. queries —— 用户保存的过滤器（STI + 可见性）

用途：保存的过滤条件、显示列、排序、分组；IssueQuery / ProjectQuery / TimeEntryQuery 三种。

结构：project_id、name、filters text、user_id、is_public、column_names text、sort_criteria text、group_by、type、visibility、options text、description（`db/migrate/013_create_queries.rb:3-9`；其余见 071、20090312172426、20090425161243、20121209123234、20130710182539、20130713111657、20240213101801 号迁移）。

非显然列：

- filters/column_names/sort_criteria/options 全部 text 序列化（`app/models/query.rb:266-269`）：查询定义是 JSON 般的配置数据，不是关系结构——按 schema 演进时只需兼容反序列化。
- `visibility` 整型三值（自己/公开/按角色），公开查询要分享给哪些角色由 queries_roles 关联表（唯一索引 (query_id, role_id)）。
- `type` STI 让一套代码服务三种列表，project_id 为空即全局查询。

主要查询与索引：按用户取「我的查询」（user_id 索引）、按项目取共享查询（project_id 索引）；可见性过滤在 SQL 里拼 Member/MemberRole JOIN（`app/models/query.rb:387-399`）。

### 17. settings —— 带时间戳的 KV 配置表

用途：全局配置项，一行一项。

结构：name varchar(30)、value text、updated_on（`db/migrate/017_create_settings.rb:3-6`；updated_on 见 065 号，name 扩长见 20090318181151）。

非显然列/设计：

- value 序列化整个值（数组/哈希都能存）；name 建普通索引。
- `updated_on` 不只是审计：Setting 用「进程内哈希缓存 + 每请求一次 `SELECT MAX(updated_on)` 对比」做跨进程失效（`app/models/setting.rb:329-334`）。
- name 的 30 字符上限逼出「先扩列再插长名配置」的迁移顺序，被注释永久记录（`db/migrate/017_create_settings.rb:13-16`）——KV 表的 key 长度是会咬人的约束。

主要查询与索引：按 name 点查（settings_name 索引）+ 每 MAX(updated_on) 一次聚合。

### 18. tokens —— 按 action 分型的凭据表

用途：API key、autologin、session、密码找回、注册确认、2FA 备份码、RSS feed 七种凭据。

结构：user_id、action varchar(30)、value varchar(40)、created_on、updated_on（`db/migrate/001_setup.rb:191-196`；value 唯一索引 2013 年补建见 `db/migrate/20130201184705_add_unique_index_on_tokens_value.rb`，updated_on 见 20151024082034）。

非显然列/设计：

- 一张表按 `action` 分型；每种凭据的有效期与最大并存数（max_instances）定义在模型层（`app/models/token.rb:39-45`）：autologin 允许 10 个、session 10 个、recovery 只 1 个且 1 天过期。
- `value` 唯一索引保证查找 O(1) 与令牌不可重复；查询固定 user_id + action + value 语义。

主要查询与索引：tokens_value 唯一索引 + user_id 索引；过期清理按 action 写不同 SQL（判断：凭据类型 × 有效期 × 上限压进一张表比每类一张好维护，代价是清理逻辑分支多）。

### 19. enumerations —— 全局默认 + 项目级覆盖的字典

用途：优先级、工时活动、文档分类等字典，STI 分型 + 可项目级覆盖。

结构：type、name、position、is_default、active、project_id、parent_id、position_name（`db/migrate/001_setup.rb:93-96`；type 见 20090323224724，active 见 20090401231134，project_id 见 20090403001910，parent_id 见 20090406161854，position_name 见 20121026002032）。

非显然列/设计：

- `type` STI：IssuePriority / TimeEntryActivity / DocumentCategory 共表，各自可有不同字段行为。
- `project_id` 为空 = 全局共享；非空 = 项目私有覆盖。共享 scope 是 `where(project_id: nil)`（`app/models/enumeration.rb:39`）。
- `parent_id` 把项目级枚举挂到全局枚举下，删除全局项时可级联处理覆盖项；同 type + project 内 name 唯一（`app/models/enumeration.rb:36`）。

主要查询与索引：default_scope 按 position 排序（`app/models/enumeration.rb:23`）；(id, type) 复合索引（`db/migrate/20091017213113_add_missing_indexes_to_enumerations.rb:3`）、project_id 索引（20090403001910）。

## 性能与数据库优化

1. **多态外键统一补复合索引，顺序是 (id, type)**：custom_values.customized 复合索引由专门迁移补建（`db/migrate/066_add_custom_value_customized_index.rb:3`），attachments (container_id, container_type)、watchers 双方向（(watchable_id, watchable_type) 与 (user_id, watchable_type)）、journals (journalized_id, journalized_type)（`db/migrate/007_create_journals.rb:23`）。反查「这个对象的所有附件/关注者/历史」是系统最高频路径。
2. **STI 表补 (id, type) 复合索引**：20091017213113、20091017214336、20091017214519 等一批「add_missing_indexes」迁移给 enumerations、users、custom_values、auth_sources、custom_fields 补 (id, type)（`db/migrate/20091017214336_add_missing_indexes_to_users.rb:3`）。
3. **嵌套集把递归查询变成 BETWEEN**：projects 与 issues 都有 lft/rgt，子树可见性生成 `lft >= ? AND rgt <= ?` 的范围条件（`app/models/project.rb:345-351`），并单独给 lft/rgt 建索引（`db/migrate/20091220183509_add_lft_and_rgt_indexes_to_projects.rb:3-4`）；issues 用 (root_id, lft, rgt) 三元组复合索引（`db/migrate/20100313171051_add_index_on_issues_nested_set.rb:3`）。用写路径变贵换读路径免递归，适合读多写少的树。
4. **一次迁移给 9 张表补时间索引支撑活动流**：journals.created_on、changesets.committed_on、wiki_content_versions.updated_on、messages/news/issues/attachments/documents/time_entries 的 created_on（`db/migrate/20091025163651_add_activity_indexes.rb:3-11`）——「跨 N 张表按时间倒序聚合」的页面，索引先行。
5. **时间维度反范式列**：time_entries 直接存 tyear/tmonth/tweek 三个冗余整型列（`db/migrate/032_create_time_entries.rb:11-13`），按周/月报工时不再对 date 列做函数运算——用三列存储换掉不可索引的日期函数。
6. **用唯一索引做幂等与去重**：changesets(repository_id, revision) unique（`db/migrate/034_create_changesets.rb:10`，revision 改字符串类型后重建索引见 091 号迁移）、tokens.value unique（20130201184705）、reactions(reactable_type, reactable_id, user_id) unique（`db/migrate/20250423065135_create_reactions.rb:8`）、changesets_issues(changeset_id, issue_id) unique（`db/migrate/040_create_changesets_issues.rb:7`）、members user×project 唯一（20101104182107）、projects.identifier unique（20241213003659）。hook 重复投递、重复关注、重复成员由 DB 兜底。
7. **进程内配置缓存 + MAX(updated_on) 失效**：`app/models/setting.rb:329-334`。多进程部署下每个进程每请求一次聚合查询换零延迟热更新。
8. **按数据库条件建功能索引**：`lower(login)` 只在 PostgreSQL/SQLite 建（`db/migrate/20260319062845_add_index_to_users_lower_login_on_postgres_and_sqlite.rb:4`，带 `if_not_exists`）——同一逻辑 schema 允许不同物理索引。
9. **反范式计数的取舍**：attachments.downloads 行内计数保留；boards 存 topics_count/messages_count/last_message_id 三个计数列支撑版块列表页（`db/migrate/045_create_boards.rb:8-10`）；messages 存 replies_count/last_reply_id（`db/migrate/046_create_messages.rb:9-10`）；projects.projects_count 计数器 2006 年引入后被 106 号迁移删除。判断：计数器列只在「展示频率极高、容忍近似」时保留，树形/层级计数最先被放弃。
10. **查询生成器手写 JOIN 与 EXISTS**：权限可见性直接拼 `EXISTS` 子查询与 INNER JOIN 链（`app/models/query.rb:387-399`、`app/models/project.rb:199-200`），activity provider 的 scope 预先 preload 关联避免 N+1（`app/models/issue.rb:59`）。
11. **乐观锁列 + 应用层兜底**：issues.lock_version（`db/migrate/001_setup.rb:134`）+ `destroy` 容忍 StaleObjectError（`app/models/issue.rb:269-271`），并发安全不引入锁表。
12. **敢于删除**：permissions 表（064）、issue_histories（007）、open_id 表（20211213122101）、issue_statuses.html_color（077）、trackers.is_in_chlog（20210728131544）先后被整体移除，而不是留成死代码。

## 可迁移的建模模式

| 模式 | 本项目怎么做的 | 证据 | 照搬注意 |
| --- | --- | --- | --- |
| 自定义字段（EAV） | 字段定义一张 STI 表（校验规则数据化 + format_store 私有配置），取值一张多态 text 表；可见性用「布尔 + 角色关联表」三级收敛 | `db/migrate/001_setup.rb:54-81`；`app/models/custom_field.rb:279-291` | 列表页按自定义字段过滤要 LEFT JOIN 值表，value 无类型无索引；字段数多、报表重的场景考虑值分类型分表或搜索引擎 |
| 审计与历史版本 | 一次保存一条 journal，字段级 diff 存 details(property, prop_key, old, new)，评论与变更合流成时间线；私密笔记用行级布尔 | `db/migrate/007_create_journals.rb:8-21` | diff 的 old/new 统一存字符串，引用值存 ID 展示时翻译；审计表自身也需要 updated_on/updated_by |
| 权限与 ACL | 角色权限存序列化数组而非权限表；成员/角色拆两级；builtin 整型消化匿名与非成员；可见性是角色上的独立维度列 | `app/models/role.rb:37-38,79`；`db/migrate/064_drop_permissions.rb:2-4` | 权限清单必须由代码静态注册，数据库只存勾选结果；行级过滤的 SQL 生成器是隐性核心资产 |
| 层级树 | 组织树与工单树都用嵌套集（lft/rgt）+ parent_id 双列，BETWEEN 查子树；枚举用「全局默认 + 项目覆盖」 | `db/migrate/20100313132032:3-6`；`app/models/project.rb:345-351` | 嵌套集写路径贵（移动子树更新多行），写频繁的树考虑闭包表或邻接表 + 递归 CTE |
| 状态机 | 流转规则 = (对象类型, 旧状态, 新状态, 角色) 四元组入库，type STI 让同一张表再存字段级权限规则 | `db/migrate/001_setup.rb:230-235`；20120714122000 号迁移 | 规则矩阵 = 类型数 × 状态数 × 角色数，UI 和测试都要按矩阵设计；默认拒绝未配置的流转 |
| 通用附件与引用 | 单表多态挂任意宿主，逻辑名/磁盘名/哈希/计数同表分离，磁盘路径分桶 | `db/migrate/001_setup.rb:26-37` | 多态列必须有 (id, type) 复合索引；磁盘名随机化防止用户名冲突与路径猜测 |
| 幂等与去重 | 外部数据（提交、点赞、令牌、成员）用唯一复合索引兜底重复投递 | `db/migrate/034_create_changesets.rb:10`；`db/migrate/20250423065135_create_reactions.rb` | 唯一索引要和「业务允许重复的条件」对齐（如非序列库存允许空串）；类型变更时记得重建索引 |
| 身份与凭据映射 | 一张 tokens 表按 action 分型承载全部凭据类型，有效期/上限留在模型常量；邮箱独立成表支持多地址 | `app/models/token.rb:39-45`；`db/migrate/20150113194759_create_email_addresses.rb` | 凭据分型的过期清理要按 action 写不同 SQL；登录名大小写敏感性要和索引策略一致 |
| 缓存与一致性 | KV 配置表带 updated_on，进程缓存用 MAX(updated_on) 精确失效 | `app/models/setting.rb:329-334` | 每请求一次 MAX 聚合在配置表极大时才是负担；多实例部署要确认时钟与事务提交顺序 |
| 计数器与反范式 | 下载计数、版块主题/回帖数、消息回复数、工时的年/月/周冗余列 | `db/migrate/032_create_time_entries.rb:11-13`；`db/migrate/045_create_boards.rb:3-11` | 计数列要有唯一维护方（回调或触发器），否则必然漂移；层级计数器最易失真，Redmine 最终删掉了它 |
| 乐观锁 | 标准约定列 lock_version + 框架集成 + 对过期删除的应用层容忍 | `db/migrate/001_setup.rb:134`；`app/models/issue.rb:269-271` | 批量操作路径要显式处理 StaleObjectError，否则乐观锁会在自动化脚本里炸 |
| 软删除（弱化版） | 不设统一 deleted_at：项目用 status 归档，用户用 status 停用，枚举用 active 布尔 | `db/migrate/051_add_project_status.rb:3`；`db/migrate/20090401231134_add_active_field_to_enumerations.rb:3` | 状态机式「停用」比通用软删除列更能表达业务语义，但每张表要自己处理关联可见性 |

## 来源

- [1] [oss] redmine/redmine @ commit 59a66ef（master 分支只读快照，经 GitHub tarball 获取；本文所有 `路径:行号` 相对快照根目录，只对该 commit 有效。许可证声明见快照内 LICENSE.txt，GPLv2 全文见 doc/COPYING；表数量由拆解人遍历 db/migrate/ 全部 332 个迁移统计 create_table/drop_table 得出，口径见领域对象全景）

## 未核实

- star 数 6105 取自本地抓取记录（manifest.tsv，2026-12-04），未到 GitHub 页面复核。
- 「59 张业务表」是基于迁移文件的静态推导；若迁移中存在动态建表或插件建表，实际安装后的表数会不同，未在真实安装的数据库上数过。
- 各索引在 MySQL 与 PostgreSQL 上的实际执行计划收益未做 EXPLAIN 验证，本文只描述 DDL 与代码事实。
- workflows 复合索引 `wkfs_role_tracker_old_status` 的建表迁移号未逐一定位（索引清单来自全量迁移的 add_index 汇总扫描）。
