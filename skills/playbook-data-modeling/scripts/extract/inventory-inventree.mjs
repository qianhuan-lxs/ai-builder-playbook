#!/usr/bin/env node
// 从 InvenTree 的源码里提取每张表的原始字段，写成建模库的「表结构」文件。
// 用法：
//   node skills/playbook-data-modeling/scripts/extract/inventory-inventree.mjs <源码根目录>
// 源码根目录是 inventree/InvenTree 在卡片声明的 commit 上的快照（tarball 解包即可），至少要包含
// src/backend/InvenTree/ 下的各 app 与 generic/models/。输出写到
// references/detail/inventory-inventree/schema/，一个子域一个文件，子域的划分取自全景；
// 「来源」里的路径相对 src/backend/InvenTree/（与该项目全景、深读的「路径:行号」同一口径）。
// 这个项目的表全部由 Django ORM 按模型类创建，「原始字段」就是模型类的字段声明。
// 表名、列名、索引名的派生规则移植自 InvenTree 固定的 Django 5.2（与 zulip 项目脚本同一套）：
//   - 表名 = app_label + "_" + 类名小写，Meta.db_table 可覆盖（本仓库有 7 处覆盖：part_partpricing、
//     part_partsellpricebreak、part_partinternalpricebreak、part_supplierpart、part_supplierpricebreak、
//     part_partparametertemplate、part_partparameter）；
//   - 外键列名 = 字段名 + "_id"；ForeignKey 默认 db_index=True，OneToOneField 强制 unique=True；
//   - 字段级 db_index 的索引名 `<表>_<列>_<8 位摘要>`；无名 Meta.index 在 makemigrations 时生成并冻结进迁移，
//     以迁移记录为准；unique_together 是无名唯一约束（摘要函数 names_digest：对表名、列名、后缀做 MD5 取前缀）。
// InvenTree 特有的三件事：
//   - django-mptt 0.21：继承 MPTTModel（含 abstract InvenTreeTree）的模型会被 metaclass 追加
//     level/lft/rght/tree_id 四列（PositiveIntegerField，tree_id 带 db_index，editable=False），
//     没写 parent 字段且没有 MPTTMeta.parent_attr 覆盖时还会追加自引用 parent 列
//     （TreeForeignKey('self')，on_delete=DO_NOTHING）；定义以 part/stock/build 的迁移记录为准。
//   - djmoney：MoneyField 会自动生成 <字段名>_currency 列（CurrencyField，max_length=3）。
//   - 外部抽象基类的列：django-auditlog 的 AbstractLogEntry（AuditLogEntry 继承它）与
//     rest_framework 的 Token（ApiToken 继承它），列定义以本项目迁移记录为准，逐列标注。
// 读全景、校验覆盖、写文件由 _shared.mjs 负责。
import { readdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { emit, esc } from "./_shared.mjs";

const BASELINE = "09fc2a3";
const SRC = "src/backend/InvenTree";

// 全景小节 → 文件名。有对应深读的小节用深读的文件名，其余起简短英文名。
const SECTION_SLUGS = {
  "物料目录与 BOM 域": "part-and-bom",
  库存域: "stock",
  订单域: "orders",
  生产工单域: "build",
  供应商与定价域: "company-and-pricing",
  参数化与通用内容域: "parameters-and-content",
  身份与权限域: "identity-and-permissions",
  审计与通知域: "audit-and-notifications",
  配置与集成域: "configuration-and-integration",
};

// ---------- Python 词法（与 im-zulip.mjs 同一套，只为找到「语句起点」） ----------
export function lexLines(lines) {
  const info = new Array(lines.length);
  let depth = 0;
  let inString = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const startDepth = depth;
    const startInString = inString !== null;
    let j = 0;
    let indent = null;
    if (inString === null) {
      while (j < line.length && (line[j] === " " || line[j] === "\t")) j++;
      indent = j;
    }
    while (j < line.length) {
      const c = line[j];
      if (inString !== null) {
        if (c === "\\") j += 2;
        else if (line.startsWith(inString, j)) {
          j += inString.length;
          inString = null;
        } else j++;
        continue;
      }
      if (c === "#") break;
      if (c === "'" || c === '"') {
        const triple = line.slice(j, j + 3);
        if (triple === "'''" || triple === '"""') {
          inString = triple;
          j += 3;
        } else {
          inString = c;
          j++;
        }
        continue;
      }
      if (c === "(" || c === "[" || c === "{") depth++;
      else if (c === ")" || c === "]" || c === "}") depth--;
      j++;
    }
    info[i] = {
      depth: startDepth,
      depthEnd: depth,
      inString: startInString,
      indent,
      isStmt: !startInString && startDepth === 0 && line.trim() !== "" && !line.trim().startsWith("#"),
    };
  }
  return info;
}

function exprEnd(info, start) {
  const d = info[start].depth;
  let i = start;
  while (i < info.length - 1 && info[i].depthEnd > d) i++;
  return i;
}

const unquote = (s) => (/^[rbfu]*(['"])([\s\S]*)\1$/.exec(s.trim()) ?? [])[2] ?? s.trim();

function splitTop(text) {
  const out = [];
  let cur = "";
  let depth = 0;
  let q = null;
  for (let k = 0; k < text.length; k++) {
    const c = text[k];
    if (q) {
      cur += c;
      if (c === "\\") { cur += text[++k] ?? ""; continue; }
      if (c === q) q = null;
      continue;
    }
    if (c === "'" || c === '"') { q = c; cur += c; continue; }
    if ("([{".includes(c)) depth++;
    if (")]}".includes(c)) depth--;
    if (c === "," && depth === 0) { out.push(cur.trim()); cur = ""; continue; }
    cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

// 去掉表达式里的行注释（字符串里的 # 保留）；整行注释变成空串被丢弃
function stripTrailingComment(text) {
  let q = null;
  for (let k = 0; k < text.length; k++) {
    const c = text[k];
    if (q) {
      if (c === "\\") k++;
      else if (c === q) q = null;
      continue;
    }
    if (c === "'" || c === '"') q = c;
    else if (c === "#") return text.slice(0, k).trim();
  }
  return text.trim();
}

export function scanClasses(lines, relFile, baseLine = 0) {
  const info = lexLines(lines);
  const classes = [];
  for (let i = 0; i < lines.length; i++) {
    if (!info[i].isStmt) continue;
    const line = lines[i];
    const indent = info[i].indent;
    let cm = /^class\s+([A-Za-z_]\w*)\s*(?:\((.*)\))?\s*:\s*$/.exec(line.trim());
    let headerEnd = i;
    if (!cm) {
      // 基类列表换行的类头（InvenTree 里很多）：读到括号平衡为止再解析
      const hm = /^class\s+([A-Za-z_]\w*)\s*\(/.exec(line.trim());
      if (!hm) continue;
      while (headerEnd < lines.length - 1 && info[headerEnd].depthEnd > info[i].depth) headerEnd++;
      cm = /^class\s+([A-Za-z_]\w*)\s*\(([\s\S]*)\)\s*:\s*$/.exec(lines.slice(i, headerEnd + 1).map((l) => l.trim()).join(" "));
      if (!cm) continue;
    }
    const bodyStart = headerEnd + 1;
    const cls = {
      name: cm[1],
      bases: cm[2] ? splitTop(cm[2]) : [],
      indent,
      start: baseLine + i + 1,
      end: baseLine + i + 1,
      file: relFile,
      assigns: [],
      meta: null,
      mpttMeta: null,
      nested: [],
    };
    let j = bodyStart;
    while (j < lines.length) {
      if (info[j].isStmt && info[j].indent <= indent) break;
      cls.end = baseLine + j + 1;
      j++;
    }
    while (cls.end > cls.start && lines[cls.end - baseLine - 1].trim() === "") cls.end--;
    for (let k = bodyStart; k < j; k++) {
      if (!info[k].isStmt || info[k].indent !== indent + 4) continue;
      const am = /^\s*([A-Za-z_]\w*)(?:\s*:\s*[^=]+?)?\s*=\s*(.*)$/.exec(lines[k]);
      if (!am) continue;
      const end = exprEnd(info, k);
      const value = [am[2], ...lines.slice(k + 1, end + 1)].map((l) => stripTrailingComment(l)).filter((l) => l !== "").join(" ").trim();
      cls.assigns.push({ name: am[1], value, line: baseLine + k + 1 });
      k = end;
    }
    for (let k = bodyStart; k < j; k++) {
      if (!info[k].isStmt) continue;
      const nm = /^class\s+([A-Za-z_]\w*)/.exec(lines[k].trim());
      if (!nm || info[k].indent !== indent + 4) continue;
      const nested = scanClasses(lines.slice(k, j), relFile, baseLine + k)[0];
      if (!nested) continue;
      if (nm[1] === "Meta") cls.meta = nested;
      else if (nm[1] === "MPTTMeta") cls.mpttMeta = nested;
      else cls.nested.push(nested);
    }
    classes.push(cls);
  }
  return classes;
}

function parseMeta(metaCls) {
  const opts = {};
  for (const a of metaCls.assigns) {
    if (a.name === "abstract") opts.abstract = a.value === "True";
    else if (a.name === "db_table") opts.dbTable = unquote(a.value);
    else if (a.name === "unique_together") opts.uniqueTogether = parseUniqueTogether(a.value);
    else if (a.name === "constraints") opts.constraints = splitListItems(a.value).map(parseConstraint);
    else if (a.name === "indexes") opts.indexes = splitListItems(a.value).map(parseConstraint);
  }
  return opts;
}

function parseUniqueTogether(v) {
  const items = splitTop(v.trim().replace(/^\[/, "").replace(/\]$/, ""));
  const out = [];
  for (const item of items) {
    const fields = splitTop(item.replace(/^\(+/, "").replace(/\)+$/, "")).filter(Boolean).map(unquote);
    if (fields.length) out.push(fields);
  }
  return out;
}

function splitListItems(v) {
  return splitTop(v.trim().replace(/^\[/, "").replace(/\]$/, "").trim());
}

function parseConstraint(v) {
  const m = /^(?:models\.)?(UniqueConstraint|CheckConstraint|Index|GinIndex)\(([\s\S]*)\)$/.exec(v.trim());
  if (!m) return { kind: "?", raw: v.trim(), positional: [], kwargs: {} };
  const c = { kind: m[1], positional: [], kwargs: {} };
  for (const part of splitTop(m[2])) {
    const km = /^([A-Za-z_]\w*)\s*=\s*([\s\S]*)$/.exec(part);
    if (km && !["F", "Q", "Upper", "Lower"].includes(km[1])) c.kwargs[km[1]] = km[2].trim();
    else c.positional.push(part.trim());
  }
  return c;
}

function constraintColumns(c, model) {
  const parts = [...c.positional];
  if (c.kwargs.fields) {
    const v = c.kwargs.fields.trim().replace(/^\[/, "").replace(/\]$/, "").replace(/^\(+/, "").replace(/\)+$/, "");
    parts.push(...splitTop(v));
  }
  const out = [];
  for (const p of parts) {
    const sm = /^['"]-?([A-Za-z_]\w*)['"]$/.exec(p);
    if (sm) {
      const desc = /^['"]-/.test(p);
      const f = model.fieldByName.get(sm[1]);
      out.push({ column: f ? f.column : sm[1], expr: "", desc });
      continue;
    }
    const inner = [...p.matchAll(/["']([A-Za-z_]\w*)["']/g)].map((x) => x[1]);
    const desc = /\.desc\(\)/.test(p);
    const fn = /^(?:models\.)?(Upper|Lower)\s*\(/.exec(p)?.[1] ?? "";
    out.push({ column: inner[0] ?? "?", expr: fn, desc });
  }
  return out;
}

const conditionText = (c) => c.kwargs.condition ?? c.kwargs.check ?? "";

// ---------- Django 5.2 的名字派生 ----------
function namesDigest(len, ...args) {
  const h = createHash("md5");
  for (const a of args) h.update(String(a), "utf8");
  return h.digest("hex").slice(0, len);
}
const PG_MAX_NAME = 63;

function dbIndexName(table, columns, suffix = "") {
  let hashSuffix = namesDigest(8, table, ...columns) + suffix;
  let name = `${table}_${columns.join("_")}_${hashSuffix}`;
  if (name.length <= PG_MAX_NAME) return name;
  if (hashSuffix.length > PG_MAX_NAME / 3) hashSuffix = hashSuffix.slice(0, Math.floor(PG_MAX_NAME / 3));
  const other = Math.floor((PG_MAX_NAME - hashSuffix.length) / 2) - 1;
  name = `${table.slice(0, other)}_${columns.join("_").slice(0, other)}_${hashSuffix}`;
  if (name[0] === "_" || (name[0] >= "0" && name[0] <= "9")) name = `D${name.slice(0, -1)}`;
  return name;
}

function metaIndexName(table, orderedCols, suffix = "idx") {
  const hashData = [table, ...orderedCols, suffix];
  return `${table.slice(0, 11)}_${orderedCols[0].slice(0, 7)}_${namesDigest(6, ...hashData)}_${suffix}`;
}

// 迁移文件里某个模型的最终字段（名字、字段声明、建列的迁移位置），用于
// 外部基类列的注入、无名索引名的解析，以及「模型与迁移账本漂移」的核对。
function replayModelFields(repoRoot, app, modelNameLower) {
  const dir = join(repoRoot, SRC, app, "migrations");
  let files;
  try {
    files = readdirSync(dir).filter((f) => f.endsWith(".py") && f !== "__init__.py").sort();
  } catch {
    return null;
  }
  // squash 文件 NNNN_..._squashed_MMMM 覆盖 [NNNN, MMMM]；覆盖段之外的编号迁移按顺序回放
  const squashes = files
    .filter((f) => /\d+_squashed_\d+/.test(f))
    .map((f) => ({ file: f, start: Number(/^(\d+)_/.exec(f)[1]), end: Number(/_squashed_(\d+)/.exec(f)[1]) }));
  const covered = (n) => squashes.some((s) => n >= s.start && n <= s.end);
  const list = [];
  for (const f of files) {
    const n = Number(/^(\d+)_/.exec(f)?.[1] ?? 0);
    if (/\d+_squashed_\d+/.test(f) || !covered(n)) list.push({ file: `${app}/migrations/${f}`, text: readFileSync(join(dir, f), "utf8") });
  }
  const capture = (text, openIdx) => {
    let d = 0;
    let q = null;
    for (let i = openIdx; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === "\\") i++;
        else if (c === q) q = null;
        continue;
      }
      if (c === "'" || c === '"') q = c;
      else if (c === "(" || c === "[" || c === "{") d++;
      else if (c === ")" || c === "]" || c === "}") {
        d--;
        if (d === 0) return { body: text.slice(openIdx + 1, i), end: i };
      }
    }
    return { body: text.slice(openIdx + 1), end: text.length };
  };
  const fields = new Map(); // name -> { expr, m2m, at }
  const order = [];
  let sawModel = false;
  let latestFile = null;
  const apply = (entry, lineOffset = 0, depth = 0) => {
    const text = entry.text;
    latestFile = entry.file;
    for (let i = 0; i < text.length; i++) {
      if (!text.startsWith("migrations.", i)) continue;
      const om = /^migrations\.([A-Za-z]+)\(/.exec(text.slice(i, i + 60));
      if (!om) continue;
      const { body, end } = capture(text, i + om[0].length - 1);
      i = end;
      const line = lineOffset + text.slice(0, i).split("\n").length;
      if (om[1] === "SeparateDatabaseAndState" && depth < 3) {
        // state_operations 里的操作改的是迁移账本的模型状态，要参与回放（行号带偏移）
        const sm = /\bstate_operations\s*=\s*\[/.exec(body);
        if (sm) {
          const seg = capture(body, sm.index + sm[0].length - 1);
          const baseLine = lineOffset + body.slice(0, sm.index).split("\n").length - 1;
          apply({ file: entry.file, text: seg.body }, baseLine, depth + 1);
        }
        continue;
      }
      const model = /\bmodel_name\s*=\s*['"]([^'"]+)['"]/.exec(body)?.[1]?.toLowerCase();
      if (om[1] === "CreateModel" && /\bname\s*=\s*['"]([\w]+)['"]/.exec(body)?.[1]?.toLowerCase() === modelNameLower) {
        sawModel = true;
        const fm = /\bfields\s*=\s*\[/.exec(body);
        if (fm) {
          order.length = 0;
          fields.clear();
          for (const item of splitTop(capture(body, fm.index + fm[0].length - 1).body)) {
            const nm = /^\s*\(\s*['"]([\w]+)['"]\s*,\s*([\s\S]+)\)\s*$/.exec(item);
            if (!nm) continue;
            fields.set(nm[1], { expr: nm[2].trim(), m2m: /ManyToManyField\(|TaggableManager\(|GenericRelation\(/.test(nm[2]), at: `${entry.file}:${line}` });
            order.push(nm[1]);
          }
          // 迁移文件常常省略隐式主键：没有显式 primary_key、也没有 MTI 的 *_ptr 时，Django 会补自增 id
          const names = [...fields.keys()];
          const hasExplicitPk = names.some((n) => /primary_key\s*=\s*True/.test(fields.get(n).expr) || n.endsWith("_ptr"));
          if (!hasExplicitPk) {
            fields.set("id", { expr: "", m2m: false, at: `${entry.file}:${line}` });
            order.unshift("id");
          }
        }
      } else if (model === modelNameLower && om[1] === "AddField") {
        const name = /\bname\s*=\s*['"]([\w]+)['"]/.exec(body)?.[1];
        const fe = /\bfield\s*=\s*([\s\S]+)$/.exec(body)?.[1]?.trim() ?? "";
        if (name && !fields.has(name)) {
          fields.set(name, { expr: fe, m2m: /ManyToManyField\(|TaggableManager\(|GenericRelation\(/.test(fe), at: `${entry.file}:${line}` });
          order.push(name);
        }
      } else if (model === modelNameLower && om[1] === "RenameField") {
        const oldName = /\bold_name\s*=\s*['"]([\w]+)['"]/.exec(body)?.[1];
        const newName = /\bnew_name\s*=\s*['"]([\w]+)['"]/.exec(body)?.[1];
        if (oldName && newName && fields.has(oldName)) {
          const info = fields.get(oldName);
          fields.delete(oldName);
          fields.set(newName, info);
          order[order.indexOf(oldName)] = newName;
        }
      } else if (model === modelNameLower && om[1] === "RemoveField") {
        const name = /\bname\s*=\s*['"]([\w]+)['"]/.exec(body)?.[1];
        if (name && fields.has(name)) fields.delete(name);
      }
    }
  };
  for (const entry of list) apply(entry);
  return { order, fields, latestFile, sawModel };
}

// 从迁移字段声明里渲染出「类型」文本（只保留存储相关参数）
function typeFromMigrationExpr(expr) {
  const m = /^(?:models\.)?([A-Za-z]\w*)\(([\s\S]*)\)$/.exec(expr.trim());
  if (!m) return expr.trim();
  const bits = [];
  for (const p of splitTop(m[2])) {
    const km = /^([A-Za-z_]\w*)\s*=\s*([\s\S]*)$/.exec(p);
    if (km && ["max_length", "max_digits", "decimal_places"].includes(km[1])) bits.push(`${km[1]}=${km[2]}`);
  }
  return bits.length ? `models.${m[1]}(${bits.join(", ")})` : `models.${m[1]}`;
}

// ---------- 外部基类带来的列（列定义照录本项目迁移） ----------
// django-auditlog 的 AbstractLogEntry：AuditLogEntry 继承它，本地只声明了 5 列，其余来自基类
const AUDITLOG_BASE_FIELDS = [
  { name: "object_pk", type: "models.CharField(max_length=255)", kwargs: { db_index: "True" }, from: "django-auditlog AbstractLogEntry" },
  { name: "object_id", type: "models.BigIntegerField", kwargs: { null: "True", db_index: "True" }, from: "django-auditlog AbstractLogEntry" },
  { name: "object_repr", type: "models.TextField", kwargs: {}, from: "django-auditlog AbstractLogEntry" },
  { name: "serialized_data", type: "models.JSONField", kwargs: { null: "True" }, from: "django-auditlog AbstractLogEntry" },
  { name: "action", type: "models.PositiveSmallIntegerField(choices=[(0, 'create'), (1, 'update'), (2, 'delete'), (3, 'access')])", kwargs: { db_index: "True" }, from: "django-auditlog AbstractLogEntry" },
  { name: "changes_text", type: "models.TextField", kwargs: {}, from: "django-auditlog AbstractLogEntry" },
  { name: "changes", type: "models.JSONField", kwargs: { null: "True" }, from: "django-auditlog AbstractLogEntry" },
  { name: "cid", type: "models.CharField(max_length=255)", kwargs: { null: "True", db_index: "True" }, from: "django-auditlog AbstractLogEntry" },
  { name: "remote_addr", type: "models.GenericIPAddressField", kwargs: { null: "True" }, from: "django-auditlog AbstractLogEntry" },
  { name: "remote_port", type: "models.PositiveIntegerField", kwargs: { null: "True" }, from: "django-auditlog AbstractLogEntry" },
  { name: "timestamp", type: "models.DateTimeField", kwargs: { default: "django.utils.timezone.now", db_index: "True" }, from: "django-auditlog AbstractLogEntry" },
  { name: "additional_data", type: "models.JSONField", kwargs: { null: "True" }, from: "django-auditlog AbstractLogEntry" },
  { name: "actor", kind: "fk", targetExpr: "User", extTable: "auth_user", kwargs: { null: "True", on_delete: "SET_NULL" }, from: "django-auditlog AbstractLogEntry" },
  { name: "actor_email", type: "models.CharField(max_length=254)", kwargs: { null: "True" }, from: "django-auditlog AbstractLogEntry" },
  { name: "content_type", kind: "fk", targetExpr: "ContentType", extTable: "django_content_type", kwargs: { on_delete: "CASCADE" }, from: "django-auditlog AbstractLogEntry" },
];
// rest_framework.authtoken 的 Token：ApiToken 继承它（本地重声明了 key/user，只补 created）
const AUTH_TOKEN_BASE_FIELDS = [
  { name: "created", type: "models.DateTimeField", kwargs: { auto_now_add: "True" }, from: "rest_framework.authtoken.models.Token" },
];
// django-mptt 0.21 注入的树列（定义照录 part/migrations/0003_*.py 的 AddField）
const MPTT_FIELDS = [
  { name: "level", column: "level", type: "models.PositiveIntegerField(default=0)", kwargs: { default: "0" }, from: "django-mptt（metaclass 注入）" },
  { name: "lft", column: "lft", type: "models.PositiveIntegerField(default=0)", kwargs: { default: "0" }, from: "django-mptt（metaclass 注入）" },
  { name: "rght", column: "rght", type: "models.PositiveIntegerField(default=0)", kwargs: { default: "0" }, from: "django-mptt（metaclass 注入）" },
  { name: "tree_id", column: "tree_id", type: "models.PositiveIntegerField(default=0)", kwargs: { default: "0", db_index: "True" }, from: "django-mptt（metaclass 注入）" },
];

// ---------- 字段识别与渲染 ----------
// 字段赋值的右值以「点分路径 + 类名(」开头；类名以 Field/ForeignKey 结尾，或是指定通用类
const isFieldAssign = (a) => {
  const m = /^([\w.]+)\(/.exec(a.value);
  if (!m) return false;
  const cls = m[1].split(".").pop();
  return /Field$|ForeignKey$/.test(cls) || ["TaggableManager", "GenericRelation", "GenericForeignKey"].includes(cls);
};
const isMoneyField = (cls) => /MoneyField$/.test(cls);

function helpTextOf(kwargs) {
  if (kwargs.help_text === undefined) return "";
  let v = kwargs.help_text.trim();
  const wrap = /^_\(([\s\S]*)\)$/.exec(v);
  if (wrap) v = wrap[1];
  // 相邻字符串字面量隐式拼接：把所有引号串抽出来顺序相连
  const parts = [...v.matchAll(/'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1] ?? m[2]);
  if (!parts.length) return "";
  return esc(parts.join("").replace(/\\'/g, "'").replace(/\\"/g, '"'));
}

function defaultAutoField(repoRoot, app) {
  if (["audit", "importer", "scim"].includes(app)) return "BigAutoField"; // 各 app 的 apps.py 覆盖
  const text = readFileSync(join(repoRoot, SRC, "InvenTree/settings.py"), "utf8");
  return (/DEFAULT_AUTO_FIELD\s*=\s*['"]django\.db\.models\.(\w+)['"]/.exec(text)?.[1]) ?? "AutoField";
}

// ---------- 主构建 ----------
export function buildInvenTree(repoRoot, problems) {
  const files = [];
  for (const app of ["part", "stock", "order", "build", "company", "common", "users", "pricing", "audit", "importer", "machine", "plugin", "report", "scim"]) {
    files.push({ rel: `${app}/models.py`, abs: join(repoRoot, SRC, app, "models.py"), app });
  }
  for (const f of ["generic/models/base.py", "generic/models/modelmixins.py", "generic/models/internal.py", "InvenTree/models.py"]) {
    files.push({ rel: f, abs: join(repoRoot, SRC, f), app: null });
  }
  const classes = [];
  for (const f of files) {
    classes.push(...scanClasses(readFileSync(f.abs, "utf8").split("\n"), f.rel));
  }
  const byName = new Map(classes.map((c) => [c.name, c]));
  const clsOf = (name) => byName.get(name.replace(/^.*\./, "").trim());

  const abstractOf = (cls) => (cls?.meta ? parseMeta(cls.meta).abstract === true : false);
  // 本仓库之外、以抽象基类形式提供列的模型基类
  const EXTERNAL_MODEL_BASES = ["AbstractLogEntry", "AuthToken"];
  const isModel = (cls) => {
    if (!cls?.bases?.length) return false;
    if (cls.bases.some((b) => /(^|\.)(models\.Model|MPTTModel)$/.test(b.trim()))) return true;
    return cls.bases.some((b) => {
      const t = clsOf(b);
      return t ? isModel(t) : EXTERNAL_MODEL_BASES.includes(b.trim().replace(/^.*\./, ""));
    });
  };

  const mroCache = new Map();
  function mro(cls) {
    if (!cls) return [];
    if (mroCache.has(cls.name)) return mroCache.get(cls.name);
    const out = [cls];
    // 复制缓存里的序列：合并时会原地消费元素，不能改到别的类的线性化结果
    const seqs = cls.bases.map((b) => [...mro(clsOf(b))]).filter((s) => s.length);
    while (seqs.length) {
      let head = null;
      for (const s of seqs) {
        if (!seqs.some((o) => o.slice(1).includes(s[0]))) { head = s[0]; break; }
      }
      if (!head) break;
      out.push(head);
      for (const s of seqs) {
        const at = s.indexOf(head);
        if (at >= 0) s.splice(at, 1);
      }
      for (let k = seqs.length - 1; k >= 0; k--) if (!seqs[k].length) seqs.splice(k, 1);
    }
    mroCache.set(cls.name, out);
    return out;
  }
  const mroOf = (cls) => mro(cls);

  function inheritMeta(cls) {
    const own = cls.meta ? parseMeta(cls.meta) : null;
    if (cls.meta && cls.meta.bases.length) {
      const src = clsOf(cls.meta.bases[0].replace(/\.Meta$/, ""));
      if (src?.meta) {
        const parent = inheritMeta(src);
        return {
          ...parent, ...own, abstract: false,
          constraints: own?.constraints ?? parent.constraints,
          indexes: own?.indexes ?? parent.indexes,
          uniqueTogether: own?.uniqueTogether ?? parent.uniqueTogether,
        };
      }
    }
    if (own) return own;
    for (const b of cls.bases) {
      const t = clsOf(b);
      if (!t) continue;
      const parent = inheritMeta(t);
      if (parent?.abstract) return { ...parent, abstract: false };
    }
    return {};
  }

  // 常量表：类内常量 + 模块级常量（含模型文件之外被字段引用的常量，如 stock/generators.py）
  const consts = new Map();
  const constFiles = [...files.map((f) => f.abs), "stock/generators.py", "InvenTree/settings.py", "InvenTree/validators.py"].map((p) => (p.startsWith("/") ? p : join(repoRoot, SRC, p)));
  for (const f of constFiles) {
    let lines;
    try {
      lines = readFileSync(f, "utf8").split("\n");
    } catch {
      continue;
    }
    const info = lexLines(lines);
    for (let i = 0; i < lines.length; i++) {
      if (!info[i].isStmt || info[i].indent !== 0) continue;
      const m = /^([A-Z][A-Z0-9_]+)\s*=\s*(-?\d+)\s*$/.exec(lines[i]);
      if (m) consts.set(m[1], Number(m[2]));
    }
  }

  function resolveInt(expr, model) {
    if (/^-?\d+(\.\d+)?$/.test(expr)) return expr;
    if (/^[A-Z][A-Z0-9_]*$/.test(expr)) {
      for (const c of [model.cls, ...mro(model.cls)]) {
        const hit = c.assigns.find((a) => a.name === expr && /^-?\d+(\.\d+)?$/.test(a.value));
        if (hit) return hit.value;
      }
      if (consts.has(expr)) return String(consts.get(expr));
      return expr;
    }
    return expr;
  }
  function renderType(fieldClass, kwargs, model) {
    const bits = [];
    for (const key of ["max_length", "max_digits", "decimal_places", "base_field", "min_value", "max_value", "increment"]) {
      if (kwargs[key] !== undefined) bits.push(`${key}=${resolveInt(kwargs[key], model)}`);
    }
    if (kwargs.choices !== undefined) bits.push(`choices=${kwargs.choices}`);
    return bits.length ? `${fieldClass}(${bits.join(", ")})` : fieldClass;
  }

  function parseField(a, cls, model) {
    const km = /^(?:[\w.]+\.)?([A-Za-z]\w*)\(([\s\S]*)\)$/.exec(a.value);
    const fieldClass = km[1];
    const kwargs = {};
    const positional = [];
    for (const p of splitTop(km[2])) {
      const pm = /^([A-Za-z_]\w*)\s*=\s*([\s\S]*)$/.exec(p);
      if (pm) kwargs[pm[1]] = pm[2].trim();
      else positional.push(p.trim());
    }
    const field = { name: a.name, kwargs, cls: cls.name, line: a.line };
    if (fieldClass === "TaggableManager") {
      field.kind = "taggit";
      return field;
    }
    if (fieldClass === "GenericRelation" || fieldClass === "GenericForeignKey") {
      field.kind = "virtual";
      field.via = fieldClass;
      field.raw = a.value;
      return field;
    }
    if (fieldClass === "ForeignKey" || fieldClass === "OneToOneField" || fieldClass === "TreeForeignKey") {
      field.kind = fieldClass === "OneToOneField" ? "o2o" : "fk";
      field.tree = fieldClass === "TreeForeignKey";
      field.targetExpr = kwargs.to ?? positional[0];
      field.column = kwargs.db_column ? unquote(kwargs.db_column) : `${a.name}_id`;
      return field;
    }
    field.kind = /AutoField$/.test(fieldClass) ? "auto" : "field";
    field.column = kwargs.db_column ? unquote(kwargs.db_column) : a.name;
    field.type = renderType(fieldClass, kwargs, model);
    field.isMoney = isMoneyField(fieldClass);
    return field;
  }

  function collectFields(model) {
    const chain = mro(model.cls).slice().reverse();
    const fields = [];
    const seen = new Map();
    for (const cls of chain) {
      // 多表继承：具体父模型的字段存在父表里（本仓库没有这种继承，仅防御）
      if (cls !== model.cls && !abstractOf(cls)) continue;
      for (const a of cls.assigns) {
        if (!isFieldAssign(a)) continue;
        const f = parseField(a, cls, model);
        if (seen.has(a.name)) fields[seen.get(a.name)] = f;
        else {
          seen.set(a.name, fields.length);
          fields.push(f);
        }
      }
    }
    // 外部基类的列（按 MRO 位置插不进来的，统一放在最前/最后，见各表的「来源」说明）
    const bases = model.cls.bases.map((b) => b.trim().replace(/^.*\./, ""));
    const ext = [];
    if (bases.includes("AbstractLogEntry")) ext.push(...AUDITLOG_BASE_FIELDS.map((f) => ({ ...f, kind: f.kind ?? "field" })));
    if (bases.includes("AuthToken")) ext.push(...AUTH_TOKEN_BASE_FIELDS.map((f) => ({ ...f, kind: "field" })));
    for (const f of ext.reverse()) {
      if (seen.has(f.name)) continue;
      seen.set(f.name, fields.length);
      fields.unshift(f.kind === "fk" ? { ...f, column: `${f.name}_id` } : { ...f, column: f.name });
    }
    return fields;
  }

  const models = [];
  for (const cls of classes) {
    if (!isModel(cls) || abstractOf(cls)) continue;
    const app = cls.file.split("/")[0];
    const meta = inheritMeta(cls);
    models.push({
      cls,
      app,
      model: cls.name,
      table: meta.dbTable ?? `${app}_${cls.name.toLowerCase()}`,
      meta,
      autoField: defaultAutoField(repoRoot, app),
    });
  }
  const modelByName = new Map(models.map((m) => [m.model, m]));
  for (const model of models) {
    model.fields = collectFields(model);
    model.fieldByName = new Map();
    for (const f of model.fields) {
      model.fieldByName.set(f.name, f);
      // 只有外键字段的列名是「字段名 + _id」，才登记这个别名。给所有字段都登记会盖住同名的真实字段：
      // Owner 里的虚拟字段 owner（GenericForeignKey）的别名 owner_id 就会盖掉真实的 owner_id 列
      if ((f.kind === "fk" || f.kind === "o2o") && !model.fieldByName.has(`${f.name}_id`)) model.fieldByName.set(`${f.name}_id`, f);
    }
  }

  // Django 的字符串引用常用模型名小写（'part.parttesttemplate'），按两种大小写都查一遍
  const byLower = new Map(models.map((m) => [m.model.toLowerCase(), m]));
  function resolveTarget(model, expr) {
    if (!expr) return null;
    if (/^['"]self['"]$/.test(expr)) return model;
    const sm = /^['"]([^'"]+)['"]$/.exec(expr);
    if (sm) return modelByName.get(sm[1].split(".").pop()) ?? byLower.get(sm[1].split(".").pop().toLowerCase()) ?? null;
    return modelByName.get(expr.replace(/^.*\./, "")) ?? null;
  }
  const EXTERNAL_MODELS = {
    ContentType: { table: "django_content_type", pk: "id" },
    User: { table: "auth_user", pk: "id" },
    AUTH_USER_MODEL: { table: "auth_user", pk: "id" },
    Group: { table: "auth_group", pk: "id" },
    Permission: { table: "auth_permission", pk: "id" },
  };
  const externalTarget = (expr) => EXTERNAL_MODELS[expr?.replace(/^['"]|['"]$/g, "").replace(/^.*\./, "")];
  const pkColumnOf = (target) => {
    if (!target) return "id";
    const pk = target.fields.find((f) => f.kwargs?.primary_key === "True" || (f.kind === "o2o" && f.kwargs?.parent_link === "True"));
    return pk ? pk.column : "id";
  };

  const out = new Map();
  for (const model of models) {
    const columns = [];
    const relations = [];
    // mptt：是否继承 MPTTModel（含 InvenTreeTree），以及 MPTTMeta.parent_attr
    const treeBase = mro(model.cls).some((c) => c.bases.some((b) => /MPTTModel$/.test(b.trim())));
    const mpttMetaCls = mro(model.cls).map((c) => c.mpttMeta).find(Boolean);
    const parentAttr = mpttMetaCls?.assigns.find((a) => a.name === "parent_attr")?.value;
    const parentAttrOverridden = parentAttr !== undefined && unquote(parentAttr) !== "parent";

    for (const f of model.fields) {
      if (f.kind === "taggit") {
        relations.push(`\`${f.name}\`（django-taggit TaggableManager，经共享中间表 \`taggit_taggeditem\`，不建本表列）`);
        continue;
      }
      if (f.kind === "virtual") {
        relations.push(`\`${f.name}\`（${f.via === "GenericRelation" ? `GenericRelation ${f.raw}` : "GenericForeignKey"}，不建列）`);
        continue;
      }
      columns.push({ f, target: ["fk", "o2o"].includes(f.kind) ? resolveTarget(model, f.targetExpr) : null });
    }
    // mptt 的树列由 metaclass 追加在本模型自己的列之后；parent 列只在默认 parent 属性且未声明时注入
    if (treeBase) {
      for (const f of MPTT_FIELDS) columns.push({ f, target: null });
      if (!parentAttrOverridden && !model.fieldByName.has("parent")) {
        columns.push({ f: { name: "parent", column: "parent_id", kind: "fk", tree: true, targetExpr: "'self'", kwargs: { null: "True", on_delete: "DO_NOTHING" }, from: "django-mptt（metaclass 注入）" }, target: null, extTable: model.table, extPk: "id" });
      }
    }

    const hasPk = columns.some((c) => c.f.kind === "auto" || c.f.kwargs?.primary_key === "True" || (c.f.kind === "o2o" && c.f.kwargs?.parent_link === "True"));
    if (!hasPk) {
      columns.unshift({ f: { name: "id", column: "id", kind: "auto", kwargs: { primary_key: "True" }, type: `models.${model.autoField}(primary_key=True)`, implicit: true, from: `DEFAULT_AUTO_FIELD（${model.app} app）` }, target: null });
    }

    const { constraints = [], indexes = [], uniqueTogether = [] } = model.meta;
    const compositeUniques = [];
    for (const ut of uniqueTogether) {
      compositeUniques.push({ columns: ut.map((s) => ({ column: model.fieldByName.get(s)?.column ?? s, expr: "", desc: false })), condition: "", name: "" });
    }
    const indexEntries = [];
    for (const c of constraints) {
      const cols = constraintColumns(c, model);
      if (c.kind === "UniqueConstraint") compositeUniques.push({ columns: cols, condition: conditionText(c), name: unquote(c.kwargs.name ?? "") });
      else if (c.kind === "CheckConstraint") indexEntries.push({ name: unquote(c.kwargs.name ?? ""), columns: cols, check: conditionText(c), kind: "check" });
    }
    for (const c of indexes) {
      const cols = constraintColumns(c, model);
      let name = c.kwargs.name ? unquote(c.kwargs.name) : null;
      let nameSource = "";
      if (!name) {
        // 无名索引：查同 app 迁移里的 AddIndex（按列匹配），找不到再用公式
        name = findIndexNameInMigrations(repoRoot, model.app, cols.map((x) => x.column)) ?? metaIndexName(model.table, cols.map((x) => `${x.desc ? "-" : ""}${x.column}`));
        nameSource = "（名字由 Django 生成并冻结在迁移里）";
      }
      indexEntries.push({ name, columns: cols, kind: c.kind === "GinIndex" ? "gin" : "index", condition: conditionText(c), nameSource, fastupdate: c.kwargs.fastupdate });
    }
    // AuditLogEntry 的 Meta(AbstractLogEntry.Meta) 在源码里重新声明了 auditlog 的两个索引，按源码照录即可

    // 每列的索引标注
    const colIndex = new Map();
    const note = (col, txt) => colIndex.set(col, [...(colIndex.get(col) ?? []), txt]);
    for (const { f } of columns) {
      if (f.implicit) continue;
      // base/schema.py 的 _field_should_be_indexed：db_index 且不 unique 才建索引
      let indexed = f.kwargs?.db_index !== undefined ? f.kwargs.db_index === "True" : ["fk", "o2o"].includes(f.kind);
      const unique = f.kwargs?.unique === "True" || f.kind === "o2o";
      if (indexed && !unique) note(f.column, `\`${dbIndexName(model.table, [f.column])}\`（Django 自动建）`);
    }
    for (const u of compositeUniques) {
      if (u.columns.length === 1 && !u.condition) {
        for (const { f } of columns) if (f.column === u.columns[0].column) note(f.column, `唯一约束 \`${u.name}\``);
      }
    }
    for (const idx of indexEntries) {
      const marks = [];
      if (idx.columns.length > 1) marks.push("复合");
      if (idx.condition) marks.push(idx.kind === "check" ? "检查" : "带条件");
      if (idx.columns.some((x) => x.expr || x.desc)) marks.push("表达式");
      const label = `\`${idx.name}\`${marks.length ? `（${marks.join("，")}）` : ""}${idx.nameSource ?? ""}`;
      for (const { column } of idx.columns) {
        for (const { f } of columns) if (f.column === column) note(f.column, label);
      }
    }

    const indexNotes = [];
    for (const u of compositeUniques) {
      // 约束里的列名必须落到具体的列：解析不出来说明字段名到列名的映射有问题，不能输出 undefined
      if (u.columns.some((x) => !x.column)) problems.push(`${model.table} 的唯一约束 ${u.name || "（无名）"} 里有解析不出列名的字段`);
      if (u.columns.length > 1 || u.condition) {
        const cols = u.columns.map((x) => `\`${x.column}\``).join("、");
        const label = u.name ? ` \`${u.name}\`` : "（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）";
        indexNotes.push(`唯一约束${label}：${cols}${u.condition ? `；条件 \`${u.condition}\`` : ""}。`);
      }
    }
    for (const idx of indexEntries) {
      if (idx.kind === "check") {
        indexNotes.push(`检查约束 \`${idx.name}\`：\`${idx.check}\`。`);
        continue;
      }
      const cols = idx.columns.map((x) => `\`${x.column}\`${x.expr ? `（${x.expr}）` : ""}${x.desc ? "（DESC）" : ""}`).join("、");
      indexNotes.push(`索引 \`${idx.name}\`${idx.nameSource ?? ""}：${cols}${idx.condition ? `；条件 \`${idx.condition}\`` : ""}。`);
    }

    const defNotes = [];
    // ApiToken 继承自 rest_framework 的 Token：按快照内可核验的事实写明列的来源
    if (model.cls.bases.some((b) => /AuthToken$/.test(b.trim()))) {
      defNotes.push(
        "本表的列来自 ApiToken 自身声明加上抽象基类 rest_framework Token 的列（`created`）：`InvenTree/settings.py:345` 起的 INSTALLED_APPS 未包含 `rest_framework.authtoken`（Django 设置里也没有 AUTH_USER_MODEL，因此 user/revoked_by/issued_by 指向 `auth_user`），且 `users/migrations/0001_squashed_0015_alter_userprofile_type.py:164` 的 CreateModel 里没有 token_ptr、没有 bases。"
      );
    }
    // 外键目标必须解析出来，解析不出来报错退出，不输出占位符
    for (const { f, target, extTable } of columns) {
      if (!["fk", "o2o"].includes(f.kind)) continue;
      const ext = target ? null : extTable ? { table: extTable, pk: extPk } : externalTarget(f.targetExpr);
      if (!target && !ext) problems.push(`${model.model}.${f.name}（列 ${f.column}）：外键目标 ${f.targetExpr} 解析不出来`);
    }

    // 输出列（含 djmoney 自动生成的 *_currency 列）
    const defColumns = [];
    for (const { f, target, extTable, extPk } of columns) {
      const makeRow = (name, field, type, constraint, index, comment) => ({ name, field, type, constraint, index, comment });
      const push = (row) => defColumns.push(row);
      const comment = helpTextOf(f.kwargs ?? {});
      const parts = [];
      const isPk = f.kind === "auto" && f.kwargs?.primary_key === "True" || (f.kind === "o2o" && f.kwargs?.parent_link === "True") || f.kwargs?.primary_key === "True";
      if (isPk) parts.push("主键");
      if (f.kind === "auto") parts.push("自增");
      const nullable = f.kwargs?.null === "True";
      if (!nullable && !isPk) parts.push("非空");
      const unique = f.kwargs?.unique === "True" || f.kind === "o2o";
      if (unique && !isPk) parts.push("唯一");
      if (f.kwargs?.default !== undefined && f.kwargs.default !== "None") parts.push(`默认 \`${esc(f.kwargs.default)}\``);
      if (f.kwargs?.auto_now === "True") parts.push("自动更新时间（auto_now）");
      if (f.kwargs?.auto_now_add === "True") parts.push("自动记录创建时间（auto_now_add）");
      if (["fk", "o2o"].includes(f.kind)) {
        const ext = target ? null : externalTarget(f.targetExpr);
        const onDel = f.kwargs?.on_delete ? `（${f.kwargs.on_delete.replace(/^models\./, "")}）` : "";
        parts.push(`外键 → \`${target?.table ?? extTable ?? ext?.table ?? "?"}.${target ? pkColumnOf(target) : extPk ?? ext?.pk ?? "id"}\`${onDel}`);
      }
      const fieldType = f.name;
      push(makeRow(
        f.column,
        fieldType,
        f.type ?? (f.kind === "fk" ? (f.tree ? "TreeForeignKey" : "models.ForeignKey") : f.kind === "o2o" ? "models.OneToOneField" : "?"),
        esc(parts.join("；")),
        (colIndex.get(f.column) ?? []).join(" "),
        comment,
      ));
      if (f.isMoney) {
        // djmoney：MoneyField 自动追加 <name>_currency 列（定义照录迁移 0061_*.py）
        const curIdx = (colIndex.get(`${f.column}_currency`) ?? []).join(" ");
        push(makeRow(`${f.column}_currency`, `${f.name}_currency`, "djmoney CurrencyField(max_length=3)", esc("非空；默认 `''`；自动生成（djmoney）"), curIdx, `MoneyField \`${f.name}\` 自动生成的币种列`));
      }
    }

    const def = {
      table: model.table,
      model: model.model,
      source: { file: model.cls.file, start: model.cls.start, end: model.cls.end },
      label: `模型 \`${model.model}\``,
      columns: defColumns,
      relations,
      indexNotes,
    };
    // 迁移账本核对：模型源码与迁移账本（全部迁移回放后的最终状态）之间的列漂移，只陈述事实。
    // 对比基准是 defColumns 的「字段名」（含 djmoney 合成的 *_currency）；账本完全没有这个模型时
    // （跨 app 迁移的模型，如 pricing），不产漂移备注。
    {
      const replay = model.app ? replayModelFields(repoRoot, model.app, model.model.toLowerCase()) : null;
      if (replay?.sawModel) {
        const extractedNames = new Set(defColumns.map((c) => c.field));
        const virt = (expr) => /ManyToManyField\(|TaggableManager\(|GenericRelation\(/.test(expr);
        const migrationOnly = replay.order.filter((n) => {
          const rf = replay.fields.get(n);
          return rf && !rf.m2m && !extractedNames.has(n) && !virt(rf.expr);
        });
        const sourceOnly = [...extractedNames].filter((n) => !replay.fields.has(n));
        if (migrationOnly.length) {
          const detail = migrationOnly.map((n) => `\`${n}\`（${replay.fields.get(n).at} 建）`).join("、");
          defNotes.push(`迁移账本核对：迁移里还建着模型源码已不声明的列 ${detail}；截至 \`${replay.latestFile}\` 的迁移账本里没有删除这些列的迁移，列清单仍按模型源码照录。`);
        }
        if (sourceOnly.length) {
          const detail = sourceOnly.map((n) => `\`${n}\``).join("、");
          defNotes.push(`迁移账本核对：模型源码已声明、截至 \`${replay.latestFile}\` 的迁移账本里还没有的列 ${detail}。`);
        }
      }
    }
    const notes = [...defNotes];
    if (model.meta.dbTable) notes.push(`表名 ${model.table} 来自 \`Meta.db_table\`（默认命名是 ${model.app}_${model.model.toLowerCase()}）。`);
    if (treeBase) notes.push(`本表还带 django-mptt 的树列（${parentAttrOverridden ? `MPTTMeta.parent_attr 指向 ${unquote(parentAttr)}，不注入 parent 列` : "parent 列由 mptt 注入"}）。`);
    if (notes.length) def.note = notes.join("");
    if (out.has(model.table)) problems.push(`两个模型对应同一张表 ${model.table}：${out.get(model.table).model} 与 ${model.model}`);
    out.set(model.table, def);
  }
  return { models, out, namesDigest, dbIndexName, metaIndexName };
}

// 无名索引名：在 app 的迁移里找 AddIndex（列集合匹配）
function findIndexNameInMigrations(repoRoot, app, columns) {
  const dir = join(repoRoot, SRC, app, "migrations");
  let files;
  try {
    files = readdirSync(dir).filter((n) => n.endsWith(".py")).sort();
  } catch {
    return null;
  }
  const wanted = columns.slice().sort().join(",");
  for (const f of files) {
    const text = readFileSync(join(dir, f), "utf8");
    for (const m of text.matchAll(/models\.Index\(([\s\S]{0,600}?)\)\),/g)) {
      const fm = /fields=\[([^\]]*)\]/.exec(m[1]);
      if (!fm) continue;
      const names = [...fm[1].matchAll(/["']([\w]+)["']/g)].map((x) => x[1]).sort().join(",");
      if (names !== wanted) continue;
      const nameM = m[1].match(/name=["']([A-Za-z0-9_]+)["']/);
      if (nameM) return nameM[1];
    }
  }
  return null;
}

// ---------- 主流程 ----------
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  let digestCheck = "";
  emit({
    project: "inventory-inventree",
    title: "InvenTree",
    typeHeader: "字段类型",
    fieldHeader: "Django 字段",
    commentHeader: "说明",
    usage: `源码根目录须是 inventree/InvenTree 在 commit ${BASELINE} 上的快照，含 src/backend/InvenTree/（tarball 解包目录即可）。`,
    intro: "表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/inventory-inventree.mjs` 从源码提取，不做概括。",
    legend: [
      "**列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`，其余列与字段同名；写 `db_column=` 或 `Meta.db_table` 时以声明为准。",
      "**Django 字段**：模型类里的字段名。继承自 abstract 基类与 mixin（`InvenTreeMetadataMixin`、`BaseInvenTreeSetting`、`Order`、`PriceBreak` 等）的字段按继承顺序排在最前面；django-mptt 由 metaclass 注入的树列（level/lft/rght/tree_id/parent）排在本模型自己的列之后。",
      `**字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、max_digits 等，类内常量已展开）。主数据库 PostgreSQL 下列类型的映射（Django 5.2）：AutoField→serial、BigAutoField→bigserial、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、BigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、TextField→text、URLField→varchar(max_length)、UUIDField→uuid、JSONField→jsonb、DateTimeField→timestamp with time zone、DateField→date、DecimalField/RoundingDecimalField→numeric(max_digits, decimal_places)、GenericIPAddressField→inet、TreeForeignKey（django-mptt）随目标主键；InvenTree 自定义字段（InvenTreeURLField、InvenTreeQuantityField 等）的类型随其 Django 基类；MoneyField（djmoney）是 numeric 并自动生成 \`<列>_currency\` 币种列；BitField 不在本项目使用。`,
      "**约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now_add`/`auto_now` 的列由 Django 在创建/保存时写入。`blank`、`validators`、`verbose_name` 只影响校验与展示，不进列清单。",
      "**索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`；ForeignKey 默认带单列索引，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`（摘要 = names_digest：对表名、列名、后缀做 MD5 取前缀）；`unique_together` 生成无名的唯一约束。复合、带条件、表达式索引在「索引明细」里展开列顺序与条件。",
    ],
    SECTION_SLUGS,
    source: `inventree/InvenTree（MIT）commit \`${BASELINE}\` 的 \`src/backend/InvenTree/\` 下各 app 的 \`models.py\` 与 \`generic/models/\`：各表的「来源」行给出模型类所在的文件与行号（路径相对 \`src/backend/InvenTree/\`，与全景、深读同一口径）。表名、列名、索引与约束名的派生规则移植自 InvenTree 固定的 Django 5.2（\`django/db/models/options.py\`、\`django/db/models/fields/related.py\`、\`django/db/models/indexes.py\`、\`django/db/backends/base/schema.py\`、\`django/db/backends/utils.py\`）。django-mptt（0.21.1）、djmoney、django-auditlog、rest-framework-token 注入的列与 django-auditlog Meta 里的索引，定义逐条对照本项目各 app 迁移文件的记录。`,
    extract: ({ sections, repoRoot, problems }) => {
      const { out } = buildInvenTree(repoRoot, problems);
      const mapTables = new Set(sections.flatMap((s) => s.tables));
      for (const table of mapTables) if (!out.has(table)) problems.push(`全景里的 ${table} 找不到对应的模型（表名按 Django 规则从模型类派生）`);
      for (const [table, def] of out) if (!mapTables.has(table)) problems.push(`源码里的模型 ${def.model}（表 ${table}）不在全景里`);
      if (problems.length) return new Map();
      const resultMap = new Map();
      for (const s of sections) resultMap.set(s.title, s.tables.map((t) => out.get(t)));
      return resultMap;
    },
    crossCheck: () => [digestCheck],
  });
}
