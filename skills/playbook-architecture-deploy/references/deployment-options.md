# 部署形态与反向代理

解决什么问题：为一个后端产品选择「跑在什么上面」（单机二进制、单机 Compose、托管容器、脚本安装），并配好几乎所有自部署产品都绕不开的反向代理（SPA、API、WebSocket、SSE、缓存、安全头）；顺带处理本地开发环境与一族 Compose 文件的组织。何时读：定部署拓扑、配 nginx、或发现本地开发与生产环境行为不一致时。

证据说明：文中 `路径:行号` 均基于 `ddcat-ai/open-ai-canvas`（MIT，commit `037b58332f972d37f3d37f5ac29c629d664079d4`）仓库根的相对路径，仅对该 commit 有效 [1]。

## 一、四种部署形态

### 判断标准

按两个轴选：**运维能力**（谁负责备份/升级/排障）和**规模**（单机够不够）。团队没有专职运维、预算敏感 → 单机方案；有平台能力或高可用要求 → 托管/编排。Docker 官方对 Compose 的生产定位就是「单服务器」（可用 `DOCKER_HOST` 指向远程主机），规模更大再上 Swarm [3]——单机不是妥协，是明确的支持档位。

### 形态 A：单机二进制 + SQLite

- 适合：内部工具、自托管小产品、开发环境。一个可执行文件 + 一个数据文件，备份 = 一致性复制文件。
- 代价：升级 = 换二进制 + 跑迁移，进程监管要自己配 systemd；没有反代时 TLS、静态资源、流式路径都要应用自己扛。
- open-ai-canvas 的开发态就是这种形态的最小版：宿主机 go run + 数据目录显式指定（见第三节）[1]。
- 判断：选这条路就要把 systemd 单元（重启策略、依赖顺序、资源限制）当成产品的一部分写好；「反正能跑」的单机部署在第一次崩溃后就会变成手工运维。

### 形态 B：单机 Compose（反代 + 应用 + 数据库 + Redis + 一次性迁移服务）

- 适合：自部署产品的默认生产形态。open-ai-canvas 受管生产编排是六服务样本：postgres、redis、migrate、yingce-agent、backend、web（`docker-compose.deploy.yml`）[1]。关键编排约束：
  - 公网只暴露 web 的 `${CANVAS_HTTP_PORT:-3000}:3000`，其余服务全部留在 Compose 网络内（:130-140）[1]；
  - backend 的 `depends_on` 是启动顺序的硬约束：postgres healthy + redis healthy + migrate `service_completed_successfully` + yingce-agent healthy（:118-126）[1]；
  - `stop_grace_period` 与应用自身的优雅退出超时同值（轻量编排里见 `docker-compose.yml:30`）[1]，否则强杀会打断在途请求；
  - 应用与 agent 容器都有资源上限和 json-file 日志轮转（backend :110-117、agent :63-67）[1]——没有上限的容器会吃光宿主机内存，没有轮转的日志会吃光磁盘。
- 代价：单机故障域；数据库升级、证书、备份都要写成流程而不是「点一下」。

### 形态 C：托管容器（PaaS / 云容器平台）

- 适合：运维能力最小时。平台接管重启、扩缩容、TLS。
- 判断：托管平台上最容易被忽略的三件事——持久卷的性能与快照语义（数据库放不放平台盘）、一次性迁移任务的编排方式（平台有没有 Job 概念）、健康检查的语义（打根路径会把「还没就绪」误判成「死了」）。open-ai-canvas 的 backend 健康检查打真实就绪端点 `/api/health/ready`（`backend/Dockerfile:68-91`），web 这种纯静态层才打根路径（`Dockerfile:50-53`）[1]。
- 判断：托管平台抬高了下限也封住了上限——特殊网络拓扑、自定义系统依赖、宿主机级守护进程（如更新器）都可能放不进去，选型前把「必须自己控制的组件」列出来核对平台能力。

### 形态 D：脚本安装（受管交付）

- 适合：给非技术用户提供「一键自托管」。脚本承担环境探测、密钥生成、配置落盘、组件安装。open-ai-canvas 受管安装脚本的流程：装 Docker → 可选 GHCR 登录（token 从 stdin 读，不进参数，:75-82）→ 生成随机数据库密码并以 umask 077 写 `.env`（:135-157）→ 下载目标 Release 的 Compose → pull 后把三个镜像的 `仓库@sha256:...` 写回 `.env`（:196-212）→ 安装宿主机更新器（scripts/install-server-image.sh）[1]。
- 边界：源码构建式脚本 install-server.sh 产生的部署里 `CANVAS_IMAGE_TAG=source`（:107），明确不由 Host Updater 管理、不能当在线更新入口（AGENTS.md:142-143）[1]。
- 判断：给用户的多条安装路径必须在文档里写清能力差异，否则「为什么我不能自动更新」会变成重复支持成本。

### 形态之间怎么迁移

判断：无论选哪条路，有两件事要从第一天就做到形态无关——迁移入口是独立命令（不是应用启动的副作用）、备份有文件级的明确路径。这两件事稳定时，从 A → B → C 的迁移是重排编排，而不是重构。

### 镜像构建的通用要点

- 多阶段构建：构建工具与运行时分离，最终镜像只带产物 [2]。open-ai-canvas 的 web 镜像三阶段：交叉编译的 Go 内容安装器 → Bun 构建产物 → `nginx:1.27-alpine` 运行时，运行层不含任何构建工具（`Dockerfile:3-53`）[1]。
- 一次编译产多个二进制：backend 镜像一次 go build 产出服务、迁移、搬迁工具三个二进制，版本信息经 ldflags 注入（`backend/Dockerfile:34-60`）[1]。
- 非 root 运行 + 显式 USER：backend 与 agent 镜像创建并切换 `app` 用户（`backend/Dockerfile:68-91`、`yingce-agent/Dockerfile:3-19`）[1]。
- 健康检查打真实端点（见形态 C）。
- 特殊依赖要显式：SQLite 驱动需要 CGO，backend 保持 `CGO_ENABLED=1` 并在原生架构 runner 上编译（`backend/Dockerfile:34-60`）[1]。

## 二、反向代理要点

### 1. SPA 托管

- 入口精确匹配：`/` 与 `/index.html` 用精确 location + try_files（`nginx.conf:50-56`），兜底回退放在最后（:233-235）[1]。
- 路由与静态目录同名的路径（如 `/assets` 既是哈希资源目录又是路由前缀）要用精确 location 优先处理，避免 nginx 对目录做 301 重定向或 403（`nginx.conf:177-217`，注释解释在 :190-201）[1]。
- 判断：SPA 的页面 404 应该回退 index.html 由前端路由处理；但资源请求的 404 绝不能回退成 HTML——见下面缓存策略里 `@missing_asset` 的处理。

### 2. API 代理

- 普通 API 一个兜底 location：`/api/` 代理 + 3600s 读超时 + 透传 `X-Accel-Buffering`（`nginx.conf:153-164`）[1]。
- 关键设计：是否关缓冲的决定权交给上游——`proxy_buffering` 默认开启，但上游响应头 `X-Accel-Buffering: no` 可以按响应覆盖 [5]。所以普通 API 只透传该头，后端想在某个接口上流式输出时自行声明；反代不为整个 `/api/` 关缓冲或复制长超时（SSE location 的注释明确写了这条边界，`nginx.conf:117`）[1]。

### 3. WebSocket Upgrade

- `Upgrade`/`Connection` 是 hop-by-hop 头，代理默认不转发，必须显式 `proxy_set_header`，且需要 `proxy_http_version 1.1` [4]；默认空闲 60 秒断开，靠调 `proxy_read_timeout` 或让应用发心跳保活 [4]。
- open-ai-canvas 的 realtime 路径：正则 location + Upgrade/Connection upgrade + `proxy_buffering off` + 60s read timeout，依赖心跳续连（`nginx.conf:103-115`）[1]。

### 4. SSE 关缓冲

- SSE 专用 location 的完整配方：`proxy_buffering off` + `proxy_cache off` + `proxy_pass_header X-Accel-Buffering` + `gzip off` + 长超时（文本任务与系统模型事件流，`nginx.conf:118-133`、:136-151）[1]。
- `proxy_read_timeout` 的语义是「两次读之间」的超时而不是总时长 [5]——长事件流靠上游持续发数据保活，超时值兜底总时长。
- 判断：SSE 与 WebSocket 的规则只作用于流式路径。给所有 `/api/` 复制关缓冲会把正常 API 的吞吐与错误恢复一起拖慢。

### 5. 安全头

- `add_header` 在 location 内定义时会覆盖继承的整组头，所以安全头要在每个需要的 location 里补齐。open-ai-canvas 的 `Referrer-Policy "no-referrer" always` 在 server 与多个 location 里重复出现正是这个原因（`nginx.conf:40,63,70,100`）[1]。
- 判断：反代是加 HSTS、CSP、Referrer-Policy 的统一收口点；散落在应用层加，漏一个路由就漏一个面。

### 6. 缓存策略与静态资源原子发布

- 分层缓存：HTML 与入口 `Cache-Control: no-cache, must-revalidate`（每次校验）；带内容哈希的 `/assets/` 缓存一年 `immutable`；哈希资源 404 时返回 `no-store` 而不是回退 HTML（`nginx.conf:40-42`、:60-66、:68-72）[1]。
- 前端发布的原子性与旧资源共存窗口是缓存策略的前提。open-ai-canvas 的容器入口脚本：发布锁目录保证卷上单写者（:20-22）；与现有文件相同的部分跳过；非 index.html 文件先落盘、`index.html` 最后 rename 切换（:32-46）；保留上一版 chunk（默认 7 天）供已打开的旧标签页加载，按保留期清理不在当前/上一份清单内的文件（:51-57）（docker/canvas-web-entrypoint.sh）[1]；web 卷挂载的注释直接写明「Keep hashed chunks from the current and previous web releases for old tabs」（`docker-compose.deploy.yml:134-136`）[1]。
- 判断：immutable 缓存 + index.html 最后切换 + 旧 chunk 保留窗口，三者是一个整体；只做前两个，滚动发布瞬间旧 HTML 引用的 chunk 若已被清理就会白屏。

### 7. 请求体积与长请求

- 上传类应用要在反代显式放行 `client_max_body_size`（open-ai-canvas 全局 1024m，安装包路径单独放宽到 1025m 且 1800s，`nginx.conf:15-16`、:17-29）[1]。
- 换反代时注意行为差异：Caddy 对 `text/event-stream` 自动立即 flush、自动补 `X-Forwarded-*`，SSE 不需要逐 location 配置，但空闲/流超时行为要重新核对 [6]。判断：反代更换必须重测全部流式路径，不能默认行为等价。

### 8. 反代配置自检清单

判断：改完反代配置后，按这张单子逐条验证，比「浏览器能打开」可靠：

1. 直接访问路由路径（SPA 深链接）返回页面而不是 301/403。
2. 资源 404 返回 no-store，页面 404 返回 index.html。
3. WebSocket 连接保持超过 60 秒（验证心跳或超时配置）。
4. SSE 首字节立即到达（验证没有缓冲）。
5. 大文件上传不被 413 拒绝。
6. 响应头里有预期的安全头（抽三个不同路由）。
7. HTML 不被缓存、哈希资源被长缓存（看响应 Cache-Control）。

## 三、本地开发环境与数据目录纪律

问题：本地开发最常见的两类事故是「连错数据库」和「数据目录被脚本悄悄建到意想不到的地方」。

open-ai-canvas 的纪律 [1]：

- 后端数据目录必须显式指定为 Git 忽略的 `.local/project-workbench-debug`，经 `CANVAS_BACKEND_DATA_DIR` 注入；明确禁止把仓库内 backend/data 当开发账号库（AGENTS.md 第 7 节）[1]。
- Docker 热更新编排里，数据目录 bind 挂载配置 `create_host_path: false`——目录不存在就让启动失败，而不是静默新建一个空库（`docker-compose.dev.yml:37-42`）[1]。
- 开发编排的 backend 端口只绑 `127.0.0.1`（:55）[1]；容器内用户映射为宿主 `LOCAL_UID:LOCAL_GID`，避免 bind 目录权限混乱（:13）[1]；go build/mod 缓存也用 bind 挂载持久化（:43-53）[1]。
- 后端不读 `.env` 文件，配置由 shell/编排注入（12factor 的 Config 因子 [7]）；前端只认单一 lockfile，不混用包管理器（docs/content/docs/backend/local-development.mdx:59-79、:77）[1]。

判断：数据目录纪律的本质是让「删库重来」变得可预测——目录在哪、什么时候会被自动创建、删除影响什么，都不允许出现意外。dev 与 prod 的对等程度也要刻意管理：开发全用 Docker、生产用别的形态（或反过来）时，环境差异会以「只在本地发生」的 bug 形式回来。

## 四、一族 Compose 文件怎么组织

问题：一个产品要同时服务「本地构建试运行、源码热更开发、叠加构建、受管生产」四种场景，一个 compose 文件塞不下，一堆文件又会失控。

open-ai-canvas 的分法（每个文件面向一个场景）[1]：

| 文件 | 场景 |
| --- | --- |
| docker-compose.yml | 本地构建运行（SQLite，公网仅 web） |
| docker-compose.local.yml | 同上 + `develop.watch` 热重建 |
| docker-compose.dev.yml | 源码 bind mount + air/bun 热更新 |
| docker-compose.build.yml | 给生产编排叠加源码 build 段的 overlay |
| docker-compose.deploy.yml | 受管生产（PostgreSQL/Redis/migrate/agent/backend/web） |

组织原则：

1. **base + overlay**：差异写成叠加文件而不是整文件复制。Docker 官方建议用 override 承载环境差异（去 bind mount、改端口、加 restart 策略）[3]；open-ai-canvas 的 build overlay 只给既有服务补 build 段，不重复定义服务（`docker-compose.build.yml`）[1]。
2. **每个文件可独立启动成功**，文档之间互相引用说明适用场景。
3. **公共默认值放 base**：注册开关默认关闭、安全默认值只写一次。
4. **诊断已有部署时按实际文件与镜像判断**，不做默认推断——open-ai-canvas 明确「SQLite 不证明使用了 local 编排，自定义文件名也不证明采用了任何仓库编排」（AGENTS.md）[1]。

常见误判：

- 同名变量在不同文件的默认值不一致。open-ai-canvas 的旧源码编排里 `CANVAS_CORS_ORIGINS` 默认 `*`，与受管生产「默认留空必须显式配置」的安全基线相悖（docker-compose.server.yml:70，旧方案痕迹）[1]。
- overlay 里放松安全默认（开端口、开注册、放宽 CORS）：叠加文件应该只「收紧」或「特化」，不「放松」[判断]。
- 文件越加越多却没人说得出每个文件的场景：加文件时同步更新 README 或文件头注释，写明「给谁用、和哪个文件配合」[判断]。

## 来源

- [1] [oss] ddcat-ai/open-ai-canvas（MIT），commit `037b58332f972d37f3d37f5ac29c629d664079d4`。文中路径均为该仓库相对根路径：Dockerfile、backend/Dockerfile、yingce-agent/Dockerfile、nginx.conf、docker/canvas-web-entrypoint.sh、docker-compose.yml、docker-compose.dev.yml、docker-compose.build.yml、docker-compose.deploy.yml、docker-compose.server.yml、scripts/install-server-image.sh、scripts/install-server.sh、AGENTS.md、docs/content/docs/backend/local-development.mdx。
- [2] [doc] Docker Docs, "Multi-stage builds" https://docs.docker.com/build/building/multi-stage/
- [3] [doc] Docker Docs, "Use Compose in production" https://docs.docker.com/compose/how-tos/production/
- [4] [doc] nginx, "WebSocket proxying" https://nginx.org/en/docs/http/websocket.html
- [5] [doc] nginx, ngx_http_proxy_module https://nginx.org/en/docs/http/ngx_http_proxy_module.html
- [6] [doc] Caddy Docs, reverse_proxy https://caddyserver.com/docs/caddyfile/directives/reverse_proxy
- [7] [doc] The Twelve-Factor App, Config https://12factor.net/config
