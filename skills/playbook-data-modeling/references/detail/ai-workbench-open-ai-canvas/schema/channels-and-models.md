# open-ai-canvas 表结构：模型渠道与逻辑模型

> 表由 GORM AutoMigrate 按结构体创建，本文件逐列照录结构体定义，由 `scripts/extract/open-ai-canvas.mjs` 从源码提取，不做概括。 [1]

> 基线：ddcat-ai/open-ai-canvas @ 037b5833（MIT；本地完整克隆）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

本子域 12 张表。读法与取舍见 [channels-and-models](../channels-and-models.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：GORM 的列名。没有 `column:` 标签时，由字段名按蛇形规则派生。
- **类型标签**：照录 `gorm` 标签里的 `type`、`size`、`precision`、`scale`；写「—」表示没有标签，数据库里的列类型由 GORM 按 Go 类型决定。
- **约束与默认值**：来自标签，以及 GORM 的两个隐含规则——名为 `ID` 的整数主键默认自增，名为 `CreatedAt` / `UpdatedAt` 的时间列由 GORM 自动写入。
- **索引**：名字来自 `index` / `uniqueIndex` 标签；没起名时 GORM 生成 `idx_<表名>_<列名>`。

## model_channels

来源：`backend/internal/model/models_channel.go:9-36`（结构体 `ModelChannel`），21 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `website_id` | `WebsiteID` | `string` | `size:36` | 非空；默认 `''` | `idx_model_channels_website_id` |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `user_id` | `UserID` | `string` | `size:36` | — | `idx_model_channels_user_id` |
| `scope` | `Scope` | `ChannelScope` | `size:24` | — | `idx_model_channels_scope` |
| `enabled` | `Enabled` | `bool` | — | — | `idx_model_channels_enabled` |
| `name` | `Name` | `string` | `size:80` | — | — |
| `public_alias` | `PublicAlias` | `string` | `size:80` | 非空；默认 `''` | — |
| `sort_order` | `SortOrder` | `int` | — | 非空；默认 `0` | — |
| `base_url` | `BaseURL` | `string` | — | — | — |
| `api_key` | `APIKey` | `string` | — | — | — |
| `secret_key` | `SecretKey` | `string` | — | — | — |
| `api_format` | `APIFormat` | `string` | `size:24` | — | — |
| `concurrency_limit` | `ConcurrencyLimit` | `int` | — | — | — |
| `proxy_url` | `ProxyURL` | `string` | `size:512` | — | — |
| `models_json` | `ModelsJSON` | `string` | `type:text` | — | — |
| `retired_models_json` | `RetiredModelsJSON` | `string` | `type:text` | — | — |
| `headers_json` | `HeadersJSON` | `string` | `type:text` | — | — |
| `catalog_provider_id` | `CatalogProviderID` | `string` | `size:64` | 非空；默认 `''` | `idx_model_channels_catalog_provider_id` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |
| `deleted_at` | `DeletedAt` | `gorm.DeletedAt` | — | 软删除标记 | `idx_model_channels_deleted_at` |

## channel_models

来源：`backend/internal/model/models_channel.go:43-84`（结构体 `ChannelModel`），30 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `channel_id` | `ChannelID` | `string` | `size:36` | — | `idx_channel_models_channel_id` `idx_channel_model_key_active`（唯一，复合，带条件） |
| `model_key` | `ModelKey` | `string` | `size:120` | — | `idx_channel_model_key_active`（唯一，复合，带条件） |
| `provider_model_key` | `ProviderModelKey` | `string` | `size:120` | — | — |
| `display_name` | `DisplayName` | `string` | `size:160` | — | — |
| `channel_label` | `ChannelLabel` | `string` | `size:80` | 非空；默认 `''` | — |
| `tags` | `Tags` | `[]ChannelModelTag` | `type:text` | 非空；默认 `'[]'` | — |
| `description` | `Description` | `string` | `size:500` | 非空；默认 `''` | — |
| `sort_order` | `SortOrder` | `int` | — | 非空；默认 `0` | — |
| `icon` | `Icon` | `string` | `size:80` | — | — |
| `capability` | `Capability` | `string` | `size:32` | — | `idx_channel_models_capability` |
| `protocol` | `Protocol` | `ChannelInterfaceType` | `size:64` | — | `idx_channel_models_protocol` |
| `protocol_release` | `ProtocolRelease` | `string` | `size:64` | — | `idx_channel_models_protocol_release` |
| `billing_mode` | `BillingMode` | `string` | `size:32` | — | — |
| `unit_price_microcredits` | `UnitPriceMicrocredits` | `int64` | — | — | — |
| `input_token_price_microcredits` | `InputTokenPriceMicrocredits` | `int64` | — | — | — |
| `output_token_price_microcredits` | `OutputTokenPriceMicrocredits` | `int64` | — | — | — |
| `cached_token_price_microcredits` | `CachedTokenPriceMicrocredits` | `int64` | — | — | — |
| `cache_write_token_price_microcredits` | `CacheWriteTokenPriceMicrocredits` | `int64` | — | 非空；默认 `0` | — |
| `price_configured` | `PriceConfigured` | `bool` | — | — | `idx_channel_models_price_configured` |
| `enabled` | `Enabled` | `bool` | — | — | `idx_channel_models_enabled` |
| `price_version` | `PriceVersion` | `int64` | — | — | — |
| `price_currency` | `PriceCurrency` | `string` | `size:16` | 非空；默认 `credits` | — |
| `capability_config_json` | `CapabilityConfigJSON` | `string` | `type:text` | — | — |
| `capability_version` | `CapabilityVersion` | `int64` | — | — | — |
| `catalog_model_key` | `CatalogModelKey` | `string` | `size:120` | 非空；默认 `''` | — |
| `reference_video_billing` | `ReferenceVideoBilling` | `bool` | — | 非空；默认 `false` | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |
| `deleted_at` | `DeletedAt` | `gorm.DeletedAt` | — | 软删除标记 | `idx_channel_models_deleted_at` |

索引明细：

- `idx_channel_model_key_active`：唯一；列：`channel_id`、`model_key`；`where:deleted_at IS NULL`。

## channel_model_price_tiers

来源：`backend/internal/model/models_channel.go:91-122`（结构体 `ChannelModelPriceTier`），33 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `image_pricing` | `ImagePricing` | `*ImagePricing` | `type:text` | — | — |
| `cost_image_pricing` | `ImagePricing` | `*ImagePricing` | `type:text` | — | — |
| `cost_configured` | `Configured` | `bool` | — | 非空；默认 `false` | — |
| `cost_unit_price_microcredits` | `UnitPriceMicrocredits` | `int64` | — | 非空；默认 `0` | — |
| `cost_input_token_price_microcredits` | `InputTokenPriceMicrocredits` | `int64` | — | 非空；默认 `0` | — |
| `cost_output_token_price_microcredits` | `OutputTokenPriceMicrocredits` | `int64` | — | 非空；默认 `0` | — |
| `cost_cached_token_price_microcredits` | `CachedTokenPriceMicrocredits` | `int64` | — | 非空；默认 `0` | — |
| `cost_cache_write_token_price_microcredits` | `CacheWriteTokenPriceMicrocredits` | `int64` | — | 非空；默认 `0` | — |
| `cost_reference_video_unit_price_microcredits` | `ReferenceVideoUnitPriceMicrocredits` | `int64` | — | 非空；默认 `0` | — |
| `cost_reference_video_output_token_price_microcredits` | `ReferenceVideoOutputTokenPriceMicrocredits` | `int64` | — | 非空；默认 `0` | — |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `channel_model_id` | `ChannelModelID` | `string` | `size:36` | — | `idx_channel_model_price_tiers_channel_model_id` `idx_channel_model_price_tier_active`（唯一，复合，带条件） |
| `selector_key` | `SelectorKey` | `string` | `size:500` | 非空；默认 `{}` | `idx_channel_model_price_tier_active`（唯一，复合，带条件） |
| `selector_json` | `SelectorJSON` | `string` | `type:text` | 非空；默认 `{}` | — |
| `resolution` | `Resolution` | `string` | `size:24` | 非空；默认 `*` | — |
| `video_seconds` | `VideoSeconds` | `int` | — | 非空；默认 `0` | — |
| `provider_model_key` | `ProviderModelKey` | `string` | `size:120` | — | — |
| `billing_mode` | `BillingMode` | `string` | `size:32` | — | — |
| `unit_price_microcredits` | `UnitPriceMicrocredits` | `int64` | — | — | — |
| `input_token_price_microcredits` | `InputTokenPriceMicrocredits` | `int64` | — | — | — |
| `output_token_price_microcredits` | `OutputTokenPriceMicrocredits` | `int64` | — | — | — |
| `cached_token_price_microcredits` | `CachedTokenPriceMicrocredits` | `int64` | — | — | — |
| `cache_write_token_price_microcredits` | `CacheWriteTokenPriceMicrocredits` | `int64` | — | 非空；默认 `0` | — |
| `token_price_rules_enabled` | `TokenPriceRulesEnabled` | `bool` | — | 非空；默认 `false` | — |
| `token_price_rules` | `TokenPriceRules` | `[]TokenPriceRule` | `type:text` | 非空；默认 `'[]'` | — |
| `reference_video_unit_price_microcredits` | `ReferenceVideoUnitPriceMicrocredits` | `int64` | — | 非空；默认 `0` | — |
| `reference_video_output_token_price_microcredits` | `ReferenceVideoOutputTokenPriceMicrocredits` | `int64` | — | 非空；默认 `0` | — |
| `price_configured` | `PriceConfigured` | `bool` | — | — | `idx_channel_model_price_tiers_price_configured` |
| `enabled` | `Enabled` | `bool` | — | — | `idx_channel_model_price_tiers_enabled` |
| `price_version` | `PriceVersion` | `int64` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |
| `deleted_at` | `DeletedAt` | `gorm.DeletedAt` | — | 软删除标记 | `idx_channel_model_price_tiers_deleted_at` |

索引明细：

- `idx_channel_model_price_tier_active`：唯一；列：`channel_model_id`、`selector_key`；`where:deleted_at IS NULL`。

## channel_websites

来源：`backend/internal/model/channel_website.go:14-25`（结构体 `ChannelWebsite`），10 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `scope` | `Scope` | `ChannelScope` | `size:24` | — | `idx_channel_websites_scope` |
| `name` | `Name` | `string` | `size:80` | — | — |
| `base_url` | `BaseURL` | `string` | — | — | — |
| `api_format` | `APIFormat` | `string` | `size:24` | — | — |
| `proxy_url` | `ProxyURL` | `string` | `size:512` | — | — |
| `headers_json` | `HeadersJSON` | `string` | `type:text` | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |
| `deleted_at` | `DeletedAt` | `gorm.DeletedAt` | — | 软删除标记 | `idx_channel_websites_deleted_at` |

## channel_catalog_snapshots

来源：`backend/internal/model/channel_website.go:27-32`（结构体 `ChannelCatalogSnapshot`），4 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `channel_id` | `ChannelID` | `string` | `size:36` | 主键 | — |
| `source_digest` | `SourceDigest` | `string` | `size:64` | — | — |
| `models_json` | `ModelsJSON` | `string` | `type:text` | — | — |
| `read_at` | `ReadAt` | `time.Time` | — | — | — |

## channel_protocol_selections

来源：`backend/internal/model/channel_website.go:34-43`（结构体 `ChannelProtocolSelection`），8 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `uint64` | — | 主键；自增 | — |
| `website_id` | `WebsiteID` | `string` | `size:36` | — | `idx_website_protocol_selection`（复合） |
| `provider_model_key` | `ProviderModelKey` | `string` | `size:120` | — | `idx_website_protocol_selection`（复合） |
| `capability` | `Capability` | `string` | `size:32` | — | `idx_website_protocol_selection`（复合） |
| `protocol` | `Protocol` | `string` | `size:64` | — | — |
| `channel_model_id` | `ChannelModelID` | `string` | `size:36` | — | — |
| `actor_id` | `ActorID` | `string` | `size:36` | — | — |
| `selected_at` | `SelectedAt` | `time.Time` | — | — | — |

索引明细：

- `idx_website_protocol_selection`：列：`website_id`、`provider_model_key`、`capability`。

## logical_models

来源：`backend/internal/model/models_logical_model.go:13-43`（结构体 `LogicalModel`），23 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `image_pricing` | `ImagePricing` | `*ImagePricing` | `type:text` | — | — |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `code` | `Code` | `string` | `size:80` | 唯一 | `idx_logical_models_code`（唯一，带条件） |
| `name` | `Name` | `string` | `size:120` | — | — |
| `icon` | `Icon` | `string` | `size:80` | — | — |
| `description` | `Description` | `string` | `size:500` | — | — |
| `capability` | `Capability` | `string` | `size:32` | — | `idx_logical_models_capability` |
| `enabled` | `Enabled` | `bool` | — | — | `idx_logical_models_enabled` |
| `sort_order` | `SortOrder` | `int` | — | — | `idx_logical_models_sort_order` |
| `revision_sequence` | `RevisionSequence` | `int` | — | 非空；默认 `0` | — |
| `active_revision_id` | `ActiveRevisionID` | `string` | `size:36` | — | `idx_logical_models_active_revision_id` |
| `source_channel_model_id` | `SourceChannelModelID` | `string` | `size:36` | — | `idx_logical_models_source_channel_model_id` |
| `price_policy` | `PricePolicy` | `string` | `size:24` | 默认 `unified` | — |
| `billing_mode` | `BillingMode` | `string` | `size:32` | — | — |
| `unit_price_microcredits` | `UnitPriceMicrocredits` | `int64` | — | — | — |
| `input_price_microcredits` | `InputPriceMicrocredits` | `int64` | — | — | — |
| `output_price_microcredits` | `OutputPriceMicrocredits` | `int64` | — | — | — |
| `cached_price_microcredits` | `CachedPriceMicrocredits` | `int64` | — | — | — |
| `cache_write_price_microcredits` | `CacheWritePriceMicrocredits` | `int64` | — | 非空；默认 `0` | — |
| `legacy_model_ids_json` | `LegacyModelIDsJSON` | `string` | `type:text` | — | — |
| `archived_at` | `ArchivedAt` | `*time.Time` | — | — | `idx_logical_models_archived_at` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_logical_models_code`：唯一；`where:archived_at IS NULL`。

## logical_model_revisions

来源：`backend/internal/model/models_logical_model.go:46-54`（结构体 `LogicalModelRevision`），7 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `logical_model_id` | `LogicalModelID` | `string` | `size:36` | — | `idx_logical_model_revisions_logical_model_id` `idx_logical_revision_version`（唯一，复合） |
| `version` | `Version` | `int` | — | — | `idx_logical_revision_version`（唯一，复合） |
| `capability_spec_json` | `CapabilitySpecJSON` | `string` | `type:text` | — | — |
| `default_options_json` | `DefaultOptionsJSON` | `string` | `type:text` | — | — |
| `created_by` | `CreatedBy` | `string` | `size:36` | — | `idx_logical_model_revisions_created_by` |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |

索引明细：

- `idx_logical_revision_version`：唯一；列：`logical_model_id`、`version`。

## logical_model_routes

来源：`backend/internal/model/models_logical_model.go:56-65`（结构体 `LogicalModelRoute`），8 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `logical_model_revision_id` | `LogicalModelRevisionID` | `string` | `size:36` | — | `idx_logical_model_routes_logical_model_revision_id` `idx_logical_route_member`（唯一，复合） |
| `channel_model_id` | `ChannelModelID` | `string` | `size:36` | — | `idx_logical_route_member`（唯一，复合） `idx_logical_model_routes_channel_model_id` |
| `enabled` | `Enabled` | `bool` | — | — | `idx_logical_model_routes_enabled` |
| `priority` | `Priority` | `int` | — | — | `idx_logical_model_routes_priority` |
| `weight` | `Weight` | `int` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_logical_route_member`：唯一；列：`logical_model_revision_id`、`channel_model_id`。

## route_attempts

来源：`backend/internal/model/models_logical_model.go:67-85`（结构体 `RouteAttempt`），17 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `task_id` | `TaskID` | `string` | `size:36` | — | `idx_route_attempts_task_id` `idx_route_attempt_run_number`（唯一，复合） |
| `route_run` | `RouteRun` | `int` | — | — | `idx_route_attempt_run_number`（唯一，复合） `idx_route_attempts_route_run` |
| `attempt_number` | `AttemptNumber` | `int` | — | — | `idx_route_attempt_run_number`（唯一，复合） |
| `logical_model_id` | `LogicalModelID` | `string` | `size:36` | — | `idx_route_attempts_logical_model_id` |
| `logical_model_revision_id` | `LogicalModelRevisionID` | `string` | `size:36` | — | `idx_route_attempts_logical_model_revision_id` |
| `route_id` | `RouteID` | `string` | `size:36` | — | `idx_route_attempts_route_id` |
| `channel_model_id` | `ChannelModelID` | `string` | `size:36` | — | `idx_route_attempts_channel_model_id` |
| `channel_id` | `ChannelID` | `string` | `size:36` | — | `idx_route_attempts_channel_id` |
| `status` | `Status` | `string` | `size:32` | — | `idx_route_attempts_status` |
| `dispatch_state` | `DispatchState` | `string` | `size:32` | — | `idx_route_attempts_dispatch_state` |
| `provider_request_id` | `ProviderRequestID` | `string` | `size:160` | — | `idx_route_attempts_provider_request_id` |
| `protocol_binding_json` | `ProtocolBindingJSON` | `string` | `type:text` | — | — |
| `failure_code` | `FailureCode` | `string` | `size:80` | — | — |
| `failure_message` | `FailureMessage` | `string` | `size:1000` | — | — |
| `started_at` | `StartedAt` | `time.Time` | — | — | — |
| `completed_at` | `CompletedAt` | `*time.Time` | — | — | — |

索引明细：

- `idx_route_attempt_run_number`：唯一；列：`task_id`、`route_run`、`attempt_number`。

## id_sequences

来源：`backend/internal/model/models_logical_model.go:7-11`（结构体 `IDSequence`），3 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `name` | `Name` | `string` | `size:40` | 主键 | — |
| `value` | `Value` | `int64` | — | — | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

## model_pricings

来源：`backend/internal/model/models_finance.go:167-181`（结构体 `ModelPricing`），13 列。

| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `ID` | `string` | `size:36` | 主键 | — |
| `channel_id` | `ChannelID` | `string` | `size:36` | — | `idx_model_pricing_scope`（唯一，复合） |
| `model` | `Model` | `string` | `size:120` | — | `idx_model_pricing_scope`（唯一，复合） |
| `capability` | `Capability` | `string` | `size:32` | — | `idx_model_pricing_scope`（唯一，复合） |
| `currency` | `Currency` | `string` | `size:12` | — | — |
| `input_per_million_micros` | `InputPerMillionMicros` | `int64` | — | — | — |
| `output_per_million_micros` | `OutputPerMillionMicros` | `int64` | — | — | — |
| `cached_per_million_micros` | `CachedPerMillionMicros` | `int64` | — | — | — |
| `per_request_micros` | `PerRequestMicros` | `int64` | — | — | — |
| `per_media_micros` | `PerMediaMicros` | `int64` | — | — | — |
| `per_video_second_micros` | `PerVideoSecondMicros` | `int64` | — | — | — |
| `created_at` | `CreatedAt` | `time.Time` | — | 自动记录创建时间 | — |
| `updated_at` | `UpdatedAt` | `time.Time` | — | 自动记录更新时间 | — |

索引明细：

- `idx_model_pricing_scope`：唯一；列：`channel_id`、`model`、`capability`。

## 来源

- [1] [oss] ddcat-ai/open-ai-canvas（MIT）commit `037b58332f972d37f3d37f5ac29c629d664079d4` 的 `backend/internal/model/`：各表的「来源」行给出结构体所在的文件与行号。表名、列名、索引名的派生规则与「哪些字段会成列」的判断，移植自 GORM v1.31.2 的 `schema/naming.go`、`schema/field.go`、`schema/index.go` 和 jinzhu/inflection v1.0.0。
