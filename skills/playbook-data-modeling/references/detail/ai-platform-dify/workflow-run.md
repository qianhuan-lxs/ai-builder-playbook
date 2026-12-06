# Dify 子域深读：工作流定义与运行

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/workflow-run.md](schema/workflow-run.md)。

子域范围：`workflows`、`workflow_version_counters`、`workflow_runs`、`workflow_node_executions`、`workflow_node_execution_offload`、`workflow_app_logs`、`workflow_archive_logs`、`workflow_run_archive_bundles`、变量三表、暂停两表、画布评论三表、`workflow_agent_node_bindings`，共 17 张。证据基于快照 commit `c352bd2` [1]，`路径:行号` 相对快照根目录。

## 1. 子域要解决的业务问题

1. 画布要能随时改（草稿），又要按发布版本复现历史（版本行）——版本号还要对用户友好（#N 连续递增）；
2. 每次运行携带整张画布与大 JSON，写入量是全平台最大的；要能观测（实时节点状态）又要能控制库体积（卸载+归档）；
3. 调试期的变量、暂停恢复的上下文如何落库；
4. 创建者可能是控制台账号也可能是终端用户，所有运行表都要统一表达。

## 2. 实体与关系

```mermaid
erDiagram
    apps ||--o{ workflows : "草稿+版本行"
    apps ||--|| workflow_version_counters : "版本号分配器"
    workflows ||--o{ workflow_runs : "运行"
    workflow_runs ||--o{ workflow_node_executions : "节点执行"
    workflow_node_executions ||--o{ workflow_node_execution_offload : "大字段卸载"
    workflow_runs ||--o| workflow_pauses : "暂停"
    workflow_pauses ||--o{ workflow_pause_reasons : "原因(遗留)"
    conversations ||--o{ workflow_conversation_variables : "会话变量"
    workflow_runs ||--o{ workflow_app_logs : "应用日志"
    workflow_app_logs ||--o| workflow_archive_logs : "归档窄快照"
    workflow_run_archive_bundles }o--|| tenants : "月度归档索引"
```

## 3. 每张表的非显然列、约束与索引

### workflows（`api/models/workflow.py:169-298`）

- `version`：'draft'（每应用一份，`VERSION_DRAFT` 常量 `api/models/workflow.py:271`）或发布版本串；`version_number` 可空整数是用户可见 #N，草稿行不参与唯一性——部分唯一索引 `(app_id, version_number) WHERE version_number IS NOT NULL`（`api/models/workflow.py:206-212`）。
- `graph`（LongText）：nodes+edges 整张画布 JSON；`features`（LongText）应用级功能开关。二者在发布时整体复制进新版本行。
- `environment_variables/conversation_variables/rag_pipeline_variables`：三个 LongText JSON 列存变量**定义**（运行值另存）；`__post_init__` 保证字符串形态（`api/models/workflow.py:253-269`）。
- `marked_name/marked_comment`：给版本行打的书签（版本别名）。
- 索引：(tenant_id, app_id, version) 列版本；部分唯一索引防编号重复。

### 发布即复制

- `Workflow.new` 类方法（`api/models/workflow.py:273-298`）是创建版本行的工厂：tenant_id/app_id/type/version/graph/features/created_by/变量三组等全部显式传入——发布流程就是把当前草稿的字段逐个拷进新行；方法体内 graph/features 直接赋值，不做深变换，保证版本行与草稿逐字一致。
- `marked_name/marked_comment` 书签列让「发布」与「命名版本」解耦：书签可改可删，版本行本身不可变。

### workflow_version_counters（`api/models/workflow.py:750-765`）

- 两列表：app_id（主键）+ last_version_number。类注释明确三条不变量：一应用一行；号只增不复用；app_id 多态（应用/管道/快照共用 UUID 空间）因此不需要 owner-type 列。
- 判断：用一个 2 列小表换掉 `max(version)+1`，是并发发布下最便宜的正确性方案；行数与应用数同阶，几乎零维护。

### workflow_runs（`api/models/workflow.py:791-963`）

- 冻结拷贝三列：`graph/inputs/outputs` LongText——运行时的画布与数据快照，保证历史 run 不受后续定义修改影响（`api/models/workflow.py:870-872`）。
- `version`（运行时的版本串）+ `workflow_id` 双引用：同一应用的多个版本是不同的 workflow 行，run 必须指到具体版本行。
- `triggered_from`（debugging/app-run）区分调试与正式；`created_by_role`（account/end_user）+ `created_by` 多态创建者，读取时按 role 分派到 Account 或 EndUser（`api/models/workflow.py:893-901`）。
- `task_id` 可空：暂停重放前的历史 run 没有 Celery 任务 id；部分索引 WHERE 非空（`api/models/workflow.py:843,854-855`）。
- `total_tokens` BigInteger、`exceptions_count`：异常重试计数内联。
- 索引五条：triggered_from 三列复合、(created_at, id) 游标、六列用户近期复合（tenant_id, app_id, created_by_role, created_by, triggered_from, created_at）、task_id 部分索引。

### workflow_node_executions（`api/models/workflow.py:977-1128`）

- `index`（执行序号）+ `predecessor_node_id`：并行分支的展示顺序与执行路径。
- `inputs/process_data/outputs/execution_metadata` 四 LongText：节点级大 JSON；大值经 offload 表外移（见下），模型注释「多数查询应预加载 offload_data」。
- `node_execution_id/triggered_from_workflow_id/triggered_from_node_execution_id`：子流程嵌套归因（workflow-tool 触发的子 run 归因回父节点）；类方法 `workflow_tool_owned_by_app` 用 JSON 路径表达式从 process_data 里取 root_app_id 判归属，并对旧行回退到 join 查询（`api/models/workflow.py:1027-1044`）——判断：在 SQL 里解析 JSON 兼容历史数据，是演进期常见手段，但查询成本高，新数据应落列。
- 索引四条：workflow_run_id；五列复合（tenant_id, app_id, workflow_id, triggered_from, node_id）；五列复合（…node_execution_id）；无名索引 (tenant_id, workflow_id, node_id, created_at DESC)。

### workflow_node_execution_offload（`api/models/workflow.py:1264-1335`）

- `node_execution_id` 可空 + `unique(node_execution_id, type)`：利用 PostgreSQL「唯一约束中 NULL 互不相等」，未关联执行记录的待回收行（NULL）可以无限多条；注释讨论过 PG15 `nulls distinct` 语法，选择依赖 14 的默认行为（`api/models/workflow.py:1268-1280`）。
- `file_id` → upload_files → 对象存储：正文不在库里。
- inputs 与 outputs 拆两条记录的取舍写在注释里：save 发生在节点开始（有 inputs）与结束（有 outputs）两个时刻，合并存储要么牺牲实时可观测性、要么引入缓冲（`api/models/workflow.py:1295-1308`）。

### workflow_app_logs / workflow_archive_logs（`api/models/workflow.py:1374-1517`）

- `workflow_app_logs`：正式运行的日志面（排除 debugging，`created_from` 枚举 service-api/web-app/installed-app/openapi 四值，`api/models/workflow.py:1343-1346`），列极窄（id 五列 + created_from + created_by 两列 + 时间），索引 (tenant_id, app_id) 与 workflow_run_id。
- `workflow_archive_logs`：归档后的窄快照——字段来源注释写明：共享字段来自 WorkflowRun、log_* 来自 WorkflowAppLog（可空）、run_* 是 run 摘要字段、trigger_metadata 来自触发日志（`api/models/workflow.py:1451-1462`）。run_* 列组（run_version/run_status/run_triggered_from/run_error/run_elapsed_time/run_total_tokens/run_total_steps/run_created_at/run_finished_at/run_exceptions_count，1489-1502）正好覆盖列表页摘要所需；`workflow_run_summary` 属性直接从归档行合成摘要 dict（1509-1517）。
- 归档行主键用 uuidv7（1473）——与触发日志一致的新表惯例。

### workflow_run_archive_bundles（`api/models/workflow.py:1520-1555`）

- 对象存储 bundle 的查询索引：unique(tenant_id, year, month, shard, bundle_id) + 三条列表索引（tenant+month、month+id、month+shard+id）。
- `deletion_status` 可空：非空即「持久化的删除请求，包括可重试的失败请求」——删除意图落库，重试安全。
- 注释：行可从对象清单重建（backfill/对账命令），即本表是**可重建的派生索引**。

### 变量三表

- `workflow_conversation_variables`（`api/models/workflow.py:1558-1599`）：复合主键 (id, conversation_id)；`storage_id` 把非 UUID 的变量名 uuid5 固化，保证同变量一行（`api/models/workflow.py:1572-1586`）；data JSON 存值。
- `workflow_draft_variables`（`api/models/workflow.py:1606-1710`）：调试期变量，unique(app_id, user_id, node_id, name)——**变量按「谁在调试哪个节点」隔离**；node_id 取特殊值 'conversation'/'sys' 表会话与系统变量（`api/models/workflow.py:1680-1690`）；`value_type` 在值被卸载截断后记录截断后的类型。
- `workflow_draft_variable_files`（`api/models/workflow.py:2075-2087`）：变量大值卸载到 upload_files，upload_file_id 索引。

### 暂停两表

- `workflow_pauses`（`api/models/workflow.py:2164-2229`）：与 run 一对一（unique(workflow_run_id)）。设计注释明确：**不往 workflow_runs 加 pause_id**——给可能巨大的表加列要迁移，反向引用+唯一约束同样表达 1:1（`api/models/workflow.py:2177-2183`）。`state_object_key` 存引擎序列化状态的对象存储键；`resumed_at` 置值即恢复，行不删（注释明示）。
- `workflow_pause_reasons`（`api/models/workflow.py:2232-2262`）：HITL v1 遗留，类注释「新代码禁止写入」；`type_`（PauseReasonType 枚举）+ `form_id`（String 36，注释「当且仅当 type 为 Human Input 暂停变体时非空」）+ `message`（String 255，空即无描述）——「条件非空」语义靠注释而非 CHECK 约束。
- `workflow_draft_variable_files` 的 `value_type` 语义：值被卸载截断后，`value_type` 记录**截断后的类型**，可能与原值类型不同（`api/models/workflow.py:1703-1707`）——卸载不只移走数据，还改写了类型语义。
- `workflow_draft_variables.selector`（String 255，1701）：变量的选择器路径与 name 并存——selector 是机器寻址形态（`['node', 'var']` 之类），name 是展示形态，双列各服务一处。

### 画布评论与绑定

- `workflow_comments/replies/mentions`（`api/models/comment.py:17-130`）：画布协作评论三层；列未读。
- `workflow_agent_node_bindings`（`api/models/workflow.py:471-478` 定义于 agent.py）：节点与 roster Agent 的绑定；列未读。

## 4. 状态机与不变量

- run 状态：running/succeeded/failed/stopped/partial_succeeded/paused（`api/models/model.py:1390-1397` 的枚举引用可见六值）；paused 必须存在未恢复的 WorkflowPause 行，反之未暂停的 run 不得有活跃 pause——由类注释声明（`api/models/workflow.py:2166-2171`）。
- 版本不变量：version_number 递增不复用；草稿行 version 固定 'draft'，发布=插入新行+推进计数器（写路径未读）。
- offload 生命周期：先写 NULL 关联行（节点开始）→ 补 node_execution_id（结束）→ GC 扫 NULL 行清理对象存储与行。NULL 可多条由唯一约束语义保证。
- 归档不变量：bundle 行不可变，删除走 deletion_status 请求位；与物理删除的互斥由 Redis 月度租约锁保证（`api/services/retention/workflow_run/archive_month_lock.py:43-44`，TTL 120s、30s 续期）。

## 5. 典型查询与支撑索引

| 查询 | 索引 | 证据 |
| --- | --- | --- |
| 应用版本列表 | workflow_version_idx | `api/models/workflow.py:205` |
| 发布防重 | 部分唯一 (app_id, version_number) | `api/models/workflow.py:206-212` |
| 版本号分配 | workflow_version_counters 主键点查自增 | `api/models/workflow.py:762` |
| 运行列表（租户×应用×来源） | workflow_run_triggerd_from_idx | `api/models/workflow.py:832` |
| 运行时间游标分页 | workflow_run_created_at_id_idx | `api/models/workflow.py:833` |
| 「某人最近的运行」 | workflow_run_end_user_recent_idx 六列复合 | `api/models/workflow.py:834-842` |
| 按任务追踪（暂停重放） | workflow_run_task_id_idx 部分索引 | `api/models/workflow.py:843` |
| run 内节点时间线 | workflow_node_execution_workflow_run_id_idx | `api/models/workflow.py:1048-1051` |
| 节点维度统计/最近执行 | 五列复合 + 倒序无名索引 | `api/models/workflow.py:1052-1074` |
| offload GC 反查 | workflow_node_execution_offload_file_id_idx | `api/models/workflow.py:1267` |
| 月度归档浏览 | tenant_month / month_id / month_shard_id 三索引 | `api/models/workflow.py:1540-1542` |
| 应用日志列表 | workflow_app_log_app_idx / workflow_run_id_idx | `api/models/workflow.py:1406-1407` |
| 归档行按时间排序 | workflow_archive_log_run_created_at_idx | `api/models/workflow.py:1469` |
| 会话变量整组读取 | (id, conversation_id) 复合主键前缀 | `api/models/workflow.py:1561-1562` |
| 草稿变量按节点取 | unique(app_id, user_id, node_id, name) | `api/models/workflow.py:1628` |
| 草稿变量大值定位 | workflow_draft_variable_file_id_idx | `api/models/workflow.py:1629` |
| 暂停一对一挂载 | workflow_pauses.unique(workflow_run_id) | `api/models/workflow.py:2182` |

## 6. 取舍与坑

1. **冻结拷贝 graph/inputs/outputs** 保证复现，但让 run 行非常宽；配套的 offload + 归档是必要补偿，三者是一个整体，只抄冻结拷贝不抄卸载/归档会把库撑爆。
2. **反向 1:1（pause 表）**避免迁移大表，代价是查询必须显式 join/preload（`lazy="raise"`）；表还小的时候正向加列更简单。
3. **NULL 当 GC 队列**依赖 PG 的 NULL 唯一语义——换到不这么做的数据库（如 SQL Server）要改造；注释已点名 PG15 的显式语法，升级时可改写更清晰。
4. **版本计数器表**要多一次事务内点查；如果版本发布 QPS 极高，热行自增会成为串行点——判断：Dify 的发布频率下可忽略。
5. **JSON 路径判归属**（workflow_tool_owned_by_app）兼容了历史数据但把结构化查询变成 JSON 解析；新数据应把 root_app_id 落成列。
6. 归档链路（bundle/月锁/R2 对象）的服务层代码只读了锁类与表定义，打包与删除的实际流程未读。
7. **变量两代共存**：运行值在 `workflow_conversation_variables`（发布态），调试值在 `workflow_draft_variables`（按 user×node 隔离）——「同一变量概念两处落库」，读取方要按上下文选择表；这是调试态与生产态隔离的常规做法，但命名没有体现这层关系。
8. **uuidv7 的域内不统一**：workflows/runs/node_executions 主键仍是 uuid4，而归档行、触发日志、管道模板已是 uuidv7——渐进迁移留下的混排，做全库时间排序分析时不能只靠主键。

## 来源

- [1] [oss] langgenius/dify @ commit `c352bd2`，快照经 GitHub tarball 获取，许可证见快照 `LICENSE`（修改版 Apache 2.0）。

## 未核实

- 版本发布的写路径（计数器自增与版本行插入是否同事务）。
- offload GC 与归档打包的完整流程（`api/services/retention/` 只读了月锁类）。
- workflow_comments/mentions/replies、workflow_agent_node_bindings、workflow_plugin_triggers/schedule_plans/webhook_triggers 的列级设计（仅读类定义或 docstring）。
- run 状态机的推进代码位置。
