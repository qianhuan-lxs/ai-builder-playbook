# Kill Bill 领域对象全景

> 基线：killbill/killbill @ `66ad031`（Apache-2.0，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

口径：DDL 共 63 张表（数法：对 10 个模块的 `*/src/main/resources/org/killbill/billing/*/ddl.sql` 执行 `grep -ci "create table"`，各模块计数为 invoice 10、util 17、payment 9、catalog 9、subscription 6、account 4、tenant 3、entitlement 2、beatrix 2、usage 1；jaxrs 模块无 SQL 文件）。按「只数业务表」的约定排除 4 张平台设施表：`sessions`（Shiro 风格会话存储，`util/ddl.sql:250-260`）、`node_infos`（集群节点注册）、`service_broadcasts`（服务间广播）、`tenant_broadcasts`（租户配置失效广播）——**业务表 59 张**。`audit_log`、`notifications`/`bus_events` 队列、`users`/`roles_permissions` 管理员账号保留在口径内：它们是产品功能（审计 API、webhook 事件、管理员鉴权）的一部分而非框架私用。行号相对快照根目录，对应任务给定 commit 的快照实际文件[1]。

全库的公共骨架先记三条，下面每个子域都会见到：

1. **双层主键**：每张业务表都有 `record_id serial`（内部顺增、聚集主键）与 `id varchar(36)`（对外 UUID，唯一索引），审计与历史表用 `target_record_id` 指向主表的 record_id（如 `account/ddl.sql:5-6,34,36`）。
2. **影子历史表**：几乎每张主表配一张 `*_history`，多 `target_record_id` 与 `change_type` 两列（如 `account/ddl.sql:46-82`）。
3. **双冗余外键**：每行带 `tenant_record_id`（租户）与 `account_record_id`（账户）bigint，多租户与按账户检索/分片都靠它们（`tenant_record_id` 出现在所有业务表，`account_record_id` 出现在账户级对象表）。

## 账户与租户（6 张）

account + tenant 两模块，解决「向谁收钱、以谁的身份收」：账户是账务归属主体（含父子账户层级），账户邮箱是登录/通知用的附加邮箱，租户是 SaaS 隔离边界（api_key 鉴权 + KV 配置）。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/account-tenant.md](schema/account-tenant.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片/深读 |
| --- | --- | --- | --- | --- |
| accounts | 账户主档 | id/external_key 双唯一（external_key 含 tenant_record_id）；parent_account_id 父子层级 | reference_time/time_zone 支持按本地时区计费；payment_method_id 默认支付方式内联 | 卡片·[深读：账户与租户](account-tenant.md) |
| account_history | 账户变更历史 | target_record_id → accounts.record_id；change_type | 与主表逐列同构的影子表 | 卡片·[深读：账户与租户](account-tenant.md) |
| account_emails | 账户附加邮箱 | (account_id, email) 复合索引；is_active 软删 | 邮箱不唯一——同一邮箱可挂多账户（无唯一约束） | [深读：账户与租户](account-tenant.md) |
| account_email_history | 邮箱变更历史 | target_record_id | 同构影子 | [深读：账户与租户](account-tenant.md) |
| tenants | 租户 | api_key 唯一；api_secret/api_salt | 租户凭据直接落库（salt 配合哈希）；external_key 可空 | 卡片·[深读：账户与租户](account-tenant.md) |
| tenant_kvs | 租户级 KV 配置 | (tenant_record_id, tenant_key) 索引（迁移补建） | 用 KV 表承载每租户目录/通知/模板配置，避免配置列无限膨胀 | 卡片·[深读：账户与租户](account-tenant.md) |

## 订阅与目录（18 张）

subscription + entitlement + catalog + usage 四模块，解决「卖什么、怎么随时间变更」：bundles/subscriptions 表达订阅实体与生命周期锚点，subscription_events 以事件溯源方式记录计划变更，blocking_states 是跨对象通用状态机，catalog_override_* 九张表组成租户级价目覆盖矩阵，rolled_up_usage 存预聚合用量。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/subscription-catalog.md](schema/subscription-catalog.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片/深读 |
| --- | --- | --- | --- | --- |
| bundles | bundle（账户下的一组订阅） | external_key 租户内唯一；account_id | bundle 是订阅的分组容器（如「一台服务器及其附加品」） | 卡片·[深读：订阅与目录](subscription-catalog.md) |
| bundle_history | bundle 历史 | target_record_id | 同构影子 | [深读：订阅与目录](subscription-catalog.md) |
| subscriptions | 订阅实体 | external_key 租户内唯一；bundle_id；category | charged_through_date 反范式「已计费到哪天」；订阅当前态不在行内而在事件表 | 卡片·[深读：订阅与目录](subscription-catalog.md) |
| subscription_history | 订阅历史 | target_record_id | 同构影子 | [深读：订阅与目录](subscription-catalog.md) |
| subscription_events | 订阅生命周期事件（事件溯源） | idx_ent_1 (subscription_id, is_active, effective_date)；idx_ent_2 历史序 | event_type/user_type + effective_date + is_active；当前状态 = 重放 active 事件 | 卡片·[深读：订阅与目录](subscription-catalog.md) |
| subscription_event_history | 事件历史 | target_record_id | 同构影子 | [深读：订阅与目录](subscription-catalog.md) |
| blocking_states | 通用阻断状态机 | blockable_id 泛指任意对象；三列 block_change/block_entitlement/block_billing | 一个表服务所有对象的「暂停/取消/欠费停机」语义 | 卡片·[深读：订阅与目录](subscription-catalog.md) |
| blocking_state_history | 阻断历史 | target_record_id | 同构影子 | [深读：订阅与目录](subscription-catalog.md) |
| catalog_override_plan_definition | 租户级计划覆盖定义 | parent_plan_name + effective_date + is_active | 目录基线在 YAML/代码，覆盖增量在 DB——两级目录模型 | [深读：订阅与目录](subscription-catalog.md) |
| catalog_override_phase_definition | 计划阶段价格覆盖 | (tenant_record_id, parent_phase_name, currency) 索引；fixed/recurring price NULL 语义 | 价格 NULL = 继承基线 | [深读：订阅与目录](subscription-catalog.md) |
| catalog_override_plan_phase | 计划-阶段连接表 | phase_number + 两侧 record_id 引用 | 用序号列维持阶段顺序 | [深读：订阅与目录](subscription-catalog.md) |
| catalog_override_usage_definition | 用量型计费项覆盖 | 同 phase 定义结构 | 同上 | [深读：订阅与目录](subscription-catalog.md) |
| catalog_override_tier_definition | 阶梯层覆盖 | (tenant_record_id, currency) 索引 | 同上 | [深读：订阅与目录](subscription-catalog.md) |
| catalog_override_block_definition | 量块覆盖（size/max/price） | (tenant_record_id, parent_unit_name, currency) 索引 | bsize/max decimal(18,9) | [深读：订阅与目录](subscription-catalog.md) |
| catalog_override_phase_usage | 阶段-用量连接表 | usage_number + 两侧 record_id | 序号列保序 | [深读：订阅与目录](subscription-catalog.md) |
| catalog_override_usage_tier | 用量-阶梯连接表 | tier_number + 两侧 record_id | 同上 | [深读：订阅与目录](subscription-catalog.md) |
| catalog_override_tier_block | 阶梯-量块连接表 | block_number + 两侧 record_id | 同上 | [深读：订阅与目录](subscription-catalog.md) |
| rolled_up_usage | 预聚合用量（按天/按月） | (tracking_id, subscription_id, tenant_record_id) 索引；amount decimal(18,9) | tracking_id 幂等防重；原始明细不在此库（meter 模块职责，`usage/README.md:1-2`） | 卡片·[深读：订阅与目录](subscription-catalog.md) |

## 发票（10 张）

invoice 模块，解决「账单怎么生成、怎么改、怎么和支付对上」：发票头 + 类型化明细 + 发票级支付桥 + 父子合并 + 幂等追踪 + 计费事件存档。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/invoice.md](schema/invoice.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片/深读 |
| --- | --- | --- | --- | --- |
| invoices | 发票头 | account_id；grp_id（分组）；parent_invoice 布尔 | status 默认 COMMITTED（`invoice/ddl.sql:131`）——先提交后可见的账本语义 | 卡片·[深读：发票](invoice.md) |
| invoice_history | 发票历史 | target_record_id | 同构影子（2019 年迁移才补齐，见深读） | 卡片·[深读：发票](invoice.md) |
| invoice_items | 类型化发票明细 | invoice_id/account_id/subscription_id 多索引；linked_item_id 调整链 | type 区分固定/周期/用量/调整/税/信用；child_account_id 支持父代合并账单 | 卡片·[深读：发票](invoice.md) |
| invoice_item_history | 明细历史 | target_record_id | 同构影子 | [深读：发票](invoice.md) |
| invoice_payments | 发票-支付桥（含退款/冲正） | invoice_id/payment_id 双索引；linked_invoice_payment_id 冲正链 | type（正/负向）+ status；payment_cookie_id 关联网关操作 | 卡片·[深读：发票](invoice.md) |
| invoice_payment_history | 桥历史 | target_record_id | 同构影子 | [深读：发票](invoice.md) |
| invoice_parent_children | 父子账单合并关系 | parent/child invoice_id 双索引 | 合并账单不侵入发票头，独立关系表 | [深读：发票](invoice.md) |
| invoice_tracking_ids | 用量/外部系统的幂等追踪 | (tenant, account, record_date) 索引 | 同一 tracking id 只入一次账 | 卡片·[深读：发票](invoice.md) |
| invoice_tracking_id_history | 追踪历史 | target_record_id | 同构影子（2019 迁移补齐） | [深读：发票](invoice.md) |
| invoice_billing_events | 发票计费事件存档 | invoice_id 唯一；billing_events blob | 每张发票的生成依据序列化存档，支持审计与重算 | 卡片·[深读：发票](invoice.md) |

## 支付（9 张）

payment 模块，解决「钱怎么动、失败了怎么办」：payment 聚合 → transaction（每次网关操作）→ attempt（每次插件状态机尝试）三层，支付方式是指向插件的指针。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/payment.md](schema/payment.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片/深读 |
| --- | --- | --- | --- | --- |
| payments | 支付聚合根 | external_key 租户内唯一；state_name + last_success_state_name | 聚合只存当前态，历史在 history 与 transactions | 卡片·[深读：支付](payment.md) |
| payment_history | 支付历史 | target_record_id | 同构影子 | 卡片·[深读：支付](payment.md) |
| payment_transactions | 逐网关操作（购/退/贷记） | payment_id 索引；transaction_external_key 索引；transaction_status 索引 | transaction_type + 请求额/处理额双币双额 | 卡片·[深读：支付](payment.md) |
| payment_transaction_history | 操作历史 | target_record_id | 同构影子 | [深读：支付](payment.md) |
| payment_attempts | 插件状态机尝试 | transaction_id 索引；state_name 索引；plugin_properties mediumblob | 每次重试一行，插件透传属性落库 | 卡片·[深读：支付](payment.md) |
| payment_attempt_history | 尝试历史 | target_record_id | 同构影子 | [深读：支付](payment.md) |
| payment_methods | 支付方式（插件指针） | external_key 租户内唯一；plugin_name 索引；is_active | 不存卡号——敏感数据在网关/插件侧，这里只有指针 | 卡片·[深读：支付](payment.md) |
| payment_method_history | 支付方式历史 | target_record_id | 同构影子 | [深读：支付](payment.md) |
| invoice_payment_control_plugin_auto_pay_off | 自动支付关闭标记（控制插件状态） | account_id 索引；is_active | 用控制插件的持久状态表达「该账户关掉自动扣款」 | [深读：支付](payment.md) |

## 平台设施（16 张）

util + beatrix 两模块（util 17 张建表除去 sessions、node_infos、service_broadcasts 三张设施表，beatrix 2 张），解决「对象怎么挂附件、动作怎么审计、事件怎么投递、管理员怎么鉴权」。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/platform-infra.md](schema/platform-infra.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片/深读 |
| --- | --- | --- | --- | --- |
| custom_fields | 任意对象的 KV 自定义字段 | (object_id, object_type) 索引；(field_name, field_value) 索引 | 字段名不预定义——自由 KV，按名检索有索引 | 卡片·[深读：平台设施](platform-infra.md) |
| custom_field_history | 自定义字段历史 | target_record_id | 同构影子 | [深读：平台设施](platform-infra.md) |
| tags | 任意对象的标签实例 | (object_id) 索引；tag_definition_id | 标签定义与实例分离 | 卡片·[深读：平台设施](platform-infra.md) |
| tag_history | 标签历史 | target_record_id | 同构影子 | [深读：平台设施](platform-infra.md) |
| tag_definitions | 标签定义 | applicable_object_types varchar(500) | 定义侧声明可挂对象类型 | [深读：平台设施](platform-infra.md) |
| tag_definition_history | 标签定义历史 | target_record_id；account_record_id 可 NULL（注释说明） | 定义是租户级不是账户级 | [深读：平台设施](platform-infra.md) |
| audit_log | 全库审计日志 | (table_name, target_record_id) 索引；(target_record_id, table_name, tenant_record_id) 索引；change_type | 一张表审计所有表：靠 table_name+target_record_id 寻址 | 卡片·[深读：平台设施](platform-infra.md) |
| notifications | 内部队列（定时任务通知） | 三组队列索引（见卡片性能节） | processing_state/owner/available_date 三列实现任务认领 | 卡片·[深读：平台设施](platform-infra.md) |
| notifications_history | 队列历史 | effective_date 索引 | 处理完归档 | [深读：平台设施](platform-infra.md) |
| bus_events | 外发事件队列（webhook 等） | (processing_state, processing_owner, processing_available_date) 索引 | class_name + event_json 序列化事件 | 卡片·[深读：平台设施](platform-infra.md) |
| bus_events_history | 外发事件历史 | created_date 索引 | 归档 | [深读：平台设施](platform-infra.md) |
| bus_ext_events | 外部插件事件队列（beatrix） | 同 bus_events 结构 | 与 bus_events 分队列 | [深读：平台设施](platform-infra.md) |
| bus_ext_events_history | 外部插件事件历史 | created_date 索引（2025 迁移补建） | 归档 | [深读：平台设施](platform-infra.md) |
| users | 管理员账号 | username 唯一；password + password_salt | 独立salt 列存哈希盐 | [深读：平台设施](platform-infra.md) |
| user_roles | 管理员-角色 | (username, role_name) 索引 | 用用户名而非 id 关联（字符串外键） | [深读：平台设施](platform-infra.md) |
| roles_permissions | 角色-权限串 | (role_name, permission) 索引 | Shiro 风格权限串表 | [深读：平台设施](platform-infra.md) |
| （已排除）sessions / node_infos / service_broadcasts / tenant_broadcasts | 会话存储、集群节点注册、服务广播、租户缓存失效广播 | — | 按口径排除的框架/设施表 | — |

## 来源

1. [oss] killbill/killbill @ 66ad031（commit 由任务给定），Apache License 2.0（依据：快照根目录 `LICENSE:1-4` 的标准 Apache 2.0 文本）。快照经 GitHub tarball 获取。本文所有路径相对快照根目录，行号对应快照实际文件内容。

## 未核实

- 各模块 ddl.sql 与迁移文件由 flyway 类工具按序执行的具体装配方式未核对（迁移目录命名可证存在，执行器未读）。
- star 数（约 5.9k）与 commit 无法在快照内复核。
- `jaxrs` 模块确认无 SQL 文件；其是否复用 util 模块的 sessions 表未核实。
