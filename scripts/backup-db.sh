#!/usr/bin/env bash
set -Eeuo pipefail
SCRIPT_PATH="$(readlink -f "${BASH_SOURCE[0]}")"
PROJECT_DIR="$(cd "$(dirname "$SCRIPT_PATH")/.." && pwd)"
cd "$PROJECT_DIR"

[[ -f .env ]] || { echo "未找到 .env，请先完成部署。" >&2; exit 1; }
set -a
# shellcheck disable=SC1091
source .env
set +a

mkdir -p backups
chmod 700 backups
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
STAMP="$(date +%Y%m%d-%H%M%S)"
OUT="backups/calendar-${STAMP}.sql.gz"

docker compose exec -T db pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --no-acl | gzip -9 > "$OUT"
chmod 600 "$OUT"
echo "数据库备份完成：$OUT"
