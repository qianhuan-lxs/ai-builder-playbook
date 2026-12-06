# Kill Bill 表结构：发票

> 表由各模块的 ddl.sql 建库、flyway 风格迁移演进，ddl.sql 保持为当前完整结构；本文件逐列照录 ddl.sql 的建表定义，由 `scripts/extract/billing-killbill.mjs` 从源码提取，每条迁移改动回放核对后记进各表的备注，不做概括。 [1]

> 基线：killbill/killbill @ `66ad031`（Apache-2.0，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 10 张表。读法与取舍见 [invoice](../invoice.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **面向数据库**：DDL 是 MySQL 方言（`varchar`、`datetime`、`mediumblob` 等）；PostgreSQL 靠 `util/src/main/resources/org/killbill/billing/util/ddl-postgresql.sql` 建同名域（`datetime`、`mediumtext`、`longtext`、`mediumblob`、`blob`）后执行同一批语句，两库结构一致。
- **类型**：照 ddl.sql 原文照录。`bigint /*! unsigned */` 的 `/*! ... */` 在 MySQL 里是会执行的条件注释（无符号生效），在 PostgreSQL 里只是普通注释（有符号 `bigint`）。
- **`record_id serial`**：MySQL 里 serial 等价 `bigint unsigned NOT NULL AUTO_INCREMENT UNIQUE`；PostgreSQL 里是 `integer` 加序列默认值。全库每张表的内部主键都是它，对外键是 `id varchar(36)`（UUID）。
- **约束与默认值**：依次写「主键」「自增」「非空」「唯一」「默认 `原值`」；可空列不标注（与省略等价）。源码显式写的 `DEFAULT NULL` 照录为默认 `NULL`，语义上与不写等价。**全库不声明外键约束**，表间关联只靠列值对应（全景里的「关键关系」是逻辑关系）。
- **索引**：格子写索引名，标注（唯一）（复合）；复合索引与带 ASC/DESC 的列在表后「索引明细」展开。业务键 `id` 的唯一性来自各自的唯一索引；个别表（如 `audit_log`）没有 id 索引，照实照录。

## invoices

来源：`invoice/src/main/resources/org/killbill/billing/invoice/ddl.sql:124-140`（模块 `invoice` 的 ddl.sql），14 列。迁移轨迹：`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20163502123517__invoice_ha_459.sql:21`（加列 `parent_invoice`）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20163502123517__invoice_ha_459.sql:22`（修改列 `target_date` 定义）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20163502123517__invoice_ha_459.sql:24`（删索引 `invoices_account_target`）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20163502123517__invoice_ha_459.sql:25`（建索引 `invoices_account`）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20163917173937__invoice_status_459.sql:1`（加列 `status`）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20164030010821__invoice_default_status_459.sql:1`（修改列 `status` 定义）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20220429141600__invoice_group_id.sql:1`（加列 `grp_id`）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20220429141600__invoice_group_id.sql:7`（修改列 `grp_id` 定义）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20220429141600__invoice_group_id.sql:10`（建索引 `invoice_grp_id`）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20240116152343__invoice_index.sql:1`（建索引 `invoice_currency`）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20250103152343__invoice_index.sql:1`（建索引 `invoice_account_record_id_record_id`）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20250917094125__invoice_index.sql:1`（建索引 `idx_invoices_tenant_record`）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | `invoice_account_record_id_record_id`（复合） `idx_invoices_tenant_record`（复合） |
| `id` | `varchar(36)` | 非空；唯一 | `invoices_id`（唯一） |
| `account_id` | `varchar(36)` | 非空 | `invoices_account` |
| `invoice_date` | `date` | 非空 | — |
| `target_date` | `date` | — | — |
| `currency` | `varchar(3)` | 非空 | `invoice_currency` |
| `status` | `varchar(15)` | 非空；默认 `'COMMITTED'` | — |
| `migrated` | `boolean` | 非空 | — |
| `parent_invoice` | `boolean` | 非空；默认 `FALSE` | — |
| `grp_id` | `varchar(36)` | 非空 | `invoice_grp_id` |
| `created_by` | `varchar(50)` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `account_record_id` | `bigint /*! unsigned */` | 非空 | `invoices_tenant_account_record_id`（复合） `invoice_account_record_id_record_id`（复合） |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `invoices_tenant_account_record_id`（复合） `idx_invoices_tenant_record`（复合） |

索引明细：

- `invoices_account`：列：`account_id ASC`（ASC）。
- `invoices_tenant_account_record_id`：列：`tenant_record_id`、`account_record_id`。
- `invoice_grp_id`：列：`grp_id ASC`（ASC）。
- `invoice_currency`：列：`currency ASC`（ASC）。
- `invoice_account_record_id_record_id`：列：`account_record_id`、`record_id`。
- `idx_invoices_tenant_record`：列：`tenant_record_id`、`record_id`。

## invoice_history

来源：`invoice/src/main/resources/org/killbill/billing/invoice/ddl.sql:150-168`（模块 `invoice` 的 ddl.sql），16 列。迁移轨迹：`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20190222142211__invoice_history_tables.sql:59`（迁移里 DROP 后重建）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20190222142211__invoice_history_tables.sql:60`（建表（本文件即建表来源））、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20190222142211__invoice_history_tables.sql:78`（建索引 `invoice_history_target_record_id`）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20190222142211__invoice_history_tables.sql:79`（建索引 `invoice_history_tenant_record_id`）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20220429141600__invoice_group_id.sql:2`（加列 `grp_id`）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20220429141600__invoice_group_id.sql:8`（修改列 `grp_id` 定义）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20240116152343__invoice_index.sql:2`（建索引 `invoice_history_currency`）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20250103152343__invoice_index.sql:2`（建索引 `invoice_history_account_record_id_record_id`）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20250917094125__invoice_index.sql:2`（建索引 `idx_invoice_history_tenant_record`）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | `invoice_history_account_record_id_record_id`（复合） `idx_invoice_history_tenant_record`（复合） |
| `id` | `varchar(36)` | 非空 | — |
| `target_record_id` | `bigint /*! unsigned */` | 非空 | `invoice_history_target_record_id` |
| `account_id` | `varchar(36)` | 非空 | — |
| `invoice_date` | `date` | 非空 | — |
| `target_date` | `date` | — | — |
| `currency` | `varchar(3)` | 非空 | `invoice_history_currency` |
| `status` | `varchar(15)` | 非空；默认 `'COMMITTED'` | — |
| `migrated` | `boolean` | 非空 | — |
| `parent_invoice` | `boolean` | 非空；默认 `FALSE` | — |
| `grp_id` | `varchar(36)` | 非空 | — |
| `change_type` | `varchar(6)` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `account_record_id` | `bigint /*! unsigned */` | 非空 | `invoice_history_account_record_id_record_id`（复合） |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `invoice_history_tenant_record_id` `idx_invoice_history_tenant_record`（复合） |

索引明细：

- `invoice_history_currency`：列：`currency ASC`（ASC）。
- `invoice_history_account_record_id_record_id`：列：`account_record_id`、`record_id`。
- `idx_invoice_history_tenant_record`：列：`tenant_record_id`、`record_id`。

## invoice_items

来源：`invoice/src/main/resources/org/killbill/billing/invoice/ddl.sql:50-78`（模块 `invoice` 的 ddl.sql），26 列。迁移轨迹：`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20161103111120__plan_length_NA.sql:1`（修改列 `plan_name` 定义）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20161103111120__plan_length_NA.sql:2`（修改列 `phase_name` 定义）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20161103111120__plan_length_NA.sql:3`（修改列 `usage_name` 定义）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20163502123517__invoice_ha_459.sql:18`（加列 `child_account_id`）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20163502123517__invoice_ha_459.sql:19`（修改列 `start_date` 定义）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20180123114605__invoice_item_quantity_item_details.sql:1`（加列 `quantity`）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20180123114605__invoice_item_quantity_item_details.sql:2`（加列 `item_details`）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20180501155616__invoice_item_product_name.sql:1`（加列 `product_name`）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20190904150944__invoice_item_catalog_effective_date.sql:1`（加列 `catalog_effective_date`）。 invoice_items.quantity：迁移 invoice/src/main/resources/org/killbill/billing/invoice/migration/V20180123114605__invoice_item_quantity_item_details.sql:1 定义的类型是 `int`，当前 ddl.sql 是 `decimal(18,9)`（ddl.sql 有而迁移链没有对应改动；以 ddl.sql 为准照录）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `id` | `varchar(36)` | 非空；唯一 | `invoice_items_id`（唯一） |
| `type` | `varchar(24)` | 非空 | — |
| `invoice_id` | `varchar(36)` | 非空 | `invoice_items_invoice_id` |
| `account_id` | `varchar(36)` | 非空 | `invoice_items_account_id` |
| `child_account_id` | `varchar(36)` | — | — |
| `bundle_id` | `varchar(36)` | — | — |
| `subscription_id` | `varchar(36)` | — | `invoice_items_subscription_id` |
| `description` | `varchar(255)` | — | — |
| `product_name` | `varchar(255)` | — | — |
| `plan_name` | `varchar(255)` | — | — |
| `phase_name` | `varchar(255)` | — | — |
| `usage_name` | `varchar(255)` | — | — |
| `catalog_effective_date` | `datetime` | — | — |
| `start_date` | `date` | — | — |
| `end_date` | `date` | — | — |
| `amount` | `numeric(15,9)` | 非空 | — |
| `rate` | `numeric(15,9)` | — | — |
| `currency` | `varchar(3)` | 非空 | — |
| `linked_item_id` | `varchar(36)` | — | `invoice_items_linked_item_id` |
| `quantity` | `decimal(18,9)` | — | — |
| `item_details` | `text` | — | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `account_record_id` | `bigint /*! unsigned */` | 非空 | `invoice_items_tenant_account_record_id`（复合） |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `invoice_items_tenant_account_record_id`（复合） |

索引明细：

- `invoice_items_subscription_id`：列：`subscription_id ASC`（ASC）。
- `invoice_items_invoice_id`：列：`invoice_id ASC`（ASC）。
- `invoice_items_account_id`：列：`account_id ASC`（ASC）。
- `invoice_items_linked_item_id`：列：`linked_item_id ASC`（ASC）。
- `invoice_items_tenant_account_record_id`：列：`tenant_record_id`、`account_record_id`。

## invoice_item_history

来源：`invoice/src/main/resources/org/killbill/billing/invoice/ddl.sql:87-117`（模块 `invoice` 的 ddl.sql），28 列。迁移轨迹：`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20190222142211__invoice_history_tables.sql:24`（迁移里 DROP 后重建）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20190222142211__invoice_history_tables.sql:25`（建表（本文件即建表来源））、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20190222142211__invoice_history_tables.sql:55`（建索引 `invoice_item_history_target_record_id`）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20190222142211__invoice_history_tables.sql:56`（建索引 `invoice_item_history_tenant_record_id`）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20190904150944__invoice_item_catalog_effective_date.sql:2`（加列 `catalog_effective_date`）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `id` | `varchar(36)` | 非空 | — |
| `target_record_id` | `bigint /*! unsigned */` | 非空 | `invoice_item_history_target_record_id` |
| `type` | `varchar(24)` | 非空 | — |
| `invoice_id` | `varchar(36)` | 非空 | — |
| `account_id` | `varchar(36)` | 非空 | — |
| `child_account_id` | `varchar(36)` | — | — |
| `bundle_id` | `varchar(36)` | — | — |
| `subscription_id` | `varchar(36)` | — | — |
| `description` | `varchar(255)` | — | — |
| `product_name` | `varchar(255)` | — | — |
| `plan_name` | `varchar(255)` | — | — |
| `phase_name` | `varchar(255)` | — | — |
| `usage_name` | `varchar(255)` | — | — |
| `catalog_effective_date` | `datetime` | — | — |
| `start_date` | `date` | — | — |
| `end_date` | `date` | — | — |
| `amount` | `numeric(15,9)` | 非空 | — |
| `rate` | `numeric(15,9)` | — | — |
| `currency` | `varchar(3)` | 非空 | — |
| `linked_item_id` | `varchar(36)` | — | — |
| `quantity` | `decimal(18,9)` | — | — |
| `item_details` | `text` | — | — |
| `change_type` | `varchar(6)` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `account_record_id` | `bigint /*! unsigned */` | 非空 | — |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `invoice_item_history_tenant_record_id` |

## invoice_payments

来源：`invoice/src/main/resources/org/killbill/billing/invoice/ddl.sql:176-194`（模块 `invoice` 的 ddl.sql），16 列。迁移轨迹：`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20160908172551__multiple_refunds_254.sql:1`（删索引 `idx_invoice_payments`）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20161208173933__invoice_payment_idx.sql:1`（建索引 `invoice_payments_payment_id`）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20161208173933__invoice_payment_idx.sql:2`（建索引 `invoice_payments_payment_cookie_id`）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20221118152343__invoice_payments_status.sql:1`（加列 `status`）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20221118152343__invoice_payments_status.sql:3`（删列 `success`）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `id` | `varchar(36)` | 非空；唯一 | `invoice_payments_id`（唯一） |
| `type` | `varchar(24)` | 非空 | — |
| `invoice_id` | `varchar(36)` | 非空 | `invoice_payments_invoice_id` |
| `payment_id` | `varchar(36)` | — | `invoice_payments_payment_id` |
| `payment_date` | `datetime` | 非空 | — |
| `amount` | `numeric(15,9)` | 非空 | — |
| `currency` | `varchar(3)` | 非空 | — |
| `processed_currency` | `varchar(3)` | 非空 | — |
| `payment_cookie_id` | `varchar(255)` | 默认 `NULL` | `invoice_payments_payment_cookie_id` |
| `linked_invoice_payment_id` | `varchar(36)` | 默认 `NULL` | `invoice_payments_reversals` |
| `status` | `varchar(50)` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `account_record_id` | `bigint /*! unsigned */` | 非空 | `invoice_payments_tenant_account_record_id`（复合） |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `invoice_payments_tenant_account_record_id`（复合） |

索引明细：

- `invoice_payments_tenant_account_record_id`：列：`tenant_record_id`、`account_record_id`。

## invoice_payment_history

来源：`invoice/src/main/resources/org/killbill/billing/invoice/ddl.sql:203-223`（模块 `invoice` 的 ddl.sql），18 列。迁移轨迹：`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20190222142211__invoice_history_tables.sql:81`（迁移里 DROP 后重建）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20190222142211__invoice_history_tables.sql:82`（建表（本文件即建表来源））、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20190222142211__invoice_history_tables.sql:103`（建索引 `invoice_payment_history_target_record_id`）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20190222142211__invoice_history_tables.sql:104`（建索引 `invoice_payment_history_tenant_record_id`）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20221118152343__invoice_payments_status.sql:6`（加列 `status`）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20221118152343__invoice_payments_status.sql:8`（删列 `success`）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `id` | `varchar(36)` | 非空 | — |
| `target_record_id` | `bigint /*! unsigned */` | 非空 | `invoice_payment_history_target_record_id` |
| `type` | `varchar(24)` | 非空 | — |
| `invoice_id` | `varchar(36)` | 非空 | — |
| `payment_id` | `varchar(36)` | — | — |
| `payment_date` | `datetime` | 非空 | — |
| `amount` | `numeric(15,9)` | 非空 | — |
| `currency` | `varchar(3)` | 非空 | — |
| `processed_currency` | `varchar(3)` | 非空 | — |
| `payment_cookie_id` | `varchar(255)` | 默认 `NULL` | — |
| `linked_invoice_payment_id` | `varchar(36)` | 默认 `NULL` | — |
| `status` | `varchar(50)` | 非空 | — |
| `change_type` | `varchar(6)` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `account_record_id` | `bigint /*! unsigned */` | 非空 | — |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `invoice_payment_history_tenant_record_id` |

## invoice_parent_children

来源：`invoice/src/main/resources/org/killbill/billing/invoice/ddl.sql:229-240`（模块 `invoice` 的 ddl.sql），9 列。迁移轨迹：`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20163502123517__invoice_ha_459.sql:1`（建表（本文件即建表来源））、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20163502123517__invoice_ha_459.sql:13`（建索引 `invoice_parent_children_id`）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20163502123517__invoice_ha_459.sql:14`（建索引 `invoice_parent_children_invoice_id`）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20163502123517__invoice_ha_459.sql:15`（建索引 `invoice_parent_children_tenant_account_record_id`）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20170222063630__invoice_parent_children_child_invoice_id_idx.sql:1`（建索引 `invoice_parent_children_child_invoice_id`）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `id` | `varchar(36)` | 非空；唯一 | `invoice_parent_children_id`（唯一） |
| `parent_invoice_id` | `varchar(36)` | 非空 | `invoice_parent_children_invoice_id` |
| `child_invoice_id` | `varchar(36)` | 非空 | `invoice_parent_children_child_invoice_id` |
| `child_account_id` | `varchar(36)` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `account_record_id` | `bigint /*! unsigned */` | 非空 | `invoice_parent_children_tenant_account_record_id`（复合） |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `invoice_parent_children_tenant_account_record_id`（复合） |

索引明细：

- `invoice_parent_children_tenant_account_record_id`：列：`tenant_record_id`、`account_record_id`。

## invoice_tracking_ids

来源：`invoice/src/main/resources/org/killbill/billing/invoice/ddl.sql:4-20`（模块 `invoice` 的 ddl.sql），14 列。迁移轨迹：`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20181129164135__tracking_ids.sql:1`（迁移里 DROP 后重建）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20181129164135__tracking_ids.sql:2`（建表（本文件即建表来源））、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20181129164135__tracking_ids.sql:16`（建索引 `invoice_tracking_tenant_account_date_idx`）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20190121141325__tracking_ids_is_active.sql:1`（加列 `is_active`）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20190121141325__tracking_ids_is_active.sql:2`（加列 `updated_by`）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20190121141325__tracking_ids_is_active.sql:3`（加列 `updated_date`）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20190121141325__tracking_ids_is_active.sql:4`（建索引 `invoice_tracking_invoice_id_idx`）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20190816155743__invoice_tracking_id_index.sql:1`（建索引 `invoice_tracking_id_idx`）。 invoice_tracking_ids.updated_date：迁移 invoice/src/main/resources/org/killbill/billing/invoice/migration/V20190121141325__tracking_ids_is_active.sql:3 写的默认值是 `1970-01-01 00:00:00`，当前 ddl.sql 是 `（无）`（以 ddl.sql 为准照录）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `id` | `varchar(36)` | 非空 | `invoice_tracking_id_idx` |
| `tracking_id` | `varchar(128)` | 非空 | — |
| `invoice_id` | `varchar(36)` | 非空 | `invoice_tracking_invoice_id_idx` |
| `subscription_id` | `varchar(36)` | — | — |
| `unit_type` | `varchar(255)` | 非空 | — |
| `record_date` | `date` | 非空 | `invoice_tracking_tenant_account_date_idx`（复合） |
| `is_active` | `boolean` | 默认 `true` | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `updated_by` | `varchar(50)` | 非空 | — |
| `updated_date` | `datetime` | 非空 | — |
| `account_record_id` | `bigint /*! unsigned */` | 非空 | `invoice_tracking_tenant_account_date_idx`（复合） |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `invoice_tracking_tenant_account_date_idx`（复合） |

索引明细：

- `invoice_tracking_tenant_account_date_idx`：列：`tenant_record_id`、`account_record_id`、`record_date`。

## invoice_tracking_id_history

来源：`invoice/src/main/resources/org/killbill/billing/invoice/ddl.sql:27-45`（模块 `invoice` 的 ddl.sql），16 列。迁移轨迹：`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20190222142211__invoice_history_tables.sql:1`（迁移里 DROP 后重建）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20190222142211__invoice_history_tables.sql:2`（建表（本文件即建表来源））、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20190222142211__invoice_history_tables.sql:21`（建索引 `invoice_tracking_id_history_target_record_id`）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20190222142211__invoice_history_tables.sql:22`（建索引 `invoice_tracking_id_history_tenant_record_id`）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `id` | `varchar(36)` | 非空 | — |
| `target_record_id` | `bigint /*! unsigned */` | 非空 | `invoice_tracking_id_history_target_record_id` |
| `tracking_id` | `varchar(128)` | 非空 | — |
| `invoice_id` | `varchar(36)` | 非空 | — |
| `subscription_id` | `varchar(36)` | — | — |
| `unit_type` | `varchar(255)` | 非空 | — |
| `record_date` | `date` | 非空 | — |
| `is_active` | `boolean` | 默认 `true` | — |
| `change_type` | `varchar(6)` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `updated_by` | `varchar(50)` | 非空 | — |
| `updated_date` | `datetime` | 非空 | — |
| `account_record_id` | `bigint /*! unsigned */` | 非空 | — |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `invoice_tracking_id_history_tenant_record_id` |

## invoice_billing_events

来源：`invoice/src/main/resources/org/killbill/billing/invoice/ddl.sql:247-257`（模块 `invoice` 的 ddl.sql），8 列。迁移轨迹：`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20190924111732__invoice_billing_events.sql:1`（建表（本文件即建表来源））、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20190924111732__invoice_billing_events.sql:12`（建索引 `invoice_billing_events_invoice_id`）、`invoice/src/main/resources/org/killbill/billing/invoice/migration/V20211119130300__invoice_billing_events_index.sql:1`（建索引 `invoice_billing_events_tenant_account_record_id`）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `id` | `varchar(36)` | 非空 | — |
| `invoice_id` | `varchar(36)` | 非空；唯一 | `invoice_billing_events_invoice_id`（唯一） |
| `billing_events` | `blob` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `account_record_id` | `bigint /*! unsigned */` | 非空 | `invoice_billing_events_tenant_account_record_id`（复合） |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `invoice_billing_events_tenant_account_record_id`（复合） |

索引明细：

- `invoice_billing_events_tenant_account_record_id`：列：`tenant_record_id`、`account_record_id`。

## 来源

- [1] [oss] killbill/killbill（Apache-2.0）commit `66ad031` 的 10 个模块 ddl.sql（`*/src/main/resources/org/killbill/billing/*/ddl.sql`，装载顺序见 profiles/killbill/src/main/java/org/killbill/billing/server/modules/KillBillEmbeddedDBProvider.java:33-48）。各表「来源」行给出建表语句所在文件与行号；表的备注按 V 版本号顺序列出此后 migration/（各模块 `src/main/resources/org/killbill/billing/*/migration/`，util 在 `util/src/main/resources/migration/`）对该表的每一条结构改动。
