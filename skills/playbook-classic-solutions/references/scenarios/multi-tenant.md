# 多租户 SaaS：隔离级别是成本与风险连线上的选择

> 解决什么问题：一套部署服务多个客户（tenant），要求查询默认只见本租户数据、noisy neighbor 可控、schema 升级可运维，且成本随隔离度上升要心里有数。
> 何时读：新 SaaS 的存储选型、把单体改多租户、评审「要不要上 RLS/分库」；或回答「三种隔离模型怎么选」。
> 状态：草稿（内容自后端工程技能迁入，待按方案库模板补全）

## 先判断规模与威胁模型

- **租户数与单体量**：B2C 海量小租户天然适合共享表（成本最低、密度最高）；B2B 少量大客户才值得考虑独立库。租户数量级决定方案，别反过来（判断）[1]。
- **防谁**：最大威胁是「隔壁租户读到我的数据」——通常不是黑客攻破，而是某条查询漏写 `tenant_id` 或旁路系统（缓存/搜索/MQ）没带租户维度。隔离方案的第一目标是让漏配在物理上不可能，而不是靠自觉（判断）。
- **合规约束**：客户要求自带密钥、独立备份、指定地域时，共享表再便宜也没得选，直接进入独立库档位 [1]。
- **升级运维**：独立库意味着 schema 变更要跑 N 个库，没有自动化流水线就不该选它 [1]。
- **小规模别过度设计**：几十个租户、数据量可控时，共享表 + 应用层过滤 + 索引带租户就够；RLS 和分片是有漏数据风险或容量压力后才加的加固（判断）。
- **性能隔离的口径**：共享表的 noisy neighbor 表现为慢查询抢占连接与缓存；配套手段是连接池按租户限额与大查询超时，独立库则天然隔离 [1]。
- **迁移预案先行**：一旦选定共享表，`tenant_id` 就是将来拆分、清退、独立库迁移的唯一锚点，字段与索引规范第一天就要立好（判断）。

## 方案对比

| 方案 | 一致性/隔离 | 性能 | 复杂度 | 适用场景 |
| --- | --- | --- | --- | --- |
| 共享库共享表 + `tenant_id` 列 | 隔离最弱，靠应用层过滤或 RLS 兜底 | 成本最低、密度最高，单库容量是硬上限 | 低，但每个查询都要带租户条件 | B2C、海量小租户 |
| 共享表 + PostgreSQL RLS | 行级强制隔离；owner 需 FORCE 才受限 | 每行多一次策略谓词；连接池需 `SET LOCAL` | 中（策略 + 会话变量注入） | 对漏数据敏感、仍要低成本的 SaaS |
| 分片共享库（每 shard 多租户） | 中，爆炸半径限于 shard | 可突破单库上限，路由复杂 | 高（shard map、跨片查询难） | 租户数万级、需要横向扩展 [1] |
| 每租户独立库 | 最强，独立备份/加密/地域 | 无 noisy neighbor；资源利用率低 | 高（schema 升级跑 N 个库） | B2B 大客户、合规要求 [1] |
| 每租户一张表 | 中 | 差：元数据膨胀、跨租户查询几乎不可能 | 看似简单实则失控 | 无——Azure 官方明确列为反模式 [1] |

Azure Architecture Center 把「按租户加列做定制」「手工改 schema 无版本记录」也列为反模式；建议把定制数据放单独表或 JSON 列 [1]。「手工改 schema」在独立库档位最致命：版本漂移会让灰度发布无法进行 [1]。

判断：三档不是「越贵越好」，切换信号是合规与容量而非技术时髦；多数 SaaS 的终态是「共享表为主体 + 少数大客户独立库」的混合形态，两套路径都要有租户锚点字段支撑迁移。

## 推荐方案与数据模型

### 默认起点：共享表 + `tenant_id`，RLS 做兜底

通用示例（自拟，租户过滤思想参照 Keycloak 的 realm 列与 Hydra 的 `nid` 列）[4][5]：

```sql
CREATE TABLE project (
  id          BIGINT       PRIMARY KEY,
  tenant_id   UUID         NOT NULL,        -- 所有业务表必有，NOT NULL 不允许空
  name        VARCHAR(128) NOT NULL,
  owner_id    BIGINT       NOT NULL,
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_tenant_name (tenant_id, name)      -- 唯一性限定在租户内
);
CREATE INDEX idx_project_tenant_owner ON project (tenant_id, owner_id);  -- 二级索引以 tenant_id 打头

-- PostgreSQL 行级安全（自拟策略，语法依据 PG 官方文档）[2]
ALTER TABLE project ENABLE ROW LEVEL SECURITY;
ALTER TABLE project FORCE ROW LEVEL SECURITY;   -- owner 也受策略约束 [2]
CREATE POLICY tenant_isolation ON project
  USING (tenant_id = current_setting('app.tenant_id')::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id')::uuid);
```

逐项设计意图与出处：

- **`tenant_id` NOT NULL 且进唯一约束**：用户名/资源名的唯一性要限定在租户内，范式是 Keycloak `USER_ENTITY` 的 `(REALM_ID, USERNAME)` 复合唯一——realm 即租户，所有用户级唯一性都带 `REALM_ID` [4]。
- **二级索引以 `tenant_id` 打头**：查询先按租户收敛再走其他条件；不带租户前缀的索引既慢又可能跨租户命中（判断：索引设计通则）。
- **RLS 是兜底不是替代**：应用层过滤仍是主防线。PostgreSQL 文档明确：superuser 和 `BYPASSRLS` 角色恒绕过策略，表 owner 默认绕过（`FORCE` 后才受限）；启用 RLS 但没有策略 = 全拒绝；唯一/PK/FK 检查不走策略（文档称之为 covert channel）[2]。
- 策略组合语义：permissive 策略之间 OR、restrictive 策略之间 AND——多策略叠加时要算清组合结果，避免「以为收紧了实际放宽了」[2]。
- **`nid` 列的写死流派**：Ory Hydra 的 token 表全部带 `nid`（network id）列，SQL 里显式 `WHERE ... AND nid = ?`——租户过滤写死在查询里，而非依赖策略，是「不信任调用方记得带条件」的做法 [5]。
- **主键里带租户的流派**：Casdoor 的 `User` 复合主键 `(Owner, Name)`，租户隔离由主键设计强制 [6]。

### 组织建模：租户归属走中间表，不直接挂用户

Cal.com 的建模值得对照（`packages/prisma/schema.prisma`，MIT）[3]：没有独立 Organization 表，`Team` 模型加 `isOrganization` 标志 + `parentId` 自关联（空为组织、非空为团队）；`Profile.organizationId` 把用户挂到组织（一人可有多组织身份）；而 `User.organizationId` 直接外键已被标 deprecated——说明租户归属宜走中间表，避免用户行被组织维度绑死 [3]。

### 租户与归属关系的通用示例

自拟的租户表与用户-租户归属表（配合上面的项目表）：

```sql
CREATE TABLE tenant (
  id     UUID         PRIMARY KEY,
  name   VARCHAR(128) NOT NULL,
  plan   VARCHAR(32)  NOT NULL,   -- 套餐决定配额与功能，不决定隔离级别（判断）
  status VARCHAR(16)  NOT NULL    -- active / suspended：停用后入口直接拒绝
);

CREATE TABLE tenant_member (
  tenant_id UUID   NOT NULL,
  user_id   BIGINT NOT NULL,
  role      VARCHAR(32) NOT NULL,
  PRIMARY KEY (tenant_id, user_id)      -- 一个用户可属于多个租户；归属校验以本表为准
);
CREATE INDEX idx_member_user ON tenant_member (user_id);  -- 反向查「我属于哪些租户」
```

### 租户上下文在应用层怎么传递与校验

1. 请求入口解析租户：子域名、header 或 token claim，取出 `tenant_id`。
2. 校验归属：当前用户必须属于该租户（用户-租户关系表校验），校验失败按 403 处理，不做静默降级（判断：强校验写路径原则）。
3. 事务内注入：连接池复用连接，`SET LOCAL app.tenant_id = '...'` 必须在事务内设置、事务结束自动还原，否则租户变量会串连接（判断：PG 会话变量语义）。Azure 文档也指出，很多团队正是因为「把用户身份与租户身份逐查询传递到存储层」的复杂度而放弃 RLS——引入前先评估连接池与框架支持 [1][2]。

   ```sql
   BEGIN;
   SET LOCAL app.tenant_id = '5f0c...';  -- 事务结束自动还原，连接归还池中不带残留
   SELECT * FROM project;                -- RLS 策略自动追加租户过滤
   COMMIT;
   ```
4. 框架层强制：MyBatis 拦截器 / Hibernate `@Filter` 统一补 `tenant_id` 条件，避免依赖每个开发者记得写（判断：工程惯例，面试常考）。

### 什么时候不用 RLS

- 存储层不支持策略（部分 NoSQL 或托管中间件），或连接池无法保证会话变量隔离时，退回「应用层强制过滤 + code review 检查表」兜底（判断）。
- 团队还没有能力维护策略与连接池配套时，先用应用层过滤跑起来，把 RLS 列为加固项而不是上线前置项（判断）。
- 跨租户聚合分析放到独立副本或数仓，主库不为此放宽策略（判断）。
- 已选每租户独立库，RLS 没有意义——隔离已由库边界提供 [1]。

## 关键流程

1. **读写路径**：入口解析租户 → 校验用户归属 → 事务内 `SET LOCAL` → RLS 策略自动过滤 → 业务查询正常写，不带显式 `tenant_id` 条件也安全（策略兜底）[2]。
2. **跨租户运营查询**（客服、报表）：显式走旁路连接（独立角色、独立审计），与业务连接池隔离，禁止共用（判断：最小权限原则）。
3. **失败处理**：租户上下文缺失（如后台任务、MQ 消费者）应直接报错而不是查全表——RLS 无值时策略比较失败返回空集，等价于查不到数据，能兜住但要在日志里暴露出来排查 [2]。
4. **升级到独立库的信号**：单库容量/连接数顶到上限、某个大客户要独立备份或地域、热租户持续影响他人（判断）。分片方案下热租户导致 shard 倾斜，Azure 给的思路是 stamp 化部署与租户迁移 [1]。
5. **独立库的 schema 升级**：每库带版本表，升级流水线按批次跑、可灰度、可回滚；禁止手工改 schema 留下版本漂移 [1]。
6. **租户清退**：先置 `tenant.status = suspended` 拒绝入口，按 `tenant_id` 导出数据交付客户，到期后异步物理清理；共享表方案里 `tenant_id` 就是清退与迁移的锚点（判断）。
7. **后台任务与 MQ 消费**：异步链路没有请求上下文，租户值要随任务 payload 显式携带并在执行时重校验，禁止「查到什么算什么」（判断）。

## 常见坑

- 二级索引不带 `tenant_id`：查询走非租户前缀索引，既慢又可能跨租户命中。
- RLS 用了但应用仍以 owner/superuser 连库：策略形同虚设——owner 默认绕过，必须 `FORCE`，且 `BYPASSRLS` 角色永远绕过 [2]。
- 用「每租户一张表」起步：后期跨租户报表与迁移成本爆炸，Azure 明确反模式 [1]。
- 按租户加列做定制：官方建议把定制数据放单独表或 JSON [1]。
- schema 手工变更、无版本记录：扩库（分片/独立库）后无法知道每库的 schema 版本 [1]。
- 缓存/搜索/消息等旁路系统不带租户维度：串数据最常发生在 Redis key 和搜索引擎索引上（判断：key 规范里强制租户前缀）。
- RLS 策略里的子查询在 READ COMMITTED 下可能读到旧快照产生竞态；FK/唯一约束检查不走策略 [2]。
- 把 RLS 当授权用：RLS 只隔离租户，租户内的角色权限（谁能改谁的数据）仍要在应用层做（判断）。
- 用户名查重走全局索引、不带租户条件：单租户测试环境发现不了，多租户后行为不一致（判断）。

## 面试追问

- 三种隔离模型怎么选？什么信号该升级到分片/独立库？→ 租户数、合规、容量、noisy neighbor 四个维度（见「先判断规模」「关键流程」）[1]
- PostgreSQL RLS 的原理与限制？→ `ENABLE/FORCE`、`BYPASSRLS`、owner 默认绕过、FK/唯一检查不走策略、策略子查询竞态（见「推荐方案」）[2]
- 共享表方案怎么在框架层强制所有查询带 tenant_id？→ 拦截器/filter 统一注入 + RLS 兜底 + 连接池 `SET LOCAL`（见「租户上下文」）[2]
- 每租户独立库的 schema 升级流水线怎么设计？→ 版本表、批处理、灰度、回滚（见「关键流程」）[1]
- 分片 + 多租户时热租户倾斜怎么办？→ stamp 化部署与租户迁移（见「关键流程」）[1]
- 「我属于哪些租户」这类反向查询怎么设计？→ 用户-租户关系表 + `user_id` 反向索引（见「租户与归属关系」）

## 来源

- [1] [doc] Microsoft Azure Architecture Center — Architect multitenant solutions：overview 与《Architectural approaches for storage and data》（作者 John Downs 等）。共享库共享表 / sharding / 独立库三档取舍、反模式清单（每租户一张表、按租户加列、手工 schema）、RLS 复杂度评价。https://learn.microsoft.com/en-us/azure/architecture/guide/multitenant/overview （数据篇：https://learn.microsoft.com/en-us/azure/architecture/guide/multitenant/approaches/storage-data ）
- [2] [doc] PostgreSQL 官方文档 — Row Level Security。`ENABLE/FORCE ROW LEVEL SECURITY`、`USING/WITH CHECK`、permissive/restrictive 策略、superuser/BYPASSRLS/owner 绕过、FK 与唯一检查不走策略、READ COMMITTED 下策略子查询竞态。https://www.postgresql.org/docs/current/ddl-rowsecurity.html
- [3] [oss] calcom/cal.com，MIT（main）。租户建模：`packages/prisma/schema.prisma`。`Team.isOrganization` + `parentId` 自关联、`Profile.organizationId`、`User.organizationId` 已标 deprecated。https://github.com/calcom/cal.com
- [4] [oss] keycloak/keycloak，Apache-2.0（main）。`model/jpa/src/main/java/org/keycloak/models/jpa/entities/UserEntity.java`。realm 即租户、`(REALM_ID, USERNAME)` 复合唯一。https://github.com/keycloak/keycloak
- [5] [oss] ory/hydra，Apache-2.0（master）。`persistence/sql/persister_oauth2.go`。token 表带 `nid` 列、SQL 显式 `AND nid = ?`。https://github.com/ory/hydra
- [6] [oss] casdoor/casdoor，Apache-2.0（master，`ee/` 除外）。`object/user.go`。`(Owner, Name)` 复合主键。https://github.com/casdoor/casdoor

## 延伸阅读

- 专栏《从0开始学架构》
- 专栏《后端存储实战课》
