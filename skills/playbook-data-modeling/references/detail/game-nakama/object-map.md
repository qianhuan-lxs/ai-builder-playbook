# Nakama 领域对象全景

> 基线：heroiclabs/nakama @ `0425901`（Apache-2.0，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

- **口径**：统计 heroiclabs/nakama @ `0425901` 快照中项目自己建的全部业务表。数法：按迁移文件名顺序重放 `migrate/sql/` 下 20 个迁移文件的 `-- +migrate Up` 段（`scripts/extract/game-nakama.mjs` 即按此提取），得最终 schema **19 张**。迁移文件里共有 20 个建表表名，其中 `purchase_receipt` 在 `20210416090601-purchase.sql:18` 的 Up 段被 DROP、由 `purchase` 取代（重新 CREATE 只在该文件 Down 段），不计入。会话不落库（JWT/内存），无框架级缓存表；19 张全部是项目自己的业务表（含管理控制台）。
- **schema 定义在哪**：`migrate/sql/*.sql`（sql-migrate 格式；核心 12 张在 `20180103142001_initial_schema.sql`）；查询与事务代码在 `server/core_*.go` 与 `server/console_*.go`。

## 身份与账号（4 张）

玩家账号主表 `users` 一行承载身份列（五个第三方 provider 列各自 UNIQUE）、凭据（BYTEA 密码哈希）、JSONB 钱包与元数据、社交边计数。注销建模为 `user_tombstone` 墓碑行而非删行；设备登录凭据独立成表；运营备注是控制台侧的玩家批注。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/identity.md](schema/identity.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `users` | 玩家账号 | PK `id` UUID；`username`/`email`/五个 provider 列各自 UNIQUE；`edge_count` CHECK(>=0)；`wallet` JSONB | 身份映射用列形态（5 列）而非行形态；epoch 默认时间表达布尔语义；系统用户保留 ID 全零 | 是 |
| `user_device` | 设备登录凭据 | PK `id`（设备号）；`UNIQUE (user_id, id)`；FK CASCADE；`provider` 列（2026 迁移） | 设备号即主键；provider 列区分设备来源 | 是 |
| `user_tombstone` | 注销墓碑 | PK `(create_time, user_id)`；`user_id` UNIQUE | 注销=墓碑行，ID 不可复用（判断） | 是 |
| `users_notes` | 运营玩家备注 | FK 关联 users（`20251015150737-...sql:18`） | 控制台侧注释数据，与游戏数据分离（列结构未逐列读） | 提及 |

## 社交图谱（3 张）

好友与群组都是「带状态的边」：`user_edge`/`group_edge` 主键 `(source_id, state, position)` 让「某人某类关系」按主键序扫描，`UNIQUE (source_id, destination_id)` 保证单向唯一；主体行的 `edge_count` 反范式计数由 CHECK 兜底。`groups` 主键把「未禁用+成员数+更新时间」编进去，群列表页免二级索引。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/social-graph.md](schema/social-graph.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `user_edge` | 好友/邀请/拉黑边 | PK `(source_id, state, position)`；`UNIQUE (source_id, destination_id)`；双 FK CASCADE；state 0-3 | 状态与排序位进主键；目的列反查靠 FK 索引 | 是 |
| `groups` | 群组 | PK `(disable_time, lang_tag, edge_count, id)`；`name` UNIQUE；`edge_count` CHECK(1..max_count) | 主键服务「按成员数排序的群列表」；上限约束在数据库层 | 是 |
| `group_edge` | 群成员/申请/封禁边 | PK `(source_id, state, position)`；`UNIQUE (source_id, destination_id)`；state 0-4（群角色） | 与 user_edge 同构，state 语义不同 | 是 |

## 聊天与通知（2 张）

聊天按「流」（房间/群/DM 四元组）聚簇，通知按收件人聚簇——两张表的主键就是各自列表页的排序索引。保留策略靠主键里的 `create_time` 做范围删除。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/chat-and-notification.md](schema/chat-and-notification.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `message` | 聊天房间消息 | PK `(stream_mode, stream_subject, stream_descriptor, stream_label, create_time, id)`；`code` 枚举消息类型 | 主键即「按房间聚簇按时间排序」；编辑/撤回是同流内更新 | 是 |
| `notification` | 用户通知收件箱 | PK `(user_id, create_time, id)`；`code` 负值系统保留 | 按收件人聚簇；CockroachDB DESC 索引 FIXME 注释（:76-77） | 是 |

## KV 存储（1 张）

Nakama 的对象存储层：`(collection, key, user_id)` 三元组主键 + JSONB 值 + md5 版本列（乐观锁）+ read/write 权限位（SQL WHERE 强制）。三种列表访问模式各建一条复合索引。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/kv-storage.md](schema/kv-storage.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `storage` | 玩家/游戏 KV 对象 | PK `(collection, key, user_id)`；`version` = md5(value)；`read`/`write` CHECK(>=0)；三条复合索引 | OCC 与权限位都下沉到 SQL 条件；权限语义 0/1/2 见卡片未核实 | 是 |

## 排行榜（2 张）

榜单定义与分数记录分表：`leaderboard` 是元数据（排序方向、算子、cron 重置周期），`leaderboard_record` 把 `score, subscore` 编进复合主键让「取前 N 名」免排序，`expiry_time` 是周期桶（重置即新桶，历史保留）。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/leaderboard.md](schema/leaderboard.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `leaderboard` | 榜单定义 | PK `id` VARCHAR(128)；`sort_order`/`operator`/`reset_schedule` cron | 算子（best/set/inc/dec）是榜单属性，写路径按算子拼 upsert | 是 |
| `leaderboard_record` | 分数记录 | PK `(leaderboard_id, expiry_time, score, subscore, owner_id)`；`UNIQUE (owner_id, leaderboard_id, expiry_time)`；score CHECK(>=0) | 分数进主键=免排序读；upsert 冲突目标即 UNIQUE；排名在内存跳表不算 SQL | 是 |

## 钱包与 IAP（3 张）

余额是 `users.wallet` JSONB 文档，`wallet_ledger` 记每次变更（changeset JSONB），单事务内锁-算-写-记流水；IAP 两张表以渠道交易号为主键做幂等，注销用户不删交易行（早期为 SET NULL，`20230222172540-purchases-not-null-uid-2.sql` 之后改为非空 + 默认系统用户 + ON DELETE SET DEFAULT）。被取代的旧表：`purchase_receipt`（收据去重，收据全文 TEXT 做主键）建在 `20201005180855-console.sql:32-45`，`20210416090601-purchase.sql:18` 的 Up 段把它 DROP、同迁移新建 `purchase` 接管业务语义（重新 CREATE 只在该文件 Down 段）——「收据」从控制台附属物升级为独立幂等层，随后又并回交易表，迁移顺序里能读出这层演进。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/wallet-and-iap.md](schema/wallet-and-iap.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `wallet_ledger` | 钱包变更流水 | PK `(user_id, create_time, id)`；`changeset`/`metadata` JSONB；FK CASCADE | 流水与余额的原子性靠应用层事务保证；按用户聚簇 | 是 |
| `purchase` | IAP 交易记录 | PK `transaction_id`（渠道交易号）；`user_id` 非空 + 默认系统用户 + FK SET DEFAULT；`purchase_time` 反查索引（`20240725115145-purchase-index-change.sql`） | 渠道交易号幂等；验证响应 raw_response JSONB 落库 | 是 |
| `subscription` | IAP 订阅 | PK `original_transaction_id`；`expire_time` NOT NULL | 订阅以原始交易 ID 为主键跨续费期（判断） | 是（并入 IAP 小节） |

## 管理控制台（4 张）

运营后台自成体系：独立账号表（含 MFA 增量）、操作审计、细粒度 ACL 模板、KV 设置。与玩家表完全分离，运营账号不混进 `users`。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/console.md](schema/console.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `console_user` | 控制台账号 | 独立于 users（`20201005180855-console.sql:18`；MFA 见 `20240801100859`） | 运营与玩家账号分表（列结构未逐列读） | 是 |
| `console_audit_log` | 管理台操作审计 | `20251015150737-...sql:32` | 审计独立于游戏域（列结构未逐列读） | 是 |
| `console_acl_template` | 控制台权限模板 | 同迁移 :47；配套细粒度 ACL 迁移 | 权限模板复用（内容未读） | 提及 |
| `setting` | 控制台设置 KV | `20250703094700-add-console-settings.sql` | 常规 KV（内容未读） | 否（常规） |

## 来源

- [oss] heroiclabs/nakama @ `0425901`，Apache-2.0（快照 `LICENSE:1-2`）。快照经 GitHub tarball 获取，只读。表中 `路径:行号` 相对快照根目录，仅对本 commit 有效；逐列细节见 `cards/game-nakama.md` 与 `migrate/sql/*.sql`。

## 未核实

- `users_notes`、`console_user`、`console_acl_template`、`setting` 与 MFA/细粒度 ACL 两个迁移的具体列结构（定位到文件，未逐列读）。
- storage 权限位与「公共对象」的精确语义（由约束与 API 形态推断，未逐行读 `api_storage.go`）。
- 排行榜周期切换的调度实现与内存排名缓存的失效重建细节。
- 各表运行时行数量级与查询耗时：纯代码仓库，无运行数据。
