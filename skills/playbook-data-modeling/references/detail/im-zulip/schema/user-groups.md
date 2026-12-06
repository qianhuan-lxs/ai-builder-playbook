# Zulip 表结构：用户组与权限

> 表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/im-zulip.mjs` 从源码提取，不做概括。 [1]

> 基线：zulip/zulip @ a33a3a5（快照经 GitHub tarball 获取，Apache-2.0）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 4 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`，其余列与字段同名；写 `db_column=` 或 `Meta.db_table` 时以声明为准。
- **Django 字段**：模型类里的字段名。继承自 abstract 基类（含 Django 自带的 `AbstractBaseUser` / `PermissionsMixin`）的字段按继承顺序排在最前面。
- **字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、choices 等，类内常量已展开成数值）。主数据库 PostgreSQL 下列类型的映射（Django 5.2，`django/db/backends/postgresql/base.py`）：AutoField→serial、BigAutoField→bigserial、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、PositiveBigIntegerField→bigint、BigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、EmailField→varchar(254)、URLField→varchar(max_length)、TextField→text、UUIDField→uuid、JSONField→jsonb、DateTimeField→timestamp with time zone、BinaryField→bytea、SearchVectorField→tsvector、BitField（django-bitfield）→bigint；外键列的类型随目标表的主键。
- **约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now=True` 的列在每次保存时由 Django 写入。`blank`、`validators`、`related_name` 只影响校验与查询，不进列清单。
- **索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`；ForeignKey 默认带单列索引，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`；没有写 name 的 Meta.index 的名字在 makemigrations 时生成并冻结进迁移文件，本清单以迁移记录为准；两种摘要都是 names_digest（对表名、列名、后缀依次做 MD5 取前缀）；`unique_together` 生成无名的唯一约束。复合、带条件、表达式索引在「索引明细」里展开列顺序与条件。

## zerver_usergroup

来源：`zerver/models/groups.py:33-44`（模型 `UserGroup`），2 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `realm_id` | `realm` | `models.ForeignKey` | 非空；外键 → `zerver_realm.id`（CASCADE） | `zerver_usergroup_realm_id_8b78d3b3`（Django 自动建） |

关联字段（不建列）：

- `direct_members` → `zerver_userprofile`，through `zerver_usergroupmembership`
- `direct_subgroups` → `zerver_namedusergroup`，through `zerver_groupgroupmembership`

## zerver_namedusergroup

来源：`zerver/models/groups.py:47-163`（模型 `NamedUserGroup`），14 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `usergroup_ptr_id` | `usergroup_ptr` | `models.OneToOneField` | 主键；外键 → `zerver_usergroup.id`（CASCADE） | — |
| `name` | `name` | `models.CharField(max_length=100)` | 非空 | — |
| `description` | `description` | `models.TextField` | 非空；默认 `""` | — |
| `date_created` | `date_created` | `models.DateTimeField` | 默认 `timezone_now` | — |
| `creator_id` | `creator` | `models.ForeignKey` | 外键 → `zerver_userprofile.id`（SET_NULL） | `zerver_namedusergroup_creator_id_c8fde7ca`（Django 自动建） |
| `is_system_group` | `is_system_group` | `models.BooleanField` | 非空；默认 `False` | — |
| `can_add_members_group_id` | `can_add_members_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_namedusergroup_can_add_members_group_id_0767fb27`（Django 自动建） |
| `can_join_group_id` | `can_join_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_namedusergroup_can_join_group_id_bf53b7e9`（Django 自动建） |
| `can_leave_group_id` | `can_leave_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_namedusergroup_can_leave_group_id_389c15f4`（Django 自动建） |
| `can_manage_group_id` | `can_manage_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_namedusergroup_can_manage_group_id_32c7cdf2`（Django 自动建） |
| `can_mention_group_id` | `can_mention_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_namedusergroup_can_mention_group_id_39bf278e`（Django 自动建） |
| `can_remove_members_group_id` | `can_remove_members_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（RESTRICT） | `zerver_namedusergroup_can_remove_members_group_id_28ef9252`（Django 自动建） |
| `realm_id` | `realm_for_sharding` | `models.ForeignKey` | 非空；外键 → `zerver_realm.id`（CASCADE） | `zerver_namedusergroup_realm_id_f1b966ff`（Django 自动建） |
| `deactivated` | `deactivated` | `models.BooleanField` | 非空；默认 `False`；默认 `False`（数据库层默认） | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`realm_id`、`"name"),`。

## zerver_usergroupmembership

来源：`zerver/models/groups.py:166-171`（模型 `UserGroupMembership`），3 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `user_group_id` | `user_group` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（CASCADE） | `zerver_usergroupmembership_user_group_id_7722d5a1`（Django 自动建） |
| `user_profile_id` | `user_profile` | `models.ForeignKey` | 非空；外键 → `zerver_userprofile.id`（CASCADE） | `zerver_usergroupmembership_user_profile_id_6aa688e2`（Django 自动建） |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`user_group_id`、`"user_profile"),`。

## zerver_groupgroupmembership

来源：`zerver/models/groups.py:174-183`（模型 `GroupGroupMembership`），3 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `supergroup_id` | `supergroup` | `models.ForeignKey` | 非空；外键 → `zerver_usergroup.id`（CASCADE） | `zerver_groupgroupmembership_supergroup_id_3874b6ef`（Django 自动建） |
| `subgroup_id` | `subgroup` | `models.ForeignKey` | 非空；外键 → `zerver_namedusergroup.usergroup_ptr_id`（CASCADE） | `zerver_groupgroupmembership_subgroup_id_3ec521bb`（Django 自动建） |

索引明细：

- 唯一约束 `zerver_groupgroupmembership_uniq`：`supergroup_id`、`subgroup_id`。

## 来源

- [1] [oss] zulip/zulip（Apache-2.0）commit `a33a3a5` 的 `zerver/models/`、`analytics/models.py`、`confirmation/models.py`：各表的「来源」行给出模型类所在的文件与行号。表名、列名、索引与约束名的派生规则移植自 zulip 固定的 Django 5.2（`django/db/models/options.py`、`django/db/models/fields/related.py`、`django/db/models/indexes.py`、`django/db/backends/base/schema.py`、`django/db/backends/utils.py`）。
