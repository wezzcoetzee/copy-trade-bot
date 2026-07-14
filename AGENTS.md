# AGENTS.md

Guidance for AI coding agents working in this repository.

## Project Overview

A Next.js copy trading bot for Hyperliquid perpetual futures. Runs up to 5 bots, each monitoring a target wallet via WebSocket and replicating its trades proportionally on its own wallet. Includes a dashboard UI for creating and managing bots. Each bot's config (and encrypted private key) is stored in Postgres via Prisma and managed through the web UI.

## Quick Start

```bash
bun install
cp .env.example .env    # Set DATABASE_URL + ENCRYPTION_KEY (openssl rand -hex 32)
bunx prisma migrate dev
bun run dev             # then create a bot at /bots/new
```

## Commands

| Command | Description |
|---------|-------------|
| `bun run dev` | Dev server + bot runtime |
| `bun run build` | Production build |
| `bun run start` | Production server |
| `bun run lint` | ESLint |
| `bun run test` | Vitest |
| `bunx prisma migrate dev` | Run migrations |
| `bunx prisma db seed` | Reports bot count (bots are created via UI/API, not seeded) |
| `bunx prisma studio` | Visual DB editor |

## Architecture Reference

See [./ARCHITECTURE.md](./ARCHITECTURE.md) for full details.

Key points:

- `BotManager` is a `globalThis` singleton started via `instrumentation.ts` `register()` hook — `startAll()` runs once on server startup in both dev and production.
- It holds a `Map<botId, BotRuntime>`; each enabled `Bot` row gets its own `BotRuntime` with an isolated service stack and WebSocket. Up to 5 bots.
- Everything runs **in-process** with the Next.js server. There is no separate process.
- Data flows event-driven, per bot: WebSocket fills → `OrderAggregator` → `CopyTradeService` → `TradeExecutor` → `HyperliquidTradingAdapter`.
- `BotEventEmitter` is the internal typed event bus (one per runtime). Use it to react to fills — do not couple services directly.

```
instrumentation.ts  register()
  └── BotManager.getInstance(prisma).startAll()        // Map<botId, BotRuntime>
        └── for each enabled Bot → new BotRuntime(prisma, bot).start()
              ├── decrypt private key (ENCRYPTION_KEY) → derive bot wallet
              ├── BotConfigService (per bot)
              ├── BotEventEmitter
              ├── HyperliquidTradingAdapter
              ├── HyperliquidWebsocketAdapter
              ├── OrderAggregator → CopyTradeService → TradeExecutor
              ├── PositionSyncService
              ├── WalletBalanceService
              ├── NotificationService (Discord)
              └── Auto-rebalance timer (every 3 hours)
```

## Key Directories

```
src/bot/        — Runtime infrastructure (BotManager, BotRuntime, BotConfigService, logger, event emitter)
src/copy-trade/ — Core copy trading logic (aggregation, sizing, execution)
src/trading/    — Hyperliquid trading + websocket adapters
src/notifications/ — Notification service (Discord)
src/api/        — Business logic for close-all and rebalance operations
src/lib/        — Encryption (AES-256-GCM) and Zod schemas
src/metrics/    — Prometheus metrics
src/common/     — Shared error handler, AsyncMutex
app/            — Next.js App Router pages and API routes
components/     — ShadCN and custom UI components
prisma/         — Schema, migrations, seed script
```

## Conventions

- **Package manager**: Bun. Use `bun install`, `bun run`, `bunx`. Never use `npm` or `yarn`.
- **File naming**: kebab-case for all files and directories.
- **Constants**: `SCREAMING_SNAKE_CASE`.
- **Types**: No `any`, no `@ts-ignore`, no `@ts-expect-error`. Fix type errors properly.
- **Exports**: Named exports over default exports, except Next.js page and layout components.
- **Tests**: Colocated in `__tests__/` directories with `.spec.ts` suffix. Run with `bun run test`.
- **Comments**: Code should be self-documenting. Do not write comments that repeat what the code does.

## Config

Each bot's config lives on its own `bots` row. There is no global/singleton config.

### Per-bot DB columns (`bots` table)

| Field | Notes |
|-------|-------|
| `copyWalletAddress` | Target wallet to mirror |
| `encryptedPrivateKey` | AES-256-GCM ciphertext; decrypted at runtime, never returned by the API |
| `tradeMultiplier` | Position sizing factor |
| `debounceMs` | Order aggregation window |
| `enableTrading` | Master kill switch |
| `discordWebhookUrl`, `enableDiscord` | Discord notification settings |
| `enabled` | Whether the bot auto-starts on boot |

### Env-only secret

`ENCRYPTION_KEY` — 32-byte hex; decrypts every bot's private key. Never stored in DB, never logged.

### Hot config (no restart required)

`enableTrading`, `tradeMultiplier`, `debounceMs`, `discordWebhookUrl`, `enableDiscord` — applied via `BotConfigService.reload()` after `PUT /api/bots/[id]`.

### Cold config (auto-restart)

`copyWalletAddress` and the private key — `PUT /api/bots/[id]` detects these and calls `BotManager.restartBot(id)` automatically when the bot is running.

## API Routes

Per-bot routes live under `/api/bots/[id]`. See [ARCHITECTURE.md](./ARCHITECTURE.md#api-routes) for the full table.

| Method | Path | Description |
|--------|------|-------------|
| GET, POST | `/api/bots` | List bots / create a bot (max 5) |
| GET, PUT, DELETE | `/api/bots/[id]` | Read / update / delete a bot |
| POST | `/api/bots/[id]/start`, `/stop`, `/restart` | Lifecycle control |
| GET | `/api/bots/[id]/status` | Running status |
| GET | `/api/bots/[id]/balance`, `/balance/copy` | Bot / copy wallet balance |
| GET | `/api/bots/[id]/positions`, `/positions/copy` | Bot / copy positions |
| POST | `/api/bots/[id]/positions/close`, `/close-all` | Close one / all positions |
| POST | `/api/bots/[id]/rebalance` | Rebalance (`?dryRun=true` supported) |
| GET | `/api/bots/[id]/trades`, `/trades/stats` | Trade history / stats |
| GET, DELETE | `/api/bots/[id]/notifications` | Notification log |
| GET | `/api/health`, `/api/metrics`, `/api/docs` | Global health / metrics / OpenAPI |

## Key Constants

| Constant | Value |
|----------|-------|
| `MIN_POSITION_SIZE` | `0.0001` |
| `MIN_ORDER_VALUE_USD` | `10` |
| `DEFAULT_DEBOUNCE_MS` | `5000` |
| `FLIP_RATIO_THRESHOLD` | `0.95` |

## Documentation Index

- [Architecture](./ARCHITECTURE.md)
- [Frontend](docs/FRONTEND.md)
- [Security](docs/SECURITY.md)
- [Reliability](docs/RELIABILITY.md)
- [Product Sense](docs/PRODUCT_SENSE.md)
- [Design](docs/DESIGN.md)
- [Quality](docs/QUALITY_SCORE.md)
- [Plans](docs/PLANS.md)
- [DB Schema](docs/generated/db-schema.md)
- Design Docs: [docs/design-docs/](docs/design-docs/)
- Product Specs: [docs/product-specs/](docs/product-specs/)
- Exec Plans: [docs/exec-plans/](docs/exec-plans/)
