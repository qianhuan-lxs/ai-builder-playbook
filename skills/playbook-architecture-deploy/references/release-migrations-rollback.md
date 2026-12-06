# 发布、迁移与回滚

解决什么问题：把「发布一个新版本」从高风险手工操作变成可重复流程——版本号与变更日志一致、交付物不可变、数据库迁移有独立的执行与验证入口、schema 变更不锁死回退、升级失败有明确的回退动作、备份真的能恢复。何时读：搭 CI/CD、设计数据库迁移机制、写升级与回滚流程、或做备份演练时。

证据说明：文中 `路径:行号` 均基于 `ddcat-ai/open-ai-canvas`（MIT，commit `037b58332f972d37f3d37f5ac29c629d664079d4`）仓库根的相对路径，仅对该 commit 有效 [1]。

## 一、版本纪律：tag、VERSION 文件、CHANGELOG 三点一致

判断：版本号的价值在于机器可校验。人靠记忆维持「tag、源码里的版本字符串、变更日志」三者一致迟早翻车，这条纪律应该由 CI 强制。

open-ai-canvas 的 CI 在发布入口做机械校验：tag 必须与 `VERSION` 文件一致，且 `CHANGELOG.md` 里存在 `## <version>` 标题，否则发布直接失败（.github/workflows/publish-images.yml:66-70）[1]。判断：VERSION 文件是唯一权威来源，镜像、二进制、Release 页面上的版本号都从它派生——派生路径越多，越要有一个源头。

配套约定：

- SemVer：MAJOR = 不兼容变更、MINOR = 向后兼容新增、PATCH = 向后兼容修复；已发布版本不可改动；pre-release 用连字符后缀（如 -alpha.1），优先级低于正式版 [2]。
- Keep a Changelog：changelog 为人而写，不是 git log 倾倒；按 Added/Changed/Deprecated/Removed/Fixed/Security 归组，顶部保留 Unreleased 区降低发布成本 [3]。
- Conventional Commits：`feat` → MINOR、`fix` → PATCH、`BREAKING CHANGE` → MAJOR，让提交历史可以机械推导版本与变更 [4]。open-ai-canvas 的提交格式 `<type>(<scope>): <业务模块> - <变更摘要>` 是它的业务化变体 [1]。
- 带后缀或 rc 的 tag 显式标 prerelease（publish-images.yml:245-252）[1]。

判断：这套纪律的下游收益在回滚时刻——「回滚到 v1.4.2」是一个可执行的、机器可校验的目标；没有版本纪律的团队只能说「回滚到上周五那个版本」。

常见误判：

- 版本号编译进了产物但没有查询接口——「现在跑的什么版本」答不出来，纪律等于没建。健康端点应该返回构建版本。
- CHANGELOG 写成 git log 倾倒：人读不动的东西不会有人维护，最后退化成「看提交记录」。
- prerelease 与正式版共用同一套部署标签：测试流量和正式流量混在一起，门禁失去意义。

## 二、不可变交付物：sha 标签、digest 固定、禁止 latest

问题：可变标签（latest、v1.2）在「检查版本」和「实际拉取」两个时刻可能指向不同字节，备份、回退、审计全都失去锚点。

open-ai-canvas 的做法：

- CI 只先推不可变的 `sha-<commit>-<arch>` 标签；质量门禁全部通过后才 promote 可变标签（publish-images.yml:127-163、:165-202）[1]。判断：这把「镜像存在」和「镜像可信」分成两步——registry 里可见的正式标签一定过了门禁。
- 发版节奏依赖这个机制：tag 一轮的 job 会检查同一 commit 的 main 一轮是否整体成功，成功则跳过重复检查，所以「先推 main 再推 tag」成为约定（publish-images.yml:20-43，注释在 :20-21）[1]。
- 安装与更新流程把 `仓库@sha256:...` 写回 `.env`，并禁止 latest（scripts/install-server-image.sh:196-212、:33-36）[1]。回退时用 `--pull never` 强制使用本地旧镜像，避免回退动作本身又去拉一个漂移的标签（docs/content/docs/backend/system-update.mdx:29）[1]。
- 随 Release 发布的更新器二进制带 SHA256SUMS，更新流程先校验再替换（backend/internal/hostupdate/manager_ops.go:180-214）[1]。

判断：可变标签可以作为发布入口（promote 的产物），但不应作为部署引用——部署配置里出现的应当只有 digest。两者职责分开后，「发布哪个版本」和「部署哪个字节」各自可审计。

常见误判：以为 digest 固定只防「上游偷换」。它的日常价值是让「现在跑的到底是哪个版本」成为可精确回答的问题——备份记录、迁移记录、事件日志里的版本号都指向确定的字节。

## 三、数据库迁移：独立步骤 + 启动顺序硬约束

判断：迁移是部署动作，不是应用启动的副作用。启动时自动迁移在单实例开发里方便，但在多副本、回滚、金丝雀场景语义模糊——谁先起谁迁移？回滚的旧版本带着新 schema 能跑吗？

open-ai-canvas 的机制：

- 独立迁移入口 `migrate-schema`：`up` 执行、`status` 查看、`verify` 校验 schema 与二进制兼容；修复类子命令默认只检查、`--apply` 才写，且拒绝无显式数据目录/DSN 的默认库（backend/cmd/migrate-schema/main.go:14-45）[1]。
- 判断：`verify` 与 `up` 分离是这套设计的点睛之笔——迁移是迁移、兼容检查是兼容检查。受管生产里 backend 不自动迁移，只跑 verify；「当前 schema 是否能被这个二进制理解」变成启动前可回答的问题。
- 迁移账本：名称 + checksum 记入 `schema_migrations`，与代码内迁移定义不匹配即失败，防止手改过的库混过迁移（docs/content/docs/backend/system-update.mdx:40）[1]；整批迁移单事务执行，PostgreSQL 加 advisory lock 防并发（backend/internal/database/migrations.go:1381-1383）[1]。
- 编排硬约束：受管生产由独立 migrate 服务先跑（复用 backend 镜像），backend 设 `CANVAS_AUTO_MIGRATE: "false"` 且 `depends_on: migrate: condition: service_completed_successfully`（docker-compose.deploy.yml:29-39、:81、:118-126）[1]——迁移成功才启动新后端，迁移失败新服务根本不启动。
- 文档纪律：每条迁移条目写「先备份 → up → verify → 回退恢复匹配版本的备份，不删迁移记录、不手工改表」（docs/content/docs/backend/backend-database.mdx:14-84）[1]。

常见误判：

- 迁移工具复用应用进程的数据库账号与权限：迁移需要的权限面（DDL）比日常运行大，分开配置才能最小化。
- 「迁移失败就重跑一次」：没有账本与事务保护的迁移重跑是二次破坏；有保护（账本 + checksum + 事务）的迁移才谈得上重试。

## 四、schema 变更用 expand–contract

三步：expand（加新结构，新旧代码共存）→ migrate（调用方逐步迁移）→ contract（无人使用后删除旧结构）[5]。适用数据库重构、API 演进，也是蓝绿与金丝雀的底层前提。Fowler 的告诫：跳过 contract 收尾「可能落到比开始更糟的状态」——两套实现长期并存本身就是风险 [5]。

一个具体例子（判断）：把 `users.name` 拆成 `first_name`/`last_name`——expand：新增两列（可空）+ 双写；migrate：读路径切到新列、离线回填历史行、核对行数；contract：确认旧列无读取者后删除。任何一步之后回滚，旧版本代码仍然能跑，因为旧结构从未被破坏。

open-ai-canvas 治理文档的迁移纪律与此同构：先增加新结构并离线/受控回填 → 切换读写权威 → 移除旧字段；「短期迁移工具与旧历史读取不等同于长期双写」（docs/design/cloud-agent-architecture-optimization.md:294-301）[1]。对带外部副作用的系统（Agent 运行），破坏性发布的定义是显式流程：停止新准入 → 处理活动运行 → 部署新合同；「未来确有不停机升级需求，再引入有期限的运行时版本兼容」（:273-275）[1]。

判断：expand–contract 的最大收益不在「不停机」，而在「任何时刻旧版本代码都能跑」——这是回滚成立的前提。做破坏性变更（删列、改语义）之前先问：上一个版本带着这个 schema 起得来吗？

常见误判：

- expand 之后直接进 contract，跳过 migrate 的灰度期：没有真实流量验证过新路径就删旧路径。
- 双写写成「长期方案」：短期迁移工具与长期双写的分界线要写进 ADR，否则没人记得 contract 还欠着。

## 五、在线更新流程模板（受管停服升级）

open-ai-canvas 的宿主机更新器实现了一条完整流程，可作为单机有状态服务的升级模板。调用链：管理 API → 带 Token 的 Unix Socket → 宿主机 systemd 守护进程 → docker compose；「业务后端不挂载 Docker Socket」（docs/content/docs/backend/system-update.mdx:8-12）[1]。更新器内部是显式状态机：idle → checking → ready → preflight → backing_up → pulling → draining → migrating → switching → verifying → succeeded，失败分支 failed / rolling_back / rolled_back / manual_intervention（backend/internal/hostupdate/types.go:8-23）[1]。

判断：调用面选 Unix Socket + Token 而不是 TCP 端口（backend/cmd/host-updater/main.go:28-71）[1]——不新增网络暴露面，权限收敛到文件系统上可管理的凭据。任何「应用触发基础设施动作」的设计都值得先问：这个通道能不能不经过网络？

九步主流程（backend/internal/hostupdate/manager.go:271-383）[1]：

1. **预检**：下载目标 Compose 并 `config --quiet` 校验、检查备份磁盘空间、确认当前版本健康（manager_ops.go:129-158）[1]。
2. **校验更新器**：下载目标版本更新器二进制并 SHA256 校验（manager_ops.go:180-214）[1]。
3. **不停服拉镜像**：`docker compose pull`，业务容器继续服务，并校验镜像带仓库 digest（manager_ops.go:291-301、:362-396）[1]。
4. **停业务容器**：停 web/backend/agent，数据库保持运行（manager_ops.go:303-307）[1]。
5. **停服后一致性备份**：pg_dump -Fc + 用旧镜像一次性容器 tar 数据目录；写入 `.partial` 后 fsync、原子改名、复核 ZIP 结构与 SHA256（manager_ops.go:429-494）[1]。
6. **保存回退点**：旧 Compose 与 .env 存档（manager.go:316-323）[1]。
7. **迁移**：用目标镜像一次性容器跑迁移（manager.go:330-334）[1]。
8. **原子切换**：新 digest 与 tag 原子写进 .env（环境变量覆盖机制防止 shell 旧环境绕过所选镜像源，manager_ops.go:295-305）、替换 Compose、`up -d --wait`（manager.go:336-349）[1]。
9. **稳定窗口验证**：期限内连续健康检查通过并比对构建版本，经过稳定窗口才算成功（manager_ops.go:613-671）[1]。

失败语义与边界（这部分比成功路径更重要）：

- **迁移前失败**：直接重启旧容器即可恢复，不碰数据库快照——「迁移前只有容器被停止」（manager.go:396-407）[1]。
- **迁移后失败**：自动回退——停目标、恢复旧 Compose/.env、config 校验、复核备份、pg_restore 恢复数据库、用本地旧镜像拉起、再过稳定窗口（manager.go:420-460、manager_ops.go:541-592）[1]。
- **已知限制**：自动回退只恢复 PostgreSQL，不自动还原数据目录 tar 备份（system-update.mdx:63）[1]。引用这条流程时必须带上这个限制，否则会高估回退能力。
- **回退本身失败**：任一回退子步骤失败即停在 manual_intervention，不反复重试破坏现场（manager.go:427-431）[1]。
- **版本约束**：镜像 tag 必须固定具体版本且禁止 latest（manager_ops.go:88-101）[1]；非正式标签被视为低于正式 Release（system-update.mdx:35）[1]。

判断：这套流程里最聪明的决定是**备份放在停服之后、迁移之前**——不停服的备份有「备份期间数据还在变」的一致性问题；停服后的备份才能作为「迁移前状态」的可靠锚点，让 pg_restore 式回退有明确的目标点。代价是停机窗口变长，而买到的确定性对自部署产品是值得的。

### 何时不适用

- 多副本无状态层 → 滚动更新；需要流量分级与真实用户验证 → 金丝雀（把新版本渐进暴露给小比例流量，路由在基础设施层完成）[7]。
- 蓝绿的核心告诫正是本节成立的原因：数据库 schema 变更必须与部署解耦，先做同时兼容新旧应用的 schema 重构再切换 [6]。
- Google SRE 的口径：约 70% 故障由变更引起，渐进发布、快速检出问题与安全回滚是变更管理三件套 [8]。判断：单机有状态服务用「受管停服 + 停服后一致性备份 + 自动回退」换到的确定性，往往优于没有备份纪律的「不停机」——停机窗口是买确定性的货币。

## 六、备份与恢复演练

- 备份方法分级见 PostgreSQL 官方章节：pg_dump / 文件系统级 / 连续归档 PITR [9]。
- 备份的工程细节值得抄：备份写到 `.partial` 临时名 → fsync → 原子改名 → 复核内容结构与校验和（manager_ops.go:429-494）[1]。判断：没有原子改名与复核的备份，最怕的是「备份本身写了一半」——恢复时才发现不可用。
- 备份对象清单（判断，三类缺一不可）：
  1. 数据库转储（pg_dump -Fc 这类结构化格式，可校验、可选择性恢复）；
  2. 文件数据（上传文件、数据目录——对象存储外置时是对象存储自身的副本策略）；
  3. 密钥（参数加密密钥必须与数据库一起备份，open-ai-canvas 的 `.settings-key` 是明确要求，backend-database.mdx:153,572 [1]——没有它，恢复出的数据库就是一堆密文）。
- 纪律：「数据卷本身不是备份」；备份文件含业务数据，应限制为 root 访问并纳入异机备份策略（system-update.mdx:111）[1]。
- 回退恢复必须用与版本匹配的备份（backend-database.mdx:14-84）[1]。判断：备份要带版本标记，「v1.4 的备份 + v1.3 的应用」可能起得来也可能起不来，演练时就要发现。
- 判断：没跑过恢复的备份只是数据压缩包，不是恢复能力。升级流程本身就是最便宜的演练机会——每次升级的停服备份都在测试备份链路，前提是有人定期抽查恢复。

最小演练剧本（判断，季度跑一次即可）：

```text
1. 在测试环境执行一次停服备份（数据库 + 文件数据 + 密钥）
2. 升级到新版本，跑迁移，验证业务可用
3. 模拟故障：用旧版本交付物 + 匹配备份恢复到迁移前
4. 核对：数据回到备份时点、旧版本健康、密钥解密正常
5. 记录耗时与卡点，回填到升级流程
```

## 七、发布检查单

发布前逐项过：

1. VERSION / tag / CHANGELOG 三点一致（CI 校验，不靠人记）。
2. 交付物不可变：镜像 digest 固定或二进制带校验和；latest 被禁止。
3. 迁移是独立步骤且可 verify；新代码兼容旧 schema（expand 未 contract）。
4. 回退路径存在且是脚本：旧版本交付物在本地、恢复命令写好、失败语义定义到「哪一步失败回到哪」。
5. 备份已执行且校验过：数据库 + 文件数据 + 密钥三类齐全。
6. 稳定窗口验证标准写明（健康端点 + 版本比对）。
7. 目标版本与当前部署形态兼容（编排文件、环境变量、依赖的服务版本）。
8. 发布节奏符合门禁要求（如「先推 main 再推 tag」这类约定，publish-images.yml:20-21）[1]。

判断：这张单子越用越短——高频发布团队最终会把 1、2、8 全部自动化，人只需要回答 4 和 6。如果半年后这张单子还靠人逐条核对，说明自动化欠账了。

## 来源

- [1] [oss] ddcat-ai/open-ai-canvas（MIT），commit `037b58332f972d37f3d37f5ac29c629d664079d4`。文中路径均为该仓库相对根路径：.github/workflows/publish-images.yml、scripts/install-server-image.sh、backend/internal/hostupdate/manager.go、backend/internal/hostupdate/manager_ops.go、backend/internal/hostupdate/types.go、backend/cmd/host-updater/main.go、backend/cmd/migrate-schema/main.go、backend/internal/database/migrations.go、docker-compose.deploy.yml、docs/content/docs/backend/system-update.mdx、docs/content/docs/backend/backend-database.mdx、docs/design/cloud-agent-architecture-optimization.md。
- [2] [doc] Semantic Versioning 2.0.0 https://semver.org/
- [3] [doc] Keep a Changelog 1.1.0 https://keepachangelog.com/en/1.1.0/
- [4] [doc] Conventional Commits 1.0.0 https://www.conventionalcommits.org/en/v1.0.0/
- [5] [doc] Martin Fowler, "ParallelChange"（Danilo Sato 模式）https://martinfowler.com/bliki/ParallelChange.html
- [6] [doc] Martin Fowler, "BlueGreenDeployment" https://martinfowler.com/bliki/BlueGreenDeployment.html
- [7] [doc] Martin Fowler, "CanaryRelease" https://martinfowler.com/bliki/CanaryRelease.html
- [8] [book] Google SRE Book, Introduction（官方免费全文）https://sre.google/sre-book/introduction/
- [9] [doc] PostgreSQL 文档 Chapter 25 "Backup and Restore"（核对到章节结构层）https://www.postgresql.org/docs/current/backup.html
