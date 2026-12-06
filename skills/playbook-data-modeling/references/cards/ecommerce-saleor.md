# Saleor：电商平台的数据建模与数据库优化

> 一句话定位：Saleor 是 Python + Django + PostgreSQL 的 headless 电商后端（GraphQL API），它最值得学的是「商品类型驱动的属性系统、渠道（channel）切面的定价/上下架建模、Stock-Allocation-Reservation 三层库存」，以及把 PostgreSQL 专有能力（GIN/trigram、FTS、sequence、部分唯一索引）用到极致的索引设计。

## 概况

| 项 | 内容 |
| --- | --- |
| 仓库 | saleor/saleor，快照 commit `f2f4d44`（任务给定的 tarball 快照，无 .git）[1] |
| 行业 | 电商平台（headless commerce，面向多渠道多市场商户） |
| 技术栈与数据库 | Python 3 + Django ORM + Celery；数据库明确绑定 PostgreSQL：settings 默认 DSN 为 postgres（`saleor/settings.py:139-144`），安装 `django.contrib.postgres`（`saleor/settings.py:303`），模型大量使用 GinIndex/BTreeIndex/SearchVectorField/ArrayField/部分唯一索引等 PG 专有特性 |
| 许可证 | BSD-3-Clause：`LICENSE` 文件第 1-3 行为「BSD 3-Clause License」，版权行为 Copyright (c) 2020-2023 Saleor Commerce 与 (c) 2010-2020 Mirumee Software |
| 规模 | GitHub star 23,635、license BSD-3-Clause（GitHub API `repos/saleor/saleor`，2026-12 核对）[2]；表数量：115 张（口径：迁移中以 CreateModel/RenameModel 建表、当前代码仍定义同名类的具体 Django 模型，含翻译表与显式中间表；M2M 自动隐式中间表与 Django 框架表未计入；Cart/ProductClass 等 24 个已删历史模型未计入。全部 115 张见[领域对象全景](../detail/ecommerce-saleor/object-map.md)） |
| Schema 文件 | 按 Django app 分包：`saleor/product/models.py`、`saleor/attribute/models/`、`saleor/order/models.py`、`saleor/checkout/models.py`、`saleor/warehouse/models.py`、`saleor/channel/models.py`、`saleor/discount/models.py`、`saleor/account/models.py`、`saleor/app/models.py`、`saleor/webhook/models.py`、`saleor/core/models.py` 等 33 个模型模块；迁移在 `saleor/<app>/migrations/`（编号迁移 1444 个，含 squashed） |

## 这个项目要解决的建模难题

1. **一个商品卖到多个市场**：不同渠道（国家/语言/币种/价格表）下同一变体要有独立的价格、成本价、上下架时间与可见性——价格不能只挂在商品上，必须能按渠道切片。
2. **商品类型决定字段**：卖衣服和卖软件的属性完全不同，类目/页面类型也要自定义属性，还要支持从变体属性组合出 SKU——需要类型驱动的属性系统而不是每加品类就改表。
3. **库存正确性**：多仓、订单占用（allocation）、结账预留（reservation，带过期）、不超卖——库存数与占用数的关系必须能用查询精确回答。
4. **订单是不可变快照**：价格、折扣、商品名在订单时刻冻结，上游被删也不破坏历史——订单行要复制而非引用一切易变数据。
5. **支付幂等**：PSP 回调会重放、结账会并发，扣款次数与金额必须精确——幂等键要落到数据库约束。
6. **GraphQL API 的对外标识**：既要对 API 稳定的 UUID 主键，又要人类可读的递增业务单号。

## 核心实体关系

```mermaid
erDiagram
    ProductType ||--o{ Product : "类型决定属性"
    Product ||--o{ ProductVariant : "1:N"
    Attribute ||--o{ AttributeValue : "字典值"
    AttributeValue }o--o{ ProductVariant : "AssignedVariantAttributeValue"
    Channel ||--o{ ProductVariantChannelListing : "按渠道价"
    Product ||--o{ ProductChannelListing : "按渠道上下架"
    ProductVariant ||--o{ Stock : "仓库×变体唯一"
    Warehouse ||--o{ Stock : ""
    Stock ||--o{ Allocation : "订单占用"
    OrderLine ||--o{ Allocation : ""
    Stock ||--o{ Reservation : "结账预留(带过期)"
    CheckoutLine ||--o{ Reservation : ""
    Checkout ||--o{ CheckoutLine : ""
    Checkout ||--o| Order : "checkout_token 软关联"
    Order ||--o{ OrderLine : ""
    TransactionItem ||--o{ TransactionEvent : "账本流水"
```

注：促销、账户、应用/Webhook 等域为图面清晰未画出，见子域表与全景。

## 子域与深读

115 张表按业务含义分八个核心子域和若干边缘子域（页面/菜单、礼品卡、发票、站点杂项只在全景带过）。

| 子域 | 解决什么问题 | 表数量 | 深读 | 表结构 |
| --- | --- | --- | --- | --- |
| 商品目录 | 类型驱动的商品模型、类目树、媒体、渠道上下架 | 17 张 | [catalog-attributes.md](../detail/ecommerce-saleor/catalog-attributes.md) | [schema](../detail/ecommerce-saleor/schema/catalog.md) |
| 属性 | 受控 EAV：属性定义、typed 值、绑定与赋值 | 13 张 | [catalog-attributes.md](../detail/ecommerce-saleor/catalog-attributes.md) | [schema](../detail/ecommerce-saleor/schema/attributes.md) |
| 渠道与折扣 | 渠道主档、切面定价、多码券、规则促销、税切面 | 14 张 | [channel-discount.md](../detail/ecommerce-saleor/channel-discount.md) | [schema](../detail/ecommerce-saleor/schema/channel.md)、[schema](../detail/ecommerce-saleor/schema/discount.md) |
| 仓库与库存 | 多仓总账、订单占用、结账租约、不超卖（含发货） | 12 张 | [inventory-warehouse.md](../detail/ecommerce-saleor/inventory-warehouse.md) | [schema](../detail/ecommerce-saleor/schema/warehouse.md) |
| 订单与履约 | 订单快照、部分发货、事件审计（含发票） | 9 张 | [order-fulfillment.md](../detail/ecommerce-saleor/order-fulfillment.md) | [schema](../detail/ecommerce-saleor/schema/order.md) |
| 结账与支付 | 游客会话、行锁、支付幂等账本 | 10 张 | [checkout-payment.md](../detail/ecommerce-saleor/checkout-payment.md) | [schema](../detail/ecommerce-saleor/schema/checkout.md)、[schema](../detail/ecommerce-saleor/schema/payment.md) |
| 账户与集成 | 邮箱身份、JWT 撤销、App 令牌、webhook 投递管线 | 23 张 | [account-integration.md](../detail/ecommerce-saleor/account-integration.md) | [schema](../detail/ecommerce-saleor/schema/account.md)、[schema](../detail/ecommerce-saleor/schema/app-webhook.md)、[schema](../detail/ecommerce-saleor/schema/events-and-tasks.md) |
| 其余（页面/菜单、礼品卡、站点杂项） | CMS 页面、导航树、卡余额、缩略图缓存 | 17 张 | 见[领域对象全景](../detail/ecommerce-saleor/object-map.md) | [schema](../detail/ecommerce-saleor/schema/giftcard.md)、[schema](../detail/ecommerce-saleor/schema/site-and-misc.md)、[schema](../detail/ecommerce-saleor/schema/pages-and-menus.md) |

## 骨干表逐列解读

常规列（UUID 主键、created_at/updated_at、普通外键、继承自 ModelWithMetadata 的 metadata/private_metadata JSON 列）每张表都有，下文只展开非显然列；每张表末尾给「主要查询与索引」。表结构用自己的话改写自快照 [1] 的模型定义，未照搬整份文件。

小节标题用数据库表名（Django 默认 `app_模型类名小写`，本项目没有 `Meta.db_table` 覆盖），括号里是模型类名；正文的 Product、Order 等驼峰名均指模型类，与表名的对应关系见[领域对象全景](../detail/ecommerce-saleor/object-map.md)「表」列。

### 1. product_product / product_producttype（模型 Product / ProductType）—— 类型驱动的商品主档（saleor/product/models.py:134-253）

**表结构**：ProductType 是「模板」（slug 唯一 + 是否可发货/是否数字商品/税类 FK）；Product 挂 `product_type` FK CASCADE、`category` FK SET_NULL（:195-201）、`slug` 全局唯一 allow_unicode（:188）。非显然列：`description` SanitizedJSONField（EditorJS 富文本）+ `description_plaintext` 展示用纯文本（:189-190）；`search_document` TEXT + `search_vector` SearchVectorField + `search_index_dirty` 布尔（:191-193）的搜索三件套；`default_variant` OneToOne SET_NULL（:210-216）。

**设计意图**：加品类=加一行 ProductType+绑属性，零 DDL；「可搜语料物化成列 + dirty 标记异步重建 tsvector」是 PG 全文搜索在 Django 里的标准落地。

**主要查询与索引**：Meta 索引（:234-253）——trigram GIN `product_search_gin(search_document)` 与 `product_gin(name, slug)` 做模糊搜、GIN `product_tsearch(search_vector)` 全文搜、B-tree `(category_id, slug)` 类目浏览；dirty 标记列服务重建任务的扫描。

### 2. attribute_attribute / attribute_attributevalue（模型 Attribute / AttributeValue）—— 受控 EAV（saleor/attribute/models/base.py:135-459）

**表结构**：Attribute：`slug` 唯一、`type`（产品/页面）、`input_type`（下拉/数字/富文本等）、`entity_type`（引用型属性）、`unit`（带单位度量）、`max_sort_order` 计数列（:205）。AttributeValue：一张表容纳全部输入类型——`value`（色值等）、`rich_text` SanitizedJSON、`plain_text`、`boolean`、`date_time`、`numeric` FLOAT、`file_url`，加 5 个 `reference_*` 可空 FK（引用商品/变体/集合/类目/页面，:405-439）；`UNIQUE (slug, attribute)`（:447）。

**设计意图**：EAV 的「typed columns」变体——按 input_type 落到固定列，过滤与排序不需要运行时类型转换。判断：稀疏列多但查询简单，适合属性定义可控、值查询热的商品场景；不适合完全自由表单。

**主要查询与索引**：`attribute_search_gin` trigram GIN (name, slug)（:449-454）模糊搜属性值；`attribute_value_numeric_idx` B-tree（:455-458）数字属性排序/过滤；Attribute 自身 6 列 trigram GIN（:209-219）。

### 3. 属性绑定与赋值 —— attribute_attributeproduct / attribute_assignedvariantattribute / attribute_assignedvariantattributevalue（模型 AttributeProduct / AssignedVariantAttribute / AssignedVariantAttributeValue，saleor/attribute/models/product.py、product_variant.py）

**表结构**：绑定面 `AttributeProduct / AttributeVariant`：UNIQUE (attribute, product_type) 且继承 SortableModel（属性在类型内的展示顺序随绑定存，product.py:35-50）；赋值面 `AssignedProductAttributeValue`：UNIQUE (value, product)，product 列显式 `db_index=False`（唯一键左前缀已覆盖按商品查，避免重复索引，product.py:24-29）；变体侧 `AssignedVariantAttribute`（UNIQUE (variant, assignment)）+ `AssignedVariantAttributeValue`（UNIQUE (value, assignment)，product_variant.py:27-28）。

**设计意图**：变体属性值挂在「绑定实例」上而非直接挂属性——这是「同属性不同变体不同值」与「按属性组合生成 SKU」的数据基础；排序取号读 `Attribute.max_sort_order` 计数列 O(1)（base.py:507-521），删除用 F() 平移（:478-500）。

**主要查询与索引**：按商品/变体取全部属性值走唯一键左前缀；按值反查商品走 (value, product) 唯一键；排序查询按 sort_order ordering。

### 4. channel_channel（模型 Channel）—— 渠道主档与切面机制（saleor/channel/models.py:12-88）

**表结构**：只有 `slug` 唯一 + `currency_code` + 少量行为开关。

**设计意图**：渠道只做「身份与币种」，所有渠道差异（价格、上下架、面额、税务策略）落在各域的 `*ChannelListing` 切面表——比主表塞 JSON 配置可索引、可加唯一约束。Order.channel FK 用 PROTECT（order/models.py:192-196），有订单的渠道不可删。

**主要查询与索引**：按 slug 点查渠道；各切面表以 (实体, channel) 唯一键承载查询。

### 5. product_productchannellisting / product_productvariantchannellisting（模型 ProductChannelListing / ProductVariantChannelListing）—— 按渠道定价与上下架（saleor/product/models.py:318-359、492-570）

**表结构**：商品级：UNIQUE (product, channel)（:348）+ 继承 PublishableModel（is_published/published_at）+ `available_for_purchase_at` 定时开售 + `discounted_price_amount` + `discounted_price_dirty` 重算标记（:345）。变体级：UNIQUE (variant, channel)（:558）+ 价格组 `price / cost_price / prior_price / discounted_price`，每个都是 DECIMAL `_amount` 列 + `currency` 列成对（MoneyField 组合，:507-542）；`promotion_rules` M2M through 记录折扣价由哪些规则贡献（:543-548）。

**设计意图**：价格永不进商品主表；「当前折扣价由哪些促销规则算出」有留痕表可审计。

**主要查询与索引**：店面按渠道过滤可售走 published_at 索引（:350-353）；价格筛选/排序走 `GinIndex(price_amount, channel_id)`（:560-562，判断：GIN 用在标量列上收益存疑，见「未核实」）；可售判定 `price_amount 非空 && is_available_for_purchase`（:564-570）。

### 6. warehouse_stock（模型 Stock）—— 库存总账（saleor/warehouse/models.py:527-550）

**表结构**：`warehouse` + `product_variant` FK，UNIQUE (warehouse, product_variant)（:538）——一个变体在一个仓库恰一行；列只有 `quantity`（在库）与 `quantity_allocated`（占用汇总的反范式列）。

**设计意图**：总账行保持极窄；`quantity_allocated` 只是 Allocation 明细的汇总投影，超卖判断读明细不读汇总。

**主要查询与索引**：唯一键即查询索引——「某仓某变体」点查；可用量 `quantity − 子查询(Σ allocation)` 读时计算（:329-345）；增减用 F() 表达式（:541-550）。

### 7. warehouse_allocation（模型 Allocation）—— 订单占用明细（saleor/warehouse/models.py:573-594）

**表结构**：`order_line` + `stock` FK，UNIQUE (order_line, stock)（:593）；`quantity_allocated PositiveIntegerField`。

**设计意图**：订单行的占用是明细账，一个订单行可从多仓各占一部分；账实对账按明细。

**主要查询与索引**：按 stock FK 聚合（可用量子查询，:330-345）；按 order_line 查「这行订单占了哪些仓」（唯一键左前缀）。

### 8. warehouse_reservation（模型 Reservation）—— 结账预留租约（saleor/warehouse/models.py:668-693）

**表结构**：`checkout_line` + `stock` FK，UNIQUE (checkout_line, stock)（:689）；`quantity_reserved` + `reserved_until DATETIME`（:683-684）。

**设计意图**：结账不扣 Stock，只插带过期时间的租约行，放弃结账零回滚；过期行不删也安全（查询时 `reserved_until > now()` 过滤，:624-626）。判断：代价是可用量计算多一路预留子查询聚合，读放大明显。

**主要查询与索引**：`(checkout_line, reserved_until)` 复合索引（:690-692）同时服务「按结账行查预留」与「扫过期行清理」。

### 9. checkout_checkout（模型 Checkout）—— 结账会话（saleor/checkout/models.py:110-430）

**表结构**：`token UUIDField primary_key`（:133）——游客会话标识即主键；`last_change auto_now db_index`（:114）；`is_voucher_usage_increased` 布尔（:300-303，注释明说是防两个并发线程重复累加限用券）；`completing_started_at`（完成中软锁的时间戳）；`search_index_dirty db_default`（:318）。

**设计意图**：并发三件套——`safe_update()` 先 `select_for_update()` 锁行再保存（:343-366，显式 allow_writer 包裹 :352-354）；完成时间窗软锁 `CHECKOUT_COMPLETION_LOCK_TIME`（:379-386）；券防重列。元数据拆到旁路表（见 10）让锁不携带大 JSON。

**主要查询与索引**：主键 token 点查；`last_automatic_completion_attempt` B-tree 与 `created_at` 索引（:329-333）服务自动作废扫描；GIN search_vector。

### 10. checkout_checkoutline / checkout_checkoutmetadata（模型 CheckoutLine / CheckoutMetadata）—— 结账行与旁路元数据（saleor/checkout/models.py:434-538）

**表结构**：CheckoutLine：UUID 主键 + `old_id` 唯一（:442，迁移兼容）；`data JSONField`（同变体可因定制数据开多行，docstring :436-438）；`price_override + price_override_reason`（人工改价带理由，:452-458）；价格快照组 `undiscounted / prior / total` net+gross DECIMAL 对 + `tax_rate`（:463-501）。CheckoutMetadata：OneToOne 旁路表（:534-538），注释明说「complete_checkout 锁 Checkout 行期间元数据写不被同一把锁拖住」。

**设计意图**：结账行持续快照价格税率，转订单零计算搬运；元数据旁路表是「锁最小化」的表级设计。

**主要查询与索引**：按 checkout FK 取行（ordering created_at）；old_id 唯一索引服务旧 ID 兼容查询。

### 11. order_order（模型 Order）—— 订单快照与双 ID（saleor/order/models.py:102-439）

**表结构**：`id UUIDField primary_key`（:110）+ `number IntegerField unique`，后者 default `SELECT nextval('order_order_number_seq')`（:102-106，PG 原生序列发业务单号）；状态三轴 `status / authorize_status / charge_status`（:117-131，后两者 db_index）；`user / billing_address / shipping_address` FK 全部 SET_NULL 且 related_name="+"（:132-156）；`shipping_method_name / collection_point_name` 名称复制列（:185-190）；`original` 自引用 FK（:162-164）；`channel` PROTECT（:192-196）；金额全是 `*_net_amount + *_gross_amount` DECIMAL 对（:197-227）；`checkout_token`（:266）、`lines_count`（:268）、`voucher_code` 快照列。

**设计意图**：快照原则（连名称都复制）+ 软引用纪律（引用可断、快照不丢、不建反向 API）；正交状态拆列避免组合爆炸；PG 序列单号独立于表存在。

**主要查询与索引**：Meta 索引（:404-439）逐条对应后台真实路径——trigram GIN `search_document`/`user_email`、GIN `search_vector`/`voucher_code`、B-tree `created_at`、GIN `(user_email, user_id)`、B-tree `checkout_token`、`lines_count`、`total_gross_amount`、`total_net_amount`、`status`；单号取自 PG 序列 `order_order_number_seq`。

### 12. order_orderline（模型 OrderLine）—— 订单行全量快照（saleor/order/models.py:567-756）

**表结构**：`order` CASCADE；`variant` FK SET_NULL——商品变体可删，订单行靠快照活；快照列 `product_name / variant_name / translated_*_name / product_sku / product_variant_id / product_type_id`（:19-28，连数字 id 都复制）；`quantity + quantity_fulfilled`（部分发货进度）；行级折扣 `unit_discount_amount / type / reason`（:42-56）与 net/gross 价格对。

**设计意图**：订单行对展示与财务完全自足，JOIN 商品表只是锦上添花。

**主要查询与索引**：按 order FK 取行；`quantity_fulfilled` 与 FulfillmentLine 汇总对账（履约子域，见深读）。

### 13. payment_transactionitem / payment_transactionevent（模型 TransactionItem / TransactionEvent）—— App 交易账本（saleor/payment/models.py:31-288）

**表结构**：TransactionItem（账本头）：`token` UUID 唯一（:32）；8 个金额列 charged / authorized / refunded / canceled / charge_pending / authorize_pending / refund_pending / cancel_pending（:47-111）；`idempotency_key`（:36）；`psp_reference`（:39）；`available_actions` ArrayField（:40-43）；`app + app_identifier` 双列（re-install 后靠 app_identifier 匹配，注释 :135-147）；卡元数据只存 `cc_first_digits / cc_last_digits / cc_brand / exp`（:154-170）。约束 `UniqueConstraint (app_identifier, idempotency_key) = unique_transaction_idempotency`（:216-221）。TransactionEvent（流水）：`transaction` FK、`type` 枚举、`amount`、`UniqueConstraint (transaction_id, idempotency_key)`（:283-288）、`include_in_calculations` 布尔标记（:263，是否计入账本头汇总）。

**设计意图**：支付幂等交给数据库唯一约束——PSP 重放/重复请求天然被拒；账本头是事件汇总投影，口径由 include_in_calculations 显式标记。判断：与库存域同构「明细为真相、汇总为投影」。

**主要查询与索引**：幂等键唯一约束点查；按 PSP 对账走 `psp_reference` B-tree（:211）；按渠道/品牌筛选走 payment_method_type / cc_brand / app_identifier B-tree（:209-212）；时间扫描走 created_at/modified_at（:213-214）。

### 14. discount_voucher / discount_vouchercode（模型 Voucher / VoucherCode）—— 多码券（saleor/discount/models.py:122-272）

**表结构**：Voucher（模板）：`usage_limit` NULL=不限、`single_use / apply_once_per_order / apply_once_per_customer / only_for_staff` 开关组、限定范围 M2M（商品/变体/集合/类目）。VoucherCode（可输的码）：`code` 全局唯一 + db_index（:263）、UUID 主键。配套 `VoucherChannelListing`（UNIQUE (voucher, channel) 按渠道面额，:308）与 `VoucherCustomer`（UNIQUE (voucher_code, customer_email) 限人绑定，:326）。

**设计意图**：券模板与码分离，百万独立码靠码表唯一索引；限人语义约束化；并发下重复使用由结账侧 `is_voucher_usage_increased` 防重列兜底（checkout/models.py:300-303）。

**主要查询与索引**：结账输码按 code 唯一索引点查；券渠道面额按 (voucher, channel) 唯一键；订单侧反查靠 OrderDiscount.voucher_code 索引（discount/models.py:575-580）。

### 15. account_user（模型 User）—— 邮箱身份与可撤销 JWT（saleor/account/models.py:169-260）

**表结构**：`email` 唯一且 USERNAME_FIELD（:172）；`addresses` M2M + `default_shipping/billing_address` FK SET_NULL related_name="+"（:174-194）；非显然列 `jwt_token_key CHAR(12) 随机`（:203-205，编入 JWT 签发，换 key 即全体失效）、`uuid` 唯一列（:219）、`number_of_orders` 反范式计数（:221-222）、`search_vector / search_document`（:216-218）、`customer_type FK PROTECT`（:223-229）。

**设计意图**：邮箱即用户名 + 随机 key 列实现可撤销 JWT（免 token 黑名单表）；客户列表页要展示订单数，计数落列。判断：撤销粒度是「全量」，要设备级撤销需另建凭据表。

**主要查询与索引**：登录按 email 唯一点查；客户搜索走 search_vector GIN；地址搜索见深读（Address 一张表两组 trigram GIN，:83-113）。

### 16. webhook_webhook（模型 Webhook）—— 订阅与投递管线入口（saleor/webhook/models.py:28-95 + core/models.py:177-247）

**表结构**：Webhook：`app` FK、`target_url`、`secret_key`、`subscription_query`（GraphQL 订阅文本）、`custom_headers JSONField`（:42-47）、`filterable_channel_slugs ArrayField` + GIN（:48-53、:71-75）、`identifier` + `UniqueConstraint (app, identifier)` + `CheckConstraint 非空`（:77-88）；WebhookEvent 记订阅的事件类型，`event_type db_index`（:95）。配套三级投递表 EventPayload（大载荷溢出 FileField，core/models.py:177-209）→ EventDelivery（:212-226）→ EventDeliveryAttempt（task_id/duration/response_status_code 留痕，:229-247）。

**设计意图**：订阅 = (app, URL, 订阅查询, 事件类型集合)；「一载荷多投递、一投递多尝试」三级展开，重试全程可观测。

**主要查询与索引**：按 app 列订阅（FK）；按渠道过滤订阅走数组列 GIN；投递排查按 delivery FK 与时间排序；事件类型筛选走 event_type 索引。

## 性能与数据库优化

1. **搜索物化列 + dirty 标记**：`search_document`/`search_vector`/`search_index_dirty` 三列组合、异步重建 tsvector；商品、订单、结账、用户同构（saleor/product/models.py:191-193、saleor/order/models.py:412-415、saleor/checkout/models.py:317-318、saleor/account/models.py:216-218）。
2. **trigram GIN 做模糊搜索**：`opclasses=["gin_trgm_ops"]` 用于商品名/slug、订单邮箱、属性值、地址（saleor/product/models.py:234-248、saleor/order/models.py:406-421、saleor/attribute/models/base.py:448-454、saleor/account/models.py:88-113）。
3. **JSON 元数据 GIN 索引随抽象基类落表**：metadata/private_metadata 每表两个 GIN，索引用 `%(class)s` 模板名避免冲突（saleor/core/models.py:95-98）。
4. **读写分离强制路由**：默认禁止对 writer 的裸查询，写路径必须显式 `allow_writer()`（saleor/core/db/connection.py:14-65）；结账 safe_update 是显式申请 writer 的例子（saleor/checkout/models.py:352-361）。
5. **悲观锁防结账并发**：`select_for_update` 锁 Checkout 行（saleor/checkout/models.py:356-361）+ 完成时间窗软锁（:379-386）。
6. **锁敏感数据拆表**：CheckoutMetadata 独立表避免大 JSON 参与 select_for_update 的写放大（saleor/checkout/models.py:534-538 注释）。
7. **PG 序列发业务单号**：`SELECT nextval('order_order_number_seq')`（saleor/order/models.py:102-106）。
8. **F() 表达式更新计数**：库存增减（saleor/warehouse/models.py:541-550）、sort_order 平移（saleor/core/models.py:38-45）。
9. **max_sort_order 计数列省 MAX() 扫描**：AttributeValue 新增排序 O(1)（saleor/attribute/models/base.py:507-521）。
10. **后台过滤路径逐个铺索引**：Order 的 13 个索引对应真实管理查询（saleor/order/models.py:404-439）；支付按订单状态筛的 GIN 组合列（saleor/payment/models.py:383-387）。
11. **可用库存读时计算**：`quantity − Σallocation − 未过期 reservation`，不信任反范式汇总列做超卖判断（saleor/warehouse/models.py:329-352、:560-567）。
12. **支付幂等唯一约束**：(app_identifier, idempotency_key) 与 (transaction_id, idempotency_key) 两个 UniqueConstraint（saleor/payment/models.py:216-221、:283-288）。
13. **部分唯一索引表达默认行**：`UniqueConstraint(fields=["country"], condition=Q(tax_class=None))` 表达每国默认税率（saleor/tax/models.py:34-44）；Webhook 的 UNIQUE+CHECK 双约束（saleor/webhook/models.py:77-88）。
14. **大载荷溢出文件存储**：EventPayload 的 payload_file FileField + bulk_create/bulk_update 组合（saleor/core/models.py:160-209）。
15. **数组列 + GIN**：Webhook.filterable_channel_slugs ArrayField 建 GIN（saleor/webhook/models.py:48-53、:71-75）。
16. **WebhookEvent.event_type 单列索引**：事件类型筛选（saleor/webhook/models.py:95）。
17. **一张地址表按两种界面分别建索引**：`address_search_gin`（客户搜索：姓名/城市/国家）与 `warehouse_address_search_gin`（仓库搜索：公司/街道/邮编/电话）两组 trigram GIN 并存（saleor/account/models.py:88-113）。
18. **默认地址查询注值**：`AddressQueryset.annotate_default` 把用户默认地址 pk 注入列表查询，避免逐行回表判断（saleor/account/models.py:40-61）。

未读到：分区/分表（无）、连接池配置细节（只在 connection.py 见读写分离）、大表在线迁移工具（迁移文件未逐个审阅）。

## 可迁移的建模模式

| 模式 | 一句话 | 本项目证据 |
| --- | --- | --- |
| 自定义字段（EAV） | 属性字典 + typed 值列 + 赋值 through 表，类型驱动而非改表 | Attribute/AttributeValue/Assigned* 全链（saleor/attribute/models/base.py:135-459、product.py:9-50、product_variant.py:8-55） |
| 其他（多市场切面表） | 渠道相关的价格/上下架/可见性/面额进 `*ChannelListing` 切面表，主表保持纯净 | saleor/product/models.py:318-359、:492-570；saleor/discount/models.py:276-308 |
| JSON 灵活字段 | 统一 metadata/private_metadata 基类 + GIN 索引 | saleor/core/models.py:86-99 |
| 计数器与反范式 | 汇总计数落列（quantity_allocated、lines_count、number_of_orders），关键判断仍读明细 | saleor/warehouse/models.py:533、saleor/order/models.py:268、saleor/account/models.py:221-222；读时计算见 warehouse/models.py:329-345 |
| 悲观锁 | select_for_update 包住结账关键写，低价值大字段拆旁路表避锁 | saleor/checkout/models.py:343-366、:534-538 |
| 幂等与去重 | 幂等键唯一约束 + 防重列 + 旧 ID 映射列 | saleor/payment/models.py:216-221、:283-288；saleor/checkout/models.py:300-303、:442；saleor/discount/models.py:372 |
| 租户内业务编号 | UUID 主键对外 + PG 序列整数单号对内 | saleor/order/models.py:102-111 |
| 状态机 | 正交状态拆多列（履约/授权/扣款），事件流水按 type 索引 | saleor/order/models.py:117-131、:893-932 |
| 身份与凭据映射 | token 只存哈希 + 尾 4 位；JWT 撤销用用户行随机 key 列；外部系统映射列 | saleor/app/models.py:151-161、saleor/account/models.py:203-205、saleor/core/models.py:134-144 |
| 审计与历史版本 | 订单/客户/促销事件流水表，操作者 user/app 双 FK | saleor/order/models.py:893-932；saleor/discount/models.py PromotionEvent |
| 任务与队列 | Job 抽象（状态枚举）+ EventPayload/EventDelivery/Attempt 三级投递 | saleor/core/models.py:147-156、:212-247；AppInstallation 继承 Job（saleor/app/models.py:238） |
| 层级树 | 类目与菜单用 MPTT | saleor/product/models.py:57（Category MPTTModel）、saleor/menu/models.py:24（MenuItem MPTTModel） |

判断：Saleor 的索引设计前提是「PostgreSQL only」——GIN/trigram/tsvector/ArrayField/部分唯一索引/序列没有跨库迁移负担才敢这么用。若目标库是 MySQL，可迁移的是「搜索物化列 + dirty 标记」「唯一约束当不变量」「读写分离强制路由」「渠道切面表」这些结构思路，而非索引类型本身。


判断：Saleor 把「业务规则」写成 ORM 方法与查询表达式的双份实现（如 `is_sellable` 与 `sellable_listing_q`，saleor/product/models.py:564-570 注释明确要求同步）——抄它的表设计时，也把它这种「双写即护栏」的测试习惯一起抄走。
## 来源

- [1] [oss] saleor/saleor 快照 @ commit `f2f4d44`（经 GitHub tarball 获取，BSD-3-Clause；本卡所有 `路径:行号` 均基于该快照根目录）
- [2] [doc] GitHub API `repos/saleor/saleor`：star 23,635、license BSD-3-Clause（2026-12 核对）

## 未核实

- 115 张为静态统计口径（迁移 CreateModel/RenameModel 与当前类定义求交集）；早期可能经 RunSQL 建表而被该口径遗漏的表未发现，实际表数与 115 的偏差未在真实数据库上验证。
- GinIndex(price_amount, channel_id)、GIN(order_id, is_active, charge_status) 等标量列 GIN 的真实执行计划未验证。
- 税/发票/发货/礼品卡域只做了模型层精读或概览，service 层的流转与 Celery 任务实现未追。
- 各索引在生产数据量下的选择性未评估。
- CheckoutDelivery 的 `unique_for_checkout` 约束（saleor/checkout/models.py:103）与 Transaction（saleor/payment/models.py:479-527）只读了类头，字段未逐列展开。
