# Immich 子域深读：相册、共享与互动

> 基线：immich-app/immich @ a703878（GitHub tarball 只读快照）。`路径:行号` 相对快照根目录。

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/albums-and-sharing.md](schema/albums-and-sharing.md)。

## 1. 这个子域解决什么业务问题

照片是私人资产，「给别人看」有四种授权形态，它们的约束各不相同：

1. **相册协作**：指定成员、分角色（owner/editor/viewer），成员进出是显式管理。
2. **伴侣时间线**：夫妻/伙伴互看对方时间轴，是用户级的双向授权，与相册无关。
3. **匿名链接**：不登录也能看，凭一条密钥 URL，带过期/密码/能力开关。
4. **相册互动**：评论与点赞，只能发生在「相册成员关系成立」的语境里。

建模上要回答：所有权放在哪张表？怎么用数据库约束保证「恰好一个 owner」？匿名凭据怎么存？互动怎么绑定到「确实在册」的资产？以及这四种授权的每一笔变更，都要能被另一端设备增量同步到（每张表都带 updateId/createId 游标）。

## 2. 实体与关系

```mermaid
erDiagram
    album ||--o{ album_asset : "成员"
    asset ||--o{ album_asset : ""
    album ||--o{ album_user : "协作者"
    user ||--o{ album_user : ""
    album ||--o{ activity : "评论/点赞"
    asset ||--o{ activity : ""
    user ||--o{ partner : "分享给"
    user ||--o{ shared_link : "创建"
    album ||--o| shared_link : "整册链接"
    shared_link ||--o{ shared_link_asset : "散张链接"
    asset ||--o{ shared_link_asset : ""
```

## 3. 逐表解读：非显然列、约束与索引

### album（`server/src/schema/tables/album.table.ts:16-55`）

- **没有 ownerId 列**：所有权是 album_user 里 `role='owner'` 的那一行。判断：这是「所有权是一种角色」的彻底版，共享相册（多人共建）不需要改表。
- `albumThumbnailAssetId` 外键 SET NULL + 列注释 "Asset ID to be used as thumbnail"（:28-34）：封面可悬空，悬空时客户端回退到第一张。
- `order` 枚举默认 Desc（:51-52）：相册内资产的排序方向，UI 参数落库。
- `isActivityEnabled`（:45-46）：互动开关——评论/点赞是相册级特性。
- `isPinned`（:48-49）：置顶开关，UI 状态直接落库。
- `deletedAt`（:42-43）软删除。
- 索引：updateId 索引（:54-55）服务相册域增量同步。

### album_asset（`server/src/schema/tables/album-asset.table.ts:15-38`）

- `(albumId, assetId)` 复合主键（:24-28），双外键 CASCADE。
- 语句级 AFTER DELETE 触发器记审计，`WHEN pg_trigger_depth() <= 1`（:17-22）：只在用户操作（或深度 1 的级联）时记，不放大。
- `createdAt/updatedAt/updateId`（:30-37）：成员关系的变更也进同步流。
- 判断：不用任何「序号/顺序」列，相册排序完全靠 album.order 方向 + 加入时间——顺序需求弱的产品不要为排序建列。

### album_user（`server/src/schema/tables/album-user.table.ts:20-73`）

- `(albumId, userId)` 复合主键 + `role` 枚举（:43-60）。
- **部分唯一索引** `UNIQUE(albumId) WHERE role = 'owner'`，索引名 `album_user_unique_owner`（:21-26）：每本相册在数据库层恰好一个 owner，无主/双主都插不进去。
- `createId`（UUIDv7，:62-63）：该成员关系的创建游标——分享操作也要进增量同步。
- 插入触发器 `album_user_after_insert`（:29-34）与删除触发器（:35-41）：审计 + 通知。

### partner（`server/src/schema/tables/partner.table.ts:15-49`）

- `(sharedById, sharedWithId)` 复合主键（:24-33）：有向边。「互相看」是两行。
- `inTimeline`（:44-45）：对方照片是否混入我的时间轴——授权与展示开关分开。
- `createId`/`updateId`（:38,47-48）：双向同步游标。
- 语句级删除审计触发器（:17-22）。

### shared_link / shared_link_asset（`server/src/schema/tables/shared-link.table.ts:14-53`、`shared-link-asset.table.ts:5-12`）

- `key bytea` 唯一且索引，列旁源码注释写着 "use to access the individual asset"（:25-26；源码行内注释，不是数据库列注释）：URL 里的密钥即凭据，索引保证常数时间查行。判断：存的是随机密钥本身（不是用户密码哈希），唯一索引即访问凭据表。
- `type` 枚举（:28-29）区分整册/散张两种形态：整册走可空 `albumId` 外键（:40-41），散张走 `shared_link_asset` 成员表（双外键复合主键，无其他列——纯关联）。
- `expiresAt`（:34-35）可空=永久；`password` 可空（:49-50）；`allowUpload`/`allowDownload`/`showExif` 三个能力开关（:37-47）——判断：能力只有三个布尔，落列比建权限表划算；增加能力类型时再加列即可。
- `slug` 可空唯一（:52-53）：自定义短路径，唯一性由数据库保证。
- **没有软删除列、没有 updateId**：链接直接物理删。判断：匿名凭据没有「停用后追溯」需求，硬删即撤销；匿名访问者也不参与增量同步。

### activity（`server/src/schema/tables/activity.table.ts:20-66`）

- `albumId`/`userId` 外键非空，`assetId` 可空（:49-56）：可对整册评论（无 asset）。
- **外键直接引用成员表复合键**（:32-38）：`(albumId, assetId)` 必须先存在于 album_asset——「给不在相册里的资产点赞」在数据库层不可能。
- 部分唯一索引 `UNIQUE(assetId, userId, albumId) WHERE isLiked = true`（:22-27）：一人一资产一赞；评论不受限。
- CHECK `activity_like_check`：`(comment IS NULL AND isLiked) OR (comment IS NOT NULL AND NOT isLiked)`（:28-31）——点赞和评论互斥，一行只能是一种互动。判断：把两种互动压进一张表靠 CHECK 分流，省一张表；互动类型再多就该拆了。
- `comment TEXT`（:58-59）与 `isLiked BOOLEAN`（:61-62）是仅有的两个业务列；`updateId`（:64-65）让评论进同步流。

### shared_link 的两种形态与游标覆盖

| 维度 | 整册链接 | 散张链接 |
| --- | --- | --- |
| 指向 | 可空 `albumId` 外键（:40-41） | `shared_link_asset` 成员行（双外键复合主键，`shared-link-asset.table.ts:5-12`） |
| 成员变化 | 随相册成员自动变化 | 逐个增删成员行 |
| 上传能力 | allowUpload 开关（:37-38） | 同左 |

同步游标视角：album/album_asset/album_user/partner/activity 都带 updateId/createId（如 `album.table.ts:54-55`、`activity.table.ts:64-65`），而 shared_link/shared_link_asset 全文无游标列（`shared-link.table.ts` 无 UpdateIdColumn 声明）。判断：登录用户的协作状态会被其他设备镜像，匿名链接是服务端私有凭据——游标列的有无划出了「同步边界」。

## 4. 状态机与不变量

- **恰好一个 owner**：`UNIQUE(albumId) WHERE role='owner'`（`album-user.table.ts:21-26`）——转让所有权是「插新 owner 行 + 删旧 owner 行」同事务完成，数据库挡住中间态外泄。
- **互动必须挂在册内资产**：`(albumId, assetId)` 复合外键指向 album_asset（`activity.table.ts:32-38`）——资产被移出相册时 CASCADE 清互动。
- **链接撤销即删除**：shared_link 无软删除，物理删行即失效；成员行 CASCADE（`shared-link-asset.table.ts:10-11`）。
- **伴侣授权无审批流**：partner 是直接生效的有向边（`partner.table.ts:24-33`），没有 pending/accepted 状态列。
- **匿名凭据无状态**：shared_link 只有 expiresAt 一个时间开关，没有 revoked 列——撤销即删行。

## 5. 典型查询与支撑索引

| 查询 | 支撑索引 |
| --- | --- |
| 相册详情页（成员 + 资产列表） | album_asset/album_user 复合主键前缀扫描 |
| 校验/切换 owner | `album_user_unique_owner`（`album-user.table.ts:21-26`） |
| 「对方的照片」时间轴 | partner 复合主键 + asset 的 owner 过滤索引 |
| 匿名链接鉴权 | shared_link.key 唯一索引（`shared-link.table.ts:25-26`） |
| 散张链接的资产集合 | shared_link_asset 复合主键（`shared-link-asset.table.ts:5-12`） |
| 「我给这张照片点过赞吗」 | `activity_like_idx` 部分唯一索引（`activity.table.ts:22-27`） |
| 相册评论流 | album/asset 外键 + updateId 索引（:64-65） |
| 增量同步相册域 | 各表 updateId/createId 索引（如 `album.table.ts:54-55`、`album-user.table.ts:62-69`） |

## 6. 取舍与坑

- **值得抄**：所有权=角色 + 部分唯一索引；互动外键引用成员复合键；匿名凭据一行一开关；「授权动作本身带同步游标」（createId）让分享状态多端一致。
- **不该照搬**：album 无 ownerId 列的写法要求所有「我的相册」查询都走 album_user——首页「我拥有的相册」每次都要按 role 过滤；相册数量巨大的产品要给 `(userId, role)` 加辅助索引（本快照未读到该索引）。
- **坑**：activity 的 CHECK 互斥（:28-31）意味着「带文字的赞」不存在；产品演化出 reaction 表情时这个约束会成为迁移障碍。
- **坑**：shared_link 的能力开关是白名单布尔，缺少「默认拒绝」的集中校验点——新增能力列时要同步改所有读取方。
- **坑**：partner 是有向边，「互相授权」要两行——查询「我们互相共享了吗」要查两次；应用层要小心只显示两行都存在的状态。

### 互动的开关与挂点语义

- `album.isActivityEnabled`（`album.table.ts:45-46`）是相册级总开关——activity 行的存在与否不表达「关闭」，关闭是产品语义，数据库不删历史互动。判断：开关与数据分离，重新打开后评论还在。
- `activity.assetId` 可空（`activity.table.ts:55-56`）+ 复合外键 `(albumId, assetId)` 引用 album_asset（:32-38）的组合，精确表达了三种合法挂点：册级评论（asset NULL）、册内资产互动、以及「资产不在册则不可能有互动」的硬约束。
- 点赞的部分唯一索引以 `(assetId, userId, albumId)` 三列为键（:24-26）而非只有 asset+user——同一资产在不同相册的点赞互相独立，因为互动本身挂在「资产在册」关系上。

### 「谁看得到这本相册」的解析路径（判断）

按 schema 推断的授权解析顺序：

1. owner/editor/viewer 任一行命中 → 完整访问（`album_user` 复合主键 + role）；
2. 否则查 `shared_link`：整册链接（albumId 命中且未过期）→ 受能力开关约束的匿名访问；
3. 散张链接的可见性不经过 album——`shared_link_asset` 的成员行就是授权本身；
4. partner 与相册无关：对方时间轴的可见性由 asset.ownerId + partner 边决定，与任何相册无关。

判断：四种授权互相独立、不叠加计算——每种形态一行凭据，鉴权时四次点查（album_user / shared_link.key / shared_link_asset / partner），全部有索引支撑。这种「授权形态平铺」比统一 ACL 表多四次点查，但每种形态的语义都极简单；授权形态组合爆炸的产品再考虑统一 ACL。

边界提醒：album_user 的 role 枚举含 viewer 档（默认值是 editor，`album-user.table.ts:59-60`），而 shared_link 的能力开关只有 allowDownload/showExif 两个只读维度加 allowUpload——同一「看」的语义在两种形态里的粒度不同，产品层要对齐口径。

## 来源

- [oss] immich-app/immich @ a703878（AGPL-3.0），快照经 GitHub tarball 获取；行号出自 `server/src/schema/tables/`

## 未核实

- `album_user.role`、`shared_link.type` 枚举完整取值（未读 enums.ts）。
- 所有权转让的具体事务边界（服务层代码未读）。
- 相册封面回退逻辑（客户端/服务端分工）。
- `album.order` 影响的查询路径（列表 SQL 未读）。
- shared_link 的过期清理机制（是否有定时任务删过期行，未读到）。
