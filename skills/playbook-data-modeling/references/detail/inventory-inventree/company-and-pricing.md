# InvenTree 供应商与定价域深读：料号的两级货源与数量价格阶梯

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/company-and-pricing.md](schema/company-and-pricing.md)。

基线：inventree/InvenTree @ commit 09fc2a3（master 只读快照，经 GitHub tarball 获取）。本文 `路径:行号` 相对快照内 `src/backend/InvenTree/` 目录，只对该 commit 有效 [1]。全景见 [object-map.md](object-map.md)，卡片见 [inventory-inventree.md](../../cards/inventory-inventree.md)。

## 1. 这个子域要解决的业务问题

采购的核心数据结构是「同一个料，多个厂商都能造，多个供应商都在卖，卖价随数量分档」：

1. **Part ↔ 厂商 ↔ 供应商三层**：一颗电容是厂商 A 的 MPN=ABC，厂商 B 的 MPN=XYZ；供应商 S1 卖厂商 A 的货（SKU=S1-001），S2 也卖（SKU=S2-77）。
2. **商务属性挂货源**：起订量、包装倍数（一卷 5000 个）、包装费、包装形式——这些是「这家供应商的这个货」的属性，不是料也不是公司的属性。
3. **价格随数量分档**：10 个 @0.10 元、100 个 @0.08 元、1000 个 @0.06 元——价格阶梯表 + 数量匹配。
4. **公司角色复用**：一家公司常常既是供应商又是客户甚至制造商。

解法：Company（角色布尔）+ Contact/Address（多联系多地址）+ ManufacturerPart（厂商料号桥）+ SupplierPart（货源 SKU）+ PriceBreak 抽象派生的三张阶梯表 + PartPricing（成本汇总）。

## 2. 实体与关系

```mermaid
erDiagram
    Company ||--o{ Contact : "联系人"
    Company ||--o{ Address : "地址"
    Part ||--o{ ManufacturerPart : "part"
    Company ||--o{ ManufacturerPart : "manufacturer"
    ManufacturerPart ||--o{ SupplierPart : "manufacturer_part"
    Part ||--o{ SupplierPart : "part（旧直连，Obsolete）"
    Company ||--o{ SupplierPart : "supplier"
    SupplierPart ||--o{ SupplierPriceBreak : "价格阶梯"
    Part ||--o{ PartPricing : "成本汇总"
    Part ||--o{ PartSellPriceBreak : "售价阶梯"
    Part ||--o{ PartInternalPriceBreak : "内部价阶梯"
```

## 3. 每张表的非显然列、约束与索引

### Company（`company/models.py:98` 起）

- `name` + `email` 唯一对（UniqueConstraint(fields=['name','email'])，`company/models.py:144-146`）：允许同集团不同部门各自建档（同邮箱才拒）。判断：与「公司名全局唯一」的直觉相反——InvenTree 选择宽松唯一 + 角色布尔区分客户/供应商/制造商（docstring 中 is_customer/is_supplier/is_manufacturer）。
- `currency`：公司默认币种，订单与价格阶梯的换算基准（PriceBreak.convert_to 用它，`common/models.py:1481` 一带）。
- IMPORT_ID_FIELDS = ['name']（`company/models.py:137` 一带）：导入按 name 识别。
- Contact（351）/ Address（394）：一司多联系、多地址，各自独立表——地址不塞 Company 列。

### ManufacturerPart（`company/models.py:570` 起）

- `part` + `manufacturer`（Company）+ `MPN`：唯一约束 (part, manufacturer, MPN)（`company/models.py:594` 一带 Meta）——同一厂商对同一料只有一个 MPN。
- 是 SupplierPart 的推荐父级：货源应挂在「厂商料号」下而不是直挂 Part。

### SupplierPart（`company/models.py:689` 起）

- `supplier` + `SKU` + `manufacturer_part`（可空）+ `part`（直连，docstring 690-691 标注 Obsolete）：兼容旧数据允许直挂 Part，新数据挂 ManufacturerPart——渐进迁移的活样本。
- `packaging` / `pack_quantity` / `pack_quantity_native`：包装形式（Reel/Tube）、每包装数量、以及换算到 Part 原生单位的镜像列（docstring 693-703）——「按卷买、按个用」的双单位制，采购行用包装单位、库存用原生单位，换算因子存货源上。
- `base_cost`（独立于数量的固定费用，如绕带费）、`multiple`（订购倍数）、`pack_quantity`：最小商务条款三件套。
- `primary`：标记首选货源；`active`：货源启停。
- 唯一约束 (part, supplier, SKU)（`company/models.py:733` 一带）——同一供应商对同一料（或厂商料号）的 SKU 唯一。
- `updated`：货源信息时效。

### SupplierPriceBreak（`company/models.py:1102` 起）

- 继承 PriceBreak 抽象（`common/models.py:1452-1475`）：quantity（Decimal 15,5，>=1）+ price（MoneyField 19,6）。
- 唯一约束 (part, quantity)（`company/models.py:1109-1110`）——同一货源同一数量档只有一行。
- `db_table = 'part_supplierpricebreak'`（`company/models.py:1111-1112`）：从 Part 应用迁来时保留旧表名，避免线上数据搬迁——「代码归位、数据不动」。
- `AUDIT_PARENT_FIELD = 'part'`（`company/models.py:1102-1103` 一带）：价格变更归并进货源的审计时间线。
- 兄弟表：PartSellPriceBreak / PartInternalPriceBreak（`pricing/models.py:854, 882`）——同一抽象派生「采购价 / 售价 / 内部价」三张阶梯表，字段同构、语义独立，不搞一张带类型列的通用阶梯表。

### PartPricing（`pricing/models.py:37` 起）

- 挂 Part 的**预聚合价格缓存行**：docstring 直言「实时算 min/max 价格贵到不可行，所以预计算并缓存」（`pricing/models.py:38-62`）。缓存的项目：BOM 成本（min/max）、采购历史成本、内部成本、供应商报价、变体价格、综合最优/最差、售价阶梯、历史售价——每个维度一对 min/max 值。
- 注意它不含数量维度：数量分档价仍要按阶梯现算（docstring 63-67），缓存只解决「区间速览」。
- 审计策略反向操作：AUDIT_INCLUDE_FIELDS 只记用户手工覆盖的四个字段（override_min/max 及币种，`pricing/models.py:76-81`），自动重算的缓存值不入审计；AUDIT_PARENT_FIELD='part'（83-84）——变更归并进物料历史。
- 历史成本不在它身上：单件历史成本看 StockItem.purchase_price 与订单行。

## 4. 状态机与不变量

本域基本无状态机（Company/货源/价格都是主数据，active 布尔即可），但有四条**数据形状不变量**：

1. **阶梯有序且唯一**：(part, quantity) 唯一（`company/models.py:1109-1110`）；匹配报价时按 quantity 降序找第一个 ≤ 需求数的档（判断：匹配算法细节未读，见未核实）。
2. **货源链一致性**：SupplierPart 应挂 ManufacturerPart；直挂 Part 是兼容路径（docstring 690-691）。数据库不阻止直挂——迁移期不变量靠文档与导入校验。
3. **币种一致性**：价格阶梯存币种，换算走 convert_to + 公司默认币种/全局汇率（`common/models.py:1481` 一带）。
4. **双单位制**：pack_quantity（包装单位）与 pack_quantity_native（原生单位）必须同源换算（docstring 698-703）。

## 5. 典型查询与支撑索引

| 查询 | 路径 | 支撑索引 |
| --- | --- | --- |
| 找一个料的全部货源 | SupplierPart.filter(part=...) / (manufacturer_part=...) | 唯一约束 (part, supplier, SKU) 前缀 |
| 按 MPN 找料 | ManufacturerPart.filter(MPN=...) | (part, manufacturer, MPN) 唯一约束后半段（MPN 无独立索引，模糊搜走全文/自定义） |
| 报价阶梯匹配 | 按 part 取阶梯排序后匹配数量 | (part, quantity) 唯一索引 |
| 采购成本估算 | PartPricing 读缓存 + 阶梯最低档 | 主键 |
| 供应商列表 | Company.filter(is_supplier=True) | 无专门索引（角色布尔低选择性，小表全扫） |
| 价格变更历史 | AuditLogEntry 按 AUDIT_PARENT_FIELD=part 归并 | audit 父对象复合索引（`audit/models.py:342-344`） |
| 多币种换算 | convert_to（`common/models.py:1481` 一带） | 无（内存计算 + 汇率表） |

## 6. 取舍与坑

- **两级货源（ManufacturerPart→SupplierPart）比一级直连多一次 join**，但换来「同料不同厂」的真实世界。若你的品类没有多厂商问题，直挂 Part 的一级结构更简单——InvenTree 兼容两种，说明它自己也在过渡。
- **价格阶梯三张表而非一张类型列**：同构字段复制三份。好处是外键语义清晰（SupplierPart vs Part）、权限与 API 分离；坏处是加一个「阶梯有效期」列要改三处。阶梯类型 ≥3 且字段持续分化的团队应考虑统一表。
- **(name, email) 宽松唯一**：公司去重推给用户。对接 ERP 时要有自己的公司主数据映射（InvenTree 没有内置外部编码映射字段，见未核实）。
- **双单位制的镜像列**：pack_quantity_native 在货源保存时换算（docstring 700-703），Part 换单位后要重算全部货源镜像——单位变更的批量任务要记得覆盖。
- **Obsolete 字段的迁移纪律**：SupplierPart.part 标 Obsolete 但仍在表上（docstring 690-691）。渐进迁移要在导入器/校验器里逐步收紧，而不是留一列永远两可。

## 7. Company 的列速查（按 docstring 与字段定义）

| 列 | 语义 | 出处 |
| --- | --- | --- |
| is_customer / is_supplier / is_manufacturer | 三种角色布尔 | docstring（`company/models.py:99` 起的 Attributes 段） |
| currency | 公司默认币种（CharField + 币种校验） | `company/models.py:267` |
| name + email | (name, email) 唯一约束 | `company/models.py:144-146` |
| website / image / description | 展示属性 | 常规 |

- 角色布尔决定公司在哪些下拉里出现：供应商列表 = is_supplier=True。布尔低选择性（大量 False），公司表通常不大，全扫可接受（判断）。
- `currency` 是价格换算的锚点：PriceBreak.convert_to 与订单币种（order_currency）都回落到它或全局默认（`common/models.py:1481` 一带；`order/models.py:164-170`）。

## 8. PartPricing 为什么值得单独一节

它是一个完整的「预聚合」样本（`pricing/models.py:37-84`）：

1. docstring 给出动机：「实时算 min/max 价格贵到不可行」→ 预计算并缓存（38-40 一带）。
2. 缓存八个维度的 min/max：BOM 成本、采购历史、内部成本、供应商报价、变体价、综合最优最差、售价阶梯、历史售价（45-53 一带）。
3. 缓存不含数量维度——数量报价仍按阶梯现算（63-67 一带）。
4. 审计反向白名单：AUDIT_INCLUDE_FIELDS 只记 override_min/max 及币种四个字段（76-81），自动重算值不污染历史；AUDIT_PARENT_FIELD='part'（83-84）。

判断：这张表回答了一个高频问题——「什么时候该建缓存表」：计算成本随数据量增长（递归 BOM × 多货源 × 多阶梯）、结果变化频率低、查询频率高，三者同时成立时值得。

## 9. 阶梯价格的消费路径

报价 → 匹配档位（按数量取 ≤ 需求的最大档，判断：算法未读代码，见未核实）→ 币种换算 convert_to（`common/models.py:1481` 一带）→ 采购行写入 purchase_price。三个环节分别落在三张表：SupplierPriceBreak（档位）、Company.currency（换算锚点）、PurchaseOrderLineItem.purchase_price（快照）。历史成本从此与阶梯解耦——阶梯改价不影响已下采购行的成本，也不影响已入库 StockItem 的 purchase_price（`stock/models.py:482` docstring）。

## 10. Contact 与 Address：为什么独立成表

Contact（`company/models.py:351`）与 Address（394）各自持有审计与元数据 mixin，一司多联系/多地址是「一对多从表」的标准形态。对照把电话地址塞进 Company 列的做法：多地址公司（工厂/仓库/开票地址）立刻溢出，且地址有自己的生命周期（变更、失效）。判断：凡是「数量不定且有自己的属性」的信息，宁多一张窄表，不增一列。

## 11. 典型查询补充

| 查询 | 路径 | 支撑索引 |
| --- | --- | --- |
| 供应商的全部货源 | SupplierPart.filter(supplier=...) | (part, supplier, SKU) 唯一约束 supplier 前缀 |
| 一个厂商料的比价 | SupplierPriceBreak.filter(part__in=货源 ids) | (part, quantity) 唯一索引 |
| 阶梯是否已存在 | (part, quantity) 唯一约束拦截重复档位 | 同上 |
| 公司去重检查 | (name, email) 唯一约束 | `company/models.py:144-146` |
| 部件价格区间速览 | PartPricing 单行读 8 组 min/max | 主键 |
| 价格变更追溯 | AuditLogEntry 按 parent=part 归并 | audit 父对象复合索引（`audit/models.py:342-344`） |

## 来源

- [1] [oss] inventree/InvenTree @ commit 09fc2a3（master 分支只读快照，经 GitHub tarball 获取；`路径:行号` 相对快照内 `src/backend/InvenTree/` 目录）

## 未核实

- 价格阶梯匹配算法（插值/取档）未读 pricing 应用的计算代码。
- Company 是否有外部编码（ERP 映射）字段未确认。
- Contact/Address 的完整列清单未逐列展开。
- PartPricing 的构成列清单基于 docstring 区域（37-90），未逐列核对字段声明。
