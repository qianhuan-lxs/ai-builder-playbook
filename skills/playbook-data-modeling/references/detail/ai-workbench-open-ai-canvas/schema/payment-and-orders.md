# open-ai-canvas 表结构：支付与订单

> 表由 GORM AutoMigrate 按结构体创建，本文件逐列照录结构体定义，由 `scripts/extract/open-ai-canvas.mjs` 从源码提取，不做概括。 [1]

> 基线：ddcat-ai/open-ai-canvas @ 037b5833（MIT；本地完整克隆）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

本子域 9 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：GORM 的列名。没有 `column:` 标签时，由字段名按蛇形规则派生。
- **类型标签**：照录 `gorm` 标签里的 `type`、`size`、`precision`、`scale`；写「—」表示没有标签，数据库里的列类型由 GORM 按 Go 类型决定。
- **约束与默认值**：来自标签，以及 GORM 的两个隐含规则——名为 `ID` 的整数主键默认自增，名为 `CreatedAt` / `UpdatedAt` 的时间列由 GORM 自动写入。
- **索引**：名字来自 `index` / `uniqueIndex` 标签；没起名时 GORM 生成 `idx_<表名>_<列名>`。

## topup_products

来源：`backend/internal/model/models_payment.go:53-82`（结构体 `TopupProduct`），22 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `name` | `Name` | `string` | `size:120` | — | — |
| `description` | `Description` | `string` | `size:500` | — | — |
| `kind` | `Kind` | `TopupProductKind` | `size:24` | 非空；默认 `credits` | `idx_topup_products_kind` |
| `amount_fen` | `AmountFen` | `int64` | — | — | `idx_topup_products_amount_fen` |
| `currency` | `Currency` | `string` | `size:8` | 非空；默认 `CNY` | — |
| `credits_microcredits` | `CreditsMicrocredits` | `int64` | — | — | — |
| `storage_bytes` | `StorageBytes` | `int64` | — | 非空；默认 `0` | — |
| `storage_duration_days` | `StorageDurationDays` | `int` | — | 非空；默认 `0` | — |
| `enabled` | `Enabled` | `bool` | — | — | `idx_topup_products_enabled` |
| `sort_order` | `SortOrder` | `int` | — | — | `idx_topup_products_sort_order` |
| `sale_strategy` | `SaleStrategy` | `TopupSaleStrategy` | `size:24` | — | `idx_topup_products_sale_strategy` |
| `period_days` | `PeriodDays` | `int` | — | — | — |
| `period_purchase_limit` | `PeriodPurchaseLimit` | `int` | — | — | — |
| `stock_total` | `StockTotal` | `int64` | — | — | — |
| `stock_remaining` | `StockRemaining` | `int64` | — | — | — |
| `sale_start_at` | `SaleStartAt` | `*time.Time` | — | — | — |
| `sale_end_at` | `SaleEndAt` | `*time.Time` | — | — | — |
| `created_by` | `CreatedBy` | `string` | `size:36` | — | `idx_topup_products_created_by` |
| `updated_by` | `UpdatedBy` | `string` | `size:36` | — | `idx_topup_products_updated_by` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

## payment_provider_configs

来源：`backend/internal/model/models_payment.go:86-98`（结构体 `PaymentProviderConfig`），11 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `provider_id` | `ProviderID` | `string` | `size:80` | — | `idx_payment_provider_configs_provider_id` `idx_payment_provider_version`（唯一，复合） |
| `plugin_id` | `PluginID` | `string` | `size:120` | — | `idx_payment_provider_configs_plugin_id` |
| `plugin_version` | `PluginVersion` | `string` | `size:40` | — | — |
| `version` | `Version` | `int64` | — | — | `idx_payment_provider_version`（唯一，复合） |
| `enabled` | `Enabled` | `bool` | — | — | `idx_payment_provider_configs_enabled` |
| `close_after_minutes` | `CloseAfterMinutes` | `int` | — | — | — |
| `config_cipher` | `ConfigCipher` | `string` | `type:text` | — | — |
| `config_digest` | `ConfigDigest` | `string` | `size:64` | — | — |
| `created_by` | `CreatedBy` | `string` | `size:36` | — | `idx_payment_provider_configs_created_by` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | `idx_payment_provider_configs_created_at` |

索引明细：

- `idx_payment_provider_version`：唯一；列：`provider_id`、`version`。

## payment_orders

来源：`backend/internal/model/models_payment.go:100-140`（结构体 `PaymentOrder`），36 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_payment_orders_user_id` `idx_payment_user_idempotency`（唯一，复合） |
| `idempotency_key` | `IdempotencyKey` | `string` | `size:120` | — | `idx_payment_user_idempotency`（唯一，复合） |
| `merchant_order_no` | `MerchantOrderNo` | `string` | `size:32` | 唯一 | `idx_payment_orders_merchant_order_no`（唯一） |
| `product_id` | `ProductID` | `string` | `size:36` | — | `idx_payment_orders_product_id` |
| `product_name` | `ProductName` | `string` | `size:120` | — | — |
| `product_kind` | `ProductKind` | `TopupProductKind` | `size:24` | 非空；默认 `credits` | — |
| `storage_bytes` | `StorageBytes` | `int64` | — | 非空；默认 `0` | — |
| `storage_duration_days` | `StorageDurationDays` | `int` | — | 非空；默认 `0` | — |
| `stock_reserved` | `StockReserved` | `bool` | — | 非空；默认 `false` | — |
| `provider_id` | `ProviderID` | `string` | `size:80` | — | `idx_payment_orders_provider_id` `idx_payment_provider_trade`（唯一，复合） |
| `plugin_id` | `PluginID` | `string` | `size:120` | — | `idx_payment_orders_plugin_id` |
| `plugin_version` | `PluginVersion` | `string` | `size:40` | — | — |
| `provider_config_id` | `ProviderConfigID` | `string` | `size:36` | — | `idx_payment_orders_provider_config_id` |
| `provider_config_version` | `ProviderConfigVersion` | `int64` | — | — | — |
| `amount_fen` | `AmountFen` | `int64` | — | — | — |
| `currency` | `Currency` | `string` | `size:8` | — | — |
| `charge_amount_fen` | `ChargeAmountFen` | `int64` | — | 非空；默认 `0` | — |
| `charge_currency` | `ChargeCurrency` | `string` | `size:8` | 非空；默认 `''` | — |
| `exchange_rate_micros` | `ExchangeRateMicros` | `int64` | — | 非空；默认 `0` | — |
| `payment_method` | `PaymentMethod` | `string` | `size:40` | 非空；默认 `''` | — |
| `credits_microcredits` | `CreditsMicrocredits` | `int64` | — | — | — |
| `status` | `Status` | `PaymentOrderStatus` | `size:24` | — | `idx_payment_orders_status` `idx_payment_order_status_expiry`（复合） |
| `provider_trade_no` | `ProviderTradeNo` | `*string` | `size:96` | — | `idx_payment_provider_trade`（唯一，复合） |
| `provider_status` | `ProviderStatus` | `string` | `size:40` | — | `idx_payment_orders_provider_status` |
| `checkout_mode` | `CheckoutMode` | `string` | `size:24` | — | — |
| `checkout_value` | `CheckoutValue` | `string` | `type:text` | — | — |
| `checkout_expires_at` | `CheckoutExpiresAt` | `*time.Time` | — | — | — |
| `expires_at` | `ExpiresAt` | `time.Time` | — | — | `idx_payment_order_status_expiry`（复合） |
| `provider_paid_at` | `ProviderPaidAt` | `*time.Time` | — | — | `idx_payment_orders_provider_paid_at` |
| `credited_at` | `CreditedAt` | `*time.Time` | — | — | `idx_payment_orders_credited_at` |
| `closed_at` | `ClosedAt` | `*time.Time` | — | — | `idx_payment_orders_closed_at` |
| `last_queried_at` | `LastQueriedAt` | `*time.Time` | — | — | — |
| `last_error` | `LastError` | `string` | `size:1000` | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | `idx_payment_orders_created_at` |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_payment_user_idempotency`：唯一；列：`user_id`、`idempotency_key`。
- `idx_payment_provider_trade`：唯一；列：`provider_id`、`provider_trade_no`。
- `idx_payment_order_status_expiry`：列：`status`、`expires_at`。

## payment_notifications

来源：`backend/internal/model/models_payment.go:144-161`（结构体 `PaymentNotification`），16 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `provider_id` | `ProviderID` | `string` | `size:80` | — | `idx_payment_notifications_provider_id` `idx_payment_provider_event`（唯一，复合） |
| `provider_event_id` | `ProviderEventID` | `string` | `size:160` | — | `idx_payment_provider_event`（唯一，复合） |
| `provider_config_id` | `ProviderConfigID` | `string` | `size:36` | — | `idx_payment_notifications_provider_config_id` |
| `merchant_order_no` | `MerchantOrderNo` | `string` | `size:32` | — | `idx_payment_notifications_merchant_order_no` |
| `payment_order_id` | `PaymentOrderID` | `string` | `size:36` | — | `idx_payment_notifications_payment_order_id` |
| `payload_digest` | `PayloadDigest` | `string` | `size:64` | — | — |
| `payload_cipher` | `PayloadCipher` | `string` | `type:text` | — | — |
| `normalized_json` | `NormalizedJSON` | `string` | `type:text` | — | — |
| `status` | `Status` | `PaymentNotificationStatus` | `size:24` | — | `idx_payment_notifications_status` |
| `attempts` | `Attempts` | `int` | — | — | — |
| `last_error` | `LastError` | `string` | `size:1000` | — | — |
| `next_attempt_at` | `NextAttemptAt` | `time.Time` | — | — | `idx_payment_notifications_next_attempt_at` |
| `processed_at` | `ProcessedAt` | `*time.Time` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | `idx_payment_notifications_created_at` |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_payment_provider_event`：唯一；列：`provider_id`、`provider_event_id`。

## payment_reconciliation_runs

来源：`backend/internal/model/models_payment.go:163-179`（结构体 `PaymentReconciliationRun`），15 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `provider_id` | `ProviderID` | `string` | `size:80` | — | `idx_payment_reconciliation_runs_provider_id` `idx_payment_reconciliation_date`（唯一，复合） |
| `config_id` | `ConfigID` | `string` | `size:36` | — | `idx_payment_reconciliation_runs_config_id` |
| `bill_date` | `BillDate` | `string` | `size:10` | — | `idx_payment_reconciliation_date`（唯一，复合） `idx_payment_reconciliation_runs_bill_date` |
| `status` | `Status` | `PaymentReconciliationStatus` | `size:24` | — | `idx_payment_reconciliation_runs_status` |
| `total_items` | `TotalItems` | `int` | — | — | — |
| `match_items` | `MatchItems` | `int` | — | — | — |
| `recovered_items` | `RecoveredItems` | `int` | — | — | — |
| `error_items` | `ErrorItems` | `int` | — | — | — |
| `error` | `Error` | `string` | `size:1000` | — | — |
| `started_by` | `StartedBy` | `string` | `size:36` | — | `idx_payment_reconciliation_runs_started_by` |
| `started_at` | `StartedAt` | `time.Time` | — | — | — |
| `completed_at` | `CompletedAt` | `*time.Time` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_payment_reconciliation_date`：唯一；列：`provider_id`、`bill_date`。

## payment_reconciliation_items

来源：`backend/internal/model/models_payment.go:181-194`（结构体 `PaymentReconciliationItem`），12 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `run_id` | `RunID` | `string` | `size:36` | — | `idx_payment_reconciliation_items_run_id` |
| `provider_id` | `ProviderID` | `string` | `size:80` | — | `idx_payment_reconciliation_items_provider_id` |
| `payment_order_id` | `PaymentOrderID` | `string` | `size:36` | — | `idx_payment_reconciliation_items_payment_order_id` |
| `merchant_order_no` | `MerchantOrderNo` | `string` | `size:32` | — | `idx_payment_reconciliation_items_merchant_order_no` |
| `provider_trade_no` | `ProviderTradeNo` | `string` | `size:96` | — | `idx_payment_reconciliation_items_provider_trade_no` |
| `amount_fen` | `AmountFen` | `int64` | — | — | — |
| `currency` | `Currency` | `string` | `size:8` | — | — |
| `result` | `Result` | `PaymentReconciliationResult` | `size:48` | — | `idx_payment_reconciliation_items_result` |
| `resolved` | `Resolved` | `bool` | — | — | `idx_payment_reconciliation_items_resolved` |
| `detail` | `Detail` | `string` | `size:1000` | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |

## referral_profiles

来源：`backend/internal/model/models_referral.go:6-10`（结构体 `ReferralProfile`），3 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `user_id` | `UserID` | `string` | `size:36` | 主键 | — |
| `code` | `Code` | `string` | `size:16` | 非空；唯一 | `idx_referral_profiles_code`（唯一） |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |

## referral_bindings

来源：`backend/internal/model/models_referral.go:13-18`（结构体 `ReferralBinding`），4 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `invitee_user_id` | `InviteeUserID` | `string` | `size:36` | 主键 | — |
| `inviter_user_id` | `InviterUserID` | `string` | `size:36` | 非空 | `idx_referral_binding_inviter_created`（复合） |
| `code` | `Code` | `string` | `size:16` | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | `idx_referral_binding_inviter_created`（复合） |

索引明细：

- `idx_referral_binding_inviter_created`：列：`inviter_user_id`、`created_at`。

## referral_commissions

来源：`backend/internal/model/models_referral.go:21-32`（结构体 `ReferralCommission`），10 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `inviter_user_id` | `InviterUserID` | `string` | `size:36` | 非空 | `idx_referral_commission_inviter_created`（复合） |
| `invitee_user_id` | `InviteeUserID` | `string` | `size:36` | 非空 | `idx_referral_commissions_invitee_user_id` |
| `payment_order_id` | `PaymentOrderID` | `string` | `size:36` | 非空；唯一 | `idx_referral_commissions_payment_order_id`（唯一） |
| `order_amount_fen` | `OrderAmountFen` | `int64` | — | — | — |
| `order_credits_microcredits` | `OrderCreditsMicrocredits` | `int64` | — | — | — |
| `rate_basis_points` | `RateBasisPoints` | `int64` | — | — | — |
| `commission_microcredits` | `CommissionMicrocredits` | `int64` | — | — | — |
| `ledger_entry_id` | `LedgerEntryID` | `string` | `size:36` | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | `idx_referral_commission_inviter_created`（复合） |

索引明细：

- `idx_referral_commission_inviter_created`：列：`inviter_user_id`、`created_at`。

## 来源

- [1] [oss] ddcat-ai/open-ai-canvas（MIT）commit `037b58332f972d37f3d37f5ac29c629d664079d4` 的 `backend/internal/model/`：各表的「来源」行给出结构体所在的文件与行号。表名、列名、索引名的派生规则与「哪些字段会成列」的判断，移植自 GORM v1.31.2 的 `schema/naming.go`、`schema/field.go`、`schema/index.go` 和 jinzhu/inflection v1.0.0。
