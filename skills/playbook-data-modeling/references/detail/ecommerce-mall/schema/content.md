# mall 表结构：内容（cms）

> 表由 `document/sql/mall.sql` 里的 MySQL 建表语句定义（Navicat 从 MySQL 5.7.19 导出，建表与演示数据混在同一份 dump），本文件逐列照录 DDL 定义，由 `scripts/extract/ecommerce-mall.mjs` 从源码提取，不做概括。 [1]

> 基线：macrozheng/mall @ `dcaa93b`（Apache-2.0，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 12 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **类型**：照录建表语句的写法，如 `varchar(64)`、`bigint(20)`、`decimal(10, 2)`；字符串列上重复出现的 `CHARACTER SET utf8 COLLATE utf8_general_ci` 与表级字符集一致，不逐列照录。
- **约束与默认值**：照录 `NOT NULL`、`DEFAULT`、`AUTO_INCREMENT` 与表尾的键子句；没有标「非空」的列即可空（DDL 里显式写的 `NULL DEFAULT NULL` 等价于可空无默认，不重复标注）。
- **索引**：名字照录建表语句；复合索引在表后「索引明细」展开。按 DDL，全库只有 4 个二级索引（`sms_coupon_history` 两个普通索引、`ums_member` 两个唯一索引），其余表只有主键；所有键都带 `USING BTREE`，不逐个重复。
- **说明**：列的 `COMMENT` 注释，照录原文。
- dump 里的演示数据 INSERT 与 `AUTO_INCREMENT = 当前值` 不照录。

## cms_help

来源：`document/sql/mall.sql:24-34`（MySQL 建表语句），8 列。InnoDB / utf8；表注释「帮助表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `category_id` | `bigint(20)` | — | — | — |
| `icon` | `varchar(500)` | — | — | — |
| `title` | `varchar(100)` | — | — | — |
| `show_status` | `int(1)` | — | — | — |
| `create_time` | `datetime` | — | — | — |
| `read_count` | `int(1)` | — | — | — |
| `content` | `text` | — | — | — |

## cms_help_category

来源：`document/sql/mall.sql:44-52`（MySQL 建表语句），6 列。InnoDB / utf8；表注释「帮助分类表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `name` | `varchar(100)` | — | — | — |
| `icon` | `varchar(500)` | — | — | 分类图标 |
| `help_count` | `int(11)` | — | — | 专题数量 |
| `show_status` | `int(2)` | — | — | — |
| `sort` | `int(11)` | — | — | — |

## cms_member_report

来源：`document/sql/mall.sql:62-71`（MySQL 建表语句），8 列。InnoDB / utf8；表注释「用户举报表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | — | — | — |
| `report_type` | `int(1)` | — | — | 举报类型：0->商品评价；1->话题内容；2->用户评论 |
| `report_member_name` | `varchar(100)` | — | — | 举报人 |
| `create_time` | `datetime` | — | — | — |
| `report_object` | `varchar(100)` | — | — | — |
| `report_status` | `int(1)` | — | — | 举报状态：0->未处理；1->已处理 |
| `handle_status` | `int(1)` | — | — | 处理结果：0->无效；1->有效；2->恶意 |
| `note` | `varchar(200)` | — | — | — |

## cms_subject

来源：`document/sql/mall.sql:126-144`（MySQL 建表语句），16 列。InnoDB / utf8；表注释「专题表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `category_id` | `bigint(20)` | — | — | — |
| `title` | `varchar(100)` | — | — | — |
| `pic` | `varchar(500)` | — | — | 专题主图 |
| `product_count` | `int(11)` | — | — | 关联产品数量 |
| `recommend_status` | `int(1)` | — | — | — |
| `create_time` | `datetime` | — | — | — |
| `collect_count` | `int(11)` | — | — | — |
| `read_count` | `int(11)` | — | — | — |
| `comment_count` | `int(11)` | — | — | — |
| `album_pics` | `varchar(1000)` | — | — | 画册图片用逗号分割 |
| `description` | `varchar(1000)` | — | — | — |
| `show_status` | `int(1)` | — | — | 显示状态：0->不显示；1->显示 |
| `content` | `text` | — | — | — |
| `forward_count` | `int(11)` | — | — | 转发数 |
| `category_name` | `varchar(200)` | — | — | 专题分类名称 |

## cms_subject_category

来源：`document/sql/mall.sql:160-168`（MySQL 建表语句），6 列。InnoDB / utf8；表注释「专题分类表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `name` | `varchar(100)` | — | — | — |
| `icon` | `varchar(500)` | — | — | 分类图标 |
| `subject_count` | `int(11)` | — | — | 专题数量 |
| `show_status` | `int(2)` | — | — | — |
| `sort` | `int(11)` | — | — | — |

## cms_subject_product_relation

来源：`document/sql/mall.sql:199-204`（MySQL 建表语句），3 列。InnoDB / utf8；表注释「专题商品关系表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `subject_id` | `bigint(20)` | — | — | — |
| `product_id` | `bigint(20)` | — | — | — |

## cms_subject_comment

来源：`document/sql/mall.sql:180-189`（MySQL 建表语句），7 列。InnoDB / utf8；表注释「专题评论表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `subject_id` | `bigint(20)` | — | — | — |
| `member_nick_name` | `varchar(255)` | — | — | — |
| `member_icon` | `varchar(255)` | — | — | — |
| `content` | `varchar(1000)` | — | — | — |
| `create_time` | `datetime` | — | — | — |
| `show_status` | `int(1)` | — | — | — |

## cms_topic_comment

来源：`document/sql/mall.sql:269-278`（MySQL 建表语句），7 列。InnoDB / utf8；表注释「专题评论表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `member_nick_name` | `varchar(255)` | — | — | — |
| `topic_id` | `bigint(20)` | — | — | — |
| `member_icon` | `varchar(255)` | — | — | — |
| `content` | `varchar(1000)` | — | — | — |
| `create_time` | `datetime` | — | — | — |
| `show_status` | `int(1)` | — | — | — |

## cms_topic

来源：`document/sql/mall.sql:227-241`（MySQL 建表语句），12 列。InnoDB / utf8；表注释「话题表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `category_id` | `bigint(20)` | — | — | — |
| `name` | `varchar(255)` | — | — | — |
| `create_time` | `datetime` | — | — | — |
| `start_time` | `datetime` | — | — | — |
| `end_time` | `datetime` | — | — | — |
| `attend_count` | `int(11)` | — | — | 参与人数 |
| `attention_count` | `int(11)` | — | — | 关注人数 |
| `read_count` | `int(11)` | — | — | — |
| `award_name` | `varchar(100)` | — | — | 奖品名称 |
| `attend_type` | `varchar(100)` | — | — | 参与方式 |
| `content` | `text` | — | — | 话题内容 |

## cms_topic_category

来源：`document/sql/mall.sql:251-259`（MySQL 建表语句），6 列。InnoDB / utf8；表注释「话题分类表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `name` | `varchar(100)` | — | — | — |
| `icon` | `varchar(500)` | — | — | 分类图标 |
| `subject_count` | `int(11)` | — | — | 专题数量 |
| `show_status` | `int(2)` | — | — | — |
| `sort` | `int(11)` | — | — | — |

## cms_prefrence_area

来源：`document/sql/mall.sql:81-89`（MySQL 建表语句），6 列。InnoDB / utf8；表注释「优选专区」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `name` | `varchar(255)` | — | — | — |
| `sub_title` | `varchar(255)` | — | — | — |
| `pic` | `varbinary(500)` | — | — | 展示图片 |
| `sort` | `int(11)` | — | — | — |
| `show_status` | `int(1)` | — | — | — |

## cms_prefrence_area_product_relation

来源：`document/sql/mall.sql:103-108`（MySQL 建表语句），3 列。InnoDB / utf8；表注释「优选专区和产品关系表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `prefrence_area_id` | `bigint(20)` | — | — | — |
| `product_id` | `bigint(20)` | — | — | — |

## 来源

- [1] [oss] macrozheng/mall（Apache-2.0）commit `dcaa93b` 的 `document/sql/mall.sql`：各表的「来源」行给出 CREATE TABLE 语句的行号范围。
