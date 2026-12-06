#!/usr/bin/env node
// 引用审计：检查卡片、深读里的「路径:行号」是否指向真实存在的行。
//
//   node scripts/audit-citations.mjs <要检查的目录或文件> <快照根 1> [快照根 2 ...] [--alias 简写=相对路径 ...]
//
// 把 Markdown 里反引号内的 `路径:行号`（`a.go:12`、`a.go:12-30`，以及同一行里省略路径的 `:15-20`、
// `a.go:12,15-20`）解析到本地快照，报告四类问题：
//   错误  找不到文件 / 行号越界（所有同名候选都不满足）
//   提示  Go 类型/结构体的范围没收在 } 上、或范围末行是空行——多半是行号估长了；只对唯一命中的引用给
// 省略中间目录的写法（`jeepay-core/.../utils/SeqKit.java`、`...ShortUrl.Entity.ShortUrl.php`）按路径后缀解析，
// 解析不到不报错；卡片里自己声明的简写用 --alias 告诉脚本（`--alias snap.xml=api/.../schema.xml`）。
//
// 快照是不可信的第三方内容：本脚本只读文本，不执行其中任何文件。
// 退出码：有错误为 1，否则 0。
import fs from "node:fs";
import path from "node:path";

const usage = "用法：node scripts/audit-citations.mjs <要检查的目录或文件> <快照根 1> [快照根 2 ...] [--alias 简写=相对路径 ...]";
const aliases = new Map();
const args = [];
for (let i = 2; i < process.argv.length; i++) {
  const arg = process.argv[i];
  if (arg === "--alias" || arg.startsWith("--alias=")) {
    const pair = arg === "--alias" ? process.argv[++i] : arg.slice("--alias=".length);
    const m = (pair ?? "").match(/^([^=\s]+)=(.+)$/);
    if (!m) {
      console.error(usage);
      process.exit(2);
    }
    aliases.set(m[1], m[2]);
    continue;
  }
  args.push(arg);
}
const [target, ...roots] = args.map((p) => path.resolve(p));
if (!target || roots.length === 0) {
  console.error(usage);
  process.exit(2);
}

const skip = new Set([".git", "node_modules", ".local", "dist", "build", ".next", "coverage", "_archives"]);

function* walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skip.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (entry.isFile()) yield full;
  }
}

const readLines = (file) => fs.readFileSync(file, "utf8").split("\n");

// 快照根下的全部文件，按文件名分组，供省略目录的写法解析
const byBase = new Map();
let indexed = 0;
for (const root of roots) {
  if (!fs.existsSync(root)) {
    console.error(`快照根不存在：${root}`);
    process.exit(2);
  }
  for (const file of walk(root)) {
    const base = path.basename(file);
    if (!byBase.has(base)) byBase.set(base, []);
    byBase.get(base).push(file);
    indexed++;
  }
}

// 依次尝试：相对某个快照根的完整路径 → 路径后缀 → 同名文件 → 文件名尾部（带时间戳前缀的迁移文件）
function candidates(rel) {
  // 多个快照根下都有这个相对路径时（比如各仓库根目录的 AGENTS.md），全部算候选
  const exact = roots.map((root) => path.join(root, rel)).filter((direct) => fs.existsSync(direct) && fs.statSync(direct).isFile());
  if (exact.length) return exact;
  const suffix = "/" + rel;
  const partial = (byBase.get(path.basename(rel)) ?? []).filter((f) => f.endsWith(suffix));
  if (partial.length) return partial;
  const sameName = byBase.get(path.basename(rel)) ?? [];
  if (sameName.length) return sameName;
  const tailNamed = [];
  for (const [base, files] of byBase) if (base.endsWith(path.basename(rel))) tailNamed.push(...files);
  return tailNamed;
}

// 省略中间目录的写法（`jeepay-core/.../utils/SeqKit.java`、`...ShortUrl.Entity.ShortUrl.php`）：
// 取省略号之后的尾部，把命名空间里的点当作目录分隔符，按路径后缀找。找不到不报错。
function resolveAbbreviated(rel) {
  const tail = rel.slice(rel.lastIndexOf("...") + 3);
  const parts = tail.split(".");
  const normalized = parts.length > 2 ? [...parts.slice(0, -2), parts.slice(-2).join(".")].join("/") : tail;
  // PHP 的映射文件按点分命名（Shlinkio.Shlink.Core.Visit.Entity.ShortUrl.php），两种形式都找
  const suffixes = ["/" + normalized, "." + normalized.replace(/\//g, ".")];
  const hits = [];
  for (const files of byBase.values()) for (const file of files) if (suffixes.some((suffix) => file.endsWith(suffix))) hits.push(file);
  return hits;
}

const errors = [];
const hints = [];
const seen = new Set();
let total = 0;

const markdown = fs.existsSync(target) && fs.statSync(target).isFile() ? [target] : [...walk(target)].filter((f) => f.endsWith(".md"));
for (const file of markdown) {
  const lines = readLines(file);
  lines.forEach((line, index) => {
    let current = null; // 同一行里最近出现过的文件，供省略路径的行号使用
    for (const span of line.matchAll(/`([^`]+)`/g)) {
      for (const part of span[1].split(/[,，]\s*/)) {
        const m = part.match(/^((?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_.-]+\.[A-Za-z0-9]{1,6})?:(\d+)(?:-(\d+))?$/);
        if (!m) continue;
        const [, rel, a, b] = m;
        const start = Number(a);
        const end = Number(b ?? a);
        let abbreviated = false;
        if (rel) {
          if (/\.\.\.|…/.test(rel)) {
            abbreviated = true;
            current = resolveAbbreviated(rel);
          } else if (aliases.has(rel)) {
            current = roots.map((root) => path.join(root, aliases.get(rel))).filter((direct) => fs.existsSync(direct) && fs.statSync(direct).isFile());
          } else {
            current = candidates(rel);
          }
        }
        if (!current || current.length === 0) {
          if (rel && !abbreviated) errors.push(`${path.relative(process.cwd(), file)}:${index + 1}  找不到文件  ${part}`);
          continue;
        }
        // 每个文件内去重：同一条错引在多行出现时，每行都要报，改的时候才不会漏
        const key = `${file}|${current.join("|")}:${start}-${end}`;
        if (seen.has(key)) continue;
        seen.add(key);
        total++;
        const sources = current.map(readLines);
        const fits = (src) => start >= 1 && end >= start && end <= src.length;
        if (!sources.some(fits)) {
          const lens = [...new Set(sources.map((src) => src.length))].sort((x, y) => x - y);
          errors.push(`${path.relative(process.cwd(), file)}:${index + 1}  行号越界  ${part}（候选文件行数：${lens.join(", ")}）`);
          continue;
        }
        // 同名文件有多个时无法确定指向哪一个：只做存在性与越界检查，不判断语义
        const fitting = sources.filter(fits);
        if (current.length !== 1) continue;
        const problem = problemsFor(fitting[0], start, end);
        if (problem) hints.push(`${path.relative(process.cwd(), file)}:${index + 1}  ${part}  ${problem}`);
      }
    }
  });
}

// 对一条引用做语义检查，返回提示文字或 null。前提：范围落在文件行数之内。
function problemsFor(src, start, end) {
  const last = (src[end - 1] ?? "").trim();
  if (end === start) return null;
  // 范围从注释开始时，往后找第一条非注释行，看它是不是结构体
  let typeAt = -1;
  for (let i = start - 1; i < Math.min(end, src.length); i++) {
    const text = src[i].trim();
    if (text === "" || text.startsWith("//")) continue;
    if (/^type \w+ struct \{$/.test(text)) typeAt = i;
    break;
  }
  if (typeAt >= 0) {
    // 结构体后面紧跟它自己的方法时，范围覆盖到方法是合法的
    const close = src.findIndex((text, i) => i >= typeAt && text === "}");
    const next = close < 0 ? "" : (src.slice(close + 1).find((text) => text.trim() !== "") ?? "");
    if (/^func \(/.test(next.trim())) return null;
    // 收在某个 } 上就算合法：可能是一个结构体，也可能是相邻几个类型的整段
    if (last === "}") return null;
    // 否则应截到范围内最后一个顶层 }
    let real = Math.min(end, src.length);
    while (real > typeAt + 1 && src[real - 1] !== "}") real--;
    return real > typeAt + 1 ? `结构体范围没收在 } 上（应为 ${start}-${real}）` : null;
  }
  if (end - start >= 2 && last === "") {
    let real = end;
    while (real > start && (src[real - 1] ?? "").trim() === "") real--;
    return `末行是空行（应为 ${start}-${real}）`;
  }
  return null;
}

console.log(`快照 ${indexed} 个文件；检查了 ${total} 处「路径:行号」引用`);
console.log(`错误 ${errors.length}：`);
for (const e of errors) console.log("  " + e);
console.log(`提示 ${hints.length}：`);
for (const h of hints) console.log("  " + h);
process.exit(errors.length ? 1 : 0);
