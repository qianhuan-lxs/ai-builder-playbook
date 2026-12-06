#!/usr/bin/env bash
# 把本仓库 skills/* 安装到 ~/.agents/skills/，供 ZCode 等支持 Agent Skills 的工具发现。
# 用法：
#   ./scripts/link-skills.sh          建软链接（改仓库内容即时生效）
#   ./scripts/link-skills.sh --copy   复制实体目录（工具不跟随时使用）
# 目标位置已有同名条目时跳过，不覆盖。
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
target_root="${HOME}/.agents/skills"
mode="link"
[[ "${1:-}" == "--copy" ]] && mode="copy"

mkdir -p "$target_root"
for skill_dir in "$repo_root"/skills/*/; do
  name="$(basename "$skill_dir")"
  target="$target_root/$name"
  if [ -e "$target" ] || [ -L "$target" ]; then
    echo "skip  $name（已存在）"
    continue
  fi
  if [ "$mode" = "copy" ]; then
    cp -R "$skill_dir" "$target"
    echo "copy  $name"
  else
    ln -s "$skill_dir" "$target"
    echo "link  $name"
  fi
done
