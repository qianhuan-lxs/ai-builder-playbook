# open-ai-canvas 子域深读：账号、团队与插件技能

> 基线：ddcat-ai/open-ai-canvas @ 037b5833（MIT；本地完整克隆）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

> 本篇涉及的 3 个子域，每张表的全部字段分别见 [schema/identity.md](schema/identity.md)、[schema/team-spaces.md](schema/team-spaces.md)、[schema/plugins-and-skills.md](schema/plugins-and-skills.md)。

## 1. 这个子域解决什么业务问题

工作台的用户体系横跨四类需求：本地注册 + 多个第三方登录（Linux.do、OIDC、微信）；按分组计价（VIP 折扣、货币兑换比例、可见渠道）；团队空间（公司 → 小组两级、独立资金池、素材跨空间发布）；以及平台插件/技能包的分发与个人启用。表设计要回答：

1. **一个账号多个第三方身份**——身份映射不能当账号表用，绑定不能跨账号抢占。
2. **验证凭据怎么存**——验证码、OAuth state、注册票据都是短命一次性凭据，明文不能落库。
3. **分组计价**——折扣、汇率、渠道可见性是管理员运营参数，要能整体替换又要快照进订单。
4. **团队不是「共享账号」**——成员进出要留历史，资金与内容从零开始，跨空间复制要幂等。
5. **插件两级开关**——平台停用是硬上限，用户启用不能越权。
6. **技能包不可变版本**——ZIP 正文放对象存储，库里只有索引；管理员改过的内容不被自动同步覆盖。

## 2. 实体与关系

```mermaid
erDiagram
    users ||--o{ user_identities : "第三方身份"
    users ||--o{ auth_sessions : "登录会话"
    users ||--o{ user_avatars : "头像(1:1)"
    users }o--|| user_groups : "分组编码"
    user_groups ||--o{ user_group_channels : "可见渠道"
    teams ||--o{ team_memberships : "成员"
    teams ||--o{ team_invitations : "邀请"
    teams ||--|| teams : "parent_id 公司-小组"
    users ||--o{ user_skill_states : "技能状态"
    skills ||--o{ skill_versions : "不可变版本"
    skill_versions ||--o{ skill_files : "文件索引"
    plugin_platform_states ||--o{ user_plugin_states : "两级开关"
```

团队资金（`credit_accounts` 三类账户、`credit_transfers` 划拨）属于计费子域，见 [credits-and-billing](credits-and-billing.md)；登录日志见 [logs-and-observability](logs-and-observability.md)。

## 3. 逐表解读：非显然列、约束与索引

### users（`backend/internal/model/models_identity.go:5-25`）

- `username` 全量唯一；`email`/`phone` 是**部分唯一索引**且只约束非空值：`idx_users_phone_nonempty ON users(phone) WHERE phone <> ''`、邮箱按 `lower(email)` 归一（`backend/internal/database/schema.go:230-233`）。「第三方登录可以没有邮箱」和「有邮箱必须唯一」用一条索引同时表达。
- `avatar_mode/avatar_preset/avatar_version`（:13-15）：头像三态（第三方/上传/系统预设）放用户行上；`avatar_version` 只用于头像 URL 缓存击穿，不作为用户 JSON 返回（迁移 v51/52；文档 `docs/content/docs/backend/backend-database.mdx:555-557`）。系统预设是 8 个稳定标识（person/director/camera 等），未知标识拒绝、不存客户端给的任意图片地址（文档 :555）；选择系统头像时原子更新三列并清除上传图片。
- `role`/`status`（:16-17）：admin/user 与 active/disabled 两组小枚举（`backend/internal/model/models.go:58-62`），管理员权限在 service 校验而不依赖前端；`password_hash` `json:"-"`（:21）；`is_promoter`（:18）带索引——推广中心默认关闭，标记列先行的渐进式扩展。
- `user_group`（:20）：分组编码字符串列而非外键 ID，空串归 default；分组不存在时目录报价直接失败，不回退默认分组（文档 `docs/content/docs/backend/backend-database.mdx:340`）。

### user_identities（`backend/internal/model/models_identity.go:37-46`）

`(provider, subject)` 全局唯一（:40-41）。一个账号可绑多个第三方身份；微信的身份 subject 是 `AppID:OpenID` 拼接（文档 `docs/content/docs/backend/backend-database.mdx:100`）。绑定操作先锁账号和会话再查身份唯一性，禁止替换或跨账号抢占（文档 :100）。

### auth_sessions（`backend/internal/model/models_identity.go:27-35`）

`token_hash` 不序列化；`reauthenticated_at`（:28）记录敏感操作的重新核验时间，5 分钟有效（文档 :559）。密码重置在单事务里条件消费验证码、改密码、删该用户**全部**会话——不可能出现「密码改了旧 Cookie 还能用」（文档 :684-685）。

### o_auth_states（`backend/internal/model/models_identity.go:48-63`）

- `state_hash` 全局唯一（:56）：回调凭据存哈希；`code_verifier`（PKCE）10 分钟过期单次消费（:60-61）。
- `purpose/client_id/profile_json`（:49-51）：迁移 v102 为微信加的三列——purpose 区分登录/绑定/重新核验用途，`provider=wechat_registration` 承载十分钟有效的一次性注册补全票据；首次微信注册的临时昵称头像存 profile_json，成功消费即清空，不保存微信 Token 与 AppSecret（`backend/internal/database/migrations.go:357-369`；文档 :98-100）。同一张 state 表用 purpose 列扩展出第三种 OAuth 流程，没有为微信单独建表。
- `reauth_user_id/reauth_session_id`（:52-53）：把重新核验绑定到发起的账号与会话（文档 :559）。
- `accepted_terms`（:59）：迁移 v33 补的非空布尔默认 false，不替历史流程补造同意记录——同意标志是一次性状态，不是长期协议签署表。

### email_verification_codes（`backend/internal/model/models_identity.go:65-74`）

`code_hash` 是带用途隔离的 HMAC 哈希（purpose 列区分 registration/password_reset）；`attempts` 限次（迁移 v35 补列）；10 分钟过期单次消费。密码找回在单事务内条件消费（文档 `docs/content/docs/backend/backend-database.mdx:682-684`）。

### 认证通知四表（`backend/internal/model/models_notifications.go:8-71`）

`auth_verifications`（:45-64）把 profile_email 用途的验证码绑定到当前用户、当前会话与密码状态；`notification_quota` 是通知频控的配额行；`sms_channels`/`sms_records`（:8-43）分别存短信渠道配置与每次发送记录。四张表由迁移 v35 一次性补齐（`backend/internal/database/migrations.go:236-251`），并同批给 users 补 `phone`/`email_verified_at`/`phone_verified_at` 列与非空手机号唯一索引——「认证通知」是先有凭据表、再有验证方式列的一次成套扩展。

### user_avatars（`backend/internal/model/models_user_avatar.go:6-10`）

user_id 主键 + 标准化 PNG 字节。上传 5 MiB 上限、服务端居中裁剪到 512×512；与用户头像选择同事务保存，独立于创作素材资源体系——头像进数据库备份而不进资源删除检查（文档 :557）。

### user_groups / user_group_channels（`backend/internal/model/models_user_group.go:26-48`）

- `ratio_basis_points` 万分比折扣（10000 = 不打折）、`points_per_usd`/`points_per_cny` 货币兑换微积分（0 = 该分组不能用该货币计价的模型）（:34-36）；`badge_label/badge_style`（:31-32）是用户端徽章外观（none/vip/svip），运营参数直接落分组行。
- `model_overrides_json`（:38）：模型级倍率与兑换比例的 JSON 数组（值对象 `UserGroupModelOverride`，:52-57），0 表示沿用分组默认——「分组默认 + 模型例外」两层定价不需要第二张表。
- `user_group_channels` 复合主键 `(group_id, channel_id)`（:44-48）：`all_channels=true` 时整表不读；分组渠道绑定同事务整体替换（文档 :339）——「全开」和「逐个挑」两种模式共用一张绑定表，切换模式不迁移数据。
- default 分组启动时补齐、不可删除；删除其他分组前必须没有用户（文档 :338）。

### teams / team_memberships / team_invitations（`backend/internal/model/models_team.go:24-53`）

三个状态常量集先看清楚：团队 active、成员 owner/member、离队 left；邀请 pending/accepted/rejected/revoked/expired（:12-22）。部分唯一索引都建在「活动态」上，终态行不受约束。

- `teams.parent_id` 空串表示公司或独立团队，非空指向根空间（:28）；公司与小组是同一张表的自引用两层，成员须同时持有公司成员关系（文档 `docs/content/docs/backend/backend-database.mdx:70`）。角色只有 owner/member 两种（`backend/internal/model/models_team.go:13-16`），小组管理员不再分层——权限复杂度压在「是否有效成员」一个判断上。
- `team_memberships`：`(team_id, user_id)` **部分唯一**仅约束 `status='active'`（:36-37）；`ended_at` 记录离队——离队保留历史行，再加入生成新关系，不继承旧账户（文档 :74）。
- `team_invitations`：`(team_id, invitee_user_id)` 部分唯一仅约束 `pending`（:46-48）——同队同人最多一条待处理邀请；状态机 pending/accepted/rejected/revoked/expired（:17-21）。
- **个人内容不搬入团队**：`canvas_projects` 等业务表的归属键是账号 ID 或 `t:<teamId>` 内容键（`backend/internal/model/models_team.go:8-10`），各团队从空库零余额开始（文档 :68,77）。团队功能开关存 `system_settings` 的 `feature_availability.teamsEnabled`，缺失按关闭处理（文档 :70）。团队划拨与团队账户见 [credits-and-billing](credits-and-billing.md)。

### team_asset_publications（`backend/internal/model/team_assets.go:14-30`）

素材跨空间发布的幂等账：`(team_id, idempotency_key)` 唯一（:20-22）；`request_hash` 防同键不同载荷；`source_resource_id` 带外键 `OnDelete:RESTRICT`（:26-28）——注释明说这个临时外键的作用是「在 SQLite 和 PostgreSQL 上把源资源删除与发布过程串行化」，发布行兼任保护锁。

### plugin_platform_states / user_plugin_states（`backend/internal/model/models_plugin.go:7-24`）

平台表 plugin_id 主键 + available 布尔（:7-13），管理员变更写审计；用户表 `(user_id, plugin_id)` 唯一（:19-20）。有效状态由服务端计算为 `platform_available AND user_enabled`：官方插件无平台记录默认可用，用户无个人记录默认停用——历史上全局启用的工作流插件在用户首次保存个人选择前沿用旧状态（文档 `docs/content/docs/backend/backend-database.mdx:803`）。两级默认值不对称（平台宽松、用户保守）是刻意选择：停用是硬上限，启用是个体行为。

### skills / skill_versions / skill_files（`backend/internal/model/models_platform.go:162-225`）

- `skills` 是元数据 + 当前版本指针（`current_version_id`）+ GitHub 同步状态（:170,175-184）；`instruction` 只是入口 SKILL.md 的兼容投影，目录文件不展开写入（文档 :692）。
- `skill_versions` 不可变：内容哈希、入口路径、规范化 ZIP 存储键、文件数、GitHub commit（:203-214）；ZIP 正文在数据目录 `skill-packages/`，上传时校验路径越界、软链、重复路径、解压大小（文档 :700）。
- `skill_files`：`(skill_version_id, path)` 唯一（:218-219），只存路径、类型、MIME、大小、SHA-256，不存正文。
- 同步回路的状态也在 `skills` 行上：`sync_status/sync_error/last_checked_at/last_synced_at/auto_update`（:180-184），后台每 6 小时检查开启自动更新的技能并记录失败（文档 :700）。同步失败不回滚已发布版本——`skill_versions` 不可变，失败的只是下一次更新。
- 管理员修改记录 `admin_info_edited_at`/`admin_content_edited_at`（:197-198）：非空时启动同步与 GitHub 同步分别让路，见 [logs-and-observability](logs-and-observability.md) 第 3 节。`status` 三值（1 上架 / 0 下架 / 2 旧版退休，:156-160）：迁移 v83 一次把退休清单里未经管理员编辑的内置技能转 2，保留文件与用户关系，后台可再上架（文档 :299）——「退休」是独立状态而不是删除，因为用户安装关系还在。
- `builtin_skill_tombstones`（`backend/internal/model/builtin_skill_tombstone.go:7-11`）：删除内置技能写墓碑，启动同步跳过重建（迁移 v40）——用一行墓碑对抗「同步循环复活已删对象」。

### 技能策展五表（迁移 v46/v47 独建，`backend/internal/model/skill_curation.go:3-21`、`skill_curation_roots.go:3-27`）

`skill_curation_settings`（单行开关，`id=1`）、`skill_curation_categories`（`(root_tag, normalized_name)` 唯一，`backend/internal/model/skill_curation.go:11-12`）、`skill_curation_assignments`（技能 × 分类复合主键）、`skill_curation_roots`（固定五根，播种 `DefaultSkillCurationRoots`，`backend/internal/model/skill_curation_roots.go:19-27`）、`skill_curation_root_assignments`。它们**不在** `Models()` 注册表里，只由迁移创建与播种（`backend/internal/database/skill_curation.go:9-13`）；根停用时用派生默认桶、根表为空回落固定五类（文档 `docs/content/docs/backend/backend-database.mdx:869`）——「功能级表走迁移」避免污染全局模型注册表，代价是这些表要靠迁移文档而非注册表来发现。

## 4. 状态机与不变量

- **邀请状态机**：pending → accepted/rejected/revoked/expired；唯一约束只护 pending 态，终态允许多条历史行（`backend/internal/model/models_team.go:17-21,46-48`）。
- **成员关系不变量**：加入/离队不改旧行语义——离队写 `ended_at`，再加入新行（:39-41）；账户与内容归属跟着 membership_id 走，不跟 user_id（文档 :74）。
- **绑定不变量**：user_identities 的 `(provider, subject)` 唯一由数据库裁决并发绑定；注册事务同时消费票据与验证码、建用户、建身份，失败全回滚（文档 :100）。
- **插件有效状态**：`platform_available AND user_enabled` 在服务端计算，前端隐藏按钮不算数（`docs/content/docs/backend/backend-database.mdx:803`）。
- **技能上架状态**：`skills.status` 1 上架 / 0 管理员下架 / 2 旧版退休（`backend/internal/model/models_platform.go:156-160`）；迁移 v83 一次性把「退休清单且未经后台编辑」的内置技能转为 2，此后管理员决定优先（文档 :299）。

## 5. 典型查询与支撑索引

| 查询 | 索引/约束 |
| --- | --- |
| 第三方登录回调查身份 | `idx_user_identity_provider_subject (provider, subject)` 唯一 |
| 校验 OAuth 回调 state | `o_auth_states.state_hash` 唯一 + expires_at 索引 |
| 用户是否在团队 active | `idx_team_active_member (team_id, user_id) WHERE status='active'` 部分唯一 |
| 待处理邀请去重 | `idx_team_pending_invite WHERE status='pending'` 部分唯一 |
| 分组可见渠道 | `user_group_channels` 复合主键前缀 group_id |
| 我的技能库列表 | `idx_user_skill_state_user_skill (user_id, skill_id)` 唯一 |
| 用户目录生效插件 | plugin 两表各按 plugin_id / (user_id, plugin_id) 唯一键点查 |
| 内置技能启动同步跳过已删 | `builtin_skill_tombstones` 全表很小，启动时整表载入比对（迁移 v40） |
| 技能广场按作者/标签检索 | `skills.author_name/name/tag/status` 单列索引（`backend/internal/model/models_platform.go:165-189`） |

## 6. 取舍与坑

- **迁移 v106-108（团队三连）是「共存不搬库」的教科书**：团队空间上线时个人项目、画布、素材、历史任务一律不迁移，团队从零开始；`shared_workspace_content`（v108）只搬「旧编辑器」遗留内容且失败即整事务回滚（`docs/content/docs/backend/backend-database.mdx:68-84`）。照搬要点：给存量产品加多租户，先让新空间空跑，再考虑要不要搬历史。
- **迁移 v107 用一列自引用表达公司/小组**：没有 company_id/company_memberships 第二套表，小组指向根空间、资金划转同事务更新双方公共账户（文档 :70）。两层组织够用；三层以上再考虑闭包表。
- **迁移 v75 的分组计价**：折扣与汇率落分组行、快照进订单（`billing_orders.user_group/price_currency/currency_rate_microcredits`，`backend/internal/model/models_finance.go:76-80`），改分组不改历史订单。风险点写在文档里：分组不存在时目录报价失败关闭，**不回退默认分组**——静默回退会让折扣失效还看不出错（`docs/content/docs/backend/backend-database.mdx:340-345`）。
- **迁移 v51-53 的版本号事故是现成的流程课**：工作台迁移曾占用 v51，后续版本把个人资料安全、头像预设、登录日志固定为 51-53，工作台迁移归一为 v54；迁移器只在名称与校验和精确匹配、且不存在更高记录时才改写账本，否则拒绝启动（`backend/internal/database/migrations.go:1324-1363`；文档 :605）。教训：并行开发的迁移编号要先占坑（这个项目后来用「44/45 预留」注释表达，`backend/internal/database/migrations.go:69`）。
- **凭据最小化贯穿全子域**：验证码 HMAC 哈希、OAuth state 哈希、注册票据存哈希明文只在 Cookie、SMTP 凭据密文、头像裁剪标准化。共同点是「能算出来的不存、存了用不到的删掉」。
- **分组计价的例外用 JSON 不用表**：`model_overrides_json` 数组（`backend/internal/model/models_user_group.go:38,52-57`）承载「模型级倍率」，条目少、随分组整体读写，建表反而要引入第三层 join；例外条目会被单独检索时才值得建表。
- **不该照搬**：`users.user_group` 用编码字符串而不是外键 ID，省了 join 但把「分组改名」变成了连带更新；分组少且稳定时可行，分组会被批量运营调整的模型请用 ID + 缓存。

## 来源

- [oss] ddcat-ai/open-ai-canvas @ 037b5833，MIT。账号与身份 `backend/internal/model/models_identity.go:5-74`；通知凭据 `backend/internal/model/models_notifications.go:8-71`；分组 `backend/internal/model/models_user_group.go:5-57`；团队 `backend/internal/model/models_team.go:8-53`、`backend/internal/model/team_assets.go:14-30`；插件 `backend/internal/model/models_plugin.go:5-24`；技能 `backend/internal/model/models_platform.go:156-289`；策展 `backend/internal/model/skill_curation.go:3-21`、`backend/internal/model/skill_curation_roots.go:3-27`。
- [oss] 同上，迁移 `backend/internal/database/schema.go:230-233`；`backend/internal/database/migrations.go:236-251,357-369,780-793,1324-1363`；`backend/internal/database/skill_curation.go:9-13`。
- [doc] 仓库专题文档 `docs/content/docs/backend/backend-database.mdx:68-84,96-103,555-559,675-709,797-803,332-345`。

## 未核实

- OIDC/Linux.do 登录的身份字段映射细节：只确认了 provider/subject 机制与微信拼接规则，其余 provider 的 subject 构造未读。
- `user_avatars.data` 的存储格式（PNG 字节列 vs hex）：确认是标准化 PNG，列类型细节未读 DDL。
- 团队邀请过期（expired）状态的判定时机（查询时判断 vs 定时任务）：未读实现。
- `notification_quota` 的配额维度与重置周期：只确认表存在，字段语义未逐列读。
