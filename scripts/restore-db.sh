#!/usr/bin/env bash
set -Eeuo pipefail
SCRIPT_PATH="$(readlink -f "${BASH_SOURCE[0]}")"
PROJECT_DIR="$(cd "$(dirname "$SCRIPT_PATH")/.." && pwd)"
cd "$PROJECT_DIR"

if [[ $# -ne 1 || ! -f "$1" ]]; then
  echo "用法：sudo bash scripts/restore-db.sh backups/calendar-YYYYMMDD-HHMMSS.sql.gz" >&2
  exit 1
fi
[[ -f .env ]] || { echo "未找到 .env，请先完成部署。" >&2; exit 1; }
set -a
# shellcheck disable=SC1091
source .env
set +a

printf '警告：恢复操作会清空数据库 public schema 中的现有数据。\n'
read -r -p "确认恢复文件 $1？输入 RESTORE 继续：" CONFIRM
[[ "$CONFIRM" == "RESTORE" ]] || { echo "已取消。"; exit 0; }

docker compose up -d db
DB_READY="false"
for _ in $(seq 1 60); do
  if docker compose exec -T db sh -lc 'pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"' >/dev/null 2>&1; then
    DB_READY="true"
    break
  fi
  sleep 2
done
[[ "$DB_READY" == "true" ]] || { echo "PostgreSQL 尚未就绪。" >&2; exit 1; }
docker compose exec -T db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -c 'DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;'
gzip -dc "$1" | docker compose exec -T db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1

echo "数据库恢复完成。建议随后执行：docker compose run --rm app pnpm run db:deploy"
