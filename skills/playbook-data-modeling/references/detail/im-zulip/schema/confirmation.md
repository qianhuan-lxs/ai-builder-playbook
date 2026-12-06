# Zulip 表结构：确认链接

> 表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/im-zulip.mjs` 从源码提取，不做概括。 [1]

> 基线：zulip/zulip @ a33a3a5（快照经 GitHub tarball 获取，Apache-2.0）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 1 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`，其余列与字段同名；写 `db_column=` 或 `Meta.db_table` 时以声明为准。
- **Django 字段**：模型类里的字段名。继承自 abstract 基类（含 Django 自带的 `AbstractBaseUser` / `PermissionsMixin`）的字段按继承顺序排在最前面。
- **字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、choices 等，类内常量已展开成数值）。主数据库 PostgreSQL 下列类型的映射（Django 5.2，`django/db/backends/postgresql/base.py`）：AutoField→serial、BigAutoField→bigserial、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、PositiveBigIntegerField→bigint、BigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、EmailField→varchar(254)、URLField→varchar(max_length)、TextField→text、UUIDField→uuid、JSONField→jsonb、DateTimeField→timestamp with time zone、BinaryField→bytea、SearchVectorField→tsvector、BitField（django-bitfield）→bigint；外键列的类型随目标表的主键。
- **约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now=True` 的列在每次保存时由 Django 写入。`blank`、`validators`、`related_name` 只影响校验与查询，不进列清单。
- **索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`；ForeignKey 默认带单列索引，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`；没有写 name 的 Meta.index 的名字在 makemigrations 时生成并冻结进迁移文件，本清单以迁移记录为准；两种摘要都是 names_digest（对表名、列名、后缀依次做 MD5 取前缀）；`unique_together` 生成无名的唯一约束。复合、带条件、表达式索引在「索引明细」里展开列顺序与条件。

## confirmation_confirmation

来源：`confirmation/models.py:222-253`（模型 `Confirmation`），8 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `content_type_id` | `content_type` | `models.ForeignKey` | 非空；外键 → `django_content_type.id`（CASCADE） | `confirmation_confirmation_content_type_id_a55c95ef`（Django 自动建） `confirmatio_content_80155a_idx`（复合）（名字由 Django 5.2 公式生成） |
| `object_id` | `object_id` | `models.PositiveBigIntegerField` | 非空 | `confirmation_confirmation_object_id_55a77954`（Django 自动建） `confirmatio_content_80155a_idx`（复合）（名字由 Django 5.2 公式生成） |
| `date_sent` | `date_sent` | `models.DateTimeField` | 非空 | `confirmation_confirmation_date_sent_561a7d87`（Django 自动建） |
| `confirmation_key` | `confirmation_key` | `models.CharField(max_length=40)` | 非空 | `confirmation_confirmation_confirmation_key_c1ba29ff`（Django 自动建） |
| `expiry_date` | `expiry_date` | `models.DateTimeField` | — | `confirmation_confirmation_expiry_date_c6560e53`（Django 自动建） |
| `realm_id` | `realm` | `models.ForeignKey` | 外键 → `zerver_realm.id`（CASCADE） | `confirmation_confirmation_realm_id_80c5f350`（Django 自动建） |
| `type` | `type` | `models.PositiveSmallIntegerField` | 非空 | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`type`、`confirmation_key`。
- 索引 `confirmatio_content_80155a_idx`（名字由 Django 5.2 公式生成）：`content_type_id`、`object_id`。

## 来源

- [1] [oss] zulip/zulip（Apache-2.0）commit `a33a3a5` 的 `zerver/models/`、`analytics/models.py`、`confirmation/models.py`：各表的「来源」行给出模型类所在的文件与行号。表名、列名、索引与约束名的派生规则移植自 zulip 固定的 Django 5.2（`django/db/models/options.py`、`django/db/models/fields/related.py`、`django/db/models/indexes.py`、`django/db/backends/base/schema.py`、`django/db/backends/utils.py`）。
