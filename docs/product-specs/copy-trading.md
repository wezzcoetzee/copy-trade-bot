# Copy Trading Flow

## Actors

- **Target wallet** (copy wallet) — the wallet being monitored
- **Bot wallet** — the wallet executing mirrored trades
- **Hyperliquid exchange** — the execution venue for both wallets

## Trigger

The target wallet executes a trade on Hyperliquid.

## Flow

1. Hyperliquid WebSocket delivers a `UserFillsWsEvent` to `HyperliquidWebsocketAdapter`.
2. The adapter parses each fill: `coin` to symbol, `B`/`A` to buy/sell, string fields to numbers.
3. Snapshot fills (delivered as initial subscription state on connect) are discarded.
4. `OrderAggregatorService` receives the fill, buffers it by `symbol + side`, and starts a debounce timer.
5. On timer expiry, the aggregated fill is emitted with the current mid price fetched from the exchange.
6. `CopyTradeService` classifies the trade:
   - **Opening** — increases an existing position or opens a new one
   - **Closing** — decreases an existing position
   - **Flipping** — reverses direction; detected when the fill size is greater than 95% (`FLIP_RATIO_THRESHOLD`) of the current position size
7. **For opens:** calculate proportional size using `(fillValue / copyBalance) * botBalance * multiplier`. Validate that `positionValue / maxLeverage < botBalance`. Pass to `TradeExecutor`.
8. **For closes:** calculate the close ratio from the fill size relative to the copy wallet's position. Apply that ratio to the bot's current position size to determine how much to close.
9. **For flips:** close the entire bot position. The bot does not re-open in the opposite direction — the flip is treated as a full close. If the target wallet opens a new position in the opposite direction, that will arrive as a separate fill and be treated as a fresh open.
10. `TradeExecutor` sets leverage, places a market order, persists a `Trade` record to Postgres, and sends a Discord notification.

## Skip Conditions

A trade is skipped (logged, not executed) when any of the following are true:

| Condition | Constant |
|-----------|----------|
| Proportional size is below minimum | `MIN_POSITION_SIZE = 0.0001` |
| Required margin exceeds bot balance | `positionValue / maxLeverage >= botBalance` |
| Trading is disabled in config | `enableTrading = false` |
| Close operation has no corresponding bot position | — |
