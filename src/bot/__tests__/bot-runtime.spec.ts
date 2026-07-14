import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { Bot, PrismaClient } from "../../../generated/prisma/client";
import { BotRuntime } from "../bot-runtime";

vi.mock("../bot-config.service");
vi.mock("../bot-event-emitter");
vi.mock("../logger", () => ({
  createLogger: vi.fn(() => ({
    info: vi.fn(),
    log: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  })),
}));
vi.mock("../../trading/adapters/hyperliquid-trading.adapter");
vi.mock("../../trading/adapters/hyperliquid-websocket.adapter");
vi.mock("../../notifications/notification.service");
vi.mock("../../copy-trade/order-aggregator.service");
vi.mock("../../copy-trade/copy-trade.service");
vi.mock("../../copy-trade/trade-executor.service");
vi.mock("../../copy-trade/wallet-balance.service");
vi.mock("../../copy-trade/position-sync.service");
vi.mock("../../api/position-close.service");
vi.mock("../../api/position-rebalance.service");
vi.mock("../../lib/encryption", () => ({
  decrypt: vi.fn((v: string) => v),
}));
vi.mock("../../metrics/metrics", () => ({
  botRunning: { labels: vi.fn(() => ({ set: vi.fn() })) },
}));

import { BotConfigService } from "../bot-config.service";
import { BotEventEmitter } from "../bot-event-emitter";
import { HyperliquidTradingAdapter } from "../../trading/adapters/hyperliquid-trading.adapter";
import { HyperliquidWebsocketAdapter } from "../../trading/adapters/hyperliquid-websocket.adapter";
import { NotificationService } from "../../notifications/notification.service";
import { OrderAggregatorService } from "../../copy-trade/order-aggregator.service";
import { CopyTradeService } from "../../copy-trade/copy-trade.service";
import { TradeExecutorService } from "../../copy-trade/trade-executor.service";
import { WalletBalanceService } from "../../copy-trade/wallet-balance.service";
import { PositionSyncService } from "../../copy-trade/position-sync.service";
import { PositionCloseService } from "../../api/position-close.service";
import { PositionRebalanceService } from "../../api/position-rebalance.service";
import { AsyncMutex } from "../../common/async-mutex";
import { decrypt } from "../../lib/encryption";

describe("BotRuntime", () => {
  let mockPrisma: PrismaClient;
  let mockBot: Bot;
  let mockConfigService: {
    loadFromBot: ReturnType<typeof vi.fn>;
    getBotWalletAddress: ReturnType<typeof vi.fn>;
  };
  let mockEmitter: {
    onFill: ReturnType<typeof vi.fn>;
    onAggregatedFill: ReturnType<typeof vi.fn>;
    removeAllListeners: ReturnType<typeof vi.fn>;
  };
  let mockTradingService: {
    initialize: ReturnType<typeof vi.fn>;
  };
  let mockWebsocketService: {
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  };
  let mockOrderAggregator: {
    handleFill: ReturnType<typeof vi.fn>;
    flush: ReturnType<typeof vi.fn>;
    destroy: ReturnType<typeof vi.fn>;
  };
  let mockCopyTradeService: {
    handleAggregatedFill: ReturnType<typeof vi.fn>;
    initialize: ReturnType<typeof vi.fn>;
  };

  const createMockConfig = () => ({
    id: "bot-123",
    name: "Test Bot",
    copyWalletAddress: "0xcopy123",
    botWalletAddress: "0xbot456",
    tradeMultiplier: 0.5,
    debounceMs: 5000,
    enableTrading: true,
    discordWebhookUrl: "",
    enableDiscord: false,
    enabled: true,
  });

  const createBot = (overrides: Partial<Bot> = {}): Bot =>
    ({
      id: "bot-123",
      name: "Test Bot",
      encryptedPrivateKey: "0xprivatekey",
      copyWalletAddress: "0xcopy123",
      tradeMultiplier: 0.5,
      debounceMs: 5000,
      enableTrading: true,
      discordWebhookUrl: "",
      enableDiscord: false,
      enabled: true,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...overrides,
    } as Bot);

  beforeEach(() => {
    mockPrisma = {
      bot: { findUniqueOrThrow: vi.fn() },
    } as unknown as PrismaClient;

    mockBot = createBot();

    mockConfigService = {
      loadFromBot: vi.fn().mockReturnValue(createMockConfig()),
      getBotWalletAddress: vi.fn().mockReturnValue("0xbot456"),
    };

    mockEmitter = {
      onFill: vi.fn(),
      onAggregatedFill: vi.fn(),
      removeAllListeners: vi.fn(),
    };

    mockTradingService = {
      initialize: vi.fn().mockResolvedValue(undefined),
    };

    mockWebsocketService = {
      connect: vi.fn().mockResolvedValue(undefined),
      disconnect: vi.fn().mockResolvedValue(undefined),
    };

    mockOrderAggregator = {
      handleFill: vi.fn(),
      flush: vi.fn().mockResolvedValue(undefined),
      destroy: vi.fn(),
    };

    mockCopyTradeService = {
      handleAggregatedFill: vi.fn(),
      initialize: vi.fn().mockResolvedValue(undefined),
    };

    vi.mocked(BotConfigService).mockImplementation(function (this: unknown) {
      return mockConfigService as unknown as BotConfigService;
    });
    vi.mocked(BotEventEmitter).mockImplementation(function (this: unknown) {
      return mockEmitter as unknown as BotEventEmitter;
    });
    vi.mocked(HyperliquidTradingAdapter).mockImplementation(function (this: unknown) {
      return mockTradingService as unknown as HyperliquidTradingAdapter;
    });
    vi.mocked(HyperliquidWebsocketAdapter).mockImplementation(function (this: unknown) {
      return mockWebsocketService as unknown as HyperliquidWebsocketAdapter;
    });
    vi.mocked(NotificationService).mockImplementation(function (this: unknown) {
      return {} as unknown as NotificationService;
    });
    vi.mocked(OrderAggregatorService).mockImplementation(function (this: unknown) {
      return mockOrderAggregator as unknown as OrderAggregatorService;
    });
    vi.mocked(CopyTradeService).mockImplementation(function (this: unknown) {
      return mockCopyTradeService as unknown as CopyTradeService;
    });
    vi.mocked(TradeExecutorService).mockImplementation(function (this: unknown) {
      return {} as unknown as TradeExecutorService;
    });
    vi.mocked(WalletBalanceService).mockImplementation(function (this: unknown) {
      return {} as unknown as WalletBalanceService;
    });
    vi.mocked(PositionSyncService).mockImplementation(function (this: unknown) {
      return {} as unknown as PositionSyncService;
    });
    vi.mocked(PositionCloseService).mockImplementation(function (this: unknown) {
      return {} as unknown as PositionCloseService;
    });
    vi.mocked(PositionRebalanceService).mockImplementation(function (this: unknown) {
      return {} as unknown as PositionRebalanceService;
    });

    vi.mocked(decrypt).mockImplementation((v: string) => v);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe("constructor", () => {
    it("should_initialize_with_bot_id_and_name", () => {
      // #when
      const runtime = new BotRuntime(mockPrisma, mockBot);

      // #then
      expect(runtime.botId).toBe("bot-123");
      expect(runtime.botName).toBe("Test Bot");
    });

    it("should_initialize_config_service_with_prisma_and_bot_id", () => {
      // #when
      new BotRuntime(mockPrisma, mockBot);

      // #then
      expect(BotConfigService).toHaveBeenCalledWith(mockPrisma, "bot-123");
    });

    it("should_initialize_event_emitter", () => {
      // #when
      new BotRuntime(mockPrisma, mockBot);

      // #then
      expect(BotEventEmitter).toHaveBeenCalled();
    });
  });

  describe("start", () => {
    it("should_initialize_all_services_and_set_running_to_true", async () => {
      // #given
      const runtime = new BotRuntime(mockPrisma, mockBot);

      // #when
      await runtime.start();

      // #then
      expect(mockConfigService.loadFromBot).toHaveBeenCalled();
      expect(HyperliquidTradingAdapter).toHaveBeenCalledWith("0xprivatekey");
      expect(mockTradingService.initialize).toHaveBeenCalled();
      expect(HyperliquidWebsocketAdapter).toHaveBeenCalled();
      expect(NotificationService).toHaveBeenCalledWith(
        mockConfigService,
        mockPrisma,
        "bot-123",
        "Test Bot"
      );
      expect(mockCopyTradeService.initialize).toHaveBeenCalled();
      expect(runtime.isRunning()).toBe(true);
    });

    it("should_connect_websocket_when_copy_wallet_address_exists", async () => {
      // #given
      const runtime = new BotRuntime(mockPrisma, mockBot);

      // #when
      await runtime.start();

      // #then
      expect(mockWebsocketService.connect).toHaveBeenCalledWith("0xcopy123");
    });

    it("should_skip_websocket_connection_when_no_copy_wallet_address", async () => {
      // #given
      mockConfigService.loadFromBot.mockReturnValue({
        ...createMockConfig(),
        copyWalletAddress: "",
      });
      const runtime = new BotRuntime(mockPrisma, mockBot);

      // #when
      await runtime.start();

      // #then
      expect(mockWebsocketService.connect).not.toHaveBeenCalled();
      expect(runtime.isRunning()).toBe(true);
    });

    it("should_skip_websocket_connection_when_null_copy_wallet_address", async () => {
      // #given
      mockConfigService.loadFromBot.mockReturnValue({
        ...createMockConfig(),
        copyWalletAddress: null,
      });
      const runtime = new BotRuntime(mockPrisma, mockBot);

      // #when
      await runtime.start();

      // #then
      expect(mockWebsocketService.connect).not.toHaveBeenCalled();
      expect(runtime.isRunning()).toBe(true);
    });

    it("should_register_fill_event_handler", async () => {
      // #given
      const runtime = new BotRuntime(mockPrisma, mockBot);

      // #when
      await runtime.start();

      // #then
      expect(mockEmitter.onFill).toHaveBeenCalled();
    });

    it("should_register_aggregated_fill_event_handler", async () => {
      // #given
      const runtime = new BotRuntime(mockPrisma, mockBot);

      // #when
      await runtime.start();

      // #then
      expect(mockEmitter.onAggregatedFill).toHaveBeenCalled();
    });

    it("should_initialize_wallet_balance_service_with_correct_addresses", async () => {
      // #given
      const runtime = new BotRuntime(mockPrisma, mockBot);

      // #when
      await runtime.start();

      // #then
      expect(WalletBalanceService).toHaveBeenCalledWith(
        mockTradingService,
        "0xcopy123",
        "0xbot456"
      );
    });

    it("should_initialize_position_close_service_with_bot_wallet", async () => {
      // #given
      const runtime = new BotRuntime(mockPrisma, mockBot);

      // #when
      await runtime.start();

      // #then
      expect(PositionCloseService).toHaveBeenCalledWith(
        mockTradingService,
        "0xbot456",
        expect.any(AsyncMutex)
      );
    });

    it("should_do_nothing_when_already_running", async () => {
      // #given
      const runtime = new BotRuntime(mockPrisma, mockBot);
      await runtime.start();
      vi.clearAllMocks();

      // #when
      await runtime.start();

      // #then
      expect(mockConfigService.loadFromBot).not.toHaveBeenCalled();
      expect(HyperliquidTradingAdapter).not.toHaveBeenCalled();
      expect(mockWebsocketService.connect).not.toHaveBeenCalled();
      expect(runtime.isRunning()).toBe(true);
    });

    it("should_decrypt_private_key_before_loading_config", async () => {
      // #given
      vi.mocked(decrypt).mockReturnValue("0xdecrypted");
      const runtime = new BotRuntime(mockPrisma, mockBot);

      // #when
      await runtime.start();

      // #then
      expect(decrypt).toHaveBeenCalledWith(mockBot.encryptedPrivateKey);
      expect(mockConfigService.loadFromBot).toHaveBeenCalledWith(mockBot, "0xdecrypted");
    });

    it("should_propagate_trading_service_initialization_error", async () => {
      // #given
      const runtime = new BotRuntime(mockPrisma, mockBot);
      const error = new Error("Trading service init failed");
      mockTradingService.initialize.mockRejectedValue(error);

      // #when / #then
      await expect(runtime.start()).rejects.toThrow("Trading service init failed");
    });

    it("should_propagate_websocket_connection_error", async () => {
      // #given
      const runtime = new BotRuntime(mockPrisma, mockBot);
      const error = new Error("WebSocket connection failed");
      mockWebsocketService.connect.mockRejectedValue(error);

      // #when / #then
      await expect(runtime.start()).rejects.toThrow("WebSocket connection failed");
    });

    it("should_propagate_copy_trade_service_initialization_error", async () => {
      // #given
      const runtime = new BotRuntime(mockPrisma, mockBot);
      const error = new Error("CopyTradeService init failed");
      mockCopyTradeService.initialize.mockRejectedValue(error);

      // #when / #then
      await expect(runtime.start()).rejects.toThrow("CopyTradeService init failed");
    });
  });

  describe("stop", () => {
    it("should_disconnect_websocket_destroy_aggregator_and_remove_listeners", async () => {
      // #given
      const runtime = new BotRuntime(mockPrisma, mockBot);
      await runtime.start();

      // #when
      await runtime.stop();

      // #then
      expect(mockWebsocketService.disconnect).toHaveBeenCalled();
      expect(mockOrderAggregator.destroy).toHaveBeenCalled();
      expect(mockEmitter.removeAllListeners).toHaveBeenCalled();
    });

    it("should_set_running_to_false", async () => {
      // #given
      const runtime = new BotRuntime(mockPrisma, mockBot);
      await runtime.start();

      // #when
      await runtime.stop();

      // #then
      expect(runtime.isRunning()).toBe(false);
    });

    it("should_do_nothing_when_not_running", async () => {
      // #given
      const runtime = new BotRuntime(mockPrisma, mockBot);

      // #when
      await runtime.stop();

      // #then
      expect(mockWebsocketService.disconnect).not.toHaveBeenCalled();
      expect(mockOrderAggregator.destroy).not.toHaveBeenCalled();
      expect(mockEmitter.removeAllListeners).not.toHaveBeenCalled();
      expect(runtime.isRunning()).toBe(false);
    });

    it("should_handle_websocket_disconnect_error_gracefully", async () => {
      // #given
      const runtime = new BotRuntime(mockPrisma, mockBot);
      await runtime.start();
      const error = new Error("Disconnect failed");
      mockWebsocketService.disconnect.mockRejectedValue(error);

      // #when / #then
      await expect(runtime.stop()).rejects.toThrow("Disconnect failed");
    });

    it("should_handle_missing_websocket_service", async () => {
      // #given
      const runtime = new BotRuntime(mockPrisma, mockBot);
      await runtime.start();
      (runtime as { websocketService: unknown }).websocketService = undefined;

      // #when / #then
      await expect(runtime.stop()).resolves.not.toThrow();
    });

    it("should_handle_missing_order_aggregator", async () => {
      // #given
      const runtime = new BotRuntime(mockPrisma, mockBot);
      await runtime.start();
      (runtime as { orderAggregator: unknown }).orderAggregator = undefined;

      // #when / #then
      await expect(runtime.stop()).resolves.not.toThrow();
    });
  });

  describe("isRunning", () => {
    it("should_return_false_initially", () => {
      // #given
      const runtime = new BotRuntime(mockPrisma, mockBot);

      // #when
      const result = runtime.isRunning();

      // #then
      expect(result).toBe(false);
    });

    it("should_return_true_after_start", async () => {
      // #given
      const runtime = new BotRuntime(mockPrisma, mockBot);

      // #when
      await runtime.start();
      const result = runtime.isRunning();

      // #then
      expect(result).toBe(true);
    });

    it("should_return_false_after_stop", async () => {
      // #given
      const runtime = new BotRuntime(mockPrisma, mockBot);
      await runtime.start();

      // #when
      await runtime.stop();
      const result = runtime.isRunning();

      // #then
      expect(result).toBe(false);
    });
  });

  describe("edge_cases", () => {
    it("should_handle_zero_trade_multiplier", async () => {
      // #given
      mockConfigService.loadFromBot.mockReturnValue({
        ...createMockConfig(),
        tradeMultiplier: 0,
      });
      const runtime = new BotRuntime(mockPrisma, mockBot);

      // #when
      await runtime.start();

      // #then
      expect(runtime.isRunning()).toBe(true);
    });

    it("should_handle_zero_debounce_milliseconds", async () => {
      // #given
      mockConfigService.loadFromBot.mockReturnValue({
        ...createMockConfig(),
        debounceMs: 0,
      });
      const runtime = new BotRuntime(mockPrisma, mockBot);

      // #when
      await runtime.start();

      // #then
      expect(runtime.isRunning()).toBe(true);
    });

    it("should_handle_large_trade_multiplier", async () => {
      // #given
      mockConfigService.loadFromBot.mockReturnValue({
        ...createMockConfig(),
        tradeMultiplier: 999.99,
      });
      const runtime = new BotRuntime(mockPrisma, mockBot);

      // #when
      await runtime.start();

      // #then
      expect(runtime.isRunning()).toBe(true);
    });

    it("should_handle_multiple_starts_without_error", async () => {
      // #given
      const runtime = new BotRuntime(mockPrisma, mockBot);

      // #when
      await runtime.start();
      await runtime.start();
      await runtime.start();

      // #then
      expect(runtime.isRunning()).toBe(true);
      expect(mockConfigService.loadFromBot).toHaveBeenCalledTimes(1);
    });

    it("should_handle_multiple_stops_without_error", async () => {
      // #given
      const runtime = new BotRuntime(mockPrisma, mockBot);
      await runtime.start();

      // #when
      await runtime.stop();
      await runtime.stop();
      await runtime.stop();

      // #then
      expect(runtime.isRunning()).toBe(false);
      expect(mockWebsocketService.disconnect).toHaveBeenCalledTimes(1);
    });
  });
});
