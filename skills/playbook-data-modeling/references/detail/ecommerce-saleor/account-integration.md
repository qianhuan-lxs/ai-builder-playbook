# Saleor 深读：账户、应用与集成子域（account + app + webhook + core 事件投递）

> 基线：saleor/saleor @ `f2f4d44`（BSD-3-Clause，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

> 本篇涉及的 3 个子域，每张表的全部字段分别见 [schema/account.md](schema/account.md)、[schema/app-webhook.md](schema/app-webhook.md)、[schema/events-and-tasks.md](schema/events-and-tasks.md)。

> 解决的问题：邮箱即身份的账户模型怎么做 JWT 撤销与外部集成键；第三方 App 的令牌与权限怎么管；webhook 订阅、投递、重试的留痕怎么做。本文所有 `路径:行号` 出自快照 [1]。这三件事共同构成「平台对外」的数据面。

## 1. 实体与关系

```mermaid
erDiagram
    User ||--o{ Address : "addresses M2M"
    User ||--o{ CustomerEvent : ""
    App ||--o{ AppToken : "tokens"
    App ||--o{ AppExtension : ""
    App ||--o{ AppInstallation : ""
    App ||--o{ Webhook : "webhooks"
    Webhook ||--o{ WebhookEvent : "events"
    Webhook ||--o{ EventDelivery : ""
    EventPayload ||--o{ EventDelivery : ""
    EventDelivery ||--o{ EventDeliveryAttempt : "attempts"
    User }o--o{ Group : "权限组"
```

## 2. 逐表解读

### User（saleor/account/models.py:169-260）

- 结构：`email` 唯一且 USERNAME_FIELD（:172）；`addresses` M2M（:174-177，地址共享池）+ `default_shipping_address / default_billing_address` FK SET_NULL related_name="+"（:187-194）；非显然列：
  - `jwt_token_key CHAR(12) 随机`（:203-205）——JWT 里掺入该值签发，换 key 即全体 token 失效，实现可撤销 JWT 而不存 token 表。
  - `uuid` 唯一列（:219）——对外稳定标识（email 可改）。
  - `number_of_orders PositiveIntegerField db_default=0`（:221-222，注释「Denormalized number of orders」）——客户列表页要展示订单数的反范式计数。
  - `search_vector / search_document`（:216-218）——客户搜索。
  - `customer_type FK PROTECT`（:223-229）——属性系统的实体面锚点。
- 设计意图：身份、凭据、反范式计数、搜索四类需求同表共存；密码字段由 AbstractBaseUser 提供。

### Address（saleor/account/models.py:63-131）

- 结构：字段平铺（first_name/street_address_1/postal_code/country…）；`phone` db_index（:76）；`validation_skipped` 布尔（:77）。
- 索引（:83-113）：两组 trigram GIN——`address_search_gin(first_name, last_name, city, country)` 与 `warehouse_address_search_gin(company_name, street_address_1, street_address_2, city, postal_code, phone)`。判断：一张地址表为「客户搜索」和「仓库地址搜索」两种界面分别建索引，是「按真实查询建索引」的直接示范。
- 值对象语义：`as_data()` 输出可重建 dict、`get_copy()` 复制一份（:126-131）——订单/结账引用的是地址副本，源地址可改可删。

### CustomerEvent / CustomerType / Group / StaffNotificationRecipient（saleor/account/models.py:144-432）

- CustomerEvent：客户生命周期事件（user/app FK SET_NULL）。
- CustomerType：属性绑定的实体锚点 + UNIQUE 约束（:158）。
- Group：员工权限组（permissions M2M），复用 Django Group 形态。
- StaffNotificationRecipient：staff_email 唯一（:424）。

### App / AppToken / AppExtension / AppInstallation / AppProblem（saleor/app/models.py:54-260）

- App（:54-90）：`uuid` 唯一（:55）、`identifier`、`permissions` M2M（:60-64）、`manifest_url`（App 协议清单）、`is_active` + `removed_at`（:59-60，卸载=置时间戳不删行，webhook/授权历史可追溯）；`webhooks` 反向关系。
- AppToken（:151-161）：`auth_token` 唯一（:154）但存的是 `make_password(raw)` 哈希（:159-161），`token_last_4` 供界面辨认；Manager.create 里生成/哈希一次成型（:141-148）。
- AppExtension（:164-198）：UI 扩展点，UNIQUE (app, identifier)（:190）。
- AppInstallation（:238-260）：继承 Job（core/models.py:147-156）——安装是异步任务，status 枚举列复用 Job 抽象。
- AppProblem：应用上报问题行。

### Webhook / WebhookEvent（saleor/webhook/models.py:28-95）

- Webhook（:28-88）：`app` FK、`target_url`（自定义 WebhookURLField 校验，:12-26）、`secret_key`、`subscription_query`（GraphQL 订阅查询文本）、`custom_headers JSONField`（:42-47）、`filterable_channel_slugs ArrayField`（:48-53）+ GIN 索引（:71-75）、`identifier` + `UniqueConstraint (app, identifier)` 与 `CheckConstraint(identifier 非空)`（:77-88）、`payload_generation db_default`（:64-70，延迟生成的载荷构建模式）。
- WebhookEvent（:91-95）：订阅的事件类型行，`event_type db_index`（:95）。
- 设计意图：订阅 = (app, URL, 订阅查询, 事件类型集合) 的组合；数组列 + GIN 让「按渠道过滤的 webhook」可查。

### EventPayload / EventDelivery / EventDeliveryAttempt（saleor/core/models.py:177-247）

- EventPayload（:177-209）：`payload TEXT` + `payload_file FileField`（超大载荷溢出到文件存储）；Manager 的 `create_with_payload_file / bulk_create_with_payload_files`（:159-174）批量建载荷再 bulk_update 回填文件引用。
- EventDelivery（:212-226）：一次投递（payload FK CASCADE、webhook FK、status 枚举）。
- EventDeliveryAttempt（:229-247）：每次尝试的 `task_id / duration / response / response_status_code / request_headers / response_headers / status`——重试链路全程可观测。
- 判断：载荷→投递→尝试三级分离，是 webhook 系统「一载荷多投递、一投递多尝试」的标准展开；Attempt 的行可能很多，靠 FK 索引与时间排序访问。

## 3. 状态机与不变量

- JWT 撤销不变量：签发时把 user.jwt_token_key 编入 claims，校验时比对——换 key/改密码即撤销（account/models.py:203-205）；判断：省掉 token 黑名单表，代价是「逐 token 撤销」做不到。
- App 生命周期：is_active + removed_at 双列表达「禁用/卸载」，卸载不删行（app/models.py:59-60）。
- 安装任务状态机：AppInstallation 继承 Job 的 status 枚举（core/models.py:147-156）。
- 投递状态机：EventDelivery.status / Attempt.status 用 EventDeliveryStatus 枚举（core/models.py:214-218、:240-244）。

## 4. 典型查询与索引

- 客户搜索：User.search_vector GIN + Address 两组 trigram GIN（account/models.py:83-113）。
- 按 token 认证 App：AppToken.auth_token 唯一哈希点查（app/models.py:154）。
- 按 app 列 webhook：app FK；按渠道过滤走 filterable_channel_slugs GIN（webhook/models.py:71-75）。
- 投递排查：EventDelivery 按 (webhook, created_at)、Attempt 按 delivery FK（core/models.py:220-233）。

## 5. 取舍与坑

- 学：可撤销 JWT 用「用户行上的随机 key 列」实现，免 token 黑名单表。
- 学：AppToken 哈希入库 + 尾 4 位展示列，是「凭证可辨认不可还原」的范式。
- 学：removed_at 时间戳式软删除用于需要审计的外部实体。
- 学：webhook 三级表（订阅/载荷/投递/尝试四级）+ 大载荷溢出文件。
- 坑：User 表混合身份/计数/搜索列，行宽与写放大随功能增长；`number_of_orders` 这类计数要与真实值定期对账。
- 坑：jwt_token_key 只有 12 位随机，撤销粒度是「全量」——需要设备级撤销时要另建凭据表。

## 6. 地址与账户的补充细节

- `AddressQueryset.annotate_default`（saleor/account/models.py:40-61）：把用户默认收货/账单地址 pk 用 annotate 注入查询结果——「默认地址」存在 User 行上、列表判断用注值，避免逐行查询。
- User 的 Meta：ordering email + 后台权限 codename 组（:230-236）；`USERNAME_FIELD = "email"`（:236 附近）。
- 账户域其余表（类存在与行号已核）：CustomerNote（:377）、CustomerEvent（:392）、StaffNotificationRecipient（:416-424，staff_email 唯一 :424）、Group（:434-443）。

## 7. App 域的字段面与投递状态机

- App 字段组（saleor/app/models.py:55-86）：`uuid / name / created_at / is_active / removed_at / type / identifier / permissions M2M / manifest_url / version / is_installed / deprecation_reason` 与一组展示 URL 列——应用描述与安全配置同表。AppExtension 的唯一约束 `unique_app_extension_identifier`（:190）；AppProblem（:199）；AppInstallation 继承 Job（:238）。
- Job 抽象（saleor/core/models.py:147-156）：`status / message / created_at / updated_at` 四列的异步任务基类；EventDelivery ordering 按创建时间倒序（:225-227）；EventDeliveryAttempt 的 task_id/duration/response_status_code 等列（:229-247）让每次重试可观测。
- EventPayload 的批量创建：`bulk_create_with_payload_files` 先 bulk_create 再统一 bulk_update 回填文件引用（:160-174）——判断：两段式是为了拿批量主键再写文件路径，牺牲一次 update 换批量插入。

## 8. 关键字段速览（改写）

```text
User：email(unique, USERNAME_FIELD) | password(AbstractBaseUser) | first/last_name |
  addresses M2M(Address) | default_shipping/billing_address FK SET_NULL | is_staff/active |
  jwt_token_key(12 位随机) | number_of_orders | uuid(unique) | search_vector/document |
  customer_type FK PROTECT | language_code
Address：first/last_name, company_name, street_address_1/2, city, city_area,
  postal_code, country, country_area | phone(idx) | validation_skipped |
  两组 trigram GIN（客户搜索 / 仓库搜索）
App：uuid(unique) | name | is_active + removed_at | type | identifier | permissions M2M |
  manifest_url / app_url / homepage_url 等展示列 | version | is_installed | deprecation_reason
AppToken：app FK CASCADE | auth_token(unique, 哈希) | token_last_4
Webhook：app FK | target_url | is_active | secret_key | subscription_query |
  custom_headers(JSON) | filterable_channel_slugs(Array+GIN) | identifier + UNIQUE(app, identifier)
EventPayload → EventDelivery → EventDeliveryAttempt：payload(文本+文件溢出) → status/webhook →
  task_id / duration / response_status_code / status
```

要点对应 saleor/account/models.py:63-131、:169-260；saleor/app/models.py:54-161；saleor/webhook/models.py:28-95；saleor/core/models.py:147-247。

## 9. 交接

- 用户行上的订单计数与订单域的关系见[order-fulfillment.md](order-fulfillment.md)；App 发起的交易账本见[checkout-payment.md](checkout-payment.md)；全部表清单见[object-map.md](object-map.md)。

## 10. 补充：辅助类型与用户管理

- `PossiblePhoneNumberField`（saleor/account/models.py:34-39）是带国家校验的电话字段封装——Address.phone 的校验与 E.164 序列化由字段层完成（as_data 里的分支，:120-127）。
- `UserManager`（:132-143）收口用户创建语义；`CustomerEvent`（:392）与 `CustomerNote`（:377）分别承担事件与备注（后者趋于废弃）。
- `AppQueryset`（saleor/app/models.py:27-53）提供按标识/活跃度的语义过滤；AppProblem（:199）是应用上报问题的行表。
- 判断：`jwt_token_key` 的撤销语义要配「改密/重置后旋转 key」的调用点才完整——模型层只提供列，撤销纪律在服务层。

## 11. 交接

- App 发起的交易与 webhook 载荷消费见[checkout-payment.md](checkout-payment.md)；用户订单计数与订单域见[order-fulfillment.md](order-fulfillment.md)。

## 12. 本篇覆盖的表

| 表 | 一句话 |
| --- | --- |
| User / Address / CustomerEvent / CustomerNote / CustomerType / Group / StaffNotificationRecipient / EmailTemplate | 账户域 |
| App / AppToken / AppExtension / AppInstallation / AppProblem | 应用与令牌 |
| Webhook / WebhookEvent | 订阅 |
| EventPayload / EventDelivery / EventDeliveryAttempt | 投递管线 |
| Permission | 权限行 |

## 来源

- [1] [oss] saleor/saleor 快照 @ commit `f2f4d44`（经 GitHub tarball 获取，BSD-3-Clause；`路径:行号` 基于该快照根目录）

## 未核实

- JWT 校验比对 jwt_token_key 的具体代码（auth 层）未逐行读。
- AppProblem / CustomPeriodicTask / CustomSchedule 的字段未展开（全景已列）。
- EventDeliveryAttempt 的清理策略（Attempt 表的保留期）未读到。
