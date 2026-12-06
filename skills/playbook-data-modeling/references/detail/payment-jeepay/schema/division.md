# Jeepay 表结构：分账

> 表由 `docs/sql/init.sql` 里的 MySQL 建表语句定义（`docs/sql/patch.sql` 的历史增量已全部合入其中），本文件逐列照录 DDL 里的列名、类型、约束、索引与注释等事实（Jeepay 为 LGPL-3.0，不整段复制建表语句），由 `scripts/extract/payment-jeepay.mjs` 从源码提取，不做概括。 [1]

> 基线：jeequan/jeepay @ `e1ac908`（LGPL-3.0，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 3 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **类型**：照录建表语句的写法（大小写混用照录原文），如 `VARCHAR(30)`、`TINYINT(6)`、`DECIMAL(20,6)`、`TIMESTAMP(3)`、`JSON`。
- **约束与默认值**：照录 `NOT NULL`、`DEFAULT`、`AUTO_INCREMENT`、`ON UPDATE CURRENT_TIMESTAMP(3)` 与表尾的键子句；没有标「非空」的列即可空（DDL 里的 `DEFAULT NULL` 等价于可空无默认，不重复标注）。
- **索引**：名字照录建表语句（Jeepay 的唯一键多用 `Uni_` 前缀命名）；复合唯一键在表后「索引明细」展开。按 DDL，全库没有外键约束，普通二级索引只有 `t_pay_order`、`t_transfer_order` 各一个未命名的 `created_at`。
- **说明**：列的 `COMMENT` 注释，照录原文。
- 种子数据 INSERT 不照录；建表语句里的 `AUTO_INCREMENT = 起点值`（如 100001、800001）写进表头说明。

## t_mch_division_receiver_group

来源：`docs/sql/init.sql:408-418`（MySQL 建表语句），8 列。InnoDB / utf8mb4；表注释「分账账号组」；建表自增起点 100001。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `receiver_group_id` | `BIGINT(20)` | 主键；自增；非空 | — | 组ID |
| `receiver_group_name` | `VARCHAR(64)` | 非空 | — | 组名称 |
| `mch_no` | `VARCHAR(64)` | 非空 | — | 商户号 |
| `auto_division_flag` | `TINYINT(6)` | 非空；默认 `0` | — | 自动分账组（当订单分账模式为自动分账，改组将完成分账逻辑） 0-否 1-是 |
| `created_uid` | `BIGINT(20)` | 非空 | — | 创建者用户ID |
| `created_by` | `VARCHAR(64)` | 非空 | — | 创建者姓名 |
| `created_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)` | — | 创建时间 |
| `updated_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)`；ON UPDATE `CURRENT_TIMESTAMP(3)` | — | 更新时间 |

## t_mch_division_receiver

来源：`docs/sql/init.sql:422-444`（MySQL 建表语句），20 列。InnoDB / utf8mb4；表注释「商户分账接收者账号绑定关系表」；建表自增起点 800001。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `receiver_id` | `BIGINT(20)` | 主键；自增；非空 | — | 分账接收者ID |
| `receiver_alias` | `VARCHAR(64)` | 非空 | — | 接收者账号别名 |
| `receiver_group_id` | `BIGINT(20)` | — | — | 组ID（便于商户接口使用） |
| `receiver_group_name` | `VARCHAR(64)` | — | — | 组名称 |
| `mch_no` | `VARCHAR(64)` | 非空 | — | 商户号 |
| `isv_no` | `VARCHAR(64)` | — | — | 服务商号 |
| `app_id` | `VARCHAR(64)` | 非空 | — | 应用ID |
| `if_code` | `VARCHAR(20)` | 非空 | — | 支付接口代码 |
| `acc_type` | `TINYINT(6)` | 非空 | — | 分账接收账号类型: 0-个人(对私) 1-商户(对公) |
| `acc_no` | `VARCHAR(50)` | 非空 | — | 分账接收账号 |
| `acc_name` | `VARCHAR(30)` | 非空；默认 `''` | — | 分账接收账号名称 |
| `relation_type` | `VARCHAR(30)` | 非空 | — | 分账关系类型（参考微信）， 如： SERVICE_PROVIDER 服务商等 |
| `relation_type_name` | `VARCHAR(30)` | 非空 | — | 当选择自定义时，需要录入该字段。 否则为对应的名称 |
| `division_profit` | `DECIMAL(20,6)` | — | — | 分账比例 |
| `state` | `TINYINT(6)` | 非空 | — | 分账状态（本系统状态，并不调用上游关联关系）: 1-正常分账, 0-暂停分账 |
| `channel_bind_result` | `TEXT` | — | — | 上游绑定返回信息，一般用作查询账号异常时的记录 |
| `channel_ext_info` | `TEXT` | — | — | 渠道特殊信息 |
| `bind_success_time` | `DATETIME` | — | — | 绑定成功时间 |
| `created_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)` | — | 创建时间 |
| `updated_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)`；ON UPDATE `CURRENT_TIMESTAMP(3)` | — | 更新时间 |

## t_pay_order_division_record

来源：`docs/sql/init.sql:448-477`（MySQL 建表语句），27 列。InnoDB / utf8mb4；表注释「分账记录表」；建表自增起点 1001。

| 列 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `record_id` | `bigint(20)` | 主键；自增；非空 | — | 分账记录ID |
| `mch_no` | `VARCHAR(64)` | 非空 | — | 商户号 |
| `isv_no` | `VARCHAR(64)` | — | — | 服务商号 |
| `app_id` | `VARCHAR(64)` | 非空 | — | 应用ID |
| `mch_name` | `VARCHAR(30)` | 非空 | — | 商户名称 |
| `mch_type` | `TINYINT(6)` | 非空 | — | 类型: 1-普通商户, 2-特约商户(服务商模式) |
| `if_code` | `VARCHAR(20)` | 非空 | — | 支付接口代码 |
| `pay_order_id` | `VARCHAR(30)` | 非空 | — | 系统支付订单号 |
| `pay_order_channel_order_no` | `VARCHAR(64)` | — | — | 支付订单渠道支付订单号 |
| `pay_order_amount` | `BIGINT(20)` | 非空 | — | 订单金额,单位分 |
| `pay_order_division_amount` | `BIGINT(20)` | 非空 | — | 订单实际分账金额, 单位：分（订单金额 - 商户手续费 - 已退款金额） |
| `batch_order_id` | `VARCHAR(30)` | 非空 | — | 系统分账批次号 |
| `channel_batch_order_id` | `VARCHAR(64)` | — | — | 上游分账批次号 |
| `state` | `TINYINT(6)` | 非空 | — | 状态: 0-待分账 1-分账成功（明确成功）, 2-分账失败（明确失败）, 3-分账已受理（上游受理） |
| `channel_resp_result` | `TEXT` | — | — | 上游返回数据包 |
| `receiver_id` | `BIGINT(20)` | 非空 | — | 账号快照》 分账接收者ID |
| `receiver_group_id` | `BIGINT(20)` | — | — | 账号快照》 组ID（便于商户接口使用） |
| `receiver_alias` | `VARCHAR(64)` | — | — | 接收者账号别名 |
| `acc_type` | `TINYINT(6)` | 非空 | — | 账号快照》 分账接收账号类型: 0-个人 1-商户 |
| `acc_no` | `VARCHAR(50)` | 非空 | — | 账号快照》 分账接收账号 |
| `acc_name` | `VARCHAR(30)` | 非空；默认 `''` | — | 账号快照》 分账接收账号名称 |
| `relation_type` | `VARCHAR(30)` | 非空 | — | 账号快照》 分账关系类型（参考微信）， 如： SERVICE_PROVIDER 服务商等 |
| `relation_type_name` | `VARCHAR(30)` | 非空 | — | 账号快照》 当选择自定义时，需要录入该字段。 否则为对应的名称 |
| `division_profit` | `DECIMAL(20,6)` | 非空 | — | 账号快照》 配置的实际分账比例 |
| `cal_division_amount` | `BIGINT(20)` | 非空 | — | 计算该接收方的分账金额,单位分 |
| `created_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)` | — | 创建时间 |
| `updated_at` | `TIMESTAMP(3)` | 非空；默认 `CURRENT_TIMESTAMP(3)`；ON UPDATE `CURRENT_TIMESTAMP(3)` | — | 更新时间 |

## 来源

- [1] [oss] jeequan/jeepay（LGPL-3.0）commit `e1ac908` 的 `docs/sql/init.sql`：各表的「来源」行给出 CREATE TABLE 语句的行号范围。`docs/sql/patch.sql` 的 ALTER/CREATE 已逐一核对合入 init.sql（notify_count_limit、config_page_type、channel_res_data、ext_param 放宽到 varchar(2048) 与 4 张分账/转账表），本文件按 init.sql 照录。
