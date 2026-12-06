# Dify 子域深读：模型供应商与凭据

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/provider-credential.md](schema/provider-credential.md)。

子域范围：`providers`、`provider_credentials`、`provider_models`、`provider_model_credentials`、`provider_model_settings`、`tenant_default_models`、`tenant_preferred_model_providers`、`provider_orders`、`load_balancing_model_configs`、`credential_permissions`，共 10 张表。证据基于快照 commit `c352bd2` [1]，`路径:行号` 相对快照根目录。

## 1. 子域要解决的业务问题

租户要接入多家模型供应商（OpenAI、Anthropic、自建网关……），每家可能有多把 key、每个模型可能独立计费、同一模型可能配多条负载均衡通道。这个子域要回答：

1. 接入行、凭据行、配额怎么拆——换 key 不动业务，换配额不动凭据；
2. 密文怎么存、怎么解——拖走数据库拿不到密钥；
3. 「默认模型」这类租户级偏好怎么建模才不会抖动业务行；
4. 付费购买配额的订单状态怎么落库。

## 2. 实体与关系

```mermaid
erDiagram
    tenants ||--o{ providers : "接入"
    tenants ||--o{ provider_credentials : "凭据"
    tenants ||--o{ provider_models : "模型"
    tenants ||--o{ provider_model_credentials : "模型凭据"
    tenants ||--o{ provider_model_settings : "开关"
    tenants ||--o{ tenant_default_models : "默认模型"
    tenants ||--o{ tenant_preferred_model_providers : "偏好"
    tenants ||--o{ load_balancing_model_configs : "负载均衡"
    tenants ||--o{ provider_orders : "订单"
    providers }o--o| provider_credentials : "credential_id"
    provider_models }o--o| provider_model_credentials : "credential_id"
    load_balancing_model_configs }o--o| provider_model_credentials : "credential_id"
```

分工：`providers` 是接入与配额行；凭据集中在两张 credentials 表；`*_settings` 与 `tenant_default_models`/`tenant_preferred_model_providers` 是「偏好与开关」层，不承载密文。

## 3. 每张表的非显然列、约束与索引

### providers（`api/models/provider.py:32-119`）

- 主键 `id` 用 UUIDv7（`api/models/provider.py:46-52`）——时间有序主键，注释引用 RFC 9562；同表的 `provider_credentials.id` 也用 uuidv7（`api/models/provider.py:301-303`）。
- `provider_type`（custom/system）：CUSTOM 是租户自带 key，SYSTEM 是平台统一供出。类型决定 `is_enabled` 语义——SYSTEM 只看 `is_valid`，CUSTOM 还要求凭据已填（`api/models/provider.py:110-118`）。
- `quota_type/quota_limit/quota_used`（BigInteger）：平台配额内联；`server_default=text("''")` 的可空枚举写法兼容旧数据（`api/models/provider.py:62-66`）。
- `credential_id` 可空指向当前激活凭据：ORM 关系 `lazy="raise"` + viewonly，强制调用方在自己会话里 selectinload，杜绝跨会话懒加载（`api/models/provider.py:74-83`）；属性 `encrypted_config`/`token_is_set` 经关系代理，未关联凭据（如新建 SYSTEM 行）时安全返回 None（`api/models/provider.py:92-108`）。
- 唯一约束 `(tenant_id, provider_name, provider_type, quota_type)`（`api/models/provider.py:41-44`）：同一供应商可同时存在 CUSTOM 行与 SYSTEM 行、SYSTEM 行可按 quota_type 有多行。

### provider_credentials（`api/models/provider.py:290-317`）

- `encrypted_config`（LongText，非空）：混合加密密文——随机 AES-128 key 加密原文，租户 RSA 公钥加密 AES key，密文前缀 `HYBRID:` 区分纯 RSA 旧格式（`api/libs/rsa.py:43-62`）。解密按 tenant_id 定位私钥，私钥 120 秒 TTL 缓存 Redis（`api/libs/rsa.py:65-81`）。
- `credential_name`：一个供应商多套命名凭据（如「主账号」「备用」），切换即改 providers.credential_id。
- `visibility`（PermissionEnum，默认 ALL_TEAM）：凭据可见性是数据不是代码约定；与 `credential_permissions` 表（`api/models/credential_permission.py:22-49`）配合实现凭据级账号授权。
- 索引 (tenant_id, provider_name)：按租户+供应商列凭据。

### provider_models / provider_model_credentials（`api/models/provider.py:121-149,320-351`）

- `provider_models`：租户在某供应商下启用某模型的行，唯一约束 (tenant_id, provider_name, model_name, model_type)；同样带可空 `credential_id`，模型可以不走供应商默认凭据而用自己的 key。
- `provider_model_credentials`：模型级加密凭据，`encrypted_config` 非空；四列复合索引 (tenant_id, provider_name, model_name, model_type)。判断：把凭据粒度下沉到模型，是「同供应商不同模型不同 key」的常见需求的直接解法，代价是凭据表行数膨胀、加密/解密次数增多。

### provider_model_settings / load_balancing_model_configs（`api/models/provider.py:229-287`）

- `provider_model_settings`：`enabled` 与 `load_balancing_enabled` 两个布尔——开关层独立成表，频繁切换不抖动 providers/providers_models 主行。
- `load_balancing_model_configs`：负载均衡通道行，每行自带 `encrypted_config` 与 `credential_id`、`credential_source_type`（凭据来源枚举），(tenant_id, provider_name, model_type) 索引。判断：负载均衡通道本质是「凭据的有序列表」，用独立行而不是 JSON 数组存，换来每条通道独立启停与审计。

### tenant_default_models / tenant_preferred_model_providers（`api/models/provider.py:152-193`）

- `tenant_default_models`：unique(tenant_id, model_type)——每种模型类型（LLM/embedding/rerank…）默认模型一行，改默认即 UPSERT 该行，不触碰任何应用配置。
- `tenant_preferred_model_providers`：偏好供应商行，(tenant_id, provider_name) 索引。

### provider_orders（`api/models/provider.py:196-226`）

- 订单行：`payment_product_id/payment_id/transaction_id`（String 191）、`quantity/currency/total_amount`（Integer 分单位）、`payment_status`（EnumText，server_default 'wait_pay'）、三个独立时间列 `paid_at/pay_failed_at/refunded_at`。
- 判断：支付状态用「状态列 + 各终态时间列」而不是事件表，适合状态少且不可逆的购买流程；若要支持部分退款/多次退款，应改成流水表。

### credential_permissions（`api/models/credential_permission.py:22-49`）

- `(credential_id, credential_type)` + account_id + tenant_id：把「某账号可否用某凭据」做成显式授权行，`has_permission` 布尔（默认 true）。索引三个：凭据维度、账号维度、租户维度。

### provider_models / provider_model_credentials 的列级补充

- `provider_models`：`model_type`（EnumText 长度 40，LLM/embedding/rerank/speech2text/tts/moderation 各型一行）、`credential_id` 可空、`is_valid` 布尔；`model_type` 进了唯一约束——同一名字在不同类型下互不冲突（`api/models/provider.py:127-143`）。
- `provider_model_credentials`：`credential_name` + `encrypted_config`（非空 LongText），模型粒度的密文（`api/models/provider.py:337-345`）。
- `provider_model_settings`：`enabled`（默认 true）与 `load_balancing_enabled`（默认 false）两个布尔，`tenant_id/provider_name/model_type` 复合索引——开关层不外键到 models 行，按四元组定位（`api/models/provider.py:229-254`）。
- `tenant_preferred_model_providers`：`preferred_provider_type`（custom/system）说明「偏好」既可以是租户自建也可以是指向平台供给（`api/models/provider.py:175-193`）。

### tenant_default_models / tenant_preferred_model_providers 列级补充

- `tenant_default_models`：provider_name/model_name/model_type 三列 + created_at/updated_at——默认模型不只是名字，而是「供应商+模型+类型」三元组（`api/models/provider.py:160-171`）。
- `provider_orders` 与配额行的联动：订单购买的是 provider 的配额（payment_product_id），配额落到 providers.quota_limit/quota_used；订单完成到配额行更新的写路径未读（进未核实）。

### provider_orders 的列清单（改写）

- 身份：tenant_id、provider_name、account_id（购买人）；商品：`payment_product_id`（String 191）、`quantity`（server_default 1）、`currency/total_amount`（Integer，金额按最小货币单位）；三方对账：`payment_id/transaction_id`（String 191，可空）；状态与时间：`payment_status`（EnumText，server_default 'wait_pay'）+ `paid_at/pay_failed_at/refunded_at` 三个独立时间列（`api/models/provider.py:203-220`）。

### HYBRID 密文的字节布局（`api/libs/rsa.py:84-100`）

解密侧的分支揭示了密文的内部结构：带 `HYBRID:` 前缀时按 `RSA 加密的 AES key（密钥长度）+ nonce（16 字节）+ tag（16 字节）+ 密文` 顺序切分，用 AES-EAX 校验完整性后解出原文；无前缀的老格式直接整段 RSA 解密（兼容存量密文）。加密侧对称：随机 AES-128 key 加密原文、租户公钥包一层（`api/libs/rsa.py:46-62`）。判断：这段代码是「信封加密」的最小可用实现，值得抄的是格式版本前缀与新旧双分支，而不是 RSA/OAEP 参数本身。

## 4. 状态机与不变量

- providers 启用不变量：SYSTEM 型 `is_valid` 即启用；CUSTOM 型要求 `credential_id` 指向的凭据 `encrypted_config` 非空——由模型属性 `is_enabled`/`token_is_set` 表达（`api/models/provider.py:104-118`）。
- 凭据加密不变量：库中只有密文与公钥；解密需要的私钥按 `privkeys/{tenant_id}/private.pem` 从对象存储取，Redis 缓存 120 秒（`api/libs/rsa.py:65-81`）。密文格式用 `HYBRID:` 前缀做版本判别，旧纯 RSA 密文仍可解（`api/libs/rsa.py:84-100`）。
- 订单状态：wait_pay → paid（paid_at）/pay_failed（pay_failed_at），已支付可 refunded（refunded_at）；由 `PaymentStatus` 枚举与三个时间列表达（`api/models/provider.py:215-220`）。
- 配额不变量：quota_used 由调用链路累加（写路径未读）；quota_limit 可空表示不限。

## 5. 典型查询与支撑索引

| 查询 | 索引/约束 | 证据 |
| --- | --- | --- |
| 租户的供应商列表 | provider_tenant_id_provider_idx | `api/models/provider.py:40` |
| 取当前凭据并解密 | credential_id 点查 + (tenant_id, provider_name) | `api/models/provider.py:60,298` |
| 模型解析（调用前确定凭据） | unique_provider_model_name + 模型凭据复合索引 | `api/models/provider.py:130-133,328-335` |
| 按类型取默认模型 | unique_tenant_default_model_type | `api/models/provider.py:156-158` |
| 负载均衡通道列表 | load_balancing_model_config_tenant_provider_model_idx | `api/models/provider.py:263-266` |
| 租户订单列表 | provider_order_tenant_provider_idx | `api/models/provider.py:200` |
| 凭据授权检查 | idx_credential_permissions_credential 等 | `api/models/credential_permission.py:32-34` |
| 模型开关读取 | provider_model_setting_tenant_provider_model_idx | `api/models/provider.py:236-238` |
| 租户偏好供应商读取 | tenant_preferred_model_provider_tenant_provider_idx | `api/models/provider.py:178-180` |
| 负载均衡通道切换 | load_balancing_model_configs (tenant_id, provider_name, model_type) | `api/models/provider.py:263-266` |
| 模型级凭据解析 | provider_model_credential_tenant_provider_model_idx 四列索引 | `api/models/provider.py:328-335` |
| 租户订单按人追溯 | provider_orders.account_id 列（无专索引，走 tenant 组合索引） | `api/models/provider.py:200-208` |
| 凭据授权反查账号 | idx_credential_permissions_account_id | `api/models/credential_permission.py:33` |
| 租户维度授权核对 | idx_credential_permissions_tenant_id | `api/models/credential_permission.py:34` |
| SYSTEM/CUSTOM 行区分 | unique 约束含 provider_type + quota_type | `api/models/provider.py:41-44` |
| 模型启用开关读取 | provider_model_settings (tenant_id, provider_name, model_type) | `api/models/provider.py:236-238` |
| 通道行按模型列举 | load_balancing_model_configs 复合索引前缀 | `api/models/provider.py:265` |

## 6. 取舍与坑

1. **配额行与凭据行分离**是本子域最好的设计：轮换密钥只动 `credential_id`，配额统计不受影响。照搬前提是读取路径愿意多做一次点查（ORM 用 `lazy="raise"` + 显式预加载兜住 N+1）。
2. **密文格式带版本前缀**（HYBRID:）让加密算法可以灰度升级；自己实现时务必同时迁移旧格式解密路径（Dify 保留了纯 RSA 分支）。
3. **私钥放对象存储 + Redis 短缓存**：拖库拿不到私钥，但对象存储的访问控制成了新的安全边界；缓存 TTL 是「性能 vs 撤销速度」的取舍——私钥泄漏后要等 TTL 过期或主动清缓存。
4. **模型级凭据表**解决了真实需求但让凭据面扩大；如果业务只按供应商计费，`provider_credentials` 一层就够。
5. **订单表没有流水化**：退款只支持一次（refunded_at 单列）。做订阅制/多次退款业务时不要照搬。
6. 本子域的加密链条只核对了模型层与 `api/libs/rsa.py`；凭据写入与密钥生成的服务层（`api/services/workspace/gateways.py:672` 只确认了 generate_key_pair 调用点）未通读。
7. **UUIDv7 是渐进采纳**：providers/provider_credentials/provider_model_credentials 用 uuidv7，同文件的 TenantDefaultModel 等老表仍 uuid4——同一域内两代主键并存，跨表按 created_at 排序时行为不一致，分析时要注意。
8. **加密函数的输入是字符串**：`encrypt(text, public_key)` 直接收 JSON 串（`api/libs/rsa.py:46`），列上就是「密文即数据」；想在密文上做检索（按凭据名之外的字段）是不可能的，检索键必须另立列（本项目用 credential_name/visibility）。
9. **quota_type 的可空默认串**（server_default `''`，`api/models/provider.py:62-64`）：CUSTOM 行没有配额类型，用空串占位进唯一约束——Postgres 里 NULL 会破坏唯一性防重，空串是兼容老数据的务实选择；新表设计建议用 NOT NULL + 显式枚举值。
10. **凭据可见性是三级还是两级**：`visibility`（all/team，`api/models/provider.py:309-311`）与 `credential_permissions` 显式授权行并存，判断：可见性是粗粒度门、授权行是细粒度门，读取方要先过 visibility 再查授权；自己实现时两道门至少要在文档里写清顺序。
11. **负载均衡通道 = 凭据的有序集合**：每条通道独立 enabled 与密文，切换策略在内存层做（配置在 provider_model_settings 的 load_balancing_enabled）——通道健康度、熔断等状态不在库（未读到状态列），判断：无状态行让数据库保持简单，故障记 Lion 到日志侧。
12. **凭据三粒度并存**：供应商级（provider_credentials）、模型级（provider_model_credentials）、负载均衡通道级（load_balancing_model_configs.encrypted_config）各存一份密文——同一把 key 可能出现在三处，轮换时要三处同步；照搬时若不需要通道/模型级差异，收敛到一层。
13. **本域没有软删除**：凭据与接入行都是硬语义（is_valid 开关 + is_enabled 推导），删除即物理删除——密文行不可恢复，靠重建凭据而非恢复行；与对话域的软删除形成对比。
14. **订单状态列无约束**：payment_status 是 EnumText 但没有 CHECK 约束兜底非法值——枚举约束靠 ORM 层，直写 SQL 时要自律。

## 来源

- [1] [oss] langgenius/dify @ commit `c352bd2`，快照经 GitHub tarball 获取，许可证见快照 `LICENSE`（修改版 Apache 2.0）。

## 未核实

- `quota_used` 的累加写路径与并发控制（provider 调用链 `api/core/` 未读）。
- SYSTEM 供应商配额与 `provider_orders` 支付完成之间的联动代码。
- `ProviderQuotaType`、`PaymentStatus`、`CredentialSourceType` 枚举的完整取值（`api/models/enums.py` 未读）。
- 租户公钥的生成与轮换流程（`api/services/workspace/gateways.py` 只定位了调用行）。
