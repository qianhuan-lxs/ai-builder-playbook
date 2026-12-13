# 表设计检查清单

建表或改表前，逐项过这张清单。每项先讲「为什么」，再用 `ddcat-ai/open-ai-canvas`（commit `037b5833`）的真实实体作示例，示例均出自该项目同一 commit 的实现 [2]；第 1 节与第 11 节贯穿使用一个虚构教学产品「AI 写作工作台」（Go + Gin + GORM + PostgreSQL，可切 SQLite，按团队多租户）——第 1 节从需求推出表清单，第 11 节给出核心表改前、改后的 DDL，行业证据引用仓库的数据建模卡片（`skills/playbook-data-modeling/references/cards/` 下文件名）。多租户隔离级别的选型见 `skills/playbook-classic-solutions/references/scenarios/multi-tenant.md`，账本与计费的完整方案见 `skills/playbook-classic-solutions/references/scenarios/billing-ledger.md`。

| # | 检查项 | 一句话判断标准 |
| --- | --- | --- |
| 1 | 主键 | 跨库复制/前端直用选字符串 UUID；要可读可排序再上序列 ID |
| 2 | 索引 | 查询条件、唯一约束都要落到索引；「同一时刻至多一个活跃 X」用部分唯一索引 |
| 3 | 软删除 | 有历史/审计诉求才软删；软删后唯一约束要配 `where deleted_at IS NULL` |
| 4 | 审计列 | 谁改的、什么时候改的要有；审计日志存快照，不随主数据改写 |
| 5 | 租户/归属列 | 每行都能回答「这是谁的」；归属条件下沉进查询 SQL |
| 6 | 幂等键 | 任何可重试的写入都要有业务唯一键挡重放 |
| 7 | 状态机 | 状态迁移用条件更新（`WHERE status = ?`）而不是先读后写 |
| 8 | 引用保护 | 有业务引用的数据不许物理删除；删除走异步任务 + RESTRICT 外键 |

## 1. 从需求推出表清单

输入（产品需求三句话）：团队协作写小说；每篇稿子有多版本；发起 AI 生成任务消耗按团队计的额度（先冻结后结算）。产出：表清单 + 每张表一句话职责与关键约束。这一步的产出是后面所有清单项的载体——逐表过清单，而不是对整库抽象地过。

| 表 | 一句话职责 | 关键约束 |
| --- | --- | --- |
| users | 人（跨团队），email 唯一 | — |
| teams / team_members | 团队 = 租户；成员关系行内联 role | `(team_id, user_id)` 唯一 |
| projects | 项目，归属团队 | `team_id` 归属列 |
| drafts | 草稿（当前指针） | 指向当前版本 |
| draft_versions | 版本，append-only | `(draft_id, seq)` 唯一 |
| generation_tasks | AI 生成任务：状态机 + 租约 | 幂等键、「每草稿至多一个进行中」部分唯一 |
| quota_accounts | 团队配额账户（冻结/已用/上限） | `team_id` 唯一 |
| quota_ledger | 配额流水，append-only | `reference_key` 唯一 |

## 2. 主键

**为什么**：主键决定复制、分片和前端使用的成本。自增整数泄露业务量且跨库合并困难；UUID 字符串可以由任何节点生成、可以直接暴露给前端。

**示例**：`users.ID` 用 `size:36` 的 UUID 字符串（`backend/internal/model/models_identity.go:5-25`）[1]。需要人类可读 ID 时，参照项目用独立的 `id_sequences` 表在事务内递增，业务表回读校准，并且软删除的行继续保留其 ID 不被复用（`backend/internal/database/prefixed_ids.go:35-45`、`backend/internal/repository/repository.go:92-96`）[1]。

**决策表：主键选型**

| 条件 | 选什么 | 选错的后果 |
| --- | --- | --- |
| 前端直接持有 ID、多环境合并数据 | UUID 字符串 | 自增 ID 泄露业务量，合并时主键冲突 |
| 在 UUID 基础上还要好写好排 | UUIDv7（RFC 9562：48 位毫秒时间戳前缀，时间有序、可按原始字节排序）[8] | UUIDv4 全随机，B 树插入位置随机、页分裂多 |
| 对外要 UUID、对内要可读单号 | 双轨：UUID 主键 + 独立序列业务单号 | 只用自增则暴露量、跨库冲突；只用 UUID 则人工沟通没有可引用单号 |

双轨的行业证据：Saleor 订单同时有 `id UUIDField primary_key`（对外 GraphQL ID）与 `number`（PG 序列取号的整数单号，对内对客展示）（`skills/playbook-data-modeling/references/cards/ecommerce-saleor.md`）；Immich 的表主键用自实现的 UUIDv7 默认值，注释明确引用 RFC 9562 的时间有序收益（`skills/playbook-data-modeling/references/cards/photos-immich.md`）。反例：Chatwoot 老核心表 `serial`（32 位自增）、新表 bigint 自增并存，关联列 integer/bigint 混用——多年演进的化石层，新表不应再模仿（`skills/playbook-data-modeling/references/cards/support-chatwoot.md`）。

**何时不该这么做：** 判断：超大写入量表（日志、事件流）用 UUID 会让聚簇索引（InnoDB）频繁页分裂，此时自增/有序 ID 更合适；前端不需要拿到主键时也不必 UUID，别为了「时髦」牺牲存储与索引局部性。

## 3. 索引

**为什么**：索引是查询合同的一部分——归属过滤、唯一约束、排序分页都要落到索引，否则上线即全表扫描。

**示例**（GORM tag 写法，声明即文档）[1]：

- 复合索引带列序：任务表按 `UserID/ProjectID/Status` 复合索引（`backend/internal/model/models_task.go:9-71`）。
- 部分唯一索引表达「同一时刻至多一个活跃 X」：
  - 渠道模型 `(ChannelID, ModelKey)` 唯一，仅对未删除行生效：`uniqueIndex:...,where:deleted_at IS NULL`（`backend/internal/model/models_channel.go:45-46`）；
  - 团队成员 `(TeamID, UserID)` 唯一，仅对 `status='active'` 行生效——历史成员行保留（有 `EndedAt`），但同一人同一团队只允许一条 active（`backend/internal/model/models_team.go:34-42`）；
  - 邀请 `(TeamID, InviteeUserID)` 唯一，仅对 `status='pending'` 生效，防重复邀请（`backend/internal/model/models_team.go:44-53`）。
- 上传幂等：`(UserID, UploadKey)` 部分唯一，`UploadKey` 为 NULL 的行不参与约束（`backend/internal/model/models_project.go:33,61`）[1]。

PostgreSQL 官方对部分索引的定义与收益：「built over a subset of a table」——索引更小、命中查询更快、多数更新不再触碰它；唯一谓词的典型用法正是「约束只对子集生效」（如只对 `success` 行唯一）[3]。

**行业证据**：Dify 的会话表把活跃列表与回收站做成两组带 `WHERE is_deleted IS false/true` 的部分索引、各自按时间倒排——软删除的查询合同在索引层就分家（`skills/playbook-data-modeling/references/cards/ai-platform-dify.md`）；Immich 用「owner + 校验和」的部分唯一索引圈定上传去重范围，而不是全局唯一（`skills/playbook-data-modeling/references/cards/photos-immich.md`）；Matomo 的电商转化用「唯一键 + INSERT IGNORE」把幂等交给数据库（`skills/playbook-data-modeling/references/cards/analytics-matomo.md`）。

**正反例**：错误：`CREATE INDEX idx_status ON tasks (status)`——状态列基数低且 99% 行是同一状态，优化器基本不用。正确：把「低基数状态 + 排序列」合成 `(status, created_at DESC)`，或干脆只对活跃状态建部分索引。

**Java 对照**：PG 原生支持部分唯一索引；JPA/MySQL 无原生语法，通常靠函数索引或应用层检查——应用层检查在并发下不可靠，能用数据库约束就不要用代码判重。

**何时不该这么做：** 判断：索引不是越多越好，每个索引都在拖慢写入；为「可能用到的查询」预先建索引是浪费，等为真实慢查询建。

## 4. 软删除

**为什么**：删除是否要留痕，取决于数据是否被别的业务引用（快照、审计、法律留存）。参照项目的渠道模型用 `gorm.DeletedAt` 软删，同 key 删除后允许重建（部分唯一索引只约束未删行，`backend/internal/model/models_channel.go:35,45-46`）[1]。

**决策表：删除策略**

| 条件 | 选什么 | 为什么不选另外的 |
| --- | --- | --- |
| 数据被其他业务引用、或受审计/合规约束 | 软删除四件套：标记 + 操作人 + 时间 + 原因 | 只加一个布尔列，出事时回答不了「谁删的、为什么删」 |
| 删除本质是业务状态（归档、停用、注销） | 状态列归档，不设 deleted_at | 状态语义比通用删除列更准确，还能参与唯一索引谓词 |

四件套的行业证据：OpenMRS 全库统一 `voided`（业务数据）/ `retired`（字典数据）四件套，且「void 是带传播语义的业务操作——void 一个病人则其所有观测都要 void」，不只是标记位（`skills/playbook-data-modeling/references/cards/health-openmrs.md`）。状态归档的弱化版：Redmine 不设统一 deleted_at，项目用 status 归档、用户用 status 停用（`skills/playbook-data-modeling/references/cards/pm-redmine.md`）。

**配套**：软删必须和唯一约束联动（见第 3 节），否则「删了重建」会被唯一索引挡住——这是软删最常翻车的点。

**何时不该这么做：** 判断：纯日志、临时缓存类数据直接物理删；「删除后必须立即释放的资源」（如登录会话）也不适合软删——会话过期时参照项目是顺手物理删行（`backend/internal/auth/auth.go:504-508`）[1]。

## 5. 审计列与审计表

**为什么**：出事时要能回答「谁在什么时候改了什么」。审计日志一旦写入就不该再变，所以存「当时」的快照。

**示例**：

- 登录日志存事件发生时的用户快照，「不随账号改名或会话清理改写历史」（`backend/internal/model/models_login_log.go:5-6`）[1]；账号打码（邮箱保留首字符+域名、手机 3+****+4）在写入前完成（`backend/internal/auth/login_logs.go:31-47`）[1]。
- 「当前表 + 修订/快照表」成对出现：CanvasProject/CanvasSnapshot、AgentMemoryDocument/Revision、Shot/ShotRevision（`backend/internal/model/models_canvas_history.go:5-19`、`backend/internal/model/models_project.go:283-302`）[1]。快照只存文档结构，媒体留在资源存储（`models_canvas_history.go:5-19` 注释）[1]。
- 修订表带幂等键：用户记忆文档的修订表存前后快照，并记录 Agent 工具调用 ID `CallID` 建索引，同一调用重放返回已有结果不重复写入（AgentMemoryDocumentRevision 模型 62-63 行）[1]。

**行业证据**：Immich 把「删除」也做成流水——16 张 `*-audit` 窄表只存「谁被删了、什么时候删的」（如 `asset_audit` 仅 id/assetId/ownerId/deletedAt 四列），由 AFTER DELETE 触发器写入、语句级去重（`skills/playbook-data-modeling/references/cards/photos-immich.md`）；Ghost 的 post 修订表存「当时的标题、状态、摘要 + 为什么存这个版本」，让 UI 能展示版本间语义差异（`skills/playbook-data-modeling/references/cards/cms-ghost.md`）。

**何时不该这么做：** 判断：审计表不要外键关联主数据——主数据改名/删除不应影响历史；也不需要「最新一条」之外的更新能力，append-only 即可。

## 6. 租户/归属列

**为什么**：SaaS 与多用户系统的第一安全边界是数据归属。归属列不只是「有个 user_id 字段」，而是每个查询都必须带上它。

**示例**：任务查询 SQL 直接带 `user_id = ?` 条件（`backend/internal/repository/repository_tasks.go:34-40`）[1]；团队场景把整个团队当虚拟属主，`TeamContentKey("t:"+teamID)` 复用个人内容的全部链路，团队 ID 就是归属键（`backend/internal/model/models_team.go:8-10`）[1]。

**行业证据**：Dify 的所有业务行直接带 `tenant_id`，资源表归属根就是 `tenants` 表（`skills/playbook-data-modeling/references/cards/ai-platform-dify.md`）；Chatwoot 会话表同时有租户列 `account_id`、租户内递增的 `display_id`（对客的 `#编号`）与全局 `uuid`（API 标识）三轨标识（`skills/playbook-data-modeling/references/cards/support-chatwoot.md`）。

**正反例**：错误：只在 handler 里 `if task.TeamID != teamID` 判断归属——新查询总会漏判。正确：`WHERE team_id = ?` 写进 SQL，归属过滤成为查询合同（第 2 节索引随之落地）。

**何时不该这么做：** 判断：如果归属维度会叠加（组织 → 团队 → 个人），不要给每张表加全部层级的外键列，参考项目用「内容属主键」字符串统一抽象；但代价是失去数据库级外键约束，要靠写入路径的测试补——权衡时想清楚你更需要约束还是灵活。

## 7. 幂等键

**为什么**：网络重试、消息重放、用户双击都会造成重复写入。幂等键必须是数据库唯一约束，应用层判重在并发下必然漏。

**示例**（全部是唯一索引）[1]：

- 计费订单 `(UserID, IdempotencyKey)` 唯一（`backend/internal/model/models_finance.go:54-61`）；
- 账本流水 `ReferenceKey` 唯一（如 `"team-transfer:<ID>:<side>"`），是重放入账的最后一道防线（`backend/internal/model/models_finance.go:43`、`backend/internal/repository/team_wallet.go:224-237`）；
- 支付回调通知 `(provider_id, provider_event_id)` 唯一，第三方重复投递只入账一次（`backend/internal/model/models_payment.go:144-161`）[1]；
- OAuth state 存 SHA-256 哈希并建唯一索引，10 分钟过期（`backend/internal/model/models_identity.go:48-63`）；
- 分享令牌 `TokenHash` 唯一（`backend/internal/model/models_project.go:400-410`，`TokenHash` 在 `:404`）。

**行业证据**：Zulip 的消息扇出表批量插入全部带 `ON CONFLICT DO NOTHING` 配 `(user, message)` 唯一键，重放与并发安全（`skills/playbook-data-modeling/references/cards/im-zulip.md`）；Matomo 订单幂等靠「站点内唯一订单号 + INSERT IGNORE」（`skills/playbook-data-modeling/references/cards/analytics-matomo.md`）；Redmine 用一组唯一复合索引兜住 hook 重复投递、重复关注、重复成员（`skills/playbook-data-modeling/references/cards/pm-redmine.md`）。

**正反例**：错误：service 里 `existing := findOne(key); if existing == nil { insert() }`——两个并发请求同时 miss、同时 insert，判重失效。正确：唯一索引 + 捕获冲突（或 `ON CONFLICT DO NOTHING`），把「已存在」翻译成幂等成功。

**何时不该这么做：** 判断：天然最多一条的写入（如「每用户一行」的记忆文档，UserID 即主键）不需要额外幂等键，主键冲突本身就是幂等屏障（AgentMemoryDocument，UserID 即主键）[1]。

## 8. 状态机

**为什么**：有生命周期的实体（订单、任务、邀请）如果不约束迁移路径，并发下会出现「已退款又结算」「已取消又完成」这类资金级事故。状态迁移必须用条件更新表达。

**示例**：

- 计费订单状态机：报价快照 → 冻结（reserve）→ 结算（settle）→ 退款（refund）；结算在事务内 `FOR UPDATE` 锁单，已 settled 幂等返回、已 refunded 直接报错（`backend/internal/model/models_finance.go:47-127`、`backend/internal/repository/finance_billing.go:370-481`）[1]。
- 邀请/成员的状态列就是部分唯一索引的 `where` 条件（见第 3 节），「一个 pending 邀请」由索引保证而不是代码。
- 任务表状态 + 租约列（`LeaseOwner/LeaseExpiresAt`）配合，状态迁移与租约写入同事务（`backend/internal/model/models_task.go:9-71,55-56`）[1]。

**行业证据**：Ghost 的 posts 用五态枚举列、jobs 用四态加队列序号，合法迁移由应用层守护（`skills/playbook-data-modeling/references/cards/cms-ghost.md`）；Dify 的文档处理流水线「一个总状态列 + 每阶段一个完成时间戳」，阶段时间戳既是进度也是耗时观测（`skills/playbook-data-modeling/references/cards/ai-platform-dify.md`）。

**正反例**：错误：`task := findOne(id); if task.Status == "queued" { update(id, "running") }`——读写之间另一个 worker 已把它领走。正确：`UPDATE ... SET status='running', lease_owner=? WHERE id=? AND status='queued'`，`RowsAffected != 1` 即已被抢走（事务与锁文件第 7 节）。

**何时不该这么做：** 判断：状态少于三个且无并发写（如开/关配置项）不需要显式状态机；但只要涉及钱或「同一实体可能被两个执行者同时推进」，条件更新 + 状态机就是底线。

## 9. 引用保护

**为什么**：被业务引用的数据物理删掉，引用方就是悬空指针。删除要分两步：先确认无引用，再把「业务删除」与「物理清理」解耦。

**示例**：

- 快照与资源的关联表用复合主键 + `OnDelete:RESTRICT`（`backend/internal/model/models_canvas_history.go:21-25`）[1]——数据库层直接拒绝删掉被快照引用的资源。
- 资源删除走 outbox：`ResourceDeletionJob` 与资源行同事务创建，注释写明它是「数据库删除与物理对象清理之间的可靠交接」，由 `FOR UPDATE SKIP LOCKED` 的 worker 异步消费（`backend/internal/model/models_project.go:67-87`、`backend/internal/repository/resource_offload.go:33`）[1]。

PostgreSQL 的外键动作语义：`RESTRICT` 阻止删除被引用行且不允许推迟检查；`CASCADE` 让引用行随被引用行一起删除；官方给的取舍原则——「组成部分」用 CASCADE（订单行属于订单），「相互独立的对象」用 RESTRICT/NO ACTION（产品与订单）[4]。

**Java 对照**：Transactional Outbox 模式（Debezium 一类消费者同款思想）。判断：凡是「删记录 + 删外部对象（文件、对象存储、下游数据）」的删除都必须这么拆，事务回滚不能撤销已删的物理对象。

## 10. 金额、时间与枚举、JSON 的精度选择

**金额**：PostgreSQL 的 `numeric` 精确存储、加减乘精确，官方明确「especially recommended for storing monetary amounts」；`real/double precision` 是不精确的近似存储——「If you require exact storage and calculations (such as for monetary amounts), use the numeric type instead」[5]。分支：有小数计价（单价、费率）→ `NUMERIC(p,s)` 显式精度（官方提醒不显式指定可移植性差）；只加减、要跨库 → 整数最小单位（分、微积分），展示层负责换算。反例（`skills/playbook-data-modeling/references/cards/ecommerce-mall.md`）：全库金额一律 `decimal(10,2)`，上限约 4300 万、没有「分」级整数列与币种列——教学项目可接受，对账系统要统一精度并加币种列。快照证据：Dify 消息计费保留成交时单价 `Numeric(10,4)`，价格变化不追溯（`skills/playbook-data-modeling/references/cards/ai-platform-dify.md`）；Saleor 订单行按 net/gross 一对 DECIMAL 加税率落盘（`skills/playbook-data-modeling/references/cards/ecommerce-saleor.md`）。判断：凡可能对账的金额，写入时就落成交快照，别事后按当前价回算。

**时间**：`timestamptz` 内部一律按 UTC 存储，「原本声明的时区不会被保留」，展示时按会话时区转换 [7]。分支：一般业务时间 → `TIMESTAMPTZ NOT NULL DEFAULT now()`；要记「用户输入的墙上时间」（生日、开业时间）→ `date`/`timestamp` 加独立的时区/标记列（timestamptz 不保留原时区 [7]）；JSON 里的时间 → 统一 UTC epoch 秒/ISO 字符串（Dify 的 doc_metadata 约定 UTC epoch 秒以获得数值比较语义，`skills/playbook-data-modeling/references/cards/ai-platform-dify.md`）。反例（`skills/playbook-data-modeling/references/cards/cms-ghost.md`）：版本表用毫秒 bigInteger 做排序键，同一秒多次保存依赖毫秒有序——判断：这是弱保证，依赖应用层不并发写同一文档；数据库内用 `timestamptz` + 自增序列才是强排序。

**枚举**：分支：PostgreSQL 单库 → varchar + `CHECK (status IN (...))`，改值集就是改约束、值可读 [4]；多方言（PG/MySQL/SQLite）→ 定长 varchar + 应用层常量（Dify 的 EnumText 把枚举映射成定长 VARCHAR，三方言共用同一套 DDL 语义，`skills/playbook-data-modeling/references/cards/ai-platform-dify.md`）；值集稳定、纯展示 → PG 原生 enum（紧凑，但加值要 ALTER TYPE、跨库无对应物）。反例（`skills/playbook-data-modeling/references/cards/ecommerce-mall.md`）：状态一律 int 加注释「0->待付款；1->待发货」——注释与数据分离，注释错了没人发现，查询里全是魔法数字。判断：状态值会被 API 直接消费时用字符串枚举，省掉一层映射与注释漂移。

**JSON 列**：PG 文档建议「most applications should prefer to store JSON data as jsonb」——二进制存储、处理更快且支持索引；`json` 类型保留原文（键序、重复键、空白），只在要回放原始输入时用 [6]。分支：真正的「自由字段」（用户配置、模型参数）→ jsonb（结构演进免迁移，可 GIN 索引）；会参与过滤/排序/关联的字段 → 升级成真列（jsonb 值没有外键、NOT NULL、统计信息弱）；需要按内容过滤的 jsonb → 配 GIN 且只建在真正要过滤的列上（Dify 只给检索参数、文档元数据建，`skills/playbook-data-modeling/references/cards/ai-platform-dify.md`）。判断：JSON 列的两个硬边界——不做外键目标、不做钱/归属/状态这类强约束的载体；旧数据兼容靠读侧补默认值而非全量回写（Dify 读适配同款，`skills/playbook-data-modeling/references/cards/ai-platform-dify.md`）。

## 11. 贯穿示例：generation_tasks 改前、改后

**改前**（直接翻译需求得到的表）：

```sql
CREATE TABLE generation_tasks (
  id         BIGSERIAL PRIMARY KEY,
  project_id BIGINT NOT NULL,
  prompt     TEXT,
  status     VARCHAR(20),
  error      TEXT,
  created_at TIMESTAMP
);
```

逐条对照清单的问题：无租户列（清单 5，任何人可查任何任务）；status 无默认值无约束（清单 7，任意字符串可写入）；无幂等键（清单 6，客户端重试会重复扣费）；无租约列（任务被多 worker 重复执行）；无 `(team_id, status, created_at)` 索引（清单 2，列表全表扫）；无 `updated_by/updated_at`（清单 4）；`TIMESTAMP` 不带时区（第 10 节）；自增 ID 直接暴露给前端（第 2 节）。

**改后**（清单走完的表）：

```sql
CREATE TABLE generation_tasks (
  id          TEXT PRIMARY KEY,                    -- 应用生成的 UUIDv7（RFC 9562）[8]
  team_id     TEXT NOT NULL REFERENCES teams(id),  -- 清单 5：归属列
  project_id  TEXT NOT NULL REFERENCES projects(id),
  draft_id    TEXT REFERENCES draft_versions(id),  -- 可空：不针对草稿的生成
  idempotency_key TEXT NOT NULL,                   -- 清单 6：客户端提供的请求幂等键
  status      TEXT NOT NULL DEFAULT 'queued'
              CHECK (status IN ('queued','running','succeeded','failed','cancelled')),
  prompt      TEXT NOT NULL,
  cost_microcredits BIGINT NOT NULL DEFAULT 0,     -- 冻结时的报价快照（整数最小单位）
  error       TEXT,
  lease_owner TEXT,                                -- 清单 7 配套：租约
  lease_expires_at TIMESTAMPTZ,
  created_by  TEXT NOT NULL,                       -- 清单 4：审计
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_tasks_idem ON generation_tasks (team_id, idempotency_key); -- 清单 6
CREATE UNIQUE INDEX uq_tasks_one_active_per_draft   -- 清单 2：「同一草稿至多一个进行中」
  ON generation_tasks (draft_id) WHERE status IN ('queued','running');
CREATE INDEX idx_tasks_team_status_time ON generation_tasks (team_id, status, created_at DESC);
-- 清单 7 的迁移写法（领任务）：UPDATE generation_tasks SET status='running',
--   lease_owner=$worker, lease_expires_at=now()+interval '5 minutes' WHERE id=$id AND status='queued';
```

```sql
-- 配套的账本表（清单 6 的 reference_key 落地）
CREATE TABLE quota_ledger (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, -- 纯内部流水，无需 UUID
  team_id       TEXT NOT NULL REFERENCES teams(id),
  reference_key TEXT NOT NULL,        -- 'freeze:<task_id>' / 'settle:<task_id>' / 'unfreeze:<task_id>'
  kind          TEXT NOT NULL CHECK (kind IN ('freeze','settle','unfreeze')),
  amount_microcredits BIGINT NOT NULL,
  task_id       TEXT NOT NULL REFERENCES generation_tasks(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (reference_key)              -- 清单 6：重放入账的最后一道防线
);
CREATE INDEX idx_ledger_team_time ON quota_ledger (team_id, created_at DESC, id DESC); -- keyset 分页
```

逐表过清单的结论汇总：

| 清单项 | generation_tasks 的决定 | quota_ledger 的决定 |
| --- | --- | --- |
| 主键 | UUIDv7 字符串（前端直用） | 自增 bigint（纯内部） |
| 索引 | 幂等唯一 + 部分唯一「至多一个活跃」+ 列表复合索引 | `reference_key` 唯一 + keyset 分页索引 |
| 软删除 | 不软删：任务取消走 cancelled 状态 | 不软删：append-only |
| 审计 | created_by/created_at/updated_at | created_at；操作主体在 task 上 |
| 租户列 | team_id，进所有查询与索引 | team_id |
| 幂等键 | (team_id, idempotency_key) | reference_key |
| 状态机 | 五态 + CHECK + 条件更新 + 租约 | 无状态，行即事实 |
| 引用保护 | 被账本引用，不物理删 | 被任务引用，永不删 |

## 12. 附：建模共性（面试可讲）

参照项目的四条共性意图 [1]：

1. 字符串 UUID 主键：跨库复制友好、前端可直接使用。
2. 审计/账本类表全部 append-only + 幂等唯一键。
3. 「当前状态表 + 修订/快照表」成对出现，快照只存必要结构。
4. 部分唯一索引表达「同一时刻至多一个活跃 X」，历史行保留。

另外两点值得注意 [1]：所有持久化表在 `database.Models()` 有一份唯一清单，迁移与跨库工具共用它（`backend/internal/database/schema.go:12-13`）；大 JSON 列显式声明 `type:text` 并配 Revision 乐观锁（CanvasProject 的 `PayloadJSON`，`backend/internal/model/models_project.go:389-398`）。文中表名按 GORM 默认规则（snake_case 复数）推导或取自 SQL 证据。

## 来源

- [1] [oss] ddcat-ai/open-ai-canvas（MIT），commit `037b5833`：文中 `backend/**` 路径:行号均基于该 commit 的代码阅读；表名标注「默认推导」者为 GORM 默认命名规则推得。
- [2] [case] `ddcat-ai/open-ai-canvas`（MIT）的 Go 后端实现，commit `037b58332f972d37f3d37f5ac29c629d664079d4`：https://github.com/ddcat-ai/open-ai-canvas/tree/037b58332f972d37f3d37f5ac29c629d664079d4。
- [3] [doc] PostgreSQL 官方文档，Partial Indexes：https://www.postgresql.org/docs/current/indexes-partial.html —— 支撑部分索引定义、更小更快更低写开销、唯一谓词约束子集的用法。
- [4] [doc] PostgreSQL 官方文档，Constraints：https://www.postgresql.org/docs/current/ddl-constraints.html —— 支撑唯一约束自动建 B 树索引、CHECK 约束语义、RESTRICT 与 CASCADE 的外键动作取舍。
- [5] [doc] PostgreSQL 官方文档，Numeric Types：https://www.postgresql.org/docs/current/datatype-numeric.html —— 支撑 numeric 精确算术且推荐用于金额、float/double 近似存储不可用于对账。
- [6] [doc] PostgreSQL 官方文档，JSON Types：https://www.postgresql.org/docs/current/datatype-json.html —— 支撑「多数应用应优先 jsonb」、jsonb 支持索引、json 保留原文的差异。
- [7] [doc] PostgreSQL 官方文档，Date/Time Types：https://www.postgresql.org/docs/current/datatype-datetime.html —— 支撑 timestamptz 内部 UTC 存储、原时区不保留、推荐含时区类型。
- [8] [doc] RFC 9562，Universally Unique IDentifiers：https://www.rfc-editor.org/rfc/rfc9562.html —— 支撑 UUIDv7 的时间戳前缀、时间有序与按原始字节排序、UUIDv4 随机。
