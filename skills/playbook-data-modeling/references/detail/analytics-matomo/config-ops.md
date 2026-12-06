# Matomo 深读：配置、会话与运维子域

> 基线：matomo-org/matomo @ `0a36ed9`（GPL-3.0，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/config-ops.md](schema/config-ops.md)。

> 解决的问题：全局开关、插件设置、会话、版本提示、内部日志这些「小数据」放哪、怎么缓存、怎么避免为每个布尔值建表。这个子域表都很小，但每一张都演示了一个「小数据表」的通用做法。本文所有 `路径:行号` 出自快照 [1]。

## 1. 实体与关系

这些表彼此独立、多为单表 KV 或轻量行表；与业务表的关联只有字符串键（login/idsite/plugin_name）。核心张力是「读极频、写偶发」——所以缓存设计比表结构更重要。

## 2. 逐表解读

### option（core/Db/Schema/Mysql.php:313-320 + core/Option.php）

- 结构：`option_name VARCHAR(191) PRIMARY KEY`（KV 的自然主键）、`option_value LONGTEXT`、`autoload TINYINT`；`INDEX autoload(autoload)`。
- autoload 机制：启动时一次性把 `autoload=1` 的行全部载入进程内缓存（core/Option.php:276 `autoload()`），此后 get/set 都走缓存、必要时回写；autoload 索引就是为这次全表捞取而建。写回是 UPDATE 失败再 `INSERT IGNORE`（core/Option.php:186-200）。
- 值得学：版本号、安装时间、上次清理时间这类「读每请求都命中」的小状态全部进 autoload，避免膨胀 config 表的读放大。要小心：autoload 行的总大小决定每次启动的内存与耗时，大对象不要 autoload。

### plugin_setting / site_setting（Mysql.php:141-163）

- plugin_setting：`plugin_name + setting_name + setting_value LONGTEXT + json_encoded TINYINT + user_login`，索引 `(plugin_name, user_login)`；`user_login=''` 表示插件全局设置，非空表示按用户隔离——一行两用，省一张表。
- site_setting：同构但按 `idsite` 维度，索引 `(idsite, plugin_name)`。
- `json_encoded` 标志让值列既可存字符串也可存 JSON，读取端按标志反序列化。判断：这是「类型打标」的最小实现，比 EAV 建多列轻得多。

### session（Mysql.php:322-329）

- `id VARCHAR(191) PK, modified INTEGER, lifetime INTEGER, data MEDIUMTEXT`——Matomo 自写的 PHP 会话 SaveHandler 表；按「项目自建表」口径计入业务表（含它共 31 张）。
- 查询：会话读写都是主键点查；过期清理按 modified/lifetime 批量删。

### changes（Mysql.php:461-473）

- 版本变更提示（新功能弹窗数据）：`UNIQUE KEY unique_plugin_version_title (plugin_name, version, title(100))`——title 只取前 100 字符进唯一键，保证同一插件版本的同一提示只展示一次。
- 值得学：通知去重做成唯一键 + 应用层 INSERT IGNORE，而不是「查过再插」。

### annotations（Mysql.php:474-483）

- 用户在报表时间线上的注释：`idsite + date + note + starred + user`，索引 `(idsite, date)`——按站点按日期段展示。

### 运维小表（logger_message :189-197、brute_force_log :426-434、tracking_failure :436-443、log_profiling :303-311）

- logger_message：内部日志表，自增主键无额外索引——判断：日志表不建多余索引是「写入优先」的自觉。
- brute_force_log：`ip_address VARCHAR(60) + attempted_at + login`，索引 `index_ip_address`（:431）——登录失败按 IP 聚合判断封禁。
- tracking_failure：`PRIMARY KEY (idsite, idfailure)`——同一站点同一错误码只有一行（date_first_occurred + request_url），按「错误类型」而非「逐条请求」记录，天然防膨胀。
- log_profiling：`query TEXT + count + sum_time_ms`，`UNIQUE KEY query(query(100))` 前缀唯一键（:309）——tracker 层把每条 SQL 的执行次数与耗时累计回写（core/Tracker/Db.php:98-114），开发期自观测 SQL 热点。

## 3. 状态机与不变量

- option 无状态机；不变量是「name 唯一」由主键保证，缓存与库的一致性由「先写库再改缓存」的代码路径维持（core/Option.php:174-200）。
- changes 不变量：同 (plugin, version, title) 只一行，唯一键硬保证。
- tracking_failure 不变量：同 (idsite, idfailure) 只一行，组合主键硬保证。

## 4. 典型查询与索引

- option：启动全量捞取走 `INDEX autoload`（autoload=1 的行）；未 autoload 的单键读写走主键点查。
- plugin_setting：后台读某插件某用户的全部设置走 `(plugin_name, user_login)` 索引。
- session/brute_force_log/log_profiling：全部是主键或唯一前缀键点查/聚合，无复杂 join。

## 5. 运维小表的完整列清单

- logger_message（core/Db/Schema/Mysql.php:189-197）：`tag VARCHAR(50)`（日志来源组件）、`timestamp TIMESTAMP`、`level VARCHAR(16)`、`message TEXT`——只有自增主键，无任何二级索引。
- brute_force_log（:426-434）：`id_brute_force_log` 自增、`ip_address VARCHAR(60)`、`attempted_at DATETIME NOT NULL`、`login VARCHAR(100) NULL`；唯一索引 `index_ip_address`（:431）——按 IP 聚合判断封禁窗口。
- tracking_failure（:436-443）：`idsite + idfailure` 组合主键、`date_first_occurred DATETIME`、`request_url MEDIUMTEXT`——同一站点同一错误码只有一行，错误样本存最近一次的 URL。
- log_profiling（:303-311）：`query TEXT + count + sum_time_ms`，`UNIQUE KEY query(query(100))` 前缀唯一键——tracker 层把 SQL 指标按查询前缀聚合回写（core/Tracker/Db.php:98-114：recordQueryProfile 计时、recordProfiling 累计落库）。
- annotations（:474-483）：`idsite + date + note TEXT + starred + user`，索引 (idsite, date)——报表时间线上的人工批注。
- changes（:461-473）：`created_time / plugin_name / version / title / description / link_name / link`，`UNIQUE (plugin_name, version, title(100))`（:471）——「同一版本同一提示只弹一次」靠前缀唯一键。
- session（:322-329）：`id VARCHAR(191) PK / modified INTEGER / lifetime INTEGER / data MEDIUMTEXT`——Matomo 自写的 PHP 会话 SaveHandler；判断：会话数据放库而非 Redis，是自托管产品「零外部依赖」取舍。

## 6. option 的缓存语义

- 写入路径：先 UPDATE（core/Option.php:186-191），影响行数为零再 `INSERT IGNORE` 兜底（:200）——「存在则改、不存在则插」不用唯一键冲突异常也能工作。
- `set($name, $value, $autoload = 0)` 的 autoload 参数（:71-76）：默认 0，即非热配置不进启动缓存；判断：autoload 与否是每个调用点自己声明的，容易出现「该 autoload 的没 autoload」的性能回归，抄的时候建议配 lint 或约定。
- 进程内缓存初始化只捞 `autoload=1` 的行（:276 起），单键读取未命中缓存才回库。

## 7. 取舍与坑

- 学：小状态进 autoload KV，不建「开关表」；通知与错误用唯一键去重；日志类表不建花哨索引。
- 学：`user_login=''` 这类「哨兵值」复用一张表表达两种 scope——省表但要求所有查询记得带 scope 条件，漏了就是越权读。判断：新项目更建议拆成两张表或加显式 scope 列 + 复合唯一键。
- 坑：option_name 是唯一键，长 name 会撞索引长度限制（VARCHAR(191) 是 utf8mb4 下的妥协）；KV 表的 value 无类型，全靠 json_encoded 式打标或约定。

## 8. session 为什么算业务表

`session` 由 Matomo 自写的 PHP 会话 SaveHandler 使用（表结构 Mysql.php:322-329），不是框架自带的迁移产物；按 README「不含框架的会话表」口径它处于边界——本库把它计入（31 张），若按更严口径为 30 张（判断：两种口径都成立，全景已注明）。

## 9. 速查

| 表 | 一句话 | 关键约束/索引 |
| --- | --- | --- |
| option | 全局 KV + autoload | PK name；INDEX autoload |
| plugin_setting | 插件设置（可按用户） | index (plugin_name, user_login)；json_encoded |
| site_setting | 站点级插件设置 | index (idsite, plugin_name) |
| session | PHP 会话存储 | PK id |
| changes | 版本提示去重 | UNIQUE (plugin, version, title(100)) |
| annotations | 时间线批注 | index (idsite, date) |
| logger_message | 内部日志 | 仅主键 |
| brute_force_log | 防爆破记录 | index ip_address |
| tracking_failure | 追踪错误汇总 | PK (idsite, idfailure) |
| log_profiling | SQL 自 profiling | UNIQUE query(100) |

## 10. 交接

- 权限与站点主档：见[site-user-access.md](site-user-access.md)。
- 全部表清单：见[object-map.md](object-map.md)。

## 11. 关键建表要点速览（改写，非原文）

```sql
CREATE TABLE matomo_option (
  option_name VARCHAR(191) PRIMARY KEY,
  option_value LONGTEXT NOT NULL,
  autoload TINYINT DEFAULT 1,
  INDEX autoload (autoload)
);

CREATE TABLE matomo_plugin_setting (
  idplugin_setting BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  plugin_name VARCHAR(60) NOT NULL,
  setting_name VARCHAR(255) NOT NULL,
  setting_value LONGTEXT NOT NULL,
  json_encoded TINYINT UNSIGNED DEFAULT 0,
  user_login VARCHAR(100) DEFAULT '',
  INDEX (plugin_name, user_login)
);

CREATE TABLE matomo_tracking_failure (
  idsite BIGINT UNSIGNED NOT NULL,
  idfailure SMALLINT UNSIGNED NOT NULL,
  date_first_occurred DATETIME NOT NULL,
  request_url MEDIUMTEXT NOT NULL,
  PRIMARY KEY (idsite, idfailure)
);
```

要点对应 core/Db/Schema/Mysql.php:313-320（option）、:141-151（plugin_setting）、:436-443（tracking_failure）。判断：`autoload DEFAULT 1` 意味着「默认进启动缓存」，新增全局配置项时不想进缓存必须显式传 0——与 core/Option.php 的写入参数（:71-76）对照着看。

## 12. 其余小表建表要点（改写）

```sql
CREATE TABLE matomo_brute_force_log (
  id_brute_force_log BIGINT AUTO_INCREMENT PRIMARY KEY,
  ip_address VARCHAR(60) NULL,
  attempted_at DATETIME NOT NULL,
  login VARCHAR(100) NULL,
  INDEX index_ip_address (ip_address)
);

CREATE TABLE matomo_session (
  id VARCHAR(191) PRIMARY KEY,
  modified INTEGER, lifetime INTEGER,
  data MEDIUMTEXT
);

CREATE TABLE matomo_changes (
  idchange INTEGER UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  created_time DATETIME NOT NULL,
  plugin_name VARCHAR(60) NOT NULL,
  version VARCHAR(20) NOT NULL,
  title VARCHAR(255) NOT NULL,
  UNIQUE KEY unique_plugin_version_title (plugin_name, version, title(100))
);
```

要点对应 core/Db/Schema/Mysql.php:426-434、:322-329、:461-473。判断：brute_force_log 只索引 IP 不索引时间——封禁判断按 IP 拉全量再在内存里数时间窗，记录量按清理窗口控制。

## 来源

- [1] [oss] matomo-org/matomo 快照 @ commit `0a36ed9`（经 GitHub tarball 获取，GPL-3.0；`路径:行号` 基于该快照根目录）

## 未核实

- session 过期清理任务的具体实现（ScheduledTasksRunner）未逐行核对。
- plugin_setting 的 `json_encoded` 读取端分支只读了 schema 与写入侧，读取端反序列化路径未展开。
