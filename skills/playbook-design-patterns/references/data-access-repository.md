# 数据访问与仓储：形态跟着「谁消费、有几个真实实现」选，易错写法收口到全仓库唯一入口

> 解决什么问题：业务代码与持久化之间那一层的形态选择——查询逻辑放哪、通用基类放什么、事务谁开、易错写法怎么收口到唯一入口。
> 何时读：给新仓库定 mapper/repository 骨架；评审 AI 生成的「每表一个仓储接口」和万能基类；列表查询堆进 service 要收口；准备 Repository、Unit of Work 类面试题。
> 核对时的版本：ruoyi-vue-pro `5fdb85d`、killbill `66ad031`、open-ai-canvas `037b5833`、immich `a703878`、shlink `80599b8`、spring-cloud-gateway `50e1fc2`、chatwoot `c9204f1`、openmrs-core `9119330`、zulip `a33a3a5`。全部对照快照源码，未引官方文档。
> 状态：定稿

## 1. 先判断：用不用，用哪种

出现这些信号才值得设计这一层：同一张表的查询条件散进三个以上 service；列表的筛选、排序、分页在每个入口各拼一遍；「按当前状态更新」在各入口各写一条 UPDATE；创建人、更新时间这类审计字段每个写入口手填。

最土写法是 service 直接拿 DB 句柄拼查询。它疼在：同一张表的过滤条件复制多份，改口径要全局搜；换库、加缓存、加从库路由没有集中点；数据正确性的测试只能整体起服务。

| 变体 | 什么时候选 | 弱点 |
| --- | --- | --- |
| 一表一个 Mapper/模型，继承通用基类（MyBatis-Plus、Spring Data、ActiveRecord） | CRUD 为主，查询条件即拼即用 | 基类是公共垃圾场；跨表一致性没有归属 [1] |
| 手写 DAO：接口在业务侧，实现在持久化包（killbill、openmrs-core） | 接口是跨模块契约，或要替换实现 | 一个实体三层文件（DAO、模型、SQL），加字段动三处 [2][9] |
| 查询构造器直达，仓储薄封装（Kysely、jOOQ、GORM） | 查询表达力优先，团队读得懂 SQL 概念 | 业务代码与 SQL 概念零距离，换库成本集中爆发 [4] |
| 查询对象/规格：列表查询单独成类（Finder、Specification） | 列表页筛选、排序、分页组合爆炸 | 每个用例一个类，文件数涨 [7][5] |
| 端口加多实现：同一接口有内存实现与持久化实现 | 同一接口确有两个真实实现（配置存储、测试替身） | 只有一个实现时是空转的间接层 [6] |

判断：仓储什么时候是多余的间接层——只有 CRUD、无领域规则的表，为它手写「接口加实现」再转发给框架 mapper，每个「查一条改一条」都要穿两跳，成本纯负；ruoyi-vue-pro 全仓库一表一个 Mapper 直接继承 BaseMapperX，没有为每张表再包仓储接口 [1]。
判断：仓储该不该对用例暴露查询语言——可以，但必须是受控子集。shlink 把 Specification 当查询语言：spec 只表达过滤，投影、翻页、锁仍由仓储方法持有（`findOne` 的 spec 参数、`shortCodeIsInUseWithLock`）[5]；把全量 SQL 能力 JSON 化的「万能查询对象」是泄漏抽象，砍掉或回归直接查询。
判断：Unit of Work 的适用规模——只有一段代码确实要在同一事务里碰多个仓储时才值得。killbill 每次 DAO 调用都进 `transactionalSqlDao.execute(...)` 开一个 JDBI 事务，跨 SqlDao 共享会话靠 `become()` [2]；open-ai-canvas 反着做，仓储方法各自原子，跨仓储编排才在 app 层开 `repo.Transaction(...)` 并把事务句柄回传成同一个仓储 [3]。没有跨仓储写入的中小应用，一个事务方法就够。

## 2. AI 最常写错的

| 错写 | 改成 | 为什么 |
| --- | --- | --- |
| 每张表手写 `XxxRepository` 接口加实现，实现里转发给框架 mapper | 框架 Mapper 已是接口，直接继承通用基类；建自定义接口的前提是第二个真实实现或跨模块契约 | 只有一个实现时接口是空转；spring-cloud-gateway 建 `RouteDefinitionRepository` 是因为内存与 Redis 两个实现并存 [6] |
| 接口和实现放同一个包，谁都能 import | 端口放业务侧可见的位置，实现在持久化包 | openmrs-core 的 DAO 接口在 `api/src/main/java/org/openmrs/api/db/`，Hibernate 实现在其 `hibernate/` 子包 [9] |
| 通用基类堆业务查询（`selectOverdueOrders` 这类） | 基类只放与具体表无关的能力：分页、limitN、批量、方言特判 | `BaseMapperX.java` 511 行没有一个业务查询；业务查询在 `TradeOrderMapper.java` 自己身上 [1] |
| 列表筛选在 service 里 if 判断再拼 where | 收口成 IfPresent 条件链，空值不拼进 SQL | ruoyi 的 `LambdaQueryWrapperX.java:23-28` 让筛选一行一个条件、可组合、可复用 [1] |
| 事务贴在 controller，或仓储每个方法各开一个事务 | 单聚合原子性在仓储内部收口，跨仓储编排上提一层 | open-ai-canvas 的编排代码调 `repo.Transaction(fn)`，fn 拿到的仓储句柄已换成 tx [3] |
| 跨仓储共享连接靠给每个方法传 tx、Connection 参数 | 会话工厂回传同一句柄：killbill 的 `become()` 从同一个 Handle 挂出任意 SqlDao | javadoc 写明 "sharing the same database session"；手工传参在第三层调用就会漏传 [2] |
| 「按当前状态更新」在各 service 各写一条 UPDATE | 仓储上收口成一个默认方法，影响行数交给调用方 | ruoyi 的 `updateByIdAndStatus` 注释写明 0 行表示「订单不存在或状态已变化」[1] |
| 执行中的写路径不带持有者条件 | 共享守卫函数给每个写路径补条件 | open-ai-canvas 的 `taskLeaseWriter` 给全部执行中写入补「owner 且租约未过期」[3] |
| 创建人、创建时间在每个写入口手填 | 交给 ORM 钩子统一填，只填空值不覆盖显式赋值 | ruoyi 的 `DefaultDBFieldHandler` 从安全上下文取当前用户 [1]；openmrs-core 用 Hibernate `AuditableInterceptor` 在 insert/flush 时填 [9] |
| 加密字段在 service 加密后存、读出后解密 | 用 TypeHandler 在参数绑定与结果映射两层收口 | ruoyi 的 `EncryptTypeHandler` 对调用方透明，密钥走配置项 [1] |
| 分页返回裸 List，count 让调用方再查一次 | 分页形状收口成一个类型 | ruoyi 的 `selectPage` 统一返回 records 加 total 的 `PageResult`，pageSize 为 NONE 表示不分页查全部 [1]；shlink 拆成 `findList` 与 `countList` 两个方法 [5] |

## 3. 落地时必须回答的问题

| 问题 | 真实项目怎么选 | 取舍 |
| --- | --- | --- |
| 仓储粒度：一表一个、读写分开，还是不建接口 | shlink `ShortUrlListRepositoryInterface.php:11-19`：读写分开，列表仓储单独成接口，`findList` 加 `countList` [5] | 列表查询复杂（join、子查询计数）时读写各自演化 |
| 仓储粒度 | open-ai-canvas `backend/internal/repository/repository.go:36`：不建接口，一个 `Repository` struct 分 181 个文件、1200 多个方法按域分文件 [3][10] | Go 用包边界代替接口；代价是定位全靠方法名 |
| 查询逻辑放哪 | ruoyi-vue-pro `TradeOrderMapper.java:44-58`：列表查询是 mapper default 方法，筛选走 IfPresent 链 [1] | 单入口复用；条件组合多时方法签名膨胀 |
| 查询逻辑放哪 | chatwoot `app/finders/conversation_finder.rb:22-39`：每个列表用例一个 finder 类，`perform` 返回会话加计数的固定形状 [7] | 用例级形状（列表加计数）有归属；文件数随用例涨 |
| 查询逻辑放哪 | immich `server/src/repositories/asset.repository.ts:164-177`：仓储内直接拼 Kysely 构造器，跨经度边界的辅助函数也返回 SQL 片段 [4] | 表达力最强；换库成本集中在仓储目录内 |
| 通用基类提供什么 | ruoyi-vue-pro `BaseMapperX.java:72-82,458-466`：分页（pageSize 为 NONE 时不分页查全部）、limitN 负数守卫、批量 [1] | 基类升级全仓库受益；变更影响所有模块 |
| 通用基类提供什么 | open-ai-canvas：没有基类，唯一共享的是 `taskLeaseWriter` 守卫（`backend/internal/repository/repository_tasks.go:197-203`）[3] | 基类不是必需品；共享的只有真正横切的写法 |
| 数据库方言差异分支放哪 | ruoyi-vue-pro `BaseMapperX.java:458-466`：insertBatch 内查 dbType，SQL Server 循环逐条，其余批插 [1] | 分支在基类一处；调用方不感知 |
| 数据库方言差异分支放哪 | ruoyi-vue-pro `BaseMapperX.java:50-54`：NULL 值显式 jdbcType 常量，注释写明 Oracle、达梦报错、PostgreSQL 强类型不匹配 [1] | 方言知识写成常量，不靠每个开发者记住 |
| 数据库方言差异分支放哪 | open-ai-canvas `backend/internal/repository/repository_tasks.go:66-81`：领取查询仅 postgres 加 `FOR UPDATE SKIP LOCKED`，SQLite 靠条件更新 [3] | 同一语义两种实现并存时，两个分支都要有测试 |
| 事务由谁开 | killbill `EntitySqlDaoTransactionalJdbiWrapper.java:87-100`：每次 DAO 调用 execute 开 JDBI 事务；隔离级别设到连接池，注释写明省 3 次往返 [2] | 事务边界即方法边界；跨 SqlDao 编排靠 become 共享会话 |
| 事务由谁开 | open-ai-canvas `backend/internal/repository/repository.go:69-80`：仓储方法各自原子；跨仓储编排由 app 层调 `Transaction(fn)`，fn 拿到换过句柄的仓储 [3] | 两级事务：repo 管原子性、app 管编排；编排内部不得再碰原始句柄 |
| 写法收口：状态条件更新、加锁判重、幂等 upsert 的入口放哪 | ruoyi-vue-pro `TradeOrderMapper.java:35-38`：全部状态迁移收口到 `updateByIdAndStatus` 一个默认方法 [1] | grep 方法名数调用方；绕开它的裸 update 就是洞 |
| 写法收口 | shlink `ShortUrlRepository.php:103-105`：`shortCodeIsInUseWithLock` 把悲观锁判重收成仓储方法 [5] | 锁模式是仓储语义不是调用方知识 |
| 写法收口 | open-ai-canvas `backend/internal/repository/tools.go:15-46`：内置工具 upsert 事务内先 Count 冲突，再 OnConflict 条件更新，行数不符即回滚 [3] | 幂等 upsert 也要预检语义冲突（内置 ID 被用户工具占用） |
| 写法收口 | killbill `DefaultAccountDao.java:106-118`：create 走事务包装器，缓存只在提交后填充，注释写明 in case of rollbacks [2] | 提交前填缓存会把回滚数据漏进缓存 |
| 批量读写 | zulip `zerver/actions/message_send.py:1213`：一轮发送的所有 Message 一条 bulk_create 落库 [8] | 批量插入省往返 |
| 批量读写 | ruoyi-vue-pro `BaseMapperX.java:458-466`：insertBatch 按方言分支、size 可调 [1] | 批量是基类能力；业务侧只管给集合 |
| 返回什么 | shlink `ShortUrlListRepository.php:57-66`：findList 限页、子查询投影访问计数、结果 map 成 `ShortUrlWithDeps` [5] | 列表形状自定义；SQL 复杂度留在仓储内 |
| 返回什么 | open-ai-canvas `backend/internal/repository/repository_tasks.go:27-32`：轮询只查 status 一列，注释写明避免反复读取大输入与结果正文；冲突用哨兵错误表达（`backend/internal/repository/repository.go:20`）[3] | 大字段不进热路径；错误类型是 API 的一部分 |
| 怎么测 | open-ai-canvas `backend/internal/repository/account_test.go:16-31`：SQLite 临时文件加 WAL 参数，AutoMigrate 建表 [3] | 同进程并发可测；SQLite 语义不完全等价 PostgreSQL |
| 怎么测 | immich `server/test/medium/globalSetup.ts:11`：medium 级测试用 testcontainers 起定制 Postgres，仓储行为在真库上验（`server/test/medium/specs/repositories/album.repository.spec.ts:10-17`）[4] | 真库真语义；容器拉镜像有成本 |
| 怎么测 | spring-cloud-gateway `spring-cloud-gateway-server-webflux/src/test/java/org/springframework/cloud/gateway/route/InMemoryRouteDefinitionRepositoryTests.java:39-67`：内存实现直接 new，测并发修改与空 id 校验 [6] | 无外部依赖的端口实现用纯单测 |

## 4. 真实项目的落地骨架

三段都原样摘自快照，只省略与决定无关的行。

**ruoyi-vue-pro**：`yudao-module-mall/yudao-module-trade/src/main/java/cn/iocoder/yudao/module/trade/dal/mysql/order/TradeOrderMapper.java:24-38`（commit `5fdb85d`）

```java
@Mapper
public interface TradeOrderMapper extends BaseMapperX<TradeOrderDO> {

    /**
     * 按编号和当前状态更新订单
     *
     * @param id     订单编号
     * @param status 当前的订单状态，作为更新条件
     * @param update 要更新的字段
     * @return 影响行数，0 表示订单不存在或状态已变化
     */
    default int updateByIdAndStatus(Long id, Integer status, TradeOrderDO update) {
        return update(update, new LambdaUpdateWrapper<TradeOrderDO>()
                .eq(TradeOrderDO::getId, id).eq(TradeOrderDO::getStatus, status));
    }
```

一句话：一表一个 Mapper 的完整形态——通用 CRUD 从基类白拿，易错的状态条件更新在 Mapper 上收口成唯一入口，0 行语义写进注释 [1]。

**open-ai-canvas**：`backend/internal/repository/repository.go:69-80`（commit `037b5833`）

```go
func (r *Repository) Transaction(fn func(*Repository) error) error {
	changes := make(map[canvasChange]struct{})
	err := r.db.Transaction(func(tx *gorm.DB) error {
		return fn(&Repository{db: tx, canvasEditProofs: r.canvasEditProofs, canvasChangeNotifier: r.canvasChangeNotifier, canvasChanges: changes})
	})
	if err == nil {
		for change := range changes {
			r.canvasChanged(change.userID, change.canvasID)
		}
	}
	return err
}
```

一句话：事务收口在仓储——编排代码拿到的还是同一个仓储类型，句柄已换成事务；通知这类库外副作用只在提交成功后发 [3]。

**killbill**：`util/src/main/java/org/killbill/billing/util/entity/dao/EntitySqlDaoWrapperFactory.java:51-64`（commit `66ad031`）

```java
    /**
     * Get an instance of a specified EntitySqlDao class, sharing the same database session as the
     * initial sql dao class with which this wrapper factory was created.
     */
    // ...
    public <NewSqlDao extends EntitySqlDao<NewEntityModelDao, NewEntity>,
            NewEntityModelDao extends EntityModelDao<NewEntity>,
            NewEntity extends Entity> NewSqlDao become(final Class<NewSqlDao> newSqlDaoClass) {
        final NewSqlDao newSqlDao = SqlObjectBuilder.attach(handle, newSqlDaoClass);
        return create(newSqlDaoClass, newSqlDao);
    }
```

一句话：Unit of Work 的会话共享——跨多个 SqlDao 的编排全部挂在这一个 Handle 上，事务由外层 execute 统一开 [2]。

## 5. 真实项目怎么做

| 项目 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| ruoyi-vue-pro | `yudao-framework/yudao-spring-boot-starter-mybatis/src/main/java/cn/iocoder/yudao/framework/mybatis/core/mapper/BaseMapperX.java:47` | 全部业务 Mapper 继承 BaseMapperX，通用 CRUD、分页、批量零复制 | 基类能力升级全仓库受益；改基类要回归所有模块 [1] |
| ruoyi-vue-pro | `DefaultDBFieldHandler.java:22-46` | insertFill 统一填创建人、创建时间，只填空值 | 审计字段有兜底又允许显式覆盖；没有登录用户时创建人、更新人留空 [1] |
| ruoyi-vue-pro | `EncryptTypeHandler.java:15-21` | 字段加密收在 TypeHandler，密钥走 `mybatis-plus.encryptor.password` 配置 | 调用方无感知；加密器是全局单例（`getEncryptor` 首次构建后缓存），按行或按租户换密钥装不下 [1] |
| killbill | `DefaultAccountDao.java:128-147` | postBusEventFromTransaction 拿同一连接在事务内发事件总线 | 事件和写入走同一个连接、同一个事务，一起提交或回滚，不会出现数据回滚了事件却发出去 [2] |
| openmrs-core | `api/src/main/java/org/openmrs/api/db/hibernate/AuditableInterceptor.java:58-87` | onSave 填 creator/dateCreated，onFlushDirty 填 changedBy/dateChanged | 审计语义在 ORM 层一次实现，业务代码零感知 [9] |
| immich | `server/src/repositories/asset.repository.ts:180-181` | 仓储类构造器注入 `Kysely<DB>`，方法内直接拼查询 | 全仓库 60 个仓储文件都是这个形态：类里直接持有 Kysely、方法内拼查询 [4][10] |
| shlink | `ShortUrlListRepository.php:73` | 排序字段白名单用 match 枚举分发，未列字段回退默认排序 | 排序字段可枚举就别让调用方传字符串拼进 ORDER BY [5] |
| spring-cloud-gateway | `spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/config/GatewayAutoConfiguration.java:244-248` | 内存实现用 `@ConditionalOnMissingBean` 兜底，用户提供实现即整体替换 | 端口的默认实现交给自动配置；Redis 实现 `onErrorContinue` 吞单条读失败不拖垮路由列表（`RedisRouteDefinitionRepository.java:56-63`）[6] |
| chatwoot | `app/finders/conversation_finder.rb:59-69` | set_up 依序调过滤方法，各方法自判参数是否存在 | 过滤器独立可测；顺序硬编码在 set_up，新增过滤要改编排方法 [7] |
| zulip | `zerver/actions/message_send.py:1213` | 一轮批量发送的所有消息一条 bulk_create | 消息落库是批量的，回执与附件随后逐条处理 [8] |

## 6. 怎么验证

- 开闭实测：新增一张表数改动点。ruoyi-vue-pro 是一个 Mapper 接口（`TradeOrderMapper.java:24-25`）[1]；killbill 是模型、SqlDao、DAO 三处（`AccountModelDao.java`、`AccountSqlDao.java`、`AccountDao.java` 各一文件）[2]；immich 是一个仓储文件加 schema 类型 [4]。改动点数量就是该形态的接入成本。
- 收口实测：grep 状态条件更新。ruoyi-vue-pro 的订单状态迁移全部走 `updateByIdAndStatus`，grep 方法名数调用方，出现绕开它的裸 update 就是洞 [1]。
- 事务边界实测：一个用例里事务只该在最外层开一次。open-ai-canvas 的编排拿到 fn 参数仓储句柄已是事务，编排内部不再出现原始 db 句柄写入 [3]。
- 方言分支双验：同一语义两种实现并存时，两个分支都要有测试。open-ai-canvas 的 SQLite 领取分支由租约 fencing 测试覆盖（`backend/internal/repository/task_lease_fencing_test.go:14-21` 起建库播种）[3]。
- 对应真实项目的测试：spring-cloud-gateway 的内存仓储测试直接 new，断言并发修改不炸、空 id 报 IllegalArgumentException（`InMemoryRouteDefinitionRepositoryTests.java:39-67`）[6]；immich 的仓储行为测试跑在容器真 Postgres 上（`server/test/medium/globalSetup.ts:11`）[4]。
- 数据访问层与业务层的测试怎么分：immich 的分法是 service 层单测用仓储 mock（`server/test/repositories/` 下的 `*.repository.mock.ts`），SQL 语义留给 medium 级真库测试 [4]。判断：仓储 mock 只能证明「service 调了仓储」，证明不了 SQL 语义；条件更新、锁、方言分支必须真库验。

## 7. 什么时候不该这么做

- CRUD 后台、无领域规则：直接用框架 Mapper 或 ActiveRecord，不为每张表手写仓储接口加实现（判断）。ruoyi-vue-pro 全仓库都这么做 [1]。
- 只有一个实现就建端口：spring-cloud-gateway 建 `RouteDefinitionRepository` 的前提是内存与 Redis 两个实现并存、按配置二选一 [6]。
- 把 SQL 能力全量 JSON 化成「万能查询对象」：那是泄漏抽象；要暴露查询语言，按 shlink 的做法只暴露过滤子集，投影、翻页、锁留在仓储方法（判断）[5]。
- 没有跨仓储写入就不要 Unit of Work 设施：killbill 的 execute、Handle、become 三件套服务于「一个业务事务碰多个 SqlDao」的常态 [2]；单仓储原子写一条 SQL 或一个事务方法就够（判断）。
- 事务边界划在哪层、跨层数据形状怎么分，见 `references/layering-and-module-boundaries.md`；条件更新的并发语义与 0 行的两种解释见 `references/state-machine.md`；SQL 本身、索引、执行计划见 `skills/playbook-classic-solutions/references/sql/`。本卡不重复。

## 面试追问

- 有了 MyBatis-Plus、JPA 还要仓储接口吗？→ 看消费方：模块内 CRUD 不用，继承通用基类即可（ruoyi-vue-pro）[1]；接口的价值是第二个真实实现或跨模块契约（spring-cloud-gateway 双实现 [6]、openmrs-core 接口在 api/db [9]）
- Unit of Work 与「给每个方法传事务句柄」差在哪？→ 会话共享收口在工厂（killbill 的 become 挂同一 Handle）[2]；手工传参在三层调用时会漏传，事务开启点也会散落
- 列表查询放仓储方法、查询对象还是规格？→ 单入口复用放仓储方法（ruoyi 的 IfPresent 链）[1]；用例级形状用 finder（chatwoot）[7]；过滤组合爆炸用 spec 进仓储方法（shlink）[5]

## 来源

- [1] [oss] YunaiV/ruoyi-vue-pro，MIT，commit `5fdb85d`。`yudao-framework/yudao-spring-boot-starter-mybatis/src/main/java/cn/iocoder/yudao/framework/mybatis/core/mapper/BaseMapperX.java`、`yudao-framework/yudao-spring-boot-starter-mybatis/src/main/java/cn/iocoder/yudao/framework/mybatis/core/query/LambdaQueryWrapperX.java`、`yudao-framework/yudao-spring-boot-starter-mybatis/src/main/java/cn/iocoder/yudao/framework/mybatis/core/handler/DefaultDBFieldHandler.java`、`yudao-framework/yudao-spring-boot-starter-mybatis/src/main/java/cn/iocoder/yudao/framework/mybatis/core/type/EncryptTypeHandler.java`、`yudao-module-mall/yudao-module-trade/src/main/java/cn/iocoder/yudao/module/trade/dal/mysql/order/TradeOrderMapper.java`。https://github.com/YunaiV/ruoyi-vue-pro
- [2] [oss] killbill/killbill，Apache-2.0，commit `66ad031`。`account/src/main/java/org/killbill/billing/account/dao/AccountDao.java`、`account/src/main/java/org/killbill/billing/account/dao/AccountModelDao.java`、`account/src/main/java/org/killbill/billing/account/dao/DefaultAccountDao.java`、`account/src/main/java/org/killbill/billing/account/dao/AccountSqlDao.java`、`util/src/main/java/org/killbill/billing/util/entity/dao/EntityDaoBase.java`、`util/src/main/java/org/killbill/billing/util/entity/dao/EntitySqlDaoWrapperFactory.java`、`util/src/main/java/org/killbill/billing/util/entity/dao/EntitySqlDaoTransactionalJdbiWrapper.java`。https://github.com/killbill/killbill
- [3] [oss] ddcat-ai/open-ai-canvas，MIT，commit `037b5833`。`backend/internal/repository/repository.go`、`backend/internal/repository/tools.go`、`backend/internal/repository/repository_tasks.go`、`backend/internal/repository/account_test.go`、`backend/internal/repository/task_lease_fencing_test.go`。https://github.com/ddcat-ai/open-ai-canvas
- [4] [oss] immich-app/immich，AGPL-3.0，commit `a703878`。`server/src/repositories/asset.repository.ts`、`server/test/medium/globalSetup.ts`、`server/test/medium/specs/repositories/album.repository.spec.ts`、`server/test/repositories/`（仓储 mock）。https://github.com/immich-app/immich
- [5] [oss] shlinkio/shlink，MIT，commit `80599b8`。`module/Core/src/ShortUrl/Repository/ShortUrlRepositoryInterface.php`、`module/Core/src/ShortUrl/Repository/ShortUrlListRepositoryInterface.php`、`module/Core/src/ShortUrl/Repository/ShortUrlRepository.php`、`module/Core/src/ShortUrl/Repository/ShortUrlListRepository.php`。https://github.com/shlinkio/shlink
- [6] [oss] spring-cloud/spring-cloud-gateway，Apache-2.0，commit `50e1fc2`。`spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/route/RouteDefinitionRepository.java`、`spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/route/InMemoryRouteDefinitionRepository.java`、`spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/route/RedisRouteDefinitionRepository.java`、`spring-cloud-gateway-server-webflux/src/main/java/org/springframework/cloud/gateway/config/GatewayAutoConfiguration.java`、`spring-cloud-gateway-server-webflux/src/test/java/org/springframework/cloud/gateway/route/InMemoryRouteDefinitionRepositoryTests.java`。https://github.com/spring-cloud/spring-cloud-gateway
- [7] [oss] chatwoot/chatwoot，MIT Expat（`enterprise/` 目录另有授权），commit `c9204f1`。`app/finders/conversation_finder.rb`。https://github.com/chatwoot/chatwoot
- [8] [oss] zulip/zulip，Apache-2.0，commit `a33a3a5`。`zerver/actions/message_send.py`。https://github.com/zulip/zulip
- [9] [oss] openmrs/openmrs-core，MPL-2.0，commit `9119330`。`api/src/main/java/org/openmrs/api/db/ConceptDAO.java`、`api/src/main/java/org/openmrs/api/db/hibernate/HibernateConceptDAO.java`、`api/src/main/java/org/openmrs/api/db/hibernate/AuditableInterceptor.java`。https://github.com/openmrs/openmrs-core
- [10] [exp] 本卡在快照上跑的可复现统计（2026-12）：rg 统计 open-ai-canvas 的 `backend/internal/repository/` 下 181 个文件（含 56 个测试文件）、`func (r *Repository)` 方法 1207 个，全部挂在 `backend/internal/repository/repository.go:36` 的一个 struct 上；ls 统计 immich 的 `server/src/repositories/` 下 60 个仓储文件。

## 延伸阅读

- 《Pattern of Enterprise Application Architecture》（Martin Fowler）—— Repository、Unit of Work、Query Object 三节
- 《Architecture Patterns with Python》（Cosmic Python）—— Repository 与 Unit of Work 章，官网可免费在线阅读
- 该不该抽象、抽多细的总判断框架在 `skills/playbook-ai-coding/references/rigor/design-principles.md`，本卡不重复
