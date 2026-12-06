#!/usr/bin/env node
// 从 Immich 的源码里提取每张表的原始字段，写成建模库的「表结构」文件。
// 用法：
//   node skills/playbook-data-modeling/scripts/extract/photos-immich.mjs <源码根目录>
// 源码根目录是 immich-app/immich 在卡片声明的 commit 上的源码，至少要含 server/src/schema（tables 与
// migrations 两个目录）。输出写到 references/detail/photos-immich/schema/，一个子域一个文件，划分取自全景。
// 这个项目只支持 PostgreSQL：表由 @immich/sql-tools 的装饰器声明（server/src/schema/tables/*.table.ts）经
// sql-tools 生成的迁移链（server/src/schema/migrations/，1744910873969-InitialMigration 起）落到数据库。
// 本脚本回放全部迁移得到每张表的最终 DDL（列、类型、约束、索引、注释），以回放结果为准逐列照录；声明文件
// 提供每张表「来源」的文件与行号，并作为独立线索与回放结果逐列核对。两处不一致时报错退出，由人核对后定夺。
// 读全景、校验覆盖、写文件由 _shared.mjs 负责。
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { emit, esc } from "./_shared.mjs";

const BASELINE = "a703878";
const MIGRATIONS_DIR = "server/src/schema/migrations";
const TABLES_DIR = "server/src/schema/tables";

// 全景小节 → 文件名。已有同名深读的与深读同名，没有的起简短英文名。
const SECTION_SLUGS = {
  资产本体与派生文件: "asset-and-files",
  "人物、人脸与检索": "people-and-search",
  相册与共享: "albums-and-sharing",
  组织与回忆: "organization-and-memories",
  账号与凭据: "identity-and-credentials",
  同步与审计: "sync-and-audit",
  "互动、插件与工作流": "activity-and-workflows",
};

const rootError = `源码根目录须是 immich-app/immich 在 commit ${BASELINE.slice(0, 8)} 上的源码，须能找到 ${MIGRATIONS_DIR} 与 ${TABLES_DIR}。`;

// ---------- TS 源码的字符级扫描：跳过注释、字符串与模板串，记录行号 ----------
// 返回 [{ ch, line }]，只保留结构字符；模板串整体跳过（其内容不参与括号配对）。
function scanCode(src) {
  const out = [];
  let line = 1;
  let i = 0;
  const push = (ch) => out.push({ ch, line });
  while (i < src.length) {
    const c = src[i];
    if (c === "/" && src[i + 1] === "/") {
      while (i < src.length && src[i] !== "\n") i++;
      continue;
    }
    if (c === "/" && src[i + 1] === "*") {
      i += 2;
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) {
        if (src[i] === "\n") line++;
        i++;
      }
      i += 2;
      continue;
    }
    if (c === '"' || c === "'") {
      i++;
      while (i < src.length && src[i] !== c) {
        if (src[i] === "\\") i++;
        if (src[i] === "\n") line++;
        i++;
      }
      i++;
      continue;
    }
    if (c === "`") {
      // 模板串：跳过 ${...}（内层可再嵌字符串/模板）
      i++;
      let depth = 0;
      while (i < src.length) {
        const t = src[i];
        if (t === "\\") { i += 2; continue; }
        if (t === "\n") line++;
        if (depth === 0) {
          if (t === "`") break;
          if (t === "$" && src[i + 1] === "{") { depth = 1; i += 2; continue; }
        } else if (t === "{" && depth > 0) depth++;
        else if (t === "}") { depth--; if (depth === 0) { i++; continue; } }
        i++;
      }
      i++;
      continue;
    }
    if (c === "\n") { line++; i++; continue; }
    push(c);
    i++;
  }
  return out;
}

// 在扫描结果里做括号配对：start 是 `{` 的下标，返回配对 `}` 的下标（items 元素用 key 取字符）
function matchBrace(items, start, key = "ch") {
  let depth = 0;
  for (let k = start; k < items.length; k++) {
    const ch = items[k][key];
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return k;
    }
  }
  return -1;
}

// up 函数体的行号范围与文本（个别迁移的 up 无 db 参数）
function extractUpFunction(src) {
  const m = /export async function up\([^)]*\): Promise<void> \{/.exec(src);
  if (!m) return null;
  const declLine = src.slice(0, m.index).split("\n").length;
  const chars = scanCode(src);
  const target = chars.findIndex((t) => t.ch === "{" && t.line === declLine);
  if (target === -1) return null;
  const end = matchBrace(chars, target);
  const startLine = chars[target].line;
  const endLine = chars[end].line;
  return { text: src.split("\n").slice(startLine - 1, endLine).join("\n"), startLine, endLine };
}

// 提取 up() 里的每一条待执行语句：sql`…` 模板与 sql.raw(`…`)
function extractStatements(upBody, fileSrc, file, problems) {
  const out = [];
  const baseLine = upBody.startLine;
  const body = upBody.text;
  const re = /await sql(?:\.raw)?`((?:[^`\\]|\\.)*)`(?:\s*\)|\s*;)?|await sql\.raw\(`((?:[^`\\]|\\.)*)`\)/g;
  let m;
  while ((m = re.exec(body))) {
    const raw = m[1] ?? m[2];
    const line = baseLine + body.slice(0, m.index).split("\n").length - 1;
    const text = raw.replace(/\\`/g, "`");
    const isRaw = m[2] !== undefined;
    // StandardizeNames 的表改名走 sql.raw(`ALTER TABLE "${oldName}" RENAME TO "${newName}"`)，
    // 循环展开模块顶部的同名数组（改名数组在 up() 外，按整份文件找）
    if (/ALTER TABLE "\$\{oldName\}" RENAME TO "\$\{newName\}"/.test(text)) {
      const names = [...fileSrc.matchAll(/\{ oldName: '([^']+)', newName: '([^']+)' \}/g)].map((x) => ({ old: x[1], new: x[2] }));
      if (!names.length) problems.push(`${file}: 改名数组解析不出`);
      out.push({ text: `__TABLE_RENAMES__ ${JSON.stringify(names)}`, line, isRaw: true });
      continue;
    }
    out.push({ text, line, isRaw });
  }
  return out;
}

// ---------- SQL 语句解析（PostgreSQL DDL 子集） ----------
// 去掉 /* */ 注释（引号内不动）
function stripSqlComments(text) {
  let out = "";
  let i = 0;
  let inStr = false;
  while (i < text.length) {
    const c = text[i];
    if (c === "'") inStr = !inStr;
    if (!inStr && c === "/" && text[i + 1] === "*") {
      const close = text.indexOf("*/", i + 2);
      i = close === -1 ? text.length : close + 2;
      continue;
    }
    out += c;
    i++;
  }
  return out.replace(/\s+/g, " ").trim();
}

// 顶层分隔（深度感知，'…' 字符串里的分隔符不切）
function splitTop(text, sep = ",") {
  const out = [];
  let cur = "";
  let depth = 0;
  let inStr = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "'") inStr = !inStr;
    if (!inStr) {
      if (c === "(") depth++;
      else if (c === ")") depth--;
      else if (c === sep && depth === 0) { out.push(cur); cur = ""; continue; }
    }
    cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim()).filter(Boolean);
}

const unq = (s) => s.replace(/^"([^"]*)"$/, "$1");
// 普通列引用：带引号或不带引号的裸标识符；其余（函数、表达式）算表达式项
const isPlainCol = (it) => /^"[^"]+"$/.test(it.trim()) || /^[A-Za-z_][A-Za-z0-9_]*$/.test(it.trim());
const PG_TYPE_WORDS = new Set(["with", "without", "time", "zone", "varying", "precision", "character"]);

// 一条 PG 列定义：`"ownerId" uuid NOT NULL DEFAULT immich_uuid_v7()`
function parsePgColumn(item, problems, where) {
  const clean = item.replace(/\s+/g, " ").trim();
  const m = /^"([^"]+)"\s+([\s\S]+)$/.exec(clean);
  if (!m) { problems.push(`${where}：解析不了列定义「${clean.slice(0, 80)}」`); return null; }
  const name = m[1];
  let rest = m[2];
  // 类型：多词类型（timestamp with[out] time zone、character varying、double precision）用正则贪心匹配，再接可选 (N[,M]) 与 []
  const tm = /^(timestamp with(?:out)? time zone|character varying|double precision|[A-Za-z_][A-Za-z0-9_]*)/i.exec(rest);
  if (!tm) { problems.push(`${where}：解析不了列类型「${clean.slice(0, 80)}」`); return null; }
  const type = tm[1].toLowerCase();
  let tail = rest.slice(tm[0].length);
  const size = /^(\(\d+(?:\s*,\s*\d+)?\))/.exec(tail);
  let consume = type + (size ? size[1] : "");
  tail = size ? tail.slice(size[1].length) : tail;
  const arr = /^\[\]/.exec(tail);
  if (arr) { consume += "[]"; tail = tail.slice(2); }
  tail = tail.trim();
  const lower = ` ${tail.toLowerCase()} `;
  const notNull = lower.includes(" not null ");
  const unique = /(^|\s)unique(\s|$)/.test(lower);
  const identity = lower.includes("generated") && lower.includes("identity");
  const dm = /\bdefault ([\s\S]+)$/i.exec(tail);
  const defaultExpr = dm ? dm[1].trim().replace(/;$/, "") : undefined;
  return { name, type: consume, notNull, unique, identity, defaultExpr };
}

// 表级约束：PRIMARY KEY (…) / CONSTRAINT "n" FOREIGN KEY (…) REFERENCES … / UNIQUE (…) / CHECK (…)
function parsePgTableConstraint(item, problems, where) {
  const clean = item.replace(/\s+/g, " ").trim();
  let m = /^(?:CONSTRAINT\s+"([^"]+)"\s+)?PRIMARY\s*KEY\s*\(([^)]*)\)/i.exec(clean);
  if (m) return { kind: "pk", name: m[1] ?? null, cols: m[2].split(",").map((c) => unq(c.trim().replace(/\s+/g, " "))) };
  m = /^(?:CONSTRAINT\s+"([^"]+)"\s+)?UNIQUE\s*\(([^)]*)\)/i.exec(clean);
  if (m) return { kind: "unique", name: m[1] ?? null, cols: m[2].split(",").map((c) => unq(c.trim())) };
  m = /^(?:CONSTRAINT\s+"([^"]+)"\s+)?FOREIGN\s*KEY\s*\(([^)]*)\)\s*REFERENCES\s+"?([A-Za-z_][A-Za-z0-9_]*)"?\s*\(([^)]*)\)(.*)$/i.exec(clean);
  if (m) {
    const actions = {};
    const upd = /ON\s+UPDATE\s+(CASCADE|RESTRICT|NO\s+ACTION|SET\s+NULL|SET\s+DEFAULT)/i.exec(m[5] ?? "");
    const del = /ON\s+DELETE\s+(CASCADE|RESTRICT|NO\s+ACTION|SET\s+NULL|SET\s+DEFAULT)/i.exec(m[5] ?? "");
    if (upd) actions.onUpdate = upd[1].replace(/\s+/g, " ").toUpperCase();
    if (del) actions.onDelete = del[1].replace(/\s+/g, " ").toUpperCase();
    return { kind: "fk", name: m[1] ?? null, cols: m[2].split(",").map((c) => unq(c.trim())), refTable: m[3], refCols: m[4].split(",").map((c) => unq(c.trim())), ...actions };
  }
  m = /^(?:CONSTRAINT\s+"([^"]+)"\s+)?CHECK\s*\(([\s\S]+)\)$/i.exec(clean);
  if (m) return { kind: "check", name: m[1] ?? null, expr: m[2].trim() };
  problems.push(`${where}：解析不了表级约束「${clean.slice(0, 80)}」`);
  return null;
}

// CREATE TABLE 语句
function parseCreateTable(stmtText, problems, where) {
  const m = /^CREATE TABLE\s+"?([A-Za-z_][A-Za-z0-9_]*)"?\s*\(/i.exec(stmtText);
  if (!m) { problems.push(`${where}：CREATE TABLE 解析不了「${stmtText.slice(0, 80)}」`); return null; }
  const name = m[1];
  const open = stmtText.indexOf("(", m.index + m[0].length - 1);
  let depth = 0;
  let close = -1;
  let inStr = false;
  for (let i = open; i < stmtText.length; i++) {
    const c = stmtText[i];
    if (c === "'") inStr = !inStr;
    if (!inStr) {
      if (c === "(") depth++;
      else if (c === ")") { depth--; if (depth === 0) { close = i; break; } }
    }
  }
  const body = stmtText.slice(open + 1, close);
  const cols = [];
  const constraints = [];
  for (const item of splitTop(body)) {
    if (/^PRIMARY\s*KEY/i.test(item) || /^CONSTRAINT/i.test(item) || /^UNIQUE/i.test(item) || /^FOREIGN/i.test(item) || /^CHECK/i.test(item)) {
      const con = parsePgTableConstraint(item, problems, where);
      if (con) constraints.push(con);
      continue;
    }
    const col = parsePgColumn(item, problems, where);
    if (col) cols.push(col);
  }
  return { name, cols, constraints };
}

// CREATE [UNIQUE] INDEX：名称、表、USING、列/表达式、WHERE、WITH
function parseCreateIndex(stmtText, problems, where) {
  const head = /^CREATE\s+(UNIQUE\s+)?INDEX\s+(?:IF\s+NOT\s+EXISTS\s+)?"([^"]+)"\s+ON\s+(?:ONLY\s+)?"([^"]+)"\s*(?:USING\s+(\w+)\s*)?\(/i.exec(stmtText);
  if (!head) { problems.push(`${where}：CREATE INDEX 解析不了「${stmtText.slice(0, 90)}」`); return null; }
  const open = stmtText.indexOf("(", head.index + head[0].length - 1);
  let depth = 0;
  let close = -1;
  let inStr = false;
  for (let i = open; i < stmtText.length; i++) {
    const c = stmtText[i];
    if (c === "'") inStr = !inStr;
    if (!inStr) {
      if (c === "(") depth++;
      else if (c === ")") { depth--; if (depth === 0) { close = i; break; } }
    }
  }
  const tail = stmtText.slice(close + 1);
  const whereM = /\bWHERE\s+([\s\S]+)$/i.exec(tail);
  const withM = /\bWITH\s*\(([^)]*)\)/i.exec(tail);
  return {
    name: head[2],
    table: head[3],
    unique: Boolean(head[1]),
    using: head[4] ?? "btree",
    items: splitTop(stmtText.slice(open + 1, close)).map((s) => s.replace(/\s+/g, " ").trim()),
    where: whereM ? whereM[1].trim() : null,
    with: withM ? withM[1].trim() : null,
  };
}

// __TABLE_RENAMES__ 标记（StandardizeNames 的改名数组）
function parseTableRenames(stmtText) {
  return JSON.parse(stmtText.replace(/^__TABLE_RENAMES__\s*/, "")).map((x) => ({ old: x.old, new: x.new }));
}

// ================= 回放状态 =================
function newSchema() {
  return {
    tables: new Map(), // 名 → { name, cols: Map(名→{type,notNull,defaultExpr,identity}), colOrder: [], pks: [], constraints: [], fks: [], checks: [], indexes: [], comments: Map(列→注释), history: [] }
  };
}

function ensureTable(schema, name, problems, where) {
  if (!schema.tables.has(name)) { problems.push(`${where}：引用了不存在的表 ${name}`); return null; }
  return schema.tables.get(name);
}

function applyDdl(schema, stmt, problems) {
  const where = `回放 ${stmt.file}:${stmt.line}`;
  const text = stmt.text;
  let m;
  if (text.startsWith("__TABLE_RENAMES__")) {
    for (const { old, new: newName } of parseTableRenames(text)) {
      const t = schema.tables.get(old);
      if (!t) { problems.push(`${where}：改名的表 ${old} 不存在`); continue; }
      t.history.push({ line: stmt.line, file: stmt.file, what: `由表 \`${old}\` 改名` });
      schema.tables.delete(old);
      t.name = newName;
      schema.tables.set(newName, t);
      for (const idx of t.indexes) idx.table = newName;
      for (const fk of t.fks) if (fk.refTable === old) fk.refTable = newName;
      for (const other of schema.tables.values()) {
        if (other.name === newName) continue;
        for (const fk of other.fks) if (fk.refTable === old) fk.refTable = newName;
      }
    }
    return;
  }
  const clean = stripSqlComments(text).replace(/;$/, "").trim();
  if (!clean) return;
  if ((m = /^CREATE TABLE\s/i.exec(clean))) {
    const t = parseCreateTable(clean, problems, where);
    if (!t) return;
    if (schema.tables.has(t.name)) problems.push(`${where}：表 ${t.name} 被建了两次`);
    const table = {
      name: t.name,
      created: { file: stmt.file, line: stmt.line },
      cols: new Map(), colOrder: [], pks: [], uniques: [], fks: [], checks: [], indexes: [], comments: new Map(), history: [],
    };
    schema.tables.set(t.name, table);
    for (const col of t.cols) {
      table.cols.set(col.name, col);
      table.colOrder.push(col.name);
    }
    for (const con of t.constraints) applyConstraint(table, con, problems, where, stmt);
    return;
  }
  if ((m = /^ALTER TABLE\s/i.exec(clean))) {
    const tm = /^ALTER TABLE\s+"?([A-Za-z_][A-Za-z0-9_]*)"?\s+([\s\S]+)$/i.exec(clean);
    if (!tm) { problems.push(`${where}：ALTER TABLE 解析不了「${clean.slice(0, 80)}」`); return; }
    const table = ensureTable(schema, tm[1], problems, where);
    if (!table) return;
    for (const action of splitTop(tm[2])) {
      applyAlterAction(table, action, problems, where, stmt);
    }
    return;
  }
  if ((m = /^CREATE\s+(UNIQUE\s+)?INDEX\s/i.exec(clean))) {
    const idx = parseCreateIndex(clean, problems, where);
    if (!idx) return;
    const table = ensureTable(schema, idx.table, problems, where);
    if (!table) return;
    table.indexes.push({ ...idx, table: table.name, created: { file: stmt.file, line: stmt.line } });
    return;
  }
  if ((m = /^DROP INDEX\s+(?:IF\s+EXISTS\s+)?"([^"]+)"/i.exec(clean))) {
    const name = m[1];
    let hit = null;
    for (const t of schema.tables.values()) {
      const at = t.indexes.findIndex((i) => i.name === name);
      if (at !== -1) { hit = { t, at }; break; }
    }
    if (!hit) problems.push(`${where}：DROP INDEX 的索引 ${name} 不存在`);
    else {
      hit.t.indexes.splice(hit.at, 1);
      hit.t.history.push({ line: stmt.line, file: stmt.file, what: `删索引 \`${name}\`` });
    }
    return;
  }
  if ((m = /^ALTER INDEX\s+"([^"]+)"\s+RENAME\s+TO\s+"([^"]+)"/i.exec(clean))) {
    const [, from, to] = m;
    let hit = null;
    for (const t of schema.tables.values()) {
      const idx = t.indexes.find((i) => i.name === from);
      if (idx) { hit = idx; break; }
    }
    if (!hit) problems.push(`${where}：改名的索引 ${from} 不存在`);
    else hit.name = to;
    return;
  }
  if ((m = /^CREATE TYPE\s+"?([A-Za-z_][A-Za-z0-9_]*)"?\s+AS\s+ENUM\s*\(/i.exec(clean))) return; // 枚举类型内容不影响列结构
  if ((m = /^ALTER TYPE\s+"?([A-Za-z_][A-Za-z0-9_]*)"?\s+ADD\s+VALUE/i.exec(clean))) return;
  if ((m = /^DROP TABLE\s+(?:IF\s+EXISTS\s+)?"?([A-Za-z_][A-Za-z0-9_]*)"?(?:\s+CASCADE)?$/i.exec(clean))) {
    const name = m[1];
    if (!schema.tables.has(name)) problems.push(`${where}：删的表 ${name} 不存在`);
    else schema.tables.delete(name);
    return;
  }
  if ((m = /^COMMENT ON COLUMN\s+"?([A-Za-z_][A-Za-z0-9_]*)"?\."?([A-Za-z_][A-Za-z0-9_]*)?"?\s+IS\s+'((?:[^']|'')*)'/i.exec(clean))) {
    const table = ensureTable(schema, m[1], problems, where);
    if (table) {
      table.comments.set(m[2], m[3].replace(/''/g, "'"));
      table.history.push({ line: stmt.line, file: stmt.file, what: `列 \`${m[2]}\` 加注释` });
    }
    return;
  }
  // 与表结构无关的语句：函数、触发器、扩展、数据操作、DO 块、ANALYZE、数据库级设置
  if (/^(CREATE\s+(OR\s+REPLACE\s+)?(FUNCTION|TRIGGER)|DROP\s+(FUNCTION|TRIGGER)|CREATE\s+EXTENSION|DO\s+\$\$|INSERT\s+INTO|UPDATE\s|DELETE\s+FROM|WITH\s|SELECT\s|TRUNCATE\s|ANALYZE\s|SET\s|ALTER\s+DATABASE\s)/i.test(clean)) return;
  problems.push(`${where}：没见过的语句「${clean.slice(0, 90)}」`);
}

function applyConstraint(table, con, problems, where, stmt) {
  if (con.kind === "pk") {
    table.pkName = con.name ?? null;
    table.pks = con.cols.map((c) => unq(c));
    table.history.push({ line: stmt.line, file: stmt.file, what: `主键（${con.cols.map((c) => `\`${unq(c)}\``).join("、")}）` });
  } else if (con.kind === "unique") {
    table.uniques.push(con.cols.map((c) => unq(c)));
    table.history.push({ line: stmt.line, file: stmt.file, what: `唯一约束（${con.cols.map((c) => `\`${unq(c)}\``).join("、")}）` });
  } else if (con.kind === "fk") {
    table.fks.push({ cols: con.cols.map((c) => unq(c)), refTable: con.refTable, refCols: con.refCols.map((c) => unq(c)), onDelete: con.onDelete, onUpdate: con.onUpdate, name: con.name });
  } else if (con.kind === "check") {
    table.checks.push({ name: con.name, expr: con.expr });
  }
}

// ALTER TABLE 的一步（ADD COLUMN / DROP COLUMN / RENAME / ALTER COLUMN / ADD CONSTRAINT / DROP CONSTRAINT …）
function applyAlterAction(table, action, problems, where, stmt) {
  const a = action.replace(/\s+/g, " ").trim();
  const mark = (what) => table.history.push({ line: stmt.line, file: stmt.file, what });
  let m;
  if ((m = /^ADD COLUMN\s+(?:IF NOT EXISTS\s+)?([\s\S]+)$/i.exec(a))) {
    const col = parsePgColumn(m[1], problems, where);
    if (!col) return;
    table.cols.set(col.name, col);
    table.colOrder.push(col.name);
    mark(`加列 \`${col.name}\``);
    return;
  }
  if ((m = /^ADD\s+"([^"]+)"\s+([\s\S]+)$/i.exec(a))) {
    // PostgreSQL 允许省略 COLUMN 关键字
    const col = parsePgColumn(a.replace(/^ADD\s+/i, ""), problems, where);
    if (!col) return;
    table.cols.set(col.name, col);
    table.colOrder.push(col.name);
    mark(`加列 \`${col.name}\``);
    return;
  }
  if ((m = /^DROP COLUMN\s+(?:IF EXISTS\s+)?"([^"]+)"/i.exec(a))) {
    const name = m[1];
    if (!table.cols.has(name)) problems.push(`${where}：删的列 ${table.name}.${name} 不存在`);
    else {
      table.cols.delete(name);
      table.colOrder = table.colOrder.filter((c) => c !== name);
    }
    mark(`删列 \`${name}\``);
    return;
  }
  if ((m = /^RENAME\s+"([^"]+)"\s+TO\s+"([^"]+)"$/i.exec(a))) {
    // 省略 COLUMN 关键字的列改名
    const [, from, to] = m;
    if (!table.cols.has(from)) problems.push(`${where}：改名的列 ${table.name}.${from} 不存在`);
    else {
      const col = table.cols.get(from);
      table.cols.delete(from);
      col.name = to;
      table.cols.set(to, col);
      table.colOrder = table.colOrder.map((c) => (c === from ? to : c));
    }
    mark(`列 \`${from}\` 改名为 \`${to}\``);
    return;
  }
  if ((m = /^RENAME COLUMN\s+"([^"]+)"\s+TO\s+"([^"]+)"/i.exec(a))) {
    const [, from, to] = m;
    if (!table.cols.has(from)) problems.push(`${where}：改名的列 ${table.name}.${from} 不存在`);
    else {
      const col = table.cols.get(from);
      table.cols.delete(from);
      col.name = to;
      table.cols.set(to, col);
      table.colOrder = table.colOrder.map((c) => (c === from ? to : c));
      table.pks = table.pks.map((c) => (c === from ? to : c));
      table.uniques = table.uniques.map((u) => u.map((c) => (c === from ? to : c)));
      for (const fk of table.fks) {
        fk.cols = fk.cols.map((c) => (c === from ? to : c));
        if (fk.refTable === table.name) fk.refCols = fk.refCols.map((c) => (c === from ? to : c));
      }
      for (const idx of table.indexes) idx.items = idx.items.map((it) => (unq(it) === from ? `"${to}"` : it));
    }
    mark(`列 \`${from}\` 改名为 \`${to}\``);
    return;
  }
  if ((m = /^ALTER COLUMN\s+"?([A-Za-z_][A-Za-z0-9_]*)"?\s+(?:SET DATA\s+)?TYPE\s+([\s\S]+?)(?:\s+USING\s+([\s\S]+))?$/i.exec(a))) {
    const [, colName, typePart] = m;
    const col = table.cols.get(colName);
    if (!col) { problems.push(`${where}：改类型的列 ${table.name}.${colName} 不存在`); return; }
    const parsed = parsePgColumn(`"${colName}" ${typePart}`, problems, where);
    if (parsed) {
      col.type = parsed.type;
      mark(`列 \`${colName}\` 类型改为 \`${parsed.type}\``);
    }
    return;
  }
  if ((m = /^ALTER COLUMN\s+"?([A-Za-z_][A-Za-z0-9_]*)"?\s+SET DEFAULT\s+([\s\S]+)$/i.exec(a))) {
    const col = table.cols.get(m[1]);
    if (!col) { problems.push(`${where}：设默认值的列 ${table.name}.${m[1]} 不存在`); return; }
    col.defaultExpr = m[2].trim();
    mark(`列 \`${m[1]}\` 设默认值`);
    return;
  }
  if ((m = /^ALTER COLUMN\s+"?([A-Za-z_][A-Za-z0-9_]*)"?\s+DROP DEFAULT$/i.exec(a))) {
    const col = table.cols.get(m[1]);
    if (col) col.defaultExpr = undefined;
    mark(`列 \`${m[1]}\` 去掉默认值`);
    return;
  }
  if ((m = /^ALTER COLUMN\s+"?([A-Za-z_][A-Za-z0-9_]*)"?\s+SET NOT NULL$/i.exec(a))) {
    const col = table.cols.get(m[1]);
    if (!col) { problems.push(`${where}：设非空的列 ${table.name}.${m[1]} 不存在`); return; }
    col.notNull = true;
    mark(`列 \`${m[1]}\` 设为非空`);
    return;
  }
  if ((m = /^ALTER COLUMN\s+"?([A-Za-z_][A-Za-z0-9_]*)"?\s+DROP NOT NULL$/i.exec(a))) {
    const col = table.cols.get(m[1]);
    if (col) col.notNull = false;
    mark(`列 \`${m[1]}\` 改为可空`);
    return;
  }
  if ((m = /^ALTER COLUMN\s+"?([A-Za-z_][A-Za-z0-9_]*)"?\s+SET\s+(?:STORAGE|STATISTICS)/i.exec(a))) {
    mark(`列 \`${m[1]}\` 调整存储/统计参数`);
    return;
  }
  if ((m = /^ADD CONSTRAINT\s+"([^"]+)"\s+([\s\S]+)$/i.exec(a)) || /^ADD CONSTRAINT\s+([\s\S]+)$/.exec(a)) {
    const name = m?.[1];
    const rest = name && a.includes(`"${name}"`) ? a.slice(a.indexOf(`"${name}"`) + name.length + 3).trim() : a.replace(/^ADD CONSTRAINT\s+/i, "");
    const con = parsePgTableConstraint(name ? `CONSTRAINT "${name}" ${rest}` : `CONSTRAINT ${rest}`, problems, where);
    if (con) applyConstraint(table, con, problems, where, stmt);
    return;
  }
  if ((m = /^DROP CONSTRAINT\s+(?:IF EXISTS\s+)?"([^"]+)"/i.exec(a))) {
    const name = m[1];
    const fkAt = table.fks.findIndex((f) => f.name === name);
    if (fkAt !== -1) table.fks.splice(fkAt, 1);
    if (table.pkName && name === table.pkName) { table.pks = []; table.pkName = null; }
    mark(`删约束 \`${name}\``);
    return;
  }
  if ((m = /^DROP CONSTRAINT\s+\$\{sql\.ref\(/i.exec(a))) {
    // 约束名运行时查 information_schema 得到（DropExtraIndexes 删旧主键再重建）
    table.pks = [];
    table.pkName = null;
    mark("删主键约束（约束名由迁移运行时查询得到）");
    return;
  }
  if ((m = /^RENAME CONSTRAINT\s+"([^"]+)"\s+TO\s+"([^"]+)"/i.exec(a))) {
    const fk = table.fks.find((f) => f.name === m[1]);
    if (fk) fk.name = m[2];
    return;
  }
  if (/^RENAME TO\s/i.exec(a)) return; // 表级改名走 __TABLE_RENAMES__ 分支，不会到这
  if (/^(ENABLE|DISABLE)\s+TRIGGER/i.exec(a)) return;
  if (/^OWNER TO/i.exec(a)) return;
  if (/^SET\s/i.exec(a)) return;
  problems.push(`${where}：没见过的 ALTER 动作「${a.slice(0, 80)}」（表 ${table.name}）`);
}

// ---------- 声明文件（*.table.ts）：表名、类名与行号范围、列名顺序、显式类型、主键、注释 ----------
function lexTs(src) {
  const toks = [];
  let line = 1;
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === "\n") { line++; i++; continue; }
    if (c === " " || c === "\t" || c === "\r") { i++; continue; }
    if (c === "/" && src[i + 1] === "/") { while (i < src.length && src[i] !== "\n") i++; continue; }
    if (c === "/" && src[i + 1] === "*") {
      i += 2;
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) {
        if (src[i] === "\n") line++;
        i++;
      }
      i += 2;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      const start = line;
      const begin = i++;
      while (i < src.length && src[i] !== c) {
        if (c !== "`" && src[i] === "\\") i++;
        if (src[i] === "\n") line++;
        i++;
      }
      i++;
      toks.push({ k: "str", v: src.slice(begin, i), line: start });
      continue;
    }
    if (/[A-Za-z0-9_$]/.test(c)) {
      const begin = i;
      while (i < src.length && /[A-Za-z0-9_$]/.test(src[i])) i++;
      toks.push({ k: "w", v: src.slice(begin, i), line });
      continue;
    }
    toks.push({ k: "p", v: c, line });
    i++;
  }
  return toks;
}

// 解析一个 .table.ts 声明文件
function parseDeclaration(src, file, problems) {
  const toks = lexTs(src);
  const decl = { file, tables: [] };
  for (let i = 0; i < toks.length; i++) {
    // @Table('name') 或 @Table({ name: 'x', primaryConstraintName: 'y' })
    if (toks[i].k === "p" && toks[i].v === "@" && toks[i + 1]?.v === "Table") {
      let j = i + 2;
      let name = null;
      if (toks[j]?.v === "(") {
        // 参数到配对的 )（k 从 ( 起步，depth 记账）
        let depth = 0;
        const args = [];
        let k = j;
        for (; k < toks.length; k++) {
          if (toks[k].v === "(") depth++;
          else if (toks[k].v === ")") { depth--; if (depth === 0) break; }
          if (depth >= 1 && !(k === j)) args.push(toks[k]);
        }
        name = args.find((t) => t.k === "str")?.v.slice(1, -1);
        const nameAt = args.findIndex((t) => t.v === "name");
        if (nameAt !== -1 && args[nameAt + 1]?.v === ":" && args[nameAt + 2]?.k === "str") name = args[nameAt + 2].v.slice(1, -1);
        i = k;
      }
      // export class X { … }
      let ci = i + 1;
      while (ci < toks.length && !(toks[ci].v === "class")) ci++;
      const className = toks[ci + 1]?.v;
      const classLine = toks[ci].line;
      const openAt = toks.findIndex((t, k) => k >= ci && t.v === "{");
      const closeAt = matchBrace(toks, openAt, "v");
      if (closeAt === -1) { problems.push(`${file}: 类 ${className ?? "?"} 的花括号配不上`); return decl; }
      const body = toks.slice(openAt + 1, closeAt);
      const endLine = toks[closeAt]?.line;
      // 逐个属性：一连串 @Decorator(...) 后是 `name ! : type ;`
      const props = [];
      let k = 0;
      while (k < body.length) {
        if (body[k].v === "@" && body[k + 1]?.k === "w") {
          const dec = { name: body[k + 1].v, args: [] };
          let q = k + 2;
          if (body[q]?.v === "(") {
            // 参数到配对的 )（q 从 ( 起步，depth 记账）
            let depth = 0;
            for (; q < body.length; q++) {
              if (body[q].v === "(") depth++;
              else if (body[q].v === ")") { depth--; if (depth === 0) break; }
              if (depth >= 1) dec.args.push(body[q]);
            }
          }
          props.push({ dec, at: k });
          k = q + 1;
          continue;
        }
        // 属性声明：标识符 + ! + : + 类型… + ;
        if (body[k].k === "w" && body[k + 1]?.v === "!" && body[k + 2]?.v === ":") {
          const nameTok = body[k];
          let q = k + 3;
          while (q < body.length && body[q].v !== ";") q++;
          props.push({ prop: { name: nameTok.v, line: nameTok.line, type: body.slice(k + 3, q).map((t) => t.v).join("") } });
          k = q + 1;
          continue;
        }
        k++;
      }
      // 把装饰器块归到其后最近的属性上
      const columns = [];
      for (let p = 0; p < props.length; p++) {
        const item = props[p];
        if (!item.prop) continue;
        const decs = [];
        for (let q = p - 1; q >= 0 && props[q].dec && !props[q].consumed; q--) {
          decs.unshift(props[q].dec);
          props[q].consumed = true;
        }
        columns.push({ name: item.prop.name, line: item.prop.line, tsType: item.prop.type, decs });
      }
      decl.tables.push({ name, className, classLine, endLine, columns, file });
      i = closeAt; // 一个文件可以有多个 @Table + class（asset-av、video-stream）
    }
  }
  return decl;
}

// 从装饰器提取事实：显式类型、主键、注释、索引
function decoratorFacts(col, enumOf, problems, where) {
  const facts = { primary: false, pgType: undefined, enumType: undefined, array: false, length: undefined, comment: undefined };
  for (const dec of col.decs) {
    const a = dec.args.map((t) => t.v).join("");
    if (["PrimaryGeneratedColumn", "PrimaryColumn", "PrimaryGeneratedUuidV7Column"].includes(dec.name)) facts.primary = true;
    if (dec.name === "ForeignKeyColumn" && /\bprimary:\s*true/.test(a)) facts.primary = true;
    const typeM = /\btype:\s*'([^']+)'/.exec(a);
    if (typeM) facts.pgType = typeM[1];
    const lenM = /\blength:\s*(\d+)/.exec(a);
    if (lenM) facts.length = Number(lenM[1]);
    if (/\barray:\s*true/.test(a)) facts.array = true;
    const enumM = /\benum:\s*([A-Za-z_][A-Za-z0-9_]*)/.exec(a);
    if (enumM) {
      const resolved = enumOf.get(enumM[1]);
      if (!resolved) problems.push(`${where}：枚举常量 ${enumM[1]} 在 enums.ts 里解析不出`);
      else facts.enumType = resolved;
    }
    const cM = /\bcomment:\s*'((?:[^']|'')*)'/.exec(a);
    if (cM) facts.comment = cM[1].replace(/''/g, "'");
  }
  return facts;
}

// 声明里的类型（装饰器 + TS 类型）→ 期望的 PG 类型；返回 undefined 表示无法安全推断，跳过类型比对
function expectedPgType(col, facts) {
  if (facts.enumType) return facts.enumType;
  if (facts.pgType) {
    let t = facts.pgType;
    if (facts.length && /(character|varchar|vector|halfvec)/.test(t)) t += `(${facts.length})`;
    if (facts.array) t += "[]";
    return t;
  }
  // 外键列、UUIDv7 生成列默认都是 uuid（sql-tools 的 ForeignKeyColumn / UpdateIdColumn 等的默认）
  if (col.decs.some((d) => ["ForeignKeyColumn", "UpdateIdColumn", "CreateIdColumn", "PrimaryGeneratedUuidV7Column"].includes(d.name)) && facts.pgType === undefined && !facts.enumType) return "uuid";
  // @PrimaryGeneratedColumn({ strategy: 'identity' }) 是整数自增；不带 strategy 是 uuid
  for (const d of col.decs) {
    if (d.name !== "PrimaryGeneratedColumn") continue;
    const a = d.args.map((t) => t.v).join("");
    return /strategy:/.test(a) ? "integer" : "uuid";
  }
  const ts = col.tsType.replace(/\s+/g, "");
  const bare = facts.pgType === undefined && col.decs.every((d) => !/\btype:/.test(d.args.map((t) => t.v).join("")));
  if (!bare) return undefined;
  // 无 type 的 @Column()/@CreateDateColumn() 等：由 TS 类型推断（与 sql-tools 的默认映射对齐）；Generated<…> 只表示有默认值
  const inner = /^Generated<(.+)>$/.exec(ts)?.[1] ?? ts;
  if (/^string(\|null)?$/.test(inner)) return "character varying";
  if (/^number(\|null)?$/.test(inner)) return "integer";
  if (/^boolean(\|null)?$/.test(inner)) return "boolean";
  if (/^Timestamp(\|null)?$/.test(inner)) return "timestamp with time zone";
  if (/^Buffer(\|null)?$/.test(inner)) return "bytea";
  return undefined;
}

// ---------- 提取后的状态（crossCheck 要用） ----------
const declMismatches = [];
const orderWarnings = [];
const funcColWarnings = [];
const e2eWarnings = [];
const orderDiffTables = new Set();

emit({
  project: "photos-immich",
  title: "Immich",
  typeHeader: "PG 类型",
  commentHeader: "说明",
  usage: rootError,
  intro: "表由 @immich/sql-tools 的装饰器声明（`server/src/schema/tables/`）经 sql-tools 生成的迁移链落到 PostgreSQL；本文件以全部迁移回放得到的最终 DDL 逐列照录，由 `scripts/extract/photos-immich.mjs` 从源码提取，并与声明文件逐列核对，不做概括。",
  legend: [
    "**面向数据库**：Immich 只支持 PostgreSQL。类型照迁移链生成的 DDL 原文写法照录（`timestamp with time zone`、`character varying(50)`、`bytea`、`text[]`、`halfvec(512)`、枚举类型名等）；声明文件里写作 `vector` 的向量列，落库是 pgvector 的 `halfvec`。",
    "**列**：数据库列名与声明文件里的属性名完全一致（全库 camelCase、带引号），没有大小写或下划线转换。",
    "**约束与默认值**：依次写「主键」「自增」「非空」「唯一」「默认 `原值`」「外键 → `表.列`（ON DELETE … / ON UPDATE …）」「检查 `表达式`」；可空列不标注。全库主键与 `updateId` / `createId` 默认 `immich_uuid_v7()`（项目自定义的 UUIDv7 函数）；`createdAt` / `updatedAt` 默认 `now()`，带更新触发器的表由 `updated_at()` 在更新时改写 `updatedAt` 并刷新 `updateId`。",
    "**索引**：格子写索引名，标注（唯一）（复合）（带条件）（表达式）；复合、带条件、表达式与向量索引在表后「索引明细」展开列顺序与条件。两条向量索引（`clip_index`、`face_index`）的 DDL 由迁移在运行时按所装向量扩展生成（pgvector 为 `hnsw (embedding halfvec_cosine_ops) WITH (ef_construction=300, m=16)`，VectorChord 为 `vchordrq`），此处照录声明文件 `@Index` 的定义。",
    "**触发器维护的列**：`asset_face` 的 `ownerId` / `assetVisibility` / `assetDeletedAt`、`asset` 的删除审计等由触发器写入，触发器定义在 `server/src/schema/functions.ts` 与迁移里，不属于列结构，不逐列展开。",
  ],
  SECTION_SLUGS,
  source: `immich-app/immich（AGPL-3.0）commit \`${BASELINE}\` 的 \`server/src/schema/\`：结构以 migrations/（\`1744910873969-InitialMigration\` 起、按文件名时间戳排序执行）回放的最终 DDL 为准；各表「来源」行给出声明文件（tables/*.table.ts）的类定义范围；声明文件与回放结果逐列核对一致后才输出。枚举类型名取自 \`server/src/schema/enums.ts\`（registerEnum 的 name），UpdateIdColumn / CreateIdColumn / PrimaryGeneratedUuidV7Column 的语义取自 \`server/src/decorators.ts:24-33\`。`,
  extract: ({ sections, repoRoot, problems }) => {
    // 1. 解析 enums.ts：枚举常量 → PG 类型名（registerEnum({ name: '…' })）
    const enumOf = new Map();
    {
      const src = readFileSync(join(repoRoot, "server/src/schema/enums.ts"), "utf8");
      for (const m of src.matchAll(/export const ([A-Za-z_][A-Za-z0-9_]*) = registerEnum\(\{\s*name:\s*'([^']+)'/g)) enumOf.set(m[1], m[2]);
    }
    // 2. 回放全部迁移
    const schema = newSchema();
    const files = readdirSync(join(repoRoot, MIGRATIONS_DIR)).filter((f) => f.endsWith(".ts")).sort();
    for (const f of files) {
      const rel = `${MIGRATIONS_DIR}/${f}`;
      const src = readFileSync(join(repoRoot, rel), "utf8");
      const up = extractUpFunction(src);
      if (!up) { problems.push(`${rel}：找不到 up 函数`); continue; }
      for (const stmt of extractStatements(up, src, rel, problems)) applyDdl(schema, { ...stmt, file: rel }, problems);
    }
    // 3. 解析声明文件
    const decls = new Map();
    for (const f of readdirSync(join(repoRoot, TABLES_DIR)).filter((x) => x.endsWith(".table.ts")).sort()) {
      const rel = `${TABLES_DIR}/${f}`;
      const d = parseDeclaration(readFileSync(join(repoRoot, rel), "utf8"), rel, problems);
      for (const t of d.tables) {
        if (decls.has(t.name)) problems.push(`表 ${t.name} 在两个声明文件里重复出现`);
        decls.set(t.name, t);
      }
    }
    // 4. 声明 ↔ 回放 逐列核对（列名与顺序双向一致；显式类型的列比对类型；主键列集合比对）
    const mapTables = new Set(sections.flatMap((s) => s.tables));
    for (const [name, d] of decls) {
      const t = schema.tables.get(name);
      if (!t) { problems.push(`声明里的表 ${name} 在迁移回放的最终结构里不存在`); continue; }
      const declNames = d.columns.map((c) => c.name);
      const replayNames = t.colOrder;
      const onlyDecl = declNames.filter((x) => !t.cols.has(x));
      const onlyReplay = replayNames.filter((x) => !declNames.includes(x));
      if (onlyDecl.length || onlyReplay.length) {
        problems.push(`声明与回放的列集合不一致：${name}（只在声明：${onlyDecl.join("、") || "无"}；只在回放：${onlyReplay.join("、") || "无"}）`);
        continue;
      }
      if (declNames.join(",") !== replayNames.join(",")) {
        // 声明文件的属性顺序与物理列序不同（sql-tools 的 schemaFromDatabase 不保序），以物理列序为准
        orderWarnings.push(`${name}：声明属性顺序与物理列序不同，按物理列序照录`);
        orderDiffTables.add(name);
      }
      const declPk = d.columns.filter((c) => decoratorFacts(c, enumOf, problems, `${d.file} ${name}.${c.name}`).primary).map((c) => c.name);
      if (declPk.join(",") !== t.pks.join(",")) problems.push(`声明与回放的主键不一致：${name}（声明 ${declPk.join("+") || "无"}；回放 ${t.pks.join("+") || "无"}）`);
      for (const c of d.columns) {
        const facts = decoratorFacts(c, enumOf, problems, `${d.file} ${name}.${c.name}`);
        const expect = expectedPgType(c, facts);
        const actual = t.cols.get(c.name)?.type;
        const equiv = expect !== undefined && actual !== undefined && expect.replace(/^vector/, "halfvec") === actual;
        if (expect !== undefined && !equiv) problems.push(`声明与回放的类型不一致：${name}.${c.name}（声明 ${expect}；回放 ${actual}）`);
        if (facts.comment && t.comments.get(c.name) !== facts.comment) problems.push(`声明与回放的列注释不一致：${name}.${c.name}（声明「${facts.comment}」；回放「${t.comments.get(c.name) ?? "无"}」）`);
      }
    }
    // migration_overrides 是 sql-tools 自己的运行时表（1751924596408-AddOverrides.ts 建），不属于业务表，不要求声明
    const RUNTIME_TABLES = new Set(["migration_overrides"]);
    for (const [name] of schema.tables) {
      if (RUNTIME_TABLES.has(name)) continue;
      if (!decls.has(name)) problems.push(`迁移回放里的表 ${name} 没有对应的声明文件（全景口径之外的表请汇报）`);
    }
    for (const table of mapTables) if (!schema.tables.has(table)) problems.push(`全景里的 ${table} 在回放的最终结构里不存在`);
    // 5. 独立线索：functions.ts 里触发器函数 INSERT INTO <表> ("列", …) 的列名必须都在最终结构里
    {
      const src = readFileSync(join(repoRoot, "server/src/schema/functions.ts"), "utf8");
      for (const m of src.matchAll(/INSERT\s+INTO\s+"?([A-Za-z_][A-Za-z0-9_]*)"?\s*\(([^)]*)\)/gi)) {
        const table = schema.tables.get(m[1]);
        if (!table) { funcColWarnings.push(`functions.ts 的 INSERT INTO ${m[1]}：最终结构里没有这张表`); continue; }
        for (const raw of m[2].split(",")) {
          const col = unq(raw.trim().replace(/\s+/g, " "));
          if (col && !table.cols.has(col)) funcColWarnings.push(`functions.ts 的 INSERT INTO ${m[1]}：列 \`${col}\` 不在最终结构里`);
        }
      }
    }
    // 6. 独立线索：e2e/src/utils.ts 里手写的 INSERT INTO 语句
    {
      const p = join(repoRoot, "e2e/src/utils.ts");
      const src = readFileSync(p, "utf8");
      for (const m of src.matchAll(/INSERT INTO\s+"?([A-Za-z_][A-Za-z0-9_]*)"?\s*\(([^)]*)\)/g)) {
        const table = schema.tables.get(m[1]);
        if (!table) { e2eWarnings.push(`e2e/utils.ts 的 INSERT INTO ${m[1]}：最终结构里没有这张表`); continue; }
        for (const raw of m[2].split(",")) {
          const col = unq(raw.trim().replace(/\s+/g, " "));
          if (col && !table.cols.has(col)) e2eWarnings.push(`e2e/utils.ts 的 INSERT INTO ${m[1]}：列 \`${col}\` 不在最终结构里`);
        }
      }
    }
    if (problems.length) return new Map();
    // 7. 组装输出
    const out = new Map();
    for (const s of sections) {
      const defs = s.tables.map((table) => {
        const t = schema.tables.get(table);
        const d = decls.get(table);
        const singleUnique = new Set(t.uniques.filter((u) => u.length === 1).flat());
        // 索引按参与列分派；向量索引以声明文件的 @Index 为准（运行时方言见索引明细）
        const indexes = [...t.indexes];
        const declVector = d.columns.flatMap((c) => c.decs.filter((x) => x.name === "Index").map((x) => ({ col: c.name, a: x.args.map((y) => y.v).join("") })));
        // 声明里 synchronize: false 的向量索引不在迁移模板文本里（sql.raw 动态生成），补进索引清单
        for (const v of declVector) {
          const nameM = /\bname:\s*'([^']+)'/.exec(v.a);
          const usingM = /\busing:\s*'(\w+)'/.exec(v.a);
          const exprM = /\bexpression:\s*`([^`]+)`/.exec(v.a);
          const withM = /\bwith:\s*'([^']+)'/.exec(v.a) ?? /\bwith:\s*`([^`]+)`/.exec(v.a);
          if (!nameM) continue;
          if (indexes.some((i) => i.name === nameM[1])) continue;
          indexes.push({ name: nameM[1], table, unique: false, using: usingM?.[1] ?? "btree", items: exprM ? [exprM[1]] : [v.col], where: null, with: withM?.[1] ?? null, fromDeclaration: true });
        }
        const columns = t.colOrder.map((colName) => {
          const c = t.cols.get(colName);
          const parts = [];
          if (t.pks.includes(colName)) parts.push("主键");
          if (c.identity) parts.push("自增");
          if (c.notNull) parts.push("非空");
          if (c.unique || singleUnique.has(colName)) parts.push("唯一");
          if (c.defaultExpr !== undefined) parts.push(`默认 \`${c.defaultExpr}\``);
          for (const fk of t.fks) {
            const at = fk.cols.indexOf(colName);
            if (at === -1) continue;
            const action = [fk.onDelete ? `ON DELETE ${fk.onDelete}` : "", fk.onUpdate ? `ON UPDATE ${fk.onUpdate}` : ""].filter(Boolean).join("，");
            parts.push(`外键 → \`${fk.refTable}.${fk.refCols[at]}\`${action ? `（${action}）` : ""}`);
          }
          for (const chk of t.checks) {
            // 单列 CHECK 记在该列；跨列 CHECK 放表备注
            const refs = [...chk.expr.matchAll(/"([A-Za-z_][A-Za-z0-9_]*)"/g)].map((x) => x[1]);
            if (refs.length === 1 && refs[0] === colName) parts.push(`检查 \`${chk.expr}\``);
          }
          const idxText = indexes.filter((i) => i.items.some((it) => isPlainCol(it) && unq(it) === colName)).map((i) => {
            const marks = [];
            if (i.unique) marks.push("唯一");
            if (i.items.length > 1) marks.push("复合");
            if (i.where) marks.push("带条件");
            if (i.items.some((it) => !isPlainCol(it))) marks.push("表达式");
            if (i.fromDeclaration) marks.push("向量");
            return `\`${i.name}\`${marks.length ? `（${marks.join("，")}）` : ""}`;
          });
          return { name: colName, type: c.type, constraint: esc(parts.join("；")), index: idxText.join(" "), comment: t.comments.get(colName) ?? "" };
        });
        const detail = indexes.filter((i) => i.items.length > 1 || i.where || i.fromDeclaration || i.with || i.items.some((it) => !isPlainCol(it)) || i.using !== "btree");
        const noteParts = [];
        const trail = t.history.filter((h) => h.file !== t.created.file || h.what.startsWith("由表"));
        if (orderDiffTables.has(table)) noteParts.push("声明文件里的属性顺序与物理列序不同（sql-tools 的 schemaFromDatabase 不保序），本表按物理列序照录。");
        if (t.created) noteParts.push(`建表于 \`${t.created.file}:${t.created.line}\`。`);
        if (trail.length) noteParts.push(`迁移改动：${trail.map((h) => `\`${h.file}:${h.line}\`（${h.what}）`).join("、")}。`);
        const multiChecks = t.checks.filter((chk) => {
          const refs = [...chk.expr.matchAll(/"([A-Za-z_][A-Za-z0-9_]*)"/g)].map((x) => x[1]);
          return refs.length !== 1;
        });
        if (multiChecks.length) noteParts.push(`表级检查约束：${multiChecks.map((c) => `${c.name ? `\`${c.name}\`：` : ""}\`${c.expr}\``).join("；")}。`);
        return {
          table,
          source: { file: d.file, start: d.classLine, end: d.endLine },
          label: `表声明 \`${d.className}\``,
          columns,
          indexNotes: detail.map((i) => {
            const marks = [];
            if (i.unique) marks.push("唯一");
            const cols = i.items.map((it) => (isPlainCol(it) ? `\`${unq(it)}\`` : `\`${it}\`（表达式）`)).join("、");
            const bits = [marks.length ? marks.join("、") + "；" : "", `列：${cols}`, i.using !== "btree" ? `；USING ${i.using}` : "", i.with ? `；WITH (${i.with})` : "", i.where ? `；WHERE \`${i.where}\`` : "", i.fromDeclaration ? "；来自声明文件的 @Index（迁移运行时按向量扩展方言生成）" : ""].filter(Boolean);
            return `\`${i.name}\`：${bits.join("")}。`;
          }),
          note: noteParts.join(" "),
        };
      });
      out.set(s.title, defs);
    }
    return out;
  },
  crossCheck: () => [
    `声明文件与迁移回放逐列核对：列集合/类型/主键/注释不一致 ${declMismatches.length} 处（有则报错退出）`,
    ...declMismatches.map((w) => `  ${w}`),
    `声明属性顺序与物理列序不同的表 ${orderWarnings.length} 张（按物理列序照录，见表备注）`,
    ...orderWarnings.map((w) => `  ${w}`),
    `functions.ts 触发器函数 INSERT 的列名核对：${funcColWarnings.length} 处问题`,
    ...funcColWarnings.map((w) => `  ${w}`),
    `e2e/src/utils.ts 手写 INSERT 的列名核对：${e2eWarnings.length} 处问题`,
    ...e2eWarnings.map((w) => `  ${w}`),
  ],
});


