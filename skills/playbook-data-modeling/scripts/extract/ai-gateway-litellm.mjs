#!/usr/bin/env node
// 从 litellm 的源码里提取每张表的原始字段，写成建模库的「表结构」文件。
// 用法：
//   node skills/playbook-data-modeling/scripts/extract/ai-gateway-litellm.mjs <源码根目录>
// 源码根目录是 BerriAI/litellm 在卡片声明的 commit 8a9378c 上的快照根，至少要包含
//   litellm/proxy/schema.prisma、litellm/proxy-extras/litellm_proxy_extras/migrations/、
//   litellm/rust/crates/spend-clickhouse/migrations/（GitHub tarball 导出的目录即可）。
// 输出写到 references/detail/ai-gateway-litellm/schema/，一个子域一个文件，子域划分取自全景。
// 这个仓库的控制面表全部由 Prisma schema 声明、迁移 SQL 落库，所以「原始字段」就是 schema.prisma 的
// model 字段。口径（全部经迁移账本 litellm/proxy-extras/litellm_proxy_extras/migrations/ 的 SQL 核对）：
//   - 表名 = Prisma model 名；唯一的 @@map（LiteLLM_ClaudeCodePluginTable，schema.prisma:1966）映射到同名。
//     迁移 20250326162113_baseline/migration.sql:2 起以 CREATE TABLE "LiteLLM_BudgetTable" 等证实混合大小写表名。
//   - 列名 = 字段名，@map("…") 覆盖（只有 created_at / updated_at / deleted_at 等）；@ignore 字段 Prisma 不建列，
//     实际列由手写迁移补建（lens_self_opted_out 等，20261203170000_add_lens_user_privacy/migration.sql:4-5）。
//   - @client.VarChar(n) / @client.Timestamptz(3) 在这个仓库同样生效为 VARCHAR(n) / TIMESTAMPTZ(3)
//     （20261109013000_add_alerts/migration.sql:5）。
//   - 索引 / 唯一约束的默认名 <表>_<列…>_idx / <表>_<列…>_key、外键 <表>_<列>_fkey 与删除/更新动作，
//     全部以迁移回放得到的名字为准（迁移 SQL 是 Prisma 引擎产物，即规则本身）。
//   - 部分索引 schema 表达不了，只存在于迁移（LiteLLM_ShadowEvalJob 的一次活跃任务唯一索引）。
// 数据库现状：125 个 Prisma model 与迁移回放的最终表一一对应（LiteLLM_Accounting* 已被迁移删除，
// LiteLLM_Engine* 已更名 LiteLLM_Lens*）；另有 ClickHouse spend_logs 一张，建表与 ALTER 在
// litellm/rust/crates/spend-clickhouse/migrations/。读全景、校验覆盖、写文件由 _shared.mjs 负责。
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { emit, esc } from "./_shared.mjs";

const SCHEMA_FILE = "litellm/proxy/schema.prisma";
const MIG_DIR = "litellm/proxy-extras/litellm_proxy_extras/migrations";
const CH_DIR = "litellm/rust/crates/spend-clickhouse/migrations";

// 全景小节 → 文件名。有同名深读的小节与深读同名，其余起英文短横线名。
const SECTION_SLUGS = {
  "密钥与鉴权": "key-auth",
  "组织、团队与客户层级": "org-team",
  "预算与限额": "budget-spend",
  "流水与聚合": "spend-and-aggregates",
  "模型与凭据": "models-and-credentials",
  "MCP 与工具": "mcp-and-tools",
  "策略与护栏": "policies-and-guardrails",
  "Agent 与身份": "agents-and-identity",
  "文件与向量存储": "files-and-vector-stores",
  "会话与工作流交互": "sessions-and-workflows",
  "路由与评估": "routing-and-evals",
  "插件与技能市场": "plugins-and-marketplace",
  "可观测（Lens 与遥测）": "lens-and-telemetry",
  "平台运维与配置": "platform-ops",
};

// ---------- 文本工具 ----------
// 去掉行尾 // 注释；引号里的 // 不是注释（本 schema 的默认值里没有，为稳妥仍区分引号）
function stripLineComment(line) {
  let inS = false;
  let inD = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === "'" && !inD) inS = !inS;
    else if (c === '"' && !inS) inD = !inD;
    else if (c === "/" && line[i + 1] === "/" && !inS && !inD) return line.slice(0, i);
  }
  return line;
}

function parenDepthDelta(text) {
  let depth = 0;
  let inS = false;
  let inD = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "'" && !inD) inS = !inS;
    else if (c === '"' && !inS) inD = !inD;
    else if (!inS && !inD) {
      if (c === "(") depth++;
      else if (c === ")") depth--;
    }
  }
  return depth;
}

// 按引号外的顶层逗号切分（SQL 的 DEFAULT '{}'/ARRAY[]、Prisma 的 [a, b] 都不拆散）
function splitTop(text, sep = ",") {
  const parts = [];
  let depth = 0;
  let inS = false;
  let inD = false;
  let cur = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "'" && !inD) inS = !inS;
    else if (c === '"' && !inS) inD = !inD;
    else if (!inS && !inD) {
      if (c === "(" || c === "[" || c === "{") depth++;
      else if (c === ")" || c === "]" || c === "}") depth--;
      else if (c === sep && depth === 0) {
        parts.push(cur.trim());
        cur = "";
        continue;
      }
    }
    cur += c;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

// 解析一行字段/块属性上的 @属性；@default ("")（等号前有空格）与 @client.VarChar(64)（点号）都认
function parseAttrs(text) {
  const attrs = [];
  let i = 0;
  while (i < text.length) {
    if (text[i] !== "@") {
      i++;
      continue;
    }
    const m = /^@([A-Za-z][A-Za-z0-9_.]*)/.exec(text.slice(i));
    if (!m) {
      i++;
      continue;
    }
    let j = i + m[0].length;
    let args = null;
    while (j < text.length && text[j] === " ") j++;
    if (text[j] === "(") {
      const start = j;
      let depth = 0;
      let inS = false;
      let inD = false;
      for (; j < text.length; j++) {
        const c = text[j];
        if (c === "'" && !inD) inS = !inS;
        else if (c === '"' && !inS) inD = !inD;
        else if (!inS && !inD) {
          if (c === "(") depth++;
          else if (c === ")" && --depth === 0) {
            j++;
            break;
          }
        }
      }
      args = text.slice(start + 1, j - 1);
    }
    attrs.push({ name: m[1].replace(/^client\./, "client."), args, raw: text.slice(i, j) });
    i = j;
  }
  return attrs;
}

const attrOf = (attrs, name) => attrs.find((a) => a.name === name);
const argOf = (attrs, name) => attrOf(attrs, name)?.args ?? null;

// @@index / @@unique 的列参数：`[a, b(sort: Desc)]` → [{ name, sort }]；后面的 `type: Gin`、`map: "…"` 不属于列
function parseFieldList(listArg) {
  const inner = /\[([^\]]*)\]/.exec(listArg ?? "")?.[1] ?? "";
  return splitTop(inner).map((item) => {
    const m = /^([A-Za-z_][A-Za-z0-9_]*)(?:\(\s*sort:\s*(Asc|Desc)\s*\))?$/.exec(item.trim());
    return m ? { name: m[1], sort: m[2] ?? null } : { name: item.trim(), sort: null };
  });
}

const mapNameOf = (attrs) => {
  const m = /map:\s*"([^"]+)"/.exec(argOf(attrs, "unique") ?? argOf(attrs, "index") ?? "");
  return m ? m[1] : null;
};

// ---------- Prisma schema 解析 ----------
// 返回 models: Map<model 名, { name, start, end, fields: [], blockAttrs }> 与 enums。
// 字段行的属性可以跨行（本 schema 没有，括号不平衡时向后拼行兜底）。
function parsePrismaSchema(src) {
  const lines = src.split("\n");
  const models = new Map();
  const enums = new Map();
  let cur = null; // { kind: 'model'|'enum', name, start }
  let curFields = null;
  let curMembers = null;
  let pending = ""; // 括号未闭合的半行
  let pendingLine = 0;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (!cur) {
      const m = /^model\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{/.exec(raw);
      if (m) {
        cur = { kind: "model", name: m[1], start: i + 1 };
        curFields = [];
        continue;
      }
      const e = /^enum\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{/.exec(raw);
      if (e) {
        cur = { kind: "enum", name: e[1], start: i + 1 };
        curMembers = [];
        continue;
      }
      continue;
    }
    if (/^\s*\}\s*(\/\/.*)?$/.test(raw)) {
      if (cur.kind === "model") models.set(cur.name, { name: cur.name, start: cur.start, end: i + 1, fields: curFields });
      else enums.set(cur.name, { name: cur.name, start: cur.start, end: i + 1, members: curMembers });
      cur = null;
      pending = "";
      continue;
    }
    const stripped = stripLineComment(raw).trim();
    if (!stripped || stripped.startsWith("//")) continue;
    const text = pending ? `${pending} ${stripped}` : stripped;
    if (cur.kind === "enum") {
      curMembers.push(stripped);
      continue;
    }
    if (parenDepthDelta(text) > 0) {
      if (!pending) pendingLine = i + 1;
      pending = text;
      continue;
    }
    pending = "";
    if (stripped.startsWith("@@")) curFields.push({ blockAttr: true, line: pendingLine || i + 1, attrs: parseAttrs(stripped) });
    else curFields.push(parseFieldLine(stripped, i + 1));
  }
  return { models, enums };
}

// `api_key String  @default ("") // 注释` → { name, type, optional, list, line, attrs }
// 第二个词是类型（String[]、DateTime?、JobStatus），其余全是属性串，交给 parseAttrs
function parseFieldLine(line, lineNo) {
  const m = /^([A-Za-z_][A-Za-z0-9_]*)\s+([^@\s]+)(?:\s+(.*))?$/.exec(line);
  if (!m) throw new Error(`字段行解析失败（schema.prisma:${lineNo}）：${line}`);
  let typeText = m[2];
  let optional = false;
  let list = false;
  for (let guard = 0; guard < 4; guard++) {
    if (typeText.endsWith("?")) {
      optional = true;
      typeText = typeText.slice(0, -1);
    } else if (typeText.endsWith("[]")) {
      list = true;
      typeText = typeText.slice(0, -2);
    } else break;
  }
  return { name: m[1], type: typeText, optional, list, line: lineNo, attrs: parseAttrs(m[3] ?? "") };
}

// ---------- 迁移回放（独立线索） ----------
// 迁移 SQL 是 Prisma 引擎按 schema 生成的产物（少量手写），按目录名（时间戳前缀）顺序回放到最终态，
// 用于：给声明索引取真实名字、核对列名/可空性、核对每个外键的删除/更新动作、找出仅存在于迁移的对象。
function replayMigrations(dir) {
  const tables = new Map(); // 表 → { columns, pkey, uniques, indexes, fks, checks }
  const indexByName = new Map();
  const unparsed = [];
  const ensure = (t) => {
    if (!tables.has(t)) tables.set(t, { columns: [], pkey: null, uniques: [], indexes: [], fks: [], checks: [] });
    return tables.get(t);
  };
  const colsFrom = (body) => splitTop(body).map((item) => (/^"([^"]+)"/.exec(item.trim())?.[1] ?? item.trim().split(/\s+/)[0].replace(/"/g, "")));
  const actions = /ON DELETE (RESTRICT|CASCADE|SET NULL|NO ACTION)|ON UPDATE (RESTRICT|CASCADE|SET NULL|NO ACTION)/g;

  function parseConstraint(name, text, t, ref) {
    let m = /^PRIMARY KEY\s*\(([^)]*)\)/.exec(text);
    if (m) {
      t.pkey = { name, cols: colsFrom(m[1]), ref };
      return true;
    }
    m = /^UNIQUE\s*\(([^)]*)\)/.exec(text);
    if (m) {
      t.uniques.push({ name, cols: colsFrom(m[1]), ref });
      return true;
    }
    m = /^FOREIGN KEY\s*\(([^)]*)\)\s*REFERENCES\s+"([^"]+)"\s*\(([^)]*)\)(.*)$/.exec(text);
    if (m) {
      const acts = {};
      for (const a of m[4].matchAll(actions)) acts[a[1] ? "onDelete" : "onUpdate"] = a[1] ?? a[2];
      t.fks.push({ name, cols: colsFrom(m[1]), refTable: m[2], refCols: colsFrom(m[3]), onDelete: acts.onDelete ?? "NO ACTION", onUpdate: acts.onUpdate ?? "NO ACTION", ref });
      return true;
    }
    if (/^CHECK/.test(text)) {
      t.checks.push({ name, expr: text, ref });
      return true;
    }
    return false;
  }

  function parseColumnDef(name, text, t, ref) {
    const m = /^(?:"([^"]+)"|((?:BIG|SMALL)?SERIAL|[A-Za-z_][A-Za-z0-9_]*(?:\s+(?:PRECISION|TIME ZONE|VARYING|KEY))?(?:\([^)]*\))?(?:\[\])?))\s*(.*)$/.exec(text);
    const type = m?.[1] ? `"${m[1]}"` : m?.[2] ?? "?";
    let rest = m?.[3] ?? text;
    const col = { name, type, notNull: false, default: null };
    let dm = /(?:^|\s)DEFAULT\s+("(?:[^"]*)"|'[^']*'|\([^)]*\)|ARRAY\[[^\]]*\]::[A-Za-z\[\]]+|nextval\('[^']*'\)|[A-Za-z_][A-Za-z0-9_:.]*)/.exec(rest);
    if (dm) col.default = dm[1];
    if (/(?:^|\s)NOT NULL/.test(rest) || /SERIAL$/.test(type) || /(?:^|\s)PRIMARY KEY/.test(rest)) col.notNull = true;
    if (/(?:^|\s)PRIMARY KEY/.test(rest)) t.pkey = { name: null, cols: [name], ref };
    if (/(?:^|\s)UNIQUE/.test(rest)) t.uniques.push({ name: null, cols: [name], ref });
    const fm = /REFERENCES\s+"([^"]+)"\s*\(([^)]*)\)(.*)$/.exec(rest);
    if (fm) {
      const acts = {};
      for (const a of fm[3].matchAll(actions)) acts[a[1] ? "onDelete" : "onUpdate"] = a[1] ?? a[2];
      t.fks.push({ name: `${name}_fkey`, cols: [name], refTable: fm[1], refCols: colsFrom(fm[2]), onDelete: acts.onDelete ?? "NO ACTION", onUpdate: acts.onUpdate ?? "NO ACTION", ref });
    }
    const at = t.columns.findIndex((c) => c.name === name);
    if (at !== -1) t.columns[at] = col;
    else t.columns.push(col);
  }

  function renameTable(oldName, newName) {
    const t = tables.get(oldName);
    if (!t) return;
    tables.delete(oldName);
    tables.set(newName, t);
    for (const [n, idx] of indexByName) if (idx.table === oldName) idx.table = newName;
  }

  function applyStatement(stmt, ref) {
    const s = stmt.replace(/;\s*$/, "").trim();
    if (!s || (/^(SET|SHOW|BEGIN|COMMIT|DO|CREATE EXTENSION|CREATE SEQUENCE|ALTER SEQUENCE|DROP SEQUENCE|CREATE TYPE|ALTER TYPE|DROP TYPE|CREATE TRIGGER|DROP TRIGGER|CREATE FUNCTION|GRANT|REVOKE|INSERT INTO|UPDATE|DELETE FROM|SELECT|ANALYZE|VACUUM|REINDEX|LOCK|COMMENT ON|CREATE OR REPLACE VIEW|DROP VIEW|REFRESH MATERIALIZED VIEW|CREATE|ALTER TABLE .* REPLICA)\b/i.test(s) && !/^(CREATE TABLE|CREATE UNIQUE INDEX|CREATE INDEX)\b/i.test(s))) return;
    let m = /^CREATE TABLE (?:IF NOT EXISTS )?"([^"]+)"\s*\(/.exec(s);
    if (m) {
      const t = ensure(m[1]);
      const start = s.indexOf("(", m[0].length - 1);
      let depth = 0;
      let end = -1;
      for (let i = start; i < s.length; i++) {
        if (s[i] === "(") depth++;
        else if (s[i] === ")" && --depth === 0) {
          end = i;
          break;
        }
      }
      for (const item of splitTop(s.slice(start + 1, end))) {
        const c = /^CONSTRAINT\s+"([^"]+)"\s+(.*)$/.exec(item);
        if (c) {
          if (!parseConstraint(c[1], c[2], t, ref)) unparsed.push(`${ref}: ${item.slice(0, 60)}`);
        } else if (!parseConstraint(null, item, t, ref)) {
          const col = /^(?:"([^"]+)"|([A-Za-z_][A-Za-z0-9_]*))\s+(.*)$/.exec(item);
          if (col) parseColumnDef(col[1] ?? col[2], col[3], t, ref);
          else unparsed.push(`${ref}: ${item.slice(0, 60)}`);
        }
      }
      return;
    }
    m = /^ALTER TABLE (?:ONLY\s+)?(?:IF EXISTS\s+)?"([^"]+)"\s+(.*)$/.exec(s);
    if (m && tables.has(m[1])) {
      const t = ensure(m[1]);
      for (const act of splitTop(m[2])) {
        let a = /^ADD COLUMN (?:IF NOT EXISTS )?(.*)$/.exec(act);
        if (a) {
          const col = /^(?:"([^"]+)"|([A-Za-z_][A-Za-z0-9_]*))\s+(.*)$/.exec(a[1].trim());
          if (col) parseColumnDef(col[1] ?? col[2], col[3], t, ref);
          else unparsed.push(`${ref}: ${act.slice(0, 60)}`);
          continue;
        }
        a = /^ADD CONSTRAINT "([^"]+)"\s+(.*)$/.exec(act);
        if (a) {
          if (!parseConstraint(a[1], a[2], t, ref)) unparsed.push(`${ref}: ${act.slice(0, 60)}`);
          continue;
        }
        a = /^DROP COLUMN (?:IF EXISTS )?"([^"]+)"/.exec(act);
        if (a) {
          t.columns = t.columns.filter((c) => c.name !== a[1]);
          continue;
        }
        a = /^ALTER COLUMN "([^"]+)"\s+(.*)$/.exec(act);
        if (a) {
          const col = t.columns.find((c) => c.name === a[1]);
          if (!col) continue;
          if (/^SET NOT NULL/.test(a[2])) col.notNull = true;
          if (/^DROP NOT NULL/.test(a[2])) col.notNull = false;
          const d = /^SET DEFAULT\s+(.*)$/.exec(a[2]);
          if (d) col.default = d[1];
          if (/^DROP DEFAULT/.test(a[2])) col.default = null;
          const ty = /^(?:SET DATA )?TYPE\s+("([^"]+)"|[A-Za-z_][A-Za-z0-9_ ]*?(?:\([^)]*\))?(?:\[\])?)(?:\s+USING .*)?$/.exec(a[2]);
          if (ty) col.type = ty[2] ? `"${ty[2]}"` : ty[1];
          continue;
        }
        a = /^RENAME COLUMN "([^"]+)"\s+TO\s+"([^"]+)"/.exec(act);
        if (a) {
          const oldName = a[1];
          const newName = a[2];
          const col = t.columns.find((c) => c.name === oldName);
          if (col) col.name = newName;
          // 约束与索引跟着列改名，否则回放的最终态对不上 schema
          const swap = (c) => (c === oldName ? newName : c);
          for (const u of t.uniques) u.cols = u.cols.map(swap);
          for (const k of t.fks) k.cols = k.cols.map(swap);
          for (const x of t.indexes) x.cols = x.cols.map(swap);
          if (t.pkey) t.pkey.cols = t.pkey.cols.map(swap);
          continue;
        }
        a = /^RENAME TO "([^"]+)"/.exec(act);
        if (a) {
          renameTable(m[1], a[1]);
          break;
        }
        a = /^RENAME CONSTRAINT "([^"]+)"\s+TO\s+"([^"]+)"/.exec(act);
        if (a) {
          for (const u of t.uniques) if (u.name === a[1]) u.name = a[2];
          for (const f of t.fks) if (f.name === a[1]) f.name = a[2];
          if (t.pkey?.name === a[1]) t.pkey.name = a[2];
          continue;
        }
        a = /^DROP CONSTRAINT (?:IF EXISTS )?"([^"]+)"/.exec(act);
        if (a) {
          t.uniques = t.uniques.filter((u) => u.name !== a[1]);
          t.fks = t.fks.filter((f) => f.name !== a[1]);
          if (t.pkey?.name === a[1]) t.pkey = null;
          continue;
        }
        if (/^(OWNER|ENABLE|DISABLE|ALTER|SET|REPLICA)/.test(act)) continue;
        unparsed.push(`${ref}: ${act.slice(0, 60)}`);
      }
      return;
    }
    m = /^CREATE (UNIQUE )?INDEX (?:CONCURRENTLY\s+)?(?:IF NOT EXISTS )?"([^"]+)"\s+ON\s+(?:ONLY\s+)?([^(]+?)\s*(USING\s+\S+\s*)?\(/.exec(s);
    if (m) {
      const table = /^"?([A-Za-z0-9_]+)"?$/.exec(m[3].trim())?.[1] ?? m[3].trim();
      const start = s.indexOf("(", m[0].length - 1);
      let depth = 0;
      let end = -1;
      for (let i = start; i < s.length; i++) {
        if (s[i] === "(") depth++;
        else if (s[i] === ")" && --depth === 0) {
          end = i;
          break;
        }
      }
      const where = /^\s*WHERE\s+(.*)$/.exec(s.slice(end + 1));
      const rawCols = splitTop(s.slice(start + 1, end)).map((x) => x.trim());
      const idx = { name: m[2], table, cols: colsFrom(s.slice(start + 1, end)), rawCols, unique: Boolean(m[1]), where: where ? where[1].trim() : null, method: m[4]?.replace(/USING\s+/i, "").trim() ?? null, ref };
      indexByName.set(idx.name, idx);
      ensure(table).indexes.push(idx);
      return;
    }
    m = /^DROP INDEX (?:CONCURRENTLY\s+)?(?:IF EXISTS )?"([^"]+)"/.exec(s);
    if (m) {
      const idx = indexByName.get(m[1]);
      if (idx) {
        const t = tables.get(idx.table);
        if (t) t.indexes = t.indexes.filter((x) => x !== idx);
        indexByName.delete(m[1]);
      }
      return;
    }
    m = /^ALTER INDEX (?:IF EXISTS )?"([^"]+)"\s+RENAME TO "([^"]+)"/.exec(s);
    if (m) {
      const idx = indexByName.get(m[1]);
      if (idx) {
        indexByName.delete(m[1]);
        idx.name = m[2];
        indexByName.set(m[2], idx);
        const t = tables.get(idx.table);
        const at = t?.indexes.findIndex((x) => x === idx);
        if (t && at !== -1) t.indexes[at] = idx;
      }
      return;
    }
    m = /^DROP TABLE (?:IF EXISTS )?"([^"]+)"/.exec(s);
    if (m) {
      const t = tables.get(m[1]);
      if (t) for (const idx of t.indexes) indexByName.delete(idx.name);
      tables.delete(m[1]);
      return;
    }
    unparsed.push(`${ref}: ${s.slice(0, 60)}`);
  }

  for (const entry of readdirSync(dir).sort()) {
    let src;
    try {
      src = readFileSync(join(dir, entry, "migration.sql"), "utf8");
    } catch {
      continue;
    }
    const lines = src.split("\n");
    let stmt = "";
    let stmtLine = 0;
    let stmtSpan = 1; // 语句拼了几行，来源写成 起行-末行
    let inDo = false;
    let inBlockComment = false;
    const flush = () => {
      if (stmt.trim()) applyStatement(stmt, `${entry}/migration.sql:${stmtLine}-${stmtLine + stmtSpan - 1}`);
      stmt = "";
      stmtSpan = 1;
    };
    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i].trim();
      if (inBlockComment) {
        if (trimmed.includes("*/")) inBlockComment = false;
        continue;
      }
      if (!trimmed || trimmed.startsWith("--")) continue;
      if (trimmed.startsWith("/*")) {
        if (!trimmed.includes("*/")) inBlockComment = true;
        continue;
      }
      if (inDo) {
        if (/^END\s*\$\$/.test(trimmed)) {
          inDo = false;
          continue;
        }
        if (!stmt) {
          if (!/^(ALTER|CREATE|DROP|RENAME|INSERT|UPDATE|DELETE|COMMENT|GRANT|SET)\b/i.test(trimmed)) continue;
          stmt = trimmed;
          stmtLine = i + 1;
          stmtSpan = 1;
        } else {
          stmt += ` ${trimmed}`;
          stmtSpan++;
        }
        if (/;\s*$/.test(trimmed)) flush();
        continue;
      }
      if (/^DO\s*\$\$/i.test(trimmed)) {
        inDo = true;
        continue;
      }
      if (!stmt) {
        stmt = trimmed;
        stmtLine = i + 1;
        stmtSpan = 1;
      } else {
        stmt += ` ${trimmed}`;
        stmtSpan++;
      }
      // $$ 是函数体的美元引号：奇数个说明还在 CREATE FUNCTION … $$ … $$ 里，';' 不能当语句结尾
      const dollars = (stmt.match(/\$\$/g) ?? []).length;
      if (/;\s*$/.test(trimmed) && dollars % 2 === 0) flush();
    }
    flush();
  }
  return { tables, indexByName, unparsed };
}

// ---------- 迁移回放的行号来源 ----------
// replayMigrations 在创建每个对象（索引、唯一约束、外键、CHECK）时直接挂上 .ref = `迁移目录/migration.sql:起行`，
// 供「仅迁移才有的索引 / CHECK」在索引明细里引用。

// ---------- ClickHouse spend_logs ----------
// 建表在 0006，后续 0007（TTL）/0014（spend 改 Nullable）/0015、0016（ADD COLUMN … AFTER response_id）改列，
// 列顺序按迁移最终态。
function parseClickHouse(dir) {
  const file = (f) => join(dir, f);
  const base = readFileSync(file("0006_spend_logs.sql"), "utf8").split("\n");
  const columns = [];
  const indexes = [];
  for (const raw of base) {
    const line = raw.trim().replace(/,$/, "").trim();
    if (!line || line.startsWith("(") || line.startsWith("CREATE") || line.startsWith("ENGINE") || line.startsWith("PARTITION") || line.startsWith("ORDER BY") || line.startsWith("SETTINGS")) continue;
    if (/^\)$/.test(line)) break;
    if (/^INDEX\s/.test(line)) {
      const m = /^INDEX\s+(\S+)\s+(\S+)\s+TYPE\s+(\S+)/.exec(line);
      if (m) indexes.push({ name: m[1], col: m[2].replace(/,$/, ""), type: m[3] });
      continue;
    }
    const m = /^([A-Za-z_][A-Za-z0-9_]*)\s+(.*)$/.exec(line);
    if (!m) continue;
    const col = { name: m[1], type: m[2], default: null };
    const dm = /\s+DEFAULT\s+(.+)$/.exec(col.type);
    if (dm) {
      col.default = dm[1];
      col.type = col.type.slice(0, col.type.length - dm[0].length).trim();
    }
    columns.push(col);
  }
  for (const [f, re] of [
    ["0015_spend_gateway_call_id.sql", /ADD COLUMN IF NOT EXISTS (\S+) (\S+) DEFAULT ('') AFTER (\S+)/],
    ["0016_spend_provider_request_id.sql", /ADD COLUMN IF NOT EXISTS (\S+) (\S+) DEFAULT ('') AFTER (\S+)/],
  ]) {
    const m = re.exec(readFileSync(file(f), "utf8"));
    if (!m) continue;
    // AFTER 目标在行尾带逗号，要去掉再定位
    const after = m[4].replace(/,$/, "");
    const at = columns.findIndex((c) => c.name === after);
    columns.splice(at + 1, 0, { name: m[1], type: m[2], default: m[3] });
    const im = /ADD INDEX IF NOT EXISTS (\S+) (\S+)\s+TYPE\s+(\S+)/g;
    let hit;
    const text = readFileSync(file(f), "utf8");
    while ((hit = im.exec(text))) indexes.push({ name: hit[1], col: hit[2], type: hit[3] });
  }
  const spendLine = readFileSync(file("0014_spend_unknown_cost.sql"), "utf8");
  const sm = /MODIFY COLUMN (\S+) (Nullable\(\S+\)) DEFAULT (NULL)/.exec(spendLine);
  if (sm) {
    const c = columns.find((c) => c.name === sm[1]);
    if (c) {
      c.type = sm[2];
      c.default = sm[3];
    }
  }
  return {
    columns,
    indexes,
    engine: "ReplacingMergeTree(end_time)",
    partition: "toYYYYMM(start_time)",
    orderBy: "(team_id, start_time, request_id)",
  };
}

// ---------- Prisma model → 表定义 ----------
const sameCols = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

function buildPgDefs(models, replay, runtimeIdx) {
  const problems = [];
  const checks = { tableCount: 0, colCount: 0, colDiffs: [], nullDiffs: [], listCols: 0, idxTotal: 0, idxFromReplay: 0, idxRuntime: 0, idxMissing: [], fkTotal: 0, fkDiffs: [], extraIdx: [], runtimeSeen: new Set(), runtimeExtra: [], unparsedCount: replay.unparsed.length, unparsedSample: replay.unparsed.slice(0, 10) };
  const out = new Map();
  const tableOf = new Map();

  for (const model of models.values()) {
    const mapAttr = model.fields.find((f) => f.blockAttr && attrOf(f.attrs, "map"));
    const tableName = mapAttr ? /"([^"]+)"/.exec(argOf(mapAttr.attrs, "map"))?.[1] : model.name;
    tableOf.set(model.name, tableName);
    const t = replay.tables.get(tableName);
    if (!t) {
      problems.push(`模型 ${model.name}（表 ${tableName}）在迁移回放里找不到建表`);
      continue;
    }
    const fields = model.fields.filter((f) => !f.blockAttr);
    const relations = fields.filter((f) => models.has(f.type));
    const scalars = fields.filter((f) => !models.has(f.type));
    const colName = (f) => {
      const m = argOf(f.attrs, "map");
      return m ? /"([^"]*)"/.exec(m)?.[1] ?? m : f.name;
    };

    // 回放侧索引/唯一约束合并成待匹配名单（主键另列）
    const replayIdx = [
      ...t.indexes.map((i) => ({ name: i.name, cols: i.cols, rawCols: i.rawCols ?? [], unique: i.unique, where: i.where, method: i.method, ref: i.ref })),
      ...t.uniques.map((u) => ({ name: u.name, cols: u.cols, rawCols: [], unique: true, where: null, method: null, ref: u.ref })),
    ];
    const matchIdx = (cols, unique) => replayIdx.find((i) => i.unique === unique && sameCols(i.cols, cols) && !i.where);

    // 主键
    const idFields = scalars.filter((f) => attrOf(f.attrs, "id"));
    const idBlock = model.fields.find((f) => f.blockAttr && attrOf(f.attrs, "id"));
    let pkCols = null;
    if (idFields.length) pkCols = idFields.map(colName);
    else if (idBlock) pkCols = parseFieldList(argOf(idBlock.attrs, "id")).map((x) => {
      const f = scalars.find((s) => s.name === x.name);
      return f ? colName(f) : x.name;
    });
    const pkName = t.pkey?.name ?? `${tableName}_pkey`;

    // 声明索引（@unique 字段、@@unique、@@index）+ 迁移才有的索引
    const declared = [];
    for (const f of scalars) if (attrOf(f.attrs, "unique") && !attrOf(f.attrs, "id")) declared.push({ cols: [colName(f)], unique: true, map: null, sorts: [null], typeArg: null });
    for (const b of model.fields.filter((x) => x.blockAttr)) {
      const uArg = attrOf(b.attrs, "unique");
      const iArg = attrOf(b.attrs, "index");
      const arg = uArg ?? iArg;
      if (!arg) continue;
      const items = parseFieldList(arg.args);
      const map = /map:\s*"([^"]+)"/.exec(arg.args)?.[1] ?? null;
      const typeArg = /type:\s*([A-Za-z]+)/.exec(arg.args)?.[1] ?? null;
      declared.push({ cols: items.map((x) => {
        const f = scalars.find((s) => s.name === x.name);
        return f ? colName(f) : x.name;
      }), unique: Boolean(uArg), map, sorts: items.map((x) => x.sort), typeArg });
    }
    const resolved = new Map();
    for (const d of declared) {
      checks.idxTotal++;
      const hit = matchIdx(d.cols, d.unique);
      let name;
      let where = hit?.where ?? null;
      let method = hit?.method ?? (d.typeArg ? d.typeArg.toLowerCase() : null);
      let runtimeRef = null;
      if (d.map) name = d.map;
      else if (hit?.name) name = hit.name;
      else {
        // 迁移账本里没有：可能是运行时并发建的请求日志索引（名字与派生规则一致），也可能只有匿名约束
        const rt = d.unique ? null : runtimeIdx.find((x) => x.table === tableName && sameCols(x.cols, d.cols));
        if (rt) {
          name = rt.name;
          runtimeRef = rt.ref;
          if (rt.where && !where) where = rt.where;
          checks.idxRuntime++;
          checks.runtimeSeen.add(rt);
        } else {
          name = `${tableName}_${d.cols.join("_")}${d.unique ? "_key" : "_idx"}`;
          checks.idxMissing.push(`${tableName}(${d.cols.join(",")})${hit ? "〔迁移里是匿名约束〕" : ""}`);
        }
      }
      if (hit?.name) checks.idxFromReplay++;
      resolved.set(d, { name, where, method, runtimeRef });
    }
    const usedNames = new Set([...declared.map((d) => resolved.get(d).name), pkName]);
    for (const idx of replayIdx) {
      if (!idx.name || usedNames.has(idx.name)) continue;
      if (t.pkey && idx.name === t.pkey.name) continue;
      checks.extraIdx.push({ table: tableName, ...idx });
    }

    // 列定义
    const columns = scalars.map((f) => {
      checks.colCount++;
      const name = colName(f);
      const rc = t.columns.find((c) => c.name === name);
      if (!rc) checks.colDiffs.push(`${tableName}.${name}：迁移回放里没有这一列`);
      else {
        // PG 里 PRIMARY KEY 隐含 NOT NULL；Prisma 的标量列表列（String[]）即便 schema 必填，迁移也建成可空 TEXT[]（见 baseline:82）
        const rcNotNull = rc.notNull || Boolean(t.pkey?.cols?.includes(name));
        if (f.list && !rcNotNull) checks.listCols++;
        else if (rcNotNull === f.optional) checks.nullDiffs.push(`${tableName}.${name}：schema ${f.optional ? "可空" : "非空"} / 回放 ${rcNotNull ? "非空" : "可空"}`);
      }
      const parts = [];
      const isPk = pkCols?.includes(name);
      if (isPk) parts.push("主键");
      const dArg = argOf(f.attrs, "default");
      if (dArg === "autoincrement()") parts.push("自增");
      if (!f.optional) parts.push("非空");
      if (attrOf(f.attrs, "unique")) parts.push("唯一");
      if (dArg && dArg !== "autoincrement()") parts.push(`默认 \`${esc(dArg)}\``);
      if (attrOf(f.attrs, "updatedAt")) parts.push("自动记录更新时间");
      if (attrOf(f.attrs, "ignore")) parts.push("Prisma 不管（@ignore），列由手写迁移建");
      // 外键：优先取回放里的真实动作（注意 [^\]] 才是「非右括号」，[^]] 在 JS 里是「任意字符＋字面 ]」）
      const rel = relations.find((r) => new RegExp(`fields:\\s*\\[[^\\]]*\\b${f.name}\\b`).test(argOf(r.attrs, "relation") ?? ""));
      if (rel) {
        const rArg = argOf(rel.attrs, "relation");
        const fkCols = /fields:\s*\[([^\]]*)\]/.exec(rArg)[1].split(",").map((x) => colName(scalars.find((s) => s.name === x.trim()) ?? { name: x.trim() }));
        const refTable = rel.type;
        const refCols = /references:\s*\[([^\]]*)\]/.exec(rArg)[1].split(",").map((x) => x.trim());
        const fk = t.fks.find((x) => sameCols(x.cols, fkCols));
        const onDel = fk?.onDelete ?? (/onDelete:\s*(\w+)/.exec(rArg)?.[1] ?? (rel.optional ? "SET NULL" : "RESTRICT")).toUpperCase().replace("SETNULL", "SET NULL");
        const onUpd = fk?.onUpdate ?? (/onUpdate:\s*(\w+)/.exec(rArg)?.[1] ?? "CASCADE").toUpperCase();
        checks.fkTotal++;
        if (fk) {
          if (fk.refTable !== refTable || !sameCols(fk.refCols, refCols)) checks.fkDiffs.push(`${tableName}.${name}：引用 ${refTable}.${refCols.join(",")} / 回放 ${fk.refTable}.${fk.refCols.join(",")}`);
          else if (fk.onDelete !== onDel || (fk.onUpdate !== "NO ACTION" && fk.onUpdate !== onUpd)) checks.fkDiffs.push(`${tableName}.${name}：动作 schema ${onDel}/${onUpd} / 回放 ${fk.onDelete}/${fk.onUpdate}`);
        } else checks.fkDiffs.push(`${tableName}.${name}：回放里没有对应外键`);
        const refTableDb = fk?.refTable ?? refTable;
        const refColsDb = fk?.refCols ?? refCols;
        const act = onUpd === "CASCADE" || !fk ? `（删除 ${onDel}）` : `（删除 ${onDel}，更新 ${onUpd}）`;
        parts.push(`外键 → \`${esc(refTableDb)}.${esc(refColsDb.join("`, `"))}\`${act}`);
      }
      return {
        name,
        field: f.name,
        type: `${f.type}${f.list ? "[]" : ""}${f.optional ? "?" : ""}`,
        typeTag: f.attrs.find((a) => a.name.startsWith("client."))?.raw ?? "",
        constraint: parts.join("；"),
        index: "",
      };
    });

    // 索引格：该列参与的所有索引
    for (const c of columns) {
      const labels = [];
      for (const d of declared) {
        if (!d.cols.includes(c.name)) continue;
        const r = resolved.get(d);
        const marks = [];
        if (d.unique) marks.push("唯一");
        if (d.cols.length > 1) marks.push("复合");
        if ((r.method ?? "").toLowerCase() === "gin") marks.push("GIN");
        if (d.sorts.some(Boolean)) marks.push("降序");
        labels.push(`\`${esc(r.name)}\`${marks.length ? `（${marks.join("，")}）` : ""}`);
      }
      c.index = labels.join(" ");
    }

    // 索引明细：复合主键、复合/特殊/运行时索引、仅迁移才有的索引与 CHECK
    const indexNotes = [];
    const notedIdx = new Set();
    if (pkCols && pkCols.length > 1) indexNotes.push(`\`${esc(pkName)}\`（主键）：列：${pkCols.map((c) => `\`${esc(c)}\``).join("、")}（顺序）。`);
    for (const d of declared) {
      const r = resolved.get(d);
      const special = d.cols.length > 1 || d.sorts.some(Boolean) || (r.method ?? "").toLowerCase().includes("gin") || r.where || r.runtimeRef;
      if (!special) continue;
      notedIdx.add(r.name);
      const notes = [];
      if (d.unique) notes.push("唯一");
      if (d.cols.length > 1) notes.push(`列：${d.cols.map((c) => `\`${esc(c)}\``).join("、")}（顺序）`);
      const desc = d.cols.filter((_, i) => d.sorts[i] === "Desc");
      if (desc.length) notes.push(`降序：${desc.map((c) => `\`${esc(c)}\``).join("、")}`);
      if ((r.method ?? "").toLowerCase() === "gin") notes.push("GIN");
      if (r.where) notes.push(`条件 \`${esc(String(r.where).slice(0, 90))}${String(r.where).length > 90 ? "…" : ""}\``);
      if (r.runtimeRef) notes.push(`不在迁移账本里，由 \`litellm/proxy-extras/litellm_proxy_extras/${esc(r.runtimeRef)}\` 在迁移后并发建`);
      indexNotes.push(`\`${esc(r.name)}\`：${notes.join("；")}。`);
    }
    const extraHere = checks.extraIdx.filter((x) => x.table === tableName);
    for (const idx of extraHere) {
      notedIdx.add(idx.name);
      const notes = [];
      if (idx.unique) notes.push("唯一");
      const raw = idx.rawCols ?? [];
      const plain = raw.length && raw.every((x) => /^"[^"]+"$/.test(x));
      if (idx.cols.length > 1 || !plain) notes.push(`列：${(plain ? idx.cols : raw).map((c) => `\`${esc(c)}\``).join("、")}${plain ? "（顺序）" : "（表达式）"}`);
      else if (idx.cols.length === 1 && plain) notes.push(`列：\`${esc(idx.cols[0])}\``);
      if (idx.where) notes.push(`条件 \`${esc(idx.where.slice(0, 90))}${idx.where.length > 90 ? "…" : ""}\``);
      indexNotes.push(`\`${esc(idx.name)}\`：${notes.join("；")}${idx.ref ? `（仅迁移：\`litellm/proxy-extras/litellm_proxy_extras/migrations/${esc(idx.ref)}\`）` : "（仅迁移）"}。`);
    }
    for (const rt of runtimeIdx) {
      if (rt.table !== tableName || checks.runtimeSeen.has(rt) || notedIdx.has(rt.name)) continue;
      checks.runtimeSeen.add(rt);
      checks.runtimeExtra.push(rt);
      const notes = [];
      if (rt.where) notes.push(`条件 \`${esc(rt.where.slice(0, 90))}${rt.where.length > 90 ? "…" : "（完整表达式见源码常量）"}\``);
      indexNotes.push(`\`${esc(rt.name)}\`：${rt.cols.map((c) => `\`${esc(c)}\``).join("、")} 上的索引${notes.length ? `，${notes.join("；")}` : ""}；不在迁移账本里，由 \`litellm/proxy-extras/litellm_proxy_extras/${esc(rt.ref)}\` 在迁移后并发建。`);
    }
    for (const chk of t.checks) {
      indexNotes.push(`检查 \`${esc(chk.expr.replace(/\s+/g, " ").slice(0, 120))}\`${chk.name ? `（\`${esc(chk.name)}\`）` : ""}${chk.ref ? `（仅迁移：\`litellm/proxy-extras/litellm_proxy_extras/migrations/${esc(chk.ref)}\`）` : ""}。`);
    }

    // 关联字段（不建列）
    const relationLines = relations.map((r) => {
      const rArg = argOf(r.attrs, "relation") ?? "";
      const nameM = /"([^"]+)"/.exec(rArg.split("fields:")[0]);
      const fieldsM = /fields:\s*\[([^\]]*)\]/.exec(rArg);
      const typeText = `${r.type}${r.list ? "[]" : r.optional ? "?" : ""}`;
      const label = nameM ? `@relation("${nameM[1]}")` : "@relation";
      if (!fieldsM) return `\`${esc(`${r.name} ${typeText}`)}\`：${label}，反向关系，不建列。`;
      const fkCols = fieldsM[1].split(",").map((x) => {
        const f = scalars.find((s) => s.name === x.trim());
        return f ? colName(f) : x.trim();
      });
      const refCols = /references:\s*\[([^\]]*)\]/.exec(rArg)[1].split(",").map((x) => x.trim());
      const fk = t.fks.find((x) => sameCols(x.cols, fkCols));
      const onDel = fk?.onDelete ?? (/onDelete:\s*(\w+)/.exec(rArg)?.[1] ?? (r.optional ? "SET NULL" : "RESTRICT")).toUpperCase().replace("SETNULL", "SET NULL");
      const refTableDb = fk?.refTable ?? r.type;
      const refColsDb = fk?.refCols ?? refCols;
      return `\`${esc(`${r.name} ${typeText}`)}\`：${label}，外键列 ${fkCols.map((c) => `\`${esc(c)}\``).join("、")} → ${refColsDb.map((c) => `\`${esc(refTableDb)}.${esc(c)}\``).join("、")}（删除 ${onDel}）。`;
    });

    out.set(tableName, {
      table: tableName,
      source: { file: SCHEMA_FILE, start: model.start, end: model.end },
      label: `Prisma model \`${model.name}\``,
      columns: columns.map((c) => ({ name: c.name, field: c.field, type: c.type, typeTag: c.typeTag ?? "", constraint: c.constraint, index: c.index })),
      indexNotes,
      relations: relationLines,
    });
    checks.tableCount++;
  }
  return { out, checks, problems, tableOf };
}

// ---------- 运行时才建的请求日志索引 ----------
// request_log_indexes.py:1-4：这些索引不能进迁移（CREATE INDEX 锁写、CONCURRENTLY 在分区父表上被拒），
// 由迁移任务或首个 proxy 在迁移后并发建；名字与 Prisma 从 @@index 派生的名字一致（同文件 docstring）。
function parseRequestLogIndexes(repoRoot) {
  const rel = "litellm/proxy-extras/litellm_proxy_extras/request_log_indexes.py";
  let src;
  try {
    src = readFileSync(join(repoRoot, rel), "utf8");
  } catch {
    return [];
  }
  const list = [];
  for (const m of src.matchAll(/RequestLogIndex\(\s*"([^"]+)",\s*"([^"]+)",\s*'([^']*)'/g)) {
    const at = src.slice(0, m.index).split("\n").length;
    const head = m[3].split(/\sWHERE\s/i)[0];
    const where = /\sWHERE\s(.*)$/i.exec(m[3])?.[1]?.trim() ?? "";
    const cols = [...head.matchAll(/"([^"]+)"/g)].map((x) => x[1]);
    if (m[2]) list.push({ table: m[1], name: m[2], cols, where, ref: `${rel}:${at}` });
  }
  return list;
}

const BASELINE = "8a9378c";
let cc = null; // crossCheck 数据，extract() 里填充

function clickHouseDef(ch) {
  return {
    table: "spend_logs",
    source: { file: `${CH_DIR}/0006_spend_logs.sql`, start: 1, end: 44 },
    label: "ClickHouse 建表 SQL",
    note: `列顺序按迁移最终态：\`litellm_call_id\`、\`provider_request_id\` 分别由 0015/0016 以 \`AFTER response_id\` 插入，\`spend\` 由 0014 改为 Nullable。引擎、分区与排序键见来源建表 SQL 的第 41-43 行；TTL 见 \`litellm/rust/crates/spend-clickhouse/migrations/0007_spend_logs_ttl.sql:1\`。`,
    columns: ch.columns.map((c) => ({
      name: c.name,
      field: c.name,
      type: c.type,
      typeTag: "",
      constraint: c.default ? `默认 \`${esc(c.default)}\`` : "",
      index: ch.indexes.filter((i) => i.col === c.name).map((i) => `\`${esc(i.name)}\`（${esc(i.type)}）`).join(" "),
    })),
    indexNotes: [
      `引擎 \`${esc(ch.engine)}\`；分区 \`PARTITION BY ${esc(ch.partition)}\`；排序键 \`ORDER BY ${esc(ch.orderBy)}\`（\`litellm/rust/crates/spend-clickhouse/migrations/0006_spend_logs.sql:41-43\`）。`,
      ...ch.indexes.map((i) => {
        const ref = ["idx_response_id", "idx_trace_id"].includes(i.name) ? "0006_spend_logs.sql:38-39" : i.name === "idx_provider_request_id" ? "0016_spend_provider_request_id.sql:2-3" : "0015_spend_gateway_call_id.sql:3-6";
        return `\`${esc(i.name)}\`：\`${esc(i.col)}\` 上的 \`${esc(i.type)}\` 索引（\`litellm/rust/crates/spend-clickhouse/migrations/${ref}\`）。`;
      }),
    ],
    relations: [],
  };
}

emit({
  project: "ai-gateway-litellm",
  title: "litellm",
  typeHeader: "Prisma 类型",
  fieldHeader: "Prisma 字段",
  tagHeader: "类型标签",
  usage: `源码根目录须是 BerriAI/litellm 在 commit ${BASELINE} 上的快照根，含 ${SCHEMA_FILE}、${MIG_DIR}/ 与 ${CH_DIR}/（GitHub tarball 导出的目录即可）。`,
  intro: "控制面的表由 Prisma schema（litellm/proxy/schema.prisma，PostgreSQL）声明、迁移 SQL 落库，ClickHouse 的流水表由 Rust crate 的迁移 SQL 建；本文件逐列照录源码定义，由 `scripts/extract/ai-gateway-litellm.mjs` 提取，不做概括。",
  SECTION_SLUGS,
  legend: [
    "**表名与列名**：表名＝Prisma model 名，混合大小写（迁移 `litellm/proxy-extras/litellm_proxy_extras/migrations/20250326162113_baseline/migration.sql:2` 以 `CREATE TABLE \"LiteLLM_BudgetTable\"` 证实）；列名＝字段名，`@map(\"…\")` 覆盖（本仓库只有 `created_at` / `updated_at` / `deleted_at` 等少数列带 @map）。`@ignore` 字段 Prisma 不建列，实际列由手写迁移补建（`20261203170000_add_lens_user_privacy/migration.sql:4-5`）。",
    "**类型**：照录 Prisma 写法；`?`＝可空（不写即 NOT NULL），`[]`＝Postgres 数组。与 PostgreSQL 类型的对应以迁移 SQL 为准：String→TEXT、Int→INTEGER、BigInt→BIGINT、Float→DOUBLE PRECISION、Boolean→BOOLEAN、DateTime→TIMESTAMP(3)、Json→JSONB、Bytes→BYTEA。`@client.VarChar(n)` / `@client.Timestamptz(3)` 在这个仓库同样写进数据库，成为 VARCHAR(n) / TIMESTAMPTZ(3)（`litellm/proxy/schema.prisma:2538` 与 `20261109013000_add_alerts/migration.sql:5`）。一点 Prisma 行为要留意：schema 不带 `?` 的标量列表（`String[]`）迁移建成**可空** `TEXT[]`（`20250326162113_baseline/migration.sql:82`），「非空」只在 schema 层成立。",
    "**枚举列**：类型是 enum 名（JobStatus、ScheduledJobRunStatus、AccountingDeliveryState），落库为同名 PG 枚举类型，成员见 schema 的 enum 块与迁移的 `CREATE TYPE`。",
    "**约束与默认值**：主键（`@id` / `@@id`）、唯一（`@unique` / `@@unique`）、默认值照录 `@default(…)`，`autoincrement()` 标「自增」；`@updatedAt` 的列由 Prisma 在创建/更新时写时间。外键列在 `@relation(fields: […])` 里声明；删除/更新动作照迁移 SQL 照录，更新一律 CASCADE 时只写删除动作。",
    "**索引**：`@@index` / `@@unique` 未起名时由 Prisma 生成 `<表>_<列…>_idx` / `<表>_<列…>_key`，本文件的名字逐条与迁移账本核对后照录；`(sort: Desc)` 降序、`type: Gin` 为 GIN 索引。部分索引 schema 表达不了，只存在于迁移（LiteLLM_ShadowEvalJob 的「一次活跃任务」部分唯一索引）。另有 8 个请求日志索引不进迁移——`CREATE INDEX` 会锁写、`CONCURRENTLY` 在分区父表上被拒——由迁移任务或首个 proxy 在迁移后并发建（`litellm/proxy-extras/litellm_proxy_extras/request_log_indexes.py:1-7`），名字与派生规则一致，索引明细里单独标注。",
    "**关联字段（不建列）**：Prisma 的关系字段只是导航；持有 `fields:` 的一侧才有外键列，数组侧是反向关系。",
    "**ClickHouse `spend_logs`**：列照录 Rust crate 迁移（`0006` 建表，`0014`/`0015`/`0016` 三条 ALTER），列顺序含 `ADD COLUMN … AFTER` 的定位；SQL 里的 `{database}` 是部署时的库名占位符。",
  ],
  source: `BerriAI/litellm（MIT；\`litellm/enterprise/\` 目录为 BerriAI Enterprise 商业许可）commit \`${BASELINE}\`：主表定义在 \`litellm/proxy/schema.prisma\`（2569 行；与 \`litellm/schema.prisma\`、\`litellm/proxy-extras/litellm_proxy_extras/schema.prisma\` 逐字相同），各表「来源」行给出 model 所在文件与行号。索引名、外键与删除/更新动作、部分索引与 CHECK 约束，对照 \`litellm/proxy-extras/litellm_proxy_extras/migrations/\`（276 个迁移）的 SQL 核实；索引/唯一约束默认名 \`<表>_<列…>_idx\` / \`<表>_<列…>_key\` 的规则以该迁移账本验证。ClickHouse \`spend_logs\` 在 \`litellm/rust/crates/spend-clickhouse/migrations/\`。`,
  extract: ({ sections, repoRoot, problems }) => {
    const { models } = parsePrismaSchema(readFileSync(join(repoRoot, SCHEMA_FILE), "utf8"));
    const replay = replayMigrations(join(repoRoot, MIG_DIR));
    const built = buildPgDefs(models, replay, parseRequestLogIndexes(repoRoot));
    problems.push(...built.problems);
    const ch = parseClickHouse(join(repoRoot, CH_DIR));
    const defByName = new Map(built.out);
    defByName.set("spend_logs", clickHouseDef(ch));
    const mapTables = new Set(sections.flatMap((s) => s.tables));
    for (const [modelName, tableName] of built.tableOf) if (!mapTables.has(tableName)) problems.push(`模型 ${modelName}（表 ${tableName}）不在全景里`);
    const prismaTables = new Set(built.tableOf.values());
    const tableSetDiff = [...prismaTables].filter((t) => !replay.tables.has(t)).concat([...replay.tables.keys()].filter((t) => !prismaTables.has(t)));
    cc = { ...built.checks, tableCountReplay: replay.tables.size, modelNames: [...models.keys()], tableSetDiff };
    for (const t of mapTables) if (!defByName.has(t)) problems.push(`全景里的 ${t} 找不到定义（Prisma model 或 ClickHouse 迁移）`);
    const out = new Map();
    for (const s of sections) out.set(s.title, s.tables.map((t) => defByName.get(t)).filter(Boolean));
    return out;
  },
  crossCheck: () => [
    `迁移回放（276 个迁移的 SQL）：最终 ${cc.tableCountReplay} 张表；Prisma 模型 ${cc.modelNames.length} 个，${cc.tableSetDiff.length ? `与回放表集差异：${cc.tableSetDiff.join("、")}` : "与回放表集一一对应"}`,
    `列名比对 ${cc.tableCount} 张表 ${cc.colCount} 列：列名不一致 ${cc.colDiffs.length} 处、可空性不一致 ${cc.nullDiffs.length} 处（另有 ${cc.listCols} 列是 Prisma 列表列：schema 必填、迁移建成可空 TEXT[]，属 Prisma 已知行为）${cc.colDiffs.length + cc.nullDiffs.length ? `：${[...cc.colDiffs, ...cc.nullDiffs].join("；")}` : ""}`,
    `声明的索引 ${cc.idxTotal} 个：${cc.idxFromReplay} 个名字取自迁移回放、${cc.idxRuntime} 个取自 request_log_indexes.py（运行时并发建，名字与 Prisma 派生规则一致）、${cc.idxMissing.length} 个用派生名${cc.idxMissing.length ? `：${cc.idxMissing.join("；")}` : ""}`,
    `仅迁移才有的索引 ${cc.extraIdx.length} 个：${cc.extraIdx.map((x) => `${x.table}.${x.name}`).join("、") || "无"}`,
    `仅运行时才有的索引 ${cc.runtimeExtra.length} 个：${cc.runtimeExtra.map((x) => `${x.table}.${x.name}`).join("、") || "无"}`,
    `外键 ${cc.fkTotal} 个：${cc.fkDiffs.length ? `与回放不一致：${cc.fkDiffs.join("；")}` : "引用与删除/更新动作与回放全部一致"}`,
    `未解析的迁移语句 ${cc.unparsedCount} 条`,
    `ClickHouse spend_logs：0006 建表 35 列，0015/0016 各追加 1 列（AFTER response_id）＝37 列，0014 把 spend 改为 Nullable(Float64)`,
  ],
});



