# Kill Bill 表结构：订阅与目录

> 表由各模块的 ddl.sql 建库、flyway 风格迁移演进，ddl.sql 保持为当前完整结构；本文件逐列照录 ddl.sql 的建表定义，由 `scripts/extract/billing-killbill.mjs` 从源码提取，每条迁移改动回放核对后记进各表的备注，不做概括。 [1]

> 基线：killbill/killbill @ `66ad031`（Apache-2.0，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 18 张表。读法与取舍见 [subscription-catalog](../subscription-catalog.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **面向数据库**：DDL 是 MySQL 方言（`varchar`、`datetime`、`mediumblob` 等）；PostgreSQL 靠 `util/src/main/resources/org/killbill/billing/util/ddl-postgresql.sql` 建同名域（`datetime`、`mediumtext`、`longtext`、`mediumblob`、`blob`）后执行同一批语句，两库结构一致。
- **类型**：照 ddl.sql 原文照录。`bigint /*! unsigned */` 的 `/*! ... */` 在 MySQL 里是会执行的条件注释（无符号生效），在 PostgreSQL 里只是普通注释（有符号 `bigint`）。
- **`record_id serial`**：MySQL 里 serial 等价 `bigint unsigned NOT NULL AUTO_INCREMENT UNIQUE`；PostgreSQL 里是 `integer` 加序列默认值。全库每张表的内部主键都是它，对外键是 `id varchar(36)`（UUID）。
- **约束与默认值**：依次写「主键」「自增」「非空」「唯一」「默认 `原值`」；可空列不标注（与省略等价）。源码显式写的 `DEFAULT NULL` 照录为默认 `NULL`，语义上与不写等价。**全库不声明外键约束**，表间关联只靠列值对应（全景里的「关键关系」是逻辑关系）。
- **索引**：格子写索引名，标注（唯一）（复合）；复合索引与带 ASC/DESC 的列在表后「索引明细」展开。业务键 `id` 的唯一性来自各自的唯一索引；个别表（如 `audit_log`）没有 id 索引，照实照录。

## bundles

来源：`subscription/src/main/resources/org/killbill/billing/subscription/ddl.sql:111-125`（模块 `subscription` 的 ddl.sql），12 列。迁移轨迹：`subscription/src/main/resources/org/killbill/billing/subscription/migration/V20161005110304__bundles_external_key.sql:1`（修改列 `external_key` 定义）、`subscription/src/main/resources/org/killbill/billing/subscription/migration/V20161130055444__bundles_external_key_not_null.sql:1`（修改列 `external_key` 定义）、`subscription/src/main/resources/org/killbill/billing/subscription/migration/V20170920200757__bundle_external_key.sql:1`（删索引 `bundles_key`）、`subscription/src/main/resources/org/killbill/billing/subscription/migration/V20170920200757__bundle_external_key.sql:2`（建索引 `bundles_external_key`）、`subscription/src/main/resources/org/killbill/billing/subscription/migration/V20250917094124__bundles_index.sql:1`（建索引 `idx_bundles_tenant_record`）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | `idx_bundles_tenant_record`（复合） |
| `id` | `varchar(36)` | 非空；唯一 | `bundles_id`（唯一） |
| `external_key` | `varchar(255)` | 非空 | `bundles_external_key`（唯一，复合） |
| `account_id` | `varchar(36)` | 非空 | `bundles_account` |
| `last_sys_update_date` | `datetime` | — | — |
| `original_created_date` | `datetime` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `updated_by` | `varchar(50)` | 非空 | — |
| `updated_date` | `datetime` | 非空 | — |
| `account_record_id` | `bigint /*! unsigned */` | 非空 | `bundles_tenant_account_record_id`（复合） |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `bundles_external_key`（唯一，复合） `bundles_tenant_account_record_id`（复合） `idx_bundles_tenant_record`（复合） |

索引明细：

- `bundles_external_key`：唯一；列：`external_key`、`tenant_record_id`。
- `bundles_tenant_account_record_id`：列：`tenant_record_id`、`account_record_id`。
- `idx_bundles_tenant_record`：列：`tenant_record_id`、`record_id`。

## bundle_history

来源：`subscription/src/main/resources/org/killbill/billing/subscription/ddl.sql:133-149`（模块 `subscription` 的 ddl.sql），14 列。迁移轨迹：`subscription/src/main/resources/org/killbill/billing/subscription/migration/V20190220133701__subscription_history_tables.sql:51`（迁移里 DROP 后重建）、`subscription/src/main/resources/org/killbill/billing/subscription/migration/V20190220133701__subscription_history_tables.sql:52`（建表（本文件即建表来源））、`subscription/src/main/resources/org/killbill/billing/subscription/migration/V20190220133701__subscription_history_tables.sql:69`（建索引 `bundle_history_target_record_id`）、`subscription/src/main/resources/org/killbill/billing/subscription/migration/V20190220133701__subscription_history_tables.sql:70`（建索引 `bundle_history_tenant_record_id`）、`subscription/src/main/resources/org/killbill/billing/subscription/migration/V20250917094124__bundles_index.sql:2`（建索引 `idx_bundle_history_tenant_record`）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | `idx_bundle_history_tenant_record`（复合） |
| `id` | `varchar(36)` | 非空 | — |
| `target_record_id` | `bigint /*! unsigned */` | 非空 | `bundle_history_target_record_id` |
| `external_key` | `varchar(255)` | 非空 | — |
| `account_id` | `varchar(36)` | 非空 | — |
| `last_sys_update_date` | `datetime` | — | — |
| `original_created_date` | `datetime` | 非空 | — |
| `change_type` | `varchar(6)` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `updated_by` | `varchar(50)` | 非空 | — |
| `updated_date` | `datetime` | 非空 | — |
| `account_record_id` | `bigint /*! unsigned */` | 非空 | — |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `bundle_history_tenant_record_id` `idx_bundle_history_tenant_record`（复合） |

索引明细：

- `idx_bundle_history_tenant_record`：列：`tenant_record_id`、`record_id`。

## subscriptions

来源：`subscription/src/main/resources/org/killbill/billing/subscription/ddl.sql:61-78`（模块 `subscription` 的 ddl.sql），15 列。迁移轨迹：`subscription/src/main/resources/org/killbill/billing/subscription/migration/V20160915180903__cleanup_499.sql:1`（删列 `active_version`）、`subscription/src/main/resources/org/killbill/billing/subscription/migration/V20160915180903__cleanup_499.sql:2`（加列 `migrated`）、`subscription/src/main/resources/org/killbill/billing/subscription/migration/V20190712115638__subscription_external_key.sql:1`（加列 `external_key`）、`subscription/src/main/resources/org/killbill/billing/subscription/migration/V20190712115638__subscription_external_key.sql:3`（修改列 `external_key` 定义）、`subscription/src/main/resources/org/killbill/billing/subscription/migration/V20190712115638__subscription_external_key.sql:4`（建索引 `subscriptions_external_key`）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `id` | `varchar(36)` | 非空；唯一 | `subscriptions_id`（唯一） |
| `bundle_id` | `varchar(36)` | 非空 | `subscriptions_bundle_id` |
| `external_key` | `varchar(255)` | 非空 | `subscriptions_external_key`（唯一，复合） |
| `category` | `varchar(32)` | 非空 | — |
| `start_date` | `datetime` | 非空 | — |
| `bundle_start_date` | `datetime` | 非空 | — |
| `charged_through_date` | `datetime` | 默认 `NULL` | — |
| `migrated` | `boolean` | 非空；默认 `FALSE` | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `updated_by` | `varchar(50)` | 非空 | — |
| `updated_date` | `datetime` | 非空 | — |
| `account_record_id` | `bigint /*! unsigned */` | 非空 | `subscriptions_tenant_account_record_id`（复合） |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `subscriptions_external_key`（唯一，复合） `subscriptions_tenant_account_record_id`（复合） |

索引明细：

- `subscriptions_external_key`：唯一；列：`external_key`、`tenant_record_id`。
- `subscriptions_tenant_account_record_id`：列：`tenant_record_id`、`account_record_id`。

## subscription_history

来源：`subscription/src/main/resources/org/killbill/billing/subscription/ddl.sql:85-104`（模块 `subscription` 的 ddl.sql），17 列。迁移轨迹：`subscription/src/main/resources/org/killbill/billing/subscription/migration/V20190220133701__subscription_history_tables.sql:28`（迁移里 DROP 后重建）、`subscription/src/main/resources/org/killbill/billing/subscription/migration/V20190220133701__subscription_history_tables.sql:29`（建表（本文件即建表来源））、`subscription/src/main/resources/org/killbill/billing/subscription/migration/V20190220133701__subscription_history_tables.sql:48`（建索引 `subscription_history_target_record_id`）、`subscription/src/main/resources/org/killbill/billing/subscription/migration/V20190220133701__subscription_history_tables.sql:49`（建索引 `subscription_history_tenant_record_id`）、`subscription/src/main/resources/org/killbill/billing/subscription/migration/V20190712115638__subscription_external_key.sql:6`（加列 `external_key`）、`subscription/src/main/resources/org/killbill/billing/subscription/migration/V20190712115638__subscription_external_key.sql:8`（修改列 `external_key` 定义）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `id` | `varchar(36)` | 非空 | — |
| `target_record_id` | `bigint /*! unsigned */` | 非空 | `subscription_history_target_record_id` |
| `bundle_id` | `varchar(36)` | 非空 | — |
| `external_key` | `varchar(255)` | 非空 | — |
| `category` | `varchar(32)` | 非空 | — |
| `start_date` | `datetime` | 非空 | — |
| `bundle_start_date` | `datetime` | 非空 | — |
| `charged_through_date` | `datetime` | 默认 `NULL` | — |
| `migrated` | `boolean` | 非空；默认 `FALSE` | — |
| `change_type` | `varchar(6)` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `updated_by` | `varchar(50)` | 非空 | — |
| `updated_date` | `datetime` | 非空 | — |
| `account_record_id` | `bigint /*! unsigned */` | 非空 | — |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `subscription_history_tenant_record_id` |

## subscription_events

来源：`subscription/src/main/resources/org/killbill/billing/subscription/ddl.sql:4-24`（模块 `subscription` 的 ddl.sql），18 列。迁移轨迹：`subscription/src/main/resources/org/killbill/billing/subscription/migration/V20160915180903__cleanup_499.sql:3`（删列 `requested_date`）、`subscription/src/main/resources/org/killbill/billing/subscription/migration/V20160915180903__cleanup_499.sql:4`（删列 `current_version`）、`subscription/src/main/resources/org/killbill/billing/subscription/migration/V20160915180904__bcd_546.sql:1`（修改列 `event_type` 定义）、`subscription/src/main/resources/org/killbill/billing/subscription/migration/V20160915180904__bcd_546.sql:2`（加列 `billing_cycle_day_local`）、`subscription/src/main/resources/org/killbill/billing/subscription/migration/V20161703111745__plan_length_NA.sql:1`（修改列 `plan_name` 定义）、`subscription/src/main/resources/org/killbill/billing/subscription/migration/V20161703111745__plan_length_NA.sql:2`（修改列 `phase_name` 定义）、`subscription/src/main/resources/org/killbill/billing/subscription/migration/V20221115152614__subscription_events_quantity.sql:1`（加列 `quantity`）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `id` | `varchar(36)` | 非空；唯一 | `subscription_events_id`（唯一） `idx_ent_2`（复合） |
| `event_type` | `varchar(15)` | 非空 | — |
| `user_type` | `varchar(25)` | 默认 `NULL` | — |
| `effective_date` | `datetime` | 非空 | `idx_ent_1`（复合） `idx_ent_2`（复合） |
| `subscription_id` | `varchar(36)` | 非空 | `idx_ent_1`（复合） `idx_ent_2`（复合） |
| `plan_name` | `varchar(255)` | 默认 `NULL` | — |
| `phase_name` | `varchar(255)` | 默认 `NULL` | — |
| `price_list_name` | `varchar(64)` | 默认 `NULL` | — |
| `billing_cycle_day_local` | `int` | 默认 `NULL` | — |
| `quantity` | `int` | 默认 `1` | — |
| `is_active` | `boolean` | 默认 `true` | `idx_ent_1`（复合） |
| `created_by` | `varchar(50)` | 非空 | — |
| `created_date` | `datetime` | 非空 | `idx_ent_2`（复合） |
| `updated_by` | `varchar(50)` | 非空 | — |
| `updated_date` | `datetime` | 非空 | — |
| `account_record_id` | `bigint /*! unsigned */` | 非空 | `subscription_events_tenant_account_record_id`（复合） |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `subscription_events_tenant_account_record_id`（复合） |

索引明细：

- `idx_ent_1`：列：`subscription_id`、`is_active`、`effective_date`。
- `idx_ent_2`：列：`subscription_id`、`effective_date`、`created_date`、`id`。
- `subscription_events_tenant_account_record_id`：列：`tenant_record_id`、`account_record_id`。

## subscription_event_history

来源：`subscription/src/main/resources/org/killbill/billing/subscription/ddl.sql:32-54`（模块 `subscription` 的 ddl.sql），20 列。迁移轨迹：`subscription/src/main/resources/org/killbill/billing/subscription/migration/V20190220133701__subscription_history_tables.sql:1`（迁移里 DROP 后重建）、`subscription/src/main/resources/org/killbill/billing/subscription/migration/V20190220133701__subscription_history_tables.sql:2`（建表（本文件即建表来源））、`subscription/src/main/resources/org/killbill/billing/subscription/migration/V20190220133701__subscription_history_tables.sql:24`（建索引 `subscription_event_history_target_record_id`）、`subscription/src/main/resources/org/killbill/billing/subscription/migration/V20190220133701__subscription_history_tables.sql:25`（建索引 `subscription_event_history_tenant_record_id`）、`subscription/src/main/resources/org/killbill/billing/subscription/migration/V20221115152614__subscription_events_quantity.sql:2`（加列 `quantity`）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `id` | `varchar(36)` | 非空 | — |
| `target_record_id` | `bigint /*! unsigned */` | 非空 | `subscription_event_history_target_record_id` |
| `event_type` | `varchar(15)` | 非空 | — |
| `user_type` | `varchar(25)` | 默认 `NULL` | — |
| `effective_date` | `datetime` | 非空 | — |
| `subscription_id` | `varchar(36)` | 非空 | — |
| `plan_name` | `varchar(255)` | 默认 `NULL` | — |
| `phase_name` | `varchar(255)` | 默认 `NULL` | — |
| `price_list_name` | `varchar(64)` | 默认 `NULL` | — |
| `billing_cycle_day_local` | `int` | 默认 `NULL` | — |
| `quantity` | `int` | 默认 `1` | — |
| `is_active` | `boolean` | 默认 `true` | — |
| `change_type` | `varchar(6)` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `updated_by` | `varchar(50)` | 非空 | — |
| `updated_date` | `datetime` | 非空 | — |
| `account_record_id` | `bigint /*! unsigned */` | 非空 | — |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `subscription_event_history_tenant_record_id` |

## blocking_states

来源：`entitlement/src/main/resources/org/killbill/billing/entitlement/ddl.sql:4-23`（模块 `entitlement` 的 ddl.sql），17 列。迁移轨迹：`entitlement/src/main/resources/org/killbill/billing/entitlement/migration/V20161208173547__blocking_states_id_idx.sql:1`（建索引 `blocking_states_id_real`）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `id` | `varchar(36)` | 非空 | `blocking_states_id_real` |
| `blockable_id` | `varchar(36)` | 非空 | `blocking_states_id` |
| `type` | `varchar(20)` | 非空 | — |
| `state` | `varchar(50)` | 非空 | — |
| `service` | `varchar(20)` | 非空 | — |
| `block_change` | `boolean` | 非空 | — |
| `block_entitlement` | `boolean` | 非空 | — |
| `block_billing` | `boolean` | 非空 | — |
| `effective_date` | `datetime` | 非空 | — |
| `is_active` | `boolean` | 默认 `true` | — |
| `created_date` | `datetime` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `updated_date` | `datetime` | 默认 `NULL` | — |
| `updated_by` | `varchar(50)` | 默认 `NULL` | — |
| `account_record_id` | `bigint /*! unsigned */` | 非空 | `blocking_states_tenant_account_record_id`（复合） |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `blocking_states_tenant_account_record_id`（复合） |

索引明细：

- `blocking_states_tenant_account_record_id`：列：`tenant_record_id`、`account_record_id`。

## blocking_state_history

来源：`entitlement/src/main/resources/org/killbill/billing/entitlement/ddl.sql:29-50`（模块 `entitlement` 的 ddl.sql），19 列。迁移轨迹：`entitlement/src/main/resources/org/killbill/billing/entitlement/migration/V20190221163050__blocking_state_history_tables.sql:1`（迁移里 DROP 后重建）、`entitlement/src/main/resources/org/killbill/billing/entitlement/migration/V20190221163050__blocking_state_history_tables.sql:2`（建表（本文件即建表来源））、`entitlement/src/main/resources/org/killbill/billing/entitlement/migration/V20190221163050__blocking_state_history_tables.sql:24`（建索引 `blocking_state_history_target_record_id`）、`entitlement/src/main/resources/org/killbill/billing/entitlement/migration/V20190221163050__blocking_state_history_tables.sql:25`（建索引 `blocking_state_history_tenant_record_id`）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `id` | `varchar(36)` | 非空 | — |
| `target_record_id` | `bigint /*! unsigned */` | 非空 | `blocking_state_history_target_record_id` |
| `blockable_id` | `varchar(36)` | 非空 | — |
| `type` | `varchar(20)` | 非空 | — |
| `state` | `varchar(50)` | 非空 | — |
| `service` | `varchar(20)` | 非空 | — |
| `block_change` | `boolean` | 非空 | — |
| `block_entitlement` | `boolean` | 非空 | — |
| `block_billing` | `boolean` | 非空 | — |
| `effective_date` | `datetime` | 非空 | — |
| `is_active` | `boolean` | 默认 `true` | — |
| `change_type` | `varchar(6)` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `updated_date` | `datetime` | 默认 `NULL` | — |
| `updated_by` | `varchar(50)` | 默认 `NULL` | — |
| `account_record_id` | `bigint /*! unsigned */` | 非空 | — |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `blocking_state_history_tenant_record_id` |

## catalog_override_plan_definition

来源：`catalog/src/main/resources/org/killbill/billing/catalog/ddl.sql:4-13`（模块 `catalog` 的 ddl.sql），7 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `parent_plan_name` | `varchar(255)` | 非空 | — |
| `effective_date` | `datetime` | 非空 | — |
| `is_active` | `boolean` | 默认 `true` | — |
| `created_date` | `datetime` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `catalog_override_plan_definition_tenant_record_id` |

## catalog_override_phase_definition

来源：`catalog/src/main/resources/org/killbill/billing/catalog/ddl.sql:17-28`（模块 `catalog` 的 ddl.sql），9 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `parent_phase_name` | `varchar(255)` | 非空 | `catalog_override_phase_definition_idx`（复合） |
| `currency` | `varchar(3)` | 非空 | `catalog_override_phase_definition_idx`（复合） |
| `fixed_price` | `numeric(15,9)` | — | — |
| `recurring_price` | `numeric(15,9)` | — | — |
| `effective_date` | `datetime` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `catalog_override_phase_definition_idx`（复合） |

索引明细：

- `catalog_override_phase_definition_idx`：列：`tenant_record_id`、`parent_phase_name`、`currency`。

## catalog_override_plan_phase

来源：`catalog/src/main/resources/org/killbill/billing/catalog/ddl.sql:32-41`（模块 `catalog` 的 ddl.sql），7 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `phase_number` | `int /*! unsigned */` | 非空 | `catalog_override_plan_phase_idx`（复合） |
| `phase_def_record_id` | `bigint /*! unsigned */` | 非空 | `catalog_override_plan_phase_idx`（复合） |
| `target_plan_def_record_id` | `bigint /*! unsigned */` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `catalog_override_plan_phase_idx`（复合） |

索引明细：

- `catalog_override_plan_phase_idx`：列：`tenant_record_id`、`phase_number`、`phase_def_record_id`。

## catalog_override_usage_definition

来源：`catalog/src/main/resources/org/killbill/billing/catalog/ddl.sql:45-57`（模块 `catalog` 的 ddl.sql），10 列。迁移轨迹：`catalog/src/main/resources/org/killbill/billing/catalog/migration/V20161220000000__unit_price_override.sql:1`（迁移里 DROP 后重建）、`catalog/src/main/resources/org/killbill/billing/catalog/migration/V20161220000000__unit_price_override.sql:2`（建表（本文件即建表来源））、`catalog/src/main/resources/org/killbill/billing/catalog/migration/V20161220000000__unit_price_override.sql:16`（建索引 `catalog_override_usage_definition_idx`）、`catalog/src/main/resources/org/killbill/billing/catalog/migration/V20190717161524__recreate_index_tier_definition.sql:1`（删索引 `catalog_override_tier_definition_idx`）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `parent_usage_name` | `varchar(255)` | 非空 | `catalog_override_usage_definition_idx`（复合） |
| `type` | `varchar(255)` | 非空 | — |
| `fixed_price` | `decimal(15,9)` | — | — |
| `recurring_price` | `decimal(15,9)` | — | — |
| `currency` | `varchar(3)` | 非空 | `catalog_override_usage_definition_idx`（复合） |
| `effective_date` | `datetime` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `catalog_override_usage_definition_idx`（复合） |

索引明细：

- `catalog_override_usage_definition_idx`：列：`tenant_record_id`、`parent_usage_name`、`currency`。

## catalog_override_tier_definition

来源：`catalog/src/main/resources/org/killbill/billing/catalog/ddl.sql:61-71`（模块 `catalog` 的 ddl.sql），8 列。迁移轨迹：`catalog/src/main/resources/org/killbill/billing/catalog/migration/V20161220000000__unit_price_override.sql:19`（迁移里 DROP 后重建）、`catalog/src/main/resources/org/killbill/billing/catalog/migration/V20161220000000__unit_price_override.sql:20`（建表（本文件即建表来源））、`catalog/src/main/resources/org/killbill/billing/catalog/migration/V20190717161524__recreate_index_tier_definition.sql:2`（建索引 `catalog_override_tier_definition_idx`）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `fixed_price` | `decimal(15,9)` | — | — |
| `recurring_price` | `decimal(15,9)` | — | — |
| `currency` | `varchar(3)` | 非空 | `catalog_override_tier_definition_idx`（复合） |
| `effective_date` | `datetime` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `catalog_override_tier_definition_idx`（复合） |

索引明细：

- `catalog_override_tier_definition_idx`：列：`tenant_record_id`、`currency`。

## catalog_override_block_definition

来源：`catalog/src/main/resources/org/killbill/billing/catalog/ddl.sql:75-87`（模块 `catalog` 的 ddl.sql），10 列。迁移轨迹：`catalog/src/main/resources/org/killbill/billing/catalog/migration/V20161220000000__unit_price_override.sql:34`（迁移里 DROP 后重建）、`catalog/src/main/resources/org/killbill/billing/catalog/migration/V20161220000000__unit_price_override.sql:35`（建表（本文件即建表来源））、`catalog/src/main/resources/org/killbill/billing/catalog/migration/V20161220000000__unit_price_override.sql:49`（建索引 `catalog_override_block_definition_idx`）、`catalog/src/main/resources/org/killbill/billing/catalog/migration/V20190717131708__rename_size_field.sql:1`（把列 `size` 改名为 `bsize`）、`catalog/src/main/resources/org/killbill/billing/catalog/migration/V20220208000000__change_usage_and_catalog_attrs_type.sql:3`（修改列 `bsize` 定义）、`catalog/src/main/resources/org/killbill/billing/catalog/migration/V20220208000000__change_usage_and_catalog_attrs_type.sql:4`（修改列 `max` 定义）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `parent_unit_name` | `varchar(255)` | 非空 | `catalog_override_block_definition_idx`（复合） |
| `bsize` | `decimal(18,9)` | 非空 | — |
| `max` | `decimal(18,9)` | — | — |
| `currency` | `varchar(3)` | 非空 | `catalog_override_block_definition_idx`（复合） |
| `price` | `decimal(15,9)` | 非空 | — |
| `effective_date` | `datetime` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `catalog_override_block_definition_idx`（复合） |

索引明细：

- `catalog_override_block_definition_idx`：列：`tenant_record_id`、`parent_unit_name`、`currency`。

## catalog_override_phase_usage

来源：`catalog/src/main/resources/org/killbill/billing/catalog/ddl.sql:91-100`（模块 `catalog` 的 ddl.sql），7 列。迁移轨迹：`catalog/src/main/resources/org/killbill/billing/catalog/migration/V20161220000000__unit_price_override.sql:52`（迁移里 DROP 后重建）、`catalog/src/main/resources/org/killbill/billing/catalog/migration/V20161220000000__unit_price_override.sql:53`（建表（本文件即建表来源））、`catalog/src/main/resources/org/killbill/billing/catalog/migration/V20240909171435__catalog_override_phase_usage_idx.sql:1`（删索引 `catalog_override_phase_usage_idx`）、`catalog/src/main/resources/org/killbill/billing/catalog/migration/V20240909171435__catalog_override_phase_usage_idx.sql:2`（建索引 `catalog_override_phase_usage_idx1`）、`catalog/src/main/resources/org/killbill/billing/catalog/migration/V20240909171435__catalog_override_phase_usage_idx.sql:3`（建索引 `catalog_override_phase_usage_idx2`）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `usage_number` | `int /*! unsigned */` | — | — |
| `usage_def_record_id` | `bigint /*! unsigned */` | 非空 | `catalog_override_phase_usage_idx1` |
| `target_phase_def_record_id` | `bigint /*! unsigned */` | 非空 | `catalog_override_phase_usage_idx2`（复合） |
| `created_date` | `datetime` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `catalog_override_phase_usage_idx2`（复合） |

索引明细：

- `catalog_override_phase_usage_idx2`：列：`tenant_record_id`、`target_phase_def_record_id`。

## catalog_override_usage_tier

来源：`catalog/src/main/resources/org/killbill/billing/catalog/ddl.sql:106-115`（模块 `catalog` 的 ddl.sql），7 列。迁移轨迹：`catalog/src/main/resources/org/killbill/billing/catalog/migration/V20161220000000__unit_price_override.sql:66`（迁移里 DROP 后重建）、`catalog/src/main/resources/org/killbill/billing/catalog/migration/V20161220000000__unit_price_override.sql:67`（建表（本文件即建表来源））、`catalog/src/main/resources/org/killbill/billing/catalog/migration/V20161220000000__unit_price_override.sql:78`（建索引 `catalog_override_usage_tier_idx`）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `tier_number` | `int /*! unsigned */` | — | `catalog_override_usage_tier_idx`（复合） |
| `tier_def_record_id` | `bigint /*! unsigned */` | 非空 | `catalog_override_usage_tier_idx`（复合） |
| `target_usage_def_record_id` | `bigint /*! unsigned */` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `catalog_override_usage_tier_idx`（复合） |

索引明细：

- `catalog_override_usage_tier_idx`：列：`tenant_record_id`、`tier_number`、`tier_def_record_id`。

## catalog_override_tier_block

来源：`catalog/src/main/resources/org/killbill/billing/catalog/ddl.sql:119-128`（模块 `catalog` 的 ddl.sql），7 列。迁移轨迹：`catalog/src/main/resources/org/killbill/billing/catalog/migration/V20161220000000__unit_price_override.sql:81`（迁移里 DROP 后重建）、`catalog/src/main/resources/org/killbill/billing/catalog/migration/V20161220000000__unit_price_override.sql:82`（建表（本文件即建表来源））、`catalog/src/main/resources/org/killbill/billing/catalog/migration/V20161220000000__unit_price_override.sql:93`（建索引 `catalog_override_tier_block_idx`）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `block_number` | `int /*! unsigned */` | — | `catalog_override_tier_block_idx`（复合） |
| `block_def_record_id` | `bigint /*! unsigned */` | 非空 | `catalog_override_tier_block_idx`（复合） |
| `target_tier_def_record_id` | `bigint /*! unsigned */` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `catalog_override_tier_block_idx`（复合） |

索引明细：

- `catalog_override_tier_block_idx`：列：`tenant_record_id`、`block_number`、`block_def_record_id`。

## rolled_up_usage

来源：`usage/src/main/resources/org/killbill/billing/usage/ddl.sql:4-17`（模块 `usage` 的 ddl.sql），11 列。迁移轨迹：`usage/src/main/resources/org/killbill/billing/usage/migration/V20160915180905__tracking_id_502.sql:1`（加列 `tracking_id`）、`usage/src/main/resources/org/killbill/billing/usage/migration/V20160915180905__tracking_id_502.sql:2`（修改列 `subscription_id` 定义）、`usage/src/main/resources/org/killbill/billing/usage/migration/V20160915180905__tracking_id_502.sql:3`（修改列 `unit_type` 定义）、`usage/src/main/resources/org/killbill/billing/usage/migration/V20161130005717__add_tracking_id_index_502.sql:1`（建索引 `rolled_up_usage_tracking_id_subscription_id_tenant_record_id`）、`catalog/src/main/resources/org/killbill/billing/catalog/migration/V20220208000000__change_usage_and_catalog_attrs_type.sql:1`（修改列 `amount` 定义）、`usage/src/main/resources/org/killbill/billing/usage/migration/V2022070713524522__record_date_time.sql:1`（修改列 `record_date` 定义）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `id` | `varchar(36)` | 非空；唯一 | `rolled_up_usage_id`（唯一） |
| `subscription_id` | `varchar(36)` | 非空 | `rolled_up_usage_subscription_id` `rolled_up_usage_tracking_id_subscription_id_tenant_record_id`（复合） |
| `unit_type` | `varchar(255)` | 非空 | — |
| `record_date` | `datetime` | 非空 | — |
| `amount` | `decimal(18,9)` | 非空 | — |
| `tracking_id` | `varchar(128)` | 非空 | `rolled_up_usage_tracking_id_subscription_id_tenant_record_id`（复合） |
| `created_by` | `varchar(50)` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `account_record_id` | `bigint /*! unsigned */` | 非空 | `rolled_up_usage_tenant_account_record_id`（复合） `rolled_up_usage_account_record_id` |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `rolled_up_usage_tenant_account_record_id`（复合） `rolled_up_usage_tracking_id_subscription_id_tenant_record_id`（复合） |

索引明细：

- `rolled_up_usage_subscription_id`：列：`subscription_id ASC`（ASC）。
- `rolled_up_usage_tenant_account_record_id`：列：`tenant_record_id`、`account_record_id`。
- `rolled_up_usage_tracking_id_subscription_id_tenant_record_id`：列：`tracking_id`、`subscription_id`、`tenant_record_id`。

## 来源

- [1] [oss] killbill/killbill（Apache-2.0）commit `66ad031` 的 10 个模块 ddl.sql（`*/src/main/resources/org/killbill/billing/*/ddl.sql`，装载顺序见 profiles/killbill/src/main/java/org/killbill/billing/server/modules/KillBillEmbeddedDBProvider.java:33-48）。各表「来源」行给出建表语句所在文件与行号；表的备注按 V 版本号顺序列出此后 migration/（各模块 `src/main/resources/org/killbill/billing/*/migration/`，util 在 `util/src/main/resources/migration/`）对该表的每一条结构改动。
