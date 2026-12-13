# 秒杀：在洪峰里用原子计数筛出赢家，再异步完成交易

> 解决什么问题：极短窗口内对单一 SKU 原子扣减库存，要求不超卖（硬约束）、可接受少卖、限购、防重复下单、热点抗压、超时回补。
> 何时读：设计抢购、秒杀、限量发放；或回答「怎么防超卖」这类面试题。
> 状态：草稿（内容自后端工程技能迁入，待按方案库模板补全）

## 先判断规模

- **并发量**：几十并发的促销直接 DB 条件 UPDATE；真正的秒杀（瞬时万级以上请求）才需要 Redis 预扣加异步落库 [1][2]。
- **库存总量**：个位数的稀缺品和上万件的日常大促方案完全不同——前者重在公平与防刷，后者重在吞吐。
- **一致性**：不超卖是硬约束，少卖可接受，方向是宁可少卖不超卖 [2]；Redis 与 DB 之间是最终一致，靠对账收敛 [2]。
- **限购与幂等**：每人限购几件、重复点击怎么防，是先想清楚的业务规则；幂等机制本身见仓库幂等专题，本篇不展开。

## 方案对比

| 方案 | 一致性 | 性能 | 复杂度 | 适用场景 |
| --- | --- | --- | --- | --- |
| DB 条件 UPDATE（`WHERE stock >= n`，看影响行数） | 强 | 低（行锁串行） | 低 | 低并发、库存量小 [1] |
| DB 悲观锁（SELECT FOR UPDATE） | 强 | 最低 | 低 | 内部管理场景（判断） |
| Redis 原子预扣（DECR/Lua）+ MQ 异步落库 | 最终一致 | 高 | 中 | 秒杀主流方案 [2] |
| Redis 预扣 + 防重码幂等 + 任务引擎 + 差异对账 | 最终一致加对账兜底 | 高 | 高 | 大促核心链路 [2] |
| 分段库存（单 SKU 拆 N 个 key） | 段间最终一致 | 高 | 高 | 单 SKU 超热点（判断：热点治理通用做法） |

## 推荐方案与数据模型

### 两层分工：Redis 校验层 + DB 持久层

生产方案的核心是「两步分离」：Redis `hincrby` 原子预扣扛流量，扣完为负则反向加回并返回失败；过校验的请求异步落库，落库时**不再判库存数量**，靠防重表做幂等 [2]。Redis 与 DB 是校验层与持久层的分工，不是二选一 [2]。

### 表设计（通用示例，自拟）

参考 mall 的活动三表建模 [3] 与 miaosha 的乐观锁库存表 [4]，改写成通用示例：

```sql
CREATE TABLE seckill_sku (
  id             BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  activity_id    BIGINT UNSIGNED NOT NULL COMMENT '所属秒杀活动',
  product_id     BIGINT UNSIGNED NOT NULL COMMENT '商品 ID',
  seckill_price  BIGINT NOT NULL COMMENT '秒杀价，分为单位',
  stock_count    INT NOT NULL DEFAULT 0 COMMENT '剩余活动库存',
  sale_count     INT NOT NULL DEFAULT 0 COMMENT '已售数量，与剩余量分离',
  per_user_limit INT NOT NULL DEFAULT 1 COMMENT '每人限购件数，0 表示不限',
  version        INT NOT NULL DEFAULT 0 COMMENT '乐观锁版本号',
  status         TINYINT NOT NULL DEFAULT 0 COMMENT '上下线状态',
  UNIQUE KEY uk_activity_product (activity_id, product_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE seckill_order (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_no    VARCHAR(32) NOT NULL COMMENT '业务订单号，幂等键',
  sku_id      BIGINT UNSIGNED NOT NULL,
  user_id     BIGINT UNSIGNED NOT NULL,
  status      TINYINT NOT NULL DEFAULT 0 COMMENT '0 待付款 1 待发货 2 已发货 3 已完成 4 已关闭 5 无效',
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uk_order_no (order_no),
  UNIQUE KEY uk_sku_user (sku_id, user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

- `stock_count` 与 `sale_count` 分离加 `version` 乐观锁：范式来自 miaosha 的 `stock` 表（`count`/`sale`/`version` 三列）[4]。
- 活动库存与限购不挂在商品表上，挂在活动与商品的关系上：范式来自 mall 的 `sms_flash_promotion_product_relation`（`flash_promotion_count` 活动库存、`flash_promotion_limit` 每人限购），活动与场次分别在 `sms_flash_promotion` 与 `sms_flash_promotion_session` [3]。
- 秒杀订单不单独建体系：mall 用 `oms_order.order_type = 1` 标记秒杀订单，`status` 0~5 六态状态机；上面的 `seckill_order.status` 语义即取自它 [3]。
- `uk_sku_user` 实现一人一单的最小约束：同构自 miaosha 的 `stock_order`（`sid` + `user_id`）[4]。
- `per_user_limit` 只是数据；执行靠用户维度去重与风控，单靠列约束挡不住换号刷单（判断）。

## 关键流程

1. **前置校验**：活动时间、上下线状态、限购在网关与应用层先拦，别让无效请求打到计数器。
2. **Redis 预扣**：`hincrby` 扣减，结果为负则反向加回并返回失败；扣减命令附带 setnx 防重码，用 Pipeline 批量提交 [2]。
3. **异步落库**：预扣成功进 MQ，消费者创建订单并扣 DB 库存；落库不再判数量，幂等靠防重表 [2]。
4. **防重码方向**：扣减「先扣后写防重码」，回滚「先写防重码再扣」——两个方向合起来，极端情况下宁少卖不超卖 [2]。
5. **超时关单回补**：待支付订单超时关闭，回补 Redis 与 DB 库存。mall 的实现是消息组件（`CancelOrderSender`/`CancelOrderReceiver`）加定时任务 `OrderTimeOutCancelTask` 扫描超时单 [3]。
6. **对账**：持续比对 DB 与 Redis 计数，发现漂移以 DB 为准修复 Redis [2]。

## 常见坑

- **少卖**：Redis 扣了但订单没建成，必须回补；回补方向也要防重码保护，否则回补被重放会凭空加库存 [2]。
- **双库漂移**：Redis 与 DB 数字对不上只能靠对账加 DB 修复，不能把 Redis 当真源糊弄过去 [2]。
- **限购被绕过**：`flash_promotion_limit`/`per_user_limit` 只是数据，防刷靠用户维度幂等与风控 [3]。
- **热点 key**：单 SKU 单 key 打满单分片，用分段库存、本地缓存加请求合并 [2]（判断：具体手段属通用做法）。
- **练习项目别当生产方案**：miaosha 是 975 star 的练习项目，`stock` 表适合教学对照，生产链路要以对账兜底的完整方案为准 [4]。
- **教学项目没覆盖的部分**：mall 是教学项目，没有把 Redis 预扣加对账的完整生产链路做进去；它的价值在表建模与订单状态机 [3]。

- **把库存校验推迟到消费端**：没有预扣校验时，垃圾请求全进 MQ，洪峰只是被搬运而不是被拦截 [2]。
- **活动库存与商品库存混用**：活动配额（`flash_promotion_count`）扣完不代表商品总库存扣完，回补同理；两套数字分开记（判断，范式见 [3]）。
- **超时关单只留定时扫表**：mall 是消息组件加定时任务双保险；只留扫表时高峰期关单延迟，库存回补滞后（判断，组件见 [3]）。

- **压测只压下单接口不压回补链路**：关单回补与对账是洪峰后的第二波流量，同样要压测（判断）。
- **运营直接改 Redis 里的活动库存**：改数必须以 DB 为源再同步缓存，反着改必然漂移（判断，对账口径见 [2]）。
- **防重码永不过期**：复购场景被历史码挡死，防重码要有业务定义的有效窗口（判断）。
- **限购数值只在活动表而不在下单链路可达处**：链路读不到就等于不限购，配置缺失比限死更危险（判断，列设计见 [3]）。

### 什么时候不该这么做

判断：方案越靠表格下方链路越长，先确认真的需要。

- 日销品凑热闹上秒杀链路：DB 条件 UPDATE 加应用层限流就能扛，Redis 预扣加对账的复杂度没有回报 [1]。
- 先 SELECT 判库存再 UPDATE：查询与更新之间有窗口，并发下必超卖；条件 UPDATE 才是原子语义 [1]。
- 稀缺品用付款减库存：下单不付款就能占坑，黄牛囤货成本极低（判断，风险口径见三方案对比 [1]）。
- 把 Redis 当库存真源：Redis 只是校验层，真源永远是 DB，漂移靠对账收敛 [2]。
- 限购只存字段不做执行：`per_user_limit` 挡不住换号刷单，要配用户维度去重与风控（判断，见「推荐方案」）。
- 全链路同步扣库存再返回：洪峰下响应时间扛不住，扣减与成交之间必须异步解耦（判断，见「关键流程」）。

### Redis 键速查（对照用）

```text
seckill:stock:{sku_id}             # 剩余配额计数，hincrby 原子预扣，扣负回补 [2]
seckill:dedup:{sku_id}:{user_id}   # setnx 防重码，防重复下单，Pipeline 批量提交 [2]
```

## 面试追问

- 为什么「宁可少卖不超卖」？→ 超卖要违约赔付与客诉，少卖只是少赚，两个错误代价不对称（判断，方向出自 [2]）
- 防重码为什么用 setnx 不用 GET 加 SET？→ 原子性；批量场景走 Pipeline（见「关键流程」）[2]
- 对账发现 Redis 多扣了怎么办？→ 以 DB 为准修复 Redis，方向不能反（见「关键流程」）[2]
- 秒杀价与活动库存为什么挂 relation 表？→ mall 的活动-场次-商品三维关系建模，边界划分见「推荐方案」[3]
- 一人一单怎么兜底？→ DB 唯一约束兜底（本文 DDL 的 `uk_sku_user`），Redis 校验只是前置（判断）
- 库存分段后总量怎么看？→ 段间最终一致，聚合靠对账（判断，见「方案对比」）
- 超时关单为什么同时要消息和定时任务？→ 消息可能丢，定时任务兜底扫描（判断，mall 双组件即此意图 [3]）
- 条件 UPDATE 高并发下会不会拖垮 DB？→ 行锁串行是它的天花板，所以洪峰要在 Redis 层被拦掉（见「先判断规模」）[1][2]

- 为什么 `UPDATE ... WHERE stock >= n` 看影响行数就不会超卖？→ 行锁加条件更新的原子性：两个并发线程只有一个能把最后一份库存扣掉（见「方案对比」）[1]
- Redis 预扣成功、DB 落库失败怎么办？→ 回补加消息重试加对账兜底（见「关键流程」）[2]
- 先扣库存还是先写防重码？→ 扣减先扣、回滚先写防重码，两个方向合起来宁少卖不超卖（见「关键流程」）[2]
- 下单减库存、付款减库存、预扣库存分别防什么？→ 分别防恶意囤货、超卖、支付失败占库存，各有代价（见「先判断规模」）[1]
- 为什么秒杀订单不单独建表？→ 复用订单主表加 `order_type` 标记，履约链路不用重写（见「推荐方案」）[3]

- 条件 UPDATE 在什么隔离级别下都安全吗？→ 当前读加行锁，条件基于最新已提交值，见「方案对比」[1]
- Redis 扣减用 DECR 还是 hincrby？→ 京东方案用 hincrby 按字段扣减，语义见「关键流程」[2]
- 预扣成功但 MQ 消息丢了怎么办？→ 消息层至少一次投递，缺口靠对账补（判断）
- 落库时为什么不再判一次库存？→ Redis 已把并发挡掉，DB 再判数量反而引入二次不一致（判断，口径见 [2]）
- 秒杀链接被提前泄露怎么办？→ 活动未开始时服务端直接拒绝，URL 混淆只是缓解不是防线（判断）
- 防超卖和防少卖各监控什么？→ 负库存告警与「Redis-DB 差值」告警（判断，对账思想见 [2]）
- 库存分段后某一段先空怎么办？→ 段间再均衡或直接提示已抢完，段间一致是弱目标（判断）
- 大促结束后 Redis 数据怎么清？→ 活动结束设过期，配额与销量历史落库留档（判断）
- 秒杀单的支付超时和普通单一样吗？→ 更短，且回补必须同时覆盖 Redis 与 DB（判断，关单组件见 [3]）

- 定金预售和秒杀库存是什么关系？→ 预售锁购买资格，秒杀锁配额，两套模型别混用（判断）
- 一人拍多件怎么限？→ 预扣按件数扣，条件写成 `stock >= n`（判断，条件更新语义见 [1]）
- 防重码用什么值？→ 客户端 UUID 加服务端校验，或直接按订单号幂等（判断）
- 大促降级顺序怎么定？→ 先降异步落库为同步、再关限购、最后关活动，逐级收缩（判断）

## 来源

- [1] [doc]（工程文章）腾讯云开发者社区《浅析「扣减库存」的方案设计》。下单减/付款减/预扣三方案风险对比，数据库层三个防超卖解法。原文 URL 未随调研报告留档，本次未二次复核链接。
- [2] [doc]（工程文章）京东云开发者《电商库存系统的防超卖和高并发扣减方案》，博客园。「超卖校验加持久化」两步分离、防重码方向、分库分表消热点、对账修复。原文 URL 未随调研报告留档，本次未二次复核链接。
- [3] [oss] macrozheng/mall，Apache-2.0。表设计在 `document/sql/mall.sql`（秒杀三表约 1894~1999 行、`oms_order` 约 444 行起）；下单与关单代码在 `mall-portal/src/main/java/com/macro/mall/portal/service/impl/OmsPortalOrderServiceImpl.java`、`mall-portal/.../component/CancelOrderSender.java`、`mall-portal/.../component/CancelOrderReceiver.java`、`mall-portal/.../component/OrderTimeOutCancelTask.java`。https://github.com/macrozheng/mall
- [4] [oss] qqxx6661/miaosha，Apache-2.0，975 star 练习项目。`stock`/`stock_order` 表在根目录 `miaosha.sql`；扣减实现在 `miaosha-service/src/main/java/cn/monitor4all/miaoshaservice/service/StockServiceImpl.java`。https://github.com/qqxx6661/miaosha

## 延伸阅读

- 专栏《如何设计一个秒杀系统》
- 专栏《手把手带你搭建秒杀系统》
