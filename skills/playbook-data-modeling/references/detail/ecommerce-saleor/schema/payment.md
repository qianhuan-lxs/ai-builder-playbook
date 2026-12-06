# Saleor 表结构：支付

> 表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/ecommerce-saleor.mjs` 从源码提取，不做概括。 [1]

> 基线：saleor/saleor @ `f2f4d44`（BSD-3-Clause，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 4 张表。读法与取舍见 [checkout-payment](../checkout-payment.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`（`db_column=` 可覆盖），其余列与字段同名。小节标题与全景「表」列都是数据库表名 `app_模型类名小写`（本项目没有 `Meta.db_table` 覆盖；多表继承的 `CustomPeriodicTask` 是自己的表 `schedulers_customperiodictask`，父表字段不复制）；模型类名见「来源」行与全景「用途」列。
- **Django 字段**：模型类里的字段名。继承自抽象基类的列按 bases 声明顺序排在自有列之前（`ModelWithMetadata` 的两列 metadata、`SortableModel` 的 sort_order、`Job`、`PublishableModel`、`ModelWithExternalReference`、`SeoModel`、`Translation`、`BaseDiscount`、django.contrib.auth 的 `AbstractBaseUser`/`PermissionsMixin`）；django-mptt 在类构造完成后追加 `lft`/`rght`/`tree_id`/`level` 四列，排在最后；多表继承只贡献父链列（如 `CustomPeriodicTask.periodictask_ptr_id`）。
- **字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、max_digits、decimal_places、choices、ArrayField 的 base_field/size、MeasurementField 的度量类与 unit_choices）。主数据库 PostgreSQL 下列类型的映射（Django 5.2，`django/db/backends/postgresql/base.py`）：AutoField→integer、BigAutoField→bigint（均以 identity 列自增）、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、BigIntegerField/PositiveBigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、SlugField→varchar(max_length)、EmailField→varchar(254)、URLField→varchar(max_length)、TextField→text、UUIDField→uuid、JSONField/SanitizedJSONField→jsonb、DateTimeField→timestamp with time zone、DateField→date、DurationField→interval、DecimalField→numeric(max_digits, decimal_places)、FloatField 与 MeasurementField（django-measurement 3.2.4，FloatField 子类，按度量标准单位存值）→double precision、ArrayField（django.contrib.postgres）→按 base_field 的数组类型、SearchVectorField→tsvector、CountryField（django-countries）→varchar(max_length)，单国默认 max_length=2，`multiple=True` 的多国字段是逗号分隔的 varchar（如 ShippingZone.countries 的 max_length=749）、ImageField/FileField→varchar(100)、GenericIPAddressField→inet、PossiblePhoneNumberField（django-phonenumber-field 的 PhoneNumberField 子类）→varchar(128)；外键列的类型随目标表的主键。
- **约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now`/`auto_now_add` 的列由 Django 在保存时写入。字段上的 `help_text` 进「说明」列。
- **索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`，抽象基类里的 `%(class)s` 占位按模型类名小写展开（如 `product_p_meta_idx`）；外键默认带单列索引，字段级 `db_index=True` 亦然，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`（摘要 names_digest 是对表名、列名依次拼接做 MD5 取前缀，已用本项目迁移 RunSQL 里记录的 6 个旧索引名核对）；没写 name 的 `Meta.indexes` 的名字以迁移文件里冻结的生成名为准，找不到才退回 5.2 的公式；`unique_together` 是无名的唯一约束。复合、带条件、表达式索引与 opclasses 在「索引明细」展开。

## payment_payment

来源：`saleor/payment/models.py:291-476`（模型 `Payment`），37 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `private_metadata` | `private_metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `payment_p_meta_idx`（GIN） | — |
| `metadata` | `metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `payment_meta_idx`（GIN） | — |
| `gateway` | `gateway` | `models.CharField(max_length=255)` | 非空 | — | — |
| `is_active` | `is_active` | `models.BooleanField` | 非空；默认 `True` | `payment_pay_order_i_f22aa2_gin`（复合，GIN）（名字取自迁移文件里 Django 冻结的生成名） | — |
| `to_confirm` | `to_confirm` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `created_at` | `created_at` | `models.DateTimeField` | 非空；记录创建时间（auto_now_add） | — | — |
| `modified_at` | `modified_at` | `models.DateTimeField` | 非空；每次保存写入当前时间（auto_now） | — | — |
| `charge_status` | `charge_status` | `models.CharField(max_length=20, choices=ChargeStatus.CHOICES)` | 非空；默认 `ChargeStatus.NOT_CHARGED` | `payment_pay_order_i_f22aa2_gin`（复合，GIN）（名字取自迁移文件里 Django 冻结的生成名） | — |
| `token` | `token` | `models.CharField(max_length=512)` | 非空；默认 `""` | — | — |
| `total` | `total` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal("0.0")` | — | — |
| `captured_amount` | `captured_amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal("0.0")` | — | — |
| `currency` | `currency` | `models.CharField(max_length=settings.DEFAULT_CURRENCY_CODE_LENGTH)` | 非空 | — | — |
| `checkout_id` | `checkout` | `models.ForeignKey` | 外键 → `checkout_checkout.token`（SET_NULL） | `payment_payment_checkout_id_1f32e1ab`（Django 自动建） | — |
| `order_id` | `order` | `models.ForeignKey` | 外键 → `order_order.id`（PROTECT） | `payment_payment_order_id_22b45881`（Django 自动建） `payment_pay_order_i_f22aa2_gin`（复合，GIN）（名字取自迁移文件里 Django 冻结的生成名） | — |
| `store_payment_method` | `store_payment_method` | `models.CharField(max_length=11, choices=StorePaymentMethod.CHOICES)` | 非空；默认 `StorePaymentMethod.NONE` | — | — |
| `billing_email` | `billing_email` | `models.EmailField` | 非空 | — | — |
| `billing_first_name` | `billing_first_name` | `models.CharField(max_length=256)` | 非空 | — | — |
| `billing_last_name` | `billing_last_name` | `models.CharField(max_length=256)` | 非空 | — | — |
| `billing_company_name` | `billing_company_name` | `models.CharField(max_length=256)` | 非空 | — | — |
| `billing_address_1` | `billing_address_1` | `models.CharField(max_length=256)` | 非空 | — | — |
| `billing_address_2` | `billing_address_2` | `models.CharField(max_length=256)` | 非空 | — | — |
| `billing_city` | `billing_city` | `models.CharField(max_length=256)` | 非空 | — | — |
| `billing_city_area` | `billing_city_area` | `models.CharField(max_length=128)` | 非空 | — | — |
| `billing_postal_code` | `billing_postal_code` | `models.CharField(max_length=256)` | 非空 | — | — |
| `billing_country_code` | `billing_country_code` | `models.CharField(max_length=2)` | 非空 | — | — |
| `billing_country_area` | `billing_country_area` | `models.CharField(max_length=256)` | 非空 | — | — |
| `cc_first_digits` | `cc_first_digits` | `models.CharField(max_length=6)` | 非空；默认 `""` | — | — |
| `cc_last_digits` | `cc_last_digits` | `models.CharField(max_length=4)` | 非空；默认 `""` | — | — |
| `cc_brand` | `cc_brand` | `models.CharField(max_length=40)` | 非空；默认 `""` | — | — |
| `cc_exp_month` | `cc_exp_month` | `models.PositiveIntegerField` | — | — | — |
| `cc_exp_year` | `cc_exp_year` | `models.PositiveIntegerField` | — | — | — |
| `payment_method_type` | `payment_method_type` | `models.CharField(max_length=256)` | 非空 | — | — |
| `customer_ip_address` | `customer_ip_address` | `models.GenericIPAddressField` | — | — | — |
| `extra_data` | `extra_data` | `models.TextField` | 非空；默认 `""` | — | — |
| `return_url` | `return_url` | `models.URLField` | — | — | — |
| `psp_reference` | `psp_reference` | `models.CharField(max_length=512)` | — | `payment_payment_psp_reference_720e9ba9`（Django 自动建） | — |

索引明细：

- 索引 `payment_p_meta_idx`（GIN）：`private_metadata`。
- 索引 `payment_meta_idx`（GIN）：`metadata`。
- 索引 `payment_pay_order_i_f22aa2_gin`（GIN）（名字取自迁移文件里 Django 冻结的生成名）：`order_id`、`is_active`、`charge_status`。

## payment_transactionitem

来源：`saleor/payment/models.py:31-221`（模型 `TransactionItem`），38 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `private_metadata` | `private_metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `transactionitem_p_meta_idx`（GIN） | — |
| `metadata` | `metadata` | `models.JSONField` | 非空；默认 `dict`；默认 `{}`（数据库层默认） | `transactionitem_meta_idx`（GIN） | — |
| `token` | `token` | `models.UUIDField` | 非空；唯一；默认 `uuid4` | — | — |
| `use_old_id` | `use_old_id` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `created_at` | `created_at` | `models.DateTimeField` | 非空；记录创建时间（auto_now_add） | `transaction_created_at_idx` | — |
| `modified_at` | `modified_at` | `models.DateTimeField` | 非空；每次保存写入当前时间（auto_now） | `transaction_modified_at_idx` | — |
| `idempotency_key` | `idempotency_key` | `models.CharField(max_length=512)` | — | — | — |
| `name` | `name` | `models.CharField(max_length=512)` | 默认 `""` | — | — |
| `message` | `message` | `models.CharField(max_length=512)` | 默认 `""` | — | — |
| `psp_reference` | `psp_reference` | `models.CharField(max_length=512)` | — | `psp_reference_idx` | — |
| `available_actions` | `available_actions` | `models.ArrayField(models.CharField(max_length=128, choices=TransactionAction.CHOICES))` | 非空；默认 `list` | — | — |
| `currency` | `currency` | `models.CharField(max_length=settings.DEFAULT_CURRENCY_CODE_LENGTH)` | 非空 | — | — |
| `charged_value` | `charged_value` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal(0)` | — | — |
| `authorized_value` | `authorized_value` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal(0)` | — | — |
| `refunded_value` | `refunded_value` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal(0)` | — | — |
| `canceled_value` | `canceled_value` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal(0)` | — | — |
| `refund_pending_value` | `refund_pending_value` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal(0)` | — | — |
| `charge_pending_value` | `charge_pending_value` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal(0)` | — | — |
| `authorize_pending_value` | `authorize_pending_value` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal(0)` | — | — |
| `cancel_pending_value` | `cancel_pending_value` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal(0)` | — | — |
| `external_url` | `external_url` | `models.URLField` | — | — | — |
| `checkout_id` | `checkout` | `models.ForeignKey` | 外键 → `checkout_checkout.token`（SET_NULL） | `payment_transactionitem_checkout_id_bc8a405f`（Django 自动建） | — |
| `order_id` | `order` | `models.ForeignKey` | 外键 → `order_order.id`（PROTECT） | `payment_transactionitem_order_id_1e36872b`（Django 自动建） | — |
| `user_id` | `user` | `models.ForeignKey` | 外键 → `account_user.id`（SET_NULL） | `payment_transactionitem_user_id_780fab59`（Django 自动建） | — |
| `app_id` | `app` | `models.ForeignKey` | 外键 → `app_app.id`（SET_NULL） | `payment_transactionitem_app_id_75ae2f40`（Django 自动建） | — |
| `app_identifier` | `app_identifier` | `models.CharField(max_length=256)` | — | `app_identifier_idx` | — |
| `last_refund_success` | `last_refund_success` | `models.BooleanField` | 非空；默认 `True` | — | — |
| `cc_first_digits` | `cc_first_digits` | `models.CharField(max_length=4)` | — | — | — |
| `cc_last_digits` | `cc_last_digits` | `models.CharField(max_length=4)` | — | — | — |
| `cc_brand` | `cc_brand` | `models.CharField(max_length=40)` | — | `cc_brand_idx` | — |
| `cc_exp_month` | `cc_exp_month` | `models.PositiveIntegerField` | — | — | — |
| `cc_exp_year` | `cc_exp_year` | `models.PositiveIntegerField` | — | — | — |
| `payment_method_type` | `payment_method_type` | `models.CharField(max_length=32, choices=PaymentMethodType.CHOICES)` | — | `payment_method_type_ids` | — |
| `payment_method_name` | `payment_method_name` | `models.CharField(max_length=256)` | — | — | — |
| `gift_card_last_chars` | `gift_card_last_chars` | `models.CharField(max_length=4)` | — | — | — |
| `gift_card_brand` | `gift_card_brand` | `models.CharField(max_length=40)` | — | — | — |
| `gift_card_id` | `gift_card` | `models.ForeignKey` | 外键 → `giftcard_giftcard.id`（SET_NULL） | `payment_transactionitem_gift_card_id_56b4ecca`（Django 自动建） | — |

索引明细：

- 唯一约束 `unique_transaction_idempotency`：`app_identifier`、`idempotency_key`。
- 索引 `transactionitem_p_meta_idx`（GIN）：`private_metadata`。
- 索引 `transactionitem_meta_idx`（GIN）：`metadata`。
- 索引 `payment_method_type_ids`（B-tree）：`payment_method_type`。
- 索引 `cc_brand_idx`（B-tree）：`cc_brand`。
- 索引 `psp_reference_idx`（B-tree）：`psp_reference`。
- 索引 `app_identifier_idx`（B-tree）：`app_identifier`。
- 索引 `transaction_created_at_idx`（B-tree）：`created_at`。
- 索引 `transaction_modified_at_idx`（B-tree）：`modified_at`。

关联字段（不建列）：

- `amount_charged`（MoneyField，组合列 `"charged_value"` + `"currency"`，不建列）
- `amount_authorized`（MoneyField，组合列 `"authorized_value"` + `"currency"`，不建列）
- `amount_refunded`（MoneyField，组合列 `"refunded_value"` + `"currency"`，不建列）
- `amount_canceled`（MoneyField，组合列 `"canceled_value"` + `"currency"`，不建列）
- `amount_refund_pending`（MoneyField，组合列 `"refund_pending_value"` + `"currency"`，不建列）
- `amount_charge_pending`（MoneyField，组合列 `"charge_pending_value"` + `"currency"`，不建列）
- `amount_authorize_pending`（MoneyField，组合列 `"authorize_pending_value"` + `"currency"`，不建列）
- `amount_cancel_pending`（MoneyField，组合列 `"cancel_pending_value"` + `"currency"`，不建列）

## payment_transaction

来源：`saleor/payment/models.py:479-527`（模型 `Transaction`），14 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `created_at` | `created_at` | `models.DateTimeField` | 非空；记录创建时间（auto_now_add） | — | — |
| `payment_id` | `payment` | `models.ForeignKey` | 非空；外键 → `payment_payment.id`（PROTECT） | `payment_transaction_payment_id_df9808d7`（Django 自动建） | — |
| `token` | `token` | `models.CharField(max_length=512)` | 非空；默认 `""` | `token_idx`（GIN） | — |
| `kind` | `kind` | `models.CharField(max_length=25, choices=TransactionKind.CHOICES)` | 非空 | — | — |
| `is_success` | `is_success` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `action_required` | `action_required` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `action_required_data` | `action_required_data` | `models.JSONField` | 非空；默认 `dict` | — | — |
| `currency` | `currency` | `models.CharField(max_length=settings.DEFAULT_CURRENCY_CODE_LENGTH)` | 非空 | — | — |
| `amount` | `amount` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal("0.0")` | — | — |
| `error` | `error` | `models.TextField` | — | — | — |
| `customer_id` | `customer_id` | `models.CharField(max_length=256)` | — | — | — |
| `gateway_response` | `gateway_response` | `models.JSONField` | 非空 | — | — |
| `already_processed` | `already_processed` | `models.BooleanField` | 非空；默认 `False` | — | — |

索引明细：

- 索引 `token_idx`（GIN）：`token`。

## payment_transactionevent

来源：`saleor/payment/models.py:224-288`（模型 `TransactionEvent`），16 列。

| 列 | Django 字段 | 字段类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `models.AutoField(primary_key=True)` | 主键；自增 | — | — |
| `created_at` | `created_at` | `models.DateTimeField` | 非空；默认 `timezone.now` | `transactionevent_created_at_idx` | — |
| `idempotency_key` | `idempotency_key` | `models.CharField(max_length=512)` | — | — | — |
| `psp_reference` | `psp_reference` | `models.CharField(max_length=512)` | — | — | — |
| `message` | `message` | `models.CharField(max_length=512)` | 默认 `""` | — | — |
| `transaction_id` | `transaction` | `models.ForeignKey` | 非空；外键 → `payment_transactionitem.id`（CASCADE） | `payment_transactionevent_transaction_id_381f97d4`（Django 自动建） | — |
| `external_url` | `external_url` | `models.URLField` | — | — | — |
| `currency` | `currency` | `models.CharField(max_length=settings.DEFAULT_CURRENCY_CODE_LENGTH)` | 非空 | — | — |
| `type` | `type` | `models.CharField(max_length=128, choices=TransactionEventType.CHOICES)` | 非空；默认 `TransactionEventType.INFO` | `transactionevent_type_idx` | — |
| `amount_value` | `amount_value` | `models.DecimalField(max_digits=settings.DEFAULT_MAX_DIGITS, decimal_places=settings.DEFAULT_DECIMAL_PLACES)` | 非空；默认 `Decimal(0)` | — | — |
| `user_id` | `user` | `models.ForeignKey` | 外键 → `account_user.id`（SET_NULL） | `payment_transactionevent_user_id_7f9244da`（Django 自动建） | — |
| `app_id` | `app` | `models.ForeignKey` | 外键 → `app_app.id`（SET_NULL） | `payment_transactionevent_app_id_98888f6d`（Django 自动建） | — |
| `app_identifier` | `app_identifier` | `models.CharField(max_length=256)` | — | — | — |
| `include_in_calculations` | `include_in_calculations` | `models.BooleanField` | 非空；默认 `False` | — | — |
| `related_granted_refund_id` | `related_granted_refund` | `models.ForeignKey` | 外键 → `order_ordergrantedrefund.id`（SET_NULL） | `payment_transactionevent_related_granted_refund_id_bc5e73e4`（Django 自动建） | — |
| `reason_reference_id` | `reason_reference` | `models.ForeignKey` | 外键 → `page_page.id`（SET_NULL） | `payment_transactionevent_reason_reference_id_513f289f`（Django 自动建） | — |

索引明细：

- 唯一约束 `unique_transaction_event_idempotency`：`transaction_id`、`idempotency_key`。
- 索引 `transactionevent_created_at_idx`（B-tree）：`created_at`。
- 索引 `transactionevent_type_idx`（B-tree）：`type`。

关联字段（不建列）：

- `amount`（MoneyField，组合列 `"amount_value"` + `"currency"`，不建列）

## 来源

- [1] [oss] saleor/saleor（BSD-3-Clause）commit `f2f4d44` 的 `saleor/<app>/models.py` 与 `saleor/attribute/models/`（schema 按 Django app 分包）：各表的「来源」行给出模型类所在的文件与行号。表名、列名、索引与约束名的派生规则移植自 Saleor 固定的 Django 5.2（`django/db/models/options.py`、`django/db/models/fields/related.py`、`django/db/models/indexes.py`、`django/db/backends/base/schema.py`、`django/db/backends/utils.py` 的 names_digest），django-mptt 与 django_celery_beat 的派生列按其源码和本项目迁移记录（`saleor/<app>/migrations/`）核对。
