# Shlink 领域对象全景

> 基线：shlinkio/shlink @ `80599b8`（MIT）。`路径:行号` 相对快照根目录，只对该 commit 有效。

- **口径**：统计 shlinkio/shlink @ `80599b8` 快照中项目自己建的全部业务表。数法：`grep -o "setTable('...')"` 扫 `module/Core/config/entities-mappings/` 与 `module/Rest/config/entities-mappings/` 得 12 张实体表，加上 ShortUrl 映射里 `setJoinTable` 的 `short_urls_in_tags`（`module/Core/config/entities-mappings/Shlinkio.Shlink.Core.ShortUrl.Entity.ShortUrl.php:101`）与迁移 `createTable` 的 `redirect_conditions_in_short_url_redirect_rules`（`module/Core/migrations/Version20240224115725.php:53`），共 **14 张**。已删除的 `device_long_urls`（`module/Core/migrations/Version20240227080629.php:17-19` 注释 "Drop device_long_urls table"）不计入。快照无框架级会话/缓存表。
- **schema 定义在哪**：实体映射 `module/Core/config/entities-mappings/*.php`（10 个文件）与 `module/Rest/config/entities-mappings/*.php`（2 个）；增量迁移 `module/Core/migrations/Version*.php`（19 个文件，无初始建表迁移，见卡片「未核实」）。

## 短链核心（4 张）

短链服务的主干：`short_urls` 是唯一的跳转热路径表，一切规则（有效期、限流、行为开关）都做成它的可空列，让跳转只查一次；`domains` 让同一短码在不同域名下复用，并把「异常流量去哪」建模为域名属性；`tags` + 中间表提供分类筛选。这里最值得学的是 `(short_code, domain_id)` 复合唯一键 + 可空 `domain_id` 的语义，以及 TEXT 长链用哈希列支撑等值查询。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/short-url-core.md](schema/short-url-core.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `short_urls` | 短码→长链映射与跳转规则 | `domain_id` FK→domains 可空 RESTRICT；`author_api_key_id` FK→api_keys SET NULL；`UNIQUE (short_code, domain_id)`；`IDX_long_url_hash` | TEXT(2048) 长链另存 BINARY(32) 哈希列做等值查询；max_visits/有效期建模为可空列 | 是 |
| `domains` | 自定义域名与兜底跳转 | `authority` 唯一 | 域名的根路径/404/无效码三种兜底跳转做成三列 | 是 |
| `tags` | 标签字典 | `name` 唯一 | 全局唯一标签名，无 scope 维度 | 是 |
| `short_urls_in_tags` | 短链↔标签多对多 | 两列分别 FK CASCADE | 纯关系中间表，无业务列 | 是（并入 tags 小节） |

## 点击统计（4 张）

高频写与实时读的矛盾在这里解：`visits` 是只增不改的明细流水（每次跳转一条），`visit_locations` 把昂贵的 IP 地理解析拆成可共享维度行；`short_url_visits_counts` / `orphan_visits_counts` 是「(对象, 是否机器人, 1..100 随机槽位)」的预聚合计数，用分片 upsert 消掉热点行。要小心：孤儿访问与正常访问同表靠 `type` 区分，统计口径要记得排除。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/visit-analytics.md](schema/visit-analytics.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `visits` | 点击明细流水 | `short_url_id` FK CASCADE；`visit_location_id` FK SET NULL；`IDX_visits_date`、`visits_potential_bot_IDX`（单列；早先的复合索引 `IDX_visits_potential_bot` 已被 `Version20230303164233.php:22-23` 删除） | 列宽上限在应用层裁剪（UA 512/referer 1024 等）；`type` 区分正常/孤儿/导入 | 是 |
| `visit_locations` | IP 地理位置解析结果 | `is_empty` 标记空结果；国家/城市/时区/经纬度可空 | 维度可共享多行 visit；清空位置不破坏明细 | 是（并入 visits 小节） |
| `short_url_visits_counts` | 每短链预聚合计数 | `UNIQUE (short_url_id, potential_bot, slot_id)`；FK CASCADE | 100 槽位随机打散热点行，读侧 SUM | 是 |
| `orphan_visits_counts` | 无短链访问预聚合 | `UNIQUE (potential_bot, slot_id)`（`...OrphanVisitsCount.php:45`） | 同构表少一个维度列，别误写成同一张表 | 提及 |

## 跳转规则（3 张）

同一短码按请求特征路由到不同长链：规则挂优先级，条件是（类型,key,value）三元组。条件本是规则的附属物，却用中间表多对多存储，靠 `cascadePersist` + `orphanRemoval` 把生命周期完全挂到规则上。要小心：中间表形态是为「条件复用」留的余地，读代码时要意识到业务语义仍是一对多。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/redirect-rules.md](schema/redirect-rules.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `short_url_redirect_rules` | 条件跳转规则 | `short_url_id` FK CASCADE；`priority` 排命中顺序 | 规则的命中顺序用数字列而非插入顺序 | 是 |
| `redirect_conditions` | 匹配条件（类型+key+value） | 无独立 FK，经中间表挂规则 | `type` 存 enum 字符串，`match_key/value` 可空 | 是 |
| `redirect_conditions_in_short_url_redirect_rules` | 规则↔条件中间表 | 两侧 FK CASCADE（`Version20240224115725.php:53`） | ORM 当单向一对多用：cascadePersist+orphanRemoval | 是（并入规则小节） |

## API 授权（2 张）

REST API 凭据与能力边界：`api_keys` 存 key 的 SHA-256 哈希（唯一、可过期、可停用），`api_key_roles` 用「枚举角色行 + JSON 参数列」表达三种能力限制（只管自己创建的/限定域名/隐藏孤儿统计）。要小心：`key` 列存的是哈希，原 key 取不出来，辨认 key 靠 `name` 列——两个迁移先把存量明文并进 `name`、再把 `key` 全部改成哈希（`module/Core/migrations/Version20241105094747.php:12-38`、`Version20241105215309.php:14-40`）。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/api-auth.md](schema/api-auth.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `api_keys` | API Key 凭据 | `` `key` `` 唯一；`expiration_date` 可空 | `key` 存 SHA-256 哈希，鉴权按哈希等值查找（`module/Rest/src/Service/ApiKeyService.php:135-138`）；原 key 靠 `name` 辨认 | 是 |
| `api_key_roles` | Key 的角色与参数 | `meta` JSON NOT NULL；`UNIQUE (role_name, api_key_id)`；FK CASCADE | 权限粒度用行、参数用 JSON 列，加角色不改表 | 是 |

## 系统运维（1 张）

GeoIP 数据库文件的更新任务状态。单行单任务，索引与查询一一对应，是「任务进度表怎么建索引」的最小样本。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/ops.md](schema/ops.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| `geolocation_db_updates` | GeoIP 库更新任务进度 | `IDX_geolocation_date_updated`、`IDX_geolocation_status_filesystem` | status 枚举写在注释里（in-progress/success/error）；索引按查询意图建并写明原因（`Version20241212131058.php:51-54`） | 是 |

## 来源

- [oss] shlinkio/shlink @ `80599b8`，MIT 许可证（快照 `LICENSE:1-3`）。快照经 GitHub tarball 获取，只读。表中 `路径:行号` 相对快照根目录，仅对本 commit 有效；逐列细节见 `cards/shortlink-shlink.md` 与对应映射/迁移文件。

## 未核实

- 「基础 schema 的首次创建方式」：迁移目录没有初始建表迁移，推断由安装流程用 ORM schema 工具生成，未读到对应代码。
- 各表的运行时行数量级、查询耗时：纯代码仓库，无运行数据。
