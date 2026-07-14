import { describe, it, expect, beforeEach, vi, type Mock } from "vitest";
import { PositionCloseService } from "../position-close.service";
import type { HyperliquidTradingAdapter } from "../../trading/adapters/hyperliquid-trading.adapter";
import type { Position } from "../../trading/types";
import { AsyncMutex } from "../../common/async-mutex";

describe("PositionCloseService", () => {
  let service: PositionCloseService;
  let mockTradingService: Partial<HyperliquidTradingAdapter>;
  const botWalletAddress = "0xbot123";

  beforeEach(() => {
    mockTradingService = {
      getUserPositions: vi.fn(),
      closePosition: vi.fn(),
    };
    service = new PositionCloseService(
      mockTradingService as HyperliquidTradingAdapter,
      botWalletAddress,
      new AsyncMutex()
    );
  });

  describe("closeAllPositions", () => {
    it("should_return_empty_result_when_no_positions_exist", async () => {
      // #given no positions exist
      (mockTradingService.getUserPositions as Mock).mockResolvedValue([]);

      // #when closing all positions
      const result = await service.closeAllPositions();

      // #then returns empty result with zero totalClosed
      expect(result.totalClosed).toBe(0);
      expect(result.results).toEqual([]);
    });

    it("should_close_all_positions_successfully_when_all_close_operations_succeed", async () => {
      // #given multiple open positions
      const positions: Position[] = [
        {
          symbol: "ETH",
          size: 1.5,
          side: "long",
          entryPrice: 3000,
          positionValue: 4500,
          leverage: 5,
          maxLeverage: 50,
        },
        {
          symbol: "BTC",
          size: 0.1,
          side: "short",
          entryPrice: 50000,
          positionValue: 5000,
          leverage: 10,
          maxLeverage: 50,
        },
      ];
      (mockTradingService.getUserPositions as Mock).mockResolvedValue(positions);
      (mockTradingService.closePosition as Mock)
        .mockResolvedValueOnce({ orderId: "order1", price: 3100 })
        .mockResolvedValueOnce({ orderId: "order2", price: 49500 });

      // #when closing all positions
      const result = await service.closeAllPositions();

      // #then all positions are successfully closed
      expect(result.totalClosed).toBe(2);
      expect(result.results).toHaveLength(2);
      expect(result.results.every((r) => r.success)).toBe(true);
    });

    it("should_report_correct_totalClosed_when_some_close_operations_fail", async () => {
      // #given multiple positions where one close operation will fail
      const positions: Position[] = [
        {
          symbol: "ETH",
          size: 1.5,
          side: "long",
          entryPrice: 3000,
          positionValue: 4500,
          leverage: 5,
          maxLeverage: 50,
        },
        {
          symbol: "BTC",
          size: 0.1,
          side: "short",
          entryPrice: 50000,
          positionValue: 5000,
          leverage: 10,
          maxLeverage: 50,
        },
      ];
      (mockTradingService.getUserPositions as Mock).mockResolvedValue(positions);
      (mockTradingService.closePosition as Mock)
        .mockResolvedValueOnce({ orderId: "order1", price: 3100 })
        .mockRejectedValueOnce(new Error("Insufficient liquidity"));

      // #when closing all positions
      const result = await service.closeAllPositions();

      // #then totalClosed reflects only successful closes
      expect(result.totalClosed).toBe(1);
      expect(result.results.filter((r) => r.success)).toHaveLength(1);
      expect(result.results.filter((r) => !r.success)).toHaveLength(1);
    });

    it("should_close_all_positions_concurrently_when_21_or_more_positions_exist", async () => {
      // #given 21 positions that each resolve with a unique orderId
      const positions: Position[] = Array.from({ length: 21 }, (_, i) => ({
        symbol: `COIN${i}`,
        size: 1,
        side: "long" as const,
        entryPrice: 100,
        positionValue: 100,
        leverage: 1,
        maxLeverage: 50,
      }));
      (mockTradingService.getUserPositions as Mock).mockResolvedValue(positions);
      (mockTradingService.closePosition as Mock).mockResolvedValue({
        orderId: "order",
        price: 100,
      });

      // #when closing all positions
      const result = await service.closeAllPositions();

      // #then all 21 positions are closed across two batches
      expect(result.totalClosed).toBe(21);
      expect(result.results).toHaveLength(21);
      expect(mockTradingService.closePosition).toHaveBeenCalledTimes(21);
    });

    it("should_include_failure_result_for_rejected_settlement_in_concurrent_batch", async () => {
      // #given 5 positions where the third will reject at the trading adapter level
      const positions: Position[] = Array.from({ length: 5 }, (_, i) => ({
        symbol: `COIN${i}`,
        size: 1,
        side: "long" as const,
        entryPrice: 100,
        positionValue: 100,
        leverage: 1,
        maxLeverage: 50,
      }));
      (mockTradingService.getUserPositions as Mock).mockResolvedValue(positions);
      (mockTradingService.closePosition as Mock)
        .mockResolvedValue({ orderId: "order", price: 100 })
        .mockResolvedValueOnce({ orderId: "order0", price: 100 })
        .mockResolvedValueOnce({ orderId: "order1", price: 100 })
        .mockRejectedValueOnce(new Error("Rate limited"))
        .mockResolvedValueOnce({ orderId: "order3", price: 100 })
        .mockResolvedValueOnce({ orderId: "order4", price: 100 });

      // #when closing all positions
      const result = await service.closeAllPositions();

      // #then the failed position is reported as a failure, others succeed
      expect(result.totalClosed).toBe(4);
      expect(result.results.filter((r) => !r.success)).toHaveLength(1);
      expect(result.results.find((r) => !r.success)?.error).toBe(
        "Rate limited"
      );
    });

    it("should_close_remaining_positions_when_one_throws_mid_loop_with_three_positions", async () => {
      // #given three positions where the second one throws mid-loop
      const positions: Position[] = [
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
          symbol: "ETH",
          size: 1.5,
          side: "long",
          entryPrice: 3000,
          positionValue: 4500,
          leverage: 5,
          maxLeverage: 50,
        },
        {
          symbol: "SOL",
          size: 10,
          side: "short",
          entryPrice: 100,
          positionValue: 1000,
          leverage: 5,
          maxLeverage: 50,
        },
      ];
      (mockTradingService.getUserPositions as Mock).mockResolvedValue(positions);
      (mockTradingService.closePosition as Mock)
        .mockResolvedValueOnce({ orderId: "order-btc", price: 49500 })
        .mockRejectedValueOnce(new Error("ETH close failed"))
        .mockResolvedValueOnce({ orderId: "order-sol", price: 99 });

      // #when closing all positions
      const result = await service.closeAllPositions();

      // #then all three are attempted, two succeed, one fails
      expect(mockTradingService.closePosition).toHaveBeenCalledTimes(3);
      expect(result.totalClosed).toBe(2);
      expect(result.results).toHaveLength(3);
      const failedResult = result.results.find((r) => !r.success);
      expect(failedResult?.symbol).toBe("ETH");
      expect(failedResult?.error).toBe("ETH close failed");
      const successSymbols = result.results
        .filter((r) => r.success)
        .map((r) => r.symbol);
      expect(successSymbols).toContain("BTC");
      expect(successSymbols).toContain("SOL");
    });
  });

  describe("closeSinglePosition", () => {
    it("should_return_success_result_with_orderId_and_price_when_close_succeeds", async () => {
      // #given a long position and successful close operation
      const position: Position = {
        symbol: "ETH",
        size: 1.5,
        side: "long",
        entryPrice: 3000,
        positionValue: 4500,
        leverage: 5,
        maxLeverage: 50,
      };
      (mockTradingService.closePosition as Mock).mockResolvedValue({
        orderId: "order123",
        price: 3100,
      });

      // #when closing the position
      const result = await service.closeSinglePosition(position);

      // #then returns success result with order details
      expect(result).toEqual({
        symbol: "ETH",
        size: 1.5,
        side: "long",
        success: true,
        orderId: "order123",
        price: 3100,
      });
    });

    it("should_return_failure_result_with_error_message_when_close_fails", async () => {
      // #given a position and close operation that throws error
      const position: Position = {
        symbol: "BTC",
        size: 0.5,
        side: "short",
        entryPrice: 50000,
        positionValue: 25000,
        leverage: 10,
        maxLeverage: 50,
      };
      const error = new Error("Network timeout");
      (mockTradingService.closePosition as Mock).mockRejectedValue(error);

      // #when closing the position
      const result = await service.closeSinglePosition(position);

      // #then returns failure result with error message
      expect(result).toEqual({
        symbol: "BTC",
        size: 0.5,
        side: "short",
        success: false,
        error: "Network timeout",
      });
    });

    it("should_pass_isLongPosition_true_when_position_side_is_long", async () => {
      // #given a long position
      const position: Position = {
        symbol: "ETH",
        size: 1.0,
        side: "long",
        entryPrice: 3000,
        positionValue: 3000,
        leverage: 5,
        maxLeverage: 50,
      };
      (mockTradingService.closePosition as Mock).mockResolvedValue({
        orderId: "order1",
        price: 3000,
      });

      // #when closing the position
      await service.closeSinglePosition(position);

      // #then closePosition is called with isLongPosition=true
      expect(mockTradingService.closePosition).toHaveBeenCalledWith(
        "ETH",
        1.0,
        true
      );
    });

    it("should_pass_isLongPosition_false_when_position_side_is_short", async () => {
      // #given a short position
      const position: Position = {
        symbol: "BTC",
        size: 0.5,
        side: "short",
        entryPrice: 50000,
        positionValue: 25000,
        leverage: 10,
        maxLeverage: 50,
      };
      (mockTradingService.closePosition as Mock).mockResolvedValue({
        orderId: "order2",
        price: 49000,
      });

      // #when closing the position
      await service.closeSinglePosition(position);

      // #then closePosition is called with isLongPosition=false
      expect(mockTradingService.closePosition).toHaveBeenCalledWith(
        "BTC",
        0.5,
        false
      );
    });
  });
});
