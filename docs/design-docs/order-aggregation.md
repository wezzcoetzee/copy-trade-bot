# Order Aggregation Design

## Problem

Hyperliquid fills arrive as individual events from the WebSocket. A single market order frequently produces multiple fills at different prices as it matches against the order book. Executing a copy trade for each fill would result in many small orders, unnecessary fees, and potential race conditions when fills from the same logical order arrive in rapid succession.

## Solution

`OrderAggregatorService` buffers fills by symbol and side using a debounce timer. The timer duration is controlled by the bot's `debounceMs` column (default: 5000ms, hot-configurable per bot). Each `BotRuntime` has its own aggregator instance.

## Flow

1. Fill arrives from the WebSocket adapter.
2. Check whether an aggregation already exists for the same `symbol + side` combination.
3. **If yes:** accumulate the size, update the weighted price, reset the debounce timer.
4. **If no:** check for a conflicting aggregation — same symbol, opposite side. If one exists, flush it immediately. Then create a new aggregation with a fresh timer.
5. On timer expiry: fetch the current mid price from the exchange, apply minimum order value adjustment if needed, emit `AggregatedFill`.

## Key Behaviors

### Conflict Flushing

If the target wallet buys a symbol and then sells it within the debounce window, the buy aggregation must execute before the sell is processed. Without this, the bot could end up applying a close to a position that does not yet exist.

When a conflicting aggregation is detected (same symbol, opposite side), the existing aggregation is flushed immediately — its timer is cancelled and the fill is emitted synchronously. The new aggregation then starts fresh.

This behavior is tracked by the `aggregation_conflicts_total` metric.

### Minimum Order Value Adjustment

Hyperliquid rejects orders with a notional value below $10. If an aggregated fill's value falls below `MIN_ORDER_VALUE_USD`, the service bumps the size up to meet the minimum. A Discord notification is sent when this adjustment occurs.

### Cache Key Format

```
{symbol}:{side}:{open|close}:{timestamp}
```

The timestamp component prevents key collisions when the same symbol and side trade in rapid succession across separate logical orders. Without it, a second order that arrives while the first is still in the debounce window would incorrectly merge into the first aggregation's timer rather than starting independently.

### Cleanup

`destroy()` cancels all active timers and clears the aggregation cache. This is called during bot shutdown to prevent timers from firing after the runtime has been torn down.
