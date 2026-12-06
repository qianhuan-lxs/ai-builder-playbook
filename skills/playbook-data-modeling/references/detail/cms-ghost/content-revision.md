# Ghost 子域深读：内容与修订（12 张表）

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/content-revision.md](schema/content-revision.md)。

覆盖表：posts、posts_meta、posts_authors、posts_tags、tags、collections、collections_posts、snippets、redirects、mobiledoc_revisions、post_revisions、custom_theme_settings。全文路径相对快照根目录；`schema.ts` 指 `ghost/core/server/data/schema/schema.ts`。基线：TryGhost/Ghost @ 9502144（快照经 GitHub tarball 获取）。

## 1. 子域要解决的业务问题

Ghost 的内容发布要同时回答五个问题：帖子是什么形态（文章还是页面）、发布到什么状态（草稿/定时/已发布/已作为邮件发送）、谁能看（公开或按套餐付费）、谁写的（多作者带顺序）、改过几版（编辑器草稿抖动与作者正式保存）。难点在于这些维度不是正交的——「仅邮件帖子」是一种合法的发布终态，标签和集合既是前台导航也是 SEO 落地页，修订历史必须区分「编辑器自动保存」与「作者主动保存」两种完全不同的写入节奏。

## 2. 实体与关系

```mermaid
erDiagram
    posts ||--o| posts_meta : "SEO 扩展 1:1"
    posts ||--o{ posts_authors : "多作者"
    users ||--o{ posts_authors : ""
    posts ||--o{ posts_tags : ""
    tags ||--o{ posts_tags : ""
    tags ||--o{ tags : "parent_id 层级"
    posts ||--o{ collections_posts : ""
    collections ||--o{ collections_posts : ""
    posts ||--o{ mobiledoc_revisions : "草稿抖动"
    posts ||--o{ post_revisions : "正式修订"
    posts ||--o{ redirects : "变更后的跳转"
    snippets ||--o{ posts : "片段被引用"
```

posts 是唯一的主体表；扩展与关联全部指向它。tags 有 parent_id 自引用（`schema.ts:462`），可做层级标签；collections 是手工策展的有序列表，与 tags 的自动聚合互补。

## 3. 每张表的非显然列、约束与索引

### posts（`schema.ts:134-208`）

- `mobiledoc`/`lexical`/`html`/`plaintext` 四个 LONGTEXT：两代编辑器的原始格式 + 渲染产物 + 纯文本派生。格式演进不丢数据——旧编辑器的帖子和新编辑器的帖子共存一张表，渲染器按来源分发。
- `status` 枚举 `published/draft/scheduled/sent`（`schema.ts:164-170`）：`sent` 是「仅邮件帖子」的终态，邮件报文也走 posts 的版本管理。
- `comment_id`（`schema.ts:153`）：50 长度字符串、非外键——给旧评论系统（Disqus 等）留的锚点。
- `email_recipient_filter` LONGTEXT（`schema.ts:179-183`）：邮件投放的收件人过滤表达式，跟帖不走 emails 表。
- `reading_time` unsigned 整型（`schema.ts:199`）：渲染时算好冗余，前台列表不用重算。
- `published_by`（`schema.ts:187`）：24 位字符串、无外键——发布人 id，不为了审计完整性加约束。
- 约束：`@@UNIQUE_CONSTRAINTS@@ [['slug','type']]`（文章与页面可同名）；`@@INDEXES@@ [['type','status','updated_at']]` + `published_at`/`updated_at` 单列索引（`schema.ts:185-186, 206-207`）。

### posts_meta（`schema.ts:209-246`）

`post_id` 外键且 `unique: true` 是整张表的关键约束——数据库层保证 1:1。其余列（OG/Twitter 卡片六列、meta 标题描述、frontmatter、feature_image_alt/caption、email_subject、email_only）全是「低频编辑、偶发读取」的 SEO 字段，拆出去让 posts 行更短。判断：这是垂直拆分里最保守也最安全的一种——拆出的是纯附属字段，主外键唯一性反而变强了。

### posts_authors（`schema.ts:369-374`）与 posts_tags（`schema.ts:495-501`）

两张关系表都带 `sort_order`（unsigned、默认 0）：作者顺序和标签顺序是前台展示的一等内容，不是实现细节。posts_tags 的复合索引 `(post_id,tag_id)`（`schema.ts:500`）服务「这篇帖子有哪些标签」；反向「这个标签下有哪些帖子」靠 posts 的列表查询（先查 posts 再 join）。

### tags（`schema.ts:446-494`）

- `name` 校验 `matches: /^([^,]|$)/`（`schema.ts:448-453`）——标签名不允许逗号，避免 CSV 导入导出歧义。
- `visibility` 枚举 public/internal（`schema.ts:463-469`）：内部标签（`#internal`）不进前台导航。
- 标签自带完整的 SEO 字段族（og/twitter/meta 六列 + codeinjection 两列）：标签聚合页是独立落地页，需要与帖子同等的卡片控制力。
- `parent_id`（`schema.ts:462`）：类型是 string 无 references 声明——层级标签没有数据库级自引用外键，完整性靠应用层。

### collections + collections_posts（`schema.ts:2342-2370`）

手工策展集合：collections 只有 id/name/slug/description 等（列结构未逐列核对），collections_posts 双外键关系。与 tags 的差别是人工排序与精选，不随规则变化。

### snippets（`schema.ts:2098-2105`）

可复用内容片段：`mobiledoc`（LONGTEXT，NOT NULL）+ `lexical`（可空）双格式跟随 posts 的策略，`name` 唯一。片段被插入帖子后是复制不是引用——因此没有 snippet 与 posts 的外键关系。

### redirects（`schema.ts:2634-2657`）

- `from` 191 带索引（查询主键）；`to` 2000。
- `post_id`/`automation_action_revision_id` 都是 `setNullDelete` 外键：帖子删除后跳转规则保留、来源指针置空。
- `to_hash` binary(32) + `@@UNIQUE_CONSTRAINTS@@ [['automation_action_revision_id','to_hash']]`：自动化邮件改链产生的重定向用「来源修订 + 目标哈希」唯一防重；手写重定向 to_hash 为 NULL，MySQL 唯一约束对 NULL 放行，所以人工规则不受影响。

### mobiledoc_revisions（`schema.ts:885-891`）与 post_revisions（`schema.ts:892-933`）

两张修订表列集差异即写入频率差异：草稿表只有 post_id + 正文 + `created_at_ts`（bigInteger 毫秒）；正式表多出 author_id（constraintName 显式命名 `post_revs_author_id_foreign`、`cascadeDelete: false`——作者删除后署名保留）、title、`post_status`（当时状态枚举）、`reason`（为什么存）、feature_image 族、custom_excerpt。毫秒 bigInteger 而非 datetime，因为同一秒内多次自动保存需要毫秒级有序。

### custom_theme_settings（`schema.ts:2106-2119`）

主题设置键值行：`(theme, key)` 定位、`type` 枚举 select/boolean/color/text/image、`value` TEXT。判断：设置用类型化行而不是 JSON 列，换来按类型渲染编辑控件的能力，代价是行数多。注意该表没有 (theme,key) 复合唯一约束声明——同主题同键的重复行防重靠应用层 upsert（进未核实）。

### collections / collections_posts（`schema.ts:2342-2370`）

手工策展集合：collections 自带 slug（前台路由 /collections/:slug），collections_posts 是双外键关系表——集合内帖子顺序由应用维护（列结构未逐列核对是否有 sort_order，进未核实）。与 tags 的本质差别：tags 是属性（一篇帖子属于多个标签），collections 是有序清单（一篇帖子可进多个清单但展示按清单独立排序）。判断：内容系统里「属性型聚合」与「策展型聚合」分成两套表是常见终点——试图用一套 tag 表加排序字段同时服务两者，会在排序语义上打架。

### 内容与门禁的交界

posts.visibility 列只有 public/默认值（`schema.ts:173-178`，无 isIn 枚举声明），按套餐付费的门禁不在 posts 行上表达，而是 posts_products 关系表（`schema.ts:1143-1160`，属计费子域）——「这篇帖子哪些 tier 可读」是多对多关系。判断：可见性拆成「布尔级粗控（行内列）+ 关系级细控（门禁表）」两层，简单公开场景零额外查询。

## 4. 状态机与不变量

- posts.status 的五态流转（draft→published、draft→scheduled→published、任意→sent）由应用层守护，schema 只有 `isIn` 枚举校验（`schema.ts:164-170`）；迁移代码未读，具体流转规则实现「未读到」。
- 不变量「slug 在 (slug,type) 内唯一」由数据库唯一约束保证（`schema.ts:207`）。
- 不变量「一篇帖子至多一条活跃礼品链」由 post_gift_links.post_id 唯一约束保证（`schema.ts:261-280`，属计费子域但本质是内容-礼品链接）。
- post_revisions 只追加、不更新、不删除（作者删除不级联，`schema.ts:898-905`）。
- 判断：posts.type 与 status 的合法组合（如 page 不能是 sent）没有数据库约束，靠应用层；这意味着直接写库的脚本可能造出非法组合。

### posts 列清单速查（非显然列）

| 列 | 类型/形态 | 一句话意图 | 出处 |
| --- | --- | --- | --- |
| uuid | 36 位唯一 + 索引 | 对外 API 身份，隐藏内部主键 | `schema.ts:136-142` |
| mobiledoc / lexical | LONGTEXT ×2 | 两代编辑器原始格式共存 | `schema.ts:150-151` |
| html / plaintext | LONGTEXT ×2 | 渲染产物与纯文本派生 | `schema.ts:152-154` |
| comment_id | 50 字符串、非外键 | 旧评论系统锚点 | `schema.ts:153` |
| type / status / visibility | 三枚举 | 形态、发布态、可见度 | `schema.ts:157-178` |
| email_recipient_filter | LONGTEXT | 邮件投放的收件人过滤表达式 | `schema.ts:179-183` |
| published_at / published_by | 时间 + 24 位 id（无外键） | 发布动作留痕 | `schema.ts:186-187` |
| custom_excerpt / auto_excerpt | 2000 / 500 | 手动摘要与自动摘要分列 | `schema.ts:188-198` |
| reading_time | unsigned 整型 | 渲染时算好冗余 | `schema.ts:199` |
| codeinjection_head / foot | TEXT ×2 | 主题级代码注入位 | `schema.ts:200-201` |
| custom_template / canonical_url | 100 / 2000 | 模板覆盖与 SEO 规范地址 | `schema.ts:202-203` |
| newsletter_id | 外键 | 帖子归属的刊物 | `schema.ts:204` |

## 5. 典型查询与支撑索引

| 查询 | 索引 | 出处 |
| --- | --- | --- |
| 后台内容列表：按类型按状态按更新时间翻页 | posts(type,status,updated_at) 复合 | `schema.ts:206` |
| 前台「最近发布」 | posts.published_at 单列 | `schema.ts:186` |
| slug 定位（前台路由 /slug/ 且区分 post/page） | UNIQUE(slug,type) | `schema.ts:207` |
| 这篇帖子的修订历史（按时间排序） | post_revisions.post_id / mobiledoc_revisions.post_id | `schema.ts:887, 894` |
| 这篇帖子的作者与标签 | posts_authors / posts_tags 的 post_id 外键 | `schema.ts:369-374, 495-501` |
| 跳转规则命中（middleware 按 from 查） | redirects.from 单列索引 | `schema.ts:2636` |
| 标签聚合页：slug 定位后取帖子 | tags.slug 唯一 → posts_tags(post_id,tag_id) | `schema.ts:454, 500` |
| 编辑器恢复草稿：取该帖最近草稿 | mobiledoc_revisions.post_id + created_at_ts 内存排序 | `schema.ts:887` |
| 版本对比 UI：取两个正式修订 | post_revisions 主键点查 | `schema.ts:893` |
| 主题设置读写（按主题名取全部键值） | custom_theme_settings 逐行 (theme,key)，无复合唯一声明 | `schema.ts:2106-2119` |
| 片段选择器：后台列全部 snippets | snippets.name 唯一索引排序 | `schema.ts:2100` |

判断：posts_tags 的反向查询（这个标签下有哪些帖子）不走关系表的 tag_id 索引——Ghost 的标签页实际先按 slug 定位标签再走 posts 的复合索引取帖子列表，`schema.ts:500` 的 `(post_id,tag_id)` 索引服务于帖子侧的完整性校验与删除清理；tag_id 方向未单独建索引，说明反向列表查询有别的路径（未读到实现）。

## 6. 取舍与坑

- **四份正文列是「演进兼容」的代价**：mobiledoc/lexical 并存说明 Ghost 经历了一次编辑器换代，选择共存而不是迁移旧文。照搬前想清楚：你的团队是否有能力长期维护两套渲染器。新项目一般只需一份原始格式 + 一份渲染产物。
- **修订表分两张是按写入频率裁剪列集**：草稿抖动每次自动保存都要 INSERT，列越少越好；正式修订低频但语义丰富。合成一张表加 kind 列看似简单，但清理策略（草稿保留 N 天、正式永久）会互相干扰。
- **垂直拆分 posts_meta 是渐进优化**：先有 posts 宽表，字段长到影响热表行宽才拆。新项目不必一上来拆，但要在加第 10 个 SEO 字段前想好出口。
- **关系表带 sort_order 是内容系统的隐性需求**：作者顺序、标签顺序都需要稳定展示顺序，sort_order + 应用层重排比 JSON 数组列可查询、可比对。
- **redirects 的 to_hash 唯一约束只对自动化来源生效**：NULL 放行的人工规则不参与防重。用「部分列唯一」表达「只有某来源需要防重」是 MySQL 无部分索引时的替代手法。
- **双长度设计（库 2000 / 校验 255）是防御性余量**：posts.title、meta_title 等列库内放宽到 2000，应用校验收紧到 255——数据库迁移昂贵、校验规则可随时调整，宽库窄校验让「以后想放宽校验」零迁移成本。
- **修订表的容量判断**：修订只追加且正文是 LONGTEXT，一个高频编辑的站点一年可累积数 GB 修订。Ghost 的清理策略未读到实现；照搬时应预设草稿保留窗口（如 90 天）与数量上限的清理 job，否则备份与迁移会被修订表拖垮。
- **层级标签（tags.parent_id）没有外键声明**：`schema.ts:462` 的 parent_id 类型 string、无 references——悬空引用可能在删父标签后出现，依赖应用层清理。照搬时应补自引用外键。

## 来源

- [oss] TryGhost/Ghost @ 9502144，MIT 许可证。快照经 GitHub tarball 获取；本文所有 `schema.ts` 路径指 `ghost/core/server/data/schema/schema.ts`，行号以实际读到的文件内容为准。

## 未核实

- posts 状态流转的具体规则（定时发布的调度器行为）未读应用层代码。
- collections、collections_posts 的完整列清单未逐列核对。
- mobiledoc_revisions 与 post_revisions 的保留/清理策略（是否有清理 job）未读到。
- tags.parent_id 层级标签的查询实现（是否递归）未读代码。
- 「片段插入帖子是复制不是引用」为判断（依据是 snippets 与 posts 间无外键关系），未读编辑器代码确认。
