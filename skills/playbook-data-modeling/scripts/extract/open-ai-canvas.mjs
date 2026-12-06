#!/usr/bin/env node
// 从 open-ai-canvas 的源码里提取每张表的原始字段，写成建模库的「表结构」文件。
// 用法：
//   node skills/playbook-data-modeling/scripts/extract/open-ai-canvas.mjs <源码根目录>
// 源码根目录是 ddcat-ai/open-ai-canvas 在卡片声明的 commit 上的源码，至少要包含 backend/internal/model 与
// backend/internal/database（完整克隆，或 git archive 导出的目录）。输出写到
// references/detail/ai-workbench-open-ai-canvas/schema/，一个子域一个文件，子域的划分取自全景。
// 这个仓库的表全部由 GORM AutoMigrate 按结构体创建，所以「原始字段」就是结构体定义。表名、列名、索引名的派生
// 规则，以及「结构体的哪些字段会成列」，移植自 GORM v1.31.2 的 schema/naming.go、field.go、index.go 和它依赖的
// jinzhu/inflection v1.0.0。升级 GORM 后要对照上游重新核对这几个函数。
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const BASELINE = "037b58332f972d37f3d37f5ac29c629d664079d4";
const skillDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const projectDir = join(skillDir, "references", "detail", "ai-workbench-open-ai-canvas");
const outDir = join(projectDir, "schema");
const repoRoot = resolve(process.argv[2] ?? "");
if (!process.argv[2] || !existsSync(join(repoRoot, "backend/internal/model"))) {
  console.error("用法：node skills/playbook-data-modeling/scripts/extract/open-ai-canvas.mjs <源码根目录>");
  console.error(`源码根目录须是 open-ai-canvas 在 commit ${BASELINE.slice(0, 8)} 上的源码，含 backend/internal/model 与 backend/internal/database。`);
  process.exit(2);
}

// 全景小节 → 文件名。没有深读的小节在这里起名，有深读的与深读同名。
const SECTION_SLUGS = {
  "异步任务与创作运行时": "async-tasks",
  "模型渠道与逻辑模型": "channels-and-models",
  "积分与计费": "credits-and-billing",
  "支付与订单": "payment-and-orders",
  画布: "canvas",
  "Agent 运行时与记忆": "agent-runtime",
  "MCP 连接与外部工具": "mcp",
  "媒体资源与存储": "assets-and-storage",
  "日志与统计": "logs-and-observability",
  "用户素材库": "user-library",
  "项目与生产": "projects-and-production",
  "短剧批产": "drama-batch-production",
  "电商创作": "ecommerce-creation",
  "账号与身份": "identity",
  "团队空间": "team-spaces",
  "插件与技能": "plugins-and-skills",
  "平台配置与公告": "platform-config",
  "官方素材与灵感": "official-assets-and-inspiration",
  "反馈与其他": "feedback-and-misc",
};

// ---------- GORM 命名规则的移植（schema/naming.go） ----------
const COMMON_INITIALISMS = ["API", "ASCII", "CPU", "CSS", "DNS", "EOF", "GUID", "HTML", "HTTP", "HTTPS", "ID", "IP", "JSON", "LHS", "QPS", "RAM", "RHS", "RPC", "SLA", "SMTP", "SSH", "TLS", "TTL", "UID", "UI", "UUID", "URI", "URL", "UTF8", "VM", "XML", "XSRF", "XSS"];
const INITIALISM_PAIRS = COMMON_INITIALISMS.flatMap((s) => [s, s[0] + s.slice(1).toLowerCase()]);
const lower = (c) => String.fromCharCode(c.charCodeAt(0) + 32);

// strings.Replacer：从左到右，每个位置按参数顺序取第一个匹配的模式
function replaceInitialisms(name) {
  let out = "";
  let i = 0;
  while (i < name.length) {
    let hit = false;
    for (let k = 0; k < INITIALISM_PAIRS.length; k += 2) {
      if (name.startsWith(INITIALISM_PAIRS[k], i)) {
        out += INITIALISM_PAIRS[k + 1];
        i += INITIALISM_PAIRS[k].length;
        hit = true;
        break;
      }
    }
    if (!hit) out += name[i++];
  }
  return out;
}

function toDBName(name) {
  if (!name) return "";
  const value = replaceInitialisms(name);
  let out = "";
  let lastCase = false;
  let curCase = value[0] <= "Z" && value[0] >= "A";
  for (let i = 0; i < value.length - 1; i++) {
    const v = value[i];
    const nextCase = value[i + 1] <= "Z" && value[i + 1] >= "A";
    const nextNumber = value[i + 1] >= "0" && value[i + 1] <= "9";
    if (curCase) {
      if (!(lastCase && (nextCase || nextNumber)) && i > 0 && value[i - 1] !== "_" && value[i + 1] !== "_") out += "_";
      out += lower(v);
    } else {
      out += v;
    }
    lastCase = curCase;
    curCase = nextCase;
  }
  if (curCase) {
    if (!lastCase && value.length > 1) out += "_";
    out += lower(value[value.length - 1]);
  } else {
    out += value[value.length - 1];
  }
  return out;
}

// ---------- 复数规则的移植（jinzhu/inflection v1.0.0 的 Plural） ----------
const goUpper = (s) => s.toUpperCase();
const goTitle = (s) => s[0].toUpperCase() + s.slice(1);
const PLURAL_MAPS = [];
for (const w of ["equipment", "information", "rice", "money", "species", "series", "fish", "sheep", "jeans", "police"]) {
  PLURAL_MAPS.push([new RegExp(`^(${w})$`, "i"), "$1"]);
}
for (const [s, p] of [["person", "people"], ["man", "men"], ["child", "children"], ["sex", "sexes"], ["move", "moves"], ["mombie", "mombies"]]) {
  PLURAL_MAPS.push([new RegExp(`${goUpper(s)}$`), goUpper(p)], [new RegExp(`${goTitle(s)}$`), goTitle(p)], [new RegExp(`${s}$`), p]);
}
const PLURAL_RULES = [
  ["([a-z])$", "${1}s"], ["s$", "s"], ["^(ax|test)is$", "${1}es"], ["(octop|vir)us$", "${1}i"], ["(octop|vir)i$", "${1}i"],
  ["(alias|status)$", "${1}es"], ["(bu)s$", "${1}ses"], ["(buffal|tomat)o$", "${1}oes"], ["([ti])um$", "${1}a"], ["([ti])a$", "${1}a"],
  ["sis$", "ses"], ["(?:([^f])fe|([lr])f)$", "${1}${2}ves"], ["(hive)$", "${1}s"], ["([^aeiouy]|qu)y$", "${1}ies"],
  ["(x|ch|ss|sh)$", "${1}es"], ["(matr|vert|ind)(?:ix|ex)$", "${1}ices"], ["^(m|l)ouse$", "${1}ice"], ["^(m|l)ice$", "${1}ice"],
  ["^(ox)$", "${1}en"], ["^(oxen)$", "${1}"], ["(quiz)$", "${1}zes"],
];
// Go 的替换写法是 ${1}，JavaScript 是 $1
const dollar = (s) => s.replace(/\$\{(\d+)\}/g, "$$$1");
for (let i = PLURAL_RULES.length - 1; i >= 0; i--) {
  const [find, replace] = PLURAL_RULES[i];
  PLURAL_MAPS.push([new RegExp(goUpper(find)), dollar(goUpper(replace))], [new RegExp(find), dollar(replace)], [new RegExp(find, "i"), dollar(replace)]);
}
function plural(str) {
  for (const [re, replace] of PLURAL_MAPS) if (re.test(str)) return str.replace(re, replace);
  return str;
}

// NamingStrategy.formatName：超过 64 个字符时截断并拼上 SHA-1 前 8 位
function formatName(prefix, table, name) {
  let formatted = [prefix, table, name].join("_").split(".").join("_");
  if (formatted.length > 64) formatted = formatted.slice(0, 56) + createHash("sha1").update(formatted).digest("hex").slice(0, 8);
  return formatted;
}

// ---------- Go 源码的词法与结构体提取 ----------
// 只处理这个包里用到的语法：注释、反引号与双引号字符串、标识符与数字、单字符标点。
function lex(src) {
  const toks = [];
  let i = 0;
  let line = 1;
  while (i < src.length) {
    const c = src[i];
    if (c === "\n") {
      line++;
      i++;
    } else if (c === " " || c === "\t" || c === "\r" || c === "\f" || c === "\v") {
      i++;
    } else if (c === "/" && src[i + 1] === "/") {
      while (i < src.length && src[i] !== "\n") i++;
    } else if (c === "/" && src[i + 1] === "*") {
      i += 2;
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) {
        if (src[i] === "\n") line++;
        i++;
      }
      i += 2;
    } else if (c === "`" || c === '"' || c === "'") {
      const at = line;
      const start = i++;
      while (i < src.length && src[i] !== c) {
        if (c !== "`" && src[i] === "\\") i++;
        if (src[i] === "\n") line++;
        i++;
      }
      i++;
      toks.push({ k: "str", v: src.slice(start, i), line: at });
    } else if (/[A-Za-z0-9_]/.test(c)) {
      const start = i;
      while (i < src.length && /[A-Za-z0-9_.]/.test(src[i])) i++;
      toks.push({ k: "w", v: src.slice(start, i), line });
    } else {
      toks.push({ k: "p", v: c, line });
      i++;
    }
  }
  return toks;
}

// 从 p 开始读完一个类型，返回结束位置。读不完整个字段，说明开头是字段名而不是类型。
function typeEnd(t, p) {
  const v = t[p]?.v;
  if (v === "*" || v === "chan" || v === "<-") return typeEnd(t, p + 1);
  if (v === "[") {
    let q = p + 1;
    while (q < t.length && t[q].v !== "]") q++;
    return typeEnd(t, q + 1);
  }
  if (v === "map" || v === "struct" || v === "interface") {
    const open = v === "map" ? "[" : "{";
    const close = v === "map" ? "]" : "}";
    let d = 0;
    let q = p + 1;
    for (; q < t.length; q++) {
      if (t[q].v === open) d++;
      else if (t[q].v === close && --d === 0) break;
    }
    return v === "map" ? typeEnd(t, q + 1) : q + 1;
  }
  if (v === "func") return t.length;
  if (t[p]?.k === "w") return t[p + 1]?.v === "." && t[p + 2]?.k === "w" ? p + 3 : p + 1;
  return p + 1;
}

const typeText = (t) => (t[0]?.v === "struct" ? "struct { … }" : t[0]?.v === "interface" ? "interface { … }" : t.map((x) => x.v).join(""));

// 字段以换行分隔；嵌套的花括号里的换行不算
function splitFields(body) {
  const fields = [];
  let cur = [];
  let depth = 0;
  let lastLine = -1;
  for (const t of body) {
    if (depth === 0 && cur.length && t.line !== lastLine) {
      fields.push(cur);
      cur = [];
    }
    if ("{([".includes(t.v) && t.v) depth++;
    else if ("})]".includes(t.v)) depth--;
    cur.push(t);
    lastLine = t.line;
  }
  if (cur.length) fields.push(cur);
  return fields;
}

function parseField(toks) {
  const line = toks[0].line;
  let tag = null;
  const last = toks[toks.length - 1];
  if (last.k === "str" && last.v.startsWith("`")) {
    tag = last.v;
    toks = toks.slice(0, -1);
  }
  const end = typeEnd(toks, 0);
  if (end === toks.length) return { name: null, goType: typeText(toks), tag, line, anonymous: true };
  return { name: toks[0].v, goType: typeText(toks.slice(1)), tag, line, anonymous: false };
}

function scanPackage(dir) {
  const structs = new Map(); // 结构体名 → { body, start, end, file }
  const types = new Map(); // type 名 → 底层类型的原文
  const tableNames = new Map(); // 定义了 TableName() 的结构体名 → 表名
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".go") && !f.endsWith("_test.go")).sort()) {
    const toks = lex(readFileSync(join(dir, file), "utf8"));
    for (let i = 0; i < toks.length; i++) {
      // type NAME struct { … }
      if (toks[i].v === "type" && toks[i + 1]?.k === "w" && toks[i + 2]?.v === "struct" && toks[i + 3]?.v === "{") {
        let depth = 0;
        let j = i + 3;
        for (; j < toks.length; j++) {
          if (toks[j].v === "{") depth++;
          else if (toks[j].v === "}" && --depth === 0) break;
        }
        structs.set(toks[i + 1].v, { body: toks.slice(i + 4, j), start: toks[i].line, end: toks[j].line, file });
        i = j;
        continue;
      }
      // type NAME 底层类型（非结构体）
      if (toks[i].v === "type" && toks[i + 1]?.k === "w" && toks[i + 2]?.v !== "struct") {
        const parts = [];
        let depth = 0;
        let lastLine = toks[i + 1].line;
        let j = i + 2;
        for (; j < toks.length; j++) {
          if (depth === 0 && toks[j].line !== lastLine) break;
          if ("{([".includes(toks[j].v) && toks[j].v) depth++;
          else if ("})]".includes(toks[j].v)) depth--;
          parts.push(toks[j].v);
          lastLine = toks[j].line;
        }
        types.set(toks[i + 1].v, parts.join(""));
        i = j - 1;
        continue;
      }
      // func (T) TableName() string { return "…" }
      if (toks[i].v === "func" && toks[i + 1]?.v === "(") {
        let j = i + 2;
        while (j < toks.length && toks[j].v !== ")") j++;
        const recv = toks.slice(i + 2, j).filter((t) => t.k === "w").pop()?.v;
        if (recv && toks[j + 1]?.v === "TableName" && toks[j + 2]?.v === "(" && toks[j + 3]?.v === ")") {
          let k = j + 4;
          while (k < toks.length && toks[k].v !== "{") k++;
          const ret = toks[k + 1]?.v;
          tableNames.set(recv, ret === "return" && toks[k + 2]?.k === "str" ? toks[k + 2].v.slice(1, -1) : null);
        }
      }
    }
  }
  return { structs, types, tableNames };
}

// ---------- Go 结构体标签（reflect.StructTag.Get）与 GORM 的 ParseTagSetting ----------
function structTagGet(tag, key) {
  const s = tag.slice(1, -1);
  let i = 0;
  while (i < s.length) {
    while (s[i] === " ") i++;
    const start = i;
    while (i < s.length && s[i] > " " && s[i] !== ":" && s[i] !== '"' && s[i] !== "\x7f") i++;
    if (i === start || s[i] !== ":" || s[i + 1] !== '"') break;
    const name = s.slice(start, i);
    i += 2;
    const vStart = i;
    while (i < s.length && s[i] !== '"') {
      if (s[i] === "\\") i++;
      i++;
    }
    if (i >= s.length) break;
    const quoted = s.slice(vStart - 1, i + 1);
    i++;
    if (name === key) return quoted.slice(1, -1).replace(/\\(["\\])/g, "$1");
  }
  return "";
}

function parseTagSetting(str, sep) {
  const settings = {};
  const names = [];
  const raw = str.split(sep);
  for (let i = 0; i < raw.length; i++) {
    let s = raw[i];
    while (s.endsWith("\\") && i + 1 < raw.length) s = s.slice(0, -1) + sep + raw[++i];
    names.push(s);
  }
  for (const tag of names) {
    const values = tag.split(":");
    const k = values[0].trim().toUpperCase();
    if (values.length >= 2) {
      const val = values.slice(1).join(":").split('\\"').join('"');
      settings[k] = val;
    } else if (k) {
      settings[k] = k;
    }
  }
  return settings;
}

const checkTruth = (v) => v !== undefined && v !== "" && v.toLowerCase() !== "false";

// ---------- 结构体 → 表（schema/field.go 的 ParseField 与 schema.go 的 Parse） ----------
function resolveType(ctx, text) {
  let t = text;
  for (let guard = 0; guard < 12; guard++) {
    while (t.startsWith("*")) t = t.slice(1);
    const m = /^([A-Za-z_][A-Za-z0-9_]*)$/.exec(t);
    if (m && ctx.structs.has(m[1])) return { kind: "struct", struct: m[1] };
    if (m && ctx.types.has(m[1])) {
      t = ctx.types.get(m[1]);
      continue;
    }
    break;
  }
  if (t === "time.Time" || t === "gorm.DeletedAt") return { kind: "time", deletedAt: t === "gorm.DeletedAt" };
  if (t === "[]byte" || t === "[]uint8") return { kind: "bytes" };
  if (t.startsWith("[]") || /^\[\d*\]/.test(t)) return { kind: "slice" };
  if (t.startsWith("map[")) return { kind: "map" };
  if (t.startsWith("struct")) return { kind: "struct" };
  if (t.startsWith("interface")) return { kind: "interface" };
  if (["int", "int8", "int16", "int32", "int64"].includes(t)) return { kind: "int" };
  if (["uint", "uint8", "uint16", "uint32", "uint64", "byte"].includes(t)) return { kind: "uint" };
  if (["float32", "float64"].includes(t)) return { kind: "float" };
  if (t === "bool" || t === "string") return { kind: t };
  return { kind: "other" };
}

// 单个字段：只按它自己的标签算数据类型与权限，再由调用方判断是列、关联还是嵌入的结构体。
// GORM 也是先按字段自身的标签解析，之后才把外层嵌入字段的标签复制进来，所以外层的 embedded 不会传染给内层字段。
function fieldRecord(ctx, f) {
  const s = (f.tag ? parseTagSetting(structTagGet(f.tag, "gorm"), ";") : {});
  const { kind, struct: structName, deletedAt } = resolveType(ctx, f.goType);
  let creatable = true;
  let updatable = true;
  let readable = true;
  let dataType = "";
  if (s.SERIALIZER || s.JSON) dataType = "string";
  else if (["bool", "string", "time", "bytes"].includes(kind)) dataType = kind;
  else if (["int", "uint", "float"].includes(kind)) dataType = kind;
  const gormDataType = dataType;
  if (s.TYPE) dataType = ["bool", "int", "uint", "float", "string", "time", "bytes"].includes(s.TYPE.toLowerCase()) ? s.TYPE.toLowerCase() : s.TYPE;
  const dash = (s["-"] ?? "").toLowerCase().trim();
  if (dash === "-" || dash === "all") dataType = "";
  if (s["->"] !== undefined) {
    creatable = updatable = false;
    readable = s["->"].toLowerCase() !== "false";
  }
  if (s["<-"] !== undefined && s["<-"] !== "<-") {
    creatable = s["<-"].includes("create");
    updatable = s["<-"].includes("update");
  }
  // 命名规则之外的两个隐含行为：整数主键自增，CreatedAt / UpdatedAt 自动写入
  const autoTime = gormDataType === "time" || gormDataType === "int" || gormDataType === "uint";
  return {
    name: f.name, goType: f.goType, line: f.line, tag: f.tag, s, kind, structName, deletedAt,
    creatable, updatable, readable, dataType, gormDataType,
    primaryKey: checkTruth(s.PRIMARYKEY) || checkTruth(s.PRIMARY_KEY),
    autoIncrement: checkTruth(s.AUTOINCREMENT),
    notNull: checkTruth(s["NOT NULL"]) || checkTruth(s.NOTNULL),
    unique: checkTruth(s.UNIQUE),
    hasDefault: checkTruth(s.AUTOINCREMENT) || s.DEFAULT !== undefined,
    defaultValue: s.DEFAULT ?? "",
    autoCreateTime: s.AUTOCREATETIME !== undefined ? checkTruth(s.AUTOCREATETIME) : f.name === "CreatedAt" && autoTime,
    autoUpdateTime: s.AUTOUPDATETIME !== undefined ? checkTruth(s.AUTOUPDATETIME) : f.name === "UpdatedAt" && autoTime,
    ignoreMigration: dash === "all" || dash === "migration",
  };
}

// 展开一个结构体的字段。prefix 是外层 embeddedPrefix 累加出来的列名前缀。
function collectFields(ctx, structName, out, prefix, problems) {
  for (const toks of splitFields(ctx.structs.get(structName).body)) {
    const f = parseField(toks);
    const r = { ...fieldRecord(ctx, f), prefix };
    // 匿名字段，或带 embedded 标签的结构体字段：它的字段展开成本表的列
    const embedded = r.kind === "struct" && (r.s.EMBEDDED !== undefined || (r.gormDataType !== "time" && r.gormDataType !== "bytes" && f.anonymous && (r.creatable || r.updatable || r.readable)));
    if (embedded) {
      if (!r.structName) problems.push(`${structName}.${f.name}: 匿名结构体 ${f.goType} 无法展开`);
      else collectFields(ctx, r.structName, out, prefix + (r.s.EMBEDDEDPREFIX ?? ""), problems);
      continue;
    }
    out.push(r);
  }
}

function buildTable(ctx, structName, table, problems) {
  const st = ctx.structs.get(structName);
  const fields = [];
  collectFields(ctx, structName, fields, "", problems);
  for (const f of fields) {
    // 带 column 标签的列名以标签为准，其余由字段名派生；不是列的字段（关联、被 - 忽略的）没有列名
    f.dbName = f.dataType || f.s.COLUMN ? f.prefix + (f.s.COLUMN || toDBName(f.name)) : "";
  }
  const columns = fields.filter((f) => f.dbName);
  // 主键（schema.go 的 Parse）：先找名为 id 的字段——它是显式主键，或者全表没有任何 primaryKey 标签时由它充当；
  // 找不到时，唯一的显式主键就是主键，有多个时取带自增的那个
  const explicit = columns.filter((f) => f.primaryKey);
  let prioritized = columns.find((f) => f.dbName === "id" || f.name === "id" || f.name === "ID") ?? null;
  if (prioritized && !prioritized.primaryKey && explicit.length) prioritized = null;
  if (!prioritized) prioritized = (explicit.length === 1 ? explicit[0] : explicit.find((f) => f.autoIncrement)) ?? null;
  if (prioritized) prioritized.primaryKey = true;
  // 整数主键没有写 autoIncrement 标签时，GORM 按自增处理
  if (prioritized && ["int", "uint"].includes(prioritized.gormDataType) && prioritized.s.AUTOINCREMENT === undefined) {
    prioritized.autoIncrement = true;
    prioritized.hasDefault = true;
  }
  // 索引：index 与 uniqueIndex 标签，按名字合并成复合索引
  const indexes = new Map();
  for (const f of columns) {
    for (const value of structTagGet(f.tag ?? "``", "gorm").split(";")) {
      if (!value) continue;
      const v = value.split(":");
      const k = v[0].trim().toUpperCase();
      if (k !== "INDEX" && k !== "UNIQUEINDEX") continue;
      const tag = v.slice(1).join(":");
      const settings = parseTagSetting(tag.split(",").slice(1).join(","), ",");
      let name = tag.split(",")[0];
      if (!name) name = formatName("idx", table, toDBName(settings.COMPOSITE || f.name));
      if (!indexes.has(name)) indexes.set(name, { name, fields: [], class: "", where: "", expression: "", sort: "", collate: "", length: 0, option: "", type: "" });
      const idx = indexes.get(name);
      idx.class ||= k === "UNIQUEINDEX" || settings.UNIQUE ? "UNIQUE" : "";
      idx.where ||= settings.WHERE ?? "";
      idx.expression ||= settings.EXPRESSION ?? "";
      idx.sort ||= settings.SORT ?? "";
      idx.collate ||= settings.COLLATE ?? "";
      idx.length ||= Number(settings.LENGTH) || 0;
      idx.option ||= settings.OPTION ?? "";
      idx.type ||= settings.TYPE ?? "";
      idx.fields.push({ field: f, priority: Number(settings.PRIORITY) || 10 });
    }
  }
  for (const idx of indexes.values()) {
    // 小于 12 列时 Go 的排序是插入排序，同优先级保持字段声明顺序
    idx.fields.sort((a, b) => a.priority - b.priority);
    idx.tie = idx.fields.length > 1 && idx.fields.some((x, i) => i && x.priority === idx.fields[i - 1].priority);
    for (const { field } of idx.fields) (field.indexes ??= []).push(idx);
  }
  for (const idx of indexes.values()) if (idx.class === "UNIQUE" && idx.fields.length === 1) idx.fields[0].field.unique = true;
  return { table, struct: structName, file: st.file, start: st.start, end: st.end, columns, others: fields.filter((f) => !f.dbName && (f.s["-"] ?? "") !== "-"), indexes: [...indexes.values()] };
}

// ---------- 输出 ----------
const esc = (s) => String(s).split("|").join("\\|");
const code = (s) => (s ? `\`${s}\`` : "—");

function typeTag(c) {
  const parts = [];
  if (c.s.TYPE) parts.push(`type:${c.s.TYPE}`);
  if (c.s.SIZE) parts.push(`size:${c.s.SIZE}`);
  if (c.s.PRECISION) parts.push(`precision:${c.s.PRECISION}`);
  if (c.s.SCALE) parts.push(`scale:${c.s.SCALE}`);
  return parts.length ? parts.map((p) => `\`${p}\``).join(" ") : "—";
}

function constraintText(c) {
  const parts = [];
  if (c.primaryKey) parts.push("主键");
  if (c.autoIncrement) parts.push("自增");
  if (c.notNull) parts.push("非空");
  if (c.unique) parts.push("唯一");
  if (c.hasDefault && c.defaultValue !== "" && !c.autoIncrement) parts.push(`默认 \`${c.defaultValue}\``);
  if (c.autoCreateTime) parts.push("自动记录创建时间");
  if (c.autoUpdateTime) parts.push("自动记录更新时间");
  if (c.deletedAt) parts.push("软删除标记");
  if (c.s.CHECK) parts.push(`检查 \`${c.s.CHECK}\``);
  if (!c.creatable && !c.updatable && c.readable) parts.push("只读");
  else if (c.creatable && !c.updatable) parts.push("仅创建时可写");
  else if (!c.creatable && c.updatable) parts.push("仅更新时可写");
  if (c.ignoreMigration) parts.push("不由 AutoMigrate 建");
  return parts.length ? parts.join("；") : "—";
}

function indexText(c) {
  const labels = (c.indexes ?? []).map((idx) => {
    const marks = [];
    if (idx.class === "UNIQUE") marks.push("唯一");
    if (idx.fields.length > 1) marks.push("复合");
    if (idx.where) marks.push("带条件");
    return `\`${idx.name}\`${marks.length ? `（${marks.join("，")}）` : ""}`;
  });
  return labels.length ? labels.join(" ") : "—";
}

function readObjectMap(text) {
  const sections = [];
  let cur = null;
  for (const line of text.split("\n")) {
    const h = /^## (.+?)（(\d+) 张）\s*$/.exec(line);
    if (h) {
      cur = { title: h[1], declared: Number(h[2]), tables: [], links: [] };
      sections.push(cur);
    } else if (/^## /.test(line)) cur = null;
    if (!cur) continue;
    const row = /^\|\s*[*`]?([a-z_][a-z0-9_]*)[*`]?\s*\|/.exec(line);
    if (row) cur.tables.push(row[1]);
    for (const m of line.matchAll(/\]\(([A-Za-z0-9_-]+\.md)\)/g)) if (!cur.links.includes(m[1])) cur.links.push(m[1]);
  }
  return sections;
}

function tableMd(t) {
  const out = [`## ${t.table}`, ""];
  out.push(`来源：\`backend/internal/model/${t.file}:${t.start}-${t.end}\`（结构体 \`${t.struct}\`），${t.columns.length} 列。`, "");
  if (t.columns.length) {
    out.push("| 列 | Go 字段 | Go 类型 | 类型标签 | 约束与默认值 | 索引 |", "| --- | --- | --- | --- | --- | --- |");
    for (const c of t.columns) {
      out.push(`| \`${c.dbName}\` | \`${c.name}\` | \`${esc(c.goType)}\` | ${typeTag(c)} | ${esc(constraintText(c))} | ${indexText(c)} |`);
    }
  }
  // 单列普通索引已在表里逐列标出；这里只列需要展开说明的
  const detail = t.indexes.filter((idx) => idx.fields.length > 1 || idx.where || idx.expression || idx.sort || idx.collate || idx.length || idx.option || idx.type);
    if (detail.length) {
      out.push("", "索引明细：", "");
      for (const idx of detail) {
        const notes = [];
        if (idx.class === "UNIQUE") notes.push("唯一");
        if (idx.fields.length > 1) notes.push(`列：${idx.fields.map((x) => `\`${x.field.dbName}\``).join("、")}${idx.tie ? "（同优先级，按字段声明顺序）" : ""}`);
        const raw = [idx.where && `where:${idx.where}`, idx.expression && `expression:${idx.expression}`, idx.sort && `sort:${idx.sort}`, idx.collate && `collate:${idx.collate}`, idx.length && `length:${idx.length}`, idx.option && `option:${idx.option}`, idx.type && `type:${idx.type}`].filter(Boolean);
        if (raw.length) notes.push(`\`${raw.join("，")}\``);
        out.push(`- \`${idx.name}\`：${notes.join("；")}。`);
      }
    }
  if (t.others.length) {
    out.push("", "关联字段（不建列）：", "");
    for (const f of t.others) out.push(`- \`${esc(f.name ? `${f.name} ${f.goType}` : f.goType)}\`${f.tag && structTagGet(f.tag, "gorm") ? `：\`gorm:"${esc(structTagGet(f.tag, "gorm"))}"\`` : ""}`);
  }
  return out.join("\n").trimEnd();
}

// ---------- 主流程 ----------
const problems = [];
const ctx = scanPackage(join(repoRoot, "backend/internal/model"));
const registered = new Set();
for (const f of ["schema.go", "migration_team.go"]) {
  for (const m of readFileSync(join(repoRoot, "backend/internal/database", f), "utf8").matchAll(/&model\.([A-Za-z0-9_]+)\{\}/g)) registered.add(m[1]);
}
const tableNameOf = (name) => ctx.tableNames.get(name) ?? plural(toDBName(name));
const sections = readObjectMap(readFileSync(join(projectDir, "object-map.md"), "utf8"));
const mapTables = new Set(sections.flatMap((s) => s.tables));
const byTable = new Map();
for (const name of ctx.structs.keys()) {
  const table = tableNameOf(name);
  if (!mapTables.has(table)) continue;
  if (byTable.has(table)) problems.push(`两个结构体对应同一张表 ${table}：${byTable.get(table)} 与 ${name}`);
  byTable.set(table, name);
}
for (const table of mapTables) if (!byTable.has(table)) problems.push(`全景里的 ${table} 找不到对应的结构体`);
for (const name of registered) if (!mapTables.has(tableNameOf(name))) problems.push(`注册表里的结构体 ${name}（表 ${tableNameOf(name)}）不在全景里`);
for (const s of sections) {
  if (s.tables.length !== s.declared) problems.push(`全景「${s.title}」声明 ${s.declared} 张，实际读到 ${s.tables.length} 张`);
  if (!SECTION_SLUGS[s.title]) problems.push(`全景小节「${s.title}」没有对应的文件名`);
}
if (problems.length) {
  console.error(`扫描 backend/internal/model：${ctx.structs.size} 个结构体，${ctx.types.size} 个类型别名，${ctx.tableNames.size} 个 TableName 方法；注册表里 ${registered.size} 个模型；全景 ${sections.length} 个小节、${mapTables.size} 张表，其中 ${byTable.size} 张对上了结构体`);
  for (const p of problems) console.error(`error ${p}`);
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
let tableCount = 0;
let columnCount = 0;
// 自检用：列名与 json 标签名对不上的列。这个仓库的 json 标签用驼峰，按同一套规则转成蛇形后应当等于列名；
// 对不上的要么是列名另有用意，要么是提取出了错，要逐个看。
const jsonMismatches = [];
for (const s of sections) {
  const tables = s.tables.map((t) => buildTable(ctx, byTable.get(t), t, problems));
  tableCount += tables.length;
  columnCount += tables.reduce((n, t) => n + t.columns.length, 0);
  for (const t of tables) {
    for (const c of t.columns) {
      const json = structTagGet(c.tag ?? "``", "json").split(",")[0];
      if (json && json !== "-" && toDBName(json) !== c.dbName) jsonMismatches.push(`${t.table}.${c.dbName}（json:${json}）`);
    }
  }
  const dives = s.links.filter((l) => l !== "object-map.md");
  const out = [
    `# open-ai-canvas 表结构：${s.title}`,
    "",
    `> 基线：ddcat-ai/open-ai-canvas @ ${BASELINE.slice(0, 8)}（MIT；本地完整克隆）。表由 GORM AutoMigrate 按结构体创建，下面逐字段照录结构体定义，由 \`scripts/extract/open-ai-canvas.mjs\` 从源码提取。${"`路径:行号`"} 相对仓库根目录，只对该 commit 有效 [1]。`,
    "",
    `本子域 ${tables.length} 张表。${dives.length ? `读法与取舍见 ${dives.map((d) => `[${d.replace(".md", "")}](../${d})`).join("、")}；` : ""}全部业务表见[全景](../object-map.md)。`,
    "",
    "怎么读：",
    "",
    "- **列**：GORM 的列名。没有 `column:` 标签时，由字段名按蛇形规则派生。",
    "- **类型标签**：照录 `gorm` 标签里的 `type`、`size`、`precision`、`scale`；写「—」表示没有标签，数据库里的列类型由 GORM 按 Go 类型决定。",
    "- **约束与默认值**：来自标签，以及 GORM 的两个隐含规则——名为 `ID` 的整数主键默认自增，名为 `CreatedAt` / `UpdatedAt` 的时间列由 GORM 自动写入。",
    "- **索引**：名字来自 `index` / `uniqueIndex` 标签；没起名时 GORM 生成 `idx_<表名>_<列名>`。",
    "",
    ...tables.map((t) => `${tableMd(t)}\n`),
    "## 来源",
    "",
    `- [1] [oss] ddcat-ai/open-ai-canvas（MIT）commit \`${BASELINE}\` 的 \`backend/internal/model/\`：各表的「来源」行给出结构体所在的文件与行号。表名、列名、索引名的派生规则与「哪些字段会成列」的判断，移植自 GORM v1.31.2 的 \`schema/naming.go\`、\`schema/field.go\`、\`schema/index.go\` 和 jinzhu/inflection v1.0.0。`,
    "",
  ];
  writeFileSync(join(outDir, `${SECTION_SLUGS[s.title]}.md`), out.join("\n"));
}
for (const p of problems) console.error(`error ${p}`);
if (problems.length) process.exit(1);
console.log(`已提取 ${sections.length} 个子域、${tableCount} 张表、${columnCount} 列 → ${relative(skillDir, outDir)}/`);
console.log(`自检：列名与 json 标签名对不上的列 ${jsonMismatches.length} 个`);
for (const m of jsonMismatches) console.log(`  ${m}`);
