# Kill Bill：订阅计费行业的数据建模与数据库优化

> 一句话定位：Kill Bill 是 2010 年起生产运行的开源订阅计费与支付平台（自托管，支持多网关、用量计费、dunning），Java + MySQL（兼容 PostgreSQL）；最值得学的是它怎么让「账本不可变」成为 schema 的物理事实——事件溯源的订阅状态、影子历史表 + 统一审计、链式冲正的发票、XML 状态机驱动的支付三层模型、每行冗余 tenant/account 的多租户骨架。

## 概况

| 项 | 内容 |
| --- | --- |
| 仓库 | killbill/killbill @ commit 66ad031（任务给定的快照锚点；快照内无 `.git`，commit 无法本地复核）[1] |
| 行业 | 订阅计费与支付（SaaS 订阅、用量计费、发票、催收、多网关支付） |
| 技术栈与数据库 | Java（JDBI + StringTemplate 生成 SQL）；主数据库 MySQL（DDL 声明 InnoDB + utf8_bin，`account/src/main/resources/org/killbill/billing/account/ddl.sql:1,35`），兼容 PostgreSQL（方言脚本 `util/src/main/resources/trimAccount-postgresql.sql` 等存在、锁管理器按引擎分支 `util/src/main/java/org/killbill/billing/util/glue/GlobalLockerModule.java:31,47`）；DDL 按「模块 ddl.sql + flyway 风格迁移目录」组织 |
| 许可证 | Apache License 2.0。依据：快照根目录 `LICENSE:1-4` 的标准 Apache 2.0 文本 |
| 规模 | 约 5.9k star（任务给定，快照内无法复核）；表数量：59 张（口径：10 个模块 ddl.sql 共 63 张，排除框架/设施表 sessions、node_infos、service_broadcasts、tenant_broadcasts 共 4 张；各模块计数 invoice 10、util 17、payment 9、catalog 9、subscription 6、account 4、tenant 3、entitlement 2、beatrix 2、usage 1，数法为对各 ddl.sql 执行 `grep -ci "create table"`；jaxrs 模块无 SQL 文件） |
| Schema 文件 | 各模块 `*/src/main/resources/org/killbill/billing/*/ddl.sql`（基线建表）；同目录 `migration/`（flyway 风格演进）；通用 SQL 模板 `util/src/main/resources/org/killbill/billing/util/entity/dao/EntitySqlDao.sql.stg`（历史表与审计的写入模板） |

项目定位取自官方 README：「open source subscription billing and payments platform, in production since 2010」（`README.md:5`）。判断：这是生产级开源系统，schema 纪律（全库骨架列、影子表、索引命名）明显高于教学项目，适合当「账本类 schema」的参照系；但它的通用性（多租户、多网关、多币种）也意味着比单体业务系统复杂得多。

## 这个项目要解决的建模难题

1. **订阅状态随时间演变且必须可追溯**：升级、降级、暂停、取消都在未来某日生效。Kill Bill 把订阅当前态从行里拿掉——`subscriptions` 行只留骨架，计划与阶段全在 `subscription_events`（事件行带 effective_date + is_active 作废标记，`subscription/src/main/resources/org/killbill/billing/subscription/ddl.sql:7-16`），任意时点状态靠重放。
2. **价目按租户、按日期变化**：基线目录在文件，租户改价落在 `catalog_override_*` 九张表的「定义 + 序号连接」矩阵（`catalog/src/main/resources/org/killbill/billing/catalog/ddl.sql`），价格列 NULL 表示继承基线，`effective_date` 控制生效日。
3. **钱的状态必须比网关回执可靠**：payment（聚合）/ payment_transaction（每次网关操作）/ payment_attempt（每次重试）三层各记一件事（`payment/src/main/resources/org/killbill/billing/payment/ddl.sql`），`state_name` 由 XML 声明的状态机（`payment/src/main/resources/org/killbill/billing/payment/PaymentStates.xml:40-44`）驱动，external_key 体系做幂等。
4. **已提交的账不能改**：发票修复走「新增调整行 + linked_item_id 链」（`invoice/src/main/resources/org/killbill/billing/invoice/ddl.sql:70`），收款冲正走 `linked_invoice_payment_id` 链（`:187`）；任何主表变更都伴随影子 history 行与统一 audit_log 行，由通用 DAO 模板在同一事务生成（`util/src/main/resources/org/killbill/billing/util/entity/dao/EntitySqlDao.sql.stg:426-451`）。
5. **多租户与横切挂件不污染业务表**：每行冗余 `tenant_record_id`（+ 账户级对象再加 `account_record_id`），租户配置走 `tenant_kvs` KV 表（`tenant/src/main/resources/org/killbill/billing/tenant/ddl.sql:22-35`），任意对象的自定义属性与标签用 `object_id + object_type` 泛指两件套（`util/src/main/resources/org/killbill/billing/util/ddl.sql:7-8`）。

## 骨干实体关系

```mermaid
erDiagram
    tenants ||--o{ accounts : "tenant_record_id"
    accounts ||--o{ bundles : "账户下分组"
    bundles ||--o{ subscriptions : "bundle 内订阅"
    subscriptions ||--o{ subscription_events : "事件溯源"
    accounts ||--o{ blocking_states : "blockable_id 泛指"
    accounts ||--o{ invoices : "账本"
    invoices ||--o{ invoice_items : "类型化明细"
    invoices ||--o{ invoice_payments : "收款/冲正桥"
    payments ||--o{ invoice_payments : "payment_id"
    accounts ||--o{ payments : "支付聚合"
    payments ||--o{ payment_transactions : "网关操作"
    payments ||--o{ payment_attempts : "重试尝试"
    accounts ||--o{ payment_methods : "插件指针"
    subscriptions ||--o{ rolled_up_usage : "预聚合用量"
```

未画入但重要的关系：每张主表配一张 `*_history` 影子表（全库约 40 张）；custom_fields/tags 以 `object_id + object_type` 泛指挂到任意对象；audit_log 以 `(table_name, target_record_id)` 寻址全库。

## 子域与深读

业务表 59 张分五个子域。全部表清单见[领域对象全景](../detail/billing-killbill/object-map.md)；每个核心子域有深读一篇。每个子域每张表的全部字段见「表结构」一列的文件，由提取脚本从源码生成，不做概括。

| 子域 | 解决什么问题 | 表数 | 深读 | 表结构 |
| --- | --- | --- | --- | --- |
| 账户与租户 | 向谁收钱、SaaS 隔离边界、租户配置 | 6 | [账户与租户深读](../detail/billing-killbill/account-tenant.md) | [schema](../detail/billing-killbill/schema/account-tenant.md) |
| 订阅与目录 | 订阅生命周期、通用阻断状态机、租户价目覆盖、用量预聚合 | 18 | [订阅与目录深读](../detail/billing-killbill/subscription-catalog.md) | [schema](../detail/billing-killbill/schema/subscription-catalog.md) |
| 发票 | 类型化账本、冲正链、父子合并、幂等追踪 | 10 | [发票深读](../detail/billing-killbill/invoice.md) | [schema](../detail/billing-killbill/schema/invoice.md) |
| 支付 | 三层支付模型、XML 状态机、幂等键体系 | 9 | [支付深读](../detail/billing-killbill/payment.md) | [schema](../detail/billing-killbill/schema/payment.md) |
| 平台设施 | 自定义字段/标签、统一审计、DB 队列、管理员鉴权 | 16 | [平台设施深读](../detail/billing-killbill/platform-infra.md) | [schema](../detail/billing-killbill/schema/platform-infra.md) |

## 骨干表逐列解读

18 组骨干表覆盖五个子域。通例先记一句：**每张表都有 `record_id serial` 内部主键 + `id varchar(36)` 对外 UUID（唯一索引）+ 审计四列（created_by/date、updated_by/date）+ `tenant_record_id` 冗余列**（账户级对象再加 `account_record_id`）；以下只展开非显然列，索引与该表的主要查询单列。

### 1. accounts —— 账户：计费参数与人合并档（`account/ddl.sql:4-43`）

表结构：键三件套（record_id/id/external_key）+ 审计骨架；身份列 email/name/first_name_length；地址八列内联（address1/2、company_name、city、state_or_province、country、postal_code、locale、phone）；其余展开：
- `currency varchar(3)`、`billing_cycle_day_local int`：账户币种与本地账单日。
- `reference_time datetime NOT NULL` + `time_zone varchar(50) NOT NULL`（`:16-17`）：账户的参考时间与时区——试用期与账期按本地时区计算。
- `parent_account_id`（`:13`）+ `is_payment_delegated_to_parent`（`:14`）：父子层级 + 付款责任上移开关，支撑合并账单。
- `payment_method_id`（`:15`）：默认支付方式指针内联。
- `notes varchar(4096)`（`:27`）：长备注列。
主要查询与索引：`(external_key, tenant_record_id)` 唯一（`:37`）是集成方标准入口；搜索走 `(email|company_name|name, tenant_record_id)` 三个索引（`:40-42`）；租户全量扫描 `(tenant_record_id, record_id)`（`:43`）；找子账户 parent_account_id（`:38`）。

### 2. account_history —— 影子历史表机制的代表（`account/ddl.sql:46-82`）

表结构：与主表逐列同构 + `target_record_id`（指向主表 record_id）+ `change_type varchar(6)`。全库每张主表都有一张这样的影子表（约 40 张），写入由通用模板 `addHistoriesFromTransaction` 在同一事务生成（`EntitySqlDao.sql.stg:426-440`）。
设计意图：回答「这行数据在每个时点的完整字段值」；审计的「谁为何改」另存 audit_log（见第 17 组），两者用 (table_name, target_record_id) 关联。
主要查询与索引：`getHistoryForTargetRecordId` 按 target_record_id 升序（`EntitySqlDao.sql.stg:412-424`），走 history 表的 target_record_id 索引（`account/ddl.sql:80`）；租户扫描 `(tenant_record_id, record_id)`（`:82`）。

### 3. tenants + tenant_kvs —— SaaS 边界与租户配置（`tenant/ddl.sql:4-35`）

表结构：tenants 键三件套 + `api_key/api_secret/api_salt`（`:8-10`，api_key 唯一 `:18`）；tenant_kvs 是 `tenant_record_id + tenant_key varchar(255) + tenant_value mediumtext` 的 KV 表（索引 `(tenant_record_id, tenant_key)`，`:35`，非唯一）。
设计意图：租户配置（目录覆盖、模板、dunning 参数）不做成列而做成 KV——配置项无限膨胀时只加行；api_salt 暗示 secret 加盐存储（未核实哈希方式）。
主要查询与索引：api_key 唯一索引定位租户；KV 按租户 + key 读配置。

### 4. subscriptions —— 订阅骨架：状态外置、只留进度（`subscription/ddl.sql:60-78`）

表结构：键三件套 + 骨架；`bundle_id`（索引 `:81`）、`category varchar(32)`、`start_date`/`bundle_start_date`；`charged_through_date datetime`（`:69`）——已计费到的日期，反范式在行内，下次出账的起点。
设计意图：没有 plan/phase 列——当前计划在事件表（第 5 组）重放；行上唯一反范式的是「计费进度」，因为它是每周期都要读写的热数据。
主要查询与索引：external_key 租户内唯一（`:80`）、bundle_id（`:81`）、(tenant_record_id, account_record_id)（`:82`）；出账扫描按 charged_through_date（无专索引，见性能节）。

### 5. subscription_events —— 事件溯源的订阅状态（`subscription/ddl.sql:3-28`）

表结构：`event_type varchar(15)` + `user_type varchar(25)`、`effective_date datetime NOT NULL`、`plan_name`/`phase_name`/`price_list_name`/`billing_cycle_day_local`/`quantity`（事件生效时的计划快照）、`is_active boolean`（作废标记）。
设计意图：未来变更是未来日期的事件行；撤销变更 = 置 is_active=false 重插修正行——事件内容列从不 UPDATE。
主要查询与索引：**双索引对应当重放的两条路径**——`idx_ent_1 (subscription_id, is_active, effective_date)`（`:26`）取 active 事件按时间序；`idx_ent_2 (subscription_id, effective_date, created_date, id)`（`:27`)给同日多事件稳定排序。

### 6. blocking_states —— 跨对象通用阻断状态机（`entitlement/ddl.sql:3-26`）

表结构：`blockable_id varchar(36)`（泛指账户/bundle/订阅）+ `type varchar(20)` + `state varchar(50)` + `service varchar(20)`（设置方系统）+ 三布尔位 `block_change`/`block_entitlement`/`block_billing`（`:11-13`）+ `effective_date` + `is_active`。
设计意图：「暂停」拆成三个可组合维度——欠费停机挡 entitlement+change、放行 billing；争议期反之。一张表服务所有对象的阻断语义，账户行上因此没有 status 列。
主要查询与索引：按 blockable_id 查 active 阻断（索引 `:24`）；租户/账户扫描 `:26`。

### 7. catalog_override 九表 —— 租户价目覆盖矩阵（`catalog/ddl.sql`）

表结构：「定义表 + 序号连接表」成对五层——plan_definition（parent_plan_name + effective_date + is_active，`:4-13`）→ phase_definition（currency + fixed/recurring price 可 NULL = 继承基线，`:17-29`）→ usage_definition（`:45-58`）→ tier_definition（`:61-72`）→ block_definition（bsize/max/price，`:75-88`）；连接层 plan_phase/phase_usage/usage_tier/tier_block 用 int 序号列保序、两侧 record_id 引用（`:32-42,91-129`）。
设计意图：基线目录在文件里，DB 只存租户改价增量——`effective_date` 控制「从哪天起新价」，NULL 价格继承基线，索引全部 tenant_record_id 打头。
主要查询与索引：按 (tenant_record_id, parent_XXX_name, currency) 前缀索引（`:29,42,58,72,88,102,116,129`）装配某租户某生效日的目录覆盖。

### 8. rolled_up_usage —— 用量预聚合（`usage/ddl.sql:4-22`）

表结构：`subscription_id` + `unit_type` + `record_date` + `amount decimal(18,9)` + `tracking_id varchar(128)`。
设计意图：只存按天/月预聚合的用量，原始明细在 meter 模块（`usage/README.md:1-2`）；tracking_id 是计量幂等键。
主要查询与索引：`(tracking_id, subscription_id, tenant_record_id)`（`:22`）做入账查重；subscription_id（`:19`）拼发票时取用量。

### 9. invoices —— 发票头：元数据与状态，不含金额（`invoice/ddl.sql:123-147`）

表结构：`account_id`、`invoice_date` + `target_date`（计划出账日 vs 实际，`:128-129`）、`currency`、`status varchar(15) DEFAULT 'COMMITTED'`（`:131`）、`parent_invoice bool`（`:133`）、`grp_id varchar(36)`（`:134`）。
设计意图：金额不在头表——头是纯元数据，金额是明细聚合；默认 COMMITTED 的账本语义（提交后才可见）。
主要查询与索引：account_id（`:142`）、(tenant_record_id, record_id)（`:147`，2025-09 迁移补建）、grp_id（`:144`）、currency（`:145`，2024 迁移补建）、(account_record_id, record_id)（`:146`）。

### 10. invoice_items —— 类型化明细：一行一语义 + 目录版本钉死（`invoice/ddl.sql:49-84`）

表结构：`type varchar(24)`（FIXED/RECURRING 等可证，`invoice/src/main/java/org/killbill/billing/invoice/dao/DefaultInvoiceDao.java:128-129`）+ 归属五列（invoice_id/account_id/child_account_id/bundle_id/subscription_id）+ 计划快照（product_name/plan_name/phase_name/usage_name/`catalog_effective_date`，`:60-64`）+ 期间（start_date/end_date）+ `amount numeric(15,9)`/`rate`/`quantity decimal(18,9)`/currency + `linked_item_id`（调整链，`:70`）+ `item_details text`。
设计意图：把「当时按哪个版本的目录、哪个计划、哪个期间记账」钉死在行上，价目回改不影响历史；调整不 UPDATE 原行而是新增行沿链挂。
主要查询与索引：invoice_id（`:81`）拼发票页；subscription_id（`:80`）按订阅对账；account_id（`:82`）；linked_item_id（`:83`）追调整链；(tenant_record_id, account_record_id)（`:84`）。

### 11. invoice_payments —— 发票与支付的桥 + 冲正链（`invoice/ddl.sql:175-200`）

表结构：`invoice_id` + `payment_id`（可空）+ `type varchar(24)`（ATTEMPT/REFUND 等，未全核实）+ `amount` + `currency`/`processed_currency` 双币（`:184-185`）+ `payment_cookie_id`（网关操作追踪号，`:186`）+ `linked_invoice_payment_id`（冲正链，`:187`）+ `status`（`:188`）。
设计意图：发票与支付多对多，桥承载「净收款」的合成；冲正走链不走 UPDATE。
主要查询与索引：invoice_id（`:196`）、payment_id（`:198`）、linked（`:197`）、payment_cookie_id（`:199`）、(tenant_record_id, account_record_id)（`:200`）。

### 12. invoice_billing_events + invoice_tracking_ids —— 发票的证据与幂等（`invoice/ddl.sql:246-258,3-23`）

表结构：billing_events 是 invoice_id 唯一（`:258`）的 1:1 存档表，`billing_events blob`（`:251`）序列化生成依据；tracking_ids 是 `tracking_id + invoice_id + subscription_id + unit_type + record_date` 的入账登记。
设计意图：「这张发票为什么长这样」永远可审计（读存档而非重放订阅事件）；外部用量入账先查追踪表防重。
主要查询与索引：billing_events 按 invoice_id 唯一索引；tracking_ids 按 (tenant_record_id, account_record_id, record_date)（`:21`）核对某账户某天入账。

### 13. payments —— 支付聚合：只有状态没有金额（`payment/ddl.sql:105-127`）

表结构：`account_id` + `payment_method_id` + external_key + `state_name varchar(64)` + `last_success_state_name varchar(64)`（`:112-113`）。
设计意图：金额全在 transactions，聚合行是纯状态机位；`last_success_state_name` 让重试从最后成功点恢复。
主要查询与索引：external_key 租户内唯一（`:123`）；`(tenant_record_id, state_name)`（`:126`）扫滞留非终态的支付做对账/修复；account_id（`:124`）。

### 14. payment_transactions —— 逐网关操作：双口径金额 + 错误留档（`payment/ddl.sql:152-180`）

表结构：`payment_id` + `attempt_id` + `transaction_external_key`（操作级幂等键）+ `transaction_type`/`transaction_status` + `effective_date` + 金额四列（amount/currency 请求口径、processed_amount/processed_currency 网关实扣口径，`:161-164`）+ `gateway_error_code varchar(32)`/`gateway_error_msg text`（`:166-167`）。
设计意图：应收与实扣分开列，多币种卡扣汇差在 schema 上有位置；网关错误原文落库，排障不翻后台。
主要查询与索引：payment_id（`:177`）、transaction_external_key（`:178`）按业务键查操作、transaction_status（`:179`）扫失败操作。

### 15. payment_attempts —— 重试的物理单元（`payment/ddl.sql:3-31`）

表结构：`transaction_id` + 三层 external_key 全冗余 + `state_name varchar(32)`（离开状态机时的位置）+ `plugin_name varchar(1024)` + `plugin_properties mediumblob`（`:16-17`，插件透传属性序列化）。
设计意图：一次购买三次重试 = 三行 attempt，每次都带全参数可重放；blob 让插件属性跨请求存活。
主要查询与索引：transaction_id（`:27`）取一次操作的全部尝试；state_name（`:29`）、(tenant_record_id, account_record_id)（`:31`）。

### 16. payment_methods —— 支付方式 = 插件指针，卡号永不落库（`payment/ddl.sql:61-81`）

表结构：`account_id` + `plugin_name varchar(50)` + `is_active`。
设计意图：无 PAN/有效期/token 内容列——敏感数据在网关或插件侧，Kill Bill 只持「哪个插件管这张支付工具」的引用；换卡 = 旧行失活新行插入。
主要查询与索引：external_key 租户内唯一（`:78`）、plugin_name（`:79`）按插件统计、account 维度（`:80`）。

### 17. audit_log —— 一张表审计全库（`util/ddl.sql:139-159`）

表结构：`table_name varchar(50)` + `target_record_id` + `change_type` + `created_by` + `reason_code`/`comments`（业务透传的「为什么改」）+ `user_token`；`account_record_id` 可 NULL（注释举例 tenant_kvs 审计，`:151-153`）。
设计意图：不每表一张审计，而用 (table_name, target_record_id) 寻址；写入由通用模板 `insertAuditsFromTransaction` 同事务生成（`EntitySqlDao.sql.stg:443-451`）。
主要查询与索引：`(table_name, target_record_id)`（`:156`）回答「这行发生过什么」；created_by（`:157`）回答「谁干的」；`(target_record_id, table_name, tenant_record_id)`（`:159`，via_history）从历史表反查审计（`util/src/main/java/org/killbill/billing/util/dao/AuditSqlDao.java:63`）。

### 18. notifications + bus_events —— DB 队列：三列认领协议（`util/ddl.sql:163-227`）

表结构（两表同构）：`class_name` + `event_json text` + `user_token` + `creating_owner`/`processing_owner`/`processing_state`/`processing_available_date`（认领协议四列）+ `error_count` + `search_key1`/`search_key2`（账户/租户的双冗余键，命名非正式）。
设计意图：没有 MQ 时的任务队列——条件 UPDATE 认领、available_date 做重试退避、error_count 记失败次数；bus_events 外发 webhook 类事件，search_key1 可 NULL（注释 `:221`：TagDefinition 事件无账户）。
主要查询与索引：notifications 三组轮询索引 `(effective_date, processing_state, processing_owner, processing_available_date)`、`(processing_state, processing_owner, processing_available_date)`、`(effective_date, created_date)`（`:182-184`）；bus_events `(processing_state, processing_owner, processing_available_date)`（`:226`）；租户/账户扫描 `(search_key2, search_key1)`（`:185,227`）。

## 性能与数据库优化

1. **双层主键**：`record_id serial` 聚簇顺增（写无页分裂）+ `id varchar(36)` 对外唯一索引（如 `account/ddl.sql:5-6,34,36`）——审计寻址用窄的 record_id（`target_record_id bigint`），API 面用 UUID。
2. **租户打头的批量扫描索引**：`(tenant_record_id, record_id)` 系列（`account/ddl.sql:43`、`invoice/ddl.sql:147` 等），2025-09 一次迁移给 custom_fields/tags 及 history 六表批量补齐（`util/src/main/resources/migration/V20250917094127__tags_custom_fields_index.sql:1-6`）——骨架列建库就有、索引随租户级导出/清退负载补，是可核实的演进节奏。
3. **事件重放双索引**：subscription_events 的 idx_ent_1（active 重放）与 idx_ent_2（同日稳定排序，带 created_date + id 兜底）（`subscription/ddl.sql:26-27`）。
4. **队列轮询的三种列序**：notifications 的 idx_comp_where / idx_update / idx_get_ready（`util/ddl.sql:182-184`）分别服务按时间取待办、按状态认领更新、按创建序取就绪——一条轮询 SQL 被三种复合索引分别覆盖。
5. **账户搜索索引组**：(email|company_name|name, tenant_record_id) 三连（`account/ddl.sql:40-42`），全部租户内限定。
6. **按负载补索引的迁移序列**：invoices.currency（2024-01，`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20240116152343__invoice_index.sql:1`）、bus_ext_events_history.created_date（2025-07，`beatrix/src/main/resources/org/killbill/billing/beatrix/migration/V20250714100625__created_date_index.sql:1`）、tenant_kvs 的 (tenant_record_id, tenant_key) 替换旧单列索引（`tenant/src/main/resources/org/killbill/billing/tenant/migration/V20181205101746__tenant_tenant_kvs_trid_key_idx.sql:1-2`）——索引不是一次性设计，而是随可核实的负载演进。
7. **排序与分页下推到 SQL**：通用模板的 `get(offset, rowCount, orderBy)` 生成 `limit :rowCount offset :offset`（`EntitySqlDao.sql.stg:149-160`）；大批量导出走 `getRecordIdAtOffset` 只取 record_id（`limit 1 offset :offset`，`:165-171`）——先用窄列探测再取整行，减轻深分页负担。
8. **大小写敏感排序规则**：全库 `CHARACTER SET utf8 COLLATE utf8_bin`（如 `account/ddl.sql:35`）——external_key/plan_name 等业务键区分大小写，避免隐式大小写归并导致的键冲突；代价是英文名字的模糊匹配要应用层处理（判断）。
9. **双方言兼容**：DDL 用 `/*! ... */` 条件注释写 MySQL 特性（unsigned 等），PostgreSQL 走镜像脚本（`util/src/main/resources/trimAccount-postgresql.sql` 等存在），锁管理器按引擎选择（`util/src/main/java/org/killbill/billing/util/glue/GlobalLockerModule.java:31,47`）。
10. **读到的反面证据**：全库无分区、无外键约束、payments 等大表无 created_date 索引——Kill Bill 把一致性与寻址做到极致，把容量治理（分区/归档）留给部署方（判断，DDL 全量核对所得）。

## 可迁移的建模模式

| 模式 | 一句话 | 本项目证据 | 照搬时要注意 |
| --- | --- | --- | --- |
| 多租户隔离、幂等与去重 | 每行冗余 tenant_record_id（+account_record_id）且索引租户打头；业务方键 external_key 租户内唯一 | `account/ddl.sql:33,37,43`、payments 唯一键 `payment/ddl.sql:123`、usage tracking_id `usage/ddl.sql:22` | 每条业务 SQL 都必须带租户条件——Kill Bill 用 DAO 模板统一注入（`EntitySqlDao.sql.stg:421`），手写 SQL 的团队要自己立纪律 |
| 审计与历史版本 | 影子 history 表（逐列同构 + target_record_id）与统一 audit_log 由 DAO 模板同事务写入 | `EntitySqlDao.sql.stg:426-451`、`util/ddl.sql:139-159`、`account/ddl.sql:46-82` | 写放大近一倍（约 40 张影子表），高频写场景考虑事件表替代；change_type 取值语义未在快照核实 |
| 状态机、账本与流水 | 订阅状态用事件行重放（effective_date + is_active），发票修复走 linked 链，支付状态由 XML 声明驱动 | `subscription/ddl.sql:7-27`、`invoice/ddl.sql:70,187`、`PaymentStates.xml:40-44` | 事件内容列不可 UPDATE 的纪律要代码保证（库内无约束）；type/status 全是自由字符串，跨语言集成要防枚举漂移 |
| 任务与队列 | DB 队列三列认领协议（owner/state/available_date）+ error_count 退避 + history 归档 | `util/ddl.sql:163-227` 的 notifications/bus_events 与轮询索引 `:182-184,226` | 无优先级与死信态，任务量大轮询压力大；Kill Bill 生产常配外部队列，DB 队列是保底（判断） |
| 自定义字段（EAV）、身份与凭据映射 | object_id + object_type 泛指挂载自由 KV 与标签；支付方式只是插件指针，凭据加盐落库 | `util/ddl.sql:4-24,52-114`、`payment/ddl.sql:61-81`、`tenant/ddl.sql:8-10` | 泛指无外键，孤儿行要靠扫描清理；value 列 varchar(255) 限长；卡号类敏感数据必须留在网关侧 |
| 其他（双层主键：内部顺增 record_id + 对外 UUID id） | 聚簇序、对外稳定、审计窄键三赢的主键设计 | `account/ddl.sql:5-6,34,36`、`target_record_id bigint`（`account/ddl.sql:49`） | 两个键都要写「哪个键用于什么」的团队约定，混用会立刻失控；UUID 生成策略（是否有序）未核实 |

## 来源

- [1] [oss] killbill/killbill @ 66ad031，Apache License 2.0（依据：快照根目录 `LICENSE:1-4` 的标准 Apache 2.0 文本）。快照经 GitHub tarball 获取，未提交到本仓库。本文所有 `*/src/main/resources/...`、`util/src/main/java/...` 路径均相对快照根目录，行号对应快照实际文件内容；commit 号由任务给定，快照内无 `.git` 可复核。

## 未核实

- star 数（约 5.9k）与 commit 66ad031 来自任务描述，未在本会话核实。
- change_type、invoice type/status、transaction type/status、processing_state、blocking state 等枚举的完整取值未核实（只核对到直接引用的少数值）。
- catalog 基线目录的存储形式（XML/YAML）与加载代码未在快照内找到文件级证据。
- 出账扫描、发票生成、支付推进等跨表事务的 Java 实现未逐行核对（本文相关结论均标注判断）。
- PostgreSQL 方言的完整度只核对了方言脚本与锁管理器分支的存在，未核对全库 DDL 的 PG 镜像。
- jaxrs 模块确认无 SQL 文件，其会话存储是否复用 util 的 sessions 表未核实。
