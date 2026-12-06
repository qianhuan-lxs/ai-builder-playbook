# OpenMRS 子域深读：概念字典（concept 体系）

> 基线：openmrs/openmrs-core @ 9119330（GitHub tarball 只读快照）。`路径:行号` 相对快照根目录；`snap.xml` 指 `api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml`。

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/concept-dictionary.md](schema/concept-dictionary.md)。

## 1. 这个子域解决什么业务问题

医疗软件最贵的资产不是病历，而是词汇表：「疟疾」「收缩压」「青霉素」这些术语要被全系统一致地引用——观测的答案、医嘱的条目、诊断的编码、表单的选项都指向它们。词汇表必须回答五个问题：

1. **一个术语怎么被叫**——全称、简称、各语言同义词，每个 locale 还要能选「首选名」。
2. **一个术语是什么类型**——数值、文本、编码答案、日期、复杂值（附件），采集与存储行为随类型变化。
3. **术语之间什么关系**——问题-答案（咳嗽的选项里有哪些病）、集合成员（「生命体征」清单）、与外部编码（SNOMED/ICD）的映射。
4. **术语怎么安全地消失**——物理删除会击穿历史病历，退役（retire）要留痕。
5. **新术语怎么进来**——临床医生先录文字，审核后才成为正式概念（提案制）。

OpenMRS 的答案：concept 是骨架行（类型+分类+is_set），语义全部下沉子表——名称行、类型字典、集合行对、答案行、属性 EAV、外部术语映射、提案。这个体系是 obs EAV、表单引擎、医嘱的公共底座。判断：读懂这张卡片，等于拿到 OpenMRS 全库的「类型系统说明书」。

## 2. 实体与关系

```mermaid
erDiagram
    concept ||--o{ concept_name : "多语言名称"
    concept ||--o{ concept_description : "多语言描述"
    concept }o--|| concept_datatype : "值类型"
    concept }o--|| concept_class : "分类"
    concept ||--o{ concept_set : "集合成员"
    concept ||--o{ concept_answer : "候选答案"
    concept ||--o{ concept_numeric : "数值约束 1:0..1"
    concept ||--o{ concept_attribute : "扩展属性"
    concept ||--o{ concept_reference_map : "外部映射"
    concept_reference_map }o--|| concept_reference_term : "外部术语"
    concept_reference_term }o--|| concept_reference_source : "术语源"
    concept ||--o{ concept_proposal : "提案转正"
```

## 3. 逐表解读：非显然列、约束与索引

### concept（`snap.xml:169-203`）

常规列：concept_id 自增主键、审计四列、retired 四件套、uuid 唯一。

非显然列：

- `datatype_id` / `class_id` 外键（:179-184）到两张字典表——**类型与分类本身是数据行**。datatype 决定 obs 用哪个 `value_*` 列，class（Drug/Diagnosis/Question/…）决定业务行为（能否开处方）。
- `is_set`（:185-187）：标记「这是清单/集合」，配合 concept_set 展开。
- `version`（:194）：概念自身版本号，字符串，语义由维护方定。
- `short_name` / `description`（:176-177）：遗留的冗余名列，语义已下沉 concept_name/concept_description。判断：这是 schema 演化保留旧列的实例，新项目不要模仿。

### concept_name（`snap.xml:418-448`）

- 一行一个名称：`name VARCHAR(255)` + `locale VARCHAR(50)` + `locale_preferred BOOLEAN` + `concept_name_type VARCHAR(50)`（全称/简称/同义词等语义类型，取值未核实）。
- `voided` 四件套（:437-442）：**改名不是 UPDATE 而是 void 旧行 + 加新行**——历史病历引用的旧名仍可追溯。
- `concept_id` 可空（:422）：名称可以在提交提案阶段先于概念存在（配合 concept_proposal）。
- 索引：`name_of_concept(name)`（`snap.xml:4522`）与 `name_for_concept(concept_id)`（:4507）——「按名找概念」和「列出概念所有名」两条主路径。
- 配套：`concept_name_tag`（标签，tag 唯一，:451-468）与 `concept_name_tag_map`（名称-标签复合主键对，:479-489）给名称加「用途」维度的标记。

### concept_datatype / concept_class（`snap.xml:333-360`、`:297-325`）

- datatype 带 `hl7_abbreviation`（:334）：与 HL7 消息标准的类型缩写对齐，集成层不用再翻译。
- 两表都是「name 语义、自增主键物理」的字典表 + retired 四件套。判断：给「类型」建字典表而不是枚举列，意味着部署方可以自定义类型——这是 OpenMRS 能容纳各地临床习惯的关键。

### concept_numeric（`snap.xml:489-505`）与 concept_complex（`:325-333`）

- 数值型概念的范围约束：`hi_absolute/hi_critical/hi_normal/low_absolute/low_critical/low_normal` 六档 + `units` + `allow_decimal` + `display_precision`。
- `concept_complex` 只有两列：`concept_id` + `handler`（处理器类名，:326-330）——复杂值（文件/附件）的存取行为委托给 Java 处理器。判断：类型系统的「插件点」模式——schema 只存指针，行为在代码。

### concept_set / concept_answer（`snap.xml:693-713`、`:206-225`）

- concept_set：`(concept_id, concept_set)` 两列互指 + `sort_weight`（:697-703）。「生命体征」集合 = 多行「成员→集合」。判断：集合不分层不递归，套娃集合直接把集合行当成员即可。
- concept_answer：`answer_concept` 与 `answer_drug` 两个可空列二选一（:213-214）+ `sort_weight`（:221）。「这个问题的选项」既可以是概念也可以是具体药品——临床问题「开的哪种抗生素」直接把药品当答案。

### concept_attribute / concept_attribute_type（`snap.xml:228-297`）

- attribute：`concept_id` + `attribute_type_id` + `value_reference TEXT`（:230-232）。**value_reference 存的是字符串引用**——具体格式由 attribute_type 的 datatype 决定（概念引用存概念 uuid，文本存文本）。
- attribute_type 是全库 attribute 表族的通用模板：`datatype`、`datatype_config`（JSON 配置）、`preferred_handler`/`handler_config`、`min_occurs`/`max_occurs`（:263-270）。同一模板复制到 person/visit/order/location/provider/diagnosis 等十余处（列结构一致，可对照 `snap.xml:261-297` 与 :3335-3404 等段落）。判断：学这一张等于学会全部「类型化扩展属性」。

### 外部术语映射五表（`snap.xml:387-693`）

- `concept_map_type`（映射语义类型，is_hidden，:387-418）→ `concept_reference_source`（术语源：name + hl7_code + unique_id，:597-633）→ `concept_reference_term`（术语条目：code + version + description，:633-666）→ 两种映射：`concept_reference_term_map`（术语对术语：term_a_id + term_b_id + a_is_to_b_id，:666-693）与 `concept_reference_map`（概念到术语：concept_id + term_id + map_type，:548-575）。
- 判断：本地 concept 与外部编码体系**双向解耦**——同一概念可以映射多个术语源，导入 SNOMED 字典不动本地数据；术语间的 mapping（SNOMED≈ICD）也建了独立行对。

### concept_proposal（`snap.xml:505-548`）

- 临床「先用后审」：`original_text`（医生输入的原文）、`final_text`、`state`（提案状态，取值未核实）、`concept_id`（转正后回填）。
- 回链两个方向：`obs_id`（哪个观测用了它）与 `obs_concept_id`（转正后的概念，:510-513）——审计与批量化双通道。
- 配套 `concept_proposal_tag_map`（:538-548）给提案打标。
- 判断：这套「草稿概念」机制解决了偏远诊所「字典没有这个词，但病人不能不记」的现实——先记文字，后台批量转正。

### concept_stop_word / concept_state_conversion / concept_reference_range

- 停用词：`word` + `locale`（`snap.xml:729-743`）——概念名称检索的过滤词表，检索策略进数据。
- state_conversion：`concept_id` + `program_workflow_id` + `program_workflow_state_id`（:716-729）——把「程序状态」桥接回概念体系，是字典对其他子域的收编点。
- reference_range：与 concept_numeric 六档范围高度重复，多一个 `criteria` 判据列（:575-597）。判断：并存的两套范围是历史包袱，新设计取其一。

### 同构的 attribute 表族（类型化扩展属性的全库复制）

attribute_type 三元组模板（datatype + datatype_config + handler 配置 + min/max_occurs）在全库复制了十余处，行号均出自 `snap.xml`：

| 宿主实体 | attribute 表 | attribute_type 表 |
| --- | --- | --- |
| concept | :228-261 | :261-297 |
| person | :2555-2585 | :2588-2620 |
| visit | :3335-3368 | :3368-3404 |
| orders | :1787-1820 | :1820-1856 |
| order_group | :1918-1951 | :1951-1987 |
| order_set | :2019-2052 | :2052-2088 |
| location | :1465-1498 | :1498-1534 |
| provider | :2860-2893 | :2893-2929 |
| diagnosis | :783-816 | :816-852 |
| patient_program / program | :2399-2432 | :2734-2770 |

差异点只有两个：person_attribute 的 `value` 是 VARCHAR(50) 直存（:2562），其余全用 TEXT `value_reference`；person_attribute_type 独有 `foreign_key`/`searchable`（:2597-2600）。判断：同一模板复制十余次而不是抽一张通用表，是「每宿主独立类型空间」的有意选择——通用 EAV 表会让 attribute_type 的作用域语义变复杂。

## 4. 状态机与不变量

- **retire 流**：概念与字典表用 `retired/retired_by/date_retired/retire_reason`（如 `snap.xml:173,197-199`）。不变量：已 retire 的概念不再出现在采集界面，但历史 obs/orders 引用仍然成立——引用完整性靠「只退役不删除」保证。
- **提案流**：concept_proposal 的 state 流转（文字 → 审核中 → 转正 concept_id 回填）由服务层保证；proposal 与 concept_name/concept 的关系靠 `obs_id`/`obs_concept_id` 回链。
- **名称偏好不变量**：每个 (concept, locale) 至多一个 `locale_preferred=true` 的非 void 名称——约束在应用层（未读到数据库层唯一约束），进「未核实」。
- **答案互斥不变量**：concept_answer 的 answer_concept 与 answer_drug 二选一——同样无数据库 CHECK，靠服务层。

## 5. 典型查询与支撑索引

| 查询 | 支撑索引 |
| --- | --- |
| 按名称（含同义词、去音调）找概念 | `concept_name(name)` 全列索引（`snap.xml:4522`）+ stop word 过滤 |
| 展开概念的答案选项 | concept_answer 按 concept_id（`snap.xml:206-225` 行对扫描） |
| 展开集合成员 | concept_set 按 concept_set 列（:693-713） |
| 概念翻译/多语言展示 | `name_for_concept(concept_id)`（:4507）+ locale 过滤 |
| 外部编码对照（SNOMED↔本地） | concept_reference_map 按 concept_id / term_id |
| 属性读取 | concept_attribute 按 concept_id + attribute_type_id |
| 缓存兜底 | Hibernate 二级缓存：Concept 区缓存 10000 条、过期时间 -1（`api/src/main/resources/hibernate.default.properties:43-45`，注释 "Reference data is cached indefinitely" :39） |

判断：字典几乎全部走缓存命中，索引主要服务「名称搜索」这个最贵的查询；这也是为什么 name 上的索引是全子域唯一被读到的高价值索引。

## 6. 取舍与坑

- **值得抄**：类型/分类/状态都当数据行（零 DDL 扩展）；名称是行不是列（改名留痕）；集合用行对不用树；外部术语映射独立成族；「先用后审」的提案表；attribute_type 的「类型 + JSON 配置 + 处理器」三元组模板。
- **不该照搬**：concept 骨架 + 五六张伴生表的形态适合「术语被全系统引用」的场景；如果词汇只有单一用途（比如纯选项列表），一张 options 表加 parent_id 就够，别造字典宇宙。
- **坑**：`short_name`/`description` 冗余名列与子表并存（`snap.xml:176-177`），读写方要约定优先级——双源问题会一直存在。
- **坑**：attribute 的 `value_reference TEXT` 把类型检查全部推给 attribute_type 的 datatype 配置，数据库层没有任何防线；批量导入数据时错误要到运行时才爆。
- **坑**：`concept_reference_range` 与 `concept_numeric` 重复（:575-597 vs :489-505），照搬前先决定用哪套。
- **坑**：全字典进二级缓存意味着「改概念」的缓存失效成本被低估——OpenMRS 的概念几乎不变所以成立，频繁运营调整词汇的系统要重新评估。

## 来源

- [oss] openmrs/openmrs-core @ 9119330（MPL-2.0，快照经 GitHub tarball 获取）；行号出自 `api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml`、`api/src/main/resources/hibernate.default.properties`

## 未核实

- `concept_name_type`、`concept_map_type` 的具体取值清单（未读 core-data 预置数据）。
- `concept_proposal.state` 的状态机取值与流转代码。
- (concept, locale) 首选名唯一性的应用层校验位置。
- concept 表自身除审计外的索引清单（只核对了 concept_name 的两个索引）。
- attribute_type 的 datatype 取值清单与 handler 实现机制。
