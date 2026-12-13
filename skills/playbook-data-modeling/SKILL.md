---
name: playbook-data-modeling
description: 行业数据建模库：17 个开源项目的数据表建模拆解，覆盖电商、支付、计费、短链、统计分析、即时通讯、客服、AI 平台、AI 网关、AI 创作工作台、项目管理、库存与制造、内容平台、相册、游戏、医疗。每个项目分三层：卡片（骨干实体关系、12–18 张骨干表逐列解读、性能优化、可迁移的模式）、领域对象全景（全部业务表）、子域深读（约束、状态机、查询与索引、取舍）；17 个项目都另有一层逐表逐列的表结构（列、类型、约束、索引）。Use whenever the user 要给某类业务建表或设计 schema、做数据建模、问某个行业「通常有哪些表」「这个字段为什么这样设计」、想看多租户 / 乐观锁 / 账本 / 历史版本这类建模问题在真实项目里怎么解、想看某个开源项目某张表的全部字段（列、类型、约束、索引）、或要往建模库里加新项目。
---

# 行业数据建模库

各行业优秀开源项目的数据表建模拆解，17 个项目、16 个行业。先看成熟项目怎么建模，再设计自己的表。每张卡片回答五个问题：这个项目要解决什么建模难题、核心实体怎么关联、最有代表性的表为什么这样设计、用了哪些数据库优化手法、哪些模式可以迁移到自己的项目。

## 先判断读哪一层

| 手上的问题 | 读什么 |
| --- | --- |
| 一个建模问题（多租户、乐观锁、账本、历史版本、自定义字段……）在别的行业怎么解 | [跨项目对照](references/patterns-across-projects.md)：先看「项目 × 模式」总表，再进对应卡片看逐列的设计意图 |
| 给某个行业的业务建表，想知道这类业务通常有哪些对象 | 该项目的领域对象全景（下方索引的「全景」一栏）：全部业务表按子域分组，一表一行 |
| 一张表为什么这样设计：非显然的列、约束、状态机由哪段代码保证、典型查询靠哪些索引 | 该项目的卡片；表多的项目再读对应子域的深读（索引里的「深读 N 篇」） |
| 要看某张表的全部字段：每一列的名字、类型、约束、索引，不要解读 | 该子域的「表结构」文件（`references/detail/<项目>/schema/`），照录源码里的定义，由脚本提取，17 个项目都有 |
| 行业在库里没有覆盖 | 找相邻行业的卡片；或按项目拆解技能（`skills/playbook-project-research/SKILL.md`）的建模分支拆一个，再按 `references/library-guide.md` 的规格加进库 |
| 想系统学建模，而不只是查一个问题 | 按行业读卡片，配合经典技术方案库（`skills/playbook-classic-solutions/SKILL.md`）的卡片，把取舍框架和成熟项目的实际选择对照着看；两个库的专题对照表在 `skills/playbook-classic-solutions/references/library-guide.md` 第 9 节 |

## 查的步骤

1. **定入口**：手里是一个建模问题，走跨项目对照；是一个行业，查下方卡片索引。
2. **读卡片**：骨干实体关系、骨干表逐列解读（设计意图带 `路径:行号`）、性能与数据库优化、可迁移的建模模式。
3. **按需下钻**：要全部表，读全景；要一个子域的约束、状态机、查询与索引、取舍，读深读。这两层篇幅长，用到才读。
4. **回到源码核对**：行号只对文件开头声明的 commit 有效。版本不同时按表名、列名、函数名搜，不要直接套行号。

## 照搬之前

- **先对约束再借鉴**。判断：同一个问题出现多种解法时，差别通常来自规模、数据量、团队历史或数据库能力，而不是谁对谁错；借之前先确认对方的约束在自己的场景里是否成立。
- **「表结构」层是照录的事实清单**：列名、类型、约束、索引逐列列出，不含建表语句或模型代码的原文。借鉴设计思路不受影响；复制代码必须遵守对方许可证。
- **教学项目如实标注了定位**（例如 mall 带演示数据、索引极少），读它的领域建模，不要当成生产级实现。
- **「未核实」小节里的内容没有写成事实**；以「判断：」开头的是作者观点。引用它们的结论前，先看这一条有没有来源。
- **性能优化只收录从 DDL、迁移、索引、查询代码或官方文档里读到的内容**。写着「未读到」只说明没读到，不代表项目没做。

## 卡片索引

<!-- cards:start -->
| 项目 | 行业 | 最值得学的建模问题 | 表数量 | 全景与深读 | 卡片 |
| --- | --- | --- | --- | --- | --- |
| LiteLLM | LLM 网关 / AI 基础设施（API 网关、计量计费、多租户配额） | 「Key 即配置载体」的宽表设计、预算窗口的滚动计数、流水与预聚合双层记账，以及围绕 Prisma/Postgres 的一整套写入优化。 | 126 张 | [全景](references/detail/ai-gateway-litellm/object-map.md)，深读 3 篇，表结构 14 篇 | [卡片](references/cards/ai-gateway-litellm.md) |
| Dify | AI 应用平台 / LLM 应用开发平台（多租户 SaaS 形态） | 它的多租户隔离、应用配置的草稿/版本双轨、RAG 各级数据在主库与向量库之间的分工，以及运行记录的大字段外移与归档设计。 | 238 张 | [全景](references/detail/ai-platform-dify/object-map.md)，深读 6 篇，表结构 18 篇 | [卡片](references/cards/ai-platform-dify.md) |
| open-ai-canvas | AI 创作工作台（画布、模型渠道中转、积分计费、云端 Agent、异步任务） | 它怎么用「一张任务宽表 + 数据库租约 + 条件更新」承载所有异步生成与计费，用「版本化迁移账本 + 校验和拒绝启动」管住 120 个版本的 schema 演进，以及渠道/逻辑模型两层结构怎么让上游接入与前台目录互不牵连。 | 170 张 | [全景](references/detail/ai-workbench-open-ai-canvas/object-map.md)，深读 9 篇，表结构 19 篇 | [卡片](references/cards/ai-workbench-open-ai-canvas.md) |
| Matomo | 网站统计分析（Web Analytics，自托管） | 「原始事件日志表（log_*）+ 按月分片的预聚合归档表（archive_*）」这套两层模型，以及为支撑它服务的维表去重、发号器和失效重算队列。 | 31 张 | [全景](references/detail/analytics-matomo/object-map.md)，深读 4 篇，表结构 4 篇 | [卡片](references/cards/analytics-matomo.md) |
| Kill Bill | 订阅计费与支付（SaaS 订阅、用量计费、发票、催收、多网关支付） | 它怎么让「账本不可变」成为 schema 的物理事实——事件溯源的订阅状态、影子历史表 + 统一审计、链式冲正的发票、XML 状态机驱动的支付三层模型、每行冗余 tenant/account 的多租户骨架。 | 59 张 | [全景](references/detail/billing-killbill/object-map.md)，深读 5 篇，表结构 5 篇 | [卡片](references/cards/billing-killbill.md) |
| Ghost | 内容平台 / 独立出版（CMS、Newsletter、会员付费） | 它用一套小而稳的 schema 同时承载「内容发布、邮件投放、会员计费」三条业务线——内容状态机、修订历史、支付镜像表、类型化自定义字段都是可以直接抄的作业。 | 117 张 | [全景](references/detail/cms-ghost/object-map.md)，深读 4 篇，表结构 8 篇 | [卡片](references/cards/cms-ghost.md) |
| mall | 电商（商品、订单、营销、会员、后台权限、内容） | 它把「电商领域该有哪些表」讲得非常全——SPU/SKU 拆分、订单金额分摊、优惠券模板/实例分离、规格参数 EAV、两段式库存预留，76 张表就是一份电商领域模型目录。它是教学项目：带演示数据、索引极少、部分写路径有并发缺陷，读它的领域建模，不要照抄它的工程实现。 | 76 张 | [全景](references/detail/ecommerce-mall/object-map.md)，深读 4 篇，表结构 6 篇 | [卡片](references/cards/ecommerce-mall.md) |
| Saleor | 电商平台（headless commerce，面向多渠道多市场商户） | 「商品类型驱动的属性系统、渠道（channel）切面的定价/上下架建模、Stock-Allocation-Reservation 三层库存」，以及把 PostgreSQL 专有能力（GIN/trigram、FTS、sequence、部分唯一索引）用到极致的索引设计。 | 115 张 | [全景](references/detail/ecommerce-saleor/object-map.md)，深读 6 篇，表结构 17 篇 | [卡片](references/cards/ecommerce-saleor.md) |
| Nakama | 游戏服务器 / 实时多人游戏后端（BaaS） | 把「排序维度塞进复合主键」让排行榜免排序扫描、storage 的 md5 版本列乐观并发控制、JSONB 钱包 + FOR UPDATE 锁行 + 批量账本的写路径。 | 19 张 | [全景](references/detail/game-nakama/object-map.md)，表结构 7 篇 | [卡片](references/cards/game-nakama.md) |
| OpenMRS | 医疗信息系统（EMR：病人档案、就诊、观测、医嘱、临床程序） | 它怎么用「概念字典（concept 体系）+ 多值列 EAV（obs 表）」解决「临床表单永远不固定」的问题，以及一套贯彻 100+ 张表的 `voided/retired` 软删除与审计列约定。 | 120 张 | [全景](references/detail/health-openmrs/object-map.md)，深读 4 篇，表结构 8 篇 | [卡片](references/cards/health-openmrs.md) |
| Zulip | 即时通讯 / 团队协作（话题式组织聊天） | 它怎么回答「每用户消息读写状态放到亿级规模怎么办」——Recipient 收件人间接层、UserMessage 扇出表 + 位域 flags + 局部索引、长期不活跃用户软停用这三件套，是聊天类产品数据设计的教科书。 | 72 张 | [全景](references/detail/im-zulip/object-map.md)，深读 4 篇，表结构 15 篇 | [卡片](references/cards/im-zulip.md) |
| InvenTree | 库存管理 / 制造（物料目录、仓储、采购销售、生产工单） | 「抽象 Part 与实物 StockItem 的分离、BOM 三层展开（BomItem→BuildLine→BuildItem/Allocation）、库存流水并入统一审计表、以及序列号并发唯一性的悲观锁兜底」。 | 80 张 | [全景](references/detail/inventory-inventree/object-map.md)，深读 5 篇，表结构 9 篇 | [卡片](references/cards/inventory-inventree.md) |
| Jeepay | 支付 / 聚合支付网关（第三方支付通道对接） | 支付订单的幂等唯一键设计、无版本列的状态机 CAS 更新、渠道配置的三态多态关联，以及订单大报文与热表分离。 | 23 张 | [全景](references/detail/payment-jeepay/object-map.md)，表结构 5 篇 | [卡片](references/cards/payment-jeepay.md) |
| Immich | 照片/视频管理（自托管相册、时间线、人脸聚类、地理检索） | 它怎么用「校验和部分唯一索引」做上传去重、用「行级 UUIDv7 变更标记 + 每会话检查点 + 窄审计表」搭增量同步，以及把 ML 派生数据（向量、人脸框、OCR）垂直拆表并配专用索引。 | 71 张 | [全景](references/detail/photos-immich/object-map.md)，深读 4 篇，表结构 7 篇 | [卡片](references/cards/photos-immich.md) |
| Redmine | 项目管理 / 缺陷与工单跟踪 | 「EAV 自定义字段 + 审计日志（journals）+ 角色权限 + 嵌套集项目树」这四件事如何叠在一张 issues 大表上协同工作。 | 59 张 | [全景](references/detail/pm-redmine/object-map.md)，深读 3 篇，表结构 13 篇 | [卡片](references/cards/pm-redmine.md) |
| Shlink | 短链 / 链接管理服务 | 高并发点击计数如何用「预聚合分片 upsert」避免热点行、跨数据库可移植的 schema 抽象，以及短码唯一性在「域名可选」约束下的锁与查询设计。 | 14 张 | [全景](references/detail/shortlink-shlink/object-map.md)，表结构 5 篇 | [卡片](references/cards/shortlink-shlink.md) |
| Chatwoot | 客服工作台 / 支持 SaaS（多渠道收件箱、工单式会话、自动化） | 「一张 account_id 贯穿全库」的多租户纪律、多渠道身份如何收敛成 conversation/message 流、以及每租户序列触发器生成人类可读会话编号——三件事都是 SaaS 客服类产品的通用难题。 | 109 张 | [全景](references/detail/support-chatwoot/object-map.md)，深读 4 篇，表结构 13 篇 | [卡片](references/cards/support-chatwoot.md) |
<!-- cards:end -->

## 参考文件

| 文件 | 何时读 |
| --- | --- |
| `references/patterns-across-projects.md` | 按建模模式横向比较各行业的解法。由脚本生成，不手改 |
| `references/cards/<项目>.md` | 进入一个行业。17 张卡片，见上方索引 |
| `references/detail/<项目>/object-map.md` | 看一个项目自己建的全部业务表 |
| `references/detail/<项目>/<子域>.md` | 表多的项目按子域展开的深读 |
| `references/detail/<项目>/schema/<子域>.md` | 要照着设计一张表，需要看成熟项目的这张表到底有哪些列、什么类型和约束、建了哪些索引。逐列照录，不概括。17 个项目都有，每个项目有几篇见卡片索引 |
| `references/library-guide.md` | 读卡片的约定、各层内容的编写规格、维护流程、各项目的提取脚本与覆盖范围。要往库里加项目或修改卡片前必读 |
| `scripts/extract/` | 各项目的表结构提取脚本，一个项目一个。基线升级后重新提取：`node scripts/extract/<项目>.mjs <源码根目录>`，源码须在卡片声明的 commit 上；各项目用哪个脚本、表定义在源码的哪里，见 `references/library-guide.md` 的「重新提取表结构」 |
| `scripts/link-schema.mjs` | 某个项目的表结构生成之后，把它的全景、深读、卡片接上指向：`node scripts/link-schema.mjs <项目目录名>`，可重复运行 |
