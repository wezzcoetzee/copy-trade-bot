# Position Rebalance

## Purpose

Over time, price movements cause the bot's position sizes to drift from their proportional targets. Rebalance realigns bot positions to match what they would be if the copy trades were executed at current prices with current balances.

## Trigger

User clicks "Rebalance" on the dashboard. The action is two-step: a dry-run preview is shown first, and the user must confirm before any orders are placed.

## Flow

1. Fetch both wallet balances and all open positions from Hyperliquid.
2. For each position held by the copy wallet, calculate the target bot size using the proportional formula: `(copyPositionSize / copyBalance) * botBalance * multiplier`.
3. Compare the target size against the bot's actual position size.
4. If the difference exceeds `REBALANCE_THRESHOLD_PERCENT` (5%): flag for adjustment.
5. Determine the adjustment type:
   - **Increase** — bot position is smaller than target; open additional size
   - **Decrease** — bot position is larger than target; close partial size
   - **Open** — bot has no position; open at target size
6. Each adjustment is validated for margin requirements and minimum order size before execution.
7. Results are summarized: adjusted count, skipped count, opened count, failed count.
8. A Discord notification is sent with the full results.

## Dry Run Mode

`POST /api/bots/[id]/rebalance?dryRun=true` runs all calculation and validation steps but skips order placement. The response structure is identical to a live run, allowing the UI to display a meaningful preview before the user confirms.

## API

Scoped to a single bot (`[id]`):

```
POST /api/bots/[id]/rebalance
POST /api/bots/[id]/rebalance?dryRun=true
```

Both endpoints return the same result shape. The `dryRun` field in the response indicates which mode was used.
