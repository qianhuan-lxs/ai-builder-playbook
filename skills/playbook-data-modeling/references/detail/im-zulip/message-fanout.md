# 子域深读：Zulip 的消息流与扇出（Message / UserMessage / Recipient）

> 基线：zulip/zulip @ a33a3a5（快照经 GitHub tarball 获取，Apache-2.0）。`路径:行号` 相对快照根目录，只对该 commit 有效。

> 本篇涉及的 3 个子域，每张表的全部字段分别见 [schema/message-fanout.md](schema/message-fanout.md)、[schema/topics.md](schema/topics.md)、[schema/archival.md](schema/archival.md)。

## 1. 子域要解决的业务问题

聊天产品的消息域要同时回答三个互相冲突的问题：

- **写路径要快**：一条频道消息有 N 个收件人，发送延迟必须不随 N 线性恶化。
- **读路径要准**：话题级未读数、星标、折叠、被 @ 提醒、搜索「我收到过的消息」，每个功能都要精确到「这条消息对这个用户是什么状态」。
- **删得掉、恢复得了**：组织要保留策略（比如只留一年），删除必须是可恢复的两阶段操作。

Zulip 的答案是三个表的分工：`Recipient` 把「收件人是什么」抽象成一行，`Message` 只存消息本体，`UserMessage` 把「每个收件人和这条消息的关系」扇出成行（`(user_id, message_id, flags)`，flags 是整型位域）。官方子系统文档对这个权衡有完整叙述：扇出行让全部关键查询都能靠索引完成，代价是写放大——每 2000 个订阅者约 1 秒发送延迟（`docs/subsystems/sending-messages.md:260-300`）。

## 2. 实体与关系

```mermaid
erDiagram
    Recipient ||--o{ Message : "收件目标"
    Recipient ||--o{ Subscription : "订阅者"
    DirectMessageGroup ||--o| Recipient : "群聊 1:1"
    Stream ||--o| Recipient : "频道 1:1"
    Message ||--o{ UserMessage : "扇出"
    UserProfile ||--o{ UserMessage : ""
    Message ||--o{ SubMessage : "附属小部件"
    Message ||--o{ UserTopic : "话题策略(经 recipient+topic)"
    ArchiveTransaction ||--o{ ArchivedMessage : "归档"
    ArchivedMessage ||--o{ ArchivedUserMessage : "影子扇出"
```

写一条消息的代码路径（`zerver/actions/message_send.py`）：计算收件人集合 → 按各类通知条件算出每人 flags → 为长期不活跃用户跳过零 flags 行（`:1017-1026`）→ `bulk_insert_ums` 一次批量插入（`:1284`，实现 `zerver/lib/user_message.py:52-83`）。读路径则几乎总是先查 `UserMessage`（它是「这个用户的消息宇宙」的索引），需要正文时才 join `Message`。

## 3. 每张表的非显然列、约束与索引

### Recipient（`zerver/models/recipients.py:15-53`）

- `type_id` 整数 + `type` smallint：手写多态外键。type=2 指向 Stream.id，type=3 指向 DirectMessageGroup.id。不用 Django GenericForeignKey 的好处：`type_id` 保持可 join 的整数列，`(type, type_id)` 有唯一约束兜底。
- 1:1 私聊也是 DirectMessageGroup（两人组），没有单独建模；群聊成员集合 = Subscription 表里挂在这个 Recipient 上的用户集合（`recipients.py:104-117`）。

### DirectMessageGroup（`recipients.py:104-140`）

- `huddle_hash`：成员 user_id 去重排序后逗号拼接、SHA1 十六进制（`recipients.py:137-140`）。成员集合 → 一行对象的映射靠这个哈希完成，N 人群聊不会产生组合爆炸。
- `group_size` 冗余成员数，查找时可作附加条件（`recipients.py:249-263`）。
- 并发不变量：批量 get_or_create 在事务内先查后 `bulk_create(ignore_conflicts=True)`，再回查补 id；插入按哈希排序，注释写明「一致顺序避免并发建同一组时死锁」（`recipients.py:203-246`）。

### Message（`zerver/models/messages.py:25-131, 167-280`）

- `realm` 冗余列：注释明说是为索引与分片（`:33-38`）；跨 realm 机器人消息是唯一例外。
- `subject`（话题名）：私聊消息的话题值不是空串而是 `\x07`——空串占比高会让计划器放弃话题索引走全表扫描（`:61-74`）。
- `content` + `rendered_content` 双份存储：原始 Markdown 与渲染 HTML；`rendered_content_version` 留给批量重渲染。
- `edit_history`：JSON 编码的编辑史内联在行内（`:105-107`），不是版本表；编辑是低频操作。
- 四个内容布尔 `has_attachment`/`has_image`/`has_link`/`is_channel_message` 都带索引：它们是批处理过滤条件和部分索引谓词（`:110-116`）。
- 索引清单见卡片骨干表解读；全部复合索引带业务用例注释（`:188-273`）。

### UserMessage（`messages.py:456-692`）

- `id` 独立 BigAutoField：每行有自己的 bigint 主键，与 message id 无关（`:457`）。
- `flags` 位域 13 位：read、starred、collapsed、mentioned、stream/topic wildcard、group_mentioned、has_alert_word、historical、is_private、active_mobile_push_notification、hide_link_previews，另有 2 个已废弃清零位（`:468-498`）。纪律：`NON_API_FLAGS` 不出 API、`NON_EDITABLE_FLAGS` 建行后不可改（`:499-515`）。
- `historical` 位：订阅晚于发送时补建的行带此标记，用于界面还原「你订阅之前的历史」分界（`:482-487`）。
- `is_private` 位：收件类型的反范式复制，支撑「某用户私聊消息」专用索引（`:488-491`）。
- 索引：`unique (user_profile, message)`；`user_profile` 显式 `db_index=False`（前缀覆盖，见 `:459-466`）；10 个以位运算为 WHERE 的局部索引（`:577-651`）。

### SubMessage / OnboardingUserMessage / Draft / ScheduledMessage

- SubMessage 是「附属内容」通用行（投票、小游戏），`msg_type` + `content`，不为主功能加列（`messages.py:317-339`）。
- OnboardingUserMessage 只存 (realm, message, flags 子集)，新用户入组织时按模板复制欢迎消息的已读/星标状态（`:828-839`）。
- Draft 挂 Recipient 而非 Stream，所以群聊草稿也能表达（`zerver/models/drafts.py:12-21`）。
- ScheduledMessage 表结构未逐列核对（`zerver/models/scheduled_jobs.py:152`），已知 Attachment 用 M2M 引用它保证定时消息可带附件（`messages.py:797-799`）。

## 4. 状态机与不变量

- **消息 flags 的写入纪律**：发送时一次性定型 `mentioned`/`has_alert_word`/`historical` 等（`NON_EDITABLE_FLAGS`，`messages.py:504-515`）；可变位（read/starred/collapsed 等）由 `do_update_message_flags` 走 `select_for_update` 按 message_id 排序的行锁更新（`messages.py:658-677`），防止并发「全部已读」死锁。
- **扇出行的存在性不变量**：活跃用户收到的消息必有 UserMessage 行；long_term_idle 用户可以有缺口，缺口在软激活时按 `last_active_message_id`（`zerver/models/users.py:633-639`）补齐。发送端跳过零 flags 行的守卫在 `create_user_messages`（`message_send.py:1017-1026`）：被 @、有推送/邮件通知、私聊消息都不跳。
- **幂等不变量**：所有批量插入带 `ON CONFLICT DO NOTHING`（`user_message.py:73-83`），唯一键 `(user_profile, message)` 保证重放安全；群聊组创建用 `ignore_conflicts` + 回查（`recipients.py:218-246`）。
- **归档两阶段不变量**：删除先把整组行搬进 `Archived*` 并记 `ArchiveTransaction`（`restored=False`），确认后由清理任务物理删除；`restored=True` 可整体还原，`protect_from_deletion` 豁免自动清理（`messages.py:129-166`）。附件是例外：影子表不挂事务，孤儿附件由独立第二步清理（`:773-791`）。

## 5. 典型查询与支撑它的索引

| 查询 | 路径 | 支撑索引/手法 |
| --- | --- | --- |
| 某用户全部未读 | `get_raw_unread_data`（`zerver/lib/message.py:897-983`） | `zerver_usermessage_unread_message_id` 局部索引（未读位=0 才入索引）+ `SET enable_bitmapscan TO off` + CTE 内 `LIMIT 50000` |
| 某用户星标消息 | `get_starred_message_ids`（`message.py:882`） | `zerver_usermessage_starred_message_id` 局部索引，谓词用 `where_flag_is_present` 拼出与索引逐字一致的 `flags & bit <> 0`（`messages.py:522-535`） |
| 话题内上下文消息 | `get_context_for_message`（`messages.py:302-311`） | `(realm, recipient, Upper(subject), id DESC) WHERE is_channel_message` 部分索引，注释直接写「Uses index」 |
| 发消息时找活跃订阅者 | Subscription 条件索引 | `(recipient, user_profile) WHERE active AND is_user_active`（`zerver/models/streams.py:423-431`） |
| 群聊成员反查 | `bulk_get_direct_message_group_user_ids`（`recipients.py:78-101`） | Subscription 的 (user_profile, recipient) 唯一键 + recipient FK |
| 批量插入扇出行 | `bulk_insert_ums` / `bulk_insert_all_ums`（`user_message.py:52-108`） | 绕过 ORM 用 execute_values / CROSS JOIN UNNEST，实测 15 倍提速；按 message_id 排序防外键行锁死锁 |

## 6. 取舍与坑

- **扇出 vs 读位点**：Zulip 选扇出是因为话题级未读和精确搜索是核心卖点。照搬前提是你真的需要「每用户每消息」的精确状态；只需要「读到哪」的话，位点方案便宜一个数量级。
- **软停用不是免费的**：它把复杂度转移到了软激活路径（补行、修 flags）。自建时若没有 Zulip 这样的回访补齐代码，跳行会造成永久性的未读数错。
- **`\x07` 这类魔法值要写进所有读写方**：私聊话题是控制字符，客户端展示层必须知道怎么翻译成「无话题」；散落的约定容易漏。
- **局部索引依赖查询谓词逐字匹配**：ORM 的位运算表达式（`flags & 2 = 2`）匹配不上索引谓词，所以查询代码必须走 `where_flag_is_present` 手拼 SQL（`messages.py:522-531`）。换 ORM 或改位编号都会静默失去索引。
- **归档表是双倍存储**：保留策略删除前数据在 Archived* 表里住着；磁盘预算要按「待删除峰值」翻倍考虑。

## 6.5 附：索引与 flags 速查

### Message 的复合索引清单（`zerver/models/messages.py:188-273`，名称即注释）

| 索引（列序） | 服务的查询 |
| --- | --- |
| GIN `search_tsvector`，`fastupdate=False` | 全文检索（`:189-190`） |
| `(realm_id, recipient_id, id)` | 跨频道移动消息、频道标记已读的按序分批扫描（`:191-200`） |
| `(realm_id, recipient_id, date_sent)` | 摘要邮件与归档，按频道分组（`:201-208`） |
| `(realm_id, sender_id, recipient_id)` | 导出、按发件人清理用户消息、欢迎机器人（`:209-219`） |
| `(realm_id, date_sent)` | 分析与保留策略（`:220-225`） |
| `(realm_id, Upper(subject), id DESC) WHERE is_channel_message` | 跨频道按话题搜索（大小写不敏感）（`:226-234`） |
| `(realm_id, recipient_id, Upper(subject), id DESC) WHERE is_channel_message` | 频道内话题消息（`messages_for_topic` 等）（`:235-246`） |
| `(realm_id, recipient_id, subject, id DESC) WHERE is_channel_message` | 最近话题列表，后处理合并大小写变体（`:247-256`） |
| `(realm_id, id DESC)` | 首条可见消息 id 计算（`:257-262`） |
| `id WHERE edit_history IS NOT NULL` | 重写编辑史的迁移专用（`:263-272`） |

### UserMessage 的 flags 位与局部索引对照

| flags 位 | 对应局部索引（`messages.py:577-651`） |
| --- | --- |
| starred | `(user_profile, message) WHERE flags & starred` |
| mentioned / wildcard / group | 各自一个，另有「任意提及」的 OR 组合索引与四 mentions 合并索引（`:603-620`） |
| read（取反） | 未读索引 `WHERE flags & read = 0`（`:591-596`） |
| has_alert_word | 提醒词索引（`:597-602`） |
| is_private | 私聊索引（`:621-626`） |
| is_private 且未读 | 双条件索引（`:627-635`） |
| active_mobile_push_notification | 用户维度与 message 维度各一个（`:636-650`） |

### 消息编辑与删除的设置面（读扇出表前先知道的可变语义）

- 编辑开关与时限：组织级 `allow_message_editing` + `message_content_edit_limit_seconds`（NULL=不限，`zerver/models/realms.py:445-451`）、删除时限 `message_content_delete_limit_seconds`（`:435-443`）。
- 编辑史可见性是组织策略枚举（all/moves/none，`realms.py:453-457`），读取端经 `visible_edit_history_for_message` 过滤（`zerver/lib/message.py:253`）。
- flags 解码是热路径：`flags_list_for_flags` 按位掩码一次循环，注释写明朴素实现会拖慢发送（`zerver/models/messages.py:559-571`）。
- 归档事务的类型：保留策略触发（RETENTION_POLICY_BASED）或手动（MANUAL），`realm` FK 仅前者携带（`messages.py:139-146`）。

### 附属表的读写约定

- SubMessage / ArchivedSubMessage、Reaction / ArchivedReaction 成对存在：读取端的 `get_raw_db_rows` 都按 `message_id IN (...)` 批量取并按 message_id/id 排序，注释写明顺序对齐是为了客户端免排序（`messages.py:334-339`）；Reaction 版本还显式说明按 id 排序让客户端按回应先后展示（`:413-425`）。
- 归档侧的成对表只由归档代码写入，永不参与在线查询——判断：这让「读现役表」的索引集可以不带归档语义，两代表各自按负载建索引。

- OnboardingUserMessage 的 flags 模板只有三个位（read/historical/starred，`messages.py:838-839`）：欢迎消息给新用户时的「已读或加星」语义子集，不是全 flags 复制。
- Draft 的 `recipient` 是 SET_NULL（`zerver/models/drafts.py:17-18`）：收件频道/群聊被删时草稿保留但退化为「无目标草稿」，不级联删除用户输入。

## 来源

- [oss] zulip/zulip @ a33a3a5，快照经 GitHub tarball 获取，Apache-2.0（快照 `LICENSE`）。
- [doc] 快照内官方子系统文档 `docs/subsystems/sending-messages.md`（扇出模型与软停用动机，`:260-300`）。
- [doc] 快照内官方子系统文档 `docs/subsystems/unread_messages.md`（未读同步设计）。

## 未核实

- `ScheduledMessage`、`ScheduledEmail` 的列清单未逐列核对（只确认类位置）。
- 软激活（补齐 UserMessage 行）的具体代码路径未读（线索：`UserProfile.last_active_message_id`，`zerver/models/users.py:638-639` 与 `docs/subsystems/sending-messages.md` 的 soft-reactivation 小节）。
- `get_messages_with_usermessage_rows_for_user` 等读路径函数只确认存在（`zerver/lib/message.py:823`），未读实现。
