# Zulip 表结构：在线状态与活动

> 表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/im-zulip.mjs` 从源码提取，不做概括。 [1]

> 基线：zulip/zulip @ a33a3a5（快照经 GitHub tarball 获取，Apache-2.0）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 4 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`，其余列与字段同名；写 `db_column=` 或 `Meta.db_table` 时以声明为准。
- **Django 字段**：模型类里的字段名。继承自 abstract 基类（含 Django 自带的 `AbstractBaseUser` / `PermissionsMixin`）的字段按继承顺序排在最前面。
- **字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、choices 等，类内常量已展开成数值）。主数据库 PostgreSQL 下列类型的映射（Django 5.2，`django/db/backends/postgresql/base.py`）：AutoField→serial、BigAutoField→bigserial、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、PositiveBigIntegerField→bigint、BigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、EmailField→varchar(254)、URLField→varchar(max_length)、TextField→text、UUIDField→uuid、JSONField→jsonb、DateTimeField→timestamp with time zone、BinaryField→bytea、SearchVectorField→tsvector、BitField（django-bitfield）→bigint；外键列的类型随目标表的主键。
- **约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now=True` 的列在每次保存时由 Django 写入。`blank`、`validators`、`related_name` 只影响校验与查询，不进列清单。
- **索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`；ForeignKey 默认带单列索引，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`；没有写 name 的 Meta.index 的名字在 makemigrations 时生成并冻结进迁移文件，本清单以迁移记录为准；两种摘要都是 names_digest（对表名、列名、后缀依次做 MD5 取前缀）；`unique_together` 生成无名的唯一约束。复合、带条件、表达式索引在「索引明细」里展开列顺序与条件。

## zerver_userpresence

来源：`zerver/models/presence.py:11-84`（模型 `UserPresence`），6 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `user_profile_id` | `user_profile` | `models.OneToOneField` | 非空；唯一；外键 → `zerver_userprofile.id`（CASCADE） | — |
| `realm_id` | `realm` | `models.ForeignKey` | 非空；外键 → `zerver_realm.id`（CASCADE） | `zerver_userpresence_realm_id_5c4ef5a9`（Django 自动建） `zerver_userpresence_realm_id_last_active_time_1c5aa9a2_idx`（复合） `zerver_userpresence_realm_id_last_connected_time_98d2fc9f_idx`（复合） `zerver_userpresence_realm_last_update_id_idx`（复合） |
| `last_update_id` | `last_update_id` | `models.PositiveBigIntegerField` | 非空；默认 `0` | `zerver_userpresence_last_update_id_63c97509`（Django 自动建） `zerver_userpresence_realm_last_update_id_idx`（复合） |
| `last_connected_time` | `last_connected_time` | `models.DateTimeField` | 默认 `timezone_now` | `zerver_userpresence_last_connected_time_19294af2`（Django 自动建） `zerver_userpresence_realm_id_last_connected_time_98d2fc9f_idx`（复合） |
| `last_active_time` | `last_active_time` | `models.DateTimeField` | 默认 `timezone_now` | `zerver_userpresence_last_active_time_208e334b`（Django 自动建） `zerver_userpresence_realm_id_last_active_time_1c5aa9a2_idx`（复合） |

索引明细：

- 索引 `zerver_userpresence_realm_id_last_active_time_1c5aa9a2_idx`：`realm_id`、`last_active_time`。
- 索引 `zerver_userpresence_realm_id_last_connected_time_98d2fc9f_idx`：`realm_id`、`last_connected_time`。
- 索引 `zerver_userpresence_realm_last_update_id_idx`：`realm_id`、`last_update_id`。

## zerver_presencesequence

来源：`zerver/models/presence.py:87-100`（模型 `PresenceSequence`），3 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `realm_id` | `realm` | `models.OneToOneField` | 非空；唯一；外键 → `zerver_realm.id`（CASCADE） | — |
| `last_update_id` | `last_update_id` | `models.PositiveBigIntegerField` | 非空 | — |

## zerver_useractivity

来源：`zerver/models/user_activity.py:10-30`（模型 `UserActivity`），6 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `user_profile_id` | `user_profile` | `models.ForeignKey` | 非空；外键 → `zerver_userprofile.id`（CASCADE） | `zerver_useractivity_user_profile_id_3f3c3ea8`（Django 自动建） |
| `client_id` | `client` | `models.ForeignKey` | 非空；外键 → `zerver_client.id`（CASCADE） | `zerver_useractivity_client_id_bb848fef`（Django 自动建） |
| `query` | `query` | `models.CharField(max_length=50)` | 非空 | `zerver_useractivity_query_31cd9b6d`（Django 自动建） |
| `count` | `count` | `models.IntegerField` | 非空 | — |
| `last_visit` | `last_visit` | `models.DateTimeField` | 非空 | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`user_profile_id`、`client_id`、`query`。

## zerver_useractivityinterval

来源：`zerver/models/user_activity.py:33-46`（模型 `UserActivityInterval`），4 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `user_profile_id` | `user_profile` | `models.ForeignKey` | 非空；外键 → `zerver_userprofile.id`（CASCADE） | `zerver_useractivityinterval_user_profile_id_634623af`（Django 自动建） `zerver_useractivityinterval_user_profile_id_end_bb3bfc37_idx`（复合） |
| `start` | `start` | `models.DateTimeField` | 非空 | `zerver_useractivityinterval_start_d5797442`（Django 自动建） |
| `end` | `end` | `models.DateTimeField` | 非空 | `zerver_useractivityinterval_end_4a0219d2`（Django 自动建） `zerver_useractivityinterval_user_profile_id_end_bb3bfc37_idx`（复合） |

索引明细：

- 索引 `zerver_useractivityinterval_user_profile_id_end_bb3bfc37_idx`：`user_profile_id`、`end`。

## 来源

- [1] [oss] zulip/zulip（Apache-2.0）commit `a33a3a5` 的 `zerver/models/`、`analytics/models.py`、`confirmation/models.py`：各表的「来源」行给出模型类所在的文件与行号。表名、列名、索引与约束名的派生规则移植自 zulip 固定的 Django 5.2（`django/db/models/options.py`、`django/db/models/fields/related.py`、`django/db/models/indexes.py`、`django/db/backends/base/schema.py`、`django/db/backends/utils.py`）。
