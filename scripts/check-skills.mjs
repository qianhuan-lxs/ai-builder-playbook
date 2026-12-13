#!/usr/bin/env node
// 检查本仓库是否符合 Agent Skills 规范，并核对内链、文件引用与来源编号。
// 用法：
//   node scripts/check-skills.mjs          结构 + 内链 + 引用
//   node scripts/check-skills.mjs --urls   额外请求所有外链，报告打不开的地址
// 有 error 时退出码为 1。
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const checkUrls = process.argv.includes("--urls");
const errors = [];
const warnings = [];
const rel = (p) => relative(root, p).split(sep).join("/");

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    // .git 是版本库；node_modules 是依赖；.local 是本地临时目录（不提交，可能放着下载来的第三方文件）
    if (entry === ".git" || entry === "node_modules" || entry === ".local") continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

function parseFrontmatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  if (!match) return null;
  const fields = {};
  for (const line of match[1].split(/\r?\n/)) {
    const m = /^([A-Za-z-]+):\s*(.*)$/.exec(line);
    if (m) fields[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
  }
  return { fields, body: text.slice(match[0].length) };
}

// 去掉代码块与行内代码，避免把 arr[0] 之类的下标当成引用编号
function stripCode(text) {
  return text
    .replace(/^```[\s\S]*?^```[^\n]*$/gm, "")
    .replace(/`[^`\n]*`/g, "");
}

const referenced = new Set();
const urls = new Map(); // url -> Set<引用它的文件>

function recordUrl(raw, file) {
  const url = raw.replace(/[.,;:!?]+$/, "");
  if (!urls.has(url)) urls.set(url, new Set());
  urls.get(url).add(rel(file));
}

const skillsDir = join(root, "skills");
const skillNames = existsSync(skillsDir)
  ? readdirSync(skillsDir).filter((n) => statSync(join(skillsDir, n)).isDirectory())
  : [];

// 1. 技能结构与 frontmatter（约束来自 agentskills.io/specification）
for (const name of skillNames) {
  const file = join(skillsDir, name, "SKILL.md");
  if (!existsSync(file)) {
    errors.push(`skills/${name}: 缺少 SKILL.md`);
    continue;
  }
  const parsed = parseFrontmatter(readFileSync(file, "utf8"));
  if (!parsed) {
    errors.push(`skills/${name}/SKILL.md: 缺少 YAML frontmatter`);
    continue;
  }
  const { fields, body } = parsed;
  const skillName = fields.name ?? "";
  if (skillName !== name) {
    errors.push(`skills/${name}/SKILL.md: name「${skillName}」必须等于目录名「${name}」`);
  }
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(skillName) || skillName.length > 64) {
    errors.push(`skills/${name}/SKILL.md: name 只能用小写字母、数字和单个连字符，且不超过 64 个字符`);
  }
  if (!fields.description || fields.description.length > 1024) {
    errors.push(`skills/${name}/SKILL.md: description 必须是 1-1024 个字符`);
  }
  if (fields.compatibility !== undefined && (fields.compatibility.length < 1 || fields.compatibility.length > 500)) {
    errors.push(`skills/${name}/SKILL.md: compatibility 必须是 1-500 个字符`);
  }
  const lines = body.split(/\r?\n/).length;
  if (lines > 500) errors.push(`skills/${name}/SKILL.md: 正文 ${lines} 行，超过 500 行，细节拆到 references/`);
}

// 2. 内链、技能内路径与引用编号
const mdFiles = walk(root).filter((f) => f.endsWith(".md"));
for (const file of mdFiles) {
  const text = readFileSync(file, "utf8");

  for (const m of text.matchAll(/!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const target = m[1];
    if (/^https?:/i.test(target)) {
      recordUrl(target, file);
      continue;
    }
    if (/^(mailto:|#)/i.test(target)) continue;
    const pathPart = decodeURIComponent(target.split("#")[0]);
    if (!pathPart) continue;
    const resolved = resolve(dirname(file), pathPart);
    referenced.add(rel(resolved));
    if (!existsSync(resolved)) errors.push(`${rel(file)}: 链接目标不存在 → ${target}`);
  }

  // 反引号里的仓库内路径：技能内写相对技能根目录（references/ assets/ scripts/），其余相对仓库根目录
  // schema-library 是建模库迁入技能前的旧位置：留着它，残留的旧路径会因文件不存在而报错
  const skillDir = file.startsWith(skillsDir + sep) ? join(skillsDir, file.slice(skillsDir.length + 1).split(sep)[0]) : null;
  for (const m of text.matchAll(/`((?:\.\.\/)*?(?:references|assets|scripts|skills|case-studies|schema-library)\/[A-Za-z0-9._\/-]+)`/g)) {
    const target = m[1];
    // 示意性的占位路径（xxx、…、<name>）不当作真实引用
    if (/xxx|\.{3}|…|</.test(target)) continue;
    if (/\s/.test(target) || /\.(png|jpg|svg)$/i.test(target)) continue;
    const skillLocal = skillDir && /^(references|assets|scripts)\//.test(target);
    const candidates = target.startsWith("../") ? [resolve(dirname(file), target)] : skillLocal ? [resolve(skillDir, target), resolve(root, target)] : [resolve(root, target)];
    const resolved = candidates.find((p) => existsSync(p)) ?? candidates[0];
    referenced.add(rel(resolved));
    if (!existsSync(resolved)) errors.push(`${rel(file)}: 引用的文件不存在 → ${target}`);
  }

  // URL 在空白、ASCII 标点和中文全角收尾标点处结束（裸链接后面常直接跟全角括号）
  for (const m of stripCode(text).matchAll(/https?:\/\/[^\s<>)"'，。；）」』】》]+/g)) recordUrl(m[0], file);

  // 表格：分隔行前面必须是表头行，且两行的列数一致。缺一样 GitHub 就不把它渲染成表格，只显示成一串带竖线的文字
  {
    let inFence = false;
    const lines = text.split(/\r?\n/);
    const isDelimiter = (s) => /^\|\s*?:?-{1,}:?\s*(\|\s*?:?-{1,}:?\s*)*\|?\s*$/.test(s);
    const cells = (s) => s.replace(/^\|/, "").replace(/\|$/, "").replace(/\\\|/g, "\u0000").split("|").length;
    for (let i = 0; i < lines.length; i++) {
      if (/^(```|~~~)/.test(lines[i])) inFence = !inFence;
      if (inFence || !isDelimiter(lines[i])) continue;
      const prev = lines[i - 1] ?? "";
      if (!prev.startsWith("|") || isDelimiter(prev)) errors.push(`${rel(file)}:${i + 1}: 表格的分隔行前面没有表头行`);
      else {
        const n = cells(prev);
        if (n !== cells(lines[i])) errors.push(`${rel(file)}:${i + 1}: 表头 ${n} 列、分隔行 ${cells(lines[i])} 列，对不上`);
        // 数据行比表头多出的格子 GitHub 直接丢弃，内容会悄悄消失
        for (let j = i + 1; j < lines.length && lines[j].startsWith("|"); j++) {
          if (cells(lines[j]) > n) errors.push(`${rel(file)}:${j + 1}: 数据行比表头多 ${cells(lines[j]) - n} 格，多出的格子不会渲染`);
        }
      }
    }
  }

  // 正文里不在代码段的标签样式尖括号文本（<tenant_id>）：GitHub 把它当成 HTML 标签，内容悄悄消失。自动链接与 \< 转义除外
  {
    const tag = /<(\/?)[A-Za-z][A-Za-z0-9-]*(\s+[A-Za-z_:][A-Za-z0-9_.:-]*(\s*=\s*("[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*\s*\/?>/;
    let inFence = false;
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      if (/^(```|~~~)/.test(lines[i])) inFence = !inFence;
      if (inFence) continue;
      // 去掉行内代码、链接目标与已转义的写法
      const bare = lines[i].replace(/`[^`]*`/g, "").replace(/\]\([^)]*\)/g, "]").replace(/\\</g, "");
      const m = tag.exec(bare);
      if (m && !/^<(?:https?:|mailto:)/i.test(m[0])) {
        errors.push(`${rel(file)}:${i + 1}: 正文里的 ${m[0].slice(0, 40)} 不在代码段里，会被当成 HTML 标签吃掉；放进反引号，或把 < 写成 &lt;`);
      }
    }
  }

  // 引用编号：正文用到的 [n] 必须在「## 来源」里定义
  // 约定与索引类文件本身是撰写约定或链接清单，不需要「## 来源」：两个库的指南、建模库的跨项目对照、以 -index.md 结尾的资源索引
  const isIndex =
    /^skills\/playbook-(?:data-modeling|classic-solutions)\/references\/library-guide\.md$/.test(rel(file)) ||
    /^skills\/playbook-data-modeling\/references\/patterns-across-projects\.md$/.test(rel(file)) ||
    /-index\.md$/.test(rel(file));
  const needsSources = !isIndex && /^skills\/[^/]+\/references\/.*\.md$/.test(rel(file));
  if (!needsSources) continue;
  const sourceAt = text.search(/^## 来源\s*$/m);
  if (sourceAt === -1) {
    warnings.push(`${rel(file)}: 没有「## 来源」小节`);
    continue;
  }
  const body = stripCode(text.slice(0, sourceAt));
  const sourceBlock = text.slice(sourceAt);
  // 来源条目接受两种写法：`- [1] [doc] …` 或 `1. [doc] …`
  const defined = new Set(
    [...sourceBlock.matchAll(/^\s*(?:-\s*\[(\d+)\]|(\d+)\.\s+\[)/gm)].map((m) => m[1] ?? m[2])
  );
  const used = new Set([...body.matchAll(/\[(\d+)\](?!\()/g)].map((m) => m[1]));
  for (const n of used) {
    if (!defined.has(n)) errors.push(`${rel(file)}: 正文引用了 [${n}]，但「## 来源」里没有定义`);
  }
  for (const n of defined) {
    if (!used.has(n)) warnings.push(`${rel(file)}: 来源 [${n}] 没有被正文引用`);
  }
}

// 3. 孤儿文件：没有任何链接指向的 reference / asset / script
for (const file of walk(root)) {
  const r = rel(file);
  if (/^skills\/[^/]+\/(references|assets|scripts)\//.test(r) && !referenced.has(r)) {
    warnings.push(`${r}: 没有任何文件链接到它`);
  }
}

// 4. 外链检查（可选，需要网络）
async function checkUrl(url) {
  try {
    for (const method of ["HEAD", "GET"]) {
      const res = await fetch(url, { method, redirect: "follow", signal: AbortSignal.timeout(20000), headers: { "user-agent": "Mozilla/5.0 (playbook-link-check)" } });
      await res.arrayBuffer().catch(() => {});
      if (res.status === 405 || res.status === 501) continue; // 不支持 HEAD，换 GET 再试
      return res.status;
    }
    return 0;
  } catch {
    return 0; // 网络错误或超时
  }
}

if (checkUrls) {
  const list = [...urls.keys()];
  const results = new Map();
  let cursor = 0;
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      while (cursor < list.length) {
        const url = list[cursor++];
        results.set(url, await checkUrl(url));
      }
    })
  );
  for (const [url, status] of results) {
    const owners = [...urls.get(url)].join(", ");
    if (status >= 400 && status !== 401 && status !== 403 && status !== 429) {
      errors.push(`外链打不开（HTTP ${status}）：${url} ← ${owners}`);
    } else if (status === 401 || status === 403 || status === 429 || status === 0) {
      warnings.push(`外链需人工复核（${status || "请求失败"}）：${url} ← ${owners}`);
    }
  }
}

for (const w of warnings) console.warn(`warn  ${w}`);
for (const e of errors) console.error(`error ${e}`);
console.log(`检查完成：${skillNames.length} 个技能，${mdFiles.length} 个 Markdown 文件，${errors.length} 个 error，${warnings.length} 个 warning${checkUrls ? `，${urls.size} 个外链` : ""}`);
process.exit(errors.length ? 1 : 0);
