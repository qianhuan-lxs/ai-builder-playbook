# Immich 表结构：人物、人脸与检索

> 表由 @immich/sql-tools 的装饰器声明（`server/src/schema/tables/`）经 sql-tools 生成的迁移链落到 PostgreSQL；本文件以全部迁移回放得到的最终 DDL 逐列照录，由 `scripts/extract/photos-immich.mjs` 从源码提取，并与声明文件逐列核对，不做概括。 [1]

> 基线：immich-app/immich @ a703878（GitHub tarball 只读快照）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 11 张表。读法与取舍见 [people-and-search](../people-and-search.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **面向数据库**：Immich 只支持 PostgreSQL。类型照迁移链生成的 DDL 原文写法照录（`timestamp with time zone`、`character varying(50)`、`bytea`、`text[]`、`halfvec(512)`、枚举类型名等）；声明文件里写作 `vector` 的向量列，落库是 pgvector 的 `halfvec`。
- **列**：数据库列名与声明文件里的属性名完全一致（全库 camelCase、带引号），没有大小写或下划线转换。
- **约束与默认值**：依次写「主键」「自增」「非空」「唯一」「默认 `原值`」「外键 → `表.列`（ON DELETE … / ON UPDATE …）」「检查 `表达式`」；可空列不标注。全库主键与 `updateId` / `createId` 默认 `immich_uuid_v7()`（项目自定义的 UUIDv7 函数）；`createdAt` / `updatedAt` 默认 `now()`，带更新触发器的表由 `updated_at()` 在更新时改写 `updatedAt` 并刷新 `updateId`。
- **索引**：格子写索引名，标注（唯一）（复合）（带条件）（表达式）；复合、带条件、表达式与向量索引在表后「索引明细」展开列顺序与条件。两条向量索引（`clip_index`、`face_index`）的 DDL 由迁移在运行时按所装向量扩展生成（pgvector 为 `hnsw (embedding halfvec_cosine_ops) WITH (ef_construction=300, m=16)`，VectorChord 为 `vchordrq`），此处照录声明文件 `@Index` 的定义。
- **触发器维护的列**：`asset_face` 的 `ownerId` / `assetVisibility` / `assetDeletedAt`、`asset` 的删除审计等由触发器写入，触发器定义在 `server/src/schema/functions.ts` 与迁移里，不属于列结构，不逐列展开。

## person

来源：`server/src/schema/tables/person.table.ts:39-85`（表声明 `PersonTable`），12 列。声明文件里的属性顺序与物理列序不同（sql-tools 的 schemaFromDatabase 不保序），本表按物理列序照录。 建表于 `server/src/schema/migrations/1744910873969-InitialMigration.ts:142`。 迁移改动：`server/src/schema/migrations/1787148183729-ClusterGroups.ts:102`（加列 `personGroupId`）、`server/src/schema/migrations/1787148183729-ClusterGroups.ts:108`（列 `personGroupId` 设为非空）、`server/src/schema/migrations/1787148183729-ClusterGroups.ts:142`（删约束 `person_pkey`）、`server/src/schema/migrations/1787148183729-ClusterGroups.ts:143`（删列 `id`）、`server/src/schema/migrations/1787148183729-ClusterGroups.ts:144`（主键（`ownerId`、`personGroupId`））、`server/src/schema/migrations/1787148183729-ClusterGroups.ts:145`（删索引 `person_ownerId_idx`）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `createdAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `updatedAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `ownerId` | `uuid` | 主键；非空；外键 → `user.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | — | — |
| `name` | `character varying` | 非空；默认 `''` | — | — |
| `thumbnailPath` | `character varying` | 非空；默认 `''` | — | — |
| `isHidden` | `boolean` | 非空；默认 `false` | — | — |
| `birthDate` | `date` | 检查 `"birthDate" <= CURRENT_DATE` | — | — |
| `faceAssetId` | `uuid` | 外键 → `asset_face.id`（ON DELETE SET NULL，ON UPDATE NO ACTION） | `person_faceAssetId_idx` | — |
| `isFavorite` | `boolean` | 非空；默认 `false` | — | — |
| `color` | `character varying` | — | — | — |
| `updateId` | `uuid` | 非空；默认 `immich_uuid_v7()` | `person_updateId_idx` | — |
| `personGroupId` | `uuid` | 主键；非空；外键 → `person_group.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `person_personGroupId_idx` | — |

索引明细：

- `idx_person_name_trigram`：列：`f_unaccent("name") gin_trgm_ops`（表达式）；USING gin。

## person_group

来源：`server/src/schema/tables/person-group.table.ts:23-41`（表声明 `PersonGroupTable`），6 列。建表于 `server/src/schema/migrations/1787148183729-ClusterGroups.ts:68`。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `uuid_generate_v4()` | — | — |
| `clusterGroupId` | `uuid` | 非空；外键 → `cluster_group.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `person_group_clusterGroupId_idx` | — |
| `createdAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `createId` | `uuid` | 非空；默认 `immich_uuid_v7()` | `person_group_createId_idx` | — |
| `updatedAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `updateId` | `uuid` | 非空；默认 `immich_uuid_v7()` | `person_group_updateId_idx` | — |

## cluster_group

来源：`server/src/schema/tables/cluster-group.table.ts:14-29`（表声明 `ClusterGroupTable`），5 列。建表于 `server/src/schema/migrations/1787148183729-ClusterGroups.ts:32`。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `uuid_generate_v4()` | — | — |
| `name` | `character varying` | — | — | — |
| `createdAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `updatedAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `updateId` | `uuid` | 非空；默认 `immich_uuid_v7()` | `cluster_group_updateId_idx` | — |

## cluster_group_request

来源：`server/src/schema/tables/cluster-group-request.table.ts:15-27`（表声明 `ClusterGroupRequestTable`），4 列。建表于 `server/src/schema/migrations/1787148183729-ClusterGroups.ts:53`。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `uuid_generate_v4()` | — | — |
| `clusterGroupId` | `uuid` | 非空；外键 → `cluster_group.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `cluster_group_request_clusterGroupId_idx` | — |
| `userId` | `uuid` | 非空；外键 → `user.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `cluster_group_request_userId_idx` | — |
| `createdAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |

## person_user

来源：`server/src/schema/tables/person-user.table.ts:37-62`（表声明 `PersonUserTable`），7 列。建表于 `server/src/schema/migrations/1790616293884-PersonSharing.ts:36`。 表级检查约束：`person_user_sharedBy_sharedWith_chk`：`"sharedById" != "sharedWithId"`。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `personGroupId` | `uuid` | 主键；非空；外键 → `person.personGroupId`（ON DELETE CASCADE，ON UPDATE CASCADE） | `person_user_sharedById_personGroupId_idx`（复合） | — |
| `sharedById` | `uuid` | 主键；非空；外键 → `person.ownerId`（ON DELETE CASCADE，ON UPDATE CASCADE） | `person_user_sharedById_personGroupId_idx`（复合） | — |
| `sharedWithId` | `uuid` | 主键；非空；外键 → `user.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `person_user_sharedWithId_idx` | — |
| `role` | `person_user_role_enum` | 非空 | — | — |
| `createdAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `updatedAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `updateId` | `uuid` | 非空；默认 `immich_uuid_v7()` | `person_user_updateId_idx` | — |

索引明细：

- `person_user_sharedById_personGroupId_idx`：列：`sharedById`、`personGroupId`。

## asset_face

来源：`server/src/schema/tables/asset-face.table.ts:50-113`（表声明 `AssetFaceTable`），17 列。声明文件里的属性顺序与物理列序不同（sql-tools 的 schemaFromDatabase 不保序），本表按物理列序照录。 建表于 `server/src/schema/migrations/1744910873969-InitialMigration.ts:145`。 迁移改动：`server/src/schema/migrations/1746636476623-DropExtraIndexes.ts:18`（删索引 `IDX_02a43fd0b3c50fb6d7f0cb7282`）、`server/src/schema/migrations/1746636476623-DropExtraIndexes.ts:19`（删索引 `IDX_95ad7106dd7b484275443f580f`）、`server/src/schema/migrations/1752267649968-StandardizeNames.ts:40`（由表 `asset_faces` 改名）、`server/src/schema/migrations/1753104909784-AssetFaceUpdateIdAndAuditTable.ts:25`（加列 `updatedAt`）、`server/src/schema/migrations/1753104909784-AssetFaceUpdateIdAndAuditTable.ts:26`（加列 `updateId`）、`server/src/schema/migrations/1768336694315-CreateIsVisibleColumns.ts:5`（加列 `isVisible`）、`server/src/schema/migrations/1787148183729-ClusterGroups.ts:120`（删约束 `asset_face_personId_fkey`）、`server/src/schema/migrations/1787148183729-ClusterGroups.ts:121`（列 `personId` 改名为 `personGroupId`）、`server/src/schema/migrations/1787148183729-ClusterGroups.ts:137`（删索引 `asset_face_assetId_personId_idx`）、`server/src/schema/migrations/1787148183729-ClusterGroups.ts:138`（删索引 `asset_face_personId_assetId_idx`）、`server/src/schema/migrations/1787148183729-ClusterGroups.ts:139`（删索引 `asset_face_personId_assetId_notDeleted_isVisible_idx`）、`server/src/schema/migrations/1792213725597-AddAssetFaceAssetState.ts:4`（加列 `ownerId`）、`server/src/schema/migrations/1792213725597-AddAssetFaceAssetState.ts:5`（加列 `assetVisibility`）、`server/src/schema/migrations/1792213725597-AddAssetFaceAssetState.ts:6`（加列 `assetDeletedAt`）、`server/src/schema/migrations/1792213725597-AddAssetFaceAssetState.ts:47`（列 `ownerId` 设为非空）、`server/src/schema/migrations/1792213725597-AddAssetFaceAssetState.ts:47`（列 `assetVisibility` 设为非空）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `assetId` | `uuid` | 非空；外键 → `asset.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `asset_face_personGroupId_assetId_idx`（复合） `asset_face_personGroupId_assetId_notDeleted_isVisible_idx`（复合，带条件） `asset_face_assetId_personGroupId_idx`（复合） `asset_face_personGroupId_ownerId_assetId_timeline_idx`（复合，带条件） | — |
| `personGroupId` | `uuid` | 外键 → `person_group.id`（ON DELETE SET NULL，ON UPDATE CASCADE） | `asset_face_personGroupId_assetId_idx`（复合） `asset_face_personGroupId_assetId_notDeleted_isVisible_idx`（复合，带条件） `asset_face_assetId_personGroupId_idx`（复合） `asset_face_personGroupId_ownerId_assetId_timeline_idx`（复合，带条件） | — |
| `imageWidth` | `integer` | 非空；默认 `0` | — | — |
| `imageHeight` | `integer` | 非空；默认 `0` | — | — |
| `boundingBoxX1` | `integer` | 非空；默认 `0` | — | — |
| `boundingBoxY1` | `integer` | 非空；默认 `0` | — | — |
| `boundingBoxX2` | `integer` | 非空；默认 `0` | — | — |
| `boundingBoxY2` | `integer` | 非空；默认 `0` | — | — |
| `id` | `uuid` | 主键；非空；默认 `uuid_generate_v4()` | — | — |
| `sourceType` | `sourcetype` | 非空；默认 `'machine-learning'` | — | — |
| `deletedAt` | `timestamp with time zone` | — | — | — |
| `updatedAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `updateId` | `uuid` | 非空；默认 `immich_uuid_v7()` | `asset_face_updateId_idx` | — |
| `isVisible` | `boolean` | 非空；默认 `TRUE` | — | — |
| `ownerId` | `uuid` | 非空 | `asset_face_personGroupId_ownerId_assetId_timeline_idx`（复合，带条件） | — |
| `assetVisibility` | `asset_visibility_enum` | 非空 | — | — |
| `assetDeletedAt` | `timestamp with time zone` | — | — | — |

索引明细：

- `asset_face_personGroupId_assetId_idx`：列：`personGroupId`、`assetId`。
- `asset_face_personGroupId_assetId_notDeleted_isVisible_idx`：列：`personGroupId`、`assetId`；WHERE `("deletedAt" IS NULL AND "isVisible" IS TRUE)`。
- `asset_face_assetId_personGroupId_idx`：列：`assetId`、`personGroupId`。
- `asset_face_personGroupId_ownerId_assetId_timeline_idx`：列：`personGroupId`、`ownerId`、`assetId`；WHERE `("deletedAt" IS NULL AND "isVisible" IS TRUE AND "assetVisibility" = 'timeline' AND "assetDeletedAt" IS NULL)`。

## face_search

来源：`server/src/schema/tables/face-search.table.ts:11-17`（表声明 `FaceSearchTable`），2 列。建表于 `server/src/schema/migrations/1744910873969-InitialMigration.ts:160`。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `faceId` | `uuid` | 主键；非空；外键 → `asset_face.id`（ON DELETE CASCADE，ON UPDATE NO ACTION） | — | — |
| `embedding` | `halfvec(512)` | 非空 | — | — |

## smart_search

来源：`server/src/schema/tables/smart-search.table.ts:12-18`（表声明 `SmartSearchTable`），2 列。建表于 `server/src/schema/migrations/1744910873969-InitialMigration.ts:187`。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `assetId` | `uuid` | 主键；非空；外键 → `asset.id`（ON DELETE CASCADE，ON UPDATE NO ACTION） | — | — |
| `embedding` | `halfvec(512)` | 非空 | — | — |

## ocr_search

来源：`server/src/schema/tables/ocr-search.table.ts:10-20`（表声明 `OcrSearchTable`），2 列。建表于 `server/src/schema/migrations/1758705789125-CreateOCRSearchTable.ts:4`。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `assetId` | `uuid` | 主键；非空；外键 → `asset.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | — | — |
| `text` | `text` | 非空 | — | — |

索引明细：

- `idx_ocr_search_text`：列：`f_unaccent("text") gin_trgm_ops`（表达式）；USING gin。

## geodata_places

来源：`server/src/schema/tables/geodata-places.table.ts:28-61`（表声明 `GeodataPlacesTable`），11 列。建表于 `server/src/schema/migrations/1744910873969-InitialMigration.ts:161`。 迁移改动：`server/src/schema/migrations/1752161055253-RenameGeodataPKConstraint.ts:21`（主键（`id`））。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `integer` | 主键；非空 | — | — |
| `name` | `character varying(200)` | 非空 | — | — |
| `longitude` | `double precision` | 非空 | — | — |
| `latitude` | `double precision` | 非空 | — | — |
| `countryCode` | `character(2)` | 非空 | — | — |
| `admin1Code` | `character varying(20)` | — | — | — |
| `admin2Code` | `character varying(80)` | — | — | — |
| `modificationDate` | `date` | 非空 | — | — |
| `admin1Name` | `character varying` | — | — | — |
| `admin2Name` | `character varying` | — | — | — |
| `alternateNames` | `character varying` | — | — | — |

索引明细：

- `IDX_geodata_gist_earthcoord`：列：`ll_to_earth_public(latitude, longitude)`（表达式）。
- `idx_geodata_places_name`：列：`f_unaccent("name") gin_trgm_ops`（表达式）；USING gin。
- `idx_geodata_places_admin2_name`：列：`f_unaccent("admin2Name") gin_trgm_ops`（表达式）；USING gin。
- `idx_geodata_places_admin1_name`：列：`f_unaccent("admin1Name") gin_trgm_ops`（表达式）；USING gin。
- `idx_geodata_places_alternate_names`：列：`f_unaccent("alternateNames") gin_trgm_ops`（表达式）；USING gin。

## naturalearth_countries

来源：`server/src/schema/tables/natural-earth-countries.table.ts:4-19`（表声明 `NaturalEarthCountriesTable`），5 列。建表于 `server/src/schema/migrations/1744910873969-InitialMigration.ts:171`。 迁移改动：`server/src/schema/migrations/1746636476623-DropExtraIndexes.ts:14`（删主键约束（约束名由迁移运行时查询得到））、`server/src/schema/migrations/1746636476623-DropExtraIndexes.ts:17`（主键（`id`））。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `integer` | 主键；自增；非空 | — | — |
| `admin` | `character varying(50)` | 非空 | — | — |
| `admin_a3` | `character varying(3)` | 非空 | — | — |
| `type` | `character varying(50)` | 非空 | — | — |
| `coordinates` | `polygon` | 非空 | — | — |

## 来源

- [1] [oss] immich-app/immich（AGPL-3.0）commit `a703878` 的 `server/src/schema/`：结构以 migrations/（`1744910873969-InitialMigration` 起、按文件名时间戳排序执行）回放的最终 DDL 为准；各表「来源」行给出声明文件（tables/*.table.ts）的类定义范围；声明文件与回放结果逐列核对一致后才输出。枚举类型名取自 `server/src/schema/enums.ts`（registerEnum 的 name），UpdateIdColumn / CreateIdColumn / PrimaryGeneratedUuidV7Column 的语义取自 `server/src/decorators.ts:24-33`。
