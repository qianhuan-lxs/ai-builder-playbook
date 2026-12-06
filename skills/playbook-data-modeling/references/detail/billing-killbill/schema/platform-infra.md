# Kill Bill 表结构：平台设施

> 表由各模块的 ddl.sql 建库、flyway 风格迁移演进，ddl.sql 保持为当前完整结构；本文件逐列照录 ddl.sql 的建表定义，由 `scripts/extract/billing-killbill.mjs` 从源码提取，每条迁移改动回放核对后记进各表的备注，不做概括。 [1]

> 基线：killbill/killbill @ `66ad031`（Apache-2.0，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 16 张表。读法与取舍见 [platform-infra](../platform-infra.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **面向数据库**：DDL 是 MySQL 方言（`varchar`、`datetime`、`mediumblob` 等）；PostgreSQL 靠 `util/src/main/resources/org/killbill/billing/util/ddl-postgresql.sql` 建同名域（`datetime`、`mediumtext`、`longtext`、`mediumblob`、`blob`）后执行同一批语句，两库结构一致。
- **类型**：照 ddl.sql 原文照录。`bigint /*! unsigned */` 的 `/*! ... */` 在 MySQL 里是会执行的条件注释（无符号生效），在 PostgreSQL 里只是普通注释（有符号 `bigint`）。
- **`record_id serial`**：MySQL 里 serial 等价 `bigint unsigned NOT NULL AUTO_INCREMENT UNIQUE`；PostgreSQL 里是 `integer` 加序列默认值。全库每张表的内部主键都是它，对外键是 `id varchar(36)`（UUID）。
- **约束与默认值**：依次写「主键」「自增」「非空」「唯一」「默认 `原值`」；可空列不标注（与省略等价）。源码显式写的 `DEFAULT NULL` 照录为默认 `NULL`，语义上与不写等价。**全库不声明外键约束**，表间关联只靠列值对应（全景里的「关键关系」是逻辑关系）。
- **索引**：格子写索引名，标注（唯一）（复合）；复合索引与带 ASC/DESC 的列在表后「索引明细」展开。业务键 `id` 的唯一性来自各自的唯一索引；个别表（如 `audit_log`）没有 id 索引，照实照录。

## custom_fields

来源：`util/src/main/resources/org/killbill/billing/util/ddl.sql:4-19`（模块 `util` 的 ddl.sql），13 列。迁移轨迹：`util/src/main/resources/migration/V20250917094127__tags_custom_fields_index.sql:1`（建索引 `idx_custom_fields_tenant_record`）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | `idx_custom_fields_tenant_record`（复合） |
| `id` | `varchar(36)` | 非空；唯一 | `custom_fields_id`（唯一） |
| `object_id` | `varchar(36)` | 非空 | `custom_fields_object_id_object_type`（复合） |
| `object_type` | `varchar(30)` | 非空 | `custom_fields_object_id_object_type`（复合） |
| `is_active` | `boolean` | 默认 `true` | — |
| `field_name` | `varchar(64)` | 非空 | `custom_fields_name_value`（复合） |
| `field_value` | `varchar(255)` | — | `custom_fields_name_value`（复合） |
| `created_by` | `varchar(50)` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `updated_by` | `varchar(50)` | 默认 `NULL` | — |
| `updated_date` | `datetime` | 默认 `NULL` | — |
| `account_record_id` | `bigint /*! unsigned */` | 非空 | `custom_fields_tenant_account_record_id`（复合） |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `custom_fields_tenant_account_record_id`（复合） `idx_custom_fields_tenant_record`（复合） |

索引明细：

- `custom_fields_object_id_object_type`：列：`object_id`、`object_type`。
- `custom_fields_tenant_account_record_id`：列：`tenant_record_id`、`account_record_id`。
- `custom_fields_name_value`：列：`field_name`、`field_value`。
- `idx_custom_fields_tenant_record`：列：`tenant_record_id`、`record_id`。

## custom_field_history

来源：`util/src/main/resources/org/killbill/billing/util/ddl.sql:28-45`（模块 `util` 的 ddl.sql），15 列。迁移轨迹：`util/src/main/resources/migration/V20250917094127__tags_custom_fields_index.sql:2`（建索引 `idx_custom_field_history_tenant_record`）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | `idx_custom_field_history_tenant_record`（复合） |
| `id` | `varchar(36)` | 非空 | — |
| `target_record_id` | `bigint /*! unsigned */` | 非空 | `custom_field_history_target_record_id` |
| `object_id` | `varchar(36)` | 非空 | `custom_field_history_object_id_object_type`（复合） |
| `object_type` | `varchar(30)` | 非空 | `custom_field_history_object_id_object_type`（复合） |
| `is_active` | `boolean` | 默认 `true` | — |
| `field_name` | `varchar(64)` | — | — |
| `field_value` | `varchar(255)` | — | — |
| `change_type` | `varchar(6)` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `updated_by` | `varchar(50)` | 非空 | — |
| `updated_date` | `datetime` | 非空 | — |
| `account_record_id` | `bigint /*! unsigned */` | 非空 | `custom_field_history_tenant_account_record_id`（复合） |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `custom_field_history_tenant_account_record_id`（复合） `idx_custom_field_history_tenant_record`（复合） |

索引明细：

- `custom_field_history_object_id_object_type`：列：`object_id`、`object_type`。
- `custom_field_history_tenant_account_record_id`：列：`tenant_record_id`、`account_record_id`。
- `idx_custom_field_history_tenant_record`：列：`tenant_record_id`、`record_id`。

## tags

来源：`util/src/main/resources/org/killbill/billing/util/ddl.sql:96-110`（模块 `util` 的 ddl.sql），12 列。迁移轨迹：`util/src/main/resources/migration/V20250917094127__tags_custom_fields_index.sql:3`（建索引 `idx_tags_tenant_record`）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | `idx_tags_tenant_record`（复合） |
| `id` | `varchar(36)` | 非空；唯一 | `tags_id`（唯一） |
| `tag_definition_id` | `varchar(36)` | 非空 | — |
| `object_id` | `varchar(36)` | 非空 | `tags_by_object` |
| `object_type` | `varchar(30)` | 非空 | — |
| `is_active` | `boolean` | 默认 `true` | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `updated_by` | `varchar(50)` | 非空 | — |
| `updated_date` | `datetime` | 非空 | — |
| `account_record_id` | `bigint /*! unsigned */` | 非空 | `tags_tenant_account_record_id`（复合） |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `tags_tenant_account_record_id`（复合） `idx_tags_tenant_record`（复合） |

索引明细：

- `tags_tenant_account_record_id`：列：`tenant_record_id`、`account_record_id`。
- `idx_tags_tenant_record`：列：`tenant_record_id`、`record_id`。

## tag_history

来源：`util/src/main/resources/org/killbill/billing/util/ddl.sql:117-133`（模块 `util` 的 ddl.sql），14 列。迁移轨迹：`util/src/main/resources/migration/V20250917094127__tags_custom_fields_index.sql:4`（建索引 `idx_tag_history_tenant_record`）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | `idx_tag_history_tenant_record`（复合） |
| `id` | `varchar(36)` | 非空 | — |
| `target_record_id` | `bigint /*! unsigned */` | 非空 | `tag_history_target_record_id` |
| `object_id` | `varchar(36)` | 非空 | `tag_history_by_object` |
| `object_type` | `varchar(30)` | 非空 | — |
| `tag_definition_id` | `varchar(36)` | 非空 | — |
| `is_active` | `boolean` | 默认 `true` | — |
| `change_type` | `varchar(6)` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `updated_by` | `varchar(50)` | 非空 | — |
| `updated_date` | `datetime` | 非空 | — |
| `account_record_id` | `bigint /*! unsigned */` | 非空 | `tag_history_tenant_account_record_id`（复合） |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `tag_history_tenant_account_record_id`（复合） `idx_tag_history_tenant_record`（复合） |

索引明细：

- `tag_history_tenant_account_record_id`：列：`tenant_record_id`、`account_record_id`。
- `idx_tag_history_tenant_record`：列：`tenant_record_id`、`record_id`。

## tag_definitions

来源：`util/src/main/resources/org/killbill/billing/util/ddl.sql:52-65`（模块 `util` 的 ddl.sql），11 列。迁移轨迹：`util/src/main/resources/migration/V20250917094127__tags_custom_fields_index.sql:5`（建索引 `idx_tag_definitions_tenant_record`）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | `idx_tag_definitions_tenant_record`（复合） |
| `id` | `varchar(36)` | 非空；唯一 | `tag_definitions_id`（唯一） |
| `name` | `varchar(20)` | 非空 | — |
| `applicable_object_types` | `varchar(500)` | — | — |
| `description` | `varchar(200)` | 非空 | — |
| `is_active` | `boolean` | 默认 `true` | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `updated_by` | `varchar(50)` | 非空 | — |
| `updated_date` | `datetime` | 非空 | — |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `tag_definitions_tenant_record_id` `idx_tag_definitions_tenant_record`（复合） |

索引明细：

- `idx_tag_definitions_tenant_record`：列：`tenant_record_id`、`record_id`。

## tag_definition_history

来源：`util/src/main/resources/org/killbill/billing/util/ddl.sql:71-88`（模块 `util` 的 ddl.sql），14 列。迁移轨迹：`util/src/main/resources/migration/V20250917094127__tags_custom_fields_index.sql:6`（建索引 `idx_tag_definition_history_tenant_record`）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | `idx_tag_definition_history_tenant_record`（复合） |
| `id` | `varchar(36)` | 非空 | `tag_definition_history_id` |
| `target_record_id` | `bigint /*! unsigned */` | 非空 | `tag_definition_history_target_record_id` |
| `name` | `varchar(30)` | 非空 | `tag_definition_history_name` |
| `applicable_object_types` | `varchar(500)` | — | — |
| `description` | `varchar(200)` | — | — |
| `is_active` | `boolean` | 默认 `true` | — |
| `change_type` | `varchar(6)` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `updated_by` | `varchar(50)` | 非空 | — |
| `updated_date` | `datetime` | 非空 | — |
| `account_record_id` | `bigint /*! unsigned */` | 默认 `null` | — |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `tag_definition_history_tenant_record_id` `idx_tag_definition_history_tenant_record`（复合） |

索引明细：

- `idx_tag_definition_history_tenant_record`：列：`tenant_record_id`、`record_id`。

## audit_log

来源：`util/src/main/resources/org/killbill/billing/util/ddl.sql:140-155`（模块 `util` 的 ddl.sql），12 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `id` | `varchar(36)` | 非空 | — |
| `target_record_id` | `bigint /*! unsigned */` | 非空 | `audit_log_fetch_target_record_id`（复合） `audit_log_via_history`（复合） |
| `table_name` | `varchar(50)` | 非空 | `audit_log_fetch_target_record_id`（复合） `audit_log_via_history`（复合） |
| `change_type` | `varchar(6)` | 非空 | — |
| `created_date` | `datetime` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | `audit_log_user_name` |
| `reason_code` | `varchar(255)` | 默认 `NULL` | — |
| `comments` | `varchar(255)` | 默认 `NULL` | — |
| `user_token` | `varchar(36)` | — | — |
| `account_record_id` | `bigint /*! unsigned */` | 默认 `null` | `audit_log_tenant_account_record_id`（复合） |
| `tenant_record_id` | `bigint /*! unsigned */` | 非空；默认 `0` | `audit_log_tenant_account_record_id`（复合） `audit_log_via_history`（复合） |

索引明细：

- `audit_log_fetch_target_record_id`：列：`table_name`、`target_record_id`。
- `audit_log_tenant_account_record_id`：列：`tenant_record_id`、`account_record_id`。
- `audit_log_via_history`：列：`target_record_id`、`table_name`、`tenant_record_id`。

## notifications

来源：`util/src/main/resources/org/killbill/billing/util/ddl.sql:164-181`（模块 `util` 的 ddl.sql），15 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `class_name` | `varchar(256)` | 非空 | — |
| `event_json` | `text` | 非空 | — |
| `user_token` | `varchar(36)` | — | — |
| `created_date` | `datetime` | 非空 | `idx_get_ready`（复合） |
| `creating_owner` | `varchar(50)` | 非空 | — |
| `processing_owner` | `varchar(50)` | 默认 `NULL` | `idx_comp_where`（复合） `idx_update`（复合） |
| `processing_available_date` | `datetime` | 默认 `NULL` | `idx_comp_where`（复合） `idx_update`（复合） |
| `processing_state` | `varchar(14)` | 默认 `'AVAILABLE'` | `idx_comp_where`（复合） `idx_update`（复合） |
| `error_count` | `int /*! unsigned */` | 默认 `0` | — |
| `search_key1` | `bigint /*! unsigned */` | 非空 | `notifications_tenant_account_record_id`（复合） |
| `search_key2` | `bigint /*! unsigned */` | 非空；默认 `0` | `notifications_tenant_account_record_id`（复合） |
| `queue_name` | `varchar(64)` | 非空 | — |
| `effective_date` | `datetime` | 非空 | `idx_comp_where`（复合） `idx_get_ready`（复合） |
| `future_user_token` | `varchar(36)` | — | — |

索引明细：

- `idx_comp_where`：列：`effective_date`、`processing_state`、`processing_owner`、`processing_available_date`。
- `idx_update`：列：`processing_state`、`processing_owner`、`processing_available_date`。
- `idx_get_ready`：列：`effective_date`、`created_date`。
- `notifications_tenant_account_record_id`：列：`search_key2`、`search_key1`。

## notifications_history

来源：`util/src/main/resources/org/killbill/billing/util/ddl.sql:188-205`（模块 `util` 的 ddl.sql），15 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `class_name` | `varchar(256)` | 非空 | — |
| `event_json` | `text` | 非空 | — |
| `user_token` | `varchar(36)` | — | — |
| `created_date` | `datetime` | 非空 | — |
| `creating_owner` | `varchar(50)` | 非空 | — |
| `processing_owner` | `varchar(50)` | 默认 `NULL` | — |
| `processing_available_date` | `datetime` | 默认 `NULL` | — |
| `processing_state` | `varchar(14)` | 默认 `'AVAILABLE'` | — |
| `error_count` | `int /*! unsigned */` | 默认 `0` | — |
| `search_key1` | `bigint /*! unsigned */` | 非空 | `notifications_history_tenant_account_record_id`（复合） |
| `search_key2` | `bigint /*! unsigned */` | 非空；默认 `0` | `notifications_history_tenant_account_record_id`（复合） |
| `queue_name` | `varchar(64)` | 非空 | — |
| `effective_date` | `datetime` | 非空 | `notifications_history_effective_date` |
| `future_user_token` | `varchar(36)` | — | — |

索引明细：

- `notifications_history_tenant_account_record_id`：列：`search_key2`、`search_key1`。

## bus_events

来源：`util/src/main/resources/org/killbill/billing/util/ddl.sql:210-225`（模块 `util` 的 ddl.sql），12 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `class_name` | `varchar(128)` | 非空 | — |
| `event_json` | `text` | 非空 | — |
| `user_token` | `varchar(36)` | — | — |
| `created_date` | `datetime` | 非空 | — |
| `creating_owner` | `varchar(50)` | 非空 | — |
| `processing_owner` | `varchar(50)` | 默认 `NULL` | `idx_bus_where`（复合） |
| `processing_available_date` | `datetime` | 默认 `NULL` | `idx_bus_where`（复合） |
| `processing_state` | `varchar(14)` | 默认 `'AVAILABLE'` | `idx_bus_where`（复合） |
| `error_count` | `int /*! unsigned */` | 默认 `0` | — |
| `search_key1` | `bigint /*! unsigned */` | 默认 `null` | `bus_events_tenant_account_record_id`（复合） |
| `search_key2` | `bigint /*! unsigned */` | 非空；默认 `0` | `bus_events_tenant_account_record_id`（复合） |

索引明细：

- `idx_bus_where`：列：`processing_state`、`processing_owner`、`processing_available_date`。
- `bus_events_tenant_account_record_id`：列：`search_key2`、`search_key1`。

## bus_events_history

来源：`util/src/main/resources/org/killbill/billing/util/ddl.sql:230-245`（模块 `util` 的 ddl.sql），12 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `class_name` | `varchar(128)` | 非空 | — |
| `event_json` | `text` | 非空 | — |
| `user_token` | `varchar(36)` | — | — |
| `created_date` | `datetime` | 非空 | `bus_events_history_created_date` |
| `creating_owner` | `varchar(50)` | 非空 | — |
| `processing_owner` | `varchar(50)` | 默认 `NULL` | — |
| `processing_available_date` | `datetime` | 默认 `NULL` | — |
| `processing_state` | `varchar(14)` | 默认 `'AVAILABLE'` | — |
| `error_count` | `int /*! unsigned */` | 默认 `0` | — |
| `search_key1` | `bigint /*! unsigned */` | 默认 `null` | `bus_events_history_tenant_account_record_id`（复合） |
| `search_key2` | `bigint /*! unsigned */` | 非空；默认 `0` | `bus_events_history_tenant_account_record_id`（复合） |

索引明细：

- `bus_events_history_tenant_account_record_id`：列：`search_key2`、`search_key1`。

## bus_ext_events

来源：`beatrix/src/main/resources/org/killbill/billing/beatrix/ddl.sql:4-19`（模块 `beatrix` 的 ddl.sql），12 列。迁移轨迹：`beatrix/src/main/resources/org/killbill/billing/beatrix/migration/V20180202093543__increase_field_event_json.sql:1`（修改列 `event_json` 定义）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `class_name` | `varchar(128)` | 非空 | — |
| `event_json` | `text` | 非空 | — |
| `user_token` | `varchar(36)` | — | — |
| `created_date` | `datetime` | 非空 | — |
| `creating_owner` | `varchar(50)` | 非空 | — |
| `processing_owner` | `varchar(50)` | 默认 `NULL` | `idx_bus_ext_where`（复合） |
| `processing_available_date` | `datetime` | 默认 `NULL` | `idx_bus_ext_where`（复合） |
| `processing_state` | `varchar(14)` | 默认 `'AVAILABLE'` | `idx_bus_ext_where`（复合） |
| `error_count` | `int /*! unsigned */` | 默认 `0` | — |
| `search_key1` | `bigint /*! unsigned */` | 默认 `null` | `bus_ext_events_tenant_account_record_id`（复合） |
| `search_key2` | `bigint /*! unsigned */` | 非空；默认 `0` | `bus_ext_events_tenant_account_record_id`（复合） |

索引明细：

- `idx_bus_ext_where`：列：`processing_state`、`processing_owner`、`processing_available_date`。
- `bus_ext_events_tenant_account_record_id`：列：`search_key2`、`search_key1`。

## bus_ext_events_history

来源：`beatrix/src/main/resources/org/killbill/billing/beatrix/ddl.sql:24-39`（模块 `beatrix` 的 ddl.sql），12 列。迁移轨迹：`beatrix/src/main/resources/org/killbill/billing/beatrix/migration/V20180202093543__increase_field_event_json.sql:2`（修改列 `event_json` 定义）、`beatrix/src/main/resources/org/killbill/billing/beatrix/migration/V20250714100625__created_date_index.sql:1`（建索引 `bus_ext_events_history_created_date`）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `class_name` | `varchar(128)` | 非空 | — |
| `event_json` | `text` | 非空 | — |
| `user_token` | `varchar(36)` | — | — |
| `created_date` | `datetime` | 非空 | `bus_ext_events_history_created_date` |
| `creating_owner` | `varchar(50)` | 非空 | — |
| `processing_owner` | `varchar(50)` | 默认 `NULL` | — |
| `processing_available_date` | `datetime` | 默认 `NULL` | — |
| `processing_state` | `varchar(14)` | 默认 `'AVAILABLE'` | — |
| `error_count` | `int /*! unsigned */` | 默认 `0` | — |
| `search_key1` | `bigint /*! unsigned */` | 默认 `null` | `bus_ext_events_history_tenant_account_record_id`（复合） |
| `search_key2` | `bigint /*! unsigned */` | 非空；默认 `0` | `bus_ext_events_history_tenant_account_record_id`（复合） |

索引明细：

- `bus_ext_events_history_tenant_account_record_id`：列：`search_key2`、`search_key1`。

## users

来源：`util/src/main/resources/org/killbill/billing/util/ddl.sql:264-275`（模块 `util` 的 ddl.sql），9 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `username` | `varchar(128)` | 唯一 | `users_username`（唯一） |
| `password` | `varchar(128)` | — | — |
| `password_salt` | `varchar(128)` | — | — |
| `is_active` | `boolean` | 默认 `true` | — |
| `created_date` | `datetime` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `updated_date` | `datetime` | 默认 `NULL` | — |
| `updated_by` | `varchar(50)` | 默认 `NULL` | — |

## user_roles

来源：`util/src/main/resources/org/killbill/billing/util/ddl.sql:280-290`（模块 `util` 的 ddl.sql），8 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `username` | `varchar(128)` | — | `user_roles_idx`（复合） |
| `role_name` | `varchar(128)` | — | `user_roles_idx`（复合） |
| `is_active` | `boolean` | 默认 `true` | — |
| `created_date` | `datetime` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `updated_date` | `datetime` | 默认 `NULL` | — |
| `updated_by` | `varchar(50)` | 默认 `NULL` | — |

索引明细：

- `user_roles_idx`：列：`username`、`role_name`。

## roles_permissions

来源：`util/src/main/resources/org/killbill/billing/util/ddl.sql:295-305`（模块 `util` 的 ddl.sql），8 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `record_id` | `serial` | 主键；自增；非空；唯一 | — |
| `role_name` | `varchar(128)` | — | `roles_permissions_idx`（复合） |
| `permission` | `varchar(128)` | — | `roles_permissions_idx`（复合） |
| `is_active` | `boolean` | 默认 `true` | — |
| `created_date` | `datetime` | 非空 | — |
| `created_by` | `varchar(50)` | 非空 | — |
| `updated_date` | `datetime` | 默认 `NULL` | — |
| `updated_by` | `varchar(50)` | 默认 `NULL` | — |

索引明细：

- `roles_permissions_idx`：列：`role_name`、`permission`。

## 来源

- [1] [oss] killbill/killbill（Apache-2.0）commit `66ad031` 的 10 个模块 ddl.sql（`*/src/main/resources/org/killbill/billing/*/ddl.sql`，装载顺序见 profiles/killbill/src/main/java/org/killbill/billing/server/modules/KillBillEmbeddedDBProvider.java:33-48）。各表「来源」行给出建表语句所在文件与行号；表的备注按 V 版本号顺序列出此后 migration/（各模块 `src/main/resources/org/killbill/billing/*/migration/`，util 在 `util/src/main/resources/migration/`）对该表的每一条结构改动。
