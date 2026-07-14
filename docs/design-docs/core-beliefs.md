# Core Architecture Beliefs

These are the foundational decisions that shape the codebase. Each one has a clear rationale and a known trade-off.

---

## 1. In-Process Runtime

The bot runs inside the Next.js server process via `instrumentation.ts`'s `register()` hook. There is no separate process, no message queue, no sidecar container.

**Why:** Deployment is a single container. No IPC, no inter-process coordination, no second service to monitor or restart. The instrumentation hook runs exactly once on server startup in both dev and production, making the lifecycle predictable.

**Trade-off:** Bots share the server's lifecycle. This is mitigated by per-bot control — `POST /api/bots/[id]/restart` calls `BotManager.restartBot(id)`, tearing down and re-initializing one bot's services without touching the HTTP server or the other bots.

---

## 2. Event-Driven Pipeline

Fill events flow through a typed `BotEventEmitter` (a thin wrapper around Node's `EventEmitter`) from WebSocket adapter through `OrderAggregator` to `CopyTradeService`. No service calls another service directly in the hot path.

**Why:** Each stage is decoupled. `OrderAggregatorService` can be tested by emitting fill events directly — no WebSocket mock needed. `CopyTradeService` can be tested by emitting aggregated fills — no aggregator mock needed. The aggregation layer exists as a distinct seam without coupling it to trade execution.

**Trade-off:** Event flows are less obvious to trace than direct call stacks. The `bot-event-emitter.ts` type definitions are the authoritative map of what events exist and what each carries.

---

## 3. Proportional Sizing

Position sizes are calculated as a ratio of balances, not fixed USD amounts:

```
size = (fillValue / copyBalance) * botBalance * multiplier
```

**Why:** The bot's exposure tracks the target wallet proportionally. As either account grows or shrinks, the relationship holds without manual adjustment. The `tradeMultiplier` (a per-bot column, hot-readable) lets the user amplify or dampen exposure without touching sizing logic.

**Trade-off:** If `copyBalance` is near zero, the formula produces unstable results. A margin check (`positionValue / maxLeverage < botBalance`) guards against placing orders the account cannot support.

---

## 4. Config Lives on Each Bot Row

Each bot is a row in the `bots` table holding its own config and encrypted private key. The system runs up to 5 bots; there is no global/singleton config. (Earlier versions used a single `BotConfig` row — replaced by the multi-bot `bots` table in migration `20260317000000_multi_bot`.)

**Why:** Running several copy targets at once requires per-bot isolation — separate keys, copy wallets, and kill switches. Each `BotRuntime` owns a `BotConfigService(prisma, botId)` scoped to one row. Hot config fields (`enableTrading`, `tradeMultiplier`, `debounceMs`, Discord settings) are applied via `reload()` and take effect without a restart.

**Cold config fields** (the private key, `copyWalletAddress`) require a restart because they are consumed once when services and the WebSocket subscription are initialized; `PUT /api/bots/[id]` triggers `BotManager.restartBot(id)` automatically for these.

---

## 5. globalThis Singleton

`BotManager` is stored on `globalThis` using the same pattern as `lib/prisma.ts` for `PrismaClient`. It owns the `Map<botId, BotRuntime>`.

**Why:** Next.js HMR in development re-evaluates modules on each hot reload. Without `globalThis`, a new `BotManager` (and a fresh set of `BotRuntime` instances) would start on every file change, accumulating WebSocket connections and timers. Storing the manager on `globalThis` ensures a single manager — and therefore one runtime per bot — per Node.js process regardless of how many times the module is re-imported.
