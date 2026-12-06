# mall 表结构：会员（ums 前台）

> 表由 `document/sql/mall.sql` 里的 MySQL 建表语句定义（Navicat 从 MySQL 5.7.19 导出，建表与演示数据混在同一份 dump），本文件逐列照录 DDL 定义，由 `scripts/extract/ecommerce-mall.mjs` 从源码提取，不做概括。 [1]

> 基线：macrozheng/mall @ `dcaa93b`（Apache-2.0，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 13 张表。读法与取舍见 [member-rbac](../member-rbac.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **类型**：照录建表语句的写法，如 `varchar(64)`、`bigint(20)`、`decimal(10, 2)`；字符串列上重复出现的 `CHARACTER SET utf8 COLLATE utf8_general_ci` 与表级字符集一致，不逐列照录。
- **约束与默认值**：照录 `NOT NULL`、`DEFAULT`、`AUTO_INCREMENT` 与表尾的键子句；没有标「非空」的列即可空（DDL 里显式写的 `NULL DEFAULT NULL` 等价于可空无默认，不重复标注）。
- **索引**：名字照录建表语句；复合索引在表后「索引明细」展开。按 DDL，全库只有 4 个二级索引（`sms_coupon_history` 两个普通索引、`ums_member` 两个唯一索引），其余表只有主键；所有键都带 `USING BTREE`，不逐个重复。
- **说明**：列的 `COMMENT` 注释，照录原文。
- dump 里的演示数据 INSERT 与 `AUTO_INCREMENT = 当前值` 不照录。

## ums_member

来源：`document/sql/mall.sql:2712-2735`（MySQL 建表语句），19 列。InnoDB / utf8；表注释「会员表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `member_level_id` | `bigint(20)` | — | — | — |
| `username` | `varchar(64)` | 唯一 | `idx_username`（唯一） | 用户名 |
| `password` | `varchar(64)` | — | — | 密码 |
| `nickname` | `varchar(64)` | — | — | 昵称 |
| `phone` | `varchar(64)` | 唯一 | `idx_phone`（唯一） | 手机号码 |
| `status` | `int(1)` | — | — | 帐号启用状态:0->禁用；1->启用 |
| `create_time` | `datetime` | — | — | 注册时间 |
| `icon` | `varchar(500)` | — | — | 头像 |
| `gender` | `int(1)` | — | — | 性别：0->未知；1->男；2->女 |
| `birthday` | `date` | — | — | 生日 |
| `city` | `varchar(64)` | — | — | 所做城市 |
| `job` | `varchar(100)` | — | — | 职业 |
| `personalized_signature` | `varchar(200)` | — | — | 个性签名 |
| `source_type` | `int(1)` | — | — | 用户来源 |
| `integration` | `int(11)` | — | — | 积分 |
| `growth` | `int(11)` | — | — | 成长值 |
| `luckey_count` | `int(11)` | — | — | 剩余抽奖次数 |
| `history_integration` | `int(11)` | — | — | 历史积分数量 |

## ums_member_level

来源：`document/sql/mall.sql:2755-2770`（MySQL 建表语句），13 列。InnoDB / utf8；表注释「会员等级表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `name` | `varchar(100)` | — | — | — |
| `growth_point` | `int(11)` | — | — | — |
| `default_status` | `int(1)` | — | — | 是否为默认等级：0->不是；1->是 |
| `free_freight_point` | `decimal(10, 2)` | — | — | 免运费标准 |
| `comment_growth_point` | `int(11)` | — | — | 每次评价获取的成长值 |
| `priviledge_free_freight` | `int(1)` | — | — | 是否有免邮特权 |
| `priviledge_sign_in` | `int(1)` | — | — | 是否有签到特权 |
| `priviledge_comment` | `int(1)` | — | — | 是否有评论获奖励特权 |
| `priviledge_promotion` | `int(1)` | — | — | 是否有专享活动特权 |
| `priviledge_member_price` | `int(1)` | — | — | 是否有会员价格特权 |
| `priviledge_birthday` | `int(1)` | — | — | 是否有生日特权 |
| `note` | `varchar(200)` | — | — | — |

## ums_member_statistics_info

来源：`document/sql/mall.sql:2879-2897`（MySQL 建表语句），16 列。InnoDB / utf8；表注释「会员统计信息」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `member_id` | `bigint(20)` | — | — | — |
| `consume_amount` | `decimal(10, 2)` | — | — | 累计消费金额 |
| `order_count` | `int(11)` | — | — | 订单数量 |
| `coupon_count` | `int(11)` | — | — | 优惠券数量 |
| `comment_count` | `int(11)` | — | — | 评价数 |
| `return_order_count` | `int(11)` | — | — | 退货数量 |
| `login_count` | `int(11)` | — | — | 登录次数 |
| `attend_count` | `int(11)` | — | — | 关注数量 |
| `fans_count` | `int(11)` | — | — | 粉丝数量 |
| `collect_product_count` | `int(11)` | — | — | — |
| `collect_subject_count` | `int(11)` | — | — | — |
| `collect_topic_count` | `int(11)` | — | — | — |
| `collect_comment_count` | `int(11)` | — | — | — |
| `invite_friend_count` | `int(11)` | — | — | — |
| `recent_order_time` | `datetime` | — | — | 最后一次下订单时间 |

## ums_growth_change_history

来源：`document/sql/mall.sql:2653-2663`（MySQL 建表语句），8 列。InnoDB / utf8；表注释「成长值变化历史记录表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `member_id` | `bigint(20)` | — | — | — |
| `create_time` | `datetime` | — | — | — |
| `change_type` | `int(1)` | — | — | 改变类型：0->增加；1->减少 |
| `change_count` | `int(11)` | — | — | 积分改变数量 |
| `operate_man` | `varchar(100)` | — | — | 操作人员 |
| `operate_note` | `varchar(200)` | — | — | 操作备注 |
| `source_type` | `int(1)` | — | — | 积分来源：0->购物；1->管理员修改 |

## ums_integration_change_history

来源：`document/sql/mall.sql:2674-2684`（MySQL 建表语句），8 列。InnoDB / utf8；表注释「积分变化历史记录表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `member_id` | `bigint(20)` | — | — | — |
| `create_time` | `datetime` | — | — | — |
| `change_type` | `int(1)` | — | — | 改变类型：0->增加；1->减少 |
| `change_count` | `int(11)` | — | — | 积分改变数量 |
| `operate_man` | `varchar(100)` | — | — | 操作人员 |
| `operate_note` | `varchar(200)` | — | — | 操作备注 |
| `source_type` | `int(1)` | — | — | 积分来源：0->购物；1->管理员修改 |

## ums_integration_consume_setting

来源：`document/sql/mall.sql:2694-2701`（MySQL 建表语句），5 列。InnoDB / utf8；表注释「积分消费设置」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `deduction_per_amount` | `int(11)` | — | — | 每一元需要抵扣的积分数量 |
| `max_percent_per_order` | `int(11)` | — | — | 每笔订单最高抵用百分比 |
| `use_unit` | `int(11)` | — | — | 每次使用积分最小单位100 |
| `coupon_status` | `int(1)` | — | — | 是否可以和优惠券同用；0->不可以；1->可以 |

## ums_member_rule_setting

来源：`document/sql/mall.sql:2860-2869`（MySQL 建表语句），7 列。InnoDB / utf8；表注释「会员积分成长规则表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `continue_sign_day` | `int(11)` | — | — | 连续签到天数 |
| `continue_sign_point` | `int(11)` | — | — | 连续签到赠送数量 |
| `consume_per_point` | `decimal(10, 2)` | — | — | 每消费多少元获取1个点 |
| `low_order_amount` | `decimal(10, 2)` | — | — | 最低获取点数的订单金额 |
| `max_point_per_order` | `int(11)` | — | — | 每笔订单最高获取点数 |
| `type` | `int(1)` | — | — | 类型：0->积分规则；1->成长值规则 |

## ums_member_receive_address

来源：`document/sql/mall.sql:2833-2845`（MySQL 建表语句），10 列。InnoDB / utf8；表注释「会员收货地址表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `member_id` | `bigint(20)` | — | — | — |
| `name` | `varchar(100)` | — | — | 收货人名称 |
| `phone_number` | `varchar(64)` | — | — | — |
| `default_status` | `int(1)` | — | — | 是否为默认 |
| `post_code` | `varchar(100)` | — | — | 邮政编码 |
| `province` | `varchar(100)` | — | — | 省份/直辖市 |
| `city` | `varchar(100)` | — | — | 城市 |
| `region` | `varchar(100)` | — | — | 区 |
| `detail_address` | `varchar(128)` | — | — | 详细地址(街道) |

## ums_member_tag

来源：`document/sql/mall.sql:2907-2913`（MySQL 建表语句），4 列。InnoDB / utf8；表注释「用户标签表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `name` | `varchar(100)` | — | — | — |
| `finish_order_count` | `int(11)` | — | — | 自动打标签完成订单数量 |
| `finish_order_amount` | `decimal(10, 2)` | — | — | 自动打标签完成订单金额 |

## ums_member_member_tag_relation

来源：`document/sql/mall.sql:2803-2808`（MySQL 建表语句），3 列。InnoDB / utf8；表注释「用户和标签关系表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `member_id` | `bigint(20)` | — | — | — |
| `tag_id` | `bigint(20)` | — | — | — |

## ums_member_task

来源：`document/sql/mall.sql:2923-2930`（MySQL 建表语句），5 列。InnoDB / utf8；表注释「会员任务表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `name` | `varchar(100)` | — | — | — |
| `growth` | `int(11)` | — | — | 赠送成长值 |
| `intergration` | `int(11)` | — | — | 赠送积分 |
| `type` | `int(1)` | — | — | 任务类型：0->新手任务；1->日常任务 |

## ums_member_product_category_relation

来源：`document/sql/mall.sql:2818-2823`（MySQL 建表语句），3 列。InnoDB / utf8；表注释「会员与产品分类关系表（用户喜欢的分类）」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `member_id` | `bigint(20)` | — | — | — |
| `product_category_id` | `bigint(20)` | — | — | — |

## ums_member_login_log

来源：`document/sql/mall.sql:2784-2793`（MySQL 建表语句），7 列。InnoDB / utf8；表注释「会员登录记录」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `member_id` | `bigint(20)` | — | — | — |
| `create_time` | `datetime` | — | — | — |
| `ip` | `varchar(64)` | — | — | — |
| `city` | `varchar(64)` | — | — | — |
| `login_type` | `int(1)` | — | — | 登录类型：0->PC；1->android;2->ios;3->小程序 |
| `province` | `varchar(64)` | — | — | — |

## 来源

- [1] [oss] macrozheng/mall（Apache-2.0）commit `dcaa93b` 的 `document/sql/mall.sql`：各表的「来源」行给出 CREATE TABLE 语句的行号范围。
