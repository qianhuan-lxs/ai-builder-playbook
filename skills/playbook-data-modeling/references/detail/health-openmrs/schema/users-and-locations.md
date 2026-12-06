# openmrs-core 表结构：用户、权限与站点

> 表由 Liquibase 管理：新装按最新时代快照 `liquibase-schema-only-2.9.x.xml` 一次建齐，再应用其后唯一的时代增量 3.0.x（含 1 张增量新建的表）；本文件逐列照录快照与增量的定义，由 `scripts/extract/health-openmrs.mjs` 从源码提取，不做概括。 [1]

> 基线：openmrs/openmrs-core @ 9119330（GitHub tarball 只读快照）。`路径:行号` 相对快照根目录。

本子域 17 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：照录 liquibase `<column name>`；列顺序就是建表顺序，3.0.x 增量追加的列排在表尾（ALTER TABLE 追加语义）。
- **增量新建的表**：`user_security_state` 不在快照里，由 3.0.x 增量迁移创建，来源直接指向增量文件的 createTable 段。
- **类型**：照录 XML 的 `type` 属性。这是 liquibase 的跨方言通用类型（`BOOLEAN`、`CLOB`、`TEXT`、`datetime(0)` 等），同一份 changelog 面向 MySQL 系/H2/PostgreSQL（updates 里有限定 `dbms="postgresql"` 的 changeset），实际落库类型由 liquibase 按方言转换，本清单不做方言转换。
- **约束与默认值**：主键、非空（`nullable="false"`）、唯一（内联 `unique="true"`）来自 `<constraints>`；默认值把 liquibase 的写法还原——`defaultValueComputed="NULL"` 写成默认 `NULL`，`defaultValueComputed="current_timestamp()"` 写成默认 `CURRENT_TIMESTAMP`，`defaultValueNumeric` / `defaultValueBoolean` / `defaultValue` 按字面照录。没有写「非空」的列即可空。
- **外键**：来自 `<addForeignKeyConstraint>`：快照的 448 个全部显式声明 onDelete 与 onUpdate，括号里写 onDelete（447 个 RESTRICT、1 个 CASCADE），onUpdate 非 RESTRICT 时补写在外键之后（8 个为 CASCADE）；3.0.x 增量的 3 个外键未声明行为，不写括号（MySQL 默认行为）。
- **索引**：名字来自 `<createIndex>`（468 个几乎全为单列索引，多数与同名外键配套；users 的两个登录索引来自 3.0.x 增量）与 4 个 `<addUniqueConstraint>`。列内联 `unique="true"` 是无名的唯一约束，只写「唯一」不进「索引」列。
- **来源**：建表列给 `<createTable>` 的行号范围；3.0.x 增量改过的表（13 张）在来源行末尾注明增补的位置与 changeset id。

## users

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:3260-3296`（liquibase createTable（changeSet `1782825451946-122`）），19 列。3.0.x 增量在其后改动本表，列清单已并入：`api/src/main/resources/org/openmrs/liquibase/updates/liquibase-update-to-latest-3.0.x.xml:201-203`（20261021-add-index-users-username，添加索引 users_username）；`api/src/main/resources/org/openmrs/liquibase/updates/liquibase-update-to-latest-3.0.x.xml:213-215`（20261021-add-index-users-system-id，添加索引 users_system_id）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `user_id` | `INT` | 主键；自增；非空 | — |
| `system_id` | `VARCHAR(50)` | 非空 | `users_system_id` |
| `username` | `VARCHAR(50)` | — | `users_username` |
| `password` | `VARCHAR(128)` | — | — |
| `salt` | `VARCHAR(128)` | — | — |
| `secret_question` | `VARCHAR(255)` | — | — |
| `secret_answer` | `VARCHAR(255)` | — | — |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `user_creator` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（CASCADE） | `user_who_changed_user` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `person_id` | `INT` | 非空；外键 → `person.person_id`（RESTRICT） | `person_id_for_user` |
| `retired` | `BOOLEAN` | 非空；默认 `false` | — |
| `retired_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_retired_this_user` |
| `date_retired` | `datetime(0)` | 默认 `NULL` | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空 | — |
| `activation_key` | `VARCHAR(255)` | — | — |
| `email` | `VARCHAR(255)` | 唯一 | — |

索引明细：

- 索引 `person_id_for_user`：列 `person_id`。
- 索引 `user_creator`：列 `creator`。
- 索引 `user_who_changed_user`：列 `changed_by`。
- 索引 `user_who_retired_this_user`：列 `retired_by`。
- 索引 `users_username`：列 `username`（3.0.x 增量添加）。
- 索引 `users_system_id`：列 `system_id`（3.0.x 增量添加）。

## user_property

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:3239-3247`（liquibase createTable（changeSet `1782825451946-120`）），3 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `user_id` | `INT` | 主键；非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | — |
| `property` | `VARCHAR(255)` | 主键；非空 | — |
| `property_value` | `CLOB` | — | — |

索引明细：

- 主键（复合）：`user_id`、`property`。

## user_role

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:3250-3257`（liquibase createTable（changeSet `1782825451946-121`）），2 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `user_id` | `INT` | 主键；非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `user_role_to_users` |
| `role` | `VARCHAR(50)` | 主键；非空；外键 → `role.role`（RESTRICT） | `role_definitions` |

索引明细：

- 主键（复合）：`user_id`、`role`。
- 索引 `role_definitions`：列 `role`。
- 索引 `user_role_to_users`：列 `user_id`。

## role

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:3096-3104`（liquibase createTable（changeSet `1782825451946-112`）），3 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `role` | `VARCHAR(50)` | 主键；非空 | — |
| `description` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

## privilege

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:2694-2702`（liquibase createTable（changeSet `1782825451946-98`）），12 列。3.0.x 增量在其后改动本表，列清单已并入：`api/src/main/resources/org/openmrs/liquibase/updates/liquibase-update-to-latest-3.0.x.xml:65-75`（TRUNK-5890-2025-09-14，追加列 date_changed、date_created、date_retired、retire_reason、retired、creator、retired_by、changed_by、name）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `privilege` | `VARCHAR(255)` | 主键；非空 | — |
| `description` | `TEXT` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `date_changed` | `datetime` | — | — |
| `date_created` | `datetime` | — | — |
| `date_retired` | `datetime` | — | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `retired` | `BOOLEAN` | 默认 `false` | — |
| `creator` | `INT` | — | — |
| `retired_by` | `INT` | — | — |
| `changed_by` | `INT` | — | — |
| `name` | `VARCHAR(255)` | — | — |

## role_privilege

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:3107-3114`（liquibase createTable（changeSet `1782825451946-113`）），2 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `role` | `VARCHAR(50)` | 主键；非空；外键 → `role.role`（RESTRICT） | `role_privilege_to_role` |
| `privilege` | `VARCHAR(255)` | 主键；非空；外键 → `privilege.privilege`（RESTRICT） | `privilege_definitions` |

索引明细：

- 主键（复合）：`role`、`privilege`。
- 索引 `privilege_definitions`：列 `privilege`。
- 索引 `role_privilege_to_role`：列 `role`。

## role_role

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:3117-3124`（liquibase createTable（changeSet `1782825451946-114`）），2 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `parent_role` | `VARCHAR(50)` | 主键；非空；外键 → `role.role`（RESTRICT） | — |
| `child_role` | `VARCHAR(50)` | 主键；非空；外键 → `role.role`（RESTRICT） | `inherited_role` |

索引明细：

- 主键（复合）：`parent_role`、`child_role`。
- 索引 `inherited_role`：列 `child_role`。

## location

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:1413-1462`（liquibase createTable（changeSet `1782825451946-60`）），36 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `location_id` | `INT` | 主键；自增；非空 | — |
| `name` | `VARCHAR(255)` | 非空 | `name_of_location` |
| `description` | `VARCHAR(255)` | — | — |
| `address1` | `VARCHAR(255)` | — | — |
| `address2` | `VARCHAR(255)` | — | — |
| `city_village` | `VARCHAR(255)` | — | — |
| `state_province` | `VARCHAR(255)` | — | — |
| `postal_code` | `VARCHAR(50)` | — | — |
| `country` | `VARCHAR(50)` | — | — |
| `latitude` | `VARCHAR(50)` | — | — |
| `longitude` | `VARCHAR(50)` | — | — |
| `creator` | `INT` | 非空；默认 `0`；外键 → `users.user_id`（RESTRICT） | `user_who_created_location` |
| `date_created` | `datetime(0)` | 非空 | — |
| `county_district` | `VARCHAR(255)` | — | — |
| `address3` | `VARCHAR(255)` | — | — |
| `address4` | `VARCHAR(255)` | — | — |
| `address5` | `VARCHAR(255)` | — | — |
| `address6` | `VARCHAR(255)` | — | — |
| `retired` | `BOOLEAN` | 非空；默认 `false` | `location_retired_status` |
| `retired_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `user_who_retired_location` |
| `date_retired` | `datetime(0)` | 默认 `NULL` | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `parent_location` | `INT` | 默认 `NULL`；外键 → `location.location_id`（RESTRICT） | `parent_location` |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `location_changed_by` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `address7` | `VARCHAR(255)` | — | — |
| `address8` | `VARCHAR(255)` | — | — |
| `address9` | `VARCHAR(255)` | — | — |
| `address10` | `VARCHAR(255)` | — | — |
| `address11` | `VARCHAR(255)` | — | — |
| `address12` | `VARCHAR(255)` | — | — |
| `address13` | `VARCHAR(255)` | — | — |
| `address14` | `VARCHAR(255)` | — | — |
| `address15` | `VARCHAR(255)` | — | — |
| `location_type_concept_id` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `location_type_fk` |

索引明细：

- 索引 `location_changed_by`：列 `changed_by`。
- 索引 `location_retired_status`：列 `retired`。
- 索引 `location_type_fk`：列 `location_type_concept_id`。
- 索引 `name_of_location`：列 `name`。
- 索引 `parent_location`：列 `parent_location`。
- 索引 `user_who_created_location`：列 `creator`。
- 索引 `user_who_retired_location`：列 `retired_by`。

## location_attribute

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:1465-1495`（liquibase createTable（changeSet `1782825451946-61`）），13 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `location_attribute_id` | `INT` | 主键；自增；非空 | — |
| `location_id` | `INT` | 非空；外键 → `location.location_id`（RESTRICT） | `location_attribute_location_fk` |
| `attribute_type_id` | `INT` | 非空；外键 → `location_attribute_type.location_attribute_type_id`（RESTRICT） | `location_attribute_attribute_type_id_fk` |
| `value_reference` | `TEXT` | 非空 | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `location_attribute_creator_fk` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `location_attribute_changed_by_fk` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `voided` | `BOOLEAN` | 非空；默认 `false` | — |
| `voided_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `location_attribute_voided_by_fk` |
| `date_voided` | `datetime(0)` | 默认 `NULL` | — |
| `void_reason` | `VARCHAR(255)` | — | — |

索引明细：

- 索引 `location_attribute_attribute_type_id_fk`：列 `attribute_type_id`。
- 索引 `location_attribute_changed_by_fk`：列 `changed_by`。
- 索引 `location_attribute_creator_fk`：列 `creator`。
- 索引 `location_attribute_location_fk`：列 `location_id`。
- 索引 `location_attribute_voided_by_fk`：列 `voided_by`。

## location_attribute_type

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:1498-1531`（liquibase createTable（changeSet `1782825451946-62`）），18 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `location_attribute_type_id` | `INT` | 主键；自增；非空 | — |
| `name` | `VARCHAR(255)` | 非空；唯一 | — |
| `description` | `VARCHAR(1024)` | — | — |
| `datatype` | `VARCHAR(255)` | — | — |
| `datatype_config` | `TEXT` | — | — |
| `preferred_handler` | `VARCHAR(255)` | — | — |
| `handler_config` | `TEXT` | — | — |
| `min_occurs` | `INT` | 非空 | — |
| `max_occurs` | `INT` | 默认 `NULL` | — |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `location_attribute_type_creator_fk` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `location_attribute_type_changed_by_fk` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `retired` | `BOOLEAN` | 非空；默认 `false` | — |
| `retired_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `location_attribute_type_retired_by_fk` |
| `date_retired` | `datetime(0)` | 默认 `NULL` | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `location_attribute_type_changed_by_fk`：列 `changed_by`。
- 索引 `location_attribute_type_creator_fk`：列 `creator`。
- 索引 `location_attribute_type_retired_by_fk`：列 `retired_by`。

## location_tag

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:1534-1559`（liquibase createTable（changeSet `1782825451946-63`）），12 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `location_tag_id` | `INT` | 主键；自增；非空 | — |
| `name` | `VARCHAR(50)` | 非空；唯一 | — |
| `description` | `VARCHAR(255)` | — | — |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `location_tag_creator` |
| `date_created` | `datetime(0)` | 非空 | — |
| `retired` | `BOOLEAN` | 非空；默认 `false` | — |
| `retired_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `location_tag_retired_by` |
| `date_retired` | `datetime(0)` | 默认 `NULL` | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `location_tag_changed_by` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |

索引明细：

- 索引 `location_tag_changed_by`：列 `changed_by`。
- 索引 `location_tag_creator`：列 `creator`。
- 索引 `location_tag_retired_by`：列 `retired_by`。

## location_tag_map

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:1562-1569`（liquibase createTable（changeSet `1782825451946-64`）），2 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `location_id` | `INT` | 主键；非空；外键 → `location.location_id`（RESTRICT） | — |
| `location_tag_id` | `INT` | 主键；非空；外键 → `location_tag.location_tag_id`（RESTRICT） | `location_tag_map_tag` |

索引明细：

- 主键（复合）：`location_id`、`location_tag_id`。
- 索引 `location_tag_map_tag`：列 `location_tag_id`。

## provider

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:2830-2857`（liquibase createTable（changeSet `1782825451946-103`）），17 列。3.0.x 增量在其后改动本表，列清单已并入：`api/src/main/resources/org/openmrs/liquibase/updates/liquibase-update-to-latest-3.0.x.xml:140-142`（TRUNK-5852-2026-02-23，追加列 description）。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `provider_id` | `INT` | 主键；自增；非空 | — |
| `person_id` | `INT` | 默认 `NULL`；外键 → `person.person_id`（RESTRICT） | `provider_person_id_fk` |
| `name` | `VARCHAR(255)` | — | — |
| `identifier` | `VARCHAR(255)` | — | — |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `provider_creator_fk` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `provider_changed_by_fk` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `retired` | `BOOLEAN` | 非空；默认 `false` | — |
| `retired_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `provider_retired_by_fk` |
| `date_retired` | `datetime(0)` | 默认 `NULL` | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `role_id` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `provider_role_id_fk` |
| `speciality_id` | `INT` | 默认 `NULL`；外键 → `concept.concept_id`（RESTRICT） | `provider_speciality_id_fk` |
| `provider_role_id` | `INT` | 默认 `NULL`；外键 → `provider_role.provider_role_id`（RESTRICT） | `fk_provider_provider_role_id` |
| `description` | `varchar(255)` | — | — |

索引明细：

- 索引 `fk_provider_provider_role_id`：列 `provider_role_id`。
- 索引 `provider_changed_by_fk`：列 `changed_by`。
- 索引 `provider_creator_fk`：列 `creator`。
- 索引 `provider_person_id_fk`：列 `person_id`。
- 索引 `provider_retired_by_fk`：列 `retired_by`。
- 索引 `provider_role_id_fk`：列 `role_id`。
- 索引 `provider_speciality_id_fk`：列 `speciality_id`。

## provider_attribute

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:2860-2890`（liquibase createTable（changeSet `1782825451946-104`）），13 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `provider_attribute_id` | `INT` | 主键；自增；非空 | — |
| `provider_id` | `INT` | 非空；外键 → `provider.provider_id`（RESTRICT） | `provider_attribute_provider_fk` |
| `attribute_type_id` | `INT` | 非空；外键 → `provider_attribute_type.provider_attribute_type_id`（RESTRICT） | `provider_attribute_attribute_type_id_fk` |
| `value_reference` | `TEXT` | 非空 | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `provider_attribute_creator_fk` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `provider_attribute_changed_by_fk` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `voided` | `BOOLEAN` | 非空；默认 `false` | — |
| `voided_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `provider_attribute_voided_by_fk` |
| `date_voided` | `datetime(0)` | 默认 `NULL` | — |
| `void_reason` | `VARCHAR(255)` | — | — |

索引明细：

- 索引 `provider_attribute_attribute_type_id_fk`：列 `attribute_type_id`。
- 索引 `provider_attribute_changed_by_fk`：列 `changed_by`。
- 索引 `provider_attribute_creator_fk`：列 `creator`。
- 索引 `provider_attribute_provider_fk`：列 `provider_id`。
- 索引 `provider_attribute_voided_by_fk`：列 `voided_by`。

## provider_attribute_type

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:2893-2926`（liquibase createTable（changeSet `1782825451946-105`）），18 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `provider_attribute_type_id` | `INT` | 主键；自增；非空 | — |
| `name` | `VARCHAR(255)` | 非空 | — |
| `description` | `VARCHAR(1024)` | — | — |
| `datatype` | `VARCHAR(255)` | — | — |
| `datatype_config` | `TEXT` | — | — |
| `preferred_handler` | `VARCHAR(255)` | — | — |
| `handler_config` | `TEXT` | — | — |
| `min_occurs` | `INT` | 非空 | — |
| `max_occurs` | `INT` | 默认 `NULL` | — |
| `creator` | `INT` | 非空；外键 → `users.user_id`（RESTRICT） | `provider_attribute_type_creator_fk` |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `provider_attribute_type_changed_by_fk` |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `retired` | `BOOLEAN` | 非空；默认 `false` | — |
| `retired_by` | `INT` | 默认 `NULL`；外键 → `users.user_id`（RESTRICT） | `provider_attribute_type_retired_by_fk` |
| `date_retired` | `datetime(0)` | 默认 `NULL` | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

索引明细：

- 索引 `provider_attribute_type_changed_by_fk`：列 `changed_by`。
- 索引 `provider_attribute_type_creator_fk`：列 `creator`。
- 索引 `provider_attribute_type_retired_by_fk`：列 `retired_by`。

## provider_role

来源：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml:2929-2954`（liquibase createTable（changeSet `1782825451946-106`）），12 列。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `provider_role_id` | `INT` | 主键；自增；非空 | — |
| `name` | `VARCHAR(255)` | 非空 | — |
| `description` | `VARCHAR(1000)` | — | — |
| `creator` | `INT` | 非空 | — |
| `date_created` | `datetime(0)` | 非空 | — |
| `changed_by` | `INT` | 默认 `NULL` | — |
| `date_changed` | `datetime(0)` | 默认 `NULL` | — |
| `retired` | `BOOLEAN` | 非空；默认 `false` | — |
| `retired_by` | `INT` | 默认 `NULL` | — |
| `date_retired` | `datetime(0)` | 默认 `NULL` | — |
| `retire_reason` | `VARCHAR(255)` | — | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |

## user_security_state

来源：`api/src/main/resources/org/openmrs/liquibase/updates/liquibase-update-to-latest-3.0.x.xml:225-247`（liquibase createTable（changeSet `20261110-create-user-security-state`）），9 列。本表在 2.9.x 快照里不存在，由 3.0.x 增量迁移建表，属快照口径之外的补充；建表与约束都在上方行号范围内。

| 列 | 类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- |
| `user_security_state_id` | `INT` | 主键；自增；非空 | — |
| `uuid` | `CHAR(38)` | 非空；唯一 | — |
| `user_id` | `INT` | 非空；外键 → `users.user_id` | `user_security_state_user_property_unique`（唯一约束）（复合） |
| `property` | `VARCHAR(255)` | 非空 | `user_security_state_user_property_unique`（唯一约束）（复合） |
| `property_value` | `MEDIUMTEXT` | 非空 | — |
| `creator` | `INT` | 外键 → `users.user_id` | — |
| `date_created` | `DATETIME` | 非空 | — |
| `changed_by` | `INT` | 外键 → `users.user_id` | — |
| `date_changed` | `DATETIME` | — | — |

索引明细：

- 唯一约束 `user_security_state_user_property_unique`（addUniqueConstraint）：列 `user_id`、`property`。

## 来源

- [1] [oss] openmrs/openmrs-core（MPL-2.0）commit `9119330` 的 `api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml`（全部建表）与 `api/src/main/resources/org/openmrs/liquibase/updates/liquibase-update-to-latest-3.0.x.xml`（3.0.x 增量，新装取最新快照后应用，见 `api/src/main/java/org/openmrs/liquibase/ChangeLogVersionFinder.java`）：各表的「来源」行给出 liquibase 元素所在的文件与行号。
