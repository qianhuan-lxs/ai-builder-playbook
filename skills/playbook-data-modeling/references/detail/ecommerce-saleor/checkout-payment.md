# Saleor 深读：结账与支付子域（checkout + payment）

> 基线：saleor/saleor @ `f2f4d44`（BSD-3-Clause，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

> 本篇涉及的 2 个子域，每张表的全部字段分别见 [schema/checkout.md](schema/checkout.md)、[schema/payment.md](schema/payment.md)。

> 解决的问题：游客也要能购物（会话怎么标识）、结账是并发热点（两个标签页同时结算怎么办）、支付要幂等（PSP 回调重放不能多扣钱）、支付金额与状态要可审计。本文所有 `路径:行号` 出自快照 [1]。Saleor 用「token 主键 + 行锁 + 幂等键唯一约束」回答。

## 1. 实体与关系

```mermaid
erDiagram
    Checkout ||--o{ CheckoutLine : "lines"
    Checkout ||--|| CheckoutMetadata : "metadata_storage"
    Checkout ||--o{ CheckoutDelivery : ""
    Checkout ||--o{ CheckoutDiscount : ""
    CheckoutLine ||--o{ CheckoutLineDiscount : ""
    Checkout ||--o{ Payment : "payments"
    Checkout ||--o{ TransactionItem : "payment_transactions"
    TransactionItem ||--o{ Transaction : ""
    TransactionItem ||--o{ TransactionEvent : "events"
    Order }o--|| Checkout : "checkout_token 软引用"
```

## 2. 逐表解读

### Checkout（saleor/checkout/models.py:110-430）

- 结构：`token UUIDField primary_key`（:133）——会话标识即主键，游客无需账号；`last_change auto_now db_index`（:114）+ ordering `("-last_change", "pk")`（:321）便于按活跃度扫描清理；`email + user FK`（可匿名可登录）；`currency`；`search_vector + search_index_dirty db_default=True`（:317-318）。
- 并发三件套：
  - `safe_update()`：先 `select_for_update()` 锁行再保存（:343-366，显式 `allow_writer()` 包裹，:352-354）。
  - 完成锁：`completing_started_at` + `CHECKOUT_COMPLETION_LOCK_TIME` 时间窗软锁（`is_checkout_locked`，:379-386）——防止两个请求同时 complete。
  - 券防重列：`is_voucher_usage_increased`（:300-303，注释明说是防两个线程重复累加限用券）。
- 索引（:328-338）：B-tree `last_automatic_completion_attempt`（自动作废尝试的扫描）、`created_at`（idx_checkout_created_at）、GIN search_vector。
- 主要查询：按 token 点查（主键）、按用户+渠道列出结账、自动作废任务按时间列扫描。

### CheckoutLine（:434-531）

- 结构：UUID 主键 + `old_id` 唯一列（:442，Cart→Checkout 迁移期新旧 ID 兼容）；`checkout` CASCADE；`variant` FK；非显然列 `data JSONField`（同变体可因定制数据开多行，docstring :436-438）、`price_override + price_override_reason`（人工改价带理由，:452-458）、价格快照组 `undiscounted / prior / total` 的 net+gross DECIMAL 对 + `tax_rate`（:463-501）。
- 设计意图：结账行持续快照价格与税率，转订单时零计算搬运；`__eq__` 按 (variant, quantity) 比较（:511-515）暗示行是「集合成员」语义。

### CheckoutMetadata（:534-538）

- OneToOne 旁路表：注释明说「元数据拆表是为了 complete_checkout 的 select_for_update 锁 Checkout 行期间，元数据写不被同一把锁拖住」。判断：这是「锁最小化」的表级设计——把低价值大字段移出锁竞争行。

### CheckoutDelivery / CheckoutDiscount / CheckoutLineDiscount（:38-107）

- CheckoutDelivery：结账选择的配送方式快照（method_name 等列复制），约束 `unique_for_checkout`（:103）保证一单一配送选择。
- 两个折扣表是订单侧 OrderDiscount/OrderLineDiscount 的结账版（快照结构同构），转订单时复制。

### Payment（saleor/payment/models.py:291-470，旧体系）

- 结构：`gateway`、`charge_status` 枚举（:311-313）、`is_active`、`total / captured_amount` DECIMAL（:315-324）、`checkout` SET_NULL + `order` PROTECT（:329-337）、账单地址列组平铺（:344-354）、卡元数据 `cc_first_digits/cc_last_digits/cc_brand/exp`（:356-364，只存首尾数字不存 PAN）、`customer_ip_address`、`psp_reference` db_index（:371-373）。
- 索引：`GinIndex(fields=["order_id", "is_active", "charge_status"])`（:386，注释「Orders filtering by status index」）。
- 设计意图：docstring（:292-304）点明「支付细节在网关侧，本地只存可复用 token」——本地不落卡号。

### TransactionItem / Transaction / TransactionEvent（:31-288、:479-527，App 交易账本体系）

- TransactionItem（账本头）：`token` UUID 唯一（:32）；8 个金额列——charged / authorized / refunded / canceled / charge_pending / authorize_pending / refund_pending / cancel_pending（:47-111），每个 DECIMAL + currency 组合；`idempotency_key`（:36）；`psp_reference`（:39）；`available_actions` ArrayField（:40-43）；`checkout SET_NULL / order PROTECT / user SET_NULL`（:115-133）；`app + app_identifier` 双列，注释说明 re-install 后靠 app_identifier 匹配交易（:135-147）；`last_refund_success` 标记（:149-152）；卡与礼品卡元数据列组（:154-185）。
- 约束与索引：`UniqueConstraint (app_identifier, idempotency_key) = unique_transaction_idempotency`（:216-221）——同一应用同一幂等键只允许一笔交易，PSP 重放天然被拒；B-tree 索引按 psp_reference / cc_brand / payment_method_type / app_identifier / created_at / modified_at（:209-214）。
- `has_money_movement()`（:187-203）：八个金额列全零即为「废弃支付尝试」——判断：金额全零行保留作审计，用方法定义「有效交易」语义。
- TransactionEvent（流水）：`transaction` FK CASCADE；`type` 枚举 + `amount` DECIMAL；`idempotency_key` + `UniqueConstraint (transaction_id, idempotency_key) = unique_transaction_event_idempotency`（:283-288）；`include_in_calculations` 布尔（:263，事件是否计入账本头汇总的显式标记）；`related_granted_refund` FK（:265-271）；type/created_at B-tree（:280-281）。
- Transaction（:479-527）：单笔交易记录（kind 枚举），新旧体系共存期保留。

## 3. 状态机与不变量

- 结账完成互斥：行锁（select_for_update）+ completing_started_at 时间窗 + 自动作废尝试列，三层防线（:343-386）。
- 支付幂等不变量：(app_identifier, idempotency_key) 唯一（:216-221）与 (transaction_id, idempotency_key) 唯一（:283-288）——重放回调/重复请求被数据库拒绝。
- 账本一致不变量：账本头的 8 个金额列是事件的汇总投影，`include_in_calculations` 决定哪些事件参与汇总（:263）——判断：与库存域同构「明细为真相、汇总为投影」。

## 4. 典型查询与索引

- 按 token 找结账：主键点查；按用户列结账：user+channel 过滤。
- 自动作废扫描：last_automatic_completion_attempt / created_at 索引（:329-333）。
- 后台按订单筛支付：GIN (order_id, is_active, charge_status)（:386）。
- 按 PSP 参考号对账：psp_reference B-tree（:211）。

## 5. 取舍与坑

- 学：token 即主键的游客会话建模；元数据旁路表避锁；幂等键唯一约束是支付系统的命根子。
- 学：卡只存首尾数字与品牌，全量卡信息留在网关（docstring :298-300 明说）。
- 学：事件表带 `include_in_calculations` 显式标记，汇总口径可追溯。
- 坑：新旧支付体系（Payment 与 TransactionItem）并存期，同一订单的支付数据有两处真源——迁移期的临时状态别固化。
- 坑：Checkout 的自动作废/完成锁列多而零散，语义靠服务层组合，抄之前先读服务层。

## 6. Checkout 的其余列与配送选择

- 补充列：`redirect_url / tracking_code`（saleor/checkout/models.py:305-306，支付后跳转与营销归因）、`language_code`（:308-310）、`tax_exemption / tax_error`（:312-315，免税标记与最近一次计税错误）。
- `get_total_gift_cards_balance()`（:388-399）按 active 礼品卡汇总余额，且允许指定只读连接——判断：余额汇总这类纯读计算被显式导向副本连接，与全库读写分离纪律一致。
- CheckoutDelivery（:38-107）：UUID 主键（:41）、`method_name` 等快照列（:48-52，带 db_index）、税务类元数据 JSON 列（:68-86）；约束名 `unique_for_checkout`（:103，具体字段未展开，见「未核实」）。

## 7. Payment 与 Transaction 的补充

- Payment 补充列：`to_confirm`（saleor/payment/models.py:308，待确认态）、`token`（:314，网关侧可复用支付凭据引用）、`store_payment_method` 枚举（:338-342，是否记住支付方式）。
- TransactionItem 补充：`external_url`（:113，PSP 收据链接）、`user` FK SET_NULL related_name="+"（:127-133）、`gift_card` FK SET_NULL（:181-185）；`has_money_movement()`（:187-203）把「八个金额列全零」定义为废弃尝试。
- TransactionEvent 补充：`user` FK（:245-251）、`reason_reference` FK 指向 Page（:273-275，退款理由页）——判断：理由用内容页引用而不是自由文本列，说明退款理由在这个体系里是受控内容。
- Transaction（:479-527）：单笔交易记录，`kind` 枚举（:491），Meta 含 GinIndex（:514）；新旧支付体系并存期的过渡表。

## 8. 关键字段速览（改写）

```text
Checkout：token UUID PK | cart? 无——即会话本体 | user FK / email | currency |
  last_change(idx) | completing_started_at | last_automatic_completion_attempt(idx) |
  is_voucher_usage_increased | search_vector + search_index_dirty |
  redirect_url | tracking_code | tax_exemption / tax_error
CheckoutLine：id UUID PK | old_id(unique) | checkout FK CASCADE | variant FK |
  data(JSON) | quantity | price_override + reason | undiscounted/prior/total 价格对 | tax_rate
CheckoutMetadata：checkout O2O | metadata / private_metadata(JSON)
TransactionItem：token(unique) | idempotency_key | psp_reference | name/message |
  available_actions(Array) | 8 个金额列(charged/authorized/refunded/canceled + 4 pending) |
  checkout SET_NULL | order PROTECT | user SET_NULL | app + app_identifier |
  last_refund_success | cc_first/last_digits, cc_brand, exp | gift_card FK
TransactionEvent：transaction FK CASCADE | idempotency_key | psp_reference | type |
  amount_value | include_in_calculations | related_granted_refund FK | reason_reference FK(Page)
Payment：gateway | charge_status | is_active / to_confirm | token | total + captured_amount |
  checkout SET_NULL | order PROTECT | store_payment_method | 账单地址列组 |
  cc_first/last_digits/brand/exp | psp_reference(idx)
```

要点对应 saleor/checkout/models.py:110-430、:434-538 与 saleor/payment/models.py:31-288、:291-470。

## 9. 交接

- 订单侧的金额快照与三轴状态见[order-fulfillment.md](order-fulfillment.md)；券防重列的折扣域背景见[channel-discount.md](channel-discount.md)；全部表清单见[object-map.md](object-map.md)。

## 10. 补充：会话方法与退款判定

- `Checkout.__iter__` 直接迭代 lines（saleor/checkout/models.py:340-341）；`is_shipping_required` 由任一行要求配送决定（:375-377）；`get_customer_email` 依次回退 email → user.email（:368-373）——游客结账的邮箱只在本行，不强制注册。
- `Payment` 的退款判定是 charge_status 白名单（:465-470 的 `can_refund_charge_status`）+ NOT_CHARGED 短路（:451）——判断：可退款性是状态列的纯函数，不走额外表。
- TransactionItem 的 ordering 固定 `("pk",)`（:206）——账本头按插入序，金额列是唯一事实。

## 11. 交接

- 转订单后的价格快照见[order-fulfillment.md](order-fulfillment.md)；券与折扣快照见[channel-discount.md](channel-discount.md)。

## 12. 本篇覆盖的表

| 表 | 一句话 |
| --- | --- |
| Checkout | token 主键会话 + 并发三件套 |
| CheckoutLine | 行级价格快照（old_id 兼容列） |
| CheckoutDelivery / CheckoutDiscount / CheckoutLineDiscount | 配送选择与折扣快照 |
| CheckoutMetadata | 元数据旁路表（避锁） |
| Payment | 旧网关支付单（GIN 状态索引） |
| TransactionItem / Transaction / TransactionEvent | App 交易账本（幂等键唯一约束） |

## 来源

- [1] [oss] saleor/saleor 快照 @ commit `f2f4d44`（经 GitHub tarball 获取，BSD-3-Clause；`路径:行号` 基于该快照根目录）

## 未核实

- complete_checkout 服务层的完整锁顺序与 PSP 回调处理链路未展开。
- Transaction（:479-527）的字段只读了类头与 kind 枚举附近，未逐列核对。
- 自动作废（automatic completion）任务的触发与频率配置未追。
