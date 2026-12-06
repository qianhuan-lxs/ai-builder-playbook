# Saleor 表结构：站点与杂项

> 表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/ecommerce-saleor.mjs` 从源码提取，不做概括。 [1]

> 基线：saleor/saleor @ `f2f4d44`（BSD-3-Clause，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 4 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`（`db_column=` 可覆盖），其余列与字段同名。小节标题与全景「表」列都是数据库表名 `app_模型类名小写`（本项目没有 `Meta.db_table` 覆盖；多表继承的 `CustomPeriodicTask` 是自己的表 `schedulers_customperiodictask`，父表字段不复制）；模型类名见「来源」行与全景「用途」列。
- **Django 字段**：模型类里的字段名。继承自抽象基类的列按 bases 声明顺序排在自有列之前（`ModelWithMetadata` 的两列 metadata、`SortableModel` 的 sort_order、`Job`、`PublishableModel`、`ModelWithExternalReference`、`SeoModel`、`Translation`、`BaseDiscount`、django.contrib.auth 的 `AbstractBaseUser`/`PermissionsMixin`）；django-mptt 在类构造完成后追加 `lft`/`rght`/`tree_id`/`level` 四列，排在最后；多表继承只贡献父链列（如 `CustomPeriodicTask.periodictask_ptr_id`）。
- **字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、max_digits、decimal_places、choices、ArrayField 的 base_field/size、MeasurementField 的度量类与 unit_choices）。主数据库 PostgreSQL 下列类型的映射（Django 5.2，`django/db/backends/postgresql/base.py`）：AutoField→integer、BigAutoField→bigint（均以 identity 列自增）、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、BigIntegerField/PositiveBigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、SlugField→varchar(max_length)、EmailField→varchar(254)、URLField→varchar(max_length)、TextField→text、UUIDField→uuid、JSONField/SanitizedJSONField→jsonb、DateTimeField→timestamp with time zone、DateField→date、DurationField→interval、DecimalField→numeric(max_digits, decimal_places)、FloatField 与 MeasurementField（django-measurement 3.2.4，FloatField 子类，按度量标准单位存值）→double precision、ArrayField（django.contrib.postgres）→按 base_field 的数组类型、SearchVectorField→tsvector、CountryField（django-countries）→varchar(max_length)，单国默认 max_length=2，`multiple=True` 的多国字段是逗号分隔的 varchar（如 ShippingZone.countries 的 max_length=749）、ImageField/FileField→varchar(100)、GenericIPAddressField→inet、PossiblePhoneNumberField（django-phonenumber-field 的 PhoneNumberField 子类）→varchar(128)；外键列的类型随目标表的主键。
- **约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now`/`auto_now_add` 的列由 Django 在保存时写入。字段上的 `help_text` 进「说明」列。
- **索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`，抽象基类里的 `%(class)s` 占位按模型类名小写展开（如 `product_p_meta_idx`）；外键默认带单列索引，字段级 `db_index=True` 亦然，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`（摘要 names_digest 是对表名、列名依次拼接做 MD5 取前缀，已用本项目迁移 RunSQL 里记录的 6 个旧索引名核对）；没写 name 的 `Meta.indexes` 的名字以迁移文件里冻结的生成名为准，找不到才退回 5.2 的公式；`unique_together` 是无名的唯一约束。复合、带条件、表达式索引与 opclasses 在「索引明细」展开。

## site_sitesettings

来源：`saleor/site/models.py:38-190`（模型 `SiteSettings`），37 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `private_metadata` | `private_metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | — | — |
| `metadata` | `metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | — | — |
| `site_id` | `site` | `models.OneToOneField` | 非空；唯一；外键 → `django_site.id`（CASCADE） | — | — |
| `header_text` | `header_text` | `models.CharField(max_length=200)` | 非空 | — | — |
| `description` | `description` | `models.CharField(max_length=500)` | 非空 | — | — |
| `top_menu_id` | `top_menu` | `models.ForeignKey` | 外键 → `menu_menu.id`（SET_NULL） | `site_sitesettings_top_menu_id_ab6f8c46`（Django 自动建） | — |
| `bottom_menu_id` | `bottom_menu` | `models.ForeignKey` | 外键 → `menu_menu.id`（SET_NULL） | `site_sitesettings_bottom_menu_id_e2a78098`（Django 自动建） | — |
| `track_inventory_by_default` | `track_inventory_by_default` | `models.BooleanField` | 非空；默认 `True` | — | — |
| `default_weight_unit` | `default_weight_unit` | `models.CharField(max_length=30, choices=WeightUnits.CHOICES)` | 非空；默认 `WeightUnits.KG` | — | — |
| `company_address_id` | `company_address` | `models.ForeignKey` | 外键 → `account_address.id`（SET_NULL） | `site_sitesettings_company_address_id_f0825427`（Django 自动建） | — |
| `default_mail_sender_name` | `default_mail_sender_name` | `models.CharField(max_length=settings.DEFAULT_MAX_EMAIL_DISPLAY_NAME_LENGTH)` | 非空；默认 `""` | — | — |
| `default_mail_sender_address` | `default_mail_sender_address` | `models.EmailField` | — | — | — |
| `enable_account_confirmation_by_email` | `enable_account_confirmation_by_email` | `models.BooleanField` | 非空；默认 `True` | — | — |
| `allow_login_without_confirmation` | `allow_login_without_confirmation` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `password_login_mode` | `password_login_mode` | `models.CharField(max_length=32, choices=PasswordLoginMode.CHOICES)` | 非空；默认 `PasswordLoginMode.ENABLED`；默认 `PasswordLoginMode.ENABLED`（数据库层默认） | — | — |
| `customer_set_password_url` | `customer_set_password_url` | `models.CharField(max_length=255)` | — | — | — |
| `fulfillment_auto_approve` | `fulfillment_auto_approve` | `models.BooleanField` | 非空；默认 `True` | — | — |
| `fulfillment_allow_unpaid` | `fulfillment_allow_unpaid` | `models.BooleanField` | 非空；默认 `True` | — | — |
| `allow_storefront_traffic` | `allow_storefront_traffic` | `models.BooleanField` | 非空；默认 `True`；默认 `True`（数据库层默认） | — | — |
| `preserve_all_address_fields` | `preserve_all_address_fields` | `models.BooleanField` | 非空；默认 `False`；默认 `False`（数据库层默认） | — | — |
| `reserve_stock_duration_anonymous_user` | `reserve_stock_duration_anonymous_user` | `models.IntegerField` | — | — | — |
| `reserve_stock_duration_authenticated_user` | `reserve_stock_duration_authenticated_user` | `models.IntegerField` | — | — | — |
| `limit_quantity_per_checkout` | `limit_quantity_per_checkout` | `models.IntegerField` | 默认 `DEFAULT_LIMIT_QUANTITY_PER_CHECKOUT` | — | — |
| `gift_card_expiry_type` | `gift_card_expiry_type` | `models.CharField(max_length=32, choices=GiftCardSettingsExpiryType.CHOICES)` | 非空；默认 `GiftCardSettingsExpiryType.NEVER_EXPIRE` | — | — |
| `gift_card_expiry_period_type` | `gift_card_expiry_period_type` | `models.CharField(max_length=32, choices=TimePeriodType.CHOICES)` | — | — | — |
| `gift_card_expiry_period` | `gift_card_expiry_period` | `models.PositiveIntegerField` | — | — | — |
| `refund_reason_reference_type_id` | `refund_reason_reference_type` | `models.ForeignKey` | 外键 → `page_pagetype.id`（SET_NULL） | `site_sitesettings_refund_reason_reference_type_id_c22ffe53`（Django 自动建） | — |
| `return_reason_reference_type_id` | `return_reason_reference_type` | `models.ForeignKey` | 外键 → `page_pagetype.id`（SET_NULL） | `site_sitesettings_return_reason_reference_type_id_4a063179`（Django 自动建） | — |
| `instance_id` | `instance_id` | `models.UUIDField` | 默认 `uuid.uuid4` | — | — |
| `usage_telemetry_reported_at` | `usage_telemetry_reported_at` | `models.DateTimeField` | — | — | — |
| `charge_taxes_on_shipping` | `charge_taxes_on_shipping` | `models.BooleanField` | 非空；默认 `True` | — | — |
| `include_taxes_in_prices` | `include_taxes_in_prices` | `models.BooleanField` | 非空；默认 `True` | — | — |
| `display_gross_prices` | `display_gross_prices` | `models.BooleanField` | 非空；默认 `True` | — | — |
| `use_legacy_update_webhook_emission` | `use_legacy_update_webhook_emission` | `models.BooleanField` | 非空；默认 `False`；默认 `True`（数据库层默认） | — | When enabled, update webhooks (e.g. `customerUpdated`,`productVariantUpdated`) are sent even when only metadata changes. When disabled, update webhooks are not sent for metadata-only changes; only metadata-specific webhooks (e.g., `customerMetadataUpdated`, `productVariantMetadataUpdated`) are sent. |
| `use_legacy_shipping_zone_stock_availability` | `use_legacy_shipping_zone_stock_availability` | `models.BooleanField` | 非空；默认 `False`；默认 `True`（数据库层默认） | — | — |
| `account_confirm_merge_mode` | `account_confirm_merge_mode` | `models.CharField(max_length=30, choices=AccountConfirmMode.CHOICES)` | 非空；默认 `( AccountConfirmMode.REQUIRE_PASSWORD if settings.ACCOUNT_CONFIRM_ASSOCIATE_ANONYMOUS_OBJECTS else AccountConfirmMode.MERGE_DISABLED )` | — | — |

## site_sitesettingstranslation

来源：`saleor/site/models.py:193-214`（模型 `SiteSettingsTranslation`），5 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `language_code` | `language_code` | `models.CharField(max_length=35)` | 非空 | — | — |
| `site_settings_id` | `site_settings` | `models.ForeignKey` | 非空；外键 → `site_sitesettings.id`（CASCADE） | `site_sitesettingstranslation_site_settings_id_ca085ff6`（Django 自动建） | — |
| `header_text` | `header_text` | `models.CharField(max_length=200)` | 非空 | — | — |
| `description` | `description` | `models.CharField(max_length=500)` | 非空 | — | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`language_code`、`"site_settings"),`。

## thumbnail_thumbnail

来源：`saleor/thumbnail/models.py:18-57`（模型 `Thumbnail`），10 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `image` | `image` | `models.ImageField` | 非空 | — | — |
| `size` | `size` | `models.PositiveIntegerField` | 非空 | — | — |
| `format` | `format` | `models.CharField(max_length=32, choices=ThumbnailFormat.CHOICES)` | — | — | — |
| `category_id` | `category` | `models.ForeignKey` | 外键 → `product_category.id`（CASCADE） | `thumbnail_thumbnail_category_id_e3196106`（Django 自动建） | — |
| `collection_id` | `collection` | `models.ForeignKey` | 外键 → `product_collection.id`（CASCADE） | `thumbnail_thumbnail_collection_id_0aa16183`（Django 自动建） | — |
| `product_media_id` | `product_media` | `models.ForeignKey` | 外键 → `product_productmedia.id`（CASCADE） | `thumbnail_thumbnail_product_media_id_85602a99`（Django 自动建） | — |
| `user_id` | `user` | `models.ForeignKey` | 外键 → `account_user.id`（CASCADE） | `thumbnail_thumbnail_user_id_0bc68981`（Django 自动建） | — |
| `app_id` | `app` | `models.ForeignKey` | 外键 → `app_app.id`（CASCADE） | `thumbnail_thumbnail_app_id_aa70f2d4`（Django 自动建） | — |
| `app_installation_id` | `app_installation` | `models.ForeignKey` | 外键 → `app_appinstallation.id`（CASCADE） | `thumbnail_thumbnail_app_installation_id_a5a97d99`（Django 自动建） | — |

## plugins_pluginconfiguration

来源：`saleor/plugins/models.py:9-24`（模型 `PluginConfiguration`），7 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `identifier` | `identifier` | `models.CharField(max_length=128)` | 非空 | — | — |
| `name` | `name` | `models.CharField(max_length=128)` | 非空 | — | — |
| `channel_id` | `channel` | `models.ForeignKey` | 外键 → `channel_channel.id`（CASCADE） | `plugins_pluginconfiguration_channel_id_c880e95c`（Django 自动建） | — |
| `description` | `description` | `models.TextField` | 非空 | — | — |
| `active` | `active` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `configuration` | `configuration` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | — | — |

索引明细：

- 唯一约束（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）：`identifier`、`channel_id`。

## 来源

- [1] [oss] saleor/saleor（BSD-3-Clause）commit `f2f4d44` 的 `saleor/<app>/models.py` 与 `saleor/attribute/models/`（schema 按 Django app 分包）：各表的「来源」行给出模型类所在的文件与行号。表名、列名、索引与约束名的派生规则移植自 Saleor 固定的 Django 5.2（`django/db/models/options.py`、`django/db/models/fields/related.py`、`django/db/models/indexes.py`、`django/db/backends/base/schema.py`、`django/db/backends/utils.py` 的 names_digest），django-mptt 与 django_celery_beat 的派生列按其源码和本项目迁移记录（`saleor/<app>/migrations/`）核对。
