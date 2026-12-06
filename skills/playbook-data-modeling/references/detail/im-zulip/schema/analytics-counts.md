# Zulip 表结构：分析预聚合

> 表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/im-zulip.mjs` 从源码提取，不做概括。 [1]

> 基线：zulip/zulip @ a33a3a5（快照经 GitHub tarball 获取，Apache-2.0）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 5 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`，其余列与字段同名；写 `db_column=` 或 `Meta.db_table` 时以声明为准。
- **Django 字段**：模型类里的字段名。继承自 abstract 基类（含 Django 自带的 `AbstractBaseUser` / `PermissionsMixin`）的字段按继承顺序排在最前面。
- **字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、choices 等，类内常量已展开成数值）。主数据库 PostgreSQL 下列类型的映射（Django 5.2，`django/db/backends/postgresql/base.py`）：AutoField→serial、BigAutoField→bigserial、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、PositiveBigIntegerField→bigint、BigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、EmailField→varchar(254)、URLField→varchar(max_length)、TextField→text、UUIDField→uuid、JSONField→jsonb、DateTimeField→timestamp with time zone、BinaryField→bytea、SearchVectorField→tsvector、BitField（django-bitfield）→bigint；外键列的类型随目标表的主键。
- **约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now=True` 的列在每次保存时由 Django 写入。`blank`、`validators`、`related_name` 只影响校验与查询，不进列清单。
- **索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`；ForeignKey 默认带单列索引，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`；没有写 name 的 Meta.index 的名字在 makemigrations 时生成并冻结进迁移文件，本清单以迁移记录为准；两种摘要都是 names_digest（对表名、列名、后缀依次做 MD5 取前缀）；`unique_together` 生成无名的唯一约束。复合、带条件、表达式索引在「索引明细」里展开列顺序与条件。

## analytics_fillstate

来源：`analytics/models.py:11-26`（模型 `FillState`），4 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `property` | `property` | `models.CharField(max_length=40)` | 非空；唯一 | — |
| `end_time` | `end_time` | `models.DateTimeField` | 非空 | — |
| `state` | `state` | `models.PositiveSmallIntegerField` | 非空 | — |

## analytics_installationcount

来源：`analytics/models.py:47-65`（模型 `InstallationCount`），5 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `property` | `property` | `models.CharField(max_length=32)` | 非空 | — |
| `subgroup` | `subgroup` | `models.CharField(max_length=16)` | — | — |
| `end_time` | `end_time` | `models.DateTimeField` | 非空 | — |
| `value` | `value` | `models.BigIntegerField` | 非空 | — |

索引明细：

- 唯一约束 `unique_installation_count`：`property`、`subgroup`、`end_time`；条件 `Q(subgroup__isnull=False)`。
- 唯一约束 `unique_installation_count_null_subgroup`：`property`、`end_time`；条件 `Q(subgroup__isnull=True)`。

## analytics_realmcount

来源：`analytics/models.py:68-94`（模型 `RealmCount`），6 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `property` | `property` | `models.CharField(max_length=32)` | 非空 | `analytics_realmcount_property_end_time_3b60396b_idx`（复合） |
| `subgroup` | `subgroup` | `models.CharField(max_length=16)` | — | — |
| `end_time` | `end_time` | `models.DateTimeField` | 非空 | `analytics_realmcount_property_end_time_3b60396b_idx`（复合） |
| `value` | `value` | `models.BigIntegerField` | 非空 | — |
| `realm_id` | `realm` | `models.ForeignKey` | 非空；外键 → `zerver_realm.id`（CASCADE） | `analytics_realmcount_realm_id_9fccfcfb`（Django 自动建） |

索引明细：

- 唯一约束 `unique_realm_count`：`realm_id`、`property`、`subgroup`、`end_time`；条件 `Q(subgroup__isnull=False)`。
- 唯一约束 `unique_realm_count_null_subgroup`：`realm_id`、`property`、`end_time`；条件 `Q(subgroup__isnull=True)`。
- 索引 `analytics_realmcount_property_end_time_3b60396b_idx`：`property`、`end_time`。

## analytics_usercount

来源：`analytics/models.py:97-126`（模型 `UserCount`），7 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `property` | `property` | `models.CharField(max_length=32)` | 非空 | `analytics_usercount_property_realm_id_end_time_591dbec1_idx`（复合） |
| `subgroup` | `subgroup` | `models.CharField(max_length=16)` | — | — |
| `end_time` | `end_time` | `models.DateTimeField` | 非空 | `analytics_usercount_property_realm_id_end_time_591dbec1_idx`（复合） |
| `value` | `value` | `models.BigIntegerField` | 非空 | — |
| `user_id` | `user` | `models.ForeignKey` | 非空；外键 → `zerver_userprofile.id`（CASCADE） | `analytics_usercount_user_id_2e9aca8a`（Django 自动建） |
| `realm_id` | `realm` | `models.ForeignKey` | 非空；外键 → `zerver_realm.id`（CASCADE） | `analytics_usercount_realm_id_7215e926`（Django 自动建） `analytics_usercount_property_realm_id_end_time_591dbec1_idx`（复合） |

索引明细：

- 唯一约束 `unique_user_count`：`user_id`、`property`、`subgroup`、`end_time`；条件 `Q(subgroup__isnull=False)`。
- 唯一约束 `unique_user_count_null_subgroup`：`user_id`、`property`、`end_time`；条件 `Q(subgroup__isnull=True)`。
- 索引 `analytics_usercount_property_realm_id_end_time_591dbec1_idx`：`property`、`realm_id`、`end_time`。

## analytics_streamcount

来源：`analytics/models.py:129-158`（模型 `StreamCount`），7 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `property` | `property` | `models.CharField(max_length=32)` | 非空 | `analytics_streamcount_property_realm_id_end_time_155ae930_idx`（复合） |
| `subgroup` | `subgroup` | `models.CharField(max_length=16)` | — | — |
| `end_time` | `end_time` | `models.DateTimeField` | 非空 | `analytics_streamcount_property_realm_id_end_time_155ae930_idx`（复合） |
| `value` | `value` | `models.BigIntegerField` | 非空 | — |
| `stream_id` | `stream` | `models.ForeignKey` | 非空；外键 → `zerver_stream.id`（CASCADE） | `analytics_streamcount_stream_id_e1168935`（Django 自动建） |
| `realm_id` | `realm` | `models.ForeignKey` | 非空；外键 → `zerver_realm.id`（CASCADE） | `analytics_streamcount_realm_id_2e51c13a`（Django 自动建） `analytics_streamcount_property_realm_id_end_time_155ae930_idx`（复合） |

索引明细：

- 唯一约束 `unique_stream_count`：`stream_id`、`property`、`subgroup`、`end_time`；条件 `Q(subgroup__isnull=False)`。
- 唯一约束 `unique_stream_count_null_subgroup`：`stream_id`、`property`、`end_time`；条件 `Q(subgroup__isnull=True)`。
- 索引 `analytics_streamcount_property_realm_id_end_time_155ae930_idx`：`property`、`realm_id`、`end_time`。

## 来源

- [1] [oss] zulip/zulip（Apache-2.0）commit `a33a3a5` 的 `zerver/models/`、`analytics/models.py`、`confirmation/models.py`：各表的「来源」行给出模型类所在的文件与行号。表名、列名、索引与约束名的派生规则移植自 zulip 固定的 Django 5.2（`django/db/models/options.py`、`django/db/models/fields/related.py`、`django/db/models/indexes.py`、`django/db/backends/base/schema.py`、`django/db/backends/utils.py`）。
