# open-ai-canvas 表结构：积分与计费

> 表由 GORM AutoMigrate 按结构体创建，本文件逐列照录结构体定义，由 `scripts/extract/open-ai-canvas.mjs` 从源码提取，不做概括。 [1]

> 基线：ddcat-ai/open-ai-canvas @ 037b5833（MIT；本地完整克隆）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

本子域 6 张表。读法与取舍见 [credits-and-billing](../credits-and-billing.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：GORM 的列名。没有 `column:` 标签时，由字段名按蛇形规则派生。
- **类型标签**：照录 `gorm` 标签里的 `type`、`size`、`precision`、`scale`；写「—」表示没有标签，数据库里的列类型由 GORM 按 Go 类型决定。
- **约束与默认值**：来自标签，以及 GORM 的两个隐含规则——名为 `ID` 的整数主键默认自增，名为 `CreatedAt` / `UpdatedAt` 的时间列由 GORM 自动写入。
- **索引**：名字来自 `index` / `uniqueIndex` 标签；没起名时 GORM 生成 `idx_<表名>_<列名>`。

## credit_accounts

来源：`backend/internal/model/models_finance.go:5-20`（结构体 `CreditAccount`），14 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:80` | 主键 | — |
| `kind` | `Kind` | `string` | `size:24` | — | `idx_credit_accounts_kind` |
| `user_id` | `UserID` | `string` | `size:36` | 唯一 | `idx_credit_account_personal_user`（唯一，带条件） |
| `team_id` | `TeamID` | `string` | `size:36` | — | `idx_credit_accounts_team_id` |
| `membership_id` | `MembershipID` | `string` | `size:36` | — | `idx_credit_accounts_membership_id` |
| `available_microcredits` | `AvailableMicrocredits` | `int64` | — | — | — |
| `reserved_microcredits` | `ReservedMicrocredits` | `int64` | — | — | — |
| `image_available_microcredits` | `ImageAvailableMicrocredits` | `int64` | — | 非空；默认 `0` | — |
| `image_reserved_microcredits` | `ImageReservedMicrocredits` | `int64` | — | 非空；默认 `0` | — |
| `video_available_microcredits` | `VideoAvailableMicrocredits` | `int64` | — | 非空；默认 `0` | — |
| `video_reserved_microcredits` | `VideoReservedMicrocredits` | `int64` | — | 非空；默认 `0` | — |
| `version` | `Version` | `int64` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_credit_account_personal_user`：唯一；`where:user_id <> ''`。

## credit_ledger_entries

来源：`backend/internal/model/models_finance.go:22-45`（结构体 `CreditLedgerEntry`），22 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `account_id` | `AccountID` | `string` | `size:80` | — | `idx_credit_ledger_entries_account_id` |
| `team_id` | `TeamID` | `string` | `size:36` | — | `idx_credit_ledger_entries_team_id` |
| `membership_id` | `MembershipID` | `string` | `size:36` | — | `idx_credit_ledger_entries_membership_id` |
| `transfer_id` | `TransferID` | `string` | `size:36` | — | `idx_credit_ledger_entries_transfer_id` |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_credit_ledger_entries_user_id` `idx_credit_ledger_user_created`（复合） `idx_credit_ledger_user_type`（复合） |
| `type` | `Type` | `CreditLedgerType` | `size:32` | — | `idx_credit_ledger_user_type`（复合） `idx_credit_ledger_entries_type` |
| `amount_microcredits` | `AmountMicrocredits` | `int64` | — | — | — |
| `available_delta_microcredits` | `AvailableDeltaMicrocredits` | `int64` | — | — | — |
| `reserved_delta_microcredits` | `ReservedDeltaMicrocredits` | `int64` | — | — | — |
| `available_after_microcredits` | `AvailableAfterMicrocredits` | `int64` | — | — | — |
| `reserved_after_microcredits` | `ReservedAfterMicrocredits` | `int64` | — | — | — |
| `billing_order_id` | `BillingOrderID` | `string` | `size:36` | — | `idx_credit_ledger_entries_billing_order_id` |
| `payment_order_id` | `PaymentOrderID` | `string` | `size:36` | — | `idx_credit_ledger_entries_payment_order_id` |
| `redeem_code_id` | `RedeemCodeID` | `string` | `size:36` | — | `idx_credit_ledger_entries_redeem_code_id` |
| `actor_user_id` | `ActorUserID` | `string` | `size:36` | — | `idx_credit_ledger_entries_actor_user_id` |
| `model` | `Model` | `string` | `size:120` | — | `idx_credit_ledger_entries_model` |
| `channel_id` | `ChannelID` | `string` | `size:36` | — | `idx_credit_ledger_entries_channel_id` |
| `scene` | `Scene` | `string` | `size:80` | — | `idx_credit_ledger_entries_scene` |
| `note` | `Note` | `string` | `size:500` | — | — |
| `reference_key` | `ReferenceKey` | `*string` | `size:180` | 唯一 | `idx_credit_ledger_entries_reference_key`（唯一） |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | `idx_credit_ledger_user_created`（复合） |

索引明细：

- `idx_credit_ledger_user_created`：列：`user_id`、`created_at`。
- `idx_credit_ledger_user_type`：列：`user_id`、`type`。

## billing_orders

来源：`backend/internal/model/models_finance.go:47-127`（结构体 `BillingOrder`），76 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `image_pricing` | `ImagePricing` | `*ImagePricing` | `type:text` | — | — |
| `image_usage` | `ImageUsage` | `*ImageBillingUsage` | `type:text` | — | — |
| `image_input_images` | `ImageInputImages` | `int64` | — | 非空；默认 `0` | — |
| `image_max_output_images` | `ImageMaxOutputImages` | `int64` | — | 非空；默认 `0` | — |
| `cost_image_pricing` | `ImagePricing` | `*ImagePricing` | `type:text` | — | — |
| `cost_configured` | `Configured` | `bool` | — | 非空；默认 `false` | — |
| `cost_unit_price_microcredits` | `UnitPriceMicrocredits` | `int64` | — | 非空；默认 `0` | — |
| `cost_input_token_price_microcredits` | `InputTokenPriceMicrocredits` | `int64` | — | 非空；默认 `0` | — |
| `cost_output_token_price_microcredits` | `OutputTokenPriceMicrocredits` | `int64` | — | 非空；默认 `0` | — |
| `cost_cached_token_price_microcredits` | `CachedTokenPriceMicrocredits` | `int64` | — | 非空；默认 `0` | — |
| `cost_cache_write_token_price_microcredits` | `CacheWriteTokenPriceMicrocredits` | `int64` | — | 非空；默认 `0` | — |
| `cost_reference_video_unit_price_microcredits` | `ReferenceVideoUnitPriceMicrocredits` | `int64` | — | 非空；默认 `0` | — |
| `cost_reference_video_output_token_price_microcredits` | `ReferenceVideoOutputTokenPriceMicrocredits` | `int64` | — | 非空；默认 `0` | — |
| `cost_billing_mode` | `CostBillingMode` | `string` | `size:32` | 非空；默认 `''` | — |
| `cost_quantity` | `CostQuantity` | `int64` | — | 非空；默认 `0` | — |
| `cost_video_formula_tokens` | `CostVideoFormulaTokens` | `int64` | — | 非空；默认 `0` | — |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_billing_orders_user_id` `idx_billing_user_idempotency`（唯一，复合） |
| `billing_account_id` | `BillingAccountID` | `string` | `size:80` | — | `idx_billing_orders_billing_account_id` |
| `team_id` | `TeamID` | `string` | `size:36` | — | `idx_billing_orders_team_id` |
| `membership_id` | `MembershipID` | `string` | `size:36` | — | `idx_billing_orders_membership_id` |
| `idempotency_key` | `IdempotencyKey` | `string` | `size:160` | — | `idx_billing_user_idempotency`（唯一，复合） |
| `task_id` | `TaskID` | `string` | `size:36` | — | `idx_billing_orders_task_id` |
| `channel_id` | `ChannelID` | `string` | `size:36` | — | `idx_billing_orders_channel_id` |
| `channel_model_id` | `ChannelModelID` | `string` | `size:36` | — | `idx_billing_orders_channel_model_id` |
| `price_tier_id` | `PriceTierID` | `string` | `size:36` | — | `idx_billing_orders_price_tier_id` |
| `price_tier_version` | `PriceTierVersion` | `int64` | — | — | — |
| `price_selector_json` | `PriceSelectorJSON` | `string` | `type:text` | — | — |
| `model` | `Model` | `string` | `size:120` | — | `idx_billing_orders_model` |
| `capability` | `Capability` | `string` | `size:32` | — | `idx_billing_orders_capability` |
| `scene` | `Scene` | `string` | `size:80` | — | `idx_billing_orders_scene` |
| `billing_mode` | `BillingMode` | `string` | `size:32` | — | — |
| `price_version` | `PriceVersion` | `int64` | — | — | — |
| `unit_price_microcredits` | `UnitPriceMicrocredits` | `int64` | — | — | — |
| `multiplier_basis_points` | `MultiplierBasisPoints` | `int64` | — | — | — |
| `user_group` | `UserGroup` | `string` | `size:40` | 非空；默认 `''` | — |
| `price_currency` | `PriceCurrency` | `string` | `size:16` | 非空；默认 `''` | — |
| `currency_rate_microcredits` | `CurrencyRateMicrocredits` | `int64` | — | 非空；默认 `0` | — |
| `quantity` | `Quantity` | `int64` | — | — | — |
| `amount_microcredits` | `AmountMicrocredits` | `int64` | — | — | — |
| `reserved_amount_microcredits` | `ReservedAmountMicrocredits` | `int64` | — | — | — |
| `charge_limit_set` | `ChargeLimitSet` | `bool` | — | 非空；默认 `false` | — |
| `charge_limit_microcredits` | `ChargeLimitMicrocredits` | `int64` | — | — | — |
| `uncapped_amount_microcredits` | `UncappedAmountMicrocredits` | `int64` | — | 非空；默认 `0` | — |
| `actual_amount_microcredits` | `ActualAmountMicrocredits` | `int64` | — | — | — |
| `refunded_amount_microcredits` | `RefundedAmountMicrocredits` | `int64` | — | — | — |
| `image_reserved_microcredits` | `ImageReservedMicrocredits` | `int64` | — | 非空；默认 `0` | — |
| `video_reserved_microcredits` | `VideoReservedMicrocredits` | `int64` | — | 非空；默认 `0` | — |
| `image_actual_microcredits` | `ImageActualMicrocredits` | `int64` | — | 非空；默认 `0` | — |
| `video_actual_microcredits` | `VideoActualMicrocredits` | `int64` | — | 非空；默认 `0` | — |
| `input_token_price_microcredits` | `InputTokenPriceMicrocredits` | `int64` | — | — | — |
| `output_token_price_microcredits` | `OutputTokenPriceMicrocredits` | `int64` | — | — | — |
| `cached_token_price_microcredits` | `CachedTokenPriceMicrocredits` | `int64` | — | — | — |
| `cache_write_token_price_microcredits` | `CacheWriteTokenPriceMicrocredits` | `int64` | — | 非空；默认 `0` | — |
| `token_price_rules_json` | `TokenPriceRulesJSON` | `string` | `type:text` | 非空；默认 `''` | — |
| `token_price_rule` | `TokenPriceRule` | `int` | — | 非空；默认 `0` | — |
| `input_tokens` | `InputTokens` | `int64` | — | — | — |
| `output_tokens` | `OutputTokens` | `int64` | — | — | — |
| `cached_tokens` | `CachedTokens` | `int64` | — | — | — |
| `cache_write_tokens` | `CacheWriteTokens` | `int64` | — | 非空；默认 `0` | — |
| `video_formula_tokens` | `VideoFormulaTokens` | `int64` | — | 非空；默认 `0` | — |
| `reference_video_count` | `ReferenceVideoCount` | `int` | — | 非空；默认 `0` | — |
| `reference_video_millis` | `ReferenceVideoMillis` | `int64` | — | 非空；默认 `0` | — |
| `reference_video_billed` | `ReferenceVideoBilled` | `bool` | — | 非空；默认 `false` | — |
| `usage_source` | `UsageSource` | `string` | `size:32` | 非空；默认 `''` | — |
| `usage_available` | `UsageAvailable` | `bool` | — | — | — |
| `status` | `Status` | `BillingStatus` | `size:24` | — | `idx_billing_orders_status` |
| `provider_request_id` | `ProviderRequestID` | `string` | `size:160` | — | `idx_billing_orders_provider_request_id` |
| `error` | `Error` | `string` | `size:1000` | — | — |
| `resolved_by` | `ResolvedBy` | `string` | `size:36` | — | `idx_billing_orders_resolved_by` |
| `resolution_note` | `ResolutionNote` | `string` | `size:500` | — | — |
| `started_at` | `StartedAt` | `*time.Time` | — | — | — |
| `settled_at` | `SettledAt` | `*time.Time` | — | — | — |
| `refunded_at` | `RefundedAt` | `*time.Time` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | `idx_billing_orders_created_at` |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_billing_user_idempotency`：唯一；列：`user_id`、`idempotency_key`。

## redeem_batches

来源：`backend/internal/model/models_finance.go:135-150`（结构体 `RedeemBatch`），14 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `amount_microcredits` | `AmountMicrocredits` | `int64` | — | — | — |
| `count` | `Count` | `int` | — | — | — |
| `note` | `Note` | `string` | `size:500` | — | — |
| `one_per_user` | `OnePerUser` | `bool` | — | 非空；默认 `false` | — |
| `allowed_capability` | `AllowedCapability` | `string` | `size:24` | 非空；默认 `''` | — |
| `created_by` | `CreatedBy` | `string` | `size:36` | — | `idx_redeem_batches_created_by` |
| `codes_cipher` | `CodesCipher` | `string` | `type:text` | — | — |
| `expires_at` | `ExpiresAt` | `*time.Time` | — | — | `idx_redeem_batches_expires_at` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | `idx_redeem_batches_created_at` |
| `available_count` | `AvailableCount` | `int64` | — | 只读；不由 AutoMigrate 建 | — |
| `redeemed_count` | `RedeemedCount` | `int64` | — | 只读；不由 AutoMigrate 建 | — |
| `disabled_count` | `DisabledCount` | `int64` | — | 只读；不由 AutoMigrate 建 | — |
| `expired_count` | `ExpiredCount` | `int64` | — | 只读；不由 AutoMigrate 建 | — |

## redeem_codes

来源：`backend/internal/model/models_finance.go:152-165`（结构体 `RedeemCode`），12 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `batch_id` | `BatchID` | `string` | `size:36` | — | `idx_redeem_codes_batch_id` `idx_redeem_codes_batch_status`（复合） `idx_redeem_codes_batch_created`（复合） `idx_redeem_codes_batch_status_user`（复合） |
| `code_hash` | `CodeHash` | `string` | `size:64` | 唯一 | `idx_redeem_codes_code_hash`（唯一） |
| `code_suffix` | `CodeSuffix` | `string` | `size:4` | — | — |
| `amount_microcredits` | `AmountMicrocredits` | `int64` | — | — | — |
| `status` | `Status` | `RedeemCodeStatus` | `size:24` | — | `idx_redeem_codes_batch_status`（复合） `idx_redeem_codes_batch_status_user`（复合） `idx_redeem_codes_status` |
| `redeemed_by` | `RedeemedBy` | `string` | `size:36` | — | `idx_redeem_codes_batch_status_user`（复合） `idx_redeem_codes_redeemed_by` |
| `redeemed_at` | `RedeemedAt` | `*time.Time` | — | — | — |
| `redeemed_ip` | `RedeemedIP` | `string` | `size:64` | — | — |
| `expires_at` | `ExpiresAt` | `*time.Time` | — | — | `idx_redeem_codes_expires_at` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | `idx_redeem_codes_batch_created`（复合） |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_redeem_codes_batch_status`：列：`batch_id`、`status`。
- `idx_redeem_codes_batch_created`：列：`batch_id`、`created_at`。
- `idx_redeem_codes_batch_status_user`：列：`batch_id`、`status`、`redeemed_by`。

## credit_transfers

来源：`backend/internal/model/team_wallet.go:61-73`（结构体 `CreditTransfer`），11 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `team_id` | `TeamID` | `string` | `size:36` | — | `idx_credit_transfers_team_id` `idx_team_transfer_idempotency`（唯一，复合） |
| `actor_user_id` | `ActorUserID` | `string` | `size:36` | — | `idx_team_transfer_idempotency`（唯一，复合） |
| `operation` | `Operation` | `string` | `size:32` | — | — |
| `source_account_id` | `SourceAccountID` | `string` | `size:80` | — | `idx_credit_transfers_source_account_id` |
| `target_account_id` | `TargetAccountID` | `string` | `size:80` | — | `idx_credit_transfers_target_account_id` |
| `amount_microcredits` | `AmountMicrocredits` | `int64` | — | — | — |
| `idempotency_key` | `IdempotencyKey` | `string` | `size:160` | — | `idx_team_transfer_idempotency`（唯一，复合） |
| `request_hash` | `RequestHash` | `string` | `size:64` | — | — |
| `billing_order_id` | `BillingOrderID` | `string` | `size:36` | — | `idx_credit_transfers_billing_order_id` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |

索引明细：

- `idx_team_transfer_idempotency`：唯一；列：`team_id`、`actor_user_id`、`idempotency_key`。

## 来源

- [1] [oss] ddcat-ai/open-ai-canvas（MIT）commit `037b58332f972d37f3d37f5ac29c629d664079d4` 的 `backend/internal/model/`：各表的「来源」行给出结构体所在的文件与行号。表名、列名、索引名的派生规则与「哪些字段会成列」的判断，移植自 GORM v1.31.2 的 `schema/naming.go`、`schema/field.go`、`schema/index.go` 和 jinzhu/inflection v1.0.0。
