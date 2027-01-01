import { describe, it, expect, beforeEach, vi } from "vitest";
import type { Mock } from "vitest";
import type { PrismaClient } from "../../../generated/prisma/client";
import { TradeExecutorService } from "../trade-executor.service";
import type { HyperliquidTradingAdapter } from "../../trading/adapters/hyperliquid-trading.adapter";
import type { NotificationService } from "../../notifications/notification.service";
import type { BotConfigService } from "../../bot/bot-config.service";
import * as pnlCalculation from "../pnl-calculation.utils";

vi.mock("../pnl-calculation.utils");
vi.mock("../../bot/logger", () => ({
  createLogger: () => ({
    info: vi.fn(),
    log: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  }),
}));

describe("TradeExecutorService", () => {
  const BOT_ID = "bot-123";
  let service: TradeExecutorService;
  let tradingService: HyperliquidTradingAdapter;
  let notifications: NotificationService;
  let configService: BotConfigService;
  let prisma: PrismaClient;

  beforeEach(() => {
    vi.resetAllMocks();

    tradingService = {
      openPosition: vi.fn(),
      closePosition: vi.fn(),
    } as unknown as HyperliquidTradingAdapter;

    notifications = {
      sendTradeNotification: vi.fn(),
    } as unknown as NotificationService;

    configService = {
      get: vi.fn().mockReturnValue({ enableTrading: true }),
    } as unknown as BotConfigService;

    prisma = {
      trade: {
        create: vi.fn(),
      },
    } as unknown as PrismaClient;

    service = new TradeExecutorService(
      tradingService,
      notifications,
      configService,
      prisma,
      BOT_ID
    );
  });

  describe("executeOpen", () => {
    it("should_skip_execution_when_trading_is_disabled", async () => {
      // #given
      (configService.get as Mock).mockReturnValue({ enableTrading: false });
      const params = {
        symbol: "BTC",
        shouldBuyToOpen: true,
        size: 0.1,
        leverage: 10,
        botBalance: 1000,
      };

      // #when
      await service.executeOpen(params);

      // #then
      expect(tradingService.openPosition).not.toHaveBeenCalled();
    });

    it("should_call_tradingService_openPosition_with_correct_parameters", async () => {
      // #given
      (tradingService.openPosition as Mock).mockResolvedValue({
        price: 50000,
        orderId: "order-123",
      });
      const params = {
        symbol: "BTC",
        shouldBuyToOpen: true,
        size: 0.1,
        leverage: 10,
        botBalance: 1000,
      };

      // #when
      await service.executeOpen(params);

      // #then
      expect(tradingService.openPosition).toHaveBeenCalledWith(
        "BTC",
        true,
        0.1,
        10
      );
    });

    it("should_persist_trade_with_side_long_when_shouldBuyToOpen_is_true", async () => {
      // #given
      (tradingService.openPosition as Mock).mockResolvedValue({
        price: 50000,
        orderId: "order-123",
      });
      const params = {
        symbol: "BTC",
        shouldBuyToOpen: true,
        size: 0.1,
        leverage: 10,
        botBalance: 1000,
      };

      // #when
      await service.executeOpen(params);

      // #then
      expect(prisma.trade.create).toHaveBeenCalledWith({
        data: {
          symbol: "BTC",
          side: "long",
          size: 0.1,
          price: 50000,
          action: "open",
          leverage: 10,
          orderId: "order-123",
          botBalance: 1000,
          botId: BOT_ID,
        },
      });
    });

    it("should_persist_trade_with_side_short_when_shouldBuyToOpen_is_false", async () => {
      // #given
      (tradingService.openPosition as Mock).mockResolvedValue({
        price: 50000,
        orderId: "order-456",
      });
      const params = {
        symbol: "ETH",
        shouldBuyToOpen: false,
        size: 0.5,
        leverage: 5,
        botBalance: 2000,
      };

      // #when
      await service.executeOpen(params);

      // #then
      expect(prisma.trade.create).toHaveBeenCalledWith({
        data: {
          symbol: "ETH",
          side: "short",
          size: 0.5,
          price: 50000,
          action: "open",
          leverage: 5,
          orderId: "order-456",
          botBalance: 2000,
          botId: BOT_ID,
        },
      });
    });

    it("should_send_trade_notification_after_successful_open", async () => {
      // #given
      (tradingService.openPosition as Mock).mockResolvedValue({
        price: 50000,
        orderId: "order-789",
      });
      const params = {
        symbol: "BTC",
        shouldBuyToOpen: true,
        size: 0.1,
        leverage: 10,
        botBalance: 1000,
      };

      // #when
      await service.executeOpen(params);

      // #then
      expect(notifications.sendTradeNotification).toHaveBeenCalledWith(
        {
          symbol: "BTC",
          side: "long",
          size: 0.1,
          price: "50000",
          isOpen: true,
        },
        1000
      );
    });
  });

  describe("executeClose", () => {
    it("should_skip_execution_when_trading_is_disabled", async () => {
      // #given
      (configService.get as Mock).mockReturnValue({ enableTrading: false });
      const params = {
        symbol: "BTC",
        size: 0.1,
        isLongPosition: true,
        entryPrice: 48000,
        side: "long" as const,
        botBalance: 1000,
      };

      // #when
      await service.executeClose(params);

      // #then
      expect(tradingService.closePosition).not.toHaveBeenCalled();
    });

    it("should_call_tradingService_closePosition_with_correct_parameters", async () => {
      // #given
      (tradingService.closePosition as Mock).mockResolvedValue({
        price: 50000,
        orderId: "close-123",
      });
      const params = {
        symbol: "BTC",
        size: 0.1,
        isLongPosition: true,
        entryPrice: 48000,
        side: "long" as const,
        botBalance: 1000,
      };

      // #when
      await service.executeClose(params);

      // #then
      expect(tradingService.closePosition).toHaveBeenCalledWith(
        "BTC",
        0.1,
        true
      );
    });

    it("should_calculate_pnl_and_persist_trade_to_database", async () => {
      // #given
      (tradingService.closePosition as Mock).mockResolvedValue({
        price: 50000,
        orderId: "close-456",
      });
      (pnlCalculation.calculatePnl as Mock).mockReturnValue(200);
      const params = {
        symbol: "ETH",
        size: 0.5,
        isLongPosition: false,
        entryPrice: 3000,
        side: "short" as const,
        botBalance: 2000,
      };

      // #when
      await service.executeClose(params);

      // #then
      expect(pnlCalculation.calculatePnl).toHaveBeenCalledWith(
        "short",
        3000,
        50000,
        0.5
      );
      expect(prisma.trade.create).toHaveBeenCalledWith({
        data: {
          symbol: "ETH",
          side: "short",
          size: 0.5,
          price: 50000,
          action: "close",
          pnl: 200,
          orderId: "close-456",
          botBalance: 2000,
          botId: BOT_ID,
        },
      });
    });

    it("should_send_trade_notification_after_successful_close", async () => {
      // #given
      (tradingService.closePosition as Mock).mockResolvedValue({
        price: 52000,
        orderId: "close-789",
      });
      (pnlCalculation.calculatePnl as Mock).mockReturnValue(400);
      const params = {
        symbol: "BTC",
        size: 0.1,
        isLongPosition: true,
        entryPrice: 48000,
        side: "long" as const,
        botBalance: 1000,
      };

      // #when
      await service.executeClose(params);

      // #then
      expect(notifications.sendTradeNotification).toHaveBeenCalledWith(
        {
          symbol: "BTC",
          side: "long",
          size: 0.1,
          price: "52000",
          isOpen: false,
          pnl: 400,
        },
        1000
      );
    });
  });
});
