# Dify 子域深读：对话与消息

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/conversation-message.md](schema/conversation-message.md)。

子域范围：`conversations`、`messages`、`message_feedbacks`、`message_files`、`message_annotations`、`app_annotation_hit_histories`、`app_annotation_settings`、`message_agent_thoughts`、`message_chains`、`pinned_conversations`、`saved_messages`、`end_users` 等 14 张表。证据基于快照 commit `c352bd2` [1]，`路径:行号` 相对快照根目录；`message_agent_thoughts` 与 `app_annotation_settings` 只读了存在性，列级设计未读到。

## 1. 子域要解决的业务问题

1. 一次对话既要服务控制台账号（调试）也要服务匿名终端用户（WebApp/API），身份怎么表达；
2. 消息是产品最贵的资产（模型调用费），计费字段要跟消息走；
3. 用户反馈、管理员标注要能反哺检索（标注回复）；
4. 会话删除是高频运营动作，不能真删（要能恢复、要跑批清理）。

## 2. 实体与关系

```mermaid
erDiagram
    apps ||--o{ conversations : "会话"
    conversations ||--o{ messages : "消息"
    apps ||--o{ end_users : "终端用户"
    messages ||--o{ message_feedbacks : "反馈"
    messages ||--o{ message_files : "文件引用"
    messages ||--o| message_annotations : "标注"
    conversations ||--o{ message_annotations : "会话级标注"
    message_annotations ||--o{ app_annotation_hit_histories : "命中历史"
    messages ||--o{ message_agent_thoughts : "思考链"
    end_users ||--o{ conversations : "发起"
```

## 3. 每张表的非显然列、约束与索引

### conversations（`api/models/model.py:1126-1217`）

- 身份三件套：`from_source`（api/webapp 枚举）+ `from_end_user_id`/`from_account_id` 一对可空列，互斥表达发起方；配 (app_id, from_source, from_end_user_id) 复合索引服务终端用户会话列表（`api/models/model.py:1161-1195,1137`）。
- `override_model_configs`（LongText JSON）：会话级配置覆写；读取逻辑按应用模式分叉——advanced-chat 直接用它，简单模式则尝试重组成 AppModelConfig 形状（`api/models/model.py:1279-1311`）。`in_debug_mode` 即该列非空（`api/models/model.py:1442-1444`）。
- `agent_workspace_binding_id`：注释明确说明是**逻辑指针而非外键**——绑定台账行可能先于会话历史被清理，强 FK 会造成悬挂（`api/models/model.py:1127-1132`）。
- `inputs` JSON 存表单输入，写侧把 File 对象序列化成 mapping，读侧重建 File（`api/models/model.py:1219-1277`）。
- `summary` 为空时回退取首条消息的 query 作列表摘要（`api/models/model.py:1313-1321`）。
- `is_deleted`（server_default false）软删除；三个部分索引分别服务活跃列表（app_id + created_at/updated_at DESC WHERE 未删）与回收站（WHERE 已删）（`api/models/model.py:1135-1156`）。

### messages（`api/models/model.py:1488-1545`）

- 计费字段：`message_tokens/answer_tokens`、`message_unit_price/answer_unit_price` Numeric(10,4)、`message_price_unit/answer_price_unit` Numeric(10,7) 默认 0.001、`total_price` 可空、`currency` 默认 USD——**成交单价内联**，价格调整不追溯历史（`api/models/model.py:1507-1522`）。
- `message` JSON 存完整消息数组（多模态/多段），`query/answer` LongText 存纯文本便于列表与统计；`message_metadata` LongText 存检索命中等扩展 JSON。
- `provider_response_latency` Float 记上游延迟；`workflow_run_id`/`app_mode` 反范式冗余。
- `conversation_id` 是本子域少数**显式 FK**（`api/models/model.py:1489-1491`）。

### message_feedbacks（`api/models/model.py:1793-1800`）

- 用户与客服的赞/踩共表，`from_source` 区分；(message_id, from_source) 与 (conversation_id, from_source, rating) 两条复合索引分别服务单消息反馈与会话级赞踩统计（会话统计按 rating 聚合，`api/models/model.py:1341-1364`）。

### message_files（`api/models/model.py:1843-1869`）

- `transfer_method`（local_file/remote_url/tool_file/datasource_file）决定文件怎么取；`belongs_to` 区分问题侧/答案侧文件。
- `upload_file_id` 可空指向 upload_files；remote_url 时 url 为空则报错——读取路径对每种 transfer_method 都有防御分支（`api/models/model.py:1664-1732`）。

### message_annotations / app_annotation_hit_histories（`api/models/model.py:1872-1937`）

- 标注是独立问答对（question/content），conversation_id/message_id 都可空——标注可以先于具体消息存在；conversation_id 是显式 FK。
- `hit_count` 内联命中次数；命中历史另立 `app_annotation_hit_histories`（source/question 原文都存 LongText），四条索引（app/account/annotation/message）支撑运营分析。

### end_users（`api/models/model.py:2039-2085`）

- 终端用户按 (tenant_id, app_id) 维度建行：unique(tenant_id, app_id, type, account_id)。
- `session_id`（String 255）是匿名会话标识，(tenant_id, session_id, type) 索引服务「找回我的会话」。
- `account_id` 可空内联打通登录账号，注释要求**不得出现在公开 DTO/Passport claims 里**——内部身份关联与对外身份展示分离（`api/models/model.py:2063-2064`）。
- `is_anonymous` 默认 true，property 层做了非匿名断言。

### pinned_conversations / saved_messages（`api/models/web.py:15-61`）

- 两个「用户视图」表：置顶会话与保存消息，都按 (app_id, 对象id, created_by_role, created_by) 建复合索引——**同一会话对不同查看者的置顶/保存互不影响**，视图状态与消息主体分离。

### message_chains 与 execution_extra_contents

- `message_chains`（`api/models/model.py:2418-2430`）：`type`（MessageChainType 枚举）+ input/output 两个可空 LongText，message_id 单列索引——消息链是消息之上的轻量扩展位。
- `execution_extra_contents`（`api/models/execution_extra_content.py:17-25` 起）：执行扩展内容表（人审输入等大块内容），Message 上有 `set_extra_contents/extra_contents` 属性桥接（`api/models/model.py:1734-1740`），注释自嘲「dirty hacks」——跨表挂载走的不是 ORM 关系而是临时属性。

### message_agent_thoughts / message_chains / app_annotation_settings

- `message_agent_thoughts`：Agent 思考链分步记录（存在性与 position 排序读法见 `api/models/model.py:1652-1657`），列级设计未读到。
- `message_chains`：`type` 枚举 + input/output LongText，message_id 索引（`api/models/model.py:2418-2430`）。
- `app_annotation_settings`：未读到。

### 反馈与标注的列级补充

- `message_feedbacks`：`from_source`（user/admin）+ `rating`（like/dislike 枚举）两列组合承载全部语义，读取侧的赞踩统计就是按这两列 COUNT（`api/models/model.py:1341-1364`）；会话级聚合索引 (conversation_id, from_source, rating) 正好覆盖该聚合的过滤与分组（`api/models/model.py:1799`）。
- `message_annotations`：`question/content` 双列（问答对），`question_text` 属性在 question 为空时回退 content（`api/models/model.py:1905-1908`）；`account_id` 记录标注人，无 updated_by——标注归属创建者。
- 标注回复（annotation reply）的配置不在此表，读取时从应用配置加载再合并进模型配置 dict（`api/models/model.py:1296,1305`）。

### end_users 的匿名语义

- `is_anonymous` 列默认 true，但 ORM property 的 getter 断言非匿名、setter 覆写内部列——匿名与否在读取侧是硬约束（`api/models/model.py:2060-2074`）。
- `external_user_id`（String 255）：对接外部登录态的标识，与内部 `account_id` 双列并存——外部 ID 用于展示与回查，内部 ID 用于授权。
- 唯一约束 `end_user_app_account_key` (tenant_id, app_id, type, account_id)（`api/models/model.py:2045`）：同一账号在同一应用只生成一个终端用户行，`end_user_account_apps_idx`（account_id, type, tenant_id, app_id, id）反查「这个账号在哪些应用里有终端用户身份」（`api/models/model.py:2046`）。

### 消息正文的三个容器

- `query`（LongText）：用户提问的纯文本，列表与摘要直接用（`api/models/model.py:1492`）。
- `message`（JSON）：完整消息数组——多模态、多段、工具调用的结构化形态（`api/models/model.py:1493`）。
- `answer`（LongText）：回答纯文本；文件 URL 重签等后处理有专用属性（`api/models/model.py:1604-1606`）。
- 判断：纯文本与结构化并存是「列表要快、详情要全」的常规解；代价是两份数据要一致写入。

- 会话生命周期：normal →（软删）is_deleted=true；`status` 列另有 normal 枚举（`ConversationStatus`）。
- 消息状态：`status`（MessageStatus）normal/error 等 + `error` LongText；失败消息保留正文与计费字段——计费不因失败归零是账务一致性的一部分。
- 反馈不变量：同消息同来源的反馈是单行语义（读取用 `.scalar` 单条查询，`api/models/model.py:1608-1619`），未见唯一约束兜底，判断：并发首评可能产生重复行，靠应用层 upsert。
- 标注命中：命中即写一条历史行并累加标注 hit_count；两步不保证同事务（写路径未读，未核实）。

## 5. 典型查询与支撑索引

| 查询 | 索引 | 证据 |
| --- | --- | --- |
| 应用会话时间线 | conversation_app_created_at_idx（部分索引，DESC） | `api/models/model.py:1138-1143` |
| 回收站列表 | conversation_is_deleted_updated_at_idx（部分索引） | `api/models/model.py:1150-1155` |
| 终端用户会话列表 | conversation_app_from_user_idx | `api/models/model.py:1137` |
| 会话内消息列表 | message_conversation_id_idx | `api/models/model.py:1479` |
| 应用消息时间线/统计 | message_app_id_idx、message_created_at_id_idx（游标） | `api/models/model.py:1478,1485` |
| 运行与消息互查 | message_workflow_run_id_idx、message_app_workflow_run_idx | `api/models/model.py:1482-1483` |
| 会话赞踩统计 | message_feedback_conversation_idx | `api/models/model.py:1799` |
| 终端用户找回会话 | end_user_tenant_session_id_idx | `api/models/model.py:2044` |
| 会话消息计数 | message_conversation_id_idx + COUNT | `api/models/model.py:1332-1333` |
| 会话赞踩统计 | 按 (conversation_id, from_source, rating) 两次 COUNT | `api/models/model.py:1341-1364` |
| 会话内运行状态分布 | 先取 messages 的 workflow_run_id 再批量 IN 查 WorkflowRun | `api/models/model.py:1366-1416` |
| 首条消息回退摘要 | 按 created_at 升序取第一条 | `api/models/model.py:1418-1421` |
| 消息文件重建 File 对象 | 按 transfer_method 分支，upload_file_id/url 防御校验 | `api/models/model.py:1664-1732` |
| 会话是否已标注 | COUNT(MessageAnnotation WHERE conversation_id) > 0 | `api/models/model.py:1323-1327` |
| 消息的用户/管理员反馈单读 | (message_id, from_source) 点查 | `api/models/model.py:1608-1619` |
| 标注命中溯源 | hit_histories 按 message_id 反查 annotation_id | `api/models/model.py:1627-1635` |
| 思考链分步展示 | message_agent_thoughts 按 position 升序 | `api/models/model.py:1652-1657` |
| 会话内标注单读 | annotation_with_session 按 conversation_id limit 1 | `api/models/model.py:1329-1330` |
| 管理员反馈单读 | (message_id, from_source='admin') 点查 | `api/models/model.py:1616-1619` |
| 会话配置合成 | override_model_configs 与 app_model_config 按模式分派 | `api/models/model.py:1279-1311` |

## 6. 取舍与坑

1. **计费内联在消息行**：对账简单（一行即一笔），但改价策略、批量退款类需求会无处安放；更重的账务应把金额拆到独立流水表，消息只留 tokens。
2. **软删除三部分索引**是本子域最值得抄的手法；照搬要确认每条列表 SQL 真的带上了 `is_deleted` 条件，否则部分索引完全不命中。
3. **逻辑指针代替 FK**（agent_workspace_binding_id）：适合「被引用对象可能先被清理」的弱关系；强一致关系不要学。
4. **from_source + 双可空 ID** 表达两类发起方，查询多一个 from_source 条件；用单张 user 表抽象也可以，但会把内部账号和匿名终端用户混进一张表。
5. **用户视图表**（置顶/保存）按查看者建行、复合索引带 created_by——照搬时注意行数会随用户数放大，只放真正的视图状态。
6. 反馈行缺唯一约束、标注命中两步写入的事务性，均未在模型层兜住，属「应用层保证」——读代码时不要当成数据库保证。
7. **会话统计在读取侧做**：dialogue_count 之外的统计（消息数、赞踩、运行状态分布）都是请求时 COUNT/IN 查询而不是维护计数列（`api/models/model.py:1332-1416`）——列表页若高频展示这些数字，这会成为热点；Dify 把它们放在详情/管理路径。判断：计数列只留给真正高频的 dialogue_count，其余按需算，是「计数别滥用」的克制样本。
8. **标注问答对的 question/content 双列**：question 可为空时展示回退 content（`api/models/model.py:1905-1908`），说明标注录入形态有两种（问答回填/纯答案），一表两用。
9. **inputs JSON 的版本兼容在读取侧**：文件 mapping 可能来自 graph 重构前后两种形态，读取时按 `dify_model_identity` 标识分派重建（`api/models/model.py:1236-1277`）——JSON 灵活列的代价是把 schema 演进逻辑搬进了读取代码，注释明言「不要假设 tenant_id 会一直序列化在 mapping 里」。
10. **命中历史把 question 原文再存一份**（`app_annotation_hit_histories.source/question` LongText，`api/models/model.py:1932-1933`）：命中即快照，标注后来被改也不影响历史分析——审计友好但存储翻倍。

## 来源

- [1] [oss] langgenius/dify @ commit `c352bd2`，快照经 GitHub tarball 获取，许可证见快照 `LICENSE`（修改版 Apache 2.0）。

## 未核实

- `message_agent_thoughts`、`app_annotation_settings` 的列级设计（未读）。
- 消息写入是否与 run/节点执行同事务（`api/core/app/` 与 services 层未读）。
- 软删除会话的物理清理任务（是否存在定时清理代码未读到）。
- `ConversationStatus`、`MessageStatus` 枚举的完整取值（枚举类定义未展开）。
