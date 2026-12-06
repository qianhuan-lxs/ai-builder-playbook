# Saleor 领域对象全景

> 基线：saleor/saleor @ `f2f4d44`（BSD-3-Clause，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

**口径**：业务表 **115 张**——数据库迁移中以 `CreateModel` / `RenameModel` 建表、且当前非迁移代码仍定义同名类的具体 Django 模型（数法：提取全部迁移的模型名与当前 `models.py` 类定义求交集，排除抽象基类、QuerySet/Manager/Loader 与字段类）。含翻译表与显式 through 中间表；`ManyToManyField` 自动隐式中间表（如 user↔address、voucher↔product）与 Django 框架表未计入；Cart、ProductClass、OrderedItem 等 24 个已在后续迁移中删除的历史模型未计入。schema 按 Django app 分包定义在 `saleor/<app>/models.py`（attribute 是 `saleor/attribute/models/` 目录），迁移在 `saleor/<app>/migrations/`（编号迁移 1444 个文件，含 squashed 迁移）。口径统计与 `路径:行号` 均出自快照 [1]。

**子域划分**：商品目录、属性、页面与菜单、渠道、仓库与库存、结账、订单与履约、支付、折扣与促销、礼品卡、税、发货、账户、应用与 Webhook、事件投递与后台任务、发票、站点与杂项。核心子域（目录、渠道与折扣、库存、订单、结账与支付、账户与集成）各有深读；页面/菜单、发票、站点杂项只在全景带过。

## 商品目录（17 张）

解决「类型驱动的商品模型」：ProductType 决定商品有哪些属性；变体是可售 SKU；类目是 MPTT 层级树；集合是运营选品。价格与上下架不进主表，全部走渠道切面表（见各 *ChannelListing）。读法与取舍见 [catalog-attributes](catalog-attributes.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/catalog.md](schema/catalog.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| product_product | 模型 `Product`：商品主档 | product_type FK CASCADE；category FK SET_NULL；slug 全局唯一 | search_document/search_vector/search_index_dirty 三件套 | 是 |
| product_producttype | 模型 `ProductType`：商品「模板」：属性/是否可发货/是否可折扣 | slug 唯一 | 类型决定属性的核心表 | 是 |
| product_productvariant | 模型 `ProductVariant`：可售 SKU | product FK CASCADE；sku 唯一可空；track_inventory | 变体属性赋值是 SKU 组合的基础 | 是 |
| product_productchannellisting | 模型 `ProductChannelListing`：商品×渠道：上下架/可见性 | UNIQUE (product, channel)；继承 PublishableModel | 渠道切面表范式 | 是 |
| product_productvariantchannellisting | 模型 `ProductVariantChannelListing`：变体×渠道：价格/成本/划线价 | UNIQUE (variant, channel)；价格组 DECIMAL+currency 成对 | 折扣价由 promotion_rules through 表溯源 | 是 |
| product_variantchannellistingpromotionrule | 模型 `VariantChannelListingPromotionRule`：折扣价由哪些规则贡献 | UNIQUE (listing, rule) | 价格派生链路的留痕表 | 否 |
| product_category | 模型 `Category`：类目层级树（MPTT） | slug 唯一；trigram GIN | MPTT 层级树 | 否 |
| product_categorytranslation | 模型 `CategoryTranslation`：类目翻译 | UNIQUE (language_code, category) | 翻译表范式 | 否 |
| product_collection | 模型 `Collection`：运营选品集合 | slug 唯一 | 常规 | 否 |
| product_collectionchannellisting | 模型 `CollectionChannelListing`：集合×渠道上下架 | UNIQUE (collection, channel) | 常规 | 否 |
| product_collectionproduct | 模型 `CollectionProduct`：集合-商品多对多带排序 | UNIQUE (collection, product)；sort_order | M2M through 带序号的范式 | 否 |
| product_collectiontranslation | 模型 `CollectionTranslation`：集合翻译 | UNIQUE (language_code, collection) | 常规 | 否 |
| product_productmedia | 模型 `ProductMedia`：商品图片/媒体 | sort_order；external_reference | 常规 | 否 |
| product_productmediatranslation | 模型 `ProductMediaTranslation`：媒体翻译 | UNIQUE (language_code, product_media) | 常规 | 否 |
| product_producttranslation | 模型 `ProductTranslation`：商品翻译 | UNIQUE (language_code, product)；翻译 slug 也有 (language_code, slug) 唯一约束 | 翻译字段可独立唯一 | 否 |
| product_productvarianttranslation | 模型 `ProductVariantTranslation`：变体翻译 | UNIQUE (language_code, product_variant) | 常规 | 否 |
| product_variantmedia | 模型 `VariantMedia`：变体-媒体多对多 | UNIQUE (variant, media) | 常规 | 否 |

## 属性（13 张）

解决「不同品类属性不同、属性值要能过滤排序、属性还能引用其他实体」。属性定义（Attribute/AttributeValue）与「类型↔属性绑定」「实体↔值赋值」两个多对多面分离；值表用 typed columns 而非键值对。读法与取舍见 [catalog-attributes](catalog-attributes.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/attributes.md](schema/attributes.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| attribute_attribute | 模型 `Attribute`：属性定义：slug/type/input_type/entity_type/unit | slug 全局唯一；max_sort_order 计数列 | 受控 EAV 的「定义」面 | 是 |
| attribute_attributevalue | 模型 `AttributeValue`：属性值：typed columns（value/rich_text/plain_text/boolean/date_time/numeric/file_url + 5 个 reference_* FK） | UNIQUE (slug, attribute)；trigram GIN name+slug；numeric B-tree | typed columns 优于键值对 EAV | 是 |
| attribute_attributeproduct | 模型 `AttributeProduct`：类型↔商品属性绑定（带序） | UNIQUE (attribute, product_type) | 绑定本身可排序 | 是 |
| attribute_attributevariant | 模型 `AttributeVariant`：类型↔变体属性绑定（带序） | UNIQUE (attribute, product_type) | 同上 | 是 |
| attribute_attributepage | 模型 `AttributePage`：类型↔页面属性绑定 | UNIQUE (attribute, product_type 结构) | 常规 | 否 |
| attribute_attributecustomertype | 模型 `AttributeCustomerType`：客户类型↔属性绑定 | 同上 | 常规 | 否 |
| attribute_assignedproductattributevalue | 模型 `AssignedProductAttributeValue`：商品↔值赋值 | UNIQUE (value, product)；product 列 db_index=False（唯一键左前缀覆盖） | 避免重复索引的小心机 | 是 |
| attribute_assignedvariantattribute | 模型 `AssignedVariantAttribute`：变体↔属性绑定实例 | UNIQUE (variant, assignment) | 变体属性挂「绑定」而非直接挂属性 | 是 |
| attribute_assignedvariantattributevalue | 模型 `AssignedVariantAttributeValue`：变体↔值赋值 | UNIQUE (value, assignment) | SKU 组合属性的数据基础 | 是 |
| attribute_assignedpageattributevalue | 模型 `AssignedPageAttributeValue`：页面↔值赋值 | 同构 | 常规 | 否 |
| attribute_assigneduserattributevalue | 模型 `AssignedUserAttributeValue`：用户↔值赋值 | 同构 | 常规 | 否 |
| attribute_attributetranslation | 模型 `AttributeTranslation`：属性名翻译 | UNIQUE (language_code, attribute) | 常规 | 否 |
| attribute_attributevaluetranslation | 模型 `AttributeValueTranslation`：值翻译（name/rich_text/plain_text） | UNIQUE (language_code, attribute_value) | 常规 | 否 |

## 页面与菜单（6 张）

CMS 的两块：Page 是 SEO 落地页与政策页（服务条款、关于我们），内容是 EditorJS 富文本 JSON，「页面类型」决定它有哪些自定义属性（AttributePage/AssignedPageAttributeValue，见属性子域），与商品共用同一套类型驱动的属性系统；Menu/MenuItem 是店铺导航树，菜单项用 MPTT 组织层级，链接目标四选一（外链 URL、类目、集合、页面），翻译表按语言行另存标题。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/pages-and-menus.md](schema/pages-and-menus.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| page_page | 模型 `Page`：SEO 页面/政策页主档 | page_type FK CASCADE；slug 全局唯一；继承 PublishableModel（is_published/published_at）；search_vector + search_index_dirty（页面没有 search_document 列） | 与商品共用「类型决定属性」的属性系统，绑定在 AttributePage | 否 |
| page_pagetranslation | 模型 `PageTranslation`：页面翻译（标题/内容/SEO/slug） | UNIQUE (language_code, page) + 唯一约束 uniq_lang_slug_pagetransl (language_code, slug)；content 也是 EditorJS JSON | 翻译 slug 也有语言内唯一 | 否 |
| page_pagetype | 模型 `PageType`：页面「模板」：决定页面有哪些属性 | slug 唯一（allow_unicode） | 与 ProductType 同构，复用属性绑定面 | 否 |
| menu_menu | 模型 `Menu`：导航菜单主档 | slug 唯一（allow_unicode） | 常规 | 否 |
| menu_menuitem | 模型 `MenuItem`：菜单项（MPTT 树节点） | menu FK CASCADE；parent 自引用 CASCADE；lft/rght/tree_id/level 四列；链接目标 url/category/collection/page 四选一（均可空） | 层级用 MPTT、同层排序用 sort_order（SortableModel），与类目树同一套机制 | 否 |
| menu_menuitemtranslation | 模型 `MenuItemTranslation`：菜单项名称翻译 | UNIQUE (language_code, menu_item) | 常规 | 否 |

## 渠道（1 张）

多市场锚点：slug + 币种的小主档，真正的渠道语义分散在各域的 *ChannelListing 切面表里。读法与取舍见 [channel-discount](channel-discount.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/channel.md](schema/channel.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| channel_channel | 模型 `Channel`：渠道主档（市场/币种/价格表） | slug 唯一；currency_code | 被订单 FK PROTECT（有订单不可删） | 是 |

## 仓库与库存（7 张）

解决「多仓、订单占用、结账预留、不超卖」。Stock 是总账行，Allocation 是订单口径明细，Reservation 是带租约的结账口径明细。读法与取舍见 [inventory-warehouse](inventory-warehouse.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/warehouse.md](schema/warehouse.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| warehouse_warehouse | 模型 `Warehouse`：仓库主档 | slug 唯一；地址 FK | 常规 | 是 |
| warehouse_channelwarehouse | 模型 `ChannelWarehouse`：渠道↔仓库 | UNIQUE (channel, warehouse) | 渠道切面范式复用 | 是 |
| warehouse_stock | 模型 `Stock`：仓库×变体总账 | UNIQUE (warehouse, product_variant)；quantity + quantity_allocated 反范式计数 | 占用是明细的汇总投影，关键判断读明细 | 是 |
| warehouse_allocation | 模型 `Allocation`：订单行占用明细 | UNIQUE (order_line, stock) | 占用账本 | 是 |
| warehouse_reservation | 模型 `Reservation`：结账预留（带租约） | UNIQUE (checkout_line, stock)；reserved_until + (checkout_line, reserved_until) 索引 | 租约行代替扣减/回滚 | 是 |
| warehouse_preorderallocation | 模型 `PreorderAllocation`：预购占用（已废弃，3.24 移除计划） | UNIQUE (order_line, listing) | 废弃模型留库待删的反面教材 | 否 |
| warehouse_preorderreservation | 模型 `PreorderReservation`：预购预留（已废弃） | 同上 | 同上 | 否 |

## 结账（6 张）

购物车/结账会话：token 即主键，行级快照价格，完成时的并发靠行锁与时间窗软锁。读法与取舍见 [checkout-payment](checkout-payment.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/checkout.md](schema/checkout.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| checkout_checkout | 模型 `Checkout`：结账会话 | token UUID 主键；is_voucher_usage_increased 防重列 | 元数据拆表避锁 | 是 |
| checkout_checkoutline | 模型 `CheckoutLine`：结账行 | UUID 主键；old_id 唯一（迁移兼容） | 同一变体可因 data 不同多行 | 是 |
| checkout_checkoutdelivery | 模型 `CheckoutDelivery`：结账选择的配送方式 | method_name 快照；UNIQUE (checkout, 相关维度)（unique_for_checkout） | 常规 | 否 |
| discount_checkoutdiscount | 模型 `CheckoutDiscount`：结账级折扣快照 | 挂 checkout | 订单 OrderDiscount 的结账版 | 否 |
| discount_checkoutlinediscount | 模型 `CheckoutLineDiscount`：结账行级折扣快照 | 挂 line | 同上 | 否 |
| checkout_checkoutmetadata | 模型 `CheckoutMetadata`：结账元数据（旁路表） | OneToOne checkout | select_for_update 期间元数据写不被锁阻塞 | 是 |

## 订单与履约（7 张）

订单是不可变快照 + 履约状态机 + 事件流水；发票是异步 Job。读法与取舍见 [order-fulfillment](order-fulfillment.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/order.md](schema/order.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| order_order | 模型 `Order`：订单 | UUID 主键 + number 唯一（PG 序列）；status/authorize_status/charge_status 三轴；user/address FK SET_NULL；channel PROTECT；13 个索引 | 快照原则与索引按后台路径铺 | 是 |
| order_orderline | 模型 `OrderLine`：订单行全量快照 | order CASCADE；variant SET_NULL；商品名/SKU/类型 id 全复制；quantity_fulfilled | 快照列连 translated 名与 product_type_id 都复制 | 是 |
| order_fulfillment | 模型 `Fulfillment`：履约单（可多次部分发货） | order FK；tracking_number | 履约与订单分离 | 是 |
| order_fulfillmentline | 模型 `FulfillmentLine`：履约行 | fulfillment FK；对应订单行与数量 | 常规 | 否 |
| order_orderevent | 模型 `OrderEvent`：订单事件流水（审计） | order CASCADE；type 索引 + date/related B-tree | 事件 type 索引化便于筛选 | 是 |
| order_ordergrantedrefund | 模型 `OrderGrantedRefund`：人工退款授权 | order FK；updated_at 索引 | 与 TransactionEvent 关联 | 否 |
| order_ordergrantedrefundline | 模型 `OrderGrantedRefundLine`：退款行 | 挂 refund | 常规 | 否 |

## 支付（4 张）

新旧两代并存：Payment（网关支付单）与 TransactionItem/Transaction/TransactionEvent（App 交易账本，3.x 引入的 transaction 体系）。读法与取舍见 [checkout-payment](checkout-payment.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/payment.md](schema/payment.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| payment_payment | 模型 `Payment`：网关支付单（旧体系） | order PROTECT / checkout SET_NULL；charge_status；账单地址列组平铺 | GIN (order_id, is_active, charge_status) 组合索引 | 是 |
| payment_transactionitem | 模型 `TransactionItem`：App 交易聚合（账本头） | token 唯一；8 个金额列（charged/authorized/refunded/canceled + 4 pending）；UNIQUE (app_identifier, idempotency_key) | 账本头列式金额 + 幂等键唯一约束 | 是 |
| payment_transaction | 模型 `Transaction`：单笔交易记录 | TransactionItem 的流水行；kind 枚举 | 新旧体系间迁移期共存 | 否 |
| payment_transactionevent | 模型 `TransactionEvent`：交易事件（账本流水） | UNIQUE (transaction_id, idempotency_key)；type/created_at 索引；include_in_calculations 标记 | 事件是否计入汇总用显式标记列 | 是 |

## 折扣与促销（13 张）

券（Voucher/多码）与规则促销（Promotion）两套体系；订单侧快照（OrderDiscount/OrderLineDiscount）。读法与取舍见 [channel-discount](channel-discount.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/discount.md](schema/discount.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| discount_voucher | 模型 `Voucher`：券模板与规则 | usage_limit/single_use/apply_once_per_* 开关组；M2M 限商品/变体/集合/类目 | 限制语义全用布尔列组合 | 是 |
| discount_vouchercode | 模型 `VoucherCode`：可输的码 | code 全局唯一 + db_index；UUID 主键 | 「码」独立成表支撑百万码 | 是 |
| discount_voucherchannellisting | 模型 `VoucherChannelListing`：券×渠道面额/条件 | UNIQUE (voucher, channel) | 渠道切面范式 | 是 |
| discount_vouchercustomer | 模型 `VoucherCustomer`：码↔邮箱绑定 | UNIQUE (voucher_code, customer_email) | 限人券约束化 | 是 |
| discount_vouchertranslation | 模型 `VoucherTranslation`：券翻译 | UNIQUE (language_code, voucher) | 常规 | 否 |
| discount_promotion | 模型 `Promotion`：规则促销活动 | UUID 主键；old_sale_id 唯一（旧 Sale ID 映射）；起止日期索引 | 新旧体系用 old_id 列桥接 | 是 |
| discount_promotionrule | 模型 `PromotionRule`：促销规则（渠道/条件/奖励） | 挂 promotion | 规则与活动分离 | 是 |
| discount_promotionrule_variants | 模型 `PromotionRule_Variants`：规则↔变体多对多 | BigAutoField 主键 through 表 | 常规 | 否 |
| discount_promotionevent | 模型 `PromotionEvent`：促销事件（如规则结束时间变更） | 挂 promotion | 常规 | 否 |
| discount_promotiontranslation | 模型 `PromotionTranslation`：促销名翻译 | UNIQUE (language_code, promotion) | 常规 | 否 |
| discount_promotionruletranslation | 模型 `PromotionRuleTranslation`：促销规则名翻译 | UNIQUE (language_code, promotion_rule) | 常规 | 否 |
| discount_orderdiscount | 模型 `OrderDiscount`：订单级折扣快照 | 继承 BaseDiscount（abstract）：voucher_code/name/金额快照 + B-tree/GIN 索引 | 快照+反查索引并存 | 是 |
| discount_orderlinediscount | 模型 `OrderLineDiscount`：行级折扣快照 | 同上；3.19 才补唯一约束（代码注释） | 约束缺失的历史教训 | 是 |

## 礼品卡（3 张）

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/giftcard.md](schema/giftcard.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| giftcard_giftcard | 模型 `GiftCard`：礼品卡（余额、有效期、激活态） | code CHAR(16) 唯一 min8 + db_index；assigned_to 索引；search_vector | 卡码唯一 + 余额列 | 否 |
| giftcard_giftcardevent | 模型 `GiftCardEvent`：卡生命周期事件 | 挂卡 | 常规 | 否 |
| giftcard_giftcardtag | 模型 `GiftCardTag`：卡标签 | name 唯一 + trigram GIN | 标签独立表可搜 | 否 |

## 税（4 张）

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/tax.md](schema/tax.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| tax_taxclass | 模型 `TaxClass`：税类（商品可挂） | name | 税类与商品解耦 | 是 |
| tax_taxclasscountryrate | 模型 `TaxClassCountryRate`：税类×国家税率 | UNIQUE (country, tax_class) + 条件唯一 (country) WHERE tax_class IS NULL | 部分唯一索引表达「默认税率」 | 是 |
| tax_taxconfiguration | 模型 `TaxConfiguration`：渠道税务配置（策略/是否含税） | OneToOne channel | 渠道切面范式 | 是 |
| tax_taxconfigurationpercountry | 模型 `TaxConfigurationPerCountry`：渠道内按国家覆写 | UNIQUE (configuration, country) | 常规 | 否 |

## 发货（5 张）

读法与取舍见 [inventory-warehouse](inventory-warehouse.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/shipping.md](schema/shipping.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| shipping_shippingzone | 模型 `ShippingZone`：配送区域（国家集合） | countries 数组列 | 区域=国家集合 | 是 |
| shipping_shippingmethod | 模型 `ShippingMethod`：配送方式与价格 | type 枚举；价格 DECIMAL | 常规 | 是 |
| shipping_shippingmethodchannellisting | 模型 `ShippingMethodChannelListing`：方式×渠道价格/可用性 | UNIQUE (method, channel) | 渠道切面范式 | 是 |
| shipping_shippingmethodpostalcoderule | 模型 `ShippingMethodPostalCodeRule`：邮编规则 | 挂 method/zone | 旧 ZipCodeRule 的替代 | 否 |
| shipping_shippingmethodtranslation | 模型 `ShippingMethodTranslation`：翻译 | UNIQUE (language_code, method) | 常规 | 否 |

## 账户（8 张）

读法与取舍见 [account-integration](account-integration.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/account.md](schema/account.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| account_user | 模型 `User`：用户（邮箱即用户名） | email 唯一 USERNAME_FIELD；jwt_token_key（JWT 撤销）；number_of_orders 反范式；uuid 唯一列 | JWT 可撤销用随机 key 列 | 是 |
| account_address | 模型 `Address`：地址（值对象语义，可复制） | phone db_index；两组 trigram GIN（用户搜索/仓库搜索各一套）；get_copy() 复制 | 一张地址表服务两种搜索界面 | 是 |
| account_customerevent | 模型 `CustomerEvent`：客户事件流水 | user/app FK SET_NULL | 常规 | 否 |
| account_customernote | 模型 `CustomerNote`：客户备注（已废弃倾向） | 挂 user | 常规 | 否 |
| account_customertype | 模型 `CustomerType`：客户类型（属性绑定锚点） | UNIQUE 约束 + user FK PROTECT | 属性系统的实体面扩展 | 否 |
| account_group | 模型 `Group`：员工权限组 | permissions M2M | RBAC 复用 django.Group 形态 | 否 |
| account_staffnotificationrecipient | 模型 `StaffNotificationRecipient`：员工通知收件人 | staff_email 唯一 | 常规 | 否 |
| plugins_emailtemplate | 模型 `EmailTemplate`：邮件模板（已废弃倾向） | type + template 字段 | 常规 | 否 |

## 应用与 Webhook（8 张）

第三方 App 生态：应用注册、令牌（哈希存储）、权限、扩展点、安装任务；webhook 订阅与事件投递。读法与取舍见 [account-integration](account-integration.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/app-webhook.md](schema/app-webhook.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| app_app | 模型 `App`：应用注册 | uuid 唯一；identifier；permissions M2M；manifest_url；removed_at 软删除时间戳 | removed_at 列表达卸载而非删行 | 是 |
| app_apptoken | 模型 `AppToken`：应用令牌 | auth_token 唯一（哈希）+ token_last_4 | 只存哈希 + 尾 4 位展示 | 是 |
| app_appextension | 模型 `AppExtension`：应用扩展点（UI 注入） | UNIQUE (app, identifier) 约束 | 常规 | 否 |
| app_appinstallation | 模型 `AppInstallation`：安装任务（继承 Job） | 安装过程异步状态机 | Job 抽象复用 | 是 |
| app_appproblem | 模型 `AppProblem`：应用问题上报 | 挂 app | 常规 | 否 |
| webhook_webhook | 模型 `Webhook`：webhook 订阅 | app FK；secret_key；subscription_query；filterable_channel_slugs ArrayField + GIN；UNIQUE (app, identifier) + CHECK 非空 | 数组列 GIN + 双约束 | 是 |
| webhook_webhookevent | 模型 `WebhookEvent`：订阅的事件类型 | webhook FK；event_type db_index | 常规 | 是 |
| permission_permission | 模型 `Permission`：权限定义行 | codename 唯一 | 权限即行 | 否 |

## 事件投递与后台任务（7 张）

读法与取舍见 [account-integration](account-integration.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/events-and-tasks.md](schema/events-and-tasks.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| core_eventpayload | 模型 `EventPayload`：webhook 载荷（超大溢出到文件） | payload Text + payload_file FileField | 大 payload 溢出文件存储 | 是 |
| core_eventdelivery | 模型 `EventDelivery`：一次投递 | payload FK CASCADE；webhook FK；status 枚举 | 载荷/投递/尝试三级分离 | 是 |
| core_eventdeliveryattempt | 模型 `EventDeliveryAttempt`：每次尝试的请求/响应留痕 | delivery FK；task_id/duration/response_status_code | 重试可观测 | 是 |
| csv_exportevent | 模型 `ExportEvent`：导出任务事件（Job 状态机） | 挂导出文件，user/app 双 FK | 导出是 Job + File | 否 |
| csv_exportfile | 模型 `ExportFile`：导出产物文件 | 继承 Job（status/message/created_at/updated_at） | Job 抽象复用 | 否 |
| schedulers_customperiodictask | 模型 `CustomPeriodicTask`：调度注册 | 多表继承 django_celery_beat 的 PeriodicTask，只贡献父链列 periodictask_ptr_id 与 custom FK | 多表继承只加父链列 | 否 |
| schedulers_customschedule | 模型 `CustomSchedule`：自定义 Celery beat 调度器 | schedule_import_path 唯一 | 常规 | 否 |

## 发票（2 张）

读法与取舍见 [order-fulfillment](order-fulfillment.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/invoice.md](schema/invoice.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| invoice_invoice | 模型 `Invoice`：发票（异步生成） | 继承 Job（job status）；order SET_NULL；number CharField；invoice_file FileField + external_url | number 是字符串且可空：发票号由外部系统回填 | 否 |
| invoice_invoiceevent | 模型 `InvoiceEvent`：发票生命周期事件 | type 枚举；user/app FK | 常规 | 否 |

## 站点与杂项（4 张）

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/site-and-misc.md](schema/site-and-misc.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| site_sitesettings | 模型 `SiteSettings`：站点全局设置 | OneToOne site；discover/翻译开关组 | 常规 | 否 |
| site_sitesettingstranslation | 模型 `SiteSettingsTranslation`：设置翻译 | UNIQUE (language_code, sitesettings) | 常规 | 否 |
| thumbnail_thumbnail | 模型 `Thumbnail`：图片缩略图缓存行 | size + format；实体引用 | 缓存行表，可重建 | 否 |
| plugins_pluginconfiguration | 模型 `PluginConfiguration`：旧插件体系配置（app 体系前的遗留） | JSON 配置列 | 新旧插件体系共存的过渡表 | 否 |

## 来源

- [1] [oss] saleor/saleor 快照 @ commit `f2f4d44`（经 GitHub tarball 获取，BSD-3-Clause；本文件所有 `路径:行号` 均基于该快照根目录）

## 未核实

- 115 张为静态统计口径；ManyToManyField 自动隐式中间表的实际张数未逐一列举。
- 标注「已废弃倾向」的表（CustomerNote、EmailTemplate、PluginConfiguration、Preorder*）是按代码内 TODO/迁移注释判断的，未核对 GraphQL 层是否仍暴露。
- 各域 `*Translation` 表只核对了唯一约束形态，未逐一列出全部翻译列。
