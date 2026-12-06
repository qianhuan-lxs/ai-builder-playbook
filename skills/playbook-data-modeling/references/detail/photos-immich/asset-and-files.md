# Immich 子域深读：资产本体与派生文件

> 基线：immich-app/immich @ a703878（GitHub tarball 只读快照）。`路径:行号` 相对快照根目录。

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/asset-and-files.md](schema/asset-and-files.md)。

## 1. 这个子域解决什么业务问题

用户把手机/相机/外部目录里的照片和视频交给 Immich 之后，系统要同时回答四类问题：

1. **这是不是重复上传**——多设备重传、外部库反复导入，必须幂等。
2. **这个文件变成什么样了**——缩略图、预览、转码视频、剪辑产物是任务流水线的输出，会重算、会缺失、会失败。
3. **这它拍的是什么**——EXIF 相机参数、GPS、拍摄时间、OCR 文本，是搜索与时间轴的原材料。
4. **处理到哪一步了**——人脸识别、元数据抽取、查重、OCR 各是独立任务，重跑要幂等，进度要可查。

它给出的答案是：一张窄的 asset 主行 + 一组「assetId 外键即主键」的 1:1 伴生表（EXIF、任务状态、流参数）+ 一组「类型行」子表（派生文件、流轨道、OCR 框）+ 一张移动历史表。主行永远窄，重而杂的列全部下沉。

## 2. 实体与关系

```mermaid
erDiagram
    user ||--o{ asset : "拥有"
    library ||--o{ asset : "外部库"
    asset ||--o{ asset_file : "派生产物 1:N"
    asset ||--|| asset_exif : "EXIF 1:1"
    asset ||--o| asset_edit : "剪辑命令 1:N"
    asset ||--o{ asset_audio : "音轨 1:N"
    asset ||--o{ asset_video : "视频流参数"
    asset ||--|| asset_keyframe : "关键帧 1:1"
    asset ||--o{ asset_metadata : "键值元数据"
    asset ||--o{ asset_ocr : "OCR 文本框"
    asset ||--|| asset_job_status : "任务进度 1:1"
    asset ||--o{ integrity_report : "完整性问题"
    move_history {
        varchar entityId
    }
```

`move_history` 的 `entityId` 是无外键的 uuid（`server/src/schema/tables/move.table.ts:13-14`），可以指向 asset 或 user 的存储路径——搬移是存储层的关注点，不绑死资产。

## 3. 逐表解读：非显然列、约束与索引

### asset（`server/src/schema/tables/asset.table.ts:24-158`）

常规列：id/ownerId/type/originalPath/originalFileName/updatedAt/createdAt/deletedAt（合并带过）。

非显然列：

- `checksum bytea` + `checksumAlgorithm`（:99-103）：去重主键，SHA1；上传路径 `server/src/repositories/asset.repository.ts:693-698` 按 owner+checksum 查已有资产。
- `fileCreatedAt`/`fileModifiedAt`/`localDateTime` 三时间列（:87-91,132-133）：前两个是文件系统属性（外部库比对用），第三个是 EXIF 本地拍摄时间（时间轴聚合用）。判断：把「导入时的系统时间」和「照片内容时间」分开，是外部库双向同步能做对的前提。
- `livePhotoVideoId` 自引用外键（:105-106）：iPhone Live Photo 的静帧与视频两行互指。
- `stackId` 外键（:135-136）：连拍归堆后成员指向 stack。
- `duplicateId`（:138-139）：查重任务产出的重复组标记，无外键——组可能包含已删除资产。
- `status` 枚举 + `visibility` 枚举（:141-148）：前者是回收站生命周期（active→trashed→removed），后者是展示语义（timeline/…）。判断：不把「归档」塞进 status，是让「删除流程」和「展示过滤」两条正交业务各自演化。
- `duration integer`（:96-97）：视频时长，列表页排序用，不进 EXIF 表。
- `thumbhash bytea`（:117-118）：小尺寸模糊缩略图，客户端先糊后清的占位图。
- `updateId`（:144-145）：触发器维护的 UUIDv7，同步游标（详见[同步与审计深读](sync-and-audit.md)）。

索引（:37-72）：两条 checksum 部分唯一索引（去重范围按是否有 libraryId 分裂）；`localDateTime` 的日/月两个表达式索引；`(libraryId,originalPath,id,isOffline,isExternal,status,fileModifiedAt)` 外部库扫描复合索引；`(ownerId,updateId)` 同步索引；`(id,stackId)` 堆叠反查；GIN trigram 文件名索引；`(id) WHERE visibility='timeline' AND deletedAt IS NULL` 时间轴部分索引。

主要查询与支撑：

- 上传查重：按 `(ownerId, checksum)` 等值查询——部分唯一索引直接服务（`asset.repository.ts:670-698`）。
- 时间轴翻页：按 `localDateTime` 日/月聚合——两个表达式索引。
- 外部库增量比对：按 libraryId + originalPath 扫描——六列复合索引。

### asset_file（`server/src/schema/tables/asset-file.table.ts:16-49`）

- `UNIQUE(assetId, type, isEdited)`（:17）：一类产物（区分是否剪辑版）只允许一行，写入可 upsert。
- `type` 枚举（:32-33）：缩略图/预览/转码视频等由枚举区分；`path`（:35-36）存派生文件路径。
- `isProgressive`/`isTransparent`（:44-48）：编码特征，供响应层选择传输方式。
- 判断：派生文件不存尺寸/大小等冗余，因为产物类型固定，取文件即可；若未来产物带多变体（如多分辨率），这个唯一约束要重议。

### asset_exif（`server/src/schema/tables/asset-exif.table.ts:15-121`）

- `assetId` 外键即主键（:23），与 asset 严格 1:1，行随资产 CASCADE 消亡。
- `fileSizeInByte bigint`（:38-39）：唯一超 int 的业务数值。
- `livePhotoCID`（:86-87）与 `autoStackId`（:104-105）：厂商侧联动 ID 与连拍 ID，各带索引——自动归堆是按这两个键批量扫描。
- `lockedProperties text[]`（:119-120）：用户锁定不让 ML 覆盖的属性名单，数组列存小名单。
- `tags text[]`（:110-111）：EXIF 原始关键词，不是用户标签（用户标签在 tag 表）。
- 索引：`GIST(ll_to_earth(latitude, longitude))`（:16-20）地球坐标索引；`city` 单列索引（:68-69）服务「按城市筛选」。

### asset_edit（`server/src/schema/tables/asset-edit.table.ts:18-55`）

- `action` 枚举 + `parameters jsonb`（:41-45）：一条命令一个动作及其参数。
- `UNIQUE(assetId, sequence)`（:33）：命令有序且不重复，重放即可重建剪辑结果。
- 插入/删除触发器（:20-32）维护 asset 的 `isEdited` 状态与审计——判断：这是轻量事件溯源，只溯「编辑」这一个聚合。

### asset_audio / asset_video / asset_keyframe（`server/src/schema/tables/asset-av.table.ts:4-101`）

- 三表主键都是 assetId（音轨/视频流可多行的是 audio；video 与 keyframe 是 1:1 或按流 index）。
- `asset_keyframe` 用三个 bigint 数组列存全部关键帧时间戳（:84-91）——判断：同构定长序列用数组列，避免一行一帧的行爆炸；代价是更新要整行重写，对只写一次的摄取流水线成立。
- `asset_video` 有 Dolby Vision 三列（dvProfile/dvLevel/dvBlSignalCompatibilityId，:54-61）——播放兼容性判断所需的原始参数。

### asset_metadata / user_metadata（`server/src/schema/tables/asset-metadata.table.ts:17-45`）

- `(assetId, key)` 复合主键（:25-35），`value jsonb`（:37-38）：开放键值对，key 的类型约束在代码枚举里。
- 判断：EXIF 是「相机说的」，metadata 是「系统/用户写的」，两表分开让 ML 回填不会覆盖人工标注。

### asset_ocr（`server/src/schema/tables/asset-ocr.table.ts:16-78`）

- 四角坐标 8 个 real 列，归一化 0-1（:37-60）：不存像素坐标，图片怎么缩放框都有效。
- `boxScore`/`textScore`（:63-66）：两级置信度（框检出 vs 文字识别）。
- TRUNCATE 触发器（:24-29）：全量重算时置同步端 `isPendingReset`，通知客户端丢弃本地 OCR。
- 检索文本单独放 `ocr_search`（GIN trigram 索引，`server/src/schema/tables/ocr-search.table.ts:5-9`）——判断：框明细是「看」，全文本是「搜」，读写形态完全不同，拆两表。

### asset_job_status（`server/src/schema/tables/asset-job-status.table.ts:4-19`）

- 四个 `*At` 时间戳列：facesRecognizedAt/metadataExtractedAt/duplicatesDetectedAt/ocrAt。
- 判断：用「完成时间戳」而不是状态枚举列，NULL 即未处理，配合队列按时间过滤即可幂等重跑。

### move_history（`server/src/schema/tables/move.table.ts:4-23`）

- `UNIQUE(entityId, pathType)`（:6）：一个实体同一路径类型只允许一个进行中的搬移。
- `UNIQUE(newPath)`（:8）：目标路径全局锁，防两个搬移撞进同一目录。

### library（`server/src/schema/tables/library.table.ts:15-47`）

- `importPaths text[]` + `exclusionPatterns text[]`（:27-31）：扫描配置进数据库，多副本部署读同一份配置。
- `refreshedAt`（:42-43）：上次全量刷新时间，任务调度的依据。
- 判断：外部库资产通过 `asset.libraryId` 挂库（`asset.table.ts:123-124`），库删除 CASCADE 连带资产——外部文件本体在文件系统，数据库行只是索引。

### integrity_report（`server/src/schema/tables/integrity-report.table.ts:15-34`）

- `UNIQUE(type, path)`（:16）：同一路径同一问题只报一次。
- `assetId`/`fileAssetId` 都可空（:30-34）：发现问题时资产行可能已经消失——报告必须能独立存在，不能靠外键级联清零。

## 4. 状态机与不变量

- **asset 生命周期**：`status` active→trashed→removed 由应用服务流转；`deletedAt` 软删除列与之配合。不变量「removed 的资产不再出现在任何时间轴」由部分索引谓词 `visibility='timeline' AND deletedAt IS NULL`（`asset.table.ts:68-72`）在查询侧兜底。
- **剪辑状态**：`asset.isEdited`（:156-157）由 asset_edit 的插入/删除触发器维护（`asset-edit.table.ts:20-32`）——应用只写命令行，状态位由数据库收敛。
- **搬移互斥**：「同一实体同一路径类型只有一个进行中搬移」由 `UNIQUE(entityId,pathType)` 保证；「新路径不被抢占」由 `UNIQUE(newPath)` 保证。
- **任务幂等**：「每个任务对每个资产至多一次有效处理」由 asset_job_status 的 `*At` 列表达，重跑就是「时间戳早于阈值就重做」。

## 5. 典型查询与支撑索引

| 查询 | 支撑索引 |
| --- | --- |
| 上传前按 owner+checksum 查重 | `UNIQUE(ownerId,checksum) WHERE libraryId IS NULL`（`asset.table.ts:37-43`） |
| 时间轴按日/月分组翻页 | `asset_localDateTime_idx` / `asset_localDateTime_month_idx`（:49-56） |
| 外部库全量比对扫描 | `(libraryId,originalPath,id,isOffline,isExternal,status,fileModifiedAt)`（:57-60） |
| 客户端拉取增量 | `(ownerId,updateId)`（:62）+ 触发器维护的 updateId |
| 按城市/相机筛选 | asset_exif.city 索引（`asset-exif.table.ts:68`）+ make/model 顺带扫描 |
| 最近附近的照片 | `GIST(ll_to_earth(latitude,longitude))`（:16-20） |

## 6. 取舍与坑

- **值得抄**：1:1 伴生表让热表保持窄；「类型行」表达可枚举的产物集合；编辑存命令序列；移动历史用两把唯一约束当锁。
- **不该照搬**：asset 主表 30+ 列已经偏宽（`asset.table.ts:74-158`），livePhotoVideoId、stackId、duplicateId 这类低基数外键混在热列里；新项目可以把「关系性扩展」也拆出去。
- **坑**：触发器承担了状态维护（isEdited、反范式列），schema 迁移必须连触发器一起管——immich 用 `@immich/sql-tools` 声明式管理正是为此；直接写裸 SQL 的项目抄这套要先解决触发器的迁移工具链。
- **坑**：checksum 去重范围按 `libraryId IS NULL / IS NOT NULL` 分裂成两条部分唯一索引（:37-48），语义对但可读性差——照搬时务必连注释一起搬。

## 来源

- [oss] immich-app/immich @ a703878（AGPL-3.0），快照经 GitHub tarball 获取；行号出自 `server/src/schema/tables/`、`server/src/repositories/asset.repository.ts`、`server/src/schema/migrations/`

## 未核实

- `asset.type`、`asset.status`、`asset.visibility`、`asset_file.type`、`AssetEditAction`、`AssetMetadataKey` 等枚举的完整取值（未逐项读 `server/src/schema/enums.ts` 与 `src/dtos/editing.dto.js`）。
- 上传/导入服务层如何组合 checksum 查重与 ON CONFLICT（只读了 repository 层两个函数）。
- 缩略图/预览文件的实际命名与目录布局（`asset_file.path` 的取值形态未核）。
- TRUNCATE 触发器函数 `asset_ocr_set_is_pending_reset` 的实现。
