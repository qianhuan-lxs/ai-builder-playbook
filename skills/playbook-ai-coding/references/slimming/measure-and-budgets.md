# 度量与预算：给瘦身定基线、立闸门

**解决什么问题**：不知道仓库臃肿到什么程度；删完没有数字证明变好了；没有闸门，删掉的代码几周后又被加回来。本篇给一份按语言给出具体工具与命令的度量清单、从现状出发定预算的方法（棘轮只降不升），以及预算落进 lint 与 CI 的写法。

**何时读**：动手瘦身之前建立基线；为某个指标挑工具时；要把预算写进 lint 配置或 CI 检查时；清理过程中要看趋势时。删除与合并的手法见 `references/slimming/slimming-playbook.md`，跨批次清理的组织见 `references/slimming/large-scale-cleanup.md`。

## 一、度量回答三个问题

| 问题 | 靠哪些指标 |
| --- | --- |
| 现状有多臃肿 | 规模（行数分布）、复杂度、重复率 |
| 从哪里删起最划算 | 死代码、变更热点 |
| 删完守不守得住 | 预算表、CI 棘轮 |

判断：度量的目的不是给代码打分，而是给「删」提供两样东西——行动前的基线（删了多少、痛在哪）和行动后的闸门（不许涨回去）。没有基线的清理既无法排优先级，也无法向别人证明收益。

## 二、度量清单

每个指标回答三件事：它回答什么问题、怎么量（Go / TypeScript / Java）、有什么坑。命令为 POSIX shell 示例，目录按你的仓库替换。

### 2.1 规模：行数、文件数与分布

**回答什么**：代码库有多大，大文件集中在哪。总行数是最粗的代理指标，真正有用的是分布——最大的那批文件是复杂度的温床，也是预算的第一批靶子。

**怎么量**：cloc 按语言区分代码 / 注释 / 空行计数 [27]，`--by-file` 逐文件输出，只统计部分语言用 `--include-lang`（语言名先 `--show-lang` 确认）[27]；找最大的文件用 git 文件清单加 wc（示例）。

```bash
cloc --by-file backend/
cloc --by-file web/src/
cloc --by-file src/main/java

# 找出最大的文件（示例）
git ls-files '*.go' | xargs wc -l | sort -rn | head -20
git ls-files 'web/src/**/*.ts*' | xargs wc -l | sort -rn | head -20
```

**坑**：总行数会奖励把一行写得很稠密；测试代码与生成代码分开统计，否则既删不掉也控不住；行数多不等于必须删，它只标记「值得看一眼」的候选。

### 2.2 复杂度：圈复杂度、认知复杂度、函数长度、嵌套深度

**回答什么**：单个函数有多难读。圈复杂度数分支路径，McCabe 在 1976 年的原始论文里给出经验上限 10 [11]。认知复杂度是对它的修正：对嵌套和连续分支惩罚更重，试图更接近「读起来的费力程度」；gocognit 把它总结为「代码直觉上有多难懂」的度量 [10]。

**怎么量**：Go 有两个独立命令行工具——gocyclo 按官方规则计算圈复杂度、gocognit 按认知复杂度算法计算，两者都支持 `-over N`（只报超过阈值的函数，超标时退出码 1，可直接进 CI）与 `-top N` [9][10]：

```bash
gocyclo -over 15 -top 20 backend/
gocognit -over 15 -top 20 backend/
```

TypeScript / JavaScript 用 ESLint 规则：`complexity`（圈复杂度，默认 20）[5]、`max-lines-per-function`（默认 50 行）[2]、`max-statements`（默认 10 句）[3]、`max-depth`（默认 4 层嵌套）[6]，配置写法见 4.4。Java 用 PMD 的 CyclomaticComplexity（方法阈值默认 10）[13]，或 Checkstyle 的 MethodLength（默认 150 行）[17]、CyclomaticComplexity（默认 10）[18]、NestedIfDepth（默认 1，相当严格）[19]。

**坑**：圈复杂度对「分支改查表」不友好——if-else 链换成 map 后数字下降而行为没变，方向对，但要意识到数字会随写法漂移；认知复杂度更贴近维护体感，两种一起看；嵌套深度只卡最深一层，容易被一两个特例顶爆，先改代码再卡阈值。

### 2.3 重复

**回答什么**：同一段逻辑被抄了几遍、抄得有多长。

**怎么量**：jscpd 支持 go / java / typescript / tsx 等 224 种格式，默认报告 token 序列 ≥ 50 且行数 ≥ 5 的重复块 [12]；Java 侧还可用 PMD 的 CPD，`--minimum-tokens` 必填，发现重复时退出码 4 [14]：

```bash
npx jscpd .

pmd cpd --minimum-tokens 100 --dir src/main/java
```

**坑**：测试夹具与生成代码天然重复，先排除再统计；阈值过低全是噪声，两行相似不叫重复；「结构相似但语义无关」的误报要人工分辨，工具只负责缩小范围。

### 2.4 死代码：未用的导出、文件、依赖

**回答什么**：哪些代码没人调用，删了不影响行为。

**怎么量**：Go 侧 deadcode 从 main 出发建 RTA 调用图，报告不可达函数，`-test` 把测试入口也算作活代码 [21]；staticcheck 的 unused 检查（U1000）报告未使用标识符，默认把导出标识符视为已使用 [22]。TypeScript / JavaScript 侧用 knip，它报告未用的文件、导出与依赖 [23]：

```bash
deadcode ./...
deadcode -test ./...
npx knip
```

knip 从框架与工具的真实入口出发做分析，自带 200 多个框架插件，所以能识别「约定入口」而不误报 [23]。Java 侧用 PMD 的 UnusedPrivateMethod / UnusedPrivateField / UnusedLocalVariable / UnusedAssignment 覆盖未用私有成员 [15]；整程序级的「公开但没人调用」没有权威官方工具，靠 IDE 调用查找加人工确认（判断）。注意 ESLint 的 no-unused-vars 只管局部变量、函数与参数 [7]，跨文件的死导出要靠 knip。

**坑**：反射、动态注册、插件机制、按约定挂载的路由都会骗过静态分析——删之前必须回答「这个入口是不是靠约定或配置被调用的」；deadcode 文档明确说报告为死代码不等于可以无条件删除，需要人的判断 [21]；公开 API（被外部仓库依赖的库）不能按本仓库引用判定死活。豁免走显式白名单并写理由。

### 2.5 耦合与依赖图

**回答什么**：模块之间谁连着谁、有没有环、一个模块被多少人依赖（扇入）、它依赖多少人（扇出）。

**怎么量**：TypeScript / JavaScript 侧，madge 找循环依赖与没人依赖的孤儿模块 [24]，dependency-cruiser 按规则校验（环、孤儿、分层越界）[25]；Go 的包级 import 环由编译器直接报错，包的扇入用引用计数估计（示例）：

```bash
npx madge --circular --extensions ts,tsx web/src
npx madge --orphans web/src
npx dependency-cruiser web/src

# 包的扇入（被多少个包引用，示例）
grep -rEln '"[^"]+/internal/app"' --include='*.go' backend | grep -v /internal/app/ | wc -l
```

dependency-cruiser 的 `--init` 生成的默认规则集自带环依赖、孤儿模块、生产代码引用 devDependency 等常见检查 [25]。Java 用 `mvn dependency:analyze`：它报告「用了未声明」与「声明了未用」两类依赖，基于字节码分析、属于尽力而为，反射加载的依赖要显式豁免 [20]。

**坑**：环依赖在 Go 是编译期错误，在 TS/Java 必须靠工具盯；扇入高不等于坏——稳定核心的扇入天然高，危险的是扇入扇出都高的枢纽文件（判断）；修复循环依赖后要复跑工具确认，别只删一个 import。

### 2.6 变更热点

**回答什么**：哪些文件被改得最勤。热点决定清理顺序——技术债的利息只在触碰代码时支付，「混乱但稳定的区域可以放着，高活动区对混乱要零容忍」[29]。

**怎么量**（示例）：

```bash
git log --format=format: --name-only <分支或区间> | grep -v '^$' | sort | uniq -c | sort -rg | head -15
```

正确用法是把变更频率与复杂度、规模叠加：两个维度都高的文件才是第一批动刀对象，这是 Tornhill 的 hotspot 方法 [28]。

**坑**：文件改名会打断历史统计（`git log --follow` 可缓解）；生成目录和锁文件会刷榜，先排除；热点是排序输入，不是删代码的理由本身。

### 2.7 依赖数量与体积

**回答什么**：直接依赖有多少个、哪些能删、产物有多大。

**怎么量**：Go 用 `go mod why` 打印主模块到某依赖的最短引用路径、`go mod graph` 打印模块依赖图——主模块的出边数即直接依赖数 [26]；TypeScript 的未用依赖交给 knip [23]，依赖个数直接数 package.json（示例）；Java 用 `mvn dependency:analyze`，「声明了未用」在 CI 直接失败 [20]：

```bash
go mod why -m <module>
go mod graph | grep '^<主模块名> ' | wc -l

jq '.dependencies | length' package.json

mvn dependency:analyze -DfailOnWarning=true
```

**坑**：直接依赖数比传递依赖数可控（传递依赖由 lockfile 和模块图决定）；删依赖先删用它的代码，顺序反了构建直接红；前端产物体积先看构建输出里各 chunk 的尺寸清单找大头（示例做法），重型库的替换先量化它的实际使用面再动手。

## 三、贯穿示例：给墨水台两个文件做体检

（示例：数字为本文虚构的示例仓库「墨水台」的体检结果；方法与命令都是第二节的真实做法。）

| 指标 | backend/internal/app/task_service.go | web/src/pages/DraftEditor/index.tsx |
| --- | --- | --- |
| 总行数 | 601 | 703 |
| 最长函数 | `SubmitTask` 41 行 | 组件函数体 210 行 |
| 圈复杂度（最大函数） | 14 | 45 |
| 认知复杂度（最大函数） | 22 | 58 |
| 重复块（jscpd，默认阈值） | 3 处校验块，各约 60 token | 自动保存与版本历史各有一份防抖保存逻辑 |
| 死代码 | `TaskValidator` 接口仅 1 个实现；service 对 repo 的同名透传方法 6 个 | 4 个未被调用的导出函数（导出与分享辅助） |
| 耦合 | 被 2 个 handler 包引用（扇入 2） | 无循环依赖；`xlsx` 依赖只被死导出引用 |
| 热点（90 天窗口） | 12 次改动 | 9 次改动 |

全库分布（示例）：单文件行数 p50 = 120、p90 = 420、最大 703；直接依赖 Go 23 个、前端 31 个。读法：两个文件都落在「大文件 × 热点」的交点上，但性质不同——Go 文件的问题是重复与间接层（删），前端组件的问题是职责堆积（拆），动手前量清楚的正是这个差别。

## 四、预算怎么定

### 4.1 从现状的分位数出发

预算不是抄来的理想数字，而是从现状分布里选一个可执行的起点（判断）：

1. 统计全库分布：每文件行数、每函数复杂度。
2. 取 p85–p90 作为初始闸门——意味着只有一成左右的存量违规，能立刻启用。
3. 每批清理后重算分位数，闸门跟着收紧。

一个所有人都违反的预算不是预算，是愿望。

### 4.2 先守住，再收紧：棘轮

棘轮的机制：把当前度量值存成基线文件提交进仓库，CI 比较当前值与基线，**超过基线即失败**；改基线必须改文件，且只允许往下改（判断：做法常见于性能与重复率预算；jscpd 把它做成了官方功能——`--baseline` 配 `--fail-on-new-clones` 只对新增克隆报错，容忍存量 [12]）。

通用棘轮脚本约十五行（示例）：

```js
// scripts/metric-ratchet.mjs（示例）：metrics-current.json 由体检脚本生成
import { readFileSync } from "node:fs";
const baseline = JSON.parse(readFileSync(".metrics-baseline.json", "utf8"));
const current = JSON.parse(readFileSync("metrics-current.json", "utf8"));
let failed = false;
for (const [key, base] of Object.entries(baseline)) {
  if (current[key] > base) {
    console.error(`${key}: 当前 ${current[key]} > 基线 ${base}；先瘦身，或用只降不升的 PR 更新基线`);
    failed = true;
  }
}
process.exit(failed ? 1 : 0);
```

规则三条（判断）：基线只在度量改善时向下更新；更新基线的 PR 单独提交，让人看得见「预算被放宽了」；例外走白名单并带到期日，到期自动失效。

### 4.3 示例预算表（墨水台）

| 指标 | 预算 | 出处 / 判断 |
| --- | --- | --- |
| 单函数行数 | ≤ 50 | ESLint max-lines-per-function 默认值 [2]；Checkstyle MethodLength 默认 150 更宽 [17]，Go funlen 默认 60 行 [8]——按最严的通用默认起步（判断） |
| 函数语句数 | ≤ 10 | ESLint max-statements 默认值 [3] |
| 函数参数个数 | ≤ 3 | ESLint max-params 默认值 [4] |
| 圈复杂度（函数） | ≤ 10 | McCabe 论文的经验上限 [11]；PMD 方法阈值与 Checkstyle max 默认均为 10 [13][18]；ESLint 默认 20 [5]，golangci 的 gocyclo 默认 30 但注释建议 10–20 [8] |
| 认知复杂度（函数） | ≤ 15 | 判断：取 golangci 官方建议区间（10–20）[8] 的中点；比圈复杂度阈值略宽，因为嵌套惩罚更重 |
| 嵌套深度 | ≤ 4 | ESLint max-depth 默认值 [6]；Checkstyle NestedIfDepth 默认 1 严得多 [19]，Java 按 1–2 起步（判断） |
| 单文件行数 | ≤ 300 | ESLint max-lines 默认值 [1]；Checkstyle FileLength 默认 2000 明显过宽 [16] |
| 组件文件行数 | ≤ 600 | 判断：无权威出处。600 是给表单密集型 AntD 页面留的现实余量（300 行常常装不下一个编辑器页）；上限锚点仍是 300 的默认值，超标存量先进棘轮基线，不是豁免 |
| 重复块阈值 | minTokens ≥ 50；总重复率 ≤ 5% | jscpd 默认 minTokens 50 / minLines 5 [12]；5% 取其 GitHub Action 示例的 threshold 值 [12] |
| 未用导出 / 未用文件 | 0 | knip 的报告口径 [23]；「0」是判断：新代码常有暂未接线的导出，宽限期用白名单表达，不放宽预算 |
| 直接依赖数 | 棘轮基线（只降不升） | 判断：没有可信的「应该有多少依赖」的出处，锁住现状即可 |

表中每一行都要能回答「超了怎么办」：lint 错误指向具体文件与当前值，豁免必须写理由与到期日。

### 4.4 预算落进 lint 配置

ESLint（前端，flat config 片段，示例）：

```js
export default [{
  rules: {
    complexity: ["error", 10],
    "max-depth": ["error", 4],
    "max-statements": ["error", 10],
    "max-lines": ["error", { max: 300, skipBlankLines: true, skipComments: true }],
    "max-lines-per-function": ["error", { max: 50, skipBlankLines: true, skipComments: true }],
  },
}];
```

golangci-lint（v2 配置结构，示例；默认值以其仓库内参考配置为准 [8]）：

```yaml
version: "2"
linters:
  settings:
    funlen:
      lines: 60        # 官方默认
      statements: 40   # 官方默认
    gocognit:
      min-complexity: 15   # 官方默认 30，注释建议 10-20
    gocyclo:
      min-complexity: 10
    nestif:
      min-complexity: 5    # 官方默认
```

Java 用 Checkstyle 的 FileLength / MethodLength / CyclomaticComplexity / NestedIfDepth [16][17][18][19]，或 PMD 单规则引用（示例）：

```xml
<rule ref="category/java/design.xml/CyclomaticComplexity"/>
```

lint 预算管的是「从此以后不许出现」，存量违规交给 4.2 的棘轮表达；不要把预算阈值调宽去迁就存量（判断）。这个思路有个更一般的表述：能写成检查的规则，就不要写成文字约定让人自觉遵守 [30]。

### 4.5 CI 失败信息怎么写才有可操作性

失败的日志要让人不翻文档就知道下一步。四要素：位置、当前值、预算值、处理路径（判断）。

```text
# 无操作性的写法（示例）
error: file too long

# 有操作性的写法（示例）
web/src/pages/DraftEditor/index.tsx: 703 行 > 预算 600。
  处理：把自动保存（约 120 行）抽成 hooks/useAutosave.ts，或把 AI 助手面板拆成独立组件。
  豁免：在 eslint.config.js 的 overrides 中加带理由与到期日的条目；预算基线只降不升。
```

再配一条 CI 原则（判断）：度量类检查失败不要长期阻塞功能合入——存量违规压在棘轮基线里，让闸门只拦新增。

## 五、把度量变成习惯

- 体检脚本（第二节命令的合集）放进仓库，每批清理前后各跑一次，输出一张趋势表；趋势怎么展示、批次怎么排见 `references/slimming/large-scale-cleanup.md`。
- 收紧预算的频率高于改基线的频率，方向永远向下（判断）。
- 对文字约定做一次减法：凡是 lint/CI 已经表达的预算，从协作约定文档里删掉，只留检查覆盖不到的判断题 [31]。

## 未核实

- SonarSource 认知复杂度白皮书原始 PDF，以及 SonarQube「Sonar way」质量档的 15 分阈值：本机未能打开原始页面，文中认知复杂度一律采用 gocognit / golangci 的口径。
- jscpd 官方文档站 jscpd.dev：未能直接打开，内容以仓库内 README 与源码为准。
- ts-prune 等 knip 的替代工具：未逐一核实，不写入。

## 来源

- [1] [doc] ESLint，《max-lines》，https://eslint.org/docs/latest/rules/max-lines （默认 max 300，skipBlankLines / skipComments 选项）
- [2] [doc] ESLint，《max-lines-per-function》，https://eslint.org/docs/latest/rules/max-lines-per-function （默认 max 50）
- [3] [doc] ESLint，《max-statements》，https://eslint.org/docs/latest/rules/max-statements （默认 max 10）
- [4] [doc] ESLint，《max-params》，https://eslint.org/docs/latest/rules/max-params （默认 max 3）
- [5] [doc] ESLint，《complexity》，https://eslint.org/docs/latest/rules/complexity （默认 20）
- [6] [doc] ESLint，《max-depth》，https://eslint.org/docs/latest/rules/max-depth （默认 max 4）
- [7] [doc] ESLint，《no-unused-vars》，https://eslint.org/docs/latest/rules/no-unused-vars （覆盖局部变量、函数与参数）
- [8] [oss] golangci/golangci-lint，GPL-3.0，仓库根 `.golangci.reference.yml`（funlen 60 行/40 语句、gocognit 默认 30 建议 10–20、gocyclo 默认 30 建议 10–20、nestif 默认 5、cyclop 默认 10、lll 默认 120；核对于 2026-12，main 分支）
- [9] [oss] fzipp/gocyclo，BSD-3-Clause，`README.md`（圈复杂度计算规则；`gocyclo -over N` 超标退出码 1、`-top`、`-ignore`）
- [10] [oss] uudashr/gocognit，MIT，`README.md`（认知复杂度的定义与示例；`gocognit -over N` 的用法与退出码）
- [11] [paper] T. J. McCabe, "A Complexity Measure", IEEE Transactions on Software Engineering, SE-2(4), 1976（圈复杂度定义与经验上限 10）
- [12] [oss] kucherenko/jscpd，MIT，`README.md`、`FORMATS.md`、`rust/crates/cpd/src/options.rs`（224 种格式含 go/java/typescript/tsx；minTokens 默认 50、minLines 默认 5；`--threshold`、`--baseline` + `--fail-on-new-clones`；核对于 2026-12，master 分支）
- [13] [doc] PMD，《CyclomaticComplexity（Java Design 规则）》，https://docs.pmd-code.org/latest/pmd_rules_java_design.html （methodReportLevel 默认 10；复杂度分档 1–4 低 / 5–7 中 / 8–10 高 / 11+ 很高）
- [14] [doc] PMD，《CPD - Copy-Paste Detector》，https://docs.pmd-code.org/latest/pmd_userdocs_cpd.html （`pmd cpd --minimum-tokens --dir` 命令、发现重复时退出码 4）
- [15] [doc] PMD，《Best Practices 规则集》，https://docs.pmd-code.org/latest/pmd_rules_java_bestpractices.html （UnusedPrivateMethod / UnusedPrivateField / UnusedLocalVariable / UnusedAssignment）
- [16] [doc] Checkstyle，《FileLength》，https://checkstyle.org/checks/sizes/filelength.html （max 默认 2000）
- [17] [doc] Checkstyle，《MethodLength》，https://checkstyle.org/checks/sizes/methodlength.html （max 默认 150）
- [18] [doc] Checkstyle，《CyclomaticComplexity》，https://checkstyle.org/checks/metrics/cyclomaticcomplexity.html （max 默认 10）
- [19] [doc] Checkstyle，《NestedIfDepth》，https://checkstyle.org/checks/coding/nestedifdepth.html （max 默认 1）
- [20] [doc] Apache Maven Dependency Plugin，《dependency:analyze》，https://maven.apache.org/plugins/maven-dependency-plugin/analyze-mojo.html （used-undeclared / unused-declared 两类报告；字节码级分析的局限与豁免；failOnWarning）
- [21] [doc] golang.org/x/tools，《deadcode》，https://pkg.go.dev/golang.org/x/tools/cmd/deadcode （RTA 调用图；`-test`、`-filter`、`-whylive`；linkname 与单构建配置的局限；「报告死代码不等于可无条件删除」）
- [22] [oss] dominikh/go-tools（staticcheck），MIT，`unused/` 包与 `internal/cmd/unused/unused.go`（unused 检查与 `exported-is-used` 选项：导出标识符默认视为已使用）
- [23] [doc] knip 官网，https://knip.dev/ （发现未用的文件、依赖与导出；从框架真实入口出发，200+ 插件）
- [24] [oss] pahen/madge，MIT，`README.md`（`--circular`、`--orphans`、`--extensions` 的用法示例）
- [25] [oss] sverweij/dependency-cruiser，MIT，`README.md`（`--init` 默认规则集含环依赖、孤儿模块、生产代码依赖 devDependency；`npx dependency-cruiser src` 校验）
- [26] [doc] pkg.go.dev/cmd/go（《Go 命令文档》），https://pkg.go.dev/cmd/go （`go mod why` 打印最短引用路径、`go mod graph` 打印模块依赖图）
- [27] [oss] AlDanial/cloc，GPL-2.0，`README.md`（代码/注释/空行分类计数；`--by-file`、`--include-lang`、`--show-lang`）
- [28] [book] Adam Tornhill,《Your Code as a Crime Scene》, Pragmatic Bookshelf, 2015（热点 = 变更频率 × 复杂度的优先级方法）
- [29] [doc] Martin Fowler，《TechnicalDebt》，https://martinfowler.com/bliki/TechnicalDebt.html （利息只在触碰代码时支付；「混乱但稳定的区域可以放着，高活动区对混乱零容忍」）
- [30] [oss] cursor/plugins（pstack），MIT，commit `a19705b938ad`，`pstack/skills/principle-encode-lessons-in-structure/SKILL.md`（能编码的规则写成 lint / 类型 / 检查，而不是重复的文字约定）
- [31] [oss] cursor/plugins（pstack），MIT，commit `a19705b938ad`，`pstack/skills/no-prose/SKILL.md`（删除复述代码、类型与脚本的散文；可机器检查的声明转成检查）
