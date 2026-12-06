# shlink 表结构：跳转规则

> 表由 Doctrine ORM 3 的函数式映射声明（`module/*/config/entities-mappings/*.php`，每个实体一个文件），安装时由 ORM SchemaTool 按 DBAL 规则生成 DDL，增量变更走 `module/Core/migrations/`；本文件逐列照录映射声明，由 `scripts/extract/shortlink-shlink.mjs` 从源码提取，不做概括。 [1]

> 基线：shlinkio/shlink @ `80599b8`（MIT）。`路径:行号` 相对快照根目录，只对该 commit 有效。

本子域 3 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列**：映射里 `columnName()` 指定的列名；没有 `columnName()` 的字段按字段名作列名（本项目里只有全小写的单词字段才这样写，没有驼峰派生）。源码里 `` `date` `` / `` `key` `` 这类带反引号的写法是保留字转义，列名本身不带反引号。
- **实体字段**：映射里的 `createField` / 关联属性名（PHP 属性）。字段名与列名不同的都来自显式 `columnName()`。
- **类型**：Doctrine DBAL 类型，照映射写法。DBAL 4 的平台渲染：string+length→varchar(n)、string→varchar(255)（ORM 对不写 length 的 string 按 255 生成）、text→text、binary+length→binary(n)、integer→int、bigint→bigint、boolean→bool/tinyint(1)、json→json、chronos_datetime→各平台的 datetime（`ChronosDateTimeType` 是 DateTimeImmutableType 的子类）。
- **类型修饰**：`length:`（varchar/binary/text 限长；`Visitor::*` 是 `module/Core/src/Visit/Model/Visitor.php` 里的列宽常量，括号里给出数值）、`unsigned:true`、`charset:`/`collation:`（`fieldWithUtf8Charset()` 只对 pdo_mysql 生效；`Latin1_General_CS_AS` 只对 pdo_sqlsrv 生效）、`enumType:`（PHP 枚举，DDL 仍是字符串列）。
- **约束与默认值**：字段映射未写 `nullable()` 时按 ORM 规则生成 NOT NULL，所以绝大多数列都标「非空」；ManyToOne 的 `addJoinColumn` 相反——未写 `nullable` 默认可空。`option('default', …)` 是数据库层默认值。外键写在列上并给出 on_delete 行为。
- **索引**：`addIndex` / `addUniqueConstraint` / 字段上的 `unique()`，名字照录；`unique()` 生成列级唯一索引，名字按 DBAL 的 `UNIQ_<crc32(表)><crc32(列)>` 规则生成。每个外键 DBAL 会自动补一个普通索引（`IDX_` 同法命名），除非已有索引以这些列打头（含主键）——这类标「FK 隐含」。多对多 join 表由 SchemaTool 用两个外键列建复合主键。

## short_url_redirect_rules

来源：`module/Core/config/entities-mappings/Shlinkio.Shlink.Core.RedirectRule.Entity.ShortUrlRedirectRule.php:14-50`（Doctrine 映射（函数式 mapping）），4 列。建表迁移 `module/Core/migrations/Version20240224115725.php:24-41` 与映射的差异：priority 在迁移里 unsigned+default 1，映射未声明；映射为准。

| 列 | 实体字段 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `bigint` | `unsigned:true` | 主键；自增 | — |
| `priority` | `priority` | `integer` | — | 非空 | — |
| `long_url` | `longUrl` | `text` | `charset:utf8mb4+collation:utf8mb4_unicode_ci（仅 pdo_mysql） length:2048` | 非空 | — |
| `short_url_id` | `shortUrl` | `bigint` | `unsigned:true` | 非空；外键 → `short_urls.id`（删除级联） | `IDX_448348BCF1252BC8`（FK 隐含） |

索引明细：

- `IDX_448348BCF1252BC8`：DBAL 为外键自动补的普通索引。

## redirect_conditions

来源：`module/Core/config/entities-mappings/Shlinkio.Shlink.Core.RedirectRule.Entity.RedirectCondition.php:16-46`（Doctrine 映射（函数式 mapping）），4 列。建表迁移 `module/Core/migrations/Version20240224115725.php:43-51` 里 match_value 当初是 NOT NULL，后由迁移 `module/Core/migrations/Version20250722060208.php:17-21` 改为可空，与现在的映射一致。

| 列 | 实体字段 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `bigint` | `unsigned:true` | 主键；自增 | — |
| `type` | `type` | `string` | `enumType:RedirectConditionType length:255` | 非空 | — |
| `match_key` | `matchKey` | `string` | `charset:utf8mb4+collation:utf8mb4_unicode_ci（仅 pdo_mysql） length:512` | — | — |
| `match_value` | `matchValue` | `string` | `charset:utf8mb4+collation:utf8mb4_unicode_ci（仅 pdo_mysql） length:512` | — | — |

## redirect_conditions_in_short_url_redirect_rules

来源：`module/Core/config/entities-mappings/Shlinkio.Shlink.Core.RedirectRule.Entity.ShortUrlRedirectRule.php:42-49`（多对多 join 表声明（setJoinTable 链）），2 列。迁移 `module/Core/migrations/Version20240224115725.php:53-83`（createTable 到 setPrimaryKey）在升级路径里显式建表：列与外键一致（外键另带 onUpdate RESTRICT），但复合主键列顺序相反——迁移是 `redirect_condition_id`、`short_url_redirect_rule_id`，ORM SchemaTool 按映射的声明顺序（本表侧列在前）；全新安装由 SchemaTool 生成。

| 列 | 实体字段 | 类型 | 类型修饰 | 约束与默认值 | 索引 |
| --- | --- | --- | --- | --- | --- |
| `short_url_redirect_rule_id` | `conditions` | `bigint` | `unsigned:true` | 主键（复合）；外键 → `short_url_redirect_rules.id`（删除级联） | 主键 |
| `redirect_condition_id` | `conditions` | `bigint` | `unsigned:true` | 主键（复合）；外键 → `redirect_conditions.id`（删除级联） | `IDX_62CF4FA49AE7732E`（FK 隐含） |

索引明细：

- 复合主键：`short_url_redirect_rule_id、redirect_condition_id`（ORM 3.7 的 SchemaTool 对多对多 join 表用两个外键列建复合主键，第一列因此不再单独建索引）。
- `IDX_62CF4FA49AE7732E`：DBAL 为第二列的外键自动补的普通索引（名字按 DBAL 的 IDX_ 规则计算）。

## 来源

- [1] [oss] shlinkio/shlink @ commit `80599b8`（MIT）的 `module/Core/config/entities-mappings/` 与 `module/Rest/config/entities-mappings/`（每个表的「来源」行给出映射文件的行号范围）；多对多 join 表的声明在宿主实体的映射里。索引与外键的派生规则出自 doctrine/orm 3.7 的 `src/Tools/SchemaTool.php` 与 doctrine/dbal 4 的 `src/Schema/AbstractAsset.php`、`src/Schema/Table.php`（composer.json 约束 ORM ^3.7、DBAL ^4.4）；增量变更在 `module/Core/migrations/`，与映射不一致的地方已写进各表备注。
