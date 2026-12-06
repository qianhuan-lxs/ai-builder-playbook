# chatwoot 表结构：客户身份

> 表由 Rails 迁移创建，`db/schema.rb` 是 ActiveRecord 的结构转储，本文件逐列照录各表 create_table 块里的列、索引、检查约束与文件尾部的数据库外键，由 `scripts/extract/support-chatwoot.mjs` 从源码提取，不做概括。 [1]

> 基线：chatwoot/chatwoot @ c9204f1（主体 MIT Expat；`enterprise/` 目录 Enterprise License）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 5 张表。读法与取舍见 [channel-contact](../channel-contact.md)；全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：`db/schema.rb` 里 create_table 块的列，照源码顺序。块内不写 id 列——create_table 未写 `id:` 选项时 ActiveRecord 自动加 `id`（bigserial 主键自增），写 `id: :serial` 时为 serial（integer 自增），写 `id: false` 时没有 id 列（全库仅 `portals_members`）。
- **类型**：ActiveRecord 迁移类型名，照源码写法。对应 PostgreSQL 类型（Rails 8.0 postgresql_adapter 的 NATIVE_DATABASE_TYPES）：string→character varying（默认限长 255，`limit:` 非 255 才写进转储）、text→text、integer→integer、bigint→bigint、float→float（float8）、decimal→decimal(p,s)、datetime→timestamp、boolean→boolean、json/jsonb→json/jsonb、date→date、uuid→uuid、vector→vector（pgvector，`limit:` 是维数）。
- **类型修饰**：照录转储里的 `limit:`（varchar 限长或向量维数）、`precision:`/`scale:`（decimal）、`array:true`（PostgreSQL 数组列）、`precision:nil`（timestamp 不带精度声明）；「—」表示没有修饰。
- **约束与默认值**：`null: false` 记「非空」；`default:` 照录转储的字面量——`'…'` 是文本默认值，`{}`/`[…]` 是 jsonb（数组）默认值的 Ruby 写法，`CURRENT_TIMESTAMP`/`gen_random_uuid()` 这类来自 lambda 写法的默认值是数据库函数；外键来自文件尾的 add_foreign_key（未声明的引用不标，on_delete 行为写在括号里）；检查约束来自 t.check_constraint。
- **索引**：名字照录 t.index 的 `name:`。单列索引标在列上并带（唯一）/（带条件）标记；复合、带条件、表达式（t.index 第一个参数是表达式字符串而非列数组）、非 btree 索引同时在「索引明细」展开列顺序、条件与访问方法。

## contacts

来源：`db/schema.rb:855-886`（create_table 块），19 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `serial` | — | 主键；自增 | — |
| `name` | `string` | — | 默认 `''` | `index_contacts_on_name_email_phone_number_identifier`（复合） |
| `email` | `string` | — | — | `index_contacts_on_nonempty_fields`（复合，带条件） `uniq_email_per_account_contact`（唯一，复合） `index_contacts_on_name_email_phone_number_identifier`（复合） |
| `phone_number` | `string` | — | — | `index_contacts_on_nonempty_fields`（复合，带条件） `index_contacts_on_name_email_phone_number_identifier`（复合） `index_contacts_on_phone_number_and_account_id`（复合） |
| `account_id` | `integer` | — | 非空 | `index_contacts_on_account_id_and_contact_type`（复合） `index_contacts_on_nonempty_fields`（复合，带条件） `index_contacts_on_account_id_and_last_activity_at`（复合） `index_contacts_on_account_id` `index_resolved_contact_account_id`（带条件） `uniq_email_per_account_contact`（唯一，复合） `uniq_identifier_per_account_contact`（唯一，复合） `index_contacts_on_phone_number_and_account_id`（复合） |
| `created_at` | `datetime` | `precision:nil` | 非空 | — |
| `updated_at` | `datetime` | `precision:nil` | 非空 | — |
| `additional_attributes` | `jsonb` | — | 默认 `{}` | — |
| `identifier` | `string` | — | — | `index_contacts_on_nonempty_fields`（复合，带条件） `uniq_identifier_per_account_contact`（唯一，复合） `index_contacts_on_name_email_phone_number_identifier`（复合） |
| `custom_attributes` | `jsonb` | — | 默认 `{}` | — |
| `last_activity_at` | `datetime` | `precision:nil` | — | `index_contacts_on_account_id_and_last_activity_at`（复合） |
| `contact_type` | `integer` | — | 默认 `0` | `index_contacts_on_account_id_and_contact_type`（复合） |
| `middle_name` | `string` | — | 默认 `''` | — |
| `last_name` | `string` | — | 默认 `''` | — |
| `location` | `string` | — | 默认 `''` | — |
| `country_code` | `string` | — | 默认 `''` | — |
| `blocked` | `boolean` | — | 非空；默认 `false` | `index_contacts_on_blocked` |
| `company_id` | `bigint` | — | — | `index_contacts_on_company_id` |
| `verified_attributes` | `jsonb` | — | 非空；默认 `{}` | — |

索引明细：

- `index_contacts_on_account_id_and_contact_type`：列：`account_id`、`contact_type`（照声明顺序）。
- `index_contacts_on_nonempty_fields`：列：`account_id`、`email`、`phone_number`、`identifier`（照声明顺序）；条件 `"(((email)::text <> ''::text) OR ((phone_number)::text <> ''::text) OR ((identifier)::text <> ''::text))"`。
- `index_contacts_on_account_id_and_last_activity_at`：列：`account_id`、`last_activity_at`（照声明顺序）；排序 `{ last_activity_at: "DESC NULLS LAST" }`。
- `index_resolved_contact_account_id`：条件 `"(((email)::text <> ''::text) OR ((phone_number)::text <> ''::text) OR ((identifier)::text <> ''::text))"`。
- `uniq_email_per_account_contact`：唯一；列：`email`、`account_id`（照声明顺序）。
- `uniq_identifier_per_account_contact`：唯一；列：`identifier`、`account_id`（照声明顺序）。
- `index_contacts_on_name_email_phone_number_identifier`：列：`name`、`email`、`phone_number`、`identifier`（照声明顺序）；using :gin（opclass :gin_trgm_ops）。
- `index_contacts_on_phone_number_and_account_id`：列：`phone_number`、`account_id`（照声明顺序）。
- `index_contacts_on_lower_email_account_id`：表达式 `lower((email)::text), account_id`。

## contact_inboxes

来源：`db/schema.rb:839-853`（create_table 块），8 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `contact_id` | `bigint` | — | — | `index_contact_inboxes_on_contact_id` `index_contact_inboxes_on_contact_id_and_inbox_id`（复合） |
| `inbox_id` | `bigint` | — | — | `index_contact_inboxes_on_contact_id_and_inbox_id`（复合） `index_contact_inboxes_on_inbox_id_and_source_id`（唯一，复合） `index_contact_inboxes_on_inbox_id` |
| `source_id` | `text` | — | 非空 | `index_contact_inboxes_on_inbox_id_and_source_id`（唯一，复合） `index_contact_inboxes_on_source_id` |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `hmac_verified` | `boolean` | — | 默认 `false` | — |
| `pubsub_token` | `string` | — | 唯一 | `index_contact_inboxes_on_pubsub_token`（唯一） |

索引明细：

- `index_contact_inboxes_on_contact_id_and_inbox_id`：列：`contact_id`、`inbox_id`（照声明顺序）。
- `index_contact_inboxes_on_inbox_id_and_source_id`：唯一；列：`inbox_id`、`source_id`（照声明顺序）。

## companies

来源：`db/schema.rb:813-827`（create_table 块），11 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `name` | `string` | — | 非空 | `index_companies_on_name_and_account_id`（复合） |
| `domain` | `string` | — | — | `index_companies_on_account_and_domain`（唯一，复合，带条件） |
| `description` | `text` | — | — | — |
| `account_id` | `bigint` | — | 非空 | `index_companies_on_account_and_domain`（唯一，复合，带条件） `index_companies_on_account_id` `index_companies_on_name_and_account_id`（复合） |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |
| `contacts_count` | `integer` | — | — | — |
| `additional_attributes` | `jsonb` | — | 默认 `{}` | — |
| `custom_attributes` | `jsonb` | — | 默认 `{}` | — |
| `last_activity_at` | `datetime` | `precision:nil` | — | — |

索引明细：

- `index_companies_on_account_and_domain`：唯一；列：`account_id`、`domain`（照声明顺序）；条件 `"(domain IS NOT NULL)"`。
- `index_companies_on_name_and_account_id`：列：`name`、`account_id`（照声明顺序）。

## notes

来源：`db/schema.rb:1559-1569`（create_table 块），7 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `content` | `text` | — | 非空 | — |
| `account_id` | `bigint` | — | 非空 | `index_notes_on_account_id` |
| `contact_id` | `bigint` | — | 非空 | `index_notes_on_contact_id` |
| `user_id` | `bigint` | — | — | `index_notes_on_user_id` |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

## contact_identity_signing_keys

来源：`db/schema.rb:829-837`（create_table 块），6 列。

| 列 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | — | 主键；自增 | — |
| `account_id` | `bigint` | — | 非空 | `index_contact_identity_signing_keys_on_account_id` |
| `inbox_id` | `bigint` | — | 非空 | `index_contact_identity_signing_keys_on_inbox_id` |
| `secret` | `string` | — | 非空 | — |
| `created_at` | `datetime` | — | 非空 | — |
| `updated_at` | `datetime` | — | 非空 | — |

## 来源

- [1] [oss] chatwoot/chatwoot @ commit `c9204f1`（主体 MIT Expat；`enterprise/` 目录为专有 Enterprise License）的 `db/schema.rb`：各表的「来源」行给出 create_table 块的行号范围；数据库外键集中在文件尾部 add_foreign_key，行号写在各表的备注里。id 列等隐含定义的规则出自 Rails 8.0 的 postgresql_adapter（NATIVE_DATABASE_TYPES）与 create_table 的默认主键行为。
