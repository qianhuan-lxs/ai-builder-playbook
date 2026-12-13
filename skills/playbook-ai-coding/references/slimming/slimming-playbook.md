# 瘦身手法目录：按症状对症下药

**解决什么问题**：已经确认代码臃肿，要知道每种症状对应的删法与合并法、Go / TypeScript / Java 各自怎么动手、怎么验证删得安全、什么时候不该动。「为什么不该抽象、在什么规模停止抽象」的论证见 `references/slimming/over-engineering.md`。

**何时读**：体检与定位完成后准备动手时；评审里要为「为什么敢删」找证据时；清理 AI 生成的代码时。

**贯穿示例**：墨水台的 `backend/internal/app/task_service.go`（约 600 行 Go service）与 `web/src/pages/DraftEditor/index.tsx`（约 700 行 React 组件），第六节各减一遍。示例代码均为示意。

## 一、减法的优先原则

1. **先删，后改**。动任何一段臃肿代码前，先把死代码、冗余校验、桩引用清掉，再在更小的基线上做判断——pstack 把它写成时序规则：删除排在构建之前 [4]。
2. **先内联，再谈抽象**。只有一个实现的接口、只有一个调用者的包装器，先内联掉；剩下的真实重复才轮到提炼。理由是认知负载：间接层让读者多付一次「找真逻辑」的成本 [2]；pstack 的读者负载标尺直接给出可折叠清单——单调用者包装器、没有第二实现的适配器、纯转发方法 [6]。
3. **重复比错误的抽象便宜**。Sandi Metz 的原话是「duplication is far cheaper than the wrong abstraction」；抽象错了的代价是间接层加条件分支双份叠加，最快的路是回到具体 [1]。
4. **删之前先问「它防过什么事故」**。查过 git 历史和部署配置再删；这个栅栏原则的完整论证见 `references/slimming/over-engineering.md`。
5. **最小 diff，决策归一**。同一个决定不要写在几个地方，收到单一出处再传标志位 [5]；顺手改与清理分开，让每个 diff 只讲一件事。
6. **删了也能回来**。git 是回收站，删除不需要留注释坟场；真正的风险不是「删了找不回代码」，而是「删了没人发现坏了」——所以验证比挽留重要（判断）。
7. **为读的人删，不为行数删**。pstack 给的验收标尺是：新读者能不能在 30 秒内回答「X 从哪来、什么能改它」；不能，就砍层、砍状态 [6]。行数是副产品，不是目标（判断）。

## 二、症状 → 手法速查表

| 症状 | 典型信号 | 首选手法 | 小节 |
| --- | --- | --- | --- |
| 文件过长 | 500+ 行、打开后找不到东西 | 先删死代码与重复，再按意图断层拆 | 3.1 |
| 函数过长 | 一屏放不下、注释当分段 | 删死分支 → 查表化 → 剩余才拆 | 3.2 |
| 重复代码 | 修一个 bug 要同步改多处 | 分辨重复种类，只归一「同一知识」 | 3.3 |
| 死代码与未用导出 | 工具报告没人调用 | 工具报告 + 入口排查 + 删除 | 3.4 |
| 没人用的配置项与分支 | 配置项没人改过、开关过窗 | git 考古后退回常量、删死分支 | 3.5 |
| 多余的间接层 | 透传方法、单实现接口 | 自下而上内联 | 3.6 |
| 防御性代码与冗余注释 | 内部函数二次判空、注释复述代码 | 只留边界防御，注释换编码 | 3.7 |
| 类型与泛型过重 | 条件类型嵌套、单点泛型 | 退回具体类型 | 3.8 |
| 依赖膨胀 | 同能力多库并存、依赖只涨 | 先删用它的代码再移除依赖 | 3.9 |
| 测试代码臃肿 | 测试比实现长、setup 复制 20 行 | 共享 setup、删测实现的用例 | 3.10 |
| 文档臃肿 | 文档复述代码、规则写三遍 | 删复述、规则变检查 | 3.11 |

## 三、手法明细

### 3.1 文件过长

- **适用信号**：单文件 500 行以上；打开后定位一个函数要滚动很久；它常驻 git status。
- **做法**：顺序是删 → 合 → 拆，不是直接拆。先删死代码与死导出（3.4），再合并重复块（3.3），剩下的才按「意图断层」拆——两段目的不同的边界处下刀，不是匀分。拆出的单元优先级：hook / 私有类型 > 子组件 / 内部类 > 工具函数；与原文件同目录，名字说意图（`useAutosave.ts`，不是 `utils3.ts`）。度量口径见 `references/slimming/measure-and-budgets.md` 2.1。
- **风险与验证**：拆分会扩大 import 面，跑类型检查 + 全量测试；行为不变、纯移动，diff 里不应出现逻辑改动。
- **三语言**：Go 同包多文件（先按职责分文件，再谈分包，避免为拆而拆出新包）；TypeScript 组件抽 hook、面板抽子组件、常量抽模块；Java 先看字段的分组（数据泥团）定拆类边界，再拆文件。
- **何时不该用**：文件长但每段有清晰分区、导航容易——行数本身不是罪，找不到东西才是（判断）。为压行数拆出一堆单函数文件，反而增加跳转成本。

### 3.2 函数过长

- **适用信号**：一屏放不下；用注释当分段；嵌套三层以上；gocyclo / gocognit / ESLint complexity 超预算（命令见 `references/slimming/measure-and-budgets.md` 2.2）。
- **做法**：删优先于拆。第一步找死分支与防御代码（3.7）；第二步找可查表的分支——if-else 链换成 map 查表常常直接砍掉一半复杂度，且不引入任何新类型；第三步才是拆。拆分的手法（意图断层处下刀、每步一提交）见上文 3.1 与第四节验证清单；动手的触发时机（五种重构工作流）见 `references/workflow/refactoring-and-anti-bloat.md`。

  ```go
  // 之前：分支选行为，圈复杂度随状态数线性涨（示例）
  func nextAction(s Status, paid bool) Action {
      if s == StatusDraft && paid { return ActionSubmit }
      if s == StatusDraft && !paid { return ActionPay }
      if s == StatusSubmitted { return ActionReview }
      return ActionNone
  }

  // 之后：查表；加状态只加一行表项（示例）
  var nextByStatus = map[Status]Action{
      StatusDraft:     ActionPay,
      StatusSubmitted: ActionReview,
      StatusPaid:      ActionSubmit,
  }
  ```

  判断：分支只在选值时用查表；分支体各是一段不同逻辑时，表里存函数值，但仍是一张表。
- **风险与验证**：拆分是行为保持操作，靠特征测试兜底；复杂度工具复跑，确认数字真的下降。
- **三语言**：Go 用早返回收缩主路径——先判错误返回，正常路径不缩进（判断，惯用法）；TypeScript 同样早返回，分支取值用查表对象；Java 长参数列表先参数对象化，往往顺带消掉一半分支。
- **何时不该用**：线性流水（一段数据转换管道）虽然长但名字自解释，硬拆会把一条流切成碎片。

### 3.3 重复代码

- **适用信号**：jscpd / PMD CPD 报出重复块（命令见 `references/slimming/measure-and-budgets.md` 2.3）[17]；修一个 bug 要同步改多处。
- **做法**：第一步不是抽象，是分辨重复的种类。并行重复——同一份知识的多份拷贝，改一处会漏其余，要归一；偶然重复——两段代码现在长得像，但变化轴不同，保留，不合并 [1]。归一的手段按代价从低到高：提常量 / 查表 → 提函数 → 提模块。已经抽象错了的，最快路径是先内联回各调用点再重新提炼 [1]。

  ```ts
  // 并行重复：同一份「合法状态迁移」知识出现在两处 → 归一（示例）
  // draft-editor 里：if (status === "draft") allowEdit = true
  // task-list 里：  if (status === "draft") allowEdit = true
  const EDITABLE = new Set(["draft"]);
  const isEditable = (status: Status) => EDITABLE.has(status);

  // 偶然重复：自动保存防抖 800ms、AI 面板输入防抖 800ms → 各留各的（示例）
  // 变化轴不同：保存节奏跟编辑行为走，输入节奏跟接口限流走；
  // 提成一个带参数的通用 useDebounce 反而是过早抽象（判断）
  ```
- **风险与验证**：合并前确认两处行为真的一致（特征测试）；jscpd 复跑重复率下降且测试全绿。
- **三语言**：Go 查表 map 优先于接口；TypeScript 提纯函数或 hook（两个真实调用点是底线）；Java 先提私有方法归一，再考虑组合，慎用继承。
- **何时不该用**：为消除表面重复造出带布尔开关参数的「万能函数」——那是用间接层换重复，更贵（判断）。

### 3.4 死代码与未用导出

- **适用信号**：knip / deadcode / staticcheck 报告没人调用的函数、文件、依赖；「以后会用」的注释段。
- **做法**：工具报告 → 人工排查入口 → 删除。Go：deadcode 从 main 出发建调用图报告不可达函数，`-test` 把测试入口算作活代码 [11]；staticcheck 的 unused 管未导出标识符，默认把导出标识符视为已用 [12]。TypeScript：knip 报未用文件 / 导出 / 依赖 [10]；ESLint 的 no-unused-vars 只覆盖局部与参数 [13]。Java：PMD 的 UnusedPrivateMethod 等规则覆盖私有成员 [14]，全程序级的死导出没有权威工具（判断）。
- **风险与验证**：删除后全量构建 + 测试 + 类型检查；反射、动态注册、约定路由、部署侧配置逐项排查；公开库的导出不能按本仓库引用判定死活（判断）。
- **三语言**：Go `deadcode -test ./...` 为空后再动手；TypeScript 以 knip 报告为清单、以 grep 计数为佐证；Java 从私有成员开始，公开成员走「标注废弃、观察一个周期、再删」。
- **何时不该用**：刚发布、外部集成方可能正在接入的导出；先废弃标注再删（判断）。

### 3.5 没人用的配置项与分支

- **适用信号**：配置项自引入以来没人改过；特性开关过了发版窗口；「以防万一」的兼容分支。
- **做法**：git 考古回答「它为什么在、防过什么事故」；理由已失效 → 删配置项、删死分支，退回常量。证据要覆盖仓库之外：部署环境的配置文件、运维脚本、其他环境——配置经常活在仓库外面，这是最容易被漏的证据源（判断）。
- **风险与验证**：全库 grep 配置键名 + 检查部署侧；删后跑全量测试与启动冒烟。
- **三语言**：Go 退回包级常量或查表 map；TypeScript 把环境变量砍到 `.env` 里真实存在的键；Java `@ConfigurationProperties` 的字段逐个对照各环境配置文件。
- **何时不该用**：合同或协议钉死的可变点（SLA 明说可调的阈值）——那不是推测，是需求。

### 3.6 多余的间接层

- **适用信号**：方法体只有一行转发的透传；只有一个实现的接口；handler → service → repo 同名方法链；读一个功能要跳四个以上文件。
- **做法**：pstack 的可折叠清单——单调用者的包装器、没有第二实现的适配器、纯转发方法，全部内联 [6]；内联自下而上：先让调用方直指实现，再删壳。单实现接口退回到直接调用或函数参数。为什么该删的完整论证（YAGNI、单实现接口没有隔离任何变化）见 `references/slimming/over-engineering.md`，本篇只给做法。

  ```go
  // 之前：三层同名转发，读一个功能跳三个文件（示例）
  type TaskValidator interface{ Validate(t Task) error }
  func (s *taskService) Submit(t Task) error { return s.validator.Validate(t) }
  func (v *defaultValidator) Validate(t Task) error { return validate(t) }

  // 之后：调用方直指实现，接口与包装一并消失（示例）
  func (s *taskService) Submit(t Task) error {
      if err := validateTaskInput(t); err != nil { return err }
      // ... 真实的编排职责
  }
  ```
- **风险与验证**：内联后跑全量测试；导出面收缩后用 deadcode / knip 复查残留空壳；为测试替身保留的接口要把定义挪到测试侧，不留在生产代码（判断）。
- **三语言**：Go 接口由使用方定义（隐式满足），单实现时直接函数调用；TypeScript 用函数类型替代单实现接口；Java 先内联成具体类，测试用 lambda 或现成 mock 库替身（判断）。
- **何时不该用**：已有第二个真实实现或外部调用方背书的接口；跨进程 / 跨模块的稳定合同。

### 3.7 防御性代码与冗余注释

- **适用信号**：内部函数对参数二次判空；catch 后只 log 不处理；注释复述下一行代码；「do not remove」类约束注释成片。
- **做法**：防御只留在系统边界——HTTP 入参、外部响应、反序列化、并发交界；内部调用信任类型系统。注释按 pstack 的口径处理：解释 workaround 的注释，把 workaround 修掉、注释一起删；确实改不了的外部约束才留注释，并优先寻找更强的编码形式（lint、类型）[7]。
- **风险与验证**：删防御分支前确认调用面——边界上的保留；注释逐条人工判断，不要一键全删。
- **三语言**：Go 不写「只为包一层 log」的透传函数，错误要么处理要么上抛；TypeScript 用类型收窄替代运行时断言，边界处保留校验；Java 内部方法用非空约定替代手写判空，边界照常校验（判断）。
- **何时不该用**：公共 API、反序列化边界、用户输入路径——防御在那里是职责，不是赘余。

### 3.8 类型与泛型用得过重

- **适用信号**：类型参数两层以上；为单一调用点造 Builder / 工厂；TypeScript 条件类型嵌套只为了推导一个字段。
- **做法**：从具体类型开始，第二个真实实例出现才泛型化；TypeScript 的复杂条件类型能写但不该读，用重载或简单联合类型替代；删除「以防万一」的类型参数与约束。
- **风险与验证**：删泛型后类型检查全绿；库的公共签名变化是破坏性改动，先确认没有外部调用方。
- **三语言**：Go 泛型留给真实的类型安全收益（容器、工具函数），业务代码优先具体类型与小接口；TypeScript 默认具体类型，泛型出现在有多个真实实例的数据结构上；Java 业务代码少写自定义泛型方法，集合泛型够用（判断）。
- **何时不该用**：通用库、工具函数包——那里本来就该有多类型实例。

### 3.9 依赖膨胀

- **适用信号**：knip 报未用依赖；同一能力多个库并存（两个日期库、两套图标）；直接依赖数只涨不跌。
- **做法**：先删用它的代码（3.4），再从清单移除依赖；替换重型依赖前先量化实际使用面——只用了一个函数就不值得整库依赖（判断）。传递依赖由包管理器管，只审直接清单。
- **风险与验证**：移除后全量构建 + 冒烟；Java 侧 `mvn dependency:analyze` 的「声明了未用」是主要线索，注意字节码级分析会误报反射加载的依赖，豁免要显式 [15]。
- **三语言**：Go 逐条 `go mod why -m` 确认引用路径 [16]；TypeScript 对照 knip 报告清理 package.json；Java 对照 dependency:analyze 清理 POM。
- **何时不该用**：框架运行时要求的依赖（插件注入器、编译器插件）；需要配合升级才能删的依赖，单独批次处理。

### 3.10 测试代码臃肿

- **适用信号**：测试比实现还长；每个用例复制 20 行 setup；快照大面积「更新」；给私有函数写测试。
- **做法**：共享 setup 提 helper——测试内的重复比生产代码更可容忍，但同构用例该参数化（判断）；删「测实现细节」的用例（mock 内部调用顺序、断言私有状态）；表驱动化同构用例。
- **风险与验证**：删用例逐条给理由（过时 / 重复 / 测实现），在 PR 里可审计；覆盖率不升不降——覆盖率是约束不是目标（判断）。
- **三语言**：Go 表驱动测试；TypeScript 用例参数化（`it.each` 一类）；Java 参数化测试。
- **何时不该用**：特征测试（记录现状行为的用例）即使冗长也保留，它们是重构的安全网。

### 3.11 文档臃肿

- **适用信号**：文档复述代码；同一规则出现在三处；过期的教程比活文档还多。
- **做法**：按 pstack 的 no-prose 口径——删掉复述代码、类型、脚本行为的段落；能机器检查的规则转成 lint 或测试；剩下的散文要证明自己的价值，否则删 [9]。先删后写，一个主题一个文件。
- **风险与验证**：删前确认没有外部链接指向该文档（重要入口可以留占位重定向，判断）；README 只留定位、能力概览与入口。
- **三语言**：通用，无语言差异。
- **何时不该用**：操作手册、事故复盘、安全边界说明——删错的代价高，宁可整理不可删除（判断）。

### 3.12 三语言速查

同一个手法在三种语言里的惯用落点（判断，汇总自上文）：

| 手法 | Go | TypeScript / React | Java |
| --- | --- | --- | --- |
| 删死代码 | `deadcode -test` + staticcheck unused | knip 清单 + grep 计数 | PMD Unused* 从私有成员起步 |
| 归一重复 | 查表 map、提包级函数 | 提纯函数或 hook（两个调用点起） | 提私有方法，组合优先于继承 |
| 内联间接层 | 接口由使用方定义，单实现直接调用 | 函数类型替代单实现接口 | 内联成具体类，测试用 lambda 替身 |
| 查表替代分支 | `map[Key]Value` / `map[Key]func` | 对象字面量查表 | `Map` + 枚举，慎用多态层级 |
| 删死配置 | 退回包级常量 | 环境变量砍到 `.env` 真实存在的键 | 对照各环境配置清理字段 |
| 收缩防御 | 错误要么处理要么上抛 | 类型收窄替代运行时断言 | 非空约定替代手写判空 |
| 测试瘦身 | 表驱动测试 | 用例参数化（`it.each` 一类） | 参数化测试 |

## 四、动手前后的验证清单

每个手法动手前后各过一遍（判断，汇总自上文各节的验证项）：

1. **动手前**：目标符号有行为基线吗（特征测试或既有用例）？删除的每一条都回答了「谁证明没人用」吗（工具报告 + 反射 / 约定入口 / 部署配置排查）？
2. **动手时**：一个提交一个手法；diff 里只有删除、移动与归一，没有夹带的行为变更。
3. **动手后**：全量构建 + 测试 + 类型检查；对应度量工具复跑——deadcode / knip 应清零或下降，jscpd 重复率应下降，复杂度工具应下降；度量没有变化的批次，问自己这批删了什么。
4. **收尾**：把预算与基线的更新放进单独提交（见 `references/slimming/measure-and-budgets.md` 4.2）；删除项在提交信息里列出，方便将来考古。

## 五、AI 生成代码的臃肿模式（清单）

只列模式与对策；「能不能合入」的评审流程与守护测试的写法见 `references/workflow/reviewing-ai-code.md`。

| 模式 | 长什么样 | 对策 |
| --- | --- | --- |
| 预防性抽象 | 只有一个实现的接口、空壳基类、没人发布事件的事件总线 | 按 3.6 内联 |
| 防御性包装 | 透传函数、只 log 的 catch、对自家 state 的二次判空 | 按 3.7 删，只留边界 |
| 注释 slop | 复述代码的行注释、「This function ...」文档头、三段式概述 | 按 no-comments 口径删或编码 [7] |
| 文案 slop | commit 与文档里的套话：夸赞式开头、"not just X, but Y"、修饰性的 -ing 尾句 | 按 unslop 清单逐条砍 [8] |
| 幻想扩展点 | 没人改的配置项、预留字段、只有内置实现者的插件注册器 | 按 3.5 删 |
| 死导出与示例函数 | export 了没人 import 的函数；`demo` / `example` 命名的辅助 | 按 3.4 删 |
| 重复造轮子 | 内联实现了标准库或仓库已有 util 的功能 | 先搜再删，指向既有实现 |
| 过细拆分 | 一个三行函数一个文件，跳转成本爆炸 | 按 3.6 合并 |
| 类型体操 | 复杂条件类型只服务于一个字段 | 按 3.8 退回具体类型 |

判断：AI 代码的臃肿不是随机噪声，是模式化的——同一类模型反复产出同一类赘余。所以这张表值得变成评审 checklist 甚至 lint 规则，而不是每次靠人眼重新发现。

## 六、贯穿示例：墨水台两文件各减一遍

### 5.1 Go：backend/internal/app/task_service.go（601 行）

骨架问题：`SubmitTask` 41 行，内含 3 处重复校验与开关分支嵌套；`TaskValidator` 接口只有 `defaultValidator` 一个实现；service 有 6 个方法对 repo 同名透传。

| 步 | 手法 | 删 / 改了什么 | 验证 |
| --- | --- | --- | --- |
| 0 | 补特征测试（做法见 `references/workflow/refactoring-and-anti-bloat.md` 第 2 节） | 对提交 / 驳回 / 取消三条路径记录现状行为 | `go test ./internal/app` 绿 |
| 1 | 删死抽象（3.4 / 3.6） | `TaskValidator` 接口内联进唯一实现 | `deadcode ./...` 无报告 |
| 2 | 删透传层（3.6） | 6 个同名透传方法：3 个调用方直指 repo，3 个有真实编排职责的保留 | 全量测试 |
| 3 | 归一重复（3.3） | 3 处参数校验合成 `validateTaskInput(task)` 纯函数，不建新接口 | 表驱动用例覆盖原 3 条路径 |
| 4 | 查表替代分支（3.2） | `SubmitTask` 的状态开关分支换成 `map[Status]transition` | 特征测试仍绿 |
| 5 | 删死配置（3.5） | 没人改过的 `config.MaxRetryDays` 退回常量 | 构建冒烟 |

前后对比（示例）：

| 指标 | 前 | 后 |
| --- | --- | --- |
| 文件数 | 1（601 行） | 2（task_service.go 386 行 + task_validate.go 74 行） |
| 总行数 | 601 | 460 |
| 最长函数 | 41 行 / 圈复杂度 14 | 22 行 / 圈复杂度 7 |
| 接口数 | 1（单实现，已删） | 0 |
| service 透传方法 | 6 | 0（3 个内联、3 个保留真实编排） |

### 5.2 TypeScript：web/src/pages/DraftEditor/index.tsx（703 行）

组件把编辑器、自动保存、版本历史、AI 助手面板、导出与分享全写在一起，另有 4 个没人调用的导出函数。

| 步 | 手法 | 删 / 改了什么 | 验证 |
| --- | --- | --- | --- |
| 1 | 删死导出（3.4） | `buildExportPayload` 等 4 个导出（knip 报告 + grep 无引用）；连带移除只为它们安装的 `xlsx` 依赖（3.9） | `npx knip` 清零；构建通过 |
| 2 | 删冗余防御（3.7） | 组件内对自身 state 的二次判空与非空断言；API 响应边界的校验保留 | 类型检查 + 现有测试 |
| 3 | 归一重复（3.3） | 自动保存与版本历史各一份防抖保存逻辑 → `useDebouncedSave`（一个 hook，两个真实调用点） | 保存路径冒烟 |
| 4 | 拆文件（3.1） | `index.tsx` 保留页面骨架（约 210 行）；`useAutosave` / `useVersionHistory` 两个 hook；`AiAssistantPanel` 子组件 | 全量测试 + 浏览器冒烟 |

前后对比（示例）：

| 指标 | 前 | 后 |
| --- | --- | --- |
| 文件数 | 1（703 行） | 5（骨架 210 + 两个 hook 约 110 × 2 + AI 面板约 130 + 常量 40） |
| 总行数 | 703 | 600 |
| 组件函数体 | 210 行 / 圈复杂度 45 | 95 行 / 圈复杂度 18 |
| 死导出 | 4 | 0 |
| 直接依赖 | 31（含 xlsx） | 30 |

注意总行数没有暴跌：瘦身的收益主要在「职责单一、死代码归零、复杂度减半」，不是行数表演。行数下降最多的是删（步骤 1、2）；拆分反而让总行数略微回升——import 与样板是拆分的真实成本。别为行数好看的拆分买单（判断）。

## 七、何时不该瘦身

- **行为没有基线时不动手**：先补特征测试（做法见 `references/workflow/refactoring-and-anti-bloat.md` 第 2 节），否则分不清「删坏了」和「原来就坏」。
- **稳定区不动**：技术债的利息只在触碰代码时支付 [3]；热点之外的顺手清理是负收益——改坏了也没人发现。
- **与行为变更同批不做**：先功能后清理，一个提交一个意图（判断）。
- **公开合同面的「未用」不是未用**：库的导出、协议字段先废弃观察，再删（判断）。
- **预算未立时先量再删**：没有基线数字，删了多少都无法证明，见 `references/slimming/measure-and-budgets.md`。

## 来源

- [1] [doc] Sandi Metz，《The Wrong Abstraction》，https://www.sandimetz.com/blog/2016/1/20/the-wrong-abstraction （「duplication is far cheaper than the wrong abstraction」；错误抽象的应对是回到具体、按调用方裁剪、再重新提炼，核对于 2026-12）
- [2] [book] John Ousterhout，《A Philosophy of Software Design》，Yaknyam Press，第 2 版 2021（复杂度 = 让软件更难理解与修改的结构性因素；认知负载与改动放大）
- [3] [doc] Martin Fowler，《TechnicalDebt》，https://martinfowler.com/bliki/TechnicalDebt.html （利息只在触碰代码时支付；混乱但稳定的区域可以放着）
- [4] [oss] cursor/plugins（pstack），MIT，commit `a19705b938ad`，`pstack/skills/principle-subtract-before-you-add/SKILL.md`（删除排在构建之前；先清死代码、冗余校验、桩引用；为观察到的用法设计，不为推测的边界）
- [5] [oss] cursor/plugins（pstack），MIT，commit `a19705b938ad`，`pstack/skills/principle-laziness-protocol/SKILL.md`（最小 diff；同一决定归一到单一出处）
- [6] [oss] cursor/plugins（pstack），MIT，commit `a19705b938ad`，`pstack/skills/principle-minimize-reader-load/SKILL.md`（可折叠的层：单调用者包装器、无第二实现的适配器、纯转发方法，一律内联；30 秒问答测试）
- [7] [oss] cursor/plugins（pstack），MIT，commit `a19705b938ad`，`pstack/skills/no-comments/SKILL.md`（删掉解释 workaround 的注释并修掉 workaround；改不了的外部约束才留注释并优先编码）
- [8] [oss] cursor/plugins（pstack），MIT，commit `a19705b938ad`，`pstack/skills/unslop/SKILL.md`（AI 写作套话清单：夸赞词、"not just X, but Y"、无信息量的 -ing 尾句等）
- [9] [oss] cursor/plugins（pstack），MIT，commit `a19705b938ad`，`pstack/skills/no-prose/SKILL.md`（删除复述代码 / 类型 / 脚本的段落；可机器检查的规则转成检查）
- [10] [doc] knip 官网，https://knip.dev/ （发现未用的文件、依赖与导出）
- [11] [doc] golang.org/x/tools，《deadcode》，https://pkg.go.dev/golang.org/x/tools/cmd/deadcode （RTA 可达性分析、`-test`、报告不等于可无条件删除）
- [12] [oss] dominikh/go-tools（staticcheck），MIT，`unused/` 包与 `internal/cmd/unused/unused.go`（U1000 未用标识符检查；导出标识符默认视为已使用）
- [13] [doc] ESLint，《no-unused-vars》，https://eslint.org/docs/latest/rules/no-unused-vars （覆盖局部变量、函数与参数，不含跨文件导出）
- [14] [doc] PMD，《Best Practices 规则集》，https://docs.pmd-code.org/latest/pmd_rules_java_bestpractices.html （UnusedPrivateMethod / UnusedPrivateField / UnusedLocalVariable / UnusedAssignment）
- [15] [doc] Apache Maven Dependency Plugin，《dependency:analyze》，https://maven.apache.org/plugins/maven-dependency-plugin/analyze-mojo.html （未用声明依赖报告；字节码级局限与显式豁免）
- [16] [doc] pkg.go.dev/cmd/go，https://pkg.go.dev/cmd/go （`go mod why` 打印最短引用路径）
- [17] [oss] kucherenko/jscpd，MIT，`README.md`（重复块检测与默认阈值；核对于 2026-12，master 分支）
