# Kill Bill 发票子域深读（invoice，10 张表）

> 基线：killbill/killbill 快照（commit `66ad031`，经 GitHub tarball 获取）[1]；所有 `路径:行号` 相对快照根目录，行号以快照实际文件为准。Apache-2.0（快照根目录 `LICENSE:1-4`）。

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/invoice.md](schema/invoice.md)。

## 1. 子域要解决的业务问题

发票是账本的对外呈现：要把订阅费、用量费、调整、税、信用逐行列清楚，要支持「生成后修复」（发现算错要冲正而不是偷偷改），要支持父子账户合并账单，还要能回答「这笔用量是不是已经入过账」。Kill Bill 的发票子域十张表回答这四件事：头 + 类型化明细、发票级支付桥（含退款冲正链）、父子合并关系表、幂等追踪表，外加一张计费事件存档表把「发票为什么长这样」的证据序列化保存。

## 2. 实体与关系

```mermaid
erDiagram
    accounts ||--o{ invoices : "account_id"
    invoices ||--o{ invoice_items : "明细"
    invoices ||--o{ invoice_payments : "收款/退款桥"
    payments ||--o{ invoice_payments : "payment_id 可空"
    invoice_payments ||--o{ invoice_payments : "linked 冲正链"
    invoices ||--o{ invoice_parent_children : "父子合并"
    invoices ||--o{ invoice_tracking_ids : "幂等追踪"
    invoices ||--o| invoice_billing_events : "计费事件存档 1:1"
    subscriptions ||--o{ invoice_items : "subscription_id"
```

## 3. 每张表的非显然列、约束与索引

### invoices / invoice_history（`invoice/ddl.sql:123-173`）

- `account_id`、`invoice_date date NOT NULL` + `target_date date`（目标出账日，计划与实际分离）。
- `currency varchar(3) NOT NULL`（发票级币种）；`status varchar(15) NOT NULL DEFAULT 'COMMITTED'`（`:131`）——默认已提交，另有 DRAFT/REVERSED 等态（枚举未在快照内核实）；判断：账本语义是「提交后才对外可见」，草稿是例外态而非默认态。
- `parent_invoice bool NOT NULL DEFAULT FALSE`（`:133`）：本行是否是「父代合并发票」；`grp_id varchar(36) NOT NULL`（`:134`）发票分组 id。
- 金额不在头表——头表只有元数据，金额是明细的聚合（判断：避免头明细两处记账）。
- 索引：id 唯一、account_id、(tenant_record_id, account_record_id)、grp_id、currency、(account_record_id, record_id)、(tenant_record_id, record_id)（`:141-147`）。currency 单列索引（2024-01 迁移补建，`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20240116152343__invoice_index.sql:1`）说明有按币种统计的场景。
- history 是 2019 年才补的：迁移 `V20190222142211__invoice_history_tables.sql` 创建 invoice_history/invoice_item_history/invoice_tracking_id_history——影子表纪律是逐步收敛到位的，不是天生完整（判断）。

### invoice_items / invoice_item_history（`invoice/ddl.sql:49-119`）

- `type varchar(24) NOT NULL`：发票行类型——代码引用可见 FIXED、RECURRING 等（`invoice/src/main/java/org/killbill/billing/invoice/dao/DefaultInvoiceDao.java:128-129`；完整枚举类不在快照内，见「未核实」）。
- 归属列五连：`invoice_id`、`account_id`、`child_account_id`（父代合并时行的真实归属）、`bundle_id`、`subscription_id`——一行账可以追到订阅粒度。
- 计划快照列：`product_name`、`plan_name`、`phase_name`、`usage_name`、`catalog_effective_date datetime`（该价格适用的目录版本日，`:64`）——把「当时的目录状态」钉死在行上，价目回改不影响历史行。
- 期间列：`start_date`/`end_date date`——周期账的计费区间；`quantity decimal(18,9)`、`amount numeric(15,9) NOT NULL`、`rate numeric(15,9)`、`currency`。
- `linked_item_id varchar(36)`（`:70`）：调整行指向被调整的原行（ITEM_ADJ 指向 RECURRING），构成「明细级冲正链」；索引 `invoice_items_linked_item_id`（`:83`）。
- `item_details text`（`:72`）：行级附加 JSON/细节（用量明细等）。
- 索引：id 唯一、subscription_id、invoice_id、account_id、linked_item_id、(tenant_record_id, account_record_id)（`:79-84`）。

### invoice_payments / invoice_payment_history（`invoice/ddl.sql:175-225`）

- 发票与支付的桥：`invoice_id` + `payment_id varchar(36)`（可空——退款/信用可能没有 payment）。
- `type varchar(24)`：ATTEMPT/REFUND/CHARGEBACK 等方向语义（取值未核实）；`amount` + 双币列 `currency`/`processed_currency`（`:184-185`）——「应收币种」与「网关实扣币种」分开。
- `payment_cookie_id varchar(255)`（`:186`）：网关侧操作的 cookie/追踪号，可按它反查（索引 `:199`）。
- `linked_invoice_payment_id varchar(36)`（`:187`）+ 索引 `invoice_payments_reversals`（`:197`）：**冲正链**——退款行指向原收款行，一张发票的「净收款」要沿链合成。
- `status varchar(50) NOT NULL`（`:188`）：桥的状态（2022 迁移 `V20221118152343__invoice_payments_status.sql` 增加，文件名佐证）。
- 索引：id 唯一、invoice_id、linked、payment_id、payment_cookie_id、(tenant_record_id, account_record_id)（`:195-200`）。

### invoice_parent_children（`invoice/ddl.sql:228-244`）

父子合并的关系表：`parent_invoice_id` + `child_invoice_id` + `child_account_id`，双向索引（`:242,244`）。合并账单不侵入发票头（发票行的 parent_invoice 布尔 + 这张关系表配合），「哪个子发票进了哪张父发票」可单独维护——合并逻辑可回退。

### invoice_tracking_ids / invoice_tracking_id_history（`invoice/ddl.sql:3-47`）

用量/外部事件入账的幂等登记表：`tracking_id varchar(128)` + `invoice_id` + `subscription_id` + `unit_type` + `record_date`；索引 `(tenant_record_id, account_record_id, record_date)`（`:21`）服务「某账户某天的入账情况」核对。同一 tracking_id 是否已入账以这张表为准。

### invoice_billing_events（`invoice/ddl.sql:246-259`）

- `invoice_id varchar(36)`（唯一索引 `:258`，1:1）+ `billing_events blob NOT NULL`（`:251`）：把生成这张发票所依据的计费事件序列化存档。
- 价值：审计「为什么给这个账户出了这张账」不用重放订阅事件，直接读存档；也支撑发票修复（重算依据在手）。

## 4. 状态机与不变量

- **发票状态机**：DRAFT → COMMITTED →（修复）REVERSED/CREDITED 等（枚举完整集未核实）。迁移痕迹佐证状态机的演进：`V20163917173937__invoice_status_459.sql`、`V20164030010821__invoice_default_status_459.sql`（默认态改 COMMITTED）、`V20163502123517__invoice_ha_459.sql`（HA 场景）——文件名说明 2016 年间发票状态机经历过一轮重构。
- **净额不变量**：`发票净收款 = sum(invoice_payments.amount 按 type 加权)`，冲正行（linked_invoice_payment_id 非空）取负向；「明细实付分摊」不存在于此库——Kill Bill 的发票不把整单优惠摊到行（对比 mall 订单行的分摊设计，两家的取舍相反）。
- **修改不可变**：任何对已提交发票的更正都是新行（调整 item / 冲正 invoice_payment），不 UPDATE 老行——`linked_item_id`/`linked_invoice_payment_id` 两条链是全部可追溯性的来源（判断，由 schema 结构支持）。
- **幂等**：外部用量入账以 invoice_tracking_ids 为准，见第 5 节。

## 5. 典型查询与支撑索引

- **取账户全部发票**：`invoices_account` (account_id) 索引（`:142`）；租户内分页 `(tenant_record_id, record_id)`（`:147`，2025 迁移补建 `V20250917094125__invoice_index.sql:1`）。
- **拼发票页面**：头 + 明细按 invoice_id（`invoice_items_invoice_id`，`:81`）+ 桥按 invoice_id（`:196`）三次索引读。
- **修复链追溯**：明细调整沿 linked_item_id（`:83`），收款冲正沿 linked_invoice_payment_id（`:197`）。
- **合并账单**：父发票 id 查子清单（invoice_parent_children 双索引 `:242,244`）。
- **用量重复入账检查**：`(tracking_id, subscription_id, tenant_record_id)`（`:22` 与 invoice_tracking_ids 的 `(tenant, account, record_date)` `:21` 各司其职）。
- **审计发票生成依据**：按 invoice_id 唯一索引读 invoice_billing_events（`:258`）。

## 6. 取舍与坑

1. **该学的**：类型化明细行（一行一语义）+ catalog_effective_date 钉住价目版本；调整/冲正用 linked 链而不是 UPDATE；发票-支付独立成桥表（支付聚合与发票多对多）；幂等追踪独立成表而不是在明细上加唯一约束（追踪键与业务键解耦）；计费事件 blob 存档让「这张发票怎么算出来的」永远可审计。
2. **不该照搬的**：金额 numeric(15,9) 的高精度是为用量分摊服务，普通订单用 decimal(19,4) 更直读；`type`/`status` 都是自由字符串列，库内无 CHECK，脏值靠代码枚举（判断：跨库移植时要补字典表或约束）；父子合并拆「布尔列 + 关系表」两处表达，读模型要 join 两次。
3. **规模边界**：invoice_items 是全库增长最快的表（每订阅每周期一行 + 调整行），无分区设计；`billing_events blob` 会随明细数膨胀，老发票的存档要有冷存策略（判断）。


### 发票状态与冲正链（mermaid）

```mermaid
stateDiagram-v2
    [*] --> DRAFT : 计划出账（target_date）
    DRAFT --> COMMITTED : 提交（默认态，invoice/ddl.sql:131）
    COMMITTED --> REVERSED : 修复时整单冲正（判断：枚举未核实）
    [*] --> COMMITTED : 直接提交出账
```

冲正链在明细与收款两层各自成链：错价 → 新增 ITEM_ADJ 行（linked_item_id 指向原行，`invoice/ddl.sql:70,83`）；收款错账 → 新增反向 invoice_payment（linked_invoice_payment_id 指向原收款行，`:187,197`）。发票的「当前金额」 = 沿链合成，永不 UPDATE 历史行。

### 发票行 vs 订单行的分摊哲学（与 mall 对照，判断）

mall 把整单优惠按行分摊（订单行存 promotion/coupon/integration 分摊额），发票页直接每行见净额；Kill Bill 不分摊——发票行记原始账目（type/amount/rate），优惠是独立的 CREDIT/ADJ 类型行。两种都自洽：mall 服务「按行退货」的电商，Kill Bill 服务「按期间对账」的订阅。照搬前先问自己的退款粒度。

### 幂等追踪 vs 唯一约束（判断）

invoice_tracking_ids 单独成表而不是在 invoice_items 上加 (tracking_id) 唯一约束，好处有三：追踪键生命周期与明细解耦（明细可冲正但「已入账」事实不可撤销）；一票多明细时追踪登记只一行；追踪表自带租户/账户/日期维度便于核对（`invoice/ddl.sql:9-11,21`）。代价是多一次查询——先查追踪表再插明细。

### 最小索引与归档建议（全部为判断）

- invoice_items 补 (account_id, record_date 类列) 或按月分区——它是全库增长最快的表。
- invoice_payments 的 (payment_id) 已有（`:198`）；补 (invoice_id, type) 覆盖「一张发票的收款+退款合成」。
- invoice_billing_events 的 blob 随发票年龄冷存。
- 演示口径：本子域 2025-09 迁移补的 (tenant_record_id, record_id) 索引（`V20250917094125__invoice_index.sql:1`）说明租户级导出/核对是真实负载。


### invoice_items 的类型体系（从已核对证据推演）

`type varchar(24)`（`invoice/ddl.sql:53`）的取值在快照内直接可见的有 FIXED、RECURRING（`DefaultInvoiceDao.java:128-129`）；结合列结构与跨项目常识，完整集合应覆盖固定费、周期费、用量费（usage_name 列佐证）、税（tax 相关迁移文件名）、调整（linked_item_id 链佐证）、信用等。判断：**枚举值未全数核实**，但「每类账目一行、类型列分流」的结构本身已从列集与索引完整可证——usage_name/catalog_effective_date 只在用量与目录相关行有值，其他行为 NULL。

### 发票-支付桥的合成示例（用已核对列推演）

一张发票收 100 美元后发现多收 20：桥表先有 ATTEMPT 行 amount=100（payment_id 指向网关成功操作），再插入一行 type=REFUND amount=20、linked_invoice_payment_id=原行 id（`invoice/ddl.sql:187`）、payment_id 指向网关退款操作。净收款 = 100 - 20 = 80，全程无 UPDATE。`processed_currency`（`:185`）记录网关实际扣的币种——美元账户用欧元卡扣汇差就在这两列里显形。

### 父子合并账单的完整链路（判断 + 已核对结构）

子账户订阅（parent_account_id 非空 + is_payment_delegated_to_parent=true，`account/ddl.sql:13-14`）→ 出账时子账户仍各出各的发票（invoice_items.child_account_id 记真实归属，`invoice/ddl.sql:56`）→ `invoice_parent_children` 把子发票挂到一张 parent_invoice 下（`invoice/ddl.sql:229-244`，parent_invoice 布尔列在 `:133`）→ 付款走父账户。合并是「呈现层」的：子发票的明细与审计完整保留，取消合并只删关系行。


### invoice_tracking_ids 与 rolled_up_usage 的分工（判断，均已核对结构）

两张表都有 tracking_id，语义不同：rolled_up_usage（usage 模块）的 tracking_id 防的是「同一批用量明细重复聚合」；invoice_tracking_ids（invoice 模块）防的是「同一批用量重复入账开票」。前者是计量幂等，后者是账务幂等——跨模块的用量链路要过两道闸（`usage/ddl.sql:22`、`invoice/ddl.sql:9-11`）。照搬时如果计量与开票同库同模块，可以合并成一张，但要保留「已入账」与「已聚合」两个独立事实。


### 发票头的「计划日 vs 实际日」（已核对列）

`invoice_date date NOT NULL` + `target_date date`（`invoice/ddl.sql:128-129`）：target_date 是本轮出账周期的目标日（如每月 1 号），invoice_date 是实际生成日——重试/HA 场景两者会偏离，迁移 `V20163502123517__invoice_ha_459.sql`（文件名含 HA）佐证高可用场景的出账幂等是真实需求。判断：只记一个日期的系统在「补账」时会丢掉「这本该是哪期的账」的信息。

### 演示与迁移里的发票演进线索（已核对文件名与内容开头）

迁移文件名序列记录了这张 schema 的生长：`V20161208173933__invoice_payment_idx.sql`（收款索引）、`V20163917173937__invoice_status_459.sql` 与 `V20164030010821__invoice_default_status_459.sql`（状态机改造 + 默认态）、`V20163502123517__invoice_ha_459.sql`（HA 幂等）、`V20180123114605__invoice_item_quantity_item_details.sql`（数量与明细列）、`V20190816155743__invoice_tracking_id_index.sql`（追踪索引）、`V20190222142211__invoice_history_tables.sql`（补齐三张影子表）、`V20190924111732__invoice_billing_events.sql`（事件存档）、`V20220429141600__invoice_group_id.sql`（分组列）。判断：影子表与事件存档都是 2016-2019 年间按真实故障与审计需求补出来的，不是第一天就设计好——照抄终态即可，但别把「一步到位」当成教训。

## 来源

1. [oss] killbill/killbill 快照（commit 由任务给定），Apache License 2.0（快照根目录 `LICENSE:1-4`）。快照经 GitHub tarball 获取。行号对应快照实际文件内容。

## 未核实

- invoice_items.type 与 invoice_payments.type/status 的完整枚举（DefaultInvoiceDao.java 只引用了 FIXED/RECURRING 两个值）。
- 发票状态机（DRAFT/COMMITTED/REVERSED 等）的迁移守卫代码未读。
- billing_events blob 的序列化格式未核实。
- invoice_tracking_ids 的写入方（usage 模块还是 invoice 模块）未核对。
