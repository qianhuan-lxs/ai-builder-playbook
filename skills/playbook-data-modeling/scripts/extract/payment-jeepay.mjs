#!/usr/bin/env node
// 从 Jeepay 的源码里提取每张表的原始字段，写成建模库的「表结构」文件。
// 用法：
//   node skills/playbook-data-modeling/scripts/extract/payment-jeepay.mjs <源码根目录>
// 源码根目录是 jeequan/jeepay 在卡片声明的 commit e1ac908 上的源码（GitHub tarball 快照即可）。
// 这个项目的表全部定义在 docs/sql/init.sql（全量建表 + 种子数据）；docs/sql/patch.sql 是历史版本的增量，
// 其中 ALTER/CREATE 已全部合入 init.sql，所以「原始字段」按 init.sql 的 CREATE TABLE 照录。
// Jeepay 是 LGPL-3.0：本脚本只把列名、类型、约束、索引、注释这些事实翻译成表格，不复制建表语句原文。
// 读全景、校验覆盖、写文件由 _shared.mjs 负责。
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { emit } from "./_shared.mjs";

const BASELINE = "e1ac908";
const SQL_FILE = "docs/sql/init.sql";

// 全景小节 → 文件名。Jeepay 没有子域深读，自起短名。
const SECTION_SLUGS = {
  交易订单: "orders",
  商户与服务商: "merchants",
  渠道与路由: "channels",
  分账: "division",
  系统与权限: "system-rbac",
};

// ---------- MySQL 建表语句的解析（只处理这份 DDL 里出现的写法；与 ecommerce-mall.mjs 同一套） ----------
const unescapeSql = (s) => s.replace(/''/g, "'").replace(/\\'/g, "'");

function parseCreateTable(lines, start, problems) {
  const table = /^CREATE TABLE `?(\w+)`?\s*\(/.exec(lines[start])?.[1];
  if (!table) return null;
  let end = start;
  while (end < lines.length && !/^\)\s*ENGINE/i.test(lines[end])) end++;
  if (end >= lines.length) {
    problems.push(`${table}：找不到建表语句的结束行`);
    return null;
  }
  const columns = [];
  const keys = [];
  for (let i = start + 1; i < end; i++) {
    const line = lines[i].trim().replace(/,\s*$/, "");
    if (!line) continue;
    const col = /^`(\w+)`\s*(.+)$/.exec(line);
    if (col) {
      columns.push({ name: col[1], rest: col[2] });
      continue;
    }
    const key = /^(PRIMARY KEY|UNIQUE\s+(?:INDEX|KEY)|INDEX|KEY|FULLTEXT\s+(?:INDEX|KEY))\s*(?:`(\w+)`)?\s*\(([^)]+)\)/i.exec(line);
    if (key) {
      keys.push({
        kind: /^PRIMARY/i.test(key[1]) ? "PRIMARY" : key[1].toUpperCase(),
        name: key[2] ?? null,
        columns: key[3].match(/`(\w+)`/g)?.map((c) => c.slice(1, -1)) ?? [],
      });
      continue;
    }
    problems.push(`${table}:${i + 1}：识别不了的建表行「${line.slice(0, 60)}」`);
  }
  return { table, columns, keys, options: lines[end], start: start + 1, end: end + 1 };
}

function parseColumnDef(table, name, rest, problems) {
  let comment = "";
  const cm = /\bCOMMENT\s+('(?:[^']|'')*')/i.exec(rest);
  if (cm) {
    comment = unescapeSql(cm[1].slice(1, -1));
    rest = rest.slice(0, cm.index) + rest.slice(cm.index + cm[0].length);
  }
  rest = rest.replace(/\bCHARACTER SET\s+\w+/gi, " ").replace(/\bCOLLATE\s+\w+/gi, " ");
  const onUpdate = /\bON\s+UPDATE\s+(CURRENT_TIMESTAMP\(\d+\))/i.exec(rest);
  if (onUpdate) rest = rest.slice(0, onUpdate.index) + rest.slice(onUpdate.index + onUpdate[0].length);
  const autoIncrement = /\bAUTO_INCREMENT\b/i.test(rest);
  if (autoIncrement) rest = rest.replace(/\bAUTO_INCREMENT\b/i, " ");
  const dm = /\bDEFAULT\s+('(?:[^']|'')*'|[^\s,]+)/i.exec(rest);
  let defaultVal = null;
  if (dm) {
    defaultVal = dm[1];
    rest = rest.slice(0, dm.index) + rest.slice(dm.index + dm[0].length);
  }
  const notNull = /\bNOT NULL\b/i.test(rest);
  rest = rest.replace(/\bNOT NULL\b/i, " ").replace(/\bNULL\b/i, " ");
  const type = rest.replace(/\s+/g, " ").trim();
  if (!type || /[^A-Za-z0-9(),\s]/.test(type)) problems.push(`${table}.${name}：类型没识别干净「${type}」（原定义：${rest.trim()}）`);
  const isNullDefault = defaultVal !== null && /^NULL$/i.test(defaultVal);
  return { type, notNull, default: isNullDefault ? null : defaultVal, autoIncrement, onUpdate: onUpdate?.[1] ?? null, comment };
}

function indexMarks(k) {
  const marks = [];
  if (/^UNIQUE/.test(k.kind)) marks.push("唯一");
  if (k.columns.length > 1) marks.push("复合");
  if (!k.name) marks.push("未命名");
  return marks.length ? `（${marks.join("，")}）` : "";
}

emit({
  project: "payment-jeepay",
  title: "Jeepay",
  commentHeader: "说明",
  usage: `源码根目录须是 jeequan/jeepay 在 commit ${BASELINE} 上的源码，含 ${SQL_FILE}（GitHub tarball 快照即可）。`,
  intro: `表由 \`${SQL_FILE}\` 里的 MySQL 建表语句定义（\`docs/sql/patch.sql\` 的历史增量已全部合入其中），本文件逐列照录 DDL 里的列名、类型、约束、索引与注释等事实（Jeepay 为 LGPL-3.0，不整段复制建表语句），由 \`scripts/extract/payment-jeepay.mjs\` 从源码提取，不做概括。`,
  legend: [
    "**类型**：照录建表语句的写法（大小写混用照录原文），如 `VARCHAR(30)`、`TINYINT(6)`、`DECIMAL(20,6)`、`TIMESTAMP(3)`、`JSON`。",
    "**约束与默认值**：照录 `NOT NULL`、`DEFAULT`、`AUTO_INCREMENT`、`ON UPDATE CURRENT_TIMESTAMP(3)` 与表尾的键子句；没有标「非空」的列即可空（DDL 里的 `DEFAULT NULL` 等价于可空无默认，不重复标注）。",
    "**索引**：名字照录建表语句（Jeepay 的唯一键多用 `Uni_` 前缀命名）；复合唯一键在表后「索引明细」展开。按 DDL，全库没有外键约束，普通二级索引只有 `t_pay_order`、`t_transfer_order` 各一个未命名的 `created_at`。",
    "**说明**：列的 `COMMENT` 注释，照录原文。",
    "种子数据 INSERT 不照录；建表语句里的 `AUTO_INCREMENT = 起点值`（如 100001、800001）写进表头说明。",
  ],
  source: `jeequan/jeepay（LGPL-3.0）commit \`${BASELINE}\` 的 \`${SQL_FILE}\`：各表的「来源」行给出 CREATE TABLE 语句的行号范围。\`docs/sql/patch.sql\` 的 ALTER/CREATE 已逐一核对合入 init.sql（notify_count_limit、config_page_type、channel_res_data、ext_param 放宽到 varchar(2048) 与 4 张分账/转账表），本文件按 init.sql 照录。`,
  SECTION_SLUGS,
  extract: ({ sections, repoRoot, problems }) => {
    const lines = readFileSync(join(repoRoot, SQL_FILE), "utf8").split("\n");
    const tables = new Map();
    for (let i = 0; i < lines.length; i++) {
      if (!/^CREATE TABLE/.test(lines[i])) continue;
      const t = parseCreateTable(lines, i, problems);
      if (!t) continue;
      if (tables.has(t.table)) problems.push(`${t.table} 在 ${SQL_FILE} 里定义了两次`);
      tables.set(t.table, t);
      i = t.end - 1;
    }
    const mapTables = sections.flatMap((s) => s.tables);
    for (const table of mapTables) if (!tables.has(table)) problems.push(`全景里的 ${table} 在 ${SQL_FILE} 里找不到 CREATE TABLE`);
    for (const [name] of tables) if (!mapTables.includes(name)) problems.push(`${SQL_FILE} 里的表 ${name} 不在全景里（如是真实缺漏，请人工确认全景口径）`);
    // patch.sql 里不允许出现 init.sql 没有的 DDL：有就说明 init.sql 不是最终结构，要人工核对
    const patchText = readFileSync(join(repoRoot, "docs/sql/patch.sql"), "utf8");
    for (const m of patchText.matchAll(/^\s*(?:ALTER TABLE\s+\`?(\w+)\`?|CREATE TABLE\s+\`?(\w+)\`?)\b/gim)) {
      const name = m[1] ?? m[2];
      if (!tables.has(name)) problems.push(`patch.sql 里的 DDL 作用于 ${name}，但 init.sql 里没有这张表`);
    }
    if (problems.length) return new Map();

    const out = new Map();
    for (const s of sections) {
      const defs = s.tables.map((name) => {
        const t = tables.get(name);
        const pk = t.keys.find((k) => k.kind === "PRIMARY");
        const uniques = t.keys.filter((k) => /^UNIQUE/.test(k.kind));
        const plain = t.keys.filter((k) => k.kind !== "PRIMARY" && !/^UNIQUE/.test(k.kind));
        const engine = /ENGINE\s*=\s*(\w+)/i.exec(t.options)?.[1] ?? "";
        const charset = /(?:CHARSET|CHARACTER SET)\s*=\s*(\w+)/i.exec(t.options)?.[1] ?? "";
        const tableComment = unescapeSql(/COMMENT\s*=\s*'((?:[^']|'')*)'/i.exec(t.options)?.[1] ?? "");
        const autoIncSeed = /AUTO_INCREMENT\s*=\s*(\d+)/i.exec(t.options)?.[1];
        return {
          table: t.table,
          source: { file: SQL_FILE, start: t.start, end: t.end },
          label: "MySQL 建表语句",
          note: `${engine} / ${charset}${tableComment ? `；表注释「${tableComment}」` : ""}${autoIncSeed ? `；建表自增起点 ${autoIncSeed}` : ""}。`,
          columns: t.columns.map((c) => {
            const d = parseColumnDef(t.table, c.name, c.rest, problems);
            const parts = [];
            if (pk?.columns.includes(c.name)) parts.push("主键");
            if (d.autoIncrement) parts.push("自增");
            if (d.notNull) parts.push("非空");
            if (uniques.some((k) => k.columns.length === 1 && k.columns[0] === c.name)) parts.push("唯一");
            if (d.default !== null) parts.push(`默认 \`${d.default}\``);
            if (d.onUpdate) parts.push(`ON UPDATE \`${d.onUpdate}\``);
            const idx = [];
            for (const k of [...uniques, ...plain]) if (k.columns.includes(c.name)) idx.push(k.name ? `\`${k.name}\`${indexMarks(k)}` : indexMarks(k));
            return { name: c.name, type: d.type, constraint: parts.join("；"), index: [...new Set(idx)].join(" "), comment: d.comment };
          }),
          indexNotes: [...uniques, ...plain]
            .filter((k) => k.columns.length > 1 || !k.name)
            .map((k) => `${k.name ? `\`${k.name}\`` : "未命名键"}${indexMarks(k)}：列 ${k.columns.map((x) => `\`${x}\``).join("、")}。`),
        };
      });
      out.set(s.title, defs);
    }
    return out;
  },
  // 交叉校验：MyBatis-Plus 实体类的 @TableName 给出真实表名，驼峰字段转蛇形后应与列名一致
  crossCheck: (bySection) => {
    const entityDir = join(process.argv[2], "jeepay-core/src/main/java/com/jeequan/jeepay/core/entity");
    let files;
    try {
      files = readdirSync(entityDir).filter((f) => f.endsWith(".java"));
    } catch {
      return ["jeepay-core 实体目录读不到，跳过 Java 实体交叉校验"];
    }
    const camelToSnake = (s) => s.replace(/([A-Z])/g, "_$1").toLowerCase();
    const colsByTable = new Map();
    for (const f of files) {
      const text = readFileSync(join(entityDir, f), "utf8");
      const table = /@TableName\((?:value\s*=\s*)?"(\w+)"/.exec(text)?.[1];
      if (!table) continue;
      // 只收实例字段：static final 是常量，不是列
      const fields = [...text.matchAll(/^\s*private (?!static)[\w.<>]+ (\w+);/gm)].map((m) => m[1]);
      colsByTable.set(table, new Set(fields.map(camelToSnake)));
    }
    const msgs = [];
    const mismatches = [];
    const missing = [];
    let checked = 0;
    let noEntity = 0;
    for (const [, defs] of bySection) {
      for (const d of defs) {
        const cols = colsByTable.get(d.table);
        if (!cols) {
          noEntity++;
          continue;
        }
        checked += d.columns.length;
        for (const c of d.columns) if (!cols.has(c.name)) mismatches.push(`${d.table}.${c.name}（实体里没有对应字段）`);
        for (const name of cols) if (!d.columns.some((c) => c.name === name)) missing.push(`${d.table}：实体字段 ${name} 在 DDL 里没有对应列`);
      }
    }
    msgs.unshift(`列名 × Java 实体类（jeepay-core/entity，@TableName + 驼峰转蛇形）：比对 ${checked} 列，DDL 有实体无的 ${mismatches.length} 列，实体有 DDL 无的 ${missing.length} 列，无实体类可比的表 ${noEntity} 张`);
    msgs.push(...mismatches.map((m) => `  ${m}`), ...missing.map((m) => `  ${m}`), ...(noEntity ? [`  无实体类的表按卡片口径属正常（报文快照表无实体）`] : []));
    return msgs;
  },
});
