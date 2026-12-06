# InvenTree 领域对象全景

> 基线：inventree/InvenTree @ commit 09fc2a3（master 只读快照，经 GitHub tarball 获取）。本文 `路径:行号` 相对快照内 `src/backend/InvenTree/` 目录，只对该 commit 有效 [1]。

## 口径

- **数了什么**：逐 app 清点 models 文件中的具体 Django 模型类（part、stock、order、build、company、users、common、pricing、audit、importer、machine、plugin、report、scim 与 generic 下的抽象基类文件），共 80 张业务表。
- **没数什么**：声明 `abstract = True` 的基类（约 20 个：MetaMixin、BaseInvenTreeSetting、Order、OrderLineItem、PriceBreak、InvenTreeTree 等）；TypedDict / Choices / Manager 等辅助类；Django 自动生成的 M2M 中间表与框架内置表（如 ContentType）。静态清点未在真实安装数据库核对。
- **schema 定义在哪**：`<app>/models.py`（`part/models.py`、`stock/models.py`、`order/models.py`、`build/models.py`、`company/models.py`、`common/models.py`、`users/models.py` 等）+ `generic/models/`（基类与 mixin）。

## 物料目录与 BOM 域（10 张）

Part 是物料的「抽象定义」，PartCategory 是分类树，variant_of 让 Part 自身也成一棵变体树。BOM 用 BomItem 表达「装配 → 原料 + 数量」，替代料与跨行关联单独成表；测试模板与盘点/订阅是 Part 的外围小表。深读见 [part-and-bom.md](part-and-bom.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/part-and-bom.md](schema/part-and-bom.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `part_partcategory` | 分类树（MPTT） | parent TreeForeignKey；structural 拒绝直接挂件（`part/models.py:129-136`）；default_location 指向库位 | pathstring 路径列改名后批量重算（98-101） | 是 |
| `part_part` | 物料抽象定义 + 变体树 | UniqueConstraint(name, IPN, revision)（`part/models.py:554-556`）；variant_of 为 MPTT 父（558-568） | 能力布尔（assembly/salable…）驱动业务可选性 | 是 |
| `part_bomitem` | BOM 行 | part→sub_part；inherited/allow_variants 开关（`part/models.py:2944-2978`）；AUDIT_PARENT_FIELD='part'（2948） | 损耗四列（setup_quantity/attrition/rounding_multiple/piece_count） | 是 |
| `part_bomitemsubstitute` | BOM 替代料 | unique_together (part, bom_item)（`part/models.py:3647`） | 替代关系按行登记，配额计算时取并集 | 深读 |
| `part_partrelated` | 部件关联（推荐/配套） | unique_together (part_1, part_2)（`part/models.py:3769`） | 双列单向表表达对称关系 | 否 |
| `part_parttesttemplate` | 测试模板（沿变体树递归生效） | key 字段（`part/models.py:2779-2799` docstring） | 模板对变体后代自动生效，靠应用层展开 | 深读 |
| `part_partstocktake` | 盘点记录 | date auto_now_add；cost_min/cost_max 金额区间（`part/models.py:2699-2719`） | 盘点成本存区间而非单值 | 否 |
| `part_partstar` | 用户订阅部件 | unique_together (part, user)（`part/models.py:2734`） | 常规 | 否 |
| `part_partcategorystar` | 用户订阅分类 | unique_together (category, user)（`part/models.py:2762`） | 常规 | 否 |
| `part_partcategoryparametertemplate` | 分类默认参数模板 | UniqueConstraint(category, template)（`part/models.py:386-390`） | 新建部件时按分类预填参数 | 否 |

## 库存域（4 张）

StockItem 是 Part 的物理实例：数量、批次、序列号、保质期、来源与去向。StockLocation 是库位树；StockLocationType 给库位分型；StockItemTestResult 记录实测结果。库存的增减流水不在本域，统一进审计域的 AuditLogEntry。深读见 [stock.md](stock.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/stock.md](schema/stock.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `stock_stockitem` | 库存实物 | 条件唯一约束 part+serial（`stock/models.py:522-529`）；location 外键 DO_NOTHING（1336-1342）；serial_int 镜像（1384）；四个来源外键 SET_NULL | 「数量行 + 序列号行」同一张表，quantity=1 的序列号行 | 是 |
| `stock_stocklocation` | 库位树（MPTT） | structural（`stock/models.py:218`）/ external（227）/ location_type（241） | 结构化节点不存货；外部库位表达寄售仓 | 是 |
| `stock_stocklocationtype` | 库位类型字典 | 参数模板挂接（`stock/models.py:71`） | 库位属性字典化 | 否 |
| `stock_stockitemtestresult` | 部件测试结果 | 挂 StockItem 与测试模板（`stock/models.py:3825`） | 测试结果独立于审计，属业务数据 | 否 |

## 订单域（14 张）

四类单据（采购 PO / 销售 SO / 退货 RO / 调拨 TO）共享抽象基类 Order：reference 双列（字符串 + 整数镜像）、状态机、锁定、负责人、项目代号。行项目与附加费行按单据类型各建一张表（避免巨型多态行表）；销售的分配与发货独立成表。深读见 [orders.md](orders.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/orders.md](schema/orders.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `order_purchaseorder` | 采购单 | reference 唯一 + 生成器（`order/models.py:797-805`） | 完成单锁定（check_locked） | 是 |
| `order_salesorder` | 销售单 | 同上（`order/models.py:1576` 起） | 共享抽象基类 Order | 是（并入 PO 节） |
| `order_returnorder` | 退货单 | 同上（`order/models.py:3446`） | 常规 | 深读 |
| `order_transferorder` | 调拨单 | 同上（`order/models.py:3923`） | 无供应商/客户的第四类单据 | 深读 |
| `order_purchaseorderlineitem` | 采购商品行 | part→SupplierPart；received 冗余（`order/models.py:2384-2390`） | 行号 line + line_int 双列 | 是 |
| `order_salesorderlineitem` | 销售商品行 | part→Part；price（`order/models.py:2606`） | 同上 | 深读 |
| `order_returnorderlineitem` | 退货商品行 | StatusCodeMixin 状态（`order/models.py:3775`） | 常规 | 深读 |
| `order_transferorderlineitem` | 调拨行 | 来源/目标库位（`order/models.py:4255`） | 常规 | 深读 |
| `order_purchaseorderextraline` | 采购附加费行 | context JSONField、price（抽象 `order/models.py:2339-2381`） | 附加费与商品行分表 | 是 |
| `order_salesorderextraline` | 销售附加费行 | 同上（`order/models.py:3267`） | 常规 | 深读 |
| `order_returnorderextraline` | 退货附加费行 | 同上（`order/models.py:3901`） | 常规 | 深读 |
| `order_salesordershipment` | 发货批次 | (order, reference) 唯一（`order/models.py:2809-2810`） | 一单多发货 | 深读 |
| `order_salesorderallocation` | 销售×库存分配 | line/shipment/item 三外键（`order/models.py:3293-3300`） | 先锁库存后发货 | 是 |
| `order_transferorderallocation` | 调拨×库存分配 | 同上（`order/models.py:4351`） | 常规 | 深读 |

## 生产工单域（3 张）

Build 把 BOM 展开：BuildLine 是计划层（工单 × BOM 行），BuildItem 是执行层（具体领了哪些 StockItem、产出装进哪个序列号）。深读见 [build.md](build.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/build.md](schema/build.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `build_build` | 生产工单 | reference 唯一 + 生成器（`build/models.py:295-303`）；parent MPTT 多层工单；BOM 校验门槛（206-219） | 状态机 + BOM 快照 + 产出预测 | 是 |
| `build_buildline` | 工单×BOM 行计划层 | unique_together (build, bom_item)（`build/models.py:2251-2252` 一带） | BOM 变更与工单解耦，靠行快照 quantity | 是 |
| `build_builditem` | 领料/产出分配 | unique_together (build_line, stock_item, install_into)（`build/models.py:2381` 附近） | install_into 支持序列号装配 | 是 |

## 供应商与定价域（9 张）

Company 一张表承载客户/供应商/制造商三种角色；ManufacturerPart / SupplierPart 把「料的厂商与货源」拆成两级；价格阶梯（数量分档单价）用同一抽象 PriceBreak 派生三张表。深读见 [company-and-pricing.md](company-and-pricing.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/company-and-pricing.md](schema/company-and-pricing.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `company_company` | 公司（客户/供应商/制造商） | UniqueConstraint(name, email)（`company/models.py:144-146`）；角色布尔 | 一司多邮箱可多条记录 | 是 |
| `company_contact` | 联系人 | 挂 Company（`company/models.py:351`） | 常规 | 深读 |
| `company_address` | 地址 | 挂 Company（`company/models.py:394`） | 一司多址 | 深读 |
| `company_manufacturerpart` | 厂商料号 | unique (part, manufacturer, MPN)（`company/models.py:594` 附近） | Part↔厂商多对多桥 | 是 |
| `part_supplierpart` | 供应商货源（SKU） | unique (part, supplier, SKU)（`company/models.py:733` 附近）；pack_quantity_native 镜像 | 双单位制（包装单位/原生单位） | 是 |
| `part_supplierpricebreak` | 采购价格阶梯 | unique (part, quantity)（`company/models.py:1109-1110`）；db_table 保留旧名（1111-1112） | 数量分档单价窄表 | 是 |
| `part_partpricing` | 部件价格预聚合缓存（8 个维度 min/max） | 挂 Part（`pricing/models.py:37-62`）；审计白名单只记人工覆盖（76-84） | 「实时算贵到不可行」的预计算缓存 | 深读 |
| `part_partsellpricebreak` | 销售价格阶梯 | 继承 PriceBreak 抽象（`pricing/models.py:854`） | 同一抽象派生多张阶梯表 | 深读 |
| `part_partinternalpricebreak` | 内部价阶梯 | 同上（`pricing/models.py:882`） | 常规 | 深读 |

## 参数化与通用内容域（7 张）

EAV 参数（模板 + 多态值）服务 Part 等所有接入模型；附件、富文本笔记、标签选择列表是全系统共享的内容设施。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/parameters-and-content.md](schema/parameters-and-content.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `part_partparametertemplate` | 参数模板（名称/单位/选项） | choices 校验（`common/models.py:2744`） | 模板驱动 EAV | 是 |
| `part_partparameter` | 多态参数值 | unique (model_type, model_id, template) + 索引（`common/models.py:3003-3004`）；data_numeric 镜像（2982, 3037-3050）；db_table 保留旧名（3009） | 数值镜像列让 EAV 可排序 | 是 |
| `common_attachment` | 多态附件（文件或外链） | model_type/model_id；thumbnail/file_size/metadata（`common/models.py:2040-2059`） | 文件与 URL 二选一 | 是 |
| `common_note` | 富文本笔记（Markdown） | 条件唯一约束「每对象唯一主笔记」（`common/models.py:3274-3279`） | primary 布尔 + 条件约束 | 否 |
| `common_notesimage` | 笔记内嵌图片 | 挂 Note（`common/models.py:3557`） | 常规 | 否 |
| `common_selectionlist` | 可复用选择列表 | `common/models.py:2545` | 字典服务化 | 否 |
| `common_selectionlistentry` | 选择列表项 | unique (list, value)（`common/models.py:2700`） | 常规 | 否 |

## 身份与权限域（5 张）

Owner 是「人或组」的多态代理，供所有需要「负责人」的表引用；RuleSet 是「组 × 功能域 × 四个 CRUD 布尔」的粗粒度权限矩阵；API Token 独立于用户表。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/identity-and-permissions.md](schema/identity-and-permissions.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `users_owner` | 人/组的多态归属代理 | unique (owner_type, owner_id)（`users/models.py:547-549`）；并发 create 用 IntegrityError 兜底（625-638） | 行级归属统一外键 | 是 |
| `users_ruleset` | 组权限矩阵 | unique (name, group)；can_view/add/change/delete 布尔（`users/models.py:438-466`） | 粗粒度矩阵对接 Django 权限 | 否 |
| `users_apitoken` | API 令牌 | 基于 AuthToken 基类（`users/models.py:93`） | 令牌独立表，可撤销 | 否 |
| `users_userprofile` | 用户资料 | 挂 User（`users/models.py:734`） | 常规 | 否 |
| `users_tipresult` | 引导提示已读记录 | 挂 User（`users/models.py:866`） | 常规 | 否 |

## 审计与通知域（8 张）

AuditLogEntry 是全系统唯一的历史流水（含库存事件与父子归并）；通知、接收型 webhook、站内新闻、邮件镜像围绕它工作。深读在卡片 AuditLogEntry 节与 [stock.md](stock.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/audit-and-notifications.md](schema/audit-and-notifications.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `audit_auditlogentry` | 统一审计流水 | 双降序复合索引（`audit/models.py:339-344`）；parent 外键 SET_NULL（345-353） | 流水与审计合一；父归并 | 是 |
| `common_notificationentry` | 通知去重键 | unique (key, uid)（`common/models.py:1745`） | 通知幂等键 | 否 |
| `common_notificationmessage` | 站内通知 | 挂目标用户/对象（`common/models.py:1770`） | 常规 | 否 |
| `common_webhookendpoint` | 接收外部 webhook 的端点配置 | `common/models.py:1514` | 接收方向（入站）而非出站 | 否 |
| `common_webhookmessage` | 收到的 webhook 消息 | 挂 endpoint（`common/models.py:1671`） | 原始消息留痕 | 否 |
| `common_newsfeedentry` | 官方新闻订阅缓存 | `common/models.py:1849` | 远端内容本地化 | 否 |
| `common_emailmessage` | 发出邮件镜像 | unique (key, global_id) 在 EmailThread（`common/models.py:3937`） | 邮件线程化 | 否 |
| `common_emailthread` | 邮件线程 | unique (key, global_id)（`common/models.py:3937`） | 常规 | 否 |

## 配置与集成域（20 张）

设置分三层（全局/用户/插件）；项目代号、自定义单位、条码扫描结果、数据导出、报表模板、导入会话、插件与机器配置、SCIM 配置各自成表，多为小配置表。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/configuration-and-integration.md](schema/configuration-and-integration.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `common_inventreesetting` | 全局设置 KV | key 唯一（基类 BaseInvenTreeSetting `common/models.py:226`） | 设置分层：全局/用户/插件共用基类 | 否 |
| `common_inventreeusersetting` | 用户设置 KV | unique (key, user)（`common/models.py:1428`） | extra_unique_fields 扩展唯一域 | 否 |
| `common_projectcode` | 项目代号字典 | UniqueConstraint（`common/models.py:161` 起） | 订单行可挂项目代号 | 否 |
| `common_customunit` | 自定义物理单位 | `common/models.py:1879` | 单位进数据库配合数量换算 | 否 |
| `common_inventreecustomuserstatemodel` | 用户状态元数据 | unique (reference_status, key)/(reference_status, name)（`common/models.py:2423`） | 常规 | 否 |
| `common_barcodescanresult` | 条码扫描结果缓存 | `common/models.py:3596` | 扫描历史留痕 | 否 |
| `common_dataoutput` | 数据导出任务产物 | `common/models.py:3660` | 导出文件走任务表 | 否 |
| `plugin_pluginconfig` | 插件安装与启用配置 | `plugin/models.py:21` | 插件状态数据化 | 否 |
| `plugin_pluginsetting` | 插件设置 KV | 基类复用（`plugin/models.py:322`） | 常规 | 否 |
| `plugin_pluginusersetting` | 插件用户级设置 | 基类复用（`plugin/models.py:405`） | 常规 | 否 |
| `machine_machineconfig` | 机器/驱动配置 | `machine/models.py:18` | 硬件集成配置入表 | 否 |
| `machine_machinesetting` | 机器设置 KV | 基类复用（`machine/models.py:135`） | 常规 | 否 |
| `report_reporttemplate` | 报表模板 | 文件上传 + 渲染上下文（`report/models.py:458`） | 模板版本走文件而非 DB | 否 |
| `report_labeltemplate` | 标签模板 | 同上（`report/models.py:803`） | 常规 | 否 |
| `report_reportsnippet` | 报表片段 | `report/models.py:956` | 常规 | 否 |
| `report_reportasset` | 报表静态资源 | `report/models.py:982` | 常规 | 否 |
| `importer_dataimportsession` | 数据导入会话 | 列映射/行结果两张子表（`importer/models.py:33`） | 导入会话可恢复 | 否 |
| `importer_dataimportcolumnmap` | 导入列映射 | `importer/models.py:534` | 常规 | 否 |
| `importer_dataimportrow` | 导入行状态 | `importer/models.py:673` | 常规 | 否 |
| `scim_scimconfiguration` | SCIM 目录同步配置 | `scim/models.py:21` | 常规 | 否 |

## 来源

- [1] [oss] inventree/InvenTree @ commit 09fc2a3（master 分支只读快照，经 GitHub tarball 获取；本文所有 `路径:行号` 相对快照内 `src/backend/InvenTree/` 目录。许可证：快照根目录 LICENSE 为标准 MIT 文本）

## 未核实

- 80 张为静态清点，未在真实安装数据库核对；Django 自动生成的 M2M 中间表未计入。
- 未逐行读过的表（Contact、Address、UserProfile、TipResult、NewsFeedEntry、WebhookEndpoint/WebhookMessage、EmailMessage、CustomUnit、BarcodeScanResult、DataOutput、报表模板组、导入会话组、Plugin/Machine 配置组）只写类名、位置与「常规」，其列细节未核实。
- abstract 基类数量（约 20）来自静态扫描，个别 mixin 是否声明 abstract 未逐一确认。
