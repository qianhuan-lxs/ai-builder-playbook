# 状态机：迁移规则一处收口，并发正确性交给数据库仲裁，终态之后的请求按重放分类

> 解决什么问题：业务对象有一组状态和一组允许的迁移，规则只写在一处；迁移在并发、重复回调、人工修复下不被跳过，副作用不重复、不丢失。
> 何时读：同一个「能不能 X」的判断写进了两处且开始互相矛盾；要接支付回调、审批、工单这类会重放的外部状态源；评审 AI 生成的 enum 加 if 校验代码。
> 核对时的版本：jeepay `e1ac908`、ruoyi-vue-pro `5fdb85d`、killbill `66ad031`、redmine `59a66ef`、chatwoot `c9204f1`、bullmq `dd6439c`、open-ai-canvas `037b5833`、saleor `f2f4d44`。全部对照快照源码，未引官方文档。
> 状态：定稿

## 1. 先判断：用不用，用哪种

**信号**：一个字段的取值决定其他字段和后续动作是否合法（能不能退款、能不能重试）；「能不能 X」的判断在两处出现且已经漂移；外部会重复推送同一事件（支付回调、渠道通知、审批撤回）；要回答「谁在什么时候把它从 A 改成了 B」。

**最土写法**：一个状态列，各入口自己 if 判断再 set。chatwoot 是活标本：模型上有 enum，迁移散在各服务对象，`toggle_status` 里留着作者自己的批注「FIXME: implement state machine with aasm」[5]（`app/models/conversation.rb:178-183`）——规则写两处之后，作者自己都不再信任这处判断。

| 变体 | 什么时候选 | 弱点 |
| --- | --- | --- |
| 状态枚举 + 服务层守卫：模型集中 `isUnpaid` 这类判断，服务层校验后 set | 迁移单调、入口少、状态少 | 校验与写入是两步，漏一处校验靠 review 兜底；ruoyi 把判断集中在枚举上、迁移仍散在服务方法 [2]（`TradeOrderStatusEnum.java:20-26,44-45`） |
| 具名迁移方法 + 条件更新：一条迁移一个方法，来源状态写进 UPDATE 的 WHERE | 正确性敏感（支付、退款、库存） | 迁移图隐式散在方法名里，没有一张总表；jeepay 五条迁移五个方法 [1]（`service/impl/PayOrderService.java:58-121`） |
| 校验器 + CAS：先查业务前提，再 `WHERE status = 旧值` 提交，0 行报冲突 | 业务前提多且并发高（支付回调改单） | 校验读到的快照可能在提交前过期，CAS 是最后一道闸不是唯一一道；ruoyi 的 updateOrderPaid [2]（`TradeOrderUpdateServiceImpl.java:311-350`） |
| 迁移规则是数据：迁移表按角色、类型配置，执行器统一校验 | 运营要按角色改流程，不能等发版 | 误配置没有编译期拦截；redmine 的 WorkflowTransition 表 [4]（`issue_status.rb:59-78`） |
| 事件源迁移：每次迁移记一条事件，状态由事件推出来 | 要回放、对账、处理迟到事件（订阅、钱） | 重建逻辑自身要有防御；killbill 从事件行重建 transitions [3]（`DefaultSubscriptionBase.java:952-972`） |
| 引擎级：迁移是一个原子脚本，带锁与错误码 | 多 worker 抢同一对象、跨进程 | 脚本即迁移表，可读性最差；bullmq 的 moveToFinished Lua [6]（`moveToFinished-14.lua:3-5,51-55`） |

判断：选哪种变体不看状态个数，看「谁有权改规则」——代码迁移（开发发版）、数据迁移（运营配置）、事件重放（审计对账）。语言侧：Go 的小状态机一个 switch 加显式迁移表就够，行为差异大、迁移复杂才拆成接口加状态类型；TS 用 discriminated union 把非法状态拦在编译期。真正拉开生产可用差距的不是结构，是第 3 段的并发、副作用、终态三道题。

## 2. AI 最常写错的

| 错写 | 改成 | 为什么 |
| --- | --- | --- |
| 读出实体、if 判断来源状态、直接 update 保存 | 条件更新 `WHERE status = 旧值`，检查影响行数 | 两步之间状态可能已被并发改掉；jeepay 每条迁移把来源状态放进 WHERE [1]（`service/impl/PayOrderService.java:76-86`） |
| 影响行数为 0 当成功吞掉 | 0 行是信号：并发冲突报错，终态重放按幂等返回 | ruoyi 0 行抛模块错误码 [2]（`TradeOrderUpdateServiceImpl.java:335-341`）；jeepay 0 行映射成「更新失败」响应返回渠道 [1]（`ChannelNoticeController.java:247-249`） |
| 终态后收到重复回调，一律抛异常 | 按内容分：同一凭据静默返回成功，凭据不一致才告警 | ruoyi 支付单号相同直接 return，不同才抛 [2]（`TradeOrderUpdateServiceImpl.java:314-323`） |
| 通知、发消息与迁移放同一个事务 | 库内副作用同事务，库外副作用提交后异步 | chatwoot 状态事件全挂 after_update_commit [5]（`app/models/conversation.rb:148,286-291`）；open-ai-canvas 终态与资产登记同事务，注释写明不许对画布暴露假成功 [7]（`repository_tasks.go:220-251`） |
| 状态写完紧接着直接请求上游 | 先落库「待发送」，认领条件保证只有一个调用方发得出去 | open-ai-canvas 上游取消先落库再发请求，注释写明 [7]（`repository_tasks.go:317-336`） |
| 迁移校验写在 controller | 校验与迁移下沉到服务层或模型 | controller 校验挡不住定时任务、回调这些别的入口；redmine 把无权限的目标状态直接从表单属性里删掉 [4]（`issue.rb:619-625`） |
| 每个入口各写一遍「能不能取消」 | 判断集中在守卫方法或唯一迁移入口 | ruoyi 在枚举上集中 isXXX，注释写明动机是「方便找到某一类判断，哪些业务正在使用」[2]（`TradeOrderStatusEnum.java:44-45`） |
| 内存对象改完状态一把存回，不带乐观条件 | 写路径带乐观条件：`WHERE status = ? AND updated_at = ?` 或版本号 | 读到的快照在写回前可能过期；open-ai-canvas 排队取消连 updated_at 快照一起比 [7]（`repository_tasks.go:294-297`） |
| 迟到的旧 worker 拿旧快照覆盖新状态 | 每个写路径带持有者与租约未过期条件 | open-ai-canvas 全部任务写路径过 taskLeaseWriter 守卫 [7]（`repository_tasks.go:198-203`） |
| 审计日志手写在迁移点里 | 迁移入口统一挂日志切面或钩子 | 手写必漏；ruoyi 用 @TradeOrderLog 注解由 AOP 记录前后状态与操作者 [2]（`TradeOrderLogAspect.java:64-93`） |
| 强制修复复用普通迁移入口 | 强制路径单独入口，记操作者与来源 | open-ai-canvas 取消记 cancellation_source/actor 列 [7]（`repository_tasks.go:304-311`）；人工恢复用独立租约前缀 [7]（`repository_tasks.go:148-169`） |
| 迁移失败无限重试 | 重试有上限，超限转失败态并记录原因 | bullmq stalled 次数超过上限就强制失败并写失败原因 [6]（`moveStalledJobsToWait-9.lua:75-96`） |

## 3. 落地时必须回答的问题

| 问题 | 真实项目怎么选 | 取舍 |
| --- | --- | --- |
| 迁移规则归谁所有 | jeepay 一个具名方法一条 [1]（`service/impl/PayOrderService.java:58-121`）；ruoyi 判断集中在状态枚举 [2]（`TradeOrderStatusEnum.java:44-45`）；redmine 规则是数据，按角色×跟踪器×作者/经办人配置 [4]（`issue_status.rb:59-78`）；killbill 迁移类型是枚举、状态由事件推出 [3]（`SubscriptionBaseTransitionType.java:22`） | 规则放代码可评审，放数据库可运营改；先回答「谁改规则、改错谁来发现」再选 |
| 并发下谁保证迁移不被跳过 | jeepay、ruoyi、open-ai-canvas 都用条件更新加影响行数 [1]（`service/impl/PayOrderService.java:76-86`）[2]（`TradeOrderMapper.java:35-38`）[7]（`repository_tasks.go:253-264`）；saleor 用 select_for_update 锁行再改 [8]（`payment/gateway.py:82-89`）；bullmq 在 Lua 里先比锁 token [6]（`removeLock.lua:1-19`） | 条件更新最便宜；锁行适合读改多字段的长临界区；脚本原子性最高但要维护错误码 |
| 0 行影响怎么处理 | jeepay 响应「更新失败」文本给渠道 [1]（`ChannelNoticeController.java:247-249`、`AbstractChannelNoticeService.java:50-52`）；ruoyi 抛模块错误码 [2]（`TradeOrderUpdateServiceImpl.java:340`）；open-ai-canvas 返回哨兵错误 ErrTaskStateConflict，文案即用户提示 [7]（`repository/repository.go:20`） | 同样 0 行，重放与冲突的处理不同；先分清再定口径 |
| 副作用放哪 | open-ai-canvas 库内副作用与终态同事务 [7]（`repository_tasks.go:220-251`）；chatwoot 通知挂 after_update_commit [5]（`app/models/conversation.rb:148,286-291`）；jeepay 状态先落库，分账与商户通知在状态成功之后 [1]（`PayOrderProcessService.java:48-62`）；ruoyi handlers 在 CAS 成功后、同一事务内执行 [2]（`TradeOrderUpdateServiceImpl.java:343-345`） | 库内的随事务走保原子；库外的随事务走会双发，提交后走要补「谁发过」的凭据 |
| 历史与审计 | killbill transitions 从事件行重建，审计与回放同源 [3]（`DefaultSubscriptionBase.java:952-972`）；ruoyi AOP 记录前后状态 [2]（`TradeOrderLogAspect.java:64-93`）；chatwoot 用 saved_change_to_status? 驱动事件 [5]（`app/models/conversation.rb:397-405`）；open-ai-canvas 把取消来源与操作者写成列 [7]（`repository_tasks.go:304-311`） | 事件行可回放但贵；列快照便宜但只能查不能重演 |
| 终态与重放 | killbill 把 CANCEL/EXPIRED 之后的事件全部丢弃，注释点名两个数据完整性 issue [3]（`DefaultSubscriptionBase.java:1111-1141`）；ruoyi 同凭据重放静默成功 [2]（`TradeOrderUpdateServiceImpl.java:314-323`）；jeepay 只有 STATE_ING 才迁移，终态后的回调跳过更新直接走通知 [1]（`ChannelNoticeController.java:230-254`）；saleor inactive 支付直接抛 PaymentError [8]（`payment/gateway.py:74-80`） | 幂等成功与显式拒绝都有人选；按回调内容分，不按入口心情分 |
| 强制迁移与人工修复 | open-ai-canvas 人工恢复只锁失败任务、独立租约前缀、未过期不可抢占 [7]（`repository_tasks.go:148-169`）；ruoyi 系统自动收货与会员收货共用一个 CAS [2]（`TradeOrderUpdateServiceImpl.java:552-570`）；killbill 的 UNCANCEL 是一等迁移类型 [3]（`SubscriptionBaseTransitionType.java:39-42`）；bullmq stalled 超限强制失败 [6]（`moveStalledJobsToWait-9.lua:75-96`） | 强制路径可以绕规则，但必须留痕并有并发防护，否则绕过的那笔就是坏数据 |
| 非法迁移怎么报错 | bullmq Lua 数字码映射成类型化错误 [6]（`finished-errors.ts:29-46`）；ruoyi 模块错误码 [2]（`TradeOrderUpdateServiceImpl.java:340`）；open-ai-canvas 哨兵错误加用户文案 [7]（`repository/repository.go:20`）；saleor PaymentError 带原因文本 [8]（`payment/gateway.py:76-78`） | 错误类型是 API 的一部分；调用方要能区分「冲突重试」「非法请求」「系统错误」 |
| 谁有权触发迁移 | redmine 迁移表按角色×跟踪器×作者/经办人查 [4]（`issue_status.rb:64-78`）；open-ai-canvas 迁移条件带 user_id [7]（`repository_tasks.go:289-291`）；redmine 对无权限目标状态直接删属性不报错 [4]（`issue.rb:619-625`） | 权限做成迁移条件的一部分，就不存在「某个入口忘了查权限」这类洞 |
| 怎么测 | open-ai-canvas 有租约 fencing 测试：旧 owner 的每种写入在租约过期并被接手后全部失败 [7]（`task_lease_fencing_test.go:14-60`）；bullmq 断言锁不匹配的 moveToFinished 抛指定错误 [6]（`worker.redis.test.ts:479`）；killbill 取消后撤销再走完周期 [3]（`TestUserApiCancel.java:240-252`） | 状态×事件全组合逐格断言，外加并发对撞；只测 happy path 的状态机一定漏终态重放 |

## 4. 真实项目的落地骨架

**jeepay**：`jeepay-service/src/main/java/com/jeequan/jeepay/service/impl/PayOrderService.java:75-86`（commit `e1ac908`）

```java
    /** 更新订单状态  【支付中】 --》 【支付成功】 **/
    public boolean updateIng2Success(String payOrderId, String channelOrderNo, String channelUserId){

        PayOrder updateRecord = new PayOrder();
        updateRecord.setState(PayOrder.STATE_SUCCESS);
        updateRecord.setChannelOrderNo(channelOrderNo);
        updateRecord.setChannelUser(channelUserId);
        updateRecord.setSuccessTime(new Date());

        return update(updateRecord, new LambdaUpdateWrapper<PayOrder>()
                .eq(PayOrder::getPayOrderId, payOrderId).eq(PayOrder::getState, PayOrder.STATE_ING));
    }
```

一句话：具名迁移方法的全部骨架——来源状态写在 WHERE 里，返回值就是「迁移是否发生」，并发正确性由这一条 UPDATE 的原子性承担 [1]。

**open-ai-canvas**：`backend/internal/repository/repository_tasks.go:253-264`（commit `037b5833`）

```go
func (r *Repository) UpdateTaskTerminalState(id string, owner string, expected model.TaskStatus, status model.TaskStatus, stage string, errorText string, completedAt time.Time) (bool, error) {
	result := taskLeaseWriter(r.db.Model(&model.Task{}), owner).
		Where("id = ? AND status = ?", id, expected).
		Updates(map[string]any{
			"status": status, "stage": stage, "error": errorText, "completed_at": &completedAt,
			"lease_owner": "", "lease_expires_at": nil, "updated_at": completedAt,
		})
	return result.RowsAffected == 1, result.Error
}
```

一句话：终态迁移的 CAS 语义——期望状态加租约持有者双条件，0 行返回 false 让调用方决策；taskLeaseWriter（`repository_tasks.go:198-203`）给每个写路径补上「持有者且租约未过期」[7]。

**bullmq**：`src/commands/includes/removeLock.lua:1-19`（commit `dd6439c`）

```lua
local function removeLock(jobKey, stalledKey, token, jobId)
  if token ~= "0" then
    local lockKey = jobKey .. ':lock'
    local lockToken = rcall("GET", lockKey)
    if lockToken == token then
      rcall("DEL", lockKey)
      rcall("SREM", stalledKey, jobId)
    else
      if lockToken then
        -- Lock exists but token does not match
        return -6
      else
        -- Lock is missing completely
        return -2
      end
    end
  end
  return 0
end
```

一句话：引擎级迁移的守门函数——状态迁移前先比锁 token，锁易主与锁丢失是两个不同错误码，客户端按码区分「该放弃」还是「查数据完整性」[6]。

## 5. 真实项目怎么做

| 项目 | 位置 | 做法 | 取舍 |
| --- | --- | --- | --- |
| jeepay | `jeepay-service/src/main/java/com/jeequan/jeepay/service/impl/PayOrderService.java:58-121` | 五条迁移五个具名方法，来源状态写进 WHERE，返回布尔 | 加迁移是照抄一个三行模板方法；迁移图没有总表，靠方法名约定 [1] |
| jeepay | `jeepay-payment/src/main/java/com/jeequan/jeepay/pay/ctrl/payorder/ChannelNoticeController.java:230-254` | 回调入口只对 STATE_ING 做迁移；终态后的回调跳过更新直接走通知下游 | 正确性交给数据库仲裁，重复回调是重放不是错误 [1] |
| ruoyi-vue-pro | `yudao-module-mall/yudao-module-trade/src/main/java/cn/iocoder/yudao/module/trade/service/order/TradeOrderUpdateServiceImpl.java:311-350` | 支付回调：同支付单号重放静默成功，不同单号报错；CAS 0 行抛模块错误码 | 幂等与错误是两个分支，只做其一都会在重放事故里放大 [2] |
| ruoyi-vue-pro | `yudao-module-mall/yudao-module-trade/src/main/java/cn/iocoder/yudao/module/trade/framework/order/core/aop/TradeOrderLogAspect.java:64-93` | @TradeOrderLog 注解加 AOP 记录迁移前后状态与操作者 | 审计收口在切面，迁移点不用手写；漏标注解就没日志，review 按入口数 [2] |
| ruoyi-vue-pro | `yudao-module-mall/yudao-module-trade/src/main/java/cn/iocoder/yudao/module/trade/dal/mysql/order/TradeOrderMapper.java:35-38` | 全部状态写入收口到 mapper 的一个 `updateByIdAndStatus` CAS 方法 | 迁移入口唯一后，grep 一个方法名就能数出全部调用方；别处绕开它直接 update 就是洞 [2] |
| killbill | `subscription/src/main/java/org/killbill/billing/subscription/api/user/DefaultSubscriptionBase.java:1111-1141` | CANCEL/EXPIRED 之后的事件全部丢弃，注释点名两个线上数据完整性 issue | 终态防御放在重建处一处做，而不是每个入口各防一次 [3] |
| killbill | `subscription/src/main/java/org/killbill/billing/subscription/api/user/DefaultSubscriptionBase.java:952-972` | 状态由排序后的事件行重建，transitions 是派生对象 | 审计与回放免费得到；代价是重建路径自身要防御脏数据 [3] |
| chatwoot | `app/models/conversation.rb:178-183` | enum 加服务对象分发，toggle_status 作者自注「FIXME: implement state machine with aasm」 | 枚举粒度够用时也会欠债；迁移散了之后撤回语义要靠人记 [5] |
| chatwoot | `app/models/conversation.rb:148,286-291` | 状态变更事件全部挂 after_update_commit | 事务回滚不会有幽灵通知；代价是投递失败要自己补机制 [5] |
| redmine | `app/models/issue_status.rb:59-78` | 迁移规则是 WorkflowTransition 表数据，按角色、跟踪器、作者/经办人组合过滤 | 无权限目标状态直接从表单消失（`issue.rb:619-625`），是有意的属性级授权语义 [4] |
| bullmq | `src/commands/moveToFinished-14.lua:51-55`、`src/classes/finished-errors.ts:29-46` | 迁移脚本返回数字错误码，统一映射成类型化错误 | 错误码是 API 的一部分；多个后端共用同一套错误语义 [6] |
| bullmq | `src/commands/moveStalledJobsToWait-9.lua:75-96` | worker 失联的 job 重回等待态，stalled 计数超限强制失败并写失败原因 | 系统强制迁移要有上限与留痕，否则故障循环会在两个状态间永久震荡 [6] |
| open-ai-canvas | `backend/internal/repository/repository_tasks.go:60-108` | 任务领取：PostgreSQL 用 FOR UPDATE SKIP LOCKED 锁行，SQLite 用条件更新并查 RowsAffected | 同一语义按数据库能力两种实现；注释写明「任务领取以数据库租约为真相」[7] |
| open-ai-canvas | `backend/internal/repository/repository_tasks.go:289-315` | 取消按期望状态 CAS；排队取消连 updated_at 快照一起比，取消来源与操作者写成列 | 用户、内部、排队快照三种取消语义都收在同一处变形，不各自写 UPDATE [7] |
| saleor | `saleor/payment/gateway.py:74-89` | require_active_payment 与 with_locked_payment 两个装饰器统一守卫 | 守卫与锁进装饰器，入口不可能漏；锁住的是行，长事务要自己评估 [8] |
| saleor | `saleor/payment/lock_objects.py:15-26` | 迁移涉及订单与交易项两个实体时，按固定路径一起 select_for_update | 多实体迁移先锁谁要有约定，乱序加锁等死锁；锁路径集中一处可查 [8] |

## 6. 怎么验证

- **矩阵测试**：列出全部状态与全部事件，逐格构造数据调用迁移入口，每格断言两种结果之一——迁移到预期状态，或返回明确的冲突/非法错误。出现「不报错但也没变」的格子就是漏了守卫。
- **并发对撞**：两个 goroutine/线程对同一行同时做同一迁移，断言恰好一个成功一个 0 行；再对终态后的重放断言幂等分支。
- **fencing 回归**：open-ai-canvas 的 `task_lease_fencing_test.go:14-60` 是模板——旧 worker 的续租、推进、终态、完成在租约过期并被新 worker 接手后必须全部失败 [7]。
- **锁语义**：bullmq 的 `worker.redis.test.ts:479` 断言锁不匹配的 moveToFinished 抛「Lock mismatch ... from active」[6]。
- **迁移回放**：killbill 的 `TestUserApiCancel.java:240-252` 取消后撤销、再走完月末切换，验证事件重放后的状态 [3]。
- **开闭实测**：新增一条迁移，数改动点。jeepay 是照抄一个模板方法 [1]；如果还要改分发处或别的入口，说明迁移没有真正收口。
- **矩阵的载体**：把「状态×事件×期望」写成参数化测试的表，循环断言；新增状态或事件只加行。逐格手写断言的矩阵测试，第二个状态之后必然漏格。

## 7. 什么时候不该这么做

- 两三个状态、迁移单调，各一行 if 能说清：状态类或引擎是仪式，一个布尔或时间戳列就是全部。
- 状态是从别的东西推出来的（金额、事件序列）：别把派生状态存成列再手工同步。killbill 从事件行重建状态 [3]（`DefaultSubscriptionBase.java:952-972`），saleor 的交易金额由事件计算（`transaction_item_calculations.py:329`）——先确认它是派生的，再决定不存。
- 单入口、单实例、单写者：条件更新就是全部，不要为「以后可能有别的流程」把迁移表搬进数据库。redmine 配置化的前提是运营真的按角色×类型改规则 [4]。
- 「多个变体」其实是同一迁移加不同参数：ruoyi 的系统自动收货与会员收货共用一个 CAS 实现 [2]（`TradeOrderUpdateServiceImpl.java:552-570`），没有按变体复制迁移方法。
- 迁移之外的业务规则（VIP 才能取消、金额上限）：放进守卫方法或策略，别撑进迁移表。

## 面试追问

- 影响行数为 0 一定是并发冲突吗？→ 不一定，终态重放也会 0 行。jeepay 返回「更新失败」响应给渠道 [1]（`ChannelNoticeController.java:247-249`）；ruoyi 按回调内容分幂等与告警 [2]（`TradeOrderUpdateServiceImpl.java:314-323`）
- 状态机为什么常和事件溯源一起出现？→ 状态成为事件的投影，审计与回放同源；killbill 从事件行重建 transitions [3]（`DefaultSubscriptionBase.java:952-972`）
- 副作用为什么放提交后？→ 事务回滚撤不回已发出的通知；chatwoot 挂 after_update_commit [5]（`app/models/conversation.rb:148`）

## 来源

- [1] [oss] jeequan/jeepay，LGPL-3.0，commit `e1ac908`。`jeepay-core/src/main/java/com/jeequan/jeepay/core/entity/PayOrder.java`、`jeepay-service/src/main/java/com/jeequan/jeepay/service/impl/PayOrderService.java`、`jeepay-payment/src/main/java/com/jeequan/jeepay/pay/ctrl/payorder/ChannelNoticeController.java`、`jeepay-payment/src/main/java/com/jeequan/jeepay/pay/service/PayOrderProcessService.java`、`jeepay-payment/src/main/java/com/jeequan/jeepay/pay/channel/AbstractChannelNoticeService.java`。https://github.com/jeequan/jeepay
- [2] [oss] YunaiV/ruoyi-vue-pro，MIT，commit `5fdb85d`。`yudao-module-mall/yudao-module-trade-api/src/main/java/cn/iocoder/yudao/module/trade/enums/order/TradeOrderStatusEnum.java`、`yudao-module-mall/yudao-module-trade/src/main/java/cn/iocoder/yudao/module/trade/service/order/TradeOrderUpdateServiceImpl.java`、`yudao-module-mall/yudao-module-trade/src/main/java/cn/iocoder/yudao/module/trade/dal/mysql/order/TradeOrderMapper.java`、`yudao-module-mall/yudao-module-trade/src/main/java/cn/iocoder/yudao/module/trade/framework/order/core/aop/TradeOrderLogAspect.java`。https://github.com/YunaiV/ruoyi-vue-pro
- [3] [oss] killbill/killbill，Apache-2.0，commit `66ad031`。`api/src/main/java/org/killbill/billing/subscription/api/SubscriptionBaseTransitionType.java`、`subscription/src/main/java/org/killbill/billing/subscription/api/user/DefaultSubscriptionBase.java`、`subscription/src/test/java/org/killbill/billing/subscription/api/user/TestUserApiCancel.java`。https://github.com/killbill/killbill
- [4] [oss] redmine/redmine，GPL-2.0-or-later，commit `59a66ef`。`app/models/issue_status.rb`、`app/models/issue.rb`。https://github.com/redmine/redmine
- [5] [oss] chatwoot/chatwoot，MIT Expat（`enterprise/` 目录另有授权），commit `c9204f1`。`app/models/conversation.rb`。https://github.com/chatwoot/chatwoot
- [6] [oss] taskforcesh/bullmq，MIT，commit `dd6439c`。`src/commands/moveToFinished-14.lua`、`src/commands/includes/removeLock.lua`、`src/commands/moveStalledJobsToWait-9.lua`、`src/classes/finished-errors.ts`、`tests/worker.redis.test.ts`。https://github.com/taskforcesh/bullmq
- [7] [oss] ddcat-ai/open-ai-canvas，MIT，commit `037b5833`。`backend/internal/model/models.go`、`backend/internal/repository/repository_tasks.go`、`backend/internal/repository/repository.go`、`backend/internal/repository/task_lease_fencing_test.go`。https://github.com/ddcat-ai/open-ai-canvas
- [8] [oss] saleor/saleor，BSD-3-Clause，commit `f2f4d44`。`saleor/payment/gateway.py`、`saleor/payment/lock_objects.py`、`saleor/payment/transaction_item_calculations.py`。https://github.com/saleor/saleor

## 延伸阅读

- 书《设计模式：可复用面向对象软件的基础》（GoF），State 一章——状态类形态与「迁移显式化」的原始论述
- 书《数据密集型应用系统设计》（Martin Kleppmann），第 11 章事件溯源——事件源迁移与状态投影
- 书《Release It!》（Michael Nygard）——熔断器的状态与迁移是状态机在稳定性模式里的标准应用，含「状态带超时自动迁移」的先例
