# openmrs-core 表结构：就诊与观测

> 表由 Liquibase 管理：新装按最新时代快照 `liquibase-schema-only-2.9.x.xml` 一次建齐，再应用其后唯一的时代增量 3.0.x（含 1 张增量新建的表）；本文件逐列照录快照与增量的定义，由 `scripts/extract/health-openmrs.mjs` 从源码提取，不做概括。 [1]

> 基线：openmrs/openmrs-core @ 9119330（GitHub tarball 只读快照）。`路径:行号` 相对快照根目录。

本子域 14 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：照录 liquibase `<column name>`；列顺序就是建表顺序，3.0.x 增量追加的列排在表尾（ALTER TABLE 追加语义）。
- **增量新建的表**：`user_security_state` 不在快照里，由 3.0.x 增量迁移创建，来源直接指向增量文件的 createTable 段。
- **类型**：照录 XML 的 `type` 属性。这是 liquibase 的跨方言通用类型（`BOOLEAN`、`CLOB`、`TEXT`、`datetime(0)` 等），同一份 changelog 面向 MySQL 系/H2/PostgreSQL（updates 里有限定 `dbms="postgresql"` 的 changeset），实际落库类型由 liquibase 按方言转换，本清单不做方言转换。
- **约束与默认值**：主键、非空（`nullable="false"`）、唯一（内联 `unique="true"`）来自 `<constraints>`；默认值把 liquibase 的写法还原——`defaultValueComputed="NULL"` 写成默认 `NULL`，`defaultValueComputed="current_timestamp()"` 写成默认 `CURRENT_TIMESTAMP`，`defaultValueNumeric` / `defaultValueBoolean` / `defaultValue` 按字面照录。没有写「非空」的列即可空。
- **外键**：来自 `<addForeignKeyConstraint>`：快照的 448 个全部显式声明 onDelete 与 onUpdate，括号里写 onDelete（447 个 RESTRICT、1 个 CASCADE），onUpdate 非 RESTRICT 时补写在外键之后（8 个为 CASCADE）；3.0.x 增量的 3 个外键未声明行为，不写括号（MySQL 默认行为）。
- **索引**：名字来自 `<createIndex>`（468 个几乎全为单列索引，多数与同名外键配套；users 的两个登录索引来自 3.0.x 增量）与 4 个 `<addUniqueConstraint>`。列内联 `unique="true"` 是无名的唯一约束，只写「唯一」不进「索引」列。
- **来源**：建表列给 `<createTable>` 的行号范围；3.0.x 增量改过的表（13 张）在来源行末尾注明增补的位置与 changeset id。

## visit

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:3299-3332`（liquibase createTable（changeSet `1782825451946-123`）），16 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `visit_id` | `INT` | 主键；自增；非空 | — |
| `patient_id` | `INT` | 非空；外键 → `patient.patient_id`（RESTRICT） | `visit_patient_index` |
| `visit_type_id` | `INT` | 非空；外键 → `visit_type.visit_type_id`（RESTRICT） | `visit_type_fk` |
| `date_started` | `datetime(0)` | 非空 | — |
| `date_stopped` | `datetime(0)` | 默认 `NULL` | — |
| `indication_concept_id` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `visit_indication_concept_fk` |
| `location_id` | `INT` | 默认 `NULL`；外键 → `location.location_id`（RESTRICT） | `visit_location_fk` |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `visit_creator_fk` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `visit_changed_by_fk` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `voided` | `BOOLEAN` | 非空；默认 `false` | — |
| `voided_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `visit_voided_by_fk` |
| `date_voided` | `datetime(0)` | 默认 `NULL` | — |
| `void_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `visit_changed_by_fk`：列 `changed_by`。
- 索引 `visit_creator_fk`：列 `creator`。
- 索引 `visit_indication_concept_fk`：列 `indication_concept_id`。
- 索引 `visit_location_fk`：列 `location_id`。
- 索引 `visit_patient_index`：列 `patient_id`。
- 索引 `visit_type_fk`：列 `visit_type_id`。
- 索引 `visit_voided_by_fk`：列 `voided_by`。

## visit_type

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:3404-3429`（liquibase createTable（changeSet `1782825451946-126`）），12 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `visit_type_id` | `INT` | 主键；自增；非空 | — |
| `name` | `VARCHAR(255)` | 非空 | — |
| `description` | `VARCHAR(1024)` | — | — |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `visit_type_creator` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `visit_type_changed_by` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `retired` | `BOOLEAN` | 非空；默认 `false` | — |
| `retired_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `visit_type_retired_by` |
| `date_retired` | `datetime(0)` | 默认 `NULL` | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `visit_type_changed_by`：列 `changed_by`。
- 索引 `visit_type_creator`：列 `creator`。
- 索引 `visit_type_retired_by`：列 `retired_by`。

## visit_attribute

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:3335-3365`（liquibase createTable（changeSet `1782825451946-124`）），13 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `visit_attribute_id` | `INT` | 主键；自增；非空 | — |
| `visit_id` | `INT` | 非空；外键 → `visit.visit_id`（RESTRICT） | `visit_attribute_visit_fk` |
| `attribute_type_id` | `INT` | 非空；外键 → `visit_attribute_type.visit_attribute_type_id`（RESTRICT） | `visit_attribute_attribute_type_id_fk` |
| `value_reference` | `TEXT` | 非空 | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `visit_attribute_creator_fk` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `visit_attribute_changed_by_fk` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `voided` | `BOOLEAN` | 非空；默认 `false` | — |
| `voided_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `visit_attribute_voided_by_fk` |
| `date_voided` | `datetime(0)` | 默认 `NULL` | — |
| `void_reason` | `VARCHAR(255)` | — | — |

索引明细：

- 索引 `visit_attribute_attribute_type_id_fk`：列 `attribute_type_id`。
- 索引 `visit_attribute_changed_by_fk`：列 `changed_by`。
- 索引 `visit_attribute_creator_fk`：列 `creator`。
- 索引 `visit_attribute_visit_fk`：列 `visit_id`。
- 索引 `visit_attribute_voided_by_fk`：列 `voided_by`。

## visit_attribute_type

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:3368-3401`（liquibase createTable（changeSet `1782825451946-125`）），18 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `visit_attribute_type_id` | `INT` | 主键；自增；非空 | — |
| `name` | `VARCHAR(255)` | 非空 | — |
| `description` | `VARCHAR(1024)` | — | — |
| `datatype` | `VARCHAR(255)` | — | — |
| `datatype_config` | `TEXT` | — | — |
| `preferred_handler` | `VARCHAR(255)` | — | — |
| `handler_config` | `TEXT` | — | — |
| `min_occurs` | `INT` | 非空 | — |
| `max_occurs` | `INT` | 默认 `NULL` | — |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `visit_attribute_type_creator_fk` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `visit_attribute_type_changed_by_fk` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `retired` | `BOOLEAN` | 非空；默认 `false` | — |
| `retired_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `visit_attribute_type_retired_by_fk` |
| `date_retired` | `datetime(0)` | 默认 `NULL` | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `visit_attribute_type_changed_by_fk`：列 `changed_by`。
- 索引 `visit_attribute_type_creator_fk`：列 `creator`。
- 索引 `visit_attribute_type_retired_by_fk`：列 `retired_by`。

## encounter

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:963-996`（liquibase createTable（changeSet `1782825451946-37`）），16 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `encounter_id` | `INT` | 主键；自增；非空 | — |
| `encounter_type` | `INT` | 非空；外键 → `encounter_type.encounter_type_id`（RESTRICT） | `encounter_type_id` |
| `patient_id` | `INT` | 非空；默认 `0`；外键 → `patient.patient_id`（RESTRICT），onUpdate CASCADE | `encounter_patient` |
| `location_id` | `INT` | 默认 `NULL`；外键 → `location.location_id`（RESTRICT） | `encounter_location` |
| `form_id` | `INT` | 默认 `NULL`；外键 → `form.form_id`（RESTRICT） | `encounter_form` |
| `encounter_datetime` | `datetime(0)` | 非空 | `encounter_datetime_idx` |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `encounter_ibfk_1` |
| `date_created` | `datetime(0)` | 非空 | — |
| `voided` | `BOOLEAN` | 非空；默认 `false` | — |
| `voided_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_voided_encounter` |
| `date_voided` | `datetime(0)` | 默认 `NULL` | — |
| `void_reason` | `VARCHAR(255)` | — | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `encounter_changed_by` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `visit_id` | `INT` | 默认 `NULL`；外键 → `visit.visit_id`（RESTRICT） | `encounter_visit_id_fk` |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `encounter_changed_by`：列 `changed_by`。
- 索引 `encounter_datetime_idx`：列 `encounter_datetime`。
- 索引 `encounter_form`：列 `form_id`。
- 索引 `encounter_ibfk_1`：列 `creator`。
- 索引 `encounter_location`：列 `location_id`。
- 索引 `encounter_patient`：列 `patient_id`。
- 索引 `encounter_type_id`：列 `encounter_type`。
- 索引 `encounter_visit_id_fk`：列 `visit_id`。
- 索引 `user_who_voided_encounter`：列 `voided_by`。

## encounter_type

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:1101-1128`（liquibase createTable（changeSet `1782825451946-41`）），14 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `encounter_type_id` | `INT` | 主键；自增；非空 | — |
| `name` | `VARCHAR(50)` | 非空；唯一 | — |
| `description` | `TEXT` | — | — |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `user_who_created_type` |
| `date_created` | `datetime(0)` | 非空 | — |
| `retired` | `BOOLEAN` | 非空；默认 `false` | `encounter_type_retired_status` |
| `retired_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_retired_encounter_type` |
| `date_retired` | `datetime(0)` | 默认 `NULL` | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `edit_privilege` | `VARCHAR(255)` | 外键 → `privilege.privilege`（RESTRICT） | `privilege_which_can_edit_encounter_type` |
| `view_privilege` | `VARCHAR(255)` | 外键 → `privilege.privilege`（RESTRICT） | `privilege_which_can_view_encounter_type` |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `encounter_type_changed_by` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |

索引明细：

- 索引 `encounter_type_changed_by`：列 `changed_by`。
- 索引 `encounter_type_retired_status`：列 `retired`。
- 索引 `privilege_which_can_edit_encounter_type`：列 `edit_privilege`。
- 索引 `privilege_which_can_view_encounter_type`：列 `view_privilege`。
- 索引 `user_who_created_type`：列 `creator`。
- 索引 `user_who_retired_encounter_type`：列 `retired_by`。

## encounter_provider

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:1040-1070`（liquibase createTable（changeSet `1782825451946-39`）），13 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `encounter_provider_id` | `INT` | 主键；自增；非空 | — |
| `encounter_id` | `INT` | 非空；外键 → `encounter.encounter_id`（RESTRICT） | `encounter_id_fk` |
| `provider_id` | `INT` | 非空；外键 → `provider.provider_id`（RESTRICT） | `provider_id_fk` |
| `encounter_role_id` | `INT` | 非空；外键 → `encounter_role.encounter_role_id`（RESTRICT） | `encounter_role_id_fk` |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `encounter_provider_creator` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `encounter_provider_changed_by` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `voided` | `BOOLEAN` | 非空；默认 `false` | — |
| `date_voided` | `datetime(0)` | 默认 `NULL` | — |
| `voided_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `encounter_provider_voided_by` |
| `void_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `encounter_id_fk`：列 `encounter_id`。
- 索引 `encounter_provider_changed_by`：列 `changed_by`。
- 索引 `encounter_provider_creator`：列 `creator`。
- 索引 `encounter_provider_voided_by`：列 `voided_by`。
- 索引 `encounter_role_id_fk`：列 `encounter_role_id`。
- 索引 `provider_id_fk`：列 `provider_id`。

## encounter_role

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:1073-1098`（liquibase createTable（changeSet `1782825451946-40`）），12 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `encounter_role_id` | `INT` | 主键；自增；非空 | — |
| `name` | `VARCHAR(255)` | 非空；唯一 | — |
| `description` | `VARCHAR(1024)` | — | — |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `encounter_role_creator_fk` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `encounter_role_changed_by_fk` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `retired` | `BOOLEAN` | 非空；默认 `false` | — |
| `retired_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `encounter_role_retired_by_fk` |
| `date_retired` | `datetime(0)` | 默认 `NULL` | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `encounter_role_changed_by_fk`：列 `changed_by`。
- 索引 `encounter_role_creator_fk`：列 `creator`。
- 索引 `encounter_role_retired_by_fk`：列 `retired_by`。

## encounter_diagnosis

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:999-1037`（liquibase createTable（changeSet `1782825451946-38`）），19 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `diagnosis_id` | `INT` | 主键；自增；非空 | — |
| `diagnosis_coded` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `encounter_diagnosis_coded_fk` |
| `diagnosis_non_coded` | `VARCHAR(255)` | — | — |
| `diagnosis_coded_name` | `INT` | 默认 `NULL`；外键 → `concept_name.concept_name_id`（RESTRICT） | `encounter_diagnosis_coded_name_fk` |
| `encounter_id` | `INT` | 非空；外键 → `encounter.encounter_id`（RESTRICT） | `encounter_diagnosis_encounter_id_fk` |
| `patient_id` | `INT` | 非空；外键 → `patient.patient_id`（RESTRICT） | `encounter_diagnosis_patient_fk` |
| `condition_id` | `INT` | 默认 `NULL`；外键 → `conditions.condition_id`（RESTRICT） | `encounter_diagnosis_condition_id_fk` |
| `certainty` | `VARCHAR(255)` | 非空 | — |
| `dx_rank` | `INT` | 非空 | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `encounter_diagnosis_creator_fk` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `encounter_diagnosis_changed_by_fk` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `voided` | `BOOLEAN` | 非空；默认 `false` | — |
| `voided_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `encounter_diagnosis_voided_by_fk` |
| `date_voided` | `datetime(0)` | 默认 `NULL` | — |
| `void_reason` | `VARCHAR(255)` | — | — |
| `form_namespace_and_path` | `VARCHAR(255)` | — | — |

索引明细：

- 索引 `encounter_diagnosis_changed_by_fk`：列 `changed_by`。
- 索引 `encounter_diagnosis_coded_fk`：列 `diagnosis_coded`。
- 索引 `encounter_diagnosis_coded_name_fk`：列 `diagnosis_coded_name`。
- 索引 `encounter_diagnosis_condition_id_fk`：列 `condition_id`。
- 索引 `encounter_diagnosis_creator_fk`：列 `creator`。
- 索引 `encounter_diagnosis_encounter_id_fk`：列 `encounter_id`。
- 索引 `encounter_diagnosis_patient_fk`：列 `patient_id`。
- 索引 `encounter_diagnosis_voided_by_fk`：列 `voided_by`。

## diagnosis_attribute

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:783-813`（liquibase createTable（changeSet `1782825451946-31`）），13 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `diagnosis_attribute_id` | `INT` | 主键；自增；非空 | — |
| `diagnosis_id` | `INT` | 非空；外键 → `encounter_diagnosis.diagnosis_id`（RESTRICT） | `diagnosis_attribute_diagnosis_fk` |
| `attribute_type_id` | `INT` | 非空；外键 → `diagnosis_attribute_type.diagnosis_attribute_type_id`（RESTRICT） | `diagnosis_attribute_attribute_type_id_fk` |
| `value_reference` | `TEXT` | 非空 | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `diagnosis_attribute_creator_fk` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `diagnosis_attribute_changed_by_fk` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `voided` | `BOOLEAN` | 非空；默认 `false` | — |
| `voided_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `diagnosis_attribute_voided_by_fk` |
| `date_voided` | `datetime(0)` | 默认 `NULL` | — |
| `void_reason` | `VARCHAR(255)` | — | — |

索引明细：

- 索引 `diagnosis_attribute_attribute_type_id_fk`：列 `attribute_type_id`。
- 索引 `diagnosis_attribute_changed_by_fk`：列 `changed_by`。
- 索引 `diagnosis_attribute_creator_fk`：列 `creator`。
- 索引 `diagnosis_attribute_diagnosis_fk`：列 `diagnosis_id`。
- 索引 `diagnosis_attribute_voided_by_fk`：列 `voided_by`。

## diagnosis_attribute_type

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:816-849`（liquibase createTable（changeSet `1782825451946-32`）），18 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `diagnosis_attribute_type_id` | `INT` | 主键；自增；非空 | — |
| `name` | `VARCHAR(255)` | 非空；唯一 | — |
| `description` | `VARCHAR(1024)` | — | — |
| `datatype` | `VARCHAR(255)` | — | — |
| `datatype_config` | `TEXT` | — | — |
| `preferred_handler` | `VARCHAR(255)` | — | — |
| `handler_config` | `TEXT` | — | — |
| `min_occurs` | `INT` | 非空 | — |
| `max_occurs` | `INT` | 默认 `NULL` | — |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `diagnosis_attribute_type_creator_fk` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `diagnosis_attribute_type_changed_by_fk` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `retired` | `BOOLEAN` | 非空；默认 `false` | — |
| `retired_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `diagnosis_attribute_type_retired_by_fk` |
| `date_retired` | `datetime(0)` | 默认 `NULL` | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `diagnosis_attribute_type_changed_by_fk`：列 `changed_by`。
- 索引 `diagnosis_attribute_type_creator_fk`：列 `creator`。
- 索引 `diagnosis_attribute_type_retired_by_fk`：列 `retired_by`。

## obs

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:1716-1765`（liquibase createTable（changeSet `1782825451946-70`）），30 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `obs_id` | `INT` | 主键；自增；非空 | — |
| `person_id` | `INT` | 非空；外键 → `person.person_id`（RESTRICT），onUpdate CASCADE | `person_obs` |
| `concept_id` | `INT` | 非空；默认 `0`；外键 → `concept.concept_id`（RESTRICT） | `obs_concept` |
| `encounter_id` | `INT` | 默认 `NULL`；外键 → `encounter.encounter_id`（RESTRICT） | `encounter_observations` |
| `order_id` | `INT` | 默认 `NULL`；外键 → `orders.order_id`（RESTRICT） | `obs_order` |
| `obs_datetime` | `datetime(0)` | 非空 | `obs_datetime_idx` |
| `location_id` | `INT` | 默认 `NULL`；外键 → `location.location_id`（RESTRICT） | `obs_location` |
| `obs_group_id` | `INT` | 默认 `NULL`；外键 → `obs.obs_id`（RESTRICT） | `obs_grouping_id` |
| `accession_number` | `VARCHAR(255)` | — | — |
| `value_group_id` | `INT` | 默认 `NULL` | — |
| `value_coded` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `answer_concept` |
| `value_coded_name_id` | `INT` | 默认 `NULL`；外键 → `concept_name.concept_name_id`（RESTRICT） | `obs_name_of_coded_value` |
| `value_drug` | `INT` | 默认 `NULL`；外键 → `drug.drug_id`（RESTRICT） | `answer_concept_drug` |
| `value_datetime` | `datetime(0)` | 默认 `NULL` | — |
| `value_numeric` | `DOUBLE` | 默认 `NULL` | — |
| `value_modifier` | `VARCHAR(2)` | — | — |
| `value_text` | `TEXT` | — | — |
| `value_complex` | `VARCHAR(1000)` | — | — |
| `comments` | `VARCHAR(255)` | — | — |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `obs_enterer` |
| `date_created` | `datetime(0)` | 非空 | — |
| `voided` | `BOOLEAN` | 非空；默认 `false` | — |
| `voided_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_voided_obs` |
| `date_voided` | `datetime(0)` | 默认 `NULL` | — |
| `void_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `previous_version` | `INT` | 默认 `NULL`；外键 → `obs.obs_id`（RESTRICT） | `previous_version` |
| `form_namespace_and_path` | `VARCHAR(255)` | — | — |
| `status` | `VARCHAR(16)` | 非空；默认 `FINAL` | — |
| `interpretation` | `VARCHAR(32)` | — | — |

索引明细：

- 索引 `answer_concept`：列 `value_coded`。
- 索引 `answer_concept_drug`：列 `value_drug`。
- 索引 `encounter_observations`：列 `encounter_id`。
- 索引 `obs_concept`：列 `concept_id`。
- 索引 `obs_datetime_idx`：列 `obs_datetime`。
- 索引 `obs_enterer`：列 `creator`。
- 索引 `obs_grouping_id`：列 `obs_group_id`。
- 索引 `obs_location`：列 `location_id`。
- 索引 `obs_name_of_coded_value`：列 `value_coded_name_id`。
- 索引 `obs_order`：列 `order_id`。
- 索引 `person_obs`：列 `person_id`。
- 索引 `previous_version`：列 `previous_version`。
- 索引 `user_who_voided_obs`：列 `voided_by`。

## obs_reference_range

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:1768-1784`（liquibase createTable（changeSet `1782825451946-71`）），9 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `obs_reference_range_id` | `INT` | 主键；自增；非空 | — |
| `obs_id` | `INT` | 非空；唯一；外键 → `obs.obs_id`（RESTRICT） | — |
| `hi_absolute` | `DOUBLE` | 默认 `NULL` | — |
| `hi_critical` | `DOUBLE` | 默认 `NULL` | — |
| `hi_normal` | `DOUBLE` | 默认 `NULL` | — |
| `low_absolute` | `DOUBLE` | 默认 `NULL` | — |
| `low_critical` | `DOUBLE` | 默认 `NULL` | — |
| `low_normal` | `DOUBLE` | 默认 `NULL` | — |
| `uuid` | `CHAR(38)` | 唯一 | — |

## note

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:1626-1650`（liquibase createTable（changeSet `1782825451946-66`）），13 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `note_id` | `INT` | 主键；非空；默认 `0` | — |
| `note_type` | `VARCHAR(50)` | — | — |
| `patient_id` | `INT` | 默认 `NULL`；外键 → `patient.patient_id`（RESTRICT），onUpdate CASCADE | `patient_note` |
| `obs_id` | `INT` | 默认 `NULL`；外键 → `obs.obs_id`（RESTRICT） | `obs_note` |
| `encounter_id` | `INT` | 默认 `NULL`；外键 → `encounter.encounter_id`（RESTRICT） | `encounter_note` |
| `text` | `TEXT` | 非空 | — |
| `priority` | `INT` | 默认 `NULL` | — |
| `parent` | `INT` | 默认 `NULL`；外键 → `note.note_id`（RESTRICT） | `note_hierarchy` |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `user_who_created_note` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_changed_note` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `encounter_note`：列 `encounter_id`。
- 索引 `note_hierarchy`：列 `parent`。
- 索引 `obs_note`：列 `obs_id`。
- 索引 `patient_note`：列 `patient_id`。
- 索引 `user_who_changed_note`：列 `changed_by`。
- 索引 `user_who_created_note`：列 `creator`。

## 来源

- [1] [oss] openmrs/openmrs-core（MPL-2.0）commit `9119330` 的 `api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml`（全部建表）与 `api/src/main/resources/org/openmrs/liquibase/updates/liquibase-update-to-latest-3.0.x.xml`（3.0.x 增量，新装取最新快照后应用，见 `api/src/main/java/org/openmrs/liquibase/ChangeLogVersionFinder.java`）：各表的「来源」行给出 liquibase 元素所在的文件与行号。
