# openmrs-core 表结构：平台设施

> 表由 Liquibase 管理：新装按最新时代快照 `liquibase-schema-only-2.9.x.xml` 一次建齐，再应用其后唯一的时代增量 3.0.x（含 1 张增量新建的表）；本文件逐列照录快照与增量的定义，由 `scripts/extract/health-openmrs.mjs` 从源码提取，不做概括。 [1]

> 基线：openmrs/openmrs-core @ 9119330（GitHub tarball 只读快照）。`路径:行号` 相对快照根目录。

本子域 16 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：照录 liquibase `<column name>`；列顺序就是建表顺序，3.0.x 增量追加的列排在表尾（ALTER TABLE 追加语义）。
- **增量新建的表**：`user_security_state` 不在快照里，由 3.0.x 增量迁移创建，来源直接指向增量文件的 createTable 段。
- **类型**：照录 XML 的 `type` 属性。这是 liquibase 的跨方言通用类型（`BOOLEAN`、`CLOB`、`TEXT`、`datetime(0)` 等），同一份 changelog 面向 MySQL 系/H2/PostgreSQL（updates 里有限定 `dbms="postgresql"` 的 changeset），实际落库类型由 liquibase 按方言转换，本清单不做方言转换。
- **约束与默认值**：主键、非空（`nullable="false"`）、唯一（内联 `unique="true"`）来自 `<constraints>`；默认值把 liquibase 的写法还原——`defaultValueComputed="NULL"` 写成默认 `NULL`，`defaultValueComputed="current_timestamp()"` 写成默认 `CURRENT_TIMESTAMP`，`defaultValueNumeric` / `defaultValueBoolean` / `defaultValue` 按字面照录。没有写「非空」的列即可空。
- **外键**：来自 `<addForeignKeyConstraint>`：快照的 448 个全部显式声明 onDelete 与 onUpdate，括号里写 onDelete（447 个 RESTRICT、1 个 CASCADE），onUpdate 非 RESTRICT 时补写在外键之后（8 个为 CASCADE）；3.0.x 增量的 3 个外键未声明行为，不写括号（MySQL 默认行为）。
- **索引**：名字来自 `<createIndex>`（468 个几乎全为单列索引，多数与同名外键配套；users 的两个登录索引来自 3.0.x 增量）与 4 个 `<addUniqueConstraint>`。列内联 `unique="true"` 是无名的唯一约束，只写「唯一」不进「索引」列。
- **来源**：建表列给 `<createTable>` 的行号范围；3.0.x 增量改过的表（13 张）在来源行末尾注明增补的位置与 changeset id。

## global_property

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:1304-1322`（liquibase createTable（changeSet `1782825451946-48`）），13 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `property` | `VARCHAR(255)` | 主键；非空 | — |
| `property_value` | `TEXT` | — | — |
| `description` | `TEXT` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `datatype` | `VARCHAR(255)` | — | — |
| `datatype_config` | `TEXT` | — | — |
| `preferred_handler` | `VARCHAR(255)` | — | — |
| `handler_config` | `TEXT` | — | — |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `global_property_changed_by` |
| `view_privilege` | `VARCHAR(255)` | 外键 → `privilege.privilege`（RESTRICT） | `global_property_view_privilege_fk` |
| `edit_privilege` | `VARCHAR(255)` | 外键 → `privilege.privilege`（RESTRICT） | `global_property_edit_privilege_fk` |
| `delete_privilege` | `VARCHAR(255)` | 外键 → `privilege.privilege`（RESTRICT） | `global_property_delete_privilege_fk` |

索引明细：

- 索引 `global_property_changed_by`：列 `changed_by`。
- 索引 `global_property_delete_privilege_fk`：列 `delete_privilege`。
- 索引 `global_property_edit_privilege_fk`：列 `edit_privilege`。
- 索引 `global_property_view_privilege_fk`：列 `view_privilege`。

## scheduler_task_config

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:3127-3155`（liquibase createTable（changeSet `1782825451946-115`）），20 列。3.0.x 增量在其后改动本表，列清单已并入：`api/src/main/resources/org/openmrs/liquibase/updates/liquibase-update-to-latest-3.0.x.xml:41-47`（TRUNK-6391-2025-07-29，追加列 date_retired、retire_reason、retired、creator、retired_by）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `task_config_id` | `INT` | 主键；自增；非空 | — |
| `name` | `VARCHAR(255)` | 非空 | — |
| `description` | `VARCHAR(1024)` | — | — |
| `schedulable_class` | `TEXT` | — | — |
| `start_time` | `datetime(0)` | 默认 `NULL` | — |
| `start_time_pattern` | `VARCHAR(50)` | — | — |
| `repeat_interval` | `INT` | 非空；默认 `0` | — |
| `start_on_startup` | `BOOLEAN` | 非空；默认 `false` | — |
| `started` | `BOOLEAN` | 非空；默认 `false` | — |
| `created_by` | `INT` | 默认 `0`；外键 → `users.user_id`（RESTRICT） | `scheduler_creator` |
| `date_created` | `datetime(0)` | 默认 `NULL` | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `scheduler_changer` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `last_execution_time` | `datetime(0)` | 默认 `NULL` | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `date_retired` | `DATETIME` | — | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `retired` | `BOOLEAN` | 默认 `false` | — |
| `creator` | `INT` | — | — |
| `retired_by` | `INT` | — | — |

索引明细：

- 索引 `scheduler_changer`：列 `changed_by`。
- 索引 `scheduler_creator`：列 `created_by`。

## scheduler_task_config_property

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:3158-3167`（liquibase createTable（changeSet `1782825451946-116`）），4 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `task_config_property_id` | `INT` | 主键；自增；非空 | — |
| `name` | `VARCHAR(255)` | 非空 | — |
| `value` | `TEXT` | — | — |
| `task_config_id` | `INT` | 默认 `NULL`；外键 → `scheduler_task_config.task_config_id`（RESTRICT） | `task_config_for_property` |

索引明细：

- 索引 `task_config_for_property`：列 `task_config_id`。

## serialized_object

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:3170-3207`（liquibase createTable（changeSet `1782825451946-117`）），16 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `serialized_object_id` | `INT` | 主键；自增；非空 | — |
| `name` | `VARCHAR(255)` | 非空 | — |
| `description` | `VARCHAR(5000)` | — | — |
| `type` | `VARCHAR(255)` | 非空 | — |
| `subtype` | `VARCHAR(255)` | 非空 | — |
| `serialization_class` | `VARCHAR(255)` | 非空 | — |
| `serialized_data` | `MEDIUMTEXT` | 非空 | — |
| `date_created` | `datetime(0)` | 非空 | — |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `serialized_object_creator` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `serialized_object_changed_by` |
| `retired` | `BOOLEAN` | 非空；默认 `false` | — |
| `date_retired` | `datetime(0)` | 默认 `NULL` | — |
| `retired_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `serialized_object_retired_by` |
| `retire_reason` | `VARCHAR(1000)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `serialized_object_changed_by`：列 `changed_by`。
- 索引 `serialized_object_creator`：列 `creator`。
- 索引 `serialized_object_retired_by`：列 `retired_by`。

## clob_datatype_storage

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:98-108`（liquibase createTable（changeSet `1782825451946-4`）），3 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `INT` | 主键；自增；非空 | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `value` | `CLOB` | 非空 | — |

## shedlock

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:3210-3223`（liquibase createTable（changeSet `1782825451946-118`）），4 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `name` | `VARCHAR(64)` | 主键；非空 | — |
| `lock_until` | `TIMESTAMP(0)` | 非空 | — |
| `locked_at` | `TIMESTAMP(0)` | 非空 | — |
| `locked_by` | `VARCHAR(255)` | 非空 | — |

## outbox_event

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:2232-2261`（liquibase createTable（changeSet `1782825451946-85`）），12 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `id` | `INT` | 主键；自增；非空 | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `event_type` | `VARCHAR(255)` | 非空 | — |
| `payload` | `MEDIUMTEXT` | 非空 | — |
| `status` | `VARCHAR(50)` | 非空；默认 `PENDING` | `idx_outbox_event_status` |
| `error_count` | `INT` | 非空；默认 `0` | — |
| `error_message` | `VARCHAR(1024)` | — | — |
| `completed_listeners` | `MEDIUMTEXT` | — | — |
| `creator` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `outbox_event_creator_fk` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `outbox_event_changed_by_fk` |
| `date_changed` | `datetime(0)` | 非空 | `idx_outbox_event_date_changed` |

索引明细：

- 索引 `idx_outbox_event_date_changed`：列 `date_changed`。
- 索引 `idx_outbox_event_status`：列 `status`。
- 索引 `outbox_event_changed_by_fk`：列 `changed_by`。
- 索引 `outbox_event_creator_fk`：列 `creator`。

## hl7_in_queue

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:1370-1390`（liquibase createTable（changeSet `1782825451946-51`）），9 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `hl7_in_queue_id` | `INT` | 主键；自增；非空 | — |
| `hl7_source` | `INT` | 非空；默认 `0`；外键 → `hl7_source.hl7_source_id`（RESTRICT） | `hl7_source_with_queue` |
| `hl7_source_key` | `TEXT` | — | — |
| `hl7_data` | `TEXT` | 非空 | — |
| `message_state` | `INT` | 非空；默认 `0` | — |
| `date_processed` | `datetime(0)` | 默认 `NULL` | — |
| `error_msg` | `TEXT` | — | — |
| `date_created` | `datetime(0)` | 默认 `NULL` | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `hl7_source_with_queue`：列 `hl7_source`。

## hl7_in_error

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:1346-1367`（liquibase createTable（changeSet `1782825451946-50`）），8 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `hl7_in_error_id` | `INT` | 主键；自增；非空 | — |
| `hl7_source` | `INT` | 非空；默认 `0` | — |
| `hl7_source_key` | `TEXT` | — | — |
| `hl7_data` | `TEXT` | 非空 | — |
| `error` | `VARCHAR(255)` | 非空 | — |
| `error_details` | `MEDIUMTEXT` | — | — |
| `date_created` | `datetime(0)` | 非空 | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

## hl7_in_archive

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:1325-1343`（liquibase createTable（changeSet `1782825451946-49`）），7 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `hl7_in_archive_id` | `INT` | 主键；自增；非空 | — |
| `hl7_source` | `INT` | 非空；默认 `0` | — |
| `hl7_source_key` | `VARCHAR(255)` | — | — |
| `hl7_data` | `TEXT` | 非空 | — |
| `date_created` | `datetime(0)` | 非空 | — |
| `message_state` | `INT` | 默认 `2` | `hl7_in_archive_message_state_idx` |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `hl7_in_archive_message_state_idx`：列 `message_state`。

## hl7_source

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:1393-1410`（liquibase createTable（changeSet `1782825451946-52`）），6 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `hl7_source_id` | `INT` | 主键；自增；非空 | — |
| `name` | `VARCHAR(255)` | 非空 | — |
| `description` | `TEXT` | — | — |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `user_who_created_hl7_source` |
| `date_created` | `datetime(0)` | 非空 | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `user_who_created_hl7_source`：列 `creator`。

## notification_alert

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:1653-1678`（liquibase createTable（changeSet `1782825451946-67`）），10 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `alert_id` | `INT` | 主键；自增；非空 | — |
| `text` | `VARCHAR(512)` | 非空 | — |
| `satisfied_by_any` | `BOOLEAN` | 非空；默认 `false` | — |
| `alert_read` | `BOOLEAN` | 非空；默认 `false` | — |
| `date_to_expire` | `datetime(0)` | 默认 `NULL` | `alert_date_to_expire_idx` |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `alert_creator` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_changed_alert` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `alert_creator`：列 `creator`。
- 索引 `alert_date_to_expire_idx`：列 `date_to_expire`。
- 索引 `user_who_changed_alert`：列 `changed_by`。

## notification_alert_recipient

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:1681-1697`（liquibase createTable（changeSet `1782825451946-68`）），5 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `alert_id` | `INT` | 主键；非空；外键 → `notification_alert.alert_id`（RESTRICT） | — |
| `user_id` | `INT` | 主键；非空；外键 → `users.user_id`（RESTRICT） | `alert_read_by_user` |
| `alert_read` | `BOOLEAN` | 非空；默认 `false` | — |
| `date_changed` | `TIMESTAMP(0)` | 非空；默认 `CURRENT_TIMESTAMP` | — |
| `uuid` | `CHAR(38)` | 非空 | — |

索引明细：

- 主键（复合）：`alert_id`、`user_id`。
- 索引 `alert_read_by_user`：列 `user_id`。

## notification_template

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:1700-1713`（liquibase createTable（changeSet `1782825451946-69`）），8 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `template_id` | `INT` | 主键；自增；非空 | — |
| `name` | `VARCHAR(50)` | — | — |
| `template` | `TEXT` | — | — |
| `subject` | `VARCHAR(100)` | — | — |
| `sender` | `VARCHAR(255)` | — | — |
| `recipients` | `VARCHAR(512)` | — | — |
| `ordinal` | `INT` | 默认 `0` | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

## report_object

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:3042-3074`（liquibase createTable（changeSet `1782825451946-110`）），15 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `report_object_id` | `INT` | 主键；自增；非空 | — |
| `name` | `VARCHAR(255)` | 非空 | — |
| `description` | `VARCHAR(1000)` | — | — |
| `report_object_type` | `VARCHAR(255)` | 非空 | — |
| `report_object_sub_type` | `VARCHAR(255)` | 非空 | — |
| `xml_data` | `TEXT` | — | — |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `report_object_creator` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_changed_report_object` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `voided` | `BOOLEAN` | 非空；默认 `false` | — |
| `voided_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_voided_report_object` |
| `date_voided` | `datetime(0)` | 默认 `NULL` | — |
| `void_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `report_object_creator`：列 `creator`。
- 索引 `user_who_changed_report_object`：列 `changed_by`。
- 索引 `user_who_voided_report_object`：列 `voided_by`。

## report_schema_xml

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:3077-3093`（liquibase createTable（changeSet `1782825451946-111`）），5 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `report_schema_id` | `INT` | 主键；自增；非空 | — |
| `name` | `VARCHAR(255)` | 非空 | — |
| `description` | `TEXT` | 非空 | — |
| `xml_data` | `TEXT` | 非空 | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

## 来源

- [1] [oss] openmrs/openmrs-core（MPL-2.0）commit `9119330` 的 `api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml`（全部建表）与 `api/src/main/resources/org/openmrs/liquibase/updates/liquibase-update-to-latest-3.0.x.xml`（3.0.x 增量，新装取最新快照后应用，见 `api/src/main/java/org/openmrs/liquibase/ChangeLogVersionFinder.java`）：各表的「来源」行给出 liquibase 元素所在的文件与行号。
