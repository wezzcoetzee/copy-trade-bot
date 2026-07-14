import Decimal from "decimal.js";
import { Position } from "../trading/types";
import type { HyperliquidTradingAdapter } from "../trading/adapters/hyperliquid-trading.adapter";
import { NotificationService } from "../notifications/notification.service";
import { BotConfigService } from "../bot/bot-config.service";
import {
  calculateProportionalSize,
  type SizingContext,
} from "../copy-trade/trade-sizing.utils";
import { validateMargin } from "../copy-trade/margin-validation.utils";
import { isValidSize, REBALANCE_THRESHOLD_PERCENT } from "../copy-trade/trade.constants";
import { createLogger } from "../bot/logger";
import { rebalanceTriggered } from "../metrics/metrics";
import { AsyncMutex } from "../common/async-mutex";

const logger = createLogger({ component: "PositionRebalanceService" });

export interface RebalancePositionResult {
  symbol: string;
  side: "long" | "short";
  action: "adjusted" | "skipped" | "opened" | "closed" | "failed";
  reason?: string;
  currentSize: number;
  targetSize: number;
  sizeDifference: number;
  percentageDifference: number;
  orderId?: string;
  price?: number;
  error?: string;
}

export interface RebalanceResult {
  success: boolean;
  dryRun: boolean;
  botBalance: number;
  copyBalance: number;
  balanceRatio: number;
  positions: RebalancePositionResult[];
  summary: {
    total: number;
    adjusted: number;
    skipped: number;
    opened: number;
    closed: number;
    failed: number;
  };
}

export class PositionRebalanceService {
  constructor(
    private readonly tradingService: HyperliquidTradingAdapter,
    private readonly notifications: NotificationService,
    private readonly configService: BotConfigService,
    private readonly orderMutex: AsyncMutex
  ) {}

  async rebalancePositions(dryRun = false, silent = false, trigger: 'manual' | 'auto' = 'manual'): Promise<RebalanceResult> {
    const config = this.configService.get();

    if (!config.enableTrading) {
      logger.warn("Rebalance skipped: enableTrading is disabled");
      return this.createEmptyResult(dryRun, 0, 0, false, "Rebalance skipped: enableTrading is disabled");
    }

    const copyWalletAddress = config.copyWalletAddress;
    const botWalletAddress = this.configService.getBotWalletAddress();

    rebalanceTriggered.inc({ dry_run: String(dryRun), trigger });
    logger.info("Starting position rebalance", { dryRun });

    const [copyBalance, botBalance] = await Promise.all([
      this.tradingService.getWalletBalance(copyWalletAddress),
      this.tradingService.getWalletBalance(botWalletAddress),
    ]);

    if (copyBalance <= 0 || botBalance <= 0) {
      const error =
        "Cannot rebalance: one or both wallets have zero balance";
      logger.warn(error);
      return this.createEmptyResult(
        dryRun,
        botBalance,
        copyBalance,
        false,
        error
      );
    }

    const balanceRatio = new Decimal(botBalance).div(copyBalance).toNumber();

    const [copyPositions, botPositions, mids] = await Promise.all([
      this.tradingService.getUserPositions(copyWalletAddress),
      this.tradingService.getUserPositions(botWalletAddress),
      this.tradingService.getAllMidPrices(),
    ]);

    if (copyPositions.length === 0) {
      logger.info("No positions in copy wallet to rebalance");
      return this.createEmptyResult(dryRun, botBalance, copyBalance, true);
    }

    const results = await this.orderMutex.run(() =>
      this.processPositions(
        copyPositions,
        botPositions,
        { copyBalance, botBalance, mids },
        dryRun
      )
    );

    const summary = this.calculateSummary(results);

    logger.info("Rebalance complete", {
      opened: summary.opened,
      adjusted: summary.adjusted,
      failed: summary.failed,
      skipped: summary.skipped,
    });

    if (!dryRun && !silent) {
      await this.sendRebalanceNotification(results, summary, botBalance);
    }

    return {
      success: summary.failed === 0,
      dryRun,
      botBalance,
      copyBalance,
      balanceRatio,
      positions: results,
      summary,
    };
  }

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
      return await this.flipPosition(
        copyPosition,
        botPosition,
        targetSize,
        price,
        context.botBalance,
        dryRun
      );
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

  private async handleMissingPosition(
    copyPosition: Position,
    targetSize: number,
    sizeDifference: number,
    percentageDifference: number,
    price: number,
    botBalance: number,
    dryRun: boolean
  ): Promise<RebalancePositionResult> {
    if (!isValidSize(targetSize)) {
      return this.createSkippedResult(
        copyPosition,
        0,
        targetSize,
        sizeDifference,
        percentageDifference,
        "Target size too small"
      );
    }

    const maxLeverage = this.tradingService.getMaxLeverage(
      copyPosition.symbol
    );
    const positionValue = targetSize * price;
    const { isValid, marginRequired } = validateMargin(
      positionValue,
      maxLeverage,
      botBalance
    );

    if (!isValid) {
      return this.createFailedResult(
        copyPosition,
        0,
        targetSize,
        `Insufficient margin: need $${marginRequired.toFixed(2)}, have $${botBalance.toFixed(2)}`
      );
    }

    if (dryRun) {
      return this.createOpenedResult(
        copyPosition,
        0,
        targetSize,
        sizeDifference,
        percentageDifference
      );
    }

    try {
      const shouldBuyToOpen = copyPosition.side === "long";
      const result = await this.tradingService.openPosition(
        copyPosition.symbol,
        shouldBuyToOpen,
        targetSize,
        maxLeverage
      );

      logger.info("Opened position via rebalance", {
        symbol: copyPosition.symbol,
        side: copyPosition.side,
        targetSize,
        price: result.price,
      });

      return this.createOpenedResult(
        copyPosition,
        0,
        targetSize,
        sizeDifference,
        percentageDifference,
        result.orderId,
        result.price
      );
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      logger.error("Failed to open position", error, { symbol: copyPosition.symbol });
      return this.createFailedResult(
        copyPosition,
        0,
        targetSize,
        errorMessage
      );
    }
  }

  private async adjustPosition(
    copyPosition: Position,
    botPosition: Position,
    targetSize: number,
    sizeDifference: number,
    percentageDifference: number,
    price: number,
    botBalance: number,
    dryRun: boolean
  ): Promise<RebalancePositionResult> {
    const isIncreasing = sizeDifference > 0;
    const adjustmentSize = Math.abs(sizeDifference);

    if (!isValidSize(adjustmentSize)) {
      return this.createSkippedResult(
        copyPosition,
        botPosition.size,
        targetSize,
        sizeDifference,
        percentageDifference,
        "Adjustment size too small"
      );
    }

    if (isIncreasing) {
      return await this.increasePosition(
        copyPosition,
        botPosition,
        targetSize,
        adjustmentSize,
        sizeDifference,
        percentageDifference,
        price,
        botBalance,
        dryRun
      );
    } else {
      return await this.decreasePosition(
        copyPosition,
        botPosition,
        targetSize,
        adjustmentSize,
        sizeDifference,
        percentageDifference,
        dryRun
      );
    }
  }

  private async increasePosition(
    copyPosition: Position,
    botPosition: Position,
    targetSize: number,
    adjustmentSize: number,
    sizeDifference: number,
    percentageDifference: number,
    price: number,
    botBalance: number,
    dryRun: boolean
  ): Promise<RebalancePositionResult> {
    const maxLeverage = this.tradingService.getMaxLeverage(
      copyPosition.symbol
    );
    const additionalValue = adjustmentSize * price;
    const { isValid, marginRequired } = validateMargin(
      additionalValue,
      maxLeverage,
      botBalance
    );

    if (!isValid) {
      return this.createFailedResult(
        copyPosition,
        botPosition.size,
        targetSize,
        `Insufficient margin to increase: need $${marginRequired.toFixed(2)}, have $${botBalance.toFixed(2)}`
      );
    }

    if (dryRun) {
      return this.createAdjustedResult(
        copyPosition,
        botPosition.size,
        targetSize,
        sizeDifference,
        percentageDifference
      );
    }

    try {
      const shouldBuyToOpen = copyPosition.side === "long";
      const result = await this.tradingService.openPosition(
        copyPosition.symbol,
        shouldBuyToOpen,
        adjustmentSize,
        maxLeverage
      );

      logger.info("Increased position", {
        symbol: copyPosition.symbol,
        side: copyPosition.side,
        adjustmentSize,
        targetSize,
        currentSize: botPosition.size,
        price: result.price,
      });

      return this.createAdjustedResult(
        copyPosition,
        botPosition.size,
        targetSize,
        sizeDifference,
        percentageDifference,
        result.orderId,
        result.price
      );
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      logger.error("Failed to increase position", error, { symbol: copyPosition.symbol });
      return this.createFailedResult(
        copyPosition,
        botPosition.size,
        targetSize,
        errorMessage
      );
    }
  }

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

  private async decreasePosition(
    copyPosition: Position,
    botPosition: Position,
    targetSize: number,
    adjustmentSize: number,
    sizeDifference: number,
    percentageDifference: number,
    dryRun: boolean
  ): Promise<RebalancePositionResult> {
    if (dryRun) {
      return this.createAdjustedResult(
        copyPosition,
        botPosition.size,
        targetSize,
        sizeDifference,
        percentageDifference
      );
    }

    try {
      const isLongPosition = copyPosition.side === "long";
      const result = await this.tradingService.closePosition(
        copyPosition.symbol,
        adjustmentSize,
        isLongPosition
      );

      logger.info("Decreased position", {
        symbol: copyPosition.symbol,
        side: copyPosition.side,
        adjustmentSize,
        targetSize,
        currentSize: botPosition.size,
        price: result.price,
      });

      return this.createAdjustedResult(
        copyPosition,
        botPosition.size,
        targetSize,
        sizeDifference,
        percentageDifference,
        result.orderId,
        result.price
      );
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      logger.error("Failed to decrease position", error, { symbol: copyPosition.symbol });
      return this.createFailedResult(
        copyPosition,
        botPosition.size,
        targetSize,
        errorMessage
      );
    }
  }

  private createEmptyResult(
    dryRun: boolean,
    botBalance: number,
    copyBalance: number,
    success: boolean,
    error?: string
  ): RebalanceResult {
    return {
      success,
      dryRun,
      botBalance,
      copyBalance,
      balanceRatio: copyBalance > 0 ? new Decimal(botBalance).div(copyBalance).toNumber() : 0,
      positions: error
        ? [
            {
              symbol: "N/A",
              side: "long",
              action: "failed",
              reason: error,
              currentSize: 0,
              targetSize: 0,
              sizeDifference: 0,
              percentageDifference: 0,
              error,
            },
          ]
        : [],
      summary: {
        total: 0,
        adjusted: 0,
        skipped: 0,
        opened: 0,
        closed: 0,
        failed: error ? 1 : 0,
      },
    };
  }

  private createSkippedResult(
    position: Position,
    currentSize: number,
    targetSize: number,
    sizeDifference: number,
    percentageDifference: number,
    reason: string
  ): RebalancePositionResult {
    return {
      symbol: position.symbol,
      side: position.side,
      action: "skipped",
      reason,
      currentSize,
      targetSize,
      sizeDifference,
      percentageDifference,
    };
  }

  private createAdjustedResult(
    position: Position,
    currentSize: number,
    targetSize: number,
    sizeDifference: number,
    percentageDifference: number,
    orderId?: string,
    price?: number
  ): RebalancePositionResult {
    return {
      symbol: position.symbol,
      side: position.side,
      action: "adjusted",
      currentSize,
      targetSize,
      sizeDifference,
      percentageDifference,
      orderId,
      price,
    };
  }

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

  private createOpenedResult(
    position: Position,
    currentSize: number,
    targetSize: number,
    sizeDifference: number,
    percentageDifference: number,
    orderId?: string,
    price?: number
  ): RebalancePositionResult {
    return {
      symbol: position.symbol,
      side: position.side,
      action: "opened",
      currentSize,
      targetSize,
      sizeDifference,
      percentageDifference,
      orderId,
      price,
    };
  }

  private createFailedResult(
    position: Position,
    currentSize: number,
    targetSize: number,
    error: string
  ): RebalancePositionResult {
    return {
      symbol: position.symbol,
      side: position.side,
      action: "failed",
      error,
      currentSize,
      targetSize,
      sizeDifference: new Decimal(targetSize).minus(currentSize).toNumber(),
      percentageDifference:
        currentSize > 0
          ? new Decimal(targetSize).minus(currentSize).div(currentSize).mul(100).toNumber()
          : 100,
    };
  }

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

  private async sendRebalanceNotification(
    results: RebalancePositionResult[],
    summary: {
      total: number;
      adjusted: number;
      skipped: number;
      opened: number;
      closed: number;
      failed: number;
    },
    botBalance: number
  ): Promise<void> {
    if (
      summary.adjusted === 0 &&
      summary.opened === 0 &&
      summary.closed === 0 &&
      summary.failed === 0
    ) {
      return;
    }

    let message = "\u{1F504} *Position Rebalance Complete*\n\n";

    if (summary.opened > 0) {
      message += `\u2705 Opened: ${summary.opened}\n`;
    }
    if (summary.closed > 0) {
      message += `\u{1F6D1} Closed: ${summary.closed}\n`;
    }
    if (summary.adjusted > 0) {
      message += `\u2194\uFE0F Adjusted: ${summary.adjusted}\n`;
    }
    if (summary.skipped > 0) {
      message += `\u23ED\uFE0F Skipped: ${summary.skipped}\n`;
    }
    if (summary.failed > 0) {
      message += `\u274C Failed: ${summary.failed}\n`;
    }

    const actionResults = results.filter((r) => r.action !== "skipped");
    for (const result of actionResults) {
      const emoji =
        result.action === "failed"
          ? "\u274C"
          : result.action === "opened"
            ? "\u{1F195}"
            : result.action === "closed"
              ? "\u{1F6D1}"
              : "\u2194\uFE0F";
      message += `\n${emoji} ${result.symbol}: ${result.action}`;
      if (result.price) {
        message += ` @ $${result.price.toFixed(2)}`;
      }
      if (result.error) {
        message += `\n   Error: ${result.error}`;
      }
    }

    message += `\n\n\u{1F4B0} Bot Balance: $${botBalance.toFixed(2)}`;

    await this.notifications.sendMessage(message, "rebalance");
  }
}
