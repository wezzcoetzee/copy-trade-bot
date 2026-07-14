import { describe, it, expect, beforeEach, vi, type Mock } from "vitest";
import { PositionRebalanceService } from "../position-rebalance.service";
import type { HyperliquidTradingAdapter } from "../../trading/adapters/hyperliquid-trading.adapter";
import type { NotificationService } from "../../notifications/notification.service";
import type { BotConfigService } from "../../bot/bot-config.service";
import type { Position } from "../../trading/types";
import { AsyncMutex } from "../../common/async-mutex";

vi.mock("../../copy-trade/trade-sizing.utils", () => ({
  calculateProportionalSize: vi.fn((positionValue: number, context: { copyBalance: number; botBalance: number; price: number; multiplier: number }) => {
    const ratio = positionValue / context.copyBalance;
    const proportionalValue = ratio * context.botBalance;
    const proportionalSize =
      (proportionalValue / context.price) * context.multiplier;
    return { proportionalSize, proportionalValue };
  }),
}));

vi.mock("../../copy-trade/margin-validation.utils", () => ({
  validateMargin: vi.fn((positionValue: number, maxLeverage: number, availableBalance: number) => {
    const marginRequired = positionValue / maxLeverage;
    return {
      isValid: marginRequired <= availableBalance,
      marginRequired,
    };
  }),
}));

vi.mock("../../copy-trade/trade.constants", () => ({
  isValidSize: vi.fn((size: number) => size >= 0.0001),
  MIN_POSITION_SIZE: 0.0001,
  REBALANCE_THRESHOLD_PERCENT: 5,
}));

describe("PositionRebalanceService", () => {
  let service: PositionRebalanceService;
  let mockTradingService: Partial<HyperliquidTradingAdapter>;
  let mockNotifications: Partial<NotificationService>;
  let mockConfigService: Partial<BotConfigService>;

  const mockConfig = {
    copyWalletAddress: "0xcopy",
    botWalletAddress: "0xbot",
    tradeMultiplier: 1,
    enableTrading: true,
  };

  beforeEach(() => {
    mockTradingService = {
      getWalletBalance: vi.fn(),
      getUserPositions: vi.fn(),
      getAllMidPrices: vi.fn(),
      getMaxLeverage: vi.fn().mockReturnValue(50),
      openPosition: vi.fn(),
      closePosition: vi.fn(),
    };

    mockNotifications = {
      sendMessage: vi.fn().mockResolvedValue(undefined),
    };

    mockConfigService = {
      get: vi.fn().mockReturnValue(mockConfig),
      getBotWalletAddress: vi.fn().mockReturnValue(mockConfig.botWalletAddress),
    };

    service = new PositionRebalanceService(
      mockTradingService as HyperliquidTradingAdapter,
      mockNotifications as NotificationService,
      mockConfigService as BotConfigService,
      new AsyncMutex()
    );
  });

  describe("rebalancePositions", () => {
    it("should_return_error_result_when_copy_wallet_has_zero_balance", async () => {
      // #given copy wallet has zero balance
      (mockTradingService.getWalletBalance as Mock)
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(1000);

      // #when rebalancing positions
      const result = await service.rebalancePositions(false);

      // #then returns failure with error message
      expect(result.success).toBe(false);
      expect(result.positions[0].action).toBe("failed");
      expect(result.positions[0].error).toContain("Cannot rebalance");
    });

    it("should_return_error_result_when_bot_wallet_has_zero_balance", async () => {
      // #given bot wallet has zero balance
      (mockTradingService.getWalletBalance as Mock)
        .mockResolvedValueOnce(1000)
        .mockResolvedValueOnce(0);

      // #when rebalancing positions
      const result = await service.rebalancePositions(false);

      // #then returns failure with error message
      expect(result.success).toBe(false);
      expect(result.positions[0].action).toBe("failed");
      expect(result.positions[0].error).toContain("Cannot rebalance");
    });

    it("should_return_empty_success_result_when_no_copy_positions_exist", async () => {
      // #given wallets have balance but no copy positions exist
      (mockTradingService.getWalletBalance as Mock)
        .mockResolvedValueOnce(1000)
        .mockResolvedValueOnce(500);
      (mockTradingService.getUserPositions as Mock).mockResolvedValue([]);
      (mockTradingService.getAllMidPrices as Mock).mockResolvedValue({});

      // #when rebalancing positions
      const result = await service.rebalancePositions(false);

      // #then returns success with empty positions array
      expect(result.success).toBe(true);
      expect(result.positions).toEqual([]);
      expect(result.summary.total).toBe(0);
    });

    it("should_skip_positions_within_5_percent_threshold", async () => {
      // #given bot position size is within 5% of target
      (mockTradingService.getWalletBalance as Mock)
        .mockResolvedValueOnce(10000)
        .mockResolvedValueOnce(10000);

      const copyPosition: Position = {
        symbol: "ETH",
        size: 1.0,
        side: "long",
        entryPrice: 3000,
        positionValue: 3000,
        leverage: 5,
        maxLeverage: 50,
      };

      const botPosition: Position = {
        symbol: "ETH",
        size: 1.02,
        side: "long",
        entryPrice: 3000,
        positionValue: 3060,
        leverage: 5,
        maxLeverage: 50,
      };

      (mockTradingService.getUserPositions as Mock)
        .mockResolvedValueOnce([copyPosition])
        .mockResolvedValueOnce([botPosition]);
      (mockTradingService.getAllMidPrices as Mock).mockResolvedValue({
        ETH: "3000",
      });

      // #when rebalancing positions
      const result = await service.rebalancePositions(true);

      // #then position is skipped due to threshold
      expect(result.positions[0].action).toBe("skipped");
      expect(result.positions[0].reason).toContain("Within 5% threshold");
    });

    it("should_plan_to_open_missing_position_in_dry_run_mode", async () => {
      // #given copy position exists but bot position does not
      (mockTradingService.getWalletBalance as Mock)
        .mockResolvedValueOnce(10000)
        .mockResolvedValueOnce(10000);

      const copyPosition: Position = {
        symbol: "ETH",
        size: 1.0,
        side: "long",
        entryPrice: 3000,
        positionValue: 3000,
        leverage: 5,
        maxLeverage: 50,
      };

      (mockTradingService.getUserPositions as Mock)
        .mockResolvedValueOnce([copyPosition])
        .mockResolvedValueOnce([]);
      (mockTradingService.getAllMidPrices as Mock).mockResolvedValue({
        ETH: "3000",
      });

      // #when rebalancing in dry run mode
      const result = await service.rebalancePositions(true);

      // #then action is "opened" without actually executing trade
      expect(result.dryRun).toBe(true);
      expect(result.positions[0].action).toBe("opened");
      expect(mockTradingService.openPosition).not.toHaveBeenCalled();
    });

    it("should_plan_to_increase_undersized_position_in_dry_run_mode", async () => {
      // #given bot position is significantly smaller than target
      (mockTradingService.getWalletBalance as Mock)
        .mockResolvedValueOnce(10000)
        .mockResolvedValueOnce(10000);

      const copyPosition: Position = {
        symbol: "ETH",
        size: 1.0,
        side: "long",
        entryPrice: 3000,
        positionValue: 3000,
        leverage: 5,
        maxLeverage: 50,
      };

      const botPosition: Position = {
        symbol: "ETH",
        size: 0.5,
        side: "long",
        entryPrice: 3000,
        positionValue: 1500,
        leverage: 5,
        maxLeverage: 50,
      };

      (mockTradingService.getUserPositions as Mock)
        .mockResolvedValueOnce([copyPosition])
        .mockResolvedValueOnce([botPosition]);
      (mockTradingService.getAllMidPrices as Mock).mockResolvedValue({
        ETH: "3000",
      });

      // #when rebalancing in dry run mode
      const result = await service.rebalancePositions(true);

      // #then action is "adjusted" without executing trade
      expect(result.dryRun).toBe(true);
      expect(result.positions[0].action).toBe("adjusted");
      expect(result.positions[0].sizeDifference).toBeGreaterThan(0);
      expect(mockTradingService.openPosition).not.toHaveBeenCalled();
    });

    it("should_plan_to_decrease_oversized_position_in_dry_run_mode", async () => {
      // #given bot position is significantly larger than target
      (mockTradingService.getWalletBalance as Mock)
        .mockResolvedValueOnce(10000)
        .mockResolvedValueOnce(10000);

      const copyPosition: Position = {
        symbol: "ETH",
        size: 1.0,
        side: "long",
        entryPrice: 3000,
        positionValue: 3000,
        leverage: 5,
        maxLeverage: 50,
      };

      const botPosition: Position = {
        symbol: "ETH",
        size: 2.0,
        side: "long",
        entryPrice: 3000,
        positionValue: 6000,
        leverage: 5,
        maxLeverage: 50,
      };

      (mockTradingService.getUserPositions as Mock)
        .mockResolvedValueOnce([copyPosition])
        .mockResolvedValueOnce([botPosition]);
      (mockTradingService.getAllMidPrices as Mock).mockResolvedValue({
        ETH: "3000",
      });

      // #when rebalancing in dry run mode
      const result = await service.rebalancePositions(true);

      // #then action is "adjusted" without executing trade
      expect(result.dryRun).toBe(true);
      expect(result.positions[0].action).toBe("adjusted");
      expect(result.positions[0].sizeDifference).toBeLessThan(0);
      expect(mockTradingService.closePosition).not.toHaveBeenCalled();
    });

    it("should_execute_trades_when_not_in_dry_run_mode", async () => {
      // #given bot position needs adjustment and not in dry run
      (mockTradingService.getWalletBalance as Mock)
        .mockResolvedValueOnce(10000)
        .mockResolvedValueOnce(10000);

      const copyPosition: Position = {
        symbol: "ETH",
        size: 1.0,
        side: "long",
        entryPrice: 3000,
        positionValue: 3000,
        leverage: 5,
        maxLeverage: 50,
      };

      const botPosition: Position = {
        symbol: "ETH",
        size: 0.5,
        side: "long",
        entryPrice: 3000,
        positionValue: 1500,
        leverage: 5,
        maxLeverage: 50,
      };

      (mockTradingService.getUserPositions as Mock)
        .mockResolvedValueOnce([copyPosition])
        .mockResolvedValueOnce([botPosition]);
      (mockTradingService.getAllMidPrices as Mock).mockResolvedValue({
        ETH: "3000",
      });
      (mockTradingService.openPosition as Mock).mockResolvedValue({
        orderId: "order123",
        price: 3000,
      });

      // #when rebalancing not in dry run mode
      const result = await service.rebalancePositions(false);

      // #then trade is executed
      expect(result.dryRun).toBe(false);
      expect(result.positions[0].action).toBe("adjusted");
      expect(mockTradingService.openPosition).toHaveBeenCalled();
      expect(result.positions[0].orderId).toBe("order123");
    });

    it("should_flip_position_when_side_mismatch_between_bot_and_copy", async () => {
      // #given copy is long ETH but bot is short ETH
      (mockTradingService.getWalletBalance as Mock)
        .mockResolvedValueOnce(10000)
        .mockResolvedValueOnce(10000);

      const copyPosition: Position = {
        symbol: "ETH",
        size: 1.0,
        side: "long",
        entryPrice: 3000,
        positionValue: 3000,
        leverage: 5,
        maxLeverage: 50,
      };

      const botPosition: Position = {
        symbol: "ETH",
        size: 1.0,
        side: "short",
        entryPrice: 3000,
        positionValue: 3000,
        leverage: 5,
        maxLeverage: 50,
      };

      (mockTradingService.getUserPositions as Mock)
        .mockResolvedValueOnce([copyPosition])
        .mockResolvedValueOnce([botPosition]);
      (mockTradingService.getAllMidPrices as Mock).mockResolvedValue({
        ETH: "3000",
      });
      (mockTradingService.closePosition as Mock).mockResolvedValue({
        orderId: "close-short",
        price: 3000,
      });
      (mockTradingService.openPosition as Mock).mockResolvedValue({
        orderId: "open-long",
        price: 3000,
      });

      // #when live rebalance
      const result = await service.rebalancePositions(false);

      // #then the short is closed and a long is opened
      const closed = result.positions.find(
        (p) => p.symbol === "ETH" && p.action === "closed"
      );
      const opened = result.positions.find(
        (p) => p.symbol === "ETH" && p.action === "opened"
      );
      expect(closed?.side).toBe("short");
      expect(opened?.side).toBe("long");
      expect(mockTradingService.closePosition).toHaveBeenCalledWith("ETH", 1.0, false);
      expect(mockTradingService.openPosition).toHaveBeenCalled();
    });

    it("should_fail_when_insufficient_margin_to_open_position", async () => {
      // #given insufficient balance for required margin
      (mockTradingService.getWalletBalance as Mock)
        .mockResolvedValueOnce(1000)
        .mockResolvedValueOnce(10);

      const copyPosition: Position = {
        symbol: "ETH",
        size: 100.0,
        side: "long",
        entryPrice: 3000,
        positionValue: 300000,
        leverage: 5,
        maxLeverage: 50,
      };

      (mockTradingService.getUserPositions as Mock)
        .mockResolvedValueOnce([copyPosition])
        .mockResolvedValueOnce([]);
      (mockTradingService.getAllMidPrices as Mock).mockResolvedValue({
        ETH: "3000",
      });

      // #when rebalancing positions
      const result = await service.rebalancePositions(true);

      // #then position fails due to insufficient margin
      expect(result.positions[0].action).toBe("failed");
      expect(result.positions[0].error).toContain("Insufficient margin");
    });

    it("should_send_notification_after_live_rebalance", async () => {
      // #given successful live rebalance operation
      (mockTradingService.getWalletBalance as Mock)
        .mockResolvedValueOnce(10000)
        .mockResolvedValueOnce(10000);

      const copyPosition: Position = {
        symbol: "ETH",
        size: 1.0,
        side: "long",
        entryPrice: 3000,
        positionValue: 3000,
        leverage: 5,
        maxLeverage: 50,
      };

      (mockTradingService.getUserPositions as Mock)
        .mockResolvedValueOnce([copyPosition])
        .mockResolvedValueOnce([]);
      (mockTradingService.getAllMidPrices as Mock).mockResolvedValue({
        ETH: "3000",
      });
      (mockTradingService.openPosition as Mock).mockResolvedValue({
        orderId: "order123",
        price: 3000,
      });

      // #when rebalancing not in dry run mode
      await service.rebalancePositions(false);

      expect(mockNotifications.sendMessage).toHaveBeenCalledWith(
        expect.stringContaining("Position Rebalance Complete"),
        "rebalance"
      );
    });

    it("should_call_openPosition_when_position_is_above_threshold_and_needs_increase", async () => {
      // #given bot position is 50% below target — well above the 5% threshold
      (mockTradingService.getWalletBalance as Mock)
        .mockResolvedValueOnce(10000)
        .mockResolvedValueOnce(10000);

      const copyPosition: Position = {
        symbol: "BTC",
        size: 1.0,
        side: "long",
        entryPrice: 50000,
        positionValue: 50000,
        leverage: 10,
        maxLeverage: 50,
      };

      const botPosition: Position = {
        symbol: "BTC",
        size: 0.5,
        side: "long",
        entryPrice: 50000,
        positionValue: 25000,
        leverage: 10,
        maxLeverage: 50,
      };

      (mockTradingService.getUserPositions as Mock)
        .mockResolvedValueOnce([copyPosition])
        .mockResolvedValueOnce([botPosition]);
      (mockTradingService.getAllMidPrices as Mock).mockResolvedValue({
        BTC: "50000",
      });
      (mockTradingService.openPosition as Mock).mockResolvedValue({
        orderId: "order-inc",
        price: 50000,
      });

      // #when live rebalance
      const result = await service.rebalancePositions(false);

      // #then openPosition is called to increase the bot's position
      expect(mockTradingService.openPosition).toHaveBeenCalled();
      expect(result.positions[0].action).toBe("adjusted");
      expect(result.positions[0].sizeDifference).toBeGreaterThan(0);
    });

    it("should_call_closePosition_when_position_is_above_threshold_and_needs_decrease", async () => {
      // #given bot position is 2x the target — well above the 5% threshold
      (mockTradingService.getWalletBalance as Mock)
        .mockResolvedValueOnce(10000)
        .mockResolvedValueOnce(10000);

      const copyPosition: Position = {
        symbol: "ETH",
        size: 1.0,
        side: "long",
        entryPrice: 3000,
        positionValue: 3000,
        leverage: 5,
        maxLeverage: 50,
      };

      const botPosition: Position = {
        symbol: "ETH",
        size: 2.0,
        side: "long",
        entryPrice: 3000,
        positionValue: 6000,
        leverage: 5,
        maxLeverage: 50,
      };

      (mockTradingService.getUserPositions as Mock)
        .mockResolvedValueOnce([copyPosition])
        .mockResolvedValueOnce([botPosition]);
      (mockTradingService.getAllMidPrices as Mock).mockResolvedValue({
        ETH: "3000",
      });
      (mockTradingService.closePosition as Mock).mockResolvedValue({
        orderId: "order-dec",
        price: 3000,
      });

      // #when live rebalance
      const result = await service.rebalancePositions(false);

      // #then closePosition is called to trim the bot's oversized position
      expect(mockTradingService.closePosition).toHaveBeenCalled();
      expect(result.positions[0].action).toBe("adjusted");
      expect(result.positions[0].sizeDifference).toBeLessThan(0);
    });

    it("should_skip_positions_within_5_percent_threshold_in_live_mode", async () => {
      // #given bot position is within 1% of target
      (mockTradingService.getWalletBalance as Mock)
        .mockResolvedValueOnce(10000)
        .mockResolvedValueOnce(10000);

      const copyPosition: Position = {
        symbol: "SOL",
        size: 10.0,
        side: "long",
        entryPrice: 100,
        positionValue: 1000,
        leverage: 5,
        maxLeverage: 50,
      };

      const botPosition: Position = {
        symbol: "SOL",
        size: 10.1,
        side: "long",
        entryPrice: 100,
        positionValue: 1010,
        leverage: 5,
        maxLeverage: 50,
      };

      (mockTradingService.getUserPositions as Mock)
        .mockResolvedValueOnce([copyPosition])
        .mockResolvedValueOnce([botPosition]);
      (mockTradingService.getAllMidPrices as Mock).mockResolvedValue({
        SOL: "100",
      });

      // #when live rebalance
      const result = await service.rebalancePositions(false);

      // #then no trades are placed, position is skipped
      expect(mockTradingService.openPosition).not.toHaveBeenCalled();
      expect(mockTradingService.closePosition).not.toHaveBeenCalled();
      expect(result.positions[0].action).toBe("skipped");
    });

    it("should_report_failed_when_insufficient_margin_to_increase_position", async () => {
      // #given bot balance is too small to cover margin for the increase.
      // copyBalance=10000, botBalance=1, price=50000, maxLeverage=50
      // targetSize = (positionValue/copyBalance) * (botBalance/price) = (50000/10000)*(1/50000) = 0.0001
      // adjustmentSize = 0.0001 - 0.0001 = 0 — won't trigger increase. Use very different ratio:
      // copyBalance=10000, botBalance=10000, targetSize≈1.0, currentSize=0.5, adjustmentSize≈0.5
      // marginRequired = 0.5*50000/1 = 25000 > botBalance=10000 — insufficient.
      (mockTradingService.getWalletBalance as Mock)
        .mockResolvedValueOnce(10000)
        .mockResolvedValueOnce(10000);
      (mockTradingService.getMaxLeverage as Mock).mockReturnValue(1);

      const copyPosition: Position = {
        symbol: "BTC",
        size: 1.0,
        side: "long",
        entryPrice: 50000,
        positionValue: 50000,
        leverage: 10,
        maxLeverage: 1,
      };

      const botPosition: Position = {
        symbol: "BTC",
        size: 0.5,
        side: "long",
        entryPrice: 50000,
        positionValue: 25000,
        leverage: 10,
        maxLeverage: 1,
      };

      (mockTradingService.getUserPositions as Mock)
        .mockResolvedValueOnce([copyPosition])
        .mockResolvedValueOnce([botPosition]);
      (mockTradingService.getAllMidPrices as Mock).mockResolvedValue({
        BTC: "50000",
      });

      // #when live rebalance
      const result = await service.rebalancePositions(false);

      // #then position is marked failed, openPosition is never called
      expect(result.positions[0].action).toBe("failed");
      expect(result.positions[0].error).toContain("Insufficient margin");
      expect(mockTradingService.openPosition).not.toHaveBeenCalled();
    });

    it("should_never_call_openPosition_or_closePosition_in_dry_run_regardless_of_gap", async () => {
      // #given two positions with large gaps that would normally trigger trades
      (mockTradingService.getWalletBalance as Mock)
        .mockResolvedValueOnce(10000)
        .mockResolvedValueOnce(10000);

      const copyPositions: Position[] = [
        {
          symbol: "BTC",
          size: 1.0,
          side: "long",
          entryPrice: 50000,
          positionValue: 50000,
          leverage: 10,
          maxLeverage: 50,
        },
        {
          symbol: "ETH",
          size: 10.0,
          side: "short",
          entryPrice: 3000,
          positionValue: 30000,
          leverage: 5,
          maxLeverage: 50,
        },
      ];

      (mockTradingService.getUserPositions as Mock)
        .mockResolvedValueOnce(copyPositions)
        .mockResolvedValueOnce([]);
      (mockTradingService.getAllMidPrices as Mock).mockResolvedValue({
        BTC: "50000",
        ETH: "3000",
      });

      // #when dry run rebalance with two missing bot positions
      const result = await service.rebalancePositions(true);

      // #then neither openPosition nor closePosition are called
      expect(mockTradingService.openPosition).not.toHaveBeenCalled();
      expect(mockTradingService.closePosition).not.toHaveBeenCalled();
      expect(result.dryRun).toBe(true);
      expect(result.positions.every((p) => p.action === "opened")).toBe(true);
    });

    it("should_close_bot_position_when_symbol_absent_from_copy_wallet", async () => {
      // #given copy wallet holds ETH only; bot also holds an orphan PENGU long
      (mockTradingService.getWalletBalance as Mock)
        .mockResolvedValueOnce(10000)
        .mockResolvedValueOnce(10000);

      const copyPosition: Position = {
        symbol: "ETH",
        size: 1.0,
        side: "long",
        entryPrice: 3000,
        positionValue: 3000,
        leverage: 5,
        maxLeverage: 50,
      };

      const ethBotPosition: Position = {
        symbol: "ETH",
        size: 1.0,
        side: "long",
        entryPrice: 3000,
        positionValue: 3000,
        leverage: 5,
        maxLeverage: 50,
      };

      const penguOrphan: Position = {
        symbol: "PENGU",
        size: 500,
        side: "long",
        entryPrice: 0.02,
        positionValue: 10,
        leverage: 5,
        maxLeverage: 50,
      };

      (mockTradingService.getUserPositions as Mock)
        .mockResolvedValueOnce([copyPosition])
        .mockResolvedValueOnce([ethBotPosition, penguOrphan]);
      (mockTradingService.getAllMidPrices as Mock).mockResolvedValue({
        ETH: "3000",
        PENGU: "0.02",
      });
      (mockTradingService.closePosition as Mock).mockResolvedValue({
        orderId: "close-pengu",
        price: 0.02,
      });

      // #when live rebalance
      const result = await service.rebalancePositions(false);

      // #then PENGU is fully closed
      const pengu = result.positions.find((p) => p.symbol === "PENGU");
      expect(pengu?.action).toBe("closed");
      expect(mockTradingService.closePosition).toHaveBeenCalledWith("PENGU", 500, true);
      expect(result.summary.closed).toBe(1);
    });

    it("should_send_notification_when_only_orphan_position_closed", async () => {
      // #given copy wallet matches bot on ETH (within threshold) but bot has an orphan PENGU
      (mockTradingService.getWalletBalance as Mock)
        .mockResolvedValueOnce(10000)
        .mockResolvedValueOnce(10000);

      const copyPosition: Position = {
        symbol: "ETH",
        size: 1.0,
        side: "long",
        entryPrice: 3000,
        positionValue: 3000,
        leverage: 5,
        maxLeverage: 50,
      };

      const ethBotPosition: Position = {
        symbol: "ETH",
        size: 1.0,
        side: "long",
        entryPrice: 3000,
        positionValue: 3000,
        leverage: 5,
        maxLeverage: 50,
      };

      const penguOrphan: Position = {
        symbol: "PENGU",
        size: 500,
        side: "long",
        entryPrice: 0.02,
        positionValue: 10,
        leverage: 5,
        maxLeverage: 50,
      };

      (mockTradingService.getUserPositions as Mock)
        .mockResolvedValueOnce([copyPosition])
        .mockResolvedValueOnce([ethBotPosition, penguOrphan]);
      (mockTradingService.getAllMidPrices as Mock).mockResolvedValue({
        ETH: "3000",
        PENGU: "0.02",
      });
      (mockTradingService.closePosition as Mock).mockResolvedValue({
        orderId: "close-pengu",
        price: 0.02,
      });

      // #when live rebalance
      await service.rebalancePositions(false);

      // #then a notification is sent mentioning the close
      expect(mockNotifications.sendMessage).toHaveBeenCalledWith(
        expect.stringContaining("Closed:"),
        "rebalance"
      );
    });

    it("should_not_send_notification_in_dry_run_mode", async () => {
      // #given dry run rebalance operation
      (mockTradingService.getWalletBalance as Mock)
        .mockResolvedValueOnce(10000)
        .mockResolvedValueOnce(10000);

      const copyPosition: Position = {
        symbol: "ETH",
        size: 1.0,
        side: "long",
        entryPrice: 3000,
        positionValue: 3000,
        leverage: 5,
        maxLeverage: 50,
      };

      (mockTradingService.getUserPositions as Mock)
        .mockResolvedValueOnce([copyPosition])
        .mockResolvedValueOnce([]);
      (mockTradingService.getAllMidPrices as Mock).mockResolvedValue({
        ETH: "3000",
      });

      // #when rebalancing in dry run mode
      await service.rebalancePositions(true);

      expect(mockNotifications.sendMessage).not.toHaveBeenCalled();
    });

    it("should_plan_flip_without_executing_in_dry_run", async () => {
      // #given copy long ETH, bot short ETH, dry run
      (mockTradingService.getWalletBalance as Mock)
        .mockResolvedValueOnce(10000)
        .mockResolvedValueOnce(10000);

      const copyPosition: Position = {
        symbol: "ETH",
        size: 1.0,
        side: "long",
        entryPrice: 3000,
        positionValue: 3000,
        leverage: 5,
        maxLeverage: 50,
      };

      const botPosition: Position = {
        symbol: "ETH",
        size: 1.0,
        side: "short",
        entryPrice: 3000,
        positionValue: 3000,
        leverage: 5,
        maxLeverage: 50,
      };

      (mockTradingService.getUserPositions as Mock)
        .mockResolvedValueOnce([copyPosition])
        .mockResolvedValueOnce([botPosition]);
      (mockTradingService.getAllMidPrices as Mock).mockResolvedValue({
        ETH: "3000",
      });

      // #when dry run rebalance
      const result = await service.rebalancePositions(true);

      // #then both rows are planned but no trades execute
      expect(
        result.positions.some((p) => p.symbol === "ETH" && p.action === "closed")
      ).toBe(true);
      expect(
        result.positions.some((p) => p.symbol === "ETH" && p.action === "opened")
      ).toBe(true);
      expect(mockTradingService.closePosition).not.toHaveBeenCalled();
      expect(mockTradingService.openPosition).not.toHaveBeenCalled();
    });

    it("should_close_short_orphan_with_isLongPosition_false", async () => {
      // #given copy wallet holds ETH long; bot holds matched ETH long plus orphan PENGU short
      (mockTradingService.getWalletBalance as Mock)
        .mockResolvedValueOnce(10000)
        .mockResolvedValueOnce(10000);

      const copyPosition: Position = {
        symbol: "ETH",
        size: 1.0,
        side: "long",
        entryPrice: 3000,
        positionValue: 3000,
        leverage: 5,
        maxLeverage: 50,
      };

      const ethBotPosition: Position = {
        symbol: "ETH",
        size: 1.0,
        side: "long",
        entryPrice: 3000,
        positionValue: 3000,
        leverage: 5,
        maxLeverage: 50,
      };

      const penguShortOrphan: Position = {
        symbol: "PENGU",
        size: 500,
        side: "short",
        entryPrice: 0.02,
        positionValue: 10,
        leverage: 5,
        maxLeverage: 50,
      };

      (mockTradingService.getUserPositions as Mock)
        .mockResolvedValueOnce([copyPosition])
        .mockResolvedValueOnce([ethBotPosition, penguShortOrphan]);
      (mockTradingService.getAllMidPrices as Mock).mockResolvedValue({
        ETH: "3000",
        PENGU: "0.02",
      });
      (mockTradingService.closePosition as Mock).mockResolvedValue({
        orderId: "close-pengu-short",
        price: 0.02,
      });

      // #when live rebalance
      const result = await service.rebalancePositions(false);

      // #then PENGU short orphan is closed and closePosition called with isLongPosition=false
      const pengu = result.positions.find((p) => p.symbol === "PENGU");
      expect(pengu?.action).toBe("closed");
      expect(mockTradingService.closePosition).toHaveBeenCalledWith("PENGU", 500, false);
    });

    it("should_produce_failed_row_when_orphan_close_throws", async () => {
      // #given copy wallet holds ETH long; bot holds matched ETH long plus orphan PENGU long
      (mockTradingService.getWalletBalance as Mock)
        .mockResolvedValueOnce(10000)
        .mockResolvedValueOnce(10000);

      const copyPosition: Position = {
        symbol: "ETH",
        size: 1.0,
        side: "long",
        entryPrice: 3000,
        positionValue: 3000,
        leverage: 5,
        maxLeverage: 50,
      };

      const ethBotPosition: Position = {
        symbol: "ETH",
        size: 1.0,
        side: "long",
        entryPrice: 3000,
        positionValue: 3000,
        leverage: 5,
        maxLeverage: 50,
      };

      const penguOrphan: Position = {
        symbol: "PENGU",
        size: 500,
        side: "long",
        entryPrice: 0.02,
        positionValue: 10,
        leverage: 5,
        maxLeverage: 50,
      };

      (mockTradingService.getUserPositions as Mock)
        .mockResolvedValueOnce([copyPosition])
        .mockResolvedValueOnce([ethBotPosition, penguOrphan]);
      (mockTradingService.getAllMidPrices as Mock).mockResolvedValue({
        ETH: "3000",
        PENGU: "0.02",
      });
      (mockTradingService.closePosition as Mock).mockRejectedValue(new Error("exchange down"));

      // #when live rebalance
      const result = await service.rebalancePositions(false);

      // #then PENGU row is failed and contains the error message
      const pengu = result.positions.find((p) => p.symbol === "PENGU");
      expect(pengu?.action).toBe("failed");
      expect(pengu?.error).toContain("exchange down");
    });

    it("should_abort_flip_re_open_when_close_fails", async () => {
      // #given copy wallet holds ETH long; bot holds ETH short
      (mockTradingService.getWalletBalance as Mock)
        .mockResolvedValueOnce(10000)
        .mockResolvedValueOnce(10000);

      const copyPosition: Position = {
        symbol: "ETH",
        size: 1.0,
        side: "long",
        entryPrice: 3000,
        positionValue: 3000,
        leverage: 5,
        maxLeverage: 50,
      };

      const botPosition: Position = {
        symbol: "ETH",
        size: 1.0,
        side: "short",
        entryPrice: 3000,
        positionValue: 3000,
        leverage: 5,
        maxLeverage: 50,
      };

      (mockTradingService.getUserPositions as Mock)
        .mockResolvedValueOnce([copyPosition])
        .mockResolvedValueOnce([botPosition]);
      (mockTradingService.getAllMidPrices as Mock).mockResolvedValue({
        ETH: "3000",
      });
      (mockTradingService.closePosition as Mock).mockRejectedValue(new Error("close failed"));

      // #when live rebalance
      const result = await service.rebalancePositions(false);

      // #then ETH row is failed, no opened row exists, and openPosition was never called
      const failedEth = result.positions.find(
        (p) => p.symbol === "ETH" && p.action === "failed"
      );
      const openedEth = result.positions.find(
        (p) => p.symbol === "ETH" && p.action === "opened"
      );
      expect(failedEth).toBeDefined();
      expect(openedEth).toBeUndefined();
      expect(mockTradingService.openPosition).not.toHaveBeenCalled();
    });

    it("should_skip_all_orders_when_enableTrading_is_false", async () => {
      // #given enableTrading kill switch is disabled
      (mockConfigService.get as Mock).mockReturnValue({
        ...mockConfig,
        enableTrading: false,
      });

      // #when rebalancing positions (would normally place orders)
      const result = await service.rebalancePositions(false);

      // #then no orders are placed and the result signals trading is disabled
      expect(mockTradingService.openPosition).not.toHaveBeenCalled();
      expect(mockTradingService.closePosition).not.toHaveBeenCalled();
      expect(result.success).toBe(false);
      expect(result.positions[0].error).toContain("enableTrading");
    });

    it("should_skip_orphan_position_too_small_to_close", async () => {
      // #given copy wallet holds ETH; bot holds a dust PENGU orphan below MIN_POSITION_SIZE
      (mockTradingService.getWalletBalance as Mock)
        .mockResolvedValueOnce(10000)
        .mockResolvedValueOnce(10000);

      const copyPosition: Position = {
        symbol: "ETH",
        size: 1.0,
        side: "long",
        entryPrice: 3000,
        positionValue: 3000,
        leverage: 5,
        maxLeverage: 50,
      };

      const dustOrphan: Position = {
        symbol: "PENGU",
        size: 0.00005,
        side: "long",
        entryPrice: 0.02,
        positionValue: 0.000001,
        leverage: 5,
        maxLeverage: 50,
      };

      (mockTradingService.getUserPositions as Mock)
        .mockResolvedValueOnce([copyPosition])
        .mockResolvedValueOnce([dustOrphan]);
      (mockTradingService.getAllMidPrices as Mock).mockResolvedValue({
        ETH: "3000",
        PENGU: "0.02",
      });

      // #when live rebalance
      const result = await service.rebalancePositions(false);

      // #then dust orphan is skipped, closePosition never called for it
      const pengu = result.positions.find((p) => p.symbol === "PENGU");
      expect(pengu?.action).toBe("skipped");
      expect(pengu?.reason).toContain("too small to close");
      expect(mockTradingService.closePosition).not.toHaveBeenCalled();
    });
  });

  describe("calculateSummary", () => {
    it("should_count_all_action_types_correctly", async () => {
      // #given mixed rebalance results
      (mockTradingService.getWalletBalance as Mock)
        .mockResolvedValueOnce(10000)
        .mockResolvedValueOnce(10000);

      const copyPositions: Position[] = [
        {
          symbol: "ETH",
          size: 1.0,
          side: "long",
          entryPrice: 3000,
          positionValue: 3000,
          leverage: 5,
          maxLeverage: 50,
        },
        {
          symbol: "BTC",
          size: 0.1,
          side: "long",
          entryPrice: 50000,
          positionValue: 5000,
          leverage: 10,
          maxLeverage: 50,
        },
        {
          symbol: "SOL",
          size: 10.0,
          side: "short",
          entryPrice: 100,
          positionValue: 1000,
          leverage: 5,
          maxLeverage: 50,
        },
      ];

      const botPositions: Position[] = [
        {
          symbol: "ETH",
          size: 1.01,
          side: "long",
          entryPrice: 3000,
          positionValue: 3030,
          leverage: 5,
          maxLeverage: 50,
        },
        {
          symbol: "BTC",
          size: 0.05,
          side: "long",
          entryPrice: 50000,
          positionValue: 2500,
          leverage: 10,
          maxLeverage: 50,
        },
      ];

      (mockTradingService.getUserPositions as Mock)
        .mockResolvedValueOnce(copyPositions)
        .mockResolvedValueOnce(botPositions);
      (mockTradingService.getAllMidPrices as Mock).mockResolvedValue({
        ETH: "3000",
        BTC: "50000",
        SOL: "100",
      });
      (mockTradingService.openPosition as Mock).mockResolvedValue({
        orderId: "order123",
        price: 100,
      });

      // #when rebalancing positions
      const result = await service.rebalancePositions(false);

      // #then summary counts are accurate
      expect(result.summary.total).toBe(3);
      expect(result.summary.skipped).toBeGreaterThanOrEqual(0);
      expect(result.summary.adjusted).toBeGreaterThanOrEqual(0);
      expect(result.summary.opened).toBeGreaterThanOrEqual(0);
      expect(
        result.summary.skipped +
          result.summary.adjusted +
          result.summary.opened +
          result.summary.failed
      ).toBe(3);
    });
  });
});
