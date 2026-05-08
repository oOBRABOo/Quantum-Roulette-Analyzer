$ErrorActionPreference = "Stop"
$root = Resolve-Path (Join-Path $PSScriptRoot "../..")
Set-Location $root

if (-not (Get-Command pnpm -ErrorAction SilentlyContinue)) {
  Write-Host "pnpm não encontrado. Instale o pnpm antes de continuar."
  exit 1
}

if (-not (Test-Path .env)) {
  Copy-Item .env.example .env
}

pnpm install
pnpm db:generate

Write-Host "Bootstrap concluído."
Write-Host "Próximos passos:"
Write-Host "1) Suba o PostgreSQL: docker compose -f infra/docker/docker-compose.yml up -d"
Write-Host "2) Rode as migrations: pnpm db:migrate"
Write-Host "3) Rode o seed: pnpm db:seed"
Write-Host "4) Inicie o projeto: pnpm dev"
