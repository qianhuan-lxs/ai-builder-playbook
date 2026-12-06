# Kill Bill 表结构：账户与租户

> 表由各模块的 ddl.sql 建库、flyway 风格迁移演进，ddl.sql 保持为当前完整结构；本文件逐列照录 ddl.sql 的建表定义，由 `scripts/extract/billing-killbill.mjs` 从源码提取，每条迁移改动回放核对后记进各表的备注，不做概括。 [1]

> 基线：killbill/killbill @ `66ad031`（Apache-2.0，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 6 张表。读法与取舍见 [account-tenant](../account-tenant.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **面向数据库**：DDL 是 MySQL 方言（`varchar`、`datetime`、`mediumblob` 等）；PostgreSQL 靠 `util/src/main/resources/org/killbill/billing/util/ddl-postgresql.sql` 建同名域（`datetime`、`mediumtext`、`longtext`、`mediumblob`、`blob`）后执行同一批语句，两库结构一致。
- **类型**：照 ddl.sql 原文照录。`bigint /*! unsigned */` 的 `/*! ... */` 在 MySQL 里是会执行的条件注释（无符号生效），在 PostgreSQL 里只是普通注释（有符号 `bigint`）。
- **`record_id serial`**：MySQL 里 serial 等价 `bigint unsigned NOT NULL AUTO_INCREMENT UNIQUE`；PostgreSQL 里是 `integer` 加序列默认值。全库每张表的内部主键都是它，对外键是 `id varchar(36)`（UUID）。
- **约束与默认值**：依次写「主键」「自增」「非空」「唯一」「默认 `原值`」；可空列不标注（与省略等价）。源码显式写的 `DEFAULT NULL` 照录为默认 `NULL`，语义上与不写等价。**全库不声明外键约束**，表间关联只靠列值对应（全景里的「关键关系」是逻辑关系）。
- **索引**：格子写索引名，标注（唯一）（复合）；复合索引与带 ASC/DESC 的列在表后「索引明细」展开。业务键 `id` 的唯一性来自各自的唯一索引；个别表（如 `audit_log`）没有 id 索引，照实照录。

## accounts

来源：`account/src/main/resources/org/killbill/billing/account/ddl.sql:4-35`（模块 `account` 的 ddl.sql），29 列。迁移轨迹：`account/src/main/resources/org/killbill/billing/account/migration/V20160822115745__account_notes.sql:1`（加列 `notes`）、`account/src/main/resources/org/killbill/billing/account/migration/V20161004171445__account_external_keys.sql:1`（修改列 `external_key` 定义）、`account/src/main/resources/org/killbill/billing/account/migration/V20161208173107__parent_id_idx.sql:1`（建索引 `accounts_parents`）、`account/src/main/resources/org/killbill/billing/account/migration/V20163917173936__parent_account_456.sql:1`（加列 `parent_account_id`）、`account/src/main/resources/org/killbill/billing/account/migration/V20163917173936__parent_account_456.sql:2`（加列 `is_payment_delegated_to_parent`）、`account/src/main/resources/org/killbill/billing/account/migration/V20170123221645__add_lucky_search_indexes.sql:1`（建索引 `accounts_email_tenant_record_id`）、`account/src/main/resources/org/killbill/billing/account/migration/V20170123221645__add_lucky_search_indexes.sql:2`（建索引 `accounts_company_name_tenant_record_id`）、`account/src/main/resources/org/killbill/billing/account/migration/V20170123221645__add_lucky_search_indexes.sql:3`（建索引 `accounts_name_tenant_record_id`）、`account/src/main/resources/org/killbill/billing/account/migration/V20170915165117__external_key_not_null.sql:1`（修改列 `external_key` 定义）、`account/src/main/resources/org/killbill/billing/account/migration/V20171108184350__reference_time.sql:1`（加列 `reference_time`）、`account/src/main/resources/org/killbill/billing/account/migration/V20180625172110__account_is_notified_for_invoices.sql:1`（删列 `is_notified_for_invoices`）、`account/src/main/resources/org/killbill/billing/account/migration/V20250917094123__accounts_index.sql:1`（建索引 `idx_accounts_tenant_record`）。 accounts.reference_time：迁移 account/src/main/resources/org/killbill/billing/account/migration/V20171108184350__reference_time.sql:1 写的默认值是 `1970-01-01 00:00:00`，当前 ddl.sql 是 `（无）`（以 ddl.sql 为准照录）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | `idx_accounts_tenant_record`（复合） |
| `id` | `varchar(36)` | 非空；唯一 | `accounts_id`（唯一） |
| `external_key` | `varchar(255)` | 非空 | `accounts_external_key`（唯一，复合） |
| `email` | `varchar(128)` | 默认 `NULL` | `accounts_email_tenant_record_id`（复合） |
| `name` | `varchar(100)` | 默认 `NULL` | `accounts_name_tenant_record_id`（复合） |
| `first_name_length` | `int` | 默认 `NULL` | — |
| `currency` | `varchar(3)` | 默认 `NULL` | — |
| `billing_cycle_day_local` | `int` | 默认 `NULL` | — |
| `parent_account_id` | `varchar(36)` | 默认 `NULL` | `accounts_parents` |
| `is_payment_delegated_to_parent` | `boolean` | 默认 `FALSE` | — |
| `payment_method_id` | `varchar(36)` | 默认 `NULL` | — |
| `reference_time` | `datetime` | 非空 | — |
| `time_zone` | `varchar(50)` | 非空 | — |
| `locale` | `varchar(5)` | 默认 `NULL` | — |
| `address1` | `varchar(100)` | 默认 `NULL` | — |
| `address2` | `varchar(100)` | 默认 `NULL` | — |
| `company_name` | `varchar(50)` | 默认 `NULL` | `accounts_company_name_tenant_record_id`（复合） |
| `city` | `varchar(50)` | 默认 `NULL` | — |
| `state_or_province` | `varchar(50)` | 默认 `NULL` | — |
| `country` | `varchar(50)` | 默认 `NULL` | — |
| `postal_code` | `varchar(16)` | 默认 `NULL` | — |
| `phone` | `varchar(25)` | 默认 `NULL` | — |
| `notes` | `varchar(4096)` | 默认 `NULL` | — |
| `migrated` | `boolean` | 默认 `false` | — |
| `created_date` | `datetime` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `updated_date` | `datetime` | 默认 `NULL` | — |
| `updated_by` | `varchar(50)` | 默认 `NULL` | — |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `accounts_external_key`（唯一，复合） `accounts_tenant_record_id` `accounts_email_tenant_record_id`（复合） `accounts_company_name_tenant_record_id`（复合） `accounts_name_tenant_record_id`（复合） `idx_accounts_tenant_record`（复合） |

索引明细：

- `accounts_external_key`：唯一；列：`external_key`、`tenant_record_id`。
- `accounts_email_tenant_record_id`：列：`email`、`tenant_record_id`。
- `accounts_company_name_tenant_record_id`：列：`company_name`、`tenant_record_id`。
- `accounts_name_tenant_record_id`：列：`name`、`tenant_record_id`。
- `idx_accounts_tenant_record`：列：`tenant_record_id`、`record_id`。

## account_history

来源：`account/src/main/resources/org/killbill/billing/account/ddl.sql:46-79`（模块 `account` 的 ddl.sql），31 列。迁移轨迹：`account/src/main/resources/org/killbill/billing/account/migration/V20160822115745__account_notes.sql:2`（加列 `notes`）、`account/src/main/resources/org/killbill/billing/account/migration/V20161004171445__account_external_keys.sql:2`（修改列 `external_key` 定义）、`account/src/main/resources/org/killbill/billing/account/migration/V20163917173936__parent_account_456.sql:4`（加列 `parent_account_id`）、`account/src/main/resources/org/killbill/billing/account/migration/V20163917173936__parent_account_456.sql:5`（加列 `is_payment_delegated_to_parent`）、`account/src/main/resources/org/killbill/billing/account/migration/V20170915165117__external_key_not_null.sql:2`（修改列 `external_key` 定义）、`account/src/main/resources/org/killbill/billing/account/migration/V20171108184350__reference_time.sql:2`（加列 `reference_time`）、`account/src/main/resources/org/killbill/billing/account/migration/V20180625172110__account_is_notified_for_invoices.sql:2`（删列 `is_notified_for_invoices`）、`account/src/main/resources/org/killbill/billing/account/migration/V20250917094123__accounts_index.sql:2`（建索引 `idx_account_history_tenant_record`）。 account_history.reference_time：迁移 account/src/main/resources/org/killbill/billing/account/migration/V20171108184350__reference_time.sql:2 写的默认值是 `1970-01-01 00:00:00`，当前 ddl.sql 是 `（无）`（以 ddl.sql 为准照录）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | `idx_account_history_tenant_record`（复合） |
| `id` | `varchar(36)` | 非空 | — |
| `target_record_id` | `bigint /*! unsigned */` | 非空 | `account_history_target_record_id` |
| `external_key` | `varchar(255)` | 非空 | — |
| `email` | `varchar(128)` | 默认 `NULL` | — |
| `name` | `varchar(100)` | 默认 `NULL` | — |
| `first_name_length` | `int` | 默认 `NULL` | — |
| `currency` | `varchar(3)` | 默认 `NULL` | — |
| `billing_cycle_day_local` | `int` | 默认 `NULL` | — |
| `parent_account_id` | `varchar(36)` | 默认 `NULL` | — |
| `is_payment_delegated_to_parent` | `boolean` | 默认 `false` | — |
| `payment_method_id` | `varchar(36)` | 默认 `NULL` | — |
| `reference_time` | `datetime` | 非空 | — |
| `time_zone` | `varchar(50)` | 非空 | — |
| `locale` | `varchar(5)` | 默认 `NULL` | — |
| `address1` | `varchar(100)` | 默认 `NULL` | — |
| `address2` | `varchar(100)` | 默认 `NULL` | — |
| `company_name` | `varchar(50)` | 默认 `NULL` | — |
| `city` | `varchar(50)` | 默认 `NULL` | — |
| `state_or_province` | `varchar(50)` | 默认 `NULL` | — |
| `country` | `varchar(50)` | 默认 `NULL` | — |
| `postal_code` | `varchar(16)` | 默认 `NULL` | — |
| `phone` | `varchar(25)` | 默认 `NULL` | — |
| `notes` | `varchar(4096)` | 默认 `NULL` | — |
| `migrated` | `boolean` | 默认 `false` | — |
| `change_type` | `varchar(6)` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `updated_by` | `varchar(50)` | 非空 | — |
| `updated_date` | `datetime` | 非空 | — |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `account_history_tenant_record_id` `idx_account_history_tenant_record`（复合） |

索引明细：

- `idx_account_history_tenant_record`：列：`tenant_record_id`、`record_id`。

## account_emails

来源：`account/src/main/resources/org/killbill/billing/account/ddl.sql:85-98`（模块 `account` 的 ddl.sql），11 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `id` | `varchar(36)` | 非空；唯一 | `account_email_id`（唯一） |
| `account_id` | `varchar(36)` | 非空 | `account_email_account_id_email`（复合） |
| `email` | `varchar(128)` | 非空 | `account_email_account_id_email`（复合） |
| `is_active` | `boolean` | 默认 `true` | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `updated_by` | `varchar(50)` | 非空 | — |
| `updated_date` | `datetime` | 非空 | — |
| `account_record_id` | `bigint /*! unsigned */` | 非空 | `account_emails_tenant_account_record_id`（复合） |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `account_emails_tenant_account_record_id`（复合） |

索引明细：

- `account_email_account_id_email`：列：`account_id`、`email`。
- `account_emails_tenant_account_record_id`：列：`tenant_record_id`、`account_record_id`。

## account_email_history

来源：`account/src/main/resources/org/killbill/billing/account/ddl.sql:104-119`（模块 `account` 的 ddl.sql），13 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `id` | `varchar(36)` | 非空 | — |
| `target_record_id` | `bigint /*! unsigned */` | 非空 | `account_email_target_record_id` |
| `account_id` | `varchar(36)` | 非空 | — |
| `email` | `varchar(128)` | 非空 | — |
| `is_active` | `boolean` | 默认 `true` | — |
| `change_type` | `varchar(6)` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `updated_by` | `varchar(50)` | 非空 | — |
| `updated_date` | `datetime` | 非空 | — |
| `account_record_id` | `bigint /*! unsigned */` | 非空 | `account_email_history_tenant_account_record_id`（复合） |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `account_email_history_tenant_account_record_id`（复合） |

索引明细：

- `account_email_history_tenant_account_record_id`：列：`tenant_record_id`、`account_record_id`。

## tenants

来源：`tenant/src/main/resources/org/killbill/billing/tenant/ddl.sql:4-16`（模块 `tenant` 的 ddl.sql），10 列。迁移轨迹：`tenant/src/main/resources/org/killbill/billing/tenant/migration/V20161005110145__tenant_external_key.sql:1`（修改列 `external_key` 定义）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `id` | `varchar(36)` | 非空；唯一 | `tenants_id`（唯一） |
| `external_key` | `varchar(255)` | — | — |
| `api_key` | `varchar(128)` | 唯一 | `tenants_api_key`（唯一） |
| `api_secret` | `varchar(128)` | — | — |
| `api_salt` | `varchar(128)` | — | — |
| `created_date` | `datetime` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `updated_date` | `datetime` | 默认 `NULL` | — |
| `updated_by` | `varchar(50)` | 默认 `NULL` | — |

## tenant_kvs

来源：`tenant/src/main/resources/org/killbill/billing/tenant/ddl.sql:22-34`（模块 `tenant` 的 ddl.sql），10 列。迁移轨迹：`tenant/src/main/resources/org/killbill/billing/tenant/migration/V20181205101746__tenant_tenant_kvs_trid_key_idx.sql:1`（建索引 `tenant_kvs_trid_key`）、`tenant/src/main/resources/org/killbill/billing/tenant/migration/V20181205101746__tenant_tenant_kvs_trid_key_idx.sql:2`（删索引 `tenant_kvs_key`）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `id` | `varchar(36)` | 非空 | — |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `tenant_kvs_trid_key`（复合） |
| `tenant_key` | `varchar(255)` | 非空 | `tenant_kvs_trid_key`（复合） |
| `tenant_value` | `mediumtext` | 非空 | — |
| `is_active` | `boolean` | 默认 `true` | — |
| `created_date` | `datetime` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `updated_date` | `datetime` | 默认 `NULL` | — |
| `updated_by` | `varchar(50)` | 默认 `NULL` | — |

索引明细：

- `tenant_kvs_trid_key`：列：`tenant_record_id`、`tenant_key`。

## 来源

- [1] [oss] killbill/killbill（Apache-2.0）commit `66ad031` 的 10 个模块 ddl.sql（`*/src/main/resources/org/killbill/billing/*/ddl.sql`，装载顺序见 profiles/killbill/src/main/java/org/killbill/billing/server/modules/KillBillEmbeddedDBProvider.java:33-48）。各表「来源」行给出建表语句所在文件与行号；表的备注按 V 版本号顺序列出此后 migration/（各模块 `src/main/resources/org/killbill/billing/*/migration/`，util 在 `util/src/main/resources/migration/`）对该表的每一条结构改动。
