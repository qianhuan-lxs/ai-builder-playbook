# chatwoot 表结构：平台与集成

> 表由 Rails 迁移创建，`db/schema.rb` 是 ActiveRecord 的结构转储，本文件逐列照录各表 create_table 块里的列、索引、检查约束与文件尾部的数据库外键，由 `scripts/extract/support-chatwoot.mjs` 从源码提取，不做概括。 [1]

> 基线：chatwoot/chatwoot @ c9204f1（主体 MIT Expat；`enterprise/` 目录 Enterprise License）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 8 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：`db/schema.rb` 里 create_table 块的列，照源码顺序。块内不写 id 列——create_table 未写 `id:` 选项时 ActiveRecord 自动加 `id`（bigserial 主键自增），写 `id: :serial` 时为 serial（integer 自增），写 `id: false` 时没有 id 列（全库仅 `portals_members`）。
- **类型**：ActiveRecord 迁移类型名，照源码写法。对应 PostgreSQL 类型（Rails 8.0 postgresql_adapter 的 NATIVE_DATABASE_TYPES）：string→character varying（默认限长 255，`limit:` 非 255 才写进转储）、text→text、integer→integer、bigint→bigint、float→float（float8）、decimal→decimal(p,s)、datetime→timestamp、boolean→boolean、json/jsonb→json/jsonb、date→date、uuid→uuid、vector→vector（pgvector，`limit:` 是维数）。
- **类型修饰**：照录转储里的 `limit:`（varchar 限长或向量维数）、`precision:`/`scale:`（decimal）、`array:true`（PostgreSQL 数组列）、`precision:nil`（timestamp 不带精度声明）；「—」表示没有修饰。
- **约束与默认值**：`null: false` 记「非空」；`default:` 照录转储的字面量——`'…'` 是文本默认值，`{}`/`[…]` 是 jsonb（数组）默认值的 Ruby 写法，`CURRENT_TIMESTAMP`/`gen_random_uuid()` 这类来自 lambda 写法的默认值是数据库函数；外键来自文件尾的 add_foreign_key（未声明的引用不标，on_delete 行为写在括号里）；检查约束来自 t.check_constraint。
- **索引**：名字照录 t.index 的 `name:`。单列索引标在列上并带（唯一）/（带条件）标记；复合、带条件、表达式（t.index 第一个参数是表达式字符串而非列数组）、非 btree 索引同时在「索引明细」展开列顺序、条件与访问方法。

## platform_apps

来源：`db/schema.rb:1625-1629`（create_table 块），4 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `name` | `string` | — | 非空 | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

## platform_app_permissibles

来源：`db/schema.rb:1614-1623`（create_table 块），6 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `platform_app_id` | `bigint` | — | 非空 | `unique_permissibles_index`（唯一，复合） `index_platform_app_permissibles_on_platform_app_id` |
| `permissible_type` | `string` | — | 非空 | `index_platform_app_permissibles_on_permissibles`（复合） `unique_permissibles_index`（唯一，复合） |
| `permissible_id` | `bigint` | — | 非空 | `index_platform_app_permissibles_on_permissibles`（复合） `unique_permissibles_index`（唯一，复合） |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

索引明细：

- `index_platform_app_permissibles_on_permissibles`：列：`permissible_type`、`permissible_id`（照声明顺序）。
- `unique_permissibles_index`：唯一；列：`platform_app_id`、`permissible_id`、`permissible_type`（照声明顺序）。

## webhooks

来源：`db/schema.rb:1872-1883`（create_table 块），10 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `integer` | — | — | `index_webhooks_on_account_id_and_url`（唯一，复合） |
| `inbox_id` | `integer` | — | — | — |
| `url` | `text` | — | — | `index_webhooks_on_account_id_and_url`（唯一，复合） |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `webhook_type` | `integer` | — | 默认 `0` | — |
| `subscriptions` | `jsonb` | — | 默认 `["conversation_status_changed", "conversation_updated", "conversation_created", "contact_created", "contact_updated", "message_created", "message_updated", "webwidget_triggered"]` | — |
| `name` | `string` | — | — | — |
| `secret` | `string` | — | — | — |

索引明细：

- `index_webhooks_on_account_id_and_url`：唯一；列：`account_id`、`url`（照声明顺序）。

## integrations_hooks

来源：`db/schema.rb:1456-1467`（create_table 块），11 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `status` | `integer` | — | 默认 `1` | — |
| `inbox_id` | `integer` | — | — | — |
| `account_id` | `integer` | — | — | — |
| `app_id` | `string` | — | — | — |
| `hook_type` | `integer` | — | 默认 `0` | — |
| `reference_id` | `string` | — | — | — |
| `access_token` | `string` | — | — | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `settings` | `jsonb` | — | 默认 `{}` | — |

## dashboard_apps

来源：`db/schema.rb:1254-1263`（create_table 块），7 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `title` | `string` | — | 非空 | — |
| `content` | `jsonb` | — | 默认 `[]` | — |
| `account_id` | `bigint` | — | 非空 | `index_dashboard_apps_on_account_id` |
| `user_id` | `bigint` | — | — | `index_dashboard_apps_on_user_id` |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

## installation_configs

来源：`db/schema.rb:1446-1454`（create_table 块），6 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `name` | `string` | — | 非空；唯一 | `index_installation_configs_on_name_and_created_at`（唯一，复合） `index_installation_configs_on_name`（唯一） |
| `serialized_value` | `jsonb` | — | 非空；默认 `{}` | — |
| `created_at` | `datetime` | — | 非空 | `index_installation_configs_on_name_and_created_at`（唯一，复合） |
| `updated_at` | `datetime` | — | 非空 | — |
| `locked` | `boolean` | — | 非空；默认 `true` | — |

索引明细：

- `index_installation_configs_on_name_and_created_at`：唯一；列：`name`、`created_at`（照声明顺序）。

## shopify_custom_apps

来源：`db/schema.rb:1717-1730`（create_table 块），10 列。数据库外键声明在文件尾的 add_foreign_key（db/schema.rb:1919）。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `bigint` | — | 非空；唯一；外键 → `accounts.id` | `index_shopify_custom_apps_on_account_id`（唯一） |
| `shop_domain` | `string` | — | 非空；唯一 | `index_shopify_custom_apps_on_shop_domain`（唯一） |
| `client_id` | `string` | — | 非空；唯一 | `index_shopify_custom_apps_on_client_id`（唯一） |
| `client_secret` | `text` | — | 非空 | — |
| `install_url` | `text` | — | 非空 | — |
| `enabled` | `boolean` | — | 非空；默认 `true` | — |
| `installation_generation` | `integer` | — | 非空；默认 `0` | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

## platform_banners

来源：`db/schema.rb:1631-1639`（create_table 块），8 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `banner_message` | `text` | — | 非空 | — |
| `banner_type` | `integer` | — | 非空；默认 `0` | — |
| `active` | `boolean` | — | 非空；默认 `true` | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `title` | `string` | — | — | — |
| `video_url` | `string` | — | — | — |

## 来源

- [1] [oss] chatwoot/chatwoot @ commit `c9204f1`（主体 MIT Expat；`enterprise/` 目录为专有 Enterprise License）的 `db/schema.rb`：各表的「来源」行给出 create_table 块的行号范围；数据库外键集中在文件尾部 add_foreign_key，行号写在各表的备注里。id 列等隐含定义的规则出自 Rails 8.0 的 postgresql_adapter（NATIVE_DATABASE_TYPES）与 create_table 的默认主键行为。
