# Quantum Roulette Analyzer

Monorepo comercial do analisador de roletas ao vivo com integração do projeto legado.

## Apps
- `apps/api`: backend Fastify
- `apps/web`: área do cliente
- `apps/admin`: área administrativa
- `apps/legacy-bridge`: bridge legado local em `http://127.0.0.1:17333`

## Pacotes
- `packages/engine`: motor 500/50 e estratégias
- `packages/bridge`: contrato de ingestão ao vivo
- `packages/database`: Prisma/PostgreSQL
- `packages/shared`: tipos utilitários
- `packages/ui`: componentes visuais

## Subida rápida
```bash
cp .env.example .env
pnpm install
pnpm db:generate
docker compose -f infra/docker/docker-compose.yml up -d
pnpm db:migrate
pnpm db:seed
pnpm dev
```

## URLs locais
- Cliente: `http://localhost:5173`
- Admin: `http://localhost:5174`
- API: `http://localhost:3333`
- Legacy Bridge: `http://127.0.0.1:17333`

## Integração do projeto legado
Esta versão incorpora o bridge legado e o dashboard clássico do projeto original.

### O que foi integrado
- `apps/legacy-bridge/bridge/server.js`
- userscripts legado de Evolution e Pragmatic
- dashboard clássico em `apps/web/public/legacy/roleta-ia-quantum-ultimate-pro-x-session-auto-complete.html`
- sincronização automática da API comercial com o bridge legado

### Como usar
1. Rode `pnpm dev`
2. Instale os userscripts servidos pelo app web:
   - `http://localhost:5173/legacy/bridge/evolution-session-bridge.user.js`
   - `http://localhost:5173/legacy/bridge/pragmatic-session-bridge.user.js`
3. Abra a roleta no provider
4. Acesse `http://localhost:5173/legacy` para ver o dashboard clássico preservado
5. Acesse `http://localhost:5173/dashboard` e `http://localhost:5173/tables` para ver os mesmos dados dentro do app comercial

## Endpoints do bridge comercial
- `POST /bridge/session`
- `POST /bridge/bootstrap`
- `POST /bridge/spin`
- `GET /bridge/snapshot`
- `POST /bridge/reset`

## Endpoints de sincronização com o legado
- `GET /bridge/legacy/snapshot`
- `POST /bridge/legacy/sync`

A API tenta sincronizar automaticamente os dados do bridge legado em `http://127.0.0.1:17333` sempre que as telas principais são abertas.


## Novidades da V11

- modo operador premium no dashboard
- barra de confiança do sinal
- status visual forte de mesa/bridge/refresh
- mesas com prévia dos recentes via snapshot
- legacy com visão operacional e status do snapshot


## Legacy fix v20
- O iframe do legacy foi movido para `/legacy-analyzer.html` para evitar colisão com a rota SPA `/legacy`.
- Os userscripts públicos foram movidos para `/legacy-assets/bridge/*`.
- A página Legacy agora mostra status de carregamento do iframe e botão para abrir o legacy direto.
