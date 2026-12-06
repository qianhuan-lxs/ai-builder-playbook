# Jeepay 表结构：商户与服务商

> 表由 `docs/sql/init.sql` 里的 MySQL 建表语句定义（`docs/sql/patch.sql` 的历史增量已全部合入其中），本文件逐列照录 DDL 里的列名、类型、约束、索引与注释等事实（Jeepay 为 LGPL-3.0，不整段复制建表语句），由 `scripts/extract/payment-jeepay.mjs` 从源码提取，不做概括。 [1]

> 基线：jeequan/jeepay @ `e1ac908`（LGPL-3.0，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 3 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **类型**：照录建表语句的写法（大小写混用照录原文），如 `VARCHAR(30)`、`TINYINT(6)`、`DECIMAL(20,6)`、`TIMESTAMP(3)`、`JSON`。
- **约束与默认值**：照录 `NOT NULL`、`DEFAULT`、`AUTO_INCREMENT`、`ON UPDATE CURRENT_TIMESTAMP(3)` 与表尾的键子句；没有标「非空」的列即可空（DDL 里的 `DEFAULT NULL` 等价于可空无默认，不重复标注）。
- **索引**：名字照录建表语句（Jeepay 的唯一键多用 `Uni_` 前缀命名）；复合唯一键在表后「索引明细」展开。按 DDL，全库没有外键约束，普通二级索引只有 `t_pay_order`、`t_transfer_order` 各一个未命名的 `created_at`。
- **说明**：列的 `COMMENT` 注释，照录原文。
- 种子数据 INSERT 不照录；建表语句里的 `AUTO_INCREMENT = 起点值`（如 100001、800001）写进表头说明。

## t_mch_info

来源：`docs/sql/init.sql:121-138`（MySQL 建表语句），15 列。InnoDB / utf8mb4；表注释「商户信息表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `mch_no` | `VARCHAR(64)` | 主键；非空 | — | 商户号 |
| `mch_name` | `VARCHAR(64)` | 非空 | — | 商户名称 |
| `mch_short_name` | `VARCHAR(32)` | 非空 | — | 商户简称 |
| `type` | `TINYINT(6)` | 非空；默认 `1` | — | 类型: 1-普通商户, 2-特约商户(服务商模式) |
| `isv_no` | `VARCHAR(64)` | — | — | 服务商号 |
| `contact_name` | `VARCHAR(32)` | — | — | 联系人姓名 |
| `contact_tel` | `VARCHAR(32)` | — | — | 联系人手机号 |
| `contact_email` | `VARCHAR(32)` | — | — | 联系人邮箱 |
| `state` | `TINYINT(6)` | 非空；默认 `1` | — | 商户状态: 0-停用, 1-正常 |
| `remark` | `VARCHAR(128)` | — | — | 商户备注 |
| `init_user_id` | `BIGINT(20)` | — | — | 初始用户ID（创建商户时，允许商户登录的用户） |
| `created_uid` | `BIGINT(20)` | — | — | 创建者用户ID |
| `created_by` | `VARCHAR(64)` | — | — | 创建者姓名 |
| `created_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)` | — | 创建时间 |
| `updated_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)`；ON UPDATE `CURRENT_TIMESTAMP(3)` | — | 更新时间 |

## t_mch_app

来源：`docs/sql/init.sql:142-154`（MySQL 建表语句），10 列。InnoDB / utf8mb4；表注释「商户应用表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `app_id` | `varchar(64)` | 主键；非空 | — | 应用ID |
| `app_name` | `varchar(64)` | 非空；默认 `''` | — | 应用名称 |
| `mch_no` | `VARCHAR(64)` | 非空 | — | 商户号 |
| `state` | `TINYINT(6)` | 非空；默认 `1` | — | 应用状态: 0-停用, 1-正常 |
| `app_secret` | `VARCHAR(128)` | 非空 | — | 应用私钥 |
| `remark` | `varchar(128)` | — | — | 备注 |
| `created_uid` | `BIGINT(20)` | — | — | 创建者用户ID |
| `created_by` | `VARCHAR(64)` | — | — | 创建者姓名 |
| `created_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)` | — | 创建时间 |
| `updated_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)`；ON UPDATE `CURRENT_TIMESTAMP(3)` | — | 更新时间 |

## t_isv_info

来源：`docs/sql/init.sql:158-172`（MySQL 建表语句），12 列。InnoDB / utf8mb4；表注释「服务商信息表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `isv_no` | `VARCHAR(64)` | 主键；非空 | — | 服务商号 |
| `isv_name` | `VARCHAR(64)` | 非空 | — | 服务商名称 |
| `isv_short_name` | `VARCHAR(32)` | 非空 | — | 服务商简称 |
| `contact_name` | `VARCHAR(32)` | — | — | 联系人姓名 |
| `contact_tel` | `VARCHAR(32)` | — | — | 联系人手机号 |
| `contact_email` | `VARCHAR(32)` | — | — | 联系人邮箱 |
| `state` | `TINYINT(6)` | 非空；默认 `1` | — | 状态: 0-停用, 1-正常 |
| `remark` | `VARCHAR(128)` | — | — | 备注 |
| `created_uid` | `BIGINT(20)` | — | — | 创建者用户ID |
| `created_by` | `VARCHAR(64)` | — | — | 创建者姓名 |
| `created_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)` | — | 创建时间 |
| `updated_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)`；ON UPDATE `CURRENT_TIMESTAMP(3)` | — | 更新时间 |

## 来源

- [1] [oss] jeequan/jeepay（LGPL-3.0）commit `e1ac908` 的 `docs/sql/init.sql`：各表的「来源」行给出 CREATE TABLE 语句的行号范围。`docs/sql/patch.sql` 的 ALTER/CREATE 已逐一核对合入 init.sql（notify_count_limit、config_page_type、channel_res_data、ext_param 放宽到 varchar(2048) 与 4 张分账/转账表），本文件按 init.sql 照录。
