# openmrs-core 表结构：概念字典

> 表由 Liquibase 管理：新装按最新时代快照 `liquibase-schema-only-2.9.x.xml` 一次建齐，再应用其后唯一的时代增量 3.0.x（含 1 张增量新建的表）；本文件逐列照录快照与增量的定义，由 `scripts/extract/health-openmrs.mjs` 从源码提取，不做概括。 [1]

> 基线：openmrs/openmrs-core @ 9119330（GitHub tarball 只读快照）。`路径:行号` 相对快照根目录。

本子域 22 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：照录 liquibase `<column name>`；列顺序就是建表顺序，3.0.x 增量追加的列排在表尾（ALTER TABLE 追加语义）。
- **增量新建的表**：`user_security_state` 不在快照里，由 3.0.x 增量迁移创建，来源直接指向增量文件的 createTable 段。
- **类型**：照录 XML 的 `type` 属性。这是 liquibase 的跨方言通用类型（`BOOLEAN`、`CLOB`、`TEXT`、`datetime(0)` 等），同一份 changelog 面向 MySQL 系/H2/PostgreSQL（updates 里有限定 `dbms="postgresql"` 的 changeset），实际落库类型由 liquibase 按方言转换，本清单不做方言转换。
- **约束与默认值**：主键、非空（`nullable="false"`）、唯一（内联 `unique="true"`）来自 `<constraints>`；默认值把 liquibase 的写法还原——`defaultValueComputed="NULL"` 写成默认 `NULL`，`defaultValueComputed="current_timestamp()"` 写成默认 `CURRENT_TIMESTAMP`，`defaultValueNumeric` / `defaultValueBoolean` / `defaultValue` 按字面照录。没有写「非空」的列即可空。
- **外键**：来自 `<addForeignKeyConstraint>`：快照的 448 个全部显式声明 onDelete 与 onUpdate，括号里写 onDelete（447 个 RESTRICT、1 个 CASCADE），onUpdate 非 RESTRICT 时补写在外键之后（8 个为 CASCADE）；3.0.x 增量的 3 个外键未声明行为，不写括号（MySQL 默认行为）。
- **索引**：名字来自 `<createIndex>`（468 个几乎全为单列索引，多数与同名外键配套；users 的两个登录索引来自 3.0.x 增量）与 4 个 `<addUniqueConstraint>`。列内联 `unique="true"` 是无名的唯一约束，只写「唯一」不进「索引」列。
- **来源**：建表列给 `<createTable>` 的行号范围；3.0.x 增量改过的表（13 张）在来源行末尾注明增补的位置与 changeset id。

## concept

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:169-203`（liquibase createTable（changeSet `1782825451946-7`）），17 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `concept_id` | `INT` | 主键；自增；非空 | — |
| `retired` | `BOOLEAN` | 非空；默认 `false` | — |
| `short_name` | `VARCHAR(255)` | — | — |
| `description` | `TEXT` | — | — |
| `form_text` | `TEXT` | — | — |
| `datatype_id` | `INT` | 非空；默认 `0`；外键 → `concept_datatype.concept_datatype_id`（RESTRICT） | `concept_datatypes` |
| `class_id` | `INT` | 非空；默认 `0`；外键 → `concept_class.concept_class_id`（RESTRICT） | `concept_classes` |
| `is_set` | `BOOLEAN` | 非空；默认 `false` | — |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `concept_creator` |
| `date_created` | `datetime(0)` | 非空 | — |
| `version` | `VARCHAR(50)` | — | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_changed_concept` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `retired_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_retired_concept` |
| `date_retired` | `datetime(0)` | 默认 `NULL` | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `concept_classes`：列 `class_id`。
- 索引 `concept_creator`：列 `creator`。
- 索引 `concept_datatypes`：列 `datatype_id`。
- 索引 `user_who_changed_concept`：列 `changed_by`。
- 索引 `user_who_retired_concept`：列 `retired_by`。

## concept_name

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:418-448`（liquibase createTable（changeSet `1782825451946-16`）），15 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `concept_name_id` | `INT` | 主键；自增；非空 | — |
| `concept_id` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `name_for_concept` |
| `name` | `VARCHAR(255)` | 非空 | `name_of_concept` |
| `locale` | `VARCHAR(50)` | 非空 | — |
| `locale_preferred` | `BOOLEAN` | 默认 `false` | — |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `user_who_created_name` |
| `date_created` | `datetime(0)` | 非空 | — |
| `concept_name_type` | `VARCHAR(50)` | — | — |
| `voided` | `BOOLEAN` | 非空；默认 `false` | — |
| `voided_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_voided_this_name` |
| `date_voided` | `datetime(0)` | 默认 `NULL` | — |
| `void_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `concept_name_changed_by` |

索引明细：

- 索引 `concept_name_changed_by`：列 `changed_by`。
- 索引 `name_for_concept`：列 `concept_id`。
- 索引 `name_of_concept`：列 `name`。
- 索引 `user_who_created_name`：列 `creator`。
- 索引 `user_who_voided_this_name`：列 `voided_by`。

## concept_name_tag

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:451-476`（liquibase createTable（changeSet `1782825451946-17`）），12 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `concept_name_tag_id` | `INT` | 主键；自增；非空 | — |
| `tag` | `VARCHAR(50)` | 非空；唯一 | — |
| `description` | `TEXT` | — | — |
| `creator` | `INT` | 非空；默认 `0` | `user_who_created_name_tag` |
| `date_created` | `datetime(0)` | 非空 | — |
| `voided` | `BOOLEAN` | 非空；默认 `false` | — |
| `voided_by` | `INT` | 默认 `NULL` | `user_who_voided_name_tag` |
| `date_voided` | `datetime(0)` | 默认 `NULL` | — |
| `void_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `concept_name_tag_changed_by` |

索引明细：

- 索引 `concept_name_tag_changed_by`：列 `changed_by`。
- 索引 `user_who_created_name_tag`：列 `creator`。
- 索引 `user_who_voided_name_tag`：列 `voided_by`。

## concept_name_tag_map

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:479-486`（liquibase createTable（changeSet `1782825451946-18`）），2 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `concept_name_id` | `INT` | 非空；外键 → `concept_name.concept_name_id`（RESTRICT） | `mapped_concept_name` |
| `concept_name_tag_id` | `INT` | 非空；外键 → `concept_name_tag.concept_name_tag_id`（RESTRICT） | `mapped_concept_name_tag` |

索引明细：

- 无主键：快照与增量都未定义主键。
- 索引 `mapped_concept_name`：列 `concept_name_id`。
- 索引 `mapped_concept_name_tag`：列 `concept_name_tag_id`。

## concept_description

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:360-384`（liquibase createTable（changeSet `1782825451946-14`）），9 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `concept_description_id` | `INT` | 主键；自增；非空 | — |
| `concept_id` | `INT` | 非空；默认 `0`；外键 → `concept.concept_id`（RESTRICT） | `description_for_concept` |
| `description` | `TEXT` | 非空 | — |
| `locale` | `VARCHAR(50)` | 非空 | — |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `user_who_created_description` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_changed_description` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `description_for_concept`：列 `concept_id`。
- 索引 `user_who_changed_description`：列 `changed_by`。
- 索引 `user_who_created_description`：列 `creator`。

## concept_datatype

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:333-357`（liquibase createTable（changeSet `1782825451946-13`）），13 列。3.0.x 增量在其后改动本表，列清单已并入：`api/src/main/resources/org/openmrs/liquibase/updates/liquibase-update-to-latest-3.0.x.xml:34-37`（TRUNK-5836-2025-10-09，追加列 date_changed、changed_by）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `concept_datatype_id` | `INT` | 主键；自增；非空 | — |
| `name` | `VARCHAR(255)` | 非空 | `concept_datatype_name_index` |
| `hl7_abbreviation` | `VARCHAR(3)` | — | — |
| `description` | `VARCHAR(255)` | — | — |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `concept_datatype_creator` |
| `date_created` | `datetime(0)` | 非空 | — |
| `retired` | `BOOLEAN` | 非空；默认 `false` | `concept_datatype_retired_status` |
| `retired_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_retired_concept_datatype` |
| `date_retired` | `datetime(0)` | 默认 `NULL` | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `date_changed` | `DATETIME` | — | — |
| `changed_by` | `INT` | — | — |

索引明细：

- 索引 `concept_datatype_creator`：列 `creator`。
- 索引 `concept_datatype_name_index`：列 `name`。
- 索引 `concept_datatype_retired_status`：列 `retired`。
- 索引 `user_who_retired_concept_datatype`：列 `retired_by`。

## concept_class

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:297-322`（liquibase createTable（changeSet `1782825451946-11`）），12 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `concept_class_id` | `INT` | 主键；自增；非空 | — |
| `name` | `VARCHAR(255)` | 非空 | `concept_class_name_index` |
| `description` | `VARCHAR(255)` | — | — |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `concept_class_creator` |
| `date_created` | `datetime(0)` | 非空 | — |
| `retired` | `BOOLEAN` | 非空；默认 `false` | `concept_class_retired_status` |
| `retired_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_retired_concept_class` |
| `date_retired` | `datetime(0)` | 默认 `NULL` | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `concept_class_changed_by` |

索引明细：

- 索引 `concept_class_changed_by`：列 `changed_by`。
- 索引 `concept_class_creator`：列 `creator`。
- 索引 `concept_class_name_index`：列 `name`。
- 索引 `concept_class_retired_status`：列 `retired`。
- 索引 `user_who_retired_concept_class`：列 `retired_by`。

## concept_numeric

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:489-502`（liquibase createTable（changeSet `1782825451946-19`）），10 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `concept_id` | `INT` | 主键；非空；默认 `0`；外键 → `concept.concept_id`（RESTRICT） | — |
| `hi_absolute` | `DOUBLE` | 默认 `NULL` | — |
| `hi_critical` | `DOUBLE` | 默认 `NULL` | — |
| `hi_normal` | `DOUBLE` | 默认 `NULL` | — |
| `low_absolute` | `DOUBLE` | 默认 `NULL` | — |
| `low_critical` | `DOUBLE` | 默认 `NULL` | — |
| `low_normal` | `DOUBLE` | 默认 `NULL` | — |
| `units` | `VARCHAR(50)` | — | — |
| `allow_decimal` | `BOOLEAN` | 默认 `false` | — |
| `display_precision` | `INT` | 默认 `NULL` | — |

## concept_complex

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:325-330`（liquibase createTable（changeSet `1782825451946-12`）），2 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `concept_id` | `INT` | 主键；非空；外键 → `concept.concept_id`（RESTRICT） | — |
| `handler` | `VARCHAR(255)` | — | — |

## concept_set

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:693-713`（liquibase createTable（changeSet `1782825451946-27`）），7 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `concept_set_id` | `INT` | 主键；自增；非空 | — |
| `concept_id` | `INT` | 非空；默认 `0` | `idx_concept_set_concept` |
| `concept_set` | `INT` | 非空；默认 `0`；外键 → `concept.concept_id`（RESTRICT） | `has_a` |
| `sort_weight` | `DOUBLE` | 默认 `NULL` | — |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `user_who_created` |
| `date_created` | `datetime(0)` | 非空 | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `has_a`：列 `concept_set`。
- 索引 `idx_concept_set_concept`：列 `concept_id`。
- 索引 `user_who_created`：列 `creator`。

## concept_answer

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:206-225`（liquibase createTable（changeSet `1782825451946-8`）），8 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `concept_answer_id` | `INT` | 主键；自增；非空 | — |
| `concept_id` | `INT` | 非空；默认 `0`；外键 → `concept.concept_id`（RESTRICT） | `answers_for_concept` |
| `answer_concept` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `answer` |
| `answer_drug` | `INT` | 默认 `NULL`；外键 → `drug.drug_id`（RESTRICT） | `answer_answer_drug_fk` |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `answer_creator` |
| `date_created` | `datetime(0)` | 非空 | — |
| `sort_weight` | `DOUBLE` | 默认 `NULL` | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `answer`：列 `answer_concept`。
- 索引 `answer_answer_drug_fk`：列 `answer_drug`。
- 索引 `answer_creator`：列 `creator`。
- 索引 `answers_for_concept`：列 `concept_id`。

## concept_attribute

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:228-258`（liquibase createTable（changeSet `1782825451946-9`）），13 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `concept_attribute_id` | `INT` | 主键；自增；非空 | — |
| `concept_id` | `INT` | 非空；外键 → `concept.concept_id`（RESTRICT） | `concept_attribute_concept_fk` |
| `attribute_type_id` | `INT` | 非空；外键 → `concept_attribute_type.concept_attribute_type_id`（RESTRICT） | `concept_attribute_attribute_type_id_fk` |
| `value_reference` | `TEXT` | 非空 | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `concept_attribute_creator_fk` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `concept_attribute_changed_by_fk` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `voided` | `BOOLEAN` | 非空；默认 `false` | — |
| `voided_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `concept_attribute_voided_by_fk` |
| `date_voided` | `datetime(0)` | 默认 `NULL` | — |
| `void_reason` | `VARCHAR(255)` | — | — |

索引明细：

- 索引 `concept_attribute_attribute_type_id_fk`：列 `attribute_type_id`。
- 索引 `concept_attribute_changed_by_fk`：列 `changed_by`。
- 索引 `concept_attribute_concept_fk`：列 `concept_id`。
- 索引 `concept_attribute_creator_fk`：列 `creator`。
- 索引 `concept_attribute_voided_by_fk`：列 `voided_by`。

## concept_attribute_type

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:261-294`（liquibase createTable（changeSet `1782825451946-10`）），18 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `concept_attribute_type_id` | `INT` | 主键；自增；非空 | — |
| `name` | `VARCHAR(255)` | 非空 | — |
| `description` | `VARCHAR(1024)` | — | — |
| `datatype` | `VARCHAR(255)` | — | — |
| `datatype_config` | `TEXT` | — | — |
| `preferred_handler` | `VARCHAR(255)` | — | — |
| `handler_config` | `TEXT` | — | — |
| `min_occurs` | `INT` | 非空 | — |
| `max_occurs` | `INT` | 默认 `NULL` | — |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `concept_attribute_type_creator_fk` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `concept_attribute_type_changed_by_fk` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `retired` | `BOOLEAN` | 非空；默认 `false` | — |
| `retired_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `concept_attribute_type_retired_by_fk` |
| `date_retired` | `datetime(0)` | 默认 `NULL` | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `concept_attribute_type_changed_by_fk`：列 `changed_by`。
- 索引 `concept_attribute_type_creator_fk`：列 `creator`。
- 索引 `concept_attribute_type_retired_by_fk`：列 `retired_by`。

## concept_map_type

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:387-415`（liquibase createTable（changeSet `1782825451946-15`）），13 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `concept_map_type_id` | `INT` | 主键；自增；非空 | — |
| `name` | `VARCHAR(255)` | 非空；唯一 | — |
| `description` | `VARCHAR(255)` | — | — |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `mapped_user_creator_concept_map_type` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `mapped_user_changed_concept_map_type` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `is_hidden` | `BOOLEAN` | 非空；默认 `false` | — |
| `retired` | `BOOLEAN` | 非空；默认 `false` | — |
| `retired_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `mapped_user_retired_concept_map_type` |
| `date_retired` | `datetime(0)` | 默认 `NULL` | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `mapped_user_changed_concept_map_type`：列 `changed_by`。
- 索引 `mapped_user_creator_concept_map_type`：列 `creator`。
- 索引 `mapped_user_retired_concept_map_type`：列 `retired_by`。

## concept_reference_source

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:597-630`（liquibase createTable（changeSet `1782825451946-24`）），14 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `concept_source_id` | `INT` | 主键；自增；非空 | — |
| `name` | `VARCHAR(50)` | 非空 | — |
| `description` | `TEXT` | 非空 | — |
| `hl7_code` | `VARCHAR(50)` | 唯一 | — |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `concept_source_creator` |
| `date_created` | `datetime(0)` | 非空 | — |
| `retired` | `BOOLEAN` | 非空；默认 `false` | — |
| `retired_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_retired_concept_source` |
| `date_retired` | `datetime(0)` | 默认 `NULL` | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `unique_id` | `VARCHAR(250)` | 唯一 | — |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `concept_reference_source_changed_by` |

索引明细：

- 索引 `concept_reference_source_changed_by`：列 `changed_by`。
- 索引 `concept_source_creator`：列 `creator`。
- 索引 `user_who_retired_concept_source`：列 `retired_by`。

## concept_reference_term

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:633-663`（liquibase createTable（changeSet `1782825451946-25`）），15 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `concept_reference_term_id` | `INT` | 主键；自增；非空 | — |
| `concept_source_id` | `INT` | 非空；外键 → `concept_reference_source.concept_source_id`（RESTRICT） | `mapped_concept_source` |
| `name` | `VARCHAR(255)` | — | — |
| `code` | `VARCHAR(255)` | 非空 | `idx_code_concept_reference_term` |
| `version` | `VARCHAR(255)` | — | — |
| `description` | `VARCHAR(255)` | — | — |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `mapped_user_creator` |
| `date_created` | `datetime(0)` | 非空 | — |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `mapped_user_changed` |
| `retired` | `BOOLEAN` | 非空；默认 `false` | — |
| `retired_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `mapped_user_retired` |
| `date_retired` | `datetime(0)` | 默认 `NULL` | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `idx_code_concept_reference_term`：列 `code`。
- 索引 `mapped_concept_source`：列 `concept_source_id`。
- 索引 `mapped_user_changed`：列 `changed_by`。
- 索引 `mapped_user_creator`：列 `creator`。
- 索引 `mapped_user_retired`：列 `retired_by`。

## concept_reference_term_map

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:666-690`（liquibase createTable（changeSet `1782825451946-26`）），9 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `concept_reference_term_map_id` | `INT` | 主键；自增；非空 | — |
| `term_a_id` | `INT` | 非空；外键 → `concept_reference_term.concept_reference_term_id`（RESTRICT） | `mapped_term_a` |
| `term_b_id` | `INT` | 非空；外键 → `concept_reference_term.concept_reference_term_id`（RESTRICT） | `mapped_term_b` |
| `a_is_to_b_id` | `INT` | 非空；外键 → `concept_map_type.concept_map_type_id`（RESTRICT） | `mapped_concept_map_type_ref_term_map` |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `mapped_user_creator_ref_term_map` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `mapped_user_changed_ref_term_map` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `mapped_concept_map_type_ref_term_map`：列 `a_is_to_b_id`。
- 索引 `mapped_term_a`：列 `term_a_id`。
- 索引 `mapped_term_b`：列 `term_b_id`。
- 索引 `mapped_user_changed_ref_term_map`：列 `changed_by`。
- 索引 `mapped_user_creator_ref_term_map`：列 `creator`。

## concept_reference_map

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:548-572`（liquibase createTable（changeSet `1782825451946-22`）），9 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `concept_map_id` | `INT` | 主键；自增；非空 | — |
| `concept_reference_term_id` | `INT` | 非空；外键 → `concept_reference_term.concept_reference_term_id`（RESTRICT） | `mapped_concept_reference_term` |
| `concept_map_type_id` | `INT` | 非空；默认 `1`；外键 → `concept_map_type.concept_map_type_id`（RESTRICT） | `mapped_concept_map_type` |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `map_creator` |
| `date_created` | `datetime(0)` | 非空 | — |
| `concept_id` | `INT` | 非空；默认 `0`；外键 → `concept.concept_id`（RESTRICT） | `map_for_concept` |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `mapped_user_changed_ref_term` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `map_creator`：列 `creator`。
- 索引 `map_for_concept`：列 `concept_id`。
- 索引 `mapped_concept_map_type`：列 `concept_map_type_id`。
- 索引 `mapped_concept_reference_term`：列 `concept_reference_term_id`。
- 索引 `mapped_user_changed_ref_term`：列 `changed_by`。

## concept_reference_range

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:575-594`（liquibase createTable（changeSet `1782825451946-23`）），11 列。3.0.x 增量在其后改动本表，列清单已并入：`api/src/main/resources/org/openmrs/liquibase/updates/liquibase-update-to-latest-3.0.x.xml:83-83`（2025-09-30-TRUNK-6245，criteria 的类型改为 TEXT）；`api/src/main/resources/org/openmrs/liquibase/updates/liquibase-update-to-latest-3.0.x.xml:189-191`（TRUNK-6510-2026-09-24，追加列 priority）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `concept_reference_range_id` | `INT` | 主键；自增；非空 | — |
| `concept_id` | `INT` | 非空；外键 → `concept_numeric.concept_id`（RESTRICT） | `fk_concept_numeric_reference_range` |
| `criteria` | `TEXT` | 非空 | — |
| `hi_absolute` | `DOUBLE` | 默认 `NULL` | — |
| `hi_critical` | `DOUBLE` | 默认 `NULL` | — |
| `hi_normal` | `DOUBLE` | 默认 `NULL` | — |
| `low_absolute` | `DOUBLE` | 默认 `NULL` | — |
| `low_critical` | `DOUBLE` | 默认 `NULL` | — |
| `low_normal` | `DOUBLE` | 默认 `NULL` | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `priority` | `INT` | — | — |

索引明细：

- 索引 `fk_concept_numeric_reference_range`：列 `concept_id`。

## concept_proposal

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:505-535`（liquibase createTable（changeSet `1782825451946-20`）），15 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `concept_proposal_id` | `INT` | 主键；自增；非空 | — |
| `concept_id` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `concept_for_proposal` |
| `encounter_id` | `INT` | 默认 `NULL`；外键 → `encounter.encounter_id`（RESTRICT） | `encounter_for_proposal` |
| `original_text` | `VARCHAR(255)` | 非空 | — |
| `final_text` | `VARCHAR(255)` | — | — |
| `obs_id` | `INT` | 默认 `NULL`；外键 → `obs.obs_id`（RESTRICT） | `proposal_obs_id` |
| `obs_concept_id` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `proposal_obs_concept_id` |
| `state` | `VARCHAR(32)` | 非空；默认 `UNMAPPED` | — |
| `comments` | `VARCHAR(255)` | — | — |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `user_who_created_proposal` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_changed_proposal` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `locale` | `VARCHAR(50)` | 非空 | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `concept_for_proposal`：列 `concept_id`。
- 索引 `encounter_for_proposal`：列 `encounter_id`。
- 索引 `proposal_obs_concept_id`：列 `obs_concept_id`。
- 索引 `proposal_obs_id`：列 `obs_id`。
- 索引 `user_who_changed_proposal`：列 `changed_by`。
- 索引 `user_who_created_proposal`：列 `creator`。

## concept_proposal_tag_map

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:538-545`（liquibase createTable（changeSet `1782825451946-21`）），2 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `concept_proposal_id` | `INT` | 非空；外键 → `concept_proposal.concept_proposal_id`（RESTRICT） | `mapped_concept_proposal` |
| `concept_name_tag_id` | `INT` | 非空；外键 → `concept_name_tag.concept_name_tag_id`（RESTRICT） | `mapped_concept_proposal_tag` |

索引明细：

- 无主键：快照与增量都未定义主键。
- 索引 `mapped_concept_proposal`：列 `concept_proposal_id`。
- 索引 `mapped_concept_proposal_tag`：列 `concept_name_tag_id`。

## concept_stop_word

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:729-740`（liquibase createTable（changeSet `1782825451946-29`）），4 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `concept_stop_word_id` | `INT` | 主键；自增；非空 | — |
| `word` | `VARCHAR(50)` | 非空 | `Unique_StopWord_Key`（唯一约束）（复合） |
| `locale` | `VARCHAR(50)` | — | `Unique_StopWord_Key`（唯一约束）（复合） |
| `uuid` | `CHAR(38)` | 非空 | — |

索引明细：

- 唯一约束 `Unique_StopWord_Key`（addUniqueConstraint）：列 `word`、`locale`。

## 来源

- [1] [oss] openmrs/openmrs-core（MPL-2.0）commit `9119330` 的 `api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml`（全部建表）与 `api/src/main/resources/org/openmrs/liquibase/updates/liquibase-update-to-latest-3.0.x.xml`（3.0.x 增量，新装取最新快照后应用，见 `api/src/main/java/org/openmrs/liquibase/ChangeLogVersionFinder.java`）：各表的「来源」行给出 liquibase 元素所在的文件与行号。
