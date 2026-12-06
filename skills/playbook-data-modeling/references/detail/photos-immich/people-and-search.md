# Immich 子域深读：人物、人脸与检索

> 基线：immich-app/immich @ a703878（GitHub tarball 只读快照）。`路径:行号` 相对快照根目录。

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/people-and-search.md](schema/people-and-search.md)。

## 1. 这个子域解决什么业务问题

「找到那张照片」有四条路，对应四套索引形态：

1. **按人找**：ML 在照片里检出人脸、聚类成人物，用户给人物起名后按人翻照片。
2. **按语义找**：「海边日落」「猫」这类自然语言，靠 CLIP 向量近似检索。
3. **按图内文字找**：截图、票据里的文字，靠 OCR + trigram 文本索引。
4. **按地点找**：EXIF 经纬度反查地名（离线词典，不出网），按城市/国家过滤与「附近」检索。

难点是：人脸数据行数远超资产行数（一图多脸）、向量列巨大、聚类会整组重算、以及「某人可见的照片」这类过滤条件原本要跨三张表。

## 2. 实体与关系

```mermaid
erDiagram
    cluster_group ||--o{ person_group : "聚类容器"
    person_group ||--o| person : "人物条目 1:0..1"
    user ||--o{ asset_face : "经冗余 ownerId 过滤"
    asset ||--o{ asset_face : "检出人脸"
    person_group ||--o{ asset_face : "归属人物"
    asset_face ||--o| face_search : "1:1 人脸向量"
    asset ||--o| smart_search : "1:1 CLIP 向量"
    asset ||--|| ocr_search : "1:1 OCR 全文"
    person_group ||--o{ person_user : "人物分享"
    user ||--o{ person_user : "被分享人"
```

关键建模决定：**person 的主键是 `(ownerId, personGroupId)`**（`server/src/schema/tables/person.table.ts:40-54`）——「人物」不独立编号，而是「谁的 + 哪个聚类」的复合事实。`person_group.clusterGroupId` 再指向上层的 `cluster_group`（`server/src/schema/tables/person-group.table.ts:27-28`），形成「聚类容器 → 人脸簇 → 人物条目」三层。

## 3. 逐表解读：非显然列、约束与索引

### person（`server/src/schema/tables/person.table.ts:19-84`）

- 主键 `(ownerId, personGroupId)`（:40-54）：人物按拥有者物理隔离。
- `faceAssetId` 外键指 asset_face，SET NULL（:74-75）：代表脸可随时换、可悬空。
- `name` 默认空串（:62-63）：未命名人物是合法状态；`isHidden`（:68-69）折叠未确认人物。
- `birthDate date` + CHECK `birthDate <= CURRENT_DATE`（:38,71-72）：数据库层挡掉未来生日。
- `isFavorite`（:77-78）与 `color`（:80-81）：展示偏好直接落列。
- `thumbnailPath` 默认空串（:65-66）：人物头像是文件系统路径，不进数据库。
- 索引：`GIN(f_unaccent(name) gin_trgm_ops)`（:20-24）人名模糊搜索。
- 删除触发器双发（:26-37）：`person_delete_audit` 记审计，`person_delete_shares` 清分享。

### asset_face（`server/src/schema/tables/asset-face.table.ts:22-113`）

- `(assetId, personGroupId)` 复合主键（:54-69）：一张脸的归属 = 一对键；`personGroupId` 可空（SET NULL），聚类重算时脸先变「未分配」而不是消失。
- bounding box 六个整数列 + `imageWidth/Height`（:71-87）：像素坐标，与 `asset_ocr` 的归一化坐标不同——判断：人脸框要回写到原图裁剪，像素坐标更直接；OCR 框只做展示覆盖层，归一化更稳。
- `sourceType`（:89-90）：机器学习检出 vs 手动标注，重算时手动标注要保留。
- `isVisible` + `deletedAt`（:92-102）：人脸级软删除与展示开关（用户可以说「这张脸不是我」）。
- **反范式三列**：`ownerId`/`assetVisibility`/`assetDeletedAt` 从 asset 拷贝，列上方源码注释写着 "copied from the asset by triggers, so face queries can filter on them without joining asset"（:104-112；这不是数据库列注释，全库只有 album 的封面列有）。行级 BEFORE UPDATE 触发器只在资产三列变化时才维护 `updatedAt`（:23-29）；BEFORE INSERT 触发器 `asset_face_set_asset_state`（:30）在写入时同步快照。
- 三条部分索引（:38-49）：
  - `(assetId, personGroupId)` 通用成员查询；
  - `(personGroupId, assetId) WHERE deletedAt IS NULL AND isVisible` 某人可见脸集合；
  - `(personGroupId, ownerId, assetId) WHERE ... AND assetVisibility='timeline' AND assetDeletedAt IS NULL` 「某人时间轴」主查询。
- 主要查询与支撑：「这个人出现在哪些照片里」由第三条部分索引一次索引扫描完成，不需要 JOIN asset——这是整个反范式的回报。

### face_search / smart_search（`server/src/schema/tables/face-search.table.ts:4-16`、`smart-search.table.ts:4-17`）

| 维度 | face_search | smart_search |
| --- | --- | --- |
| 挂点 | asset_face（faceId 即主键） | asset（assetId 即主键） |
| 向量维度 | halfvec(512)（声明写 vector(512)，落库为 halfvec，`server/src/schema/migrations/1744910873969-InitialMigration.ts:160,187`） | halfvec(512)（同左） |
| 索引 | `face_index` HNSW cosine，ef_construction=300, m=16（:5-10） | `clip_index` 同参数（:5-11） |
| 存储 | 默认 | `storage: 'external'` TOAST 外置（:16） |
| 粒度 | 每张脸一行 | 每张资产一行 |

- `synchronize: false`（smart:10-11；face 列声明 :16）：向量列不参与 schema 同步工具比对，由迁移单独管理。
- 迁移里索引 DDL 按向量扩展方言生成（`server/src/schema/migrations/1744910873969-InitialMigration.ts:486,519`）——pgvector 与 vectorscale 的建索引语法不同。
- 判断：向量和业务行分表之后，删除资产时 CASCADE 级联清向量，不留孤儿向量占空间。

### ocr_search（`server/src/schema/tables/ocr-search.table.ts:4-19`）

- `assetId` 即主键 + `text` 全文；`GIN(f_unaccent(text) gin_trgm_ops)`（:5-9）。
- 投影表：从 asset_ocr 的多个框拼出一段可检索文本。判断：搜索路径只有「包含某词」，把所有框拼一行比逐框索引省一半索引体积。

### person_user（`server/src/schema/tables/person-user.table.ts:21-62`）

- 主键 `(personGroupId, sharedById, sharedWithId)`（:38-49）。
- 复合外键 `(sharedById, personGroupId)` 直接对准 person 的复合主键（:29-35）：数据库层保证「只能分享自己拥有的人物」。
- `CHECK(sharedById != sharedWithId)`（:36）禁止自分享。
- `role` 枚举（:51-52）控制被分享方的权限档位（viewer/editor 类语义，取值未核）。
- 判断：用复合外键校验跨表归属，比应用层校验强——这是 Immich 全库少见的一处「把业务不变量压进外键」。

### cluster_group / cluster_group_request（`server/src/schema/tables/cluster-group.table.ts:12-28`、`cluster-group-request.table.ts:13-27`）

- cluster_group 无业务列（除可空 name，:18-19）：聚类是算法产物，行只是容器。
- cluster_group_request `UNIQUE(clusterGroupId, userId)`（:14）：同一用户对同一聚类的请求幂等。
- 判断：聚类重算 = 新建 cluster_group + person_group 迁移，旧容器整体废弃，不原地改写——把「重算」变成新增操作，回滚容易。

### geodata_places（`server/src/schema/tables/geodata-places.table.ts:3-61`）

- GeoNames 离线词典：`id integer`（外部数据集主键，非生成）、name、经纬度、国家码、两级行政区码/名（admin1Code/admin2Code 与对应 Name 列）、`alternateNames`、`modificationDate`。
- 五个索引（:3-27）：name/admin1Name/admin2Name/alternateNames 四个 GIN trigram（全部经 `f_unaccent`）+ `IDX_geodata_gist_earthcoord` 地球坐标 GIST（:24-27）。
- 判断：这是「检索词典」型表的标准配置——整表只读、索引全套预建、更新=整表重灌。

### naturalearth_countries（`server/src/schema/tables/natural-earth-countries.table.ts:3-19`）

- `coordinates polygon`（:17-18）存国家边界多边形，`admin/admin_a3/type` 名称与类型。
- 主键 identity 整数；迁移把主键设 `FILLFACTOR = 100`（`server/src/schema/migrations/1746636476623-DropExtraIndexes.ts:14-17`）——静态表不留页空间。
- 判断：配合 geodata_places 的坐标 GIST，先点查最近地名，再用多边形判断归属国家，全程不出网。

### 四条检索路径的形态对照

| 路径 | 输入 | 表 | 索引形态 | 召回后过滤 |
| --- | --- | --- | --- | --- |
| 按人 | 人名/人物选择 | asset_face（+person） | 部分复合 B-tree（:38-49） | 冗余 ownerId/visibility 列 |
| 按语义 | 自然语言 | smart_search | HNSW 余弦（:5-11） | asset.ownerId |
| 按图内文字 | 关键词 | ocr_search | GIN trigram（:5-9） | asset.ownerId |
| 按地点 | 地名/地图视野 | asset_exif + geodata_places | GIST ll_to_earth（`asset-exif.table.ts:16-20`） | owner 过滤 |

判断：四条路径共享同一个「召回 → 按拥有者/可见性过滤」的两段式，但第一段各自用最合适的索引类型——这是「搜索索引按数据形态分流」的教科书布局；所有路径的权限过滤都不依赖检索表本身，保证检索表可以独立重建。

## 4. 状态机与不变量

- **人脸归属不变量**：`asset_face.personGroupId` 只能指向与该脸拥有者一致的 person_group——由「person 主键含 ownerId」+ 触发器快照 ownerId 共同约束；触发器实现（`server/src/schema/functions.ts`）未逐行核，进「未核实」。
- **聚类重算**：cluster_group 整体替换，person_group 迁移期间 asset_face.personGroupId 短暂为 NULL（SET NULL），由 `isVisible` 与部分索引保证过渡期不污染「某人照片」查询。
- **可见性传播**：asset 的 ownerId/visibility/deletedAt 变化 → 行级触发器（`asset.table.ts:32-36` WHEN 条件）→ asset_face 的快照列同步（`asset-face.table.ts:23-29`）→ 部分索引谓词立即生效。不变量「快照列与主表一致」由触发器保证，应用代码不维护。
- **生日合法性**：`person_birthDate_chk`（`person.table.ts:38`）在数据库层拒绝未来生日。

## 5. 典型查询与支撑索引

| 查询 | 支撑索引 |
| --- | --- |
| 某人可见照片（时间轴） | `asset_face_personGroupId_ownerId_assetId_timeline_idx`（`asset-face.table.ts:45-49`）部分索引单表扫描 |
| 按人名模糊搜索 | `idx_person_name_trigram`（`person.table.ts:20-24`） |
| 「海边日落」语义检索 | `clip_index` HNSW（`smart-search.table.ts:5-11`）+ 召回后按 ownerId 过滤 |
| 找相似人脸（聚类/合并） | `face_index` HNSW（`face-search.table.ts:5-10`） |
| 截图里找文字 | `idx_ocr_search_text`（`ocr-search.table.ts:5-9`） |
| 「柏林」地名补全 | geodata_places 四个 trigram 索引（`geodata-places.table.ts:4-23`） |
| 附近照片 | `IDX_geodata_gist_earthcoord`（:24-27）或 asset_exif 的同型索引 |

## 6. 取舍与坑

- **值得抄**：反范式只拷贝过滤谓词列并由触发器维护；向量/全文/框明细三形态拆三表；聚类重算走「新容器替换」而不是原地更新；人物分享用复合外键对准复合主键。
- **不该照搬**：person 主键绑 `(ownerId, personGroupId)` 是「人物=聚类」的产品语义决定的；如果你的「人物」是独立注册实体（如联系人），这套复合主键会把分享和迁移变复杂。
- **坑**：部分索引的 WHERE 谓词必须与查询条件完全一致才会命中——`asset_face` 三条索引的谓词越来越长（:39-49），改任何一个布尔语义都要回查全部索引。
- **坑**：HNSW 索引构建慢且占内存，`ef_construction=300, m=16` 是检索质量与构建成本的折中；数据量小的时候直接顺序扫描反而更快，不必急着建。
- **坑**：OCR 文本与框坐标拆两表后，「改 OCR 结果」要同时维护两处——immich 的做法是重算时 TRUNCATE 框表再重建（见 asset 子域深读），不存在单框编辑。

## 来源

- [oss] immich-app/immich @ a703878（AGPL-3.0），快照经 GitHub tarball 获取；行号出自 `server/src/schema/tables/`、`server/src/schema/migrations/`

## 未核实

- 触发器函数 `asset_face_set_asset_state`、`person_delete_shares`、`asset_face_update_asset_state` 的实现（`server/src/schema/functions.ts` 未逐行读）。
- 人脸聚类与合并的服务层流程（本篇只覆盖 schema 与索引证据）。
- `person_user.role` 枚举取值（未读 `person_user_role_enum`）。
- smart_search 查询侧的 `hnsw.ef_search` 运行参数设置位置。
- geodata_places 数据集的灌入与更新流程（迁移侧未读）。
