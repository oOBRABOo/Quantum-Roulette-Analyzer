#!/usr/bin/env bash
set -euo pipefail
BASE="http://localhost:3333"

curl -s -X POST "$BASE/bridge/session" -H 'Content-Type: application/json' -d '{
  "tableId": "tbl-evo-auto-live",
  "provider": "evolution",
  "name": "Roleta Automática Live",
  "slug": "roleta-automatica-live",
  "pageUrl": "https://maxima.bet.br/jogo/57721/evolution/ruleta-automatica",
  "wss": "wss://example-provider/ws",
  "online": true,
  "source": "demo-script"
}'

curl -s -X POST "$BASE/bridge/bootstrap" -H 'Content-Type: application/json' -d '{
  "tableId": "tbl-evo-auto-live",
  "provider": "evolution",
  "recentResults": [17,32,4,22,11,0,29,8,30,15,26,7,19,33,14,2,28,9,35,6,18,21,1,24,12,31,5,16,10,3],
  "lastGameId": "game-demo-1001",
  "source": "demo-script"
}'

curl -s -X POST "$BASE/bridge/spin" -H 'Content-Type: application/json' -d '{
  "tableId": "tbl-evo-auto-live",
  "provider": "evolution",
  "number": 26,
  "gameId": "game-demo-1002",
  "source": "demo-script"
}'

echo
curl -s "$BASE/bridge/snapshot"
