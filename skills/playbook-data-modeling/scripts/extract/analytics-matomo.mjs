#!/usr/bin/env node
// 从 Matomo 的源码里提取每张表的原始字段，写成建模库的「表结构」文件。
// 用法：
//   node skills/playbook-data-modeling/scripts/extract/analytics-matomo.mjs <源码根目录>
// 源码根目录是 matomo-org/matomo 在卡片声明的 commit 上的快照（tarball 解包即可），至少要包含
// core/Db/Schema/Mysql.php。输出写到 references/detail/analytics-matomo/schema/，一个子域一个文件，
// 子域的划分取自全景。
// 这个项目的表定义只有一份：core/Db/Schema/Mysql.php 的 getTablesCreateSql()（core/Db/Schema/Mariadb.php
// 继承它，只改版本支持与查询行为），31 张表的 MySQL 建表语句以 PHP 双引号字符串数组逐表给出，新装直接执行
// 这份数组，所以数组里的 CREATE TABLE 就是基线 commit 上的最终结构；老库走 core/Updates/ 的增量迁移，交叉
// 校验用「迁移账本回放」核对（见 crossCheck）。字符串里的两处 PHP 常量拼接（Lock::MAX_KEY_LEN、
// Model::MAX_LENGTH_TOKEN_DESCRIPTION）按 use 语句映射到类文件，读常量值还原；{$prefixTables} 是运行时
// 表前缀占位符，照录表名时去掉。Matomo 是 GPL-3.0：本文件只照录列名、类型、约束、索引这些事实，
// 不整段复制建表语句。读全景、校验覆盖、写文件由 _shared.mjs 负责。
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { emit, esc } from "./_shared.mjs";

const BASELINE = "0a36ed9";
const SCHEMA = "core/Db/Schema/Mysql.php";
const LOCK = "core/Concurrency/Lock.php";
const USERS_MODEL = "plugins/UsersManager/Model.php";

// 全景小节 → 文件名。四个小节都有同名深读。
const SECTION_SLUGS = {
  追踪日志: "tracking-logs",
  报表归档与调度: "archive-archiving",
  "站点、目标、用户与权限": "site-user-access",
  "配置、会话与运维": "config-ops",
};

// ---------- PHP 数组条目的定位与求值 ----------
// getTablesCreateSql() 里每个数组条目形如 `'表名' => "CREATE TABLE … $tableOptions\n            ",`，
// 字符串跨多行、无转义双引号，条目以行尾的 `",` 结束；唯一一处字符串外拼接是 `VARCHAR(" . 常量 . ")"。
function parseGetTablesCreateSql(repoRoot, problems) {
  const path = join(repoRoot, SCHEMA);
  const lines = readFileSync(path, "utf8").split("\n");
  const methodAt = lines.findIndex((l) => l.includes("function getTablesCreateSql("));
  if (methodAt < 0) { problems.push("Mysql.php 里找不到 getTablesCreateSql()"); return []; }
  const entries = [];
  const entryStart = /^[\s]*'([a-z_0-9]+)'\s*=>\s*"/;
  let cur = null;
  for (let i = methodAt; i < lines.length; i++) {
    const L = lines[i];
    if (cur === null) {
      const m = entryStart.exec(L);
      if (m) cur = { table: m[1], start: i + 1, text: L.slice(m.index + m[0].length) };
      continue;
    }
    cur.text += "\n" + L;
    if (/",\s*$/.test(L)) {
      cur.end = i + 1;
      // 截掉行尾的 ", 分隔符，但保留字符串自己的收尾引号
      cur.text = cur.text.slice(0, cur.text.lastIndexOf('",') + 1);
      entries.push(cur);
      cur = null;
    }
  }
  // use 语句 → PSR-4 路径：Piwik\ → core/，Piwik\Plugins\ → plugins/
  const useMap = new Map();
  for (const L of lines.slice(0, methodAt)) {
    const m = /^use\s+(Piwik(?:\\Plugins)?\\[\w\\]+)\\(\w+);/.exec(L.trim());
    if (m) useMap.set(m[2], `${m[1].replace(/\\/g, "/").replace(/^Piwik\/Plugins/, "plugins").replace(/^Piwik/, "core")}/${m[2]}.php`);
  }
  // 求值每个条目的 PHP 表达式：拼接字符串块，字符串外的 常量::NAME 按类文件里的值还原
  for (const e of entries) {
    let sql = "";
    const consts = [];
    let inStr = true; // 条目以 " 开头
    let buf = "";
    let i = 0;
    const t = e.text;
    while (i < t.length) {
      const c = t[i];
      if (inStr) {
        if (c === "\\") { buf += t.slice(i, i + 2); i += 2; continue; }
        if (c === '"') { inStr = false; sql += buf; buf = ""; i++; continue; }
        buf += c;
        i++;
        continue;
      }
      if (c === '"') { inStr = true; i++; continue; }
      const rest = t.slice(i);
      const cm = /^([A-Za-z]\w*)::([A-Z_0-9]+)/.exec(rest);
      if (cm) {
        const rel = useMap.get(cm[1]);
        if (!rel) { problems.push(`${e.table}: 找不到类 ${cm[1]} 的 use 映射`); break; }
        const clsLines = readFileSync(join(repoRoot, rel), "utf8").split("\n");
        const li = clsLines.findIndex((l) => new RegExp(`const\\s+${cm[2]}\\s*=\\s*(\\d+)`).test(l));
        if (li < 0) { problems.push(`${e.table}: ${rel} 里找不到常量 ${cm[2]}`); break; }
        const value = new RegExp(`const\\s+${cm[2]}\\s*=\\s*(\\d+)`).exec(clsLines[li])[1];
        consts.push({ expr: `${cm[1]}::${cm[2]}`, value, file: rel, line: li + 1 });
        sql += value;
        i += cm[0].length;
        continue;
      }
      i++; // 跳过拼接用的 . 与空白
    }
    if (inStr) problems.push(`${e.table}: 字符串没有闭合`);
    e.sql = sql;
    e.consts = consts;
  }
  return entries;
}

// ---------- MySQL CREATE TABLE 的解析 ----------
// 按顶层逗号切列定义；类型里的括号（VARCHAR( 50 )、title(100)）与索引列括号都计入深度。
function splitDefs(body) {
  const out = [];
  let cur = "";
  let depth = 0;
  for (const c of body) {
    if (c === "(") depth++;
    if (c === ")") depth--;
    if (c === "," && depth === 0) { out.push(cur.trim()); cur = ""; continue; }
    cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function indexCols(raw, problems, where) {
  const cols = [];
  for (const part of raw.split(",").map((s) => s.trim()).filter(Boolean)) {
    const m = /^`?([A-Za-z0-9_]+)`?\s*(?:\(\s*(\d+)\s*\))?(\s+DESC)?$/i.exec(part);
    if (!m) { problems.push(`${where}: 索引列解析失败「${part}」`); continue; }
    cols.push({ name: m[1], prefix: m[2] ? Number(m[2]) : null, desc: Boolean(m[3]) });
  }
  return cols;
}

function parseCreateTable(entry, problems) {
  const head = /CREATE TABLE\s+`?\{\$prefixTables\}([a-z_0-9]+)`?\s*\(/i.exec(entry.sql);
  if (!head) { problems.push(`${entry.table}: CREATE TABLE 头解析失败`); return null; }
  const openAt = head.index + head[0].length;
  const closeAt = entry.sql.lastIndexOf(")");
  const defs = splitDefs(entry.sql.slice(openAt, closeAt));
  const table = { name: head[1], columns: [], pk: null, uniques: [], indexes: [], consts: entry.consts, start: entry.start, end: entry.end };
  for (const def of defs) {
    let m;
    if ((m = /^PRIMARY\s+KEY\s*\((.+)\)$/is.exec(def))) {
      table.pk = indexCols(m[1], problems, `${table.name} PRIMARY KEY`);
      continue;
    }
    if ((m = /^(UNIQUE\s+(?:KEY|INDEX)|UNIQUE)\s+`?([A-Za-z0-9_]+)`?\s*\((.+)\)$/is.exec(def))) {
      table.uniques.push({ name: m[2], cols: indexCols(m[3], problems, `${table.name} ${m[2]}`) });
      continue;
    }
    if ((m = /^(?:KEY|INDEX)\s+`?([A-Za-z0-9_]+)`?\s*\((.+)\)$/is.exec(def))) {
      table.indexes.push({ name: m[1], cols: indexCols(m[2], problems, `${table.name} ${m[1]}`) });
      continue;
    }
    if ((m = /^(?:KEY|INDEX)\s*\((.+)\)$/is.exec(def))) {
      table.indexes.push({ name: null, cols: indexCols(m[1], problems, `${table.name} INDEX（无名）`) });
      continue;
    }
    if (/^(CONSTRAINT|FOREIGN\s+KEY|FULLTEXT|CHECK)\b/i.test(def)) {
      problems.push(`${table.name}: 出现未预期的定义形态「${def.slice(0, 60)}」`);
      continue;
    }
    // 列定义：列名 + 类型 + 修饰符
    const cm = /^`?([A-Za-z0-9_]+)`?\s*([A-Za-z]+(?:\s*\(\s*\d+(?:\s*,\s*\d+)?\s*\))?)(.*)$/s.exec(def);
    if (!cm) { problems.push(`${table.name}: 列定义解析失败「${def.slice(0, 60)}」`); continue; }
    let type = cm[2];
    let rest = cm[3];
    let notNull = false;
    let autoIncrement = false;
    let defaultValue;
    let hadDefault = false;
    let modified = true;
    while (modified) {
      modified = false;
      let fm;
      if ((fm = /^\s+(UNSIGNED|unsigned|SIGNED)\b/.exec(rest))) { type += " " + fm[1]; rest = rest.slice(fm[0].length); modified = true; continue; }
      if ((fm = /^\s+CHARACTER\s+SET\s+(\w+)/i.exec(rest))) { type += ` CHARACTER SET ${fm[1]}`; rest = rest.slice(fm[0].length); modified = true; continue; }
      if ((fm = /^\s+COLLATE\s+(\w+)/i.exec(rest))) { type += ` COLLATE ${fm[1]}`; rest = rest.slice(fm[0].length); modified = true; continue; }
      if ((fm = /^\s+NOT\s+NULL\b/i.exec(rest))) { notNull = true; rest = rest.slice(fm[0].length); modified = true; continue; }
      if ((fm = /^\s+AUTO_INCREMENT\b/i.exec(rest))) { autoIncrement = true; rest = rest.slice(fm[0].length); modified = true; continue; }
      if ((fm = /^\s+DEFAULT\s+(NULL|CURRENT_TIMESTAMP\b|'(?:[^'\\]|\\.)*'|[^\s,)]+)/i.exec(rest))) { hadDefault = true; defaultValue = fm[1]; rest = rest.slice(fm[0].length); modified = true; continue; }
      if ((fm = /^\s+COMMENT\s+'/i.exec(rest))) { problems.push(`${table.name}: 出现列注释（本清单未支持注释列）`); rest = rest.slice(fm[0].length); modified = true; continue; }
      if (/^\s+NULL\b/i.test(rest) && !/^\s+NULL[^\s,]/i.test(rest.replace(/^\s+NULL\b/i, ""))) { rest = rest.replace(/^\s+NULL\b/i, ""); modified = true; continue; }
    }
    if (rest.trim()) problems.push(`${table.name}.${cm[1]}: 有未识别的修饰符「${rest.trim().slice(0, 40)}」`);
    table.columns.push({ name: cm[1], type, notNull, autoIncrement, hadDefault, defaultValue });
  }
  return table;
}

// ---------- 输出 ----------
function toDef(t) {
  const pkSet = new Set((t.pk ?? []).map((c) => c.name));
  const detail = [];
  const label = (c) => `\`${c.name}\`${c.prefix ? `(${c.prefix})` : ""}${c.desc ? " DESC" : ""}`;
  const cellText = (idx, kind) => {
    const marks = [];
    if (kind === "unique") marks.push("唯一");
    if (idx.cols.length > 1) marks.push("复合");
    return `\`${idx.name ?? "INDEX（无名）"}\`${marks.length ? `（${marks.join("，")}）` : ""}`;
  };
  const columns = t.columns.map((col) => {
    const parts = [];
    if (pkSet.has(col.name)) parts.push("主键");
    if (col.autoIncrement) parts.push("自增");
    if (col.notNull) parts.push("非空");
    if (col.hadDefault) parts.push(`默认 \`${col.defaultValue}\``);
    const labels = [];
    for (const u of t.uniques) if (u.cols.some((c) => c.name === col.name)) labels.push(cellText(u, "unique"));
    for (const x of t.indexes) if (x.cols.some((c) => c.name === col.name)) labels.push(cellText(x, "index"));
    return { name: col.name, type: col.type, constraint: esc(parts.join("；")), index: labels.join(" ") };
  });
  if (t.pk && t.pk.length > 1) detail.push(`主键（复合）：${t.pk.map(label).join("、")}。`);
  if (!t.pk) detail.push("无主键：建表语句未定义主键。");
  for (const u of t.uniques) {
    const notes = [`唯一键 \`${u.name}\`：列 ${u.cols.map(label).join("、")}。`];
    if (u.cols.some((c) => c.prefix)) notes.push(`前缀长度：${u.cols.filter((c) => c.prefix).map((c) => `\`${c.name}(${c.prefix})\``).join("、")}（只索引前几个字符）。`);
    detail.push(...notes);
  }
  for (const x of t.indexes) {
    if (x.cols.length > 1 || x.cols.some((c) => c.prefix || c.desc) || !x.name) {
      const name = x.name ? `\`${x.name}\`` : "（无名，名字由 MySQL 生成）";
      const extra = x.cols.some((c) => c.desc) ? "；DESC 为降序索引" : "";
      detail.push(`索引 ${name}：列 ${x.cols.map(label).join("、")}${extra}。`);
    }
  }
  let note = "";
  if (t.consts.length) {
    note = `列长度由 PHP 常量拼接：${t.consts.map((c) => `\`${c.expr}\`（\`${c.file}:${c.line}\`）= ${c.value}，已按值还原`).join("；")}。`;
  }
  return {
    table: t.name,
    source: { file: SCHEMA, start: t.start, end: t.end },
    label: "getTablesCreateSql() 里的 CREATE TABLE",
    columns,
    indexNotes: detail,
    note,
  };
}

// ---------- 交叉校验 ----------
// 线索：迁移账本（core/Updates/*.php）。新装走 getTablesCreateSql()，老库按版本顺序执行这些增量，
// 两边必须收敛到同一个最终结构。做法：对每个「列」「有名索引」记录账本里最后一次事件的走向
// （add/change → 应存在，drop → 应不存在），再与最终 DDL 比对。范围上的一个让步：log_* 与 archive_*
// 表的列/索引由「维度机制 + 核心列迁移到插件」（core/Columns/Updater.php 的
// wasDimensionMovedFromCoreToPlugin）和插件自己的 Updates 继续管理，静态 DDL 断言不了「加了就应在」，
// 这两类表只断言反向（账本里删掉的列/索引必须不在静态 DDL 里）。ALTER TABLE 语句里内联的
// DROP `列` / DROP INDEX 也解析（sql() 调用段内取 prefixTable 的表名）。指向已删表的历史事件跳过并计数。
let crossCheckMessages = [];

function buildCrossCheck(tables, repoRoot) {
  const messages = [];
  const byName = new Map(tables.map((t) => [t.name, t]));
  const isDynamic = (table) => /^log_|^archive_/.test(table);
  const updDir = join(repoRoot, "core/Updates");
  const files = readdirSync(updDir).filter((f) => f.endsWith(".php")).sort();
  const lastColEvent = new Map(); // "表.列" → { expect: "present"|"absent", file }
  const lastIdxEvent = new Map(); // "表.索引名" → 同上；无名索引记 "表#列签名"
  const record = (map, key, expect, file) => map.set(key, { expect, file });
  const cleanCols = (s) => s.split(",").map((x) => x.trim().replace(/['"]|\(\d+\)|\s+DESC/g, "")).filter(Boolean);
  let skippedNonLiteral = 0;
  let skippedDroppedTable = 0;
  for (const f of files) {
    const text = readFileSync(join(updDir, f), "utf8");
    const rel = `core/Updates/${f}`;
    const colEv = (table, col, expect) => {
      if (!byName.has(table)) { skippedDroppedTable++; return; }
      record(lastColEvent, `${table}.${col}`, expect, rel);
    };
    const idxEv = (table, key, expect) => {
      if (!byName.has(table)) { skippedDroppedTable++; return; }
      record(lastIdxEvent, key, expect, rel);
    };
    // 同一文件里的「删了同名索引又立即重建」必须按行号顺序生效，所以先收集带位置的事件再统一应用
    const events = [];
    const collect = (re, fn) => { for (const m of text.matchAll(re)) events.push({ pos: m.index, fn: () => fn(m) }); };
    collect(/->addColumn\(\s*'(\w+)'\s*,\s*'(\w+)'/g, (m) => colEv(m[1], m[2], "present"));
    collect(/->addColumns\(\s*'(\w+)'\s*,\s*(array\((?:[^()]|\([^()]*\))*\)|\[[^\]]*\])/g, (m) => {
      for (const cm of m[2].matchAll(/'(\w+)'\s*=>/g)) colEv(m[1], cm[1], "present");
    });
    collect(/->dropColumn\(\s*'(\w+)'\s*,\s*'(\w+)'/g, (m) => colEv(m[1], m[2], "absent"));
    collect(/->dropColumns\(\s*'(\w+)'\s*,\s*(?:array\(([^)]*)\)|\[([^\]]*)\])/g, (m) => {
      for (const c of cleanCols(m[2] ?? m[3] ?? "")) colEv(m[1], c, "absent");
    });
    collect(/->changeColumn\(\s*'(\w+)'\s*,\s*'(\w+)'\s*,\s*'(\w+)'/g, (m) => {
      colEv(m[1], m[2], "absent");
      colEv(m[1], m[3], "present");
    });
    collect(/->addIndex\(\s*'(\w+)'\s*,\s*(array\((?:[^()]|\([^()]*\))*\)|\[[^\]]*\])(?:\s*,\s*'(\w+)')?\)/g, (m) => {
      const cols = cleanCols((m[2].match(/\((.*)\)/) ?? ["", ""])[1] ?? m[2].match(/\[([^\]]*)\]/)?.[1] ?? "");
      const named = m[3];
      idxEv(m[1], named ? `${m[1]}.${named}` : `${m[1]}#${cols.join(",").toLowerCase()}`, "present");
    });
    collect(/->addUniqueKey\(\s*'(\w+)'\s*,\s*(array\((?:[^()]|\([^()]*\))*\)|\[[^\]]*\])(?:\s*,\s*'(\w+)')?\)/g, (m) => {
      const cols = cleanCols((m[2].match(/\((.*)\)/) ?? ["", ""])[1] ?? m[2].match(/\[([^\]]*)\]/)?.[1] ?? "");
      const named = m[3];
      idxEv(m[1], named ? `${m[1]}.${named}` : `${m[1]}#${cols.join(",").toLowerCase()}`, "present");
    });
    collect(/->dropIndex\(\s*'(\w+)'\s*,\s*'(\w+)'/g, (m) => idxEv(m[1], `${m[1]}.${m[2]}`, "absent"));
    // sql() 调用段里的 ALTER TABLE … DROP `列` / DROP INDEX|KEY `名`
    for (const segMatch of text.matchAll(/->sql\(/g)) {
      const seg = text.slice(segMatch.index + 1, text.indexOf("->sql(", segMatch.index + 6) + 1 || text.length);
      const tm = /prefixTable\(\s*'(\w+)'\s*\)/.exec(seg.slice(0, 400));
      if (!tm) continue;
      for (const m of seg.matchAll(/DROP\s+`(\w+)`/g)) events.push({ pos: segMatch.index + m.index, fn: () => colEv(tm[1], m[1], "absent") });
      for (const m of seg.matchAll(/DROP\s+(?:INDEX|KEY)\s+`?(\w+)`?/gi)) events.push({ pos: segMatch.index + m.index, fn: () => idxEv(tm[1], `${tm[1]}.${m[1]}`, "absent") });
    }
    for (const e of [...events].sort((a, b) => a.pos - b.pos)) e.fn();
    skippedNonLiteral += (text.match(/->(?:addColumn|changeColumn)\(\s*\$/g) ?? []).length;
  }
  const viol = [];
  let checked = 0;
  for (const [key, ev] of lastColEvent) {
    const [table, col] = key.split(".");
    const t = byName.get(table);
    if (!t) continue;
    const present = t.columns.some((c) => c.name === col);
    if (isDynamic(table) && ev.expect === "present") continue; // log_*/archive_* 的加列由维度/插件机制接管
    checked++;
    if (ev.expect === "present" && !present) viol.push(`${ev.file}：最终应有列 ${key}，DDL 里没有`);
    if (ev.expect === "absent" && present) viol.push(`${ev.file}：最终应无列 ${key}，DDL 里仍有`);
  }
  for (const [key, ev] of lastIdxEvent) {
    if (key.includes(".")) {
      const dot = key.indexOf(".");
      const table = key.slice(0, dot);
      const name = key.slice(dot + 1);
      const t = byName.get(table);
      if (!t) continue;
      const present = [...t.indexes, ...t.uniques].some((x) => x.name === name);
      if (isDynamic(table) && ev.expect === "present") continue;
      checked++;
      if (ev.expect === "present" && !present) viol.push(`${ev.file}：最终应有索引 ${key}，DDL 里没有`);
      if (ev.expect === "absent" && present) viol.push(`${ev.file}：最终应无索引 ${key}，DDL 里仍有`);
    } else {
      const hash = key.indexOf("#");
      const table = key.slice(0, hash);
      const sig = key.slice(hash + 1);
      const t = byName.get(table);
      if (!t || ev.expect === "absent" || isDynamic(table)) continue;
      checked++;
      const present = [...t.indexes, ...t.uniques].some((x) => x.cols.map((c) => c.name).join(",").toLowerCase() === sig);
      if (!present) viol.push(`${ev.file}：最终应有无名索引 ${table}(${sig})，DDL 里没有按列匹配的索引`);
    }
  }
  messages.push(`迁移账本核对（core/Updates，${files.length} 个文件按版本序回放，最后事件定存亡；log_*/archive_* 只断言「删了就不在」）：核对 ${checked} 个键与最终 DDL 相容：${viol.length === 0 ? "全部一致" : `否 → ${viol.join("；")}`}；另跳过指向已删表的 ${skippedDroppedTable} 条事件、实参为变量的 ${skippedNonLiteral} 条调用`);
  crossCheckMessages.push(...messages);
}

emit({
  project: "analytics-matomo",
  title: "matomo",
  usage: `源码根目录须是 matomo-org/matomo 在 commit ${BASELINE} 上的快照，含 core/Db/Schema/Mysql.php 与 core/Updates/（tarball 解包即可）。`,
  intro: "表定义集中在 `core/Db/Schema/Mysql.php` 的 `getTablesCreateSql()`——31 张表的 MySQL 建表语句以 PHP 字符串数组逐表给出，新装执行的就是这份数组；本文件逐列照录，由 `scripts/extract/analytics-matomo.mjs` 从源码提取，不做概括。",
  legend: [
    "**列**：CREATE TABLE 里的列定义照录，列顺序就是建表顺序；`{$prefixTables}` 是运行时表前缀占位符（默认为空），表名照录不带前缀。",
    "**类型**：MySQL/MariaDB 的 DDL 类型照录（含 `UNSIGNED`、`CHARACTER SET` / `COLLATE`、括号里的空格）。整个项目只有 `core/Db/Schema/Mysql.php` 一份建表定义，`core/Db/Schema/Mariadb.php` 继承它、只改版本支持与查询行为，没有 PostgreSQL 等其他数据库的实现。",
    "**约束与默认值**：`NOT NULL` 写「非空」，`AUTO_INCREMENT` 写「自增」，`DEFAULT` 按字面照录（`'0'` 带引号、`0` 不带引号照旧，`DEFAULT NULL` 写「默认 `NULL`」）；没写 `NOT NULL` 即可空。全库没有 FOREIGN KEY 约束，引用一致性由代码维护。",
    "**索引**：`PRIMARY KEY` / `UNIQUE KEY|INDEX` / `INDEX` 的名字照录；`name(100)` 是前缀长度、`DESC` 是降序，在「索引明细」里展开；没起名的索引标注（无名），名字由 MySQL 生成。插件维度机制给 log_* 表动态加的列不在静态 CREATE TABLE 里（`core/Columns/Dimension.php`），本清单按全景口径只列静态定义。",
    "**来源**：每张表给 `getTablesCreateSql()` 数组条目的行号范围；两处由 PHP 常量拼接的列长度按常量值还原并在来源行注明。Matomo 为 GPL-3.0，本清单只照录事实、不复制建表语句。",
  ],
  SECTION_SLUGS,
  source: `matomo-org/matomo（GPL-3.0）commit \`${BASELINE}\` 的 \`${SCHEMA}\`（getTablesCreateSql()；archive 按月分表的动态建表与安装时跳过基表见 \`core/DataAccess/ArchiveTableCreator.php\` 与 \`${SCHEMA}:678-679\`）：各表的「来源」行给出数组条目所在的行号。两处 PHP 常量拼接的列长度按 \`${LOCK}\` 与 \`${USERS_MODEL}\` 的常量值还原。`,
  extract: ({ sections, repoRoot, problems }) => {
    const entries = parseGetTablesCreateSql(repoRoot, problems);
    const tables = entries.map((e) => parseCreateTable(e, problems)).filter(Boolean);
    // 独立重数：与解析用的括号深度切分不同，这里按「逗号+换行」的行边界切开定义段（这份 DDL 里每个
    // 定义段各占一行、段内逗号后不换行），再扣除主键/唯一/索引段，得到列数的另一条计数路径
    const recount = [];
    for (const e of entries) {
      const parsed = tables.find((t) => t.name === e.table);
      if (!parsed) continue;
      const body = e.sql.slice(e.sql.indexOf("(") + 1, e.sql.lastIndexOf(")"));
      const defs = body.split(/,\s*\n/).map((s) => s.trim()).filter(Boolean);
      const colDefs = defs.filter((d) => !/^(PRIMARY\s+KEY|UNIQUE|KEY|INDEX|CONSTRAINT|FULLTEXT)\b/i.test(d));
      if (colDefs.length !== parsed.columns.length) recount.push(`${e.table}：行边界重数 ${colDefs.length} 个列定义，解析得 ${parsed.columns.length}`);
    }
    crossCheckMessages.push(`建表列数与原文重数比对：${recount.length === 0 ? `${tables.length} 张全部一致` : recount.join("；")}`);
    buildCrossCheck(tables, repoRoot);
    const mapTables = new Set(sections.flatMap((s) => s.tables));
    const byName = new Map(tables.map((t) => [t.name, t]));
    const dup = tables.filter((t, i) => tables.findIndex((x) => x.name === t.name) !== i);
    for (const d of dup) problems.push(`表 ${d.name} 被定义了两次`);
    for (const name of mapTables) if (!byName.has(name)) problems.push(`全景里的 ${name} 在 getTablesCreateSql() 里没有定义`);
    for (const t of tables) if (!mapTables.has(t.name)) problems.push(`getTablesCreateSql() 里的表 ${t.name} 不在全景里`);
    if (problems.length) return new Map();
    const out = new Map();
    for (const s of sections) out.set(s.title, s.tables.map((n) => toDef(byName.get(n))));
    return out;
  },
  crossCheck: () => crossCheckMessages,
});
