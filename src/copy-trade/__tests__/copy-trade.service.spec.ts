import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { CopyTradeService } from "../copy-trade.service";
import type { HyperliquidTradingAdapter } from "../../trading/adapters/hyperliquid-trading.adapter";
import type { NotificationService } from "../../notifications/notification.service";
import type { BotConfigService, BotConfigData } from "../../bot/bot-config.service";
import type { BotEventEmitter } from "../../bot/bot-event-emitter";
import type { PositionSyncService } from "../position-sync.service";
import type { TradeExecutorService } from "../trade-executor.service";
import type { WalletBalanceService } from "../wallet-balance.service";
import type { AggregatedFill } from "../types";
import type { Position } from "../../trading/types";
import { AsyncMutex } from "../../common/async-mutex";

vi.mock("../../bot/logger", () => ({
  createLogger: () => ({
    info: vi.fn(),
    log: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  }),
}));

describe("CopyTradeService", () => {
  let service: CopyTradeService;
  let mockTradingService: HyperliquidTradingAdapter;
  let mockNotifications: NotificationService;
  let mockPositionSync: PositionSyncService;
  let mockTradeExecutor: TradeExecutorService;
  let mockWalletBalance: WalletBalanceService;
  let mockEmitter: BotEventEmitter;
  let mockConfigService: BotConfigService;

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

  beforeEach(() => {
    mockTradingService = {
      initialize: vi.fn(),
      getWalletBalance: vi.fn(),
      getUserPositions: vi.fn(),
      getPosition: vi.fn(),
      getAllMidPrices: vi.fn(),
      getMaxLeverage: vi.fn(),
      openPosition: vi.fn(),
      closePosition: vi.fn(),
    } as unknown as HyperliquidTradingAdapter;

    mockNotifications = {
      sendError: vi.fn(),
    } as unknown as NotificationService;

    mockPositionSync = {
      syncMissingPositions: vi.fn(),
    } as unknown as PositionSyncService;

    mockTradeExecutor = {
      executeOpen: vi.fn(),
      executeClose: vi.fn(),
    } as unknown as TradeExecutorService;

    mockWalletBalance = {
      getBotBalance: vi.fn(),
      getBothBalances: vi.fn(),
      areBothBalancesValid: vi.fn(),
    } as unknown as WalletBalanceService;

    mockEmitter = {} as BotEventEmitter;

    mockConfigService = {
      get: vi.fn(() => mockConfig),
      getBotWalletAddress: vi.fn(() => mockConfig.botWalletAddress),
    } as unknown as BotConfigService;

    service = new CopyTradeService(
      mockTradingService,
      mockNotifications,
      mockPositionSync,
      mockTradeExecutor,
      mockWalletBalance,
      mockEmitter,
      mockConfigService,
      new AsyncMutex()
    );
  });

  describe("initialize", () => {
    it("should initialize when both wallet addresses are configured", async () => {
      // #given
      const copyPositions: Position[] = [];
      const botPositions: Position[] = [];
      const balances = { copyBalance: 1000, botBalance: 500 };
      (mockTradingService.getUserPositions as Mock)
        .mockResolvedValueOnce(copyPositions)
        .mockResolvedValueOnce(botPositions);
      (mockWalletBalance.getBothBalances as Mock).mockResolvedValue(balances);
      (mockWalletBalance.areBothBalancesValid as Mock).mockReturnValue(true);
      (mockTradingService.getAllMidPrices as Mock).mockResolvedValue({});

      // #when
      await service.initialize();

      // #then
      expect(mockTradingService.getUserPositions).toHaveBeenCalledWith("0xCOPY");
    });

    it("should skip initialization when copy wallet address is missing", async () => {
      // #given
      const configWithoutCopy = { ...mockConfig, copyWalletAddress: "" };
      (mockConfigService.get as Mock).mockReturnValue(configWithoutCopy);

      // #when
      await service.initialize();

      // #then
      expect(mockTradingService.getUserPositions).not.toHaveBeenCalled();
    });

    it("should skip initialization when bot wallet address is missing", async () => {
      // #given
      const configWithoutBot = {
        ...mockConfig,
        botWalletAddress: "",
      };
      (mockConfigService.get as Mock).mockReturnValue(configWithoutBot);
      (mockConfigService.getBotWalletAddress as Mock).mockReturnValue("");

      // #when
      await service.initialize();

      // #then
      expect(mockTradingService.getUserPositions).not.toHaveBeenCalled();
    });

    it("should skip sync when balances are invalid", async () => {
      // #given
      const copyPositions: Position[] = [];
      const botPositions: Position[] = [];
      const balances = { copyBalance: 0, botBalance: 500 };
      (mockTradingService.getUserPositions as Mock)
        .mockResolvedValueOnce(copyPositions)
        .mockResolvedValueOnce(botPositions);
      (mockWalletBalance.getBothBalances as Mock).mockResolvedValue(balances);
      (mockWalletBalance.areBothBalancesValid as Mock).mockReturnValue(false);

      // #when
      await service.initialize();

      // #then
      expect(mockPositionSync.syncMissingPositions).not.toHaveBeenCalled();
    });

    it("should_send_error_notification_when_initialize_fails", async () => {
      // #given
      const error = new Error("Sync failed");
      (mockTradingService.getUserPositions as Mock).mockRejectedValue(error);

      // #when
      await service.initialize();

      // #then
      expect(mockNotifications.sendError).toHaveBeenCalledWith(
        "Failed to sync positions on startup",
        error
      );
    });

    it("should call syncMissingPositions with correct parameters", async () => {
      // #given
      const copyPositions: Position[] = [
        {
          symbol: "BTC",
          size: 1,
          side: "long",
          entryPrice: 50000,
          positionValue: 50000,
          leverage: 10,
          maxLeverage: 20,
        },
      ];
      const botPositions: Position[] = [];
      const balances = { copyBalance: 1000, botBalance: 500 };
      const mids = { BTC: "50000" };
      (mockTradingService.getUserPositions as Mock)
        .mockResolvedValueOnce(copyPositions)
        .mockResolvedValueOnce(botPositions);
      (mockWalletBalance.getBothBalances as Mock).mockResolvedValue(balances);
      (mockWalletBalance.areBothBalancesValid as Mock).mockReturnValue(true);
      (mockTradingService.getAllMidPrices as Mock).mockResolvedValue(mids);

      // #when
      await service.initialize();

      // #then
      expect(mockPositionSync.syncMissingPositions).toHaveBeenCalledWith(
        copyPositions,
        botPositions,
        {
          copyBalance: 1000,
          botBalance: 500,
          mids,
        }
      );
    });
  });

  describe("handleAggregatedFill", () => {
    it("should do nothing when not initialized", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 1,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 1,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockWalletBalance.getBotBalance).not.toHaveBeenCalled();
    });

    it("should_send_error_notification_when_fill_processing_fails", async () => {
      // #given
      await service.initialize();
      const error = new Error("Processing failed");
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 1,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 1,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      (mockWalletBalance.getBotBalance as Mock).mockRejectedValue(error);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockNotifications.sendError).toHaveBeenCalledWith(
        "Failed to copy trade",
        error
      );
    });
  });

  describe("open position", () => {
    beforeEach(async () => {
      await service.initialize();
    });

    it("should calculate proportional size and execute open position", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 0.01,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.01,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const balances = { copyBalance: 10000, botBalance: 5000 };
      (mockWalletBalance.getBothBalances as Mock).mockResolvedValue(balances);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(5000);
      (mockTradingService.getMaxLeverage as Mock).mockReturnValue(20);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeOpen).toHaveBeenCalledWith({
        symbol: "BTC",
        shouldBuyToOpen: true,
        size: 0.005,
        leverage: 20,
        botBalance: 5000,
      });
    });

    it("should use fill size directly when wasMinimumAdjusted is true", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 0.001,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.0005,
        fillCount: 1,
        wasMinimumAdjusted: true,
      };
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(500);
      (mockTradingService.getMaxLeverage as Mock).mockReturnValue(20);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeOpen).toHaveBeenCalledWith({
        symbol: "BTC",
        shouldBuyToOpen: true,
        size: 0.001,
        leverage: 20,
        botBalance: 500,
      });
    });

    it("should skip when proportional size is too small", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 0.00001,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.00001,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const balances = { copyBalance: 1000000, botBalance: 10 };
      (mockWalletBalance.getBothBalances as Mock).mockResolvedValue(balances);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(10);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeOpen).not.toHaveBeenCalled();
    });

    it("should skip when insufficient margin", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 0.01,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.01,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const balances = { copyBalance: 10000, botBalance: 5000 };
      (mockWalletBalance.getBothBalances as Mock).mockResolvedValue(balances);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(10);
      (mockTradingService.getMaxLeverage as Mock).mockReturnValue(20);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeOpen).not.toHaveBeenCalled();
    });

    it("should set shouldBuyToOpen to false for sell side", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 0.01,
        side: "sell",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.01,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const balances = { copyBalance: 10000, botBalance: 5000 };
      (mockWalletBalance.getBothBalances as Mock).mockResolvedValue(balances);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(5000);
      (mockTradingService.getMaxLeverage as Mock).mockReturnValue(20);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeOpen).toHaveBeenCalledWith({
        symbol: "BTC",
        shouldBuyToOpen: false,
        size: 0.005,
        leverage: 20,
        botBalance: 5000,
      });
    });

    it("should_send_error_when_insufficient_margin_for_open", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 0.01,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.01,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const balances = { copyBalance: 10000, botBalance: 5000 };
      (mockWalletBalance.getBothBalances as Mock).mockResolvedValue(balances);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(10);
      (mockTradingService.getMaxLeverage as Mock).mockReturnValue(20);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockNotifications.sendError).toHaveBeenCalledWith(
        "Insufficient margin for BTC",
        expect.any(Error)
      );
    });

    it("should apply trade multiplier to size calculation", async () => {
      // #given
      const configWithMultiplier = { ...mockConfig, tradeMultiplier: 2.0 };
      (mockConfigService.get as Mock).mockReturnValue(configWithMultiplier);
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 0.01,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.01,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const balances = { copyBalance: 10000, botBalance: 5000 };
      (mockWalletBalance.getBothBalances as Mock).mockResolvedValue(balances);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(5000);
      (mockTradingService.getMaxLeverage as Mock).mockReturnValue(20);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeOpen).toHaveBeenCalledWith({
        symbol: "BTC",
        shouldBuyToOpen: true,
        size: 0.01,
        leverage: 20,
        botBalance: 5000,
      });
    });
  });

  describe("close position", () => {
    beforeEach(async () => {
      await service.initialize();
    });

    it("should calculate close ratio correctly", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 0.5,
        side: "sell",
        startPosition: 1,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.5,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const botPosition: Position = {
        symbol: "BTC",
        size: 0.5,
        side: "long",
        entryPrice: 49000,
        positionValue: 25000,
        leverage: 10,
        maxLeverage: 20,
      };
      (mockTradingService.getPosition as Mock).mockResolvedValue(botPosition);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(500);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeClose).toHaveBeenCalledWith({
        symbol: "BTC",
        size: 0.25,
        isLongPosition: true,
        entryPrice: 49000,
        side: "long",
        botBalance: 500,
      });
    });

    it("should use originalSize for close ratio when size was adjusted", async () => {
      // #given - master has 100 tokens, closes 10 (10%), but fill.size was inflated to 33.33 by $10 minimum
      const fill: AggregatedFill = {
        symbol: "CHEAP",
        price: 0.3,
        size: 33.33, // inflated by $10 minimum adjustment
        side: "sell",
        startPosition: 100, // master's position
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 10, // actual master close size
        fillCount: 1,
        wasMinimumAdjusted: true,
      };
      const botPosition: Position = {
        symbol: "CHEAP",
        size: 20,
        side: "long",
        entryPrice: 0.35,
        positionValue: 6,
        leverage: 5,
        maxLeverage: 20,
      };
      (mockTradingService.getPosition as Mock).mockResolvedValue(botPosition);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(500);

      // #when
      await service.handleAggregatedFill(fill);

      // #then - should close 10% (2 tokens), NOT 33.33% (6.67 tokens)
      expect(mockTradeExecutor.executeClose).toHaveBeenCalledWith({
        symbol: "CHEAP",
        size: 2, // 20 * (10/100) = 2
        isLongPosition: true,
        entryPrice: 0.35,
        side: "long",
        botBalance: 500,
      });
    });

    it("should cap close ratio at 1.0 when originalSize exceeds startPosition", async () => {
      // #given - edge case: originalSize > startPosition (e.g. rounding or flip-like scenario)
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 1.5,
        side: "sell",
        startPosition: 1,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 1.5,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const botPosition: Position = {
        symbol: "BTC",
        size: 0.5,
        side: "long",
        entryPrice: 49000,
        positionValue: 25000,
        leverage: 10,
        maxLeverage: 20,
      };
      (mockTradingService.getPosition as Mock).mockResolvedValue(botPosition);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(500);

      // #when
      await service.handleAggregatedFill(fill);

      // #then - should close 100% max, not 150%
      expect(mockTradeExecutor.executeClose).toHaveBeenCalledWith({
        symbol: "BTC",
        size: 0.5, // capped at 100%
        isLongPosition: true,
        entryPrice: 49000,
        side: "long",
        botBalance: 500,
      });
    });

    it("should skip when no bot position found", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 0.5,
        side: "sell",
        startPosition: 1,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.5,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      (mockTradingService.getPosition as Mock).mockResolvedValue(null);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeClose).not.toHaveBeenCalled();
    });

    it("should skip when close size is too small", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 0.00001,
        side: "sell",
        startPosition: 1,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.00001,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const botPosition: Position = {
        symbol: "BTC",
        size: 0.001,
        side: "long",
        entryPrice: 49000,
        positionValue: 50,
        leverage: 10,
        maxLeverage: 20,
      };
      (mockTradingService.getPosition as Mock).mockResolvedValue(botPosition);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeClose).not.toHaveBeenCalled();
    });

    it("should handle short position close correctly", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 0.5,
        side: "buy",
        startPosition: -1,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.5,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const botPosition: Position = {
        symbol: "BTC",
        size: 0.5,
        side: "short",
        entryPrice: 51000,
        positionValue: 25500,
        leverage: 10,
        maxLeverage: 20,
      };
      (mockTradingService.getPosition as Mock).mockResolvedValue(botPosition);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(500);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeClose).toHaveBeenCalledWith({
        symbol: "BTC",
        size: 0.25,
        isLongPosition: false,
        entryPrice: 51000,
        side: "short",
        botBalance: 500,
      });
    });

    it("should handle full close with ratio of 1", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 1,
        side: "sell",
        startPosition: 1,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 1,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const botPosition: Position = {
        symbol: "BTC",
        size: 0.5,
        side: "long",
        entryPrice: 49000,
        positionValue: 24500,
        leverage: 10,
        maxLeverage: 20,
      };
      (mockTradingService.getPosition as Mock).mockResolvedValue(botPosition);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(500);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeClose).toHaveBeenCalledWith({
        symbol: "BTC",
        size: 0.5,
        isLongPosition: true,
        entryPrice: 49000,
        side: "long",
        botBalance: 500,
      });
    });

  });

  describe("flip position", () => {
    beforeEach(async () => {
      await service.initialize();
    });

    it("should close entire bot position on flip", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 1.1,
        side: "sell",
        startPosition: 1,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 1.1,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const botPosition: Position = {
        symbol: "BTC",
        size: 0.5,
        side: "long",
        entryPrice: 49000,
        positionValue: 24500,
        leverage: 10,
        maxLeverage: 20,
      };
      (mockTradingService.getPosition as Mock).mockResolvedValue(botPosition);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(500);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeClose).toHaveBeenCalledWith({
        symbol: "BTC",
        size: 0.5,
        isLongPosition: true,
        entryPrice: 49000,
        side: "long",
        botBalance: 500,
      });
    });

    it("should skip when no bot position found on flip", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 1.1,
        side: "sell",
        startPosition: 1,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 1.1,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      (mockTradingService.getPosition as Mock).mockResolvedValue(null);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeClose).not.toHaveBeenCalled();
    });

    it("should handle flip from short to long", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 1.05,
        side: "buy",
        startPosition: -1,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 1.05,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const botPosition: Position = {
        symbol: "BTC",
        size: 0.5,
        side: "short",
        entryPrice: 51000,
        positionValue: 25500,
        leverage: 10,
        maxLeverage: 20,
      };
      (mockTradingService.getPosition as Mock).mockResolvedValue(botPosition);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(500);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeClose).toHaveBeenCalledWith({
        symbol: "BTC",
        size: 0.5,
        isLongPosition: false,
        entryPrice: 51000,
        side: "short",
        botBalance: 500,
      });
    });

    it("should_open_opposite_side_after_close_succeeds_on_flip", async () => {
      // #given — master sells 1.1 from a long of 1, resulting in a short of 0.1
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 1.1,
        side: "sell",
        startPosition: 1,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 1.1,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const botPosition: Position = {
        symbol: "BTC",
        size: 0.5,
        side: "long",
        entryPrice: 49000,
        positionValue: 24500,
        leverage: 10,
        maxLeverage: 20,
      };
      (mockTradingService.getPosition as Mock).mockResolvedValue(botPosition);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(5000);
      (mockWalletBalance.getBothBalances as Mock).mockResolvedValue({
        copyBalance: 10000,
        botBalance: 5000,
      });
      (mockTradingService.getAllMidPrices as Mock).mockResolvedValue({
        BTC: "50000",
      });
      (mockTradingService.getMaxLeverage as Mock).mockReturnValue(20);

      // #when
      await service.handleAggregatedFill(fill);

      // #then — close is called first, then open for the short side
      expect(mockTradeExecutor.executeClose).toHaveBeenCalledWith(
        expect.objectContaining({ symbol: "BTC", isLongPosition: true })
      );
      expect(mockTradeExecutor.executeOpen).toHaveBeenCalledWith(
        expect.objectContaining({ symbol: "BTC", shouldBuyToOpen: false })
      );
    });

    it("should_leave_bot_flat_when_close_succeeds_but_reopen_throws_on_flip", async () => {
      // #given — close succeeds, but executeOpen throws unexpectedly
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 1.1,
        side: "sell",
        startPosition: 1,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 1.1,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const botPosition: Position = {
        symbol: "BTC",
        size: 0.5,
        side: "long",
        entryPrice: 49000,
        positionValue: 24500,
        leverage: 10,
        maxLeverage: 20,
      };
      (mockTradingService.getPosition as Mock).mockResolvedValue(botPosition);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(5000);
      (mockWalletBalance.getBothBalances as Mock).mockResolvedValue({
        copyBalance: 10000,
        botBalance: 5000,
      });
      (mockTradingService.getAllMidPrices as Mock).mockResolvedValue({
        BTC: "50000",
      });
      (mockTradingService.getMaxLeverage as Mock).mockReturnValue(20);
      (mockTradeExecutor.executeOpen as Mock).mockRejectedValue(
        new Error("Exchange rejected order")
      );

      // #when
      await service.handleAggregatedFill(fill);

      // #then — close was called exactly once (bot is now flat), error is notified
      expect(mockTradeExecutor.executeClose).toHaveBeenCalledOnce();
      expect(mockNotifications.sendError).toHaveBeenCalledWith(
        "Failed to copy trade",
        expect.any(Error)
      );
    });

    it("should_close_old_side_but_not_open_new_side_when_insufficient_margin_after_flip", async () => {
      // #given — close succeeds, but botBalance is too low for margin on new side.
      // copyBalance=1000, botBalance=500, price=50000, maxLeverage=1
      // newPositionSize = |1 - 1.1| = 0.1
      // proportionalValue = (0.1*50000 / 1000) * 500 = 2500
      // marginRequired = 2500 / 1 = 2500 > 500 → insufficient_margin
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 1.1,
        side: "sell",
        startPosition: 1,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 1.1,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const botPosition: Position = {
        symbol: "BTC",
        size: 0.5,
        side: "long",
        entryPrice: 49000,
        positionValue: 24500,
        leverage: 10,
        maxLeverage: 1,
      };
      (mockTradingService.getPosition as Mock).mockResolvedValue(botPosition);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(500);
      (mockWalletBalance.getBothBalances as Mock).mockResolvedValue({
        copyBalance: 1000,
        botBalance: 500,
      });
      (mockTradingService.getAllMidPrices as Mock).mockResolvedValue({
        BTC: "50000",
      });
      (mockTradingService.getMaxLeverage as Mock).mockReturnValue(1);

      // #when
      await service.handleAggregatedFill(fill);

      // #then — close was called, open was never called, insufficient margin error is notified
      expect(mockTradeExecutor.executeClose).toHaveBeenCalledOnce();
      expect(mockTradeExecutor.executeOpen).not.toHaveBeenCalled();
      expect(mockNotifications.sendError).toHaveBeenCalledWith(
        expect.stringContaining("Insufficient margin"),
        expect.any(Error)
      );
    });

    it("should_skip_open_and_warn_when_mid_price_missing_after_flip", async () => {
      // #given — close succeeds but mids has no entry for the symbol
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 1.1,
        side: "sell",
        startPosition: 1,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 1.1,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const botPosition: Position = {
        symbol: "BTC",
        size: 0.5,
        side: "long",
        entryPrice: 49000,
        positionValue: 24500,
        leverage: 10,
        maxLeverage: 20,
      };
      (mockTradingService.getPosition as Mock).mockResolvedValue(botPosition);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(5000);
      (mockWalletBalance.getBothBalances as Mock).mockResolvedValue({
        copyBalance: 10000,
        botBalance: 5000,
      });
      (mockTradingService.getAllMidPrices as Mock).mockResolvedValue({});
      (mockTradingService.getMaxLeverage as Mock).mockReturnValue(20);

      // #when
      await service.handleAggregatedFill(fill);

      // #then — close ran (flip), but no open attempted
      expect(mockTradeExecutor.executeClose).toHaveBeenCalledOnce();
      expect(mockTradeExecutor.executeOpen).not.toHaveBeenCalled();
    });

    it("should_open_long_side_when_flipping_from_short_to_long", async () => {
      // #given — master buys 1.1 from a short of -1, resulting in long of 0.1
      const fill: AggregatedFill = {
        symbol: "ETH",
        price: 3000,
        size: 1.1,
        side: "buy",
        startPosition: -1,
        closedPnl: 50,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 1.1,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const botPosition: Position = {
        symbol: "ETH",
        size: 0.5,
        side: "short",
        entryPrice: 3100,
        positionValue: 1550,
        leverage: 5,
        maxLeverage: 20,
      };
      (mockTradingService.getPosition as Mock).mockResolvedValue(botPosition);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(5000);
      (mockWalletBalance.getBothBalances as Mock).mockResolvedValue({
        copyBalance: 10000,
        botBalance: 5000,
      });
      (mockTradingService.getAllMidPrices as Mock).mockResolvedValue({
        ETH: "3000",
      });
      (mockTradingService.getMaxLeverage as Mock).mockReturnValue(20);

      // #when
      await service.handleAggregatedFill(fill);

      // #then — closes the short, then opens the long
      expect(mockTradeExecutor.executeClose).toHaveBeenCalledWith(
        expect.objectContaining({ symbol: "ETH", isLongPosition: false })
      );
      expect(mockTradeExecutor.executeOpen).toHaveBeenCalledWith(
        expect.objectContaining({ symbol: "ETH", shouldBuyToOpen: true })
      );
    });

  });

  describe("calculatePositionSize edge cases", () => {
    beforeEach(async () => {
      await service.initialize();
    });

    it("should handle minimum adjusted fills with direct size usage", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 0.001,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.0001,
        fillCount: 1,
        wasMinimumAdjusted: true,
      };
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(100);
      (mockTradingService.getMaxLeverage as Mock).mockReturnValue(10);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeOpen).toHaveBeenCalledWith({
        symbol: "BTC",
        shouldBuyToOpen: true,
        size: 0.001,
        leverage: 10,
        botBalance: 100,
      });
    });

    it("should handle zero copy balance gracefully", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 0.01,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.01,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const balances = { copyBalance: 0, botBalance: 5000 };
      (mockWalletBalance.getBothBalances as Mock).mockResolvedValue(balances);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(5000);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeOpen).not.toHaveBeenCalled();
    });

    it("should calculate correct proportional size with very small balances", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 0.01,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.01,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const balances = { copyBalance: 100, botBalance: 50 };
      (mockWalletBalance.getBothBalances as Mock).mockResolvedValue(balances);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(50);
      (mockTradingService.getMaxLeverage as Mock).mockReturnValue(20);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeOpen).toHaveBeenCalledWith({
        symbol: "BTC",
        shouldBuyToOpen: true,
        size: 0.005,
        leverage: 20,
        botBalance: 50,
      });
    });

    it("should handle very large fill values", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 100,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 100,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const balances = { copyBalance: 10000000, botBalance: 5000000 };
      (mockWalletBalance.getBothBalances as Mock).mockResolvedValue(balances);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(5000000);
      (mockTradingService.getMaxLeverage as Mock).mockReturnValue(20);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeOpen).toHaveBeenCalledWith({
        symbol: "BTC",
        shouldBuyToOpen: true,
        size: 50,
        leverage: 20,
        botBalance: 5000000,
      });
    });

    it("should handle exact MIN_POSITION_SIZE boundary", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 0.002,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.002,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const balances = { copyBalance: 10000, botBalance: 5000 };
      (mockWalletBalance.getBothBalances as Mock).mockResolvedValue(balances);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(5000);
      (mockTradingService.getMaxLeverage as Mock).mockReturnValue(20);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeOpen).toHaveBeenCalledWith(
        expect.objectContaining({
          symbol: "BTC",
          shouldBuyToOpen: true,
        })
      );
    });

    it("should handle just below MIN_POSITION_SIZE boundary", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 0.00001,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.00001,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const balances = { copyBalance: 10000, botBalance: 10000 };
      (mockWalletBalance.getBothBalances as Mock).mockResolvedValue(balances);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(10000);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeOpen).not.toHaveBeenCalled();
    });
  });

  describe("margin validation edge cases", () => {
    beforeEach(async () => {
      await service.initialize();
    });

    it("should handle exact margin requirement boundary", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 0.01,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.01,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const balances = { copyBalance: 10000, botBalance: 5000 };
      (mockWalletBalance.getBothBalances as Mock).mockResolvedValue(balances);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(12.5);
      (mockTradingService.getMaxLeverage as Mock).mockReturnValue(20);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeOpen).toHaveBeenCalled();
    });

    it("should notify with correct margin values when insufficient", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "ETH",
        price: 3000,
        size: 1,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 1,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const balances = { copyBalance: 10000, botBalance: 5000 };
      (mockWalletBalance.getBothBalances as Mock).mockResolvedValue(balances);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(100);
      (mockTradingService.getMaxLeverage as Mock).mockReturnValue(10);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockNotifications.sendError).toHaveBeenCalledWith(
        "Insufficient margin for ETH",
        expect.objectContaining({
          message: expect.stringContaining("Need $150.00"),
        })
      );
    });

    it("should handle low leverage requiring high margin", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 0.01,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.01,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const balances = { copyBalance: 10000, botBalance: 5000 };
      (mockWalletBalance.getBothBalances as Mock).mockResolvedValue(balances);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(200);
      (mockTradingService.getMaxLeverage as Mock).mockReturnValue(1);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeOpen).not.toHaveBeenCalled();
      expect(mockNotifications.sendError).toHaveBeenCalled();
    });
  });

  describe("processAggregatedFill routing", () => {
    beforeEach(async () => {
      await service.initialize();
    });

    it("should route to open when startPosition is zero and buying", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 0.01,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.01,
        fillCount: 1,
        wasMinimumAdjusted: true,
      };
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(500);
      (mockTradingService.getMaxLeverage as Mock).mockReturnValue(10);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeOpen).toHaveBeenCalled();
      expect(mockTradeExecutor.executeClose).not.toHaveBeenCalled();
    });

    it("should route to open when position size increases", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 0.5,
        side: "buy",
        startPosition: 1,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.5,
        fillCount: 1,
        wasMinimumAdjusted: true,
      };
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(5000);
      (mockTradingService.getMaxLeverage as Mock).mockReturnValue(10);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeOpen).toHaveBeenCalledWith({
        symbol: "BTC",
        shouldBuyToOpen: true,
        size: 0.5,
        leverage: 10,
        botBalance: 5000,
      });
      expect(mockTradeExecutor.executeClose).not.toHaveBeenCalled();
    });

    it("should route to close when position size decreases", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 0.2,
        side: "sell",
        startPosition: 1,
        closedPnl: 50,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.2,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const botPosition: Position = {
        symbol: "BTC",
        size: 0.5,
        side: "long",
        entryPrice: 49000,
        positionValue: 24500,
        leverage: 10,
        maxLeverage: 20,
      };
      (mockTradingService.getPosition as Mock).mockResolvedValue(botPosition);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(500);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeClose).toHaveBeenCalled();
      expect(mockTradeExecutor.executeOpen).not.toHaveBeenCalled();
    });

    it("should route to flip when position crosses zero threshold", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 1,
        side: "sell",
        startPosition: 1,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 1,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const botPosition: Position = {
        symbol: "BTC",
        size: 0.5,
        side: "long",
        entryPrice: 49000,
        positionValue: 24500,
        leverage: 10,
        maxLeverage: 20,
      };
      (mockTradingService.getPosition as Mock).mockResolvedValue(botPosition);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(500);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeClose).toHaveBeenCalledWith(
        expect.objectContaining({ size: 0.5 })
      );
    });

    it("should not route to any action when startPosition is zero and no position logic matches", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 0.00001,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.00001,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const balances = { copyBalance: 1000000, botBalance: 1 };
      (mockWalletBalance.getBothBalances as Mock).mockResolvedValue(balances);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeOpen).not.toHaveBeenCalled();
      expect(mockTradeExecutor.executeClose).not.toHaveBeenCalled();
    });
  });

  describe("error handling and edge cases", () => {
    beforeEach(async () => {
      await service.initialize();
    });

    it("should handle wallet balance fetch error", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 0.01,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.01,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const error = new Error("Failed to fetch balance");
      (mockWalletBalance.getBothBalances as Mock).mockRejectedValue(error);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockNotifications.sendError).toHaveBeenCalledWith(
        "Failed to copy trade",
        error
      );
    });

    it("should handle position fetch error during close", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 0.5,
        side: "sell",
        startPosition: 1,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.5,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const error = new Error("Failed to fetch position");
      (mockTradingService.getPosition as Mock).mockRejectedValue(error);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockNotifications.sendError).toHaveBeenCalledWith(
        "Failed to copy trade",
        error
      );
    });

    it("should handle position fetch error during flip", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 1.1,
        side: "sell",
        startPosition: 1,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 1.1,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const error = new Error("Position service unavailable");
      (mockTradingService.getPosition as Mock).mockRejectedValue(error);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockNotifications.sendError).toHaveBeenCalledWith(
        "Failed to copy trade",
        error
      );
    });

    it("should handle max leverage fetch error", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 0.01,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.01,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const balances = { copyBalance: 10000, botBalance: 5000 };
      const error = new Error("Failed to get max leverage");
      (mockWalletBalance.getBothBalances as Mock).mockResolvedValue(balances);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(5000);
      (mockTradingService.getMaxLeverage as Mock).mockImplementation(() => {
        throw error;
      });

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockNotifications.sendError).toHaveBeenCalledWith(
        "Failed to copy trade",
        error
      );
    });

    it("should handle NaN price in fill", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: NaN,
        size: 0.01,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.01,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const balances = { copyBalance: 10000, botBalance: 5000 };
      (mockWalletBalance.getBothBalances as Mock).mockResolvedValue(balances);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeOpen).not.toHaveBeenCalled();
    });

    it("should handle negative size in fill", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: -0.01,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: -0.01,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const balances = { copyBalance: 10000, botBalance: 5000 };
      (mockWalletBalance.getBothBalances as Mock).mockResolvedValue(balances);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeOpen).not.toHaveBeenCalled();
    });

    it("should handle zero price in fill", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 0,
        size: 0.01,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.01,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const balances = { copyBalance: 10000, botBalance: 5000 };
      (mockWalletBalance.getBothBalances as Mock).mockResolvedValue(balances);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeOpen).not.toHaveBeenCalled();
    });
  });

  describe("close position edge cases", () => {
    beforeEach(async () => {
      await service.initialize();
    });

    it("should handle close with exact ratio of 1.0", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 2.0,
        side: "sell",
        startPosition: 2.0,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 2.0,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const botPosition: Position = {
        symbol: "BTC",
        size: 1.0,
        side: "long",
        entryPrice: 49000,
        positionValue: 49000,
        leverage: 10,
        maxLeverage: 20,
      };
      (mockTradingService.getPosition as Mock).mockResolvedValue(botPosition);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(500);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeClose).toHaveBeenCalledWith(
        expect.objectContaining({ size: 1.0 })
      );
    });

    it("should handle close with very small ratio", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 0.001,
        side: "sell",
        startPosition: 10,
        closedPnl: 5,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.001,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const botPosition: Position = {
        symbol: "BTC",
        size: 5.0,
        side: "long",
        entryPrice: 49000,
        positionValue: 245000,
        leverage: 10,
        maxLeverage: 20,
      };
      (mockTradingService.getPosition as Mock).mockResolvedValue(botPosition);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(5000);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeClose).toHaveBeenCalledWith(
        expect.objectContaining({ size: 0.0005 })
      );
    });

    it("should handle negative startPosition for shorts", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 0.5,
        side: "buy",
        startPosition: -2.0,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.5,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const botPosition: Position = {
        symbol: "BTC",
        size: 1.0,
        side: "short",
        entryPrice: 51000,
        positionValue: 51000,
        leverage: 10,
        maxLeverage: 20,
      };
      (mockTradingService.getPosition as Mock).mockResolvedValue(botPosition);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(500);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeClose).toHaveBeenCalledWith(
        expect.objectContaining({ size: 0.25, side: "short" })
      );
    });

    it("should handle close size at MIN_POSITION_SIZE boundary", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 0.0001,
        side: "sell",
        startPosition: 1,
        closedPnl: 1,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.0001,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const botPosition: Position = {
        symbol: "BTC",
        size: 1.0,
        side: "long",
        entryPrice: 49000,
        positionValue: 49000,
        leverage: 10,
        maxLeverage: 20,
      };
      (mockTradingService.getPosition as Mock).mockResolvedValue(botPosition);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(500);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeClose).toHaveBeenCalled();
    });

    it("should skip close when calculated size just below MIN_POSITION_SIZE", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 0.00001,
        side: "sell",
        startPosition: 1,
        closedPnl: 1,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.00001,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      const botPosition: Position = {
        symbol: "BTC",
        size: 1.0,
        side: "long",
        entryPrice: 49000,
        positionValue: 49000,
        leverage: 10,
        maxLeverage: 20,
      };
      (mockTradingService.getPosition as Mock).mockResolvedValue(botPosition);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeClose).not.toHaveBeenCalled();
    });
  });

  describe("multiple fills and aggregation scenarios", () => {
    beforeEach(async () => {
      await service.initialize();
    });

    it("should handle aggregated fill with multiple fills count", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 0.05,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.05,
        fillCount: 5,
        wasMinimumAdjusted: false,
      };
      const balances = { copyBalance: 10000, botBalance: 5000 };
      (mockWalletBalance.getBothBalances as Mock).mockResolvedValue(balances);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(5000);
      (mockTradingService.getMaxLeverage as Mock).mockReturnValue(20);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeOpen).toHaveBeenCalledWith({
        symbol: "BTC",
        shouldBuyToOpen: true,
        size: 0.025,
        leverage: 20,
        botBalance: 5000,
      });
    });

    it("should handle aggregated fill with closedPnl from multiple trades", async () => {
      // #given
      const fill: AggregatedFill = {
        symbol: "BTC",
        price: 50000,
        size: 0.5,
        side: "sell",
        startPosition: 1,
        closedPnl: 500,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.5,
        fillCount: 3,
        wasMinimumAdjusted: false,
      };
      const botPosition: Position = {
        symbol: "BTC",
        size: 0.5,
        side: "long",
        entryPrice: 49000,
        positionValue: 24500,
        leverage: 10,
        maxLeverage: 20,
      };
      (mockTradingService.getPosition as Mock).mockResolvedValue(botPosition);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(500);

      // #when
      await service.handleAggregatedFill(fill);

      // #then
      expect(mockTradeExecutor.executeClose).toHaveBeenCalled();
    });
  });

  describe("initialization edge cases", () => {
    it("should handle empty wallet address strings", async () => {
      // #given
      const emptyConfig = {
        ...mockConfig,
        copyWalletAddress: "",
        botWalletAddress: "",
      };
      (mockConfigService.get as Mock).mockReturnValue(emptyConfig);
      (mockConfigService.getBotWalletAddress as Mock).mockReturnValue("");

      // #when
      await service.initialize();

      // #then
      expect(mockTradingService.getUserPositions).not.toHaveBeenCalled();
      expect(mockPositionSync.syncMissingPositions).not.toHaveBeenCalled();
    });

    it("should handle undefined wallet addresses", async () => {
      // #given
      const undefinedConfig = {
        ...mockConfig,
        copyWalletAddress: undefined as unknown as string,
      };
      (mockConfigService.get as Mock).mockReturnValue(undefinedConfig);

      // #when
      await service.initialize();

      // #then
      expect(mockTradingService.getUserPositions).not.toHaveBeenCalled();
    });

    it("should handle getAllMidPrices error during sync", async () => {
      // #given
      const copyPositions: Position[] = [];
      const botPositions: Position[] = [];
      const balances = { copyBalance: 1000, botBalance: 500 };
      const error = new Error("Mid prices unavailable");
      (mockTradingService.getUserPositions as Mock)
        .mockResolvedValueOnce(copyPositions)
        .mockResolvedValueOnce(botPositions);
      (mockWalletBalance.getBothBalances as Mock).mockResolvedValue(balances);
      (mockWalletBalance.areBothBalancesValid as Mock).mockReturnValue(true);
      (mockTradingService.getAllMidPrices as Mock).mockRejectedValue(error);

      // #when
      await service.initialize();

      // #then
      expect(mockNotifications.sendError).toHaveBeenCalledWith(
        "Failed to sync positions on startup",
        error
      );
    });

    it("should handle invalid balances with zero copy balance", async () => {
      // #given
      const copyPositions: Position[] = [];
      const botPositions: Position[] = [];
      const balances = { copyBalance: 0, botBalance: 0 };
      (mockTradingService.getUserPositions as Mock)
        .mockResolvedValueOnce(copyPositions)
        .mockResolvedValueOnce(botPositions);
      (mockWalletBalance.getBothBalances as Mock).mockResolvedValue(balances);
      (mockWalletBalance.areBothBalancesValid as Mock).mockReturnValue(false);

      // #when
      await service.initialize();

      // #then
      expect(mockTradingService.getAllMidPrices).not.toHaveBeenCalled();
      expect(mockPositionSync.syncMissingPositions).not.toHaveBeenCalled();
    });
  });

  describe("concurrent fill serialization", () => {
    const makeFill = (symbol: string): AggregatedFill => ({
      symbol,
      price: 50000,
      size: 0.01,
      side: "buy",
      startPosition: 0,
      closedPnl: 0,
      timestamp: Date.now(),
      isSnapshot: false,
      originalSize: 0.01,
      fillCount: 1,
      wasMinimumAdjusted: false,
    });

    const createDeferred = <T,>() => {
      let resolve!: (value: T) => void;
      const promise = new Promise<T>((r) => {
        resolve = r;
      });
      return { promise, resolve };
    };

    it("should_serialize_concurrent_fills_for_same_bot", async () => {
      // #given
      await service.initialize();
      const balances = { copyBalance: 10000, botBalance: 5000 };
      (mockWalletBalance.getBothBalances as Mock).mockResolvedValue(balances);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(5000);
      (mockTradingService.getMaxLeverage as Mock).mockReturnValue(20);

      const firstGate = createDeferred<void>();
      const secondGate = createDeferred<void>();
      const events: string[] = [];

      (mockTradeExecutor.executeOpen as Mock).mockImplementation(
        async ({ symbol }: { symbol: string }) => {
          events.push(`submit:${symbol}`);
          if (symbol === "BTC") await firstGate.promise;
          else await secondGate.promise;
          events.push(`done:${symbol}`);
        }
      );

      const originalGetBotBalance = mockWalletBalance.getBotBalance as Mock;
      originalGetBotBalance.mockImplementation(async () => {
        events.push("balance_read");
        return 5000;
      });

      // #when
      const firstFill = service.handleAggregatedFill(makeFill("BTC"));
      const secondFill = service.handleAggregatedFill(makeFill("ETH"));

      await new Promise((r) => setTimeout(r, 10));
      firstGate.resolve();
      await new Promise((r) => setTimeout(r, 10));
      secondGate.resolve();

      await Promise.all([firstFill, secondFill]);

      // #then
      expect(events).toEqual([
        "balance_read",
        "submit:BTC",
        "done:BTC",
        "balance_read",
        "submit:ETH",
        "done:ETH",
      ]);
    });

    it("should_allow_concurrent_fills_across_different_bots", async () => {
      // #given
      await service.initialize();
      const balances = { copyBalance: 10000, botBalance: 5000 };
      (mockWalletBalance.getBothBalances as Mock).mockResolvedValue(balances);
      (mockWalletBalance.getBotBalance as Mock).mockResolvedValue(5000);
      (mockTradingService.getMaxLeverage as Mock).mockReturnValue(20);

      const otherConfig: BotConfigData = {
        ...mockConfig,
        id: "other-bot",
      };
      const otherConfigService = {
        get: vi.fn(() => otherConfig),
        getBotWalletAddress: vi.fn(() => otherConfig.botWalletAddress),
      } as unknown as BotConfigService;

      const otherService = new CopyTradeService(
        mockTradingService,
        mockNotifications,
        mockPositionSync,
        mockTradeExecutor,
        mockWalletBalance,
        mockEmitter,
        otherConfigService,
        new AsyncMutex()
      );
      await otherService.initialize();

      const firstGate = createDeferred<void>();
      const events: string[] = [];

      (mockTradeExecutor.executeOpen as Mock).mockImplementation(
        async ({ symbol }: { symbol: string }) => {
          events.push(`submit:${symbol}`);
          if (symbol === "BTC") await firstGate.promise;
          events.push(`done:${symbol}`);
        }
      );

      // #when
      const firstFill = service.handleAggregatedFill(makeFill("BTC"));
      const secondFill = otherService.handleAggregatedFill(makeFill("ETH"));

      await new Promise((r) => setTimeout(r, 10));
      const ethCompletedBeforeBtc = events.includes("done:ETH");
      firstGate.resolve();

      await Promise.all([firstFill, secondFill]);

      // #then
      expect(ethCompletedBeforeBtc).toBe(true);
      expect(events).toContain("done:BTC");
    });
  });
});
