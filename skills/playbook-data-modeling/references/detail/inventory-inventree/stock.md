# InvenTree 库存域深读：StockItem、库位树与「序列号并发唯一」的三层防护

> 本篇涉及的 2 个子域，每张表的全部字段分别见 [schema/stock.md](schema/stock.md)、[schema/audit-and-notifications.md](schema/audit-and-notifications.md)。

基线：inventree/InvenTree @ commit 09fc2a3（master 只读快照，经 GitHub tarball 获取）。本文 `路径:行号` 相对快照内 `src/backend/InvenTree/` 目录，只对该 commit 有效 [1]。全景见 [object-map.md](object-map.md)，卡片见 [inventory-inventree.md](../../cards/inventory-inventree.md)。

## 1. 这个子域要解决的业务问题

库存域要同时当三种系统用：

1. **数量账**：一卷 5000 颗电阻是一个 StockItem，数量随出入库增减。
2. **序列号账**：一块已售出的整机是 quantity=1 且带唯一序列号的 StockItem，要能查「这个序列号现在是多少、去过哪里」。
3. **追溯账**：拆分（一卷变两卷）、组装（多颗料变成一个部件）都要留下亲子链，采购/生产/销售来源可查。

InvenTree 的选择是：一张 StockItem 表同时承载三种形态（数量行 / 序列号行 / 拆分父子），库位用 MPTT 树，库存增减不建独立流水表而是进统一审计表（AuditLogEntry，事件码 + deltas）。

## 2. 实体与关系

```mermaid
erDiagram
    Part ||--o{ StockItem : "part（CASCADE）"
    SupplierPart |o--o{ StockItem : "supplier_part（SET_NULL）"
    StockLocation ||--o{ StockItem : "location（DO_NOTHING）"
    StockItem ||--o{ StockItem : "parent（拆分溯源）"
    Build |o--o{ StockItem : "build（SET_NULL）"
    PurchaseOrder |o--o{ StockItem : "purchase_order（SET_NULL）"
    SalesOrder |o--o{ StockItem : "sales_order/customer"
    StockLocationType ||--o{ StockLocation : "location_type"
    StockItem ||--o{ StockItemTestResult : "测试结果"
    Part ||--o{ AuditLogEntry : "AUDIT_PARENT_FIELD"
```

## 3. 每张表的非显然列、约束与索引

### StockItem（`stock/models.py:448` 起，列定义 1316-1466）

常规列带过：id、status、notes、link、updated、metadata。

- `part`（CASCADE，`stock/models.py:1316-1320`）：删除 Part 连带删库存——抽象物料是主数据，删它意味着全删；对比 `location` 用 DO_NOTHING（1336-1342），删库位必须走应用层拦截。同一张表两种删除语义，按「谁是主数据」决定。
- `parent`（MPTT 父列）：拆分溯源链——一卷拆成两卷，两卷的 parent 指向原卷；删除中间节点时子节点重挂到祖父以保持链完整（delete() 逻辑 `stock/models.py:584-611`）。
- `serial`（CharField，nullable，1376-1384）+ `serial_int`（IntegerField default 0，1384）：序列号原值与整数镜像。镜像转换规则可被插件扩展，超过上限裁剪、负数取绝对值（1006-1053）；无法转数字的序列号镜像为 0。
- `quantity`（Decimal 15,5，1402-1405）：数量行与序列号行同表——序列号行 quantity 恒为 1（序列号创建路径强制 `stock/models.py:941-943` 一带）。
- `batch` / `expiry_date`：批次与保质期（1393-1397、1451-1453）；过期料的再分配由 check_expired_allowed 校验把关（BuildItem 侧复用）。
- `stocktake_date` / `stocktake_user`（1460-1466）：最近盘点信息冗余在行上，列表页直接展示免 join 盘点表。
- `purchase_price`（docstring 482）：入库时点的单价快照——历史成本与供应商现价解耦。
- 四个来源/去向外键全部 SET_NULL：`supplier_part`（1325-1329）、`build`（1410-1415）、`purchase_order`（1432-1438）、`sales_order`（1442-1447）、`customer`（1365-1371）——来源单据删除不毁灭实物历史。
- `delete_on_deplete`：数量归零时是否自杀（docstring 475）——耗材料自动清行，序列号料保留壳。

唯一约束：`stock_item_unique_part_serial` 带条件 `condition=Q(serial__isnull=False) & ~Q(serial='')`（`stock/models.py:522-529`）——只约束「真有序号」的行，数量行与空号行不受管辖。注释明确说明它的局限：跨变体树唯一依赖 Part.tree_id，无法写进本表约束（516-521）。

索引：part/location/supplier_part/build/order/customer 等外键各自索引；MPTT 树列组；serial_int 没有显式索引（区间过滤依赖 part 先过滤后扫，见未核实）。

### StockLocation（`stock/models.py:140` 起）

- `parent` + MPTT：库位树；`objects = TreeManager()`（142-146 一带）。
- `structural`（`stock/models.py:218`）：结构节点不存货（与 PartCategory 同款设计）。
- `external`（227）：外部库位——寄售仓/供应商仓，出入外部库位不改变物权，发货确认另有流程。
- `location_type`（241）→ StockLocationType（`stock/models.py:71`）：库位类型字典（图标、默认参数模板），「防静电区」「冷藏区」属性化。
- `owner`（208）：行级归属，指向 users.Owner 多态代理。
- pathstring：路径字符串列，批量重算（与 PartCategory 同机制）。

### StockLocationType（`stock/models.py:71` 起）

库位类型表：基类列表含 InvenTreeParameterMixin 与 InvenTreeMetadataMixin（`stock/models.py:71`）——每种库位类型可挂默认参数模板；库位的图标沿类型取（location_type.icon 的取值逻辑 `stock/models.py:261-262`）。判断：把「冷藏区/防静电区」这类属性从库位上的自由文本升级为类型字典，代价是多一层 join，收益是属性可管理、可复用、可挂默认参数。

### StockItemTestResult（`stock/models.py:3825` 起）

测试结果挂在 StockItem + PartTestTemplate 上：result（布尔/值）、value、attachment 等。测试结果属业务数据（可影响出库），与审计域分离。未逐列展开，见未核实。

## 4. 状态机与不变量

库存域的核心不变量是**序列号唯一性**，它分三层实现（`stock/models.py:792-849`，注释完整推理了竞态）：

1. **DB 层**：`stock_item_unique_part_serial` 条件唯一约束兜底「同 Part 内不重号」（522-529）。约束表达不了「同变体树内唯一」（SERIAL_NUMBER_GLOBALLY_UNIQUE 关闭时的默认语义），因为树 ID 在 Part 表上，StockItem 无法在唯一约束里引用 join 字段（796-801 注释原话）。
2. **锁层**：创建序列号前 `select_for_update()` 锁住整棵变体树的全部 Part 行（`stock/models.py:832-837`）；若开启全局唯一，则改锁 SERIAL_NUMBER_GLOBALLY_UNIQUE 设置行本身（822-827）——「没有天然的行可锁时锁配置行」是个可复用的技巧。锁内再查一次冲突（843-849），闭合「两个并发都读到无冲突」的竞态窗口。
3. **写入层**：bulk_create 后捕获 IntegrityError 作为最后防线，转成表单校验错误（928-950 注释原文「defense-in-depth backstop」）。

其余不变量：

- **序列号行 quantity=1**：序列号创建路径强制每行数量 1（941-943）。
- **拆分链不断**：删除中间 StockItem 时子节点重挂祖父（584-611）。
- **库存事件进审计**：AUDIT_EVENT_TYPES = StockHistoryCode（492-494），每次保存/数量变化记录事件与 deltas；status/location/customer 等字段的变化被 AUDIT_IGNORE_DELTAS 排除，避免同一动作记两条（500-508）。
- **序列化库存不可随意删**：STOCK_ALLOW_DELETE_SERIALIZED 设置关闭时删除序列号行直接拒绝（613-627）。

## 5. 典型查询与支撑索引

| 查询 | 路径 | 支撑索引 |
| --- | --- | --- |
| 按库位（含子树）统计库存 | MPTT 子树 + location 外键 + Sum(quantity) | MPTT 列组 + location 外键索引 |
| 按 Part 汇总可用量 | Sum(quantity) where part=? and 不在订单/工单 | part 外键索引 |
| 序列号区间找料 | serial_int BETWEEN ... AND part=? | part 外键索引过滤后扫 serial_int（无专用索引，见未核实） |
| 序列号精确查找 | serial=? | 唯一约束 stock_item_unique_part_serial (part, serial) |
| 拆分溯源链 | 沿 parent 上/下钻 | MPTT parent 列 |
| 批量创建序列号 | _create_serial_numbers bulk + 冲突捕获（851-960） | 同上唯一约束 + 变体树行锁 |
| 对象时间线 | AuditLogEntry 按 (content_type, object_pk, -timestamp) | audit 复合索引（`audit/models.py:339-341`） |
| 过期/待盘库存 | expiry_date/stocktake_date 过滤 | 列上无专门索引（表规模可控时全扫可接受，判断） |

## 6. 取舍与坑

- **一张表三种形态**：数量行与序列号行同表省掉了「序列号库存表」的重复 schema，代价是所有查询都要理解 quantity 与 serial 的关系（序列号行恒 1）。业务上序列号料占比高的团队会感到查询别扭。
- **不建独立流水表**：库存增减进 AuditLogEntry（deltas JSON）。审计行不可改不可删（API 层，`audit/models.py:336-338`），事实上承担了账本职责。但 deltas 是 JSON，按数量区间查历史流水（比如「这周所有出库超过 100 的操作」）不走索引——需要此类报表时应另建窄流水表。
- **DO_NOTHING 外键是刀锋**：location 外键 DO_NOTHING 意味着 DB 层不阻止「删除仍有库存的库位」，全靠应用层拦截（`stock/models.py:1336-1342` + StockLocation.delete 定制）。任何绕过 ORM 的脚本都可能制造孤儿库存。照搬者应改用 PROTECT（Django 支持）更安全。
- **serial_int 镜像的边界**：非数字序列号镜像为 0——「按区间查」对这类行天然失真，区间查询必须叠加 serial 非数字行的显式处理。
- **锁变体树的粒度**：序列号创建锁全树 Part 行，变体树巨大时是热锁；全局唯一模式锁单行设置反而更轻。若你的序列号只要求单料内唯一，DB 条件约束 + IntegrityError 兜底即可，不必引锁。

## 7. StockItem 的「来源四件套」与对账价值

supplier_part / build / purchase_order / sales_order 四个来源外键（`stock/models.py:1325-1447`，全部 SET_NULL）让每个库存行自带「从哪来」的坐标：采购入库行指向 PO 与 SupplierPart，生产产出行指向 Build，销售发出后指向 SalesOrder。全部 SET_NULL 的语义是：单据是过程，库存行是结果——过程可以删除，结果必须留下（断链后仍知有这行料）。判断：对账场景（盘点差异、成本追溯）依赖这套外键；如果你的业务允许无单据直调库存，应加一个「调整单」类型的来源而不是留空。

## 8. 批量创建路径上的派生值与缓存

序列号批量创建（`stock/models.py:928-960`）展示了一条「绕过 ORM 单条 save」的路径要手工补齐什么：每行设置 serial_int（941-943）；bulk_create 后用 copy_related_cache 把模板对象的关联缓存复制给新行，避免逐条查询（955-962 一带）；审计不靠信号，_record_created_items 显式补建（968-985 一带）；事件只发一次（ITEMS_CREATED 携带全部新 ID，970-975 一带）。照搬要点：bulk 路径是「派生列 + 审计 + 事件」三件事的全部责任方，漏一件就是脏数据。

## 9. 库位删除的三道闸

StockItem.location 外键 DO_NOTHING（`stock/models.py:1336-1342`）+ StockLocation.delete 定制（StockLocation 域）+ structural 校验，构成「非空库位不可删」的防线。对照 part 外键的 CASCADE：抽象物料删除连坐实物（part 是主数据），库位删除被拦截（库位只是坐标）。同一张表里两种 on_delete 策略并存，选择标准是「删了它，哪些数据会变成无主」。判断：DO_NOTHING 比 PROTECT 更激进——它把完整性完全交给应用层，建议新项目用 PROTECT，让 DB 兜底。

## 10. 拆分与溯源：parent 链上的查询

StockItem.parent 是 MPTT 父列，专管「这行料从哪行拆出来的」：

- 一卷 1000 拆成 300 + 700：两行新 StockItem 的 parent 指原行，原行数量扣减（保留或耗尽）。
- 删除中间行时子行重挂祖父（`stock/models.py:584-611`），链条不断。
- 溯源查询 = 沿 parent 上溯（我的出身）或 get_descendants（我的去向）；MPTT 列让整条子树一次取回。

判断：拆分链与「来源四件套」（§7）正交——前者回答「物理上这批料经历了什么分合」，后者回答「账面上它由哪个单据产生」。两类查询不要混在一张表里解决。

## 11. 状态与状态逻辑值

StockItem.status 挂 StockStatus 状态类（STATUS_CLASS，`stock/models.py:487`），同时审计 deltas 里有 status 与 status_logical 两个字段（500-505）——状态码与「逻辑状态」（OK/损坏/ quarantine 这类判定）分层记录。审计忽略清单把 status 变化排除在字段 diff 之外（500-508），因为变化已经由事件码承载，避免一条移动记两次。

## 12. 惯例之外的三个小设计

- `delete_on_deplete`（docstring 475）：耗材料耗尽自动删行，序列号料默认保留——同一列在不同 trackable 语义下行为不同，由 Part 的能力布尔决定。
- `packaging`（docstring 483）：库存行的包装形态描述（Reel/Tube/散装）——与 SupplierPart 的 packaging（商务条款）同名不同义，前者描述实物现状，后者描述采购包装。
- `notes` 与 metadata（docstring 477；MetaMixin 基类）：自由文本与插件元数据分层，对照 ExtraLine.context 的 JSON 选择——StockItem 的扩展属性走 metadata JSON，不占实列。
- `link`（InvenTreeURLField，`stock/models.py:1386`）：外部资源 URL 与附件（Attachment）并存——「指向外面的引用」和「收进来的文件」是两个语义，不要合并成一个通用字段。
- 部件测试结果独立于审计（StockItemTestResult，`stock/models.py:3825`）：测试是业务数据，可以影响出库判定；而 AuditLogEntry 是过程记录。两类「历史」分开建模，别把测试结果塞进审计表。
- `stocktake_date / stocktake_user`（1460-1466）与 PartStocktake 表的分工见 [part-and-bom.md](part-and-bom.md) §6——行上的「最近一次」字段服务列表页，盘点表服务历史追溯，两处写入由同一次盘点动作触发。
- `expiry_date`（1451-1453）与过期拦截（check_expired_allowed，在 BuildItem 分配校验里复用，见 [build.md](build.md) §3）形成闭环：保质期存在行上，过期后果在分配点执行——数据与规则分属两处。
- 保质期与批次常成对出现（docstring 467-468），但表上不做「有 expiry 必有 batch」的约束——合规要求是行业差异项，留给配置。判断：这类「强相关但不强制」的列对，加约束前先统计真实数据，否则迁移会卡死在存量行上。

## 来源

- [1] [oss] inventree/InvenTree @ commit 09fc2a3（master 分支只读快照，经 GitHub tarball 获取；`路径:行号` 相对快照内 `src/backend/InvenTree/` 目录）

## 未核实

- serial_int 是否有数据库索引（未见显式 Meta.indexes；可能依赖迁移加索引，未全量核对 211 个迁移）。
- StockItemTestResult 的完整列清单未逐列展开。
- StockLocation 的 structural/external 在删除与移动时的级联行为细节。
- 库存数量是否允许负数（DecimalField 未见下界约束，应用层校验未确认）。
