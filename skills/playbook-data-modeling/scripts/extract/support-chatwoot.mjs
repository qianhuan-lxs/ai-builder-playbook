#!/usr/bin/env node
// 从 chatwoot/chatwoot 的源码里提取每张表的原始字段，写成建模库的「表结构」文件。
// 用法：
//   node skills/playbook-data-modeling/scripts/extract/support-chatwoot.mjs <源码根目录>
// 源码根目录是 chatwoot/chatwoot 在卡片声明的 commit（c9204f1）上的源码，至少要包含 db/schema.rb。
// 输出写到 references/detail/support-chatwoot/schema/，一个子域一个文件，子域划分取自全景。
// 这个项目的表由 Rails 迁移创建，db/schema.rb 是 ActiveRecord 的结构转储：每张表一个 create_table 块，
// 列（t.string/t.bigint/…）、索引（t.index）与检查约束（t.check_constraint）都在块内，外键统一在文件
// 尾部的 add_foreign_key。所以「原始字段」就是 create_table 块里的逐行声明，来源行号也是块的行号范围。
// 隐含列只有 id：create_table 未写 id: 选项时 ActiveRecord 用 `bigserial primary key` 建 id 列，写
// `id: :serial` 时为 serial（integer 自增），写 `id: false` 时没有 id 列（Rails v8.0 postgresql_adapter
// 的 NATIVE_DATABASE_TYPES.primary_key 与 create_table 主键逻辑）。add_foreign_key 未写 column: 时，
// 列名按 to_table 单数 + "_id" 派生（ActiveSupport inflector 的 singularize），派生结果必须出现在表的
// 列里，否则报错退出。读全景、校验覆盖、写文件由 _shared.mjs 负责。
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { emit, esc } from "./_shared.mjs";

const BASELINE = "c9204f1";
const FRAMEWORK_TABLES = new Set(["action_mailbox_inbound_emails", "active_storage_attachments", "active_storage_blobs", "active_storage_variant_records"]);

const SECTION_SLUGS = {
  "租户与身份": "tenant-role",
  "渠道接入": "channel-contact",
  "客户身份": "contact-identity",
  "会话与消息": "conversation-message",
  "SLA 与营销": "sla-and-campaigns",
  "组织协作": "org-collaboration",
  "自动化与效率": "automation",
  "自定义字段": "custom-fields",
  "知识库": "knowledge-base",
  "平台与集成": "platform-integrations",
  "报表与审计": "reporting-rollup",
  "数据导入导出": "data-import-export",
  "AI（Captain / Copilot / 会话监控）": "ai",
};

// ---------- schema.rb 的词法辅助 ----------
// 顶层逗号切分：引号内、花括号/方括号/圆括号内的逗号不切。只处理这个转储里出现的语法。
function splitArgs(s) {
  const parts = [];
  let cur = "";
  let depth = 0;
  let inStr = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inStr) {
      if (c === "\\") {
        cur += c + (s[++i] ?? "");
        continue;
      }
      if (c === '"') inStr = false;
      cur += c;
      continue;
    }
    if (c === '"') {
      inStr = true;
      cur += c;
      continue;
    }
    if ("{[(".includes(c)) depth++;
    else if ("}])".includes(c)) depth--;
    if (c === "," && depth === 0) {
      if (cur.trim()) parts.push(cur.trim());
      cur = "";
    } else cur += c;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

// Ruby 双引号字符串的还原（转储里只出现 \" 与 \\ 一类转义）
function unquote(s) {
  if (!/^".*"$/s.test(s)) return null;
  return s.slice(1, -1).replace(/\\(.)/g, "$1");
}

// `key: value` 切开（value 保留原文）
function parseKv(part) {
  const i = part.indexOf(":");
  if (i <= 0) return null;
  return { key: part.slice(0, i).trim(), raw: part.slice(i + 1).trim() };
}

function parseStringArray(s) {
  if (!/^\[.*\]$/.test(s)) return null;
  return splitArgs(s.slice(1, -1)).map((x) => {
    const v = unquote(x);
    if (v === null) throw new Error(`索引参数不是字符串：${x}`);
    return v;
  });
}

// ActiveSupport inflector singularize 的子集：只覆盖本项目 add_foreign_key 涉及的表名形态。
// 派生列名随后必须真实存在于表列里，派生错了会被列存在性检查拦下。
function singular(name) {
  if (/(x|ch|ss|sh)es$/.test(name)) return name.replace(/(x|ch|ss|sh)es$/, "$1");
  if (/ies$/.test(name)) return name.replace(/ies$/, "y");
  if (/s$/.test(name)) return name.slice(0, -1);
  return name;
}

// ---------- db/schema.rb 的解析 ----------
function parseSchema(schemaPath, problems) {
  const lines = readFileSync(schemaPath, "utf8").split("\n");
  const tables = new Map(); // 表名 → { name, idType, columns, indexes, checks, start, end }
  const foreignKeys = []; // { from, to, column, on, line }
  const triggers = []; // { table, name, start, end }
  let cur = null;
  let curTrigger = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (cur) {
      if (/^  end\s*$/.test(line)) {
        cur.end = i + 1;
        tables.set(cur.name, cur);
        cur = null;
        continue;
      }
      const colM = /^    t\.([a-z_]+) (.+)$/.exec(line);
      if (!colM) problems.push(`db/schema.rb:${i + 1}：create_table 块内出现不认识的行：${line.trim()}`);
      else if (colM[1] === "index") {
        const args = splitArgs(colM[2]);
        const idx = { line: i + 1 };
        const first = parseStringArray(args[0]);
        if (first) idx.columns = first;
        else {
          const expr = unquote(args[0]);
          if (expr === null) problems.push(`db/schema.rb:${i + 1}：t.index 第一个参数既不是列数组也不是表达式字符串`);
          else idx.expression = expr;
        }
        for (const p of args.slice(1)) {
          const kv = parseKv(p);
          if (!kv) problems.push(`db/schema.rb:${i + 1}：t.index 选项解析失败：${p}`);
          else if (kv.key === "name") idx.name = unquote(kv.raw) ?? kv.raw;
          else if (kv.key === "unique") idx.unique = kv.raw === "true";
          else if (["where", "order", "using", "opclass"].includes(kv.key)) idx[kv.key] = kv.raw;
          else problems.push(`db/schema.rb:${i + 1}：t.index 出现未知选项 ${kv.key}`);
        }
        if (!idx.name) problems.push(`db/schema.rb:${i + 1}：t.index 没有 name`);
        cur.indexes.push(idx);
      } else if (colM[1] === "check_constraint") {
        const args = splitArgs(colM[2]);
        const chk = { line: i + 1, expr: unquote(args[0]) ?? args[0] };
        for (const p of args.slice(1)) {
          const kv = parseKv(p);
          if (kv?.key === "name") chk.name = unquote(kv.raw) ?? kv.raw;
          else if (kv) problems.push(`db/schema.rb:${i + 1}：t.check_constraint 出现未知选项 ${kv.key}`);
        }
        cur.checks.push(chk);
      } else {
        const args = splitArgs(colM[2]);
        const col = { line: i + 1, type: colM[1], name: unquote(args[0]) };
        if (!col.name) problems.push(`db/schema.rb:${i + 1}：列名不是字符串字面量：${line.trim()}`);
        for (const p of args.slice(1)) {
          const kv = parseKv(p);
          if (!kv) problems.push(`db/schema.rb:${i + 1}：列选项解析失败：${p}`);
          else if (["null", "default", "limit", "precision", "scale", "array"].includes(kv.key)) col[kv.key] = kv.raw;
          else problems.push(`db/schema.rb:${i + 1}：列 ${col.name} 出现未知选项 ${kv.key}`);
        }
        cur.columns.push(col);
      }
    } else if (curTrigger) {
      curTrigger.end = i + 1;
      const onM = /^      on\("([a-z_]+)"\).*$/.exec(line);
      if (onM) curTrigger.table = onM[1];
      if (/^  end\s*$/.test(line)) {
        triggers.push(curTrigger);
        curTrigger = null;
      }
    } else {
      const tM = /^  create_table "([a-z_]+)"(.*) do \|t\|\s*$/.exec(line);
      if (tM) {
        const opts = tM[2];
        let idType = "bigint"; // 未写 id: 选项 → bigserial primary key
        if (/id: :(\w+)/.exec(opts)) idType = RegExp.$1;
        if (/id: false/.test(opts)) idType = "none";
        if (/[a-z_]+:/.test(opts.replace(/id: :serial|id: false|force: :cascade/g, "").trim())) {
          problems.push(`db/schema.rb:${i + 1}：create_table 出现未处理的选项：${opts.trim()}`);
        }
        cur = { name: tM[1], idType, columns: [], indexes: [], checks: [], start: i + 1, end: 0 };
        continue;
      }
      const fkM = /^  add_foreign_key "([a-z_]+)", "([a-z_]+)"(.*)$/.exec(line);
      if (fkM) {
        const fk = { from: fkM[1], to: fkM[2], column: null, onDelete: null, line: i + 1 };
        for (const p of splitArgs(fkM[3])) {
          const kv = parseKv(p);
          if (!kv) problems.push(`db/schema.rb:${i + 1}：add_foreign_key 选项解析失败：${p}`);
          else if (kv.key === "column") fk.column = unquote(kv.raw) ?? kv.raw;
          else if (kv.key === "on_delete") fk.onDelete = kv.raw.replace(/^:/, "");
          else if (kv.key === "on_update") fk.onUpdate = kv.raw.replace(/^:/, "");
          else problems.push(`db/schema.rb:${i + 1}：add_foreign_key 出现未知选项 ${kv.key}`);
        }
        foreignKeys.push(fk);
        continue;
      }
      const trM = /^  create_trigger\("([a-z_]+)".*$/.exec(line);
      if (trM) {
        curTrigger = { name: trM[1], start: i + 1, end: 0 };
      }
    }
  }
  if (cur) problems.push(`db/schema.rb：表 ${cur.name} 的 create_table 块没有闭合`);
  return { tables, foreignKeys, triggers };
}

// ---------- create_table 块 → emit() 要的表定义 ----------
// 默认值照录转储的 Ruby 字面量：字符串转 SQL 单引号字面量，数值列的数字字面量去引号，`-> { "…" }` 是数据库函数默认值
function renderDefault(raw, type) {
  const lam = /^-> \{ "(.*)" \}$/.exec(raw);
  if (lam) return lam[1];
  const str = unquote(raw);
  if (str !== null) {
    if (["integer", "bigint", "float", "decimal"].includes(type) && /^-?\d+(\.\d+)?$/.test(str)) return str;
    return `'${str}'`;
  }
  return raw;
}

const ON_DELETE_TEXT = { cascade: "（删除级联）", nullify: "（删除置空）", restrict: "（删除受限）" };

function toDef(t, fks, triggerNotes, problems) {
  // 预备：单列唯一索引 → 列上的「唯一」；外键按列分组；检查约束按列名挂
  const uniqueSingle = new Set();
  for (const idx of t.indexes) {
    if (idx.unique && idx.columns?.length === 1) uniqueSingle.add(idx.columns[0]);
  }
  const fkByColumn = new Map();
  for (const fk of fks) {
    const column = fk.column ?? `${singular(fk.to)}_id`;
    if (!fkByColumn.has(column)) fkByColumn.set(column, []);
    fkByColumn.get(column).push(fk);
  }
  const checksByColumn = new Map();
  const orphanChecks = [];
  for (const chk of t.checks) {
    const m = /^\(?([a-z_]+)[ )>=]/.exec(chk.expr);
    const col = m && (t.columns.some((c) => c.name === m[1]) || m[1] === "id") ? m[1] : null;
    if (!col) orphanChecks.push(chk);
    else {
      if (!checksByColumn.has(col)) checksByColumn.set(col, []);
      checksByColumn.get(col).push(chk);
    }
  }
  const columns = [];
  if (t.idType !== "none") {
    columns.push({
      name: "id",
      type: t.idType === "serial" ? "serial" : "bigint",
      typeTag: "",
      constraint: "主键；自增",
      index: "",
    });
  }
  const colByName = new Map(columns.map((c) => [c.name, c]));
  for (const col of t.columns) {
    const typeTag = [
      col.limit !== undefined && `limit:${col.limit}`,
      col.precision !== undefined && `precision:${col.precision}`,
      col.scale !== undefined && `scale:${col.scale}`,
      col.array !== undefined && `array:${col.array}`,
    ].filter(Boolean).join(" ");
    // 约束格的次序按全库约定：非空、唯一、默认、外键、检查
    const parts = [];
    if (col.null === "false") parts.push("非空");
    if (uniqueSingle.has(col.name)) parts.push("唯一");
    if (col.default !== undefined) parts.push(`默认 \`${renderDefault(col.default, col.type)}\``);
    for (const fk of fkByColumn.get(col.name) ?? []) {
      const behavior = [
        fk.onDelete ? ON_DELETE_TEXT[fk.onDelete] ?? `（on_delete: :${fk.onDelete}）` : "",
        fk.onUpdate ? ON_DELETE_TEXT[fk.onUpdate] ?? `（on_update: :${fk.onUpdate}）` : "",
      ].filter(Boolean).join("");
      parts.push(`外键 → \`${fk.to}.${fk.toColumn ?? "id"}\`${behavior}`);
    }
    for (const chk of checksByColumn.get(col.name) ?? []) parts.push(`检查 \`${esc(chk.expr)}\``);
    const def = {
      name: col.name,
      type: col.type,
      typeTag,
      constraint: esc(parts.join("；")),
      index: "",
    };
    columns.push(def);
    colByName.set(col.name, def);
  }
  // 索引：列数组索引标到参与列上；表达式索引只进索引明细
  const indexNotes = [];
  for (const idx of t.indexes) {
    const marks = [];
    if (idx.unique) marks.push("唯一");
    if (idx.columns?.length > 1) marks.push("复合");
    if (idx.where) marks.push("带条件");
    if (!idx.columns) continue;
    for (const name of idx.columns) {
      const col = colByName.get(name);
      if (!col) problems.push(`${t.name}.${name}：索引 ${idx.name} 引用了不存在的列`);
      else col.index += `${col.index ? " " : ""}\`${idx.name}\`${marks.length ? `（${marks.join("，")}）` : ""}`;
    }
    if (idx.columns.length > 1 || idx.where || idx.order || (idx.using && idx.using !== ":btree") || idx.opclass) {
      const notes = [];
      if (idx.unique) notes.push("唯一");
      if (idx.columns.length > 1) notes.push(`列：${idx.columns.map((n) => `\`${n}\``).join("、")}（照声明顺序）`);
      if (idx.where) notes.push(`条件 \`${idx.where}\``);
      if (idx.order) notes.push(`排序 \`${idx.order}\``);
      if (idx.using && idx.using !== ":btree") notes.push(`using ${idx.using}${idx.opclass ? `（opclass ${idx.opclass}）` : ""}`);
      indexNotes.push(`\`${idx.name}\`：${notes.join("；")}。`);
    }
  }
  for (const idx of t.indexes.filter((i) => i.expression)) {
    const notes = [`表达式 \`${idx.expression}\``];
    if (idx.unique) notes.push("唯一");
    if (idx.using && idx.using !== ":btree") notes.push(`using ${idx.using}${idx.opclass ? `（opclass ${idx.opclass}）` : ""}`);
    indexNotes.push(`\`${idx.name}\`：${notes.join("；")}。`);
  }
  const notes = [];
  if (fks.length) notes.push(`数据库外键声明在文件尾的 add_foreign_key（db/schema.rb:${fks.map((f) => f.line).join("、")}）。`);
  for (const chk of orphanChecks) notes.push(`检查约束 \`${chk.name ?? ""}\`：\`${chk.expr}\`（db/schema.rb:${chk.line}）。`);
  notes.push(...triggerNotes);
  return {
    table: t.name,
    source: { file: "db/schema.rb", start: t.start, end: t.end },
    label: "create_table 块",
    columns: columns.map(({ name, type, typeTag, constraint, index }) => ({ name, type, typeTag, constraint, index })),
    indexNotes: indexNotes.length ? indexNotes : undefined,
    note: notes.length ? notes.join(" ") : undefined,
  };
}

// ---------- 交叉校验 ----------
// 1) 与提取不同的线索：spec/factories 的 FactoryBot 属性名（模型赋值入口）应落在列上（association 派生 *_id）
function loadFactories(factoriesDir) {
  const factories = new Map(); // 工厂名 → { attrs: Set, associations: Set }
  for (const file of readdirSync(factoriesDir).filter((f) => f.endsWith(".rb")).sort()) {
    const lines = readFileSync(join(factoriesDir, file), "utf8").split("\n");
    let cur = null;
    let depth = 0;
    for (const line of lines) {
      const indent = (line.match(/^ */) ?? [""])[0].length;
      const factoryM = /^\s*factory :([a-z_0-9/]+).*do\s*$/.exec(line);
      if (factoryM) {
        cur = { name: factoryM[1], attrs: new Set(), associations: new Set(), baseIndent: indent };
        factories.set(factoryM[1], cur);
        continue;
      }
      if (!cur) continue;
      const rel = indent - cur.baseIndent;
      if (/^\s*end\s*$/.test(line)) {
        if (rel === 0) cur = null;
        continue;
      }
      // Ruby 两空格缩进：工厂体在 rel===2，trait / after 回调体在 rel===3 及更深
      const assocM = /^\s*association :([a-z_]+)/.exec(line);
      if (assocM && rel === 2) cur.associations.add(assocM[1]);
      const attrM = /^\s*([a-z_]+)(?: \{| \{ .*\}\s*$)/.exec(line);
      if (attrM && rel === 2 && !["transient", "traits"].includes(attrM[1])) cur.attrs.add(attrM[1]);
    }
  }
  return factories;
}

let factoryMismatches = [];
let recountMismatches = [];
// 工厂里落不到列上的属性，逐个查过模型代码的结论；出现新条目会在 crossCheck 里标成「未解释」
const FACTORY_NON_COLUMNS = new Map([
  ["users.password", "Devise 的虚拟属性，落库为 encrypted_password"],
  ["folders.description", "脚手架生成的陈旧工厂属性，Folder 模型没有这个属性（模型 schema 注释与 validates 均无）"],
  ["installation_configs.value", "InstallationConfig#value= 是虚拟属性，写入 serialized_value JSONB"],
  ["data_imports.import_file", "ActiveStorage 附件（app/models/data_import.rb 的 has_one_attached :import_file），文件本体不入库"],
]);

emit({
  project: "support-chatwoot",
  title: "chatwoot",
  typeHeader: "类型",
  tagHeader: "类型修饰",
  usage: `源码根目录须是 chatwoot/chatwoot 在 commit ${BASELINE} 上的源码，含 db/schema.rb（完整克隆，或 GitHub tarball 解包目录）。`,
  intro: "表由 Rails 迁移创建，`db/schema.rb` 是 ActiveRecord 的结构转储，本文件逐列照录各表 create_table 块里的列、索引、检查约束与文件尾部的数据库外键，由 `scripts/extract/support-chatwoot.mjs` 从源码提取，不做概括。",
  legend: [
    "**列**：`db/schema.rb` 里 create_table 块的列，照源码顺序。块内不写 id 列——create_table 未写 `id:` 选项时 ActiveRecord 自动加 `id`（bigserial 主键自增），写 `id: :serial` 时为 serial（integer 自增），写 `id: false` 时没有 id 列（全库仅 `portals_members`）。",
    "**类型**：ActiveRecord 迁移类型名，照源码写法。对应 PostgreSQL 类型（Rails 8.0 postgresql_adapter 的 NATIVE_DATABASE_TYPES）：string→character varying（默认限长 255，`limit:` 非 255 才写进转储）、text→text、integer→integer、bigint→bigint、float→float（float8）、decimal→decimal(p,s)、datetime→timestamp、boolean→boolean、json/jsonb→json/jsonb、date→date、uuid→uuid、vector→vector（pgvector，`limit:` 是维数）。",
    "**类型修饰**：照录转储里的 `limit:`（varchar 限长或向量维数）、`precision:`/`scale:`（decimal）、`array:true`（PostgreSQL 数组列）、`precision:nil`（timestamp 不带精度声明）；「—」表示没有修饰。",
    "**约束与默认值**：`null: false` 记「非空」；`default:` 照录转储的字面量——`'…'` 是文本默认值，`{}`/`[…]` 是 jsonb（数组）默认值的 Ruby 写法，`CURRENT_TIMESTAMP`/`gen_random_uuid()` 这类来自 lambda 写法的默认值是数据库函数；外键来自文件尾的 add_foreign_key（未声明的引用不标，on_delete 行为写在括号里）；检查约束来自 t.check_constraint。",
    "**索引**：名字照录 t.index 的 `name:`。单列索引标在列上并带（唯一）/（带条件）标记；复合、带条件、表达式（t.index 第一个参数是表达式字符串而非列数组）、非 btree 索引同时在「索引明细」展开列顺序、条件与访问方法。",
  ],
  SECTION_SLUGS,
  source: `chatwoot/chatwoot @ commit \`${BASELINE}\`（主体 MIT Expat；\`enterprise/\` 目录为专有 Enterprise License）的 \`db/schema.rb\`：各表的「来源」行给出 create_table 块的行号范围；数据库外键集中在文件尾部 add_foreign_key，行号写在各表的备注里。id 列等隐含定义的规则出自 Rails 8.0 的 postgresql_adapter（NATIVE_DATABASE_TYPES）与 create_table 的默认主键行为。`,
  extract: ({ sections, repoRoot, problems }) => {
    const schemaPath = join(repoRoot, "db/schema.rb");
    const { tables, foreignKeys, triggers } = parseSchema(schemaPath, problems);
    // 全景 vs 转储：双向核对，Rails 框架表不计
    const mapTables = new Set(sections.flatMap((s) => s.tables));
    const business = [...tables.keys()].filter((t) => !FRAMEWORK_TABLES.has(t));
    for (const t of business) if (!mapTables.has(t)) problems.push(`db/schema.rb 里的业务表 ${t} 不在全景里（不要擅自增删，请人工确认）`);
    for (const t of mapTables) if (!tables.has(t)) problems.push(`全景里的 ${t} 在 db/schema.rb 里没有 create_table 块`);
    if (business.length !== 109) problems.push(`业务表数 ${business.length} ≠ 全景口径 109（113 个 create_table − 4 张 Rails 框架表）`);
    // add_foreign_key 按 from 表分组；派生列名必须存在于表列里
    const fksByTable = new Map();
    for (const fk of foreignKeys) {
      const t = tables.get(fk.from);
      if (!t) {
        problems.push(`db/schema.rb:${fk.line}：add_foreign_key 的 from 表 ${fk.from} 不存在`);
        continue;
      }
      const column = fk.column ?? `${singular(fk.to)}_id`;
      const known = t.idType !== "none" && column === "id" ? true : t.columns.some((c) => c.name === column);
      if (!known) problems.push(`db/schema.rb:${fk.line}：add_foreign_key ${fk.from} → ${fk.to} 派生的列 ${column} 不存在`);
      if (!fksByTable.has(fk.from)) fksByTable.set(fk.from, []);
      fksByTable.get(fk.from).push(fk);
    }
    // 触发器按 on("表") 挂到表的备注（display_id 编号由触发器填充，schema 里没有默认值）
    const triggerNotesByTable = new Map();
    for (const tr of triggers) {
      if (!tr.table) {
        problems.push(`db/schema.rb:${tr.start}：create_trigger 没解析到 on("表")`);
        continue;
      }
      if (!triggerNotesByTable.has(tr.table)) triggerNotesByTable.set(tr.table, []);
      triggerNotesByTable.get(tr.table).push(`触发器 \`${tr.name}\`：db/schema.rb:${tr.start}-${tr.end}。`);
    }
    const out = new Map();
    for (const s of sections) {
      out.set(
        s.title,
        s.tables.map((t) => toDef(tables.get(t), fksByTable.get(t) ?? [], triggerNotesByTable.get(t) ?? [], problems)),
      );
    }
    // 交叉校验的准备：工厂属性、逐表独立数列
    const factories = loadFactories(join(repoRoot, "spec/factories"));
    const factoryByTable = new Map();
    for (const [name, f] of factories) {
      const stem = name.split("/").pop();
      const table = tables.get(stem) ? stem : tables.has(`${stem}s`) ? `${stem}s` : null;
      if (table && !factoryByTable.has(table)) factoryByTable.set(table, f);
    }
    for (const s of sections) {
      for (const t of s.tables) {
        const def = tables.get(t);
        const raw = readFileSync(schemaPath, "utf8").split("\n").slice(def.start - 1, def.end).join("\n");
        // 独立线索 1：用朴素正则重数列定义行（排除 t.index / t.check_constraint，两者都与列一样带引号参数）
        const recount = (raw.match(/^    t\.(?!index |check_constraint )[a-z_]+ "/gm) ?? []).length;
        const parsed = def.columns.length;
        if (recount !== parsed) recountMismatches.push(`${t}：正则数出 ${recount} 列，解析器数出 ${parsed} 列`);
        // 独立线索 2：工厂属性应能落到列（attr x → 列 x 或 x_id；association :x → x_id）
        const f = factoryByTable.get(t);
        if (!f) continue;
        const colNames = new Set(def.columns.map((c) => c.name));
        for (const attr of [...f.attrs, ...f.associations]) {
          if (colNames.has(attr) || colNames.has(`${attr}_id`) || colNames.has(`${attr}_type`)) continue;
          factoryMismatches.push({ key: `${t}.${attr}`, text: `${t} ← 工厂 :${f.name} 的属性 \`${attr}\` 不是列` });
        }
      }
    }
    return out;
  },
  crossCheck: () => [
    `逐表列数重算对不上 ${recountMismatches.length} 个`,
    ...recountMismatches.map((m) => `  ${m}`),
    `工厂属性落不到列上的 ${factoryMismatches.length} 个（工厂允许设临时属性与模型方法，逐条见下）`,
    ...factoryMismatches.map((m) => `  ${m.text} —— ${FACTORY_NON_COLUMNS.get(m.key) ?? "未解释，需人工核对"}`),
  ],
});
