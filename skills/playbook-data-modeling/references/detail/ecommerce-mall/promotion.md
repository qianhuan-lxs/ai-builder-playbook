# mall 营销子域深读（sms，13 张表）

> 基线：macrozheng/mall 快照（commit `dcaa93b`，经 GitHub tarball 获取）[1]；所有 `路径:行号` 相对快照根目录，行号以快照实际文件为准。Apache-2.0（快照根目录 `LICENSE:1-4`）。

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/promotion.md](schema/promotion.md)。

## 1. 子域要解决的业务问题

营销子域回答三件事：**券怎么发和核**（模板预算 → 用户实例 → 核销回链订单）；**限时抢购怎么排期**（哪几天、每天哪几场、每场哪些商品什么价限量多少）；**首页怎么运营**（轮播、推荐位）。mall 的结构：优惠券四表、限时购四表、首页运营位五表，全部「配置 + 关系 + 冗余名称」三件套。

## 2. 实体与关系

```mermaid
erDiagram
    sms_coupon ||--o{ sms_coupon_history : "领取/核销"
    sms_coupon ||--o{ sms_coupon_product_relation : "指定商品"
    sms_coupon ||--o{ sms_coupon_product_category_relation : "指定分类"
    sms_coupon_history }o--|| ums_member : "member_id"
    sms_coupon_history }o--o| oms_order : "核销回链"
    sms_flash_promotion ||--o{ sms_flash_promotion_product_relation : "活动"
    sms_flash_promotion_session ||--o{ sms_flash_promotion_product_relation : "场次"
    sms_flash_promotion_product_relation }o--|| pms_product : "product_id"
    sms_flash_promotion ||--o{ sms_flash_promotion_log : "开播提醒"
    sms_home_advertise ||--|| sms_home_advertise : "独立运营位"
    sms_home_brand }o--|| pms_brand : "brand_id"
    sms_home_new_product }o--|| pms_product : "product_id"
    sms_home_recommend_product }o--|| pms_product : "product_id"
    sms_home_recommend_subject }o--|| cms_subject : "subject_id"
```

## 3. 每张表的非显然列、约束与索引

### sms_coupon（券模板，`document/sql/mall.sql:1779-1799`）

- `type`「0->全场赠券；1->会员赠券；2->购物赠券；3->注册赠券」：发放渠道枚举。
- `platform`「0->全部；1->移动；2->PC」：使用平台限制。
- `count`（剩余数量）与 `publish_count`（发行数量）、`receive_count`（已领取）、`use_count`（已使用）：四个预算/漏斗计数列集中在模板行（`document/sql/mall.sql:1784,1792-1794`）。「还能不能领」= receive_count < publish_count，读一行判断。
- `amount`（面额）+ `min_point`（使用门槛，0 无门槛）：满减券模型。
- `per_limit`（每人限领张数）、`enable_time`（可领取开始时间，与 start/end 使用窗分开）、`member_level`（可领的最低会员类型，注释「0->无限时」）。
- `use_type`「0->全场通用；1->指定分类；2->指定商品」：驱动适用范围拆到两张 relation 表。
- `code` varchar(64) 优惠码：兑换码领券入口。

### sms_coupon_history（券实例 = 用户持券 + 核销流水，`document/sql/mall.sql:1814-1829`）

- `coupon_id` + `member_id`：模板到个人的实例化。
- `coupon_code` varchar(64)：每张券实例的码（演示数据如 `7806895974110001`，`document/sql/mall.sql:1834`）。
- `get_type`「0->后台赠送；1->主动获取」。
- `use_status`「0->未使用；1->已使用；2->已过期」+ `use_time`：三态生命周期。
- `order_id` + 冗余 `order_sn`：核销回链订单——这张表同时是持券列表和核销台账。
- 冗余 `member_nickname`。

约束与索引：`idx_member_id`、`idx_coupon_id`（`document/sql/mall.sql:1827-1828`）——**全库 4 个二级索引里的 2 个都在这张表**，对应「我的优惠券」与「券的领取明细」两条主查询。`(coupon_id, member_id)` 无唯一约束，重复领券靠应用层判断（判断）。

### 两张适用范围 relation

- `sms_coupon_product_category_relation`（`document/sql/mall.sql:1855-1862`）：coupon_id + product_category_id + 冗余 product_category_name + `parent_category_name`（父分类名也冗余，展示「手机数码-手机通讯」完整路径免 join）。
- `sms_coupon_product_relation`（`document/sql/mall.sql:1873-1879`）：coupon_id + product_id + 冗余 product_name/product_sn。

### 限时购四表

- `sms_flash_promotion`（活动，`document/sql/mall.sql:1894-1902`）：`start_date`/`end_date` date 类型日期区间 + `status` 上下线。活动层回答「哪几天」。
- `sms_flash_promotion_session`（场次，`document/sql/mall.sql:1999-2007`）：`start_time`/`end_time` 是 **time 类型**（每日时刻，如 08:00:00-10:00:00，演示数据 `document/sql/mall.sql:2012`）——场次是每天循环的时间窗，与活动的日期区间正交。
- `sms_flash_promotion_product_relation`（`document/sql/mall.sql:1932-1942`）：同时携带 `flash_promotion_id` 与 `flash_promotion_session_id`，把商品挂到「活动 x 场次」组合上；`flash_promotion_price`（秒杀价）、`flash_promotion_count`（场次限量）、`flash_promotion_limit`（每人限购）、`sort`。同一商品可进多个场次不同价（演示数据 `document/sql/mall.sql:1947-1951`）。
- `sms_flash_promotion_log`（`document/sql/mall.sql:1913-1922`）：会员订阅开播提醒，subscribe_time/send_time；冗余 member_phone/product_name。

### 首页运营位五表

- `sms_home_advertise`（`document/sql/mall.sql:2024-2032`）：轮播图，`name`、`type` 区分「0->PC首页轮播；1->app首页轮播」、`pic`、`start_time`/`end_time` 投放窗、`status` 上下线、`click_count` 点击计数（2032 行之后的列未逐列核对，见「未核实」）。
- `sms_home_brand`（`document/sql/mall.sql:2059-2066`）：brand_id + 冗余 brand_name + `recommend_status` + `sort`。
- `sms_home_new_product`（`document/sql/mall.sql:2085-2092`）：product_id + 冗余 product_name + 同构两列，表注释「新鲜好物表」。
- `sms_home_recommend_product`（`document/sql/mall.sql:2111-2118`）：同构，表注释「人气推荐商品表」。
- `sms_home_recommend_subject`（`document/sql/mall.sql:2133-2140`）：subject_id + 冗余 subject_name，指向 cms_subject。
- 共性：四个推荐位结构完全同构（目标 id + 名称冗余 + recommend_status + sort），是「运营配置位」的模板化设计；没有个性化字段，推荐=人工排序。

### 限时购的三层在演示数据里的样子（已核对，`document/sql/mall.sql` INSERT）

- 活动「双11特卖活动」：2022-11-09 至 2023-12-31、上线中（`:1907`）——活动层只有日期与开关。
- 场次是纯时刻：8:00-10:00、每天循环（`:2012` 起，`start_time`/`end_time` 为 time 类型）。
- 同一商品跨场次不同价：华为 P20（product 26）在场次 1 秒杀价 3000、限量 10，在场次 2 秒杀价 2999、限量 100（`:1947,1951`）；也有「占位未定价」的关系行（价格与限量全 NULL，`:1952` 起）——先占坑后填价的运营流程留痕（判断）。
- 关系行的双外键（活动 id + 场次 id，`:1934-1935`）让「同活动不同场次」与「跨活动同场次」都能表达，这是两层时间正交的结构保障。

### 演示数据里的券规则（已核对，`document/sql/mall.sql` INSERT）

- 「全品类通用券」：面额 10 元、门槛 100 元、每人限领 10 张、有效期一年（`:1804`）。
- 「手机分类专用券」：面额 100、门槛 1000、限领 5 张、use_type=1（指定分类，relation 指向「手机通讯」，`:1805,1867`）。
- 「苹果手机专用券」：面额 600、门槛 4000、限领 1 张、use_type=2（指定商品，`:1806`）。
- 核销流水的完整生命周期演示：`:1834-1836` 是同一会员的三张已用券（use_status=1 + use_time），`:1837,1840-1842` 是未使用券（use_status=0），同一会员同一张券模板可有多条实例（`:1841-1842` 同领两张「手机分类专用券」）——直观印证「无 (coupon_id, member_id) 唯一约束、限领靠 per_limit 应用层判断」。

## 4. 状态机与不变量

券实例的三态生命周期：

```mermaid
stateDiagram-v2
    [*] --> 未使用0 : 领取（写 history 行 + receive_count+1）
    未使用0 --> 已使用1 : 核销（use_time + order_id + use_count+1）
    未使用0 --> 已过期2 : 超过 end_time（维护方未见代码）
    已使用1 --> [*]
    已过期2 --> [*]
```

- **券实例生命周期**：未使用 → 已使用（核销时写 use_status=1 + use_time + order_id）或 已过期（2）。过期态由谁写入：库内无定时任务证据；从 `getAvailableCouponList` 按 `start_time/end_time` 过滤可推（判断）过期主要靠查询时刻动态判断，use_status=2 可能是后台手工或批处理维护——mall 未读到该批处理代码（见「未核实」）。
- **核销与订单的一致性**：`oms_order.coupon_id` + `coupon_amount` 与 history 行的 order_id 构成双向引用；核销在支付成功路径里更新（mall-portal 支付成功处理，具体行未核对，见「未核实」）。
- **限时购上下线**：活动 status 由后台切换；「当前处于哪个场次」由 time 窗口实时计算（判断：前台按 NOW() 的 time 落在哪个 session 区间判断）。
- 预算不变量 `receive_count <= publish_count`、`use_count <= receive_count` 无库内约束，靠领券/核销路径的应用层更新。

## 5. 典型查询与支撑索引

- **商品可用券三路 UNION**：全场券直接查 + 指定分类券经 relation join + 指定商品券经 relation join，三段 UNION 后按 `use_type` 与 `start_time/end_time` 过滤（`mall-portal/src/main/resources/dao/PortalProductDao.xml:75-101`）。这是 use_type 拆三张表的直接代价：一次「找可用券」要打三个查询分支。第一段 `WHERE use_type = 0 AND start_time < NOW() AND end_time > NOW()`（`:79-81`）无任何索引可用；后两段驱动表是 relation（按 product_category_id/product_id 过滤），relation 侧也无索引——判断：券表小时可接受，券量大要把「商品 → 可用券集合」物化（下单时算好存购物车/订单快照，mall 的订单行 coupon_amount 就是这种快照思想的产物）。
- **我的优惠券**：按 member_id 查 history（走 idx_member_id，`document/sql/mall.sql:1827`）。
- **券领取明细/核销报表**：按 coupon_id 查 history（走 idx_coupon_id，`document/sql/mall.sql:1828`）。
- **限时购商品列表**：按活动 id + 场次 id 查 relation 再取商品——relation 无索引（判断：场次商品数百行级，全扫可接受）。
- **首页运营位**：五张 home 表全是小配置表，主键全扫可接受；前台首页一次读五张表拼装楼层，运营改配置即时生效（判断：无版本化/定时发布能力，改错立即影响线上）。

## 6. 取舍与坑

1. **该学的**：模板/实例分离 + 模板上集中预算计数；实例表兼作核销台账；适用范围按 use_type 拆关系表并冗余名称；限时购「活动 x 场次 x 商品」三层正交，促销参数挂在组合关系上。
2. **不该照搬的**：`(coupon_id, member_id)` 无唯一约束；use_status 的过期态没有权威维护者；三路 UNION 找券在券量大时可以改成「券id → 适用范围物化」；relation 表冗余名称列的同步无机制。
3. **规模边界**：秒杀库存复用 SKU 的 stock/lock_stock（订单 order_type=1 标记秒杀单，`document/sql/mall.sql:461`），促销表只管价格与限量——真正的秒杀要另加 Redis 预扣与异步落库，schema 层面没有为「秒杀库存」单独建模（判断）。
4. **券与订单的双向引用要成对维护**：核销时 history 行写 order_id，同时 `oms_order.coupon_id`/`coupon_amount` 记录用了哪张券、抵了多少（`document/sql/mall.sql:447,456`）——退款撤销券时两边都要回滚，mall 未读到撤销逻辑（见「未核实」），照搬者要自己补「券随退款回滚」的对称操作。
5. **预算计数的更新点**：领取应 `receive_count+1` + 插 history；核销应 `use_count+1` + 更新 history 行。mall 的领券/核销 service 未逐行核对（见「未核实」），但计数列与实例表并存的结构决定了更新点只有这两处；并发领取时 receive_count 的「先查后加」同样有超发竞态（判断，与库存同类问题）。
6. **场次时刻用 time 类型的边界**：跨零点的场次（如 22:00-02:00）无法用一个 time 区间表达， mall 的场次模型隐含「场次不跨天」假设（判断，从 `sms_flash_promotion_session.start_time/end_time` 为 time 类型推出，`document/sql/mall.sql:2002-2003`）。

## 来源

1. [oss] macrozheng/mall 快照（commit 由任务给定），Apache License 2.0（快照根目录 `LICENSE:1-4`）。快照经 GitHub tarball 获取。行号对应快照实际文件内容。

## 未核实

- 券过期（use_status=2）的写入方（定时任务/手工）未在快照中读到。
- 核销 history 的确切代码位置（mall-portal 支付成功处理）未逐行核对。
- sms_flash_promotion_log 的触发方（订阅提醒的调度）未核对。
- 首页推荐位是否有后台拖拽排序实现未核对（schema 层只有 sort 列）。

### 最小索引集（生产化建议，全部为判断）

- `sms_coupon_history(coupon_id, member_id)` 唯一（防重复领券，现有 idx 是两个单列）；`use_status + end_time` 支撑过期批处理。
- `sms_coupon_product_relation(product_id)`、`sms_coupon_product_category_relation(product_category_id)` 支撑三路 UNION 的后两路驱动。
- `sms_flash_promotion_product_relation(flash_promotion_session_id)`；`sms_coupon(start_time, end_time)` 支撑投放窗过滤。

### 首页运营位五表速览（均已核对建表，`document/sql/mall.sql`）

| 表 | 挂什么 | 冗余名称列 | 行号 |
| --- | --- | --- | --- |
| sms_home_advertise | 轮播图（PC/app 两位） | 无（自带 name） | `:2024-2032` |
| sms_home_brand | 品牌 | brand_name | `:2059-2066` |
| sms_home_new_product | 新品 | product_name | `:2085-2092` |
| sms_home_recommend_product | 人气商品 | product_name | `:2111-2118` |
| sms_home_recommend_subject | 专题 | subject_name | `:2133-2140` |

四个推荐位同构到可以直接抽象成一张「推荐位类型 + 目标 id」的表——mall 没合并，判断是让每个楼层的运营互不干扰、表小查询直。照搬时若楼层继续增多，先合并再按 type 分。
- 券模板的 `code` 优惠码列与 history 的 `coupon_code` 实例码并存（`document/sql/mall.sql:1796,1818`），两种领取方式（码兑换 vs 直接领）在 schema 上都有落点；码的唯一性约束未见（判断）。
