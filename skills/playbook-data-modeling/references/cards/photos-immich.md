# Immich：照片行业的自托管相册数据建模与数据库优化

> 一句话定位：Immich 是自托管的照片/视频管理平台（类 Google Photos），TypeScript/NestJS 服务端 + PostgreSQL（必需，依赖 pgvector 类扩展），表定义全部改写为装饰器式的 `@immich/sql-tools`；最值得学的是它怎么用「校验和部分唯一索引」做上传去重、用「行级 UUIDv7 变更标记 + 每会话检查点 + 窄审计表」搭增量同步，以及把 ML 派生数据（向量、人脸框、OCR）垂直拆表并配专用索引。

## 概况

| 项 | 内容 |
| --- | --- |
| 仓库 | immich-app/immich @ commit a703878（任务给定的快照锚点；快照为 GitHub tarball，无 `.git`，commit 无法本地复核） |
| 行业 | 照片/视频管理（自托管相册、时间线、人脸聚类、地理检索） |
| 技术栈与数据库 | TypeScript + NestJS + Kysely；表结构用 `@immich/sql-tools` 装饰器声明（`@Table`/`@Index`/`@ForeignKeyColumn`），迁移用时间戳命名的 TS 文件；仅支持 PostgreSQL，启动时按配置创建 `uuid-ossp`、`unaccent`、`cube`、`earthdistance`、`pg_trgm` 和向量扩展（`server/src/schema/migrations/1744910873969-InitialMigration.ts:27-32`），向量扩展按方言解析（`pgvector`/`vectorscale`，`server/src/schema/migrations/1744910873969-InitialMigration.ts:3,25`） |
| 许可证 | AGPL-3.0 [1]。依据：快照根目录 `LICENSE:1-2`，"GNU AFFERO GENERAL PUBLIC LICENSE Version 3, 19 November 2007" 全文为标准 AGPL 文本 |
| 规模 | 约 120.9k star（2026-12 经 GitHub 检索核实 [2]）；**71 张表**。口径：全部为项目自建业务表（含 16 张 `*-audit` 审计表；无框架托管的会话/缓存表）。数法：`grep -c '@Table(' server/src/schema/tables/*.table.ts \| awk -F: '{s+=$2} END {print s}'` = 71（67 个文件，其中 `asset-av.table.ts` 与 `video-stream.table.ts` 各含 3 张表） |
| Schema 文件 | `server/src/schema/tables/`（全部表定义）、`server/src/schema/enums.ts`（枚举）、`server/src/schema/functions.ts`（触发器函数）、`server/src/schema/migrations/`（`1744910873969-InitialMigration` 起的全量迁移链）。旧版 TypeORM `entities/` 目录在此快照中不存在，表定义已全部迁到 `schema/` |

两点阅读提示：

第一，迁移链起点非常老——`1744910873969-InitialMigration.ts:120` 建的还是旧表名 `assets`（含 `deviceAssetId`、`isArchived` 等列），后续迁移再改名与删列（`1776263790468-DropDeviceIdAndDeviceAssetId.ts:4` 删 `deviceAssetId`），所以读现状要看 `schema/tables/`，不要从 InitialMigration 逆推现状。

第二，大量业务规则写在数据库触发器里：`@UpdatedAtTrigger` 维护 `updatedAt`，`@AfterDeleteTrigger` 往审计表写删除事件，`@AfterUpdateTrigger` 维护反范式列。这不是运维偷懒，而是 immich 增量同步协议的基座——「哪些行变了、哪些行没了」的答案全部由触发器维护的列和审计表给出。

## 这个项目要解决的建模难题

1. **上传幂等与去重**：同一文件可能被多台设备重复上传、外部库反复导入。它必须回答「什么算同一张照片」——答案不是文件路径（可变），而是 SHA1 校验和；且去重范围必须按「拥有者 + 逻辑库」隔离，不能全局唯一。
2. **时间轴读路径**：手机相册的主查询是「按拍摄日期分日/分月翻页」，拍摄时间（EXIF 里的 `localDateTime`）和文件系统时间（`fileCreatedAt`）是两回事，需要为两种聚合粒度各建表达式索引。
3. **ML 派生数据放哪**：CLIP 向量、人脸向量、人脸框、OCR 都是任务产物，可能重算、可能缺失；把它们塞进资产热表会让每次列表查询背上一堆 NULL 大列。答案是一物一表垂直拆分，向量列单独建 HNSW 索引。
4. **多端增量同步**：移动端离线可用，重新上线时只拉取「上次之后的变化」。数据库必须能回答「给定游标，哪些行变了、哪些行被删了」——单靠 `updated_at` 不够，删除尤其不够。
5. **共享协作的所有权表达**：相册可以有多个协作者但必须恰好一个 owner；伴侣时间线（partner）是双向授权；公开链接（shared link）是匿名凭据。这三种共享形态各有不同的约束需求。

## 骨干实体关系

```mermaid
erDiagram
    user ||--o{ asset : "拥有"
    library ||--o{ asset : "外部库归属"
    asset ||--o{ asset_file : "缩略图/预览/转码"
    asset ||--o| stack : "堆叠成员"
    asset ||--o{ album_asset : "入册"
    album ||--o{ album_asset : ""
    album ||--o{ album_user : "协作者"
    user ||--o{ album_user : "按角色"
    user ||--o{ memory : "回忆"
    memory ||--o{ memory_asset : "回忆配图"
    user ||--o{ tag : "标签"
    person_group ||--o{ asset_face : "人物"
    asset ||--o{ asset_face : "检出人脸"
    asset_face ||--o| face_search : "1:1 向量"
    asset ||--o| smart_search : "1:1 CLIP 向量"
```

未画入但重要的关系：`person_group ||--o| person`——person 行的主键是 `(ownerId, personGroupId)` 复合键，等于「每个人物条目」绑死在一个分组上（`server/src/schema/tables/person.table.ts:40-54`）；`asset_exif` 与 asset 1:1（外键即主键）；`tag_closure` 把 tag 树展开成祖先/后代闭包对；`session_sync_checkpoint` 挂在 session 下按同步类型存游标；16 张 `*-audit` 表从各主表经删除触发器写入，不在常态外键图中。

## 子域与深读

全部业务表按子域的全景清单见 [object-map](../detail/photos-immich/object-map.md)。每个子域每张表的全部字段见「表结构」一列的文件，由提取脚本从源码生成，不做概括。

| 子域 | 解决什么问题 | 表数 | 深读 | 表结构 |
| --- | --- | --- | --- | --- |
| 资产本体与派生文件 | 上传去重、产物管理、EXIF/OCR 摄取、任务幂等、文件搬移 | 13 | [asset-and-files](../detail/photos-immich/asset-and-files.md) | [schema](../detail/photos-immich/schema/asset-and-files.md) |
| 人物、人脸与检索 | 人脸聚类、CLIP/OCR/地名四条检索路径 | 11 | [people-and-search](../detail/photos-immich/people-and-search.md) | [schema](../detail/photos-immich/schema/people-and-search.md) |
| 相册与共享 | 四种授权形态：协作/伴侣/匿名链接/互动 | 6 | [albums-and-sharing](../detail/photos-immich/albums-and-sharing.md) | [schema](../detail/photos-immich/schema/albums-and-sharing.md) |
| 组织与回忆 | 堆叠、回忆卡片、标签树 | 6 | 见全景「组织与回忆」小节 | [schema](../detail/photos-immich/schema/organization-and-memories.md) |
| 账号与凭据 | 登录会话树、API Key、Passkey、配额 | 7 | 见全景「账号与凭据」小节 | [schema](../detail/photos-immich/schema/identity-and-credentials.md) |
| 同步与审计 | 增量同步协议：游标 + 检查点 + 删除流水 | 18 | [sync-and-audit](../detail/photos-immich/sync-and-audit.md) | [schema](../detail/photos-immich/schema/sync-and-audit.md) |
| 互动、插件与工作流 | 评论/点赞、WASM 插件、串流会话 | 10 | 见全景「互动、插件与工作流」小节 | [schema](../detail/photos-immich/schema/activity-and-workflows.md) |

## 骨干表逐列解读

以下 18 张骨干表每个核心子域至少一张。每张按「用途 → 表结构 → 非显然列 → 主要查询与索引」展开；`id`、时间戳、普通外键等常规列合并带过。partner、activity、stack、move_history、user、system_metadata、library 等其余表见全景与深读。

### 1. asset —— 校验和去重、软删除与同步游标的交汇点

用途：照片/视频主行，全库读写的中心。

表结构（`server/src/schema/tables/asset.table.ts:74-158`）：`id` UUID 主键、`ownerId` 外键 CASCADE、`createdAt`/`updatedAt`/`deletedAt`（软删除）为常规列；业务列如下。

非显然列：

- `checksum bytea` + `checksumAlgorithm`（:99-103）：SHA1 内容哈希，去重与上传幂等的唯一依据；`deviceAssetId`（设备侧 ID）已被迁移删除（`server/src/schema/migrations/1776263790468-DropDeviceIdAndDeviceAssetId.ts:4`）。
- 三时间列分立：`fileCreatedAt`/`fileModifiedAt` 是文件系统时间（:87-91），`localDateTime` 是 EXIF 本地拍摄时间（:132-133）。
- `livePhotoVideoId` 自引用外键（:105-106）把 Live Photo 静帧与视频互指；`stackId`（:135-136）指向堆叠；`duplicateId`（:138-139）标记重复组。
- `status` 枚举默认 active（:141-142）表达回收站生命周期；`visibility` 枚举默认 timeline（:147-148）表达展示过滤，两者正交。
- `updateId` UUIDv7（:144-145）：触发器维护的行级同步游标；`thumbhash bytea`（:117-118）存模糊占位图。

主要查询与索引：

- 上传查重：`(ownerId, checksum)` 等值——两条部分唯一索引（:37-48，详见「性能」第 1 条）；repository 侧 `getUploadAssetIdByChecksum`（`server/src/repositories/asset.repository.ts:693-698`）。
- 时间轴翻页：`localDateTime` 的日/月表达式索引（:49-56）。
- 增量同步：`(ownerId, updateId)`（:62）。
- 「时间轴可见」过滤：`(id) WHERE visibility='timeline' AND deletedAt IS NULL`（:68-72）。

### 2. asset_file —— 附属文件按「资产 + 类型」一行一个

用途：缩略图/预览/转码视频等派生产物的路径登记。

表结构（`server/src/schema/tables/asset-file.table.ts:16-49`）：`id`、`assetId` 外键 CASCADE、时间戳为常规列。

非显然列：`type` 枚举（:32-33）区分产物种类；`path`（:35-36）；`isEdited`/`isProgressive`/`isTransparent` 三个编码特征布尔（:41-48）。

索引与约束：`UNIQUE(assetId, type, isEdited)`（:17）——同一资产同一类产物只允许一行，写入可 upsert；`updateId` 索引（:38-39）。

主要查询：展示层按 `(assetId, type)` 取产物路径——唯一索引前缀即查询路径。

### 3. asset_exif —— 热表垂直拆分 + 地理索引 + 自动堆叠键

用途：EXIF 摄取参数，与 asset 严格 1:1（`assetId` 外键即主键，:23）。

表结构（`server/src/schema/tables/asset-exif.table.ts:22-121`）：二十余个可空列，常规列极少（只有 updatedAt/updateId）。

非显然列：相机与光学参数一组（`make/model/lensModel/fNumber/focalLength/iso/exposureTime`，:26-102）；`latitude/longitude`（:63-66）与反查地名 `city/state/country`（:68-75）；联动键 `livePhotoCID`（:86-87）与 `autoStackId`（:104-105）；`lockedProperties text[]`（:119-120）记录用户锁定的属性。

索引与约束：`GIST(ll_to_earth(latitude, longitude))`（:16-20）；`city`/`livePhotoCID`/`autoStackId` 单列索引（:68,86,104）。

主要查询：按城市/相机筛选、附近照片、连拍自动归堆——分别落在 city 索引、地球坐标 GIST、autoStackId 索引上。

### 4. asset_edit —— 剪辑命令日志

用途：记录对资产做过的每个剪辑动作，可重放。

表结构（`server/src/schema/tables/asset-edit.table.ts:34-55`）：`id`、`assetId` 外键、`updatedAt` 为常规列。

非显然列：`action` 枚举 + `parameters jsonb`（:41-45）；`sequence` 序号（:47-48）。

索引与约束：`UNIQUE(assetId, sequence)`（:33）保证命令有序且不重复；插入/删除触发器维护 asset 的 `isEdited`（:20-32）。

主要查询：按 assetId 取命令序列重放——唯一索引前缀。判断：事件溯源式编辑记录，只溯「编辑」一个聚合。

### 5. album —— 所有权下沉后的相册本体

用途：相册的元数据壳。

表结构（`server/src/schema/tables/album.table.ts:16-55`）：`id`、时间戳、`deletedAt` 软删除为常规列；**没有 ownerId 列**。

非显然列：`albumThumbnailAssetId` 外键 SET NULL，列注释 "Asset ID to be used as thumbnail"（:28-34）；`order` 排序方向枚举（:51-52）；`isActivityEnabled`/`isPinned` 开关（:45-49）。

主要查询：相册列表走 album_user（所有权在协作者表）；封面悬空时回退第一张。判断：所有权=角色的彻底版，代价是「我的相册」查询都要 JOIN。

### 6. album_user —— 部分唯一索引保证恰好一个 owner

用途：相册协作者与角色。

表结构（`server/src/schema/tables/album-user.table.ts:42-72`）：`(albumId, userId)` 复合主键、时间戳为常规列。

非显然列：`role` 枚举默认 editor（:59-60）；`createId` UUIDv7（:62-63）让「分享动作」本身可被增量同步。

索引与约束：`UNIQUE(albumId) WHERE role='owner'`（:21-26，索引名 `album_user_unique_owner`）——数据库层挡住无主/双主；插入/删除触发器（:29-41）做审计与通知。

主要查询：相册成员列表、owner 校验——复合主键 + 部分唯一索引。

### 7. album_asset —— 相册成员关系

用途：资产入册。

表结构（`server/src/schema/tables/album-asset.table.ts:15-38`）：`(albumId, assetId)` 复合主键 + 双外键 CASCADE（:24-28）+ 时间戳与 `updateId`（:30-37），无业务列。

约束与触发器：语句级 AFTER DELETE 审计（:17-22）。下游 `activity` 的外键直接引用这个复合键（`server/src/schema/tables/activity.table.ts:32-38`），保证互动只挂在册内资产。

主要查询：相册详情页成员列表——复合主键前缀扫描。

### 8. person —— 主键绑死「拥有者 + 分组」的人物条目

用途：人脸聚类确认后的「人物」（名字、头像、生日）。

表结构（`server/src/schema/tables/person.table.ts:39-84`）：时间戳与名字/头像/颜色为常规列。

非显然列：主键 `(ownerId, personGroupId)`（:40-54）——人物不独立编号；`faceAssetId` 外键指代表脸，SET NULL（:74-75）；`isHidden`（:68-69）折叠未确认人物；`birthDate date` + CHECK 不晚于今天（:38,71-72）。

索引与约束：`GIN(f_unaccent(name) gin_trgm_ops)`（:20-24）人名模糊搜索；两个删除触发器分别记审计与清分享（:26-37）。

主要查询：人名搜索走 trigram 索引；人物照片集合走 asset_face 的部分索引（见第 10 张）。

### 9. person_group —— 聚类分层的中转表

用途：「一个被追踪的人脸簇」，上挂聚类容器。

表结构（`server/src/schema/tables/person-group.table.ts:23-40`）：`id`、`clusterGroupId` 外键 CASCADE（:27-28）、时间戳与游标列，无业务列。

判断：聚类重算 = 新建 cluster_group + person_group 迁移，旧容器整体废弃；person 行跟着 person_group 的主键走，迁移是行级 UPDATE。

主要查询：经 person 复合主键间接访问，本表自身无独立索引需求。

### 10. asset_face —— 反范式三列 + 三条部分索引的人脸表

用途：每张检出人脸的框、归属与可见性。

表结构（`server/src/schema/tables/asset-face.table.ts:50-113`）：`(assetId, personGroupId)` 复合主键（:54-69）、bounding box 六整数列 + `imageWidth/Height`（:71-87）、时间戳为常规列。

非显然列：`sourceType`（:89-90）区分 ML/手动，重算保留手动；`isVisible` + `deletedAt`（:92-102）人脸级展示开关与软删除；**反范式三列** `ownerId`/`assetVisibility`/`assetDeletedAt` 从 asset 拷贝，列上方源码注释写着 "copied from the asset by triggers, so face queries can filter on them without joining asset"（:104-112；源码注释而非数据库列注释）。

索引与约束：三条部分索引（:38-49）——成员查询、可见脸集合、某人时间轴；BEFORE 触发器带 `WHEN OLD... IS NOT DISTINCT FROM NEW` 条件（:23-29）。

主要查询：「这个人出现在哪些时间轴照片里」由第三条部分索引单表扫描完成，不 JOIN asset——反范式的全部回报。

### 11. face_search —— 人脸向量 1:1 表

用途：人脸 embedding 检索。

表结构（`server/src/schema/tables/face-search.table.ts:11-16`）：`faceId` 外键即主键，`embedding` 落库为 `halfvec(512)`（声明写 vector(512)，`server/src/schema/migrations/1744910873969-InitialMigration.ts:160`），无其他列。

索引与约束：HNSW `vector_cosine_ops, ef_construction=300, m=16`（:5-10）；向量列 `synchronize: false` 由迁移单独管理。

主要查询：找相似脸（聚类/合并）——HNSW 近似检索。判断：1:1 拆表让向量删除跟随资产 CASCADE，不留孤儿向量。

### 12. smart_search —— CLIP 语义向量 + TOAST 外置

用途：全图 CLIP 向量语义检索。

表结构（`server/src/schema/tables/smart-search.table.ts:12-17`）：`assetId` 外键即主键，`embedding` 落库为 `halfvec(512)`（声明写 vector(512)，`server/src/schema/migrations/1744910873969-InitialMigration.ts:187`）。

非显然列：`storage: 'external'`（:16）把向量放 TOAST 外部存储——512 维约 2KB/行，内联会污染热页。

索引与约束：`clip_index` HNSW（:5-11）；迁移按向量扩展方言生成 DDL（`server/src/schema/migrations/1744910873969-InitialMigration.ts:486,519`）。

主要查询：自然语言找照片——HNSW 近似检索 + 召回后按 owner 过滤。

### 13. tag —— 邻接列 + 闭包表双层标签树

用途：用户自定义标签，树形。

表结构（`server/src/schema/tables/tag.table.ts:18-46`）：`id`、时间戳、`color` 为常规列。

非显然列：`UNIQUE(userId, value)`（:17）标签按用户隔离；`parentId` 自引用外键 CASCADE（:42-43）。

约束：`tag_closure` 闭包表 `(id_ancestor, id_descendant)` 双外键复合主键（`server/src/schema/tables/tag-closure.table.ts:4-10`）。

主要查询：「某标签及其全部子孙的资产」= 闭包表等值扫描 + tag_asset 关联，不递归；层级移动时重写闭包行（代价在写侧）。

### 14. memory —— 类型参数进 jsonb 的回忆卡片

用途：自动生成的回忆卡片（「去年今天」类）。

表结构（`server/src/schema/tables/memory.table.ts:26-67`）：`id`、ownerId、时间戳、`deletedAt` 为常规列。

非显然列：`data jsonb`（:45-46）按 `type` 承载不同参数；`memoryAt` 排序键（:52-54）；`showAt`/`hideAt` 展示窗口（:60-64）；`isSaved`（:48-50）注释说明未保存的回忆会被自动清理。配表 `memory_asset` 用 `(memoriesId, assetId)` 复合主键挂资产（`server/src/schema/tables/memory-asset.table.ts:24-28`）。

主要查询：今日回忆 = `showAt <= now < hideAt` 过滤 + `memoryAt` 排序。判断：jsonb 只装类型参数，排序与生命周期用强类型列，查询不被 JSON 拖累。

### 15. session —— 会话树 + 同步重置开关

用途：登录会话（含设备信息与 OAuth 关联）。

表结构（`server/src/schema/tables/session.table.ts:14-61`）：`id`、userId、时间戳为常规列。

非显然列：`token bytea` 哈希索引（:20-21）；`parentId` 自引用（:35-36）构成会话树；`oauthSid`（:56-57）关联 OAuth 单点会话；`pinExpiresAt`（:53-54）与 `isPendingSyncReset`（:50-51）。

主要查询：鉴权按 token 等值——唯一路径索引；设备级登出 = 删子树。判断：token 存哈希、按索引常数时间查行。

### 16. api_key —— 权限数组的 API 凭据

用途：机器访问凭据。

表结构（`server/src/schema/tables/api-key.table.ts:15-41`）：`id`、userId、时间戳为常规列。

非显然列：`key bytea` 哈希索引（:24-25）；`permissions varchar[]`（:36-37）——权限全集在代码枚举里，DB 原样存取。

主要查询：API 鉴权按 key 等值查行。判断：数组存权限省一张关联表，代价是无法在库里表达「拥有某权限的所有 key」这类反查。

### 17. shared_link —— 匿名分享凭据

用途：不登录即可访问的分享链接。

表结构（`server/src/schema/tables/shared-link.table.ts:14-53`）：`id`、userId、`createdAt` 为常规列；**没有软删除列**。

非显然列：`key bytea` 唯一索引，列旁源码注释 "use to access the individual asset"（:25-26；源码注释而非数据库列注释）；`type` 枚举区分整册/散张（:28-29），整册走可空 `albumId`（:40-41）、散张走 `shared_link_asset` 成员表；`expiresAt`（:34-35）、`password`（:49-50）可空；`allowUpload/allowDownload/showExif` 能力开关（:37-47）；`slug` 可空唯一（:52-53）。

主要查询：匿名鉴权按 key 等值——唯一索引常数时间。判断：能力开关落列不建权限表；撤销=物理删行。

### 18. session_sync_checkpoint —— 每会话每类型的同步游标

用途：增量同步协议的进度表。

表结构（`server/src/schema/tables/sync-checkpoint.table.ts:17-38`）：`(sessionId, type)` 复合主键、时间戳为常规列。

非显然列：`ack varchar`（:30-31）客户端确认到的游标；`isPendingReset`（:36-37）服务端触发的局部全量重置标记（OCR 的 TRUNCATE 触发器会置它，`server/src/schema/tables/asset-ocr.table.ts:24-29`）。

主要查询：同步拉取前查游标——复合主键等值；写回 ack 是 upsert。判断：游标按「会话 × 表族」分片，变更频率差异巨大的表族互不拖累。

## 性能与数据库优化

1. **校验和部分唯一索引做去重**：`UNIQUE(ownerId, checksum) WHERE libraryId IS NULL` 与 `UNIQUE(ownerId, libraryId, checksum) WHERE libraryId IS NOT NULL` 按是否外部库分裂去重范围（`server/src/schema/tables/asset.table.ts:37-48`）；导入复用 `ON CONFLICT DO NOTHING`（`server/src/repositories/asset.repository.ts:463`）。
2. **时间轴表达式索引**：`("localDateTime" AT TIME ZONE 'UTC')::date` 与 `date_trunc('MONTH', ...)` 两个表达式索引（`server/src/schema/tables/asset.table.ts:49-56`）。
3. **部分索引表达「时间轴可见」**：`asset(id) WHERE visibility='timeline' AND deletedAt IS NULL`（:68-72）；外部库扫描六列复合索引（:57-60）。
4. **模糊搜索 trigram + unaccent**：`f_unaccent` 用 IMMUTABLE 包装（`server/src/schema/migrations/1744910873969-InitialMigration.ts:66-69`），在文件名（`asset.table.ts:63-67`）、人名（`person.table.ts:20-24`）、地名三列（`InitialMigration.ts:490-496`）、OCR 文本（`ocr-search.table.ts:5-9`）建 GIN trigram 索引。
5. **向量检索 HNSW**：`clip_index` 与 `face_index` 均 `hnsw(vector_cosine_ops, ef_construction=300, m=16)`（`smart-search.table.ts:5-11`、`face-search.table.ts:5-10`），向量列 `storage external`（`smart-search.table.ts:16`），索引 DDL 按向量扩展方言生成（`InitialMigration.ts:486,519`）。
6. **地理球面索引**：`GIST(ll_to_earth(latitude, longitude))`（`asset-exif.table.ts:16-20`、`geodata-places.table.ts:24-27`），依赖 `cube` + `earthdistance`（`InitialMigration.ts:29-30`）。
7. **反范式列由触发器维护并带条件触发**：asset_face 冗余三列免 JOIN（`asset-face.table.ts:104-112`），触发器仅在相关列变化时执行（:23-29、`asset.table.ts:32-36`）。
8. **UUIDv7 作变更标记与主键**：`updateId`/`createId`/审计表主键默认 `immich_uuid_v7()`（`server/src/decorators.ts:25-31`、`asset-audit.table.ts:6`），时间有序利于 B-tree 插入局部性与范围扫描同步。
9. **删除即流水**：16 张窄审计表只存删除事件（`asset-audit.table.ts:4-17`），触发器按 `pg_trigger_depth()` 区分用户删除与级联（`asset.table.ts:26-31` vs `album-asset.table.ts:17-22`），避免审计爆炸。
10. **清退冗余索引 + 静态表填充因子**：迁移一次删 5 个无用索引（`1746636476623-DropExtraIndexes.ts:18-22`）；静态词典表主键 `FILLFACTOR=100`（:14-17）。
11. **未读到**：表分区/分表、预聚合/物化视图、连接池配置（在应用层，schema 内无证据）。判断：单库自托管场景下 immich 选择了索引与拆表而不是分区，数据量假设是单用户几十万张。

## 可迁移的建模模式

| 模式 | 一句话 | 本项目证据 |
| --- | --- | --- |
| 幂等与去重 | 同一性用内容哈希而非业务 ID 判定，去重范围用部分唯一索引圈定 | `asset.table.ts:37-48` 两条 checksum 部分唯一索引 + `asset.repository.ts:693-698` 上传查重 |
| 软删除 | 业务删除置 `deletedAt`，配部分索引把「未删除」变成可索引谓词 | `asset.table.ts:129-130` + `asset.table.ts:68-72` |
| 审计与历史版本 | 删除事件写入窄审计表，触发器按触发深度过滤级联；编辑以命令日志（action + jsonb 参数 + 序号）留存 | `asset-audit.table.ts:4-17`、`asset.table.ts:26-31`、`asset-edit.table.ts:33-48` |
| 计数器与反范式 | 把 JOIN 才能得到的过滤列冗余进子表，触发器带条件维护 | `asset-face.table.ts:104-112` 及 :23-29 的 WHEN 条件 |
| 层级树 | 邻接列 + 闭包表双层表达标签树，子树查询不递归 | `tag.table.ts:42-43` parentId + `tag-closure.table.ts:4-10` |
| 地理与搜索索引 | 文本 trigram、球面 GIST、向量 HNSW 各配各的索引类型 | `asset.table.ts:63-67`、`asset-exif.table.ts:16-20`、`smart-search.table.ts:5-11` |
| JSON 灵活字段 | 随类型变化的参数进 jsonb，排序与生命周期仍用强类型列 | `memory.table.ts:45-54`、`system-metadata.table.ts:5-11` |

## 来源

- [1] [oss] immich-app/immich @ a703878 快照（AGPL-3.0，快照经 GitHub tarball 获取），表定义：`server/src/schema/tables/`；迁移：`server/src/schema/migrations/`；查询代码：`server/src/repositories/asset.repository.ts`
- [2] [doc] GitHub 仓库页 immich-app/immich（star 数，2026-12 检索约 120.9k）

## 未核实

- `asset.status`、`asset.visibility`、`album_user.role`、`shared_link.type` 等枚举的完整取值清单（只确认了默认值与索引 WHERE 谓词中出现的 `timeline`、`owner` 字面量，未逐项读 `server/src/schema/enums.ts`）。
- HNSW 索引在运行时的查询参数（`hnsw.ef_search`）设置位置。
- 触发器函数实现（`server/src/schema/functions.ts` 未逐行读）；「只记顶层删除」的结论来自触发器声明的 `when` 条件而非函数体。
- 迁移文件总数（目录列表截断，未执行完整计数）。
- passkey、auth_challenge、workflow 族、geodata_places 数据来源与更新方式等未逐列阅读的部分，见 [object-map 未核实小节](../detail/photos-immich/object-map.md)。
