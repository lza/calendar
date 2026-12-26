#!/usr/bin/env bash
set -Eeuo pipefail

# 雕刻时光 Ubuntu 一键部署脚本。
# 用法：sudo bash scripts/deploy-ubuntu.sh
# 可选环境变量：APP_DOMAIN、ADMIN_EMAIL、ADMIN_PASSWORD

SCRIPT_PATH="$(readlink -f "${BASH_SOURCE[0]}")"
PROJECT_DIR="$(cd "$(dirname "$SCRIPT_PATH")/.." && pwd)"

log()  { printf '\n\033[1;32m[部署]\033[0m %s\n' "$*"; }
warn() { printf '\n\033[1;33m[提示]\033[0m %s\n' "$*"; }
die()  { printf '\n\033[1;31m[错误]\033[0m %s\n' "$*" >&2; exit 1; }

if [[ "${EUID}" -ne 0 ]]; then
  command -v sudo >/dev/null 2>&1 || die "请使用 root 执行，或先安装 sudo。"
  exec sudo -E bash "$SCRIPT_PATH" "$@"
fi

[[ -f /etc/os-release ]] || die "无法识别 Linux 发行版。"
# shellcheck disable=SC1091
source /etc/os-release
[[ "${ID:-}" == "ubuntu" ]] || die "此脚本面向 Ubuntu 22.04/24.04。当前系统：${PRETTY_NAME:-unknown}"

cd "$PROJECT_DIR"
[[ -f package.json && -f docker-compose.yml && -f Dockerfile ]] || die "请在完整项目目录内运行脚本。"

# 解析参数。
for arg in "$@"; do
  case "$arg" in
    --help|-h)
      cat <<'HELP'
雕刻时光 Ubuntu 部署脚本

  sudo bash scripts/deploy-ubuntu.sh

首次部署会交互式收集域名（可留空）、管理员邮箱和管理员密码。
也可以通过环境变量 APP_DOMAIN、ADMIN_EMAIL、ADMIN_PASSWORD 预先提供。
重复执行会重新构建镜像、执行数据库迁移并滚动重启服务。
HELP
      exit 0
      ;;
    *) die "未知参数：$arg（使用 --help 查看用法）" ;;
  esac
done

if [[ -f .env ]]; then
  log "读取已有 .env 配置"
  set -a
  # .env 由本脚本生成；请勿在该文件中放入 shell 命令。
  # shellcheck disable=SC1091
  source .env
  set +a
fi

# 未配置 Docker 时安装 Docker Engine 与 Compose 插件。
if ! command -v docker >/dev/null 2>&1; then
  log "安装 Docker Engine"
  apt-get update
  apt-get install -y ca-certificates curl
  curl -fsSL https://get.docker.com -o /tmp/get-docker.sh
  sh /tmp/get-docker.sh
  rm -f /tmp/get-docker.sh
fi

systemctl enable --now docker
if ! docker compose version >/dev/null 2>&1; then
  log "安装 Docker Compose 插件"
  apt-get update
  apt-get install -y docker-compose-plugin || die "Docker Compose 插件安装失败，请检查 Docker 官方软件源。"
fi

docker info >/dev/null 2>&1 || die "Docker 服务不可用，请检查 systemctl status docker。"

# 为首次部署收集配置；升级时保留现有数据库凭据和密钥。
if [[ -z "${POSTGRES_DB:-}" ]]; then POSTGRES_DB="calendar"; fi
if [[ -z "${POSTGRES_USER:-}" ]]; then POSTGRES_USER="calendar_user"; fi
if [[ -z "${POSTGRES_PASSWORD:-}" ]]; then POSTGRES_PASSWORD="$(openssl rand -hex 24)"; fi

APP_DOMAIN="${APP_DOMAIN:-}"
if [[ -z "${APP_DOMAIN}" && -t 0 ]]; then
  read -r -p "绑定域名（没有域名请直接回车，例如 calendar.example.com）：" APP_DOMAIN
fi
if [[ -n "${APP_DOMAIN}" ]]; then
  [[ "${APP_DOMAIN}" =~ ^[A-Za-z0-9.-]+$ ]] || die "域名格式无效：只允许字母、数字、点和短横线。"
  [[ "${APP_DOMAIN}" == *.* ]] || die "请填写完整域名，例如 calendar.example.com。"
fi

ADMIN_EMAIL="${ADMIN_EMAIL:-}"
ADMIN_PASSWORD="${ADMIN_PASSWORD:-}"
ADMIN_INITIALIZED="${ADMIN_INITIALIZED:-false}"
if [[ "${ADMIN_INITIALIZED}" != "true" ]]; then
  if [[ -z "${ADMIN_EMAIL}" && -t 0 ]]; then
    read -r -p "首次系统管理员邮箱：" ADMIN_EMAIL
  fi
  [[ -n "${ADMIN_EMAIL}" ]] || die "首次部署请提供 ADMIN_EMAIL。"
  [[ "${ADMIN_EMAIL}" =~ ^[^[:space:]\'\"]+@[^[:space:]\'\"]+\.[^[:space:]\'\"]+$ ]] || die "管理员邮箱格式无效。"

  if [[ -z "${ADMIN_PASSWORD}" && -t 0 ]]; then
    read -r -s -p "设置管理员密码（至少10位，含大小写字母和数字）：" ADMIN_PASSWORD
    printf '\n'
    read -r -s -p "再次输入管理员密码：" ADMIN_PASSWORD_CONFIRM
    printf '\n'
    [[ "$ADMIN_PASSWORD" == "$ADMIN_PASSWORD_CONFIRM" ]] || die "两次输入的管理员密码不一致。"
  fi
  [[ -n "${ADMIN_PASSWORD}" ]] || die "首次部署请提供 ADMIN_PASSWORD。"
  [[ ${#ADMIN_PASSWORD} -ge 10 && ${#ADMIN_PASSWORD} -le 128 ]] || die "管理员密码长度必须为10–128位。"
  [[ "$ADMIN_PASSWORD" =~ [a-z] && "$ADMIN_PASSWORD" =~ [A-Z] && "$ADMIN_PASSWORD" =~ [0-9] ]] || die "管理员密码必须同时包含大小写字母和数字。"
  # 避免 .env / Compose 引号与变量插值歧义；密码允许的字符集。
  [[ "$ADMIN_PASSWORD" =~ ^[A-Za-z0-9!@#%^*_+=.,?-]+$ ]] || die "管理员密码只能使用字母、数字及 !@#%^*_+=.,?- 字符。"
fi

[[ "$POSTGRES_DB" =~ ^[A-Za-z0-9_]+$ ]] || die "POSTGRES_DB 只允许字母、数字和下划线。"
[[ "$POSTGRES_USER" =~ ^[A-Za-z0-9_]+$ ]] || die "POSTGRES_USER 只允许字母、数字和下划线。"

DATABASE_URL="postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@db:5432/${POSTGRES_DB}"

# 安全写入 Compose .env。密码字符集不允许单引号和美元符号。
write_env() { printf "%s='%s'\n" "$1" "$2"; }
ENV_TMP="$(mktemp)"
{
  write_env POSTGRES_DB "$POSTGRES_DB"
  write_env POSTGRES_USER "$POSTGRES_USER"
  write_env POSTGRES_PASSWORD "$POSTGRES_PASSWORD"
  write_env DATABASE_URL "$DATABASE_URL"
  write_env APP_DOMAIN "$APP_DOMAIN"
  write_env ADMIN_EMAIL "${ADMIN_EMAIL:-}"
  write_env ADMIN_PASSWORD "${ADMIN_PASSWORD:-}"
  write_env ADMIN_INITIALIZED "$ADMIN_INITIALIZED"
  write_env AUTH_TRUSTED_CLIENT_IP_HEADER "x-real-ip"
} > "$ENV_TMP"
install -m 600 "$ENV_TMP" .env
rm -f "$ENV_TMP"

mkdir -p deploy backups
chmod 700 backups
cat > deploy/Caddyfile <<'CADDY'
{
  servers {
    timeouts {
      read_body 5m
      read_body_idle 30s
      read_header 10s
    }
    max_header_size 16KiB
  }
}
CADDY

if [[ -n "$APP_DOMAIN" ]]; then
  cat >> deploy/Caddyfile <<CADDY
${APP_DOMAIN} {
  request_body {
    max_size 3MiB
  }
  encode zstd gzip
  reverse_proxy app:3000 {
    header_up X-Real-IP {remote_host}
  }
}
CADDY
else
  cat >> deploy/Caddyfile <<'CADDY'
:80 {
  request_body {
    max_size 3MiB
  }
  encode zstd gzip
  reverse_proxy app:3000 {
    header_up X-Real-IP {remote_host}
  }
}
CADDY
fi

# 如果启用了 UFW，放行 Web 端口；Docker published ports 仍需云厂商防火墙同步放行。
if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -q "Status: active"; then
  ufw allow 80/tcp || true
  ufw allow 443/tcp || true
  ufw allow 443/udp || true
fi

log "构建 Next.js 生产镜像（next build）"
docker compose build app

log "执行审计完整性发布门禁"
docker compose run --rm --no-deps app pnpm run audit:check-operation-catalog:release || die "审计完整性发布门禁未通过；必须先完成所有受保护操作与维护命令的持久审计验收。"


log "启动 PostgreSQL"
docker compose up -d db

log "等待 PostgreSQL 健康检查"
DB_READY="false"
for _ in $(seq 1 60); do
  if docker compose exec -T db sh -lc 'pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"' >/dev/null 2>&1; then
    DB_READY="true"
    break
  fi
  sleep 2
done
[[ "$DB_READY" == "true" ]] || die "PostgreSQL 启动超时。可运行：docker compose logs db"

log "执行 Drizzle 数据库 migrations"
docker compose run --rm app pnpm run db:deploy

if [[ "$ADMIN_INITIALIZED" != "true" ]]; then
  log "初始化系统管理员账号"
  docker compose run --rm app pnpm run db:seed-admin
  ADMIN_INITIALIZED="true"
  ADMIN_PASSWORD=""
  ENV_TMP="$(mktemp)"
  {
    write_env POSTGRES_DB "$POSTGRES_DB"
    write_env POSTGRES_USER "$POSTGRES_USER"
    write_env POSTGRES_PASSWORD "$POSTGRES_PASSWORD"
    write_env DATABASE_URL "$DATABASE_URL"
    write_env APP_DOMAIN "$APP_DOMAIN"
    write_env ADMIN_EMAIL "$ADMIN_EMAIL"
    write_env ADMIN_PASSWORD ""
    write_env ADMIN_INITIALIZED "true"
  } > "$ENV_TMP"
  install -m 600 "$ENV_TMP" .env
  rm -f "$ENV_TMP"
else
  log "管理员已初始化，跳过管理员密码重置"
fi

log "启动应用和 Caddy 反向代理"
docker compose up -d app caddy

log "等待应用健康检查"
APP_READY="false"
for _ in $(seq 1 60); do
  APP_ID="$(docker compose ps -q app 2>/dev/null || true)"
  if [[ -n "$APP_ID" ]]; then
    STATUS="$(docker inspect --format '{{.State.Health.Status}}' "$APP_ID" 2>/dev/null || true)"
    if [[ "$STATUS" == "healthy" ]]; then
      APP_READY="true"
      break
    fi
  fi
  sleep 2
done
if [[ "$APP_READY" != "true" ]]; then
  docker compose logs --tail=200 app || true
  die "应用健康检查失败。请先修复日志中的错误，再重新运行部署脚本。"
else
  log "应用健康检查通过"
fi

log "部署完成"
if [[ -n "$APP_DOMAIN" ]]; then
  printf '访问地址：https://%s\n' "$APP_DOMAIN"
  warn "请确认域名 DNS 已指向本服务器，且 TCP 80/443、UDP 443 已在云防火墙放行；Caddy 会自动申请 HTTPS 证书。"
else
  SERVER_IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
  printf '访问地址：http://%s\n' "${SERVER_IP:-服务器IP}"
  warn "当前为 HTTP 模式。正式生产环境建议配置域名以启用 Caddy 自动 HTTPS。"
fi
printf '\n普通用户注册：/register\n普通用户登录：/login\n管理员后台：/admin/holidays\n管理员公共节日：/admin/festivals\n'
printf '\n查看状态：docker compose ps\n查看日志：docker compose logs -f app\n备份数据库：sudo bash scripts/backup-db.sh\n'
