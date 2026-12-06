# Redmine 自定义字段域深读：EAV 的教科书实现与代价

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/custom-fields.md](schema/custom-fields.md)。

基线：redmine/redmine @ commit 59a66ef（master 只读快照，经 GitHub tarball 获取）。本文 `路径:行号` 相对快照根目录，只对该 commit 有效 [1]。全景见 [object-map.md](object-map.md)，卡片见 [pm-redmine.md](../../cards/pm-redmine.md)。

## 1. 这个子域要解决的业务问题

Redmine 无法预知安装者要哪些字段：软件团队要「复现步骤」「浏览器版本」，硬件团队要「板卡型号」「批次号」。需求是：

1. 管理员不改表结构就能新建字段，并指定字段类型（文本、列表、用户、日期……）、校验规则、默认值。
2. 字段不是全局一刀切：Issue、时间条目、项目、用户各自有自己的字段集合；一个字段还可以只对某些工单类型、某些项目生效。
3. 字段有可见性：客户能看到「严重程度」，但看不到「内部成本」——按角色控制字段是否可见。
4. 列表页要能按自定义字段过滤、排序、分组。

解法是六张表：一张定义表（STI 分域）、一张多态值表、三张适用范围关联表、一张枚举候选值表。

## 2. 实体与关系

```mermaid
erDiagram
    custom_fields ||--o{ custom_values : "定义"
    issues ||--o{ custom_values : "customized 多态"
    custom_fields ||--o{ custom_fields_trackers : "适用类型"
    trackers ||--o{ custom_fields_trackers : ""
    custom_fields ||--o{ custom_fields_projects : "适用项目"
    projects ||--o{ custom_fields_projects : ""
    custom_fields ||--o{ custom_fields_roles : "可见角色"
    roles ||--o{ custom_fields_roles : ""
    custom_fields ||--o{ custom_field_enumerations : "候选值"
```

## 3. 每张表的非显然列、约束与索引

### custom_fields（定义表：把校验规则当数据存）

常规列带过：id、type（STI）、name、description、position。

- `type` STI（`db/migrate/001_setup.rb:55`）：IssueCustomField / TimeEntryCustomField / ProjectCustomField / UserCustomField / VersionCustomField / GroupCustomField 各是子类。一套代码服务六种宿主，`customized_class` 由子类声明。
- `field_format`（001:57）：渲染器/编辑器类型（string/text/int/float/date/list/user/version/attachment/link/bool…），与 type 正交——type 决定挂在谁身上，field_format 决定怎么展示和校验。
- `possible_values` text（001:58）：列表字段的候选值序列化存储；后来复杂候选值改用 custom_field_enumerations 行表。
- `regexp` + `min_length`/`max_length`（001:59-61）：校验规则数据化；2013 年移除了两列的默认值（`db/migrate/20131214094309_remove_custom_fields_min_max_length_default_values.rb`），让「无限制」成为显式配置。
- `is_required` / `is_for_all` / `is_filter` / `searchable` / `editable` / `multiple`（001:62-63 与 038、086、102、20120127174243 号迁移）：字段行为开关全部是列，不加运行时配置表。
- `visible`（`db/migrate/20101107130441_add_custom_fields_visible.rb:3`）：true 全可见；false 时只有 custom_fields_roles 里登记的角色可见。
- `default_value` text（`db/migrate/088_add_custom_fields_default_value.rb:3`）。
- `format_store` text（`db/migrate/20131124175346_add_custom_fields_format_store.rb:3`）：每种 field_format 的私有配置（如 user 格式的默认项目角色）序列化在这一个口袋列里，避免为每种格式加列。

索引与约束：(id, type) 复合索引（`db/migrate/20091017214107_add_missing_indexes_to_custom_fields.rb:3`）；三张关联表各有一个唯一索引（custom_fields_trackers `db/migrate/20130207175206_add_unique_index_on_custom_fields_trackers.rb:15`、custom_fields_projects `db/migrate/20130207181455_add_unique_index_on_custom_fields_projects.rb:15`、custom_fields_roles `db/migrate/20130713104233_create_custom_fields_roles.rb:7`）。定义表本身无唯一约束——同名同类型字段由应用层校验拦截。

### custom_values（多态值表）

结构：customized_type、customized_id、custom_field_id、value text（`db/migrate/001_setup.rb:76-81`）。

- 值统一 text：int/date/bool 都存字符串。「1」「1.0」「true」的语义由 field_format 解释——写入灵活，比较脆弱。
- 多态列的复合索引 (customized_type, customized_id) 2006 年上线后专门补建（`db/migrate/066_add_custom_value_customized_index.rb:3`）：取「某对象全部字段值」是最高频路径。
- custom_field_id 单列索引（`db/migrate/20091017214519_add_missing_indexes_to_custom_values.rb:3`）支撑按字段统计/清理。
- 没有外键：宿主对象删除时级联清理靠应用层；历史上有两次「孤儿值清理」迁移（20210801211024_remove_orphaned_user_custom_values、20241022095140_remove_orphaned_custom_value_attachments）——多态 EAV 的孤儿行是持续维护项，不是一次性问题。

### 三张适用范围关联表 + 枚举候选值表

- custom_fields_trackers / custom_fields_projects：`id => false` 纯关联（`db/migrate/001_setup.rb:66-74`），2013 年补唯一索引。is_for_all=true 的字段不写 custom_fields_projects——「全项目」与「精选项目」互斥，两种语义一列一表分担。
- custom_fields_roles：custom_field_id + role_id（`db/migrate/20130713104233_create_custom_fields_roles.rb`），只在 visible=false 时参与查询。
- custom_field_enumerations：custom_field_id、name、active、position（`db/migrate/20151025072118_create_custom_field_enumerations.rb:3-8`）——枚举字段的候选值从 possible_values text 升级成行表，因为候选值需要排序、停用（active）与位置管理，text 序列化表达不了这些元数据。

## 4. 状态机与不变量

这个子域没有显式状态机，但有三条必须成立的**不变量**，全部由查询生成保证：

1. **可见性不变量**：`visibility_by_project_condition` 生成的 SQL 只有三种形态——字段对所有人可见时是字面量 `1=1`；匿名用户是 `1=0`；否则是「宿主行的 project_id 在（用户的成员项目 ∩ 该字段可见角色）里」的 EXISTS 子查询（`app/models/custom_field.rb:279-291`）。可见性是查询期计算，不落冗余列。
2. **取值不变量**：一个宿主对象对同一字段最多一行值——(model 无唯一约束，Redmine 用应用层保证；multiple=true 的字段用一行存序列化多值，而不是多行)。
3. **域一致性**：字段能挂到哪些宿主由 type STI 决定，custom_values.customized_type 与 custom_fields.type 必须兼容——由 CustomField 的 `customized_class` 映射保证，数据库不约束。

判断：这三条不变量都放在应用层，代价是历史数据会漂移（两次孤儿清理迁移就是证据）；收益是 schema 零 DDL 演进。

## 5. 典型查询与支撑索引

| 查询 | 路径 | 支撑索引 |
| --- | --- | --- |
| 读对象的全部字段值 | 按 (customized_type, customized_id) 取值后内存匹配字段 | custom_values 复合索引（066 号迁移） |
| 列表页按自定义字段过滤 | LEFT OUTER JOIN custom_values + 按 value 比较（`app/models/query.rb:1223`） | 无值索引——全扫或依赖外层选择性 |
| 管理页列出某域字段 | 按 type STI 查询 | custom_fields (id, type) |
| 渲染时算字段可见性 | `1=1` / `1=0` / EXISTS 子查询（custom_field.rb:279-291） | members(user_id)+member_roles(role_id)+custom_fields_roles(unique) |
| 字段候选值排序展示 | custom_field_enumerations 按 position | 表小，无额外索引（20151025072118 无 add_index） |

## 6. 取舍与坑

- **EAV 的读写不对称**：写（一次 insert）便宜，读（过滤/排序）贵。列表页按自定义字段过滤的 JOIN 无索引可用，字段值基数大时是全表扫描。Redmine 的缓解方式是「查询定义序列化 + 用户显式选择过滤字段」，而不是实时优化。若你的场景是高频报表，考虑值按类型分表（numeric/date/text 各一张）或同步到搜索引擎。
- **value 统一 text 的类型漂移**：同字段历史值可能混存「1」和「1.0」；排序按字符串进行。Redmine 接受这个缺陷，因为字段类型转换的历史需求极少。
- **孤儿行是持续成本**：多态值表没有外键，宿主删除的清理路径必须覆盖每一种宿主；Redmine 在 2021、2024 年还在写孤儿清理迁移。照搬者应该在删除宿主的代码路径里就地清理，并配一个定期对账任务。
- **可见性放查询期还是存储期**：Redmine 选择查询期（SQL 子查询），好处是权限调整立即生效、无冗余数据；代价是每条涉及自定义字段的列表查询都带上权限子查询。字段数少、权限模型简单时可以考虑冗余「可见性版本号」列做物化。
- **possible_values text → 行表的演进路径值得复用**：先序列化快速上线，候选值需要管理元数据（排序/停用）后再拆表。custom_field_enumerations（20151025072118）就是这个二次建模的产物。

## 7. 两种「候选值」的分工

Redmine 同时存在三种承载「字段取值范围」的地方，边界清晰：

| 位置 | 存什么 | 何时用 |
| --- | --- | --- |
| `custom_fields.regexp` + min/max_length（001:59-61） | 自由输入的校验规则 | 文本类字段，值不可枚举 |
| `custom_fields.possible_values` text（001:58） | 简单候选值序列化 | 列表字段的轻量场景（2006-2015 的唯一方式） |
| `custom_field_enumerations` 行表（20151025072118:3-8） | 需要排序/停用的候选值 | 列表字段的正式场景（2015 年起） |

判断：候选值从口袋列升级到行表的触发条件是「候选值获得了自己的属性」——position（排序）、active（停用）。同样的判断也适用于你自己的枚举设计：候选值一旦要管理，就值得一张表。

## 8. 管理操作对数据的三种影响

1. **删除字段**：custom_fields 行删除 + 级联清理 custom_values（应用层）；字段定义是行，所以删除是廉价的。
2. **修改 field_format**：历史 value 仍是旧格式写出的字符串——渲染按新格式解释旧值可能失真；Redmine 不做格式迁移。判断：EAV 的格式变更天然是破坏性的，管理界面应提示而非静默允许。
3. **改可见性/适用范围**：立即生效（查询期计算），无回填脚本——这是「权限查询期计算」的最大红利。

## 9. 与宿主对象生命周期的一致性

- 宿主删除 → custom_values 按 (customized_type, customized_id) 复合索引批量清理（066 号迁移建的索引就是为这类清理与读取）。
- 历史上仍出现两次孤儿清理迁移（20210801211024_remove_orphaned_user_custom_values、20241022095140_remove_orphaned_custom_value_attachments）——说明至少两条宿主删除路径曾经漏清理（用户与附件）。结论：多态 EAV 的每个新宿主接入，都要同时接入「删除时清值」的钩子，并在 CI 里加一条孤儿行对账断言（判断）。

## 10. 查询示例（按代码还原的形态）

按自定义字段过滤 issue 列表时，query.rb 生成的骨架（`app/models/query.rb:1223` 一带）：

```sql
SELECT issues.* FROM issues
LEFT OUTER JOIN custom_values
  ON custom_values.customized_type = 'Issue'
 AND custom_values.customized_id = issues.id
 AND custom_values.custom_field_id = ?
WHERE custom_values.value ...;  -- 比较发生在 value 上，无索引可用
```

对象详情页取全部字段值（高频路径）：

```sql
SELECT * FROM custom_values
WHERE customized_type = 'Issue' AND customized_id = ?;
-- 走 (customized_type, customized_id) 复合索引（066 号迁移）
```

字段可见性子查询（custom_field.rb:287-291 还原）：

```sql
? .project_id IN (SELECT DISTINCT m.project_id
                  FROM members m
                  JOIN member_roles mr ON mr.member_id = m.id
                  JOIN custom_fields_roles cfr ON cfr.role_id = mr.role_id
                  WHERE m.user_id = ? AND cfr.custom_field_id = ?)
```

## 来源

- [1] [oss] redmine/redmine @ commit 59a66ef（master 分支只读快照，经 GitHub tarball 获取；`路径:行号` 相对快照根目录）

## 未核实

- custom_values 对 multiple 字段的存储细节（单行序列化还是多行）未读 CustomValue 模型确认，正文按「判断」处理。
- 可见性子查询在列表页的执行频率与耗时无实测数据。
- field_format 的完整取值清单未逐个枚举（未读 CustomFieldFormat 注册表）。
