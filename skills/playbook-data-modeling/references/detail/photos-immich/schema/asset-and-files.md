# Immich 表结构：资产本体与派生文件

> 表由 @immich/sql-tools 的装饰器声明（`server/src/schema/tables/`）经 sql-tools 生成的迁移链落到 PostgreSQL；本文件以全部迁移回放得到的最终 DDL 逐列照录，由 `scripts/extract/photos-immich.mjs` 从源码提取，并与声明文件逐列核对，不做概括。 [1]

> 基线：immich-app/immich @ a703878（GitHub tarball 只读快照）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 13 张表。读法与取舍见 [asset-and-files](../asset-and-files.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **面向数据库**：Immich 只支持 PostgreSQL。类型照迁移链生成的 DDL 原文写法照录（`timestamp with time zone`、`character varying(50)`、`bytea`、`text[]`、`halfvec(512)`、枚举类型名等）；声明文件里写作 `vector` 的向量列，落库是 pgvector 的 `halfvec`。
- **列**：数据库列名与声明文件里的属性名完全一致（全库 camelCase、带引号），没有大小写或下划线转换。
- **约束与默认值**：依次写「主键」「自增」「非空」「唯一」「默认 `原值`」「外键 → `表.列`（ON DELETE … / ON UPDATE …）」「检查 `表达式`」；可空列不标注。全库主键与 `updateId` / `createId` 默认 `immich_uuid_v7()`（项目自定义的 UUIDv7 函数）；`createdAt` / `updatedAt` 默认 `now()`，带更新触发器的表由 `updated_at()` 在更新时改写 `updatedAt` 并刷新 `updateId`。
- **索引**：格子写索引名，标注（唯一）（复合）（带条件）（表达式）；复合、带条件、表达式与向量索引在表后「索引明细」展开列顺序与条件。两条向量索引（`clip_index`、`face_index`）的 DDL 由迁移在运行时按所装向量扩展生成（pgvector 为 `hnsw (embedding halfvec_cosine_ops) WITH (ef_construction=300, m=16)`，VectorChord 为 `vchordrq`），此处照录声明文件 `@Index` 的定义。
- **触发器维护的列**：`asset_face` 的 `ownerId` / `assetVisibility` / `assetDeletedAt`、`asset` 的删除审计等由触发器写入，触发器定义在 `server/src/schema/functions.ts` 与迁移里，不属于列结构，不逐列展开。

## asset

来源：`server/src/schema/tables/asset.table.ts:74-158`（表声明 `AssetTable`），28 列。声明文件里的属性顺序与物理列序不同（sql-tools 的 schemaFromDatabase 不保序），本表按物理列序照录。 建表于 `server/src/schema/migrations/1744910873969-InitialMigration.ts:120`。 迁移改动：`server/src/schema/migrations/1745902563899-AddAssetVisibilityColumn.ts:5`（加列 `visibility`）、`server/src/schema/migrations/1745902563899-AddAssetVisibilityColumn.ts:17`（删列 `isVisible`）、`server/src/schema/migrations/1745902563899-AddAssetVisibilityColumn.ts:18`（删列 `isArchived`）、`server/src/schema/migrations/1752267649968-StandardizeNames.ts:40`（由表 `assets` 改名）、`server/src/schema/migrations/1764698859174-SidecarInAssetFile.ts:10`（删列 `sidecarPath`）、`server/src/schema/migrations/1768336661963-AddAssetWidthHeight.ts:4`（加列 `width`）、`server/src/schema/migrations/1768336661963-AddAssetWidthHeight.ts:5`（加列 `height`）、`server/src/schema/migrations/1768587436457-AddEditCountToAsset.ts:26`（加列 `editCount`）、`server/src/schema/migrations/1768757482271-SwitchToIsEdited.ts:29`（加列 `isEdited`）、`server/src/schema/migrations/1768757482271-SwitchToIsEdited.ts:41`（删列 `editCount`）、`server/src/schema/migrations/1773242919341-EncodedVideoAssetFiles.ts:11`（删列 `encodedVideoPath`）、`server/src/schema/migrations/1774548649115-AddChecksumAlgorithm.ts.ts:5`（加列 `checksumAlgorithm`）、`server/src/schema/migrations/1774548649115-AddChecksumAlgorithm.ts.ts:15`（列 `checksumAlgorithm` 设为非空）、`server/src/schema/migrations/1776263790468-DropDeviceIdAndDeviceAssetId.ts:4`（删列 `deviceAssetId`）、`server/src/schema/migrations/1776263790468-DropDeviceIdAndDeviceAssetId.ts:5`（删列 `deviceId`）、`server/src/schema/migrations/1777667825574-ChangeDurationToInteger.ts:4`（列 `duration` 类型改为 `integer`）、`server/src/schema/migrations/1795654396198-AssetOriginalPathByteOrder.ts:4`（删索引 `asset_originalPath_libraryId_idx`）、`server/src/schema/migrations/1795654396198-AssetOriginalPathByteOrder.ts:5`（列 `originalPath` 类型改为 `character varying`）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `uuid_generate_v4()` | `asset_id_stackId_idx`（复合） `asset_id_timeline_notDeleted_idx`（带条件） | — |
| `ownerId` | `uuid` | 非空；外键 → `user.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `asset_ownerId_libraryId_checksum_idx`（唯一，复合，带条件） `UQ_assets_owner_checksum`（唯一，复合，带条件） `asset_ownerId_idx` `asset_ownerId_updateId_idx`（复合） | — |
| `type` | `character varying` | 非空 | — | — |
| `originalPath` | `character varying` | 非空 | `asset_libraryId_originalPath_idx`（复合） | — |
| `fileCreatedAt` | `timestamp with time zone` | 非空 | `asset_fileCreatedAt_idx` | — |
| `fileModifiedAt` | `timestamp with time zone` | 非空 | — | — |
| `isFavorite` | `boolean` | 非空；默认 `false` | — | — |
| `duration` | `integer` | — | — | — |
| `checksum` | `bytea` | 非空 | `asset_ownerId_libraryId_checksum_idx`（唯一，复合，带条件） `UQ_assets_owner_checksum`（唯一，复合，带条件） `asset_checksum_idx` | — |
| `livePhotoVideoId` | `uuid` | 外键 → `asset.id`（ON DELETE SET NULL，ON UPDATE CASCADE） | `asset_livePhotoVideoId_idx` | — |
| `updatedAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `createdAt` | `timestamp with time zone` | 非空；默认 `now()` | `asset_createdAt_idx` | — |
| `originalFileName` | `character varying` | 非空 | `asset_originalFileName_idx` | — |
| `thumbhash` | `bytea` | — | — | — |
| `isOffline` | `boolean` | 非空；默认 `false` | — | — |
| `libraryId` | `uuid` | 外键 → `library.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `asset_ownerId_libraryId_checksum_idx`（唯一，复合，带条件） `asset_libraryId_idx` `asset_libraryId_originalPath_idx`（复合） | — |
| `isExternal` | `boolean` | 非空；默认 `false` | — | — |
| `deletedAt` | `timestamp with time zone` | — | — | — |
| `localDateTime` | `timestamp with time zone` | 非空 | — | — |
| `stackId` | `uuid` | 外键 → `stack.id`（ON DELETE SET NULL，ON UPDATE CASCADE） | `asset_id_stackId_idx`（复合） `asset_stackId_idx` | — |
| `duplicateId` | `uuid` | — | `asset_duplicateId_idx` | — |
| `status` | `assets_status_enum` | 非空；默认 `'active'` | — | — |
| `updateId` | `uuid` | 非空；默认 `immich_uuid_v7()` | `asset_updateId_idx` `asset_ownerId_updateId_idx`（复合） | — |
| `visibility` | `asset_visibility_enum` | 非空；默认 `'timeline'` | — | — |
| `width` | `integer` | — | — | — |
| `height` | `integer` | — | — | — |
| `isEdited` | `boolean` | 非空；默认 `false` | — | — |
| `checksumAlgorithm` | `asset_checksum_algorithm_enum` | 非空 | — | — |

索引明细：

- `asset_originalFilename_trigram_idx`：列：`f_unaccent("originalFileName") gin_trgm_ops`（表达式）；USING gin。
- `asset_id_stackId_idx`：列：`id`、`stackId`。
- `asset_localDateTime_month_idx`：列：`(date_trunc('MONTH'::text, ("localDateTime" AT TIME ZONE 'UTC'::text)) AT TIME ZONE 'UTC'::text)`（表达式）。
- `asset_localDateTime_idx`：列：`(("localDateTime" at time zone 'UTC')::date)`（表达式）。
- `asset_ownerId_libraryId_checksum_idx`：唯一；列：`ownerId`、`libraryId`、`checksum`；WHERE `("libraryId" IS NOT NULL)`。
- `UQ_assets_owner_checksum`：唯一；列：`ownerId`、`checksum`；WHERE `("libraryId" IS NULL)`。
- `asset_id_timeline_notDeleted_idx`：列：`id`；WHERE `visibility = 'timeline' AND "deletedAt" IS NULL`。
- `asset_ownerId_updateId_idx`：列：`ownerId`、`updateId`。
- `asset_libraryId_originalPath_idx`：列：`libraryId`、`originalPath`。

## asset_file

来源：`server/src/schema/tables/asset-file.table.ts:19-49`（表声明 `AssetFileTable`），10 列。建表于 `server/src/schema/migrations/1744910873969-InitialMigration.ts:148`。 迁移改动：`server/src/schema/migrations/1752267649968-StandardizeNames.ts:40`（由表 `asset_files` 改名）、`server/src/schema/migrations/1768828334807-AddIsEditedToAssetFile.ts:4`（删约束 `asset_file_assetId_type_uq`）、`server/src/schema/migrations/1768828334807-AddIsEditedToAssetFile.ts:5`（加列 `isEdited`）、`server/src/schema/migrations/1768828334807-AddIsEditedToAssetFile.ts:6`（唯一约束（`assetId`、`type`、`isEdited`））、`server/src/schema/migrations/1769441657564-AddIsProgressiveColumn.ts:4`（加列 `isProgressive`）、`server/src/schema/migrations/1771639515206-AddIsTransparentColumn.ts:4`（加列 `isTransparent`）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `uuid_generate_v4()` | — | — |
| `assetId` | `uuid` | 非空；外键 → `asset.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `asset_file_assetId_idx` | — |
| `createdAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `updatedAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `type` | `character varying` | 非空 | — | — |
| `path` | `character varying` | 非空 | — | — |
| `updateId` | `uuid` | 非空；默认 `immich_uuid_v7()` | `asset_file_updateId_idx` | — |
| `isEdited` | `boolean` | 非空；默认 `false` | — | — |
| `isProgressive` | `boolean` | 非空；默认 `false` | — | — |
| `isTransparent` | `boolean` | 非空；默认 `false` | — | — |

## asset_exif

来源：`server/src/schema/tables/asset-exif.table.ts:22-121`（表声明 `AssetExifTable`），33 列。声明文件里的属性顺序与物理列序不同（sql-tools 的 schemaFromDatabase 不保序），本表按物理列序照录。 建表于 `server/src/schema/migrations/1744910873969-InitialMigration.ts:157`。 迁移改动：`server/src/schema/migrations/1752267649968-StandardizeNames.ts:40`（由表 `exif` 改名）、`server/src/schema/migrations/1764957138636-AddLockedPropertiesToAssetExif.ts:4`（加列 `lockedProperties`）、`server/src/schema/migrations/1768847456553-AddTagsToExif.ts:4`（加列 `tags`）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `assetId` | `uuid` | 主键；非空；外键 → `asset.id`（ON DELETE CASCADE，ON UPDATE NO ACTION） | — | — |
| `make` | `character varying` | — | — | — |
| `model` | `character varying` | — | — | — |
| `exifImageWidth` | `integer` | — | — | — |
| `exifImageHeight` | `integer` | — | — | — |
| `fileSizeInByte` | `bigint` | — | — | — |
| `orientation` | `character varying` | — | — | — |
| `dateTimeOriginal` | `timestamp with time zone` | — | — | — |
| `modifyDate` | `timestamp with time zone` | — | — | — |
| `lensModel` | `character varying` | — | — | — |
| `fNumber` | `double precision` | — | — | — |
| `focalLength` | `double precision` | — | — | — |
| `iso` | `integer` | — | — | — |
| `latitude` | `double precision` | — | — | — |
| `longitude` | `double precision` | — | — | — |
| `city` | `character varying` | — | `asset_exif_city_idx` | — |
| `state` | `character varying` | — | — | — |
| `country` | `character varying` | — | — | — |
| `description` | `text` | 非空；默认 `''` | — | — |
| `fps` | `double precision` | — | — | — |
| `exposureTime` | `character varying` | — | — | — |
| `livePhotoCID` | `character varying` | — | `asset_exif_livePhotoCID_idx` | — |
| `timeZone` | `character varying` | — | — | — |
| `projectionType` | `character varying` | — | — | — |
| `profileDescription` | `character varying` | — | — | — |
| `colorspace` | `character varying` | — | — | — |
| `bitsPerSample` | `integer` | — | — | — |
| `autoStackId` | `character varying` | — | `asset_exif_autoStackId_idx` | — |
| `rating` | `integer` | — | — | — |
| `updatedAt` | `timestamp with time zone` | 非空；默认 `clock_timestamp()` | — | — |
| `updateId` | `uuid` | 非空；默认 `immich_uuid_v7()` | `asset_exif_updateId_idx` | — |
| `lockedProperties` | `character varying[]` | — | — | — |
| `tags` | `character varying[]` | — | — | — |

索引明细：

- `IDX_asset_exif_gist_earthcoord`：列：`ll_to_earth_public(latitude, longitude)`（表达式）；USING gist。

## asset_edit

来源：`server/src/schema/tables/asset-edit.table.ts:34-55`（表声明 `AssetEditTable`），7 列。建表于 `server/src/schema/migrations/1768336671610-CreateAssetEditTable.ts:4`。 迁移改动：`server/src/schema/migrations/1769105700133-AddAssetEditSequence.ts:5`（加列 `sequence`）、`server/src/schema/migrations/1769105700133-AddAssetEditSequence.ts:6`（唯一约束（`assetId`、`sequence`））、`server/src/schema/migrations/1771873813973-AssetEditSync.ts:24`（加列 `updatedAt`）、`server/src/schema/migrations/1771873813973-AssetEditSync.ts:25`（加列 `updateId`）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `uuid_generate_v4()` | — | — |
| `assetId` | `uuid` | 非空；外键 → `asset.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `asset_edit_assetId_idx` | — |
| `action` | `varchar` | 非空 | — | — |
| `parameters` | `jsonb` | 非空 | — | — |
| `sequence` | `integer` | 非空 | — | — |
| `updatedAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `updateId` | `uuid` | 非空；默认 `immich_uuid_v7()` | `asset_edit_updateId_idx` | — |

## asset_audio

来源：`server/src/schema/tables/asset-av.table.ts:5-20`（表声明 `AssetAudioTable`），5 列。建表于 `server/src/schema/migrations/1777654048096-CreateAudioVideoTables.ts:4`。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `assetId` | `uuid` | 主键；非空；外键 → `asset.id`（ON DELETE CASCADE，ON UPDATE NO ACTION） | — | — |
| `bitrate` | `integer` | 非空 | — | — |
| `index` | `smallint` | 非空 | — | — |
| `profile` | `smallint` | — | — | — |
| `codecName` | `text` | 非空 | — | — |

## asset_video

来源：`server/src/schema/tables/asset-av.table.ts:23-77`（表声明 `AssetVideoTable`），18 列。建表于 `server/src/schema/migrations/1777654048096-CreateAudioVideoTables.ts:13`。 迁移改动：`server/src/schema/migrations/1795125596774-AddAssetVideoIsFragmented.ts:4`（加列 `isFragmented`）、`server/src/schema/migrations/1796032388298-ChangeKeyframeTimesAndVideoBitrateToBigint.ts:4`（列 `bitrate` 类型改为 `bigint`）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `assetId` | `uuid` | 主键；非空；外键 → `asset.id`（ON DELETE CASCADE，ON UPDATE NO ACTION） | — | — |
| `bitrate` | `bigint` | 非空 | — | — |
| `frameCount` | `integer` | 非空 | — | — |
| `timeBase` | `integer` | 非空 | — | — |
| `index` | `smallint` | 非空 | — | — |
| `profile` | `smallint` | — | — | — |
| `level` | `smallint` | — | — | — |
| `colorPrimaries` | `smallint` | 非空 | — | — |
| `colorTransfer` | `smallint` | 非空 | — | — |
| `colorMatrix` | `smallint` | 非空 | — | — |
| `dvProfile` | `smallint` | — | — | — |
| `dvLevel` | `smallint` | — | — | — |
| `dvBlSignalCompatibilityId` | `smallint` | — | — | — |
| `codecName` | `text` | 非空 | — | — |
| `formatName` | `text` | 非空 | — | — |
| `formatLongName` | `text` | 非空 | — | — |
| `pixelFormat` | `text` | 非空 | — | — |
| `isFragmented` | `boolean` | 非空；默认 `false` | — | — |

## asset_keyframe

来源：`server/src/schema/tables/asset-av.table.ts:80-101`（表声明 `AssetKeyframeTable`），7 列。建表于 `server/src/schema/migrations/1777654048096-CreateAudioVideoTables.ts:34`。 迁移改动：`server/src/schema/migrations/1796032388298-ChangeKeyframeTimesAndVideoBitrateToBigint.ts:5`（列 `pts` 类型改为 `bigint[]`）、`server/src/schema/migrations/1796032388298-ChangeKeyframeTimesAndVideoBitrateToBigint.ts:5`（列 `accDuration` 类型改为 `bigint[]`）、`server/src/schema/migrations/1796032388298-ChangeKeyframeTimesAndVideoBitrateToBigint.ts:5`（列 `ownDuration` 类型改为 `bigint[]`）、`server/src/schema/migrations/1796032388298-ChangeKeyframeTimesAndVideoBitrateToBigint.ts:5`（列 `totalDuration` 类型改为 `bigint`）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `assetId` | `uuid` | 主键；非空；外键 → `asset.id`（ON DELETE CASCADE，ON UPDATE NO ACTION） | — | — |
| `pts` | `bigint[]` | 非空 | — | — |
| `accDuration` | `bigint[]` | 非空 | — | — |
| `ownDuration` | `bigint[]` | 非空 | — | — |
| `totalDuration` | `bigint` | 非空 | — | — |
| `packetCount` | `integer` | 非空 | — | — |
| `outputFrames` | `integer` | 非空 | — | — |

## asset_metadata

来源：`server/src/schema/tables/asset-metadata.table.ts:24-45`（表声明 `AssetMetadataTable`），5 列。建表于 `server/src/schema/migrations/1756318797207-AssetMetadataTables.ts:25`。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `assetId` | `uuid` | 主键；非空；外键 → `asset.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | — | — |
| `key` | `character varying` | 主键；非空 | — | — |
| `value` | `jsonb` | 非空 | — | — |
| `updateId` | `uuid` | 非空；默认 `immich_uuid_v7()` | `asset_metadata_updateId_idx` | — |
| `updatedAt` | `timestamp with time zone` | 非空；默认 `now()` | `asset_metadata_updatedAt_idx` | — |

## asset_ocr

来源：`server/src/schema/tables/asset-ocr.table.ts:30-79`（表声明 `AssetOcrTable`），16 列。声明文件里的属性顺序与物理列序不同（sql-tools 的 schemaFromDatabase 不保序），本表按物理列序照录。 建表于 `server/src/schema/migrations/1758705774125-CreateAssetOCRTable.ts:4`。 迁移改动：`server/src/schema/migrations/1768336694315-CreateIsVisibleColumns.ts:4`（加列 `isVisible`）、`server/src/schema/migrations/1780592071031-AssetOcrSync.ts:36`（加列 `updateId`）、`server/src/schema/migrations/1786972746371-AssetOcrUpdatedAtTrigger.ts:4`（加列 `updatedAt`）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `uuid_generate_v4()` | — | — |
| `assetId` | `uuid` | 非空；外键 → `asset.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `asset_ocr_assetId_idx` | — |
| `x1` | `real` | 非空 | — | — |
| `y1` | `real` | 非空 | — | — |
| `x2` | `real` | 非空 | — | — |
| `y2` | `real` | 非空 | — | — |
| `x3` | `real` | 非空 | — | — |
| `y3` | `real` | 非空 | — | — |
| `x4` | `real` | 非空 | — | — |
| `y4` | `real` | 非空 | — | — |
| `boxScore` | `real` | 非空 | — | — |
| `textScore` | `real` | 非空 | — | — |
| `text` | `text` | 非空 | — | — |
| `isVisible` | `boolean` | 非空；默认 `TRUE` | — | — |
| `updateId` | `uuid` | 非空；默认 `immich_uuid_v7()` | `asset_ocr_updateId_idx` | — |
| `updatedAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |

## asset_job_status

来源：`server/src/schema/tables/asset-job-status.table.ts:5-20`（表声明 `AssetJobStatusTable`），5 列。建表于 `server/src/schema/migrations/1744910873969-InitialMigration.ts:151`。 迁移改动：`server/src/schema/migrations/1758705804128-UpsertOcrAssetJobStatus.ts:4`（加列 `ocrAt`）、`server/src/schema/migrations/1769635093204-DropThumbnailJobStatusColumns.ts:4`（删列 `previewAt`）、`server/src/schema/migrations/1769635093204-DropThumbnailJobStatusColumns.ts:5`（删列 `thumbnailAt`）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `assetId` | `uuid` | 主键；非空；外键 → `asset.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | — | — |
| `facesRecognizedAt` | `timestamp with time zone` | — | — | — |
| `metadataExtractedAt` | `timestamp with time zone` | — | — | — |
| `duplicatesDetectedAt` | `timestamp with time zone` | — | — | — |
| `ocrAt` | `timestamp with time zone` | — | — | — |

## move_history

来源：`server/src/schema/tables/move.table.ts:9-24`（表声明 `MoveTable`），5 列。建表于 `server/src/schema/migrations/1744910873969-InitialMigration.ts:168`。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `uuid_generate_v4()` | — | — |
| `entityId` | `uuid` | 非空 | — | — |
| `pathType` | `character varying` | 非空 | — | — |
| `oldPath` | `character varying` | 非空 | — | — |
| `newPath` | `character varying` | 非空；唯一 | — | — |

## integrity_report

来源：`server/src/schema/tables/integrity-report.table.ts:17-35`（表声明 `IntegrityReportTable`），6 列。建表于 `server/src/schema/migrations/1781089983296-CreateIntegrityReportTable.ts:4`。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `immich_uuid_v7()` | — | — |
| `type` | `character varying` | 非空 | — | — |
| `path` | `character varying` | 非空 | — | — |
| `createdAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `assetId` | `uuid` | 外键 → `asset.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `integrity_report_assetId_idx` | — |
| `fileAssetId` | `uuid` | 外键 → `asset_file.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `integrity_report_fileAssetId_idx` | — |

## library

来源：`server/src/schema/tables/library.table.ts:17-47`（表声明 `LibraryTable`），10 列。建表于 `server/src/schema/migrations/1744910873969-InitialMigration.ts:114`。 迁移改动：`server/src/schema/migrations/1752267649968-StandardizeNames.ts:40`（由表 `libraries` 改名）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `uuid_generate_v4()` | — | — |
| `name` | `character varying` | 非空 | — | — |
| `ownerId` | `uuid` | 非空；外键 → `user.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `library_ownerId_idx` | — |
| `importPaths` | `text[]` | 非空 | — | — |
| `exclusionPatterns` | `text[]` | 非空 | — | — |
| `createdAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `updatedAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `deletedAt` | `timestamp with time zone` | — | — | — |
| `refreshedAt` | `timestamp with time zone` | — | — | — |
| `updateId` | `uuid` | 非空；默认 `immich_uuid_v7()` | `library_updateId_idx` | — |

## 来源

- [1] [oss] immich-app/immich（AGPL-3.0）commit `a703878` 的 `server/src/schema/`：结构以 migrations/（`1744910873969-InitialMigration` 起、按文件名时间戳排序执行）回放的最终 DDL 为准；各表「来源」行给出声明文件（tables/*.table.ts）的类定义范围；声明文件与回放结果逐列核对一致后才输出。枚举类型名取自 `server/src/schema/enums.ts`（registerEnum 的 name），UpdateIdColumn / CreateIdColumn / PrimaryGeneratedUuidV7Column 的语义取自 `server/src/decorators.ts:24-33`。
