# openmrs-core 表结构：表单引擎

> 表由 Liquibase 管理：新装按最新时代快照 `liquibase-schema-only-2.9.x.xml` 一次建齐，再应用其后唯一的时代增量 3.0.x（含 1 张增量新建的表）；本文件逐列照录快照与增量的定义，由 `scripts/extract/health-openmrs.mjs` 从源码提取，不做概括。 [1]

> 基线：openmrs/openmrs-core @ 9119330（GitHub tarball 只读快照）。`路径:行号` 相对快照根目录。

本子域 6 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：照录 liquibase `<column name>`；列顺序就是建表顺序，3.0.x 增量追加的列排在表尾（ALTER TABLE 追加语义）。
- **增量新建的表**：`user_security_state` 不在快照里，由 3.0.x 增量迁移创建，来源直接指向增量文件的 createTable 段。
- **类型**：照录 XML 的 `type` 属性。这是 liquibase 的跨方言通用类型（`BOOLEAN`、`CLOB`、`TEXT`、`datetime(0)` 等），同一份 changelog 面向 MySQL 系/H2/PostgreSQL（updates 里有限定 `dbms="postgresql"` 的 changeset），实际落库类型由 liquibase 按方言转换，本清单不做方言转换。
- **约束与默认值**：主键、非空（`nullable="false"`）、唯一（内联 `unique="true"`）来自 `<constraints>`；默认值把 liquibase 的写法还原——`defaultValueComputed="NULL"` 写成默认 `NULL`，`defaultValueComputed="current_timestamp()"` 写成默认 `CURRENT_TIMESTAMP`，`defaultValueNumeric` / `defaultValueBoolean` / `defaultValue` 按字面照录。没有写「非空」的列即可空。
- **外键**：来自 `<addForeignKeyConstraint>`：快照的 448 个全部显式声明 onDelete 与 onUpdate，括号里写 onDelete（447 个 RESTRICT、1 个 CASCADE），onUpdate 非 RESTRICT 时补写在外键之后（8 个为 CASCADE）；3.0.x 增量的 3 个外键未声明行为，不写括号（MySQL 默认行为）。
- **索引**：名字来自 `<createIndex>`（468 个几乎全为单列索引，多数与同名外键配套；users 的两个登录索引来自 3.0.x 增量）与 4 个 `<addUniqueConstraint>`。列内联 `unique="true"` 是无名的唯一约束，只写「唯一」不进「索引」列。
- **来源**：建表列给 `<createTable>` 的行号范围；3.0.x 增量改过的表（13 张）在来源行末尾注明增补的位置与 changeset id。

## form

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:1207-1242`（liquibase createTable（changeSet `1782825451946-45`）），18 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `form_id` | `INT` | 主键；自增；非空 | — |
| `name` | `VARCHAR(255)` | 非空 | — |
| `version` | `VARCHAR(50)` | 非空 | — |
| `build` | `INT` | 默认 `NULL` | — |
| `published` | `BOOLEAN` | 非空；默认 `false` | `form_published_and_retired_index`（复合） `form_published_index` |
| `xslt` | `TEXT` | — | — |
| `template` | `TEXT` | — | — |
| `description` | `TEXT` | — | — |
| `encounter_type` | `INT` | 默认 `NULL`；外键 → `encounter_type.encounter_type_id`（RESTRICT） | `form_encounter_type` |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `user_who_created_form` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_last_changed_form` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `retired` | `BOOLEAN` | 非空；默认 `false` | `form_published_and_retired_index`（复合） `form_retired_index` |
| `retired_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_retired_form` |
| `date_retired` | `datetime(0)` | 默认 `NULL` | — |
| `retired_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `form_encounter_type`：列 `encounter_type`。
- 索引 `form_published_and_retired_index`（复合）：列 `published`、`retired`。
- 索引 `form_published_index`：列 `published`。
- 索引 `form_retired_index`：列 `retired`。
- 索引 `user_who_created_form`：列 `creator`。
- 索引 `user_who_last_changed_form`：列 `changed_by`。
- 索引 `user_who_retired_form`：列 `retired_by`。

## form_field

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:1245-1276`（liquibase createTable（changeSet `1782825451946-46`）），16 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `form_field_id` | `INT` | 主键；自增；非空 | — |
| `form_id` | `INT` | 非空；默认 `0`；外键 → `form.form_id`（RESTRICT） | `form_containing_field` |
| `field_id` | `INT` | 非空；默认 `0`；外键 → `field.field_id`（RESTRICT） | `field_within_form` |
| `field_number` | `INT` | 默认 `NULL` | — |
| `field_part` | `VARCHAR(5)` | — | — |
| `page_number` | `INT` | 默认 `NULL` | — |
| `parent_form_field` | `INT` | 默认 `NULL`；外键 → `form_field.form_field_id`（RESTRICT） | `form_field_hierarchy` |
| `min_occurs` | `INT` | 默认 `NULL` | — |
| `max_occurs` | `INT` | 默认 `NULL` | — |
| `required` | `BOOLEAN` | 非空；默认 `false` | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_last_changed_form_field` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `user_who_created_form_field` |
| `date_created` | `datetime(0)` | 非空 | — |
| `sort_weight` | `FLOAT` | 默认 `NULL` | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `field_within_form`：列 `field_id`。
- 索引 `form_containing_field`：列 `form_id`。
- 索引 `form_field_hierarchy`：列 `parent_form_field`。
- 索引 `user_who_created_form_field`：列 `creator`。
- 索引 `user_who_last_changed_form_field`：列 `changed_by`。

## form_resource

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:1279-1301`（liquibase createTable（changeSet `1782825451946-47`）），11 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `form_resource_id` | `INT` | 主键；自增；非空 | — |
| `form_id` | `INT` | 非空；外键 → `form.form_id`（RESTRICT） | `unique_form_and_name`（唯一约束）（复合） |
| `name` | `VARCHAR(255)` | 非空 | `unique_form_and_name`（唯一约束）（复合） |
| `value_reference` | `TEXT` | 非空 | — |
| `datatype` | `VARCHAR(255)` | — | — |
| `datatype_config` | `TEXT` | — | — |
| `preferred_handler` | `VARCHAR(255)` | — | — |
| `handler_config` | `TEXT` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `form_resource_changed_by` |

索引明细：

- 索引 `form_resource_changed_by`：列 `changed_by`。
- 唯一约束 `unique_form_and_name`（addUniqueConstraint）：列 `form_id`、`name`。

## field

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:1131-1164`（liquibase createTable（changeSet `1782825451946-42`）），18 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `field_id` | `INT` | 主键；自增；非空 | — |
| `name` | `VARCHAR(255)` | 非空 | — |
| `description` | `TEXT` | — | — |
| `field_type` | `INT` | 默认 `NULL`；外键 → `field_type.field_type_id`（RESTRICT） | `type_of_field` |
| `concept_id` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `concept_for_field` |
| `table_name` | `VARCHAR(50)` | — | — |
| `attribute_name` | `VARCHAR(50)` | — | — |
| `default_value` | `TEXT` | — | — |
| `select_multiple` | `BOOLEAN` | 非空；默认 `false` | — |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `user_who_created_field` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_changed_field` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `retired` | `BOOLEAN` | 非空；默认 `false` | `field_retired_status` |
| `retired_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_retired_field` |
| `date_retired` | `datetime(0)` | 默认 `NULL` | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `concept_for_field`：列 `concept_id`。
- 索引 `field_retired_status`：列 `retired`。
- 索引 `type_of_field`：列 `field_type`。
- 索引 `user_who_changed_field`：列 `changed_by`。
- 索引 `user_who_created_field`：列 `creator`。
- 索引 `user_who_retired_field`：列 `retired_by`。

## field_answer

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:1167-1183`（liquibase createTable（changeSet `1782825451946-43`）），5 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `field_id` | `INT` | 主键；非空；默认 `0`；外键 → `field.field_id`（RESTRICT） | — |
| `answer_id` | `INT` | 主键；非空；默认 `0`；外键 → `concept.concept_id`（RESTRICT） | `field_answer_concept` |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `user_who_created_field_answer` |
| `date_created` | `datetime(0)` | 非空 | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 主键（复合）：`field_id`、`answer_id`。
- 索引 `field_answer_concept`：列 `answer_id`。
- 索引 `user_who_created_field_answer`：列 `creator`。

## field_type

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:1186-1204`（liquibase createTable（changeSet `1782825451946-44`）），7 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `field_type_id` | `INT` | 主键；自增；非空 | — |
| `name` | `VARCHAR(50)` | — | — |
| `description` | `TEXT` | — | — |
| `is_set` | `BOOLEAN` | 非空；默认 `false` | — |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `user_who_created_field_type` |
| `date_created` | `datetime(0)` | 非空 | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `user_who_created_field_type`：列 `creator`。

## 来源

- [1] [oss] openmrs/openmrs-core（MPL-2.0）commit `9119330` 的 `api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml`（全部建表）与 `api/src/main/resources/org/openmrs/liquibase/updates/liquibase-update-to-latest-3.0.x.xml`（3.0.x 增量，新装取最新快照后应用，见 `api/src/main/java/org/openmrs/liquibase/ChangeLogVersionFinder.java`）：各表的「来源」行给出 liquibase 元素所在的文件与行号。
