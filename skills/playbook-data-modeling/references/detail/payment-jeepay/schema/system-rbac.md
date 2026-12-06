# Jeepay 表结构：系统与权限

> 表由 `docs/sql/init.sql` 里的 MySQL 建表语句定义（`docs/sql/patch.sql` 的历史增量已全部合入其中），本文件逐列照录 DDL 里的列名、类型、约束、索引与注释等事实（Jeepay 为 LGPL-3.0，不整段复制建表语句），由 `scripts/extract/payment-jeepay.mjs` 从源码提取，不做概括。 [1]

> 基线：jeequan/jeepay @ `e1ac908`（LGPL-3.0，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 8 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **类型**：照录建表语句的写法（大小写混用照录原文），如 `VARCHAR(30)`、`TINYINT(6)`、`DECIMAL(20,6)`、`TIMESTAMP(3)`、`JSON`。
- **约束与默认值**：照录 `NOT NULL`、`DEFAULT`、`AUTO_INCREMENT`、`ON UPDATE CURRENT_TIMESTAMP(3)` 与表尾的键子句；没有标「非空」的列即可空（DDL 里的 `DEFAULT NULL` 等价于可空无默认，不重复标注）。
- **索引**：名字照录建表语句（Jeepay 的唯一键多用 `Uni_` 前缀命名）；复合唯一键在表后「索引明细」展开。按 DDL，全库没有外键约束，普通二级索引只有 `t_pay_order`、`t_transfer_order` 各一个未命名的 `created_at`。
- **说明**：列的 `COMMENT` 注释，照录原文。
- 种子数据 INSERT 不照录；建表语句里的 `AUTO_INCREMENT = 起点值`（如 100001、800001）写进表头说明。

## t_sys_entitlement

来源：`docs/sql/init.sql:7-22`（MySQL 建表语句），13 列。InnoDB / utf8mb4；表注释「系统权限表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `ent_id` | `VARCHAR(64)` | 主键；非空 | — | 权限ID[ENT_功能模块_子模块_操作], eg: ENT_ROLE_LIST_ADD |
| `ent_name` | `VARCHAR(32)` | 非空 | — | 权限名称 |
| `menu_icon` | `VARCHAR(32)` | — | — | 菜单图标 |
| `menu_uri` | `VARCHAR(128)` | — | — | 菜单uri/路由地址 |
| `component_name` | `VARCHAR(32)` | — | — | 组件Name（前后端分离使用） |
| `ent_type` | `CHAR(2)` | 非空 | — | 权限类型 ML-左侧显示菜单, MO-其他菜单, PB-页面/按钮 |
| `quick_jump` | `TINYINT(6)` | 非空；默认 `0` | — | 快速开始菜单 0-否, 1-是 |
| `state` | `TINYINT(6)` | 非空；默认 `1` | — | 状态 0-停用, 1-启用 |
| `pid` | `VARCHAR(32)` | 非空 | — | 父ID |
| `ent_sort` | `INT(11)` | 非空；默认 `0` | — | 排序字段, 规则：正序 |
| `sys_type` | `VARCHAR(8)` | 主键；非空 | — | 所属系统： MGR-运营平台, MCH-商户中心 |
| `created_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)` | — | 创建时间 |
| `updated_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)`；ON UPDATE `CURRENT_TIMESTAMP(3)` | — | 更新时间 |

## t_sys_role

来源：`docs/sql/init.sql:26-33`（MySQL 建表语句），5 列。InnoDB / utf8mb4；表注释「系统角色表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `role_id` | `VARCHAR(32)` | 主键；非空 | — | 角色ID, ROLE_开头 |
| `role_name` | `VARCHAR(32)` | 非空 | — | 角色名称 |
| `sys_type` | `VARCHAR(8)` | 非空 | — | 所属系统： MGR-运营平台, MCH-商户中心 |
| `belong_info_id` | `VARCHAR(64)` | 非空；默认 `'0'` | — | 所属商户ID / 0(平台) |
| `updated_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)`；ON UPDATE `CURRENT_TIMESTAMP(3)` | — | 更新时间 |

## t_sys_role_ent_rela

来源：`docs/sql/init.sql:37-41`（MySQL 建表语句），2 列。InnoDB / utf8mb4；表注释「系统角色权限关联表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `role_id` | `VARCHAR(32)` | 主键；非空 | — | 角色ID |
| `ent_id` | `VARCHAR(64)` | 主键；非空 | — | 权限ID |

## t_sys_user

来源：`docs/sql/init.sql:45-63`（MySQL 建表语句），13 列。InnoDB / utf8mb4；表注释「系统用户表」；建表自增起点 100001。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `sys_user_id` | `BIGINT(20)` | 主键；自增；非空 | — | 系统用户ID |
| `login_username` | `VARCHAR(32)` | 非空 | （唯一，复合，未命名） | 登录用户名 |
| `realname` | `VARCHAR(32)` | 非空 | — | 真实姓名 |
| `telphone` | `VARCHAR(32)` | 非空 | （唯一，复合，未命名） | 手机号 |
| `sex` | `TINYINT(6)` | 非空；默认 `0` | — | 性别 0-未知, 1-男, 2-女 |
| `avatar_url` | `VARCHAR(128)` | — | — | 头像地址 |
| `user_no` | `VARCHAR(32)` | — | （唯一，复合，未命名） | 员工编号 |
| `is_admin` | `TINYINT(6)` | 非空；默认 `0` | — | 是否超管（超管拥有全部权限） 0-否 1-是 |
| `state` | `TINYINT(6)` | 非空；默认 `0` | — | 状态 0-停用 1-启用 |
| `sys_type` | `VARCHAR(8)` | 非空 | （唯一，复合，未命名） | 所属系统： MGR-运营平台, MCH-商户中心 |
| `belong_info_id` | `VARCHAR(64)` | 非空；默认 `'0'` | — | 所属商户ID / 0(平台) |
| `created_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)` | — | 创建时间 |
| `updated_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)`；ON UPDATE `CURRENT_TIMESTAMP(3)` | — | 更新时间 |

索引明细：

- 未命名键（唯一，复合，未命名）：列 `sys_type`、`login_username`。
- 未命名键（唯一，复合，未命名）：列 `sys_type`、`telphone`。
- 未命名键（唯一，复合，未命名）：列 `sys_type`、`user_no`。

## t_sys_user_auth

来源：`docs/sql/init.sql:67-76`（MySQL 建表语句），7 列。InnoDB / utf8mb4；表注释「系统用户认证表」；建表自增起点 1001。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `auth_id` | `BIGINT(20)` | 主键；自增；非空 | — | ID |
| `user_id` | `BIGINT(20)` | 非空 | — | user_id |
| `identity_type` | `TINYINT(6)` | 非空；默认 `'0'` | — | 登录类型  1-登录账号 2-手机号 3-邮箱  10-微信  11-QQ 12-支付宝 13-微博 |
| `identifier` | `VARCHAR(128)` | 非空 | — | 认证标识 ( 用户名 \| open_id ) |
| `credential` | `VARCHAR(128)` | 非空 | — | 密码凭证 |
| `salt` | `VARCHAR(128)` | 非空 | — | salt |
| `sys_type` | `VARCHAR(8)` | 非空 | — | 所属系统： MGR-运营平台, MCH-商户中心 |

## t_sys_user_role_rela

来源：`docs/sql/init.sql:80-84`（MySQL 建表语句），2 列。InnoDB / utf8mb4；表注释「操作员<->角色 关联表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `user_id` | `BIGINT(20)` | 主键；非空 | — | 用户ID |
| `role_id` | `VARCHAR(32)` | 主键；非空 | — | 角色ID |

## t_sys_config

来源：`docs/sql/init.sql:89-100`（MySQL 建表语句），9 列。InnoDB / utf8mb4；表注释「系统配置表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `config_key` | `VARCHAR(50)` | 主键；非空 | — | 配置KEY |
| `config_name` | `VARCHAR(50)` | 非空 | — | 配置名称 |
| `config_desc` | `VARCHAR(200)` | 非空 | — | 描述信息 |
| `group_key` | `VARCHAR(50)` | 非空 | — | 分组key |
| `group_name` | `VARCHAR(50)` | 非空 | — | 分组名称 |
| `config_val` | `TEXT` | 非空 | — | 配置内容项 |
| `type` | `VARCHAR(20)` | 非空；默认 `'text'` | — | 类型: text-输入框, textarea-多行文本, uploadImg-上传图片, switch-开关 |
| `sort_num` | `BIGINT(20)` | 非空；默认 `0` | — | 显示顺序 |
| `updated_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)`；ON UPDATE `CURRENT_TIMESTAMP(3)` | — | 更新时间 |

## t_sys_log

来源：`docs/sql/init.sql:104-117`（MySQL 建表语句），11 列。INNODB / utf8mb4；表注释「系统操作日志表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `sys_log_id` | `int(11)` | 主键；自增；非空 | — | id |
| `user_id` | `bigint(20)` | — | — | 系统用户ID |
| `user_name` | `varchar(32)` | — | — | 用户姓名 |
| `user_ip` | `varchar(128)` | 非空；默认 `''` | — | 用户IP |
| `sys_type` | `varchar(8)` | 非空 | — | 所属系统： MGR-运营平台, MCH-商户中心 |
| `method_name` | `varchar(128)` | 非空；默认 `''` | — | 方法名 |
| `method_remark` | `varchar(128)` | 非空；默认 `''` | — | 方法描述 |
| `req_url` | `varchar(256)` | 非空；默认 `''` | — | 请求地址 |
| `opt_req_param` | `TEXT` | — | — | 操作请求参数 |
| `opt_res_info` | `TEXT` | — | — | 操作响应结果 |
| `created_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)` | — | 创建时间 |

## 来源

- [1] [oss] jeequan/jeepay（LGPL-3.0）commit `e1ac908` 的 `docs/sql/init.sql`：各表的「来源」行给出 CREATE TABLE 语句的行号范围。`docs/sql/patch.sql` 的 ALTER/CREATE 已逐一核对合入 init.sql（notify_count_limit、config_page_type、channel_res_data、ext_param 放宽到 varchar(2048) 与 4 张分账/转账表），本文件按 init.sql 照录。
