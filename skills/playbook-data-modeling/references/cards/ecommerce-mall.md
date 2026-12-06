# mall：电商平台的数据建模与数据库优化

> 一句话定位：mall 是一套中文互联网圈流传最广的电商教学项目（前台商城 + 后台管理），Spring Boot + MyBatis/MyBatisGenerator + MySQL 单库，配 Redis、RabbitMQ、Elasticsearch、MongoDB；最值得学的是它把「电商领域该有哪些表」讲得非常全——SPU/SKU 拆分、订单金额分摊、优惠券模板/实例分离、规格参数 EAV、两段式库存预留，76 张表就是一份电商领域模型目录。它是教学项目：带演示数据、索引极少、部分写路径有并发缺陷，读它的领域建模，不要照抄它的工程实现。

## 概况

| 项 | 内容 |
| --- | --- |
| 仓库 | macrozheng/mall @ commit dcaa93b（任务给定的快照锚点；快照内无 `.git`，commit 无法本地复核）[1] |
| 行业 | 电商（商品、订单、营销、会员、后台权限、内容） |
| 技术栈与数据库 | Java + Spring Boot（master 分支为 Spring Boot 3.5 + JDK 17，`README.md:19`）+ MyBatis 与 MyBatisGenerator（`README.md:71-72`）；数据库 MySQL——建库脚本来自 MySQL 5.7.19 的 Navicat 导出（`document/sql/mall.sql:5`），依赖声明 mysql-connector-j 9.3.0（`pom.xml:46`）；周边 Redis、RabbitMQ、Elasticsearch、MongoDB、Druid、PageHelper（`README.md:69-90`） |
| 许可证 | Apache License 2.0。依据：快照根目录 `LICENSE:1-4`，标准 Apache 2.0 授权文本，无附加条款 |
| 规模 | 约 85k star（任务给定，快照内无法复核）；76 张表（口径：只数项目自建业务表，mall 无框架会话/缓存表，无排除项）。表数数法：`grep -c "CREATE TABLE" document/sql/mall.sql` 输出 76；按前缀分：pms 商品 18 张、ums 会员/后台用户 25 张、sms 营销 13 张、cms 内容 12 张、oms 订单 8 张 |
| Schema 文件 | `document/sql/mall.sql`（3257 行，建表 + 演示数据 INSERT 一起导出）；`document/pdm/mall.pdm`（PowerDesigner 模型文件，含 ER 图，二进制 XML，未逐项核对）；各模块的查询 SQL 在 `mall-mbg`（生成）与 `mall-portal/src/main/resources/dao/`（手写） |

先说清楚定位：mall 明确自我介绍是「一套电商系统……基于SpringBoot+MyBatis实现」（`README.md:31`），DDL 文件是 Navicat 从本地库导出的完整 dump，建表语句之间夹着大量演示订单/商品数据（如 `document/sql/mall.sql:495` 起的 oms_order 演示行）。它演示的是「领域表该怎么分」，而不是高并发生产 schema——后面性能一节会给出证据。

## 这个项目要解决的建模难题

1. **一个商品怎么拆成 SPU 与 SKU，规格参数怎么表达**：商品详情页展示的是 SPU（华为 P20），下单扣库存、定价格的是 SKU（颜色 x 容量组合）。mall 用 `pms_product`（SPU）+ `pms_sku_stock`（SKU，含价格与库存）两张表回答，SKU 的销售属性用 JSON 字符串存进 `sp_data`（`document/sql/mall.sql:1660-1673`）。而类目各异的「规格」（决定 SKU 组合）与「参数」（纯展示）两类属性，用属性定义表 + 属性值表 + 类目-属性关系表三件套表达（见精选表 5）。
2. **订单金额怎么分摊**：一张订单有总额、运费、促销优惠、优惠券抵扣、积分抵扣、管理员调整等多种金额口径；订单行还要把整单优惠按比例摊到每个商品上（`promotion_amount`/`coupon_amount`/`integration_amount`/`real_amount`，`document/sql/mall.sql:580-583`），否则退款、开票对不上账。售后也因此必须是独立单据：退货申请有自己的状态机、处理人、凭证和「实付单价」退款基数（`document/sql/mall.sql:749-778`）。
3. **促销的「多态」怎么建表**：单品促销价、会员价、阶梯价、满减、优惠券、限时购各有自己的规则结构。mall 的答案是每类促销一张独立表（`pms_member_price`、`pms_product_ladder`、`pms_product_full_reduction`、`sms_coupon`……），SPU 上再冗余一个 `promotion_type` 枚举标记当前生效哪一种（`document/sql/mall.sql:1125`）；限时购则拆成活动（日期）x 场次（每日时刻）x 商品（价格与限量）三层正交结构（`document/sql/mall.sql:1894-2007`）。
4. **两套身份体系**：后台管理员（`ums_admin` + RBAC）与前台消费者（`ums_member` + 会员等级/积分/成长值）是完全不同的实体，各自独立的登录、日志和增长体系，绝不共用一张用户表。
5. **库存的两段式生命周期**：下单「锁库存」（`lock_stock` 增加）、超时未支付「释放」（`lock_stock` 减少）、发货「扣库存」（`stock` 与 `lock_stock` 同减），一个 `int` 库存被拆成两个字段表达三个阶段（`document/sql/mall.sql:1665,1670`）。

## 骨干实体关系

```mermaid
erDiagram
    pms_product ||--o{ pms_sku_stock : "一个 SPU 多个 SKU"
    pms_product_category ||--o{ pms_product : "商品归属分类"
    pms_product_category ||--o{ pms_product_category : "parent_id 两级树"
    pms_product ||--o{ pms_product_attribute_value : "商品属性值"
    pms_product_attribute ||--o{ pms_product_attribute_value : "属性定义"
    ums_member ||--o{ oms_order : "下单"
    oms_order ||--o{ oms_order_item : "订单行"
    oms_order_item }o--|| pms_sku_stock : "按 SKU 下单"
    oms_order ||--o{ oms_order_operate_history : "状态流转留痕"
    sms_coupon ||--o{ sms_coupon_history : "领取/使用记录"
    ums_member ||--o{ sms_coupon_history : "会员持券"
    ums_admin ||--o{ ums_admin_role_relation : "后台 RBAC"
    ums_role ||--o{ ums_admin_role_relation : ""
```

未画入但重要的关系：优惠券与指定商品/分类的多对多关系表 `sms_coupon_product_relation`、`sms_coupon_product_category_relation`（`document/sql/mall.sql:1855-1879`）；限时购三表 `sms_flash_promotion` + `sms_flash_promotion_session` + `sms_flash_promotion_product_relation`；订单退货申请 `oms_order_return_apply`（`document/sql/mall.sql:749-777`）。

## 子域与深读

全库 76 张业务表分五个业务子域 + 一个运营内容子域。全部表的清单见[领域对象全景](../detail/ecommerce-mall/object-map.md)；核心子域各有深读一篇。每个子域每张表的全部字段见「表结构」一列的文件，由提取脚本从源码生成，不做概括。

| 子域 | 解决什么问题 | 表数 | 深读 | 表结构 |
| --- | --- | --- | --- | --- |
| 商品（pms） | SPU/SKU、规格参数 EAV、定价规则、审核调价留痕 | 18 | [商品子域深读](../detail/ecommerce-mall/product.md) | [schema](../detail/ecommerce-mall/schema/product.md) |
| 订单（oms） | 成交与履约：金额分摊、快照、超时取消、售后 | 8 | [订单子域深读](../detail/ecommerce-mall/order.md) | [schema](../detail/ecommerce-mall/schema/order.md) |
| 营销（sms） | 优惠券模板/实例、限时购三层结构、首页运营位 | 13 | [营销子域深读](../detail/ecommerce-mall/promotion.md) | [schema](../detail/ecommerce-mall/schema/promotion.md) |
| 会员与后台权限（ums） | 两套身份体系：消费者增长记账 + 后台 RBAC | 25 | [会员与权限子域深读](../detail/ecommerce-mall/member-rbac.md) | [member](../detail/ecommerce-mall/schema/member.md)、[admin-rbac](../detail/ecommerce-mall/schema/admin-rbac.md) |
| 内容（cms） | 帮助、专题、话题、优选专区等运营内容 | 12 | 无深读，见全景对应小节 | [schema](../detail/ecommerce-mall/schema/content.md) |

## 数据模型地图

| 领域（前缀） | 核心表 | 一句话职责 |
| --- | --- | --- |
| 商品 pms | pms_product、pms_sku_stock、pms_brand、pms_product_category | SPU 详情、SKU 价格库存、品牌、两级分类树 |
| 商品属性 pms | pms_product_attribute、pms_product_attribute_category、pms_product_attribute_value、pms_product_category_attribute_relation | 规格/参数的定义、分组、取值与类目筛选配置 |
| 商品定价促销 pms | pms_member_price、pms_product_ladder、pms_product_full_reduction、pms_feight_template | 会员价、阶梯价、满减、运费模板，每类规则一张表 |
| 订单 oms | oms_order、oms_order_item、oms_order_operate_history、oms_cart_item、oms_order_return_apply | 订单头（含金额分摊与收货快照）、订单行、状态流水、购物车、退货申请 |
| 营销 sms | sms_coupon(+history+两张 relation)、sms_flash_promotion(+session/log/relation)、sms_home_* | 优惠券模板与领取实例、限时购、首页推荐位 |
| 会员 ums | ums_member、ums_member_level、ums_member_statistics_info、ums_growth_change_history、ums_integration_change_history | 消费者身份、等级权益、统计反范式、成长值/积分流水 |
| 后台权限 ums | ums_admin、ums_role、ums_menu、ums_resource、ums_permission + 5 张 relation 表 | 后台 RBAC：用户-角色-菜单/资源/权限 |
| 内容 cms | cms_subject、cms_topic、cms_help(+category)、cms_prefrence_area | 专题、话题、帮助、优选专区等运营内容 |
| 日志与运营 ums | ums_admin_login_log、ums_member_login_log、ums_member_tag(+relation)、ums_member_task、ums_member_rule_setting | 登录流水（IP/UA/城市）、自动打标签（按完成单量/金额阈值）、签到任务与积分成长规则配置 |

## 骨干表逐列解读

17 组骨干表按域分组：订单 5 张、商品 5 组、营销 3 组、会员 3 组、后台权限 1 组。每组写「用途 → 表结构（`id` 自增主键、时间列等常规列合并带过）→ 非显然列的设计意图 → 主要查询与支撑索引」；每张表全部 76 张的清单与一句话职责见[领域对象全景](../detail/ecommerce-mall/object-map.md)。mall 的通例先记一句：**全库没有物理外键，只有 4 个二级索引**，下列「索引与约束」除特别说明外都只有 `PRIMARY KEY (id)`。

### 1. oms_order —— 订单头：金额分摊 + 收货快照 + 隐式状态机

要点（`document/sql/mall.sql:444-490`）：`order_sn` varchar(64) 是给人看的订单编号；金额不是一笔总数，而是拆成 `total_amount`（总金额）、`pay_amount`（应付）、`freight_amount`（运费）、`promotion_amount`（促销优惠）、`integration_amount`（积分抵扣）、`coupon_amount`（券抵扣）、`discount_amount`（后台人工调整）七个 decimal(10,2) 列；`status` int 注释枚举「0->待付款；1->待发货；2->已发货；3->已完成；4->已关闭；5->无效订单」；收货人信息（姓名、电话、省市区、详细地址）直接快照在订单上而非引用地址表；`payment_time`/`delivery_time`/`receive_time`/`comment_time` 每个阶段一个时间列；`delete_status` int 做软删除；`order_type` 区分普通单与秒杀单。

- 金额七分法的设计意图：每一列对应一种「钱为什么变少」的原因，退款、对账、报表都能按列回溯；把人工调整单独列为 `discount_amount`，避免运营手工改价污染促销统计。
- 收货信息快照：地址表（`ums_member_receive_address`）随时可改可删，订单必须保存下单那一刻的地址副本——这是「订单即历史凭证」的典型处理。
- 时间列按阶段拆开而不是一张变更表，读单据时一次取全生命周期；真正的操作留痕另存 `oms_order_operate_history`（见第 3 张）。
- 发票信息也快照在订单上：`bill_type`（不开发票/电子/纸质）、`bill_header`（抬头）、`bill_content`、`bill_receiver_phone`/`bill_receiver_email`（`document/sql/mall.sql:468-472`）——开票是订单的一次性动作，抬头跟着下单快照走，不引用独立的发票抬头表。

索引与约束：只有 `PRIMARY KEY (id)`（`document/sql/mall.sql:489`）。`order_sn` 无唯一索引、`member_id` 无索引——按订单号查询、按会员查订单列表都会全表扫描，生产化时必须补。
主要查询与索引：支付回调查单按 `order_sn + status=0 + delete_status=0`（`mall-portal/src/main/java/com/macro/mall/portal/service/impl/OmsPortalOrderServiceImpl.java:432-436`）；超时取消按 `status=0 AND create_time < 截止时间` 扫描（`mall-portal/src/main/resources/dao/PortalOrderDao.xml:45-47`）；会员订单列表由后台 MBG Example 按 member_username/status 动态拼条件。三条路径在现有 DDL 下都无索引支撑。

### 2. oms_order_item —— 订单行：商品快照 + 优惠分摊到行

要点（`document/sql/mall.sql:565-588`）：`product_id`/`product_sku_id` 只做弱关联，同时快照 `product_pic`、`product_name`、`product_brand`、`product_sn`、`product_price`、`product_sku_code`、`product_category_id` 全套商品信息；分摊列 `promotion_amount`、`coupon_amount`、`integration_amount`、`real_amount`（该行优惠后实付）；`gift_integration`/`gift_growth` 记录该行产生的积分与成长值；`product_attr` varchar(500) 存 JSON 数组形式的销售属性。

- 商品快照的意义：商品改名、改图、改价后，历史订单必须还能还原当时卖了什么、卖多少钱、什么规格。快照列比关联查询抗「源数据漂移」，代价是行宽。
- 分摊列与订单头七分法呼应：整单优惠（如满减）按行金额比例拆到每行，`real_amount` 求和等于 `pay_amount`，退款时按行退才不会算错。
- `product_attr` 的 JSON 与 SKU 的 `sp_data` 内容一致，是下单时刻规格的再次快照。

索引与约束：只有主键（`document/sql/mall.sql:587`），`order_id` 无索引——「查一张订单的所有行」只能全表扫；生产化必补 `(order_id)` 索引。
主要查询与索引：订单详情按 `o.id` 主键点查头表后 LEFT JOIN 行表（`mall-portal/src/main/resources/dao/PortalOrderDao.xml:10-27`）；退款按 product_sku_id 找历史行。

### 3. oms_order_operate_history —— 订单状态流水

表结构（`document/sql/mall.sql:692-700`）：`id` 自增主键、`order_id` 逻辑外键、`create_time`；`operate_man` varchar(100)「操作人：用户；系统；后台管理员」（注释即来源枚举）；`order_status` 记变更后的状态，与订单头同一套枚举；`note` 备注。
设计意图：这是「流水只记目标状态」的写法——想知道上一个状态要按 order_id 找前一条；操作来源靠字符串字段区分人/系统/后台，查询统计时按值分组即可。
主要查询与索引：后台订单详情页按 order_id 拉流水倒序展示；无 order_id 索引，全表扫。

### 4. oms_order_setting —— 订单时限配置（单行配置表）

表结构（`document/sql/mall.sql:835-843`）：`id` 自增主键 + 五个超时参数列：`flash_order_overtime`（秒杀订单超时关闭，分）、`normal_order_overtime`（正常订单超时，分）、`confirm_overtime`（发货后自动确认收货，天）、`finish_overtime`（自动完成交易，天，之后不能申请售后）、`comment_overtime`（自动好评，天）。演示数据一行 `(1, 60, 120, 15, 7, 7)`。
设计意图：超时机制全部参数化，定时/延迟任务读配置而不是写死常量；单行表是「全局配置」最简单的落地，代价是改一行配置影响全站，没有灰度能力（判断）。
主要查询与索引：下单与超时任务启动时读全表一行，主键扫即可。

### 5. oms_order_return_apply —— 售后单：一张表装下申请、审核、逆向物流

表结构（`document/sql/mall.sql:749-778`）：`id` 自增主键；`order_id` + 冗余 `order_sn`；`company_address_id` 指向退货收货仓（oms_company_address）；`create_time`/`handle_time`/`receive_time` 三段时间；其余为快照与处理字段。
非显然列：商品快照（`product_pic`/`product_name`/`product_brand`/`product_attr`/`product_count`）与订单行同构；价格存两个口径——`product_price`（原单价）与 `product_real_price`（实付单价，分摊优惠后），退款基数按实付；`return_amount` 退款总额；`status` 枚举「0->待处理；1->退货中；2->已完成；3->已拒绝」；申请侧 `reason`/`description`/`proof_pics`（凭证图逗号分隔），审核侧 `handle_man`/`handle_note`，逆向物流侧 `receive_man`/`receive_note`。
设计意图：售后是独立申请单而非订单状态加值——它有自己的状态机、处理人与凭证；双价格列让审核人看见差价、退款按实付算。
主要查询与索引：后台售后列表按 status 分页、用户按 order_id 查自己的申请；两者都无索引，仅主键（`document/sql/mall.sql:777`）。

### 6. pms_product —— SPU：宽表 + 反范式名称 + 多状态位

要点（`document/sql/mall.sql:1085-1129`）：外键有 `brand_id`、`product_category_id`、`feight_template_id`、`product_attribute_category_id`，但同时冗余 `brand_name`、`product_category_name` 两个名称列；一组状态位 int 列：`publish_status`（上下架）、`verify_status`（审核）、`new_status`、`recommand_status`、`preview_status`、`delete_status`；`sale`（销量）、`stock`（库存合计）、`price`（基准价）、`promotion_price`（促销价）直接放在 SPU 上；`promotion_type` int 枚举「0->没有促销使用原价;1->促销价；2->会员价；3->阶梯价；4->满减；5->限时购」并配 `promotion_start_time`/`promotion_end_time`/`promotion_per_limit`；`detail_html`/`detail_mobile_html` 两个 TEXT 列存富文本详情；`service_ids` 用逗号分隔字符串存「无忧退货/快速退款/免费包邮」。

- `brand_name`/`product_category_name` 反范式：列表页展示 SPU 时免一次 join，代价是改名要同步两张表——mall 是教学项目，同步逻辑由应用层负责（判断：这种冗余在真实系统里要么靠事件同步，要么干脆不存）。
- `promotion_type` 把「当前生效的促销类型」收敛成一个枚举 + 时间窗，前端一眼知道该按哪张促销表去算价；五种促销各自的真实规则在各自表里，SPU 上只留指针语义。
- 状态位用 int 注释枚举而不是 MySQL ENUM，加状态不用改表结构，代价是库内无约束、脏值靠应用层拦截。

索引与约束：只有主键（`document/sql/mall.sql:1128`）。`brand_id`、`product_category_id`、`publish_status` 等筛选列全无索引。
主要查询与索引：后台商品列表按类目/品牌/上下架多条件分页（MBG Example 动态条件，`README.md:56,72`）；前台详情按 id 主键点查；促销计算一次 JOIN SKU/阶梯/满减四表（`mall-portal/src/main/resources/dao/PortalProductDao.xml:45-74`）。所有筛选列无索引。

### 7. pms_sku_stock —— SKU：价格与库存的最小售卖单元

要点（`document/sql/mall.sql:1660-1673`）：`product_id` 指回 SPU；`sku_code` varchar(64) 商家编码；`price` 与 `promotion_price` 两档价格；`stock`（剩余库存）、`lock_stock`（锁定库存）、`low_stock`（预警值）三个 int；`sale` 销量；`sp_data` varchar(500) 存 JSON 数组 `[{"key":"颜色","value":"黑色"},{"key":"容量","value":"32G"}]` 描述这个 SKU 是哪个规格组合。

- `stock` 与 `lock_stock` 拆开是全表最有含金量的设计：下单只加 `lock_stock`（可售 = stock - lock_stock），支付/发货才真扣 `stock`，超时取消只回滚 `lock_stock`——两段式预留让「占位」与「成交」分开，支持未支付订单超时释放。
- `sp_data` 用 JSON 而不是规格值关系表：SKU 的规格组合只在详情页展示和下单快照用，不需要按属性反查 SKU，所以牺牲结构化换开发效率（判断：需要「按颜色筛选所有 SKU」类查询时，这个设计要重做）。
- 演示数据里 `lock_stock` 出现负数（如 `document/sql/mall.sql:1678` 的 -24），侧面印证它的并发控制是「应用层先查再写」，不是数据库保证（见性能一节第 3 条）。

索引与约束：只有主键（`document/sql/mall.sql:1672`），`product_id` 无索引，`sku_code` 无唯一约束。
主要查询与索引：商品详情按 product_id 取全部 SKU；下单锁库存按主键逐个「先查后改」（`mall-portal/src/main/java/com/macro/mall/portal/service/impl/OmsPortalOrderServiceImpl.java:734-740`）；发货/取消按主键集合批量 CASE WHEN 原子更新（`mall-portal/src/main/resources/dao/PortalOrderDao.xml:50-90`）。

### 8. pms_product_attribute 三件套 —— 规格与参数的 EAV 建模

要点：`pms_product_attribute`（`document/sql/mall.sql:1177-1191`）是属性定义表：`type` 区分「0->规格；1->参数」；`select_type`（唯一/单选/多选）、`input_type`（手工录入/列表选取）、`input_list` varchar(255) 存逗号分隔可选项、`search_type`（不检索/关键字/范围检索）、`filter_type`（筛选样式）、`related_status`（相同属性是否关联商品）、`hand_add_status`（是否支持手动新增）。`pms_product_attribute_category`（`document/sql/mall.sql:1254-1260`）按业务类目（如「手机数码-手机通讯」）给属性分组，并带 `attribute_count`/`param_count` 计数列。`pms_product_attribute_value`（`document/sql/mall.sql:1282-1288`）只有四列：id、product_id、product_attribute_id、value——每个商品的每个属性一行。`pms_product_category_attribute_relation`（`document/sql/mall.sql:1492-1497`）把属性挂到一级分类上作为筛选条件。

- 规格与参数同表不同 type：规格驱动 SKU 生成，参数只是详情页展示；合并一张定义表避免两套几乎相同的元数据。
- `value` 列里「参数单值，规格有多个时以逗号隔开」（列注释，`document/sql/mall.sql:1286`）——EAV 的 value 列混装标量与列表，解析责任交给应用层。
- 检索意图前置：定义表上的 `search_type`/`filter_type` 声明「这个属性将来要不要进搜索/筛选」，是给 ES 搜索（mall-search 模块）和类目筛选页用的元数据，不是给 MySQL 用的。

索引与约束：三张表都只有主键。value 表无 `(product_id)`、`(product_attribute_id)` 索引。
主要查询与索引：加购页取「某商品的可选规格」按 `product_attribute_category_id + type=0` 过滤（`mall-portal/src/main/resources/dao/PortalProductDao.xml:31-40`）；类目筛选页按 category_attribute_relation 找属性——都是全表扫。

### 9. pms_product_category —— 商品分类两级树

表结构（`document/sql/mall.sql:1428-1442`）：`id` 自增主键；`parent_id`「上机分类的编号：0表示一级分类」（注释原文含错别字）+ `level` int「0->1级；1->2级」；`product_count` 冗余商品数；`nav_status`（是否显示在导航栏）、`show_status`、`sort`、`icon`、`keywords`、`description`。
设计意图：树深度被硬编码成两级（level 枚举写死），parent_id 与 level 冗余表达同一层级，写入时同时维护；`nav_status` 把「要不要进导航」这类运营开关放进分类行。
主要查询与索引：前台按 parent_id=0 取一级分类再逐级展开；`pms_product.product_category_id` 与本表 parent_id 都无索引。

### 10. 定价规则三表 —— 每类促销一张表，规则列即业务语义

表结构：`pms_member_price`（`document/sql/mall.sql:988-995`）只有五列：product_id、member_level_id、member_price、member_level_name（冗余等级名）——「某个等级看这个商品多少钱」一行一条。`pms_product_ladder`（`document/sql/mall.sql:1564-1571`）：product_id + `count`（满足的商品数量）+ `discount`（折扣）+ `price`（折后价格），买 N 件打 X 折一行一条。`pms_product_full_reduction`（`document/sql/mall.sql:1512-1518`）：product_id + `full_price`（满）+ `reduce_price`（减），表注释明确「只针对同商品」。
设计意图：三张表的共同点是规则本身简单到只有 2-3 个业务列，不值得建通用促销规则引擎，直接一类一表、一列一义；「满减只针对同商品」这条业务边界写在表注释里。与 SPU 的 `promotion_type` 呼应——SPU 标记当前走哪类促销，定价时按类型查对应表。
主要查询与索引：下单促销计算把三表与 SPU/SKU 一次 JOIN 拉齐（`mall-portal/src/main/resources/dao/PortalProductDao.xml:45-74`），按 `p.id IN (...)` 批量；三表 `product_id` 均无索引，全扫后靠 join 条件过滤。

### 11. sms_coupon —— 优惠券模板：规则与预算

表结构（`document/sql/mall.sql:1779-1799`）：`id` 自增主键；`type`「0->全场赠券；1->会员赠券；2->购物赠券；3->注册赠券」（发放渠道）、`platform` 使用平台、`amount` 面额、`min_point` 使用门槛（0 无门槛）、`per_limit` 每人限领、`member_level` 可领会员等级、`enable_time` 可领取开始时间、`code` 优惠码；`use_type`「0->全场通用；1->指定分类；2->指定商品」；计数三列 `publish_count`（发行）/`receive_count`（已领）/`use_count`（已用）；`start_time`/`end_time` 使用窗。
设计意图：模板定义规则与预算，计数列就是预算阀门——「还能不能领」读一行判断，不必 count 实例表；适用范围按 use_type 拆进两张 relation 表并冗余名称（含父分类名，`document/sql/mall.sql:1855-1862`）。
主要查询与索引：前台「商品可用券」是三路 UNION——全场券直查 + 分类券经 relation + 商品券经 relation，各段都按 `use_type` 和 `start_time/end_time` 过滤（`mall-portal/src/main/resources/dao/PortalProductDao.xml:75-101`）；模板表只有主键。

### 12. sms_coupon_history —— 优惠券实例：持券列表兼核销台账

表结构（`document/sql/mall.sql:1814-1829`）：`id` 自增主键；`coupon_id`、`member_id`；`coupon_code` 券实例码、`get_type`（0 后台赠送/1 主动领取）、`use_status`「0->未使用；1->已使用；2->已过期」、`use_time`、`order_id` + 冗余 `order_sn` 回链订单、冗余 `member_nickname`、`create_time`。
设计意图：实例表同时是「我的优惠券」列表和核销流水——核销写 `use_status=1` + `use_time` + `order_id`，一表两用；过期态（2）的维护方在快照代码里没找到，靠使用窗动态过滤兜底（判断）。
索引与主要查询：`idx_member_id`、`idx_coupon_id`（`document/sql/mall.sql:1827-1828`）——全库 4 个二级索引里的 2 个都在这张表，分别支撑「我的优惠券」和「券的领取明细」；`(coupon_id, member_id)` 无唯一约束，重复领券靠应用层判断。

### 13. sms_flash_promotion 三表 —— 限时购的活动-场次-商品三层

表结构：`sms_flash_promotion`（活动，`document/sql/mall.sql:1894-1902`）：`start_date`/`end_date` date 类型日期区间 + `status` 上下线。`sms_flash_promotion_session`（场次，`document/sql/mall.sql:1999-2007`）：`start_time`/`end_time` 是 **time 类型**（每日时刻，如 08:00:00-10:00:00，演示数据 `document/sql/mall.sql:2012`）——场次是每天循环的时间窗，与活动的日期区间正交。`sms_flash_promotion_product_relation`（`document/sql/mall.sql:1932-1942`）：同时携带 `flash_promotion_id` 与 `flash_promotion_session_id`，把商品挂到「活动 x 场次」组合上，并在此定 `flash_promotion_price`（秒杀价）、`flash_promotion_count`（场次限量）、`flash_promotion_limit`（每人限购）、`sort`。另有 `sms_flash_promotion_log`（`document/sql/mall.sql:1913-1922`）记录会员的开播提醒（subscribe_time/send_time，冗余 member_phone/product_name）。
设计意图：「活动（日期）x 场次（每日时刻）x 商品（价格与限量）」三层正交；促销参数挂在组合关系上而不是商品上，同一商品可在多场次重复上架、不同价格（演示数据 `document/sql/mall.sql:1947-1951`）；秒杀库存复用 SKU 的 stock/lock_stock（订单 order_type=1 标记秒杀单，`document/sql/mall.sql:461`），schema 层不为秒杀单独建库存表（判断）。
主要查询与索引：前台按「当前活动 + 当前时刻落在哪一场」定位场次再取商品列表；三表均只有主键，relation 表 `(flash_promotion_id, flash_promotion_session_id)` 无索引、无唯一约束。

### 14. ums_member —— 消费者会员：双唯一键 + 余额列

表结构（`document/sql/mall.sql:2712-2735`）：`id` 自增主键；`username`、`phone` 双唯一索引（idx_username、idx_phone）；`password` varchar(64) 存 bcrypt 哈希（演示数据带 `$2a$10$` 前缀，`document/sql/mall.sql:2740`）；`member_level_id` 指向等级；`status` 启用位、`source_type` 注册来源；增长列四件套 `integration`（可用积分）、`growth`（成长值）、`luckey_count`（剩余抽奖）、`history_integration`（累计积分）直接放行内；gender/birthday/city/job/personalized_signature 画像列。
设计意图：登录路径的等值查询是消费者侧唯一被索引照顾的高频操作；余额列让「有多少积分」一次主键读回答，变动另写流水（见下）——余额与流水的一致性靠应用层同事务双写，积分/成长值这类「错了能补」的资产可以接受，真金白银账户不建议（判断）。
主要查询与索引：登录按 username/phone 走唯一索引；积分明细按 member_id 查两张流水表——无索引，全表扫。

### 15. ums_member_level —— 会员等级：门槛 + 特权位

表结构（`document/sql/mall.sql:2755-2770`）：`id` 自增主键；`growth_point` 升级门槛；`default_status` 默认等级位；`free_freight_point` 免运费标准（金额）；`comment_growth_point` 每次评价获成长值；六个 `priviledge_*` 特权位（免邮/签到/评论奖励/专享活动/会员价格/生日，注释拼写 priviledge）；`note`。
设计意图：等级权益是有限布尔集合，用「门槛 + 6 个特权位」一表表达，不建权益关系表；会员价特权与 pms_member_price 定价表联动。
主要查询与索引：下单时按 member.member_level_id 取一行判断特权，主键扫。

### 16. ums_member_statistics_info —— 会员统计：1:1 反范式拆表

表结构（`document/sql/mall.sql:2879-2897`）：`id` 自增主键；`member_id` 逻辑外键（无唯一约束）；`consume_amount`、`order_count`、`coupon_count`、`comment_count`、`return_order_count`、`login_count`、`attend_count`、`fans_count`、`collect_product/subject/topic/comment_count`、`invite_friend_count` 十余个计数列 + `recent_order_time` 最近下单时间。
设计意图：统计列高频更新且只在会员详情/运营后台用，拆成 1:1 表避免高频 UPDATE 打在会员主行上；流水表是真相源，统计列是聚合缓存（mall 未读到聚合刷新代码，判断为应用层直更）。
主要查询与索引：会员详情页按 member_id 取一行——无索引也无唯一约束，全表扫。

### 17. 后台 RBAC 五表 —— 用户-角色-菜单/资源/权限

要点：`ums_admin`（`document/sql/mall.sql:2156-2168`）后台账号，bcrypt 密码 + `login_time` 最近登录；`ums_role`（`document/sql/mall.sql:3096-3105`）角色，带 `admin_count` 反范式计数；`ums_menu`（`document/sql/mall.sql:2940-2950`）后台左侧菜单树（`parent_id` + `level` 菜单级数 + `hidden` 前端隐藏 + `name` 前端路由名）；`ums_resource`（`document/sql/mall.sql:3025-3032`）API 资源，只有 `url` 字符串 + `category_id` 分类，没有 HTTP method 列——按 URL 前缀匹配鉴权；`ums_permission`（`document/sql/mall.sql:2985-2996`）是树形功能权限：`pid` 父级、`value` 权限值（给 Spring Security 用）、`type` 枚举「0->目录；1->菜单；2->按钮（接口绑定权限）」。关系表五张：admin-role、role-menu、role-resource、role-permission、admin-permission（`document/sql/mall.sql:2632,3118,3200,3168,2616`）。

- 「菜单」与「资源」分开是这套 RBAC 的关键：菜单控制「界面上能看到什么」，资源（URL）控制「接口能调什么」，登录后把角色的资源列表转成 Spring Security 的权限串。多数后台系统只做其一，mall 两层都建了。
- `ums_permission.type` 把权限分成目录/菜单/按钮三级树，按钮级权限绑定接口——这是「按钮粒度鉴权」的表结构原型。
- 关系表全部只有 id + 两个 bigint 外键 + 主键，没有 (role_id, resource_id) 唯一约束，防重靠应用层（判断：角色授权这类低频写，可以接受；但五张关系表全无二级索引，按角色查资源是全表扫）。

索引与约束：所有关系表只有 `PRIMARY KEY (id)`。
主要查询与索引：登录后按 admin → admin_role_relation → role → role_resource_relation → resource 链式 join 加载权限串（mall-security/mall-admin 模块，模块职责见 `README.md:56-60`）；五张关系表无二级索引，靠小表全扫。

## 性能与数据库优化

先给结论：这是一个索引极度克制的教学 schema——76 张表里只有 4 个二级索引（`grep -n "INDEX\|KEY \`" document/sql/mall.sql | grep -v "PRIMARY KEY" | wc -l` = 4，即 `document/sql/mall.sql:1827-1828` 与 `2733-2734`）。以下手法与坑都有出处：

1. **批量 CASE WHEN 扣库存**：发货扣库存把多行合并成一条 UPDATE，`SET stock = CASE id WHEN ... THEN stock - #{qty} END, lock_stock = CASE id ... WHERE id IN (...)`（`mall-portal/src/main/resources/dao/PortalOrderDao.xml:50-68`）。`stock = stock - n` 是数据库原子算术，同位并发下不会把对方减掉的量覆盖回去；一次网络往返更新整单所有 SKU 也减少连接占用。
2. **同样的 CASE WHEN 模式复用在锁释放**：超时取消只回滚 `lock_stock`（`mall-portal/src/main/resources/dao/PortalOrderDao.xml:77-90`），批量状态变更 `updateOrderStatus` 也用 `IN` 一次改多单（`PortalOrderDao.xml:69-76`）——把循环调用合并为集合操作的意识贯穿在手写 DAO 里。
3. **两段式库存预留（含缺陷）**：下单时 `lockStock()` 是「先 selectByPrimaryKey 再 updateByPrimaryKeySelective」的读-改-写（`mall-portal/src/main/java/com/macro/mall/portal/service/impl/OmsPortalOrderServiceImpl.java:734-740`），两个并发下单会互相覆盖 lock_stock，超卖就是这么来的；对比第 1 条的原子算术写法，这是教学项目留下的反面教材。
4. **超时订单有两个互为备份的机制**：RabbitMQ 延迟消息（下单时发 TTL 消息，`mall-portal/src/main/java/com/macro/mall/portal/component/CancelOrderSender.java:23-29`，用 `setExpiration` 设置死信延迟）负责精确取消；`getTimeOutOrders` 则按 `status = 0 AND create_time < NOW() - 分钟` 扫库兜底（`mall-portal/src/main/resources/dao/PortalOrderDao.xml:29-48`）。这条扫描在 76 表 4 索引的现状下是全表扫描，真要用必须加 `(status, create_time)` 索引——DDL 里没有（判断：教学演示可以扫，生产必须有）。
5. **订单号生成外包给 Redis**：`generateOrderSn` 用 `redisService.incr(key)` 按「日期 + 平台 + 支付方式 + 6 位自增」拼 18 位单号（`mall-portal/src/main/java/com/macro/mall/portal/service/impl/OmsPortalOrderServiceImpl.java:443-461`，incr 调用在 `:450`），避免数据库自增 ID 进单号暴露单量，也不用 DB 序列表抢号。
6. **订单详情一次 JOIN 取头 + 行**：`getDetail` 用 LEFT JOIN + 前缀列名（`ot_`）+ 嵌套 resultMap 把订单头和订单行一次查回（`mall-portal/src/main/resources/dao/PortalOrderDao.xml:10-27`），避免 N+1；`oms_order_item` 的行数据在列名上做了命名空间隔离。
7. **物理分页**：技术选型表声明用 PageHelper 做「MyBatis物理分页插件」（`README.md:88`），所有列表查询走 LIMIT 而不是内存分页。
8. **读写分离的领域划分**：商品搜索不在 MySQL 里做 LIKE，而是 mall-search 模块把商品导入 Elasticsearch（`README.md:59`，`mall-search` 模块）；MySQL 只承担交易与台账，模糊检索外置——电商库最常见的读写职责切分。
9. **反范式就绪但一致性靠应用**：`pms_product.brand_name`、`sms_coupon_history.member_nickname`、relation 表的名称列都是为免 join 而生的冗余；mall 没有触发器也没有同步任务，改名的同步靠 service 代码。可以学它的「为查询路径冗余」，同步机制要自己补。
10. **每个状态一个时间列**：`oms_order` 的 payment_time/delivery_time/receive_time/comment_time（`document/sql/mall.sql:484-487`）让「统计各阶段耗时」不用解析 history 表，报表查询只扫订单头。
11. **DDL 风格统一且保守**：全库 `ENGINE = InnoDB ... ROW_FORMAT = DYNAMIC`、显式 `USING BTREE` 主键（如 `document/sql/mall.sql:490,489`），字符集统一 utf8（非 utf8mb4，emoji 会在 varchar 列上出问题——生产化要换）。金额一律 decimal(10,2)、数量一律 int、状态一律 int + 注释枚举，没有枚举类型和触发器，迁移全靠重新导出——这套「朴素但一致」的规范是 dump 可读的前提。
12. **日志类数据独立建表**：后台与会员的登录流水各自一张表（`ums_admin_login_log` 带 ip/address/user_agent，`document/sql/mall.sql:2186-2194`；`ums_member_login_log` 带 login_type 区分 PC/Android/iOS/小程序，`document/sql/mall.sql:2784-2793`），与业务表完全隔离——日志表可自由清理或归档，不拖累业务表的备份策略。

## 从教学 schema 到生产 schema：改造清单

以上都是判断：mall 的领域划分值得学，但直接搬进生产前，按本文读到的证据至少要补这几件事——

1. **补索引**：全库只有 4 个二级索引。至少要补：`oms_order(order_sn)` 唯一、`oms_order(member_id, delete_status)`、`oms_order(status, create_time)`（服务超时扫描，`mall-portal/src/main/resources/dao/PortalOrderDao.xml:29-48`）、`oms_order_item(order_id)`、`pms_sku_stock(product_id)` 唯一、五张 RBAC 关系表的两侧外键。
2. **补唯一约束**：`pms_sku_stock.sku_code`、`sms_coupon_history(coupon_id, member_id)`（防重复领券）、RBAC 关系表复合唯一——目前全部靠应用层自律。
3. **修 lockStock 的读-改-写竞态**：换成 `PortalOrderDao.xml:50-68` 的原子算术写法并加 `WHERE stock - lock_stock >= 数量` 条件，或上 Redis 预扣 + 异步落库。
4. **拆库拆表预案**：订单表按时间归档、登录日志表（`ums_admin_login_log`，`document/sql/mall.sql:2186-2194`）定期清理——DDL 里没有任何分区/归档设计，数据量上来后是第一块短板。
5. **金额列升级**：decimal(10,2) 上限约 4300 万，且没有「分」级整数列的选项说明；对账系统建议统一 DECIMAL 精度策略并加币种列（现在无 currency 概念）。
6. **JSON 列的结构化**：`sp_data`/`product_attr`/`proof_pics` 都是弱结构，生产化时规格要么拆关系表（支持按属性检索），要么上 MySQL 5.7+ 的 JSON 函数 + 生成列索引。

## 可迁移的建模模式

| 模式 | 一句话 | 本项目证据 | 照搬时要注意 |
| --- | --- | --- | --- |
| 计数器与反范式 | 列表页/预算判断要用的计数直接冗余在行内，流水表做真相源 | sms_coupon 的 publish/receive/use_count（`document/sql/mall.sql:1792-1794`）、pms_product.sale、pms_product_category.product_count、ums_member_statistics_info 整表（`document/sql/mall.sql:2879-2897`） | mall 没有同步机制证据，照搬要自己补「事件/流水驱动计数」的更新代码 |
| 状态机、账本与流水 | 单据状态用 int 枚举列 + 每阶段时间列，操作留痕另建流水表 | oms_order.status 与四个阶段时间列（`document/sql/mall.sql:460,484-487`）、oms_order_operate_history（`document/sql/mall.sql:692-700`）、ums_growth_change_history（`document/sql/mall.sql:2653-2661`） | 状态迁移守卫要在 service 层做条件更新，mall 只靠前端流程；流水记目标状态不记 from→to |
| 自定义字段（EAV） | 属性定义表声明类型/录入方式/是否检索，值表只存 (对象, 属性, 值) | pms_product_attribute(+category/value/relation 四表，`document/sql/mall.sql:1177-1288,1492-1497`)，规格与参数用 type 列同表分流 | value 列混装标量与逗号分隔多值，要按属性检索/聚合时需改成结构化存储 |
| JSON 灵活字段 | 结构只在展示与快照用、不做条件查询的数据用 JSON 字符串列 | pms_sku_stock.sp_data（`document/sql/mall.sql:1671`）、oms_order_item.product_attr（`document/sql/mall.sql:586`） | 一旦出现「按规格筛选 SKU」需求就要回表拆结构 |
| 权限与 ACL | 菜单（界面可见）与资源（接口可调）分开建，角色批量挂关系 | ums_menu vs ums_resource + 五张 relation 表（`document/sql/mall.sql:3025-3032,3118-3205`） | resource 只有 url 无 method，照搬按需加列；关系表要补复合唯一约束 |
| 软删除、其他（库存两段式预留） | delete_status 标记删除；库存拆 stock/lock_stock 两字段表达预留-成交-释放三阶段 | oms_order.delete_status（`document/sql/mall.sql:482`）、pms_product.delete_status（`document/sql/mall.sql:1094`）、pms_sku_stock.stock/lock_stock（`document/sql/mall.sql:1665,1670`） | 预留的增减必须用原子算术 UPDATE 并带余量条件，mall 的先查后改写法有超卖竞态 |

## 来源

- [1] [oss] macrozheng/mall @ dcaa93b，Apache License 2.0（依据：快照根目录 `LICENSE:1-4` 的标准 Apache 2.0 文本）。快照经 GitHub tarball 获取，未提交到本仓库。本文所有 `document/...`、`mall-portal/...`、`README.md`、`pom.xml` 路径均相对快照根目录，行号对应快照实际文件内容；commit 号由任务给定，快照内无 `.git` 可复核。

## 未核实

- star 数（约 85k）与 commit dcaa93b 来自任务描述，快照内无法复核。
- `document/pdm/mall.pdm` ER 图只确认文件存在，未解析内容。
- 限时购（sms_flash_promotion 三表）与 cms 12 张表只读了表名清单，未逐列核对。
- mall-admin / mall-mbg 模块的 mapper XML 未逐个检查；本文查询证据取自 mall-portal 手写 DAO。
- Redis INCR 生成订单号在 Redis 故障时的降级行为未核实。
- lock_stock 负数出现在演示数据中（`document/sql/mall.sql:1678`），是演示期间并发下单造成还是手工构造，无法从快照确认。
