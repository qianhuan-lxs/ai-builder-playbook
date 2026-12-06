# chatwoot 表结构：报表与审计

> 表由 Rails 迁移创建，`db/schema.rb` 是 ActiveRecord 的结构转储，本文件逐列照录各表 create_table 块里的列、索引、检查约束与文件尾部的数据库外键，由 `scripts/extract/support-chatwoot.mjs` 从源码提取，不做概括。 [1]

> 基线：chatwoot/chatwoot @ c9204f1（主体 MIT Expat；`enterprise/` 目录 Enterprise License）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 3 张表。读法与取舍见 [reporting-rollup](../reporting-rollup.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：`db/schema.rb` 里 create_table 块的列，照源码顺序。块内不写 id 列——create_table 未写 `id:` 选项时 ActiveRecord 自动加 `id`（bigserial 主键自增），写 `id: :serial` 时为 serial（integer 自增），写 `id: false` 时没有 id 列（全库仅 `portals_members`）。
- **类型**：ActiveRecord 迁移类型名，照源码写法。对应 PostgreSQL 类型（Rails 8.0 postgresql_adapter 的 NATIVE_DATABASE_TYPES）：string→character varying（默认限长 255，`limit:` 非 255 才写进转储）、text→text、integer→integer、bigint→bigint、float→float（float8）、decimal→decimal(p,s)、datetime→timestamp、boolean→boolean、json/jsonb→json/jsonb、date→date、uuid→uuid、vector→vector（pgvector，`limit:` 是维数）。
- **类型修饰**：照录转储里的 `limit:`（varchar 限长或向量维数）、`precision:`/`scale:`（decimal）、`array:true`（PostgreSQL 数组列）、`precision:nil`（timestamp 不带精度声明）；「—」表示没有修饰。
- **约束与默认值**：`null: false` 记「非空」；`default:` 照录转储的字面量——`'…'` 是文本默认值，`{}`/`[…]` 是 jsonb（数组）默认值的 Ruby 写法，`CURRENT_TIMESTAMP`/`gen_random_uuid()` 这类来自 lambda 写法的默认值是数据库函数；外键来自文件尾的 add_foreign_key（未声明的引用不标，on_delete 行为写在括号里）；检查约束来自 t.check_constraint。
- **索引**：名字照录 t.index 的 `name:`。单列索引标在列上并带（唯一）/（带条件）标记；复合、带条件、表达式（t.index 第一个参数是表达式字符串而非列数组）、非 btree 索引同时在「索引明细」展开列顺序、条件与访问方法。

## reporting_events

来源：`db/schema.rb:1678-1699`（create_table 块），12 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `name` | `string` | — | — | `reporting_events__account_id__name__created_at`（复合） `index_reporting_events_for_response_distribution`（复合） `index_reporting_events_on_name` |
| `value` | `float` | — | — | — |
| `account_id` | `integer` | — | — | `index_reporting_events_on_account_id_and_created_at`（复合） `reporting_events__account_id__name__created_at`（复合） `index_reporting_events_for_response_distribution`（复合） `index_reporting_events_on_account_id` |
| `inbox_id` | `integer` | — | — | `index_reporting_events_for_response_distribution`（复合） `index_reporting_events_on_inbox_id` |
| `user_id` | `integer` | — | — | `index_reporting_events_on_user_id` |
| `conversation_id` | `integer` | — | — | `index_reporting_events_on_conversation_id` |
| `created_at` | `datetime` | — | 非空 | `index_reporting_events_on_account_id_and_created_at`（复合） `reporting_events__account_id__name__created_at`（复合） `index_reporting_events_for_response_distribution`（复合） `index_reporting_events_on_created_at` |
| `updated_at` | `datetime` | — | 非空 | — |
| `value_in_business_hours` | `float` | — | — | — |
| `event_start_time` | `datetime` | `precision:nil` | — | — |
| `event_end_time` | `datetime` | `precision:nil` | — | — |

索引明细：

- `index_reporting_events_on_account_id_and_created_at`：列：`account_id`、`created_at`（照声明顺序）。
- `reporting_events__account_id__name__created_at`：列：`account_id`、`name`、`created_at`（照声明顺序）。
- `index_reporting_events_for_response_distribution`：列：`account_id`、`name`、`inbox_id`、`created_at`（照声明顺序）。

## reporting_events_rollups

来源：`db/schema.rb:1701-1715`（create_table 块），11 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `integer` | — | 非空 | `index_rollup_unique_key`（唯一，复合） `index_rollup_summary`（复合） `index_rollup_timeseries`（复合） |
| `date` | `date` | — | 非空 | `index_rollup_unique_key`（唯一，复合） `index_rollup_summary`（复合） `index_rollup_timeseries`（复合） |
| `dimension_type` | `string` | — | 非空 | `index_rollup_unique_key`（唯一，复合） `index_rollup_summary`（复合） |
| `dimension_id` | `bigint` | — | 非空 | `index_rollup_unique_key`（唯一，复合） |
| `metric` | `string` | — | 非空 | `index_rollup_unique_key`（唯一，复合） `index_rollup_timeseries`（复合） |
| `count` | `bigint` | — | 非空；默认 `0` | — |
| `sum_value` | `float` | — | 非空；默认 `0.0` | — |
| `sum_value_business_hours` | `float` | — | 非空；默认 `0.0` | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

索引明细：

- `index_rollup_unique_key`：唯一；列：`account_id`、`date`、`dimension_type`、`dimension_id`、`metric`（照声明顺序）。
- `index_rollup_summary`：列：`account_id`、`dimension_type`、`date`（照声明顺序）。
- `index_rollup_timeseries`：列：`account_id`、`metric`、`date`（照声明顺序）。

## audits

来源：`db/schema.rb:269-293`（create_table 块），18 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `auditable_id` | `bigint` | — | — | `auditable_index`（复合） |
| `auditable_type` | `string` | — | — | `auditable_index`（复合） |
| `associated_id` | `bigint` | — | — | `index_audits_on_associated_and_created_at`（复合） `associated_index`（复合） |
| `associated_type` | `string` | — | — | `index_audits_on_associated_and_created_at`（复合） `associated_index`（复合） |
| `user_id` | `bigint` | — | — | `user_index`（复合） |
| `user_type` | `string` | — | — | `user_index`（复合） |
| `username` | `string` | — | — | — |
| `action` | `string` | — | — | — |
| `audited_changes` | `jsonb` | — | — | — |
| `version` | `integer` | — | 默认 `0` | `auditable_index`（复合） |
| `comment` | `string` | — | — | — |
| `remote_address` | `string` | — | — | — |
| `request_uuid` | `string` | — | — | `index_audits_on_request_uuid` |
| `created_at` | `datetime` | `precision:nil` | — | `index_audits_on_associated_and_created_at`（复合） `index_audits_on_created_at` |
| `city` | `string` | — | — | — |
| `country` | `string` | — | — | — |
| `country_code` | `string` | — | — | — |

索引明细：

- `index_audits_on_associated_and_created_at`：列：`associated_type`、`associated_id`、`created_at`（照声明顺序）。
- `associated_index`：列：`associated_type`、`associated_id`（照声明顺序）。
- `auditable_index`：列：`auditable_type`、`auditable_id`、`version`（照声明顺序）。
- `user_index`：列：`user_id`、`user_type`（照声明顺序）。

## 来源

- [1] [oss] chatwoot/chatwoot @ commit `c9204f1`（主体 MIT Expat；`enterprise/` 目录为专有 Enterprise License）的 `db/schema.rb`：各表的「来源」行给出 create_table 块的行号范围；数据库外键集中在文件尾部 add_foreign_key，行号写在各表的备注里。id 列等隐含定义的规则出自 Rails 8.0 的 postgresql_adapter（NATIVE_DATABASE_TYPES）与 create_table 的默认主键行为。
