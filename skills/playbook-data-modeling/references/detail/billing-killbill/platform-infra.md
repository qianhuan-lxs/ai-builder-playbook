# Kill Bill 平台设施子域深读（util + beatrix，16 张表）

> 基线：killbill/killbill 快照（commit `66ad031`，经 GitHub tarball 获取）[1]；所有 `路径:行号` 相对快照根目录，行号以快照实际文件为准。Apache-2.0（快照根目录 `LICENSE:1-4`）。

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/platform-infra.md](schema/platform-infra.md)。

## 1. 子域要解决的业务问题

多租户 SaaS 的公共底座要回答五件事：任意业务对象怎么挂自定义属性（custom_fields/tags）；每个动作谁在何时为何做的（audit_log）；异步事件怎么可靠投递（notifications/bus_events/bus_ext_events 三套 DB 队列）；管理员怎么鉴权（users/user_roles/roles_permissions）；这些机制怎么在「每行都带租户」的前提下不污染业务表。Kill Bill 的答案是把全部横切关注点做成「object_id + object_type 泛指」或「独立队列表」，配一张全库统一的 audit_log。

## 2. 实体与关系

```mermaid
erDiagram
    tag_definitions ||--o{ tags : "定义与实例"
    tags }o--|| accounts : "object_id 泛指任意对象"
    custom_fields }o--|| accounts : "object_id 泛指任意对象"
    audit_log ||--o{ account_history : "table_name+target_record_id 寻址"
    notifications ||--o{ notifications_history : "处理完归档"
    bus_events ||--o{ bus_events_history : ""
    bus_ext_events ||--o{ bus_ext_events_history : ""
    users ||--o{ user_roles : "username 关联"
    user_roles }o--|| roles_permissions : "role_name 关联"
```

说明：object_id 指向的「任意对象」包括账户、bundle、订阅、发票、支付等——全库没有外键约束，靠 object_type 区分。

## 3. 每张表的非显然列、约束与索引

### custom_fields / custom_field_history（`util/ddl.sql:4-49`）

- `object_id varchar(36)` + `object_type varchar(30)`（`:7-8`）：泛指挂载点；`(object_id, object_type)` 复合索引（`:21`）——「这个对象有哪些自定义字段」。
- `field_name varchar(64)` + `field_value varchar(255)`：自由 KV；`(field_name, field_value)` 复合索引（`:23`）——**按字段名（甚至值）反查对象**是官方支持的路径（判断：值列 varchar(255) 建索引意味着短值检索可用）。
- `is_active boolean`：软删；account_record_id + tenant_record_id 双冗余。
- history 同构带 target_record_id + change_type。

### tags / tag_definitions / tag_history / tag_definition_history（`util/ddl.sql:51-137`）

- 定义与实例分离：`tag_definitions`（name varchar(20) + `applicable_object_types varchar(500)` 声明可挂对象类型 + description，`:52-68`）是租户级资产（只有 tenant_record_id，无 account_record_id）；`tags`（tag_definition_id + object_id + object_type，`:96-114`）是实例。
- `tags_by_object` 索引（`:112`）：「对象的标签列表」。
- 定义历史的 `account_record_id` 可 NULL，DDL 内注释「Note: there is no account_record_id to populate」（`:84-85`）——定义不属于任何账户，字段只是骨架对齐。

### audit_log（`util/ddl.sql:139-159`）

- 一张表审计全库：`table_name varchar(50)` + `target_record_id`（指向各主表的 record_id）+ `change_type varchar(6)` + `created_by` + `reason_code` + `comments` + `user_token`（`:143-150`）。
- 索引三组：`(table_name, target_record_id)`（`:156`）——「这张表的这条记录发生过什么」；`created_by`（`:157`）——「谁干的」；`(target_record_id, table_name, tenant_record_id)`（`:159`，名字 audit_log_via_history）——「从历史表反查审计」的专用路径（`util/src/main/java/org/killbill/billing/util/dao/AuditSqlDao.java:63` 的 `getAuditLogsViaHistoryForTargetRecordId`，注释说明 table_name 用大写形式寻址历史表）。
- `account_record_id` 可 NULL（`:152`，注释举例 tenant_kvs 的审计无账户语境）。
- 写入由通用 DAO 模板生成：`insertAuditsFromTransaction`（`util/src/main/resources/org/killbill/billing/util/entity/dao/EntitySqlDao.sql.stg:443-451`），与 history 写入（`:426-440`）同事务。

### 三套 DB 队列：notifications / bus_events / bus_ext_events（`util/ddl.sql:163-247` + `beatrix/ddl.sql`）

三张表结构几乎相同（`class_name` + `event_json text` + `user_token` + 处理控制四列 + error_count + search_key1/2），差异在用途：

- **notifications**（`:164-185`）：内部定时通知（nb 队列），`queue_name varchar(64)` 列区分队列。
- **bus_events**（`:210-227`）：外发业务事件（webhook 类），`search_key1`（account_record_id）可 NULL（注释 `:221`：TagDefinition 事件无账户）。
- **bus_ext_events**（`beatrix/ddl.sql:4-21`）：外部插件事件，独立队列避免与核心事件争抢。
- 处理控制四列：`processing_owner`（认领者）、`processing_state`（AVAILABLE/STARTED 等语义，取值未核实）、`processing_available_date`（下次可处理时间——重试退避）、`error_count`（重试计数）。
- **轮询索引是这张表的核心资产**：notifications 的 `(effective_date, processing_state, processing_owner, processing_available_date)`（idx_comp_where）、`(processing_state, processing_owner, processing_available_date)`（idx_update）、`(effective_date, created_date)`（idx_get_ready）（`:182-184`）；bus_events 的 `(processing_state, processing_owner, processing_available_date)`（`:226`）——「取到期的、我能处理的任务」这条轮询 SQL 被三种列序分别覆盖（判断：分别对应「按时间取待办」「按状态更新」「按创建时间取就绪」三种扫描）。
- history 表归档处理完的行；bus_ext_events_history 的 created_date 索引是 2025-07 迁移补建（`beatrix/src/main/resources/org/killbill/billing/beatrix/migration/V20250714100625__created_date_index.sql:1`）。
- `search_key1`/`search_key2` 是**命名的双冗余外键**（account 与 tenant），队列表没有用 account_record_id/tenant_record_id 的正式列名——队列早于这套骨架或刻意解耦（判断），`(search_key2, search_key1)` 索引（`:185,227`）服务按租户/账户扫事件。

### users / user_roles / roles_permissions（`util/ddl.sql:263-306`）

- 管理员鉴权三表（Shiro 风格）：`users`（username 唯一 `:276`、password + password_salt、is_active）、`user_roles`（username + role_name，`(username, role_name)` 索引 `:291`）、`roles_permissions`（role_name + permission，`(role_name, permission)` 索引 `:306`）。
- 判断：三表全部用**字符串名字关联**（username/role_name），不用 UUID 外键——管理面简单稳定的取舍；这组表是全局的（无 tenant_record_id），管理员跨租户。

## 4. 状态机与不变量

- **队列条目状态机**：AVAILABLE →（被某 owner 认领）→ 处理成功（移入 history）或失败（error_count+1、processing_available_date 推后重试）。守卫在轮询 UPDATE 的 WHERE 条件里（判断：状态竞争靠 `(processing_state, processing_owner, processing_available_date)` 索引上的条件 UPDATE，具体 SQL 未逐行核对）。
- **审计完整性**：每张主表的写事务都附带 audit_log 行——由通用模板 `insertAuditsFromTransaction`（`EntitySqlDao.sql.stg:443-451`）机械保证；「审计行里的 target_record_id 必须能在对应 history 里找到同行」是跨表不变量（AuditSqlDao 的 via_history 查询即按此假设设计，`AuditSqlDao.java:63`）。
- **软删语义**：custom_fields/tags/is_active 全库统一的软删位；history 表的 change_type 记录删除事件（取值未核实）。

## 5. 典型查询与支撑索引

- **对象的标签与自定义字段**：`tags_by_object`（`util/ddl.sql:112`）与 `custom_fields(object_id, object_type)`（`:21`）——详情页一次拉全附件。
- **按字段值找对象**：`(field_name, field_value)`（`:23`）——如「所有 color=gold 的订阅」，这是很多系统不做、但运营真实需要的查询。
- **审计三问**：这行数据发生过什么（`(table_name, target_record_id)` `:156`）、这个人做过什么（`created_by` `:157`）、这条 history 对应哪条审计（via_history 索引 `:159`）。
- **队列轮询**：三组轮询索引见第 3 节；`idx_get_ready (effective_date, created_date)`（`:184`）服务延迟任务的到期扫描。
- **租户事件扫描**：`(search_key2, search_key1)`（`:185,227`）= (tenant, account) 前缀。

## 6. 取舍与坑

1. **该学的**：「object_id + object_type」的泛指挂载让 custom_fields/tags 两张表服务全库对象——对比 mall 的 EAV 三件套，这是「无 schema 定义」的极简版，字段名完全自由；一张 audit_log 服务全库（table_name + target_record_id 寻址）而不是每表一张审计；DB 队列的三列认领协议（owner/state/available_date）+ error_count 是「没有 MQ 时的正确姿势」；via_history 的审计反查索引设计。
2. **不该照搬的**：队列表无优先级列、无死信态（error_count 推断），任务多时轮询压力大（判断：Kill Bill 生产场景通常配 MQ/存储外移，DB 队列是保底）；field_value varchar(255) 限死了大字段；users/roles 用字符串关联，改名要级联 UPDATE。
3. **规模边界**：bus_events 类表增长最快（每笔业务可能多事件），history 归档 + created_date 索引是清理依据；audit_log 按 created_by 的查询在大用户量下选择性变差（判断）。


### DB 队列的认领协议时序（判断 + 已核对列）

生产者插入一行（processing_state=AVAILABLE、processing_available_date=现在或延迟点）→ 轮询 worker 用 `(processing_state, processing_owner, processing_available_date)` 索引（`util/ddl.sql:226`）做条件 UPDATE 认领（state→处理中、owner→自己）→ 成功后移入 history / 失败则 error_count+1 且 available_date 按退避推后（`:174,220,239` 三表同构）。三组 notifications 索引（`:182-184`）分别覆盖「按时间取待办」「按状态+认领者更新」「按创建序取就绪」。判断：没有 MQ 时这是正确姿势；轮询频率与退避参数决定数据库压力，任务量大必须外移。

### history 表与 audit_log 的两个事实源（判断）

history 表回答「这行数据在每个时点的完整字段值」（逐列同构 + target_record_id），audit_log 回答「谁、何时、为什么改了它」（created_by/reason_code/comments/user_token，`util/ddl.sql:147-150`）。两者由同一个 DAO 事务写入（`EntitySqlDao.sql.stg:426-451`），通过 (table_name, target_record_id) 关联（`:156,159`）。判断：比「审计流水 JSON」方案强的点是历史行可直接按列查询；弱的点是每表一张影子、写放大翻倍。

### custom_fields vs tags vs 结构化 EAV（三种自定义属性方案对照，判断）

| 方案 | 本项目证据 | 适合场景 |
| --- | --- | --- |
| 自由 KV（无字段定义表） | custom_fields（field_name/field_value，`util/ddl.sql:10-11`） | 集成方塞自己的属性，按名检索 |
| 标签（定义表+实例表） | tag_definitions + tags（`:52-68,96-114`） | 运营给对象打分类标记 |
| 类型化 EAV（有定义表） | mall 的 pms_product_attribute 三件套（对照） | 字段有类型/可选值/检索语义 |

Kill Bill 选择前两种组合，把类型化 EAV 让位给「配置 KV（tenant_kvs）+ 目录覆盖表」——说明它的集成方需要的不是表单字段而是附加属性与运营标记。

### 最小索引建议（全部为判断）

- custom_fields/tags 的 (object_id, object_type) 已覆盖对象维度；按 field_name 的统计查询补 (field_name, tenant_record_id) 更稳。
- audit_log 补 created_date 或 (tenant_record_id, created_date) 支撑时间范围审计（现状只有 created_by 与寻址索引，`:156-159`）。
- bus_events 表按 created_date 分区/定期归档 history。


### 三套队列的对照（全部建表已核对）

| 维度 | notifications | bus_events | bus_ext_events |
| --- | --- | --- | --- |
| 模块 | util | util | beatrix |
| 用途 | 内部定时通知（如出账提醒） | 外发业务事件（webhook 类） | 外部插件事件 |
| 特有列 | queue_name varchar(64)（`util/ddl.sql:177`） | search_key1 可 NULL（`:222`，TagDefinition 事件无账户） | 无 queue_name |
| 轮询索引 | 三组（`:182-184`） | 一组（`:226`） | 一组（`beatrix/ddl.sql:20`） |
| history | `:187-207` | `:229-247` | `beatrix/ddl.sql:24-41` |

判断：同一认领协议复制三份而非抽象成一张队列表 + type 列——队列间物理隔离，一个队列堵塞不拖累其他；代价是索引与清理逻辑三处维护。2025 年仍在给 bus_ext_events_history 补 created_date 索引（`V20250714100625__created_date_index.sql:1`），说明归档扫描是持续负载。

### audit_log 的列与「审计三问」（全部列已核对，`util/ddl.sql:140-159`）

| 审计问题 | 列/索引 |
| --- | --- |
| 这行数据发生过什么 | (table_name, target_record_id) 索引 `:156` + change_type `:145` |
| 谁在何时改的 | created_by（索引 `:157`）+ created_date |
| 为什么改 | reason_code、comments、user_token（`:148-150`）——业务操作透传原因 |
| 从历史表反查 | (target_record_id, table_name, tenant_record_id) 索引 `:159`（via_history，`AuditSqlDao.java:63`） |

### 管理员鉴权三表的 Shiro 风格（全部列已核对，`util/ddl.sql:263-306`）

users（username 唯一 `:276`、password/password_salt 分列 `:267-268`）→ user_roles（username + role_name `:280-291`）→ roles_permissions（role_name + permission `:294-306`）。全部字符串名关联、全部无租户列（管理员是平台级的）。判断：这套结构是 Shiro 的 RolePermissionProvider 直配表——框架友好但放弃了外键约束，改名靠级联 UPDATE；租户级管理员的授权（谁能看哪个租户）不在 schema 里，靠 API 层过滤（未核实）。


### 泛指挂载的类型安全代价（判断）

custom_fields/tags 的 object_id + object_type 组合（`util/ddl.sql:7-8,100-101`）没有任何外键——object_id 拼错、对象被物理删除都会留下孤儿行（tags 的对象删除级联靠应用层）。对比 mall 的 EAV 三件套同样无外键（对照卡 ecommerce-mall），这是「泛指挂载」的通病；收益是两类附件表服务全库十几种对象，schema 零膨胀。缓解手段：定期孤儿扫描（对 tags 走 tags_by_object 索引 `:112` 反查对象存在性）。

## 来源

1. [oss] killbill/killbill 快照（commit 由任务给定），Apache License 2.0（快照根目录 `LICENSE:1-4`）。快照经 GitHub tarball 获取。行号对应快照实际文件内容。

## 未核实

- processing_state 的取值枚举与认领 SQL 未逐行核对。
- bus_events 的消费方（webhook 发送器）未读。
- audit_log 的 change_type 取值未核实。
- users/password 的哈希算法未核实（有独立 salt 列 `:268`）。
- 三套队列的分工边界（哪些事件进 bus_events、哪些进 bus_ext_events）未读代码。
