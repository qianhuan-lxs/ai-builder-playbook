# Shlink：短链服务的数据建模与数据库优化

> 一句话定位：Shlink 是一个自托管短链服务（PHP 8.4 + Doctrine ORM/DBAL，支持 MySQL/MariaDB、Postgres、SQLite、MS SQL Server 四种数据库），最值得学的是：高并发点击计数如何用「预聚合分片 upsert」避免热点行、跨数据库可移植的 schema 抽象，以及短码唯一性在「域名可选」约束下的锁与查询设计。
> 阅读对象：有 3 年以上后端经验、想在短链/高计数写场景借鉴成熟 schema 的工程师。文中所有结论都带快照内 `路径:行号`，可回溯核对。

## 概况

| 项 | 内容 |
| --- | --- |
| 仓库 | shlinkio/shlink @ commit `80599b8`（GitHub 只读快照，无 .git，commit 由任务指定）[1] |
| 行业 | 短链 / 链接管理服务 |
| 快照内容核对 | 无 `db/migrations/` 顶层目录；实际位置是 `module/Core/migrations/`（19 个迁移文件）。任务线索里的 `module-core/src/` 对应快照里的 `module/Core/src/` |
| 技术栈与数据库 | PHP 8.4（`composer.json:15`）、Mezzio/Laminas 模块化单体（`module/CLI`、`module/Core`、`module/Rest`）、Doctrine ORM 3 + Doctrine Migrations；数据库经 DBAL 驱动抽象同时支持 MySQL/MariaDB、Postgres、SQLite、MS SQL Server（`config/autoload/entity-manager.global.php:18-22,55-71`） |
| 许可证 | MIT。依据：快照 `LICENSE` 第 1 行 "The MIT License (MIT)"，第 3 行版权声明 "Copyright (c) 2016-2026 Alejandro Celaya"，全文为标准 MIT 条款 |
| 规模 | GitHub 约 5.5k star（任务给定，未在快照内核实）。表数量：**14 张**。数法：`grep -o "setTable('...')"` 在 `module/*/config/entities-mappings/*.php` 数出 12 张实体表；再加 ShortUrl 映射里 `setJoinTable` 声明的多对多中间表 `short_urls_in_tags`（`module/Core/config/entities-mappings/Shlinkio.Shlink.Core.ShortUrl.Entity.ShortUrl.php:101`）和迁移里 `createTable` 的规则条件中间表 `redirect_conditions_in_short_url_redirect_rules`（`module/Core/migrations/Version20240224115725.php:53`）；另有 `device_long_urls` 表在 `Version20240227080629` 迁移中被删除，不计入现役 schema |
| Schema 文件在哪 | 实体映射：`module/Core/config/entities-mappings/` 与 `module/Rest/config/entities-mappings/`（Doctrine 函数式 mapping PHP 文件，每类一个）；增量迁移：`module/Core/migrations/Version*.php`（Doctrine Migrations，19 个文件）；连接与监听器配置：`config/autoload/entity-manager.global.php` |
| 值得对照阅读 | 想看「同类问题在支付行业的解法」读 `cards/payment-jeepay.md`；想看「游戏行业的预聚合计数」读 `cards/game-nakama.md` |

## 这个项目要解决的建模难题

1. **短码唯一性 vs 域名可选**。同一个短码要允许在不同自定义域名下复用，又要与「默认域名」（无域名）共存：`(short_code, domain_id)` 做唯一约束，但 `domain_id` 可空——跳转解析时要先精确匹配域名、再回退到无域名行，还得防止并发创建撞码。
2. **点击明细与统计读取的矛盾**。每次 302 跳转都写一条 visit 明细（含 UA、referer、IP、地理位置），但列表页和 API 只需要「每个短链被点了多少次」。明细表只增不改、统计查询却要实时，必须在不引入外部缓存的纯数据库方案里解决读写放大。
3. **四数据库可移植**。同一套 schema 和查询要跑在 MySQL/MariaDB/Postgres/SQLite/MSSQL 上：DDL 必须用 DBAL 平台抽象，upsert、NULL 排序、大小写敏感等平台差异要显式分支处理。
4. **API Key 的能力收敛**。一个 API Key 可以被限制「只能管理自己创建的短链」「只能在某个域名下创建」「看不到孤儿访问」——权限不是布尔开关而是「角色 + 参数」的组合。
5. **跳转规则的动态化**。一个短链可以按请求特征（设备、语言、Cookie 等）跳到不同长链，规则有优先级、条件可组合——这是把「跳转」从一个字段升级成一张规则表的问题。

补充一条贯穿性问题：**热路径只有一条查询**。跳转是纯数据库读（无应用层缓存），所以 `short_urls` 的解析查询、索引、锁策略都必须按「每毫秒都 Counts」的标准设计，这决定了后面多个设计取舍。

## 核心实体关系

```mermaid
erDiagram
    SHORT_URLS ||--o{ VISITS : "一对多：每条明细挂一个 short_url_id"
    SHORT_URLS }o--|| DOMAINS : "domain_id 可空=默认域名"
    SHORT_URLS }o--o{ TAGS : "short_urls_in_tags"
    SHORT_URLS ||--o{ SHORT_URL_REDIRECT_RULES : "按优先级跳转"
    SHORT_URL_REDIRECT_RULES }o--o{ REDIRECT_CONDITIONS : "redirect_conditions_in_..._rules"
    SHORT_URLS ||--o{ SHORT_URL_VISITS_COUNTS : "预聚合计数(100 slot)"
    VISITS }o--|| VISIT_LOCATIONS : "geo 解析结果可共享"
    API_KEYS ||--o{ API_KEY_ROLES : "角色+JSON 参数"
    API_KEYS |o--o{ SHORT_URLS : "author_api_key_id"
    VISITS }o--o{ ORPHAN_VISITS_COUNTS : "无 short_url 的访问预聚合"

    SHORT_URLS {
        bigint id PK
        text original_url
        binary long_url_hash
        string short_code
        bigint domain_id FK "可空"
        int max_visits "可空"
        datetime valid_since "可空"
        datetime valid_until "可空"
    }
    VISITS {
        bigint id PK
        bigint short_url_id FK "CASCADE"
        datetime date
        enum type "valid/bot/orphan/imported"
        boolean potential_bot
    }
    SHORT_URL_VISITS_COUNTS {
        bigint short_url_id FK
        boolean potential_bot
        int slot_id "1..100"
        bigint count
    }
```

## 子域与深读

Shlink 共 14 张业务表（口径见概况），规模不大，不写子域深读文件；每个子域的全表清单见 `detail/shortlink-shlink/object-map.md`。

| 子域 | 解决什么问题 | 表数量 | 详见 | 表结构 |
| --- | --- | --- | --- | --- |
| 短链核心 | 短码、域名、标签的建模与唯一性 | 4（short_urls、domains、tags、short_urls_in_tags） | 本卡「骨干表逐列解读」1/5/7 + 全景 | [schema](../detail/shortlink-shlink/schema/short-url-core.md) |
| 点击统计 | 高频写明细与实时统计读取的矛盾 | 4（visits、visit_locations、short_url_visits_counts、orphan_visits_counts） | 本卡 2/3/8 + 全景 | [schema](../detail/shortlink-shlink/schema/visit-analytics.md) |
| 跳转规则 | 按请求特征路由到不同长链 | 3（short_url_redirect_rules、redirect_conditions、redirect_conditions_in_short_url_redirect_rules） | 本卡 6 + 全景 | [schema](../detail/shortlink-shlink/schema/redirect-rules.md) |
| API 授权 | API Key 的能力边界（角色+参数） | 2（api_keys、api_key_roles） | 本卡 4 + 全景 | [schema](../detail/shortlink-shlink/schema/api-auth.md) |
| 系统运维 | GeoIP 数据库更新任务 | 1（geolocation_db_updates） | 本卡 9 + 全景 | [schema](../detail/shortlink-shlink/schema/ops.md) |

## 数据模型地图

| 领域 | 核心表 | 一句话职责 |
| --- | --- | --- |
| 短链核心 | `short_urls` | 短码、原始长链（+哈希列）、有效期/最大点击数等元数据 |
| 短链核心 | `domains` | 自定义域名及其兜底跳转地址，`authority` 唯一 |
| 短链核心 | `tags`、`short_urls_in_tags` | 标签字典与短链-标签多对多 |
| 点击统计 | `visits` | 每次跳转一条明细流水（UA/referer/IP/visited URL/类型/机器人标记） |
| 点击统计 | `visit_locations` | IP 地理位置解析结果，多条 visit 共享一行 |
| 点击统计 | `short_url_visits_counts`、`orphan_visits_counts` | 每（短链,是否机器人,slot）一行的预聚合计数 |
| 跳转规则 | `short_url_redirect_rules` | 短链的分设备/分条件跳转规则，带优先级 |
| 跳转规则 | `redirect_conditions`（+中间表） | 规则的匹配条件（类型+key+value） |
| API 授权 | `api_keys` | API Key 本体：`key` 唯一、过期时间、启用状态 |
| API 授权 | `api_key_roles` | Key 的角色（枚举）+ JSON 参数（限定域名/标签） |
| 系统运维 | `geolocation_db_updates` | GeoIP 数据库文件更新任务的进度与结果 |

Schema 管理方式的两个特征（判断，但可由文件结构佐证）：

1. 映射不用 PHP 8 注解而用独立的函数式 mapping 文件（`entities-mappings/*.php`，由 `entity-manager.global.php:77` 的 `load_mappings_using_functional_style` 加载），实体类保持纯领域对象，DDL 语义集中在配置目录——表结构变更的影响面被压缩到一类文件里。
2. 迁移目录里没有「从零建表」的初始迁移，只有增量迁移（19 个 `Version*.php`）。每个迁移都用 `$schema->hasTable()/hasIndex()` 做 `skipIf` 幂等护栏（如 `Version20230211171904.php:20`、`Version20241212131058.php:28`），新装环境与老环境升级走同一套代码。

## 骨干表逐列解读

14 张业务表全部覆盖（两个多对多中间表并进主表小节讲）。每张表按「用途 → 列 → 约束与索引 → 主要查询」展开；`id`、时间戳这类常规列合并带过。

### 1. `short_urls` —— 主业务表：一次解析查询服务整个跳转热路径

用途：存短码到长链的映射与所有限流/有效期规则。跳转时唯一要查的表。

常规列：`id` BIGINT unsigned 自增主键（:19-24）、`date_created`（:53-56）。

| 列 | 类型 | 设计意图 |
| --- | --- | --- |
| `id` | BIGINT unsigned, AUTO_INCREMENT | 主键，无业务含义（:19-24） |
| `original_url` | TEXT(2048) utf8 | 原始长链；TEXT 无法整列做唯一/索引，所以有了下一列（:26-29） |
| `long_url_hash` | BINARY(32), NOT NULL | 长链的哈希（由实体在 setter 里维护），用于同链查找/去重时的等值查询（:31-36） |
| `short_code` | STRING(255) utf8(bin) | 用户可见短码，用 bin 校集保证大小写敏感；MSSQL 下显式指定 `Latin1_General_CS_AS` 校集（:40-51） |
| `date_created` | DATETIME | 创建时间（:53-56） |
| `valid_since` / `valid_until` | DATETIME, NULL | 点击有效期窗口，NULL 表示不限制（:58-68） |
| `max_visits` | INT, NULL | 到量即失效，NULL 表示不限——把「限流策略」建模为数据而非代码开关（:70-74） |
| `import_source` / `import_original_short_code` | STRING, NULL | 从 bit.ly 等外部服务导入时的来源与原短码，是「导入幂等」的依据（:76-85） |
| `domain_id` | BIGINT, NULL, FK→domains ON DELETE RESTRICT | NULL = 默认域名；RESTRICT 防止删掉仍被引用的域名（:107-111） |
| `author_api_key_id` | FK→api_keys ON DELETE SET NULL | 记录创建者 API Key；删 Key 不删短链（:113-116） |
| `title` / `title_was_autoResolved` | STRING(512) NULL / BOOL default false | 标题可手填可自动抓取，布尔列记录标题来源以决定后续是否可覆盖（:120-130） |
| `crawlable` / `forward_query` | BOOL default false/true | 行为开关直接建模为列，而不是另一张配置表（:132-142） |

约束与索引：

- `UNIQUE (short_code, domain_id)`：同码可跨域名复用；`domain_id` NULL 时各数据库对 NULL 的唯一性语义不同，跳转解析因此不能只靠约束（:118）。
- `INDEX IDX_long_url_hash`：长链等值查询走哈希列而非 TEXT 前缀索引（:38）。
- 对 `visits` / `visitsCounts` / `redirectRules` 三个一对多用 `fetchExtraLazy`：实体层防意外加载大集合（:87-97,144-148）。

判断：把「限流」（max_visits）、「有效期」、行为开关都做成主表的可空列，是短链业务的典型做法——所有规则在跳转热路径上一次查询可得。

主要查询与索引：跳转解析 `WHERE short_code = ? AND (domain IS NULL OR domain = ?) ORDER BY domain LIMIT 1`（`module/Core/src/ShortUrl/Repository/ShortUrlRepository.php:32-68`），由 `UNIQUE (short_code, domain_id)` 前缀支撑；创建时查重走 `shortCodeIsInUseWithLock` 悲观锁读同一键（:104-106）；「同链去重/查找」走 `IDX_long_url_hash` 等值查询（:38）。

### 2. `visits` —— 只增不改的点击流水

用途：每次跳转/无效访问写一条明细，供明细页与深度分析查询。

常规列：`id` BIGINT unsigned 主键（:21-25）。
- `date` DATETIME，列名用反引号包裹（`date` 是保留字），建 `INDEX IDX_visits_date`（:34-38）——统计查询几乎都按时间过滤/排序。
- `remote_addr`、`user_agent`、`referer`、`visited_url`、`redirect_url`：变长字符串、可空，长度来自 `Visitor` 模型常量上限（:28-30,41-48,64-65,85-86）。
- `type` STRING(255) 存 PHP enum（valid / bot / orphan / imported 等访问类型）（:69-75）。
- `potential_bot` BOOL default false（:80-82）——机器人判断是启发式的，先入库再修正。

关键取舍：`visit_location_id` FK ON DELETE SET NULL + cascadePersist（:57-60）。地理解析是昂贵操作（查 MaxMind 库），解析结果放独立表 `visit_locations`（国家/地区/城市/时区/经纬度/`is_empty` 标记是否解析出空结果，`Shlinkio.Shlink.Core.Visit.Entity.VisitLocation.php:14,32-53`），相同位置可复用一行；清空位置数据时只删位置行，visit 明细保留。

判断：这是「明细 + 共享维度表」模式，避免把 5 个地理字段冗余进每一次点击（可能翻倍的行宽），代价是读取时多一次 join——统计场景通常按计数表走，明细页才 join。

主要查询与索引：按时间范围翻页取明细，走 `IDX_visits_date`（:38）；`potential_bot` 上是单列索引 `visits_potential_bot_IDX`。要小心：早先的迁移建过复合索引 `IDX_visits_potential_bot (short_url_id, potential_bot)`（`module/Core/migrations/Version20230211171904.php:14-22`），后来被删掉并换成这个单列索引（`module/Core/migrations/Version20230303164233.php:17-24`），基线上它已经不存在，迁移里没有写删除的原因；「统计非机器人点击」不 COUNT 本表，走下面这张计数表。

### 3. `short_url_visits_counts` / `orphan_visits_counts` —— 预聚合计数（本卡最重要的表）

用途：让「短链列表页的总点击数」不碰大流水表。`orphan_visits_counts` 是无 short_url 访问（404/根路径等）的同构表。

常规列：`id` BIGINT unsigned 主键、`count` BIGINT unsigned default 1（`...ShortUrlVisitsCount.php`；迁移 `module/Core/migrations/Version20240306132518.php`）。

| 列 | 类型 | 设计意图 |
| --- | --- | --- |
| `short_url_id` | BIGINT unsigned, FK→short_urls CASCADE | 被统计的短链 |
| `potential_bot` | BOOL default false | 机器人计数与真人计数分开 |
| `slot_id` | INT unsigned | **分片槽位 1..100**：并发递增被随机打散到 100 行，避免同一行成为写热点 |
| `count` | BIGINT unsigned default 1 | 该槽位累计计数 |

约束：`UNIQUE (short_url_id, potential_bot, slot_id)`（`...Visit.Entity.ShortUrlVisitsCount.php:50`）。孤儿表唯一键退化为 `(potential_bot, slot_id)`（`...Visit.Entity.OrphanVisitsCount.php:45`）。

主要查询与索引：写入是每次 visit 后的原子 upsert（MySQL/Postgres/其他平台三分支，见「性能」第 1 条），唯一键即 upsert 冲突键；读取是短链列表页对每个短链 `SUM(count)` 聚合 ≤100 行（判断：从唯一键结构与实体关系推断，未读到显式 SQL）。

判断：这是「分桶计数器」——用 100 倍的行数换热点行竞争的消失；总数查询付出一次 100 行聚合的代价，但短链列表页的查询从「COUNT(*) 大流水表」变成「SUM 小计数表」。

### 4. `api_keys` + `api_key_roles` —— 角色+JSON 参数的授权模型

用途：REST API 的凭据与其能力边界（限域名、限自己创建的短链等）。

常规列：`api_keys.id` 主键、`` `name` `` 可空、`enabled` BOOL；`api_key_roles.id` 主键。`api_keys` 其余三列都非显然：`` `key` `` STRING 唯一（列名是保留字，反引号包裹，`module/Rest/config/entities-mappings/Shlinkio.Shlink.Rest.Entity.ApiKey.php:27-28`）；`expiration_date` 可空 DATETIME（:39）；`enabled` BOOL。注意：**`key` 列在基线上存的是 key 的 SHA-256 哈希，不是明文**。创建时先经 `ApiKey::hashKey` 哈希再落库，鉴权时也按哈希等值查找（`module/Rest/src/Entity/ApiKey.php:51-54`、`module/Rest/src/Service/ApiKeyService.php:135-138`）；两个迁移把存量明文 key 并进了 `name` 列、再把 `key` 列全部改成哈希（`module/Core/migrations/Version20241105094747.php:12-38`、`module/Core/migrations/Version20241105215309.php:14-40`）。

`api_key_roles`：`role_name` STRING(255) 存 PHP enum（`AUTHORED_SHORT_URLS` / `DOMAIN_SPECIFIC` / `NO_ORPHAN_VISITS`，`module/Rest/src/ApiKey/Role.php:20-22`）；`meta` JSON NOT NULL 存角色参数（比如限定的域名 id 列表）（`...Rest.Entity.ApiKeyRole.php:31,38`）；FK `api_key_id` ON DELETE CASCADE。

判断：权限不是一张大权限表，而是「枚举角色 + 每角色一份 JSON 载荷」，查询侧 `setIndexBy('role')` 把角色直接索引成 map（ApiKey.php:46 附近），鉴权时零 join 判断。这是受限对象数很小、参数结构随角色变化的场景下 JSON 列的合理用法。

三种角色的语义（`module/Rest/src/ApiKey/Role.php:20-22`）：

| 角色枚举值 | 语义 | `meta` 里放什么 |
| --- | --- | --- |
| `AUTHORED_SHORT_URLS` | 该 Key 只能管理自己创建的短链 | 无需参数（判断） |
| `DOMAIN_SPECIFIC` | 该 Key 只能在指定域名下创建/查询短链 | 域名 id（判断） |
| `NO_ORPHAN_VISITS` | 该 Key 看不到孤儿访问统计 | 无需参数（判断） |

判断：`meta` 各角色的具体 JSON 键名未逐一核实（列定义与角色枚举已核实），但「角色=枚举行、参数=JSON 列」的结构由 DDL 直接可证。可迁移点在于：**权限粒度用行表达、参数用列表达，新增角色不改表结构**。

主要查询与索引：鉴权按 key 等值查 `api_keys`（`` `key` `` 唯一索引）；角色随实体加载并按 `role` 索引成 map（`setIndexBy('role')`），`UNIQUE (role_name, api_key_id)` 保证同 Key 同角色只有一行。

### 5. `domains` —— 域名即配置

用途：接入的自定义域名与该域名的兜底跳转行为。

常规列：`id` 主键。`authority` STRING utf8 **唯一**（`module/Core/config/entities-mappings/Shlinkio.Shlink.Core.Domain.Entity.Domain.php:24`）——域名本身是自然键，存 `host[:port]`。
- `base_url_redirect`、`regular_not_found_redirect`、`invalid_short_url_redirect` 三个 TEXT(2048) 可空列（:27-43）：该域名下访问根路径 / 404 / 无效短码时的兜底跳转。

判断：把「这个域名上的异常流量去哪」建模为域名的三个属性列而不是全局配置，让每个接入域名有独立的兜底行为；列数固定所以没有走向 JSON。

主要查询与索引：跳转解析时按 `authority` 等值找域名行（唯一索引）；创建短链时 resolveDomain 复用已有域名行（判断：由 `cascadePersist` 与实体关系推断）。

### 6. `short_url_redirect_rules` + `redirect_conditions` —— 条件跳转规则

用途：同一短码按请求特征（设备/语言等）跳到不同长链；条件是规则的匹配器。

常规列：规则表 `id` 主键、`long_url` TEXT(2048)（命中后跳去哪）、`short_url_id` FK CASCADE、条件表 `id` 主键。规则表的非显然列是 `priority` INT（同短链内按数字决定命中顺序，`...ShortUrlRedirectRule.php:28-31` 附近）；条件表的非显然列是 `type` STRING(255) enum（条件类型）、`match_key` / `match_value` STRING(512) NULL（`...RedirectCondition.php:26-45`）。
- 条件表：`type` STRING(255) enum（设备/语言等条件类型）、`match_key` STRING(512) NULL、`match_value` STRING(512) NULL（`RedirectCondition.php:26-45`）。
- 两表经中间表 `redirect_conditions_in_short_url_redirect_rules` 多对多，但 ORM 层把它当**单向一对多**用：`cascadePersist` + `orphanRemoval`，条件随规则创建与删除，条件本身永不独立存在（`ShortUrlRedirectRule.php:37-48`；建表在 `module/Core/migrations/Version20240224115725.php:24-53`）。

判断：条件在业务上是规则的附属物却用了多对多中间表，目的是允许同一条件被多条规则引用而不重复建行，同时用级联把生命周期完全挂到规则上——「值对象表 + 合成所有权」的折中。

主要查询与索引：跳转时按 `priority` 顺序取某短链的全部规则与条件逐条匹配（`fetchExtraLazy` + `setOrderBy(['id' => 'ASC'])` 保证条件顺序稳定，`...ShortUrlRedirectRule.php:37-48`）；中间表两侧外键均有 CASCADE 索引（`module/Core/migrations/Version20240224115725.php:24-53`）。

### 7. `tags` + `short_urls_in_tags` —— 字典表与多对多中间表

用途：给短链打标签做分类与筛选。

常规列：`tags.id` 主键。`name` STRING **唯一**（`module/Core/config/entities-mappings/Shlinkio.Shlink.Core.Tag.Entity.Tag.php:14,18,24`）：标签是纯字典，全库共享一份，不按 API Key 或域名分片。

- `tags` 只有 `id` 主键 + `name` STRING **唯一**（:14,18,24）：标签是纯字典，全文共享一份，不按 API Key 或域名分片。
- 关联表 `short_urls_in_tags (short_url_id, tag_id)`，两个外键都 `ON DELETE CASCADE`（`...ShortUrl.Entity.ShortUrl.php:100-105`）——短链删除或标签删除都会自动清理关联，不留悬空行。
- 关联表上没有额外的业务列：这个项目把多对多当作「纯关系」，标签的使用统计走 `visits` 侧或列表查询，不在关联表上做反范式。

判断：把标签建模为「全局唯一字典 + 纯中间表」的前提是标签名即身份；如果业务要支持「每个商户自己的同名标签」，就得把唯一键改成 `(scope, name)`——Shlink 是单租户自托管，可以选最简单的形态。

主要查询与索引：标签列表页按名字排序/统计关联短链数（`setOrderBy(['name' => 'ASC'])`，`...ShortUrl.Entity.ShortUrl.php:104`）；筛选某标签下的短链走中间表 join，两侧 CASCADE 外键各建索引（判断：由 Doctrine 关联表默认建索引行为与 CASCADE 定义推断）。

### 8. `visits` 的类型列与入参裁剪

`type` 列存的是 PHP string-backed enum（`module/Core/src/Visit/Model/VisitType.php:7-14`）：`valid_short_url`（正常短链跳转）、`imported`（从外部导入的历史访问）、`invalid_short_url`（无效短码）、`base_url`（访问根路径）、`regular_404`（404 页面）。后三种就是「孤儿访问」——没有 `short_url_id` 的 visit，它们与正常 visit 同表存储（判断：从 `OrphanVisitsCount` 预聚合表独立成表与 `visit.shortUrl?->getId()` 空值分支推断，`ShortUrlVisitsCountTracker.php:66-69`），靠 `type` 区分。

入参防御：`Visitor` 模型定义了各字段的截断上限（UA 512 / referer 1024 / IP 256 / visited URL 2048 / redirect URL 2048，`module/Core/src/Visit/Model/Visitor.php:20-24`），构造时统一 `cropToLength`（:45-53）。恶意超长 UA 不会让 INSERT 因「Data too long」失败。

判断：流水表的第一道性能防线是「列宽上限 + 应用层裁剪」——数据库端不需要 TEXT 大字段，也不需要为截断写额外 SQL。

### 9. `geolocation_db_updates` —— 运维任务表

用途：记录 GeoIP 数据库文件更新任务的进度与结果，供管理端查询最近一次更新状态。

常规列：`id` 主键、`date_created`/`date_updated`。非显然列：`status` STRING(128) default `'in-progress'`（注释枚举 in-progress/success/error，`module/Core/migrations/Version20241212131058.php:39-44`）、`filesystem_id` STRING(512)、`reason`/`error` STRING(1024)。索引按查询方式建：`IDX_geolocation_date_updated`（列表按更新时间排序）、`IDX_geolocation_status_filesystem`（按文件 id 过滤），迁移注释明确写了这两个索引对应哪类查询（:51-55）。

主要查询与索引：管理端「最近更新是否成功」按 `date_updated` 排序取最新一条；判断是否需要重新下载按 `filesystem_id` 过滤——两个索引与两条查询一一对应（:51-55 注释原文说明了意图）。

## 性能与数据库优化

1. **分片槽位 upsert 计数器**：每次 visit 插入后，Doctrine `onFlush`/`postFlush` 监听器追加一条预聚合 upsert（`config/autoload/entity-manager.global.php:79-82` 注册监听）。MySQL 用 `INSERT ... VALUES (..., RAND()*100, 1) ON DUPLICATE KEY UPDATE count=count+1`（`module/Core/src/Visit/Listener/ShortUrlVisitsCountTracker.php:76-81`）；Postgres 用 `ON CONFLICT (short_url_id, potential_bot, slot_id) DO UPDATE SET count=count+1`（:91-98）；无 upsert 语义的引擎（SQLite/MSSQL）退化为「`FOR UPDATE` 锁定读 + insert/update 分支」（:113-150）。slot_id 随机打散热点行是整套方案的核心。读取侧总计用 `SUM(count)`（判断：从唯一键结构与 `ShortUrlVisitsCount` 实体关系推断，未见显式 SQL）。
2. **长链查重走哈希列**：TEXT(2048) 不可整列索引，`long_url_hash BINARY(32)` + `IDX_long_url_hash` 让「找同链」变成等值查询（`...ShortUrl.Entity.ShortUrl.php:31-38`；哈希由实体 setter 维护 `module/Core/src/ShortUrl/Entity/ShortUrl.php:42-47`）。
3. **明细表按查询方式建索引，查询变了就删旧索引**：`IDX_visits_date`（时间过滤/排序，`...Visit.Entity.Visit.php:38`）；`potential_bot` 上的单列索引 `visits_potential_bot_IDX`。迁移 `module/Core/migrations/Version20230211171904.php:14-22` 建过复合索引 `IDX_visits_potential_bot (short_url_id, potential_bot)`，`module/Core/migrations/Version20230303164233.php:17-24` 把它删掉换成单列索引，基线上不存在这个复合索引。迁移还针对 MySQL 关闭事务包裹（DDL 隐式提交问题），`isTransactional()` 返回非 MySQL 平台才为 true（`Version20230211171904.php:26-29`）。
4. **撞码检查用悲观锁**：创建短链前 `shortCodeIsInUseWithLock` 以 `LockMode::PESSIMISTIC_WRITE` 锁定匹配行（`module/Core/src/ShortUrl/Repository/ShortUrlRepository.php:104-106`），防止并发创建同 (short_code, domain) 的重复行——唯一约束兜底之外，锁让「检查+插入」的窗口内不出现重复。
5. **域名回退查询的排序语义**：`findOneWithDomainFallback` 用 `ORDER BY s.domain` 把「精确域名匹配」排到「NULL 域名（默认）」之前，一次 `setMaxResults(1)` 拿到最优匹配；因为 Postgres 与其他引擎的 NULL 排序方向相反，按平台切换 ASC/DESC（`ShortUrlRepository.php:32-68`）。文件内还留有明确的性能 FIXME：非严格模式下 `LOWER(s.short_code)` 函数条件使索引失效、性能大降（:39-40）——官方自己承认大小写不敏感匹配未解决。
6. **平台差异的显式分支**：连接层按驱动设置 utf8mb4/utf8 字符集与 SSL 选项（`config/autoload/entity-manager.global.php:27-54`）；映射层 `fieldWithUtf8Charset` helper 给字符列统一指定 utf8 校集（各 mapping 文件通用模式）；MSSQL 给短码列强制大小写敏感校集（`...ShortUrl.Entity.ShortUrl.php:47-50`）。
7. **跳转热路径的类型安全降级**：Postgres 在事务中收到非法编码参数会中止整个事务，代码改为在 savepoint（嵌套事务）里执行查询，把 `22021` 错误降级为返回 null（`ShortUrlRepository.php:71-81`）——不是提速，但避免了恶意输入污染连接事务导致后续请求全部失败。
8. **实体层懒加载隔离**：`short_urls` 对 `visits`、`visitsCounts`、`redirectRules` 三个一对多关联都用 `fetchExtraLazy`（`...ShortUrl.Entity.ShortUrl.php:87-97,144-148`）——加载一条短链实体不会隐式拉取整个明细集合，集合大小访问也走专门 count 查询。属于 ORM 层防止 N+1 和全集合加载的手段。
9. **连接字符集与校集对索引的影响**：MySQL 系连接固定 `utf8mb4`（`entity-manager.global.php:27-33`），字符列经 `fieldWithUtf8Charset` 统一校集；短码列在 MSSQL 上用大小写敏感校集以保持唯一性语义一致（`...ShortUrl.Entity.ShortUrl.php:47-50`）。校集不匹配会让等值查询走不上索引（判断：通用知识，本项目做法可证）。

共读到 9 条有出处的手法（其中第 7、9 条偏正确性/一致性，其余为查询与写入优化）。

## 可迁移的建模模式

| 模式 | 这个项目怎么做 | 在哪个文件 | 照搬时要注意 |
| --- | --- | --- | --- |
| 预聚合、计数器与反范式 | 每次写明细顺带按（对象,布尔维度,随机 1..100 slot）upsert 分桶计数行，读侧 SUM 小表 | `module/Core/src/Visit/Listener/ShortUrlVisitsCountTracker.php:76-150`、`...ShortUrlVisitsCount.php:50` | slot 数要按写并发调；跨 slot 聚合让「精确实时总数」变成近似秒级；无 upsert 的数据库要补锁读分支 |
| 悲观锁 | 创建唯一资源前以写锁执行存在性检查，锁住「检查→插入」窗口 | `module/Core/src/ShortUrl/Repository/ShortUrlRepository.php:104-106` | 只保护有唯一索引兜底的热点键；高并发下锁等待会堆积，能 upsert 就别 select-then-insert |
| JSON 灵活字段 | 权限角色的参数结构随枚举值变化，放 JSON 列并用唯一键防重复授权 | `module/Rest/config/entities-mappings/Shlinkio.Shlink.Rest.Entity.ApiKeyRole.php:38,48` | JSON 内字段无法建索引过滤，角色种类多且要按参数查询时就该拆列或拆表 |
| 身份与凭据映射 | 凭据主表 + 「角色枚举行+参数」子表表达能力边界，删凭据级联删角色 | `module/Rest/config/entities-mappings/Shlinkio.Shlink.Rest.Entity.ApiKey.php`、`...ApiKeyRole.php` | 本项目的 `key` 列存 SHA-256 哈希，原 key 取不出来，所以用 `name` 列给人辨认；借鉴时先想清楚要不要展示原 key，再决定这一列存明文还是哈希 |
| 状态机 | 长任务 status 用字符串枚举，索引与排序/过滤列一一对应 | `module/Core/migrations/Version20241212131058.php:39-54` | 枚举值写在注释而非 CHECK 约束里，脏值靠应用层把关（判断：DDL 未见 CHECK） |
| 账本与流水 | 事件明细只增不改；昂贵解析出的维度拆成可共享独立表，外键 SET NULL 保明细 | `...Visit.Entity.Visit.php:53-60`、`...VisitLocation.php:14-53` | 维度表复用前要先想清楚去重键；「清空位置数据」这类批量删依赖 SET NULL 不破坏明细 |
| 租户内业务编号 | 对外业务短码与内部自增 ID 分离，短码唯一性由（码,域名）复合唯一键表达 | `...ShortUrl.Entity.ShortUrl.php:19-24,118` | 短码大小写语义靠 bin 校集保证；业务编号列要按读路径建索引而不是只靠主键 |
| 其他（跨数据库 schema 抽象） | DDL 走 DBAL 平台抽象，upsert/NULL 排序/校集差异在代码里显式分支 | `config/autoload/entity-manager.global.php:18-22`、`ShortUrlRepository.php:33-39` | 每个平台分支都要测试覆盖；抽象层挡不住所有差异（LOWER() 性能 FIXME 就是漏网之鱼，`ShortUrlRepository.php:39-40`） |

## 来源

- [1] [oss] shlinkio/shlink @ `80599b8`，MIT 许可证（快照 `LICENSE:1-3`）。快照经 GitHub tarball 获取，只读；文中所有 `路径:行号` 均相对该快照根目录，仅对本 commit 有效。证据取自以下文件：
  - 实体映射文件（函数式 Doctrine mapping）：`module/Core/config/entities-mappings/Shlinkio.Shlink.Core.ShortUrl.Entity.ShortUrl.php`、`...Visit.Entity.Visit.php`、`...Visit.Entity.VisitLocation.php`、`...Visit.Entity.ShortUrlVisitsCount.php`、`...Visit.Entity.OrphanVisitsCount.php`、`...Tag.Entity.Tag.php`、`...Domain.Entity.Domain.php`、`...RedirectRule.Entity.ShortUrlRedirectRule.php`、`...RedirectRule.Entity.RedirectCondition.php`、`...Geolocation.Entity.GeolocationDbUpdate.php`；`module/Rest/config/entities-mappings/Shlinkio.Shlink.Rest.Entity.ApiKey.php`、`...ApiKeyRole.php`。
  - 迁移与查询代码：`module/Core/migrations/Version*.php`（19 个文件）、`module/Core/src/ShortUrl/Repository/ShortUrlRepository.php`、`module/Core/src/Visit/Listener/ShortUrlVisitsCountTracker.php`、`module/Rest/src/ApiKey/Role.php`、`module/Core/src/Visit/Model/Visitor.php`、`module/Core/src/Visit/Model/VisitType.php`、`config/autoload/entity-manager.global.php`。
  - 迁移注释：`module/Core/migrations/Version20241212131058.php:37-54` 说明了索引与查询的对应关系、status 枚举值。

## 未核实

- star 数（5.5k）来自任务说明，未在快照内验证。
- 「读取总数用 SUM(count)」未找到显式查询代码，是从计数表结构与实体关系推断的。
- Doctrine ORM 具体大版本（判断为 ORM 3，依据 `load_mappings_using_functional_style` 与 PHP 8.4 属性挂钩语法，`config/autoload/entity-manager.global.php:77`、`module/Core/src/ShortUrl/Entity/ShortUrl.php:42-47`）。
- 基础 schema 的首次创建方式：迁移目录里没有初始建表迁移，推断由安装流程用 ORM schema 工具生成，未在快照中找到对应代码路径。
- `api_key_roles.meta` 中各角色的具体 JSON 键名（只核实了列类型与角色枚举值）。
- `visit_locations` 的复用策略是「按地理串去重插入」还是「每 visit 一行」：映射层只证实了共享表结构与 SET NULL 外键，插入侧代码未读。
- MySQL/MariaDB 与 Postgres 各自的真实部署占比、性能数据：快照是纯代码仓库，无运行数据。
