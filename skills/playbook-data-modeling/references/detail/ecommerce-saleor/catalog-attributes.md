# Saleor 深读：商品目录与属性子域（product + attribute）

> 基线：saleor/saleor @ `f2f4d44`（BSD-3-Clause，快照经 GitHub tarball 获取）。`路径:行号` 相对快照根目录，只对该 commit 有效。

> 本篇涉及的 2 个子域，每张表的全部字段分别见 [schema/catalog.md](schema/catalog.md)、[schema/attributes.md](schema/attributes.md)。

> 解决的问题：平台要卖什么都能配置——衣服有尺码颜色、软件有订阅周期、类目要能自定义参数。Saleor 的答案是「ProductType 决定属性 + 受控 EAV 存值 + 渠道切面管价格与上下架」，把「加品类不改表」做成了数据问题。本文所有 `路径:行号` 出自快照 [1]。

## 1. 实体与关系

```mermaid
erDiagram
    ProductType ||--o{ Product : "products"
    ProductType }o--o{ Attribute : "AttributeProduct / AttributeVariant"
    Product ||--o{ ProductVariant : "variants"
    Attribute ||--o{ AttributeValue : "values"
    Product ||--o{ AssignedProductAttributeValue : "attributevalues"
    AssignedVariantAttribute ||--o{ AssignedVariantAttributeValue : "variantvalueassignment"
    ProductVariant ||--o{ AssignedVariantAttribute : "attributes"
    Product ||--o{ ProductChannelListing : "channel_listings"
    ProductVariant ||--o{ ProductVariantChannelListing : "channel_listings"
    Channel ||--o{ ProductChannelListing : ""
    Channel ||--o{ ProductVariantChannelListing : ""
```

## 2. 逐表解读

### Product（saleor/product/models.py:183-253）

- 结构：UUID 主键（继承 ModelWithMetadata）；`product_type` FK CASCADE、`category` FK SET_NULL（:195-201）、`slug` 全局唯一 allow_unicode（:188）；非显然列：
  - `description` SanitizedJSONField（EditorJS 富文本）+ `description_plaintext`（:189-190）——展示用纯文本冗余。
  - `search_document` TEXT + `search_vector` SearchVectorField + `search_index_dirty` db_index（:191-193）——全文搜索三件套。
  - `default_variant` OneToOne SET_NULL（:210-216）——前台默认展示的变体。
  - `rating FLOAT NULL`、`tax_class FK SET_NULL`（:217-224）。
- 索引（:234-253）：trigram GIN `product_search_gin(search_document)`、GIN `product_tsearch(search_vector)`、trigram GIN `product_gin(name, slug)`、B-tree `(category_id, slug)`；另叠加继承自 ModelWithMetadata 的两个元数据 GIN（:253）。
- 主要查询：前台按类目浏览（category_id+slug）、按名称模糊搜（trigram GIN）、全文搜（tsvector）；dirty 标记列服务「挑出需要重建 tsvector 的行」的异步批处理。

### ProductType（:134-181）

- 结构：slug 唯一；`is_shipping_required / is_digital` 等行为列 + `tax_class` FK；`kind`（normal/app）区分平台与插件创建的类型。
- 设计意图：所有「品类差异」收敛到这张表的属性绑定与开关上——加品类=加一行+绑属性，零 DDL。

### ProductVariant（:362-490）

- 结构：`sku` 唯一可空（:363，允许外部 SKU 为空走自动生成）；`product` FK CASCADE；`track_inventory`（:371）；继承 SortableModel 带排序。
- 主要查询：按 sku 点查（唯一索引）——下单与库存路径都从 SKU 出发。

### ProductChannelListing（:318-359）

- 结构：UNIQUE (product, channel)（:348）；继承 PublishableModel（is_published + published_at，core/models.py:69-83）；非显然列 `visible_in_listings`（:333）、`available_for_purchase_at`（定时开售，:334）、`currency` + `discounted_price_amount` DECIMAL + `discounted_price_dirty` 标记（:335-345）。
- 主要查询：店面按渠道过滤可售商品走 published_at 索引（:350-353）与唯一键；「折扣价待重算」的行由 dirty 标记挑出（异步重算链路）。

### ProductVariantChannelListing（:492-570）

- 结构：UNIQUE (variant, channel)（:558）；价格组 `price / cost_price / prior_price / discounted_price` 每个都是 DECIMAL `_amount` 列 + `currency` 列，用 MoneyField 组合（:507-542）；`promotion_rules` M2M through VariantChannelListingPromotionRule 记录折扣价由哪些规则贡献（:543-548）；`is_available_for_purchase` db_default（:553）。
- 索引：`GinIndex(fields=["price_amount", "channel_id"])`（:560-562）。判断：GIN 建在标量列上等价于按列索引，具体收益未在真实 PG 上验证（进「未核实」）。
- 主要查询：按渠道取某变体价格（唯一键）、按渠道+价格排序/筛选（price_amount 索引）。

### Attribute / AttributeValue（saleor/attribute/models/base.py:135-225、386-459）

- Attribute：`slug` 唯一（:136）、`type`（product/page）、`input_type`（dropdown/numeric/rich_text/…，:140-144）、`entity_type`（引用型属性指到 product/variant/page，:145-147）、`unit`（带单位度量，:194-200）、`max_sort_order` 计数列（:205）；与类型的绑定用显式 through（AttributeProduct/AttributeVariant，:165-178）。
- AttributeValue：一张表放全部输入类型——`value`（色值等短值）、`rich_text` SanitizedJSON、`plain_text`、`boolean`、`date_time`、`numeric` FLOAT、`file_url`，以及 5 个 `reference_*` 可空 FK（:405-439）；UNIQUE (slug, attribute)（:447）。
- 索引：`attribute_search_gin` trigram GIN (name, slug)（:449-454）+ `attribute_value_numeric_idx` B-tree（:455-458）；Attribute 自身 Meta 叠加 6 列 trigram GIN（:209-219）。
- 设计意图：这是 EAV 的「typed columns」变体——按 input_type 落到固定列，过滤与排序不需要运行时类型转换；判断：稀疏列多但查询简单，适合商品属性这种「定义可控、查询热」的场景，不适合完全自由表单。

### 绑定与赋值四表（attribute/models/product.py、product_variant.py）

- AttributeProduct / AttributeVariant：UNIQUE (attribute, product_type)（product.py:46、product_variant.py:74），继承 SortableModel——属性在类型内的展示顺序随绑定存。
- AssignedProductAttributeValue：UNIQUE (value, product)（product.py:25），product 列显式 db_index=False（:24-29，唯一键左前缀已可服务按商品查，避免重复索引）。
- AssignedVariantAttribute（variant↔绑定实例，UNIQUE (variant, assignment)，product_variant.py:52）+ AssignedVariantAttributeValue（UNIQUE (value, assignment)，:28）——变体属性值挂在「绑定实例」上，这是「同属性不同变体不同值」和「按属性组合生成 SKU」的数据基础。
- 排序优化：AttributeValue 新增排序读 `Attribute.max_sort_order` 计数列 O(1) 取号，删除用 F() 平移（base.py:478-521）。

### Category / Collection（product/models.py:57-91、688-743）

- Category：MPTTModel 层级树（:57），slug 唯一；主要查询「按类目取子树」走 MPTT 的 lft/rght 索引。
- Collection + CollectionProduct（:673-682）：UNIQUE (collection, product) + sort_order——运营选品；CollectionChannelListing 让集合也能按渠道上下架（:726-743）。

## 3. 状态机与不变量

- 发布状态：ProductChannelListing.is_published + published_at 双列（PublishableModel，core/models.py:69-83），`is_visible` 判断「已发布且到时间」（:78-83）——上下架与定时上架是两个正交列而非一个状态机。
- 可售不变量：变体在某渠道可售 ⇔ 其 ProductVariantChannelListing.price_amount 非空且 is_available_for_purchase（:564-570，Python 判定与 `managers.sellable_listing_q` 的 SQL 判定互为镜像，注释要求两边同步）。
- 值唯一不变量：同属性下 slug 唯一（base.py:447）；同商品同值只一行（product.py:25）。

## 4. 典型查询与索引

- 店面商品列表：channel + published_at 过滤（ProductChannelListing 的 published_at 索引 :351）+ 类目过滤（Product 的 (category_id, slug) 索引 :249-251）。
- 搜索：search_document trigram GIN + search_vector GIN（:234-243）。
- 属性过滤/排序：AttributeValue.numeric B-tree（:455-458）+ trigram GIN name/slug；赋值表按 (value, product) 唯一键反查「有哪些商品带此值」。
- 变体取价：ProductVariantChannelListing 唯一键 (variant, channel) 点查。

## 5. 取舍与坑

- 学：渠道切面表（价格/上下架不进主表）——比主表塞 JSON 定价可索引、可加唯一约束。
- 学：typed columns EAV；绑定带序；max_sort_order 计数列。
- 学：折扣价派生链路留痕（VariantChannelListingPromotionRule），价格审计有据可查。
- 坑：AttributeValue 的 typed columns 列多而稀疏，表扫描宽；引用型属性的 5 个 reference FK 增加了写入分支。
- 坑：GinIndex 用于标量列是可疑写法，照抄前先 EXPLAIN。
- 坑：Product.slug 全局唯一——多店铺复用一个库时，slug 冲突要靠命名空间习惯，不是库约束。

## 6. 抽象基类与翻译表机制

- `SortableModel`（saleor/core/models.py:16-45）：`sort_order` 整数列 db_index；保存时 pk 为空则取 `get_ordering_queryset()` 的 max+1（:31-36），删除时一条 `F("sort_order") - 1` UPDATE 平移后续行（:38-45）——所有带序的 through 表共用这套机制。
- `PublishableModel`（:69-83）：`is_published + published_at` 双列，`is_visible` = 已发布且到时间——上下架与定时上架正交，不是一个状态机的两个态。
- 翻译表范式：每张可译实体表配一张 `(language_code, 实体 FK)` 唯一键的翻译表，如 ProductTranslation 额外给翻译 slug 建 `UniqueConstraint (language_code, slug) = uniq_lang_slug_producttransl`（saleor/product/models.py:288-295）——判断：翻译内容也参与业务唯一性（slug 路由）时，唯一约束必须覆盖翻译行。

## 7. 目录域其余表补记

- Category（saleor/product/models.py:57-91）：MPTT 层级树 + slug 唯一 + trigram GIN（:78-90）+ CategoryTranslation 的翻译 slug 唯一约束（:105-110）。
- CollectionChannelListing（:726-743）：UNIQUE (collection, channel) + PublishableModel——集合也能按渠道上下架，与商品切面同构。
- ProductMedia / VariantMedia（:598-633、:661-670）：商品媒体带 sort_order；`VariantMedia` 是变体↔媒体的显式 through（UNIQUE (variant, media)，:670）——商品图与变体图分离，变体可复用商品图。
- ProductVariant 的 `media` M2M 即经该 through 声明（:368-370）；预购 API 已移除，相关列保留待删（:372 注释「TODO remove after 3.24」）。

## 8. 关键字段速览（改写）

```text
Product：product_type FK CASCADE | name, slug(unique, unicode) | description(JSON) +
  description_plaintext | search_document, search_vector, search_index_dirty(idx) |
  category FK SET_NULL | created_at/updated_at(idx) | weight | default_variant O2O SET_NULL |
  rating | tax_class FK SET_NULL
ProductType：slug(unique) | kind | is_shipping_required / is_digital 等开关 | tax_class FK
ProductVariant：sku(unique, nullable) | name | product FK CASCADE |
  media M2M through VariantMedia | track_inventory(bool) | sort_order
AttributeValue：attribute FK CASCADE | name, slug, value, file_url |
  rich_text(JSON), plain_text, boolean, date_time, numeric(float) |
  reference_product/variant/collection/category/page FK(可空) | sort_order(idx)
ProductChannelListing：UNIQUE(product, channel) | is_published, published_at |
  visible_in_listings | available_for_purchase_at | currency + discounted_price_amount |
  discounted_price_dirty
ProductVariantChannelListing：UNIQUE(variant, channel) | currency |
  price_amount / cost_price_amount / prior_price_amount / discounted_price_amount |
  promotion_rules M2M through VariantChannelListingPromotionRule |
  is_available_for_purchase
```

要点对应 saleor/product/models.py:183-253、:318-353、:362-390、:492-570 与 saleor/attribute/models/base.py:386-441。

## 9. 补充：模型层的方法契约

- `Product.__iter__` 把 variants 拉取缓存到实例属性（saleor/product/models.py:255-258），`get_first_image` 按 type 过滤媒体取第一张（:266-269），`sort_by_attribute_fields` 声明属性排序的可用列（concatenated_values_order / numeric_value / concatenated_values / name，:271-278）——「按属性值排序商品」在变体赋值表上有对应的物化列。
- `ProductChannelListing.is_available_for_purchase`（:355-359）与 `ProductVariantChannelListing.is_sellable`（:564-570）是 Python 侧判定，注释要求与 managers 里的 SQL 判定 `sellable_listing_q` 保持同步——判断：同一业务规则在 ORM 方法与查询表达式双写，是「API 过滤与页面展示必须一致」的守护手段，抄的时候要写单测锁住两边。

- 学：`max_sort_order` 计数列与 F() 平移的组合，让「带序集合」的插入/删除都是常数次 UPDATE。
本篇覆盖 30 张表（目录 17 + 属性 13），逐表清单与「是否精读」标记见[object-map.md](object-map.md) 的「商品目录」「属性」两节。

- 判断：`Product.slug` 全局唯一意味着多店铺共用一个库时 slug 冲突要靠命名习惯而不是库约束；同构的 Category/Collection 也如此。
## 来源

- [1] [oss] saleor/saleor 快照 @ commit `f2f4d44`（经 GitHub tarball 获取，BSD-3-Clause；`路径:行号` 基于该快照根目录）

## 未核实

- GinIndex(price_amount, channel_id) 在真实 PostgreSQL 上的执行计划与收益。
- search_document 的拼接与 tsvector 重建的异步任务实现（模型层只看到 dirty 标记）。
- AttributePage / AttributeCustomerType 绑定表的具体列差异未逐行展开（结构按同构处理）。
