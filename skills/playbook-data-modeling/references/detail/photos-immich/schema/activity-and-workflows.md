# Immich 表结构：互动、插件与工作流

> 表由 @immich/sql-tools 的装饰器声明（`server/src/schema/tables/`）经 sql-tools 生成的迁移链落到 PostgreSQL；本文件以全部迁移回放得到的最终 DDL 逐列照录，由 `scripts/extract/photos-immich.mjs` 从源码提取，并与声明文件逐列核对，不做概括。 [1]

> 基线：immich-app/immich @ a703878（GitHub tarball 只读快照）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 10 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **面向数据库**：Immich 只支持 PostgreSQL。类型照迁移链生成的 DDL 原文写法照录（`timestamp with time zone`、`character varying(50)`、`bytea`、`text[]`、`halfvec(512)`、枚举类型名等）；声明文件里写作 `vector` 的向量列，落库是 pgvector 的 `halfvec`。
- **列**：数据库列名与声明文件里的属性名完全一致（全库 camelCase、带引号），没有大小写或下划线转换。
- **约束与默认值**：依次写「主键」「自增」「非空」「唯一」「默认 `原值`」「外键 → `表.列`（ON DELETE … / ON UPDATE …）」「检查 `表达式`」；可空列不标注。全库主键与 `updateId` / `createId` 默认 `immich_uuid_v7()`（项目自定义的 UUIDv7 函数）；`createdAt` / `updatedAt` 默认 `now()`，带更新触发器的表由 `updated_at()` 在更新时改写 `updatedAt` 并刷新 `updateId`。
- **索引**：格子写索引名，标注（唯一）（复合）（带条件）（表达式）；复合、带条件、表达式与向量索引在表后「索引明细」展开列顺序与条件。两条向量索引（`clip_index`、`face_index`）的 DDL 由迁移在运行时按所装向量扩展生成（pgvector 为 `hnsw (embedding halfvec_cosine_ops) WITH (ef_construction=300, m=16)`，VectorChord 为 `vchordrq`），此处照录声明文件 `@Index` 的定义。
- **触发器维护的列**：`asset_face` 的 `ownerId` / `assetVisibility` / `assetDeletedAt`、`asset` 的删除审计等由触发器写入，触发器定义在 `server/src/schema/functions.ts` 与迁移里，不属于列结构，不逐列展开。

## activity

来源：`server/src/schema/tables/activity.table.ts:39-66`（表声明 `ActivityTable`），9 列。建表于 `server/src/schema/migrations/1744910873969-InitialMigration.ts:127`。 表级检查约束：`CHK_2ab1e70f113f450eb40c1e3ec8`：`("comment" IS NULL AND "isLiked" = true) OR ("comment" IS NOT NULL AND "isLiked" = false)`。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `uuid_generate_v4()` | — | — |
| `createdAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `updatedAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `albumId` | `uuid` | 非空；外键 → `album.id`（ON DELETE CASCADE，ON UPDATE CASCADE）；外键 → `album_asset.albumsId`（ON DELETE CASCADE，ON UPDATE NO ACTION） | `activity_like_idx`（唯一，复合，带条件） `activity_albumId_idx` `activity_albumId_assetId_idx`（复合） | — |
| `userId` | `uuid` | 非空；外键 → `user.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `activity_like_idx`（唯一，复合，带条件） `activity_userId_idx` | — |
| `assetId` | `uuid` | 外键 → `asset.id`（ON DELETE CASCADE，ON UPDATE CASCADE）；外键 → `album_asset.assetsId`（ON DELETE CASCADE，ON UPDATE NO ACTION） | `activity_like_idx`（唯一，复合，带条件） `activity_assetId_idx` `activity_albumId_assetId_idx`（复合） | — |
| `comment` | `text` | — | — | — |
| `isLiked` | `boolean` | 非空；默认 `false` | — | — |
| `updateId` | `uuid` | 非空；默认 `immich_uuid_v7()` | `activity_updateId_idx` | — |

索引明细：

- `activity_like_idx`：唯一；列：`assetId`、`userId`、`albumId`；WHERE `("isLiked" = true)`。
- `activity_albumId_assetId_idx`：列：`albumId`、`assetId`。

## plugin

来源：`server/src/schema/tables/plugin.table.ts:15-51`（表声明 `PluginTable`），12 列。声明文件里的属性顺序与物理列序不同（sql-tools 的 schemaFromDatabase 不保序），本表按物理列序照录。 建表于 `server/src/schema/migrations/1778614946174-UpdateWorkflowTables.ts:12`。 迁移改动：`server/src/schema/migrations/1779806699547-AddPluginTemplates.ts:4`（加列 `templates`）、`server/src/schema/migrations/1779806699547-AddPluginTemplates.ts:5`（加列 `sha256hash`）、`server/src/schema/migrations/1779806699547-AddPluginTemplates.ts:6`（列 `sha256hash` 去掉默认值）、`server/src/schema/migrations/1779806699547-AddPluginTemplates.ts:7`（列 `templates` 去掉默认值）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `uuid_generate_v4()` | — | — |
| `enabled` | `boolean` | 非空；默认 `true` | — | — |
| `name` | `character varying` | 非空；唯一 | `plugin_name_idx` | — |
| `version` | `character varying` | 非空 | — | — |
| `title` | `character varying` | 非空 | — | — |
| `description` | `character varying` | 非空 | — | — |
| `author` | `character varying` | 非空 | — | — |
| `wasmBytes` | `bytea` | 非空 | — | — |
| `createdAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `updatedAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `templates` | `jsonb` | 非空 | — | — |
| `sha256hash` | `bytea` | 非空 | — | — |

## plugin_method

来源：`server/src/schema/tables/plugin-method.table.ts:8-38`（表声明 `PluginMethodTable`），10 列。声明文件里的属性顺序与物理列序不同（sql-tools 的 schemaFromDatabase 不保序），本表按物理列序照录。 建表于 `server/src/schema/migrations/1778614946174-UpdateWorkflowTables.ts:28`。 迁移改动：`server/src/schema/migrations/1782414436633-AddPluginMethodAllowedHosts.ts:4`（加列 `allowedHosts`）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `uuid_generate_v4()` | — | — |
| `pluginId` | `uuid` | 非空；外键 → `plugin.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `plugin_method_pluginId_idx` | — |
| `name` | `character varying` | 非空 | — | — |
| `title` | `character varying` | 非空 | — | — |
| `description` | `character varying` | 非空 | — | — |
| `types` | `character varying[]` | 非空 | — | — |
| `hostFunctions` | `boolean` | 非空；默认 `false` | — | — |
| `uiHints` | `character varying[]` | 非空；默认 `'{}'` | — | — |
| `schema` | `jsonb` | — | — | — |
| `allowedHosts` | `character varying[]` | 非空；默认 `'{}'` | — | — |

## workflow

来源：`server/src/schema/tables/workflow.table.ts:17-47`（表声明 `WorkflowTable`），10 列。建表于 `server/src/schema/migrations/1778614946174-UpdateWorkflowTables.ts:43`。 迁移改动：`server/src/schema/migrations/1786741078327-AddWorkflowLogsTable.ts:4`（加列 `logging`）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `uuid_generate_v4()` | — | — |
| `ownerId` | `uuid` | 非空；外键 → `user.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `workflow_ownerId_idx` | — |
| `trigger` | `character varying` | 非空 | — | — |
| `name` | `character varying` | — | — | — |
| `description` | `character varying` | — | — | — |
| `createdAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `updatedAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `updateId` | `uuid` | 非空；默认 `immich_uuid_v7()` | `workflow_updateId_idx` | — |
| `enabled` | `boolean` | 非空；默认 `true` | — | — |
| `logging` | `boolean` | 非空；默认 `false` | — | — |

## workflow_step

来源：`server/src/schema/tables/workflow-step.table.ts:7-25`（表声明 `WorkflowStepTable`），6 列。建表于 `server/src/schema/migrations/1778614946174-UpdateWorkflowTables.ts:61`。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `uuid_generate_v4()` | — | — |
| `enabled` | `boolean` | 非空；默认 `true` | — | — |
| `workflowId` | `uuid` | 非空；外键 → `workflow.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `workflow_step_workflowId_idx` | — |
| `pluginMethodId` | `uuid` | 非空；外键 → `plugin_method.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `workflow_step_pluginMethodId_idx` | — |
| `config` | `jsonb` | — | — | — |
| `order` | `integer` | 非空 | — | — |

## workflow_log

来源：`server/src/schema/tables/workflow-log.table.ts:15-36`（表声明 `WorkflowLogTable`），7 列。建表于 `server/src/schema/migrations/1786741078327-AddWorkflowLogsTable.ts:5`。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `uuid_generate_v4()` | — | — |
| `createdAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `workflowId` | `uuid` | 非空；外键 → `workflow.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `workflow_log_workflowId_idx` | — |
| `result` | `character varying` | 非空 | — | — |
| `workflowStepId` | `uuid` | 外键 → `workflow_step.id`（ON DELETE SET NULL，ON UPDATE CASCADE） | `workflow_log_workflowStepId_idx` | — |
| `triggerDataId` | `uuid` | — | — | — |
| `runId` | `uuid` | 非空 | — | — |

## video_stream_session

来源：`server/src/schema/tables/video-stream.table.ts:17-29`（表声明 `VideoStreamSessionTable`），4 列。建表于 `server/src/schema/migrations/1777415973792-AddVideoStreamTables.ts:5`。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `uuid_generate_v4()` | — | — |
| `assetId` | `uuid` | 非空；外键 → `asset.id`（ON DELETE CASCADE，ON UPDATE NO ACTION） | `video_stream_session_assetId_idx` | — |
| `expiresAt` | `timestamp with time zone` | 非空 | `video_stream_session_expiresAt_idx` | — |
| `createdAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |

## video_stream_variant

来源：`server/src/schema/tables/video-stream.table.ts:33-51`（表声明 `VideoStreamVariantTable`），6 列。建表于 `server/src/schema/migrations/1777415973792-AddVideoStreamTables.ts:15`。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `uuid_generate_v4()` | — | — |
| `sessionId` | `uuid` | 非空；外键 → `video_stream_session.id`（ON DELETE CASCADE，ON UPDATE NO ACTION） | `video_stream_variant_sessionId_bitrate_resolution_codec_idx`（唯一，复合） | — |
| `createdAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `bitrate` | `integer` | 非空 | `video_stream_variant_sessionId_bitrate_resolution_codec_idx`（唯一，复合） | — |
| `codec` | `video_stream_variant_codec_enum` | 非空 | `video_stream_variant_sessionId_bitrate_resolution_codec_idx`（唯一，复合） | — |
| `resolution` | `smallint` | 非空 | `video_stream_variant_sessionId_bitrate_resolution_codec_idx`（唯一，复合） | — |

索引明细：

- `video_stream_variant_sessionId_bitrate_resolution_codec_idx`：唯一；列：`sessionId`、`bitrate`、`resolution`、`codec`。

## video_stream_segment

来源：`server/src/schema/tables/video-stream.table.ts:54-63`（表声明 `VideoStreamSegmentTable`），3 列。建表于 `server/src/schema/migrations/1777415973792-AddVideoStreamTables.ts:26`。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `variantId` | `uuid` | 主键；非空；外键 → `video_stream_variant.id`（ON DELETE CASCADE，ON UPDATE NO ACTION） | — | — |
| `index` | `integer` | 主键；非空 | — | — |
| `durationUs` | `integer` | 非空 | — | — |

## system_metadata

来源：`server/src/schema/tables/system-metadata.table.ts:6-12`（表声明 `SystemMetadataTable`），2 列。建表于 `server/src/schema/migrations/1744910873969-InitialMigration.ts:192`。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `key` | `character varying` | 主键；非空 | — | — |
| `value` | `jsonb` | 非空 | — | — |

## 来源

- [1] [oss] immich-app/immich（AGPL-3.0）commit `a703878` 的 `server/src/schema/`：结构以 migrations/（`1744910873969-InitialMigration` 起、按文件名时间戳排序执行）回放的最终 DDL 为准；各表「来源」行给出声明文件（tables/*.table.ts）的类定义范围；声明文件与回放结果逐列核对一致后才输出。枚举类型名取自 `server/src/schema/enums.ts`（registerEnum 的 name），UpdateIdColumn / CreateIdColumn / PrimaryGeneratedUuidV7Column 的语义取自 `server/src/decorators.ts:24-33`。
