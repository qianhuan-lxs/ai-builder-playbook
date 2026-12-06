# Jeepay 表结构：交易订单

> 表由 `docs/sql/init.sql` 里的 MySQL 建表语句定义（`docs/sql/patch.sql` 的历史增量已全部合入其中），本文件逐列照录 DDL 里的列名、类型、约束、索引与注释等事实（Jeepay 为 LGPL-3.0，不整段复制建表语句），由 `scripts/extract/payment-jeepay.mjs` 从源码提取，不做概括。 [1]

> 基线：jeequan/jeepay @ `e1ac908`（LGPL-3.0，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 5 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **类型**：照录建表语句的写法（大小写混用照录原文），如 `VARCHAR(30)`、`TINYINT(6)`、`DECIMAL(20,6)`、`TIMESTAMP(3)`、`JSON`。
- **约束与默认值**：照录 `NOT NULL`、`DEFAULT`、`AUTO_INCREMENT`、`ON UPDATE CURRENT_TIMESTAMP(3)` 与表尾的键子句；没有标「非空」的列即可空（DDL 里的 `DEFAULT NULL` 等价于可空无默认，不重复标注）。
- **索引**：名字照录建表语句（Jeepay 的唯一键多用 `Uni_` 前缀命名）；复合唯一键在表后「索引明细」展开。按 DDL，全库没有外键约束，普通二级索引只有 `t_pay_order`、`t_transfer_order` 各一个未命名的 `created_at`。
- **说明**：列的 `COMMENT` 注释，照录原文。
- 种子数据 INSERT 不照录；建表语句里的 `AUTO_INCREMENT = 起点值`（如 100001、800001）写进表头说明。

## t_pay_order

来源：`docs/sql/init.sql:251-291`（MySQL 建表语句），36 列。InnoDB / utf8mb4；表注释「支付订单表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `pay_order_id` | `VARCHAR(30)` | 主键；非空 | — | 支付订单号 |
| `mch_no` | `VARCHAR(64)` | 非空 | `Uni_MchNo_MchOrderNo`（唯一，复合） | 商户号 |
| `isv_no` | `VARCHAR(64)` | — | — | 服务商号 |
| `app_id` | `VARCHAR(64)` | 非空 | — | 应用ID |
| `mch_name` | `VARCHAR(30)` | 非空 | — | 商户名称 |
| `mch_type` | `TINYINT(6)` | 非空 | — | 类型: 1-普通商户, 2-特约商户(服务商模式) |
| `mch_order_no` | `VARCHAR(64)` | 非空 | `Uni_MchNo_MchOrderNo`（唯一，复合） | 商户订单号 |
| `if_code` | `VARCHAR(20)` | — | — | 支付接口代码 |
| `way_code` | `VARCHAR(20)` | 非空 | — | 支付方式代码 |
| `amount` | `BIGINT(20)` | 非空 | — | 支付金额,单位分 |
| `mch_fee_rate` | `decimal(20,6)` | 非空 | — | 商户手续费费率快照 |
| `mch_fee_amount` | `BIGINT(20)` | 非空 | — | 商户手续费,单位分 |
| `currency` | `VARCHAR(3)` | 非空；默认 `'cny'` | — | 三位货币代码,人民币:cny |
| `state` | `TINYINT(6)` | 非空；默认 `'0'` | — | 支付状态: 0-订单生成, 1-支付中, 2-支付成功, 3-支付失败, 4-已撤销, 5-已退款, 6-订单关闭 |
| `notify_state` | `TINYINT(6)` | 非空；默认 `'0'` | — | 向下游回调状态, 0-未发送,  1-已发送 |
| `client_ip` | `VARCHAR(32)` | — | — | 客户端IP |
| `subject` | `VARCHAR(64)` | 非空 | — | 商品标题 |
| `body` | `VARCHAR(256)` | 非空 | — | 商品描述信息 |
| `channel_extra` | `VARCHAR(512)` | — | — | 特定渠道发起额外参数 |
| `channel_user` | `VARCHAR(64)` | — | — | 渠道用户标识,如微信openId,支付宝账号 |
| `channel_order_no` | `VARCHAR(64)` | — | — | 渠道订单号 |
| `refund_state` | `TINYINT(6)` | 非空；默认 `'0'` | — | 退款状态: 0-未发生实际退款, 1-部分退款, 2-全额退款 |
| `refund_times` | `INT` | 非空；默认 `0` | — | 退款次数 |
| `refund_amount` | `BIGINT(20)` | 非空；默认 `0` | — | 退款总金额,单位分 |
| `division_mode` | `TINYINT(6)` | 默认 `0` | — | 订单分账模式：0-该笔订单不允许分账, 1-支付成功按配置自动完成分账, 2-商户手动分账(解冻商户金额) |
| `division_state` | `TINYINT(6)` | 默认 `0` | — | 订单分账状态：0-未发生分账, 1-等待分账任务处理, 2-分账处理中, 3-分账任务已结束(不体现状态) |
| `division_last_time` | `DATETIME` | — | — | 最新分账时间 |
| `err_code` | `VARCHAR(128)` | — | — | 渠道支付错误码 |
| `err_msg` | `VARCHAR(256)` | — | — | 渠道支付错误描述 |
| `ext_param` | `VARCHAR(2048)` | — | — | 商户扩展参数 |
| `notify_url` | `VARCHAR(128)` | 非空；默认 `''` | — | 异步通知地址 |
| `return_url` | `VARCHAR(128)` | 默认 `''` | — | 页面跳转地址 |
| `expired_time` | `DATETIME` | — | — | 订单失效时间 |
| `success_time` | `DATETIME` | — | — | 订单支付成功时间 |
| `created_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)` | （未命名） | 创建时间 |
| `updated_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)`；ON UPDATE `CURRENT_TIMESTAMP(3)` | — | 更新时间 |

索引明细：

- `Uni_MchNo_MchOrderNo`（唯一，复合）：列 `mch_no`、`mch_order_no`。
- 未命名键（未命名）：列 `created_at`。

## t_refund_order

来源：`docs/sql/init.sql:338-368`（MySQL 建表语句），27 列。InnoDB / utf8mb4；表注释「退款订单表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `refund_order_id` | `VARCHAR(30)` | 主键；非空 | — | 退款订单号（支付系统生成订单号） |
| `pay_order_id` | `VARCHAR(30)` | 非空 | — | 支付订单号（与t_pay_order对应） |
| `channel_pay_order_no` | `VARCHAR(64)` | — | — | 渠道支付单号（与t_pay_order channel_order_no对应） |
| `mch_no` | `VARCHAR(64)` | 非空 | `Uni_MchNo_MchRefundNo`（唯一，复合） | 商户号 |
| `isv_no` | `VARCHAR(64)` | — | — | 服务商号 |
| `app_id` | `VARCHAR(64)` | 非空 | — | 应用ID |
| `mch_name` | `VARCHAR(30)` | 非空 | — | 商户名称 |
| `mch_type` | `TINYINT(6)` | 非空 | — | 类型: 1-普通商户, 2-特约商户(服务商模式) |
| `mch_refund_no` | `VARCHAR(64)` | 非空 | `Uni_MchNo_MchRefundNo`（唯一，复合） | 商户退款单号（商户系统的订单号） |
| `way_code` | `VARCHAR(20)` | 非空 | — | 支付方式代码 |
| `if_code` | `VARCHAR(20)` | 非空 | — | 支付接口代码 |
| `pay_amount` | `BIGINT(20)` | 非空 | — | 支付金额,单位分 |
| `refund_amount` | `BIGINT(20)` | 非空 | — | 退款金额,单位分 |
| `currency` | `VARCHAR(3)` | 非空；默认 `'cny'` | — | 三位货币代码,人民币:cny |
| `state` | `TINYINT(6)` | 非空；默认 `'0'` | — | 退款状态:0-订单生成,1-退款中,2-退款成功,3-退款失败,4-退款任务关闭 |
| `client_ip` | `VARCHAR(32)` | — | — | 客户端IP |
| `refund_reason` | `VARCHAR(256)` | 非空 | — | 退款原因 |
| `channel_order_no` | `VARCHAR(32)` | — | — | 渠道订单号 |
| `err_code` | `VARCHAR(128)` | — | — | 渠道错误码 |
| `err_msg` | `VARCHAR(2048)` | — | — | 渠道错误描述 |
| `channel_extra` | `VARCHAR(512)` | — | — | 特定渠道发起时额外参数 |
| `notify_url` | `VARCHAR(128)` | — | — | 通知地址 |
| `ext_param` | `VARCHAR(2048)` | — | — | 商户扩展参数 |
| `success_time` | `DATETIME` | — | — | 订单退款成功时间 |
| `expired_time` | `DATETIME` | — | — | 退款失效时间（失效后系统更改为退款任务关闭状态） |
| `created_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)` | — | 创建时间 |
| `updated_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)`；ON UPDATE `CURRENT_TIMESTAMP(3)` | — | 更新时间 |

索引明细：

- `Uni_MchNo_MchRefundNo`（唯一，复合）：列 `mch_no`、`mch_refund_no`。

## t_transfer_order

来源：`docs/sql/init.sql:373-404`（MySQL 建表语句），27 列。InnoDB / utf8mb4；表注释「转账订单表」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `transfer_id` | `VARCHAR(32)` | 主键；非空 | — | 转账订单号 |
| `mch_no` | `VARCHAR(64)` | 非空 | `Uni_MchNo_MchOrderNo`（唯一，复合） | 商户号 |
| `isv_no` | `VARCHAR(64)` | — | — | 服务商号 |
| `app_id` | `VARCHAR(64)` | 非空 | — | 应用ID |
| `mch_name` | `VARCHAR(30)` | 非空 | — | 商户名称 |
| `mch_type` | `TINYINT(6)` | 非空 | — | 类型: 1-普通商户, 2-特约商户(服务商模式) |
| `mch_order_no` | `VARCHAR(64)` | 非空 | `Uni_MchNo_MchOrderNo`（唯一，复合） | 商户订单号 |
| `if_code` | `VARCHAR(20)` | 非空 | — | 支付接口代码 |
| `entry_type` | `VARCHAR(20)` | 非空 | — | 入账方式： WX_CASH-微信零钱; ALIPAY_CASH-支付宝转账; BANK_CARD-银行卡 |
| `amount` | `BIGINT(20)` | 非空 | — | 转账金额,单位分 |
| `currency` | `VARCHAR(3)` | 非空；默认 `'cny'` | — | 三位货币代码,人民币:cny |
| `account_no` | `VARCHAR(64)` | 非空 | — | 收款账号 |
| `account_name` | `VARCHAR(64)` | — | — | 收款人姓名 |
| `bank_name` | `VARCHAR(32)` | — | — | 收款人开户行名称 |
| `transfer_desc` | `VARCHAR(128)` | 非空；默认 `''` | — | 转账备注信息 |
| `client_ip` | `VARCHAR(32)` | — | — | 客户端IP |
| `state` | `TINYINT(6)` | 非空；默认 `'0'` | — | 支付状态: 0-订单生成, 1-转账中, 2-转账成功, 3-转账失败, 4-订单关闭 |
| `channel_extra` | `VARCHAR(512)` | — | — | 特定渠道发起额外参数 |
| `channel_order_no` | `VARCHAR(64)` | — | — | 渠道订单号 |
| `channel_res_data` | `TEXT` | — | — | 渠道响应数据（如微信确认数据包） |
| `err_code` | `VARCHAR(128)` | — | — | 渠道支付错误码 |
| `err_msg` | `VARCHAR(256)` | — | — | 渠道支付错误描述 |
| `ext_param` | `VARCHAR(128)` | — | — | 商户扩展参数 |
| `notify_url` | `VARCHAR(128)` | 非空；默认 `''` | — | 异步通知地址 |
| `success_time` | `DATETIME` | — | — | 转账成功时间 |
| `created_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)` | （未命名） | 创建时间 |
| `updated_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)`；ON UPDATE `CURRENT_TIMESTAMP(3)` | — | 更新时间 |

索引明细：

- `Uni_MchNo_MchOrderNo`（唯一，复合）：列 `mch_no`、`mch_order_no`。
- 未命名键（未命名）：列 `created_at`。

## t_order_snapshot

来源：`docs/sql/init.sql:319-333`（MySQL 建表语句），12 列。InnoDB / utf8mb4；表注释「订单接口数据快照」。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `order_id` | `VARCHAR(64)` | 主键；非空 | — | 订单ID |
| `order_type` | `TINYINT(6)` | 主键；非空 | — | 订单类型: 1-支付, 2-退款 |
| `mch_req_data` | `TEXT` | — | — | 下游请求数据 |
| `mch_req_time` | `DATETIME` | — | — | 下游请求时间 |
| `mch_resp_data` | `TEXT` | — | — | 向下游响应数据 |
| `mch_resp_time` | `DATETIME` | — | — | 向下游响应时间 |
| `channel_req_data` | `TEXT` | — | — | 向上游请求数据 |
| `channel_req_time` | `DATETIME` | — | — | 向上游请求时间 |
| `channel_resp_data` | `TEXT` | — | — | 上游响应数据 |
| `channel_resp_time` | `DATETIME` | — | — | 上游响应时间 |
| `created_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)` | — | 创建时间 |
| `updated_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)`；ON UPDATE `CURRENT_TIMESTAMP(3)` | — | 更新时间 |

## t_mch_notify_record

来源：`docs/sql/init.sql:296-314`（MySQL 建表语句），15 列。InnoDB / utf8mb4；表注释「商户通知记录表」；建表自增起点 1001。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `notify_id` | `BIGINT(20)` | 主键；自增；非空 | — | 商户通知记录ID |
| `order_id` | `VARCHAR(64)` | 非空 | `Uni_OrderId_Type`（唯一，复合） | 订单ID |
| `order_type` | `TINYINT(6)` | 非空 | `Uni_OrderId_Type`（唯一，复合） | 订单类型:1-支付,2-退款 |
| `mch_order_no` | `VARCHAR(64)` | 非空 | — | 商户订单号 |
| `mch_no` | `VARCHAR(64)` | 非空 | — | 商户号 |
| `isv_no` | `VARCHAR(64)` | — | — | 服务商号 |
| `app_id` | `VARCHAR(64)` | 非空 | — | 应用ID |
| `notify_url` | `TEXT` | 非空 | — | 通知地址 |
| `res_result` | `TEXT` | — | — | 通知响应结果 |
| `notify_count` | `INT(11)` | 非空；默认 `'0'` | — | 通知次数 |
| `notify_count_limit` | `INT(11)` | 非空；默认 `'6'` | — | 最大通知次数, 默认6次 |
| `state` | `TINYINT(6)` | 非空；默认 `'1'` | — | 通知状态,1-通知中,2-通知成功,3-通知失败 |
| `last_notify_time` | `DATETIME` | — | — | 最后一次通知时间 |
| `created_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)` | — | 创建时间 |
| `updated_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)`；ON UPDATE `CURRENT_TIMESTAMP(3)` | — | 更新时间 |

索引明细：

- `Uni_OrderId_Type`（唯一，复合）：列 `order_id`、`order_type`。

## 来源

- [1] [oss] jeequan/jeepay（LGPL-3.0）commit `e1ac908` 的 `docs/sql/init.sql`：各表的「来源」行给出 CREATE TABLE 语句的行号范围。`docs/sql/patch.sql` 的 ALTER/CREATE 已逐一核对合入 init.sql（notify_count_limit、config_page_type、channel_res_data、ext_param 放宽到 varchar(2048) 与 4 张分账/转账表），本文件按 init.sql 照录。
