# 幂等写入与 upsert：唯一约束兜底是最后一道防线，幂等记录必须和业务写入同事务

> 解决什么问题：超时重试、消息重复投递、定时任务重叠、用户重复点击造成的重复写入——哪些写天然幂等、哪些不是，怎么在 SQL 层与服务端把重复写挡住。
> 何时读：设计创建/扣减/回调类写接口；评审 AI 生成的 upsert SQL；排查「重复数据」「重复入账」事故；准备幂等键与 upsert 语义类面试题。
> 核对时的版本：MySQL 8.0 参考手册（INSERT、ON DUPLICATE KEY UPDATE、INSERT IGNORE、mysql_affected_rows、SQL 语句加锁、错误码）、PostgreSQL 官方文档（INSERT 的 ON CONFLICT、唯一约束与 NULLS NOT DISTINCT、错误码；`ON CONFLICT DO SELECT` 自 PG 19）、IETF draft-ietf-httpapi-idempotency-key-header-09、Stripe Idempotent requests 文档与工程博客。
> 状态：定稿

## 1. 先判断：用不用，用哪种

判断：重复请求必然到来——超时重试、消息队列至少一次投递、定时任务重叠、用户连点；幂等是服务端责任，前端按钮置灰只降低概率，不构成保证 [14]。按操作分级选层，可叠加，高风险资金场景多层兜底 [14]：

- 天然幂等（赋值更新、PUT 覆盖、只读接口）：建好唯一约束即可，请求级幂等表是负收益；Stripe 明确不建议对 GET/DELETE 发幂等键 [12]。
- 内部写路径：业务唯一键 + 数据库唯一约束兜底，状态流转用状态机条件更新；应用层 `if exists` 判断挡不住并发（见第 2 节第 1 行）[14]。
- 对外写 API：请求级幂等——幂等键 + 响应存储（Stripe/IETF 模式）[11][12]；客户端超时后区分不了「已执行/未执行」，首次响应要存下来回放 [13]。
- 高频入口前置去重：Redis `SET NX` 去重令牌，轻量但不是真相源，详见 Redis 翼「幂等键与去重」专题。

判断：**幂等记录必须与业务写入同一个事务**。拆成两个事务只有两种坏形态：「记录已写、业务失败」——后续重试被永久误判为已处理；「业务已提交、记录没写」——重复执行 [14]。单句 upsert 自身可重放不等于操作幂等：重放「扣款 + upsert 流水」会重复扣款；操作级幂等 = 幂等记录 + 与业务写入同事务 + 数据库唯一约束兜底（事务边界的写法见 `references/sql/write-path-correctness.md`）。

判断：**占位与业务同事务时，并发的重复请求会阻塞在唯一索引上**，首个事务结束后它读到完整结果，或因对方回滚而自己成为首个——`processing` 中间态只在事务内出现，提交时记录已经是终态 [4][6]。只有业务放不进数据库事务（调第三方扣款、发消息）才拆成两阶段：先提交一条 `processing` 记录再执行，并自己补三件事——业务失败把记录改成 `failed`、`processing` 超时回收、处理中的重复请求返回 409 [11]。

| 方案 | 什么时候选 | 弱点 |
| --- | --- | --- |
| 唯一约束 + 捕获重复键 | 一切创建型操作的兜底层 [14] | 冲突要走异常路径（MySQL 1062 / PG 23505）[5][10] |
| `ON CONFLICT DO NOTHING`（PG） | 追加型流水、消息/事件去重 | 影响行数 0；PG 侧区分不了插入与跳过 |
| `ON CONFLICT DO UPDATE`（PG） | 计数、配置、get-or-create；官方明确高并发下也保证两种结果之一 [6] | 单条语句不能影响同一行两次，否则报 cardinality violation [6] |
| `ON DUPLICATE KEY UPDATE`（MySQL） | 同上，MySQL 侧 | RR 下重复键取 next-key 锁，多会话并发有死锁面 [2][4] |
| `INSERT IGNORE`（MySQL） | 明确接受静默丢错时才用 | 吞掉的不止重复键，无效值被调整后插入 [1] |
| 乐观锁 / 状态机条件更新 | 热点更新；状态流转（UNPAID→PAID） | 后到者影响行数 0，天然防重放；只防重复执行不存响应，乐观锁失败要有出口（返回冲突/有限重试/查最终状态）[14] |
| 幂等键 + 响应存储 | 对外写 API [12] | 一行记录 + 指纹校验 + TTL 清理 [11] |
| Redis `SET NX` 去重令牌 | 高频入口前置 | Redis 失效或 key 过期后没有兜底，必须配数据库唯一约束（锁挡不住互斥窗口外的重放，见 `references/redis/distributed-lock.md`） |

判断：优先级自上而下——先定义业务唯一键（订单号、流水号、消息 ID）→ 数据库唯一索引兜底，不把缓存当真相源 → 状态流转用条件更新 → 对外 API 加幂等键 + 响应存储 → 需要串行化临界区才考虑分布式锁，它挡不住互斥窗口外的重放 [14]。

不该用请求级幂等的场景：允许重复的低价值写入（浏览计数、埋点）用 upsert 分槽聚合，不为每条请求存记录；单一入口、有完整唯一约束兜底的内部工具省掉响应存储与指纹，只留数据库兜底；跨服务最终一致性的事件分发，幂等记录只解决消费端，发送端要用 Outbox（见 `references/scenarios/workflow-saga-outbox.md`）。

## 2. AI 最常写错的

| 错写 | 改成 | 为什么 |
| --- | --- | --- |
| 先 `SELECT count(*)` 判断再 `INSERT` | 直接 `INSERT` 捕获 1062/23505，或 `INSERT ... ON CONFLICT DO NOTHING` 后按影响行数分支 | check-then-act 在并发下两个请求同时 miss、同时插入 |
| 幂等记录与业务写入分两个事务提交 | 同一个 `@Transactional`/`BeginTx`：占位、业务、结果回写要么都提交要么都回滚 | 「记录已写、业务失败」永久挡住重试，「业务已提交、记录没写」重复执行 [14] |
| upsert 之后不读影响行数，后续逻辑当新建处理 | MySQL 按 1=插入、2=更新、0=值未变化分支，Connector/J 设 `useAffectedRows=true` 才拿得到 0 [2][3][23]；PG 用 `RETURNING` 配 `xmax = 0`（社区技巧）或 PG 19 的 `DO SELECT ... RETURNING` [9] | 默认连接带 `CLIENT_FOUND_ROWS`，0 会变成 1，插入/更新判断失真 |
| 用 `INSERT IGNORE` 表达「只忽略重复键」 | PG 用 `ON CONFLICT (col) DO NOTHING`；MySQL 捕获 1062；真用 IGNORE 只接受「这批数据全合法」的前提并监控 warning | IGNORE 连无效值调整、分区失配一起吞 [1]，脏数据静默入库 |
| 只存幂等键，不存请求体指纹 | 存请求体 SHA-256，同键不同 payload 返回 422 [11]；Stripe 对参数不一致同样直接报错 [12] | 同一键换了请求体仍回放首次响应，不同操作被吞 |
| 幂等表只进不出 | `expires_at` 建索引 + 定时分批清理；TTL 与调用方约定并写进文档 | 保留时长是产品语义：清得太勤，客户端的第三次重试被当成新请求执行（Stripe v1 至少保留 24 小时）[12] |
| 在应用层查状态挡并发重复 | 占位插表且与业务同事务：并发重复请求阻塞在唯一索引上，等首个事务结束后读它的结果 | 检查在应用层时两个请求都读到「处理中」，随后各自执行；只有业务放不进事务的两阶段写法才返回 409 [11]。不要靠分布式锁串行（`references/redis/distributed-lock.md`，挡不住互斥窗口外的重放） |
| 上游修好了幂等就不管下游 | 重试不幂等的下游（外部扣款、第三方发券）前，先透传幂等键；不支持的先落「意图记录 + 唯一约束」，成功前不重复发起 | 下游账务重复的根源是下游调用本身可重放 |
| 业务唯一键建在可空列上 | 列加 NOT NULL；PG 15+ 用 `UNIQUE NULLS NOT DISTINCT` [7][8]；「软删除后允许重用」用部分唯一索引 `WHERE deleted_at IS NULL` [7] | 默认两个 NULL 不相等，约束对 NULL 行静默失效 |
| 消费端只靠业务逻辑判断重复 | 消息 ID（或业务流水号）唯一索引，插去重记录与业务更新同事务，冲突即 ACK 跳过 | 至少一次投递下重复迟早发生，按「消息会重复」设计消费端 |
| 幂等键用邮箱、手机号或时间戳 | 客户端生成 UUID 级随机键 [11]，服务端校验键格式与作用域 | 低熵可预测键能被猜测并取走别人的缓存响应；Stripe 明确建议避免敏感数据当键 [12] |

## 3. 容易记错或过时的事实

- **MySQL 与 PG 的冲突目标不同**：`ON DUPLICATE KEY UPDATE` 挂在任意唯一键冲突上，主键或任何二级唯一索引触发都算 [2]；PG `ON CONFLICT` 靠 unique index inference 指定仲裁索引（列集合恰好匹配，或 `ON CONFLICT ON CONSTRAINT` 显式命名），`DO NOTHING` 可省略目标、`DO UPDATE` 必须指定 [6]。
- **ODKU 每行影响行数是 1、2、0**（插入/更新/值未变）[2][3]；连接带 `CLIENT_FOUND_ROWS` 时 0 变 1（按「匹配到」算），MySQL Connector/J 默认就带（`useAffectedRows=false`），要设 `useAffectedRows=true` 才拿得到 0 [23]。PG 影响行数区分不了插入与更新，要区分用 `RETURNING` 配 `xmax = 0`（社区惯用技巧，非官方文档语义）或 PG 19 的 `ON CONFLICT DO SELECT ... RETURNING` [9]。
- **MySQL 的 `VALUES()` 已弃用**：自 8.0.20 起改用行别名，`INSERT ... VALUES (...) AS new ON DUPLICATE KEY UPDATE c = new.a`（8.0.19 起可用，还可加列别名）[2]。
- **RR 下并发 upsert 有死锁面**：ODKU 发生重复键错误时对目标行取排他锁（主键重复=记录锁，唯一键重复=next-key 锁）；三个会话并发 INSERT 同一唯一键会互相持共享锁再互等排他锁而死锁，官方文档给了完整案例 [4]。缓解：事务短小、多行按固定顺序插入、必要时降低隔离级别。
- **`INSERT IGNORE` 吞掉的不只是重复键**：重复键行丢弃只报 warning；分区表找不到分区时静默失败；本该报错的数据转换被调整为「最接近的合法值」继续插入 [1]。
- **唯一索引里的 NULL 互不相等**：唯一列可空时能插任意多行 NULL，约束静默失效 [7]；PG 15 起 `UNIQUE NULLS NOT DISTINCT` 把 NULL 视为相等 [7][8]；「软删除后允许重用」用部分唯一索引 `CREATE UNIQUE INDEX ... WHERE ...` [7]。
- **PG 事务内出错后不能捕获后继续**：事务块内一条语句出错，整个事务进入中止状态，除 `COMMIT`/`ROLLBACK` 外的语句都被拒绝 [21]。重复键要在事务之外处理：让异常把事务回滚掉，另起语句读已有记录；想留在同一事务里得用保存点。
- **单条 `INSERT ... ON CONFLICT DO UPDATE` 不能影响同一行两次**（拟插入行之间也不能互相冲突），否则报 cardinality violation [6]；`DO UPDATE SET`/`WHERE` 里用表名引用现存行、用特殊表 `excluded` 引用拟插入的行 [6]。
- **Stripe v1 连 500 也回放**：参数校验失败与并发冲突不保存（可安全重试）；一旦保存，重试一律返回首次响应，包括 500。v2 改了口径——重试不重复已成功的操作，失败的工作续跑到完成，返回更新后的响应 [12]。照抄前想清楚「500 也回放」是否符合自己业务的「同一操作」语义。
- **IETF 草案的三个状态码**：400 缺幂等键、409 处理中、422 同键换了 payload；键的过期策略 SHOULD 定义并写进文档 [11]。

## 4. 落地骨架

骨架摘自完整实现与自拟 SQL [22]：Java 用 JDK 21 对着 spring-jdbc 与 spring-tx 6.2.11 的 jar 编译通过，没有连接数据库运行；SQL 与 Go 未实跑，语句语义以官方文档为准 [1][2][6]。

**幂等记录表**（决定：一行一个请求键，指纹、状态与响应快照同表）。下面是 PostgreSQL 版，MySQL 把 `TIMESTAMPTZ` 换成 `TIMESTAMP(3)`、索引写成 `KEY idx_idem_expiry (expires_at)`：

```sql
CREATE TABLE idempotency_request (
  idempotency_key     VARCHAR(255) PRIMARY KEY,  -- 客户端键；Stripe 上限 255 字符
  request_fingerprint CHAR(64)     NOT NULL,     -- 请求体 SHA-256；同键不同 payload → 422
  state               VARCHAR(16)  NOT NULL,     -- succeeded；processing / failed 是事务里或两阶段写法下的中间状态
  response_status     INT,                       -- 首次响应快照（Stripe v1 连 500 也回放）
  response_body       TEXT,
  created_at          TIMESTAMPTZ    NOT NULL DEFAULT now(),
  expires_at          TIMESTAMPTZ    NOT NULL      -- 保留多久是产品决定；Stripe v1 至少保留 24 小时
);
CREATE INDEX idx_idem_expiry ON idempotency_request (expires_at);  -- 定时清理用
```

**单事务写法**（决定：占位、业务、回写同一个事务，提交时记录已经是终态）：

```sql
-- 首次请求：三条写入在同一个事务里
BEGIN;
INSERT INTO idempotency_request (idempotency_key, request_fingerprint, state, expires_at)
VALUES (:key, :fingerprint, 'processing', now() + interval '24 hours');
-- 影响行数 1 才是首次。并发的重复请求会阻塞在这一句，等本事务结束后收到重复键错误
UPDATE pay_order SET state = 'PAID', paid_time = now()
 WHERE pay_order_id = :orderId AND state = 'UNPAID';      -- 业务写入：状态机条件更新
UPDATE idempotency_request
   SET state = 'succeeded', response_status = 200, response_body = :body
 WHERE idempotency_key = :key;                            -- 提交时这一行已经是终态
COMMIT;

-- 重复请求：INSERT 报 MySQL 1062 或 PG 23505，事务回滚；在事务之外读出首个结果
--   指纹一致 → 回放 response_status / response_body；指纹不一致 → 422
SELECT request_fingerprint, response_status, response_body
  FROM idempotency_request WHERE idempotency_key = :key;
```

PostgreSQL 可以不靠报错：把 `INSERT` 换成 `ON CONFLICT (idempotency_key) DO NOTHING`，影响行数 0 就是重复，同一个事务里接着读——open-ai-canvas 的账务发放就是这么写的 [19]。MySQL 没有对应的写法，别用 `INSERT IGNORE` 凑（它吞掉的不止重复键），直接捕获 1062。

只有业务放不进数据库事务（调第三方扣款、发消息）才把占位拆到事务之外：先提交一条 `processing` 记录再去执行。两阶段写法要自己补三件事，缺一样就会出现「记录已写、业务永远没做成」的事故：业务失败后把记录改成 `failed`；给 `processing` 加超时回收，因为执行方崩溃后没人来改状态；处理中的重复请求返回 409 让客户端稍后再来 [11]。

**Java**（决定：事务内占位，事务外捕获重复键后回放。`self` 是注入的代理，`@Transactional` 靠它才生效；`DuplicateKeyException` 是 Spring 对 MySQL 1062、PG 23505 的翻译；读不到幂等记录时多半是业务写入自己的唯一键冲突，直接报错即可）：

```java
public Response handle(String idemKey, Request body) {
    String fingerprint = sha256Hex(body.raw());
    try {
        return self.handleFirst(idemKey, fingerprint, body);   // 首次请求：整件事在一个事务里
    } catch (DuplicateKeyException e) {                        // 重复请求：上面的事务已经回滚
        return replay(idemKey, fingerprint);                   // 在事务之外读首个事务留下的结果
    }
}

@Transactional
public Response handleFirst(String idemKey, String fingerprint, Request body) {
    // 影响行数 1 = 首次；并发的重复请求会阻塞在这一句，等本事务结束后收到重复键错误
    jdbc.update("INSERT INTO idempotency_request (idempotency_key, request_fingerprint, state, expires_at) "
            + "VALUES (?, ?, 'processing', ?)", idemKey, fingerprint,
            Timestamp.from(Instant.now().plus(Duration.ofHours(24))));
    Response result = doBusiness(body);   // 业务写入，含状态机条件更新
    jdbc.update("UPDATE idempotency_request SET state = 'succeeded', response_status = 200, response_body = ? "
            + "WHERE idempotency_key = ?", result.body(), idemKey);   // 提交时这一行已是终态
    return result;
}
```

**Go**（决定：按错误码判断重复键，不解析错误文本）：

```go
// isDuplicate 认 MySQL 的 1062（ER_DUP_ENTRY）和 PostgreSQL 的 23505（unique_violation）。
func isDuplicate(err error) bool {
	var mysqlErr *mysql.MySQLError
	if errors.As(err, &mysqlErr) && mysqlErr.Number == 1062 {
		return true
	}
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}
```

**计数与配置的 upsert**（决定：热点计数用随机槽位分摊写竞争 [17]，一条 SQL 原子累加）：

```sql
-- MySQL：每行影响行数 1=新槽位插入 / 2=累加更新（0 仅在值未变时出现）
INSERT INTO visit_counts (short_url_id, slot_id, cnt) VALUES (:shortUrlId, RAND() * 100, 1)
ON DUPLICATE KEY UPDATE cnt = cnt + 1;

-- PG：指定冲突目标（唯一键 (short_url_id, slot_id)）；更新右侧用表名前缀取现存值
INSERT INTO visit_counts (short_url_id, slot_id, cnt) VALUES (:shortUrlId, random() * 100, 1)
ON CONFLICT (short_url_id, slot_id) DO UPDATE SET cnt = visit_counts.cnt + 1;
```

**消费端去重表**（决定：消息 ID 当唯一键，插入冲突即已消费，与业务更新同事务）：

```sql
CREATE TABLE consumed_message (
  message_id  BIGINT PRIMARY KEY,   -- 插入冲突即重复消息
  consumed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 消费：同事务两步；重复消息第一步就冲突，直接 ACK 跳过
BEGIN;
INSERT INTO consumed_message (message_id) VALUES (:messageId);
UPDATE account SET balance = balance - :amount WHERE id = :accountId;
COMMIT;
```

## 5. 怎么验证

以下命令与语句未实跑，错误码与语义依据官方文档 [5][6][10]。

**两个会话并发插入同一业务键**（两个 `mysql`/`psql` 会话）：

```sql
-- 会话 A
BEGIN;
INSERT INTO t_order (biz_no, amount) VALUES ('B001', 100);
-- 会话 B（A 未提交前执行）：
BEGIN;
INSERT INTO t_order (biz_no, amount) VALUES ('B001', 100);
-- 两边都阻塞；A 提交后 B 收到 ERROR 1062（MySQL）/ SQLSTATE 23505（PG），A 回滚则 B 插入成功
COMMIT/ROLLBACK;   -- 两边各按业务语义收尾
```

- **同一幂等键并发请求**：写一个带幂等键的创建接口，用 20 个并发 `curl -X POST -H "Idempotency-Key: demo-key" ...` 同时打；断言恰好 1 个请求创建成功、其余返回 409 或与首个一致的响应；`idempotency_request` 与业务表对应记录各 1 行；再换一个请求体带同一 key 发一次，断言收到 422 [11]。
- **查历史重复数据**：

```sql
SELECT biz_no, count(*) AS c FROM t_order GROUP BY biz_no HAVING c > 1 ORDER BY c DESC LIMIT 50;
SELECT message_id, count(*) FROM consumed_message GROUP BY message_id HAVING count(*) > 1;
```

- **该监控的指标**：1062 / 23505 错误率（突然上升通常是上游重试风暴或唯一键缺失）；幂等表行数与 `expires_at` 已过期未清理的存量；`processing` 状态停留超过阈值（业务卡死的信号）；响应回放命中率（过高说明客户端重试严重）；同键不同指纹的 422 数（客户端误用的信号）。

## 6. 线上事故速查

| 现象 | 常见根因 | 先做什么 |
| --- | --- | --- |
| 支付回调重复入账/重复发货 | 回调没有唯一键兜底，状态机也没挡回退 | 第三方交易流水号建唯一索引 + 只有合法状态流转才更新 + 回调记录、资金流水、订单状态同事务；重复回调直接返回成功，避免对方无限重试 [14] |
| MySQL RR 下并发 upsert 时不时死锁，批量导入偶发整批回滚 | 重复键触发 next-key 锁，多会话共享锁互等排他锁 [4] | 事务短小、多行按固定顺序插入、热点行收敛到单会话写（分槽）；死锁按普通失败重试整个事务 |
| `INSERT IGNORE` 把非法数值悄悄变成边界值入库 | IGNORE 对数据转换错误是「调整为最接近的值」而不是报错 [1] | 改用显式冲突处理；告警 warning 计数 |
| 幂等表暴涨拖垮主键；或清得太勤，客户端的第三次重试被当成新请求执行 | 保留时长是产品语义不是技术细节 [12] | 与调用方约定 TTL（Stripe v1 至少 24 小时）并写进文档 [11][12]，清理任务用 `expires_at` 索引分批删 |
| 分库分表后重复请求又出现了 | 去重表与业务表不在同一物理库，同事务保证不了 [14] | 去重表放在业务主库、以业务键分片；或改用「业务状态 + 条件更新」等无跨表事务需求的方案 |
| 超时重试风暴把下游打垮，重复副作用成倍放大 | 客户端无退避无抖动地重试非幂等操作 [13] | 指数退避 + 随机抖动 + 幂等键一起上 [13]；服务端限流是最后闸门（见 `references/redis/rate-limiting.md`） |

## 7. 真实项目怎么做

| 项目 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| jeepay | `docs/sql/init.sql:289`（查询 `jeepay-service/src/main/java/com/jeequan/jeepay/service/impl/PayOrderService.java:138-147`） | 支付订单表上有 `UNIQUE KEY Uni_MchNo_MchOrderNo (mch_no, mch_order_no)`；按商户单号查订单时，条件恰好就是这两列 [15] | 把「商户号 + 商户单号」当业务唯一键：同一商户的同一单号插不进第二行，幂等由唯一键兜底，没有单独的幂等表 |
| dify | `api/models/external_agent.py:83,90-91,100` | 外部代理操作 `(tenant_id, actor_id, kind, idempotency_key)` 唯一约束；模型上还存 `fingerprint` 列；调用记录按 `(tenant_id, request_key)` 唯一 [16] | 幂等键带租户作用域、指纹落库——与 IETF/Stripe 的设计同构 [11][12] |
| shlink | `module/Core/src/Visit/Listener/ShortUrlVisitsCountTracker.php:78-96,118-140`（槽位 `:120`，唯一键迁移 `module/Core/migrations/Version20240306132518.php:59`） | 访问计数：MySQL `ON DUPLICATE KEY UPDATE count = count + 1`，PG `ON CONFLICT (...) DO UPDATE SET count = count + 1`；槽位唯一键 `UQ_slot_per_short_url` | 随机槽位（1-100）分散写热点；无 upsert 语义的平台退化成 `forUpdate()` 读后写——方言差异要有降级路径 |
| ruoyi-vue-pro | `yudao-framework/yudao-spring-boot-starter-protection/src/main/java/cn/iocoder/yudao/framework/idempotent/core/aop/IdempotentAspect.java:40-64`（DAO `yudao-framework/yudao-spring-boot-starter-protection/src/main/java/cn/iocoder/yudao/framework/idempotent/core/redis/IdempotentRedisDAO.java:27-30`） | `@Idempotent` 用 Redis `setIfAbsent`（SET NX EX）抢占，false 即重复请求抛错；业务异常时按注解决定删 key 放行重试 [18] | 是「请求级防重」而非「响应回放」：轻量但 Redis 失效或 key 过期后就没了兜底，必须配数据库唯一约束；注释引美团 GTIS 思路 |
| open-ai-canvas | `backend/internal/model/models_canvas_sync.go:25-31`（仓储 `backend/internal/repository/canvas_mutation_receipts.go:26-32`） | 画布变更回执 `(user_id, canvas_id, mutation_id)` 唯一索引；`TryCreate` 用 `OnConflict DoNothing` 插入并以 `RowsAffected == 1` 判首次 [19] | 回执让客户端重试可观察；注释写明 mutation 本身幂等靠「重放相同值是无操作」——回执只是恢复提示不是真相源 |
| open-ai-canvas | `backend/internal/repository/finance.go:28-45` | 奖励发放：同一个 `db.Transaction` 里先 `OnConflict DoNothing` 建账户，再按 `reference_key` 唯一键插入账务分录；`RowsAffected == 0` 就回查账户、返回「未发放」，否则才给账户加钱 [19] | 没有单独的幂等表，账务分录本身就是幂等记录，与业务更新同事务；同事务内先 DO NOTHING 再按影响行数分支，是第 4 节单事务写法的 PostgreSQL 变体 |
| nakama | `server/core_authenticate.go:1294`（唯一键 `migrate/sql/20180103142001_initial_schema.sql:71`） | 好友边导入 `INSERT ... ON CONFLICT (source_id, destination_id) DO NOTHING` 配 `UNIQUE (source_id, destination_id)` [20] | 双向好友导入并发安全：唯一键定义与冲突目标列序一致；导入批内逐行容错（单条失败继续） |

## 面试追问

- MySQL 与 PG 的 upsert 差异？→ 冲突目标（任意唯一键 vs 指定仲裁索引）、影响行数语义（1/2/0 vs 不可区分）、`VALUES()` 弃用与行别名、RR 下的 next-key 锁与死锁面 [2][4][6]
- `INSERT IGNORE` 和 `ON CONFLICT DO NOTHING` 差在哪？→ IGNORE 连无效值调整、分区失配一起吞，语义不可控；后者只针对声明的冲突目标 [1][6]
- 幂等键服务端怎么存？400/409/422 各对应什么？→ 唯一主键 + 状态机 + 指纹；400 缺键、409 处理中、422 同键不同 payload [11]

## 来源

- [1] [doc] MySQL 8.0 Reference Manual — INSERT Statement（IGNORE 修饰符语义：忽略可忽略错误、重复键丢弃、无效值调整、分区失配静默）。https://dev.mysql.com/doc/refman/8.0/en/insert.html
- [2] [doc] MySQL 8.0 Reference Manual — INSERT ... ON DUPLICATE KEY UPDATE Statement。冲突任意唯一键、影响行数 1/2/0 与 CLIENT_FOUND_ROWS、LAST_INSERT_ID 行为、VALUES() 自 8.0.20 弃用与 8.0.19 起的行别名、IGNORE 与多唯一键的组合警告。https://dev.mysql.com/doc/refman/8.0/en/insert-on-duplicate.html
- [3] [doc] MySQL 8.0 C API — mysql_affected_rows()。UPDATE 默认按实际改变行数、CLIENT_FOUND_ROWS 按 WHERE 匹配行数、ODKU 每行 1/2/0。https://dev.mysql.com/doc/c-api/8.0/en/mysql-affected-rows.html
- [4] [doc] MySQL 8.0 Reference Manual — Locks Set by Different SQL Statements。ODKU 重复键取排他锁（主键记录锁/唯一键 next-key 锁）、并发 INSERT 的三会话死锁案例。https://dev.mysql.com/doc/refman/8.0/en/innodb-locks-set.html
- [5] [doc] MySQL 8.0 Server Error Reference。Error 1062 ER_DUP_ENTRY（SQLSTATE 23000）。https://dev.mysql.com/doc/mysql-errors/8.0/en/server-error-reference.html
- [6] [doc] PostgreSQL 官方文档 — INSERT（ON CONFLICT clause）。unique index inference 与 ON CONSTRAINT、DO NOTHING 可省略目标、DO UPDATE 原子性（UPSERT）、excluded 表、deterministic 约束与 cardinality violation。https://www.postgresql.org/docs/current/sql-insert.html
- [7] [doc] PostgreSQL 官方文档 — Constraints（5.5.3 Unique Constraints）。默认两个 NULL 不相等、NULLS NOT DISTINCT、部分唯一索引。https://www.postgresql.org/docs/current/ddl-constraints.html
- [8] [doc] PostgreSQL 15.0 Release Notes。新增 UNIQUE NULLS NOT DISTINCT。https://www.postgresql.org/docs/release/15.0/
- [9] [doc] PostgreSQL 19.0 Release Notes。新增 INSERT ... ON CONFLICT DO SELECT ... RETURNING（冲突行可返回、可选 FOR UPDATE/SHARE）。https://www.postgresql.org/docs/release/19.0/
- [10] [doc] PostgreSQL 官方文档 — Appendix A Error Codes。23505 unique_violation、40001 serialization_failure、40P01 deadlock_detected。https://www.postgresql.org/docs/current/errcodes-appendix.html
- [11] [doc] IETF — draft-ietf-httpapi-idempotency-key-header-09（Active Internet-Draft，尚未定稿）。键推荐 UUID、低熵键风险、指纹 MAY 与 422、处理中 409、缺键 400、过期策略 SHOULD 定义、实施者清单（Stripe/Adyen/Dwolla/Interledger/WorldPay/Yandex）。https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/
- [12] [doc] Stripe 官方文档 — Idempotent requests。键上限 255 字符、建议 UUID、避免敏感数据、v1 保存首次响应（含 500）、密钥至少 24 小时后清除、参数不一致报错、v2 的回放口径不同、校验失败与并发冲突不保存、仅 POST 接受幂等键。https://docs.stripe.com/api/idempotent_requests
- [13] [doc] Stripe 工程博客 — Designing robust and predictable APIs with idempotency（Brandur Leach，2017-02-22）。网络失败三分类、幂等键在重试中的三类行为、指数退避 + 抖动与 thundering herd。https://stripe.com/blog/idempotency
- [14] [oss] Snailclimb/JavaGuide，Apache-2.0，commit `2396368`。`docs/high-availability/idempotency.md`（幂等定义与赋值/累加更新、前端置灰不构成保证、唯一索引兜底、去重表同事务与分库分表限制、悲观/乐观锁、Token 机制 GETDEL/Lua、支付回调五步、验证五类）。https://github.com/Snailclimb/JavaGuide
- [15] [oss] jeequan/jeepay，LGPL-3.0，commit `e1ac908`。`docs/sql/init.sql:289`、`jeepay-service/src/main/java/com/jeequan/jeepay/service/impl/PayOrderService.java:138-147`。https://github.com/jeequan/jeepay
- [16] [oss] langgenius/dify，Apache-2.0 修改版（附加条件，见仓库 LICENSE），commit `c352bd2`。`api/models/external_agent.py:83,90-91,100`。https://github.com/langgenius/dify
- [17] [oss] shlinkio/shlink，MIT，commit `80599b8`。`module/Core/src/Visit/Listener/ShortUrlVisitsCountTracker.php:78-96,120`、`module/Core/migrations/Version20240306132518.php:59`。https://github.com/shlinkio/shlink
- [18] [oss] YunaiV/ruoyi-vue-pro，MIT，commit `5fdb85d`。`yudao-framework/yudao-spring-boot-starter-protection/src/main/java/cn/iocoder/yudao/framework/idempotent/core/aop/IdempotentAspect.java:40-64`、`yudao-framework/yudao-spring-boot-starter-protection/src/main/java/cn/iocoder/yudao/framework/idempotent/core/redis/IdempotentRedisDAO.java:27-30`。https://github.com/YunaiV/ruoyi-vue-pro
- [19] [oss] ddcat-ai/open-ai-canvas，MIT，commit `037b5833`。`backend/internal/model/models_canvas_sync.go:25-31`、`backend/internal/repository/canvas_mutation_receipts.go:26-32`、`backend/internal/repository/finance.go:28-45`。https://github.com/ddcat-ai/open-ai-canvas
- [20] [oss] heroiclabs/nakama，Apache-2.0，commit `0425901`。`server/core_authenticate.go:1294`、`migrate/sql/20180103142001_initial_schema.sql:71`。https://github.com/heroiclabs/nakama
- [21] [doc] PostgreSQL 官方文档 — 3.4. Transactions：事务块内出错后进入中止状态，除 COMMIT 与 ROLLBACK 外的语句都被拒绝。https://www.postgresql.org/docs/current/tutorial-transactions.html
- [22] [exp] 本机 JDK 21.0.11：对着 Maven 缓存里的 spring-jdbc 与 spring-tx 6.2.11 的 jar 编译第 4 节 Java 骨架所在的完整类 `PaymentHandler`，编译通过；只做了编译，没有连接数据库运行。
- [23] [doc] MySQL Connector/J Developer Guide — 连接属性 `useAffectedRows`：默认 false，即连接带 `CLIENT_FOUND_ROWS`；设为 true 才不设该标志，`INSERT ... ON DUPLICATE KEY UPDATE` 才返回「实际改变」的更新数。https://dev.mysql.com/doc/connector-j/en/connector-j-connp-props-connection.html

## 延伸阅读

- Stripe 工程博客《Designing robust and predictable APIs with idempotency》（Brandur Leach）
- JavaGuide《接口幂等性设计详解》（Apache-2.0）
- 专栏《Java 业务开发常见错误 100 例》（刘欣）
