import type { Fill } from "../trading/types";
import type { HyperliquidTradingAdapter } from "../trading/adapters/hyperliquid-trading.adapter";
import { NotificationService } from "../notifications/notification.service";
import { BotConfigService } from "../bot/bot-config.service";
import { BotEventEmitter } from "../bot/bot-event-emitter";
import type { AggregatedFill } from "./types";
import { isOpeningPosition } from "./position.utils";
import { MIN_ORDER_VALUE_USD } from "./trade.constants";
import { createLogger } from "../bot/logger";
import { fillsAggregated, aggregationConflicts } from "../metrics/metrics";

const logger = createLogger({ component: "OrderAggregatorService" });

type OrderType = "open" | "close";

interface AggregatedOrder {
  symbol: string;
  side: "buy" | "sell";
  type: OrderType;
  totalSize: number;
  fills: Fill[];
  latestPrice: number;
  firstStartPosition: number;
  totalClosedPnl: number;
  isOpen: boolean;
  timer: ReturnType<typeof setTimeout> | null;
}

const oppositeSide = (side: "buy" | "sell"): "buy" | "sell" =>
  side === "buy" ? "sell" : "buy";

const orderKey = (symbol: string, side: string, type: OrderType): string =>
  `${symbol}:${side}:${type}`;

export class OrderAggregatorService {
  private orderCache = new Map<string, AggregatedOrder>();

  constructor(
    private readonly emitter: BotEventEmitter,
    private readonly tradingService: HyperliquidTradingAdapter,
    private readonly notifications: NotificationService,
    private readonly configService: BotConfigService
  ) {
    this.emitter.onReconnect(() => this.handleReconnect());
  }

  private handleReconnect(): void {
    const pending = this.orderCache.size;
    if (pending > 0) {
      logger.info("Reconnect detected, preserving pending aggregations", {
        pendingOrders: pending,
      });
    }
  }

  reset(): void {
    const pendingCount = this.orderCache.size;
    for (const order of this.orderCache.values()) {
      if (order.timer) {
        clearTimeout(order.timer);
      }
    }
    this.orderCache.clear();

    if (pendingCount > 0) {
      logger.info("Reset aggregation state on reconnect", { droppedOrders: pendingCount });
    }
  }

  handleFill(fill: Fill): void {
    if (fill.isSnapshot) {
      logger.debug("Ignoring snapshot fill", { symbol: fill.symbol });
      return;
    }

    this.aggregateFill(fill).catch((error) => {
      logger.error("Error during fill aggregation", error, { symbol: fill.symbol });
    });
  }

  async flush(): Promise<void> {
    const keys = Array.from(this.orderCache.keys());

    for (const key of keys) {
      const order = this.orderCache.get(key);
      if (order?.timer) {
        clearTimeout(order.timer);
        order.timer = null;
      }
    }

    const sharedMids = keys.length > 0
      ? await this.tradingService.getAllMidPrices().catch(() => null)
      : null;

    await Promise.allSettled(
      keys.map((key) => this.executeAggregatedOrder(key, sharedMids ?? undefined))
    );
    this.orderCache.clear();
  }

  destroy(): void {
    for (const order of this.orderCache.values()) {
      if (order.timer) {
        clearTimeout(order.timer);
      }
    }
    this.orderCache.clear();
  }

  private async aggregateFill(fill: Fill): Promise<void> {
    const existingForSymbol = this.findExistingOrderForSymbol(
      fill.symbol,
      fill.side
    );

    if (existingForSymbol) {
      this.addToExistingOrder(existingForSymbol, fill);
      return;
    }

    await this.handleConflictingOrders(fill);
    this.createNewAggregation(fill);
  }

  private getOrderTypeForFill(fill: Fill): OrderType {
    return isOpeningPosition(fill) ? "open" : "close";
  }

  private addToExistingOrder(
    [key, order]: [string, AggregatedOrder],
    fill: Fill
  ): void {
    order.totalSize += fill.size;
    order.fills.push(fill);
    order.latestPrice = fill.price;
    order.totalClosedPnl += fill.closedPnl;

    this.resetTimer(order, key);

    logger.info("Aggregated fill", {
      symbol: fill.symbol,
      side: fill.side,
      totalSize: order.totalSize,
      fillCount: order.fills.length,
    });
  }

  private resetTimer(order: AggregatedOrder, key: string): void {
    if (order.timer) {
      clearTimeout(order.timer);
    }
    order.timer = setTimeout(
      () => this.executeAggregatedOrder(key),
      this.configService.get().debounceMs
    );
  }

  private async handleConflictingOrders(fill: Fill): Promise<void> {
    const conflictingOrder = this.findConflictingOrder(fill.symbol, fill.side);
    if (conflictingOrder) {
      const [conflictingKey] = conflictingOrder;
      aggregationConflicts.inc({ symbol: fill.symbol });
      logger.info("Conflicting order detected, executing pending aggregation", { symbol: fill.symbol });
      await this.executeAggregatedOrder(conflictingKey);
    }
  }

  private createNewAggregation(fill: Fill): void {
    const isOpening = isOpeningPosition(fill);
    const orderType: OrderType = isOpening ? "open" : "close";
    const key = orderKey(fill.symbol, fill.side, orderType);

    const newOrder: AggregatedOrder = {
      symbol: fill.symbol,
      side: fill.side,
      type: orderType,
      totalSize: fill.size,
      fills: [fill],
      latestPrice: fill.price,
      firstStartPosition: fill.startPosition,
      totalClosedPnl: fill.closedPnl,
      isOpen: isOpening,
      timer: setTimeout(
        () => this.executeAggregatedOrder(key),
        this.configService.get().debounceMs
      ),
    };
    this.orderCache.set(key, newOrder);

    logger.info("Started aggregation", {
      symbol: fill.symbol,
      side: fill.side,
      type: isOpening ? "open" : "close",
    });
  }

  private findExistingOrderForSymbol(
    symbol: string,
    side: string
  ): [string, AggregatedOrder] | null {
    const openKey = orderKey(symbol, side, "open");
    const openOrder = this.orderCache.get(openKey);
    if (openOrder) return [openKey, openOrder];

    const closeKey = orderKey(symbol, side, "close");
    const closeOrder = this.orderCache.get(closeKey);
    if (closeOrder) return [closeKey, closeOrder];

    return null;
  }

  private findConflictingOrder(
    symbol: string,
    side: "buy" | "sell"
  ): [string, AggregatedOrder] | null {
    const opposite = oppositeSide(side);
    const openKey = orderKey(symbol, opposite, "open");
    const openOrder = this.orderCache.get(openKey);
    if (openOrder) return [openKey, openOrder];

    const closeKey = orderKey(symbol, opposite, "close");
    const closeOrder = this.orderCache.get(closeKey);
    if (closeOrder) return [closeKey, closeOrder];

    return null;
  }

  private async adjustOrderSize(
    order: AggregatedOrder,
    currentPrice: number
  ): Promise<{ finalSize: number; wasAdjusted: boolean }> {
    const totalValue = order.totalSize * currentPrice;

    if (totalValue >= MIN_ORDER_VALUE_USD) {
      return { finalSize: order.totalSize, wasAdjusted: false };
    }

    const finalSize = MIN_ORDER_VALUE_USD / currentPrice;

    logger.info("Adjusting order to minimum", {
      symbol: order.symbol,
      originalValue: totalValue,
      adjustedValue: MIN_ORDER_VALUE_USD,
    });

    await this.notifications.sendMessage(
      `\u26A0\uFE0F *Order Adjusted*\n` +
        `${order.symbol}: Aggregated value ($${totalValue.toFixed(2)}) below $${MIN_ORDER_VALUE_USD} minimum.\n` +
        `Executing at $${MIN_ORDER_VALUE_USD} instead.`
    );

    return { finalSize, wasAdjusted: true };
  }

  private createAggregatedFill(
    order: AggregatedOrder,
    currentPrice: number,
    finalSize: number,
    wasAdjusted: boolean
  ): AggregatedFill {
    return {
      symbol: order.symbol,
      price: currentPrice,
      size: finalSize,
      side: order.side,
      startPosition: order.firstStartPosition,
      closedPnl: order.totalClosedPnl,
      timestamp: Date.now(),
      isSnapshot: false,
      originalSize: order.totalSize,
      fillCount: order.fills.length,
      wasMinimumAdjusted: wasAdjusted,
    };
  }

  private async executeAggregatedOrder(
    key: string,
    sharedMids?: Record<string, string>
  ): Promise<void> {
    const order = this.orderCache.get(key);
    if (!order) return;

    this.cleanupOrder(key, order);

    try {
      await this.processAndEmitAggregation(order, sharedMids);
    } catch (error) {
      await this.handleAggregationError(order.symbol, error);
    }
  }

  private cleanupOrder(key: string, order: AggregatedOrder): void {
    this.orderCache.delete(key);
    if (order.timer) {
      clearTimeout(order.timer);
    }
    logger.debug("Cleaned up aggregation", { symbol: order.symbol, key });
  }

  private async processAndEmitAggregation(
    order: AggregatedOrder,
    sharedMids?: Record<string, string>
  ): Promise<void> {
    const mids = sharedMids ?? (await this.tradingService.getAllMidPrices());
    const currentPrice = parseFloat(mids[order.symbol]);

    if (!Number.isFinite(currentPrice)) {
      logger.warn("Skipping aggregated fill: mid price unavailable", { symbol: order.symbol });
      return;
    }

    const { finalSize, wasAdjusted } = order.isOpen
      ? await this.adjustOrderSize(order, currentPrice)
      : { finalSize: order.totalSize, wasAdjusted: false };

    const aggregatedFill = this.createAggregatedFill(
      order,
      currentPrice,
      finalSize,
      wasAdjusted
    );

    logger.info("Emitting aggregated fill", {
      symbol: order.symbol,
      side: order.side,
      size: finalSize,
      fillCount: order.fills.length,
      adjusted: wasAdjusted,
    });

    this.emitter.emitAggregatedFill(aggregatedFill);
    fillsAggregated.inc({ symbol: order.symbol });
  }

  private async handleAggregationError(
    symbol: string,
    error: unknown
  ): Promise<void> {
    logger.error("Failed to execute aggregated order", error, { symbol });
    await this.notifications.sendError(
      `Failed to process aggregated order: ${symbol}`,
      error
    );
  }
}
