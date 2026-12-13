# 单点登录与 OAuth 2.0 / OIDC：授权码 + PKCE 是当前的标准答案

> 解决什么问题：用户在一处登录（IdP）后访问多个应用；第三方应用不接触用户密码就拿到受限授权。后端要答清协议流程、token 形态、授权服务器的表设计，以及 token 的轮换与吊销。
> 何时读：设计登录/授权服务、给 SPA 或移动端接第三方登录、评审别人的 token 方案，或准备「JWT 与 session 怎么选」类面试题。
> 状态：草稿（内容自后端工程技能迁入，待按方案库模板补全）

## 先判断规模与威胁模型

- **只有一个应用、没有第三方接入**：服务端 session + cookie 就够了。OAuth/OIDC 的价值在「跨应用的身份委派」，单应用引入它只是增加故障面（判断）。
- **防谁**：防授权码被拦截（中间人、恶意重定向）、防 token 泄露（URL、日志、referrer）、防重放（授权码复用、refresh token 复用）、防降级（PKCE plain）。RFC 9700 把这些写成 BCP 条款：公共客户端 MUST 用 PKCE，授权码 MUST 首次使用后失效，重复使用 SHOULD 吊销由此码发过的全部 token [3]。
- **token 形态决定吊销能力**：能接受每请求一次查询，就用不透明 token + 内省（可即时吊销）；要零存储校验，就用短 TTL JWT + refresh 轮换。先定吊销需求，再定 token 形态（判断，依据见「方案对比」）。
- **多 realm/多实例部署**：唯一约束和索引必须带上租户维度。Keycloak 的 `USER_ENTITY` 用 `(REALM_ID, USERNAME)` 复合唯一，用户名唯一性限定在 realm 内，是标准写法 [7]。

## 方案对比

| 方案 | 一致性/安全性 | 性能 | 复杂度 | 适用场景 |
| --- | --- | --- | --- | --- |
| 服务端会话（session + cookie） | 强，可即时吊销 | 需要粘性存储或集中 session store | 低 | 单体/同域 Web 应用，无第三方接入 |
| JWT 无状态 access token | 弱，难主动吊销，只能短 TTL + 黑名单 | 校验零存储开销，天然跨服务 | 中 | 微服务间、边缘网关鉴权 |
| 不透明 token + 内省 | 强，每次查库/查 IdP，可即时吊销 | 每请求多一次 lookup | 中 | 对吊销敏感的企业内 API |
| 授权码 + PKCE + refresh 轮换 | 强：码一次性、公共客户端免 secret、轮换可检测重放 | 中 | 高 | 现代 Web/移动/SPA 的标准做法 [3] |
| 客户端凭证 / 设备码流 | 视实现 | 高，无用户交互 | 低-中 | M2M 调用、智能电视等无浏览器设备 |

Implicit 与密码模式已被业界放弃，新方案不要选 [3]（判断：以 RFC 9700 的收紧方向为准）。

## 推荐方案与数据模型

### 协议选型

- 授权码流程 + PKCE（S256）：授权请求带 `code_challenge`，token 请求带 `code_verifier`（43-128 字符随机串，`S256 = BASE64URL(SHA256(verifier))`）。被截获的 code 没有 verifier 兑不了 token [2]。机密客户端也应默认开 PKCE（判断：RFC 9700 只对公共客户端写 MUST，但开启无成本 [3]）。
- OIDC 在其上加认证层：ID Token 是签名 JWT（含 `iss/sub/aud/exp/iat/nonce`），推荐 authorization code flow——所有 token 从 token endpoint 返回，不经 user-agent [4]。
- 协议地基是 RFC 6749：authorization code 定义在 §4.1，refresh token 在 §1.5/§6，`invalid_grant` 等错误码语义都出自这份母规范——讨论 token 语义最终要回到它的术语体系 [1]。

### 授权服务器核心表（通用示例，自拟）

参考两个流派改写：Spring Authorization Server 的 `oauth2_authorization` 单表（一次授权的多种 token 各占一组列），与 Ory Hydra 的按 token 类型分表（`hydra_oauth2_access/refresh/code/pkce/oidc`，以哈希 `signature` 为检索键）[5][6]。

```sql
-- 客户端注册
CREATE TABLE oauth_client (
  client_id          VARCHAR(64) PRIMARY KEY,
  client_secret_hash VARCHAR(128),                -- 机密客户端只存哈希；公共客户端为空
  client_type        VARCHAR(16)  NOT NULL,       -- confidential / public
  redirect_uris      TEXT         NOT NULL,       -- 精确匹配列表，不做前缀匹配
  grant_types        VARCHAR(128) NOT NULL,       -- authorization_code / refresh_token / client_credentials
  token_ttl_seconds  INT          NOT NULL DEFAULT 600
);

-- 授权码：短生命周期、一次性
CREATE TABLE oauth_authorization_code (
  code_hash    CHAR(64)     PRIMARY KEY,         -- 只存哈希，库泄露不直接可用 [6]
  client_id    VARCHAR(64)  NOT NULL,
  subject      VARCHAR(128) NOT NULL,
  scope        VARCHAR(256) NOT NULL,
  redirect_uri VARCHAR(512) NOT NULL,
  challenge    VARCHAR(128) NOT NULL,            -- PKCE S256 的 code_challenge [2]
  expires_at   TIMESTAMP    NOT NULL,            -- 分钟级 TTL
  used         BOOLEAN      NOT NULL DEFAULT FALSE
);

-- refresh token：带轮换状态机（Hydra hydra_oauth2_refresh 的思路改写）[6]
CREATE TABLE oauth_refresh_token (
  token_hash    CHAR(64)     PRIMARY KEY,        -- 哈希做检索键，不存明文 [6]
  request_id    VARCHAR(64)  NOT NULL,           -- 一次授权的关联键，按它吊销整链
  subject       VARCHAR(128) NOT NULL,
  granted_scope VARCHAR(256) NOT NULL,
  active        BOOLEAN      NOT NULL DEFAULT TRUE,
  first_used_at TIMESTAMP,                       -- 宽松轮换窗口的起点 [6]
  used_times    INT          NOT NULL DEFAULT 0, -- 容忍短暂重复使用的计数 [6]
  expires_at    TIMESTAMP    NOT NULL
);
CREATE INDEX idx_refresh_request ON oauth_refresh_token (request_id, active);
```

另需要三张配套表（列从略，设计意图见下）：

- `oauth_consent`：`(subject, client_id)` 唯一，存已授权 scope——用户对客户端的授权记录。
- `oauth_session`：服务端登录会话（IdP 自己的 session），注销即删行。
- `oauth_signing_key`：签名密钥与 `kid`，供 JWKS 端点轮换。

其中 session 表的通用示例（自拟，登录态同样要带租户维度）：

```sql
CREATE TABLE oauth_session (
  session_id CHAR(48)     PRIMARY KEY,
  subject    VARCHAR(128) NOT NULL,
  realm_id   UUID         NOT NULL,       -- realm/租户维度，与用户表同一套隔离口径 [7]
  amr        VARCHAR(64)  NOT NULL,       -- 认证方式：pwd / otp / passkey，供 step-up 判断
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TIMESTAMP    NOT NULL
);
CREATE INDEX idx_session_subject ON oauth_session (subject);
```

### 逐列设计意图与出处

- token 一律存哈希不存明文：Hydra 每张 token 表以 `signature`（token 哈希）为检索键，库泄露也不可直接重放 [6]。
- `request_id` + `active`：refresh 轮换在 Hydra 里是一条 UPDATE——同一 `request_id` 的旧 token 置 inactive；strict 模式下旧 token 第二次出现即吊销链上全部 token，graceful 模式用 `first_used_at` + `used_times` 容忍短暂重复使用 [6]。
- 单表还是分表：Spring AS 把 code/access/id_token/refresh/device 五类 token 放同一行 `oauth2_authorization`（各一组 `*_value/*_issued_at/*_expires_at/*_metadata` 列），一行即一次完整授权，查续期/吊销无需 join；注意其 DDL 注明 PostgreSQL 下 blob 列要改 text，且框架不自动执行 DDL [5]。表大了之后分表（Hydra 式）更好维护，是取舍不是对错（判断）[6]。
- 用户表的租户维度：Keycloak `USER_ENTITY` 的 `(REALM_ID, USERNAME)` 与 `(REALM_ID, EMAIL_CONSTRAINT)` 复合唯一；`EMAIL_CONSTRAINT` 是个巧设计——realm 可开关邮箱唯一，允许重复时把该列填成随机值即可绕开唯一约束而不动 schema [7]。
- 用户级吊销时间戳：Keycloak 的 `NOT_BEFORE` 列让某用户已发的 token 全部提前失效，是 JWT 吊销的工程解法之一 [7]。
- 身份表「薄」流派：Ory Kratos 的 `identities` 表只有 `id/traits_schema_id/traits jsonb/时间戳`，用户属性全塞 jsonb 由可配置 schema 校验，凭证按类型另表拆分——身份字段随项目变化而不改表 [8]。
- 宽表反面教材：Casdoor 的 `User` 结构体复合主键 `(Owner, Name)`（owner 即组织，天然按组织隔离），但约 150+ 字段里约 70 列是各 OAuth 提供商的 ID，每接入一个新 IdP 就要加列——宽表换查询简单，代价是 schema 膨胀（判断：宜对照 Kratos 的 jsonb 方案权衡）[9]。
- 访问控制建模：Authentik 的 `Application` 混入 `PolicyBindingModel`，应用访问授权是可组合的 policy binding 树，不是表里一个布尔位 [10]。

### access token 形态落地

- JWT 至少带 `sub`（用户）、`aud`（受众）、`exp`/`iat`（时间窗）；跨服务场景要校验 `aud`，防止给 A 服务签的 token 被拿到 B 服务重放（判断：OIDC 受众语义的自然延伸）[4]。
- 服务端会话流派把授权状态留在 IdP：注销、封号、改权限即时生效，代价是每次校验查库或调内省；JWT 流派换来零存储校验，要靠短 TTL 加吊销手段补回可控性（判断）。
- 网关侧把验签（JWKS 轮换）、`exp`/`iss` 校验与黑名单查询集中在一处，而不是每个服务各写一份（判断）。

## 关键流程

1. **发起授权**：客户端生成 `code_verifier`，把 `S256(code_verifier)` 作为 `code_challenge` 附在授权请求上，跳转 IdP [2]。
2. **登录 + 授权确认**：IdP 用自己的 session 判断登录态，展示 consent；同意后生成授权码，存哈希、短 TTL、`used=false`。
3. **兑换 token**：客户端带 code + verifier 请求 token endpoint；服务端校验 S256 匹配、未过期，然后把码置 `used=true`。**重复使用**：发现 `used=true` 的码再次兑换，除拒绝外还应吊销由此码发过的全部 token [3]。
4. **签发 access token**：吊销敏感场景用不透明 token + 内省；跨服务场景用短 TTL JWT（几秒到几分钟级，具体值按风险定，判断）。公共客户端的 refresh token 必须轮换或 sender-constrained（mTLS/DPoP）[3]。
5. **refresh 轮换**：每次刷新签发新 refresh token，并把同 `request_id` 的旧 token 置 inactive；旧 token 再次出现 = 重放，吊销整条链 [6]。
6. **吊销与注销**：删 session、按 `request_id` 吊销 token；需要「立刻全部失效」时抬用户级 `NOT_BEFORE` [7]。

**并发与失败**：授权码兑换要防并发双花——用数据库唯一键或行锁保证「校验 used 与置 used」原子完成（判断：同去重表思路，见仓库幂等专题）。token endpoint 是高频写点，轮换 UPDATE 建议带 `(request_id, active)` 索引避免全表扫 [6]。

## 常见坑

- 长效 JWT 又不解决吊销：正确姿势是短 TTL + refresh 轮换，或 `NOT_BEFORE`/黑名单式失效 [7]。
- 把 client secret 或 token 放 URL / query 参数（违反 BCP）[3]。
- PKCE 用 plain 而不是 S256，且不校验降级——RFC 9700 要求 S256 并防降级 [3]。
- 授权码可重复使用：首次兑换后必须失效，重复使用要吊销已发 token [3]。
- 唯一约束不带 realm/租户维度：多实例部署下用户名冲突或串号（对照 Keycloak 复合唯一）[7]。
- token 表只存明文：Hydra 用哈希 `signature` 做键，这是底线设计 [6]。

## 面试追问

- 授权码 + PKCE 完整流程？为什么公共客户端必须 PKCE，机密客户端「也建议」？→ verifier/challenge 的一次性口令原理与 BCP 条款（见「协议选型」「关键流程」）[2][3]
- JWT 与服务端会话怎么选？JWT 吊销有哪些工程解法？→ 短 TTL、jti 黑名单、notBefore、内省四种，各有代价（见「方案对比」「逐列设计意图」）[7]
- refresh token 轮换怎么检测重放？→ 同 `request_id` 旧 token 第二次出现即吊销整链；strict 与 graceful 两种策略（见「逐列设计意图」「关键流程」）[6]
- 授权服务器需要哪几张表？各存什么、索引怎么建？→ client/consent/code/token/session/key 七张起步，token 存哈希、码带 used 标记（见「授权服务器核心表」）[5][6]
- ID Token 里的 nonce 防什么？→ 防重放与第三方流混入（见「协议选型」）[4]

## 来源

- [1] [doc] RFC 6749 — The OAuth 2.0 Authorization Framework（IETF Standards Track，2012-10）。授权码流程 §4.1、refresh token §1.5/§6 与错误码语义。https://www.rfc-editor.org/rfc/rfc6749
- [2] [doc] RFC 7636 — Proof Key for Code Exchange（IETF Standards Track，2015-09）。code_verifier 43-128 字符、S256 = BASE64URL(SHA256(verifier))、防授权码拦截原理。https://www.rfc-editor.org/rfc/rfc7636
- [3] [doc] RFC 9700 — OAuth 2.0 Security BCP 240（IETF，2025-01）。公共客户端 MUST PKCE、授权码一次性与重放吊销、refresh token sender-constrained 或轮换、禁止 secret/token 入 URL。https://www.rfc-editor.org/rfc/rfc9700
- [4] [doc] OpenID Connect Core 1.0（含 errata set 2，2023-12-15）。ID Token 结构、UserInfo、推荐 authorization code flow。https://openid.net/specs/openid-connect-core-1_0.html
- [5] [oss] spring-projects/spring-authorization-server，Apache-2.0（main）。JDBC DDL：`oauth2-authorization-server/src/main/resources/org/springframework/security/oauth2/server/authorization/oauth2-authorization-schema.sql`（另有 `oauth2-registered-client-schema.sql`、`oauth2-authorization-consent-schema.sql`）。`oauth2_authorization` 单表全 token 设计与 PG blob→text 备注。https://github.com/spring-projects/spring-authorization-server
- [6] [oss] ory/hydra，Apache-2.0（master）。表读写：`persistence/sql/persister_oauth2.go`；迁移目录：`persistence/sql/migrations/`（建表 SQL 原文未逐字核对，表/列名以 persister 为准）。`hydra_oauth2_*` 表族、signature 哈希键、nid 租户列、refresh strict/graceful 轮换。https://github.com/ory/hydra
- [7] [oss] keycloak/keycloak，Apache-2.0（main）。用户实体：`model/jpa/src/main/java/org/keycloak/models/jpa/entities/UserEntity.java`；Liquibase 入口：`model/jpa/src/main/resources/META-INF/jpa-changelog-master.xml`。`(REALM_ID, USERNAME)` 复合唯一、`EMAIL_CONSTRAINT`、`NOT_BEFORE`。（仅 UserEntity 逐字核对，client/consent 相关 changelog 未逐字核对。）https://github.com/keycloak/keycloak
- [8] [oss] ory/kratos，Apache-2.0（master）。初始迁移：`persistence/sql/migrations/sql/20191100000001000000_identities.postgres.up.sql`。薄 identities 表 + jsonb traits。https://github.com/ory/kratos
- [9] [oss] casdoor/casdoor，Apache-2.0（master，`ee/` 除外）。模型：`object/user.go`。`(Owner, Name)` 复合主键与宽表字段。https://github.com/casdoor/casdoor
- [10] [oss] goauthentik/authentik，MIT（main；`website/` 为 CC BY-SA 4.0，`authentik/enterprise/` 另有商业条款）。模型：`authentik/core/models.py`。User/Group/Application/Provider 与 PolicyBinding。https://github.com/goauthentik/authentik

## 延伸阅读

- 专栏《OAuth 2.0实战课》
- 专栏《后端技术面试 38 讲》
