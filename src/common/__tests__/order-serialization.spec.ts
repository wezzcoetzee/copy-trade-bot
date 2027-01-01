import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { AsyncMutex } from "../async-mutex";
import { CopyTradeService } from "../../copy-trade/copy-trade.service";
import { PositionRebalanceService } from "../../api/position-rebalance.service";
import { PositionCloseService } from "../../api/position-close.service";
import type { HyperliquidTradingAdapter } from "../../trading/adapters/hyperliquid-trading.adapter";
import type { NotificationService } from "../../notifications/notification.service";
import type { BotConfigService, BotConfigData } from "../../bot/bot-config.service";
import type { BotEventEmitter } from "../../bot/bot-event-emitter";
import type { PositionSyncService } from "../../copy-trade/position-sync.service";
import type { TradeExecutorService } from "../../copy-trade/trade-executor.service";
import type { WalletBalanceService } from "../../copy-trade/wallet-balance.service";
import type { AggregatedFill } from "../../copy-trade/types";
import type { Position } from "../../trading/types";

vi.mock("../../bot/logger", () => ({
  createLogger: () => ({
    info: vi.fn(),
    log: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  }),
}));

const mockConfig: BotConfigData = {
  id: "singleton",
  copyWalletAddress: "0xCOPY",
  botWalletAddress: "0xBOT",
  tradeMultiplier: 1.0,
  debounceMs: 5000,
  enableTrading: true,
  name: "Test bot",
  discordWebhookUrl: "",
  enableDiscord: false,
  enabled: true,
};

describe("order placement serialization across services", () => {
  let mutex: AsyncMutex;
  let active: number;
  let maxConcurrent: number;
  let mockTradingService: HyperliquidTradingAdapter;
  let mockConfigService: BotConfigService;
  let mockNotifications: NotificationService;

  const trackedOrder = async () => {
    active += 1;
    maxConcurrent = Math.max(maxConcurrent, active);
    await new Promise((resolve) => setTimeout(resolve, 10));
    active -= 1;
    return { orderId: "1", price: 100 };
  };

  beforeEach(() => {
    mutex = new AsyncMutex();
    active = 0;
    maxConcurrent = 0;

    mockTradingService = {
      initialize: vi.fn(),
      getWalletBalance: vi.fn().mockResolvedValue(1000),
      getUserPositions: vi.fn().mockResolvedValue([]),
      getPosition: vi.fn(),
      getAllMidPrices: vi.fn().mockResolvedValue({ BTC: "100" }),
      getMaxLeverage: vi.fn().mockReturnValue(50),
      openPosition: vi.fn(trackedOrder),
      closePosition: vi.fn(trackedOrder),
    } as unknown as HyperliquidTradingAdapter;

    mockConfigService = {
      get: vi.fn(() => mockConfig),
      getBotWalletAddress: vi.fn(() => mockConfig.botWalletAddress),
    } as unknown as BotConfigService;

    mockNotifications = {
      sendError: vi.fn(),
      sendMessage: vi.fn(),
    } as unknown as NotificationService;
  });

  it("should_not_run_rebalance_orders_and_fill_orders_concurrently", async () => {
    const copyPosition: Position = {
      symbol: "BTC",
      side: "long",
      size: 1,
      entryPrice: 100,
      positionValue: 100,
      leverage: 50,
      maxLeverage: 50,
    };

    (mockTradingService.getUserPositions as Mock)
      .mockResolvedValueOnce([copyPosition])
      .mockResolvedValueOnce([]);

    const mockTradeExecutor = {
      executeOpen: vi.fn(trackedOrder),
      executeClose: vi.fn(trackedOrder),
    } as unknown as TradeExecutorService;

    const mockWalletBalance = {
      getBotBalance: vi.fn().mockResolvedValue(1000),
      getBothBalances: vi.fn().mockResolvedValue({ copyBalance: 1000, botBalance: 1000 }),
      areBothBalancesValid: vi.fn().mockReturnValue(true),
    } as unknown as WalletBalanceService;

    const copyTrade = new CopyTradeService(
      mockTradingService,
      mockNotifications,
      {} as PositionSyncService,
      mockTradeExecutor,
      mockWalletBalance,
      {} as BotEventEmitter,
      mockConfigService,
      mutex
    );
    await copyTrade.initialize();

    const rebalance = new PositionRebalanceService(
      mockTradingService,
      mockNotifications,
      mockConfigService,
      mutex
    );

    const fill: AggregatedFill = {
      symbol: "BTC",
      side: "buy",
      size: 1,
      originalSize: 1,
      price: 100,
      startPosition: 0,
      fillCount: 1,
      wasMinimumAdjusted: false,
      closedPnl: 0,
      timestamp: Date.now(),
      isSnapshot: false,
    };

    await Promise.all([
      copyTrade.handleAggregatedFill(fill),
      rebalance.rebalancePositions(false, true, "auto"),
    ]);

    expect(maxConcurrent).toBe(1);
  });

  it("should_not_run_close_all_orders_and_fill_orders_concurrently", async () => {
    const botPosition: Position = {
      symbol: "BTC",
      side: "long",
      size: 1,
      entryPrice: 100,
      positionValue: 100,
      leverage: 50,
      maxLeverage: 50,
    };

    (mockTradingService.getUserPositions as Mock).mockResolvedValue([botPosition]);

    const mockTradeExecutor = {
      executeOpen: vi.fn(trackedOrder),
      executeClose: vi.fn(trackedOrder),
    } as unknown as TradeExecutorService;

    const mockWalletBalance = {
      getBotBalance: vi.fn().mockResolvedValue(1000),
      getBothBalances: vi.fn().mockResolvedValue({ copyBalance: 1000, botBalance: 1000 }),
      areBothBalancesValid: vi.fn().mockReturnValue(true),
    } as unknown as WalletBalanceService;

    const copyTrade = new CopyTradeService(
      mockTradingService,
      mockNotifications,
      {} as PositionSyncService,
      mockTradeExecutor,
      mockWalletBalance,
      {} as BotEventEmitter,
      mockConfigService,
      mutex
    );

    Object.defineProperty(copyTrade, "isInitialized", { value: true });

    const close = new PositionCloseService(
      mockTradingService,
      mockConfig.botWalletAddress,
      mutex
    );

    const fill: AggregatedFill = {
      symbol: "BTC",
      side: "buy",
      size: 1,
      originalSize: 1,
      price: 100,
      startPosition: 0,
      fillCount: 1,
      wasMinimumAdjusted: false,
      closedPnl: 0,
      timestamp: Date.now(),
      isSnapshot: false,
    };

    await Promise.all([
      copyTrade.handleAggregatedFill(fill),
      close.closeAllPositions(),
    ]);

    expect(maxConcurrent).toBe(1);
  });
});
