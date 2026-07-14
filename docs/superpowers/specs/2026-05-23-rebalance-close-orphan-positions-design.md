# Rebalance: close positions the copy wallet no longer holds

**Date:** 2026-05-23
**Status:** Approved

## Problem

When a rebalance runs, the bot should mirror the copy wallet. Today it does not
fully mirror: bot positions that the copy wallet no longer holds are left open.

Two gaps exist in `src/api/position-rebalance.service.ts`:

1. `processPositions` iterates only over **copy wallet** positions. A bot
   position whose symbol is absent from the copy wallet is never inspected, so it
   stays open. (Example: bot holds PENGU, copy wallet does not — PENGU stays open.)
2. A bot position on the **opposite side** of the same symbol is returned as
   `"skipped"` and left open.

## Goals

- After a rebalance, the bot holds positions only in symbols the copy wallet
  holds, on the same side.
- Orphan positions (symbol absent from copy wallet) are fully closed.
- Side-mismatch positions are flipped: close the wrong side, then open the copy
  side at the proportional target size.
- Both manual and auto rebalance use this behavior (single shared code path).

## Non-Goals

- No change to sizing math, the rebalance threshold, or the live (per-fill)
  copy-trade flip logic.

## Design

### 1. New `"closed"` action

Add `"closed"` to the `RebalancePositionResult.action` union and a `closed`
counter to `RebalanceResult.summary`. Update `calculateSummary`.

### 2. Close orphan positions

In `processPositions`, after the existing copy-position loop:

- Build a `Set<string>` of copy-wallet symbols.
- Iterate `botPositions`; for each symbol not in the set, produce a close result.

Closing a symbol:

- `dryRun` → report `"closed"` without calling the adapter.
- Dust below `MIN_POSITION_SIZE` → report `"skipped"` ("Position size too small to
  close"); the exchange would reject it.
- Otherwise call `closePosition(symbol, botPosition.size, side === "long")` and
  report `"closed"` (or `"failed"` on error).

### 3. Flip side mismatches

Replace the side-mismatch `"skipped"` branch in `processPosition` with a flip:

1. Fully close the wrong-side bot position (`closePosition`).
2. Open the copy side at the proportional target size, reusing the existing
   `handleMissingPosition` path (margin validation + open).

This case yields **two** result rows — a `"closed"` and an `"opened"`. Therefore
`processPosition` returns `RebalancePositionResult[]` and `processPositions`
flattens the results.

Margin for the re-open is validated against the **pre-close** bot balance
snapshot. Closing frees margin, so this is conservative and matches the existing
live copy-trade flip behavior.

### 4. Notification + metrics

- `sendRebalanceNotification` includes `closed` in the summary block and in the
  "any action happened" guard.

## Affected files

- `src/api/position-rebalance.service.ts` — core changes.
- `src/api/__tests__/position-rebalance.service.spec.ts` — new coverage.

## Testing

- Orphan position (symbol absent from copy wallet) is fully closed.
- Dust orphan below `MIN_POSITION_SIZE` is skipped.
- Side mismatch closes the wrong side and re-opens the copy side (two rows).
- `dryRun` reports both close and flip without calling the adapter.
- A normally matched position within threshold is unaffected (still skipped).
- `summary.closed` counts correctly.
