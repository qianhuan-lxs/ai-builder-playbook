#!/usr/bin/env node
// 汇总经典技术方案库各专题头部信息与「真实项目怎么做」，生成技能入口里的专题索引和按项目查的真实实现索引。
// 用法：
//   node scripts/build-solutions-index.mjs           生成 / 更新
//   node scripts/build-solutions-index.mjs --check  只校验（卡片能否解析、索引是否最新），不写文件
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const skillRel = "skills/playbook-classic-solutions";
const skillDir = join(root, skillRel);
const libDir = join(skillDir, "references");
const checkOnly = process.argv.includes("--check");

// 四个目录的顺序即输出顺序；digests 是底本精编，不要求「真实项目怎么做」
const WINGS = [
  { dir: "scenarios", title: "业务与技术场景" },
  { dir: "redis", title: "Redis 经典场景" },
  { dir: "sql", title: "高并发高可用 SQL" },
  { dir: "digests", title: "advanced-java 精编" },
];
const DRAFT = "草稿";
const FINAL = "定稿";
const MIN_EVIDENCE = 2;
const START = "<!-- topics:start -->";
const END = "<!-- topics:end -->";
const GENERATED_NOTE = "<!-- 本文件由 scripts/build-solutions-index.mjs 生成，不要手改；修改卡片后重新运行 -->";

const trim = (s, n) => {
  const text = s.replace(/\s*\[\d+\]/g, "").trim();
  return text.length > n ? `${text.slice(0, n)}…` : text;
};
// 单元格里的竖线要转义，否则会多出一格
const esc = (s) => s.split("|").join("\\|");
const cells = (line) => line.trim().replace(/^\|/, "").replace(/\|$/, "").replace(/\\\|/g, "\u0000").split("|").map((s) => s.trim());
const isRow = (line) => /^\|/.test(line.trim()) && !/^\|\s*:?-{2,}/.test(line.trim());
const locationRe = /`[^`\s]+:\d+/;

function section(text, heading) {
  const re = new RegExp(`^## (?:\\d+\\.\\s*)?${heading}[^\\n]*\\n([\\s\\S]*?)(?=^## |$(?![\\r\\n]))`, "m");
  const m = re.exec(text);
  return m ? m[1] : "";
}

const problems = [];
if (!existsSync(libDir)) {
  console.error(`找不到 ${libDir}`);
  process.exit(1);
}

const cards = [];
for (const wing of WINGS) {
  const dir = join(libDir, wing.dir);
  if (!existsSync(dir)) continue;
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".md")).sort()) {
    const rel = `${skillRel}/references/${wing.dir}/${file}`;
    const text = readFileSync(join(dir, file), "utf8");
    const title = (text.match(/^# (.+)$/m)?.[1] ?? "").trim();
    // 标题形如「秒杀：在洪峰里……」，冒号前是专题名
    const topic = (title.split(/[：:]/)[0] || file.replace(/\.md$/, "")).trim();
    const problem = text.match(/^> 解决什么问题：(.*)$/m)?.[1]?.trim() ?? "";
    const when = text.match(/^> 何时读：(.*)$/m)?.[1]?.trim() ?? "";
    const status = text.match(/^> 状态：(草稿|定稿)/m)?.[1] ?? FINAL;
    if (!title) problems.push(`${rel}: 缺少一级标题`);
    if (!problem) problems.push(`${rel}: 头部缺「> 解决什么问题：」一行`);
    if (!when) problems.push(`${rel}: 头部缺「> 何时读：」一行`);

    // 「真实项目怎么做」的表格：项目 | 位置 | 做法 | 取舍
    const evidence = [];
    for (const line of section(text, "真实项目怎么做").split("\n")) {
      if (!isRow(line)) continue;
      const c = cells(line);
      if (c.length < 4 || c[0] === "项目") continue;
      if (!locationRe.test(c[1])) problems.push(`${rel}: 「真实项目怎么做」这一行的位置不是 \`路径:行号\` 的形式 → ${c[1]}`);
      evidence.push({ project: c[0], location: c[1], how: c[2], tradeoff: c[3] });
    }
    if (wing.dir !== "digests" && status === FINAL && evidence.length < MIN_EVIDENCE) {
      problems.push(`${rel}: 标了「状态：定稿」，但「真实项目怎么做」只有 ${evidence.length} 行真实实现（至少 ${MIN_EVIDENCE} 行）；没写完就在头部标「状态：草稿」`);
    }
    // path 相对技能入口，refPath 相对 references/ 目录（真实实现索引放在那里）
    cards.push({ wing, file, rel, path: `references/${wing.dir}/${file}`, refPath: `${wing.dir}/${file}`, topic, problem, when, status, evidence });
  }
}

for (const p of problems) console.error(`error ${p}`);

// 1. 技能入口里的专题索引（只替换标记之间的内容）
const topicBlock = [];
for (const wing of WINGS) {
  const list = cards.filter((c) => c.wing === wing);
  if (!list.length) continue;
  topicBlock.push(`### ${wing.title}（\`references/${wing.dir}/\`）`, "", "| 专题 | 解决什么问题 | 何时读 | 状态 |", "| --- | --- | --- | --- |");
  for (const c of list) topicBlock.push(`| [${esc(c.topic)}](${c.path}) | ${esc(trim(c.problem, 110))} | ${esc(trim(c.when, 90))} | ${c.status} |`);
  topicBlock.push("");
}
const topicsDoc = [START, ...topicBlock, END].join("\n");

// 2. 按项目查的真实实现索引
const byProject = new Map();
for (const c of cards) {
  for (const e of c.evidence) {
    // 「Chatwoot（MIT）」归到「Chatwoot」名下，展示时保留完整写法
    const key = e.project.split(/[（(]/)[0].trim() || e.project;
    if (!byProject.has(key)) byProject.set(key, { display: e.project, rows: [] });
    byProject.get(key).rows.push({ card: c, ...e });
  }
}
const projects = [...byProject.keys()].sort((a, b) => a.localeCompare(b, "zh-Hans-CN"));
const realWorldDoc = [
  GENERATED_NOTE,
  "",
  "# 按项目查：真实项目怎么做",
  "",
  "本文件汇总每张卡片「真实项目怎么做」一节的条目。读法：先在「项目 × 专题」里找到你关心的项目，再到对应小节看它在这个专题下的做法，点进卡片看完整的取舍与来源。「位置」列的 `路径:行号` 基于各卡片「来源」里声明的 commit。",
  "",
  "判断：同一个问题在不同项目里的解法不同，差别通常来自规模、语言栈和团队历史；借之前先确认对方的约束在自己的场景里是否成立。",
  "",
];
if (!projects.length) {
  realWorldDoc.push("还没有定稿卡片提供真实实现条目。", "");
} else {
  realWorldDoc.push("## 项目 × 专题", "", "| 项目 | 出现在哪些专题 |", "| --- | --- |");
  for (const key of projects) {
    const { display, rows } = byProject.get(key);
    const links = rows.filter((r, i) => rows.findIndex((x) => x.card === r.card) === i).map((r) => `[${esc(r.card.topic)}](${r.card.refPath})`);
    realWorldDoc.push(`| ${esc(display)} | ${links.join("、")} |`);
  }
  realWorldDoc.push("");
  for (const key of projects) {
    const { display, rows } = byProject.get(key);
    realWorldDoc.push(`## ${display}`, "", "| 专题 | 位置 | 做法 | 取舍 |", "| --- | --- | --- | --- |");
    for (const r of rows) realWorldDoc.push(`| [${esc(r.card.topic)}](${r.card.refPath}) | ${r.location} | ${r.how} | ${r.tradeoff} |`);
    realWorldDoc.push("");
  }
}
const realWorldOut = realWorldDoc.join("\n");

const skillMdPath = join(skillDir, "SKILL.md");
let skillOut = null;
if (!existsSync(skillMdPath)) {
  problems.push(`${skillRel}/SKILL.md 不存在`);
} else {
  const skillMd = readFileSync(skillMdPath, "utf8");
  if (!skillMd.includes(START) || !skillMd.includes(END)) {
    problems.push(`${skillRel}/SKILL.md 缺少 topics:start / topics:end 标记`);
  } else {
    const mark = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    skillOut = skillMd.replace(new RegExp(`${mark(START)}[\\s\\S]*?${mark(END)}`), topicsDoc);
  }
}
const realWorldPath = join(libDir, "real-world-index.md");
const upToDate =
  existsSync(realWorldPath) && readFileSync(realWorldPath, "utf8") === realWorldOut &&
  (skillOut === null || readFileSync(skillMdPath, "utf8") === skillOut);

const summary = `${cards.length} 篇专题，${cards.filter((c) => c.status === FINAL).length} 篇定稿，${projects.length} 个项目、${[...byProject.values()].reduce((n, p) => n + p.rows.length, 0)} 条真实实现`;
if (checkOnly) {
  if (problems.length || !upToDate) {
    if (!upToDate) console.error("error 索引不是最新的，运行 node scripts/build-solutions-index.mjs");
    process.exit(1);
  }
  console.log(`索引是最新的：${summary}`);
} else {
  writeFileSync(realWorldPath, realWorldOut);
  if (skillOut !== null) writeFileSync(skillMdPath, skillOut);
  for (const p of problems) console.error(`error ${p}`);
  console.log(`已生成：${summary}`);
  if (problems.length) process.exit(1);
}
