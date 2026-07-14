import type { PrismaClient } from "../../generated/prisma/client";
import type { HyperliquidTradingAdapter } from "../trading/adapters/hyperliquid-trading.adapter";
import { NotificationService } from "../notifications/notification.service";
import { BotConfigService } from "../bot/bot-config.service";
import { TradeResult } from "./types";
import { calculatePnl } from "./pnl-calculation.utils";
import { createLogger } from "../bot/logger";
import { tradesExecuted, tradesSkipped, tradeExecutionDuration } from "../metrics/metrics";

const logger = createLogger({ component: "TradeExecutorService" });

export interface OpenPositionParams {
  symbol: string;
  shouldBuyToOpen: boolean;
  size: number;
  leverage: number;
  botBalance: number;
}

export interface ClosePositionParams {
  symbol: string;
  size: number;
  isLongPosition: boolean;
  entryPrice: number;
  side: "long" | "short";
  botBalance: number;
}

export class TradeExecutorService {
  constructor(
    private readonly tradingService: HyperliquidTradingAdapter,
    private readonly notifications: NotificationService,
    private readonly configService: BotConfigService,
    private readonly prisma: PrismaClient,
    private readonly botId: string
  ) {}

  async executeOpen(params: OpenPositionParams): Promise<void> {
    if (!this.configService.get().enableTrading) {
      tradesSkipped.inc({ reason: 'trading_disabled' });
      logger.info("Skipped opening position (trading disabled)", { symbol: params.symbol });
      return;
    }

    const side = params.shouldBuyToOpen ? "long" : "short";

    logger.debug("Submitting order", {
      symbol: params.symbol,
      side,
      size: params.size,
      leverage: params.leverage,
    });

    const end = tradeExecutionDuration.startTimer({ action: 'open' });

    const result = await this.tradingService.openPosition(
      params.symbol,
      params.shouldBuyToOpen,
      params.size,
      params.leverage
    );

    end();
    tradesExecuted.inc({ action: 'open', symbol: params.symbol });

    await this.prisma.trade.create({
      data: {
        botId: this.botId,
        symbol: params.symbol,
        side,
        size: params.size,
        price: result.price,
        action: "open",
        leverage: params.leverage,
        orderId: result.orderId,
        botBalance: params.botBalance,
      },
    });

    logger.info("Trade persisted", { symbol: params.symbol, orderId: result.orderId });

    const tradeResult: TradeResult = {
      symbol: params.symbol,
      side,
      size: params.size,
      price: String(result.price),
      isOpen: true,
    };

    await this.notifications.sendTradeNotification(tradeResult, params.botBalance);

    logger.info("Opened position", {
      symbol: params.symbol,
      side,
      size: params.size,
      price: result.price,
      leverage: params.leverage,
    });
  }

  async executeClose(params: ClosePositionParams): Promise<void> {
    if (!this.configService.get().enableTrading) {
      tradesSkipped.inc({ reason: 'trading_disabled' });
      logger.info("Skipped closing position (trading disabled)", { symbol: params.symbol });
      return;
    }

    logger.debug("Submitting close order", {
      symbol: params.symbol,
      side: params.side,
      size: params.size,
    });

    const end = tradeExecutionDuration.startTimer({ action: 'close' });

    const result = await this.tradingService.closePosition(
      params.symbol,
      params.size,
      params.isLongPosition
    );

    end();
    tradesExecuted.inc({ action: 'close', symbol: params.symbol });

    const pnl = calculatePnl(
      params.side,
      params.entryPrice,
      result.price,
      params.size
    );

    await this.prisma.trade.create({
      data: {
        botId: this.botId,
        symbol: params.symbol,
        side: params.side,
        size: params.size,
        price: result.price,
        action: "close",
        pnl,
        orderId: result.orderId,
        botBalance: params.botBalance,
      },
    });

    logger.info("Trade persisted", { symbol: params.symbol, orderId: result.orderId });

    const tradeResult: TradeResult = {
      symbol: params.symbol,
      side: params.side,
      size: params.size,
      price: String(result.price),
      isOpen: false,
      pnl,
    };

    await this.notifications.sendTradeNotification(tradeResult, params.botBalance);

    logger.info("Closed position", {
      symbol: params.symbol,
      side: params.side,
      size: params.size,
      price: result.price,
      pnl,
    });
  }
}
