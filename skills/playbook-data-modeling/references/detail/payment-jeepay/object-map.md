# Jeepay 领域对象全景

> 基线：jeequan/jeepay @ `e1ac908`（LGPL-3.0，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

- **口径**：统计 jeequan/jeepay @ `e1ac908` 快照中项目自己建的全部业务表。数法：`grep -c "CREATE TABLE" docs/sql/init.sql` = **23 张**；`docs/sql/patch.sql` 中另有 4 条 CREATE TABLE（t_transfer_order、t_mch_division_receiver_group、t_mch_division_receiver、t_pay_order_division_record，`patch.sql:52,121,135,161`）是历史版本增量补入的同一批表，已合入 init.sql，不重复计数。无框架级会话/缓存表（登录态在应用层）。
- **schema 定义在哪**：全量 DDL 与种子数据 `docs/sql/init.sql`（778 行，23 张表 + RBAC 菜单/配置 INSERT）；版本间增量 `docs/sql/patch.sql`；实体 `jeepay-core/src/main/java/com/jeequan/jeepay/core/entity/`，mapper 与 service 在 `jeepay-service/src/main/java/com/jeequan/jeepay/service/`。

## 交易订单（5 张）

支付系统的核心：三类订单（支付、退款、转账）共享同一套形态——业务编号主键（雪花 ID + 类型前缀）、`(mch_no, mch_order_no)` 幂等唯一键、`state` 状态机列；订单表瘦行无 TEXT，原始报文拆进一对一的 `t_order_snapshot`；「通知商户」不做成订单字段而是独立的通知任务表。要小心：全库无外键约束，跨表一致靠 service 层。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/orders.md](schema/orders.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `t_pay_order` | 支付订单全生命周期 | PK `pay_order_id`；`UNIQUE (mch_no, mch_order_no)`；`INDEX(created_at)` | 费率/手续费/商户名快照入单；退款聚合列冗余；分账模式与进度列化 | 是 |
| `t_refund_order` | 退款任务 | PK `refund_order_id`；`UNIQUE (mch_no, mch_refund_no)` | 双金额列保留原单金额快照；失效即置「任务关闭」状态 | 是 |
| `t_transfer_order` | 转账/出金订单 | PK `transfer_id`；`UNIQUE (mch_no, mch_order_no)`；`INDEX(created_at)` | 渠道确认数据包（TEXT）直接落库作出金凭证 | 是 |
| `t_order_snapshot` | 订单四方向报文 | PK `(order_id, order_type)`，与订单一对一 | 热表瘦行、冷报文分表；支付/退款共用一张快照表 | 是 |
| `t_mch_notify_record` | 商户通知任务 | `UNIQUE (order_id, order_type)`；`notify_count_limit` default 6 | 通知是可重试任务：次数、上限、状态三列 + MQ 延迟重试 | 是 |

## 商户与服务商（3 张）

多租户主体三层：服务商（isv）→ 商户（mch）→ 应用（app，密钥与回调挂靠单位）。特约商户通过 `t_mch_info.type=2` + 可空 `isv_no` 归属服务商；一笔订单的 `mch_no`+`isv_no` 双维度由此而来。业务编号直接做主键，`app_secret` 存应用私钥。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/merchants.md](schema/merchants.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `t_mch_info` | 商户档案 | PK `mch_no`（业务编号即主键）；`type` 1 普通/2 特约 + 可空 `isv_no` | 特约/普通两模式并存的表达；`init_user_id` 记初始登录用户 | 是 |
| `t_mch_app` | 商户应用（凭据单位） | PK `app_id`；`app_secret` VARCHAR(128) | 一商户多应用，签名验签按应用隔离 | 是 |
| `t_isv_info` | 服务商档案 | PK `isv_no` | 与商户表同构（含 `created_uid/by` 审计列） | 是（并入商户小节） |

## 渠道与路由（4 张）

一次支付从「支付方式」到「真实渠道接口」的路由链：`t_pay_way`（面向商户的方式字典）→ `t_mch_pay_passage`（应用级可用通道+费率+风控）→ `t_pay_interface_define`（渠道能力定义与配置表单 JSON 描述）→ `t_pay_interface_config`（某主体在某渠道下的真实参数）。最有代表性的是 `t_pay_interface_config` 的 `(info_type, info_id, if_code)` 三态多态关联。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/channels.md](schema/channels.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `t_pay_way` | 支付方式字典 | PK `way_code` | 面向商户的「菜单项」，与渠道解耦 | 是（并入路由小节） |
| `t_pay_interface_define` | 渠道接口定义 | PK `if_code`；`way_codes` JSON 数组 | 配置表单的 JSON 描述与参数值分表存放；`is_mch_mode/is_isv_mode` 声明支持模式 | 是（并入路由小节） |
| `t_pay_interface_config` | 主体×渠道的真实参数 | `UNIQUE (info_type, info_id, if_code)`；`if_params` VARCHAR(4096) | 三态多态：1 服务商/2 商户/3 应用，`info_id` 无真实外键靠应用层 | 是 |
| `t_mch_pay_passage` | 应用级通道与费率 | `UNIQUE (app_id, if_code, way_code)`；`risk_config` JSON | 同方式仅一条通道；DDL 里「轮询表」注释是未建表的扩展点 | 是（并入路由小节） |

## 分账（3 张）

订单成功后按比例分账：接收者先与上游渠道绑定（绑定结果落库），再按组配置到订单，逐笔生成分账明细。明细表冗余了订单与接收者的全部快照上下文，对账不依赖 join。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/division.md](schema/division.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `t_mch_division_receiver_group` | 分账接收组 | PK `receiver_group_id` AUTO_INCREMENT=100001；`auto_division_flag` | 「自动分账用哪个组」用标志位而非单独配置行 | 是（并入分账小节） |
| `t_mch_division_receiver` | 接收者绑定 | PK `receiver_id` AUTO_INCREMENT=800001；`channel_bind_result` TEXT | 与上游的绑定关系状态落库；`relation_type` 参照微信语义 | 是（并入分账小节） |
| `t_pay_order_division_record` | 逐笔分账明细 | PK `record_id`；`state` 0-3；双批次号列 | 订单与接收者快照列冗余（DDL 注释即「账号快照》」） | 是 |

## 系统与权限（8 张）

运营平台（MGR）与商户中心（MCH）共用的 RBAC 与配置：权限表是带 `pid` 的菜单树（种子数据即整棵菜单），用户-角色-权限两张纯关联表；用户表 `sys_type` 隔离两个平台；认证表支持一用户多登录方式；系统配置是 KV 表；操作日志存请求响应全文。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/system-rbac.md](schema/system-rbac.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `t_sys_entitlement` | 权限/菜单树 | PK `(ent_id, sys_type)`；`pid` 父 ID + `ent_sort` 排序 | 权限 ID 是语义字符串（ENT_模块_操作）；ML/MO/PB 区分菜单层级 | 是 |
| `t_sys_role` | 角色 | PK `role_id`；`belong_info_id` 归属商户或平台 | 角色也带租户归属（0=平台） | 是（并入权限小节） |
| `t_sys_role_ent_rela` | 角色↔权限 | PK `(role_id, ent_id)` | 纯关联表，无业务列 | 否（常规） |
| `t_sys_user` | 后台用户 | PK 自增；`UNIQUE(sys_type, login_username/telphone/user_no)` 三组 | 一表两平台靠 `sys_type` 隔离；`is_admin` 超管短路 | 是 |
| `t_sys_user_auth` | 多方式认证凭据 | PK `auth_id`；`identity_type`+`identifier`+`credential`+`salt` | 身份与凭据映射标准形态；组合唯一键未建（见卡片未核实） | 是 |
| `t_sys_user_role_rela` | 用户↔角色 | PK `(user_id, role_id)` | 纯关联表 | 否（常规） |
| `t_sys_config` | 系统 KV 配置 | PK `config_key`；`group_key` 分组 | 配置项连「表单控件类型」都入库（text/textarea/switch） | 否（常规，卡片提及） |
| `t_sys_log` | 操作日志 | PK 自增；`opt_req_param`/`opt_res_info` TEXT | 请求响应全文入库，只增不改，需自配保留期 | 否（常规，卡片提及） |

## 来源

- [oss] jeequan/jeepay @ `e1ac908`，LGPL-3.0（快照 `LICENSE:1-3`）。快照经 GitHub tarball 获取，只读。表中 `路径:行号` 相对快照根目录，仅对本 commit 有效；逐列细节见 `cards/payment-jeepay.md` 与 `docs/sql/init.sql`。

## 未核实

- `t_sys_user_auth` 防重复绑定的唯一约束在应用层如何保证（DDL 未建组合唯一键）。
- `if_params` 的加密存储实现（注释只提到脱敏标注）。
- 「轮询表」（`init.sql:252-253` 注释）的规划用途与是否在别处实现。
- 各表运行时行数量级与查询耗时：纯代码仓库，无运行数据。
