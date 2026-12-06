# mall 订单子域深读（oms，8 张表）

> 基线：macrozheng/mall 快照（commit `dcaa93b`，经 GitHub tarball 获取）[1]；所有 `路径:行号` 相对快照根目录，行号以快照实际文件为准。Apache-2.0（快照根目录 `LICENSE:1-4`）。

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/order.md](schema/order.md)。

## 1. 子域要解决的业务问题

订单子域要回答：下单那一刻的价格、商品、地址怎么定格成不可变的凭证；一单多商品时整单优惠怎么分摊到行；未支付订单怎么超时释放库存；发货、收货、售后各阶段怎么留痕。mall 的答案：`oms_order`（头，金额七分法 + 收货/发票快照）+ `oms_order_item`（行，商品快照 + 优惠分摊）+ `oms_order_operate_history`（状态流水）+ `oms_order_return_apply`（独立售后单）+ 配置表与字典表。

## 2. 实体与关系

```mermaid
erDiagram
    oms_cart_item }o--|| ums_member : "member_id"
    oms_cart_item }o--|| pms_sku_stock : "product_sku_id"
    oms_order ||--o{ oms_order_item : "orderId"
    oms_order ||--o{ oms_order_operate_history : "orderId"
    oms_order ||--o{ oms_order_return_apply : "orderId"
    oms_order_item }o--|| pms_sku_stock : "product_sku_id"
    oms_order_return_apply }o--|| oms_company_address : "退货仓地址"
    oms_order_return_apply }o--|| oms_order_return_reason : "原因字典"
    oms_order_setting ||--|| oms_order_setting : "单行配置"
```

说明：mall 全库没有物理外键，以上均为逻辑外键；`oms_order_setting` 是独立单行配置表，上图最后一行仅示意其全局性。

## 3. 每张表的非显然列、约束与索引

### oms_order（订单头，`document/sql/mall.sql:444-490`）

表结构：`id` 自增主键；逻辑外键 member_id、coupon_id；时间列 create_time + 四个阶段时间；其余展开：

- `order_sn` varchar(64)：给人看的订单号，由「8 位日期 + 2 位平台 + 2 位支付方式 + 6 位以上 Redis 自增」拼成（生成逻辑 `mall-portal/src/main/java/com/macro/mall/portal/service/impl/OmsPortalOrderServiceImpl.java:443-462`）。无唯一索引。
- 金额七分法：`total_amount`（总）、`pay_amount`（应付=实际支付）、`freight_amount`（运费）、`promotion_amount`（促销优惠）、`integration_amount`（积分抵扣）、`coupon_amount`（券抵扣）、`discount_amount`（管理员后台调整，`document/sql/mall.sql:451-457`）。全部 decimal(10,2)。
- `pay_type`（0 未支付/1 支付宝/2 微信）、`source_type`（0 PC/1 app）两位来源字段（`document/sql/mall.sql:458-459`）。
- `status` int「0->待付款；1->待发货；2->已发货；3->已完成；4->已关闭；5->无效订单」+ `order_type`「0->正常订单；1->秒杀订单」（`document/sql/mall.sql:460-461`）。
- 物流列：`delivery_company`、`delivery_sn`（物流单号）、`auto_confirm_day`（自动确认天数）。
- 发票快照五列：`bill_type`（0 不开发票/1 电子/2 纸质）、`bill_header`、`bill_content`、`bill_receiver_phone`、`bill_receiver_email`（`document/sql/mall.sql:468-472`）。
- 收货快照七列：receiver_name/phone/post_code/province/city/region/detail_address（`document/sql/mall.sql:473-479`）。
- `promotion_info` varchar(100)：活动信息的文字描述（如「满减优惠：满3000.00元，减300.00元」），是给人读的摘要，真正的计算依据在订单行分摊列。
- `confirm_status`（确认收货）、`delete_status`（软删）、`use_integration`（本单使用积分）。
- 四个阶段时间列：`payment_time`/`delivery_time`/`receive_time`/`comment_time`（`document/sql/mall.sql:484-487`）+ `modify_time`。

约束与索引：仅 `PRIMARY KEY (id)`（`document/sql/mall.sql:489`）。

### oms_order_item（订单行，`document/sql/mall.sql:565-588`）

- `order_id` + 冗余 `order_sn`（行上再冗余一次单号，查询时不用回 join 头表）。
- 商品快照八列：product_id、product_pic、product_name、product_brand、product_sn、product_price（成交单价）、product_quantity、product_sku_id、product_sku_code、product_category_id。
- 优惠分摊四列：`promotion_amount`（促销分解额）、`coupon_amount`（券分解额）、`integration_amount`（积分分解额）、`real_amount`（优惠后实付）（`document/sql/mall.sql:580-583`）。不变量：各行 real_amount 之和 = 头表 pay_amount（应用层保证，库内无约束）。
- `gift_integration`/`gift_growth` 默认 0：该行产生的积分与成长值，下单后写入会员增长体系。
- `product_attr` varchar(500)：JSON 规格快照（`document/sql/mall.sql:586`）。

约束与索引：仅主键（`document/sql/mall.sql:587`）——`order_id` 无索引，「查一张订单的行」全表扫。

### oms_order_operate_history（状态流水，`document/sql/mall.sql:692-700`）

- `order_id`、`operate_man`「操作人：用户；系统；后台管理员」（注释即来源枚举）、`create_time`、`order_status`（变更后的状态，注释与 oms_order.status 同一套枚举）、`note`。
- 判断：这是「流水记录目标状态」而不是「记录迁移（from→to）」，想知道上一状态要按 order_id 找前一条；审计够用，复盘迁移路径略吃力。

### oms_order_return_apply（售后申请单，`document/sql/mall.sql:749-778`）

- 关联：order_id + 冗余 order_sn；`company_address_id` 指向退货收货仓（oms_company_address）。
- 商品快照 + 双价格：product_price（原单价）与 `product_real_price`（实付单价）并存——退款基数按实付；`return_amount` 退款总额；`product_count` 退货数量。
- 售后状态机：`status`「0->待处理；1->退货中；2->已完成；3->已拒绝」（`document/sql/mall.sql:760`）。
- 三段处理字段：申请（reason/description/proof_pics 凭证图逗号分隔）、审核（handle_time/handle_man/handle_note）、逆向物流（receive_man/receive_time/receive_note）。

### 其余四张

- `oms_cart_item`（`document/sql/mall.sql:288-307`）：加购时快照 price「添加到购物车的价格」、product_pic/name/sub_title/sku_code、冗余 member_nickname；product_id + product_sku_id + member_id 定位；create_date/modify_date 双时间列。同一商品重复加购的合并逻辑在应用层（建表截断处未逐列核对，见「未核实」）。
- `oms_order_setting`（`document/sql/mall.sql:835-843`）：单行配置表——`flash_order_overtime`（秒杀单超时关闭，分）、`normal_order_overtime`（普通单超时，分）、`confirm_overtime`（发货后自动确认收货，天）、`finish_overtime`（自动完成，天）、`comment_overtime`（自动好评，天）。超时机制全参数化，演示值 `(1, 60, 120, 15, 7, 7)`（`:848`）。
- `oms_order_return_reason`（`document/sql/mall.sql:809-816`）：退货原因字典（name/sort/status），演示值如「质量问题」「尺码太大」（`:821-822`）——原因字典独立成表而非枚举列，运营可增删。
- `oms_company_address`（`document/sql/mall.sql:419-431`）：公司收发货地址，send_status/receive_status 标记默认发货仓与退货仓；售后单的退货仓引用它（`company_address_id`，`:752`）。

## 4. 状态机与不变量

订单状态机的整体形状（`oms_order.status` 注释枚举，`document/sql/mall.sql:460`）：

```mermaid
stateDiagram-v2
    [*] --> 待付款0 : 提交订单（锁库存 + 发延迟取消消息）
    待付款0 --> 待发货1 : 支付回调成功
    待付款0 --> 已关闭4 : 超时取消（释放锁库存）
    待发货1 --> 已发货2 : 后台发货（扣 stock 与 lock_stock）
    已发货2 --> 已完成3 : 确认收货（或 confirm_overtime 自动确认）
    已完成3 --> [*] : comment_overtime 后自动好评
    已关闭4 --> [*]
    已发货2 --> 已完成3 : finish_overtime 自动完成
```

迁移与代码保证（mall-portal 侧）：

- 下单：`order.setStatus(0)` 写入待付款（`OmsPortalOrderServiceImpl.java:196`），同一流程里 `lockStock()` 锁库存（`:165` 调用，`:734-740` 实现），随后 `sendDelayMessageCancelOrder(order.getId())` 发 RabbitMQ 延迟消息（`:245`；发送实现 `mall-portal/src/main/java/com/macro/mall/portal/component/CancelOrderSender.java:23-29`，用 TTL `setExpiration`）。
- 支付成功：`setStatus(1)` 待发货（`OmsPortalOrderServiceImpl.java:257`）；回调入口 `paySuccessByOrderSn` 按 order_sn + status=0 + delete_status=0 查单（`:423`；查询条件构造在 `:430-441`）。
- 超时取消：延迟消息消费后 `cancelOrder(orderId)`（`:297`），`setStatus(4)` 已关闭（`:308`），并 `releaseSkuStockLock` 回滚 lock_stock（`mall-portal/src/main/resources/dao/PortalOrderDao.xml:77-90`）；另有定时批扫 `getTimeOutOrders` + `updateOrderStatus(ids, 4)`（`PortalOrderDao.xml:29-48,281`）。
- 确认收货：`setStatus(3)` 已完成（`:346`）。
- 发货（2）与无效（5）由 mall-admin 后台触发（本文未逐行核对 admin 模块实现，见「未核实」）。

不变量与缺口：状态推进 + 流水写入 + 库存回滚在应用层顺序执行，库内无约束；「已关闭单不能再支付」靠查询条件 status=0 兜住（`:434-435`），属于「以查询条件代替状态锁」的做法。

状态一览（`路径:行号` 已核对；发货/无效两态除外，见「未核实」）：

| status | 含义 | 触发动作 | 代码证据 |
| --- | --- | --- | --- |
| 0 | 待付款 | 提交订单：写头表+行表+锁库存+发延迟消息 | `OmsPortalOrderServiceImpl.java:196`（setStatus(0)）、`:165`（lockStock 调用）、`:245`（sendDelayMessageCancelOrder） |
| 1 | 待发货 | 支付回调成功 | `:257`（setStatus(1)）、`:423`（paySuccessByOrderSn 入口） |
| 2 | 已发货 | 后台发货 | mall-admin 模块实现，未逐行核对 |
| 3 | 已完成 | 用户确认收货 | `:346`（setStatus(3)） |
| 4 | 已关闭 | 超时未支付取消 | `:297`（cancelOrder）、`:308`（setStatus(4)）、`:281`（批扫 `updateOrderStatus(ids, 4)`） |
| 5 | 无效订单 | 后台操作 | 未核对 |

下单主流程把上述证据串起来：

1. 提交订单：生成 order_sn（Redis INCR，`:443-462`，incr 在 `:450`）→ 校验库存 `hasStock()`（读购物车快照里的 real_stock 判断，与 lockStock 同区域，行号未精确核对）→ 插入 oms_order（status=0，`:196`）与 oms_order_item → `lockStock()` 逐 SKU「先查后改」（`:734-740`）→ 删除购物车项 `deleteCartItemList()`（与 hasStock 相邻方法，行号未精确核对）→ 发延迟取消消息（`:245`，`CancelOrderSender.java:23-29` 用 TTL `setExpiration`）。
2. 支付回调：`paySuccessByOrderSn` 按 order_sn+status=0+delete_status=0 查单（`:430-441`）→ setStatus(1)（`:257`）→ 写支付时间；会员积分/成长值入账的具体行未核对（见「未核实」）。
3. 超时：MQ 延迟消息到达 → `cancelOrder`（`:297`）→ 校验 status=0 → setStatus(4)（`:308`）→ `releaseSkuStockLock` 回滚 lock_stock（`PortalOrderDao.xml:77-90`）；另有兜底批扫 `getTimeOutOrders`（`PortalOrderDao.xml:29-48`）+ `updateOrderStatus(ids,4)`（`:69-76`）。

判断：双通道（MQ 精确延迟 + 定时批扫）是正确的冗余，但两条路径都会改状态，幂等前提是「status=0 才处理」——cancelOrder 内有状态校验，而批扫的 `updateOrderStatus` 对传入 id 集合无条件改 4，集合来自 status=0 查询，与支付回调并发时存在窄窗口竞争（判断，未复现）。

## 5. 典型查询与支撑索引

- **订单详情一次取头 + 行**：`getDetail` LEFT JOIN oms_order_item，行列名加 `ot_` 前缀映射进嵌套 resultMap（`mall-portal/src/main/resources/dao/PortalOrderDao.xml:10-27`）。驱动条件 `o.id = #{orderId}` 主键定位，行侧无 order_id 索引，靠小表扫描。
- **超时订单扫描**：`WHERE o.status = 0 AND o.create_time < NOW() - #{minute} MINUTE`（`PortalOrderDao.xml:45-47`）——在 76 表 4 索引的现状下是全表扫描；生产化需 `(status, create_time)` 索引。
- **支付回调查单**：order_sn + status=0 + delete_status=0（`OmsPortalOrderServiceImpl.java:432-436`）——`order_sn` 无索引，回调高峰会打爆全表扫描。
- **后台订单列表**：mall-admin 走 MBG Example 动态条件（模块职责见 `README.md:56,58`），筛选列（status、create_time、order_sn、member_username）全无索引支撑。
- **发货扣库存 / 取消释放**：都以订单行集合为输入批量更新 SKU（`PortalOrderDao.xml:50-90`），主键 IN 定位，是本子域唯一「按设计走索引」的写路径。
- **售后列表与审核**：后台按 status + create_time 分页（判断，走 Example 动态条件）；用户侧按 order_id 查申请。`oms_order_return_apply` 仅主键（`document/sql/mall.sql:777`）。
- **购物车读写**：按 member_id 查整车、加购按 (member_id, product_id, product_sku_id) 合并数量——判断，均无索引；购物车高频读写，生产化通常外移 Redis，mall 放在 MySQL 里靠小数据量硬扛。

## 6. 取舍与坑

1. **该学的**：金额七分法 + 行级分摊让退款/对账/报表各取所需；收货人、发票、商品三套快照让订单成为不可变凭证；独立售后单而不是订单状态加值；超时机制参数化（oms_order_setting）+ MQ 延迟消息与定时扫描双通道。
2. **不该照搬的**：订单全链路零二级索引；`order_sn` 无唯一约束（并发下 Redis 自增是唯一防线，Redis 故障则重号）；流水只记目标状态；发货状态由 admin 模块直改 status，与 portal 的状态机互不知晓（判断）。
3. **规模边界**：oms_order 按 member_id 查列表、按 status+create_time 扫超时、按 order_sn 支付回调，这三条路径决定最小索引集；分库分表的第一切分键应该是 member_id 或 order_sn 的哈希，mall 未做任何分表设计。
4. **购物车的定位**：`oms_cart_item` 是「下单前的暂存区」，加购时快照价格（列注释「添加到购物车的价格」，`document/sql/mall.sql:294`）与商品图文；真实价格与库存到确认订单页再按 `getPromotionProductList` 重算——购物车快照只服务展示，不作为成交依据（`mall-portal/src/main/resources/dao/PortalProductDao.xml:45-74`）。
5. **金额口径的一致性无库内守护**：`sum(oms_order_item.real_amount) = oms_order.pay_amount` 与 `coupon_amount` 分摊之和 = 头表券抵扣，都是应用层计算的约定；mall 的演示数据可见头表 `coupon_amount=10.00` 而某行分摊 `2.02`（`document/sql/mall.sql:495,593`），说明分摊到分位、可能存在四舍五入残差需要最后一行吸收（判断：mall 没有展示残差处理逻辑）。
6. **配置驱动的生命周期**：确认收货、自动完成、自动好评三个「静默期」全在 `oms_order_setting`（`document/sql/mall.sql:835-843`）；照搬时注意这五个值应随业务可配置，且「自动完成」是天级而「超时关闭」是分钟级，单位不同容易踩坑。

## 来源

1. [oss] macrozheng/mall 快照（commit 由任务给定），Apache License 2.0（快照根目录 `LICENSE:1-4`）。快照经 GitHub tarball 获取。行号对应快照实际文件内容。

## 未核实

- mall-admin 模块的发货/关闭/售后审核实现未逐行核对（状态 2、5 的写入路径）。
- oms_cart_item 建表列在读取范围截断处（`document/sql/mall.sql:301` 之后）未逐列核对。
- RabbitMQ 死信/延迟插件的具体声明（x-delayed-message 还是 TTL + DLX）只确认了 `setExpiration` 用法，队列绑定细节未读。
- 下单流程的整体事务边界（@Transactional 范围）未核对。

### 最小索引集与归档（生产化建议，全部为判断）

- `oms_order(order_sn)` 唯一、`(member_id, delete_status)`、`(status, create_time)`；`oms_order_item(order_id)`；`oms_order_return_apply(order_id)`、`(status, create_time)`；`oms_cart_item(member_id)`。
- 售后单与流水表按 `create_time` 按月归档；`oms_order_operate_history` 随订单冷热分离。
- 现状（76 表 4 索引）下的每一条上述查询都是全表扫，引用见第 5 节各条。
