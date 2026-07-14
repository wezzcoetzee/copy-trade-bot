# Rebalance Close Orphan Positions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When a rebalance runs, close any bot position the copy wallet no longer holds, and flip positions held on the opposite side.

**Architecture:** All changes are in `PositionRebalanceService`. `processPosition` returns an array of result rows (so a flip can yield both a `closed` and an `opened` row). After the copy-position loop, `processPositions` closes bot positions whose symbol is absent from the copy wallet. A new `"closed"` action and `closed` summary counter surface these.

**Tech Stack:** TypeScript, Vitest, Bun, decimal.js.

---

## File Structure

- Modify: `src/api/position-rebalance.service.ts` — add `"closed"` action, `closed` summary field, `closeFullPosition` + `flipPosition` helpers, `createClosedResult`, array-returning `processPosition`, orphan loop in `processPositions`, notification update.
- Modify: `src/api/__tests__/position-rebalance.service.spec.ts` — replace the side-mismatch test, add orphan/dust/flip/dry-run/summary tests.

All run on branch `feat/rebalance-close-orphan-positions` (already created).

---

### Task 1: Close orphan positions (symbol absent from copy wallet)

This task adds the `"closed"` action and summary counter, converts `processPosition` to return an array, adds `closeFullPosition` + `createClosedResult`, and closes orphans in `processPositions`.

**Files:**
- Modify: `src/api/position-rebalance.service.ts`
- Test: `src/api/__tests__/position-rebalance.service.spec.ts`

- [ ] **Step 1: Write the failing test**

Add inside the `describe("rebalancePositions", ...)` block in `src/api/__tests__/position-rebalance.service.spec.ts`:

```typescript
it("should_close_bot_position_when_symbol_absent_from_copy_wallet", async () => {
  // #given copy wallet holds ETH only; bot also holds an orphan PENGU long
  (mockTradingService.getWalletBalance as Mock)
    .mockResolvedValueOnce(10000)
    .mockResolvedValueOnce(10000);

  const copyPosition: Position = {
    symbol: "ETH",
    size: 1.0,
    side: "long",
    entryPrice: 3000,
    positionValue: 3000,
    leverage: 5,
    maxLeverage: 50,
  };

  const ethBotPosition: Position = {
    symbol: "ETH",
    size: 1.0,
    side: "long",
    entryPrice: 3000,
    positionValue: 3000,
    leverage: 5,
    maxLeverage: 50,
  };

  const penguOrphan: Position = {
    symbol: "PENGU",
    size: 500,
    side: "long",
    entryPrice: 0.02,
    positionValue: 10,
    leverage: 5,
    maxLeverage: 50,
  };

  (mockTradingService.getUserPositions as Mock)
    .mockResolvedValueOnce([copyPosition])
    .mockResolvedValueOnce([ethBotPosition, penguOrphan]);
  (mockTradingService.getAllMidPrices as Mock).mockResolvedValue({
    ETH: "3000",
    PENGU: "0.02",
  });
  (mockTradingService.closePosition as Mock).mockResolvedValue({
    orderId: "close-pengu",
    price: 0.02,
  });

  // #when live rebalance
  const result = await service.rebalancePositions(false);

  // #then PENGU is fully closed
  const pengu = result.positions.find((p) => p.symbol === "PENGU");
  expect(pengu?.action).toBe("closed");
  expect(mockTradingService.closePosition).toHaveBeenCalledWith("PENGU", 500, true);
  expect(result.summary.closed).toBe(1);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun run test src/api/__tests__/position-rebalance.service.spec.ts -t "absent from copy wallet"`
Expected: FAIL — `pengu?.action` is `undefined` (PENGU never appears in results) and `result.summary.closed` is `undefined`.

- [ ] **Step 3: Add the `"closed"` action and `closed` summary field**

In `src/api/position-rebalance.service.ts`, change the `action` union on `RebalancePositionResult`:

```typescript
  action: "adjusted" | "skipped" | "opened" | "closed" | "failed";
```

Add `closed` to the `summary` shape on `RebalanceResult`:

```typescript
  summary: {
    total: number;
    adjusted: number;
    skipped: number;
    opened: number;
    closed: number;
    failed: number;
  };
```

- [ ] **Step 4: Add `createClosedResult` and `closeFullPosition` helpers**

Add these methods to `PositionRebalanceService` (place `createClosedResult` next to `createOpenedResult`, and `closeFullPosition` next to `decreasePosition`):

```typescript
  private createClosedResult(
    position: Position,
    currentSize: number,
    orderId?: string,
    price?: number
  ): RebalancePositionResult {
    return {
      symbol: position.symbol,
      side: position.side,
      action: "closed",
      currentSize,
      targetSize: 0,
      sizeDifference: new Decimal(0).minus(currentSize).toNumber(),
      percentageDifference: -100,
      orderId,
      price,
    };
  }

  private async closeFullPosition(
    botPosition: Position,
    dryRun: boolean
  ): Promise<RebalancePositionResult> {
    const currentSize = botPosition.size;

    if (!isValidSize(currentSize)) {
      return this.createSkippedResult(
        botPosition,
        currentSize,
        0,
        new Decimal(0).minus(currentSize).toNumber(),
        -100,
        "Position size too small to close"
      );
    }

    if (dryRun) {
      return this.createClosedResult(botPosition, currentSize);
    }

    try {
      const result = await this.tradingService.closePosition(
        botPosition.symbol,
        currentSize,
        botPosition.side === "long"
      );

      logger.info("Closed position via rebalance", {
        symbol: botPosition.symbol,
        side: botPosition.side,
        size: currentSize,
        price: result.price,
      });

      return this.createClosedResult(
        botPosition,
        currentSize,
        result.orderId,
        result.price
      );
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      logger.error("Failed to close position", error, {
        symbol: botPosition.symbol,
      });
      return this.createFailedResult(botPosition, currentSize, 0, errorMessage);
    }
  }
```

- [ ] **Step 5: Convert `processPosition` to return an array and close orphans in `processPositions`**

Replace `processPositions` with:

```typescript
  private async processPositions(
    copyPositions: Position[],
    botPositions: Position[],
    context: {
      copyBalance: number;
      botBalance: number;
      mids: Record<string, string>;
    },
    dryRun: boolean
  ): Promise<RebalancePositionResult[]> {
    const botPositionMap = new Map(botPositions.map((p) => [p.symbol, p]));
    const copySymbols = new Set(copyPositions.map((p) => p.symbol));
    const results: RebalancePositionResult[] = [];

    for (const copyPosition of copyPositions) {
      const botPosition = botPositionMap.get(copyPosition.symbol);
      const positionResults = await this.processPosition(
        copyPosition,
        botPosition,
        context,
        dryRun
      );
      results.push(...positionResults);
    }

    for (const botPosition of botPositions) {
      if (!copySymbols.has(botPosition.symbol)) {
        results.push(await this.closeFullPosition(botPosition, dryRun));
      }
    }

    return results;
  }
```

Change the `processPosition` signature return type to `Promise<RebalancePositionResult[]>` and wrap each existing return in an array (the side-mismatch branch is rewritten in Task 3 — for now keep returning the skipped result wrapped in an array):

```typescript
  private async processPosition(
    copyPosition: Position,
    botPosition: Position | undefined,
    context: {
      copyBalance: number;
      botBalance: number;
      mids: Record<string, string>;
    },
    dryRun: boolean
  ): Promise<RebalancePositionResult[]> {
    const price = parseFloat(context.mids[copyPosition.symbol] || "0");
    if (price <= 0) {
      return [
        this.createFailedResult(
          copyPosition,
          botPosition?.size || 0,
          0,
          `No price data for ${copyPosition.symbol}`
        ),
      ];
    }

    const sizingContext: SizingContext = {
      copyBalance: context.copyBalance,
      botBalance: context.botBalance,
      price,
      multiplier: this.configService.get().tradeMultiplier,
    };

    const { proportionalSize: targetSize } = calculateProportionalSize(
      copyPosition.positionValue,
      sizingContext
    );

    const currentSize = botPosition?.size || 0;
    const sizeDifference = new Decimal(targetSize).minus(currentSize).toNumber();
    const percentageDifference =
      currentSize > 0
        ? new Decimal(targetSize).minus(currentSize).div(currentSize).mul(100).toNumber()
        : targetSize > 0
          ? 100
          : 0;

    if (!botPosition) {
      return [
        await this.handleMissingPosition(
          copyPosition,
          targetSize,
          sizeDifference,
          percentageDifference,
          price,
          context.botBalance,
          dryRun
        ),
      ];
    }

    if (botPosition.side !== copyPosition.side) {
      return [
        this.createSkippedResult(
          copyPosition,
          currentSize,
          targetSize,
          sizeDifference,
          percentageDifference,
          `Position side mismatch: bot is ${botPosition.side}, copy is ${copyPosition.side}`
        ),
      ];
    }

    if (Math.abs(percentageDifference) <= REBALANCE_THRESHOLD_PERCENT) {
      return [
        this.createSkippedResult(
          copyPosition,
          currentSize,
          targetSize,
          sizeDifference,
          percentageDifference,
          `Within ${REBALANCE_THRESHOLD_PERCENT}% threshold`
        ),
      ];
    }

    return [
      await this.adjustPosition(
        copyPosition,
        botPosition,
        targetSize,
        sizeDifference,
        percentageDifference,
        price,
        context.botBalance,
        dryRun
      ),
    ];
  }
```

- [ ] **Step 6: Add `closed` to `calculateSummary`**

In `calculateSummary`, update the return type and add the count:

```typescript
  private calculateSummary(results: RebalancePositionResult[]): {
    total: number;
    adjusted: number;
    skipped: number;
    opened: number;
    closed: number;
    failed: number;
  } {
    return {
      total: results.length,
      adjusted: results.filter((r) => r.action === "adjusted").length,
      skipped: results.filter((r) => r.action === "skipped").length,
      opened: results.filter((r) => r.action === "opened").length,
      closed: results.filter((r) => r.action === "closed").length,
      failed: results.filter((r) => r.action === "failed").length,
    };
  }
```

Also add `closed` to the `summary` object literal in `createEmptyResult`:

```typescript
      summary: {
        total: 0,
        adjusted: 0,
        skipped: 0,
        opened: 0,
        closed: 0,
        failed: error ? 1 : 0,
      },
```

And update the `summary` parameter type on `sendRebalanceNotification` to include `closed: number;` (same shape as `calculateSummary` returns) so the file type-checks.

- [ ] **Step 7: Run the test to verify it passes**

Run: `bun run test src/api/__tests__/position-rebalance.service.spec.ts -t "absent from copy wallet"`
Expected: PASS

- [ ] **Step 8: Commit**

```bash
git add src/api/position-rebalance.service.ts src/api/__tests__/position-rebalance.service.spec.ts
git commit -m "feat: close orphan bot positions on rebalance

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 2: Skip dust orphan positions below MIN_POSITION_SIZE

**Files:**
- Test: `src/api/__tests__/position-rebalance.service.spec.ts`
- (No production change expected — `closeFullPosition` already guards with `isValidSize`.)

- [ ] **Step 1: Write the failing test**

Add inside `describe("rebalancePositions", ...)`:

```typescript
it("should_skip_orphan_position_too_small_to_close", async () => {
  // #given copy wallet holds ETH; bot holds a dust PENGU orphan below MIN_POSITION_SIZE
  (mockTradingService.getWalletBalance as Mock)
    .mockResolvedValueOnce(10000)
    .mockResolvedValueOnce(10000);

  const copyPosition: Position = {
    symbol: "ETH",
    size: 1.0,
    side: "long",
    entryPrice: 3000,
    positionValue: 3000,
    leverage: 5,
    maxLeverage: 50,
  };

  const dustOrphan: Position = {
    symbol: "PENGU",
    size: 0.00005,
    side: "long",
    entryPrice: 0.02,
    positionValue: 0.000001,
    leverage: 5,
    maxLeverage: 50,
  };

  (mockTradingService.getUserPositions as Mock)
    .mockResolvedValueOnce([copyPosition])
    .mockResolvedValueOnce([dustOrphan]);
  (mockTradingService.getAllMidPrices as Mock).mockResolvedValue({
    ETH: "3000",
    PENGU: "0.02",
  });

  // #when live rebalance
  const result = await service.rebalancePositions(false);

  // #then dust orphan is skipped, closePosition never called for it
  const pengu = result.positions.find((p) => p.symbol === "PENGU");
  expect(pengu?.action).toBe("skipped");
  expect(pengu?.reason).toContain("too small to close");
  expect(mockTradingService.closePosition).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Run the test to verify it passes**

Run: `bun run test src/api/__tests__/position-rebalance.service.spec.ts -t "too small to close"`
Expected: PASS (the `isValidSize` guard added in Task 1 already handles this — this test locks the behavior in).

- [ ] **Step 3: Commit**

```bash
git add src/api/__tests__/position-rebalance.service.spec.ts
git commit -m "test: skip dust orphan positions on rebalance

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 3: Flip side-mismatch positions (close wrong side, open copy side)

**Files:**
- Modify: `src/api/position-rebalance.service.ts`
- Test: `src/api/__tests__/position-rebalance.service.spec.ts`

- [ ] **Step 1: Replace the existing side-mismatch test**

In `src/api/__tests__/position-rebalance.service.spec.ts`, delete the test `should_skip_position_when_side_mismatch_between_bot_and_copy` (lines beginning `it("should_skip_position_when_side_mismatch_between_bot_and_copy"...`) and replace it with:

```typescript
it("should_flip_position_when_side_mismatch_between_bot_and_copy", async () => {
  // #given copy is long ETH but bot is short ETH
  (mockTradingService.getWalletBalance as Mock)
    .mockResolvedValueOnce(10000)
    .mockResolvedValueOnce(10000);

  const copyPosition: Position = {
    symbol: "ETH",
    size: 1.0,
    side: "long",
    entryPrice: 3000,
    positionValue: 3000,
    leverage: 5,
    maxLeverage: 50,
  };

  const botPosition: Position = {
    symbol: "ETH",
    size: 1.0,
    side: "short",
    entryPrice: 3000,
    positionValue: 3000,
    leverage: 5,
    maxLeverage: 50,
  };

  (mockTradingService.getUserPositions as Mock)
    .mockResolvedValueOnce([copyPosition])
    .mockResolvedValueOnce([botPosition]);
  (mockTradingService.getAllMidPrices as Mock).mockResolvedValue({
    ETH: "3000",
  });
  (mockTradingService.closePosition as Mock).mockResolvedValue({
    orderId: "close-short",
    price: 3000,
  });
  (mockTradingService.openPosition as Mock).mockResolvedValue({
    orderId: "open-long",
    price: 3000,
  });

  // #when live rebalance
  const result = await service.rebalancePositions(false);

  // #then the short is closed and a long is opened
  const closed = result.positions.find(
    (p) => p.symbol === "ETH" && p.action === "closed"
  );
  const opened = result.positions.find(
    (p) => p.symbol === "ETH" && p.action === "opened"
  );
  expect(closed?.side).toBe("short");
  expect(opened?.side).toBe("long");
  // closes the short: closePosition("ETH", 1.0, isLongPosition=false)
  expect(mockTradingService.closePosition).toHaveBeenCalledWith("ETH", 1.0, false);
  expect(mockTradingService.openPosition).toHaveBeenCalled();
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bun run test src/api/__tests__/position-rebalance.service.spec.ts -t "flip position when side mismatch"`
Expected: FAIL — only one ETH row with action `"skipped"`; no `"closed"`/`"opened"` rows.

- [ ] **Step 3: Add the `flipPosition` helper**

Add to `PositionRebalanceService` (next to `closeFullPosition`):

```typescript
  private async flipPosition(
    copyPosition: Position,
    botPosition: Position,
    targetSize: number,
    price: number,
    botBalance: number,
    dryRun: boolean
  ): Promise<RebalancePositionResult[]> {
    const closeResult = await this.closeFullPosition(botPosition, dryRun);
    if (closeResult.action === "failed") {
      return [closeResult];
    }

    const openResult = await this.handleMissingPosition(
      copyPosition,
      targetSize,
      targetSize,
      100,
      price,
      botBalance,
      dryRun
    );

    return [closeResult, openResult];
  }
```

- [ ] **Step 4: Call `flipPosition` from the side-mismatch branch**

In `processPosition`, replace the side-mismatch branch:

```typescript
    if (botPosition.side !== copyPosition.side) {
      return [
        this.createSkippedResult(
          copyPosition,
          currentSize,
          targetSize,
          sizeDifference,
          percentageDifference,
          `Position side mismatch: bot is ${botPosition.side}, copy is ${copyPosition.side}`
        ),
      ];
    }
```

with:

```typescript
    if (botPosition.side !== copyPosition.side) {
      return await this.flipPosition(
        copyPosition,
        botPosition,
        targetSize,
        price,
        context.botBalance,
        dryRun
      );
    }
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `bun run test src/api/__tests__/position-rebalance.service.spec.ts -t "flip position when side mismatch"`
Expected: PASS

- [ ] **Step 6: Add a dry-run flip test**

Add inside `describe("rebalancePositions", ...)`:

```typescript
it("should_plan_flip_without_executing_in_dry_run", async () => {
  // #given copy long ETH, bot short ETH, dry run
  (mockTradingService.getWalletBalance as Mock)
    .mockResolvedValueOnce(10000)
    .mockResolvedValueOnce(10000);

  const copyPosition: Position = {
    symbol: "ETH",
    size: 1.0,
    side: "long",
    entryPrice: 3000,
    positionValue: 3000,
    leverage: 5,
    maxLeverage: 50,
  };

  const botPosition: Position = {
    symbol: "ETH",
    size: 1.0,
    side: "short",
    entryPrice: 3000,
    positionValue: 3000,
    leverage: 5,
    maxLeverage: 50,
  };

  (mockTradingService.getUserPositions as Mock)
    .mockResolvedValueOnce([copyPosition])
    .mockResolvedValueOnce([botPosition]);
  (mockTradingService.getAllMidPrices as Mock).mockResolvedValue({
    ETH: "3000",
  });

  // #when dry run rebalance
  const result = await service.rebalancePositions(true);

  // #then both rows are planned but no trades execute
  expect(
    result.positions.some((p) => p.symbol === "ETH" && p.action === "closed")
  ).toBe(true);
  expect(
    result.positions.some((p) => p.symbol === "ETH" && p.action === "opened")
  ).toBe(true);
  expect(mockTradingService.closePosition).not.toHaveBeenCalled();
  expect(mockTradingService.openPosition).not.toHaveBeenCalled();
});
```

- [ ] **Step 7: Run the dry-run flip test**

Run: `bun run test src/api/__tests__/position-rebalance.service.spec.ts -t "flip without executing in dry run"`
Expected: PASS

- [ ] **Step 8: Commit**

```bash
git add src/api/position-rebalance.service.ts src/api/__tests__/position-rebalance.service.spec.ts
git commit -m "feat: flip side-mismatched positions on rebalance

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 4: Surface closed positions in the rebalance notification

**Files:**
- Modify: `src/api/position-rebalance.service.ts`
- Test: `src/api/__tests__/position-rebalance.service.spec.ts`

- [ ] **Step 1: Write the failing test**

Add inside `describe("rebalancePositions", ...)`:

```typescript
it("should_send_notification_when_only_orphan_position_closed", async () => {
  // #given copy wallet matches bot on ETH (within threshold) but bot has an orphan PENGU
  (mockTradingService.getWalletBalance as Mock)
    .mockResolvedValueOnce(10000)
    .mockResolvedValueOnce(10000);

  const copyPosition: Position = {
    symbol: "ETH",
    size: 1.0,
    side: "long",
    entryPrice: 3000,
    positionValue: 3000,
    leverage: 5,
    maxLeverage: 50,
  };

  const ethBotPosition: Position = {
    symbol: "ETH",
    size: 1.0,
    side: "long",
    entryPrice: 3000,
    positionValue: 3000,
    leverage: 5,
    maxLeverage: 50,
  };

  const penguOrphan: Position = {
    symbol: "PENGU",
    size: 500,
    side: "long",
    entryPrice: 0.02,
    positionValue: 10,
    leverage: 5,
    maxLeverage: 50,
  };

  (mockTradingService.getUserPositions as Mock)
    .mockResolvedValueOnce([copyPosition])
    .mockResolvedValueOnce([ethBotPosition, penguOrphan]);
  (mockTradingService.getAllMidPrices as Mock).mockResolvedValue({
    ETH: "3000",
    PENGU: "0.02",
  });
  (mockTradingService.closePosition as Mock).mockResolvedValue({
    orderId: "close-pengu",
    price: 0.02,
  });

  // #when live rebalance
  await service.rebalancePositions(false);

  // #then a notification is sent mentioning the close
  expect(mockNotifications.sendMessage).toHaveBeenCalledWith(
    expect.stringContaining("Closed:"),
    "rebalance"
  );
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bun run test src/api/__tests__/position-rebalance.service.spec.ts -t "only orphan position closed"`
Expected: FAIL — notification not sent (guard returns early because only `closed > 0`), so `sendMessage` is never called.

- [ ] **Step 3: Include `closed` in the notification guard and summary block**

In `sendRebalanceNotification`, update the early-return guard to account for closes:

```typescript
    if (
      summary.adjusted === 0 &&
      summary.opened === 0 &&
      summary.closed === 0 &&
      summary.failed === 0
    ) {
      return;
    }
```

Add a closed line to the summary block, after the `opened` line:

```typescript
    if (summary.opened > 0) {
      message += `✅ Opened: ${summary.opened}\n`;
    }
    if (summary.closed > 0) {
      message += `\u{1F6D1} Closed: ${summary.closed}\n`;
    }
```

In the per-result detail loop, give `closed` its own emoji:

```typescript
      const emoji =
        result.action === "failed"
          ? "❌"
          : result.action === "opened"
            ? "\u{1F195}"
            : result.action === "closed"
              ? "\u{1F6D1}"
              : "↔️";
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `bun run test src/api/__tests__/position-rebalance.service.spec.ts -t "only orphan position closed"`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/api/position-rebalance.service.ts src/api/__tests__/position-rebalance.service.spec.ts
git commit -m "feat: surface closed positions in rebalance notification

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 5: Full verification

**Files:** none (verification only).

- [ ] **Step 1: Run the full rebalance suite**

Run: `bun run test src/api/__tests__/position-rebalance.service.spec.ts`
Expected: PASS — all tests, including the pre-existing `calculateSummary` and dry-run tests, are green.

- [ ] **Step 2: Run the full test suite**

Run: `bun run test`
Expected: PASS — no regressions elsewhere.

- [ ] **Step 3: Lint and type-check**

Run: `bun run lint`
Expected: no errors. (`tsc` runs as part of `lint`/`build`; if a separate type-check is configured, run `bun run build` and expect success.)

- [ ] **Step 4: Final commit (if lint produced fixes)**

```bash
git add -A
git commit -m "chore: lint fixes for rebalance orphan close

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

## Self-Review Notes

- **Spec coverage:** `"closed"` action + summary (Task 1), close orphans (Task 1), skip dust orphan (Task 2), flip side mismatch (Task 3), dry-run respected (Tasks 1/3 dry-run tests), notification surfaces closed (Task 4), matched-position-unaffected and summary correctness (pre-existing tests verified in Task 5). All spec sections mapped.
- **Type consistency:** `closeFullPosition(botPosition, dryRun)`, `flipPosition(copyPosition, botPosition, targetSize, price, botBalance, dryRun)`, `createClosedResult(position, currentSize, orderId?, price?)`, `processPosition` returns `Promise<RebalancePositionResult[]>`, summary shape includes `closed` in `calculateSummary`, `createEmptyResult`, `RebalanceResult`, and `sendRebalanceNotification`'s parameter — all consistent across tasks.
- **Behavior change to existing test:** the side-mismatch test is intentionally replaced in Task 3 (Step 1); no other existing test changes behavior.
