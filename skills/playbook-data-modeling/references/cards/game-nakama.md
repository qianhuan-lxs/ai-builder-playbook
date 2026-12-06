# Nakama：游戏服务器 的数据建模与数据库优化

> 一句话定位：Nakama 是 Heroic Labs 开源的分布式游戏服务器（Go 1.x + PostgreSQL，单库承载用户、社交图谱、聊天、KV 存储、排行榜、钱包、IAP、管理控制台），最值得学的是：把「排序维度塞进复合主键」让排行榜免排序扫描、storage 的 md5 版本列乐观并发控制、JSONB 钱包 + FOR UPDATE 锁行 + 批量账本的写路径。

## 概况

| 项 | 内容 |
| --- | --- |
| 仓库 | heroiclabs/nakama @ commit `0425901`（GitHub 只读快照，无 .git，commit 由任务指定）。快照经 GitHub tarball 获取 |
| 行业 | 游戏服务器 / 实时多人游戏后端（BaaS） |
| 快照内容核对 | 任务线索说「server/*.go 里搜 CREATE TABLE」：实际建表 SQL 在 `migrate/sql/*.sql`（sql-migrate 格式，20 个文件），`server/*.go` 是查询与事务代码；快照内无 `docs/` 目录，官方文档语义以代码注释为准 |
| 技术栈与数据库 | Go（`go.mod`）、PostgreSQL（pgx/v5 驱动，`vendor/github.com/jackc/pgx`）；仅支持 Postgres 单一数据库，DDL 用裸 SQL 迁移而非 ORM 抽象；会话不落库（JWT/内存，无 session 表） |
| 许可证 | Apache-2.0。依据：快照 `LICENSE` 第 1-2 行 "Apache License / Version 2.0, January 2004"；各迁移文件头同样声明 Apache License 2.0（如 `migrate/sql/20180103142001_initial_schema.sql:2-14`） |
| 规模 | GitHub 约 13.8k star（任务给定，未在快照内核实）。表数量：**19 张**（按迁移 Up 段重放后的最终 schema）。数法：`grep -rhoiP "CREATE TABLE (IF NOT EXISTS )?\K\"?\w+\"?" migrate/sql/*.sql \| sort -u \| wc -l` = 20 个建表表名，剔除 `purchase_receipt`（它在 `20210416090601-purchase.sql:18` 的 Up 段被 DROP、由 `purchase` 取代，重新 CREATE 只在该文件 Down 段）后为 19 |
| Schema 文件在哪 | 建表：`migrate/sql/20180103142001_initial_schema.sql`（12 张核心表）+ 19 个增量迁移；查询与事务：`server/core_wallet.go`、`server/core_leaderboard.go`、`server/core_storage.go`、`server/core_friend.go` 等；排行榜排名缓存在 `server/leaderboard_rank_cache.go`（内存跳表，不落库） |
| 值得对照阅读 | 短链侧的分桶计数器对照读 `cards/shortlink-shlink.md`；支付侧的幂等与状态机对照读 `cards/payment-jeepay.md` |

## 这个项目要解决的建模难题

1. **排行榜的写与排序**：海量玩家高频提交分数，查询要按分数区间取排名——如何让「写一条成绩」是原子 upsert、让「取前 N 名/某人排名」不排序全表。
2. **KV 存储的并发写**：客户端与服务器运行时（Lua/Go 插件）会并发写同一个对象，需要乐观并发控制（OCC）和按所有者/公共范围的权限位。
3. **钱包的一致性**：余额是 JSONB 文档（任意货币/道具键），变更必须「余额扣减 + 账本追加」原子完成，且并发扣款不能把余额减成负数。
4. **社交图谱**：好友、拉黑、群组成员/申请/封禁都是带方向的边，还要按状态分段翻页——边表主键怎么设计决定了查询形态。
5. **周期性榜单**：榜单按 cron 周期重置，历史周期成绩还要可查——把「周期」建模成记录的一个维度而不是删数据。
6. **聊天与通知的保留**：聊天按房间（stream）聚簇、按时间清理；通知按用户聚簇、按时间翻页。
7. **单数据库选型**：与 Shlink（四库可移植）、Jeepay（仅 MySQL）对照，Nakama 选了「只支持 Postgres」——JSONB、数组 unnest、复合主键排序这些手法都建立在放弃跨库抽象之上，换取更深的能力利用（判断：对照归纳）。

## 核心实体关系

读图约定：`USERS` 是全库的引力中心，除控制台四表与榜单定义外，所有表都经 `user_id` 外键挂在它下面且 `ON DELETE CASCADE`；`}o..||` 表示无真实外键的多态关联。`disable_time`/`expiry_time` 用「epoch 默认值」表达「未禁用/永不过期」。

```mermaid
erDiagram
    USERS ||--o{ USER_DEVICE : "设备/登录提供方"
    USERS ||--o{ USER_EDGE : "好友/拉黑边(方向+状态)"
    USERS ||--o{ MESSAGE : "sender_id 聊天消息"
    USERS ||--o{ NOTIFICATION : "收件箱"
    USERS ||--o{ STORAGE : "collection+key+user_id 主键"
    USERS ||--o{ WALLET_LEDGER : "钱包变更流水"
    USERS ||--o{ PURCHASE : "IAP 交易"
    USERS ||--o{ SUBSCRIPTION : "IAP 订阅"
    USERS ||--o{ USERS_NOTES : "运营备注"
    USERS }o--o{ GROUPS : "经 GROUP_EDGE 成员边"
    LEADERBOARD ||--o{ LEADERBOARD_RECORD : "分数记录(分数在主键里)"
    USERS ||..o{ CONSOLE_AUDIT_LOG : "管理台操作审计"

    USERS {
        uuid id PK
        varchar username UK
        jsonb wallet "余额文档"
        int edge_count "好友数 CHECK>=0"
        timestamptz disable_time "默认epoch=未禁用"
    }
    LEADERBOARD_RECORD {
        varchar leaderboard_id PK
        timestamptz expiry_time PK "周期桶"
        bigint score PK "分数在主键里!"
        bigint subscore PK
        uuid owner_id PK
    }
    STORAGE {
        varchar collection PK
        varchar key PK
        uuid user_id PK
        varchar version "md5(value) 乐观锁"
        smallint read "权限位"
        smallint write "权限位"
    }
```

## 子域与深读

Nakama 共 19 张业务表，不超过 25 张，不写子域深读文件；全表清单与口径见 `detail/game-nakama/object-map.md`。

| 子域 | 解决什么问题 | 表数量 | 详见 | 表结构 |
| --- | --- | --- | --- | --- |
| 身份与账号 | 玩家账号、多设备登录、注销墓碑、运营备注 | 4（users、user_device、user_tombstone、users_notes） | 本卡「骨干表逐列解读」1-2 + 全景 | [schema](../detail/game-nakama/schema/identity.md) |
| 社交图谱 | 好友/拉黑边、群组与成员边 | 3（user_edge、groups、group_edge） | 本卡 3-4 + 全景 | [schema](../detail/game-nakama/schema/social-graph.md) |
| 聊天与通知 | 房间消息持久化与用户通知 | 2（message、notification） | 本卡 5 + 全景 | [schema](../detail/game-nakama/schema/chat-and-notification.md) |
| KV 存储 | 玩家/游戏数据对象存取与权限 | 1（storage） | 本卡 6 + 全景 | [schema](../detail/game-nakama/schema/kv-storage.md) |
| 排行榜 | 榜单定义与分数记录 | 2（leaderboard、leaderboard_record） | 本卡 7-8 + 全景 | [schema](../detail/game-nakama/schema/leaderboard.md) |
| 钱包与 IAP | 虚拟货币账本、内购与订阅 | 3（wallet_ledger、purchase、subscription） | 本卡 9、12 + 全景 | [schema](../detail/game-nakama/schema/wallet-and-iap.md) |
| 交付形态 | schema 用 sql-migrate 纯增量迁移交付，仅 Postgres 方言 | 20 个 `migrate/sql/*.sql` 文件 | 本卡 11 | — |
| 管理控制台 | 运营后台账号、审计、ACL 模板、设置 | 4（console_user、console_audit_log、console_acl_template、setting） | 本卡 10 + 全景 | [schema](../detail/game-nakama/schema/console.md) |

## 骨干表逐列解读

19 张里选 16 张骨干表（console_user、console_acl_template、setting 见全景），另加迁移演进纪律与其余骨干表速览两节。所有 DDL 都在 `migrate/sql/` 下，且只支持 Postgres——大量用了 Postgres 特有能力（JSONB、数组、部分索引语义）。每张表按「用途 → 列 → 约束与索引 → 主要查询」展开；`create_time/update_time`（TIMESTAMPTZ default now()）等常规列合并带过。

### 1. `users` —— 玩家账号主表：身份、凭据、钱包三合一

用途：玩家账号本体，身份提供方列、钱包文档、社交计数都在这一行。

常规列：`id` UUID 主键、`create_time/update_time`（`migrate/sql/20180103142001_initial_schema.sql:18-43`，本节行号同此文件）。

非显然列：

| 列 | 类型 | 设计意图 |
| --- | --- | --- |
| `username` | VARCHAR(128) UNIQUE | 登录与展示共用名，全局唯一（:22） |
| `metadata` / `wallet` | JSONB NOT NULL DEFAULT '{}' | 元数据自由字段与余额文档（:29-30）；钱包的变更必须经 `core_wallet.go` 的事务路径，账本另记 |
| `email` | VARCHAR(255) UNIQUE | 可空唯一（:31）——Postgres NULL 不参与唯一冲突 |
| `password` | BYTEA CHECK (length < 32000) | 二进制凭据（bcrypt 哈希），长度上界防误存明文长串（:32） |
| `facebook_id`/`google_id`/`gamecenter_id`/`steam_id`/`custom_id` | 各 VARCHAR(128) UNIQUE | 五个第三方身份列，各自可空唯一（:33-37）——「身份与凭据映射」以列形态存在；后续迁移给 `user_device` 补了通用 `provider` 列（`migrate/sql/20260819141500-add-user-provider.sql`） |
| `edge_count` | INT NOT NULL DEFAULT 0 CHECK (>=0) | 好友/关注边数的反范式计数，CHECK 保证不减成负（:38） |
| `verify_time`/`disable_time` | TIMESTAMPTZ default '1970-01-01' | 用「epoch 默认值」表达布尔语义：等于 epoch 即未验证/未禁用（:41-42） |

约束与索引：主键 `id`；五个身份列 + `username` + `email` 六个唯一约束；后续迁移加 `display_name` 索引（`migrate/sql/20260319134532-add-display-name-index.sql`，内容未读，见未核实）。迁移还插入系统用户 `00000000-...-0000`（:46-48），边表 CHECK 用它排除系统用户。

主要查询与索引：认证按 `username`/`email`/各 provider 列等值查（唯一约束即索引）；好友数维护走 `UPDATE users SET edge_count = edge_count ± 1`（`server/core_friend.go:620,708,714`）。

### 2. `user_device` / `user_tombstone` / `users_notes` —— 设备、注销墓碑、运营备注

用途：设备标识（可登录凭据）；账号注销后的墓碑（防复用 ID）；运营对玩家的备注。

要点：`user_device` 主键 `id` VARCHAR(128)（设备 ID 本身），`UNIQUE (user_id, id)`（`initial_schema.sql:50-58`）；后续加 `provider` VARCHAR(128) default '' 区分设备来源（`20260819141500-add-user-provider.sql`）。`user_tombstone` 主键 `(create_time, user_id)` + `user_id` UNIQUE（:170-175）——注销时间与 ID 一起记，判断：注销的语义是「这个 ID 用过」而非删行。`users_notes`（`migrate/sql/20251015150737-add-user-notes-audit-acl-templates.sql:18`，列未逐列读，见未核实）。

### 3. `user_edge` —— 好友边：把状态和排序塞进主键

用途：用户间的有向关系边（好友、邀请、拉黑）。

要点（`initial_schema.sql:60-73`）：`source_id`/`destination_id` 双 FK CASCADE 且 CHECK 排除系统用户；`state` SMALLINT 注释枚举 friend(0)/invite_sent(1)/invite_received(2)/blocked(3)；`position` BIGINT 做段内排序位。**主键是 `(source_id, state, position)`**——按「某人某类关系」扫描时直接得到有序结果，无需二级索引；同时 `UNIQUE (source_id, destination_id)` 保证一对用户每个方向只有一条边；反向查询靠 FK 目的列索引 `user_edge_auto_index_fk_destination_id_ref_users`（:73）。后续迁移加 `metadata` JSONB（`20250113112512_add_user_edge_metadata.sql:19`）。

主要查询与索引：好友列表 = 按 `(source_id, state)` 前缀扫主键；「谁把我拉黑/邀请了我」走目的列索引；边数量变化同步 `users.edge_count`（`server/core_friend.go:620,708-714,779-793`）。

### 4. `groups` / `group_edge` —— 群组与成员边

用途：群组本体与成员关系边（superadmin/admin/member/join_request/banned）。

要点（`initial_schema.sql:177-208`）：`groups` 的**主键是 `(disable_time, lang_tag, edge_count, id)`**——这样「未禁用的群按成员数排序」的列表页直接走主键序扫描，配合 `(disable_time, edge_count, update_time, id)` 与 `(disable_time, update_time, edge_count, id)` 两个复合索引（:195-196）覆盖不同排序口径；`edge_count INT CHECK (edge_count BETWEEN 1 AND max_count)` 把成员上限约束放进数据库（:189）；`state` 0 open/1 closed（:188）。`group_edge` 与 `user_edge` 同构：主键 `(source_id, state, position)` + `UNIQUE (source_id, destination_id)`，state 枚举为群角色（:198-208）。

主要查询与索引：群列表按 `disable_time + edge_count` 排序（主键 + 两个复合索引）；成员列表按 `(source_id, state)` 扫边表主键；成员变更时 `UPDATE groups SET edge_count = ...` 维护计数（判断：由约束形态与 friend 同构推断，未逐行读群组维护代码）。

### 5. `message` / `notification` —— 聊天消息与通知

用途：聊天房间历史消息与用户通知（收件箱）。

要点（`initial_schema.sql:108-126,75-87`）：`message` 主键 `(stream_mode, stream_subject, stream_descriptor, stream_label, create_time, id)`——四元组定位一个聊天流（房间/群/DM），主键即「按房间聚簇、按时间排序」的索引；`code` 注释枚举消息类型（chat/chat_update/group_join 等，:113-114）。`notification` 主键 `(user_id, create_time, id)`，按收件人聚簇；注释 FIXME 说明 CockroachDB 对 DESC 索引的分析问题（:76-77）；`code` 负值系统保留（:84）。

主要查询与索引：拉房间历史 = 主键前缀扫描；控制台按时间批量清理 `DELETE FROM message WHERE create_time < $1`（`server/console_channel.go:91`）；单条删除按 `(id, sender_id)` 或 `id = ANY($1)`（`server/core_channel.go:440`、`console_channel.go:113`）。

### 6. `storage` —— KV 对象存储：主键三元组 + md5 乐观锁 + 权限位

用途：游戏/玩家自定义数据对象（存档、配置），Nakama 的「文档数据库」层。

要点（`initial_schema.sql:89-106`）：主键 `(collection, key, user_id)`——`user_id` 为空串即公共对象（判断：由主键可空语义与 API 形态推断，代码里用 SYSTEM 用户 ID 表示，见「未核实」）；`value` JSONB；**`version` VARCHAR(32) NOT NULL，注释「md5 hash of value object」**（:97）——写入方携带读到的版本，条件匹配才生效；`read`/`write` SMALLINT 各带 CHECK (>=0)，default 1，是权限位（0 无权限/1 仅所有者/2 公共可读，枚举语义见代码与 API，判断）；三个读路径索引把 `collection/read/user_id/key` 排出三种组合（:103-105）：按用户列出、按公共读列出、按 collection 范围列出。

主要查询与索引：写 = INSERT/UPDATE 前置 `version` 条件；`expectedVersion()` 在应用层算 md5（`server/core_storage.go:75-76`）；条件删除 `DELETE ... AND version = $4`，影响行数为 0 即报「版本不符或无权限」（`server/core_storage.go:871-880`）；客户端直删必须 `write > 0`，服务器运行时（authoritative）可删任意（:866-869）——权限位在 SQL WHERE 里强制执行，不只靠应用层。

### 7. `leaderboard` —— 榜单定义表

用途：榜单元数据：排序方向、算子、重置周期。

要点（`initial_schema.sql:128-138`）：`id` VARCHAR(128) 主键（业务 ID）；`sort_order` asc/desc（:133）；`operator` 注释枚举 best(0)/set(1)/increment(2)/decrement(3)（:134）；`reset_schedule` VARCHAR(64) 存 cron 表达式（:135）——重置由调度器按时把「当前周期」换算成 `expiry_time` 写进记录；`authoritative` 声明分数是否只许服务器提交（:132）；后续加 `enable_ranks` BOOL（`20240715155039-leaderboard-rank-enable.sql`）。

主要查询与索引：写成绩前按 id 读榜单配置（主键）；榜单缓存（`LeaderboardCache`）在内存里，命中后几乎不查这张表（判断：由 `core_leaderboard.go` 函数签名带 cache 参数推断）。

### 8. `leaderboard_record` —— 分数记录：分数在主键里的排行榜（本卡最重要的表）

用途：每个玩家在每个榜单每个周期的成绩。

要点（`initial_schema.sql:140-156`）：**主键 `(leaderboard_id, expiry_time, score, subscore, owner_id)`**——同一榜单同一周期内，记录按 score、subscore 物理有序存放，「取前 N 名」就是主键范围扫描，不需要 ORDER BY 排序；`UNIQUE (owner_id, leaderboard_id, expiry_time)` 保证一人一榜一周期一条（:155）——这也是 upsert 的冲突目标；`score`/`subscore` BIGINT CHECK (>=0)（:147-148）；`num_score` 提交次数计数（:149）；`expiry_time` default epoch = 永不过期榜（:153）。

主要查询与索引：写成绩是一条按算子参数化拼接的 upsert（`server/core_leaderboard.go:497-502`）：

- 冲突目标就是那条 UNIQUE；`DO UPDATE SET` 子句按算子变体：best 用 `LEAST/GREATEST`、set 直接赋值、increment/decrement 用加减，decrement 还配 `GREATEST(..., 0)` 防负分（:460-494）。
- `filterSQL`（如 `WHERE $8 <> 0 OR $9 <> 0`、best 模式 `WHERE score > $4`）让「无效更新」直接短路成 no-op（:470-493）。
- `RETURNING` 一次取回更新后记录；若 no-op 未返回行则退化为一次 SELECT 读现值（:525-556）。
- 排名不在 SQL 里算：内存跳表 `LeaderboardRankCache` 维护（`server/leaderboard_rank_cache.go:34-42`，排序比较器 :55-77）。
- 周期切换：新周期 = 新 `expiry_time` 桶，旧桶数据保留可查历史（判断：由主键结构与 expiry 语义推断）。

### 9. `wallet_ledger` / `purchase` / `subscription` —— 钱包账本与 IAP

用途：`wallet_ledger` 是虚拟货币/道具的变更流水（余额本体在 `users.wallet` JSONB）；`purchase`/`subscription` 记 Apple/Google/Huawei 内购与订阅。

要点：`wallet_ledger` 主键 `(user_id, create_time, id)`（`initial_schema.sql:158-168`），按用户聚簇流水；`changeset` JSONB 存本次变更（键→增量）、`metadata` JSONB 存业务上下文。`purchase` 主键 `transaction_id` VARCHAR(512)（渠道交易号，`20210416090601-purchase.sql`）；`store` SMALLINT 枚举渠道、`environment` 枚举沙箱/生产、`raw_response` JSONB 存验证响应；`user_id` 建表时可空 + FK SET NULL，`20230222172540-purchases-not-null-uid-2.sql` 把它改为非空 + 默认系统用户 + ON DELETE SET DEFAULT——注销用户的交易行保留、挂到系统用户名下；`subscription` 主键 `original_transaction_id`，`expire_time` TIMESTAMPTZ NOT NULL，`user_id` 的演变与 purchase 相同（`20221027145900` 加 raw_response/raw_notification/refund_time）。purchase 与 subscription 建表时都带 `(user_id, purchase_time DESC, transaction_id)` 复合索引（各自迁移尾部），`20240725115145-purchase-index-change.sql` 把两者换成 `(purchase_time DESC, user_id DESC, …)` 的时间优先形态。

主要查询与索引：钱包更新是单事务三步——`SELECT id, wallet FROM users WHERE id = ANY($1::UUID[]) FOR UPDATE` 批量锁行（`server/core_wallet.go:124`）、应用层按 changeset 算新余额（负值即返回 InsufficientFunds，:190-196）、按 user id 排序后逐行 `UPDATE users SET wallet = $2`（:220-247，排序防死锁）+ `INSERT INTO wallet_ledger ... SELECT unnest($1::uuid[]), ...` 数组批量插账本（:249-260）。购买记录按时间倒序翻页走换形后的复合索引。

### 10. `console_user` / `console_audit_log` —— 管理台账号与审计

用途：运营后台的独立账号体系与操作审计。

要点：`console_user`（`20201005180855-console.sql:18`，列未逐列读，含后续 MFA 增量 `20240801100859-add-console-user-mfa.sql`）与游戏玩家 `users` 完全分表——运营账号不混进玩家表；`console_audit_log`（`20251015150737-add-user-notes-audit-acl-templates.sql:32`）记录管理台操作；`setting`（`20250703094700-add-console-settings.sql`）存控制台设置 KV。`console_acl_template`（同迁移 :47）是细粒度 ACL 模板（`20250926112031-console-fine-grained-acl.sql` 配套，内容未读）。

### 11. 迁移文件的增量化纪律

用途：19 张表不是一次成型——看迁移文件的演进顺序能读出 schema 的迭代方式。

要点：初始 schema（`20180103142001_initial_schema.sql`，12 张表）之后按需增量：`20200116134800` Facebook Instant Games、`20201005180855` 控制台、`20210416090601` IAP（DROP 掉 `purchase_receipt`、新建 `purchase`）、`20220426122825` 订阅、`20240715155039` 榜单排名开关、`20250113112512` 边表 metadata、`20251015150737` 备注/审计/ACL、`20260819141500` 设备 provider。全部用 `-- +migrate Up/Down` 成对书写（sql-migrate 约定），`CREATE TABLE IF NOT EXISTS` 与 `ADD COLUMN IF NOT EXISTS` 保证幂等重放（判断：从各文件语句形态归纳）。

判断：与 Shlink 的「无初始迁移」和 Jeepay 的「init.sql + patch.sql 增量」相比，Nakama 的 sql-migrate 单目录纯增量是三种主流 schema 交付形态中最可直接套用的一种——但它绑定 Postgres 方言，多库支持要付出 Shlink 那样的抽象代价。

### 12. `setting` 与已被取代的 `purchase_receipt` —— 其余骨干表速览

`setting`（`20250703094700-add-console-settings.sql`，内容未读，见未核实）：控制台设置 KV。`console_acl_template` 与 `users_notes` 同属控制台增量迁移（`20251015150737`），列结构未逐列读，不做逐列解读。

`purchase_receipt` 是一张已被取代的旧表（最终 schema 无此表，按迁移 Up 段重放共 19 张）：建在 `20201005180855-console.sql:32-45`，收据全文 `receipt` TEXT 直接做主键——同一收据重复验证天然幂等；字段与 `purchase` 表同构（product_id/store/environment/raw_response/user_id），另有 `(user_id, purchase_time DESC, transaction_id)` 索引。`20210416090601-purchase.sql` 的 Up 段（:18）把它 DROP、同迁移新建 `purchase` 接管业务语义，重新 CREATE 只出现在该文件 Down 段（:40-54）——「收据」从控制台附属物升级为独立幂等层，随后又并回交易表，迁移顺序里能读出这层演进；照搬 receipt 全文做主键前要掂量 TEXT 主键的行宽与索引代价。

## 性能与数据库优化

1. **分数进主键，免排序读榜**：`leaderboard_record` 主键含 `score, subscore`，同一榜单同一周期的记录物理按分数有序；「取前 N 名」是主键范围扫描而不是 ORDER BY 全排序（`migrate/sql/20180103142001_initial_schema.sql:140-141`）。代价是「更新分数」等于换主键行（Postgres 实现为整行重写），靠 `UNIQUE (owner_id, leaderboard_id, expiry_time)` 找旧行。
2. **算子参数化的原子 upsert**：best/set/increment/decrement 四种算子拼进同一条 `INSERT ... ON CONFLICT ... DO UPDATE ... WHERE ... RETURNING`（`server/core_leaderboard.go:460-502`）；`filterSQL` 把无效更新短路（无行返回），应用层识别后只读不写（:525-556）——把「是否真的更好」的判断下沉进 SQL 条件，减少一轮读写往返。
3. **排名缓存在内存跳表**：rank 查询、按名次取人全部走 `LeaderboardRankCache`（`server/leaderboard_rank_cache.go:34-42`），数据库不承担排名计算；`enable_ranks` 可关（`20240715155039-leaderboard-rank-enable.sql`）。这是「排行榜读远多于写」场景的典型分工（判断：内存缓存失效与重建策略未逐行读）。
4. **钱包行级悲观锁 + 确定性加锁顺序 + 数组批量插**：`SELECT ... FOR UPDATE` 一次锁一批用户行（`server/core_wallet.go:124`）；更新按 user ID 排序执行防死锁（:220-224）；账本用 `unnest($1::uuid[])` 多行 VALUES 批量插入（:249-260）——单事务完成「锁、算、写余额、写流水」。
5. **KV 对象的乐观并发控制**：`version` = md5(value)（`initial_schema.sql:97`；应用层 `core_storage.go:75-76`），写与删都带版本条件，影响行数为 0 即拒绝（`core_storage.go:871-885`）；权限位 `read/write` 进 WHERE 条件（客户端删除要求 `write > 0`，:866-869），权限由 SQL 强制而非应用层判断。
6. **storage 三种读路径三个复合索引**：`(collection, read, user_id, key)`、`(collection, read, key, user_id)`、`(collection, user_id, read, key)`（`initial_schema.sql:103-105`）——同一张表按「按用户列出 / 按公共读列出 / 按 collection 列出」三种访问模式各建一条，宽索引换来扫描量收敛。
7. **主键即聚簇排序的设计反复出现**：`message` 主键含流四元组 + `create_time`（:109）、`notification` 主键 `(user_id, create_time, id)`（:77）、`wallet_ledger` 主键 `(user_id, create_time, id)`（:159）、`user_edge`/`group_edge` 主键含 `state, position`（:61,199）、`groups` 主键含 `disable_time, lang_tag, edge_count`（:178）——把「列表页的过滤+排序」写进主键定义，让 Postgres 的堆序/索引序直接服务翻页。
8. **反范式计数 + CHECK 兜底**：`users.edge_count`/`groups.edge_count` 由边表变更同事务维护，`CHECK (>=0)` / `CHECK (BETWEEN 1 AND max_count)` 让计数失真在数据库层报错（`initial_schema.sql:38,189-190`；维护代码 `server/core_friend.go:620,708-714`）。
9. **外键级联清理注销数据**：与支付系统相反，Nakama 大量使用 FK CASCADE（`users` 的所有子表，`initial_schema.sql:52,62,78,91,110,142,160`）——注销即整链删除，只留 `user_tombstone`；IAP 交易/订阅行不删，`20230222172540-purchases-not-null-uid-2.sql` 之后改挂系统用户（ON DELETE SET DEFAULT）保留凭证。
10. **按时间的批量清理**：聊天与通知的大表靠主键里的 `create_time` 支持范围删除（`server/console_channel.go:91` 的 `DELETE FROM message WHERE create_time < $1`）；无分区表，清理粒度是整表 WHERE（判断：超大规模部署的分区/归档方案未在本仓读到）。
11. **外键目的列补索引**：`user_edge` 对 `destination_id` 单独建索引（`initial_schema.sql:73`），让「谁关注了我/谁邀请了我」的反向查询不必全表扫——每条 CASCADE 外键的正向删除路径由 FK 本身覆盖，反向查询路径要自己补索引（判断：groups 的边表未见目的列索引，反向查询可能走不到索引，见未核实）。

共读到 11 条有出处的手法（第 3、10、11 条的部分效果判断已标注）。

## 可迁移的建模模式

| 模式 | 这个项目怎么做 | 在哪个文件 | 照搬时要注意 |
| --- | --- | --- | --- |
| 账本与流水 | 余额是 JSONB 文档、变更是流水行：单事务内 FOR UPDATE 锁余额行→算新值→写余额→批量插账本 | `migrate/sql/20180103142001_initial_schema.sql:158-168`；`server/core_wallet.go:124-260` | 余额放 JSONB 就放弃了行级货币列约束，负值校验只能在应用层；多货币热点账户要评估锁竞争 |
| 乐观锁 | KV 对象存 md5 版本列，写删都带 `version = ?` 条件，0 行受影响即冲突；BEST 算子的 filterSQL 也是「条件不满足即零行」的乐观更新变体 | `initial_schema.sql:97`；`server/core_storage.go:75-76,871-885`；`core_leaderboard.go:470-493` | 版本必须是内容哈希或递增号且不可伪造；冲突率高时重试成本大于加锁 |
| 悲观锁 | 批量钱包变更一次性 `FOR UPDATE` 锁定多用户行，按 ID 排序防死锁 | `server/core_wallet.go:124,220-224` | 锁顺序要全局确定；批量越大锁面越宽，失败回滚成本高 |
| 计数器与反范式 | 边数冗余进主体行并由 CHECK 约束兜底（不可为负/不可超上限） | `initial_schema.sql:38,189-190`；`server/core_friend.go:620-793` | 计数与边的写入必须同事务；修数要预留重算任务（未读到） |
| 权限与 ACL | 对象级 read/write 权限位存行内并进 SQL WHERE，控制台另设 ACL 模板表 | `initial_schema.sql:98-99,103-105`；`20251015150737-...sql:47` | 权限位语义（0/1/2）要写死在协议层；更细粒度要另建 ACL 表 |
| 身份与凭据映射 | 每个第三方身份一列各自 UNIQUE；设备表带 provider 列区分来源 | `initial_schema.sql:33-37`；`20260819141500-add-user-provider.sql` | 列形态只适合固定少数 provider；provider 多了要拆 `(user_id, provider, provider_id)` 行形态 |
| 幂等与去重 | 渠道交易号/榜单唯一键两类自然键做主键或唯一约束，重放天然被拒（迁移史里的收据表还曾用收据全文 TEXT 做主键，后被 `purchase` 取代） | `20210416090601-purchase.sql`（transaction_id 主键）；`initial_schema.sql:155`；`20201005180855-console.sql:32-45`（旧收据表） | 自然键长度（TEXT 做主键）会撑大索引；交易号要约定不可变性（判断） |
| 分区与分表 | 排行榜用 `expiry_time` 作周期桶：重置即新桶，历史桶保留，不删数据 | `initial_schema.sql:141,153`；`initial_schema.sql:135`（cron 配置列） | 桶数量随周期无限增长要配归档；「当前桶」定位逻辑要可靠（未读到调度细节） |
| 状态机 | 好友/群组成员边用 state 枚举列（0-4）表达邀请/成员/封禁流转 | `initial_schema.sql:69,205` | 边状态的双向一致性（A 邀请 B vs B 收到邀请）靠两条边或状态对称约定，应用层要写清楚（判断） |
| 软删除 | 用「时间戳等于 epoch 默认值」表达未删除：users/groups 的 disable_time，群列表按 disable_time 过滤排序 | `initial_schema.sql:42,193,195-196` | epoch 哨兵值要在查询里显式排除（判断：列表查询按主键前缀含 disable_time）；真正的删除另有 tombstone 表（:170-175） |
| JSON 灵活字段 | metadata/wallet/value/changeset 四处 JSONB：自由元数据、余额文档、对象值、流水增量 | `initial_schema.sql:29-30,96,164` | 本项目只能用 Postgres；跨库方案要退化成 TEXT + 应用层解析 |
| 其他（主键即排序索引） | 把过滤与排序列直接编进复合主键，读路径免建二级索引 | `initial_schema.sql:61,77,109,140,159,178,199` | 主键行更新等于行迁移（Postgres 重写），频繁更新的列不能进主键；只适合「追加分桶」型数据 |

## 来源

- [oss] heroiclabs/nakama @ `0425901`，Apache-2.0（快照 `LICENSE:1-2`）。快照经 GitHub tarball 获取，只读。文中 `路径:行号` 相对快照根目录，仅对本 commit 有效。建表 SQL：`migrate/sql/20180103142001_initial_schema.sql` 与 19 个增量迁移；查询与事务代码：`server/core_wallet.go`、`server/core_leaderboard.go`、`server/core_storage.go`、`server/core_friend.go`、`server/core_channel.go`、`server/console_channel.go`、`server/leaderboard_rank_cache.go`。
- [doc] 迁移与 DDL 内注释：`initial_schema.sql` 各表的 state/operator 枚举注释（:69,113-114,134,188,205）、storage 权限与版本注释（:97-99）、`server/core_storage.go` 的条件删除注释（:866-885）、`server/console_channel.go` 清理逻辑。
- [oss] 全部 19 张表的分组清单（含 3 张未精读表）见 `detail/game-nakama/object-map.md`；shlink/jeepay 两张对照卡片的 schema 交付形态结论出自各自快照的迁移文件结构。

## 未核实

- star 数（13.8k）来自任务说明，未在快照内验证。
- 快照内无 `docs/` 目录：任务线索提到的官方文档语义（钱包、排行榜、存储权限）以代码注释为准，官方文档原文未读。
- storage 权限位 0/1/2 的精确语义（无读/仅所有者/公共）与 `user_id` 为系统用户表示公共对象的写法：由 API 与约束推断，未逐行读 `api_storage.go`。
- `users_notes`、`console_user`、`console_acl_template`、`setting`、`20240801100859`（MFA）、`20250926112031`（细粒度 ACL）的具体列结构：文件定位到但未逐列读。
- 两个排行榜/展示相关小迁移的内容：`20230706095800-leaderboard-list-index.sql`、`20260319134532-add-display-name-index.sql` 只确认存在与意图（文件名），未读内容（`20240725115145-purchase-index-change.sql` 已核对，见「骨干表逐列解读」9）。
- 排行榜周期切换（cron→expiry_time）的调度实现：`server/` 内未定位到对应文件。
- `20200116134800-facebook-instant-games.sql` 的具体变更内容：确认存在，未读。
- 内存排名缓存的失效与重建触发时机（`leaderboard_rank_cache.go` 只读了接口与比较器部分）。
- 各表运行时行数量级与查询耗时：纯代码仓库，无运行数据。
