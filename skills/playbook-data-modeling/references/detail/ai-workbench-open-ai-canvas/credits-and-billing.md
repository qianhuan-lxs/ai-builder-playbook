# 子域深读：open-ai-canvas 的积分与计费（CreditAccount / CreditLedgerEntry / BillingOrder / 支付与兑换）

> 基线：ddcat-ai/open-ai-canvas @ 037b5833（MIT；本地完整克隆）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

> 本子域每张表的全部字段（列、Go 类型、类型标签、约束与索引）见 [schema/credits-and-billing.md](schema/credits-and-billing.md)。

## 1. 子域要解决的业务问题

一个 AI 创作工作台的计费域要同时回答四类互相冲突的问题：

- **用量事后才知道**：文本按 Token（分输入/输出/缓存命中/缓存写入四价）、视频按秒或按 Token 公式、图片按输入张数加输出像素分档、音频按实测输出秒数——预授权时只能估算，结算时必须「多退少补」，且不能把账户扣成负数或重复扣。
- **价格天天变**：管理员随时调价、分时段定价、按上下文长度定价、按参考视频有无调价；已经排队的任务不能被新价格波及，历史订单必须能独立解释「当时为什么扣这么多」。
- **钱从多个口袋出**：通用余额之外还有「仅限图片」「仅限视频」的兑换码积分池、团队资金池与成员额度、跨币种计价；扣款和退款都必须按原口袋原路返回。
- **外部渠道不可信**：支付回调会重放、会迟到，渠道账单和本地订单可能对不上，充值入账必须幂等且可对账。

这个项目的答案是三层分工：`billing_orders` 用不可变价格快照承载一次生成的授权与结算，`credit_ledger_entries` 用带前后快照的流水承载每一次余额变动，`credit_accounts` 只保存当前余额状态（通用 + 冻结 + 两个专享池）。支付与兑换是独立的入账路径，最后都汇到同一张流水表；仓储层的包级注释直接写明合同：「先预留、再按实际用量结算、多退少补；所有状态迁移都带期望状态条件」（`backend/internal/repository/finance_billing.go:1-4`）。

## 2. 实体与关系

```mermaid
erDiagram
    CreditAccount ||--o{ CreditLedgerEntry : "每笔变动一条流水"
    BillingOrder ||--o{ CreditLedgerEntry : "预留/扣减/退款流水"
    BillingOrder }o--|| ChannelModelPriceTier : "下单时命中并快照"
    Task ||--o| BillingOrder : "任务 ↔ 订单"
    PaymentOrder ||--o{ CreditLedgerEntry : "充值入账"
    PaymentOrder ||--o| PaymentNotification : "已验签通知收件箱"
    PaymentOrder ||--o| UserStorageGrant : "存储商品发放"
    PaymentOrder ||--o| ReferralCommission : "返佣"
    PaymentOrder }o--|| TopupProduct : "商品快照"
    RedeemBatch ||--o{ RedeemCode : "批量生成"
    RedeemCode ||--o| CreditLedgerEntry : "核销入账"
    Team ||--o{ CreditAccount : "team_pool/team_member"
    CreditTransfer ||--o{ CreditLedgerEntry : "划转两侧流水"
```

归属由模型钩子硬编码：账户 ID 不是随机数，而是 `personal:<userID>`、`team_pool:<teamID>`、`team_member:<membershipID>` 的确定性字符串（`backend/internal/model/team_wallet.go:17-19`），`BeforeCreate` 按 KIND 校验「三种归属字段恰好一组非空」并回填 ID（`team_wallet.go:21-45`）。这让「给定用户查账户」不需要额外索引，也让错配的归属直接在写入层报错。订单侧同理：个人订单的 `BillingAccountID` 为空时钩子补 `personal:` 前缀（`team_wallet.go:54-59`）。历史个人流水由迁移补 `personal:` 前缀（文档 `docs/content/docs/backend/backend-database.mdx:75-76`）。

## 3. 每张表的非显然列、约束与索引

### credit_accounts（`backend/internal/model/models_finance.go:5-20`）

- `available_microcredits` / `reserved_microcredits` 是通用余额与冻结；v111 又加了四列图片/视频专享池（`image_available_microcredits` 等四列，均非空默认 0，`models_finance.go:13-16`，迁移见 `backend/internal/database/migrations.go:470-500`）。池子放在同一行而不是拆表，是为了让「一次冻结跨两池」在一个 UPDATE 里原子完成。
- `version` 每次余额变动 `version = version + 1`，但它不是乐观锁的依据——并发正确性靠条件 UPDATE 和行锁（见第 4 节）。
- 唯一索引 `idx_credit_account_personal_user` 带谓词 `where:user_id <> ''`（`models_finance.go:8`）：只有个人账户参与「一个用户一个账户」的约束，团队账户靠确定性 ID 去重。`kind` 带索引（`:7`）。

### credit_ledger_entries（`models_finance.go:22-45`）

- 每条流水同时记录三类数：本次增量（`available_delta_microcredits` / `reserved_delta_microcredits`）与**变动后余额快照**（`available_after_microcredits` / `reserved_after_microcredits`）。有了 after 快照，对账可以只扫流水重建任意时点余额，不用从当前值倒推。
- `reference_key` 是全局唯一的外部幂等键（`models_finance.go:43`）。充值写成 `payment:<providerId>:<merchantOrderNo>`，回调与主动查单并发时由唯一索引裁决（`backend/internal/repository/payment.go:330-338`）；存储发放用同一口径（`payment.go:366-387`）。
- 账务维度直接冗余在流水上：`billing_order_id`、`payment_order_id`、`redeem_code_id`、`actor_user_id`、`model`、`channel_id`、`scene` 各自带索引（`models_finance.go:35-42`），用户侧钱包页按 `(user_id, created_at)`、按 `(user_id, type)` 两个复合索引查询（`:28-29,44`）。
- 类型是受控枚举：`reserve/consume/refund` 是订单三态，`redeem/admin_grant/admin_adjustment/signup_bonus/checkin_bonus/payment_topup/referral_commission/team_transfer` 覆盖其余入账（`backend/internal/model/models.go:122-131`）。
- 团队相关流水冗余 `team_id` / `membership_id` / `transfer_id`；划转表 `CreditTransfer` 用 `(team_id, actor_user_id, idempotency_key)` 唯一键防重复划转，并关联转出、转入两个账户（`team_wallet.go:61-73`）。
- 人读的备注列 `note`（500 字）承担「为什么扣/退」的解释：参考视频秒数、分时规则命中、补扣差额都写在这里（`backend/internal/repository/finance_billing.go:69-96` 的拼装函数）。

### billing_orders（`models_finance.go:47-127`）

这张表是这个子域的核心，设计要点几乎都围绕「下单即冻结事实」：

- **幂等**：`(user_id, idempotency_key)` 唯一（`models_finance.go:54,61`）。同一提交重复请求命中同一行；任务重试新建订单。
- **价格快照**：单价、倍率 `multiplier_basis_points`、计费模式、价格档 ID/版本、选择器 JSON、用户分组、计价货币与汇率全部在创建订单时固化（`models_finance.go:66-83`，组装在 `backend/internal/app/finance.go:837-855`）。结算只读快照，不反查当前价格——迁移 v82/v84/v88/v89 补的每个价格维度都是「价格档加配置列 + 订单加快照列」成对出现。
- **分时与上下文价格**：`token_price_rules_json` 固化下单时段（东八区）启用的候选规则、单价已换算为微积分；`token_price_rule` 记录结算命中的规则序号，0 表示基础价（`models_finance.go:99-103`）。快照损坏时结算报错而不是静默回退基础价（`backend/internal/model/token_price_rules.go:121-132`）。时段在创建订单时锁定，任务换供应线路沿用原订单创建时间（`finance.go:703-705,817-818`）。
- **用量快照与来源**：`video_formula_tokens` 固化提交时按生成时长算出的公式用量（不含预授权余量），`usage_source` 区分上游真实 usage（`provider`）与公式估算（`video_formula`），`usage_available` 标记上游有没有返回用量（`models_finance.go:109-116`）。没有真实用量也不伪造——按公式快照结算并在流水备注写明（`finance_billing.go:252-273,463-465`）。
- **扣费上限**：`charge_limit_set` + `charge_limit_microcredits`。布尔列是必须的：Agent 的授权零价与「未设上限」不能共用 0 值表达（`models_finance.go:84-87` 注释）；`uncapped_amount_microcredits` 保留封顶前的应收，供审计（`:88`）。
- **池拆分快照**：`image_reserved_microcredits` / `video_reserved_microcredits` 记录本次冻结落在哪个专享池（`models_finance.go:91-94`），结算与退款按这个布局原路返还（`backend/internal/repository/finance_billing_pools.go:148-159`）。
- **成本快照与售价分列**：`cost_` 前缀的计费模式、数量、公式用量与四个成本单价构成管理员成本快照（迁移 v27 引入，文档 `backend-database.mdx:782`），不进用户 API。
- 状态 `reserved → running → settled / refunded / uncertain` 是索引列（`models_finance.go:117`）；`provider_request_id`、`resolved_by`（人工核对操作者）也带索引（`:118,120`）。

四种计费模式在订单创建时的数量语义（组装于 `backend/internal/app/finance.go:735-780`）：

| 模式 | 预授权数量 | 结算数量 |
| --- | --- | --- |
| `per_second` | 请求声明的生成秒数；开启参考视频计费时加上后端实测的参考视频秒数（向上取整，测不出拒绝提交，`:749-760`） | 音频与显式传入时长的视频处理按实测输出秒数重算（`finance_billing.go:488-500`）；普通视频一次扣定 |
| `token`（文本） | 估算输入 + 输出 Token；按分时候选规则选预授权价（`:816-826`） | 上游真实 usage 四项 Token 分别计价（`finance_billing.go:884-915`） |
| `token`（视频） | 按生成时长、分辨率算公式用量；输入/缓存价必须为 0（`:771-776`） | 优先上游真实输出 Token，缺则按公式快照并记录 `usage_source` |
| `image` 用量 | 按请求规格的输入张数 + 最大输出张数预留（`:807-815`） | 下载前持久化的实际用量（`image_usage`） |

任务重试会新建订单，分时规则的时段仍沿用首次创建时的时间（`finance.go:703-705`；文档 `backend-database.mdx:288`「时段在创建任务（含重试，重试会新建订单）时按东八区时间锁定」）。

结算入口按订单的计费模式分派，同一个事务骨架承载全部模式（`settleBillingOrder`，`backend/internal/repository/finance_billing.go:370-610`）：

| 分派条件 | 结算行为 |
| --- | --- |
| `cost_billing_mode` 是图片模式且配置了成本 | 先校验成本快照可重算，防止坏快照静默入账（`:395-399`） |
| `billing_mode` 是图片用量模式 | 走 `settleImageBillingOrder`，按持久化的实际用量结算（`:400-401`） |
| `token` 且四项基础价与全部候选规则价都为 0 | 零价订单不读 usage 直接按 0 结算（`:408`，判定函数 `:759-778`） |
| `token`（其余） | 读 usage → 分时选档 → 封顶 → 池结算（`:408-480`） |
| `per_second` 且能力是音频（或显式传入时长的视频） | 实测秒数重算金额，预留不足报错（`:488-522`） |
| 其余（按次/按秒一次扣定） | 按订单金额直接结算（`:559-586`） |

Agent 的 Token 订单在整条链路上始终受 `charge_limit_microcredits` 封顶：预留时校验、换供应线路时校验、结算时把超限金额压回上限并保留 `uncapped_amount_microcredits`（`finance_billing.go:28,404-407,424-427`；模型注释「所有 Agent 价格在路由变更与结算时都保持封顶」，`models_finance.go:84-87`）。

### channel_model_price_tiers（`backend/internal/model/models_channel.go:91-122`）

- 价格真相在档位不在模型：模型上的标量价格只为旧数据兼容（`models_channel.go:78-80` 注释）。规格选择器 `selector_json` 规范化为字符串键值 JSON 后作 `selector_key`，配合 `where deleted_at IS NULL` 的活动唯一索引，保证「API 数字 10 和字符串 "10"」不会开出两档价（`models_channel.go:95-97`，规范化在 `backend/internal/model/model_sku.go:10-25`）。旧库由迁移回填规范化键，发现重复选择器时拒绝建唯一索引而不是静默合并（`backend/internal/database/schema.go:302-323`）。
- 图片档用 `image_pricing` JSON：输入价、免费输入张数与输出像素分档。反序列化器要求每个字段显式出现，缺价在解析层就报错——「未配置」不会被静默变成「免费」（`backend/internal/model/image_billing.go:16-38`，`MaxPixels` 含边界、0 表示末档不限 `:40-44`）。
- 分时规则 `token_price_rules` 最多 48 条，时段 HH:MM 含头不含尾、跨零点拆两条，判定时区固定东八区不依赖宿主机 tzdata（`backend/internal/model/token_price_rules.go:13-16,21-35`）。
- 管理员成本价（`cost_` 前缀嵌入列，`models_channel.go:93`）与用户售价同表存放但永远走成本快照。
- 档位目录与模型归组的其余细节在 [channels-and-models](channels-and-models.md)。

### 支付四表 + 商品（`backend/internal/model/models_payment.go`）

- `topup_products` 是服务端持有的价格真源：客户端只能提交商品 ID，金额与权益由 service 读取（`:51-53` 注释）。权益类型 `kind` 分 `credits`/`storage`，创建后不可改（`:57`）；货币 `currency` 用 `amount_fen` 统一表示最小货币单位，列默认值 CNY 专为 Schema 75 归类旧商品保留（`:59-62`）；售卖策略 `unlimited/periodic/inventory/timed` 加库存列与时间窗（`:19-24,69-75`）。
- `payment_provider_configs` 不可变且按 `(provider_id, version)` 唯一（`:84-98`）。订单固化 `plugin_id`、`plugin_version`、配置 ID 与版本（`:112-115`），插件升级不改写历史订单，旧回调凭旧版本仍可验签。
- `payment_orders` 的状态机是 `created → pending → credited` 与 `pending → closing → closed`，另有 `create_failed`（`:27-32`）。实收快照三件套 `charge_amount_fen` / `charge_currency` / `exchange_rate_micros`：渠道实收金额可能与商品货币不同，回调、查单、对账一律按实收校验，改汇率不影响已创建订单（`:118-124`）。`(provider_id, provider_trade_no)` 唯一防一个渠道交易号挂两个订单（`:111,127`）；`(status, expires_at)` 复合索引服务关单扫描（`:126,132`）。
- `payment_notifications` 是已验签通知的持久收件箱，`(provider_id, provider_event_id)` 唯一（`:146-148`），只存渠道中立证据（`normalized_json`）；`attempts` + `next_attempt_at` 支撑异步入账重试（`:155-157`）——重复通知不会重复发放。
- 对账两表把「账单下载」和「逐条核对结果」分开：run 按 `(provider_id, bill_date)` 唯一（`:165-167`），item 核对结果枚举含 `matched/recovered/amount_mismatch/trade_no_mismatch/credit_failed` 等（`:42-48`）。账单只作发现线索，金额仍需插件查单确认。

### 兑换码（`models_finance.go:135-165`）

- 明文码不落库：`code_hash` 唯一（`models_finance.go:155`），批次密文存 `codes_cipher` 供管理端导出；`code_suffix` 4 位用于界面区分（`:156`）。
- 批次级策略在批次行：`one_per_user` 单账号限兑一次、`allowed_capability` 限定 `image`/`video` 池（`models_finance.go:140-141`）。批次统计列是 `gorm:"->;-:migration"` 的只读投影，不落库（`:146-149`）。
- 核销与限兑查询走 `idx_redeem_codes_batch_status_user`（batch_id, status, redeemed_by，`:154-159`），正是「该批次该用户已核销几个」的查询形态。

### user_groups（计价的分组边界）

- 分组携带倍率 `ratio_basis_points`（万分比）与「1 单位货币兑换的微积分」两列（`backend/internal/model/models_user_group.go:24-39`）；模型级覆盖存在 `model_overrides_json`。用户分组是下单的强校验边界：目录隐藏的渠道即使被客户端直接提交，也不能预留积分（`backend/internal/app/finance.go:780-788` 注释）。

## 4. 状态机与不变量

订单状态机：`reserved → running → settled`，`reserved/running → refunded`，`reserved/running → uncertain`：

```mermaid
stateDiagram-v2
    [*] --> reserved : 下单冻结（池扣减 + 流水）
    reserved --> running : 上游受理（条件 UPDATE）
    running --> settled : usage 结算（多退少补）
    reserved --> settled : 直结（按次/零价 Token）
    reserved --> refunded : 失败退款（人工或自动扫描）
    running --> refunded : 失败退款
    reserved --> uncertain : 上游结果不明（保留冻结）
    running --> uncertain : 上游结果不明
    uncertain --> settled : 人工核对确认成功
    uncertain --> refunded : 人工核对确认失败
```

所有迁移都由同一套写纪律保证：

- **条件 UPDATE + RowsAffected 检查是最后一道栅栏**。`updateBillingOrderState` 永远带 `WHERE id = ? AND status = <读到的状态>`，影响行数不是 1 就报 `ErrBillingStateConflict` 回滚整个事务（`backend/internal/repository/finance_billing.go:832-842`）。`MarkBillingRunning` 同样按 `status = reserved` 条件迁移（`finance_billing.go:290-312`）。
- **冻结（预留）**：事务内先锁定账户行 `FOR UPDATE`，按能力选池顺序（图片任务先专享池后通用池；Agent 对话步骤不受专享券限制，允许三池顺次补充，`finance_billing_pools.go:99-124`），逐池贪心扣减 available、加 reserved（`finance_billing_pools.go:206-258`）。池 UPDATE 是带 `available >= delta` 条件的表达式更新，条件不满足同样回滚（`finance_billing_pools.go:161-204`）。订单行、流水、账户三者同事务提交（`finance_billing.go:27-67`）。
- **结算（Token 档）**：事务内锁订单行，已 settled 幂等返回、已 refunded 报错（`finance_billing.go:380-389`）；用量取「同订单最新一条成功的 usage 日志」——异步视频的真实 usage 由轮询请求带回，不是创建请求（`finance_billing.go:232-245`）；实际金额 = 按 `usage.input_tokens`（含缓存命中与写入）选分时档后四项 Token 分别计价，视频只按输出 Token（`finance_billing.go:884-915`）；然后 `settleOrderPools` 按冻结布局先扣后补：实际 ≤ 冻结时差额退回 available，实际 > 冻结时从可用余额补扣，Token 结算允许通用余额记账透支但**绝不透支专享池**（`finance_billing_pools.go:338-403`，透支分支 `:371-377`）。consume 流水与（如有）refund 流水一起写入，备注写明「补扣差额 / 按第 N 条分时规则 / 按 Agent 硬上限」（`finance_billing.go:450-479`）。
- **音频与按秒视频按实测时长结算**：结算时数量改为实测秒数（向上取整），重算金额，预留不足时报错而不是透支（`finance_billing.go:488-522`）；金额乘法前做 int64 溢出检查（`:612-625`）。锁序注释明确「先锁任务再锁订单，与重试路径一致；度量发生在事务外，所以交付、支付与对象身份都要在事务内复核」（`:325-327,331-350`）。
- **退款**：只允许从 reserved/running 退；已结算订单必须人工退（`finance_billing.go:844-851`）。退款把冻结按订单的池拆分快照原路放回，状态、退款金额、退款时间与流水同事务（`:851-879`）。
- **uncertain 是故意的不作为**：上游结果无法判定时标记 uncertain 并保留冻结，注释写明「这里故意不自动结算或退款」（`finance_billing.go:314-319`），交给管理员核对或自动退款扫描。
- **自动退款的证据门槛**：扫描只挑「任务已失败/取消、且没有作品交付证据」的订单——排除带 `media_recovery_json` 的任务和诊断里标记 `result_persistence_failed` 的任务（`finance_billing.go:157-164`）。
- **自动退款的事务内复审**：真正退款前在同一事务内重新执行资格查询并按「任务 → 订单 → 账户」的锁序加锁（`finance_billing.go:793-830`），扫描后任务重试成功就不会被误退。
- **退款后的恢复**：人工查单确认上游实际成功后，`RestoreRefundedBillingOrder` 把 refunded → settled，直接从可用余额扣实际金额（冻结早已释放），条件更新 `WHERE status = refunded` 保证并发恢复幂等（`finance_billing.go:634-757`）；团队订单已退款的恢复直接转人工（`:649-651`）。
- **结算失败也留证据**：结算事务因账户异常回滚时，把已观测到的 usage 和金额在事务外写回订单（排除已终态），供用户和管理员核对（`finance_billing.go:588-608`）。
- **充值入账**：回调锁定订单、校验实收快照、写带 `reference_key` 的流水、条件置 `credited`，四步同事务（`backend/internal/repository/payment.go:300-364`）；流水唯一键是回调与查单并发的最终防线，流水插入冲突时直接报状态冲突而不是当成功（`payment.go:389-430`）。关单时归还库存并在事务内释放 `stock_reserved`（`payment.go:439-462`）。入账后由同一事务接续计算推广返佣，`referral_commissions.payment_order_id` 唯一去重，返佣失败只记日志不回滚充值（`backend/internal/model/models_referral.go:20-32`，文档 `backend-database.mdx:393-403`）。
- **兑换码核销**：先创建并锁定用户账户行使同一用户的并发兑换串行（这是单批次限兑防绕过的关键），再查批次限兑，再用 `WHERE status = unused` 条件更新认领码，影响行数不是 1 即失败；积分按能力路由到对应专享池列（`backend/internal/repository/finance_redeem.go:136-227`）。入口在 `Service.RedeemCredits`：32 位码规范化后按哈希查找，限兑冲突单独报「该批次每个账号限兑一次」（`backend/internal/app/finance.go:166-185`）。
- **人工核对与手工调整是状态机的合法出口**：管理员可对订单写核对记录（`RecordBillingResolution`，`finance_billing.go:275-279`）、按 resolve 动作批处理（`backend/internal/app/finance.go:370-429`）、直接调整余额（`AdminAdjustCredits`，`finance.go:316`）——所有管理员动账同样落 `credit_ledger_entries`（类型 `admin_grant` / `admin_adjustment`，`backend/internal/model/models.go:123,127`），账本不区分「系统扣」和「人扣」，只区分类型与操作者列（`actor_user_id`）。

## 5. 典型查询与支撑它的索引

| 查询 | 路径 | 支撑索引/手法 |
| --- | --- | --- |
| 用户钱包流水分页（可按类型筛） | `Service.Wallet`（`backend/internal/app/finance.go:130`） | `idx_credit_ledger_user_created`、`idx_credit_ledger_user_type`（`models_finance.go:28-29,44`） |
| 找可自动退款的订单 | `AutoRefundableBillingOrders`（`finance_billing.go:143-164`） | 订单 status 索引 + `JOIN tasks` 过滤任务终态与恢复标记；keyset 分页只取定位字段 |
| 结算读取用量 | `billingUsage`（`finance_billing.go:232-245`） | `api_call_logs.billing_order_id` 索引 + 按 `created_at desc` 取第一条成功且带 usage 的日志 |
| 任务页关联账单 | `BillingOrdersByTaskIDs`（`finance_billing.go:121-136`） | `billing_orders.task_id` 与 `user_id` 双索引 |
| 管理端待核对列表 | `AdminBillingOrders`（`finance_billing.go:166-193`） | status 索引；`review` 视图 = uncertain ∪ 运行超 40 分钟 ∪ 任务已失败/取消的预留单 |
| 上游失败证据核查 | `BillingOrderHasTerminalFailure`（`finance_billing.go:196-202`） | `api_call_logs` 的 `billing_order_id` 索引 + `error_code IN (...)` |
| 兑换码核销与限兑 | `RedeemCode`（`finance_redeem.go:147-190`） | `code_hash` 唯一索引；`idx_redeem_codes_batch_status_user` 数已核销数 |
| 充值回调定位订单 | `CompletePaymentOrder`（`payment.go:302-306`） | `merchant_order_no` 唯一索引；`(provider_id, provider_trade_no)` 唯一索引防交易号复用 |
| 通知收件箱重试消费 | `payment_notifications` 的 `next_attempt_at` 领取（`models_payment.go:155-157`） | `(provider_id, provider_event_id)` 唯一 + `next_attempt_at` 索引 |
| 过期订单关单扫描 | `ClaimExpiredPaymentOrders`（`payment.go:470-479`） | `(status, expires_at)` 复合索引 |
| 有效扩容容量 | 按 `revoked_at IS NULL AND starts_at <= now AND (expires_at IS NULL OR expires_at > now)` 过滤 | `idx_user_storage_grant_active`（`backend/internal/model/models_storage.go:25`）；到期不跑后台任务 |
| 管理端订单关键词检索 | `AdminBillingOrders`（`finance_billing.go:179-185`） | 模型/场景/请求 ID 列上 LIKE + users join 账号名 |
| 人工核对记录 | `RecordBillingResolution`（`finance_billing.go:275-279`） | 订单主键 + `resolved_by` 索引（`models_finance.go:120`） |
| 按模型/场景分析 | 流水的 `model` / `channel_id` / `scene` 冗余列各带索引（`models_finance.go:39-41`） | 分析不回 join 订单表 |

## 6. 取舍与坑

- **快照优先于引用**：价格、分时规则、汇率、分组、参考视频口径、用量来源全部快照进订单。代价是订单表宽、迁移频繁补列（v25/v82/v84/v88/v89/v105 每次计费语义演进都同时改价格档和订单，全部 `NOT NULL DEFAULT 0` 保持旧订单语义）；收益是任何历史订单都能独立解释「当时为什么扣这么多」。照搬前提是你的价格真的会变；价格终身不变的系统不需要这层。
- **单账户行 + 流水，而不是复式记账**：每条流水带 after 快照足以审计，但没有「借贷必平」的结构约束，正确性完全依赖第 4 节的写纪律（条件更新、行锁、同事务流水）。想要结构化防错的系统应上复式账本（同库 `references/detail/billing-killbill/` 是另一种答法）。
- **能力池加在账户行内**：四列池让「一次冻结跨两池」仍是单行 UPDATE，但池的数量上限被列数锁死——再加「仅限音频」就要再一次迁移加列并同步退款路由。如果专享种类会持续增长，应改成账户子表。
- **uncertain 保留冻结**是有意为之的保守策略：宁可用户来找客服，也不多放走一分钱。但如果客服流程不存在，冻结会积压——自动退款扫描（40 分钟运行超时 + 失败任务 + 无交付证据）就是给这条策略兜底的泄压阀，两个机制缺一不可。
- **迁移账本回答「为什么」**：迁移 v5（payment_topup）一次建齐支付、通知与对账结构（`backend/internal/database/migrations.go:74`，提交 `421a19d1 feat(payment): 新增微信支付宝积分充值与对账`）；迁移 v111（redeem_batch_limits_and_capability_pools）引入池拆分与订单池快照（`migrations.go:401,470-500`，提交 `52cf045f feat(finance): 兑换码限兑与能力池`），加列全部非空默认 0，老订单按「全部冻结在通用池」的布局参与同一套结算公式，退款语义不变。这是给已有账本加维度的安全姿势：新列只描述新订单，历史行用默认值解释。
- **时间过滤列是为 SQLite 专门加的**：迁移 v56 给 `api_call_logs`、`tasks` 加 `created_at_epoch`（Unix 秒）并回填，SQLite 时间范围查询用裸列命中索引；流水表的 `(user_id, type)` 复合索引也来自同一迁移（`migrations.go:1365-1378`，文档 `backend-database.mdx:563`）。双数据库支持的产品里，「日期过滤走索引」经常需要这样的物化列。
- **金额全程 int64 微积分**，乘法前做溢出检查（`finance_billing.go:612-625`），充值入账带余额上限条件（`payment.go:410-421`）。不要用浮点存钱，也不要在应用层裸乘。
- **分时价格的「时段锁定」和「用量选档」分离**：下单时按时段选候选规则并固化，结算时只按真实输入 Token 在候选里选档（`token_price_rules.go:94-102`）。预授权按估算输入 Token 选档，实际命中更贵档位时靠补扣兜底——如果直接按实时价格结算，排队中的任务会在价格窗口边界上不可复现。
- **缓存写入价是「补列不补算」的渐进式定价**：迁移 v82 全部新列为 `NOT NULL DEFAULT 0`，旧价格档与旧账单的缓存写入不单独收费、结算结果不变（`migrations.go:797-822`，文档 `backend-database.mdx:303`）；普通输入按 `input_tokens - cached_tokens - cache_write_tokens` 口径倒推（`finance_billing.go:903`）。
- **通知收件箱把「验签」和「入账」拆开**：回调线程只做验签与标准化、把证据落 `payment_notifications`；入账 worker 带重试计数消费它（`models_payment.go:142-157`）。这样渠道回调超时不阻塞、重放由唯一事件 ID 去重、入账失败可退避重试。只做「回调里直接入账」的系统丢一次网络就丢一笔充值。
- **账单是订单的投影而不是来源**：调用日志的展示字段（任务状态、账单金额）大多是运行时计算的 `gorm:"-"` 列，从订单快照现算，不冗余存储（`backend/internal/model/models_channel.go:136-150`）。需要审计时以订单 + 流水为准，日志只是引用。
- **团队订单不参与透支与自动恢复**：恢复扣款遇到团队订单直接报人工核对（`finance_billing.go:649-651`），因为团队资金池涉及别的成员，自动动账的错误成本更高。
- **公司与小组划转共用同一账户模型**：小组指向根空间，划转在同一事务内更新双方公共账户，每侧流水记录各自的 `team_id`（文档 `backend-database.mdx:70`）；幂等键带操作者维度（`team_wallet.go:63-69`）。
- **账户不足时区分「真没钱」和「钱被锁定在别的池」**：总额够但专享池不足时，错误类型是 `InsufficientPoolCreditsError`（Unwrap 保持兼容 `ErrInsufficientCredits`），文案按能力分别提示「仅限图片/视频的卡密积分不可用于该能力」（`finance_billing_pools.go:72-97`）——同一个「余额不足」被拆成可行动的提示。

## 来源

- [oss] ddcat-ai/open-ai-canvas @ 037b5833，MIT（仓库 `LICENSE`；模型与仓储代码见文中行号）。
- [doc] `docs/content/docs/backend/backend-database.mdx:277-288`（分时与上下文 Token 价格）、`:301-313`（缓存写入价）、`:332-345`（用户分组与多币种）、`:393-403`（推广中心）、`:761-771`（支付与插件版本）、`:66-84`（团队空间与积分账户）。
- [case] 迁移账本 `backend/internal/database/migrations.go:68-468` 及提交 `421a19d1`、`52cf045f`、`587ab4e2`、`5b9d3902`（用 `git log -S` 核对）。

## 未核实

- 分组倍率与模型级覆盖（`model_overrides_json`）的合并算法只在文档读到，未逐行核对 `backend/internal/app/finance.go` 的 `groupTierPrices` 全文。
- 对账补发（recovered）路径只读到枚举与 run/item 结构，未读执行代码。
- `CreditTransfer` 划转的完整事务（`backend/internal/repository/team_wallet.go`）未逐行读。
- 兑换码生成与批次密文的加解密细节（`finance.go:289-302`）未读。

链回卡片：[ai-workbench-open-ai-canvas](../../cards/ai-workbench-open-ai-canvas.md)；全景见 [object-map](object-map.md)。任务表本身（`tasks.billing_order_id` 的绑定时机）在 [async-tasks](async-tasks.md) 展开；价格档与模型目录的其余细节在 [channels-and-models](channels-and-models.md)。
