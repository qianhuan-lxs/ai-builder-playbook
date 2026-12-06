# open-ai-canvas 子域深读：模型渠道与逻辑模型

> 基线：ddcat-ai/open-ai-canvas @ 037b5833（MIT；本地完整克隆）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

> 本子域每张表的全部字段（列、Go 类型、类型标签、约束与索引）见 [schema/channels-and-models.md](schema/channels-and-models.md)。

## 1. 这个子域解决什么业务问题

平台要同时接入几十个模型上游（OpenAI 兼容站、Claude、火山方舟、即梦、Gemini、MiniMax……），每个上游有自己的协议、SKU 和计价方式，管理员还想给用户一个干净的「前台模型目录」。表设计要回答：

1. **一个上游网站多个 Key 怎么管**——同一 Base URL 下多把独立 Key，凭据不能混、目录各读各的。
2. **同一个模型按规格不同价**——视频 720p/10 秒一个价、1080p/5 秒另一个价，价格档怎么当唯一键。
3. **前台目录与上游解耦**——改渠道不影响已保存的任务；模型下架后历史账单仍能读。
4. **路由留痕**——一个任务实际走了哪条供应线路、为什么失败，要能逐行审计。
5. **分时与上下文定价**——文本 Token 单价随时段和输入长度变化，规则存哪、结算读哪。

答案分两层：

- **渠道层**（`model_channels` + `channel_models` + `channel_model_price_tiers`，外加网站/目录快照/协议选择三张管理表）：管连接、凭据、SKU 与价格。
- **逻辑模型层**（`logical_models` + `logical_model_revisions` + `logical_model_routes` + `route_attempts`）：管前台目录、版本化能力合同、供应线路与路由审计。
- 两层的桥是投影：`logical_models.source_channel_model_id` 指向来源渠道模型，管理员不再重复维护能力价格。

另有 `id_sequences` 发可读 ID、`model_pricings` 存成本估算参考价，都是单表小件。

## 2. 实体与关系

```mermaid
erDiagram
    channel_websites ||--o{ model_channels : "多 Key 归组"
    model_channels ||--o{ channel_models : "模型"
    channel_models ||--o{ channel_model_price_tiers : "规格价格档"
    channel_models ||--o{ logical_models : "投影（source_channel_model_id）"
    logical_models ||--o{ logical_model_revisions : "版本"
    logical_model_revisions ||--o{ logical_model_routes : "供应线路"
    logical_model_routes }o--|| channel_models : "指向"
    tasks ||--o{ route_attempts : "尝试"
    route_attempts }o--|| logical_model_revisions : "走哪个版本"
    route_attempts }o--|| channel_models : "落到哪个渠道模型"
```

`billing_orders` 引用 `price_tier_id/price_tier_version` 做结算快照，金额字段属于计费子域，见 [credits-and-billing](credits-and-billing.md)；`api_call_logs` 按 channel_id/model 记录每次实际调用，见 [logs-and-observability](logs-and-observability.md)。

## 3. 逐表解读：非显然列、约束与索引

### model_channels（`backend/internal/model/models_channel.go:9-36`）

表结构：36 位主键；`user_id`、`scope`（system/user）、`enabled`、`name`、`base_url`、`api_format`、`concurrency_limit`、`sort_order` 等列；gorm 软删除。非显然列：

- `api_key`/`secret_key`/`headers_json`/`retired_models_json`（:20-30）全部 `json:"-"`：凭据与内部头不进任何 API 投影。
- `public_alias`（:17）：注释明说「仅保留历史列供旧迁移读取，运行时不再使用渠道级前台名称」——废弃列不删，让老库升级零风险。
- `proxy_url`（:26）：渠道级出站代理，支持 socks5/http(s)，留空用全局代理；只在管理员视图返回（迁移 v48，`backend/internal/database/migrations.go:165-170`）。
- `website_id`（:10）：渠道网站归组（迁移 v97）；用户自定义渠道不参与归组。
- `catalog_provider_id`（:32）：一键接入的目录服务商来源，仅展示用，不参与路由计费（迁移 v55）。
- `deleted_at`（:35）：gorm.DeletedAt 软删除，配套的渠道模型唯一索引只约束未删行（见下）。

### channel_models（`backend/internal/model/models_channel.go:43-84`）

- `(channel_id, model_key)` **部分唯一索引** `where: deleted_at IS NULL`（:45-46）：同一渠道内调用标识唯一，但软删除后允许同名重新添加；迁移 v1 特意 drop 掉旧全量唯一索引再建部分索引（`backend/internal/database/schema.go:214-217`）。
- `display_name` 与 `channel_label`（:48-49）：跨渠道按展示名分组一级、渠道内别名二级；空值或等于上游 ID 表示不固化、读取时回退上游模型 ID（文档 `docs/content/docs/backend/backend-database.mdx:778`）。
- `protocol` varchar(64)（:55）：迁移 v59 从 32 扩容，为容纳 33 字符的协议 ID（`backend/internal/database/migrations.go:990-995`）。
- `protocol_release`（:56）：模型绑定的请求协议包 SHA-256（迁移 v109），带索引；任务与路由尝试同批落 `protocol_binding_json` 快照（版本、上游型号、能力、报价修订与渠道连接 HMAC），只在服务端使用（文档 `docs/content/docs/backend/backend-database.mdx:60`）。协议本身是枚举目录：`ChannelInterfaceType` 在 `backend/internal/model/models.go:66-95` 列出 30+ 种接口（chat-completion、claude-api、各厂商图片/音频/视频接口、运行工作流等），一个字符串列承载整套协议分派。
- `channel_label` 与 `description` 各由一次小迁移补上（v24/v26，`backend/internal/database/migrations.go:1070-1075,1052-1057`），都是非空带默认值——旧行读出来是空串，语义是「不固化、回退上游模型 ID」。
- 标量价格五列 + `price_currency`（:58-69）：标量价只为旧调用与历史数据兼容，新报价必须命中价格档（:78-80 注释）；货币为 credits/USD/CNY，货币价下单时按分组兑换比例换算。
- `capability_config_json`（:70）：能力合同 JSON（上下文窗口、识图上限、思考档位、图片分档尺寸），全部走 JSON 字段不加列，旧记录读取时补默认值（文档 `docs/content/docs/backend/backend-database.mdx:599-601`）。
- `reference_video_billing`（:77）：视频「参考视频计费」开关，默认关闭；迁移 v88 只对「全部价格档都按 Token 计费」的视频模型自动开启并回填现价，保证扣费结果迁移前后一致（`backend/internal/database/migrations.go:552-608`）。
- 展示列的迁移轨迹是渐进式补列的样本：

  | 迁移 | 列 | 默认值语义 |
  | --- | --- | --- |
  | v9 | `sort_order`、`public_alias`（渠道级，后废弃） | 0 / 空串 |
  | v24 | `channel_label`（模型二级别名） | 空串 = 不固化，回退上游模型 ID |
  | v26 | `description`（500 字使用说明） | 空串 |
  | v32 | `tags`（JSON 数组，最多 5 个，颜色六选一） | `'[]'` |

  每次都只补列、给默认值、不改写既有记录（v32 见 `backend/internal/database/migrations.go:1018-1023`；文档 `docs/content/docs/backend/backend-database.mdx:849`）。

### channel_model_price_tiers（`backend/internal/model/models_channel.go:91-122`）

- `selector_key` 规范化选择器（:96-97）：把 `{"operation":"image_to_video","vquality":"720p"}` 这类规格 JSON 规范化为唯一键，`(channel_model_id, selector_key)` 部分唯一（:95-96）。旧的 `resolution`/`video_seconds` 列只留给历史 API（:99-100）；迁移 v1 的 `migrateChannelModelPriceTierSelectors` 把旧键无损升级并拒绝重复选择器（`backend/internal/database/schema.go:272-323`）。
- `cost_*` 嵌入列（:93）：管理员成本价与售价同结构、同事务保存，成本不进普通用户 API（迁移 v27）。
- `token_price_rules_enabled` + `token_price_rules`（:110-111）：分时与上下文价格规则 JSON 数组（最多 48 条，结构见 `backend/internal/model/token_price_rules.go:21-35`）；关闭时规则保留但不参与结算。
- 参考视频两档价（:114-115）：按秒档与 Token 档各一列，开关开启且请求挂参考视频时才替代基础价。
- `image_pricing` JSON（:92）：图片按输入张数 + 输出像素档计价（结构 `backend/internal/model/image_billing.go:5-46`），缺价必须显式配置，反序列化拒绝静默默认（:16-44）。
- 视频 Token 档的约束：视频只使用输出 Token 单价，输入与缓存价必须为 0，「明确配置的零价表示免费」（文档 `docs/content/docs/backend/backend-database.mdx:786`）——0 的语义由计费模式决定，不能靠默认值区分「没配」和「免费」，这与图片定价的反序列化校验是同一条纪律。
- 图片分档尺寸（1k/2k/4k × 比例）不建表，存 `capability_config_json` 的 `image.size.presets`，同档等价比例去重、像素范围与 16px 对齐在保存时校验（文档 :788-794）——「工作台预设」与「上游保证」分开，预设不承诺上游返回相同像素。

### channel_websites / channel_catalog_snapshots / channel_protocol_selections（`backend/internal/model/channel_website.go:14-43`）

- `channel_websites` 不存 Key，只有名称、Base URL、目录格式、代理与公共请求头；公共头白名单只有 `anthropic-version`、`openai-beta`（:47-54）——格式类头可以跨 Key 共享，其他头一律留在渠道私有。
- `channel_catalog_snapshots` 以 channel_id 为主键（:27-32）：每 Key 只留最近一次成功读取的目录快照，`source_digest`（:29）记录来源摘要——来源变化后重新建立比较基准，读取失败不覆盖成功快照。
- `channel_protocol_selections`（:34-43）：网站 × 上游型号 × 能力 → 协议的人工选择事实，供协议建议；不存模板。
- 归组算法刻意保守：URL 的路径、查询参数、租户标识原样保留（`CanonicalWebsiteURL`，:81-100），带未知请求头的存量渠道独立归组，避免推断凭据归属（文档 `docs/content/docs/backend/backend-database.mdx:207`）。

### logical_models 家族（`backend/internal/model/models_logical_model.go`）

- `logical_models.code` 部分唯一 `where archived_at IS NULL`（:16）：归档后同名 code 可复用；迁移 v8 显式替换旧全量唯一索引（`backend/internal/database/migrations.go:1289-1300`）。`archived_at` 只把模型藏出可选目录，历史任务、计费与审计仍读主体（:39-40 注释）。
- `revision_sequence`（:24）：已分配版本号，数据库原子递增；迁移 v1 为升级前存量回填（:210-213）。
- `source_channel_model_id`（:28）：前台模型由哪个系统渠道模型投影而来；管理员不再重复维护能力价格——渠道模型保存时自动产生新的前台 revision。活动投影用部分唯一索引 `idx_logical_model_source_active` 限制「未归档投影」唯一（`backend/internal/database/schema.go:224-229`）。
- `logical_model_revisions`：`(logical_model_id, version)` 唯一（:48-49），固化能力合同与默认选项 JSON；默认值属于前台模型，「不能由供应商隐式决定」（:45 注释）。
- `logical_model_routes`：`(revision_id, channel_model_id)` 唯一（:58-59），同版本重复引用同一渠道模型被索引挡住；迁移 v1 迁移旧 variant 外键时先查重复、查悬空引用，有任何无法映射的历史引用就中止迁移（`backend/internal/database/schema.go:367-529`）。
- `route_attempts`：`(task_id, route_run, attempt_number)` 唯一（:69-71）；每行记录走了哪个版本、哪条线路、哪个渠道模型、失败码与协议绑定快照（:80）——任务重试不覆盖旧尝试。`status` 与 `dispatch_state`（:77-78）分开：前者是这次尝试的结局，后者是派发到哪一步，带索引可分别过滤。
- `LogicalModelPriceSKU`（:90-108）：统一定价模式的售价 SKU 结构，`(revision_id, selector_key)` 部分唯一——但它不在 `Models()` 注册表、全仓库无持久化调用，是模型文件里残留的未用结构。教训：带 gorm 标签的结构 ≠ 表，判断表以注册表 + 迁移为准（见全景口径）。

### id_sequences（`backend/internal/model/models_logical_model.go:7-11`）

CHANNEL/MODEL/PTIER 等 7 个前缀的可读 ID 序列；分配新 ID 时按业务表最大值校准（含软删行，只进不退），SQLite → PostgreSQL 搬迁后同样校准（`backend/internal/database/prefixed_ids.go:20-45`）。设计约定写在注释里：对象关系用独立外键，**不允许从前缀 ID 解析父子关系**（:5-6）。

### model_pricings（`backend/internal/model/models_finance.go:167-181`）

`(channel_id, model, capability)` 唯一的参考价行，供成本估算；与结算用的价格档是两套数据。

## 4. 状态机与不变量

- **渠道模型价格版本**：`price_version`/`capability_version` 单调递增；账单落 `price_tier_id + price_tier_version`（`backend/internal/model/models_finance.go:65-67`），结算只读快照不反查现价。
- **逻辑模型归档不变量**：`archived_at` 只影响目录可见性，不影响任何历史外键可读——这是「归档 ≠ 删除」的强制边界。
- **协议选择**：网站公共头白名单是写路径校验（`backend/internal/model/channel_website.go:47-54`），未知头直接从公共 JSON 剔除。
- **分时规则匹配**：时段判定固定东八区（`TokenPricingLocation`，`backend/internal/model/token_price_rules.go:13`），不依赖宿主机 tzdata；规则按序取第一条命中（:95-102）；订单快照损坏时结算报错，**不静默回退基础价**（:122-132）。
- 保证代码：价格档选择器迁移的拒绝条件 `backend/internal/database/schema.go:302-315`；供应线路映射迁移的中止条件 `:463-493`。

## 5. 典型查询与支撑索引

| 查询 | 索引/约束 |
| --- | --- |
| 前台目录按渠道列出启用模型 | `channel_models.channel_id` 普通索引 + `deleted_at` 过滤 |
| 报价：按规格命中价格档 | `idx_channel_model_price_tier_active (channel_model_id, selector_key) WHERE deleted_at IS NULL`（部分唯一） |
| 同渠道查重调用标识 | `idx_channel_model_key_active (channel_id, model_key) WHERE deleted_at IS NULL`（部分唯一） |
| 路由审计：任务的重试链 | `idx_route_attempt_run_number (task_id, route_run, attempt_number)` 唯一 |
| 目录来源展示与计数 | `model_channels.catalog_provider_id` 索引 |
| 归档后目录过滤 | `idx_logical_models_code WHERE archived_at IS NULL`（部分唯一） |
| 活动投影查重 | `idx_logical_model_source_active WHERE source_channel_model_id <> '' AND archived_at IS NULL`（部分唯一，`backend/internal/database/schema.go:224-229`） |
| 协议建议按网站 + 型号 + 能力 | `idx_website_protocol_selection (website_id, provider_model_key, capability)`（`backend/internal/model/channel_website.go:36-39`） |
| 目录服务商来源统计 | `model_channels.catalog_provider_id` 索引（`backend/internal/model/models_channel.go:32`） |

## 6. 取舍与坑

- **迁移 v1 的「先回填、后约束」模式贯穿渠道域**：供应线路从旧 variant 外键切到渠道模型外键时，先 UPDATE 回填，再验证「没有无法映射的历史引用」，验证不过整库迁移回滚（`backend/internal/database/schema.go:367-461`）。照搬要点：换外键目标时，宁可迁移失败也不要留下悬空引用。
- **迁移 v88/v89（参考视频计费）展示了「开关默认关 + 等价回填」**：只对全部按 Token 计费的视频模型开开关、把新价格列回填为现价，保证升级当天扣费分文不差；含按秒档的模型保持关闭避免悄悄涨价（`backend/internal/database/migrations.go:548-608`；文档 `docs/content/docs/backend/backend-database.mdx:224-237`）。任何「新计价维度」迁移都值得抄这个保守模板。
- **迁移 v27（channel_credit_cost）**：成本价与售价同构存档，请求日志的成本从账单快照投影而不是反查；「旧订单不反查新价格，不回填假零成本」是明确的边界（文档 `docs/content/docs/backend/backend-database.mdx:782-784`）。
- **迁移 v37（gemini_cache_identity）是唯一一处公开承认的索引设计错误**：v36 把 cache_key 建成全局唯一，而读写都按用户 scope；v37 删旧索引、重建 `(user_id, cache_key)`（`backend/internal/database/migrations.go:1004-1016`）。教训：唯一索引的范围必须和读写 scope 一致。
- **网站归组的保守性**：宁可多分组也不错并凭据（`docs/content/docs/backend/backend-database.mdx:207`）。多 Key 共享站点这类业务，把「归组」做成管理边界而不是路由边界，是可复用的判断。
- **不该照搬**：把展示名拆成 `display_name`/`channel_label`/`description`/`tags` 四个展示列且全部有独立迁移（v9/v24/v26/v32），列多了以后每个展示需求都要走一次 schema 变更；新项目可以考虑展示信息集中一个 JSON 列 + 白名单校验。
- **另一个判断**：`model_channels.public_alias` 废而不删是对的，但 `channel_models` 的五个标量价格列（:58-61）长期与价格档并存，两套价格真相靠注释约束（「新报价必须命中价格档」），读代码的人仍可能读错。新项目直接只留价格档，标量价放投影层。

## 来源

- [oss] ddcat-ai/open-ai-canvas @ 037b5833，MIT。渠道模型 `backend/internal/model/models_channel.go:9-204`；逻辑模型 `backend/internal/model/models_logical_model.go:7-108`；渠道网站 `backend/internal/model/channel_website.go:14-100`；价格规则 `backend/internal/model/token_price_rules.go:13-145`。
- [oss] 同上，迁移 `backend/internal/database/schema.go:210-233,272-365,367-529`；`backend/internal/database/migrations.go:990-995,1004-1016,1289-1300,548-608`；ID 序列 `backend/internal/database/prefixed_ids.go:20-45`。
- [doc] 仓库专题文档 `docs/content/docs/backend/backend-database.mdx:196-209,773-794,277-289`。

## 未核实

- 渠道 API Key 的具体加密方式与密钥管理（`APIKey` 列存储格式）：未读到加解密实现，只确认字段不序列化。
- 目录快照（`channel_catalog_snapshots`）的定时读取频率：未读到调度配置。
- `model_pricings` 的写入入口与消费方：只确认了结构与唯一约束。
