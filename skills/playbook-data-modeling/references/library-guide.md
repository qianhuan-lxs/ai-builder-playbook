# 建模库指南：读卡片的约定、编写规格与维护

行业数据建模库是技能 `playbook-data-modeling`：入口、读法和卡片索引在它的 `SKILL.md`，卡片、领域对象全景、表结构、子域深读和跨项目对照在它的 `references/` 下。本文写给两类读者：想弄清卡片里的基线、口径和标记是什么意思的人，以及撰稿的人和 Agent。新增或修改卡片前读完本文。

## 读卡片的约定

- **基线**：每张卡片基于一个只读快照（通过 GitHub tarball 下载），开头写明 commit。`路径:行号` 相对快照根目录，只对该 commit 有效。
- **四层结构**：
  1. **卡片**（`references/cards/`）：入口。讲这个行业的建模难题、骨干实体关系、12–18 张骨干表的逐列解读、性能优化、可迁移的模式。
  2. **领域对象全景**（`references/detail/<项目>/object-map.md`）：项目自己建的全部业务表，按子域分组。要设计一个新领域的表时，先在这里看「这类业务通常有哪些对象」。
  3. **表结构**（`references/detail/<项目>/schema/<子域>.md`）：每个子域每张表的原始字段定义——列、类型、约束、索引，逐列照录，不概括。想照着设计一张表时读这一层。17 个项目都有。
  4. **子域深读**（`references/detail/<项目>/<子域>.md`）：只在表多的项目里写。把一个子域的实体、约束、状态机、查询与索引讲透，回答的是「为什么这样设计」。
- **卡片里的「表结构」一行与「表结构」层不是一回事**：卡片「骨干表逐列解读」里每张表先用一行列出表结构，常规列（主键、时间戳、普通外键）合并带过，把篇幅留给设计意图；要看一张表全部的列，读「表结构」层，那里逐列照录、不概括。
- **表数量的口径**：只数项目自己建的业务表，不含框架的会话、缓存表和数据库内部表；按同一规则分表的（按月份、按站点等）算一类，并写明分表规则。以基线上的最终 schema 为准：迁移里建过、后来被删掉或取代的表不算，在小节正文里交代去向；只在迁移里建、没有模型类的表真实存在，要算进去并注明。
- **许可证**：以快照里的 `LICENSE` 文件为准；GitHub 识别不出时由拆解人判断并说明依据。借鉴设计思路不受影响，复制代码必须遵守对方许可证。
- **性能与优化**：只收录从 DDL、迁移、索引、查询代码或官方文档里读到的内容；没读到就写「未读到」。
- **规模**：star 数只是规模参考，以仓库页面为准。

## 编写规格

### 卡片

按这个顺序写：

1. **概况**：项目、定位、技术栈与数据库、规模（表数量、star 数）、基线 commit、快照取法。表数量写成「N 张」，索引脚本要读它。
2. **建模难题**：这个行业的业务有什么不好建模的地方，3–6 条。
3. **骨干实体关系**：mermaid `erDiagram`，只画骨干表，能看出归属和引用方向。
4. **子域与深读**：一行一个子域：子域名、解决什么问题、表数量、深读文件的链接；没有深读文件时指向全景里对应的小节。
5. **骨干表逐列解读**：12–18 张，每个核心子域至少一张；项目总表数不够时写全部核心表。每张表写：用途 → 表结构（`id`、时间戳、普通外键这些常规列合并成一行）→ 每个非显然列的设计意图（带 `路径:行号`）→ 这张表的主要查询，和支撑它们的索引。
6. **性能与数据库优化**：索引、反范式与计数缓存、预聚合、分区或分表、大表迁移、连接池与锁，逐条给出处。
7. **可迁移的建模模式**：一张表，模式名必须用受控词表（定义在仓库根的 `scripts/build-pattern-index.mjs`），写这个项目怎么做的、在哪个文件、照搬时要注意什么。
8. **来源**、**未核实**。

卡片第一行的引语要含「最值得学的是……」，索引脚本据此拆出技能入口里「最值得学的建模问题」一栏。这一栏不带引用编号，引语里的编号不会带进索引。

### 领域对象全景

文件是 `references/detail/<项目>/object-map.md`，`<项目>` 与卡片文件名同名。

- 第一行是基线：仓库与 commit、许可证，与卡片一致。全景和深读里的 `路径:行号` 同样只对该 commit 有效。
- 开头写口径：数了什么、没数什么、表总数、schema 定义在哪几个文件。
- 每个子域一个小节。先用 2–5 行讲这个子域解决什么业务问题、表之间怎么分工；再用表格列出全部表，列为：表、用途、关键关系与约束、值得学或要小心的决策、是否在卡片里精读。
- 每张表只占一行。「表」一列写数据库里的真实表名，不写 ORM 的模型类名（Django 项目是 `app_label_类名小写`，有 `Meta.db_table` 时以它为准）；要回到源码时，在「用途」里带上模型类名。没有值得记的决策就写「常规」。

### 表结构

文件是 `references/detail/<项目>/schema/<子域>.md`，子域划分与全景的小节一致，一个子域一个文件。

- **只照录，不解读**：每张表列出全部列——列名、源码里的字段名与类型、类型与长度的标签、约束与默认值、索引。复合索引、带条件的索引在表后展开说明；不建列的关联字段单独列出。设计意图放在深读里，这里不写。
- **用词统一**，各项目一致，方便横向对照：约束格依次写「主键」「自增」「非空」「唯一」「默认 `原值`」「外键 → `表.列`」「检查 `表达式`」，用「；」分隔；索引格写索引名，并标注（唯一）（复合）（带条件）；复合索引、带条件的索引在表后的「索引明细」里写列顺序与条件。常规列（主键、时间戳）与隐含列（框架自动加的自增主键、`created_at` / `updated_at`）也是列，照列不省。
- **用脚本提取，不手抄**：表定义在哪（结构体、`schema.rb`、Prisma、liquibase、DDL），就从哪里提取。公共部分（读全景的小节、校验覆盖、按统一格式写文件）在 `scripts/extract/_shared.mjs`，每个项目的脚本只负责把源码里的表定义翻译成它要的结构，放在 `scripts/extract/<项目>.mjs`，读卡片声明的 commit 上的源码，输出到 `schema/` 目录。生成后运行 `scripts/link-schema.mjs <项目目录名>` 接线。基线升级后重跑，不要手改生成的文件。
- **只照录事实，不贴原文**：列名、类型、约束、索引、列注释是事实，可以照录；建表语句、模型代码不整段复制——快照里有 GPL、AGPL、LGPL 许可证的项目，成段复制会把它们的许可证条款带进本仓库。
- **派生规则要对着上游源码移植**：表名、列名、索引名如果是由框架按规则派生的（如 GORM 的蛇形命名），把规则从框架对应版本的源码移植过来，并用框架自带的测试用例校验；凭直觉写复数、大小写最容易错。
- **每张表给出来源**：标题用数据库里的真实表名，ORM 项目在「来源」行写出模型类名；`路径:行号` 指向它的定义，写完用 `skills/playbook-project-research/scripts/audit-citations.mjs` 核一遍。
- **提取后自检**：全景里列出的表必须全部对上源码里的定义，对不上就报错；再用一个独立的线索交叉验证列名，比如列名与字段的 `json` 标签名。外键目标这类必须落到具体值的格子，解析不出来就报错退出，不输出空值或占位符。选定的源头与另一条线索不一致的列（如模型里已不声明、迁移账本里还建着），在对应表的「来源」行后面写一句备注，列清单仍按选定的源头照录。
- **接回其他层**：全景的每个小节指向对应的表结构文件，深读开头指向它涉及的子域的表结构文件。

### 子域深读

项目业务表超过 25 张时，为每个核心子域写一篇，共 3–6 篇；子域确实很多的项目最多 8 篇，业务表超过 150 张的可到 10 篇。审计日志、登录会话、系统设置这类通用子域不单独写，在全景里带过。每篇第一行是基线（仓库与 commit、许可证），然后按这个顺序：

1. 子域要解决的业务问题
2. 实体与关系（可带图）
3. 每张表的非显然列、约束与索引
4. 状态机与不变量：哪些字段在流转，由哪段代码保证（`路径:行号`）
5. 典型查询与支撑它的索引
6. 取舍与坑：这个项目为什么这样做，什么情况下不该照搬
7. 来源、未核实

一篇 150–350 行。拿不准的内容进「未核实」，不写成事实。

行号必须对着带行号的原文数出来，不估：引用一段结构体时，范围是 `type X struct {` 到它对应的 `}`。估出来的范围常常比实际长出几行，读者按图索骥会对不上。写完后用 `skills/playbook-project-research/scripts/audit-citations.mjs` 对着本地快照过一遍，它报出找不到的文件和越界的行号。

## 维护

- **更新索引**：新增或修改卡片、新增深读后运行 `node scripts/build-pattern-index.mjs`，它重写跨项目对照和技能入口里的卡片索引；持续集成会用 `--check` 校验索引是否最新。
- **模式标签**：卡片「可迁移的建模模式」一列必须用受控词表（定义在仓库根的 `scripts/build-pattern-index.mjs` 里），否则脚本会报错。需要新模式时先改词表。
- **取快照**：`skills/playbook-project-research/scripts/fetch-snapshot.sh`，下载结果不提交。

### 重新提取表结构

基线升级、或全景增删了表之后，在该项目卡片声明的 commit 上取源码，运行它的提取脚本，再运行 `scripts/link-schema.mjs <项目目录名>` 接线。脚本读全景的小节，校验全景里的每张表都对上了源码里的定义，对不上就报错退出；生成的文件不要手改。各项目的脚本与表定义在源码里的位置：

| 项目 | 提取脚本 | 表定义在源码的哪里 | 怎么提取 |
| --- | --- | --- | --- |
| open-ai-canvas | `scripts/extract/open-ai-canvas.mjs` | `backend/internal/model/` 的 GORM 结构体 | 表名、列名、索引名和「哪些字段会成列」的规则移植自 GORM v1.31.2 及它依赖的复数化库，用上游自带的测试校验 |
| Chatwoot | `scripts/extract/support-chatwoot.mjs` | `db/schema.rb`（ActiveRecord 结构转储） | 逐块解析 `create_table`，外键取自文件尾部的 `add_foreign_key`；没写 `id:` 选项的表按 Rails 规则补隐含主键 |
| Shlink | `scripts/extract/shortlink-shlink.mjs` | `module/*/config/entities-mappings/` 的 Doctrine 函数式映射，增量在 `module/Core/migrations/` | 按 Doctrine ORM 3.7 与 DBAL 4 生成 DDL 的规则补出可空性、默认长度和索引名 |
| Dify | `scripts/extract/ai-platform-dify.mjs` | `api/models/` 的 SQLAlchemy 2.0 模型，另有 1 张只在迁移里建的表 | 可空性、默认值和未命名约束的命名按 SQLAlchemy 2.0.49 的源码；用 261 个迁移交叉校验列集合 |
| mall | `scripts/extract/ecommerce-mall.mjs` | `document/sql/mall.sql`（MySQL 建表语句） | 按语句块解析 `CREATE TABLE`；用 `mall-mbg` 里的实体类交叉校验列名 |
| Jeepay | `scripts/extract/payment-jeepay.mjs` | `docs/sql/init.sql` | 同上；用 `jeepay-core` 里的实体类交叉校验列名 |
| Zulip | `scripts/extract/im-zulip.mjs` | `zerver/models/`、`analytics/models.py`、`confirmation/models.py`（Django 5.2 模型） | 解析模型类，派生规则移植自 Django；用迁移回放交叉校验列集合 |
| Nakama | `scripts/extract/game-nakama.mjs` | `migrate/sql/` 的 sql-migrate 迁移 | 按文件名顺序重放 Up 段，取每张表的最终定义；用 Go 代码里的 `INSERT` 语句交叉校验列名 |
| LiteLLM | `scripts/extract/ai-gateway-litellm.mjs` | `litellm/proxy/schema.prisma`（Prisma 模型），另有 1 张 ClickHouse 表的迁移 | 解析 Prisma 声明；只在迁移里建的部分索引与 CHECK 约束、运行时才建的索引，取自迁移 SQL 与代码；用 276 个迁移的回放交叉校验 |
| InvenTree | `scripts/extract/inventory-inventree.mjs` | `src/backend/InvenTree/` 下 14 个 app 的 `models.py`（Django 5.2 模型） | 解析模型类，含 mptt 的树列、djmoney 的币种列；用迁移回放交叉校验，模型里已不声明、迁移账本里还建着的列写在对应表的备注里 |
| OpenMRS | `scripts/extract/health-openmrs.mjs` | 2.9.x 的 Liquibase 快照 XML，加 3.0.x 的增量 | 按顺序回放 `createTable`、`createIndex`、`addForeignKeyConstraint` 与增量里的 `addColumn`；用 hbm.xml 与 JPA 实体交叉校验列名 |
| Matomo | `scripts/extract/analytics-matomo.mjs` | `core/Db/Schema/Mysql.php` 的建表数组，只有 MySQL 一种方言 | 解析 PHP 字符串里的建表语句；用 `core/Updates/` 的迁移账本回放交叉校验 |
| Saleor | `scripts/extract/ecommerce-saleor.mjs` | `saleor/<app>/models.py`（Django 5.2 模型） | 解析模型类，抽象基类与外部基类的列按迁移佐证的顺序排列；无名索引的名字取自迁移；用迁移回放交叉校验 |
| Ghost | `scripts/extract/cms-ghost.mjs` | `ghost/core/server/data/schema/schema.ts` 的表声明，新装按它建全部表 | 照录表声明，类型按 MySQL 方言说明；419 个版本迁移里改过每张表的操作按序写进表备注；用模型层与测试夹具交叉校验 |
| Redmine | `scripts/extract/pm-redmine.mjs` | `db/migrate/` 的 332 个 Rails 迁移（没有结构转储） | 按序号重放迁移，条件分支对着回放状态静态求值；用 `test/fixtures/` 的夹具交叉校验列名 |
| Immich | `scripts/extract/photos-immich.mjs` | `server/src/schema/tables/*.table.ts` 的表声明，DDL 在 `server/src/schema/migrations/`（Kysely） | 按顺序回放 114 个迁移得到最终结构，再与表声明逐列核对 |
| Kill Bill | `scripts/extract/billing-killbill.mjs` | 各模块的 `ddl.sql`（MySQL 方言） | 照录 `ddl.sql` 的建表语句；用 73 个迁移的回放核对，影子历史表与主表逐对比对列集合 |

## 覆盖范围

已拆解的项目见技能入口的卡片索引。判断：选项目的标准是「数据建模有代表性、schema 可读、许可证允许学习」，不是 star 数越高越好——教学项目、练习项目会如实标注定位，不当成生产级实现。

证据深度有两种：多数项目只有快照，没有提交历史，回答不了「为什么这样设计」；「AI 创作工作台」一张用的是带完整历史的克隆，它的深读在「取舍与坑」里引用了迁移账本的版本与提交说明。以后拆解新项目时，如果仓库能完整克隆，优先用克隆。

表结构层 17 个项目都有，共 173 个子域文件、1499 张表、16682 列：open-ai-canvas（19 个子域、170 张表）、Chatwoot（13、109）、Shlink（5、14）、Dify（18、238）、mall（6、76）、Jeepay（5、23）、Zulip（15、72）、Nakama（7、19）、LiteLLM（14、126）、InvenTree（9、80）、OpenMRS（8、120）、Matomo（4、31）、Saleor（17、115）、Ghost（8、117）、Redmine（13、59）、Immich（7、71）、Kill Bill（5、59）。各项目怎么提取见「重新提取表结构」。

提取表结构时顺带把全景对着源码重新清点了一遍，改正了几处与源码不符的地方，都记在仓库的变更记录里。其中一种值得注意：表数按最终 schema 计，迁移里建过、后来又被删掉或取代的表不算（Nakama 的 `purchase_receipt` 被 `purchase` 取代；反过来，只在迁移里建、没有模型类的表真实存在，要算进去并注明，如 Dify 的 `tenant_credit_pools`）。

尚未拆解、但值得排进后续批次的：身份认证（Keycloak、Zitadel 的事件溯源存储）、工作流引擎（Temporal）、ERP 与复式记账（Odoo、ERPNext）、社区论坛（Discourse）、代码托管（Gitea）、物联网时序（ThingsBoard）、通用资源存储（HAPI FHIR、Medplum 的 JSONB 方案）、产品分析与实验平台（PostHog）、LLM 可观测（Langfuse）。
