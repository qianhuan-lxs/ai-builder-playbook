# openmrs-core 表结构：医嘱与发药

> 表由 Liquibase 管理：新装按最新时代快照 `liquibase-schema-only-2.9.x.xml` 一次建齐，再应用其后唯一的时代增量 3.0.x（含 1 张增量新建的表）；本文件逐列照录快照与增量的定义，由 `scripts/extract/health-openmrs.mjs` 从源码提取，不做概括。 [1]

> 基线：openmrs/openmrs-core @ 9119330（GitHub tarball 只读快照）。`路径:行号` 相对快照根目录。

本子域 21 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：照录 liquibase `<column name>`；列顺序就是建表顺序，3.0.x 增量追加的列排在表尾（ALTER TABLE 追加语义）。
- **增量新建的表**：`user_security_state` 不在快照里，由 3.0.x 增量迁移创建，来源直接指向增量文件的 createTable 段。
- **类型**：照录 XML 的 `type` 属性。这是 liquibase 的跨方言通用类型（`BOOLEAN`、`CLOB`、`TEXT`、`datetime(0)` 等），同一份 changelog 面向 MySQL 系/H2/PostgreSQL（updates 里有限定 `dbms="postgresql"` 的 changeset），实际落库类型由 liquibase 按方言转换，本清单不做方言转换。
- **约束与默认值**：主键、非空（`nullable="false"`）、唯一（内联 `unique="true"`）来自 `<constraints>`；默认值把 liquibase 的写法还原——`defaultValueComputed="NULL"` 写成默认 `NULL`，`defaultValueComputed="current_timestamp()"` 写成默认 `CURRENT_TIMESTAMP`，`defaultValueNumeric` / `defaultValueBoolean` / `defaultValue` 按字面照录。没有写「非空」的列即可空。
- **外键**：来自 `<addForeignKeyConstraint>`：快照的 448 个全部显式声明 onDelete 与 onUpdate，括号里写 onDelete（447 个 RESTRICT、1 个 CASCADE），onUpdate 非 RESTRICT 时补写在外键之后（8 个为 CASCADE）；3.0.x 增量的 3 个外键未声明行为，不写括号（MySQL 默认行为）。
- **索引**：名字来自 `<createIndex>`（468 个几乎全为单列索引，多数与同名外键配套；users 的两个登录索引来自 3.0.x 增量）与 4 个 `<addUniqueConstraint>`。列内联 `unique="true"` 是无名的唯一约束，只写「唯一」不进「索引」列。
- **来源**：建表列给 `<createTable>` 的行号范围；3.0.x 增量改过的表（13 张）在来源行末尾注明增补的位置与 changeset id。

## orders

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:2168-2229`（liquibase createTable（changeSet `1782825451946-84`）），34 列。3.0.x 增量在其后改动本表，列清单已并入：`api/src/main/resources/org/openmrs/liquibase/updates/liquibase-update-to-latest-3.0.x.xml:116-119`（TRUNK-5881-2026-01-22，追加列 date_changed、changed_by）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `order_id` | `INT` | 主键；自增；非空 | — |
| `order_type_id` | `INT` | 非空；默认 `0`；外键 → `order_type.order_type_id`（RESTRICT） | `type_of_order` |
| `concept_id` | `INT` | 非空；默认 `0` | — |
| `orderer` | `INT` | 非空；外键 → `provider.provider_id`（RESTRICT） | `fk_orderer_provider` |
| `encounter_id` | `INT` | 非空；外键 → `encounter.encounter_id`（RESTRICT） | `orders_in_encounter` |
| `instructions` | `TEXT` | — | — |
| `date_activated` | `datetime(0)` | 默认 `NULL` | — |
| `auto_expire_date` | `datetime(0)` | 默认 `NULL` | — |
| `date_stopped` | `datetime(0)` | 默认 `NULL` | — |
| `order_reason` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `discontinued_because` |
| `order_reason_non_coded` | `VARCHAR(255)` | — | — |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `order_creator` |
| `date_created` | `datetime(0)` | 非空 | — |
| `voided` | `BOOLEAN` | 非空；默认 `false` | — |
| `voided_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_voided_order` |
| `date_voided` | `datetime(0)` | 默认 `NULL` | — |
| `void_reason` | `VARCHAR(255)` | — | — |
| `patient_id` | `INT` | 非空；外键 → `patient.patient_id`（RESTRICT），onUpdate CASCADE | `order_for_patient` |
| `accession_number` | `VARCHAR(255)` | — | `orders_accession_number` |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `urgency` | `VARCHAR(50)` | 非空；默认 `ROUTINE` | — |
| `order_number` | `VARCHAR(50)` | 非空 | `orders_order_number` |
| `previous_order_id` | `INT` | 默认 `NULL`；外键 → `orders.order_id`（RESTRICT） | `previous_order_id_order_id` |
| `order_action` | `VARCHAR(50)` | 非空 | — |
| `comment_to_fulfiller` | `VARCHAR(1024)` | — | — |
| `care_setting` | `INT` | 非空；外键 → `care_setting.care_setting_id`（RESTRICT） | `orders_care_setting` |
| `scheduled_date` | `datetime(0)` | 默认 `NULL` | — |
| `order_group_id` | `INT` | 默认 `NULL`；外键 → `order_group.order_group_id`（RESTRICT） | `orders_order_group_id_fk` |
| `sort_weight` | `DOUBLE` | 默认 `NULL` | — |
| `fulfiller_comment` | `VARCHAR(1024)` | — | — |
| `fulfiller_status` | `VARCHAR(50)` | — | — |
| `form_namespace_and_path` | `VARCHAR(255)` | — | — |
| `date_changed` | `datetime` | — | — |
| `changed_by` | `int` | — | — |

索引明细：

- 索引 `discontinued_because`：列 `order_reason`。
- 索引 `fk_orderer_provider`：列 `orderer`。
- 索引 `order_creator`：列 `creator`。
- 索引 `order_for_patient`：列 `patient_id`。
- 索引 `orders_accession_number`：列 `accession_number`。
- 索引 `orders_care_setting`：列 `care_setting`。
- 索引 `orders_in_encounter`：列 `encounter_id`。
- 索引 `orders_order_group_id_fk`：列 `order_group_id`。
- 索引 `orders_order_number`：列 `order_number`。
- 索引 `previous_order_id_order_id`：列 `previous_order_id`。
- 索引 `type_of_order`：列 `order_type_id`。
- 索引 `user_who_voided_order`：列 `voided_by`。

## drug_order

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:904-927`（liquibase createTable（changeSet `1782825451946-35`）），18 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `order_id` | `INT` | 主键；非空；默认 `0`；外键 → `orders.order_id`（RESTRICT） | — |
| `drug_inventory_id` | `INT` | 默认 `NULL`；外键 → `drug.drug_id`（RESTRICT） | `inventory_item` |
| `dose` | `DOUBLE` | 默认 `NULL` | — |
| `as_needed` | `BOOLEAN` | 默认 `false` | — |
| `dosing_type` | `VARCHAR(255)` | — | — |
| `quantity` | `DOUBLE` | 默认 `NULL` | — |
| `as_needed_condition` | `VARCHAR(255)` | — | — |
| `num_refills` | `INT` | 默认 `NULL` | — |
| `dosing_instructions` | `TEXT` | — | — |
| `duration` | `INT` | 默认 `NULL` | — |
| `duration_units` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `drug_order_duration_units_fk` |
| `quantity_units` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `drug_order_quantity_units` |
| `route` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `drug_order_route_fk` |
| `dose_units` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `drug_order_dose_units` |
| `frequency` | `INT` | 默认 `NULL`；外键 → `order_frequency.order_frequency_id`（RESTRICT） | `drug_order_frequency_fk` |
| `brand_name` | `VARCHAR(255)` | — | — |
| `dispense_as_written` | `BOOLEAN` | 非空；默认 `false` | — |
| `drug_non_coded` | `VARCHAR(255)` | — | — |

索引明细：

- 索引 `drug_order_dose_units`：列 `dose_units`。
- 索引 `drug_order_duration_units_fk`：列 `duration_units`。
- 索引 `drug_order_frequency_fk`：列 `frequency`。
- 索引 `drug_order_quantity_units`：列 `quantity_units`。
- 索引 `drug_order_route_fk`：列 `route`。
- 索引 `inventory_item`：列 `drug_inventory_id`。

## test_order

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:3226-3236`（liquibase createTable（changeSet `1782825451946-119`）），7 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `order_id` | `INT` | 主键；非空；默认 `0`；外键 → `orders.order_id`（RESTRICT） | — |
| `specimen_source` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `test_order_specimen_source_fk` |
| `laterality` | `VARCHAR(20)` | — | — |
| `clinical_history` | `TEXT` | — | — |
| `frequency` | `INT` | 默认 `NULL`；外键 → `order_frequency.order_frequency_id`（RESTRICT） | `test_order_frequency_fk` |
| `number_of_repeats` | `INT` | 默认 `NULL` | — |
| `location` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `test_order_location_fk` |

索引明细：

- 索引 `test_order_frequency_fk`：列 `frequency`。
- 索引 `test_order_location_fk`：列 `location`。
- 索引 `test_order_specimen_source_fk`：列 `specimen_source`。

## referral_order

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:2957-2967`（liquibase createTable（changeSet `1782825451946-107`）），7 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `order_id` | `INT` | 主键；自增；非空；外键 → `orders.order_id`（RESTRICT） | — |
| `specimen_source` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `referral_order_specimen_source_index` |
| `laterality` | `VARCHAR(20)` | — | — |
| `clinical_history` | `TEXT` | — | — |
| `frequency` | `INT` | 默认 `NULL`；外键 → `order_frequency.order_frequency_id`（RESTRICT） | `referral_order_frequency_index` |
| `number_of_repeats` | `INT` | 默认 `NULL` | — |
| `location` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `referral_order_location_fk` |

索引明细：

- 索引 `referral_order_frequency_index`：列 `frequency`。
- 索引 `referral_order_location_fk`：列 `location`。
- 索引 `referral_order_specimen_source_index`：列 `specimen_source`。

## order_type

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:2126-2155`（liquibase createTable（changeSet `1782825451946-82`）），14 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `order_type_id` | `INT` | 主键；自增；非空 | — |
| `name` | `VARCHAR(255)` | 非空；唯一 | — |
| `description` | `TEXT` | — | — |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `type_created_by` |
| `date_created` | `datetime(0)` | 非空 | — |
| `retired` | `BOOLEAN` | 非空；默认 `false` | `order_type_retired_status` |
| `retired_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_retired_order_type` |
| `date_retired` | `datetime(0)` | 默认 `NULL` | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `java_class_name` | `VARCHAR(255)` | 非空 | — |
| `parent` | `INT` | 默认 `NULL`；外键 → `order_type.order_type_id`（RESTRICT） | `order_type_parent_order_type` |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `order_type_changed_by` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |

索引明细：

- 索引 `order_type_changed_by`：列 `changed_by`。
- 索引 `order_type_parent_order_type`：列 `parent`。
- 索引 `order_type_retired_status`：列 `retired`。
- 索引 `type_created_by`：列 `creator`。
- 索引 `user_who_retired_order_type`：列 `retired_by`。

## order_type_class_map

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:2158-2165`（liquibase createTable（changeSet `1782825451946-83`）），2 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `order_type_id` | `INT` | 主键；非空；外键 → `order_type.order_type_id`（RESTRICT） | — |
| `concept_class_id` | `INT` | 主键；非空；唯一；外键 → `concept_class.concept_class_id`（RESTRICT） | — |

索引明细：

- 主键（复合）：`order_type_id`、`concept_class_id`。

## order_frequency

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:1856-1881`（liquibase createTable（changeSet `1782825451946-74`）），14 列。3.0.x 增量在其后改动本表，列清单已并入：`api/src/main/resources/org/openmrs/liquibase/updates/liquibase-update-to-latest-3.0.x.xml:155-158`（TRUNK-5819-2026-02-24，追加列 name、description）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `order_frequency_id` | `INT` | 主键；自增；非空 | — |
| `concept_id` | `INT` | 非空；唯一；外键 → `concept.concept_id`（RESTRICT） | — |
| `frequency_per_day` | `DOUBLE` | 默认 `NULL` | — |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `order_frequency_creator_fk` |
| `date_created` | `datetime(0)` | 非空 | — |
| `retired` | `BOOLEAN` | 非空；默认 `false` | — |
| `retired_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `order_frequency_retired_by_fk` |
| `date_retired` | `datetime(0)` | 默认 `NULL` | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `order_frequency_changed_by_fk` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `name` | `varchar(255)` | — | — |
| `description` | `varchar(255)` | — | — |

索引明细：

- 索引 `order_frequency_changed_by_fk`：列 `changed_by`。
- 索引 `order_frequency_creator_fk`：列 `creator`。
- 索引 `order_frequency_retired_by_fk`：列 `retired_by`。

## order_group

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:1884-1915`（liquibase createTable（changeSet `1782825451946-75`）），16 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `order_group_id` | `INT` | 主键；自增；非空 | — |
| `order_set_id` | `INT` | 默认 `NULL`；外键 → `order_set.order_set_id`（RESTRICT） | `order_group_set_id_fk` |
| `patient_id` | `INT` | 非空；外键 → `patient.patient_id`（RESTRICT） | `order_group_patient_id_fk` |
| `encounter_id` | `INT` | 非空；外键 → `encounter.encounter_id`（RESTRICT） | `order_group_encounter_id_fk` |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `order_group_creator_fk` |
| `date_created` | `datetime(0)` | 非空 | — |
| `voided` | `BOOLEAN` | 非空；默认 `false` | — |
| `voided_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `order_group_voided_by_fk` |
| `date_voided` | `datetime(0)` | 默认 `NULL` | — |
| `void_reason` | `VARCHAR(255)` | — | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `order_group_changed_by_fk` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `order_group_reason` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `order_group_order_group_reason_fk` |
| `parent_order_group` | `INT` | 默认 `NULL`；外键 → `order_group.order_group_id`（RESTRICT） | `order_group_parent_order_group_fk` |
| `previous_order_group` | `INT` | 默认 `NULL`；外键 → `order_group.order_group_id`（RESTRICT） | `order_group_previous_order_group_fk` |

索引明细：

- 索引 `order_group_changed_by_fk`：列 `changed_by`。
- 索引 `order_group_creator_fk`：列 `creator`。
- 索引 `order_group_encounter_id_fk`：列 `encounter_id`。
- 索引 `order_group_order_group_reason_fk`：列 `order_group_reason`。
- 索引 `order_group_parent_order_group_fk`：列 `parent_order_group`。
- 索引 `order_group_patient_id_fk`：列 `patient_id`。
- 索引 `order_group_previous_order_group_fk`：列 `previous_order_group`。
- 索引 `order_group_set_id_fk`：列 `order_set_id`。
- 索引 `order_group_voided_by_fk`：列 `voided_by`。

## order_group_attribute

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:1918-1948`（liquibase createTable（changeSet `1782825451946-76`）），13 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `order_group_attribute_id` | `INT` | 主键；自增；非空 | — |
| `order_group_id` | `INT` | 非空；外键 → `order_group.order_group_id`（RESTRICT） | `order_group_attribute_order_group_fk` |
| `attribute_type_id` | `INT` | 非空；外键 → `order_group_attribute_type.order_group_attribute_type_id`（RESTRICT） | `order_group_attribute_attribute_type_id_fk` |
| `value_reference` | `TEXT` | 非空 | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `order_group_attribute_creator_fk` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `order_group_attribute_changed_by_fk` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `voided` | `BOOLEAN` | 非空；默认 `false` | — |
| `voided_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `order_group_attribute_voided_by_fk` |
| `date_voided` | `datetime(0)` | 默认 `NULL` | — |
| `void_reason` | `VARCHAR(255)` | — | — |

索引明细：

- 索引 `order_group_attribute_attribute_type_id_fk`：列 `attribute_type_id`。
- 索引 `order_group_attribute_changed_by_fk`：列 `changed_by`。
- 索引 `order_group_attribute_creator_fk`：列 `creator`。
- 索引 `order_group_attribute_order_group_fk`：列 `order_group_id`。
- 索引 `order_group_attribute_voided_by_fk`：列 `voided_by`。

## order_group_attribute_type

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:1951-1984`（liquibase createTable（changeSet `1782825451946-77`）），18 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `order_group_attribute_type_id` | `INT` | 主键；自增；非空 | — |
| `name` | `VARCHAR(255)` | 非空；唯一 | — |
| `description` | `VARCHAR(1024)` | — | — |
| `datatype` | `VARCHAR(255)` | — | — |
| `datatype_config` | `TEXT` | — | — |
| `preferred_handler` | `VARCHAR(255)` | — | — |
| `handler_config` | `TEXT` | — | — |
| `min_occurs` | `INT` | 非空 | — |
| `max_occurs` | `INT` | 默认 `NULL` | — |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `order_group_attribute_type_creator_fk` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `order_group_attribute_type_changed_by_fk` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `retired` | `BOOLEAN` | 非空；默认 `false` | — |
| `retired_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `order_group_attribute_type_retired_by_fk` |
| `date_retired` | `datetime(0)` | 默认 `NULL` | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `order_group_attribute_type_changed_by_fk`：列 `changed_by`。
- 索引 `order_group_attribute_type_creator_fk`：列 `creator`。
- 索引 `order_group_attribute_type_retired_by_fk`：列 `retired_by`。

## order_set

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:1987-2016`（liquibase createTable（changeSet `1782825451946-78`）），14 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `order_set_id` | `INT` | 主键；自增；非空 | — |
| `operator` | `VARCHAR(50)` | 非空 | — |
| `name` | `VARCHAR(255)` | 非空 | — |
| `description` | `VARCHAR(1000)` | — | — |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `order_set_creator_fk` |
| `date_created` | `datetime(0)` | 非空 | — |
| `retired` | `BOOLEAN` | 非空；默认 `false` | — |
| `retired_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `order_set_retired_by_fk` |
| `date_retired` | `datetime(0)` | 默认 `NULL` | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `order_set_changed_by_fk` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `category` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `category_order_set_fk` |

索引明细：

- 索引 `category_order_set_fk`：列 `category`。
- 索引 `order_set_changed_by_fk`：列 `changed_by`。
- 索引 `order_set_creator_fk`：列 `creator`。
- 索引 `order_set_retired_by_fk`：列 `retired_by`。

## order_set_member

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:2088-2123`（liquibase createTable（changeSet `1782825451946-81`）），16 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `order_set_member_id` | `INT` | 主键；自增；非空 | — |
| `order_type` | `INT` | 非空；外键 → `order_type.order_type_id`（RESTRICT） | `order_set_member_order_type_fk` |
| `order_template` | `TEXT` | — | — |
| `order_template_type` | `VARCHAR(1024)` | — | — |
| `order_set_id` | `INT` | 非空；外键 → `order_set.order_set_id`（RESTRICT） | `order_set_member_order_set_id_fk` |
| `sequence_number` | `INT` | 非空 | — |
| `concept_id` | `INT` | 非空；外键 → `concept.concept_id`（RESTRICT） | `order_set_member_concept_id_fk` |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `order_set_member_creator_fk` |
| `date_created` | `datetime(0)` | 非空 | — |
| `retired` | `BOOLEAN` | 非空；默认 `false` | — |
| `retired_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `order_set_member_retired_by_fk` |
| `date_retired` | `datetime(0)` | 默认 `NULL` | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `order_set_member_changed_by_fk` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `order_set_member_changed_by_fk`：列 `changed_by`。
- 索引 `order_set_member_concept_id_fk`：列 `concept_id`。
- 索引 `order_set_member_creator_fk`：列 `creator`。
- 索引 `order_set_member_order_set_id_fk`：列 `order_set_id`。
- 索引 `order_set_member_order_type_fk`：列 `order_type`。
- 索引 `order_set_member_retired_by_fk`：列 `retired_by`。

## order_set_attribute

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:2019-2049`（liquibase createTable（changeSet `1782825451946-79`）），13 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `order_set_attribute_id` | `INT` | 主键；自增；非空 | — |
| `order_set_id` | `INT` | 非空；外键 → `order_set.order_set_id`（RESTRICT） | `order_set_attribute_order_set_fk` |
| `attribute_type_id` | `INT` | 非空；外键 → `order_set_attribute_type.order_set_attribute_type_id`（RESTRICT） | `order_set_attribute_attribute_type_id_fk` |
| `value_reference` | `TEXT` | 非空 | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `order_set_attribute_creator_fk` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `order_set_attribute_changed_by_fk` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `voided` | `BOOLEAN` | 非空；默认 `false` | — |
| `voided_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `order_set_attribute_voided_by_fk` |
| `date_voided` | `datetime(0)` | 默认 `NULL` | — |
| `void_reason` | `VARCHAR(255)` | — | — |

索引明细：

- 索引 `order_set_attribute_attribute_type_id_fk`：列 `attribute_type_id`。
- 索引 `order_set_attribute_changed_by_fk`：列 `changed_by`。
- 索引 `order_set_attribute_creator_fk`：列 `creator`。
- 索引 `order_set_attribute_order_set_fk`：列 `order_set_id`。
- 索引 `order_set_attribute_voided_by_fk`：列 `voided_by`。

## order_set_attribute_type

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:2052-2085`（liquibase createTable（changeSet `1782825451946-80`）），18 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `order_set_attribute_type_id` | `INT` | 主键；自增；非空 | — |
| `name` | `VARCHAR(255)` | 非空；唯一 | — |
| `description` | `VARCHAR(1024)` | — | — |
| `datatype` | `VARCHAR(255)` | — | — |
| `datatype_config` | `TEXT` | — | — |
| `preferred_handler` | `VARCHAR(255)` | — | — |
| `handler_config` | `TEXT` | — | — |
| `min_occurs` | `INT` | 非空 | — |
| `max_occurs` | `INT` | 默认 `NULL` | — |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `order_set_attribute_type_creator_fk` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `order_set_attribute_type_changed_by_fk` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `retired` | `BOOLEAN` | 非空；默认 `false` | — |
| `retired_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `order_set_attribute_type_retired_by_fk` |
| `date_retired` | `datetime(0)` | 默认 `NULL` | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `order_set_attribute_type_changed_by_fk`：列 `changed_by`。
- 索引 `order_set_attribute_type_creator_fk`：列 `creator`。
- 索引 `order_set_attribute_type_retired_by_fk`：列 `retired_by`。

## order_attribute

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:1787-1817`（liquibase createTable（changeSet `1782825451946-72`）），13 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `order_attribute_id` | `INT` | 主键；自增；非空 | — |
| `order_id` | `INT` | 非空；外键 → `orders.order_id`（RESTRICT） | `order_attribute_order_fk` |
| `attribute_type_id` | `INT` | 非空；外键 → `order_attribute_type.order_attribute_type_id`（RESTRICT） | `order_attribute_attribute_type_id_fk` |
| `value_reference` | `TEXT` | 非空 | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `order_attribute_creator_fk` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `order_attribute_changed_by_fk` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `voided` | `BOOLEAN` | 非空；默认 `false` | — |
| `voided_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `order_attribute_voided_by_fk` |
| `date_voided` | `datetime(0)` | 默认 `NULL` | — |
| `void_reason` | `VARCHAR(255)` | — | — |

索引明细：

- 索引 `order_attribute_attribute_type_id_fk`：列 `attribute_type_id`。
- 索引 `order_attribute_changed_by_fk`：列 `changed_by`。
- 索引 `order_attribute_creator_fk`：列 `creator`。
- 索引 `order_attribute_order_fk`：列 `order_id`。
- 索引 `order_attribute_voided_by_fk`：列 `voided_by`。

## order_attribute_type

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:1820-1853`（liquibase createTable（changeSet `1782825451946-73`）），18 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `order_attribute_type_id` | `INT` | 主键；自增；非空 | — |
| `name` | `VARCHAR(255)` | 非空；唯一 | — |
| `description` | `VARCHAR(1024)` | — | — |
| `datatype` | `VARCHAR(255)` | — | — |
| `datatype_config` | `TEXT` | — | — |
| `preferred_handler` | `VARCHAR(255)` | — | — |
| `handler_config` | `TEXT` | — | — |
| `min_occurs` | `INT` | 非空 | — |
| `max_occurs` | `INT` | 默认 `NULL` | — |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `order_attribute_type_creator_fk` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `order_attribute_type_changed_by_fk` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `retired` | `BOOLEAN` | 非空；默认 `false` | — |
| `retired_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `order_attribute_type_retired_by_fk` |
| `date_retired` | `datetime(0)` | 默认 `NULL` | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `order_attribute_type_changed_by_fk`：列 `changed_by`。
- 索引 `order_attribute_type_creator_fk`：列 `creator`。
- 索引 `order_attribute_type_retired_by_fk`：列 `retired_by`。

## care_setting

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:67-95`（liquibase createTable（changeSet `1782825451946-3`）），13 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `care_setting_id` | `INT` | 主键；自增；非空 | — |
| `name` | `VARCHAR(255)` | 非空；唯一 | — |
| `description` | `VARCHAR(255)` | — | — |
| `care_setting_type` | `VARCHAR(50)` | 非空 | — |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `care_setting_creator` |
| `date_created` | `datetime(0)` | 非空 | — |
| `retired` | `BOOLEAN` | 非空；默认 `false` | — |
| `retired_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `care_setting_retired_by` |
| `date_retired` | `datetime(0)` | 默认 `NULL` | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `care_setting_changed_by` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `care_setting_changed_by`：列 `changed_by`。
- 索引 `care_setting_creator`：列 `creator`。
- 索引 `care_setting_retired_by`：列 `retired_by`。

## drug

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:852-886`（liquibase createTable（changeSet `1782825451946-33`）），20 列。3.0.x 增量在其后改动本表，列清单已并入：`api/src/main/resources/org/openmrs/liquibase/updates/liquibase-update-to-latest-3.0.x.xml:51-53`（TRUNK-5749-2025-08-20，追加列 description）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `drug_id` | `INT` | 主键；自增；非空 | — |
| `concept_id` | `INT` | 非空；默认 `0`；外键 → `concept.concept_id`（RESTRICT） | `primary_drug_concept` |
| `name` | `VARCHAR(255)` | — | — |
| `combination` | `BOOLEAN` | 非空；默认 `false` | — |
| `dosage_form` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `dosage_form_concept` |
| `maximum_daily_dose` | `DOUBLE` | 默认 `NULL` | — |
| `minimum_daily_dose` | `DOUBLE` | 默认 `NULL` | — |
| `route` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `route_concept` |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `drug_creator` |
| `date_created` | `datetime(0)` | 非空 | — |
| `retired` | `BOOLEAN` | 非空；默认 `false` | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `drug_changed_by` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `retired_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `drug_retired_by` |
| `date_retired` | `datetime(0)` | 默认 `NULL` | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `strength` | `VARCHAR(255)` | — | — |
| `dose_limit_units` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `drug_dose_limit_units_fk` |
| `description` | `VARCHAR(255)` | — | — |

索引明细：

- 索引 `dosage_form_concept`：列 `dosage_form`。
- 索引 `drug_changed_by`：列 `changed_by`。
- 索引 `drug_creator`：列 `creator`。
- 索引 `drug_dose_limit_units_fk`：列 `dose_limit_units`。
- 索引 `drug_retired_by`：列 `retired_by`。
- 索引 `primary_drug_concept`：列 `concept_id`。
- 索引 `route_concept`：列 `route`。

## drug_ingredient

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:889-901`（liquibase createTable（changeSet `1782825451946-34`）），5 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `drug_id` | `INT` | 主键；非空；外键 → `drug.drug_id`（RESTRICT） | — |
| `ingredient_id` | `INT` | 主键；非空；外键 → `concept.concept_id`（RESTRICT） | `drug_ingredient_ingredient_id_fk` |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `strength` | `DOUBLE` | 默认 `NULL` | — |
| `units` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `drug_ingredient_units_fk` |

索引明细：

- 主键（复合）：`drug_id`、`ingredient_id`。
- 索引 `drug_ingredient_ingredient_id_fk`：列 `ingredient_id`。
- 索引 `drug_ingredient_units_fk`：列 `units`。

## drug_reference_map

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:930-960`（liquibase createTable（changeSet `1782825451946-36`）），13 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `drug_reference_map_id` | `INT` | 主键；自增；非空 | — |
| `drug_id` | `INT` | 非空；外键 → `drug.drug_id`（RESTRICT） | `drug_for_drug_reference_map` |
| `term_id` | `INT` | 非空；外键 → `concept_reference_term.concept_reference_term_id`（RESTRICT） | `concept_reference_term_for_drug_reference_map` |
| `concept_map_type` | `INT` | 非空；外键 → `concept_map_type.concept_map_type_id`（RESTRICT） | `concept_map_type_for_drug_reference_map` |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `drug_reference_map_creator` |
| `date_created` | `datetime(0)` | 非空 | — |
| `retired` | `BOOLEAN` | 非空；默认 `false` | — |
| `retired_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_retired_drug_reference_map` |
| `date_retired` | `datetime(0)` | 默认 `NULL` | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_changed_drug_reference_map` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `concept_map_type_for_drug_reference_map`：列 `concept_map_type`。
- 索引 `concept_reference_term_for_drug_reference_map`：列 `term_id`。
- 索引 `drug_for_drug_reference_map`：列 `drug_id`。
- 索引 `drug_reference_map_creator`：列 `creator`。
- 索引 `user_who_changed_drug_reference_map`：列 `changed_by`。
- 索引 `user_who_retired_drug_reference_map`：列 `retired_by`。

## medication_dispense

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:1572-1623`（liquibase createTable（changeSet `1782825451946-65`）），34 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `medication_dispense_id` | `INT` | 主键；自增；非空 | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `patient_id` | `INT` | 非空；外键 → `patient.patient_id`（RESTRICT） | `medication_dispense_patient_fk` |
| `encounter_id` | `INT` | 默认 `NULL`；外键 → `encounter.encounter_id`（RESTRICT） | `medication_dispense_encounter_fk` |
| `concept` | `INT` | 非空；外键 → `concept.concept_id`（RESTRICT） | `medication_dispense_concept_fk` |
| `drug_id` | `INT` | 默认 `NULL`；外键 → `drug.drug_id`（RESTRICT） | `medication_dispense_drug_fk` |
| `location_id` | `INT` | 默认 `NULL`；外键 → `location.location_id`（RESTRICT） | `medication_dispense_location_fk` |
| `dispenser` | `INT` | 默认 `NULL`；外键 → `provider.provider_id`（RESTRICT） | `medication_dispense_dispenser_fk` |
| `drug_order_id` | `INT` | 默认 `NULL`；外键 → `drug_order.order_id`（RESTRICT） | `medication_dispense_drug_order_fk` |
| `status` | `INT` | 非空；外键 → `concept.concept_id`（RESTRICT） | `medication_dispense_status_fk` |
| `status_reason` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `medication_dispense_status_reason_fk` |
| `type` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `medication_dispense_type_fk` |
| `quantity` | `DOUBLE` | 默认 `NULL` | — |
| `quantity_units` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `medication_dispense_quantity_units_fk` |
| `dose` | `DOUBLE` | 默认 `NULL` | — |
| `dose_units` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `medication_dispense_dose_units_fk` |
| `route` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `medication_dispense_route_fk` |
| `frequency` | `INT` | 默认 `NULL`；外键 → `order_frequency.order_frequency_id`（RESTRICT） | `medication_dispense_frequency_fk` |
| `as_needed` | `BOOLEAN` | — | — |
| `dosing_instructions` | `TEXT` | — | — |
| `date_prepared` | `datetime(0)` | 默认 `NULL` | — |
| `date_handed_over` | `datetime(0)` | 默认 `NULL` | — |
| `was_substituted` | `BOOLEAN` | — | — |
| `substitution_type` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `medication_dispense_substitution_type_fk` |
| `substitution_reason` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `medication_dispense_substitution_reason_fk` |
| `form_namespace_and_path` | `VARCHAR(255)` | — | — |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `medication_dispense_creator_fk` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `medication_dispense_changed_by_fk` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `voided` | `BOOLEAN` | 非空；默认 `false` | — |
| `voided_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `medication_dispense_voided_by_fk` |
| `date_voided` | `datetime(0)` | 默认 `NULL` | — |
| `void_reason` | `VARCHAR(255)` | — | — |

索引明细：

- 索引 `medication_dispense_changed_by_fk`：列 `changed_by`。
- 索引 `medication_dispense_concept_fk`：列 `concept`。
- 索引 `medication_dispense_creator_fk`：列 `creator`。
- 索引 `medication_dispense_dispenser_fk`：列 `dispenser`。
- 索引 `medication_dispense_dose_units_fk`：列 `dose_units`。
- 索引 `medication_dispense_drug_fk`：列 `drug_id`。
- 索引 `medication_dispense_drug_order_fk`：列 `drug_order_id`。
- 索引 `medication_dispense_encounter_fk`：列 `encounter_id`。
- 索引 `medication_dispense_frequency_fk`：列 `frequency`。
- 索引 `medication_dispense_location_fk`：列 `location_id`。
- 索引 `medication_dispense_patient_fk`：列 `patient_id`。
- 索引 `medication_dispense_quantity_units_fk`：列 `quantity_units`。
- 索引 `medication_dispense_route_fk`：列 `route`。
- 索引 `medication_dispense_status_fk`：列 `status`。
- 索引 `medication_dispense_status_reason_fk`：列 `status_reason`。
- 索引 `medication_dispense_substitution_reason_fk`：列 `substitution_reason`。
- 索引 `medication_dispense_substitution_type_fk`：列 `substitution_type`。
- 索引 `medication_dispense_type_fk`：列 `type`。
- 索引 `medication_dispense_voided_by_fk`：列 `voided_by`。

## 来源

- [1] [oss] openmrs/openmrs-core（MPL-2.0）commit `9119330` 的 `api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml`（全部建表）与 `api/src/main/resources/org/openmrs/liquibase/updates/liquibase-update-to-latest-3.0.x.xml`（3.0.x 增量，新装取最新快照后应用，见 `api/src/main/java/org/openmrs/liquibase/ChangeLogVersionFinder.java`）：各表的「来源」行给出 liquibase 元素所在的文件与行号。
