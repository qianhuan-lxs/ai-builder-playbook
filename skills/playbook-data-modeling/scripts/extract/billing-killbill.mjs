#!/usr/bin/env node
// 从 Kill Bill 的源码里提取每张表的原始字段，写成建模库的「表结构」文件。
// 用法：
//   node skills/playbook-data-modeling/scripts/extract/billing-killbill.mjs <源码根目录>
// 源码根目录是 killbill/killbill 在卡片声明的 commit 上的源码，至少要含 10 个模块的
// src/main/resources/org/killbill/billing/<模块>/ddl.sql。输出写到
// references/detail/billing-killbill/schema/，一个子域一个文件，子域的划分取自全景。
// 这个项目的表由各模块 ddl.sql 建库（profiles/killbill 的 KillBillEmbeddedDBProvider.java:33-48 按模块装载），
// 随后由各模块 migration/ 下的 flyway 风格 .sql 演进；ddl.sql 始终保持为当前完整结构（对照迁移可证：如
// V20180625172110 删 is_notified_for_invoices 后 ddl.sql 里也没有该列），所以「原始字段」以 ddl.sql 为准，
// 每条迁移改动回放核对并记进各表的备注。DDL 是 MySQL 方言（PostgreSQL 靠 util/ddl-postgresql.sql 的同名域
// 执行同一批语句），类型照源码写法照录。读全景、校验覆盖、写文件由 _shared.mjs 负责。
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { emit, esc } from "./_shared.mjs";

const BASELINE = "66ad031";

// 全景小节 → 文件名。全部小节都有同名深读，与深读同名。
const SECTION_SLUGS = {
  账户与租户: "account-tenant",
  订阅与目录: "subscription-catalog",
  发票: "invoice",
  支付: "payment",
  平台设施: "platform-infra",
};

// KillBillEmbeddedDBProvider.java:35-44 的装载顺序
const MODULES = ["account", "beatrix", "catalog", "entitlement", "invoice", "payment", "subscription", "tenant", "usage", "util"];
const ddlPath = (m) => `${m}/src/main/resources/org/killbill/billing/${m}/ddl.sql`;
const migrationDirOf = (m) => (m === "util" ? "util/src/main/resources/migration" : `${m}/src/main/resources/org/killbill/billing/${m}/migration`);
// 全景口径排除的 4 张平台设施表（见全景「口径」）
const EXCLUDED = new Set(["sessions", "node_infos", "service_broadcasts", "tenant_broadcasts"]);

const ddlDirError = `源码根目录须是 killbill/killbill 在 commit ${BASELINE.slice(0, 8)} 上的源码，须能找到 ${MODULES.map(ddlPath).join("、")}。`;

// ---------- 语句切分：按顶层「;」切开，字符串里的分号不切；带起始行号 ----------
function splitStatements(text) {
  const out = [];
  let cur = "";
  let start = -1;
  let inStr = false;
  let line = 1;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "\n") line++;
    if (start === -1 && !/\s/.test(c)) start = line;
    if (c === "'") {
      if (inStr && text[i + 1] === "'") { cur += "''"; i++; continue; }
      inStr = !inStr;
    }
    if (c === ";" && !inStr) {
      if (cur.trim()) out.push({ text: cur.trim(), line: start });
      cur = "";
      start = -1;
      continue;
    }
    cur += c;
  }
  if (cur.trim()) out.push({ text: cur.trim(), line: start });
  return out;
}

// 括号深度感知的顶层逗号切分（字符串里的逗号不切）
function splitTop(text) {
  const out = [];
  let cur = "";
  let depth = 0;
  let inStr = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "'") {
      if (inStr && text[i + 1] === "'") { cur += "''"; i++; continue; }
      inStr = !inStr;
    }
    if (!inStr) {
      if (c === "(") depth++;
      else if (c === ")") depth--;
      else if (c === "," && depth === 0) { out.push(cur); cur = ""; continue; }
    }
    cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim()).filter(Boolean);
}

// ---------- 列定义解析：`external_key varchar(255) NOT NULL` ----------
const COLUMN_TYPES = new Set(["serial", "varchar", "int", "integer", "bigint", "bool", "boolean", "datetime", "date", "text", "mediumtext", "longtext", "mediumblob", "blob", "decimal", "numeric", "tinyint", "timestamp"]);
const normType = (base, size, unsigned) => `${base === "integer" ? "int" : base === "bool" ? "boolean" : base}${size ?? ""}${unsigned ? " unsigned" : ""}`;

function parseColumnDef(text, problems, where) {
  const norm = stripLeadingComments(text).replace(/\s+/g, " ").trim();
  const m = /^([A-Za-z_][A-Za-z0-9_]*)\s+([A-Za-z]+)(\(\d+(?:\s*,\s*\d+)?\))?/.exec(norm);
  if (!m) { problems.push(`${where}：解析不了列定义「${norm}」`); return null; }
  const [, name, base, sizeRaw] = m;
  if (!COLUMN_TYPES.has(base)) { problems.push(`${where}：不认识的列类型「${base}」`); return null; }
  const meta = parseColMeta(base, sizeRaw, norm.slice(m[0].length), where);
  if (!meta) return null;
  // 类型照录源码写法，含 MySQL 条件注释里的 unsigned
  const typeText = (base === "integer" ? "int" : base === "bool" ? "boolean" : base) + meta.size + (meta.unsigned ? " /*! unsigned */" : "");
  return { name, defaultRaw: meta.defaultRaw, notNull: meta.notNull, unique: meta.unique, typeText, typeNorm: meta.typeNorm, defaultNorm: meta.defaultNorm };
}

// 去掉列定义开头的块注释（如 /* Note: ... */ account_record_id bigint ...）
function stripLeadingComments(text) {
  let out = text.trim();
  while (/^\/\*[\s\S]*?\*\//.test(out)) out = out.replace(/^\/\*[\s\S]*?\*\//, "").trim();
  return out;
}

// 解析「类型 [修饰…]」段（modify/change 的 defText 没有列名）
function parseColMeta(base, sizeRaw, restAll, where) {
  const size = sizeRaw ? sizeRaw.replace(/\s+/g, "") : "";
  let rest = restAll.replace(/\s+/g, " ").trim();
  const unsigned = /^\/\*!\s*unsigned\s*\*\//.test(rest);
  if (unsigned) rest = rest.replace(/^\/\*!\s*unsigned\s*\*\//, "").trim();
  // MySQL 的「after 列名」只影响列序，当前列序以 ddl.sql 为准
  const after = /\s+after\s+[A-Za-z_][A-Za-z0-9_]*$/i.exec(rest);
  if (after) rest = rest.slice(0, after.index).trim();
  const lower = ` ${rest.toLowerCase()} `;
  const notNull = lower.includes(" not null ");
  const explicitNull = /(^|\s)null(\s|$)/.test(lower);
  const unique = lower.includes(" unique ");
  const dm = /(?:^|\s)default ('(?:[^']|'')*'|[A-Za-z0-9_]+)/i.exec(rest);
  const defaultRaw = dm ? dm[1] : undefined;
  return {
    size, unsigned, notNull, unique, defaultRaw, explicitNull,
    typeNorm: normType(base, size, unsigned),
    // 比对口径：DEFAULT NULL 等价于没有默认值；TRUE/FALSE 大小写等价（字符串字面量保留原样）
    defaultNorm: defaultRaw === undefined || /^'?NULL'?$/i.test(defaultRaw) ? null : defaultRaw.replace(/^'|'$/g, "").replace(/''/g, "'").toLowerCase(),
  };
}

// 迁移 modify/change 的「类型 [修饰…]」：类型打头，没有列名
function parseOpColMeta(text, problems, where) {
  const norm = stripLeadingComments(text).replace(/\s+/g, " ").trim();
  const m = /^([A-Za-z]+)(\(\d+(?:\s*,\s*\d+)?\))?/.exec(norm);
  if (!m) { problems.push(`${where}：解析不了列类型「${norm}」`); return null; }
  const [, base, sizeRaw] = m;
  if (!COLUMN_TYPES.has(base)) { problems.push(`${where}：不认识的列类型「${base}」`); return null; }
  return parseColMeta(base, sizeRaw, norm.slice(m[0].length), where);
}

// ---------- 解析一个模块的 ddl.sql（当前完整结构） ----------
function parseDdl(repoRoot, module, problems) {
  const file = ddlPath(module);
  const src = readFileSync(join(repoRoot, file), "utf8");
  const tables = new Map();
  const indexes = [];
  for (const { text: stmt, line: start } of splitStatements(src)) {
    if (/^\/\*/.test(stmt)) continue; // 独立的块注释
    const createTable = /^CREATE TABLE\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/i.exec(stmt);
    if (createTable) {
      const name = createTable[1];
      const open = stmt.indexOf("(");
      let depth = 0;
      let close = -1;
      for (let i = open; i < stmt.length; i++) {
        if (stmt[i] === "(") depth++;
        else if (stmt[i] === ")") { depth--; if (depth === 0) { close = i; break; } }
      }
      const pk = [];
      const cols = [];
      for (const item of splitTop(stmt.slice(open + 1, close))) {
        const clean = stripLeadingComments(item);
        if (!clean) continue;
        if (/^PRIMARY\s*KEY\s*\(/i.test(clean)) {
          pk.push(...(clean.replace(/PRIMARY\s*KEY\s*\(/i, "").replace(/\)\s*$/, "").split(",")).map((c) => c.trim().replace(/\s+/g, " ")));
          continue;
        }
        if (/^(UNIQUE|FOREIGN\s+KEY|CONSTRAINT|CHECK|INDEX|KEY)\b/i.test(clean)) { problems.push(`${file} ${name}：未实现的表级约束「${clean.replace(/\s+/g, " ").slice(0, 60)}」`); continue; }
        const col = parseColumnDef(clean, problems, `${file} ${name}`);
        if (col) cols.push(col);
      }
      tables.set(name, { name, module, file, start, end: start + stmt.split("\n").length - 1, cols, pk });
      continue;
    }
    const createIndex = /^CREATE\s+(UNIQUE\s+)?INDEX\s+([A-Za-z_][A-Za-z0-9_]*)\s+ON\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(([\s\S]*)\)$/i.exec(stmt);
    if (createIndex) {
      indexes.push({
        name: createIndex[2],
        table: createIndex[3],
        unique: Boolean(createIndex[1]),
        cols: splitTop(createIndex[4]).map((c) => c.replace(/\s+/g, " ").trim()),
      });
      continue;
    }
    if (/^DROP TABLE IF EXISTS/i.test(stmt)) continue;
    problems.push(`${file}:${start}：没见过的 DDL 语句「${stmt.replace(/\s+/g, " ").slice(0, 80)}」`);
  }
  return { tables, indexes };
}

// ---------- 解析迁移文件（flyway 风格，全局按 V 版本号排序执行） ----------
function parseMigrations(repoRoot, problems) {
  const files = [];
  for (const m of MODULES) {
    const relDir = migrationDirOf(m);
    const dir = join(repoRoot, relDir);
    if (!existsSync(dir)) { problems.push(`缺迁移目录：${relDir}`); continue; }
    for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql"))) {
      const vm = /^V(\d+)__/.exec(f);
      if (!vm) { problems.push(`迁移文件名不认识：${relDir}/${f}`); continue; }
      const src = readFileSync(join(dir, f), "utf8");
      const stmts = [];
      for (const { text, line } of splitStatements(src)) {
        stmts.push({ stmt: text.replace(/\s+/g, " ").trim(), file: `${relDir}/${f}`, line });
      }
      files.push({ version: BigInt(vm[1]), stmts });
    }
  }
  files.sort((a, b) => (a.version < b.version ? -1 : a.version > b.version ? 1 : 0));
  return files;
}

// 迁移语句 → 结构操作
function migrationOp(stmt, file, line, problems) {
  const s = stmt.replace(/;$/, "");
  let m;
  if ((m = /^alter table ([A-Za-z_][A-Za-z0-9_]*) add column ([A-Za-z_][A-Za-z0-9_]*) (.+)$/i.exec(s)))
    return { kind: "col", mode: "add", table: m[1], col: m[2], defText: m[3], file, line };
  if ((m = /^alter table ([A-Za-z_][A-Za-z0-9_]*) modify (?:column )?([A-Za-z_][A-Za-z0-9_]*) (.+)$/i.exec(s)))
    return { kind: "col", mode: "modify", table: m[1], col: m[2], defText: m[3], file, line };
  if ((m = /^alter table ([A-Za-z_][A-Za-z0-9_]*) change ([A-Za-z_][A-Za-z0-9_]*) ([A-Za-z_][A-Za-z0-9_]*) (.+)$/i.exec(s)))
    // MySQL 的 change A B type：A、B 同名时就是重定义类型
    return { kind: "col", mode: m[2] === m[3] ? "modify" : "rename", table: m[1], oldCol: m[2], col: m[3], defText: m[4], file, line };
  if ((m = /^alter table ([A-Za-z_][A-Za-z0-9_]*) drop column ([A-Za-z_][A-Za-z0-9_]*)$/i.exec(s)))
    return { kind: "dropcol", table: m[1], col: m[2], file, line };
  if ((m = /^alter table ([A-Za-z_][A-Za-z0-9_]*) add index ([A-Za-z_][A-Za-z0-9_]*)\s*\((.+)\)$/i.exec(s)))
    return { kind: "index", mode: "create", table: m[1], index: m[2], cols: splitTop(m[3]).map(cleanCol), file, line };
  if ((m = /^alter table ([A-Za-z_][A-Za-z0-9_]*) rename (?:to )?([A-Za-z_][A-Za-z0-9_]*)$/i.exec(s)))
    return { kind: "renametable", table: m[1], newTable: m[2], file, line };
  if ((m = /^alter table ([A-Za-z_][A-Za-z0-9_]*) drop index ([A-Za-z_][A-Za-z0-9_]*)$/i.exec(s)))
    return { kind: "index", mode: "drop", table: m[1], index: m[2], file, line };
  if ((m = /^create (unique )?index ([A-Za-z_][A-Za-z0-9_]*) on ([A-Za-z_][A-Za-z0-9_]*)\s*\((.+)\)$/i.exec(s)))
    return { kind: "index", mode: "create", table: m[3], index: m[2], unique: Boolean(m[1]), cols: splitTop(m[4]).map(cleanCol), file, line };
  if ((m = /^drop index ([A-Za-z_][A-Za-z0-9_]*)(?: on ([A-Za-z_][A-Za-z0-9_]*))?$/i.exec(s)))
    return { kind: "index", mode: "drop", table: m[2] ?? null, index: m[1], file, line };
  if ((m = /^create table ([A-Za-z_][A-Za-z0-9_]*)/i.exec(s)))
    return { kind: "createtable", table: m[1], file, line };
  if ((m = /^drop table (?:if exists )?([A-Za-z_][A-Za-z0-9_]*)$/i.exec(s)))
    return { kind: "droptable", table: m[1], file, line };
  if (/^(update|set|insert|delete|select|truncate|flush|lock)\b/i.test(s)) return { kind: "data", file, line };
  problems.push(`没见过的迁移语句「${s.slice(0, 90)}」（${file}:${line}）`);
  return { kind: "unknown", file, line };
}

const cleanCol = (c) => c.replace(/\s+/g, " ").replace(/\s+(asc|desc)$/i, "").replace(/"/g, "").trim();
const ascOf = (c) => (/(\s+(asc|desc))$/i.exec(c)?.[1]?.trim() ?? "");

// ---------- 提取后的状态（crossCheck 要用） ----------
let opsTotal = 0;
let opSeq = 0;
const drifts = [];
const historyWarnings = [];
const fixtureMismatches = [];

// 独立线索：util 的测试夹具 ddl_test.sql 里手写了 accounts/tenants/bundles/subscriptions/invoices/payments
// 六张表，拿它和 ddl.sql 的列清单互相验证
function compareTestFixture(ddl, repoRoot, problems) {
  const file = "util/src/test/resources/org/killbill/billing/util/ddl_test.sql";
  const src = readFileSync(join(repoRoot, file), "utf8");
  const fixture = new Map();
  const real = ["accounts", "tenants", "bundles", "subscriptions", "invoices", "payments"];
  for (const { text: stmt } of splitStatements(src)) {
    const m = /^CREATE TABLE\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/i.exec(stmt);
    if (!m || !real.includes(m[1])) continue; // 夹具里的 dummy/validation 表不比对
    const open = stmt.indexOf("(");
    let depth = 0;
    let close = -1;
    for (let i = open; i < stmt.length; i++) {
      if (stmt[i] === "(") depth++;
      else if (stmt[i] === ")") { depth--; if (depth === 0) { close = i; break; } }
    }
    const cols = [];
    for (const item of splitTop(stmt.slice(open + 1, close))) {
      const clean = stripLeadingComments(item);
      if (!clean || /^(PRIMARY\s*KEY|UNIQUE|FOREIGN\s+KEY|CONSTRAINT|CHECK|INDEX|KEY)\b/i.test(clean)) continue;
      const col = parseColumnDef(clean, problems, `${file} ${m[1]}`);
      if (col) cols.push(col);
    }
    fixture.set(m[1], cols);
  }
  for (const name of real) {
    const a = fixture.get(name);
    const b = ddl.get(name);
    if (!a || !b) { fixtureMismatches.push(`${name}：夹具${a ? "" : "里没有"}、ddl.sql${b ? "" : "里没有"}`); continue; }
    const an = a.map((c) => c.name);
    const bn = b.cols.map((c) => c.name);
    if (an.join(",") !== bn.join(",")) fixtureMismatches.push(`${name}：夹具列序 [${an.join(", ")}] 与 ddl.sql 列序 [${bn.join(", ")}] 不同`);
    else {
      for (let i = 0; i < a.length; i++) {
        if (a[i].typeNorm !== b.cols[i].typeNorm) fixtureMismatches.push(`${name}.${a[i].name}：夹具类型 ${a[i].typeNorm} 与 ddl.sql ${b.cols[i].typeNorm} 不同`);
      }
    }
  }
}

emit({
  project: "billing-killbill",
  title: "Kill Bill",
  typeHeader: "类型",
  usage: ddlDirError,
  intro: "表由各模块的 ddl.sql 建库、flyway 风格迁移演进，ddl.sql 保持为当前完整结构；本文件逐列照录 ddl.sql 的建表定义，由 `scripts/extract/billing-killbill.mjs` 从源码提取，每条迁移改动回放核对后记进各表的备注，不做概括。",
  legend: [
    "**面向数据库**：DDL 是 MySQL 方言（`varchar`、`datetime`、`mediumblob` 等）；PostgreSQL 靠 `util/src/main/resources/org/killbill/billing/util/ddl-postgresql.sql` 建同名域（`datetime`、`mediumtext`、`longtext`、`mediumblob`、`blob`）后执行同一批语句，两库结构一致。",
    "**类型**：照 ddl.sql 原文照录。`bigint /*! unsigned */` 的 `/*! ... */` 在 MySQL 里是会执行的条件注释（无符号生效），在 PostgreSQL 里只是普通注释（有符号 `bigint`）。",
    "**`record_id serial`**：MySQL 里 serial 等价 `bigint unsigned NOT NULL AUTO_INCREMENT UNIQUE`；PostgreSQL 里是 `integer` 加序列默认值。全库每张表的内部主键都是它，对外键是 `id varchar(36)`（UUID）。",
    "**约束与默认值**：依次写「主键」「自增」「非空」「唯一」「默认 `原值`」；可空列不标注（与省略等价）。源码显式写的 `DEFAULT NULL` 照录为默认 `NULL`，语义上与不写等价。**全库不声明外键约束**，表间关联只靠列值对应（全景里的「关键关系」是逻辑关系）。",
    "**索引**：格子写索引名，标注（唯一）（复合）；复合索引与带 ASC/DESC 的列在表后「索引明细」展开。业务键 `id` 的唯一性来自各自的唯一索引；个别表（如 `audit_log`）没有 id 索引，照实照录。",
  ],
  SECTION_SLUGS,
  source: `killbill/killbill（Apache-2.0）commit \`${BASELINE}\` 的 10 个模块 ddl.sql（\`*/src/main/resources/org/killbill/billing/*/ddl.sql\`，装载顺序见 profiles/killbill/src/main/java/org/killbill/billing/server/modules/KillBillEmbeddedDBProvider.java:33-48）。各表「来源」行给出建表语句所在文件与行号；表的备注按 V 版本号顺序列出此后 migration/（各模块 \`src/main/resources/org/killbill/billing/*/migration/\`，util 在 \`util/src/main/resources/migration/\`）对该表的每一条结构改动。`,
  extract: ({ sections, repoRoot, problems }) => {
    // 1. 解析 10 个模块的 ddl.sql
    const ddl = new Map();
    const ddlIndexes = [];
    for (const m of MODULES) {
      if (!existsSync(join(repoRoot, ddlPath(m)))) { problems.push(ddlDirError); return new Map(); }
      const parsed = parseDdl(repoRoot, m, problems);
      for (const [name, t] of parsed.tables) {
        if (ddl.has(name)) problems.push(`表 ${name} 在两个模块里重复定义`);
        ddl.set(name, t);
      }
      ddlIndexes.push(...parsed.indexes);
    }
    for (const idx of ddlIndexes) {
      const t = ddl.get(idx.table);
      if (!t) { problems.push(`索引 ${idx.name} 指向不存在的表 ${idx.table}`); continue; }
      (t.indexes ??= []).push(idx);
    }
    // 2. 回放迁移：逐条与当前结构对账，并记录每张表被改动的轨迹
    const migrations = parseMigrations(repoRoot, problems);
    // 先收集全部表改名（历史改名后的旧表名在今天 ddl.sql 里已不存在），供解析每条操作时落到现表名
    const renamedTo = new Map();
    const preScanProblems = [];
    for (const mf of migrations) {
      for (const { stmt } of mf.stmts) {
        const op = migrationOp(stmt, "", 0, preScanProblems);
        if (op?.kind === "renametable") renamedTo.set(op.table, op.newTable);
      }
    }
    // 改名链：A→B、B→C 时 A 最终落到 C
    let changed = true;
    while (changed) {
      changed = false;
      for (const [from, to] of renamedTo) {
        if (renamedTo.has(to)) { renamedTo.set(from, renamedTo.get(to)); changed = true; }
      }
    }
    const notes = new Map();
    const lastOpByCol = new Map();
    const indexCreates = [];
    const indexDrops = [];
    const note = (table, text, file, line) => {
      if (!notes.has(table)) notes.set(table, []);
      notes.get(table).push({ text, file, line });
    };
    for (const mf of migrations) {
      for (const { stmt, file, line } of mf.stmts) {
        const op = migrationOp(stmt, file, line, problems);
        if (op.kind === "data" || op.kind === "unknown") continue;
        opsTotal++;
        op.seq = opSeq++;
        if (op.kind === "renametable") {
          if (!ddl.has(op.newTable)) problems.push(`迁移改成了 ddl.sql 里没有的表 ${op.newTable}（${file}:${line}）`);
          note(op.newTable, `由表 \`${op.table}\` 改名而来`, file, line);
          continue;
        }
        if (op.kind === "createtable") {
          if (!ddl.has(op.table)) problems.push(`迁移建的表不在 ddl.sql 里：${op.table}（${file}:${line}）`);
          note(op.table, "建表（本文件即建表来源）", file, line);
          continue;
        }
        if (op.kind === "droptable") {
          if (ddl.has(op.table)) note(op.table, "迁移里 DROP 后重建", file, line);
          continue;
        }
        const finalTable = renamedTo.get(op.table) ?? op.table;
        const t = ddl.get(finalTable);
        if (!t) { problems.push(`迁移指向 ddl.sql 里没有的表 ${op.table}（${file}:${line}）`); continue; }
        if (op.kind === "col") {
          const isAdd = op.mode === "add";
          const has = (n) => t.cols.some((c) => c.name === n);
          if (isAdd && !has(op.col)) problems.push(`迁移加的列不在当前 ddl.sql 里：${finalTable}.${op.col}（${file}:${line}）`);
          if (op.mode === "modify" && !has(op.col)) problems.push(`迁移改的列在当前 ddl.sql 里不存在：${finalTable}.${op.col}（${file}:${line}）`);
          if (op.mode === "rename") {
            if (!has(op.col)) problems.push(`迁移改名出的列不在当前 ddl.sql 里：${finalTable}.${op.col}（${file}:${line}）`);
            if (has(op.oldCol)) problems.push(`迁移改名前的列还在当前 ddl.sql 里：${finalTable}.${op.oldCol}（${file}:${line}）`);
          }
          const meta = parseOpColMeta(op.defText, problems, `${file}:${line} ${finalTable}.${op.col}`);
          if (meta) lastOpByCol.set(`${finalTable}.${op.col}`, { op, meta });
          const what = isAdd ? `加列 \`${op.col}\`` : op.mode === "rename" ? `把列 \`${op.oldCol}\` 改名为 \`${op.col}\`` : `修改列 \`${op.col}\` 定义`;
          note(finalTable, what, file, line);
          continue;
        }
        if (op.kind === "dropcol") {
          if (t.cols.some((c) => c.name === op.col)) problems.push(`迁移删掉的列还在当前 ddl.sql 里：${finalTable}.${op.col}（${file}:${line}）`);
          note(finalTable, `删列 \`${op.col}\``, file, line);
          continue;
        }
        if (op.kind === "index" && op.mode === "create") {
          indexCreates.push({ ...op, finalTable });
          if (t.indexes?.some((i) => i.name === op.index)) note(finalTable, `建索引 \`${op.index}\``, file, line);
          continue;
        }
        if (op.kind === "index" && op.mode === "drop") {
          indexDrops.push({ ...op, finalTable: op.table ? finalTable : null });
          note(finalTable, `删索引 \`${op.index}\``, file, line);
        }
      }
    }
    // 索引对账：迁移建的索引要么还在（表、列一致），要么后来被删；迁移删的索引不应残留在同一张表上（除非随后重建）
    for (const op of indexCreates) {
      const inFinal = ddl.get(op.finalTable)?.indexes?.find((i) => i.name === op.index);
      if (inFinal) {
        const a = op.cols.map(cleanCol).join(",");
        const b = inFinal.cols.map(cleanCol).join(",");
        if (a !== b) problems.push(`迁移建的索引与 ddl.sql 对不上：${op.index}（迁移 ${op.file}:${op.line}：${a}；ddl.sql：${b}）`);
        if (Boolean(op.unique) !== inFinal.unique) problems.push(`迁移建的索引唯一性与 ddl.sql 对不上：${op.index}（迁移 ${op.file}:${op.line}）`);
      } else if (!indexDrops.some((d) => d.index === op.index && d.seq > op.seq)) {
        problems.push(`迁移建的索引在 ddl.sql 里不见了：${op.index}（${op.file}:${op.line}）`);
      }
    }
    for (const op of indexDrops) {
      if (!op.finalTable) continue;
      const still = ddl.get(op.finalTable)?.indexes?.some((i) => i.name === op.index);
      if (still && !indexCreates.some((c) => c.index === op.index && c.finalTable === op.finalTable && c.seq > op.seq)) {
        problems.push(`迁移删掉的索引还在当前 ddl.sql 里：${op.finalTable}.${op.index}（${op.file}:${op.line}）`);
      }
    }
    // 列级对账：该列最后一次迁移改动应与当前 ddl.sql 一致；不一致不致命（ddl.sql 为准照录），
    // 记入 drifts 在 crossCheck 与表备注里逐条列出
    for (const [key, { op, meta }] of lastOpByCol) {
      const [table, colName] = key.split(".");
      const col = ddl.get(table)?.cols.find((c) => c.name === colName);
      if (!col) continue;
      if (col.typeNorm !== meta.typeNorm) drifts.push(`${key}：迁移 ${op.file}:${op.line} 定义的类型是 \`${meta.typeNorm}\`，当前 ddl.sql 是 \`${col.typeNorm}\`（ddl.sql 有而迁移链没有对应改动；以 ddl.sql 为准照录）。`);
      else if (!meta.explicitNull && col.notNull !== meta.notNull) drifts.push(`${key}：迁移 ${op.file}:${op.line} 的非空性是 ${meta.notNull ? "NOT NULL" : "可空"}，当前 ddl.sql 是 ${col.notNull ? "NOT NULL" : "可空"}（以 ddl.sql 为准照录）。`);
      else if ((col.defaultNorm ?? null) !== (meta.defaultNorm ?? null)) drifts.push(`${key}：迁移 ${op.file}:${op.line} 写的默认值是 \`${meta.defaultNorm ?? "（无）"}\`，当前 ddl.sql 是 \`${col.defaultNorm ?? "（无）"}\`（以 ddl.sql 为准照录）。`);
    }
    // 3. 结构自检：影子历史表与主表逐列同构（多 target_record_id、change_type 两列）
    for (const [name, t] of ddl) {
      if (!name.endsWith("_history")) continue;
      const main = ddl.get(name.slice(0, -"_history".length));
      if (!main) continue;
      const mainCols = new Set(main.cols.map((c) => c.name));
      const tCols = new Set(t.cols.map((c) => c.name));
      for (const c of t.cols) if (c.name !== "target_record_id" && c.name !== "change_type" && !mainCols.has(c.name)) historyWarnings.push(`${name}.${c.name} 不在主表 ${main.name} 里`);
      for (const c of main.cols) if (!tCols.has(c.name)) historyWarnings.push(`主表 ${main.name}.${c.name} 不在影子表 ${name} 里`);
    }
    // 4. 全景对账
    compareTestFixture(ddl, repoRoot, problems);
    const mapTables = new Set(sections.flatMap((s) => s.tables));
    for (const [name] of ddl) if (!EXCLUDED.has(name) && !mapTables.has(name)) problems.push(`ddl.sql 里的表 ${name} 不在全景里`);
    for (const table of mapTables) if (!ddl.has(table)) problems.push(`全景里的 ${table} 在 ddl.sql 里找不到`);
    for (const name of EXCLUDED) if (!ddl.has(name)) problems.push(`口径排除的表 ${name} 在 ddl.sql 里找不到`);
    if (problems.length) return new Map();
    // 5. 组装每个子域的表定义（按全景小节内的表顺序）
    const out = new Map();
    for (const s of sections) {
      const defs = s.tables.map((table) => {
        const t = ddl.get(table);
        const singleUnique = new Set(
          (t.indexes ?? []).filter((i) => i.unique && i.cols.length === 1).map((i) => cleanCol(i.cols[0])),
        );
        const columns = t.cols.map((c) => {
          const parts = [];
          if (t.pk.includes(c.name)) parts.push("主键");
          if (c.typeText === "serial") { parts.push("自增", "非空"); }
          else if (c.notNull) parts.push("非空");
          if (c.unique || singleUnique.has(c.name)) parts.push("唯一");
          if (c.defaultRaw !== undefined) parts.push(`默认 \`${c.defaultRaw}\``);
          const idxText = (t.indexes ?? []).filter((i) => i.cols.map(cleanCol).includes(c.name)).map((i) => {
            const marks = [];
            if (i.unique) marks.push("唯一");
            if (i.cols.length > 1) marks.push("复合");
            return `\`${i.name}\`${marks.length ? `（${marks.join("，")}）` : ""}`;
          });
          return { name: c.name, type: c.typeText, constraint: esc(parts.join("；")), index: idxText.join(" ") };
        });
        const detail = (t.indexes ?? []).filter((i) => i.cols.length > 1 || i.cols.some((c) => ascOf(c)));
        const noteParts = [];
        const trail = notes.get(t.name) ?? [];
        if (trail.length) noteParts.push(`迁移轨迹：${trail.map((n) => `\`${n.file}:${n.line}\`（${n.text}）`).join("、")}。`);
        for (const d of drifts) if (d.startsWith(`${t.name}.`)) noteParts.push(d);
        return {
          table: t.name,
          source: { file: t.file, start: t.start, end: t.end },
          label: `模块 \`${t.module}\` 的 ddl.sql`,
          columns,
          indexNotes: detail.map((i) => {
            const marks = [];
            if (i.unique) marks.push("唯一");
            const cols = i.cols.map((c) => `\`${c}\`${ascOf(c) ? `（${ascOf(c).toUpperCase()}）` : ""}`).join("、");
            return `\`${i.name}\`：${marks.length ? marks.join("、") + "；" : ""}列：${cols}。`;
          }),
          note: noteParts.join(" "),
        };
      });
      out.set(s.title, defs);
    }
    return out;
  },
  crossCheck: (bySection) => {
    const tableCount = [...bySection.values()].reduce((n, d) => n + d.length, 0);
    const colCount = [...bySection.values()].reduce((n, d) => n + d.reduce((m, x) => m + x.columns.length, 0), 0);
    return [
      `迁移回放 ${opsTotal} 条结构改动，全部与 ddl.sql 对上账`,
      `默认值漂移 ${drifts.length} 处（迁移写了默认值、当前 ddl.sql 没有；以 ddl.sql 为准照录，见表备注）`,
      ...drifts.map((d) => `  ${d}`),
      `影子表同构检查：${historyWarnings.length} 处列集合差异`,
      ...historyWarnings.map((w) => `  ${w}`),
      `测试夹具 ddl_test.sql 对照（accounts、tenants、bundles、subscriptions、invoices、payments 六表）：${fixtureMismatches.length} 处差异`,
      ...fixtureMismatches.map((w) => `  ${w}`),
      `共 ${bySection.size} 个子域、${tableCount} 张表、${colCount} 列`,
    ];
  },
});
