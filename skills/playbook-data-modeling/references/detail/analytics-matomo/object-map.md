# Matomo 领域对象全景

> 基线：matomo-org/matomo @ `0a36ed9`（GPL-3.0，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

**口径**：只数核心 Schema 静态定义的业务表——`core/Db/Schema/Mysql.php` 的 `getTablesCreateSql()` 返回的 31 个键（用 `rg '"=> "' core/Db/Schema/Mysql.php` 过滤 `CREATE TABLE` 数出）。共 **31 张**。其中 `archive_numeric` / `archive_blob` 是「按月分表」的基名：运行时每月各建一张 `archive_numeric_YYYY_MM` / `archive_blob_YYYY_MM`（规则见 `core/DataAccess/ArchiveTableCreator.php:70-100`），这里按 README 约定各算一类并写明规则。框架自带会话/缓存表：无（`session` 表是 Matomo 自己写的 PHP 会话存储，计入）。各插件经 `core/Columns/Dimension.php` 给 `log_*` 表加列、经迁移建的插件私有表未计入（未逐一统计）。所有 `路径:行号` 出自快照 [1]。schema 定义集中在 `core/Db/Schema/Mysql.php`，安装时跳过 archive 基表（`core/Db/Schema/Mysql.php:678-679`）。

**子域划分**：追踪日志（原始埋点明细）、报表归档与调度（预聚合及其生命周期）、站点/目标/用户/权限（管理面主档）、配置/会话/运维（KV 与支撑表）。

## 追踪日志（6 张）

解决「匿名访客的每一次访问与动作如何高效落库、如何归并到 visit/visitor、转化与电商订单如何幂等去重」。写路径是单行 INSERT/INSERT IGNORE（`core/Tracker/Model.php:377-384`），读路径只在归档时聚合。事实表通过 idaction 逻辑外键引用 `log_action` 维表，全库无 FOREIGN KEY 约束。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/tracking-logs.md](schema/tracking-logs.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| log_visit | 一次访问一行，访客识别主表 | 主键 idvisit；idvisitor/config_id BINARY(8)；3 个复合索引覆盖识别与时间扫描 | 匿名身份用定长二进制，索引键短 | 是 |
| log_link_visit_action | 一次页面浏览/事件一行 | idvisit 索引；idaction_url_ref/name_ref 引维表 | 冗余 idsite/idvisitor 省 join；索引极简 | 是 |
| log_action | URL/标题/事件/SKU 去重字典 | (type, hash) 索引，hash=CRC32(name) | 超长字符串维表的哈希先查后插 | 是 |
| log_conversion | 目标转化/电商订单一行 | PK (idvisit, idgoal, buster)；UNIQUE (idsite, idorder) | 订单幂等交给唯一键 + INSERT IGNORE | 是 |
| log_conversion_item | 订单/购物车商品行项 | PK (idvisit, idorder, idaction_sku)；sku/类目引维表 | 五个类目列全部外键化到维表 | 是 |
| log_page_view_time | 页面停留时长（6.x 新增） | UNIQUE (idvisit, idlink_va)；5 个索引 | 停留时长独立成表避免膨胀主动作表 | 是 |

## 报表归档与调度（7 张）

解决「任意时段任意维度的报表不能每次扫原始日志」。归档进程把 log_* 聚合成 numeric 指标与 blob 报表写入按月分片表；`archive_invalidations` 是失效重算队列，`sequence` 给每次归档发跨 numeric/blob 共享的 idarchive，`locks` 做进程互斥。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/archive-archiving.md](schema/archive-archiving.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| archive_numeric | 按月分表的数值指标预聚合，规则：每月建 `archive_numeric_YYYY_MM` | PK (idarchive, name)；index (idsite, date1, date2, period, name(6)) | (id, name) 行式存储 + DONE 状态值表达可信度 | 是 |
| archive_blob | 按月分表的序列化报表 blob，规则同上每月一张 | PK (idarchive, name)；value LONGBLOB | 整张 DataTable 存 LONGBLOB，读取端反序列化 | 是 |
| archiving_metrics | 归档耗时自观测 | idarchive 索引 ×3 | 给归档任务本身建可观测表 | 否 |
| archive_invalidations | 失效重算队列 | status/processing_host/process_id；两条领取索引 | 队列表+状态列替代外部队列 | 是 |
| archive_failures | 归档失败记录与重试退避 | UNIQUE (idsite, archive_hash, period, date1, date2)；attempts/ts_retry_after | 唯一键防重复记录 + 退避列 | 是 |
| sequence | 发号器：archive 表 idarchive | PK name；UPDATE ... LAST_INSERT_ID(value+1) 原子发号 | 跨表共享自增号的通用解 | 是 |
| locks | 进程互斥的咨询锁 | PK key；expiry_time 带过期 | DB 咨询锁，避免依赖 GET_LOCK | 否 |

## 站点、目标、用户与权限（8 张）

管理面主档：站点（多租户锚点 idsite 贯穿全库）、站点别名域名、转化目标定义、登录账号与 API Token、两步恢复码、站点级权限矩阵、插件试用申请。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/site-user-access.md](schema/site-user-access.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| site | 站点主档（租户锚点） | PK idsite；排除 IP/参数存 TEXT 列表 | 排除规则存文本而非子表，读取一次进缓存 | 是 |
| site_url | 站点别名域名 | PK (idsite, url) | 组合主键即唯一约束，无需额外索引 | 是 |
| goal | 站点内转化目标 | PK (idsite, idgoal)；match_attribute+pattern | 目标编号在站点内自增，组合主键 | 是 |
| user | 登录账号 | PK login（字符串主键）；UNIQUE email | login 为自然主键，invite 相关列成组出现 | 是 |
| user_token_auth | API Token | UNIQUE password（哈希后唯一） | token 只存哈希 + 算法列 | 是 |
| twofactor_recovery_code | 两步验证恢复码 | login 关联 | 常规 | 否 |
| access | 站点级权限矩阵 | index (login, idsite)；access VARCHAR(50) | 权限即 (user, site, role) 三元组，不做角色表 | 是 |
| plugin_trial_request | 插件试用申请 | UNIQUE (login, plugin_name) | 试用期防重用唯一键 | 否 |

## 配置、会话与运维（10 张）

全局与插件级 KV 配置、PHP 会话、版本变更提示、人工注释、内部日志、防爆破记录、追踪错误、SQL 自 profiling。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/config-ops.md](schema/config-ops.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| option | 全局 KV 配置 | PK option_name；autoload 列+索引 | autoload 标志 + 进程内缓存 | 是 |
| plugin_setting | 插件设置（可按用户隔离） | index (plugin_name, user_login)；json_encoded 标志 | user_login='' 表示全局设置，一行两用 | 否 |
| site_setting | 站点级插件设置 | index (idsite, plugin_name) | 常规 | 否 |
| session | PHP 会话存储 | PK id(191) | Matomo 自写 SaveHandler，属项目表 | 否 |
| changes | 版本变更提示（新功能弹窗） | UNIQUE (plugin_name, version, title(100)) | 前缀唯一键防重复展示 | 否 |
| annotations | 用户在时间线上的注释 | index (idsite, date)；starred 标记 | 常规 | 否 |
| logger_message | 内部日志落库 | 索引无（低频写） | 常规 | 否 |
| brute_force_log | 登录防爆破记录 | index ip_address；attempted_at | 按清理窗口记录，行小索引窄 | 否 |
| tracking_failure | 追踪错误汇总 | PK (idsite, idfailure) | 按站点+错误码聚合而非逐条记录 | 否 |
| log_profiling | SQL 自 profiling（开发用） | UNIQUE query(100) 前缀键 | 把 SQL 指标写回库做自观测 | 否 |

## 来源

- [1] [oss] matomo-org/matomo 快照 @ commit `0a36ed9`（经 GitHub tarball 获取，GPL-3.0；本文件所有 `路径:行号` 均基于该快照根目录）

## 未核实

- 各插件经迁移自建的表（不在核心 Schema 内）未逐一统计。
- `session` 表按「项目自建」口径计入；若按更严口径（框架托管会话不算业务表）则为 30 张。
