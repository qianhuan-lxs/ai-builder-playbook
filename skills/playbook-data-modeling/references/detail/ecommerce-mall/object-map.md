# mall 领域对象全景

> 基线：macrozheng/mall @ `dcaa93b`（Apache-2.0，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

口径：只数项目自己建的业务表。全库 76 张表全部来自业务模块（pms 商品 / oms 订单 / sms 营销 / ums 会员与后台用户 / cms 内容），mall 没有 Shiro/Hibernate 这类框架自建的会话或缓存表，故无排除项。表定义全部在 `document/sql/mall.sql`（Navicat 从 MySQL 5.7.19 导出的建表 + 演示数据 dump，`document/sql/mall.sql:1-10`）；表数量数法：`grep -c "CREATE TABLE" document/sql/mall.sql` = 76。行号对应快照 commit（由任务给定，快照内无 `.git` 可复核）[1]。

mall 是教学项目：演示数据与建表语句混在同一份 dump 里；全库只有 4 个二级索引（`document/sql/mall.sql:1827-1828,2733-2734`），全景里「关键关系与约束」一栏大多只能写逻辑外键，物理约束几乎不存在——这本身就是读这张地图时要记住的背景。

## 商品（pms）（18 张）

解决「卖什么」：SPU（商品详情）与 SKU（可下单单元）分离，规格/参数用 EAV 三件套支撑不同类目，价格促销规则一类一表，审核与调价留痕。核心链路是 pms_product → pms_sku_stock，其余表都挂在这条主轴上。读法与取舍见 [product](product.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/product.md](schema/product.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片/深读 |
| --- | --- | --- | --- | --- |
| pms_product | SPU 商品主档 | 逻辑外键 brand_id、product_category_id、feight_template_id、product_attribute_category_id；仅主键索引 | 冗余 brand_name/product_category_name 免 join；promotion_type 枚举标记当前生效促销 | 卡片·深读商品 |
| pms_sku_stock | SKU 价格与库存 | 逻辑外键 product_id；仅主键索引 | stock/lock_stock 两段式预留；sp_data JSON 存规格组合 | 卡片·深读商品 |
| pms_brand | 品牌 | 仅主键索引 | 冗余 product_count/product_comment_count 计数列；first_letter 支持按首字母导航 | 深读商品 |
| pms_product_category | 商品分类树（两级） | parent_id=0 表示一级（列注释，`document/sql/mall.sql:1430`） | 冗余 product_count；level 列与 parent_id 冗余表达层级 | 卡片·深读商品 |
| pms_product_attribute | 属性定义（规格/参数） | 逻辑外键 product_attribute_category_id；type 区分规格(0)/参数(1) | input_list 逗号分隔可选值；search_type/filter_type 把检索意图写进定义 | 卡片·深读商品 |
| pms_product_attribute_category | 属性分组（按类目） | 仅主键索引 | 冗余 attribute_count/param_count | 深读商品 |
| pms_product_attribute_value | 商品的属性取值（EAV 值表） | 逻辑外键 product_id、product_attribute_id | 值列规格多值用逗号分隔（列注释，`document/sql/mall.sql:1286`） | 卡片·深读商品 |
| pms_product_category_attribute_relation | 类目-属性筛选配置 | 逻辑外键 product_category_id、product_attribute_id | 表注释「用于设置分类筛选条件（只支持一级分类）」（`document/sql/mall.sql:1497`） | 深读商品 |
| pms_member_price | 会员价 | 逻辑外键 product_id、member_level_id | 冗余 member_level_name | 卡片·深读商品 |
| pms_product_ladder | 阶梯价（满 N 件打折） | 逻辑外键 product_id | count/discount/price 三列一条规则 | 卡片·深读商品 |
| pms_product_full_reduction | 满减（同商品） | 逻辑外键 product_id | 表注释「只针对同商品」（`document/sql/mall.sql:1518`） | 卡片·深读商品 |
| pms_feight_template | 运费模板 | 仅主键索引 | charge_type 按重量/按件数；列名拼错（feight/continme，`document/sql/mall.sql:968-975`）——教学项目的活化石 | 深读商品 |
| pms_album | 商品相册 | 仅主键索引 | pic_count 冗余计数；SPU 的 album_pics 列另存逗号分隔副本 | 全景带过 |
| pms_album_pic | 相册图片 | album_pic 逻辑外键 album_id（完整列清单见表结构） | 常规 | 全景带过 |
| pms_comment | 商品评价 | 逻辑外键 product_id | 快照 member_nick_name/product_name；star 0-5；pics 逗号分隔 | 全景带过 |
| pms_comment_replay | 评价回复 | 逻辑外键 comment_id | type 区分会员/管理员回复 | 全景带过 |
| pms_product_operate_log | 商品调价操作日志 | 逻辑外键 product_id | old/new 成对列（price/sale_price/gift_point/use_point_limit）——调价审计专用结构 | 深读商品 |
| pms_product_vertify_record | 商品审核记录 | 逻辑外键 product_id | 审核人 + status + 反馈详情 | 深读商品 |

## 订单（oms）（8 张）

解决「怎么成交与履约」：购物车 → 订单（金额七分法 + 金额按行分摊）→ 超时取消/发货/收货的状态流转 → 售后申请。订单行快照商品信息，订单头快照收货人与发票信息。读法与取舍见 [order](order.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/order.md](schema/order.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片/深读 |
| --- | --- | --- | --- | --- |
| oms_cart_item | 购物车项 | 逻辑外键 member_id、product_id、product_sku_id | 加购时快照价格与商品图文；同一商品重复加购是更新数量（无唯一约束防重） | 深读订单 |
| oms_order | 订单头 | 逻辑外键 member_id、coupon_id；软删除 delete_status | 金额七分法；收货人/发票快照；status int 状态机；每阶段一个时间列 | 卡片·深读订单 |
| oms_order_item | 订单行 | 逻辑外键 order_id、product_sku_id | 商品全套快照 + 优惠分摊四列 + product_attr JSON | 卡片·深读订单 |
| oms_order_operate_history | 订单操作流水 | 逻辑外键 order_id | operate_man 注释枚举「用户；系统；后台管理员」（`document/sql/mall.sql:695`） | 卡片·深读订单 |
| oms_order_return_apply | 退货售后申请单 | 逻辑外键 order_id、company_address_id（退货收货仓库地址） | 独立售后状态机；product_price 与 product_real_price 双价格 | 卡片·深读订单 |
| oms_order_return_reason | 退货原因字典 | 仅主键索引 | 常规字典表（name/sort/status） | 深读订单 |
| oms_order_setting | 订单时限配置（单行配置表） | 仅主键索引 | 五个超时参数：秒杀/普通单超时关闭（分）、自动确认收货（天）、自动完成、自动好评——超时机制全部可配置 | 卡片·深读订单 |
| oms_company_address | 公司收发货地址 | 仅主键索引 | send_status/receive_status 标记默认发货/退货仓 | 深读订单 |

## 营销（sms）（13 张）

解决「怎么促成交」：优惠券（模板/实例/适用范围）、限时购（活动/场次/商品）、首页运营位。营销表共同点是「配置表 + 关系表 + 冗余名称列」。读法与取舍见 [promotion](promotion.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/promotion.md](schema/promotion.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片/深读 |
| --- | --- | --- | --- | --- |
| sms_coupon | 优惠券模板 | 仅主键索引 | use_type（全场/指定分类/指定商品）驱动三张 relation 表；publish/receive/use 三个计数列 | 卡片·深读营销 |
| sms_coupon_history | 优惠券实例（领取/核销流水） | idx_member_id、idx_coupon_id（`document/sql/mall.sql:1827-1828`，全库少有的二级索引） | use_status 0 未用/1 已用/2 过期；order_id/order_sn 回链订单 | 卡片·深读营销 |
| sms_coupon_product_relation | 券-指定商品 | 逻辑外键 coupon_id、product_id | 冗余 product_name/product_sn | 深读营销 |
| sms_coupon_product_category_relation | 券-指定分类 | 逻辑外键 coupon_id、product_category_id | 冗余分类名与父分类名 | 深读营销 |
| sms_flash_promotion | 限时购活动（日期区间） | 仅主键索引 | status 上下线 | 卡片·深读营销 |
| sms_flash_promotion_session | 限时购场次（每日时刻） | 仅主键索引 | start_time/end_time 是 time 类型，每天循环 | 卡片·深读营销 |
| sms_flash_promotion_product_relation | 场次-商品（秒杀价/限量/限购） | 同时带 flash_promotion_id 与 flash_promotion_session_id | 促销参数挂在组合关系上而非商品上 | 卡片·深读营销 |
| sms_flash_promotion_log | 限时购开播提醒记录 | 逻辑外键 member_id、product_id | 冗余 member_phone/product_name | 全景带过 |
| sms_home_advertise | 首页轮播广告 | 仅主键索引 | type 区分 PC/app 轮播位；click_count 计数 | 全景带过 |
| sms_home_brand | 首页推荐品牌 | 逻辑外键 brand_id | 冗余 brand_name | 全景带过 |
| sms_home_new_product | 首页新鲜好物 | 逻辑外键 product_id | 冗余 product_name | 全景带过 |
| sms_home_recommend_product | 首页人气推荐 | 逻辑外键 product_id | 冗余 product_name | 全景带过 |
| sms_home_recommend_subject | 首页推荐专题 | 逻辑外键 subject_id | 冗余 subject_name | 全景带过 |

## 会员（ums 前台）（13 张）

解决「消费者是谁、增长体系怎么算」：会员身份 + 等级权益 + 积分/成长值余额与流水 + 标签任务。余额列与流水表并存，一致性靠应用层。读法与取舍见 [member-rbac](member-rbac.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/member.md](schema/member.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片/深读 |
| --- | --- | --- | --- | --- |
| ums_member | 消费者会员 | idx_username、idx_phone 唯一（`document/sql/mall.sql:2733-2734`） | integration/growth 余额列放行内；password 存 bcrypt | 卡片·深读会员与权限 |
| ums_member_level | 会员等级 | 仅主键索引 | growth_point 门槛 + 6 个 priviledge_* 特权位 | 卡片·深读会员与权限 |
| ums_member_statistics_info | 会员统计（1:1 反范式） | 逻辑外键 member_id（无唯一约束） | 十几个统计列独立成表，减少主行锁冲突 | 卡片·深读会员与权限 |
| ums_growth_change_history | 成长值流水 | 逻辑外键 member_id | change_type「0->增加；1->减少」+ source_type 来源 | 卡片·深读会员与权限 |
| ums_integration_change_history | 积分流水 | 逻辑外键 member_id | 与成长值流水同构（`document/sql/mall.sql:2674-2683`） | 卡片·深读会员与权限 |
| ums_integration_consume_setting | 积分抵扣规则（单行配置） | 仅主键索引 | 每元抵扣积分、单笔抵扣上限百分比、与券同用开关 | 深读会员与权限 |
| ums_member_rule_setting | 积分/成长值获取规则（单行配置） | 仅主键索引 | type 区分积分规则/成长值规则（`document/sql/mall.sql:2867`） | 深读会员与权限 |
| ums_member_receive_address | 收货地址 | 逻辑外键 member_id | default_status 标记默认地址 | 深读会员与权限 |
| ums_member_tag | 会员标签定义 | 仅主键索引 | 自动打标签阈值：finish_order_count/finish_order_amount（`document/sql/mall.sql:2910-2911`） | 深读会员与权限 |
| ums_member_member_tag_relation | 会员-标签关系 | 逻辑外键 member_id、tag_id | 常规 | 全景带过 |
| ums_member_task | 会员任务（送积分/成长值） | 仅主键索引 | type 区分新手/日常任务 | 全景带过 |
| ums_member_product_category_relation | 会员偏好分类 | 逻辑外键 member_id、product_category_id | 常规（表注释「用户喜欢的分类」） | 全景带过 |
| ums_member_login_log | 会员登录流水 | 逻辑外键 member_id | login_type 区分 PC/Android/iOS/小程序（`document/sql/mall.sql:2790`） | 全景带过 |

## 后台权限（ums 后台）（12 张）

解决「运营人员能做什么」：RBAC 五实体 + 五关系表。菜单管界面可见性，资源管接口可调性，权限树管按钮粒度。读法与取舍见 [member-rbac](member-rbac.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/admin-rbac.md](schema/admin-rbac.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片/深读 |
| --- | --- | --- | --- | --- |
| ums_admin | 后台账号 | 仅主键索引（username 无唯一约束） | bcrypt 密码；login_time 最近登录 | 卡片·深读会员与权限 |
| ums_role | 角色 | 仅主键索引 | admin_count 冗锦计数 | 卡片·深读会员与权限 |
| ums_menu | 后台菜单树 | parent_id 树形；仅主键索引 | level 显式存级数（`document/sql/mall.sql:2945`） | 卡片·深读会员与权限 |
| ums_resource | 后端 API 资源 | 逻辑外键 category_id | 只有 url 字符串无 method 列（`document/sql/mall.sql:3025-3032`） | 卡片·深读会员与权限 |
| ums_resource_category | API 资源分类 | 仅主键索引 | 常规 | 全景带过 |
| ums_permission | 功能权限树 | pid 树形 | type 枚举目录/菜单/按钮（`document/sql/mall.sql:2991`）；value 给 Spring Security | 卡片·深读会员与权限 |
| ums_admin_role_relation | 管理员-角色 | 逻辑外键 admin_id、role_id | 常规；无复合唯一约束 | 深读会员与权限 |
| ums_role_menu_relation | 角色-菜单 | 逻辑外键 role_id、menu_id | 常规 | 全景带过 |
| ums_role_resource_relation | 角色-资源 | 逻辑外键 role_id、resource_id | 常规 | 全景带过 |
| ums_role_permission_relation | 角色-权限 | 逻辑外键 role_id、permission_id | 常规 | 全景带过 |
| ums_admin_permission_relation | 管理员-权限（旁路直授） | 逻辑外键 admin_id、permission_id | 与角色授权并存的直授通道 | 全景带过 |
| ums_admin_login_log | 后台登录流水 | 逻辑外键 admin_id | ip/address/user_agent | 全景带过 |

## 内容（cms）（12 张）

解决「运营内容怎么组织」：帮助中心、专题、话题、优选专区，都是「内容 + 分类 + 与商品的关系」三段式。通用运营内容，不单独写深读。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/content.md](schema/content.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片/深读 |
| --- | --- | --- | --- | --- |
| cms_help | 帮助文章 | 逻辑外键 category_id | help.category_id 无索引 | 全景带过 |
| cms_help_category | 帮助分类 | 仅主键索引 | help_count 冗余 | 全景带过 |
| cms_member_report | 用户举报（评价/话题/评论） | 无外键，report_type 区分举报对象 | report_status 与 handle_status 两列分开「受理」与「结论」（`document/sql/mall.sql:68-69`） | 全景带过 |
| cms_subject | 专题 | 逻辑外键 category_id | 冗余 collect_count/read_count/comment_count 三个计数（`document/sql/mall.sql:134-136`） | 全景带过 |
| cms_subject_category | 专题分类 | 仅主键索引 | 常规 | 全景带过 |
| cms_subject_product_relation | 专题-商品关系 | 逻辑外键 subject_id、product_id | 常规 | 全景带过 |
| cms_subject_comment | 专题评论 | 逻辑外键 subject_id | 快照 member_nick_name/member_icon | 全景带过 |
| cms_topic_comment | 话题评论 | 逻辑外键 topic_id | 快照 member_nick_name/member_icon | 全景带过 |
| cms_topic | 话题（带奖品的参与型活动） | 逻辑外键 category_id | attend_count/attention_count 计数；start_time/end_time 活动窗口 | 全景带过 |
| cms_topic_category | 话题分类 | 仅主键索引 | 常规 | 全景带过 |
| cms_prefrence_area | 优选专区 | 仅主键索引 | pic 列用了 varbinary 类型存图片地址（`document/sql/mall.sql:85`）——教学项目的类型失误样本 | 全景带过 |
| cms_prefrence_area_product_relation | 优选专区-商品关系 | 逻辑外键 prefrence_area_id、product_id | 常规 | 全景带过 |

## 来源

1. [oss] macrozheng/mall @ dcaa93b（commit 由任务给定），Apache License 2.0（快照根目录 `LICENSE:1-4`）。快照经 GitHub tarball 获取。本文所有路径相对快照根目录，行号对应快照实际文件内容。

## 未核实

- pms_album_pic、oms_cart_item 等表的完整列清单曾因读取截断未核对，现已由表结构层逐列照录（`schema/` 下各文件），以那里为准。
- star 数与 commit 无法在快照内复核。
