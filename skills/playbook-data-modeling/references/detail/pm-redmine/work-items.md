# Redmine 工单域深读：issues 与它的字典、状态机、审计

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/work-items.md](schema/work-items.md)。

基线：redmine/redmine @ commit 59a66ef（master 只读快照，经 GitHub tarball 获取）。本文 `路径:行号` 相对快照根目录，只对该 commit 有效 [1]。全景见 [object-map.md](object-map.md)，卡片见 [pm-redmine.md](../../cards/pm-redmine.md)。

## 1. 这个子域要解决的业务问题

工单域要同时满足三种互相冲突的诉求：

1. **工单是记录**：字段要全（类型、状态、优先级、指派、版本、日期、工时估算），列表页要能按任意组合过滤排序。
2. **工单是流程**：不同类型、不同角色能走的状态路径不同，字段在不同状态下可能只读/必填；并发编辑要能发现冲突。
3. **工单是历史**：评论与每一次字段变更都要按时间合成一条可渲染的时间线，且部分笔记要私密。

Redmine 的答案是把「流程」全部数据化到 workflows 一张表，把「历史」数据化到 journals/journal_details，issues 本体只保留当前值。

## 2. 实体与关系

```mermaid
erDiagram
    trackers ||--o{ issues : "type"
    issue_statuses ||--o{ issues : "status"
    trackers ||--o{ workflows : "规则域"
    issue_statuses ||--o{ workflows : "old/new"
    roles ||--o{ workflows : "角色"
    issues ||--o{ issue_relations : "from/to"
    issues ||--o{ watchers : "watchable"
    issues ||--o{ journals : "journalized"
    journals ||--o{ journal_details : "diff"
    issues ||--o{ time_entries : "工时"
    projects ||--o{ issues : "归属"
```

## 3. 每张表的非显然列、约束与索引

### issues（宽表 + 树列 + 乐观锁）

常规列带过：id、tracker_id、project_id、subject、description、status_id、priority_id、author_id、category_id、fixed_version_id、start_date/due_date、created_on/updated_on。

- `lock_version`（`db/migrate/001_setup.rb:134`）：Rails 乐观锁约定。UPDATE 语句自动带 `WHERE lock_version = ?`，并发冲突抛 StaleObjectError；`destroy` 被覆写为容忍 StaleObjectError/RecordNotFound，批量删除父子工单时不中断（`app/models/issue.rb:269-271`）。
- `assigned_to_id` 可空、无外键：语义上可指向用户或用户组，模型层把组的成员展开进查询（`app/models/issue.rb:104-109`）——表上无法表达「多态但限两种类型」，交给应用层。
- `parent_id/root_id/lft/rgt`（`db/migrate/20100313132032_add_issues_nested_sets_columns.rb:3-6`）：子任务树。parent_id 支持直接上钻；lft/rgt 支持一次 BETWEEN 取整棵子树；root_id 让「同一根的兄弟树」不用回溯。移动父节点由 after_save 回调 `update_nested_set_attributes` 维护（`app/models/issue.rb:125`）。
- `is_private`（`db/migrate/20110412065600_add_issues_is_private.rb:3`）：行级私密布尔，与角色上的 issues_visibility 列配合做行级 ACL。
- `closed_on`（`db/migrate/20130215111127_add_issues_closed_on.rb:3`）：状态进入 closed 时写入的冗余列，排序/报表不再 join 状态字典。
- `done_ratio` 与 `estimated_hours`（`db/migrate/005_issue_start_date.rb:4`、069 号迁移）：完成度由状态推导（before_save 回调 `update_done_ratio_from_issue_status`，`app/models/issue.rb:117`）。

索引：project_id（`db/migrate/001_setup.rb:139`）、(root_id, lft, rgt)（`db/migrate/20100313171051_add_index_on_issues_nested_set.rb:3`）、parent_id（`db/migrate/20161220091118_add_index_on_issues_parent_id.rb:3`）、created_on（`db/migrate/20091025163651_add_activity_indexes.rb:7`）、status/category/assigned_to/fixed_version/tracker/priority/author（`db/migrate/20091017213910_add_missing_indexes_to_issues.rb:3-9`）。无唯一约束。

### trackers / issue_statuses（两个小字典）

- trackers.default_status_id：新建工单的默认状态挂在类型上而不是状态表上（`db/migrate/20141029181752_add_trackers_default_status_id.rb:3`），同年删除 issue_statuses.is_default（20141029181824）——「哪个状态是默认」在不同类型下答案不同，归属修正消除了双源。
- trackers.fields_bits（`db/migrate/20120705074331_add_trackers_fields_bits.rb:3`）：位标志控制少量核心字段是否对该类型可用；选项少而稳定时位标志比关联表轻。
- trackers.private_by_default（`db/migrate/20260520164915_add_private_by_default_to_trackers.rb:3`）：新工单默认私密与否也是类型级策略。
- issue_statuses.is_closed 是「打开/关闭」唯一判定：open scope 直接 join 字典按它过滤（`app/models/issue.rb:89-93`）。html_color 曾入库后被删（`db/migrate/077_remove_issue_statuses_html_color.rb:3-4`）。

### workflows（一张表三种规则）

结构：tracker_id、old_status_id、new_status_id、role_id（`db/migrate/001_setup.rb:230-235`），后加 assignee/author 布尔（`db/migrate/20110220160626_add_workflows_assignee_and_author.rb:3-4`）、type STI 列（`db/migrate/20120714122000_add_workflows_type.rb:3`）、field_name/rule 两列（`db/migrate/20120714122200_add_workflows_rule_fields.rb:3-4`）。

- WorkflowTransition 用 (tracker, role, old, new) 四元组表达「该角色能否走这一步」。
- WorkflowPermission 用 field_name + rule（readonly/required）表达「该角色在 old 状态下对某字段的权限」——字段级权限规则复用同一张表，靠 type 列区分。
- assignee/author 布尔把「仅对报告人/指派人开放该流转」折进行内。
- 复合索引 `wkfs_role_tracker_old_status` 加速按 (role, tracker, old_status) 取规则（索引名来自全量 add_index 汇总扫描，建表迁移号未定位，见未核实）。

### issue_relations（方向性关系）

issue_from_id、issue_to_id、relation_type、delay（`db/migrate/042_create_issue_relations.rb:3-7`）。关系有方向（precedes/blocks/relates/duplicated…），延迟天数 delay 只对 precedes 类有意义——delay 列 nullable，语义按 relation_type 分派。2011 年补过唯一索引迁移（20111201201315，具体列未核对）。

### watchers（多态关注）

watchable_type、watchable_id、user_id（`db/migrate/039_create_watchers.rb:3-7`）。两个方向各一条索引：(watchable_id, watchable_type) 反查「谁在看它」、(user_id, watchable_type) 反查「它在看什么」（`db/migrate/20091017213228_add_watchers_user_id_type_index.rb`）。工单创建后作者自动关注由 after_create_commit 回调 add_auto_watcher 完成（`app/models/issue.rb:133`）。

### journals + journal_details（时间线）

- journals：journalized_id/type 多态 + user_id + notes + private_notes + updated_on/updated_by_id（`db/migrate/007_create_journals.rb:8-14`；补列见 20120930112914、20220714093000、20220714093010）。复合索引 (journalized_id, journalized_type)（007:23）。
- journal_details：journal_id + property（attr/attachment）+ prop_key + old_value + value（007:15-21），按 journal_id 索引（007:24）。
- 写入时机：保存工单时 after_save 链调用 create_journal（`app/models/issue.rb:126`）；`init_journal` 在请求处理早期创建一个 pending 的 Journal 对象收集变更（`app/models/issue.rb:893-895`）。
- 复制工单时排除 root_id/lft/rgt/lock_version 等结构性列（`app/models/issue.rb:909`）。

### time_entries（工时）

project_id、user_id、issue_id、hours、comments、activity_id、spent_on + **tyear/tmonth/tweek 三个冗余整型列**（`db/migrate/032_create_time_entries.rb:3-13`）。索引：project_id、issue_id、user_id、created_on、activity_id（索引清单来自全量扫描）。按周/月汇总工时是最高频报表，冗余时间成分列让 GROUP BY 不必对日期列套 YEAR()/MONTH()。

## 4. 状态机与不变量

- **流转合法性**：保存前取 `statuses_allowed = new_statuses_allowed_to(user)`（`app/models/issue.rb:620`），其来源是 workflows 里 (tracker, role) 匹配的 WorkflowTransition 集合；注释明确要求先设置 project/tracker 再求值（issue.rb:585）。未配置的流转默认拒绝。
- **字段级规则**：`workflow_rule_by_attribute(user)` 分别产出 readonly/required 属性清单（issue.rb:688-700），表单渲染与校验共用同一份规则。
- **关闭语义**：status.is_closed 变化触发 closed_on 写入与 done_ratio 重算（before_save 回调，issue.rb:117-119）；关闭工单还会 close_duplicates（同一回调链，issue.rb:117）。
- **树不变量**：lft/rgt 由 after_save 的 update_nested_set_attributes 维护；删除时嵌套集会先 reload 再删，因此 destroy 对过期版本做了兜底（issue.rb:263-271 的注释）。
- **通知不变量**：journal 创建后 send_notification + add_auto_watcher（issue.rb:132-133），「记录」与「通知」解耦在两个回调里。

判断：Redmine 没有把状态机做成独立的运行时引擎，全部规则都躺在一张可查询的表里——审计「谁改了规则」因此也是普通的数据操作。

## 5. 典型查询与支撑索引

| 查询 | 路径 | 支撑索引 |
| --- | --- | --- |
| 列出项目内工单 | `Issue.visible` join projects 后按 project 过滤（`app/models/issue.rb:84-87`） | issues.project_id + projects 嵌套集列 |
| 按状态过滤打开/关闭 | join issue_statuses 按 is_closed（issue.rb:89-93） | issues.status_id |
| 取整棵子任务树 | lft/rgt BETWEEN（结构同 `app/models/project.rb:345-351`） | (root_id, lft, rgt) |
| 工单时间线 | 按 (journalized_id, journalized_type) 取 journals，再按 journal_id 取 details | journals 复合索引 + journal_details.journal_id |
| 按字段过滤历史（如「状态改为 X 的记录」） | journal_details JOIN（`app/models/query.rb:1507`） | journal_details.journal_id |
| 活动流（跨 9 张表按时间倒序） | 各表 created_on/committed_on 倒序合并 | 20091025163651 一次补齐的 9 个时间索引 |
| 工时周报 | GROUP BY tweek/tyear（time_entries） | time_entries 的 project/user/issue 索引 |
| 指派人含组 | assigned_to_id IN (用户 id ∪ 组 id)（issue.rb:104-109） | issues.assigned_to_id |

## 6. 取舍与坑

- **宽表 + EAV 并存**：稳定字段进列（可索引、可约束），易变字段进 custom_values。照搬时先区分「每个工单都有」和「部分工单才有」，别把所有字段都 EAV 化——列表页过滤代价会失控。
- **嵌套集适合读多写少的树**：子任务树的插入/移动要更新区间，写频繁时锁争用明显；如果工单层级浅且只需直接父子，邻接表 + 递归 CTE 更简单。
- **审计两级模型的关键决定**：diff 存 ID 与字符串（prop_key/value），不存展开文本——重放历史时要用「当时的字典值」翻译，字典删除会造成渲染困难；Redmine 用无删除的字典策略（is_closed/active 布尔）回避了大部分问题。
- **乐观锁要贯穿所有写路径**：只在 UI 编辑处理 StaleObjectError、在 API/批量脚本不处理，会让自动化在并发时崩溃；Redmine 在 destroy 层兜底是必要的。
- **workflow 规则矩阵的规模** = 类型 × 角色 × 状态²，规则表会先于业务表膨胀；照搬前先估算矩阵大小，考虑把「角色 × 状态」折叠成角色组。

## 7. 活动流（activity）为什么需要 9 个时间索引

「项目动态」页面要把 issues、journals、changesets、messages、news、documents、attachments、wiki_content_versions、time_entries 按时间倒序合并成一页。没有索引时这是 9 张表的全表排序；20091025163651 一口气补齐（journals.created_on、changesets.committed_on、wiki_content_versions.updated_on、其余五张的 created_on，`db/migrate/20091025163651_add_activity_indexes.rb:3-11`）。

对照：这类「按时间归并多表」的需求在 Redmine 里出现了两次——活动流（时间索引）与工单时间线（复合索引 (journalized_id, journalized_type)）。前者是全局流，后者是对象流，索引设计完全不同。

## 8. 工时的三个冗余列从哪来

time_entries 的 tyear/tmonth/tweek 在写入时从 spent_on 派生（`db/migrate/032_create_time_entries.rb:11-13`）。报表页最常见的是「某人某月/某周工时」，WHERE/GROUP BY 直接落在整型列上。反直觉的一点：三列都建了（年、月、周），但查询「某月」仍应叠加 tyear 条件避免跨年同月号混淆——列存储的是裸数字。

## 9. 时间线的私密笔记如何过滤

journal.visible scope（`app/models/journal.rb:68`）按用户角色过滤 private_notes：只有具备相应权限角色的用户才看得见私密行。注意过滤发生在 journal 层而不是 journal_details 层——私密性是「一条笔记」的属性，不是某个字段 diff 的属性。

## 10. 时间线渲染的最小查询路径

一个工单页的时间线 = 一次 journals 取回（复合索引 (journalized_id, journalized_type)）+ 一次 details 批量取回（按 journal_id IN (...)，`db/migrate/007_create_journals.rb:24` 索引）+ 内存按 journal.id 分组合并。渲染「状态从 New 改为 Closed」需要把 details.prop_key 翻译成人话并把 value/old_value 的外键 ID 解析成字典文本——翻译在应用层，表里只有 ID。

判断：这套「ID 进库、翻译在渲染」的约定让 details 表保持窄，但要求字典记录不可物理删除；Redmine 字典（状态/优先级）也确实全部用布尔停用而非删除。

## 11. issue_relations 与 watchers 的两条反查

- issue_relations 的方向语义：issue_from_id → issue_to_id（`db/migrate/042_create_issue_relations.rb:3-7`）。查询「阻塞我的」与「被我阻塞的」是两个方向的 WHERE——from=我（我依赖它）与 to=我（它等我）。关系类型 precedes 还带 delay 天数，排期联动在应用层换算。没有对称化处理，每个关系一行、两个方向各建索引即可。
- watchers 是 Redmine 里最典型的多态反查场景：两个方向各建一条索引（(watchable_id, watchable_type) 与 (user_id, watchable_type)，`db/migrate/20091017213228_add_watchers_user_id_type_index.rb`）。判断：多态表的双索引是「读路径决定索引」的直接体现——写路径（加关注）频率远低于两个读路径（对象页查关注者、用户页查关注列表）。

## 12. 乐观锁在查询层的影子

lock_version 不只影响 UPDATE：批量操作（复制工单、批量改状态）要显式带上每行的 lock_version 才能保持并发语义；`app/models/issue.rb:909` 复制工单时把 lock_version 与树列一起排除，说明「结构性/并发性列」不参与业务复制。照搬要点：为批量 API 设计 payload 时，lock_version 应作为必填并发令牌，而不是可选字段。

## 来源

- [1] [oss] redmine/redmine @ commit 59a66ef（master 分支只读快照，经 GitHub tarball 获取；`路径:行号` 相对快照根目录）

## 未核实

- workflows 复合索引 `wkfs_role_tracker_old_status` 的建表迁移号（来自 add_index 全量汇总扫描，未打开对应文件）。
- issue_relations 唯一索引（20111201201315）的具体列组合。
- time_entries 各索引的迁移文件号（来自全量汇总）。
- 各查询的 EXPLAIN 计划未验证。
