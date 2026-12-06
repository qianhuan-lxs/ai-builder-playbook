#!/usr/bin/env node
// 从 Nakama 的源码里提取每张表的原始字段，写成建模库的「表结构」文件。
// 用法：
//   node skills/playbook-data-modeling/scripts/extract/game-nakama.mjs <源码根目录>
// 源码根目录是 heroiclabs/nakama 在卡片声明的 commit 0425901 上的源码（GitHub tarball 快照即可）。
// 这个项目的表由 migrate/sql/ 下 20 个 sql-migrate 迁移累积而成，只有 PostgreSQL 一种方言：
// 本脚本按迁移文件名顺序只应用每个文件的「-- +migrate Up」段，重建每张表的最终列定义；
// 每张表的「来源」指向建表那段，之后改过它的迁移列在表头说明里。读全景、校验覆盖、写文件由 _shared.mjs 负责。
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { emit } from "./_shared.mjs";

const BASELINE = "0425901";
const MIGRATE_DIR = "migrate/sql";

const SECTION_SLUGS = {
  "身份与账号": "identity",
  "社交图谱": "social-graph",
  "聊天与通知": "chat-and-notification",
  "KV 存储": "kv-storage",
  排行榜: "leaderboard",
  "钱包与 IAP": "wallet-and-iap",
  "管理控制台": "console",
};

// ---------- 语句级解析 ----------
// 取 Up 段（-- +migrate Up 到 -- +migrate Down 之间），按行尾的分号切成语句，保留行号
function readStatements(lines, from, to) {
  const stmts = [];
  let buf = [];
  let start = -1;
  for (let i = from; i < to; i++) {
    const noComment = lines[i].replace(/--.*$/, "");
    if (!buf.length && !noComment.trim()) continue;
    if (!buf.length) start = i + 1;
    buf.push(lines[i]);
    if (noComment.trim().endsWith(";")) {
      stmts.push({ text: buf.join("\n"), start, end: i + 1 });
      buf = [];
    }
  }
  return stmts;
}

// 按顶层逗号切分（括号深度为 0 且不在字符串字面量里的逗号）
function splitTop(s) {
  const parts = [];
  let depth = 0;
  let cur = "";
  let q = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      cur += c;
      if (c === q && s[i - 1] !== "\\") q = null;
      continue;
    }
    if (c === "'") {
      q = c;
      cur += c;
      continue;
    }
    if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    if (c === "," && depth === 0) {
      parts.push(cur);
      cur = "";
      continue;
    }
    cur += c;
  }
  if (cur.trim()) parts.push(cur);
  return parts.map((p) => p.trim()).filter(Boolean);
}

// 列定义解析：名字（可带引号）、类型、NOT NULL、DEFAULT、CHECK、CONSTRAINT 名 UNIQUE / UNIQUE
function parseColumnDef(table, text, comment, problems) {
  const nm = /^"(\w+)"|^(\w+)/.exec(text);
  const name = nm[1] ?? nm[2];
  let rest = text.slice(nm[0].length).trim();
  const tm = /^[A-Za-z]+(?:\(\d+\))?/.exec(rest);
  if (!tm) {
    problems.push(`${table}.${name}：类型没识别「${rest.slice(0, 40)}」`);
    return { name, comment };
  }
  const type = tm[0];
  rest = rest.slice(tm[0].length).trim();
  const cm = /\bCHECK\s*\(([^()]*(?:\([^()]*\)[^()]*)*)\)/.exec(rest);
  const check = cm ? cm[1].replace(/\s+/g, " ").trim() : null;
  if (cm) rest = (rest.slice(0, cm.index) + " " + rest.slice(cm.index + cm[0].length)).trim();
  const dm = /\bDEFAULT\s+('(?:[^']|'')*'(?:::[A-Za-z]+)?|[^\s,]+)/i.exec(rest);
  let defaultVal = null;
  if (dm) {
    defaultVal = dm[1];
    rest = (rest.slice(0, dm.index) + " " + rest.slice(dm.index + dm[0].length)).trim();
  }
  const notNull = /\bNOT NULL\b/i.test(rest);
  rest = rest.replace(/\bNOT NULL\b/i, " ");
  const um = /\bCONSTRAINT\s+(\w+)\s+UNIQUE\b/i.exec(rest);
  const uniqueName = um ? um[1] : /\bUNIQUE\b/i.test(rest) ? "" : null;
  if (um) rest = rest.replace(um[0], " ");
  rest = rest.replace(/\bUNIQUE\b/i, " ").replace(/\bREFERENCES\b[\s\S]*$/i, " ");
  const leftover = rest.replace(/\s+/g, " ").trim();
  if (leftover) problems.push(`${table}.${name}：列定义没识别完「${leftover}」`);
  const isNullDefault = defaultVal !== null && /^NULL$/i.test(defaultVal);
  return { name, type, notNull, default: isNullDefault ? null : defaultVal, uniqueName, check, comment };
}

// ---------- 迁移应用 ----------
function applyMigrations(repoRoot, problems) {
  const files = readdirSync(join(repoRoot, MIGRATE_DIR)).filter((f) => f.endsWith(".sql")).sort();
  const tables = new Map(); // 表名 → 状态
  const indexOwner = new Map(); // 索引名 → 表名
  const autoFk = (t, c) => `${t}_${c}_fkey`;
  const autoUq = (t, c) => `${t}_${c}_key`;
  const summaryOf = (parts) => parts.join("；");

  for (const file of files) {
    const rel = `${MIGRATE_DIR}/${file}`;
    const lines = readFileSync(join(repoRoot, rel), "utf8").split("\n");
    const upAt = lines.findIndex((l) => /^-- \+migrate Up/.test(l));
    if (upAt === -1) continue;
    const downAt = lines.findIndex((l) => /^-- \+migrate Down/.test(l));
    for (const stmt of readStatements(lines, upAt + 1, downAt === -1 ? lines.length : downAt)) {
      const head = stmt.text.replace(/--.*$/gm, "").trim();
      // CREATE TABLE
      let m = /^CREATE TABLE (?:IF NOT EXISTS )?"?(\w+)"?\s*\(/i.exec(head);
      if (m) {
        const table = m[1];
        if (tables.has(table)) problems.push(`${table} 在 ${rel}:${stmt.start} 里重复建表`);
        const body = head.slice(head.indexOf("(") + 1, head.lastIndexOf(")"));
        const t = { name: table, file: rel, start: stmt.start, end: stmt.end, columns: [], pk: [], uniques: [], fks: [], indexes: [], alters: [] };
        const bodyLines = stmt.text.split("\n").slice(1, -1);
        bodyLines.forEach((line, k) => {
          const comment = /--\s?(.*)$/.exec(line)?.[1]?.trim() ?? "";
          const clean = line.replace(/--.*$/, "").trim().replace(/,$/, "").trim();
          if (!clean) return;
          if (/^(PRIMARY KEY|FOREIGN KEY|UNIQUE|CONSTRAINT|CHECK|EXCLUDE)\b/i.test(clean)) {
            let cm = /^PRIMARY KEY\s*\(([^)]+)\)/i.exec(clean);
            if (cm) {
              t.pk = cm[1].match(/\w+/g);
              return;
            }
            cm = /^FOREIGN KEY\s*\((\w+)\)\s*REFERENCES\s*(\w+)\s*\((\w+)\)(?:\s+ON DELETE\s+([A-Z ]+))?/i.exec(clean);
            if (cm) {
              t.fks.push({ name: autoFk(table, cm[1]), col: cm[1], refTable: cm[2], refCol: cm[3], onDelete: (cm[4] ?? "NO ACTION").trim() });
              return;
            }
            cm = /^UNIQUE\s*\(([^)]+)\)/i.exec(clean);
            if (cm) {
              const cols = cm[1].match(/\w+/g);
              const name = cols.length === 1 ? autoUq(table, cols[0]) : null;
              t.uniques.push({ name, cols });
              return;
            }
            problems.push(`${table}:${stmt.start + 1 + k}：识别不了的表级约束「${clean.slice(0, 60)}」`);
            return;
          }
          t.columns.push(parseColumnDef(table, clean, comment, problems));
        });
        tables.set(table, t);
        continue;
      }
      // DROP TABLE：最终 schema 里这张表就不存在了，直接移出
      m = /^DROP TABLE (?:IF EXISTS )?([\s\S]*?);?$/i.exec(head);
      if (m) {
        for (const piece of m[1].split(",")) {
          const name = piece.replace(/\w+?(?=\w)/, (s) => s).match(/"?(\w+)"?\s*$/)?.[1];
          if (!name || /^(IF|EXISTS)$/i.test(name)) continue;
          tables.delete(name);
        }
        continue;
      }
      // ALTER TABLE
      m = /^ALTER TABLE (?:IF EXISTS )?"?(\w+)"?\s*([\s\S]*)$/i.exec(head);
      if (m) {
        const table = m[1];
        const t = tables.get(table);
        const parts = splitTop(m[2].replace(/^\s*\(/, "").replace(/;\s*$/, ""));
        const acts = [];
        const bad = [];
        for (const part of parts) {
          let a = /^ADD COLUMN (?:IF NOT EXISTS )?([\s\S]+)$/i.exec(part);
          if (a) {
            if (!t) {
              bad.push(part.slice(0, 40));
              continue;
            }
            const col = parseColumnDef(table, a[1].trim(), "", problems);
            if (t.columns.some((c) => c.name === col.name)) problems.push(`${table}.${col.name} 在 ${rel}:${stmt.start} 里重复添加`);
            t.columns.push(col);
            acts.push(`+${col.name}`);
            continue;
          }
          a = /^DROP COLUMN (?:IF EXISTS )?"?(\w+)"?$/i.exec(part);
          if (a) {
            if (t) {
              t.columns = t.columns.filter((c) => c.name !== a[1]);
              acts.push(`-${a[1]}`);
            }
            continue;
          }
          a = /^ALTER COLUMN "?(\w+)"? (SET NOT NULL|DROP NOT NULL|SET DEFAULT ([\s\S]+)|DROP DEFAULT)$/i.exec(part);
          if (a) {
            if (t) {
              const col = t.columns.find((c) => c.name === a[1]);
              if (!col) {
                bad.push(part.slice(0, 40));
                continue;
              }
              if (a[2] === "SET NOT NULL") col.notNull = true;
              else if (a[2] === "DROP NOT NULL") col.notNull = false;
              else if (a[2] === "DROP DEFAULT") col.default = null;
              else col.default = /^NULL$/i.test(a[3]) ? null : a[3].trim();
              acts.push(`${a[1]}:${a[2].split(/\s+/)[0]} ${a[2].split(/\s+/)[1] ?? ""}`.trim());
            }
            continue;
          }
          a = /^ADD CONSTRAINT (\w+) FOREIGN KEY \((\w+)\) REFERENCES (\w+) \((\w+)\)(?:\s+ON DELETE\s+([A-Z ]+))?/i.exec(part);
          if (a) {
            if (t) {
              t.fks = t.fks.filter((f) => f.name !== a[1] && f.col !== a[2]);
              t.fks.push({ name: a[1], col: a[2], refTable: a[3], refCol: a[4], onDelete: (a[5] ?? "NO ACTION").trim() });
              acts.push(`+外键 ${a[1]}`);
            }
            continue;
          }
          a = /^DROP CONSTRAINT (?:IF EXISTS )?(\w+)$/i.exec(part);
          if (a) {
            if (t) {
              t.fks = t.fks.filter((f) => f.name !== a[1]);
              t.uniques = t.uniques.filter((u) => u.name !== a[1]);
              acts.push(`-约束 ${a[1]}`);
            }
            continue;
          }
          bad.push(part.replace(/\s+/g, " ").slice(0, 50));
        }
        if (!t) {
          if (bad.length) problems.push(`${rel}:${stmt.start}：ALTER 作用于不存在的表 ${table}`);
          continue;
        }
        if (bad.length) problems.push(`${table}:${stmt.start}：识别不了的 ALTER 子句「${bad.join(" | ")}」`);
        if (acts.length) t.alters.push({ file: rel, start: stmt.start, end: stmt.end, summary: summaryOf(acts) });
        else t.alters.push({ file: rel, start: stmt.start, end: stmt.end, summary: "数据回填，不改结构" });
        continue;
      }
      // CREATE INDEX
      m = /^CREATE (UNIQUE )?INDEX (?:CONCURRENTLY )?(?:IF NOT EXISTS )?(\w+)\s+ON (?:ONLY )?"?(\w+)"?(?:\s+USING\s+(\w+))?\s*\(([^)]*)\)/i.exec(head);
      if (m) {
        const idx = { name: m[2], unique: Boolean(m[1]), using: m[4]?.toUpperCase() ?? "", cols: m[5].replace(/\s+/g, " ").trim() };
        const t = tables.get(m[3]);
        if (!t) {
          problems.push(`${rel}:${stmt.start}：索引 ${idx.name} 作用于不存在的表 ${m[3]}`);
          continue;
        }
        t.indexes = t.indexes.filter((x) => x.name !== idx.name);
        t.indexes.push(idx);
        indexOwner.set(idx.name, t.name);
        const existing = t.alters.find((a) => a.file === rel && a.start === stmt.start);
        if (!existing) t.alters.push({ file: rel, start: stmt.start, end: stmt.end, summary: `+索引 ${idx.name}` });
        continue;
      }
      // DROP INDEX
      m = /^DROP INDEX (?:IF EXISTS )?(\w+)/i.exec(head);
      if (m) {
        const owner = indexOwner.get(m[1]);
        if (owner) {
          const t = tables.get(owner);
          t.indexes = t.indexes.filter((x) => x.name !== m[1]);
          t.alters.push({ file: rel, start: stmt.start, end: stmt.end, summary: `-索引 ${m[1]}` });
        }
        continue;
      }
      // 其余（INSERT / UPDATE / CREATE EXTENSION / COMMIT / BEGIN）不影响表结构
    }
  }
  return { tables, files };
}

// ---------- 输出 ----------
function constraintCell(t, c) {
  const parts = [];
  if (t.pk.includes(c.name)) parts.push("主键");
  if (c.notNull) parts.push("非空");
  if (c.uniqueName !== null && c.uniqueName !== undefined) parts.push(c.uniqueName ? `唯一（\`${c.uniqueName}\`）` : "唯一");
  if (t.uniques.some((u) => u.cols.length === 1 && u.cols[0] === c.name)) parts.push("唯一");
  if (c.default !== null) parts.push(`默认 \`${c.default}\``);
  const fk = t.fks.find((f) => f.col === c.name);
  if (fk) parts.push(`外键 → \`${fk.refTable}.${fk.refCol}\`（ON DELETE ${fk.onDelete}）`);
  if (c.check) parts.push(`检查 \`${c.check}\``);
  return parts.join("；");
}

emit({
  project: "game-nakama",
  title: "Nakama",
  commentHeader: "说明",
  usage: `源码根目录须是 heroiclabs/nakama 在 commit ${BASELINE} 上的源码，含 ${MIGRATE_DIR}/（GitHub tarball 快照即可）。`,
  intro: `表由 \`${MIGRATE_DIR}/\` 下 20 个 sql-migrate 迁移文件累积而成（仅 PostgreSQL 方言），本文件按迁移顺序只应用每个文件的 \`-- +migrate Up\` 段得到最终结构，再逐列照录，由 \`scripts/extract/game-nakama.mjs\` 从源码提取，不做概括。`,
  legend: [
    "**列顺序**：建表语句里的声明顺序，迁移里 `ADD COLUMN` 的列追加在后面；`DROP COLUMN` 过的列不再出现。",
    "**类型**：照录迁移文件写法，如 `UUID`、`TIMESTAMPTZ`、`JSONB`、`BYTEA`、`SMALLINT`、`VARCHAR(128)`。",
    "**约束与默认值**：照录列内联与表级子句——`NOT NULL`、`DEFAULT`、`CHECK`、`UNIQUE`（含约束名）、`PRIMARY KEY`、`FOREIGN KEY ... ON DELETE`；`DEFAULT NULL` 等价于可空无默认，不重复标注。",
    "**索引**：这一格是 `CREATE INDEX` 建的二级索引；复合、DESC 排序、GIN 在表后「索引明细」展开。Nakama 没有用 `CREATE UNIQUE INDEX`，唯一性都来自 UNIQUE 约束。",
    "**说明**：建表语句行内的 `--` SQL 注释，照录原文（Postgres 迁移里没有列 COMMENT）。",
    "迁移史里的 `purchase_receipt`（收据去重表，建表见 `20201005180855-console.sql:32`）在 `20210416090601-purchase.sql:18` 的 Up 段被 `purchase` 取代，最终 schema 无此表，本文件不收录。",
  ],
  source: `heroiclabs/nakama（Apache-2.0）commit \`${BASELINE}\` 的 \`${MIGRATE_DIR}/\`（20 个迁移文件）：各表的「来源」行给出建表语句的行号范围，表头说明用「路径:行号」列出之后改过它的迁移。`,
  SECTION_SLUGS,
  extract: ({ sections, repoRoot, problems }) => {
    const { tables } = applyMigrations(repoRoot, problems);
    const mapTables = sections.flatMap((s) => s.tables);
    for (const table of mapTables) if (!tables.has(table)) problems.push(`全景里的 ${table} 在 ${MIGRATE_DIR}/ 的迁移里找不到 CREATE TABLE（或已被后续迁移 DROP）`);
    for (const [name] of tables) if (!mapTables.includes(name)) problems.push(`${MIGRATE_DIR}/ 里最终存在表 ${name}，但不在全景里（如是真实缺漏，请人工确认全景口径）`);
    if (problems.length) return new Map();

    const out = new Map();
    for (const s of sections) {
      const defs = s.tables.map((name) => {
        const t = tables.get(name);
        const alters = t.alters.map((a) => `\`${a.file}:${a.start}-${a.end}\`（${a.summary}）`);
        return {
          table: t.name,
          source: { file: t.file, start: t.start, end: t.end },
          label: "sql-migrate 建表段",
          note: `${alters.length ? `后续修改：${alters.join("、")}。` : ""}`,
          columns: t.columns.map((c) => {
            const idx = t.indexes.filter((x) => x.cols.split(/[(),\s]+/).includes(c.name));
            return {
              name: c.name,
              type: c.type,
              constraint: constraintCell(t, c),
              index: idx.map((x) => `\`${x.name}\`${x.cols.split(",").length > 1 ? "（复合）" : ""}`).join(" "),
              comment: c.comment || "",
            };
          }),
          indexNotes: [
            ...t.uniques.filter((u) => u.cols.length > 1).map((u) => `${u.name ? `\`${u.name}\`` : "未命名唯一约束"}：列 ${u.cols.map((x) => `\`${x}\``).join("、")}。`),
            ...t.indexes
              .filter((x) => x.cols.split(",").length > 1 || x.using)
              .map((x) => `\`${x.name}\`${x.using ? `（${x.using}）` : ""}：列 ${x.cols.split(",").map((p) => `\`${p.trim()}\``).join("、")}。`),
          ],
        };
      });
      out.set(s.title, defs);
    }
    return out;
  },
  // 交叉校验：Go 服务代码里的 INSERT INTO <表> (列清单) 是独立于迁移的另一条线索
  crossCheck: (bySection) => {
    const goRoots = ["server", "console", "iap"];
    const inserts = new Map(); // 表名 → 出现过的列集合
    const scan = (dir) => {
      let entries;
      try {
        entries = readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries) {
        const full = join(dir, e.name);
        if (e.isDirectory()) scan(full);
        else if (e.name.endsWith(".go")) {
          const text = readFileSync(full, "utf8");
          for (const m of text.matchAll(/INSERT\s+INTO\s+(\w+)\s*\(([^)]+)\)/g)) {
            const pieces = m[2].split(",").map((c) => c.trim().replace(/^"(.*)"$/, "$1"));
            // 拼接出来的动态 SQL（列清单里混着 Go 代码）整条跳过
            if (!pieces.every((c) => /^[a-zA-Z_]\w*$/.test(c))) continue;
            const cols = inserts.get(m[1]) ?? new Set();
            for (const c of pieces) cols.add(c);
            inserts.set(m[1], cols);
          }
        }
      }
    };
    for (const r of goRoots) scan(join(process.argv[2], r));
    const msgs = [];
    const unknown = [];
    let tablesChecked = 0;
    let colsChecked = 0;
    for (const [, defs] of bySection) {
      for (const d of defs) {
        const used = inserts.get(d.table);
        if (!used || !used.size) continue;
        tablesChecked++;
        const names = new Set(d.columns.map((c) => c.name));
        for (const name of used) {
          if (!names.has(name)) unknown.push(`${d.table}：Go INSERT 里出现列 ${name}，最终结构里没有`);
        }
        for (const c of d.columns) if (used.has(c.name)) colsChecked++;
      }
    }
    msgs.unshift(`列名 × Go INSERT 列清单（server/ console/ iap/）：覆盖 ${tablesChecked} 张表的 ${colsChecked} 列，INSERT 里出现但最终结构没有的列 ${unknown.length} 个`);
    msgs.push(...unknown.map((m) => `  ${m}`));
    return msgs;
  },
});
