# Kill Bill 支付子域深读（payment，9 张表）

> 基线：killbill/killbill 快照（commit `66ad031`，经 GitHub tarball 获取）[1]；所有 `路径:行号` 相对快照根目录，行号以快照实际文件为准。Apache-2.0（快照根目录 `LICENSE:1-4`）。

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/payment.md](schema/payment.md)。

## 1. 子域要解决的业务问题

对接支付网关的本质困难：外部调用会超时、会重试、会部分成功，钱的状态必须比网关的回执更可靠。Kill Bill 的答案是三层模型——**payment**（一笔钱的聚合根）、**payment_transaction**（对网关的一次操作：购买/退款/贷记/撤销）、**payment_attempt**（控制插件驱动的一次状态机尝试）——加上 XML 声明的支付状态机（`payment/src/main/resources/org/killbill/billing/payment/PaymentStates.xml`）驱动 `state_name` 字段流转，external_key 体系保证幂等，敏感卡号永不落库（payment_methods 只是插件指针）。

## 2. 实体与关系

```mermaid
erDiagram
    accounts ||--o{ payments : "account_id"
    accounts ||--o{ payment_methods : "支付方式"
    payments ||--o{ payment_transactions : "每次网关操作"
    payments ||--o{ payment_attempts : "每次状态机尝试"
    payment_transactions ||--o{ payment_attempts : "attempt 挂操作"
    payment_methods ||--o{ payments : "payment_method_id"
```

## 3. 每张表的非显然列、约束与索引

### payments / payment_history（`payment/ddl.sql:105-150`）

- `account_id` + `payment_method_id`（默认方式）+ `external_key varchar(255)`（租户内唯一，`:123`）——业务方发起支付的幂等键。
- `state_name varchar(64)` + `last_success_state_name varchar(64)`（`:112-113`）：当前态与上一个成功态——重试从「最后成功点」恢复，不用重放全部历史。
- 行上**没有金额**：金额、币种都在 transaction 上，payment 是纯状态聚合（判断：避免聚合与明细两处记账）。
- 索引：id 唯一、external_key+tenant 唯一、account_id、(tenant_record_id, account_record_id)、(tenant_record_id, state_name)（`:122-127`）——最后这个复合索引服务「按状态扫支付」（对账/修复任务）。

### payment_transactions / payment_transaction_history（`payment/ddl.sql:152-209`）

- `payment_id`（索引 `:177`）+ `attempt_id varchar(36)`（可空，`:156`）。
- `transaction_external_key varchar(255)`（索引 `:178`）：操作级幂等键——同一业务动作重试传同一 key，网关侧去重。
- `transaction_type varchar(32) NOT NULL`（PURCHASE/REFUND/CREDIT/CAPTURE/AUTHORIZE 类，枚举未核实）+ `transaction_status varchar(50)`（索引 `:179`）。
- 金额四列：`amount`/`currency`（请求口径）+ `processed_amount`/`processed_currency`（网关实扣口径，`:161-164`）——多币种卡扣差异在 schema 上有位置。
- `gateway_error_code varchar(32)` + `gateway_error_msg text`（`:166-167`）：网关错误原文留存，排障不用翻网关后台。
- `effective_date`：操作生效时间。

### payment_attempts / payment_attempt_history（`payment/ddl.sql:3-59`）

- `transaction_id` + `transaction_external_key`（索引 `:27-30`）+ `payment_external_key`：三层键都冗余在 attempt 行，任意层级都能反查尝试。
- `state_name varchar(32)`（索引 `:29`）：这次尝试离开时的状态机状态。
- `plugin_name varchar(1024) NOT NULL`（`:16`）：执行插件名（长字段容忍插件全限定类名）。
- `plugin_properties mediumblob`（`:17`）：插件透传属性序列化存档——网关 3DS 跳转参数、租户自定义属性都在这里，下一次重试原样带回。
- 判断：attempt 是「重试的物理单元」，与 transaction 是 1:N——一次购买可能三次尝试（两次超时一次成功），每行 state_name 记录离开时的位置。

### payment_methods / payment_method_history（`payment/ddl.sql:61-103`）

- `account_id` + `plugin_name varchar(50) NOT NULL`（索引 `:79`）：支付方式 = 「哪个插件管这张支付工具」。
- `is_active boolean`：软删——换卡不改行，新行生效旧行失活。
- **没有任何卡号/PAN/有效期列**：敏感信息在网关（tokenization）或插件侧，Kill Bill 只持引用。判断：这是支付系统数据建模的第一红线，这个 schema 是正面示范。
- 索引：id 唯一、external_key+tenant 唯一、plugin_name、(tenant_record_id, account_record_id)。

### invoice_payment_control_plugin_auto_pay_off（`payment/ddl.sql:212-229`）

- 注释明说「PaymentControlPlugin 暂住在此，直到它成为一等公民插件」（`:212`）：控制插件的持久状态表——记录某账户「自动扣款已关闭」（is_active）。
- `attempt_id`/`payment_external_key`/`transaction_external_key`/`account_id`/`plugin_name` + amount/currency。
- 判断：这是「用表存插件状态」的过渡设计——控制流状态进了业务库，插件一多会各建各表；好处是状态与业务数据同库同事务。

## 4. 状态机与不变量

- **状态机是 XML 声明式的**：`PaymentStates.xml` 定义状态与迁移——AUTH_INIT/AUTH_PENDING/AUTH_SUCCESS/AUTH_FAILED/AUTH_ERRORED（`:40-44`）、CAPTURE_INIT/...（`:97-101`）、PURCHASE_INIT（`:154`）、CREDIT/REFUND 系列（`PaymentStateMachineHelper.java:95-106` 引用的状态名）；每个操作类型一棵状态机，初始化入口 BIG_BANG（`PaymentStates.xml:24`）。`state_name` 列存的就是这些名字，`last_success_state_name` 记「最后踩到的 SUCCESS」。
- **不变量（从 schema 结构推出，判断）**：同一 transaction_external_key 的操作不重复入账（业务幂等）；payment 的 state_name 只能沿 XML 迁移走（守卫在 `PluginControlPaymentAutomatonRunner`，文件存在已核对，逐行未读）；每笔尝试结束必须留下 state_name（否则重试无从恢复）。
- **多网关并发**：payment_methods 的 plugin_name 指向插件，attempt 行的 plugin_name 记实际执行者——一次支付切网关重试时，两行 attempt 可来自不同插件（判断）。

## 5. 典型查询与支撑索引

- **按业务方幂等键取支付**：`payments(external_key, tenant_record_id)` 唯一（`:123`）；操作级同理由 `transactions_key`（`:178`）。
- **对账扫描**：`(tenant_record_id, state_name)`（`:126`）找滞留在非终态的支付；`(transaction_status)`（`:179`）找失败的网关操作。
- **重试恢复**：按 transaction_id 找 attempts（`:27`）取 `plugin_properties` blob 反序列化重放。
- **反查网关操作**：payment_cookie_id 类似物在发票桥表（`invoice/ddl.sql:199`），payment 侧按 transaction_external_key（`:178`）。
- **账户支付方式列表**：account_id（`:124`）+ is_active 过滤。

## 6. 取舍与坑

1. **该学的**：payment/transaction/attempt 三层分离——聚合状态、网关操作、重试尝试各归其位；XML 声明式状态机让「支付到底有哪些态」可审计可配置；last_success_state_name 支持断点重试；双币双额列容纳多币种卡扣；plugin_properties mediumblob 让插件属性可重放；卡号永不落库。
2. **不该照搬的**：external_key 全靠业务方传对的字符串约束（无格式校验列）；state_name/transaction_type/transaction_status 全是自由字符串（判断：库内无字典表，跨语言集成时枚举漂移风险高）；attempt 的 plugin_properties 用 mediumblob（二进制黑盒，跨版本兼容靠插件自觉）。
3. **规模边界**：payments/transactions 按月分区是常见演化（DDL 无分区）；attempts 行数 = 操作数 × 平均重试次数，blob 列让行变重——重试多业务量大的场景要把 plugin_properties 移到 KV/对象存储（判断）。


### 三层模型与两层模型的对照（判断）

常见的两层设计是「支付单 + 流水」（mall 的 oms_order + 第三方回调记录）；Kill Bill 是三层（payment 聚合 / transaction 网关操作 / attempt 状态机尝试）。多出的一层把「重试」物化了：transaction 只在对网关成功改变状态时入账，attempt 记录每次（包括失败的）驱动动作与离开时的状态机位置。判断：对接多网关、重试策略复杂的系统需要第三层；单网关、简单重试的系统两层够用。

### 重试与恢复的时序（判断 + 已核对列）

事务发起 → 插 attempt 行（plugin_properties 带全部网关参数）→ 调网关 → 成功：payment.state_name 推进（XML 迁移），last_success_state_name 更新（`payment/ddl.sql:112-113`）→ attempt 行留下离开时状态；失败/超时：attempt 记 state_name + gateway_error，error 由 ControlPlugin 决定重试（下一次新 attempt 行，blob 原样带回参数）。幂等靠 transaction_external_key：网关侧同一 key 不重复扣。

### 支付方式换绑的软删模式（已核对结构）

`payment_methods.is_active`（`payment/ddl.sql:68`）+ history 表：换卡 = 旧行 is_active=false + 新行插入；账户的 `payment_method_id`（`account/ddl.sql:15`）指向当前默认。判断：这张表不存 token 内容，只存 (plugin_name, 外部 token 的引用关系由插件维护)——换插件供应商时数据模型不动。

### 最小索引与容量建议（全部为判断）

- (tenant_record_id, state_name)（`:126`）已覆盖滞留扫描；补 (account_id, created_date) 支撑账户维度对账页。
- attempts 的 plugin_properties mediumblob（`:17`）重试多时行重，考虑移 KV。
- transactions 按 (payment_id, effective_date) 看操作序列，现有 payment_id 索引（`:177`）够用。
- 分区：payments/transactions 按 created_date 月分区（DDL 无分区）。


### PaymentStates.xml 的状态家族（已核对片段，`payment/src/main/resources/org/killbill/billing/payment/PaymentStates.xml`）

| 操作族 | 状态（xml 中可见） | 行号 |
| --- | --- | --- |
| 初始化 | BIG_BANG_INIT（所有状态机的入口桩） | `:24` |
| 授权 | AUTH_INIT / AUTH_PENDING / AUTH_SUCCESS / AUTH_FAILED / AUTH_ERRORED | `:40-44` |
| 捕获 | CAPTURE_INIT / CAPTURE_PENDING / CAPTURE_SUCCESS / CAPTURE_FAILED / CAPTURE_ERRORED | `:97-101` |
| 购买 | PURCHASE_INIT（及后续态，片段未读完） | `:154` |
| 信用/退款 | CREDIT_PENDING/SUCCESS/FAILED/ERRORED、REFUND_* | `PaymentStateMachineHelper.java:95-106`（引用处） |

每个操作族一棵状态机，`state_name varchar(64)`（`payment/ddl.sql:112`）存的就是这些字符串。PENDING 态的存在说明设计考虑了异步网关回调——状态停在 PENDING 等回调或轮询推进（推进代码未读）。

### payment_transactions 的列按职责分组（全部列已核对，`payment/ddl.sql:153-175`）

| 分组 | 列 | 说明 |
| --- | --- | --- |
| 键 | record_id、id、attempt_id、payment_id、transaction_external_key | 操作级幂等键（`:157,165,177-178`） |
| 语义 | transaction_type、transaction_status、effective_date | 类型与状态都索引（`:179`） |
| 金额 | amount/currency、processed_amount/processed_currency | 应收 vs 实扣双口径（`:161-164`） |
| 网关 | gateway_error_code varchar(32)、gateway_error_msg text | 错误原文留存（`:166-167`） |
| 骨架 | 审计四列 + 双冗余外键 | 公共骨架 |

### 幂等键的层级表（已核对索引）

| 层 | 键 | 唯一性 | 行号 |
| --- | --- | --- | --- |
| 支付聚合 | payments(external_key, tenant_record_id) | 唯一 | `:123` |
| 网关操作 | payment_transactions(transaction_external_key) | 索引非唯一（去重靠查询，判断） | `:178` |
| 发票桥联动 | invoice_payments(payment_cookie_id) | 索引 | `invoice/ddl.sql:199` |

判断：只有聚合层强唯一；操作层与桥层用普通索引 + 应用查询防重——外部键的唯一性最终由业务方纪律保证，跨系统集成时要评估「重复外部键」的容错。


### 控制插件的状态表（已核对结构，`payment/ddl.sql:212-229`）

`invoice_payment_control_plugin_auto_pay_off` 记录「某账户自动扣款被关闭」：account_id + is_active + 关联的 attempt/payment/transaction 键。DDL 注释明说「PaymentControlPlugin lives here until this becomes a first class citizen plugin」（`:212`）——控制插件（在扣款前决定是否放行的钩子）的状态先落在本库。判断：给「在支付前可拦截」的能力留了持久化位置；照搬时的启示是控制流状态与业务数据同库，能同事务一致地读改。


### payments 行上为什么没有金额（判断，结构已核对）

金额四列（amount/processed_amount + 双币种）全部在 payment_transactions（`payment/ddl.sql:161-164`），payments 行只有状态（`:112-113`）。一笔支付可以 PURCHASE 后又 REFUND，聚合行的「金额」没有单一真值；金额的「当前净值」由 transactions 合成。照搬前要接受代价：列表页展示金额需要带出主 transaction 或冗余列（Kill Bill 未冗余，判断）。

## 来源

1. [oss] killbill/killbill 快照（commit 由任务给定），Apache License 2.0（快照根目录 `LICENSE:1-4`）。快照经 GitHub tarball 获取。行号对应快照实际文件内容。

## 未核实

- PaymentStates.xml 的完整状态/迁移清单（只读头部与 AUTH/CAPTURE/PURCHASE 段）。
- PluginControlPaymentAutomatonRunner 的状态守卫逻辑未逐行核对。
- transaction_type/status 的完整枚举未核实。
- plugin_properties 的序列化格式未核实。
- attempt 与 transaction 的 1:N 写入时机（每次重试前/后）未读代码。
