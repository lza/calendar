#!/usr/bin/env bash
set -Eeuo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
[[ -f .env ]] || { echo "未找到 .env，请先运行 pnpm local:init。" >&2; exit 1; }
printf '\n[1/3] TypeScript 类型检查\n'
pnpm typecheck
printf '\n[2/3] 单元测试\n'
pnpm test
printf '\n[3/3] Next.js 生产构建\n'
pnpm build
printf '\n全部本地检查通过。\n'
