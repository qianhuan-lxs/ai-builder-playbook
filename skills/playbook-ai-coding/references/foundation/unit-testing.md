# 单元测试与 TDD：测试只有先证明自己能失败，才配替你挡住回归

> 解决什么问题：判断什么代码值得写单元测试、怎么写一个说真话的测试、TDD 的红绿循环对 AI coding 意味着什么，以及怎么防止测试被悄悄跳过、变慢、变脆。
> 何时读：让 Agent 交付有分支的领域逻辑、评审 Agent 补的测试、给仓库立测试门禁，或被面试官追问「你的测试到底测了什么」时。
> 核对时的版本：JUnit 5 用户指南 5.13.4（另确认 docs.junit.org/current 已是 6.1.3）、Mockito 5.25.0（javadoc.io 当前版本；Strictness 与 MockitoExtension 源码取自 mockito/mockito main）、Go `testing` 包文档 go1.27.5、Bun v1.4.5 test 文档、Maven Surefire 3.7.0 文档、pitest.org、stryker-mutator.io、go-gremlins/gremlins。
> 状态：定稿

## 1. 先判断：用不用，用哪种

| 代码 | 值不值得写单元测试 |
| --- | --- |
| 领域逻辑：计费退款、库存配额、风控阈值、权限判定 | 密集写。改动频率高、出错代价大，越重要的代码越要写 [3][4] |
| 金额与日历计算、解析与协议转换、校验与状态迁移 | 密集写。输入输出都能写成手推字面量表；金额用 `BigDecimal` 或整数分，时间注入 `Clock` |
| getter、构造器、常量、透传转发 | 不写。除非它们校验、规范化、派生、强制约束或有副作用，否则直接断言第一个依赖它们的消费者可见结果 [1] |
| 框架粘合：Controller 转发 Service、mapper 贴 SQL | 不写。测了只证明框架在工作，去测你自己的边界契约 [1] |
| 一次性脚本、抛弃式原型、纯配置、文档 | 不写。单元测试与 TDD 都是负收益 [1] |
| 测试写不出来、必须 mock 一切的代码 | 判断：先改进设计再测（耦合过重，该上依赖注入），而不是放弃测试 [1]；遗留代码没有测试网时先上特征测试锁现状再动，锁的是现状不是期望，逐条人工确认 |

| 替身 | 什么时候选 | 弱点 |
| --- | --- | --- |
| 真实实现 | 依赖快且确定：纯函数、内存库、固定 `Clock` | 置信最高；setup 可能贵 |
| Fake | 状态验证的主角：仓库、队列、内存数据库 | 要维护一份镜像真实行为的假实现 |
| Stub | 只是给被测代码喂数据的协作者 | 不验证交互 |
| Mock | 慢/外部/不确定边界上的协议契约：发通知、网关扣款 | 最脆，断言的是交互不是结果 |

偏好序是真实实现 > Fake > Stub > Mock [3]。mock 之前先列真实方法的全部副作用，只替换慢的或外部的层，被测行为依赖的副作用保持真实 [1]；Fowler 的区分是 stub 用状态验证、mock 用行为验证 [18]。判断：状态验证优先——断言排序后的结果本身，而不是断言内部调了带 `ORDER BY` 的 SQL，后者在重构时必碎 [3]；`verify` 交互只在该交互本身就是对外契约（发通知、网关扣款、事件发布）时才合法。量级分界：单元层是「全量套件分钟级跑完」的那一层——小＝单进程、无 I/O、毫秒级；中＝可碰 localhost、秒级；大＝可跨机器、分钟级 [17]。判断：先确认仓库有一条一键跑通的测试命令，没有这条命令，覆盖率数字只是装饰；套件超过 10 分钟左右就滑出开发内环，TDD 循环退化成「写完想起来跑」（耗时优化属于 CI 专题）。

## 2. AI 最常写错的

| 错写 | 改成 | 为什么 |
| --- | --- | --- |
| 期望值由被测代码（或它的 helper）拼出来 | 期望值手推成字面量 | 镜像断言比较的是函数和它自己，无论函数做什么都通过 [1] |
| 测试从没见过红：新测试第一次跑就绿还往下写、先写实现再补测试、或 RED 阶段塞一个必然 panic 的占位测试 | 亲眼看它以正确的原因失败，再写实现；RED 三问核对——是失败不是报错吗？失败信息符合预期吗？原因是功能缺失吗？ | 没看过失败就不知道它能否抓 bug，后写的测试只验证你记得的用例，「测试立刻通过」是红旗 [1][3]；报错（语法、import）不是功能缺失的失败，即停 [2] |
| 实现不对就放松断言凑绿 | 失败时修代码 | 「修改测试让它通过」与「跳过重构」同列反模式，纪律被破坏就回滚到上一合法状态 [2] |
| 只断言没抛异常（`assert result is not None` 式恒真断言） | 断言具体的业务结果与状态 | 恒真断言来自测试生成模板，怎么跑都是绿 [2] |
| 断言 mock 而不是被测行为：`verify` 调用次数、断言 `sidebar-mock` 这类替身字段 | 断言真实组件的输出与状态；只有交互本身是契约（发通知、扣款）才保留 `verify` | 替身成了被测对象，mock 在就绿 [1] |
| mock 数据只造测试会读的字段 | mock 响应镜像完整的真实结构——所有文档化字段 | 单测绿，联调时下游读到被省略的字段静默失败 [1] |
| `@MockBean` 仓库层这类大面积替换 | 只 mock 慢/外部/不确定层，被测行为依赖的副作用保持真实 | 权限读取、审计写入被一起吞掉，越权逻辑测不出来 [1] |
| 为覆盖率批量生成 getter/构造器/转发方法的测试 | 只在校验、规范化、派生、副作用处设测试 | 覆盖率当地板目标，稀释套件信号 [1] |
| `assertEquals(5, Retries.MAX)` 锁常量 | 改测行为：「失败调用重试 5 次且第 6 次不发生」 | 变更探测器每次有意修改都报警，真 bug 反而漏过 [1] |
| 断言某文件包含某行文本 | 跑工件，断言输出、副作用或退出码 | grep 源码只证明「源码是源码」 [1] |
| `assertEquals(new BigDecimal("90.00"), actual)` 断言金额 | `compareTo` 或 AssertJ 的 `isEqualByComparingTo` | `BigDecimal.equals` 连 scale 一起比，`90.0000 != 90.00`，误红或误绿 [21] |
| 测试间共享可变静态状态 | 每个测试自建自清理 | 单跑绿、合跑挂；JUnit 默认每个方法新建测试实例，`static` 可变字段要当心 [8]；进程全局状态按「记录原值-精确还原-最小作用域」处理 [7] |
| `@Disabled` 不带原因堆积 | 带原因甚至 issue 号；CI 把关键用例 skip 视同失败 | 跳过零成本，跳过的测试没人认领 [8] |
| 只跑自己那份测试文件就宣布完成，或用静态阅读代替运行 | 跑仓库全量命令，所有失败按名字上报；漏报等于篡改报告 | 任务范围约束的是交付物，不是验证范围；静态阅读、独立 HTML 不能作为通过证据 [1][6] |

## 3. 容易记错或过时的事实

- 一个测试诚实的判据：写测试体之前先说出「哪个生产代码改动会让它失败，且那个改动是 bug 而不是一个决策」；答不出来、或答案只是「源码文本变了」，就围绕可观察行为重新设计，superpowers 把这条做成写测试前的门禁函数 [1]。deepseek-harness 的测试政策原话：「单跑能过、合跑就挂的 spec 是测试缺陷，不是 Runner 不稳定」[7]。

## 4. 落地骨架

Java 生产类（示例自拟）用 JDK 21 的 `javac` 编译通过，并用一个临时入口调用核对过返回值与落账字符串（实跑 [21]）；Java 测试类与 Go 片段因为没有对应的 jar 与工具链，未实跑；bun 的红绿循环与变异检查是实跑 [20]。JUnit 官网当前代已是 JUnit 6 [9]，骨架按仍在广泛部署的 5.x 语法书写。

**红绿循环（bun，实跑）**：逾期罚金规则——当日 0、前 7 天每天 0.5、第 8 天起每天 1、封顶 50、负数抛 `RangeError`；5 条期望值全部手推，被测实现先写成占位 `return 0`：

```text
$ bun test
  1 pass
  4 fail          # Expected: 1.5 / Received: 0 …"Received function did not throw"
$ bun test >/dev/null; echo $?   # 退出码 1
```

失败是断言失败（功能缺失）而非 import 报错，RED 才成立；占位实现让「当日 0」一条通过，单条通过不代表套件绿。补最小实现后 `5 pass / 0 fail`、退出码 0。变异检查实跑：把实现里的 `0.5` 改成 `0.4`，`bun test` 变成 `3 pass / 2 fail`（「3 天收 1.5」「10 天收 6.5」两条红）、退出码 1；改回全绿。手推字面量的期望值抓住了这次变异。

**期望值手推成字面量（Java 参数化测试；生产类实跑核对过，测试类未实跑）**：期望值与落账字符串都不用返回值拼——用 `refund` 拼 `"order-1=" + refund` 看似也在断言，其实金额算错时两侧一起错，测试照样绿。手推还撞出一个细节：超窗时 `100.00 × 0.90` 的 scale 是 4，落账字符串是 `order-1=90.0000` 而不是 `order-1=90.00`（已编译并调用核对 [21]）。

```java
@ParameterizedTest(name = "[{index}] 付款后 {0} 小时取消，应退 {1}，落账 {2}")
@CsvSource({
        "24,  100.00, order-1=100.00",  // 24 小时整仍在窗口内，退全额
        "25,   90.00, order-1=90.0000", // 超窗扣 10%；100.00 × 0.90 的 scale 是 4，落账字符串是 90.0000
})
void paidOrderRefundFollowsElapsedHours(long hoursAfterPayment, String expected, String recorded) {
    BigDecimal refund = calc.refundFor("order-1", order); // calc：注入固定 Clock 的被测类；order：PAID 状态、金额 100.00
    assertRefundEquals(expected, refund);                 // 金额断言走 compareTo 不用 equals：BigDecimal.equals 连 scale 一起比
    assertEquals(List.of(recorded), ledger.entries);      // ledger：内存 Fake 落账；内容也断言手推字面量
}
```

**Mock 只放外部边界，严格桩抓多余桩（Mockito，未实跑）**：场景是退款通知，`RefundNotifier` 是外部边界接口，`Service` 在金额为 0 时不调用通知。严格桩模式把没用上的桩判成失败：`MockitoExtension` 默认 `STRICT_STUBS`，stub 了却没被触发的桩让整个测试类以 `UnnecessaryStubbingException` 收场 [10]。

```java
@ExtendWith(MockitoExtension.class) // 默认 Strictness.STRICT_STUBS
class RefundNotifierTest {
    @Mock RefundNotifier notifier; // Mock 只放在慢且无法真调的外部边界；verify 只留给本身就是契约的交互
    // 桩没有被触发：整个测试类以 UnnecessaryStubbingException 失败——说明这个桩要么多余，要么测试没走到你以为的路径
    @Test
    void unusedStubFailsTheTest() {
        when(notifier.notifyRefund(any(), any())).thenReturn(true);
        new RefundNotifier.Service(notifier).notify("order-2", BigDecimal.ZERO);
    }
}
```

**Go 表驱动（未实跑）**：case 切片的 `want` 全部手推（如 25 小时退 9000 分），err 返回值就是契约，直接比较；子测试、`t.Parallel`、`t.Cleanup`、`t.Helper` 的语义见 `testing` 包文档 [11]：

```go
for _, tt := range tests {
    t.Run(tt.name, func(t *testing.T) {
        got, err := RefundFor(tt.state, paidAt, tt.now, tt.amount)
        if (err != nil) != tt.wantErr {
            t.Fatalf("RefundFor() error = %v, wantErr %v", err, tt.wantErr)
        }
        if got != tt.want {
            t.Fatalf("RefundFor() = %d, want %d", got, tt.want)
        }
    })
}
```

## 5. 怎么验证

本节的 Java 与 Go 命令未实跑（本机没有 Maven、JUnit 的 jar 与 Go 工具链）；bun 的实跑证据见第 4 节 [20]。先发现仓库自己的测试命令与命名约定，聚焦命令进循环、全量命令收尾，不默认 `npm test`/`mvn test` [3]。

- Java：`mvn test`；单类聚焦 `mvn -Dtest=RefundCalculatorTest test`（也支持 `Class#method`）。Surefire 默认只扫 `**/Test*.java`、`**/*Test.java`、`**/*Tests.java`、`**/*TestCase.java` 四个模式（匹配编译后的 `.class`）——命名不合约定，测试根本不会被发现，这是「新测试没跑」的头号来源 [13]。
- Go：`go test ./...`；聚焦 `go test -run '^TestRefundFor$' ./billing`；`-count=1` 绕过结果缓存；`go test -json` 事件流可以计时找慢用例（canvas 的 CI 分片与计时基于它）[6]。
- Bun/TS：`bun test` 按 `*.test.*` 等模式发现文件，单用例默认超时 5000ms，`--timeout` 可调 [12]。

确认测试真的会失败：亲眼看每个新测试失败，且失败原因是断言失败（功能缺失），不是语法或 import 报错 [1][2]。更硬的一招是把实现改坏再看：修 bug 的固定节奏是「写复现测试 → 看它失败 → 修 → 看它通过 → 跑全量」[3]；「Fix the bug」这类任务目标本身就该改写成这种可验证形态 [5]。回归测试要过红绿验证：撤销修复必须看到失败，再恢复 [1]。变异测试：收尾前先做心理版——对生产代码做一处真实变异（错常量、错分支、漏状态变更、空返回、漏校验），至少要有一个测试失败；没有任何测试抓得住的行为就是没被保护的行为 [1]。机械化：Java 用 PIT（`mvn test-compile org.pitest:pitest-maven:mutationCoverage`，变异被杀比例即测试质量）[14]；TS 用 Stryker [15]；Go 用 gremlins [16]。行覆盖只证明「行跑过」，必要不充分 [7]；门槛是仓库策略而非教义——wshobson 模板给行覆盖 80%、分支 75% [2]，deepseek-harness 给 per-file 100% [7]，差异本身就是答案。

把「被跳过」当失败：JUnit `@Disabled` 必须带原因 [8]；Go 的 `t.Skip` 会进 skipped 统计，CI 侧核对，不要用它躲断言失败。真实项目对应的做法见第 7 节：CI 把指定用例的 skip 视同失败（canvas 从 `go test -json` 事件流核对）[6]、覆盖率豁免设错值直接抛错、只 mock 昂贵或不确定的边界。耗时门禁：单元层全量分钟级，超过 10 分钟左右就分家；单用例超时显式设置（bun 默认 5 秒 [12]，JUnit 用 `@Timeout` [8]）；CI job 留兜底超时防止挂死占住 Runner（canvas 用 30 分钟）[6]。

## 6. 线上事故速查

| 现象 | 常见根因 | 先做什么 |
| --- | --- | --- |
| 本地全绿，回归直达生产；缺 PostgreSQL/Redis 的用例一次都没跑 | skip 默认不红，静默跳过 | CI 补齐依赖服务，把指定用例的 skip 机械判为失败（canvas 用 `go test -json` 事件流核对 [6]） |
| CI 偶发红，养成「重跑 merge」习惯 | 修的是症状，不是被等待的状态 | 按 flake-masking 黑名单逐条排除——加超时、重试、全串行、吞错、弱化断言、cleanup 前 sleep 都不是修复；重试只留给文档化的瞬态外部依赖 [7] |
| 全量套件 40 分钟没人本地跑，「单元测试」还要连真实数据库，越跑越慢直至不可用 | 慢测试和 I/O 混进单元层，层间边界没守住 | 金字塔重新分家：I/O 型测试降级到中/大层，挪独立 lane 并预算超时，单元层保住分钟级 [17][19][7] |
| 升级依赖后单测全绿、集成爆 | mock 与真实 API 漂移，替身没有跟随真实实现演进 | 替身镜像完整结构 [1]；协议级漂移交给集成与契约测试 |
| 开发机绿、CI 红，或月底/跨时区偶发 | `Instant.now()`/`LocalDate.now()` 直接内联 | 注入 `Clock`（Java）或把时间作为参数传入（Go），测试用固定时钟 |

## 7. 真实项目怎么做

| 项目 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| open-ai-canvas | `.github/scripts/check-dependency-tests.py:1-26` | CI 汇总 job 从 `go test -json` 事件流核对 5 个依赖 PostgreSQL/Redis 的用例必须 ran 且 passed，skip 视同失败 | 治「本地缺服务就静默跳过」；照搬前确认 CI 里有完整的依赖服务，否则这些用例永远红 |
| open-ai-canvas | `.github/workflows/quality.yml:137-142` | internal/app 千级用例按 `go test -list` 的顶层用例名排序后轮转分 4 片并行，子用例跟随顶层不拆散；本地脚本 `scripts/verify-before-push.mjs:152-169` 复制同一分片算法 | Go 单包用例共享进程内状态，不能包内并行；分片逻辑必须 CI 与本地同源，否则「本地绿 CI 红」 |
| open-ai-canvas | `backend/internal/database/agent_history_upgrade_test.go:12-53` | sqlite + `t.TempDir()` 把 schema 手工回滚到 v109、插入旧数据、重跑迁移，断言新索引、存储用量回填与压缩功能 | 迁移升级路径也有单元级守护；前提是 ORM 能在内存库上重放 DDL，PostgreSQL 专属行为仍留给集成层 |
| deepseek-harness | `docs/testing.md:10` | 覆盖率门独立成 `test:coverage`（不是 `test`），per-file 100%；定位是「未覆盖行常是该删的死代码」，行覆盖必要不充分 | per-file 100% 是重运营选择；小团队改成「增量不降门槛 + 存量棘轮」也能拿到大部分收益 |
| deepseek-harness | `docs/testing.md:29` | 只 mock 昂贵或不确定的边界（LLM adapter、网络、时钟），下游保持真实；桥接工具调用测试只留一个 MockAdapter，工具注册表、会话存储、持久化全部真组件 | 真组件 + 单桩的组合让测试既快又不随实现漂移；前提是下游真组件足够快 |
| deepseek-harness | `.agents/skills/dsh-ci-test-reliability/SKILL.md:102-116` | 禁止把加超时、重试、全串行、吞错、弱化断言、cleanup 前 sleep 当根因修复呈报；重试只对文档化的瞬态外部 provider 合法 | flaky 修复必须指向「被等待的状态」；这条纪律是套件长期可信的前提 |
| deepseek-harness | `vitest.config.ts:159-165` | 覆盖率豁免的环境变量设了非 `1` 的值直接抛错，而不是静默当 no-op | 豁免通道也要 fail loud，防止「为了过门禁」的豁免越开越大 |

辅助观察：canvas 的 Go 测试大量使用「纯函数断言 + sqlite 内存库测 service 行为」的分层写法（如 `backend/internal/app/admin_channel_test.go:21-42`），前端纯函数用 node:test + `node:assert/strict` 直测（`web/src/lib/drama/storyboard.test.ts:1-4`），并把 9 个回归测试文件挂在 `pretest` 里先行执行（`web/package.json:9`）——测试跟着风险最高的路径走，而不是追求文件覆盖率均匀。

## 来源

- [1] [oss] obra/superpowers（MIT），快照 commit `522986d`：`superpowers/skills/test-driven-development/SKILL.md`（Iron Law、红绿重构、Verify RED 三问、全量套件义务、合理化对照表、完工清单）、`superpowers/skills/test-driven-development/writing-good-tests.md`（Name the Break 与门禁函数、镜像断言、mock 门禁、变异检查、坏测试信号）、`superpowers/skills/verification-before-completion/SKILL.md`（Claim/Requires/Not Sufficient 表、回归测试红绿验证）
- [2] [oss] wshobson/agents（MIT），快照 commit `36715e2`：`plugins/tdd-workflows/commands/tdd-red.md`（RED 行为规则、失败原因核对）、`plugins/tdd-workflows/commands/tdd-cycle.md`（三阶段校验清单、反模式、Failure Recovery）、`plugins/unit-testing/commands/test-generate.md`（`assert result is not None` 式恒真断言模板，作反例）
- [3] [oss] addyosmani/agent-skills（MIT），快照 commit `57d90c8`：`agent-skills/skills/test-driven-development/SKILL.md`（先发现技术栈、Prove-It 模式、金字塔与 80/15/5、小/中/大资源约束、测状态不测交互、DAMP、替身偏好序、反模式表、红旗清单）
- [4] [oss] Snailclimb/JavaGuide（Apache-2.0），快照 commit `2396368`：`docs/system-design/basis/unit-test.md`（为什么写单元测试、JUnit+Mockito 与 Spock 对比、五条个人建议）
- [5] [oss] microsoft/skills（MIT），快照 commit `97ff865`：`Agents.md:69-89`（Goal-Driven Execution：把任务改写成「写测试复现它，再让它通过」的可验证目标）
- [6] [oss] ddcat-ai/open-ai-canvas（MIT），快照 commit `037b58332f972d37f3d37f5ac29c629d664079d4`：`AGENTS.md`（验证纪律、独立 HTML 不能作为通过证据）、`.github/scripts/check-dependency-tests.py`（skip 视同失败）、`.github/workflows/quality.yml`（静默跳过清单注释、`go test -json` 分片与计时）、`open-ai-canvas/scripts/verify-before-push.mjs`（本地镜像 CI 分片）、`backend/internal/database/agent_history_upgrade_test.go`、`backend/internal/app/admin_channel_test.go`、`web/package.json`、`web/src/lib/drama/storyboard.test.ts`
- [7] [oss] deepseek-ai/deepseek-harness（MIT），快照 commit `841f76d3c51966375ebed9b25512ebce4ac02079`：`AGENTS.md`（命令清单、证据匹配表面、「Tests describe behavior」）、`docs/testing.md`（覆盖率门哲学、with-key 政策、mock 边界、verify the world、guard 要见红）、`.agents/skills/dsh-ci-test-reliability/SKILL.md`（进程全局状态纪律、flake-masking 黑名单）、`vitest.config.ts`（豁免设错值即抛错）
- [8] [doc] JUnit 5 User Guide 5.13.4 —— https://docs.junit.org/5.13.4/user-guide/index.html （`assertThrows`/`assertThrowsExactly`、`@ParameterizedTest`+`@CsvSource`、`@TempDir`、`@Disabled` reason 建议、并行执行配置、Spring Boot `spring-boot-starter-test` 内置 JUnit Jupiter/AssertJ/Mockito、Maven Surefire 默认类名模式）
- [9] [doc] JUnit 官网与当前文档站 —— https://junit.org/ 、https://docs.junit.org/current/user-guide/index.html （当前代为 JUnit 6，文档版本 6.1.3；JUnit 5.13 仍是广泛部署的 5.x 版本）
- [10] [doc] Mockito —— 当前版本 5.25.0：https://javadoc.io/doc/org.mockito/mockito-core ；`Strictness` javadoc 与 `MockitoExtension` 源码取自 https://github.com/mockito/mockito/blob/main/mockito-core/src/main/java/org/mockito/quality/Strictness.java 与 `mockito-extensions/mockito-junit-jupiter`（`MockitoExtension()` 默认 `Strictness.STRICT_STUBS`；`org.mockito.exceptions.misusing.UnnecessaryStubbingException`）
- [11] [doc] Go `testing` 包文档（go1.27.5）—— https://pkg.go.dev/testing （`TestXxx` 约定与 `_test.go`、`t.Parallel`、`t.Cleanup`、`t.Helper`、`t.Run` 层级子测试）
- [12] [doc] Bun CLI `bun test` 文档（v1.4.5）—— https://bun.com/docs/cli/test （`*.test.*` 等发现模式、Jest 兼容 API、`--timeout` 默认 5000ms）
- [13] [doc] Maven Surefire Plugin，Inclusions and Exclusions of Tests（3.7.0 文档）—— https://maven.apache.org/surefire/maven-surefire-plugin/examples/inclusion-exclusion.html （默认 `**/Test*.java` 等四个 include 模式，匹配 `.class`）
- [14] [doc] PIT —— https://pitest.org/ 、https://pitest.org/quickstart/maven/ （Java/JVM 变异测试：变异被杀/存活、质量用杀死百分比衡量；Maven 入口 `mvn test-compile org.pitest:pitest-maven:mutationCoverage`，HTML 报告在 `target/pit-reports/`）
- [15] [doc] Stryker Mutator —— https://stryker-mutator.io/ （「Stryker has support for JavaScript & TypeScript, C# and Scala」）
- [16] [doc] go-gremlins/gremlins —— https://github.com/go-gremlins/gremlins （「A mutation testing tool for Go」；核对时未归档，仍有提交）
- [17] [doc] Martin Fowler, Test Pyramid —— https://martinfowler.com/bliki/TestPyramid.html （Cohn 2009《Succeeding with Agile》出处、冰激凌筒反模式、高层失败先用单测复现、金字塔前提可反例）；Google SWE Book ch11 —— https://abseil.io/resources/swe-book/html/ch11.html （80/15/5 按scope、小/中/大按资源约束）
- [18] [doc] Martin Fowler, Mocks Aren't Stubs —— https://martinfowler.com/articles/mocksArentStubs.html （state vs behavior verification、stub/mock 区分、mockist vs classical TDD 及其对实现耦合的保留意见）
- [19] [doc] Google Testing Blog, "Just Say No to More End-to-End Tests"（Mike Wacker, 2015-04-22）—— https://testing.googleblog.com/2015/04/just-say-no-to-more-end-to-end-tests.html （E2E 慢/flaky/难定位/组合爆炸；保留金字塔形状）
- [20] [exp] bun 红绿循环与变异检查实跑：两个文件为 `fine.test.ts`（5 条手推期望值的测试）与 `fine.ts`（被测实现），步骤与输出见「落地骨架」——`bun test` 先 1 pass/4 fail（退出码 1），补最小实现后 5 pass/0 fail（退出码 0），变异 `0.5→0.4` 后 2 fail（退出码 1），还原全绿
- [21] [exp] 用 JDK 21 的 `javac` 编译第 4 节骨架对应的两个 Java 生产类，再用临时入口调用：付款后 0 与 24 小时返回 `100.00`，25 与 240 小时返回 `90.0000`（scale 为 4，与 `90.00` 做 `compareTo` 为 0），落账字符串分别是 `order-1=100.00` 与 `order-1=90.0000`；已取消的订单返回 0 且不落账，已完成的订单抛 `IllegalStateException`；`RefundNotifier.Service` 在金额为 0 时不调用通知。测试类依赖的 jar 本机没有，没有编译

## 延伸阅读

- 《Succeeding with Agile》（Mike Cohn）——测试自动化金字塔的原始出处
- 《xUnit Test Patterns: Refactoring Test Code》（Gerard Meszaros）——测试替身术语体系（dummy/fake/stub/spy/mock）
- 《Working Effectively with Legacy Code》（Michael Feathers）——特征测试与接缝
- 《Software Engineering at Google》（Winters, Manshreck, Wright）——测试规模、80/15/5、防脆弱测试四类生产变更
