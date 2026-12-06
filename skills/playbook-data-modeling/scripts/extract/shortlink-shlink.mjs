#!/usr/bin/env node
// 从 shlinkio/shlink 的源码里提取每张表的原始字段，写成建模库的「表结构」文件。
// 用法：
//   node skills/playbook-data-modeling/scripts/extract/shortlink-shlink.mjs <源码根目录>
// 源码根目录是 shlinkio/shlink 在卡片声明的 commit（80599b8）上的源码，至少要包含
// module/Core/config/entities-mappings/、module/Rest/config/entities-mappings/、module/Core/migrations/、
// module/Core/src/Visit/Model/Visitor.php。输出写到 references/detail/shortlink-shlink/schema/。
// 这个项目的表由 Doctrine ORM 3（composer.json 约束 ^3.7）的函数式映射声明
// （module/*/config/entities-mappings/*.php，每个实体一个文件），安装时由 SchemaTool 按
// ORM 3.7 + DBAL 4（composer.json 约束 ^4.4）的规则生成 DDL；增量变更走 module/Core/migrations/。
// 所以「原始字段」就是映射文件里的 createField / addJoinColumn / setJoinTable / addIndex 声明。
// 从上游源码移植并核对过的规则：
//   - 列可空性（ORM 3.7 SchemaTool::gatherColumn）：映射未写 nullable() 时按 NOT NULL 生成；
//     ManyToOne 的 addJoinColumn 恰好相反，nullable 默认 true。
//   - string 不写 length 时按 ORM 的默认字符串长度 255 生成（SchemaTool::gatherColumn）。
//   - Types::BIGINT + option('unsigned') 与 generatedValue('IDENTITY') → bigint unsigned 自增主键。
//   - 字段上的 ->unique() 生成列级唯一索引（SchemaTool::gatherColumn 里 addUniqueIndex）。
//   - 多对多 join 表（SchemaTool::gatherRelationsSql 的 ManyToManyOwningSideMapping 分支）：
//     两个外键列合起来建复合主键；列的 notnull 默认 false，由主键兜底。
//   - 索引名：显式声明的照录；外键隐含索引由 DBAL 4（src/Schema/AbstractAsset.php 的
//     _generateIdentifierName + src/Schema/Table.php 的 _addForeignKeyConstraint）生成：
//     `IDX_` + crc32hex(表名) + crc32hex(列名)，除非已有索引以这些列打头（含主键索引）；
//     字段级 unique() 的名字用前缀 `UNIQ_` 同法计算。列名带反引号时按带反引号的原样参与哈希
//     （DefaultQuoteStrategy 对 '`key`' 这类名字原样返回，不做二次转义）。
//   - ChronosDateTimeType::CHRONOS_DATETIME（shlinkio/shlink-common）是 DateTimeImmutableType
//     的子类，DDL 按各平台的 DATETIME/TIMESTAMP 生成。
// 读全景、校验覆盖、写文件由 _shared.mjs 负责。
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { emit, esc } from "./_shared.mjs";

const BASELINE = "80599b8";

const SECTION_SLUGS = {
  短链核心: "short-url-core",
  点击统计: "visit-analytics",
  跳转规则: "redirect-rules",
  "API 授权": "api-auth",
  系统运维: "ops",
};

const MAPPING_FILES = {
  short_urls: "module/Core/config/entities-mappings/Shlinkio.Shlink.Core.ShortUrl.Entity.ShortUrl.php",
  domains: "module/Core/config/entities-mappings/Shlinkio.Shlink.Core.Domain.Entity.Domain.php",
  tags: "module/Core/config/entities-mappings/Shlinkio.Shlink.Core.Tag.Entity.Tag.php",
  visits: "module/Core/config/entities-mappings/Shlinkio.Shlink.Core.Visit.Entity.Visit.php",
  visit_locations: "module/Core/config/entities-mappings/Shlinkio.Shlink.Core.Visit.Entity.VisitLocation.php",
  short_url_visits_counts: "module/Core/config/entities-mappings/Shlinkio.Shlink.Core.Visit.Entity.ShortUrlVisitsCount.php",
  orphan_visits_counts: "module/Core/config/entities-mappings/Shlinkio.Shlink.Core.Visit.Entity.OrphanVisitsCount.php",
  short_url_redirect_rules: "module/Core/config/entities-mappings/Shlinkio.Shlink.Core.RedirectRule.Entity.ShortUrlRedirectRule.php",
  redirect_conditions: "module/Core/config/entities-mappings/Shlinkio.Shlink.Core.RedirectRule.Entity.RedirectCondition.php",
  geolocation_db_updates: "module/Core/config/entities-mappings/Shlinkio.Shlink.Core.Geolocation.Entity.GeolocationDbUpdate.php",
  api_keys: "module/Rest/config/entities-mappings/Shlinkio.Shlink.Rest.Entity.ApiKey.php",
  api_key_roles: "module/Rest/config/entities-mappings/Shlinkio.Shlink.Rest.Entity.ApiKeyRole.php",
};
const JOIN_TABLES = new Set(["short_urls_in_tags", "redirect_conditions_in_short_url_redirect_rules"]);
const VISITOR_CONSTANTS = "module/Core/src/Visit/Model/Visitor.php";

const TYPE_NAMES = {
  "Types::BIGINT": "bigint",
  "Types::TEXT": "text",
  "Types::BINARY": "binary",
  "Types::STRING": "string",
  "Types::INTEGER": "integer",
  "Types::BOOLEAN": "boolean",
  "Types::JSON": "json",
  "Types::FLOAT": "float",
  "ChronosDateTimeType::CHRONOS_DATETIME": "chronos_datetime",
};
// 映射里 createManyToOne / createManyToMany 的目标类短名 → 表名
const TARGET_TABLES = {
  Domain: "domains",
  ApiKey: "api_keys",
  Visit: "visits",
  VisitLocation: "visit_locations",
  ShortUrl: "short_urls",
  Tag: "tags",
  RedirectCondition: "redirect_conditions",
};

const ON_DELETE_TEXT = { CASCADE: "（删除级联）", "SET NULL": "（删除置空）", "Set NULL": "（删除置空）", RESTRICT: "（删除受限）" };

// ---------- CRC-32（IEEE，与 PHP 的 crc32/dechex 一致） ----------
const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();
function crc32Hex(s) {
  let crc = -1;
  for (let i = 0; i < s.length; i++) crc = CRC_TABLE[(crc ^ s.charCodeAt(i)) & 0xff] ^ (crc >>> 8);
  return ((crc ^ -1) >>> 0).toString(16);
}
// DBAL 4 的默认索引名：前缀 + crc32hex(表) + crc32hex(列…) 再整体大写
function generatedIndexName(table, columns, prefix) {
  return (prefix + "_" + [table, ...columns].map(crc32Hex).join("")).toUpperCase();
}

// ---------- 映射文件（PHP）的词法辅助 ----------
function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
}

const CALL_NAMES = /^(setTable|createField|columnName|length|nullable|unique|makePrimaryKey|generatedValue|option|build|addIndex|addUniqueConstraint|createManyToOne|createManyToMany|addInverseManyToMany|setJoinTable|addJoinColumn|addInverseJoinColumn|fieldWithUtf8Charset|FieldBuilder)$/;

// 找出所有已知方法的调用 { name, args, line }，args 是平衡括号内的原文。
// 已知调用的参数里可能嵌着别的已知调用（fieldWithUtf8Charset 的参数里嵌着 createField），
// 递归扫出来按出现顺序插在后面。
function scanCalls(src, lineAt) {
  const calls = [];
  const re = /([A-Za-z_][A-Za-z0-9_]*)\s*\(/g;
  let i = 0;
  while (i < src.length) {
    re.lastIndex = i;
    const hit = re.exec(src);
    if (!hit) break;
    const name = hit[1];
    const open = hit.index + hit[0].length - 1;
    let depth = 0;
    let inStr = null;
    let j = open;
    for (; j < src.length; j++) {
      const c = src[j];
      if (inStr) {
        if (c === "\\") j++;
        else if (c === inStr) inStr = null;
        continue;
      }
      if (c === "'" || c === '"') inStr = c;
      else if (c === "(") depth++;
      else if (c === ")") {
        depth--;
        if (depth === 0) break;
      }
    }
    const args = src.slice(open + 1, j);
    if (CALL_NAMES.test(name)) {
      const argsStart = open + 1;
      calls.push({ name, args, line: lineAt(src, hit.index) });
      calls.push(...scanCalls(args, (text, off) => lineAt(src, argsStart + off)));
    }
    i = j + 1;
  }
  return calls;
}

// 顶层逗号切分（引号与方括号内不切）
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
      if (c === "'") inStr = false;
      cur += c;
      continue;
    }
    if (c === "'") {
      inStr = true;
      cur += c;
      continue;
    }
    if (c === "[") depth++;
    else if (c === "]") depth--;
    if (c === "," && depth === 0) {
      if (cur.trim()) parts.push(cur.trim());
      cur = "";
    } else cur += c;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

const unquote = (s) => (/^'.*'$/.test(s) ? s.slice(1, -1) : /^".*"$/.test(s) ? s.slice(1, -1) : null);

function parseColumnList(s) {
  if (!/^\[.*\]$/.test(s)) return null;
  return splitArgs(s.slice(1, -1)).map((x) => unquote(x));
}

// addJoinColumn / addInverseJoinColumn 的参数：前两个是（列名, 目标列），其余按位置
// （nullable, unique, onDelete）或具名（nullable: false, onDelete: 'CASCADE'）
function parseJoinColumnArgs(args) {
  const out = { column: null, referenced: null, unique: null, onDelete: null, nullable: null };
  const parts = splitArgs(args);
  out.column = unquote(parts[0]);
  out.referenced = unquote(parts[1]);
  let booleanSlot = 0;
  for (const p of parts.slice(2)) {
    const named = /^([a-zA-Z_]+):\s*(.+)$/.exec(p);
    if (named) {
      const key = named[1];
      const raw = named[2].trim();
      if (key === "onDelete" || key === "onUpdate") out[key] = unquote(raw) ?? raw;
      else if (key === "nullable" || key === "unique") out[key] = raw === "true";
      continue;
    }
    if (p === "true" || p === "false") {
      if (booleanSlot === 0) out.nullable = p === "true";
      else if (booleanSlot === 1) out.unique = p === "true";
      booleanSlot++;
      continue;
    }
    const str = unquote(p);
    if (str !== null) out.onDelete = str;
  }
  return out;
}

function loadVisitorConstants(repoRoot) {
  const text = readFileSync(join(repoRoot, VISITOR_CONSTANTS), "utf8");
  const constants = new Map();
  for (const m of text.matchAll(/const\s+(?:int\s+)?(\w+)\s*=\s*(\d+)\s*;/g)) constants.set(m[1], Number(m[2]));
  return constants;
}

// VisitLocation 映射里的 foreach 循环展开：把 $columns 数组字面量展开成逐列的链式调用
function unrollVisitLocationLoop(src) {
  const arrayM = /\$columns\s*=\s*\[([\s\S]*?)\];/.exec(src);
  const loopM = /foreach\s*\(\$columns as \$columnName => \$fieldName\)\s*\{([\s\S]*?)\n\s*\}/.exec(src);
  if (!arrayM || !loopM) return src;
  const entries = [];
  for (const pair of splitArgs(arrayM[1])) {
    const kv = pair.split("=>");
    entries.push([unquote(kv[0].trim()), unquote(kv[1].trim())]);
  }
  const body = loopM[1];
  return src.replace(
    loopM[0],
    entries.map(([col, field]) => body.split("$columnName").join(`'${col}'`).split("$fieldName").join(`'${field}'`)).join("\n"),
  );
}

// ---------- 解析一个映射文件 ----------
function parseMapping(repoRoot, rel, problems) {
  const raw = readFileSync(join(repoRoot, rel), "utf8");
  const lineCount = raw.split("\n").length;
  const lineAt = (text, offset) => text.slice(0, offset).split("\n").length;
  const src = unrollVisitLocationLoop(stripComments(raw));
  const table = { name: null, start: 0, end: lineCount, columns: [], indexes: [], joinTables: [], fks: [] };
  let field = null;
  let assoc = null;
  let pendingUtf8 = false;
  let pendingUtf8Collation = "unicode_ci";
  for (const call of scanCalls(src, lineAt)) {
    const a = call.args;
    switch (call.name) {
      case "setTable": {
        const name = unquote(splitArgs(a)[0]);
        if (!name) problems.push(`${rel}：setTable 参数解析失败`);
        table.name = name;
        table.start = call.line;
        continue;
      }
      case "fieldWithUtf8Charset":
        pendingUtf8 = true;
        pendingUtf8Collation = unquote(splitArgs(a)[2]) ?? "unicode_ci";
        continue;
      case "createField": {
        const parts = splitArgs(a);
        field = newField(unquote(parts[0]), TYPE_NAMES[parts[1].trim()] ?? parts[1].trim());
        if (pendingUtf8) {
          field.tags.push(`charset:utf8mb4+collation:utf8mb4_${pendingUtf8Collation}（仅 pdo_mysql）`);
          pendingUtf8 = false;
        }
        continue;
      }
      case "FieldBuilder": {
        // new FieldBuilder($builder, ['fieldName' => 'x', 'type' => Types::STRING, 'enumType' => ...])
        const opts = splitArgs(a)[1] ?? "";
        const fieldName = /'fieldName'\s*=>\s*'([^']+)'/.exec(opts)?.[1];
        const type = /'type'\s*=>\s*([^,]+),/.exec(opts)?.[1]?.trim();
        const enumType = /'enumType'\s*=>\s*(\w+)::class/.exec(opts)?.[1];
        field = newField(fieldName, TYPE_NAMES[type] ?? type);
        if (enumType) field.tags.push(`enumType:${enumType}`);
        continue;
      }
      case "columnName": {
        const col = unquote(splitArgs(a)[0]);
        if (field) field.column = col;
        continue;
      }
      case "length": {
        const arg = splitArgs(a)[0];
        const num = /^\d+$/.test(arg) ? Number(arg) : null;
        if (num !== null) field.length = num;
        else {
          const constName = /Visitor::(\w+)/.exec(arg)?.[1];
          if (!constName) problems.push(`${rel}:${call.line}：length() 的参数既不是数字也不是 Visitor 常量：${arg}`);
          else field.lengthConst = constName;
        }
        continue;
      }
      case "nullable": {
        const v = a.trim();
        if (field) field.nullable = v === "" || v === "true";
        continue;
      }
      case "unique":
        if (field) field.unique = true;
        continue;
      case "makePrimaryKey":
        field.pk = true;
        continue;
      case "generatedValue":
        if (a.includes("IDENTITY")) field.autoincrement = true;
        continue;
      case "option": {
        const parts = splitArgs(a);
        const key = unquote(parts[0]);
        const value = parts[1]?.trim();
        if (!field) continue;
        if (key === "unsigned") field.tags.push(`unsigned:${value}`);
        else if (key === "default") field.defaults.push(renderValue(value));
        else if (key === "collation") field.tags.push(`collation:${unquote(value)}（仅 pdo_sqlsrv）`);
        else field.tags.push(`${key}:${value}`);
        continue;
      }
      case "build": {
        if (field) {
          table.columns.push(field);
          field = null;
        } else if (assoc) {
          if (assoc.kind === "manyToMany") {
            if (!assoc.joinTable) problems.push(`${rel}:${call.line}：manyToMany 没有 setJoinTable`);
            else {
              assoc.joinTable.end = call.line;
              table.joinTables.push(assoc.joinTable);
            }
          }
          assoc = null;
        }
        continue;
      }
      case "addIndex": {
        const parts = splitArgs(a);
        table.indexes.push({ columns: parseColumnList(parts[0]), name: unquote(parts[1]), unique: false, declared: true, line: call.line });
        continue;
      }
      case "addUniqueConstraint": {
        const parts = splitArgs(a);
        table.indexes.push({ columns: parseColumnList(parts[0]), name: unquote(parts[1]), unique: true, declared: true, line: call.line });
        continue;
      }
      case "createManyToOne": {
        const parts = splitArgs(a);
        assoc = { kind: "manyToOne", field: unquote(parts[0]), targetShort: /([\w]+)::class/.exec(parts[1])?.[1] };
        continue;
      }
      case "createManyToMany": {
        const parts = splitArgs(a);
        assoc = {
          kind: "manyToMany",
          field: unquote(parts[0]),
          targetShort: /([\w]+)::class/.exec(parts[1])?.[1],
          joinTable: null,
          start: call.line,
        };
        continue;
      }
      case "addInverseManyToMany":
        assoc = null; // 反向侧不产生 DDL
        continue;
      case "setJoinTable":
        assoc.joinTable = {
          name: unquote(splitArgs(a)[0]),
          field: assoc.field,
          targetTable: TARGET_TABLES[assoc.targetShort] ?? null,
          start: assoc.start,
          end: 0,
          ownColumn: null,
          inverseColumn: null,
        };
        continue;
      case "addJoinColumn": {
        const jc = parseJoinColumnArgs(a);
        if (assoc?.kind === "manyToMany") assoc.joinTable.ownColumn = jc;
        else if (assoc) {
          jc.field = assoc.field;
          jc.targetShort = assoc.targetShort;
          table.fks.push(jc);
        }
        continue;
      }
      case "addInverseJoinColumn": {
        if (assoc?.kind === "manyToMany") {
          assoc.joinTable.inverseColumn = parseJoinColumnArgs(a);
          assoc.joinTable.inverseColumn.targetShort = assoc.targetShort;
        }
        continue;
      }
      default:
        problems.push(`${rel}:${call.line}：映射里出现未处理的方法 ${call.name}()`);
    }
  }
  if (!table.name) problems.push(`${rel}：没有读到 setTable`);
  // 来源范围收在最后一个非空行（闭包结尾的 `};`），避免把文件尾的空行算进引用
  const rawLines = raw.split("\n");
  table.end = rawLines.length;
  while (table.end > table.start && (rawLines[table.end - 1] ?? "").trim() === "") table.end--;
  return table;
}

function newField(name, type) {
  return { field: name, type, column: null, tags: [], length: null, lengthConst: null, nullable: null, unique: false, pk: false, autoincrement: false, defaults: [] };
}

function renderValue(raw) {
  const s = unquote(raw);
  return s !== null ? `'${s}'` : raw;
}

// ---------- 映射 → emit() 要的表定义 ----------
function fkConstraintText(fk, referenced) {
  const targetTable = TARGET_TABLES[fk.targetShort] ?? "?";
  if (targetTable === "?") return null;
  const behavior = fk.onDelete ? ON_DELETE_TEXT[ON_DELETE_TEXT[fk.onDelete] !== undefined ? fk.onDelete : fk.onDelete.toUpperCase()] ?? `（onDelete: ${fk.onDelete}）` : "";
  return `外键 → \`${targetTable}\.${fk.referenced ?? "id"}\`${behavior}`;
}

function buildTableDef(repoRoot, tableName, problems, visitorLengths) {
  const rel = MAPPING_FILES[tableName];
  const t = parseMapping(repoRoot, rel, problems);
  // 字段列（含 id）；外键列随后补
  const columns = t.columns.map((col) => {
    if (col.lengthConst) {
      const value = visitorLengths.get(col.lengthConst);
      if (!value) problems.push(`${rel}：Visitor::${col.lengthConst} 不存在`);
      else col.tags.push(`length:${value}（Visitor::${col.lengthConst}）`);
    } else if (typeof col.length === "number") {
      col.tags.push(`length:${col.length}`);
    }
    return col;
  });
  const fkByColumn = new Map();
  for (const fk of t.fks) {
    fkByColumn.set(fk.column, fk);
    columns.push({
      field: fk.field,
      type: "bigint",
      column: fk.column,
      tags: ["unsigned:true"],
      nullable: fk.nullable ?? true, // ManyToOne 的 join 列默认可空
      unique: Boolean(fk.unique),
      pk: false,
      defaults: [],
      fk,
    });
  }
  // 显式索引 + 字段级 unique() 的生成索引
  const explicitIndexes = t.indexes.map((i) => ({ ...i }));
  for (const col of columns) {
    if (col.unique) explicitIndexes.push({ columns: [col.column ?? col.field], name: generatedIndexName(tableName, [col.column ?? col.field], "UNIQ"), unique: true, fieldUnique: true });
  }
  // 外键隐含索引：已有索引（含主键）以整组 FK 列打头时不建
  const pkColumns = columns.filter((c) => c.pk).map((c) => c.column ?? c.field);
  const covering = (cols) => {
    const lists = [pkColumns, ...explicitIndexes.map((i) => i.columns)];
    return lists.some((list) => list && list.length && cols.every((c, idx) => list[idx] === c));
  };
  const implicitIndexes = [];
  for (const fk of t.fks) {
    if (!covering([fk.column])) {
      implicitIndexes.push({ columns: [fk.column], name: generatedIndexName(tableName, [fk.column], "IDX"), unique: false, implicitFk: true, onDelete: fk.onDelete });
    }
  }
  const colDefs = columns.map((col) => {
    const parts = [];
    if (col.pk) parts.push("主键");
    if (col.autoincrement) parts.push("自增");
    if (col.nullable !== true && !col.pk) parts.push("非空"); // 字段映射未写 nullable() 时按 ORM 规则同样是 NOT NULL；主键隐含非空不重复标
    if (col.unique) parts.push("唯一");
    for (const d of col.defaults) parts.push(`默认 \`${d}\``);
    const fk = fkByColumn.get(col.column);
    if (fk) {
      const text = fkConstraintText(fk);
      if (text === null) problems.push(`${tableName}.${fk.column}：外键目标类 ${fk.targetShort} 没有对应的表名映射`);
      else parts.push(text);
    }
    return {
      name: (col.column ?? col.field).replace(/`/g, ""),
      field: col.field,
      type: col.type,
      typeTag: col.tags.join(" "),
      constraint: esc(parts.join("；")),
      index: "",
    };
  });
  const colByName = new Map(colDefs.map((c) => [c.name, c]));
  const indexNotes = [];
  for (const idx of [...explicitIndexes, ...implicitIndexes]) {
    if (!idx.columns) {
      problems.push(`${tableName}：索引 ${idx.name ?? "?"} 的列参数解析失败`);
      continue;
    }
    const displayCols = idx.columns.map((n) => n.replace(/`/g, ""));
    const marks = [];
    if (idx.unique) marks.push("唯一");
    if (displayCols.length > 1) marks.push("复合");
    if (idx.implicitFk) marks.push("FK 隐含");
    for (const name of displayCols) {
      const col = colByName.get(name);
      if (!col) problems.push(`${tableName}：索引 ${idx.name} 引用了不存在的列 ${name}`);
      else col.index += `${col.index ? " " : ""}\`${idx.name}\`${marks.length ? `（${marks.join("，")}）` : ""}`;
    }
    if (displayCols.length > 1 || idx.unique || idx.implicitFk) {
      const notes = [];
      if (idx.unique) notes.push("唯一");
      if (displayCols.length > 1) notes.push(`列：${displayCols.map((n) => `\`${n}\``).join("、")}（照声明顺序）`);
      if (idx.fieldUnique) notes.push("来自字段上的 unique()，名字按 DBAL 的 UNIQ_ 规则生成");
      if (idx.implicitFk) notes.push("DBAL 为外键自动补的普通索引");
      indexNotes.push(`\`${idx.name}\`：${notes.join("；")}。`);
    }
  }
  // 多对多 join 表：独立成表
  const joinTableDefs = t.joinTables.map((jt) => {
    const cols = [jt.ownColumn, jt.inverseColumn];
    if (!jt.ownColumn || !jt.inverseColumn) {
      problems.push(`${jt.name}：join 表缺 addJoinColumn/addInverseJoinColumn`);
      return null;
    }
    const secondIdxName = generatedIndexName(jt.name, [cols[1].column], "IDX");
    const defs = cols.map((jc, i) => {
      const parts = ["主键（复合）", `外键 → \`${i === 0 ? tableName : TARGET_TABLES[jc.targetShort] ?? "?"}\.${jc.referenced}\`${jc.onDelete ? ON_DELETE_TEXT[ON_DELETE_TEXT[jc.onDelete] !== undefined ? jc.onDelete : jc.onDelete.toUpperCase()] ?? `（onDelete: ${jc.onDelete}）` : ""}`];
      return {
        name: jc.column,
        field: jt.field,
        type: "bigint",
        typeTag: "unsigned:true",
        constraint: esc(parts.join("；")),
        index: i === 0 ? "主键" : `\`${secondIdxName}\`（FK 隐含）`,
      };
    });
    return {
      table: jt.name,
      source: { file: rel, start: jt.start, end: jt.end },
      label: "多对多 join 表声明（setJoinTable 链）",
      columns: defs,
      indexNotes: [
        `复合主键：\`${cols.map((c) => c.column).join("、")}\`（ORM 3.7 的 SchemaTool 对多对多 join 表用两个外键列建复合主键，第一列因此不再单独建索引）。`,
        `\`${secondIdxName}\`：DBAL 为第二列的外键自动补的普通索引（名字按 DBAL 的 IDX_ 规则计算）。`,
      ],
    };
  }).filter(Boolean);
  return {
    def: {
      table: tableName,
      source: { file: rel, start: t.start, end: t.end },
      label: "Doctrine 映射（函数式 mapping）",
      columns: colDefs,
      indexNotes: indexNotes.length ? indexNotes : undefined,
    },
    joinTableDefs,
  };
}

let entityMismatches = [];
const ENTITY_FILES = {
  short_urls: "module/Core/src/ShortUrl/Entity/ShortUrl.php",
  domains: "module/Core/src/Domain/Entity/Domain.php",
  tags: "module/Core/src/Tag/Entity/Tag.php",
  visits: "module/Core/src/Visit/Entity/Visit.php",
  visit_locations: "module/Core/src/Visit/Entity/VisitLocation.php",
  short_url_visits_counts: "module/Core/src/Visit/Entity/ShortUrlVisitsCount.php",
  orphan_visits_counts: "module/Core/src/Visit/Entity/OrphanVisitsCount.php",
  short_url_redirect_rules: "module/Core/src/RedirectRule/Entity/ShortUrlRedirectRule.php",
  redirect_conditions: "module/Core/src/RedirectRule/Entity/RedirectCondition.php",
  geolocation_db_updates: "module/Core/src/Geolocation/Entity/GeolocationDbUpdate.php",
  api_keys: "module/Rest/src/Entity/ApiKey.php",
  api_key_roles: "module/Rest/src/Entity/ApiKeyRole.php",
};

// 实体类里声明的属性名（含构造器提升属性）；跳过普通方法行，构造器的提升参数算属性
function readEntityProps(file) {
  const props = new Set();
  for (const line of readFileSync(file, "utf8").split("\n")) {
    if (/function/.test(line) && !/__construct/.test(line)) continue;
    const re = /(?:private|public|protected)\s*(?:\(set\))?[^$]*?\$(\w+)/g;
    for (const m of line.matchAll(re)) props.add(m[1]);
  }
  return props;
}

emit({
  project: "shortlink-shlink",
  title: "shlink",
  typeHeader: "类型",
  fieldHeader: "实体字段",
  tagHeader: "类型修饰",
  usage: `源码根目录须是 shlinkio/shlink 在 commit ${BASELINE} 上的源码，含 module/Core/config/entities-mappings/、module/Rest/config/entities-mappings/、module/Core/migrations/ 与 module/Core/src/Visit/Model/Visitor.php。`,
  intro: "表由 Doctrine ORM 3 的函数式映射声明（`module/*/config/entities-mappings/*.php`，每个实体一个文件），安装时由 ORM SchemaTool 按 DBAL 规则生成 DDL，增量变更走 `module/Core/migrations/`；本文件逐列照录映射声明，由 `scripts/extract/shortlink-shlink.mjs` 从源码提取，不做概括。",
  legend: [
    "**列**：映射里 `columnName()` 指定的列名；没有 `columnName()` 的字段按字段名作列名（本项目里只有全小写的单词字段才这样写，没有驼峰派生）。源码里 `` `date` `` / `` `key` `` 这类带反引号的写法是保留字转义，列名本身不带反引号。",
    "**实体字段**：映射里的 `createField` / 关联属性名（PHP 属性）。字段名与列名不同的都来自显式 `columnName()`。",
    "**类型**：Doctrine DBAL 类型，照映射写法。DBAL 4 的平台渲染：string+length→varchar(n)、string→varchar(255)（ORM 对不写 length 的 string 按 255 生成）、text→text、binary+length→binary(n)、integer→int、bigint→bigint、boolean→bool/tinyint(1)、json→json、chronos_datetime→各平台的 datetime（`ChronosDateTimeType` 是 DateTimeImmutableType 的子类）。",
    "**类型修饰**：`length:`（varchar/binary/text 限长；`Visitor::*` 是 `module/Core/src/Visit/Model/Visitor.php` 里的列宽常量，括号里给出数值）、`unsigned:true`、`charset:`/`collation:`（`fieldWithUtf8Charset()` 只对 pdo_mysql 生效；`Latin1_General_CS_AS` 只对 pdo_sqlsrv 生效）、`enumType:`（PHP 枚举，DDL 仍是字符串列）。",
    "**约束与默认值**：字段映射未写 `nullable()` 时按 ORM 规则生成 NOT NULL，所以绝大多数列都标「非空」；ManyToOne 的 `addJoinColumn` 相反——未写 `nullable` 默认可空。`option('default', …)` 是数据库层默认值。外键写在列上并给出 on_delete 行为。",
    "**索引**：`addIndex` / `addUniqueConstraint` / 字段上的 `unique()`，名字照录；`unique()` 生成列级唯一索引，名字按 DBAL 的 `UNIQ_<crc32(表)><crc32(列)>` 规则生成。每个外键 DBAL 会自动补一个普通索引（`IDX_` 同法命名），除非已有索引以这些列打头（含主键）——这类标「FK 隐含」。多对多 join 表由 SchemaTool 用两个外键列建复合主键。",
  ],
  SECTION_SLUGS,
  source: `shlinkio/shlink @ commit \`${BASELINE}\`（MIT）的 \`module/Core/config/entities-mappings/\` 与 \`module/Rest/config/entities-mappings/\`（每个表的「来源」行给出映射文件的行号范围）；多对多 join 表的声明在宿主实体的映射里。索引与外键的派生规则出自 doctrine/orm 3.7 的 \`src/Tools/SchemaTool.php\` 与 doctrine/dbal 4 的 \`src/Schema/AbstractAsset.php\`、\`src/Schema/Table.php\`（composer.json 约束 ORM ^3.7、DBAL ^4.4）；增量变更在 \`module/Core/migrations/\`，与映射不一致的地方已写进各表备注。`,
  extract: ({ sections, repoRoot, problems }) => {
    const visitorLengths = loadVisitorConstants(repoRoot);
    const defs = new Map();
    for (const tableName of Object.keys(MAPPING_FILES)) {
      const { def, joinTableDefs } = buildTableDef(repoRoot, tableName, problems, visitorLengths);
      defs.set(tableName, def);
      for (const jt of joinTableDefs) defs.set(jt.table, jt);
    }
    // visits 的第二个索引只存在于迁移里，补进表定义
    const visits = defs.get("visits");
    visits.indexNotes = [
      ...(visits.indexNotes ?? []),
      "`visits_potential_bot_IDX`：列：`potential_bot`；来自迁移 `module/Core/migrations/Version20230303164233.php:17-24`——它删掉 Version20230211171904 建的旧索引 `IDX_visits_potential_bot`（short_url_id、potential_bot 复合）换成单列。",
    ];
    const potentialBot = visits.columns.find((c) => c.name === "potential_bot");
    if (potentialBot) potentialBot.index = potentialBot.index ? `${potentialBot.index} \`visits_potential_bot_IDX\`` : "`visits_potential_bot_IDX`";
    // 迁移相关备注
    defs.get("redirect_conditions_in_short_url_redirect_rules").note =
      "迁移 `module/Core/migrations/Version20240224115725.php:53-83`（createTable 到 setPrimaryKey）在升级路径里显式建表：列与外键一致（外键另带 onUpdate RESTRICT），但复合主键列顺序相反——迁移是 `redirect_condition_id`、`short_url_redirect_rule_id`，ORM SchemaTool 按映射的声明顺序（本表侧列在前）；全新安装由 SchemaTool 生成。";
    defs.get("short_urls_in_tags").note =
      "宿主实体是 ShortUrl（setJoinTable 链）；Tag 侧是反向声明（module/Core/config/entities-mappings/Shlinkio.Shlink.Core.Tag.Entity.Tag.php:26 的 addInverseManyToMany），不产生 DDL。";
    defs.get("short_url_visits_counts").note =
      "建表迁移 `module/Core/migrations/Version20240306132518.php:15-48` 与映射的差异：slot_id 在迁移里 default 1，映射未声明默认值；映射为准（全新安装按映射生成）。";
    defs.get("orphan_visits_counts").note =
      "建表迁移 `module/Core/migrations/Version20240331111103.php:19-46` 与映射的差异：slot_id 在迁移里 default 1，映射未声明默认值。";
    defs.get("geolocation_db_updates").note =
      "建表迁移 `module/Core/migrations/Version20241212131058.php:22-50` 与映射的差异：date_created/date_updated 在迁移里 default CURRENT_TIMESTAMP、status 在迁移里 default 'in-progress'，映射均未声明默认值（映射为准，全新安装按映射生成）。";
    defs.get("short_url_redirect_rules").note =
      "建表迁移 `module/Core/migrations/Version20240224115725.php:24-41` 与映射的差异：priority 在迁移里 unsigned+default 1，映射未声明；映射为准。";
    defs.get("redirect_conditions").note =
      "建表迁移 `module/Core/migrations/Version20240224115725.php:43-51` 里 match_value 当初是 NOT NULL，后由迁移 `module/Core/migrations/Version20250722060208.php:17-21` 改为可空，与现在的映射一致。";
    const out = new Map();
    for (const s of sections) {
      const list = [];
      for (const t of s.tables) {
        const d = defs.get(t);
        if (!d) {
          problems.push(`全景里的 ${t} 没有对应的 Doctrine 映射`);
          continue;
        }
        list.push(d);
        // 交叉校验：映射字段名 vs 实体属性名
        if (JOIN_TABLES.has(t) || !ENTITY_FILES[t]) continue;
        const props = readEntityProps(join(repoRoot, ENTITY_FILES[t]));
        for (const c of d.columns) {
          if (c.field === "id") continue; // 12 个实体都不声明 id，由 Doctrine 生成器管理（已逐个核对）
          if (!props.has(c.field)) entityMismatches.push(`${t}：映射字段 \`${c.field}\`（列 \`${c.name}\`）在实体 ${ENTITY_FILES[t]} 里没有同名属性`);
        }
      }
      out.set(s.title, list);
    }
    return out;
  },
  crossCheck: () => [
    `映射字段名与实体属性名对不上 ${entityMismatches.length} 个`,
    ...entityMismatches.map((m) => `  ${m}`),
  ],
});
