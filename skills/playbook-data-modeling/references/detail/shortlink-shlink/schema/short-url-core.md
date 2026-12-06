# shlink 表结构：短链核心

> 表由 Doctrine ORM 3 的函数式映射声明（`module/*/config/entities-mappings/*.php`，每个实体一个文件），安装时由 ORM SchemaTool 按 DBAL 规则生成 DDL，增量变更走 `module/Core/migrations/`；本文件逐列照录映射声明，由 `scripts/extract/shortlink-shlink.mjs` 从源码提取，不做概括。 [1]

> 基线：shlinkio/shlink @ `80599b8`（MIT）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 4 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：映射里 `columnName()` 指定的列名；没有 `columnName()` 的字段按字段名作列名（本项目里只有全小写的单词字段才这样写，没有驼峰派生）。源码里 `` `date` `` / `` `key` `` 这类带反引号的写法是保留字转义，列名本身不带反引号。
- **实体字段**：映射里的 `createField` / 关联属性名（PHP 属性）。字段名与列名不同的都来自显式 `columnName()`。
- **类型**：Doctrine DBAL 类型，照映射写法。DBAL 4 的平台渲染：string+length→varchar(n)、string→varchar(255)（ORM 对不写 length 的 string 按 255 生成）、text→text、binary+length→binary(n)、integer→int、bigint→bigint、boolean→bool/tinyint(1)、json→json、chronos_datetime→各平台的 datetime（`ChronosDateTimeType` 是 DateTimeImmutableType 的子类）。
- **类型修饰**：`length:`（varchar/binary/text 限长；`Visitor::*` 是 `module/Core/src/Visit/Model/Visitor.php` 里的列宽常量，括号里给出数值）、`unsigned:true`、`charset:`/`collation:`（`fieldWithUtf8Charset()` 只对 pdo_mysql 生效；`Latin1_General_CS_AS` 只对 pdo_sqlsrv 生效）、`enumType:`（PHP 枚举，DDL 仍是字符串列）。
- **约束与默认值**：字段映射未写 `nullable()` 时按 ORM 规则生成 NOT NULL，所以绝大多数列都标「非空」；ManyToOne 的 `addJoinColumn` 相反——未写 `nullable` 默认可空。`option('default', …)` 是数据库层默认值。外键写在列上并给出 on_delete 行为。
- **索引**：`addIndex` / `addUniqueConstraint` / 字段上的 `unique()`，名字照录；`unique()` 生成列级唯一索引，名字按 DBAL 的 `UNIQ_<crc32(表)><crc32(列)>` 规则生成。每个外键 DBAL 会自动补一个普通索引（`IDX_` 同法命名），除非已有索引以这些列打头（含主键）——这类标「FK 隐含」。多对多 join 表由 SchemaTool 用两个外键列建复合主键。

## short_urls

来源：`module/Core/config/entities-mappings/Shlinkio.Shlink.Core.ShortUrl.Entity.ShortUrl.php:16-149`（Doctrine 映射（函数式 mapping）），16 列。

| 列 | 实体字段 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `bigint` | `unsigned:true` | 主键；自增 | — |
| `original_url` | `longUrl` | `text` | `charset:utf8mb4+collation:utf8mb4_unicode_ci（仅 pdo_mysql） length:2048` | 非空 | — |
| `long_url_hash` | `longUrlHash` | `binary` | `length:32` | 非空 | `IDX_long_url_hash` |
| `short_code` | `shortCode` | `string` | `charset:utf8mb4+collation:utf8mb4_unicode_ci（仅 pdo_mysql） collation:Latin1_General_CS_AS（仅 pdo_sqlsrv） length:255` | 非空 | `unique_short_code_plus_domain`（唯一，复合） |
| `date_created` | `dateCreated` | `chronos_datetime` | — | 非空 | — |
| `valid_since` | `validSince` | `chronos_datetime` | — | — | — |
| `valid_until` | `validUntil` | `chronos_datetime` | — | — | — |
| `max_visits` | `maxVisits` | `integer` | — | — | — |
| `import_source` | `importSource` | `string` | — | — | — |
| `import_original_short_code` | `importOriginalShortCode` | `string` | `charset:utf8mb4+collation:utf8mb4_unicode_ci（仅 pdo_mysql）` | — | — |
| `title` | `title` | `string` | `charset:utf8mb4+collation:utf8mb4_unicode_ci（仅 pdo_mysql） length:512` | — | — |
| `title_was_auto_resolved` | `titleWasAutoResolved` | `boolean` | — | 非空；默认 `false` | — |
| `crawlable` | `crawlable` | `boolean` | — | 非空；默认 `false` | — |
| `forward_query` | `forwardQuery` | `boolean` | — | 非空；默认 `true` | — |
| `domain_id` | `domain` | `bigint` | `unsigned:true` | 外键 → `domains.id`（删除受限） | `unique_short_code_plus_domain`（唯一，复合） `IDX_4A53F934115F0EE5`（FK 隐含） |
| `author_api_key_id` | `authorApiKey` | `bigint` | `unsigned:true` | 外键 → `api_keys.id`（删除置空） | `IDX_4A53F934C9EA6E08`（FK 隐含） |

索引明细：

- `unique_short_code_plus_domain`：唯一；列：`short_code`、`domain_id`（照声明顺序）。
- `IDX_4A53F934115F0EE5`：DBAL 为外键自动补的普通索引。
- `IDX_4A53F934C9EA6E08`：DBAL 为外键自动补的普通索引。

## domains

来源：`module/Core/config/entities-mappings/Shlinkio.Shlink.Core.Domain.Entity.Domain.php:14-49`（Doctrine 映射（函数式 mapping）），5 列。

| 列 | 实体字段 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `bigint` | `unsigned:true` | 主键；自增 | — |
| `authority` | `authority` | `string` | `charset:utf8mb4+collation:utf8mb4_unicode_ci（仅 pdo_mysql）` | 非空；唯一 | `UNIQ_8C7BBF9D4AF96AFC`（唯一） |
| `base_url_redirect` | `baseUrlRedirect` | `text` | `charset:utf8mb4+collation:utf8mb4_unicode_ci（仅 pdo_mysql） length:2048` | — | — |
| `regular_not_found_redirect` | `regular404Redirect` | `text` | `charset:utf8mb4+collation:utf8mb4_unicode_ci（仅 pdo_mysql） length:2048` | — | — |
| `invalid_short_url_redirect` | `invalidShortUrlRedirect` | `text` | `charset:utf8mb4+collation:utf8mb4_unicode_ci（仅 pdo_mysql） length:2048` | — | — |

索引明细：

- `UNIQ_8C7BBF9D4AF96AFC`：唯一；来自字段上的 unique()，名字按 DBAL 的 UNIQ_ 规则生成。

## tags

来源：`module/Core/config/entities-mappings/Shlinkio.Shlink.Core.Tag.Entity.Tag.php:14-27`（Doctrine 映射（函数式 mapping）），2 列。

| 列 | 实体字段 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `bigint` | `unsigned:true` | 主键；自增 | — |
| `name` | `name` | `string` | `charset:utf8mb4+collation:utf8mb4_unicode_ci（仅 pdo_mysql）` | 非空；唯一 | `UNIQ_6FBC94265E237E06`（唯一） |

索引明细：

- `UNIQ_6FBC94265E237E06`：唯一；来自字段上的 unique()，名字按 DBAL 的 UNIQ_ 规则生成。

## short_urls_in_tags

来源：`module/Core/config/entities-mappings/Shlinkio.Shlink.Core.ShortUrl.Entity.ShortUrl.php:100-105`（多对多 join 表声明（setJoinTable 链）），2 列。宿主实体是 ShortUrl（setJoinTable 链）；Tag 侧是反向声明（module/Core/config/entities-mappings/Shlinkio.Shlink.Core.Tag.Entity.Tag.php:26 的 addInverseManyToMany），不产生 DDL。

| 列 | 实体字段 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `short_url_id` | `tags` | `bigint` | `unsigned:true` | 主键（复合）；外键 → `short_urls.id`（删除级联） | 主键 |
| `tag_id` | `tags` | `bigint` | `unsigned:true` | 主键（复合）；外键 → `tags.id`（删除级联） | `IDX_59775203BAD26311`（FK 隐含） |

索引明细：

- 复合主键：`short_url_id、tag_id`（ORM 3.7 的 SchemaTool 对多对多 join 表用两个外键列建复合主键，第一列因此不再单独建索引）。
- `IDX_59775203BAD26311`：DBAL 为第二列的外键自动补的普通索引（名字按 DBAL 的 IDX_ 规则计算）。

## 来源

- [1] [oss] shlinkio/shlink @ commit `80599b8`（MIT）的 `module/Core/config/entities-mappings/` 与 `module/Rest/config/entities-mappings/`（每个表的「来源」行给出映射文件的行号范围）；多对多 join 表的声明在宿主实体的映射里。索引与外键的派生规则出自 doctrine/orm 3.7 的 `src/Tools/SchemaTool.php` 与 doctrine/dbal 4 的 `src/Schema/AbstractAsset.php`、`src/Schema/Table.php`（composer.json 约束 ORM ^3.7、DBAL ^4.4）；增量变更在 `module/Core/migrations/`，与映射不一致的地方已写进各表备注。
