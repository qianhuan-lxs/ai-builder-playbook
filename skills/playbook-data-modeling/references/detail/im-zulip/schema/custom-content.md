# Zulip 表结构：组织自定义内容

> 表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/im-zulip.mjs` 从源码提取，不做概括。 [1]

> 基线：zulip/zulip @ a33a3a5（快照经 GitHub tarball 获取，Apache-2.0）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 9 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`，其余列与字段同名；写 `db_column=` 或 `Meta.db_table` 时以声明为准。
- **Django 字段**：模型类里的字段名。继承自 abstract 基类（含 Django 自带的 `AbstractBaseUser` / `PermissionsMixin`）的字段按继承顺序排在最前面。
- **字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、choices 等，类内常量已展开成数值）。主数据库 PostgreSQL 下列类型的映射（Django 5.2，`django/db/backends/postgresql/base.py`）：AutoField→serial、BigAutoField→bigserial、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、PositiveBigIntegerField→bigint、BigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、EmailField→varchar(254)、URLField→varchar(max_length)、TextField→text、UUIDField→uuid、JSONField→jsonb、DateTimeField→timestamp with time zone、BinaryField→bytea、SearchVectorField→tsvector、BitField（django-bitfield）→bigint；外键列的类型随目标表的主键。
- **约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now=True` 的列在每次保存时由 Django 写入。`blank`、`validators`、`related_name` 只影响校验与查询，不进列清单。
- **索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`；ForeignKey 默认带单列索引，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`；没有写 name 的 Meta.index 的名字在 makemigrations 时生成并冻结进迁移文件，本清单以迁移记录为准；两种摘要都是 names_digest（对表名、列名、后缀依次做 MD5 取前缀）；`unique_together` 生成无名的唯一约束。复合、带条件、表达式索引在「索引明细」里展开列顺序与条件。

## zerver_customprofilefield

来源：`zerver/models/custom_profile_fields.py:62-192`（模型 `CustomProfileField`），11 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `realm_id` | `realm` | `models.ForeignKey` | 非空；外键 → `zerver_realm.id`（CASCADE） | `zerver_customprofilefield_realm_id_b0de0439`（Django 自动建） |
| `name` | `name` | `models.CharField(max_length=40)` | 非空 | — |
| `hint` | `hint` | `models.CharField(max_length=80)` | 非空；默认 `""` | — |
| `order` | `order` | `models.IntegerField` | 非空；默认 `0` | — |
| `display_in_profile_summary` | `display_in_profile_summary` | `models.BooleanField` | 非空；默认 `False` | — |
| `required` | `required` | `models.BooleanField` | 非空；默认 `False` | — |
| `use_for_user_matching` | `use_for_user_matching` | `models.BooleanField` | 非空；默认 `False`；默认 `False`（数据库层默认） | — |
| `editable_by_user` | `editable_by_user` | `models.BooleanField` | 非空；默认 `True`；默认 `True`（数据库层默认） | — |
| `field_type` | `field_type` | `models.PositiveSmallIntegerField(choices=FIELD_TYPE_CHOICES)` | 非空；默认 `SHORT_TEXT` | — |
| `field_data` | `field_data` | `models.TextField` | 非空；默认 `""` | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`realm_id`、`name`。

## zerver_customprofilefieldvalue

来源：`zerver/models/custom_profile_fields.py:199-210`（模型 `CustomProfileFieldValue`），5 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `user_profile_id` | `user_profile` | `models.ForeignKey` | 非空；外键 → `zerver_userprofile.id`（CASCADE） | `zerver_customprofilefieldvalue_user_profile_id_24d4820f`（Django 自动建） |
| `field_id` | `field` | `models.ForeignKey` | 非空；外键 → `zerver_customprofilefield.id`（CASCADE） | `zerver_customprofilefieldvalue_field_id_00409129`（Django 自动建） |
| `value` | `value` | `models.TextField` | 非空 | — |
| `rendered_value` | `rendered_value` | `models.TextField` | — | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`user_profile_id`、`field_id`。

## zerver_realmemoji

来源：`zerver/models/realm_emoji.py:27-67`（模型 `RealmEmoji`），7 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `author_id` | `author` | `models.ForeignKey` | 非空；外键 → `zerver_userprofile.id`（CASCADE） | `zerver_realmemoji_author_id_8a97bf3a`（Django 自动建） |
| `realm_id` | `realm` | `models.ForeignKey` | 非空；外键 → `zerver_realm.id`（CASCADE） | `zerver_realmemoji_realm_id_2cd3dbd2`（Django 自动建） |
| `name` | `name` | `models.TextField` | 非空 | — |
| `file_name` | `file_name` | `models.TextField` | — | `zerver_realmemoji_file_name_90ccc2f4`（Django 自动建） |
| `is_animated` | `is_animated` | `models.BooleanField` | 非空；默认 `False` | — |
| `deactivated` | `deactivated` | `models.BooleanField` | 非空；默认 `False` | — |

索引明细：

- 唯一约束 `unique_realm_emoji_when_false_deactivated`：`realm_id`、`name`；条件 `Q(deactivated=False)`。

## zerver_realmfilter

来源：`zerver/models/linkifiers.py:90-206`（模型 `RealmFilter`），8 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `realm_id` | `realm` | `models.ForeignKey` | 非空；外键 → `zerver_realm.id`（CASCADE） | `zerver_realmfilter_realm_id_7ea85a40`（Django 自动建） |
| `pattern` | `pattern` | `models.TextField` | 非空 | — |
| `url_template` | `url_template` | `models.TextField` | 非空 | — |
| `example_input` | `example_input` | `models.TextField` | — | — |
| `reverse_template` | `reverse_template` | `models.TextField` | — | — |
| `alternative_url_templates` | `alternative_url_templates` | `models.JSONField` | 非空；默认 `list` | — |
| `order` | `order` | `models.IntegerField` | 非空；默认 `0` | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`realm_id`、`pattern`。

## zerver_realmplayground

来源：`zerver/models/realm_playgrounds.py:16-79`（模型 `RealmPlayground`），5 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `realm_id` | `realm` | `models.ForeignKey` | 非空；外键 → `zerver_realm.id`（CASCADE） | `zerver_realmplayground_realm_id_094eff63`（Django 自动建） |
| `url_template` | `url_template` | `models.TextField` | 非空 | — |
| `name` | `name` | `models.TextField` | 非空 | `zerver_realmplayground_name_018f9229`（Django 自动建） |
| `pygments_language` | `pygments_language` | `models.CharField(max_length=40)` | 非空 | `zerver_realmplayground_pygments_language_56f2a2b1`（Django 自动建） |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`realm_id`、`pygments_language`、`"name"),`。

## zerver_alertword

来源：`zerver/models/alert_words.py:14-25`（模型 `AlertWord`），4 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `realm_id` | `realm` | `models.ForeignKey` | 非空；外键 → `zerver_realm.id`（CASCADE） | `zerver_alertword_realm_id_feaa54a2`（Django 自动建） |
| `user_profile_id` | `user_profile` | `models.ForeignKey` | 非空；外键 → `zerver_userprofile.id`（CASCADE） | `zerver_alertword_user_profile_id_03150ab2`（Django 自动建） |
| `word` | `word` | `models.TextField` | 非空 | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`user_profile_id`、`word`。

## zerver_savedsnippet

来源：`zerver/models/saved_snippets.py:11-26`（模型 `SavedSnippet`），6 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `realm_id` | `realm` | `models.ForeignKey` | 非空；外键 → `zerver_realm.id`（CASCADE） | `zerver_savedsnippet_realm_id_c97e4aee`（Django 自动建） |
| `user_profile_id` | `user_profile` | `models.ForeignKey` | 非空；外键 → `zerver_userprofile.id`（CASCADE） | `zerver_savedsnippet_user_profile_id_43f0d808`（Django 自动建） |
| `title` | `title` | `models.TextField(max_length=60)` | 非空 | — |
| `content` | `content` | `models.TextField(max_length=settings.MAX_MESSAGE_LENGTH)` | 非空 | — |
| `date_created` | `date_created` | `models.DateTimeField` | 非空；默认 `timezone_now` | — |

## zerver_navigationview

来源：`zerver/models/navigation_views.py:7-27`（模型 `NavigationView`），5 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `user_id` | `user` | `models.ForeignKey` | 非空；外键 → `zerver_userprofile.id`（CASCADE） | `zerver_navigationview_user_id_0e83ad98`（Django 自动建） |
| `fragment` | `fragment` | `models.TextField` | 非空 | — |
| `is_pinned` | `is_pinned` | `models.BooleanField` | 非空；默认 `False` | — |
| `name` | `name` | `models.TextField` | — | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`user_id`、`fragment`。

## zerver_onboardingstep

来源：`zerver/models/onboarding_steps.py:8-14`（模型 `OnboardingStep`），4 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `id` | `models.BigAutoField(primary_key=True)` | 主键；自增 | — |
| `user_id` | `user` | `models.ForeignKey` | 非空；外键 → `zerver_userprofile.id`（CASCADE） | `zerver_onboardingstep_user_id_3ced3a3a`（Django 自动建） |
| `onboarding_step` | `onboarding_step` | `models.CharField(max_length=40)` | 非空 | — |
| `timestamp` | `timestamp` | `models.DateTimeField` | 非空；默认 `timezone_now` | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`user_id`、`onboarding_step`。

## 来源

- [1] [oss] zulip/zulip（Apache-2.0）commit `a33a3a5` 的 `zerver/models/`、`analytics/models.py`、`confirmation/models.py`：各表的「来源」行给出模型类所在的文件与行号。表名、列名、索引与约束名的派生规则移植自 zulip 固定的 Django 5.2（`django/db/models/options.py`、`django/db/models/fields/related.py`、`django/db/models/indexes.py`、`django/db/backends/base/schema.py`、`django/db/backends/utils.py`）。
