// 建模库「表结构」提取脚本的公共部分：读全景的小节、校验覆盖、按统一格式写出。
// 每个项目的提取脚本（同目录下的 <项目>.mjs）只负责一件事——把源码里的表定义翻译成 emit() 要的结构。
// 格式与纪律见 references/library-guide.md 的「表结构」一节。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const skillDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

// 全景：`## 子域名（N 张）` 下面一张表，每行第一列是表名；小节正文里的 .md 链接是深读。
export function readObjectMap(text) {
  const sections = [];
  let cur = null;
  for (const line of text.split("\n")) {
    const h = /^## (.+?)（(\d+) 张）\s*$/.exec(line);
    if (h) {
      cur = { title: h[1], declared: Number(h[2]), tables: [], links: [] };
      sections.push(cur);
    } else if (/^## /.test(line)) cur = null;
    if (!cur) continue;
    // 表名可以是大写开头（Prisma 项目直接用模型名当表名，如 LiteLLM_BudgetTable）
    const row = /^\|\s*[*`]?([A-Za-z_][A-Za-z0-9_]*)[*`]?\s*\|/.exec(line);
    if (row) cur.tables.push(row[1]);
    for (const m of line.matchAll(/\]\(([A-Za-z0-9_-]+\.md)\)/g)) if (m[1] !== "object-map.md" && !cur.links.includes(m[1])) cur.links.push(m[1]);
  }
  return sections;
}

export const esc = (s) => String(s).split("|").join("\\|");
// 不包在反引号里的单元格（如列注释）：尖括号文本不转义会被 GitHub 当成 HTML 标签吃掉。代码段里的 &lt; 不会被还原，所以只在纯文本格里转义
export const escText = (s) => esc(s).replace(/</g, "&lt;");

// 一张表：{ table, source: { file, start, end }, label, columns, relations?, indexNotes?, note? }
// 一列：{ name, field?, type, typeTag?, constraint, index, comment? }。field、typeTag、comment 是可选列，一个项目里要么每列都给，要么都不给。
function tableMd(t, view, problems) {
  const out = [`## ${t.table}`, ""];
  const src = t.source && t.source.file ? `\`${t.source.file}:${t.source.start}-${t.source.end}\`` : "";
  if (!src) problems.push(`${t.table} 没有给出「来源」的文件与行号`);
  out.push(`来源：${src}（${t.label}），${t.columns.length} 列。${t.note ?? ""}`, "");
  for (const c of t.columns) {
    if ((c.field !== undefined) !== Boolean(view.field)) problems.push(`${t.table}.${c.name}：field 列时有时无`);
    if ((c.typeTag !== undefined) !== Boolean(view.tag)) problems.push(`${t.table}.${c.name}：typeTag 列时有时无`);
    if ((c.comment !== undefined) !== Boolean(view.comment)) problems.push(`${t.table}.${c.name}：comment 列时有时无`);
  }
  if (t.columns.length) {
    const head = ["列", view.field, view.type, view.tag, "约束与默认值", "索引", view.comment].filter(Boolean);
    out.push(`| ${head.join(" | ")} |`, `| ${head.map(() => "---").join(" | ")} |`);
    for (const c of t.columns) {
      // 这几列的值已经由项目脚本排好版；空值在表里写「—」
      const cells = [`\`${c.name}\``];
      if (view.field) cells.push(`\`${esc(c.field)}\``);
      cells.push(`\`${esc(c.type)}\``);
      if (view.tag) cells.push(c.typeTag ? `\`${c.typeTag}\`` : "—");
      cells.push(c.constraint || "—", c.index || "—");
      if (view.comment) cells.push(c.comment ? escText(c.comment) : "—");
      out.push(`| ${cells.join(" | ")} |`);
    }
  }
  if (t.indexNotes?.length) out.push("", "索引明细：", "", ...t.indexNotes.map((n) => `- ${n}`));
  if (t.relations?.length) out.push("", "关联字段（不建列）：", "", ...t.relations.map((r) => `- ${r}`));
  return out.join("\n").trimEnd();
}

// config：project（detail 目录名）、title（展示名）、SECTION_SLUGS（全景小节 → 文件名）、intro（一句话：这个项目的表是怎么定义的）、
// legend（「怎么读」的条目）、source（「来源」里 [1] 后面的文字）、extract（把全景的小节翻译成表定义）、
// 可选：typeHeader / fieldHeader / tagHeader / commentHeader（表头；给了 fieldHeader、tagHeader、commentHeader 才有对应的列）、
// crossCheck（提取后的自检，返回要打印的条目）。
// 用法：node skills/playbook-data-modeling/scripts/extract/<项目>.mjs <源码根目录>
export function emit(config) {
  const { project, title, usage, source, intro, legend, SECTION_SLUGS, extract, typeHeader = "类型", fieldHeader, tagHeader, commentHeader, crossCheck } = config;
  const repoRoot = resolve(process.argv[2] ?? "");
  if (!process.argv[2] || !existsSync(repoRoot)) {
    console.error(`用法：node skills/playbook-data-modeling/scripts/extract/${project}.mjs <源码根目录>`);
    if (usage) console.error(usage);
    process.exit(2);
  }
  const projectDir = join(skillDir, "references", "detail", project);
  const outDir = join(projectDir, "schema");
  const problems = [];
  const mapText = readFileSync(join(projectDir, "object-map.md"), "utf8");
  // 基线行照抄全景的，口径与卡片、深读保持一致
  const baseline = mapText.split("\n").find((l) => /^> ?基线/.test(l))?.replace(/^> ?/, "") ?? "";
  if (!baseline) problems.push("object-map.md 里找不到以「基线」开头的引用行");
  const sections = readObjectMap(mapText);
  for (const s of sections) {
    if (s.tables.length !== s.declared) problems.push(`全景「${s.title}」声明 ${s.declared} 张，实际读到 ${s.tables.length} 张`);
    if (!SECTION_SLUGS[s.title]) problems.push(`全景小节「${s.title}」没有对应的文件名`);
  }
  const bySection = extract({ sections, repoRoot, problems }) ?? new Map();
  const provided = new Set();
  for (const [sectionTitle, defs] of bySection) {
    for (const d of defs) {
      if (provided.has(d.table)) problems.push(`${d.table} 被提取了两次`);
      provided.add(d.table);
    }
    if (!sections.some((s) => s.title === sectionTitle)) problems.push(`提取结果里有全景没有的小节「${sectionTitle}」`);
  }
  for (const s of sections) {
    for (const t of s.tables) if (!provided.has(t)) problems.push(`全景里的 ${t} 没有提取到定义`);
    for (const d of bySection.get(s.title) ?? []) if (!s.tables.includes(d.table)) problems.push(`提取到的表 ${d.table} 不在全景的「${s.title}」里`);
  }
  if (problems.length) {
    for (const p of problems) console.error(`error ${p}`);
    process.exit(1);
  }

  const view = { field: fieldHeader, type: typeHeader, tag: tagHeader, comment: commentHeader };
  mkdirSync(outDir, { recursive: true });
  const files = [];
  for (const s of sections) {
    const defs = bySection.get(s.title) ?? [];
    const byName = new Map(defs.map((d) => [d.table, d]));
    const tables = s.tables.map((t) => byName.get(t));
    const dives = s.links.filter((l) => l !== "object-map.md");
    const out = [
      `# ${title} 表结构：${s.title}`,
      "",
      `> ${intro} [1]`,
      "",
      `> ${baseline}`,
      "",
      `本子域 ${tables.length} 张表。${dives.length ? `读法与取舍见 ${dives.map((d) => `[${d.replace(".md", "")}](../${d})`).join("、")}；` : ""}全部业务表见[全景](../object-map.md)。`,
      "",
      "怎么读：",
      "",
      ...legend.map((l) => `- ${l}`),
      "",
      ...tables.map((t) => `${tableMd(t, view, problems)}\n`),
      "## 来源",
      "",
      `- [1] [oss] ${source}`,
      "",
    ];
    const name = `${SECTION_SLUGS[s.title]}.md`;
    writeFileSync(join(outDir, name), out.join("\n"));
    files.push(name);
  }
  const tableCount = sections.reduce((n, s) => n + s.tables.length, 0);
  const columnCount = [...bySection.values()].reduce((n, defs) => n + defs.reduce((m, d) => m + d.columns.length, 0), 0);
  console.log(`已提取 ${sections.length} 个子域、${tableCount} 张表、${columnCount} 列 → ${relative(skillDir, outDir)}/`);
  if (crossCheck) for (const m of crossCheck(bySection) ?? []) console.log(`自检：${m}`);
  for (const p of problems) console.error(`error ${p}`);
  process.exit(problems.length ? 1 : 0);
}
