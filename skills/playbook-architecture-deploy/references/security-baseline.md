# 部署层安全基线

解决什么问题：自部署产品上线前的最小安全检查——CORS、HTTPS、注册入口、密钥与文件权限、日志红线、交付物完整性、网络暴露面与进程权限。何时读：第一次部署前、安全评审、或接手一个不熟悉的部署时逐项核对。

证据说明：文中 `路径:行号` 均基于 `ddcat-ai/open-ai-canvas`（MIT，commit `037b58332f972d37f3d37f5ac29c629d664079d4`）仓库根的相对路径，仅对该 commit 有效 [1]。

## 〇、先想清楚防谁

判断：自部署产品默认面对三类威胁，基线的主要目标是前两类：

1. **路过型扫描器**：扫描公网端口、试默认密码、找未配置的管理界面。防御手段是暴露面最小化 + 默认值安全。
2. **误配置**：团队自己——CORS 写成 `*`、注册没关、备份权限放开。防御手段是「默认拒绝」的默认值与机械检查。
3. **针对性攻击**：有动机针对你的部署。防御超出本基线范围，需要威胁建模与专业审计。

open-ai-canvas 的做法值得注意：它的安全基线大部分落在部署层（编排文件、安装脚本、环境变量），而不是散在应用代码里——这让「检查一次部署是否安全」变成核对几个文件的事。本文件每一节都按「基线 → 检查方法 → 常见误判」组织：基线说该怎么做，检查方法说怎么验证做了，误判说常见的想当然。

## 一、CORS：显式来源清单

- 生产环境必须显式配置来源清单，不允许默认放行。open-ai-canvas 的受管生产 `.env` 里 `CANVAS_CORS_ORIGINS` 默认留空（必须配置才能工作），仓库约定写明「生产必须配置明确的 CANVAS_CORS_ORIGINS」（docker-compose.deploy.yml:97、AGENTS.md）[1]；本地默认只有 `http://localhost:3000`（.env.example:17）[1]。
- 反例就在同一仓库里：旧源码编排的默认值是 `*`（docker-compose.server.yml:70）[1]。判断：同一个变量在不同编排文件里默认值不一致，是安全配置漂移最常见的形态——默认值要有唯一权威来源。
- 判断：CORS 是浏览器侧的事故减速带，不是访问控制。真正的权限校验在服务端按用户与资源归属做；「前端没跨域调不到」不是安全设计。写 `*` 与允许带凭据的跨域请求叠加时风险最大——来源清单宁可短，缺了再补，比事后收紧容易。

检查方法：grep 全部编排文件与前端的 CORS 配置，确认无 `*`；用浏览器从第三方来源发一次带凭据的请求，确认被拒。

常见误判：

- 「本地能跑就行」——本地默认值被原样带到生产是最常见的泄漏路径。
- 把 CORS 当防火墙：它只约束浏览器行为，curl 不受它管。

## 二、HTTPS 与协议头

- 公网长期使用必须配置 HTTPS（open-ai-canvas 安装脚本的输出提示，scripts/install-server-image.sh:223）[1]。
- TLS 终止层要把真实协议传给后端：open-ai-canvas 用 `X-Forwarded-Proto` 的 map 兜底还原 scheme（nginx.conf:1-4）[1]。判断：不还原 scheme 的直接后果是后端生成 http 链接、cookie 丢 Secure 标志——HTTPS 只加在入口一层是不完整的。
- 判断：反代是加 HSTS、Referrer-Policy 等安全头的统一收口点（注意 add_header 的 location 继承覆盖问题，见 `references/deployment-options.md`）；open-ai-canvas 在全局与各 location 反复补 `Referrer-Policy "no-referrer" always`（nginx.conf:40,63,70,100）[1]。
- 判断：证书续期要自动化（申请、挂载、reload 全链路），「证书过期」是完全可以预防的故障类别；第一次部署时就该验证续期路径，而不是 90 天后。

检查方法：浏览器开发者工具看页面无混合内容警告；`curl -I` 抽查三个路由的响应头；把系统时间改到证书到期后测续期。

常见误判：

- 「加了 HTTPS 就完事」——页面里引用 http 资源（混合内容）会把安全降级，浏览器还会部分放行。
- 安全头只在 server 层加一次，被某个 location 的 add_header 覆盖后不自觉。

## 三、注册与认证入口的默认值

- 公开注册默认关闭：所有编排与安装脚本一致默认 `CANVAS_REGISTRATION_ENABLED=false`（docker-compose.yml:18、docker-compose.deploy.yml:88、scripts/install-server-image.sh:153、.env.example:2）[1]。
- 判断：开放注册是产品决策，必须是显式动作；「默认开放、想关再关」的默认值会让每个粗心部署都变成公益注册页。需要中间态时用邀请码/管理员审批，而不是直接放开。
- OIDC 等第三方登录的 Client Secret 只进部署环境变量，不进仓库（.env.example:3-10）[1]。
- 判断：认证入口的默认值原则可以推广——一切「开起来容易、关起来要人」的开关（注册、公开分享、匿名访问），默认值都应该是关。

检查方法：新开匿名窗口走一遍注册流程确认不可注册；在编排文件里核对开关值的默认分支。

常见误判：

- 把「注册关闭」当成「安全」：已注册账号的横向权限仍需服务端逐资源校验，关闭注册只是减少攻击面。
- 管理功能靠「URL 别人不晓得」保护：安全靠隐藏路径是最经典的误判。

## 四、密钥、环境与文件权限

- 配置与代码分离、环境变量注入（12factor 的 Config 因子；试金石是「代码库随时可以开源而不泄漏凭据」）[2]。
- 密钥生成与落盘：安装脚本生成随机数据库密码（`openssl rand -hex 32`）并以 `umask 077` 写 `.env`（scripts/install-server-image.sh:135-157）[1]；更新器/Agent 的 Token 同样随机生成且不回显到终端（scripts/install-host-updater.sh:63-81）[1]。
- 构建上下文排除：`.env*` 与 `.settings-key` 进 .dockerignore（.dockerignore:32-34）[1]——防止密钥被 COPY 进镜像层。
- 部署后的权限面：限制 `.env`、数据库文件、上传目录、备份与 `.settings-key` 的读取权限（README.md:243）[1]；备份文件含业务数据，应 root-only 并纳入异机备份（system-update.mdx:111）[1]。

密钥清单（判断，逐项核对一次）：

| 密钥 | 存放 | 泄露后的动作 |
| --- | --- | --- |
| 数据库密码 | `.env`（umask 077 生成） | 改库密码 + 改 .env + 重启应用 |
| OIDC Client Secret | 部署环境变量 | 在 IdP 侧轮换 |
| 更新器 / Agent Token | 独立环境文件 | 重新随机生成并同步两端 |
| 参数加密密钥 | 数据目录，与数据库同备 | 高危：先备份再轮换，历史密文需重加密 |
| Registry 登录 Token | stdin 注入，不落盘参数 | 在 Registry 侧吊销 |

- 判断：密钥轮换路径要在第一次部署时设计（Token 放独立环境文件、数据目录权限成组管理），泄露之后再设计轮换通常等于「重置整个部署」。
- 判断：密钥「进过的地方」都要按泄露处理——git 历史、CI 日志、聊天记录、终端回显。轮换不只是改值，还要清这些痕迹。

检查方法：`ls -l` 核对密钥文件权限；在镜像里 `docker run --rm <镜像> ls -la /` 确认没有 .env 被打进去；对照上表逐行找答案。

常见误判：

- 只管「生成时随机」，不管「存放在哪、谁能读」：umask 077 写出来又放进 world-readable 的挂载目录等于白做。
- 参数加密密钥当普通配置文件对待：它丢了，数据库备份就成了密文堆。

## 五、日志红线

- 反代日志不记录 query string：open-ai-canvas 自定义 nginx 日志格式剔除查询串，避免 Token、签名类参数进日志（nginx.conf:6-8,39）[1]。
- 判断：query string 是日志泄露的主通道之一——它还会进浏览器历史、中间代理日志、Referer 头；敏感参数应走请求体或 header。
- 日志里同样不该出现：Cookie、Authorization 头、API Key、数据库连接串。判断：这条要写成自动检查（对日志采样做敏感模式扫描）而不是口头约定；事后追查「哪个版本开始泄露」时，不可变版本号是朋友（见 `references/release-migrations-rollback.md`）。
- 判断：日志与用户可见错误要分开——给用户看「出错了，联系管理员附上工单号」，细节进日志；把栈和内部地址直接返回给用户等于给攻击者递地图。

检查方法：构造一个带 token 参数的请求，翻访问日志确认没记；抽查应用错误日志里是否出现 Authorization 头或连接串。

常见误判：

- 只管访问日志，忘了应用日志、任务队列日志、错误上报也打印请求细节。
- 出于调试便利在日志里打印完整请求头，调试开关忘关就上线。
- 错误堆栈返回给用户之后又原样进错误上报：同一条链路泄露两次，上报服务成了第二个日志泄漏面。
- 日志轮转和保留策略没定义：敏感信息一旦进了日志，超期保留等于延长泄露时间。

## 六、镜像与二进制完整性

- 目标是「部署引用的字节 = 发布的字节」：生产镜像用 `仓库@sha256:...` 固定，禁止 latest（scripts/install-server-image.sh:196-212、:33-36）[1]；随 Release 分发的二进制带 SHA256SUMS，更新流程先校验再替换（backend/internal/hostupdate/manager_ops.go:180-214）[1]。
- Registry 凭据最小暴露：GHCR 登录 token 从 stdin 读入，不进命令行参数（scripts/install-server-image.sh:75-82）[1]——命令行参数会进 shell 历史与进程列表。
- 判断：完整性校验防两类威胁——传输与存储中的篡改，以及「以为在跑 A 其实在跑 B」的运维事故。后者发生频率远高于前者。
- 判断：校验时机很重要——下载后立即校验、替换文件前再校验一次；只校验一次的链条，中间任何一步都可能换掉内容。

检查方法：`docker inspect <容器>` 看 Image 字段是否 digest 形式；手动走一遍「下载二进制 → 校验 SHA256 → 安装」，确认脚本里校验失败会中止。

常见误判：

- 只在文档里写「请校验校验和」，脚本却没有任何校验步骤——文档级的完整性要求约等于没有。
- 把 `docker pull` 到本地当成「部署了正确版本」，实际运行容器引用的可能是更早拉的其他标签。

## 七、网络暴露面与进程权限

- 公网只暴露一个入口：唯一 ports 映射是 web 的 `CANVAS_HTTP_PORT`，backend 8080、PostgreSQL、Redis 全部留在 Compose 网络内（docker-compose.deploy.yml:130-140）[1]；开发编排连 backend 都只绑 `127.0.0.1`（docker-compose.dev.yml:55）[1]。
- 判断：内网不等于可信——Compose 网络里任何一个容器被攻破，其他服务就是横向移动的目标。所以数据库密码仍是随机的（脚本生成）、各服务仍有自己的 Token；「反正在内网」是给弱口令开的辩护词，不是理由。
- 执行不可信代码的组件加硬边界：独立 agent 容器 read_only + tmpfs + 内存/CPU/PID 上限 + `cap_drop: [ALL]` + no-new-privileges（docker-compose.deploy.yml:54-62）[1]。
- 「应用管理自身运行环境」的权限收拢到独立最小权限守护进程：业务后端不挂载 Docker Socket，更新动作由宿主机 systemd 服务执行，该服务以 NoNewPrivileges、PrivateTmp、ProtectSystem=full 加显式 ReadWritePaths 白名单运行（system-update.mdx:8；scripts/install-host-updater.sh:83-114）[1]。判断：Docker Socket 等于 root，任何拿到它的进程都等于拿到了宿主机。
- 出站请求的 SSRF 防护（默认拒绝本机/私网上游、可信主机按精确白名单放行）属于后端实现层，见后端工程技能（playbook-backend-engineering），本技能不展开。

检查方法：`docker port` 与宿主机 `ss -tlnp` 列出所有对外监听，逐个回答「公网能不能碰到它」；核对 systemd 单元里加固选项是否真的生效（`systemd-analyze security <单元>`）。

常见误判：

- 「debug 的时候临时开个端口」——临时端口忘关是暴露面漂移的主力。
- 给应用容器挂 Docker Socket「方便以后自更新」：从此应用被攻破等于宿主机被攻破。

## 八、基线检查单

第一次部署前逐项核对：

1. CORS 来源清单显式配置，无 `*`。
2. HTTPS 已配置，TLS 层传递真实协议，安全头在反代收口，证书续期已自动化。
3. 注册/开放入口默认关闭，开启是显式配置；第三方登录的 Secret 只在部署环境。
4. 密钥清单核对完：每个密钥随机生成、umask 收紧写入、不进镜像与仓库、轮换路径已知。
5. 日志格式不落 query string 与凭据；错误响应不泄内部细节。
6. 镜像 digest 固定或二进制校验和验证；latest 禁用；校验时机覆盖下载与替换两步。
7. 公网暴露面只有一个入口端口；数据库/缓存不出内网；内网凭据仍按真实凭据管理。
8. 高权限组件（更新器、agent）有进程级边界与文件系统白名单；业务后端不持有 Docker Socket。
9. 备份文件权限 root-only 且进入异机备份策略（备份也是敏感数据）。
10. 以上每一条都能在编排文件、脚本或配置里指出对应行——指不出来的条目就是漂移。

判断：这张单子的价值在「部署可以复现」。安全基线不是一次性动作，每次改编排、加服务、换反代之后都应重跑一遍；把核对变成部署脚本的断言（脚本直接检查配置值）是终极形态。

## 来源

- [1] [oss] ddcat-ai/open-ai-canvas（MIT），commit `037b58332f972d37f3d37f5ac29c629d664079d4`。文中路径均为该仓库相对根路径：.env.example、.dockerignore、README.md、nginx.conf、docker-compose.yml、docker-compose.dev.yml、docker-compose.deploy.yml、docker-compose.server.yml、scripts/install-server-image.sh、scripts/install-host-updater.sh、backend/internal/hostupdate/manager_ops.go、AGENTS.md、docs/content/docs/backend/system-update.mdx。
- [2] [doc] The Twelve-Factor App, Config https://12factor.net/config
