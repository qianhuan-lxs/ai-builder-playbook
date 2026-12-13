# 计费与账本：金额怎么存、订阅怎么建模、用量怎么折成账单

> 解决什么问题：资金的数据结构——余额可审计地存、订阅生命周期建模、用量采集折算、退款争议与对账。
> 何时读：设计钱包、计费、订阅系统；评估 Kill Bill、Lago、OpenMeter 这类开源方案时。
> 状态：草稿（内容自后端工程技能迁入，待按方案库模板补全）

## 先判断规模

- **资金复杂度**：单一余额加消费记录 → 流水账本足够；平台资金、清结算 → 复式记账。判断：单字段余额永远不要用于真实资金。
- **商业模式**：固定订阅 → 订阅状态机；按量计费（usage-based）→ 计量（metering）与计费（billing）是两套系统 [2][3]。
- **对账链路**：DB、缓存、支付网关三方数字以谁为准要事先定义——以数据库为真源（与库存对账同构，见 `references/scenarios/seckill.md`）。
- **许可证即选型约束**：Lago 是 AGPL-3.0，SaaS 化二次分发有传染性，商用集成前过法务 [2]。

## 方案对比

| 方案 | 一致性 | 性能 | 复杂度 | 适用场景 |
| --- | --- | --- | --- | --- |
| 单一余额字段直接 UPDATE | 无审计、易出错 | 高 | 低 | 不建议用于真实资金（判断） |
| 流水表（append-only ledger，每笔变动一行） | 可审计可回放 | 中 | 中 | 绝大多数业务钱包 |
| 复式记账（每笔借贷双方） | 强（恒等式校验） | 中 | 高 | 平台资金、清结算（判断） |
| 冻结 → 结算 → 退款状态机 | 强 | 中 | 中 | 支付/预授权/钱包（判断） |
| 事件溯源（Event Sourcing） | 强 | 低 | 高 | 审计与重放极致需求（判断） |

## 推荐方案与数据模型

### 流水账本（通用示例，自拟）

原则：金额不可变覆盖、任何变动有流水、状态机驱动生命周期。

```sql
CREATE TABLE ledger_entry (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  account_id    BIGINT UNSIGNED NOT NULL COMMENT '资金账户',
  entry_type    VARCHAR(32) NOT NULL COMMENT '充值/消费/退款/冻结/解冻/调账',
  direction     TINYINT NOT NULL COMMENT '1 收入方向，-1 支出方向',
  amount_minor  BIGINT NOT NULL COMMENT '金额，最小货币单位（分）的绝对值',
  balance_after BIGINT NOT NULL COMMENT '该笔记入后的余额快照，对账从任意断点续算',
  biz_type      VARCHAR(32) NOT NULL COMMENT '触发本次变动的业务类型',
  biz_no        VARCHAR(64) NOT NULL COMMENT '业务单号，幂等键',
  created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uk_biz (biz_type, biz_no),
  KEY idx_account (account_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

- `uk_biz`：同一业务单号只允许入账一次，支付网关重复回调直接被唯一键挡掉（判断：幂等通用做法）。
- `amount_minor` 用整数最小货币单位，杜绝浮点。判断：工程常识归纳，未引用外部来源。
- `balance_after`：逐笔余额快照，审计与对账不必全表回放。判断：设计意图原创归纳。
- 流水表只 INSERT 不 UPDATE；错账用反向冲正，不改历史行（判断：append-only 语义）。

「主表 + history 影子表」是账务可审计的通用范式：Kill Bill 的 invoice 模块给 `invoices`/`invoice_items`/`invoice_payments`/`invoice_tracking_ids` 各配一张 `*_history` 表，subscription 模块同样有 `subscription_history` 与 `subscription_events`——任何状态变化都留历史行（路径 `invoice/src/main/resources/org/killbill/billing/invoice/ddl.sql` 与 `subscription/src/main/resources/org/killbill/billing/subscription/ddl.sql`，Apache-2.0）[1]。

### 订阅生命周期

Lago 的 Subscription 模型（`app/models/subscription.rb`，AGPL-3.0）把关键决策做成显式枚举 [2]：

- 状态五态：`pending / active / terminated / canceled / incomplete`。
- 账期基准两种：`calendar`（自然月）与 `anniversary`（按订阅周年日）——为对齐账期而设计。
- 终止时钱的去向：`on_termination_credit_note` 四选一（credit/skip/refund/offset），`on_termination_invoice` 决定是否补开发票（generate/skip）。
- 升降级：`previous_subscription` 关联把订阅变更串成链；费用经 `invoice_subscriptions` 中间表落到发票；同目录还有 `plan.rb`、`wallet.rb`、`add_on.rb`、`subscription_usage.rb` 等模型 [2]。

通用 DDL（自拟，枚举语义出处为 Lago [2]）：

```sql
CREATE TABLE subscription (
  id                   BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  customer_id          BIGINT UNSIGNED NOT NULL,
  plan_id              BIGINT UNSIGNED NOT NULL,
  status               ENUM('pending','active','terminated','canceled','incomplete') NOT NULL DEFAULT 'pending',
  billing_time         ENUM('calendar','anniversary') NOT NULL DEFAULT 'calendar',
  current_period_start DATETIME NOT NULL COMMENT '当前账期起点',
  current_period_end   DATETIME NOT NULL COMMENT '当前账期终点，出账触发依据',
  terminated_at        DATETIME NULL,
  KEY idx_customer (customer_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

### 计量与计费的分工

OpenMeter 的布局是「计量在 OLAP、定价在 OLTP」：用量事件明细进 ClickHouse（`events` 表由 Go 代码 `openmeter/streaming/clickhouse/connector.go` 在建连逻辑中创建；列级 DDL 未核实），meter 定义与计费在 Postgres（`tools/migrate/migrations/`，文件列表已核对）[3]。Lago 的流程口径相同：发送用量事件 → 计量 → 定价与额度 → 权益 → 开发票 → 收款 [2]。

判断：自建用量计费时先分清 metering（事件 → 聚合）与 billing（聚合 → 金额 → 发票），别把原始事件塞进 OLTP 主库。

## 关键流程

1. **入账**：业务单号唯一键防重；余额读 `balance_after` 快照或按流水聚合（判断）。
2. **扣费**：冻结（预授权）→ 出账结算 → 冲销冻结；可见余额与可用余额分开（判断：预授权通用模型）。
3. **出账触发**：自然月到达（calendar）或订阅周年日到达（anniversary）触发生成账单 [2]。
4. **退款**：按 Lago 的四策略选——退成余额（credit）、跳过（skip）、原路退回（refund）、冲抵（offset）[2]。
5. **对账**：DB 是真源；缓存与网关数字对不上时以 DB 修复他方（思想与库存对账同构，见 `references/scenarios/seckill.md`「关键流程」）。

## 常见坑

- **浮点计费**：用 Decimal 或整数分，别用 float（判断）。
- **账期与时区错位**：calendar/anniversary 两种基准就是为对齐账期设计的，混用前先明确口径 [2]。
- **只支持全额退款**：部分退款与剩余额度是真实客诉场景，账本设计时预留部分金额维度（判断）。
- **支付回调重复入账**：靠业务单号唯一键幂等，网关重复通知是常态（判断）。
- **Kill Bill 表语义待查**：`invoice_parent_children` 等表的存在已核实，但字段级业务语义未读官方文档（docs.killbill.io），引用前自行核对 [1]。
- **许可证**：Lago AGPL-3.0 的传染性边界，SaaS 化二次分发需过法务 [2]。

- **退款去改历史流水**：错账用方向相反的冲正行对冲，绝不 UPDATE 原行，否则审计链断裂（判断）。
- **账期用服务器本地时区**：calendar 基准必须固定时区口径，跨时区用户会对不上账期切换点（判断）。

### 什么时候不该这么做

判断：账务设计里最贵的错误是「省掉流水」。

- 用一个余额字段加减钱：无审计、并发下对不上、错账无法回溯，真实资金系统不要这么存（判断，见「方案对比」）。
- 把用量事件明细直接塞进 OLTP 订单库：事件量随用量线性增长，聚合前先分流，学 OpenMeter 的 OLAP/OLTP 分工 [3]。
- 退款只实现全额路径：客诉一定会出现部分退款，ledger 的金额与类型要一开始按部分金额设计（判断）。
- 直接改 AGPL 项目二次商用分发：Lago 的 AGPL-3.0 传染性没过法务不要碰 [2]。
- 余额变更放在长事务里现算：并发下超扣；余额变更走流水追加加唯一约束，读走快照列（判断，见「推荐方案」）。

## 面试追问

- 余额怎么算又快又准？→ 平时读 `balance_after` 快照，定期用流水聚合校验快照（判断，见「推荐方案」）
- 冻结和扣减为什么分两步？→ 预授权要可逆，直接扣减失败后回滚链路长且易错（判断，见「关键流程」）
- 订阅升级当期账单怎么算？→ 先定 calendar/anniversary 口径，再沿 previous_subscription 链算差价（见「推荐方案」）[2]
- 为什么账务表都配 history 影子表？→ Kill Bill 范式：任何变动留历史行，审计不依赖日志系统（见「推荐方案」）[1]
- 发票和流水是什么关系？→ 流水是资金事实，发票是税务凭证，两者靠业务单号关联而非合并存储（判断）
- metering 的事件要保存多久？→ 聚合结果长期留、明细按审计要求归档到冷存储（判断，成本口径参考 [3] 的冷热分离思想）

- 为什么余额必须流水化？→ 可审计、可回放，并发追加优于原地更新（见「方案对比」「推荐方案」）
- 复式记账的恒等式是什么？→ 每笔交易借贷两方金额相等，总账恒平（判断：会计恒等式常识）
- 冻结金额和直接扣减的差别？→ 预授权场景下可见余额 vs 可用余额（见「关键流程」）
- metering 和 billing 的边界在哪？→ 事件 → 聚合归计量，定价 → 发票归计费，OpenMeter/Lago 分工（见「推荐方案」）[2][3]
- Kill Bill 怎么保证可审计？→ 主表 + history 影子表，任何变动留历史行（见「推荐方案」）[1]
- 订阅升降级怎么建模？→ previous_subscription 链 + 终止时退款策略枚举（见「推荐方案」）[2]

- 流水表怎么分区归档？→ 按 created_at 范围分区，历史分区整体归档，在线表保持小（判断）
- balance_after 在并发下会错吗？→ 同账户必须串行入账（账户级锁或单线程分区），快照链才连续（判断）
- 钱包和账本什么关系？→ 钱包是账户视图，账本是事实源，钱包余额从账本推导（判断）
- 充值没到账怎么排查？→ 拿网关单号查账本，查不到即入账失败，唯一键挡重复（判断，见「关键流程」）
- 用量超出套餐怎么计费？→ Lago 用 usage_thresholds 做超额阈值与加价（见「推荐方案」）[2]
- 订阅暂停怎么建模？→ 状态机加「暂停」态，不要复用 canceled，语义和续费路径都不同（判断）
- 发票金额和流水对不上以谁为准？→ 流水是资金事实，发票是开票口径，差异走调整项（判断）
- 复式记账的最小实现要几张表？→ 账户表加分录表，每笔两行方向相反金额相等（判断）
- Kill Bill 为什么每个模块一份 ddl.sql？→ 模块化部署与独立演进，迁移互不牵连（判断，组织方式见 [1]）
- 多币种怎么入账？→ 原币与折算币双金额落流水，汇率随每笔定格（判断）
- metering 的幂等键用什么？→ 来源系统加事件唯一 ID，重复上报在入口去重（判断）
- 对账周期怎么定？→ 日级增量加月级全量，差异出对账报表再人工处理（判断）

## 来源

- [1] [oss] killbill/killbill，Apache-2.0。DDL 位置：`invoice/src/main/resources/org/killbill/billing/invoice/ddl.sql`、`subscription/src/main/resources/org/killbill/billing/subscription/ddl.sql`；account/payment/usage/entitlement/catalog/tenant/util 等模块同构各持一份 ddl.sql。https://github.com/killbill/killbill
- [2] [oss] getlago/lago-api，AGPL-3.0。订阅模型在 `app/models/subscription.rb`；meta 仓库 https://github.com/getlago/lago
- [3] [oss] openmeterio/openmeter，Apache-2.0。ClickHouse 事件表建于 `openmeter/streaming/clickhouse/connector.go`；Postgres 迁移在 `tools/migrate/migrations/`。https://github.com/openmeterio/openmeter

## 延伸阅读

- 专栏《分布式金融架构课》
- 专栏《从0开始学架构》，作者李运华
