# Saleor 深读：订单与履约子域（order + invoice）

> 基线：saleor/saleor @ `f2f4d44`（BSD-3-Clause，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

> 本篇涉及的 2 个子域，每张表的全部字段分别见 [schema/order.md](schema/order.md)、[schema/invoice.md](schema/invoice.md)。

> 解决的问题：订单一旦成交就成历史——价格要冻结、商品名要冻结、引用的商品/用户/地址可以被删但不能破坏订单；履约可以多次部分发货；每一次状态变化要留审计；对外要有友好的递增单号。本文所有 `路径:行号` 出自快照 [1]。

## 1. 实体与关系

```mermaid
erDiagram
    Order ||--o{ OrderLine : "lines"
    Order ||--o{ Fulfillment : "fulfillments"
    Fulfillment ||--o{ FulfillmentLine : "lines"
    Order ||--o{ OrderEvent : "events"
    Order ||--o{ OrderGrantedRefund : "granted_refunds"
    OrderGrantedRefund ||--o{ OrderGrantedRefundLine : "lines"
    Order ||--o{ Invoice : "invoices"
    Invoice ||--o{ InvoiceEvent : "events"
    Channel ||--o{ Order : "PROTECT"
```

## 2. 逐表解读

### Order（saleor/order/models.py:109-439）

- 双 ID：`id UUIDField primary_key`（:110）与 `number IntegerField unique`，后者 default 取 `SELECT nextval('order_order_number_seq')`（:102-106）——PG 原生序列发业务单号，序列独立于表存在，重建订单表不影响发号语义。
- 状态三轴（:117-131）：`status`（履约）、`authorize_status`（授权）、`charge_status`（扣款），各自 choices，后两者 db_index。判断：正交状态拆列而不是合成一列组合态，避免状态爆炸。
- 快照与软引用（:132-196）：`user`/`billing_address`/`shipping_address` FK 全部 SET_NULL 且 related_name="+"（不建反向关系）；`shipping_method_name / collection_point_name` 名称列直接复制（:185-190）；`original` 自引用 FK（:162-164）支持复制单；`channel` PROTECT（:192-196）。
- 金额全量冗余：运费/小计/总计等都是 `*_net_amount + *_gross_amount` DECIMAL 对（TaxedMoneyField 组合，:197-227）。
- 反范式与溯源列：`checkout_token CHAR(36)`（:266）+ manager `get_by_checkout_token`（:49-51）；`lines_count`（:268）；`voucher_code` 快照。
- 索引清单（:404-439）：trigram GIN `search_document`/`user_email`、GIN `search_vector`、GIN `voucher_code`、B-tree `created_at`、GIN `(user_email, user_id)`、B-tree `checkout_token`、`lines_count`、`total_gross_amount`、`total_net_amount`、`status`——每一条对应一个后台真实筛选路径。

### OrderLine（:567-756）

- 结构：UUID 主键 + `old_id` 唯一（迁移兼容）；`order` CASCADE；`variant` FK SET_NULL（:14-18）——商品变体可删，订单行靠快照列活着；非显然快照列：`product_name / variant_name / translated_product_name / translated_variant_name / product_sku / product_variant_id / product_type_id`（:19-28，连数字类型 id 都复制）、`is_shipping_required / is_gift_card`（:30-31）、`quantity + quantity_fulfilled`（部分发货进度）、行级折扣三件套 `unit_discount_amount/type/reason`（:42-56）与 net/gross 价格对（:58-88）。
- 设计意图：订单行对「展示与财务」完全自足，JOIN 商品表只是锦上添花。

### Fulfillment / FulfillmentLine（:776-891）

- 履约单与订单分离：一个订单多次部分发货=多个 Fulfillment，每个 FulfillmentLine 记「本次发了哪个订单行、发多少」；tracking_number 在履约单上。
- 判断：把履约进度放独立表而不是订单行上的 `fulfilled_qty`，换取「每批发货可追踪（单号、时间）」——退货/物流对账都按履约单。

### OrderEvent（:893-941）

- 结构：`order` CASCADE；`type` 枚举 + 索引；`user / app / related` FK SET_NULL（操作者是用户还是应用）；时间列；索引 `related` B-tree、`type`、`date` B-tree（:926-932）。
- 设计意图：订单审计流水按 type 索引，后台「筛出所有取消事件」是索引扫描；related FK 让「关联对象」（如退款单）可追。

### OrderGrantedRefund / OrderGrantedRefundLine（:941-1021）

- 人工退款授权与其行；`updated_at` db_index；与 payment.TransactionEvent 通过 FK 关联（payment/models.py:265-271）。

### Invoice / InvoiceEvent（saleor/invoice/models.py:29-90）

- Invoice 继承 Job（异步状态机）+ ModelWithMetadata：`order` FK SET_NULL、`number CharField NULL`（发票号由外部系统回填，所以是字符串不是自增）、`invoice_file FileField` + `external_url`（本文件或外部 URL 双来源，:41-49）；`InvoiceQueryset.ready()` 按 job status 过滤成功件（:24-27）。
- InvoiceEvent 记发票生命周期事件（创建/请求/成功/失败），user/app FK 留痕。

## 3. 状态机与不变量

- Order 三轴状态由服务层流转；模型层约束是 `authorize_status / charge_status` 有 choices 与索引，`status` 无索引列（:117-119）但 Meta 又建了 status 索引（:438）——两处表达同一需求，判断：说明 status 筛选是后期补热的路径。
- 部分发货不变量：`quantity_filled = Σ FulfillmentLine.quantity` ≤ OrderLine.quantity——由履约创建逻辑保证，DDL 无 CHECK。
- 审计不变量：所有订单级操作写 OrderEvent；删除用户/地址后事件仍存（FK SET_NULL），操作者信息尽力保留。

## 4. 典型查询与索引

- 后台订单列表按状态/金额/时间筛选：status / total_gross_amount / total_net_amount / created_at 各自 B-tree（order/models.py:422-438）。
- 按邮箱找单：trigram GIN user_email + (user_email, user_id) 复合（:417-427）。
- 结账→订单回查：checkout_token B-tree（:428）。
- 订单审计筛选：OrderEvent 的 type 索引与 date B-tree（:926-932）。
- 发票就绪列表：按 job status 过滤（invoice/models.py:24-27）。

## 5. 取舍与坑

- 学：UUID 主键对外稳定 + PG 序列整数单号对内友好，两者并存互不干扰。
- 学：快照原则做到「连 translated 名与类型 id 都复制」，删除任何上游实体都不伤订单。
- 学：SET_NULL + related_name="+" 的软引用纪律——引用可断，快照不丢，且不污染反向 API。
- 学：履约独立成单支持部分发货与物流对账。
- 坑：订单表索引多而宽（每行两个 GIN + 多个 B-tree），写入成本高——这是后台查询密集型产品的合理取舍，写多读少的场景别照抄。
- 坑：`number` 依赖 PG 序列，迁移到非 PG 库要先解决发号器。

## 6. Order 的其余快照列与查询集

- 补充列：`expired_at`（:115）、`language_code`（:139-141，下单语言入账）、`tracking_client_id`（:142，对齐分析工具的客户端 ID）、`draft_save_billing/shipping_address`（:157-160，仅草稿单用的保存旗标）、`user_email`（:161，与 user FK 并存的字符串快照——用户可删，邮箱快照留底）。
- `OrderQueryset` 提供 `non_draft / unconfirmed` 等语义过滤（saleor/order/models.py:48-96）——状态判断收口在查询集而不是散在各调用点。

## 7. 履约与退款补充

- Fulfillment（:776-855）：`status` 枚举（:784）、`tracking_number`（:789）、若干对外不建反查的列（db_index=False，:798）——判断：履约单主要按 order FK 访问，不值得为低频字段加索引。
- OrderGrantedRefund（:940-1021）：`created_at / updated_at` 一组时间列（updated_at db_index，:944）、status 枚举（:982）；OrderGrantedRefundLine 挂具体订单行——人工退款是「授权单」，真正动账的是 payment.TransactionEvent（payment/models.py:265-271 有回链）。
- OrderEvent 的 `related` FK（:917-921）让事件指向关联对象（如退款单），索引 `order_orderevent_related_id_idx` + type + date 三条（:926-932）。

## 8. 发票的异步语义

- InvoiceQueryset.ready() 按 Job status 过滤「已生成」的发票（saleor/invoice/models.py:24-27）——发票生成是异步任务，`number` 在生成后回填，所以是可空字符串而非自增。
- `url` property 优先本地 invoice_file、否则 external_url（:41-49）；`update_invoice` 支持分别回填 number/url（:56-60）。InvoiceEvent 的 type 枚举记录请求/生成/失败事件。

## 9. 关键字段速览（改写）

```text
Order：id UUID PK | number(unique, PG 序列) | status / authorize_status(idx) / charge_status(idx) |
  user FK SET_NULL | billing/shipping_address FK SET_NULL | user_email |
  language_code | tracking_client_id | expired_at | original FK(self) |
  channel FK PROTECT | currency + 全套 net/gross 金额对 | checkout_token | lines_count |
  voucher_code
OrderLine：id UUID PK | old_id(unique) | order FK CASCADE | variant FK SET_NULL |
  product_name / variant_name / translated_*_name / product_sku / product_variant_id /
  product_type_id（全部快照复制） | quantity + quantity_fulfilled | is_gift |
  unit_discount_amount/type/reason | unit_price 与 total_price 的 net/gross 对
Fulfillment：order FK | status | tracking_number
FulfillmentLine：fulfillment FK | 订单行引用 + 数量
OrderEvent：order FK CASCADE | type(idx) | date(idx) | user/app/related FK SET_NULL
OrderGrantedRefund：order FK | created_at/updated_at(idx) | status
```

要点对应 saleor/order/models.py:109-268、:567-660、:776-855、:893-941、:941-1021。

## 10. 交接

- 履约占用的库存口径见[inventory-warehouse.md](inventory-warehouse.md)；退款动账见[checkout-payment.md](checkout-payment.md)；全部表清单见[object-map.md](object-map.md)。

## 11. 补充：查询集与序列运维

- `OrderQueryset`（saleor/order/models.py:48-96）把「草稿/未确认/进行中」等语义过滤收口为命名方法（unconfirmed :95-96），`OrderManager` 暴露为默认 manager（:99）——判断：状态语义只写一遍，后台筛选与 API 过滤共用。
- `number` 依赖 PG 序列 `order_order_number_seq`：序列独立于表，重建订单表或按年归档都不影响发号；迁移到非 PG 库需要先实现等价发号器。
- OrderEvent 的写入是服务层「每个订单操作一行事件」的纪律；判断：事件表按 type 索引后，客服后台「最近取消的订单」类查询是索引扫描，不需要单独的审计汇总表。

## 12. 交接

- 履约占用的库存账本见[inventory-warehouse.md](inventory-warehouse.md)；退款动账见[checkout-payment.md](checkout-payment.md)；发票的 Job 状态机复用 core.Job（见[account-integration.md](account-integration.md)）。

- 学：`related_name="+"` 的 FK 纪律——订单引用地址/用户/渠道但不污染对方的反向关系，API 面不受订单影响。
- 坑：订单行不持有状态机——发货进度要 `Σ FulfillmentLine.quantity` 对账，读多写少的字段可以物化，但必须以履约行为真相源重算。
## 13. 本篇覆盖的表

| 表 | 一句话 |
| --- | --- |
| Order | UUID PK + 序列单号、三轴状态、全量快照、13 索引 |
| OrderLine | 行级全量快照（连类型 id 与译名都复制） |
| Fulfillment / FulfillmentLine | 履约单与履约行（多次部分发货） |
| OrderEvent | 订单事件流水（type/related/date 索引） |
| OrderGrantedRefund / OrderGrantedRefundLine | 人工退款授权单 |
| Invoice / InvoiceEvent | 异步发票与生命周期事件 |

- 判断：`quantity_fulfilled`（订单行）与 FulfillmentLine 汇总是同一事实的两面——订单行上的列是展示投影，履约行是真相源，对账脚本应从 FulfillmentLine 重算。
## 来源

- [1] [oss] saleor/saleor 快照 @ commit `f2f4d44`（经 GitHub tarball 获取，BSD-3-Clause；`路径:行号` 基于该快照根目录）

## 未核实

- Order 三轴状态的合法迁移矩阵（service 层流转代码）未展开。
- OrderEvent.parameters 等 JSON 字段的完整列清单未逐行核对（读了类主体与 Meta）。
- Invoice 的 Job 状态流转（生成 PDF 的 Celery 任务）未追。
