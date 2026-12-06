# Dify 子域深读：工具、触发器与数据源接入

> 本篇涉及的 2 个子域，每张表的全部字段分别见 [schema/tool-trigger.md](schema/tool-trigger.md)、[schema/tools-and-plugins.md](schema/tools-and-plugins.md)。

子域范围：工具与插件 11 张、触发器与自动化 8 张、数据源接入 5 张，共 24 张。证据基于快照 commit `c352bd2` [1]，`路径:行号` 相对快照根目录；MCP 工具供应商与部分触发器表只有类定义级信息。

## 1. 子域要解决的业务问题

1. 工具有四种来源（平台内置、用户自定义 API、MCP、把工作流发布为工具），每种的凭据形态不同——内置/API 工具要存密钥，MCP 是远端服务，工作流工具没有凭据只有引用；
2. 应用要能被事件驱动：webhook、定时、插件事件三类触发，触发本身是一次可能失败的异步任务，要可观测、可重试；
3. 数据源（Notion 等）的 OAuth 凭证要区分系统级与租户级。

## 2. 实体与关系

```mermaid
erDiagram
    tenants ||--o{ tool_builtin_providers : "内置工具凭据"
    tenants ||--o{ tool_api_providers : "自定义 API 工具"
    tenants ||--o{ tool_workflow_providers : "工作流即工具"
    tenants ||--o{ tool_mcp_providers : "MCP 工具"
    apps ||--o{ app_triggers : "触发配置"
    apps ||--o{ workflow_webhook_triggers : "webhook 绑定"
    apps ||--o{ workflow_schedule_plans : "定时计划"
    apps ||--o{ workflow_trigger_logs : "触发日志"
    tenants ||--o{ datasource_providers : "数据源实例"
```

## 3. 每张表的非显然列、约束与索引

### 工具域（`api/models/tools.py`）

- `tool_builtin_providers`（`tools.py:73-125`）：内置工具的**租户级凭据行**。`encrypted_credentials`（LongText）密文；`credential_type`（api-key/oauth2 枚举）+ `expires_at`（BigInteger 默认 -1 表示不过期）——同一张表表达两类凭据生命周期；`is_default` 标记默认凭据组；`visibility`（PermissionEnum，默认 ALL_TEAM）与供应商凭据同构；唯一约束 (tenant_id, provider, name) 允许同一内置工具存多套命名凭据。`tenant_id` 可空（历史行）；`name` 的 server_default 是 `'API KEY 1'`——命名凭据的产品化默认值直接落在 DDL。
- `tool_api_providers`（`tools.py:128-199`）：用户自定义 API 工具。列清单（改写）：`icon`（String 255）、`schema`（LongText，OpenAPI 原文）、`schema_type_str`（枚举：openapi/swagger 等）、`description`（LongText）、`tools_str`（解析后的工具清单 JSON）、`credentials_str`（凭据 JSON）、`privacy_policy`、`custom_disclaimer`——**原文与解析结果都入库**，运行期不再解析 OpenAPI；读取侧 `tools` 属性即时 Pydantic 校验解析结果（`tools.py:185-191`）。唯一约束 (name, tenant_id)。
- `tool_label_bindings`（`tools.py:202-221`）：`tool_id`（String 64，**多态字符串**，可指向四类工具任一）+ `tool_type`（枚举辅助判别）+ label_name；(tool_id, label_name) 唯一。
- `tool_workflow_providers`（`tools.py:224-232` 起）：把工作流发布为工具，unique(name, tenant_id)；列未读全。
- `tool_mcp_providers`（`tools.py:288-293` 起）：MCP 供应商，列未读。
- `tool_label_bindings`（`tools.py:202-221`）：工具标签，`tool_id` 是 String(64) **多态字符串**（可指向四类工具任一），(tool_id, label_name) 唯一。
- `tool_model_invokes`（`tools.py:380-385` 起）：工具内部模型调用的用量记录，列未读。
- `tool_files`（`tools.py:471-476` 起）、`tool_conversation_variables`（`tools.py:430-435` 起）：工具运行期文件与会话变量，列未读。
- `tool_published_apps`（`tools.py:505-510` 起）：类名 `DeprecatedPublishedAppTool`——旧发布机制遗留表保留，注释/类名即弃用标记。
- `tool_oauth_system_clients` / `tool_oauth_tenant_clients`（`tools.py:33-72`）：工具 OAuth 客户端的系统级/租户级两级分表，列未读。

### 触发器域（`api/models/trigger.py`）

- `workflow_trigger_logs`（`trigger.py:205-313`）：触发执行的完整台账，是本域最有看点的表。
  - 一行一次触发：`trigger_type`（webhook/schedule/plugin 枚举）、`trigger_data`（完整触发数据 JSON）与 `inputs`（仅入参）**分开两列**，注释写明 inputs 独立是为「方便查看」——日志宽表里为高频阅读路径单开一列。
  - 执行关联：`workflow_run_id` 可空（未执行即失败）；`queue_name`（String 100）+ `celery_task_id` 记录投递到哪个 Celery 队列、哪个任务——跨系统追踪落库。
  - 重试：`retry_count` 内联；`status` 枚举（WorkflowTriggerStatus）+ error。
  - 主键 uuidv7（时间有序）。
  - 索引六条：(tenant_id, app_id)、status、created_at、workflow_run_id、workflow_id——列表、待重试扫描（status）、按运行/按工作流反查各一条。
- `workflow_webhook_triggers`（`trigger.py:316-334` 起）：webhook 与「应用×节点」的绑定，docstring 列出的列：app_id（绑定具体应用）、node_id（工作流中哪个起始节点）、tenant_id、`webhook_id`（对外 URL 路由段，模板 `…/triggers/webhook/:webhook_id`）、created_by/created_at/updated_at；tenant_id 索引。
- `trigger_oauth_system_clients` / `trigger_oauth_tenant_clients`（`trigger.py:145-204`）：触发器 OAuth 客户端的系统级/租户级两级分表，列未读。
- `workflow_schedule_plans`（`trigger.py:468-487` 起）：定时计划，列未读。
- `workflow_plugin_triggers`（`trigger.py:373-391` 起）、`app_triggers`（`trigger.py:419-438` 起）：插件触发注册与应用级触发配置，列未读。
- `trigger_subscriptions` / `trigger_oauth_system_clients` / `trigger_oauth_tenant_clients`（`trigger.py:67-204`）：外部事件订阅与触发器 OAuth 两级客户端，列未读。

### 数据源域（`api/models/oauth.py` + `api/models/source.py`）

- `datasource_providers`（`oauth.py:30-63`）：租户的数据源实例。`encrypted_credentials` 用 **AdjustedJSON（JSONB）** 存密文——与其他域的 LongText 密文不同，这里凭据结构直接落 JSONB；`auth_type` 字符串列、`visibility` 复用 PermissionEnum、`expires_at`（Integer 默认 -1）；唯一约束 (tenant_id, plugin_id, provider, name)，索引 (tenant_id, plugin_id, provider)。
- `datasource_oauth_params`（`oauth.py:15-27`）：系统级 OAuth client 参数，unique(plugin_id, provider)，credentials JSONB。**没有 tenant_id**——平台级表混在租户体系里，靠约束区分。
- `datasource_oauth_tenant_params`（`oauth.py:66-91`）：租户级 OAuth 参数（租户自带 client），unique(tenant_id, plugin_id, provider)。
- `data_source_oauth_bindings` / `data_source_api_key_auth_bindings`（`source.py:14-54`）：旧链路的 OAuth 绑定与 API key 绑定，列未读。

### 系统级/租户级两层凭证的域间同构

三个域对「OAuth 客户端归谁」给出了一致答案——系统一份、租户一份：

| 域 | 系统级表 | 租户级表 | 证据 |
| --- | --- | --- | --- |
| 数据源 | datasource_oauth_params（unique(plugin_id, provider)，无 tenant_id） | datasource_oauth_tenant_params（unique(tenant_id, plugin_id, provider)） | `api/models/oauth.py:15-27,66-91` |
| 工具 | tool_oauth_system_clients | tool_oauth_tenant_clients | `api/models/tools.py:33-72` |
| 触发器 | trigger_oauth_system_clients | trigger_oauth_tenant_clients | `api/models/trigger.py:145-204` |

数据源域用「无 tenant_id 列 + 唯一约束」表达系统级，工具/触发器域直接按表名分层。判断：分表比共表加 scope 列更直白，代价是三套同构表；这层同构适合抽公共模块，但 Dify 各域独立成文件，读的时候要自己拼出这张对照表。

### 数据源实例列清单（改写）

- `datasource_providers`：tenant_id、name、provider（String 128）、plugin_id、auth_type、`encrypted_credentials`（AdjustedJSON/JSONB）、user_id、avatar_url（默认 'default'）、is_default、expires_at（Integer 默认 -1）、visibility（PermissionEnum）——与供应商/工具域的凭据行同构，但密文列直接是 JSONB 类型（`api/models/oauth.py:40-52`）。
- `datasource_oauth_params`：plugin_id + provider + `system_credentials`（AdjustedJSON）——系统级 OAuth client 的密钥也是 JSONB 密文（`api/models/oauth.py:25-27`）。

### 触发日志与工作流运行的衔接

- `workflow_trigger_logs` 的一行横跨「接收→投递→执行」三段：`workflow_run_id` 可空（未执行即失败），`queue_name`（String 100）+ `celery_task_id`（String 255）把 Celery 侧任务号落库，跨系统追踪不靠日志拼接（`api/models/trigger.py:253,264-265`）。
- `elapsed_time/total_tokens` 可空回填——执行完成后由回调更新，触发行因此有 update 语义，不是纯 append-only。
- `to_dict` 的输出字段（287-313）就是管理端触发详情页的数据契约：机器字段（trigger_metadata/trigger_data）与人类字段（inputs/outputs/status/retry_count）并列输出。
- 判断：把「触发」独立成台账而不挂在 run 行上，是因为触发可能失败于运行开始之前（webhook 校验失败、队列投递失败）——失败的触发没有 run 可挂。

### 定时与插件触发的定位

- `workflow_schedule_plans`（`trigger.py:468-487` 起）与 `workflow_plugin_triggers`（`trigger.py:373-391` 起）：定时计划与插件事件注册，列未读；从类型字典类（WorkflowSchedulePlanDict，`trigger.py:55`）与触发日志的 trigger_type 三值（webhook/schedule/plugin，`trigger.py:219`）可确认三类触发最终都汇入同一张 trigger_logs 台账。
- `app_triggers`（`trigger.py:419-438` 起）：应用级触发配置，列未读。

## 4. 状态机与不变量

- 触发日志状态机：触发接收（写行）→ 投递 Celery（queue_name/celery_task_id 落值）→ 执行（workflow_run_id 落值、status 推进、elapsed_time/total_tokens 回填）→ 失败重试（retry_count 递增）。推进代码在服务层（未读）；模型层可见的是字段齐备的可观测闭环。
- 内置工具凭据生命周期：`credential_type=oauth2` 时 `expires_at` 承载过期时间戳（秒级 BigInteger），api-key 时恒为 -1；由 `CredentialType` 枚举区分（`api/models/tools.py:113-116`）。
- webhook 不变量：一个 webhook_id 对应一个「应用×节点」绑定；URL 即 webhook_id，泄漏即可调用（鉴权细节未读）。
- 数据源实例：`is_default` 一租户每 provider 至多一条默认（应用层保证，未见唯一约束兜底——未核实）。

## 5. 典型查询与支撑索引

| 查询 | 索引/约束 | 证据 |
| --- | --- | --- |
| 租户的内置工具凭据 | unique(tenant_id, provider, name) | `api/models/tools.py:81` |
| 自定义 API 工具列表 | unique_api_tool_provider (name, tenant_id) | `api/models/tools.py:136` |
| 工具标签过滤 | unique(tool_id, label_name) | `api/models/tools.py:210` |
| 应用的触发历史 | workflow_trigger_log_tenant_app_idx | `api/models/trigger.py:240` |
| 扫描待重试/卡住的触发 | workflow_trigger_log_status_idx | `api/models/trigger.py:241` |
| 触发日志时间线 | workflow_trigger_log_created_at_idx | `api/models/trigger.py:242` |
| 从运行/工作流反查触发 | workflow_run_id / workflow_id 索引 | `api/models/trigger.py:243-244` |
| webhook 路由定位 | tenant_id 索引 + webhook_id（唯一性未读到） | `api/models/trigger.py:334` |
| 租户数据源列表 | datasource_provider_auth_type_provider_idx | `api/models/oauth.py:35` |
| 系统级 OAuth 参数读取 | unique(plugin_id, provider) | `api/models/oauth.py:19` |
| 租户级 OAuth 参数读取 | unique(tenant_id, plugin_id, provider) | `api/models/oauth.py:70` |
| 触发器 OAuth 客户端解析 | 类定义级（列未读） | `api/models/trigger.py:145-204` |
| 工具内模型调用统计 | tool_model_invokes（列未读） | `api/models/tools.py:380-385` |
| 内置工具凭据唯一性 | unique(tenant_id, provider, name) | `api/models/tools.py:81` |
| 自定义工具按名点查 | unique_api_tool_provider (name, tenant_id) | `api/models/tools.py:136` |
| 触发日志按工作流聚合 | workflow_trigger_log_workflow_id_idx | `api/models/trigger.py:244` |
| 定时计划管理 | workflow_schedule_plans（列未读） | `api/models/trigger.py:468-487` |
| 触发详情输出契约 | to_dict 覆盖机器字段与人类字段 | `api/models/trigger.py:287-313` |
| 数据源实例默认切换 | is_default 列（应用层保证唯一） | `api/models/oauth.py:48` |
| 触发日志租户+应用列表 | workflow_trigger_log_tenant_app_idx | `api/models/trigger.py:240` |
| 自定义工具按租户列举 | unique_api_tool_provider (name, tenant_id) 反向 | `api/models/tools.py:136` |

## 6. 取舍与坑

1. **触发日志一行一触发、重试计数内联**：观测面完整，但高频触发场景下行数与写入都会膨胀——照搬要配保留期清理策略（本项目未见该表的归档/清理机制，未读到）。
2. **OpenAPI 原文与解析结果双列入库**：换解析器版本需要重解析全量行；好处是彻底摆脱运行期解析失败。
3. **多态 tool_id**（String）省了一张统一工具表，但失去外键约束——删工具时悬挂标签要靠应用层清理。
4. **Deprecated 表保留**（tool_published_apps）：类名标记弃用而表不下线，适合灰度迁移期；稳态后应迁移数据并删表。
5. **系统级表混在租户 schema 里**（datasource_oauth_params 无 tenant_id）：靠 unique 约束区分层级，读代码时容易误判作用域；新设计建议至少加 scope 列或独立 schema。
6. 本域密文列有两种形态（LongText vs JSONB），读取代码分支更多，判断：统一成一种会更省心。
7. **工具凭据是加密体系的一等公民**：内置工具密文（LongText）与供应商凭据走同一套租户 RSA 加密；`visibility` 列与 provider_credentials 同枚举——「谁能用这把凭据」在全库是一种语义。
8. **触发日志的 inputs 单列**看似冗余，实则是日志可读性的低成本设计：trigger_data 是机器形态（含配置），inputs 是人看形态；同类做法在归档表（run_* 列组）也出现了。
9. **DDL 里的产品默认值**（内置工具凭据名默认 `'API KEY 1'`，`api/models/tools.py:88-92`）：把产品文案写进 server_default 可以让首批行开箱即用，但改文案时要处理已写入的旧行——判断：慎用，枚举/开关类默认值适合，文案类不适合。
10. **触发日志主键 uuidv7**（`api/models/trigger.py:248`）：高频插入的日志类新表都在换 uuidv7，业务实体表还在 uuid4——从主键选型就能看出表的写入温度。
11. **OAuth 两级分层的职责**：系统级参数是平台代管 client（租户零配置可用），租户级参数让租户带自己的 client（审计与限额归租户）——两级都要支持时，先查租户级再回退系统级是常见顺序（回退代码未读，进未核实）。
12. **触发日志允许更新**（elapsed_time/total_tokens/status 回填）：与纯 append-only 的审计表不同，触发台账是「任务状态表」——写入方要处理并发回填（同一行由 worker 更新），行级锁即可，但别把它当审计导出源。
13. **API 工具的 credentials_str 与内置工具的 encrypted_credentials 不同名也不同义**：前者是调用自定义 API 时要带的参数模板，后者是加密凭据——两张表都叫「凭据」但生命周期不同，读代码时先分清。
14. **触发域没有独立的重试队列表**：重试语义（retry_count/status）内联在触发日志行上——重试不产生新行，历史重试次数只保留最新计数，过程留痕靠 Celery 侧。

## 来源

- [1] [oss] langgenius/dify @ commit `c352bd2`，快照经 GitHub tarball 获取，许可证见快照 `LICENSE`（修改版 Apache 2.0）。

## 未核实

- `tool_mcp_providers`、`tool_workflow_providers`、`tool_files`、`tool_model_invokes`、`tool_conversation_variables` 及触发器域 `trigger_subscriptions`、`app_triggers`、`workflow_schedule_plans`、`workflow_plugin_triggers`、`trigger_oauth_*` 的列级设计。
- webhook 调用的鉴权与防重放机制。
- 触发日志的清理/保留策略。
- 数据源同步（增量拉取）的调度实现。
