$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $Root
if (-not (Test-Path ".env")) { throw "未找到 .env，请先运行 scripts/local-init.ps1。" }
pnpm dev
