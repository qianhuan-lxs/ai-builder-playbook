# Redmine 领域对象全景

> 基线：redmine/redmine @ commit 59a66ef（master 只读快照，经 GitHub tarball 获取）。本文 `路径:行号` 相对快照根目录，只对该 commit 有效 [1]。

## 口径

- **数了什么**：遍历 `db/migrate/` 全部 332 个迁移文件，统计 `create_table` 语句，得到 64 个不同表名；扣除在迁移 up 方法中被整体删除的 5 张（issue_histories、permissions、permissions_roles、open_id_authentication_associations、open_id_authentication_nonces），现存 **59 张业务表**。
- **没数什么**：Rails 框架表（schema_migrations 等）、插件目录下自带的建表、视图。快照中没有 `db/schema.rb`，结论从迁移静态推导，未在真实安装的数据库上核对。
- **schema 定义在哪**：`db/migrate/001_setup.rb`（初始 24 张表）+ 331 个增量迁移；本文行号均指向迁移文件或 `app/models/` 模型文件。

## 项目与模块域（5 张）

一个项目就是一行 projects：既是组织树的节点（parent_id + 嵌套集列），又是权限边界，还是功能开关的宿主。项目能启用哪些工单类型由 projects_trackers 控制，能开哪些功能由 enabled_modules 控制，路线图里程碑挂在 versions 上。版本还有 sharing 列支持跨项目共享（有专门索引）。issue_categories 是项目内的问题分类。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/projects-and-modules.md](schema/projects-and-modules.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| projects | 项目本体 | parent_id + lft/rgt 嵌套集；status 四值；identifier 唯一索引（`db/migrate/20241213003659_add_unique_index_to_projects_identifier.rb:3`） | 组织树与权限边界合一；归档状态直接参与权限 SQL | 是 |
| projects_trackers | 项目可用的工单类型 | (project_id, tracker_id) 唯一索引（`db/migrate/20090312194159_add_projects_trackers_unique_index.rb:4`） | 纯关联表也补唯一索引防重复配置 | 提及 |
| enabled_modules | 每项目功能开关，一行一个模块 | project_id + name | 用 EXISTS 子查询折进权限 SQL，而不是位图列 | 是 |
| versions | 路线图版本（里程碑） | project_id；sharing 支持跨项目共享（`db/migrate/20091119203529_add_versions_sharing.rb`，有 sharing 索引） | 版本可跨项目共享，解决多项目联合路线图 | 否 |
| issue_categories | 项目内问题分类 | project_id 索引（`db/migrate/001_setup.rb:103`） | 常规 | 否 |

## 身份与凭据域（6 张）

所有「主体」都在 users 一张表里：真实用户、用户组、匿名用户用 type 列做 STI——权限计算因此只需一条路径。邮箱独立成表支持多地址；七类凭据按 action 分型塞进 tokens；LDAP 等外部认证源单独一张表。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/identity.md](schema/identity.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| users | 用户/组/匿名 STI 共表 | type 列；(id, type) 索引（`db/migrate/20091017214336_add_missing_indexes_to_users.rb:3`）；lower(login) 功能索引仅 PG/SQLite（`db/migrate/20260319062845_add_index_to_users_lower_login_on_postgres_and_sqlite.rb:4`） | 组与用户同表，assignee 可指向组 | 是（users 节） |
| groups_users | 用户↔组多对多 | `id => false` 纯关联（`db/migrate/20090704172355_create_groups_users.rb:3-5`） | 组继承身份的关键边 | 否 |
| email_addresses | 一个用户多个邮箱 | user_id；is_default/notify 布尔（`db/migrate/20150113194759_create_email_addresses.rb:3-8`） | users.mail 列 2015 年迁来——多值属性独立成表 | 是（users 节） |
| user_preferences | 个人偏好 | user_id + others text（`db/migrate/008_create_user_preferences.rb:3-5`） | 低频偏好用「others 口袋列」而非加列 | 否 |
| tokens | 七类凭据按 action 分型 | value 唯一索引（`db/migrate/20130201184705_add_unique_index_on_tokens_value.rb`） | 有效期与并存上限留在模型常量 | 是 |
| auth_sources | LDAP 等外部认证源 | type STI；(id, type) 索引（`db/migrate/20091017213415_add_missing_indexes_to_auth_sources.rb` 一系列） | 绑定凭据（account_password）也入库，注意加密与权限 | 否 |

## 成员与权限域（4 张）

权限 = 角色里勾选的权限数组 × 成员在项目里挂的角色 × 项目是否启用该模块，三者都在一条 SQL 里相遇。members 是「人 × 项目」的唯一成员行，member_roles 把多角色拆成子表，roles 用 text 列存权限名数组，内置角色用 builtin 整型消化「非成员」「匿名」两个特殊情况。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/members-and-roles.md](schema/members-and-roles.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| members | 用户×项目成员行 | user×project 唯一索引（`db/migrate/20101104182107_add_unique_index_on_members.rb`）；成员级 mail_notification（`db/migrate/075_add_members_mail_notification.rb:3`） | 通知偏好是「人×项目」属性，不是用户属性 | 是 |
| member_roles | 成员的多角色 | member_id + role_id（`db/migrate/20090503121501_create_member_roles.rb:3-5`） | 从 members.role_id 拆出（20090503121510 删旧列） | 是 |
| roles | 角色与权限数组 | builtin 整型 0/1/2；permissions text（`app/models/role.rb:37-38,79`） | 权限清单在代码注册，库只存勾选 | 是 |
| roles_managed_roles | 角色委托：能管理哪些角色 | (role_id, managed_role_id) 唯一索引（`db/migrate/20150528093249_add_unique_index_on_roles_managed_roles.rb`） | 自引用 HABTM 表达委托 | 否 |

## 工单域（9 张）

issues 是全系统的引用中心；trackers/issue_statuses/workflows 三个字典把「类型、状态、谁能走哪步」数据化；issue_relations 表达工单间方向性关系；watchers 多态关注；journals/journal_details 组成字段级审计时间线；time_entries 记工时并冗余年/月/周列。深读见 [work-items.md](work-items.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/work-items.md](schema/work-items.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| issues | 工单本体（约 30 列宽表） | lock_version 乐观锁；parent_id/root_id/lft/rgt 子任务树；(root_id, lft, rgt) 索引（`db/migrate/20100313171051_add_index_on_issues_nested_set.rb:3`） | 宽表 + 树列 + 乐观锁叠在一张表 | 是 |
| trackers | 工单类型 | default_status_id（`db/migrate/20141029181752_add_trackers_default_status_id.rb:3`）；fields_bits 位开关（20120705074331） | 「默认状态」归属 tracker 而非状态表 | 是 |
| issue_statuses | 状态字典 | is_closed 驱动 open 判断（`app/models/issue.rb:89-93`） | 颜色列曾入库后被删（077 号迁移） | 是 |
| workflows | 状态机 + 字段规则 | type STI 共表（`db/migrate/20120714122000_add_workflows_type.rb:3`）；(tracker, role, old, new) 组合语义 | 权限与状态机在同一条规则里相遇 | 是 |
| issue_relations | 工单关系（方向 + 延迟） | issue_from_id/issue_to_id/relation_type/delay（`db/migrate/042_create_issue_relations.rb:3-7`） | 方向性关系用两条外键列而不是对称表 | 深读 |
| watchers | 多态关注 | (watchable_id, watchable_type) 与 (user_id, watchable_type) 双索引 | 两个查询方向各建一条 | 深读 |
| journals | 工单时间线 | (journalized_id, journalized_type) 索引；private_notes 行级布尔 | 评论与字段变更合流 | 是 |
| journal_details | 字段级 diff | property/prop_key/old_value/value（`db/migrate/007_create_journals.rb:15-21`） | diff 存 ID + 字符串，展示时翻译 | 是 |
| time_entries | 工时 | tyear/tmonth/tweek 冗余列（`db/migrate/032_create_time_entries.rb:11-13`）；五个查询方向索引 | 时间成分列换掉不可索引的日期函数 | 深读 |

## 自定义字段域（6 张）

EAV 三件套：字段定义（custom_fields，STI 分域 + 校验规则数据化）、字段取值（custom_values，多态 text）、三张适用范围关联表（tracker/project/role）。枚举型字段的候选值单独一张 custom_field_enumerations。深读见 [custom-fields.md](custom-fields.md)。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/custom-fields.md](schema/custom-fields.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| custom_fields | 字段定义注册表 | type STI；(id, type) 索引（`db/migrate/20091017214107_add_missing_indexes_to_custom_fields.rb:3`）；format_store 私有配置 | 字段定义是行不是列；格式配置用口袋列 | 是 |
| custom_values | 多态取值 | (customized_type, customized_id) 复合索引（`db/migrate/066_add_custom_value_customized_index.rb:3`） | 值统一 text，过滤排序代价在查询端 | 是 |
| custom_fields_trackers | 字段适用的工单类型 | (custom_field_id, tracker_id) 唯一（`db/migrate/20130207175206_add_unique_index_on_custom_fields_trackers.rb:15`） | 常规 | 深读 |
| custom_fields_projects | 字段适用的项目 | (custom_field_id, project_id) 唯一（`db/migrate/20130207181455_add_unique_index_on_custom_fields_projects.rb:15`） | is_for_all=true 时不用这张表 | 深读 |
| custom_fields_roles | 字段对哪些角色可见 | (custom_field_id, role_id) 唯一（`db/migrate/20130713104233_create_custom_fields_roles.rb:7`） | 可见性三级收敛的关键边 | 深读 |
| custom_field_enumerations | 枚举字段候选值 | custom_field_id + name + position（`db/migrate/20151025072118_create_custom_field_enumerations.rb:3-8`） | 枚举候选值不进 enumerations，单独小表 | 深读 |

## 附件与文档域（2 张）

attachments 单表多态挂任意宿主，逻辑名与磁盘名分离；documents 是带分类的项目文档节点，附件复用 attachments。深读在卡片 attachments 节。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/attachments-and-documents.md](schema/attachments-and-documents.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| attachments | 任意对象的文件 | (container_id, container_type) 复合索引；downloads 行内计数（`db/migrate/001_setup.rb:26-37`） | 磁盘名随机化 + disk_directory 分桶 | 是 |
| documents | 项目文档节点 | project_id + category_id（枚举）（`db/migrate/001_setup.rb:83-89`） | 分类复用 enumerations——字典表多租户化的实例 | 否 |

## 查询域（2 张）

用户保存的过滤器：三种 STI（issue/project/time entry）共用一张 queries，定义全部 text 序列化；公开查询可按角色共享（queries_roles）。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/queries.md](schema/queries.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| queries | 保存的过滤器 | type STI；visibility 三值（`db/migrate/20130710182539_add_queries_visibility.rb:3`） | 过滤器定义序列化成 text，不做关系拆解 | 是 |
| queries_roles | 公开查询的角色范围 | (query_id, role_id) 唯一（索引清单 `queries_roles_ids`） | 「按角色可见」用关联表而非枚举列 | 否 |

## 代码集成域（5 张）

版本库配置（repositories）→ 提交（changesets）→ 文件变更（changes），提交与工单多对多（changesets_issues），merge 父子关系单独一张 changeset_parents。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/repositories-and-changesets.md](schema/repositories-and-changesets.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| repositories | 每项目版本库配置 | project_id；登录/密码/root_url 增量加入（026、031 号迁移） | 外部系统凭据入库，注意脱敏 | 否 |
| changesets | 提交 | (repository_id, revision) 唯一（`db/migrate/034_create_changesets.rb:10`）；revision 从 int 改 string（091 号迁移） | 唯一索引做外部数据幂等；类型变更重建索引 | 是 |
| changes | 提交内文件变更 | changeset_id；action 单字符 A/M/D（`db/migrate/035_create_changes.rb:3-9`） | 路径全量存字符串，不做树表 | 否 |
| changesets_issues | 提交↔工单 | (changeset_id, issue_id) 唯一（`db/migrate/040_create_changesets_issues.rb:7`） | 引用解析天然幂等 | 否 |
| changeset_parents | merge 的父提交 | `id => false`，双向普通索引（`db/migrate/20110902000000_create_changeset_parents.rb:3-8`） | DAG 关系不设主键行，纯边表 | 否 |

## Wiki 与协作内容域（10 张）

Wiki 是「页面树 + 当前内容 + 全版本历史 + 改名重定向」四层结构；论坛是版块（boards，带计数列）+ 线程（messages，parent_id 树）；news 是项目新闻，评论走多态 comments；reactions 是多态点赞。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/wiki-and-collaboration.md](schema/wiki-and-collaboration.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| wikis | 每项目一个 Wiki 容器 | project_id + start_page（`db/migrate/027_create_wikis.rb:3-6`） | 容器与页面分开，起始页是配置 | 否 |
| wiki_pages | 页面树 | (wiki_id, title) 唯一索引；parent_id 树 | 页面标题唯一性按 Wiki 范围 | 否 |
| wiki_contents | 页面当前内容 | page_id + version 整型指针（`db/migrate/029_create_wiki_contents.rb:3-10`） | 当前内容与历史分离，读路径短 | 否 |
| wiki_content_versions | 全部历史版本 | data binary + compression 列（同上文件 :12-20） | 历史压缩存储（如 deflate），省空间 | 否 |
| wiki_redirects | 改名后的旧标题重定向 | (wiki_id, title) 索引（067 号迁移） | 软链接式兼容旧 URL，带 created_on 便于过期清理 | 否 |
| boards | 论坛版块 | topics_count/messages_count/last_message_id 计数列（`db/migrate/045_create_boards.rb:8-10`） | 列表页零聚合 | 否 |
| messages | 帖子/回帖线程 | board_id + parent_id 树；replies_count/last_reply_id（`db/migrate/046_create_messages.rb:9-10`） | 线程用邻接表 + 计数列 | 否 |
| news | 项目新闻 | project_id 可空（全站新闻）；comments_count（011 号迁移） | 常规 | 否 |
| comments | 多态评论 | commented_type/commented_id（`db/migrate/010_create_comments.rb:3-9`） | 评论表多态化，news/wiki 共用 | 否 |
| reactions | 多态点赞 | (reactable_type, reactable_id, user_id) 唯一（`db/migrate/20250423065135_create_reactions.rb:8`） | 唯一索引防重复点赞 | 否 |

## 配置与枚举域（2 张）

settings 是全局 KV（带 updated_on 缓存失效）；enumerations 是「全局默认 + 项目级覆盖」的字典表，STI 分型。两者都在卡片精读。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/settings-and-enumerations.md](schema/settings-and-enumerations.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| settings | 全局 KV 配置 | name 索引；updated_on 驱动缓存失效（`app/models/setting.rb:329-334`） | name 长度上限会咬人（017 号迁移注释） | 是 |
| enumerations | 可共享字典（优先级/活动/分类） | type STI；project_id 为空即全局共享（`app/models/enumeration.rb:39`）；(id, type) 索引 | 「默认 + 覆盖」两层字典 | 是 |

## 数据导入域（2 张）

CSV 导入做成任务表 + 行级结果表：imports 存文件、配置（settings text）与进度，import_items 存每行结果与生成对象的 ID。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/imports.md](schema/imports.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| imports | 导入任务 | type STI（IssueImport/TimeEntryImport…）；finished 布尔（`db/migrate/20150730122707_create_imports.rb:3-11`） | 导入配置序列化，任务可恢复 | 否 |
| import_items | 行级结果 | import_id + position + obj_id + message（`db/migrate/20150730122735_create_import_items.rb:3-8`） | 行级 obj_id 回写让「导入的行」可追溯 | 否 |

## 集成与扩展域（5 张）

OAuth2 Provider 用 Doorkeeper 标准三表；webhook 按用户定义、按项目订阅；表结构常规。

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/integrations.md](schema/integrations.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| oauth_applications | 第三方应用注册 | Doorkeeper 标准结构（`db/migrate/20250611092155_create_doorkeeper_tables.rb`） | 采用成熟 gem 的表结构而非自造 | 否 |
| oauth_access_grants | 授权码 | Doorkeeper 标准结构 | 常规 | 否 |
| oauth_access_tokens | 访问令牌 | Doorkeeper 标准结构 | 常规 | 否 |
| webhooks | webhook 定义 | url limit 2000 + secret + events text；user_id/active 索引（`db/migrate/20251007073256_create_webhooks.rb:3-8`） | 订阅事件列表 text 存储 | 否 |
| projects_webhooks | 项目↔webhook 订阅 | project_id/webhook_id（同上文件 :10-13） | 常规 | 否 |

## 其他（1 张）

本子域每张表的全部字段（列、类型、约束与索引）见 [schema/misc.md](schema/misc.md)。

| 表 | 用途 | 关键关系与约束 | 值得学或要小心的决策 | 卡片精读 |
| --- | --- | --- | --- | --- |
| non_working_dates | 非工作日历 | date + name（`db/migrate/20261005121927_create_non_working_dates.rb:3-5`） | 节假日展开成行而不是 JSON 列表，可 JOIN 可索引 | 否 |

## 来源

- [1] [oss] redmine/redmine @ commit 59a66ef（master 分支只读快照，经 GitHub tarball 获取；本文所有 `路径:行号` 相对快照根目录。许可证：LICENSE.txt 声明 GPLv2 or later，全文见 doc/COPYING）

## 未核实

- 59 张为迁移静态推导，未在真实安装数据库核对；插件建表未计入。
- issue_relations 的唯一索引（20111201201315 号迁移）具体列、auth_sources (id, type) 索引的精确迁移号、queries_roles 索引所在的迁移文件名未逐一打开核对，来自全量 add_index 汇总扫描。
- versions.sharing 的取值语义未读模型代码。
- oauth 三表列清单只确认来源文件，未逐列展开。
