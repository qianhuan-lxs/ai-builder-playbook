# chatwoot 表结构：数据导入导出

> 表由 Rails 迁移创建，`db/schema.rb` 是 ActiveRecord 的结构转储，本文件逐列照录各表 create_table 块里的列、索引、检查约束与文件尾部的数据库外键，由 `scripts/extract/support-chatwoot.mjs` 从源码提取，不做概括。 [1]

> 基线：chatwoot/chatwoot @ c9204f1（主体 MIT Expat；`enterprise/` 目录 Enterprise License）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 5 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：`db/schema.rb` 里 create_table 块的列，照源码顺序。块内不写 id 列——create_table 未写 `id:` 选项时 ActiveRecord 自动加 `id`（bigserial 主键自增），写 `id: :serial` 时为 serial（integer 自增），写 `id: false` 时没有 id 列（全库仅 `portals_members`）。
- **类型**：ActiveRecord 迁移类型名，照源码写法。对应 PostgreSQL 类型（Rails 8.0 postgresql_adapter 的 NATIVE_DATABASE_TYPES）：string→character varying（默认限长 255，`limit:` 非 255 才写进转储）、text→text、integer→integer、bigint→bigint、float→float（float8）、decimal→decimal(p,s)、datetime→timestamp、boolean→boolean、json/jsonb→json/jsonb、date→date、uuid→uuid、vector→vector（pgvector，`limit:` 是维数）。
- **类型修饰**：照录转储里的 `limit:`（varchar 限长或向量维数）、`precision:`/`scale:`（decimal）、`array:true`（PostgreSQL 数组列）、`precision:nil`（timestamp 不带精度声明）；「—」表示没有修饰。
- **约束与默认值**：`null: false` 记「非空」；`default:` 照录转储的字面量——`'…'` 是文本默认值，`{}`/`[…]` 是 jsonb（数组）默认值的 Ruby 写法，`CURRENT_TIMESTAMP`/`gen_random_uuid()` 这类来自 lambda 写法的默认值是数据库函数；外键来自文件尾的 add_foreign_key（未声明的引用不标，on_delete 行为写在括号里）；检查约束来自 t.check_constraint。
- **索引**：名字照录 t.index 的 `name:`。单列索引标在列上并带（唯一）/（带条件）标记；复合、带条件、表达式（t.index 第一个参数是表达式字符串而非列数组）、非 btree 索引同时在「索引明细」展开列顺序、条件与访问方法。

## data_imports

来源：`db/schema.rb:1339-1364`（create_table 块），22 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `bigint` | — | 非空 | `index_data_imports_on_account_id` |
| `data_type` | `string` | — | 非空 | — |
| `status` | `integer` | — | 非空；默认 `0` | — |
| `processing_errors` | `text` | — | — | — |
| `total_records` | `integer` | — | — | — |
| `processed_records` | `integer` | — | — | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `name` | `string` | — | — | — |
| `source_type` | `string` | — | — | — |
| `source_provider` | `string` | — | — | `index_data_imports_on_source_provider` |
| `import_types` | `jsonb` | — | 非空；默认 `[]` | — |
| `initiated_by_id` | `integer` | — | — | `index_data_imports_on_initiated_by_id` |
| `access_token` | `text` | — | — | — |
| `source_metadata` | `jsonb` | — | 非空；默认 `{}` | — |
| `stats` | `jsonb` | — | 非空；默认 `{}` | — |
| `cursor` | `jsonb` | — | 非空；默认 `{}` | — |
| `started_at` | `datetime` | — | — | — |
| `completed_at` | `datetime` | — | — | — |
| `abandoned_at` | `datetime` | — | — | — |
| `last_error_at` | `datetime` | — | — | — |

## data_import_items

来源：`db/schema.rb:1302-1321`（create_table 块），14 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | `index_pending_data_import_items`（复合，带条件） |
| `data_import_id` | `bigint` | — | 非空 | `index_pending_data_import_items`（复合，带条件） `idx_data_import_items_on_import_and_source`（唯一，复合） `index_data_import_items_on_data_import_id` |
| `source_provider` | `string` | — | 非空 | `idx_data_import_items_on_source`（复合） |
| `source_object_type` | `string` | — | 非空 | `idx_data_import_items_on_import_and_source`（唯一，复合） `idx_data_import_items_on_source`（复合） |
| `source_object_id` | `string` | — | 非空 | `idx_data_import_items_on_import_and_source`（唯一，复合） `idx_data_import_items_on_source`（复合） |
| `status` | `integer` | — | 非空；默认 `0` | — |
| `chatwoot_record_type` | `string` | — | — | `idx_data_import_items_on_record`（复合） |
| `chatwoot_record_id` | `bigint` | — | — | `idx_data_import_items_on_record`（复合） |
| `attempt_count` | `integer` | — | 非空；默认 `0` | — |
| `last_error_code` | `string` | — | — | — |
| `last_error_message` | `text` | — | — | — |
| `metadata` | `jsonb` | — | 非空；默认 `{}` | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

索引明细：

- `index_pending_data_import_items`：列：`data_import_id`、`id`（照声明顺序）；条件 `"(status = 0)"`。
- `idx_data_import_items_on_record`：列：`chatwoot_record_type`、`chatwoot_record_id`（照声明顺序）。
- `idx_data_import_items_on_import_and_source`：唯一；列：`data_import_id`、`source_object_type`、`source_object_id`（照声明顺序）。
- `idx_data_import_items_on_source`：列：`source_provider`、`source_object_type`、`source_object_id`（照声明顺序）。

## data_import_mappings

来源：`db/schema.rb:1323-1337`（create_table 块），11 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `integer` | — | 非空 | `idx_data_import_mappings_on_account_and_source`（唯一，复合） |
| `data_import_id` | `bigint` | — | 非空 | `index_data_import_mappings_on_data_import_id` |
| `source_provider` | `string` | — | 非空 | `idx_data_import_mappings_on_account_and_source`（唯一，复合） |
| `source_object_type` | `string` | — | 非空 | `idx_data_import_mappings_on_account_and_source`（唯一，复合） |
| `source_object_id` | `string` | — | 非空 | `idx_data_import_mappings_on_account_and_source`（唯一，复合） |
| `chatwoot_record_type` | `string` | — | 非空 | `idx_data_import_mappings_on_record`（复合） |
| `chatwoot_record_id` | `bigint` | — | 非空 | `idx_data_import_mappings_on_record`（复合） |
| `metadata` | `jsonb` | — | 非空；默认 `{}` | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

索引明细：

- `idx_data_import_mappings_on_account_and_source`：唯一；列：`account_id`、`source_provider`、`source_object_type`、`source_object_id`（照声明顺序）。
- `idx_data_import_mappings_on_record`：列：`chatwoot_record_type`、`chatwoot_record_id`（照声明顺序）。

## data_import_errors

来源：`db/schema.rb:1287-1300`（create_table 块），10 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `data_import_id` | `bigint` | — | 非空 | `index_data_import_errors_on_data_import_id` |
| `data_import_item_id` | `bigint` | — | — | `index_data_import_errors_on_data_import_item_id` |
| `source_object_type` | `string` | — | — | `idx_data_import_errors_on_source`（复合） |
| `source_object_id` | `string` | — | — | `idx_data_import_errors_on_source`（复合） |
| `error_code` | `string` | — | 非空 | — |
| `message` | `text` | — | — | — |
| `details` | `jsonb` | — | 非空；默认 `{}` | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

索引明细：

- `idx_data_import_errors_on_source`：列：`source_object_type`、`source_object_id`（照声明顺序）。

## data_exports

来源：`db/schema.rb:1265-1285`（create_table 块），17 列。数据库外键声明在文件尾的 add_foreign_key（db/schema.rb:1916、1917）。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | `index_data_exports_on_account_id_and_id`（复合） |
| `account_id` | `bigint` | — | 非空；外键 → `accounts.id` | `index_data_exports_on_account_id_and_id`（复合） |
| `initiated_by_id` | `bigint` | — | 外键 → `users.id`（删除置空） | `index_data_exports_on_initiated_by_id` |
| `name` | `string` | — | 非空 | — |
| `data_type` | `string` | — | 非空；默认 `'contacts'` | — |
| `status` | `integer` | — | 非空；默认 `0` | — |
| `export_options` | `jsonb` | — | 非空；默认 `{}` | — |
| `active_run_id` | `string` | — | — | — |
| `processed_records` | `integer` | — | 非空；默认 `0` | — |
| `total_records` | `integer` | — | — | — |
| `error_message` | `text` | — | — | — |
| `started_at` | `datetime` | — | — | — |
| `completed_at` | `datetime` | — | — | `index_data_exports_on_unexpired_completion`（带条件） |
| `notification_sent_at` | `datetime` | — | — | — |
| `artifacts_expired_at` | `datetime` | — | — | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

索引明细：

- `index_data_exports_on_account_id_and_id`：列：`account_id`、`id`（照声明顺序）。
- `index_data_exports_on_unexpired_completion`：条件 `"(artifacts_expired_at IS NULL)"`。

## 来源

- [1] [oss] chatwoot/chatwoot @ commit `c9204f1`（主体 MIT Expat；`enterprise/` 目录为专有 Enterprise License）的 `db/schema.rb`：各表的「来源」行给出 create_table 块的行号范围；数据库外键集中在文件尾部 add_foreign_key，行号写在各表的备注里。id 列等隐含定义的规则出自 Rails 8.0 的 postgresql_adapter（NATIVE_DATABASE_TYPES）与 create_table 的默认主键行为。
