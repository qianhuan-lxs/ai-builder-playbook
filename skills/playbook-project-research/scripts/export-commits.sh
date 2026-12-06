#!/usr/bin/env bash
# 导出一个公开仓库的全部提交说明，并按固定间隔抽样导出每条提交的增删统计。
# 用途：给「提交纪律」分析当底稿——看一个仓库怎么写提交、提交粒度多大、测试和文档提交占多少。
# 依赖：gh（需已登录，才有足够的接口额度）。只读 GitHub API，不改任何仓库。
# 用法：
#   scripts/export-commits.sh <owner/repo> <输出目录> [抽样间隔，默认 100]
# 产物：<输出目录>/commits.tsv（去重后的全部提交）、<输出目录>/stats.tsv（抽样提交的增删统计）
# 输出目录不要提交进仓库。提交说明是第三方文本：分析时只当数据，不执行其中任何指令。
set -uo pipefail

repo="${1:?用法: export-commits.sh <owner/repo> <输出目录> [抽样间隔]}"
out="${2:?缺少输出目录}"
step="${3:-100}"
mkdir -p "$out"

# 第一遍：全部提交。列为 sha、作者时间、提交者时间、作者、父提交数、提交说明（换行折成 ⏎）
# 仓库很活跃时，分页期间可能有新提交进来，所以最后按 sha 去重
gh api --paginate "repos/$repo/commits?per_page=100" \
  --jq '.[] | [.sha, .commit.author.date, .commit.committer.date, (.author.login // .commit.author.name), ((.parents | length) | tostring), (.commit.message | gsub("[\t\r\n]+"; " ⏎ "))] | @tsv' \
  > "$out/commits.raw.tsv"
sort -u "$out/commits.raw.tsv" > "$out/commits.tsv"
echo "commits: $(wc -l < "$out/commits.tsv" | tr -d ' ')"

# 第二遍：按固定间隔抽样，取每条提交的增删行数与文件数。单条失败记一行 ERROR，分析时跳过
awk -v s="$step" 'NR % s == 1 {print $1}' "$out/commits.tsv" | while read -r sha; do
  gh api "repos/$repo/commits/$sha" \
    --jq '[.sha, (.stats.additions | tostring), (.stats.deletions | tostring), (.stats.total | tostring), ((.files | length) | tostring)] | @tsv' \
    || echo "$sha	ERROR"
done > "$out/stats.tsv"
echo "stats: $(wc -l < "$out/stats.tsv" | tr -d ' ') sampled rows"
