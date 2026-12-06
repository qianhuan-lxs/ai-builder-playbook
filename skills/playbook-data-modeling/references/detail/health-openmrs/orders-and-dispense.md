# OpenMRS 子域深读：医嘱与发药

> 基线：openmrs/openmrs-core @ 9119330（GitHub tarball 只读快照）。`路径:行号` 相对快照根目录；`snap.xml` 指 `api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml`。

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/orders-and-dispense.md](schema/orders-and-dispense.md)。

## 1. 这个子域解决什么业务问题

医嘱（order）是「医生对外的指令」：开药、开检验、转诊。它比订单难建模的地方在于：

1. **类型开放**：今天开药、明天开检验、后天转诊，还要允许部署方加新类型——但所有类型共享「谁开的、给谁、为什么、急不急」。
2. **指令不可变**：医嘱是法律文书，修改不能覆写。「改剂量」= 作废旧单 + 开新单，且两单必须能看出修订关系。
3. **医嘱要成组**：术前医嘱单、化疗方案是「一键开一组」，组本身是可复用的模板，模板还能被引用修订。
4. **履行要回执**：药房发药、检验科接收都是医嘱之外的事实，状态要与医嘱解耦。
5. **频次与剂量有行业语义**：每日三次、按需服用（PRN）——这些不是自由文本，要能计算与校验。

OpenMRS 的答案：orders 单表承全部类型（共享主键的子类型表扩展特定列），`previous_order_id + order_action` 修订链，order_set/order_group 两层组合，medication_dispense 独立履行回执。

## 2. 实体与关系

```mermaid
erDiagram
    encounter ||--o{ orders : "开出于"
    orders ||--o| drug_order : "子类型共享主键"
    orders ||--o| test_order : ""
    orders ||--o| referral_order : ""
    orders }o--|| order_type : "类型→实体类"
    orders }o--|| concept : "开的是什么"
    orders }o--o| orders : "previous_order_id 修订链"
    drug_order }o--|| drug : "药品字典"
    drug }o--|| concept : "药品是概念"
    drug ||--o{ drug_ingredient : "复方成分"
    order_group }o--|| order_set : "源自模板集"
    order_set ||--o{ order_set_member : "模板成员"
    orders ||--o{ medication_dispense : "发药回执"
    orders ||--o{ obs : "检验结果回填"
```

## 3. 逐表解读：非显然列、约束与索引

### orders（`snap.xml:2168-2229`）

常规列：order_id 自增主键、审计四列、voided 四件套、uuid 唯一。

非显然列：

- **定位五列非空**：`order_type_id`、`concept_id`（开的是什么，指向概念字典）、`orderer`、`encounter_id`、`patient_id`（:2172-2204）——每张单永远知道出处与归属。
- **修订链三件套**：`order_number VARCHAR(50)`（:2212-2214，业务编号，修订前后共用——判断：外部系统引用的稳定号）、`previous_order_id`（:2215，指回旧单）、`order_action VARCHAR(50)`（:2216-2218，NEW/REVISE/DISCONTINUE 等动作，取值未核实）。
- **生命周期时间列**：`date_activated`（生效时刻，非创建时刻）、`scheduled_date`（预约执行）、`auto_expire_date`（自动失效）、`date_stopped`（停止，:2185-2223）。判断：区分「创建/生效/停止/自动失效」四个时刻，是医嘱与普通订单的分水岭。
- `urgency VARCHAR(50)` 默认 ROUTINE（:2209-2211）+ `care_setting INT`（住院/门诊，:2220-2222）；场景字典 `care_setting`（:67-98）带 `care_setting_type` 区分场景大类。
- **履行侧两列**：`fulfiller_status` + `fulfiller_comment`（:2226-2227）——履行状态留个轻量指针在医嘱上，细节在履行表；`comment_to_fulfiller`（:2219）医生给执行科的留言。
- `accession_number`（:2205）：样本登记号，检验单对接 LIS。
- `instructions TEXT` + `order_reason`/`order_reason_non_coded`（:2184-2189）：coded/non-coded 双轨又出现。
- `order_group_id` + `sort_weight`（:2224-2225）：单可挂在组里并带组内排序。

索引：`order_for_patient(patient_id)`（`snap.xml:4622`）、`orders_in_encounter(encounter_id)`（:4837）、`discontinued_because`（:3831，停用原因）。

### drug_order / test_order / referral_order —— 共享主键的子类型表

- 三张子表主键都是 `order_id`（无自增）：`drug_order`（`snap.xml:904-930`）、`test_order`（:3226-3239）、`referral_order`（:2957-2970）。父行在 orders，子行在子表——**类继承的表实现（单表继承 + 类型判别）**。
- drug_order 的行业语义列：`dose` + `dose_units`（概念）、`frequency`（概念）、`route`（概念）、`duration`/`duration_units`、`quantity`/`quantity_units`、`as_needed`（PRN）+ `as_needed_condition`、`num_refills`、`dispense_as_written`（必配原研）、`dosing_type`/`dosing_instructions`、`drug_inventory_id`、`brand_name`、`drug_non_coded`。
- 判断：剂量、单位、频次、途径全部是**概念外键**——「每日三次」是字典里的概念，不是字符串；这让剂量单位换算和处方审核有字典可依。
- test_order/referral_order：`specimen_source`（标本来源，也是概念）/`laterality`（左右侧）/`clinical_history`/`frequency`/`number_of_repeats`/`location`。
- 子类型表的存在由 `order_type.java_class_name`（:2135 附近，类型→Java 实体类映射）驱动：新类型 = order_type 行 + 新子表（可选）。
- order_type 另有 `parent` 列（:2137 附近）支持类型层级；`order_type_class_map`（`(order_type_id, concept_class_id)` 复合主键，:2158-2168）限制「什么概念能开什么单」。

### order_frequency（`snap.xml:1856-1884`）

- `concept_id` + `frequency_per_day`（:1858-1860）——频次复用概念字典，同时给出可计算的每日次数。retired 四件套。

### order_group / order_set 族（`snap.xml:1884-2126`）

- order_group：一次开的组合，`order_set_id` 可空（从哪个模板实例化）+ `order_group_reason` + `parent_order_group`/`previous_order_group`（组也能修订，:1889-1900）。
- order_set：模板定义 `operator`（组内语义，如 ALL/ANY，取值未核实）+ `category`（:1990-1994）+ retired。
- order_set_member：模板成员 = `order_type` + `order_template`（模板细节列）+ `order_template_type` + `sequence_number` + `concept_id`（:2090-2100）。判断：成员的「医嘱参数」直接内嵌在模板列里，不为模板单独建 orders 影子行——模板是元数据，不是医嘱。
- 三层配套 attribute/_type 表（医嘱 :1787-1856、组 :1918-1987、集 :2019-2088）——全库统一的类型化扩展属性模板（`value_reference TEXT` + datatype/handler 配置）。

### drug / drug_ingredient / drug_reference_map（`snap.xml:852-963`）

- drug：`concept_id`（药品绑概念）+ `dosage_form` + `strength` + `route` + `maximum_daily_dose`/`minimum_daily_dose`（:854-870）+ retired。判断：药品是概念的具体化（「阿莫西林」是概念，「某厂 500mg 胶囊」是 drug）。
- drug_ingredient：`drug_id` + `ingredient_id`（成分也是概念）+ `strength`/`units`（:890-895）——复方药拆成分行，过敏豁免能按成分匹配。
- drug_reference_map：药品↔外部术语映射，与概念映射同构（:931-937）。

### medication_dispense（`snap.xml:1572-1626`）

- `drug_order_id` 关联医嘱 + `status`/`status_reason`（:1585-1587）+ `date_prepared`/`date_handed_over`（:1600-1601）。
- **替换审计三列**：`was_substituted` + `substitution_type` + `substitution_reason`（:1602-1604）——换发仿制药是高风险事件，独立成列强制留痕。
- `dispenser`、`quantity`/`dose_units`/`route`/`frequency`（履行时可能调整）+ voided 四件套（:1612-1618）。
- `type`（发药类型）与 `form_namespace_and_path`（:1605 附近）。
- 判断：履行状态（药房视角）与医嘱状态（医生视角）分表分列，双方各自流转互不覆盖——fulfill 侧只在 orders 留 `fulfiller_status` 一个轻量回读。

### orders 列的四组划分（改写自 `snap.xml:2168-2229` 的列清单）

| 组 | 列 | 行号 |
| --- | --- | --- |
| 定位 | order_type_id、concept_id、orderer、encounter_id、patient_id、care_setting | :2172-2222 |
| 修订链 | order_number、previous_order_id、order_action | :2212-2218 |
| 生命周期 | date_activated、scheduled_date、auto_expire_date、date_stopped | :2185-2223 |
| 履行与兜底 | fulfiller_status、fulfiller_comment、comment_to_fulfiller、accession_number、instructions、order_reason(+non_coded)、form_namespace_and_path | :2184-2228 |
| 组挂靠 | order_group_id、sort_weight | :2224-2225 |

判断：把列按「定位/修订/生命周期/履行」分组后，orders 的 30+ 列并不混乱——混乱感来自把四组语义读成一张平表。新设计医嘱类表时，先划这四组再落列，可以避免「加列加到看不懂」。

### attribute 三层伴表

医嘱（order_attribute/:1787、order_attribute_type/:1820）、医嘱组（order_group_attribute/:1918、_type/:1951）、医嘱集（order_set_attribute/:2019、_type/:2052）各自带一套与 concept_attribute 同构的类型化扩展属性（均为 `attribute_type_id` + `value_reference TEXT` + 完整 voided/审计列）。判断：三层都要可扩展，是因为「组」「集」也会携带部署方自有属性（如组的项目编号）；不想复制表的话，通用 attribute 表 + 宿主类型列是替代方案，代价是外键完整性更弱。

## 4. 状态机与不变量

- **医嘱修订不变量**：`order_action` ∈ {NEW, REVISE, DISCONTINUE, RENEW…}（取值未核实）；REVISE/DISCONTINUE 单必有 `previous_order_id` 指向有效旧单；旧单被修订后 `date_stopped` 落定。校验由服务层保证（代码未核）。
- **履行不变量**：一张 drug_order 可有多次 dispense 行（部分发药）；`medication_dispense.status` 流转与医嘱解耦。
- **模板不变量**：order_set 成员的 `order_template` 只在实例化为 order_group/orders 时才成为事实——模板行的变更不影响已开出的医嘱。
- **voided 语义**：医嘱作废走 voided 四件套（:2196-2201），履行记录另有自己的 voided。

## 5. 典型查询与支撑索引

| 查询 | 支撑索引 |
| --- | --- |
| 病人的在服医嘱 | `order_for_patient(patient_id)`（`snap.xml:4622`）+ `date_stopped IS NULL` 过滤 |
| 一次交互开了什么 | `orders_in_encounter(encounter_id)`（:4837） |
| 药房待发队列 | drug_order join orders 按 care_setting/urgency（读到的索引有限，判断为组合过滤） |
| 医嘱修订链追溯 | `previous_order_id` 自引用（:2215）+ `order_number` 等值（索引未见，未核实） |
| 停用原因统计 | `discontinued_because`（:3831） |
| 检验结果回填 | obs 的 `obs_order(order_id)`（:4572） |
| 组与模板展开 | order_group 按 order_set_id / order_set_member 按 order_set_id（复合逻辑键，未核实索引） |

## 6. 取舍与坑

- **值得抄**：单表继承 + 类型字典的开放类型模型；`order_number + previous_order_id + order_action` 的修订链（业务号对外稳定、链路对内可溯）；剂量/单位/频次/途径全部概念外键；模板与实例分层（order_set→order_group→orders）；履行回执独立成表带替换审计；`care_setting` 把「住院/门诊」做成字典而不是布尔。
- **不该照搬**：子类型表共享主键的写法要求「父行必在」由应用层保证（数据库层无复合防线）；类型数量爆炸后单表宽列问题会显现——OpenMRS 用 attribute 体系兜底，但新项目可考虑 JSONB 列承载子类型参数。
- **坑**：`order_number` 未读到唯一约束（:2212-2214 只有非空），唯一性依赖发号器——照搬时补 UNIQUE 或明确发号协议。
- **坑**：`fulfiller_status` 是自由字符串列（:2227），履行状态机没有数据库表达；与 medication_dispense.status 并存时口径要约定。
- **坑**：`order_reason_non_coded`/`drug_non_coded` 等兜底文本列是字典不全时的逃生门，报表口径要先排除或归并它们。

### medication_dispense 关键列清单（改写自 `snap.xml:1572-1626`）

| 组 | 列 | 行号 |
| --- | --- | --- |
| 挂点 | drug_order_id、patient_id、encounter_id、location_id、concept（药）、drug_id | :1574-1590 一带 |
| 履行语义 | status、status_reason、type、quantity(+units)、dose(+units)、route、frequency、as_needed、dosing_instructions | :1585-1599 |
| 时间与人员 | date_prepared、date_handed_over、dispenser | :1600 附近 |
| 替换审计 | was_substituted、substitution_type、substitution_reason | :1602-1604 |
| 溯源与约定 | form_namespace_and_path、voided 四件套、审计四列、uuid | :1605-1625 |

判断：履行行把「这次实际给了什么」完整复制了一份（剂量/途径/频次可能与医嘱不同）——发药差异不是异常分支，是常态化字段；读这张表能直接回答「病人实际拿到了什么」，不需要 join 医嘱。

### test_order / referral_order 的补充

- 两表主键同为无自增的 `order_id`（`snap.xml:3226-3239`、:2957-2970），列极少（specimen_source/laterality/clinical_history/frequency/number_of_repeats/location）。判断：非药品医嘱的「类型特定参数」本来就少，子表薄是正常态；不要为了对称硬造字段。

## 来源

- [oss] openmrs/openmrs-core @ 9119330（MPL-2.0，快照经 GitHub tarball 获取）；行号出自 `api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml`

## 未核实

- `order_action`、`urgency`、`medication_dispense.status`、`order_set.operator` 的枚举取值。
- `order_number` 的发号器实现与唯一性保证。
- 修订链校验（REVISE 必有 previous_order_id 等）的代码位置。
- drug_order 父子行插入的事务封装（Hibernate 映射侧）。
- `order_group.previous_order_group`/`parent_order_group` 的分工语义。
- order_group/order_set 的索引清单（未读到对应 createIndex 段）。
