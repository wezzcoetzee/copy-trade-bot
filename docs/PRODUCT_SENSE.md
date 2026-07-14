# Product Sense

## What This Is

A personal copy trading bot for Hyperliquid perpetual futures. The bot watches a skilled trader's wallet (your "copy wallet") and replicates their trades proportionally on your own wallet (the "bot wallet"). You control one bot instance with one target trader and manage it through a web dashboard.

## Mental Model

The bot works as a pipeline from raw fills to executed trades.

**The Flow:**

1. Target trader opens a position on Hyperliquid (e.g., long 1 BTC-PERP at $50k)
2. Hyperliquid WebSocket delivers a fill event to the bot
3. OrderAggregator collects fills for the same symbol and side over a debounce window (default 5 seconds) to handle partial fills from large orders
4. After the debounce window, the aggregated fill triggers CopyTradeService
5. CopyTradeService calculates your bot's proportional position size based on the balance ratio:
   ```
   fillValue = originalTradeSize × price
   balanceRatio = fillValue / copyWalletBalance
   botPositionValue = balanceRatio × botWalletBalance × tradeMultiplier
   botPositionSize = botPositionValue / price
   ```
6. TradeExecutor performs margin validation, then opens the position via Hyperliquid API
7. Discord notification sent with trade details
8. Trade record persisted to Postgres (symbol, size, price, action, PnL, balance snapshot)
9. Dashboard polls every 10s to show live positions, unrealized PnL, and balance updates

**Example:**

- Copy wallet balance: $100k
- Copy trader opens: 1 BTC at $50k (0.5% of their balance)
- Bot wallet balance: $50k
- Trade multiplier: 1.0
- Bot opens: 0.5 BTC (0.5% of $50k = $250, ÷ $50k = 0.5 BTC)

If multiplier is 2.0, bot opens 1.0 BTC instead.

## User Flows

### Passive Monitoring

Bot runs continuously, listening for fills. Dashboard polls every 10 seconds showing:
- Current open positions with entry price and unrealized PnL
- Bot wallet balance and available margin
- Copy wallet positions and balance for reference
- Real-time trade history with fills and closures

No action required—the bot mirrors positions automatically.

### Emergency Close

One-click **Close All** from the dashboard. Closes every open position immediately at market price. Useful if you want to stop trading or reduce exposure quickly.

Individual positions can also be closed from the positions table.

### Rebalance

Aligns bot positions with the copy wallet's proportions. Useful after:
- Significant balance changes
- Long-running positions with skewed exposure
- Manual position adjustments on either wallet

Process:
1. Click **Rebalance**
2. Preview (dry run) shows proposed trades
3. Click confirm to execute
4. Bot closes positions that don't match the copy wallet's distribution, opens missing ones

### Config Changes

Hot-config updates take effect immediately:
- `tradeMultiplier` (e.g., 0.5 to trade half-size)
- `debounceMs` (default 5s, tune for partial fill aggregation)
- `enableTrading` (toggle to pause trading without stopping the bot)

Cold-config changes require a bot restart via the dashboard:
- `copyWalletAddress` (switching target traders)
- Wallet address changes

### Position Close

Individual positions can be closed from the positions table on the dashboard. Close ratio is proportional: if you close 50% of the position, 50% of bot's position closes too.

## Key Design Decisions

### Proportional Sizing, Not Fixed

The bot scales position size with your account balance. If your balance doubles, new positions are 2x larger. This prevents over-leverage when balance is low and underutilization when balance is high.

Formula: `(fillValue / copyBalance) × botBalance × multiplier`

### Debounce Aggregation

Large orders often fill in pieces over a few seconds. Without aggregation, the bot would open 5 separate positions. Instead:
- All fills for the same symbol and side within 5 seconds are combined
- The aggregated size is used for position sizing
- This reduces slippage, API calls, and notification spam

### Position Flip Detection

When the copy trader reverses direction (e.g., from long to short), the bot detects this and **closes the entire position** rather than trying to net it out. A flip is defined as >95% of the position being closed.

Why? Hyperliquid's mechanics make reversals cleaner as close→open than as netting. Also, flips are often directional trades that need fresh entry prices.

### Minimum Order Value ($10)

Orders below $10 USD are rejected by Hyperliquid. If aggregated fills drop below $10, the bot bumps them up to the minimum. A Discord alert is sent so you know this happened.

Example: 5 small fills aggregate to $8 worth of size → bot executes at $10 minimum instead.

### Startup Sync

On restart, the bot detects positions held by the copy wallet that the bot doesn't have. It opens them proportionally. This handles gaps from downtime or manual trading on either wallet.

### Margin Validation

Before opening any position, the bot validates it won't exceed margin requirements:
```
marginRequired = positionValue / maxLeverage
```

If margin is insufficient, the trade is skipped and a Discord alert is sent. No forced liquidations.

### Dashboard Polling

The dashboard polls every 10 seconds for positions, balance, and trade history rather than WebSocket push. This keeps the frontend simple and avoids state sync issues. Responsiveness is still good for user-initiated actions.

## Anti-Goals

**Not a social trading platform.** Single bot instance, single copy target. No multi-copy, no peer comparison, no leaderboards.

**Not multi-exchange.** Hyperliquid only. GRVT support was removed.

**Not a backtesting tool.** This is live trading only. Use external tools to backtest the target trader's strategy.

**No stop-loss or take-profit management.** The bot mirrors the copy wallet exactly—if they hold through a draw-down, so does the bot. This is a feature, not a limitation. You choose the trader based on their risk management.

**No position sizing limits beyond margin.** The bot will trade as large as margin allows. You control maximum size via the copy wallet (pick someone smaller) or the multiplier (set to 0.5 for half-size).

**No slippage protection or smart order routing.** Market orders at current mid-price. If the copy trader got 0.1% slippage, the bot will too.
