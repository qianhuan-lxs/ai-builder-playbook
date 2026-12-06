<!-- 本文件由 scripts/build-pattern-index.mjs 生成，不要手改；修改卡片后重新运行 -->

# 跨项目对照：同一类建模问题，不同行业怎么解

本文件汇总行业数据建模库每张卡片「可迁移的建模模式」一节的结论。读法：先在「项目 × 模式」里找到你关心的模式，再到对应小节比较各项目的一句话做法，点进卡片看逐列的设计意图和证据。

判断：同一个问题出现多种解法时，差别通常来自规模、数据量、团队历史或数据库能力，而不是谁对谁错。借之前先确认对方的约束在自己的场景里是否成立。

## 项目 × 模式

| 项目 | 行业 | 许可证 | 用到的模式 |
| --- | --- | --- | --- |
| [LiteLLM](cards/ai-gateway-litellm.md) | LLM 网关 / AI 基础设施（API 网关、计量计费、多租户配额） | 双许可：主仓库为 MIT（Copyright 2023 Berri AI），但 `litellm… | [审计与历史版本](#审计与历史版本)、[账本与流水](#账本与流水)、[计数器与反范式](#计数器与反范式)、[分区与分表](#分区与分表)、[预聚合](#预聚合)、[权限与 ACL](#权限与-acl)、[身份与凭据映射](#身份与凭据映射)、[缓存与一致性](#缓存与一致性)、[限流与配额](#限流与配额) |
| [Dify](cards/ai-platform-dify.md) | AI 应用平台 / LLM 应用开发平台（多租户 SaaS 形态） | 修改版 Apache 2.0：附加两条限制——(1a) 未经书面授权不得用源码运营多租户环境（一… | [多租户隔离](#多租户隔离)、[软删除](#软删除)、[幂等与去重](#幂等与去重)、[审计与历史版本](#审计与历史版本)、[JSON 灵活字段](#json-灵活字段)、[计数器与反范式](#计数器与反范式)、[身份与凭据映射](#身份与凭据映射)、[租户内业务编号](#租户内业务编号)、[任务与队列](#任务与队列)、[限流与配额](#限流与配额) |
| [open-ai-canvas](cards/ai-workbench-open-ai-canvas.md) | AI 创作工作台（画布、模型渠道中转、积分计费、云端 Agent、异步任务） | MIT [1] | [多租户隔离](#多租户隔离)、[软删除](#软删除)、[乐观锁](#乐观锁)、[悲观锁](#悲观锁)、[幂等与去重](#幂等与去重)、[审计与历史版本](#审计与历史版本)、[JSON 灵活字段](#json-灵活字段)、[状态机](#状态机)、[账本与流水](#账本与流水)、[计数器与反范式](#计数器与反范式)、[权限与 ACL](#权限与-acl)、[身份与凭据映射](#身份与凭据映射)、[租户内业务编号](#租户内业务编号)、[任务与队列](#任务与队列)、[缓存与一致性](#缓存与一致性)、[通用附件与引用](#通用附件与引用)、[限流与配额](#限流与配额)、[其他](#其他) |
| [Matomo](cards/analytics-matomo.md) | 网站统计分析（Web Analytics，自托管） | GPL-3.0：`LICENSE` 文件全文为「GNU GENERAL PUBLIC LICEN… | [幂等与去重](#幂等与去重)、[计数器与反范式](#计数器与反范式)、[分区与分表](#分区与分表)、[预聚合](#预聚合)、[权限与 ACL](#权限与-acl)、[身份与凭据映射](#身份与凭据映射)、[租户内业务编号](#租户内业务编号)、[任务与队列](#任务与队列)、[缓存与一致性](#缓存与一致性)、[其他](#其他) |
| [Kill Bill](cards/billing-killbill.md) | 订阅计费与支付（SaaS 订阅、用量计费、发票、催收、多网关支付） | Apache License 2.0 | [多租户隔离](#多租户隔离)、[幂等与去重](#幂等与去重)、[审计与历史版本](#审计与历史版本)、[自定义字段（EAV）](#自定义字段-eav-)、[状态机](#状态机)、[账本与流水](#账本与流水)、[身份与凭据映射](#身份与凭据映射)、[任务与队列](#任务与队列)、[其他](#其他) |
| [Ghost](cards/cms-ghost.md) | 内容平台 / 独立出版（CMS、Newsletter、会员付费） | MIT | [幂等与去重](#幂等与去重)、[审计与历史版本](#审计与历史版本)、[层级树](#层级树)、[自定义字段（EAV）](#自定义字段-eav-)、[状态机](#状态机)、[账本与流水](#账本与流水)、[计数器与反范式](#计数器与反范式)、[权限与 ACL](#权限与-acl)、[身份与凭据映射](#身份与凭据映射)、[任务与队列](#任务与队列)、[限流与配额](#限流与配额)、[其他](#其他) |
| [mall](cards/ecommerce-mall.md) | 电商（商品、订单、营销、会员、后台权限、内容） | Apache License 2.0 | [软删除](#软删除)、[自定义字段（EAV）](#自定义字段-eav-)、[JSON 灵活字段](#json-灵活字段)、[状态机](#状态机)、[账本与流水](#账本与流水)、[计数器与反范式](#计数器与反范式)、[权限与 ACL](#权限与-acl)、[其他](#其他) |
| [Saleor](cards/ecommerce-saleor.md) | 电商平台（headless commerce，面向多渠道多市场商户） | BSD-3-Clause：`LICENSE` 文件第 1-3 行为「BSD 3-Clause L… | [悲观锁](#悲观锁)、[幂等与去重](#幂等与去重)、[审计与历史版本](#审计与历史版本)、[层级树](#层级树)、[自定义字段（EAV）](#自定义字段-eav-)、[JSON 灵活字段](#json-灵活字段)、[状态机](#状态机)、[计数器与反范式](#计数器与反范式)、[身份与凭据映射](#身份与凭据映射)、[租户内业务编号](#租户内业务编号)、[任务与队列](#任务与队列)、[其他](#其他) |
| [Nakama](cards/game-nakama.md) | 游戏服务器 / 实时多人游戏后端（BaaS） | Apache-2.0 | [软删除](#软删除)、[乐观锁](#乐观锁)、[悲观锁](#悲观锁)、[幂等与去重](#幂等与去重)、[JSON 灵活字段](#json-灵活字段)、[状态机](#状态机)、[账本与流水](#账本与流水)、[计数器与反范式](#计数器与反范式)、[分区与分表](#分区与分表)、[权限与 ACL](#权限与-acl)、[身份与凭据映射](#身份与凭据映射)、[其他](#其他) |
| [OpenMRS](cards/health-openmrs.md) | 医疗信息系统（EMR：病人档案、就诊、观测、医嘱、临床程序） | MPL-2.0（Mozilla Public License 2.0） [1] | [软删除](#软删除)、[审计与历史版本](#审计与历史版本)、[自定义字段（EAV）](#自定义字段-eav-)、[状态机](#状态机)、[权限与 ACL](#权限与-acl)、[身份与凭据映射](#身份与凭据映射)、[任务与队列](#任务与队列) |
| [Zulip](cards/im-zulip.md) | 即时通讯 / 团队协作（话题式组织聊天） | Apache-2.0 | [多租户隔离](#多租户隔离)、[软删除](#软删除)、[悲观锁](#悲观锁)、[幂等与去重](#幂等与去重)、[审计与历史版本](#审计与历史版本)、[计数器与反范式](#计数器与反范式)、[权限与 ACL](#权限与-acl)、[缓存与一致性](#缓存与一致性) |
| [InvenTree](cards/inventory-inventree.md) | 库存管理 / 制造（物料目录、仓储、采购销售、生产工单） | MIT | [悲观锁](#悲观锁)、[幂等与去重](#幂等与去重)、[审计与历史版本](#审计与历史版本)、[层级树](#层级树)、[自定义字段（EAV）](#自定义字段-eav-)、[JSON 灵活字段](#json-灵活字段)、[状态机](#状态机)、[账本与流水](#账本与流水)、[计数器与反范式](#计数器与反范式)、[预聚合](#预聚合)、[权限与 ACL](#权限与-acl)、[身份与凭据映射](#身份与凭据映射)、[租户内业务编号](#租户内业务编号)、[通用附件与引用](#通用附件与引用) |
| [Jeepay](cards/payment-jeepay.md) | 支付 / 聚合支付网关（第三方支付通道对接） | LGPL-3.0 | [多租户隔离](#多租户隔离)、[乐观锁](#乐观锁)、[幂等与去重](#幂等与去重)、[审计与历史版本](#审计与历史版本)、[层级树](#层级树)、[JSON 灵活字段](#json-灵活字段)、[账本与流水](#账本与流水)、[计数器与反范式](#计数器与反范式)、[权限与 ACL](#权限与-acl)、[身份与凭据映射](#身份与凭据映射)、[任务与队列](#任务与队列) |
| [Immich](cards/photos-immich.md) | 照片/视频管理（自托管相册、时间线、人脸聚类、地理检索） | AGPL-3.0 [1] | [软删除](#软删除)、[幂等与去重](#幂等与去重)、[审计与历史版本](#审计与历史版本)、[层级树](#层级树)、[JSON 灵活字段](#json-灵活字段)、[计数器与反范式](#计数器与反范式)、[地理与搜索索引](#地理与搜索索引) |
| [Redmine](cards/pm-redmine.md) | 项目管理 / 缺陷与工单跟踪 | GPL-2.0-or-later | [软删除](#软删除)、[乐观锁](#乐观锁)、[幂等与去重](#幂等与去重)、[审计与历史版本](#审计与历史版本)、[层级树](#层级树)、[自定义字段（EAV）](#自定义字段-eav-)、[状态机](#状态机)、[计数器与反范式](#计数器与反范式)、[权限与 ACL](#权限与-acl)、[身份与凭据映射](#身份与凭据映射)、[缓存与一致性](#缓存与一致性)、[通用附件与引用](#通用附件与引用) |
| [Shlink](cards/shortlink-shlink.md) | 短链 / 链接管理服务 | MIT | [悲观锁](#悲观锁)、[JSON 灵活字段](#json-灵活字段)、[状态机](#状态机)、[账本与流水](#账本与流水)、[计数器与反范式](#计数器与反范式)、[预聚合](#预聚合)、[身份与凭据映射](#身份与凭据映射)、[租户内业务编号](#租户内业务编号)、[其他](#其他) |
| [Chatwoot](cards/support-chatwoot.md) | 客服工作台 / 支持 SaaS（多渠道收件箱、工单式会话、自动化） | 双许可：主体为 MIT Expat，`enterprise/` 目录内容为专有 Enterpri… | [多租户隔离](#多租户隔离)、[幂等与去重](#幂等与去重)、[审计与历史版本](#审计与历史版本)、[自定义字段（EAV）](#自定义字段-eav-)、[JSON 灵活字段](#json-灵活字段)、[状态机](#状态机)、[计数器与反范式](#计数器与反范式)、[预聚合](#预聚合)、[权限与 ACL](#权限与-acl)、[身份与凭据映射](#身份与凭据映射)、[租户内业务编号](#租户内业务编号)、[任务与队列](#任务与队列)、[通用附件与引用](#通用附件与引用)、[限流与配额](#限流与配额)、[地理与搜索索引](#地理与搜索索引) |

## 多租户隔离

| 项目 | 一句话 | 本项目证据 |
| --- | --- | --- |
| [Dify](cards/ai-platform-dify.md) | 资源行内联 tenant_id；成员与角色放关系行；密钥体系以租户为根 | `api/models/account.py:214-239`；`api/libs/rsa.py:65-81` |
| [open-ai-canvas](cards/ai-workbench-open-ai-canvas.md) | 个人内容归属键是账号 ID，团队内容是 `t:<teamId>` 内容键；团队从零开始不搬个人数据 | `backend/internal/model/models_team.go:8-10`；`docs/content/docs/backend/backend-database.mdx:77` |
| [Kill Bill](cards/billing-killbill.md) | 每行冗余 tenant_record_id（+account_record_id）且索引租户打头；业务方键 external_key 租户内唯一 | `account/ddl.sql:33,37,43`、payments 唯一键 `payment/ddl.sql:123`、usage tracking_id `usage/ddl.sql:22` |
| [Zulip](cards/im-zulip.md) | 大表上冗余 `realm_id`，让租户内查询与未来分片都不 join 租户表 | `Message.realm` 注释明说是为索引与分片（`zerver/models/messages.py:33-38`）；`UserPresence.realm` 同理（`zerver/models/presence.py:28-30`） |
| [Jeepay](cards/payment-jeepay.md) | `mch_no`（+可空 `isv_no`）贯穿全部订单与配置表，数据归属在查询层拼接 | `docs/sql/init.sql:251-294` 等 |
| [Chatwoot](cards/support-chatwoot.md) | 每表带 account_id，唯一性与索引都以 account_id 为前缀列 | conversations `(account_id,display_id)` 唯一（`db/schema.rb:1074`）、contacts `(email,account_id)` 唯一（`db/schema.rb:882`）、全库索引几乎都以 account_id 打头 |

## 软删除

| 项目 | 一句话 | 本项目证据 |
| --- | --- | --- |
| [Dify](cards/ai-platform-dify.md) | 布尔列 + 按查询方向设计的部分索引，活跃与回收站各走各的索引 | `api/models/model.py:1135-1156` |
| [open-ai-canvas](cards/ai-workbench-open-ai-canvas.md) | GORM DeletedAt + 唯一索引带 `WHERE deleted_at IS NULL`，软删后同名可重建 | `backend/internal/model/models_channel.go:45-46`；`backend/internal/database/schema.go:214-217` |
| [mall](cards/ecommerce-mall.md) | delete_status 标记删除；库存拆 stock/lock_stock 两字段表达预留-成交-释放三阶段 | oms_order.delete_status（`document/sql/mall.sql:482`）、pms_product.delete_status（`document/sql/mall.sql:1094`）、pms_sku_stock.stock/lock_stock（`document/sql/mall.sql:1665,1670`） |
| [Nakama](cards/game-nakama.md) | 用「时间戳等于 epoch 默认值」表达未删除：users/groups 的 disable_time，群列表按 disable_time 过滤排序 | `initial_schema.sql:42,193,195-196` |
| [OpenMRS](cards/health-openmrs.md) | 全库统一 voided（业务）/retired（字典）四件套：标记+操作人+时间+原因，级联失效语义写进接口注释 | `snap.xml:2486-2491`、:2609-2614；`Voidable.java:16-21` |
| [Zulip](cards/im-zulip.md) | 退订/停用不删行保个性化状态；真删除是停用的不可逆子集 | `Subscription.active=False`（`streams.py:380-385`）；`UserProfile.is_active`/`is_deleted`（`users.py:573-578`） |
| [Immich](cards/photos-immich.md) | 业务删除置 `deletedAt`，配部分索引把「未删除」变成可索引谓词 | `asset.table.ts:129-130` + `asset.table.ts:68-72` |
| [Redmine](cards/pm-redmine.md) | 不设统一 deleted_at：项目用 status 归档，用户用 status 停用，枚举用 active 布尔 | `db/migrate/051_add_project_status.rb:3`；`db/migrate/20090401231134_add_active_field_to_enumerations.rb:3` |

## 乐观锁

| 项目 | 一句话 | 本项目证据 |
| --- | --- | --- |
| [open-ai-canvas](cards/ai-workbench-open-ai-canvas.md) | 账户 `version`、Agent 执行与 MCP 连接 `revision`、画布 `revision`，全部条件更新（CAS） | `backend/internal/model/models_finance.go:17`；`backend/internal/model/cloud_agent.go:10`；`backend/internal/model/models_project.go:394` |
| [Nakama](cards/game-nakama.md) | KV 对象存 md5 版本列，写删都带 `version = ?` 条件，0 行受影响即冲突；BEST 算子的 filterSQL 也是「条件不满足即零行」的乐观更新变体 | `initial_schema.sql:97`；`server/core_storage.go:75-76,871-885`；`core_leaderboard.go:470-493` |
| [Jeepay](cards/payment-jeepay.md) | 状态流转写成 `UPDATE ... WHERE state=前置值`，影响行数判成败，不设 version 列 | `jeepay-service/.../impl/PayOrderService.java:61-105` |
| [Redmine](cards/pm-redmine.md) | 标准约定列 lock_version + 框架集成 + 对过期删除的应用层容忍 | `db/migrate/001_setup.rb:134`；`app/models/issue.rb:269-271` |

## 悲观锁

| 项目 | 一句话 | 本项目证据 |
| --- | --- | --- |
| [open-ai-canvas](cards/ai-workbench-open-ai-canvas.md) | PG 任务领取 `FOR UPDATE SKIP LOCKED` 跳过竞争行；迁移全程 advisory 事务锁；账号级事务 advisory lock 保护计费预留 | `backend/internal/repository/repository_tasks.go:68-70`；`backend/internal/database/migrations.go:38,1382-1386` |
| [Saleor](cards/ecommerce-saleor.md) | select_for_update 包住结账关键写，低价值大字段拆旁路表避锁 | saleor/checkout/models.py:343-366、:534-538 |
| [Nakama](cards/game-nakama.md) | 批量钱包变更一次性 `FOR UPDATE` 锁定多用户行，按 ID 排序防死锁 | `server/core_wallet.go:124,220-224` |
| [Zulip](cards/im-zulip.md) | 高并发扇出写全部 ON CONFLICT 兜底；批量更新前按固定顺序加行锁 | `ON CONFLICT DO NOTHING` + 唯一键（`user_message.py:73-83`）；flags 批量更新按 message_id 排序 FOR UPDATE（`messages.py:658-677`） |
| [InvenTree](cards/inventory-inventree.md) | 序列号创建 select_for_update 锁变体树（或设置行）后再校验，DB 唯一约束只兜底单 Part 内唯一 | `stock/models.py:792-849, 522-529` |
| [Shlink](cards/shortlink-shlink.md) | 创建唯一资源前以写锁执行存在性检查，锁住「检查→插入」窗口 | `module/Core/src/ShortUrl/Repository/ShortUrlRepository.php:104-106` |

## 幂等与去重

| 项目 | 一句话 | 本项目证据 |
| --- | --- | --- |
| [Dify](cards/ai-platform-dify.md) | embedding 按「模型+内容哈希+供应商」唯一键去重；服务密钥生成时查重重试 | `api/models/dataset.py:716`；`api/models/model.py:2246-2252` |
| [open-ai-canvas](cards/ai-workbench-open-ai-canvas.md) | 账单 `(user_id, idempotency_key)` 唯一、提案项 `(run_id, item_key)` 唯一、上传 `(user_id, upload_key)` 唯一、团队划拨三元组唯一；MCP 外部调用的回执 ID 由「用户 + 运行 + 调用」哈希得出，`INSERT … ON CONFLICT DO NOTHING` 先占位再触网，结果不确定不自动重发 | `backend/internal/model/models_finance.go:54-61`；`backend/internal/model/models_creation.go:30-41`；`backend/internal/database/migrations.go:1209-1222`；`backend/internal/model/team_wallet.go:63-69`；`backend/internal/integrations/mcp/execution.go:223-229`；`backend/internal/repository/mcp.go:228-241` |
| [Matomo](cards/analytics-matomo.md) | 唯一键 + INSERT IGNORE 把重复请求挡在数据库层；长字符串维度存字典表、哈希列做等值索引 | 订单唯一键（core/Db/Schema/Mysql.php:264）、INSERT IGNORE 写入（core/Tracker/Model.php:61、157）；log_action 的 (type, hash) 先查后插（core/Db/Schema/Mysql.php:199-208；core/Tracker/TableLogAction.php:122-166） |
| [Kill Bill](cards/billing-killbill.md) | 每行冗余 tenant_record_id（+account_record_id）且索引租户打头；业务方键 external_key 租户内唯一 | `account/ddl.sql:33,37,43`、payments 唯一键 `payment/ddl.sql:123`、usage tracking_id `usage/ddl.sql:22` |
| [Ghost](cards/cms-ghost.md) | 任务表带状态机与队列序号；事件外发走 outbox；令牌用计数列防重放 | jobs 表 `queue_entry`（`schema.ts:2239-2255`）、outbox retry_count + 复合索引（`schema.ts:2423-2440`）、tokens.used_count（`schema.ts:2095`） |
| [Saleor](cards/ecommerce-saleor.md) | 幂等键唯一约束 + 防重列 + 旧 ID 映射列 | saleor/payment/models.py:216-221、:283-288；saleor/checkout/models.py:300-303、:442；saleor/discount/models.py:372 |
| [Nakama](cards/game-nakama.md) | 渠道交易号/榜单唯一键两类自然键做主键或唯一约束，重放天然被拒（迁移史里的收据表还曾用收据全文 TEXT 做主键，后被 `purchase` 取代） | `20210416090601-purchase.sql`（transaction_id 主键）；`initial_schema.sql:155`；`20201005180855-console.sql:32-45`（旧收据表） |
| [Zulip](cards/im-zulip.md) | 高并发扇出写全部 ON CONFLICT 兜底；批量更新前按固定顺序加行锁 | `ON CONFLICT DO NOTHING` + 唯一键（`user_message.py:73-83`）；flags 批量更新按 message_id 排序 FOR UPDATE（`messages.py:658-677`） |
| [InvenTree](cards/inventory-inventree.md) | 十余个业务唯一约束（料号三元组、BOM 行、货源 SKU、价格阶梯数量、收藏、发货单号） | `part/models.py:554-556`；`build/models.py:2251-2252`；`company/models.py:1109-1110` |
| [Jeepay](cards/payment-jeepay.md) | 五个业务唯一键覆盖下单/退款/通知/渠道路由的防重，应用层撞键即认定已存在 | `docs/sql/init.sql:289,313,367,223,241`；`PayMchNotifyService.java:91-96` |
| [Immich](cards/photos-immich.md) | 同一性用内容哈希而非业务 ID 判定，去重范围用部分唯一索引圈定 | `asset.table.ts:37-48` 两条 checksum 部分唯一索引 + `asset.repository.ts:693-698` 上传查重 |
| [Redmine](cards/pm-redmine.md) | 外部数据（提交、点赞、令牌、成员）用唯一复合索引兜底重复投递 | `db/migrate/034_create_changesets.rb:10`；`db/migrate/20250423065135_create_reactions.rb` |
| [Chatwoot](cards/support-chatwoot.md) | 规则执行、投放去重用唯一索引兜底；会话/消息状态用整型枚举 | automation_rule_pending_executions 的 episode 唯一键（`db/schema.rb:307`）、conversation_outcomes 的互斥部分唯一索引（`db/schema.rb:1024-1025`）、conversations.status/messages.message_type 整型枚举 |

## 审计与历史版本

| 项目 | 一句话 | 本项目证据 |
| --- | --- | --- |
| [LiteLLM](cards/ai-gateway-litellm.md) | 管理面 before/after 双 JSON 单表审计；删除走整行复制影子表；key 轮换留宽限期表 | `schema.prisma:1096-1106,817-882,804-815` |
| [Dify](cards/ai-platform-dify.md) | 「草稿行 + 不可变版本行 + 运行时冻结拷贝」三层；操作日志独立成表 | `api/models/workflow.py:184-186,870-872`；`api/models/model.py:2012-2036` |
| [open-ai-canvas](cards/ai-workbench-open-ai-canvas.md) | 前台模型不可变 revision、路由尝试逐行留痕、管理员审计 append-only、技能两个「管理员改过」时间戳 | `backend/internal/model/models_logical_model.go:46-85`；`backend/internal/model/models.go:24-34`；`backend/internal/model/models_platform.go:195-198` |
| [Kill Bill](cards/billing-killbill.md) | 影子 history 表（逐列同构 + target_record_id）与统一 audit_log 由 DAO 模板同事务写入 | `EntitySqlDao.sql.stg:426-451`、`util/ddl.sql:139-159`、`account/ddl.sql:46-82` |
| [Ghost](cards/cms-ghost.md) | 只追加的修订表分「高频草稿」和「低频正式」两张，列集按写入频率裁剪 | mobiledoc_revisions vs post_revisions（`schema.ts:885-933`），后者带 reason 与当时状态快照 |
| [Saleor](cards/ecommerce-saleor.md) | 订单/客户/促销事件流水表，操作者 user/app 双 FK | saleor/order/models.py:893-932；saleor/discount/models.py PromotionEvent |
| [OpenMRS](cards/health-openmrs.md) | 每表固定 creator/date_created/changed_by/date_changed + uuid；修订走新行指回旧行 | `snap.xml:2480-2493`；`Obs.java:1193-1205` |
| [Zulip](cards/im-zulip.md) | 管理动作进统一事件日志表，差异塞 JSON；消息编辑史内联消息行 | `RealmAuditLog.extra_data` 约定 OLD_VALUE/NEW_VALUE 键（`realm_audit_logs.py:171-181`）；`Message.edit_history` JSON（`messages.py:105-107`） |
| [InvenTree](cards/inventory-inventree.md) | 统一 AuditLogEntry 表：字段 diff + 事件码 deltas；AUDIT_PARENT_FIELD 把子对象历史归并到父时间线 | `audit/models.py:322-353`；`stock/models.py:492-508` |
| [Jeepay](cards/payment-jeepay.md) | 操作日志表（请求响应全存 TEXT）+ 订单报文快照表 + 分账记录冗余订单/账号快照列 | `docs/sql/init.sql:104-119,319-336,448-481` |
| [Immich](cards/photos-immich.md) | 删除事件写入窄审计表，触发器按触发深度过滤级联；编辑以命令日志（action + jsonb 参数 + 序号）留存 | `asset-audit.table.ts:4-17`、`asset.table.ts:26-31`、`asset-edit.table.ts:33-48` |
| [Redmine](cards/pm-redmine.md) | 一次保存一条 journal，字段级 diff 存 details(property, prop_key, old, new)，评论与变更合流成时间线；私密笔记用行级布尔 | `db/migrate/007_create_journals.rb:8-21` |
| [Chatwoot](cards/support-chatwoot.md) | 租户内角色枚举 + 自定义角色权限数组；审计表通吃所有对象 | account_users.role + custom_roles.permissions 数组（`db/schema.rb:1244-1252`）、audits 表 auditable/associated 多态 + version 列（`db/schema.rb:269-293`） |

## 层级树

| 项目 | 一句话 | 本项目证据 |
| --- | --- | --- |
| [Ghost](cards/cms-ghost.md) | 评论树用 parent_id 自引用 + in_reply_to_id 平铺回复，删除行为分档 | comments 表（`schema.ts:2141-2195`）：parent_id 级联删、in_reply_to_id 置空、status 含 deleted 软删除态 |
| [Saleor](cards/ecommerce-saleor.md) | 类目与菜单用 MPTT | saleor/product/models.py:57（Category MPTTModel）、saleor/menu/models.py:24（MenuItem MPTTModel） |
| [InvenTree](cards/inventory-inventree.md) | MPTT（tree_id+lft+rght）承载分类/变体/库位/工单四种树；pathstring 反范式路径列 | `part/models.py:558-568, 98-101` |
| [Jeepay](cards/payment-jeepay.md) | 权限菜单树用邻接表（pid + 排序列），复合主键带 sys_type 双平台各一棵 | `docs/sql/init.sql:9-19`；种子数据 `init.sql:479` 起 |
| [Immich](cards/photos-immich.md) | 邻接列 + 闭包表双层表达标签树，子树查询不递归 | `tag.table.ts:42-43` parentId + `tag-closure.table.ts:4-10` |
| [Redmine](cards/pm-redmine.md) | 组织树与工单树都用嵌套集（lft/rgt）+ parent_id 双列，BETWEEN 查子树；枚举用「全局默认 + 项目覆盖」 | `db/migrate/20100313132032:3-6`；`app/models/project.rb:345-351` |

## 自定义字段（EAV）

| 项目 | 一句话 | 本项目证据 |
| --- | --- | --- |
| [Kill Bill](cards/billing-killbill.md) | object_id + object_type 泛指挂载自由 KV 与标签；支付方式只是插件指针，凭据加盐落库 | `util/ddl.sql:4-24,52-114`、`payment/ddl.sql:61-81`、`tenant/ddl.sql:8-10` |
| [Ghost](cards/cms-ghost.md) | 字段定义用稳定业务键做身份、值表复合主键对齐过滤查询、类型校验上移应用层 | members_metafields/bindings/values 三表（`schema.ts:1438-1588`） |
| [mall](cards/ecommerce-mall.md) | 属性定义表声明类型/录入方式/是否检索，值表只存 (对象, 属性, 值) | pms_product_attribute(+category/value/relation 四表，`document/sql/mall.sql:1177-1288,1492-1497`)，规格与参数用 type 列同表分流 |
| [Saleor](cards/ecommerce-saleor.md) | 属性字典 + typed 值列 + 赋值 through 表，类型驱动而非改表 | Attribute/AttributeValue/Assigned* 全链（saleor/attribute/models/base.py:135-459、product.py:9-50、product_variant.py:8-55） |
| [OpenMRS](cards/health-openmrs.md) | 值按原生类型拆多个可空列，类型由字典概念声明；分组用自引用列；简化版是「类型表+单值列」 | `snap.xml:1723-1742`、:1732、:2555-2585 |
| [InvenTree](cards/inventory-inventree.md) | 模板表 + ContentType 多态值表；data 字符串 + data_numeric 浮点镜像解决排序过滤 | `common/models.py:2974-3009` |
| [Redmine](cards/pm-redmine.md) | 字段定义一张 STI 表（校验规则数据化 + format_store 私有配置），取值一张多态 text 表；可见性用「布尔 + 角色关联表」三级收敛 | `db/migrate/001_setup.rb:54-81`；`app/models/custom_field.rb:279-291` |
| [Chatwoot](cards/support-chatwoot.md) | 元数据定义表 + 行内 JSONB 值块，需要过滤的字段用表达式索引补 | custom_attribute_definitions（`db/schema.rb:1215-1230`）+ contacts/conversations 的 custom_attributes JSONB + messages 的 JSONB 表达式索引（`db/schema.rb:1543`） |

## JSON 灵活字段

| 项目 | 一句话 | 本项目证据 |
| --- | --- | --- |
| [Dify](cards/ai-platform-dify.md) | 方言感知 JSON 类型（PG 用 JSONB）+ 按需 GIN；读侧补默认值兼容旧数据 | `api/models/types.py:161-179,358-363` |
| [open-ai-canvas](cards/ai-workbench-open-ai-canvas.md) | 模型能力合同、作品设置、平台配置（带版本化合同）、分时价格规则全走 JSON text 列，旧数据读取补默认值 | `backend/internal/model/models_channel.go:70`；`backend/internal/model/models_platform.go:21-27` |
| [mall](cards/ecommerce-mall.md) | 结构只在展示与快照用、不做条件查询的数据用 JSON 字符串列 | pms_sku_stock.sp_data（`document/sql/mall.sql:1671`）、oms_order_item.product_attr（`document/sql/mall.sql:586`） |
| [Saleor](cards/ecommerce-saleor.md) | 统一 metadata/private_metadata 基类 + GIN 索引 | saleor/core/models.py:86-99 |
| [Nakama](cards/game-nakama.md) | metadata/wallet/value/changeset 四处 JSONB：自由元数据、余额文档、对象值、流水增量 | `initial_schema.sql:29-30,96,164` |
| [InvenTree](cards/inventory-inventree.md) | ExtraLine.context、元数据 metadata、审计 deltas 都用 JSONField；只存无查询需求的自由上下文 | `order/models.py:2366-2371` |
| [Jeepay](cards/payment-jeepay.md) | 渠道参数/表单定义/风控配置/支付方式数组四处用 JSON 或 JSON 字符串列 | `docs/sql/init.sql:196,217,238`（way_codes/if_params/risk_config） |
| [Immich](cards/photos-immich.md) | 随类型变化的参数进 jsonb，排序与生命周期仍用强类型列 | `memory.table.ts:45-54`、`system-metadata.table.ts:5-11` |
| [Shlink](cards/shortlink-shlink.md) | 权限角色的参数结构随枚举值变化，放 JSON 列并用唯一键防重复授权 | `module/Rest/config/entities-mappings/Shlinkio.Shlink.Rest.Entity.ApiKeyRole.php:38,48` |
| [Chatwoot](cards/support-chatwoot.md) | 元数据定义表 + 行内 JSONB 值块，需要过滤的字段用表达式索引补 | custom_attribute_definitions（`db/schema.rb:1215-1230`）+ contacts/conversations 的 custom_attributes JSONB + messages 的 JSONB 表达式索引（`db/schema.rb:1543`） |

## 状态机

| 项目 | 一句话 | 本项目证据 |
| --- | --- | --- |
| [open-ai-canvas](cards/ai-workbench-open-ai-canvas.md) | 任务/账单/邀请状态流转全部用 `WHERE status = 期望值` 条件更新守卫，0 行更新即冲突 | `backend/internal/repository/repository_tasks.go:253-315` |
| [Kill Bill](cards/billing-killbill.md) | 订阅状态用事件行重放（effective_date + is_active），发票修复走 linked 链，支付状态由 XML 声明驱动 | `subscription/ddl.sql:7-27`、`invoice/ddl.sql:70,187`、`PaymentStates.xml:40-44` |
| [Ghost](cards/cms-ghost.md) | 内容与生命周期的状态用枚举列表达，合法迁移由应用层守护 | posts.status 五态 + type 组合（`schema.ts:164-170`）、members.status 四态（`schema.ts:951-958`）、jobs.status 四态（`schema.ts:2242-2248`）、gifts.status 六态 + 五个对应时间戳列（`schema.ts:2969-2982`） |
| [mall](cards/ecommerce-mall.md) | 单据状态用 int 枚举列 + 每阶段时间列，操作留痕另建流水表 | oms_order.status 与四个阶段时间列（`document/sql/mall.sql:460,484-487`）、oms_order_operate_history（`document/sql/mall.sql:692-700`）、ums_growth_change_history（`document/sql/mall.sql:2653-2661`） |
| [Saleor](cards/ecommerce-saleor.md) | 正交状态拆多列（履约/授权/扣款），事件流水按 type 索引 | saleor/order/models.py:117-131、:893-932 |
| [Nakama](cards/game-nakama.md) | 好友/群组成员边用 state 枚举列（0-4）表达邀请/成员/封禁流转 | `initial_schema.sql:69,205` |
| [OpenMRS](cards/health-openmrs.md) | 状态即区间行（start/end date），当前态=end 为 NULL；终态是字典布尔位 | `snap.xml:2432-2463`、:2797-2830 |
| [InvenTree](cards/inventory-inventree.md) | status 列 + StatusCodeMixin 状态类 + @inventree_transition 装饰器（django-fsm 风格），插件可否决流转 | `generic/states/transition.py:270-329`；`order/models.py:807-809` |
| [Jeepay](cards/payment-jeepay.md) | 状态流转写成 `UPDATE ... WHERE state=前置值`，影响行数判成败，不设 version 列 | `jeepay-service/.../impl/PayOrderService.java:61-105` |
| [Redmine](cards/pm-redmine.md) | 流转规则 = (对象类型, 旧状态, 新状态, 角色) 四元组入库，type STI 让同一张表再存字段级权限规则 | `db/migrate/001_setup.rb:230-235`；20120714122000 号迁移 |
| [Shlink](cards/shortlink-shlink.md) | 长任务 status 用字符串枚举，索引与排序/过滤列一一对应 | `module/Core/migrations/Version20241212131058.php:39-54` |
| [Chatwoot](cards/support-chatwoot.md) | 规则执行、投放去重用唯一索引兜底；会话/消息状态用整型枚举 | automation_rule_pending_executions 的 episode 唯一键（`db/schema.rb:307`）、conversation_outcomes 的互斥部分唯一索引（`db/schema.rb:1024-1025`）、conversations.status/messages.message_type 整型枚举 |

## 账本与流水

| 项目 | 一句话 | 本项目证据 |
| --- | --- | --- |
| [LiteLLM](cards/ai-gateway-litellm.md) | 请求级流水（主键=请求 id 幂等）+ 实体内联 spend 计数器 + 日聚合表三层记账 | `schema.prisma:936-979`；`schema.prisma:1356-1394` |
| [open-ai-canvas](cards/ai-workbench-open-ai-canvas.md) | 流水 append-only，行内存 delta 与 after 余额快照，`reference_key` 全局唯一幂等 | `backend/internal/model/models_finance.go:22-45` |
| [Kill Bill](cards/billing-killbill.md) | 订阅状态用事件行重放（effective_date + is_active），发票修复走 linked 链，支付状态由 XML 声明驱动 | `subscription/ddl.sql:7-27`、`invoice/ddl.sql:70,187`、`PaymentStates.xml:40-44` |
| [Ghost](cards/cms-ghost.md) | 会员生命周期逐事件建表留痕，事件列只记「变化量」不记全量快照 | members_created/status/paid_subscription 等 13 张 `members_*_events`（`schema.ts:1161-1372`，如 status 事件记 from_status/to_status）+ 通用 actions 表（`schema.ts:1953-1966`） |
| [mall](cards/ecommerce-mall.md) | 单据状态用 int 枚举列 + 每阶段时间列，操作留痕另建流水表 | oms_order.status 与四个阶段时间列（`document/sql/mall.sql:460,484-487`）、oms_order_operate_history（`document/sql/mall.sql:692-700`）、ums_growth_change_history（`document/sql/mall.sql:2653-2661`） |
| [Nakama](cards/game-nakama.md) | 余额是 JSONB 文档、变更是流水行：单事务内 FOR UPDATE 锁余额行→算新值→写余额→批量插账本 | `migrate/sql/20180103142001_initial_schema.sql:158-168`；`server/core_wallet.go:124-260` |
| [InvenTree](cards/inventory-inventree.md) | 不设独立流水表，库存增减并入审计表事件 + deltas JSON | `stock/models.py:492-508` |
| [Jeepay](cards/payment-jeepay.md) | 分账逐笔记账：状态 0-3、双批次号（系统/渠道）、金额与接收者快照齐全 | `docs/sql/init.sql:448-481` |
| [Shlink](cards/shortlink-shlink.md) | 事件明细只增不改；昂贵解析出的维度拆成可共享独立表，外键 SET NULL 保明细 | `...Visit.Entity.Visit.php:53-60`、`...VisitLocation.php:14-53` |

## 计数器与反范式

| 项目 | 一句话 | 本项目证据 |
| --- | --- | --- |
| [LiteLLM](cards/ai-gateway-litellm.md) | spend/total_spend 双计数器（可重置与累计双口径）；model_spend Json 按模型细分；teams 数组列免 join | `schema.prisma:721-722,405,518` |
| [Dify](cards/ai-platform-dify.md) | 命中数/轮次内联行上；流水表冗余 app_mode 等免 join 维度 | `api/models/dataset.py:595`；`api/models/model.py:1543-1545` |
| [open-ai-canvas](cards/ai-workbench-open-ai-canvas.md) | `created_at_epoch` 派生列、日活计数器表、订单固化金额与命中规则序号 | `backend/internal/model/models_task.go:73-82`；`backend/internal/model/models_platform.go:5-19` |
| [Matomo](cards/analytics-matomo.md) | 事实表冗余 idsite/idvisitor 等维度列与行项数列，省 join 和 count | log_link_visit_action 冗余列（core/Db/Schema/Mysql.php:271-273）、log_conversion 的 items/pageviews_before（:255、:262） |
| [Ghost](cards/cms-ghost.md) | 列表页要展示的聚合冗余回主表行内，事件表做真相源 | members.email_opened_count + email_open_rate（`schema.ts:971-973`）、emails 计数列（`schema.ts:1985-1993`）、members_current_subscription 查找表（`schema.ts:1726`） |
| [mall](cards/ecommerce-mall.md) | 列表页/预算判断要用的计数直接冗余在行内，流水表做真相源 | sms_coupon 的 publish/receive/use_count（`document/sql/mall.sql:1792-1794`）、pms_product.sale、pms_product_category.product_count、ums_member_statistics_info 整表（`document/sql/mall.sql:2879-2897`） |
| [Saleor](cards/ecommerce-saleor.md) | 汇总计数落列（quantity_allocated、lines_count、number_of_orders），关键判断仍读明细 | saleor/warehouse/models.py:533、saleor/order/models.py:268、saleor/account/models.py:221-222；读时计算见 warehouse/models.py:329-345 |
| [Nakama](cards/game-nakama.md) | 边数冗余进主体行并由 CHECK 约束兜底（不可为负/不可超上限） | `initial_schema.sql:38,189-190`；`server/core_friend.go:620-793` |
| [Zulip](cards/im-zulip.md) | 读多写少的聚合值落行内计数/布尔快照，并用数据库约束当正确性报警 | `subscriber_count` 负值触发 IntegrityError（`streams.py:45-48`）；`Subscription.is_user_active`（`streams.py:386-392`）；附件权限缓存列（`messages.py:747-763`） |
| [InvenTree](cards/inventory-inventree.md) | pathstring、bom_validated、行 received、订单总价缓存、data_numeric 镜像 | `part/models.py:98-101`；`order/models.py:2226-2249` |
| [Jeepay](cards/payment-jeepay.md) | 退款聚合（次数/金额/状态）与费率快照冗余进订单行；分账明细冗余订单与账号上下文 | `docs/sql/init.sql:275-279,458-474` |
| [Immich](cards/photos-immich.md) | 把 JOIN 才能得到的过滤列冗余进子表，触发器带条件维护 | `asset-face.table.ts:104-112` 及 :23-29 的 WHEN 条件 |
| [Redmine](cards/pm-redmine.md) | 下载计数、版块主题/回帖数、消息回复数、工时的年/月/周冗余列 | `db/migrate/032_create_time_entries.rb:11-13`；`db/migrate/045_create_boards.rb:3-11` |
| [Shlink](cards/shortlink-shlink.md) | 每次写明细顺带按（对象,布尔维度,随机 1..100 slot）upsert 分桶计数行，读侧 SUM 小表 | `module/Core/src/Visit/Listener/ShortUrlVisitsCountTracker.php:76-150`、`...ShortUrlVisitsCount.php:50` |
| [Chatwoot](cards/support-chatwoot.md) | 列表高频展示的聚合/关联冗余回主表行 | conversations.cached_label_list（`db/schema.rb:1069`）、tags.taggings_count（`db/schema.rb:1783`）、conversation_outcomes 的 first/last_reply_at 冗余列（`db/schema.rb:1006-1010`） |

## 分区与分表

| 项目 | 一句话 | 本项目证据 |
| --- | --- | --- |
| [LiteLLM](cards/ai-gateway-litellm.md) | PG RANGE 分区把保留清理变 DROP TABLE；ClickHouse 按月分区 + TTL | `spend_logs_partition_manager.py:1-13`；`0006_spend_logs.sql:41-44` |
| [Matomo](cards/analytics-matomo.md) | 大表按时间切月表，清理=小批量删除 | 运行时建 `archive_numeric_YYYY_MM`（core/DataAccess/ArchiveTableCreator.php:70-100），安装时跳过基表（core/Db/Schema/Mysql.php:678-679） |
| [Nakama](cards/game-nakama.md) | 排行榜用 `expiry_time` 作周期桶：重置即新桶，历史桶保留，不删数据 | `initial_schema.sql:141,153`；`initial_schema.sql:135`（cron 配置列） |

## 预聚合

| 项目 | 一句话 | 本项目证据 |
| --- | --- | --- |
| [LiteLLM](cards/ai-gateway-litellm.md) | 16 张 Daily 表按七维唯一键 upsert；窗口计数表把「聚合改读一行」 | `schema.prisma:1139,1387`；`budget_window_spend_writer.py:1-10` |
| [Matomo](cards/analytics-matomo.md) | 原始明细与报表分离，报表按时段预算一次、读时直接取 | `archive_numeric`/`archive_blob` 结构与 DONE 标记（core/Db/Schema/Mysql.php:331-358；core/DataAccess/ArchiveWriter.php:36-70） |
| [InvenTree](cards/inventory-inventree.md) | PartPricing 预计算每料 8 个维度的 min/max 价格缓存，后台重算，审计白名单只记人工覆盖值 | `pricing/models.py:37-84` |
| [Shlink](cards/shortlink-shlink.md) | 每次写明细顺带按（对象,布尔维度,随机 1..100 slot）upsert 分桶计数行，读侧 SUM 小表 | `module/Core/src/Visit/Listener/ShortUrlVisitsCountTracker.php:76-150`、`...ShortUrlVisitsCount.php:50` |
| [Chatwoot](cards/support-chatwoot.md) | 事件流表 + 按日期×维度×指标的预聚合表，upsert 累加 | reporting_events_rollups（`db/schema.rb:1701-1715`）+ `app/services/reporting_events/rollup_service.rb` |

## 权限与 ACL

| 项目 | 一句话 | 本项目证据 |
| --- | --- | --- |
| [LiteLLM](cards/ai-gateway-litellm.md) | 能力包对象被六类主体共享引用，工具级授权用 JSON、黑名单用数组列 | `schema.prisma:546-569` |
| [open-ai-canvas](cards/ai-workbench-open-ai-canvas.md) | 分组-渠道绑定表、平台素材组逐用户授权、MCP 连接授权表，管理员无隐式豁免 | `backend/internal/model/models_user_group.go:44-48`；`backend/internal/model/models_platform.go:114-120`；`backend/internal/model/models_mcp.go:37-40` |
| [Matomo](cards/analytics-matomo.md) | 权限矩阵一行一条「人×站点×角色」，枚举值即角色 | access 表（core/Db/Schema/Mysql.php:106-114）+ user.superuser_access（:62） |
| [Ghost](cards/cms-ghost.md) | RBAC 五表，权限行用 object_type/action_type/object_id 表达对象级动作 | `schema.ts:375-405` |
| [mall](cards/ecommerce-mall.md) | 菜单（界面可见）与资源（接口可调）分开建，角色批量挂关系 | ums_menu vs ums_resource + 五张 relation 表（`document/sql/mall.sql:3025-3032,3118-3205`） |
| [Nakama](cards/game-nakama.md) | 对象级 read/write 权限位存行内并进 SQL WHERE，控制台另设 ACL 模板表 | `initial_schema.sql:98-99,103-105`；`20251015150737-...sql:47` |
| [OpenMRS](cards/health-openmrs.md) | 字符串主键 RBAC 五表 + 角色父子继承表 | `snap.xml:3096-3124`、:2694-2702 |
| [Zulip](cards/im-zulip.md) | 「对对象能做某动作」建模为指向用户组的标量外键，系统角色本身也是组 | Stream 11 个 `can_*_group` FK + RESTRICT（`streams.py:125-158`）；8 个系统角色组按 realm 初始化（`groups.py:11-30, 92-113`） |
| [InvenTree](cards/inventory-inventree.md) | RuleSet 按「组 × 功能域 × can_view/add/change/delete」布尔矩阵；Owner 多态代理实现行级归属 | `users/models.py:438-466, 547-549` |
| [Jeepay](cards/payment-jeepay.md) | 标准 RBAC：权限表存菜单树（`pid` 自层级），用户-角色-权限两张纯关联表，`belong_info_id` 做数据归属 | `docs/sql/init.sql:7-66` |
| [Redmine](cards/pm-redmine.md) | 角色权限存序列化数组而非权限表；成员/角色拆两级；builtin 整型消化匿名与非成员；可见性是角色上的独立维度列 | `app/models/role.rb:37-38,79`；`db/migrate/064_drop_permissions.rb:2-4` |
| [Chatwoot](cards/support-chatwoot.md) | 租户内角色枚举 + 自定义角色权限数组；审计表通吃所有对象 | account_users.role + custom_roles.permissions 数组（`db/schema.rb:1244-1252`）、audits 表 auditable/associated 多态 + version 列（`db/schema.rb:269-293`） |

## 身份与凭据映射

| 项目 | 一句话 | 本项目证据 |
| --- | --- | --- |
| [LiteLLM](cards/ai-gateway-litellm.md) | key 存 SHA-256 哈希；JWT claim 映射 issuer 故意非空防唯一约束失效 | `user_api_key_auth.py:48-53`；`schema.prisma:784-787` |
| [Dify](cards/ai-platform-dify.md) | 密文存库、公钥存租户行、私钥存外部存储并 Redis 短缓存；凭据行与业务行解耦 | `api/models/provider.py:290-317`；`api/libs/rsa.py:46-106` |
| [open-ai-canvas](cards/ai-workbench-open-ai-canvas.md) | `(provider, subject)` 唯一的身份表独立于账号表；短命凭据（state/验证码/票据）一律存哈希 | `backend/internal/model/models_identity.go:37-74` |
| [Matomo](cards/analytics-matomo.md) | 匿名身份用定长二进制指纹列；Token 只存哈希 | idvisitor/config_id BINARY(8)、location_ip VARBINARY(16)（core/Db/Schema/Mysql.php:213-216）；user_token_auth 哈希唯一键（:94） |
| [Kill Bill](cards/billing-killbill.md) | object_id + object_type 泛指挂载自由 KV 与标签；支付方式只是插件指针，凭据加盐落库 | `util/ddl.sql:4-24,52-114`、`payment/ddl.sql:61-81`、`tenant/ddl.sql:8-10` |
| [Ghost](cards/cms-ghost.md) | 外部身份逐对象映射成表；凭据独立成表不混入身份；限流可落库 | members_stripe_customers（`schema.ts:1589`起）、api_keys 区分 content/admin（`schema.ts:861-884`）、brute/rate_limits 表（`schema.ts:524-536`） |
| [Saleor](cards/ecommerce-saleor.md) | token 只存哈希 + 尾 4 位；JWT 撤销用用户行随机 key 列；外部系统映射列 | saleor/app/models.py:151-161、saleor/account/models.py:203-205、saleor/core/models.py:134-144 |
| [Nakama](cards/game-nakama.md) | 每个第三方身份一列各自 UNIQUE；设备表带 provider 列区分来源 | `initial_schema.sql:33-37`；`20260819141500-add-user-provider.sql` |
| [OpenMRS](cards/health-openmrs.md) | 多标识=值+类型两列，格式/校验器/唯一性三态存类型表由应用层执行 | `snap.xml:2288-2362`；`PatientIdentifierType.java:60-77` |
| [InvenTree](cards/inventory-inventree.md) | ApiToken（knox 风格）+ 会话；凭据独立于用户主体表 | `users/models.py:93` |
| [Jeepay](cards/payment-jeepay.md) | 用户表与认证表分离：`identity_type`+`identifier`+`credential`+`salt` 支持一用户多登录方式 | `docs/sql/init.sql:67-79` |
| [Redmine](cards/pm-redmine.md) | 一张 tokens 表按 action 分型承载全部凭据类型，有效期/上限留在模型常量；邮箱独立成表支持多地址 | `app/models/token.rb:39-45`；`db/migrate/20150113194759_create_email_addresses.rb` |
| [Shlink](cards/shortlink-shlink.md) | 凭据主表 + 「角色枚举行+参数」子表表达能力边界，删凭据级联删角色 | `module/Rest/config/entities-mappings/Shlinkio.Shlink.Rest.Entity.ApiKey.php`、`...ApiKeyRole.php` |
| [Chatwoot](cards/support-chatwoot.md) | 渠道内技术身份挂到租户内自然人；第三方登录用 provider/uid 对；API 令牌多态挂 owner | contact_inboxes `(inbox_id,source_id)` 唯一（`db/schema.rb:849`）、users `(uid,provider)` 唯一（`db/schema.rb:1869`）、access_tokens owner_type/owner_id（`db/schema.rb:22-28`） |

## 租户内业务编号

| 项目 | 一句话 | 本项目证据 |
| --- | --- | --- |
| [Dify](cards/ai-platform-dify.md) | 独立计数器表一对象一行，事务内自增，删除不回收号 | `api/models/workflow.py:750-765` |
| [open-ai-canvas](cards/ai-workbench-open-ai-canvas.md) | `id_sequences` 表发 CHANNEL/MODEL 等可读前缀 ID，按业务表最大值校准且只进不退 | `backend/internal/database/prefixed_ids.go:20-45` |
| [Matomo](cards/analytics-matomo.md) | 跨表共享的自增号用发号器表 + `LAST_INSERT_ID(expr)` 原子发号 | sequence 表（core/Db/Schema/Mysql.php:419-424；core/Sequence.php:92-106） |
| [Saleor](cards/ecommerce-saleor.md) | UUID 主键对外 + PG 序列整数单号对内 | saleor/order/models.py:102-111 |
| [InvenTree](cards/inventory-inventree.md) | reference 唯一 + 生成器默认值 + reference_int 整数镜像；格式由全局设置定义 | `order/models.py:797-805`；`generic/models/modelmixins.py:199-229` |
| [Shlink](cards/shortlink-shlink.md) | 对外业务短码与内部自增 ID 分离，短码唯一性由（码,域名）复合唯一键表达 | `...ShortUrl.Entity.ShortUrl.php:19-24,118` |
| [Chatwoot](cards/support-chatwoot.md) | 每租户一个数据库序列 + 插入触发器，并发安全的人类可读编号 | `conv_dpid_seq_<account_id>` 触发器（`db/migrate/20230426130150_init_schema.rb:848-872`） |

## 任务与队列

| 项目 | 一句话 | 本项目证据 |
| --- | --- | --- |
| [Dify](cards/ai-platform-dify.md) | Celery 结果表直接落主库；触发器日志记录队列名与 Celery 任务 ID 便于追踪 | `api/models/task.py:17-38`；`api/models/trigger.py:264-265` |
| [open-ai-canvas](cards/ai-workbench-open-ai-canvas.md) | worker 领取即写租约，续租带 `lease_owner + expires_at > now` 条件，过期任务可被接管；所有写路径过租约闸 | `backend/internal/repository/repository_tasks.go:60-118,198-204` |
| [Matomo](cards/analytics-matomo.md) | 用「队列表+状态列+host/pid」做分布式任务分派与失效重算 | archive_invalidations（core/Db/Schema/Mysql.php:380-398）、失败退避 archive_failures（:400-417） |
| [Kill Bill](cards/billing-killbill.md) | DB 队列三列认领协议（owner/state/available_date）+ error_count 退避 + history 归档 | `util/ddl.sql:163-227` 的 notifications/bus_events 与轮询索引 `:182-184,226` |
| [Ghost](cards/cms-ghost.md) | 任务表带状态机与队列序号；事件外发走 outbox；令牌用计数列防重放 | jobs 表 `queue_entry`（`schema.ts:2239-2255`）、outbox retry_count + 复合索引（`schema.ts:2423-2440`）、tokens.used_count（`schema.ts:2095`） |
| [Saleor](cards/ecommerce-saleor.md) | Job 抽象（状态枚举）+ EventPayload/EventDelivery/Attempt 三级投递 | saleor/core/models.py:147-156、:212-247；AppInstallation 继承 Job（saleor/app/models.py:238） |
| [OpenMRS](cards/health-openmrs.md) | 领域事件落库外发（状态/错误计数/已完成监听者）；HL7 消息按队列/错误/归档分表 | `snap.xml:2232-2261`、:1370-1413 |
| [Jeepay](cards/payment-jeepay.md) | 「通知商户」建模为带次数上限与状态的任务行，重试节奏交给 MQ 延迟消息 | `t_mch_notify_record`（`init.sql:296-317`）+ `PayOrderMchNotifyMQReceiver.java:58-110` |
| [Chatwoot](cards/support-chatwoot.md) | 异步任务落表：到期时间 + 状态 + 租约列 + 按状态的部分索引 | automation_rule_pending_executions 的 `(status,due_at)`（`db/schema.rb:310`）、conversation_monitor_work_items 的 lease_token/lease_expires_at（`db/schema.rb:963-964`）、copilot_runs 的租约与按状态部分索引（`db/schema.rb:1151-1163`） |

## 缓存与一致性

| 项目 | 一句话 | 本项目证据 |
| --- | --- | --- |
| [LiteLLM](cards/ai-gateway-litellm.md) | 鉴权对象缓存 5 秒 TTL + 一次 MGET 预热；花费计数 singleflight 从 DB 重播种 | `auth_object_prefetch.py:1-2`；`spend_counter_reseed.py:1-10` |
| [open-ai-canvas](cards/ai-workbench-open-ai-canvas.md) | 画布操作回执表唯一身份 + 载荷摘要 + 7 天清理，响应丢失后安全重放 | `backend/internal/model/models_canvas_sync.go:25-34` |
| [Matomo](cards/analytics-matomo.md) | 配置 KV 带 autoload 标志，启动一次捞取进内存 | option 表与 autoload 索引（core/Db/Schema/Mysql.php:313-320；core/Option.php:276） |
| [Zulip](cards/im-zulip.md) | 读路径按对象挂缓存装饰器，写路径用模型信号精确失效 | `display_recipient` 7 天（`display_recipient.py:41`）；`post_save.connect(flush_stream)`（`streams.py:302-303`） |
| [Redmine](cards/pm-redmine.md) | KV 配置表带 updated_on，进程缓存用 MAX(updated_on) 精确失效 | `app/models/setting.rb:329-334` |

## 通用附件与引用

| 项目 | 一句话 | 本项目证据 |
| --- | --- | --- |
| [open-ai-canvas](cards/ai-workbench-open-ai-canvas.md) | 素材/画布/任务对资源的引用纳入删除保护，物理删除走 outbox（`resource_deletion_jobs`） | `backend/internal/model/models_project.go:70-87` |
| [InvenTree](cards/inventory-inventree.md) | 单表多态 Attachment（model_type/model_id）服务全系统，文件与外链二选一 | `common/models.py:2040-2058` |
| [Redmine](cards/pm-redmine.md) | 单表多态挂任意宿主，逻辑名/磁盘名/哈希/计数同表分离，磁盘路径分桶 | `db/migrate/001_setup.rb:26-37` |
| [Chatwoot](cards/support-chatwoot.md) | 附件、令牌、授权、通知统一用多态引用（type/id 对）表达 | messages→attachments（`db/schema.rb:253-267`）、access_tokens owner 多态（`db/schema.rb:22-23`）、platform_app_permissibles permissible 多态（`db/schema.rb:1616-1617`）、notifications primary/secondary_actor 多态（`db/schema.rb:1596-1599`） |

## 限流与配额

| 项目 | 一句话 | 本项目证据 |
| --- | --- | --- |
| [LiteLLM](cards/ai-gateway-litellm.md) | 预算+限速+并行数做成可复用对象，key/team/user/membership 四层各自内联同构字段，就近判预算 | `schema.prisma:13-63,383-424` |
| [Dify](cards/ai-platform-dify.md) | 配额字段直接内联业务行（app 的 rpm/rph、provider 的 quota_used），配额行与凭据行分离 | `api/models/model.py:450-451`；`api/models/provider.py:41-66` |
| [open-ai-canvas](cards/ai-workbench-open-ai-canvas.md) | Agent 热历史字节账本、MCP 存储预算、上传容量预留、每日上传用量表 | `backend/internal/model/agent_storage_usage.go:46-50`；`backend/internal/model/upload_reservation.go:7-13`；`backend/internal/model/models_platform.go:147-154` |
| [Ghost](cards/cms-ghost.md) | 外部身份逐对象映射成表；凭据独立成表不混入身份；限流可落库 | members_stripe_customers（`schema.ts:1589`起）、api_keys 区分 content/admin（`schema.ts:861-884`）、brute/rate_limits 表（`schema.ts:524-536`） |
| [Chatwoot](cards/support-chatwoot.md) | 配额计数带 check 约束防负数，容量建模成策略表 | conversation_monitor_daily_usages 的 check_constraint（`db/schema.rb:914`）、agent_capacity_policies + inbox_capacity_limits（`db/schema.rb:1398-1407`） |

## 地理与搜索索引

| 项目 | 一句话 | 本项目证据 |
| --- | --- | --- |
| [Immich](cards/photos-immich.md) | 文本 trigram、球面 GIST、向量 HNSW 各配各的索引类型 | `asset.table.ts:63-67`、`asset-exif.table.ts:16-20`、`smart-search.table.ts:5-11` |
| [Chatwoot](cards/support-chatwoot.md) | 模糊搜索与语义检索都用 Postgres 原生索引：GIN trigram + pgvector ivfflat | contacts 四字段 trigram（`db/schema.rb:884`）、messages.content trigram（`db/schema.rb:1548`）、article_embeddings 的 ivfflat（`db/schema.rb:203`） |

## 其他

| 项目 | 具体是什么 | 一句话 | 本项目证据 |
| --- | --- | --- | --- |
| [open-ai-canvas](cards/ai-workbench-open-ai-canvas.md) | 迁移账本与校验和 | `schema_migrations` 记录版本/名称/校验和，不一致拒绝启动；旧程序拒绝连高版本库 | `backend/internal/database/migrations.go:48-55,1585-1610` |
| [Matomo](cards/analytics-matomo.md) | 插件化宽表 | 核心表只留骨架列，插件通过维度机制 ALTER TABLE 加列/删列，形成「协议化宽表」 | core/Columns/Dimension.php 的 install/uninstall（:253-271、:324-331，uninstall 执行 `ALTER TABLE ... DROP COLUMN`） |
| [Kill Bill](cards/billing-killbill.md) | 双层主键：内部顺增 record_id + 对外 UUID id | 聚簇序、对外稳定、审计窄键三赢的主键设计 | `account/ddl.sql:5-6,34,36`、`target_record_id bigint`（`account/ddl.sql:49`） |
| [Ghost](cards/cms-ghost.md) | 写明）：SQL 视图收敛查询语义 | 复杂的「选哪一行」规则物化为视图，决策注释写在视图定义旁 | members_resolved_subscription 视图（`ghost/core/server/data/schema/views.ts:13-58`），见性能第 6 条 |
| [mall](cards/ecommerce-mall.md) | 软删除、其他（库存两段式预留 | delete_status 标记删除；库存拆 stock/lock_stock 两字段表达预留-成交-释放三阶段 | oms_order.delete_status（`document/sql/mall.sql:482`）、pms_product.delete_status（`document/sql/mall.sql:1094`）、pms_sku_stock.stock/lock_stock（`document/sql/mall.sql:1665,1670`） |
| [Saleor](cards/ecommerce-saleor.md) | 多市场切面表 | 渠道相关的价格/上下架/可见性/面额进 `*ChannelListing` 切面表，主表保持纯净 | saleor/product/models.py:318-359、:492-570；saleor/discount/models.py:276-308 |
| [Nakama](cards/game-nakama.md) | 主键即排序索引 | 把过滤与排序列直接编进复合主键，读路径免建二级索引 | `initial_schema.sql:61,77,109,140,159,178,199` |
| [Shlink](cards/shortlink-shlink.md) | 跨数据库 schema 抽象 | DDL 走 DBAL 平台抽象，upsert/NULL 排序/校集差异在代码里显式分支 | `config/autoload/entity-manager.global.php:18-22`、`ShortUrlRepository.php:33-39` |

## 还没有范例的模式

全部模式都已有卡片覆盖。
