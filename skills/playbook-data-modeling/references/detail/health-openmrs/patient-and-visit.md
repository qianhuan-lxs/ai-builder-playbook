# OpenMRS 子域深读：患者身份与就诊结构

> 基线：openmrs/openmrs-core @ 9119330（GitHub tarball 只读快照）。`路径:行号` 相对快照根目录；`snap.xml` 指 `api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml`。

> 本篇涉及的 2 个子域，每张表的全部字段分别见 [schema/patient-and-visit.md](schema/patient-and-visit.md)、[schema/programs-and-states.md](schema/programs-and-states.md)。

## 1. 这个子域解决什么业务问题

医院信息系统里「病人」远比一张 users 表复杂：

1. **人 ≠ 病人**：同一个人可能既是病人又是员工（医生也能生病），系统必须把「自然人」和「病人身份」分开。
2. **一个病人多个标识**：国家 ID、保险号、院内病历号并存，每个站点的编号格式与唯一性规则不同，还会换发。
3. **名字不止一个**：正式名、昵称、婚后姓、非拉丁文字名并存，还要区分「首选」。
4. **就诊有三层时间结构**：一次到院（visit）包含多次交互（encounter，挂号、检验、复诊），每次交互产生数据；「还在院里」是一种合法状态。
5. **数据会出错**：重复建档要合并、录入错误要作废——但临床数据是法律证据，不能物理删除。
6. **慢病要跨就诊追踪**：病人加入某个治疗程序，程序内有状态流转，结局要记录。

OpenMRS 用「person 基座 + patient 切面共享主键」处理 1，用「标识 + 标识类型规则表」处理 2-3，用「visit > encounter 的可空终点区间」处理 4，用「voided 四件套 + 合并日志」处理 5，用「patient_program + patient_state 区间行」处理 6。

## 2. 实体与关系

```mermaid
erDiagram
    person ||--|| patient : "共享主键 1:0..1"
    person ||--o{ person_name : "多名字"
    person ||--o{ person_address : "多地址"
    person ||--o{ person_attribute : "类型化属性"
    person ||--o{ person_merge_log : "合并记录"
    patient ||--o{ patient_identifier : "多标识"
    patient_identifier }o--|| patient_identifier_type : "标识规则"
    patient ||--o{ visit : "到院"
    visit ||--o{ encounter : "交互"
    patient ||--o{ patient_program : "加入程序"
    patient_program ||--o{ patient_state : "状态区间"
    person ||--o{ relationship : "人际关系"
```

## 3. 逐表解读：非显然列、约束与索引

### person（`snap.xml:2466-2500`）

- `gender VARCHAR(50)`（:2470）：宽松长度容纳本地化取值。
- `birthdate` + `birthdate_estimated BOOLEAN`（:2471-2474）：欠发达地区生日常是估算的，估算标记让统计能排除噪声。`deathdate_estimated`（:2495-2497）同理。
- `dead/death_date/cause_of_death`（:2475-2479）：死因是指向 concept 的外键，`cause_of_death_non_coded`（:2499）是字典缺失时的兜底文本——「coded/non_coded 双轨」在全库反复出现。
- `birthtime time`（:2498）：与 birthdate 分开——出生时刻常比日期更不可靠。
- voided 四件套（:2486-2491）+ uuid 唯一（:2492-2493）。void 语义见 `api/src/main/java/org/openmrs/Voidable.java:16-21`：void 病人则其观测全部级联失效。

索引：`changed_by`/`creator`/`voided_by` 审计列索引（`snap.xml:5412,5502,5647`）。

### patient（`snap.xml:2264-2285`）

- `patient_id INT` 主键**无自增**（:2265-2266）：与 person 共享主键，插入病人 = 插 person 行 + 复用其 id。判断：共享主键继承让「patient IS-A person」在 SQL 里就是一个 JOIN，避免了两表 ID 映射表。
- 业务列只有 `allergy_status VARCHAR(50)` 默认 "Unknown"（:2282-2284）：病人切面最初几乎为空，扩展都在 attribute 体系里。
- 过敏明细独立成族：`allergy`（coded/non_coded 双轨 + severity_concept_id，:16-52）与 `allergy_reaction`（:52-67）；病情条目独立在 `conditions`（coded/non_coded + previous_version + clinical/verification_status，:743-783）——与 obs 同构的修订链。

### patient_identifier / patient_identifier_type（`snap.xml:2288-2362`）

- identifier：`identifier VARCHAR(50)` + `identifier_type` + `preferred` + `location_id`（发号站点，:2295-2304）+ voided + uuid；`patient_program_id` 可空（程序内编号，:2322）。
- type：`format VARCHAR(255)`（正则）、`format_description`、`validator VARCHAR(200)`（校验器 Java 类名）、`check_digit BOOLEAN`、`required`、`location_behavior`、`uniqueness_behavior VARCHAR(50)`（:2330-2359）+ retired 四件套。
- **唯一性三态**：`UNIQUE / NON_UNIQUE / LOCATION`（`api/src/main/java/org/openmrs/PatientIdentifierType.java:60-77`）。「院内唯一」这种按 location 作用域的条件唯一 SQL 约束表达不了，由应用层执行：`api/src/main/java/org/openmrs/validator/PatientIdentifierValidator.java:103,119-120` 分支校验，`HibernatePatientDAO.java:662` 处理 LOCATION 情形。数据库只有普通索引：`identifier(identifier)`（`snap.xml:4167`）、`idx_patient_identifier_patient`（:4202）、`defines_identifier_type`（:3781）。

### person_name / person_address（`snap.xml:2656-2691`、`:2503-2555`）

- name：`preferred` + 八段名（prefix/given/middle/family_name_prefix/family_name/family_name2/family_name_suffix/degree，:2666-2673）+ voided。索引 `name_for_person(person_id)`（`snap.xml:4512`）。
- address：与 location 同构的地址列 + `latitude/longitude` + `start_date/end_date`（:2508-2516）——地址也是带区间的历史行；`preferred` 标当前地址。索引 `address_for_person(person_id)`（:3441）。

### person_attribute / person_attribute_type（`snap.xml:2555-2620`）

- attribute 的 `value VARCHAR(50)`（:2562-2564）——注意只有 50 字符，这是与 concept_attribute（TEXT value_reference）的差别。判断：简化 EAV 的值列长度是当初拍板的硬约束，扩容要迁移。
- attribute_type：`format`（正则）、`foreign_key INT`（「这个属性其实指向某表某行」的老式关联，:2597）、`searchable`（:2598-2600，声明可用于查人）、`edit_privilege`（:2615）、`sort_weight`（:2616）。
- 索引：`identifies_person(person_id)`（`snap.xml:4177`）、searchable 标记索引（:3546）。

### person_merge_log（`snap.xml:2623-2653`）

- `winner_person_id` + `loser_person_id`（:2627-2632）+ `merged_data TEXT`（:2639-2641，全量留痕）+ voided（合并本身也可作废，:2647-2652）。
- 判断：合并日志独立成表而非写通用审计，因为「谁被并进谁」是要高频反查的实体关系，不是日志。

### visit / visit_type / visit_attribute 族（`snap.xml:3299-3433`）

- visit：`date_started` 非空 + `date_stopped` 可空（:3309-3312）——NULL 即「还在院里」；`indication_concept_id`（:3313）来院原因也是概念；`location_id`（:3314）。
- 判断：visit 是 2.x 才引入的概念（encounter 先于它存在），所以 encounter.visit_id 可空（:992）——历史与兼容的活化石。

### encounter 族（`snap.xml:963-1131`）

- encounter：`encounter_type`/`patient_id`/`encounter_datetime` 非空，`form_id`/`location_id`/`visit_id` 可空（:967-995）。
- encounter_provider（:1040-1073）：`encounter_id + provider_id + encounter_role_id`——一次交互多个医护、各司其职（主诊/协助）。判断：把「谁参与的」从 encounter 单列拆成多对多带角色，是病历法律效力的要求。
- encounter_role（:1073-1101）：交互角色字典。
- encounter_type：带 `edit_privilege`/`view_privilege`（:1108-1110）——类型级权限。
- encounter_diagnosis（:999-1040）：`diagnosis_coded`/`diagnosis_non_coded`/`diagnosis_coded_name` 三轨 + `certainty`（疑似/确诊）+ `dx_rank`（主次诊断排序）+ `condition_id`（可关联 conditions 表）。
- 索引：`encounter_patient(patient_id)`（`snap.xml:3991`）、`encounter_datetime_idx`（:3911）、`encounter_form(form_id)`（:3961）、`encounter_location`（:3976）。

### patient_program / patient_state / program 族（`snap.xml:2365-2830`）

- program：`concept_id`（程序即概念）+ `outcomes_concept_id`（结局集合概念，:2709-2712）。
- patient_program：`date_enrolled`/`date_completed`/`outcome_concept_id`（结局也是概念）/`location_id`（:2375-2378）+ attribute 伴表（:2399-2432）。
- patient_state：`state`（指向 program_workflow_state）+ `start_date`/`end_date` 区间 + `encounter_id`（哪个交互触发的，:2462）+ `form_namespace_and_path`（:2461）。当前状态 = `end_date IS NULL` 的行。
- program_workflow / program_workflow_state：工作流与状态字典，`initial`/`terminal` 布尔标起止态（:2802-2804）。
- `concept_state_conversion`（:716-729）：程序状态与概念的双向桥接——状态语义进字典。
- 索引：`program_for_patient(program_id)`（`snap.xml:5112`）、`state_for_patient(state)`（:5312）。
- 判断：状态即数据、历史即行——「病人现在什么状态」永远可以由区间重建，不存「当前状态」冗余列。

### relationship 族（`snap.xml:2957-3042`）

- relationship：`person_a` + `relationship`（类型）+ `person_b` + `start_date`/`end_date`（:2959-2965）——有向边 + 区间；索引双向各一（`person_a_is_person` :4982、`person_b_is_person` :4997）。
- relationship_type：`a_is_to_b` / `b_is_to_a` 双向称谓（「父母-子女 / 子女-父母」）+ `weight`（:3006-3010）。判断：双向措辞进字典，避免「关系方向存反」的脏数据争议。

### cohort 族（`snap.xml:111-169`）

- cohort：命名的病人分组定义（voided）；cohort_member：`cohort_id + patient_id + start_date/end_date`——成员也带区间，进出组是历史不是覆盖。

## 4. 状态机与不变量

- **身份分裂不变量**：patient 行存在 ⇔ person 行存在（共享主键）；「让 person 变成 patient」是插一行而不是改列。
- **标识唯一性不变量**：由 `uniqueness_behavior` 三态在应用层保证（`PatientIdentifierValidator.java:103-120`）——数据库层无防线，导入数据必须走服务层。
- **void 传播不变量**：void person 级联 void 其观测（`Voidable.java:16-21`）；void encounter 的级联边界由服务层保证。
- **就诊区间不变量**：`date_stopped >= date_started`；进行中 = NULL 终点。encounter 可以没有 visit（visit_id 可空），但新数据应挂 visit——约定而非约束。
- **程序状态不变量**：同一 patient_program 的状态区间不重叠（应用层保证，未读到数据库约束）；终态（terminal state）后不可再入新状态。

## 5. 典型查询与支撑索引

| 查询 | 支撑索引 |
| --- | --- |
| 按病历号找病人 | `patient_identifier(identifier)`（`snap.xml:4167`）等值 + 类型/位置过滤 |
| 病人的全部标识 | `idx_patient_identifier_patient`（:4202） |
| 按名字查人 | `name_for_person(person_id)`（:4512）+ person_name(name) 检索 |
| 病人的就诊史 | `encounter_patient(patient_id)`（:3991）+ `encounter_datetime_idx`（:3911） |
| 病人的程序与当前状态 | `program_for_patient`（:5112）+ patient_state 区间谓词 |
| 病人的可搜索属性查重 | person_attribute_type.searchable 索引（:3546）定位类型后按值扫描 |
| 合并前查重复档案 | `identifies_person`（:4177）+ name/address 索引组合 |
| 关系网络（家属联系人） | relationship 双向索引（:4982,4997） |
| 按站点的在管病人 | patient_identifier 的 `location_id` 列（:2304）+ identifier_type 过滤（索引未核实） |
| 病人的过敏与病情清单 | allergy/conditions 按 patient_id（外键列存在，索引未核实） |

补充两点读法：

- `preferred` 标志在三个身份表里重复出现（person_name:2660、person_address:2508、patient_identifier:2301）——「多条并列事实 + 一条首选」是身份域的统一习语，查询端永远可以 `ORDER BY preferred DESC LIMIT 1` 取默认值。
- 审计列索引（creator/changed_by/voided_by）在本子域覆盖最全（`snap.xml:5412-5647` 一带），说明管理后台按操作人追责是真实高频路径。

## 6. 取舍与坑

- **值得抄**：person/patient 共享主键的 IS-A 继承；标识类型规则表（格式/校验器/唯一性三态全是数据）；名字八段 + preferred；地址与关系带区间；合并日志独立成表；程序状态用区间行不用状态列；cohort 成员带区间。
- **不该照搬**：`uniqueness_behavior` 三态把唯一性完全交给应用层，前提是有严格的单入口服务层；多写入口的系统请退回数据库唯一约束（全局唯一态至少可以用 UNIQUE(identifier, identifier_type) 收紧）。`person_attribute.value VARCHAR(50)` 的长度限制对新项目毫无必要。
- **坑**：encounter.visit_id 可空是兼容包袱，新系统应设为非空，否则「无 visit 的 encounter」会让就诊统计口径分裂。
- **坑**：encounter_diagnosis 与 obs、conditions 表三处都可能承载「诊断」语义，分工靠约定——照搬前先想清楚自己系统里诊断的唯一权威来源。
- **坑**：person_merge_log 只记 winner/loser 两列 ID，合并后指向 loser 的历史引用全部靠应用层重定向——合并逻辑一旦出 bug，回滚依赖 merged_data 全文，成本高。

## 来源

- [oss] openmrs/openmrs-core @ 9119330（MPL-2.0，快照经 GitHub tarball 获取）；行号出自 `api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml`、`api/src/main/java/org/openmrs/`

## 未核实

- 状态区间不重叠、终态不可再入的具体校验代码（未读 ProgramWorkflowValidator）。
- void 级联的实现边界（void person 时哪些子表被联动，未逐个读服务层）。
- person_merge_log.merged_data 的序列化格式。
- visit_attribute/visit_type、cohort/cohort_member 的完整列约束（仅读了列清单与关键行）。
- `person_attribute_type.foreign_key` 指向的表如何解析（老式关联机制未读代码）。
- encounter_diagnosis.certainty 的取值清单。
