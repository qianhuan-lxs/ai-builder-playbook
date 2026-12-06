# OpenMRS：医疗行业的开源 EMR 数据建模与数据库优化

> 一句话定位：OpenMRS Core 是发展中国家广泛使用的开源电子病历（EMR）平台，Java + Spring + Hibernate（hbm.xml 映射）+ Liquibase 管理表结构；最值得学的是它怎么用「概念字典（concept 体系）+ 多值列 EAV（obs 表）」解决「临床表单永远不固定」的问题，以及一套贯彻 100+ 张表的 `voided/retired` 软删除与审计列约定。

## 概况

| 项 | 内容 |
| --- | --- |
| 仓库 | openmrs/openmrs-core @ commit 9119330（任务给定的快照锚点；快照为 GitHub tarball，无 `.git`，commit 无法本地复核） |
| 行业 | 医疗信息系统（EMR：病人档案、就诊、观测、医嘱、临床程序） |
| 技术栈与数据库 | Java + Spring + Hibernate（`.hbm.xml` 映射）；表结构由 Liquibase 管理：`snapshots/` 存各版本时代的完整建表快照，`updates/` 存逐时代累计升级；DDL 用跨方言通用类型书写（`INT`、`VARCHAR`、`datetime(0)`），面向 MySQL 系数据库，仓库另有 H2 安装配置（`api/src/main/resources/installation.h2.properties`，仅核实文件存在）；二级缓存用 Infinispan |
| 许可证 | **MPL-2.0（Mozilla Public License 2.0）** [1]。依据：快照根目录 `LICENSE:1` 首行即 "Mozilla Public License, version 2.0"，其后为 MPL 2.0 标准条款全文。任务说明中 GitHub 未能自动识别许可证，以快照内 LICENSE 文件为准 |
| 规模 | 约 1.6k–2k star（任务给定约 2000；2026-12 公开检索仅给出区间，未精确核实）[2]；**120 张表**。口径：最终 schema = 快照 `snapshots/schema-only/liquibase-schema-only-2.9.x.xml` 里全部 119 个 `<createTable>`，加上其后 3.0.x 增量新建的 `user_security_state`（`updates/liquibase-update-to-latest-3.0.x.xml:225-247`）；快照建表含少量基础设施表（shedlock 锁表、序列化与调度设施、HL7 队列），严格业务口径约 111 张。数法：`grep -c '<createTable' <快照文件>` = 119，加增量建表 1 张 = 120 |
| Schema 文件 | 建表快照：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml`（最新时代完整 schema，下文简写 `snap.xml`）；预置数据：`api/src/main/resources/org/openmrs/liquibase/snapshots/core-data/`；增量升级：`api/src/main/resources/org/openmrs/liquibase/updates/`（12 个文件）；ORM 映射：`api/src/main/resources/org/openmrs/api/db/hibernate/*.hbm.xml` |

迁移组织方式值得注意：`api/src/main/resources/liquibase-update-to-latest.xml:23` 只做一件事——`<include>` 最新时代的增量文件。新装走「完整快照 + 少量收尾」，老库走逐时代累计升级（`updates/` 下 12 个文件，其中 2.0.x 时代一个文件就有 651 个 changeSet，以 `grep -c '<changeSet'` 计）。

## 这个项目要解决的建模难题

1. **表单永远不固定**：不同诊所、科室、年代采集的字段完全不同，还要求按字段统计检索。答案是以概念字典驱动的 EAV：`obs` 表用一组 `value_*` 列承接任意类型的值，值的类型由 `concept_id` 指向的概念定义。
2. **受控医学词汇**：「疟疾」有全称、简称、各语言同义词，还是某个问题的候选答案。concept 体系把「术语」本身建成主数据：多行名称、数据类型、分类、集合归属、答案选项、外部编码映射全部表化、可本地化、可退役。
3. **一个病人多个标识**：同一人在不同站点有不同病历号，格式与唯一性规则由站点自定（全局唯一/可重复/院内唯一三态）。patient_identifier 用「标识值 + 标识类型」解决，唯一性规则放应用层按类型配置执行。
4. **临床数据不允许物理删除**：病历是法律与临床证据。全库统一 `voided` 软删除四件套（标记 + 操作人 + 时间 + 原因），字典类数据用语义相同的 `retired` 四件套；修改走「新行指回旧行」的修订链。
5. **就诊流程的三层时间结构**：一次到院（visit）包含多次交互（encounter），交互产生观测（obs）与医嘱（orders）；慢病管理还有跨就诊的 program 状态机。层级与状态都需要时间区间而非单点时间。

## 骨干实体关系

```mermaid
erDiagram
    person ||--|| patient : "共享主键 1:0..1"
    person ||--o{ person_name : "多个名字"
    person ||--o{ person_attribute : "类型化扩展属性"
    person ||--o{ obs : "观测值"
    patient ||--o{ patient_identifier : "多标识"
    patient_identifier }o--|| patient_identifier_type : "格式与唯一性规则"
    concept ||--o{ concept_name : "多语言名称"
    obs }o--|| concept : "问题概念"
    obs }o--o| encounter : "就诊内"
    encounter }o--o| visit : "到院内"
    encounter ||--o{ orders : "开出处方"
    patient ||--o{ patient_program : "加入程序"
    patient_program ||--o{ patient_state : "状态区间"
    users }o--|| person : "用户即人"
    users }o--o{ role : "经 user_role"
```

未画入但重要的关系：`role/privilege/role_privilege/role_role/user_role` 构成可继承的 RBAC（`snap.xml:3096-3124`）；`concept_set`/`concept_answer` 让概念互为集合成员与候选答案；`obs` 自引用 `obs_group_id` 把多行观测编成组（`api/src/main/resources/org/openmrs/api/db/hibernate/Obs.hbm.xml:91-96`）；orders 与 drug_order/test_order/referral_order 共享主键（单表继承）。

## 子域与深读

全部业务表按子域的全景清单见 [object-map](../detail/health-openmrs/object-map.md)。每个子域每张表的全部字段见「表结构」一列的文件，由提取脚本从源码生成，不做概括。

| 子域 | 解决什么问题 | 表数 | 深读 | 表结构 |
| --- | --- | --- | --- | --- |
| 概念字典 | 医学术语当主数据：名称/类型/集合/答案/外部映射 | 22 | [concept-dictionary](../detail/health-openmrs/concept-dictionary.md) | [schema](../detail/health-openmrs/schema/concept-dictionary.md) |
| 人与病人身份 | 人≠病人、多标识、名字地址、合并与关系 | 16 | [patient-and-visit](../detail/health-openmrs/patient-and-visit.md) | [schema](../detail/health-openmrs/schema/patient-and-visit.md) |
| 就诊与观测 | visit>encounter>obs 三层时间结构与诊断 | 14 | [obs-and-forms](../detail/health-openmrs/obs-and-forms.md) | [schema](../detail/health-openmrs/schema/obs-and-forms.md) |
| 表单引擎 | 采集界面元数据化，改版不动库 | 6 | [obs-and-forms](../detail/health-openmrs/obs-and-forms.md)（同篇） | [schema](../detail/health-openmrs/schema/form-engine.md) |
| 医嘱与发药 | 单表继承医嘱、修订链、医嘱集、发药回执 | 21 | [orders-and-dispense](../detail/health-openmrs/orders-and-dispense.md) | [schema](../detail/health-openmrs/schema/orders-and-dispense.md) |
| 程序与病人状态 | 慢病程序与区间状态机 | 8 | [patient-and-visit](../detail/health-openmrs/patient-and-visit.md)（含程序节） | [schema](../detail/health-openmrs/schema/programs-and-states.md) |
| 用户、权限与站点 | 字符串主键 RBAC、站点树与标签 | 17 | 见全景对应小节 | [schema](../detail/health-openmrs/schema/users-and-locations.md) |
| 平台设施 | 配置/调度/锁/事件外发/HL7 队列 | 16 | 见全景对应小节 | [schema](../detail/health-openmrs/schema/platform.md) |

## 骨干表逐列解读

以下 18 张骨干表覆盖全部核心子域；每张按「用途 → 表结构 → 非显然列 → 主要查询与索引」展开。常规列（自增主键、审计四列 `creator/date_created/changed_by/date_changed`、voided/retired 四件套、uuid）先在此统一说明，各表不再重复：**几乎所有表都带这套约定**，来源见 person 表（`snap.xml:2480-2493`）。

### 1. person —— 自然人基座与全库约定的样板

用途：与「是否是病人」无关的自然人记录；patient/users/provider 都共享它的主键。

表结构（`snap.xml:2466-2500`）：自增主键 + 审计/voided/uuid 常规列。

非显然列：`gender VARCHAR(50)`（:2470）；`birthdate` + `birthdate_estimated`（:2471-2474，估算位是低保真环境必需）；`dead`/`death_date`/`cause_of_death`（概念外键）+ `cause_of_death_non_coded` 兜底文本（:2475-2499）；`birthtime` 与日期分立（:2498）。伴表 `person_name`（:2656-2691）：`preferred` 标首选 + 八段名（given/middle/family 系列等，:2666-2673），voided 级。

主要查询与索引：按名查人——`name_for_person(person_id)`（`snap.xml:4512`）+ concept 检索惯例；void 语义契约见 `api/src/main/java/org/openmrs/Voidable.java:16-21`（void 病人级联失效其观测）。

### 2. patient —— 与 person 共享主键的病人切面

用途：「这个人以病人身份就医」的切面表。

表结构（`snap.xml:2264-2285`）：`patient_id INT` 主键**无自增**（:2265-2266）——复用 person 主键；业务列仅 `allergy_status` 默认 "Unknown"（:2282-2284）。

设计意图：IS-A 继承的共享主键实现，patient IS person 就是一个 JOIN；扩展走 attribute 体系而非加列。

主要查询与索引：病人列表走 person join patient；无独立索引证据（主键即 person_id）。

### 3. patient_identifier —— 带类型的多标识

用途：一个病人的多个病历号（国家 ID/保险号/院内号）。

表结构（`snap.xml:2288-2323`）：`identifier VARCHAR(50)`（:2295-2297）、`identifier_type`（:2298-2300）、`preferred`（:2301-2303）、`location_id`（发号站点，:2304）、`patient_program_id` 可空（程序内编号，:2322）。

主要查询与索引：按病历号找病人——`identifier(identifier)` 索引（`snap.xml:4167`）；病人的全部标识——`idx_patient_identifier_patient`（:4202）。

### 4. patient_identifier_type —— 标识规则表

用途：定义一种标识的格式、校验与唯一性范围。

表结构（`snap.xml:2326-2362`）：`format`（正则）、`format_description`、`validator`（校验器类名）、`check_digit`、`required`、`location_behavior`、`uniqueness_behavior VARCHAR(50)`（:2330-2359）+ retired 四件套。

设计意图：唯一性三态 `UNIQUE/NON_UNIQUE/LOCATION`（`api/src/main/java/org/openmrs/PatientIdentifierType.java:60-77`）——「院内唯一」表达不了为数据库约束，由 `PatientIdentifierValidator.java:103,119-120` 按行为分支校验；数据库只有普通索引 `defines_identifier_type`（`snap.xml:3781`）。新增标识类型零 DDL。

主要查询：标识录入时的格式与唯一性校验——读类型行 + 应用层分支。

### 5. person_attribute —— 简化版类型化 EAV

用途：person 的可扩展属性（籍贯、职业等部署方自定义项）。

表结构（`snap.xml:2555-2585`）：`person_id` + `person_attribute_type_id` + `value VARCHAR(50)`（:2562-2564，注意长度上限）。类型表 `person_attribute_type`（:2588-2620）：`format` 正则、`foreign_key`（老式表关联）、`searchable`（声明可按此查人）、`edit_privilege`、`sort_weight`。

主要查询与索引：查重/查人走 `identifies_person(person_id)`（`snap.xml:4177`）+ searchable 类型索引（:3546）。

### 6. concept —— 概念骨架：类型与分类都是数据

用途：全系统的术语主数据骨架；obs 的值类型、医嘱条目、诊断编码都指向它。

表结构（`snap.xml:169-203`）：自增主键 + 审计/retired/uuid 常规列。

非显然列：`datatype_id`/`class_id` 外键到字典表（:179-184）——值类型（Numeric/Text/Coded…）与分类（Drug/Diagnosis…）本身是数据行，加类型零 DDL；`is_set`（:185-187）标记集合；`short_name`/`description`（:176-177）是遗留冗余名列，语义已下沉子表。

主要查询与索引：概念被高频读取，Hibernate 二级缓存兜底——Concept 区缓存 10000 条、过期 -1（`api/src/main/resources/hibernate.default.properties:43-45`）。

### 7. concept_name —— 名称是行不是列

用途：概念的多语言、多类型名称。

表结构（`snap.xml:418-448`）：`concept_id` 可空（提案期先有名，:422）、`name VARCHAR(255)`（:423-425）、`locale` + `locale_preferred`（:426-429）、`concept_name_type`（全称/简称/同义词等语义类型，:436）、voided 四件套（:437-442）。

设计意图：改名 = void 旧行 + 加新行，历史病历引用的旧名可追溯。

主要查询与索引：按名找概念——`name_of_concept(name)`（`snap.xml:4522`）；列概念全部名称——`name_for_concept(concept_id)`（:4507）。

### 8. concept_set / concept_answer —— 集合与答案都是行对

用途：「生命体征」这类清单（set）与「咳嗽的候选答案」这类选项（answer）。

表结构：concept_set（`snap.xml:693-713`）= `(concept_id, concept_set)` 两列互指 + `sort_weight`（:697-703）；concept_answer（:206-225）= `answer_concept` 与 `answer_drug` 二选一可空（:213-214）+ `sort_weight`（:221）。

设计意图：集合不分层，套娃集合把集合行当成员即可；答案可以是药品，临床问题直接把药当选项。

主要查询：展开集合/答案按 concept_id 过滤——字典读路径被二级缓存覆盖（见第 6 张）。

### 9. concept_numeric —— 数值型概念的六档参考范围

用途：数值概念的正常/危急/绝对上下限与单位。

表结构（`snap.xml:489-505`）：`hi_absolute/hi_critical/hi_normal/low_absolute/low_critical/low_normal` + `units` + `allow_decimal` + `display_precision`。

设计意图：参考范围跟概念走（「收缩压正常上限 140」是术语属性），obs 级另有实例覆盖表 `obs_reference_range`（:1768-1784，obs_id 唯一即 1:1）。

主要查询：观测录入时按 concept_id 取范围判异常——1:1 主键直查。

### 10. obs —— 多值列 EAV，一张表吃下所有临床观测

用途：全部临床采集数据。

表结构（`snap.xml:1716-1765`）：三列定位非空——`person_id`（:1720）、`concept_id`（:1723）、`obs_datetime`（:1728）；七个互斥可空值列 `value_coded/value_coded_name_id/value_drug/value_datetime/value_numeric/value_text/value_complex` + `value_modifier`（:1735-1742）；`obs_group_id` 自引用分组（:1732）；`accession_number`（:1733）；`previous_version` + `status` 默认 FINAL + `form_namespace_and_path`（:1759-1763）；`interpretation`（:1764）。

设计意图：值列互斥由概念 datatype 在应用层保证（无 CHECK）；修改 = 新行指回旧行（`api/src/main/java/org/openmrs/Obs.java:1193-1205`），历史不覆写；分组在 Hibernate 是自引用一对多（`Obs.hbm.xml:91-96`，inverse + cascade）。

主要查询与索引：某概念最新值——`obs_concept(concept_id)`（`snap.xml:4537`）+ `obs_datetime_idx`（:4542）；病人时间线——`person_obs(person_id)`（:5047）；交互内采集——`encounter_observations(encounter_id)`（:3986）；分组展开——`obs_grouping_id`（:4552）；答案统计——`answer_concept(value_coded)`（:3516）；医嘱结果——`obs_order(order_id)`（:4572）。

### 11. form —— 表单定义与发布态

用途：采集表单的元数据壳。

表结构（`snap.xml:1207-1245`）：`version`/`build`/`published`/`xslt`/`template`（:1209-1215）+ `encounter_type` 绑定（:1215）+ retired（注意列名 `retired_reason`，与其他表的 retire_reason 拼写不同，:1218）。

伴表 `form_field`（:1245-1279）：`form_id + field_id` + 排布四列（`field_number/field_part/page_number/parent_form_field`，:1248-1252）+ `min/max_occurs`/`required`（:1253-1255）+ `sort_weight`——页面结构全部是数据。索引 `field_within_form(field_id)`（`snap.xml:4066`）。

主要查询：渲染表单按 form_id 取 field 有序集合；老引擎 field 可经 `table_name/attribute_name`（:1137-1139）直连目标表列，新引擎走 `form_resource` 引用外部渲染器（:1279-1304）。

### 12. encounter —— 诊疗交互容器

用途：挂号、门诊、检验等一次交互。

表结构（`snap.xml:963-996`）：`encounter_type`/`patient_id`/`encounter_datetime` 非空（:967-983）；`form_id`/`location_id`/`visit_id` 可空（:974,992）。

设计意图：visit_id 可空是历史包袱（visit 后引入）；类型字典带 `edit_privilege/view_privilege`（:1101-1131）。

主要查询与索引：病人就诊史——`encounter_patient(patient_id)`（`snap.xml:3991`）+ `encounter_datetime_idx`（:3911）；表单溯源——`encounter_form(form_id)`（:3961）。医护参与拆 `encounter_provider`（encounter_id + provider_id + encounter_role_id，:1040-1073），角色字典 encounter_role（:1073-1101）；诊断独立 `encounter_diagnosis`（coded/non-coded 三轨 + certainty + dx_rank，:999-1040）。

### 13. visit —— 用可空终点表达「还在院里」

用途：一次到院（可含多个 encounter）。

表结构（`snap.xml:3299-3332`）：`date_started` 非空 + `date_stopped` 可空（:3309-3312）；`indication_concept_id`（来院原因也是概念，:3313）；`location_id`（:3314）。

主要查询：在院名单 = `date_stopped IS NULL`；就诊统计按 visit_type/location 过滤。

### 14. orders —— 单表多类型医嘱 + 修订链

用途：药品/检验/转诊等全部医嘱的父表。

表结构（`snap.xml:2168-2229`）：定位五列非空——`order_type_id`/`concept_id`/`orderer`/`encounter_id`/`patient_id`（:2172-2204）；修订链三件套——`order_number`（业务编号，:2212-2214）、`previous_order_id`（:2215）、`order_action`（:2216-2218）；生命周期时间列——`date_activated`/`scheduled_date`/`auto_expire_date`/`date_stopped`（:2185-2223）；`urgency` 默认 ROUTINE + `care_setting`（:2209-2222）；履行侧 `fulfiller_status`/`fulfiller_comment`（:2226-2227）。

设计意图：改医嘱 = 新单指回旧单，`order_number` 修订前后共用、对外稳定；类型开放靠 order_type 字典（`java_class_name` 映射子类型实体，:2126-2158）。

主要查询与索引：病人医嘱——`order_for_patient(patient_id)`（`snap.xml:4622`）；交互医嘱——`orders_in_encounter(encounter_id)`（:4837）；停用统计——`discontinued_because`（:3831）。

### 15. drug_order —— 共享主键的子类型表

用途：药品医嘱的专属参数（检验/转诊同理有 test_order/referral_order）。

表结构（`snap.xml:904-930`）：主键 `order_id` 无自增——与 orders 共享主键的单表继承；`dose`/`dose_units`/`frequency`/`route`（全是概念外键）、`quantity`/`num_refills`、`as_needed`（PRN）、`dispense_as_written`、`drug_inventory_id`、`drug_non_coded` 兜底。

设计意图：剂量单位与频次是字典概念而非字符串，处方审核有字典可依；药品字典 `drug` 绑 concept + 剂型/强度/日剂量上下限（:852-889），复方拆 `drug_ingredient`（:889-904）。

主要查询：药房待发 = care_setting/urgency 过滤 join drug_order；发药回执独立在 `medication_dispense`（`drug_order_id` + status + 换发审计三列 `was_substituted/substitution_type/substitution_reason`，:1572-1626）。

### 16. patient_program —— 慢病程序的加入行

用途：病人加入某治疗程序（结核/HIV 随访）。

表结构（`snap.xml:2365-2396`）：`program_id` + `date_enrolled`/`date_completed` + `outcome_concept_id`（结局也是概念）+ `location_id`（:2375-2378）。

设计意图：程序定义 `program` 本身绑 concept（:2709-2712）——程序复用字典体系。

主要查询与索引：在管病人——`program_for_patient(program_id)`（`snap.xml:5112`）+ date_completed IS NULL。

### 17. patient_state —— 状态即区间的状态机

用途：程序内的状态轨迹。

表结构（`snap.xml:2432-2463`）：`state`（指向 program_workflow_state 字典，initial/terminal 布尔标起止态，:2797-2830）+ `start_date`/`end_date` 区间（:2442-2443）+ `encounter_id`（哪个交互触发，:2462）。

设计意图：一行一个状态区间，当前状态 = `end_date IS NULL` 的行；状态历史永远可重建，不存「当前状态」冗余列。

主要查询与索引：当前状态查询按 patient_program_id 前缀扫区间；状态分布按 `state_for_patient(state)`（`snap.xml:5312`）。

### 18. users —— 用户即人 + 字符串主键 RBAC

用途：登录账号。

表结构（`snap.xml:3260-3296`）：`person_id` 非空（:3280-3282，用户是 person 的角色行）；`system_id VARCHAR(50)` 业务编号（:3264-3265）；`password` + `salt` 各 VARCHAR(128)（:3268-3269）；`secret_question/answer`（:3270-3271）；`email` 唯一（:3293-3295）；`uuid` 未设唯一（:3289-3291，与多数表不同，原因未核实）；retired 四件套。

伴表 RBAC：`role`（角色名即主键，:3096-3104）、`privilege`（权限名即主键，:2694-2702）、`role_privilege`（复合主键，:3107-3114）、`role_role`（父子继承，:3117-3124）、`user_role`（:3250-3260）。继承是数据行，环检测在应用层。

主要查询：登录按 username/email；鉴权沿 user→role→role_role 递归展开权限（缓存覆盖，见「性能」）。

## 性能与数据库优化

1. **外键列几乎全部单列索引**：120 张表配 468 个 `createIndex`、451 个外键约束（快照命令计数 466/448，另加 3.0.x 增量的 users 2 个索引与 user_security_state 3 个外键，见概况）。样例：obs 的 `encounter_observations`（`snap.xml:3986`）、patient_identifier 的 `idx_patient_identifier_patient`（:4202）、orders 的 `order_for_patient`（:4622）。判断：这是「FK 即索引」纪律，外键检查与 JOIN 不走全表。
2. **审计列也建索引**：`person_attribute` 的 changed_by/creator/voided_by 各有索引（`snap.xml:3536-3561`），encounter/patient/form 等表的 creator/changed_by/retired_by 同样（:5462-5647 一带）。判断：服务管理页查询按操作人过滤，成本意识强的项目未必抄。
3. **obs 热路径全覆盖**：EAV 表的五个高频谓词列全部单列索引——concept_id（:4537）、obs_datetime（:4542）、obs_group_id（:4552）、encounter_id（:3986）、value_coded（:3516）。
4. **名称与标识检索**：`concept_name(name)`（:4522）、`patient_identifier(identifier)`（:4167）。
5. **Hibernate 二级缓存 + 查询缓存（Infinispan）**：`api/src/main/resources/hibernate.default.properties:33-36` 开启二级缓存与查询缓存，默认 read-write 并发策略；:39 注释明言 "Reference data is cached indefinitely"，Concept/User/Privilege 区缓存 10000 条、过期 -1（:43-51）。判断：字典读多改少，缓存命中率极高——这是 EAV + 字典架构的性能支柱。
6. **自引用分组的懒加载**：obs 组成员 set 为 inverse + lazy（`Obs.hbm.xml:94-96`），展开一组只查子行；级联删除交给 cascade。
7. **快照 + 累计升级的迁移策略**：新装执行时代快照一次到位，升级走 `updates/` 逐时代累计（2.0.x 文件 651 个 changeSet、3.0.x 21 个，grep 计数），入口 `api/src/main/resources/liquibase-update-to-latest.xml:23` 只 include 最新时代——避免新装回放数千历史 changeSet。
8. **未读到**：表分区/分表、表达式索引、预聚合/物化视图、全文检索专建（MySQL LIKE + 普通索引）；连接池用 c3p0（`api/src/main/resources/c3p0-config.xml` 存在，参数未读）。判断：跨方言兼容优先，放弃了方言专属优化。

## 可迁移的建模模式

| 模式 | 一句话 | 本项目证据 |
| --- | --- | --- |
| 软删除 | 全库统一 voided（业务）/retired（字典）四件套：标记+操作人+时间+原因，级联失效语义写进接口注释 | `snap.xml:2486-2491`、:2609-2614；`Voidable.java:16-21` |
| 审计与历史版本 | 每表固定 creator/date_created/changed_by/date_changed + uuid；修订走新行指回旧行 | `snap.xml:2480-2493`；`Obs.java:1193-1205` |
| 自定义字段（EAV） | 值按原生类型拆多个可空列，类型由字典概念声明；分组用自引用列；简化版是「类型表+单值列」 | `snap.xml:1723-1742`、:1732、:2555-2585 |
| 身份与凭据映射 | 多标识=值+类型两列，格式/校验器/唯一性三态存类型表由应用层执行 | `snap.xml:2288-2362`；`PatientIdentifierType.java:60-77` |
| 状态机 | 状态即区间行（start/end date），当前态=end 为 NULL；终态是字典布尔位 | `snap.xml:2432-2463`、:2797-2830 |
| 权限与 ACL | 字符串主键 RBAC 五表 + 角色父子继承表 | `snap.xml:3096-3124`、:2694-2702 |
| 任务与队列 | 领域事件落库外发（状态/错误计数/已完成监听者）；HL7 消息按队列/错误/归档分表 | `snap.xml:2232-2261`、:1370-1413 |

## 来源

- [1] [oss] openmrs/openmrs-core @ 9119330 快照（MPL-2.0，`LICENSE:1`，快照经 GitHub tarball 获取）；建表快照 `api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml`；ORM 映射 `api/src/main/resources/org/openmrs/api/db/hibernate/*.hbm.xml`；实体与校验器 `api/src/main/java/org/openmrs/`
- [2] [doc] GitHub 仓库 openmrs/openmrs-core（star 数仅检索到区间值，2026-12）；缓存配置为快照内 `api/src/main/resources/hibernate.default.properties:30-51`

## 未核实

- `concept_name_type`、`order_action`、`urgency`、`obs.status`、`order_set.operator` 等枚举列的具体取值清单（未读对应常量或 core-data 预置数据）。
- `obs.value_group_id` 与 `obs_group_id` 并存的缘由。
- `users.uuid` 未设唯一约束是否有意。
- c3p0 连接池参数（文件存在但未读）。
- Infinispan 分区配置（`infinispan-api.xml` 未读）。
- star 数精确值（检索只给出 1.6k–2k 区间，任务说明约 2000）。
- 表单引擎 published 流转、obs 值列互斥校验、程序状态区间不重叠校验的代码位置——详见各深读的未核实小节。
