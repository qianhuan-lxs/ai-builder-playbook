# Jeepay 表结构：渠道与路由

> 表由 `docs/sql/init.sql` 里的 MySQL 建表语句定义（`docs/sql/patch.sql` 的历史增量已全部合入其中），本文件逐列照录 DDL 里的列名、类型、约束、索引与注释等事实（Jeepay 为 LGPL-3.0，不整段复制建表语句），由 `scripts/extract/payment-jeepay.mjs` 从源码提取，不做概括。 [1]

> 基线：jeequan/jeepay @ `e1ac908`（LGPL-3.0，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 4 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **类型**：照录建表语句的写法（大小写混用照录原文），如 `VARCHAR(30)`、`TINYINT(6)`、`DECIMAL(20,6)`、`TIMESTAMP(3)`、`JSON`。
- **约束与默认值**：照录 `NOT NULL`、`DEFAULT`、`AUTO_INCREMENT`、`ON UPDATE CURRENT_TIMESTAMP(3)` 与表尾的键子句；没有标「非空」的列即可空（DDL 里的 `DEFAULT NULL` 等价于可空无默认，不重复标注）。
- **索引**：名字照录建表语句（Jeepay 的唯一键多用 `Uni_` 前缀命名）；复合唯一键在表后「索引明细」展开。按 DDL，全库没有外键约束，普通二级索引只有 `t_pay_order`、`t_transfer_order` 各一个未命名的 `created_at`。
- **说明**：列的 `COMMENT` 注释，照录原文。
- 种子数据 INSERT 不照录；建表语句里的 `AUTO_INCREMENT = 起点值`（如 100001、800001）写进表头说明。

## t_pay_way

来源：`docs/sql/init.sql:176-182`（MySQL 建表语句），4 列。InnoDB / utf8mb4；表注释「支付方式表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `way_code` | `VARCHAR(20)` | 主键；非空 | — | 支付方式代码  例如： wxpay_jsapi |
| `way_name` | `VARCHAR(20)` | 非空 | — | 支付方式名称 |
| `created_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)` | — | 创建时间 |
| `updated_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)`；ON UPDATE `CURRENT_TIMESTAMP(3)` | — | 更新时间 |

## t_pay_interface_define

来源：`docs/sql/init.sql:186-203`（MySQL 建表语句），15 列。InnoDB / utf8mb4；表注释「支付接口定义表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `if_code` | `VARCHAR(20)` | 主键；非空 | — | 接口代码 全小写  wxpay alipay  |
| `if_name` | `VARCHAR(20)` | 非空 | — | 接口名称 |
| `is_mch_mode` | `TINYINT(6)` | 非空；默认 `1` | — | 是否支持普通商户模式: 0-不支持, 1-支持 |
| `is_isv_mode` | `TINYINT(6)` | 非空；默认 `1` | — | 是否支持服务商子商户模式: 0-不支持, 1-支持 |
| `config_page_type` | `TINYINT(6)` | 非空；默认 `1` | — | 支付参数配置页面类型:1-JSON渲染,2-自定义 |
| `isv_params` | `VARCHAR(4096)` | — | — | ISV接口配置定义描述,json字符串 |
| `isvsub_mch_params` | `VARCHAR(4096)` | — | — | 特约商户接口配置定义描述,json字符串 |
| `normal_mch_params` | `VARCHAR(4096)` | — | — | 普通商户接口配置定义描述,json字符串 |
| `way_codes` | `JSON` | 非空 | — | 支持的支付方式 ["wxpay_jsapi", "wxpay_bar"] |
| `icon` | `VARCHAR(256)` | — | — | 页面展示：卡片-图标 |
| `bg_color` | `VARCHAR(20)` | — | — | 页面展示：卡片-背景色 |
| `state` | `TINYINT(6)` | 非空；默认 `1` | — | 状态: 0-停用, 1-启用 |
| `remark` | `VARCHAR(128)` | — | — | 备注 |
| `created_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)` | — | 创建时间 |
| `updated_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)`；ON UPDATE `CURRENT_TIMESTAMP(3)` | — | 更新时间 |

## t_pay_interface_config

来源：`docs/sql/init.sql:207-224`（MySQL 建表语句），14 列。InnoDB / utf8mb4；表注释「支付接口配置参数表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `BIGINT(20)` | 主键；自增；非空 | — | ID |
| `info_type` | `TINYINT(6)` | 非空 | `Uni_InfoType_InfoId_IfCode`（唯一，复合） | 账号类型:1-服务商 2-商户 3-商户应用 |
| `info_id` | `VARCHAR(64)` | 非空 | `Uni_InfoType_InfoId_IfCode`（唯一，复合） | 服务商号/商户号/应用ID |
| `if_code` | `VARCHAR(20)` | 非空 | `Uni_InfoType_InfoId_IfCode`（唯一，复合） | 支付接口代码 |
| `if_params` | `VARCHAR(4096)` | 非空 | — | 接口配置参数,json字符串 |
| `if_rate` | `DECIMAL(20,6)` | — | — | 支付接口费率 |
| `state` | `TINYINT(6)` | 非空；默认 `1` | — | 状态: 0-停用, 1-启用 |
| `remark` | `VARCHAR(128)` | — | — | 备注 |
| `created_uid` | `BIGINT(20)` | — | — | 创建者用户ID |
| `created_by` | `VARCHAR(64)` | — | — | 创建者姓名 |
| `created_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)` | — | 创建时间 |
| `updated_uid` | `BIGINT(20)` | — | — | 更新者用户ID |
| `updated_by` | `VARCHAR(64)` | — | — | 更新者姓名 |
| `updated_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)`；ON UPDATE `CURRENT_TIMESTAMP(3)` | — | 更新时间 |

索引明细：

- `Uni_InfoType_InfoId_IfCode`（唯一，复合）：列 `info_type`、`info_id`、`if_code`。

## t_mch_pay_passage

来源：`docs/sql/init.sql:229-242`（MySQL 建表语句），10 列。InnoDB / utf8mb4；表注释「商户支付通道表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `BIGINT(20)` | 主键；自增；非空 | — | ID |
| `mch_no` | `VARCHAR(64)` | 非空 | — | 商户号 |
| `app_id` | `VARCHAR(64)` | 非空 | `Uni_AppId_WayCode`（唯一，复合） | 应用ID |
| `if_code` | `VARCHAR(20)` | 非空 | `Uni_AppId_WayCode`（唯一，复合） | 支付接口 |
| `way_code` | `VARCHAR(20)` | 非空 | `Uni_AppId_WayCode`（唯一，复合） | 支付方式 |
| `rate` | `DECIMAL(20,6)` | 非空 | — | 支付方式费率 |
| `risk_config` | `JSON` | — | — | 风控数据 |
| `state` | `TINYINT(6)` | 非空 | — | 状态: 0-停用, 1-启用 |
| `created_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)` | — | 创建时间 |
| `updated_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)`；ON UPDATE `CURRENT_TIMESTAMP(3)` | — | 更新时间 |

索引明细：

- `Uni_AppId_WayCode`（唯一，复合）：列 `app_id`、`if_code`、`way_code`。

## 来源

- [1] [oss] jeequan/jeepay（LGPL-3.0）commit `e1ac908` 的 `docs/sql/init.sql`：各表的「来源」行给出 CREATE TABLE 语句的行号范围。`docs/sql/patch.sql` 的 ALTER/CREATE 已逐一核对合入 init.sql（notify_count_limit、config_page_type、channel_res_data、ext_param 放宽到 varchar(2048) 与 4 张分账/转账表），本文件按 init.sql 照录。
