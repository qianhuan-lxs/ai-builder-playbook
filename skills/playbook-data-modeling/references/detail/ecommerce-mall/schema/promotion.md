# mall 表结构：营销（sms）

> 表由 `document/sql/mall.sql` 里的 MySQL 建表语句定义（Navicat 从 MySQL 5.7.19 导出，建表与演示数据混在同一份 dump），本文件逐列照录 DDL 定义，由 `scripts/extract/ecommerce-mall.mjs` 从源码提取，不做概括。 [1]

> 基线：macrozheng/mall @ `dcaa93b`（Apache-2.0，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 13 张表。读法与取舍见 [promotion](../promotion.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **类型**：照录建表语句的写法，如 `varchar(64)`、`bigint(20)`、`decimal(10, 2)`；字符串列上重复出现的 `CHARACTER SET utf8 COLLATE utf8_general_ci` 与表级字符集一致，不逐列照录。
- **约束与默认值**：照录 `NOT NULL`、`DEFAULT`、`AUTO_INCREMENT` 与表尾的键子句；没有标「非空」的列即可空（DDL 里显式写的 `NULL DEFAULT NULL` 等价于可空无默认，不重复标注）。
- **索引**：名字照录建表语句；复合索引在表后「索引明细」展开。按 DDL，全库只有 4 个二级索引（`sms_coupon_history` 两个普通索引、`ums_member` 两个唯一索引），其余表只有主键；所有键都带 `USING BTREE`，不逐个重复。
- **说明**：列的 `COMMENT` 注释，照录原文。
- dump 里的演示数据 INSERT 与 `AUTO_INCREMENT = 当前值` 不照录。

## sms_coupon

来源：`document/sql/mall.sql:1779-1799`（MySQL 建表语句），18 列。InnoDB / utf8；表注释「优惠券表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `type` | `int(1)` | — | — | 优惠券类型；0->全场赠券；1->会员赠券；2->购物赠券；3->注册赠券 |
| `name` | `varchar(100)` | — | — | — |
| `platform` | `int(1)` | — | — | 使用平台：0->全部；1->移动；2->PC |
| `count` | `int(11)` | — | — | 数量 |
| `amount` | `decimal(10, 2)` | — | — | 金额 |
| `per_limit` | `int(11)` | — | — | 每人限领张数 |
| `min_point` | `decimal(10, 2)` | — | — | 使用门槛；0表示无门槛 |
| `start_time` | `datetime` | — | — | — |
| `end_time` | `datetime` | — | — | — |
| `use_type` | `int(1)` | — | — | 使用类型：0->全场通用；1->指定分类；2->指定商品 |
| `note` | `varchar(200)` | — | — | 备注 |
| `publish_count` | `int(11)` | — | — | 发行数量 |
| `use_count` | `int(11)` | — | — | 已使用数量 |
| `receive_count` | `int(11)` | — | — | 领取数量 |
| `enable_time` | `datetime` | — | — | 可以领取的日期 |
| `code` | `varchar(64)` | — | — | 优惠码 |
| `member_level` | `int(1)` | — | — | 可领取的会员类型：0->无限时 |

## sms_coupon_history

来源：`document/sql/mall.sql:1814-1829`（MySQL 建表语句），11 列。InnoDB / utf8；表注释「优惠券使用、领取历史表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `coupon_id` | `bigint(20)` | — | `idx_coupon_id` | — |
| `member_id` | `bigint(20)` | — | `idx_member_id` | — |
| `coupon_code` | `varchar(64)` | — | — | — |
| `member_nickname` | `varchar(64)` | — | — | 领取人昵称 |
| `get_type` | `int(1)` | — | — | 获取类型：0->后台赠送；1->主动获取 |
| `create_time` | `datetime` | — | — | — |
| `use_status` | `int(1)` | — | — | 使用状态：0->未使用；1->已使用；2->已过期 |
| `use_time` | `datetime` | — | — | 使用时间 |
| `order_id` | `bigint(20)` | — | — | 订单编号 |
| `order_sn` | `varchar(100)` | — | — | 订单号码 |

## sms_coupon_product_relation

来源：`document/sql/mall.sql:1873-1880`（MySQL 建表语句），5 列。InnoDB / utf8；表注释「优惠券和产品的关系表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `coupon_id` | `bigint(20)` | — | — | — |
| `product_id` | `bigint(20)` | — | — | — |
| `product_name` | `varchar(500)` | — | — | 商品名称 |
| `product_sn` | `varchar(200)` | — | — | 商品编码 |

## sms_coupon_product_category_relation

来源：`document/sql/mall.sql:1855-1862`（MySQL 建表语句），5 列。InnoDB / utf8；表注释「优惠券和产品分类关系表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `coupon_id` | `bigint(20)` | — | — | — |
| `product_category_id` | `bigint(20)` | — | — | — |
| `product_category_name` | `varchar(200)` | — | — | 产品分类名称 |
| `parent_category_name` | `varchar(200)` | — | — | 父分类名称 |

## sms_flash_promotion

来源：`document/sql/mall.sql:1894-1902`（MySQL 建表语句），6 列。InnoDB / utf8；表注释「限时购表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `title` | `varchar(200)` | — | — | 秒杀时间段名称 |
| `start_date` | `date` | — | — | 开始日期 |
| `end_date` | `date` | — | — | 结束日期 |
| `status` | `int(1)` | — | — | 上下线状态 |
| `create_time` | `datetime` | — | — | 创建时间 |

## sms_flash_promotion_session

来源：`document/sql/mall.sql:1999-2007`（MySQL 建表语句），6 列。InnoDB / utf8；表注释「限时购场次表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | 编号 |
| `name` | `varchar(200)` | — | — | 场次名称 |
| `start_time` | `time` | — | — | 每日开始时间 |
| `end_time` | `time` | — | — | 每日结束时间 |
| `status` | `int(1)` | — | — | 启用状态：0->不启用；1->启用 |
| `create_time` | `datetime` | — | — | 创建时间 |

## sms_flash_promotion_product_relation

来源：`document/sql/mall.sql:1932-1942`（MySQL 建表语句），8 列。InnoDB / utf8；表注释「商品限时购与商品关系表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | 编号 |
| `flash_promotion_id` | `bigint(20)` | — | — | — |
| `flash_promotion_session_id` | `bigint(20)` | — | — | 编号 |
| `product_id` | `bigint(20)` | — | — | — |
| `flash_promotion_price` | `decimal(10, 2)` | — | — | 限时购价格 |
| `flash_promotion_count` | `int(11)` | — | — | 限时购数量 |
| `flash_promotion_limit` | `int(11)` | — | — | 每人限购数量 |
| `sort` | `int(11)` | — | — | 排序 |

## sms_flash_promotion_log

来源：`document/sql/mall.sql:1913-1922`（MySQL 建表语句），7 列。InnoDB / utf8；表注释「限时购通知记录」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `int(11)` | 主键；自增；非空 | — | — |
| `member_id` | `int(11)` | — | — | — |
| `product_id` | `bigint(20)` | — | — | — |
| `member_phone` | `varchar(64)` | — | — | — |
| `product_name` | `varchar(100)` | — | — | — |
| `subscribe_time` | `datetime` | — | — | 会员订阅时间 |
| `send_time` | `datetime` | — | — | — |

## sms_home_advertise

来源：`document/sql/mall.sql:2024-2038`（MySQL 建表语句），12 列。InnoDB / utf8；表注释「首页轮播广告表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `name` | `varchar(100)` | — | — | — |
| `type` | `int(1)` | — | — | 轮播位置：0->PC首页轮播；1->app首页轮播 |
| `pic` | `varchar(500)` | — | — | — |
| `start_time` | `datetime` | — | — | — |
| `end_time` | `datetime` | — | — | — |
| `status` | `int(1)` | — | — | 上下线状态：0->下线；1->上线 |
| `click_count` | `int(11)` | — | — | 点击数 |
| `order_count` | `int(11)` | — | — | 下单数 |
| `url` | `varchar(500)` | — | — | 链接地址 |
| `note` | `varchar(500)` | — | — | 备注 |
| `sort` | `int(11)` | 默认 `0` | — | 排序 |

## sms_home_brand

来源：`document/sql/mall.sql:2059-2066`（MySQL 建表语句），5 列。InnoDB / utf8；表注释「首页推荐品牌表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `brand_id` | `bigint(20)` | — | — | — |
| `brand_name` | `varchar(64)` | — | — | — |
| `recommend_status` | `int(1)` | — | — | — |
| `sort` | `int(11)` | — | — | — |

## sms_home_new_product

来源：`document/sql/mall.sql:2085-2092`（MySQL 建表语句），5 列。InnoDB / utf8；表注释「新鲜好物表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `product_id` | `bigint(20)` | — | — | — |
| `product_name` | `varchar(500)` | — | — | — |
| `recommend_status` | `int(1)` | — | — | — |
| `sort` | `int(1)` | — | — | — |

## sms_home_recommend_product

来源：`document/sql/mall.sql:2111-2118`（MySQL 建表语句），5 列。InnoDB / utf8；表注释「人气推荐商品表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `product_id` | `bigint(20)` | — | — | — |
| `product_name` | `varchar(500)` | — | — | — |
| `recommend_status` | `int(1)` | — | — | — |
| `sort` | `int(1)` | — | — | — |

## sms_home_recommend_subject

来源：`document/sql/mall.sql:2133-2140`（MySQL 建表语句），5 列。InnoDB / utf8；表注释「首页推荐专题表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `subject_id` | `bigint(20)` | — | — | — |
| `subject_name` | `varchar(64)` | — | — | — |
| `recommend_status` | `int(1)` | — | — | — |
| `sort` | `int(11)` | — | — | — |

## 来源

- [1] [oss] macrozheng/mall（Apache-2.0）commit `dcaa93b` 的 `document/sql/mall.sql`：各表的「来源」行给出 CREATE TABLE 语句的行号范围。
