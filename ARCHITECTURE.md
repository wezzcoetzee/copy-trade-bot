# Architecture

A Next.js application that monitors a target wallet's perpetual futures trades via WebSocket and replicates them proportionally on a bot wallet. The web server and bot runtime run in the same process.

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Bun |
| Web framework | Next.js 16 (App Router) |
| UI | React 19, Tailwind CSS v4, ShadCN UI |
| Language | TypeScript 5 |
| Database | PostgreSQL, Prisma 7 (pg adapter) |
| Exchange SDK | @nktkas/hyperliquid |
| Wallet | viem (key derivation) |
| Metrics | prom-client (Prometheus) |
| Notifications | Discord Webhooks |
| Testing | Vitest |

---

## Runtime Model

The bot runs in-process with the Next.js server and supports **multiple bots** (up to 5). `instrumentation.ts` calls `BotManager.getInstance(prisma).startAll()` via the Next.js `register()` hook, which fires once on server startup in both dev and production (with retry/backoff while the database is still coming up).

`BotManager` is a singleton stored on `globalThis` (so it survives HMR reloads in development) and holds a `Map<botId, BotRuntime>`. `startAll()` launches every `Bot` row where `enabled = true`; each gets its own `BotRuntime` with an isolated service stack, WebSocket connection, and decrypted key.

```
instrumentation.ts  register()
  └── BotManager.getInstance(prisma).startAll()        // singleton, Map<botId, BotRuntime>
        └── for each enabled Bot → BotManager.startBot(id)
              └── new BotRuntime(prisma, bot).start()
                    ├── decrypt(bot.encryptedPrivateKey)  via ENCRYPTION_KEY → derive bot wallet
                    ├── BotConfigService(prisma, botId)  per-bot config, hot reload
                    ├── BotEventEmitter        typed event bus (Fill, AggregatedFill)
                    ├── HyperliquidTradingAdapter   order execution, positions, balances
                    ├── HyperliquidWebsocketAdapter  userFills subscription, auto-reconnect
                    ├── OrderAggregatorService  debounces fills per symbol/side
                    ├── CopyTradeService        sizing, validation, trade routing
                    ├── TradeExecutorService    executes orders, persists trades, sends notifications
                    ├── WalletBalanceService    cached balance fetching for both wallets
                    ├── PositionSyncService     opens missing positions on startup
                    ├── NotificationService     formats and sends notifications (Discord), persists to DB
                    ├── PositionCloseService    closes individual or all positions
                    ├── PositionRebalanceService  adjusts bot positions to match copy wallet proportionally
                    └── Auto-rebalance timer    runs PositionRebalanceService every 3 hours
```

`BotManager` exposes per-bot lifecycle methods — `startBot(id)`, `stopBot(id)`, `restartBot(id)`, and `stopAll()` (used on graceful shutdown). Each `BotRuntime` has its own `start()` / `stop()`; `stop()` disconnects the WebSocket, flushes and clears aggregation timers, and removes all event listeners. Orders within a single bot are serialized through a per-runtime `AsyncMutex`.

---

## Event Flow

```
Hyperliquid WebSocket (userFills)
  └── HyperliquidWebsocketAdapter.handleFillEvent()
        └── BotEventEmitter.emitFill(fill)
              └── OrderAggregatorService.handleFill(fill)
                    │  debounce timer (configurable ms)
                    │  conflict detection (opposite side, same symbol → flush immediately)
                    └── BotEventEmitter.emitAggregatedFill(aggregatedFill)
                          └── CopyTradeService.handleAggregatedFill(fill)
                                │  classify: open / close / flip
                                │  calculate proportional size
                                │  validate margin
                                └── TradeExecutorService
                                      ├── HyperliquidTradingAdapter (order)
                                      ├── Prisma (Trade record)
                                      └── NotificationService (Discord)
```

Snapshot fills (delivered by the exchange on initial WebSocket connection) are discarded by `OrderAggregatorService` and never forwarded.

---

## Service Responsibilities

### BotManager

A `globalThis` singleton holding a `Map<botId, BotRuntime>`. Resolves the set of bots to run by querying `Bot` rows (`enabled = true`) and owns their lifecycle: `startBot`, `stopBot`, `restartBot`, `startAll`, `stopAll`. API routes reach a live bot via `getBotManager().getRuntime(id)` to read derived state (e.g. bot wallet address, running status) and to trigger restarts after config changes.

### BotConfigService

Constructed **per bot** (`new BotConfigService(prisma, botId)`). Loads that bot's row, decrypts its `encryptedPrivateKey` with the `ENCRYPTION_KEY` env var (`src/lib/encryption.ts`), and derives the bot wallet address via viem. The decrypted key is held only in the running `BotRuntime`.

Hot config fields (`enableTrading`, `tradeMultiplier`, `debounceMs`, `discordWebhookUrl`, `enableDiscord`) are applied by `reload()` after a `PUT /api/bots/[id]` — no restart needed.

Cold fields (`copyWalletAddress`, the private key) require a restart because they change the WebSocket subscription or signing key; `PUT /api/bots/[id]` detects these and calls `BotManager.restartBot(id)` automatically when the bot is running.

### HyperliquidWebsocketAdapter

Subscribes to `userFills` events for the configured copy wallet using the `@nktkas/hyperliquid` SDK. On connection failure it uses exponential backoff (`BASE_RECONNECT_DELAY_MS` = 1s, `MAX_RECONNECT_DELAY_MS` = 60s, formula: `base * 2^(attempts-1)` capped at max) and retries indefinitely. Updates `websocket_connected` and `websocket_reconnections_total` metrics.

### OrderAggregatorService

Rapid fills on the same symbol and side (e.g., a large order split into many partial fills) are combined into a single `AggregatedFill` before being forwarded. The timer resets with each new fill. When a fill arrives for the same symbol but the opposite side, the pending aggregation is flushed immediately before the new one begins.

If the aggregated notional value is below `MIN_ORDER_VALUE_USD` ($10), the size is adjusted upward to meet the minimum and the fill is flagged `wasMinimumAdjusted`. A notification is sent when this adjustment occurs.

### CopyTradeService

Receives `AggregatedFill` events and classifies each as one of three actions:

- **Open** — `startPosition` was zero, or the fill increases the absolute position size
- **Close** — the fill decreases the absolute position size
- **Flip** — the fill crosses zero and the fill ratio exceeds `FLIP_RATIO_THRESHOLD` (0.95)

For opens, proportional size is calculated using the wallet balance ratio formula (see [Trade Sizing](#trade-sizing)). For closes, the close ratio from the copy wallet is applied to the bot's current position size. For flips, the bot's entire position is closed; the new direction is not opened automatically.

### TradeExecutorService

Executes the order via `HyperliquidTradingAdapter`, then persists a `Trade` record to the database and sends a notification (Discord). Tracks `trades_executed_total`, `trades_skipped_total`, `order_errors_total`, and `trade_execution_duration_seconds` metrics.

### PositionSyncService

On startup (`CopyTradeService.initialize()`), fetches positions from both wallets in parallel. Any position held by the copy wallet but absent from the bot wallet is opened proportionally. This ensures the bot stays in sync after a restart.

### PositionRebalanceService

Compares copy wallet positions to bot positions. For each symbol where the size deviation exceeds `REBALANCE_THRESHOLD_PERCENT` (5%), it submits an order to bring the bot in line. Supports a `dryRun` mode that returns the planned adjustments without executing them.

---

## Trade Sizing

Proportional size is calculated as:

```
ratio             = fillValue / copyBalance
proportionalValue = ratio * botBalance
proportionalSize  = (proportionalValue / currentPrice) * tradeMultiplier
```

`tradeMultiplier` defaults to 1.0. Setting it above 1.0 applies leverage relative to the copy wallet's position sizing.

Before submitting an open order, margin is validated:

```
marginRequired = proportionalValue / maxLeverage
```

If `marginRequired > botBalance`, the trade is skipped and an error notification is sent.

---

## Config Architecture

Every field below is a column on the bot's own `bots` row. The private key is stored encrypted; everything else is plaintext config.

| Field | Storage | Hot reload |
|---|---|---|
| `copyWalletAddress` | DB (`bots`) | No — restarts the bot (WebSocket subscription) |
| `encryptedPrivateKey` | DB (`bots`), AES-256-GCM | No — restarts the bot (signing key) |
| `tradeMultiplier` | DB (`bots`) | Yes |
| `debounceMs` | DB (`bots`) | Yes |
| `enableTrading` | DB (`bots`) | Yes |
| `discordWebhookUrl` | DB (`bots`) | Yes |
| `enableDiscord` | DB (`bots`) | Yes |
| `enabled` | DB (`bots`) | No — controls whether the bot is started at all |
| `ENCRYPTION_KEY` | Env only | No — decrypts every bot's stored key |

---

## Database

PostgreSQL accessed via Prisma 7 with the `pg` adapter. Three models — see [docs/generated/db-schema.md](docs/generated/db-schema.md) for the full column-level reference.

**Bot** — one row per copy-trading bot (max 5). Holds the encrypted private key, the copy-wallet target, and all per-bot settings. Parent of `Trade` and `Notification`.

**Trade** — record of every executed order, scoped to a bot via `botId`. Fields: `symbol`, `side`, `size`, `price`, `action`, `pnl`, `leverage`, `orderId`, `botBalance`. Indexed on `botId`, `createdAt`, `symbol`, and `(botId, createdAt DESC)`.

**Notification** — record of every notification sent (Discord), scoped to a bot via `botId`. Fields: `type`, `message`. Indexed on `botId` and `createdAt`.

---

## API Routes

Most routes are scoped to a single bot under `/api/bots/[id]`. A handful are global.

**Bot management**

| Method | Path | Description |
|---|---|---|
| GET | `/api/bots` | List all bots with running status |
| POST | `/api/bots` | Create a bot (encrypts key, auto-starts if enabled; max 5) |
| GET | `/api/bots/[id]` | Read a bot's config + derived wallet/running state |
| PUT | `/api/bots/[id]` | Update config (auto-restarts if key/copy wallet changed) |
| DELETE | `/api/bots/[id]` | Stop and delete a bot and its trades/notifications |
| GET | `/api/bots/[id]/status` | Bot running state |
| POST | `/api/bots/[id]/start` | Start the bot |
| POST | `/api/bots/[id]/stop` | Stop the bot |
| POST | `/api/bots/[id]/restart` | Restart the bot runtime |

**Per-bot trading & data**

| Method | Path | Description |
|---|---|---|
| GET | `/api/bots/[id]/balance` | Bot wallet account balance |
| GET | `/api/bots/[id]/balance/copy` | Copy wallet balance |
| GET | `/api/bots/[id]/positions` | Bot open positions with unrealized PnL |
| GET | `/api/bots/[id]/positions/copy` | Copy wallet open positions |
| POST | `/api/bots/[id]/positions/close` | Close a single position by symbol |
| POST | `/api/bots/[id]/close-all` | Emergency close all bot positions |
| POST | `/api/bots/[id]/rebalance` | Rebalance positions; supports `?dryRun=true` |
| GET | `/api/bots/[id]/trades` | Paginated trade history (filterable by symbol, action, date) |
| GET | `/api/bots/[id]/trades/stats` | Aggregated trade statistics |
| GET, DELETE | `/api/bots/[id]/notifications` | Read / clear the notification log |
| POST | `/api/bots/[id]/notifications/test` | Send a test notification |

**Global**

| Method | Path | Description |
|---|---|---|
| GET | `/api/metrics` | Prometheus metrics (text/plain), all bots |
| GET | `/api/health` | Health check |
| GET | `/api/docs` | OpenAPI spec |

---

## Metrics

All metrics are registered on a single `metricsRegistry` instance. Default Node.js process metrics are also collected.

**Gauges**

| Name | Labels | Description |
|---|---|---|
| `bot_runtime_up` | `bot_id` | 1 when a given bot is running, 0 when stopped |
| `copy_trade_bot_websocket_connected` | `wallet` | 1 when WebSocket is connected |
| `wallet_balance_usd` | `wallet` | Current balance in USD |

**Counters**

| Name | Labels | Description |
|---|---|---|
| `websocket_reconnections_total` | — | WebSocket reconnection attempts |
| `websocket_rate_limits_total` | — | WebSocket rate-limit responses encountered |
| `fills_received_total` | `symbol` | Raw fill events from WebSocket |
| `fills_aggregated_total` | `symbol` | Aggregated fills emitted |
| `aggregation_conflicts_total` | `symbol` | Conflicting orders that triggered an early flush |
| `trades_executed_total` | `action`, `symbol` | Successfully executed trades |
| `trades_skipped_total` | `reason` | Trades skipped (size too small, insufficient margin, no position) |
| `order_errors_total` | `symbol` | Exchange order errors |
| `close_all_triggered_total` | — | Emergency close-all triggers |
| `rebalance_triggered_total` | `dry_run`, `trigger` | Rebalance triggers (`trigger` = manual / auto) |
| `discord_notifications_total` | `type` | Discord messages sent |
| `discord_errors_total` | — | Discord webhook errors |

**Histograms**

| Name | Labels | Buckets (s) | Description |
|---|---|---|---|
| `trade_execution_duration_seconds` | `action` | 0.1, 0.25, 0.5, 1, 2.5, 5, 10 | End-to-end order execution time |

---

## Directory Structure

```
app/                        Next.js App Router
  api/                      REST endpoints
  dashboard/                Main dashboard page
  trades/                   Trade history with PnL chart
  settings/                 Config pages (trading, wallet, notifications)
  notifications/            Notification log
  docs/                     Swagger UI
src/
  bot/                      Runtime infrastructure
    bot-manager.ts          Singleton, owns Map<botId, BotRuntime> lifecycle
    bot-runtime.ts          Per-bot service container, wires all services
    bot-config.service.ts   Per-bot config load + key decryption
    bot-event-emitter.ts    Typed EventEmitter
    logger.ts               Console logger factory
  copy-trade/               Core copy trading logic
    copy-trade.service.ts   Fill classification and trade routing
    order-aggregator.service.ts  Fill debouncing and conflict resolution
    trade-executor.service.ts    Order execution, DB persistence
    position-sync.service.ts     Startup position sync
    position.utils.ts            Open/close/flip classification
    trade-sizing.utils.ts        Proportional size calculation
    margin-validation.utils.ts   Margin sufficiency check
    wallet-balance.service.ts    Cached balance fetching
    trade.constants.ts           MIN_POSITION_SIZE, MIN_ORDER_VALUE_USD, DEFAULT_DEBOUNCE_MS
  trading/                  Exchange adapters
    adapters/
      hyperliquid-trading.adapter.ts   Order execution, positions, balances
      hyperliquid-websocket.adapter.ts  userFills subscription, auto-reconnect
    types.ts                Fill, Position, Balance types
  notifications/
    notification.service.ts  Message formatting, send (Discord), DB persistence
  api/                      Business logic for manual operations
    position-close.service.ts
    position-rebalance.service.ts
  metrics/
    metrics.ts              Registry, all counters/gauges/histograms
  lib/
    encryption.ts           AES-256-GCM encrypt/decrypt for private keys
    schemas/                Zod schemas (bot create/update)
  common/                   Shared error handler, AsyncMutex
prisma/
  schema.prisma             Bot, Trade, Notification models
  seed.ts                   Reports bot count (bots are created via UI/API)
lib/
  prisma.ts                 PrismaClient singleton
components/                 ShadCN UI + app-specific components
hooks/                      Custom React hooks
```

---

## Key Constants

| Constant | Value | Description |
|---|---|---|
| `MIN_POSITION_SIZE` | 0.0001 | Minimum order size in base units |
| `MIN_ORDER_VALUE_USD` | 10 | Minimum notional value; orders below this are adjusted up |
| `DEFAULT_DEBOUNCE_MS` | 5000 | Default aggregation window in milliseconds |
| `FLIP_RATIO_THRESHOLD` | 0.95 | Fill ratio required to treat a direction change as a full flip |
| `REBALANCE_THRESHOLD_PERCENT` | 5 | Size deviation percent below which rebalance is skipped |
| `BASE_RECONNECT_DELAY_MS` | 1000 | WebSocket reconnect base delay (exponential backoff) |
| `MAX_RECONNECT_DELAY_MS` | 60000 | WebSocket reconnect max delay cap |
| `AUTO_REBALANCE_INTERVAL_MS` | 10800000 | Auto-rebalance interval (3 hours) |
