# shlink 表结构：点击统计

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

## visits

来源：`module/Core/config/entities-mappings/Shlinkio.Shlink.Core.Visit.Entity.Visit.php:18-90`（Doctrine 映射（函数式 mapping）），11 列。

| 列 | 实体字段 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `bigint` | `unsigned:true` | 主键；自增 | — |
| `referer` | `referer` | `string` | `charset:utf8mb4+collation:utf8mb4_unicode_ci（仅 pdo_mysql） length:1024（Visitor::REFERER_MAX_LENGTH）` | — | — |
| `date` | `date` | `chronos_datetime` | — | 非空 | `IDX_visits_date` |
| `remote_addr` | `remoteAddr` | `string` | `length:256（Visitor::REMOTE_ADDRESS_MAX_LENGTH）` | — | — |
| `user_agent` | `userAgent` | `string` | `charset:utf8mb4+collation:utf8mb4_unicode_ci（仅 pdo_mysql） length:512（Visitor::USER_AGENT_MAX_LENGTH）` | — | — |
| `visited_url` | `visitedUrl` | `string` | `charset:utf8mb4+collation:utf8mb4_unicode_ci（仅 pdo_mysql） length:2048（Visitor::VISITED_URL_MAX_LENGTH）` | — | — |
| `type` | `type` | `string` | `enumType:VisitType length:255` | 非空 | — |
| `potential_bot` | `potentialBot` | `boolean` | — | 非空；默认 `false` | `visits_potential_bot_IDX` |
| `redirect_url` | `redirectUrl` | `string` | `charset:utf8mb4+collation:utf8mb4_unicode_ci（仅 pdo_mysql） length:2048（Visitor::REDIRECT_URL_MAX_LENGTH）` | — | — |
| `short_url_id` | `shortUrl` | `bigint` | `unsigned:true` | 外键 → `short_urls.id`（删除级联） | `IDX_444839EAF1252BC8`（FK 隐含） |
| `visit_location_id` | `visitLocation` | `bigint` | `unsigned:true` | 外键 → `visit_locations.id`（删除置空） | `IDX_444839EA8297882E`（FK 隐含） |

索引明细：

- `IDX_444839EAF1252BC8`：DBAL 为外键自动补的普通索引。
- `IDX_444839EA8297882E`：DBAL 为外键自动补的普通索引。
- `visits_potential_bot_IDX`：列：`potential_bot`；来自迁移 `module/Core/migrations/Version20230303164233.php:17-24`——它删掉 Version20230211171904 建的旧索引 `IDX_visits_potential_bot`（short_url_id、potential_bot 复合）换成单列。

## visit_locations

来源：`module/Core/config/entities-mappings/Shlinkio.Shlink.Core.Visit.Entity.VisitLocation.php:14-57`（Doctrine 映射（函数式 mapping）），9 列。

| 列 | 实体字段 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `bigint` | `unsigned:true` | 主键；自增 | — |
| `country_code` | `countryCode` | `string` | `charset:utf8mb4+collation:utf8mb4_unicode_ci（仅 pdo_mysql）` | — | — |
| `country_name` | `countryName` | `string` | `charset:utf8mb4+collation:utf8mb4_unicode_ci（仅 pdo_mysql）` | — | — |
| `region_name` | `regionName` | `string` | `charset:utf8mb4+collation:utf8mb4_unicode_ci（仅 pdo_mysql）` | — | — |
| `city_name` | `cityName` | `string` | `charset:utf8mb4+collation:utf8mb4_unicode_ci（仅 pdo_mysql）` | — | — |
| `timezone` | `timezone` | `string` | `charset:utf8mb4+collation:utf8mb4_unicode_ci（仅 pdo_mysql）` | — | — |
| `lat` | `latitude` | `float` | — | 非空 | — |
| `lon` | `longitude` | `float` | — | 非空 | — |
| `is_empty` | `isEmpty` | `boolean` | — | 非空；默认 `false` | — |

## short_url_visits_counts

来源：`module/Core/config/entities-mappings/Shlinkio.Shlink.Core.Visit.Entity.ShortUrlVisitsCount.php:15-51`（Doctrine 映射（函数式 mapping）），5 列。建表迁移 `module/Core/migrations/Version20240306132518.php:15-48` 与映射的差异：slot_id 在迁移里 default 1，映射未声明默认值；映射为准（全新安装按映射生成）。

| 列 | 实体字段 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `bigint` | `unsigned:true` | 主键；自增 | — |
| `potential_bot` | `potentialBot` | `boolean` | — | 非空；默认 `false` | `UQ_slot_per_short_url`（唯一，复合） |
| `count` | `count` | `bigint` | `unsigned:true` | 非空；默认 `1` | — |
| `slot_id` | `slotId` | `integer` | `unsigned:true` | 非空 | `UQ_slot_per_short_url`（唯一，复合） |
| `short_url_id` | `shortUrl` | `bigint` | `unsigned:true` | 外键 → `short_urls.id`（删除级联） | `UQ_slot_per_short_url`（唯一，复合） |

索引明细：

- `UQ_slot_per_short_url`：唯一；列：`short_url_id`、`potential_bot`、`slot_id`（照声明顺序）。

## orphan_visits_counts

来源：`module/Core/config/entities-mappings/Shlinkio.Shlink.Core.Visit.Entity.OrphanVisitsCount.php:15-46`（Doctrine 映射（函数式 mapping）），4 列。建表迁移 `module/Core/migrations/Version20240331111103.php:19-46` 与映射的差异：slot_id 在迁移里 default 1，映射未声明默认值。

| 列 | 实体字段 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `bigint` | `unsigned:true` | 主键；自增 | — |
| `potential_bot` | `potentialBot` | `boolean` | — | 非空；默认 `false` | `UQ_slot`（唯一，复合） |
| `count` | `count` | `bigint` | `unsigned:true` | 非空；默认 `1` | — |
| `slot_id` | `slotId` | `integer` | `unsigned:true` | 非空 | `UQ_slot`（唯一，复合） |

索引明细：

- `UQ_slot`：唯一；列：`potential_bot`、`slot_id`（照声明顺序）。

## 来源

- [1] [oss] shlinkio/shlink @ commit `80599b8`（MIT）的 `module/Core/config/entities-mappings/` 与 `module/Rest/config/entities-mappings/`（每个表的「来源」行给出映射文件的行号范围）；多对多 join 表的声明在宿主实体的映射里。索引与外键的派生规则出自 doctrine/orm 3.7 的 `src/Tools/SchemaTool.php` 与 doctrine/dbal 4 的 `src/Schema/AbstractAsset.php`、`src/Schema/Table.php`（composer.json 约束 ORM ^3.7、DBAL ^4.4）；增量变更在 `module/Core/migrations/`，与映射不一致的地方已写进各表备注。
