#!/usr/bin/env node
// 从 Ghost 的源码里提取每张表的最终结构，写成建模库的「表结构」文件。
// 用法：
//   node skills/playbook-data-modeling/scripts/extract/cms-ghost.mjs <源码根目录>
// 源码根目录是 TryGhost/Ghost 在 commit 9502144 上的快照根（monorepo 的 ghost/ 目录在它下面）。
// Ghost 的表结构有唯一权威来源：ghost/core/server/data/schema/schema.ts。 knex-migrator init
// （migrations/init/1-create-tables.ts）按这份声明生成全部建表 DDL（commands.createTable 逐列读它），
// 之后的版本迁移加删改列也先改它再写迁移（utils/schema.ts 的 helper 直接把 schema.ts 里的列定义
// 交给 commands.addColumn）。所以本脚本照录 schema.ts 的声明作为每张表的最终结构，把 versions/
// 迁移里改变结构的操作整理进各表的说明作审计线索，再用模型层（Bookshelf 关系）与 fixtures.json
// 交叉校验。读全景、校验覆盖、写文件由 _shared.mjs 负责。
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { emit, esc } from "./_shared.mjs";

const SCHEMA_FILE = "ghost/core/server/data/schema/schema.ts";
const MODELS_DIR = "ghost/core/server/models";
const FIXTURES_FILE = "ghost/core/server/data/schema/fixtures/fixtures.json";
const VERSIONS_DIR = "ghost/core/server/data/migrations/versions";
const INIT_FILE = "ghost/core/server/data/migrations/init/1-create-tables.ts";

const SECTION_SLUGS = {
  "内容与修订": "content-revision",
  "会员与增长": "member-growth",
  "订阅与计费": "billing-subscription",
  "事件账本": "event-ledger",
  "邮件投放": "email-delivery",
  自动化: "automations",
  "员工与权限": "staff-and-permissions",
  "认证与平台设施": "auth-and-platform",
};

// ---------- schema.ts 的词法与字面量解析 ----------
// 只处理这份文件用到的语法：// 与 /* */ 注释、单双引号与反引号字符串、数字、标识符、单字符标点。
function lex(src) {
  const toks = [];
  let i = 0;
  let line = 1;
  while (i < src.length) {
    const c = src[i];
    if (c === "\n") {
      line++;
      i++;
    } else if (c === " " || c === "\t" || c === "\r") {
      i++;
    } else if (c === "/" && src[i + 1] === "/") {
      while (i < src.length && src[i] !== "\n") i++;
    } else if (c === "/" && src[i + 1] === "*") {
      i += 2;
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) {
        if (src[i] === "\n") line++;
        i++;
      }
      i += 2;
    } else if (c === "'" || c === '"' || c === "`") {
      const at = line;
      const start = i++;
      while (i < src.length && src[i] !== c) {
        if (src[i] === "\\") i++;
        if (src[i] === "\n") line++;
        i++;
      }
      i++;
      toks.push({ k: "str", v: src.slice(start + 1, i - 1), line: at });
    } else if (c === "/" ) {
      // 正则字面量（这份文件里只出现在 validations.matches，是应用层校验）：整体读成一个记号
      const at = line;
      const start = i++;
      while (i < src.length && src[i] !== "/") {
        if (src[i] === "\\") i++;
        if (src[i] === "\n") line++;
        i++;
      }
      i++;
      while (i < src.length && /[a-z]/.test(src[i])) i++;
      toks.push({ k: "re", v: src.slice(start, i), line: at });
    } else if (c === "." && src[i + 1] === "." && src[i + 2] === ".") {
      toks.push({ k: "p", v: "...", line });
      i += 3;
    } else if (/[A-Za-z0-9_$]/.test(c)) {
      const start = i;
      while (i < src.length && /[A-Za-z0-9_$]/.test(src[i])) i++;
      toks.push({ k: "w", v: src.slice(start, i), line });
    } else {
      toks.push({ k: "p", v: c, line });
      i++;
    }
  }
  return toks;
}

// 字符串值：处理常见转义，未识别的转义保留反斜杠原样
function unescapeStr(raw) {
  return raw.replace(/\\(.)/g, (m, c) => {
    if (c === "n") return "\n";
    if (c === "t") return "\t";
    if (c === "r") return "\r";
    if ("'\"`\\0bfv".includes(c)) return c === "0" ? "\0" : c;
    return m;
  });
}

// 解析一个字面量（对象/数组/字符串/数字/布尔/null），返回 { value, p, startLine, endLine }。
// 对象的属性带 keyLine（键所在行），供「来源」行号用。
function parseLiteral(toks, p) {
  const t = toks[p];
  if (!t) throw new Error("源码在字面量中途结束");
  if (t.k === "str") return { value: unescapeStr(t.v), p: p + 1, startLine: t.line, endLine: t.line };
  if (t.k === "re") return { value: { regex: t.v }, p: p + 1, startLine: t.line, endLine: t.line };
  if (t.k === "w") {
    if (t.v === "true") return { value: true, p: p + 1, startLine: t.line, endLine: t.line };
    if (t.v === "false") return { value: false, p: p + 1, startLine: t.line, endLine: t.line };
    if (t.v === "null") return { value: null, p: p + 1, startLine: t.line, endLine: t.line };
    if (/^\d/.test(t.v)) return { value: Number(t.v), p: p + 1, startLine: t.line, endLine: t.line };
    // 调用形式的值：schema.ts 里只有 pattern: slugPattern('-') 这一种，读下它的字面量参数
    if (toks[p + 1]?.v === "(") {
      const fn = t.v;
      p += 2;
      const args = [];
      while (toks[p].v !== ")") {
        const val = parseLiteral(toks, p);
        p = val.p;
        args.push(val.value);
        if (toks[p].v === ",") p++;
      }
      p++;
      return { value: { call: fn, args }, p, startLine: t.line, endLine: toks[p - 1].line };
    }
    throw new Error(`第 ${t.line} 行：无法解析的值 ${t.v}`);
  }
  if (t.v === "-" && toks[p + 1]?.k === "w" && /^\d/.test(toks[p + 1].v)) {
    const num = parseLiteral(toks, p + 1);
    return { value: -num.value, p: num.p, startLine: t.line, endLine: num.endLine };
  }
  if (t.v === "{") {
    const props = [];
    p++;
    for (;;) {
      if (toks[p].v === "}") return { value: props, p: p + 1, startLine: t.line, endLine: toks[p].line, obj: true };
      if (toks[p].v === "...") {
        // 展开调用（对象列表位置）：...sortableBy({ ... })
        const keyLine = toks[p].line;
        p++;
        const fn = toks[p].v;
        p += 2; // 函数名与 (
        const arg = parseLiteral(toks, p);
        p = arg.p;
        if (toks[p].v !== ")") throw new Error(`第 ${toks[p].line} 行：期待 )`);
        p++;
        props.push({ key: null, keyLine, spread: fn, arg: arg.value, startLine: keyLine, endLine: toks[p - 1].line });
        if (toks[p].v === ",") p++;
        else if (toks[p].v !== "}") throw new Error(`第 ${toks[p].line} 行：期待 , 或 }`);
        continue;
      }
      const keyTok = toks[p];
      if (keyTok.k !== "w" && keyTok.k !== "str") throw new Error(`第 ${keyTok.line} 行：期待属性名`);
      const key = keyTok.k === "str" ? unescapeStr(keyTok.v) : keyTok.v;
      const keyLine = keyTok.line;
      p++;
      if (toks[p].v !== ":") throw new Error(`第 ${toks[p].line} 行：期待 :`);
      p++;
      const val = parseLiteral(toks, p);
      p = val.p;
      props.push({ key, keyLine, value: val.value, obj: val.obj ?? false, startLine: val.startLine, endLine: val.endLine });
      if (toks[p].v === ",") p++;
      else if (toks[p].v !== "}") throw new Error(`第 ${toks[p].line} 行：期待 , 或 }`);
    }
  }
  if (t.v === "[") {
    const items = [];
    const startLine = t.line;
    p++;
    for (;;) {
      if (toks[p].v === "]") return { value: items, p: p + 1, startLine, endLine: toks[p].line };
      const val = parseLiteral(toks, p);
      p = val.p;
      items.push(val.value);
      if (toks[p].v === ",") p++;
      else if (toks[p].v !== "]") throw new Error(`第 ${toks[p].line} 行：期待 , 或 ]`);
    }
  }
  throw new Error(`第 ${t.line} 行：无法解析的字面量 ${t.v}`);
}

// 解析 schema 对象：const schema = { ... } as const
function parseSchema(src) {
  const toks = lex(src);
  let p = 0;
  while (!(toks[p].v === "const" && toks[p + 1].v === "schema")) p++;
  p += 3; // const schema =
  if (toks[p].v !== "{") throw new Error(`第 ${toks[p].line} 行：schema 对象没有以 { 开头`);
  const parsed = parseLiteral(toks, p);
  const props = parsed.value.map((prop) => ({ ...prop, endLine: prop.endLine }));
  return { props };
}

// 把解析出的对象属性列表转成普通对象（保留嵌套结构）；属性列表的判别特征是元素都带 keyLine
function toValue(v) {
  if (Array.isArray(v)) {
    if (v.length && v.every((x) => x && typeof x === "object" && !Array.isArray(x) && "keyLine" in x)) {
      const obj = {};
      for (const p of v) {
        if (p.spread !== undefined) obj[`...${p.spread}`] = toValue(p.arg);
        else obj[p.key] = toValue(p.value);
      }
      return obj;
    }
    return v.map(toValue);
  }
  return v;
}

// ---------- schema.ts 声明 → 表结构 ----------
// 类型与 MySQL 的对应：commands.addTableColumn（string 缺省 191、text 的 fieldtype、binary 的 maxlength）
// 加 knex 的 MySQL 方言（boolean → tinyint(1)、integer unsigned → int unsigned、dateTime → datetime）。
function typeDisplay(spec, table, column, problems) {
  switch (spec.type) {
    case "string": {
      const n = spec.maxlength ?? 191;
      return { decl: `string(${n})`, mysql: `varchar(${n})` };
    }
    case "text": {
      const mysql = spec.fieldtype === "long" ? "longtext" : spec.fieldtype === "medium" ? "mediumtext" : "text";
      const decl = spec.fieldtype ? `text（fieldtype ${spec.fieldtype}）` : "text";
      return { decl, mysql };
    }
    case "boolean":
      return { decl: "boolean", mysql: "tinyint(1)" };
    case "integer":
      return { decl: spec.unsigned ? "integer unsigned" : "integer", mysql: spec.unsigned ? "int unsigned" : "int" };
    case "bigInteger":
      return { decl: "bigInteger", mysql: "bigint" };
    case "dateTime":
      return spec.precision
        ? { decl: `dateTime(precision ${spec.precision})`, mysql: `datetime(${spec.precision})` }
        : { decl: "dateTime", mysql: "datetime" };
    case "binary":
      return spec.maxlength
        ? { decl: `binary(${spec.maxlength})`, mysql: `varbinary(${spec.maxlength})` }
        : { decl: "binary", mysql: "blob" };
    default:
      problems.push(`${table}.${column}：未认识的类型 ${spec.type}`);
      return { decl: String(spec.type), mysql: String(spec.type) };
  }
}

// knex 与 lib/default-index-name.ts 的索引名规则：表名_列1_列2_index / _unique
const indexNameOf = (table, cols) => `${table}_${cols.join("_")}_index`;
const uniqueNameOf = (table, cols) => `${table}_${cols.join("_")}_unique`;

const deleteRule = (spec) =>
  spec.cascadeDelete === true ? "CASCADE" : spec.restrictDelete === true ? "RESTRICT" : spec.setNullDelete === true ? "SET NULL" : "NO ACTION";

const fmtDefault = (v) => (typeof v === "string" ? `'${v}'` : v === null ? "NULL" : String(v));

// pattern 值：字符串照录；slugPattern(分隔符) 按其实现（ghost/core/server/lib/slug.ts:33-35，
// `^[a-z0-9]+(分隔符[a-z0-9]+)*$`）展开成具体模式
function resolvePattern(pattern, table, column, problems) {
  if (typeof pattern === "string") return pattern;
  if (pattern?.call === "slugPattern") return `^[a-z0-9]+(${pattern.args[0]}[a-z0-9]+)*$`;
  problems.push(`${table}.${column}：无法展开的 pattern ${JSON.stringify(pattern)}`);
  return String(pattern?.call ?? pattern);
}

function constraintText(spec, table, column, problems) {
  const parts = [];
  if (spec.primary === true) parts.push("主键");
  if (spec.nullable !== true) parts.push("非空");
  if (spec.unique === true) parts.push("唯一");
  if (Object.hasOwn(spec, "defaultTo")) parts.push(`默认 \`${esc(fmtDefault(spec.defaultTo))}\``);
  if (spec.references) {
    const rule = deleteRule(spec);
    const name = spec.constraintName ? `，约束名 \`${esc(spec.constraintName)}\`` : "";
    parts.push(`外键 → \`${esc(spec.references)}\`（删除时 ${rule}${name}）`);
  }
  if (spec.pattern !== undefined) {
    const pat = resolvePattern(spec.pattern, table, column, problems);
    parts.push(`检查 \`${esc(column)} REGEXP '${esc(pat)}'\`（仅 MySQL 持有）`);
  }
  return esc(parts.join("；"));
}

// 一张表的声明 → emit() 要的定义
function toDef(name, entry, migrationNotes, problems) {
  const columns = [];
  const indexNotes = [];
  const relations = [];
  // 列名 → 复合索引/唯一约束的标记，写进涉及列的索引格
  const composite = new Map(); // 列名 → { name, marks[] }
  const opts = entry.options;
  const pk = opts["@@" + "PRIMARY_KEY@@"] ?? null;
  if (pk) indexNotes.push(`主键（复合）：列 ${pk.map((c) => `\`${c}\``).join("、")}。`);
  for (const idx of opts["@@" + "INDEXES@@"] ?? []) {
    const cols = Array.isArray(idx) ? idx : idx.columns;
    const name2 = Array.isArray(idx) ? indexNameOf(name, cols) : (idx.indexName ?? indexNameOf(name, cols));
    const marks = [];
    if (cols.length > 1) marks.push("复合");
    if (!Array.isArray(idx) && idx.length) marks.push(`前缀 ${idx.length}`);
    composite.set(cols.join(","), { name: name2, marks });
    const notes = [...marks, `列 ${cols.map((c) => `\`${c}\``).join("、")}`];
    if (!Array.isArray(idx) && idx.length) notes.push("前缀索引仅 MySQL；SQLite 索引全值");
    indexNotes.push(`\`${esc(name2)}\`：${notes.join("；")}。`);
  }
  for (const uq of opts["@@" + "UNIQUE_CONSTRAINTS@@"] ?? []) {
    const cols = Array.isArray(uq) ? uq : uq.columns;
    const name2 = Array.isArray(uq) ? uniqueNameOf(name, cols) : (uq.indexName ?? uniqueNameOf(name, cols));
    const marks = ["唯一", ...(cols.length > 1 ? ["复合"] : [])];
    composite.set(cols.join(","), { name: name2, marks });
    indexNotes.push(`\`${esc(name2)}\`：${[...marks, `列 ${cols.map((c) => `\`${c}\``).join("、")}`].join("；")}。`);
  }
  for (const fk of opts["@@" + "FOREIGN_KEYS@@"] ?? []) {
    if (!fk || !fk.references || !fk.columns) {
      problems.push(`${name}：读不懂 @@FOREIGN_KEYS@@ 项 ${JSON.stringify(fk)?.slice(0, 120)}`);
      continue;
    }
    const rule = fk.cascadeDelete === true ? "CASCADE" : fk.restrictDelete === true ? "RESTRICT" : fk.setNullDelete === true ? "SET NULL" : "NO ACTION";
    relations.push(
      `外键 ${fk.columns.map((c) => `\`${c}\``).join("、")} → \`${esc(fk.references.table)}.${fk.references.columns.map(esc).join(", ")}\`（删除时 ${rule}${fk.constraintName ? `，约束名 \`${esc(fk.constraintName)}\`` : ""}）`,
    );
  }
  for (const col of entry.columns) {
    const spec = col.value ?? {};
    const t = typeDisplay(spec, name, col.key, problems);
    const indexMarks = [];
    if (spec.unique === true) indexMarks.push(`\`${uniqueNameOf(name, [col.key])}\`（唯一）`);
    if (spec.index === true) indexMarks.push(`\`${indexNameOf(name, [col.key])}\``);
    const comp = composite.get(col.key);
    if (comp) indexMarks.push(`\`${comp.name}\`${comp.marks.length ? `（${comp.marks.join("，")}）` : ""}`);
    columns.push({
      name: col.key,
      type: `${t.decl} → ${t.mysql}`,
      constraint: constraintText(spec, name, col.key, problems),
      index: indexMarks.join(" "),
    });
  }
  return {
    table: name,
    source: { file: SCHEMA_FILE, start: entry.keyLine, end: entry.endLine },
    label: "schema.ts 表声明",
    columns,
    indexNotes,
    relations,
    note: migrationNotes,
  };
}

// ---------- versions/ 迁移的结构改动（只作说明里的审计线索，schema.ts 已是最终状态） ----------
// 用词法记号配平括号，定位一次调用的起止行；只取 up 路径里的操作（down 是回滚，方向相反）。
// 实参是运行时变量、无法静态落到某张表的调用，记进 skippedOps 汇报。
const skippedOps = [];
const CALLEES = new Map(
  Object.entries({
    createAddColumnMigration: "addColumn",
    createDropColumnMigration: "dropColumn",
    createSetNullableMigration: "setNullable",
    createDropNullableMigration: "dropNullable",
    createRenameColumnMigration: "renameColumn",
    createAddIndexMigration: "addIndex",
    addIndex: "addIndex",
    dropIndex: "dropIndex",
    addUnique: "addUnique",
    dropUnique: "dropUnique",
    addColumn: "addColumn",
    dropColumn: "dropColumn",
    renameColumn: "renameColumn",
    setNullable: "setNullable",
    dropNullable: "dropNullable",
    addForeign: "addForeign",
    dropForeign: "dropForeign",
    addTable: "addTable",
    recreateTable: "recreateTable",
    dropTables: "dropTables",
    deleteTable: "deleteTable",
    createTable: "createTable",
    renameTable: "renameTable",
    dropTable: "dropTable",
    alterTable: "alterTable",
    raw: "raw",
    changeIndex: "changeIndex",
  }),
);

const OP_LABEL = {
  addColumn: "加列",
  dropColumn: "删列",
  setNullable: "改可空",
  dropNullable: "改非空",
  renameColumn: "改名",
  addIndex: "加索引",
  dropIndex: "删索引",
  addUnique: "加唯一约束",
  dropUnique: "删唯一约束",
  addForeign: "加外键",
  dropForeign: "删外键",
  addTable: "建表",
  recreateTable: "重建表",
  dropTables: "删表",
  deleteTable: "删表",
  createTable: "建表",
  renameTable: "表改名",
  dropTable: "删表",
  alterTable: "结构调整",
  raw: "原生 SQL",
};

// 一次调用括号的起止行，以及调用里的字符串参数：arg 是第几个实参（按深度 1 的逗号数），depth 是字符串
// 所在的花括号层级，key 是它前面的 `属性名:`（对象实参里的字段）
function callSpan(toks, open) {
  const strs = [];
  let depth = 0;
  let q = open;
  let arg = 1;
  for (; q < toks.length; q++) {
    const t = toks[q];
    if (t.k === "p") {
      if (t.v === "(" || t.v === "[" || t.v === "{") {
        depth++;
        continue;
      }
      if (t.v === ")" || t.v === "]" || t.v === "}") {
        depth--;
        if (depth === 0) break;
        continue;
      }
      if (t.v === "," && depth === 1) arg++;
      continue;
    }
    if (t.k === "str") {
      const key = toks[q - 1]?.v === ":" && toks[q - 2]?.k === "w" ? toks[q - 2].v : null;
      strs.push({ arg, depth, key, v: t.v });
    }
  }
  return { endLine: toks[q]?.line ?? toks[toks.length - 1].line, strs };
}

// up/down 函数的行区间（async function up(knex) { … } 的花括号配平）
function functionSpans(toks, name) {
  const spans = [];
  for (let i = 0; i < toks.length - 1; i++) {
    if ((toks[i].k === "w" && toks[i].v === "function") && toks[i + 1].v === name) {
      let j = i + 1;
      while (j < toks.length && toks[j].v !== "{") j++;
      let depth = 0;
      for (; j < toks.length; j++) {
        if (toks[j].v === "{") depth++;
        else if (toks[j].v === "}") {
          depth--;
          if (depth === 0) break;
        }
      }
      spans.push([toks[i].line, toks[j]?.line ?? Infinity]);
    }
  }
  return spans;
}

const lineOfIndex = (src, idx) => src.slice(0, idx).split("\n").length;

// 读文件级常量的值：const X = '表名'；const X = ['a', 'b']（取每个顶层元素的第一个字符串，兼容 CREATE_ORDER = [['表', spec], …]）
function readConsts(src) {
  const consts = new Map();
  for (const m of src.matchAll(/const\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*'([a-z_0-9]+)'/g)) consts.set(m[1], m[2]);
  for (const m of src.matchAll(/const\s+([A-Za-z_][A-Za-z0-9_]*)(?::[^=\n]+)?\s*=\s*\[/g)) {
    const name = m[1];
    let depth = 0;
    let i = m.index + m[0].length - 1;
    const start = i;
    for (; i < src.length; i++) {
      if (src[i] === "[") depth++;
      else if (src[i] === "]") {
        depth--;
        if (depth === 0) break;
      }
    }
    const body = src.slice(start, i + 1);
    // 每个顶层元素取第一个引号字符串；body[0] 是外层的 [，所以从深度 1 开始
    const items = [];
    depth = 1;
    let take = true;
    for (let j = 1; j < body.length - 1; j++) {
      const c = body[j];
      if (c === "[" || c === "{" || c === "(") depth++;
      else if (c === "]" || c === "}" || c === ")") depth--;
      else if (c === "," && depth === 1) take = true;
      else if (take && (c === "'" || c === '"')) {
        const close = body.indexOf(c, j + 1);
        if (close > 0) {
          items.push(body.slice(j + 1, close));
          take = false;
          j = close;
        }
      }
    }
    consts.set(name, items);
  }
  return consts;
}

function scanMigrationFile(absFile, relFile, knownTables, problems) {
  const src = readFileSync(absFile, "utf8");
  const toks = lex(src);
  // 文件级常量与循环变量：const TABLE = '…'；for (const name of DROP_ORDER)
  const consts = readConsts(src);
  const loopVars = new Map();
  for (const m of src.matchAll(/for\s*\(\s*const\s+(\w+)\s+of\s+([A-Za-z_][A-Za-z0-9_]*)/g)) loopVars.set(m[1], m[2]);
  const valueOf = (tok) => {
    if (!tok) return undefined;
    if (tok.k === "str") return unescapeStr(tok.v);
    if (tok.k !== "w") return undefined;
    if (consts.has(tok.v)) return consts.get(tok.v);
    if (loopVars.has(tok.v)) return consts.get(loopVars.get(tok.v));
    return undefined;
  };
  // 本地包装函数：const addPostsColumn = (name, definition) => createAddColumnMigration('posts', name, …)
  // 记下每个包装函数把哪个实参位映射到内层调用的表/列，调用点直接按包装函数解析
  const wrappers = new Map();
  const wrapperSpans = [];
  for (const m of src.matchAll(/const\s+(\w+)\s*=\s*\(([^)]*)\)\s*(?::[^=]+)?=>\s*\n?\s*(createAddColumnMigration|createDropColumnMigration|createSetNullableMigration|createDropNullableMigration|createAddIndexMigration|createRenameColumnMigration)\s*\(([^)]*)\)/g)) {
    const params = m[2].split(",").map((s) => s.trim().split(/[:?]/)[0].trim());
    const innerArgs = m[4].split(",").map((s) => s.trim().split(/[:?]/)[0].trim());
    const slotOf = (text) => {
      if (text === undefined || text === "") return null;
      const lit = /^'([a-z_0-9]+)'$/.exec(text);
      if (lit) return { literal: lit[1] };
      const idx = params.indexOf(text);
      return idx >= 0 ? { paramIdx: idx } : null;
    };
    wrappers.set(m[1], {
      op: m[3].replace(/^create/, "").replace(/Migration$/, ""),
      table: slotOf(innerArgs[0]),
      a: slotOf(innerArgs[1]),
      b: slotOf(innerArgs[2]),
    });
    wrapperSpans.push([lineOfIndex(src, m.index), lineOfIndex(src, m.index + m[0].length)]);
  }
  const ups = functionSpans(toks, "up");
  const downs = functionSpans(toks, "down");
  const inRange = (spans, line) => spans.some(([a, b]) => line >= a && line <= b);
  const entries = [];
  let prevWord = "";
  // 括号配平是按行数流的，实参里的记号要原样保留：把括号位置上的一次调用记成 {callee, open}
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.k === "w") {
      prevWord = t.v;
      continue;
    }
    if (t.k !== "p" || t.v !== "(") continue;
    const word = prevWord;
    prevWord = "";
    const callee = CALLEES.get(word);
    if (!callee) {
      // 本地包装函数的调用点：按内层 create*Migration 的语义解析
      const def = wrappers.get(word);
      if (!def) continue;
      // 定义语句本身（内层调用在定义里）也跳过
      if (wrapperSpans.some(([a, b]) => t.line >= a && t.line <= b)) continue;
      const kept = downs.length || ups.length ? inRange(ups, t.line) && !inRange(downs, t.line) : true;
      const { endLine, strs } = callSpan(toks, i);
      if (!kept) continue;
      const callArg = (n) => strs.find((s) => s.arg === n)?.v;
      const slotVal = (slot) => (slot === null ? undefined : slot.literal !== undefined ? slot.literal : callArg(slot.paramIdx + 1));
      const table = slotVal(def.table);
      const a = slotVal(def.a);
      const b = slotVal(def.b);
      if (table === undefined || a === undefined) {
        skippedOps.push(`${relFile}:${t.line} ${word}（包装函数的实参是运行时变量）`);
        continue;
      }
      const label = OP_LABEL[def.op] ?? def.op;
      let desc = label;
      if (["addColumn", "dropColumn", "setNullable", "dropNullable"].includes(def.op)) desc += ` \`${a}\``;
      if (def.op === "renameColumn") desc += ` \`${a}\` → \`${b}\``;
      if (def.op === "addIndex") {
        const cols = strs.filter((s) => s.arg === def.a.paramIdx + 1).map((s) => s.v);
        desc += ` (${cols.join(", ")})`;
      }
      if (knownTables.has(table)) entries.push({ table, start: t.line, end: endLine, desc });
      continue;
    }
    // 只取 up 函数区间内的操作；不在任何函数里的（helper 单调用文件）是 up 本身
    const kept = downs.length || ups.length ? inRange(ups, t.line) && !inRange(downs, t.line) : true;
    const { endLine, strs } = callSpan(toks, i);
    if (!kept) continue;
    // 包装函数定义体里的内层调用，由调用点按包装函数解析，这里跳过
    if (wrapperSpans.some(([a, b]) => t.line >= a && t.line <= b)) continue;
    if (callee === "raw") {
      const sql = strs.find((s) => s.arg === 1)?.v ?? "";
      const m = /ALTER TABLE\s+(`?([a-z_0-9]+)`?|\?\?)/.exec(sql);
      if (!m) continue;
      const bind = strs.filter((s) => s.arg === 2).map((s) => s.v);
      const table = m[1] === "??" ? (bind[0] ?? "（绑定参数）") : m[2];
        const chg = /CHANGE\s+`?(\w+)`?\s+`?(\w+)`?/.exec(sql);
        const op = chg ? `改列 \`${chg[1]}\` → \`${chg[2]}\`` : /ADD INDEX|ADD UNIQUE/.test(sql) ? "加索引" : /DROP INDEX/.test(sql) ? "删索引" : /ADD COLUMN/.test(sql) ? "加列" : /MODIFY/.test(sql) ? "改类型" : "ALTER";
      if (knownTables.has(table)) entries.push({ table, start: t.line, end: endLine, desc: `${op}（原生 ALTER TABLE）` });
      continue;
    }
    // 对象实参形式的命令：commands.dropForeign({ fromTable, fromColumn, toTable, toColumn })
    if (callee === "addForeign" || callee === "dropForeign") {
      const fromTable = strs.find((s) => s.key === "fromTable")?.v;
      const fromColumn = strs.find((s) => s.key === "fromColumn")?.v;
      const toTable = strs.find((s) => s.key === "toTable")?.v;
      const toColumn = strs.find((s) => s.key === "toColumn")?.v;
      if (!fromTable) {
        problems.push(`${relFile}: 第 ${t.line} 行的 ${callee} 没有读到 fromTable`);
        continue;
      }
      const desc = `${OP_LABEL[callee]} \`${fromColumn}\` → \`${toTable}.${toColumn}\``;
      if (knownTables.has(fromTable)) entries.push({ table: fromTable, start: t.line, end: endLine, desc });
      continue;
    }
    // 实参记号按第几个实参归组，供字符串常量/文件常量解析
    const argToks = [];
    let depth = 0;
    let arg = 1;
    for (let q = i + 1; q < toks.length; q++) {
      const tk = toks[q];
      if (tk.k === "p") {
        if (tk.v === "(" || tk.v === "[" || tk.v === "{") depth++;
        else if (tk.v === ")" && --depth === 0) break;
        else if (tk.v === "," && depth === 1) arg++;
        continue;
      }
      argToks.push({ arg, tk });
    }
    const argVal = (n) => valueOf(argToks.find((x) => x.arg === n && (x.tk.k === "str" || x.tk.k === "w"))?.tk);
    const firstVal = argVal(1);
    if (callee === "changeIndex") {
      // 本文件的辅助函数 changeIndex(knex, 表, 列, 'add'|'drop')
      const table = argVal(2);
      const cols = strs.filter((s) => s.arg === 3).map((s) => s.v);
      const colsVal = Array.isArray(argVal(3)) ? argVal(3) : cols;
      const desc = `${argVal(4) === "drop" ? "删索引" : "加索引"} (${(colsVal.length ? colsVal : cols).join(", ")})`;
      if (table && knownTables.has(table)) entries.push({ table, start: t.line, end: endLine, desc });
      continue;
    }
    const firstList = Array.isArray(firstVal) ? firstVal : firstVal ? [firstVal] : [];
    if (!firstList.length) {
      // 实参是运行时变量（局部包装函数的参数等），无法静态落到某张表：记下来汇报
      skippedOps.push(`${relFile}:${t.line} ${callee}（实参是运行时变量）`);
      continue;
    }
    const label = OP_LABEL[callee] ?? callee;
    if (callee === "dropTables") {
      const names = strs.filter((s) => s.arg === 1).map((s) => s.v);
      for (const table of names.length ? names : firstList) {
        if (knownTables.has(table)) entries.push({ table, start: t.line, end: endLine, desc: label });
      }
      continue;
    }
    const first = firstList[0];
    const second = strs.filter((s) => s.arg === 2);
    const secondVal = argVal(2);
    let desc = label;
    if (["addColumn", "dropColumn", "setNullable", "dropNullable"].includes(callee) && second[0]) desc += ` \`${second[0].v}\``;
    if (callee === "renameColumn") {
      const third = strs.find((s) => s.arg === 3 && s.depth === 1);
      desc += ` \`${second[0]?.v}\` → \`${third?.v}\``;
    }
    if (["addIndex", "dropIndex", "addUnique", "dropUnique"].includes(callee) && second.length) {
      desc += ` (${second.map((s) => s.v).join(", ")})`;
    }
    if (callee === "renameTable") {
      desc += ` \`${first}\` → \`${secondVal}\``;
    }
    const tables = callee === "renameTable" ? [first, secondVal] : firstList;
    for (const table of tables) {
      if (table && knownTables.has(table)) entries.push({ table, start: t.line, end: endLine, desc });
    }
  }
  return entries;
}

function versionOrder(dir) {
  return dir.split(".").map(Number);
}

// 语义化版本按组件逐个比较（JS 的数组关系比较会先转字符串，5.120 会排到 5.19 前面）
function compareVersions(a, b) {
  const va = versionOrder(a);
  const vb = versionOrder(b);
  for (let i = 0; i < Math.max(va.length, vb.length); i++) {
    const x = va[i] ?? 0;
    const y = vb[i] ?? 0;
    if (x !== y) return x - y;
  }
  return a < b ? -1 : a > b ? 1 : 0;
}

// 汇总每个表的结构演进：按迁移文件归类，给「路径:行号」与操作说明
function migrationNotesByTable(repoRoot, tables, problems) {
  const knownTables = new Set(tables);
  const byTable = new Map(tables.map((t) => [t, []]));
  const versionsDir = join(repoRoot, VERSIONS_DIR);
  const versions = readdirSync(versionsDir).sort(compareVersions);
  let files = 0;
  for (const version of versions) {
    const dir = join(versionsDir, version);
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".ts")).sort()) {
      const rel = `${VERSIONS_DIR}/${version}/${file}`;
      const entries = scanMigrationFile(join(dir, file), rel, knownTables, problems);
      if (!entries.length) continue;
      files++;
      // 每张表每个文件归并成一条「路径:行号,行号（说明、说明）」
      const perTable = new Map();
      for (const e of entries) {
        if (!perTable.has(e.table)) perTable.set(e.table, []);
        perTable.get(e.table).push(e);
      }
      for (const [table, list] of perTable) {
        const ranges = [...new Set(list.map((e) => `${e.start}-${e.end}`))].join(",");
        const desc = [...new Set(list.map((e) => e.desc.replace(/`/g, "")))].join("、");
        byTable.get(table)?.push(`\`${rel}:${ranges}\`（${desc}）`);
      }
    }
  }
  const notes = new Map();
  for (const [table, list] of byTable) {
    if (!list.length) continue;
    notes.set(table, `建表后的结构演进（versions 迁移）：${list.join("、")}。`);
  }
  return { notes, files };
}

// ---------- 交叉校验的独立线索：Bookshelf 模型的关系列 + fixtures.json 的夹具字段 ----------
const camelToSnake = (s) => s.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();

function collectModelEvidence(repoRoot) {
  const dir = join(repoRoot, MODELS_DIR);
  const tableOf = new Map(); // 模型名（如 Post）→ 表名，来自每个模型文件自己的 tableName 声明
  const relations = [];
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".js")).sort()) {
    const src = readFileSync(join(dir, file), "utf8");
    const tm = /tableName:\s*'([a-z_]+)'/.exec(src);
    if (!tm) continue;
    const modelName = file.replace(/\.js$/, "").split("-").map((s) => s[0].toUpperCase() + s.slice(1)).join("");
    tableOf.set(modelName, tm[1]);
    for (const m of src.matchAll(/belongsToMany\('([A-Za-z]+)',\s*'([a-z_]+)',\s*'([a-z_]+)',\s*'([a-z_]+)'/g)) {
      relations.push({ model: modelName, table: tm[1], kind: "belongsToMany", target: m[1], joinTable: m[2], cols: [m[3], m[4]] });
    }
    for (const m of src.matchAll(/(?:hasMany|hasOne|belongsTo)\('([A-Za-z]+)',\s*'([a-z_]+)'/g)) {
      relations.push({ model: modelName, table: tm[1], kind: m[0].startsWith("belongsTo") ? "belongsTo" : "hasMany", target: m[1], fk: m[2] });
    }
    for (const m of src.matchAll(/foreignKey:\s*'([a-z_]+)'/g)) {
      relations.push({ model: modelName, table: tm[1], kind: "fkProp", fk: m[1] });
    }
  }
  return { tableOf, relations };
}

function fixtureEvidence(repoRoot, tableOf) {
  const fixtures = JSON.parse(readFileSync(join(repoRoot, FIXTURES_FILE), "utf8"));
  const out = []; // { table, key }
  for (const model of fixtures.models ?? []) {
    const table = tableOf.get(model.name);
    if (!table) continue;
    for (const entry of model.entries ?? []) {
      for (const [key, value] of Object.entries(entry)) {
        // 数组值是夹具里的关系（如 users.roles），不是列
        if (Array.isArray(value)) continue;
        out.push({ table, key: camelToSnake(key) });
      }
    }
  }
  return out;
}

// ---------- emit ----------
let crossCheckLines = [];

emit({
  project: "cms-ghost",
  title: "Ghost",
  usage: `源码根目录须是 TryGhost/Ghost 在 commit 9502144 上的快照根（monorepo 的 ghost/ 目录在它下面，含 ghost/core/server）。`,
  intro:
    "Ghost 的表结构有唯一权威声明：schema.ts 逐列声明每张表的类型、可空、默认、唯一、索引与外键，knex-migrator 建库时按它生成全部 DDL，之后的版本迁移也先改它再写迁移，本文件照录这份声明的最终状态，由 `scripts/extract/cms-ghost.mjs` 从源码提取，不做概括。",
  legend: [
    "**列**：schema.ts 里该表的声明列，列名即数据库里的列名，顺序照声明（含 `...sortableBy()` 展开出的 `sort_order`）。",
    "**类型**：`声明 → MySQL 类型`。string 的 maxlength 缺省 191（commands.addTableColumn）；text 的 fieldtype long/medium 对应 longtext/mediumtext；boolean 在 MySQL 是 tinyint(1)；integer/bigInteger 对应 int/bigint（unsigned 照声明）；dateTime 对应 datetime；binary(N) 对应 varbinary(N)。Ghost 跑在 MySQL 与 SQLite 上，这里以默认支持的 MySQL 方言为准。",
    "**可空与默认**：声明里 nullable: true 才可空，否则 NOT NULL；defaultTo 照录。validations（isIn/isLength 等）是应用层校验，不生成数据库约束，不列。",
    "**主键与外键**：主键是 24 位字符串 id（声明 primary: true），全库没有自增列；复合主键与复合外键在 @@PRIMARY_KEY@@ / @@FOREIGN_KEYS@@ 声明；删除行为 cascadeDelete/restrictDelete/setNullDelete 对应 CASCADE/RESTRICT/SET NULL，未声明时是数据库默认 NO ACTION。",
    "**索引**：列级 index/unique 与 @@INDEXES@@ / @@UNIQUE_CONSTRAINTS@@ 声明的索引，名字按 knex 规则派生 `表_列_index` / `表_列_unique`（lib/default-index-name.ts 照 knex 移植），可显式命名；对象形式的 length 是 MySQL 前缀索引。",
    "**检查约束**：string 列的 pattern 在 MySQL 上生成 `列 REGEXP '模式'` 的检查约束，名 `表_列_check`；slugPattern(分隔符) 按 lib/slug.ts 的实现展开。",
    "**结构演进**：表后的「建表后的结构演进」列出 versions/ 目录里改过这张表的迁移（`路径:行号` 可审计）；schema.ts 已是全部迁移的最终结果，行号只是历史线索。",
  ],
  SECTION_SLUGS,
  source: `TryGhost/Ghost（MIT）commit \`9502144\` 的 ghost/core/server/data/schema/schema.ts：每张表的「来源」行给出它在 schema.ts 里的声明块与行号。建库时 knex-migrator init（ghost/core/server/data/migrations/init/1-create-tables.ts）按这份声明创建全部表；版本迁移（ghost/core/server/data/migrations/versions/）加删改列时同样以它为准——迁移 helper 把 schema.ts 里的列定义直接交给 commands.addColumn。声明到 DDL 的规则出自 commands.ts 的 createTable/addTableColumn 与 lib/default-index-name.ts、lib/foreign-keys.ts、lib/column-patterns.ts；类型到 MySQL 的映射出自 knex 的 MySQL 方言。`,
  extract: ({ sections, repoRoot, problems }) => {
    const mapTables = new Set(sections.flatMap((s) => s.tables));
    const schemaSrc = readFileSync(join(repoRoot, SCHEMA_FILE), "utf8");
    const { props } = parseSchema(schemaSrc);
    const entries = new Map();
    for (const prop of props) {
      if (!prop.key) {
        problems.push(`${SCHEMA_FILE}:${prop.keyLine}：读不懂顶层展开 ${prop.spread}`);
        continue;
      }
      const columns = [];
      const options = {};
      for (const item of prop.value) {
        if (item.spread) {
          if (item.spread !== "sortableBy") {
            problems.push(`${SCHEMA_FILE}:${item.keyLine}：不认识的展开 ${item.spread}`);
            continue;
          }
          columns.push({ key: "sort_order", value: { type: "integer", nullable: false, unsigned: true, defaultTo: 0 } });
          continue;
        }
        if (item.key.startsWith("@@")) options[item.key] = toValue(item.value);
        else columns.push({ ...item, value: toValue(item.value) });
      }
      entries.set(prop.key, { keyLine: prop.keyLine, endLine: prop.endLine, columns, options });
    }
    const { notes } = migrationNotesByTable(repoRoot, [...entries.keys()], problems);
    const modelEv = collectModelEvidence(repoRoot);
    const fixEv = fixtureEvidence(repoRoot, modelEv.tableOf);
    const out = new Map();
    const colsByTable = new Map();
    for (const s of sections) {
      const defs = [];
      for (const t of s.tables) {
        const entry = entries.get(t);
        if (!entry) {
          problems.push(`全景里的 ${t} 在 schema.ts 里没有声明`);
          continue;
        }
        colsByTable.set(t, new Set(entry.columns.map((c) => c.key)));
        defs.push(toDef(t, entry, notes.get(t) ?? "", problems));
      }
      out.set(s.title, defs);
    }
    // 交叉校验：模型关系列与夹具字段应当在生成的表里；反向数列数比对
    const missing = [];
    for (const rel of modelEv.relations) {
      const tableOf = (name) => modelEv.tableOf.get(name) ?? null;
      const has = (table, col) => colsByTable.get(table)?.has(col) ?? false;
      if (rel.kind === "belongsToMany") {
        if (!colsByTable.has(rel.joinTable)) {
          missing.push(`${rel.model}.belongsToMany：中间表 ${rel.joinTable} 不在全景里`);
          continue;
        }
        for (const col of rel.cols) if (!has(rel.joinTable, col)) missing.push(`${rel.joinTable}.${col}（${rel.model} 的 belongsToMany 关系列）`);
        continue;
      }
      const targetTable = tableOf(rel.target);
      if (rel.kind === "belongsTo") {
        if (!has(rel.table, rel.fk)) missing.push(`${rel.table}.${rel.fk}（${rel.model}.belongsTo(${rel.target}) 的外键列）`);
      } else if (rel.kind === "hasMany" || rel.kind === "hasOne") {
        if (targetTable && !has(targetTable, rel.fk)) missing.push(`${targetTable}.${rel.fk}（${rel.model}.${rel.kind}(${rel.target}) 的外键列）`);
      } else if (rel.kind === "fkProp") {
        // relationsMeta 的 foreignKey 指向目标表，不在模型自己的表上：找不到时再查全部表
        const anywhere = [...colsByTable.values()].some((cols) => cols.has(rel.fk));
        if (!has(rel.table, rel.fk) && !anywhere) missing.push(`${rel.table}.${rel.fk}（${rel.model} 关系的 foreignKey 属性）`);
      }
    }
    const fixMissing = fixEv.filter(({ table, key }) => !colsByTable.get(table)?.has(key));
    const touched = [...colsByTable.keys()].filter((t) => fixEv.some((f) => f.table === t) || modelEv.relations.some((r) => r.table === t || r.joinTable === t));
    crossCheckLines = [
      `模型关系列 ${modelEv.relations.length} 条、夹具字段 ${fixEv.length} 个（覆盖 ${touched.length} 张表）；对不上的 ${missing.length + fixMissing.length} 条见下`,
      ...missing.map((m) => `  模型层：${m}`),
      ...fixMissing.map(({ table, key }) => `  夹具：${table}.${key}`),
      `迁移扫描：${skippedOps.length} 处调用的实参是运行时变量，没有计入结构演进说明`,
      ...skippedOps.slice(0, 20).map((s) => `  ${s}`),
    ];
    return out;
  },
  crossCheck: () => crossCheckLines,
});
