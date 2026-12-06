#!/usr/bin/env node
// 从 Redmine 的 Rails 迁移里重放出每张表的最终定义，写成建模库的「表结构」文件。
// 用法：
//   node skills/playbook-data-modeling/scripts/extract/pm-redmine.mjs <源码根目录>
// 源码根目录是 redmine/redmine 在 commit 59a66ef 上的快照根（db/、test/ 在它下面）。
// Redmine 没有 db/schema.rb：表结构由 db/migrate/ 的 332 个迁移累积而成（001_setup.rb 起 24 张，
// 之后 add_column / change_column / change_column_default / rename_column / remove_column /
// add_index / remove_index / add_foreign_key / drop_table 按迁移顺序演进）。本脚本按迁移序号
// 重放这些操作，重建每张表的最终列定义；每张表的「来源」指向建表迁移的 create_table 块，
// 其后改过它的迁移按文件整理进表的说明。类型按 ActiveRecord 的 MySQL 方言说明（Redmine 支持
// mysql2/pg/sqlite3，迁移里按 Redmine::Database 分支的方言专属操作注明方言）。
// Redmine 是 GPL 项目：本脚本只照录列名、类型、约束、索引这些事实，不复制迁移代码。
// 读全景、校验覆盖、写文件由 _shared.mjs 负责。
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { emit, esc } from "./_shared.mjs";

const MIGRATE_DIR = "db/migrate";
const FIXTURES_DIR = "test/fixtures";

const SECTION_SLUGS = {
  "项目与模块域": "projects-and-modules",
  "身份与凭据域": "identity",
  "成员与权限域": "members-and-roles",
  "工单域": "work-items",
  "自定义字段域": "custom-fields",
  "附件与文档域": "attachments-and-documents",
  "查询域": "queries",
  "代码集成域": "repositories-and-changesets",
  "Wiki 与协作内容域": "wiki-and-collaboration",
  "配置与枚举域": "settings-and-enumerations",
  "数据导入域": "imports",
  "集成与扩展域": "integrations",
  其他: "misc",
};

// ---------- Ruby 行级词法（这个迁移库用到的子集：注释、单双引号字符串、符号、名字、数字、标点） ----------
function tokenize(line) {
  const toks = [];
  let i = 0;
  while (i < line.length) {
    const c = line[i];
    if (c === " " || c === "\t") i++;
    else if (c === "#") break;
    else if (c === "'" || c === '"') {
      const start = i++;
      while (i < line.length && line[i] !== c) {
        if (line[i] === "\\") i++;
        i++;
      }
      i++;
      toks.push({ k: "str", v: line.slice(start + 1, i - 1) });
    } else if (c === ":" && /[A-Za-z_]/.test(line[i + 1] ?? "")) {
      let j = i + 1;
      while (j < line.length && /[A-Za-z0-9_?!]/.test(line[j])) j++;
      toks.push({ k: "sym", v: line.slice(i + 1, j) });
      i = j;
    } else if (/[A-Za-z_]/.test(c)) {
      let j = i;
      while (j < line.length && /[A-Za-z0-9_?!]/.test(line[j])) j++;
      toks.push({ k: "w", v: line.slice(i, j) });
      i = j;
    } else if (/[0-9]/.test(c)) {
      let j = i;
      while (j < line.length && /[0-9]/.test(line[j])) j++;
      toks.push({ k: "n", v: Number(line.slice(i, j)) });
      i = j;
    } else if (c === "=" && line[i + 1] === ">") {
      toks.push({ k: "p", v: "=>" });
      i += 2;
    } else if (c === "|" && line[i + 1] === "|") {
      toks.push({ k: "p", v: "||" });
      i += 2;
    } else if (c === "&" && line[i + 1] === "&") {
      toks.push({ k: "p", v: "&&" });
      i += 2;
    } else {
      toks.push({ k: "p", v: c });
      i++;
    }
  }
  return toks;
}

const firstTok = (line) => tokenize(line)[0] ?? null;
const isBlankOrComment = (line) => {
  const t = line.trim();
  return t === "" || t.startsWith("#");
};
const indentOf = (line) => line.length - line.trimStart().length;

// 把一段正文按 Ruby 块结构收成语义项：语句 / if·unless 块 / 局部赋值
function parseBody(lines, from, to) {
  const items = [];
  let i = from;
  while (i < to) {
    if (isBlankOrComment(lines[i])) {
      i++;
      continue;
    }
    const toks = tokenize(lines[i]);
    const head = toks[0];
    if (head?.k === "w" && ["if", "unless"].includes(head.v)) {
      // 块式 if/unless：children 到配平的 end
      const end = matchEnd(lines, i);
      items.push({
        type: "if",
        keyword: head.v,
        cond: lines[i].trim().replace(/^(if|unless)\s+/, ""),
        children: parseBody(lines, i + 1, end),
        start: i,
        end,
      });
      i = end + 1;
      continue;
    }
    if (head?.k === "w" && head.v === "end") {
      i++;
      continue;
    }
    if (head?.k === "w" && toks[1]?.k === "p" && toks[1].v === "=") {
      // 局部变量赋值：max_size = 16.megabytes（可能多行续行）
      const start = i;
      let raw = stripComment(lines[i]);
      while (continueStatement(lines[i], raw) && i + 1 < to) {
        i++;
        raw += " " + stripComment(lines[i]);
      }
      const eq = raw.indexOf("=");
      items.push({ type: "assign", name: head.v, expr: raw.slice(eq + 1).trim(), start, end: i });
      i++;
      continue;
    }
    // 语句：跨行续到括号配平且行尾无逗号
    const start = i;
    let raw = stripComment(lines[i]);
    while (continueStatement(lines[i], raw) && i + 1 < to) {
      i++;
      raw += " " + stripComment(lines[i]);
    }
    // create_table … do |t| 块：children 到配平的 end
    if (/\bdo\s*(\|[^|]*\|)?\s*$/.test(raw.trim())) {
      const end = matchEnd(lines, i);
      items.push({ type: "block", raw, children: parseBody(lines, i + 1, end), start, end });
      i = end + 1;
      continue;
    }
    items.push({ type: "stmt", raw, start, end: i });
    i++;
  }
  return items;
}

const stripComment = (line) => {
  let inQ = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQ) {
      if (c === "\\") i++;
      else if (c === inQ) inQ = null;
    } else if (c === "'" || c === '"') inQ = c;
    else if (c === "#") return line.slice(0, i);
  }
  return line;
};

const continueStatement = (line, rawSoFar) => {
  const trimmed = stripComment(line).trim();
  if (/\bdo\s*(\|[^|]*\|)?\s*$/.test(trimmed)) return false;
  if (trimmed.endsWith(",")) return true;
  // 括号未配平则续行
  let depth = 0;
  let inQ = null;
  for (let i = 0; i < rawSoFar.length; i++) {
    const c = rawSoFar[i];
    if (inQ) {
      if (c === "\\") i++;
      else if (c === inQ) inQ = null;
      continue;
    }
    if (c === "'" || c === '"') inQ = c;
    else if ("([{".includes(c)) depth++;
    else if (")]}".includes(c)) depth--;
  }
  return depth > 0;
};

// 从 from 行起，找与它所在块配平的 end 行号（from 行自身是块的开头）
function matchEnd(lines, from) {
  let depth = 0;
  for (let i = from; i < lines.length; i++) {
    if (isBlankOrComment(lines[i])) continue;
    const head = firstTok(lines[i]);
    const trimmed = stripComment(lines[i]).trim();
    const opensBlock = head?.k === "w" && ["if", "unless", "def", "case", "begin", "while", "class", "module"].includes(head.v);
    if (head?.k === "w" && head.v === "end") {
      depth--;
      if (depth === 0) return i;
    } else if (opensBlock || /do\s*(\|[^|]*\|)?\s*$/.test(trimmed)) {
      depth++;
    }
  }
  return lines.length - 1;
}

// ---------- 语句实参解析 ----------
// 按顶层逗号切开（括号/引号内的逗号不算），再逐个识别：符号、字符串、数字、布尔、nil、数组、key: value、:key => value、表达式
function splitArgs(text) {
  const parts = [];
  let depth = 0;
  let inQ = null;
  let cur = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      cur += c;
      if (c === "\\") {
        cur += text[++i] ?? "";
      } else if (c === inQ) inQ = null;
      continue;
    }
    if (c === "'" || c === '"') {
      inQ = c;
      cur += c;
    } else if ("([{".includes(c)) {
      depth++;
      cur += c;
    } else if (")]}".includes(c)) {
      depth--;
      cur += c;
    } else if (c === "," && depth === 0) {
      parts.push(cur.trim());
      cur = "";
    } else cur += c;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

function parseValue(text) {
  const t = text.trim();
  let m;
  if ((m = /^:([A-Za-z_][A-Za-z0-9_?!]*)$/.exec(t))) return { kind: "sym", v: m[1] };
  if ((m = /^'((?:[^'\\]|\\.)*)'$/.exec(t)) || (m = /^"((?:[^"\\]|\\.)*)"$/.exec(t))) return { kind: "str", v: m[1].replace(/\\(["']|\\)/g, "$1") };
  if (/^\d+$/.test(t)) return { kind: "num", v: Number(t) };
  if (t === "true") return { kind: "bool", v: true };
  if (t === "false") return { kind: "bool", v: false };
  if (t === "nil") return { kind: "nil", v: null };
  if ((m = /^\[(.*)\]$/s.exec(t))) return { kind: "array", v: splitArgs(m[1]).map(parseValue) };
  if ((m = /^([A-Za-z_][A-Za-z0-9_]*):(.+)$/s.exec(t)) && !/^[A-Za-z_][A-Za-z0-9_]*\s*=>/.test(t)) return { kind: "opt", k: m[1], v: parseValue(m[2]) };
  if ((m = /^:([A-Za-z_][A-Za-z0-9_?!]*)\s*=>\s*(.+)$/s.exec(t))) return { kind: "opt", k: m[1], v: parseValue(m[2]) };
  if ((m = /^(\d+)\.(megabytes|kilobytes|bytes)$/.exec(t))) return { kind: "num", v: m[1] * (m[2] === "megabytes" ? 1048576 : m[2] === "kilobytes" ? 1024 : 1) };
  return { kind: "var", v: t };
}

// 语句头：名字 + 实参
function parseCall(raw) {
  const m = /^([A-Za-z_][A-Za-z0-9_?!]*(?:\.[A-Za-z_][A-Za-z0-9_?!]*)*)\s*(\(|\s)\s*([\s\S]*)$/.exec(raw.trim());
  if (!m) return null;
  let rest = m[3].trim();
  if (m[2] === "(") {
    // 上面的正则把左括号当成分隔符吃掉了，右括号还留在实参末尾：从深度 1 开始扫，回到 0 的那个右括号就是调用的结尾。
    // 不剥掉它，最后一个实参或选项的值会带着 ")" 解析失败（如 add_foreign_key(…, column: :application_id)）
    let depth = 1;
    for (let i = 0; i < rest.length; i++) {
      if ("([{".includes(rest[i])) depth++;
      else if (")]}".includes(rest[i])) {
        depth--;
        if (depth === 0) {
          rest = rest.slice(0, i);
          break;
        }
      }
    }
  }
  if (rest.startsWith("(")) {
    // 配平的外层括号整体包住全部实参时才剥掉
    let depth = 0;
    let stripped = null;
    for (let i = 0; i < rest.length; i++) {
      if ("([{".includes(rest[i])) depth++;
      else if (")]}".includes(rest[i])) {
        depth--;
        if (depth === 0) {
          if (i === rest.length - 1) stripped = rest.slice(1, -1);
          break;
        }
      }
    }
    if (stripped !== null) rest = stripped;
  }
  const args = [];
  const opts = {};
  let trailing = false;
  for (const part of splitArgs(rest)) {
    const v = parseValue(part);
    if (v.kind === "opt") opts[v.k] = v.v;
    else if (!trailing) args.push(v);
  }
  return { name: m[1], args, opts };
}

// 后缀修饰：`stmt if cond` / `stmt unless cond`
function splitPostfix(raw) {
  const m = /\s+(if|unless)\s+(.+)$/.exec(raw.trim());
  if (!m) return { raw: raw.trim(), cond: null, negate: false };
  // 确保不是块式 if（块式以 if 开头，不会走到这里）；也不是字符串里的 if
  const before = raw.slice(0, m.index);
  let inQ = null;
  for (const c of before) {
    if (inQ) inQ = c === inQ ? null : inQ;
    else if (c === "'" || c === '"') inQ = c;
  }
  if (inQ) return { raw: raw.trim(), cond: null, negate: false };
  return { raw: before.trim(), cond: m[2].trim(), negate: m[1] === "unless" };
}

// ---------- 状态与迁移回放 ----------
// 表：{ name, cols: [{name, type, limit, default, null, precision, scale, pk, auto, refs, refsCol, note}],
//       indexes: Map(name → {name, cols, unique, expr, dialect}), fks, createRef, notes, version }
// 值求值：局部变量 → 数字/字符串；求不出的返回 undefined 并记进 unresolved
function makeState() {
  return { tables: new Map(), vars: new Map(), dialectNotes: new Map() };
}

const underscore = (s) => s.replace(/([a-z0-9])([A-Z])/g, "$1_$2").replace(/([A-Z])([A-Z][a-z])/g, "$1_$2").toLowerCase();
const pluralize = (s) => (/(s|x|ch|sh)$/.test(s) ? s + "es" : /[^aeiou]y$/.test(s) ? s.slice(0, -1) + "ies" : s + "s");
const tableNameOf = (model) => pluralize(underscore(model));

function evalCond(text, state) {
  // 按 || 切开，每段按 && 切开；返回 { v, dialect }（dialect 是方言标记，主方言 MySQL 为 null）
  const atomVal = (atom) => {
    let m;
    if (/Redmine::Database\.mysql\?/.test(atom)) return { v: true, dialect: null };
    if (/Redmine::Database\.postgresql\?/.test(atom) || /Redmine::Database\.sqlite\?/.test(atom)) return { v: false, dialect: "仅 PostgreSQL/SQLite" };
    if (/\/sqlite\/i\.match\?\(/.test(atom)) return { v: false, dialect: "仅 SQLite" };
    if ((m = /([A-Za-z]\w*)\.column_names\.include\?\(['"]([A-Za-z_][A-Za-z0-9_]*)['"]\)/.exec(atom))) {
      const table = tableNameOf(m[1]);
      return { v: state.tables.get(table)?.cols.some((c) => c.name === m[2]) ?? false, dialect: null };
    }
    if ((m = /columns\(([A-Za-z:][A-Za-z0-9_]*(?:\.table_name)?)\)\.detect/.exec(atom)) && /c\.name\s*==\s*"([^"]+)"/.exec(atom)) {
      const model = m[1].replace(/\.table_name$/, "");
      const table = /^:/.test(m[1]) ? m[1].slice(1) : tableNameOf(model);
      const col = /c\.name\s*==\s*"([^"]+)"/.exec(atom)[1];
      return { v: state.tables.get(table)?.cols.some((c) => c.name === col) ?? false, dialect: null };
    }
    if ((m = /column_exists\?\s*\(([^)]*)\)/.exec(atom)) || ((m = /column_exists\?\s+(.*)$/.exec(atom)))) {
      const a = splitArgs(m[1]).map(parseValue);
      const table = a[0]?.kind === "sym" ? a[0].v : undefined;
      const col = a[1]?.kind === "sym" ? a[1].v : a[1]?.kind === "str" ? a[1].v : undefined;
      return { v: Boolean(table && state.tables.get(table)?.cols.some((c) => c.name === col)), dialect: null };
    }
    if ((m = /index_exists\?\s*\(([^)]*)\)/.exec(atom)) || (m = /index_exists\?\s+(.*)$/.exec(atom))) {
      const a = splitArgs(m[1]).map(parseValue);
      const table = a[0]?.kind === "sym" ? a[0].v : undefined;
      const t = state.tables.get(table);
      if (!t) return { v: false, dialect: null };
      const opts = {};
      for (const x of a.slice(1)) if (x.kind === "opt") opts[x.k] = x.v;
      const colsArg = a.slice(1).find((x) => x.kind === "sym" || x.kind === "array");
      const name = opts.name ? valueText(opts.name) : deriveIndexName(table, colsArg);
      return { v: t.indexes.has(name), dialect: null };
    }
    if (/^\d+$/.test(atom.trim())) return { v: Number(atom) > 0, dialect: null };
    return { v: undefined, dialect: null };
  };
  const ors = text.split(/\|\|/);
  let anyTrue = false;
  let dialect = null;
  for (const or of ors) {
    const ands = or.split(/&&/);
    let all = true;
    for (const raw of ands) {
      const r = atomVal(raw.trim());
      if (r.dialect && dialect === null) dialect = r.dialect;
      if (r.v === undefined) return { v: undefined, dialect };
      if (!r.v) all = false;
    }
    if (all) anyTrue = true;
  }
  return { v: anyTrue, dialect };
}

const valueText = (v) => {
  if (!v) return undefined;
  if (v.kind === "sym") return v.v;
  if (v.kind === "str") return v.v;
  if (v.kind === "num") return String(v.v);
  if (v.kind === "bool") return String(v.v);
  if (v.kind === "array") return v.v.map(valueText);
  return undefined;
};

function deriveIndexName(table, colsArg) {
  const cols = colsArg ? (colsArg.kind === "array" ? colsArg.v.map(valueText) : [valueText(colsArg)]) : [];
  return `index_${table}_on_${cols.join("_and_")}`;
}

// ActiveRecord 抽象类型 → MySQL 列类型（mysql2 方言）
function mysqlType(type, opts) {
  const limit = opts?.limit;
  switch (type) {
    case "string": {
      const n = typeof limit === "number" ? limit : 255;
      return `varchar(${n})`;
    }
    case "text": {
      if (typeof limit !== "number") return "text";
      if (limit <= 255) return "tinytext";
      if (limit <= 65535) return "text";
      if (limit <= 16777215) return "mediumtext";
      return "longtext";
    }
    case "integer": {
      if (typeof limit !== "number") return "int";
      if (limit === 1) return "tinyint";
      if (limit === 2) return "smallint";
      if (limit === 3) return "mediumint";
      if (limit >= 8) return "bigint";
      return "int";
    }
    case "bigint":
      return "bigint";
    case "boolean":
      return "tinyint(1)";
    case "date":
      return "date";
    case "datetime":
    case "timestamp":
      return "datetime";
    case "time":
      return "time";
    case "binary":
      return typeof limit === "number" ? `varbinary(${limit})` : "blob";
    case "float":
      return "float";
    case "decimal":
    case "numeric": {
      const p = typeof opts?.precision === "number" ? opts.precision : null;
      const s = typeof opts?.scale === "number" ? opts.scale : 0;
      return p !== null ? `decimal(${p},${s})` : "decimal";
    }
    case "primary_key":
    case "serial":
      return "bigint";
    case "json":
      return "json";
    default:
      return type;
  }
}

// 类型单元格：`迁移声明 → MySQL 类型`
function typeCell(type, opts) {
  const decl = [];
  decl.push(type);
  if (typeof opts?.limit === "number") decl.push(`limit ${opts.limit}`);
  if (typeof opts?.precision === "number") decl.push(`precision ${opts.precision}`);
  if (typeof opts?.scale === "number") decl.push(`scale ${opts.scale}`);
  return `${decl.join("，")} → ${mysqlType(type, opts)}`;
}

// 约束格：主键；自增；非空；默认 `v`；外键 → 表.列
function constraintCell(col, dialect) {
  const parts = [];
  if (col.pk) parts.push("主键");
  if (col.auto) parts.push("自增");
  if (col.null === false) parts.push("非空");
  if (col.default !== undefined) parts.push(`默认 \`${esc(formatDefault(col.default))}\``);
  if (col.refs) {
    const to = col.refsCol ? `${col.refs}.${col.refsCol}` : col.refs;
    const d = dialect === null || dialect === undefined ? "" : dialect;
    parts.push(`外键 → \`${esc(to)}\`${d ? `（${d}）` : ""}`);
  }
  if (col.note) parts.push(col.note);
  return esc(parts.join("；"));
}

function formatDefault(v) {
  if (typeof v === "string") return `'${v}'`;
  if (v === null) return "NULL";
  return String(v);
}

// 一条结构操作的描述与落库；返回涉及的表名列表（供表的说明用）
function applyOp(call, state, ctx, note) {
  const { name, args, opts } = call;
  const A = (i) => args[i];
  const tableName = (v) => (v?.kind === "sym" || v?.kind === "str" ? v.v : undefined);
  const tableOf = (t) => state.tables.get(t);
  // 选项值可能是局部变量（如 :limit => max_size），从回放状态的变量表解出来
  const resolved = (v) => {
    if (v === undefined) return undefined;
    if (v.kind === "var") {
      const val = state.vars.get(v.v);
      return val === undefined ? undefined : plain(val);
    }
    return plain(v);
  };
  const optNum = (k) => (opts[k] !== undefined && typeof resolved(opts[k]) === "number" ? resolved(opts[k]) : undefined);
  const optBool = (k) => (opts[k] !== undefined && typeof resolved(opts[k]) === "boolean" ? resolved(opts[k]) : undefined);
  const optVal = (k) => (opts[k] !== undefined ? resolved(opts[k]) : undefined);
  const fail = (why) => unhandledOps.push(`${span.file}:${span.start} ${name}（${why}）`);
  switch (name) {
    case "create_table": {
      const table = tableName(A(0));
      if (!table) {
        fail("表名实参解析不出");
        return;
      }
      const idFalse = opts.id !== undefined && opts.id.kind === "bool" && opts.id.v === false;
      const t = {
        name: table,
        cols: [],
        indexes: new Map(),
        fks: [],
        createRef: { file: ctx.file, start: ctx.start, end: ctx.end },
        notes: [],
        version: ctx.version,
      };
      if (!idFalse) t.cols.push({ name: "id", type: "integer", decl: "integer（Rails 隐含）", mysql: ctx.version >= 5.1 ? "bigint" : "int", pk: true, auto: true, null: false });
      state.tables.set(table, t);
      return;
    }
    case "drop_table": {
      const table = tableName(A(0));
      if (table) state.tables.delete(table);
      return;
    }
    case "rename_table": {
      const from = tableName(A(0));
      const to = tableName(A(1));
      const t = tableOf(from);
      if (t) {
        state.tables.delete(from);
        t.name = to;
        state.tables.set(to, t);
        note(from, `表改名 \`${from}\` → \`${to}\``);
      }
      return;
    }
    case "add_column": {
      const t = tableOf(tableName(A(0)));
      const col = valueText(A(1));
      const type = valueText(A(2));
      if (!t || !col || !type) {
        fail("表/列/类型实参解析不出");
        return;
      }
      const c = { name: col, type, limit: optNum("limit"), default: optVal("default"), null: optBool("null"), precision: optNum("precision"), scale: optNum("scale") };
      t.cols.push(c);
      note(tableName(A(0)), `加列 \`${col}\`（${mysqlType(type, c)}）`);
      return;
    }
    case "remove_column": {
      const t = tableOf(tableName(A(0)));
      const col = valueText(A(1));
      if (!t || !col) return;
      t.cols = t.cols.filter((c) => c.name !== col);
      note(tableName(A(0)), `删列 \`${col}\``);
      return;
    }
    case "remove_columns": {
      const t = tableOf(tableName(A(0)));
      if (!t) return;
      const cols = args.slice(1).map(valueText).filter(Boolean);
      t.cols = t.cols.filter((c) => !cols.includes(c.name));
      note(tableName(A(0)), `删列 ${cols.map((c) => `\`${c}\``).join("、")}`);
      return;
    }
    case "change_column": {
      const t = tableOf(tableName(A(0)));
      const col = valueText(A(1));
      const type = valueText(A(2));
      if (!t || !col || !type) return;
      const c = t.cols.find((x) => x.name === col);
      if (!c) return;
      c.type = type;
      c.limit = opts.limit === undefined ? c.limit : optNum("limit");
      c.precision = optNum("precision") ?? c.precision;
      c.scale = optNum("scale") ?? c.scale;
      if (opts.null !== undefined) c.null = optBool("null");
      if (opts.default !== undefined) c.default = optVal("default");
      note(tableName(A(0)), `改类型 \`${col}\`（${mysqlType(type, c)}）`);
      return;
    }
    case "change_column_default": {
      const t = tableOf(tableName(A(0)));
      const col = valueText(A(1));
      if (!t || !col) return;
      const c = t.cols.find((x) => x.name === col);
      if (!c) return;
      const v = A(2);
      c.default = v ? plain(v) : null;
      note(tableName(A(0)), `改默认 \`${col}\``);
      return;
    }
    case "change_column_null": {
      const t = tableOf(tableName(A(0)));
      const col = valueText(A(1));
      if (!t || !col) return;
      const c = t.cols.find((x) => x.name === col);
      if (!c) return;
      c.null = opts.null !== undefined ? optBool("null") : A(2)?.kind === "bool" ? A(2).v : c.null;
      note(tableName(A(0)), `改可空 \`${col}\``);
      return;
    }
    case "rename_column": {
      const t = tableOf(tableName(A(0)));
      const from = valueText(A(1));
      const to = valueText(A(2));
      if (!t || !from || !to) return;
      const c = t.cols.find((x) => x.name === from);
      if (c) c.name = to;
      note(tableName(A(0)), `改名 \`${from}\` → \`${to}\``);
      return;
    }
    case "add_index": {
      const table = tableName(A(0));
      const t = tableOf(table);
      const colsArg = A(1);
      const name = opts.name ? valueText(opts.name) : deriveIndexName(table, colsArg);
      const unique = optBool("unique") ?? false;
      const ifNotExists = optBool("if_not_exists") ?? false;
      const isExpr = colsArg?.kind === "str" && /^[("]/.test(colsArg.v);
      const cols = isExpr ? null : colsArg.kind === "array" ? colsArg.v.map(valueText) : [valueText(colsArg)];
      if (!t || !name) return;
      if (ifNotExists && t.indexes.has(name)) return;
      t.indexes.set(name, { name, cols, unique, expr: isExpr ? colsArg.v : null, dialect: ctx.dialect });
      note(table, `${unique ? "加唯一索引" : "加索引"} \`${name}\`${cols ? ` (${cols.join(", ")})` : isExpr ? ` (${colsArg.v})` : ""}${ctx.dialect ? `（${ctx.dialect}）` : ""}`);
      return;
    }
    case "remove_index": {
      const table = tableName(A(0));
      const t = tableOf(table);
      if (!t) return;
      let name = opts.name ? valueText(opts.name) : null;
      if (!name) {
        const colsArg = args.slice(1).find((x) => x.kind === "sym" || x.kind === "array") ?? (opts.column ?? null);
        name = deriveIndexName(table, colsArg);
      }
      const ifExists = optBool("if_exists") ?? false;
      if (ifExists && !t.indexes.has(name)) return;
      t.indexes.delete(name);
      note(table, `删索引 \`${name}\``);
      return;
    }
    case "add_foreign_key": {
      const from = tableName(A(0));
      const to = tableName(A(1));
      const t = tableOf(from);
      const col = opts.column ? valueText(opts.column) : `${to.replace(/s$/, "")}_id`;
      if (!t || !from || !to) return;
      t.fks.push({ col, to });
      const c = t.cols.find((x) => x.name === col);
      if (c) c.refs = `${to}.id`;
      note(from, `加外键 \`${col}\` → \`${to}.id\``);
      return;
    }
    default:
      if (DDL.has(name)) unhandledOps.push(`${span.file}:${span.start} ${name}（未实现的迁移操作）`);
      return;
  }
}

// 把解析值变成字面量（供默认值用）
function plain(v) {
  if (v.kind === "sym" || v.kind === "str" || v.kind === "num" || v.kind === "bool") return v.v;
  if (v.kind === "nil") return null;
  return undefined;
}

// create_table 块里的 t.* 列宏
function runTableBlock(items, t, state, ctx) {
  for (const item of items) {
    if (item.type !== "stmt") {
      if (item.type === "if") runTableBlock(item.children, t, state, ctx);
      continue;
    }
    const { raw, cond, negate } = splitPostfix(raw0(item));
    if (cond) {
      const c = evalCond(cond, state);
      if (c.v === undefined) ctx.unresolved.push(`${ctx.file}:${item.start + 1} ${cond}`);
      else if ((c.v === true) !== negate) runTableBlock(item.children ?? [], t, state, ctx);
      continue;
    }
    const call = parseCall(raw);
    if (!call || !call.name.startsWith("t.")) continue;
    const macro = call.name.slice(2);
    const A = (i) => call.args[i];
    const col = valueText(A(0));
    if (!col) continue;
    const optNum = (k) => (call.opts[k] !== undefined && call.opts[k].kind === "num" ? call.opts[k].v : undefined);
    const optBool = (k) => (call.opts[k] !== undefined && call.opts[k].kind === "bool" ? call.opts[k].v : undefined);
    const optVal = (k) => (call.opts[k] !== undefined ? plain(call.opts[k]) : undefined);
    if (macro === "column") {
      const type = valueText(A(1));
      if (!type) continue;
      t.cols.push({ name: col, type, limit: optNum("limit"), default: optVal("default"), null: optBool("null"), precision: optNum("precision"), scale: optNum("scale") });
    } else if (macro === "references" || macro === "belongs_to") {
      const polymorphic = optBool("polymorphic") ?? false;
      const type = valueText(call.opts.type) ?? (t.version >= 5.1 ? "bigint" : "integer");
      t.cols.push({ name: `${col}_id`, type, null: optBool("null") });
      if (polymorphic) t.cols.push({ name: `${col}_type`, type: "string", null: optBool("null") });
    } else if (macro === "timestamps") {
      const nullable = optBool("null");
      for (const name of ["created_at", "updated_at"]) t.cols.push({ name, type: "timestamp", null: nullable === null ? false : nullable });
    } else if (["string", "text", "integer", "bigint", "boolean", "date", "datetime", "timestamp", "time", "binary", "float", "decimal", "json"].includes(macro)) {
      t.cols.push({ name: col, type: macro, limit: optNum("limit"), default: optVal("default"), null: optBool("null"), precision: optNum("precision"), scale: optNum("scale") });
    } else if (macro === "index") {
      const name = call.opts.name ? valueText(call.opts.name) : deriveIndexName(t.name, A(0));
      t.indexes.set(name, { name, cols: A(0).kind === "array" ? A(0).v.map(valueText) : [valueText(A(0))], unique: optBool("unique") ?? false, dialect: ctx.dialect });
    }
  }
}
const raw0 = (item) => item.raw;

// 跑一遍迁移正文：语句 → 结构操作；if/unless 块 → 静态求值
function runItems(items, state, ctx) {
  for (const item of items) {
    if (item.type === "assign") {
      state.vars.set(item.name, parseValue(item.expr));
      continue;
    }
    if (item.type === "if") {
      const r = evalCond(item.cond, state);
      if (r.v === undefined) {
        ctx.unresolved.push(`${ctx.file}:${item.start + 1} ${item.cond}`);
        continue;
      }
      const taken = item.keyword === "unless" ? !r.v : r.v;
      if (taken) runItems(item.children, state, ctx);
      else if (r.dialect === "仅 PostgreSQL/SQLite") runItems(item.children, state, { ...ctx, dialect: r.dialect });
      else if (r.dialect === "仅 SQLite") ctx.sqliteSkipped.push(`${ctx.file}:${item.start + 1} ${item.cond}`);
      continue;
    }
    const { raw, cond, negate } = splitPostfix(item.raw);
    let dialect = ctx.dialect ?? null;
    if (cond) {
      const r = evalCond(cond, state);
      if (r.v === undefined) {
        ctx.unresolved.push(`${ctx.file}:${item.start + 1} ${cond}`);
        continue;
      }
      const taken = negate ? !r.v : r.v;
      if (!taken) {
        if (r.dialect === "仅 PostgreSQL/SQLite") {
          // 方言专属的结构操作照记（标注方言），但不影响 MySQL 视图的适用性判断
          runItems([item], state, ctx);
        } else if (r.dialect === "仅 SQLite") ctx.sqliteSkipped.push(`${ctx.file}:${item.start + 1} ${cond}`);
        continue;
      }
      if (r.dialect) dialect = r.dialect;
    }
    const call = parseCall(raw.replace(/\s*do\s*(\|[^|]*\|)?\s*$/, ""));
    if (!call) continue;
    const span = { file: ctx.file, start: item.start + 1, end: item.end + 1, version: ctx.version, dialect };
    const note = (table, desc) => {
      const t = state.tables.get(table);
      const desc2 = dialect && !desc.includes("（仅") ? `${desc}（${dialect}）` : desc;
      t?.notes.push({ file: ctx.file, start: span.start, end: span.end, desc: desc2 });
    };
    if (call.name === "create_table") {
      applyOp(call, state, span, note);
      const t = state.tables.get(valueText(call.args[0]));
      if (t && item.type === "block") runTableBlock(item.children, t, state, span);
    } else if (DDL.has(call.name)) {
      applyOp(call, state, span, note);
    } else {
      ctx.ignored++;
    }
  }
}

const DDL = new Set([
  "create_table", "drop_table", "rename_table", "add_column", "remove_column", "remove_columns",
  "change_column", "change_column_default", "change_column_null", "rename_column",
  "add_index", "remove_index", "rename_index", "add_foreign_key", "remove_foreign_key",
  "add_reference", "remove_reference", "add_timestamps",
]);

function migrationOrder(a, b) {
  const na = /^(\d+)/.exec(a)?.[1];
  const nb = /^(\d+)/.exec(b)?.[1];
  return Number(na) - Number(nb) || (a < b ? -1 : a > b ? 1 : 0);
}

// ---------- 表定义 → emit() ----------
function toDef(t, problems) {
  const indexNotes = [];
  for (const idx of t.indexes.values()) {
    const marks = [];
    if (idx.unique) marks.push("唯一");
    if (idx.cols && idx.cols.length > 1) marks.push("复合");
    if (idx.dialect) marks.push(idx.dialect);
    if (idx.expr) {
      indexNotes.push(`\`${esc(idx.name)}\`：${[...marks, `表达式 \`${esc(idx.expr)}\``].join("；")}。`);
      continue;
    }
    if (!idx.cols) continue;
    if (idx.cols.length > 1 || idx.unique || idx.dialect) {
      indexNotes.push(`\`${esc(idx.name)}\`：${[...marks, `列 ${idx.cols.map((c) => `\`${c}\``).join("、")}`].join("；")}。`);
    }
  }
  const columns = t.cols.map((c) => {
    const marks = [];
    for (const idx of t.indexes.values()) {
      if (idx.expr && idx.expr.includes(`(lower(${c.name}`)) {
        marks.push(`\`${idx.name}\`（表达式，${idx.dialect ?? "全方言"}）`);
        continue;
      }
      if (!idx.cols?.includes(c.name)) continue;
      const m = [];
      if (idx.unique) m.push("唯一");
      if (idx.cols.length > 1) m.push("复合");
      if (idx.dialect) m.push(idx.dialect);
      marks.push(`\`${idx.name}\`${m.length ? `（${m.join("，")}）` : ""}`);
    }
    const type = c.mysql ? `${c.decl ?? c.type} → ${c.mysql}` : typeCell(c.type, c);
    return {
      name: c.name,
      type,
      constraint: constraintCell(c, null),
      index: marks.join(" "),
    };
  });
  // 建表后的结构演进：按迁移文件归类，行号可审计
  const groups = [];
  for (const n of t.notes) {
    const last = groups[groups.length - 1];
    if (last && last.file === n.file) {
      last.ranges.push(`${n.start}-${n.end}`);
      last.descs.push(n.desc);
    } else {
      groups.push({ file: n.file, ranges: [`${n.start}-${n.end}`], descs: [n.desc] });
    }
  }
  const note = groups.length
    ? `建表后的结构演进（迁移）：${groups.map((g) => `\`${g.file}:${[...new Set(g.ranges)].join(",")}\`（${[...new Set(g.descs)].join("、")}）`).join("、")}。`
    : "";
  return {
    table: t.name,
    source: { file: t.createRef.file, start: t.createRef.start, end: t.createRef.end },
    label: `迁移 ${t.createRef.file} 的 create_table 块`,
    columns,
    indexNotes,
    note,
  };
}

// ---------- 交叉校验线索：test/fixtures 的夹具字段（与迁移完全不同的来源） ----------
function fixtureEvidence(repoRoot, finalTables) {
  const dir = join(repoRoot, FIXTURES_DIR);
  const out = [];
  let files = 0;
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    if (!ent.isFile() || !ent.name.endsWith(".yml")) continue;
    const table = ent.name.replace(/\.yml$/, "");
    if (!finalTables.has(table)) continue;
    files++;
    const lines = readFileSync(join(dir, ent.name), "utf8").split("\n");
    // 夹具记录在缩进 0、字段在缩进 2；filters: | 这类块标量的内容行更深，要跳过
    let blockIndent = null;
    for (const line of lines) {
      if (!line.trim() || line.trim() === "---") continue;
      const indent = line.length - line.trimStart().length;
      if (blockIndent !== null) {
        if (indent > blockIndent) continue;
        blockIndent = null;
      }
      const m = /^(\s+)([a-z_][a-z0-9_]*):\s?/.exec(line);
      if (!m) continue;
      if (/\|(?:[+-]?\d?[+-]?)?\s*$/.test(line.trim()) || />(?:[+-]?\d?[+-]?)?\s*$/.test(line.trim())) blockIndent = m[1].length;
      out.push({ table, key: m[2] });
    }
  }
  return { out, files };
}

// ---------- emit ----------
let crossCheckLines = [];
const replayReport = { extra: [], missing: [], finalCount: 0, ignored: 0, unresolved: [], sqliteSkipped: [] };
const unhandledOps = [];

emit({
  project: "pm-redmine",
  title: "Redmine",
  usage: `源码根目录须是 redmine/redmine 在 commit 59a66ef 上的快照根，含 db/migrate/ 与 test/fixtures/。`,
  intro:
    "Redmine 没有 db/schema.rb，表结构由 db/migrate/ 下 332 个 Rails 迁移按序累积而成，本文件按迁移顺序重放这些操作得到每张表的最终定义，由 `scripts/extract/pm-redmine.mjs` 从源码提取，不做概括。",
  legend: [
    "**列**：迁移里声明的列，列序即迁移执行顺序——001_setup.rb 建表列在前，其后 add_column 依次追加，改名/改类型的列留在原位置。",
    "**类型**：`迁移声明 → MySQL 类型`。ActiveRecord 抽象类型按 mysql2 方言落库：string 缺省 varchar(255)（limit 照声明）；integer 缺省 int（limit 1/2/3/8 → tinyint/smallint/mediumint/bigint）；boolean → tinyint(1)；text 缺省 text（limit 超过 16MiB → longtext）；timestamp/datetime → datetime；binary 缺省 blob（带 limit → varbinary(N)）。Redmine 支持 mysql2、pg、sqlite3 三种适配器，本文件以主用 MySQL 说明；迁移里按 Redmine::Database 分支的方言专属列在格内注明方言。",
    "**主键**：Rails 按迁移版本隐含建自增整型 id——Migration[5.1] 起为 bigint，之前为 int；:id => false 的纯关联表（groups_users、changeset_parents、queries_roles、projects_trackers、roles_managed_roles）没有主键。",
    "**约束与默认值**：来自迁移的 :null / :default 选项；t.timestamps 在 Rails 5+ 生成非空的 created_at / updated_at。Redmine 自建表不用数据库外键，关联完整性靠应用层；只有 Doorkeeper 的三张 OAuth 表用 add_foreign_key 声明了外键。",
    "**索引**：迁移里 add_index 声明，名字照迁移；未命名时 Rails 派生 index_表_on_列（复合索引用 _and_ 连接）；表达式索引与方言专属索引在索引明细里说明。",
    "**结构演进**：表说明里的「建表后的结构演进」按迁移文件归类列出改过这张表的操作（`路径:行号` 可审计），可从 001_setup.rb 起逐条核对。",
  ],
  SECTION_SLUGS,
  source: `redmine/redmine（GPL-2.0-or-later）commit \`59a66ef\` 的 db/migrate/：332 个迁移按序重放还原最终结构（快照没有 db/schema.rb，表结构只能从迁移还原）。GPL 项目：本文件只照录列名、类型、约束、索引等事实，不整段复制迁移代码。每张表的「来源」行给出建表迁移的 create_table 块与行号。重放覆盖 Rails 迁移 DSL 的 create_table / add_column / change_column / change_column_default / rename_column / remove_column / add_index / remove_index / add_foreign_key / drop_table、t.column、t.references、t.timestamps、t.index；条件分支（Redmine::Database 的方言判断、column_exists? / index_exists? / connection.columns 探测、if_not_exists / if_exists）对着回放状态静态求值。`,
  extract: ({ sections, repoRoot, problems }) => {
    const mapTables = new Set(sections.flatMap((s) => s.tables));
    const dir = join(repoRoot, MIGRATE_DIR);
    const files = readdirSync(dir).filter((f) => f.endsWith(".rb")).sort(migrationOrder);
    const state = makeState();
    const ctx = { ignored: 0, unresolved: [], sqliteSkipped: [], file: null, version: 4.2, dialect: null };
    for (const file of files) {
      const lines = readFileSync(join(dir, file), "utf8").split("\n");
      const vm = /ActiveRecord::Migration\[(\d+\.\d+)\]/.exec(lines.join("\n"));
      ctx.version = vm ? Number(vm[1]) : 4.2;
      ctx.file = `${MIGRATE_DIR}/${file}`;
      let defLine = -1;
      for (let i = 0; i < lines.length; i++) {
        if (/^\s*def\s+(?:self\.)?(?:up|change)\b/.test(lines[i])) {
          defLine = i;
          break;
        }
      }
      if (defLine < 0) continue;
      const endLine = matchEnd(lines, defLine);
      const items = parseBody(lines, defLine + 1, endLine);
      runItems(items, state, ctx);
    }
    // 覆盖核对：回放的最终表与全景对照；多出的表不改全景，汇报
    replayReport.extra = [...state.tables.keys()].filter((t) => !mapTables.has(t)).sort();
    replayReport.missing = [...mapTables].filter((t) => !state.tables.has(t)).sort();
    replayReport.finalCount = state.tables.size;
    replayReport.ignored = ctx.ignored;
    replayReport.unresolved = ctx.unresolved;
    replayReport.sqliteSkipped = ctx.sqliteSkipped;
    const { out: fixEv, files: fixFiles } = fixtureEvidence(repoRoot, new Set(state.tables.keys()));
    const out = new Map();
    const colsByTable = new Map();
    for (const s of sections) {
      const defs = [];
      for (const table of s.tables) {
        const t = state.tables.get(table);
        if (!t) {
          problems.push(`全景里的 ${table} 在迁移重放后不存在（已被删表或从未建过）`);
          continue;
        }
        colsByTable.set(table, new Set(t.cols.map((c) => c.name)));
        defs.push(toDef(t, problems));
      }
      out.set(s.title, defs);
    }
    const fixMissing = fixEv.filter(({ table, key }) => !colsByTable.get(table)?.has(key));
    const touched = [...new Set(fixEv.map((f) => f.table))];
    crossCheckLines = [
      `回放最终表 ${state.tables.size} 张（全景 ${mapTables.size} 张）；迁移里非结构语句 ${ctx.ignored} 条已忽略`,
      `夹具字段 ${fixEv.length} 个（${fixFiles} 个夹具文件，覆盖 ${touched.length} 张表）；对不上的 ${fixMissing.length} 条见下`,
      ...fixMissing.map(({ table, key }) => `  夹具：${table}.${key}`),
      ...(replayReport.extra.length ? [`回放得到、全景没有的表：${replayReport.extra.join("、")}`] : []),
      ...(replayReport.missing.length ? [`全景里有、回放没有的表：${replayReport.missing.join("、")}`] : []),
      ...(unhandledOps.length ? [`未实现的迁移操作 ${unhandledOps.length} 处`, ...unhandledOps.map((u) => `  ${u}`)] : []),
      ...(ctx.unresolved.length ? [`静态求值不出的条件 ${ctx.unresolved.length} 处`, ...ctx.unresolved.map((u) => `  ${u}`)] : []),
      ...(ctx.sqliteSkipped.length ? [`仅 SQLite 生效、跳过的迁移段 ${ctx.sqliteSkipped.length} 处`, ...ctx.sqliteSkipped.map((u) => `  ${u}`)] : []),
    ];
    return out;
  },
  crossCheck: () => crossCheckLines,
});
