# Immich 表结构：相册与共享

> 表由 @immich/sql-tools 的装饰器声明（`server/src/schema/tables/`）经 sql-tools 生成的迁移链落到 PostgreSQL；本文件以全部迁移回放得到的最终 DDL 逐列照录，由 `scripts/extract/photos-immich.mjs` 从源码提取，并与声明文件逐列核对，不做概括。 [1]

> 基线：immich-app/immich @ a703878（GitHub tarball 只读快照）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 6 张表。读法与取舍见 [albums-and-sharing](../albums-and-sharing.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **面向数据库**：Immich 只支持 PostgreSQL。类型照迁移链生成的 DDL 原文写法照录（`timestamp with time zone`、`character varying(50)`、`bytea`、`text[]`、`halfvec(512)`、枚举类型名等）；声明文件里写作 `vector` 的向量列，落库是 pgvector 的 `halfvec`。
- **列**：数据库列名与声明文件里的属性名完全一致（全库 camelCase、带引号），没有大小写或下划线转换。
- **约束与默认值**：依次写「主键」「自增」「非空」「唯一」「默认 `原值`」「外键 → `表.列`（ON DELETE … / ON UPDATE …）」「检查 `表达式`」；可空列不标注。全库主键与 `updateId` / `createId` 默认 `immich_uuid_v7()`（项目自定义的 UUIDv7 函数）；`createdAt` / `updatedAt` 默认 `now()`，带更新触发器的表由 `updated_at()` 在更新时改写 `updatedAt` 并刷新 `updateId`。
- **索引**：格子写索引名，标注（唯一）（复合）（带条件）（表达式）；复合、带条件、表达式与向量索引在表后「索引明细」展开列顺序与条件。两条向量索引（`clip_index`、`face_index`）的 DDL 由迁移在运行时按所装向量扩展生成（pgvector 为 `hnsw (embedding halfvec_cosine_ops) WITH (ef_construction=300, m=16)`，VectorChord 为 `vchordrq`），此处照录声明文件 `@Index` 的定义。
- **触发器维护的列**：`asset_face` 的 `ownerId` / `assetVisibility` / `assetDeletedAt`、`asset` 的删除审计等由触发器写入，触发器定义在 `server/src/schema/functions.ts` 与迁移里，不属于列结构，不逐列展开。

## album

来源：`server/src/schema/tables/album.table.ts:18-56`（表声明 `AlbumTable`），11 列。声明文件里的属性顺序与物理列序不同（sql-tools 的 schemaFromDatabase 不保序），本表按物理列序照录。 建表于 `server/src/schema/migrations/1744910873969-InitialMigration.ts:123`。 迁移改动：`server/src/schema/migrations/1752267649968-StandardizeNames.ts:40`（由表 `albums` 改名）、`server/src/schema/migrations/1776848612954-MigrateAlbumOwnerIdToAlbumUser.ts:31`（删约束 `album_ownerId_fkey`）、`server/src/schema/migrations/1776848612954-MigrateAlbumOwnerIdToAlbumUser.ts:32`（删列 `ownerId`）、`server/src/schema/migrations/1784986754474-AlbumDescriptionNullable.ts:4`（列 `description` 改为可空）、`server/src/schema/migrations/1784986754474-AlbumDescriptionNullable.ts:5`（列 `description` 设默认值）、`server/src/schema/migrations/1796321788275-AddAlbumIsPinnedColumn.ts:4`（加列 `isPinned`）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `uuid_generate_v4()` | — | — |
| `albumName` | `character varying` | 非空；默认 `'Untitled Album'` | — | — |
| `createdAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `albumThumbnailAssetId` | `uuid` | 外键 → `asset.id`（ON DELETE SET NULL，ON UPDATE CASCADE） | `album_albumThumbnailAssetId_idx` | Asset ID to be used as thumbnail |
| `updatedAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `description` | `text` | 默认 `NULL` | — | — |
| `deletedAt` | `timestamp with time zone` | — | — | — |
| `isActivityEnabled` | `boolean` | 非空；默认 `true` | — | — |
| `order` | `character varying` | 非空；默认 `'desc'` | — | — |
| `updateId` | `uuid` | 非空；默认 `immich_uuid_v7()` | `album_updateId_idx` | — |
| `isPinned` | `boolean` | 非空；默认 `false` | — | — |

## album_asset

来源：`server/src/schema/tables/album-asset.table.ts:23-38`（表声明 `AlbumAssetTable`），5 列。建表于 `server/src/schema/migrations/1744910873969-InitialMigration.ts:130`。 迁移改动：`server/src/schema/migrations/1750676477029-AlbumAssetUpdateId.ts:4`（加列 `updatedAt`）、`server/src/schema/migrations/1750676477029-AlbumAssetUpdateId.ts:5`（加列 `updateId`）、`server/src/schema/migrations/1752267649968-StandardizeNames.ts:40`（由表 `albums_assets_assets` 改名）、`server/src/schema/migrations/1761755618862-FixColumnNames.ts:5`（列 `albumsId` 改名为 `albumId`）、`server/src/schema/migrations/1761755618862-FixColumnNames.ts:6`（列 `assetsId` 改名为 `assetId`）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `albumId` | `uuid` | 主键；非空；外键 → `album.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `album_asset_albumId_idx` | — |
| `assetId` | `uuid` | 主键；非空；外键 → `asset.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `album_asset_assetId_idx` | — |
| `createdAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `updatedAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `updateId` | `uuid` | 非空；默认 `immich_uuid_v7()` | `album_asset_updateId_idx` | — |

## album_user

来源：`server/src/schema/tables/album-user.table.ts:42-73`（表声明 `AlbumUserTable`），7 列。声明文件里的属性顺序与物理列序不同（sql-tools 的 schemaFromDatabase 不保序），本表按物理列序照录。 建表于 `server/src/schema/migrations/1744910873969-InitialMigration.ts:133`。 迁移改动：`server/src/schema/migrations/1747664684909-AddAlbumAuditTables.ts:47`（加列 `updateId`）、`server/src/schema/migrations/1747664684909-AddAlbumAuditTables.ts:48`（加列 `updatedAt`）、`server/src/schema/migrations/1750189909087-AddAlbumUserCreateFields.ts:4`（加列 `createId`）、`server/src/schema/migrations/1750189909087-AddAlbumUserCreateFields.ts:5`（加列 `createdAt`）、`server/src/schema/migrations/1752267649968-StandardizeNames.ts:40`（由表 `albums_shared_users_users` 改名）、`server/src/schema/migrations/1761755618862-FixColumnNames.ts:7`（列 `albumsId` 改名为 `albumId`）、`server/src/schema/migrations/1761755618862-FixColumnNames.ts:8`（列 `usersId` 改名为 `userId`）、`server/src/schema/migrations/1776848612954-MigrateAlbumOwnerIdToAlbumUser.ts:19`（列 `role` 去掉默认值）、`server/src/schema/migrations/1776848612954-MigrateAlbumOwnerIdToAlbumUser.ts:20`（列 `role` 类型改为 `album_user_role_enum`）、`server/src/schema/migrations/1776848612954-MigrateAlbumOwnerIdToAlbumUser.ts:21`（列 `role` 设默认值）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `albumId` | `uuid` | 主键；非空；外键 → `album.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `album_user_albumId_idx` `album_user_unique_owner`（唯一，带条件） | — |
| `userId` | `uuid` | 主键；非空；外键 → `user.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `album_user_userId_idx` | — |
| `role` | `album_user_role_enum` | 非空；默认 `'editor'::album_user_role_enum` | — | — |
| `updateId` | `uuid` | 非空；默认 `immich_uuid_v7()` | `album_user_updateId_idx` | — |
| `updatedAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `createId` | `uuid` | 非空；默认 `immich_uuid_v7()` | `album_user_createId_idx` | — |
| `createdAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |

索引明细：

- `album_user_unique_owner`：唯一；列：`albumId`；WHERE `(role = 'owner')`。

## shared_link

来源：`server/src/schema/tables/shared-link.table.ts:15-54`（表声明 `SharedLinkTable`），13 列。建表于 `server/src/schema/migrations/1744910873969-InitialMigration.ts:183`。 迁移改动：`server/src/schema/migrations/1752267649968-StandardizeNames.ts:40`（由表 `shared_links` 改名）、`server/src/schema/migrations/1753471866748-AddSharedLinkSlug.ts:4`（加列 `slug`）、`server/src/schema/migrations/1753471866748-AddSharedLinkSlug.ts:5`（唯一约束（`slug`））。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `uuid_generate_v4()` | — | — |
| `description` | `character varying` | — | — | — |
| `userId` | `uuid` | 非空；外键 → `user.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `shared_link_userId_idx` | — |
| `key` | `bytea` | 非空；唯一 | `shared_link_key_idx` | — |
| `type` | `character varying` | 非空 | — | — |
| `createdAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `expiresAt` | `timestamp with time zone` | — | — | — |
| `allowUpload` | `boolean` | 非空；默认 `false` | — | — |
| `albumId` | `uuid` | 外键 → `album.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `shared_link_albumId_idx` | — |
| `allowDownload` | `boolean` | 非空；默认 `true` | — | — |
| `showExif` | `boolean` | 非空；默认 `true` | — | — |
| `password` | `character varying` | — | — | — |
| `slug` | `character varying` | 唯一 | — | — |

## shared_link_asset

来源：`server/src/schema/tables/shared-link-asset.table.ts:6-12`（表声明 `SharedLinkAssetTable`），2 列。建表于 `server/src/schema/migrations/1744910873969-InitialMigration.ts:186`。 迁移改动：`server/src/schema/migrations/1752267649968-StandardizeNames.ts:40`（由表 `shared_link__asset` 改名）、`server/src/schema/migrations/1761755618862-FixColumnNames.ts:10`（列 `assetsId` 改名为 `assetId`）、`server/src/schema/migrations/1761755618862-FixColumnNames.ts:11`（列 `sharedLinksId` 改名为 `sharedLinkId`）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `assetId` | `uuid` | 主键；非空；外键 → `asset.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `shared_link_asset_assetId_idx` | — |
| `sharedLinkId` | `uuid` | 主键；非空；外键 → `shared_link.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `shared_link_asset_sharedLinkId_idx` | — |

## partner

来源：`server/src/schema/tables/partner.table.ts:23-49`（表声明 `PartnerTable`），7 列。声明文件里的属性顺序与物理列序不同（sql-tools 的 schemaFromDatabase 不保序），本表按物理列序照录。 建表于 `server/src/schema/migrations/1744910873969-InitialMigration.ts:177`。 迁移改动：`server/src/schema/migrations/1746636476623-DropExtraIndexes.ts:20`（删索引 `IDX_7e077a8b70b3530138610ff5e0`）、`server/src/schema/migrations/1750107668827-PartnerCreateId.ts:4`（加列 `createId`）、`server/src/schema/migrations/1752267649968-StandardizeNames.ts:40`（由表 `partners` 改名）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `sharedById` | `uuid` | 主键；非空；外键 → `user.id`（ON DELETE CASCADE，ON UPDATE NO ACTION） | — | — |
| `sharedWithId` | `uuid` | 主键；非空；外键 → `user.id`（ON DELETE CASCADE，ON UPDATE NO ACTION） | `partner_sharedWithId_idx` | — |
| `createdAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `updatedAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `inTimeline` | `boolean` | 非空；默认 `false` | — | — |
| `updateId` | `uuid` | 非空；默认 `immich_uuid_v7()` | `partner_updateId_idx` | — |
| `createId` | `uuid` | 非空；默认 `immich_uuid_v7()` | `partner_createId_idx` | — |

## 来源

- [1] [oss] immich-app/immich（AGPL-3.0）commit `a703878` 的 `server/src/schema/`：结构以 migrations/（`1744910873969-InitialMigration` 起、按文件名时间戳排序执行）回放的最终 DDL 为准；各表「来源」行给出声明文件（tables/*.table.ts）的类定义范围；声明文件与回放结果逐列核对一致后才输出。枚举类型名取自 `server/src/schema/enums.ts`（registerEnum 的 name），UpdateIdColumn / CreateIdColumn / PrimaryGeneratedUuidV7Column 的语义取自 `server/src/decorators.ts:24-33`。
