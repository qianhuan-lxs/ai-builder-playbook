# Ghost 子域深读：会员与增长（19 张表）

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/member-growth.md](schema/member-growth.md)。

覆盖表：members、labels、members_labels、segments、posts_segments、members_metafields、members_metafield_bindings、members_metafield_values、suppressions、mentions、milestones、recommendations、recommendation_click_events、recommendation_subscribe_events、members_feedback、comments、comment_likes、comment_reports、members_newsletters。全文路径相对快照根目录；`schema.ts` 指 `ghost/core/server/data/schema/schema.ts`。基线：TryGhost/Ghost @ 9502144（快照经 GitHub tarball 获取）。

## 1. 子域要解决的业务问题

订阅者（members）是 Ghost 的商业核心，但他们的身份形态比 staff 复杂：可能只有邮箱（Newsletter 读者）、可能付费（订阅状态由 Stripe 异步驱动）、可能是赠送/补偿（gift/comped）。这条子域要解决：会员如何被运营人员筛选和分组（标签、已保存分段、类型化自定义字段）、如何参与内容（评论、反馈）、增长如何度量（推荐位、里程碑）、以及「谁不该再收邮件」如何全局生效（抑制名单）。

## 2. 实体与关系

```mermaid
erDiagram
    members ||--o{ members_labels : "打标签"
    labels ||--o{ members_labels : ""
    members ||--o{ members_newsletters : "订阅刊物"
    newsletters ||--o{ members_newsletters : ""
    members ||--o{ members_metafield_values : "字段值"
    members_metafields ||--o{ members_metafield_values : "(namespace,key)"
    members_metafield_bindings }o--|| members_metafields : "端口绑定"
    members ||--o{ members_feedback : "帖子反馈"
    posts ||--o{ members_feedback : ""
    members ||--o{ comments : "评论"
    posts ||--o{ comments : ""
    comments ||--o{ comment_likes : ""
    comments ||--o{ comment_reports : ""
    segments ||--o{ posts_segments : "帖子定向分段"
    posts ||--o{ posts_segments : ""
```

members 是主体。members_metafields/values/bindings 三表构成类型化 EAV；segments 存 NQL 过滤器表达式（数据化的筛选），posts_segments 让帖子按分段定向投放。

## 3. 每张表的非显然列、约束与索引

### members（`schema.ts:934-981`）

- `transient_id` 唯一（`schema.ts:943`）：访客先以临时身份存在（Newsletter 落地页转换流程），登录/注册后并入正式会员。判断：临时与正式身份同表靠唯一键区分，而不是独立 visitor 表，省一次身份合并迁移。
- `status` 枚举 free/paid/comped/gift（`schema.ts:951-958`）：付费状态是 Stripe webhook 的投影，本地只存结论。
- `email_count`/`email_opened_count`/`email_open_rate`（`schema.ts:971-973`）：反范式计数列，open_rate 带单列索引供后台列表排序。真相源是事件表，计数器由事件驱动更新。
- `email_disabled` + 表级复合索引 `(status, email_disabled)`（`schema.ts:980`）：后台「按状态筛选 + 排除停发」的主查询路径。
- `geolocation`（2000 字符串，`schema.ts:968`）：IP 推断的地理位置存字符串而不是国家码列——只展示不筛选。
- `commenting` TEXT（`schema.ts:977`）：会员级评论权限的 JSON 配置。

### labels / members_labels（`schema.ts:1373-1397`）

会员标签体系，与内容标签（tags）完全独立的两套。关系表带 sort_order；双外键都级联删。没有 (member_id,label_id) 唯一约束——去重靠应用层。

### segments + posts_segments（`schema.ts:1399-1437`）

- segments 的 `filter` 是 TEXT 存 NQL 过滤表达式（`schema.ts:1414-1415`），注释明确「不针对 members 字段做校验」——过滤器数据化，错误的过滤表达式在执行时才失败。
- `slug` 由 segments 服务从 name 生成、唯一、模式 `slugPattern('-')`（`schema.ts:1404-1413`）；posts_segments 用 `(post_id, segment_slug)` 复合主键、slug 引用而非 id 引用——`segment:all-paid` 这类语法里出现的是 slug，让值行直接携带可读键。
- `...sortableBy({ tieBreak: ['created_at'] })`（`schema.ts:1417`）：列表排序由共享 helper 展开，平铺出 sort_order 类列并以 created_at 兜底。

### members_metafields 三表（`schema.ts:1438-1588`）

- 定义表 members_metafields：身份是 `(namespace, key)` 复合唯一 + `(namespace, name)` 复合唯一（`schema.ts:1492-1495`）——两个命名空间可以各有一个 `company` 字段互不冲突；`type` 枚举 short_text/long_text/list/address/phone；`settings` 用 MEDIUMTEXT 存 JSON（`schema.ts:1463` 注释：list 的选项可能超过 TEXT 的 65535 字节）；`member_access` 枚举 none/read/write 控制会员在门户里能否看到/改这个字段，注释注明该表无 Bookshelf 模型、校验由 metafields 服务用 knex 执行（`schema.ts:1471-1475`）。
- 值表 members_metafield_values：复合主键 `(metafield_namespace, metafield_key, path, member_id)`，无自增 id；`path` 是复合值的分部键（标量为空串，空串而非 NULL 因为进主键）；`value_text` TEXT 不进任何索引（`schema.ts:1576-1577` 注释：TEXT 在 MySQL 只能前缀索引，不值得）；`written_by_type`/`written_by_id` 记写入来源、故意无外键——「provenance 必须比它的原因活得久」（`schema.ts:1561-1563`）。
- 绑定表 members_metafield_bindings：`port` 唯一（Stripe Checkout 的采集端口）、复合外键 `(metafield_namespace, metafield_key)` 级联删、复合索引显式命名为 `members_metafield_bindings_metafield_index`（`schema.ts:1515-1521` 注释：knex 自动名会超 MySQL 64 字符索引名上限）。

### suppressions（`schema.ts:2276-2295`）

按 `email` 全局唯一的抑制名单：`reason` 枚举 spam/bounce、`email_id` 弱关联（可空、无级联声明）。退出/投诉先落这张表再影响投递——「谁不该再收邮件」独立于会员状态行，会员删除不影响抑制记录继续生效。判断：members 行内的 `email_disabled` 布尔是读路径冗余（列表页展示与筛选），真相在 suppressions；两处数据的一致性由事件处理顺序保证，直接改 members.email_disabled 不等于合规退订。

### milestones / mentions / recommendations（`schema.ts:2316-2422`）

三个增长小对象：milestones 是订阅里程碑打卡（如 100 订阅者达成，列结构未逐列核对）；mentions 记录站外引用；recommendations 是推荐位（「看看这些朋友的博客」），配套 recommendation_click_events 与 recommendation_subscribe_events 两张事件表做转化归因——「哪个推荐位带来了多少订阅」可独立回答。判断：增长归因走事件表而不是在推荐位行上存计数，与 members 计数器的反范式相反——这里查的是细分归因而非高频列表展示，事件表更合适。

### comments 与评论治理（`schema.ts:2141-2237`）

评论是会员参与的核心场景，建模三要点：`parent_id`（树层级，级联删）与 `in_reply_to_id`（平铺回复谁，置空删）是两种自引用；`status` 枚举 published/hidden/deleted 是内容治理的软删除；`member_id` 的 setNullDelete 是隐私合规的匿名化。`pinned_at` 支持置顶帖组。六组复合索引与三条查询路径的对应关系见第 5 节。comment_likes 带 `score` 默认 1（为点踩预留负分位）；comment_reports 与 likes 同构但 member 可空。

### members_feedback（`schema.ts:2256-2275`）

帖子级反馈（点赞式）：`score` unsigned 默认 0（为负分留位）、(member, post) 双外键级联。没有唯一约束防重复反馈——判断：由应用层 upsert 控制，schema 层留了重复的可能。

### comments / comment_likes / comment_reports（`schema.ts:2141-2237`）

评论树的建模要点（详见卡片骨干表 15 与 [content-revision](content-revision.md) 的对照）：`parent_id`（树的层级，级联删）与 `in_reply_to_id`（回复谁，置空删）是两种语义；`status` 枚举 published/hidden/deleted 实现软删除；`pinned_at` 置顶；member 删除置空。likes 带 `score` 默认 1（点踩预留）；reports 与 likes 同构。comments 有六组复合索引（`schema.ts:2187-2194`），各自对应评论列表、回复树、管理筛选、审核队列四类查询。

### mentions / milestones / recommendations 族（`schema.ts:2316-2422`）

mentions（站外提及通知）、milestones（订阅里程碑打卡）、recommendations（推荐位）与两张事件表（recommendation_click_events、recommendation_subscribe_events，双外键级联）。增长事件与业务对象分离——转化归因（哪个推荐位带来订阅）可从事件表独立查询。列结构仅 milestones 部分核对（`schema.ts:2334-2341`），recommendations 族列结构未逐列核对。

### members_newsletters（`schema.ts:2120-2140`）

会员-刊物订阅关系：双外键级联 + 双向复合索引 `(newsletter_id,member_id)` 与 `(member_id,newsletter_id)`（`schema.ts:2136-2139`）。「这期发谁」和「这人订了哪些」两个方向的列表查询都要快，多对多表值得双向索引。

### members 列清单速查（非显然列）

| 列 | 类型/形态 | 一句话意图 | 出处 |
| --- | --- | --- | --- |
| uuid / transient_id | 各自唯一 | 对外身份 + 临时身份占位 | `schema.ts:936-943` |
| status | 枚举 free/paid/comped/gift | 会员形态，Stripe 投影 | `schema.ts:951-958` |
| expertise / note | 191 / 2000 | 展示头衔与运营备注 | `schema.ts:961-967` |
| geolocation | 2000 字符串 | IP 推断位置，只展示不筛选 | `schema.ts:968` |
| email_count / email_opened_count | unsigned 计数 | 反范式计数 | `schema.ts:971-972` |
| email_open_rate | unsigned + 单列索引 | 列表页排序用 | `schema.ts:973` |
| email_disabled | 布尔 | 读路径的停发开关 | `schema.ts:974` |
| last_seen_at / last_commented_at | 可空时间 | 行为锚点 | `schema.ts:975-976` |
| commenting | TEXT | 评论权限 JSON 配置 | `schema.ts:977` |
| enable_comment_notifications / enable_updates_and_announcements | 布尔 | 会员级通知偏好 | `schema.ts:969-970` |

## 4. 状态机与不变量

- members.status 四态由 Stripe webhook 驱动流转；schema 只存结论，from/to 变化落 members_status_events（`schema.ts:1292-1319`，from_status/to_status 双枚举 + batch_id）。流转规则代码未读，「由 webhook 处理器守护」为判断。
- 不变量「email 唯一」：数据库唯一约束（`schema.ts:944-950`）。
- 不变量「(namespace,key) 与 (namespace,name) 唯一」：定义表复合唯一约束（`schema.ts:1492-1495`）。
- 不变量「一个端口只绑一个字段」：bindings.port 唯一（`schema.ts:1508`）；反向「一个字段可接多个端口」无约束（有意允许多端口合流）。
- comments.status 三态（published/hidden/deleted）由评论管理接口流转；具体接口代码未读。
- suppressions.email 唯一：数据库约束。

## 5. 典型查询与支撑索引

| 查询 | 索引 | 出处 |
| --- | --- | --- |
| 后台会员列表：按状态筛选、排除停发、按注册时间翻页 | members(status,email_disabled)、members(created_at,id) | `schema.ts:980` |
| 会员列表按打开率排序 | members.email_open_rate 单列 | `schema.ts:973` |
| 登录/查找会员 | members.email 唯一 | `schema.ts:944-950` |
| 这期 Newsletter 发给谁 / 这人订了哪些刊物 | members_newsletters 双向复合索引 | `schema.ts:2136-2139` |
| 分段过滤：所有有 company 字段的会员 | members_metafield_values 主键前缀 (namespace,key,path,member_id) | `schema.ts:1578` |
| 这个会员的全部字段值 | members_metafield_values(member_id) | `schema.ts:1579` |
| 帖子评论区首屏 | comments(post_id,parent_id,pinned_at) | `schema.ts:2188` |
| 评论审核队列 | comments(status) | `schema.ts:2191` |
| 给帖子定向的邮件分段 | posts_segments 复合主键 | `schema.ts:1436` |
| 会员详情页：打过的标签 | members_labels 双外键 | `schema.ts:1380-1397` |
| 投递前检查：这个邮箱是否被抑制 | suppressions.email 唯一 | `schema.ts:2278-2284` |
| 推荐位转化归因 | recommendation_subscribe_events 外键（列结构未逐列核对） | `schema.ts:2403`起 |
| 评论互动统计（点赞数） | comment_likes.comment_id 外键 | `schema.ts:2196-2217` |

### 一次 Newsletter 分段发送的完整查询链

判断（依据 schema 与 views/migrations 读到的结构，链路实现未读）：编辑帖子时选定收件分段 → `posts_segments` 定位分段 slug → `segments.filter` 取出 NQL 表达式由 NQL 引擎翻译成 members 过滤 SQL（可能命中 metafield_values 主键前缀或 members 复合索引）→ 发送时逐会员写 members_newsletters 关联与事件。这条链解释了为什么值表主键把 field 放最前、为什么 members 需要三种列表索引——分段发送是会员子域所有索引的共同上级需求。

## 6. 取舍与坑

- **EAV 用「稳定业务键」而不是自增 id 做字段身份**：值表直接携带 (namespace,key)，过滤查询不用先查定义表。代价是字段改名会破坏身份——Ghost 的解法是 name 可改、key 不可改（pattern 约束 `^[a-z0-9_]+$`，`schema.ts:1447`）。照搬时要在产品层锁死 key 的不可变性。
- **值列只有 TEXT 一种**：写简单、查受限——数字/日期过滤靠应用层转换，无法做范围索引。字段多、过滤强的场景（CRM）应学 Notion/Attio 的 typed column 动态 DDL 或 Chatwoot 的 JSONB + 表达式索引。
- **计数器列 + 事件真相源**：members 行内的 email_open_rate 让列表页免于聚合，但每次事件都要同步更新计数，写放大换读加速。事件表是恢复源，计数漂移可重算。
- **抑制名单独立于会员**：会员删除/重建不会绕过投诉抑制。如果抑制藏在会员行的布尔列里，删会员等于洗白投诉记录。
- **members_feedback 无唯一约束**：重复反馈靠应用层挡。高频写路径的 upsert 若有并发窗口，会出重复行——照搬时补一个 (member_id,post_id) 唯一约束更稳。
- **判断：标签与分段、内容标签与会员标签各成体系**，看似重复实则是两类对象（内容分类 vs 用户运营），合并会让两边都别扭。
- **标签体系没有 taggings_count 式计数**：members_labels 不冗余计数，标签使用量要实时聚合——会员标签的用量展示频率低于内容标签，Ghost 在这里没有做反范式（对比：newsletter 订阅有事件表）。判断：反范式要有查询频率支撑，不是每处都值得。
- **评论软删除（status=deleted）+ 会员置空（setNullDelete）双策略**：删评论保留内容壳（展示「已删除」），删会员抹掉个人数据——两种删除的合规语义不同（前者是内容治理，后者是隐私合规），列策略跟着语义走。

## 来源

- [oss] TryGhost/Ghost @ 9502144，MIT 许可证。快照经 GitHub tarball 获取；本文 `schema.ts` 指 `ghost/core/server/data/schema/schema.ts`，行号以实际读到的文件内容为准。

## 未核实

- recommendations、recommendation_click_events、recommendation_subscribe_events、mentions 的列结构未逐列核对（只读了行号范围）。
- members_feedback 的重复控制逻辑未读应用层代码，「由 upsert 控制」为判断。
- 会员登录/魔法链接的流转代码未读；transient_id 的合并流程未读（`members/create` 服务）。
- segments 的 NQL 过滤表达式语法与求值引擎（@tryghost/nql）未读实现。
- comments 状态流转的接口代码未读。
