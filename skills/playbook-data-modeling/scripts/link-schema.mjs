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
// 指向表结构文件的链接，如 [schema](../detail/x/schema/y.md) 或 [schema/y.md](schema/y.md)
const schemaLinkRe = /\]\([^)\s]*schema\/[^)\s]*\.md\)/;
// 卡片的子域表加不了「表结构」列时，改在指向全景的那句话后面补这一句
const SCHEMA_NOTE = "每个子域每张表的全部字段见该子域的「表结构」文件，由提取脚本从源码生成，全景每个小节有直达链接。";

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
  // 卡片里的子域名常与全景小节名差一个「域」「子域」后缀或空格：精确匹配不上时，去掉后缀和空格再对一次
  const normLabel = (s) => s.replace(/\s+/g, "").replace(/(子域|域)$/, "");
  const slugOfNorm = new Map([...slugOf].map(([t, s]) => [normLabel(t), s]));
  const slugOfLabel = (label) => slugOf.get(label) ?? slugOfNorm.get(normLabel(label));

  // 卡片「子域与深读」表里每个子域的深读：全景小节里没写深读链接的项目（如 Matomo、OpenMRS）靠它找到对应关系
  const cardFile = join(libDir, "cards", `${project}.md`);
  const cardDives = new Map();
  if (existsSync(cardFile)) {
    const diveRe = new RegExp(`\\]\\(\\.\\./detail/${project}/([A-Za-z0-9_-]+\\.md)\\)`, "g");
    for (const line of read(cardFile)) {
      if (!line.startsWith("|")) continue;
      const first = cell(line.split("|")[1] ?? "");
      const names = [...line.matchAll(diveRe)].map((m) => m[1]).filter((n) => n !== "object-map.md");
      if (first && names.length) cardDives.set(first, [...new Set([...(cardDives.get(first) ?? []), ...names])]);
    }
  }

  // 1. 全景：每个小节的表格前加一句指向
  const mapPath = join(dir, "object-map.md");
  const lines = read(mapPath);
  const out = [];
  const diveToSections = new Map();
  let cur = null;
  let linkedSections = 0;
  for (let i = 0; i < lines.length; i++) {
    const h = /^## (.+?)（(\d+) 张）\s*$/.exec(lines[i]);
    if (h) cur = { title: h[1], slug: slugOf.get(h[1]), links: [...(cardDives.get(h[1]) ?? [])] };
    else if (/^## /.test(lines[i])) cur = null;
    if (cur) for (const m of lines[i].matchAll(/\]\(([A-Za-z0-9_-]+\.md)\)/g)) if (m[1] !== "object-map.md" && !cur.links.includes(m[1])) cur.links.push(m[1]);
    out.push(lines[i]);
    if (!cur || !/^\| 表 \|/.test(lines[i])) continue;
    for (const d of cur.links) diveToSections.set(d, [...new Set([...(diveToSections.get(d) ?? []), cur.slug].filter(Boolean))]);
    // 已接线的判断只认「指向 schema/ 的链接」；正文里出现 schema/schema.ts 这样的路径不算
    if (lines.slice(Math.max(0, i - 6), i).some((l) => schemaLinkRe.test(l))) continue;
    if (!cur.slug) {
      console.error(`error ${project}：全景小节「${cur.title}」没有对应的表结构文件`);
      process.exitCode = 1;
      continue;
    }
    // 插在表头之前，表头行本身要保留：没有表头的 Markdown 表格渲染不成表
    out.splice(out.length - 1, 0, `本子域每张表的全部字段（列、类型、约束与索引）见 ${link(cur.slug)}。`, "");
    linkedSections++;
  }
  writeFileSync(mapPath, out.join("\n"));

  // 2. 深读：基线行之后加一行指向；找不到基线行就加在标题之后
  let linkedDives = 0;
  for (const [dive, slugs] of diveToSections) {
    const p = join(dir, dive);
    if (!existsSync(p) || !slugs.length) continue;
    const text = readFileSync(p, "utf8");
    if (schemaLinkRe.test(text)) continue;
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
      const rowCells = (line) => line.trim().replace(/^\|/, "").replace(/\|$/, "").split(/(?<!\\)\|/);
      const sentences = l.slice(from, to).filter((x) => x.includes("object-map.md)"));
      const alreadyLinked = l.slice(from, to).some((x) => schemaLinkRe.test(x) || x.includes(SCHEMA_NOTE));
      // 表头行：第一列是「子域」
      const headAt = l.findIndex((x, i) => i >= from && i < to && /^\|\s*子域\s*\|/.test(x));
      const rowLines = () => {
        const out = [];
        for (let i = headAt + 2; i < to && l[i].startsWith("|"); i++) out.push(i);
        return out;
      };
      const schemaLink = (slug) => `[schema](../detail/${project}/schema/${slug}.md)`;
      const isSchemaCell = (text) => text.includes("schema/") || text.trim() === "见全景";
      // 整张表按格子重排：表头、分隔行、数据行的格子数必须相等，多出来的格子 GitHub 不渲染
      const writeTable = (head, rows) => {
        l[headAt] = `| ${head.join(" | ")} |`;
        l[headAt + 1] = `| ${head.map(() => "---").join(" | ")} |`;
        rowLines().forEach((i, k) => {
          l[i] = `| ${rows[k].map((c) => c.trim()).join(" | ")} |`;
        });
      };
      const head = headAt === -1 ? [] : rowCells(l[headAt]).map((c) => c.trim());
      const body = headAt === -1 ? [] : rowLines().map((i) => rowCells(l[i]));
      const last = head[head.length - 1];
      // 「表结构」列没加好的残局：并进了表头最后一格；数据行多出一格而表头没加；表头有这一列但有的行少一格
      const merged = last !== undefined && /\S\s+表结构$/.test(last);
      const rowsAhead = body.length > 0 && body.every((c) => c.length === head.length + 1 && isSchemaCell(c[c.length - 1]));
      const rowsShort = last === "表结构" && body.some((c) => c.length === head.length - 1);
      // 卡片里的子域名改成与全景一致之后，占位的「见全景」要换成真正的链接
      const hasPlaceholder = last === "表结构" && body.some((c) => c[c.length - 1].trim() === "见全景");
      let changed = false;

      if (merged || rowsAhead || rowsShort || hasPlaceholder) {
        if (merged) head[head.length - 1] = last.replace(/\s+表结构$/, "");
        if (head[head.length - 1] !== "表结构") head.push("表结构");
        const slugOfRow = (c) => slugOfLabel(cell(c[0]));
        const rows = body.map((c) => {
          const end = c[c.length - 1];
          const at = end.indexOf(" [schema](");
          // 并在最后一格的链接拆出来；少一格的行和占位行按子域名再对一次，对不上写「见全景」
          if (c.length === head.length - 1 && at !== -1) return [...c.slice(0, -1), end.slice(0, at), end.slice(at)];
          if (c.length === head.length - 1) return [...c, slugOfRow(c) ? schemaLink(slugOfRow(c)) : "见全景"];
          if (c.length === head.length && end.trim() === "见全景") return slugOfRow(c) ? [...c.slice(0, -1), schemaLink(slugOfRow(c))] : c;
          return c;
        });
        writeTable(head, rows);
        const missed = rows.filter((c) => c[c.length - 1].trim() === "见全景").map((c) => cell(c[0]));
        cardNote = merged || rowsAhead ? "卡片：把「表结构」修成了独立的一列" : "卡片：给少一格的行补上了「表结构」";
        if (missed.length) cardNote += `；${missed.length} 行的子域名与全景对不上（${missed.join("、")}），格内写「见全景」`;
        changed = true;
      } else if (last === "表结构") cardNote = "卡片已有「表结构」列";
      else if (!alreadyLinked) {
        // 以子域名开头的行逐行对上表结构文件；一行都对不上时不动表格，只在指向全景的那句话后面补一句
        const rows = headAt === -1 ? [] : rowLines().map((i) => rowCells(l[i]).map((c) => c.trim()));
        const slugs = rows.map((c) => slugOfLabel(cell(c[0])));
        if (rows.some(Boolean) && slugs.some(Boolean)) {
          const withColumn = rows.map((c, k) => [...c, slugs[k] ? schemaLink(slugs[k]) : "见全景"]);
          writeTable([...head, "表结构"], withColumn);
          const missed = withColumn.filter((c) => c[c.length - 1] === "见全景").map((c) => cell(c[0]));
          if (sentences.length) l[l.indexOf(sentences[0])] += "每个子域每张表的全部字段见「表结构」一列的文件，由提取脚本从源码生成，不做概括。";
          cardNote = `卡片：${slugs.filter(Boolean).length} 行加了「表结构」列${missed.length ? `；${missed.length} 行的子域名与全景对不上（${missed.join("、")}），格内写「见全景」` : ""}`;
        } else {
          if (sentences.length) l[l.indexOf(sentences[0])] += SCHEMA_NOTE;
          else l.splice(from + 1, 0, "", SCHEMA_NOTE);
          cardNote = "卡片：子域表不是以「子域」开头的一列，或子域名都对不上，只加了一句指向";
        }
        changed = true;
      } else cardNote = "卡片已接过线";
      if (changed) writeFileSync(cardPath, l.join("\n"));
    }
  }
  console.log(`${relative(libDir, schemaDir)}/：全景 ${linkedSections} 个小节、${linkedDives} 篇深读加了指向；${cardNote}`);
}
process.exit(process.exitCode ?? 0);
