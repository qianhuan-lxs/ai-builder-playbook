# open-ai-canvas 子域深读：日志与可观测

> 基线：ddcat-ai/open-ai-canvas @ 037b5833（MIT；本地完整克隆）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

> 本子域每张表的全部字段（列、Go 类型、类型标签、约束与索引）见 [schema/logs-and-observability.md](schema/logs-and-observability.md)。

## 1. 这个子域解决什么业务问题

平台按积分计费、代用户调用付费的模型上游，出任何争议（「为什么扣我积分」「调用失败了谁负责」）都要能拿证据；同时平台自己也是多租户 SaaS，登录安全、邮件送达、站点流量都要留痕。约束是：日志里不能出现密钥、Cookie、验证码明文，也不能无限增长。这个子域要回答：

1. **每次上游调用留什么**——请求响应、Token 用量、金额、协议插件版本，哪些入库哪些只投影。
2. **登录事件怎么快照**——用户改名、会话过期后，历史日志不能被改写。
3. **邮件投递留痕但不泄密**——验证码、SMTP 凭据都不能进日志。
4. **站点流量统计怎么匿名**——不存 IP、不关联账号。
5. **Agent 历史怎么分层**——热数据有配额，冷数据压缩归档。
6. **管理员改了技能谁来作证**——用一个时间列让同步不再覆盖管理员修改。

七张表按「谁消费」分两类：管理端排查用（请求日志、登录日志、邮件日志、审计）和运营统计用（站点事件、日活聚合）；Agent 冷归档独立成表的原因见第 3 节。

## 2. 实体与关系

```mermaid
erDiagram
    users ||--o{ api_call_logs : "调用"
    model_channels ||--o{ api_call_logs : "经哪个渠道"
    tasks ||--o{ api_call_logs : "关联任务"
    billing_orders ||--o{ api_call_logs : "关联账单"
    users ||--o{ login_logs : "登录事件"
    users ||--o{ email_logs : "系统邮件"
    users ||--o{ user_notification_settings : "订阅"
    users ||--o{ user_daily_activities : "日活聚合"
    users ||--o{ admin_audit_events : "操作人"
    cloud_agent_executions ||--o| cloud_agent_history_archives : "终态冷归档"
    skills ||--o{ skill_versions : "管理员编辑时间戳"
```

`api_call_logs` 的渠道/模型列属于渠道子域（见 [channels-and-models](channels-and-models.md)）；`cloud_agent_executions` 本体与 `agent_storage_usages` 热历史账本属于 Agent 子域（见 [agent-runtime](agent-runtime.md)）；`skills` 表本身属于插件与技能子域（见 [identity-team-plugin](identity-team-plugin.md)）。本篇只讲日志侧。

## 3. 逐表解读：非显然列、约束与索引

### api_call_logs（`backend/internal/model/models_channel.go:131-193`）

表结构：36 位主键；`user_id`、`channel_id`、`task_id`、`billing_order_id` 等外键列；`request_body`/`response_body`/`generation_content_json` 三个 text 大字段；时间两列。非显然列：

- 协议插件四列（嵌入 `APICallProtocol`，:124-129）：`protocol_plugin_id/name/version/provider_id`——日志按**实际调用**固化插件发行版本与协议 ID，插件升级或重绑后旧日志仍显示原值（迁移 v114，`backend/internal/database/migrations.go:419`、`502-511`）。
- `generation_content_json`（:188）：只为新视频生成根请求保存脱敏提示词与资源引用清单；不含请求头、密钥、签名 URL 与内嵌媒体，任务成功后压缩输入、同 ID 重试不改写旧快照（迁移 v98；文档 `docs/content/docs/backend/backend-database.mdx:172-178`）。DTO（`backend/internal/model/api_log_generation.go:5-22`）注明这是管理员只读投影，资源身份与凭据留在私有快照里。
- `cache_write_tokens`（:169）：缓存写入的输入 Token，**已计入 input_tokens**；结算时普通输入 = input − cached − cache_write。写日志时把各家协议的 usage 归一成这一口径（Anthropic 的 `input_tokens` 不含缓存项，写日志时补齐；文档 :313）。
- `created_at_epoch`（:192）：迁移 v56 增加的 Unix 秒派生列，`BeforeCreate` 派生（:195-204），SQLite 时间过滤走裸列索引。
- 用量与计量的列族（:151-183）：`input_tokens/output_tokens/cached_tokens/cache_write_tokens` 四列 Token、`usage_available` 标记上游是否给了真实用量、`video_seconds/media_count` 是按秒与按张计量的数量、`billable`/`source`/`request_kind`（poll/root 等请求分类）把「这次调用该不该计费」表达成可过滤的列；`estimated_cost_micros/cost_available/currency` 是上游报价口径的成本估算，与积分结算分离。
- 失败定位列：`error_code` 带索引（:181），`provider_status/status_code/duration_ms/poll_count`（:160-164）把「失败在哪一跳、重试了几次」留在行内。
- 一批 `gorm:"-"` 投影列（:137-150,172-175）：用户名、渠道名、任务状态、账单金额都是列表查询时 join/计算出来的，不入库——日志表不冗余可变的主数据显示。
- 索引：`idx_api_logs_user_created`、`idx_api_logs_channel_created`、`idx_api_logs_model_created`、`idx_api_logs_status_created`、`idx_api_logs_kind_status_created`（:134-191），加 `idx_api_logs_created_epoch`。管理端按人/渠道/模型/状态/时间过滤各走各的组合索引。

### login_logs（`backend/internal/model/models_login_log.go:6-22`）

- 事件快照列：`username/display_name/account` 是**事件时刻的快照**，用户改名或删除后历史不改写（:5 注释）。
- `user_id` 可空（:8）：识别不了用户的失败登录记 null，不伪造归属；尝试账号在消息里脱敏（文档 `docs/content/docs/backend/backend-database.mdx:519`）。
- `session_ref`（:18）：会话 ID 的**单向哈希**，能关联不能认证（文档 :517）。
- 写入纪律：登录成功日志与会话签发、退出日志与有效会话撤销各自**同一事务提交**，日志写失败会回滚会话操作（文档 :517）——日志不是旁路，是事务的一部分。
- 枚举列：`event` 是 login/logout，`method` 是 password/email/sms/linuxdo/verification/unknown，`source` 区分 login/registration/logout，`result` 是 success/failed（文档 `docs/content/docs/backend/backend-database.mdx:515`）。刷新令牌、重新核验、自然过期不算登录/退出事件，不补造历史（:519）。
- 不自动删除（文档 :519）；user/event/method/result/ip/session_ref/created_at 全部有索引（:7-21）。

### email_logs + user_notification_settings（`backend/internal/model/models_email.go`）

- `email_logs`（:6-18）：每次系统邮件投递一行，字段齐但每列都窄。

  - `stage` 记失败发生在哪个 SMTP 环节（auth、rcpt_to）；`reason` 是脱敏后的 SMTP 回复（最长 500 字）。
  - 主题里的 6 位验证码入库前替换为 `******`；不存正文（迁移 v91；文档 `docs/content/docs/backend/backend-database.mdx:211-216`）。
  - `user_id` 可空（:8），test 类邮件可以没有归属用户。
- `purpose` 白名单七种：registration/password_reset/verification/profile_email/email_changed/test/consumption_report（文档 :215）——每类邮件的投递结果都落同一张表，排查送达问题按 purpose 过滤。
- `status` 三值 sent/failed/skipped（文档 :215）：skipped 是「没发就结束」（如未订阅的日报），和失败分开统计，送达率不被人为抬高。
- `user_id` 可空串（`backend/internal/model/models_email.go:8`），test 类邮件可以没有归属用户。
- 保留 90 天，后台每 6 小时清理一次（文档 :215）。
- `smtp_host` + `duration_ms`（:15-16）把「卡在哪个服务器、慢在哪一跳」留在行内，配合 `stage` 定位 SMTP 会话阶段。
- `user_notification_settings`（:21-27）：主键 user_id；`consumption_report_enabled` 带索引（:23），订阅人群一条索引查完；`last_consumption_report_date`（东八区 `YYYY-MM-DD`）用条件更新保证一天只发一次；**没有记录等同未订阅**，不为全量用户补默认行——订阅是用户行为，默认行会把「没订阅」伪装成「订阅过」。

### site_traffic_events（`backend/internal/model/models_site_traffic.go:4-12`）

全表只有 7 列：随机 UUID 主键（重试按主键幂等，文档 :163）、`visitor_hash`/`session_hash`（浏览器随机 UUID 的 SHA-256，不关联账号）、`received_at_epoch`（服务端接收秒，同批同值）、白名单化的 `type/page/action`。刻意不存 IP、完整 URL、提示词、客户端时间；IP 只临时用于写入限流的散列桶（文档 `docs/content/docs/backend/backend-database.mdx:157-170`）。索引两个：`(received_at_epoch)` 和 `(type, received_at_epoch)`（:8-9）。按 Asia/Shanghai 保留 365 个自然日，worker 用独立单槽租约分批删除；查询同时限定保留窗口——清理延迟不会扩大可查范围（文档 :170）。

### admin_audit_events（`backend/internal/model/models.go:24-34`）

只追加：actor/action/target_type/target_id 四列索引 + `metadata_json`。注释写明「禁止作为可编辑业务状态使用」——审计是证据不是状态。写审计的点都是管理员强校验写路径：品牌变更（文档 :673）、插件平台停用（:803）、工作台工具与预设的管理写入（:854）、MCP 平台管理变更（:153）；审计条目刻意「不含凭据」——密文与密钥不进审计正文。

### 日志与配额、引用保护的耦合

请求日志不是孤立大字段：`generation_content_json` 快照大小计入日志存储配额；保留期内快照里的资源引用参加素材删除保护与孤儿扫描，正常清理或明确删除后释放该引用（文档 :178）。删日志和删资源共用同一套引用检查，这是「日志里存了资源 ID」的代价管理方式。

### user_daily_activities（`backend/internal/model/models_platform.go:5-19`）

`(day, user_id)` 唯一的日活预聚合行：登录数、任务数、Agent 消息数、画布活跃、素材/资源计数。用一行计数器替代「按日志表扫描聚合」，是典型的预涂层。

### cloud_agent_history_archives（`backend/internal/model/cloud_agent.go:35-42`）

终态 Agent 运行的 gzip 冷归档：`payload_gzip` 二进制 + 原始/压缩字节数（:38-40），压缩率在行内可查。归档**不计入**账号热历史配额（配额账本是 `agent_storage_usages`，迁移 v110 同时补齐漏记的热历史用量，`backend/internal/database/migrations.go:395-400`）；全局热总量由 `resource.agentHistoryGlobalMB` 上限约束，超限先整理旧终态（文档 :593）。删除对话时连同归档删除，但任务、画布、素材和账务记录不受影响（文档 :585）。执行检查点本体、事件与消息的职责划分见 [agent-runtime](agent-runtime.md)，本篇只看冷侧。

### skills 的管理员修改记录（`backend/internal/model/models_platform.go:195-198`）

技能域没有独立的「修改日志」表，而是两个可空时间列：`admin_info_edited_at` 与 `admin_content_edited_at`。非空时内置技能启动同步不再覆盖对应部分，GitHub 同步保留名称简介（迁移 v83，`backend/internal/database/migrations.go:780-793`）。这是「用一个时间戳代替修改历史」的最小方案：只需回答「谁改过、同步让不让路」，不需要回答「改成了什么」。

## 4. 状态机与不变量

- **日志不可改写**：login_logs 快照列、api_call_logs 的协议插件列与生成快照都是「写入即定稿」，后续只读。保证方式不是触发器或权限，而是写路径纪律：这些列只在创建时赋值，代码里没有更新入口；要改的「状态」（如任务状态）放可变的主表，不放进日志。
- **请求日志成本非持久**：`creditCostMicrocredits` 是管理端投影，从账单快照计算，不落库（`backend/internal/model/models_channel.go:149-150`；文档 :782）——成本口径变了，历史日志显示跟着账单快照走，不自己存一份会过期的数。
- **邮件日报一天一次**：`last_consumption_report_date` 条件更新（`backend/internal/model/models_email.go:20,24`）。
- **站点事件保留窗口双保险**：查询同时限定 365 天窗口，清理任务延迟不扩大可查范围（文档 :170）。
- **Agent 热/冷边界**：热账本（`agent_storage_usages`）与冷归档分开计量；超限账号只能缩减不能增长（文档 `docs/content/docs/backend/backend-database.mdx:117-121`）。
- **请求日志成本非持久**：`creditCostMicrocredits` 是管理端投影，从账单快照计算，不落库（`backend/internal/model/models_channel.go:149-150`；文档 :782）。
- **邮件日报一天一次**：`last_consumption_report_date` 条件更新（`backend/internal/model/models_email.go:20,24`）。
- **Agent 热/冷边界**：热账本（`agent_storage_usages`）与冷归档分开计量；超限账号只能缩减不能增长（文档 `docs/content/docs/backend/backend-database.mdx:117-121`）。

## 5. 典型查询与支撑索引

| 查询 | 索引 |
| --- | --- |
| 管理端按用户 + 时间列调用日志 | `idx_api_logs_user_created (user_id, created_at)` |
| 按渠道/模型定位失败请求 | `idx_api_logs_channel_created` / `idx_api_logs_model_created` |
| 按请求类型与状态过滤（如只看失败的 poll） | `idx_api_logs_kind_status_created (request_kind, status, created_at)` |
| SQLite 时间范围 | `idx_api_logs_created_epoch` / `idx_tasks_created_epoch`（epoch 裸列） |
| 登录日志按人/事件/结果筛选 | login_logs 各列单列索引（`backend/internal/model/models_login_log.go:7-21`） |
| 站点统计按类型 + 时间 | `idx_site_traffic_type_received_at (type, received_at_epoch)` |
| 邮件送达排查按人 + 用途 | email_logs 的 user_id/purpose/recipient/status 单列索引（`backend/internal/model/models_email.go:8-17`） |
| 订阅用户圈选（发日报） | `user_notification_settings.consumption_report_enabled` 索引 |
| 审计按操作人与目标回溯 | admin_audit_events 的 actor/action/target_type/target_id 四列索引（`backend/internal/model/models.go:27-31`） |
| Agent 冷归档按运行取回 | `cloud_agent_history_archives` 的 run_id 主键 + user_id 索引（`backend/internal/model/cloud_agent.go:36-37`） |

## 6. 取舍与坑

- **迁移 v56 把「时间格式」当成索引问题来修**：SQLite 存 ISO 字符串，范围过滤不走索引；方案不是改时间列类型，而是加 epoch 派生列 + 回填 + 新索引（`backend/internal/database/migrations.go:1365-1378`）。跨 SQLite/PostgreSQL 双支持的项目都会遇到，这个解法可移植。
- **迁移 v98/v114 的快照纪律**：生成内容快照「不自动回填无法证明来源的历史素材」；协议插件版本「历史未留痕的保留空值」——日志迁移只补列，不伪造历史（`docs/content/docs/backend/backend-database.mdx:42,178`）。照搬要点：给日志表加新维度时，旧行为空比猜一个值安全。
- **迁移 v53 的日志事务化**：登录日志与会话操作同事务，失败回滚。代价是日志表故障会放大成登录故障；换来的是「会话存在但日志缺失」不可能出现。安全审计场景值得，纯分析日志不要这么绑。
- **迁移 v110 的冷热分层**：Agent 历史 512KB 级 checkpoint 热存、终态 gzip 冷存，配额只数热数据（`backend/internal/database/migrations.go:395-400`；文档 :585）。对话类产品的历史表会先撞配额而不是先撞容量，账本表（agent_storage_usages）比「查询时 count 字节」便宜得多。
- **迁移 v99（站点统计）的最小化是设计目标不是妥协**：七列、无 IP、无 URL、哈希访客、单槽租约清理（文档 :157-170）。统计类表的列越少，「误存敏感信息」的面就越小；需要新维度时走白名单枚举而不是加自由文本列。
- **匿名统计的最小化是法律级取舍**：站点访问表连「客户端时间」都不存，统一用服务端接收秒（`docs/content/docs/backend/backend-database.mdx:168`）。 visitor 哈希仍是可关联标识，项目自己也在文档里声明「不能视为真实人数」——照搬时同样要写清边界。
- **审计的「只追加」要用注释钉住**：`AdminAuditEvent` 的类型注释直接写「禁止作为可编辑业务状态使用」（`backend/internal/model/models.go:24-25`）。审计表一旦被业务查询依赖，就会产生改审计行的动机；把「只读」写进类型文档是最便宜的防线。
- **技能的「修改记录」用两个时间列解决**（迁移 v83）：管理员改过基本信息或内容后，内置技能启动同步与 GitHub 同步分别让路（`backend/internal/database/migrations.go:780-793`）；v83 还一次性把「退休清单且未经后台编辑」的旧内置技能转成 status=2，此后上架下架由管理员决定（文档 :299）。如果只需要「同步要不要让路」，时间列比修改历史表便宜得多。
- **反过来也一样**：需要回答「改成了什么、什么时候改的、谁改的」时，时间列不够用——那时该上的是 append-only 审计表或不可变版本表，本项目的对应件是 `admin_audit_events` 与 `skill_versions`。
- **不该照搬**：`api_call_logs` 存完整请求/响应正文（request_body/response_body text 列），在没有保留期约束的前提下会让表体积失控；这个项目的正文留存与日志配额、资源引用保护绑在一起（文档 :178），照搬前先想清楚保留策略。

## 来源

- [oss] ddcat-ai/open-ai-canvas @ 037b5833，MIT。请求日志 `backend/internal/model/models_channel.go:124-204`；登录日志 `backend/internal/model/models_login_log.go:5-22`；邮件 `backend/internal/model/models_email.go:5-27`；站点事件 `backend/internal/model/models_site_traffic.go:3-12`；审计 `backend/internal/model/models.go:24-34`；日活 `backend/internal/model/models_platform.go:5-19`；冷归档 `backend/internal/model/cloud_agent.go:35-42`；技能编辑列 `backend/internal/model/models_platform.go:195-198`。
- [oss] 同上，迁移 `backend/internal/database/migrations.go:395-400,502-511,780-793,1365-1378`。
- [doc] 仓库专题文档 `docs/content/docs/backend/backend-database.mdx:157-178,211-216,513-519,782-784`。

## 未核实

- `api_call_logs` 的保留期与清理任务：文档只提「日志保留期间」参与资源引用保护，未读到具体天数与清理代码。
- `user_daily_activities` 的更新时机（登录/任务回调/素材写入哪条路径触发）：未读聚合写入代码，只确认了表结构与唯一键。
- `login_logs` 的存储上限或分表策略：未读到，现状按不清理理解。
- 管理端 CSV 导出与日志列表的投影细节：`http.raw` 用于二进制响应是前端约定，服务端导出实现未读。
- `user_daily_activities` 的聚合写入时机（登录时/任务回调时）：未读实现。
