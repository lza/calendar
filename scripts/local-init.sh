#!/usr/bin/env bash
set -Eeuo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

log() { printf '\n[本地初始化] %s\n' "$*"; }
fail() { printf '\n[错误] %s\n' "$*" >&2; exit 1; }

command -v node >/dev/null 2>&1 || fail "请先安装 Node.js 20.19 或更高版本。"
command -v corepack >/dev/null 2>&1 || fail "当前 Node.js 未提供 Corepack，请安装 pnpm 10.12.1。"
command -v docker >/dev/null 2>&1 || fail "请先安装并启动 Docker。"
docker compose version >/dev/null 2>&1 || fail "需要 Docker Compose v2。"

NODE_MAJOR="$(node -p 'Number(process.versions.node.split(".")[0])')"
NODE_MINOR="$(node -p 'Number(process.versions.node.split(".")[1])')"
if (( NODE_MAJOR < 20 || (NODE_MAJOR == 20 && NODE_MINOR < 19) )); then
  fail "Node.js 版本过低：需要 20.19+ 或 22 LTS。"
fi

corepack enable
corepack prepare pnpm@10.12.1 --activate

if [[ ! -f .env ]]; then
  cp .env.example .env
  log "已创建 .env 示例配置。请先修改数据库密码和 DATABASE_URL，再重新运行 pnpm local:init。"
  exit 0
fi

set -a
# shellcheck disable=SC1091
source .env
set +a
: "${POSTGRES_DB:?请在 .env 中配置 POSTGRES_DB}"
: "${POSTGRES_USER:?请在 .env 中配置 POSTGRES_USER}"
: "${POSTGRES_PASSWORD:?请在 .env 中配置 POSTGRES_PASSWORD}"
: "${DATABASE_URL:?请在 .env 中配置 DATABASE_URL}"

log "安装锁文件指定的依赖"
pnpm install --frozen-lockfile

log "启动本地 PostgreSQL"
docker compose up -d db

log "等待 PostgreSQL 就绪"
ready=false
for _ in $(seq 1 60); do
  if docker compose exec -T db sh -lc 'pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"' >/dev/null 2>&1; then
    ready=true
    break
  fi
  sleep 2
done
[[ "$ready" == true ]] || fail "PostgreSQL 启动超时。运行 docker compose logs db 查看原因。"

log "执行数据库迁移、生成 Prisma Client 和初始化中国节日"
pnpm db:init

log "本地环境初始化完成"
printf '\n启动项目：pnpm local:run\n运行检查：pnpm local:test\n停止数据库：pnpm local:stop\n'
printf '本地地址：http://localhost:3000\n'
