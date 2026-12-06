# Saleor 深读：渠道与折扣子域（channel + discount + tax 切面）

> 基线：saleor/saleor @ `f2f4d44`（BSD-3-Clause，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

> 本篇涉及的 2 个子域，每张表的全部字段分别见 [schema/channel.md](schema/channel.md)、[schema/discount.md](schema/discount.md)。

> 解决的问题：同一个商品、同一张券，在不同市场（渠道）要有不同的价格、面额、可用性；促销要么是「输入码打折」（券），要么是「满足条件自动打折」（规则促销）；订单成交后折扣必须留快照。本文所有 `路径:行号` 出自快照 [1]。

## 1. 实体与关系

```mermaid
erDiagram
    Channel ||--o{ VoucherChannelListing : ""
    Voucher ||--o{ VoucherCode : "codes"
    VoucherCode ||--o{ VoucherCustomer : "email 绑定"
    Promotion ||--o{ PromotionRule : "rules"
    PromotionRule }o--o{ ProductVariant : "PromotionRule_Variants"
    Promotion ||--o{ PromotionEvent : ""
    Order ||--o{ OrderDiscount : ""
    Order ||--o{ OrderLineDiscount : ""
    Channel ||--|| TaxConfiguration : "渠道税务"
    TaxClass ||--o{ TaxClassCountryRate : "country_rates"
```

## 2. 逐表解读

### Channel（saleor/channel/models.py:12-88）

- 结构：`slug` 唯一（:15）+ `currency_code`（:16）+ 一组行为开关（自动结账、分配策略等）。
- 设计意图：渠道只做「身份与币种」，所有渠道差异落在各域切面表；Order.channel FK 用 PROTECT（order/models.py:192-196）——有订单的渠道不可删，历史完整性由数据库约束兜底。

### Voucher / VoucherCode / VoucherChannelListing / VoucherCustomer（saleor/discount/models.py:122-326）

- Voucher（:122-260）：券模板；非显然列 `usage_limit PositiveIntegerField NULL`（NULL=不限次）、`single_use / apply_once_per_order / apply_once_per_customer / only_for_staff` 布尔组（限制语义全用开关组合）、`min_checkout_items_quantity`；M2M 限定商品/变体/集合/类目（:147-151）。
- VoucherCode（:261-272）：`code` 全局唯一 + db_index（:263），UUID 主键——一个活动发百万个码时码必须独立成表，唯一索引保证码的绝对唯一与点查。
- VoucherChannelListing（:276-308）：UNIQUE (voucher, channel)（:308），面额/最低消费按渠道切。
- VoucherCustomer（:312-326）：UNIQUE (voucher_code, customer_email)（:326）+ B-tree 索引（:323）——「此码仅限该邮箱」变成约束；并发下两人用同码的竞态在结账侧用 `is_voucher_usage_increased` 防重列兜底（checkout/models.py:300-303）。

### Promotion 体系（saleor/discount/models.py:363-505）

- Promotion（:363-405）：UUID 主键；`old_sale_id IntegerField unique NULL`（:372）——从旧 Sale 体系迁移来的桥接列，旧 API 仍按整数 id 查询时用它反查；`start_date/end_date` B-tree 索引（:389-390）服务排期查询。
- PromotionRule（:423-484）：渠道、条件类型、奖励值——活动与规则分离，一档活动可含多渠道多规则；`old_channel_listing_id`（:455）同样是旧体系桥接。
- PromotionRule_Variants（:485-496）：规则↔变体 through 表（BigAutoField 主键）——规则适用的商品范围。
- PromotionEvent（:416-421 区段）：促销生命周期事件（如规则截止变更）留痕。

### OrderDiscount / OrderLineDiscount（:514-600）

- BaseDiscount（:514-562，abstract=True :560）：`voucher_code` 字符串快照（:555）、名称、类型、金额；订单侧表在订单上存「当时用了什么券、减了多少」。
- OrderDiscount 索引（:575-580）：voucher_code 的 B-tree + GIN、name/translated_name trigram GIN——后台「按券查订单」是真实高频路径。
- OrderLineDiscount 的注释（:593 附近）明确写出「3.19 及之前没有唯一约束」的历史——判断：折扣行缺唯一约束曾经允许重复应用，这是可抄的教训：快照表也要有幂等键。

### 税切面（saleor/tax/models.py）

- TaxClass（:11-21）：税类主档，商品/变体/渠道都可 FK 到它。
- TaxClassCountryRate（:24-56）：UNIQUE (country, tax_class) + `UniqueConstraint(fields=("country",), condition=Q(tax_class=None))`（:34-44）——用部分唯一索引表达「每国一个默认税率（税类为 NULL）」。判断：这是 partial unique index 的教科书用法，MySQL 8 之前没有等价物，得用应用层或生成列模拟。
- TaxConfiguration（:59-90）：OneToOne channel 的税务策略（含税与否、计算策略）；TaxConfigurationPerCountry 按国家覆写。

## 3. 状态机与不变量

- 券使用不变量：`usage_limit` 与 `used` 计数的比对在结账完成路径做，竞态由 Checkout.is_voucher_usage_increased（:300-303）+ VoucherCustomer/VoucherCode 唯一键共同兜底。
- 促销生效不变量：规则的生效窗口由 Promotion.start/end date 表达（无状态机列）；「活动结束时间被修改」写 PromotionEvent 留痕。
- 快照不变量：订单侧折扣行引用的 voucher_code 是字符串快照，券后续改名/删码不影响订单。

## 4. 典型查询与索引

- 结账应用券：按 code 唯一索引点查 VoucherCode → Voucher → VoucherChannelListing（唯一键）→ 限定范围 M2M 判断。
- 后台按券查订单：OrderDiscount.voucher_code 的 B-tree/GIN（discount/models.py:575-580）。
- 排期查询：Promotion.start_date/end_date B-tree（:389-390）。
- 税率解析：TaxClassCountryRate 按 (country, tax_class) 唯一键点查，NULL 税类走部分唯一索引那条「默认」行。

## 5. 取舍与坑

- 学：券模板与码分离；「码」上唯一索引；限人绑定约束化。
- 学：促销规则与活动分离 + 变体范围 through 表，规则可解释、可审计。
- 学：订单折扣快照带反查索引——快照不只是「存下来」，还要为售后查询建索引。
- 学：部分唯一索引表达「默认值行」。
- 坑：布尔开关组合（single_use × apply_once_* × usage_limit）的语义组合爆炸，改语义时需要回归全部组合。
- 坑：快照表缺唯一约束的教训（OrderLineDiscount）——新表先把幂等键建上。

## 6. Voucher 的限制语义矩阵与翻译

- Voucher 的限定范围用四条 M2M 表达——`products / variants / collections / categories`（saleor/discount/models.py:147-151 附近字段区），叠加 `min_checkout_items_quantity` 数量门槛。判断：「券适用于什么」是 M2M 集合、「面额与门槛」在渠道切面表，两层正交；结算时要同时过两层。
- `usage_limit PositiveIntegerField NULL`：NULL 即不限次；`single_use` 与 `apply_once_per_customer` 是两个不同语义（一次性码 vs 每客一次），靠布尔组合而非状态列。
- VoucherTranslation（:329-337）：UNIQUE (language_code, voucher)——券名可翻译。

## 7. Promotion 体系补充

- PromotionRule（saleor/discount/models.py:423-484）：UUID 主键（:424），持有渠道与条件/奖励配置；`old_channel_listing_id IntegerField unique NULL`（:455）是旧 Sale 渠面 ID 的桥接列。PromotionRule_Variants（:485-496）是规则↔变体的显式 through，主键 `BigAutoField`（:486）——判断：纯关联表用自增主键而非 UUID，是「行数大、无对外身份」场景下的务实选择。
- Promotion 与旧 Sale 体系并存期靠 `old_sale_id`（:372）互查；PromotionTranslation / PromotionRuleTranslation 翻译表同范式。
- PromotionQueryset 与 PromotionEvent（:346-421 区段）承担活动查询与事件留痕。

## 8. 税切面补充

- TaxConfiguration（saleor/tax/models.py:59-90）：OneToOne channel，列 `charge_taxes`（是否对价格计税）与 `tax_calculation_strategy`（计税策略枚举）；每渠道一行。
- TaxConfigurationPerCountry 为渠道内按国家覆写行（表存在于快照，字段未逐行核对，进「未核实」）。
- 判断：税率解析的查询路径是「渠道配置 → 国家覆写 → 商品税类 → 国家税率表」四级点查，全部走唯一键/部分唯一索引，无需 join 优化。

## 9. 关键字段速览（改写）

```text
Voucher：type | name | usage_limit(nullable=不限) | start_date/end_date |
  apply_once_per_order / apply_once_per_customer / single_use / only_for_staff |
  discount_value_type + 条件列 | min_checkout_items_quantity |
  products/variants/collections/categories M2M
VoucherCode：id UUID PK | code(unique, idx) | voucher FK
VoucherChannelListing：UNIQUE(voucher, channel) | 面额与条件列（按币种）
VoucherCustomer：UNIQUE(voucher_code, customer_email) + BTreeIndex(voucher_code)
Promotion：id UUID PK | name | old_sale_id(unique, nullable) | start_date(idx)/end_date(idx)
PromotionRule：id UUID PK | promotion FK | old_channel_listing_id(unique, nullable)
PromotionRule_Variants：id BigAutoField PK | promotionrule FK | productvariant FK
OrderDiscount（abstract BaseDiscount 子表）：voucher_code 快照(idx+GIN) | name/translated_name(GIN) |
  type + value/amount 快照 | order FK
TaxClassCountryRate：tax_class FK(nullable) | country | rate |
  UNIQUE(country, tax_class) + UNIQUE(country) WHERE tax_class IS NULL
```

要点对应 saleor/discount/models.py:122-326、:363-496、:514-580 与 saleor/tax/models.py:24-56。

## 10. 补充：查询集与异常类型

- `NotApplicable(ValueError)`（saleor/discount/models.py:40-41）是折扣计算不可用的领域异常——「券不可用」不是错误而是领域信号，调用方据此静默跳过。判断：把可预期失败建模为专用异常类型，比返回 None 更可读。
- `PromotionQueryset`（:346-362）提供进行中/已排期的语义过滤；PromotionEvent 记录规则变更（如结束时间调整）。
- 判断：券的使用计数在结账完成路径递增，防并发由 Checkout.is_voucher_usage_increased（checkout/models.py:300-303）+ VoucherCustomer 唯一键兜底；若要做成毫秒级抢券，这套「列计数 + 行锁」需要换成预扣/余额表。

## 11. 交接

- 渠道切面在商品与库存侧的应用见[catalog-attributes.md](catalog-attributes.md) 与 [inventory-warehouse.md](inventory-warehouse.md)；订单侧折扣快照见[order-fulfillment.md](order-fulfillment.md)。

## 12. 本篇覆盖的表

| 表 | 一句话 |
| --- | --- |
| Channel | 渠道主档（slug+币种），订单 FK PROTECT |
| Voucher | 券模板与限制开关组 |
| VoucherCode | 可输的码，code 全局唯一 |
| VoucherChannelListing | 券×渠道面额（UNIQUE） |
| VoucherCustomer | 码↔邮箱限人绑定（UNIQUE） |
| VoucherTranslation | 券翻译 |
| Promotion | 规则促销活动（old_sale_id 桥接） |
| PromotionRule | 渠道/条件/奖励规则 |
| PromotionRule_Variants | 规则↔变体 through |
| PromotionTranslation / PromotionRuleTranslation | 翻译 |
| PromotionEvent | 促销事件留痕 |
| OrderDiscount / OrderLineDiscount | 订单/行级折扣快照 |
| TaxClass / TaxClassCountryRate / TaxConfiguration / TaxConfigurationPerCountry | 税类与按国税率、渠道税务配置 |

## 来源

- [1] [oss] saleor/saleor 快照 @ commit `f2f4d44`（经 GitHub tarball 获取，BSD-3-Clause；`路径:行号` 基于该快照根目录）

## 未核实

- 券使用计数（usage_limit 比对）的具体结算代码与锁策略未展开（模型层只读到防重列与唯一键）。
- PromotionEvent 的事件类型枚举全集未逐一核对。
- 税务策略在订单行的落库链路（TaxedMoneyField 的计算入口）未追。
