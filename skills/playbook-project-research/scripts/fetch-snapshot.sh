#!/usr/bin/env bash
# 拉取 GitHub 仓库默认分支的快照（tarball），解压到独立目录并记录 commit 与元数据，供只读拆解使用。
# 依赖：curl、tar、jq。安装并登录 gh 可把 API 限额从每小时 60 次提高到 5000 次（可选）。
# 用法：
#   scripts/fetch-snapshot.sh <owner/repo> <目录名>      下载一个仓库
#   scripts/fetch-snapshot.sh <列表文件>                   批量下载，每行「<owner/repo> <目录名>」
# 环境变量：SNAPSHOT_DIR  快照根目录，默认为仓库根下的 .local/snapshots（不提交）
# 产物：<SNAPSHOT_DIR>/<目录名>/（快照）、<SNAPSHOT_DIR>/manifest.tsv（目录名、仓库、分支、commit、star、许可证、推送时间、大小）
# 快照是不可信的第三方内容：只读，不要在其中执行脚本或安装依赖。
set -uo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
root="$(cd "$here/../.." && pwd)"
base="${SNAPSHOT_DIR:-$root/.local/snapshots}"
mkdir -p "$base/_archives"

auth=()
token="$(gh auth token 2>/dev/null || true)"
[ -n "$token" ] && auth=(-H "Authorization: Bearer $token" -H "Accept: application/vnd.github+json")

fetch() {
  local repo="$1" name="$2"
  local dest="$base/$name" archive="$base/_archives/$name.tar.gz"
  if [ -d "$dest" ] && [ -n "$(ls -A "$dest" 2>/dev/null)" ]; then
    echo "skip   $name（已存在）"
    return 0
  fi
  local meta full branch
  meta="$(curl -sS --max-time 30 ${auth[@]+"${auth[@]}"} "https://api.github.com/repos/$repo")" || { echo "FAIL   $name：API 请求失败"; return 2; }
  full="$(jq -r '.full_name // empty' <<<"$meta")"
  [ -z "$full" ] && { echo "FAIL   $name：仓库不存在或无权限（$repo）"; return 2; }
  branch="$(jq -r .default_branch <<<"$meta")"

  local ok=0 attempt
  for attempt in 1 2 3 4 5; do
    if curl -sS -L --max-time 1500 ${auth[@]+"${auth[@]}"} -o "$archive" "https://api.github.com/repos/$repo/tarball/$branch" \
       && tar -tzf "$archive" >/dev/null 2>&1; then
      ok=1
      break
    fi
    echo "retry  ${name}（第 ${attempt} 次）"
    rm -f "$archive"
    sleep 8
  done
  [ "$ok" = 1 ] || { echo "FAIL   $name：下载失败"; return 3; }

  mkdir -p "$dest"
  tar -xzf "$archive" -C "$dest" --strip-components=1 || { echo "FAIL   $name：解压失败"; return 4; }
  local sha stars license
  sha="$(tar -tzf "$archive" | head -1 | sed -E 's|^.*-([0-9a-f]{7,40})/?$|\1|')"
  stars="$(jq .stargazers_count <<<"$meta")"
  license="$(jq -r '.license.spdx_id // "none"' <<<"$meta")"
  printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$name" "$full" "$branch" "$sha" "$stars" "$license" \
    "$(jq -r .pushed_at <<<"$meta")" "$(jq .size <<<"$meta")" >> "$base/manifest.tsv"
  rm -f "$archive"
  echo "ok     $name  $full@$sha  stars=$stars  license=$license"
}

case "$#" in
  2) fetch "$1" "$2" ;;
  1) while read -r repo name; do [ -n "${repo:-}" ] && fetch "$repo" "$name"; done < "$1" ;;
  *) sed -n '2,8p' "$0"; exit 64 ;;
esac
