#!/usr/bin/env node
// 从 mall 的源码里提取每张表的原始字段，写成建模库的「表结构」文件。
// 用法：
//   node skills/playbook-data-modeling/scripts/extract/ecommerce-mall.mjs <源码根目录>
// 源码根目录是 macrozheng/mall 在卡片声明的 commit dcaa93b 上的源码（GitHub tarball 快照即可）。
// 这个项目的表全部定义在 document/sql/mall.sql：Navicat 从 MySQL 5.7.19 导出的建表语句 + 演示数据 dump，
// 所以「原始字段」就是 CREATE TABLE 里的列定义与键定义。读全景、校验覆盖、写文件由 _shared.mjs 负责。
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { emit } from "./_shared.mjs";

const BASELINE = "dcaa93b";
const SQL_FILE = "document/sql/mall.sql";

// 全景小节 → 文件名。有深读的子域与深读同名（product/order/promotion），没有的自起短名。
const SECTION_SLUGS = {
  "商品（pms）": "product",
  "订单（oms）": "order",
  "营销（sms）": "promotion",
  "会员（ums 前台）": "member",
  "后台权限（ums 后台）": "admin-rbac",
  "内容（cms）": "content",
};

// ---------- MySQL 建表语句的解析（只处理这份 dump 里出现的写法） ----------
// MySQL 字符串字面量里的转义：'' 与 \' 都表示一个单引号，\" 表示一个双引号（dump 未开 NO_BACKSLASH_ESCAPES）
const unescapeSql = (s) => s.replace(/''/g, "'").replace(/\\'/g, "'").replace(/\\"/g, '"');

// 解析一个建表语句块：首行 CREATE TABLE `name` (，末行 ) ENGINE = ... ;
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
    // 键定义：PRIMARY KEY (...) / UNIQUE INDEX `名`(...) / UNIQUE KEY [名](...) / INDEX [名](...)
    const key = /^(PRIMARY KEY|UNIQUE\s+(?:INDEX|KEY)|INDEX|KEY|FULLTEXT\s+(?:INDEX|KEY))\s*(?:`(\w+)`)?\s*\(([^)]+)\)/i.exec(line);
    if (key) {
      keys.push({
        kind: key[1].toUpperCase().split(/\s+/)[0] === "PRIMARY" ? "PRIMARY" : key[1].toUpperCase(),
        name: key[2] ?? null,
        columns: key[3].match(/`(\w+)`/g)?.map((c) => c.slice(1, -1)) ?? [],
      });
      continue;
    }
    problems.push(`${table}:${i + 1}：识别不了的建表行「${line.slice(0, 60)}」`);
  }
  return { table, columns, keys, options: lines[end], start: start + 1, end: end + 1 };
}

// 列定义 → { type, notNull, default, autoIncrement, onUpdate, comment }
function parseColumnDef(table, name, rest, problems) {
  // 列注释先剥掉，避免注释里出现 DEFAULT / NULL 等词被当成约束
  let comment = "";
  const cm = /\bCOMMENT\s+('(?:[^']|'')*')/i.exec(rest);
  if (cm) {
    comment = unescapeSql(cm[1].slice(1, -1));
    rest = rest.slice(0, cm.index) + rest.slice(cm.index + cm[0].length);
  }
  // 每列的字符集/排序规则与表级一致（utf8 / utf8_general_ci），不逐列照录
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
  // DEFAULT NULL 就是「可空、无默认」，不算默认值
  const isNullDefault = defaultVal !== null && /^NULL$/i.test(defaultVal);
  return {
    type,
    notNull,
    default: isNullDefault ? null : defaultVal,
    autoIncrement,
    onUpdate: onUpdate?.[1] ?? null,
    comment,
  };
}

// 索引格的标记：唯一 / 复合 / 未命名
function indexMarks(k) {
  const marks = [];
  if (/^UNIQUE/.test(k.kind)) marks.push("唯一");
  if (k.columns.length > 1) marks.push("复合");
  if (!k.name) marks.push("未命名");
  return marks.length ? `（${marks.join("，")}）` : "";
}

emit({
  project: "ecommerce-mall",
  title: "mall",
  commentHeader: "说明",
  usage: `源码根目录须是 macrozheng/mall 在 commit ${BASELINE} 上的源码，含 ${SQL_FILE}（GitHub tarball 快照即可）。`,
  intro: `表由 \`${SQL_FILE}\` 里的 MySQL 建表语句定义（Navicat 从 MySQL 5.7.19 导出，建表与演示数据混在同一份 dump），本文件逐列照录 DDL 定义，由 \`scripts/extract/ecommerce-mall.mjs\` 从源码提取，不做概括。`,
  legend: [
    "**类型**：照录建表语句的写法，如 `varchar(64)`、`bigint(20)`、`decimal(10, 2)`；字符串列上重复出现的 `CHARACTER SET utf8 COLLATE utf8_general_ci` 与表级字符集一致，不逐列照录。",
    "**约束与默认值**：照录 `NOT NULL`、`DEFAULT`、`AUTO_INCREMENT` 与表尾的键子句；没有标「非空」的列即可空（DDL 里显式写的 `NULL DEFAULT NULL` 等价于可空无默认，不重复标注）。",
    "**索引**：名字照录建表语句；复合索引在表后「索引明细」展开。按 DDL，全库只有 4 个二级索引（`sms_coupon_history` 两个普通索引、`ums_member` 两个唯一索引），其余表只有主键；所有键都带 `USING BTREE`，不逐个重复。",
    "**说明**：列的 `COMMENT` 注释，照录原文。",
    "dump 里的演示数据 INSERT 与 `AUTO_INCREMENT = 当前值` 不照录。",
  ],
  source: `macrozheng/mall（Apache-2.0）commit \`${BASELINE}\` 的 \`${SQL_FILE}\`：各表的「来源」行给出 CREATE TABLE 语句的行号范围。`,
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
        return {
          table: t.table,
          source: { file: SQL_FILE, start: t.start, end: t.end },
          label: "MySQL 建表语句",
          note: `${engine} / ${charset}${tableComment ? `；表注释「${tableComment}」` : ""}。`,
          columns: t.columns.map((c) => {
            const d = parseColumnDef(t.table, c.name, c.rest, problems);
            const parts = [];
            if (pk?.columns.includes(c.name)) parts.push("主键");
            if (d.autoIncrement) parts.push("自增");
            if (d.notNull) parts.push("非空");
            // 单列唯一索引把「唯一」标在列上；复合唯一只在索引格里标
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
  // 交叉校验：mall-mbg 的 MyBatis Generator 实体类按同一套表生成，字段名驼峰转蛇形后应与列名一致
  crossCheck: (bySection) => {
    const modelDir = join(process.argv[2], "mall-mbg/src/main/java/com/macro/mall/model");
    let files;
    try {
      files = readdirSync(modelDir).filter((f) => /^\w+\.java$/.test(f));
    } catch {
      return ["mall-mbg 实体目录读不到，跳过 Java 实体交叉校验"];
    }
    const camelToSnake = (s) => s.replace(/([A-Z])/g, "_$1").toLowerCase();
    const fieldsOf = new Map();
    for (const f of files) {
      const text = readFileSync(join(modelDir, f), "utf8");
      const cls = /class (\w+)/.exec(text)?.[1];
      if (!cls || cls.endsWith("Example")) continue;
      fieldsOf.set(cls, [...text.matchAll(/private [\w.<>[\]]+ (\w+);/g)].map((m) => m[1]));
    }
    const msgs = [];
    const mismatches = [];
    let checked = 0;
    let noEntity = 0;
    for (const [, defs] of bySection) {
      for (const d of defs) {
        const cls = d.table.split("_").map((w) => w[0].toUpperCase() + w.slice(1)).join("");
        // TEXT/BLOB 列被 MBG 拆到同名的 WithBLOBs 类里，一起并入
        const fields = [...(fieldsOf.get(cls) ?? []), ...(fieldsOf.get(`${cls}WithBLOBs`) ?? [])];
        if (!fields.length) {
          noEntity++;
          continue;
        }
        const entityCols = new Set(fields.map(camelToSnake));
        checked += d.columns.length;
        for (const c of d.columns) if (!entityCols.has(c.name)) mismatches.push(`${d.table}.${c.name}（实体 ${cls} 无对应字段）`);
      }
    }
    msgs.unshift(`列名 × Java 实体类（mall-mbg，驼峰转蛇形）：比对 ${checked} 列，对不上 ${mismatches.length} 列，无实体类可比的表 ${noEntity} 张`);
    msgs.push(...mismatches.map((m) => `  ${m}`));
    return msgs;
  },
});
