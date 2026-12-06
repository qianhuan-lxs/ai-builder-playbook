#!/usr/bin/env node
// 从 Dify 的源码里提取每张表的原始字段，写成建模库的「表结构」文件。
// 用法：
//   node skills/playbook-data-modeling/scripts/extract/ai-platform-dify.mjs <源码根目录>
// 源码根目录是 langgenius/dify 在卡片声明的 commit 上的源码（GitHub tarball 快照即可），至少要包含 api/models 与
// api/migrations。输出写到 references/detail/ai-platform-dify/schema/，一个子域一个文件，子域的划分取自全景。
// 这个项目的表由 SQLAlchemy 2.0 声明式模型定义（api/models/*.py 的 mapped_column），模型的当前声明就是本文件
// 照录的「原始字段」；生产库实际由 Alembic 迁移（api/migrations/versions/，经 flask_migrate.upgrade 执行）演进，
// 与模型的列级差异由 crossCheck 用迁移做双向比对报告。可空性按 SQLAlchemy 2.0.49（api/uv.lock 锁定）的
// orm/properties.py 语义：nullable = includes_none(annotation)，显式 nullable= 覆盖；default=None 只做 dataclass
// 占位、不产生插入默认（MappedColumn.__init__ 把 dataclasses_default 回填成 Column(default=None)）；自定义类型的
// 方言映射在 api/models/types.py，约束命名约定在 api/models/engine.py。读全景、校验覆盖、写文件由 _shared.mjs 负责。
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { emit, esc } from "./_shared.mjs";

const BASELINE = "c352bd2";

// 全景小节 → 文件名。有同名深读的小节与深读同名，其余起简短英文短横线名。
const SECTION_SLUGS = {
  "租户、账号与身份": "tenant-account",
  "应用与分发": "apps-and-distribution",
  "密钥与 API 用量": "api-keys-and-usage",
  "模型供应商与凭据": "provider-credential",
  "对话与消息": "conversation-message",
  "终端用户连接": "end-user-connections",
  "知识库与检索": "knowledge-rag",
  "工作流定义与运行": "workflow-run",
  "触发器与自动化": "tool-trigger",
  "工具与插件": "tools-and-plugins",
  "数据源接入": "datasource-integrations",
  "Agent 与技能": "agent-and-skills",
  "人工输入（HITL）": "human-input",
  "外部 Agent 与追踪": "external-agent-and-tracing",
  评测: "evaluation",
  "RAG 管道与模板": "rag-pipeline-templates",
  "构建器（Dify Builder）": "dify-builder",
  "文件与平台任务": "files-and-platform-tasks",
};

// ---------- Python 词法 ----------
// 只处理模型文件里出现的语法：注释、单双引号字符串（含三引号与转义）、标识符、数字、单字符标点。
// 每个 token 记录行号、行内列号（判断缩进与行首）和源码偏移（表达式照录原文用）。
function lex(src) {
  const toks = [];
  let i = 0;
  let line = 1;
  let col = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === "\n") {
      line++;
      i++;
      col = 0;
    } else if (c === " " || c === "\t") {
      i++;
      col++;
    } else if (c === "\\" && src[i + 1] === "\n") {
      i += 2; // 行尾续行符：并入当前行
    } else if (c === "#") {
      while (i < src.length && src[i] !== "\n") i++;
    } else if (c === "'" || c === '"') {
      const triple = src.startsWith(c.repeat(3), i);
      const q = triple ? c.repeat(3) : c;
      const at = line;
      const startCol = col;
      const start = i;
      i += q.length;
      while (i < src.length) {
        if (src[i] === "\\") {
          i += 2;
          continue;
        }
        if (src.startsWith(q, i)) break;
        if (src[i] === "\n") {
          line++;
          col = 0;
        } else {
          col++;
        }
        i++;
      }
      i += q.length;
      const v = src.slice(start, Math.min(i, src.length));
      toks.push({ k: "str", v, line: at, col: startCol, start, end: start + v.length, firstOnLine: false });
    } else if (/[A-Za-z_]/.test(c)) {
      const start = i;
      while (i < src.length && /[A-Za-z0-9_]/.test(src[i])) i++;
      const v = src.slice(start, i);
      toks.push({ k: "w", v, line, col, start, end: start + v.length, firstOnLine: false });
      col += v.length;
    } else if (/[0-9]/.test(c)) {
      const start = i;
      while (i < src.length && /[0-9a-fA-FxXoObB._]/.test(src[i])) i++;
      const v = src.slice(start, i);
      toks.push({ k: "num", v, line, col, start, end: start + v.length, firstOnLine: false });
      col += v.length;
    } else {
      toks.push({ k: "p", v: c, line, col, start: i, end: i + 1, firstOnLine: false });
      i++;
      col++;
    }
  }
  // 行首判断：上一个 token 在更早的行；表达式照录原文需要每个 token 记住源串
  for (let k = 0; k < toks.length; k++) {
    toks[k].firstOnLine = k === 0 || toks[k - 1].line < toks[k].line;
    toks[k].src = src;
  }
  return toks;
}

// 表达式照录：取 token 覆盖的原文，去掉整行注释、压平换行
function exprText(tokens) {
  if (!tokens?.length) return "";
  const raw = tokens[0].src.slice(tokens[0].start, tokens[tokens.length - 1].end);
  return raw
    .replace(/(^|\n)\s*#[^\n]*/g, "$1")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean)
    .join(" ");
}

// 字符串字面量的值（单/双引号与三引号，处理常见转义）
function strValue(token) {
  let v = token.v;
  if (v.startsWith('"""') || v.startsWith("'''")) v = v.slice(3, -3);
  else v = v.slice(1, -1);
  return v.replace(/\\(['"\\])/g, "$1").replace(/\\n/g, " ");
}

// token 里的调用形态：返回 { callee, args: [tokens...], kwargs: Map(name → tokens), openIdx, closeIdx }
// tokens 是同一次词法里的引用，exprText 用 token.src 还原原文
function parseCallTokens(tokens) {
  let openIdx = -1;
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].v === "(") {
      openIdx = i;
      break;
    }
  }
  if (openIdx < 0) return null;
  const callee = openIdx > 0 && tokens[openIdx - 1].k === "w" ? tokens[openIdx - 1].v : null;
  const args = [];
  const kwargs = new Map();
  let depth = 0;
  let cur = [];
  let closeIdx = -1;
  for (let i = openIdx; i < tokens.length; i++) {
    const t = tokens[i];
    // 方括号、花括号里的逗号不是实参分隔符：列表字面量整体是一个实参（如 ForeignKeyConstraint 的两列清单）
    if (t.v === "(" || t.v === "[" || t.v === "{") depth++;
    else if (t.v === ")" || t.v === "]" || t.v === "}") {
      depth--;
      if (depth === 0) {
        closeIdx = i;
        if (cur.length) commit(cur);
        break;
      }
    }
    if (depth === 1 && t.v === ",") {
      if (cur.length) commit(cur);
      cur = [];
      continue;
    }
    if (i > openIdx) cur.push(t);
  }
  function commit(list) {
    let d = 0;
    for (let k = 0; k < list.length; k++) {
      if (list[k].v === "(" || list[k].v === "[" || list[k].v === "{") d++;
      else if (list[k].v === ")" || list[k].v === "]" || list[k].v === "}") d--;
      else if (d === 0 && list[k].v === "=" && list[k - 1]?.k === "w" && list[k - 2]?.v !== "." && list[k - 2]?.v !== "(") {
        kwargs.set(list[k - 1].v, list.slice(k + 1));
        return;
      }
    }
    args.push(list);
  }
  return { callee, args, kwargs, closeIdx, openIdx };
}

// ---------- 类与类体 ----------
function scanClasses(toks) {
  const classes = [];
  for (let i = 0; i < toks.length; i++) {
    if (toks[i].k === "w" && toks[i].v === "class" && toks[i].col === 0 && toks[i].firstOnLine) {
      const name = toks[i + 1]?.v ?? "";
      const bases = [];
      let j = i + 2;
      if (toks[j]?.v === "(") {
        let depth = 0;
        let cur = [];
        for (; j < toks.length; j++) {
          if (toks[j].v === "(") {
            depth++;
            continue;
          }
          if (toks[j].v === ")") {
            depth--;
            if (depth === 0) break;
            continue;
          }
          if (depth === 1 && toks[j].v === ",") {
            if (cur.length === 1 && cur[0].k === "w") bases.push(cur[0].v);
            cur = [];
            continue;
          }
          if (depth >= 1) cur.push(toks[j]);
        }
      }
      while (j < toks.length && toks[j].v !== ":") j++;
      // 类体：头一行的 `:` 之后，到下一个行首列 0 的 token（下一个顶层语句）为止
      let end = toks.length;
      for (let k = j + 1; k < toks.length; k++) {
        if (toks[k].firstOnLine && toks[k].col === 0) {
          end = k;
          break;
        }
      }
      classes.push({ name, bases, body: toks.slice(j + 1, end), headerLine: toks[i].line });
      i = end - 1;
    }
  }
  return classes;
}

// 类体按语句切分：每条语句起始于类体缩进（取第一条语句的列）的行首；跨行的括号调用不打断
function splitStatements(body) {
  const stmts = [];
  const indent = body[0]?.col ?? 4;
  let cur = [];
  let depth = 0;
  for (const t of body) {
    // 先判断语句边界（括号深度按到本 token 之前的状态），再更新深度
    if (depth === 0 && t.firstOnLine && t.col <= indent && cur.length) {
      stmts.push(cur);
      cur = [];
    }
    if (t.v === "(" || t.v === "[" || t.v === "{") depth++;
    else if (t.v === ")" || t.v === "]" || t.v === "}") depth--;
    cur.push(t);
  }
  if (cur.length) stmts.push(cur);
  return stmts;
}

// 语句 → { target, ann, rhs }：第一个深度 0 的 `=` 前是「目标 + 注解」，之后是右值
function splitAssign(stmt) {
  let depth = 0;
  for (let i = 0; i < stmt.length; i++) {
    const t = stmt[i];
    if (t.v === "(" || t.v === "[" || t.v === "{") depth++;
    else if (t.v === ")" || t.v === "]" || t.v === "}") depth--;
    else if (depth === 0 && t.v === "=") {
      return { target: stmt[0], ann: stmt.slice(1, i), rhs: stmt.slice(i + 1) };
    }
  }
  return null;
}

function parseModelFile(src, file) {
  const toks = lex(src);
  const out = [];
  for (const cls of scanClasses(toks)) {
    const info = {
      file,
      src,
      name: cls.name,
      bases: cls.bases,
      headerLine: cls.headerLine,
      tablename: null,
      tableArgsTokens: null,
      tableArgsRange: null,
      columns: [], // { attr, ann, call, line, endLine }
      relationships: [], // { attr, target, line }
      endLine: cls.headerLine,
    };
    for (const stmt of splitStatements(cls.body)) {
      const a = splitAssign(stmt);
      if (!a) continue;
      if (a.target.v === "__tablename__" && a.rhs[0]?.k === "str") {
        info.tablename = strValue(a.rhs[0]);
        info.tablenameLine = a.rhs[0].line;
      } else if (a.target.v === "__table_args__") {
        const call = parseCallTokens(a.rhs);
        if (call) {
          info.tableArgsTokens = a.rhs.slice(call.openIdx + 1, call.closeIdx);
          info.tableArgsRange = { start: a.rhs[call.openIdx].line, end: a.rhs[call.closeIdx].line };
        }
      } else if (a.target.k === "w" && a.rhs[0]?.k === "w" && a.rhs[1]?.v === "(") {
        const call = parseCallTokens(a.rhs);
        const kind = a.rhs[0].v;
        if (call && kind === "mapped_column") {
          info.columns.push({
            attr: a.target.v,
            ann: a.ann.map((t) => t.v).join(""),
            call,
            line: a.target.line,
            endLine: a.rhs[call.closeIdx].line,
          });
        }
      } else if (a.target.k === "w" && a.rhs[0]?.k === "w" && (a.rhs[0].v === "relationship" || a.rhs[0].v === "orm")) {
        // relationship(...) 与 orm.relationship(...) 两种写法都不建列
        const relTok = a.rhs[0].v === "relationship" ? 0 : 2;
        if (a.rhs[relTok]?.v !== "relationship" || a.rhs[relTok + 1]?.v !== "(") continue;
        const call = parseCallTokens(a.rhs.slice(relTok));
        if (!call) continue;
        {
          const first = call.args[0]?.[0];
          const quoted = first?.k === "str";
          info.relationships.push({
            attr: a.target.v,
            target: quoted ? strValue(first) : exprText(call.args[0] ?? []),
            quoted,
            line: a.target.line,
          });
        }
      }
    }
    if (info.tablename || info.columns.length) {
      info.endLine = Math.max(
        info.headerLine,
        info.tablenameLine ?? 0,
        info.tableArgsRange?.end ?? 0,
        ...info.columns.map((c) => c.endLine),
        ...info.relationships.map((r) => r.line)
      );
      out.push(info);
    }
  }
  return out;
}

// ---------- __table_args__ 元素 → 约束与索引 ----------
function parseTableArgs(cls, columnsByName, table, problems) {
  const constraints = [];
  if (!cls.tableArgsTokens) return constraints;
  const tokens = cls.tableArgsTokens;
  let depth = 0;
  let cur = [];
  const elements = [];
  for (const t of tokens) {
    if (t.v === "(" || t.v === "[") depth++;
    else if (t.v === ")" || t.v === "]") depth--;
    if (depth === 0 && t.v === ",") {
      if (cur.length) elements.push(cur);
      cur = [];
      continue;
    }
    cur.push(t);
  }
  if (cur.length) elements.push(cur);
  for (const el of elements) {
    const call = parseCallTokens(el);
    if (!call?.callee) continue;
    const kw = (n) => call.kwargs.get(n);
    const posStr = (a) => (a?.[0]?.k === "str" ? strValue(a[0]) : null);
    const kwName = () => {
      const v = kw("name");
      if (!v) return null;
      if (v[0]?.k === "str") return strValue(v[0]);
      // name=sa.schema.conv("x")：取 conv( 里那个字符串
      for (let k = 1; k < v.length; k++) {
        if (v[k].v === "(" && v[k - 1]?.k === "w" && v[k - 1].v.endsWith("conv") && v[k + 1]?.k === "str") return strValue(v[k + 1]);
      }
      return exprText(v);
    };
    if (call.callee === "PrimaryKeyConstraint") {
      constraints.push({ kind: "pk", cols: call.args.map(posStr).filter(Boolean), name: kwName() });
    } else if (call.callee === "UniqueConstraint") {
      constraints.push({ kind: "unique", cols: call.args.map(posStr).filter(Boolean), name: kwName() });
    } else if (call.callee === "ForeignKeyConstraint") {
      const list = (a) => (a?.[0]?.v === "[" ? a.filter((t) => t.k === "str").map(strValue) : []);
      constraints.push({
        kind: "fk",
        cols: list(call.args[0]),
        refs: list(call.args[1]),
        name: kwName(),
        ondelete: kw("ondelete")?.[0]?.k === "str" ? strValue(kw("ondelete")[0]) : null,
        onupdate: kw("onupdate")?.[0]?.k === "str" ? strValue(kw("onupdate")[0]) : null,
      });
    } else if (call.callee === "CheckConstraint") {
      const exprTok = call.args[0] ?? [];
      const expr = exprTok.length === 1 && exprTok[0].k === "str" ? strValue(exprTok[0]) : exprText(exprTok);
      constraints.push({ kind: "check", expr, name: kwName() });
    } else if (call.callee === "Index") {
      const nameless = posStr(call.args[0]) === null;
      const rest = call.args.slice(1);
      constraints.push({
        kind: "index",
        name: nameless ? null : posStr(call.args[0]),
        cols: rest.map(posStr).filter(Boolean),
        exprs: rest.filter((a) => posStr(a) === null).map((a) => exprText(a)).filter(Boolean),
        unique: kw("unique")?.[0]?.v === "True",
        where: kw("postgresql_where") ? textValue(kw("postgresql_where")) : null,
        using: kw("postgresql_using")?.[0]?.k === "str" ? strValue(kw("postgresql_using")[0]) : null,
        ginOnly: false,
      });
    } else if (call.callee === "adjusted_json_index") {
      const n = posStr(call.args[0]) ?? "";
      const c = posStr(call.args[1]) ?? "";
      constraints.push({ kind: "index", name: n || `${c}_idx`, cols: [c], unique: false, where: null, using: "gin", ginOnly: true });
    } else {
      problems.push(`${table}：__table_args__ 里出现未识别的元素 \`${esc(exprText(el).slice(0, 80))}\``);
    }
  }
  for (const c of constraints) {
    for (const col of c.cols ?? []) {
      if (!columnsByName.has(col)) problems.push(`${table}：${c.kind} 引用了未声明的列 \`${col}\``);
    }
  }
  return constraints;
}

// postgresql_where=sa.text("...") → 引号里的条件原文
function textValue(tokens) {
  const s = tokens.find((t) => t.k === "str");
  return s ? strValue(s) : exprText(tokens);
}

// 命名约定（api/models/engine.py）：未显式命名的约束按此派生
const convention = {
  pk: (t) => `${t}_pkey`,
  uq: (t, cols) => `${t}_${cols[0]}_key`,
};

// ---------- 每张表的组装 ----------
let selfCheck = { modelOnly: [], fkTargets: [], renamed: [] };

const modelsDirGuess = process.argv[2] ? join(process.argv[2], "api/models") : null;
// 「来源」与图例里要写的 mixin 行号：先扫一遍 base.py / agent.py
function mixinRefsText() {
  if (!modelsDirGuess) return "列继承：id、created_at、updated_at 可继承自 api/models/base.py 与 api/models/agent.py 的列 mixin。";
  const read = (f) => {
    try {
      return readFileSync(join(modelsDirGuess, f), "utf8");
    } catch {
      return null;
    }
  };
  const rangeOf = (src, file, name) => {
    if (!src) return null;
    const cls = parseModelFile(src, file).find((c) => c.name === name);
    return cls ? `${file}:${cls.headerLine}-${cls.endLine}` : null;
  };
  const baseSrc = read("base.py");
  const agentSrc = read("agent.py");
  const refs = [
    ["DefaultFieldsMixin", rangeOf(baseSrc, "api/models/base.py", "DefaultFieldsMixin")],
    ["DefaultFieldsDCMixin", rangeOf(baseSrc, "api/models/base.py", "DefaultFieldsDCMixin")],
    ["AgentDefaultFieldsDCMixin", rangeOf(agentSrc, "api/models/agent.py", "AgentDefaultFieldsDCMixin")],
  ];
  const parts = refs.filter(([, r]) => r).map(([n, r]) => `${n}（\`${r}\`）`);
  return parts.length
    ? `列继承：\`id\`、\`created_at\`、\`updated_at\` 三列可继承自 ${parts.join("、")}，继承它们的表在表注里写明。`
    : "列继承：id、created_at、updated_at 可继承自列 mixin。";
}
const MIXIN_REFS = mixinRefsText();

emit({
  project: "ai-platform-dify",
  title: "dify",
  typeHeader: "类型",
  fieldHeader: "Python 字段",
  commentHeader: "说明",
  usage: `源码根目录须是 dify 在 commit ${BASELINE} 上的源码，含 api/models 与 api/migrations（GitHub tarball 快照即可）。`,
  intro:
    "表由 SQLAlchemy 2.0 声明式模型定义（api/models/*.py 的 mapped_column），本文件逐列照录模型声明，由 `scripts/extract/ai-platform-dify.mjs` 从源码提取，不做概括；生产库的实际结构由 Alembic 迁移链演进，与模型的列级差异由提取脚本的交叉校验报告。",
  SECTION_SLUGS,
  legend: [
    "**列名与字段名**：列名默认等于模型类里的 Python 属性名；个别列显式改名（私有属性映射公开列，如 `_features` → `features`），「Python 字段」列照录属性名。",
    "**类型**：照录 `mapped_column(...)` 的类型实参写法。自定义类型是 api/models/types.py 里的 TypeDecorator，方言映射照录自它的 `load_dialect_impl`：`StringUUID` 在 PostgreSQL 建为 `UUID`、其余库 `CHAR(36)`；`LongText` 建为 `TEXT`（MySQL `LONGTEXT`）；`EnumText(枚举, length=N)` 建为 `VARCHAR(N)`，不传 length 时取 `max(最长枚举值长度, 20)`；`AdjustedJSON` 在 PostgreSQL 建为 `JSONB`、其余库 `JSON`；`FrozenPydanticModelColumn` 建为 `TEXT`（MySQL `LONGTEXT`）。",
    "**可空性**：SQLAlchemy 2.0 由注解决定——`Mapped[str | None]` 可空，`Mapped[str]`、`Mapped[Any]` 非空（锁定的 SQLAlchemy 2.0.49 orm/properties.py：`nullable = includes_none(annotation)`），显式 `nullable=` 实参覆盖两者；「非空」按生效结果写。未写类型实参的列按注解推导类型，本项目仅两处 `Mapped[int]` → `Integer`，在类型格标注。",
    "**约束与默认值**：主键、唯一约束的名称照录 `__table_args__`；未显式命名的按 api/models/engine.py 的命名约定派生（`uq_<表>_<首列>_key`、`<表>_pkey`）。默认值区分两端：Python 端（`insert_default` / 非 None 的 `default` / `default_factory`，构造或 insert 时应用）写「默认 `表达式`（Python 端）」；数据库端（`server_default`，进 DDL）写「数据库端默认 `表达式`」；`default=None` 只做 dataclass 占位，不产生默认。「更新时刷新」是 `onupdate=`，UPDATE 时执行，不进 DDL。",
    "**索引**：来自 `__table_args__` 的 `sa.Index` / `Index` / `adjusted_json_index(...)`（后者仅在 PostgreSQL 生成 GIN，其他方言该索引为 None）。未显式命名的索引按 api/models/engine.py 的命名约定派生为 `表_列0_列N_idx`（只有纯列参与命名，`sa.desc(...)` 之类的表达式列不参与，SQLAlchemy 2.0.49 sql/naming.py 的 `column_0_N_name` 取 `const.columns` 的名字）；唯一约束由唯一索引支撑，成员列在「索引」格标出；复合、带条件（`postgresql_where`）的在「索引明细」展开。模型里的 relationship() 不建列，在表尾单独列出。",
  ],
  source: `langgenius/dify（修改版 Apache 2.0：附加多租户运营与 LOGO 条款，其余遵循 Apache 2.0）commit \`${BASELINE}\` 的 \`api/models/\`：各表的「来源」行给出模型类定义所在的文件与行号。${MIXIN_REFS} 可空性、默认值语义按 SQLAlchemy 2.0.49（\`api/uv.lock\` 锁定）的 \`orm/properties.py\` 移植，类型方言映射在 \`api/models/types.py\`，约束命名约定在 \`api/models/engine.py\`。`,
  extract: ({ sections, repoRoot, problems }) => {
    const modelsDir = join(repoRoot, "api/models");
    const files = readdirSync(modelsDir).filter((f) => f.endsWith(".py")).sort();
    const parsed = new Map(); // 类名 → info（含不带 __tablename__ 的 mixin）
    const allTables = new Map(); // 表名 → info
    for (const f of files) {
      const src = readFileSync(join(modelsDir, f), "utf8");
      for (const cls of parseModelFile(src, f)) {
        // 类名允许跨文件重名（human_input v1/v2 的 HumanInputForm 各指一张表）；表名必须唯一
        parsed.set(cls.name, cls);
        if (cls.tablename) {
          if (allTables.has(cls.tablename)) problems.push(`两个模型类声明同一张表 ${cls.tablename}`);
          allTables.set(cls.tablename, cls);
        }
      }
    }
    // 列继承用的 mixin（不带 __tablename__，本身不建表）
    const mixins = new Map();
    for (const name of ["DefaultFieldsMixin", "DefaultFieldsDCMixin", "AgentDefaultFieldsDCMixin"]) {
      const cls = parsed.get(name);
      if (!cls) problems.push(`找不到列 mixin ${name}`);
      else mixins.set(name, cls);
    }
    // 全景覆盖核对：模型里有、全景里没有的表（按约定不增删，交由汇报）
    const mapTables = new Set(sections.flatMap((s) => s.tables));
    for (const t of allTables.keys()) if (!mapTables.has(t)) selfCheck.modelOnly.push(t);

    // 列顺序照源码：mixin 的三列在前（SQLAlchemy 按逆 MRO 收集基类属性），随后是类自己的声明
    const buildColumns = (cls) => {
      const own = [];
      let mixinName = null;
      if (cls.bases.includes("AgentDefaultFieldsDCMixin")) mixinName = "AgentDefaultFieldsDCMixin";
      else if (cls.bases.includes("DefaultFieldsDCMixin")) mixinName = "DefaultFieldsDCMixin";
      else if (cls.bases.includes("DefaultFieldsMixin")) mixinName = "DefaultFieldsMixin";
      const mixinCls = mixinName ? mixins.get(mixinName) : null;
      if (mixinCls) for (const c of mixinCls.columns) own.push({ ...c, file: mixinCls.file, src: mixinCls.src, from: mixinName });
      for (const c of cls.columns) own.push({ ...c, file: cls.file, src: cls.src, from: null });
      return { cols: own, mixinName, mixinCls };
    };

    const defsByTable = new Map();
    for (const cls of allTables.values()) {
      const table = cls.tablename;
      const { cols, mixinName, mixinCls } = buildColumns(cls);
      // 先建列名集合，供约束引用校验与检查约束归属
      const colNameSet = new Set();
      const colMetas = cols.map((c) => {
        let name = c.attr;
        let typeTok = null;
        const call = c.call;
        const positional = call.args;
        let idx = 0;
        if (positional[0]?.[0]?.k === "str") {
          name = strValue(positional[0][0]);
          idx = 1;
        } else {
          const nameKw = call.kwargs.get("name");
          if (nameKw?.[0]?.k === "str") name = strValue(nameKw[0]);
        }
        const typeArg = positional[idx];
        if (typeArg) {
          const callee = callCallee(typeArg);
          if (callee !== "ForeignKey") typeTok = typeArg;
        }
        if (name !== c.attr) selfCheck.renamed.push(`${table}.${name}（${c.attr}）`);
        colNameSet.add(name);
        return { c, call, name, typeTok };
      });
      const constraints = parseTableArgs(cls, colNameSet, table, problems);

      // 主键：mapped_column(primary_key=True) ∪ PrimaryKeyConstraint
      const pk = constraints.find((c) => c.kind === "pk");
      const pkCols = new Set();
      for (const m of colMetas) if (m.call.kwargs.get("primary_key")?.[0]?.v === "True") pkCols.add(m.name);
      for (const c of pk?.cols ?? []) pkCols.add(c);

      // 唯一：UniqueConstraint（单列→带约束名；复合→只在索引格标）；mapped_column(unique=True) 按命名约定派生
      const singleUnique = new Map();
      const compositeUnique = [];
      for (const c of constraints) {
        if (c.kind !== "unique") continue;
        const name = c.name ?? convention.uq(table, c.cols);
        if (c.cols.length === 1) singleUnique.set(c.cols[0], name);
        else compositeUnique.push(c);
      }
      for (const m of colMetas) {
        if (m.call.kwargs.get("unique")?.[0]?.v === "True") singleUnique.set(m.name, convention.uq(table, [m.name]));
      }

      // 列的约束片段（先收集，索引与外键处理完后再渲染成单元格）
      const partsOf = new Map();
      for (const m of colMetas) partsOf.set(m.name, []);
      for (const m of colMetas) {
        const parts = partsOf.get(m.name);
        const call = m.call;
        if (pkCols.has(m.name)) parts.push(pk?.name ? `主键（\`${pk.name}\`）` : `主键（\`${convention.pk(table)}\`）`);
        const nullableKw = call.kwargs.get("nullable");
        const ann = m.c.ann ?? "";
        const hasNone = /(^|[|\[\s])None(\s*[|\]\s]|$)/.test(ann);
        const notNull = nullableKw ? nullableKw[0]?.v === "False" : !hasNone;
        if (notNull) parts.push("非空");
        const su = singleUnique.get(m.name);
        if (su) parts.push(`唯一（\`${su}\`）`);
        const d = defaults(call);
        for (const py of d.py) parts.push(`默认 \`${py}\`（Python 端）`);
        if (d.server) parts.push(`数据库端默认 \`${d.server}\``);
        if (d.onupdate) parts.push(`更新时刷新 \`${d.onupdate}\``);
        for (const fk of inlineFks(call)) parts.push(fk);
      }
      const tableChecks = [];
      const colChecks = new Map();
      for (const c of constraints) {
        if (c.kind !== "check") continue;
        const words = (c.expr.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? []).filter((w) => colNameSet.has(w));
        const uniq = [...new Set(words)];
        if (uniq.length === 1) colChecks.set(uniq[0], c);
        else tableChecks.push(c);
      }
      for (const [colName, ck] of colChecks) partsOf.get(colName)?.push(`检查 \`${ck.expr}\`（\`${ck.name}\`）`);
      // 表级 ForeignKeyConstraint 单列 → 挂列；复合 → 表注，并让每个参与列标出自己的目标
      const fkNotes = [];
      for (const c of constraints) {
        if (c.kind !== "fk") continue;
        if (!c.refs.length || c.cols.length !== c.refs.length || c.refs.some((r) => !r)) {
          problems.push(`${table} 的外键约束 ${c.name ?? "未命名"}：本地列与目标列对不上（(${c.cols.join(", ")}) → (${c.refs.join(", ")})），不能输出空目标`);
        }
        if (c.cols.length === 1) {
          let text = `外键 → \`${c.refs[0] ?? ""}\`（${c.name ?? "未命名"}）`;
          if (c.ondelete) text += `，ondelete ${c.ondelete}`;
          if (c.onupdate) text += `，onupdate ${c.onupdate}`;
          partsOf.get(c.cols[0])?.push(text);
        } else {
          fkNotes.push(`复合外键 ${c.name ?? "未命名"}：(${c.cols.join(", ")}) → (${c.refs.join(", ")})${c.ondelete ? `，ondelete ${c.ondelete}` : ""}${c.onupdate ? `，onupdate ${c.onupdate}` : ""}`);
          c.cols.forEach((colName, k) => {
            if (!c.refs[k]) return;
            let text = `复合外键 → \`${c.refs[k]}\`（\`${c.name ?? "未命名"}\`）`;
            if (c.ondelete) text += `，ondelete ${c.ondelete}`;
            if (c.onupdate) text += `，onupdate ${c.onupdate}`;
            partsOf.get(colName)?.push(text);
          });
        }
        for (const ref of c.refs ?? []) {
          const targetTable = ref.split(".")[0];
          if (!allTables.has(targetTable)) selfCheck.fkTargets.push(`${table} → ${ref}`);
        }
      }

      // 索引与复合唯一 → 列上的索引格 + 索引明细（单列唯一索引同时在约束格补「唯一」）
      const indexNotes = [];
      const inRowIndexes = [];
      for (const c of constraints) {
        if (c.kind !== "index" && !(c.kind === "unique" && c.cols.length > 1)) continue;
        // 未显式命名的按 api/models/engine.py 命名约定派生：ix 用「表_列0_列N_idx」（表达式列不参与命名），uq 用「表_首列_key」
        let derived = false;
        let name = c.name;
        if (!name) {
          derived = true;
          name = c.kind === "unique" ? convention.uq(table, c.cols) : `${table}_${c.cols.join("_")}_idx`;
        }
        const marks = [];
        const isUnique = c.kind === "unique" || c.unique;
        if (isUnique) marks.push("唯一");
        if (c.cols.length > 1) marks.push("复合");
        if (c.where) marks.push("带条件");
        if (c.ginOnly || c.using === "gin") marks.push("GIN，仅 PostgreSQL");
        const label = `\`${name}\`${marks.length ? `（${marks.join("，")}）` : ""}`;
        for (const col of c.cols ?? []) {
          const parts = partsOf.get(col);
          if (!parts) {
            problems.push(`${table}：索引 ${name} 引用未声明列 ${col}`);
            continue;
          }
          if (c.cols.length === 1 && isUnique && c.kind === "index" && !c.where && !c.ginOnly) parts.push("唯一");
        }
        // 索引格（渲染阶段再拼）
        const inRow = new Map();
        for (const col of c.cols ?? []) inRow.set(col, label);
        inRowIndexes.push({ inRow, note: indexNoteText(c, name, derived) });
      }
      function indexNoteText(c, name, derived) {
        if (!(c.cols.length > 1 || c.where || c.ginOnly || derived || c.exprs?.length)) return null;
        const notes = [];
        const isUnique = c.kind === "unique" || c.unique;
        if (derived) notes.push("源码未命名，名字按 api/models/engine.py 的命名约定派生");
        if (isUnique) notes.push(c.kind === "unique" ? "唯一约束" : "唯一");
        if (c.cols.length > 1) notes.push(`列：${c.cols.map((x) => `\`${x}\``).join("、")}`);
        if (c.exprs?.length) notes.push(`表达式列：${c.exprs.map((x) => `\`${esc(x)}\``).join("、")}`);
        if (c.where) notes.push(`条件：\`${esc(c.where)}\``);
        if (c.ginOnly || c.using === "gin") notes.push("仅 PostgreSQL 生成（其他方言该索引为 None）");
        return `\`${name}\`：${notes.join("；")}。`;
      }
      for (const { inRow, note } of inRowIndexes) {
        if (note) indexNotes.push(note);
      }

      // 类型与注释，渲染成单元格
      const defColumns = colMetas.map((m) => {
        let typeCell = m.typeTok ? exprText(m.typeTok) : null;
        if (!typeCell) {
          const ann0 = m.c.ann.replace(/^Mapped\[/, "").replace(/\]$/, "").trim();
          typeCell = ann0 === "int" ? "Integer（注解推导）" : `${ann0}（注解推导）`;
        }
        const commentKw = m.call.kwargs.get("comment");
        const comment = commentKw ? commentText(commentKw) : "";
        const indexLabels = [];
        for (const { inRow } of inRowIndexes) {
          const l = inRow.get(m.name);
          if (l && !indexLabels.includes(l)) indexLabels.push(l);
        }
        return {
          name: m.name,
          field: m.c.attr,
          type: typeCell,
          constraint: esc(partsOf.get(m.name).join("；")),
          index: indexLabels.join(" "),
          comment,
        };
      });

      // 表注
      const notes = [];
      if (mixinName && mixinCls) notes.push(`\`id\`、\`created_at\`、\`updated_at\` 三列继承自 ${mixinName}（\`api/models/${mixinCls.file}:${mixinCls.headerLine}-${mixinCls.endLine}\`）。`);
      for (const n of fkNotes) notes.push(n + "。");
      if (tableChecks.length) {
        notes.push(`多列检查约束：${tableChecks.map((c) => `\`${esc(c.expr)}\`（\`${c.name}\`）`).join("；")}。`);
      }

      defsByTable.set(table, {
        table,
        source: { file: `api/models/${cls.file}`, start: cls.headerLine, end: cls.endLine },
        label: `模型类 \`${cls.name}\``,
        columns: defColumns,
        indexNotes: indexNotes.length ? indexNotes : undefined,
        relations: cls.relationships.length
          ? cls.relationships.map((r) =>
              r.quoted ? `\`${r.attr}\` → relationship("${r.target}")` : `\`${r.attr}\` → relationship(${r.target})`
            )
          : undefined,
        note: notes.length ? notes.join(" ") : undefined,
      });
    }

    // 模型口径之外的补充
    const migDef = migrationOnlyTableDef(repoRoot, problems);
    if (migDef) defsByTable.set(migDef.table, migDef);

    // 按全景分节输出
    const out = new Map();
    for (const s of sections) {
      const defs = [];
      for (const t of s.tables) {
        const d = defsByTable.get(t);
        if (!d) {
          problems.push(`全景里的 ${t} 在 api/models/ 里找不到模型类（按 __tablename__ 对拍）`);
          continue;
        }
        defs.push(d);
      }
      out.set(s.title, defs);
    }
    return out;
  },
  crossCheck: (bySection) => {
    const messages = [];
    const total = [...bySection.values()].reduce((n, ds) => n + ds.length, 0);
    const cols = [...bySection.values()].reduce((n, ds) => n + ds.reduce((m, d) => m + d.columns.length, 0), 0);
    messages.push(`模型侧：${total} 张表、${cols} 列；显式改名 ${selfCheck.renamed.length} 处${selfCheck.renamed.length ? "：" + selfCheck.renamed.join("；") : ""}`);
    messages.push(`外键指向模型之外的表 ${selfCheck.fkTargets.length} 个${selfCheck.fkTargets.length ? "：" + selfCheck.fkTargets.join("；") : ""}`);
    messages.push(`模型里有、全景里没有的表 ${selfCheck.modelOnly.length} 个${selfCheck.modelOnly.length ? "：" + selfCheck.modelOnly.join("、") : ""}`);
    messages.push(...migrationDiffMessages(bySection));
    return messages;
  },
});

// ---------- 模型口径之外的补充 ----------
// tenant_credit_pools 只由迁移 api/migrations/versions/2025_12_25_1039-7df29de0f6be_add_credit_pool.py 建表，
// api/models 下没有模型类（api/migrations/env.py 的 include_object 也把它标注为 retired 的迁移/回滚产物）。
// 这张表从迁移 upgrade 的 create_table 取列定义，照录 PostgreSQL 分支；列的格式与模型表一致
// （迁移列没有 Python 属性名，「Python 字段」格填列名本身）。
function migrationOnlyTableDef(repoRoot, problems) {
  const file = "api/migrations/versions/2025_12_25_1039-7df29de0f6be_add_credit_pool.py";
  let text;
  try {
    text = readFileSync(join(repoRoot, file), "utf8");
  } catch {
    problems.push(`模型口径之外的补充：找不到迁移文件 ${file}`);
    return null;
  }
  const lines = text.split("\n");
  // upgrade() 里第一个 create_table('tenant_credit_pools' 是 PostgreSQL 分支，else 分支跟在后面
  const startIdx = lines.findIndex((l) => /op\.create_table\('tenant_credit_pools'/.test(l));
  if (startIdx < 0) {
    problems.push("模型口径之外的补充：迁移里找不到 tenant_credit_pools 的建表语句");
    return null;
  }
  let depth = 0;
  let endIdx = startIdx;
  for (let j = startIdx; j < lines.length; j++) {
    for (const ch of lines[j]) {
      if (ch === "(") depth++;
      else if (ch === ")") depth--;
    }
    if (depth <= 0 && j > startIdx) {
      endIdx = j;
      break;
    }
  }
  const columns = [];
  let pkName = null;
  const pkCols = [];
  for (let j = startIdx; j <= endIdx; j++) {
    const line = lines[j];
    const col = /^\s*sa\.Column\('([a-z_0-9]+)',\s*(.+)\),?\s*$/.exec(line);
    if (col) {
      const [, name, restAll] = col;
      // 类型实参到第一个顶层逗号为止
      let d = 0;
      let comma = -1;
      for (let k = 0; k < restAll.length; k++) {
        const ch = restAll[k];
        if (ch === "(") d++;
        else if (ch === ")") d--;
        else if (ch === "," && d === 0) {
          comma = k;
          break;
        }
      }
      let type = restAll.slice(0, comma).trim().replace(/^models\.types\./, "");
      if (/\(\s*\)$/.test(type)) type = type.replace(/\(\s*\)$/, ""); // StringUUID() → StringUUID，与模型侧写法一致
      const kw = restAll.slice(comma + 1);
      const parts = [];
      const nullable = /nullable\s*=\s*False/.test(kw);
      if (nullable) parts.push("非空");
      const sv = /server_default\s*=\s*('.*'|sa\.text\(.*\)|sa\.func\.\w+\(\))/.exec(kw)?.[1];
      if (sv) parts.push(`数据库端默认 \`${sv}\``);
      columns.push({ name, field: name, type, parts, index: "", comment: "" });
      continue;
    }
    const pk = /sa\.PrimaryKeyConstraint\('([a-z_0-9]+)'(?:.*?name\s*=\s*['"]([a-z_0-9]+)['"])?\)/.exec(line);
    if (pk) {
      pkCols.push(pk[1]);
      pkName = pk[2] ?? null;
    }
  }
  // 该表的两条单列索引在紧随其后的 batch_alter_table 里创建
  const indexCells = new Map();
  const indexLines = [];
  for (let j = endIdx; j < lines.length && j < endIdx + 12; j++) {
    const m = /batch_op\.create_index\('([a-z_0-9]+)',\s*\['([a-z_0-9]+)'\]/.exec(lines[j]);
    if (m) {
      indexCells.set(m[2], `\`${m[1]}\``);
      indexLines.push(j + 1);
    }
  }
  for (const c of columns) {
    const parts = [];
    if (pkCols.includes(c.name)) parts.push(pkName ? `主键（\`${pkName}\`）` : `主键（\`${convention.pk("tenant_credit_pools")}\`）`);
    parts.push(...c.parts);
    c.constraint = esc(parts.join("；"));
    delete c.parts;
    const idx = indexCells.get(c.name);
    if (idx) c.index = idx;
  }
  const note =
    "本表不在 api/models 里，仅由迁移 7df29de0f6be 的 upgrade 建表（api/migrations/env.py 的 include_object 把它标为 retired 的迁移/回滚产物，autogenerate 对比时忽略）。upgrade 有 PostgreSQL 与其他数据库两个分支，这里照录 PostgreSQL 分支；其他分支的差异是 `id` 无数据库端默认、`created_at`/`updated_at` 的默认写法为 `sa.func.current_timestamp()`。两条单列索引在该建表块之后的 batch_alter_table 里创建。";
  return {
    table: "tenant_credit_pools",
    source: { file, start: startIdx + 1, end: endIdx + 1 },
    label: "迁移 create_table（模型无对应类，PostgreSQL 分支）",
    columns,
    note,
  };
}

// ---------- 小工具 ----------
function callCallee(argTokens) {
  for (let i = 0; i < argTokens.length; i++) {
    if (argTokens[i].v === "(") return argTokens[i - 1]?.k === "w" ? argTokens[i - 1].v : null;
  }
  return null;
}

function defaults(call) {
  const py = [];
  let server = null;
  let onupdate = null;
  const seen = new Set();
  const add = (kw) => {
    if (!kw) return;
    const text = exprText(kw);
    if (text === "None") return; // default=None 只是 dataclass 占位，不产生默认
    if (seen.has(text)) return;
    seen.add(text);
    py.push(text);
  };
  add(call.kwargs.get("insert_default"));
  add(call.kwargs.get("default"));
  add(call.kwargs.get("default_factory"));
  // server_default=None / null() 是「没有数据库端默认值」，不是一个默认值；onupdate 同理
  const noDefault = (node) => {
    if (!node) return "";
    const text = exprText(node);
    return text === "None" || /^(sa\.)?null\(\)$/.test(text) ? "" : text;
  };
  const sv = noDefault(call.kwargs.get("server_default"));
  if (sv) server = sv;
  const ou = noDefault(call.kwargs.get("onupdate"));
  if (ou) onupdate = ou;
  return { py, server, onupdate };
}

function inlineFks(call) {
  const parts = [];
  for (const arg of call.args) {
    if (callCallee(arg) !== "ForeignKey") continue;
    const target = arg.find((t) => t.k === "str");
    if (!target) continue;
    let text = `外键 → \`${strValue(target)}\``;
    const od = call.kwargs.get("ondelete");
    const ou = call.kwargs.get("onupdate");
    if (od?.[0]?.k === "str") text += `（ondelete ${strValue(od[0])}）`;
    if (ou?.[0]?.k === "str") text += `（onupdate ${strValue(ou[0])}）`;
    parts.push(text);
  }
  return parts;
}

function commentText(tokens) {
  // comment=( "a" "b" ) 的隐式拼接，或单个字符串
  const parts = [];
  for (const t of tokens) {
    if (t.k !== "str") break;
    parts.push(strValue(t));
  }
  return parts.join("").trim();
}

// ---------- 交叉校验：与 Alembic 迁移做双向列比对 ----------
// 迁移是独立来源：新装库由 flask_migrate.upgrade() 把整条迁移链跑出来。这里对抽样表收集
// 「建表列 + 后来 add 的列 − 后来 drop 的列（含 rename 携带）」，与模型列对拍。
function migrationDiffMessages(bySection) {
  const repoRoot = process.argv[2] ?? "";
  const versionsDir = join(repoRoot, "api/migrations/versions");
  let files;
  try {
    files = readdirSync(versionsDir).filter((f) => f.endsWith(".py")).sort();
  } catch {
    return ["交叉校验：找不到 api/migrations/versions，跳过"];
  }
  // 抽样：覆盖各子域的核心表、新模块与最复杂的 workflow_node_executions
  const SAMPLE = [
    "tenants", "accounts", "tenant_account_joins", "operation_logs", "personal_access_tokens",
    "apps", "app_model_configs", "api_tokens", "dataset_api_token_bindings", "upload_files",
    "providers", "provider_credentials", "provider_models", "conversations", "messages", "message_feedbacks",
    "end_users", "datasets", "documents", "document_segments", "child_chunks", "embeddings",
    "workflows", "workflow_runs", "workflow_node_executions", "workflow_node_execution_offload",
    "workflow_conversation_variables", "workflow_draft_variables", "workflow_pauses", "workflow_version_counters",
    "trigger_subscriptions", "workflow_trigger_logs", "tool_builtin_providers", "tool_api_providers",
    "datasource_providers", "data_source_oauth_bindings", "agents", "agent_config_drafts",
    "hitlv2_forms", "hitlv2_deliveries", "external_agent_heads", "knowledge_fs_control_spaces",
    "dify_builder_sessions", "evaluation_runs", "celery_taskmeta", "im_message_event",
  ];
  const mig = new Map(); // 表名 → Set(列)
  const ensure = (t) => {
    if (!mig.has(t)) mig.set(t, new Set());
    return mig.get(t);
  };
  // 文本里的简单常量（ORIGIN_COLUMN = "…"）与「列变量」（column = sa.Column("…"…)），供间接写法解析
  const constText = (text, name) => {
    const m = new RegExp(`\\b${name}\\s*=\\s*['"]([^'"]+)['"]`).exec(text);
    return m?.[1] ?? null;
  };
  const firstLiteralOf = (text, name) => {
    // NAME = "end_users" 或 NAME = SomeSpec(\n "end_users", … → 取第一个字符串字面量（表名）
    const m = new RegExp(`\\b${name}\\s*=\\s*['"]([^'"]+)['"]`).exec(text);
    if (m) return m[1];
    const call = new RegExp(`\\b${name}\\s*=\\s*[A-Za-z_][\\w.]*\\(\\s*['"]([a-z_0-9]+)['"]`).exec(text);
    return call?.[1] ?? null;
  };
  const varColumnName = (text, name) => {
    const m = new RegExp(`\\b${name}\\s*=\\s*(?:sa\\.)?Column\\(\\s*['"]([a-z_0-9]+)['"]`).exec(text);
    return m?.[1] ?? null;
  };
  // 迁移按 down_revision 链做拓扑排序（文件名的字典序不是执行顺序，merge 点用元组 down_revision）
  const revisionOf = new Map(); // revision id → 文件
  const parentsOf = new Map(); // 文件 → 父 revision 数组
  for (const f of files) {
    const text = readFileSync(join(versionsDir, f), "utf8");
    const rev = /^\s*revision\s*=\s*['"]([^'"]+)['"]/m.exec(text)?.[1];
    if (!rev) continue;
    revisionOf.set(rev, f);
    const downLine = /^\s*down_revision\s*=\s*(.+)$/m.exec(text)?.[1] ?? "";
    const parents = [...downLine.matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]);
    parentsOf.set(f, parents);
  }
  const ordered = [];
  {
    // Kahn 拓扑排序：父迁移（down_revision）先于子迁移
    const childrenOf = new Map();
    const pending = new Map();
    for (const [rev, f] of revisionOf) {
      const parents = (parentsOf.get(f) ?? []).filter((p) => revisionOf.has(p));
      pending.set(f, parents.length);
      for (const p of parents) {
        const pf = revisionOf.get(p);
        if (!childrenOf.has(pf)) childrenOf.set(pf, []);
        childrenOf.get(pf).push(f);
      }
    }
    const queue = [...revisionOf.values()].filter((f) => pending.get(f) === 0);
    while (queue.length) {
      const f = queue.shift();
      ordered.push(f);
      for (const child of childrenOf.get(f) ?? []) {
        const left = pending.get(child) - 1;
        pending.set(child, left);
        if (left === 0) queue.push(child);
      }
    }
    if (ordered.length !== revisionOf.size) {
      return ["交叉校验：迁移链拓扑排序不完整（revision 缺失或成环），跳过列比对"];
    }
  }
  let filesScanned = 0;
  // 跨文件常量：api/migrations/ 顶层的辅助模块（ORIGIN_COLUMN 等从那里 import）
  const helperTexts = (() => {
    try {
      return readdirSync(join(repoRoot, "api/migrations")).filter((x) => x.endsWith(".py")).map((x) => readFileSync(join(repoRoot, "api/migrations", x), "utf8")).join("\n");
    } catch {
      return "";
    }
  })();
  const constOf = (scopeText, name) => constText(scopeText, name) ?? constText(helperTexts, name);
  for (const f of ordered) {
    const text = readFileSync(join(versionsDir, f), "utf8");
    filesScanned++;
    // 按顶层 def 切块：从 upgrade() 出发做调用可达性，只保留 upgrade 会执行的块；
    // downgrade 与它专属的辅助函数是逆操作，混进来会把加的列又减掉
    const allLines = text.split("\n");
    const defRanges = [];
    for (let k = 0; k < allLines.length; k++) {
      if (/^def /.test(allLines[k])) {
        let e = allLines.length;
        for (let m = k + 1; m < allLines.length; m++) {
          if (/^(def |class )/.test(allLines[m])) {
            e = m;
            break;
          }
        }
        defRanges.push({ start: k, end: e, name: /^def (\w+)/.exec(allLines[k])[1] });
        k = e - 1;
      }
    }
    const upRange = defRanges.find((r) => r.name === "upgrade");
    if (!upRange || !defRanges.some((r) => r.name === "downgrade")) continue;
    const keep = new Set(["upgrade"]);
    const worklist = [upRange];
    while (worklist.length) {
      const r = worklist.pop();
      const body = allLines.slice(r.start, r.end).join("\n");
      for (const other of defRanges) {
        if (keep.has(other.name)) continue;
        if (new RegExp(`\\b${other.name}\\s*\\(`).test(body)) {
          keep.add(other.name);
          worklist.push(other);
        }
      }
    }
    const lines = defRanges.filter((r) => keep.has(r.name)).flatMap((r) => allLines.slice(r.start, r.end));
    let batchTable = null;
    let batchAlias = "batch_op";
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      // create_table 的表名与左括号可能不同行
      let create = /op\.create_table\(\s*['"]([a-z_0-9]+)['"]/.exec(line);
      if (!create && /op\.create_table\(\s*$/.test(line) && lines[i + 1]) {
        const next = /['"]([a-z_0-9]+)['"]/.exec(lines[i + 1]);
        if (next) create = next;
      }
      if (create) {
        const cols = ensure(create[1]);
        let depth = 0;
        let j = i;
        for (; j < lines.length; j++) {
          for (const ch of lines[j]) {
            if (ch === "(") depth++;
            else if (ch === ")") depth--;
          }
          collectCols(lines, j, cols);
          if (depth <= 0 && j > i) break;
        }
        continue;
      }
      const rename = /op\.rename_table\(\s*['"]([a-z_0-9]+)['"]\s*,\s*['"]([a-z_0-9]+)['"]\s*\)/.exec(line);
      if (rename) {
        mig.set(rename[2], ensure(rename[1]));
        continue;
      }
      const withBatch = /op\.batch_alter_table\(\s*(?:['"]([a-z_0-9]+)['"]|([A-Za-z_]\w*(?:\.table)?))[^)]*\)\s*(?:as\s*(\w+))?/.exec(line);
      if (withBatch) {
        if (withBatch[1]) batchTable = withBatch[1];
        else {
          const base = withBatch[2].replace(/\.table$/, "");
          batchTable = constOf(text, base) ?? firstLiteralOf(text, base) ?? firstLiteralOf(helperTexts, base);
        }
        if (withBatch[3]) batchAlias = withBatch[3];
      }
      // add_column / drop_column 的实参可能折行；alter_column 改列名
      const block = (re) => {
        if (!re.test(line)) return null;
        let depth = 0;
        let buf = "";
        let k = i;
        for (; k < lines.length && k < i + 12; k++) {
          buf += " " + lines[k];
          for (const ch of lines[k]) {
            if (ch === "(") depth++;
            else if (ch === ")") depth--;
          }
          if (depth <= 0) break;
        }
        i = k;
        return buf;
      };
      // (?<![\w.]) 防止 op.add_column( 匹配到 batch_op.add_column( 的尾部
      const addOp = block(/(?<![\w.])op\.add_column\(/);
      if (addOp) {
        const direct = /op\.add_column\(\s*['"]([a-z_0-9]+)['"]\s*,\s*(?:sa\.)?Column\(\s*['"]([a-z_0-9]+)['"]/.exec(addOp);
        if (direct) {
          ensure(direct[1]).add(direct[2]);
        } else {
          // op.add_column("表", sa.Column(CONSTANT, …))：列名来自大写常量
          const m = /op\.add_column\(\s*['"]([a-z_0-9]+)['"]\s*,\s*(?:sa\.)?Column\(\s*([A-Z_][A-Z0-9_]*)/.exec(addOp);
          if (m) {
            const name = constOf(text, m[2]);
            if (name) ensure(m[1]).add(name);
          } else {
            // op.add_column(SPEC.table, columnVar)：表与列名都来自常量/变量
            const v = /op\.add_column\(\s*([A-Z_][A-Z0-9_]*)\.table\s*,\s*([a-z_]\w*)\s*\)/.exec(addOp);
            if (v) {
              const table = constOf(text, v[1]) ?? firstLiteralOf(text, v[1]) ?? firstLiteralOf(helperTexts, v[1]);
              const col = varColumnName(text, v[2]) ?? varColumnName(helperTexts, v[2]);
              if (table && col) ensure(table).add(col);
            }
          }
        }
      }
      const addBatch = block(new RegExp(`${batchAlias}\\.add_column\\(`));
      if (addBatch && batchTable) {
        const m = /Column\(\s*['"]([a-z_0-9]+)['"]/.exec(addBatch) ?? (() => {
          const v = /Column\(\s*([A-Z_][A-Z0-9_]*)/.exec(addBatch);
          if (!v) return null;
          const name = constOf(text, v[1]);
          return name ? [null, name] : null;
        })();
        if (m) ensure(batchTable).add(m[1]);
      }
      const dropOp = block(/(?<![\w.])op\.drop_column\(/);
      if (dropOp) {
        const m = /op\.drop_column\(\s*['"]([a-z_0-9]+)['"]\s*,\s*['"]([a-z_0-9]+)['"]/.exec(dropOp);
        if (m) ensure(m[1]).delete(m[2]);
      }
      const dropBatch = block(new RegExp(`${batchAlias}\\.drop_column\\(`));
      if (dropBatch && batchTable) {
        const m = /drop_column\(\s*['"]([a-z_0-9]+)['"]/.exec(dropBatch);
        if (m) ensure(batchTable).delete(m[1]);
      }
      const alterOp = block(/alter_column\(/);
      if (alterOp) {
        const renameM = /new_column_name\s*=\s*['"]([a-z_0-9]+)['"]/.exec(alterOp);
        if (renameM) {
          // op.alter_column("表", "旧列", new_column_name="新列")；batch 版在 batchTable 上改"旧列"
          const full = /alter_column\(\s*['"]([a-z_0-9]+)['"]\s*,\s*['"]([a-z_0-9]+)['"]/.exec(alterOp);
          const table = full ? full[1] : batchTable;
          const old = full ? full[2] : alterOp.match(/alter_column\(\s*['"]([a-z_0-9]+)['"]/)?.[1];
          if (table && old) {
            const cols = ensure(table);
            if (cols.delete(old)) cols.add(renameM[1]);
          }
        }
      }
    }
  }
  function collectCols(lines, i, cols) {
    const line = lines[i];
    // Column( 与列名可能不同行
    const m = /(?:sa\.)?Column\(\s*['"]([a-z_0-9]+)['"]|_uuid_column\(\s*['"]([a-z_0-9]+)['"]/.exec(line) ?? (/Column\(\s*$/.test(line) && lines[i + 1] ? /['"]([a-z_0-9]+)['"]/.exec(lines[i + 1]) : null);
    if (m) cols.add(m[1] ?? m[2]);
    if (/_timestamps\(\)/.test(line)) {
      cols.add("created_at");
      cols.add("updated_at");
    }
  }
  const modelCols = new Map();
  for (const defs of bySection.values()) for (const d of defs) modelCols.set(d.table, d.columns.map((c) => c.name));
  let compared = 0;
  const diffs = [];
  for (const t of SAMPLE) {
    const mcols = modelCols.get(t);
    if (!mcols) continue;
    compared++;
    const gcols = mig.get(t);
    if (!gcols) {
      diffs.push(`${t}：迁移里没有 create_table 记录，模型 ${mcols.length} 列`);
      continue;
    }
    const onlyModel = mcols.filter((c) => !gcols.has(c));
    const onlyMig = [...gcols].filter((c) => !mcols.includes(c));
    if (onlyModel.length || onlyMig.length) diffs.push(`${t}：仅模型有 [${onlyModel.join(", ")}]；仅迁移有 [${onlyMig.join(", ")}]`);
  }
  return [`交叉校验：按迁移链拓扑序扫了 ${filesScanned} 个迁移文件，抽样对拍 ${compared}/${SAMPLE.length} 张表的列集合`, ...diffs.map((d) => `  ${d}`)];
}
