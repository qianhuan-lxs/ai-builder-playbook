# Immich 领域对象全景

> 基线：immich-app/immich @ a703878（GitHub tarball 只读快照）。`路径:行号` 相对快照根目录，只对该 commit 有效。

## 口径

- 数了什么：`server/src/schema/tables/*.table.ts` 里全部 71 个 `@Table` 声明（67 个文件；`asset-av.table.ts` 与 `video-stream.table.ts` 各含 3 张表）。数法：`grep -c '@Table(' server/src/schema/tables/*.table.ts | awk -F: '{s+=$2} END {print s}'` = 71。
- 没数什么：无——该库没有框架托管的会话/缓存表（session 表是业务登录态，算业务表），也没有数据库内部表；16 张 `*-audit` 是项目自建的审计表，计入。
- Schema 定义：`server/src/schema/tables/`（表）、`server/src/schema/enums.ts`（枚举）、`server/src/schema/functions.ts`（触发器函数）、`server/src/schema/migrations/`（迁移）。
- 全部表定义都是装饰器式声明，实际 DDL 由迁移生成；本文行号指向 `@Table` 声明行。

## 资产本体与派生文件（13 张）

解决「一张照片/视频从上传到展示的全生命周期」：主行 + 派生文件 + 摄取的元数据 + ML 产物 + 运行状态各自成表，全部围绕 asset 外键组织。读法与取舍见 [asset-and-files](asset-and-files.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/asset-and-files.md](schema/asset-and-files.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| asset | 照片/视频主行 | ownerId FK CASCADE；checksum 双部分唯一索引（ownerId+checksum / ownerId+libraryId+checksum）；deletedAt 软删除；stackId/livePhotoVideoId 自族外键 | 去重单位是内容哈希不是设备 ID；`deviceAssetId` 已被迁移删除 | 是 |
| asset_file | 缩略图/预览/转码产物 | UNIQUE(assetId,type,isEdited)（`asset-file.table.ts:17`） | 一类产物一行，扩种类加枚举不加列 | 是 |
| asset_exif | EXIF 元数据垂直拆分 | assetId 外键即主键（1:1）；GIST ll_to_earth 地理索引（`asset-exif.table.ts:16-20`） | 列表查询不读的列拆出去 | 是 |
| asset_edit | 剪辑命令日志 | UNIQUE(assetId,sequence)（`asset-edit.table.ts:33`）；action 枚举 + parameters jsonb | 存命令序列而非结果，可重放可撤销 | 是 |
| asset_audio | 音频流参数 | assetId 即主键（`asset-av.table.ts:4`） | 每条音轨一行，配合 index 列 | 常规 |
| asset_video | 视频流参数（含 Dolby Vision 三列） | assetId 即主键（`asset-av.table.ts:22`） | 编解码参数整行存放，播放器决策用 | 常规 |
| asset_keyframe | 视频关键帧索引 | assetId 即主键；pts/accDuration/ownDuration 是 bigint 数组（`asset-av.table.ts:79-97`） | 数组列存同构序列，避免一行一帧 | 值得学 |
| asset_metadata | 资产级键值元数据 | (assetId,key) 复合主键（`asset-metadata.table.ts:25-35`）；value jsonb | 开放键值，key 类型在代码枚举 | 常规 |
| asset_ocr | OCR 文本框 | 四角坐标 8 个 real 列归一化 0-1（`asset-ocr.table.ts:37-60`）；TRUNCATE 触发器置重算标记（:24-29） | 检索文本拆到 ocr_search，框坐标留这里 | 常规 |
| asset_job_status | 各 ML 任务的完成时间戳 | assetId 即主键（`asset-job-status.table.ts:4-19`） | 一列一任务，幂等重跑的依据 | 常规 |
| move_history | 文件搬移记录 | UNIQUE(entityId,pathType) + UNIQUE(newPath)（`move.table.ts:6-8`） | 两把唯一约束当并发搬移锁 | 是 |
| integrity_report | 文件完整性问题报告 | UNIQUE(type,path)（`integrity-report.table.ts:16`）；可空挂 asset 或 asset_file | 报告行独立于资产存在，资产删了报告还在查 | 常规 |
| library | 外部导入库 | importPaths/exclusionPatterns 是 text 数组（`library.table.ts:27-31`） | 目录扫描配置进数据库而不是配置文件 | 是 |

## 人物、人脸与检索（11 张）

解决「找到照片」的四条路：按人（人脸聚类）、按语义（CLIP 向量）、按图内文字（OCR）、按地点（离线地理词典）。向量与倒排各配专用索引。读法与取舍见 [people-and-search](people-and-search.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/people-and-search.md](schema/people-and-search.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| person | 人物条目（名字/头像/生日） | 主键 (ownerId,personGroupId)（`person.table.ts:40-54`）；faceAssetId 指代表脸 | 人物绑死分组键，是聚类管人的模型 | 是 |
| person_group | 人物分组（=一个被追踪的人脸簇） | clusterGroupId FK CASCADE（`person-group.table.ts:27-28`） | 「候选聚类」与「确认人物」分层 | 是 |
| cluster_group | 聚类分组容器 | 独立表无外键（`cluster-group.table.ts:12-28`） | 聚类重建可整组换血而不动 person 行 | 常规 |
| cluster_group_request | 聚类合并/处理请求 | UNIQUE(clusterGroupId,userId)（`cluster-group-request.table.ts:14`） | 异步任务请求表，幂等靠唯一约束 | 常规 |
| person_user | 人物分享（把某人露出权给他人） | 复合外键校验 (sharedById,personGroupId) 对准 person 主键；CHECK 禁止自分享（`person-user.table.ts:29-36`） | 外键直接引用复合主键，保证「分享的是自己拥有的人物」 | 值得学 |
| asset_face | 检出人脸框与归属 | (assetId,personGroupId) 复合主键；冗余 ownerId/assetVisibility/assetDeletedAt 由触发器维护（`asset-face.table.ts:104-112`） | 反范式只拷贝过滤谓词列 | 是 |
| face_search | 人脸向量 | faceId 即主键；HNSW 索引（`face-search.table.ts:5-10`） | 512 维向量独立成表配 HNSW | 是 |
| smart_search | CLIP 全图语义向量 | assetId 即主键；embedding 落库为 halfvec(512)（声明写 vector(512)，`smart-search.table.ts:15-17`、`server/src/schema/migrations/1744910873969-InitialMigration.ts:187-188`）storage external | 向量外置存储防热页膨胀 | 是 |
| ocr_search | OCR 全文检索文本 | assetId 即主键；GIN f_unaccent(text) trigram（`ocr-search.table.ts:5-9`） | 检索投影与框明细拆开 | 常规 |
| geodata_places | 地名离线词典 | 4 个 GIN trigram 索引 + 地球坐标 GIST（`geodata-places.table.ts:3-27`） | 外部数据集整表灌入，索引全套预建 | 值得学 |
| naturalearth_countries | 国家边界多边形 | coordinates 为 polygon 列（`natural-earth-countries.table.ts:17-18`）；主键 FILLFACTOR=100 | 判断点落在哪个国家的底层词典 | 常规 |

## 相册与共享（6 张）

解决「把照片组织给别人看」：相册成员、协作者、匿名链接、伴侣时间线是四种授权形态，各自成表。读法与取舍见 [albums-and-sharing](albums-and-sharing.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/albums-and-sharing.md](schema/albums-and-sharing.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| album | 相册本体 | 无 ownerId 列；封面资产 FK SET NULL（`album.table.ts:28-34`） | 所有权下沉到 album_user 的 role | 是 |
| album_asset | 相册-资产成员 | (albumId,assetId) 复合主键（`album-asset.table.ts:24-28`）；删除审计 | activity 的外键直接引用此复合键 | 是 |
| album_user | 相册协作者 | UNIQUE(albumId) WHERE role='owner'（`album-user.table.ts:21-26`） | 部分唯一索引保证恰好一个 owner | 是 |
| shared_link | 匿名分享链接 | key bytea 唯一索引；allowUpload/allowDownload/showExif 开关；可空 slug（`shared-link.table.ts:25-53`） | 能力开关落列而非权限表 | 是 |
| shared_link_asset | 链接-单资产成员 | (assetId,sharedLinkId) 双外键复合主键（`shared-link-asset.table.ts:5-12`） | 链接两种形态（整册/散张）共用一行链接 | 常规 |
| partner | 伴侣时间线授权 | (sharedById,sharedWithId) 复合主键（`partner.table.ts:24-33`）；inTimeline 控制 | 有向边表，互相授权是两行 | 是 |

## 组织与回忆（6 张）

解决「照片比时间轴更高一层的组织」：堆叠、回忆卡片、标签树。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/organization-and-memories.md](schema/organization-and-memories.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| stack | 连拍/连击堆叠 | primaryAssetId 外键且 UNIQUE（`stack.table.ts:38-39`） | 主图唯一外键锁定，成员反向挂 stackId | 是 |
| memory | 回忆卡片 | data jsonb；showAt/hideAt 展示窗口（`memory.table.ts:45-64`） | 类型参数进 jsonb，生命周期用强类型列 | 是 |
| memory_asset | 回忆配图 | (memoriesId,assetId) 复合主键（`memory-asset.table.ts:24-28`） | 常规 | 常规 |
| tag | 标签 | UNIQUE(userId,value)；parentId 自引用（`tag.table.ts:17,42-43`） | 树 + 闭包双层 | 是 |
| tag_asset | 资产-标签成员 | 双外键复合主键，双向索引（`tag-asset.table.ts:5-12`） | 常规 | 常规 |
| tag_closure | 标签闭包表 | (id_ancestor,id_descendant) 复合主键（`tag-closure.table.ts:4-10`） | 子树查询一次索引扫描 | 是 |

## 账号与凭据（7 张）

解决「谁能登录、用什么登录」：本地密码、OAuth、Passkey、API Key、PIN 各自的凭据与一次性质询。属于相对通用的子域，卡片只精读凭据三表。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/identity-and-credentials.md](schema/identity-and-credentials.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| user | 用户 | email/storageLabel 唯一；quota 两列 bigint；deletedAt（`user.table.ts:33-77`） | 配额直接放用户行 | 是 |
| user_metadata | 用户级键值 | (userId,key) 复合主键，value jsonb（`user-metadata.table.ts:26-39`） | 常规 | 常规 |
| session | 登录会话（树） | token bytea 索引；parentId 自引用；oauthSid（`session.table.ts:20-57`） | 会话树支撑设备级登出 | 是 |
| api_key | API Key | key bytea 哈希索引；permissions 数组（`api-key.table.ts:24-37`） | 权限全集在代码，DB 原样存 | 是 |
| passkey | WebAuthn 凭据 | credentialId 唯一；publicKey bytea；counter 防重放（`passkey.table.ts:24-31`） | 克隆检测计数器落库 | 常规 |
| auth_challenge | 一次性质询（注册/PIN 验证等） | challenge 唯一；expiresAt 非空（`auth-challenge.table.ts:21-34`） | 一次性凭据独立成表带过期列 | 常规 |
| notification | 站内通知 | level/type 枚举 + data jsonb + readAt（`notification.table.ts:37-53`） | 常规 | 常规 |

## 同步与审计（18 张）

解决「多端增量同步」与「删除留痕」：每行 updateId 是同步游标，16 张窄审计表接收删除事件，检查点表按会话存进度。读法与取舍见 [sync-and-audit](sync-and-audit.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/sync-and-audit.md](schema/sync-and-audit.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| session_sync_checkpoint | 每会话每类型同步游标 | (sessionId,type) 复合主键；ack 游标（`sync-checkpoint.table.ts:18-31`） | 游标按表族分片，缺哪补哪 | 是 |
| version_history | 服务端版本历史 | 只有 version + createdAt（`version-history.table.ts:3-13`） | 常规 | 常规 |
| asset_audit | 资产删除流水 | 窄四列表（`asset-audit.table.ts:5-17`） | 删除事件单独成表，同步端靠它感知删除 | 是 |
| album_audit | 相册删除流水 | 形制同 asset_audit（`album-audit.table.ts:5-17`） | 常规 | 常规 |
| album_asset_audit | 相册成员删除流水 | 形制同上（`album-asset-audit.table.ts:6-21`） | 常规 | 常规 |
| album_user_audit | 相册协作者删除流水 | 形制同上（`album-user-audit.table.ts:5-17`） | 常规 | 常规 |
| asset_edit_audit | 剪辑命令删除流水 | 形制同上（`asset-edit-audit.table.ts:5-17`） | 常规 | 常规 |
| asset_face_audit | 人脸删除流水 | 形制同上（`asset-face-audit.table.ts:5-17`） | 常规 | 常规 |
| asset_metadata_audit | 资产键值元数据删除流水 | 形制同上（`asset-metadata-audit.table.ts:5-17`） | 常规 | 常规 |
| asset_ocr_audit | OCR 文本删除流水 | 窄三列表（id/assetId/deletedAt，`asset-ocr-audit.table.ts:5-14`） | 常规 | 常规 |
| memory_audit | 回忆卡片删除流水 | 形制同上（`memory-audit.table.ts:5-17`） | 常规 | 常规 |
| memory_asset_audit | 回忆配图删除流水 | 形制同上（`memory-asset-audit.table.ts:6-18`） | 常规 | 常规 |
| partner_audit | 伴侣授权删除流水 | 形制同上（`partner-audit.table.ts:5-17`） | 常规 | 常规 |
| person_audit | 人物删除流水 | 形制同上（`person-audit.table.ts:5-17`） | 常规 | 常规 |
| person_group_audit | 人物分组删除流水 | 形制同上（`person-group-audit.table.ts:5-17`） | 常规 | 常规 |
| stack_audit | 堆叠删除流水 | 形制同上（`stack-audit.table.ts:5-17`） | 常规 | 常规 |
| user_audit | 用户删除流水 | 窄三列表（id/userId/deletedAt，`user-audit.table.ts:5-14`） | 常规 | 常规 |
| user_metadata_audit | 用户键值元数据删除流水 | 形制同上（`user-metadata-audit.table.ts:6-18`） | 常规 | 常规 |

## 互动、插件与工作流（10 张）

解决「相册里的社交与自动化」：评论/点赞、WASM 插件、事件驱动工作流、视频串流会话。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/activity-and-workflows.md](schema/activity-and-workflows.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| activity | 相册评论/点赞 | FK (albumId,assetId) 引用 album_asset 复合键；部分唯一索引限一人一赞；CHECK 点赞/评论互斥（`activity.table.ts:22-38`） | 外键引用成员表复合键，保证挂在册内资产 | 是 |
| plugin | WASM 插件 | name 唯一；wasmBytes/sha256hash bytea；templates jsonb（`plugin.table.ts:22-44`） | 二进制与哈希落库 | 常规 |
| plugin_method | 插件暴露的方法 | UNIQUE(pluginId,name)；allowedHosts 白名单数组（`plugin-method.table.ts:6-37`） | 出站白名单进 schema | 常规 |
| workflow | 事件驱动工作流 | trigger 枚举 + enabled + logging（`workflow.table.ts:15-46`） | 常规 | 常规 |
| workflow_step | 工作流步骤 | workflowId/pluginMethodId FK；order 序号；config jsonb（`workflow-step.table.ts:6-24`） | 常规 | 常规 |
| workflow_log | 工作流执行日志 | runId 把一次运行的多步日志串起来（`workflow-log.table.ts:14-35`） | 常规 | 常规 |
| video_stream_session | 视频串流会话 | assetId FK；expiresAt 索引（`video-stream.table.ts:16-25`） | 会话表可过期，靠 expiresAt 清理 | 常规 |
| video_stream_variant | 串流码率档位 | UNIQUE(sessionId,bitrate,resolution,codec)（`video-stream.table.ts:31`） | 常规 | 常规 |
| video_stream_segment | 串流分片元数据 | (variantId,index) 复合主键；durationUs（`video-stream.table.ts:53-63`） | 常规 | 常规 |
| system_metadata | 系统级配置 | key varchar 主键 + value jsonb（`system-metadata.table.ts:5-11`） | 升级只改代码不改表 | 是 |

## 来源

- [oss] immich-app/immich @ a703878（AGPL-3.0），快照经 GitHub tarball 获取；全部行号出自 `server/src/schema/tables/`

## 未核实

- 各 audit 表的触发器函数体（`server/src/schema/functions.ts`）未逐个阅读；「形制相同」的结论来自代表样本（asset_audit、album_audit）与其余文件的声明结构。
- `asset_audio.index`、`asset_video.profile/level` 等流媒体参数列的取值语义（来自 ffprobe 的原始编码，未读写入代码）。
- `workflow_log.triggerDataId` 指向的对象（`workflow-log.table.ts:31-32` 为无外键的 uuid，未读到对应表）。
