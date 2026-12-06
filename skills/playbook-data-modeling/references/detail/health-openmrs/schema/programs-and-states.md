# openmrs-core 表结构：程序与病人状态

> 表由 Liquibase 管理：新装按最新时代快照 `liquibase-schema-only-2.9.x.xml` 一次建齐，再应用其后唯一的时代增量 3.0.x（含 1 张增量新建的表）；本文件逐列照录快照与增量的定义，由 `scripts/extract/health-openmrs.mjs` 从源码提取，不做概括。 [1]

> 基线：openmrs/openmrs-core @ 9119330（GitHub tarball 只读快照）。`路径:行号` 相对快照根目录。

本子域 8 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：照录 liquibase `<column name>`；列顺序就是建表顺序，3.0.x 增量追加的列排在表尾（ALTER TABLE 追加语义）。
- **增量新建的表**：`user_security_state` 不在快照里，由 3.0.x 增量迁移创建，来源直接指向增量文件的 createTable 段。
- **类型**：照录 XML 的 `type` 属性。这是 liquibase 的跨方言通用类型（`BOOLEAN`、`CLOB`、`TEXT`、`datetime(0)` 等），同一份 changelog 面向 MySQL 系/H2/PostgreSQL（updates 里有限定 `dbms="postgresql"` 的 changeset），实际落库类型由 liquibase 按方言转换，本清单不做方言转换。
- **约束与默认值**：主键、非空（`nullable="false"`）、唯一（内联 `unique="true"`）来自 `<constraints>`；默认值把 liquibase 的写法还原——`defaultValueComputed="NULL"` 写成默认 `NULL`，`defaultValueComputed="current_timestamp()"` 写成默认 `CURRENT_TIMESTAMP`，`defaultValueNumeric` / `defaultValueBoolean` / `defaultValue` 按字面照录。没有写「非空」的列即可空。
- **外键**：来自 `<addForeignKeyConstraint>`：快照的 448 个全部显式声明 onDelete 与 onUpdate，括号里写 onDelete（447 个 RESTRICT、1 个 CASCADE），onUpdate 非 RESTRICT 时补写在外键之后（8 个为 CASCADE）；3.0.x 增量的 3 个外键未声明行为，不写括号（MySQL 默认行为）。
- **索引**：名字来自 `<createIndex>`（468 个几乎全为单列索引，多数与同名外键配套；users 的两个登录索引来自 3.0.x 增量）与 4 个 `<addUniqueConstraint>`。列内联 `unique="true"` 是无名的唯一约束，只写「唯一」不进「索引」列。
- **来源**：建表列给 `<createTable>` 的行号范围；3.0.x 增量改过的表（13 张）在来源行末尾注明增补的位置与 changeset id。

## program

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:2705-2731`（liquibase createTable（changeSet `1782825451946-99`）），14 列。3.0.x 增量在其后改动本表，列清单已并入：`api/src/main/resources/org/openmrs/liquibase/updates/liquibase-update-to-latest-3.0.x.xml:57-61`（TRUNK-5809-2025-08-30，追加列 date_retired、retire_reason、retired_by）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `program_id` | `INT` | 主键；自增；非空 | — |
| `concept_id` | `INT` | 非空；默认 `0`；外键 → `concept.concept_id`（RESTRICT） | `program_concept` |
| `outcomes_concept_id` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `program_outcomes_concept_id_fk` |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `program_creator` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_changed_program` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `retired` | `BOOLEAN` | 非空；默认 `false` | — |
| `name` | `VARCHAR(50)` | 非空 | — |
| `description` | `TEXT` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `date_retired` | `DATETIME` | — | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `retired_by` | `INT` | — | — |

索引明细：

- 索引 `program_concept`：列 `concept_id`。
- 索引 `program_creator`：列 `creator`。
- 索引 `program_outcomes_concept_id_fk`：列 `outcomes_concept_id`。
- 索引 `user_who_changed_program`：列 `changed_by`。

## program_attribute_type

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:2734-2767`（liquibase createTable（changeSet `1782825451946-100`）），18 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `program_attribute_type_id` | `INT` | 主键；自增；非空 | — |
| `name` | `VARCHAR(255)` | 非空；唯一 | — |
| `description` | `VARCHAR(1024)` | — | — |
| `datatype` | `VARCHAR(255)` | — | — |
| `datatype_config` | `TEXT` | — | — |
| `preferred_handler` | `VARCHAR(255)` | — | — |
| `handler_config` | `TEXT` | — | — |
| `min_occurs` | `INT` | 非空 | — |
| `max_occurs` | `INT` | 默认 `NULL` | — |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `program_attribute_type_creator_fk` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `program_attribute_type_changed_by_fk` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `retired` | `BOOLEAN` | 非空；默认 `false` | — |
| `retired_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `program_attribute_type_retired_by_fk` |
| `date_retired` | `datetime(0)` | 默认 `NULL` | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `program_attribute_type_changed_by_fk`：列 `changed_by`。
- 索引 `program_attribute_type_creator_fk`：列 `creator`。
- 索引 `program_attribute_type_retired_by_fk`：列 `retired_by`。

## patient_program

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:2365-2396`（liquibase createTable（changeSet `1782825451946-89`）），16 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `patient_program_id` | `INT` | 主键；自增；非空 | — |
| `patient_id` | `INT` | 非空；默认 `0`；外键 → `patient.patient_id`（RESTRICT），onUpdate CASCADE | `patient_in_program` |
| `program_id` | `INT` | 非空；默认 `0`；外键 → `program.program_id`（RESTRICT） | `program_for_patient` |
| `date_enrolled` | `datetime(0)` | 默认 `NULL` | — |
| `date_completed` | `datetime(0)` | 默认 `NULL` | — |
| `location_id` | `INT` | 默认 `NULL`；外键 → `location.location_id`（RESTRICT） | `patient_program_location_id` |
| `outcome_concept_id` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `patient_program_outcome_concept_id_fk` |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `patient_program_creator` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_changed` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `voided` | `BOOLEAN` | 非空；默认 `false` | — |
| `voided_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_voided_patient_program` |
| `date_voided` | `datetime(0)` | 默认 `NULL` | — |
| `void_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `patient_in_program`：列 `patient_id`。
- 索引 `patient_program_creator`：列 `creator`。
- 索引 `patient_program_location_id`：列 `location_id`。
- 索引 `patient_program_outcome_concept_id_fk`：列 `outcome_concept_id`。
- 索引 `program_for_patient`：列 `program_id`。
- 索引 `user_who_changed`：列 `changed_by`。
- 索引 `user_who_voided_patient_program`：列 `voided_by`。

## patient_program_attribute

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:2399-2429`（liquibase createTable（changeSet `1782825451946-90`）），13 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `patient_program_attribute_id` | `INT` | 主键；自增；非空 | — |
| `patient_program_id` | `INT` | 非空；外键 → `patient_program.patient_program_id`（RESTRICT） | `patient_program_attribute_programid_fk` |
| `attribute_type_id` | `INT` | 非空；外键 → `program_attribute_type.program_attribute_type_id`（RESTRICT） | `patient_program_attribute_attributetype_fk` |
| `value_reference` | `TEXT` | 非空 | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `patient_program_attribute_creator_fk` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `patient_program_attribute_changed_by_fk` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `voided` | `BOOLEAN` | 非空；默认 `false` | — |
| `voided_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `patient_program_attribute_voided_by_fk` |
| `date_voided` | `datetime(0)` | 默认 `NULL` | — |
| `void_reason` | `VARCHAR(255)` | — | — |

索引明细：

- 索引 `patient_program_attribute_attributetype_fk`：列 `attribute_type_id`。
- 索引 `patient_program_attribute_changed_by_fk`：列 `changed_by`。
- 索引 `patient_program_attribute_creator_fk`：列 `creator`。
- 索引 `patient_program_attribute_programid_fk`：列 `patient_program_id`。
- 索引 `patient_program_attribute_voided_by_fk`：列 `voided_by`。

## patient_state

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:2432-2463`（liquibase createTable（changeSet `1782825451946-91`）），16 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `patient_state_id` | `INT` | 主键；自增；非空 | — |
| `patient_program_id` | `INT` | 非空；默认 `0`；外键 → `patient_program.patient_program_id`（RESTRICT） | `patient_program_for_state` |
| `state` | `INT` | 非空；默认 `0`；外键 → `program_workflow_state.program_workflow_state_id`（RESTRICT） | `state_for_patient` |
| `start_date` | `date` | 默认 `NULL` | — |
| `end_date` | `date` | 默认 `NULL` | — |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `patient_state_creator` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `patient_state_changer` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `voided` | `BOOLEAN` | 非空；默认 `false` | — |
| `voided_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `patient_state_voider` |
| `date_voided` | `datetime(0)` | 默认 `NULL` | — |
| `void_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `form_namespace_and_path` | `VARCHAR(255)` | — | — |
| `encounter_id` | `INT` | 默认 `NULL`；外键 → `encounter.encounter_id`（RESTRICT） | `patient_state_encounter_id_fk` |

索引明细：

- 索引 `patient_program_for_state`：列 `patient_program_id`。
- 索引 `patient_state_changer`：列 `changed_by`。
- 索引 `patient_state_creator`：列 `creator`。
- 索引 `patient_state_encounter_id_fk`：列 `encounter_id`。
- 索引 `patient_state_voider`：列 `voided_by`。
- 索引 `state_for_patient`：列 `state`。

## program_workflow

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:2770-2794`（liquibase createTable（changeSet `1782825451946-101`）），9 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `program_workflow_id` | `INT` | 主键；自增；非空 | — |
| `program_id` | `INT` | 非空；默认 `0`；外键 → `program.program_id`（RESTRICT） | `program_for_workflow` |
| `concept_id` | `INT` | 非空；默认 `0`；外键 → `concept.concept_id`（RESTRICT） | `workflow_concept` |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `workflow_creator` |
| `date_created` | `datetime(0)` | 非空 | — |
| `retired` | `BOOLEAN` | 非空；默认 `false` | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `workflow_changed_by` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `program_for_workflow`：列 `program_id`。
- 索引 `workflow_changed_by`：列 `changed_by`。
- 索引 `workflow_concept`：列 `concept_id`。
- 索引 `workflow_creator`：列 `creator`。

## program_workflow_state

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:2797-2827`（liquibase createTable（changeSet `1782825451946-102`）），16 列。3.0.x 增量在其后改动本表，列清单已并入：`api/src/main/resources/org/openmrs/liquibase/updates/liquibase-update-to-latest-3.0.x.xml:124-130`（TRUNK-5891-2026-01-22，追加列 date_retired、name、retire_reason、retired_by、description）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `program_workflow_state_id` | `INT` | 主键；自增；非空 | — |
| `program_workflow_id` | `INT` | 非空；默认 `0`；外键 → `program_workflow.program_workflow_id`（RESTRICT） | `workflow_for_state` |
| `concept_id` | `INT` | 非空；默认 `0`；外键 → `concept.concept_id`（RESTRICT） | `state_concept` |
| `initial` | `BOOLEAN` | 非空；默认 `false` | — |
| `terminal` | `BOOLEAN` | 非空；默认 `false` | — |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `state_creator` |
| `date_created` | `datetime(0)` | 非空 | — |
| `retired` | `BOOLEAN` | 非空；默认 `false` | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `state_changed_by` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `date_retired` | `datetime` | — | — |
| `name` | `varchar(255)` | — | — |
| `retire_reason` | `varchar(255)` | — | — |
| `retired_by` | `int` | — | — |
| `description` | `varchar(255)` | — | — |

索引明细：

- 索引 `state_changed_by`：列 `changed_by`。
- 索引 `state_concept`：列 `concept_id`。
- 索引 `state_creator`：列 `creator`。
- 索引 `workflow_for_state`：列 `program_workflow_id`。

## concept_state_conversion

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:716-726`（liquibase createTable（changeSet `1782825451946-28`）），5 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `concept_state_conversion_id` | `INT` | 主键；自增；非空 | — |
| `concept_id` | `INT` | 默认 `0`；外键 → `concept.concept_id`（RESTRICT） | `concept_triggers_conversion` `unique_workflow_concept_in_conversion`（唯一约束）（复合） |
| `program_workflow_id` | `INT` | 默认 `0`；外键 → `program_workflow.program_workflow_id`（RESTRICT） | `unique_workflow_concept_in_conversion`（唯一约束）（复合） |
| `program_workflow_state_id` | `INT` | 默认 `0`；外键 → `program_workflow_state.program_workflow_state_id`（RESTRICT） | `conversion_to_state` |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `concept_triggers_conversion`：列 `concept_id`。
- 索引 `conversion_to_state`：列 `program_workflow_state_id`。
- 唯一约束 `unique_workflow_concept_in_conversion`（addUniqueConstraint）：列 `program_workflow_id`、`concept_id`。

## 来源

- [1] [oss] openmrs/openmrs-core（MPL-2.0）commit `9119330` 的 `api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml`（全部建表）与 `api/src/main/resources/org/openmrs/liquibase/updates/liquibase-update-to-latest-3.0.x.xml`（3.0.x 增量，新装取最新快照后应用，见 `api/src/main/java/org/openmrs/liquibase/ChangeLogVersionFinder.java`）：各表的「来源」行给出 liquibase 元素所在的文件与行号。
