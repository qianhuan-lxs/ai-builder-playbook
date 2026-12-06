# OpenMRS 领域对象全景

> 基线：openmrs/openmrs-core @ 9119330（GitHub tarball 只读快照）。`路径:行号` 相对快照根目录。

## 口径

- 数了什么：最新时代建表快照 `api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml`（下文简写 `snap.xml`）里的全部 119 个 `<createTable>`，加上其后 3.0.x 增量新建的 1 张表 `user_security_state`，最终 schema 共 **120 张**。数法：`grep -c '<createTable' snap.xml` = 119。这些表全部由项目自己的 Liquibase changelog 创建。
- 没剔除什么：其中混着少量基础设施表——`shedlock`（第三方 ShedLock 库的锁表）、`serialized_object`/`clob_datatype_storage`（序列化设施）、`scheduler_task_config` 族（内置调度器）、`hl7_in_*` 族（HL7 消息队列）。按「严格只数业务表」口径约 110 张；本文按 120 全列并分组标注（119 快照 + 1 增量建表）。
- Schema 定义：`api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/`（各时代完整快照）、`api/src/main/resources/org/openmrs/liquibase/updates/`（12 个逐时代增量文件）、`api/src/main/resources/org/openmrs/api/db/hibernate/*.hbm.xml`（ORM 映射）。
- 最终结构 = 最新快照（2.9.x）+ 其后的 3.0.x 增量：新装按 `ChangeLogVersionFinder.java` 取最新快照后，由根 `liquibase-update-to-latest.xml` 只 include `updates/liquibase-update-to-latest-3.0.x.xml`（12 个 addColumn、1 个 modifyDataType、users 的 2 个索引、1 张新表 `user_security_state` 已计入）。表结构层的列清单已并入这些增量，各表「来源」行注明。
- 表结构由 Hibernate 实体（`api/src/main/java/org/openmrs/`）与 Liquibase 共同定义；全库贯穿 `uuid CHAR(38)`（多数表唯一）、审计四列 `creator/date_created/changed_by/date_changed`，业务数据表另有 `voided` 四件套，字典表用 `retired` 四件套。

## 概念字典（22 张）

解决「医学术语怎么当主数据管」：概念是全系统的类型系统——obs 的值类型、医嘱的条目、诊断的编码都指向它。名称多语言多行，类型/分类/答案/集合/外部术语映射各自成表。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/concept-dictionary.md](schema/concept-dictionary.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| concept | 概念骨架：类型+分类+是否集合 | datatype_id/class_id 外键到字典表；is_set；retired 四件套（snap.xml:169-203） | 骨架极窄，语义全在子表 | 是 |
| concept_name | 概念名称，多语言多行 | concept_id 关联；locale + locale_preferred + concept_name_type（snap.xml:418-448） | 名称是行不是列，改名=新增行 | 是 |
| concept_name_tag | 名称标签（如同义词用途） | tag 唯一（snap.xml:451-468） | 常规 | 常规 |
| concept_name_tag_map | 名称-标签关联 | concept_name_id + concept_name_tag_id，无主键（快照未定义主键，snap.xml:479-486） | 常规 | 常规 |
| concept_description | 多语言描述 | concept_id + locale（snap.xml:360-387） | 常规 | 常规 |
| concept_datatype | 值类型字典（Numeric/Text/Coded…） | hl7_abbreviation 列映射 HL7（snap.xml:333-360） | 类型本身是数据，加类型零 DDL | 是 |
| concept_class | 概念分类字典（Drug/Diagnosis…） | 纯字典表（snap.xml:297-325） | 常规 | 常规 |
| concept_numeric | 数值型概念的正常范围与单位 | hi/low 六档 + units + allow_decimal + display_precision（snap.xml:489-505） | 参考范围跟概念走，不跟观测走 | 值得学 |
| concept_complex | 复杂值概念的处理handler | concept_id + handler（snap.xml:325-333） | 复杂值（如文件）委托给处理器类 | 常规 |
| concept_set | 概念集合成员 | (concept_id, concept_set) 互指 + sort_weight（snap.xml:693-713） | 集合即行对，元数据（清单/表格）都能建 | 是 |
| concept_answer | 问题的候选答案 | answer_concept 与 answer_drug 二选一可空 + sort_weight（snap.xml:206-225） | 答案可以是药品，编码与发药共用字典 | 是 |
| concept_attribute | 概念的扩展属性（EAV） | attribute_type_id + value_reference TEXT（snap.xml:228-261） | value_reference 存字符串引用，类型由 type 表定义 | 常规 |
| concept_attribute_type | 扩展属性类型定义 | datatype/datatype_config/handler_config/min_occurs/max_occurs（snap.xml:261-297） | 全库 attribute_type 表族的通用模板 | 值得学 |
| concept_map_type | 外部术语映射类型（SAME-AS/BROADER-THAN…） | is_hidden（snap.xml:387-418） | 映射语义类型是数据 | 常规 |
| concept_reference_source | 外部术语源（SNOMED/ICD…） | hl7_code + unique_id（snap.xml:597-633） | 常规 | 常规 |
| concept_reference_term | 外部术语条目 | concept_source_id + code + version（snap.xml:633-666） | 本地概念与外部编码解耦 | 常规 |
| concept_reference_term_map | 术语间映射 | term_a_id + term_b_id + a_is_to_b_id（映射类型）（snap.xml:666-693） | 有向映射对 | 常规 |
| concept_reference_map | 概念-外部术语映射 | concept_id + concept_reference_term_id + concept_map_type_id（snap.xml:548-575） | 常规 | 常规 |
| concept_reference_range | 概念级参考范围（含条件判据 criteria） | hi/low 六档 + criteria（snap.xml:575-597） | 与 concept_numeric 重复并存，判断：历史包袱 | 常规 |
| concept_proposal | 概念提案（临床先录文字待审） | original_text/final_text + state + obs_id/obs_concept_id 回链（snap.xml:505-538） | 「先用后审」的两阶段概念入库 | 值得学 |
| concept_proposal_tag_map | 提案-标签关联 | concept_proposal_id + concept_name_tag_id，无主键（快照未定义主键，snap.xml:538-545） | 常规 | 常规 |
| concept_stop_word | 名称检索停用词 | word + locale（snap.xml:729-743） | 检索策略进数据 | 常规 |

## 人与病人身份（16 张）

解决「一个自然人、多个身份、多个标识」：person 是自然人基座，patient 是病人切面（共享主键），标识、名字、地址、属性、合并日志各自成表；relationship 表达人与人关系，cohort 是病人分组。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/patient-and-visit.md](schema/patient-and-visit.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| person | 自然人基座 | gender/birthdate(+estimated)/dead 三组；voided 四件套 + uuid 唯一（snap.xml:2466-2500） | 估算位（birthdate_estimated）是低保真环境必需 | 是 |
| person_name | 多名字，八段结构 | person_id 关联；preferred 标首选；voided（snap.xml:2656-2691） | 名字拆八段防文化假设 | 是 |
| person_address | 多地址，含经纬度与起止日期 | person_id；preferred；start_date/end_date（snap.xml:2503-2555） | 地址也是带区间的历史行 | 常规 |
| person_attribute | 人的扩展属性（简化 EAV） | person_id + person_attribute_type_id + value VARCHAR(50)（snap.xml:2555-2585） | 值只能进 VARCHAR(50)，扩展前先看长度 | 是 |
| person_attribute_type | 属性类型定义 | format（正则）/foreign_key/searchable/edit_privilege/sort_weight（snap.xml:2588-2620） | searchable 声明「可用于查人」 | 常规 |
| person_merge_log | 病人合并日志 | winner/loser_person_id + merged_data TEXT 全文（snap.xml:2623-2653） | 合并是危险操作，全量留痕 | 值得学 |
| patient | person 的病人切面 | patient_id 与 person 共享主键（无自增，snap.xml:2264-2285）；仅 allergy_status 一列 | 1:0..1 共享主键继承 | 是 |
| patient_identifier | 病人多标识 | patient_id + identifier + identifier_type + preferred + location_id（snap.xml:2288-2323） | 唯一性三态在应用层执行（见卡片） | 是 |
| patient_identifier_type | 标识类型规则表 | format/validator/check_digit/required/location_behavior/uniqueness_behavior（snap.xml:2326-2362） | 规则进数据，新标识零 DDL | 是 |
| conditions | 病人状况（病情条目） | condition_coded/non_coded 双轨 + previous_version + clinical/verification_status（snap.xml:743-783） | 与 obs 同构的修订链 | 常规 |
| allergy | 病人过敏记录 | coded_allergen/non_coded_allergen 双轨 + severity_concept_id（snap.xml:16-52） | 常规 | 常规 |
| allergy_reaction | 过敏反应明细 | allergy_id + reaction_concept_id（snap.xml:52-67） | 常规 | 常规 |
| cohort | 病人分组（定义） | name + voided（snap.xml:111-139） | 常规 | 常规 |
| cohort_member | 分组成员 | cohort_id + patient_id + start/end_date（snap.xml:139-169） | 成员也带区间 | 常规 |
| relationship | 人与人关系 | person_a + relationship（类型）+ person_b + start/end_date（snap.xml:2957-3005） | 有向边 + 关系类型字典 | 常规 |
| relationship_type | 关系类型字典 | a_is_to_b/b_is_to_a 双向措辞 + weight（snap.xml:3005-3042） | 双向称谓进字典 | 常规 |

## 就诊与观测（14 张）

解决「临床数据的时间结构」：visit（到院）> encounter（交互）> obs（观测）三层；诊断独立成表；note 是临床备注。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/obs-and-forms.md](schema/obs-and-forms.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| visit | 一次到院 | date_started 非空 + date_stopped 可空=进行中；indication_concept_id（snap.xml:3299-3332） | 进行中用 NULL 终点表达 | 是 |
| visit_type | 到院类型字典 | 纯字典 + retired（snap.xml:3404-3433） | 常规 | 常规 |
| visit_attribute | 到院扩展属性 | attribute_type_id + value_reference TEXT（snap.xml:3335-3368） | 常规 | 常规 |
| visit_attribute_type | 属性类型定义 | 通用 attribute_type 模板（snap.xml:3368-3404） | 常规 | 常规 |
| encounter | 一次诊疗交互 | encounter_type/patient_id/encounter_datetime 非空；form_id/visit_id 可空（snap.xml:963-996） | visit_id 可空是历史包袱 | 是 |
| encounter_type | 交互类型字典 | edit_privilege/view_privilege（snap.xml:1101-1131） | 类型绑权限 | 常规 |
| encounter_provider | 交互的医护参与 | encounter_id + provider_id + encounter_role_id（snap.xml:1040-1073） | 一次交互多医护多角色 | 值得学 |
| encounter_role | 交互角色字典（主诊/协助…） | 纯字典 + retired（snap.xml:1073-1101） | 常规 | 常规 |
| encounter_diagnosis | 诊断（独立于 obs） | diagnosis_coded/non_coded/coded_name 三轨 + certainty + dx_rank（snap.xml:999-1040） | 诊断有「疑似/确诊」 certainty 位 | 是 |
| diagnosis_attribute | 诊断扩展属性 | attribute_type_id + value_reference（snap.xml:783-816） | 常规 | 常规 |
| diagnosis_attribute_type | 属性类型定义 | 通用模板（snap.xml:816-852） | 常规 | 常规 |
| obs | 临床观测（多值列 EAV） | person_id+concept_id+obs_datetime 非空；value_* 七列互斥可空；obs_group_id 自引用分组；previous_version+status 修订链（snap.xml:1716-1765） | 一张表吃下所有临床采集 | 是 |
| obs_reference_range | 观测级参考范围（1:1） | obs_id 唯一 + hi/low 六档（snap.xml:1768-1784） | 概念级（concept_numeric）之外的实例级补充 | 常规 |
| note | 临床备注 | patient_id/obs_id/encounter_id 三个可空挂点 + parent 自引用（snap.xml:1626-1653） | 备注可挂观测也可挂交互 | 常规 |

## 表单引擎（6 张）

解决「采集界面元数据化」：form 定义表单，form_field 把 field 排进页面结构；field 可绑定概念（采集值直接变 obs）。老引擎（field 族）与新引擎（form_resource 引用外部表单渲染器）并存。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/form-engine.md](schema/form-engine.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| form | 表单定义 | version/build/published/xslt/template（snap.xml:1207-1245）；encounter_type 关联 | published 布尔锁发布态 | 是 |
| form_field | 表单-字段排布 | form_id + field_id + field_number/field_part/page_number/parent_form_field 层级 + min/max_occurs + sort_weight（snap.xml:1245-1279） | 页面结构（页/节/字段序）全部是数据 | 是 |
| form_resource | 表单资源（外部渲染器引用） | value_reference + datatype/handler_config（snap.xml:1279-1304） | 新引擎把渲染委托给外部资源 | 常规 |
| field | 字段定义（老引擎） | field_type + concept_id 绑定 + table_name/attribute_name 直接指表列（snap.xml:1131-1167） | 直接映射表列是老引擎的危险能力 | 值得学 |
| field_answer | 字段候选答案 | field_id + answer_id（snap.xml:1167-1186） | 常规 | 常规 |
| field_type | 字段类型字典 | is_set（snap.xml:1186-1207） | 常规 | 常规 |

## 医嘱与发药（21 张）

解决「医嘱的类型扩展、修订链、医嘱集与发药回执」：orders 单表多类型（drug/test/referral 子类型表共享主键），修订=新单指回旧单，医嘱集是可复用模板。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/orders-and-dispense.md](schema/orders-and-dispense.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| orders | 全类型医嘱父表 | order_type_id/concept_id/orderer/encounter_id/patient_id 非空；order_number + previous_order_id + order_action 修订链；urgency/care_setting（snap.xml:2168-2229） | 单表继承：子类型表共享 order_id | 是 |
| drug_order | 药品医嘱子类型 | order_id（共享主键）+ dose/quantity/num_refills/dispense_as_written 等（snap.xml:904-930） | 类继承表模式，父行必须有 | 是 |
| test_order | 检验医嘱子类型 | order_id（共享主键）+ specimen_source/laterality/clinical_history（snap.xml:3226-3239） | 常规 | 是 |
| referral_order | 转诊医嘱子类型 | order_id（共享主键）+ 转诊字段（snap.xml:2957-2970） | 常规 | 常规 |
| order_type | 医嘱类型字典 | java_class_name 指明子类型实体类 + parent 支持层级（snap.xml:2126-2158） | 类型→Java 类映射进数据 | 是 |
| order_type_class_map | 类型与概念类的适用映射 | order_type_id + concept_class_id 复合主键（snap.xml:2158-2168） | 限制「什么概念能开什么单」 | 常规 |
| order_frequency | 医嘱频次字典 | concept_id + frequency_per_day（snap.xml:1856-1884） | 频次也是概念 | 常规 |
| order_group | 医嘱组（一次开的组合） | order_set_id 可空 + parent/previous_order_group（snap.xml:1884-1918） | 组也能被修订（previous 链） | 常规 |
| order_group_attribute | 医嘱组扩展属性 | 通用 attribute 模板（snap.xml:1918-1948） | 常规 | 常规 |
| order_group_attribute_type | 医嘱组属性类型定义 | 通用 attribute 模板（snap.xml:1951-1984） | 常规 | 常规 |
| order_set | 医嘱集模板 | operator + category（snap.xml:1987-2019） | 模板是「一键开一组」的底稿 | 值得学 |
| order_set_member | 医嘱集成员 | order_type + order_template（模板细节）+ order_template_type + sequence_number + concept_id（snap.xml:2088-2126） | 成员行内嵌模板，不另建表 | 值得学 |
| order_set_attribute | 医嘱集扩展属性 | 通用模板（snap.xml:2019-2049） | 常规 | 常规 |
| order_set_attribute_type | 医嘱集属性类型定义 | 通用模板（snap.xml:2052-2085） | 常规 | 常规 |
| order_attribute | 医嘱扩展属性 | 通用模板（snap.xml:1787-1817） | 常规 | 常规 |
| order_attribute_type | 医嘱属性类型定义 | 通用模板（snap.xml:1820-1853） | 常规 | 常规 |
| care_setting | 就医场景字典（住院/门诊） | care_setting_type（snap.xml:67-98） | 常规 | 常规 |
| drug | 药品字典 | concept_id 绑概念 + dosage_form/strength/route + maximum/minimum_daily_dose（snap.xml:852-889） | 药品是概念的具体化 | 是 |
| drug_ingredient | 药品成分 | drug_id + ingredient_id（概念）+ strength（snap.xml:889-904） | 复方药拆成分行 | 常规 |
| drug_reference_map | 药品-外部术语映射 | drug_id + term_id + concept_map_type（snap.xml:930-963） | 常规 | 常规 |
| medication_dispense | 发药回执 | drug_order_id + status/status_reason + was_substituted/substitution_type（snap.xml:1572-1626） | 履行侧独立成表带完整审计 | 值得学 |

## 程序与病人状态（8 张）

解决「跨就诊的慢病管理」：程序定义、病人加入、程序内状态机、工作流状态字典，结局也是概念。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/programs-and-states.md](schema/programs-and-states.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| program | 程序定义 | concept_id（程序即概念）+ outcomes_concept_id（snap.xml:2705-2734） | 程序复用概念体系 | 常规 |
| program_attribute_type | 程序扩展属性类型 | 通用模板（snap.xml:2734-2770） | 常规 | 常规 |
| patient_program | 病人加入程序 | date_enrolled/date_completed + outcome_concept_id + location_id（snap.xml:2365-2396） | 结局、完成时间在加入行上 | 是 |
| patient_program_attribute | 加入扩展属性 | 通用 attribute（snap.xml:2399-2432） | 常规 | 常规 |
| patient_state | 程序内状态轨迹 | patient_program_id + state + start_date/end_date + encounter_id（snap.xml:2432-2463） | 状态即区间行，当前态=end 为 NULL | 是 |
| program_workflow | 程序工作流定义 | program_id + concept_id（snap.xml:2770-2797） | 工作流也挂概念 | 常规 |
| program_workflow_state | 工作流状态字典 | initial/terminal 布尔标起止态（snap.xml:2797-2830） | 起止态是数据位 | 值得学 |
| concept_state_conversion | 程序状态与概念映射 | concept_id + program_workflow_id + program_workflow_state_id（snap.xml:716-729） | 状态↔概念桥接表 | 常规 |

## 用户、权限与站点（17 张）

解决「谁能干什么、在哪干」：字符串主键 RBAC（可继承），站点（location）带层级与标签，provider 是「当医生的那个人」。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/users-and-locations.md](schema/users-and-locations.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| users | 登录账号 | person_id 关联（用户即人）；system_id 业务编号；password+salt；email 唯一；uuid 未设唯一（snap.xml:3260-3296） | username 可空、登录标识多轨 | 是 |
| user_property | 用户键值偏好 | user_id + property + property_value（snap.xml:3239-3250） | 常规 | 常规 |
| user_role | 用户-角色 | (user_id, role) 复合主键（snap.xml:3250-3260） | 常规 | 常规 |
| role | 角色（主键=角色名） | role VARCHAR(50) 主键（snap.xml:3096-3104） | 字符串主键，重命名=数据迁移 | 是 |
| privilege | 权限（主键=权限名） | privilege VARCHAR(255) 主键（snap.xml:2694-2702） | 常规 | 常规 |
| role_privilege | 角色-权限 | (role, privilege) 复合主键（snap.xml:3107-3114） | 常规 | 常规 |
| role_role | 角色继承 | parent_role + child_role 复合主键（snap.xml:3117-3124） | 继承是数据行，注意环检测在应用层 | 值得学 |
| location | 站点/诊所 | parent_location 自引用层级 + address 十余列 + location_type_concept_id（snap.xml:1413-1465） | 站点树 + 类型也是概念 | 常规 |
| location_attribute | 站点扩展属性 | 通用模板（snap.xml:1465-1495） | 常规 | 常规 |
| location_attribute_type | 站点属性类型定义 | 通用模板（snap.xml:1498-1531） | 常规 | 常规 |
| location_tag | 站点标签 | tag 唯一（snap.xml:1534-1559） | 站点归类不靠层级靠标签 | 常规 |
| location_tag_map | 站点-标签关联 | (location_id, location_tag_id) 复合主键（snap.xml:1562-1569） | 多对多 | 常规 |
| provider | 医护提供者 | person_id（人是基座）+ identifier + provider_role_id（snap.xml:2830-2860） | 「人是医生」是可退休的角色行 | 是 |
| provider_attribute | 医护扩展属性 | 通用模板（snap.xml:2860-2890） | 常规 | 常规 |
| provider_attribute_type | 医护属性类型定义 | 通用模板（snap.xml:2893-2926） | 常规 | 常规 |
| provider_role | 医护角色字典 | 纯字典 + retired（snap.xml:2929-2957） | 常规 | 常规 |
| user_security_state | 用户的私密安全状态（登录尝试、锁定时间戳等，不进 user_property） | (user_id, property) 唯一约束 + uuid 列唯一 + 3 个外键到 users；由 3.0.x 增量迁移建表，2.9.x 快照里没有（updates/liquibase-update-to-latest-3.0.x.xml:225-247） | 「迁移里建表」也是 schema，全景按最终 schema 计数 | 常规 |

## 平台设施（16 张）

通用设施：全局配置、调度、序列化、分布式锁、事件外发、HL7 消息队列、通知、报表。判断：这组属于「读结构即可、不必逐列学」的基础层。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/platform.md](schema/platform.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| global_property | 全局配置键值 | property 主键 + datatype/handler_config + 三个权限列（snap.xml:1304-1325） | 配置项能绑权限 | 常规 |
| scheduler_task_config | 内置调度器任务配置 | schedulable_class + start_time_pattern + repeat_interval（snap.xml:3127-3155） | cron 表达式进数据 | 常规 |
| scheduler_task_config_property | 调度任务配置的键值属性 | task_config_id + name/value（snap.xml:3158-3167） | 常规 | 常规 |
| serialized_object | 序列化对象存储 | type/subtype + serialization_class + serialized_data（snap.xml:3170-3210） | 常规 | 常规 |
| clob_datatype_storage | 大文本存储 | uuid + value（snap.xml:98-111） | 把大文本从窄表挪出去 | 值得学 |
| shedlock | 分布式任务锁（ShedLock 库） | name 主键 + lock_until/locked_at/locked_by（snap.xml:3210-3226） | 锁表即定时任务的互斥 | 常规 |
| outbox_event | 领域事件外发 | status 默认 PENDING + error_count + completed_listeners（snap.xml:2232-2261） | 事务内写事件、异步分发 | 是 |
| hl7_in_queue | HL7 待处理消息队列 | hl7_source + message_state（snap.xml:1370-1390） | 队列/错误/归档分表 | 常规 |
| hl7_in_error | HL7 处理出错的消息 | hl7_source + message_state（snap.xml:1346-1367） | 常规 | 常规 |
| hl7_in_archive | HL7 已处理归档的消息 | hl7_source + message_state（snap.xml:1325-1343） | 常规 | 常规 |
| hl7_source | HL7 消息源 | 纯字典（snap.xml:1393-1413） | 常规 | 常规 |
| notification_alert | 站内通知 | satisfied_by_any + alert_read（snap.xml:1653-1678） | 常规 | 常规 |
| notification_alert_recipient | 通知的接收人 | alert_id + user_id 复合主键（snap.xml:1681-1697） | 常规 | 常规 |
| notification_template | 通知模板 | sender/recipients（snap.xml:1700-1713） | 常规 | 常规 |
| report_object | 报表定义 | xml_data 存定义（snap.xml:3042-3074） | 报表定义即数据 | 常规 |
| report_schema_xml | 报表 schema XML | xml_data 存 schema（snap.xml:3077-3093） | 常规 | 常规 |

## 来源

- [oss] openmrs/openmrs-core @ 9119330（MPL-2.0，`LICENSE:1`，快照经 GitHub tarball 获取）；行号出自 `api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml`

## 未核实

- 各表的外键/唯一约束细节：本全景的约束信息只对卡片与深读逐列读过的表完整（约 30 张），其余表的 `<constraints>` 属性未逐一展开，「复合主键」等描述来自列名与 Liquibase 惯例的推断。
- `notification_template.recipients` 的取值形态；`report_object` 的 xml_data schema。
- `users.uuid` 未设唯一约束是否有意（多数表 uuid 唯一）。
- hl7 消息流转的状态机取值（message_state 枚举未读）。
