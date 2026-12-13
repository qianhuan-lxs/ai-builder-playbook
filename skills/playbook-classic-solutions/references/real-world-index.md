<!-- 本文件由 scripts/build-solutions-index.mjs 生成，不要手改；修改卡片后重新运行 -->

# 按项目查：真实项目怎么做

本文件汇总每张卡片「真实项目怎么做」一节的条目。读法：先在「项目 × 专题」里找到你关心的项目，再到对应小节看它在这个专题下的做法，点进卡片看完整的取舍与来源。「位置」列的 `路径:行号` 基于各卡片「来源」里声明的 commit。

判断：同一个问题在不同项目里的解法不同，差别通常来自规模、语言栈和团队历史；借之前先确认对方的约束在自己的场景里是否成立。

## 项目 × 专题

| 项目 | 出现在哪些专题 |
| --- | --- |
| bullmq | [分布式锁](redis/distributed-lock.md) |
| chatwoot | [索引设计](sql/index-design.md) |
| dify | [分布式锁](redis/distributed-lock.md)、[幂等写入与 upsert](sql/idempotent-writes-and-upsert.md) |
| ghost | [缓存穿透、击穿与雪崩](redis/cache-penetration-breakdown-avalanche.md) |
| immich | [索引设计](sql/index-design.md) |
| jeepay | [分布式锁](redis/distributed-lock.md)、[幂等写入与 upsert](sql/idempotent-writes-and-upsert.md)、[索引设计](sql/index-design.md)、[锁与死锁](sql/locks-and-deadlocks.md) |
| JetCache | [缓存穿透、击穿与雪崩](redis/cache-penetration-breakdown-avalanche.md) |
| killbill | [索引设计](sql/index-design.md) |
| litellm | [缓存穿透、击穿与雪崩](redis/cache-penetration-breakdown-avalanche.md)、[分布式锁](redis/distributed-lock.md)、[索引设计](sql/index-design.md)、[锁与死锁](sql/locks-and-deadlocks.md) |
| mall | [缓存穿透、击穿与雪崩](redis/cache-penetration-breakdown-avalanche.md) |
| matomo | [索引设计](sql/index-design.md) |
| nakama | [幂等写入与 upsert](sql/idempotent-writes-and-upsert.md)、[锁与死锁](sql/locks-and-deadlocks.md) |
| open-ai-canvas | [缓存穿透、击穿与雪崩](redis/cache-penetration-breakdown-avalanche.md)、[分布式锁](redis/distributed-lock.md)、[幂等写入与 upsert](sql/idempotent-writes-and-upsert.md)、[索引设计](sql/index-design.md)、[锁与死锁](sql/locks-and-deadlocks.md) |
| redisson | [缓存穿透、击穿与雪崩](redis/cache-penetration-breakdown-avalanche.md) |
| resilience4j | [缓存穿透、击穿与雪崩](redis/cache-penetration-breakdown-avalanche.md) |
| ruoyi-vue-pro | [缓存穿透、击穿与雪崩](redis/cache-penetration-breakdown-avalanche.md)、[分布式锁](redis/distributed-lock.md)、[幂等写入与 upsert](sql/idempotent-writes-and-upsert.md)、[锁与死锁](sql/locks-and-deadlocks.md) |
| saleor | [锁与死锁](sql/locks-and-deadlocks.md) |
| ShedLock | [分布式锁](redis/distributed-lock.md) |
| shlink | [幂等写入与 upsert](sql/idempotent-writes-and-upsert.md)、[索引设计](sql/index-design.md) |
| zulip | [缓存穿透、击穿与雪崩](redis/cache-penetration-breakdown-avalanche.md)、[索引设计](sql/index-design.md)、[锁与死锁](sql/locks-and-deadlocks.md) |

## bullmq

| 专题 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| [分布式锁](redis/distributed-lock.md) | `src/commands/releaseLock-1.lua:15-19`、`src/commands/extendLocks-1.lua:31-45` | job 锁 `GET == token` 才 `DEL`；批量续期逐个比对 token [11] | 框架把「续期失败/锁易主」显式建模成 stalled 集合并移回队列——锁失效要有可恢复路径，不能只有静默失败 |

## chatwoot

| 专题 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| [索引设计](sql/index-design.md) | `app/finders/notification_finder.rb:17-24`、`app/finders/notification_finder.rb:69-75`（查询）；`db/migrate/20250805160307_add_notifications_performance_index.rb:5-9`（索引） | 未读计数走 `user_id + account_id + read_at IS NULL (+ snoozed_until IS NULL)`；联合索引把 NULL 谓词列排进键序 `(user_id, account_id, snoozed_until, read_at)`，迁移注释直接写明服务的查询模式 | 用 `algorithm: :concurrently` 在线建。判断：迁移注释写「服务哪条查询」是低成本评审习惯，AI 生成的迁移很少带 [29] |
| [索引设计](sql/index-design.md) | `db/migrate/20261009094528_create_copilot_runs.rb:69-74`（索引） | 恢复任务只关心 queued/running 两态：`index_copilot_runs_claimable ON status WHERE status IN ('queued','running')`；注释写明「表会一直增长」所以只索引活跃行 | 部分索引体积与写放大只随活跃行增长；谓词枚举值写死在迁移里，照搬前确认值域稳定 [29] |

## dify

| 专题 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| [分布式锁](redis/distributed-lock.md) | `api/services/credentials/redis_refresh_lock.py:17-19,42-74` | OAuth 凭据刷新租约：租约 60s、等待 30s、每 20s 续租；续租失败置 lost 标志给业务感知 | 三参数对齐：续租间隔小于租约一半；finally 停线程、join、释放——可续租锁的完整生命周期模板 |
| [幂等写入与 upsert](sql/idempotent-writes-and-upsert.md) | `api/models/external_agent.py:83,90-91,100` | 外部代理操作 `(tenant_id, actor_id, kind, idempotency_key)` 唯一约束；模型上还存 `fingerprint` 列；调用记录按 `(tenant_id, request_key)` 唯一 [18] | 幂等键带租户作用域、指纹落库——与 IETF/Stripe 的设计同构 [12][13] |

## ghost

| 专题 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| [缓存穿透、击穿与雪崩](redis/cache-penetration-breakdown-avalanche.md) | `ghost/core/server/services/automations/scheduler-poll-time.ts:34-38` | 用 `fnv1a32(siteIdentifier) % 窗口` 给每个站点算出确定性偏移，把 15 分钟轮询错开到窗口内不同时刻 | 「错峰」落地为确定性 hash 而非随机数：重启后偏移不变，天然幂等；TTL 打散同理可按 key hash 出偏移 |
| [缓存穿透、击穿与雪崩](redis/cache-penetration-breakdown-avalanche.md) | `ghost/core/server/adapters/lib/redis/AdapterCacheRedis.ts:360-388`、`:393-417` | 命中且剩余 TTL 低于 `refreshAheadFactor` 比例时返回旧值并触发后台刷新（集合去重）；真 miss 时把并发请求合并到同一个 Promise 上，只执行一次回源 | 逻辑过期的工程化变体（提前刷新而非过期后刷新）；合并用进程内 Promise 表，多实例仍各回源一次 |

## immich

| 专题 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| [索引设计](sql/index-design.md) | `server/src/repositories/asset.repository.ts:546-553`（查询）；`server/src/schema/migrations/1795654396198-AssetOriginalPathByteOrder.ts:4-8`（索引） | 等值定位 `libraryId + originalPath` 后要取 id/status 等 5 列，PG `INCLUDE` 挂成非键载荷列实现 index-only scan [21][22]；同一迁移把首列从低选择性的 originalPath 反转为 libraryId，并把列改成 `COLLATE "C"` | 列序反转 + INCLUDE + collation 三件事一次迁移做完；INCLUDE 增加写放大 [24]，是读路径换来的，照搬前确认查询确实取这批列 [31] |
| [索引设计](sql/index-design.md) | `server/src/schema/tables/tag.table.ts:17`、`server/src/schema/tables/tag.table.ts:22-28`（索引） | tag 表 userId 外键声明 `index: false`，注释 `[userId, value] makes this redundant`——唯一索引 `(userId, value)` 的最左前缀已覆盖按 userId 查询 | 「外键列必须有索引」的完备形态是「有查询路径可达的索引」，不一定是单列索引；给每个 FK 默认建单列索引是常见浪费 [31] |

## jeepay

| 专题 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| [分布式锁](redis/distributed-lock.md) | `jeepay-service/src/main/java/com/jeequan/jeepay/service/mapper/PayOrderMapper.xml:86-96` | 退款金额累加不用分布式锁，一条守卫条件 UPDATE：`WHERE state = 2 AND refund_amount + 本次 <= amount AND refund_state IN (0,1)` | 条件不满足影响行数为 0，并发/重复退款天然被数据库拒掉——正确性场景优先让数据库仲裁 |
| [幂等写入与 upsert](sql/idempotent-writes-and-upsert.md) | `docs/sql/init.sql:289`（查询 `jeepay-service/src/main/java/com/jeequan/jeepay/service/impl/PayOrderService.java:138-147`） | 支付订单表上有 `UNIQUE KEY Uni_MchNo_MchOrderNo (mch_no, mch_order_no)`；按商户单号查订单时，条件恰好就是这两列 [17] | 把「商户号 + 商户单号」当业务唯一键：同一商户的同一单号插不进第二行，幂等由唯一键兜底，没有单独的幂等表 |
| [索引设计](sql/index-design.md) | `jeepay-service/src/main/java/com/jeequan/jeepay/service/impl/PayOrderService.java:137-147`（查询）；`docs/sql/init.sql:288-290`（索引） | 支付订单表 `UNIQUE KEY Uni_MchNo_MchOrderNo (mch_no, mch_order_no)` 承担商户单号幂等；`queryMchOrder` 的查询列序与唯一键列序完全对齐 | 唯一索引既是约束又是查询路径，一石二鸟；项目用 `Uni_` 前缀（soar 建议 `uk_`，规则 STA.003 [25]）。判断：先想清楚唯一键的列序服务哪类查询再定 [33] |
| [锁与死锁](sql/locks-and-deadlocks.md) | `jeepay-service/src/main/java/com/jeequan/jeepay/service/impl/PayOrderService.java:76-86` | 支付订单状态迁移全部用 `WHERE state = STATE_ING` 条件更新，返回布尔表示是否迁移成功 | 状态机幂等：渠道回调重放只会命中一次；无锁、无死锁面 [4] |

## JetCache

| 专题 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| [缓存穿透、击穿与雪崩](redis/cache-penetration-breakdown-avalanche.md) | `jetcache-anno-api/src/main/java/com/alicp/jetcache/anno/Cached.java:114-118`、`jetcache-core/src/main/java/com/alicp/jetcache/AbstractCache.java:141-149` | `@Cached` 的 `cacheNullValue` 开关决定 loader 返回 null 是否写缓存（默认 false），`needUpdate` 里 `loadedValue == null && !cacheNullWhenLoaderReturnNull` 直接跳过写入 | 空值缓存做成显式开关而不是默认行为，让业务自己承担 null 的短窗不一致；照搬前确认业务能接受 |
| [缓存穿透、击穿与雪崩](redis/cache-penetration-breakdown-avalanche.md) | `jetcache-core/src/main/java/com/alicp/jetcache/AbstractCache.java:177-182`、`:188-245`（注解入口 `jetcache-anno-api/src/main/java/com/alicp/jetcache/anno/CachePenetrationProtect.java:15-19`） | `penetrationProtect` 开启后同一 key 只有一个线程回源（`computeIfAbsent(lockKey)` + `CountDownLatch`），其余线程 `await`；`penetrationProtectTimeout` 到点就自己查库 | 进程内互斥只解决单实例：多实例下数据库并发 = 实例数，跨实例要另配分布式锁 |
| [缓存穿透、击穿与雪崩](redis/cache-penetration-breakdown-avalanche.md) | `jetcache-core/src/main/java/com/alicp/jetcache/RefreshCache.java:111-130`、`:214-219` | `@CacheRefresh` 按 `refresh` 间隔 `scheduleWithFixedDelay` 主动刷新热点 key（空闲即停）；刷新经 `tryLockAndRun` 拿分布式锁，未抢到的多级缓存延后 `0.2 * refreshMillis` 从远端同步到本地 | 「热点不过期 + 定时刷新」与「分布式锁内回源」的成品组合；刷新间隔与锁超时都要按回源耗时配 |

## killbill

| 专题 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| [索引设计](sql/index-design.md) | `invoice/src/main/resources/org/killbill/billing/invoice/ddl.sql:79-84`（索引） | invoice_items 的 subscription_id/invoice_id/account_id/linked_item_id 四个引用列各建单列索引，另有 `(tenant_record_id, account_record_id)` 租户前缀复合索引 | 外键列无索引时父表删除/更新会全扫子表，MySQL 不自动补二级索引，DDL 手工建；照搬前确认这些方向真有查询 [35] |

## litellm

| 专题 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| [缓存穿透、击穿与雪崩](redis/cache-penetration-breakdown-avalanche.md) | `litellm/proxy/db/spend_counter_reseed.py:347-351`、`:356-363` | 每个计数器一把进程内 `asyncio.Lock`（有界 LRU 注册表），拿锁后先重读缓存再查库；数据库读到 0 也回填缓存，用 `SET NX` 跨 pod 只种一次 | 锁内重校验防「等锁期间别人已完成回源」；「为 0 也缓存」防零值反复穿库——零值与缺失值必须可区分 |
| [分布式锁](redis/distributed-lock.md) | `litellm/proxy/db/db_transaction_queue/pod_lock_manager.py:37-42,86-94,134-135` | cron 任务锁：`SET NX EX`（value 用 pod_id）+ compare-and-delete Lua | 注释明说 Lua 是防 TOCTOU 下旧 owner 删掉新 owner 的锁；value 存 pod_id 便于排查是谁持有；默认 TTL 60s，长任务显式传 ttl |
| [索引设计](sql/index-design.md) | `litellm/proxy-extras/litellm_proxy_extras/request_log_indexes.py:1-9`、`litellm/proxy-extras/litellm_proxy_extras/request_log_indexes.py:65-87`（索引） | Prisma 声明不了 WHERE 谓词，受限用户查询的部分索引（`("user_id") WHERE blocked OR budget_id IS NOT NULL ...`）由自建 DDL 清单接管，索引名与 Prisma 推导名对齐避免重建；启动时检测同列序重复索引并给出 DROP 语句（`litellm/proxy-extras/litellm_proxy_extras/request_log_indexes.py:340-361`） | DDL 以 `SET lock_timeout = 200ms` 有界等待执行（`litellm/proxy-extras/litellm_proxy_extras/request_log_indexes.py:90`、`litellm/proxy-extras/litellm_proxy_extras/request_log_indexes.py:235-258`），等不到锁就留给下次——宁可延迟建索引也不长时间挡写。判断：ORM 表达力不够时，「自建清单 + 命名对齐」比散落的手写迁移好维护 [36] |
| [锁与死锁](sql/locks-and-deadlocks.md) | `litellm/proxy-extras/litellm_proxy_extras/migration_lock.py:99-104` | 多副本迁移协调用 `pg_try_advisory_xact_lock`，拿不到直接放弃而非排队 | 迁移类低频操作「试一次就放弃」比排队稳；不能包事务的场景用会话级 `pg_try_advisory_lock`（`:213-228`） [7] |
| [锁与死锁](sql/locks-and-deadlocks.md) | `litellm/proxy-extras/litellm_proxy_extras/request_log_indexes.py:235-258` | 跑 DDL 前设 `lock_timeout = 200ms`，LockNotAvailable 就带抖动指数退避重试至多 10 次，结束恢复 0（常量见 `:90-93`） | 把「DDL 长时间拖住写入」变成「最多拖 200ms，让路后重试」；这是高峰期改表的安全姿势 [7] |

## mall

| 专题 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| [缓存穿透、击穿与雪崩](redis/cache-penetration-breakdown-avalanche.md) | `mall-security/src/main/java/com/macro/mall/security/aspect/RedisCacheAspect.java:31-48` | 切面包住所有 `*CacheService` 方法，Redis 抛异常只记日志、返回 null；加了 `@CacheException` 注解的方法（如验证码）才向上抛 | 缓存挂了不阻断主流程是「降级优先」；代价是缓存故障被吞掉，必须配命中率与异常监控兜底 |
| [缓存穿透、击穿与雪崩](redis/cache-penetration-breakdown-avalanche.md) | `mall-portal/src/main/java/com/macro/mall/portal/service/impl/UmsMemberServiceImpl.java:57-70`、`:135-136` | 读：先查缓存，miss 查库回填（带 TTL）；写：先更新库，紧接删缓存（`updateByPrimaryKeySelective` + `delMember`） | Cache Aside 先库后删；写路径删缓存意味着空值标记也会被一并清掉——这是空值缓存不挡新数据的正确配套 |

## matomo

| 专题 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| [索引设计](sql/index-design.md) | `core/Tracker/Model.php:528-535`（查询）；`core/Db/Schema/Mysql.php:218-220`（索引） | 访客识别三套「等值 + 时间窗」查询对应三条联合索引：`(idsite, config_id, visit_last_action_time)`、`(idsite, visit_last_action_time)`、`(idsite, idvisitor, visit_last_action_time DESC)`——等值列在前、时间列收尾，第三条显式 DESC | 高频写入的统计表只为识别路径建索引；照搬前确认自己查询的等值列集合 [30] |

## nakama

| 专题 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| [幂等写入与 upsert](sql/idempotent-writes-and-upsert.md) | `server/core_authenticate.go:1294`（唯一键 `migrate/sql/20180103142001_initial_schema.sql:71`） | 好友边导入 `INSERT ... ON CONFLICT (source_id, destination_id) DO NOTHING` 配 `UNIQUE (source_id, destination_id)` [22] | 双向好友导入并发安全：唯一键定义与冲突目标列序一致；导入批内逐行容错（单条失败继续） |
| [锁与死锁](sql/locks-and-deadlocks.md) | `server/db.go:315-345` | 事务执行器把 SQLSTATE 类 40 当可重试错误，回滚后整事务重跑、封顶 5 次；CockroachDB 走 retry savepoint（`:347-350`） | 只对数据库冲突错误重试且必须有上限；配合幂等设计才敢默认重试 [2] |
| [锁与死锁](sql/locks-and-deadlocks.md) | `server/core_wallet.go:117-131` | 批量钱包更新先一条 `SELECT ... FOR UPDATE`（id 为 ANY 数组）锁全部钱包行再统一算 | 集中加锁缩短窗口；批量键顺序由调用方保证，配合上面的重试兜底 [2] |

## open-ai-canvas

| 专题 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| [缓存穿透、击穿与雪崩](redis/cache-penetration-breakdown-avalanche.md) | `backend/internal/platform/read_cache.go:46-53`、`:63-76`、`:103-106` | 进程内有界读缓存：miss 后建带 `ready` channel 的条目，后续请求等在同一 channel；同时回源数有上限，超了返回 busy；回源失败的条目按 1 秒短 TTL 缓存 | 进程内合并等待者 + 有界并发回源，防 singleflight 变成无界队列；「失败短冷却」是空值缓存思路在错误路径上的变体，固定短 TTL 未加抖动 [20] |
| [缓存穿透、击穿与雪崩](redis/cache-penetration-breakdown-avalanche.md) | `backend/internal/platform/coordination.go:301-327`、`backend/internal/platform/runtime_policy.go:207-208` | Redis 熔断器：失败计数 `INCR canvas:circuit:failures:{渠道}`（60s 过期），达阈值（默认 5）就 `SET canvas:circuit:open:{渠道} 1 EX openDuration`（默认 60s），调用前先查 open key | 熔断状态放 Redis 而不是进程内存，多实例共享同一个断路器；阈值与环境变量都显式配置，不写死兜底 [20] |
| [分布式锁](redis/distributed-lock.md) | `backend/internal/repository/repository_tasks.go:60-108` | 任务领取：PostgreSQL 用 `FOR UPDATE SKIP LOCKED` 锁行领取，SQLite 用带同样 status/租约条件的 UPDATE 并检查 `RowsAffected` | 注释写明「任务领取以数据库租约为真相」；没引入 Redis 锁，把互斥交给行锁与条件更新 |
| [分布式锁](redis/distributed-lock.md) | `backend/internal/app/task_worker.go:126,149-162,422-429` | 任务租约 45 秒、每 15 秒续一次；续租 context 用 `WithoutCancel` 不继承执行超时 | 注释记录实测教训：父 context 到点取消会把续租请求误判成租约失效，任务被其它 worker 重跑——「实测一次上游调用被重跑成三次」 |
| [幂等写入与 upsert](sql/idempotent-writes-and-upsert.md) | `backend/internal/model/models_canvas_sync.go:25-31`（仓储 `backend/internal/repository/canvas_mutation_receipts.go:26-32`） | 画布变更回执 `(user_id, canvas_id, mutation_id)` 唯一索引；`TryCreate` 用 `OnConflict DoNothing` 插入并以 `RowsAffected == 1` 判首次 [21] | 回执让客户端重试可观察；注释写明 mutation 本身幂等靠「重放相同值是无操作」——回执只是恢复提示不是真相源 |
| [幂等写入与 upsert](sql/idempotent-writes-and-upsert.md) | `backend/internal/repository/finance.go:28-45` | 奖励发放：同一个 `db.Transaction` 里先 `OnConflict DoNothing` 建账户，再按 `reference_key` 唯一键插入账务分录；`RowsAffected == 0` 就回查账户、返回「未发放」，否则才给账户加钱 [21] | 没有单独的幂等表，账务分录本身就是幂等记录，与业务更新同事务；同事务内先 DO NOTHING 再按影响行数分支，正是 4.2 节的 PostgreSQL 写法 |
| [索引设计](sql/index-design.md) | `backend/internal/repository/analytics.go:135-141`（查询）；`backend/internal/model/models_channel.go:154,160,191`（索引） | 模型可用性面板按 `request_kind='create'`、`status IN (...)` 等值过滤后按 `created_at desc` 取 limit；gorm tag 组出 `idx_api_logs_kind_status_created (request_kind, status, created_at)`，等值列 priority 1/2 在前、时间列 priority 3 收尾 | 同表还并行存在多组「状态+时间」联合索引，用前缀复用一顶多，代价是日志表每行写多个索引；照搬前确认自己的高频查询带固定等值前缀 [28] |
| [索引设计](sql/index-design.md) | `backend/internal/repository/drama_settings_presets.go:12`（查询）；`backend/internal/model/models_drama.go:89-97`（索引） | 列表查询 `WHERE user_id = ? ORDER BY updated_at DESC, id DESC`；索引 `(user_id, updated_at DESC)` 的排序列显式 `sort:desc`，与查询方向一致 | 依赖 MySQL 8.0 降序索引 [4]；8.0 之前 `DESC` 被忽略只能倒序扫描，照搬前确认库版本 [28] |
| [索引设计](sql/index-design.md) | `backend/internal/repository/canvas_mutation_receipts.go:20-31`（查询）；`backend/internal/model/models_canvas_sync.go:25-30`（索引） | 画布变更回执以 `(user_id, canvas_id, mutation_id)` 唯一索引定义「同一 mutation 只处理一次」，写入用 `ON CONFLICT ... DO NOTHING`，按受影响行数判重放 | 唯一索引承担幂等规则，应用层先查只是优化不是屏障（详见 `references/sql/write-path-correctness.md`）[28] |
| [锁与死锁](sql/locks-and-deadlocks.md) | `backend/internal/repository/repository_tasks.go:59-69` | 任务领取用 `FOR UPDATE SKIP LOCKED`，仅 PostgreSQL 方言启用；SQLite 降级为条件更新回查（`:79-81`） | 多实例 worker 抢任务不排队；SKIP LOCKED 只用于队列语义，非队列路径不照搬 [1] |
| [锁与死锁](sql/locks-and-deadlocks.md) | `backend/internal/repository/team_wallet.go:193-200` | 团队积分划转前把两个账户 ID 排序后逐个 `FOR UPDATE` | 锁顺序写在代码注释里（同类约定还有 `backend/internal/repository/cloud_agent.go:403-404`、`backend/internal/repository/finance.go:183`），没有设计文档——约定必须让每个新写路径都能看见 [1] |
| [锁与死锁](sql/locks-and-deadlocks.md) | `backend/internal/repository/team_wallet.go:204-211` | 已持行锁仍用 `WHERE available_microcredits >= ?` 条件更新扣款，按 RowsAffected 判定 | 双保险：行锁防并发，条件更新兜底余额不足；照搬前确认表有 version 或等价的防覆盖手段 |
| [锁与死锁](sql/locks-and-deadlocks.md) | `backend/internal/repository/upload_reservations.go:15-24` | 存储配额用 `pg_advisory_xact_lock(hashtext(?)::bigint)`；SQLite 用 `UPDATE ... WHERE 1=0` 抢写锁等效 | 事务级咨询锁随事务自动释放，无泄漏面；无咨询锁的引擎需要等效的写锁手段 |
| [锁与死锁](sql/locks-and-deadlocks.md) | `backend/internal/database/postgres_connection.go:15-17` | 默认给每个物理连接设 `idle_in_transaction_session_timeout=5min`（DSN 显式配置优先，见 `:31-38`） | 防「卡住的 idle in transaction 长期持锁」；全局默认值要保守，业务真有长事务时在 DSN 里显式放宽 [1] |

## redisson

| 专题 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| [缓存穿透、击穿与雪崩](redis/cache-penetration-breakdown-avalanche.md) | `redisson/src/main/java/org/redisson/RedissonBloomFilter.java:79-87`、`:377-402` | `tryInit(expectedInsertions, falseProbability)` 按公式算位数与哈希次数，经 Lua 原子写入 config（已存在则拒绝重建） | 客户端自实现布隆过滤器的参数推导参考；注意它不是 `BF.*` 原生命令，容量规划公式两者一致 [6] |

## resilience4j

| 专题 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| [缓存穿透、击穿与雪崩](redis/cache-penetration-breakdown-avalanche.md) | `resilience4j-circuitbreaker/src/main/java/io/github/resilience4j/circuitbreaker/CircuitBreakerConfig.java:43-48`、`resilience4j-ratelimiter/src/main/java/io/github/resilience4j/ratelimiter/RateLimiterConfig.java:152-154` | 断路器默认：失败率 50%、OPEN 等待 60s、HALF_OPEN 放行 10 次、最少 100 次调用、计数窗口 100；限流器默认 50 许可 / 500ns、等令牌 5s | 默认值按大流量设计：`minimumNumberOfCalls = 100` 意味着小流量系统几乎永远到不了熔断条件，接入前必须改 |

## ruoyi-vue-pro

| 专题 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| [缓存穿透、击穿与雪崩](redis/cache-penetration-breakdown-avalanche.md) | `yudao-framework/yudao-spring-boot-starter-mybatis/src/main/java/cn/iocoder/yudao/framework/mybatis/config/YudaoMybatisAutoConfiguration.java:47-51` | SQL 解析器前加 Caffeine 进程内缓存：`maximumSize(1024)` + `expireAfterWrite(5s)`，给高频 SQL 解析挡重复计算 | 短 TTL 本地缓存是「挡重复计算」的最低成本形态；5 秒陈旧对解析结果无业务风险，换有业务语义的数据要重估 [19] |
| [缓存穿透、击穿与雪崩](redis/cache-penetration-breakdown-avalanche.md) | `script/sentinel/src/main/resources/sentinel/demo-degrade-rules.json:1-11`、`script/sentinel/src/main/java/cn/iocoder/yudao/module/infra/sentineldemo/controller/admin/DemoSentinelController.java:43-54`、`:70-73` | Sentinel 熔断规则：10s 统计窗口内至少 3 次请求、RT 超 200ms 的慢调用占比超 0.5 时熔断 10s；`@SentinelResource(blockHandler=...)` 对 `DegradeException` 返回 503、限流返回 429 | 注意这是 `script/sentinel/` 下的示例工程，主框架未接入熔断；引用它的规则形态可以，当作生产配置不行 [19] |
| [分布式锁](redis/distributed-lock.md) | `yudao-module-pay/src/main/java/cn/iocoder/yudao/module/pay/dal/redis/wallet/PayWalletLockRedisDAO.java:24-36` | 钱包操作统一 `getLock` + `lock(120s)` + finally `unlock()` | 按业务 ID 粒度加锁、显式传 leaseTime 不依赖看门狗；锁内调 DB 更新，模板代码可直接抄 |
| [分布式锁](redis/distributed-lock.md) | `yudao-module-im/src/main/java/cn/iocoder/yudao/module/im/dal/redis/rtc/ImRtcCallLockRedisDAO.java:31-35,62-77` | `tryLock(5s, 30s)`：拿不到抛「通话忙」；unlock 前 `isHeldByCurrentThread()` 判断 | 注释写明「业务超过 leaseTime 时锁已自动释放，不再抛 IllegalMonitorStateException」——把 leaseTime 当业务最坏耗时的兜底来配 |
| [幂等写入与 upsert](sql/idempotent-writes-and-upsert.md) | `yudao-framework/yudao-spring-boot-starter-protection/src/main/java/cn/iocoder/yudao/framework/idempotent/core/aop/IdempotentAspect.java:40-64`（DAO `yudao-framework/yudao-spring-boot-starter-protection/src/main/java/cn/iocoder/yudao/framework/idempotent/core/redis/IdempotentRedisDAO.java:27-30`） | `@Idempotent` 用 Redis `setIfAbsent`（SET NX EX）抢占，false 即重复请求抛错；业务异常时按注解决定删 key 放行重试 [20] | 是「请求级防重」而非「响应回放」：轻量但 Redis 失效或 key 过期后就没了兜底，必须配数据库唯一约束；注释引美团 GTIS 思路 |
| [锁与死锁](sql/locks-and-deadlocks.md) | `yudao-module-pay/src/main/java/cn/iocoder/yudao/module/pay/dal/mysql/wallet/PayWalletMapper.java:53-60` | 钱包扣款与冻结用 `SET balance = balance - ? WHERE balance >= ?` 条件更新，注释自标「cas 逻辑」 | 不加显式锁、无死锁面；失败语义就是返回 0 行映射为余额不足 [3] |
| [锁与死锁](sql/locks-and-deadlocks.md) | `yudao-module-wms/src/main/java/cn/iocoder/yudao/module/wms/service/inventory/WmsInventoryServiceImpl.java:138-142` | 批量变更库存：先建缺失行，再一次 `selectListByIdsForUpdate` 锁全部库存行，内存校验后批量覆盖 | FOR UPDATE 统一收在框架层注入器里防散写；IN 集合未显式排序，照搬前确认键冲突频率 [3] |

## saleor

| 专题 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| [锁与死锁](sql/locks-and-deadlocks.md) | `saleor/checkout/lock_objects.py:6-11` | 结账车与行项目统一 `order_by("pk").select_for_update(of=["self"])` 加锁 | 主键排序无歧义；`of=["self"]` 避免把 join 进来的行一起锁住 [6] |

## ShedLock

| 专题 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| [分布式锁](redis/distributed-lock.md) | `providers/redis/shedlock-support-redis/src/main/java/net/javacrumbs/shedlock/provider/redis/support/InternalRedisLockProvider.java:47-61,72-83,104-114` | 加锁 `SET NX PX`；解锁与续期用比对 value 的 Lua（`delLuaScript`、`updLuaScript`） | 框架级样板：value 是「时间@主机:UUID」保证每次加锁唯一；照搬前确认 `safeUpdate` 开着——关掉时 `deleteLock` 直接删 key，会误删别人的锁 |

## shlink

| 专题 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| [幂等写入与 upsert](sql/idempotent-writes-and-upsert.md) | `module/Core/src/Visit/Listener/ShortUrlVisitsCountTracker.php:78-96,118-140`（槽位 `:120`，唯一键迁移 `module/Core/migrations/Version20240306132518.php:59`） | 访问计数：MySQL `ON DUPLICATE KEY UPDATE count = count + 1`，PG `ON CONFLICT (...) DO UPDATE SET count = count + 1`；槽位唯一键 `UQ_slot_per_short_url` | 随机槽位（1-100）分散写热点；无 upsert 语义的平台退化成 `forUpdate()` 读后写——方言差异要有降级路径 |
| [索引设计](sql/index-design.md) | `module/Core/src/Visit/Listener/ShortUrlVisitsCountTracker.php:90-98`（查询）；`module/Core/migrations/Version20240306132518.php:53-59`（索引） | 短链计数用 `(short_url_id, potential_bot, slot_id)` 唯一索引 + `ON CONFLICT ... DO UPDATE SET count = count + 1`（MySQL 分支 `ON DUPLICATE KEY UPDATE`，同文件 78-85 行）；slot 由 `random()*100` 打散同一短链的写热点 | 用唯一键把计数原子化，写并发靠 100 个槽位摊薄；读侧要聚合 100 行——写热点与读放大的交换 [34] |

## zulip

| 专题 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| [缓存穿透、击穿与雪崩](redis/cache-penetration-breakdown-avalanche.md) | `zerver/lib/cache.py:886-954`、`:552` | `read_through_cache`：miss 时用 memcached `add()` 写入 30 秒 sentinel 占位抢回源权（`CACHE_FILL_SENTINEL_TIMEOUT = 30`），抢到者查库后用 `cas` 提交——期间有 writer 删除过该 key 则提交原子失败；抢不到的调用者直接查库、不写缓存 | mark-then-fill 同时防击穿（合并回源）与防旧值回写；抢不到者绕过缓存直查库是有意取舍：保读可用而非严格互斥 [15] |
| [索引设计](sql/index-design.md) | `zerver/models/messages.py:681-690`（查询）；`zerver/models/messages.py:585-651`（索引） | UserMessage 大表按位掩码 flags 建 8 个 `condition=Q(...)` 部分索引（mentioned/unread/is_private/推送等），键列固定 `(user_profile, message)`，由谓词裁剪行集；查询处注释写明用哪个索引 | 未读/提及行只占少数，部分索引远小于全量索引；代价是每个谓词一个索引，且查询谓词必须能蕴含索引谓词才被计划器采用 [18][24][32] |
| [索引设计](sql/index-design.md) | `zerver/lib/users.py:257-272`（查询）；`zerver/models/users.py:742-755`（索引） | 跨 realm bot 邮箱大小写不敏感匹配用 `upper(email::text)`，模型层建 `Upper("email")` 表达式索引与 `Upper(F("email"))` 唯一约束，表达式与查询逐字一致 | 表达式索引必须逐字匹配 [3][24]；顺序是让索引适配既有查询习惯，而不是让所有查询改写法 [32] |
| [锁与死锁](sql/locks-and-deadlocks.md) | `zerver/models/messages.py:658-677` | 批量改消息标记的统一入口按 `message_id` 排序取 `FOR UPDATE`，docstring 全文解释防死锁动机 | 全仓库强制走同一入口保证顺序；排序键选了查询能命中的索引列 [5] |
