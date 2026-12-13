# 幂等写入与 upsert：唯一约束兜底是最后一道防线，幂等记录必须和业务写入同事务

> 解决什么问题：超时重试、消息重复投递、定时任务重叠、用户重复点击造成的重复写入——哪些写天然幂等、哪些不是，怎么在 SQL 层与服务端把重复写挡住。
> 何时读：设计创建/扣减/回调类写接口；评审 AI 生成的 upsert SQL；排查「重复数据」「重复入账」事故；准备幂等键与 upsert 语义类面试题。
> 核对时的版本：MySQL 8.0 参考手册（INSERT、ON DUPLICATE KEY UPDATE、INSERT IGNORE、mysql_affected_rows、SQL 语句加锁、AUTO_INCREMENT、错误码）、PostgreSQL 官方文档（INSERT 的 ON CONFLICT、唯一约束与 NULLS NOT DISTINCT、错误码；`ON CONFLICT DO SELECT` 自 PG 19）、IETF draft-ietf-httpapi-idempotency-key-header-09、Stripe Idempotent requests 文档与工程博客。
> 状态：定稿

## 1. 先判断规模

- **判断：先按「操作可重放吗、重复的代价多大」分级** [15]：
  - **天然幂等，什么都不用做**：赋值更新（`UPDATE ... SET status = 'PAID' WHERE ...`）、PUT 整体替换、追加型插入配唯一键。累加更新（`SET balance = balance - 100`）与带自增主键的插入天然不幂等，必须加机制 [15]。
  - **内部写路径**：数据库唯一约束兜底是必做项——它是并发下唯一可靠的仲裁，应用层 `if exists` 判断挡不住并发（见「常见坑」第 1 条）。更新类的重复用状态机条件更新挡。方法论的骨架是「唯一标识 → 处理完留记录 → 收到请求先判断」三点 [16]。
  - **对外写 API**：请求级幂等（幂等键 + 响应存储），Stripe/IETF 模式 [12][13]。
  - **进程间去重令牌**（Redis `SET NX` 抢占）：轻量但挡不住互斥窗口外的重放，属 Redis 翼「幂等键与去重」专题。
- **重复请求从哪来** [15]：客户端/网关超时重试、消息队列至少一次投递、定时任务在上一轮未结束时再次触发、用户重复点击；响应慢会放大这一切。前端按钮置灰只能降低概率，不是幂等保证 [15]。
- **为什么必须服务端做**：超时后客户端不知道服务端是否已执行。Stripe 把网络失败分成三类——连接失败（请求未到达，重试安全）、执行中途失败（结果未知，靠服务端幂等恢复）、响应失败（已成功但客户端没收到，重试必须返回相同结果）[14]。第三类决定了「幂等不只是防重复执行，还要存储并回放首次响应」。
- **一条 SQL 的幂等不等于整个操作的幂等**：单句 upsert 自身可重放，但「扣款 + upsert 流水」两步不是幂等操作——重放会重复扣款。操作级幂等靠「幂等记录 + 与业务写入同事务 + 数据库唯一约束兜底」三层（判断；事务边界的写法见 `references/sql/write-path-correctness.md`）。

## 2. 方案对比

| 方案 | 正确性 | 并发下的行为 | 代价 | 适用场景 |
| --- | --- | --- | --- | --- |
| 唯一约束 + 捕获重复键 | 最强：数据库仲裁 | 冲突报错（MySQL 1062 / PG 23505）[6][11] | 一次索引写 | 一切创建型操作的兜底层 [15] |
| `ON CONFLICT DO NOTHING`（PG） | 强 | 冲突静默跳过，影响行数 0 | 同上 | 追加型流水、消息/事件去重 |
| upsert：`ON CONFLICT DO UPDATE`（PG） | 强：原子 insert-or-update，官方明确「高并发下也保证两种结果之一」[7] | 原子 | 同上 | 计数、配置、get-or-create |
| upsert：`ON DUPLICATE KEY UPDATE`（MySQL） | 强：原子；但 RR 下重复键取 next-key 锁，多会话并发有死锁面 [2][4] | 原子 | 同上 | 同上（MySQL 侧） |
| `INSERT IGNORE`（MySQL） | 弱：吞掉的不止重复键，无效值会被调整后插入 [1] | 冲突静默丢弃 | 同上 | 只在明确接受静默丢错时用 |
| 版本号乐观锁 | 强：条件更新 + 冲突重试 | 失败按策略处理（返回冲突/有限重试/查最终状态）[15] | 一次读 + 条件写 | 热点更新；写法见 `references/sql/write-path-correctness.md` |
| 状态机条件更新 | 强：影响行数判定迁移成功 | 后到者影响行数 0，天然防重放 | 条件写 | 状态流转（UNPAID→PAID）[15] |
| 请求级幂等（幂等键 + 响应存储） | 强：唯一键仲裁 + 状态机 + 指纹校验 [12] | 占位靠唯一索引；处理中返回 409 [12] | 一行记录 + 主键读 | 对外写 API（Stripe/IETF 模式）[13] |
| Redis `SET NX` 去重令牌 | 中：缓存层挡重复，非真相源 | 原子 | 一次缓存写 | 高频入口前置去重；详见 Redis 翼「幂等键与去重」专题 |

**怎么选**（优先级自上而下，可叠加，高风险资金场景多层兜底）[15]：

1. 能用业务唯一键（订单号、流水号、消息 ID）识别重复的，先定义业务唯一键。
2. 数据库唯一索引兜底，不把缓存当真相源。
3. 状态流转用状态机条件更新防重复执行与状态回退。
4. 对外写 API 加幂等键 + 响应存储。
5. 需要串行化临界区时才考虑分布式锁（配合幂等判断，不是替代——见 `references/redis/distributed-lock.md`）。

## 3. 原理

1. **MySQL 与 PG 的 upsert 语义差异——冲突目标**：MySQL `ON DUPLICATE KEY UPDATE` 挂在「任何唯一键冲突」上（主键或任意二级唯一索引触发都算）[2]；PostgreSQL `ON CONFLICT` 通过 unique index inference 指定仲裁者——列集合恰好匹配某个唯一索引才生效，也可用 `ON CONFLICT ON CONSTRAINT` 显式命名；`DO NOTHING` 可省略冲突目标，`DO UPDATE` 必须指定 [7]。
2. **影响行数的含义**：MySQL 每行 1=插入、2=更新、0=值未变化；连接带 `CLIENT_FOUND_ROWS` 标志时 0 变 1（「匹配到」而不是「改了」）[2][3]。Java 的 MySQL Connector/J 默认 `useAffectedRows=false`，连上去就带着这个标志，所以默认配置下「值未变化」拿到的是 1；要严格按 1/2/0 判断，得在连接参数里设 `useAffectedRows=true` [25]。判断「这次是插入还是更新」就靠它；PG 的 affected rows 区分不了（`DO NOTHING` 为 0、其余为 1），要区分用 `RETURNING` 配合 `xmax = 0`（社区惯用技巧，非官方文档语义）或 PG 19 的 `ON CONFLICT DO SELECT ... RETURNING`（官方：冲突行也可返回并可选加锁）[10]。
3. **`VALUES()` 与新别名**：MySQL 的 `VALUES(col)` 指「若没有冲突本会插入的值」；自 8.0.20 起弃用，改用行别名（`INSERT ... VALUES (...) AS new ON DUPLICATE KEY UPDATE c = new.a`，8.0.19 起可用，还可加列别名）[2]。
4. **对自增主键的影响**：MySQL ODKU 插入或更新后 `LAST_INSERT_ID()` 返回该行 AUTO_INCREMENT 值 [2]；任何 INSERT-like 语句分配的自增值不能回滚也不回收，失败或回滚留下空洞 [5]——所以自增值不能当幂等依据，幂等键要选业务语义键。
5. **可重复读下的锁与死锁**：MySQL ODKU 与简单 INSERT 的区别是发生重复键错误时对目标行取**排他锁**（主键重复=记录锁，唯一键重复=next-key 锁）[4]；RR 下并发 INSERT 同一唯一键的三个会话会互相持共享锁再互等排他锁而死锁（官方文档给了完整案例）[4]。缓解：保持事务短小、多行插入按固定顺序、必要时降低隔离级别。
6. **`INSERT IGNORE` 忽略的不止重复键**：重复键行丢弃并只产生 warning；分区表找不到分区时静默失败；本该报错的数据转换被调整为「最接近的合法值」继续插入 [1]。把它当「只忽略重复键」用是常见事故来源。
7. **`ON CONFLICT` 的冲突目标与 `excluded`**：`DO UPDATE SET`/`WHERE` 里用表名引用现存行、用特殊表 `excluded` 引用「拟插入的行」[7]。另有一条官方约束：单条 `INSERT ... ON CONFLICT DO UPDATE` 不能影响同一行两次（拟插入行之间也不能互相冲突），否则报 cardinality violation [7]。
8. **唯一索引与 NULL**：默认「两个 NULL 不相等」，唯一约束的列里有 NULL 时可以插入任意多行 NULL [8]——把业务唯一键建在可空列上，约束会静默失效。PG 15 起 `UNIQUE NULLS NOT DISTINCT` 可把 NULL 视为相等 [8][9]；「只约束部分行」的需求（如软删除后允许重用）用部分唯一索引 `CREATE UNIQUE INDEX ... WHERE ...` [8]。
9. **幂等记录的状态机**：到达（唯一键占位）→ 处理中 → 成功（存响应快照）/失败（可重试）。请求重试时：已有成功 → 回放首次响应；仍在处理 → 让客户端稍后重试（IETF 建议 409）[12]；失败 → 重新执行。这是「占位先提交、业务后执行」的两阶段写法才需要的完整状态机；业务能放进数据库事务时用单事务写法，记录提交时就已经是终态（见第 13-15 条与 4.2 节）。IETF 还建议资源定义幂等键的过期策略并写进文档 [12]。
10. **请求体指纹**：IETF 规定资源 MAY 计算请求 payload 的指纹并与幂等键一起存储，用于识别「同一键换了 payload」；同键不同 payload 应报 422 [12]。Stripe 的做法一致：参数与首次请求不一致直接报错 [13]。
11. **幂等键的作用域与熵**：键至少在租户/业务范围内唯一，可带前缀（IETF 示例 `tenant-4821:1007`，但同时警告可预测键有被猜测的风险）；推荐 UUID（RFC 9562）这类高熵随机值；低熵键会让攻击者猜出并取走别人的幂等缓存响应 [12]。Stripe 建议 255 字符内、避免邮箱等敏感数据当键 [13]。
12. **哪些响应该被回放**：Stripe v1 在「端点执行开始后」才保存结果——参数校验失败、与并发请求冲突都不保存（可安全重试）；而一旦保存，重试返回首次响应，**包括 500 错误**。它的 v2 接口改了口径：重试不重复已成功的操作，失败或部分失败的工作尽量续跑到完成，返回更新后的响应 [13]。照抄时要想清楚「500 也回放」是否符合自己业务的「同一操作」语义。
13. **幂等记录必须与业务写入同一事务**：这是整个设计的支点。不同事务时两种坏形态：「记录已写、业务失败」——后续重试被误判为已处理，业务永远没做成；「业务已提交、记录没写」——重复执行。去重表与业务表同库同事务是前提；分库分表拆开后要考虑分布式事务或改设计 [15]。
14. **同事务写法下并发重复请求会怎样**：带唯一索引的表上，后到的 `INSERT` 可能被阻塞，要等并发事务结束 [7]——MySQL 的例子是会话一的插入未提交时会话二阻塞，会话一提交后会话二报 1062，会话一回滚则会话二插入成功 [4]。所以两个相同键的请求同时到达时只有一个能插入记录并执行业务，另一个等它结束后读到的就是完整结果（提交了）或者自己成为首个（对方回滚了）。`processing` 这个中间状态只在事务内部出现，提交时记录已经是终态。
15. **事务内报错不能「捕获后继续」**：PostgreSQL 里事务块内一条语句出错，整个事务进入中止状态，除 `COMMIT`/`ROLLBACK` 外的语句都被拒绝 [23]。所以重复键要在事务之外处理：让异常把事务回滚掉，再另起一条语句去读已有记录；想留在同一个事务里继续，得用保存点。
16. **消费端幂等**：按「消息可能重复投递」设计消费端，重复迟早会发生。消费端用消息 ID 建唯一索引，把「插去重记录」与业务更新放同一事务，重复消息插入冲突直接跳过。Outbox 与投递语义见 `references/scenarios/workflow-saga-outbox.md`，此处不复述。

## 4. 参考实现

以下 SQL 与代码为示例自拟。4.3 的 Java 用 JDK 21 对着 spring-jdbc 与 spring-tx 6.2.11 的 jar 编译通过，但没有可用的数据库，没有连库运行过；SQL 与 Go 未实跑，语句语义以官方文档为准 [1][2][7][24]。

### 4.1 幂等记录表

```sql
-- PostgreSQL
CREATE TABLE idempotency_request (
  idempotency_key     VARCHAR(255) PRIMARY KEY,  -- 客户端键；Stripe 上限 255 字符 [13]
  request_fingerprint CHAR(64)     NOT NULL,     -- 请求体 SHA-256；同键不同 payload → 422 [12]
  state               VARCHAR(16)  NOT NULL,     -- succeeded；processing / failed 是事务里或两阶段写法下的中间状态
  response_status     INT,                       -- 首次响应快照（Stripe v1 连 500 也回放 [13]）
  response_body       TEXT,
  created_at          TIMESTAMPTZ    NOT NULL DEFAULT now(),
  expires_at          TIMESTAMPTZ    NOT NULL      -- 保留多久是产品决定；Stripe v1 至少保留 24 小时 [13]
);
CREATE INDEX idx_idem_expiry ON idempotency_request (expires_at);  -- 定时清理用
```

```sql
-- MySQL
CREATE TABLE idempotency_request (
  idempotency_key     VARCHAR(255) NOT NULL,
  request_fingerprint CHAR(64)     NOT NULL,
  state               VARCHAR(16)  NOT NULL,
  response_status     INT          NULL,
  response_body       TEXT,
  created_at          TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  expires_at          TIMESTAMP(3) NOT NULL,
  PRIMARY KEY (idempotency_key),
  KEY idx_idem_expiry (expires_at)
) ENGINE=InnoDB;
```

### 4.2 单事务写法：占位、业务、回写一起提交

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

-- 重复请求：INSERT 报 MySQL 1062 [6] 或 PG 23505 [11]，事务回滚；在事务之外读出首个结果
--   指纹一致 → 回放 response_status / response_body；指纹不一致 → 422 [12]
SELECT request_fingerprint, response_status, response_body
  FROM idempotency_request WHERE idempotency_key = :key;
```

PostgreSQL 可以不靠报错：把 `INSERT` 换成 `ON CONFLICT (idempotency_key) DO NOTHING`，影响行数 0 就是重复，同一个事务里接着读 [7]——open-ai-canvas 的账务发放就是这么写的 [21]。MySQL 没有对应的写法，别用 `INSERT IGNORE` 凑（它吞掉的不止重复键，见「原理」第 6 条），直接捕获 1062。

**什么时候才把占位拆到事务之外**：业务里有放不进数据库事务的外部调用（调第三方扣款、发消息）时，只能先提交一条 `processing` 记录再去执行。这种两阶段写法要自己补三件事，缺一样就会出现「常见坑」第 2 条的事故：业务失败后把记录改成 `failed`；给 `processing` 加超时回收，因为执行方崩溃后没人来改状态；处理中的重复请求返回 409 让客户端稍后再来 [12]。

### 4.3 Java（Spring：事务内占位，事务外回放）

```java
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.List;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.transaction.annotation.Transactional;

public class PaymentHandler {
    private static final RowMapper<SavedResponse> SAVED = (rs, i) ->
            new SavedResponse(rs.getString("request_fingerprint"), rs.getInt("response_status"), rs.getString("response_body"));

    private final JdbcTemplate jdbc;
    private final PaymentHandler self;  // 事务注解要经过代理才生效，内部调用走 self

    public PaymentHandler(JdbcTemplate jdbc, PaymentHandler self) {
        this.jdbc = jdbc;
        this.self = self;
    }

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

    private Response replay(String idemKey, String fingerprint) {
        List<SavedResponse> rows = jdbc.query("SELECT request_fingerprint, response_status, response_body "
                + "FROM idempotency_request WHERE idempotency_key = ?", SAVED, idemKey);
        if (rows.isEmpty()) { throw new IllegalStateException("读不到幂等记录：多半是业务写入自己的唯一键冲突"); }
        SavedResponse first = rows.get(0);
        if (!fingerprint.equals(first.fingerprint())) { throw new UnprocessableEntity(); }  // 422
        return new Response(first.status(), first.body());
    }

    private Response doBusiness(Request body) { return new Response(200, "{}"); }

    private static String sha256Hex(byte[] raw) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(raw));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    public record Request(byte[] raw) {}
    public record Response(int status, String body) {}
    private record SavedResponse(String fingerprint, int status, String body) {}
    static class UnprocessableEntity extends RuntimeException {}
}
```

`DuplicateKeyException` 是 Spring 把 MySQL 1062、PG 23505 翻译后的异常；它从 `handleFirst` 抛出时事务已经回滚，所以 `replay` 里读到的一定是别的事务提交过的记录。业务自身的唯一键冲突也会走到这条路径，那时读不到幂等记录，直接报错即可。

### 4.4 Go（按错误码判断）

```go
package idempotency

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"github.com/go-sql-driver/mysql"
	"github.com/jackc/pgx/v5/pgconn"
)

const (
	insertRequest = `INSERT INTO idempotency_request (idempotency_key, request_fingerprint, state, expires_at)
VALUES (?, ?, 'processing', ?)`
	markSucceeded = `UPDATE idempotency_request SET state = 'succeeded', response_status = ?, response_body = ?
WHERE idempotency_key = ?`
	selectRequest = `SELECT request_fingerprint, response_status, response_body
FROM idempotency_request WHERE idempotency_key = ?`
)

// Response 业务结果；status 与 body 在首次执行后原样回放给重复请求。
type Response struct {
	status int
	body   string
}

// ErrKeyReusedWithDifferentPayload 对应 422：同一个幂等键换了请求体。
var ErrKeyReusedWithDifferentPayload = errors.New("idempotency key reused with a different payload")

// Handle 首次请求在同一个事务里完成「占位 + 业务 + 回写」；遇到重复键就回滚，在事务之外回放首个结果。
// business 拿到的 tx 与幂等记录是同一个事务，业务写入要用它来执行。
func Handle(ctx context.Context, db *sql.DB, idemKey, fingerprint string,
	business func(ctx context.Context, tx *sql.Tx) (Response, error)) (Response, error) {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return Response{}, err
	}
	defer tx.Rollback() // Commit 成功之后是空操作

	if _, err := tx.ExecContext(ctx, insertRequest, idemKey, fingerprint, time.Now().Add(24*time.Hour)); err != nil {
		if isDuplicate(err) {
			return replay(ctx, db, idemKey, fingerprint) // 用连接池里的另一条连接读；本事务随后由 defer 回滚
		}
		return Response{}, err
	}
	result, err := business(ctx, tx)
	if err != nil {
		return Response{}, err
	}
	if _, err := tx.ExecContext(ctx, markSucceeded, result.status, result.body, idemKey); err != nil {
		return Response{}, err
	}
	return result, tx.Commit()
}

func replay(ctx context.Context, db *sql.DB, idemKey, fingerprint string) (Response, error) {
	var savedFingerprint string
	var saved Response
	err := db.QueryRowContext(ctx, selectRequest, idemKey).Scan(&savedFingerprint, &saved.status, &saved.body)
	if err != nil {
		return Response{}, err // 读不到记录时原样返回 sql.ErrNoRows，由调用方按新请求重试
	}
	if savedFingerprint != fingerprint {
		return Response{}, ErrKeyReusedWithDifferentPayload
	}
	return saved, nil
}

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

### 4.5 计数与配置的 upsert（影响行数处理）

```sql
-- MySQL：每行影响行数 1=新槽位插入 / 2=累加更新（0 仅在值未变时出现）[2][3]
INSERT INTO visit_counts (short_url_id, slot_id, cnt) VALUES (:shortUrlId, RAND() * 100, 1)
ON DUPLICATE KEY UPDATE cnt = cnt + 1;

-- PG：指定冲突目标（唯一键 (short_url_id, slot_id)）；更新右侧用表名前缀取现存值 [7]
INSERT INTO visit_counts (short_url_id, slot_id, cnt) VALUES (:shortUrlId, random() * 100, 1)
ON CONFLICT (short_url_id, slot_id) DO UPDATE SET cnt = visit_counts.cnt + 1;
```

槽位随机化是热点的写法：把「一个 URL 一行」拆成 100 个槽位分摊写竞争 [19]。

### 4.6 消费端去重表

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

## 5. 真实项目怎么做

| 项目 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| jeepay | `docs/sql/init.sql:289`（查询 `jeepay-service/src/main/java/com/jeequan/jeepay/service/impl/PayOrderService.java:138-147`） | 支付订单表上有 `UNIQUE KEY Uni_MchNo_MchOrderNo (mch_no, mch_order_no)`；按商户单号查订单时，条件恰好就是这两列 [17] | 把「商户号 + 商户单号」当业务唯一键：同一商户的同一单号插不进第二行，幂等由唯一键兜底，没有单独的幂等表 |
| dify | `api/models/external_agent.py:83,90-91,100` | 外部代理操作 `(tenant_id, actor_id, kind, idempotency_key)` 唯一约束；模型上还存 `fingerprint` 列；调用记录按 `(tenant_id, request_key)` 唯一 [18] | 幂等键带租户作用域、指纹落库——与 IETF/Stripe 的设计同构 [12][13] |
| shlink | `module/Core/src/Visit/Listener/ShortUrlVisitsCountTracker.php:78-96,118-140`（槽位 `:120`，唯一键迁移 `module/Core/migrations/Version20240306132518.php:59`） | 访问计数：MySQL `ON DUPLICATE KEY UPDATE count = count + 1`，PG `ON CONFLICT (...) DO UPDATE SET count = count + 1`；槽位唯一键 `UQ_slot_per_short_url` | 随机槽位（1-100）分散写热点；无 upsert 语义的平台退化成 `forUpdate()` 读后写——方言差异要有降级路径 |
| ruoyi-vue-pro | `yudao-framework/yudao-spring-boot-starter-protection/src/main/java/cn/iocoder/yudao/framework/idempotent/core/aop/IdempotentAspect.java:40-64`（DAO `yudao-framework/yudao-spring-boot-starter-protection/src/main/java/cn/iocoder/yudao/framework/idempotent/core/redis/IdempotentRedisDAO.java:27-30`） | `@Idempotent` 用 Redis `setIfAbsent`（SET NX EX）抢占，false 即重复请求抛错；业务异常时按注解决定删 key 放行重试 [20] | 是「请求级防重」而非「响应回放」：轻量但 Redis 失效或 key 过期后就没了兜底，必须配数据库唯一约束；注释引美团 GTIS 思路 |
| open-ai-canvas | `backend/internal/model/models_canvas_sync.go:25-31`（仓储 `backend/internal/repository/canvas_mutation_receipts.go:26-32`） | 画布变更回执 `(user_id, canvas_id, mutation_id)` 唯一索引；`TryCreate` 用 `OnConflict DoNothing` 插入并以 `RowsAffected == 1` 判首次 [21] | 回执让客户端重试可观察；注释写明 mutation 本身幂等靠「重放相同值是无操作」——回执只是恢复提示不是真相源 |
| open-ai-canvas | `backend/internal/repository/finance.go:28-45` | 奖励发放：同一个 `db.Transaction` 里先 `OnConflict DoNothing` 建账户，再按 `reference_key` 唯一键插入账务分录；`RowsAffected == 0` 就回查账户、返回「未发放」，否则才给账户加钱 [21] | 没有单独的幂等表，账务分录本身就是幂等记录，与业务更新同事务；同事务内先 DO NOTHING 再按影响行数分支，正是 4.2 节的 PostgreSQL 写法 |
| nakama | `server/core_authenticate.go:1294`（唯一键 `migrate/sql/20180103142001_initial_schema.sql:71`） | 好友边导入 `INSERT ... ON CONFLICT (source_id, destination_id) DO NOTHING` 配 `UNIQUE (source_id, destination_id)` [22] | 双向好友导入并发安全：唯一键定义与冲突目标列序一致；导入批内逐行容错（单条失败继续） |

## 6. 常见坑

**AI 最常写错的**

1. **现象**：单发请求没问题，压测下同一业务键插出两行。
   **根因**：「先 SELECT 判断再 INSERT」是 check-then-act，并发下两个请求同时 miss 同时插。
   **修法**：唯一索引 + 冲突处理。错：`SELECT count(*) FROM t WHERE biz_no = ?` 后 `INSERT`；对：直接 `INSERT` 捕获 1062/23505，或 `INSERT ... ON CONFLICT DO NOTHING` 后按影响行数判断。
2. **现象**：重复请求被拦住，但业务没做成，且永远无法重试。
   **根因**：幂等记录插入与业务写入不在同一事务——记录先提交、业务回滚。
   **修法**：同一个 `@Transactional`/`BeginTx`：业务成功、结果回写、记录落库要么都提交要么都回滚（见「原理」第 13 条）。
3. **现象**：upsert 之后不知道这行是新建的还是更新的，后续逻辑算错。
   **根因**：把 upsert 当普通 INSERT 用，没读影响行数。
   **修法**：MySQL 读影响行数（1=插入、2=更新、0=未变化；JDBC 默认连接带着 `CLIENT_FOUND_ROWS`，Connector/J 要显式设 `useAffectedRows=true` 才拿得到 0）[2][3][25]；PG 用 `RETURNING` 配 `xmax = 0`（社区技巧）或 PG 19 的 `DO SELECT ... RETURNING` [10]。
4. **现象**：`INSERT IGNORE` 之后脏数据出现（字段被改成默认值），或分区表数据悄悄丢。
   **根因**：IGNORE 忽略所有可忽略错误，无效值被调整后继续插入 [1]。
   **修法**：明确语义：要忽略重复键就 `ON CONFLICT (col) DO NOTHING`（PG）或捕获 1062；MySQL 侧真要用 IGNORE 时只接受「这批数据全合法」的前提并监控 warning 数。
5. **现象**：同一幂等键换了请求体仍返回第一次的响应。
   **根因**：只存键不存指纹。
   **修法**：存请求体 SHA-256 指纹，比对不一致返回 422 [12]；Stripe 同样对参数不一致报错 [13]。
6. **现象**：幂等表无限膨胀，拖慢主键与清理。
   **根因**：没有保留时长与清理任务。
   **修法**：`expires_at` 建索引 + 定时清理；Stripe v1 至少保留 24 小时、过期后同键视为新请求 [13]——TTL 是产品决策，别拍脑袋。
7. **现象**：并发重复请求都读到「处理中」，随后各自往下执行。
   **根因**：状态检查在应用层，占位不在数据库仲裁。
   **修法**：占位必须插表，而且和业务写入同一个事务：并发的重复请求会阻塞在唯一索引上，等首个事务结束后读它的结果（见「原理」第 14 条）。只有业务放不进事务、改用两阶段写法时，才需要对处理中的请求返回 409 [12]。不要靠分布式锁串行（锁见 `references/redis/distributed-lock.md`，它挡不住互斥窗口外的重放）。
8. **现象**：上游修好了幂等，下游账还是重复了。
   **根因**：重试一个不幂等的下游调用（外部扣款、第三方发券）。
   **修法**：把幂等键透传给下游；下游不支持的，先落「意图记录 + 唯一约束」，成功前不重复发起。
9. **现象**：唯一索引在但重复数据还是插进去了。
   **根因**：唯一索引建在可空列上——默认两个 NULL 不相等，约束对 NULL 行无效 [8]。
   **修法**：列加 NOT NULL；或 PG 15+ 用 `UNIQUE NULLS NOT DISTINCT` [8][9]；「软删除后允许重用」用部分唯一索引 `WHERE deleted_at IS NULL` [8]。
10. **现象**：消息队列至少一次投递，同一事件被消费两次。
    **根因**：消费端没有去重记录。
    **修法**：消息 ID（或业务流水号）唯一索引，插记录与业务更新同事务，冲突即跳过（见 4.6）。
11. **现象**：幂等键用了邮箱、手机号或时间戳，用户重试或撞键时返回了别人的结果。
    **根因**：低熵可预测键能被猜测，Stripe 明确建议避免敏感数据当键 [13]，IETF 警告低熵键的数据泄露面 [12]。
    **修法**：客户端生成 UUID 级随机键 [12]，服务端校验键格式与作用域。

**线上最常出事的**

1. **现象**：支付回调重复入账/重复发货。
   **根因**：回调没有唯一键兜底，状态机也没挡回退。
   **修法**：第三方交易流水号建唯一索引 + 只有合法状态流转（如 UNPAID→PAID）才更新 + 回调记录、资金流水、订单状态同事务；重复回调直接返回成功以免对方无限重试 [15]。
2. **现象**：MySQL 在 RR 下并发 upsert 时不时死锁，批量导入偶发整批回滚。
   **根因**：重复键触发 next-key 锁，多会话共享锁互等排他锁 [4]。
   **修法**：事务短小、多行按固定顺序插入、热点行收敛到单会话写（分槽）；死锁按普通失败重试整个事务。
3. **现象**：`INSERT IGNORE` 把非法数值悄悄变成边界值入库。
   **根因**：IGNORE 对数据转换错误是「调整为最接近的值」而不是报错 [1]。
   **修法**：改用显式冲突处理；告警 warning 计数。
4. **现象**：幂等表暴涨拖垮主键；或清得太勤，客户端的第三次重试被当成新请求执行。
   **根因**：保留时长是产品语义不是技术细节 [13]。
   **修法**：与调用方约定 TTL（Stripe v1 至少 24 小时）并写进文档 [12][13]，清理任务用 `expires_at` 索引分批删。
5. **现象**：分库分表后重复请求又出现了。
   **根因**：去重表与业务表不在同一物理库，同事务保证不了 [15]。
   **修法**：把去重表放在业务主库、以业务键分片；或改用「业务状态 + 条件更新」等无跨表事务需求的方案。
6. **现象**：超时重试风暴把下游打垮，重复副作用成倍放大。
   **根因**：客户端无退避无抖动地重试非幂等操作 [14]。
   **修法**：指数退避 + 随机抖动 + 幂等键三件套一起上 [14]；服务端限流是最后闸门（见 `references/redis/rate-limiting.md`）。

## 7. 怎么验证

以下命令与语句未实跑，错误码与语义依据官方文档 [6][7][11]。

**两个会话并发插入同一业务键**（两个 `mysql`/`psql` 会话）：

```sql
-- 会话 A
BEGIN;
INSERT INTO t_order (biz_no, amount) VALUES ('B001', 100);

-- 会话 B（A 未提交前执行）
BEGIN;
INSERT INTO t_order (biz_no, amount) VALUES ('B001', 100);
-- MySQL：阻塞，A 提交后返回 ERROR 1062 (23000) Duplicate entry 'B001'
-- PG：   阻塞，A 提交后返回 ERROR  duplicate key value violates unique constraint (SQLSTATE 23505)
COMMIT/ROLLBACK;   -- 两边各按业务语义收尾
```

**同一幂等键并发请求**：写一个带幂等键的创建接口，用 20 个并发 `curl -X POST -H "Idempotency-Key: demo-key" ...` 同时打；断言：恰好 1 个请求创建成功、其余返回 409 或与首个一致的响应；`SELECT count(*) FROM idempotency_request WHERE idempotency_key = 'demo-key'` 等于 1；业务表对应记录等于 1；随后换一个请求体带同一 key 再发一次，断言收到 422 [12]。

**查历史重复数据**：

```sql
SELECT biz_no, count(*) AS c FROM t_order GROUP BY biz_no HAVING c > 1 ORDER BY c DESC LIMIT 50;
-- 消费类表：按消息 ID
SELECT message_id, count(*) FROM consumed_message GROUP BY message_id HAVING count(*) > 1;
```

**该监控的指标**：1062 / 23505 错误率（突然上升通常意味着上游重试风暴或唯一键缺失）；幂等表行数与 `expires_at` 已过期未清理的存量；`processing` 状态停留超过阈值（业务卡死的信号）；响应回放命中率（过高说明客户端重试严重）；同键不同指纹的 422 数（客户端误用的信号）。

## 8. 什么时候不该这么做

- 天然幂等的操作（赋值更新、PUT 覆盖、追加配唯一键）：建好唯一约束即可，请求级幂等表是负收益。
- 只读接口：GET/DELETE 天然幂等，Stripe 明确不建议再发幂等键 [13]。
- 允许重复的低价值写入（浏览计数、埋点）：用 upsert 分槽聚合，别为每条请求存幂等记录；更高频的写入场景见「高并发写入」专题。
- 单一入口、有完整唯一约束兜底的内部工具：响应存储 + 指纹那套省掉，只留数据库兜底。
- 需要跨服务最终一致性的事件分发：幂等记录只解决消费端，发送端要用 Outbox（见 `references/scenarios/workflow-saga-outbox.md`）。

## 面试追问

- 幂等的三层设计？→ 客户端带唯一键（协议）→ 服务端幂等记录 + 响应存储 → 数据库唯一约束兜底；三层缺一层就有对应的事故形态（见「先判断规模」「原理」第 9、13 条）[12][15]
- MySQL 与 PG 的 upsert 差异？→ 冲突目标（任意唯一键 vs 仲裁索引）、影响行数语义（1/2/0 vs 不可区分）、`VALUES()` 弃用与行别名、RR 下的 next-key 锁与死锁面（见「原理」第 1-5 条）[2][4][7]
- `INSERT IGNORE` 和 `ON CONFLICT DO NOTHING` 差在哪？→ IGNORE 连无效值调整、分区失配一起吞，语义不可控；后者只针对声明的冲突目标（见「原理」第 6 条）[1][7]
- 幂等键服务端怎么存？400/409/422 各对应什么？→ 唯一主键 + 状态机 + 指纹；400 缺键、409 处理中、422 同键不同 payload（见「原理」第 9-10 条）[12]
- 消费端幂等怎么做？→ 消息 ID 唯一索引 + 与业务更新同事务；重复消息插入冲突直接跳过（见 4.6）[15]

## 来源

- [1] [doc] MySQL 8.0 Reference Manual — INSERT Statement（IGNORE 修饰符语义：忽略可忽略错误、重复键丢弃、无效值调整、分区失配静默）。https://dev.mysql.com/doc/refman/8.0/en/insert.html
- [2] [doc] MySQL 8.0 Reference Manual — INSERT ... ON DUPLICATE KEY UPDATE Statement。冲突任意唯一键、影响行数 1/2/0 与 CLIENT_FOUND_ROWS、LAST_INSERT_ID 行为、VALUES() 自 8.0.20 弃用与 8.0.19 起的行别名、IGNORE 与多唯一键的组合警告。https://dev.mysql.com/doc/refman/8.0/en/insert-on-duplicate.html
- [3] [doc] MySQL 8.0 C API — mysql_affected_rows()。UPDATE 默认按实际改变行数、CLIENT_FOUND_ROWS 按 WHERE 匹配行数、ODKU 每行 1/2/0。https://dev.mysql.com/doc/c-api/8.0/en/mysql-affected-rows.html
- [4] [doc] MySQL 8.0 Reference Manual — Locks Set by Different SQL Statements。ODKU 重复键取排他锁（主键记录锁/唯一键 next-key 锁）、并发 INSERT 的三会话死锁案例。https://dev.mysql.com/doc/refman/8.0/en/innodb-locks-set.html
- [5] [doc] MySQL 8.0 Reference Manual — InnoDB AUTO_INCREMENT Handling。自增值不可回滚、不回收、可能留洞。https://dev.mysql.com/doc/refman/8.0/en/innodb-auto-increment-handling.html
- [6] [doc] MySQL 8.0 Server Error Reference。Error 1062 ER_DUP_ENTRY（SQLSTATE 23000）。https://dev.mysql.com/doc/mysql-errors/8.0/en/server-error-reference.html
- [7] [doc] PostgreSQL 官方文档 — INSERT（ON CONFLICT clause）。unique index inference 与 ON CONSTRAINT、DO NOTHING 可省略目标、DO UPDATE 原子性（UPSERT）、excluded 表、deterministic 约束与 cardinality violation。https://www.postgresql.org/docs/current/sql-insert.html
- [8] [doc] PostgreSQL 官方文档 — Constraints（5.5.3 Unique Constraints）。默认两个 NULL 不相等、NULLS NOT DISTINCT、部分唯一索引。https://www.postgresql.org/docs/current/ddl-constraints.html
- [9] [doc] PostgreSQL 15.0 Release Notes。新增 UNIQUE NULLS NOT DISTINCT。https://www.postgresql.org/docs/release/15.0/
- [10] [doc] PostgreSQL 19.0 Release Notes。新增 INSERT ... ON CONFLICT DO SELECT ... RETURNING（冲突行可返回、可选 FOR UPDATE/SHARE）。https://www.postgresql.org/docs/release/19.0/
- [11] [doc] PostgreSQL 官方文档 — Appendix A Error Codes。23505 unique_violation、40001 serialization_failure、40P01 deadlock_detected。https://www.postgresql.org/docs/current/errcodes-appendix.html
- [12] [doc] IETF — draft-ietf-httpapi-idempotency-key-header-09（Active Internet-Draft，尚未定稿）。键推荐 UUID、低熵键风险、指纹 MAY 与 422、处理中 409、缺键 400、过期策略 SHOULD 定义、实施者清单（Stripe/Adyen/Dwolla/Interledger/WorldPay/Yandex）。https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/
- [13] [doc] Stripe 官方文档 — Idempotent requests。键上限 255 字符、建议 UUID、避免敏感数据、v1 保存首次响应（含 500）、密钥至少 24 小时后清除、参数不一致报错、v2 的回放口径不同、校验失败与并发冲突不保存、仅 POST 接受幂等键。https://docs.stripe.com/api/idempotent_requests
- [14] [doc] Stripe 工程博客 — Designing robust and predictable APIs with idempotency（Brandur Leach，2017-02-22）。网络失败三分类、幂等键在重试中的三类行为、指数退避 + 抖动与 thundering herd。https://stripe.com/blog/idempotency
- [15] [oss] Snailclimb/JavaGuide，Apache-2.0，commit `2396368`。`docs/high-availability/idempotency.md`（幂等定义与赋值/累加更新、前端置灰不构成保证、唯一索引兜底、去重表同事务与分库分表限制、悲观/乐观锁、Token 机制 GETDEL/Lua、支付回调五步、验证五类）。https://github.com/Snailclimb/JavaGuide
- [16] [oss] doocs/advanced-java，CC BY-SA 4.0，commit `9ea42df`。`docs/distributed-system/distributed-system-idempotency.md`（「唯一标识 → 处理记录 → 判断是否处理过」三点式与支付流水示例）。https://github.com/doocs/advanced-java
- [17] [oss] jeequan/jeepay，LGPL-3.0，commit `e1ac908`。`docs/sql/init.sql:289`、`jeepay-service/src/main/java/com/jeequan/jeepay/service/impl/PayOrderService.java:138-147`。https://github.com/jeequan/jeepay
- [18] [oss] langgenius/dify，Apache-2.0 修改版（附加条件，见仓库 LICENSE），commit `c352bd2`。`api/models/external_agent.py:83,90-91,100`。https://github.com/langgenius/dify
- [19] [oss] shlinkio/shlink，MIT，commit `80599b8`。`module/Core/src/Visit/Listener/ShortUrlVisitsCountTracker.php:78-96,120`、`module/Core/migrations/Version20240306132518.php:59`。https://github.com/shlinkio/shlink
- [20] [oss] YunaiV/ruoyi-vue-pro，MIT，commit `5fdb85d`。`yudao-framework/yudao-spring-boot-starter-protection/src/main/java/cn/iocoder/yudao/framework/idempotent/core/aop/IdempotentAspect.java:40-64`、`yudao-framework/yudao-spring-boot-starter-protection/src/main/java/cn/iocoder/yudao/framework/idempotent/core/redis/IdempotentRedisDAO.java:27-30`。https://github.com/YunaiV/ruoyi-vue-pro
- [21] [oss] ddcat-ai/open-ai-canvas，MIT，commit `037b5833`。`backend/internal/model/models_canvas_sync.go:25-31`、`backend/internal/repository/canvas_mutation_receipts.go:26-32`、`backend/internal/repository/finance.go:28-45`。https://github.com/ddcat-ai/open-ai-canvas
- [22] [oss] heroiclabs/nakama，Apache-2.0，commit `0425901`。`server/core_authenticate.go:1294`、`migrate/sql/20180103142001_initial_schema.sql:71`。https://github.com/heroiclabs/nakama
- [23] [doc] PostgreSQL 官方文档 — 3.4. Transactions：事务块内出错后进入中止状态，除 COMMIT 与 ROLLBACK 外的语句都被拒绝。https://www.postgresql.org/docs/current/tutorial-transactions.html
- [24] [exp] 本机 JDK 21.0.11：对着 Maven 缓存里的 spring-jdbc 与 spring-tx 6.2.11 的 jar 编译 4.3 的 `PaymentHandler`，编译通过；只做了编译，没有连接数据库运行。
- [25] [doc] MySQL Connector/J Developer Guide — 连接属性 `useAffectedRows`：默认 false，即连接带 `CLIENT_FOUND_ROWS`；设为 true 才不设该标志，`INSERT ... ON DUPLICATE KEY UPDATE` 才返回「实际改变」的更新数。https://dev.mysql.com/doc/connector-j/en/connector-j-connp-props-connection.html

## 延伸阅读

- Stripe 工程博客《Designing robust and predictable APIs with idempotency》（Brandur Leach）
- JavaGuide《接口幂等性设计详解》（Apache-2.0）
- 专栏《Java 业务开发常见错误 100 例》（刘欣）
