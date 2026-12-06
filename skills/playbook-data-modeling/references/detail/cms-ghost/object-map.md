# Ghost 领域对象全景

> 基线：TryGhost/Ghost @ 9502144（MIT；GitHub tarball 快照）。本文 `路径:行号` 相对快照根目录，只对该 commit 有效。

Ghost 是单站自托管的订阅出版平台：内容发布、Newsletter 投放、会员付费三条业务线共用一套 schema。本文按子域列出快照内全部业务表。

**口径**：数 `ghost/core/server/data/schema/schema.ts`（commit 9502144 对应快照）schema 对象的全部顶层键，共 **117 张**，全部为项目自建表（Ghost 没有 ORM 框架表；登录会话、OAuth、限流虽是基础设施，但都是项目自己建的表，计入）。`views.ts` 里的 SQL 视图不是表，不计。表数数法：`grep -c '^  [a-z_]*: {' ghost/core/server/data/schema/schema.ts`。

每张表都有 24 位字符串主键 `id` 与 `created_at`/`updated_at`（下文不再重复）；少数新表以业务键做主键（tier_requirements、members_metafield_values、automation_action_edges）或无 id 关系表（posts_segments、automation_action_edges）。全文路径相对快照根目录，`schema.ts` 指 `ghost/core/server/data/schema/schema.ts`。

## 内容与修订（12 张）

发布是这条子域的核心问题：一篇帖子有 post/page 两种形态、draft→published→（可选 sent）的状态流、公开或按套餐付费两种可见性，还要支撑多作者、标签、手工策展集合与两级编辑历史。posts 是主体，其余表围绕它做扩展、关联或快照。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/content-revision.md](schema/content-revision.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| posts | 帖子/页面本体 | slug+type 唯一；newsletter_id 外键 | 正文存原始格式+渲染产物双份；状态枚举含邮件终态 sent | 骨干表 1 |
| posts_meta | SEO/OG 元数据 | post_id 外键且唯一（1:1） | 热表垂直拆分 | 骨干表 2 |
| posts_authors | 多作者 | post_id、author_id 外键；sort_order | 关系表带排序，作者顺序是一等内容 | 常规 |
| posts_tags | 帖子-标签多对多 | 双外键；复合索引 (post_id,tag_id)；sort_order | 标签在帖子上有排序 | 常规 |
| tags | 标签定义 | slug 唯一；parent_id 自引用（层级标签）；visibility public/internal | 标签自带完整 SEO 字段（og/twitter/meta），标签页也是落地页 | 常规 |
| collections | 手工策展集合 | slug 唯一 | 与 tags 的自动聚合互补 | 常规 |
| collections_posts | 集合-帖子关系 | 双外键 | 常规 | 常规 |
| snippets | 可复用内容片段 | name 唯一；mobiledoc+lexical 双格式 | 跟随 posts 的双编辑器格式策略 | 常规 |
| redirects | 站点 301 规则 | from 索引；post_id/automation_action_revision_id 置空外键；to_hash 二进制 | automation 来源的重定向用 (revision_id,to_hash) 唯一防重 | 常规 |
| mobiledoc_revisions | 编辑器草稿历史 | post_id 索引；created_at_ts 毫秒排序 | 列集最小化，高频写 | 骨干表 14 |
| post_revisions | 正式发布历史 | post_id 索引；author_id 外键不级联 | 快照当时状态与 reason；毫秒时间戳排序 | 骨干表 13 |
| custom_theme_settings | 主题自定义设置 | (theme,key) 定位；type 枚举 | 键值行而非 JSON 列，类型枚举约束取值形态 | 常规 |

## 会员与增长（19 张）

订阅者是「读者身份」，与 staff（users）完全隔离。这条子域要解决：会员怎么被筛选和分组（标签、分段、自定义字段）、怎么留住（评论、反馈）、增长怎么度量（推荐位、里程碑）、谁不该再收邮件（抑制名单）。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/member-growth.md](schema/member-growth.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| members | 订阅者身份 | email/transient_id/uuid 唯一；status 枚举 free/paid/comped/gift | 计数器列（email_count/opened_count/open_rate）反范式；复合索引对齐后台列表 | 骨干表 4 |
| labels | 会员标签定义 | name/slug 唯一 | 与 posts 的 tags 是两套独立标签体系 | 常规 |
| members_labels | 会员-标签关系 | 双外键级联删；sort_order | 常规 | 常规 |
| segments | 已保存的会员筛选（NQL 过滤） | name/slug 唯一；filter TEXT 存 NQL | 过滤器数据化存 TEXT，不加 schema 约束，靠 NQL 引擎解释 | 常规 |
| posts_segments | 帖子按分段定向（邮件收件人预览） | 复合主键 (post_id,segment_slug)；slug 引用 | 用业务键做外键（slug 可读且稳定） | 常规 |
| members_metafields | 自定义字段定义 | (namespace,key)、(namespace,name) 双唯一；type 枚举 | 字段身份是业务键不是自增 id | 骨干表 16（定义表） |
| members_metafield_bindings | 采集端口→字段绑定 | port 唯一；复合外键级联删；索引显式命名避开 64 字符上限 | 端口与字段解耦，源系统不感知字段改名 | 骨干表 16（绑定表） |
| members_metafield_values | 字段值 | 复合主键 (namespace,key,path,member_id)；member_id 索引 | 复合主键列序对齐过滤查询；provenance 不加外键 | 骨干表 16 |
| suppressions | 邮件抑制名单 | email 唯一；reason 枚举 spam/bounce；email_id 弱关联 | 抑制按邮箱全局生效，独立于会员行 | 常规 |
| mentions | 站外提及（引用通知） | 常规 | 常规 | 常规 |
| milestones | 订阅里程碑（如 100 订阅） | 常规 | 打卡类数据独立成表不塞 settings | 常规 |
| recommendations | 站点推荐位 | 常规 | 常规 | 常规 |
| recommendation_click_events | 推荐位点击事件 | 外键级联 | 常规 | 常规 |
| recommendation_subscribe_events | 推荐位带来的订阅事件 | 外键级联 | 事件与业务对象分离，转化归因可查 | 常规 |
| members_feedback | 帖子反馈（点赞式） | member_id/post_id 外键级联；score unsigned | (member,post) 反馈一票，无唯一约束（由应用层控制） | 常规 |
| comments | 会员评论树 | parent_id 级联、in_reply_to_id 置空；status 含 deleted；六组复合索引 | 两种自引用 + 分档删除行为 | 骨干表 15 |
| comment_likes | 评论点赞 | 双外键级联；score 默认 1 | score 列为「点踩」留位 | 常规 |
| comment_reports | 评论举报 | comment_id 级联；member_id 置空 | 常规 | 常规 |
| members_newsletters | 会员订阅哪些 Newsletter | 双外键级联；双向复合索引 | 双向索引两个方向都快 | 常规 |

## 订阅与计费（23 张）

付费是「本地意图」与「Stripe 现实」的双账本：本地 subscriptions 表达会员应该有什么，Stripe 镜像表表达网关看到什么，查找表收敛出当前生效订阅。套餐、优惠、礼品、机器支付与打赏各有一套小表。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/billing-subscription.md](schema/billing-subscription.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| products | 套餐（tiers） | slug 唯一；monthly/yearly_price 整型分 | 免费套餐也是真实行；deprecated 布尔自省写在注释 | 骨干表 5 |
| offers | 优惠码 | code/stripe_coupon_id 唯一；折扣三维枚举化 | 核销明细单独成表 | 骨干表 6 |
| benefits | 套餐权益文案 | slug 唯一 | 常规 | 常规 |
| products_benefits | 套餐-权益关系 | 双外键级联；(product_id,benefit_id) 唯一；sort_order | 常规 | 常规 |
| tier_requirements | 套餐附加要求（如收货地址） | requirement 业务名主键；tier_scope 枚举 | 「全部付费或指定付费」用枚举而非空列表，防止悄悄扩大范围 | 常规 |
| tier_requirement_tiers | 要求适用的套餐 | 复合主键；双外键级联 | 删除最后一个套餐时要求收敛为空，不扩大 | 常规 |
| subscriptions | 本地订阅意图 | member_id/tier_id/offer_id 外键；type/status 枚举；付费列可空 | 与镜像表分离的「产品语义层」 | 骨干表 7 |
| members_products | 会员-套餐直接授权 | 双外键级联；expiry_at 索引 | comped 会员的授权不走 Stripe，走这张直连表 | 常规 |
| posts_products | 帖子付费门禁 | 双外键级联 | 可见性门禁是关系表不是布尔列——可表达「多个套餐任一可读」 | 常规 |
| members_stripe_customers | 会员↔Stripe 客户映射 | customer_id 业务键被镜像表引用 | 外部身份映射表的标准形态 | 常规 |
| members_stripe_customers_subscriptions | Stripe 订阅镜像 | subscription_id 唯一；mrr 冗余；废弃 plan_* 列 | webhook 真相源的逐字段留档 | 骨干表 8 |
| members_current_subscription | 当前订阅查找表 | member_id 主键 + subscription_id 唯一，仅两列 | 复杂 resolution 物化成一行 | 骨干表 9 |
| stripe_products | Stripe 产品镜像 | stripe_product_id 唯一；product_id 弱关联 | 常规 | 常规 |
| stripe_prices | Stripe 价格镜像 | stripe_price_id 唯一；type 含 one_time/donation | type 枚举覆盖捐赠与一次性付款 | 常规 |
| stripe_checkout_config | 站点级 Checkout 配置 | slug 唯一（单行表） | 单行配置用「slug 定位、首存后续更」模式 | 常规 |
| offer_redemptions | 优惠核销明细 | offer/member/subscription 三外键级联 | 优惠使用历史可审计 | 骨干表 6 提及 |
| pending_checkouts | Checkout 会话暂存 | payload JSON + expires_at 索引 | webhook 回读的暂存区，过期索引服务清理 | 常规 |
| gifts | 礼品订阅 | token 唯一；status 六态 + 五个时间戳；Stripe 双 ID 唯一 | 状态机每个状态都有对应时间戳列 | 常规 |
| gift_deliveries | 礼品邮件投递 | gift_id 唯一（1:1）；status 枚举；outcome 枚举 | 投递结果（delivered/temporary_failed/permanent_failed）独立于发送状态 | 常规 |
| gift_links | 帖子礼品链（历史） | token 主键；post_id 外键 | 「历史」与「活跃指针」分表 | 常规 |
| post_gift_links | 帖子的活跃礼品链 | post_id 唯一保证每帖至多一条活链 | UNIQUE 约束表达业务不变量 | 常规 |
| machine_payment_events | 机器可读支付（协议支付） | (protocol,reference) 唯一；stripe_payment_intent_id 唯一 | 与会员解耦的支付流水，金额/协议/方法自持 | 常规 |
| donation_payment_events | 打赏流水 | email 必填；member_id 可空置空；完整归因列（utm/referrer） | 无会员身份的支付也留痕，归因列齐全 | 常规 |

## 事件账本（13 张）

会员生命周期每次变化都记一行：这张事件表族既是审计日志也是统计真相源（members 行内的计数器由它们驱动）。事件列只记「变化量」（from/to、amount、mrr_delta），不记全量快照。归因列（attribution_*、referrer_*、utm_*）在创建/订阅类事件上重复出现，是市场归因的标准列族。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/event-ledger.md](schema/event-ledger.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| members_created_events | 注册事件（含归因） | member_id 级联；attribution_id 索引；source 枚举；batch_id | 归因列族的标准模板 | 深读[member-growth](member-growth.md) |
| members_subscribe_events | Newsletter 订阅/退订事件 | subscribed 布尔 + newsletter_id 外键；(newsletter_id,created_at) 索引 | 按新闻信维度统计打开漏斗 | 常规 |
| members_cancel_events | 取消事件 | from_plan 字符串（不外键，套餐删除后仍可读） | 取消时的套餐名存字符串保留历史 | 常规 |
| members_payment_events | 支付流水 | amount/currency/source；currency 列长 bug 自注 | 常规 | 常规 |
| members_paid_subscription_events | 付费订阅变化流水 | mrr_delta 记变化量；from_plan/to_plan | MRR 用 delta 而非全量 | 常规 |
| members_subscription_created_events | 订阅创建事件（含归因） | 指向 Stripe 镜像表级联 | 归因列族复用 | 常规 |
| members_status_events | 会员状态迁移 | from_status/to_status 双枚举；batch_id | 状态机的事件化留痕 | 常规 |
| members_product_events | 套餐增删事件 | action 枚举 added/removed；product_id 不级联 | 常规 | 常规 |
| members_login_events | 会员登录事件 | 仅 member_id + created_at | 极简列集，高频写 | 常规 |
| members_email_change_events | 邮箱变更事件 | from_email/to_email 双列 | 常规 | 常规 |
| members_metafield_change_events | 自定义字段变更活动 | written_by 复用值表的词汇；metafields MEDIUMTEXT 存字段名快照 | 记「哪些字段变了」不记值；字段名复制不联表，改名后仍可读 | 常规 |
| members_click_events | 邮件点击事件 | redirect_id 外键级联 | 点击经由 redirects 表归因到链接 | 常规 |
| actions | 通用操作审计 | (resource_type,resource_id) 复合索引；actor 多态；context LONGTEXT | 通用审计表：类型对 + 短动词 + 可选 diff 上下文 | 常规 |

## 邮件投放（8 张）

一篇帖子可以是一次 Newsletter 投放：emails 是投放任务（1:1 挂 posts），email_batches 按 API 提交切批，email_recipients 逐收件人记状态，失败与投诉各有明细表。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/email-delivery.md](schema/email-delivery.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| newsletters | Newsletter 刊物定义 | name/slug 唯一；status 枚举 active/archived；大量版式列 | 版式即列（设计 token 化），而非 JSON 大对象 | 骨干表 10 背景表 |
| emails | 投放任务 | post_id 索引且唯一；status 枚举；八个计数列 | 与 posts 1:1 的唯一约束在数据库层 | 骨干表 10 |
| email_batches | API 提交批次 | email_id 外键；member_segment 快照 | 批次保存当时的筛选条件 | 骨干表 11 |
| email_recipients | 逐收件人状态 | 双外键；member 信息快照冗余；六组复合索引 | 收件人行快照邮箱，比会员表更长寿 | 骨干表 12 |
| email_recipient_failures | 投递失败明细 | email_recipient_id 外键；severity 枚举 temporary/permanent | 退信严重度区分临时/永久，驱动自动抑制 | 常规 |
| email_spam_complaint_events | 垃圾投诉事件 | member/email 双列；email_id 外键 | 投诉落事件表 + 写抑制名单 | 常规 |
| email_design_settings | 邮件版式定义 | slug 唯一；几十个版式列 | 版式参数全部列化，被自动化邮件复用 | 常规 |
| automated_email_recipients | 自动化邮件的逐收件人 | 三个可空来源外键（自动邮件/动作修订/运行步进）；mailgun_message_id 前缀索引（长度 31） | 超长列前缀索引的理由写在注释里 | 常规 |

## 自动化（9 张）

面向会员生命周期的可视化自动化：触发条件 → 动作节点（等待/发邮件）→ 有向边连成流程；每次运行与步进单独留痕，欢迎邮件是它的第一个产品化场景。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/automations.md](schema/automations.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| automations | 自动化流程定义 | status 枚举 active/inactive/archived；slug 唯一可空 | 常规 | 常规 |
| automation_trigger_rules | 触发条件行 | trigger_type/scope/direction 枚举；(automation_id,product_id) 唯一（NULL 重复有意允许） | 注释明说 UNIQUE 对 NULL 放行是有意的 | 常规 |
| automation_actions | 动作节点 | type 枚举 wait/send_email；deleted_at 软删；automation_id restrictDelete | 有运行历史的节点用 restrict 阻止删除 | 常规 |
| automation_action_revisions | 动作内容版本 | (created_at,action_id) 唯一；邮件计数三列 | 节点内容按版本存，运行绑定具体版本 | 常规 |
| automation_action_edges | 节点连线 | 复合主键 (source,target)；双向 restrictDelete | 用边表表达 DAG，无自增 id | 常规 |
| automation_runs | 一次流程运行 | automation_id 外键；status 列族（行号 2693-2719，列结构未逐列核对） | 常规 | 常规 |
| automation_run_steps | 运行的步进 | 关联 run 与 action revision（列结构未逐列核对） | 常规 | 常规 |
| welcome_email_automated_emails | 欢迎邮件定义 | 关联 automations 与 email_design_settings（列结构未逐列核对） | 常规 | 常规 |
| welcome_email_automation_runs | 欢迎邮件运行记录 | 列结构未逐列核对 | 常规 | 常规 |

## 员工与权限（10 张）

staff RBAC 与对外集成凭据。owner/admin/editor/author/contributor 角色是种子数据；权限模型预留了实例级 ACL 但未使用。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/staff-and-permissions.md](schema/staff-and-permissions.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| users | staff 用户 | email/slug 唯一；status 含 warn-1..4 渐进警告；bcrypt 密码列限长 60 | 员工状态有「渐进警告」档位 | 常规 |
| roles | 角色定义 | name 唯一 | 种子行 | 骨干表 3 |
| roles_users | 用户-角色关系 | 双列无外键声明 | 完整性靠模型层 | 骨干表 3 |
| permissions | 权限定义 | name 唯一；object_type/action_type/object_id | 预留实例级 ACL | 骨干表 3 |
| permissions_roles | 角色-权限关系 | 双列无外键声明 | 常规 | 骨干表 3 |
| permissions_users | 用户直授权限（旁路） | 双列无外键声明 | 角色之外的授权旁路 | 骨干表 3 |
| invites | 员工邀请 | token/email 唯一；expires bigInteger；status 枚举 pending/sent | 邀请即「预分配角色的待激活凭据」 | 骨干表 3 提及 |
| api_keys | API 密钥 | secret 唯一；type 枚举 content/admin；integration_id 可空 | integration_id 可空表示内部密钥（不出现在 UI） | 常规 |
| integrations | 外部集成应用 | name/type 列族（行号 821-836，列结构未逐列核对） | 常规 | 常规 |
| webhooks | 出站 webhook | event + target_url + secret + api_version；integration_id 级联 | last_triggered_status/error 留最近一次结果 | 常规 |

## 认证与平台设施（23 张）

登录会话与 OAuth2 服务器新旧两套并存（旧 sessions 与 Better Auth 引入的 user_* 表族、oauth_* 表族），外加任务队列、事件外发、限流、站点设置与应用安装框架。这些是基础设施子域，不单独深读。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/auth-and-platform.md](schema/auth-and-platform.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| sessions | 旧版 staff 会话 | session_id 唯一；session_data 2000 | 常规 | 常规 |
| user_accounts | Better Auth 外部账号 | (provider_id,account_id) 唯一；datetime precision 3 | 注释写明「毫秒必须往返」——第三方框架的精度契约进 schema | 常规 |
| user_sessions | Better Auth 会话 | token 唯一；expires_at 索引；ip/ua/origin | 常规 | 常规 |
| verifications | 验证码/校验 | identifier 索引；expires_at 索引；attempts 计数 | 常规 | 常规 |
| user_two_factors | 二次验证（开发中） | secret/backup_codes TEXT；locked_until | 失败计数 + 锁定时间进表 | 常规 |
| oauth_clients | OAuth 客户端 | client_id 唯一；PKCE/DPoP/ JWKS 列族 | OAuth2 服务器的客户端元数据几乎全列化 | 常规 |
| oauth_resources | OAuth 资源/API | identifier 唯一；TTL/签名算法列 | 常规 | 常规 |
| oauth_client_resources | 客户端-资源授权 | (client_id,resource_id) 唯一；按业务键外键 | 常规 | 常规 |
| oauth_refresh_tokens | 刷新令牌 | token 唯一；revoked/rotated_at/rotation_replay 列族 | 令牌轮换的重放防护列进 schema | 常规 |
| oauth_access_tokens | 访问令牌 | token 唯一；expires_at/revoked；refresh_id 外键 | 常规 | 常规 |
| oauth_consents | 用户对客户端的授权同意 | client_id+user_id 组合（列结构未逐列核对） | 常规 | 常规 |
| oauth_client_assertions | 客户端断言（列结构未逐列核对） | 未核对 | 常规 | 常规 |
| oauth_jwks | JWKS 密钥（列结构未逐列核对） | 未核对 | 常规 | 常规 |
| tokens | 登录魔法链接令牌 | token 索引；uuid 唯一；used_count/otc_used_count | 计数列区分普通使用与一次性码 | 常规 |
| brute | 登录防爆破计数 | key 主键 + first/lastRequest + lifetime/count | 无 Redis 的数据库限流 | 常规 |
| rate_limits | 通用限流 | key 主键；points；expire 索引 | expire 索引服务过期扫描 | 常规 |
| jobs | 内部任务 | name 唯一；status 枚举 queued/started/finished/failed；queue_entry | queue_entry 保队列入队顺序 | 常规 |
| outbox | 领域事件外发 | status 枚举 + retry_count；(event_type,status,created_at) 索引 | 事务性 outbox 轻量实现 | 常规 |
| jobs_outbox | 任务事件外发 | envelope + available_at；(submitted_at,available_at) 索引 | 「未提交且已到期」的捞取索引 | 常规 |
| settings | 站点设置键值表 | group 枚举（core/email/labs/members…）（完整列未逐列核对） | 分组枚举约束键的归属 | 常规 |
| tinybird_syncs | 数据同步游标 | table_name 唯一；last_synced_updated_at/last_synced_id | CDC 游标落表，断点续传 | 常规 |
| app_installations | 应用安装记录 | current_app_id 唯一可空（活跃安装唯一，历史行共享 NULL）；revision 计数 | 「永不删除，重装加新行」的审计型安装模型 | 常规 |
| app_installation_manifests | 应用清单版本 | installation_id 外键；digest SHA-256；source 枚举 | 只追加清单，精确回答「当时批准了什么」 | 常规 |

## 来源

- [oss] TryGhost/Ghost @ 9502144，MIT 许可证。快照经 GitHub tarball 获取；本文所有路径相对快照根目录。
- [oss] 同库深读：[content-revision.md](content-revision.md)、[member-growth.md](member-growth.md)、[billing-subscription.md](billing-subscription.md)、[email-delivery.md](email-delivery.md)；卡片见 [cards/cms-ghost.md](../../cards/cms-ghost.md)。

## 未核实

- settings 表、integrations、oauth_consents/client_assertions/jwks、automation_runs/automation_run_steps、welcome_email_* 表只读到表名与部分行号，逐列结构未核对——表中已注明。
- 深读文件只覆盖四个核心子域；事件账本、自动化、认证设施的行为细节（worker 状态推进、触发求值）未读代码。
- 每张表的行数规模、生产分布未核实（快照是代码不是数据）。
