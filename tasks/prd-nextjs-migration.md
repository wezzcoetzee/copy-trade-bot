# PRD: NestJS to Next.js Migration with Dashboard UI

## Introduction

The copy trading bot is currently a headless NestJS application controlled entirely via `.env` files and CLI. This migration converts it to a Next.js application with a full dashboard UI, Postgres database for trade history and configuration, and on-demand PnL tracking. The goal is a single deployable application where users can monitor, configure, and control their copy trading bot through a browser.

## Goals

- Replace NestJS runtime with a custom Next.js server that runs both the web UI and the bot process
- Store bot configuration in Postgres (via Prisma) so settings can be changed from the UI without restarting
- Record every executed trade in the database for history and PnL analysis
- Provide a full dashboard: live positions, balance, trade history, PnL charts, copy wallet comparison, notifications log, and manual controls
- Keep all existing business logic (adapters, aggregator, copy-trade, position utils) with minimal changes

## User Stories

### US-001: Set up Prisma schema and local Postgres
**Description:** As a developer, I need the database schema and local Postgres running so all subsequent features can persist data.

**Acceptance Criteria:**
- [x] `docker-compose.yml` updated with a Postgres service
- [x] `prisma/schema.prisma` created with `BotConfig`, `Trade`, and `Notification` models
- [x] `lib/prisma.ts` exports a PrismaClient singleton
- [x] `.env` updated with `DATABASE_URL`
- [x] `bunx prisma migrate dev --name init` runs successfully
- [x] `@prisma/adapter-libsql` removed from dependencies
- [x] Typecheck passes

### US-002: Create BotRuntime singleton and refactor services off NestJS
**Description:** As a developer, I need a plain-TypeScript service container that replaces NestJS DI, so the bot can run inside a custom Next.js server.

**Acceptance Criteria:**
- [x] `src/bot/bot-runtime.ts` created with `getInstance()`, `start()`, `stop()`, `restart()` methods
- [x] `src/bot/bot-config.service.ts` reads config from DB (BotConfig table) and secrets from `process.env`
- [x] `src/bot/bot-event-emitter.ts` wraps Node.js `EventEmitter` with typed events
- [x] `src/bot/logger.ts` provides a simple `createLogger(context)` function replacing NestJS `Logger`
- [x] All NestJS decorators (`@Injectable`, `@Inject`, `@OnEvent`, `OnModuleInit`, `OnModuleDestroy`) removed from services
- [x] `ConfigService` replaced with `BotConfigService` or direct config values in constructors
- [x] `EventEmitter2` replaced with `BotEventEmitter` and manual `.on()` listener registration
- [x] Event wiring (fill -> aggregator -> copy-trade) done in `BotRuntime.start()`
- [x] `trade.constants.ts` helper functions simplified to accept raw values instead of `ConfigService`
- [x] Typecheck passes

### US-003: Persist trades to database
**Description:** As a user, I want every trade the bot executes stored in the database so I can view history and analyze PnL.

**Acceptance Criteria:**
- [x] `TradeExecutorService.executeOpen()` writes a `Trade` record after successful order
- [x] `TradeExecutorService.executeClose()` writes a `Trade` record with PnL after successful order
- [x] Trade record includes: symbol, side, size, price, action (open/close), pnl, leverage, orderId, botBalance
- [x] Typecheck passes

### US-004: Persist notifications to database
**Description:** As a user, I want a log of all bot notifications (trade alerts, errors, rebalance results) viewable in the UI.

**Acceptance Criteria:**
- [x] `NotificationService` writes a `Notification` record for every message sent
- [x] Notification record includes: type (trade/error/info/rebalance), message text, timestamp
- [x] Discord sending still works alongside DB writes (not replaced)
- [x] Typecheck passes

### US-005: Create custom Next.js server
**Description:** As a developer, I need a custom `server.ts` that boots both Next.js and the BotRuntime in a single process.

**Acceptance Criteria:**
- [x] `server.ts` at project root creates HTTP server with `next()` request handler
- [x] `BotRuntime.start()` called before server starts listening
- [x] Graceful shutdown on SIGTERM disconnects WebSocket and stops bot
- [x] `package.json` scripts updated: `dev` uses `server.ts` with watch mode, `start` runs production server
- [x] `getBotRuntime()` export available for Next.js API routes
- [x] `next.config.ts` updated with `serverExternalPackages` for native dependencies
- [x] Typecheck passes

### US-006: Create API routes
**Description:** As a developer, I need Next.js API routes that expose bot data and controls for the UI.

**Acceptance Criteria:**
- [x] `GET /api/balance` returns bot wallet balance
- [x] `GET /api/positions` returns open positions with on-demand unrealized PnL (fetches current prices)
- [x] `GET /api/positions/copy` returns copy wallet positions for comparison
- [x] `GET /api/trades` returns paginated trade history from DB (supports `?page`, `?limit`, `?symbol`, `?side`, `?action`, `?from`, `?to` filters)
- [x] `GET /api/config` returns current bot configuration
- [x] `PUT /api/config` updates bot configuration, triggers restart for platform/wallet changes
- [x] `POST /api/close-all` closes all positions with confirmation
- [x] `POST /api/rebalance` rebalances positions (supports `?dryRun=true`)
- [x] `GET /api/bot/status` returns bot running state
- [x] `POST /api/bot/restart` restarts the bot runtime
- [x] `GET /api/notifications` returns paginated notifications from DB
- [x] Typecheck passes

### US-007: Build app layout with sidebar navigation
**Description:** As a user, I want a sidebar navigation to move between dashboard pages.

**Acceptance Criteria:**
- [x] Root `app/layout.tsx` has a sidebar with links: Dashboard, Trade History, Settings, Notifications
- [x] Sidebar uses ShadCN `Sidebar` component
- [x] Header bar shows bot status badge (running/stopped) and bot wallet address
- [x] Layout is responsive
- [x] Typecheck passes
- [ ] Verify in browser using dev server

### US-008: Build dashboard page
**Description:** As a user, I want a dashboard showing my positions, balance, and PnL at a glance.

**Acceptance Criteria:**
- [x] Top row: Balance card, Total Realized PnL card, Open Positions count card, Today's Trades count card (ShadCN `Card`)
- [x] Positions table: Symbol, Side (colored badge), Size, Entry Price, Current Price, Unrealized PnL, Leverage
- [x] Each position row has a "Close" button with `AlertDialog` confirmation
- [x] Copy wallet comparison section: side-by-side table of copy vs bot positions with size ratio and drift %
- [x] "Close All" button in positions header with `AlertDialog` confirmation
- [x] "Rebalance" button shows dry-run preview in `Dialog`, then confirms
- [x] Dashboard auto-refreshes every 10 seconds
- [x] Typecheck passes
- [ ] Verify in browser using dev server

### US-009: Build trade history page
**Description:** As a user, I want to browse all past trades with filters and see per-symbol PnL over time.

**Acceptance Criteria:**
- [x] Filter row: Date range picker, Symbol select, Side select, Action select (open/close)
- [x] Trade table with pagination: Date/Time, Symbol, Side (badge), Action, Size, Price, PnL (colored), Bot Balance
- [x] Per-symbol cumulative PnL chart using ShadCN Chart (Recharts)
- [x] Pagination with ShadCN `Pagination` component
- [x] Typecheck passes
- [ ] Verify in browser using dev server

### US-010: Build settings page
**Description:** As a user, I want to configure the bot from the UI without editing `.env` files.

**Acceptance Criteria:**
- [x] Form with ShadCN `Form` (react-hook-form + zod validation) for all DB-stored config fields
- [x] Platform selects: Copy Platform, Trade Platform (HYPERLIQUID / GRVT)
- [x] Wallet inputs: Copy Wallet Address, Bot Wallet Address
- [x] GRVT section (conditionally shown): Environment select, Sub Account ID, Trading Account ID
- [x] Trading config: Enable Trading switch, Trade Multiplier input, Debounce input
- [x] "Save" button with success/error toast via Sonner
- [x] "Restart Bot" button with `AlertDialog` confirmation
- [x] Typecheck passes
- [ ] Verify in browser using dev server

### US-011: Build notifications page
**Description:** As a user, I want to view a log of all bot notifications.

**Acceptance Criteria:**
- [x] Notification list: timestamp, type (colored badge), message
- [x] Most recent first, paginated
- [x] "Clear All" button to delete notification records
- [x] Typecheck passes
- [ ] Verify in browser using dev server

### US-012: Clean up NestJS artifacts
**Description:** As a developer, I need to remove all NestJS files and dependencies that are no longer used.

**Acceptance Criteria:**
- [x] Deleted: all `*.module.ts` files, `src/main.ts`, `src/app.module.ts`, `src/api/api.controller.ts`, `src/api/dto/api.dto.ts`, `src/trading/websocket-initializer.service.ts`, `src/hyperliquid/` directory
- [x] NestJS packages removed from `package.json`: `@nestjs/common`, `@nestjs/core`, `@nestjs/config`, `@nestjs/event-emitter`, `@nestjs/platform-express`, `@nestjs/swagger`, `@nestjs/testing`, `reflect-metadata`, `rxjs`
- [x] `nest-cli.json` and `tsconfig.build.json` deleted (if they exist)
- [x] No remaining imports from `@nestjs/*` in any source file
- [x] Typecheck passes

## Functional Requirements

- FR-1: The bot runtime (WebSocket listener, order aggregator, copy-trade pipeline) runs in the same process as Next.js via a custom server
- FR-2: `BotConfig` table stores all non-secret configuration as a singleton row. Secrets remain in `.env`
- FR-3: Every executed trade is persisted to the `Trade` table with symbol, side, size, price, action, pnl, leverage, orderId, and botBalance
- FR-4: Every notification is also persisted to the `Notification` table
- FR-5: Unrealized PnL is calculated on-demand by fetching current market prices when the dashboard loads
- FR-6: Config changes to `tradeMultiplier`, `debounceMs`, `enableTrading` take effect immediately (hot reload). Changes to `copyWalletAddress`, `botWalletAddress` trigger a full bot restart
- FR-7: The UI auto-refreshes dashboard data every 10 seconds
- FR-8: All existing business logic (position detection, trade sizing, margin validation, order aggregation, symbol mapping) is preserved without behavioral changes
- FR-9: The `close-all` and `rebalance` actions require user confirmation via dialog before executing

## Non-Goals

- No user authentication or multi-user support
- No real-time WebSocket price streaming to the UI (on-demand only)
- No copy wallet trade recording (bot trades only)
- No mobile-specific responsive design (desktop-first)
- No automated testing migration (existing tests will break during refactor and be updated separately)
- No encryption layer for database-stored config values

## Design Considerations

### Prisma Schema

```prisma
model BotConfig {
  id                   String   @id @default("singleton")
  copyWalletAddress    String   @default("") @map("copy_wallet_address")
  botWalletAddress     String   @default("") @map("bot_wallet_address")
  tradeMultiplier      Float    @default(1) @map("trade_multiplier")
  debounceMs           Int      @default(5000) @map("debounce_ms")
  enableTrading        Boolean  @default(true) @map("enable_trading")
  port                 Int      @default(3000)
  grvtEnv              String   @default("testnet") @map("grvt_env")
  grvtSubAccountId     String   @default("") @map("grvt_sub_account_id")
  grvtTradingAccountId String   @default("") @map("grvt_trading_account_id")
  updatedAt            DateTime @updatedAt @map("updated_at")

  @@map("bot_config")
}

model Trade {
  id         String   @id @default(cuid())
  symbol     String
  side       String
  size       Float
  price      Float
  action     String
  pnl        Float?
  leverage   Int?
  orderId    String?  @map("order_id")
  botBalance Float?   @map("bot_balance")
  createdAt  DateTime @default(now()) @map("created_at")

  @@index([createdAt])
  @@index([symbol])
  @@map("trades")
}

model Notification {
  id        String   @id @default(cuid())
  type      String
  message   String
  createdAt DateTime @default(now()) @map("created_at")

  @@index([createdAt])
  @@map("notifications")
}
```

### Config Split: What stays in .env vs moves to DB

**Stays in .env** (secrets/infrastructure):
- `DATABASE_URL`
- `HL_PRIVATE_KEY`, `HL_WALLET_ADDRESS`
- `GRVT_API_KEY`, `GRVT_PRIVATE_KEY`

**Moves to DB** (runtime configuration):
- `COPY_WALLET_ADDRESS`, `BOT_WALLET_ADDRESS`
- `TRADE_MULTIPLIER`, `DEBOUNCE_MS`, `ENABLE_TRADING`
- `GRVT_ENV`, `GRVT_SUB_ACCOUNT_ID`, `GRVT_TRADING_ACCOUNT_ID`
- `PORT`

### ShadCN Components Needed

`card`, `table`, `badge`, `button`, `input`, `select`, `switch`, `form`, `dialog`, `alert-dialog`, `scroll-area`, `pagination`, `sidebar`, `separator`, `chart`, `sonner`, `collapsible`

### Existing Utilities to Reuse (no changes needed)

| File | Contains |
|------|----------|
| `src/copy-trade/position.utils.ts` | `isOpeningPosition`, `isClosingPosition`, `isFlippingPosition` |
| `src/copy-trade/margin-validation.utils.ts` | `validateMargin` |
| `src/copy-trade/pnl-calculation.utils.ts` | `calculatePnl` |
| `src/copy-trade/trade-sizing.utils.ts` | `calculateProportionalSize` |
| `src/trading/symbol-mapper.ts` | `toNormalizedSymbol`, `toPlatformSymbol` |
| `src/common/error-handler.ts` | Error formatting |

## Technical Considerations

- **Custom server**: Next.js 16 supports custom servers via `next()` programmatic API. The bot's long-lived WebSocket connections and event loop run alongside the HTTP handler
- **Module singleton**: `BotRuntime` uses a module-level singleton pattern. API routes import `getBotRuntime()` to access live service instances. This is safe because Next.js API routes run in the same process
- **Hot vs cold config**: Services read `enableTrading`, `tradeMultiplier`, `debounceMs` from config on each use (hot). Platform/wallet changes require `BotRuntime.restart()` to re-create adapters and reconnect WebSocket (cold)
- **Native dependencies**: `@nktkas/hyperliquid` and `@wezzcoetzee/grvt` may need listing in `next.config.ts` `serverExternalPackages` to avoid bundling issues
- **Existing branch state**: The `refactor/add_ui` branch already has Next.js 16.1.6, React 19, Prisma 7.3, ShadCN, and Tailwind 4 installed. NestJS deps are already removed from `package.json` but NestJS source files remain in `src/`

## Success Metrics

- Bot runs successfully in custom Next.js server with identical copy-trading behavior to the NestJS version
- All trades are persisted and visible in trade history with correct PnL
- Configuration changes from the UI take effect without server restart (for hot config) or with one-click restart (for cold config)
- Dashboard shows accurate live positions, balance, and on-demand unrealized PnL

## Open Questions

None — all resolved. DB seed from `.env` on first migration. Recharts (ShadCN Chart) for PnL charts.
