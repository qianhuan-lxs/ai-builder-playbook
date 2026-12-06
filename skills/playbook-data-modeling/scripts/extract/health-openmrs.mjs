#!/usr/bin/env node
// 从 OpenMRS Core 的源码里提取每张表的原始字段，写成建模库的「表结构」文件。
// 用法：
//   node skills/playbook-data-modeling/scripts/extract/health-openmrs.mjs <源码根目录>
// 源码根目录是 openmrs/openmrs-core 在卡片声明的 commit 上的快照（tarball 解包即可），至少要包含
// api/src/main/resources/org/openmrs/liquibase/。输出写到 references/detail/health-openmrs/schema/，
// 一个子域一个文件，子域的划分取自全景。
// 这个项目的表由 Liquibase 管理：新装取最新时代的完整快照（snapshots/schema-only/liquibase-schema-only-2.9.x.xml）
// 建全部 119 张表，再应用其后唯一的时代增量 updates/liquibase-update-to-latest-3.0.x.xml——增量再建 1 张
// user_security_state，最终 schema 共 120 张（选最新快照见
// api/src/main/java/org/openmrs/liquibase/ChangeLogVersionFinder.java 的 getLatestSnapshotVersion，根
// api/src/main/resources/liquibase-update-to-latest.xml 只 include 3.0.x）。本脚本按文件顺序回放快照里的
// createTable / addUniqueConstraint / createIndex / addForeignKeyConstraint，再回放 3.0.x 的 addColumn /
// modifyDataType / createIndex——preConditions 里的 columnExists / indexExists 判定按 liquibase 语义对
// 「快照 + 已应用增量」的当前状态求值；dbms="postgresql" 的 changeset 与纯数据变更（sqlCheck / customChange /
// update）跳过。XML 里的类型是 liquibase 的跨方言写法，照录不做方言转换；defaultValueComputed="NULL"
// 还原为默认 NULL，defaultValueComputed="current_timestamp()" 还原为默认 CURRENT_TIMESTAMP。
// 读全景、校验覆盖、写文件由 _shared.mjs 负责。
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { emit, esc } from "./_shared.mjs";

const BASELINE = "9119330";
const SNAP = "api/src/main/resources/org/openmrs/liquibase/snapshots/schema-only/liquibase-schema-only-2.9.x.xml";
const UPD = "api/src/main/resources/org/openmrs/liquibase/updates/liquibase-update-to-latest-3.0.x.xml";

// 全景小节 → 文件名。有对应深读的小节用深读的文件名，其余起简短英文名。
const SECTION_SLUGS = {
  概念字典: "concept-dictionary",
  人与病人身份: "patient-and-visit",
  就诊与观测: "obs-and-forms",
  表单引擎: "form-engine",
  医嘱与发药: "orders-and-dispense",
  程序与病人状态: "programs-and-states",
  "用户、权限与站点": "users-and-locations",
  平台设施: "platform",
};

// ---------- liquibase XML 的行级解析 ----------
// 生成的 changelog 格式规整：一个 changeSet 一个 change，元素一行一个；唯一的例外是 form 表复合索引的
// 两个 <column> 写在同一行。因此按行扫描即可，不需要完整 XML 解析器。
const attrsOf = (s) => Object.fromEntries([...s.matchAll(/([a-zA-Z]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
const colTags = (line) => [...line.matchAll(/<column\b([^>]*?)\/?>/g)].map((m) => attrsOf(m[1]));

function parseChangelog(path, source) {
  // source：相对仓库根的路径（SNAP / UPD），写进每个 change，供回放阶段区分快照与增量
  const rawLines = readFileSync(path, "utf8").split("\n");
  // 逻辑行合并：addUniqueConstraint / addForeignKeyConstraint 会跨行书写（3.0.x 里如此），
  // 把不闭合的元素行与后续行合并成一行，行号取首行
  const lines = [];
  for (let i = 0; i < rawLines.length; i++) {
    let text = rawLines[i];
    const startLine = i + 1;
    // 这两个元素总是自闭合（/> 结束）；没见到 /> 就继续吞下一行
    while ((/<(?:addUniqueConstraint|addForeignKeyConstraint)\b/.test(text) && !text.includes("/>")) && i + 1 < rawLines.length) {
      i++;
      text += " " + rawLines[i].trim();
    }
    lines.push({ text, startLine });
  }
  const changeSets = []; // { id, dbms, pre, changes: [{kind, start, end, file, …}] }
  let cs = null;
  let table = null; // 正在收集的 createTable / addColumn
  let index = null;
  let inNot = false;
  let inAnd = false;
  let inPre = false;
  for (const { text: L, startLine } of lines) {
    let m;
    if ((m = /<changeSet\b([^>]*)>/.exec(L))) {
      const a = attrsOf(m[1]);
      cs = { id: a.id ?? "", dbms: a.dbms ?? "", pre: null, changes: [] };
      changeSets.push(cs);
      continue;
    }
    if (/<\/changeSet>/.test(L)) {
      cs = null;
      continue;
    }
    if (!cs) continue;
    // ---- preConditions：收集判定要素，闭块后由 apply 阶段求值 ----
    if (/<preConditions\b/.test(L)) {
      inPre = true;
      cs.pre = { cols: [], negCols: [], andCols: null, negIndex: null, index: null, table: null, data: false };
      continue;
    }
    if (inPre) {
      if (/<not>/.test(L)) inNot = true;
      if (/<and>/.test(L)) inAnd = true;
      if ((m = /<columnExists\b([^/>]*)/.exec(L))) {
        const a = attrsOf(m[1]);
        if (inNot && inAnd) cs.pre.andCols = [...(cs.pre.andCols ?? []), a];
        else if (inNot) cs.pre.negCols.push(a);
        else cs.pre.cols.push(a);
      }
      if ((m = /<indexExists\b([^/>]*)/.exec(L))) {
        if (inNot) cs.pre.negIndex = attrsOf(m[1]);
        else cs.pre.index = attrsOf(m[1]);
      }
      if ((m = /<tableExists\b([^/>]*)/.exec(L))) cs.pre.table = attrsOf(m[1]);
      if (/sqlCheck|customChange/.test(L)) cs.pre.data = true;
      if (/<\/preConditions>/.test(L)) {
        inPre = false;
        inNot = inAnd = false;
      }
      continue;
    }
    // ---- change 元素 ----
    if ((m = /<createTable\b([^>]*)>/.exec(L))) {
      table = { kind: "createTable", tableName: attrsOf(m[1]).tableName, start: startLine, end: 0, columns: [], file: source };
      cs.changes.push(table);
      continue;
    }
    if (table && /<\/createTable>/.test(L)) {
      table.end = startLine;
      table = null;
      continue;
    }
    if (table?.kind === "createTable" && /<column\b/.test(L)) {
      for (const a of colTags(L)) table.columns.push({ ...a, cons: null });
      continue;
    }
    if (table?.kind === "createTable" && (m = /<constraints\b([^/>]*)\/>/.exec(L)) && table.columns.length) {
      const last = table.columns[table.columns.length - 1];
      if (!last.cons) last.cons = attrsOf(m[1]);
      continue;
    }
    if ((m = /<addColumn\b([^>]*)>/.exec(L))) {
      table = { kind: "addColumn", tableName: attrsOf(m[1]).tableName, start: startLine, end: 0, columns: [], file: source };
      cs.changes.push(table);
      continue;
    }
    if (table?.kind === "addColumn" && /<\/addColumn>/.test(L)) {
      table.end = startLine;
      table = null;
      continue;
    }
    if (table?.kind === "addColumn" && /<column\b/.test(L)) {
      for (const a of colTags(L)) table.columns.push({ ...a, cons: null });
      continue;
    }
    if ((m = /<modifyDataType\b([^/>]*)\/?>/.exec(L))) {
      const a = attrsOf(m[1]);
      cs.changes.push({ kind: "modifyDataType", tableName: a.tableName, columnName: a.columnName, newDataType: a.newDataType, start: startLine, end: startLine, file: source });
      continue;
    }
    if ((m = /<createIndex\b([^>]*)>/.exec(L))) {
      const a = attrsOf(m[1]);
      index = { kind: "createIndex", indexName: a.indexName, tableName: a.tableName, unique: a.unique === "true", start: startLine, end: 0, cols: [], file: source };
      cs.changes.push(index);
      continue;
    }
    if (index && /<\/createIndex>/.test(L)) {
      index.end = startLine;
      index = null;
      continue;
    }
    if (index && /<column\b/.test(L)) {
      for (const a of colTags(L)) index.cols.push(a.name); // 索引列只关心名字；defaultValue 属性是生成器噪音
      continue;
    }
    if ((m = /<addUniqueConstraint\b([^>]*?)\s*\/>/.exec(L))) {
      const a = attrsOf(m[1]);
      cs.changes.push({ kind: "addUniqueConstraint", constraintName: a.constraintName, tableName: a.tableName, cols: a.columnNames.split(/\s*,\s*/), start: startLine, end: startLine, file: source });
      continue;
    }
    if ((m = /<addForeignKeyConstraint\b([^>]*?)\s*\/>/.exec(L))) {
      const a = attrsOf(m[1]);
      cs.changes.push({
        kind: "addForeignKeyConstraint",
        constraintName: a.constraintName,
        baseTableName: a.baseTableName,
        cols: a.baseColumnNames.split(/\s*,\s*/),
        referencedTableName: a.referencedTableName,
        referencedColumnNames: a.referencedColumnNames,
        onDelete: a.onDelete,
        onUpdate: a.onUpdate,
        start: startLine,
        end: startLine,
        file: source,
      });
      continue;
    }
  }
  return changeSets;
}

// 把解析出的 changeset 序列回放到状态上。返回 { tables, indexes, uniqueConstraints, fks, createdTables }。
function replay(changeSets, problems) {
  const state = { tables: [], indexes: [], uniqueConstraints: [], fks: [], createdTables: [] };
  const findTable = (name) => state.tables.find((t) => t.name === name);
  const hasCol = (t, c) => Boolean(t && t.columns.some((x) => x.name === c));
  for (const cs of changeSets) {
    if (cs.dbms && cs.dbms !== "mysql") continue; // updates 里有 dbms="postgresql" 的运行时扩展创建
    if (!cs.changes.length) continue;
    const pre = cs.pre ?? { cols: [], negCols: [], andCols: null, negIndex: null, index: null, table: null, data: false };
    // 结构前置条件求值：返回 false 表示该 changeset 在「快照 + 前面增量」的状态上被 MARK_RAN 跳过
    let applies = true;
    if (pre.data) applies = false; // sqlCheck / customChange 是数据变更
    else if (pre.table) applies = !state.tables.some((t) => t.name === pre.table.tableName); // not tableExists：新装路径上表不存在，成立
    else if (pre.negIndex) applies = !state.indexes.some((x) => x.table === pre.negIndex.tableName && x.indexName === pre.negIndex.indexName);
    else if (pre.index) applies = state.indexes.some((x) => x.table === pre.index.tableName && x.indexName === pre.index.indexName);
    else if (pre.andCols) applies = !pre.andCols.every((a) => hasCol(findTable(a.tableName), a.columnName));
    else if (pre.negCols.length) applies = !pre.negCols.every((a) => hasCol(findTable(a.tableName), a.columnName));
    else if (pre.cols.length) applies = pre.cols.every((a) => hasCol(findTable(a.tableName), a.columnName));
    if (!applies) continue;
    for (const ch of cs.changes) {
      if (ch.kind === "createTable") {
        const fromUpdates = ch.file === UPD;
        const t = { name: ch.tableName, changeSetId: cs.id, start: ch.start, end: ch.end, file: ch.file, columns: ch.columns, snapshotColumnCount: ch.columns.length, notes: [], fromUpdates };
        state.tables.push(t);
        if (fromUpdates) state.createdTables.push({ name: ch.tableName, changeSetId: cs.id, start: ch.start, end: ch.end });
        continue;
      }
      const t = findTable(ch.kind === "addForeignKeyConstraint" ? ch.baseTableName : ch.tableName);
      if (!t) { problems.push(`${ch.file}:${ch.start} ${ch.kind} 指向不存在的表 ${ch.tableName ?? ch.baseTableName}`); continue; }
      const fromUpd = ch.file === UPD; // 只有 3.0.x 增量的改动才进「来源」行备注
      if (ch.kind === "addColumn") {
        for (const col of ch.columns) {
          if (hasCol(t, col.name)) { problems.push(`增量给 ${t.name} 追加已存在的列 ${col.name}`); continue; }
          t.columns.push({ ...col, cons: null });
        }
        if (fromUpd) t.notes.push({ changeSetId: cs.id, desc: `追加列 ${ch.columns.map((c) => c.name).join("、")}`, start: ch.start, end: ch.end });
        continue;
      }
      if (ch.kind === "modifyDataType") {
        const col = t.columns.find((x) => x.name === ch.columnName);
        if (!col) { problems.push(`增量改不存在的列 ${t.name}.${ch.columnName}`); continue; }
        col.type = ch.newDataType;
        if (fromUpd) t.notes.push({ changeSetId: cs.id, desc: `${ch.columnName} 的类型改为 ${ch.newDataType}`, start: ch.start, end: ch.end });
        continue;
      }
      if (ch.kind === "createIndex") {
        for (const c of ch.cols) if (!hasCol(t, c)) problems.push(`索引 ${ch.indexName} 的列 ${c} 不在表 ${t.name} 里`);
        state.indexes.push({ table: ch.tableName, name: ch.indexName, unique: ch.unique, cols: ch.cols, file: ch.file, fromUpdates: fromUpd });
        if (fromUpd) t.notes.push({ changeSetId: cs.id, desc: `添加索引 ${ch.indexName}`, start: ch.start, end: ch.end });
        continue;
      }
      if (ch.kind === "addUniqueConstraint") {
        for (const c of ch.cols) if (!hasCol(t, c)) problems.push(`唯一约束 ${ch.constraintName} 的列 ${c} 不在表 ${t.name} 里`);
        state.uniqueConstraints.push({ table: ch.tableName, name: ch.constraintName, cols: ch.cols, file: ch.file });
        if (fromUpd) t.notes.push({ changeSetId: cs.id, desc: `添加唯一约束 ${ch.constraintName}`, start: ch.start, end: ch.end });
        continue;
      }
      if (ch.kind === "addForeignKeyConstraint") {
        for (const c of ch.cols) if (!hasCol(t, c)) problems.push(`外键 ${ch.constraintName} 的列 ${c} 不在表 ${t.name} 里`);
        if (!findTable(ch.referencedTableName)) problems.push(`外键 ${ch.constraintName} 的目标表 ${ch.referencedTableName} 不在 schema 里`);
        state.fks.push({ table: ch.baseTableName, name: ch.constraintName, cols: ch.cols, ref: `${ch.referencedTableName}.${ch.referencedColumnNames}`, onDelete: ch.onDelete, onUpdate: ch.onUpdate, file: ch.file });
        continue;
      }
    }
  }
  return state;
}

// ---------- 列与约束的还原 ----------
function defaultText(col) {
  if (col.defaultValueComputed !== undefined) {
    const v = col.defaultValueComputed;
    if (v === "NULL") return "默认 `NULL`";
    if (v === "current_timestamp()") return "默认 `CURRENT_TIMESTAMP`";
    return `默认 \`${v}\``;
  }
  if (col.defaultValueNumeric !== undefined) return `默认 \`${col.defaultValueNumeric}\``;
  if (col.defaultValueBoolean !== undefined) return `默认 \`${col.defaultValueBoolean}\``;
  if (col.defaultValue !== undefined) return `默认 \`${col.defaultValue}\``;
  return "";
}

function fkText(fk) {
  let s = `外键 → \`${fk.ref}\``;
  if (fk.onDelete) s += `（${fk.onDelete}）`; // 未声明 onDelete 的外键不写括号（3.0.x 增量的 3 个如此）
  if (fk.onUpdate && fk.onUpdate !== "RESTRICT") s += `，onUpdate ${fk.onUpdate}`;
  return s;
}

function toDef(t, fks, indexes, uniqs) {
  const detail = [];
  const pks = t.columns.filter((c) => c.cons?.primaryKey === "true");
  const tableFks = fks.filter((f) => f.table === t.name && f.cols.length === 1);
  const tableIndexes = indexes.filter((x) => x.table === t.name);
  const tableUniqs = uniqs.filter((u) => u.table === t.name);
  const columns = t.columns.map((col) => {
    const c = col.cons ?? {};
    const parts = [];
    if (c.primaryKey === "true") parts.push("主键");
    if (col.autoIncrement === "true") parts.push("自增");
    if (c.nullable === "false") parts.push("非空");
    if (c.unique === "true") parts.push("唯一");
    const d = defaultText(col);
    if (d) parts.push(d);
    const fk = tableFks.find((f) => f.cols[0] === col.name);
    if (fk) parts.push(fkText(fk));
    const idxLabels = tableIndexes.filter((x) => x.cols.includes(col.name)).map((x) => {
      const marks = [];
      if (x.unique) marks.push("唯一");
      if (x.cols.length > 1) marks.push("复合");
      return `\`${x.name}\`${marks.length ? `（${marks.join("，")}）` : ""}`;
    });
    for (const u of tableUniqs) if (u.cols.includes(col.name)) idxLabels.push(`\`${u.name}\`（唯一约束）${u.cols.length > 1 ? "（复合）" : ""}`);
    return { name: col.name, type: col.type, constraint: esc(parts.join("；")), index: idxLabels.join(" ") };
  });
  if (pks.length > 1) detail.push(`主键（复合）：${pks.map((c) => `\`${c.name}\``).join("、")}。`);
  if (!pks.length) detail.push("无主键：快照与增量都未定义主键。");
  for (const x of tableIndexes) {
    const marks = [];
    if (x.unique) marks.push("唯一");
    if (x.cols.length > 1) marks.push("复合");
    detail.push(`索引 \`${x.name}\`${marks.length ? `（${marks.join("，")}）` : ""}：列 ${x.cols.map((c) => `\`${c}\``).join("、")}${x.fromUpdates ? "（3.0.x 增量添加）" : ""}。`);
  }
  for (const u of tableUniqs) detail.push(`唯一约束 \`${u.name}\`（addUniqueConstraint）：列 ${u.cols.map((c) => `\`${c}\``).join("、")}。`);
  // 增量建表自身 changeset 里的约束属于「建表」，不算「其后改动」
  const laterNotes = t.notes.filter((n) => !t.fromUpdates || n.changeSetId !== t.changeSetId);
  const notes = laterNotes.map((n) => `\`${UPD}:${n.start}-${n.end}\`（${n.changeSetId}，${n.desc}）`);
  const note = notes.length
    ? `${t.fromUpdates ? "本表在 2.9.x 快照里不存在，由 3.0.x 增量迁移建表，属快照口径之外的补充。" : ""}3.0.x 增量在其后改动本表，列清单已并入：${notes.join("；")}。`
    : t.fromUpdates
      ? "本表在 2.9.x 快照里不存在，由 3.0.x 增量迁移建表，属快照口径之外的补充；建表与约束都在上方行号范围内。"
      : "";
  return {
    table: t.name,
    source: { file: t.file, start: t.start, end: t.end },
    label: `liquibase createTable（changeSet \`${t.changeSetId}\`）`,
    columns,
    indexNotes: detail,
    note,
  };
}

// ---------- 交叉校验线索（在 extract 里对解析状态算好，crossCheck 只负责打印） ----------
let crossCheckMessages = [];

function buildCrossCheck(state, repoRoot, problems) {
  const messages = [];
  // 线索一：ORM 映射声明的列名必须能在 DDL 里找到。归因规则：
  // - hbm：property/id/many-to-one 等属于 <class>（或 <joined-subclass>）的表；<set>/<bag>/<list>/<map> 集合
  //   内部的 key/element/many-to-many 属于集合自带的 table 属性指向的表（inverse 集合没有 table 属性，跳过）。
  // - JPA：@Column/@JoinColumn 默认属于 @Table 的表；@JoinColumn 写在 @JoinTable(name=…) 括号里时属于连接表；
  //   紧跟 @ElementCollection/@CollectionOfElements/@ManyToMany（无 @JoinTable）的属于伴生集合表，只查「存在性」。
  const allCols = new Set(state.tables.flatMap((t) => t.columns.map((c) => c.name)));
  const ormCols = new Map(); // 表名 → Set(列名)
  const companion = new Set(); // 集合伴生表的列名（只做全局存在性检查）
  const addOrm = (table, col) => {
    if (!table || !col) return;
    if (!ormCols.has(table)) ormCols.set(table, new Set());
    ormCols.get(table).add(col);
  };
  const hbmDir = join(repoRoot, "api/src/main/resources/org/openmrs/api/db/hibernate");
  for (const f of readdirSync(hbmDir).filter((x) => x.endsWith(".hbm.xml"))) {
    const lines = readFileSync(join(hbmDir, f), "utf8").split("\n");
    let classTable = null;
    let curTable = null;
    let jsDepth = 0;
    let coll = null; // 集合状态：null=不在集合里，否则是集合的 table 属性值（可能为 null=inverse 集合）
    for (const L of lines) {
      let m;
      if ((m = /<(property|id|many-to-one|one-to-one|version|timestamp|key-property|key-many-to-one|nested)\b[^>]*?column="([^"]+)"/.exec(L))) {
        if (coll === null) addOrm(curTable, m[2]);
        else if (coll) addOrm(coll, m[2]);
      } else if (coll !== null && (m = /<(?:key|element|many-to-many|index|list-index|map-key)\b[^>]*?column="([^"]+)"/.exec(L))) {
        if (coll) addOrm(coll, m[1]);
      }
      if ((m = /<class\b[^>]*table="([^"]+)"/.exec(L))) {
        classTable = m[1];
        curTable = classTable;
        jsDepth = 0;
        coll = null;
      } else if ((m = /<joined-subclass\b[^>]*table="([^"]+)"/.exec(L))) {
        jsDepth++;
        curTable = m[1];
        coll = null;
      } else if (/<\/joined-subclass>/.test(L)) {
        jsDepth--;
        if (jsDepth <= 0) curTable = classTable;
      } else if ((m = /<(?:set|bag|list|map|primitive-array)\b([^>]*)>/.exec(L))) {
        coll = /table="([^"]+)"/.exec(m[1])?.[1] ?? null;
      } else if (/<\/(?:set|bag|list|map|primitive-array)>/.test(L)) {
        coll = null;
      }
    }
  }
  const javaDir = join(repoRoot, "api/src/main/java/org/openmrs");
  for (const f of readdirSync(javaDir).filter((x) => x.endsWith(".java"))) {
    const text = readFileSync(join(javaDir, f), "utf8");
    const classTable = /@Table\s*\(\s*name\s*=\s*"([^"]+)"/.exec(text)?.[1];
    if (!classTable) continue;
    // 逐个 @Column / @JoinColumn：看它前面最近的集合类注解是什么，决定归到哪张表
    const ann = /\B@(Column|JoinColumn|JoinTable|ElementCollection|CollectionOfElements|ManyToMany|OneToMany|MapKeyColumn)\b/g;
    let pendingCollection = null; // 最近一个尚未被 @JoinTable 接管的集合注解
    let m;
    while ((m = ann.exec(text))) {
      const at = m.index;
      const kind = m[1];
      // 取这个注解的参数文本（JoinTable 的括号里有嵌套，按深度配对）
      let args = "";
      let i = ann.lastIndex;
      while (text[i] && /\s/.test(text[i])) i++;
      if (text[i] === "(") {
        let depth = 0;
        let j = i;
        for (; j < text.length; j++) {
          if (text[j] === "(") depth++;
          else if (text[j] === ")") {
            depth--;
            if (!depth) break;
          }
        }
        args = text.slice(i + 1, j);
        ann.lastIndex = j + 1;
      }
      const nameIn = /name\s*=\s*"([^"]+)"/.exec(args)?.[1];
      if (kind === "JoinTable") {
        pendingCollection = null;
        // 连接表本身：joinColumns / inverseJoinColumns 里的列属于连接表
        for (const c of args.matchAll(/@JoinColumn\s*\([^)]*?name\s*=\s*"([^"]+)"/g)) addOrm(nameIn, c[1]);
        continue;
      }
      if (kind === "JoinColumn" || kind === "Column") {
        // 归因边界：Java 成员声明以分号结束，所以只看上一个分号之后、本注解之前的注解块
        const before = text.slice(text.lastIndexOf(";", at) + 1, at);
        const joinTable = /@JoinTable\s*\(\s*name\s*=\s*"([^"]+)"/.exec(before)?.[1];
        if (joinTable) addOrm(joinTable, nameIn);
        else if (pendingCollection) { if (nameIn) companion.add(nameIn); }
        else addOrm(classTable, nameIn);
        continue;
      }
      if (kind === "MapKeyColumn") {
        if (nameIn) companion.add(nameIn);
        continue;
      }
      // ElementCollection / CollectionOfElements / ManyToMany / OneToMany：后面若紧跟 @JoinTable 会被清空
      pendingCollection = kind;
    }
  }
  const mism = [];
  let mappedTables = 0;
  let ormColCount = 0;
  for (const [table, cols] of ormCols) {
    cols.delete("§join-table");
    if (!cols.size) continue;
    const t = state.tables.find((x) => x.name === table);
    if (!t) {
      // 3.0.x 增量新建的表（如 user_security_state）有 ORM 映射但不在输出口径内，单独登记，不算失配
      if (!state.createdTables.some((x) => x.name === table)) mism.push(`${table}（ORM 映射了 schema 里没有的表）`);
      continue;
    }
    mappedTables++;
    ormColCount += cols.size;
    for (const c of cols) if (!t.columns.some((x) => x.name === c)) mism.push(`${table}.${c}（ORM 有、DDL 没有）`);
  }
  const companionMissing = [...companion].filter((c) => !allCols.has(c));
  messages.push(`ORM 线索（hbm.xml + JPA 注解）直接映射 ${mappedTables} 张表、${ormColCount} 个列名，伴生集合表列名 ${companion.size} 个；ORM 声明的列全部能在 DDL 里找到：${mism.length === 0 && companionMissing.length === 0 ? "是" : `否 → ${[...mism, ...companionMissing.map((c) => `${c}（伴生集合列）`)].join("；")}`}`);
  // 线索二：列数重数——建表段与 3.0.x 追加段各自与原文比对
  const snapLines = readFileSync(join(repoRoot, SNAP), "utf8").split("\n");
  const updLines = readFileSync(join(repoRoot, UPD), "utf8").split("\n");
  const rawCols = (lines, t) => lines.slice(t.start - 1, t.end).reduce((n, l) => n + (l.match(/<column /g) ?? []).length, 0);
  const recount = [];
  for (const t of state.tables) {
    if (t.fromUpdates) continue; // 增量新建的表不在快照口径内，不参与建表段重数
    if (rawCols(snapLines, t) !== t.snapshotColumnCount) recount.push(`${t.name}：快照建表段原文与解析不一致`);
    const added = t.columns.length - t.snapshotColumnCount;
    const addedRaw = t.notes.reduce((n, x) => n + (rawCols(updLines, { start: x.start, end: x.end }) || 0), 0);
    if (added && addedRaw !== added) recount.push(`${t.name}：3.0.x 追加段原文 ${addedRaw} 个 <column>，解析得 ${added}`);
  }
  messages.push(`建表列数与原文重数比对：${recount.length === 0 ? `${state.tables.filter((t) => !t.fromUpdates).length} 张全部一致` : recount.join("；")}`);
  // 线索三：主键列应显式非空
  const pkNoNotNull = state.tables.flatMap((t) => t.columns.filter((c) => c.cons?.primaryKey === "true" && c.cons?.nullable !== "false").map((c) => `${t.name}.${c.name}`));
  messages.push(`主键列未显式声明 nullable="false" 的：${pkNoNotNull.length ? pkNoNotNull.join("、") : "无"}`);
  if (state.createdTables.length) {
    messages.push(`3.0.x 增量新建的表（快照口径之外的补充，已按最终 schema 计入全景）：${state.createdTables.map((t) => `${t.name}（${UPD}:${t.start}-${t.end}）`).join("、")}`);
  }
  crossCheckMessages = messages;
}

emit({
  project: "health-openmrs",
  title: "openmrs-core",
  usage: `源码根目录须是 openmrs/openmrs-core 在 commit ${BASELINE} 上的快照，含 api/src/main/resources/org/openmrs/liquibase/（tarball 解包即可）。`,
  intro: "表由 Liquibase 管理：新装按最新时代快照 `liquibase-schema-only-2.9.x.xml` 一次建齐，再应用其后唯一的时代增量 3.0.x（含 1 张增量新建的表）；本文件逐列照录快照与增量的定义，由 `scripts/extract/health-openmrs.mjs` 从源码提取，不做概括。",
  legend: [
    "**列**：照录 liquibase `<column name>`；列顺序就是建表顺序，3.0.x 增量追加的列排在表尾（ALTER TABLE 追加语义）。",
    "**增量新建的表**：`user_security_state` 不在快照里，由 3.0.x 增量迁移创建，来源直接指向增量文件的 createTable 段。",
    "**类型**：照录 XML 的 `type` 属性。这是 liquibase 的跨方言通用类型（`BOOLEAN`、`CLOB`、`TEXT`、`datetime(0)` 等），同一份 changelog 面向 MySQL 系/H2/PostgreSQL（updates 里有限定 `dbms=\"postgresql\"` 的 changeset），实际落库类型由 liquibase 按方言转换，本清单不做方言转换。",
    "**约束与默认值**：主键、非空（`nullable=\"false\"`）、唯一（内联 `unique=\"true\"`）来自 `<constraints>`；默认值把 liquibase 的写法还原——`defaultValueComputed=\"NULL\"` 写成默认 `NULL`，`defaultValueComputed=\"current_timestamp()\"` 写成默认 `CURRENT_TIMESTAMP`，`defaultValueNumeric` / `defaultValueBoolean` / `defaultValue` 按字面照录。没有写「非空」的列即可空。",
    "**外键**：来自 `<addForeignKeyConstraint>`：快照的 448 个全部显式声明 onDelete 与 onUpdate，括号里写 onDelete（447 个 RESTRICT、1 个 CASCADE），onUpdate 非 RESTRICT 时补写在外键之后（8 个为 CASCADE）；3.0.x 增量的 3 个外键未声明行为，不写括号（MySQL 默认行为）。",
    "**索引**：名字来自 `<createIndex>`（468 个几乎全为单列索引，多数与同名外键配套；users 的两个登录索引来自 3.0.x 增量）与 4 个 `<addUniqueConstraint>`。列内联 `unique=\"true\"` 是无名的唯一约束，只写「唯一」不进「索引」列。",
    "**来源**：建表列给 `<createTable>` 的行号范围；3.0.x 增量改过的表（13 张）在来源行末尾注明增补的位置与 changeset id。",
  ],
  SECTION_SLUGS,
  source: `openmrs/openmrs-core（MPL-2.0）commit \`${BASELINE}\` 的 \`${SNAP}\`（全部建表）与 \`${UPD}\`（3.0.x 增量，新装取最新快照后应用，见 \`api/src/main/java/org/openmrs/liquibase/ChangeLogVersionFinder.java\`）：各表的「来源」行给出 liquibase 元素所在的文件与行号。`,
  extract: ({ sections, repoRoot, problems }) => {
    const snapChangeSets = parseChangelog(join(repoRoot, SNAP), SNAP);
    const updChangeSets = parseChangelog(join(repoRoot, UPD), UPD);
    const state = replay([...snapChangeSets, ...updChangeSets], problems);
    for (const t of state.tables) for (const c of t.columns) if (!c.type || !c.name) problems.push(`${t.name} 有一列缺 name/type（解析失败）`);
    buildCrossCheck(state, repoRoot, problems);
    if (problems.length) return new Map();
    const byName = new Map(state.tables.map((t) => [t.name, toDef(t, state.fks, state.indexes, state.uniqueConstraints)]));
    const out = new Map();
    for (const s of sections) out.set(s.title, s.tables.map((n) => byName.get(n)).filter(Boolean));
    return out;
  },
  crossCheck: () => crossCheckMessages,
});
