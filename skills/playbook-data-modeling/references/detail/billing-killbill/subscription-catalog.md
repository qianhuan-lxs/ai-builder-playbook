# Kill Bill 订阅与目录子域深读（subscription + entitlement + catalog + usage，18 张表）

> 基线：killbill/killbill 快照（commit `66ad031`，经 GitHub tarball 获取）[1]；所有 `路径:行号` 相对快照根目录，行号以快照实际文件为准。Apache-2.0（快照根目录 `LICENSE:1-4`）。

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/subscription-catalog.md](schema/subscription-catalog.md)。

## 1. 子域要解决的业务问题

订阅计费最难的两件事都在这里：**订阅状态会随时间演变**（升级、降级、暂停、取消都要在某个生效日生效，且必须可追溯），**价目会随租户和日期变化**（每个 SaaS 租户要能改价、要能「从下周起生效」）。Kill Bill 的答案：订阅当前态不在行内，而是「事件溯源」——`subscription_events` 记录每次变更的生效日与内容，重放 active 事件得到任意时点的订阅状态；目录基线在代码/YAML，租户改价落在 `catalog_override_*` 九张表的覆盖矩阵；用量计费只存预聚合（`rolled_up_usage`），原始明细归 meter 模块（`usage/README.md:1-2`）。

## 2. 实体与关系

```mermaid
erDiagram
    accounts ||--o{ bundles : "账户下分组"
    bundles ||--o{ subscriptions : "bundle 内订阅"
    subscriptions ||--o{ subscription_events : "生命周期事件"
    accounts ||--o{ blocking_states : "blockable_id 泛指任意对象"
    catalog_override_plan_definition ||--o{ catalog_override_plan_phase : "计划-阶段"
    catalog_override_phase_definition ||--o{ catalog_override_plan_phase : ""
    catalog_override_plan_definition ||--o{ catalog_override_phase_usage : ""
    catalog_override_usage_definition ||--o{ catalog_override_phase_usage : ""
    catalog_override_usage_definition ||--o{ catalog_override_usage_tier : ""
    catalog_override_tier_definition ||--o{ catalog_override_usage_tier : ""
    catalog_override_tier_definition ||--o{ catalog_override_tier_block : ""
    catalog_override_block_definition ||--o{ catalog_override_tier_block : ""
    subscriptions ||--o{ rolled_up_usage : "按订阅聚合用量"
```

## 3. 每张表的非显然列、约束与索引

### bundles / bundle_history（`subscription/ddl.sql:110-151`）

- `external_key varchar(255)` 租户内唯一（`:127`）；`account_id`；审计四列 + 双冗余外键。
- bundle 是「订阅的分组容器」：一台主订阅加若干 add-on 同属一个 bundle；`last_sys_update_date`、`original_created_date` 两个系统时间列区分系统维护与业务创建。

### subscriptions / subscription_history（`subscription/ddl.sql:60-106`）

- `bundle_id`（索引 `:81`）、`category varchar(32) NOT NULL`（订阅大类，如 BASE/ADD_ON——取值未在快照内核实）。
- `start_date`、`bundle_start_date` 两个开始日期：订阅自己的开始与它在 bundle 语境的开始。
- `charged_through_date datetime DEFAULT NULL`（`:69`）：**已计费到的日期反范式在行内**——下次计费的起点，避免每次都去发票表推导；这是订阅表上唯一的「账务进度」列。
- 无 plan 列——当前计划不在行内！计划与阶段全部在 subscription_events 里（这是本子域最大的认知点）。

### subscription_events / subscription_event_history（`subscription/ddl.sql:3-56`）

- `event_type varchar(15) NOT NULL` + `user_type varchar(25)`：事件类型与发起方（START/PHASE/CHANGE/STOP 类语义，枚举值未在快照内核实）。
- `effective_date datetime NOT NULL`：生效日（未来的变更就是未来日期的事件行）。
- `plan_name`、`phase_name`、`price_list_name varchar(64)`、`billing_cycle_day_local`、`quantity int DEFAULT 1`：该事件生效时的计划快照。
- `is_active boolean default true`：软删/作废标记——改期或撤销时把旧事件置 inactive。
- 双索引是这张表的灵魂：`idx_ent_1 ON (subscription_id, is_active, effective_date)`（`:26`）服务「重放某订阅的 active 事件按时间序」，`idx_ent_2 ON (subscription_id, effective_date, created_date, id)`（`:27`）服务「同日多事件的稳定排序与翻页」。

### blocking_states / blocking_state_history（`entitlement/ddl.sql:3-52`）

- `blockable_id varchar(36)`：**泛指任意对象**（账户/bundle/订阅），配 `type varchar(20)` 区分对象类型——一张表实现所有对象的阻断。
- `state varchar(50)` + `service varchar(20)`：状态名与设置该状态的系统（欠费引擎/人工/插件）。
- 三个布尔位（`:11-13`）：`block_change`（禁止变更）、`block_entitlement`（停服务）、`block_billing`（停止出账）——把「暂停」的三个维度拆开，欠费停机只停 entitlement 不停 billing 等组合都能表达。
- `effective_date` + `is_active`：同样的事件溯源式生效。
- 索引：blockable_id、id、(tenant_record_id, account_record_id)（`:24-26`）。

### catalog_override_* 九张表（`catalog/ddl.sql`）

覆盖矩阵按「定义表 + 序号连接表」成对组织：

- 定义层：`catalog_override_plan_definition`（parent_plan_name + effective_date + is_active，`:4-13`）、`catalog_override_phase_definition`（parent_phase_name + currency + fixed_price/recurring_price，`:17-29`）、`catalog_override_usage_definition`（`:45-58`）、`catalog_override_tier_definition`（`:61-72`）、`catalog_override_block_definition`（parent_unit_name + bsize/max decimal(18,9) + price，`:75-88`）。
- 连接层（用 int 序号列保序，两侧都是 record_id 引用）：`catalog_override_plan_phase`（phase_number + phase_def_record_id + target_plan_def_record_id，`:32-42`）、`catalog_override_phase_usage`（`:91-102`）、`catalog_override_usage_tier`（`:106-116`）、`catalog_override_tier_block`（`:119-129`）。
- 两个关键语义：**价格列 NULL = 继承基线**（fixed_price/recurring_price NULL，`:21-22`）；所有索引都带 `tenant_record_id` 前缀（`:14,29,42,...`）——目录覆盖是租户级资产。
- 没有正式的「目录表」在 MySQL 里：基线目录（产品/计划/阶段的完整定义）由 XML/YAML 管理（Kill Bill 文档站口径，快照内无文件证据——见「未核实」），DB 只存租户覆盖增量。

### rolled_up_usage（`usage/ddl.sql:4-22`）

- `subscription_id` + `unit_type varchar(255)` + `record_date` + `amount decimal(18,9)`：按订阅、按计量单位、按天（或月）的预聚合用量。
- `tracking_id varchar(128) NOT NULL`：上游上报幂等键；索引 `(tracking_id, subscription_id, tenant_record_id)`（`:22`）让「同一批上报是否已入账」一次索引查找回答。
- 索引还有 subscription_id（`:19`）、(tenant_record_id, account_record_id)（`:20`）、account_record_id（`:21`）。

## 4. 状态机与不变量

- **订阅状态是重放出来的**：`subscriptions` 行只有骨架，任意时点的计划/阶段 = 重放该订阅 is_active 事件按 effective_date 排序后的最新事件。不变量「事件行不可变，只能作废（is_active=false）重提」由写入路径保证（判断：未见唯一约束防双写）。
- **阻断状态机**：blocking_states 的 state + 三布尔位由各 service（欠费 overdue、人工 admin、插件）写入；同对象可叠加多条不同 service 的阻断（判断：无唯一约束，叠加语义由读取方合成）。
- **目录生效期**：override 定义行的 `effective_date + is_active` 决定「从哪天起用新价」；连接表的序号列（phase_number/tier_number/block_number）保证阶段顺序可重建。
- **计费进度**：`charged_through_date` 由发票生成流程推进；它与 invoice_items 的期间列（start_date/end_date）共同构成「已收哪些天的钱」的真相，两者一致性由发票生成事务保证（代码未逐行核对，见「未核实」）。

## 5. 典型查询与支撑索引

- **重放订阅事件**：按 idx_ent_1 `(subscription_id, is_active, effective_date)` 顺序读 active 事件（`:26`）。
- **历史/审计回放**：idx_ent_2 `(subscription_id, effective_date, created_date, id)`（`:27`）给同生效日的多事件稳定排序——「升级当天又升级」的排序确定性靠 created_date + id 兜底。
- **账单进度扫描**：出账引擎按 charged_through_date 找「该出账的订阅」（判断，走 subscription_id/外部调度，未读到调度 SQL）。
- **用量入账幂等**：按 `(tracking_id, subscription_id, tenant_record_id)`（`usage/ddl.sql:22`）查重后再插入 rolled_up_usage。
- **欠费/暂停判定**：按 blockable_id 查 active 阻断（`entitlement/ddl.sql:24`）。

## 6. 取舍与坑

1. **该学的**：事件溯源式订阅状态（事件带生效日 + is_active 作废）；双索引对应「重放」与「稳定排序」两条路径；charged_through_date 反范式省掉发票推导；目录「基线在文件、覆盖在 DB」的两级模型 + NULL 价格继承语义；用量只存预聚合 + tracking_id 幂等。
2. **不该照搬的**：九张 catalog_override 表的矩阵式结构只为了「改价」——如果你的价目变更不需要按日期生效 + 按货币覆盖，这套结构过重；blocking_states 的 blockable_id 是字符串 UUID，无类型外键约束，类型安全完全靠纪律（type 列配套）；category/plan_name 等都是字符串列，库内无字典表（判断：目录语义在文件基线里，库只存名字引用——名字改了历史就对不上，改名的代价要评估）。
3. **规模边界**：事件表随订阅变更线性增长（每次变更 1-2 行），重放成本可控；真正会爆的是 rolled_up_usage（每订阅每天每单位一行），需要按月分区或归档——DDL 无分区设计（判断）。


### 事件重放的工作示例（用 schema 字段推演，判断）

一次「按月订阅 → 三个月后升级年付」在表里的形状：`subscriptions` 行始终一行（id/bundle_id/charged_through_date 变化）；`subscription_events` 先后两行——第一行 event_type=START、plan_name=monthly、effective_date=T0；第二行 event_type=CHANGE、plan_name=yearly、effective_date=T+3m（字段名见 `subscription/ddl.sql:7-16`）。若第二行后来被撤销（用户反悔），只把它的 is_active 置 false 再插一行修正事件——历史从不 UPDATE 内容列。任意时点 T 的状态 = effective_date <= T 且 is_active 的最新事件。

### charged_through_date 的推进时序（判断 + 已核对结构）

出账引擎按账单日扫描订阅（charged_through_date < 目标日）→ 生成 invoice_items（期间列 start_date/end_date）→ 发票 COMMITTED → 推进 charged_through_date 至期间末。三处数据（订阅行、发票明细期间、发票状态）在同一个写路径里推进；schema 上「已计费到哪天」有两个来源（订阅行的反范式列与发票明细的期间），一致性靠生成事务保证（代码未逐行核对）。

### 目录覆盖矩阵的工作示例（判断，用已核对列推演）

租户要把 monthly 计划的三个月价格改成「首月 1 美元」：`catalog_override_plan_definition` 一行（parent_plan_name='monthly'，effective_date=生效日）；`catalog_override_phase_definition` 一行（parent_phase_name='evergreen'，currency='USD'，fixed_price=1.00，recurring_price=NULL 表示后续月价继承基线）；`catalog_override_plan_phase` 一行把它们用 phase_number=0 连起来。九张表对应的完整矩阵是「计划→阶段→用量→阶梯→量块」五层，每层都有「定义表 + 序号连接表」成对——改价只在定义层动数字，结构层不动。

### 最小索引与分区建议（全部为判断）

- subscription_events 的双索引已是教科书级，无需补。
- `subscriptions(billing 相关扫描)`：charged_through_date 无索引，出账扫描靠调度器按账户分片（未核实），大库要补 (tenant_record_id, charged_through_date)。
- rolled_up_usage 按月分区/归档（DDL 无分区，`:4-22` 全列已核对）。
- catalog_override_* 各定义表补 (tenant_record_id, parent_XXX_name, is_active) 唯一约束防同日重复定义（现状只有普通索引）。


### blocking_states 的三布尔位语义（全部列已核对，`entitlement/ddl.sql:7-15`）

| 列 | 挡什么 | 典型组合 |
| --- | --- | --- |
| block_change | 禁止计划变更/取消 | 欠费时锁定配置 |
| block_entitlement | 停止服务授权（功能不可用） | 欠费停机：entitlement+change 挡、billing 继续出账 |
| block_billing | 停止出账 | 争议期暂停出账但保留服务 |

`service` 列记录设置者（overdue/admin/插件名），`state` 记录语义状态名（如 PHASED/UNBLOCKED 类，取值未核实）；同对象多行叠加，读取方按 service 合成（判断）。这是「把暂停这个模糊词拆成三个可组合维度」的示范。

### catalog_override 九表清单（全部建表已核对，`catalog/ddl.sql`）

| 表 | 层 | 关键列 | 行号 |
| --- | --- | --- | --- |
| catalog_override_plan_definition | 计划定义 | parent_plan_name、effective_date、is_active | `:4-13` |
| catalog_override_phase_definition | 阶段定义 | parent_phase_name、currency、fixed/recurring_price（NULL 继承） | `:17-29` |
| catalog_override_plan_phase | 计划-阶段连接 | phase_number + 两侧 record_id | `:32-42` |
| catalog_override_usage_definition | 用量定义 | parent_usage_name、type、价格 | `:45-58` |
| catalog_override_tier_definition | 阶梯定义 | 价格、currency | `:61-72` |
| catalog_override_block_definition | 量块定义 | parent_unit_name、bsize/max、price | `:75-88` |
| catalog_override_phase_usage | 阶段-用量连接 | usage_number + 两侧 record_id | `:91-102` |
| catalog_override_usage_tier | 用量-阶梯连接 | tier_number + 两侧 record_id | `:106-116` |
| catalog_override_tier_block | 阶梯-量块连接 | block_number + 两侧 record_id | `:119-129` |

### usage 模块的定位（已核对 README）

`usage/README.md:1-2`：「usage 模块基于预聚合（roll-up）的用量计费，按天或按月；原始单位的聚合在 meter 模块」——即 Kill Bill 的用量链路是 meter（外部明细）→ rolled_up_usage（本库预聚合）→ invoice_items（USAGE 类型行），本库只见聚合不见明细。判断：明细的量级决定必须两级存储，tracking_id 幂等（`usage/ddl.sql:11,22`）是两级之间防重的唯一闸门。

## 来源

1. [oss] killbill/killbill 快照（commit 由任务给定），Apache License 2.0（快照根目录 `LICENSE:1-4`）。快照经 GitHub tarball 获取。行号对应快照实际文件内容。

## 未核实

- event_type/user_type/category 的枚举取值、subscriptions 状态机的 Java 侧实现（DefaultSubscriptionBase 等）未读。
- catalog 基线目录的存储形式（XML/YAML）与加载逻辑未在快照内找到文件级证据。
- charged_through_date 的推进代码与发票生成事务未逐行核对。
- blocking_states 的叠加合成逻辑（overdue 引擎写入时机）未读。
- rolled_up_usage 的分区/清理策略未读到（DDL 无分区）。
