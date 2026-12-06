# Ghost 子域深读：订阅与计费（23 张表）

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/billing-subscription.md](schema/billing-subscription.md)。

覆盖表：products、offers、benefits、products_benefits、tier_requirements、tier_requirement_tiers、subscriptions、members_products、posts_products、members_stripe_customers、members_stripe_customers_subscriptions、members_current_subscription、stripe_products、stripe_prices、stripe_checkout_config、offer_redemptions、pending_checkouts、gifts、gift_deliveries、gift_links、post_gift_links、machine_payment_events、donation_payment_events。全文路径相对快照根目录；`schema.ts` 指 `ghost/core/server/data/schema/schema.ts`。基线：TryGhost/Ghost @ 9502144（快照经 GitHub tarball 获取）。

## 1. 子域要解决的业务问题

订阅出版平台的付费要处理三组错位：**时间错位**——Stripe webhook 异步、乱序、可重放到达，本地订单状态不能假设时序；**语义错位**——Stripe 知道价格与周期，不知道「这个会员在产品语义上是免费/付费/补偿/礼品」；**形态错位**——同一套套餐要支撑信用卡订阅、补偿（comped）、礼品赠送、一次性打赏与协议支付。Ghost 的答案是「本地意图表 + 网关镜像表 + 派生查找表 + 事件账本」四层。

## 2. 实体与关系

```mermaid
erDiagram
    products ||--o{ subscriptions : "tier"
    offers ||--o{ subscriptions : "可选优惠"
    members ||--o{ subscriptions : ""
    members_stripe_customers ||--o{ members_stripe_customers_subscriptions : "customer_id"
    subscriptions ||--o{ members_stripe_customers_subscriptions : "ghost_subscription_id"
    members_stripe_customers_subscriptions ||--o| members_current_subscription : "当前订阅"
    members ||--o| members_current_subscription : ""
    stripe_products ||--o{ stripe_prices : ""
    products ||--o{ stripe_products : "弱关联"
    offers ||--o{ offer_redemptions : ""
    products ||--o{ tier_requirement_tiers : ""
    tier_requirements ||--o{ tier_requirement_tiers : ""
    posts ||--o{ posts_products : "付费门禁"
    gifts ||--o| gift_deliveries : "投递 1:1"
    posts ||--o{ gift_links : "礼品链历史"
    gift_links ||--o| post_gift_links : "活跃指针"
```

注意 members_stripe_customers_subscriptions 用 `customer_id`（业务键）而不是镜像表主键做外键（`schema.ts:1672-1679`）——webhook 里只有 Stripe 侧 ID，按业务键直达省一次映射查询。

## 3. 每张表的非显然列、约束与索引

### products（`schema.ts:983-1016`）与 benefits（`schema.ts:1058-1083`）

- `monthly_price`/`yearly_price` unsigned 整型（最小面额分），`currency` 单列——单货币假设；废弃的 `monthly_price_id`/`yearly_price_id` 指向 Stripe price，注释标注「To be removed in future」。
- `active` 布尔两处注释自省「@deprecated: 不该用布尔，应该用 status 枚举」（`schema.ts:987`、`schema.ts:1019`）——团队把设计悔棋直接写在 schema 里。
- 免费套餐是真实行（`type` 枚举 paid/free，`schema.ts:999-1007`），免费会员的订阅也统一落 subscriptions。
- benefits 是权益文案表（slug 唯一），products_benefits 关系表带 `(product_id,benefit_id)` 唯一与 sort_order。

### offers + offer_redemptions（`schema.ts:1017-1057`、`schema.ts:1784-1808`）

- 折扣三维枚举化：`discount_type`（percent/amount/trial）、`duration`（trial/once/repeating/forever）+ `duration_in_months`、`interval`（month/year）。
- `stripe_coupon_id` 唯一：本地优惠与 Stripe 优惠券一一对应，webhook 回查直达。
- `redemption_type` 枚举 signup/retention（`schema.ts:1048-1054`）：拉新优惠与挽留优惠在建模上就是两类。
- 核销明细 offer_redemptions 三外键（offer/member/stripe 订阅镜像）级联删；offer 行不存核销计数。

### tier_requirements + tier_requirement_tiers（`schema.ts:1084-1122`）

- `requirement` 业务名主键（如 shipping）；`tier_scope` 枚举 all_paid/selected_paid——「全部付费套餐」或「指定套餐」用枚举表达，而不是空列表含义重载。
- 行注释（`schema.ts:1084-1090`、`schema.ts:1103-1105`）把边界语义写透：「删除最后一个套餐时需求收敛为空，而不是悄悄扩大到全部付费套餐」；`countries` 是 JSON 列表存 ISO 国家码。
- 指定关系单独成表、双外键级联：删套餐自动出列表，需求不阻塞套餐删除。

### 套餐族的查询速查

| 查询 | 支撑 | 出处 |
| --- | --- | --- |
| 门户页展示全部套餐及权益 | products 全表小 → products_benefits 按 product_id 外键取权益 | `schema.ts:983-1083` |
| 判断某套餐是否要求收货地址、限哪些国家 | tier_requirements 主键点查 + tier_requirement_tiers 按 product_id | `schema.ts:1091-1122` |
| 结账页构造 Stripe Checkout 参数 | products 行内价格 + stripe_prices 镜像校验 | `schema.ts:1900-1940` |
| Checkout 中断恢复 | pending_checkouts 按 expires_at 索引清理 + payload 回读 | `schema.ts:3123-3128` |
| 礼品兑换页按 token 取礼 | gifts.token 唯一 | `schema.ts:2918` |

### subscriptions（`schema.ts:1605-1669`）

- `type`（free/comped/paid）与 `cadence`/`currency`/`amount` 的可空组合：注释明确「这些列在 type !== 'paid' 时为 NULL」——可空性表达形态差异，不拆表。
- `payment_provider`/`payment_subscription_url`/`payment_user_url`：指回网关的管理入口，运营可直接跳转 Stripe 后台。
- 机器支付与打赏不进 subscriptions：machine_payment_events（协议支付，`(protocol,reference)` 唯一，`schema.ts:1838-1855`）与 donation_payment_events（打赏，email 必填、member 可空置空、完整归因列族，`schema.ts:1856-1899`）是独立流水表——订阅 recurring 与一次性支付是两种业务，硬塞一张表会让「取消订阅」误伤打赏记录。

### members_stripe_customers + 镜像 + 查找表（`schema.ts:1589-1604`、`schema.ts:1670-1743`）

- 映射表按 `customer_id` 业务键被镜像表引用（外键指向 members_stripe_customers.customer_id 而非 id 主键）。
- 镜像表 `subscription_id` 唯一；`mrr` unsigned 默认 0（反范式指标）；`plan_*` 五列已废弃（注释：stripe_price_id 现在链接 stripe_prices 表）；`plan_currency` 191 长度的历史 bug 自注引用 PR 编号（`schema.ts:1722-1724`）。
- members_current_subscription 仅两列：`member_id`（主键、级联）+ `subscription_id`（唯一、级联）。每会员至多一行；复杂选行规则物化在 SQL 视图 members_resolved_subscription（`ghost/core/server/data/schema/views.ts:13-58`）。

### stripe_products / stripe_prices / stripe_checkout_config（`schema.ts:1900-1952`）

- 纯镜像：stripe_product_id/stripe_price_id 各自唯一；stripe_prices.`type` 枚举 recurring/one_time/donation——捐赠和一次性付款也是价格类型。
- stripe_checkout_config 是单行表：`slug` 唯一定位唯一一行，`design` TEXT 存 JSON（`schema.ts:1941-1945` 注释：首存插入、后续更新）。

### pending_checkouts（`schema.ts:3121-3128`）

Stripe Checkout 开始前的请求参数 JSON 暂存（`payload` TEXT + `expires_at` 带索引）：webhook 按 Checkout session metadata 里的 id 回读。判断：这是「跨系统回调的上下文暂存区」——不塞 session、不塞缓存，落库带过期时间。过期索引服务清理扫描，暂存行无需长期保留（注释：webhook 读回后即消费）。

### stripe_checkout_config（`schema.ts:1941-1952`）

单行表的又一个样本：`slug` 唯一定位全站唯一配置行，`design` TEXT 存 JSON。「首存插入、后续更新」的语义靠 slug 唯一实现，不需要 id 即可定位。判断：全站级单例配置用「带唯一 slug 的小表」比 settings 表的键值行更直观——类型化的列、明确的单行语义。

### gifts + gift_deliveries + gift_links + post_gift_links（`schema.ts:247-280`、`schema.ts:2916-3034`）

- gifts 的状态机最完整：`status` 六态 payment_pending/purchased/redeemed/consumed/expired/refunded，且每个状态有对应时间戳列（purchased_at/redeemed_at/consumed_at/expired_at/refunded_at，`schema.ts:2969-2982`）；买家与领取人是两个可空的 member 外键（置空删）；`stripe_checkout_session_id`/`stripe_payment_intent_id` 双唯一；`consumes_at`/`expires_at` 驱动生命周期；三组 `(status,*)` 复合索引（`schema.ts:2983-2987`）服务「按状态 + 时间扫到期礼品」的 worker。
- gift_deliveries 与 gifts 1:1（gift_id 唯一）但独立成表：发送状态（pending/sending/sent/failed/cancelled）与投递结果（outcome 枚举 unknown/delivered/temporary_failed/permanent_failed + outcome_at/outcome_error）分离——「发出去」和「送达」是两件事。
- gift_links/post_gift_links：「历史与活跃指针分表」。gift_links 保留所有生成过的 token；post_gift_links 只存活跃链，`post_id` 唯一约束在数据库层保证「一帖至多一条活链」（`schema.ts:261-269` 行注释直接写明）。

### machine_payment_events + donation_payment_events（`schema.ts:1838-1899`）

- machine_payment_events：协议支付流水，`(protocol,reference)` 复合唯一 + `stripe_payment_intent_id` 唯一双保险；与会员解耦（无 member_id），金额/协议/方法自持。
- donation_payment_events：打赏流水，`email` 必填（无会员也能留痕）、`member_id` 可空置空；完整归因列族（attribution_*、referrer_*、utm_* 五列）+ `donation_message`（Stripe Checkout 自定义字段）。

## 4. 状态机与不变量

- subscriptions.status（active/expired/canceled）与 Stripe 镜像 status 的同步由 webhook 处理器驱动；处理代码未读，流转规则「未读到」。
- gifts.status 六态流转 + 每态时间戳：`consumes_at`/`expires_at` 到期由 worker 扫描推进（索引 `(status,consumes_at)`、`(status,expires_at)` 暗示扫描路径，`schema.ts:2983-2987`）；worker 代码未读。
- 不变量「每会员至多一行当前订阅」：members_current_subscription.member_id 主键。
- 不变量「一个 Stripe 订阅只映射一个本地镜像行」：subscription_id 唯一。
- 不变量「一个优惠核销对应一次订阅使用」：offer_redemptions 三外键，无唯一约束——同一订阅重复核销由应用层防（未读代码，进未核实）。
- 不变量「一帖至多一条活礼品链」：post_gift_links.post_id 唯一（`schema.ts:268`）。

## 5. 典型查询与支撑索引

| 查询 | 索引 | 出处 |
| --- | --- | --- |
| 会员管理页展示当前订阅 | members_current_subscription 主键 member_id 点查 | `schema.ts:1726-1743` |
| webhook 按 Stripe 订阅 ID 找本地镜像 | mscs.subscription_id 唯一 | `schema.ts:1688` |
| webhook 按 Stripe 客户 ID 找会员 | members_stripe_customers.customer_id（被外键引用，必有索引） | `schema.ts:1672-1679` |
| 这个会员的历史订阅 | subscriptions.member_id 外键（级联） | `schema.ts:1623-1630` |
| 这个价格档有哪些订阅 | mscs.stripe_price_id 单列索引 | `schema.ts:1689-1696` |
| 优惠核销历史 | offer_redemptions.offer_id 外键 | `schema.ts:1784-1808` |
| worker 扫到期礼品 | gifts(status,consumes_at)、(status,expires_at)、(status,checkout_started_at) | `schema.ts:2983-2987` |
| 投递结果回查 | gift_deliveries.email_provider_message_id 前缀索引（长度 31） | `schema.ts:3032` |
| 会员产品授权到期扫描 | members_products.expiry_at 单列索引 | `schema.ts:1141` |
| 兑换码入口校验 | offers.code / stripe_coupon_id 唯一 | `schema.ts:1021-1024` |
| 帖子付费门禁判定：会员是否持可读套餐 | posts_products(post_id)+members_products(member_id) 关系表 | `schema.ts:1143-1160, 1123-1142` |
| Stripe 价格档案同步 | stripe_prices.stripe_product_id 外键关联 | `schema.ts:1913-1940` |

### 一次 webhook 的查询链（判断，依据 schema 推断）

Stripe 回调携带 customer_id 与 subscription_id → 按 customer_id 命中 members_stripe_customers → 按 subscription_id 唯一键命中镜像行（找到则更新，找不到则插入）→ 更新 members_current_subscription 指向 → 视图 members_resolved_subscription 的规则决定「当前」语义 → 变化落 members_status_events / members_paid_subscription_events（mrr_delta）。本地 subscriptions 行由应用按镜像行同步语义。实现代码未读，链路为 schema 推断。

## 6. 取舍与坑

- **双账本的代价是「第三张查找表」**：意图表与镜像表分离后，「当前订阅」需要窗口函数规则（视图）+ 物化行（查找表）两层收敛。只做一张订阅表（把 Stripe 字段塞进 subscriptions）短期省事，webhook 乱序时会写出既非本地意图也非网关现实的脏行。
- **按业务键做外键（customer_id 而非镜像表 id）**：webhook 处理直达、少一次 join；代价是业务键必须不可变。Ghost 的 Stripe customer_id 满足这一点。
- **状态机时间戳列化（gifts）**：六个状态各配一个时间戳列，比「一张 events 表」查询直观（直接 SELECT 行就知道各阶段时刻），代价是加状态要加列。状态多且需要审计轨迹时，事件表更好；状态少且只关心「何时到达」时，列化更好。
- **UNIQUE NULL 放行技巧**：app_installations.current_app_id（唯一可空）与 post_gift_links 的 to_hash 都是「活跃行唯一、历史行共享 NULL」的 MySQL 手法；PostgreSQL 应改用部分唯一索引。
- **废弃列不急于删**：镜像表的 plan_* 五列保留 + 注释标注，避免一次高风险 DDL。照搬要点：deprecated 标记必须写进 schema 注释与代码，否则三年后没人敢删。
- **单货币假设**：currency 是行级单列，多货币会打破 monthly_price/yearly_price 的行内定价。多货币需求出现前，应把价格建模为独立的 price 行（Ghost 自己的 stripe_prices 镜像已经是这个形态）。
- **comped（补偿订阅）的建模位置**：comped 会员不产生 Stripe 对象，走 members_products 直连表（expiry_at 控制期限，`schema.ts:1123-1142`）而非 subscriptions 行——「运营赠送」与「支付订阅」是两条授权通道，混在一张表会让「取消 Stripe 订阅」误伤赠送授权。判断：把授权来源显式分开是这组表里最容易被忽视的决策。
- **posts_products 门禁是多对多而非布尔**：一篇帖子可以「任一高阶套餐可读」，关系表表达集合语义；如果做成 tier_id 单列就锁死了单套餐门禁。

## 来源

- [oss] TryGhost/Ghost @ 9502144，MIT 许可证。快照经 GitHub tarball 获取；本文 `schema.ts` 指 `ghost/core/server/data/schema/schema.ts`，行号以实际读到的文件内容为准。

## 未核实

- Stripe webhook 处理器（members/ssr 服务）与订阅状态同步代码未读；状态流转规则「未读到」。
- views.ts 的完整 `ROW_NUMBER()` SQL 只读了注释与开头。
- members_current_subscription 的写入时机（哪个服务维护）未读。
- offer_redemptions 的重复核销防护未读应用层代码。
- tier_requirements.countries 的 JSON 结构细节未读服务层解释代码。
- gifts 的 worker 扫描与状态推进实现未读（仅从索引推断扫描路径）。
