# 子域深读：open-ai-canvas 的媒体资源与存储（Resource / Asset / 上传预留 / 补传 / 删除引用边界）

> 基线：ddcat-ai/open-ai-canvas @ 037b5833（MIT；本地完整克隆）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

> 本篇涉及的 2 个子域，每张表的全部字段分别见 [schema/assets-and-storage.md](schema/assets-and-storage.md)、[schema/user-library.md](schema/user-library.md)。

## 1. 子域要解决的业务问题

生成式创作平台里，「文件」和「关于文件的记录」是两个生命周期：数据库行秒级可改，对象存储里的字节只能异步删。这个子域要回答六个问题：

- **上传怎么幂等**：客户端重试、对象存储「已接收但响应丢失」时，不能产生第二份物理对象，也不能重复计容量。
- **容量怎么不超卖**：并行上传、分片上传、生成落库同时发生时，配额检查必须是原子的，还要区分「已占用」和「上传中预留」，跨 UTC 日完成要能换日额度桶。
- **删除怎么不误删**：一张图被画布、素材、任务、Agent 待审批动作、历史快照、反馈附件同时引用，任何一处的引用都应阻止物理删除；而「彻底删除」又必须真的能删掉，并把引用来源告诉用户。
- **对象存储故障怎么办**：生成作品写 S3 失败时任务不能白跑——先落本地、任务照常结算，事后再补传回原定位置，且不能产生孤儿对象。
- **素材记录与物理对象怎么对齐**：素材只是媒体的「素材库入口」，多个素材可以复用同一资源，多个资源行可以指向同一物理对象；删除决策必须落在「物理对象」粒度上，物理删除失败不得删素材记录。
- **容量怎么卖**：存储空间作为商品出售时，扩容要可叠加、可到期、可撤销，还要有超额宽限期。

这个项目的答案是五张核心表分工：`resources` 持有物理元数据与位置，`assets`/`asset_versions`/`asset_representations` 持有素材语义，`upload_reservations` 做容量预留，`resource_deletion_jobs` 是删除 Outbox，`resource_offload_jobs` 是补传队列。

本子域每张表的一句话分工（细节见第 3 节）：

| 表 | 分工 | 关键约束 |
| --- | --- | --- |
| `resources` | 物理对象元数据与位置 | `(user_id, upload_key)` 唯一；位置四元组 |
| `assets` / `asset_versions` / `asset_representations` | 素材语义与不可变版本 | 版本 `(asset_id, version)` 唯一；表现按 role 唯一 |
| `storage_locations` | 不可变存储位置 + 可轮换凭据 | 位置身份唯一；启用前必须测试一致 |
| `upload_reservations` / `user_daily_upload_usages` | 上传容量预留与日额度 | 90 分钟过期；advisory lock 串行 |
| `resource_deletion_jobs` | 删除 Outbox（记录删、对象待删） | 位置固化在 job；404 幂等成功 |
| `resource_offload_jobs` | 本地兜底后的补传队列 | 目标对象键冻结；不设重试上限 |
| `user_storage_grants` / `user_storage_states` | 扩容叠加与超额宽限 | `reference_key` 幂等；到期读时过滤 |
| `team_asset_publications` | 跨空间复制幂等 + 源保护 | RESTRICT 外键串行删除与复制 |
| `official_assets` / `official_asset_recommendations` | 平台共享素材与投稿审核 | 独立扩展迁移链；共享引用不复制 |

## 2. 实体与关系

```mermaid
erDiagram
    Asset ||--o{ AssetVersion : "不可变版本"
    AssetVersion ||--o{ AssetRepresentation : "角色化媒体表现"
    AssetRepresentation }o--|| Resource : "resource_id"
    Asset }o--o{ Project : "project_asset_links"
    Resource ||--o| ResourceDeletionJob : "删除 Outbox"
    Resource ||--o| ResourceOffloadJob : "本地兜底补传"
    Resource ||--o{ UploadReservation : "容量预留(按用户)"
    UserStorageGrant }o--|| User : "有效容量叠加"
    TeamAssetPublication }o--|| Resource : "RESTRICT 保护源"
    OfficialAsset }o--|| Resource : "共享引用不复制"
```

媒体所有权合同：画布里的图片/视频/音频先提交素材、再提交带 `assetId` 的画布节点，后端校验「资源属于当前用户、状态 ready、素材存在且引用同一资源」；素材更新、全量替换和删除也会反向检查已有画布，不能把仍在使用的资源从素材库移除（文档 `docs/content/docs/backend/backend-database.mdx:839`）。素材删除前查引用、有引用保留并返回来源、物理删除失败不删素材记录，是仓库级的写路径纪律。

## 3. 每张表的非显然列、约束与索引

### resources（`backend/internal/model/models_project.go:31-65`）

- 位置四元组 `provider` / `endpoint` / `bucket` / `object_key` 决定一个物理对象；`storage_setting_id` 把 S3 资源钉死在创建时的存储位置上——用户 OSS 每次改配置生成新版本，历史资源继续按旧位置读取（`:39-40` 注释）。
- `upload_key` 是客户端 `X-Idempotency-Key` 的 SHA-256，`(user_id, upload_key)` 唯一（`:60-61`）。NULL 表示不参与约束——服务端生成的资源没有客户端幂等键（迁移 v4 引入，`backend/internal/database/migrations.go:73`；文档 `backend-database.mdx:835`：相同用户重复提交同一逻辑上传复用已有资源，失败重试继续用原对象路径）。
- 派生媒体共行不共对象：播放副本（HEVC 原片转 H.264）与缩略图共用一条 resources 行，播放副本有独立对象键，缩略图对象键从原图键派生（`.thumb-v1.jpg`），各自带状态列（`models_project.go:50-59`，文档 `backend-database.mdx:837`）。
- `status` 四态 `pending/ready/failed/deleted`（`backend/internal/model/models.go:94-97`）；已用容量只统计 ready 并按位置四元组去重（文档 `backend-database.mdx:841`）。
- 列表/时间线索引：`(user_id, created_at)`（`:33,63`）。

### storage_locations（`backend/internal/model/models_platform.go:131-145`）

- 存储位置不可变：Endpoint/Bucket/Region/PathStyle/PathPrefix/Provider 组成 `(scope, owner_id, provider, location_digest)` 唯一身份（`:135-138`）；「同位置只轮换凭据，位置变化创建新记录」——历史资源永远能解析到当初的位置行（`:131-132` 注释）。凭据密文在 `value_json`，启用 S3 前关键位置字段必须与最近一次 Put/Range Get/Delete 连接测试摘要一致（`:140-141`，文档 `backend-database.mdx:833`）。`(scope, owner_id, active)` 索引服务「当前生效位置」查询。
- 用户自有 OSS 配置另存 `user_oss_settings`（`models_platform.go:122-129`），按用户与创建时间索引。

### resource_deletion_jobs（`models_project.go:67-87`）

- Outbox 行在删除 resources 行的**同一事务**里创建，并把位置四元组固化进 job——job 不回查资源行，资源行没了也能删对象（`:67-69` 注释）。`status` 只有 `pending/processing` 两态；`(status, next_attempt_at)` 复合索引服务领取（`:79,82`）；S3 404 按幂等成功处理，删除失败保留任务重试（文档 `backend-database.mdx:830`）。

### resource_offload_jobs（`backend/internal/model/models_resource_offload.go:17-45`）

- 平台对象存储写失败（或熔断）时，生成作品落本地 `resources/` 目录，resources 行改 `provider=local` 照常 ready、任务照常结算；本表记录补传所需的全部信息。`target_*` 五列冻结**首次直传时的位置与对象键**，重试永远写同一个对象，不产生孤儿（`:17-20` 注释）。`resource_id` 唯一——同一资源再次兜底覆盖重排队（`:23`）。
- 领取与退避：`attempts`、`next_attempt_at`、`lease_owner`/`lease_expires_at` 支撑多实例租约；退避 1/5/15/30/60 分钟后每 2 小时，不设次数上限（文档 `backend-database.mdx:446`）；`(status, next_attempt_at)` 复合索引 `idx_resource_offload_jobs_due` 服务领取（`models_resource_offload.go:32,36`）。
- `failed` 只留给本地文件丢失这类不能自愈的情况（`models_resource_offload.go:13-14`）；`local_playback_key` / `local_delete_after` / `local_deleted_at` 记录切换后延迟 15 分钟清理的本地原文件与播放副本（`:39-42`）。

### upload_reservations + user_daily_upload_usages（`backend/internal/model/upload_reservation.go:5-13`、`models_platform.go:147-154`）

- 预留行 `id/user/size/day/expires_at`，有效期 90 分钟；`day` 记录准入时扣的 UTC 日额度桶。注释定位清楚：「预留活过进程重启；约束它的是过期时间，不是进程归属」（`upload_reservation.go:5-6`）。
- 日额度 `user_daily_upload_usages` 按用户 + 日期唯一（`models_platform.go:149-152`）。

### assets 及外围（`backend/internal/model/models_project.go`）

- `assets`（`:97-110`）：素材 ID 放宽到 80 字符（前端可生成 `drama-<resourceId>` 这类带来源前缀的 ID，`AssetIDMaxLength` 在 `:29`）；`created_by` 记录贡献者（团队空间共用素材模型）；`payload_json` 整文档存储；`(user_id, updated_at)` 复合索引服务素材库列表。PostgreSQL 上 ID 列扩容必须在 AutoMigrate 前显式 ALTER——Migrator 跳过主键列变更，迁移同时把 `project_asset_links.asset_id`、`asset_versions.asset_id`、候选表的 `resolved_asset_id` 一起扩（`backend/internal/database/schema.go:564-597`）。
- `asset_folders`（`:113-121`）：用户自定义分类与业务分类解耦，`(user_id, name_key)` 唯一。
- `asset_versions`（`:162-172`）：`(asset_id, version)` 唯一的不可变版本；`definition_json` 对 `kind=entity` 的资产存结构化设定。历史版本不可被静默覆盖。
- `asset_representations`（`:174-183`）：表现行把媒体挂到版本上，`(asset_version_id, role)` 与 `(task_id, role)` 两个唯一键——「同一任务对同一版本产出的同一角色媒体」只有一行。
- `project_asset_links` / `project_asset_folders`（`:123-144`）：项目级引用与目录，`(project_id, asset_id)` 唯一防重复挂载；目录树 `(project_id, parent_id, name_key)` 唯一防同名兄弟。
- `project_asset_candidates`（`:146-160`）：AI 提取的待确认资产候选，`name_key` 剥掉展示差异做身份键（`backend/internal/model/project_asset_identity.go:8-17`）；待确认状态下的 `(project_id, category, name_key)` 部分唯一索引防止同一候选重复弹出（迁移 v3 建，`migrations.go:1206`；同迁移把 wardrobe/weapon/accessory 合并为 prop、style 并入 material，`:1174-1184`）。
- 业务分类的收敛函数兜住历史脏数据：非法分类按 kind 推断，ark 分类只由服务端写入（`backend/internal/model/asset_category.go:7-30`）。

### team_asset_publications（`backend/internal/model/team_assets.go:11-30`）

- 跨空间复制素材的幂等结果行，`(team_id, idempotency_key)` 唯一；**`source_resource_id` 是真实外键 `OnDelete:RESTRICT`**——注释写明这是为了在 SQLite/PostgreSQL 上把「源资源删除」与「复制进行中」串行化（`:20-21`），复制期间源资源不可删除。

### 存储套餐（`backend/internal/model/models_storage.go`）

- `user_storage_grants`（`:12-34`）：每笔扩容一行、多笔叠加、各自到期；`expires_at` 为空即永久；`(user_id, expires_at)` 联合索引支撑「有效扩容」过滤。`reference_key` 唯一（`:30`），支付发放写成 `payment:<providerId>:<merchantOrderNo>`，与积分流水同一幂等口径，防止回调与查单并发重复发放。撤销列组（`revoked_at`/`revoked_by`/`revoke_reason`）让管理员撤回扩容不改历史。到期不跑后台任务，查询时过滤（`:25` 注释）。
- `user_storage_states`（`:36-42`）：只有 `over_limit_since` 一列，记录首次观察到超额的时间（7 天只读宽限期的起点），回落即清空；观察点是用量接口和只读守卫，管理端查看不写入（文档 `backend-database.mdx:432`）。

### 官方素材（`backend/internal/model/models_official_asset.go`）

- 官方素材独立建表、走独立的 `yingce_schema_migrations` 扩展链（主线 1–120 之外第二条带校验和的账本，`backend/internal/database/migrations.go:840-847`），**不复用用户 assets 表、不加 scope 列、不做 promote**（`:9-13` 的设计注释）。`deleted_at` 故意用普通 `*time.Time` 而非 `gorm.DeletedAt`——管理端要看到草稿和已下架素材，不能让框架悄悄过滤（`:15-18`）。状态三态 `draft/published/unpublished`（`:23-30`），下架只挡新导入，已导入资产不受影响。
- `official_asset_recommendations` 保存用户投稿与角色快照：`snapshot_json` 冻结投稿时的素材内容，`consent_version`/`consent_at` 记录授权同意（`:60-76`）。官方媒体由画布引用共享资源，不复制进个人库；下架后的已有引用按服务端保存的记录判断权限（文档 `backend-database.mdx:127`）；推荐和官方快照参与资源保留检查（`backend/internal/app/resource_delete.go:116-125`）。

### 方舟可信素材绑定（`backend/internal/model/models_platform.go:29-42`）

- `ark_private_asset_bindings` 把「不可变本地资源」与「方舟私有库素材」绑定，唯一键 `(resource_id, project_name)`——同一资源在同一方舟 Project 只有一条上传审核绑定，`user_id` 不参与唯一键（首次上传者通过 `ON CONFLICT DO NOTHING` 选出，其余复用；迁移 v95 补建并对重复数据显式报错回滚，文档 `backend-database.mdx:188-194`）。

### 配图草稿模式（`models_platform.go:89-95`）

- `announcement_image_drafts` 把「已上传但未消费」的公告配图标记为临时：发布事务消费草稿，取消编辑显式回收，超 24 小时异常遗留由后台清理（文档 `backend-database.mdx:809-810`）。这是「上传先于业务提交」场景的通用占位模式。

### 生成作品的素材入口与「直接列」引用

- 短剧流水线投送到画布的媒体不复制文件：在 `assets` 登记 ID 为 `drama-<resourceId>` 的素材入口，`payload_json.metadata.source` 标记来源（文档 `backend-database.mdx:472`）——素材是媒体的入口行，不是媒体的第二份拷贝。
- 一部分资源引用不经过 JSON，而是业务表的直持列：`drama_casts.image_resource_id`、`drama_segments.video_resource_id` / `tail_frame_resource_id`、`drama_episodes.final_resource_id`、`drama_takes.resource_id`。它们在引用快照里单独查询、单独记为「短剧」来源（文档 `backend-database.mdx:549`，仓储实现 `backend/internal/repository/resource_reference.go:158-162`）。
- 反馈附件只记录在 `user_feedbacks.attachments` JSON 中，引用快照按提交者读取、记为「用户反馈」引用；孤儿清理在删除事务内也会复查该字段（文档 `backend-database.mdx:551`）。

## 4. 状态机与不变量

- **上传准入 → 提交是一个两段事务**：创建分片会话时在事务内（PostgreSQL 用户级 advisory lock / SQLite 写锁）清理到期预留、检查并行会话数、检查现有容量与未到期预留之和，更新日额度后插入预留（`backend/internal/repository/upload_reservations.go:26-72`）；资源变 ready 时在**同一把锁**里消费预留、跨日则重预留新日额度并释放原日额度（失败整体回滚）、二次核对容量、保存资源行（`upload_reservations.go:93-141`）。回滚让资源回到非 ready，容量不被占用。
- **错误面按「谁该做什么」分类**：容量不足（`ErrUploadStorageLimit`）、并行会话过多（`ErrUploadSessionLimit`）、预留过期（`ErrUploadReservationExpired`）是三个独立错误，客户端据此分别提示「清理空间 / 稍后再试 / 重新导入」（`upload_reservations.go:11-13`）。资源保存路径复用完全相同的锁与错误（`:95-141` 注释「与准入使用同一把数据库锁」）。
- **预留清理不做跨实例批量清扫**：再次创建该账号会话时才顺带清理已到期预留，进程重启不删其他实例的预留（文档 `backend-database.mdx:531`）——过期由「下次触及」惰性回收，预留行天然有上界。
- **删除的引用边界是「读全量快照再决策」**：`ResourceReferenceSnapshotExcludingAssets` 一次收集候选资源在创作对话、短剧表、调用日志、Agent 租约、工具、素材、画布、任务里的全部引用（`backend/internal/repository/resource_reference.go:140-244`）。
- **引用合同有两条已付过学费的规则**：引用快照必须同时读素材表现的 `resource_id` 列和 `metadata_json`——先按列过滤会漏掉只在 JSON 里引用的共享资源（文档 `backend-database.mdx:547`）；反馈附件此前未纳入快照，提交 24 小时后被当孤儿删除，之后才补进删除事务的复查（`:551`）。
- **快照收集还包含「正在等待审批」的引用**：Agent 资源租约未过期的输入按「Agent 待执行引用」记入快照（`resource_reference.go:168-174`）——审批中的生成请求不能因为用户顺手删了素材而失去输入。
- **官方/推荐引用是硬阻断**：候选资源被官方素材库或待审核推荐引用时，删除直接拒绝（`resource_delete.go:116-125,238-240`）——平台内容不参与「用户确认即可删」的 purge 语义。
- **物理删除的入口也有引用检查**：`deleteStoredResourceObject` 在真正删除前先查画布历史占用（`resource_delete.go:347-360`）——Outbox 之外的直接删除路径不走捷径。
- **本地删除有路径逃逸防护**：解析绝对路径、`EvalSymlinks` 解析真实路径、确认目标不逃出 `resources/` 根目录（`:399-436`）；对象键来自数据库，但删除仍按「不信任数据内容」的文件路径纪律执行。
- **PostgreSQL 素材 ID 扩容要在 AutoMigrate 之前**：Migrator 跳过主键列变更，`assets.id` 与三张引用表的 `asset_id` 必须先显式 ALTER 再跑基线（`backend/internal/database/schema.go:564-597`）——工具的盲区要写进迁移顺序。
- **修复工具有「只检查 / 显式写入」两档**：存量坏数据（如无效的 `data.bytes`）由 `migrate-schema repair-asset-bytes` 先检查后修复，修不好的记入 `unresolved` 并让命令非零退出（文档 `backend-database.mdx:630-665`）——数据修复命令默认只读、失败要显式暴露。
- **有引用时保留并返回来源**：普通删除（非 purge）遇到业务引用就中止，错误消息把引用来源列出来（最多 3 个来源 +「等 N 处」，`backend/internal/app/resource_delete.go:287-318`）。已终态任务的输出和日志只是生成历史，不算占用（`:164-175`）。
- **彻底删除（purge）也只删可删的**：purge 语义下不再被任何业务引用的资源进入物理删除，但仍被**其他素材**复用的资源、短剧表直接持有的媒体、调用日志快照引用的媒体保留（`:128-141`）；消息注释明确「无论哪种，被复用的资源与物理对象都保留，物理删除一律经 Outbox 异步执行」（`:46-52`）。
- **普通删除与批量 purge 的入口约束不同**：普通删除仅支持单个素材、团队空间要求先归档，批量删除一次最多 1000 个 ID 且去重（`:53-66,24-25`）——入口约束把「误删一批」的风险压在参数校验层。普通删除仅支持单个素材、团队空间要求先归档（`:53-66`）；批量上限 1000 个（`:24-25`）。
- **物理对象粒度去重**：删除前对每个候选资源查「还有多少条不在删除范围内的资源行指向同一物理对象」，有则跳过物理删除（`resource_delete.go:221-233`，计数在 `resource_reference.go:115-134`）——兼容历史上多行共对象的旧数据。
- **失败不删记录**：素材记录删除与 Outbox 写入同事务，事务失败物理文件完全不动；提交后由幂等 worker 清理，进程退出或对象存储暂时失败都可继续重试（`resource_delete.go:234-251`）。
- **物理删除失败不会回头删素材记录**：记录已不存在，唯一正确的动作是重试 Outbox；S3 404 视为幂等成功（文档 `backend-database.mdx:830`），删除语句天然可重放。
- **派生对象一起入队**：删除 job 按原图、缩略图、播放副本各生成一条，各自固化对象键（`resource_delete.go:256-276`）。
- **派生对象的对象键在删除时重算而非存列**：缩略图键按规则从原图键派生，播放副本键只在「云端存储且 ready」时入队（`:267-273`）——派生物的生灭跟随宿主行的状态，避免派生键过期。
- **删除 worker 是停机排空的等待对象**：提交删除后立即触发 `drainResourceDeletionJobs`，纳灰停机等待（`:249-252`）——Outbox 的排空语义要接进部署流程，否则滚动更新会丢删除时机。
- **补传的状态机**：`pending → processing → done`（切换 resources 行回目标位置、重置缩略图状态、延迟 15 分钟清理本地文件），`cancelled`（资源已删除时取消并删除可能已上传的目标对象），`failed`（本地文件丢失需人工）。切换是条件更新：`id + provider=local + object_key + ready` 全部匹配才改，资源 ID 与访问 URL 不变（文档 `backend-database.mdx:452`）。只对平台存储兜底——用户自有 OSS 失败时不兜底，保持「作品保存未完成」（`:450`）；兜底受本地总量与数据盘剩余空间两道下限保护（`:451`）。
- **孤儿清理是引用检查的补充**：后台每小时扫超 1 小时的 `pending/failed` 行和超 24 小时无任何业务引用的 `ready` 行，再次校验引用后才删记录并入队物理删除（文档 `backend-database.mdx:841`）。
- **回收站**：素材 `archived` 状态进回收站，按保留天数定期清理（0 表示永久）；自动清理与手动彻底删除复用同一 service 引用校验和 Outbox（文档 `backend-database.mdx:843`）。
- **派生媒体的生灭跟随宿主行**：缩略图首次访问时按需生成，与原图同位置、对象键派生（`assets.ThumbnailObjectKey`，`backend/internal/assets/access.go:96`）；本地原图补传到对象存储后缩略图状态重置，在新位置重新生成（文档 `backend-database.mdx:837`）。播放副本转码进行中时，补传顺延（文档 `backend-database.mdx:453`）——「宿主行搬迁，派生物重建」避免了两处状态机互相同步。
- **本地物理删除先做路径防护**：删除本地对象前解析绝对路径、检查符号链接、确认目标不逃出 `resources/` 根目录（`backend/internal/app/resource_delete.go:399-437`）；`deleteStoredResourceObject` 先查画布历史占用再按 provider 分发（`:347-397`）。物理删除同样要过引用检查，不是 Outbox 之外的旁路。

## 5. 典型查询与支撑它的索引

| 查询 | 路径 | 支撑索引/手法 |
| --- | --- | --- |
| 已用容量（ready 去重） | `UserStoredFileBytes`，被预留与提交共用（`upload_reservations.go:56,125`） | `user_id` 索引；位置四元组去重（`resource_reference.go:117-134` 同口径） |
| 有效扩容容量 | 按 `revoked_at IS NULL AND starts_at <= now AND (expires_at IS NULL OR expires_at > now)` | `idx_user_storage_grant_active`（`models_storage.go:16,25`） |
| 超额宽限期起点 | `user_storage_states.over_limit_since` 单行读写（`models_storage.go:38-42`） | 主键 `user_id`；回落即清空 |
| 到期预留清理 | `upload_reservations.go:38-48` | `expires_at` 索引（`upload_reservation.go:12`） |
| 待删/待补传任务领取 | `idx_resource_deletion_jobs_due` / `idx_resource_offload_jobs_due`（`models_project.go:79,82`、`models_resource_offload.go:32,36`） | `(status, next_attempt_at)` 复合 |
| 素材库列表 | 素材按 `(user_id, updated_at)`（`models_project.go:100,109`） | 项目内按 `(project_id, folder_id, position)`（`:125-128`） |
| 生成结果落库的容量提交 | 与普通上传同一把锁、计入分片预留（文档 `backend-database.mdx:529`） | ready 才计容量，上传中走预留 |
| 候选去重与队列 | `(project_id, category, name_key) WHERE status='pending_confirmation'` 部分唯一 + 两个复合索引（`models_project.go:148-154`） | 章节队列与分类队列各一条 |
| 资源删除引用快照 | `resource_reference.go:140-244` | 各引用表的 `resource_id`/`user_id` 索引；短剧直接列单独查询（`:158-162`） |
| 画布历史占用检查 | `canvas_history.go:214-221` | `canvas_snapshot_resources.resource_id` 索引 + 别名行子查询 |
| 官方/推荐保留检查 | `OfficialRecommendationResourceIDs`（`resource_delete.go:117`） | 官方素材引用集合一次性载入比对 |
| 每用户 Agent/MCP 引用 | Agent 租约按 `(user_id, resource_id, expires_at > now)` 查（`resource_reference.go:168-174`） | `resource_id` 索引（`cloud_agent_resource_lease.go:11`） |
| 存储位置复用 | `(scope, owner_id, provider, location_digest)` 唯一（`models_platform.go:135-138`） | 同位置轮换凭据不换行 |

## 6. 取舍与坑

- **两阶段容量（预留 + 提交）是对账正确性的最小结构**：没有预留，并行分片上传会在「各自检查都通过、加起来超限」上翻车；预留行的 `day` 列把日额度也从「检查时算」变成「扣减记账」。代价是每条上传多两次事务。跨日重预留的边界（`upload_reservations.go:109-118`）是照搬时最容易漏的。迁移 v45（`migrations.go:160-162`，提交 `9bc25546 fix(upload): 分片上传 - 先预留配额并原子提交容量 (#679)`）就是为修这类竞态而生。
- **幂等键让「响应丢失」不产生第二份对象**：相同用户重复提交同一逻辑上传复用已有资源，失败重试继续用原对象路径——对象存储可能已经收到请求但响应丢了，换对象路径就会产生孤儿（文档 `backend-database.mdx:835`）。
- **「平台文件」与「用户文件」的边界画在表外**：站点姿势库的图片放数据目录 `pose-library/`，不进 `resources` 表、不计任何账号的容量与日额度（文档 `backend-database.mdx:268`）；用户把姿势图插进画布时才复制成该用户的 `resources` 行、按普通上传计额度（`:275`）。同一个文件「平台引用」和「用户引用」是两种身份。
- **存储扩容的发放与到期同样幂等**：支付成功时在同一事务里按订单类型写积分流水或扩容记录，然后置 `credited`；有效期从发放时刻起算，到期不跑后台任务（文档 `backend-database.mdx:430`，发放幂等键见第 3 节 `reference_key`）。
- **Outbox 固化位置而不是回查**：`resource_deletion_jobs` 把位置四元组抄进 job，使「记录已删、对象待删」成为可重试的独立状态。反例是回查式删除——资源行没了就不知道对象在哪，只能全表扫对象存储。播放副本这类派生对象之所以能一起删，是因为 job 在资源行还在时就把对象键固化下来了。
- **补传（offload）是「降级不降义」的样板**：本地兜底后资源行仍是 ready、任务仍结算、URL 不变，用户无感；补传队列把「最终一致」收敛到原定对象键。适用前提是本地盘有空间兜底（总量 10 GiB 与数据盘剩余 5 GiB 两道下限，文档 `backend-database.mdx:451`）且只对平台存储兜底。迁移 v70 引入（`migrations.go:262-264`，提交 `0a58468b fix(media): 作品交付 - 对象存储故障时本地兜底、补传与计费保护`）。
- **补传成功后的状态收敛是条件更新**：按 `id + provider=local + object_key + ready` 全匹配才切换 resources 行的存储字段并重置缩略图状态（文档 `backend-database.mdx:452`）；资源已被删除则取消任务并删除可能已上传的目标对象——两个方向都以资源行的当前状态为准，不靠时序假设。
- **分片会话需要部署侧粘性路由**：分片文件与会话状态在本机，崩溃后的残片靠部署侧临时目录清理策略兜底，没有跨实例文件恢复或启动全局清扫（文档 `backend-database.mdx:531`）。预留表跨实例共享，分片文件不跨实例——容量账本和字节是两套世界。
- **引用检查是应用层合同，不是外键**：画布 payload、任务 JSON、反馈附件里的资源引用都在 JSON 里，数据库无法用 FK 表达。这让「加一种引用来源」不用迁移，但每次新增引用位置都必须同步改 `resource_reference.go` 的快照——文档记录过两次漏网（反馈附件、短剧直持资源此前未纳入快照导致 24 小时后被误清理，`backend-database.mdx:549-551`）。这是这套设计最大的坑：引用合同的完整性靠人维护，新引用点要当成删除路径的变更来做测试。
- **素材「彻底删除」允许旧引用失效**：purge 不因画布仍引用而拒绝，断链由画布下次保存时的完整性校验修复（`resource_delete.go:46-50` 注释）。这是产品判断：用户明确确认的删除优先于引用完整性。照搬前想清楚你的产品里「断链的画布」由谁兜底。
- **版本不可变 + 当前指针**：`asset_versions` 只追加，`assets.primary_version_id` 指当前采用版本；生成产物经 `asset_representations` 挂版本。历史图片永不丢失，但也意味着删除素材时要连带扫版本与表现两张表（`resource_delete.go:67-90`），且快照/任务引用检查的候选集会随历史增长。
- **官方素材选择「平行模型」而不是「加 scope 列」**：设计注释写明决策——不复用用户 `assets` 表、不加 scope、不做 promote，官方素材只存元数据 + Resource 引用（`models_official_asset.go:9-13`）；共享靠画布直接引用资源，个人库不复制文件（文档 `backend-database.mdx:127`）。代价是「官方下架后已引用素材」需要额外的权限记录与保留检查（`resource_delete.go:116-125`）；收益是个人素材表的语义不被平台内容污染。
- **存储位置不可变的代价是行数增长**：用户每次改 OSS 配置都产生新位置行，旧行凭 `tested_digest` 保持可用。好处是历史资源永远可读可删；如果用户频繁改配置，位置行会积累。
- **容量是「基础 + 叠加 + 过滤」而不是一个数字**：有效容量 = 全局基础容量（运行时策略）+ 未撤销未过期的扩容之和，上限 1 PiB；同一计算用于上传、分片上传、生成落库、媒体任务准入和用量接口（文档 `backend-database.mdx:407`）。积分功能关闭时只隐藏积分商品，存储商品仍可下单（`:417`）——权益与积分是两条独立的发放链。
- **同一物理对象在不同方舟 Project 各有一条认证绑定**：`(resource_id, project_name)` 唯一而 `user_id` 不参与，首次上传者经 `ON CONFLICT DO NOTHING` 选出，其余请求复用已有绑定（文档 `backend-database.mdx:190`）。跨用户共享同一不可变资源时，唯一键的粒度选「资源 × 外部容器」而不是「资源 × 用户」。
- **容量的「宽限」放表里而不是内存**：`over_limit_since` 让「超额即停传、7 天后只读」的判定跨实例、跨重启一致（`models_storage.go:36-42`）。扩容叠加用多行而不是改单行余额，撤销与到期天然可审计。
- **超额是观察点驱动而不是定时任务驱动**：`over_limit_since` 只在用量接口和只读守卫写入，管理端查看不写入（文档 `backend-database.mdx:432`）——状态由真实业务路径触发，避免后台扫描与业务判断两套口径。
- **幂等上传键是「摘要」而不是原文**：`(user_id, upload_key)` 唯一 + NULL 豁免让「服务端生成资源」与「客户端逻辑上传」共用一张表而互不干扰；摘要存储避免把客户端随机数原样落库。
- **生成结果落库是一条独立的恢复链**：媒体生成任务成功后，下载 → 暂存 → 上传 → 资源登记分阶段记录在 `tasks.media_recovery_json`（settings-key 加密）与 `media_stage` 列里，任务成功、结果记录与素材登记在同一事务提交，登记失败则不发布任务成功（文档 `backend-database.mdx:569-575`）。这条链的表结构（`tasks` 上的恢复列）在 [async-tasks](async-tasks.md) 展开；它与本子域的关系是：**资源行只有在物理对象真正落位后才变 ready**，容量与引用检查都建立在 ready 之上。

## 来源

- [oss] ddcat-ai/open-ai-canvas @ 037b5833，MIT（模型、仓储与服务代码见文中行号）。
- [doc] `docs/content/docs/backend/backend-database.mdx:824-843`（资源存储）、`:434-453`（生成作品本地兜底与补传）、`:525-531`（分片上传预留）、`:545-551`（素材资源引用边界）、`:405-432`（存储空间套餐）、`:123-127`（官方素材扩展）、`:188-194`（方舟绑定唯一索引）。
- [case] 提交 `9bc25546`（v45 预留）、`0a58468b`（v70 补传），迁移 v3/v4/v41/v69/v70 见 `backend/internal/database/migrations.go:72-77,151-153,258-264`。

## 未核实

- 孤儿资源清理 worker 的完整实现（引用复查的事务细节）未读，依据是文档与 `resource_delete.go` 的删除路径。
- `resource_offload_jobs` worker 的领取租约与退避代码未逐行读（依据为模型列与文档 `:446-453`）。
- 官方素材 `yingce_schema_migrations` 扩展链的搬迁与回退细节只读到文档（`backend-database.mdx:123-127`）与 `migrations.go:840-847`、`migrations.go:1446-1520`。
- 缩略图按需生成的触发路径与 `UserStoredFileBytes` 的 SQL 实现未逐行读。
- 方舟素材组三表（`ark_portrait_*`）的审核流未读，只核实了绑定表唯一键与迁移文档。

链回卡片：[ai-workbench-open-ai-canvas](../../cards/ai-workbench-open-ai-canvas.md)；全景见 [object-map](object-map.md)。生成任务如何把产出登记为资源与素材的恢复路径在 [async-tasks](async-tasks.md)；画布保存时的媒体引用校验在 [canvas](canvas.md)；存储商品与发放的支付事务在 [credits-and-billing](credits-and-billing.md)。
