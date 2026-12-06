# Kill Bill 表结构：支付

> 表由各模块的 ddl.sql 建库、flyway 风格迁移演进，ddl.sql 保持为当前完整结构；本文件逐列照录 ddl.sql 的建表定义，由 `scripts/extract/billing-killbill.mjs` 从源码提取，每条迁移改动回放核对后记进各表的备注，不做概括。 [1]

> 基线：killbill/killbill @ `66ad031`（Apache-2.0，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 9 张表。读法与取舍见 [payment](../payment.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **面向数据库**：DDL 是 MySQL 方言（`varchar`、`datetime`、`mediumblob` 等）；PostgreSQL 靠 `util/src/main/resources/org/killbill/billing/util/ddl-postgresql.sql` 建同名域（`datetime`、`mediumtext`、`longtext`、`mediumblob`、`blob`）后执行同一批语句，两库结构一致。
- **类型**：照 ddl.sql 原文照录。`bigint /*! unsigned */` 的 `/*! ... */` 在 MySQL 里是会执行的条件注释（无符号生效），在 PostgreSQL 里只是普通注释（有符号 `bigint`）。
- **`record_id serial`**：MySQL 里 serial 等价 `bigint unsigned NOT NULL AUTO_INCREMENT UNIQUE`；PostgreSQL 里是 `integer` 加序列默认值。全库每张表的内部主键都是它，对外键是 `id varchar(36)`（UUID）。
- **约束与默认值**：依次写「主键」「自增」「非空」「唯一」「默认 `原值`」；可空列不标注（与省略等价）。源码显式写的 `DEFAULT NULL` 照录为默认 `NULL`，语义上与不写等价。**全库不声明外键约束**，表间关联只靠列值对应（全景里的「关键关系」是逻辑关系）。
- **索引**：格子写索引名，标注（唯一）（复合）；复合索引与带 ASC/DESC 的列在表后「索引明细」展开。业务键 `id` 的唯一性来自各自的唯一索引；个别表（如 `audit_log`）没有 id 索引，照实照录。

## payments

来源：`payment/src/main/resources/org/killbill/billing/payment/ddl.sql:106-121`（模块 `payment` 的 ddl.sql），13 列。迁移轨迹：`payment/src/main/resources/org/killbill/billing/payment/migration/V20170123023324__add_payments_tenant_record_id_state_name_index.sql:1`（建索引 `payments_tenant_record_id_state_name`）、`payment/src/main/resources/org/killbill/billing/payment/migration/V20250917094126__payments_payment_methods_index.sql:1`（建索引 `idx_payments_tenant_record`）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | `idx_payments_tenant_record`（复合） |
| `id` | `varchar(36)` | 非空；唯一 | `payments_id`（唯一） |
| `account_id` | `varchar(36)` | 非空 | `payments_accnt` |
| `payment_method_id` | `varchar(36)` | 非空 | — |
| `external_key` | `varchar(255)` | 非空 | `payments_key`（唯一，复合） |
| `state_name` | `varchar(64)` | 默认 `NULL` | `payments_tenant_record_id_state_name`（复合） |
| `last_success_state_name` | `varchar(64)` | 默认 `NULL` | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `updated_by` | `varchar(50)` | 非空 | — |
| `updated_date` | `datetime` | 非空 | — |
| `account_record_id` | `bigint /*! unsigned */` | 非空 | `payments_tenant_account_record_id`（复合） |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `payments_key`（唯一，复合） `payments_tenant_account_record_id`（复合） `payments_tenant_record_id_state_name`（复合） `idx_payments_tenant_record`（复合） |

索引明细：

- `payments_key`：唯一；列：`external_key`、`tenant_record_id`。
- `payments_tenant_account_record_id`：列：`tenant_record_id`、`account_record_id`。
- `payments_tenant_record_id_state_name`：列：`tenant_record_id`、`state_name`。
- `idx_payments_tenant_record`：列：`tenant_record_id`、`record_id`。

## payment_history

来源：`payment/src/main/resources/org/killbill/billing/payment/ddl.sql:130-147`（模块 `payment` 的 ddl.sql），15 列。迁移轨迹：`payment/src/main/resources/org/killbill/billing/payment/migration/V20250917094126__payments_payment_methods_index.sql:2`（建索引 `idx_payment_history_tenant_record`）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | `idx_payment_history_tenant_record`（复合） |
| `id` | `varchar(36)` | 非空 | — |
| `target_record_id` | `bigint /*! unsigned */` | 非空 | `payment_history_target_record_id` |
| `account_id` | `varchar(36)` | 非空 | — |
| `payment_method_id` | `varchar(36)` | 非空 | — |
| `external_key` | `varchar(255)` | 非空 | — |
| `state_name` | `varchar(64)` | 默认 `NULL` | — |
| `last_success_state_name` | `varchar(64)` | 默认 `NULL` | — |
| `change_type` | `varchar(6)` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `updated_by` | `varchar(50)` | 非空 | — |
| `updated_date` | `datetime` | 非空 | — |
| `account_record_id` | `bigint /*! unsigned */` | 非空 | `payment_history_tenant_account_record_id`（复合） |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `payment_history_tenant_account_record_id`（复合） `idx_payment_history_tenant_record`（复合） |

索引明细：

- `payment_history_tenant_account_record_id`：列：`tenant_record_id`、`account_record_id`。
- `idx_payment_history_tenant_record`：列：`tenant_record_id`、`record_id`。

## payment_transactions

来源：`payment/src/main/resources/org/killbill/billing/payment/ddl.sql:153-175`（模块 `payment` 的 ddl.sql），20 列。迁移轨迹：`payment/src/main/resources/org/killbill/billing/payment/migration/V20170302005722__enlarge_gateway_error_msg.sql:1`（修改列 `gateway_error_msg` 定义）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `id` | `varchar(36)` | 非空；唯一 | `transactions_id`（唯一） |
| `attempt_id` | `varchar(36)` | 默认 `NULL` | — |
| `transaction_external_key` | `varchar(255)` | 非空 | `transactions_key` |
| `transaction_type` | `varchar(32)` | 非空 | — |
| `effective_date` | `datetime` | 非空 | — |
| `transaction_status` | `varchar(50)` | 非空 | `transactions_status` |
| `amount` | `numeric(15,9)` | — | — |
| `currency` | `varchar(3)` | — | — |
| `processed_amount` | `numeric(15,9)` | — | — |
| `processed_currency` | `varchar(3)` | — | — |
| `payment_id` | `varchar(36)` | 非空 | `transactions_payment_id` |
| `gateway_error_code` | `varchar(32)` | — | — |
| `gateway_error_msg` | `text` | — | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `updated_by` | `varchar(50)` | 非空 | — |
| `updated_date` | `datetime` | 非空 | — |
| `account_record_id` | `bigint /*! unsigned */` | 非空 | `transactions_tenant_account_record_id`（复合） |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `transactions_tenant_account_record_id`（复合） |

索引明细：

- `transactions_tenant_account_record_id`：列：`tenant_record_id`、`account_record_id`。

## payment_transaction_history

来源：`payment/src/main/resources/org/killbill/billing/payment/ddl.sql:183-207`（模块 `payment` 的 ddl.sql），22 列。迁移轨迹：`payment/src/main/resources/org/killbill/billing/payment/migration/V20170302005722__enlarge_gateway_error_msg.sql:2`（修改列 `gateway_error_msg` 定义）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `id` | `varchar(36)` | 非空 | — |
| `attempt_id` | `varchar(36)` | 默认 `NULL` | — |
| `transaction_external_key` | `varchar(255)` | 非空 | — |
| `target_record_id` | `bigint /*! unsigned */` | 非空 | `transaction_history_target_record_id` |
| `transaction_type` | `varchar(32)` | 非空 | — |
| `effective_date` | `datetime` | 非空 | — |
| `transaction_status` | `varchar(50)` | 非空 | — |
| `amount` | `numeric(15,9)` | — | — |
| `currency` | `varchar(3)` | — | — |
| `processed_amount` | `numeric(15,9)` | — | — |
| `processed_currency` | `varchar(3)` | — | — |
| `payment_id` | `varchar(36)` | 非空 | — |
| `gateway_error_code` | `varchar(32)` | — | — |
| `gateway_error_msg` | `text` | — | — |
| `change_type` | `varchar(6)` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `updated_by` | `varchar(50)` | 非空 | — |
| `updated_date` | `datetime` | 非空 | — |
| `account_record_id` | `bigint /*! unsigned */` | 非空 | `transaction_history_tenant_account_record_id`（复合） |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `transaction_history_tenant_account_record_id`（复合） |

索引明细：

- `transaction_history_tenant_account_record_id`：列：`tenant_record_id`、`account_record_id`。

## payment_attempts

来源：`payment/src/main/resources/org/killbill/billing/payment/ddl.sql:4-25`（模块 `payment` 的 ddl.sql），19 列。迁移轨迹：`payment/src/main/resources/org/killbill/billing/payment/migration/V20161005110745__payment_external_keys.sql:1`（修改列 `payment_external_key` 定义）、`payment/src/main/resources/org/killbill/billing/payment/migration/V20161005110745__payment_external_keys.sql:2`（修改列 `transaction_external_key` 定义）、`payment/src/main/resources/org/killbill/billing/payment/migration/V20161130055443__payment_external_keys_not_null.sql:1`（修改列 `payment_external_key` 定义）、`payment/src/main/resources/org/killbill/billing/payment/migration/V20161130055443__payment_external_keys_not_null.sql:2`（修改列 `transaction_external_key` 定义）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `id` | `varchar(36)` | 非空；唯一 | `payment_attempts_id`（唯一） |
| `account_id` | `varchar(36)` | 非空 | — |
| `payment_method_id` | `varchar(36)` | 默认 `NULL` | — |
| `payment_external_key` | `varchar(255)` | 非空 | `payment_attempts_payment_key` |
| `transaction_id` | `varchar(36)` | — | `payment_attempts_payment` |
| `transaction_external_key` | `varchar(255)` | 非空 | `payment_attempts_payment_transaction_key` |
| `transaction_type` | `varchar(32)` | 非空 | — |
| `state_name` | `varchar(32)` | 非空 | `payment_attempts_payment_state` |
| `amount` | `numeric(15,9)` | — | — |
| `currency` | `varchar(3)` | — | — |
| `plugin_name` | `varchar(1024)` | 非空 | — |
| `plugin_properties` | `mediumblob` | — | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `updated_by` | `varchar(50)` | 非空 | — |
| `updated_date` | `datetime` | 非空 | — |
| `account_record_id` | `bigint /*! unsigned */` | 非空 | `payment_attempts_tenant_account_record_id`（复合） |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `payment_attempts_tenant_account_record_id`（复合） |

索引明细：

- `payment_attempts_tenant_account_record_id`：列：`tenant_record_id`、`account_record_id`。

## payment_attempt_history

来源：`payment/src/main/resources/org/killbill/billing/payment/ddl.sql:34-57`（模块 `payment` 的 ddl.sql），21 列。迁移轨迹：`payment/src/main/resources/org/killbill/billing/payment/migration/V20161005110745__payment_external_keys.sql:3`（修改列 `payment_external_key` 定义）、`payment/src/main/resources/org/killbill/billing/payment/migration/V20161005110745__payment_external_keys.sql:4`（修改列 `transaction_external_key` 定义）、`payment/src/main/resources/org/killbill/billing/payment/migration/V20161130055443__payment_external_keys_not_null.sql:3`（修改列 `payment_external_key` 定义）、`payment/src/main/resources/org/killbill/billing/payment/migration/V20161130055443__payment_external_keys_not_null.sql:4`（修改列 `transaction_external_key` 定义）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `id` | `varchar(36)` | 非空 | — |
| `target_record_id` | `bigint /*! unsigned */` | 非空 | `payment_attempt_history_target_record_id` |
| `account_id` | `varchar(36)` | 非空 | — |
| `payment_method_id` | `varchar(36)` | 默认 `NULL` | — |
| `payment_external_key` | `varchar(255)` | 非空 | — |
| `transaction_id` | `varchar(36)` | — | — |
| `transaction_external_key` | `varchar(255)` | 非空 | — |
| `transaction_type` | `varchar(32)` | 非空 | — |
| `state_name` | `varchar(32)` | 非空 | — |
| `amount` | `numeric(15,9)` | — | — |
| `currency` | `varchar(3)` | — | — |
| `plugin_name` | `varchar(1024)` | 非空 | — |
| `plugin_properties` | `mediumblob` | — | — |
| `change_type` | `varchar(6)` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `updated_by` | `varchar(50)` | 非空 | — |
| `updated_date` | `datetime` | 非空 | — |
| `account_record_id` | `bigint /*! unsigned */` | 非空 | `payment_attempt_history_tenant_account_record_id`（复合） |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `payment_attempt_history_tenant_account_record_id`（复合） |

索引明细：

- `payment_attempt_history_tenant_account_record_id`：列：`tenant_record_id`、`account_record_id`。

## payment_methods

来源：`payment/src/main/resources/org/killbill/billing/payment/ddl.sql:62-76`（模块 `payment` 的 ddl.sql），12 列。迁移轨迹：`payment/src/main/resources/org/killbill/billing/payment/migration/V20160324060345__revisit_payment_methods_indexes_509.sql:1`（删索引 `payment_methods_active_accnt`）、`payment/src/main/resources/org/killbill/billing/payment/migration/V20250917094126__payments_payment_methods_index.sql:3`（建索引 `idx_payment_methods_tenant_record`）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | `idx_payment_methods_tenant_record`（复合） |
| `id` | `varchar(36)` | 非空；唯一 | `payment_methods_id`（唯一） |
| `external_key` | `varchar(255)` | 非空 | `payment_methods_external_key`（唯一，复合） |
| `account_id` | `varchar(36)` | 非空 | — |
| `plugin_name` | `varchar(50)` | 非空 | `payment_methods_plugin_name` |
| `is_active` | `boolean` | 默认 `true` | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `updated_by` | `varchar(50)` | 非空 | — |
| `updated_date` | `datetime` | 非空 | — |
| `account_record_id` | `bigint /*! unsigned */` | 非空 | `payment_methods_tenant_account_record_id`（复合） |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `payment_methods_external_key`（唯一，复合） `payment_methods_tenant_account_record_id`（复合） `idx_payment_methods_tenant_record`（复合） |

索引明细：

- `payment_methods_external_key`：唯一；列：`external_key`、`tenant_record_id`。
- `payment_methods_tenant_account_record_id`：列：`tenant_record_id`、`account_record_id`。
- `idx_payment_methods_tenant_record`：列：`tenant_record_id`、`record_id`。

## payment_method_history

来源：`payment/src/main/resources/org/killbill/billing/payment/ddl.sql:84-100`（模块 `payment` 的 ddl.sql），14 列。迁移轨迹：`payment/src/main/resources/org/killbill/billing/payment/migration/V20250917094126__payments_payment_methods_index.sql:4`（建索引 `idx_payment_method_history_tenant_record`）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | `idx_payment_method_history_tenant_record`（复合） |
| `id` | `varchar(36)` | 非空 | — |
| `external_key` | `varchar(255)` | 非空 | — |
| `target_record_id` | `bigint /*! unsigned */` | 非空 | `payment_method_history_target_record_id` |
| `account_id` | `varchar(36)` | 非空 | — |
| `plugin_name` | `varchar(50)` | 非空 | — |
| `is_active` | `boolean` | 默认 `true` | — |
| `change_type` | `varchar(6)` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `updated_by` | `varchar(50)` | 非空 | — |
| `updated_date` | `datetime` | 非空 | — |
| `account_record_id` | `bigint /*! unsigned */` | 非空 | `payment_method_history_tenant_account_record_id`（复合） |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `payment_method_history_tenant_account_record_id`（复合） `idx_payment_method_history_tenant_record`（复合） |

索引明细：

- `payment_method_history_tenant_account_record_id`：列：`tenant_record_id`、`account_record_id`。
- `idx_payment_method_history_tenant_record`：列：`tenant_record_id`、`record_id`。

## invoice_payment_control_plugin_auto_pay_off

来源：`payment/src/main/resources/org/killbill/billing/payment/ddl.sql:214-228`（模块 `payment` 的 ddl.sql），12 列。迁移轨迹：`payment/src/main/resources/org/killbill/billing/payment/migration/V20190717122114__rename_table_invoice_payment_control_plugin_auto_pay_off.sql:1`（删索引 `_invoice_payment_control_plugin_auto_pay_off_account`）、`payment/src/main/resources/org/killbill/billing/payment/migration/V20190717122114__rename_table_invoice_payment_control_plugin_auto_pay_off.sql:2`（由表 `_invoice_payment_control_plugin_auto_pay_off` 改名而来）、`payment/src/main/resources/org/killbill/billing/payment/migration/V20190717122114__rename_table_invoice_payment_control_plugin_auto_pay_off.sql:3`（建索引 `invoice_payment_control_plugin_auto_pay_off_account`）、`payment/src/main/resources/org/killbill/billing/payment/migration/V20191001160927__remove_invoice_payment_control_plugin_auto_pay_off_payment_method_id.sql:1`（删列 `payment_method_id`）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `attempt_id` | `varchar(36)` | 非空 | — |
| `payment_external_key` | `varchar(255)` | 非空 | — |
| `transaction_external_key` | `varchar(255)` | 非空 | — |
| `account_id` | `varchar(36)` | 非空 | `invoice_payment_control_plugin_auto_pay_off_account` |
| `plugin_name` | `varchar(50)` | 非空 | — |
| `payment_id` | `varchar(36)` | — | — |
| `amount` | `numeric(15,9)` | — | — |
| `currency` | `varchar(3)` | — | — |
| `is_active` | `boolean` | 默认 `true` | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |

## 来源

- [1] [oss] killbill/killbill（Apache-2.0）commit `66ad031` 的 10 个模块 ddl.sql（`*/src/main/resources/org/killbill/billing/*/ddl.sql`，装载顺序见 profiles/killbill/src/main/java/org/killbill/billing/server/modules/KillBillEmbeddedDBProvider.java:33-48）。各表「来源」行给出建表语句所在文件与行号；表的备注按 V 版本号顺序列出此后 migration/（各模块 `src/main/resources/org/killbill/billing/*/migration/`，util 在 `util/src/main/resources/migration/`）对该表的每一条结构改动。
