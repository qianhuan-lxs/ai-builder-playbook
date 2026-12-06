# Immich 表结构：账号与凭据

> 表由 @immich/sql-tools 的装饰器声明（`server/src/schema/tables/`）经 sql-tools 生成的迁移链落到 PostgreSQL；本文件以全部迁移回放得到的最终 DDL 逐列照录，由 `scripts/extract/photos-immich.mjs` 从源码提取，并与声明文件逐列核对，不做概括。 [1]

> 基线：immich-app/immich @ a703878（GitHub tarball 只读快照）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 7 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **面向数据库**：Immich 只支持 PostgreSQL。类型照迁移链生成的 DDL 原文写法照录（`timestamp with time zone`、`character varying(50)`、`bytea`、`text[]`、`halfvec(512)`、枚举类型名等）；声明文件里写作 `vector` 的向量列，落库是 pgvector 的 `halfvec`。
- **列**：数据库列名与声明文件里的属性名完全一致（全库 camelCase、带引号），没有大小写或下划线转换。
- **约束与默认值**：依次写「主键」「自增」「非空」「唯一」「默认 `原值`」「外键 → `表.列`（ON DELETE … / ON UPDATE …）」「检查 `表达式`」；可空列不标注。全库主键与 `updateId` / `createId` 默认 `immich_uuid_v7()`（项目自定义的 UUIDv7 函数）；`createdAt` / `updatedAt` 默认 `now()`，带更新触发器的表由 `updated_at()` 在更新时改写 `updatedAt` 并刷新 `updateId`。
- **索引**：格子写索引名，标注（唯一）（复合）（带条件）（表达式）；复合、带条件、表达式与向量索引在表后「索引明细」展开列顺序与条件。两条向量索引（`clip_index`、`face_index`）的 DDL 由迁移在运行时按所装向量扩展生成（pgvector 为 `hnsw (embedding halfvec_cosine_ops) WITH (ef_construction=300, m=16)`，VectorChord 为 `vchordrq`），此处照录声明文件 `@Index` 的定义。
- **触发器维护的列**：`asset_face` 的 `ownerId` / `assetVisibility` / `assetDeletedAt`、`asset` 的删除审计等由触发器写入，触发器定义在 `server/src/schema/functions.ts` 与迁移里，不属于列结构，不逐列展开。

## user

来源：`server/src/schema/tables/user.table.ts:29-90`（表声明 `UserTable`），20 列。声明文件里的属性顺序与物理列序不同（sql-tools 的 schemaFromDatabase 不保序），本表按物理列序照录。 建表于 `server/src/schema/migrations/1744910873969-InitialMigration.ts:111`。 迁移改动：`server/src/schema/migrations/1745244781846-AddUserAvatarColorColumn.ts:4`（加列 `avatarColor`）、`server/src/schema/migrations/1746768490606-AddUserPincode.ts:4`（加列 `pinCode`）、`server/src/schema/migrations/1752267649968-StandardizeNames.ts:40`（由表 `users` 改名）、`server/src/schema/migrations/1784986754473-ConvertUserPasswordEmptyStringToNull.ts:4`（列 `password` 改为可空）、`server/src/schema/migrations/1784986754473-ConvertUserPasswordEmptyStringToNull.ts:5`（列 `password` 设默认值）、`server/src/schema/migrations/1787148183729-ClusterGroups.ts:46`（加列 `clusterGroupId`）、`server/src/schema/migrations/1787148183729-ClusterGroups.ts:49`（列 `clusterGroupId` 设为非空）、`server/src/schema/migrations/1789419229196-ConvertUserOAuthIdEmptyStringToNull.ts:4`（列 `oauthId` 改为可空）、`server/src/schema/migrations/1789419229196-ConvertUserOAuthIdEmptyStringToNull.ts:5`（列 `oauthId` 设默认值）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `uuid_generate_v4()` | `user_updatedAt_id_idx`（复合） | — |
| `email` | `character varying` | 非空；唯一 | — | — |
| `password` | `character varying` | 默认 `NULL` | — | — |
| `createdAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `profileImagePath` | `character varying` | 非空；默认 `''` | — | — |
| `isAdmin` | `boolean` | 非空；默认 `false` | — | — |
| `shouldChangePassword` | `boolean` | 非空；默认 `true` | — | — |
| `deletedAt` | `timestamp with time zone` | — | — | — |
| `oauthId` | `character varying` | 默认 `NULL` | — | — |
| `updatedAt` | `timestamp with time zone` | 非空；默认 `now()` | `user_updatedAt_id_idx`（复合） | — |
| `storageLabel` | `character varying` | 唯一 | — | — |
| `name` | `character varying` | 非空；默认 `''` | — | — |
| `quotaSizeInBytes` | `bigint` | — | — | — |
| `quotaUsageInBytes` | `bigint` | 非空；默认 `0` | — | — |
| `status` | `character varying` | 非空；默认 `'active'` | — | — |
| `profileChangedAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `updateId` | `uuid` | 非空；默认 `immich_uuid_v7()` | `user_updateId_idx` | — |
| `avatarColor` | `character varying` | — | — | — |
| `pinCode` | `character varying` | — | — | — |
| `clusterGroupId` | `uuid` | 非空；外键 → `cluster_group.id`（ON DELETE NO ACTION，ON UPDATE CASCADE） | `user_clusterGroupId_idx` | — |

索引明细：

- `user_updatedAt_id_idx`：列：`updatedAt`、`id`。

## user_metadata

来源：`server/src/schema/tables/user-metadata.table.ts:25-46`（表声明 `UserMetadataTable`），5 列。建表于 `server/src/schema/migrations/1744910873969-InitialMigration.ts:201`。 迁移改动：`server/src/schema/migrations/1746636476623-DropExtraIndexes.ts:22`（删索引 `IDX_6afb43681a21cf7815932bc38a`）、`server/src/schema/migrations/1752250924342-UserMetadataSync.ts:25`（加列 `updateId`）、`server/src/schema/migrations/1752250924342-UserMetadataSync.ts:26`（加列 `updatedAt`）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `userId` | `uuid` | 主键；非空；外键 → `user.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | — | — |
| `key` | `character varying` | 主键；非空 | — | — |
| `value` | `jsonb` | 非空 | — | — |
| `updateId` | `uuid` | 非空；默认 `immich_uuid_v7()` | `IDX_user_metadata_update_id` | — |
| `updatedAt` | `timestamp with time zone` | 非空；默认 `now()` | `IDX_user_metadata_updated_at` | — |

## session

来源：`server/src/schema/tables/session.table.ts:16-61`（表声明 `SessionTable`），15 列。声明文件里的属性顺序与物理列序不同（sql-tools 的 schemaFromDatabase 不保序），本表按物理列序照录。 建表于 `server/src/schema/migrations/1744910873969-InitialMigration.ts:180`。 迁移改动：`server/src/schema/migrations/1746987967923-AddPinExpiresAtColumn.ts:4`（加列 `pinExpiresAt`）、`server/src/schema/migrations/1747329504572-AddNewSessionColumns.ts:4`（加列 `expiredAt`）、`server/src/schema/migrations/1747329504572-AddNewSessionColumns.ts:5`（加列 `parentId`）、`server/src/schema/migrations/1747338664832-SessionRename.ts:4`（列 `expiredAt` 改名为 `expiresAt`）、`server/src/schema/migrations/1752169992364-AddIsPendingSyncReset.ts:4`（加列 `isPendingSyncReset`）、`server/src/schema/migrations/1752267649968-StandardizeNames.ts:40`（由表 `sessions` 改名）、`server/src/schema/migrations/1761078763279-AddAppVersionColumnToSession.ts:4`（加列 `appVersion`）、`server/src/schema/migrations/1771873044511-ChangesTokensToBuffers.ts:5`（列 `token` 类型改为 `bytea`）、`server/src/schema/migrations/1776442031775-AddOauthSidToSession.ts:4`（加列 `oauthSid`）、`server/src/schema/migrations/1784647658615-AddOAuthBearerTokenToSession.ts:4`（加列 `oauthBearerToken`）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `uuid_generate_v4()` | — | — |
| `token` | `bytea` | 非空 | `session_token_idx` | — |
| `createdAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `updatedAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `userId` | `uuid` | 非空；外键 → `user.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `session_userId_idx` | — |
| `deviceType` | `character varying` | 非空；默认 `''` | — | — |
| `deviceOS` | `character varying` | 非空；默认 `''` | — | — |
| `updateId` | `uuid` | 非空；默认 `immich_uuid_v7()` | `session_updateId_idx` | — |
| `pinExpiresAt` | `timestamp with time zone` | — | — | — |
| `expiresAt` | `timestamp with time zone` | — | — | — |
| `parentId` | `uuid` | 外键 → `session.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `session_parentId_idx` | — |
| `isPendingSyncReset` | `boolean` | 非空；默认 `false` | — | — |
| `appVersion` | `character varying` | — | — | — |
| `oauthSid` | `character varying` | — | `session_oauthSid_idx` | — |
| `oauthBearerToken` | `character varying` | — | — | — |

## api_key

来源：`server/src/schema/tables/api-key.table.ts:17-41`（表声明 `ApiKeyTable`），8 列。声明文件里的属性顺序与物理列序不同（sql-tools 的 schemaFromDatabase 不保序），本表按物理列序照录。 建表于 `server/src/schema/migrations/1744910873969-InitialMigration.ts:136`。 迁移改动：`server/src/schema/migrations/1752267649968-StandardizeNames.ts:40`（由表 `api_keys` 改名）、`server/src/schema/migrations/1771873044511-ChangesTokensToBuffers.ts:4`（列 `key` 类型改为 `bytea`）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `name` | `character varying` | 非空 | — | — |
| `key` | `bytea` | 非空 | `api_key_key_idx` | — |
| `userId` | `uuid` | 非空；外键 → `user.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `api_key_userId_idx` | — |
| `createdAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `updatedAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `id` | `uuid` | 主键；非空；默认 `uuid_generate_v4()` | — | — |
| `permissions` | `character varying[]` | 非空 | — | — |
| `updateId` | `uuid` | 非空；默认 `immich_uuid_v7()` | `api_key_updateId_idx` | — |

## passkey

来源：`server/src/schema/tables/passkey.table.ts:17-56`（表声明 `PasskeyTable`），13 列。建表于 `server/src/schema/migrations/1792511451454-AddPasskeyTable.ts:4`。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `uuid_generate_v4()` | — | — |
| `name` | `character varying` | — | — | — |
| `credentialId` | `character varying` | 非空；唯一 | — | — |
| `publicKey` | `bytea` | 非空 | — | — |
| `counter` | `bigint` | 非空；默认 `0` | — | — |
| `transports` | `character varying[]` | 非空 | — | — |
| `backedUp` | `boolean` | 非空；默认 `false` | — | — |
| `deviceType` | `character varying` | 非空 | — | — |
| `userId` | `uuid` | 非空；外键 → `user.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `passkey_userId_idx` | — |
| `createdAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `updatedAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `usedAt` | `timestamp with time zone` | — | — | — |
| `updateId` | `uuid` | 非空；默认 `immich_uuid_v7()` | `passkey_updateId_idx` | — |

## auth_challenge

来源：`server/src/schema/tables/auth-challenge.table.ts:14-35`（表声明 `AuthChallengeTable`），7 列。声明文件里的属性顺序与物理列序不同（sql-tools 的 schemaFromDatabase 不保序），本表按物理列序照录。 建表于 `server/src/schema/migrations/1792511451454-AddPasskeyTable.ts:23`。 迁移改动：`server/src/schema/migrations/1795463242422-AddAuthChallengeCodeChallenge.ts:4`（加列 `codeChallenge`）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `uuid_generate_v4()` | — | — |
| `type` | `character varying` | 非空 | — | — |
| `challenge` | `character varying` | 非空；唯一 | — | — |
| `userId` | `uuid` | 外键 → `user.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `auth_challenge_userId_idx` | — |
| `createdAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `expiresAt` | `timestamp with time zone` | 非空 | — | — |
| `codeChallenge` | `character varying` | — | — | — |

## notification

来源：`server/src/schema/tables/notification.table.ts:18-54`（表声明 `NotificationTable`），12 列。建表于 `server/src/schema/migrations/1744991379464-AddNotificationsTable.ts:4`。 迁移改动：`server/src/schema/migrations/1752267649968-StandardizeNames.ts:40`（由表 `notifications` 改名）。

| 列 | PG 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 主键；非空；默认 `uuid_generate_v4()` | — | — |
| `createdAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `updatedAt` | `timestamp with time zone` | 非空；默认 `now()` | — | — |
| `deletedAt` | `timestamp with time zone` | — | — | — |
| `updateId` | `uuid` | 非空；默认 `immich_uuid_v7()` | `notification_updateId_idx` | — |
| `userId` | `uuid` | 外键 → `user.id`（ON DELETE CASCADE，ON UPDATE CASCADE） | `notification_userId_idx` | — |
| `level` | `character varying` | 非空；默认 `'info'` | — | — |
| `type` | `character varying` | 非空；默认 `'info'` | — | — |
| `data` | `jsonb` | — | — | — |
| `title` | `character varying` | 非空 | — | — |
| `description` | `text` | — | — | — |
| `readAt` | `timestamp with time zone` | — | — | — |

## 来源

- [1] [oss] immich-app/immich（AGPL-3.0）commit `a703878` 的 `server/src/schema/`：结构以 migrations/（`1744910873969-InitialMigration` 起、按文件名时间戳排序执行）回放的最终 DDL 为准；各表「来源」行给出声明文件（tables/*.table.ts）的类定义范围；声明文件与回放结果逐列核对一致后才输出。枚举类型名取自 `server/src/schema/enums.ts`（registerEnum 的 name），UpdateIdColumn / CreateIdColumn / PrimaryGeneratedUuidV7Column 的语义取自 `server/src/decorators.ts:24-33`。
