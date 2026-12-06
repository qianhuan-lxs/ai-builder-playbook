# Ghost：内容平台（订阅出版 CMS）的数据建模与数据库优化

> 一句话定位：Ghost 是开源的订阅出版平台（博客 + Newsletter + 会员付费墙），Node.js 服务端 + Bookshelf/Knex ORM，支持 MySQL 与 SQLite；最值得学的是它用一套小而稳的 schema 同时承载「内容发布、邮件投放、会员计费」三条业务线——内容状态机、修订历史、支付镜像表、类型化自定义字段都是可以直接抄的作业。

## 概况

| 项 | 内容 |
| --- | --- |
| 仓库 | TryGhost/Ghost @ commit 9502144（快照经 GitHub tarball 获取；快照内无 `.git`，commit 号来自任务给定的快照锚点，无法本地复核） |
| 版本 | 6.81.3-rc.0（`ghost/package.json:3`） |
| 行业 | 内容平台 / 独立出版（CMS、Newsletter、会员付费） |
| 技术栈与数据库 | Node.js + Bookshelf.js/Knex；DDL 由「静态 schema 描述 + knex-migrator」生成，运行时按方言分支支持 MySQL 与 SQLite（`ghost/core/server/data/schema/commands.ts:200-206` 的 `isSQLite`/`isMySQL` 分支；6.80 迁移还处理了 Percona XtraDB Cluster 的 Galera 兼容） |
| 许可证 | MIT。依据：快照根目录 `LICENSE:1-4`，"Copyright (c) 2013-2026 Ghost Foundation" 后接标准 MIT 授权文本 |
| 规模 | 约 56k star（任务给定，快照内无法复核）；117 张业务表（快照 schema 内全部为项目自建表，无框架表）。表数数法：`grep -c '^  [a-z_]*: {' ghost/core/server/data/schema/schema.ts`，统计 schema 对象顶层键，每个键一张表；另有若干 SQL 视图（`views.ts`） |
| Schema 文件 | `ghost/core/server/data/schema/schema.ts`（3141 行，声明全部表、列、索引、约束）；`ghost/core/server/data/schema/views.ts`（SQL 视图）；`ghost/core/server/data/migrations/versions/<版本>/`（版本化迁移） |

schema.ts 不是可执行 DDL，而是一份数据库无关的表定义：每列声明 `type`、`nullable`、`unique`、`index`、`references`、`validations`，表级 `@@INDEXES@@`/`@@UNIQUE_CONSTRAINTS@@`/`@@PRIMARY_KEY@@`/`@@FOREIGN_KEYS@@` 声明复合索引与约束。注意 `validations`（如 `isIn`、`isEmail`）是应用层校验，不生成数据库约束。文件头有一份团队执行的字段长度规范（`schema.ts:1-10`）：小字符串 50、中字符串 191、大字符串 2000、文本 65535（64 KiB）、长文本 10 亿。判断：191 这个魔数与 MySQL utf8mb4 下索引键长度上限（767/4≈191）有关，文件未明说，但它保证了这些列都能建索引。

迁移按发布版本分目录（`migrations/versions/<semver>/`，文件名带时间戳），每个迁移导出 up/down；大变更用 `createNonTransactionalMigration` 包装并在函数内自行保证幂等（先 `SHOW INDEX` 探测再执行）。schema 目录还有 `in-development.ts`，未完成的表定义先挂在开发命名空间，发布时才转正——判断：解决多人并行改表结构、合并互相踩的协作问题。

## 这个项目要解决的建模难题

1. **一篇内容的多种「发布态」如何用一张表表达**：post 与 page、draft/published/scheduled/sent 状态、公开与会员可见、按 tier 付费墙，全部落在 posts 一张表 + 少量门禁关系表上，而不是每种形态一张表。
2. **内容即邮件**：一篇文章同时是一次 Newsletter 投放。posts 与 emails 1:1，发送过程拆成 email_batches（批次）和 email_recipients（逐收件人），打开/点击/投诉又各自有事件表——投递明细与统计计数的读写比例差异必须建模分开。
3. **本地账 vs Stripe 账的双账本**：本地 subscriptions 表表达「会员应该有什么订阅」，Stripe 镜像表（members_stripe_customers_subscriptions）表达「支付网关实际看到什么」，两者用 members_current_subscription 查找表收敛出「当前生效订阅」这一个答案。
4. **富文本的草稿抖动与正式历史**：编辑器每敲几下就保存一次（草稿修订）与作者主动保存的正式版本（发布修订）是两种写入模式，分别放进 mobiledoc_revisions 和 post_revisions。
5. **单租户多角色协作**：Ghost 是自托管单站产品，但 staff 有 owner/admin/editor/author/contributor 角色，需要一套可表达「对象 + 动作 + 可选对象实例」的 RBAC，又不至于过度设计。

## 骨干实体关系

```mermaid
erDiagram
    users ||--o{ posts_authors : "作为作者"
    posts ||--o{ posts_authors : "多作者"
    posts ||--o| posts_meta : "SEO 扩展 1:1"
    posts ||--o{ posts_tags : ""
    tags ||--o{ posts_tags : ""
    posts ||--o{ post_revisions : "修订历史"
    users ||--o{ roles_users : "staff 角色"
    roles ||--o{ roles_users : ""
    posts ||--o{ comments : "评论"
    members ||--o{ subscriptions : "订阅"
    products ||--o{ subscriptions : "tier"
    offers ||--o{ subscriptions : "可选优惠"
    newsletters ||--o{ posts : "发送归属"
    posts ||--o| emails : "转邮件投放"
    members ||--o{ comments : "以会员身份"
```

未画入但重要的关系：posts ↔ products 通过 posts_products 实现付费门禁（`schema.ts:1143-1160`）；members ↔ products 通过 members_products；members ↔ newsletters 通过 members_newsletters；members 与 Stripe 客户通过 members_stripe_customers 映射。collections + collections_posts（`schema.ts:2342-2370`）是手工策展的帖子集合，与 tags 的自动聚合互补。

## 子域与深读

Ghost 的 117 张表按业务含义分八个子域。通用子域（认证会话、任务队列、限流）不单独深读，在全景里带过；四个核心子域各有深读。

| 子域 | 解决什么问题 | 表数量 | 深读 | 表结构 |
| --- | --- | --- | --- | --- |
| 内容与修订 | 帖子的多形态发布、多作者、标签、策展集合、编辑历史 | 12 张 | [content-revision.md](../detail/cms-ghost/content-revision.md) | [schema](../detail/cms-ghost/schema/content-revision.md) |
| 会员与增长 | 订阅者身份、标签分段、类型化自定义字段、评论、推荐与里程碑 | 19 张 | [member-growth.md](../detail/cms-ghost/member-growth.md) | [schema](../detail/cms-ghost/schema/member-growth.md) |
| 订阅与计费 | 套餐定价、优惠、本地订阅意图、Stripe 双账本、礼品订阅 | 23 张 | [billing-subscription.md](../detail/cms-ghost/billing-subscription.md) | [schema](../detail/cms-ghost/schema/billing-subscription.md) |
| 邮件投放 | Newsletter 投放的批次拆分、逐收件人状态、退订抑制 | 8 张 | [email-delivery.md](../detail/cms-ghost/email-delivery.md) | [schema](../detail/cms-ghost/schema/email-delivery.md) |
| 事件账本 | 会员生命周期逐事件留痕（创建/取消/支付/状态迁移等） | 13 张 | 见[领域对象全景](../detail/cms-ghost/object-map.md) | [schema](../detail/cms-ghost/schema/event-ledger.md) |
| 自动化 | 会员生命周期自动化（触发规则、动作节点、运行步进） | 9 张 | 见[领域对象全景](../detail/cms-ghost/object-map.md) | [schema](../detail/cms-ghost/schema/automations.md) |
| 员工与权限 | staff RBAC、邀请、API 集成凭据 | 10 张 | 见[领域对象全景](../detail/cms-ghost/object-map.md) | [schema](../detail/cms-ghost/schema/staff-and-permissions.md) |
| 认证与平台设施 | 登录会话、OAuth2 服务器、任务队列、限流、站点设置 | 23 张 | 见[领域对象全景](../detail/cms-ghost/object-map.md) | [schema](../detail/cms-ghost/schema/auth-and-platform.md) |

全部表的一行式清单见[领域对象全景](../detail/cms-ghost/object-map.md)。

## 骨干表逐列解读

常规列（24 位字符串 `id` 主键、`created_at` NOT NULL、`updated_at` 可空）每张表都有，下文不再重复。本节精读 16 张骨干表，覆盖全部八个子域：内容 2 张、权限 1 组、会员 1 张、计费 5 张、邮件 3 张、修订 2 张、评论与自定义字段各 1 张；每个子域的其余表在[领域对象全景](../detail/cms-ghost/object-map.md)与对应深读里展开。

### 1. posts —— 内容状态机与「slug 全局唯一但按类型隔离」

**表结构**（`schema.ts:134-208`）：常规列 + `uuid`（36 位、唯一、带索引）、`title`（2000 库宽 / 255 应用校验）、`slug`（191）、`mobiledoc`/`lexical`/`html`/`plaintext` 四份正文（LONGTEXT）、`type`（枚举 post/page）、`status`（枚举 draft/published/scheduled/sent，默认 draft）、`visibility`、`email_recipient_filter`（LONGTEXT）、`published_at` + `published_by`、`custom_excerpt`/`auto_excerpt`、`reading_time`（unsigned 整型）、`codeinjection_head/foot`（TEXT）、`custom_template`、`canonical_url`、`newsletter_id` 外键、`comment_id`（旧评论系统锚点，字符串非外键）。

**设计意图**：`status` 五态里 `sent` 是「仅邮件帖子」的终态，让邮件报文也走 posts 的版本管理；`type` 与 `status` 的合法组合由应用层守护。正文存编辑器原始格式（mobiledoc/lexical）与渲染产物（html）两代编辑器并存 + 纯文本派生，是内容系统处理「格式演进不丢数据」的教科书做法。`published_by` 存 24 位 id 不加外键，发布人信息的完整性靠应用层。

**主要查询与索引**：admin 列表「按类型按状态按更新时间翻页」走 `@@INDEXES@@ [['type','status','updated_at']]`；前台「最近发布」走 `published_at` 单列索引、后台变更流走 `updated_at` 索引（`schema.ts:185-186`）；slug 去重靠 `@@UNIQUE_CONSTRAINTS@@ [['slug','type']]`——文章和页面可以同名，同类内唯一（`schema.ts:206-207`）。

### 2. posts_meta —— 热表的垂直拆分

**表结构**（`schema.ts:209-246`）：常规列 + `post_id` 外键且 `unique: true`；其余全是低频字段：OG/Twitter 卡片六列、`meta_title/meta_description`、`email_subject`、`frontmatter`（TEXT）、`feature_image_alt/caption`、`email_only` 布尔。

**设计意图**：posts 是全站最热的表，meta 字段只在社交卡片与后台设置时用；拆出去让 posts 行更短、缓冲池能装更多行，扩展字段增加也不触碰核心表。用 unique 外键实现 1:1 而非共享主键，Bookshelf 按关联加载。

**主要查询与索引**：只按 `post_id` 点查（唯一索引即主查询路径）；没有列表查询，故除主键与 post_id 唯一约束外无其他索引。

### 3. roles + permissions —— RBAC 五表（roles、roles_users、permissions、permissions_users、permissions_roles）

**表结构**（`schema.ts:375-405`）：`roles`：name 唯一（50）+ description。`roles_users`：role_id + user_id。`permissions`：name 唯一、`object_type`（如 post）、`action_type`（如 edit）、`object_id` 可空。`permissions_roles`/`permissions_users`：批量授权关系。五张表都只有主键，关系列无显式外键与唯一约束——完整性靠 Bookshelf 模型层。

**设计意图**：object_type + action_type 表达「对某类对象做某动作」，object_id 非空时收敛为「对该具体实例」——实例级 ACL 留在表结构里以备未来，Ghost 实际只用角色级。判断：关系表带独立 id 而非复合主键是全库统一风格，代价是每张关系表多一份主键索引。

**主要查询与索引**：权限判断是「user → roles_users → permissions_roles → permissions」的多跳点查，主键之外没有为它建索引，数据量小（角色/权限都是种子行级别）使这成为合理取舍。

### 4. members —— 用反范式计数器支撑分段查询

**表结构**（`schema.ts:934-981`）：常规列 + `uuid`、`transient_id`（唯一，临时身份合并前的占位）、`email`（唯一）、`status`（枚举 free/paid/comped/gift）、`name`/`expertise`/`note`、`geolocation`（字符串）、`email_count`/`email_opened_count`（unsigned 计数）、`email_open_rate`（带索引的计数）、`email_disabled`、`last_seen_at`/`last_commented_at`、`commenting`（TEXT，评论权限 JSON 配置）。

**设计意图**：会员不是 users——users 是 staff，members 是读者，两套身份物理隔离，权限模型只挂在 users 上。`email_open_rate` 把聚合冗余回行内供列表排序，事件表才是真相源。判断：计数器牺牲一致性换查询速度，事件驱动更新。

**主要查询与索引**：表级索引 `['email_disabled']`、`['created_at','id']`、`['status','email_disabled']`（`schema.ts:980`）分别服务「排除停发」「按注册时间稳定翻页（id 兜底）」「按状态筛选 + 排除停发」三种后台列表；email 唯一索引服务登录/查找。

### 5. products(tiers) —— 套餐定价

**表结构**（`schema.ts:983-1016`）：常规列 + `name`、`slug` 唯一、`active` 布尔（注释标注 deprecated，应改 status 枚举）、`welcome_page_url`、`visibility`（枚举 public/none）、`trial_days`、`description`、`type`（枚举 paid/free）、`currency`、`monthly_price`/`yearly_price`（unsigned 整型，最小面额）、废弃的 `monthly_price_id`/`yearly_price_id`。

**设计意图**：免费套餐是真实存在的行（type=free），免费会员的「订阅」也能落进 subscriptions 统一处理；价格以整数分存储避免浮点；月付/年付是行内两列而不是独立价格表。判断：价格冗余在套餐行是简化取舍，细粒度价格在 stripe_prices 镜像表；currency 单列暗示单货币假设。

**主要查询与索引**：slug 唯一索引供门户页定位套餐；套餐总量小（个位数到十位数），无其他索引。

### 6. offers —— 优惠的结构化

**表结构**（`schema.ts:1017-1057`）：常规列 + `name`/`code`（各自唯一）、`product_id` 可空外键（不限套餐的优惠）、`stripe_coupon_id` 唯一、`interval`（枚举 month/year）、`discount_type`（枚举 percent/amount/trial）、`discount_amount`、`duration`（枚举 trial/once/repeating/forever）+ `duration_in_months`、`portal_title`/`portal_description`、`redemption_type`（枚举 signup/retention）。

**设计意图**：折扣的三维（类型、持续时间、适用周期）全部枚举化，Stripe 侧优惠券一一映射（唯一约束）；`redemption_type` 区分拉新优惠与挽留优惠。核销明细在 offer_redemptions 表（`schema.ts:1784-1808`，offer_id/member_id/subscription_id 三外键），offer 行不存计数——使用明细可审计，计数从明细聚合。

**主要查询与索引**：code 唯一索引服务兑换码入口；stripe_coupon_id 唯一保证 webhook 回查时一个 Stripe 优惠券只对应一个本地 offer。

### 7. subscriptions —— 本地订阅意图

**表结构**（`schema.ts:1605-1669`）：常规列 + `type`（枚举 free/comped/paid）、`status`（枚举 active/expired/canceled）、`member_id`/`tier_id`/`offer_id` 外键、`cadence`（枚举 month/year）+ `currency` + `amount`（注释明确：type 不是 paid 时三列为 NULL）、`payment_provider`、`payment_subscription_url`/`payment_user_url`、`expires_at`。

**设计意图**：这是产品语义层的订阅（会员应该有什么），与 Stripe 镜像表（网关实际看到什么）分离。「免费列可空」用可空性表达形态差异而不是拆表。

**主要查询与索引**：member_id 外键（级联删）服务「这个会员的所有订阅」；没有额外复合索引——当前订阅的收敛交给 members_current_subscription 查找表，见第 9 条。

### 8. members_stripe_customers_subscriptions —— 支付网关镜像

**表结构**（`schema.ts:1670-1725`）：常规列 + `customer_id` 外键指向 members_stripe_customers.customer_id（按业务键关联）、`ghost_subscription_id` 外键指向 subscriptions、`subscription_id`（Stripe 侧 ID，唯一）、`stripe_price_id`（带索引）、`status`、`cancel_at_period_end`、`cancellation_reason`、`current_period_end`/`start_date`、`default_payment_card_last4`、`mrr`（unsigned，默认 0）、`offer_id`/`discount_start`/`discount_end`、`trial_start_at`/`trial_end_at`、已废弃的 `plan_*` 五列（注释标注冗余 + 一个列长 bug 的自注 `schema.ts:1722-1724`）。

**设计意图**：Stripe webhook 是异步真相源，镜像表逐字段留档；`mrr` 是反范式指标列。镜像表保留已废弃列不立即删，是「迁移成本 vs 数据历史」的运维权衡。

**主要查询与索引**：subscription_id 唯一保证 Stripe 订阅与本地行一一对应；stripe_price_id 索引反查「这个价格档有哪些订阅」。

### 9. members_current_subscription —— 当前订阅查找表

**表结构**（`schema.ts:1726-1743`）：仅两列——`member_id`（主键、外键 members.id、级联删）+ `subscription_id`（唯一、外键指向镜像表、级联删）。

**设计意图**：webhook 高频乱序到达时「当前订阅」需要复杂的 resolution 规则（活跃优先、created_at 最新优先、id 兜底），与其每次排序不如物化成每会员一行。查询语义由 SQL 视图 members_resolved_subscription 定义（见性能第 6 条）。

**主要查询与索引**：member_id 主键点查（admin 展示当前订阅）；subscription_id 唯一索引防止一个订阅被两个会员认领。

### 10. emails —— 邮件投放任务

**表结构**（`schema.ts:1967-2014`）：常规列 + `post_id`（索引且唯一——与 posts 1:1）、`status`（枚举 pending/submitting/submitted/failed）、`recipient_filter`（LONGTEXT 过滤表达式）、`error`/`error_data`、六个计数列（`email_count`/`csd_email_count`/`preflight_email_count`/`candidate_count`/`preparation_excluded_count`/`delivered_count`/`opened_count`/`failed_count`）、`subject`/`from`/`reply_to`、`html`/`plaintext`/`source`（LONGTEXT）+ `source_type`（枚举 html/lexical/mobiledoc）、`track_opens`/`track_clicks`/`feedback_enabled`、`submitted_at`、`newsletter_id` 外键。

**设计意图**：一封邮件的渲染快照（html/source）与统计计数同表但分工明确——计数由 email_recipients 明细驱动更新。`post_id` 唯一约束在数据库层保证「一篇帖子至多一次投放」。

**主要查询与索引**：post_id 唯一索引服务「这篇帖子的邮件」点查；状态推进由 worker 按主键扫描，无状态索引。

### 11. email_batches —— 投放批次

**表结构**（`schema.ts:2015-2036`）：常规列 + `email_id` 外键、`mailgun_message_id`、`fallback_sending_domain` 布尔、`status`（枚举 pending/submitting/submitted/failed）、`member_segment`（TEXT，过滤快照）、三个计数列（recipient_count/submission_excluded_count/submitted_count）、`error_status_code`/`error_message`/`error_data`。

**设计意图**：一次投放按收件人规模切成多个 API 批次提交给 Mailgun；`member_segment` 把「这批次当时筛了谁」快照下来，回放与审计不再依赖会员表当前状态。

**主要查询与索引**：按 email_id 外键取批次列表；无额外索引——批次量小。

### 12. email_recipients —— 逐收件人状态

**表结构**（`schema.ts:2037-2057`）：常规列 + `email_id`、`member_id`、`batch_id` 外键、四个状态时间戳（`processed_at`/`delivered_at`/`opened_at`/`failed_at`，可空）、`member_uuid`/`member_email`/`member_name`（会员信息快照冗余）。

**设计意图**：把会员 id/email/uuid 冗余进收件人行——投递明细必须比会员的邮箱变更更长寿， webhook 回来时按 email 对得上行。失败明细另拆 email_recipient_failures（`schema.ts:2058-2080`：code/enhanced_code/severity 枚举 temporary/permanent/event_id）。

**主要查询与索引**：六组复合索引（`schema.ts:2049-2056`）各对应一条查询：`(email_id,member_email)` 防重、`(email_id,delivered_at)`、`(email_id,opened_at)`、`(email_id,failed_at)` 按状态筛选、`(member_id,opened_at,email_id)` 与 `(member_id,email_id,opened_at)` 服务「这个会员打开了哪些邮件」及其排序变体。5.82 迁移删掉了三个早期单列索引（delivered_at/opened_at/failed_at）换成这些复合索引。

### 13. post_revisions —— 正式修订历史

**表结构**（`schema.ts:892-933`）：常规列 + `post_id`（带索引）、`lexical`（LONGTEXT）、`created_at_ts`（bigInteger 毫秒）、`author_id` 外键（constraintName 显式命名为 `post_revs_author_id_foreign`，cascadeDelete: false）、`title`、`post_status`（枚举，当时状态）、`reason`（为什么存）、`feature_image`/`feature_image_alt`/`feature_image_caption`、`custom_excerpt`。

**设计意图**：快照「当时的标题、状态、图、摘要 + 为什么存这个版本」，UI 能展示版本间语义差异；author_id 不级联删——作者删除后修订署名保留（可空 + 不级联）。排序键用毫秒 bigInteger 而非 datetime，同一秒多次保存需要毫秒有序。判断：毫秒时间戳做版本序是弱保证，依赖应用层不并发写同一 post。

**主要查询与索引**：只按 post_id 取「这篇帖子的历史」，单列索引即全部；无反向查询。

### 14. mobiledoc_revisions —— 草稿抖动历史

**表结构**（`schema.ts:885-891`）：`post_id`（带索引）、`mobiledoc`（LONGTEXT）、`created_at_ts`（bigInteger 毫秒）、`created_at`。没有更多列。

**设计意图**：编辑器自动保存高频写入，列集最小化让写入路径最窄；与 post_revisions 分表而非一表加 kind 列，因为两者的保留策略（清理周期、数量上限）完全不同。

**主要查询与索引**：post_id 单列索引取最近 N 条草稿；按 created_at_ts 在内存排序。

### 15. comments —— 评论树与审核

**表结构**（`schema.ts:2141-2195`）：常规列 + `post_id` 外键（级联删）、`member_id` 外键（setNullDelete）、`parent_id` 自引用外键（级联删）、`in_reply_to_id` 自引用外键（setNullDelete）、`status`（枚举 published/hidden/deleted，默认 published）、`html`（LONGTEXT）、`edited_at`/`pinned_at`。

**设计意图**：两种自引用语义不同——parent_id 表达树的层级（父删子删），in_reply_to_id 表达「回复谁」（被回复者删除后回复保留、置空）。删除是软删除（status=deleted），member 删除是置空。`pinned_at` 支持置顶。

**主要查询与索引**：六组复合索引对应六条查询路径（`schema.ts:2187-2194`）：`(post_id,parent_id,pinned_at)` 评论列表首屏、`(created_at)` 全站时间线、`(created_at,status,member_id,post_id)` 管理筛选、`(status)` 审核队列、`(in_reply_to_id,status)` 与 `(parent_id,in_reply_to_id,status)` 回复树。审核索引是 6.50 版本化迁移补的（`migrations/versions/6.50/2026-06-18-18-02-46-add-comments-moderation-indexes.ts`），索引随查询演进追加而非建表一步到位。

### 16. members_metafield_values —— 类型化 EAV 的值表

**表结构**（`schema.ts:1532-1588`）：没有自增 id——复合主键 `(metafield_namespace, metafield_key, path, member_id)`；`path` 是复合值的分部键（标量为空串，空串而非 NULL 因为进主键）；`value_text`（TEXT）；`written_by_type`/`written_by_id`（写入来源，故意不加外键——注释写明「provenance 必须比它的原因活得久」，`schema.ts:1561-1563`）；时间列。字段定义在 members_metafields（`(namespace,key)` 复合唯一 + type 枚举 + settings MEDIUMTEXT，`schema.ts:1438-1496`），采集端口绑定在 members_metafield_bindings（`schema.ts:1506-1531`）。

**设计意图**：字段定义用稳定业务键做身份（两个 owner 可以各有一个 `company` 字段），值表主键把 field 放最前——分段过滤（「Newsletter 受众里所有有 company 字段的会员」）按 field 取整段行。value_text 不进索引：TEXT 在 MySQL 只能前缀索引，注释明说不值得（`schema.ts:1576-1577`）。类型校验上移到共享 TypeScript 包。

**主要查询与索引**：主键前缀服务「按字段找所有会员的值」；`member_id` 单列索引（`schema.ts:1579`）服务「这个会员的所有字段值」；级联外键保证删字段时值与绑定一起清理。

## 性能与数据库优化

1. **在线 DDL 加删索引**：6.80 迁移（`ghost/core/server/data/migrations/versions/6.80/2026-11-24-23-29-12-add-member-subscription-browse-indexes.ts`）用 `ALTER TABLE ... ADD/DROP INDEX ..., ALGORITHM=INPLACE` 在大表 members、members_newsletters 上在线变更索引，注释解释「语句不命名 LOCK，MySQL 取最弱允许锁，写不中断；但 Galera 集群（Percona XtraDB Cluster）拒绝 LOCK=NONE」。迁移先 `SHOW INDEX` 探测索引是否已存在，幂等跳过。
2. **复合索引覆盖外键后恢复隐式索引**：同一迁移处理了 InnoDB 的边角行为——新复合索引覆盖外键列后，InnoDB 可能删掉自己的隐式外键索引；回滚路径要先用 `SHOW INDEX` 探测再 `ALGORITHM=INPLACE` 恢复，删复合索引前再反向处理。
3. **删未用索引**：5.82 迁移（`versions/5.82/2024-03-25-16-51-29-drop-email-recipients-non-email-id-indexes.ts`）删除 email_recipients 上 delivered_at/opened_at/failed_at 三个单列索引，配套迁移先建新复合索引再删旧——索引不是越多越好，写放大有成本。
4. **comments 六组复合索引对应六种查询路径**：见骨干表第 15 条；审核索引由 6.50 迁移追加，说明索引随查询演进而补。
5. **多对多关系表建双向复合索引**：members_newsletters 同时建 `(newsletter_id,member_id)` 和 `(member_id,newsletter_id)`（`schema.ts:2136-2139`）——「这期 Newsletter 发给谁」和「这个会员订了哪些」两个方向都要快。
6. **派生查找表 + SQL 视图收敛复杂规则**：members_current_subscription 物化「每会员当前订阅」；views.ts 的 `members_resolved_subscription` 视图用 `ROW_NUMBER() OVER` 窗口函数从 Stripe 镜像表选当前订阅，完整决策规则（排除 incomplete、活跃状态优先、created_at 最新优先、id 兜底，以及「为什么用 created_at 而不是 start_date」）写成五十行注释（`ghost/core/server/data/schema/views.ts:13-58`）。
7. **垂直拆分**：posts_meta 把 SEO/OG 字段从 posts 拆出（`schema.ts:209-246`），降低最热表的行宽。
8. **字段长度纪律**：全库执行 50/191/2000/65535 的长度规范（`schema.ts:1-10`）；正文类才用 LONGTEXT，字段设置 JSON 用 MEDIUMTEXT 并写明理由（`schema.ts:1463`）。
9. **限流与防爆破用表实现**：`brute` 表（key 主键 + firstRequest/lastRequest/lifetime/count，`schema.ts:524-530`）和 `rate_limits` 表（key 主键 + points + expire，expire 建索引，`schema.ts:531-536`）——无 Redis 时用数据库做滑动窗口限流。
10. **outbox 事件外发**：outbox 表（`schema.ts:2423-2440`）status 枚举 + `retry_count` + `(event_type,status,created_at)` 索引服务 worker 扫描；jobs_outbox 表（`schema.ts:3129-3136`）存 envelope + `available_at`，索引 `(submitted_at,available_at)` 服务「捞未提交且已到期」的任务事件。
11. **邮件投递的计数分工**：emails 行内冗余 delivered/opened/failed 等计数（`schema.ts:1985-1993`）；明细下沉到 email_recipients（六组复合索引，`schema.ts:2049-2056`）；批次由 email_batches 切分并快照 member_segment（`schema.ts:2015-2036`）。三层各答一个问题。
12. **超长列的前缀索引**：automated_email_recipients 的 mailgun_message_id（1000 字符）超出 MySQL 索引长度，迁移注释逐字解释了为什么取前缀 31（Mailgun ID 的 `YYYYMMDDHHMMSS.hex@domain` 结构前缀几乎不冲突，且该索引只为性能不为唯一），并注明 SQLite 仍索引全值（`schema.ts:2898-2914`）；gift_deliveries 的 email_provider_message_id 同样处理（`schema.ts:3032`）。
13. **非事务迁移 + 幂等探测**：索引大迁移用 `createNonTransactionalMigration`，up/down 各自先探测再执行，避免 MySQL 上迁移事务包住 DDL 的隐式提交语义混乱。

## 可迁移的建模模式

| 模式 | 一句话 | 本项目证据 |
| --- | --- | --- |
| 状态机 | 内容与生命周期的状态用枚举列表达，合法迁移由应用层守护 | posts.status 五态 + type 组合（`schema.ts:164-170`）、members.status 四态（`schema.ts:951-958`）、jobs.status 四态（`schema.ts:2242-2248`）、gifts.status 六态 + 五个对应时间戳列（`schema.ts:2969-2982`） |
| 审计与历史版本 | 只追加的修订表分「高频草稿」和「低频正式」两张，列集按写入频率裁剪 | mobiledoc_revisions vs post_revisions（`schema.ts:885-933`），后者带 reason 与当时状态快照 |
| 权限与 ACL | RBAC 五表，权限行用 object_type/action_type/object_id 表达对象级动作 | `schema.ts:375-405` |
| 账本与流水 | 会员生命周期逐事件建表留痕，事件列只记「变化量」不记全量快照 | members_created/status/paid_subscription 等 13 张 `members_*_events`（`schema.ts:1161-1372`，如 status 事件记 from_status/to_status）+ 通用 actions 表（`schema.ts:1953-1966`） |
| 计数器与反范式 | 列表页要展示的聚合冗余回主表行内，事件表做真相源 | members.email_opened_count + email_open_rate（`schema.ts:971-973`）、emails 计数列（`schema.ts:1985-1993`）、members_current_subscription 查找表（`schema.ts:1726`） |
| 自定义字段（EAV） | 字段定义用稳定业务键做身份、值表复合主键对齐过滤查询、类型校验上移应用层 | members_metafields/bindings/values 三表（`schema.ts:1438-1588`） |
| 任务与队列、幂等与去重 | 任务表带状态机与队列序号；事件外发走 outbox；令牌用计数列防重放 | jobs 表 `queue_entry`（`schema.ts:2239-2255`）、outbox retry_count + 复合索引（`schema.ts:2423-2440`）、tokens.used_count（`schema.ts:2095`） |
| 身份与凭据映射、限流与配额 | 外部身份逐对象映射成表；凭据独立成表不混入身份；限流可落库 | members_stripe_customers（`schema.ts:1589`起）、api_keys 区分 content/admin（`schema.ts:861-884`）、brute/rate_limits 表（`schema.ts:524-536`） |
| 层级树 | 评论树用 parent_id 自引用 + in_reply_to_id 平铺回复，删除行为分档 | comments 表（`schema.ts:2141-2195`）：parent_id 级联删、in_reply_to_id 置空、status 含 deleted 软删除态 |
| 其他（写明）：SQL 视图收敛查询语义 | 复杂的「选哪一行」规则物化为视图，决策注释写在视图定义旁 | members_resolved_subscription 视图（`ghost/core/server/data/schema/views.ts:13-58`），见性能第 6 条 |

## 来源

- [oss] TryGhost/Ghost @ 9502144，MIT 许可证。快照经 GitHub tarball 获取（只读快照，无 `.git`）；本文所有 `ghost/...` 路径均相对快照根目录，行号以实际读到的文件内容为准。许可证声明见快照内 `LICENSE`（MIT 全文）。
- 主体证据：`ghost/core/server/data/schema/schema.ts`、`ghost/core/server/data/schema/views.ts`、`ghost/core/server/data/schema/commands.ts`、`ghost/core/server/data/migrations/versions/`、`ghost/package.json`、快照根 `LICENSE`。
- [case] 本仓库子域深读：[detail/cms-ghost/content-revision.md](../detail/cms-ghost/content-revision.md)、[detail/cms-ghost/member-growth.md](../detail/cms-ghost/member-growth.md)、[detail/cms-ghost/billing-subscription.md](../detail/cms-ghost/billing-subscription.md)、[detail/cms-ghost/email-delivery.md](../detail/cms-ghost/email-delivery.md)；全部业务表清单见 [detail/cms-ghost/object-map.md](../detail/cms-ghost/object-map.md)。

## 未核实

- star 数（约 56k）来自任务描述，未在本会话核实。
- commit 9502144 无法在快照内复核（无 `.git`），行号基于快照实际文件内容。
- 「191 与 MySQL utf8mb4 索引键长度相关」为判断，快照内无直接文字证据。
- MySQL 8 / SQLite 3 的精确支持版本矩阵未读到（只确认了代码按 MySQL/SQLite 分方言处理）。
- 视图 SQL 只读了规则注释与开头，完整 `ROW_NUMBER()` 实现未逐行核对。
- roles/permissions 五表的关系列未显式声明外键与唯一约束，「关系完整性靠模型层」是基于 schema 文件的推断，Bookshelf 模型层行为未逐文件核对。
- 「in-development.ts 允许未完成表定义先挂开发命名空间」只读到 index.ts 的导出面与文件名，机制细节未读全文，已标注为判断。
- oauth_* 表族中 oauth_client_assertions 与 oauth_jwks 只读到表名与行号范围，列结构未逐列核对；automations 运行表族（automation_runs/automation_run_steps）只读到开头，步骤表列结构未逐列核对。
- posts.slug 的生成/去重策略在 lib/slug 中，未读实现；comments 与 emails 的 worker 状态推进代码未读，状态机「由应用层守护」是 schema 层面的推断。
