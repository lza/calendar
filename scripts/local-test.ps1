$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $Root
if (-not (Test-Path ".env")) { throw "未找到 .env，请先运行 scripts/local-init.ps1。" }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw "TypeScript 类型检查失败。" }
pnpm test
if ($LASTEXITCODE -ne 0) { throw "单元测试失败。" }
pnpm build
if ($LASTEXITCODE -ne 0) { throw "生产构建失败。" }
Write-Host "全部本地检查通过。"
