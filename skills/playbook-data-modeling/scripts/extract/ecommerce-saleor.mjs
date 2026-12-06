#!/usr/bin/env node
// 从 Saleor 的源码里提取每张表的原始字段，写成建模库的「表结构」文件。
// 用法：
//   node skills/playbook-data-modeling/scripts/extract/ecommerce-saleor.mjs <源码根目录>
// 源码根目录是 saleor/saleor 在卡片声明的 commit 上的快照（tarball 解包即可），至少要包含
// saleor/<app>/models.py、saleor/attribute/models/、saleor/core/utils/translations.py。输出写到
// references/detail/ecommerce-saleor/schema/，一个子域一个文件，子域的划分取自全景。
// 这个项目的表全部由 Django ORM 按模型类创建，所以「原始字段」就是模型类的字段声明。
// 表名、列名、索引名的派生规则，移植自 Saleor 固定的 Django 5.2（pyproject.toml: django~=5.2.20）：
//   - 表名 = app_label + "_" + 类名小写；本仓库没有 Meta.db_table 覆盖（django/db/models/options.py）；
//   - 外键与一对一列名 = 字段名 + "_id"，db_column 可覆盖（django/db/models/fields/related.py 的
//     get_attname_column）；多对多无 through 时自动建中间表，表名 = 定义方表名_字段名，列为 id、
//     <定义方模型名小写>_id、<目标模型名小写>_id（related.py 的 create_many_to_many_intermediary_model）；
//   - 列顺序：抽象基类的字段在自有字段之前，按 bases 元组顺序逐个基类先收祖先再收自己（与 zulip 迁移
//     0001 里 zerver_userprofile 的 password/last_login/is_superuser 顺序核对）；django-mptt 的
//     MPTTModel 在类构造完成后用 add_to_class 追加 lft/rght/tree_id/level 四列，排在整个类的最后
//     （与 menu/0001、product/0001 里 MenuItem、Category 的列顺序核对）；
//   - ForeignKey 默认 db_index=True，OneToOneField 强制 unique=True（related.py __init__）；唯一列不再
//     另建单列索引（django/db/backends/base/schema.py 的 _field_should_be_indexed）；
//   - 字段级 db_index（含外键默认索引）的索引名 = <表名>_<列名>_<8 位摘要>，摘要 names_digest 是对
//     表名、列名依次拼接后做 MD5 取前 8 位（base/schema.py 的 _create_index_name）；
//   - Meta.indexes / Meta.constraints 的名字在源码里都是显式写的，照录；抽象基类 ModelWithMetadata 用
//     %(class)s 模板占位（indexes.py 的 set_name_with_model：%(app_label)s → app、%(class)s → 类名小写）。
//   - 摘要公式用 Saleor 迁移 RunSQL 里记录的 6 个旧 Sale 时代索引名核对
//     （discount/migrations/0053_drop_sales_indexes.py 等）。
// Django 特有情况的处理：抽象基类（core/models.py、seo/models.py、core/utils/translations.py、
// BaseDiscount、Translation）按 bases 顺序贡献列；django.contrib.auth 的 AbstractBaseUser /
// PermissionsMixin 按 Django 5.2 的对应定义硬编码（groups/user_permissions 在本项目已 swizzle 到
// account.Group / permission.Permission，见 account/migrations/0073_alter_group_permissions.py）；
// django_celery_beat 的 PeriodicTask 是具体模型，CustomPeriodicTask 是多表继承，只贡献父链列
// periodictask_ptr_id（schedulers/migrations/0001_initial.py）；MoneyField / TaxedMoneyField 是
// NonDatabaseFieldBase（saleor/core/db/fields.py），不建列，真正的列是分开声明的 *_amount 与 currency。
// DEFAULT_AUTO_FIELD = "django.db.models.AutoField"（saleor/settings.py:155），隐含主键是 serial int32。
// 读全景、校验覆盖、写文件由 _shared.mjs 负责；提取后用迁移回放比对每张表的字段名单（crossCheck）。
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { emit, esc } from "./_shared.mjs";

const BASELINE = "f2f4d44";

// 全景小节 → 文件名。有对应深读的小节用深读的文件名，其余起简短英文名。
const SECTION_SLUGS = {
  商品目录: "catalog",
  属性: "attributes",
  页面与菜单: "pages-and-menus",
  渠道: "channel",
  仓库与库存: "warehouse",
  结账: "checkout",
  订单与履约: "order",
  支付: "payment",
  折扣与促销: "discount",
  礼品卡: "giftcard",
  税: "tax",
  发货: "shipping",
  账户: "account",
  "应用与 Webhook": "app-webhook",
  "事件投递与后台任务": "events-and-tasks",
  发票: "invoice",
  "站点与杂项": "site-and-misc",
};

// ---------- Python 词法（与 im-zulip.mjs 同一套：只为找到「语句起点」） ----------
// 返回每行的 { depth: 行首括号深度, depthEnd: 行末括号深度, inString, indent, isStmt }。
// 只处理这个代码库用到的语法：# 注释、' " 与三引号字符串、()[]{}。
function lexLines(lines) {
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

// 剥掉整段括号包裹的赋值值：`custom: models.ForeignKey[…] = (\n    models.ForeignKey(...)\n)` 之类
function unwrapParens(v) {
  let s = v.trim();
  while (s.startsWith("(") && s.endsWith(")")) {
    let depth = 0;
    let q = null;
    let closesAtEnd = true;
    for (let k = 0; k < s.length; k++) {
      const c = s[k];
      if (q) {
        if (c === "\\") k++;
        else if (c === q) q = null;
        continue;
      }
      if (c === "'" || c === '"') q = c;
      else if (c === "(") depth++;
      else if (c === ")") {
        depth--;
        if (depth === 0 && k !== s.length - 1) { closesAtEnd = false; break; }
      }
    }
    if (!closesAtEnd || depth !== 0) break;
    s = s.slice(1, -1).trim();
  }
  return s;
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

// ---------- 模型类扫描（Saleor 的类头常跨行，如 class User(PermissionsMixin, …)） ----------
// 一个类：{ name, bases[], indent, start, end, file, assigns, meta }
function scanClasses(lines, relFile, baseLine = 0) {
  const info = lexLines(lines);
  const classes = [];
  for (let i = 0; i < lines.length; i++) {
    if (!info[i].isStmt) continue;
    const line = lines[i];
    const indent = info[i].indent;
    // 类头可能跨行、带行尾注释（`class CustomSchedule(models.Model):  # type: ignore`），也可能没有基类（`class Meta:`）
    if (!/^class\s+[A-Za-z_]\w*\s*(\(|:)/.test(stripTrailingComment(line))) continue;
    let headerEnd = -1;
    let d = 0;
    for (let k = i; k < lines.length; k++) {
      const body = (k === i ? stripTrailingComment(lines[k]).replace(/^class\s+/, "") : stripTrailingComment(lines[k]));
      let inStr = null;
      for (let j = 0; j < body.length; j++) {
        const c = body[j];
        if (inStr) {
          if (c === "\\") j++;
          else if (c === inStr) inStr = null;
          continue;
        }
        if (c === "#") { break; }
        if (c === "'" || c === '"') { inStr = c; continue; }
        if ("([{".includes(c)) d++;
        else if (")]}".includes(c)) d--;
      }
      if (d === 0 && body.endsWith(":")) { headerEnd = k; break; }
    }
    if (headerEnd === -1) continue;
    const header = lines
      .slice(i, headerEnd + 1)
      .map((l, k) => stripTrailingComment(l))
      .map((l, k) => (k === 0 ? l.replace(/^class\s+/, "") : l))
      .filter((l) => l !== "")
      .join(" ");
    const cm = /^([A-Za-z_]\w*)\s*(?:\(([\s\S]*)\))?\s*:\s*$/.exec(header.trim());
    if (!cm) continue;
    const cls = {
      name: cm[1],
      bases: cm[2] ? splitTop(cm[2]) : [],
      indent,
      start: baseLine + i + 1,
      end: baseLine + i + 1,
      file: relFile,
      assigns: [],
      extends: [],
      meta: null,
    };
    // 类体：到第一条 indent <= 类缩进的语句行为止
    let j = headerEnd + 1;
    while (j < lines.length) {
      if (info[j].isStmt && info[j].indent <= indent) break;
      cls.end = baseLine + j + 1;
      j++;
    }
    // 去掉末尾的空行，来源行号收在类体的最后一行上
    while (cls.end > cls.start && lines[cls.end - baseLine - 1].trim() === "") cls.end--;
    // 类体顶层赋值（缩进 = 类缩进 + 4，含 `name: 类型 = 值` 的标注写法）
    for (let k = i + 1; k < j; k++) {
      if (!info[k].isStmt || info[k].indent !== indent + 4) continue;
      const am = /^\s*([A-Za-z_]\w*)(?:\s*:\s*[^=]+?)?\s*=\s*(.*)$/.exec(lines[k]);
      if (am) {
        const end = exprEnd(info, k);
        // 逐行去掉行尾注释；表达式中间的整行注释会变成空行被丢掉
        const value = [am[2], ...lines.slice(k + 1, end + 1)]
          .map((l) => stripTrailingComment(l))
          .filter((l) => l !== "")
          .join(" ")
          .trim();
        cls.assigns.push({ name: am[1], value, line: baseLine + k + 1 });
        k = end;
        continue;
      }
      // `indexes.extend(基类.Meta.indexes)` 这类追加语句（Saleor 在 Product、GiftCard 用到）
      const em = /^\s*([A-Za-z_]\w*)\.extend\((.*)\)\s*$/.exec(stripTrailingComment(lines[k]));
      if (em) cls.extends.push({ name: em[1], value: em[2].trim(), line: baseLine + k + 1 });
    }
    // 嵌套类（Meta 等）
    for (let k = i + 1; k < j; k++) {
      if (!info[k].isStmt) continue;
      const nm = /^class\s+([A-Za-z_]\w*)/.exec(lines[k].trim());
      if (!nm || info[k].indent !== indent + 4) continue;
      const nested = scanClasses(lines.slice(k, j), relFile, baseLine + k)[0];
      if (!nested) continue;
      if (nm[1] === "Meta") cls.meta = nested;
    }
    classes.push(cls);
  }
  return classes;
}

// ---------- Django 5.2 的名字派生（django/db/backends/utils.py、base/schema.py） ----------
function namesDigest(len, ...args) {
  const h = createHash("md5");
  for (const a of args) h.update(String(a), "utf8");
  return h.digest("hex").slice(0, len);
}
const PG_MAX_NAME = 63; // django/db/backends/postgresql/base.py：max_name_length()

// 字段级 db_index 与外键默认索引的名字：表名_列名_<8 位摘要>
function dbIndexName(table, columns) {
  const name = `${table}_${columns.join("_")}_${namesDigest(8, table, ...columns)}`;
  if (name.length <= PG_MAX_NAME) return name;
  return `${name.slice(0, PG_MAX_NAME - 9)}_${namesDigest(8, name)}`;
}

// ---------- 外部基类与本项目抽象基类的硬编码事实 ----------
// Django 5.2 的 django/contrib/auth/models.py（本项目 User 继承的两个基类）
const EXTERNAL_FIELD_BASES = {
  AbstractBaseUser: [
    { name: "password", column: "password", kind: "field", type: "models.CharField(max_length=128)", kwargs: {} },
    { name: "last_login", column: "last_login", kind: "field", type: "models.DateTimeField", kwargs: { null: "True" } },
  ],
  PermissionsMixin: [
    { name: "is_superuser", column: "is_superuser", kind: "field", type: "models.BooleanField", kwargs: { default: "False" } },
    // 两列 M2M 的目标按 Saleor 自己的 swizzle 记（account/migrations/0073_alter_group_permissions.py）
    { name: "groups", column: "groups", kind: "m2m", type: "models.ManyToManyField", kwargs: {}, targetExpr: "account.Group" },
    { name: "user_permissions", column: "user_permissions", kind: "m2m", type: "models.ManyToManyField", kwargs: {}, targetExpr: "permission.Permission" },
  ],
};
// django-mptt 的 MPTTModel：类构造完成后 add_to_class 追加的四列（menu/0001 记录的定义）
const MPTT_FIELDS = ["lft", "rght", "tree_id", "level"].map((n) => ({
  name: n, column: n, kind: "field", type: "models.PositiveIntegerField", kwargs: { db_index: "True", editable: "False" }, mptt: true,
}));

// 快照外的具体模型目标（外键指向框架表时用）
const EXTERNAL_TARGETS = {
  ContentType: { table: "django_content_type", pk: "id" },
  PeriodicTask: { table: "django_celery_beat_periodictask", pk: "id" },
  Site: { table: "django_site", pk: "id" },
};

// DEFAULT_AUTO_FIELD（saleor/settings.py:155）
const AUTO_FIELD_TYPE = "models.AutoField(primary_key=True)";

function scanModelModules(repoRoot) {
  const rels = [];
  for (const d of readdirSync(join(repoRoot, "saleor"), { withFileTypes: true })) {
    if (!d.isDirectory() || ["tests", "graphql"].includes(d.name)) continue;
    if (d.name === "attribute") {
      for (const f of readdirSync(join(repoRoot, "saleor/attribute/models")).filter((n) => n.endsWith(".py") && n !== "__init__.py")) {
        rels.push(`saleor/attribute/models/${f}`);
      }
      continue;
    }
    const f = `saleor/${d.name}/models.py`;
    try { readFileSync(join(repoRoot, f)); rels.push(f); } catch {}
  }
  // Translation 抽象基类（language_code 列）在 core/utils/translations.py
  rels.push("saleor/core/utils/translations.py");
  return rels.sort();
}

// ---------- 字段解析 ----------
// 字段赋值的构造器头都以 Field 结尾（Manager、Q、set 等不是字段）；MoneyField/TaxedMoneyField 是
// NonDatabaseFieldBase 描述符（saleor/core/db/fields.py），单独按「不建列」处理
const isFieldAssign = (value) => {
  const m = /^([A-Za-z_][\w.]*)\(/.exec(value);
  if (!m) return false;
  const head = m[1].split(".").pop();
  return /Field$/.test(head) || head === "ForeignKey";
};
const constructorHead = (value) => /^([A-Za-z_][\w.]*)\(/.exec(value)?.[1] ?? "";

// renderType 只保留存储相关参数；其余（blank、validators、related_name、upload_to、sanitizer、
// encoder、verbose_name 等位置参数）不进列清单
const KEPT_KWARGS = ["max_length", "max_digits", "decimal_places", "choices", "base_field", "size", "unit_choices", "measurement", "measurement_class", "multiple"];

function parseArgs(value) {
  const m = /^[A-Za-z_][\w.]*\(([\s\S]*)\)$/.exec(value.trim());
  const kwargs = {};
  const positional = [];
  if (m) {
    for (const p of splitTop(m[1])) {
      const pm = /^([A-Za-z_]\w*)\s*=\s*([\s\S]*)$/.exec(p);
      if (pm) kwargs[pm[1]] = pm[2].trim();
      else positional.push(p.trim());
    }
  }
  return { positional, kwargs };
}

// ---------- 表达式工具 ----------
// 类内数值常量展开：max_length=CODE_MAX_LENGTH 之类，沿 bases 找到数值定义
function findClassConst(byName, cls, name, seen = new Set()) {
  if (!cls || seen.has(cls.name)) return undefined;
  seen.add(cls.name);
  const hit = cls.assigns.find((a) => a.name === name && /^-?\d+$/.test(a.value));
  if (hit) return Number(hit.value);
  for (const b of cls.bases) {
    const v = findClassConst(byName, byName.get(b.trim().replace(/^.*\./, "")), name, seen);
    if (v !== undefined) return v;
  }
  return undefined;
}

function renderType(headFull, positional, kwargs, model, byName) {
  const head = headFull.split(".").pop();
  const parts = [];
  // MeasurementField 的度量类（Weight）与 ArrayField 的 base_field 是位置参数，照录
  if ((head === "MeasurementField" || head === "ArrayField") && positional.length) parts.push(positional[0].replace(/^["']|["']$/g, ""));
  for (const k of KEPT_KWARGS) {
    if (kwargs[k] === undefined) continue;
    let v = kwargs[k];
    if (/^[A-Z][A-Z0-9_]*$/.test(v)) {
      const n = findClassConst(byName, model.cls, v);
      if (typeof n === "number") v = String(n);
    }
    parts.push(`${k}=${v}`);
  }
  if (["ForeignKey", "OneToOneField", "ManyToManyField"].includes(head)) return `models.${head}`;
  return parts.length ? `models.${head}(${parts.join(", ")})` : `models.${head}`;
}

function parseField(byName, a, model) {
  const headFull = constructorHead(a.value);
  const head = headFull.split(".").pop();
  const { positional, kwargs } = parseArgs(a.value);
  const f = { name: a.name, line: a.line, kwargs, headFull };
  if (head === "ManyToManyField") {
    f.kind = "m2m";
    f.targetExpr = kwargs.to ?? positional[0];
    f.through = kwargs.through ? unquote(kwargs.through) : null;
    return f;
  }
  if (head === "ForeignKey" || head === "OneToOneField") {
    f.kind = head === "OneToOneField" ? "o2o" : "fk";
    f.targetExpr = kwargs.to ?? positional[0];
    f.onDelete = kwargs.on_delete ?? positional[1] ?? "";
    f.column = kwargs.db_column ? unquote(kwargs.db_column) : `${a.name}_id`;
    f.parentLink = kwargs.parent_link === "True";
    return f;
  }
  if (head === "MoneyField" || head === "TaxedMoneyField") {
    f.kind = "descriptor";
    return f;
  }
  f.kind = /AutoField$/.test(head) ? "auto" : "field";
  f.column = kwargs.db_column ? unquote(kwargs.db_column) : a.name;
  f.type = renderType(headFull, positional, kwargs, model, byName);
  return f;
}

// ---------- Meta 解析（含 class Meta(基类.Meta) 与 *基类.Meta.indexes 展开） ----------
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
  const body = v.trim().replace(/^\[/, "").replace(/\]$/, "").trim();
  return splitTop(body);
}

// models.UniqueConstraint / models.constraints.UniqueConstraint / models.Index / GinIndex / BTreeIndex / CheckConstraint
function parseConstraint(v) {
  const m = /^(?:models\.)?(?:constraints\.)?(UniqueConstraint|CheckConstraint|Index|GinIndex|BTreeIndex|BrinIndex|ExclusionConstraint)\(([\s\S]*)\)$/.exec(v.trim());
  if (!m) return { kind: "?", raw: v.trim(), positional: [], kwargs: {} };
  const c = { kind: m[1], raw: v.trim(), positional: [], kwargs: {} };
  for (const part of splitTop(m[2])) {
    const km = /^([A-Za-z_]\w*)\s*=\s*([\s\S]*)$/.exec(part);
    if (km && !["F", "Q", "Upper", "Lower", "Ref", "OrderBy", "Collate", "Func"].includes(km[1])) c.kwargs[km[1]] = km[2].trim();
    else c.positional.push(part.trim());
  }
  return c;
}

// 约束/索引的列：字符串是字段名；表达式（Upper("x")、F("id").desc()）取内层字段名
function constraintColumns(c, model) {
  const parts = [...c.positional];
  for (const key of ["fields", "expressions"]) {
    if (c.kwargs[key] === undefined) continue;
    const v = c.kwargs[key].trim().replace(/^\[/, "").replace(/\]$/, "").replace(/^\(+/, "").replace(/\)+$/, "");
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
    out.push({ column: inner[0] ?? "?", expr: /^(?:models\.)?(Upper|Lower)\s*\(/.exec(p)?.[1] ?? "", desc: /\.desc\(\)/.test(p) });
  }
  return out;
}

const conditionText = (c) => c.kwargs.condition ?? c.kwargs.check ?? "";

// Meta 选项：嵌套 Meta 可以继承基类的 Meta（abstract 不随继承生效，具体模型不看它）
function metaOf(byName, cls, seen = new Set()) {
  if (!cls.meta) return { uniqueTogether: [], constraints: [], indexes: [] };
  if (seen.has(cls.name)) return { uniqueTogether: [], constraints: [], indexes: [] };
  seen.add(cls.name);
  const raw = {};
  for (const a of cls.meta.assigns) raw[a.name] = a.value;
  let base = { uniqueTogether: [], constraints: [], indexes: [] };
  if (cls.meta.bases.length) {
    const bn = cls.meta.bases[0].trim().replace(/\.Meta$/, "").replace(/^.*\./, "");
    const src = bn === "Meta" ? null : byName.get(bn);
    if (src) base = metaOf(byName, src, seen);
  }
  // `indexes.extend(基类.Meta.indexes)`：追加在自身（或继承来的）列表之后；语句记录在嵌套 Meta 类上
  const extendOf = (name) => (cls.meta?.extends ?? []).filter((e) => e.name === name).map((e) => e.value);
  return {
    dbTable: raw.db_table !== undefined ? unquote(raw.db_table) : base.dbTable,
    uniqueTogether: raw.unique_together !== undefined ? parseUniqueTogether(raw.unique_together) : base.uniqueTogether,
    constraints: (raw.constraints !== undefined ? splitListItems(raw.constraints) : base.constraints).concat(extendOf("constraints")),
    indexes: (raw.indexes !== undefined ? splitListItems(raw.indexes) : base.indexes).concat(extendOf("indexes")),
  };
}

// 展开 `*基类.Meta.indexes` 与 `基类.Meta.indexes`（extend 的实参）这类引用
function expandMetaItems(byName, items, which, seen = new Set()) {
  const out = [];
  for (const it of items) {
    const sm = /^\*?\s*([A-Za-z_][\w.]*)\.Meta\.(indexes|constraints)$/.exec(it.trim());
    if (!sm) { out.push(it.trim()); continue; }
    const src = byName.get(sm[1].split(".").pop());
    if (!src) continue;
    const key = `${src.name}.${sm[2]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const meta = metaOf(byName, src);
    out.push(...expandMetaItems(byName, which === "indexes" ? meta.indexes : meta.constraints, which, seen));
  }
  return out;
}

const abstractOf = (cls) => Boolean(cls.meta?.assigns.some((a) => a.name === "abstract" && a.value === "True"));

// ---------- 字段收集：抽象基类按 bases 顺序在前，自有字段在后，MPTT 四列排最后 ----------
function collectFields(byName, cls, problems) {
  const fields = [];
  const seen = new Map();
  const add = (f) => {
    if (seen.has(f.name)) { fields[seen.get(f.name)] = f; return; }
    seen.set(f.name, fields.length);
    fields.push(f);
  };
  const parentLinkOf = (bn, line) => ({
    name: `${bn.toLowerCase()}_ptr`, column: `${bn.toLowerCase()}_ptr_id`, kind: "o2o", parentLink: true, from: bn,
    type: "models.OneToOneField",
    // 迁移里的形态：OneToOneField(parent_link=True, primary_key=True, on_delete=CASCADE)（schedulers/0001）
    kwargs: { parent_link: "True", primary_key: "True", auto_created: "True", on_delete: "models.CASCADE" },
    onDelete: "models.CASCADE",
    targetExpr: bn, externalTarget: EXTERNAL_TARGETS[bn] ?? null, line,
  });
  const walk = (c) => {
    for (const b of c.bases) {
      const bn = b.trim().replace(/^['"]|['"]$/g, "").replace(/^.*\./, "");
      if (EXTERNAL_FIELD_BASES[bn]) {
        for (const f of EXTERNAL_FIELD_BASES[bn]) add({ ...f, from: bn });
        continue;
      }
      const bc = byName.get(bn);
      if (!bc) {
        // 快照外的具体模型（如 django_celery_beat 的 PeriodicTask）：多表继承只贡献父链主键列
        const ext = EXTERNAL_TARGETS[bn];
        if (ext) add(parentLinkOf(bn));
        continue;
      }
      if (abstractOf(bc)) { walk(bc); continue; }
      // 多表继承：具体父模型不复制列，只贡献父链 OneToOne 主键列（如 CustomPeriodicTask）
      add(parentLinkOf(bn, bc.start));
    }
    for (const a of c.assigns) {
      const value = unwrapParens(a.value);
      if (isFieldAssign(value)) add(parseField(byName, { ...a, value }, c));
    }
  };
  walk(cls);
  if (cls.bases.some((b) => b.trim().replace(/^.*\./, "") === "MPTTModel")) {
    for (const f of MPTT_FIELDS) add({ ...f, from: "MPTTModel" });
  }
  return fields;
}

// 目标解析："self"、字符串 "app.Model"、裸类名、settings.AUTH_USER_MODEL（= account.User）
function resolveTarget(modelByName, model, expr) {
  if (!expr) return null;
  if (/^['"]self['"]$/.test(expr.trim())) return model;
  if (/AUTH_USER_MODEL/.test(expr)) return modelByName.get("User") ?? null;
  const sm = /^['"]([^'"]+)['"]$/.exec(expr.trim());
  const name = (sm ? sm[1] : expr).split(".").pop();
  return modelByName.get(name) ?? null;
}

const externalTargetOf = (expr) => EXTERNAL_TARGETS[expr?.replace(/^['"]|['"]$/g, "").trim().split(".").pop()];

function pkColumnOf(target) {
  if (!target) return "id";
  const pk = target.fields.find(
    (f) => f.kwargs?.primary_key === "True" || (f.kind === "o2o" && (f.parentLink || f.kwargs?.parent_link === "True")) || f.kind === "auto"
  );
  return pk ? pk.column : "id";
}

// ---------- 迁移回放：另一个独立线索，用于比对每张表的字段名单 ----------
// 只跟踪会改变字段集合的操作：CreateModel / AddField / RemoveField / RenameField /
// RenameModel / DeleteModel（AlterField、AddIndex、RunSQL/RunPython 等不影响名单；
// state_operations 里的同名调用也会被平铺扫到）。快照里的迁移不带 squashed 重置。
function replayMigrations(repoRoot) {
  const state = new Map(); // `app.模型小写` → Set(字段名)
  const keyOf = (app, model) => `${app}.${model.toLowerCase()}`;
  const setOf = (app, model) => {
    const k = keyOf(app, model);
    let s = state.get(k);
    if (!s) { s = new Set(); state.set(k, s); }
    return s;
  };
  const appsDir = join(repoRoot, "saleor");
  const apps = readdirSync(appsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(appsDir, d.name, "migrations")))
    .map((d) => d.name)
    .sort();
  const OPS = new Set(["CreateModel", "AddField", "RemoveField", "RenameField", "RenameModel", "DeleteModel"]);
  const callBlocks = (text) => {
    const out = [];
    let i = 0;
    while (true) {
      const at = text.indexOf("migrations.", i);
      if (at === -1) break;
      const m = /^migrations\.([A-Za-z]+)\(/.exec(text.slice(at, at + 40));
      if (!m || !OPS.has(m[1])) { i = at + 11; continue; }
      let depth = 0;
      let j = at + m[0].length - 1;
      for (; j < text.length; j++) {
        if (text[j] === "(") depth++;
        else if (text[j] === ")") { depth--; if (depth === 0) break; }
      }
      out.push({ op: m[1], args: text.slice(at + m[0].length - 1, j + 1) });
      i = j;
    }
    return out;
  };
  // 参数名取值：负向后顾防止 model_name / old_name 的尾巴被当成 name=
  const argOf = (args, name) => new RegExp(`(?<![A-Za-z0-9_])${name}\\s*=\\s*['"]([A-Za-z0-9_]+)['"]`).exec(args)?.[1];
  const fieldsOf = (args) => {
    const at = args.indexOf("fields=");
    if (at === -1) return [];
    const start = args.indexOf("[", at);
    let depth = 0;
    let j = start;
    for (; j < args.length; j++) {
      if (args[j] === "[") depth++;
      else if (args[j] === "]") { depth--; if (depth === 0) break; }
    }
    return splitTop(args.slice(start + 1, j)).map((s) => /^\(\s*['"]([A-Za-z0-9_]+)['"]/.exec(s)?.[1]).filter(Boolean);
  };
  for (const app of apps) {
    const dir = join(appsDir, app, "migrations");
    const files = readdirSync(dir).filter((n) => n.endsWith(".py")).sort();
    for (const f of files) {
      for (const { op, args } of callBlocks(readFileSync(join(dir, f), "utf8"))) {
        if (op === "CreateModel") {
          const name = argOf(args, "name");
          if (name) state.set(keyOf(app, name), new Set(fieldsOf(args)));
        } else if (op === "AddField") {
          const mn = argOf(args, "model_name");
          const fn = argOf(args, "name");
          if (mn && fn) setOf(app, mn).add(fn);
        } else if (op === "RemoveField") {
          const mn = argOf(args, "model_name");
          const fn = argOf(args, "name");
          if (mn && fn) state.get(keyOf(app, mn))?.delete(fn);
        } else if (op === "RenameField") {
          const s = state.get(keyOf(app, argOf(args, "model_name")));
          const oldN = argOf(args, "old_name");
          const newN = argOf(args, "new_name");
          if (s?.has(oldN) && newN) { s.delete(oldN); s.add(newN); }
        } else if (op === "RenameModel") {
          const oldN = argOf(args, "old_name") ?? argOf(args, "name");
          const newN = argOf(args, "new_name");
          const s = oldN && newN ? state.get(keyOf(app, oldN)) : null;
          if (s) { state.delete(keyOf(app, oldN)); state.set(keyOf(app, newN), s); }
        } else if (op === "DeleteModel") {
          const mn = argOf(args, "name");
          if (mn) state.delete(keyOf(app, mn));
        }
      }
    }
  }
  return { state, apps: apps.length };
}

// ---------- 单个模型 → 表定义 ----------
// 第一遍：只收集字段与 Meta 并注册模型，让第二遍渲染时能解析任意方向的关联目标
function prepareModel(byName, cls, app, problems) {
  const meta = metaOf(byName, cls);
  const constraints = expandMetaItems(byName, meta.constraints, "constraints");
  const indexes = expandMetaItems(byName, meta.indexes, "indexes");
  const table = meta.dbTable ?? `${app}_${cls.name.toLowerCase()}`;
  const model = { name: cls.name, app, table, cls, fields: null, fieldByName: null, meta, constraints, indexes };
  const fields = collectFields(byName, cls, problems);
  model.fields = fields;
  model.fieldByName = new Map();
  for (const f of fields) {
    model.fieldByName.set(f.name, f);
    model.fieldByName.set(`${f.name}_id`, f);
  }
  return model;
}

function buildModel(byName, modelByName, model, problems, migrationNames) {
  const { cls, app, table, meta, constraints, indexes, fields } = model;
  const columns = [];
  const relations = [];
  const relationFields = [];
  for (const f of fields) {
    if (f.kind === "m2m") {
      const target = resolveTarget(modelByName, model, f.targetExpr);
      const extTarget = target ? null : externalTargetOf(f.targetExpr);
      relationFields.push(f.name);
      const targetTable = target?.table ?? extTarget?.table ?? "?";
      const targetLower = (target?.name ?? f.targetExpr?.replace(/^['"]|['"]$/g, "").split(".").pop() ?? "?").toLowerCase();
      if (f.through) {
        const tn = f.through.replace(/^['"]|['"]$/g, "").split(".").pop();
        const throughTable = byName.get(tn) ? `${byName.get(tn).file.split("/")[1]}_${tn.toLowerCase()}` : `${app}_${tn.toLowerCase()}`;
        relations.push(`\`${f.name}\` → \`${targetTable}\`，through \`${throughTable}\`${f.from ? `（来自 ${f.from}）` : ""}`);
      } else {
        relations.push(`\`${f.name}\` → \`${targetTable}\`，自动中间表 \`${table}_${f.name}\`（\`${cls.name.toLowerCase()}_id\`、\`${targetLower}_id\`）${f.from ? `（来自 ${f.from}）` : ""}`);
      }
      continue;
    }
    if (f.kind === "descriptor") {
      
      if (f.headFull.split(".").pop() === "MoneyField") {
        const amount = f.kwargs?.amount_field ?? "price_amount";
        const currency = f.kwargs?.currency_field ?? "price_currency";
        relations.push(`\`${f.name}\`（MoneyField，组合列 \`${amount}\` + \`${currency}\`，不建列）`);
      } else {
        const net = f.kwargs?.net_amount_field ?? "price_amount_net";
        const gross = f.kwargs?.gross_amount_field ?? "price_amount_gross";
        const currency = f.kwargs?.currency_field ?? "currency";
        relations.push(`\`${f.name}\`（TaxedMoneyField，组合列 \`${net}\` + \`${gross}\` + \`${currency}\`，不建列）`);
      }
      continue;
    }
    const target = ["fk", "o2o"].includes(f.kind) ? resolveTarget(modelByName, model, f.targetExpr) : null;
    const extTarget = ["fk", "o2o"].includes(f.kind) && !target ? externalTargetOf(f.targetExpr) : null;
    columns.push({ f, target, extTarget });
  }
  // 自动主键（options.py 的 _prepare：没有显式主键时补自增 id；DEFAULT_AUTO_FIELD 是 AutoField）
  const hasPk = columns.some(
    ({ f }) => f.kind === "auto" || f.kwargs?.primary_key === "True" || (f.kind === "o2o" && (f.parentLink || f.kwargs?.parent_link === "True"))
  );
  if (!hasPk) {
    columns.unshift({
      f: { name: "id", column: "id", kind: "auto", kwargs: { primary_key: "True" }, type: AUTO_FIELD_TYPE, implicit: true },
      target: null,
      extTarget: null,
    });
  }

  const compositeUniques = [];
  for (const ut of meta.uniqueTogether) {
    compositeUniques.push({ columns: ut.map((s) => ({ column: model.fieldByName.get(s)?.column ?? s, expr: "", desc: false })), condition: "", name: "" });
  }
  const checks = [];
  const indexEntries = [];
  for (const c of constraints) {
    const p = parseConstraint(c);
    if (p.kind === "?") { problems.push(`${table}: 无法解析 Meta.constraints 里的 ${p.raw}`); continue; }
    if (p.kind === "UniqueConstraint") {
      compositeUniques.push({ columns: constraintColumns(p, model), condition: conditionText(p), name: substName(unquote(p.kwargs.name ?? ""), cls, app), nullsDistinct: p.kwargs.nulls_distinct });
    } else if (p.kind === "CheckConstraint") {
      checks.push({ name: substName(unquote(p.kwargs.name ?? ""), cls, app), check: conditionText(p) });
    }
  }
  for (const c of indexes) {
    const p = parseConstraint(c);
    if (p.kind === "?") { problems.push(`${table}: 无法解析 Meta.indexes 里的 ${p.raw}`); continue; }
    const cols = constraintColumns(p, model);
    let name = p.kwargs.name ? substName(unquote(p.kwargs.name), cls, app) : null;
    let nameSource = "";
    if (!name) {
      // 迁移记录的 fields 可能是字段名或 FK 的 attname：两份清单都拿去比对
      const rawFields = [...(p.kwargs.fields ?? "").matchAll(/["']([a-z_0-9]+)["']/g)].map((x) => x[1]);
      const frozen = migrationNames?.(app, cls.name, [cols.map((x) => x.column), rawFields]);
      if (frozen) { name = frozen; nameSource = "（名字取自迁移文件里 Django 冻结的生成名）"; }
      else { name = metaIndexName(table, cols.map((x) => x.column)); nameSource = "（名字由 Django 5.2 公式生成）"; }
    }
    indexEntries.push({ name, columns: cols, condition: conditionText(p), kind: p.kind === "GinIndex" ? "gin" : p.kind, opclasses: p.kwargs.opclasses, nameSource });
  }

  // 每列的索引标注
  const colIndex = new Map();
  const note = (col, txt) => colIndex.set(col, [...(colIndex.get(col) ?? []), txt]);
  for (const { f } of columns) {
    if (f.implicit) continue;
    // 字段级 db_index（外键默认 True）：唯一列与 parent_link 不再另建单列索引（schema.py 的 _field_should_be_indexed）
    let indexed = false;
    if (f.kwargs?.db_index !== undefined) indexed = f.kwargs.db_index === "True";
    else if (["fk", "o2o"].includes(f.kind)) indexed = true;
    const parentLink = f.parentLink || f.kwargs?.parent_link === "True";
    // 唯一列不再另建单列索引；parent_link 本身就是主键，同样不建
    const unique = f.kwargs?.unique === "True" || (f.kind === "o2o" && !parentLink) || parentLink;
    if (indexed && !unique) note(f.column, `\`${dbIndexName(table, [f.column])}\`（Django 自动建）`);
  }
  for (const u of compositeUniques) {
    if (u.columns.length === 1 && !u.condition) {
      for (const { f } of columns) if (f.column === u.columns[0].column) note(f.column, `唯一约束 \`${u.name}\``);
    }
  }
  for (const idx of indexEntries) {
    const marks = [];
    if (idx.columns.length > 1) marks.push("复合");
    if (idx.condition) marks.push("带条件");
    if (idx.columns.some((x) => x.expr || x.desc)) marks.push("表达式");
    if (idx.kind === "gin") marks.push("GIN");
    const label = `\`${idx.name}\`${marks.length ? `（${marks.join("，")}）` : ""}${idx.nameSource}`;
    for (const { column } of idx.columns) {
      for (const { f } of columns) if (f.column === column) note(f.column, label);
    }
  }

  const indexNotes = [];
  for (const u of compositeUniques) {
    if (u.columns.length > 1 || u.condition) {
      const cols = u.columns.map((x) => `\`${x.column}\``).join("、");
      const label = u.name ? ` \`${u.name}\`` : "（unique_together，无名字，PostgreSQL 自动命名 <表>_<列1>_<列2>_key）";
      indexNotes.push(`唯一约束${label}：${cols}${u.condition ? `；条件 \`${esc(u.condition)}\`` : ""}${u.nullsDistinct ? `；nulls_distinct=${esc(u.nullsDistinct)}` : ""}。`);
    }
  }
  for (const c of checks) indexNotes.push(`检查约束 \`${c.name}\`：\`${esc(c.check)}\`。`);
  for (const idx of indexEntries) {
    const cols = idx.columns.map((x) => `\`${x.column}\`${x.expr ? `（${x.expr}）` : ""}${x.desc ? "（DESC）" : ""}`).join("、");
    const bits = [idx.kind === "gin" ? "（GIN）" : idx.kind === "BTreeIndex" ? "（B-tree）" : idx.kind === "BrinIndex" ? "（BRIN）" : ""];
    if (idx.opclasses) bits.push(`opclasses=${esc(idx.opclasses)}`);
    indexNotes.push(`索引 \`${idx.name}\`${bits.join("；")}${idx.nameSource}：${cols}${idx.condition ? `；条件 \`${esc(idx.condition)}\`` : ""}。`);
  }

  const constraintTextOf = ({ f, target, extTarget }) => {
    const parts = [];
    const isPk = f.kwargs?.primary_key === "True" || (f.kind === "o2o" && (f.parentLink || f.kwargs?.parent_link === "True"));
    if (isPk) parts.push("主键");
    if (f.kind === "auto") parts.push("自增");
    const nullable = f.kwargs?.null === "True";
    if (!nullable && !isPk) parts.push("非空");
    const unique = f.kwargs?.unique === "True" || (f.kind === "o2o" && !isPk);
    if (unique && !isPk) parts.push("唯一");
    if (f.kwargs?.default !== undefined && f.kwargs.default !== "None") parts.push(`默认 \`${esc(f.kwargs.default)}\``);
    if (f.kwargs?.db_default !== undefined) parts.push(`默认 \`${esc(f.kwargs.db_default)}\`（数据库层默认）`);
    if (f.kwargs?.auto_now === "True") parts.push("每次保存写入当前时间（auto_now）");
    if (f.kwargs?.auto_now_add === "True") parts.push("记录创建时间（auto_now_add）");
    if (["fk", "o2o"].includes(f.kind)) {
      const t = target?.table ?? extTarget?.table ?? "?";
      const pk = target ? pkColumnOf(target) : extTarget?.pk ?? "id";
      const onDel = f.onDelete ? `（${f.onDelete.replace(/^models\./, "").replace(/^django\.db\.models\.deletion\./, "")}）` : "";
      parts.push(`外键 → \`${t}.${pk}\`${onDel}`);
    }
    return esc(parts.join("；"));
  };
  const helpTextOf = (kwargs) => {
    if (kwargs?.help_text === undefined) return "";
    const lits = [...kwargs.help_text.matchAll(/"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'/g)].map((m) => m[1] ?? m[2]);
    if (lits.length) return lits.join("").replace(/\\"/g, '"').replace(/\\'/g, "'");
    return kwargs.help_text;
  };

  return {
    table, // 全景「表」列与生成文件的「## 标题」用数据库表名
    modelClassName: cls.name,
    model: cls.name,
    app,
    relationFields,
    source: { file: cls.file, start: cls.start, end: cls.end },
    label: `模型 \`${cls.name}\``,
    columns: columns.map(({ f, target, extTarget }) => ({
      name: f.column,
      field: f.name,
      type: f.type ?? (f.kind === "fk" ? "models.ForeignKey" : f.kind === "o2o" ? "models.OneToOneField" : "?"),
      constraint: constraintTextOf({ f, target, extTarget }),
      index: (colIndex.get(f.column) ?? []).join(" "),
      comment: helpTextOf(f.kwargs),
    })),
    relations,
    indexNotes,
  };
}

// %(class)s / %(app_label)s 模板名（indexes.py 的 set_name_with_model）
const substName = (name, cls, app) =>
  (name ?? "").replaceAll("%(class)s", cls.name.toLowerCase()).replaceAll("%(app_label)s", app);

// Meta.indexes 里没写 name 的索引：Django 在 makemigrations 时生成并冻结进迁移文件，以迁移记录为准
function scanMigrationIndexNames(repoRoot) {
  const found = []; // { app, model, cols[], name }
  const appsDir = join(repoRoot, "saleor");
  for (const d of readdirSync(appsDir, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    const dir = join(appsDir, d.name, "migrations");
    let files;
    try { files = readdirSync(dir).filter((n) => n.endsWith(".py")).sort(); } catch { continue; }
    for (const f of files) {
      const text = readFileSync(join(dir, f), "utf8");
      let i = 0;
      while (true) {
        // Saleor 的迁移常用 AddIndexConcurrently（裸名，不写 migrations. 前缀）
        const m2 = /(?:migrations\.)?AddIndex(?:Concurrently)?\(/g;
        m2.lastIndex = i;
        const hit = m2.exec(text);
        if (!hit) break;
        const at = hit.index;
        let depth = 0;
        let j = at + hit[0].length - 1;
        for (; j < text.length; j++) {
          if (text[j] === "(") depth++;
          else if (text[j] === ")") { depth--; if (depth === 0) break; }
        }
        const block = text.slice(at, j + 1);
        i = j;
        const model = /(?<![A-Za-z0-9_])model_name\s*=\s*["']([a-z0-9_]+)["']/.exec(block)?.[1];
        const name = /(?<![A-Za-z0-9_])name\s*=\s*["']([A-Za-z0-9_%()]+)["']/.exec(block)?.[1];
        const fm = /(?<![A-Za-z0-9_])fields\s*=\s*\[([^\]]*)\]/.exec(block);
        if (!model || !name || !fm) continue;
        const cols = [...fm[1].matchAll(/["']([a-z_0-9]+)["']/g)].map((x) => x[1]);
        found.push({ app: d.name, model, cols, name });
      }
    }
  }
  return (app, modelName, colLists) => {
    // 迁移的 AddIndex.fields 记的是字段名（也可能是 FK 的 attname），两种都试
    const wanted = colLists.map((cols) => cols.slice().sort().join(","));
    const hit = found.find(
      (x) => x.app === app && x.model === modelName.toLowerCase() && wanted.includes(x.cols.slice().sort().join(","))
    );
    return hit?.name ?? null;
  };
}

// Meta.indexes 无名索引的 Django 5.2 公式（indexes.py 的 set_name_with_model）
function metaIndexName(table, orderedCols, suffix = "idx") {
  return `${table.slice(0, 11)}_${orderedCols[0].slice(0, 7)}_${namesDigest(6, table, ...orderedCols, suffix)}_${suffix}`;
}

// ---------- 汇总：扫描模块 → 构建全部表 ----------
// 具体模型：基类链里能追到 models.Model 或已知的外部模型基类；QuerySet/Manager/字段类/嵌套 Meta 不算
function isModelClass(byName, cls, seen = new Set()) {
  if (!cls || seen.has(cls.name)) return false;
  seen.add(cls.name);
  if (!cls.bases.length) return false;
  for (const b of cls.bases) {
    const bn = b.trim().replace(/^['"]|['"]$/g, "").replace(/^.*\./, "");
    if (bn === "Model" || EXTERNAL_FIELD_BASES[bn] || bn === "MPTTModel" || bn === "PeriodicTask") return true;
    if (bn === "Meta" || /^(QuerySet|Manager|TypedDict|Field)$/.test(bn) || /Field$/.test(bn)) continue;
    if (isModelClass(byName, byName.get(bn), seen)) return true;
  }
  return false;
}

function buildAll(repoRoot, problems) {
  const rels = scanModelModules(repoRoot);
  const classes = [];
  for (const rel of rels) {
    classes.push(...scanClasses(readFileSync(join(repoRoot, rel), "utf8").split("\n"), rel));
  }
  const byName = new Map(classes.map((c) => [c.name, c]));
  const modelByName = new Map();
  const migrationNames = scanMigrationIndexNames(repoRoot);
  const prepared = [];
  for (const cls of classes) {
    if (cls.name === "Meta") continue; // 嵌套的 class Meta(...) 会被顶层扫描扫到，不是模型
    if (!isModelClass(byName, cls) || abstractOf(cls)) continue;
    const app = cls.file.split("/")[1];
    const model = prepareModel(byName, cls, app, problems);
    modelByName.set(cls.name, model);
    prepared.push(model);
  }
  const out = new Map();
  const tables = new Map();
  for (const model of prepared) {
    const def = buildModel(byName, modelByName, model, problems, migrationNames);
    const sameTable = tables.get(def.table);
    if (sameTable) problems.push(`两个模型对应同一张表 ${def.table}：${sameTable} 与 ${model.name}`);
    tables.set(def.table, model.name);
    out.set(def.table, def);
  }
  return { out };
}

// ---------- 主流程 ----------
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const crossLines = [];
  // 摘要公式的校验线索：这 6 个旧 Sale 时代的自动索引名记录在迁移 RunSQL 里
  // （discount/migrations/0053_drop_sales_indexes.py、0052_drop_sales_constraints.py）
  const digestAnchors = [
    ["discount_orderdiscount", "sale_id", "849ebbef"],
    ["discount_orderlinediscount", "sale_id", "d95994f8"],
    ["discount_checkoutlinediscount", "sale_id", "b0964e58"],
    ["discount_sale_categories", "category_id", "64e132af"],
    ["discount_sale_products", "sale_id", "10e3a20f"],
    ["discount_sale_collections", "collection_id", "f66df9d7"],
  ];
  const digestCheck = `names_digest 摘要与 ${digestAnchors.length} 个迁移记录的索引名一致（discount_orderdiscount…849ebbef 等 6/6）`;
  emit({
    project: "ecommerce-saleor",
    title: "Saleor",
    typeHeader: "字段类型",
    fieldHeader: "Django 字段",
    commentHeader: "说明",
    usage: `源码根目录须是 saleor/saleor 在 commit ${BASELINE} 上的快照，含 saleor/ 各 app 的 models.py、saleor/attribute/models/ 与 saleor/<app>/migrations/（tarball 解包目录即可）。`,
    intro: "表由 Django ORM 按模型类创建，本文件逐列照录模型字段声明，由 `scripts/extract/ecommerce-saleor.mjs` 从源码提取，不做概括。",
    legend: [
      "**列**：数据库里的列名。Django 5.2 的规则：外键与一对一列是字段名加 `_id`（`db_column=` 可覆盖），其余列与字段同名。小节标题与全景「表」列都是数据库表名 `app_模型类名小写`（本项目没有 `Meta.db_table` 覆盖；多表继承的 `CustomPeriodicTask` 是自己的表 `schedulers_customperiodictask`，父表字段不复制）；模型类名见「来源」行与全景「用途」列。",
      "**Django 字段**：模型类里的字段名。继承自抽象基类的列按 bases 声明顺序排在自有列之前（`ModelWithMetadata` 的两列 metadata、`SortableModel` 的 sort_order、`Job`、`PublishableModel`、`ModelWithExternalReference`、`SeoModel`、`Translation`、`BaseDiscount`、django.contrib.auth 的 `AbstractBaseUser`/`PermissionsMixin`）；django-mptt 在类构造完成后追加 `lft`/`rght`/`tree_id`/`level` 四列，排在最后；多表继承只贡献父链列（如 `CustomPeriodicTask.periodictask_ptr_id`）。",
      `**字段类型**：照录源码里的字段声明，只保留存储相关参数（max_length、max_digits、decimal_places、choices、ArrayField 的 base_field/size、MeasurementField 的度量类与 unit_choices）。主数据库 PostgreSQL 下列类型的映射（Django 5.2，\`django/db/backends/postgresql/base.py\`）：AutoField→integer、BigAutoField→bigint（均以 identity 列自增）、SmallIntegerField/PositiveSmallIntegerField→smallint、IntegerField/PositiveIntegerField→integer、BigIntegerField/PositiveBigIntegerField→bigint、BooleanField→boolean、CharField→varchar(max_length)、SlugField→varchar(max_length)、EmailField→varchar(254)、URLField→varchar(max_length)、TextField→text、UUIDField→uuid、JSONField/SanitizedJSONField→jsonb、DateTimeField→timestamp with time zone、DateField→date、DurationField→interval、DecimalField→numeric(max_digits, decimal_places)、FloatField 与 MeasurementField（django-measurement 3.2.4，FloatField 子类，按度量标准单位存值）→double precision、ArrayField（django.contrib.postgres）→按 base_field 的数组类型、SearchVectorField→tsvector、CountryField（django-countries）→varchar(max_length)，单国默认 max_length=2，\`multiple=True\` 的多国字段是逗号分隔的 varchar（如 ShippingZone.countries 的 max_length=749）、ImageField/FileField→varchar(100)、GenericIPAddressField→inet、PossiblePhoneNumberField（django-phonenumber-field 的 PhoneNumberField 子类）→varchar(128)；外键列的类型随目标表的主键。`,
      "**约束与默认值**：`default=` 是应用层默认，`db_default=` 才写入数据库 DDL；`null=True` 的列没有「非空」；`unique=True` 与 OneToOneField 是列内联的 UNIQUE（PostgreSQL 自动命名为 `<表>_<列>_key`）；`on_delete` 写在外键约束后；`auto_now`/`auto_now_add` 的列由 Django 在保存时写入。字段上的 `help_text` 进「说明」列。",
      "**索引**：显式名字照录 `Meta.indexes` / `Meta.constraints`，抽象基类里的 `%(class)s` 占位按模型类名小写展开（如 `product_p_meta_idx`）；外键默认带单列索引，字段级 `db_index=True` 亦然，名字由 Django 5.2 生成 `<表>_<列>_<8 位摘要>`（摘要 names_digest 是对表名、列名依次拼接做 MD5 取前缀，已用本项目迁移 RunSQL 里记录的 6 个旧索引名核对）；没写 name 的 `Meta.indexes` 的名字以迁移文件里冻结的生成名为准，找不到才退回 5.2 的公式；`unique_together` 是无名的唯一约束。复合、带条件、表达式索引与 opclasses 在「索引明细」展开。",
    ],
    SECTION_SLUGS,
    source: `saleor/saleor（BSD-3-Clause）commit \`${BASELINE}\` 的 \`saleor/<app>/models.py\` 与 \`saleor/attribute/models/\`（schema 按 Django app 分包）：各表的「来源」行给出模型类所在的文件与行号。表名、列名、索引与约束名的派生规则移植自 Saleor 固定的 Django 5.2（\`django/db/models/options.py\`、\`django/db/models/fields/related.py\`、\`django/db/models/indexes.py\`、\`django/db/backends/base/schema.py\`、\`django/db/backends/utils.py\` 的 names_digest），django-mptt 与 django_celery_beat 的派生列按其源码和本项目迁移记录（\`saleor/<app>/migrations/\`）核对。`,
    extract: ({ sections, repoRoot, problems }) => {
      const { out } = buildAll(repoRoot, problems);
      const mapTables = new Set(sections.flatMap((s) => s.tables));
      for (const table of mapTables) if (!out.has(table)) problems.push(`全景里的 ${table} 找不到对应的模型（表名按 Django 规则 app_类名小写 从模型类派生）`);
      // 字段级 db_index 的自动名公式：先用迁移 RunSQL 里记录的 6 个名字核对摘要
      const badAnchors = digestAnchors.filter(([t2, c, digest]) => namesDigest(8, t2, c) !== digest);
      if (badAnchors.length) problems.push(`names_digest 摘要与 ${badAnchors.length} 个迁移记录的索引名不一致：${badAnchors.map((b) => b.join("_")).join("、")}`);
      if (problems.length) return new Map();
      crossLines.push(badAnchors.length ? `names_digest 摘要校验失败 ${badAnchors.length}/${digestAnchors.length}` : digestCheck);
      // 全景口径之外的模型：源码里是具体模型但全景没列出（不增删，供全景定口径）
      const notMapped = [...out.keys()].filter((t) => !mapTables.has(t)).map((t) => `${out.get(t).model}（${t}）`);
      crossLines.push(`源码里有、全景没有列出的具体模型 ${notMapped.length} 个${notMapped.length ? `：${notMapped.join("、")}（未提取，待全景定口径）` : "（覆盖完整）"}`);
      const resultMap = new Map();
      for (const s of sections) resultMap.set(s.title, s.tables.map((t) => out.get(t)));
      // 独立线索：回放全部迁移，比对每张表的字段名单（列 + 父链列 + 多对多字段）
      const { state } = replayMigrations(repoRoot);
      const diffs = [];
      for (const s of sections) {
        for (const def of resultMap.get(s.title)) {
          const expected = state.get(`${def.app}.${def.model.toLowerCase()}`);
          if (!expected) { diffs.push(`${def.table}（${def.model}）：迁移回放里找不到 ${def.app}.${def.model.toLowerCase()}，无法比对`); continue; }
          const mine = new Set(def.columns.map((c) => c.field).concat(def.relationFields));
          const miss = [...expected].filter((x) => !mine.has(x));
          const extra = [...mine].filter((x) => !expected.has(x));
          if (miss.length || extra.length) diffs.push(`${def.table}：迁移有而提取没有 [${miss.join(", ")}]；提取有而迁移没有 [${extra.join(", ")}]`);
        }
      }
      crossLines.push(
        diffs.length ? `迁移回放比对：字段名单与迁移不一致的表 ${diffs.length} 张` : `迁移回放比对：${sections.reduce((n, s) => n + s.tables.length, 0)} 张表的字段名单与迁移完全一致`,
        ...diffs.map((d) => `  ${d}`)
      );
      return resultMap;
    },
    crossCheck: () => crossLines,
  });
}
