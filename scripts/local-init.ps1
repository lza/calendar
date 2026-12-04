$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $Root

if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw "请先安装 Node.js 20.19+。" }
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { throw "请先安装并启动 Docker Desktop。" }
$NodeVersion = [version](node -p "process.versions.node")
if ($NodeVersion -lt [version]"20.19.0") { throw "Node.js 版本需要 20.19+。" }

corepack enable
corepack prepare pnpm@10.12.1 --activate
if (-not (Test-Path ".env")) { Copy-Item ".env.example" ".env"; Write-Host "已创建 .env，请检查数据库配置后重新运行脚本。"; exit 0 }

pnpm install --frozen-lockfile
docker compose up -d db
$Ready = $false
for ($i = 0; $i -lt 60; $i++) {
  docker compose exec -T db sh -lc 'pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"' *> $null
  if ($LASTEXITCODE -eq 0) { $Ready = $true; break }
  Start-Sleep -Seconds 2
}
if (-not $Ready) { throw "PostgreSQL 启动超时，请运行 docker compose logs db。" }
pnpm db:init
if ($LASTEXITCODE -ne 0) { throw "数据库初始化失败。" }
Write-Host "初始化完成。启动：pnpm local:run；测试：pnpm local:test"
