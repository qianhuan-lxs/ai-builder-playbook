# InvenTree：库存与制造的数据建模与数据库优化

> 一句话定位：InvenTree 是 Python/Django 写的开源库存管理与轻量 PLM/制造执行系统，跑在 PostgreSQL / MySQL / SQLite 上；它最值得学的是「抽象 Part 与实物 StockItem 的分离、BOM 三层展开（BomItem→BuildLine→BuildItem/Allocation）、库存流水并入统一审计表、以及序列号并发唯一性的悲观锁兜底」。

## 概况

| 项 | 内容 |
| --- | --- |
| 仓库 | inventree/InvenTree，commit 09fc2a3（master 分支只读快照，经 GitHub tarball 获取，无 .git）[1] |
| 行业 | 库存管理 / 制造（物料目录、仓储、采购销售、生产工单） |
| 技术栈 | Django + Django REST Framework（`src/backend/InvenTree`），Vue 前端（`src/frontend`）；数据库引擎可选 mysql / postgresql / sqlite3（`config_template.yaml:19-24`）；版本 INVENTREE_SW_VERSION = '1.8.0 dev'（`src/backend/InvenTree/InvenTree/version.py:17`）[1] |
| 许可证 | MIT。依据：快照根目录 `LICENSE` 文件第 1-3 行为标准 MIT 文本，版权行 "Copyright (c) 2017 - InvenTree Developers" [1] |
| 规模 | 约 8k star（抓取记录 8004，2026-12-05）；表数量：**80 张**（口径：逐 app 清点 models 文件里的具体模型类，声明 `abstract = True` 的基类与 TypedDict/Manager/枚举辅助类不计；Django 自动生成的 M2M 中间表与框架表不计）[1] |
| Schema 文件在哪 | `src/backend/InvenTree/<app>/models.py`（part、stock、order、build、company、users、common、pricing、audit、importer、machine、plugin、report、scim 等）+ `src/backend/InvenTree/generic/models/`（抽象基类与 mixin）[1] |

## 这个项目要解决的建模难题

1. **「物料的抽象定义」和「库里的实物」必须分开**：同一个电阻（Part）可以是模板、可以是变体树的根、可以销售/采购/装配/被装配，而仓库里的每一卷实物（StockItem）有自己的批次、序列号、保质期和成本。这对抽象要求 Part 与 StockItem 一对多且各自树形化。
2. **BOM 要能三层展开**：BomItem 定义「造 1 个 A 需要多少 B」，生产时展开成 BuildLine（按行计划），再落到 BuildItem（从哪个 StockItem 拿多少、装进哪个产物）——同一个 BOM 行允许替代料（BomItemSubstitute）和变体继承。
3. **库存的每一次增减都要可追溯**：入库、出库、拆分、盘点、报废……InvenTree 不做独立的「流水表」，而是把操作事件并入一张统一审计表（AuditLogEntry），用事件码 + deltas JSON 表达数量变化。
4. **序列号唯一性横跨变体树**：「同一 Part 不能重号」能用唯一约束表达，但「同一变体树不能重号」依赖 Part.tree_id（join 才能拿到），DB 约束表达不了——必须用锁 + 约束双层防护。
5. **采购/销售/退货/调拨四类单据共享一套行结构**：行项目、附加费行、行的目标日期、项目代号、审批状态机都要复用，InvenTree 用抽象基类 + 每单据类型独立表的方式解决。
6. **零件参数是跨行业变化的**：电阻有阻值，螺丝有材质——参数模板（ParameterTemplate）+ 多态参数值（Parameter）的 EAV 结构，还要能按数值过滤排序。

## 骨干实体关系

```mermaid
erDiagram
    PartCategory ||--o{ Part : "分类（MPTT 树）"
    Part ||--o{ Part : "variant_of（变体树）"
    Part ||--o{ BomItem : "作为装配的 BOM"
    Part ||--o{ BomItem : "作为原料 sub_part"
    BomItem ||--o{ BomItemSubstitute : "替代料"
    Part ||--o{ StockItem : "实例化"
    StockLocation ||--o{ StockItem : "存放（MPTT 树）"
    Part ||--o{ Parameter : "参数（EAV）"
    ParameterTemplate ||--o{ Parameter : "模板"
    Company ||--o{ SupplierPart : "供应商货源"
    ManufacturerPart ||--o{ SupplierPart : "厂商料号"
    SupplierPart ||--o{ SupplierPriceBreak : "价格阶梯"
    Part ||--o{ Build : "被生产"
    Build ||--o{ BuildLine : "按 BOM 行计划"
    Build ||--o{ BuildItem : "领料/产出分配"
    AuditLogEntry }o--|| Part : "AUDIT_PARENT_FIELD"
```

## 子域与深读

| 子域 | 解决什么问题 | 表数量 | 深读 | 表结构 |
| --- | --- | --- | --- | --- |
| 物料目录与 BOM | 抽象 Part、分类树、变体树、BOM 与替代料、测试模板、盘点订阅 | 10 张 | [part-and-bom.md](../detail/inventory-inventree/part-and-bom.md) | [schema](../detail/inventory-inventree/schema/part-and-bom.md) |
| 库存 | 库位树、StockItem 实物、序列号唯一性、库存事件流水、测试结果 | 4 张 | [stock.md](../detail/inventory-inventree/stock.md) | [schema](../detail/inventory-inventree/schema/stock.md) |
| 订单 | 采购/销售/退货/调拨四类单据、行项目与附加费行、分配与发货 | 14 张 | [orders.md](../detail/inventory-inventree/orders.md) | [schema](../detail/inventory-inventree/schema/orders.md) |
| 生产工单 | Build 状态机、BOM 展开成行、领料与产出分配 | 3 张 | [build.md](../detail/inventory-inventree/build.md) | [schema](../detail/inventory-inventree/schema/build.md) |
| 供应商与定价 | 公司/联系人/地址、厂商料号、供应商货源与价格阶梯、内部售价 | 9 张 | [company-and-pricing.md](../detail/inventory-inventree/company-and-pricing.md) | [schema](../detail/inventory-inventree/schema/company-and-pricing.md) |
| 参数化与通用内容 | EAV 参数、任意对象附件、富文本笔记、标签 | 见全景 | 见全景对应小节 | [schema](../detail/inventory-inventree/schema/parameters-and-content.md) |
| 身份与权限 | Owner 行级归属、RuleSet 组权限矩阵、API Token | 5 张 | 见全景对应小节 | [schema](../detail/inventory-inventree/schema/identity-and-permissions.md) |
| 审计与通知 | 统一审计表、通知、Webhook 接收、新闻订阅 | 见全景 | 见全景对应小节 | [schema](../detail/inventory-inventree/schema/audit-and-notifications.md) |
| 配置与集成 | 全局/用户/插件设置、机器配置、报表模板、数据导入 | 见全景 | 见全景对应小节 | [schema](../detail/inventory-inventree/schema/configuration-and-integration.md) |

## 骨干表逐列解读

以下 18 张覆盖全部核心子域。常规列（自增 `id`、时间戳、无约束外键）合并带过。

### 1. Part —— 物料抽象定义（也是一棵变体树）

用途：物料的「概念」定义；生产、采购、销售都以它为主语。

结构：category（MPTT 外键）、name、description、IPN、revision、variant_of（MPTT 父）、keywords、image、link、default_location（TreeForeignKey）、default_expiry、minimum_stock/maximum_stock、units、creation_date/creation_user、responsible_owner（指向 users.Owner）、约 10 个能力布尔与一批派生列（bom_checksum、bom_validated、bom_checked_by、bom_checked_date、barcode_hash）（字段语义总述 `src/backend/InvenTree/part/models.py:477-533`）。

非显然列：

- `variant_of` 借用 MPTT 的 parent 列（`part/models.py:558-568` 的 MPTTMeta.parent_attr）：变体树与分类树分开，变体让「同族料号」共享测试模板与 BOM 继承。
- `assembly / component / salable / purchaseable / trackable / testable / virtual / consumable` 等布尔（docstring 505-522）：把「这个料参与哪些业务」表达成角色标志，下游（订单、工单、测试）按标志过滤可选项，避免为每种业务建关联表。
- `bom_checksum` + `bom_validated`（docstring 529-531）：BOM 校验结果的缓存列——validate_bom() 重算每行 checksum 后回写装配上的整体校验状态，列表页免展开校验。
- `minimum_stock/maximum_stock`：库存预警阈值放在 Part 而不是 StockItem，因为要预警的是「总库存」。

约束：UniqueConstraint(name, IPN, revision) 名为 unique_part（`part/models.py:554-556`）——同名的不同修订版共存。索引：MPTT 自动生成 (parent_id, lft, rght, tree_id) 列；变体查询走树列。

主要查询：按分类树聚合部件数、按变体树取后代（get_descendants，MPTT 索引）；BOM 校验状态直接读缓存列。

### 2. PartCategory —— 分类树（MPTT + 路径字符串缓存）

用途：Part 的层级分类；分类可携带默认库位、默认参数模板。

结构：parent（TreeForeignKey）、name、description、default_location（指向 stock.StockLocation 的 TreeForeignKey，SET_NULL，`part/models.py:119-127`）、structural、default_keywords、icon（db_column='icon'）（`part/models.py:77-154`）。

非显然列：

- `structural`（`part/models.py:129-136`）：结构化分类不许直接挂 Part，只允许作为中间节点——用一行布尔表达「这是目录不是料箱」，校验在 clean() 里（part/models.py:187-195）。
- `pathstring`：从根到本节点的路径字符串，分类改名/移动时**批量重算**（审计排除列注释 `part/models.py:98-101`），面包屑展示零递归。

主要查询：MPTT 树遍历（TreeManager）；按 pathstring 前缀搜索。默认库位沿树继承（default_location 语义见 docstring 90-91）。

### 3. BomItem —— BOM 行（装配 → 原料）

用途：定义「造 1 个 part 需要 quantity 个 sub_part」。

结构：part（装配）、sub_part（原料）、quantity（RoundingDecimal 15,5）、raw_amount、optional、consumable、reference（位号）、setup_quantity、attrition、rounding_multiple、piece_count、note、checksum、validated、inherited、allow_variants（`part/models.py:2944-2977` docstring）。

非显然列：

- `inherited` / `allow_variants`（docstring 2969-2972）：变体装配可继承父装配的 BOM 行；领料时允许用变体料的库存替代——继承与替代是 BOM 复用的两个独立开关。
- `setup_quantity` / `attrition` / `rounding_multiple` / `piece_count`（docstring 2963-2968）：把工艺损耗建模为四个可组合的列（开机损耗、百分比损耗、取整倍数、按根数计件），而不是自由文本。
- `checksum` / `validated` 是派生列，validate_bom() 重算后回写（审计排除注释 `part/models.py:2959-2962`）。
- 变更会进入装配的历史：AUDIT_PARENT_FIELD = 'part'（`part/models.py:2948-2949`）——子行改动汇总到父对象的时间线。

主要查询：按装配取 BOM（part 外键）、按原料反查「用于哪些装配」；get_valid_parts_for_allocation() 处理变体/替代料的候选集合（`part/models.py:3017` 附近）。约束与索引见 BomItemSubstitute（(part, bom_item) 唯一，`part/models.py:3647`）与 PartRelated（(part_1, part_2) 唯一，`part/models.py:3769`）。

### 4. ParameterTemplate + Parameter —— 参数化数据的 EAV

用途：给任意对象（Part、StockLocation 等）挂模板化参数：阻值、容差、材质……

结构：ParameterTemplate（name、units、checkbox、choices 等模板列，`src/backend/InvenTree/common/models.py:2744`）；Parameter（model_type、model_id、template、data、data_numeric、note、updated、updated_by，docstring `common/models.py:2974-2986`）。

非显然列：

- `model_type` 是 Django ContentType 外键：参数不限于 Part，任何接入 mixin 的模型都能挂——多态 EAV（`common/models.py:2978-2983`）。
- **`data_numeric` 镜像列**（docstring 2982；save() 里 calculate_numeric_value() 计算并回写，`common/models.py:3037-3050`）：data 是字符串，数值过滤/排序用 float 镜像列，不用对字符串做类型转换——EAV 可排序的关键设计。
- 唯一约束 (model_type, model_id, template)（`common/models.py:3003`）+ 索引 (model_type, model_id)（`common/models.py:3004`）。
- 表名历史包袱：Meta 里 db_table = 'part_partparameter'（`common/models.py:3006-3009`）——参数从 Part 应用迁到 common 时保留旧表名避免数据迁移风险。

主要查询：按对象取全部参数（复合索引）、按模板跨对象比较数值（data_numeric）；模板 choices 校验在 clean()（`common/models.py:3057-3082`，含单位换算校验）。

### 5. StockItem —— 库存实物（数量、序列号、批次、来源）

用途：Part 的物理实例：一卷料、一块板、一个带序列号的整机。

结构：part（CASCADE）、supplier_part（SET_NULL）、location（TreeForeignKey，DO_NOTHING）、parent（MPTT 父，拆分溯源）、quantity（Decimal 15,5）、serial、serial_int、batch、link、expiry_date、stocktake_date/stocktake_user、delete_on_deplete、status、notes、build（SET_NULL）、is_building、purchase_order（SET_NULL）、sales_order（SET_NULL）、purchase_price、packaging、customer（SET_NULL）（列定义 `src/backend/InvenTree/stock/models.py:1316-1466`；语义总述 docstring 459-484）。

非显然列：

- `serial` + `serial_int`（`stock/models.py:1376-1384`）：序列号原值是字符串（如 "AB-100"），serial_int 存可转换时的整数镜像（转换规则 stock/models.py:1006-1053），序列号区间过滤和自然排序走整数列。
- `build` / `purchase_order` / `sales_order` / `customer` 四个来源外键（1410-1447）：每个 StockItem 记录「从哪来、到哪去」，全部 SET_NULL——来源对象删除不删历史实物。
- `location` 外键 on_delete=DO_NOTHING（`stock/models.py:1336-1342`）：不允许数据库级联删库位，非空库位的删除在应用层拦截——避免大批量误删。
- `purchase_price`（docstring 482）：入库时刻的采购单价快照，与供应商当前价（SupplierPriceBreak）解耦。
- 唯一约束 stock_item_unique_part_serial 带 `condition`（只约束非空非空串的 serial，`stock/models.py:522-529`）——「无序列号」不是约束管辖的值，这是条件唯一约束的教科书用法。

主要查询：按库位/分类树聚合库存量、按 Part 汇总可用量（annotate Sum quantity）、按序列号区间找料（serial_int）、按状态过滤。树列 + part/location 外键支撑几乎所有列表查询。

### 6. StockLocation —— 库位树（MPTT + 结构化分类）

用途：仓库、货架、料箱的层级树。

结构：parent（TreeForeignKey）、name、description、owner（指向 users.Owner，`stock/models.py:208`）、structural（`stock/models.py:218`）、external（`stock/models.py:227`）、location_type（外键到 StockLocationType，`stock/models.py:241`）、custom_icon。

非显然列：

- `structural`：与 PartCategory 同款——「中间节点不可存货」。
- `external`：外部库位（供应商寄售仓），出库入这种库位不等于真实发货。
- `location_type` + StockLocationType（`stock/models.py:71`）：库位有类型（可带图标、默认参数模板），把「冷藏区/防静电区」这类属性从自由文本升级为字典。
- owner 沿树取归属（get_location_owner，`stock/models.py:304` 附近）。

主要查询：MPTT 子树聚合库存；按 pathstring 展示面包屑（同 PartCategory 机制）。

### 7. Build —— 生产工单（状态机 + BOM 快照）

用途：一次受控的生产任务：把 BOM 展开并追踪领料与产出。

结构：part、reference（唯一，default=generate_next_build_reference，`src/backend/InvenTree/build/models.py:295-303`）、title、quantity、parent（TreeForeignKey，多层工单）、sales_order（SET_NULL）、take_from（领料库位）、status、external、batch、target_date、completion_date、completed_by、issued_by、responsible、priority（docstring `build/models.py:120-142`）。

非显然列/设计：

- `parent` 让「先造组件再造整机」表达为工单树（docstring 127）；MPTTMeta.order_insertion_by = ['reference']（`build/models.py:153-156`）——按编号插入保持树序（与 Part 的做法相反，Part 明确禁用按名排序插入避免 O(N) 平移，见 part/models.py:564-568 的注释——两处对照着读很有意思）。
- `reference` 唯一 + 生成器默认值（build/models.py:296-301）+ reference_int 镜像（见第 10 张）。
- 状态机：status 用 StatusCodeMixin/StateTransitionMixin + BuildStatus 状态类（`build/models.py:115-116, 144`）。
- 创建时校验：BUILDORDER_REQUIRE_VALID_BOM / BUILDORDER_REQUIRE_ACTIVE_PART 两个全局设置控制「BOM 未校验不许开工」（save() 内 `build/models.py:206-219`）。

主要查询：活跃工单按 target_date 找逾期（get_overdue_filter，`build/models.py:166-172`）；按 part 反查历史工单；按树找依赖工单。

### 8. BuildLine —— 工单 × BOM 行（计划层）

用途：把 BOM 的每一行实例化为「本工单要 allocate 多少」，是 BOM 与领料之间的计划层。

结构：build、bom_item、quantity 等列（`build/models.py:2245` 起的 docstring 与字段）。唯一约束 (build, bom_item)（`build/models.py:2251-2252` 一带的 Meta）——一个工单对一个 BOM 行只有一条计划。

主要查询：按 build 取全部行；按 BOM 行反查「哪些工单用到它」；BuildItem 聚合到行核对进度。

### 9. BuildItem —— 领料与产出分配（执行层）

用途：把具体 StockItem 分配给工单（领料），或指定产出安装到哪个产物（install_into）。

结构：build、build_line、stock_item、quantity、install_into（docstring `build/models.py:2365-2374`）。唯一约束 (build_line, stock_item, install_into)（`build/models.py:2381` 附近的 Meta）。

非显然列/校验：

- `install_into`：可追溯物料（trackable part）必须指明装进哪个序列号产物，且产物必须属于同一工单（clean 校验 `build/models.py:2403-2420` 一带）。
- 过期料默认不许新分配（check_expired_allowed 校验，同区域）。

主要查询：按工单取分配明细、按 StockItem 反查「这块料被分给了哪些工单」。工单完成时按 BuildItem 扣减库存并清理分配（docstring 2369-2371）。

### 10. PurchaseOrder —— 采购订单（reference 双列 + 锁 + 状态机）

用途：向供应商下单；与销售/退货/调拨单共享抽象基类 Order。

结构：reference（唯一 + 生成器 + 校验器，`src/backend/InvenTree/order/models.py:797-805`）、reference_int、status（InvenTreeCustomStatusModelField，PurchaseOrderStatus，order/models.py:807-809）、supplier、responsible、target_date、start_date/issue_date/complete_date、project_code（563）、contact（632）、order_currency（TotalPriceMixin，164-170）、creation_date、created_by、notes（Order 抽象 docstring 387-398）。

非显然列/设计：

- `reference` + `reference_int`（save() 里 rebuild_reference_field，`order/models.py:430`）：单号是字符串（可带前缀如 "PO-2026-001"），整数镜像支撑自然排序；mixin 注释明确说这是为「不是所有数据库都能等价地做类型转换」（`src/backend/InvenTree/generic/models/modelmixins.py:199-213`）。
- 单号格式由全局设置定义（REFERENCE_PATTERN_SETTING，order/models.py:402 与 modelmixins.py:215-229）——业务编号规则数据化为配置。
- `check_locked()`：订单完成即锁定，修改被拒；状态字段的修改例外放行（save() 内 order/models.py:416-427）——「完成单只许改状态」是应用层不变量。
- StateTransitionMixin + @inventree_transition 装饰器驱动状态流转，插件可在流转前用 ValidationError 否决（`src/backend/InvenTree/generic/states/transition.py:270-329`）。

主要查询：按状态/逾期过滤（get_overdue_filter 同 Build 模式）；按 supplier 聚合采购额；按 reference_int 排序。

### 11. PurchaseOrderLineItem / ExtraLine —— 行项目与附加费行分开建表

用途：PO 的商品行（挂 SupplierPart）与运费/手续费等附加行分开建模。

结构：OrderLineItem 抽象（quantity 15,5、discount 5,2、line + line_int、reference、notes、link、target_date、project_code，`order/models.py:2208-2336`）；PurchaseOrderLineItem 增加 part（SupplierPart）、received、purchase_price、build_order、destination（docstring `order/models.py:2384-2390`）；OrderExtraLine 抽象增加 description、context JSONField、price（`order/models.py:2339-2381`），每种订单一张具体附加行表（PurchaseOrderExtraLine 2580、SalesOrderExtraLine 3267、ReturnOrderExtraLine 3901）。

非显然列/设计：

- `line` + `line_int`（`order/models.py:2288-2297`；save() 里 line→int 转换 2238-2245）：行号是用户可见字符串（"10a"），整数镜像用于排序——与 reference_int 同一手法。
- `context` JSONField（`order/models.py:2366-2371`）：附加行的自由上下文（插件可写），JSON 灵活字段的克制使用——只用在「无查询需求」的行上。
- `received` 与订单行的关系：收货进度在行上冗余，列表页免聚合。
- save()/delete() 都会回写订单的 total price（`order/models.py:2226-2249`），订单总价是派生缓存。

主要查询：按订单取行（正排 line_int）、按 SupplierPart 反查采购历史；收货时更新 received 并生成 StockItem。

### 12. SalesOrderAllocation —— 销售分配（行 × 库存 × 发货）

用途：把某个 StockItem 分配给某销售行，并挂在某次发货（Shipment）上。

结构：line（SalesOrderLineItem）、shipment（SalesOrderShipment）、item（StockItem）、quantity（docstring `order/models.py:3293-3300`）。

非显然设计：分配先于发货存在（先锁库存后发货）；Shipment 是独立表（SalesOrderShipment `order/models.py:2768`），(order, reference) 唯一（`order/models.py:2809-2810`）——一单多次发货。分配允许变体料：line.part 的变体后代库存可被分配（get_descendants 逻辑见 `order/models.py:3320-3325` 一带）。

主要查询：按行取分配、按 shipment 取待发货清单、按 StockItem 反查占用。

### 13. Company —— 公司（客户/供应商/制造商一体 + 平台级元数据）

用途：客户、供应商、制造商共用一张表，用角色布尔区分。

结构：name、description、currency、website、email、contact 相关（联系人/地址独立表）、is_customer/is_supplier/is_manufacturer 布尔、image（docstring `src/backend/InvenTree/company/models.py:98` 一带）。唯一约束 (name, email)（`company/models.py:144-146`）——同集团不同部门邮箱可建多条记录。

主要查询：按角色布尔过滤供应商/客户列表；按 name 搜索。联系人（Contact `company/models.py:351`）与地址（Address `company/models.py:394`）独立成表，支持一司多址。

### 14. ManufacturerPart —— 厂商料号（Part 与厂商的桥梁）

用途：同一个 Part 可由多个厂商生产，各有 MPN。

结构：part、manufacturer（Company）、MPN、description、link、packaging 等（docstring `company/models.py:570-579`）。唯一约束 (part, manufacturer, MPN)（`company/models.py:594` 附近 Meta）。

主要查询：按 Part 找全部厂商料号、按 MPN 精确定位；是 SupplierPart 的上级（供应商货源必须挂在某个厂商料号上，也可直接挂 Part）。

### 15. SupplierPart —— 供应商货源（SKU + 包装信息）

用途：某供应商提供的某个厂商料号的具体货源与商务条款。

结构：supplier（Company）、part（指向 Part 或 ManufacturerPart）、SKU、description、note、link、manufacturer_part（可选）、packaging、base_cost、multiple、pack_quantity、pack_quantity_native、active、primary、updated（docstring `company/models.py:689-701`；pack_quantity_native 是换算到 Part 原生单位的镜像列）。唯一约束 (part, supplier, SKU)（`company/models.py:733` 附近）。

非显然列/设计：

- `primary` 布尔标记「首选货源」；`pack_quantity_native` 把「一卷 5000 个」换算成原生单位存储——采购按包装单位、库存按原生单位的双单位制。
- docstring 明示 part 直连已废弃（Obsolete），新数据应挂 ManufacturerPart（`company/models.py:690-691`）——兼容旧结构的迁移痕迹。

主要查询：按 Part/ManufacturerPart 找货源、按 supplier 列货源；采购行直接引用 SupplierPart。

### 16. SupplierPriceBreak —— 价格阶梯（数量分档单价）

用途：买得越多单价越低：100 个 @1.5 元、1000 个 @1.2 元。

结构：part（SupplierPart）、quantity（Decimal 15,5，>=1）、price（MoneyField 19,6）（PriceBreak 抽象 `src/backend/InvenTree/common/models.py:1452-1475`）。SupplierPriceBreak 唯一约束 (part, quantity)（`company/models.py:1109-1110`），且 db_table='part_supplierpricebreak' 保留旧表名（`company/models.py:1111-1112`）。同款抽象还有 PartSellPriceBreak / PartInternalPriceBreak（`src/backend/InvenTree/pricing/models.py:854, 882`，销售价阶梯与内部价阶梯）。

非显然设计：convert_to() 做币种换算（`common/models.py:1481` 一带）；报价按数量分档匹配后插值。价格阶梯是「主数据随量变化」的标准建模——一张窄表、两个数值列、一个唯一约束。

主要查询：按 SupplierPart 取阶梯排序匹配；成本计算时取最小档。

### 17. Owner —— 行级归属的多态代理

用途：「负责人」可以是人也可以是组——先建一张多态代理表，其他表统一外键到 Owner。

结构：owner_type（ContentType 外键）、owner_id（PositiveInteger）、GenericForeignKey；唯一约束 (owner_type, owner_id)（`src/backend/InvenTree/users/models.py:547-549`）。Part.responsible_owner、StockLocation.owner、Build/Order 的 responsible 都指向它（引用见 `part/models.py:526`、`stock/models.py:208`）。

非显然设计：get_owners_matching_user() 把「用户本人 + 所在组」映射为 Owner 集合（`users/models.py:551-576`）——行级过滤时一个用户能认领「自己或组负责」的对象。create() 用 IntegrityError 兜底并发（users/models.py:625-638）。

主要查询：按 owner 过滤对象列表（owner_type+owner_id 唯一索引即查询索引）。

### 18. AuditLogEntry —— 统一审计表（含父对象回填）

用途：全系统唯一的历史流水：字段级 diff、库存事件（事件码 + deltas）、父子对象归并。

结构：继承自 django 审计库的 AbstractLogEntry（object_id/object_repr/changes/actor/timestamp 等），扩展 parent_content_type/parent_object_pk（`src/backend/InvenTree/audit/models.py:322-345`）；索引 (content_type, object_pk, -timestamp) 与 (parent_content_type, parent_object_pk, -timestamp)（`audit/models.py:339-344`）。

非显然设计：

- **parent 归并**：模型声明 AUDIT_PARENT_FIELD（StockItem→part、BomItem→part、SupplierPriceBreak→part，`stock/models.py:494`、`part/models.py:2948-2949`、`company/models.py:1102-1103`），子对象的历史自动出现在父对象时间线，且「子对象被删后历史仍在」（parent 外键 SET_NULL，`audit/models.py:345-353` 一带）。
- parent_content_type 用 SET_NULL 而非 CASCADE 的注释：卸载插件留下的悬空 ContentType 不能连带删掉历史（`audit/models.py:348-353`）。
- 库存数量变化以 StockHistoryCode 事件 + deltas 记录（`stock/models.py:492-508`），部分字段变更被 AUDIT_IGNORE_DELTAS 排除避免重复记录。
- API 层不可修改审计条目（docstring 336-338）。

主要查询：按对象取时间线（复合索引降序）；按父对象聚合完整生命周期；按用户/时间审计操作。

## 性能与数据库优化

1. **MPTT 树（django-mptt）承担全部层级**：PartCategory、Part 变体、StockLocation、Build 都有 (tree_id, lft, rght, level, parent) 列，子树查询免递归；Part 的 MPTTMeta 明确禁用 order_insertion_by，注释写明原因：按名插入会平移同树所有节点的 tree_id，每次插入 O(N) 行更新（`part/models.py:558-568`）；Build 反而启用 order_insertion_by=['reference']（`build/models.py:153-156`）——同一机制两种取舍。
2. **pathstring 反范式路径列**：分类/库位的完整路径存字符串列，改名/移动时批量重算，并从审计中排除（`part/models.py:98-101` AUDIT_EXCLUDE_FIELDS 注释）——面包屑与路径搜索零递归。
3. **数值镜像列三连**：Parameter.data_numeric（EAV 可排序，`common/models.py:2982`、3037-3050）、Order/行项目的 reference_int / line_int（自然排序，`generic/models/modelmixins.py:199-213`、`order/models.py:2238-2245`）、StockItem.serial_int（序列号区间查询，`stock/models.py:1384`、1037-1053）。mixin 注释直言动机：不是所有受支持的数据库都提供等价的类型转换（modelmixins.py:205-206）。
4. **库存条码哈希等派生列不入审计**：barcode_hash 派生自 barcode_data，AUDIT_EXCLUDE_FIELDS 排除（`part/models.py:541-546`、`stock/models.py:497`）——审计表只记「业务变化」。
5. **BOM 校验缓存**：bom_checksum/bom_validated 缓存在 Part 行上，validate_bom() 重算每行后回写（`part/models.py:529-531`、2959-2962），列表页免实时校验。
6. **序列号创建的三层防护**：业务层 select_for_update 锁变体树（或全局唯一时锁设置行）→ 锁内重校验冲突 → bulk_create 并捕获 IntegrityError 作为最后防线（`stock/models.py:792-849`、928-950）。因为「跨变体树唯一」依赖 Part.tree_id（无法进 StockItem 的唯一约束），DB 约束只能覆盖同 Part 内唯一（条件约束 522-529），其余靠悲观锁。
7. **条件唯一约束（partial unique constraint）**：stock_item_unique_part_serial 带 condition 排除空串/NULL 序列号（`stock/models.py:522-529`）；Note 的「每对象唯一主笔记」约束带 primary=True 条件（`common/models.py:3274-3279`）——PostgreSQL/支持部分索引的后端专属能力被显式使用。
8. **唯一约束做幂等与去重**：unique_part (name, IPN, revision)（`part/models.py:554-556`）、BomItemSubstitute (part, bom_item)（3647）、PartRelated (part_1, part_2)（3769）、BuildLine (build, bom_item)（`build/models.py:2251-2252`）、BuildItem (build_line, stock_item, install_into)（`build/models.py:2381` 附近）、Company (name, email)（`company/models.py:144-146`）、ManufacturerPart (part, manufacturer, MPN)、SupplierPart (part, supplier, SKU)（`company/models.py:594, 733` 附近）、SupplierPriceBreak (part, quantity)（1109-1110）、Owner (owner_type, owner_id)（`users/models.py:548`）、InvenTreeUserSetting (key, user)（`common/models.py:1428`）、SelectionListEntry (list, value)（2700）、SalesOrderShipment (order, reference)（`order/models.py:2809-2810`）、PartStar/PartCategoryStar (part|category, user)（`part/models.py:2734, 2762`）。
9. **审计表双降序复合索引**：(content_type, object_pk, -timestamp) 与 (parent_content_type, parent_object_pk, -timestamp)（`audit/models.py:339-344`）——对象时间线和父对象归并时间线各一条，DESC 列直接匹配 ORDER BY。
10. **迁移保留旧表名降低风险**：Parameter 迁到 common 时 db_table='part_partparameter'（`common/models.py:3006-3009`）；SupplierPriceBreak 从 part 应用迁出时 db_table='part_supplierpricebreak'（`company/models.py:1111-1112`）——数据不动、代码归位。
11. **外键删除策略逐列斟酌**：StockItem.part 用 CASCADE（实物依附于料，`stock/models.py:1316-1320`），location 用 DO_NOTHING + 应用层拦截（1336-1342），来源类（supplier_part/build/order/customer）一律 SET_NULL 保留历史（1325-1447）——同一张表三种删除语义。
12. **批量路径绕过信号时显式补审计**：bulk_create 不触发信号，StockItem._record_created_items 手工补建审计/追踪条目（`stock/models.py:968-985` 一带）；copy_related_cache 复用同一批关联对象的缓存减少逐条查询（955-962 一带）。
13. **订单总价派生缓存**：行 save/delete 回写订单（`order/models.py:2226-2262`），列表页按订单展示总价免聚合。
14. **预聚合价格缓存**：PartPricing 为每个 Part 预计算 8 个维度的 min/max 价格（BOM 成本、采购历史、内部价、供应商报价、变体价、综合、售价阶梯、历史售价），docstring 明言「实时算贵到不可行，预计算缓存，价格更新时重算」（`pricing/models.py:37-61`）；重算后台自动进行，审计只记人工覆盖值（AUDIT_INCLUDE_FIELDS 白名单，76-84）。

## 可迁移的建模模式

| 模式 | 本项目怎么做的 | 证据 | 照搬注意 |
| --- | --- | --- | --- |
| 层级树 | MPTT（tree_id+lft+rght）承载分类/变体/库位/工单四种树；pathstring 反范式路径列 | `part/models.py:558-568, 98-101` | MPTT 插入/移动会平移编号；按需禁用 order_insertion_by，写密集的树考虑闭包表 |
| 自定义字段（EAV） | 模板表 + ContentType 多态值表；data 字符串 + data_numeric 浮点镜像解决排序过滤 | `common/models.py:2974-3009` | 镜像列要在 save/clean 双路径维护；模板 choices 校验放应用层 |
| 审计与历史版本 | 统一 AuditLogEntry 表：字段 diff + 事件码 deltas；AUDIT_PARENT_FIELD 把子对象历史归并到父时间线 | `audit/models.py:322-353`；`stock/models.py:492-508` | 父外键用 SET_NULL；派生列（barcode_hash 等）要显式排除；bulk 路径要手工补审计 |
| 悲观锁 | 序列号创建 select_for_update 锁变体树（或设置行）后再校验，DB 唯一约束只兜底单 Part 内唯一 | `stock/models.py:792-849, 522-529` | 锁范围要覆盖唯一性的真实语义域；锁不住的（跨树唯一）宁可用代理行也要串行化 |
| 幂等与去重 | 十余个业务唯一约束（料号三元组、BOM 行、货源 SKU、价格阶梯数量、收藏、发货单号） | `part/models.py:554-556`；`build/models.py:2251-2252`；`company/models.py:1109-1110` | 条件唯一约束（排除空值）比全表唯一更贴近业务语义 |
| 账本与流水 | 不设独立流水表，库存增减并入审计表事件 + deltas JSON | `stock/models.py:492-508` | 适合中低频库存；高频流水要独立窄表 + 索引，报表跑派生余额表 |
| 状态机 | status 列 + StatusCodeMixin 状态类 + @inventree_transition 装饰器（django-fsm 风格），插件可否决流转 | `generic/states/transition.py:270-329`；`order/models.py:807-809` | 完成单锁定是应用层不变量（check_locked），要贯穿所有写路径 |
| 租户内业务编号 | reference 唯一 + 生成器默认值 + reference_int 整数镜像；格式由全局设置定义 | `order/models.py:797-805`；`generic/models/modelmixins.py:199-229` | 编号格式是配置不是代码；镜像列解决跨数据库排序 |
| JSON 灵活字段 | ExtraLine.context、元数据 metadata、审计 deltas 都用 JSONField；只存无查询需求的自由上下文 | `order/models.py:2366-2371` | 需要过滤/排序的字段一律实列化（对照 data_numeric 的选择） |
| 权限与 ACL | RuleSet 按「组 × 功能域 × can_view/add/change/delete」布尔矩阵；Owner 多态代理实现行级归属 | `users/models.py:438-466, 547-549` | 粗粒度矩阵够用时别上细粒度 ACL；Owner 代理让「人或组」对外是一个外键 |
| 身份与凭据映射 | ApiToken（knox 风格）+ 会话；凭据独立于用户主体表 | `users/models.py:93` | token 表与用户表解耦，支持过期与撤销 |
| 通用附件与引用 | 单表多态 Attachment（model_type/model_id）服务全系统，文件与外链二选一 | `common/models.py:2040-2058` | 多态列配 (model_type, model_id) 索引（对照 Parameter 的做法） |
| 计数器与反范式 | pathstring、bom_validated、行 received、订单总价缓存、data_numeric 镜像 | `part/models.py:98-101`；`order/models.py:2226-2249` | 每个反范式列都要写明重算方（bulk 重算/回写时机），审计排除派生列 |
| 预聚合 | PartPricing 预计算每料 8 个维度的 min/max 价格缓存，后台重算，审计白名单只记人工覆盖值 | `pricing/models.py:37-84` | 缓存不入审计要显式白名单；含数量维度的阶梯报价仍需现算，缓存只管区间速览 |

## 来源

- [1] [oss] inventree/InvenTree @ commit 09fc2a3（master 分支只读快照，经 GitHub tarball 获取；本文所有 `路径:行号` 相对快照根目录 src/ 之下，只对该 commit 有效。许可证：快照根目录 LICENSE 文件为标准 MIT 文本）

## 未核实

- 表数量 80 为静态清点（具体模型类 114 个顶层类 − 20 个声明 abstract 的基类 − TypedDict/Manager/枚举辅助类），未在真实安装数据库核对；Django 自动生成的 M2M 中间表未计入。
- star 数 8004 取自本地抓取记录（2026-12-05），未到 GitHub 页面复核。
- StockItem.purchase_price、Part 的部分布尔列的具体字段定义行号来自 docstring（models.py 459-533），未逐列打开字段声明。
- 各唯一约束在 MySQL（不支持 partial unique）上的降级行为未核实——InvenTree 官方推荐 PostgreSQL，条件约束可能仅部分后端生效。
- 审计功能基于的上游库名称（AbstractLogEntry 的来源包）未在依赖清单中确认。
