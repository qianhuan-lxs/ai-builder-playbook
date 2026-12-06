# Ghost 子域深读：邮件投放（8 张表）

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/email-delivery.md](schema/email-delivery.md)。

覆盖表：newsletters、emails、email_batches、email_recipients、email_recipient_failures、email_spam_complaint_events、email_design_settings、automated_email_recipients。全文路径相对快照根目录；`schema.ts` 指 `ghost/core/server/data/schema/schema.ts`。基线：TryGhost/Ghost @ 9502144（快照经 GitHub tarball 获取）。

## 1. 子域要解决的业务问题

Newsletter 是订阅出版的核心产品：一篇帖子发布的同时可能要发给几万到几十万会员。这带来四个建模问题：投递是长事务（提交给 Mailgun 后状态异步回填），必须拆「任务-批次-收件人」三层；打开/点击/投诉是海量高频事件，明细与统计必须分开存；退信与投诉要让「谁不该再收邮件」全局生效；帖子、Newsletter 刊物、自动化欢迎邮件是三种发送来源，收件人明细表要能统一承载。

## 2. 实体与关系

```mermaid
erDiagram
    newsletters ||--o{ posts : "刊物归属"
    newsletters ||--o{ emails : ""
    posts ||--o| emails : "1:1 投放"
    emails ||--o{ email_batches : "切批提交"
    email_batches ||--o{ email_recipients : ""
    emails ||--o{ email_recipients : ""
    email_recipients ||--o{ email_recipient_failures : "失败明细"
    emails ||--o{ email_spam_complaint_events : ""
    email_design_settings ||--o{ emails : "版式"
    members ||--o{ email_recipients : "收件人"
    welcome_email_automated_emails ||--o{ automated_email_recipients : "自动化邮件"
```

## 3. 每张表的非显然列、约束与索引

### newsletters（`schema.ts:19-133`）

刊物定义表，但列结构里最显眼的是几十个版式列，可分成五组：

- 发送者身份：`sender_name`/`sender_email`/`sender_reply_to`（默认值 'newsletter' 的枚举式选项，`schema.ts:32-34`）。
- 阅读体验开关：`feedback_enabled`、`subscribe_on_signup`、`show_header_icon/title`、`show_excerpt`、`show_comment_cta`、`show_subscription_details`、`show_latest_posts`、`show_share_button` 等十几个 `show_*` 布尔（`schema.ts:30-83`）。
- 字体与对齐：`title_font_category`/`body_font_category` 枚举 serif/sans_serif、`title_font_weight`、`link_style`、`button_style`、`button_corners`/`image_corners`（`schema.ts:54-128`，部分列未逐列核对）。
- 颜色 token：`background_color` 默认 'light'、`button_color`/`link_color` 默认 'accent'、`post_title_color`/`divider_color` 等（`schema.ts:84-131`）——默认值是 token 名而不是色值，渲染层再解析。
- 页脚与徽标：`footer_content` LONGTEXT、`show_badge`、`show_header_name`（`schema.ts:76-81`）。

判断：版式参数全部列化而不是 JSON 大对象——每个参数有默认值、可被 schema 校验（isIn 枚举），代价是加版式项要迁移。`status` 枚举 active/archived、`visibility` 默认 members、`sort_order` unsigned 排序列（`schema.ts:35-49`）——刊物本身也是可排序的运营对象。

### emails（`schema.ts:1967-2014`）

- `post_id` 索引且唯一：一封邮件与一篇帖子 1:1，数据库层保证一帖至多一次投放。
- `source`（LONGTEXT）+ `source_type` 枚举 html/lexical/mobiledoc（`schema.ts:1999-2006`）：邮件正文保留编辑器原始格式，渲染快照另存 html/plaintext。
- 八个计数列：candidate_count（候选收件人）、preparation_excluded_count（准备阶段被排除）、email_count/csd_email_count/preflight_email_count（正式/客服地址/预检）、delivered/opened/failed（`schema.ts:1985-1993`）——投递漏斗的每一级都有列。
- `recipient_filter` LONGTEXT：收件人过滤表达式快照。
- `error_data` LONGTEXT：失败详情可超 TEXT 上限。

### email_batches（`schema.ts:2015-2036`）

`member_segment` TEXT（`schema.ts:2027`）保存这批次提交时的分段过滤快照——回放审计不依赖会员表当前状态；`mailgun_message_id` 记录网关侧消息 ID；错误三列（error_status_code/error_message/error_data）。一次投放按规模切多批提交。

### email_recipients（`schema.ts:2037-2057`）

- `member_uuid`/`member_email`/`member_name` 三列快照（`schema.ts:2046-2048`）：投递明细比会员的邮箱变更更长寿，webhook 回来按 email 对得上行。
- `processed_at`/`delivered_at`/`opened_at`/`failed_at` 四个可空时间戳：收件人级状态机的时间戳列化。
- 六组复合索引（`schema.ts:2049-2056`）：`(email_id,member_email)`（防重/回查）、`(email_id,delivered_at)`、`(email_id,opened_at)`、`(email_id,failed_at)`（按状态筛选）、`(member_id,opened_at,email_id)`、`(member_id,email_id,opened_at)`（会员维度打开历史及其排序）。5.82 迁移删掉了早期三个单列索引（delivered_at/opened_at/failed_at），换成这些复合索引。

### email_recipient_failures（`schema.ts:2058-2080`）

失败明细独立成表：`code`（unsigned 整型 SMTP 码）、`enhanced_code`（如 5.1.1）、`message`、`severity` 枚举 temporary/permanent（默认 permanent）、`event_id`（网关事件 ID，去重定位）。severity 是自动化抑制的依据——permanent 失败进 suppressions。`member_id` 可空：会员删除后失败记录仍挂在 email_recipient_id 上可查。注意该表没有唯一约束声明——同一网关事件重复推送会产生重复行，去重靠 `event_id` 的应用层判断（判断，进未核实）。

### suppressions 与投诉的联动（`schema.ts:2276-2295`、`schema.ts:2296-2315`）

suppressions 按 `email` 全局唯一、`reason` 枚举 spam/bounce、`email_id` 弱关联可空——「这个邮箱不该再收信」是一条以邮箱为身份的独立记录，不依赖 member 存在。email_spam_complaint_events 则按事件留痕（member_id 级联 + email_address 冗余）。判断：事件表负责「何时发生了什么」，抑制表负责「现在的投递策略」，两者分离让投诉历史在会员删除后仍可审计（通过 email_address）。

### email_spam_complaint_events（`schema.ts:2296-2315`）

投诉事件：member_id 外键级联 + `email_address` 冗余 + email_id 外键。投诉落事件表、同时写 suppressions 名单（member_id 级联删后事件消失，但抑制按 email 仍生效）。

### email_design_settings（`schema.ts:2441-2525`）

邮件版式定义：slug 唯一 + 与 newsletters 同族的版式列（背景/按钮/字体/页脚等几十列，列结构未逐列核对）。被自动化欢迎邮件复用（automation_action_revisions.email_design_setting_id 外键，置空删）。

### automated_email_recipients（`schema.ts:2866-2915`）

自动化邮件的逐收件人，与 email_recipients 同构但来源列不同：`automated_email_id`/`automation_action_revision_id`/`automation_run_step_id` 三个可空外键表达「这条收件行来自哪个自动化来源」；`delivered_at`/`opened_at`/`clicked_at` 状态时间戳。`mailgun_message_id` 1000 字符，用前缀索引长度 31（`schema.ts:2898-2914` 注释逐字解释：Mailgun ID 的 `YYYYMMDDHHMMSS.hex@domain` 结构前缀几乎不冲突，索引只为性能不为唯一；SQLite 索引全值）。

### emails 计数列速查（投递漏斗的每一级）

| 计数列 | 含义 | 出处 |
| --- | --- | --- |
| email_count | 计划发送数 | `schema.ts:1985` |
| candidate_count | 候选收件人数（筛选后） | `schema.ts:1988` |
| preparation_excluded_count | 准备阶段被排除数 | `schema.ts:1989` |
| csd_email_count | 客服地址（CSD）测试邮件数 | `schema.ts:1986` |
| preflight_email_count | 预检邮件数 | `schema.ts:1987` |
| delivered_count | 已投递数 | `schema.ts:1991` |
| opened_count | 已打开数 | `schema.ts:1992` |
| failed_count | 失败数 | `schema.ts:1993` |

八个 unsigned 计数列 + `prepared_at`/`submitted_at` 两个阶段时间戳（`schema.ts:1990, 2010`）：投放漏斗的每一步都有独立的数字与时刻，出问题能定位到「候选少了还是投递丢了」。

### email_recipients 列速查

| 列 | 形态 | 意图 | 出处 |
| --- | --- | --- | --- |
| email_id / batch_id | 双外键 | 归属邮件与提交批次 | `schema.ts:2039-2041` |
| processed/delivered/opened/failed_at | 四个可空时间戳 | 收件人状态机的时间戳化 | `schema.ts:2042-2045` |
| member_uuid/email/name | 三列快照 | 投递记录独立于会员变更 | `schema.ts:2046-2048` |
| (email_id,member_email) | 复合索引 | 同封邮件收件人防重/回查 | `schema.ts:2050` |
| (member_id,opened_at,email_id) 等 | 两组会员侧复合索引 | 「这人打开了哪些邮件」及排序 | `schema.ts:2054-2055` |

## 4. 状态机与不变量

- emails.status 四态 pending → submitting → submitted →（failed 回退）：由发送 worker 推进，代码未读，流转规则「未读到」。schema 只有枚举校验（`schema.ts:1971-1977`）。
- email_batches.status 同四态，每批次独立推进（`schema.ts:2020-2026`）。
- email_recipients 的状态不是枚举而是四个时间戳（processed/delivered/opened/failed）——状态即时间戳存在与否，天然支持「历史何时发生」的回填。
- 不变量「一篇帖子至多一次投放」：emails.post_id 唯一。
- 不变量「同一收件人在同一封邮件至多一行」：`(email_id,member_email)` 复合索引（`schema.ts:2050`）——注释未明说唯一，索引名为普通索引，防重靠应用层（判断，进未核实）。
- 不变量「投诉后不再投递」：suppressions.email 唯一名单 + 投递前过滤，过滤代码未读。

## 5. 典型查询与支撑索引

| 查询 | 索引 | 出处 |
| --- | --- | --- |
| 这篇帖子的投放任务 | emails.post_id 唯一索引 | `schema.ts:1969` |
| 这封邮件的批次与状态 | email_batches.email_id 外键 | `schema.ts:2017` |
| 投放后台：某邮件按投递/打开/失败筛选收件人 | email_recipients(email_id,delivered_at/opened_at/failed_at) 三组复合 | `schema.ts:2051-2053` |
| 会员详情：这个会员打开了哪些邮件 | email_recipients(member_id,opened_at,email_id) | `schema.ts:2054-2055` |
| 网关 webhook 按消息 ID 回查（自动化邮件） | automated_email_recipients mailgun_message_id 前缀索引（31） | `schema.ts:2913` |
| 失败归因 | email_recipient_failures.email_recipient_id 外键 | `schema.ts:2062-2067` |
| 刊物列表与门户订阅切换 | newsletters.name/slug 唯一 | `schema.ts:28-31` |
| 投放前查重：该邮箱是否已在本封收件人里 | email_recipients (email_id,member_email) 复合 | `schema.ts:2050` |
| 自动化邮件按来源追溯 | automated_email_recipients 三个来源外键 | `schema.ts:2868-2885` |
| 版式复用：按 slug 取邮件设计 | email_design_settings.slug 唯一 | `schema.ts:2443` |

### 一次大型投放的数据流（判断，依据 schema 结构推断）

发布「发送给邮件订阅者」的帖子 → 创建 emails 行（status=pending，渲染快照与 recipient_filter 落库）→ 计算收件人集合并按规模切 email_batches → 逐批提交 Mailgun（status=submitting→submitted，批次记 mailgun_message_id）→ 逐收件人写 email_recipients（batch_id 归批）→ Mailgun webhook 回填 delivered_at/opened_at/failed_at 与失败明细 → 汇总计数回写 emails 行 → permanent 失败与投诉写 suppressions。worker 代码未读，链路为 schema 推断；其中「批次切分粒度」「计数回写时机」未读到。

## 6. 取舍与坑

- **任务-批次-收件人三层是海量投递的标准形态**：层与层各答一个问题（整封的漏斗统计 / 每次 API 提交的成败 / 每个收件人的状态）。把收件人状态塞 JSON 进 emails 行会在十万收件人时崩掉行宽与并发更新。
- **收件人行冗余会员信息**：member_email/uuid 快照让投递记录独立于会员生命周期（改名、换邮箱、删号都不破坏历史）。照搬要点：冗余列必须在写入时一次成型的窗口里填齐。
- **状态用时间戳而非枚举列**：四个可空时间戳直接回答「每一步何时发生」，webhook 乱序回填也安全（后到的事件填自己的时间戳，不覆盖状态位）。需要「当前处于哪一步」时派生即可。
- **计数列更新风暴**：emails 的八个计数列按批次收件人事件滚动更新，高打开率的大型投放会形成热点行。Ghost 的解法未见专门处理（未读到分片计数），大型系统应考虑分片累加或延迟聚合。
- **前缀索引的边界**：31 字符前缀依赖 Mailgun ID 的格式稳定性——注释明说「冲突可接受，因为只为性能」。换邮件服务商时这个假设要重审。
- **失败 severity 驱动自动化抑制**：temporary/permanent 枚举是「几连退才拉黑」策略的数据基础；抑制动作在应用层（未读代码）。
- **newsletters 版式列族是「配置即列」的极端案例**：几十个 show_*/颜色/字体列带默认值与 isIn 校验（`schema.ts:54-133`）。好处是每个参数有类型、有默认、可校验；代价是每加一个版式开关都要迁移。判断：版式项迭代频繁的产品更适合 JSONB + 共享 schema 校验包，Ghost 选列化与其「静态 schema 描述 + 应用层校验」的体系一致。
- **email_recipients 与 automated_email_recipients 是两张同构表**：newsletter 投放与自动化邮件的收件人明细分开建表而非共用一张加 source 列——两种来源的来源外键不同（batch vs action_revision/run_step）、清理策略不同。照搬时权衡：来源只有两个且结构稳定时，分表比 source 列干净。

## 来源

- [oss] TryGhost/Ghost @ 9502144，MIT 许可证。快照经 GitHub tarball 获取；本文 `schema.ts` 指 `ghost/core/server/data/schema/schema.ts`，行号以实际读到的文件内容为准。

## 未核实

- emails/email_batches 的状态推进 worker 代码未读；「pending→submitting→submitted」流转由谁触发「未读到」。
- email_recipients 的 (email_id,member_email) 索引是否带唯一语义未核实（schema 声明为普通复合索引，防重靠应用层为判断）。
- email_design_settings 的完整列清单未逐列核对（读到了行号范围与 slug 唯一约束）。
- suppressions 的写入时机（bounce 处理器）未读代码。
- newsletters 的版式列族只读了前 130 行中的一部分，后半（button_style 等）确认了存在但未逐列核对。
- 大型投放时 emails 计数列的热点行处理方式未读到专门设计。
