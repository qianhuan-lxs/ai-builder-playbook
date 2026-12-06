# mall 商品子域深读（pms，18 张表）

> 基线：macrozheng/mall 快照（commit `dcaa93b`，经 GitHub tarball 获取）[1]；所有 `路径:行号` 相对快照根目录，行号以快照实际文件为准。Apache-2.0（快照根目录 `LICENSE:1-4`）。

> 本子域每张表的全部字段（列、类型、约束与索引）见 [schema/product.md](schema/product.md)。

## 1. 子域要解决的业务问题

电商商品侧要同时回答四件事：**卖什么**（SPU 详情与 SKU 价格库存）、**怎么描述**（不同类目的规格与参数完全不同）、**怎么定价**（会员价/阶梯价/满减/促销价并存）、**怎么管控**（草稿-审核-上架-调价）。mall 的答案是「SPU 主档 + SKU 明细 + EAV 属性三件套 + 一类促销一张表」，全部落在 MySQL 单库 18 张表里。

## 2. 实体与关系

```mermaid
erDiagram
    pms_product ||--o{ pms_sku_stock : "SPU-SKU 1:N"
    pms_product }o--|| pms_brand : "brand_id"
    pms_product }o--|| pms_product_category : "分类"
    pms_product_category ||--o{ pms_product_category : "parent_id 两级"
    pms_product ||--o{ pms_product_attribute_value : "商品属性值"
    pms_product_attribute ||--o{ pms_product_attribute_value : "属性定义"
    pms_product_attribute }o--|| pms_product_attribute_category : "属性分组"
    pms_product_category ||--o{ pms_product_category_attribute_relation : "类目筛选"
    pms_product_attribute ||--o{ pms_product_category_attribute_relation : ""
    pms_product ||--o{ pms_member_price : "会员价"
    pms_product ||--o{ pms_product_ladder : "阶梯价"
    pms_product ||--o{ pms_product_full_reduction : "满减"
    pms_product }o--|| pms_feight_template : "运费模板"
    pms_product ||--o{ pms_product_operate_log : "调价日志"
    pms_product ||--o{ pms_product_vertify_record : "审核记录"
    pms_album ||--o{ pms_album_pic : "相册图片"
    pms_product ||--o{ pms_comment : "评价"
    pms_comment ||--o{ pms_comment_replay : "评价回复"
```

## 3. 每张表的非显然列、约束与索引

### pms_product（SPU 主档，`document/sql/mall.sql:1085-1129`）

表结构：`id` 自增主键；普通外键 brand_id / product_category_id / feight_template_id / product_attribute_category_id；时间列无（ mall 的 SPU 主档居然没有 create_time/update_time，教学 dump 的硬伤）；其余展开如下：

- `product_sn` varchar(64) NOT NULL「货号」：商家自己的商品编码，无唯一约束。
- `name` varchar(200) NOT NULL 是全表唯一一个业务必填列。
- 状态位六连：`delete_status`、`publish_status`（0 下架/1 上架）、`new_status`（新品）、`recommand_status`（推荐，拼写就是错的）、`verify_status`（0 未审核/1 通过）、`preview_status`（预告商品）——全部 int(1)，注释即枚举，库内无 CHECK（`document/sql/mall.sql:1094-1113`）。
- `sale` int 销量、`stock` int 库存、`low_stock` 预警值：库存与销量在 SPU 上是「合计口径」，真库存扣在 SKU 上（`pms_sku_stock.stock`），SPU 的 stock 是发布时填写的静态值——两处会漂移， mall 靠 SKU 页展示 SKU 库存规避读冲突。
- 价格三档：`price`（基准价）、`promotion_price`（促销价）、`original_price`（市场价，划线价用）。
- `promotion_type` int(1) 枚举「0->没有促销使用原价;1->使用促销价；2->使用会员价；3->使用阶梯价格；4->使用满减价格；5->限时购」+ `promotion_start_time`/`promotion_end_time`/`promotion_per_limit`（限购数）三列组成本次生效促销的「头部信息」（`document/sql/mall.sql:1122-1125`）；规则本体在各自促销表。
- `gift_growth`/`gift_point`/`use_point_limit`：购买赠送成长值/积分、积分抵扣上限——会员增长体系的商品侧入口。
- 富文本两列 `detail_html`、`detail_mobile_html` TEXT：PC 与移动端详情分开存。
- `service_ids` varchar(64)「以逗号分割的产品服务：1->无忧退货；2->快速退款；3->免费包邮」——枚举集合塞进字符串列的又一例。
- `album_pics` varchar(255)「画册图片，连产品图片限制为5张，以逗号分割」（`document/sql/mall.sql:1117`）——相册明明有独立表（pms_album/pms_album_pic），SPU 上又冗余一份逗号串，属于「列表页快速展示」的取舍。
- `brand_name`、`product_category_name` 两个冗余名称列（`document/sql/mall.sql:1126-1127`）。

约束与索引：仅 `PRIMARY KEY (id)`（`document/sql/mall.sql:1128`）。

### pms_sku_stock（SKU，`document/sql/mall.sql:1660-1673`）

表结构：`id` 自增主键、`product_id` 逻辑外键、时间列无。

- `sku_code` varchar(64) NOT NULL：SKU 商家条码，无唯一约束（同码可重复插入）。
- `price` + `promotion_price` 两档：SKU 促销价覆盖 SPU 促销价（「单品促销」按 SKU 进行）。
- `stock`（剩余）、`lock_stock`（锁定）、`low_stock`（预警）：可售库存 = stock - lock_stock，两段式预留见订单深读。
- `sale` int：SKU 级销量。
- `sp_data` varchar(500)：JSON 数组描述规格组合，如 `[{"key":"颜色","value":"黑色"},{"key":"容量","value":"32G"}]`（`document/sql/mall.sql:1671`）。演示数据里 lock_stock 有负数（`document/sql/mall.sql:1678` 的 -24），证明并发下单时先读后写会互相覆盖。
- JSON 样例（已核对，`document/sql/mall.sql` INSERT）：同一 SPU 下不同 SKU 的 sp_data 只是属性值不同（`:1678-1681` 同 product 27 的四个 SKU：黑色/蓝色 x 32G/64G）；华为 P20 金色 16G 的加购快照在订单行里复现为 `product_attr`（`:593`）。规格组合 → SKU 行由商家手工建立，mall 没有「按规格笛卡尔积自动生成 SKU」的表结构支撑（判断：生成逻辑在 service 层或由运营手动完成，未核对）。

约束与索引：仅主键（`document/sql/mall.sql:1672`）。

### pms_brand（`document/sql/mall.sql:887-900`）

- `first_letter` varchar(8)：品牌首字母，做按字母导航。
- `factory_status`「是否为品牌制造商」：品牌与制造商是两个身份位。
- `product_count`、`product_comment_count` 冗余计数列。
- `brand_story` TEXT 品牌故事长文。

### pms_product_category（两级分类树，`document/sql/mall.sql:1428-1442`）

- `parent_id`「上机分类的编号：0表示一级分类」（注释原文，含错别字，`document/sql/mall.sql:1430`）+ `level`「0->1级；1->2级」：parent_id 与 level 冗余表达同一层级信息，写入时要同时维护。
- `product_count` 冗余商品数、`nav_status` 是否显示在导航栏、`show_status`、`sort`、`icon`、`keywords`、`description`。
- 层级只有两级（level 枚举写死），不是通用树—— mall 把树深度编码进业务假设。

### pms_product_attribute 三件套

- `pms_product_attribute`（`document/sql/mall.sql:1177-1191`）：`product_attribute_category_id` 挂分组；`type`「0->规格；1->参数」把「决定 SKU 的属性」和「纯展示属性」同表分流；`select_type`（0 唯一/1 单选/2 多选）、`input_type`（0 手工录入/1 列表选取）、`input_list` varchar(255) 逗号分隔可选值；`sort` 注释「最高的可以单独上传图片」——排序值兼任 UI 开关，语义过载的样本；`filter_type`（筛选样式）、`search_type`（0 不检索/1 关键字/2 范围）、`related_status`（相同属性商品是否关联）、`hand_add_status`（是否支持手动新增）。
- 演示数据直观展示 type 的分流：「尺寸（可选值 M,X,XL…）」「颜色（黑色,红色,白色,粉色）」是 type=0 规格（`document/sql/mall.sql:1196-1197`），排序 0 与 100（颜色排最后 = sort 最高 = 可上传图片）；「上市年份」「适用人群」「屏幕尺寸」「CPU型号」等是 type=1 参数（`:1198-1248`）——同一张表存住了服装与 3C 两种完全不同的属性形态。
- `pms_product_attribute_category`（`document/sql/mall.sql:1254-1260`）：按业务类目分组（如「手机数码-手机通讯」），`attribute_count`/`param_count` 冗余计数；SPU 上的 `product_attribute_category_id` 指向它，商品只继承一个属性组。演示行「服装-T恤」attribute_count=2、param_count=5（`:1265`），计数与该组下属性行数对应。
- `pms_product_attribute_value`（`document/sql/mall.sql:1282-1288`）：四列 EAV 值表（id、product_id、product_attribute_id、value）；value 列注释「参数单值，规格有多个时以逗号隔开」——单列混装标量与列表。
- `pms_product_category_attribute_relation`（`document/sql/mall.sql:1492-1497`）：表注释「产品的分类和属性的关系表，用于设置分类筛选条件（只支持一级分类）」。

### 分类树演示数据（`document/sql/mall.sql` INSERT，已核对）

一级分类 parent_id=0：服装、手机数码、家用电器、家具家装、汽车用品、电脑办公（`:1447-1452,1483`）；二级分类挂在对应父下（如服装下的外套/T恤/休闲裤，`:1452-1456`；手机数码下的手机通讯，`:1459`）。SPU 引用的是二级分类（如华为 P20 挂「手机通讯」id=19，`:1152`）——「商品挂叶子节点」是这套两级树的隐含约定（判断）。

### 定价三表

- `pms_member_price`（`document/sql/mall.sql:988-995`）：product_id + member_level_id + member_price + 冗余 member_level_name。「每等级每商品一行」。
- `pms_product_ladder`（`document/sql/mall.sql:1564-1571`）：count（满足数量）+ discount（折扣）+ price（折后价）。
- `pms_product_full_reduction`（`document/sql/mall.sql:1512-1518`）：full_price + reduce_price；表注释「只针对同商品」——跨商品满减不在商品子域。

### 其余

- `pms_feight_template`（`document/sql/mall.sql:968-978`）：charge_type（0 按重量/1 按件数）+ first_weight/first_fee/continue_weight/continme_fee（列名拼写错误 feight、continme）+ dest（目的地省市）。运费模板与商品是一对一引用（SPU 的 feight_template_id）。
- `pms_album`/`pms_album_pic`（`document/sql/mall.sql:854-876`）：相册 + 相册图片，album_pic 挂 album_id；pic_count 冗余计数。
- `pms_brand`（`document/sql/mall.sql:887-900`）：first_letter 支持按首字母导航；factory_status「是否为品牌制造商」区分品牌与厂商两个身份；product_count/product_comment_count 双计数冗余；brand_story TEXT 品牌故事长文。
- `pms_comment`/`pms_comment_replay`（`document/sql/mall.sql:922-957`）：评价快照 member_nick_name、product_name、product_attribute（购买时属性）、star 0-5、member_ip、pics 逗号分隔；回复表挂 comment_id。演示数据里评价与商品一样大量 delete_status 软删（判断：与商品同套路）。
- `pms_product_operate_log`（`document/sql/mall.sql:1616-1629`）：price_old/new、sale_price_old/new、gift_point_old/new、use_point_limit_old/new 成对记录调价前后值 + operate_man——「审计列成对出现」的调价日志结构。
- `pms_product_vertify_record`（`document/sql/mall.sql:1640-1648`）：vertify_man + status + detail 反馈详情；演示行「验证通过」（`:1653`）。

## 4. 状态机与不变量

商品没有单列状态机，而是**状态位组合**：`verify_status`（审核）x `publish_status`（上下架）x `delete_status`（软删）。流转的保证在 mall-admin 的 service 层（更新用 MBG 生成的 `updateByPrimaryKeySelective`，逐位更新），数据库无触发器无 CHECK，不变量「已上架必先审核通过」完全靠界面流程约束。审核动作写 `pms_product_vertify_record`、调价写 `pms_product_operate_log`，与主档更新在不同语句里，无事务边界证据（未读到事务注解代码，见「未核实」）。

判断：教学项目把「状态机」退化成「状态位 + 前端按钮」，真实系统至少要在 service 层用一条 `UPDATE ... WHERE verify_status=1` 的条件更新守住「未审核不可上架」。

## 5. 典型查询与支撑索引

- **加购页一次取 SPU + 规格 + SKU**：`getCartProduct` 三表 LEFT JOIN，`pa.type = 0` 只取规格，按 `pa.sort desc` 排序（`mall-portal/src/main/resources/dao/PortalProductDao.xml:20-44`）。支撑它的物理索引只有三张表的主键——join 驱动靠 `p.id = #{id}` 主键定位，规模小没事，SKU 表大了以后 `pms_sku_stock(product_id)` 必须建。
- **下单促销计算一次取齐四类规则**：`getPromotionProductList` 四表 LEFT JOIN（product + sku_stock + ladder + full_reduction），`p.id IN (...)` 批量（`mall-portal/src/main/resources/dao/PortalProductDao.xml:45-74`）。把定价需要的全部原料一次拉回内存计算，是 mall 促销引擎的输入契约（mall-portal 的 PromotionService 按行计算，本文未逐行核对该服务，见「未核实」）。
- **首页/分类商品列表**：前台按 `publish_status=1 + delete_status=0 + 分类/品牌` 过滤 + `sort` 排序分页（判断，走 MBG Example）；所有筛选列无索引，靠商品表小（演示 45 行）硬扛，真实规模必须 `(product_category_id, publish_status, delete_status)` 类组合索引。
- **商品详情聚合**：SPU 主键点查后，属性值、SKU、评价、促销规则各自按 product_id 拉取——「以 SPU id 为根的一对多放射状读模型」，这也是它到处冗余 product_id 的原因。
- **MBG Example 模式**：mall-mbg 为每张表生成 `*Example` 条件类与 `selectByExample`（模块说明见 `README.md:56`），所有后台列表查询都是「Java 拼条件 → 动态 SQL」，没有 XML 手写查询——检索效率取决于调用方有没有给筛选列建索引，而 DDL 一个都没建。

## 6. 取舍与坑

1. **该学的**：SPU/SKU 分离 + sp_data JSON 描述规格组合；属性三件套把「规格」与「参数」同表分流；定价一类一表、规则列即业务语义；调价/审核用成对列审计。
2. **不该照搬的**：全子域零二级索引（按 brand/category/status 的任何筛选都是全表扫）；SPU 冗余 brand_name/category_name 且无同步机制证据；`album_pics` 逗号串与相册表双份真相；`feight_template` 列名拼写错误进了 DDL；时间列缺失——生产商品主档必须有 create/update 时间与版本号。
3. **规模边界**：这套「每类促销一张窄表 + 一次 JOIN 拉齐」在万级 SKU 内可用；到十万级 SKU、促销叠加时，促销计算要外移（内存规则引擎或独立促销服务），`promotion_type` 单选枚举会第一个不够用。
4. **SKU 价格的两层覆盖关系**：SPU 的 `promotion_price`（如华为 P20 的 3659.00，`document/sql/mall.sql:1152`）与 SKU 的 `promotion_price` 并存，加购页取的是 SKU 价（`PortalProductDao.xml:35` 的 `ps.promotion_price sku_promotion_price`）；「单品促销」按 SKU 生效，「满减/阶梯」按 SPU 汇总金额生效——两层价格语义不要混。
5. **演示数据里的状态位实际取值**（`document/sql/mall.sql` INSERT，已核对）：多数演示商品 delete_status=1（已删除）但仍保留行，说明软删只是标记位、数据不物理清除（`:1134-1148`）；publish_status 与 verify_status 在演示数据中出现过「未审核却上架」的组合（判断：如 id=7-14 一批开衫行，delete_status=1 但 publish_status 交替 0/1，`:1140-1148`），印证状态位之间没有库内或代码级强约束。
6. **检索的外移边界**：`keywords` varchar(255) 存在 SPU 上（`document/sql/mall.sql:1115`），但商品搜索不靠 MySQL LIKE——mall-search 模块把商品导入 Elasticsearch（`README.md:59`）。属性定义表的 `search_type` 元数据（`:1186`）是给搜索/筛选用的「哪些属性可检索」声明。这个「MySQL 管交易台账、ES 管检索」的分工是电商库的标准切法。

## 来源

1. [oss] macrozheng/mall 快照（commit 由任务给定），Apache License 2.0（快照根目录 `LICENSE:1-4`）。快照经 GitHub tarball 获取。行号对应快照实际文件内容。

## 未核实

- mall-portal 的促销计算服务（PromotionService/价格计算）与 mall-admin 商品审核的 service 代码未逐行阅读，「审核-上架先后无约束」「调价无事务边界」为推断，标注为判断。
- pms_comment_replay、pms_album_pic 的完整列清单未逐列核对（只读到建表头几列）。
- MBG 生成的 Example 查询细节以模块说明为据，未逐文件打开核对。

### 最小索引集（生产化建议，全部为判断）

- `pms_product(product_category_id, publish_status, delete_status)`、`(brand_id)`；`pms_sku_stock(product_id)` 唯一、`sku_code` 唯一。
- `pms_product_attribute_value(product_id)`、`(product_attribute_id)`；定价三表 `(product_id)`。
- SPU 主档补 `create_time`/`update_time` 与乐观锁版本列——现状两列皆无，无法安全并发编辑（`document/sql/mall.sql:1085-1129` 全列已核对，无时间列）。

- pms_brand 演示行（品牌名/首字母取值）未逐行核对，仅核对建表列。
- 「商品挂叶子分类」为判断：schema 层无强制（product.product_category_id 可指向任意层级，演示数据均指二级）。
- 相册表与 SPU `album_pics` 的同步关系未在代码中核对。
- pms_feight_template 的目的地模型（dest varchar 单列存省市）无法表达分区分段运费，照搬要拆成「模板-区域-费用」三表（`document/sql/mall.sql:976` 列注释为据，结论为判断）。
- 本深读未包含 mall-admin 商品模块的 service 层（PmsProductServiceImpl 等），上架/审核的状态守卫以 schema 与 portal 侧证据为准。

- 阶梯价与满减在演示数据里存在 `full_price`/`reduce_price` 为 0 的占位行（`document/sql/mall.sql:1534` 起），是运营未配置完的中间态还是无效数据，未核实。
