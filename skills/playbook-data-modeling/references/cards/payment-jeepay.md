# Jeepay：支付网站的数据建模与数据库优化

> 一句话定位：Jeepay 是一个开源聚合支付系统（Java 17 + Spring Boot 3 + MyBatis-Plus + MySQL + RocketMQ，支持微信/支付宝等渠道的服务商与普通商户两种接入模式），最值得学的是：支付订单的幂等唯一键设计、无版本列的状态机 CAS 更新、渠道配置的三态多态关联，以及订单大报文与热表分离。

## 概况

| 项 | 内容 |
| --- | --- |
| 仓库 | jeequan/jeepay @ commit `e1ac908`（GitHub 只读快照，无 .git，commit 由任务指定）。快照经 GitHub tarball 获取 |
| 行业 | 支付 / 聚合支付网关（第三方支付通道对接） |
| 快照内容核对 | 任务线索 `docs/sql/` 下确为 `t_` 前缀建表脚本：`docs/sql/init.sql`（23 张表 + 种子数据）与 `docs/sql/patch.sql`（增量发布 SQL，其中 4 张建表语句与 init.sql 重复） |
| 技术栈与数据库 | Java 17（`pom.xml:41`）、Spring Boot 3 starter（`pom.xml:18,130`）、MyBatis-Plus（`pom.xml:130`）、RocketMQ（`pom.xml:177`）；数据库 MySQL 8（`pom.xml:55` 覆写驱动版本；DDL 全部 `ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`，`docs/sql/init.sql:249` 等）。模块：`jeepay-payment`（支付网关）、`jeepay-manager`（运营平台）、`jeepay-merchant`（商户平台）、`jeepay-service`（service/mapper） |
| 许可证 | LGPL-3.0。依据：快照 `LICENSE` 第 1-3 行 "GNU LESSER GENERAL PUBLIC LICENSE / Version 3, 29 June 2007"；源码文件头声明 "Licensed under the GNU LESSER GENERAL PUBLIC LICENSE 3.0"（`jeepay-core/src/main/java/com/jeequan/jeepay/core/utils/SeqKit.java:4`） |
| 规模 | GitHub 约 6.6k star（任务给定，未在快照内核实）。表数量：**23 张**。数法：`grep -c "CREATE TABLE" docs/sql/init.sql` = 23；`patch.sql` 里另有 4 条 CREATE TABLE 是历史增量版本补入的表（t_transfer_order、t_mch_division_receiver_group、t_mch_division_receiver、t_pay_order_division_record，`docs/sql/patch.sql:52,121,135,161`），已合入 init.sql，不重复计数 |
| Schema 文件在哪 | 全量建表与种子数据：`docs/sql/init.sql`（778 行）；版本间增量：`docs/sql/patch.sql`；实体与 mapper：`jeepay-core/src/main/java/com/jeequan/jeepay/core/entity/` 与 `jeepay-service/src/main/java/com/jeequan/jeepay/service/` |
| 值得对照阅读 | 短链侧的预聚合计数对照读 `cards/shortlink-shlink.md`；游戏侧的钱包/排行榜对照读 `cards/game-nakama.md` |

## 这个项目要解决的建模难题

1. **幂等**：三方渠道回调会重复、商户会重发同号订单、通知任务会重试——`(mch_no, mch_order_no)`、`(mch_no, mch_refund_no)`、`(order_id, order_type)` 这些唯一键是全系统幂等的地基。
2. **无版本列的状态机并发**：回调与补单可能同时到达，订单状态必须只沿合法路径流转。Jeepay 不用 version 列，而是把「期望的前置状态」写进 UPDATE 的 WHERE 里做 CAS。
3. **服务商模式与普通商户模式并存**：一笔订单可能来自普通商户，也可能来自服务商名下的特约商户——`mch_no` 与 `isv_no`（可空）双维度贯穿所有订单与配置表。
4. **渠道配置的多态**：同一条渠道参数配置，主体可能是服务商、商户或商户应用——用 `(info_type, info_id, if_code)` 三列组合表达「三种主体 × N 个渠道」。
5. **热表与大报文分离**：下单/回调的请求响应报文可能很大且只在排查时读，全部堆进订单表会让行宽失控——拆出 `t_order_snapshot` 按订单主键一对一存放。
6. **金额的精确表示**：金额用 BIGINT 存「分」，费率用 DECIMAL(20,6)，下单时的费率与手续费做成「快照列」随订单固化，避免后续调费率影响历史订单。

## 核心实体关系

```mermaid
erDiagram
    T_ISV_INFO ||..o{ T_MCH_INFO : "isv_no 可空：特约商户归属服务商"
    T_MCH_INFO ||--o{ T_MCH_APP : "商户下多应用"
    T_MCH_APP ||--o{ T_PAY_ORDER : "app_id 下单"
    T_MCH_APP ||--o{ T_REFUND_ORDER : "退款"
    T_MCH_APP ||--o{ T_TRANSFER_ORDER : "转账"
    T_PAY_ORDER ||--o{ T_REFUND_ORDER : "pay_order_id"
    T_PAY_ORDER ||--o{ T_MCH_NOTIFY_RECORD : "order_id+order_type 唯一"
    T_PAY_ORDER ||--|| T_ORDER_SNAPSHOT : "order_id+order_type 一对一报文"
    T_MCH_APP ||--o{ T_MCH_PAY_PASSAGE : "应用可用通道"
    T_PAY_INTERFACE_CONFIG }o..|| T_ISV_INFO : "info_type=1"
    T_PAY_INTERFACE_CONFIG }o..|| T_MCH_INFO : "info_type=2"
    T_PAY_INTERFACE_CONFIG }o..|| T_MCH_APP : "info_type=3"
    T_MCH_INFO ||--o{ T_MCH_DIVISION_RECEIVER : "分账接收者绑定"
    T_PAY_ORDER ||--o{ T_PAY_ORDER_DIVISION_RECORD : "分账明细（带订单快照列）"
    T_SYS_USER }o--o{ T_SYS_ENTITLEMENT : "经角色表 RBAC"

    T_PAY_ORDER {
        varchar pay_order_id PK "雪花ID加前缀P"
        varchar mch_no "商户号"
        varchar mch_order_no "商户订单号"
        unique Uni_MchNo_MchOrderNo
        tinyint state "0生成~6关闭"
        bigint amount "单位分"
        tinyint refund_state
        tinyint division_state
    }
    T_MCH_NOTIFY_RECORD {
        bigint notify_id PK
        unique Uni_OrderId_Type
        int notify_count_limit "默认6"
        tinyint state "通知中/成功/失败"
    }
```

## 子域与深读

Jeepay 共 23 张业务表，不超过 25 张，不写子域深读文件；全表清单与口径见 `detail/payment-jeepay/object-map.md`。

| 子域 | 解决什么问题 | 表数量 | 详见 | 表结构 |
| --- | --- | --- | --- | --- |
| 交易订单 | 支付/退款/转账三类订单的幂等与状态流转 | 5（t_pay_order、t_refund_order、t_transfer_order、t_order_snapshot、t_mch_notify_record） | 本卡「骨干表逐列解读」1-5 + 全景 | [schema](../detail/payment-jeepay/schema/orders.md) |
| 商户与服务商 | 多租户主体与其应用 | 3（t_mch_info、t_mch_app、t_isv_info） | 本卡 6 + 全景 | [schema](../detail/payment-jeepay/schema/merchants.md) |
| 渠道与路由 | 支付方式、渠道定义、渠道参数、商户通道四层路由 | 4（t_pay_way、t_pay_interface_define、t_pay_interface_config、t_mch_pay_passage） | 本卡 7-9 + 全景 | [schema](../detail/payment-jeepay/schema/channels.md) |
| 分账 | 分账接收者绑定与逐笔记账 | 3（t_mch_division_receiver_group、t_mch_division_receiver、t_pay_order_division_record） | 本卡 10 + 全景 | [schema](../detail/payment-jeepay/schema/division.md) |
| 系统与权限 | RBAC、多方式登录认证、系统配置、操作日志 | 8（t_sys_*） | 本卡 11 + 全景 | [schema](../detail/payment-jeepay/schema/system-rbac.md) |

## 骨干表逐列解读

23 张里选 18 张骨干表（交易 5、商户 3、渠道 4、分账 3、系统 5：t_sys_user / t_sys_user_auth / t_sys_entitlement / t_sys_config / t_sys_log），其余 4 张纯 RBAC 关联表见全景。每张表按「用途 → 列 → 约束与索引 → 主要查询」展开；`created_at/updated_at`（TIMESTAMP(3) 默认 CURRENT_TIMESTAMP(3)，多数表带 ON UPDATE）这类常规列合并带过。

### 1. `t_pay_order` —— 支付订单主表：全系统的幂等锚点

用途：一笔第三方支付请求从生成到成功/关闭的全生命周期记录，也是退款、分账、通知的挂靠点。

常规列：`created_at`、`updated_at`（TIMESTAMP(3)）。

非显然列（`docs/sql/init.sql:251-294`，以下行号同此文件）：

| 列 | 类型 | 设计意图 |
| --- | --- | --- |
| `pay_order_id` | VARCHAR(30) 主键 | 订单号由 MyBatis-Plus 雪花 ID 加类型前缀 `P` 生成（`jeepay-core/.../utils/SeqKit.java:45-58`），不用自增——避免暴露量级，也便于分库分表（判断：分表未见实现） |
| `mch_order_no` | VARCHAR(64) | 商户侧订单号，与 `mch_no` 组成幂等唯一键 |
| `isv_no` | VARCHAR(64) 可空 | 特约商户订单记录归属服务商；普通商户为 NULL |
| `mch_name` / `mch_type` | VARCHAR(30) / TINYINT | 商户名称与类型快照冗余进订单，列表页免 join（:257-258） |
| `mch_fee_rate` / `mch_fee_amount` | DECIMAL(20,6) / BIGINT | 下单时费率与手续费快照，防后续调价影响历史订单（:262-263） |
| `amount` | BIGINT | 金额单位「分」，全库统一不用小数存金额（:261） |
| `state` | TINYINT default 0 | 状态机：0 订单生成/1 支付中/2 成功/3 失败/4 已撤销/5 已退款/6 关闭（:266） |
| `notify_state` | TINYINT | 对下游商户的通知进度与订单状态分离（:267） |
| `refund_state` / `refund_times` / `refund_amount` | TINYINT / INT / BIGINT | 退款聚合结果直接放订单行，避免每次 SUM 退款表（:275-277） |
| `division_mode` / `division_state` | TINYINT | 分账模式（不分/自动/手动）与分账进度（:278-279） |
| `channel_extra` / `channel_user` / `channel_order_no` | VARCHAR | 渠道侧的扩展参数、用户标识（openId）、渠道单号——回调对账的关键关联列（:270-273） |
| `err_code` / `err_msg` | VARCHAR(128)/(256) | 渠道错误码快照，排查必读（:283-284） |
| `ext_param` / `notify_url` / `return_url` | VARCHAR | 商户扩展参数与回调地址随订单固化（:285-287） |
| `expired_time` / `success_time` | DATETIME 可空 | 订单失效与支付成功时间分开记（:288-289） |

约束与索引：`PRIMARY KEY (pay_order_id)`；`UNIQUE Uni_MchNo_MchOrderNo (mch_no, mch_order_no)`（:289）——商户重发同号订单直接撞唯一键；`INDEX(created_at)`（:290）供后台按时间范围查单。无外键约束（全库一致的选择，见「性能」第 5 条）。

主要查询与索引：下单防重按 `(mch_no, mch_order_no)` 唯一键；渠道回调按主键 `pay_order_id` 定位；运营端查单按 `created_at` 索引扫描；CAS 状态更新按主键 + `state` 前置值（`jeepay-service/.../impl/PayOrderService.java:71-105`）。

### 2. `t_refund_order` —— 退款订单：同一套幂等模式

用途：记录对某笔支付订单的部分/全额退款任务。

要点（`docs/sql/init.sql:338-371`）：`refund_order_id` VARCHAR(30) 主键（雪花前缀 `R`，`SeqKit.java:46`）；`pay_order_id` 关联原单；`pay_amount`/`refund_amount` 双金额列保留原单金额快照（:356-357）；`state` 独立状态机 0 生成/1 退款中/2 成功/3 失败/4 关闭（:359）；`expired_time` 注释明确「失效后系统更改为退款任务关闭状态」（:368）。

约束与索引：`UNIQUE Uni_MchNo_MchRefundNo (mch_no, mch_refund_no)`（:367）——商户退款单号幂等。主要查询：按唯一键防重、按 `pay_order_id` 查某单的退款记录（判断：DDL 未建该列索引，靠主键与唯一键覆盖的查询为主）。

### 3. `t_transfer_order` —— 转账订单：出金通道的订单形态

用途：商户余额/资金转出（微信零钱、支付宝、银行卡）。

要点（`docs/sql/init.sql:373-404`）：`transfer_id` 主键（前缀 `T`）；`entry_type` VARCHAR 记入账方式（:385）；收款账号三件套 `account_no`/`account_name`/`bank_name`（:391-393）；`channel_res_data` TEXT 存渠道确认数据包（:397）——出金凭证直接落库。约束与查询与支付订单同构：`UNIQUE (mch_no, mch_order_no)` + `INDEX(created_at)`（:402-403）。

### 4. `t_order_snapshot` —— 接口报文快照：热表的「冷数据抽屉」

用途：订单四个方向（商户请求/商户响应/上游请求/上游响应）的原始报文与时间，一对一挂订单。

要点（`docs/sql/init.sql:319-336`）：`PRIMARY KEY (order_id, order_type)` 复合主键——支付与退款订单共用一张快照表，靠 `order_type` 区分（:321-322）；8 个 TEXT 列 + 4 个时间列，无业务状态。价值：订单表保持瘦行（无 TEXT 大列），排查时才 join 快照表；报文按（订单,方向）整行覆盖更新而不是追加版本（判断：主键形态决定同一订单同方向只有一行）。

### 5. `t_mch_notify_record` —— 商户通知任务：重试状态机 + 幂等唯一键

用途：把「订单支付结果推送给商户」建模为可重试任务，而不是订单表上一个布尔字段。

要点（`docs/sql/init.sql:296-317`）：`notify_id` BIGINT 自增；`order_id` + `order_type` `UNIQUE Uni_OrderId_Type`（:313）——一单一条通知任务；`notify_url`/`res_result` TEXT 存目标与响应（:307-308）；`notify_count` 与 `notify_count_limit`（default 6，`patch.sql:14` 增量加入）分列存当前次数与上限（:309-310）；`state` 1 通知中/2 成功/3 失败（:311）。

主要查询与写入：创建通知任务时直接 insert，靠唯一键兜底——重复推送被捕获后直接返回「数据库已存在消息，本次不再推送」（`jeepay-payment/.../pay/service/PayMchNotifyService.java:91-96`）；MQ 消费者每次发前检查 `state == STATE_ING` 且 `notify_count < notify_count_limit`（`jeepay-payment/.../pay/mq/PayOrderMchNotifyMQReceiver.java:58-68`），失败则按 `currentCount * 30` 秒延迟重新入队（:108-110，注释给出 0/30/60/90/120/150 的递增表）。

### 6. `t_mch_info` / `t_mch_app` / `t_isv_info` —— 租户三层：服务商、商户、应用

用途：服务商（平台代理）→ 商户 → 应用（密钥与回调的挂靠单位）三层主体。

要点：`t_mch_info` 以 `mch_no` VARCHAR(64) 为**主键**（业务编号即主键，`docs/sql/init.sql:121-138`）；`type` 1 普通商户/2 特约商户 + `isv_no` 可空表达两模式（:125-126）；`init_user_id` 记录创建时允许登录的初始用户（:131）。`t_mch_app` 以 `app_id` 为主键，`app_secret` VARCHAR(128) 存应用私钥（:142-156）——签名验签的凭据。`t_isv_info` 同构 `t_mch_info`（:158-174）。三表都带 `created_uid`/`created_by` 审计列（谁建的资源）。

主要查询与索引：全按业务编号主键等值查；无二级索引（判断：按 DDL，列表查询在管理端走全表或条件扫描，23 表规模可接受）。

### 7. `t_pay_way` / `t_pay_interface_define` —— 支付方式与渠道定义：两组字典

用途：`t_pay_way` 是面向商户的「支付方式」字典（如 `ALI_BAR` 支付宝条码，`init.sql:707`）；`t_pay_interface_define` 是面向系统的「支付渠道」定义（微信/支付宝官方接口）。

要点：两表都以业务代码为主键（`way_code`、`if_code`，`init.sql:176-186,186-206`）。渠道定义表的非显然列：`is_mch_mode`/`is_isv_mode` 声明该渠道支持哪种接入模式（:190-191）；`config_page_type` 决定配置页渲染方式（:192，`patch.sql:22` 增量加入）；三个 VARCHAR(4096) 列 `isv_params`/`isvsub_mch_params`/`normal_mch_params` 存「配置表单的 JSON 描述」（定义的是表单，不是参数值，:193-195）；`way_codes` **JSON NOT NULL** 存支持的支付方式数组（:196）。UI 元数据（icon、bg_color）也入字典表（:197-198）。

### 8. `t_pay_interface_config` —— 渠道参数配置：三态多态关联（本卡最有代表性的表之一）

用途：某个主体（服务商/商户/应用）在某个渠道下的真实接入参数（密钥、证书、账号）。

要点（`docs/sql/init.sql:207-228`）：`info_type` TINYINT（1 服务商/2 商户/3 商户应用）+ `info_id` VARCHAR（对应 isv_no/mch_no/app_id）+ `if_code` 三列组合 `UNIQUE Uni_InfoType_InfoId_IfCode`（:223）——一个主体在一个渠道下只有一份参数；`if_params` VARCHAR(4096) 存 JSON 参数（实际密钥，:217，运营端标注「脱敏数据」见 `patch.sql:26` 注释）；`if_rate` DECIMAL(20,6) 渠道侧费率（:218）；`created_uid/by` + `updated_uid/by` 四列双向审计（:221-227 中两组）。

主要查询与索引：支付网关发起渠道路由时按 `(info_type, info_id, if_code)` 等值取参数——唯一键即查询索引；判断：多态主体用「类型列 + 宽 VARCHAR id 列」而非三张配置表，代价是 `info_id` 无法建真实外键，靠应用层保证一致性。

### 9. `t_mch_pay_passage` —— 商户通道：费率与风控的挂靠点

用途：商户应用对某支付方式选用哪个渠道接口、费率多少、风控参数如何。

要点（`docs/sql/init.sql:229-250`）：`UNIQUE Uni_AppId_WayCode (app_id, if_code, way_code)`（:241）——同一应用同一支付方式只有一条启用通道；`rate` DECIMAL(20,6) 商户侧费率（:237）；`risk_config` JSON 可空存风控数据（:238）；紧随其后的 DDL 注释「轮询表：mch_no, way_code, 轮询策略」（:252-253）宣告了一个预留但未建表的扩展点。主要查询：下单时按 `(app_id, way_code)` 找可用通道与费率，走唯一键前缀。

### 10. 分账三表 —— 接收者绑定、账号组、逐笔记账

用途：订单支付成功后按比例分账给多个接收方（如平台分佣给服务商）。

要点：`t_mch_division_receiver_group`（组，`init.sql:408-421`）与 `t_mch_division_receiver`（绑定，:422-446）：绑定表存收款账号（`acc_type` 对私/对公、`acc_no`、`acc_name`）+ 微信风格的 `relation_type` 分账关系（:434-437）+ `division_profit` DECIMAL(20,6) 比例（:439）+ `channel_bind_result` TEXT 存上游绑定结果（:441）——与上游的绑定关系状态也落库。`t_pay_order_division_record` 是逐笔记账明细（:448-481）：除分账参数外还**快照冗余**订单上下文（`pay_order_amount`、`pay_order_division_amount`、`pay_order_channel_order_no`，:458-460）与接收者上下文（`receiver_id`、`acc_no` 等带「账号快照》」注释的列，:465-474）——一笔分账记录不依赖任何 join 即可还原当时分了谁、分了多少、走哪个批次（`batch_order_id` + `channel_batch_order_id` 双批次号，:461-462）。`state` 0 待分账/1 成功/2 失败/3 已受理（:456）。

主要查询与索引：按 `pay_order_id` 查某单分账明细（判断：DDL 未建该列二级索引）；按批次号核对上游结果（判断：同上）。这是「明细表冗余快照上下文」的典型形态——对账场景宁要宽行不要 join。

### 11. `t_sys_user` / `t_sys_user_auth` —— 运营与商户平台的账号与认证

用途：后台用户与「一用户多认证方式」的凭据。

要点（`docs/sql/init.sql:45-79`）：`t_sys_user` 三组业务唯一键都带 `sys_type` 前缀：`UNIQUE(sys_type, login_username)`、`UNIQUE(sys_type, telphone)`、`UNIQUE(sys_type, user_no)`（:60-62）——运营平台（MGR）与商户中心（MCH）共用一张用户表，同名隔离靠 `sys_type`；`belong_info_id` default '0' 把用户挂到商户（0=平台，:59）；`is_admin` 超管位（:57）。`t_sys_user_auth` 是标准「身份与凭据映射」表：`identity_type`（1 登录账号/2 手机号/3 邮箱/10 微信…，:72）+ `identifier`（用户名或 open_id）+ `credential` + `salt`（:73-75），一个用户可绑多种登录方式。

主要查询与索引：登录按 `(sys_type, identifier)` 等值查 auth 表（判断：DDL 未见该组合唯一键，见「未核实」）；权限判断按 `is_admin` 短路或走 RBAC 关联。

### 12. `t_sys_entitlement` —— 权限树：把前端菜单结构存进数据库

用途：RBAC 的「权限」侧：既定义左侧菜单树，也定义页面/按钮级权限点，种子数据就是整棵菜单树。

常规列：`created_at`/`updated_at`（`docs/sql/init.sql:7-22`，本节行号同此文件）。

非显然列：

| 列 | 类型 | 设计意图 |
| --- | --- | --- |
| `ent_id` | VARCHAR(64)，PK 的一部分 | 权限 ID 是带语义的字符串，注释给出命名规则 `ENT_功能模块_子模块_操作`（:9）——可读但不可改名 |
| `ent_type` | CHAR(2) | ML 左侧菜单 / MO 其他菜单 / PB 页面按钮（:13）——权限粒度三档 |
| `pid` | VARCHAR(32) | 父节点 ID，邻接表形态的树（:15）；种子数据按缩进层级逐行插入（:479 起） |
| `ent_sort` | INT default 0 | 同层排序（:16） |
| `sys_type` | VARCHAR(8) | MGR 运营平台 / MCH 商户中心，与 `ent_id` 组成复合主键（:17）——同一权限 ID 在两个平台各自存在 |
| `menu_uri` / `component_name` / `menu_icon` | VARCHAR | 前端路由、组件名、图标随权限行存储——后端权限表同时驱动前端菜单渲染（:11-12） |

约束与索引：`PRIMARY KEY (ent_id, sys_type)`（:19）。配套 `t_sys_role`（`belong_info_id` default '0' 让角色也能归属具体商户，:26-33）与两张纯关联表 `t_sys_role_ent_rela`、`t_sys_user_role_rela`（复合主键，:37-66）。

主要查询与索引：登录后取用户角色 → 取角色权限集 → 按 `sys_type` 与 `pid` 组装菜单树（判断：组装逻辑在 manager/merchant 模块，未逐行读）；按钮级鉴权按 `ent_id` 等值判断（判断：由 `patch.sql:5-10` 的按钮权限种子推断）。

判断：把「前端长什么样」（图标、路由、组件名）放进权限表，是菜单即权限的一体化设计——代价是前端重构会牵动权限数据；好处是菜单开关天然就是权限开关。

### 13. `t_sys_config` / `t_sys_log` —— 系统配置与操作日志（简读）

用途：KV 化的系统配置；后台操作审计。

要点：`t_sys_config` 以 `config_key` 为主键，`group_key` 分组，`type` 列连「这个配置项在管理端用什么控件渲染」（text/textarea/uploadImg/switch）都入了库（`docs/sql/init.sql:89-102`）；种子数据包含三端网址等基础配置（:700-703）。`t_sys_log` 记录操作人、IP、方法、请求与响应全文（TEXT 两列，:104-119），只增不改无更新时间。

主要查询与索引：配置按 `config_key` 等值取（主键），启动时整表加载进内存缓存（判断：`jeepay-service/.../impl/SysConfigService.java` 存在但未读实现）；日志按时间范围在管理端翻页（判断：DDL 无二级索引，依赖主键自增序）。

## 性能与数据库优化

1. **幂等唯一键承担防重与并发**：`(mch_no, mch_order_no)`、`(mch_no, mch_refund_no)`、`(order_id, order_type)`、`(info_type, info_id, if_code)`、`(app_id, if_code, way_code)` 五个唯一键覆盖了下单、退款、通知、渠道路由的全部防重场景（`docs/sql/init.sql:289,313,367,223,241`）。应用层配合「insert 撞键即视为已存在」的写法（`PayMchNotifyService.java:91-96`）。
2. **状态机 CAS 更新代替版本号**：所有状态流转写成 `UPDATE ... WHERE pay_order_id = ? AND state = 前置状态`，返回影响行数决定成败——并发回调只有一个能赢（`jeepay-service/.../impl/PayOrderService.java:61-105`，updateInit2Ing / updateIng2Success / updateIng2Close / updateInit2Close / updateIng2Fail 五条显式路径）。
3. **热表瘦行、大报文分离**：订单四类原始报文放 `t_order_snapshot`（8 个 TEXT 列），`t_pay_order` 保持无 TEXT 列（`docs/sql/init.sql:251-294` vs :319-336）——InnoDB 行内不膨胀，缓冲池命中率高（判断：效果推断，未见实测数据）。
4. **通知重试走 MQ 延迟队列，DB 只存状态与计数**：递增延迟（30s × 次数）由 MQ 实现，`t_mch_notify_record` 每次只更新 `notify_count`/`state`/`res_result`（`PayOrderMchNotifyMQReceiver.java:79-110`）；「第一次通知成功顺带更新订单 `notify_state`」（:87-90）。
5. **不用外键约束**：23 张表全部只有唯一键与普通索引，无 FOREIGN KEY（`docs/sql/init.sql` 全文无 REFERENCES）——跨表一致性靠 service 层保证（判断：互联网 MySQL 常见取舍，减少锁与级联意外，代价是孤儿行风险）。
6. **主键/唯一键用业务编号（雪花+前缀）**：订单号 `P/R/M/T/D` 前缀 + MyBatis-Plus 雪花 ID（`jeepay-core/.../utils/SeqKit.java:38-58`），趋势递增但不含自暴露的自增值；`t_mch_division_receiver` 等表用 `AUTO_INCREMENT=800001` 预跳号段区分 ID 语义（`docs/sql/init.sql:446`）。
7. **金额与费率的存储精度分离**：金额一律 BIGINT「分」，比例/费率 DECIMAL(20,6)（`docs/sql/init.sql:261-263,237`）；TIMESTAMP(3) 毫秒级时间戳（全库 DDL 默认值）。
8. **时间范围查询的窄索引**：三张订单表只建 `INDEX(created_at)` 一个二级索引（`docs/sql/init.sql:290,403`；退款表未建，:338-371），其余查询全靠主键与唯一键——索引面刻意收窄，写放大低（判断：从 DDL 读出的取舍，读侧复杂查询依赖创建时间过滤）。

共读到 8 条有出处的手法（第 3、8 条的效果判断部分已标注）。

## 可迁移的建模模式

| 模式 | 这个项目怎么做 | 在哪个文件 | 照搬时要注意 |
| --- | --- | --- | --- |
| 幂等与去重 | 五个业务唯一键覆盖下单/退款/通知/渠道路由的防重，应用层撞键即认定已存在 | `docs/sql/init.sql:289,313,367,223,241`；`PayMchNotifyService.java:91-96` | 唯一键列必须「业务上真正不可变」；商户号+订单号的组合要防止商户号本身被复用（判断） |
| 状态机（乐观锁 CAS） | 状态流转写成 `UPDATE ... WHERE state=前置值`，影响行数判成败，不设 version 列 | `jeepay-service/.../impl/PayOrderService.java:61-105` | 只适用于「前置状态唯一确定」的线性状态机；需要记录谁改的就另加审计列 |
| 多租户隔离 | `mch_no`（+可空 `isv_no`）贯穿全部订单与配置表，数据归属在查询层拼接 | `docs/sql/init.sql:251-294` 等 | 没有数据库层行级隔离，漏拼 `mch_no` 条件即越权；适合单库规模，租户多了要配分片 |
| JSON 灵活字段 | 渠道参数/表单定义/风控配置/支付方式数组四处用 JSON 或 JSON 字符串列 | `docs/sql/init.sql:196,217,238`（way_codes/if_params/risk_config） | 密钥类 JSON 列要配脱敏展示与加密存储（`patch.sql:26` 提到脱敏标注，加密细节未读到） |
| 权限与 ACL | 标准 RBAC：权限表存菜单树（`pid` 自层级），用户-角色-权限两张纯关联表，`belong_info_id` 做数据归属 | `docs/sql/init.sql:7-66` | 权限 ID 是带语义的字符串（ENT_模块_操作），重命名会破坏已有角色数据（判断） |
| 身份与凭据映射 | 用户表与认证表分离：`identity_type`+`identifier`+`credential`+`salt` 支持一用户多登录方式 | `docs/sql/init.sql:67-79` | identifier 应配 (user_id, identity_type) 唯一约束防重复绑定（DDL 未建，见未核实） |
| 任务与队列 | 「通知商户」建模为带次数上限与状态的任务行，重试节奏交给 MQ 延迟消息 | `t_mch_notify_record`（`init.sql:296-317`）+ `PayOrderMchNotifyMQReceiver.java:58-110` | MQ 不可用时任务会滞留通知中状态，需要兜底扫描（未读到扫描实现） |
| 审计与历史版本 | 操作日志表（请求响应全存 TEXT）+ 订单报文快照表 + 分账记录冗余订单/账号快照列 | `docs/sql/init.sql:104-119,319-336,448-481` | 三层都是「只增不改」，要配保留期清理策略（未读到清理任务） |
| 计数器与反范式 | 退款聚合（次数/金额/状态）与费率快照冗余进订单行；分账明细冗余订单与账号上下文 | `docs/sql/init.sql:275-279,458-474` | 冗余列必须与源表同事务更新；本项目靠 service 层顺序写保证（判断） |
| 层级树 | 权限菜单树用邻接表（pid + 排序列），复合主键带 sys_type 双平台各一棵 | `docs/sql/init.sql:9-19`；种子数据 `init.sql:479` 起 | 邻接表取整棵树要多次查询或递归 CTE（判断：未见递归 SQL）；ent_id 语义化命名不可重命名 |
| 账本与流水 | 分账逐笔记账：状态 0-3、双批次号（系统/渠道）、金额与接收者快照齐全 | `docs/sql/init.sql:448-481` | 明细行冗余了上下文，上游状态回改要整行更新；对账查询缺二级索引（见未核实） |

## 来源

- [oss] jeequan/jeepay @ `e1ac908`，LGPL-3.0（快照 `LICENSE:1-3`；源码文件头同声明 `jeepay-core/src/main/java/com/jeequan/jeepay/core/utils/SeqKit.java:4`）。快照经 GitHub tarball 获取，只读。文中 `路径:行号` 相对快照根目录，仅对本 commit 有效。建表脚本 `docs/sql/init.sql`；service 层 `jeepay-service/src/main/java/com/jeequan/jeepay/service/impl/`；网关侧 `jeepay-payment/src/main/java/com/jeequan/jeepay/pay/`；ID 生成 `jeepay-core/src/main/java/com/jeequan/jeepay/core/utils/SeqKit.java`。

## 未核实

- star 数（6.6k）来自任务说明，未在快照内验证。
- `t_sys_user_auth` 的 `(user_id, identity_type)` 或 `(identity_type, identifier)` 唯一性约束：DDL 未见（`docs/sql/init.sql:67-79`），防重复绑定可能靠应用层，未读相关 service 代码。
- `if_params` 渠道参数的加密存储方式：`patch.sql:26` 附近注释提到「是否为脱敏数据」，加密实现未读。
- 退款/分账明细按 `pay_order_id`、批次号查询是否有二级索引：DDL 未建，运行时是否有慢查询治理未读到。
- RocketMQ 不可用时的通知兜底扫描任务：未读到实现。
- 菜单树组装与按钮级鉴权的实现位置（manager/merchant 模块的权限过滤代码未读）。
- 实际部署的表规模与查询耗时数据：纯代码仓库，无运行数据。
