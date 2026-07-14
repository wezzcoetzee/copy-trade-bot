import { Position } from "../trading/types";
import type { HyperliquidTradingAdapter } from "../trading/adapters/hyperliquid-trading.adapter";
import { createLogger } from "../bot/logger";
import { closeAllTriggered } from "../metrics/metrics";
import { AsyncMutex } from "../common/async-mutex";

const logger = createLogger({ component: "PositionCloseService" });

export interface ClosePositionResult {
  symbol: string;
  size: number;
  side: "long" | "short";
  success: boolean;
  error?: string;
  orderId?: string;
  price?: number;
}

export class PositionCloseService {
  constructor(
    private readonly tradingService: HyperliquidTradingAdapter,
    private readonly botWalletAddress: string,
    private readonly orderMutex: AsyncMutex
  ) {}

  async closeAllPositions(): Promise<{
    totalClosed: number;
    results: ClosePositionResult[];
  }> {
    closeAllTriggered.inc();
    logger.warn("CLOSE ALL POSITIONS triggered");

    const positions = await this.tradingService.getUserPositions(
      this.botWalletAddress
    );

    if (positions.length === 0) {
      logger.info("No positions to close");
      return { totalClosed: 0, results: [] };
    }

    const results = await this.orderMutex.run(() =>
      this.closePositions(positions)
    );
    const totalClosed = results.filter((r) => r.success).length;

    logger.info("Close all complete", { totalClosed, total: positions.length });

    return { totalClosed, results };
  }

  private async closePositions(
    positions: Position[]
  ): Promise<ClosePositionResult[]> {
    const BATCH_SIZE = 10;
    const BATCH_THRESHOLD = 20;

    if (positions.length <= BATCH_THRESHOLD) {
      return this.closePositionsBatch(positions);
    }

    const results: ClosePositionResult[] = [];
    for (let i = 0; i < positions.length; i += BATCH_SIZE) {
      const batch = positions.slice(i, i + BATCH_SIZE);
      const batchResults = await this.closePositionsBatch(batch);
      results.push(...batchResults);
    }
    return results;
  }

  private async closePositionsBatch(
    positions: Position[]
  ): Promise<ClosePositionResult[]> {
    const settled = await Promise.allSettled(
      positions.map((p) => this.closeSinglePosition(p))
    );

    return settled.map((outcome, i) => {
      if (outcome.status === "fulfilled") {
        return outcome.value;
      }

      const { symbol, size, side } = positions[i];
      const errorMessage =
        outcome.reason instanceof Error
          ? outcome.reason.message
          : String(outcome.reason);

      return { symbol, size, side, success: false, error: errorMessage };
    });
  }

  async closeSinglePosition(
    position: Position
  ): Promise<ClosePositionResult> {
    const { symbol, size, side } = position;
    const isLongPosition = side === "long";

    try {
      logger.info("Closing position", { symbol, side, size });

      const result = await this.tradingService.closePosition(
        symbol,
        size,
        isLongPosition
      );

      return {
        symbol,
        size,
        side,
        success: true,
        orderId: result.orderId,
        price: result.price,
      };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      logger.error("Failed to close position", error, { symbol, side, size });

      return {
        symbol,
        size,
        side,
        success: false,
        error: errorMessage,
      };
    }
  }
}
