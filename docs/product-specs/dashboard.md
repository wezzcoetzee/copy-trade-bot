# Dashboard UI

## Overview

The dashboard (`app/dashboard/page.tsx`) is the primary monitoring interface. It provides a live view of account state and surfaces the main operational controls.

## Sections

### MetricsCards

All endpoints below are scoped to the active bot under `/api/bots/[id]` (selected via `useActiveBot()`). The dashboard renders one bot at a time.

A four-card grid at the top of the page:

| Card | Data Source |
|------|-------------|
| Wallet balance | `GET /api/bots/[id]/balance` |
| Total PnL | Derived from open positions |
| Open position count | `GET /api/bots/[id]/positions` |
| Today's trade count | `GET /api/bots/[id]/trades` |

### OpenPositionsCard

A table of the bot's current open positions. Columns: symbol, side, size, entry price, current price, unrealized PnL, leverage.

Actions available per row:
- **Close position** — sends a close order for that symbol

Actions at the table level:
- **Close all** — calls `POST /api/bots/[id]/close-all` to close every open position

### PositionComparisonCard

A side-by-side view of bot positions and copy wallet positions. Allows the user to visually assess alignment between the two wallets.

The **Rebalance** button in this card initiates the rebalance flow by triggering a dry-run request first.

### RebalanceDialog

A modal dialog that displays the dry-run rebalance preview. For each position flagged for adjustment, it shows: symbol, current size, target size, difference, and the proposed action (increase / decrease / open).

The **Confirm** button executes the rebalance by calling `POST /api/bots/[id]/rebalance`.

## Data Fetching

The `useMultiFetch` hook polls the following endpoints (for the active bot) every 10 seconds:

- `GET /api/bots/[id]/balance`
- `GET /api/bots/[id]/positions`
- `GET /api/bots/[id]/positions/copy`
- `GET /api/bots/[id]/trades`

All data displayed on the dashboard comes from these four endpoints. No WebSocket connection is made from the browser.

## User Interactions

| Action | API Call | Feedback |
|--------|----------|----------|
| Close individual position | `POST /api/bots/[id]/positions/close` (single symbol) | Toast notification |
| Close all positions | `POST /api/bots/[id]/close-all` | Toast notification |
| Preview rebalance | `POST /api/bots/[id]/rebalance?dryRun=true` | Opens RebalanceDialog |
| Confirm rebalance | `POST /api/bots/[id]/rebalance` | Toast notification, dialog closes |

All interactions use `fetch()` directly. Success and failure states surface as toast notifications.
