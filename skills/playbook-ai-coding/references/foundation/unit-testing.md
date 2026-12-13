# 单元测试与 TDD：测试只有先证明自己能失败，才配替你挡住回归

> 解决什么问题：判断什么代码值得写单元测试、怎么写一个说真话的测试、TDD 的红绿循环对 AI coding 意味着什么，以及怎么防止测试被悄悄跳过、变慢、变脆。
> 何时读：让 Agent 交付有分支的领域逻辑、评审 Agent 补的测试、给仓库立测试门禁，或被面试官追问「你的测试到底测了什么」时。
> 核对时的版本：JUnit 5 用户指南 5.13.4（另确认 docs.junit.org/current 已是 6.1.3）、Mockito 5.25.0（javadoc.io 当前版本；Strictness 与 MockitoExtension 源码取自 mockito/mockito main）、Go `testing` 包文档 go1.27.5、Bun v1.4.5 test 文档、Maven Surefire 3.7.0 文档、pitest.org、stryker-mutator.io、go-gremlins/gremlins。
> 状态：定稿

## 1. 先判断规模

判断：单元测试是 AI coding 能成立的地基——Agent 能自己往前走，前提是有一条它自己能跑、结果只有通过或失败的检查；静态检查和 CI 是它的左右护法（推送前怎么组织验证见「CI 设计与推送前验证」专题）。

值得密集写单元测试的代码，共同特征是**有分支、有状态迁移、有手工推导得出的期望值**：

- 领域逻辑：计费与退款、库存与配额、风控阈值、权限判定。这些代码改动频率高、出错代价大，正是 Google 的 Beyoncé Rule 说的「喜欢它就给它挂个测试」[3]。
- 金额与日历计算：分支多、边界密，是单元测试性价比最高的地方。写法上金额用 `BigDecimal` 或整数分，时间注入 `Clock`（判断）。
- 解析与协议转换：报文、CSV、配置文件到领域对象的映射，输入输出都能写成字面量表。
- 校验与规范化：空值、越界、非法状态迁移。

不值得写（写了反而稀释套件信号）：

- 透传的 getter、构造器、常量——只有当它们**校验、规范化、派生、强制约束或有副作用**时才值得测，否则直接断言第一个依赖它们的消费者可见结果 [1]。
- 框架粘合：Controller 转发 Service、MyBatis mapper 贴 SQL 的胶水层。测了也只证明框架在工作 [1]。
- 一次性脚本、抛弃式原型、纯配置、文档。

JavaGuide 的五条建议里最值钱的两条：越重要的代码越要写单元测试；代码做不到单元测试时先改进设计，而不是放弃测试 [4]。测试难写往往就是接口难用的信号——必须 mock 一切说明耦合过重，该上依赖注入 [1]。

量级分界：单元层是「**全量套件分钟级跑完**」的那一层。小/中/大按资源约束划分——小＝单进程、无 I/O、无睡眠，毫秒级；中＝可多进程、只碰 localhost，秒级；大＝可跨机器，分钟级 [17]。先确认仓库有一条一键跑通的测试命令，再谈覆盖率；没有这条命令，覆盖率数字只是装饰。判断：套件一旦超过 10 分钟左右，就会从「每次改动都跑」滑出开发内环，TDD 循环退化成「写完想起来跑」（耗时优化属于 CI 专题）。

## 2. 方案对比

### 替身怎么选

| 替身 | 是什么 | 代价 | 适用场景 |
| --- | --- | --- | --- |
| 真实实现 | 直接用依赖本身 | 置信最高；setup 可能贵 | 依赖快且确定：纯函数、内存库、固定 `Clock` |
| Fake | 依赖的内存版完整实现 | 要维护一份假实现，必须镜像真实行为 | 仓库、队列、内存数据库；状态验证的主角 |
| Stub | 返回罐头数据，无行为 | 便宜，不验证交互 | 只是给被测代码喂数据的协作者 |
| Mock | 预设期望、验证「调用有没有发生」 | 最脆；断言的是交互不是结果 | 慢/外部/不确定边界上的协议契约（发通知、网关扣款） |

偏好序是真实实现 > Fake > Stub > Mock [3]。mock 之前先列真实方法的全部副作用，只替换慢的或外部的层，测试依赖的副作用保持真实 [1]。判断：状态验证优先于交互验证——断言排序后的结果本身，而不是断言内部调了带 `ORDER BY` 的 SQL，后者在重构时必碎 [3]；Fowler 的区分是 stub 用状态验证、mock 用行为验证，「mock 对象总是行为验证，stub 可以两者皆可」[18]。判断：verify 交互只在该交互本身就是契约时才合法：对外发通知、调用网关、事件发布。

### 三条开发路线

| 路线 | 顺序 | 适用 | 代价 |
| --- | --- | --- | --- |
| TDD | 先写失败测试，再看它失败，再写最小实现 | 新功能、bug 修复、一切行为变更 [1] | 前期慢，回归便宜 |
| 先实现后补测试 | 码先行，测收尾 | 探索完成后的固化；有成熟测试风格的仓库 | 后写的测试天然只验证「你记得的用例」，没看过它失败就不知道它能否抓 bug [1] |
| 特征测试 | 给遗留代码先锁现状再动它 | 遗留代码重构前没有测试网 | 锁的是现状不是期望；现状可能就是错的，要逐条人工确认 |

### 语言栈形态

| 维度 | Java：JUnit 5 + Mockito | Go：标准库 `testing` |
| --- | --- | --- |
| 测试定义 | `@Test` 方法（无需 `public`）[8] | `TestXxx(t *testing.T)` + `_test.go` 后缀 [11] |
| 表驱动/参数化 | `@ParameterizedTest` + `@CsvSource`/`@MethodSource` [8] | 手写 case 切片 + `t.Run` 子测试 [11] |
| 异常路径 | `assertThrows`（含子类）/`assertThrowsExactly`（精确类型）[8] | err 返回值就是契约，直接比较 |
| 临时目录 | `@TempDir` 注入 `Path` [8] | `t.TempDir()` 内置 |
| 并行 | 默认串行，`junit.jupiter.execution.parallel.enabled` 显式开启 [8] | `t.Parallel()` 显式声明，暂停直到非并行测试结束 [11] |
| 清理 | `@AfterEach`/`@AutoClose` | `t.Cleanup` 后进先出，断言失败也会执行 [11] |
| Mock 工具 | Mockito（Spring Boot 的 `spring-boot-starter-test` 默认带 JUnit Jupiter + AssertJ + Mockito）[8]；Spock 更简洁但人群小，JavaGuide 结论是 JUnit+Mockito 适用性更强 [4] | 无官方 mock 库，社区 `gomock`/`mockery`；判断：更倾向接口加手写 Fake |

怎么选——判断：没有历史包袱的新仓库，Java 默认 JUnit 5 + Mockito + AssertJ，Go 直接标准库。已有测试体系的仓库，先发现它自己的命令和惯例再写测试，绝不默认 `npm test`/`mvn test` [3]。

## 3. 原理

**一个测试诚实的判据**：写测试体之前，先说出「哪个生产代码改动会让它失败，且那个改动是 bug 而不是一个决策」。答不出来、或答案只是「源码文本变了」，就重新设计测试围绕一个可观察行为 [1]。superpowers 把这条做成门禁函数，写测试前逐条过 [1]。

**镜像断言为什么恒真**：期望值若由被测代码（或它的 helper）计算，断言比较的是「函数和它自己」，无论函数做什么都通过 [1]：

```text
错误：const expected = buildQuery({tag:'urgent'}); expect(buildQuery({tag:'urgent'})).toBe(expected)
正确：expect(buildQuery({tag:'urgent'})).toBe('tag:"urgent"')   // 手推字面量
```

**变异检查**：收尾前把生产代码在心里做一处真实变异——错常量、错分支、漏状态变更、空返回、漏对零/空/nil/未授权/畸形输入的校验——至少要有一个测试失败；没有任何测试抓得住的行为就是没被保护的行为 [1]。机械化版本就是变异测试：PIT 把变异种子注入字节码后跑测试，「测试失败则变异被杀死，测试通过则变异存活」，存活率就是测试盲区地图 [14]。

**红、绿、重构**。铁律是没有失败测试就不写生产代码，写了就删掉重来，不许留作参考 [1]。为什么必须先亲眼看失败：测试在实现之前写并看着它失败，才证明了它「能失败」、且失败原因正是「功能缺失」而不是笔误或 import 错误 [1]；wshobson 的 RED 关卡要求逐条核对失败数与失败原因，报错即停 [2]。GREEN 只写让当前测试通过的最小实现，加参数、加配置、加「以防万一」的错误处理都算超纲 [1]。REFACTOR 只在绿之后做，不加行为 [1]。单测绿不算绿：必须跑仓库自己的全量测试命令——任务范围约束的是交付物，不是验证范围；全量跑出的失败，哪怕不是你造成的，也要按名字写进报告 [1]。bug 修复的固定节奏是 Prove-It：写复现测试 → 看它失败（证明 bug 存在）→ 修 → 看它通过（证明修复有效）→ 跑全量 [3]；微软的 Agent 指南把任务目标本身改写成这种可验证形态：「Fix the bug」变成「写一个复现它的测试，再让它通过」[5]。回归测试要过红绿验证才算数：先写、跑过、撤销修复、必须看到失败、恢复 [1]。

**金字塔与比例**。金字塔出自 Mike Cohn 的「测试自动化金字塔」，Fowler 复述其主张：低层单元测试应远多于高层端到端测试；主要靠 UI 录制回放的团队会得到「冰激凌筒」反套件——又慢又脆又难无头运行 [17]。数量比例是启发式：Google SWE Book 的目标是约 80% 窄域单元、15% 中域集成、5% 端到端 [17]（按 scope 划分，与按资源约束的小/中/大是两个维度）；addyosmani 给的 80/15/5 同向 [3]。高层测试失败时的正确动作是先用单元测试复现这个 bug，再修，让 bug「死了就死透」[17]。端到端为什么不能当地基：慢、flaky、失败时无法定位到代码、组件组合爆炸——Google 的结论是金字塔形状该保留，只是各团队的精确配比可以不同 [19]。

**慢测试和 flaky 测试会让整层地基失效**。慢：反馈环变长，Agent 与人都会开始绕开它。flaky：失败不再指向 bug，「重跑一遍就好了」成为习惯，然后有人开始本地跳过测试、然后是 CI 豁免——整层检查失去裁决力。deepseek-harness 明令禁止把加超时、加重试、全串行、吞错、弱化断言、cleanup 前加 sleep 当根因修复上报 [7]；它的测试政策里还有一条原则性的话：「单跑能过、合跑就挂的 spec 是测试缺陷，不是 Runner 不稳定」[7]。

## 4. 参考实现

场景：订单取消的退款计算（状态迁移 + 24 小时时间窗）。**示例自拟。两个 Java 生产类用 JDK 21 的 `javac` 编译通过，并用一个临时入口调用核对过返回值与落账字符串（实跑 [21]）；JUnit 与 Mockito 的测试类、Go 示例因为没有对应的 jar 与工具链，未实跑。**（JUnit 官网当前代已是 JUnit 6 [9]，本文按仍在广泛部署的 5.x 语法书写。）

### Java 21 + JUnit 5.13 + Mockito 5（未实跑）

生产代码——依赖只有 `Clock` 与一个落账接口，测试里分别换成固定时钟和 Fake：

```java
package example.billing;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;

/** 订单取消的退款计算：状态迁移 + 24 小时时间窗分支。示例自拟。 */
public final class RefundCalculator {

    public enum OrderState { PAID, COMPLETED, CANCELLED }

    public record Order(OrderState state, Instant paidAt, BigDecimal amount) {}

    /** 退款落账的外部依赖；生产实现写数据库，测试换内存 Fake。 */
    public interface RefundLedger {
        void record(String orderId, BigDecimal amount);
    }

    private final Clock clock;
    private final RefundLedger ledger;

    public RefundCalculator(Clock clock, RefundLedger ledger) {
        this.clock = clock;
        this.ledger = ledger;
    }

    public BigDecimal refundFor(String orderId, Order order) {
        switch (order.state()) {
            case CANCELLED -> { return BigDecimal.ZERO; }
            case COMPLETED -> throw new IllegalStateException("completed order cannot be refunded");
            case PAID -> {
                Duration elapsed = Duration.between(order.paidAt(), clock.instant());
                BigDecimal refund = elapsed.compareTo(Duration.ofHours(24)) <= 0
                        ? order.amount()
                        : order.amount().multiply(new BigDecimal("0.90")); // 超窗扣 10% 违约金
                ledger.record(orderId, refund);
                return refund;
            }
        }
        throw new AssertionError("unreachable");
    }
}
```

测试——参数化 + 手推字面量 + Fake 状态验证 + `assertThrows`：

```java
package example.billing;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class RefundCalculatorTest {

    private static final Instant PAID_AT = Instant.parse("2026-05-20T10:00:00Z");

    /** Fake：内存版 RefundLedger。测试结束时直接断言落账内容（状态验证，不是 mock 验证）。 */
    private static final class FakeLedger implements RefundCalculator.RefundLedger {
        final List<String> entries = new ArrayList<>();

        @Override
        public void record(String orderId, BigDecimal amount) {
            entries.add(orderId + "=" + amount.toPlainString());
        }
    }

    private static Clock clockAt(Instant instant) {
        return Clock.fixed(instant, ZoneOffset.UTC);
    }

    /** BigDecimal.equals 连 scale 一起比（90.0000 != 90.00）；金额断言走 compareTo。 */
    private static void assertRefundEquals(String expected, BigDecimal actual) {
        assertEquals(0, actual.compareTo(new BigDecimal(expected)), actual.toPlainString());
    }

    @ParameterizedTest(name = "[{index}] 付款后 {0} 小时取消，应退 {1}，落账 {2}")
    @CsvSource({
            "0,   100.00, order-1=100.00",
            "24,  100.00, order-1=100.00", // 24 小时整仍在窗口内
            "25,   90.00, order-1=90.0000",  // 超窗扣 10%；100.00 × 0.90 的 scale 是 4，落账字符串是 90.0000
            "240,  90.00, order-1=90.0000",
    })
    void paidOrderRefundFollowsElapsedHours(long hoursAfterPayment, String expected, String recorded) {
        FakeLedger ledger = new FakeLedger();
        RefundCalculator calc = new RefundCalculator(
                clockAt(PAID_AT.plus(Duration.ofHours(hoursAfterPayment))), ledger);
        var order = new RefundCalculator.Order(
                RefundCalculator.OrderState.PAID, PAID_AT, new BigDecimal("100.00"));

        BigDecimal refund = calc.refundFor("order-1", order);

        assertRefundEquals(expected, refund);
        assertEquals(List.of(recorded), ledger.entries); // 落账内容也用手推的字面量
    }

    @Test
    void cancelledOrderRefundsNothingAndRecordsNothing() {
        FakeLedger ledger = new FakeLedger();
        var calc = new RefundCalculator(clockAt(PAID_AT), ledger);
        var order = new RefundCalculator.Order(
                RefundCalculator.OrderState.CANCELLED, PAID_AT, new BigDecimal("100.00"));

        assertRefundEquals("0", calc.refundFor("order-2", order));
        assertEquals(List.of(), ledger.entries);
    }

    @Test
    void completedOrderIsRejected() {
        var calc = new RefundCalculator(clockAt(PAID_AT), new FakeLedger());
        var order = new RefundCalculator.Order(
                RefundCalculator.OrderState.COMPLETED, PAID_AT, new BigDecimal("100.00"));

        IllegalStateException e = assertThrows(IllegalStateException.class,
                () -> calc.refundFor("order-3", order));
        assertEquals("completed order cannot be refunded", e.getMessage());
    }
}
```

落账内容的期望值也是手推的字面量 `recorded`。用 `refund` 去拼期望值（`"order-1=" + refund`）看似也在断言，其实是镜像断言：金额算错时返回值和落账值一起错，测试照样绿。手推字面量还有个副产品：超窗时 `100.00 × 0.90` 的 scale 是 4，落账字符串是 `order-1=90.0000` 而不是 `order-1=90.00`，这种细节只有手推时才会撞上（已用 JDK 21 编译并调用核对 [21]）。

外部边界才用 Mock，交互本身就是契约时才 `verify`。严格桩模式会把没用上的桩判成失败：`MockitoExtension` 默认就是 `STRICT_STUBS` [10]，stub 了却没被触发的方法会让测试以 `UnnecessaryStubbingException` 收场 [10]。

```java
package example.billing;

import java.math.BigDecimal;

/** 退款通知。发通知这个交互本身就是对外的契约，所以这一层用 Mock 并验证交互。示例自拟。 */
public interface RefundNotifier {
    boolean notifyRefund(String orderId, BigDecimal amount);

    final class Service {
        private final RefundNotifier notifier;

        public Service(RefundNotifier notifier) {
            this.notifier = notifier;
        }

        /** 退款金额为 0 时不发通知。 */
        public boolean notify(String orderId, BigDecimal refund) {
            if (refund.signum() <= 0) {
                return false;
            }
            return notifier.notifyRefund(orderId, refund);
        }
    }
}
```

```java
package example.billing;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class) // 默认 Strictness.STRICT_STUBS
class RefundNotifierTest {
    @Mock RefundNotifier notifier; // Mock 只放在慢且无法真调的外部边界

    @Test
    void positiveRefundNotifiesGatewayOnce() {
        when(notifier.notifyRefund("order-1", new BigDecimal("90.00"))).thenReturn(true);

        assertTrue(new RefundNotifier.Service(notifier).notify("order-1", new BigDecimal("90.00")));
        verify(notifier).notifyRefund("order-1", new BigDecimal("90.00")); // 交互是契约，所以验证交互
    }

    // 下面这条只用来演示，留在套件里就是红的：桩没有被触发，整个测试类以 UnnecessaryStubbingException 失败。
    // 它说明这个桩要么多余，要么测试没走到你以为的路径。
    @Test
    void unusedStubFailsTheTest() {
        when(notifier.notifyRefund(any(), any())).thenReturn(true); // 这个桩不会被触发

        new RefundNotifier.Service(notifier).notify("order-2", BigDecimal.ZERO);
    }
}
```

### Go 标准库 `testing`（未实跑）

同一规则的表驱动版本；金额用整数分，`t.Parallel` 并行子测试，`t.Cleanup` 注册即生效：

```go
package billing

import (
	"errors"
	"os"
	"testing"
	"time"
)

// OrderState 订单状态。
type OrderState int

const (
	StatePaid OrderState = iota
	StateCompleted
	StateCancelled
)

// RefundFor 返回应退金额（单位：分）。状态迁移 + 24 小时时间窗。示例自拟。
func RefundFor(state OrderState, paidAt, now time.Time, amountCents int64) (int64, error) {
	switch state {
	case StateCancelled:
		return 0, nil
	case StateCompleted:
		return 0, errors.New("completed order cannot be refunded")
	case StatePaid:
		if now.Sub(paidAt) <= 24*time.Hour {
			return amountCents, nil
		}
		return amountCents * 90 / 100, nil
	default:
		return 0, errors.New("unknown state")
	}
}

func TestRefundFor(t *testing.T) {
	paidAt := time.Date(2026, 5, 20, 10, 0, 0, 0, time.UTC)
	tests := []struct {
		name    string
		state   OrderState
		now     time.Time
		amount  int64
		want    int64
		wantErr bool
	}{
		{"cancelled refunds nothing", StateCancelled, paidAt, 10000, 0, false},
		{"24h still full refund", StatePaid, paidAt.Add(24 * time.Hour), 10000, 10000, false},
		{"25h refunds 90%", StatePaid, paidAt.Add(25 * time.Hour), 10000, 9000, false},
		{"completed rejected", StateCompleted, paidAt.Add(time.Hour), 10000, 0, true},
	}
	for _, tt := range tests {
		// Go 1.22 起循环变量每轮独立，不再需要 tt := tt。
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel() // 并行只与其他 Parallel 测试同时进行 [11]
			got, err := RefundFor(tt.state, paidAt, tt.now, tt.amount)
			if (err != nil) != tt.wantErr {
				t.Fatalf("RefundFor() error = %v, wantErr %v", err, tt.wantErr)
			}
			if got != tt.want {
				t.Fatalf("RefundFor() = %d, want %d", got, tt.want)
			}
		})
	}
}

// Store 演示 t.Cleanup 与 t.Helper。示例自拟。
type Store struct{ dir string }

func Open(dir string) (*Store, error) {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	return &Store{dir: dir}, nil
}

func (s *Store) Close() error { return os.RemoveAll(s.dir) }

// newTestStore：t.Cleanup 注册立即生效、后进先出，断言失败也会执行；t.Helper 让报错行号直指调用处 [11]。
func newTestStore(t *testing.T) *Store {
	t.Helper()
	s, err := Open(t.TempDir())
	if err != nil {
		t.Fatalf("open store: %v", err)
	}
	t.Cleanup(func() {
		if err := s.Close(); err != nil {
			t.Errorf("close store: %v", err)
		}
	})
	return s
}
```

## 5. 真实项目怎么做

| 项目 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| ddcat-ai/open-ai-canvas | `.github/scripts/check-dependency-tests.py:1-26` | CI 汇总 job 从 `go test -json` 事件流核对 5 个依赖 PostgreSQL/Redis 的用例必须 ran 且 passed，skip 视同失败 | 治「本地缺服务就静默跳过」；照搬前确认 CI 里有完整的依赖服务，否则这些用例永远红 |
| ddcat-ai/open-ai-canvas | `.github/workflows/quality.yml:137-142` | internal/app 千级用例按 `go test -list` 的顶层用例名排序后轮转分 4 片并行，子用例跟随顶层不拆散；本地脚本 `scripts/verify-before-push.mjs:152-169` 复制同一分片算法 | Go 单包用例共享进程内状态，不能包内并行；分片逻辑必须 CI 与本地同源，否则「本地绿 CI 红」 |
| ddcat-ai/open-ai-canvas | `backend/internal/database/agent_history_upgrade_test.go:12-53` | sqlite + `t.TempDir()` 把 schema 手工回滚到 v109、插入旧数据、重跑迁移，断言新索引、存储用量回填与压缩功能 | 迁移升级路径也有单元级守护；前提是 ORM 能在内存库上重放 DDL，PostgreSQL 专属行为仍留给集成层 |
| deepseek-ai/deepseek-harness | `docs/testing.md:10` | 覆盖率门独立成 `test:coverage`（不是 `test`），per-file 100%；定位是「未覆盖行常是该删的死代码」，行覆盖必要不充分 | per-file 100% 是重运营选择；小团队改成「增量不降门槛 + 存量棘轮」也能拿到大部分收益 |
| deepseek-ai/deepseek-harness | `docs/testing.md:29` | 只 mock 昂贵或不确定的边界（LLM adapter、网络、时钟），下游保持真实；桥接工具调用测试只留一个 MockAdapter，工具注册表、会话存储、持久化全部真组件 | 真组件 + 单桩的组合让测试既快又不随实现漂移；前提是下游真组件足够快 |
| deepseek-ai/deepseek-harness | `.agents/skills/dsh-ci-test-reliability/SKILL.md:102-116` | 禁止把加超时、重试、全串行、吞错、弱化断言、cleanup 前 sleep 当根因修复呈报；重试只对文档化的瞬态外部 provider 合法 | flaky 修复必须指向「被等待的状态」；这条纪律是套件长期可信的前提 |
| deepseek-ai/deepseek-harness | `vitest.config.ts:159-165` | 覆盖率豁免的环境变量设了非 `1` 的值直接抛错，而不是静默当 no-op | 豁免通道也要 fail loud，防止「为了过门禁」的豁免越开越大 |

辅助观察：canvas 的 Go 测试大量使用「纯函数断言 + sqlite 内存库测 service 行为」的分层写法（如 `backend/internal/app/admin_channel_test.go:21-42`），前端纯函数用 node:test + `node:assert/strict` 直测（`web/src/lib/drama/storyboard.test.ts:1-4`），并把 9 个回归测试文件挂在 `pretest` 里先行执行（`web/package.json:9`）——测试跟着风险最高的路径走，而不是追求文件覆盖率均匀。

## 6. 常见坑

### AI 最常写错的

1. **镜像断言**。现象：`expected` 由被测代码计算，测试永远绿。根因：两侧同一函数，断言在比较函数与自身。修法：期望值手推成字面量 [1]。

```java
// 错：BigDecimal expected = calc.refund(order); assertEquals(expected, calc.refund(order));
// 对：assertEquals(0, calc.refund(order).compareTo(new BigDecimal("90.00")));
```

2. **断言 mock 而不是行为**。现象：`verify(gateway, times(1)).notify(...)`、或 UI 测试断言 `sidebar-mock` 这个 testid 存在。根因：替身成了被测对象，mock 在就绿。修法：断言真实组件的输出/状态；对 mock 本身的断言要么 unmock 要么删掉 [1]。判断：只有交互本身是契约（发通知、扣款）才保留 `verify`。
3. **测试第一次跑就绿还继续往下写**。现象：新测试没有 RED 直接绿。根因：在测既有行为或断言恒真。修法：改测试直到它以正确的原因失败；「测试立刻通过」是红旗 [3]。
4. **改测试凑绿**。现象：实现明明不对，测试却被放松了断言。根因：把测试当障碍。修法：失败时修代码；「修改测试让它通过」与「跳过重构」同列反模式，纪律被破坏就回滚到上一合法状态 [2]。
5. **为覆盖率写 trivial 测试**。现象：批量生成 getter/构造器/转发方法的测试。根因：把覆盖率当地板目标。修法：只在校验、规范化、派生、副作用处设测试 [1]。
6. **变更探测器**。现象：`assertEquals(5, Retries.MAX)` 每次有意修改都报警，真 bug 反而漏过。根因：测试锁的是决策不是行为。修法：改测行为——「失败调用重试 5 次且第 6 次不发生」[1]。
7. **grep 源码当测试**。现象：断言某文件包含某行文本。根因：只证明「源码是源码」。修法：跑工件，断言输出、副作用或退出码 [1]。
8. **mock 数据只造测试读的字段**。现象：单测绿，联调时下游读到被省略的字段静默失败。根因：partial mock。修法：mock 响应镜像完整的真实结构——所有文档化字段 [1]。
9. **mock 吞掉关键副作用**。现象：`@MockBean` 了仓库层，连带把权限读取、审计写入一起吞了，越权逻辑测不出来。根因：替换了测试依赖的副作用层。修法：只 mock 慢/外部层，被测行为依赖的副作用保持真实 [1]。
10. **假 RED**。现象：RED 阶段塞一个必然 panic 的占位测试应付流程。根因：把「失败」当成了目的。修法：RED 三问——是失败不是报错吗？失败信息符合预期吗？失败原因是功能缺失吗？报错（语法、import）即停 [2]。
11. **只跑自己那份测试文件就宣布完成**。根因：混淆任务范围与验证范围。修法：跑仓库全量命令，所有失败按名字上报，漏报等于篡改报告 [1]。
12. **BigDecimal 用 `equals` 断言金额**。现象：`assertEquals(new BigDecimal("90.00"), actual)` 因 scale 不同（`90.0000`）失败或误绿。根因：`BigDecimal.equals` 连 scale 一起比。修法：`compareTo` 或 AssertJ 的 `isEqualByComparingTo`。
13. **测试间共享可变静态状态**。现象：单跑绿、合跑挂。根因：静态单例、修改过的 env/时区没有恢复。修法：每个测试自建自清理；JUnit 默认每个方法新建测试实例，`static` 可变字段要格外当心 [8]；进程全局状态按「记录原值-精确还原-最小作用域」纪律处理 [7]。
14. **`@Disabled` 无理由堆积**。现象：跳过的测试没人认领。根因：跳过零成本。修法：`@Disabled` 必须带原因（JUnit 官方建议写明原因甚至 issue 号）[8]；CI 把关键用例的 skip 视同失败。

### 线上最常出事的

1. **静默 skip 的依赖型测试让回归直达生产**。现象：本地 `go test ./...` 全绿，缺 PostgreSQL/Redis 的用例其实一次都没跑。根因：skip 默认不红。修法：CI 补齐依赖服务，并像 canvas 那样把指定用例的 skip 机械地判为失败 [6]。
2. **flaky 靠重试掩盖**。现象：CI 偶发红，大家养成「重跑 merge」习惯。根因：修的是症状不是被等待的状态。修法：按 deepseek-harness 的 flake-masking 黑名单逐条排除，重试只留给文档化的瞬态外部依赖 [7]。
3. **套件超时脱离内环**。现象：全量 40 分钟，没人本地跑，bug 全靠 CI 甚至生产发现。根因：慢测试混进了单元层。修法：金字塔重新分家，慢的中/大测试挪到独立 lane，单元层保住分钟级 [17][19]。
4. **mock 与真实 API 漂移**。现象：升级依赖后 mock 还按旧签名工作，单测全绿、集成爆。根因：替身没有跟随真实实现演进。修法：替身镜像完整结构 [1]；协议级漂移交给集成与契约测试（一句话指「集成与契约测试」专题）。
5. **时钟与时区不确定**。现象：测试在开发机绿、CI 红，或月底/跨时区偶发。根因：`Instant.now()`/`LocalDate.now()` 直接内联。修法：注入 `Clock`（Java）或把时间作为参数传入（Go），测试用固定时钟。
6. **单元层被塞进 I/O**。现象：「单元测试」每次跑都要连真实数据库，秒级变分钟级再变不可用。根因：层间边界没守住。修法：按资源约束分类 [17]，I/O 型测试降级到中/大层并按 lane 预算超时 [7]。

## 7. 怎么验证

**本节的 Java 与 Go 命令未实跑（没有 Maven、JUnit 的 jar 与 Go 工具链）；bun 的红绿循环与变异检查是实跑，见下文。**

命令：

- Java（Maven）：`mvn test` 跑单元层；单类聚焦 `mvn -Dtest=RefundCalculatorTest test`（Surefire 文档的写法，也支持 `Class#method`）[13]。Surefire 默认只扫 `**/Test*.java`、`**/*Test.java`、`**/*Tests.java`、`**/*TestCase.java` 四个模式（匹配的是编译后的 `.class`）[13]——命名不合约定，测试根本不会被发现，这是「新测试没跑」的头号来源；集成测试的 `*IT.java` 归 Failsafe，边界见「集成与契约测试」专题。
- Go：`go test ./...`；聚焦 `go test -run '^TestRefundFor$' ./billing`；`-count=1` 绕过结果缓存；`go test -json` 的事件流可以用来计时找慢用例（canvas 的 CI 分片与计时 artifact 都基于它）[6]。
- Bun/TS：`bun test` 按 `*.test.*` 等模式发现文件，单用例默认超时 5000ms，`--timeout` 可调 [12]；聚焦 `bun test test/fine.test.ts`。

把「被跳过」当成失败：

- JUnit：`@Disabled` 必须带 reason [8]；CI 上另外汇总 skipped 计数，关键用例 skip 即红——canvas 用一个硬编码五元组的 Python 脚本核对 `go test -json` 事件流，skip 视同失败 [6]。
- Go：`t.Skip` 会进 skipped 统计，CI 侧核对；不要用 `t.Skip` 躲断言失败。

时长预算（判断）：单元层全量分钟级，超过 10 分钟就该分家；单用例超时显式设置（bun 默认 5 秒 [12]；JUnit `@Timeout`/配置参数 [8]）；CI job 留兜底超时防止挂死占住 Runner（canvas 用 30 分钟）[6]。

覆盖率当护栏而不是目标：行覆盖只证明「行跑过」，必要不充分 [7]；门槛是仓库策略而非 TDD 教义——wshobson 的模板给行覆盖 80%、分支 75% [2]，deepseek-harness 给 per-file 100% [7]，差异本身就是答案：按团队运营能力选，别照抄数字。真正的地板是变异检查：Java 用 PIT（`mvn test-compile org.pitest:pitest-maven:mutationCoverage`，变异被杀比例即测试质量）[14]；TS 用 Stryker（JS/TS/C#/Scala 多语言变异框架）[15]；Go 用 gremlins（GitHub go-gremlins/gremlins，「A mutation testing tool for Go」）[16]。三者都比行覆盖贵，按仓库核心域定点跑。

红绿循环的实跑证据（bun，实跑）[20]：先写 `fine.test.ts`（逾期罚金：当日 0、前 7 天每天 0.5、第 8 天起每天 1、封顶 50、负数抛 `RangeError`；期望值全部手推），被测的 `fine.ts` 是占位的 `return 0`：

```text
$ bun test
  1 pass
  4 fail          # Expected: 1.5 / Received: 0 …"Received function did not throw"
  Ran 5 tests across 1 file. [102.00ms]
$ bun test >/dev/null; echo $?   # 退出码 1
```

失败原因是断言失败（功能缺失）而非 import 报错，RED 成立——注意占位实现让「当日 0」一条通过了，单条通过不代表套件绿。补最小实现后：

```text
$ bun test
  5 pass
  0 fail
$ echo $?   # 退出码 0，GREEN 成立
```

变异检查实跑：把实现里的 `0.5` 改成 `0.4`，`bun test` 变成 `3 pass / 2 fail`（「3 天收 1.5」「10 天收 6.5」两条红）、退出码 1；改回全绿。手推字面量的期望值抓住了这次变异。

给 Agent 一段代码补测试时的验收清单：

1. 先发现仓库自己的测试命令与命名约定，用聚焦命令进循环、全量命令收尾，不默认 `npm test`/`mvn test` [3]。
2. 每个新测试能说出「哪个生产代码 bug 会让它失败」[1]。
3. 期望值是手推字面量，不由被测代码计算 [1]。
4. 亲眼看每个新测试失败，且失败原因是功能缺失 [1][2]。
5. mock 只在慢/外部/不确定边界；mock 响应镜像完整结构 [1][7]。
6. 修 bug 先有复现测试，看过它失败再修 [3]。
7. 收尾前跑全量套件，所有失败按名字上报；不做「重跑一遍求安心」——代码没变，重跑不增加信息 [1][3]。
8. 心理变异检查：错常量、错分支、漏副作用、空返回、漏校验，各有一个测试能抓住 [1]。

## 8. 什么时候不该这么做

- 抛弃式原型、一次性脚本、纯配置、无行为影响的静态内容：TDD 与单元测试都是负收益 [1]。
- 探索期 spike：允许先写实现探路，但探完要「删掉重来」转成 TDD，或明确标记丢弃；「留作参考」就是测试后写 [1]。
- 高层测试足够快、可靠、便宜时，金字塔可以反例——Fowler 自己说明金字塔的前提是宽栈测试昂贵；前提不成立时不必机械凑低层数量 [17]。
- CRUD 透传与框架粘合层：测了只证明框架在工作，去测你的边界契约（路由、SQL、payload）[1]。
- 没有 CI 或本地没有一键跑通命令的仓库：先立命令与门禁，再谈写多少测试；没有裁决点的测试写出来只是摆设。
- per-file 100% 覆盖率门：需要专门的豁免管理、棘轮与持续运营；小团队照抄会把精力从领域逻辑转向补覆盖数字 [7]。

## 面试追问

1. **状态验证与行为验证怎么选？**——默认状态验证（断言结果与落账内容）；行为验证只在交互本身是契约的边界（通知、扣款、发布事件）用 `verify`。Fowler：stub 用状态验证、mock 用行为验证，mockist 测试与实现耦合更紧、重构更易碎，他自己是经典派 [18]。
2. **重构会不会把好测试改碎？**——好测试断言行为，重构不该碎；碎了说明断言进了实现细节（ORDER BY、私有结构、常量值）。变更探测器每次有意修改都报警、真 bug 反而漏过，是要拆掉的测试 [1]。
3. **覆盖率 100% 为什么还不够？**——行覆盖只证明行执行过，不证明断言存在或正确；变异测试补这一层：变异存活率暴露「跑了但没守住」的代码 [14][7]。
4. **什么时候用 mock 是对的？**——慢、外部、不确定（网络、网关、时钟、LLM adapter），且只 mock 那一层；mock 响应要镜像完整结构，防漂移靠契约测试兜底 [1][7]。
5. **TDD 的 RED 能不能跳过？**——不能。没看过失败就不知道测试能否失败、失败原因是否正确；「测试后写也能达到同样目的」是 superpowers 逐条驳斥的头号合理化借口：后写测试验证的是你记得的用例 [1]。

## 来源

1. [oss] obra/superpowers（MIT），快照 commit `522986d`：`superpowers/skills/test-driven-development/SKILL.md`（Iron Law、红绿重构、Verify RED 三问、全量套件义务、合理化对照表、完工清单）、`superpowers/skills/test-driven-development/writing-good-tests.md`（Name the Break 与门禁函数、镜像断言、mock 门禁、变异检查、坏测试信号）、`superpowers/skills/verification-before-completion/SKILL.md`（Claim/Requires/Not Sufficient 表、回归测试红绿验证）
2. [oss] wshobson/agents（MIT），快照 commit `36715e2`：`plugins/tdd-workflows/commands/tdd-red.md`（RED 行为规则、失败原因核对）、`plugins/tdd-workflows/commands/tdd-cycle.md`（三阶段校验清单、反模式、Failure Recovery）、`plugins/unit-testing/commands/test-generate.md`（`assert result is not None` 式恒真断言模板，作反例）
3. [oss] addyosmani/agent-skills（MIT），快照 commit `57d90c8`：`agent-skills/skills/test-driven-development/SKILL.md`（先发现技术栈、Prove-It 模式、金字塔与 80/15/5、小/中/大资源约束、测状态不测交互、DAMP、替身偏好序、反模式表、红旗清单）
4. [oss] Snailclimb/JavaGuide（Apache-2.0），快照 commit `2396368`：`docs/system-design/basis/unit-test.md`（为什么写单元测试、JUnit+Mockito 与 Spock 对比、五条个人建议）
5. [oss] microsoft/skills（MIT），快照 commit `97ff865`：`Agents.md:69-89`（Goal-Driven Execution：把任务改写成「写测试复现它，再让它通过」的可验证目标）
6. [oss] ddcat-ai/open-ai-canvas（MIT），快照 commit `037b58332f972d37f3d37f5ac29c629d664079d4`：`AGENTS.md`（验证纪律、独立 HTML 不能作为通过证据）、`.github/scripts/check-dependency-tests.py`（skip 视同失败）、`.github/workflows/quality.yml`（静默跳过清单注释、`go test -json` 分片与计时）、`open-ai-canvas/scripts/verify-before-push.mjs`（本地镜像 CI 分片）、`backend/internal/database/agent_history_upgrade_test.go`、`backend/internal/app/admin_channel_test.go`、`web/package.json`、`web/src/lib/drama/storyboard.test.ts`
7. [oss] deepseek-ai/deepseek-harness（MIT），快照 commit `841f76d3c51966375ebed9b25512ebce4ac02079`：`AGENTS.md`（命令清单、证据匹配表面、「Tests describe behavior」）、`docs/testing.md`（覆盖率门哲学、with-key 政策、mock 边界、verify the world、guard 要见红）、`.agents/skills/dsh-ci-test-reliability/SKILL.md`（进程全局状态纪律、flake-masking 黑名单）、`vitest.config.ts`（豁免设错值即抛错）
8. [doc] JUnit 5 User Guide 5.13.4 —— https://docs.junit.org/5.13.4/user-guide/index.html （`assertThrows`/`assertThrowsExactly`、`@ParameterizedTest`+`@CsvSource`、`@TempDir`、`@Disabled` reason 建议、并行执行配置、Spring Boot `spring-boot-starter-test` 内置 JUnit Jupiter/AssertJ/Mockito、Maven Surefire 默认类名模式）
9. [doc] JUnit 官网与当前文档站 —— https://junit.org/ 、https://docs.junit.org/current/user-guide/index.html （当前代为 JUnit 6，文档版本 6.1.3；JUnit 5.13 仍是广泛部署的 5.x 版本）
10. [doc] Mockito —— 当前版本 5.25.0：https://javadoc.io/doc/org.mockito/mockito-core ；`Strictness` javadoc 与 `MockitoExtension` 源码取自 https://github.com/mockito/mockito/blob/main/mockito-core/src/main/java/org/mockito/quality/Strictness.java 与 `mockito-extensions/mockito-junit-jupiter`（`MockitoExtension()` 默认 `Strictness.STRICT_STUBS`；`org.mockito.exceptions.misusing.UnnecessaryStubbingException`）
11. [doc] Go `testing` 包文档（go1.27.5）—— https://pkg.go.dev/testing （`TestXxx` 约定与 `_test.go`、`t.Parallel`、`t.Cleanup`、`t.Helper`、`t.Run` 层级子测试）
12. [doc] Bun CLI `bun test` 文档（v1.4.5）—— https://bun.com/docs/cli/test （`*.test.*` 等发现模式、Jest 兼容 API、`--timeout` 默认 5000ms）
13. [doc] Maven Surefire Plugin，Inclusions and Exclusions of Tests（3.7.0 文档）—— https://maven.apache.org/surefire/maven-surefire-plugin/examples/inclusion-exclusion.html （默认 `**/Test*.java` 等四个 include 模式，匹配 `.class`）
14. [doc] PIT —— https://pitest.org/ 、https://pitest.org/quickstart/maven/ （Java/JVM 变异测试：变异被杀/存活、质量用杀死百分比衡量；Maven 入口 `mvn test-compile org.pitest:pitest-maven:mutationCoverage`，HTML 报告在 `target/pit-reports/`）
15. [doc] Stryker Mutator —— https://stryker-mutator.io/ （「Stryker has support for JavaScript & TypeScript, C# and Scala」）
16. [doc] go-gremlins/gremlins —— https://github.com/go-gremlins/gremlins （「A mutation testing tool for Go」；核对时未归档，仍有提交）
17. [doc] Martin Fowler, Test Pyramid —— https://martinfowler.com/bliki/TestPyramid.html （Cohn 2009《Succeeding with Agile》出处、冰激凌筒反模式、高层失败先用单测复现、金字塔前提可反例）；Google SWE Book ch11 —— https://abseil.io/resources/swe-book/html/ch11.html （80/15/5 按scope、小/中/大按资源约束）
18. [doc] Martin Fowler, Mocks Aren't Stubs —— https://martinfowler.com/articles/mocksArentStubs.html （state vs behavior verification、stub/mock 区分、mockist vs classical TDD 及其对实现耦合的保留意见）
19. [doc] Google Testing Blog, "Just Say No to More End-to-End Tests"（Mike Wacker, 2015-04-22）—— https://testing.googleblog.com/2015/04/just-say-no-to-more-end-to-end-tests.html （E2E 慢/flaky/难定位/组合爆炸；保留金字塔形状）
20. [exp] bun 红绿循环与变异检查实跑：两个文件为 `fine.test.ts`（5 条手推期望值的测试）与 `fine.ts`（被测实现），步骤与输出见「怎么验证」——`bun test` 先 1 pass/4 fail（退出码 1），补最小实现后 5 pass/0 fail（退出码 0），变异 `0.5→0.4` 后 2 fail（退出码 1），还原全绿
21. [exp] 用 JDK 21 的 `javac` 编译第 4 节的两个 Java 生产类，再用临时入口调用：付款后 0 与 24 小时返回 `100.00`，25 与 240 小时返回 `90.0000`（scale 为 4，与 `90.00` 做 `compareTo` 为 0），落账字符串分别是 `order-1=100.00` 与 `order-1=90.0000`；已取消的订单返回 0 且不落账，已完成的订单抛 `IllegalStateException`；`RefundNotifier.Service` 在金额为 0 时不调用通知。测试类依赖的 jar 本机没有，没有编译

## 延伸阅读

- 《Succeeding with Agile》（Mike Cohn）——测试自动化金字塔的原始出处
- 《xUnit Test Patterns: Refactoring Test Code》（Gerard Meszaros）——测试替身术语体系（dummy/fake/stub/spy/mock）
- 《Working Effectively with Legacy Code》（Michael Feathers）——特征测试与接缝
- 《Software Engineering at Google》（Winters, Manshreck, Wright）——测试规模、80/15/5、防脆弱测试四类生产变更
