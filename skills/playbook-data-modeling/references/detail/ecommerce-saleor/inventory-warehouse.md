# Saleor 深读：库存与仓库子域（warehouse + shipping）

> 基线：saleor/saleor @ `f2f4d44`（BSD-3-Clause，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

> 本篇涉及的 2 个子域，每张表的全部字段分别见 [schema/warehouse.md](schema/warehouse.md)、[schema/shipping.md](schema/shipping.md)。

> 解决的问题：多仓多渠道下，「还有多少货」必须同时回答三种口径——账面数、订单已占用、结账临时预留；且预留必须会自动过期。本文所有 `路径:行号` 出自快照 [1]。Saleor 用「总账 + 两本明细账（带/不带租约）」回答。

## 1. 实体与关系

```mermaid
erDiagram
    Warehouse ||--o{ Stock : "stocks"
    ProductVariant ||--o{ Stock : "stocks"
    Stock ||--o{ Allocation : "allocations"
    OrderLine ||--o{ Allocation : ""
    Stock ||--o{ Reservation : "reservations"
    CheckoutLine ||--o{ Reservation : ""
    Channel ||--o{ ChannelWarehouse : "warehouses"
    Warehouse ||--o{ ChannelWarehouse : ""
    ShippingZone }o--|| ShippingMethod : "zones"
    ShippingMethod ||--o{ ShippingMethodChannelListing : ""
```

## 2. 逐表解读

### Warehouse / ChannelWarehouse（saleor/warehouse/models.py:265-307）

- Warehouse：slug 唯一、地址 FK、click_and_collect 开关；B-tree 地址搜索索引叠加（:305-309）。
- ChannelWarehouse：UNIQUE (channel, warehouse)（:274）——渠道可用的仓库集合；`for_channel` 查询用 EXISTS 子查询过滤（:440-452）。

### Stock（:527-550）

- 结构：`warehouse` + `product_variant` 双 FK，UNIQUE (warehouse, product_variant)（:538）——一个变体在一个仓库恰一行；列只有 `quantity`（在库）与 `quantity_allocated`（占用汇总的反范式列，:532-533）。
- 增减用 F() 表达式（:541-550），避免读改写竞态。
- 主要查询与索引：唯一键即查询索引——「某仓某变体的库存」点查；「变体在所有可用仓的总量」经 `StockQuerySet.annotate_available_quantity`（:329-345）：`available = quantity - 子查询(该 stock 的 allocation 求和)`，即读时计算。

### Allocation（:573-594）

- 结构：`order_line` + `stock` FK，UNIQUE (order_line, stock)（:593），`quantity_allocated PositiveIntegerField`。
- 设计意图：订单行的占用是「明细账」——一个订单行可以从多个仓各占一部分；Stock.quantity_allocated 只是它的汇总投影，关键判断（可售量）读明细而非汇总。

### Reservation（:668-693）

- 结构：`checkout_line` + `stock` FK，UNIQUE (checkout_line, stock)（:689）；`quantity_reserved` + `reserved_until DATETIME`（:683-684）；索引 `(checkout_line, reserved_until)`（:690-692）。
- 查询集按 `reserved_until > now()` 过滤未过期（:624-626）；过期行等定时清理或查询时自然失效。
- 判断：这是「租约行」模式——结账不扣 Stock，只插带过期时间的行，放弃结账无需回滚；代价是可用量计算要把未过期预留计入（`annotate_reserved_quantity`，:348-352）。

### PreorderAllocation / PreorderReservation（:597-664）

- 预购体系的占用与预留，UNIQUE 同构；类 docstring 与字段注释标明「3.24 已移除预购 API，模型待删」（:598、:639）。判断：废弃模型保留在库便于历史数据可读，但新项目应及时删表而不是永久挂着。

### 发货（saleor/shipping/models.py）

- ShippingZone：区域=国家集合（countries 字段），渠道经 ShippingZoneChannel 关联。
- ShippingMethod：配送方式与基础价格、type 枚举（按重量/按价格区间计价）。
- ShippingMethodChannelListing：UNIQUE (method, channel)——渠道内价格与可用性（又是渠道切面）。
- ShippingMethodPostalCodeRule：邮编级规则（旧 ZipCodeRule 的替代）。

## 3. 状态机与不变量

- 不变量「不超卖」：`可用量 = Stock.quantity − ΣAllocation.quantity_allocated − Σ未过期 Reservation.quantity_reserved`（warehouse/models.py:329-352 的两个 annotate）；下单创建 Allocation、结账创建 Reservation，两者都在事务里校验可用量。
- 不变量「每仓每变体一行」：UNIQUE (warehouse, product_variant)（:538）。
- 租约不变量：Reservation 只有 `reserved_until > now()` 才参与可用量（:624-626），过期不删也安全。

## 4. 典型查询与索引

- 结账选仓：`WarehouseQueryset.applicable_for_click_and_collect_no_quantity_check` 等用 EXISTS 子查询串联 channel/warehouse/shipping_zone 过滤（:395-438），避免大 JOIN。
- 变体可用量：Stock 唯一键定位行 + Allocation/Reservation 按外键聚合（子查询求和，:330-345）。
- 清理过期预留：`(checkout_line, reserved_until)` 索引反向支持「reserved_until < now()」扫描（:690-692）。

## 5. 取舍与坑

- 学：三层账本（总账/订单明细/会话明细）+「关键判断读明细、汇总列只做展示」。
- 学：租约行（带 reserved_until）代替「扣减+取消回滚」，放弃购物车零成本。
- 学：F() 表达式更新计数。
- 坑：quantity_allocated 反范式列若被误当真值用于超卖判断会出账实不符——Saleor 自己的读路径也只把它当投影。
- 坑：租约模式的可用量查询多一路子查询聚合，读放大明显；高频读库存的场景要配缓存或物化。
- 坑：废弃模型（Preorder*）留库不删是历史包袱，抄的时候别学。

## 6. 选仓逻辑与查询集

- `WarehouseQueryset` 的选仓方法链（saleor/warehouse/models.py:43-263）：先按渠道/配送区域用 EXISTS 子查询过滤仓库（:395-438），注释明确「单个变体的数量可跨多仓拆分」（:178）并按 `variant_id → 总需求量` 建映射再比对各仓可用量（:188-216）——判断：选仓是「可满足性判断」而非「就近分配」，距离优化留给上层。
- `StockWithAvailableQuantity` TypedDict（:28-33）声明了 annotate 后的类型——可用量是查询期派生值，不是持久列。
- `ReservationQueryset.exclude_checkout_lines`（:628-632）：重新计算结账可用量时排除本结账行自己的预留，避免自减。
- PreorderReservation / PreorderAllocation 带与 Reservation 同构的 `(checkout_line, reserved_until)` 类索引（:660-664）。
- Warehouse 的 Meta 在元数据 GIN 之外补了 BTreeIndex（:309，地址/坐标检索用，具体列见模型）。

## 7. 发货域概览

- ShippingZone（区域=国家集合）、ShippingMethod（方式与计价）、ShippingMethodChannelListing（方式×渠道的价格/可用性，UNIQUE 键）、ShippingMethodPostalCodeRule（邮编规则）构成配送主档；本篇未逐列精读，细节进「未核实」。
- 判断：配送与库存的交汇点在 ChannelWarehouse 与 click_and_collect 开关（warehouse/models.py:412-421）——「门店自提」是仓库属性而非配送方式属性。

## 8. 关键字段速览（改写）

```text
Stock：warehouse FK | product_variant FK | quantity | quantity_allocated
  UNIQUE(warehouse, product_variant)
Allocation：order_line FK CASCADE | stock FK CASCADE | quantity_allocated
  UNIQUE(order_line, stock)
Reservation：checkout_line FK CASCADE | stock FK CASCADE | quantity_reserved |
  reserved_until | UNIQUE(checkout_line, stock) | INDEX(checkout_line, reserved_until)
Warehouse：slug(unique) | 地址 FK | click_and_collect 开关
ChannelWarehouse：UNIQUE(channel, warehouse)
```

要点对应 saleor/warehouse/models.py:527-550、:573-594、:668-693、:265-307。

## 9. 选仓判断的步骤（代码顺序改写）

1. 组装「变体 → 该结账需求总量」映射（saleor/warehouse/models.py:188-192）。
2. 对每个变体按渠道/国家过滤可用仓（EXISTS 子查询链，:395-438）。
3. 按仓聚合可用量（annotate_available_quantity，:329-345），与需求总量比较（:201-216）。
4. 判断：只要存在「合计可用 ≥ 需求」即通过，具体拆仓留给履约——数据层只回答可满足性。

## 10. 交接

- 订单行与 Allocation 的关系见[order-fulfillment.md](order-fulfillment.md)；结账侧租约的创建见[checkout-payment.md](checkout-payment.md)；全部表清单见[object-map.md](object-map.md)。

## 11. 补充：不变量与清理

- 「每仓每变体一行」由 UNIQUE (warehouse, product_variant)（saleor/warehouse/models.py:538）硬保证——库存行数上限 = 仓库数 × 变体数，总账表体量可预估。
- 对账查询：`AllocationQueryset.annotate_stock_available_quantity`（:553-567）与 `available_quantity_for_stock`（:560-567）给出「明细账重算可用量」的口径，可用于校准 Stock.quantity_allocated 反范式列。
- `ReservationQueryset.exclude_checkout_lines`（:628-632）：重算结账可用量时排除本结账行自己的预留，避免把自己扣掉。
- 过期租约的清理按 `reserved_until` 扫描（索引 :690-692）；PreorderReservation 同构索引见 :660-664。

## 12. 交接

- 订单行创建 Allocation 的时机见[order-fulfillment.md](order-fulfillment.md)；配送方式与渠道的价格切面见[channel-discount.md](channel-discount.md)。

- 坑：`quantity_allocated` 若被新代码当成权威可用量直接扣减，会与 Allocation 明细漂移——项目自己的读路径也只用它做展示（saleor/warehouse/models.py:329-345）。
- 判断：本子域的「读时计算」把超卖判断留在事务里完成，没有定时对账任务兜底——改造成物化视图或缓存前，先确认事务边界覆盖了所有写路径。
- 学：Stock 行数上限 = 仓库数 × 变体数，总账体量可预估、可分区；Allocation/Reservation 只增不改的流水形态天然适合按时间归档。
## 13. 本篇覆盖的表

| 表 | 一句话 |
| --- | --- |
| Warehouse / ChannelWarehouse | 仓库主档与渠道↔仓库（UNIQUE） |
| Stock | 仓库×变体总账（UNIQUE；quantity + quantity_allocated） |
| Allocation | 订单占用明细（UNIQUE(order_line, stock)） |
| Reservation | 结账租约（reserved_until + 复合索引） |
| PreorderAllocation / PreorderReservation | 预购（已废弃待删） |
| ShippingZone / ShippingMethod / ShippingMethodChannelListing / ShippingMethodPostalCodeRule / ShippingMethodTranslation | 配送主档与渠道切面 |

- 判断：租约（Reservation）与占用（Allocation）的差别只在生命周期管理方式——前者带过期时间自动失效，后者跟订单走；「同一份占用语义用两张表」是为结账放弃场景省回滚。
## 来源

- [1] [oss] saleor/saleor 快照 @ commit `f2f4d44`（经 GitHub tarball 获取，BSD-3-Clause；`路径:行号` 基于该快照根目录）

## 未核实

- 下单/结账路径上创建 Allocation/Reservation 的事务与锁细节（service 层）未展开。
- 过期预留的定时清理任务实现未核对。
- ShippingMethod 按重量/价格区间计价的区间表（是否有 PriceRange/WeightRange 结构）未逐行读。
