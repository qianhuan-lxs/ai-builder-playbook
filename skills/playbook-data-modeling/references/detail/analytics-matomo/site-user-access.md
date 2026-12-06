# Matomo 深读：站点、目标、用户与权限子域

> 基线：matomo-org/matomo @ `0a36ed9`（GPL-3.0，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/site-user-access.md](schema/site-user-access.md)。

> 解决的问题：一个自托管实例要同时服务成百上千个「站点」（每个站点就是一个租户），站点要能定义自己的转化目标，人要能被授权到站点粒度，机器要能用 Token 调 API。这个子域定义了贯穿全库的 `idsite` 和登录/授权模型。本文所有 `路径:行号` 出自快照 [1]。

## 1. 实体与关系

```mermaid
erDiagram
    site ||--o{ site_url : "1:N 别名域名"
    site ||--o{ goal : "1:N 目标，idgoal 站点内自增"
    user ||--o{ access : "1:N 授权"
    site ||--o{ access : "1:N 被授权"
    user ||--o{ user_token_auth : "1:N API Token"
    user ||--o{ twofactor_recovery_code : "1:N 恢复码"
    user ||--o{ plugin_trial_request : "1:N 试用申请"
```

要点：`site.idsite` 是全库事实表与归档表的租户外键（逻辑外键）；权限不做角色表，「角色」是 `access` 表上的字符串枚举值。

## 2. 逐表解读

### site（core/Db/Schema/Mysql.php:116-138）

- 结构：`idsite INTEGER UNSIGNED AUTO_INCREMENT` 主键；常规列（name、timezone、currency 等）一行带过；非显然列：
  - `ecommerce / sitesearch TINYINT`——站点级功能开关。
  - `exclude_unknown_urls TINYINT`、`excluded_ips / excluded_parameters / excluded_user_agents / excluded_referrers TEXT`——排除规则按「一行文本列表」存，不拆子表。判断：规则条数少、只在追踪端一次性读入内存做匹配，文本列表换来了零 join；但规则多了以后没有行级管理粒度，是拿维护性换简单性。
  - `creator_login VARCHAR(100)`——创建者，软引用 user.login。
- 查询：站点主档全量小（几百行级），追踪与后台都整表缓存读取。

### site_url（Mysql.php:165-170）

- 结构：`PRIMARY KEY (idsite, url)`——组合主键兼唯一约束与查询索引，url VARCHAR(190) 受索引长度约束。
- 查询：按 url 反查站点（追踪请求按 Referer 归属站点）；组合主键左前缀含 idsite，站点内查别名也走同一索引。

### goal（Mysql.php:172-187）

- 结构：`PRIMARY KEY (idsite, idgoal)`——目标编号在站点内从 1 自增（应用层分配），非全局自增；非显然列：
  - `match_attribute VARCHAR(20)` + `pattern VARCHAR(255)` + `pattern_type VARCHAR(25)`——目标匹配规则（访问某 URL / 包含 / 事件名等），把「转化定义」数据化，追踪端逐请求评估。
  - `revenue DOUBLE`——每次转化默认收入；`allow_multiple / case_sensitive` 等行为开关。
- 不变量：idgoal 的站点内唯一由组合主键保证；删除目标后历史 log_conversion 行仍引用其 id（无外键，报表按 idgoal 聚合时配合 goal 表缺失即「已删目标」）。

### user（Mysql.php:57-78）

- 结构：`login VARCHAR(100)` 字符串主键（自然键，全库以 login 而非数字 id 引用用户）；非显然列：
  - `password VARCHAR(255)` + `ts_password_modified / ts_sessions_invalidated TIMESTAMP`——密码改后全端会话失效的时间戳。
  - `superuser_access TINYINT`——超管旗标，配合 access 表的站点级授权。
  - `invited_by / invite_token / invite_link_token / invite_expired_at / invite_accept_at`——邀请注册一组列。
  - `UNIQUE INDEX uniq_email (email)`（Mysql.php:76）。
- 种子数据：安装时 `INSERT IGNORE` 写入 anonymous 用户与其默认 Token（core/Db/Schema/Mysql.php:698-705）——幂等安装的一个小示范。

### user_token_auth（Mysql.php:79-96）

- 结构：`idusertokenauth BIGINT` 自增主键；非显然列：
  - `password VARCHAR(191)`——存的是 Token 的哈希；`UNIQUE KEY uniq_password(password)`（Mysql.php:94）——哈希唯一即「同一 Token 只能出现一次」，认证时按哈希点查。
  - `hash_algo VARCHAR(30)`——哈希算法随行存，支持换算法。
  - `system_token / access_level / secure_only / last_used / date_expired`——Token 类型与生命周期。
- 查询：认证按哈希唯一键点查；「用户的所有 Token」按 login 过滤。

### twofactor_recovery_code（Mysql.php:98-103）与 plugin_trial_request（:451-459）

- 恢复码表常规（login + code，自增主键）。
- 试用申请表：`UNIQUE INDEX index_login_plugin_name (login, plugin_name)`——一人一插件只能申请一次；`(plugin_name, ts_requested)` 索引服务按插件看申请量。

### access（Mysql.php:106-114）

- 结构：`idaccess` 自增主键；`login` + `idsite` + `access VARCHAR(50)`——三元组即授权；`INDEX index_loginidsite (login, idsite)`（Mysql.php:112）。
- 设计意图：不建 role 表、不建 site_user 关联表，权限矩阵一行搞定「某人对某站点有什么角色」。判断：授权模型简单到极致的前提是权限粒度只有「站点 × 少数角色」，一旦要按功能模块授权就得重构——这是「枚举值权限」的适用边界。

## 3. 状态机与不变量

- 邀请状态由 user 行上的一组时间戳列表达（invite_expired_at/invite_accept_at），无独立状态表；判断：状态少时「时间戳组」比状态机表轻。
- 会话失效不变量：`ts_password_modified` / `ts_sessions_invalidated` 晚于会话签发时间的会话一律无效——单列时间戳比较，代码在 auth 层实现。
- Token 生命周期：date_created → date_expired → last_used，哈希唯一保证 Token 不可能重复签发同值。

## 4. 典型查询与索引

- 权限校验：后台每个请求按 (login, idsite) 查 access（索引 `index_loginidsite`），超管走 user.superuser_access 短路。
- Token 认证：API 请求按 `uniq_password` 哈希唯一键点查一行，行内带 login 与 access_level。
- 站点归属：追踪请求按 url 查 site_url 组合主键；按 idsite 读 site 行做规则匹配。

## 5. 补充细节：token 与恢复码表

- user_token_auth 的完整生命周期列（core/Db/Schema/Mysql.php:79-95）：`description`（长度上限取常量 Model::MAX_LENGTH_TOKEN_DESCRIPTION，:82）、`system_token`（系统令牌标记，:85）、`access_level`（:90，令牌可低于用户权限）、`secure_only`（:89）、`last_used / date_created / date_expired`（:86-88）、`ts_rotation_notified / ts_expiration_warning_notified`（:91-92，轮换与过期提醒已通知标记）。判断：把「令牌治理」（轮换提醒、过期预警）做成列，是 API Key 管理产品化的细节。
- twofactor_recovery_code（:98-103）：`login + recovery_code VARCHAR(40)`，自增主键——一次性码用完即删/失效，无状态列。判断：恢复码不设 used 标记意味着消费逻辑在应用层，抄的时候建议补 `used_at` 列。

## 6. site 的更多列与权限矩阵补充

- site 的运营列（core/Db/Schema/Mysql.php:116-138）：`ecommerce / sitesearch` 开关（:122-123）、`sitesearch_keyword_parameters / sitesearch_category_parameters TEXT`（:124-125，站内搜索参数名自定义）、`group / type`（:133-134，站点分组与类型，type 支撑非网站类统计对象）、`keep_url_fragment`（:135）。goal 的 `event_value_as_revenue`（:184）允许把事件值计为收入。
- access 没有 UNIQUE (login, idsite) 约束，只有普通索引 index_loginidsite（core/Db/Schema/Mysql.php:112）。判断：同一用户同一站点理论上可插多行角色，语义靠应用层「一站点一角色」约定；这是「约束缺席靠纪律」的又一个例子。
- 匿名用户种子：安装时 `INSERT IGNORE` 写入 anonymous 用户并配默认令牌（core/Db/Schema/Mysql.php:698-705）——匿名访问报表的授权主体是一行真实数据，不是代码里的特判。

## 7. 取舍与坑

- 学：字符串自然主键（user.login）在用户被外键密集引用的场景能省大量 join，代价是改名困难——Matomo 干脆不允许改 login。
- 学：Token 存哈希 + 算法列 + 唯一键，认证路径仍是点查；令牌治理列（轮换/过期提醒）值得抄。
- 学：站点级「排除规则」用文本列而非子表，规则量小且整体消费时是正确取舍。
- 坑：access 枚举权限没有资源级细粒度；idgoal 站点内自增依赖应用层正确分配，并发建目标需要站点级互斥。
- 坑：全库以 login 为逻辑外键，用户表主键类型变更影响面大；新项目若预期要改用户模型，用不可变数字 id + login 唯一键更稳。

## 8. 邀请流的列组语义

- user 行上的邀请列组（core/Db/Schema/Mysql.php:67-71）：`invited_by`（邀请人）、`invite_token / invite_link_token`（两种令牌）、`invite_expired_at / invite_accept_at`（截止与接受时间）。判断：邀请是「用户行上的低频子状态」，没有独立表——邀请被拒/过期就是这些列被清空，审计面弱；要审计邀请历史的系统应另建事件表。

## 9. 速查

| 表 | 一句话 | 关键约束/索引 |
| --- | --- | --- |
| site | 租户锚点 | PK idsite；规则文本列组 |
| site_url | 别名域名 | PK (idsite, url) |
| goal | 站点内目标 | PK (idsite, idgoal)；匹配规则三列 |
| user | 登录账号 | PK login；UNIQUE email |
| user_token_auth | API Token | UNIQUE 哈希 + 算法列 |
| twofactor_recovery_code | 2FA 恢复码 | login 关联 |
| access | 站点权限矩阵 | index (login, idsite) |
| plugin_trial_request | 试用申请 | UNIQUE (login, plugin_name) |

## 10. 交接

- 这些表的 idsite 如何贯穿日志与归档：见[tracking-logs.md](tracking-logs.md) 与[archive-archiving.md](archive-archiving.md)。
- 全部表清单：见[object-map.md](object-map.md)。

## 11. 关键建表要点速览（改写，非原文）

```sql
CREATE TABLE matomo_user (
  login VARCHAR(100) PRIMARY KEY,
  password VARCHAR(255) NOT NULL,
  email VARCHAR(100) NOT NULL,
  superuser_access TINYINT UNSIGNED DEFAULT 0,
  ts_password_modified TIMESTAMP NULL,
  ts_sessions_invalidated TIMESTAMP NULL,
  invited_by VARCHAR(100) NULL,
  invite_token VARCHAR(191) NULL,
  UNIQUE INDEX uniq_email (email)
);

CREATE TABLE matomo_access (
  idaccess INTEGER UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  login VARCHAR(100) NOT NULL,
  idsite INTEGER UNSIGNED NOT NULL,
  access VARCHAR(50) NULL,
  INDEX index_loginidsite (login, idsite)
);

CREATE TABLE matomo_goal (
  idsite INT NOT NULL,
  idgoal INT NOT NULL,
  match_attribute VARCHAR(20) NOT NULL,
  pattern VARCHAR(255) NOT NULL,
  pattern_type VARCHAR(25) NOT NULL,
  revenue DOUBLE NOT NULL,
  PRIMARY KEY (idsite, idgoal)
);
```

要点对应 core/Db/Schema/Mysql.php:57-78（user）、:106-114（access）、:172-187（goal）。

## 来源

- [1] [oss] matomo-org/matomo 快照 @ commit `0a36ed9`（经 GitHub tarball 获取，GPL-3.0；`路径:行号` 基于该快照根目录）

## 未核实

- goal.idgoal 的站点内分配的具体代码位置未逐行核对（从主键构成与 UI 语义推断，已标判断）。
- access 角色枚举的完整取值列表未逐一核对。
