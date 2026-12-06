# openmrs-core 表结构：人与病人身份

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

## person

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:2466-2500`（liquibase createTable（changeSet `1782825451946-92`）），19 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `person_id` | `INT` | 主键；自增；非空 | — |
| `gender` | `VARCHAR(50)` | — | — |
| `birthdate` | `date` | 默认 `NULL` | `person_birthdate` |
| `birthdate_estimated` | `BOOLEAN` | 非空；默认 `false` | — |
| `dead` | `BOOLEAN` | 非空；默认 `false` | — |
| `death_date` | `datetime(0)` | 默认 `NULL` | `person_death_date` |
| `cause_of_death` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `person_died_because` |
| `creator` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_created_person` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_changed_person` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `voided` | `BOOLEAN` | 非空；默认 `false` | — |
| `voided_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_voided_person` |
| `date_voided` | `datetime(0)` | 默认 `NULL` | — |
| `void_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `deathdate_estimated` | `BOOLEAN` | 非空；默认 `false` | — |
| `birthtime` | `time` | 默认 `NULL` | — |
| `cause_of_death_non_coded` | `VARCHAR(255)` | — | — |

索引明细：

- 索引 `person_birthdate`：列 `birthdate`。
- 索引 `person_death_date`：列 `death_date`。
- 索引 `person_died_because`：列 `cause_of_death`。
- 索引 `user_who_changed_person`：列 `changed_by`。
- 索引 `user_who_created_person`：列 `creator`。
- 索引 `user_who_voided_person`：列 `voided_by`。

## person_name

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:2656-2691`（liquibase createTable（changeSet `1782825451946-97`）），20 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `person_name_id` | `INT` | 主键；自增；非空 | — |
| `preferred` | `BOOLEAN` | 非空；默认 `false` | — |
| `person_id` | `INT` | 非空；外键 → `person.person_id`（RESTRICT），onUpdate CASCADE | `name_for_person` |
| `prefix` | `VARCHAR(50)` | — | — |
| `given_name` | `VARCHAR(50)` | — | `first_name` |
| `middle_name` | `VARCHAR(50)` | — | `middle_name` |
| `family_name_prefix` | `VARCHAR(50)` | — | — |
| `family_name` | `VARCHAR(50)` | — | `last_name` |
| `family_name2` | `VARCHAR(50)` | — | `family_name2` |
| `family_name_suffix` | `VARCHAR(50)` | — | — |
| `degree` | `VARCHAR(50)` | — | — |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `user_who_made_name` |
| `date_created` | `datetime(0)` | 非空 | — |
| `voided` | `BOOLEAN` | 非空；默认 `false` | — |
| `voided_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_voided_name` |
| `date_voided` | `datetime(0)` | 默认 `NULL` | — |
| `void_reason` | `VARCHAR(255)` | — | — |
| `changed_by` | `INT` | 默认 `NULL` | — |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `family_name2`：列 `family_name2`。
- 索引 `first_name`：列 `given_name`。
- 索引 `last_name`：列 `family_name`。
- 索引 `middle_name`：列 `middle_name`。
- 索引 `name_for_person`：列 `person_id`。
- 索引 `user_who_made_name`：列 `creator`。
- 索引 `user_who_voided_name`：列 `voided_by`。

## person_address

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:2503-2552`（liquibase createTable（changeSet `1782825451946-93`）），36 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `person_address_id` | `INT` | 主键；自增；非空 | — |
| `person_id` | `INT` | 默认 `NULL`；外键 → `person.person_id`（RESTRICT），onUpdate CASCADE | `address_for_person` |
| `preferred` | `BOOLEAN` | 非空；默认 `false` | — |
| `address1` | `VARCHAR(255)` | — | — |
| `address2` | `VARCHAR(255)` | — | — |
| `city_village` | `VARCHAR(255)` | — | — |
| `state_province` | `VARCHAR(255)` | — | — |
| `postal_code` | `VARCHAR(50)` | — | — |
| `country` | `VARCHAR(50)` | — | — |
| `latitude` | `VARCHAR(50)` | — | — |
| `longitude` | `VARCHAR(50)` | — | — |
| `start_date` | `datetime(0)` | 默认 `NULL` | — |
| `end_date` | `datetime(0)` | 默认 `NULL` | — |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `patient_address_creator` |
| `date_created` | `datetime(0)` | 非空 | — |
| `voided` | `BOOLEAN` | 非空；默认 `false` | — |
| `voided_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `patient_address_void` |
| `date_voided` | `datetime(0)` | 默认 `NULL` | — |
| `void_reason` | `VARCHAR(255)` | — | — |
| `county_district` | `VARCHAR(255)` | — | — |
| `address3` | `VARCHAR(255)` | — | — |
| `address4` | `VARCHAR(255)` | — | — |
| `address5` | `VARCHAR(255)` | — | — |
| `address6` | `VARCHAR(255)` | — | — |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `person_address_changed_by` |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `address7` | `VARCHAR(255)` | — | — |
| `address8` | `VARCHAR(255)` | — | — |
| `address9` | `VARCHAR(255)` | — | — |
| `address10` | `VARCHAR(255)` | — | — |
| `address11` | `VARCHAR(255)` | — | — |
| `address12` | `VARCHAR(255)` | — | — |
| `address13` | `VARCHAR(255)` | — | — |
| `address14` | `VARCHAR(255)` | — | — |
| `address15` | `VARCHAR(255)` | — | — |

索引明细：

- 索引 `address_for_person`：列 `person_id`。
- 索引 `patient_address_creator`：列 `creator`。
- 索引 `patient_address_void`：列 `voided_by`。
- 索引 `person_address_changed_by`：列 `changed_by`。

## person_attribute

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:2555-2585`（liquibase createTable（changeSet `1782825451946-94`）），13 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `person_attribute_id` | `INT` | 主键；自增；非空 | — |
| `person_id` | `INT` | 非空；默认 `0`；外键 → `person.person_id`（RESTRICT） | `identifies_person` |
| `value` | `VARCHAR(50)` | 非空 | — |
| `person_attribute_type_id` | `INT` | 非空；默认 `0`；外键 → `person_attribute_type.person_attribute_type_id`（RESTRICT） | `defines_attribute_type` |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `attribute_creator` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `attribute_changer` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `voided` | `BOOLEAN` | 非空；默认 `false` | — |
| `voided_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `attribute_voider` |
| `date_voided` | `datetime(0)` | 默认 `NULL` | — |
| `void_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `attribute_changer`：列 `changed_by`。
- 索引 `attribute_creator`：列 `creator`。
- 索引 `attribute_voider`：列 `voided_by`。
- 索引 `defines_attribute_type`：列 `person_attribute_type_id`。
- 索引 `identifies_person`：列 `person_id`。

## person_attribute_type

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:2588-2620`（liquibase createTable（changeSet `1782825451946-95`）），17 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `person_attribute_type_id` | `INT` | 主键；自增；非空 | — |
| `name` | `VARCHAR(50)` | 非空 | `name_of_attribute` |
| `description` | `TEXT` | — | — |
| `format` | `VARCHAR(50)` | — | — |
| `foreign_key` | `INT` | 默认 `NULL` | — |
| `searchable` | `BOOLEAN` | 非空；默认 `false` | `attribute_is_searchable` |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `attribute_type_creator` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `attribute_type_changer` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `retired` | `BOOLEAN` | 非空；默认 `false` | `person_attribute_type_retired_status` |
| `retired_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_retired_person_attribute_type` |
| `date_retired` | `datetime(0)` | 默认 `NULL` | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `edit_privilege` | `VARCHAR(255)` | 外键 → `privilege.privilege`（RESTRICT） | `privilege_which_can_edit` |
| `sort_weight` | `DOUBLE` | 默认 `NULL` | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `attribute_is_searchable`：列 `searchable`。
- 索引 `attribute_type_changer`：列 `changed_by`。
- 索引 `attribute_type_creator`：列 `creator`。
- 索引 `name_of_attribute`：列 `name`。
- 索引 `person_attribute_type_retired_status`：列 `retired`。
- 索引 `privilege_which_can_edit`：列 `edit_privilege`。
- 索引 `user_who_retired_person_attribute_type`：列 `retired_by`。

## person_merge_log

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:2623-2653`（liquibase createTable（changeSet `1782825451946-96`）），13 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `person_merge_log_id` | `INT` | 主键；自增；非空 | — |
| `winner_person_id` | `INT` | 非空；外键 → `person.person_id`（RESTRICT） | `person_merge_log_winner` |
| `loser_person_id` | `INT` | 非空；外键 → `person.person_id`（RESTRICT） | `person_merge_log_loser` |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `person_merge_log_creator` |
| `date_created` | `datetime(0)` | 非空 | — |
| `merged_data` | `TEXT` | 非空 | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `person_merge_log_changed_by_fk` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `voided` | `BOOLEAN` | 非空；默认 `false` | — |
| `voided_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `person_merge_log_voided_by_fk` |
| `date_voided` | `datetime(0)` | 默认 `NULL` | — |
| `void_reason` | `VARCHAR(255)` | — | — |

索引明细：

- 索引 `person_merge_log_changed_by_fk`：列 `changed_by`。
- 索引 `person_merge_log_creator`：列 `creator`。
- 索引 `person_merge_log_loser`：列 `loser_person_id`。
- 索引 `person_merge_log_voided_by_fk`：列 `voided_by`。
- 索引 `person_merge_log_winner`：列 `winner_person_id`。

## patient

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:2264-2285`（liquibase createTable（changeSet `1782825451946-86`）），10 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `patient_id` | `INT` | 主键；非空；外键 → `person.person_id`（RESTRICT），onUpdate CASCADE | — |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `user_who_created_patient` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_changed_pat` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `voided` | `BOOLEAN` | 非空；默认 `false` | — |
| `voided_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_voided_patient` |
| `date_voided` | `datetime(0)` | 默认 `NULL` | — |
| `void_reason` | `VARCHAR(255)` | — | — |
| `allergy_status` | `VARCHAR(50)` | 非空；默认 `Unknown` | — |

索引明细：

- 索引 `user_who_changed_pat`：列 `changed_by`。
- 索引 `user_who_created_patient`：列 `creator`。
- 索引 `user_who_voided_patient`：列 `voided_by`。

## patient_identifier

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:2288-2323`（liquibase createTable（changeSet `1782825451946-87`）），16 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `patient_identifier_id` | `INT` | 主键；自增；非空 | — |
| `patient_id` | `INT` | 非空；默认 `0`；外键 → `patient.patient_id`（RESTRICT） | `idx_patient_identifier_patient` |
| `identifier` | `VARCHAR(50)` | 非空 | `identifier_name` |
| `identifier_type` | `INT` | 非空；默认 `0`；外键 → `patient_identifier_type.patient_identifier_type_id`（RESTRICT） | `defines_identifier_type` |
| `preferred` | `BOOLEAN` | 非空；默认 `false` | — |
| `location_id` | `INT` | 默认 `0`；外键 → `location.location_id`（RESTRICT） | `patient_identifier_ibfk_2` |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `identifier_creator` |
| `date_created` | `datetime(0)` | 非空 | — |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `patient_identifier_changed_by` |
| `voided` | `BOOLEAN` | 非空；默认 `false` | — |
| `voided_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `identifier_voider` |
| `date_voided` | `datetime(0)` | 默认 `NULL` | — |
| `void_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `patient_program_id` | `INT` | 默认 `NULL`；外键 → `patient_program.patient_program_id`（RESTRICT） | `patient_identifier_program_id_fk` |

索引明细：

- 索引 `defines_identifier_type`：列 `identifier_type`。
- 索引 `identifier_creator`：列 `creator`。
- 索引 `identifier_name`：列 `identifier`。
- 索引 `identifier_voider`：列 `voided_by`。
- 索引 `idx_patient_identifier_patient`：列 `patient_id`。
- 索引 `patient_identifier_changed_by`：列 `changed_by`。
- 索引 `patient_identifier_ibfk_2`：列 `location_id`。
- 索引 `patient_identifier_program_id_fk`：列 `patient_program_id`。

## patient_identifier_type

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:2326-2362`（liquibase createTable（changeSet `1782825451946-88`）），19 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `patient_identifier_type_id` | `INT` | 主键；自增；非空 | — |
| `name` | `VARCHAR(50)` | 非空 | — |
| `description` | `TEXT` | — | — |
| `format` | `VARCHAR(255)` | — | — |
| `check_digit` | `BOOLEAN` | 非空；默认 `false` | — |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `type_creator` |
| `date_created` | `datetime(0)` | 非空 | — |
| `required` | `BOOLEAN` | 非空；默认 `false` | — |
| `format_description` | `VARCHAR(255)` | — | — |
| `validator` | `VARCHAR(200)` | — | — |
| `location_behavior` | `VARCHAR(50)` | — | — |
| `retired` | `BOOLEAN` | 非空；默认 `false` | `patient_identifier_type_retired_status` |
| `retired_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_retired_patient_identifier_type` |
| `date_retired` | `datetime(0)` | 默认 `NULL` | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `uniqueness_behavior` | `VARCHAR(50)` | — | — |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `patient_identifier_type_changed_by` |

索引明细：

- 索引 `patient_identifier_type_changed_by`：列 `changed_by`。
- 索引 `patient_identifier_type_retired_status`：列 `retired`。
- 索引 `type_creator`：列 `creator`。
- 索引 `user_who_retired_patient_identifier_type`：列 `retired_by`。

## conditions

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:743-780`（liquibase createTable（changeSet `1782825451946-30`）），22 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `condition_id` | `INT` | 主键；自增；非空 | — |
| `additional_detail` | `VARCHAR(255)` | — | — |
| `previous_version` | `INT` | 默认 `NULL`；外键 → `conditions.condition_id`（RESTRICT） | `condition_previous_version_fk` |
| `condition_coded` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `condition_condition_coded_fk` |
| `condition_non_coded` | `VARCHAR(255)` | — | — |
| `condition_coded_name` | `INT` | 默认 `NULL`；外键 → `concept_name.concept_name_id`（RESTRICT） | `condition_condition_coded_name_fk` |
| `clinical_status` | `VARCHAR(50)` | 非空 | — |
| `verification_status` | `VARCHAR(50)` | — | — |
| `onset_date` | `datetime(0)` | 默认 `NULL` | — |
| `date_created` | `datetime(0)` | 非空 | — |
| `voided` | `BOOLEAN` | 非空；默认 `false` | — |
| `date_voided` | `datetime(0)` | 默认 `NULL` | — |
| `void_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `VARCHAR(38)` | 唯一 | — |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `condition_creator_fk` |
| `voided_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `condition_voided_by_fk` |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `condition_changed_by_fk` |
| `patient_id` | `INT` | 非空；外键 → `patient.patient_id`（RESTRICT） | `condition_patient_fk` |
| `end_date` | `datetime(0)` | 默认 `NULL` | — |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `encounter_id` | `INT` | 默认 `NULL`；外键 → `encounter.encounter_id`（RESTRICT） | `conditions_encounter_id_fk` |
| `form_namespace_and_path` | `VARCHAR(255)` | — | — |

索引明细：

- 索引 `condition_changed_by_fk`：列 `changed_by`。
- 索引 `condition_condition_coded_fk`：列 `condition_coded`。
- 索引 `condition_condition_coded_name_fk`：列 `condition_coded_name`。
- 索引 `condition_creator_fk`：列 `creator`。
- 索引 `condition_patient_fk`：列 `patient_id`。
- 索引 `condition_previous_version_fk`：列 `previous_version`。
- 索引 `condition_voided_by_fk`：列 `voided_by`。
- 索引 `conditions_encounter_id_fk`：列 `encounter_id`。

## allergy

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:16-49`（liquibase createTable（changeSet `1782825451946-1`）），18 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `allergy_id` | `INT` | 主键；自增；非空 | — |
| `patient_id` | `INT` | 非空；外键 → `patient.patient_id`（RESTRICT） | `allergy_patient_id_fk` |
| `severity_concept_id` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `allergy_severity_concept_id_fk` |
| `coded_allergen` | `INT` | 非空；外键 → `concept.concept_id`（RESTRICT） | `allergy_coded_allergen_fk` |
| `non_coded_allergen` | `VARCHAR(255)` | — | — |
| `allergen_type` | `VARCHAR(50)` | 非空 | — |
| `comments` | `VARCHAR(1024)` | — | — |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `allergy_creator_fk` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `allergy_changed_by_fk` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `voided` | `BOOLEAN` | 非空；默认 `true` | — |
| `voided_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `allergy_voided_by_fk` |
| `date_voided` | `datetime(0)` | 默认 `NULL` | — |
| `void_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | — | — |
| `form_namespace_and_path` | `VARCHAR(255)` | — | — |
| `encounter_id` | `INT` | 默认 `NULL`；外键 → `encounter.encounter_id`（RESTRICT） | `allergy_encounter_id_fk` |

索引明细：

- 索引 `allergy_changed_by_fk`：列 `changed_by`。
- 索引 `allergy_coded_allergen_fk`：列 `coded_allergen`。
- 索引 `allergy_creator_fk`：列 `creator`。
- 索引 `allergy_encounter_id_fk`：列 `encounter_id`。
- 索引 `allergy_patient_id_fk`：列 `patient_id`。
- 索引 `allergy_severity_concept_id_fk`：列 `severity_concept_id`。
- 索引 `allergy_voided_by_fk`：列 `voided_by`。

## allergy_reaction

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:52-64`（liquibase createTable（changeSet `1782825451946-2`）），5 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `allergy_reaction_id` | `INT` | 主键；自增；非空 | — |
| `allergy_id` | `INT` | 非空；外键 → `allergy.allergy_id`（RESTRICT） | `allergy_reaction_allergy_id_fk` |
| `reaction_concept_id` | `INT` | 非空；外键 → `concept.concept_id`（RESTRICT） | `allergy_reaction_reaction_concept_id_fk` |
| `reaction_non_coded` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | — | — |

索引明细：

- 索引 `allergy_reaction_allergy_id_fk`：列 `allergy_id`。
- 索引 `allergy_reaction_reaction_concept_id_fk`：列 `reaction_concept_id`。

## cohort

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:111-136`（liquibase createTable（changeSet `1782825451946-5`）），12 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `cohort_id` | `INT` | 主键；自增；非空 | — |
| `name` | `VARCHAR(255)` | 非空 | — |
| `description` | `VARCHAR(1000)` | — | — |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `cohort_creator` |
| `date_created` | `datetime(0)` | 非空 | — |
| `voided` | `BOOLEAN` | 非空；默认 `false` | — |
| `voided_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_voided_cohort` |
| `date_voided` | `datetime(0)` | 默认 `NULL` | — |
| `void_reason` | `VARCHAR(255)` | — | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_changed_cohort` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `cohort_creator`：列 `creator`。
- 索引 `user_who_changed_cohort`：列 `changed_by`。
- 索引 `user_who_voided_cohort`：列 `voided_by`。

## cohort_member

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:139-166`（liquibase createTable（changeSet `1782825451946-6`）），14 列。3.0.x 增量在其后改动本表，列清单已并入：`api/src/main/resources/org/openmrs/liquibase/updates/liquibase-update-to-latest-3.0.x.xml:88-91`（TRUNK-5902-2026-01-05，追加列 changed_by、date_changed）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `cohort_id` | `INT` | 非空；外键 → `cohort.cohort_id`（RESTRICT） | `parent_cohort` |
| `patient_id` | `INT` | 非空；外键 → `patient.patient_id`（RESTRICT） | `member_patient` |
| `cohort_member_id` | `INT` | 主键；自增；非空 | — |
| `start_date` | `datetime(0)` | 默认 `NULL` | — |
| `end_date` | `datetime(0)` | 默认 `NULL` | — |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `cohort_member_creator` |
| `date_created` | `datetime(0)` | 非空 | — |
| `voided` | `BOOLEAN` | 非空；默认 `false` | — |
| `voided_by` | `INT` | 默认 `NULL` | — |
| `date_voided` | `datetime(0)` | 默认 `NULL` | — |
| `void_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `changed_by` | `INT` | — | — |
| `date_changed` | `datetime` | — | — |

索引明细：

- 索引 `cohort_member_creator`：列 `creator`。
- 索引 `member_patient`：列 `patient_id`。
- 索引 `parent_cohort`：列 `cohort_id`。

## relationship

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:2970-3002`（liquibase createTable（changeSet `1782825451946-108`）），15 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `relationship_id` | `INT` | 主键；自增；非空 | — |
| `person_a` | `INT` | 非空；外键 → `person.person_id`（RESTRICT） | `person_a_is_person` |
| `relationship` | `INT` | 非空；默认 `0`；外键 → `relationship_type.relationship_type_id`（RESTRICT） | `relationship_type_id` |
| `person_b` | `INT` | 非空；外键 → `person.person_id`（RESTRICT） | `person_b_is_person` |
| `start_date` | `datetime(0)` | 默认 `NULL` | — |
| `end_date` | `datetime(0)` | 默认 `NULL` | — |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `relation_creator` |
| `date_created` | `datetime(0)` | 非空 | — |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `relationship_changed_by` |
| `voided` | `BOOLEAN` | 非空；默认 `false` | — |
| `voided_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `relation_voider` |
| `date_voided` | `datetime(0)` | 默认 `NULL` | — |
| `void_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `person_a_is_person`：列 `person_a`。
- 索引 `person_b_is_person`：列 `person_b`。
- 索引 `relation_creator`：列 `creator`。
- 索引 `relation_voider`：列 `voided_by`。
- 索引 `relationship_changed_by`：列 `changed_by`。
- 索引 `relationship_type_id`：列 `relationship`。

## relationship_type

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:3005-3039`（liquibase createTable（changeSet `1782825451946-109`）），16 列。3.0.x 增量在其后改动本表，列清单已并入：`api/src/main/resources/org/openmrs/liquibase/updates/liquibase-update-to-latest-3.0.x.xml:101-103`（TRUNK-5950-2026-01-06，追加列 name）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `relationship_type_id` | `INT` | 主键；自增；非空 | — |
| `a_is_to_b` | `VARCHAR(50)` | 非空 | — |
| `b_is_to_a` | `VARCHAR(50)` | 非空 | — |
| `preferred` | `BOOLEAN` | 非空；默认 `false` | — |
| `weight` | `INT` | 非空；默认 `0` | — |
| `description` | `VARCHAR(255)` | — | — |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `user_who_created_rel` |
| `date_created` | `datetime(0)` | 非空 | — |
| `retired` | `BOOLEAN` | 非空；默认 `false` | — |
| `retired_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_retired_relationship_type` |
| `date_retired` | `datetime(0)` | 默认 `NULL` | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `relationship_type_changed_by` |
| `name` | `VARCHAR(255)` | — | — |

索引明细：

- 索引 `relationship_type_changed_by`：列 `changed_by`。
- 索引 `user_who_created_rel`：列 `creator`。
- 索引 `user_who_retired_relationship_type`：列 `retired_by`。

## 来源

- [1] [oss] openmrs/openmrs-core（MPL-2.0）commit `9119330` 的 `api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml`（全部建表）与 `api/src/main/resources/org/openmrs/liquibase/updates/liquibase-update-to-latest-3.0.x.xml`（3.0.x 增量，新装取最新快照后应用，见 `api/src/main/java/org/openmrs/liquibase/ChangeLogVersionFinder.java`）：各表的「来源」行给出 liquibase 元素所在的文件与行号。
