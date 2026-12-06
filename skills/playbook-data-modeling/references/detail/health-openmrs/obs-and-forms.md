# OpenMRS 子域深读：Obs 多值列 EAV 与表单引擎

> 基线：openmrs/openmrs-core @ 9119330（GitHub tarball 只读快照）。`路径:行号` 相对快照根目录；`snap.xml` 指 `api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml`。

> 本篇涉及的 2 个子域，每张表的全部字段分别见 [schema/obs-and-forms.md](schema/obs-and-forms.md)、[schema/form-engine.md](schema/form-engine.md)。

## 1. 这个子域解决什么业务问题

临床采集有个根本矛盾：**医生今天要采集什么字段，明天就会变**——新仪器、新指南、新研究入组都会引入新的采集项，但临床数据又必须能跨年统计（「过去五年所有收缩压>140 的病人」）。一行一列的传统表单表每次加字段都要 DDL + 停机，历史数据还散在多张表里。

OpenMRS 的答案分两层：

1. **存储层**：obs 表用「概念决定类型的多值列 EAV」——一行一个观测值，值的类型由 concept 的 datatype 声明，落在七个互斥的 `value_*` 列之一；分组观测（血压=收缩压+舒张压）用自引用列编组。
2. **采集层**：表单引擎把「页面长什么样」变成元数据——form/form_field 描述结构，field 绑定概念，采集结果落 obs，表单改版不动数据库。

visit/encounter 两层时间容器的结构在[患者身份与就诊深读](patient-and-visit.md)里讲，本篇专注 obs 与表单。visit/encounter 与 obs 的衔接：obs 的 `encounter_id` 可空外键（`snap.xml:1726`）。

## 2. 实体与关系

```mermaid
erDiagram
    person ||--o{ obs : "谁的观测"
    concept ||--o{ obs : "什么问题"
    encounter ||--o{ obs : "哪次交互"
    obs ||--o{ obs : "obs_group_id 分组"
    obs ||--o| obs_reference_range : "1:1 参考范围"
    orders ||--o{ obs : "哪个医嘱的结果"
    form ||--o{ form_field : "字段排布"
    field ||--o{ form_field : ""
    field }o--|| concept : "绑定概念"
    field ||--o{ field_answer : "候选答案"
    field }o--|| field_type : "字段类型"
    form ||--o{ form_resource : "外部渲染资源"
    obs }o--|| form : "经 form_namespace_and_path 溯源"
```

判断：`obs.form_namespace_and_path`（`snap.xml:1760`）是弱关联——存「表单命名空间 + 控件路径」字符串而不是 form_id 外键，让表单版本演进不破坏历史观测的溯源。

## 3. 逐表解读：非显然列、约束与索引

### obs（`snap.xml:1716-1765`）

常规列：obs_id 自增主键、审计四列、voided 四件套、uuid 唯一。

非显然列：

- **三列定位**：`person_id`（:1720-1722）、`concept_id`（:1723-1725）、`obs_datetime`（:1728-1730）全部非空——「谁、什么问题、什么时候」永远已知；`encounter_id`/`order_id`/`location_id` 可空（:1726-1731）。
- **七个值列**：`value_coded`（答案概念）、`value_coded_name_id`（具体用哪个名称，:1736）、`value_drug`、`value_datetime`、`value_numeric DOUBLE`、`value_modifier VARCHAR(2)`（如「>」「+=」修饰符，:1740）、`value_text TEXT`、`value_complex VARCHAR(1000)`（复杂值引用，:1742）。互斥性（恰好一列非空）由 concept 的 datatype 在应用层保证，数据库无 CHECK。
- `obs_group_id INT` 自引用（:1732）：组观测（血压组）是「父行 + 子行」，父行本身也可以有值或只是容器。
- `value_group_id`（:1734）：与 obs_group_id 并存的遗留列，用途未核实。
- `accession_number VARCHAR(255)`（:1733）：检验样本登记号，对接 LIS 的外部编号。
- **修订三件套**：`previous_version INT`（:1759）指向被本行替代的旧行、`status VARCHAR(16)` 默认 FINAL（:1761-1763）、`form_namespace_and_path`（:1760）记录来源控件。语义在 `api/src/main/java/org/openmrs/Obs.java:1193-1205`：修改即新行，旧行不覆写。
- `interpretation VARCHAR(32)`（:1764）：医生判读（正常/异常…），与数值参考范围互补。
- `comments VARCHAR(255)`（:1743）：录入备注，与 note 表的自由文本不同。

索引（读到的）：`obs_concept(concept_id)`（`snap.xml:4537`）、`obs_datetime_idx`（:4542）、`obs_grouping_id(obs_group_id)`（:4552）、`encounter_observations(encounter_id)`（:3986）、`answer_concept(value_coded)`（:3516）、`answer_concept_drug(value_drug)`（:3521）、`obs_order(order_id)`（:4572）、`obs_location(location_id)`（:4557）、`obs_name_of_coded_value(value_coded_name_id)`（:4562）、`person_obs(person_id)`（:5047）。审计列（creator/voided_by）也各有索引（:4547、:5627）。

判断：一张 obs 行 25+ 列，其中 8 个值列多数为 NULL——MySQL 的 NULL 列几乎不占存储，宽表代价可控；这是多值列 EAV 能落地的物理前提。

### obs_reference_range（`snap.xml:1768-1784`）

- `obs_id` 唯一约束（:1773）= 严格 1:1；六档 hi/low（absolute/critical/normal）与 concept_numeric 同构——实例级覆盖概念级默认值。

### form（`snap.xml:1207-1245`）

- `version` + `published` + `build`（:1209-1212）：表单自身的版本与发布态；`published` 为布尔，无独立状态列。判断：「已发布表单不可改，改版加新 version 行」由应用层约定。
- `xslt` / `template` 大列（:1213-1214）：老渲染引擎的模板直存数据库。`encounter_type`（:1215）绑定「这张表单产生哪类交互」。
- `retired_reason`（:1218，注意拼写是 retired_reason 而非其他表的 retire_reason）。

### form_field（`snap.xml:1245-1279`）

- 排布四列：`field_number`/`field_part`/`page_number`/`parent_form_field`（:1248-1252）——字段序、分节、分页、嵌套全部是数据。
- `min_occurs`/`max_occurs`/`required`（:1253-1255）：出现次数约束（可重复的字段组）。
- `sort_weight`（:1258）：同层排序。
- 索引：`field_within_form(field_id)`（`snap.xml:4066`）——「这个字段被哪些表单用了」的反查。

### field / field_type / field_answer（`snap.xml:1131-1207`）

- field：`field_type` + `concept_id`（采集值绑定概念，:1135-1136）+ **`table_name` + `attribute_name` + `default_value` + `select_multiple`**（:1137-1140）。判断：老引擎字段可以直连「某表某列」（table_name/attribute_name），这是把「采集目标」也元数据化的激进设计——表单即可直接写 person_attribute 等表；危险在于 schema 演化时这些字符串引用会悬空。
- field_answer：`field_id` + `answer_id`（:1167-1186）候选答案，无 sort_weight——排序需求后来被 concept_answer 的 sort_weight 补课。
- field_type：`is_set`（:1189）标记字段组（一组字段作为一个整体复用）。

### form_resource（`snap.xml:1279-1304`）

- 新引擎的挂点：`value_reference` + `datatype`/`datatype_config`/`preferred_handler`/`handler_config`（:1281-1286）——与 attribute_type 同构的「资源引用 + 处理器配置」，把渲染委托给外部表单框架（如 HTML Form Entry）。
- 判断：老引擎（field 直连表列）与新引擎（form_resource 引用外部渲染器）并存，方向是「表单结构外置、OpenMRS 只管数据」。

### note（`snap.xml:1626-1653`）

- 临床备注独立于 obs：`patient_id`/`obs_id`/`encounter_id` 三个可空挂点 + `text` + `priority` + `parent` 自引用（备注可回复）。
- 判断：不把备注塞进 obs 的 value_text，是因为备注有独立的回复结构与优先级语义。

### obs 值列与 datatype 的映射（判断整理）

datatype 决定用哪个值列，映射关系由应用层约定（映射代码未读，标注为判断）：

| concept.datatype | 允许的值列 | 典型例子 |
| --- | --- | --- |
| Numeric | value_numeric（+value_units 语义走 concept_numeric.units） | 收缩压 140 |
| Coded | value_coded（+value_coded_name_id） | 尿色=黄色 |
| Text | value_text | 主诉自由文本 |
| Datetime | value_datetime | 末次月经 |
| Boolean | value_coded（指向是/否概念） | 吸烟史 |
| Complex | value_complex（handler 处理，`snap.xml:325-333`） | 检查报告附件 |

- `value_modifier`（:1740）与 `interpretation`（:1764）是值之外的医生语义层：前者修饰数值（「约」「大于」），后者是判读结论。
- `comments`（:1743）与 note 表分工：comments 是一行内的短备注，note 是可回复的独立临床备注（:1626-1653）。

### EAV 多值列 vs 单值列+类型码（判断）

| 维度 | OpenMRS 多值列 | 经典单值列 EAV |
| --- | --- | --- |
| 数值范围统计 | 原生 `value_numeric` 范围谓词，可索引（:4537,4542） | 字符串 CAST，无法有效索引 |
| 加新类型 | 需要 ALTER（历史上已加 complex/modified 等） | 只加字典行 |
| 空间开销 | 每行 7 个 NULL 列（MySQL 近乎免费） | 一行一值 |
| 类型安全 | 应用层保证互斥 | 同样应用层 |

判断：OpenMRS 选多值列是因为临床统计（跨年数值对比）是硬需求，类型集合在二十年间只增长了有限几次——「类型集合稳定、统计要快」时抄它；「类型集合爆炸、只存不查」时选单值列。

## 4. 状态机与不变量

- **obs 修订不变量**：FINAL 是终态；修改 = 新行 + `previous_version` 指回旧行（`Obs.java:1193-1205`），历史行永不 UPDATE 值列。voided 四件套负责「整条作废」。
- **值列互斥不变量**：`datatype=Numeric` 的概念其 obs 只允许 `value_numeric` 非空——由应用层校验，数据库无 CHECK（判断：这是 EAV 多值列方案对 MySQL 的妥协；PostgreSQL 可以用部分 CHECK 约束收紧）。
- **表单发布不变量**：published 表单不再修改，改版另起 version 行——应用层约定（代码未核）。
- **分组不变量**：obs_group_id 只能指向同 person 同 encounter 的父行——应用层校验（未读到数据库约束）。

## 5. 典型查询与支撑索引

| 查询 | 支撑索引 |
| --- | --- |
| 病人的全部观测（时间线） | `person_obs(person_id)`（`snap.xml:5047`）+ `obs_datetime_idx`（:4542） |
| 某概念的最新值（如最新收缩压） | `obs_concept(concept_id)`（:4537）+ `obs_datetime_idx`（:4542） |
| 一次交互的完整采集 | `encounter_observations(encounter_id)`（:3986） |
| 展开分组观测（血压组） | `obs_grouping_id(obs_group_id)`（:4552） |
| 「选了某答案的人」统计 | `answer_concept(value_coded)`（:3516） |
| 医嘱对应的检验结果 | `obs_order(order_id)`（:4572） |
| 表单结构渲染 | `field_within_form(field_id)`（:4066）+ form_field 排布列 |
| 检验科对接 | accession_number 检索（:1733 列存在；索引未核实） |

判断：`value_text` 与 `value_complex` 没有索引——大文本不做等值检索，文本检索需求走专门的搜索方案；多值列 EAV 的索引预算只给「类型化的短值列」。

## 6. 取舍与坑

- **值得抄**：值列按「原生类型」分组（可索引、可范围统计），比「单值列 + 类型码」的经典 EAV 强得多；`previous_version + status` 的修订链让 EAV 也能有历史；`form_namespace_and_path` 弱关联保留表单溯源而不绑死表单版本；表单结构元数据化。
- **不该照搬**：obs 一张表承载全部临床数据的前提是「观测是系统主数据」；如果业务字段相对稳定（如电商订单属性），加列比 EAV 便宜得多。EAV 的统计查询（跨概念透视）需要额外的报表层，OpenMRS 靠报表模块另行解决。
- **坑**：七个值列的互斥没有数据库防线，脏数据（两列同值）只能靠审计抓；引入时先写好「datatype ↔ 允许的值列」映射测试。
- **坑**：`obs_group_id` 分组没有强制「父行存在且同病人」的外键语义（可空自引用外键只保证行存在），分组漂移要靠服务层。
- **坑**：老引擎 field 的 `table_name/attribute_name` 字符串直连（:1137-1139）在 schema 变更时会静默失效——照搬务必换成显式外键。
- **坑**：两代表单引擎并存（field 族 + form_resource），报表与数据血缘要同时兼容两套。

## 来源

- [oss] openmrs/openmrs-core @ 9119330（MPL-2.0，快照经 GitHub tarball 获取）；行号出自 `api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml`、`api/src/main/java/org/openmrs/Obs.java`

## 未核实

- `status` 列（默认 FINAL）的完整取值（FINAL 之外的态未读枚举）。
- `value_group_id` 与 `obs_group_id` 的分工史。
- obs 分组父行合法性、值列互斥的具体校验代码位置（未读 ObsValidator）。
- form 的 `build` 列语义；`published` 的流转代码。
- form_field 层级（parent_form_field）与 field_number/field_part 的精确渲染语义。
- accession_number 是否有索引。
