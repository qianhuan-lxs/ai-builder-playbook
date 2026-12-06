# mall 会员与后台权限子域深读（ums，25 张表）

> 基线：macrozheng/mall 快照（commit `dcaa93b`，经 GitHub tarball 获取）[1]；所有 `路径:行号` 相对快照根目录，行号以快照实际文件为准。Apache-2.0（快照根目录 `LICENSE:1-4`）。

> 本篇涉及的 2 个子域，每张表的全部字段分别见 [schema/member.md](schema/member.md)、[schema/admin-rbac.md](schema/admin-rbac.md)。

## 1. 子域要解决的业务问题

mall 有两套互不相通的身份：**前台消费者**（ums_member，谁在买、增长体系怎么奖励）与**后台运营**（ums_admin + RBAC，谁能操作什么）。子域要回答：消费者身份与登录怎么约束（手机号/用户名唯一）、积分与成长值怎么记账（余额 + 流水）、会员等级权益怎么表达（门槛 + 特权位）、后台权限怎么控制到按钮（菜单/资源/权限三实体）。

## 2. 实体与关系

```mermaid
erDiagram
    ums_member }o--|| ums_member_level : "member_level_id"
    ums_member ||--o{ ums_growth_change_history : "成长值流水"
    ums_member ||--o{ ums_integration_change_history : "积分流水"
    ums_member ||--o{ ums_member_receive_address : "收货地址"
    ums_member ||--o{ ums_member_member_tag_relation : "标签"
    ums_member_tag ||--o{ ums_member_member_tag_relation : ""
    ums_member ||--o{ ums_member_statistics_info : "1:1 统计"
    ums_member ||--o{ ums_member_login_log : "登录流水"
    ums_admin ||--o{ ums_admin_role_relation : ""
    ums_role ||--o{ ums_admin_role_relation : ""
    ums_role ||--o{ ums_role_menu_relation : ""
    ums_menu ||--o{ ums_role_menu_relation : ""
    ums_role ||--o{ ums_role_resource_relation : ""
    ums_resource ||--o{ ums_role_resource_relation : ""
    ums_role ||--o{ ums_role_permission_relation : ""
    ums_permission ||--o{ ums_role_permission_relation : ""
    ums_admin ||--o{ ums_admin_permission_relation : "直授旁路"
    ums_permission ||--o{ ums_admin_permission_relation : ""
    ums_resource }o--|| ums_resource_category : "分类"
```

## 3. 每张表的非显然列、约束与索引

### 消费者侧

**ums_member**（`document/sql/mall.sql:2712-2735`）：`id` 自增主键；`username`/`phone` 双唯一索引（idx_username、idx_phone，`:2733-2734`）；`password` varchar(64) 存 bcrypt 哈希（演示数据带 `$2a$10$` 前缀，`:2740`）；`member_level_id` 指向等级；`status` 启用位；`source_type` 注册来源；增长列四件套 `integration`（可用积分）、`growth`（成长值）、`luckey_count`（剩余抽奖）、`history_integration`（累计积分）。个人信息列 gender/birthday/city/job/personalized_signature 是画像字段。

**ums_member_level**（`document/sql/mall.sql:2755-2770`）：`growth_point` 升级门槛；`default_status` 默认等级位；`free_freight_point` 免运费标准（金额）；六个 `priviledge_*` 特权位（免邮/签到/评论奖励/专享活动/会员价格/生日，注释拼写 priviledge）。「等级权益是有限布尔集合」所以用列而不是权限关系表。

**ums_member_statistics_info**（`document/sql/mall.sql:2879-2897`）：member_id 1:1（无唯一约束）；`consume_amount`/`order_count`/`coupon_count`/`comment_count`/`return_order_count`/`login_count`/`attend_count`/`fans_count`/`collect_*_count`/`invite_friend_count` 十余个反范式计数 + `recent_order_time` 最近下单时间。拆独立表的理由：统计列高频更新，与会员主行分开降低锁冲突面。

**ums_growth_change_history**（`document/sql/mall.sql:2653-2661`）：member_id、`change_type`「0->增加；1->减少」、`change_count`、`operate_man`、`operate_note`、`source_type`「0->购物；1->管理员修改」。**ums_integration_change_history**（`document/sql/mall.sql:2674-2683`）同构。余额列与流水表并存：真相在流水，读取走余额（应用层同事务双写，事务边界未核对，见「未核实」）。

**ums_integration_consume_setting**（`document/sql/mall.sql:2694-2701`）：单行配置——`deduction_per_amount`（每一元需要抵扣的积分数量）、`max_percent_per_order`（每笔最高抵用百分比）、`use_unit`（最小使用单位）、`coupon_status`（能否与券同用）。**ums_member_rule_setting**（`document/sql/mall.sql:2860-2869`）：获取侧配置，`type`「0->积分规则；1->成长值规则」+ 连续签到天数/奖励、每消费 X 元得 1 点、单笔上限。

**ums_member_receive_address**（`document/sql/mall.sql:2833-2845`）：收货地址，`default_status` 默认位；省市区+详址分列。**ums_member_tag**（`document/sql/mall.sql:2907-2913`）：自动打标签阈值 `finish_order_count`/`finish_order_amount`——「完成 N 单或 M 金额自动打标」。**ums_member_member_tag_relation**（`:2803-2808`）、**ums_member_product_category_relation**（`:2818-2823`）、**ums_member_task**（`:2923-2930`，type 0 新手/1 日常 + growth/intergration 赠送列，列名 intergration 又拼错）、**ums_member_login_log**（`:2784-2793`，login_type 0 PC/1 android/2 ios/3 小程序 + ip/city/province）。

### 后台权限侧

**ums_admin**（`document/sql/mall.sql:2156-2168`）：username 无唯一约束（与前台 member 的唯一约束待遇不同）；bcrypt 密码；`login_time` 最近登录；`status` 启用位；email/nick_name/note/icon。**ums_admin_login_log**（`:2186-2194`）：ip/address/user_agent。

**ums_role**（`document/sql/mall.sql:3096-3105`）：name/description/`admin_count`（角色下用户数冗余计数）/status/sort。

**ums_menu**（`document/sql/mall.sql:2940-2951`）：`parent_id` + `level`（菜单级数 int(4)）+ `sort` + `title`/`name`（前端路由名）/`icon`/`hidden`。菜单树深度与前端路由耦合。

**ums_resource**（`document/sql/mall.sql:3025-3033`）：`url` varchar(200)「资源URL」+ `category_id`。没有 HTTP method 列——鉴权按 URL 匹配（判断：mall-security 的过滤器按 url 模式匹配，本文未逐行核对该过滤器，见「未核实」）。**ums_resource_category**（`:3074-3079`）：资源分类。

**ums_permission**（`document/sql/mall.sql:2985-2996`）：`pid` 父级权限、`value` varchar(200)「权限值」（转成 Spring Security 的 GrantedAuthority）、`type`「0->目录；1->菜单；2->按钮（接口绑定权限）」、`uri` 前端资源路径、status/sort/icon。

五张关系表（全部 id + 两个 bigint + 主键，无复合唯一、无二级索引）：`ums_admin_role_relation`（`:2632-2636`）、`ums_role_menu_relation`（`:3118-3123`）、`ums_role_resource_relation`（`:3200-3205`）、`ums_role_permission_relation`（`:3168-3173`）、`ums_admin_permission_relation`（`:2616-2621`，角色授权之外的直授旁路）。

演示数据能看出这套 RBAC 的真实形状（`document/sql/mall.sql` 的 INSERT，已核对）：

- 三个角色：商品管理员、订单管理员、超级管理员（`:3110-3112`），对应演示账号 productAdmin/orderAdmin/admin（`:2176-2177`）。
- 超级管理员（role 5）挂了全部菜单：ums_role_menu_relation 里 role 5 出现 25 次（menu 1-25，`:3133-3156`）；商品管理员（role 1）只挂 menu 1-6（`:3157-3162`）。
- 菜单与资源的粒度对齐：role 1 同时挂 resource 1-6 与 resource 23/24/31/32（`:3246-3254`）——「看得见商品菜单」且「调得了商品接口」，菜单与资源分开授权在这里被实际用到了。
- role_permission_relation 的演示行（`:3178-3194`）把权限 1-17 分配给 role 1-4，说明按钮级权限按角色批量分配。

## 3.1 成员与增长记账的写入时序（判断 + 已核对证据）

下单支付成功后会员增长体系的更新路径：订单行的 `gift_integration`/`gift_growth`（`document/sql/mall.sql:584-585`）是入账依据；签到、评论奖励的数额来自 `ums_member_level.comment_growth_point` 与 `ums_member_rule_setting`（`:2860-2869`）；「连续签到 N 天奖励」规则列在 rule_setting（continue_sign_day/continue_sign_point）。写入动作应为「member 行余额列 ± change_count」+「change_history 插一行」，mall 的 service 层未逐行核对该双写（见「未核实」）；从 schema 能确定的是：**流水表具备 redo 余额的全部信息**（member_id、方向、数量、来源、操作人、备注），余额损坏时可由流水重建——这是「余额 + 流水」设计最值钱的性质。

自动打标签的阈值藏在标签定义里：`ums_member_tag.finish_order_count`/`finish_order_amount`（`document/sql/mall.sql:2910-2911`），即「完成订单数或金额达到阈值自动打标」；打标的调度代码未读到（见「未核实」）。

## 3.2 关系表的规模感（演示库实况，均已在快照核对）

| 关系表 | 演示数据规模（AUTO_INCREMENT） | 行号 |
| --- | --- | --- |
| ums_role_menu_relation | 127 行内（role 5 独占约 25 行） | `document/sql/mall.sql:3123` |
| ums_role_resource_relation | 249 行内（role 5 挂 resource 1-30 等） | `document/sql/mall.sql:3205` |
| ums_role_permission_relation | 18 行内（4 个角色分权限 1-17） | `document/sql/mall.sql:3173` |
| ums_admin_role_relation / ums_admin_permission_relation | 表结构在 `:2632-2636`、`:2616-2621`，演示行数未统计 | — |

判断：RBAC 关系表的行数量级是「角色数 × 菜单/资源数」，几百到几千行，主键全扫的代价可控——mall 敢全库不建关系表索引的底气在这里；但同一结构放大到千角色万资源就需要缓存与复合索引了。

## 4. 状态机与不变量

- **会员无复杂状态机**：status 0 禁用/1 启用两态。增长体系的不变量是「当前余额 = 流水净和」（integration/growth vs change_history），库内无 CHECK、无触发器，双写一致性由 service 层维护（判断：教学标准做法，真实系统要用事件溯源或对账任务兜底）。
- **等级不变量**：member.member_level_id 与 level.growth_point 的对应关系在变更成长值时重算—— mall 未读到自动升级的代码路径（见「未核实」），等级可能靠后台手工调整。
- **权限判定路径**：admin 登录 → 角色的 resource 集合转成 URL 白名单/权限值集合（mall-security + mall-admin，模块职责见 `README.md:56-60`）；「角色被禁用则权限失效」由查询时 join status 过滤保证（推断，未逐行核对）。
- **默认地址不变量**：`ums_member_receive_address.default_status` 标记默认地址（`document/sql/mall.sql:2838`），演示数据里同一会员多行 default_status=1（`:2852-2853`，member 1 与 member 11 各有一行 1，但 member 1 的行 1/3 为 0、行 4 为 1）——「每个会员至多一个默认地址」无库内唯一约束（如 `(member_id) WHERE default_status=1`），靠应用层先清后设（判断）。
- **授权的三条不变量**（从 schema 结构推出，判断）：一个 admin 至少一个角色才能有权；角色-资源关系决定接口权限、角色-菜单关系决定界面可见性，两者无一致性约束（可以配出「看得见但调不了」的组合）；admin_permission_relation 是绕过角色的直授通道，权限审计时要两条通道一起查。
- **登录流水与身份表分离**：ums_member_login_log / ums_admin_login_log 只追加不更新，与身份表的 login_time（最近一次）互为摘要/明细——member 行存「最近」，log 表存「每次」（`document/sql/mall.sql:2165,2784-2793`）。

## 5. 典型查询与支撑索引

- **登录查会员**：按 username 或 phone 等值查询，走两个唯一索引（`document/sql/mall.sql:2733-2734`）——这是消费者侧唯一有索引支撑的高频查询。
- **我的成长值/积分明细**：按 member_id 查两张 change_history——无 member_id 索引，全表扫（判断：教学规模可接受，生产必补 `(member_id, create_time)`）。
- **权限加载**：admin → admin_role_relation → role → role_resource_relation → resource 的链式 join，五张关系表无索引，全靠主键扫描后过滤（判断：关系表行数小，事故概率低但模式坏）。
- **统计读**：statistics_info 按 member_id 直查——无索引。
- **后台账号管理**：mall-admin 的账号列表按 username 模糊筛选——ums_admin.username 连唯一索引都没有（`:2156-2168`），与前台 member 的双唯一约束形成对照，说明作者对「后台账号量小」做了规模假设（判断）。
- **登录审计**：两张 login_log 无任何查询索引，只能按时间全扫；生产化要加 `(member_id/admin_id, create_time)` 并按月归档。

### 会员域的三张配置表（规则与资产分离）

- `ums_integration_consume_setting`（`document/sql/mall.sql:2694-2701`）：积分**抵扣侧**规则——`deduction_per_amount`（每一元需要抵扣的积分数量）、`max_percent_per_order`（每笔订单最高抵用百分比）、`use_unit`（每次使用积分最小单位，注释示例 100）、`coupon_status`（是否可与优惠券同用）。演示值 `(1, 100, 50, 100, 1)`（`:2706`）：1 元 = 100 积分、单笔最多抵 50%。
- `ums_member_rule_setting`（`document/sql/mall.sql:2860-2869`）：积分/成长值**获取侧**规则，`type` 区分两套规则（0 积分/1 成长值）——连续签到天数与奖励、每消费 X 元得 1 点、单笔上限。
- `ums_member_task`（`document/sql/mall.sql:2923-2930`）：任务型奖励，`type` 区分新手/日常任务，`growth`/`intergration`（列名又拼错）定义完成任务的赠送额。
- 设计意图：规则全部出表、单行可改，奖励数额不写死在代码里；「抵扣规则」与「获取规则」分表是因为两者的变更频率与审批路径不同（判断）。规则表都是单行/少数行配置，主键扫即可，无需索引设计。

### 双身份体系对照（本子域最重要的结构决策）

| 维度 | 前台会员 ums_member | 后台管理员 ums_admin |
| --- | --- | --- |
| 唯一性约束 | username、phone 双唯一索引（`:2733-2734`） | username 无唯一索引（`:2156-2168`） |
| 授权模型 | 无角色概念，权益由 member_level 门槛位决定 | 五实体 RBAC（role/menu/resource/permission + 关系表） |
| 增长资产 | integration/growth 余额 + 两张流水表 | 无 |
| 登录留痕 | ums_member_login_log（login_type 四端） | ums_admin_login_log（ip/address/user_agent） |
| 统计 | ums_member_statistics_info 1:1 | 无（role.admin_count 仅计数） |

判断：把消费者与运营拆成两套表是几乎所有电商系统的共识——两者生命周期、合规要求（消费数据 vs 员工数据）、鉴权模型完全不同；mall 连密码字段都不共享，避免了一套被拖垮殃及另一套。

## 6. 取舍与坑

1. **该学的**：双身份体系物理隔离（member 与 admin 连密码字段都各自独立）；余额 + 流水双轨记账；统计列拆 1:1 表；等级「门槛 + 特权位」的表达；菜单/资源/权限三实体分开覆盖界面、接口、按钮三层。
2. **不该照搬的**：ums_admin.username 无唯一约束；关系表无复合唯一与二级索引；「管理员改积分」与购物获得共用 change_type 两态枚举，来源细分靠 source_type 两个字段拼（可读但易漏）；member 的 password 列 varchar(64) 对 bcrypt 是够的，但没有算法版本字段（判断：升级哈希算法时要另加列）。
3. **规模边界**：会员表到千万级时，statistics_info 应改为事件驱动异步聚合，login_log 应按月归档；权限关系表应加缓存（mall 实际用了 Redis 缓存后台菜单，`README.md:75` 声明 Redis 技术栈，具体缓存键未核对，见「未核实」）。

## 来源

1. [oss] macrozheng/mall 快照（commit 由任务给定），Apache License 2.0（快照根目录 `LICENSE:1-4`）。快照经 GitHub tarball 获取。行号对应快照实际文件内容。

## 未核实

- 成长值/积分变更与余额更新的事务边界、会员等级自动升级逻辑未核对。
- mall-security 的 URL 鉴权过滤器实现未逐行核对。
- 后台菜单的 Redis 缓存键与失效策略未核对。

### 最小索引集（生产化建议，全部为判断）

- `ums_member_statistics_info(member_id)` 唯一；两张 change_history `(member_id, create_time)`。
- 五张 RBAC 关系表两侧外键 + 复合唯一（如 `(role_id, resource_id)`）；`ums_admin(username)` 唯一。
- 两张 login_log `(主体 id, create_time)` 并按月分区/归档。
- 等级特权如果是可枚举集合，把 `priviledge_*` 六位换成一列位掩码或 JSON 更易扩展——现状六列在加权益时要改表（`document/sql/mall.sql:2762-2767`）。

- 统计列（statistics_info）的刷新时机（下单实时/定时聚合）未核对。
- member_task 的完成与奖励发放代码路径未核对。
- ums_integration_change_history 与 ums_growth_change_history 的完整列清单只读到主键之前的部分（`document/sql/mall.sql:2653-2661` 已核对 growth 表全部列，integration 表按同构推断，未逐列核对）。
