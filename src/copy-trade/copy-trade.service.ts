import type { HyperliquidTradingAdapter } from "../trading/adapters/hyperliquid-trading.adapter";
import { NotificationService } from "../notifications/notification.service";
import { BotConfigService } from "../bot/bot-config.service";
import { BotEventEmitter } from "../bot/bot-event-emitter";
import { type AggregatedFill } from "./types";
import type { Position } from "../trading/types";
import {
  isOpeningPosition,
  isClosingPosition,
  isFlippingPosition,
  calculateNewPosition,
} from "./position.utils";
import { isValidSize, MAX_FILLS_FOR_FLIP } from "./trade.constants";
import { validateOpenPosition } from "./position-opener";
import {
  calculateProportionalSize,
  type SizingContext,
} from "./trade-sizing.utils";
import { validateMargin } from "./margin-validation.utils";
import { PositionSyncService } from "./position-sync.service";
import { TradeExecutorService } from "./trade-executor.service";
import { WalletBalanceService } from "./wallet-balance.service";
import { createLogger } from "../bot/logger";
import { tradesSkipped } from "../metrics/metrics";
import { AsyncMutex } from "../common/async-mutex";

const logger = createLogger({ component: "CopyTradeService" });

export class CopyTradeService {
  private isInitialized = false;

  constructor(
    private readonly tradingService: HyperliquidTradingAdapter,
    private readonly notifications: NotificationService,
    private readonly positionSync: PositionSyncService,
    private readonly tradeExecutor: TradeExecutorService,
    private readonly walletBalance: WalletBalanceService,
    private readonly emitter: BotEventEmitter,
    private readonly configService: BotConfigService,
    private readonly orderMutex: AsyncMutex
  ) {}

  async initialize(): Promise<void> {
    const copyWalletAddress = this.configService.get().copyWalletAddress;
    const botWalletAddress = this.configService.getBotWalletAddress();

    if (!copyWalletAddress || !botWalletAddress) {
      logger.warn("Wallet addresses not configured");
      return;
    }

    this.isInitialized = true;
    logger.info("Copy trade service initialized", {
      copyWallet: copyWalletAddress,
      botWallet: botWalletAddress,
    });

    await this.syncPositionsOnStartup();
  }

  private validateMarginAndNotify(
    coin: string,
    proportionalValue: number,
    maxLeverage: number,
    botBalance: number
  ): boolean {
    const { isValid, marginRequired } = validateMargin(
      proportionalValue,
      maxLeverage,
      botBalance
    );

    if (!isValid) {
      this.notifyError(
        `Insufficient margin for ${coin}`,
        new Error(
          `Need $${marginRequired.toFixed(2)}, have $${botBalance.toFixed(2)}`
        )
      );
      return false;
    }

    return true;
  }

  private async notifyError(message: string, error: unknown): Promise<void> {
    logger.error(message, error);
    await this.notifications.sendError(message, error);
  }

  private async syncPositionsOnStartup(): Promise<void> {
    await this.orderMutex.run(() => this.runStartupSync());
  }

  private async runStartupSync(): Promise<void> {
    const copyWalletAddress = this.configService.get().copyWalletAddress;
    const botWalletAddress = this.configService.getBotWalletAddress();

    try {
      const [copyPositions, botPositions, balances] = await Promise.all([
        this.tradingService.getUserPositions(copyWalletAddress),
        this.tradingService.getUserPositions(botWalletAddress),
        this.walletBalance.getBothBalances(),
      ]);

      if (!this.walletBalance.areBothBalancesValid(balances)) {
        logger.warn("Skipping sync: one or both wallets have no balance");
        return;
      }

      const mids = await this.tradingService.getAllMidPrices();

      await this.positionSync.syncMissingPositions(
        copyPositions,
        botPositions,
        {
          copyBalance: balances.copyBalance,
          botBalance: balances.botBalance,
          mids,
        }
      );
    } catch (error) {
      await this.notifyError("Failed to sync positions on startup", error);
    }
  }

  async handleAggregatedFill(fill: AggregatedFill): Promise<void> {
    if (!this.isInitialized) return;

    return this.orderMutex.run(async () => {
      try {
        await this.processAggregatedFill(fill);
      } catch (error) {
        await this.notifyError("Failed to copy trade", error);
      }
    });
  }

  private async processAggregatedFill(fill: AggregatedFill): Promise<void> {
    const isFlipping = isFlippingPosition(fill);
    const isOpening = isOpeningPosition(fill);
    const isClosing = isClosingPosition(fill);

    // Over-aggregation guard: isFlipping triggered by too many accumulated fills
    // (e.g. historical fills replayed on WS reconnect, or many sequential closes).
    // Over-aggregation: fills exceed the starting position size (ratio > 1) AND
    // fillCount is high — characteristic of WS reconnect replaying historical fills.
    // Legitimate partial closes always have size < |startPosition|.
    const fillRatio = fill.startPosition !== 0
      ? fill.size / Math.abs(fill.startPosition)
      : 0;
    const isOverAggregated =
      fill.fillCount > MAX_FILLS_FOR_FLIP &&
      fillRatio > 1;

    logger.info("Processing fill", {
      symbol: fill.symbol,
      side: fill.side,
      size: fill.size,
      price: fill.price,
      startPosition: fill.startPosition,
      fillCount: fill.fillCount,
      isFlipping,
      isOpening,
      isClosing,
      isOverAggregated,
    });

    if (isOverAggregated) {
      // Fills exceed the starting position size with hundreds of individual fills.
      // This is replayed historical fill history from a WebSocket reconnect, not a
      // new trade event. Skip entirely — no position change should occur.
      tradesSkipped.inc({ reason: 'historical_fill_replay' });
      logger.warn("Skipping over-aggregated fill (likely historical replay on reconnect)", {
        symbol: fill.symbol,
        fillRatio: fill.size / Math.abs(fill.startPosition),
        fillCount: fill.fillCount,
      });
      return;
    } else if (isFlipping) {
      logger.debug("Position flip detected", { symbol: fill.symbol });
      await this.handleFlipPosition(fill);
    } else if (isOpening) {
      logger.debug("Opening new position", { symbol: fill.symbol, side: fill.side });
      await this.handleOpenPosition(fill);
    } else if (isClosing) {
      logger.debug("Closing position", { symbol: fill.symbol, side: fill.side });
      await this.handleClosePosition(fill);
    }
  }

  private async handleOpenPosition(fill: AggregatedFill): Promise<void> {
    const botBalance = await this.walletBalance.getBotBalance();

    const { proportionalSize, proportionalValue } =
      await this.calculatePositionSize(fill);

    if (!isValidSize(proportionalSize)) {
      tradesSkipped.inc({ reason: 'size_too_small' });
      logger.warn("Proportional size too small", { symbol: fill.symbol, proportionalSize });
      return;
    }

    const maxLeverage = this.tradingService.getMaxLeverage(fill.symbol);
    const { marginRequired } = validateMargin(
      proportionalValue,
      maxLeverage,
      botBalance
    );

    logger.info("Opening position", {
      symbol: fill.symbol,
      value: proportionalValue,
      leverage: maxLeverage,
      marginRequired,
    });

    if (
      !this.validateMarginAndNotify(
        fill.symbol,
        proportionalValue,
        maxLeverage,
        botBalance
      )
    ) {
      tradesSkipped.inc({ reason: 'insufficient_margin' });
      return;
    }

    const shouldBuyToOpen = fill.side === "buy";
    await this.tradeExecutor.executeOpen({
      symbol: fill.symbol,
      shouldBuyToOpen,
      size: proportionalSize,
      leverage: maxLeverage,
      botBalance,
    });
  }

  private async calculatePositionSize(
    fill: AggregatedFill
  ): Promise<{ proportionalSize: number; proportionalValue: number }> {
    if (fill.wasMinimumAdjusted) {
      const proportionalSize = fill.size;
      const proportionalValue = proportionalSize * fill.price;

      logger.debug("Using adjusted size (minimum applied)", {
        symbol: fill.symbol,
        proportionalSize,
        proportionalValue,
      });

      return { proportionalSize, proportionalValue };
    }

    const balances = await this.walletBalance.getBothBalances();
    const fillValue = fill.size * fill.price;
    const sizingContext: SizingContext = {
      copyBalance: balances.copyBalance,
      botBalance: balances.botBalance,
      price: fill.price,
      multiplier: this.configService.get().tradeMultiplier,
    };

    const result = calculateProportionalSize(fillValue, sizingContext);

    logger.debug("Position size calculated", {
      symbol: fill.symbol,
      copyBalance: balances.copyBalance,
      botBalance: balances.botBalance,
      fillValue,
      proportionalValue: result.proportionalValue,
    });

    return result;
  }

  private async handleClosePosition(fill: AggregatedFill): Promise<void> {
    const botWalletAddress = this.configService.getBotWalletAddress();

    const botPosition = await this.tradingService.getPosition(
      botWalletAddress,
      fill.symbol
    );

    if (!botPosition) {
      tradesSkipped.inc({ reason: 'no_position' });
      logger.warn("No bot position found", { symbol: fill.symbol });
      return;
    }

    const closeRatio = Math.min(
      fill.originalSize / Math.abs(fill.startPosition),
      1
    );
    const closeSize = botPosition.size * closeRatio;

    logger.info("Close ratio calculated", {
      symbol: fill.symbol,
      originalSize: fill.originalSize,
      adjustedSize: fill.size,
      startPosition: fill.startPosition,
      closeRatio,
      botPositionSize: botPosition.size,
      closeSize,
    });

    if (!isValidSize(closeSize)) {
      tradesSkipped.inc({ reason: 'size_too_small' });
      logger.warn("Close size too small", { symbol: fill.symbol, closeSize });
      return;
    }

    const botBalance = await this.walletBalance.getBotBalance();

    await this.tradeExecutor.executeClose({
      symbol: fill.symbol,
      size: closeSize,
      isLongPosition: botPosition.side === "long",
      entryPrice: botPosition.entryPrice,
      side: botPosition.side,
      botBalance,
    });
  }

  // Orchestrates a position flip: close the current side, then open the opposite.
  // Partial-failure policy: if close succeeds and open fails, the bot remains flat — this is acceptable, log it.
  private async handleFlipPosition(fill: AggregatedFill): Promise<void> {
    const botWalletAddress = this.configService.getBotWalletAddress();

    const botPosition = await this.tradingService.getPosition(
      botWalletAddress,
      fill.symbol
    );

    if (!botPosition) {
      logger.warn("No bot position found for flip", { symbol: fill.symbol });
      return;
    }

    await this.closeCurrentSide(botPosition);
    await this.openOppositeSideAfterFlip(fill);
  }

  private async closeCurrentSide(botPosition: Position): Promise<void> {
    logger.info("Position flip detected, closing current position", {
      symbol: botPosition.symbol,
      currentSide: botPosition.side,
      currentSize: botPosition.size,
    });

    const botBalance = await this.walletBalance.getBotBalance();

    await this.tradeExecutor.executeClose({
      symbol: botPosition.symbol,
      size: botPosition.size,
      isLongPosition: botPosition.side === "long",
      entryPrice: botPosition.entryPrice,
      side: botPosition.side,
      botBalance,
    });
  }

  private async openOppositeSideAfterFlip(fill: AggregatedFill): Promise<void> {
    const newSourcePosition = calculateNewPosition(fill);
    const newPositionSize = Math.abs(newSourcePosition);

    if (!isValidSize(newPositionSize)) {
      logger.info("New position size too small after flip, skipping open", {
        symbol: fill.symbol,
        newPositionSize,
      });
      return;
    }

    const balances = await this.walletBalance.getBothBalances();
    const mids = await this.tradingService.getAllMidPrices();
    const price = parseFloat(mids[fill.symbol]);

    if (!Number.isFinite(price)) {
      logger.warn("Skipping post-flip open: mid price unavailable", { symbol: fill.symbol });
      return;
    }

    const maxLeverage = this.tradingService.getMaxLeverage(fill.symbol);

    const sizingContext: SizingContext = {
      copyBalance: balances.copyBalance,
      botBalance: balances.botBalance,
      price,
      multiplier: this.configService.get().tradeMultiplier,
    };

    const validation = validateOpenPosition({
      positionValue: newPositionSize * price,
      sizingContext,
      maxLeverage,
    });

    if (validation.outcome === "size_too_small") {
      logger.warn("Proportional size too small for new position after flip", {
        symbol: fill.symbol,
        proportionalSize: validation.proportionalSize,
      });
      return;
    }

    if (validation.outcome === "insufficient_margin") {
      await this.notifyError(
        `Insufficient margin to open flipped position for ${fill.symbol}`,
        new Error(`Need $${validation.marginRequired.toFixed(2)}, have $${balances.botBalance.toFixed(2)}`)
      );
      return;
    }

    const newSide = newSourcePosition > 0 ? "long" : "short";
    const shouldBuyToOpen = newSide === "long";

    logger.info("Opening new position after flip", {
      symbol: fill.symbol,
      newSide,
      newSourcePositionSize: newPositionSize,
      proportionalSize: validation.proportionalSize,
      price,
    });

    await this.tradeExecutor.executeOpen({
      symbol: fill.symbol,
      shouldBuyToOpen,
      size: validation.proportionalSize,
      leverage: maxLeverage,
      botBalance: balances.botBalance,
    });
  }
}
