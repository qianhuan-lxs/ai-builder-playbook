# Matomo 深读：追踪日志子域（log_* 六张表）

> 基线：matomo-org/matomo @ `0a36ed9`（GPL-3.0，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/tracking-logs.md](schema/tracking-logs.md)。

> 解决的问题：匿名访客的每一次访问、每一个动作都要立刻落库，而数据库同时还要支撑「把请求归并到 visit/visitor」「转化与电商订单不重不漏」「归档时能高效聚合」三件事。这个子域是整个产品写路径的全部。本文所有 `路径:行号` 出自快照 [1]。

## 1. 实体与关系

```mermaid
erDiagram
    log_visit ||--o{ log_link_visit_action : "idvisit"
    log_visit ||--o{ log_conversion : "idvisit"
    log_visit ||--o{ log_conversion_item : "idvisit"
    log_action ||--o{ log_link_visit_action : "idaction_url_ref / idaction_name_ref"
    log_action ||--o{ log_conversion : "idaction_url"
    log_action ||--o{ log_conversion_item : "sku/name/category2-5"
    goal ||--o{ log_conversion : "idgoal"
    log_link_visit_action ||--o{ log_page_view_time : "idlink_va"
```

要点：事实表之间的引用全部是「逻辑外键」（DDL 无 FOREIGN KEY 约束，`core/Db/Schema/Mysql.php` 全文可核对），一致性由代码维护；`log_action` 是六类动作（URL、页面标题、事件名/SKU/类目等，`type` 列区分）共用的维表。

## 2. 逐表解读

### log_visit（core/Db/Schema/Mysql.php:210-222）

- 结构：`idvisit BIGINT UNSIGNED AUTO_INCREMENT` 主键；常规列（idsite、visit_last_action_time 等）一行带过；非显然列：
  - `idvisitor BINARY(8)`——访客 ID 用 8 字节二进制而非 CHAR(16) 十六进制，所有引用它的索引键减半。
  - `config_id BINARY(8)`——设备/浏览器指纹，同一设备的多次 visit 该值相同，是「新请求是否属于进行中访问」的判据。
  - `location_ip VARBINARY(16)`——IP 存二进制，兼容 IPv4/IPv6。
- 骨架之外的几十个维度列（地理、设备、渠道等）由插件维度机制动态 ALTER TABLE 加上：维度声明 `columnName`/`type` 后由 `Dimension::install()` 建列（core/Columns/Dimension.php:253-271），卸载时 `ALTER TABLE ... DROP COLUMN`（core/Columns/Dimension.php:324-331）；已有列（如 idvisitor）也会配置一个 Dimension 类来挂 segment 与指标（plugins/CoreHome/Columns/VisitorId.php:21-30 的类注释明确「列在 CREATE TABLE 里，维度类只为配置 segment」）。
- 索引与查询（Mysql.php:217-221）：
  - `index_idsite_config_datetime (idsite, config_id, visit_last_action_time)`——新请求按「站点+指纹+时间窗」查最近一次 visit，判断是否续接（core/Tracker/Model.php:504 `findVisitor` 的 config 路径 :620）。
  - `index_idsite_idvisitor_time (idsite, idvisitor, visit_last_action_time DESC)`——按访客 ID（回访）查找；识别逻辑在 `VisitorRecognizer::findKnownVisitor`（core/Tracker/VisitorRecognizer.php:86-130），cookie 只读模式下会只查一个字段（:191-202），并支持配置的回看时间窗（:229）。
  - `index_idsite_datetime`——归档时按站点+时间范围拉 visit。

### log_action（core/Db/Schema/Mysql.php:199-208）

- 结构：`idaction` 自增主键；非显然列：`name VARCHAR(4096)`（URL/标题原文）、`hash INTEGER UNSIGNED`（`CRC32(name)`）、`type TINYINT`（动作类型）、`url_prefix TINYINT(2)`（协议前缀编码）。
- 索引：`index_type_hash (type, hash)`（Mysql.php:206）。
- 查询：写入前先批量按 (type, hash) 查 id（core/Tracker/TableLogAction.php:122-133），未命中才 `INSERT ... VALUES (?, CRC32(?), ?, ?)`（core/Tracker/Model.php:227-230）；重复行的兜底清理在 `Model::deleteDuplicateAction`（core/Tracker/Model.php:700）。segment 引擎对「精确等于」也走同一 lookup（TableLogAction.php:181-207），「包含」类匹配才退化为子查询。

### log_link_visit_action（core/Db/Schema/Mysql.php:269-281）

- 结构：`idlink_va BIGINT UNSIGNED AUTO_INCREMENT` 主键；非显然列：
  - `idaction_url_ref` / `idaction_name_ref`——当前页 URL 与标题的维表引用（命名里 ref 是历史遗留）。
  - `custom_float DOUBLE NULL`——页面加载时间等每动作浮点指标，用「一列一义」避免按动作类型拆表。
  - `pageview_position MEDIUMINT`——访问内的浏览序号。
- 索引：只有 `index_idvisit`（Mysql.php:279）。读取模式是「一次访问的全部动作一起取」，其余维度靠本表冗余的 idsite/idvisitor。

### log_conversion（core/Db/Schema/Mysql.php:245-266）

- 结构：无自增主键，`PRIMARY KEY (idvisit, idgoal, buster)`；非显然列：
  - `buster`——制造键差异，使同一 visit 对同一目标的多条转化记录能共存（判断：从主键构成读出的机械结论，官方无逐字注释）。
  - `idorder VARCHAR(100)`——电商订单号；`UNIQUE KEY unique_idsite_idorder (idsite, idorder)`（Mysql.php:264）是订单幂等的约束级保证。
  - 收入五列 `revenue / revenue_shipping / revenue_subtotal / revenue_tax / revenue_discount`（Mysql.php:257-261）——下单时一次快照全部金额分量，报表 SUM 即可，不再回查。
  - `items SMALLINT`、`pageviews_before SMALLINT`——订单内行项数、转化前浏览数，避免报表时 count 子查询。
- 写入：`INSERT IGNORE`（core/Tracker/Model.php:54-61）+ 已存在时 `UPDATE`（:82-105，WHERE 里带 idsite，:105）。

### log_conversion_item（core/Db/Schema/Mysql.php:224-242）

- 结构：`PRIMARY KEY (idvisit, idorder, idaction_sku)`；非显然列：五个类目列 `idaction_category ~ idaction_category5` 全部引用维表（Mysql.php:232-236）——商品类目层级在字典表里是普通行，不在事实表里冗余字符串；`deleted TINYINT`——购物车删除商品走标记而非删行，保住「曾加购」的语义。
- 写入：整单行项 `INSERT IGNORE` 批量落库（core/Tracker/Model.php:155-157），购物车变化 `UPDATE` 原地改（:349-360），加购清单查询 `getAllItemsCurrentlyInTheCart`（:128）。

### log_page_view_time（core/Db/Schema/Mysql.php:283-301）

- 结构：`idpageviewtime` 自增主键；非显然列：`idpageview CHAR(6) ascii_bin`（页面视图的短 id）、`time_spent INTEGER`。
- 约束与索引：`UNIQUE (idvisit, idlink_va)` 防止同一动作重复计时（Mysql.php:294）；五个索引全部以 `idvisit` 或 `idsite` 开头（:295-299），其中两个是 `(idvisit, idaction_url/name, time_spent)` 覆盖索引——按页面聚合停留时长时不用回表。

## 3. 状态机与不变量

- visit 续接不变量：同一 config_id 在时间窗内只允许一条进行中的 visit；由「先查 index_idsite_config_datetime，命中则 UPDATE visit_last_action_time（core/Tracker/Model.php:403-410，WHERE 带 idsite）」保证，窗口与只查哪个字段由 `VisitorRecognizer::shouldLookupOneVisitorFieldOnly` / `getWindowLookupThisVisit` 控制（core/Tracker/VisitorRecognizer.php:191-244）。
- 订单幂等不变量：同一站点同一 idorder 只有一行 log_conversion；由 UNIQUE 键 + `INSERT IGNORE` 保证（core/Tracker/Model.php:54-61）。
- 维表去重不变量：同一 (type, name) 只有一行 log_action；由「先查后插 + deleteDuplicateAction 兜底」保证（TableLogAction.php:122-166、Model.php:700）。判断：这是「尽力去重」而非强约束——并发下仍可能撞出重复行，靠后续清理收敛；表上没有 UNIQUE(type, hash) 是因为 CRC32 碰撞会让合法不同名行无法插入。

## 4. 典型查询与索引

- 归档聚合：LogAggregator 从 log_visit / log_link_visit_action / log_conversion 按 `idsite + visit_last_action_time/server_time` 范围聚合，走 log_visit 的 `index_idsite_datetime`；带 segment 时先把 segment 算成 `distinct log_visit.idvisit` 子查询再 JOIN（core/DataAccess/LogAggregator.php:468-474）。
- 电商指标：直接从 `log_conversion_item JOIN log_action` 取维度标签，金额 SUM 在事实表完成（core/DataAccess/LogAggregator.php:1089-1132）。
- 原始日志清理：按时间范围分批删，`iterationStep = 2000` 逐批取 id 再删（core/LogDeleter.php:64-90），删除经 LogTablesProvider 级联到全部 log_* 表（core/LogDeleter.php:28-48）。

## 5. 写入路径全景

tracker 一次请求在这六张表上的落库顺序与写法（全部经 `core/Tracker/Model.php`）：

| 步骤 | SQL 形态 | 出处 |
| --- | --- | --- |
| 识别 visit | SELECT（按 visitorId/configId 两路回退） | core/Tracker/Model.php:504-640 |
| 新 visit | 单行 `INSERT INTO log_visit` | core/Tracker/Model.php:377-384 |
| 续接 visit | `UPDATE ... WHERE idsite = ? AND idvisit = ?` | core/Tracker/Model.php:403-410 |
| 维表查 id | 批量 SELECT (type, hash) | core/Tracker/TableLogAction.php:122-133 |
| 新动作维表行 | `INSERT ... VALUES (?, CRC32(?), ?, ?)` | core/Tracker/Model.php:227-230 |
| 动作事实行 | 单行 INSERT（idlink_va 自增） | core/Tracker/Model.php:29-35（createAction） |
| 动作补充更新 | `UPDATE ... WHERE idlink_va = ?` | core/Tracker/Model.php:437-448 |
| 转化 | `INSERT IGNORE` + 命中订单键时 UPDATE | core/Tracker/Model.php:54-61、:82-105 |
| 电商行项 | 批量 `INSERT IGNORE`；购物车变化 UPDATE 原地改 | core/Tracker/Model.php:155-157、:349-360 |

segment 引擎对「属性等于某 URL」这类条件也复用维表 lookup（`getIdActionFromSegment` 精确匹配返回 idaction，「包含」匹配返回 SQL 子表达式，core/Tracker/TableLogAction.php:181-220）——判断：让「segment 过滤」和「写入」共用一套维表解析，是日志型系统里容易被忽略的一致性设计。

## 6. 与归档子域的边界

- 本子域的表只被三种代码碰：tracker 写入、归档聚合、生命周期清理。聚合入口 `LogAggregator` 的表常量与 JOIN 都以 log_visit 为锚（core/DataAccess/LogAggregator.php:111-115），电商指标从 log_conversion_item JOIN log_action 取维度标签（:1089-1132）。
- 清理由 `LogDeleter` 分批执行：`deleteVisits` 按 id 批删并级联（core/LogDeleter.php:41-48），`deleteVisitsFor` 按时间范围 `iterationStep = 2000` 逐批取 id 再删（:64-90）；级联范围由 LogTablesProvider 提供（:28）。
- 判断：「事实表不设外键」在这里是安全的，因为删除只经由唯一的 LogDeleter 通道；一旦出现旁路删除（比如直接 SQL 清理），孤儿行就永久残留。

## 7. 取舍与坑

- 学：定长二进制身份列、哈希维表、唯一键+INSERT IGNORE 的幂等、覆盖索引按读路径定制的思路。
- 坑：无外键、无强唯一约束的「代码保证一致性」要求所有写入都走同一个 Model 层；如果你有多个写入方，先把 UNIQUE 补上。
- 坑：log_visit 列宽随插件维度增长，MySQL 单行有上限，维度规划要有纪律——Matomo 用「维度注册制」而不是随便加列（core/Columns/Dimension.php:253-271）。
- 不该照搬：把 「先查后插」用在强唯一要求的场景应改用 UNIQUE + 冲突处理；CRC32 32 位在更大规模下要换 64 位哈希。

## 8. 维度注册制的更多细节

- 维度列与查询列的拼接由 `Dimension::getDbColumnJoin()` 支持（core/Columns/Dimension.php:202）——segment 与报表 SELECT 里的 `log_visit.xxx` 列名都经维度注册表解析。
- 识别回看窗口：`shouldLookupOneVisitorFieldOnly` 的注释写明「cookie only 模式下只查一个字段；带 `&iud` 参数时必须同时匹配 idvisitor 与 config_id」（core/Tracker/VisitorRecognizer.php:191-202）；窗口长度来自 `getWindowLookupThisVisit`（:229）。
- 识别后从上一条 visit 行继承的字段清单由 `getVisitorFieldsPersist` 维护（:246-250 起的字段列表）——判断：「跨 visit 沿袭的属性」是显式清单而非整行复制，字段升级时可控。

## 9. 交接

- 归档如何消费这些表：见[archive-archiving.md](archive-archiving.md)。
- 全部表清单与口径：见[object-map.md](object-map.md)。

## 10. 关键建表要点速览（改写，非原文）

```sql
-- log_visit（骨架列；维度列由插件 ALTER TABLE 追加）
CREATE TABLE matomo_log_visit (
  idvisit BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  idsite INTEGER UNSIGNED NOT NULL,
  idvisitor BINARY(8) NOT NULL,
  config_id BINARY(8) NOT NULL,
  visit_last_action_time DATETIME NOT NULL,
  location_ip VARBINARY(16) NOT NULL,
  INDEX (idsite, config_id, visit_last_action_time),
  INDEX (idsite, visit_last_action_time),
  INDEX (idsite, idvisitor, visit_last_action_time DESC)
);

-- log_conversion（无自增，主键即身份；订单唯一键）
CREATE TABLE matomo_log_conversion (
  idvisit BIGINT UNSIGNED NOT NULL,
  idsite INT UNSIGNED NOT NULL,
  idgoal INT NOT NULL,
  buster INT UNSIGNED NOT NULL,
  idorder VARCHAR(100) NULL,
  revenue DOUBLE NULL, revenue_shipping DOUBLE NULL, revenue_subtotal DOUBLE NULL,
  revenue_tax DOUBLE NULL, revenue_discount DOUBLE NULL,
  items SMALLINT UNSIGNED NULL, pageviews_before SMALLINT UNSIGNED NULL,
  PRIMARY KEY (idvisit, idgoal, buster),
  UNIQUE KEY unique_idsite_idorder (idsite, idorder),
  INDEX index_idsite_datetime (idsite, server_time)
);
```

要点全部对应 core/Db/Schema/Mysql.php:210-222（log_visit）与 :245-266（log_conversion）。

## 来源

- [1] [oss] matomo-org/matomo 快照 @ commit `0a36ed9`（经 GitHub tarball 获取，GPL-3.0；`路径:行号` 基于该快照根目录）

## 未核实

- 并发下 log_action 重复率的实际表现、`buster` 的官方语义说明未读到逐字出处（已标判断）。
- 访客识别时间窗的具体默认值与配置项名只读了代码分支，未逐项核对配置默认值。
