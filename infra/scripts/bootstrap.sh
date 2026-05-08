#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT_DIR"

if ! command -v pnpm >/dev/null 2>&1; then
  echo "pnpm não encontrado. Instale o pnpm antes de continuar."
  exit 1
fi

cp -n .env.example .env || true
pnpm install
pnpm db:generate

echo "Bootstrap concluído."
echo "Próximos passos:"
echo "1) Suba o PostgreSQL: docker compose -f infra/docker/docker-compose.yml up -d"
echo "2) Rode as migrations: pnpm db:migrate"
echo "3) Rode o seed: pnpm db:seed"
echo "4) Inicie o projeto: pnpm dev"
