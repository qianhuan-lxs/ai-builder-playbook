#!/usr/bin/env node
// 从 Zulip 的源码里提取每张表的原始字段，写成建模库的「表结构」文件。
// 用法：
//   node skills/playbook-data-modeling/scripts/extract/im-zulip.mjs <源码根目录>
// 源码根目录是 zulip/zulip 在卡片声明的 commit 上的快照（tarball 解包即可），至少要包含
// zerver/models/、analytics/models.py、confirmation/models.py。输出写到
// references/detail/im-zulip/schema/，一个子域一个文件，子域的划分取自全景。
// 这个项目的表全部由 Django ORM 按模型类创建，所以「原始字段」就是模型类的字段声明。
// 表名、列名、索引名的派生规则，移植自 zulip 固定的 Django 5.2：
//   - 表名 = app_label + "_" + 类名小写，Meta.db_table 可覆盖（django/db/models/options.py 的 contribute_to_class）；
//   - 外键列名 = 字段名 + "_id"，db_column 可覆盖（django/db/models/fields/related.py 的 get_attname_column）；
//   - ForeignKey 默认 db_index=True，OneToOneField 强制 unique=True（related.py 的 __init__）；
//   - 字段级 db_index 建的单列索引名为 `表_列_<8 位摘要>`；unique_together 是无名的唯一约束；
//     （django/db/backends/base/schema.py 的 _create_index_name 与 column_sql/_create_unique_sql）
//   - 无名 Meta.index 由 Django 在 makemigrations 时生成名字并冻结进迁移文件
//     （django/db/models/indexes.py 的 set_name_with_model 的 5.2 形态是
//      `表名前 11 字符_首列前 7 字符_<6 位摘要>_idx`；摘要函数 names_digest 在 django/db/backends/utils.py：
//      对参数逐个做 MD5 拼接取前缀），本脚本里这类名字以迁移文件记录为准；
//   - ManyToManyField 无 through 时自动建中间表：表名 = 定义方表名_字段名，列为 id、
//     `<定义方模型名小写>_id`、`<目标模型名小写>_id`（related.py 的 create_many_to_many_intermediary_model）。
// 摘要算法用 zulip 迁移/模型里记录的三个 `表_列_<digest8>_idx` 名字核对。读全景、校验覆盖、写文件由 _shared.mjs 负责。
import { readdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { emit, esc } from "./_shared.mjs";

const BASELINE = "a33a3a5";

// 全景小节 → 文件名。有对应深读的小节用深读的文件名，其余起简短英文名。
const SECTION_SLUGS = {
  租户与组织: "realms",
  用户与身份: "users-identity",
  用户组与权限: "user-groups",
  频道与订阅: "streams-subscriptions",
  消息与扇出: "message-fanout",
  话题与可见性: "topics",
  互动与附件: "reactions-and-attachments",
  归档与保留: "archival",
  在线状态与活动: "presence-and-activity",
  审计: "audit-log",
  机器人与服务: "bots",
  组织自定义内容: "custom-content",
  通知计划: "scheduled-notifications",
  分析预聚合: "analytics-counts",
  确认链接: "confirmation",
};

// ---------- Python 词法：只为找到「语句起点」 ----------
// 返回每行的 { depth: 行首括号深度, depthEnd: 行末括号深度, inString: 该行是否在字符串里,
// indent: 行首空白宽度, isStmt: 是否可作为语句首行 }。
// 只处理这个代码库用到的语法：# 注释、' " 与三引号字符串、()[]{}。
export function lexLines(lines) {
  const info = new Array(lines.length);
  let depth = 0;
  let inString = null; // 当前未闭合字符串的引号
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
      if (c === "#") break; // 注释到行尾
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
      // 语句首行：行首不在字符串里、行首括号深度为 0、非空行且不是注释
      isStmt: !startInString && startDepth === 0 && line.trim() !== "" && !line.trim().startsWith("#"),
    };
  }
  return info;
}

// 从 start 行开始读一个平衡的表达式，返回结束行下标（含）。
function exprEnd(info, start) {
  const d = info[start].depth;
  let i = start;
  while (i < info.length - 1 && info[i].depthEnd > d) i++;
  return i;
}

const unquote = (s) => (/^[rbfu]*(['"])([\s\S]*)\1$/.exec(s.trim()) ?? [])[2] ?? s.trim();

// 去掉表达式末尾的注释（字符串里的 # 保留）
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

// 顶层逗号切分（不在括号与字符串里切）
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

// ---------- 模型类扫描 ----------
// 一个类：{ name, bases[], indent, start, end, file, assigns, meta, nested }
export function scanClasses(lines, relFile, baseLine = 0) {
  const info = lexLines(lines);
  const classes = [];
  for (let i = 0; i < lines.length; i++) {
    if (!info[i].isStmt) continue;
    const line = lines[i];
    const indent = info[i].indent;
    const cm = /^class\s+([A-Za-z_]\w*)\s*(?:\((.*)\))?\s*:\s*$/.exec(line.trim());
    if (!cm) continue;
    const cls = {
      name: cm[1],
      bases: cm[2] ? splitTop(cm[2]) : [],
      indent,
      start: baseLine + i + 1,
      end: baseLine + i + 1,
      file: relFile,
      assigns: [],
      meta: null,
      nested: [],
    };
    // 类体：到第一条 indent <= 类缩进的语句行为止
    let j = i + 1;
    while (j < lines.length) {
      if (info[j].isStmt && info[j].indent <= indent) break;
      cls.end = baseLine + j + 1;
      j++;
    }
    // 去掉末尾的空行，来源行号收在类体的最后一行上
    while (cls.end > cls.start && lines[cls.end - baseLine - 1].trim() === "") cls.end--;
    // 类体顶层赋值（缩进 = 类缩进 + 4）
    for (let k = i + 1; k < j; k++) {
      if (!info[k].isStmt || info[k].indent !== indent + 4) continue;
      const am = /^\s*([A-Za-z_]\w*)(?:\s*:\s*[^=]+?)?\s*=\s*(.*)$/.exec(lines[k]);
      if (!am) continue;
      const end = exprEnd(info, k);
      // 逐行去掉行尾注释（表达式中间的整行注释会变成空行被丢掉）
      const value = [am[2], ...lines.slice(k + 1, end + 1)]
        .map((l) => stripTrailingComment(l))
        .filter((l) => l !== "")
        .join(" ")
        .trim();
      cls.assigns.push({ name: am[1], value, line: baseLine + k + 1 });
      k = end;
    }
    // 嵌套类（Meta、Choices 枚举等）
    for (let k = i + 1; k < j; k++) {
      if (!info[k].isStmt) continue;
      const nm = /^class\s+([A-Za-z_]\w*)/.exec(lines[k].trim());
      if (!nm || info[k].indent !== indent + 4) continue;
      const nested = scanClasses(lines.slice(k, j), relFile, baseLine + k)[0];
      if (!nested) continue;
      if (nm[1] === "Meta") cls.meta = nested;
      else cls.nested.push(nested);
    }
    classes.push(cls);
  }
  return classes;
}

// Meta 里的赋值 → 选项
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

// unique_together："a","b" 或 (("a","b"),("c",)) 归一成 [["a","b"],["c"]]
function parseUniqueTogether(v) {
  const items = splitTop(v.trim().replace(/^\[/, "").replace(/\]$/, ""));
  const out = [];
  for (const item of items) {
    const fields = splitTop(item.replace(/^\(+/, "").replace(/\)+$/, "")).filter(Boolean).map(unquote);
    if (fields.length) out.push(fields);
  }
  return out;
}

// 列表字面量的顶层元素
function splitListItems(v) {
  const body = v.trim().replace(/^\[/, "").replace(/\]$/, "").trim();
  return splitTop(body);
}

// models.UniqueConstraint(...) / models.Index(...) / GinIndex(...) / UniqueConstraint(...)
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

// 约束/索引的列：字符串是字段名或 attname；表达式（Upper("subject")、F("id").desc()、Lower(F("token"))）取内层字段名
function constraintColumns(c, model) {
  const parts = [...c.positional];
  if (c.kwargs.fields) {
    const v = c.kwargs.fields.trim().replace(/^\[/, "").replace(/\]$/, "").replace(/^\(+/, "").replace(/\)+$/, "");
    parts.push(...splitTop(v));
  }
  const out = [];
  for (const p of parts) {
    const sm = /^['"]([A-Za-z_]\w*)['"]$/.exec(p);
    if (sm) {
      const f = model.fieldByName.get(sm[1]);
      out.push({ column: f ? f.column : sm[1], expr: "", desc: false });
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

// ---------- Django 5.2 的名字派生（django/db/backends/utils.py、indexes.py、base/schema.py） ----------
function namesDigest(len, ...args) {
  const h = createHash("md5");
  for (const a of args) h.update(String(a), "utf8");
  return h.digest("hex").slice(0, len);
}
const PG_MAX_NAME = 63; // django/db/backends/postgresql/base.py：max_name_length()

// schema editor 的 _create_index_name：字段级 db_index 的索引、无名唯一约束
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

// Meta.indexes 里无名 Index 的名字（indexes.py 的 set_name_with_model）
function metaIndexName(table, orderedCols, suffix = "idx") {
  const hashData = [table, ...orderedCols, suffix];
  return `${table.slice(0, 11)}_${orderedCols[0].slice(0, 7)}_${namesDigest(6, ...hashData)}_${suffix}`;
}

const EXTRA_FIELD_CLASSES = ["BitField", "SearchVectorField"];
const isFieldAssign = (a) =>
  /^models\.[A-Z]\w+\(/.test(a.value) || EXTRA_FIELD_CLASSES.some((c) => a.value.startsWith(`${c}(`));

// django.contrib 里的标准表（表名与主键列）
const EXTERNAL_MODELS = {
  ContentType: { table: "django_content_type", pk: "id" },
  Group: { table: "auth_group", pk: "id" },
  Permission: { table: "auth_permission", pk: "id" },
};
// django.contrib.auth.models 两个抽象基类带来的列（django/contrib/auth/models.py）
const ABSTRACT_BASE_USER_FIELDS = [
  { name: "password", type: "models.CharField(max_length=128)", kwargs: { max_length: "128" }, from: "django.contrib.auth.models.AbstractBaseUser" },
  { name: "last_login", type: "models.DateTimeField", kwargs: { null: "True" }, from: "django.contrib.auth.models.AbstractBaseUser" },
];
const PERMISSIONS_MIXIN_FIELDS = [
  { name: "is_superuser", type: "models.BooleanField", kwargs: { default: "False" }, from: "django.contrib.auth.models.PermissionsMixin" },
  { name: "groups", m2m: "auth_group", from: "django.contrib.auth.models.PermissionsMixin" },
  { name: "user_permissions", m2m: "auth_permission", from: "django.contrib.auth.models.PermissionsMixin" },
];

function defaultAutoField(repoRoot) {
  const text = readFileSync(join(repoRoot, "zproject/computed_settings.py"), "utf8");
  return /DEFAULT_AUTO_FIELD\s*=\s*"([^"]+)"/.exec(text)?.[1] ?? "django.db.models.BigAutoField";
}

// 没写 name 的 Meta.index：Django 在 makemigrations 时把自动生成的名字冻结进迁移文件，
// 所以真实名字以迁移里的 AddIndex 为准（按模型与字段匹配），找不到才退回 5.2 的生成公式。
function migrationIndexName(repoRoot, app, modelName, fields) {
  const dir = join(repoRoot, app, "migrations");
  let files;
  try {
    files = readdirSync(dir).filter((n) => n.endsWith(".py")).sort();
  } catch {
    return null;
  }
  const wanted = fields.slice().map((f) => f.replace(/^-/, "")).sort().join(",");
  for (const f of files) {
    const text = readFileSync(join(dir, f), "utf8");
    for (const m of text.matchAll(/model_name="([a-z0-9_]+)",\s*\n?\s*index=models\.Index\(([\s\S]{0,500}?)\)\),/g)) {
      if (m[1] !== modelName.toLowerCase()) continue;
      const fieldsM = [...m[2].matchAll(/fields=\[([^\]]*)\]/g)].at(-1);
      if (!fieldsM) continue;
      const names = [...fieldsM[1].matchAll(/"([a-z_0-9]+)"/g)].map((x) => x[1]).sort().join(",");
      if (names !== wanted) continue;
      const nameM = m[2].match(/name="([A-Za-z0-9_]+)"/);
      if (nameM) return nameM[1];
    }
  }
  return null;
}

function parseConstsFile(path) {
  try {
    const out = {};
    for (const m of readFileSync(path, "utf8").matchAll(/^([A-Z][A-Z0-9_]+)\s*=\s*(\d+)\s*$/gm)) out[m[1]] = Number(m[2]);
    return out;
  } catch {
    return {};
  }
}

// ---------- 从模型类构建表 ----------
export function buildZulip(repoRoot, problems) {
  const classFiles = readdirSync(join(repoRoot, "zerver/models"))
    .filter((d) => d.endsWith(".py") && d !== "__init__.py")
    .map((d) => ({ rel: `zerver/models/${d}`, abs: join(repoRoot, "zerver/models", d) }));
  classFiles.push({ rel: "analytics/models.py", abs: join(repoRoot, "analytics/models.py") });
  classFiles.push({ rel: "confirmation/models.py", abs: join(repoRoot, "confirmation/models.py") });
  classFiles.sort((a, b) => a.rel.localeCompare(b.rel));

  const classes = [];
  const moduleConsts = new Map(Object.entries(parseConstsFile(join(repoRoot, "zerver/models/constants.py"))));
  for (const f of classFiles) {
    const text = readFileSync(f.abs, "utf8");
    classes.push(...scanClasses(text.split("\n"), f.rel));
    const lines = text.split("\n");
    const info = lexLines(lines);
    for (let i = 0; i < lines.length; i++) {
      if (!info[i].isStmt || info[i].indent !== 0) continue;
      const m = /^([A-Z][A-Z0-9_]+)\s*=\s*(-?\d+)\s*$/.exec(lines[i]);
      if (m) moduleConsts.set(m[1], Number(m[2]));
    }
  }
  const byName = new Map(classes.map((c) => [c.name, c]));

  const isModel = (cls) => {
    if (!cls?.bases?.length) return false;
    if (cls.bases.some((b) => /(^|\.)models\.Model$/.test(b.trim()))) return true;
    return cls.bases.some((b) => {
      const name = b.trim().replace(/^.*\./, "");
      return byName.get(name) ? isModel(byName.get(name)) : ["AbstractBaseUser", "PermissionsMixin"].includes(name);
    });
  };
  // abstract 只看自己的 Meta（Django 不继承 abstract）
  const abstractOf = (cls) => (cls.meta ? parseMeta(cls.meta).abstract === true : false);

  // C3 线性化（只覆盖本代码库用到的继承形态）
  const mro = (cls, seen = new Set()) => {
    if (!cls || seen.has(cls.name)) return [];
    seen.add(cls.name);
    const out = [cls];
    const seqs = cls.bases.map((b) => mro(byName.get(b.trim().replace(/^.*\./, "")), seen)).filter((s) => s.length);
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
    return out;
  };

  // Meta 继承：本类没有 Meta 时用 abstract 父类的；class Meta(Parent.Meta) 时合并父选项
  function inheritMeta(cls) {
    const own = cls.meta ? parseMeta(cls.meta) : null;
    if (cls.meta && cls.meta.bases.length) {
      const baseName = cls.meta.bases[0].trim().replace(/^.*\./, "").replace(/\.Meta$/, "");
      const src = byName.get(baseName);
      if (src?.meta) {
        const parent = inheritMeta(src);
        return {
          ...parent,
          ...own,
          abstract: false,
          constraints: own?.constraints ?? parent.constraints,
          indexes: own?.indexes ?? parent.indexes,
          uniqueTogether: own?.uniqueTogether ?? parent.uniqueTogether,
        };
      }
    }
    if (own) return own;
    for (const b of cls.bases) {
      const parent = byName.get(b.trim()) ? inheritMeta(byName.get(b.trim())) : null;
      if (parent?.abstract) return { ...parent, abstract: false };
    }
    return {};
  }

  const autoField = defaultAutoField(repoRoot).split(".").pop(); // BigAutoField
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
    });
  }
  const modelByName = new Map(models.map((m) => [m.model, m]));

  function findClassConst(cls, name) {
    for (const c of mro(cls)) {
      const hit = c.assigns.find((a) => a.name === name && /^-?\d+$/.test(a.value));
      if (hit) return Number(hit.value);
    }
    return undefined;
  }
  const resolveInt = (expr, model) => {
    if (/^-?\d+$/.test(expr)) return Number(expr);
    if (/^[A-Z][A-Z0-9_]*$/.test(expr)) {
      const v = findClassConst(model.cls, expr) ?? moduleConsts.get(expr);
      return v !== undefined ? v : expr;
    }
    return expr;
  };
  function renderType(fieldClass, kwargs, model) {
    const bits = [];
    for (const key of ["max_length", "max_digits", "decimal_places", "base_field"]) {
      if (kwargs[key] !== undefined) bits.push(`${key}=${resolveInt(kwargs[key], model)}`);
    }
    if (kwargs.choices !== undefined) bits.push(`choices=${kwargs.choices}`);
    if (EXTRA_FIELD_CLASSES.includes(fieldClass)) return bits.length ? `${fieldClass}(${bits.join(", ")})` : fieldClass;
    return bits.length ? `models.${fieldClass}(${bits.join(", ")})` : `models.${fieldClass}`;
  }

  function parseField(a, cls, model) {
    const km = /^(?:models\.)?([A-Za-z]\w*)\(([\s\S]*)\)$/.exec(a.value);
    const fieldClass = km[1];
    const kwargs = {};
    const positional = [];
    for (const p of splitTop(km[2])) {
      const pm = /^([A-Za-z_]\w*)\s*=\s*([\s\S]*)$/.exec(p);
      if (pm) kwargs[pm[1]] = pm[2].trim();
      else positional.push(p.trim());
    }
    const field = { name: a.name, kwargs, cls: cls.name, line: a.line };
    if (fieldClass === "ManyToManyField") {
      field.kind = "m2m";
      field.targetExpr = kwargs.to ?? positional[0];
      field.through = kwargs.through ? unquote(kwargs.through) : null;
      return field;
    }
    if (fieldClass === "GenericRelation" || fieldClass === "GenericForeignKey") {
      field.kind = "virtual";
      field.via = fieldClass;
      field.raw = a.value;
      return field;
    }
    if (fieldClass === "ForeignKey" || fieldClass === "OneToOneField") {
      field.kind = fieldClass === "OneToOneField" ? "o2o" : "fk";
      field.targetExpr = kwargs.to ?? positional[0];
      field.column = kwargs.db_column ? unquote(kwargs.db_column) : `${a.name}_id`; // related.py 的 get_attname_column
      return field;
    }
    field.kind = /AutoField$/.test(fieldClass) ? "auto" : "field";
    field.column = kwargs.db_column ? unquote(kwargs.db_column) : a.name;
    field.type = renderType(fieldClass, kwargs, model);
    return field;
  }

  function collectFields(model) {
    // reversed(MRO)：abstract 基类与 mixin 的字段在前（Django 按 MRO 收集字段）
    const chain = mro(model.cls).slice().reverse();
    const fields = [];
    const seen = new Map();
    const addExternal = (extBases, decl) => {
      // django.contrib.auth 的两个抽象基类按 MRO 顺序（bases 反序）插到该类自己的字段之前
      const ext = [];
      for (const b of [...decl.bases].reverse()) {
        const name = b.trim();
        if (name === "AbstractBaseUser") ext.push(...ABSTRACT_BASE_USER_FIELDS.map((f) => ({ ...f, kind: "field" })));
        if (name === "PermissionsMixin") ext.push(...PERMISSIONS_MIXIN_FIELDS.map((f) => ({ ...f, kind: f.m2m ? "m2m" : "field" })));
      }
      for (const f of ext) {
        if (seen.has(f.name)) continue;
        seen.set(f.name, fields.length);
        fields.push(f.m2m ? { ...f, kind: "m2m", target: { table: f.m2m, model: f.m2m.split("_").pop() } } : { ...f, column: f.name });
      }
    };
    for (const cls of chain) {
      // 多表继承：具体父模型（如 UserGroup）的字段存在父表里，不复制到子表；只有 abstract 基类与外部的
      // django.contrib.auth 基类才贡献列
      if (cls !== model.cls && !abstractOf(cls)) continue;
      addExternal(null, cls);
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
    return fields;
  }

  // 第一遍：解析每个模型的字段（FK 目标稍后解析）
  for (const model of models) {
    model.fields = collectFields(model);
    model.fieldByName = new Map();
    for (const f of model.fields) {
      model.fieldByName.set(f.name, f);
      model.fieldByName.set(`${f.name}_id`, f);
    }
  }

  function resolveTarget(model, expr) {
    if (!expr) return null;
    if (/^['"]self['"]$/.test(expr)) return model;
    const sm = /^['"]([^'"]+)['"]$/.exec(expr);
    if (sm) return modelByName.get(sm[1].split(".").pop()) ?? null;
    return modelByName.get(expr.replace(/^.*\./, "")) ?? null;
  }
  const externalTarget = (expr) => EXTERNAL_MODELS[expr?.replace(/^['"]|['"]$/g, "").replace(/^.*\./, "")];
  function pkColumnOf(target) {
    if (!target) return "id";
    const pk = target.fields.find((f) => f.kwargs?.primary_key === "True" || (f.kind === "o2o" && f.kwargs?.parent_link === "True"));
    return pk ? pk.column : "id";
  }
  function tableOfThrough(ref, app) {
    const name = ref.replace(/^['"]|['"]$/g, "").split(".").pop();
    return modelByName.get(name)?.table ?? `${app}_${name.toLowerCase()}`;
  }

  const out = new Map();
  for (const model of models) {
    const columns = [];
    const relations = [];
    for (const f of model.fields) {
      if (f.kind === "m2m") {
        const target = f.target ?? resolveTarget(model, f.targetExpr);
        const throughTable = f.through ? tableOfThrough(f.through, model.app) : `${model.table}_${f.name}`;
        const detail = f.through
          ? `，through \`${throughTable}\``
          : `，自动中间表 \`${throughTable}\`（\`${model.model.toLowerCase()}_id\`、\`${target ? target.model.toLowerCase() : "?"}_id\`）`;
        relations.push(`\`${f.name}\` → \`${f.target?.table ?? target?.table ?? externalTarget(f.targetExpr)?.table ?? "?"}\`${detail}${f.from ? `（来自 ${f.from}）` : ""}`);
        continue;
      }
      if (f.kind === "virtual") {
        relations.push(`\`${f.name}\`（${f.via === "GenericRelation" ? `GenericRelation ${f.raw}` : "GenericForeignKey"}，不建列）`);
        continue;
      }
      columns.push({ f, target: ["fk", "o2o"].includes(f.kind) ? resolveTarget(model, f.targetExpr) : null });
    }
    // 自动主键（options.py 的 _prepare：没有显式主键时补 id）
    const hasPk = columns.some((c) => c.f.kind === "auto" || c.f.kwargs.primary_key === "True" || (c.f.kind === "o2o" && c.f.kwargs.parent_link === "True"));
    if (!hasPk) {
      columns.unshift({ f: { name: "id", column: "id", kind: "auto", kwargs: { primary_key: "True" }, type: `models.${autoField}(primary_key=True)`, implicit: true }, target: null });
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
      let generated = !c.kwargs.name;
      let nameSource = "";
      if (!name) {
        name = migrationIndexName(repoRoot, model.app, model.model, cols.map((x) => x.column));
        if (name) {
          generated = false;
          nameSource = "（名字取自迁移文件里 Django 冻结的生成名）";
        } else {
          name = metaIndexName(model.table, cols.map((x) => `${x.desc ? "-" : ""}${x.column}`));
          nameSource = "（名字由 Django 5.2 公式生成）";
        }
      }
      indexEntries.push({ name, columns: cols, kind: c.kind === "GinIndex" ? "gin" : "index", condition: conditionText(c), generated, nameSource, fastupdate: c.kwargs.fastupdate });
    }

    // 每列的索引标注
    const colIndex = new Map();
    const note = (col, txt) => colIndex.set(col, [...(colIndex.get(col) ?? []), txt]);
    for (const { f } of columns) {
      if (f.implicit) continue;
      // base/schema.py 的 _field_should_be_indexed：db_index 且不 unique 才建索引
      let indexed = f.kwargs.db_index !== undefined ? f.kwargs.db_index === "True" : ["fk", "o2o"].includes(f.kind);
      const unique = f.kwargs.unique === "True" || f.kind === "o2o";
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
      if (idx.kind === "gin") marks.push("GIN");
      const label = `\`${idx.name}\`${marks.length ? `（${marks.join("，")}）` : ""}${idx.nameSource ?? (idx.generated ? "（名字由 Django 5.2 公式生成）" : "")}`;
      for (const { column } of idx.columns) {
        for (const { f } of columns) if (f.column === column) note(f.column, label);
      }
    }

    const indexNotes = [];
    for (const u of compositeUniques) {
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
      indexNotes.push(`索引 \`${idx.name}\`${idx.kind === "gin" ? "（GIN）" : ""}${idx.nameSource ?? ""}：${cols}${idx.condition ? `；条件 \`${idx.condition}\`` : ""}${idx.fastupdate ? `；fastupdate=${idx.fastupdate}` : ""}。`);
    }

    const defColumns = columns.map(({ f, target }) => {
      const parts = [];
      const isPk = f.kind === "auto" && f.kwargs.primary_key === "True" || (f.kind === "o2o" && f.kwargs.parent_link === "True") || f.kwargs.primary_key === "True";
      if (isPk) parts.push("主键");
      if (f.kind === "auto") parts.push("自增");
      const nullable = f.kwargs.null === "True";
      if (!nullable && !isPk) parts.push("非空");
      const unique = f.kwargs.unique === "True" || f.kind === "o2o";
      if (unique && !isPk) parts.push("唯一");
      if (f.kwargs.default !== undefined && f.kwargs.default !== "None") parts.push(`默认 \`${esc(f.kwargs.default)}\``);
      if (f.kwargs.db_default !== undefined) parts.push(`默认 \`${esc(f.kwargs.db_default)}\`（数据库层默认）`);
      if (f.kwargs.auto_now === "True") parts.push("自动更新时间（auto_now）");
      if (f.kwargs.auto_now_add === "True") parts.push("自动记录创建时间（auto_now_add）");
      if (["fk", "o2o"].includes(f.kind)) {
        const ext = target ? null : externalTarget(f.targetExpr);
        const onDel = f.kwargs.on_delete ? `（${f.kwargs.on_delete.replace(/^models\./, "")}）` : "";
        parts.push(`外键 → \`${target?.table ?? ext?.table ?? "?"}.${target ? pkColumnOf(target) : ext?.pk ?? "id"}\`${onDel}`);
      }
      return {
        name: f.column,
        field: f.name,
        type: f.type ?? (f.kind === "fk" ? "models.ForeignKey" : f.kind === "o2o" ? "models.OneToOneField" : "?"),
        constraint: esc(parts.join("；")),
        index: (colIndex.get(f.column) ?? []).join(" "),
      };
    });

    const def = {
      table: model.table,
      model: model.model,
      source: { file: model.cls.file, start: model.cls.start, end: model.cls.end },
      label: `模型 \`${model.model}\``,
      columns: defColumns,
      relations,
      indexNotes,
    };
    if (model.meta.dbTable) def.note = `表名 ${model.table} 来自 \`Meta.db_table\`（默认命名是 ${model.app}_${model.model.toLowerCase()}）。`;
    if (out.has(model.table)) problems.push(`两个模型对应同一张表 ${model.table}：${out.get(model.table).model} 与 ${model.model}`);
    out.set(model.table, def);
  }
  return { models, out, namesDigest, dbIndexName, metaIndexName };
}

// ---------- 主流程 ----------
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  let digestCheck = "";
  emit({
    project: "im-zulip",
    title: "Zulip",
    typeHeader: "字段类型",
    fieldHeader: "Django 字段",
    usage: `源码根目录须是 zulip/zulip 在 commit ${BASELINE} 上的快照，含 zerver/models/、analytics/models.py、confirmation/models.py（tarball 解包目录即可）。`,
    intro: "表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/im-zulip.mjs` 从源码提取，不做概括。",
    legend: [
      "**列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`，其余列与字段同名；写 `db_column=` 或 `Meta.db_table` 时以声明为准。",
      "**Django 字段**：模型类里的字段名。继承自 abstract 基类（含 Django 自带的 `AbstractBaseUser` / `PermissionsMixin`）的字段按继承顺序排在最前面。",
      `**字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、choices 等，类内常量已展开成数值）。主数据库 PostgreSQL 下列类型的映射（Django 5.2，\`django/db/backends/postgresql/base.py\`）：AutoField→serial、BigAutoField→bigserial、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、PositiveBigIntegerField→bigint、BigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、EmailField→varchar(254)、URLField→varchar(max_length)、TextField→text、UUIDField→uuid、JSONField→jsonb、DateTimeField→timestamp with time zone、BinaryField→bytea、SearchVectorField→tsvector、BitField（django-bitfield）→bigint；外键列的类型随目标表的主键。`,
      "**约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now=True` 的列在每次保存时由 Django 写入。`blank`、`validators`、`related_name` 只影响校验与查询，不进列清单。",
      "**索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`；ForeignKey 默认带单列索引，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`；没有写 name 的 Meta.index 的名字在 makemigrations 时生成并冻结进迁移文件，本清单以迁移记录为准；两种摘要都是 names_digest（对表名、列名、后缀依次做 MD5 取前缀）；`unique_together` 生成无名的唯一约束。复合、带条件、表达式索引在「索引明细」里展开列顺序与条件。",
    ],
    SECTION_SLUGS,
    source: `zulip/zulip（Apache-2.0）commit \`${BASELINE}\` 的 \`zerver/models/\`、\`analytics/models.py\`、\`confirmation/models.py\`：各表的「来源」行给出模型类所在的文件与行号。表名、列名、索引与约束名的派生规则移植自 zulip 固定的 Django 5.2（\`django/db/models/options.py\`、\`django/db/models/fields/related.py\`、\`django/db/models/indexes.py\`、\`django/db/backends/base/schema.py\`、\`django/db/backends/utils.py\`）。`,
    extract: ({ sections, repoRoot, problems }) => {
      const { out } = buildZulip(repoRoot, problems);
      const mapTables = new Set(sections.flatMap((s) => s.tables));
      for (const table of mapTables) if (!out.has(table)) problems.push(`全景里的 ${table} 找不到对应的模型（表名按 Django 规则从模型类派生）`);
      for (const [table, def] of out) if (!mapTables.has(table)) problems.push(`源码里的模型 ${def.model}（表 ${table}）不在全景里`);
      if (problems.length) return new Map();
      // names_digest 摘要算法的校验线索：zulip 自己的三个索引名里嵌着 `表_列_<digest8>` 的摘要
      //（analytics/migrations/0008_add_count_indexes.py 与 models.py 记录一致），逐个核对
      const anchors = [
        ["analytics_realmcount", ["property", "end_time"], "analytics_realmcount_property_end_time_3b60396b_idx"],
        ["analytics_usercount", ["property", "realm_id", "end_time"], "analytics_usercount_property_realm_id_end_time_591dbec1_idx"],
        ["analytics_streamcount", ["property", "realm_id", "end_time"], "analytics_streamcount_property_realm_id_end_time_155ae930_idx"],
      ];
      const bad = anchors.filter(([table, cols, name]) => `${table}_${cols.join("_")}_${namesDigest(8, table, ...cols)}_idx` !== name);
      if (bad.length) problems.push(`names_digest 摘要与 ${bad.length} 个迁移记录的索引名不一致：${bad.map((b) => b[2]).join("、")}`);
      digestCheck = bad.length
        ? `names_digest 摘要校验失败 ${bad.length}/3`
        : "names_digest 摘要与 3 个迁移记录的索引名一致（analytics_realmcount…3b60396b、analytics_usercount…591dbec1、analytics_streamcount…155ae930）";
      const resultMap = new Map();
      for (const s of sections) resultMap.set(s.title, s.tables.map((t) => out.get(t)));
      return resultMap;
    },
    crossCheck: () => [digestCheck],
  });
}
