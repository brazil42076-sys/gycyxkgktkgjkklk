# Casino & Lottery Games API

A full-featured REST API powering **13 casino games** and **30 lottery games** with provably fair randomness, wallet management, and API key authentication.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — build & run the API server (port 8080, proxied to `/api`)
- `pnpm --filter @workspace/api-server run typecheck` — typecheck the server package
- `pnpm run typecheck` — full typecheck across all packages

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- In-memory storage (no database required)
- Provably fair RNG via HMAC-SHA256
- Build: esbuild (CJS bundle)

## Where things live

- `artifacts/api-server/src/lib/store.ts` — In-memory data store and user/wallet helpers
- `artifacts/api-server/src/lib/provably-fair.ts` — HMAC-SHA256 seeded RNG
- `artifacts/api-server/src/lib/cards.ts` — Card deck and poker hand evaluation
- `artifacts/api-server/src/lib/catalog.ts` — Game catalog (13 casino + 30 lottery games)
- `artifacts/api-server/src/lib/auth-middleware.ts` — Bearer API key auth
- `artifacts/api-server/src/lib/games/casino.ts` — All 13 casino game logic
- `artifacts/api-server/src/lib/games/lottery.ts` — All 30 lottery games + round manager
- `artifacts/api-server/src/routes/` — Route handlers (auth, wallet, casino, lottery)

## Architecture decisions

- **In-memory storage**: No database dependency. State resets on restart. Easy to swap for PostgreSQL + Drizzle later.
- **Provably fair**: All casino games use HMAC-SHA256(serverSeed, clientSeed:nonce) for verifiable results. Server seed revealed after game completion.
- **API key auth**: Returned on register/login. Pass as `Authorization: Bearer <apiKey>`.
- **Lottery rounds**: Auto-created and settled on a timer per game. All 30 games initialize rounds on server start.
- **Session-based games**: Mines, Blackjack, HiLo, Video Poker use in-memory sessions with a sessionId for multi-step play.

## Product

**Casino Games (13):** Crash Pro, Mines, Classic Dice, European Roulette, Coin Flip, Blackjack VIP, Wheel of Fortune, Plinko, HiLo, Limbo, Dragon Tiger, Baccarat Pro, Video Poker

**Lottery Games (30):** WinGo (5 intervals), K3 (4), 5D (4), Trx Win (4), Quick Race (3), Andar Bahar (2), Color Predict (3), Lucky 7 (2), Jackpot (3)

## Quickstart

```bash
# 1. Register — get your API key
curl -X POST /api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"username":"player","email":"p@x.com","password":"pass123"}'

# 2. Play Crash (auto-cashout at 2x)
curl -X POST /api/casino/crash/play \
  -H "Authorization: Bearer <apiKey>" \
  -H "Content-Type: application/json" \
  -d '{"amount":10,"autoCashout":2.0}'

# 3. Bet on WinGo lottery
curl -X POST /api/lottery/wingo-1m/bet \
  -H "Authorization: Bearer <apiKey>" \
  -H "Content-Type: application/json" \
  -d '{"amount":5,"betType":"color","betValue":"red"}'
```

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

- In-memory: all data (users, bets, balances) is lost on server restart.
- New users start with **1000 credits** balance.
- Lottery rounds auto-settle; bets placed in the last ~10% of a round's time window are rejected as "closed".
- Casino session games (Mines, Blackjack, HiLo, Video Poker) sessions are also lost on restart.
