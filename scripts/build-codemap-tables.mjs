#!/usr/bin/env node
// 刷新 CODE_MAP.md 里由卡片头部生成的两张表：经典技术方案库的卡片、设计模式库的卡片。
// 用法：
//   node scripts/build-codemap-tables.mjs           生成 / 更新
//   node scripts/build-codemap-tables.mjs --check  只校验（表是否最新、卡片头部能否解析），不写文件
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const mapPath = join(root, "CODE_MAP.md");
const checkOnly = process.argv.includes("--check");

// 每个块：标记名、卡片所在目录（顺序即输出顺序）、表头、表前的一句说明
const BLOCKS = [
  {
    name: "solutions-cards",
    dirs: [
      "skills/playbook-classic-solutions/references/scenarios",
      "skills/playbook-classic-solutions/references/redis",
      "skills/playbook-classic-solutions/references/sql",
      "skills/playbook-classic-solutions/references/digests",
    ],
    head: ["我要解决", "状态", "读"],
    note: "方案库的全部卡片。「状态」是定稿的可以直接照着做；草稿是从别处迁入的存量内容，还没按卡片模板补全。",
  },
  {
    name: "pattern-cards",
    dirs: ["skills/playbook-design-patterns/references"],
    head: ["出现什么信号", "状态", "读"],
    note: "设计模式库的全部卡片。按卡片头部「何时读」一列查；该不该引入模式，先看上面「严谨模式」里的设计原则。",
  },
];

const start = (name) => `<!-- codemap:${name}:start -->`;
const end = (name) => `<!-- codemap:${name}:end -->`;
const NOTE = "<!-- 本块由 scripts/build-codemap-tables.mjs 生成，不要手改；卡片变了重新运行 -->";

// 引用编号不进查找表；句末的句号去掉，过长的截断
const trim = (s, n) => {
  const text = s.replace(/\s*\[\d+\]/g, "").replace(/[。．.\s]+$/, "").trim();
  return text.length > n ? `${text.slice(0, n)}…` : text;
};
// 单元格里的竖线要转义，否则会多出一格
const esc = (s) => s.split("|").join("\\|");

const problems = [];
if (!existsSync(mapPath)) {
  console.error(`找不到 ${relative(root, mapPath)}`);
  process.exit(1);
}
let out = readFileSync(mapPath, "utf8");
const counts = [];

for (const block of BLOCKS) {
  const rows = [];
  for (const dir of block.dirs) {
    const full = join(root, dir);
    if (!existsSync(full)) continue;
    for (const file of readdirSync(full).filter((f) => f.endsWith(".md")).sort()) {
      const rel = `${dir}/${file}`;
      const text = readFileSync(join(full, file), "utf8");
      const when = text.match(/^> 何时读：(.*)$/m)?.[1]?.trim();
      const status = text.match(/^> 状态：(草稿|定稿)/m)?.[1];
      // 没有卡片头部（三行引言）的文件不是卡片，不进表；有头部但缺行才算错
      const isCard = /^(> (解决什么问题|何时读|状态)：)/m.test(text);
      if (!isCard) continue;
      if (!when) problems.push(`${rel}: 头部缺「> 何时读：」一行`);
      if (!status) problems.push(`${rel}: 头部缺「> 状态：(草稿|定稿)」一行`);
      if (!when || !status) continue;
      rows.push(`| ${esc(trim(when, 120))} | ${status} | \`${rel}\` |`);
    }
  }
  const s = start(block.name);
  const e = end(block.name);
  if (!out.includes(s) || !out.includes(e)) {
    problems.push(`CODE_MAP.md 缺少 ${s} / ${e} 标记`);
    continue;
  }
  const body = [s, NOTE, "", block.note, "", `| ${block.head.join(" | ")} |`, "| --- | --- | --- |", ...rows, e].join("\n");
  const mark = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  out = out.replace(new RegExp(`${mark(s)}[\\s\\S]*?${mark(e)}`), () => body);
  counts.push(`${block.name} ${rows.length} 张`);
}

const upToDate = readFileSync(mapPath, "utf8") === out;
if (checkOnly) {
  if (problems.length || !upToDate) {
    if (!upToDate) console.error("error CODE_MAP.md 里的卡片表不是最新的，运行 node scripts/build-codemap-tables.mjs");
    for (const p of problems) console.error(`error ${p}`);
    process.exit(1);
  }
  console.log(`CODE_MAP.md 的卡片表是最新的：${counts.join("，")}`);
} else {
  writeFileSync(mapPath, out);
  for (const p of problems) console.error(`error ${p}`);
  console.log(`已生成：${counts.join("，")}`);
  if (problems.length) process.exit(1);
}
