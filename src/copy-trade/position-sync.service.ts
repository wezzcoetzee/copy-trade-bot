import type { Position } from "../trading/types";
import type { HyperliquidTradingAdapter } from "../trading/adapters/hyperliquid-trading.adapter";
import { NotificationService } from "../notifications/notification.service";
import { BotConfigService } from "../bot/bot-config.service";
import { TradeResult } from "./types";
import { type SizingContext } from "./trade-sizing.utils";
import { validateOpenPosition } from "./position-opener";
import { createLogger } from "../bot/logger";

const logger = createLogger({ component: "PositionSyncService" });

interface SyncPositionContext {
  copyBalance: number;
  botBalance: number;
  mids: Record<string, string>;
}

export class PositionSyncService {
  constructor(
    private readonly tradingService: HyperliquidTradingAdapter,
    private readonly notifications: NotificationService,
    private readonly configService: BotConfigService
  ) {}

  async syncMissingPositions(
    copyPositions: Position[],
    botPositions: Position[],
    context: SyncPositionContext
  ): Promise<void> {
    const botPositionSymbols = new Set(botPositions.map((p) => p.symbol));
    const missingPositions = copyPositions.filter(
      (p) => !botPositionSymbols.has(p.symbol)
    );

    if (missingPositions.length === 0) {
      logger.info("No positions to sync");
      return;
    }

    const startTime = Date.now();

    logger.info("Syncing positions from copied wallet", { count: missingPositions.length });
    await this.notifications.sendMessage(
      `\u{1F504} Syncing ${missingPositions.length} positions from copied wallet...`
    );

    for (const position of missingPositions) {
      await this.syncPosition(position, context);
    }

    const durationMs = Date.now() - startTime;
    logger.info("Position sync complete", { durationMs, synced: missingPositions.length });
  }

  private async syncPosition(
    position: Position,
    context: SyncPositionContext
  ): Promise<void> {
    try {
      const price = parseFloat(context.mids[position.symbol]);

      if (!Number.isFinite(price)) {
        logger.warn("Skipping position sync: mid price unavailable", { symbol: position.symbol });
        return;
      }

      const sizingContext: SizingContext = {
        copyBalance: context.copyBalance,
        botBalance: context.botBalance,
        price,
        multiplier: this.configService.get().tradeMultiplier,
      };

      const maxLeverage = this.tradingService.getMaxLeverage(position.symbol);
      const validation = validateOpenPosition({
        positionValue: position.positionValue,
        sizingContext,
        maxLeverage,
      });

      if (validation.outcome === "size_too_small") {
        logger.warn("Skipping sync: size too small", { symbol: position.symbol, proportionalSize: validation.proportionalSize });
        return;
      }

      if (validation.outcome === "insufficient_margin") {
        await this.notifyInsufficientMargin(
          position.symbol,
          validation.marginRequired,
          context.botBalance
        );
        return;
      }

      if (!this.configService.get().enableTrading) {
        logger.info("Skipped syncing (trading disabled)", { symbol: position.symbol, side: position.side });
        return;
      }

      const shouldBuyToOpen = position.side === "long";
      const result = await this.tradingService.openPosition(
        position.symbol,
        shouldBuyToOpen,
        validation.proportionalSize,
        maxLeverage
      );

      const tradeResult: TradeResult = {
        symbol: position.symbol,
        side: position.side,
        size: validation.proportionalSize,
        price: String(result.price),
        isOpen: true,
      };

      await this.notifications.sendTradeNotification(
        tradeResult,
        context.botBalance
      );

      logger.info("Synced position", {
        symbol: position.symbol,
        side: position.side,
        size: validation.proportionalSize,
        price: result.price,
      });
    } catch (error) {
      await this.notifyError("Failed to sync position", error);
    }
  }

  private async notifyInsufficientMargin(
    symbol: string,
    marginRequired: number,
    availableBalance: number
  ): Promise<void> {
    const message = `Need $${marginRequired.toFixed(2)}, have $${availableBalance.toFixed(2)}`;
    await this.notifyError(
      `Insufficient margin for ${symbol}`,
      new Error(message)
    );
  }

  private async notifyError(message: string, error: unknown): Promise<void> {
    logger.error(message, error);
    await this.notifications.sendError(message, error);
  }
}
