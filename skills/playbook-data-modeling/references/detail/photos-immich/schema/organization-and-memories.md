# Immich 表结构：组织与回忆

> 表由 @immich/sql-tools 的装饰器声明（`server/src/schema/tables/`）经 sql-tools 生成的迁移链落到 PostgreSQL；本文件以全部迁移回放得到的最终 DDL 逐列照录，由 `scripts/extract/photos-immich.mjs` 从源码提取，并与声明文件逐列核对，不做概括。 [1]

> 基线：immich-app/immich @ a703878（GitHub tarball 只读快照）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 6 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **面向数据库**：Immich 只支持 PostgreSQL。类型照迁移链生成的 DDL 原文写法照录（`timestamp with time zone`、`character varying(50)`、`bytea`、`text[]`、`halfvec(512)`、枚举类型名等）；声明文件里写作 `vector` 的向量列，落库是 pgvector 的 `halfvec`。
- **列**：数据库列名与声明文件里的属性名完全一致（全库 camelCase、带引号），没有大小写或下划线转换。
- **约束与默认值**：依次写「主键」「自增」「非空」「唯一」「默认 `原值`」「外键 → `表.列`（ON DELETE … / ON UPDATE …）」「检查 `表达式`」；可空列不标注。全库主键与 `updateId` / `createId` 默认 `immich_uuid_v7()`（项目自定义的 UUIDv7 函数）；`createdAt` / `updatedAt` 默认 `now()`，带更新触发器的表由 `updated_at()` 在更新时改写 `updatedAt` 并刷新 `updateId`。
- **索引**：格子写索引名，标注（唯一）（复合）（带条件）（表达式）；复合、带条件、表达式与向量索引在表后「索引明细」展开列顺序与条件。两条向量索引（`clip_index`、`face_index`）的 DDL 由迁移在运行时按所装向量扩展生成（pgvector 为 `hnsw (embedding halfvec_cosine_ops) WITH (ef_construction=300, m=16)`，VectorChord 为 `vchordrq`），此处照录声明文件 `@Index` 的定义。
- **触发器维护的列**：`asset_face` 的 `ownerId` / `assetVisibility` / `assetDeletedAt`、`asset` 的删除审计等由触发器写入，触发器定义在 `server/src/schema/functions.ts` 与迁移里，不属于列结构，不逐列展开。

## stack

来源：`server/src/schema/tables/stack.table.ts:24-43`（表声明 `StackTable`），6 列。声明文件里的属性顺序与物理列序不同（sql-tools 的 schemaFromDatabase 不保序），本表按物理列序照录。 建表于 `server/src/schema/migrations/1744910873969-InitialMigration.ts:117`。 迁移改动：`server/src/schema/migrations/1751304834247-StackSyncChanges.ts:5`（加列 `createdAt`）、`server/src/schema/migrations/1751304834247-StackSyncChanges.ts:6`（加列 `updatedAt`）、`server/src/schema/migrations/1751304834247-StackSyncChanges.ts:7`（加列 `updateId`）、`server/src/schema/migrations/1752267649968-StandardizeNames.ts:40`（由表 `asset_stack` 改名）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `uuid_generate_v4()` | — | — |
| `primaryAssetId` | `uuid` | 非空；唯一；外键 → `asset.id`（ON DELETE NO ACTION，ON UPDATE NO ACTION） | `stack_primaryAssetId_idx` | — |
| `ownerId` | `uuid` | 非空；外键 → `user.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `stack_ownerId_idx` | — |
| `createdAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `updatedAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `updateId` | `uuid` | 非空；默认 `immich_uuid_v7()` | `stack_updateId_idx` | — |

## memory

来源：`server/src/schema/tables/memory.table.ts:26-68`（表声明 `MemoryTable`），13 列。建表于 `server/src/schema/migrations/1744910873969-InitialMigration.ts:164`。 迁移改动：`server/src/schema/migrations/1752267649968-StandardizeNames.ts:40`（由表 `memories` 改名）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `uuid_generate_v4()` | — | — |
| `createdAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `updatedAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `deletedAt` | `timestamp with time zone` | — | — | — |
| `ownerId` | `uuid` | 非空；外键 → `user.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `memory_ownerId_idx` | — |
| `type` | `character varying` | 非空 | — | — |
| `data` | `jsonb` | 非空 | — | — |
| `isSaved` | `boolean` | 非空；默认 `false` | — | — |
| `memoryAt` | `timestamp with time zone` | 非空 | — | — |
| `seenAt` | `timestamp with time zone` | — | — | — |
| `showAt` | `timestamp with time zone` | — | — | — |
| `hideAt` | `timestamp with time zone` | — | — | — |
| `updateId` | `uuid` | 非空；默认 `immich_uuid_v7()` | `memory_updateId_idx` | — |

## memory_asset

来源：`server/src/schema/tables/memory-asset.table.ts:23-38`（表声明 `MemoryAssetTable`），5 列。建表于 `server/src/schema/migrations/1744910873969-InitialMigration.ts:167`。 迁移改动：`server/src/schema/migrations/1751035357937-MemorySyncChanges.ts:6`（加列 `createdAt`）、`server/src/schema/migrations/1751035357937-MemorySyncChanges.ts:7`（加列 `updatedAt`）、`server/src/schema/migrations/1751035357937-MemorySyncChanges.ts:8`（加列 `updateId`）、`server/src/schema/migrations/1752267649968-StandardizeNames.ts:40`（由表 `memories_assets_assets` 改名）、`server/src/schema/migrations/1761755618862-FixColumnNames.ts:9`（列 `assetsId` 改名为 `assetId`）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `memoriesId` | `uuid` | 主键；非空；外键 → `memory.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `memory_asset_memoriesId_idx` | — |
| `assetId` | `uuid` | 主键；非空；外键 → `asset.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `memory_asset_assetId_idx` | — |
| `createdAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `updatedAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `updateId` | `uuid` | 非空；默认 `immich_uuid_v7()` | `memory_asset_updateId_idx` | — |

## tag

来源：`server/src/schema/tables/tag.table.ts:18-47`（表声明 `TagTable`），8 列。建表于 `server/src/schema/migrations/1744910873969-InitialMigration.ts:193`。 迁移改动：`server/src/schema/migrations/1746636476623-DropExtraIndexes.ts:21`（删索引 `IDX_92e67dc508c705dd66c9461557`）、`server/src/schema/migrations/1752267649968-StandardizeNames.ts:40`（由表 `tags` 改名）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `uuid_generate_v4()` | — | — |
| `userId` | `uuid` | 非空；外键 → `user.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | — | — |
| `value` | `character varying` | 非空 | — | — |
| `createdAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `updatedAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `color` | `character varying` | — | — | — |
| `parentId` | `uuid` | 外键 → `tag.id`（ON DELETE CASCADE，ON UPDATE NO ACTION） | `tag_parentId_idx` | — |
| `updateId` | `uuid` | 非空；默认 `immich_uuid_v7()` | `tag_updateId_idx` | — |

## tag_asset

来源：`server/src/schema/tables/tag-asset.table.ts:7-13`（表声明 `TagAssetTable`），2 列。建表于 `server/src/schema/migrations/1744910873969-InitialMigration.ts:196`。 迁移改动：`server/src/schema/migrations/1761755618862-FixColumnNames.ts:12`（列 `assetsId` 改名为 `assetId`）、`server/src/schema/migrations/1761755618862-FixColumnNames.ts:13`（列 `tagsId` 改名为 `tagId`）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `assetId` | `uuid` | 主键；非空；外键 → `asset.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `tag_asset_assetId_tagId_idx`（复合） `tag_asset_assetId_idx` | — |
| `tagId` | `uuid` | 主键；非空；外键 → `tag.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `tag_asset_assetId_tagId_idx`（复合） `tag_asset_tagId_idx` | — |

索引明细：

- `tag_asset_assetId_tagId_idx`：列：`assetId`、`tagId`。

## tag_closure

来源：`server/src/schema/tables/tag-closure.table.ts:5-11`（表声明 `TagClosureTable`），2 列。建表于 `server/src/schema/migrations/1744910873969-InitialMigration.ts:197`。 迁移改动：`server/src/schema/migrations/1752267649968-StandardizeNames.ts:40`（由表 `tags_closure` 改名）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id_ancestor` | `uuid` | 主键；非空；外键 → `tag.id`（ON DELETE CASCADE，ON UPDATE NO ACTION） | `tag_closure_id_ancestor_idx` | — |
| `id_descendant` | `uuid` | 主键；非空；外键 → `tag.id`（ON DELETE CASCADE，ON UPDATE NO ACTION） | `tag_closure_id_descendant_idx` | — |

## 来源

- [1] [oss] immich-app/immich（AGPL-3.0）commit `a703878` 的 `server/src/schema/`：结构以 migrations/（`1744910873969-InitialMigration` 起、按文件名时间戳排序执行）回放的最终 DDL 为准；各表「来源」行给出声明文件（tables/*.table.ts）的类定义范围；声明文件与回放结果逐列核对一致后才输出。枚举类型名取自 `server/src/schema/enums.ts`（registerEnum 的 name），UpdateIdColumn / CreateIdColumn / PrimaryGeneratedUuidV7Column 的语义取自 `server/src/decorators.ts:24-33`。
