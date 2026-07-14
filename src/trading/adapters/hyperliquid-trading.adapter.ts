import { HttpTransport, InfoClient, ExchangeClient } from "@nktkas/hyperliquid";
import { privateKeyToAccount } from "viem/accounts";
import { Position, OrderResult } from "../types";
import { createLogger } from "../../bot/logger";
import { orderErrors } from "../../metrics/metrics";

interface AssetMeta {
  index: number;
  maxLeverage: number;
  szDecimals: number;
}

interface OrderStatusFilled {
  filled: {
    totalSz: string;
    avgPx: string;
    oid: number;
  };
}

interface OrderStatusResting {
  resting: {
    oid: number;
    px?: string;
  };
}

interface OrderStatusError {
  error: string;
}

type OrderStatus =
  | OrderStatusFilled
  | OrderStatusResting
  | OrderStatusError
  | string;

const DEFAULT_LEVERAGE = 20;
const DEFAULT_SZ_DECIMALS = 4;
const DEFAULT_TICK_SIZE = 0.1;
const SLIPPAGE_BUY_MULTIPLIER = 1.005;
const SLIPPAGE_SELL_MULTIPLIER = 0.995;
const IOC_NO_MATCH_PATTERN = "could not immediately match";

const TICK_SIZE_THRESHOLDS = {
  LEVEL_1: { minPrice: 10000, tickSize: 1.0 },
  LEVEL_2: { minPrice: 1000, tickSize: 0.1 },
  LEVEL_3: { minPrice: 100, tickSize: 0.01 },
  LEVEL_4: { minPrice: 1, tickSize: 0.001 },
  DEFAULT: { tickSize: 0.0001 },
} as const;

const logger = createLogger({ component: "HyperliquidTradingAdapter" });

export class HyperliquidTradingAdapter {
  private infoClient!: InfoClient;
  private exchangeClient!: ExchangeClient;
  private transport!: HttpTransport;
  private assetMetaMap: Map<string, AssetMeta> = new Map();

  constructor(private readonly privateKey: string) {}

  async initialize(): Promise<void> {
    if (!this.privateKey) {
      throw new Error(
        "Private key is required for HyperliquidTradingAdapter. Cannot execute trades without it."
      );
    }

    this.transport = new HttpTransport();
    this.infoClient = new InfoClient({ transport: this.transport });

    const wallet = privateKeyToAccount(this.privateKey as `0x${string}`);
    this.exchangeClient = new ExchangeClient({
      transport: this.transport,
      wallet,
    });
    logger.info("Exchange client initialized");

    await this.loadAssetMeta();
  }

  private async loadAssetMeta(): Promise<void> {
    try {
      const meta = await this.infoClient.meta();
      meta.universe.forEach((asset, index) => {
        this.assetMetaMap.set(asset.name, {
          index,
          maxLeverage: asset.maxLeverage,
          szDecimals: asset.szDecimals,
        });
      });
      logger.info("Loaded asset metadata", { assetCount: this.assetMetaMap.size });
    } catch (error) {
      logger.error("Failed to load asset metadata", error);
    }
  }

  private getAssetIndex(symbol: string): number | undefined {
    return this.assetMetaMap.get(symbol)?.index;
  }

  async getWalletBalance(address: string): Promise<number> {
    const [perpState, spotState] = await Promise.all([
      this.infoClient.clearinghouseState({ user: address as `0x${string}` }),
      this.infoClient.spotClearinghouseState({ user: address as `0x${string}` }),
    ]);

    const perpValue = parseFloat(perpState.marginSummary.accountValue);
    const spotUsdc = spotState.balances.find((b) => b.coin === "USDC");
    const spotValue = spotUsdc ? parseFloat(spotUsdc.total) : 0;

    const totalValue = perpValue + spotValue;
    return totalValue;
  }

  async getUserPositions(address: string): Promise<Position[]> {
    const state = await this.infoClient.clearinghouseState({
      user: address as `0x${string}`,
    });

    return state.assetPositions.map((ap) => {
      const size = parseFloat(ap.position.szi);
      return {
        symbol: ap.position.coin,
        size: Math.abs(size),
        side: size >= 0 ? "long" : ("short" as const),
        entryPrice: parseFloat(ap.position.entryPx),
        positionValue: parseFloat(ap.position.positionValue),
        leverage: ap.position.leverage.value,
        maxLeverage: ap.position.maxLeverage,
      };
    });
  }

  async getPosition(
    address: string,
    symbol: string
  ): Promise<Position | null> {
    const positions = await this.getUserPositions(address);
    return positions.find((p) => p.symbol === symbol) || null;
  }

  async getAllMidPrices(): Promise<Record<string, string>> {
    return this.infoClient.allMids();
  }

  getMaxLeverage(symbol: string): number {
    const assetMeta = this.assetMetaMap.get(symbol);
    if (!assetMeta) {
      logger.warn("Asset not found, using default leverage", { symbol, defaultLeverage: DEFAULT_LEVERAGE });
      return DEFAULT_LEVERAGE;
    }
    return assetMeta.maxLeverage;
  }

  async openPosition(
    symbol: string,
    shouldBuyToOpen: boolean,
    size: number,
    leverage: number
  ): Promise<OrderResult> {
    await this.setLeverage(symbol, leverage, true);
    return this.placeMarketOrder(symbol, shouldBuyToOpen, size, false);
  }

  async closePosition(
    symbol: string,
    size: number,
    isLongPosition: boolean
  ): Promise<OrderResult> {
    return this.placeMarketOrder(symbol, !isLongPosition, size, true);
  }

  private async setLeverage(
    symbol: string,
    leverage: number,
    isCross: boolean
  ): Promise<void> {
    if (!this.exchangeClient) {
      throw new Error(
        "Exchange client not initialized. Call initialize() first or check private key configuration."
      );
    }

    const assetIndex = this.getAssetIndex(symbol);
    if (assetIndex === undefined) {
      throw new Error(`Unknown asset: ${symbol}`);
    }

    await this.exchangeClient.updateLeverage({
      asset: assetIndex,
      isCross,
      leverage,
    });
    logger.info("Set leverage", { symbol, leverage, mode: isCross ? "cross" : "isolated" });
  }

  private async placeMarketOrder(
    symbol: string,
    shouldBuy: boolean,
    size: number,
    reduceOnly: boolean = false
  ): Promise<OrderResult> {
    if (!this.exchangeClient) {
      throw new Error(
        "Exchange client not initialized. Call initialize() first or check private key configuration."
      );
    }

    const assetIndex = this.getAssetIndex(symbol);
    if (assetIndex === undefined) {
      throw new Error(`Unknown asset: ${symbol}`);
    }

    const mids = await this.infoClient.allMids();
    const midPrice = parseFloat(mids[symbol]);
    const slippageMultiplier = shouldBuy
      ? SLIPPAGE_BUY_MULTIPLIER
      : SLIPPAGE_SELL_MULTIPLIER;

    const { szDecimals, tickSize } = await this.getAssetPrecision(symbol);
    const limitPrice = this.roundToTickSize(
      midPrice * slippageMultiplier,
      tickSize
    );
    const formattedSize = this.formatSize(size, szDecimals);

    logger.debug("Order params", {
      symbol,
      assetIndex,
      shouldBuy,
      midPrice,
      limitPrice,
      size: formattedSize,
      reduceOnly,
    });

    const status = await this.executeOrderWithFallback(
      assetIndex,
      shouldBuy,
      limitPrice,
      formattedSize,
      reduceOnly,
      symbol
    );

    const { orderId, price } = this.extractOrderDetails(status, limitPrice);

    logger.info("Order placed", {
      symbol,
      side: shouldBuy ? "BUY" : "SELL",
      size,
      price,
    });

    return {
      orderId: String(orderId),
      price: parseFloat(price),
    };
  }

  private async executeOrderWithFallback(
    assetIndex: number,
    shouldBuy: boolean,
    limitPrice: string,
    formattedSize: string,
    reduceOnly: boolean,
    symbol: string
  ): Promise<OrderStatus> {
    const buildOrder = (tif: "Ioc" | "Gtc") => ({
      orders: [
        {
          a: assetIndex,
          b: shouldBuy,
          p: limitPrice,
          s: formattedSize,
          r: reduceOnly,
          t: { limit: { tif } },
        },
      ],
      grouping: "na" as const,
    });

    const iocResult = await this.exchangeClient.order(buildOrder("Ioc"));
    const iocStatus = iocResult.response.data.statuses[0] as OrderStatus;

    if (this.shouldFallbackToGtc(iocStatus)) {
      logger.warn("IOC order failed to match, retrying with GTC", {
        symbol,
        side: shouldBuy ? "BUY" : "SELL",
        limitPrice,
      });

      const gtcResult = await this.exchangeClient.order(buildOrder("Gtc"));
      const gtcStatus = gtcResult.response.data.statuses[0] as OrderStatus;

      return this.validateOrderStatus(gtcStatus, symbol);
    }

    return this.validateOrderStatus(iocStatus, symbol);
  }

  private shouldFallbackToGtc(status: OrderStatus): boolean {
    if (this.isErrorStatus(status)) {
      return status.error.toLowerCase().includes(IOC_NO_MATCH_PATTERN);
    }
    return false;
  }

  private validateOrderStatus(
    status: OrderStatus,
    symbol: string
  ): OrderStatus {
    if (typeof status === "string") {
      throw new Error(`Order status: ${status}`);
    }

    if (this.isErrorStatus(status)) {
      orderErrors.inc({ symbol });
      logger.error("Exchange rejected order", new Error(status.error), { symbol });
      throw new Error(`Order failed: ${status.error}`);
    }

    return status;
  }

  private getTickSizeFromPrice(markPx: number): number {
    if (markPx >= TICK_SIZE_THRESHOLDS.LEVEL_1.minPrice) {
      return TICK_SIZE_THRESHOLDS.LEVEL_1.tickSize;
    }
    if (markPx >= TICK_SIZE_THRESHOLDS.LEVEL_2.minPrice) {
      return TICK_SIZE_THRESHOLDS.LEVEL_2.tickSize;
    }
    if (markPx >= TICK_SIZE_THRESHOLDS.LEVEL_3.minPrice) {
      return TICK_SIZE_THRESHOLDS.LEVEL_3.tickSize;
    }
    if (markPx >= TICK_SIZE_THRESHOLDS.LEVEL_4.minPrice) {
      return TICK_SIZE_THRESHOLDS.LEVEL_4.tickSize;
    }
    return TICK_SIZE_THRESHOLDS.DEFAULT.tickSize;
  }

  private async getAssetPrecision(
    symbol: string
  ): Promise<{ szDecimals: number; tickSize: number }> {
    const assetMeta = this.assetMetaMap.get(symbol);
    if (!assetMeta) {
      return { szDecimals: DEFAULT_SZ_DECIMALS, tickSize: DEFAULT_TICK_SIZE };
    }

    const szDecimals = assetMeta.szDecimals;
    const metaAndCtxs = await this.infoClient.metaAndAssetCtxs();
    const assetCtx = metaAndCtxs[1][assetMeta.index];

    const tickSize =
      assetCtx && "markPx" in assetCtx
        ? this.getTickSizeFromPrice(parseFloat(assetCtx.markPx))
        : 1.0;

    return { szDecimals, tickSize };
  }

  private roundToTickSize(price: number, tickSize: number): string {
    const rounded = Math.round(price / tickSize) * tickSize;
    const decimals = tickSize < 1 ? Math.ceil(-Math.log10(tickSize)) : 0;
    return rounded.toFixed(decimals);
  }

  private formatSize(size: number, decimals: number): string {
    return size.toFixed(decimals);
  }

  private isErrorStatus(status: OrderStatus): status is OrderStatusError {
    return typeof status === "object" && "error" in status;
  }

  private extractOrderDetails(
    status: OrderStatus,
    fallbackPrice: string
  ): { orderId: number; price: string } {
    if (typeof status === "string" || this.isErrorStatus(status)) {
      throw new Error("Cannot extract details from error status");
    }

    if ("filled" in status && status.filled) {
      return {
        orderId: status.filled.oid,
        price: status.filled.avgPx,
      };
    }

    if ("resting" in status && status.resting) {
      return {
        orderId: status.resting.oid,
        price: status.resting.px || fallbackPrice,
      };
    }

    throw new Error("Order not filled or resting");
  }
}
