# InvenTree 订单域深读：四类单据一套骨架，行项目与附加费行分表

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/orders.md](schema/orders.md)。

基线：inventree/InvenTree @ commit 09fc2a3（master 只读快照，经 GitHub tarball 获取）。本文 `路径:行号` 相对快照内 `src/backend/InvenTree/` 目录，只对该 commit 有效 [1]。全景见 [object-map.md](object-map.md)，卡片见 [inventory-inventree.md](../../cards/inventory-inventree.md)。

## 1. 这个子域要解决的业务问题

采购、销售、退货、调拨四类单据共享 80% 的结构（单号、状态机、日期组、负责人、备注、项目代号），又在行语义上完全不同（采购行挂 SupplierPart、销售行挂 Part、退货行带状态、调拨行带来源目标库位）。InvenTree 的答案是：

1. **抽象基类 Order** 承载共性（无表），四个具体单据各一张表；
2. **行项目与附加费行分表**：商品行挂料挂价，运费/手续费等附加行只有金额和描述，混在一起会让「取商品行合计」处处要过滤；
3. **销售的「锁库存 → 发货」拆成两张表**：SalesOrderAllocation（行 × StockItem × Shipment）与 SalesOrderShipment（一单多次发货）。

## 2. 实体与关系

```mermaid
erDiagram
    Order ||--o| PurchaseOrder : "具体化"
    Order ||--o| SalesOrder : "具体化"
    Order ||--o| ReturnOrder : "具体化"
    Order ||--o| TransferOrder : "具体化"
    PurchaseOrder ||--o{ PurchaseOrderLineItem : "商品行"
    PurchaseOrder ||--o{ PurchaseOrderExtraLine : "附加费行"
    SalesOrder ||--o{ SalesOrderLineItem : "商品行"
    SalesOrder ||--o{ SalesOrderExtraLine : "附加费行"
    SalesOrderLineItem ||--o{ SalesOrderAllocation : "分配库存"
    StockItem ||--o{ SalesOrderAllocation : "item"
    SalesOrderShipment ||--o{ SalesOrderAllocation : "shipment"
    Company ||--o{ PurchaseOrder : "supplier"
    ReturnOrder ||--o{ ReturnOrderLineItem : ""
    TransferOrder ||--o{ TransferOrderLineItem : ""
```

## 3. 每张表的非显然列、约束与索引

### Order 抽象基类（`order/models.py:367`，无表）

- `reference` + `reference_int`：单号字符串（格式由全局设置定义，REFERENCE_PATTERN_SETTING，`order/models.py:402`）+ 整数镜像。镜像由 mixin 维护（`generic/models/modelmixins.py:199-213`），动机注释直言：不是所有数据库都有等价的字符串转数字能力——排序用整数列，展示用字符串。
- 状态：`status` 用 InvenTreeCustomStatusModelField（各单据自己的状态枚举，如 `order/models.py:807-809`），流转由 StateTransitionMixin + @inventree_transition 驱动，插件可否决（`generic/states/transition.py:270-330`）。
- 锁定不变量：`check_locked()`（`order/models.py:438-453`）——完成的单据锁定；save() 里状态字段变更例外放行（416-427），行项目的 save/delete 也先查订单锁（2208 起的 OrderLineItem.save，2231-2234）。「完成单只许改状态」贯穿单据与行两层。
- 日期组：creation_date / issue_date / start_date / target_date / complete_date（docstring 387-398）——五个日期各司其职（创建/签发/开工/到期/完成），不要用一个 date 字段加类型列模拟。
- `responsible`：负责人指向 users.Owner（人/组多态）。

### PurchaseOrder（`order/models.py:689`）与 SalesOrder（1506）、ReturnOrder（3446）、TransferOrder（3923）

- `reference` 唯一 + default 生成器 + 校验器（PO 的字段定义 `order/models.py:797-805`）。
- PO 的 `supplier` 外键挂 Company；SO 的 `customer` 同理；TO 无对手方（内部调拨）。
- 行的完成进度冗余在单据/行上（TotalPriceMixin 缓存总价，`order/models.py:135`；行 save/delete 回写订单 2226-2262）。

### 行项目：OrderLineItem 抽象（`order/models.py:2208`）+ 四组具体行表

- `quantity`（Decimal 15,5，2264-2271）、`discount`（0-100，2273-2280）。
- `line` + `line_int`（2288-2297）：用户可编辑的行号字符串（如 "10a"）+ 排序用整数镜像（save 时转换 2238-2245）。行号是显示顺序的真相，ID 不承担排序语义。
- `target_date`：行级目标日期，缺省继承订单级（docstring 2218）——多批次交货在同一单内可表达。
- `project_code`（2329-2336）：行级挂项目代号（成本归集维度），独立字典表 ProjectCode。
- PurchaseOrderLineItem（2384）附加列：`part`（挂 SupplierPart）、`received`（已收数量冗余）、`purchase_price`、`build_order`、`destination`（docstring 2384-2390）——「为某工单采购」「收货直送某库位」都建模在行上。
- SalesOrderLineItem（2606）附加列：`part`（挂 Part，分配时可扩到变体后代）、price、shipped 等。
- ReturnOrderLineItem（3775）带 StatusCodeMixin：每行有自己的退货状态（待收/已收/拒绝…），退货是行级流程。
- TransferOrderLineItem（4255）：来源/目标库位对。

### 附加费行：OrderExtraLine 抽象（`order/models.py:2339`）+ 三张具体表

- `description` + `price`（MoneyField 19,6，可负——折让，2373-2381）+ `context` JSONField（2366-2371）。
- context 是 JSON 灵活字段的克制用法：只存插件的自由上下文，无查询需求；对照 Parameter 的 data_numeric 镜像——需要排序过滤的字段 InvenTree 一律实列化。
- 每类单据一张附加行表（PurchaseOrderExtraLine 2580、SalesOrderExtraLine 3267、ReturnOrderExtraLine 3901）——附加费不混进商品行表，也不做多态单表。

### SalesOrderShipment（`order/models.py:2768`）与 SalesOrderAllocation（3293）

- Shipment：一单多次发货，(order, reference) 唯一（`order/models.py:2809-2810`）；含发货日期、追踪号、检查清单等。
- Allocation：line（销售行）+ shipment + item（StockItem）+ quantity（docstring 3293-3300）。分配先于发货：先锁库存（创建分配），发货时按 shipment 批量确认。行允许用变体料：part 的变体后代库存可分配（get_descendants 逻辑 3320-3325 一带）。
- TransferOrderAllocation（4351）：调拨版的分配（来源 StockItem → 目标库位）。

## 4. 状态机与不变量

- **单据状态机**：每类单据一个状态枚举类（PurchaseOrderStatus / SalesOrderStatus / ReturnOrderStatus / BuildStatus 共用 StatusCodeMixin 机制），合法流转由 @inventree_transition 声明（source/target），插件可在流转前否决（ValidationError）（`generic/states/transition.py:270-330`）。
- **完成即锁**：check_locked 基于 status ∈ COMPLETE + UNLOCK_SETTING 开关（`order/models.py:450-453`）——「要不要允许重开已完成单」是全局设置而非代码分支。
- **不变量 1：行不得绕过订单锁**——行 save/delete 均检查订单锁（`order/models.py:2231-2234, 2256-2259`）。
- **不变量 2：总价缓存一致**——行增删改都回写订单（2226-2262），订单总价不独立修改。
- **不变量 3：附加行不算商品行**——两类行分表从物理上隔离，聚合口径不会错。

## 5. 典型查询与支撑索引

| 查询 | 路径 | 支撑索引 |
| --- | --- | --- |
| 逾期未完成单 | status 活跃码 + target_date<=today（get_overdue_filter 模式，`order/models.py:166-172` 同款） | status、target_date（外键/列默认索引） |
| 单号搜索与排序 | reference 精确 + ORDER BY reference_int | reference 唯一索引；reference_int 列 |
| 按供应商聚合采购额 | supplier 分组 + 行金额 | supplier 外键；行 order 外键 |
| 单据详情页行渲染 | 按 order 取行 ORDER BY line_int | 行表 order 外键 + line_int 列 |
| 发货清单 | 按 shipment 取 allocations | allocation 的 line/shipment/item 外键 |
| 库存占用反查 | StockItem → allocations | allocation.item 外键 |
| 变体料分配候选 | part.get_descendants 的库存并集 | MPTT 树列（Part 侧） |

## 6. 取舍与坑

- **四类单据四张表 vs 一张多态单据表**：InvenTree 选择分表（每类独立 status 枚举、行表、附加行表）。代价是「所有单据」的跨类查询要 UNION；收益是每类 schema 自由生长、状态机互不污染。单据类型会持续增加时（质量单、维修单），分表 + 抽象基类的模式可扩展性好。
- **行级退货状态**：ReturnOrderLineItem 每行独立状态，让「部分退货」可表达；若你的业务退货总是整单处理，行级状态是过度设计。
- **reference_int 镜像要全路径维护**：API 导入、批量创建、管理后台都必须走 save() 才会更新镜像；绕过 ORM 的批量写入会漏镜像。对照 StockItem 批量创建路径显式手工补派生值（`stock/models.py:941-943`）。
- **分配表是「软锁库存」**：Allocation 创建并不真正扣库存，发货才转移所有权。并发下同一 StockItem 可能被两个订单同时分配——InvenTree 靠行级数量校验 + UI 提示缓解（判断：未读到 DB 级防超卖约束，见未核实）。若要强一致防超卖，需在分配创建时对 StockItem 行加锁或用扣减计数列。
- **context JSONField 的克制**：只放无查询需求的插件上下文。一旦报表要按 context 里的字段过滤，就该升格为实列或 EAV 参数。

## 7. Order 抽象基类的列清单（四类单据共享）

| 列 | 语义 | 出处 |
| --- | --- | --- |
| reference / reference_int | 单号与整数镜像 | docstring 388；`generic/models/modelmixins.py:199-213` |
| status | 各自的状态枚举 | `order/models.py:807-809`（PO）等 |
| creation_date / issue_date / start_date / target_date / complete_date | 五日期各司其职 | docstring 391-396 |
| responsible | 负责人（Owner 多态，人/组） | docstring 397 |
| project_code | 项目代号（成本归集） | `order/models.py:563` |
| contact | 联系人（校验与 company 同属） | `order/models.py:632`；交叉校验 477-486 |
| order_currency | 单据币种（TotalPriceMixin） | `order/models.py:164-170` |
| created_by / creation_date | 创建人与创建日期自动记录 | docstring 391-392 |

- contact 与 company 的一致性在 clean() 里校验：contact.company ≠ company 直接拒绝（`order/models.py:477-486`）——「关系必须属于同一公司」是应用层不变量。
- responsible 是否必填由每类单据的 REQUIRE_RESPONSIBLE_SETTING 决定（`order/models.py:400, 469-474`）——必填性是配置不是 schema。
- 币种默认取全局/公司默认（currency_code_default 导入，43 行；order_currency 校验器 164-170）。

## 8. 行项目的「进度冗余」与回写时机

- PO 行的 `received`、SO 行的 shipped 等进度列冗余在行上，列表页免聚合（docstring 2387）。
- 行 save/delete 都回写订单（`order/models.py:2226-2262`），订单上的总价缓存（TotalPriceMixin，135 起）随之刷新——回写链是「行 → 订单」单向，订单总价没有独立写入口。
- 行号 line 的语义是「用户可见的显示顺序」：可编辑、可重复（非唯一），排序靠 line_int 镜像（2238-2245）。不要拿自增 ID 当行号，也不要假设行号连续。

## 9. 发货与分配的最小流程

1. 创建 SalesOrderShipment（一单可多次，(order, reference) 唯一，`order/models.py:2809-2810`）。
2. 创建 SalesOrderAllocation：选 StockItem（可以是行的变体族库存，3320-3325 一带）、指定 shipment、数量。
3. 发货确认：按 shipment 聚合全部 allocation 完成出库，StockItem 的 sales_order/customer 外键落位（`stock/models.py:1442-1447, 1365-1371`）。
4. 完成订单 → check_locked 生效，行与单据进入只读（状态变更除外，`order/models.py:416-427`）。

## 10. 四类单据的行结构对照

| 单据 | 商品行挂什么 | 行状态 | 特有列 |
| --- | --- | --- | --- |
| PurchaseOrderLineItem | SupplierPart（货源） | 无独立状态 | received、purchase_price、build_order、destination（docstring 2384-2390） |
| SalesOrderLineItem | Part（分配时扩变体族） | 无独立状态 | price、shipped |
| ReturnOrderLineItem | Part + 状态码 | 行级状态（StatusCodeMixin，`order/models.py:3775`） | 退货判定在行上 |
| TransferOrderLineItem | 来源/目标库位对 | 无独立状态 | 内部调拨无对手方（`order/models.py:4255`） |

判断：行级状态只在「部分完成是常态」的单据（退货）出现——采购用 received 数量、销售用分配记录表达进度，都回避了行级状态机。什么时候给行加状态列，取决于「卡在中间」的行是否需要被单独查询处理。

## 11. 附加费行为什么按单据类型分表而不是通用一行

每类单据一张 ExtraLine 表（2580 / 3267 / 3901），字段同构。若用「一张通用附加行表 + order_type/order_id 多态」，跨类报表简单了，但代价是：外键无法约束到具体单据、每类单据的附加行权限与 API 无法独立演化。InvenTree 的选择偏向「单据域自治」。照搬时数一数你的报表是否真的要跨类合并附加费——多数系统不需要。

## 来源

- [1] [oss] inventree/InvenTree @ commit 09fc2a3（master 分支只读快照，经 GitHub tarball 获取；`路径:行号` 相对快照内 `src/backend/InvenTree/` 目录）

## 未核实

- SalesOrderAllocation 的超卖防护（是否对 StockItem 行加锁）未读到，只确认了变体候选逻辑。
- 各单据状态枚举的完整状态清单未逐一展开（PurchaseOrderStatus 等定义在 status_codes 模块）。
- TransferOrderLineItem 的来源/目标库位列名未逐列确认。
- 行表外键索引为 Django 默认（外键自动建索引），未核对自定义 Meta.indexes。
