# Saleor 表结构：账户

> 表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/ecommerce-saleor.mjs` 从源码提取，不做概括。 [1]

> 基线：saleor/saleor @ `f2f4d44`（BSD-3-Clause，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 8 张表。读法与取舍见 [account-integration](../account-integration.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`（`db_column=` 可覆盖），其余列与字段同名。小节标题与全景「表」列都是数据库表名 `app_模型类名小写`（本项目没有 `Meta.db_table` 覆盖；多表继承的 `CustomPeriodicTask` 是自己的表 `schedulers_customperiodictask`，父表字段不复制）；模型类名见「来源」行与全景「用途」列。
- **Django 字段**：模型类里的字段名。继承自抽象基类的列按 bases 声明顺序排在自有列之前（`ModelWithMetadata` 的两列 metadata、`SortableModel` 的 sort_order、`Job`、`PublishableModel`、`ModelWithExternalReference`、`SeoModel`、`Translation`、`BaseDiscount`、django.contrib.auth 的 `AbstractBaseUser`/`PermissionsMixin`）；django-mptt 在类构造完成后追加 `lft`/`rght`/`tree_id`/`level` 四列，排在最后；多表继承只贡献父链列（如 `CustomPeriodicTask.periodictask_ptr_id`）。
- **字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、max_digits、decimal_places、choices、ArrayField 的 base_field/size、MeasurementField 的度量类与 unit_choices）。主数据库 PostgreSQL 下列类型的映射（Django 5.2，`django/db/backends/postgresql/base.py`）：AutoField→integer、BigAutoField→bigint（均以 identity 列自增）、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、BigIntegerField/PositiveBigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、SlugField→varchar(max_length)、EmailField→varchar(254)、URLField→varchar(max_length)、TextField→text、UUIDField→uuid、JSONField/SanitizedJSONField→jsonb、DateTimeField→timestamp with time zone、DateField→date、DurationField→interval、DecimalField→numeric(max_digits, decimal_places)、FloatField 与 MeasurementField（django-measurement 3.2.4，FloatField 子类，按度量标准单位存值）→double precision、ArrayField（django.contrib.postgres）→按 base_field 的数组类型、SearchVectorField→tsvector、CountryField（django-countries）→varchar(max_length)，单国默认 max_length=2，`multiple=True` 的多国字段是逗号分隔的 varchar（如 ShippingZone.countries 的 max_length=749）、ImageField/FileField→varchar(100)、GenericIPAddressField→inet、PossiblePhoneNumberField（django-phonenumber-field 的 PhoneNumberField 子类）→varchar(128)；外键列的类型随目标表的主键。
- **约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now`/`auto_now_add` 的列由 Django 在保存时写入。字段上的 `help_text` 进「说明」列。
- **索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`，抽象基类里的 `%(class)s` 占位按模型类名小写展开（如 `product_p_meta_idx`）；外键默认带单列索引，字段级 `db_index=True` 亦然，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`（摘要 names_digest 是对表名、列名依次拼接做 MD5 取前缀，已用本项目迁移 RunSQL 里记录的 6 个旧索引名核对）；没写 name 的 `Meta.indexes` 的名字以迁移文件里冻结的生成名为准，找不到才退回 5.2 的公式；`unique_together` 是无名的唯一约束。复合、带条件、表达式索引与 opclasses 在「索引明细」展开。

## account_user

来源：`saleor/account/models.py:169-374`（模型 `User`），28 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `is_superuser` | `is_superuser` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `private_metadata` | `private_metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `user_p_meta_idx`（GIN） `user_p_meta_jsonb_path_idx`（GIN） | — |
| `metadata` | `metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `user_meta_idx`（GIN） | — |
| `password` | `password` | `models.CharField(max_length=128)` | 非空 | — | — |
| `last_login` | `last_login` | `models.DateTimeField` | — | — | — |
| `external_reference` | `external_reference` | `models.CharField(max_length=250)` | 唯一 | — | — |
| `email` | `email` | `models.EmailField` | 非空；唯一 | `order_user_search_gin`（复合，GIN） `user_email_idx` | — |
| `first_name` | `first_name` | `models.CharField(max_length=256)` | 非空 | `order_user_search_gin`（复合，GIN） `first_name_gin`（GIN） | — |
| `last_name` | `last_name` | `models.CharField(max_length=256)` | 非空 | `order_user_search_gin`（复合，GIN） `last_name_gin`（GIN） | — |
| `is_staff` | `is_staff` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `is_active` | `is_active` | `models.BooleanField` | 非空；默认 `True` | — | — |
| `is_confirmed` | `is_confirmed` | `models.BooleanField` | 非空；默认 `True` | — | — |
| `last_confirm_email_request` | `last_confirm_email_request` | `models.DateTimeField` | — | — | — |
| `note` | `note` | `models.TextField` | — | — | — |
| `date_joined` | `date_joined` | `models.DateTimeField` | 非空；默认 `timezone.now` | `user_date_joined_idx` | — |
| `updated_at` | `updated_at` | `models.DateTimeField` | 非空；每次保存写入当前时间（auto_now） | `account_user_updated_at_d33bcfd6`（Django 自动建） | — |
| `last_password_reset_request` | `last_password_reset_request` | `models.DateTimeField` | — | — | — |
| `default_shipping_address_id` | `default_shipping_address` | `models.ForeignKey` | 外键 → `account_address.id`（SET_NULL） | `account_user_default_shipping_address_id_56587ebd`（Django 自动建） | — |
| `default_billing_address_id` | `default_billing_address` | `models.ForeignKey` | 外键 → `account_address.id`（SET_NULL） | `account_user_default_billing_address_id_ad9e6195`（Django 自动建） | — |
| `avatar` | `avatar` | `models.ImageField` | — | — | — |
| `jwt_token_key` | `jwt_token_key` | `models.CharField(max_length=12)` | 非空；默认 `partial(get_random_string, length=12)` | — | — |
| `language_code` | `language_code` | `models.CharField(max_length=35, choices=settings.LANGUAGES)` | 非空；默认 `settings.LANGUAGE_CODE` | — | — |
| `search_vector` | `search_vector` | `models.SearchVectorField` | — | `user_tsearch`（GIN） | — |
| `search_document` | `search_document` | `models.TextField` | 非空；默认 `""` | `user_search_gin`（GIN） | — |
| `uuid` | `uuid` | `models.UUIDField` | 非空；唯一；默认 `uuid4` | — | — |
| `customer_type_id` | `customer_type` | `models.ForeignKey` | 外键 → `account_customertype.id`（PROTECT） | `user_customer_type_idx` | — |
| `number_of_orders` | `number_of_orders` | `models.PositiveIntegerField` | 非空；默认 `0`；默认 `0`（数据库层默认） | `user_number_of_orders_idx` | — |

索引明细：

- 索引 `user_p_meta_idx`（GIN）：`private_metadata`。
- 索引 `user_meta_idx`（GIN）：`metadata`。
- 索引 `order_user_search_gin`（GIN）；opclasses=["gin_trgm_ops"] * 3：`email`、`first_name`、`last_name`。
- 索引 `user_search_gin`（GIN）；opclasses=["gin_trgm_ops"]：`search_document`。
- 索引 `user_tsearch`（GIN）：`search_vector`。
- 索引 `user_p_meta_jsonb_path_idx`（GIN）；opclasses=["jsonb_path_ops"]：`private_metadata`。
- 索引 `first_name_gin`（GIN）；opclasses=["gin_trgm_ops"]：`first_name`。
- 索引 `last_name_gin`（GIN）；opclasses=["gin_trgm_ops"]：`last_name`。
- 索引 `user_date_joined_idx`（B-tree）：`date_joined`。
- 索引 `user_customer_type_idx`（B-tree）：`customer_type_id`。
- 索引 `user_email_idx`（B-tree）：`email`。
- 索引 `user_number_of_orders_idx`（B-tree）：`number_of_orders`。

关联字段（不建列）：

- `groups` → `account_group`，自动中间表 `account_user_groups`（`user_id`、`group_id`）（来自 PermissionsMixin）
- `user_permissions` → `permission_permission`，自动中间表 `account_user_user_permissions`（`user_id`、`permission_id`）（来自 PermissionsMixin）
- `addresses` → `account_address`，自动中间表 `account_user_addresses`（`user_id`、`address_id`）

## account_address

来源：`saleor/account/models.py:63-129`（模型 `Address`），15 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `private_metadata` | `private_metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `address_p_meta_idx`（GIN） | — |
| `metadata` | `metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `address_meta_idx`（GIN） | — |
| `first_name` | `first_name` | `models.CharField(max_length=256)` | 非空 | `address_search_gin`（复合，GIN） | — |
| `last_name` | `last_name` | `models.CharField(max_length=256)` | 非空 | `address_search_gin`（复合，GIN） | — |
| `company_name` | `company_name` | `models.CharField(max_length=256)` | 非空 | `warehouse_address_search_gin`（复合，GIN） | — |
| `street_address_1` | `street_address_1` | `models.CharField(max_length=256)` | 非空 | `warehouse_address_search_gin`（复合，GIN） | — |
| `street_address_2` | `street_address_2` | `models.CharField(max_length=256)` | 非空 | `warehouse_address_search_gin`（复合，GIN） | — |
| `city` | `city` | `models.CharField(max_length=256)` | 非空 | `address_search_gin`（复合，GIN） `warehouse_address_search_gin`（复合，GIN） | — |
| `city_area` | `city_area` | `models.CharField(max_length=128)` | 非空 | — | — |
| `postal_code` | `postal_code` | `models.CharField(max_length=20)` | 非空 | `warehouse_address_search_gin`（复合，GIN） | — |
| `country` | `country` | `models.CountryField` | 非空 | `address_search_gin`（复合，GIN） `address_country_idx` | — |
| `country_area` | `country_area` | `models.CharField(max_length=128)` | 非空 | — | — |
| `phone` | `phone` | `models.PossiblePhoneNumberField` | 非空；默认 `""` | `account_address_phone_7966e995`（Django 自动建） `warehouse_address_search_gin`（复合，GIN） | — |
| `validation_skipped` | `validation_skipped` | `models.BooleanField` | 非空；默认 `False` | — | — |

索引明细：

- 索引 `address_p_meta_idx`（GIN）：`private_metadata`。
- 索引 `address_meta_idx`（GIN）：`metadata`。
- 索引 `address_search_gin`（GIN）；opclasses=["gin_trgm_ops"] * 4：`first_name`、`last_name`、`city`、`country`。
- 索引 `warehouse_address_search_gin`（GIN）；opclasses=["gin_trgm_ops"] * 6：`company_name`、`street_address_1`、`street_address_2`、`city`、`postal_code`、`phone`。
- 索引 `address_country_idx`（B-tree）：`country`。

## account_customerevent

来源：`saleor/account/models.py:392-413`（模型 `CustomerEvent`），7 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `date` | `date` | `models.DateTimeField` | 非空；默认 `timezone.now` | — | — |
| `type` | `type` | `models.CharField(max_length=255, choices=[ (type_name.upper(), type_name) for type_name, _ in CustomerEvents.CHOICES ])` | 非空 | — | — |
| `order_id` | `order` | `models.ForeignKey` | 外键 → `order_order.id`（SET_NULL） | `account_customerevent_order_id_2d6e2d20`（Django 自动建） | — |
| `parameters` | `parameters` | `models.JSONField` | 非空；默认 `dict` | — | — |
| `user_id` | `user` | `models.ForeignKey` | 外键 → `account_user.id`（CASCADE） | `account_customerevent_user_id_b3d6ec36`（Django 自动建） | — |
| `app_id` | `app` | `models.ForeignKey` | 外键 → `app_app.id`（SET_NULL） | `account_customerevent_app_id_b022b4d7`（Django 自动建） | — |

## account_customernote

来源：`saleor/account/models.py:377-389`（模型 `CustomerNote`），6 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `user_id` | `user` | `models.ForeignKey` | 外键 → `account_user.id`（SET_NULL） | `account_customernote_user_id_b10a6c14`（Django 自动建） | — |
| `date` | `date` | `models.DateTimeField` | 非空；记录创建时间（auto_now_add） | `account_customernote_date_231c3474`（Django 自动建） | — |
| `content` | `content` | `models.TextField` | 非空 | — | — |
| `is_public` | `is_public` | `models.BooleanField` | 非空；默认 `True` | — | — |
| `customer_id` | `customer` | `models.ForeignKey` | 非空；外键 → `account_user.id`（CASCADE） | `account_customernote_customer_id_ec50cbf6`（Django 自动建） | — |

## account_customertype

来源：`saleor/account/models.py:144-166`（模型 `CustomerType`），6 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `private_metadata` | `private_metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `customertype_p_meta_idx`（GIN） | — |
| `metadata` | `metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `customertype_meta_idx`（GIN） | — |
| `name` | `name` | `models.CharField(max_length=250)` | 非空 | — | — |
| `slug` | `slug` | `models.SlugField(max_length=255)` | 非空；唯一 | — | — |
| `is_default` | `is_default` | `models.BooleanField` | 非空；默认 `False` | — | — |

索引明细：

- 唯一约束 `unique_default_customer_type`：`is_default`；条件 `Q(is_default=True)`。
- 索引 `customertype_p_meta_idx`（GIN）：`private_metadata`。
- 索引 `customertype_meta_idx`（GIN）：`metadata`。

## account_group

来源：`saleor/account/models.py:443-481`（模型 `Group`），3 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `name` | `name` | `models.CharField(max_length=150)` | 非空；唯一 | — | — |
| `restricted_access_to_channels` | `restricted_access_to_channels` | `models.BooleanField` | 非空；默认 `False` | — | — |

关联字段（不建列）：

- `permissions` → `permission_permission`，自动中间表 `account_group_permissions`（`group_id`、`permission_id`）
- `channels` → `channel_channel`，自动中间表 `account_group_channels`（`group_id`、`channel_id`）

## account_staffnotificationrecipient

来源：`saleor/account/models.py:416-431`（模型 `StaffNotificationRecipient`），4 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `user_id` | `user` | `models.OneToOneField` | 唯一；外键 → `account_user.id`（CASCADE） | — | — |
| `staff_email` | `staff_email` | `models.EmailField` | 唯一 | — | — |
| `active` | `active` | `models.BooleanField` | 非空；默认 `True` | — | — |

## plugins_emailtemplate

来源：`saleor/plugins/models.py:27-35`（模型 `EmailTemplate`），4 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `plugin_configuration_id` | `plugin_configuration` | `models.ForeignKey` | 非空；外键 → `plugins_pluginconfiguration.id`（CASCADE） | `plugins_emailtemplate_plugin_configuration_id_9abac2f2`（Django 自动建） | — |
| `name` | `name` | `models.CharField(max_length=255)` | 非空 | — | — |
| `value` | `value` | `models.TextField` | 非空 | — | — |

## 来源

- [1] [oss] saleor/saleor（BSD-3-Clause）commit `f2f4d44` 的 `saleor/<app>/models.py` 与 `saleor/attribute/models/`（schema 按 Django app 分包）：各表的「来源」行给出模型类所在的文件与行号。表名、列名、索引与约束名的派生规则移植自 Saleor 固定的 Django 5.2（`django/db/models/options.py`、`django/db/models/fields/related.py`、`django/db/models/indexes.py`、`django/db/backends/base/schema.py`、`django/db/backends/utils.py` 的 names_digest），django-mptt 与 django_celery_beat 的派生列按其源码和本项目迁移记录（`saleor/<app>/migrations/`）核对。
