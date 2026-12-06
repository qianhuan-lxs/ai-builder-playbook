# InvenTree 表结构：身份与权限域

> 表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/inventory-inventree.mjs` 从源码提取，不做概括。 [1]

> 基线：inventree/InvenTree @ commit 09fc2a3（master 只读快照，经 GitHub tarball 获取）。本文 `路径:行号` 相对快照内 `src/backend/InvenTree/` 目录，只对该 commit 有效 [1]。

本子域 5 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`，其余列与字段同名；写 `db_column=` 或 `Meta.db_table` 时以声明为准。
- **Django 字段**：模型类里的字段名。继承自 abstract 基类与 mixin（`InvenTreeMetadataMixin`、`BaseInvenTreeSetting`、`Order`、`PriceBreak` 等）的字段按继承顺序排在最前面；django-mptt 由 metaclass 注入的树列（level/lft/rght/tree_id/parent）排在本模型自己的列之后。
- **字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、max_digits 等，类内常量已展开）。主数据库 PostgreSQL 下列类型的映射（Django 5.2）：AutoField→serial、BigAutoField→bigserial、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、BigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、TextField→text、URLField→varchar(max_length)、UUIDField→uuid、JSONField→jsonb、DateTimeField→timestamp with time zone、DateField→date、DecimalField/RoundingDecimalField→numeric(max_digits, decimal_places)、GenericIPAddressField→inet、TreeForeignKey（django-mptt）随目标主键；InvenTree 自定义字段（InvenTreeURLField、InvenTreeQuantityField 等）的类型随其 Django 基类；MoneyField（djmoney）是 numeric 并自动生成 `<列>_currency` 币种列；BitField 不在本项目使用。
- **约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now_add`/`auto_now` 的列由 Django 在创建/保存时写入。`blank`、`validators`、`verbose_name` 只影响校验与展示，不进列清单。
- **索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`；ForeignKey 默认带单列索引，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`（摘要 = names_digest：对表名、列名、后缀做 MD5 取前缀）；`unique_together` 生成无名的唯一约束。复合、带条件、表达式索引在「索引明细」里展开列顺序与条件。

## users_owner

来源：`users/models.py:533-703`（模型 `Owner`），3 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `owner_type_id` | `owner_type` | `models.ForeignKey` | 外键 → `django_content_type.id`（CASCADE） | `users_owner_owner_type_id_b45ef20a`（Django 自动建） | — |
| `owner_id` | `owner_id` | `PositiveIntegerField` | — | — | — |

索引明细：

- 唯一约束 `unique_owner`：`owner_type_id`、`owner_id`。

关联字段（不建列）：

- `owner`（GenericForeignKey，不建列）

## users_ruleset

来源：`users/models.py:438-530`（模型 `RuleSet`），7 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `name` | `name` | `CharField(max_length=50, choices=RULESET_CHOICES)` | 非空 | — | Permission set |
| `group_id` | `group` | `models.ForeignKey` | 非空；外键 → `auth_group.id`（CASCADE） | `users_ruleset_group_id_3e9afdba`（Django 自动建） | Group |
| `can_view` | `can_view` | `BooleanField` | 非空；默认 `False` | — | Permission to view items |
| `can_add` | `can_add` | `BooleanField` | 非空；默认 `False` | — | Permission to add items |
| `can_change` | `can_change` | `BooleanField` | 非空；默认 `False` | — | Permissions to edit items |
| `can_delete` | `can_delete` | `BooleanField` | 非空；默认 `False` | — | Permission to delete items |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`name`、`'group'),`。

## users_apitoken

来源：`users/models.py:93-386`（模型 `ApiToken`），15 列。本表的列来自 ApiToken 自身声明加上抽象基类 rest_framework Token 的列（`created`）：`InvenTree/settings.py:345` 起的 INSTALLED_APPS 未包含 `rest_framework.authtoken`（Django 设置里也没有 AUTH_USER_MODEL，因此 user/revoked_by/issued_by 指向 `auth_user`），且 `users/migrations/0001_squashed_0015_alter_userprofile_type.py:164` 的 CreateModel 里没有 token_ptr、没有 bases。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `created` | `created` | `models.DateTimeField` | 非空；自动记录创建时间（auto_now_add） | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `key` | `key` | `CharField(max_length=100)` | 非空；唯一 | — | — |
| `hmac_digest` | `hmac_digest` | `CharField(max_length=200)` | — | — | — |
| `user_id` | `user` | `models.ForeignKey` | 非空；外键 → `auth_user.id`（CASCADE） | `users_apitoken_user_id_1feb0204`（Django 自动建） | — |
| `name` | `name` | `CharField(max_length=100)` | 非空 | — | Custom token name |
| `expiry` | `expiry` | `DateField` | 非空；默认 `default_token_expiry` | — | Token expiry date |
| `last_seen` | `last_seen` | `DateField` | — | — | Last time the token was used |
| `revoked` | `revoked` | `BooleanField` | 非空；默认 `False` | — | Token has been revoked |
| `revocation_reason` | `revocation_reason` | `TextField` | — | — | As entered by the user or action during revocation |
| `revoked_by_id` | `revoked_by` | `models.ForeignKey` | 外键 → `auth_user.id`（SET_NULL） | `users_apitoken_revoked_by_id_b5deb99d`（Django 自动建） | User who revoked the token |
| `issued_by_id` | `issued_by` | `models.ForeignKey` | 外键 → `auth_user.id`（SET_NULL） | `users_apitoken_issued_by_id_cfe3d932`（Django 自动建） | User who issued the token |
| `token_version` | `token_version` | `PositiveSmallIntegerField` | 非空；默认 `2` | — | Version of the API token |
| `pepper_id` | `pepper_id` | `CharField(max_length=100)` | — | — | Identifier for the pepper used in token hashing |

## users_userprofile

来源：`users/models.py:734-853`（模型 `UserProfile`），15 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `user_id` | `user` | `models.OneToOneField` | 非空；唯一；外键 → `auth_user.id`（CASCADE） | — | — |
| `language` | `language` | `CharField(max_length=10)` | — | — | Preferred language for the user |
| `theme` | `theme` | `JSONField` | — | — | Settings for the web UI as JSON - do not edit manually! |
| `widgets` | `widgets` | `JSONField` | — | — | Settings for the dashboard widgets as JSON - do not edit manually! |
| `displayname` | `displayname` | `CharField(max_length=255)` | — | — | Chosen display name for the user |
| `position` | `position` | `CharField(max_length=255)` | — | — | Main job title or position |
| `status` | `status` | `CharField(max_length=2000)` | — | — | User status message |
| `location` | `location` | `CharField(max_length=2000)` | — | — | User location information |
| `active` | `active` | `BooleanField` | 非空；默认 `True` | — | User is actively using the system |
| `contact` | `contact` | `CharField(max_length=255)` | — | — | Preferred contact information for the user |
| `type` | `type` | `CharField(max_length=10, choices=UserType.choices)` | 非空；默认 `UserType.INTERNAL` | — | Which type of user is this? |
| `organisation` | `organisation` | `CharField(max_length=255)` | — | — | Users primary organisation/affiliation |
| `primary_group_id` | `primary_group` | `models.ForeignKey` | 外键 → `auth_group.id`（SET_NULL） | `users_userprofile_primary_group_id_76d8b94e`（Django 自动建） | Primary group for the user |

## users_tipresult

来源：`users/models.py:866-935`（模型 `TipResult`），7 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `metadata` | `metadata` | `JSONField` | — | — | JSON metadata field, for use by external plugins |
| `user_id` | `user` | `models.ForeignKey` | 非空；外键 → `auth_user.id`（CASCADE） | `users_tipresult_user_id_3349dc23`（Django 自动建） | — |
| `tip_id` | `tip_id` | `CharField(max_length=255)` | 非空 | — | — |
| `shown` | `shown` | `BooleanField` | 非空；默认 `False` | — | Was this tip shown? |
| `finished` | `finished` | `BooleanField` | 非空；默认 `False` | — | Was this tip finished? |
| `updated` | `updated` | `DateTimeField` | 非空；自动更新时间（auto_now） | — | The last time this tip result was updated |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`user_id`、`tip_id`。

## 来源

- [1] [oss] inventree/InvenTree（MIT）commit `09fc2a3` 的 `src/backend/InvenTree/` 下各 app 的 `models.py` 与 `generic/models/`：各表的「来源」行给出模型类所在的文件与行号（路径相对 `src/backend/InvenTree/`，与全景、深读同一口径）。表名、列名、索引与约束名的派生规则移植自 InvenTree 固定的 Django 5.2（`django/db/models/options.py`、`django/db/models/fields/related.py`、`django/db/models/indexes.py`、`django/db/backends/base/schema.py`、`django/db/backends/utils.py`）。django-mptt（0.21.1）、djmoney、django-auditlog、rest-framework-token 注入的列与 django-auditlog Meta 里的索引，定义逐条对照本项目各 app 迁移文件的记录。
