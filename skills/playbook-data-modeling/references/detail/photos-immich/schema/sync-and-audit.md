# Immich 表结构：同步与审计

> 表由 @immich/sql-tools 的装饰器声明（`server/src/schema/tables/`）经 sql-tools 生成的迁移链落到 PostgreSQL；本文件以全部迁移回放得到的最终 DDL 逐列照录，由 `scripts/extract/photos-immich.mjs` 从源码提取，并与声明文件逐列核对，不做概括。 [1]

> 基线：immich-app/immich @ a703878（GitHub tarball 只读快照）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 18 张表。读法与取舍见 [sync-and-audit](../sync-and-audit.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **面向数据库**：Immich 只支持 PostgreSQL。类型照迁移链生成的 DDL 原文写法照录（`timestamp with time zone`、`character varying(50)`、`bytea`、`text[]`、`halfvec(512)`、枚举类型名等）；声明文件里写作 `vector` 的向量列，落库是 pgvector 的 `halfvec`。
- **列**：数据库列名与声明文件里的属性名完全一致（全库 camelCase、带引号），没有大小写或下划线转换。
- **约束与默认值**：依次写「主键」「自增」「非空」「唯一」「默认 `原值`」「外键 → `表.列`（ON DELETE … / ON UPDATE …）」「检查 `表达式`」；可空列不标注。全库主键与 `updateId` / `createId` 默认 `immich_uuid_v7()`（项目自定义的 UUIDv7 函数）；`createdAt` / `updatedAt` 默认 `now()`，带更新触发器的表由 `updated_at()` 在更新时改写 `updatedAt` 并刷新 `updateId`。
- **索引**：格子写索引名，标注（唯一）（复合）（带条件）（表达式）；复合、带条件、表达式与向量索引在表后「索引明细」展开列顺序与条件。两条向量索引（`clip_index`、`face_index`）的 DDL 由迁移在运行时按所装向量扩展生成（pgvector 为 `hnsw (embedding halfvec_cosine_ops) WITH (ef_construction=300, m=16)`，VectorChord 为 `vchordrq`），此处照录声明文件 `@Index` 的定义。
- **触发器维护的列**：`asset_face` 的 `ownerId` / `assetVisibility` / `assetDeletedAt`、`asset` 的删除审计等由触发器写入，触发器定义在 `server/src/schema/functions.ts` 与迁移里，不属于列结构，不逐列展开。

## session_sync_checkpoint

来源：`server/src/schema/tables/sync-checkpoint.table.ts:17-38`（表声明 `SessionSyncCheckpointTable`），7 列。建表于 `server/src/schema/migrations/1744910873969-InitialMigration.ts:189`。 迁移改动：`server/src/schema/migrations/1752267649968-StandardizeNames.ts:40`（由表 `session_sync_checkpoints` 改名）、`server/src/schema/migrations/1795460399401-AddSessionSyncCheckpointIsPendingReset.ts:19`（加列 `isPendingReset`）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `sessionId` | `uuid` | 主键；非空；外键 → `session.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `session_sync_checkpoint_sessionId_idx` | — |
| `type` | `character varying` | 主键；非空 | — | — |
| `createdAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `updatedAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `ack` | `character varying` | 非空 | — | — |
| `updateId` | `uuid` | 非空；默认 `immich_uuid_v7()` | `session_sync_checkpoint_updateId_idx` | — |
| `isPendingReset` | `boolean` | 非空；默认 `false` | — | — |

## version_history

来源：`server/src/schema/tables/version-history.table.ts:4-13`（表声明 `VersionHistoryTable`），3 列。建表于 `server/src/schema/migrations/1744910873969-InitialMigration.ts:204`。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `uuid_generate_v4()` | — | — |
| `createdAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `version` | `character varying` | 非空 | — | — |

## asset_audit

来源：`server/src/schema/tables/asset-audit.table.ts:5-17`（表声明 `AssetAuditTable`），4 列。建表于 `server/src/schema/migrations/1744910873969-InitialMigration.ts:139`。 迁移改动：`server/src/schema/migrations/1752267649968-StandardizeNames.ts:40`（由表 `assets_audit` 改名）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `immich_uuid_v7()` | — | — |
| `assetId` | `uuid` | 非空 | `asset_audit_assetId_idx` | — |
| `ownerId` | `uuid` | 非空 | `asset_audit_ownerId_idx` | — |
| `deletedAt` | `timestamp with time zone` | 非空；默认 `clock_timestamp()` | `asset_audit_deletedAt_idx` | — |

## album_audit

来源：`server/src/schema/tables/album-audit.table.ts:5-17`（表声明 `AlbumAuditTable`），4 列。建表于 `server/src/schema/migrations/1747664684909-AddAlbumAuditTables.ts:43`。 迁移改动：`server/src/schema/migrations/1752267649968-StandardizeNames.ts:40`（由表 `albums_audit` 改名）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `immich_uuid_v7()` | — | — |
| `albumId` | `uuid` | 非空 | `album_audit_albumId_idx` | — |
| `userId` | `uuid` | 非空 | `album_audit_userId_idx` | — |
| `deletedAt` | `timestamp with time zone` | 非空；默认 `clock_timestamp()` | `album_audit_deletedAt_idx` | — |

## album_asset_audit

来源：`server/src/schema/tables/album-asset-audit.table.ts:6-21`（表声明 `AlbumAssetAuditTable`），4 列。建表于 `server/src/schema/migrations/1750694237564-AlbumAssetAuditTable.ts:4`。 迁移改动：`server/src/schema/migrations/1752267649968-StandardizeNames.ts:40`（由表 `album_assets_audit` 改名）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `immich_uuid_v7()` | — | — |
| `albumId` | `uuid` | 非空；外键 → `album.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `album_asset_audit_albumId_idx` | — |
| `assetId` | `uuid` | 非空 | `album_asset_audit_assetId_idx` | — |
| `deletedAt` | `timestamp with time zone` | 非空；默认 `clock_timestamp()` | `album_asset_audit_deletedAt_idx` | — |

## album_user_audit

来源：`server/src/schema/tables/album-user-audit.table.ts:5-17`（表声明 `AlbumUserAuditTable`），4 列。建表于 `server/src/schema/migrations/1747664684909-AddAlbumAuditTables.ts:44`。 迁移改动：`server/src/schema/migrations/1752267649968-StandardizeNames.ts:40`（由表 `album_users_audit` 改名）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `immich_uuid_v7()` | — | — |
| `albumId` | `uuid` | 非空 | `album_user_audit_albumId_idx` | — |
| `userId` | `uuid` | 非空 | `album_user_audit_userId_idx` | — |
| `deletedAt` | `timestamp with time zone` | 非空；默认 `clock_timestamp()` | `album_user_audit_deletedAt_idx` | — |

## asset_edit_audit

来源：`server/src/schema/tables/asset-edit-audit.table.ts:5-17`（表声明 `AssetEditAuditTable`），4 列。建表于 `server/src/schema/migrations/1771873813973-AssetEditSync.ts:15`。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `immich_uuid_v7()` | — | — |
| `editId` | `uuid` | 非空 | — | — |
| `assetId` | `uuid` | 非空 | `asset_edit_audit_assetId_idx` | — |
| `deletedAt` | `timestamp with time zone` | 非空；默认 `clock_timestamp()` | `asset_edit_audit_deletedAt_idx` | — |

## asset_face_audit

来源：`server/src/schema/tables/asset-face-audit.table.ts:5-17`（表声明 `AssetFaceAuditTable`），4 列。建表于 `server/src/schema/migrations/1753104909784-AssetFaceUpdateIdAndAuditTable.ts:15`。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `immich_uuid_v7()` | — | — |
| `assetFaceId` | `uuid` | 非空 | `asset_face_audit_assetFaceId_idx` | — |
| `assetId` | `uuid` | 非空 | `asset_face_audit_assetId_idx` | — |
| `deletedAt` | `timestamp with time zone` | 非空；默认 `clock_timestamp()` | `asset_face_audit_deletedAt_idx` | — |

## asset_metadata_audit

来源：`server/src/schema/tables/asset-metadata-audit.table.ts:5-17`（表声明 `AssetMetadataAuditTable`），4 列。建表于 `server/src/schema/migrations/1756318797207-AssetMetadataTables.ts:15`。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `immich_uuid_v7()` | — | — |
| `assetId` | `uuid` | 非空 | `asset_metadata_audit_assetId_idx` | — |
| `key` | `character varying` | 非空 | `asset_metadata_audit_key_idx` | — |
| `deletedAt` | `timestamp with time zone` | 非空；默认 `clock_timestamp()` | `asset_metadata_audit_deletedAt_idx` | — |

## asset_ocr_audit

来源：`server/src/schema/tables/asset-ocr-audit.table.ts:5-14`（表声明 `AssetOcrAuditTable`），3 列。建表于 `server/src/schema/migrations/1780592071031-AssetOcrSync.ts:28`。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `immich_uuid_v7()` | — | — |
| `assetId` | `uuid` | 非空 | `asset_ocr_audit_assetId_idx` | — |
| `deletedAt` | `timestamp with time zone` | 非空；默认 `clock_timestamp()` | `asset_ocr_audit_deletedAt_idx` | — |

## memory_audit

来源：`server/src/schema/tables/memory-audit.table.ts:5-17`（表声明 `MemoryAuditTable`），4 列。建表于 `server/src/schema/migrations/1751035357937-MemorySyncChanges.ts:5`。 迁移改动：`server/src/schema/migrations/1752267649968-StandardizeNames.ts:40`（由表 `memories_audit` 改名）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `immich_uuid_v7()` | — | — |
| `memoryId` | `uuid` | 非空 | `memory_audit_memoryId_idx` | — |
| `userId` | `uuid` | 非空 | `memory_audit_userId_idx` | — |
| `deletedAt` | `timestamp with time zone` | 非空；默认 `clock_timestamp()` | `memory_audit_deletedAt_idx` | — |

## memory_asset_audit

来源：`server/src/schema/tables/memory-asset-audit.table.ts:6-18`（表声明 `MemoryAssetAuditTable`），4 列。建表于 `server/src/schema/migrations/1751035357937-MemorySyncChanges.ts:4`。 迁移改动：`server/src/schema/migrations/1752267649968-StandardizeNames.ts:40`（由表 `memory_assets_audit` 改名）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `immich_uuid_v7()` | — | — |
| `memoryId` | `uuid` | 非空；外键 → `memory.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `memory_asset_audit_memoryId_idx` | — |
| `assetId` | `uuid` | 非空 | `memory_asset_audit_assetId_idx` | — |
| `deletedAt` | `timestamp with time zone` | 非空；默认 `clock_timestamp()` | `memory_asset_audit_deletedAt_idx` | — |

## partner_audit

来源：`server/src/schema/tables/partner-audit.table.ts:5-17`（表声明 `PartnerAuditTable`），4 列。建表于 `server/src/schema/migrations/1744910873969-InitialMigration.ts:174`。 迁移改动：`server/src/schema/migrations/1752267649968-StandardizeNames.ts:40`（由表 `partners_audit` 改名）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `immich_uuid_v7()` | — | — |
| `sharedById` | `uuid` | 非空 | `partner_audit_sharedById_idx` | — |
| `sharedWithId` | `uuid` | 非空 | `partner_audit_sharedWithId_idx` | — |
| `deletedAt` | `timestamp with time zone` | 非空；默认 `clock_timestamp()` | `partner_audit_deletedAt_idx` | — |

## person_audit

来源：`server/src/schema/tables/person-audit.table.ts:5-17`（表声明 `PersonAuditTable`），4 列。声明文件里的属性顺序与物理列序不同（sql-tools 的 schemaFromDatabase 不保序），本表按物理列序照录。 建表于 `server/src/schema/migrations/1752152941084-PeopleAuditTable.ts:15`。 迁移改动：`server/src/schema/migrations/1787148183729-ClusterGroups.ts:114`（加列 `personGroupId`）、`server/src/schema/migrations/1787148183729-ClusterGroups.ts:116`（列 `personGroupId` 设为非空）、`server/src/schema/migrations/1787148183729-ClusterGroups.ts:117`（删列 `personId`）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `immich_uuid_v7()` | — | — |
| `ownerId` | `uuid` | 非空 | `person_audit_ownerId_idx` | — |
| `deletedAt` | `timestamp with time zone` | 非空；默认 `clock_timestamp()` | `person_audit_deletedAt_idx` | — |
| `personGroupId` | `uuid` | 非空 | `person_audit_personGroupId_idx` | — |

## person_group_audit

来源：`server/src/schema/tables/person-group-audit.table.ts:5-17`（表声明 `PersonGroupAuditTable`），4 列。建表于 `server/src/schema/migrations/1787148183729-ClusterGroups.ts:91`。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `immich_uuid_v7()` | — | — |
| `personGroupId` | `uuid` | 非空 | `person_group_audit_personGroupId_idx` | — |
| `clusterGroupId` | `uuid` | 非空 | `person_group_audit_clusterGroupId_idx` | — |
| `deletedAt` | `timestamp with time zone` | 非空；默认 `clock_timestamp()` | `person_group_audit_deletedAt_idx` | — |

## stack_audit

来源：`server/src/schema/tables/stack-audit.table.ts:5-17`（表声明 `StackAuditTable`），4 列。建表于 `server/src/schema/migrations/1751304834247-StackSyncChanges.ts:4`。 迁移改动：`server/src/schema/migrations/1752267649968-StandardizeNames.ts:40`（由表 `stacks_audit` 改名）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `immich_uuid_v7()` | — | — |
| `stackId` | `uuid` | 非空 | — | — |
| `userId` | `uuid` | 非空 | — | — |
| `deletedAt` | `timestamp with time zone` | 非空；默认 `clock_timestamp()` | `stack_audit_deletedAt_idx` | — |

## user_audit

来源：`server/src/schema/tables/user-audit.table.ts:5-14`（表声明 `UserAuditTable`），3 列。声明文件里的属性顺序与物理列序不同（sql-tools 的 schemaFromDatabase 不保序），本表按物理列序照录。 建表于 `server/src/schema/migrations/1744910873969-InitialMigration.ts:198`。 迁移改动：`server/src/schema/migrations/1752267649968-StandardizeNames.ts:40`（由表 `users_audit` 改名）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `userId` | `uuid` | 非空 | — | — |
| `deletedAt` | `timestamp with time zone` | 非空；默认 `clock_timestamp()` | `user_audit_deletedAt_idx` | — |
| `id` | `uuid` | 主键；非空；默认 `immich_uuid_v7()` | — | — |

## user_metadata_audit

来源：`server/src/schema/tables/user-metadata-audit.table.ts:6-18`（表声明 `UserMetadataAuditTable`），4 列。建表于 `server/src/schema/migrations/1752250924342-UserMetadataSync.ts:15`。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `immich_uuid_v7()` | — | — |
| `userId` | `uuid` | 非空 | `IDX_user_metadata_audit_user_id` | — |
| `key` | `character varying` | 非空 | `IDX_user_metadata_audit_key` | — |
| `deletedAt` | `timestamp with time zone` | 非空；默认 `clock_timestamp()` | `IDX_user_metadata_audit_deleted_at` | — |

## 来源

- [1] [oss] immich-app/immich（AGPL-3.0）commit `a703878` 的 `server/src/schema/`：结构以 migrations/（`1744910873969-InitialMigration` 起、按文件名时间戳排序执行）回放的最终 DDL 为准；各表「来源」行给出声明文件（tables/*.table.ts）的类定义范围；声明文件与回放结果逐列核对一致后才输出。枚举类型名取自 `server/src/schema/enums.ts`（registerEnum 的 name），UpdateIdColumn / CreateIdColumn / PrimaryGeneratedUuidV7Column 的语义取自 `server/src/decorators.ts:24-33`。
