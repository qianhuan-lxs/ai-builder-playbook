#!/usr/bin/env node
// 汇总建模库 cards/*.md 的「可迁移的建模模式」，生成跨项目对照，并刷新技能入口里的卡片索引。
// 用法：
//   node scripts/build-pattern-index.mjs           生成 / 更新
//   node scripts/build-pattern-index.mjs --check  只校验（卡片能否解析、索引是否最新），不写文件
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
// 建模库是技能 playbook-data-modeling：卡片、全景、深读都在它的 references/ 下
const skillDir = join(root, "skills", "playbook-data-modeling");
const skillRel = relative(root, skillDir).split(sep).join("/");
const libRel = `${skillRel}/references`;
const libDir = join(skillDir, "references");
const cardsDir = join(libDir, "cards");
const checkOnly = process.argv.includes("--check");

// 受控词表：与撰稿约定一致。顺序即输出顺序。
const TAGS = [
  "多租户隔离", "软删除", "乐观锁", "悲观锁", "幂等与去重", "审计与历史版本", "层级树", "自定义字段（EAV）",
  "JSON 灵活字段", "状态机", "账本与流水", "计数器与反范式", "分区与分表", "预聚合", "权限与 ACL",
  "身份与凭据映射", "租户内业务编号", "任务与队列", "缓存与一致性", "通用附件与引用", "限流与配额",
  "地理与搜索索引",
];
const OTHER = "其他";
const GENERATED_NOTE = "<!-- 本文件由 scripts/build-pattern-index.mjs 生成，不要手改；修改卡片后重新运行 -->";

const cells = (line) => line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((s) => s.trim());
const isRow = (line) => /^\|/.test(line.trim()) && !/^\|\s*-{2,}/.test(line.trim());
const slug = (s) => s.toLowerCase().replace(/[（）、\s]+/g, "-").replace(/[^a-z0-9\u4e00-\u9fa5-]/g, "");

// 取出某个二级标题下的正文，直到下一个二级标题
function section(text, heading) {
  const re = new RegExp(`^## ${heading}[^\\n]*\\n([\\s\\S]*?)(?=^## |$(?![\\r\\n]))`, "m");
  const m = re.exec(text);
  return m ? m[1] : "";
}

const problems = [];
if (!existsSync(cardsDir)) {
  console.error(`找不到 ${cardsDir}`);
  process.exit(1);
}

const trim = (s, n) => (s.length > n ? `${s.slice(0, n)}…` : s);
// 表数量写在「规模」一行里，各卡片措辞不同，按几种常见写法依次尝试
function tableCount(scale) {
  const patterns = [
    /表数量[：:]\s*(?:\*\*)?\s*(\d+)\s*张/,
    /业务表\s*(?:\*\*)?\s*(\d+)\s*张/,
    /(\d+)\s*张(?:业务|实体)?表/,
    /(\d+)\s*个不同表名/,
    /得到\s*(\d+)\s*个/,
  ];
  for (const re of patterns) {
    const m = re.exec(scale);
    if (m) return `${m[1]} 张`;
  }
  return "见卡片";
}

const cards = [];
for (const file of readdirSync(cardsDir).filter((f) => f.endsWith(".md")).sort()) {
  const text = readFileSync(join(cardsDir, file), "utf8");
  const title = (text.match(/^# (.+)$/m)?.[1] ?? "").trim();
  const quote = (text.match(/^> (.+)$/m)?.[1] ?? "").trim();
  // 引语里可能带指向卡片「来源」的引用编号（如「…… [2]」）；索引没有来源可查，去掉
  const highlight = (quote.split(/最值得学(?:的|的是)/)[1] ?? quote).replace(/^[是:：\s]+/, "").replace(/\s*\[\d+\]/g, "").trim();
  const facts = {};
  for (const line of section(text, "概况").split("\n")) {
    if (!isRow(line)) continue;
    const c = cells(line);
    if (c.length >= 2) facts[c[0].replace(/\*/g, "").trim()] = c[1];
  }
  const fact = (word) => Object.entries(facts).find(([k]) => k.includes(word))?.[1] ?? "";
  const licenseShort = trim(fact("许可证").split(/。依据|。\s*[`\[]|。/)[0].replace(/\*\*/g, ""), 48);

  // 标题形如「项目名：某某行业的数据建模与数据库优化」；行业以概况表的「行业」行为准，没有才取标题里冒号后的部分
  const colonAt = title.search(/[：:]/);
  const project = colonAt > 0 ? title.slice(0, colonAt).trim() : title;
  const industry =
    trim(fact("行业").replace(/\*\*/g, ""), 40) || (colonAt > 0 ? title.slice(colonAt + 1).trim() : "");

  const tags = new Set();
  const others = [];
  const patterns = [];
  for (const line of section(text, "可迁移的建模模式").split("\n")) {
    if (!isRow(line)) continue;
    const c = cells(line);
    if (c.length < 3 || c[0] === "模式") continue;
    const label = c[0].replace(/\*/g, "").trim();
    let matched = false;
    for (const token of label.split(/[、,，]/)) {
      const t = token.trim();
      if (!t) continue;
      const hit = TAGS.find((tag) => t.includes(tag));
      if (hit) {
        tags.add(hit);
        matched = true;
      } else if (t.startsWith(OTHER)) {
        tags.add(OTHER);
        others.push(t.replace(/^其他[（(]?/, "").replace(/[）)]$/, "").trim() || "未注明");
        matched = true;
      } else {
        problems.push(`${file}: 「${t}」不在受控词表里`);
      }
    }
    if (matched) patterns.push({ label, brief: c[1], evidence: c[2] });
  }
  if (!patterns.length) problems.push(`${file}: 没有解析到「可迁移的建模模式」表格`);
  // 规模可能拆成「规模」「规模（表）」等多行，合起来找表数量
  const scaleText = Object.entries(facts).filter(([k]) => k.includes("规模")).map(([, v]) => v).join(" ");
  // 细读目录与卡片同名：detail/<卡片文件名>/object-map.md 是领域对象全景，其余是子域深读；schema/ 下是逐表的字段全录
  const detailName = file.replace(/\.md$/, "");
  const detailDir = join(libDir, "detail", detailName);
  const detailFiles = existsSync(detailDir) ? readdirSync(detailDir).filter((f) => f.endsWith(".md")).sort() : [];
  const schemaDir = join(detailDir, "schema");
  const schemaFiles = existsSync(schemaDir) ? readdirSync(schemaDir).filter((f) => f.endsWith(".md")).length : 0;
  cards.push({ file, title, highlight, project, industry, license: licenseShort, tables: tableCount(scaleText), tags, others, patterns, detailName, detailFiles, schemaFiles });
}

// 细读文件必须能从卡片或同目录的其他细读文件点进去，否则写了也没人找得到
const cardByDetailName = new Map(cards.map((c) => [c.detailName, c]));
const detailRoot = join(libDir, "detail");
for (const dir of existsSync(detailRoot) ? readdirSync(detailRoot).sort() : []) {
  const card = cardByDetailName.get(dir);
  if (!card) {
    problems.push(`${libRel}/detail/${dir}/: 没有同名的卡片 cards/${dir}.md`);
    continue;
  }
  const files = readdirSync(join(detailRoot, dir)).filter((f) => f.endsWith(".md")).sort();
  const texts = [readFileSync(join(cardsDir, card.file), "utf8"), ...files.map((f) => readFileSync(join(detailRoot, dir, f), "utf8"))];
  files.forEach((f, i) => {
    const elsewhere = texts.filter((_, j) => j !== i + 1).join("\n");
    if (!elsewhere.includes(f)) problems.push(`${libRel}/detail/${dir}/${f}: 卡片和其他细读文件都没有链接到它`);
  });
}

for (const p of problems) console.error(`error ${p}`);

// 1. 跨项目对照
const matrix = [
  GENERATED_NOTE,
  "",
  "# 跨项目对照：同一类建模问题，不同行业怎么解",
  "",
  "本文件汇总行业数据建模库每张卡片「可迁移的建模模式」一节的结论。读法：先在「项目 × 模式」里找到你关心的模式，再到对应小节比较各项目的一句话做法，点进卡片看逐列的设计意图和证据。",
  "",
  "判断：同一个问题出现多种解法时，差别通常来自规模、数据量、团队历史或数据库能力，而不是谁对谁错。借之前先确认对方的约束在自己的场景里是否成立。",
  "",
  "## 项目 × 模式",
  "",
  "| 项目 | 行业 | 许可证 | 用到的模式 |",
  "| --- | --- | --- | --- |",
  ...cards.map((c) =>
    `| [${c.project}](cards/${c.file}) | ${c.industry} | ${c.license} | ${[...TAGS, OTHER].filter((t) => c.tags.has(t)).map((t) => `[${t}](#${slug(t)})`).join("、") || "（未标注）"} |`
  ),
  "",
];
const byTag = new Map([...TAGS, OTHER].map((t) => [t, []]));
for (const c of cards) for (const p of c.patterns) for (const t of [...TAGS, OTHER]) if (p.label.includes(t) || (t === OTHER && p.label.startsWith(OTHER))) byTag.get(t).push({ card: c, ...p });

const detail = [];
for (const tag of [...TAGS, OTHER]) {
  const rows = byTag.get(tag);
  detail.push(`## ${tag}`, "");
  if (!rows.length) {
    detail.push("暂无卡片覆盖这个模式。", "");
    continue;
  }
  if (tag === OTHER) {
    detail.push("| 项目 | 具体是什么 | 一句话 | 本项目证据 |", "| --- | --- | --- | --- |");
    for (const r of rows) detail.push(`| [${r.card.project}](cards/${r.card.file}) | ${r.label.replace(/^其他[（(]?/, "").replace(/[）)]$/, "")} | ${r.brief} | ${r.evidence} |`);
  } else {
    detail.push("| 项目 | 一句话 | 本项目证据 |", "| --- | --- | --- |");
    for (const r of rows) detail.push(`| [${r.card.project}](cards/${r.card.file}) | ${r.brief} | ${r.evidence} |`);
  }
  detail.push("");
}
const uncovered = [...TAGS].filter((t) => !byTag.get(t).length);

const patternsDoc = [
  ...matrix,
  ...detail,
  "## 还没有范例的模式",
  "",
  uncovered.length ? uncovered.map((t) => `- ${t}`).join("\n") : "全部模式都已有卡片覆盖。",
  "",
].join("\n");

// 2. 技能入口里的卡片索引（只替换标记之间的内容）
const skillMdPath = join(skillDir, "SKILL.md");
const START = "<!-- cards:start -->";
const END = "<!-- cards:end -->";
// 入口在技能根目录，链接要带 references/ 前缀
const at = (p) => `references/${p}`;
const cardsBlock = [
  START,
  "| 项目 | 行业 | 最值得学的建模问题 | 表数量 | 全景与深读 | 卡片 |",
  "| --- | --- | --- | --- | --- | --- |",
  ...cards.map((c) => {
    const { detailName, detailFiles, schemaFiles } = c;
    const hasMap = detailFiles.includes("object-map.md");
    const dives = detailFiles.filter((f) => f !== "object-map.md").length;
    const detail = hasMap ? `[全景](${at(`detail/${detailName}/object-map.md`)})${dives ? `，深读 ${dives} 篇` : ""}${schemaFiles ? `，表结构 ${schemaFiles} 篇` : ""}` : "—";
    return `| ${c.project} | ${c.industry} | ${trim(c.highlight, 150)} | ${c.tables} | ${detail} | [卡片](${at(`cards/${c.file}`)}) |`;
  }),
  END,
].join("\n");

let skillOut = null;
if (existsSync(skillMdPath)) {
  const skillMd = readFileSync(skillMdPath, "utf8");
  if (!skillMd.includes(START) || !skillMd.includes(END)) {
    problems.push(`${skillRel}/SKILL.md 缺少 cards:start / cards:end 标记`);
  } else {
    const mark = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    skillOut = skillMd.replace(new RegExp(`${mark(START)}[\\s\\S]*?${mark(END)}`), cardsBlock);
  }
} else {
  problems.push(`${skillRel}/SKILL.md 不存在`);
}

const patternsPath = join(libDir, "patterns-across-projects.md");
const upToDate =
  existsSync(patternsPath) && readFileSync(patternsPath, "utf8") === patternsDoc &&
  (skillOut === null || readFileSync(skillMdPath, "utf8") === skillOut);

if (checkOnly) {
  if (problems.length || !upToDate) {
    if (!upToDate) console.error("error 索引不是最新的，运行 node scripts/build-pattern-index.mjs");
    process.exit(1);
  }
  console.log(`索引是最新的：${cards.length} 张卡片`);
} else {
  writeFileSync(patternsPath, patternsDoc);
  if (skillOut !== null) writeFileSync(skillMdPath, skillOut);
  for (const p of problems) console.error(`error ${p}`);
  console.log(`已生成：${cards.length} 张卡片，${[...TAGS, OTHER].filter((t) => byTag.get(t).length).length} 个模式有范例，${uncovered.length} 个暂无范例`);
  if (problems.length) process.exit(1);
}
