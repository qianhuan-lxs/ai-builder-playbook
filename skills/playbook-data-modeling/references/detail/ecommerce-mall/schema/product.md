# mall 表结构：商品（pms）

> 表由 `document/sql/mall.sql` 里的 MySQL 建表语句定义（Navicat 从 MySQL 5.7.19 导出，建表与演示数据混在同一份 dump），本文件逐列照录 DDL 定义，由 `scripts/extract/ecommerce-mall.mjs` 从源码提取，不做概括。 [1]

> 基线：macrozheng/mall @ `dcaa93b`（Apache-2.0，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 18 张表。读法与取舍见 [product](../product.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **类型**：照录建表语句的写法，如 `varchar(64)`、`bigint(20)`、`decimal(10, 2)`；字符串列上重复出现的 `CHARACTER SET utf8 COLLATE utf8_general_ci` 与表级字符集一致，不逐列照录。
- **约束与默认值**：照录 `NOT NULL`、`DEFAULT`、`AUTO_INCREMENT` 与表尾的键子句；没有标「非空」的列即可空（DDL 里显式写的 `NULL DEFAULT NULL` 等价于可空无默认，不重复标注）。
- **索引**：名字照录建表语句；复合索引在表后「索引明细」展开。按 DDL，全库只有 4 个二级索引（`sms_coupon_history` 两个普通索引、`ums_member` 两个唯一索引），其余表只有主键；所有键都带 `USING BTREE`，不逐个重复。
- **说明**：列的 `COMMENT` 注释，照录原文。
- dump 里的演示数据 INSERT 与 `AUTO_INCREMENT = 当前值` 不照录。

## pms_product

来源：`document/sql/mall.sql:1085-1129`（MySQL 建表语句），42 列。InnoDB / utf8；表注释「商品信息」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `brand_id` | `bigint(20)` | — | — | — |
| `product_category_id` | `bigint(20)` | — | — | — |
| `feight_template_id` | `bigint(20)` | — | — | — |
| `product_attribute_category_id` | `bigint(20)` | — | — | — |
| `name` | `varchar(200)` | 非空 | — | — |
| `pic` | `varchar(255)` | — | — | — |
| `product_sn` | `varchar(64)` | 非空 | — | 货号 |
| `delete_status` | `int(1)` | — | — | 删除状态：0->未删除；1->已删除 |
| `publish_status` | `int(1)` | — | — | 上架状态：0->下架；1->上架 |
| `new_status` | `int(1)` | — | — | 新品状态:0->不是新品；1->新品 |
| `recommand_status` | `int(1)` | — | — | 推荐状态；0->不推荐；1->推荐 |
| `verify_status` | `int(1)` | — | — | 审核状态：0->未审核；1->审核通过 |
| `sort` | `int(11)` | — | — | 排序 |
| `sale` | `int(11)` | — | — | 销量 |
| `price` | `decimal(10, 2)` | — | — | — |
| `promotion_price` | `decimal(10, 2)` | — | — | 促销价格 |
| `gift_growth` | `int(11)` | 默认 `0` | — | 赠送的成长值 |
| `gift_point` | `int(11)` | 默认 `0` | — | 赠送的积分 |
| `use_point_limit` | `int(11)` | — | — | 限制使用的积分数 |
| `sub_title` | `varchar(255)` | — | — | 副标题 |
| `description` | `text` | — | — | 商品描述 |
| `original_price` | `decimal(10, 2)` | — | — | 市场价 |
| `stock` | `int(11)` | — | — | 库存 |
| `low_stock` | `int(11)` | — | — | 库存预警值 |
| `unit` | `varchar(16)` | — | — | 单位 |
| `weight` | `decimal(10, 2)` | — | — | 商品重量，默认为克 |
| `preview_status` | `int(1)` | — | — | 是否为预告商品：0->不是；1->是 |
| `service_ids` | `varchar(64)` | — | — | 以逗号分割的产品服务：1->无忧退货；2->快速退款；3->免费包邮 |
| `keywords` | `varchar(255)` | — | — | — |
| `note` | `varchar(255)` | — | — | — |
| `album_pics` | `varchar(255)` | — | — | 画册图片，连产品图片限制为5张，以逗号分割 |
| `detail_title` | `varchar(255)` | — | — | — |
| `detail_desc` | `text` | — | — | — |
| `detail_html` | `text` | — | — | 产品详情网页内容 |
| `detail_mobile_html` | `text` | — | — | 移动端网页详情 |
| `promotion_start_time` | `datetime` | — | — | 促销开始时间 |
| `promotion_end_time` | `datetime` | — | — | 促销结束时间 |
| `promotion_per_limit` | `int(11)` | — | — | 活动限购数量 |
| `promotion_type` | `int(1)` | — | — | 促销类型：0->没有促销使用原价;1->使用促销价；2->使用会员价；3->使用阶梯价格；4->使用满减价格；5->限时购 |
| `brand_name` | `varchar(255)` | — | — | 品牌名称 |
| `product_category_name` | `varchar(255)` | — | — | 商品分类名称 |

## pms_sku_stock

来源：`document/sql/mall.sql:1660-1673`（MySQL 建表语句），11 列。InnoDB / utf8；表注释「sku的库存」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `product_id` | `bigint(20)` | — | — | — |
| `sku_code` | `varchar(64)` | 非空 | — | sku编码 |
| `price` | `decimal(10, 2)` | — | — | — |
| `stock` | `int(11)` | 默认 `0` | — | 库存 |
| `low_stock` | `int(11)` | — | — | 预警库存 |
| `pic` | `varchar(255)` | — | — | 展示图片 |
| `sale` | `int(11)` | — | — | 销量 |
| `promotion_price` | `decimal(10, 2)` | — | — | 单品促销价格 |
| `lock_stock` | `int(11)` | 默认 `0` | — | 锁定库存 |
| `sp_data` | `varchar(500)` | — | — | 商品销售属性，json格式 |

## pms_brand

来源：`document/sql/mall.sql:887-900`（MySQL 建表语句），11 列。InnoDB / utf8；表注释「品牌表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `name` | `varchar(64)` | — | — | — |
| `first_letter` | `varchar(8)` | — | — | 首字母 |
| `sort` | `int(11)` | — | — | — |
| `factory_status` | `int(1)` | — | — | 是否为品牌制造商：0->不是；1->是 |
| `show_status` | `int(1)` | — | — | — |
| `product_count` | `int(11)` | — | — | 产品数量 |
| `product_comment_count` | `int(11)` | — | — | 产品评论数量 |
| `logo` | `varchar(255)` | — | — | 品牌logo |
| `big_pic` | `varchar(255)` | — | — | 专区大图 |
| `brand_story` | `text` | — | — | 品牌故事 |

## pms_product_category

来源：`document/sql/mall.sql:1428-1442`（MySQL 建表语句），12 列。InnoDB / utf8；表注释「产品分类」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `parent_id` | `bigint(20)` | — | — | 上机分类的编号：0表示一级分类 |
| `name` | `varchar(64)` | — | — | — |
| `level` | `int(1)` | — | — | 分类级别：0->1级；1->2级 |
| `product_count` | `int(11)` | — | — | — |
| `product_unit` | `varchar(64)` | — | — | — |
| `nav_status` | `int(1)` | — | — | 是否显示在导航栏：0->不显示；1->显示 |
| `show_status` | `int(1)` | — | — | 显示状态：0->不显示；1->显示 |
| `sort` | `int(11)` | — | — | — |
| `icon` | `varchar(255)` | — | — | 图标 |
| `keywords` | `varchar(255)` | — | — | — |
| `description` | `text` | — | — | 描述 |

## pms_product_attribute

来源：`document/sql/mall.sql:1177-1191`（MySQL 建表语句），12 列。InnoDB / utf8；表注释「商品属性参数表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `product_attribute_category_id` | `bigint(20)` | — | — | — |
| `name` | `varchar(64)` | — | — | — |
| `select_type` | `int(1)` | — | — | 属性选择类型：0->唯一；1->单选；2->多选 |
| `input_type` | `int(1)` | — | — | 属性录入方式：0->手工录入；1->从列表中选取 |
| `input_list` | `varchar(255)` | — | — | 可选值列表，以逗号隔开 |
| `sort` | `int(11)` | — | — | 排序字段：最高的可以单独上传图片 |
| `filter_type` | `int(1)` | — | — | 分类筛选样式：1->普通；1->颜色 |
| `search_type` | `int(1)` | — | — | 检索类型；0->不需要进行检索；1->关键字检索；2->范围检索 |
| `related_status` | `int(1)` | — | — | 相同属性产品是否关联；0->不关联；1->关联 |
| `hand_add_status` | `int(1)` | — | — | 是否支持手动新增；0->不支持；1->支持 |
| `type` | `int(1)` | — | — | 属性的类型；0->规格；1->参数 |

## pms_product_attribute_category

来源：`document/sql/mall.sql:1254-1260`（MySQL 建表语句），4 列。InnoDB / utf8；表注释「产品属性分类表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `name` | `varchar(64)` | — | — | — |
| `attribute_count` | `int(11)` | 默认 `0` | — | 属性数量 |
| `param_count` | `int(11)` | 默认 `0` | — | 参数数量 |

## pms_product_attribute_value

来源：`document/sql/mall.sql:1282-1288`（MySQL 建表语句），4 列。InnoDB / utf8；表注释「存储产品参数信息的表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `product_id` | `bigint(20)` | — | — | — |
| `product_attribute_id` | `bigint(20)` | — | — | — |
| `value` | `varchar(64)` | — | — | 手动添加规格或参数的值，参数单值，规格有多个时以逗号隔开 |

## pms_product_category_attribute_relation

来源：`document/sql/mall.sql:1492-1497`（MySQL 建表语句），3 列。InnoDB / utf8；表注释「产品的分类和属性的关系表，用于设置分类筛选条件（只支持一级分类）」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `product_category_id` | `bigint(20)` | — | — | — |
| `product_attribute_id` | `bigint(20)` | — | — | — |

## pms_member_price

来源：`document/sql/mall.sql:988-995`（MySQL 建表语句），5 列。InnoDB / utf8；表注释「商品会员价格表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `product_id` | `bigint(20)` | — | — | — |
| `member_level_id` | `bigint(20)` | — | — | — |
| `member_price` | `decimal(10, 2)` | — | — | 会员价格 |
| `member_level_name` | `varchar(100)` | — | — | — |

## pms_product_ladder

来源：`document/sql/mall.sql:1564-1571`（MySQL 建表语句），5 列。InnoDB / utf8；表注释「产品阶梯价格表(只针对同商品)」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `product_id` | `bigint(20)` | — | — | — |
| `count` | `int(11)` | — | — | 满足的商品数量 |
| `discount` | `decimal(10, 2)` | — | — | 折扣 |
| `price` | `decimal(10, 2)` | — | — | 折后价格 |

## pms_product_full_reduction

来源：`document/sql/mall.sql:1512-1518`（MySQL 建表语句），4 列。InnoDB / utf8；表注释「产品满减表(只针对同商品)」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(11)` | 主键；自增；非空 | — | — |
| `product_id` | `bigint(20)` | — | — | — |
| `full_price` | `decimal(10, 2)` | — | — | — |
| `reduce_price` | `decimal(10, 2)` | — | — | — |

## pms_feight_template

来源：`document/sql/mall.sql:968-978`（MySQL 建表语句），8 列。InnoDB / utf8；表注释「运费模版」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `name` | `varchar(64)` | — | — | — |
| `charge_type` | `int(1)` | — | — | 计费类型:0->按重量；1->按件数 |
| `first_weight` | `decimal(10, 2)` | — | — | 首重kg |
| `first_fee` | `decimal(10, 2)` | — | — | 首费（元） |
| `continue_weight` | `decimal(10, 2)` | — | — | — |
| `continme_fee` | `decimal(10, 2)` | — | — | — |
| `dest` | `varchar(255)` | — | — | 目的地（省、市） |

## pms_album

来源：`document/sql/mall.sql:854-862`（MySQL 建表语句），6 列。InnoDB / utf8；表注释「相册表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `name` | `varchar(64)` | — | — | — |
| `cover_pic` | `varchar(1000)` | — | — | — |
| `pic_count` | `int(11)` | — | — | — |
| `sort` | `int(11)` | — | — | — |
| `description` | `varchar(1000)` | — | — | — |

## pms_album_pic

来源：`document/sql/mall.sql:872-877`（MySQL 建表语句），3 列。InnoDB / utf8；表注释「画册图片表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `album_id` | `bigint(20)` | — | — | — |
| `pic` | `varchar(1000)` | — | — | — |

## pms_comment

来源：`document/sql/mall.sql:922-939`（MySQL 建表语句），15 列。InnoDB / utf8；表注释「商品评价表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `product_id` | `bigint(20)` | — | — | — |
| `member_nick_name` | `varchar(255)` | — | — | — |
| `product_name` | `varchar(255)` | — | — | — |
| `star` | `int(3)` | — | — | 评价星数：0->5 |
| `member_ip` | `varchar(64)` | — | — | 评价的ip |
| `create_time` | `datetime` | — | — | — |
| `show_status` | `int(1)` | — | — | — |
| `product_attribute` | `varchar(255)` | — | — | 购买时的商品属性 |
| `collect_couont` | `int(11)` | — | — | — |
| `read_count` | `int(11)` | — | — | — |
| `content` | `text` | — | — | — |
| `pics` | `varchar(1000)` | — | — | 上传图片地址，以逗号隔开 |
| `member_icon` | `varchar(255)` | — | — | 评论用户头像 |
| `replay_count` | `int(11)` | — | — | — |

## pms_comment_replay

来源：`document/sql/mall.sql:949-958`（MySQL 建表语句），7 列。InnoDB / utf8；表注释「产品评价回复表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `comment_id` | `bigint(20)` | — | — | — |
| `member_nick_name` | `varchar(255)` | — | — | — |
| `member_icon` | `varchar(255)` | — | — | — |
| `content` | `varchar(1000)` | — | — | — |
| `create_time` | `datetime` | — | — | — |
| `type` | `int(1)` | — | — | 评论人员类型；0->会员；1->管理员 |

## pms_product_operate_log

来源：`document/sql/mall.sql:1616-1630`（MySQL 建表语句），12 列。InnoDB / utf8。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `product_id` | `bigint(20)` | — | — | — |
| `price_old` | `decimal(10, 2)` | — | — | — |
| `price_new` | `decimal(10, 2)` | — | — | — |
| `sale_price_old` | `decimal(10, 2)` | — | — | — |
| `sale_price_new` | `decimal(10, 2)` | — | — | — |
| `gift_point_old` | `int(11)` | — | — | 赠送的积分 |
| `gift_point_new` | `int(11)` | — | — | — |
| `use_point_limit_old` | `int(11)` | — | — | — |
| `use_point_limit_new` | `int(11)` | — | — | — |
| `operate_man` | `varchar(64)` | — | — | 操作人 |
| `create_time` | `datetime` | — | — | — |

## pms_product_vertify_record

来源：`document/sql/mall.sql:1640-1648`（MySQL 建表语句），6 列。InnoDB / utf8；表注释「商品审核记录」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `product_id` | `bigint(20)` | — | — | — |
| `create_time` | `datetime` | — | — | — |
| `vertify_man` | `varchar(64)` | — | — | 审核人 |
| `status` | `int(1)` | — | — | — |
| `detail` | `varchar(255)` | — | — | 反馈详情 |

## 来源

- [1] [oss] macrozheng/mall（Apache-2.0）commit `dcaa93b` 的 `document/sql/mall.sql`：各表的「来源」行给出 CREATE TABLE 语句的行号范围。
