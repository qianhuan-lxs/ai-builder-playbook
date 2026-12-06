# InvenTree 物料目录与 BOM 域深读：抽象物料、变体树与三层 BOM 的第一层

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/part-and-bom.md](schema/part-and-bom.md)。

基线：inventree/InvenTree @ commit 09fc2a3（master 只读快照，经 GitHub tarball 获取）。本文 `路径:行号` 相对快照内 `src/backend/InvenTree/` 目录，只对该 commit 有效 [1]。全景见 [object-map.md](object-map.md)，卡片见 [inventory-inventree.md](../../cards/inventory-inventree.md)。

## 1. 这个子域要解决的业务问题

电子、机械、化工团队共用一套系统，物料目录必须回答：

1. **一个料是什么**：名称、描述、内部料号（IPN）、修订版（revision）、分类、默认库位、单位。
2. **一个料能干什么**：可销售？可采购？可作为装配？可作为原料？可追踪序列号？——不靠关联表，靠能力布尔。
3. **同族料怎么管**：1000uF/16V 和 1000uF/25V 是「同一颗电容的不同变体」，测试模板和 BOM 应该能从父料继承。
4. **装配关系怎么表达**：造 1 个 A 需要多少 B，位号是什么，允许哪些替代料，损耗怎么算。

解法：PartCategory（分类树）+ Part（既是分类树的叶子又是变体树的节点）+ BomItem（BOM 行）+ 三张外围小表。

## 2. 实体与关系

```mermaid
erDiagram
    PartCategory ||--o{ PartCategory : "parent（MPTT）"
    PartCategory ||--o{ Part : "category"
    Part ||--o{ Part : "variant_of（MPTT）"
    Part ||--o{ BomItem : "part（装配）"
    Part ||--o{ BomItem : "sub_part（原料）"
    BomItem ||--o{ BomItemSubstitute : "替代料"
    Part ||--o{ PartRelated : "part_1/part_2"
    Part ||--o{ PartTestTemplate : "测试模板"
    Part ||--o{ PartStocktake : "盘点"
    Part ||--o{ PartStar : "订阅"
    PartCategory ||--o{ PartCategoryParameterTemplate : "默认参数"
```

## 3. 每张表的非显然列、约束与索引

### Part（`part/models.py:477` 起）

常规列带过：id、name、description、creation_date、creation_user、updated 等。

- `category`：MPTT 外键指向分类树；部件可挂在任意深度的叶子分类。
- `variant_of` + MPTT（`part/models.py:535, 558-568`）：变体树借用 MPTT 的 parent 列（MPTTMeta.parent_attr='variant_of'）。一棵 Part 树既表达「谁是谁的变体」，也支撑「变体族共享模板/库存」的查询。
- `IPN` + `revision`：内部料号与修订版。唯一约束 UniqueConstraint(name, IPN, revision)（`part/models.py:554-556`）意味着同名同料号的不同修订是合法的多行——修订版不是属性而是新记录。判断：这把「版本管理」推给了使用纪律，修订切换（替代关系）需要用户自己维护。
- 能力布尔组（docstring 505-522）：`salable`（可卖）、`assembly`（可装配）、`component`（可作原料）、`purchaseable`（可买）、`trackable`（可追踪序列号）、`testable`（需测试）、`virtual`（虚拟料）、`consumable`（耗材）、`is_template`（模板料）、`active`、`locked`。订单/工单的可选集合全部由这些布尔过滤——不用为每种业务建 Part 子类表。
- `default_location` + `default_expiry`：新建 StockItem 的默认库位与保质期，策略数据化到 Part 行。
- `minimum_stock` / `maximum_stock`：库存预警阈值挂在 Part 上（对全部 StockItem 求和后比较）。
- `bom_checksum` / `bom_validated` / `bom_checked_by` / `bom_checked_date`（docstring 529-531）：BOM 校验缓存。validate_bom() 重算每行 checksum 回写行级 validated，再更新装配级状态；派生列被审计排除（`part/models.py:541-546`）。
- `responsible_owner`：指向 users.Owner（多态人/组代理，`part/models.py:526` docstring）。

索引：MPTT 列组（tree_id/lft/rght/level/parent）自动生成；变体查询与分类聚合都走树列。唯一约束仅 unique_part 一条。

### PartCategory（`part/models.py:77` 起）

- `parent`（TreeForeignKey）+ MPTT 列：分类树。
- `structural`（`part/models.py:129-136`）：结构化分类不允许直接挂 Part，只能作为中间节点；clean() 里检查已有部件数（187-195）。判断：这是把「目录 vs 料箱」的语义压进一个布尔，比两表继承轻得多。
- `default_location`：跨应用外键指向 stock.StockLocation（`part/models.py:119-127`）——分类定义「这类料默认放哪」，与 Part 级 default_location 形成两级默认。
- `default_keywords`：新建部件默认关键词。
- `pathstring`：完整路径字符串，改名/移动时批量重算；审计排除（`part/models.py:98-101`）。

### BomItem（`part/models.py:2944` 起）

- `part` / `sub_part`：装配与原料，两个方向的外键——「谁用到我」与「我需要谁」都可直接查询。
- `quantity`：造一个装配需要的原料数量（Decimal，支持小数）。
- `reference`：位号（如 R1,R2,R3），保持原理图对应关系，纯字符串不解析。
- `inherited`（docstring 2969-2970）：变体装配继承父装配的这行 BOM——继承是行级开关而非装配级开关，混合 BOM（部分继承部分自有）才可能表达。
- `allow_variants`（docstring 2971-2972）：领料时允许用变体料的库存顶替——与 inherited 正交。
- `optional` / `consumable`：可选件与耗材（不追踪库存的行）。
- `setup_quantity` / `attrition` / `rounding_multiple` / `piece_count`（docstring 2963-2968）：四种损耗/计量规则的组合——开机固定损耗、百分比损耗、取整倍数、按根计件（线缆类）。
- `checksum` / `validated`：行级校验缓存，validate_bom() 回写（`part/models.py:2959-2962` 审计排除注释）。
- `AUDIT_PARENT_FIELD = 'part'`（`part/models.py:2948-2949`）：行变更归并进装配的历史时间线。

索引与约束：BomItem 自身未建 DB 唯一约束（同一装配对同一原料的多行由应用层管理）；替代料与关联表各有唯一约束（见下）。

### BomItemSubstitute（`part/models.py:3633` 起）

part + bom_item 两个外键，unique_together (part, bom_item)（`part/models.py:3647`）——一行 BOM 的替代料集合，替代料也是 Part。领料计算时把主料与替代料库存求并集。

### PartRelated（`part/models.py:3763` 起）

part_1 + part_2 双外键，unique_together (part_1, part_2)（`part/models.py:3769`）。对称关系（推荐搭配/替代产品）用两列表达；查询「与我相关的部件」要 OR 两个方向。判断：对称关系没有规定存储顺序（小 ID 在前之类），去重靠唯一约束对 (a,b)/(b,a) 不敏感——若上游未规范化顺序，可能出现 (1,2) 与 (2,1) 双行，此点未读应用层代码确认，见未核实。

### PartTestTemplate（`part/models.py:2779` 起）

key（测试键，IMPORT_ID_FIELDS=['key']，2793）、test_name、method、enabled 等列。docstring 明确：模板沿变体树「递归」生效——变体部件的 StockItem 会继承祖先的测试模板（2781-2783）。生效范围是查询期展开（get_descendants），不物化。

### PartStocktake / PartStar / PartCategoryStar / PartCategoryParameterTemplate

- PartStocktake（2669 起）：盘点快照，date 用 auto_now_add，成本存 cost_min/cost_max 区间（2699-2719）——盘点成本天然不确定，存区间比存点值诚实。
- PartStar / PartCategoryStar：订阅关系，unique_together (part, user)（2734）/ (category, user)（2762）。
- PartCategoryParameterTemplate（364 起）：分类默认参数模板，UniqueConstraint(category, template)（386-390）+ default_value 列——新建部件按分类预填参数，把 EAV 的冷启动成本降下来。

## 4. 状态机与不变量

本域没有显式状态机，但有四条由代码保证的**不变量**：

1. **结构化分类不挂件**：structural=true 的分类必须有零个直接部件（`part/models.py:187-195` clean 校验）。
2. **BOM 校验一致性**：装配级 bom_validated ⇔ 全部行级 validated 且 checksum 匹配（validate_bom() 回写，`part/models.py:529-531`、2959-2962）；工单创建时以它为门槛（BUILDORDER_REQUIRE_VALID_BOM，见 [build.md](build.md)）。
3. **变体树无环**：MPTT 保证变体树是无环的；api_instance_filters 明确在选父时排除自己的子树（`part/models.py:575-577`）——把环防御做进 API 过滤器。
4. **能力布尔决定可参与性**：非 assembly 的 Part 不能有 BOM、非 component 不能出现在别人 BOM 里、非 purchaseable 不出现在采购可选集——由 API 序列化层按布尔过滤（判断：具体拦截点未逐个验证，见未核实）。

## 5. 典型查询与支撑索引

| 查询 | 路径 | 支撑索引 |
| --- | --- | --- |
| 分类树/面包屑 | MPTT 遍历 + pathstring 字符串 | MPTT 列组；pathstring 前缀匹配 |
| 变体族取后代 | MPTT get_descendants（`part/models.py:3017` 附近用于 BOM 候选） | (tree_id, lft, rght) 树列 |
| 取装配的 BOM | BomItem.filter(part=...) | part 外键索引 |
| 取原料被谁使用 | BomItem.filter(sub_part=...) | sub_part 外键索引 |
| 替代料展开 | BomItemSubstitute.filter(bom_item__in=...) | (part, bom_item) 唯一索引后半部分 |
| BOM 校验状态 | 直接读 bom_validated 缓存列 | 主键 |
| 分类下部件计数 | partcount 沿树聚合（`part/models.py:192` 调用） | part.category 外键 + MPTT 树列 |
| 测试模板沿变体取 | 沿变体树 ancestors 的模板并集 | MPTT 树列 |
| 替代关系展开 | BomItem 主料 + BomItemSubstitute 并集后映射库存 | (part, bom_item) 唯一索引 |
| 分类默认参数预填 | PartCategoryParameterTemplate.filter(category=...) | (category, template) 唯一索引 |
| 订阅推送（部件变更） | PartStar.filter(part=...) | (part, user) 唯一索引 |

## 6. 取舍与坑

- **修订版建模为新行而非版本表**：unique_part 三元组让修订版合法共存，但没有 PartRevision 表、没有修订间替代关系。小团队够用；要正式 ECN/工程变更流程时应外接 PLM 或加修订表。
- **能力布尔的扩张风险**：每种新业务加一个布尔列（virtual、consumable…）。列多了以后「一个 Part 到底是什么」要读一排布尔才能回答。备选方案是把角色放进单独的 PartRole 表，代价是多一次 join。
- **MPTT 的写代价在变体树上被放大**：Part 树往往比分类树大几个数量级，插一个变体要平移编号。Part 禁用 order_insertion_by 的注释（`part/models.py:564-568`）就是在给这个成本止血。变体数极大的目录应考虑把变体建模为属性组合（另一个维度表）而不是树。
- **BOM 无版本快照**：BomItem 直接指向当前 Part 定义，没有「工单开工时冻结 BOM」的快照表。InvenTree 靠 BuildLine 保存开工时的行级数量（见 [build.md](build.md)）部分弥补——工单执行中改 BOM 不会改历史工单的行，但行上的其他属性不保证。
- **对称关联表的顺序问题**：PartRelated 用两列存对称关系，若应用层不规范化顺序，同一关系可能存两行；照搬时应规定 (min_id, max_id) 存储约定。
- **盘点是快照不是流水**：PartStocktake 记录盘点时点的成本区间（`part/models.py:2699-2719`），而 StockItem 行上的 stocktake_date/stocktake_user（`stock/models.py:1460-1466`）是「最近一次」语义——两个粒度并存：历史查 PartStocktake，现状看 StockItem。混用两者会得出矛盾的库存值。

## 7. 变体树带来的三件「免费」能力

变体树（variant_of MPTT）在 InvenTree 里支撑了三个查询场景，都不需要额外表：

1. **测试模板继承**：PartTestTemplate 对变体后代自动生效（docstring `part/models.py:2781-2783`），测试计划页沿 get_descendants 取模板并集。
2. **BOM 行继承**：inherited=true 的行被变体装配沿用（docstring 2969-2970），混合继承（部分行自有）是行级开关。
3. **分配放宽**：销售分配与工单领料允许用变体族的库存顶替（allow_variants，docstring 2971-2972）。

判断：这三个能力分别由不同子域消费（测试/装配/库存），却共享同一棵树——「先建树，再让各子域来读」比每个子域建自己的继承表便宜得多。

## 8. 派生列的审计纪律

Part 与 BomItem 都把派生列写进 AUDIT_EXCLUDE_FIELDS：Part 排除 bom_checksum 与 barcode_hash（`part/models.py:541-546`），BomItem 排除 checksum/validated（2959-2962）。理由写在常量旁边的注释里：这些列由 validate_bom()/条码计算自动回写，入审计会把「重算」当成「变更」污染历史。照搬要点：审计排除名单必须与「自动回写派生列」的代码路径同步维护，加一个派生列就同时改两处。

## 9. 分类与库位的「结构化」对称

PartCategory.structural（`part/models.py:129-136`）与 StockLocation.structural（`stock/models.py:218`）是同一设计在两个子域的复用：目录型节点只允许作为树路径存在，不承载业务对象。配合 clean() 校验（分类的校验在 `part/models.py:187-195`），保证「目录里没有料」这条不变量。照搬要点：结构化标志要同时约束「移入业务对象」（clean）与「取消结构化」（有对象时拒绝，同一校验函数覆盖）。

## 来源

- [1] [oss] inventree/InvenTree @ commit 09fc2a3（master 分支只读快照，经 GitHub tarball 获取；`路径:行号` 相对快照内 `src/backend/InvenTree/` 目录）

## 未核实

- PartRelated 应用层是否规范化 (part_1, part_2) 顺序，未读序列化/保存代码确认。
- 「能力布尔过滤 API 可选项」的具体拦截位置（序列化器/查询集）未逐一追踪。
- PartTestTemplate 的 key 生成与唯一性校验细节（validate_unique 被提及但未读实现）。
- BomItem 在同装配同原料多行场景（同料不同位号分组）下是否允许重复，未读应用层校验。
