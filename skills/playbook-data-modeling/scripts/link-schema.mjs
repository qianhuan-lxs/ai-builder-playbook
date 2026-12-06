#!/usr/bin/env node
// 给已经生成「表结构」的项目接线：全景的每个小节、每篇深读的开头、卡片的子域表，都指向对应的表结构文件。
// 可重复运行：已经接过线的地方不会重复加。
// 用法：node skills/playbook-data-modeling/scripts/link-schema.mjs <项目目录名> [<项目目录名> …]
// 项目目录名是 references/detail/ 下的目录名，如 billing-killbill。
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const skillDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const libDir = join(skillDir, "references");
const projects = process.argv.slice(2);
if (!projects.length) {
  console.error("用法：node skills/playbook-data-modeling/scripts/link-schema.mjs <项目目录名> [<项目目录名> …]");
  process.exit(2);
}

const read = (p) => readFileSync(p, "utf8").split("\n");
const link = (slug) => `[schema/${slug}.md](schema/${slug}.md)`;
const cell = (s) => s.trim().replace(/^[*`]+|[*`]+$/g, "");

for (const project of projects) {
  const dir = join(libDir, "detail", project);
  const schemaDir = join(dir, "schema");
  if (!existsSync(schemaDir)) {
    console.error(`error ${project}：还没有 schema/ 目录，先运行它的提取脚本`);
    process.exitCode = 1;
    continue;
  }
  // 表结构文件的 H1 是「<项目名> 表结构：<子域名>」
  const slugOf = new Map(
    readdirSync(schemaDir)
      .filter((f) => f.endsWith(".md"))
      .map((f) => [read(join(schemaDir, f))[0].replace(/^.* 表结构：/, "").trim(), f.replace(/\.md$/, "")]),
  );

  // 1. 全景：每个小节的表格前加一句指向
  const mapPath = join(dir, "object-map.md");
  const lines = read(mapPath);
  const out = [];
  const diveToSections = new Map();
  let cur = null;
  let linkedSections = 0;
  for (let i = 0; i < lines.length; i++) {
    const h = /^## (.+?)（(\d+) 张）\s*$/.exec(lines[i]);
    if (h) cur = { title: h[1], slug: slugOf.get(h[1]), links: [] };
    else if (/^## /.test(lines[i])) cur = null;
    if (cur) for (const m of lines[i].matchAll(/\]\(([A-Za-z0-9_-]+\.md)\)/g)) if (m[1] !== "object-map.md" && !cur.links.includes(m[1])) cur.links.push(m[1]);
    out.push(lines[i]);
    if (!cur || !/^\| 表 \|/.test(lines[i])) continue;
    for (const d of cur.links) diveToSections.set(d, [...new Set([...(diveToSections.get(d) ?? []), cur.slug].filter(Boolean))]);
    if (lines.slice(Math.max(0, i - 6), i).some((l) => l.includes("schema/"))) continue;
    if (!cur.slug) {
      console.error(`error ${project}：全景小节「${cur.title}」没有对应的表结构文件`);
      process.exitCode = 1;
      continue;
    }
    out[out.length - 1] = `本子域每张表的全部字段（列、类型、约束与索引）见 ${link(cur.slug)}。`;
    out.push("");
    linkedSections++;
  }
  writeFileSync(mapPath, out.join("\n"));

  // 2. 深读：基线行之后加一行指向；找不到基线行就加在标题之后
  let linkedDives = 0;
  for (const [dive, slugs] of diveToSections) {
    const p = join(dir, dive);
    if (!existsSync(p) || !slugs.length) continue;
    const text = readFileSync(p, "utf8");
    if (text.includes("schema/")) continue;
    const l = text.split("\n");
    let at = l.findIndex((x, i) => i < 12 && /^> ?\**基线/.test(x));
    if (at === -1) at = l.findIndex((x) => x.startsWith("# "));
    if (at === -1) continue;
    const what = slugs.length > 1 ? `本篇涉及的 ${slugs.length} 个子域，每张表的全部字段分别见 ` : "本子域每张表的全部字段（列、类型、约束与索引）见 ";
    l.splice(at + 1, 0, "", `> ${what}${slugs.map(link).join("、")}。`);
    writeFileSync(p, l.join("\n"));
    linkedDives++;
  }

  // 3. 卡片：「子域与深读」一节里有以子域名开头的表就加一列「表结构」，否则只在指向全景的那句话后面补一句
  const cardPath = join(libDir, "cards", `${project}.md`);
  let cardNote = "未找到卡片";
  if (existsSync(cardPath)) {
    const l = read(cardPath);
    const sectionStart = l.findIndex((x) => /^## .*(子域|深读)/.test(x));
    if (sectionStart === -1) cardNote = "卡片里没有「子域与深读」一节，未加指向";
    else {
      const sectionEnd = l.findIndex((x, i) => i > sectionStart && /^## /.test(x));
      const from = sectionStart;
      const to = sectionEnd === -1 ? l.length : sectionEnd;
      if (l.slice(from, to).some((x) => x.includes("schema/"))) cardNote = "卡片已接过线";
      else {
        const sentences = l.slice(from, to).filter((x) => x.includes("object-map.md)"));
        // 表头行：第一列是「子域」
        const headAt = l.findIndex((x, i) => i >= from && i < to && /^\|\s*子域\s*\|/.test(x));
        let rows = 0;
        if (headAt !== -1) {
          l[headAt] = `${l[headAt].replace(/\|\s*$/, "")} 表结构 |`;
          l[headAt + 1] = `${l[headAt + 1].replace(/\|\s*$/, "")} --- |`;
          for (let i = headAt + 2; i < to && l[i].startsWith("|"); i++) {
            const slug = slugOf.get(cell(l[i].split("|")[1]));
            if (!slug) continue;
            l[i] = `${l[i].replace(/\|\s*$/, "")} [schema](../detail/${project}/schema/${slug}.md) |`;
            rows++;
          }
        }
        if (rows) {
          if (sentences.length) l[l.indexOf(sentences[0])] += "每个子域每张表的全部字段见「表结构」一列的文件，由提取脚本从源码生成，不做概括。";
          cardNote = `卡片：${rows} 行加了「表结构」列`;
        } else {
          if (sentences.length) l[l.indexOf(sentences[0])] += `每个子域每张表的全部字段见该子域的「表结构」文件（[schema/](../detail/${project}/schema/)），由提取脚本从源码生成，全景每个小节有直达链接。`;
          else l.splice(from + 1, 0, "", `每个子域每张表的全部字段见该子域的「表结构」文件（[schema/](../detail/${project}/schema/)），由提取脚本从源码生成，全景每个小节有直达链接。`);
          cardNote = "卡片：子域表不是「子域」开头的一列，只加了一句指向";
        }
        writeFileSync(cardPath, l.join("\n"));
      }
    }
  }
  console.log(`${relative(libDir, schemaDir)}/：全景 ${linkedSections} 个小节、${linkedDives} 篇深读加了指向；${cardNote}`);
}
process.exit(process.exitCode ?? 0);
