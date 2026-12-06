# Kill Bill 账户与租户子域深读（account + tenant，6 张表）

> 基线：killbill/killbill 快照（commit `66ad031`，经 GitHub tarball 获取）[1]；所有 `路径:行号` 相对快照根目录，行号以快照实际文件为准。Apache-2.0（快照根目录 `LICENSE:1-4`）。

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/account-tenant.md](schema/account-tenant.md)。

## 1. 子域要解决的业务问题

计费系统的一切都挂在「向谁收钱」上：账户（accounts）是币种、时区、账单日、默认支付方式的归属主体；父子账户（parent_account_id）支持「集团付款、子公司用货」的合并账单；账户邮箱（account_emails）为通知与登录提供附加邮箱；租户（tenants + tenant_kvs）是 SaaS 多租户边界——同一套 Kill Bill 服务多个业务方，每个租户有自己的 API 凭据、价目覆盖与配置。

## 2. 实体与关系

```mermaid
erDiagram
    tenants ||--o{ accounts : "tenant_record_id 冗余在每行"
    accounts ||--o{ accounts : "parent_account_id 父子"
    accounts ||--o{ account_emails : "附加邮箱"
    accounts ||--o{ account_history : "每次变更一影"
    account_emails ||--o{ account_email_history : ""
    tenants ||--o{ tenant_kvs : "KV 配置"
```

## 3. 每张表的非显然列、约束与索引

### accounts（`account/ddl.sql:4-43`）

表结构：`record_id serial` 内部主键 + `id varchar(36)` 对外 UUID（唯一索引 `accounts_id`，`:36`）+ `external_key varchar(255) NOT NULL`（业务方自己的客户键，与租户联合唯一 `accounts_external_key ON (external_key, tenant_record_id)`，`:37`）；created_by/created_date/updated_by/updated_date 四列审计 + `tenant_record_id` 冗余外键（`:33`）是全库公共骨架；其余展开：

- `email varchar(128)`、`name varchar(100)`、`first_name_length int`——最后一个列名古怪：它是某些支付网关风控要的「名字长度」，Kill Bill 把它建成一等列（判断：网关兼容的妥协产物，示例意义大于设计意义）。
- `currency varchar(3)` 账户币种、`billing_cycle_day_local int` 本地账单日（配合时区列）。
- `parent_account_id varchar(36)`（`:13`）+ `is_payment_delegated_to_parent boolean`（`:14`）：父子账户 + 「付款责任上移」开关，是合并账单（见发票子域 invoice_parent_children）的账户侧基础。
- `payment_method_id varchar(36)`：默认支付方式内联在账户上（可空），扣款时省一次查询；支付方式本体在 payment 子域。
- `reference_time datetime NOT NULL`（`:16`）+ `time_zone varchar(50) NOT NULL`（`:17`）：账户的「参考时间」与时区——账单日、试用期都以账户本地时间计算，这是跨国 SaaS 计费的正确姿势。
- `locale varchar(5)`、地址五列（address1/address2/company_name/city/state_or_province/country/postal_code）、`phone`、`notes varchar(4096)`：地址是「账户属性」而不是独立地址表——计费地址只有一份，不像电商要多收货地址。
- `migrated boolean default false`：迁移标记列。

索引：id 唯一、(external_key, tenant_record_id) 唯一、parent_account_id（`:38`）、tenant_record_id（`:39`）、(email, tenant_record_id)、(company_name, tenant_record_id)、(name, tenant_record_id)（`:40-42`）——三个「按名字模糊找客户」的租户内搜索索引，最后补 `(tenant_record_id, record_id)`（`:43`）。

### account_history（`account/ddl.sql:46-82`）

与 accounts 逐列同构，多两列：`target_record_id`（指向主表 record_id，非 UUID）与 `change_type varchar(6)`（I/U/D 语义，取值未在快照内核实——见「未核实」）。索引：target_record_id、tenant_record_id、(tenant_record_id, record_id)（`:80-82`）。

### account_emails / account_email_history（`account/ddl.sql:85-121`）

- `account_id` + `email varchar(128)`，索引 `(account_id, email)`（`:100`）——「这个账户有哪些邮箱」和「这个邮箱是否在账上」两个方向都走同一索引前缀；`is_active boolean` 软删。
- 注意：email 没有唯一约束（与主表 email 也无联动）——同一邮箱可以挂多个账户，判断：把唯一性留给登录/通知侧的业务校验。
- history 同构带 target_record_id + change_type。

### tenants（`tenant/ddl.sql:4-18`）

- `id` UUID 唯一 + `external_key varchar(255) NULL`（`:7`）——租户可以用外部键引用，但可空。
- `api_key varchar(128)`（唯一索引 `tenants_api_key`，`:18`）、`api_secret`、`api_salt`（`:9-10`）：API 凭据三元组直接落库，salt 列暗示 secret 是加盐哈希存储（判断：明文与否未核实）。
- 无 `account_record_id`——租户不是账户，租户级对象的行里只有 `tenant_record_id`。

### tenant_kvs（`tenant/ddl.sql:22-35`）

- `tenant_record_id` + `tenant_key varchar(255)` + `tenant_value mediumtext NOT NULL`：租户级配置的 KV 存储。
- 索引 `(tenant_record_id, tenant_key)`（`:35`）——注意这是**普通索引不是唯一索引**：同名 key 理论上可插多行，去重靠应用层（判断：KV 语义下靠 is_active + 更新时间取最新）。
- 用途：每租户的目录覆盖配置、通知/邮件模板、dunning 配置等都塞这里（catalog 子域的 override 表只存价格覆盖，其余配置走 KV——两级配置存储的分工）。

## 4. 状态机与不变量

- 账户本身无状态机（无 status 列），「账户可否计费」由 blocking_states（entitlement 子域）表达——账户的「停机/欠费」不在账户行上，而是一条 `blockable_id = account_id` 的阻断记录。这是「状态外置到通用状态机」的极端做法，好处是任何对象都能复用同一套阻断语义。
- 历史完整性不变量：每次主表 UPDATE/INSERT/DELETE 都应在同一事务写一条 history + 一条 audit_log。这个机械保证不在各模块代码里，而在通用 DAO 模板：`addHistoriesFromTransaction`（`util/src/main/resources/org/killbill/billing/util/entity/dao/EntitySqlDao.sql.stg:426-440`）与 `insertAuditsFromTransaction`（`:443-451`）由 StringTemplate 为每张实体表生成，AOP 包装器统一织入（`EntitySqlDaoWrapperInvocationHandler`，文件存在于 `util/src/main/java/org/killbill/billing/util/entity/dao/`）。判断：把「写历史 + 写审计」下沉到 DAO 模板是全库 59 表能维持影子表纪律的根本原因。
- 租户不变量：`external_key`（账户级）与租户联合唯一，跨租户允许同键——所有「业务方系统里的 ID」都必须带上租户语境。

## 5. 典型查询与支撑索引

- **按业务方客户键取账户**：`external_key + tenant_record_id` 走唯一索引（`:37`）——集成方的标准入口。
- **按名字/邮箱/公司找客户**：三个搜索索引 `(email|company_name|name, tenant_record_id)`（`:40-42`）全部租户内限定。
- **账户全量导出/迁移**：`(tenant_record_id, record_id)` 索引（`:43`）服务租户级范围扫描——与后来 2025-09 迁移批量补建的 `idx_*_tenant_record` 系列同构（`util/src/main/resources/migration/V20250917094127__tags_custom_fields_index.sql:1-6`）。
- **取账户历史**：`getHistoryForTargetRecordId` 按 target_record_id 升序取影子行（`EntitySqlDao.sql.stg:412-424`），走 history 表的 target_record_id 索引。
- **审计查询**：audit_log 用 `(table_name, target_record_id)`（`util/ddl.sql:156`）与 `(target_record_id, table_name, tenant_record_id)`（`:159`）两个索引支撑「从历史表反查审计」（`AuditSqlDao.java:63` 的 `getAuditLogsViaHistoryForTargetRecordId`）。

## 6. 取舍与坑

1. **该学的**：双层主键（顺增内部键 + 对外 UUID）兼顾 InnoDB 聚簇序与 API 稳定性；external_key 是「外部系统键」与「内部 UUID」的正式边界；账户级 reference_time + 时区是跨国计费的必要设计；父子账户 + 付款责任开关支撑合并账单；租户级 KV 配置表避免配置列膨胀。
2. **不该照搬的**：影子 history 表逐列同构——59 表里约 40 张是 history，写放大明显（判断：Kill Bill 用它换「任意历史可回放 + 审计免费」，业务低频写时可接受，高频写场景要考虑事件表替代）；`first_name_length` 这类网关特调列进主档是历史包袱；tenant_kvs 的 key 无唯一约束。
3. **规模边界**：账户表是全库的扇出根，所有子域行都冗余 account_record_id——按账户聚合查询不需要 join，但「改账户 id/合并账户」要波及全库；Kill Bill 用外部键（external_key）做稳定引用正是为了规避账户 UUID 被外部依赖。


### 双层主键的完整机制（本子域看得最清楚）

- `record_id serial unique`（`account/ddl.sql:5`）是 InnoDB 聚簇主键：顺增写入无页分裂，行宽小；它**不对外**。
- `id varchar(36)` 是对外 UUID（唯一索引 `:36`），REST API、跨模块引用、集成方的引用全用它。
- 历史表与审计表的 `target_record_id` 指向的是 **record_id 不是 UUID**（`account_history:49`）——审计寻址走窄的 bigint 而不是 36 字节字符串。
- 判断：这套双键兼顾了「聚簇序、对外稳定、审计紧凑」三个目标，代价是每个查询都要想清楚用哪个键；照搬时至少要保证外部引用一律 UUID、内部寻址一律 record_id，不要混用。

### 租户隔离的三种粒度对照（判断，基于本快照证据）

| 方案 | 本项目的做法 | 证据 |
| --- | --- | --- |
| 共库 + 行级租户列 | 全部业务表带 `tenant_record_id`，索引全部以租户打头 | `account/ddl.sql:33,37-43` 等 |
| 租户数据隔离 | 无 schema-per-tenant；租户配置与价目覆盖按 tenant_record_id 分行 | `tenant/ddl.sql:22-35`、`catalog/ddl.sql` 各索引 |
| 租户生命周期 | 排除口径外的 wipeout/trim 脚本按租户清数（文件存在，内容未读） | `util/src/main/resources/wipeoutTenant.sql`、`trimTenant.sql` |

判断：行级租户列 + 「索引都带租户前缀」的纪律，是中等租户量（千级）下最通用的选择；它换来的代价是每条业务 SQL 都必须带租户条件——Kill Bill 用通用 DAO 模板统一注入（`AND_CHECK_TENANT`，`EntitySqlDao.sql.stg:421`）。

### 账户查询路径清单（已核对索引定义）

| 查询 | 支撑索引 | 行号 |
| --- | --- | --- |
| 按 UUID 取账户 | accounts_id 唯一 | `account/ddl.sql:36` |
| 按业务方键取账户 | (external_key, tenant_record_id) 唯一 | `account/ddl.sql:37` |
| 找子账户 | parent_account_id | `account/ddl.sql:38` |
| 租户全量扫描 | (tenant_record_id, record_id) | `account/ddl.sql:43` |
| 按名字/邮箱/公司搜索 | 三个 (列, tenant_record_id) | `account/ddl.sql:40-42` |
| 查账户历史 | target_record_id | `account/ddl.sql:80` |


### accounts 的列按职责分组（全部列已核对，`account/ddl.sql:4-35`）

| 分组 | 列 | 说明 |
| --- | --- | --- |
| 键 | record_id、id、external_key | 双层主键 + 业务方键 |
| 身份 | email、name、first_name_length | 名字长度是网关风控遗留列（`:10`） |
| 计费参数 | currency、billing_cycle_day_local、reference_time、time_zone | 账单日按账户本地时区（`:12,16-17`） |
| 层级 | parent_account_id、is_payment_delegated_to_parent | 合并账单的账户侧开关（`:13-14`） |
| 支付 | payment_method_id | 默认方式指针（`:15`） |
| 地址 | address1/2、company_name、city、state_or_province、country、postal_code、locale、phone | 计费地址内联，无独立地址表 |
| 杂项 | notes varchar(4096)、migrated | 长备注与迁移标记（`:27-28`） |
| 骨架 | created_by/date、updated_by/date、tenant_record_id | 全库公共审计与租户列（`:29-33`） |

### 「账户能不能计费」在哪里表达（判断）

accounts 无 status 列——账户停机/欠费/禁止变更全部是 `blocking_states` 里 `blockable_id = 账户UUID` 的记录（`entitlement/ddl.sql:7-13`，type 区分对象类型、三个布尔位决定挡什么）。判断：账户「自身属性」与「业务状态」彻底分离，改停机状态不碰账户行，审计自然落在 blocking_state_history；代价是「这个账户是不是停了」要 join 一张泛指表而不是读一个列。

### 邮箱软删与主邮箱的关系（已核对结构）

accounts.email 是主邮箱（账户属性，`:8`），account_emails 是附加邮箱列表（`:85-101`，is_active 软删）。两者无联动约束：主邮箱可以不在附加列表里（判断）。通知/登录侧用哪个邮箱由业务代码决定，schema 不强制。


### 租户凭据与配置读取路径（已核对结构）

- 集成方带 api_key 调 API → tenants 表按唯一索引 `tenants_api_key`（`tenant/ddl.sql:18`）定位租户 → 后续所有行的 tenant_record_id 都已冗余，无需 join 租户表。
- 租户级配置（目录覆盖、邮件模板、dunning 参数）从 tenant_kvs 按 `(tenant_record_id, tenant_key)`（`:35`）读取；索引非唯一（判断），同名 key 的版本管理靠应用层。
- 租户配置失效广播走 tenant_broadcasts（本子域口径外，`tenant/ddl.sql:39-54`，target_table_name + target_record_id 指明失效对象）——配置改了要通知其他节点，广播表是集群内缓存失效的载体（结构已核对）。


### 迁移演进的一个样本（已核对文件）

2025-09 的迁移 `util/src/main/resources/migration/V20250917094127__tags_custom_fields_index.sql:1-6` 给 custom_fields/tags 及其 history 六张表批量补 `(tenant_record_id, record_id)` 索引——与 accounts 的 `idx_accounts_tenant_record`（`account/ddl.sql:43`）同构。判断：租户级导出/清退是后来才成为规模的负载，骨架列（tenant_record_id）建库时就有了，但配套索引是按真实负载逐步补的——「骨架列先行、索引随负载补」是这张卡最值得带走的工程节奏。

### 外部键（external_key）的使用纪律（判断，结构已核对）

三个层级各有一个 external_key：账户（accounts.external_key，`:7`）、bundle（`:114`）、订阅（`:65`）+ payment 侧两个（payments/payment_methods）。它们都是「业务方系统里的稳定 ID」，与租户联合唯一。纪律：集成方必须保证同一业务实体永远用同一 external_key——Kill Bill 用它做幂等与回查（`payment/ddl.sql:9-11` 的 attempt 行甚至三层键全冗余）。业务方换 ID 体系时要走显式迁移，schema 不帮你兜底。

## 来源

1. [oss] killbill/killbill 快照（commit 由任务给定），Apache License 2.0（快照根目录 `LICENSE:1-4`）。快照经 GitHub tarball 获取。行号对应快照实际文件内容。

## 未核实

- change_type 的具体取值（I/U/D 推断自列宽 varchar(6) 与语义）未在快照内核实。
- tenants.api_secret 是否加盐哈希存储未核实（有 api_salt 列，`:10`）。
- account_emails 的去重与通知侧使用逻辑未读 Java 代码。
- EntitySqlDaoWrapperInvocationHandler 织入历史/审计写入的调用链未逐行核对（模板 SQL 与包装器文件存在性已核对）。
