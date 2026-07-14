# Reliability Guide

This document covers the copy trading bot's reliability mechanisms: how it recovers from failures, handles graceful shutdown, reconnects on connection loss, and observes itself through metrics.

## WebSocket Reconnection

The `HyperliquidWebsocketAdapter` maintains a persistent connection to monitor the copy wallet's trades. Connection failures are automatically recovered.

### Reconnection Flow

When the WebSocket connection fails:

1. **Metrics Update**: Sets `websocket_connected` gauge to 0 (per-wallet label).
2. **Reconnection Attempt**: Increments `websocket_reconnections_total` counter.
3. **Exponential Backoff**: Schedules reconnection with exponential backoff (`BASE_RECONNECT_DELAY_MS = 1000`, `MAX_RECONNECT_DELAY_MS = 60000`). Formula: `base * 2^(attempts-1)` capped at 60s.
4. **Retry Loop**: Calls `establishConnection()` again, resubscribing to fills. Backoff resets on successful connection.

On successful reconnection:
- Sets `websocket_connected` gauge to 1
- Logs subscription confirmation
- Resumes normal fill event processing

### Monitoring

The `websocket_connected` gauge indicates real-time connection status. Query metrics at `GET /api/metrics`:

```
websocket_connected{wallet="0xabcd1234"} 1
websocket_reconnections_total 3
```

A gauge value of 0 indicates the adapter is attempting reconnection. Rising `websocket_reconnections_total` suggests network instability or Hyperliquid service issues.

## Graceful Shutdown

The process handles `SIGTERM` and `SIGINT` signals (Ctrl+C) to ensure clean shutdown and data consistency.

### Signal Handling

Signal handling is enabled when `NEXT_MANUAL_SIG_HANDLE=true` in the environment.

**Shutdown Sequence**:

1. **BotRuntime.stop()**:
   - Calls `websocketService.disconnect()` to close the WebSocket subscription
   - Calls `orderAggregator.destroy()` to clear all pending timers (prevents orphaned aggregations)
   - Calls `emitter.removeAllListeners()` to remove all event bindings
   - Sets `botRunning` gauge to 0

2. **Prisma Disconnect**:
   - Calls `prisma.$disconnect()` to close the database connection pool
   - Ensures all pending database writes are flushed

3. **Exit**:
   - Calls `process.exit(0)` with code 0 (success)

### Emergency Stops

If the process receives `SIGKILL` (kill -9), graceful shutdown cannot run. The next startup will:
- Sync positions using `PositionSyncService` to detect drift
- Resume WebSocket monitoring
- Continue monitoring the copy wallet

## Startup Resilience

The bot startup process is resilient to transient database connection failures using exponential backoff retry logic.

### Retry Logic

Called from `instrumentation.ts` at Next.js startup:

**Parameters**:
- `MAX_RETRIES = 30`
- `INITIAL_DELAY_MS = 1000` (1 second)
- `MAX_DELAY_MS = 30000` (30 seconds)

**Detection**: Recognizes database errors by message patterns:
- `P1001` (Prisma error code)
- `Can't reach database server`
- `Connection refused`
- `ECONNREFUSED`

**Backoff Formula**: `delay = Math.min(INITIAL_DELAY_MS * 2^(attempt-1), MAX_DELAY_MS)`

**Example Timeline**:
- Attempt 1: Wait 1s
- Attempt 2: Wait 2s
- Attempt 3: Wait 4s
- Attempt 4: Wait 8s
- ...
- Attempt 16+: Wait 30s (capped)

### Non-Database Errors

Errors unrelated to database connectivity fail immediately:
- Missing configuration
- Invalid API keys
- Wallet address mismatches
- Environment variable errors

These require manual intervention and should not block indefinitely.

### Startup Complete

Once `BotRuntime.start()` succeeds:
- Config is loaded from the database
- Trading adapters are initialized
- Event bus is wired
- WebSocket connects to the copy wallet
- Position sync runs
- `botRunning` gauge is set to 1
- Service is ready to process fills

## Error Handling

All trade operations are wrapped in error handlers to prevent crashes and ensure notifications are sent.

### Trade Operation Errors

**CopyTradeService**:
- Wraps `handleAggregatedFill()` in try/catch
- Sends error context and exception via `notificationService.sendError()`
- Logs the error for debugging
- Continues processing next fills (does not crash)

**OrderAggregatorService**:
- Wraps aggregation execution in try/catch
- Calls `notificationService.sendError()` on failure
- Clears the order from cache regardless
- Does not propagate the error (prevents event loop disruption)

**TradeExecutorService**:
- Wraps trading service calls with execution timers
- Records failure metrics via `tradesSkipped.inc({ reason })`
- Writes trade record to database before returning
- Delegates error notification to caller

### Common Error Scenarios

| Scenario | Detection | Recovery |
|----------|-----------|----------|
| Order too small | Aggregated size < MIN_ORDER_VALUE_USD ($10) | Adjusted to minimum or skipped |
| Insufficient margin | `validateMargin()` returns false | Trade skipped, notification sent |
| Position sync fails | Exception in `syncMissingPositions()` | Error logged and notified, sync retried on next restart |
| Notification service unavailable | Discord API fails | Notification persisted to database, trade proceeds |
| Price feed stale | `getAllMidPrices()` fails | Error propagated to handler, retried on next fill |

### Error Formatting

The `ErrorHandler` class provides consistent error message extraction:

```typescript
ErrorHandler.extractMessage(error) // Returns string message
ErrorHandler.formatContext(context, error) // Returns "context: message"
```

All error notification functions (`notificationService.sendError()`, API responses) use this for consistency.

## Prometheus Metrics

All key system operations are instrumented for observability.

### Runtime Health

| Metric | Type | Labels | Purpose |
|--------|------|--------|---------|
| `bot_runtime_up` | Gauge | none | 1=running, 0=stopped |
| `websocket_connected` | Gauge | `wallet` | 1=connected, 0=disconnected (per wallet) |
| `websocket_reconnections_total` | Counter | none | Total reconnection attempts |

### Trade Flow

| Metric | Type | Labels | Purpose |
|--------|------|--------|---------|
| `fills_received_total` | Counter | `symbol` | Raw fill events from WebSocket |
| `fills_aggregated_total` | Counter | `symbol` | Aggregated fills emitted |
| `aggregation_conflicts_total` | Counter | `symbol` | Conflicting orders detected |
| `trades_executed_total` | Counter | `action, symbol` | Successful trades (open/close) |
| `trades_skipped_total` | Counter | `reason` | Skipped trades with reason label |

**Skip Reasons**: `size_too_small`, `insufficient_margin`, `trading_disabled`

### Execution Latency

| Metric | Type | Labels | Buckets |
|--------|------|--------|---------|
| `trade_execution_duration_seconds` | Histogram | `action` | [0.1, 0.25, 0.5, 1, 2.5, 5, 10] |

Tracks open and close trade latency. High latencies (>5s) may indicate API slowness or network issues.

### Exchange Errors

| Metric | Type | Labels | Purpose |
|--------|------|--------|---------|
| `order_errors_total` | Counter | `symbol` | Exchange-level order rejections |

Incremented when `tradingService.openPosition()` or `tradingService.closePosition()` fails.

### Notifications

| Metric | Type | Labels | Purpose |
|--------|------|--------|---------|
| `discord_notifications_total` | Counter | `type` | Discord notifications sent |
| `discord_errors_total` | Counter | none | Discord webhook failures |

### Operational Events

| Metric | Type | Labels | Purpose |
|--------|------|--------|---------|
| `close_all_triggered_total` | Counter | none | Emergency close-all calls |
| `rebalance_triggered_total` | Counter | `dry_run` | Rebalance calls (true/false) |

### Wallet Balance

| Metric | Type | Labels | Purpose |
|--------|------|--------|---------|
| `wallet_balance_usd` | Gauge | `wallet` | Current balance per wallet |

### Accessing Metrics

Metrics are exposed in Prometheus text format at `GET /api/metrics`:

```bash
curl http://localhost:3000/api/metrics
```

Prometheus can scrape this endpoint every 15-60 seconds:

```yaml
scrape_configs:
  - job_name: 'copy-trade-bot'
    static_configs:
      - targets: ['localhost:3000']
    metrics_path: '/api/metrics'
```

## Position Sync

On startup, `PositionSyncService` detects and replicates positions that exist in the copy wallet but not in the bot wallet. This prevents drift after restarts.

### Sync Trigger

Called from `CopyTradeService.initialize()` at bot startup:

```
BotRuntime.start()
  → CopyTradeService.initialize()
    → syncPositionsOnStartup()
      → PositionSyncService.syncMissingPositions()
```

### Sync Process

1. **Fetch Positions**: Retrieve both copy and bot wallet positions concurrently
2. **Find Missing**: Identify positions in copy wallet but not in bot wallet
3. **Iterate Missing**: For each position:
   - Look up current mid price
   - Calculate proportional size using trade multiplier and balance ratio
   - Validate margin requirements
   - Open position with same leverage as copy wallet
4. **Notify**: Send notification (Discord) with sync count and timing

### Margin Validation

Each synced position is validated before opening:

```typescript
const { isValid, marginRequired } = validateMargin(
  proportionalValue,
  maxLeverage,
  botBalance
);
```

If margin is insufficient, the position is skipped and logged.

### Recovery from Incomplete Sync

If sync fails (e.g., network error during sync):
- Error is caught and notified
- Positions opened before the error persist
- Remaining positions will be synced on next bot restart
- No duplicate orders are created (fills are idempotent)

## Order Aggregation Safety

`OrderAggregatorService` batches fills to reduce order count and slippage. Built-in safety mechanisms prevent stale state.

### Debounce Mechanism

Fills are buffered for a configurable duration before execution.

**Process**:
1. Fill arrives → Check if same symbol+side exists
2. If found → Add to existing order, reset timer
3. If not found → Create new aggregation with timer
4. Timer expires → Execute aggregated order with current price

**Configuration**: `debounceMs` from database config (typical 5000ms)

### Conflict Detection

If a conflicting order arrives (same symbol, opposite side), the pending aggregation is immediately flushed:

```typescript
private handleConflictingOrders(fill: Fill): void {
  const conflictingOrder = this.findConflictingOrder(fill.symbol, fill.side);
  if (conflictingOrder) {
    aggregationConflicts.inc({ symbol: fill.symbol });
    this.executeAggregatedOrder(conflictingKey); // Flush immediately
  }
}
```

This prevents stale data: if a position flips (long → short), the close order executes before the open order starts aggregating.

### Timer Cleanup

On `BotRuntime.stop()`, all pending timers are cleared:

```typescript
destroy(): void {
  for (const order of this.orderCache.values()) {
    if (order.timer) {
      clearTimeout(order.timer);
    }
  }
  this.orderCache.clear();
}
```

This prevents "zombie timers" that could execute after the bot stops.

### Order Size Adjustment

Aggregated orders are adjusted if they fall below the minimum USD value:

```typescript
const totalValue = order.totalSize * currentPrice;
if (totalValue < MIN_ORDER_VALUE_USD) {
  const adjustedSize = MIN_ORDER_VALUE_USD / currentPrice;
  // Notify user of adjustment and execute
}
```

The adjustment is logged and notified via Discord.

## Auto-Rebalance

`BotRuntime` schedules automatic position rebalancing every 3 hours (`AUTO_REBALANCE_INTERVAL_MS = 10800000`). This runs `PositionRebalanceService.rebalancePositions()` silently — notifications are only sent when adjustments are made.

The interval timer is cleared on `BotRuntime.stop()` and re-created on `start()`.

## Monitoring Checklist

Use these metrics to verify bot health:

| Check | Metric | Expected | Alert If |
|-------|--------|----------|----------|
| Bot running | `bot_runtime_up` | 1 | 0 for >1 min |
| WebSocket connected | `websocket_connected` | 1 | 0 for >5 min |
| Processing fills | `fills_received_total` increasing | Continuous | Flat for >10 min |
| Executing trades | `trades_executed_total` increasing | Per fill | Increases slower than fills |
| Margin issues | `trades_skipped_total{reason="insufficient_margin"}` | Low | Increasing trend |
| Exchange errors | `order_errors_total` | 0 | Any non-zero |
| Discord working | `discord_errors_total` flat | Not increasing | Increasing |
| Position sync | Check at startup | Completes in <1 min | Errors or timeouts |

## Health Check Endpoint

The bot provides a simple health check:

```bash
GET /api/health
```

Response (always 200):
```json
{ "status": "ok" }
```

This endpoint is not connected to bot runtime state. Use `bot_runtime_up` metric for actual availability checks.

## Recovery Workflow

When the bot encounters issues:

1. **Detection**: Metrics alert, Discord notification, or log aggregation detects problem
2. **Investigation**: Review logs and metrics to identify root cause
3. **Action**:
   - **Transient errors**: Bot auto-recovers (WebSocket reconnects, DB retries)
   - **Config errors**: Update environment variables or database config, restart bot
   - **Exchange issues**: Wait for exchange recovery, check public status page
   - **Wallet issues**: Verify wallet funding and permissions
4. **Restart**: Trigger via `POST /api/bots/[id]/restart` or process manager (systemd, docker)
5. **Verification**: Confirm metrics return to normal, position sync completes

## Limits and Trade-Offs

| Limit | Value | Reasoning |
|-------|-------|-----------|
| Max startup retries | 30 | Prevents infinite startup loops, allows ~15 min wait |
| Reconnection delay | 1s–60s (exponential backoff) | Balances responsiveness vs. API throttling |
| Order debounce | Configurable, typically 5s | Groups rapid fills without excessive latency |
| Min order value | $10 USD | Prevents exchange fees from exceeding profit |
| Min position size | 0.0001 | Below this, precision errors dominate |

## Troubleshooting

### WebSocket keeps reconnecting

**Check**:
1. Is the copy wallet address correct? (`GET /api/bots/[id]`)
2. Is Hyperliquid API operational? (Check status page)
3. Are there network issues? (Check `websocket_reconnections_total` rate)

**Action**:
- Check copy wallet address is valid Ethereum address
- Verify bot server has internet connectivity
- Increase reconnection backoff by checking the adapter code
- Restart the bot

### Trades not executing

**Check**:
1. Is `enableTrading` enabled? (`GET /api/bots/[id]`)
2. Is bot wallet funded? (`GET /api/bots/[id]/balance`)
3. Are fills being received? (Check `fills_received_total` metric)
4. Review recent `trades_skipped_total` reasons

**Action**:
- Enable trading in config
- Deposit funds to bot wallet
- Check Discord notifications for error messages
- Review logs for margin validation failures

### Position sync slow or fails

**Check**:
1. How many positions are syncing? (Discord notification)
2. Is bot wallet funded? (Affects margin validation)
3. Are positions valid sizes? (Very small positions may skip)

**Action**:
- Fund bot wallet if insufficient margin
- Check position sync logs for specific symbols that failed
- Retry via `POST /api/bots/[id]/restart`

### Memory leak or gradual slowdown

**Check**:
1. Monitor `bot_runtime_up` gauge over days
2. Check process memory usage via `ps` or monitoring tools
3. Review database connection pool (`prisma.maxConnections`)

**Action**:
- Restart bot via `POST /api/bots/[id]/restart`
- Check `instrumentation.ts` for potential event listener leaks
- Review `OrderAggregatorService.destroy()` to ensure timers are cleared
