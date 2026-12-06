# InvenTree 生产工单域深读：BOM 的第二层与第三层展开

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/build.md](schema/build.md)。

基线：inventree/InvenTree @ commit 09fc2a3（master 只读快照，经 GitHub tarball 获取）。本文 `路径:行号` 相对快照内 `src/backend/InvenTree/` 目录，只对该 commit 有效 [1]。全景见 [object-map.md](object-map.md)，卡片见 [inventory-inventree.md](../../cards/inventory-inventree.md)。

## 1. 这个子域要解决的业务问题

BOM（见 [part-and-bom.md](part-and-bom.md)）回答「造一个 A 需要什么」，工单域回答「这一次造 N 个 A 的执行细节」：

1. **开工门槛**：BOM 没校验、料已停用，能不能开工？——可配置的硬门槛。
2. **计划层**：每个 BOM 行在本次工单里要 allocate 多少（含损耗与取整），行上可调数量但 BOM 原件不动。
3. **执行层**：具体从哪个 StockItem 领了多少，装进了哪个序列号产物；产出 StockItem 何时生成、挂在哪个工单下。
4. **多层工单**：先造子件再造父件的依赖关系（Build.parent 树）。

InvenTree 用三张表分工：Build（工单）→ BuildLine（计划行）→ BuildItem（领料/产出分配）。

## 2. 实体与关系

```mermaid
erDiagram
    Part ||--o{ Build : "被生产"
    Build ||--o{ Build : "parent（多层工单）"
    Build ||--o{ BuildLine : "1:1 BOM 行"
    BomItem ||--|| BuildLine : "bom_item"
    BuildLine ||--o{ BuildItem : "分配明细"
    StockItem ||--o{ BuildItem : "领用的料"
    StockItem |o--o| BuildItem : "install_into（产物）"
    StockItem }o--|| Build : "产出归属 build"
```

## 3. 每张表的非显然列、约束与索引

### Build（`build/models.py:105` 起）

常规列带过：id、title、batch、link、notes、creation_date、target_date、completion_date。

- `reference`（`build/models.py:295-303`）：唯一 + default=generate_next_build_reference + 校验器——单号在字段级自带生成器，创建即有号。
- `reference_int`：save() 里 validate_reference_field 回写（`build/models.py:203`），与订单域同一镜像手法。
- `part`：本次要生产的物料；save() 在首次创建或换料时校验两个全局设置门槛——BUILDORDER_REQUIRE_VALID_BOM（BOM 未校验拒绝）与 BUILDORDER_REQUIRE_ACTIVE_PART（`build/models.py:206-219`）。「门槛是配置不是硬编码」。
- `quantity`：目标产量；completed 部分由产出 StockItem 汇总。
- `parent`（TreeForeignKey）：多层工单（先造板再装整机）；MPTT 树列 + `MPTTMeta.order_insertion_by = ['reference']`（`build/models.py:153-156`）。对照 Part 刻意禁用 order_insertion_by（`part/models.py:564-568`）：工单量小、按号有序展示收益大；部件量大、平移成本高就关掉——同一机制两种决策。
- `take_from`：默认领料库位（空 = 全仓库）。
- `external`：委外工单标志（docstring 131）——委外不改变「产出到 StockItem」的模型，只改领料/收货流程。
- `completed_by` / `issued_by` / `responsible`：三种人语义分开（完成人/发起人/负责人），responsible 指向 Owner 多态代理（docstring 138-140）。
- `sales_order`（SET_NULL）：工单产出直接挂销售单（docstring 128）——生产与需求侧的钩子。
- 状态：STATUS_CLASS = BuildStatus（`build/models.py:144`），PENDING→IN PROGRESS→…，活跃码集合由 BuildStatusGroups 定义（get_overdue_filter 用它，165-172）。

### BuildLine（`build/models.py:2245` 起）

- `build` + `bom_item` + `quantity`：把 BOM 行「实例化」为本工单的计划行；unique_together (build, bom_item)（`build/models.py:2251-2252` 一带）——一行 BOM 在一个工单里只有一条计划。
- 计划数量 = BOM.quantity × 工单.quantity + 损耗（attrition/setup/rounding 的计算在 BOM 行的方法里，见 [part-and-bom.md](part-and-bom.md)），BuildLine 存最终计划值——BOM 后续修改不回写已建工单，这是「开工快照」的关键：快照存数量而非整份 BOM。
- AUDIT：行变更进工单历史（AUDIT_PARENT_FIELD 模式）。

### BuildItem（`build/models.py:2365` 起）

- `build_line` / `stock_item` / `quantity` / `install_into`（docstring 2365-2374）：从哪个库存行领多少；install_into 指定装进哪个产物 StockItem。
- unique_together (build_line, stock_item, install_into)（`build/models.py:2381` 一带）——同一行同一料对同一产物只有一条分配；install_into 进约束意味着「同料装进两个不同序列号产物」是两行合法记录。
- 校验（clean，`build/models.py:2385-2440` 一带）：被领料的 Part 必须在 BOM（含变体/替代料展开）；数量不超可用；trackable 料必须指定 install_into 且产物必须属于同一工单；过期料的再分配受限。
- `consumable` 的 BOM 行不进 BuildLine/BuildItem——耗材领用不追踪分配（BuildItemTypes 枚举区分 tracked/untracked，`build/models.py:158-163`）。

### 产出的 StockItem

工单产出不是本域的表：Build 完成时创建新 StockItem 行，行上的 `build` 外键（SET_NULL）回指工单（`stock/models.py:1410-1415`）、is_building 标记生产中（docstring 479）。「在制品」不是独立状态机，就是带 is_building 的 StockItem。

## 4. 状态机与不变量

- **工单状态机**：BuildStatus 码 + StateTransitionMixin；逾期判定 = 活跃码 ∧ target_date 非空 ∧ target_date<=today（get_overdue_filter，`build/models.py:166-172`）——「逾期」是查询期表达式不是冗余列。
- **不变量 1：开工门槛**——REQUIRE_VALID_BOM / REQUIRE_ACTIVE_PART 在 save() 拦截（206-219）。
- **不变量 2：行计划 1:1 对 BOM 行**——(build, bom_item) 唯一（2251-2252）；重复展开由应用层防御。
- **不变量 3：分配守恒**——BuildItem 的领料数量之和 ≤ BuildLine 计划数量；trackable 料的分配必须落到具体产物（clean 校验，2385-2440）。判断：守恒上限的具体校验代码未逐行确认，见未核实。
- **不变量 4：产物归属**——install_into 指向的 StockItem 的 build 必须等于本工单（2403-2420 一带）。

## 5. 典型查询与支撑索引

| 查询 | 路径 | 支撑索引 |
| --- | --- | --- |
| 逾期工单列表 | get_overdue_filter（166-172） | status + target_date（列默认索引） |
| 工单 BOM 计划 | BuildLine.filter(build=...) | build 外键 + (build, bom_item) 唯一 |
| 领料明细 | BuildItem.filter(build_line=...) / (build=...) | build_line/build 外键 |
| 在制品清单 | StockItem.filter(build=..., is_building=True) | stock.build 外键 |
| 部件的历史工单 | Build.filter(part=...) | part 外键 |
| 多层依赖 | parent 树 MPTT get_descendants | MPTT 树列 |
| 分配守恒核对 | BuildLine 聚合 BuildItem.quantity | build_line 外键 |
| 序列号装配追溯 | BuildItem.filter(install_into=...) | install_into 外键（含于唯一约束左前缀） |

## 6. 取舍与坑

- **快照只存数量**：BuildLine 存计划数量而不是整份 BOM 复制品。开工后 BOM 改位号/替代料，历史工单的行仍指原 BomItem——行上 quantity 是当时的，其他属性是现在的。需要强快照（审计要求「当时 BOM 长什么样」）时应加 BOM 版本表或行级 JSON 快照。
- **产出复用 StockItem**：在制品/成品不是新实体，是带 build 外键与 is_building 的普通库存行。好处是产出天然参与库存与追溯；坑是「is_building 的库存不该可分配给销售」这类规则分散在分配校验里（判断：具体拦截点未验证）。
- **install_into 进唯一约束**：把「装配到哪个序列号」纳入 (build_line, stock_item, install_into) 唯一性，同料装多产物是天然多行——比「分配行 + 安装明细表」两级建模轻。照搬前想清楚你的工艺是否需要「一次分配分批安装」。
- **委外只是标志**：external 布尔切换流程而非独立表。若委外需要独立的价格/收货/发票流（子_contractor PO），这个标志就不够了。
- **工单树用 MPTT**：多层制造的依赖深度有限（2-4 层），MPTT 足够；若做 MRP 全量需求展开（递归 BOM），要在应用层做层级限制或物化展开表。

## 7. Build 的列速查（按 docstring 120-142）

| 列 | 语义 | 备注 |
| --- | --- | --- |
| part / quantity | 生产什么、产多少 | 门槛校验挂换料场景（206-219） |
| reference / reference_int | 工单号与镜像 | 295-303；203 回写 |
| parent | 多层工单（先造组件） | docstring 127；MPTT |
| sales_order | 产出直挂销售需求 | docstring 128；SET_NULL |
| take_from | 默认领料库位（空 = 全仓库） | docstring 129 |
| status | BuildStatus 状态机 | 115-116, 144 |
| external | 委外标志 | docstring 131 |
| batch / completion_date | 批次与完成日期 | docstring 132, 135 |
| completed_by / issued_by / responsible | 完成/发起/负责三种人 | docstring 138-140 |
| priority | 工单优先级 | docstring 141 |

## 8. tracked / untracked 两类 BOM 行的执行差异

Build 内部用 BuildItemTypes 枚举区分 ALL / TRACKED / UNTRACKED（`build/models.py:158-163`）：tracked 行（可追踪料）的领料必须落到具体 StockItem 与 install_into 产物；untracked 行（如螺丝胶水）按数量消耗，不需要逐件登记。同一张 BuildItem 表服务两类，区别只在 install_into 是否为空——约束 (build_line, stock_item, install_into) 对 untracked 行是 (行, 料, NULL) 的组合（判断：NULL 在唯一约束中的语义依赖数据库后端，见未核实）。

## 9. 工单域的审计归并

Build 与 BuildLine/BuildItem 的事件都会归并到工单时间线（AUDIT_PARENT_FIELD 模式，BomItem→part 同款机制见 `part/models.py:2948-2949`）。这样「谁改了工单数量」「谁领了料」在一张时间线上按时间可读，不需要分别查三张表的历史。

## 10. 完成一笔工单的数据流

把「点下完成按钮」后的数据流串起来，能看清三张表的分工：

1. **校验**：BuildLine 聚合 BuildItem 数量核对计划完成度（分配守恒，§4 不变量 3）。
2. **产出**：为目标数量创建（或补齐）StockItem 行，行上 build 外键回指工单、is_building 翻转（`stock/models.py:1410-1415`、docstring 479）；trackable 料按 BuildItem.install_into 逐序列号落位。
3. **消耗**：被领用的 StockItem 按 BuildItem.quantity 扣减，耗尽且 delete_on_deplete 的行自动删除（docstring 475）。
4. **收尾**：Build.status 进入完成码、completed_by/completion_date 落值（docstring 135, 138）；分配记录按 docstring 2369-2371 的说明被清理，但审计事件已经把过程固化。

判断：这张「执行即库存事件」的网让工单域不需要自己的流水表——所有过程都在 AuditLogEntry 里，产出/消耗都是 StockItem 行的变化。

## 11. 与采购、销售的衔接点

- 采购行的 build_order 外键（`order/models.py:2384-2390` docstring）让「为某工单采购」可表达——收货直达工单产出。
- 工单的 sales_order 外键（docstring 128）让「为某订单生产」可表达——产出自动关联需求。
- 两个钩子都是 SET_NULL：单据删除不断开历史库存行（对照 `stock/models.py:1410-1415`）。

## 12. 逾期、优先级与排序

- 逾期是查询期表达式不是列：get_overdue_filter（`build/models.py:166-172`）= 活跃状态码 ∧ target_date 非空 ∧ target_date ≤ 今天。没有 overdue 布尔列就没有「忘记刷新」的脏数据，代价是列表查询多一个函数条件——在 status + target_date 的复合过滤下代价可控。
- priority 列（docstring 141）承担排序语义；completion_date 是「实际完成（或预计完成）」的双语义列（docstring 135）——未完成时存预计值，完成时覆盖为实际值，一列两阶段。照搬时想清楚你是否需要把预计与实际拆成两列。
- 工单树（parent MPTT）让「父工单进度 = 子工单进度汇总」能沿树聚合，MPTT 列组是支撑（`build/models.py:153-156` 的树配置）。
- api_instance_filters 在选父工单时排除自己的子树（`build/models.py:182-184`），防止把工单挂成自己的后代——与 Part 变体树的同款防御（`part/models.py:575-577`）互为印证。
- IMPORT_ID_FIELDS = ['reference']（`build/models.py:145`）：导入/集成以工单号为外部标识——业务编号同时是集成主键，这也是它值得唯一索引的原因之一。

## 来源

- [1] [oss] inventree/InvenTree @ commit 09fc2a3（master 分支只读快照，经 GitHub tarball 获取；`路径:行号` 相对快照内 `src/backend/InvenTree/` 目录）

## 未核实

- BuildItem 分配数量上限（≤ BuildLine 计划）的具体校验行未逐行确认。
- BuildStatus / BuildStatusGroups 的完整状态清单未展开。
- is_building 库存禁止分配给销售的拦截位置。
- BuildLine 建表迁移中除唯一约束外的其他索引未核对。
