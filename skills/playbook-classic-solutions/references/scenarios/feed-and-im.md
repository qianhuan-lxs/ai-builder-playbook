# Feed 流、计数与 IM 消息：推拉取舍、seq 协议与内存成本账

> 解决什么问题：把关注关系与内容发布组装成 Timeline；点赞评论等计数的高并发更新；IM 的可靠投递、有序与离线补拉。三者共用「读放大 vs 写放大」这一权衡。
> 何时读：设计信息流、计数服务、IM 系统，或准备对应面试题时。
> 状态：草稿（内容自后端工程技能迁入，待按方案库模板补全）

## 先判断规模

- **粉丝分布是 Feed 流的第一变量**：普通用户为主、读多写少选写扩散；大 V 密集必须读时合并。Twitter 的实践是普通粉丝推、大 V 读时合并 [1]。
- **IM 接收者数**：接收者 <100 适合写扩散，>1000 适合读扩散，中间地带按产品形态取舍；生产主流是混合策略 [4]。
- **计数量级**：百万级 key 用 Redis 直接扛；千亿级要算内存账——微博工程师估算 1000 亿 key 纯 Redis 需约 7.6TB 内存、有效利用率仅约 5.3%，还要 300~400 台机器 [3]。
- **一致性分级**：点赞数可容忍窗口期旧值甚至少量丢失，库存不可丢失，两者不能共用一套策略 [3]；消息则要求不丢且会话内有序。Twitter 的量级参照：150M 活跃用户、300K QPS 读、6K QPS 写、95% 推送 5 秒内到达 [1]。

## 方案对比

### Feed 流

| 方案 | 一致性 | 性能 | 复杂度 | 适用场景 |
| --- | --- | --- | --- | --- |
| 读扩散（拉）：读者实时聚合关注者发件箱 | 写 O(1) | 读 O(关注数)，延迟高 | 低 | 大 V 密集、互动少、存储敏感 [4] |
| 写扩散（推）：发布时写每个粉丝收件箱 | 写 O(粉丝数) | 读 O(1) | 中 | 普通用户为主、读多写少 [4] |
| 推拉结合：普通粉丝推、大 V 粉丝读时合并 | 两者折中 | 读快且大 V 发布不爆炸 | 高 | Twitter/微博级别 [1] |
| 在线推、离线拉：只推活跃粉丝，回归时重建 | 最终一致 | 均衡 | 中高 | 活跃度差异大的平台 [2] |

### IM 消息分发

| 方案 | 一致性 | 性能 | 复杂度 | 适用场景 |
| --- | --- | --- | --- | --- |
| 写扩散（收件箱） | 收件箱内有序 | 读快，写放大 | 中 | 私聊、小群（接收者少）[4] |
| 读扩散（消息只存一份） | 会话内有序 | 写 O(1)，读聚合 | 中 | 大群、历史查询频繁 [4] |
| 混合：在线写扩散推 + 离线读扩散拉 | 最终一致 | 兼顾实时与成本 | 高 | 生产主流 [4] |
| 会话级已读游标 | 最终一致 | 写 O(1)，只更新游标 | 中 | 未读数/已读（判断：替代逐条回执） |

### 计数

三阶段演进：MySQL 分表（千亿数据维护上千张表，痛苦）→ Redis 纯内存（成本爆炸，见 7.6TB 估算 [3]）→ 自研 Counter 存储加计数服务化 [3]。

## 推荐方案与数据模型

### Feed timeline（个人/中小规模）

Redis ZSET 存 timeline：member=Feed ID、score=发布时间戳，附过期时间 [2]。

```text
feed:timeline:{user_id}    # 读者收件箱 ZSET，member=feed_id，score=发布时间戳
feed:outbox:{author_id}    # 作者发件箱，读扩散合并源
```

- 分页游标用「时间戳 + Feed ID 小数部分」的复合值，避免同秒多条撞车导致重复或漏读 [2]。
- 缓存穿透防护：查不到更多数据时写入 NoMore 标志，避免反复回源 [2]。
- 超大规模形态可参考 Twitter：timeline 缓存只存 tweet ID（每用户约 800 条、含标记位、3 副本、数 TB 内存），读时 miss 回源补拉 [1]。

### 计数服务

中小规模直接 Redis `INCR` 加定期落库（判断：通用做法）。规模上来后学微博压成本的三招：零值不存储、评论/转发数合并存储、冷热分离落盘（内存小 table 定期 dump 加 Append log 重放恢复，冷数据 Sorted block 加索引；value 用 unsigned short、key 前缀压缩）[3]。写一致性靠 MQ transid 去重、主从切换、定期校验构成最终一致闭环 [3]。

### IM 消息

**seq 双体系**是 IM 的地基：客户端消息 ID 全局唯一即可（如雪花 ID），排序必须用服务端分配的 seq [4][5]。读扩散/中央存储要求会话内 seq 连续递增，才能按区间拉取补洞；写扩散只要求收件箱内单调递增 [4][5]。

通用 MySQL 示例（自拟；OpenIM 用 MongoDB 实现，语义对齐它的模型 [5]）：

```sql
CREATE TABLE im_conversation_seq (
  conversation_id VARCHAR(64) NOT NULL COMMENT '会话 ID',
  max_seq         BIGINT NOT NULL DEFAULT 0 COMMENT '已分配最大 seq，离线补拉上界',
  min_seq         BIGINT NOT NULL DEFAULT 0 COMMENT '有效最小 seq，清理后下界',
  read_seq        BIGINT NOT NULL DEFAULT 0 COMMENT '本端已读位置，未读数 = max_seq - read_seq',
  PRIMARY KEY (conversation_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE im_message (
  conversation_id VARCHAR(64) NOT NULL,
  seq             BIGINT NOT NULL COMMENT '会话内连续递增的服务端序号',
  msg_id          BIGINT NOT NULL COMMENT '全局唯一消息 ID',
  sender_id       BIGINT UNSIGNED NOT NULL,
  payload         JSON NULL,
  PRIMARY KEY (conversation_id, seq)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

- `PRIMARY KEY (conversation_id, seq)`：按会话加区间拉取的主路径，`WHERE seq BETWEEN a AND b` 走主键范围扫描，seq 连续性由此可校验。
- `max_seq`/`min_seq` 的游标语义对应 OpenIM 的 `SeqConversation { MaxSeq, MinSeq }`，是断线重连后判断「缺哪些消息」的依据 [5]。
- OpenIM 的存储优化值得借鉴：不是一条消息一个文档，而是每 100 条消息打包成一个 Mongo doc（常量 `singleGocMsgNum = 100`），`doc_id` 由 `(seq-1)/100` 纯计算得出——seq 既是排序键又是寻址键，无需索引查询 [5]。
- 消息字段参考 OpenIM 的 `MsgDataModel`：`send_id`/`recv_id`/`group_id`/`client_msg_id`/`server_msg_id`/`seq`，客户端 ID 与服务端 seq 双体系；撤回（`RevokeModel`）与离线推送（`OfflinePushModel`）作为子模型挂在消息上 [5]。
- Turms 的会话 ID 编码：私聊会话 ID 是 16 字节（sender ID 加 target ID 拼接）、群聊 8 字节（群 ID），且私聊/群聊共用一个 collection——源码注释解释是大量 CRUD 需要同时操作两类消息 [6]。

## 关键流程

### Feed 发布

1. 普通用户发布：写自己的发件箱，并扇出写入活跃粉丝的收件箱 ZSET（在线推）[2]。
2. 大 V 发布：不扇出，只写发件箱；粉丝读 timeline 时把大 V 发件箱合并进来。Twitter 这么改的动机：大 V 扇出太贵，且会造成「回复先于原推可见」的竞态；改后省下数十个百分点的扇出成本 [1]。
3. 长期未活跃用户回归：转拉模型重建 timeline [2]。
4. 扇出任务大时拆子任务，多个 MQ worker 并行推送 [2]。

### IM 下行与离线补拉

1. 服务端按会话分配单调递增 seq，消息落库 [5]。
2. 在线接收端：写扩散直接推收件箱；大群走读扩散，活跃用户特殊推送 [4]。
3. 断线重连：客户端上报已收 seq，与服务端 `max_seq` 比对，按区间拉取补洞，ACK 确认后推进本地游标 [4][5]。

### 计数更新

计数事件进 MQ，transid 去重后更新内存计数，异步落 DB；主从切换与定期校验兜底最终一致 [3]。

## 常见坑

- **大 V fanout 风暴**：百万粉丝写放大，必须用阈值切推拉分界，分界看粉丝数加活跃度 [1]。
- **timeline 只存 ID**：读时二次拼装内容，缓存 miss 会放大到内容存储 [1][2]。
- **计数一致性误用**：INCR 在内存、真源在 DB，窗口期旧值是常态；把「可丢失的点赞」和「不可丢失的库存」分开对待 [3]。
- **同秒游标撞车**：纯时间戳分页会重复或漏条，用时间戳加 ID 复合游标 [2]。
- **客户端时间戳不可信**：排序只能用服务端 seq；群消息扇出重试会乱序 [4]。
- **seq 空洞**：读扩散模型 seq 必须连续，出现空洞必须补齐，否则客户端无法判断是否丢消息 [4][5]。
- **已读风暴**：大群逐条回执写放大，用会话级游标加批量上报 [4]。
- **doc 分包大小**：单 doc 过大 Mongo 迁移成本高，过小文档数爆炸；100 条/doc 是 OpenIM 的折中 [5]。

- **计数和内容混存一个 key**：计数是高频小覆盖写，内容是低频大 value，混存互相拖累，分 key 存（判断）。
- **大群全量在线推送**：成员数千的群逐个推会打爆网关，按掘金口径大群走读扩散、活跃用户单独推送 [4]。

### 什么时候不该这么做

判断：Feed 流量级小就别急着上推拉混合；IM 量级小就别急着做 doc 分包。

- 小集群直接抄 Twitter 的 800 条缓存规格：那是 150M 活跃用户下的内存预算，小系统 ZSET 加过期就够（判断，量级见 [1]）。
- 千亿计数才需要自研 Counter 存储：中小规模 INCR 加定期落库即可，微博的优化清单是量级逼出来的 [3]。
- 私聊小群硬套大群读扩散：接收者少时写扩散读路径更短，阈值见「先判断规模」[4]。

## 面试追问

- 在线推离线拉的「活跃」怎么判？→ 最近在线窗口阈值化，判定标准是产品行为不是技术（判断，机制见 [2]）
- 收件箱 ZSET 要不要设上限？→ 要，截断旧数据加 NoMore 标志防穿透，见「推荐方案」[2]
- 私聊和群聊要不要分 collection？→ Turms 的选择是共用一个 collection，理由是大量 CRUD 同时操作两类消息 [6]

- 推拉结合的分界怎么定？→ 粉丝数阈值加用户活跃度，大 V 读时合并（见「关键流程」）[1][4]
- Twitter 为什么只缓存约 800 条 timeline？→ 内存预算，miss 回源补拉（见「推荐方案」）[1]
- 消息 ID 为什么不能只靠雪花 ID？→ 全局唯一但保证不了会话内有序，有序靠服务端 seq（见「推荐方案」）[4][5]
- 写扩散和读扩散对 seq 的要求各是什么？→ 单调 vs 连续，连续才能按区间补洞（见「推荐方案」）[4][5]
- 离线消息怎么补？→ max_seq/min_seq 比对加区间拉取加 ACK（见「关键流程」）[5]
- 点赞数和库存数的一致性差异？→ 可丢失 vs 不可丢失（见「先判断规模」）[3]
- 未读数怎么算？→ 服务端 max_seq 与已读游标的差值，与 IM 已读游标同构（判断）

## 来源

- [1] [doc]（工程文章）High Scalability《The Architecture Twitter Uses to Deal with 150M Active Users, 300K QPS》（对 Raffi Krikorian "Timelines at Scale" 演讲的详解）。150M 活跃用户、300K QPS 读、timeline 约 800 条/3 副本、大 V 读时合并的动机与收益。https://highscalability.com/the-architecture-twitter-uses-to-deal-with-150m-active-users
- [2] [doc]（工程文章）Finley《从小白到架构师(4)：Feed 流系统实战》，博客园。拉/推/推拉推导、ZSET timeline、NoMore 标志、复合游标、在线推离线拉。https://www.cnblogs.com/Finley/p/16857008.html
- [3] [doc]（工程文章）kenshinobiy《微架构设计：微博计数器的设计》，博客园（新浪微博工程师分享整理）。7.6TB/5.3% 内存估算、自研 Counter 优化清单、计数服务化。https://www.cnblogs.com/kenshinobiy/p/4316217.html
- [4] [doc]（工程文章）掘金《读扩散 vs 写扩散：IM 系统消息分发策略深度解析》。选型阈值（<100/>1000）、混合策略、read pointer。https://juejin.cn/post/7520048068625760294
- [5] [oss] openimsdk/open-im-server，Apache-2.0。消息模型 `pkg/common/storage/model/msg.go`、seq 模型 `pkg/common/storage/model/seq.go`。https://github.com/openimsdk/open-im-server
- [6] [oss] turms-im/turms，Apache-2.0。消息 PO `turms-service/src/main/java/im/turms/service/domain/message/po/Message.java`。https://github.com/turms-im/turms

## 延伸阅读

- 专栏《即时消息技术剖析与实战》
- 专栏《后端存储实战课》
