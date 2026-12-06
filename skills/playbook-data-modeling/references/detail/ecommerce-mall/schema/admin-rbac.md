# mall 表结构：后台权限（ums 后台）

> 表由 `document/sql/mall.sql` 里的 MySQL 建表语句定义（Navicat 从 MySQL 5.7.19 导出，建表与演示数据混在同一份 dump），本文件逐列照录 DDL 定义，由 `scripts/extract/ecommerce-mall.mjs` 从源码提取，不做概括。 [1]

> 基线：macrozheng/mall @ `dcaa93b`（Apache-2.0，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 12 张表。读法与取舍见 [member-rbac](../member-rbac.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **类型**：照录建表语句的写法，如 `varchar(64)`、`bigint(20)`、`decimal(10, 2)`；字符串列上重复出现的 `CHARACTER SET utf8 COLLATE utf8_general_ci` 与表级字符集一致，不逐列照录。
- **约束与默认值**：照录 `NOT NULL`、`DEFAULT`、`AUTO_INCREMENT` 与表尾的键子句；没有标「非空」的列即可空（DDL 里显式写的 `NULL DEFAULT NULL` 等价于可空无默认，不重复标注）。
- **索引**：名字照录建表语句；复合索引在表后「索引明细」展开。按 DDL，全库只有 4 个二级索引（`sms_coupon_history` 两个普通索引、`ums_member` 两个唯一索引），其余表只有主键；所有键都带 `USING BTREE`，不逐个重复。
- **说明**：列的 `COMMENT` 注释，照录原文。
- dump 里的演示数据 INSERT 与 `AUTO_INCREMENT = 当前值` 不照录。

## ums_admin

来源：`document/sql/mall.sql:2156-2168`（MySQL 建表语句），10 列。InnoDB / utf8；表注释「后台用户表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `username` | `varchar(64)` | — | — | — |
| `password` | `varchar(64)` | — | — | — |
| `icon` | `varchar(500)` | — | — | 头像 |
| `email` | `varchar(100)` | — | — | 邮箱 |
| `nick_name` | `varchar(200)` | — | — | 昵称 |
| `note` | `varchar(500)` | — | — | 备注信息 |
| `create_time` | `datetime` | — | — | 创建时间 |
| `login_time` | `datetime` | — | — | 最后登录时间 |
| `status` | `int(1)` | 默认 `1` | — | 帐号启用状态：0->禁用；1->启用 |

## ums_role

来源：`document/sql/mall.sql:3096-3105`（MySQL 建表语句），7 列。InnoDB / utf8；表注释「后台用户角色表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `name` | `varchar(100)` | — | — | 名称 |
| `description` | `varchar(500)` | — | — | 描述 |
| `admin_count` | `int(11)` | — | — | 后台用户数量 |
| `create_time` | `datetime` | — | — | 创建时间 |
| `status` | `int(1)` | 默认 `1` | — | 启用状态：0->禁用；1->启用 |
| `sort` | `int(11)` | 默认 `0` | — | — |

## ums_menu

来源：`document/sql/mall.sql:2940-2951`（MySQL 建表语句），9 列。InnoDB / utf8；表注释「后台菜单表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `parent_id` | `bigint(20)` | — | — | 父级ID |
| `create_time` | `datetime` | — | — | 创建时间 |
| `title` | `varchar(100)` | — | — | 菜单名称 |
| `level` | `int(4)` | — | — | 菜单级数 |
| `sort` | `int(4)` | — | — | 菜单排序 |
| `name` | `varchar(100)` | — | — | 前端名称 |
| `icon` | `varchar(200)` | — | — | 前端图标 |
| `hidden` | `int(1)` | — | — | 前端隐藏 |

## ums_resource

来源：`document/sql/mall.sql:3025-3033`（MySQL 建表语句），6 列。InnoDB / utf8；表注释「后台资源表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `create_time` | `datetime` | — | — | 创建时间 |
| `name` | `varchar(200)` | — | — | 资源名称 |
| `url` | `varchar(200)` | — | — | 资源URL |
| `description` | `varchar(500)` | — | — | 描述 |
| `category_id` | `bigint(20)` | — | — | 资源分类ID |

## ums_resource_category

来源：`document/sql/mall.sql:3074-3080`（MySQL 建表语句），4 列。InnoDB / utf8；表注释「资源分类表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `create_time` | `datetime` | — | — | 创建时间 |
| `name` | `varchar(200)` | — | — | 分类名称 |
| `sort` | `int(4)` | — | — | 排序 |

## ums_permission

来源：`document/sql/mall.sql:2985-2997`（MySQL 建表语句），10 列。InnoDB / utf8；表注释「后台用户权限表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `pid` | `bigint(20)` | — | — | 父级权限id |
| `name` | `varchar(100)` | — | — | 名称 |
| `value` | `varchar(200)` | — | — | 权限值 |
| `icon` | `varchar(500)` | — | — | 图标 |
| `type` | `int(1)` | — | — | 权限类型：0->目录；1->菜单；2->按钮（接口绑定权限） |
| `uri` | `varchar(200)` | — | — | 前端资源路径 |
| `status` | `int(1)` | — | — | 启用状态；0->禁用；1->启用 |
| `create_time` | `datetime` | — | — | 创建时间 |
| `sort` | `int(11)` | — | — | 排序 |

## ums_admin_role_relation

来源：`document/sql/mall.sql:2632-2637`（MySQL 建表语句），3 列。InnoDB / utf8；表注释「后台用户和角色关系表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `admin_id` | `bigint(20)` | — | — | — |
| `role_id` | `bigint(20)` | — | — | — |

## ums_role_menu_relation

来源：`document/sql/mall.sql:3118-3123`（MySQL 建表语句），3 列。InnoDB / utf8；表注释「后台角色菜单关系表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `role_id` | `bigint(20)` | — | — | 角色ID |
| `menu_id` | `bigint(20)` | — | — | 菜单ID |

## ums_role_resource_relation

来源：`document/sql/mall.sql:3200-3205`（MySQL 建表语句），3 列。InnoDB / utf8；表注释「后台角色资源关系表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `role_id` | `bigint(20)` | — | — | 角色ID |
| `resource_id` | `bigint(20)` | — | — | 资源ID |

## ums_role_permission_relation

来源：`document/sql/mall.sql:3168-3173`（MySQL 建表语句），3 列。InnoDB / utf8；表注释「后台用户角色和权限关系表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `role_id` | `bigint(20)` | — | — | — |
| `permission_id` | `bigint(20)` | — | — | — |

## ums_admin_permission_relation

来源：`document/sql/mall.sql:2616-2622`（MySQL 建表语句），4 列。InnoDB / utf8；表注释「后台用户和权限关系表(除角色中定义的权限以外的加减权限)」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `admin_id` | `bigint(20)` | — | — | — |
| `permission_id` | `bigint(20)` | — | — | — |
| `type` | `int(1)` | — | — | — |

## ums_admin_login_log

来源：`document/sql/mall.sql:2186-2194`（MySQL 建表语句），6 列。InnoDB / utf8；表注释「后台用户登录日志表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `bigint(20)` | 主键；自增；非空 | — | — |
| `admin_id` | `bigint(20)` | — | — | — |
| `create_time` | `datetime` | — | — | — |
| `ip` | `varchar(64)` | — | — | — |
| `address` | `varchar(100)` | — | — | — |
| `user_agent` | `varchar(100)` | — | — | 浏览器登录类型 |

## 来源

- [1] [oss] macrozheng/mall（Apache-2.0）commit `dcaa93b` 的 `document/sql/mall.sql`：各表的「来源」行给出 CREATE TABLE 语句的行号范围。
