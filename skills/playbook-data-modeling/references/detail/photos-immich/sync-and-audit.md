# Immich 子域深读：增量同步与审计

> 基线：immich-app/immich @ a703878（GitHub tarball 只读快照）。`路径:行号` 相对快照根目录。

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/sync-and-audit.md](schema/sync-and-audit.md)。

## 1. 这个子域解决什么业务问题

移动端离线可用，重新上线时要问一个问题：「给我从上次之后的所有变化」。数据库必须能可靠回答三件事：

1. **哪些行变了**——包括嵌套在 JSON 里的语义变化（改个名字、标个收藏）。
2. **哪些行没了**——DELETE 不留 updated_at，靠 `updatedAt` 永远感知不到删除。
3. **从哪继续**——客户端可能半路断线，游标必须可重放、不丢不重。

Immich 的答案是一套三件套：**行级 UUIDv7 变更标记（updateId）+ 每会话每类型检查点（session_sync_checkpoint）+ 窄审计表接收删除事件**。这个子域横跨全部业务表（每张表都有 updateId），但物理载体集中在三处。

## 2. 机制与载体

```mermaid
erDiagram
    session ||--o{ session_sync_checkpoint : "每类型一个游标"
    asset ||--o{ asset_audit : "删除触发器写入"
    album ||--o{ album_audit : ""
    user ||--o{ user_audit : ""
    stack ||--o{ stack_audit : ""
    person ||--o{ person_audit : ""
    memory ||--o{ memory_audit : ""
    partner ||--o{ partner_audit : ""
```

三件套的分工：

- **updateId（写侧信号）**：`server/src/decorators.ts:25-31` 定义 `UpdateIdColumn`/`CreateIdColumn`，默认值是 `immich_uuid_v7()`——UUIDv7 时间前缀有序。几乎每张业务表都有它（如 `asset.table.ts:144-145`、`album-user.table.ts:62-69`、`partner.table.ts:47-48`）。
- **UpdatedAtTrigger（写侧放大器）**：每张业务表声明 `@UpdatedAtTrigger`（如 `asset.table.ts:25`、`album.table.ts:17`、`tag.table.ts:16`），由触发器在行变化时刷新 `updatedAt`。触发器函数（`server/src/schema/functions.ts` 中的 `updated_at` 等）未逐行核——见「未核实」。
- **审计表（删除信号）**：16 张 `*-audit` 表只接删除事件。代表样本 `asset_audit`（`server/src/schema/tables/asset-audit.table.ts:4-17`）只有四列：`id`（UUIDv7 主键）、`assetId`（索引）、`ownerId`（索引）、`deletedAt`（`clock_timestamp()` 默认 + 索引）。

为什么用 UUIDv7 而不是递增整数：游标要跨表族、跨设备比较，uuid 不暴露行数也不冲突；时间前缀让「晚写入的游标值更大」在单库写序下天然成立。

## 3. 逐表解读

### session_sync_checkpoint（`server/src/schema/tables/sync-checkpoint.table.ts:15-38`）

- `(sessionId, type)` 复合主键（:18-22）：每个登录会话、每种同步类型（资产/相册/人物……）各一个游标——不同设备的会话互不干扰。
- `ack varchar`（:30-31）：客户端确认到的游标值（ack 字符串本身编码了表族+时间戳，格式未核）。
- `isPendingReset boolean`（:36-37）：服务端判定该类型需要全量重置时置位。
- `createdAt`/`updatedAt`/`updateId`（:24-34）：检查点自身的更新也走同步。
- 主键引用 session 外键 CASCADE（:18-19）：登出删会话即清检查点，下次登录全量重拉。

### 16 张 `*-audit` 表的清单与归属

形制与 asset_audit 相同，列随域略有差异（主键列名不同、随域带 owner 或 albumId）：

| 域 | 审计表 | 声明位置 |
| --- | --- | --- |
| 相册 | album_audit（带 albumId+userId）、album_asset_audit、album_user_audit | `album-audit.table.ts:4`、`album-asset-audit.table.ts:5`、`album-user-audit.table.ts:4` |
| 资产派生 | asset_edit_audit、asset_face_audit、asset_metadata_audit、asset_ocr_audit | `asset-edit-audit.table.ts:4`、`asset-face-audit.table.ts:4`、`asset-metadata-audit.table.ts:4`、`asset-ocr-audit.table.ts:4` |
| 回忆 | memory_audit、memory_asset_audit | `memory-audit.table.ts:4`、`memory-asset-audit.table.ts:5` |
| 其余 | partner_audit、person_audit、person_group_audit、stack_audit、user_audit、user_metadata_audit | 各文件 `:4-5` 的 `@Table` 声明 |

代表样本的列：`album_audit` 带 `albumId` + `userId`（`server/src/schema/tables/album-audit.table.ts:4-17`）——相册删除要通知所有协作者，所以多留一列 userId。

### 触发深度的取舍（审计写入的 WHEN 条件）

- `pg_trigger_depth() = 0`：只记用户直接操作触发的删除（`asset.table.ts:26-31`、`stack.table.ts:18-23`、`person.table.ts:26-31`、`memory.table.ts:20-25`、`partner.table.ts:17-22`，以及 asset_edit/asset_metadata/asset_ocr/user_metadata 各自的审计触发器）。
- `pg_trigger_depth() <= 1`：放宽一层，容纳「删相册级联删成员」这类一级级联（`album-asset.table.ts:17-22`、`album-user.table.ts:35-41`、`memory-asset.table.ts:17-22`）。
- 判断：级联链深的域放宽到 1，避免「删一本相册产生 N 条重复审计」；但两层级联（删用户→删相册→删成员）在最深处不再记——同步端靠上层审计（user_audit/album_audit）推断，这是有意的减重。

### version_history（`server/src/schema/tables/version-history.table.ts:3-13`）

- 只有 `version varchar` + `createdAt`：服务端每次升级追加一行。判断：这不是给客户端的同步机制，而是排障时回答「这库经历过哪些版本」的日志表。

### 带游标的表族（抽样证据）

`updateId`/`createId` 的覆盖面极广，抽样核对（列声明行号）：

| 表 | 游标列 | 证据 |
| --- | --- | --- |
| asset | updateId | `asset.table.ts:144-145` |
| album / album_asset / album_user | updateId / createId | `album.table.ts:54-55`、`album-asset.table.ts:36-37`、`album-user.table.ts:62-69` |
| person / person_group | updateId / createId | `person.table.ts:83-84`、`person-group.table.ts:33-40` |
| memory / memory_asset / tag / stack | updateId | `memory.table.ts:66-67`、`memory-asset.table.ts:36-37`、`tag.table.ts:45-46`、`stack.table.ts:34-35` |
| session / api_key / user | updateId | `session.table.ts:47-48`、`api-key.table.ts:39-40`、`user.table.ts:85-86` |
| activity / partner / library / asset_exif / asset_file | updateId / createId | `activity.table.ts:64-65`、`partner.table.ts:38-48`、`library.table.ts:45-46`、`asset-exif.table.ts:116-117`、`asset-file.table.ts:38-39` |
| asset_metadata / user_metadata / system_metadata / asset_ocr | updateId | `asset-metadata.table.ts:40-41`、`user-metadata.table.ts:41-42`、`asset-ocr.table.ts:77-78` |
| shared_link / shared_link_asset / move_history / integrity_report / workflow 族 | 无游标（或未声明） | `shared-link.table.ts` 全文无 UpdateIdColumn |

判断：游标覆盖的是「会被移动端缓存与展示」的数据；匿名链接、搬移锁、完整性报告这类服务端私有状态不参与同步——游标列的分布本身就是「哪些数据属于客户端镜像」的边界声明。

### 局部全量重置协议

三处证据拼出的机制：OCR 重算用 TRUNCATE 清表并触发 `asset_ocr_set_is_pending_reset`（`asset-ocr.table.ts:24-29`）；session 与检查点表都出现 `isPendingSyncReset`/`isPendingReset` 列（`session.table.ts:50-51`、`sync-checkpoint.table.ts:36-37`）。推断：当某表族发生不可增量表达的变更（全量重算、TRUNCATE），服务端置位标记，客户端丢弃本地缓存全量重拉该表族。置位的具体服务层代码未核——进「未核实」。

## 4. 状态机与不变量

- **「行变了必有新游标」**：任何业务更新路径都必须经过触发器维护的 updateId。不变量由 `@UpdateIdColumn` 声明 + 默认值函数（`decorators.ts:25-31`）保证——绕过 ORM 直接 UPDATE 也会走触发器（触发器函数实现未核，进「未核实」）。
- **「删除必留痕」**：业务表删除路径全部带审计触发器；审计表本身无外键（assetId 是普通 uuid 列，`asset-audit.table.ts:9-16`）——主行删除后审计行必须还能存在。
- **「游标可重放」**：UUIDv7 单调性 + 检查点 ack 值，断线后客户端从 ack 继续拉；`isPendingReset` 是「局部失效」逃生门。
- **「会话隔离」**：检查点主键含 sessionId（`sync-checkpoint.table.ts:18-22`），换设备登录不共享进度；检查点随 session CASCADE 清理。

## 5. 典型查询与支撑索引

| 查询 | 支撑索引 |
| --- | --- |
| 「owner 在游标之后变过的资产」 | `(ownerId, updateId)`（`asset.table.ts:62`） |
| 「各业务表的删除事件流」 | 审计表 `deletedAt` 与实体 id 索引（`asset-audit.table.ts:9-16`） |
| 「这个会话同步到哪了」 | session_sync_checkpoint 复合主键（`sync-checkpoint.table.ts:18-22`） |
| 「某实体是否仍存在」 | 业务表主键；审计表用于确认删除 |
| 增量拉取的范围扫描形态 | 各表 `updateId` 单列索引（如 `album.table.ts:54-55`、`memory.table.ts:66-67`） |

判断：同步拉取是「每表族按 updateId > 游标」的范围扫描，UUIDv7 保证新写入的游标值大于历史值，B-tree 范围扫描天然贴合插入顺序。

## 6. 取舍与坑

- **值得抄**：
  - 删除信号独立成窄表，不与业务行混存——业务表保持紧凑，删除事件还有「谁删的」扩展空间（ownerId/userId 就是为此留的）。
  - 游标按「会话 × 类型」分片——不同表族的变更频率差异巨大（资产百万级，用户配置个位数），共用一个游标会被慢表族拖住。
  - 触发深度区分用户操作与级联删除，避免审计爆炸。
  - 局部重置走标记位而不是全库重置，故障半径只到单个表族。
- **不该照搬**：updateId 每行一列 + 每表一索引，对写放大敏感的表（高频计数器类）代价高；只有「行状态会被客户端缓存」的表才需要。
- **坑**：UUIDv7 的单调性依赖同毫秒内的序列位，多节点写时钟漂移会破坏严格有序——单库单写场景成立，多主架构要换全局序列方案。
- **坑**：审计表无外键意味着「孤儿审计行」是常态，清理策略（按 deletedAt 老化）要自己建——本快照未读到清理机制。
- **坑**：触发器承担同步语义后，手工修数据（运维 UPDATE）也会推进游标——这通常是想要的，但要知道「改库即同步」。

### 与两类常见替代方案的对照（判断）

| 方案 | 变更感知 | 删除感知 | 断点续传 | Immich 三件套 |
| --- | --- | --- | --- | --- |
| 轮询 `updated_at` | 可用 | 感知不到 | 靠时间戳回溯，边界抖动 | 审计表补删除；UUIDv7 游标无时钟解析歧义 |
| CDC / 事件日志（Debezium 类） | 可用 | 可用 | 靠日志位点 | 不需要额外基础设施，单库自托管部署无中间件 |
| 客户端全量重拉 | 简单 | 简单 | 天然 | 检查点 + 游标把重拉限制在单表族（`isPendingReset` 逃生门） |

判断：Immich 的选择是「部署简单优先」——不引入消息中间件，把变更捕获下沉到触发器；代价是触发器与业务写入同事务，写放大由每表一索引承担。数据规模到需要解耦写入与同步时，这套触发器协议可以整体替换为 CDC，客户端协议（游标 + ack + 局部重置）不用变。

### 审计表核对口径说明

16 张审计表的清单来自目录文件名（`server/src/schema/tables/*-audit.table.ts`，共 16 个文件）与 `@Table` 声明行号（各文件 :4-5）；「形制相同」的结论核对过三个代表样本（asset_audit、album_audit、album_audit 的列清单），其余 13 张只核对了声明行与文件名归属。判断：形制由同一套装饰器模式生成（PrimaryGeneratedUuidV7Column + 两个索引列 + clock_timestamp 删除时间），走样的概率低，但精确列名以文件为准。

### 增量同步的完整时序（推断整理）

按 schema 证据拼接的一次同步循环：

1. 客户端带 sessionId 查 `session_sync_checkpoint` 取各 type 的 ack（复合主键点查，`sync-checkpoint.table.ts:18-22`）。
2. 按表族扫 `updateId > ack` 的行（如 `(ownerId, updateId)` 索引，`asset.table.ts:62`）。
3. 扫对应审计表 `deletedAt > ack` 的删除事件（`asset-audit.table.ts:9-16` 索引）。
4. 返回新游标，客户端确认后回写 ack（upsert 检查点行）。
5. 若某表族被置 `isPendingReset`（:36-37），客户端丢弃该表族本地缓存全量重拉。

判断：第 2、3 步的游标比较都基于单调 UUIDv7，两步共用同一个 ack 时间点即可保证「先见删除、再见新增」或反之都不丢事件——前提是删除事件与业务写入在同一事务顺序里产生（触发器同事务保证了这一点）。

## 来源

- [oss] immich-app/immich @ a703878（AGPL-3.0），快照经 GitHub tarball 获取；行号出自 `server/src/schema/tables/`、`server/src/decorators.ts`、`server/src/schema/migrations/`

## 未核实

- `updated_at`、`immich_uuid_v7` 等触发器函数的实现（`server/src/schema/functions.ts` 未读）。
- 同步拉取接口的游标 ack 编码格式与分页策略（服务层代码未读）。
- 16 张审计表各自的列差异（读了个代表样本 + 每表声明行号，逐列差异未全核）。
- 审计行的清理/老化策略。
- `isPendingSyncReset` 在 session 表与检查点表的联动逻辑与置位代码。
