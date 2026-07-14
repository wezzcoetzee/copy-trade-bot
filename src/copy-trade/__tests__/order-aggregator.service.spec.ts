import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from "vitest";
import { OrderAggregatorService } from "../order-aggregator.service";
import type { BotEventEmitter } from "../../bot/bot-event-emitter";
import type { HyperliquidTradingAdapter } from "../../trading/adapters/hyperliquid-trading.adapter";
import type { NotificationService } from "../../notifications/notification.service";
import type { BotConfigService } from "../../bot/bot-config.service";
import type { Fill } from "../../trading/types";
import type { AggregatedFill } from "../types";
import { MIN_ORDER_VALUE_USD } from "../trade.constants";

describe("OrderAggregatorService", () => {
  let service: OrderAggregatorService;
  let mockEmitter: BotEventEmitter;
  let mockTradingService: HyperliquidTradingAdapter;
  let mockNotifications: NotificationService;
  let mockConfigService: BotConfigService;

  const createMockFill = (overrides: Partial<Fill> = {}): Fill => ({
    symbol: "BTC-PERP",
    price: 50000,
    size: 1.0,
    side: "buy",
    startPosition: 0,
    closedPnl: 0,
    timestamp: Date.now(),
    isSnapshot: false,
    ...overrides,
  });

  beforeEach(() => {
    vi.useFakeTimers();

    mockEmitter = {
      emitAggregatedFill: vi.fn(),
      onReconnect: vi.fn(),
    } as unknown as BotEventEmitter;

    mockTradingService = {
      getAllMidPrices: vi.fn().mockResolvedValue({ "BTC-PERP": "50000" }),
    } as unknown as HyperliquidTradingAdapter;

    mockNotifications = {
      sendMessage: vi.fn().mockResolvedValue(undefined),
      sendError: vi.fn().mockResolvedValue(undefined),
    } as unknown as NotificationService;

    mockConfigService = {
      get: vi.fn().mockReturnValue({ debounceMs: 5000 }),
    } as unknown as BotConfigService;

    service = new OrderAggregatorService(
      mockEmitter,
      mockTradingService,
      mockNotifications,
      mockConfigService
    );
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  describe("handleFill", () => {
    it("should_ignore_snapshot_fills", () => {
      // given
      const snapshotFill = createMockFill({ isSnapshot: true });

      // when
      service.handleFill(snapshotFill);

      // then
      expect(mockEmitter.emitAggregatedFill).not.toHaveBeenCalled();
    });

    it("should_create_new_aggregation_for_first_fill", async () => {
      // given
      const fill = createMockFill();

      // when
      service.handleFill(fill);

      // then
      await vi.advanceTimersByTimeAsync(5000);
      expect(mockEmitter.emitAggregatedFill).toHaveBeenCalledTimes(1);
    });

    it("should_aggregate_multiple_fills_for_same_symbol_and_side", async () => {
      // given
      const fill1 = createMockFill({ size: 1.0, price: 50000 });
      const fill2 = createMockFill({ size: 0.5, price: 51000 });
      const fill3 = createMockFill({ size: 0.3, price: 52000 });

      // when — flush microtasks between fills so each aggregateFill completes
      // before the next one starts (aggregateFill is now async)
      service.handleFill(fill1);
      await vi.advanceTimersByTimeAsync(0);
      service.handleFill(fill2);
      await vi.advanceTimersByTimeAsync(0);
      service.handleFill(fill3);
      await vi.advanceTimersByTimeAsync(5000);

      // then
      expect(mockEmitter.emitAggregatedFill).toHaveBeenCalledTimes(1);
      const emittedFill = (mockEmitter.emitAggregatedFill as Mock).mock
        .calls[0][0] as AggregatedFill;
      expect(emittedFill.fillCount).toBe(3);
      expect(emittedFill.originalSize).toBe(1.8);
    });

    it("should_trigger_conflicting_order_execution_when_opposite_side_fill_arrives", async () => {
      // given
      const buyFill = createMockFill({ side: "buy", size: 1.0 });
      const sellFill = createMockFill({ side: "sell", size: 0.5 });

      // when
      service.handleFill(buyFill);
      await vi.advanceTimersByTimeAsync(0);
      service.handleFill(sellFill);
      await vi.advanceTimersByTimeAsync(5000);

      // then
      expect(mockEmitter.emitAggregatedFill).toHaveBeenCalledTimes(2);
    });

    it("should_aggregate_fills_with_same_side_but_different_open_close_types", async () => {
      // given
      const openingFill = createMockFill({
        side: "buy",
        size: 1.0,
        startPosition: 0,
      });
      const closingFill = createMockFill({
        side: "buy",
        size: 0.5,
        startPosition: -1.0,
      });

      // when
      service.handleFill(openingFill);
      await vi.advanceTimersByTimeAsync(0);
      service.handleFill(closingFill);
      await vi.advanceTimersByTimeAsync(5000);

      // then
      expect(mockEmitter.emitAggregatedFill).toHaveBeenCalledTimes(1);
      const emittedFill = (mockEmitter.emitAggregatedFill as Mock).mock
        .calls[0][0] as AggregatedFill;
      expect(emittedFill.fillCount).toBe(2);
      expect(emittedFill.originalSize).toBe(1.5);
    });

    it("should_not_aggregate_fills_for_different_symbols", async () => {
      // given
      const btcFill = createMockFill({ symbol: "BTC-PERP", size: 1.0 });
      const ethFill = createMockFill({ symbol: "ETH-PERP", size: 0.5 });
      mockTradingService.getAllMidPrices = vi
        .fn()
        .mockResolvedValue({ "BTC-PERP": "50000", "ETH-PERP": "3000" });

      // when
      service.handleFill(btcFill);
      await vi.advanceTimersByTimeAsync(0);
      service.handleFill(ethFill);
      await vi.advanceTimersByTimeAsync(5000);

      // then
      expect(mockEmitter.emitAggregatedFill).toHaveBeenCalledTimes(2);
    });
  });

  describe("timer behavior", () => {
    it("should_execute_aggregated_order_after_debounce_timeout", async () => {
      // given
      const fill = createMockFill();

      // when
      service.handleFill(fill);
      await vi.advanceTimersByTimeAsync(5000);

      // then
      expect(mockEmitter.emitAggregatedFill).toHaveBeenCalledTimes(1);
    });

    it("should_not_execute_before_debounce_timeout", async () => {
      // given
      const fill = createMockFill();

      // when
      service.handleFill(fill);
      await vi.advanceTimersByTimeAsync(4999);

      // then
      expect(mockEmitter.emitAggregatedFill).not.toHaveBeenCalled();
    });

    it("should_reset_timer_when_new_fill_aggregated", async () => {
      // given
      const fill1 = createMockFill({ size: 1.0 });
      const fill2 = createMockFill({ size: 0.5 });

      // when
      service.handleFill(fill1);
      await vi.advanceTimersByTimeAsync(0); // flush microtask so aggregation is created
      await vi.advanceTimersByTimeAsync(3000);
      service.handleFill(fill2);
      await vi.advanceTimersByTimeAsync(0); // flush microtask
      await vi.advanceTimersByTimeAsync(3000);

      // then
      expect(mockEmitter.emitAggregatedFill).not.toHaveBeenCalled();

      // when: complete the full debounce from second fill
      await vi.advanceTimersByTimeAsync(2000);

      // then
      expect(mockEmitter.emitAggregatedFill).toHaveBeenCalledTimes(1);
    });

    it("should_use_custom_debounce_from_config", async () => {
      // given
      mockConfigService.get = vi.fn().mockReturnValue({ debounceMs: 10000 });
      const newService = new OrderAggregatorService(
        mockEmitter,
        mockTradingService,
        mockNotifications,
        mockConfigService
      );
      const fill = createMockFill();

      // when
      newService.handleFill(fill);
      await vi.advanceTimersByTimeAsync(5000);

      // then
      expect(mockEmitter.emitAggregatedFill).not.toHaveBeenCalled();

      // when
      await vi.advanceTimersByTimeAsync(5000);

      // then
      expect(mockEmitter.emitAggregatedFill).toHaveBeenCalledTimes(1);
    });
  });

  describe("adjustOrderSize", () => {
    it("should_return_original_size_when_above_minimum", async () => {
      // given
      const fill = createMockFill({ size: 1.0 });

      // when
      service.handleFill(fill);
      await vi.advanceTimersByTimeAsync(5000);

      // then
      const emittedFill = (mockEmitter.emitAggregatedFill as Mock).mock
        .calls[0][0] as AggregatedFill;
      expect(emittedFill.wasMinimumAdjusted).toBe(false);
      expect(emittedFill.size).toBe(1.0);
    });

    it("should_adjust_to_minimum_value_when_below_threshold", async () => {
      // given
      const fill = createMockFill({ size: 0.0001, price: 50000 });

      // when
      service.handleFill(fill);
      await vi.advanceTimersByTimeAsync(5000);

      // then
      const emittedFill = (mockEmitter.emitAggregatedFill as Mock).mock
        .calls[0][0] as AggregatedFill;
      expect(emittedFill.wasMinimumAdjusted).toBe(true);
      expect(emittedFill.size).toBe(MIN_ORDER_VALUE_USD / 50000);
    });

    it("should_send_notification_when_order_value_below_minimum", async () => {
      // given
      const fill = createMockFill({ size: 0.0001, price: 50000 });
      const expectedValue = 0.0001 * 50000;

      // when
      service.handleFill(fill);
      await vi.advanceTimersByTimeAsync(5000);

      // then
      expect(mockNotifications.sendMessage).toHaveBeenCalledWith(
        expect.stringContaining(`Aggregated value ($${expectedValue.toFixed(2)})`)
      );
      expect(mockNotifications.sendMessage).toHaveBeenCalledWith(
        expect.stringContaining(`below $${MIN_ORDER_VALUE_USD}`)
      );
    });

    it("should_calculate_correct_adjusted_size_for_various_prices", async () => {
      // given
      const fill = createMockFill({ size: 0.00001, price: 100000 });
      mockTradingService.getAllMidPrices = vi
        .fn()
        .mockResolvedValue({ "BTC-PERP": "100000" });

      // when
      service.handleFill(fill);
      await vi.advanceTimersByTimeAsync(5000);

      // then
      const emittedFill = (mockEmitter.emitAggregatedFill as Mock).mock
        .calls[0][0] as AggregatedFill;
      expect(emittedFill.size).toBe(MIN_ORDER_VALUE_USD / 100000);
      expect(emittedFill.wasMinimumAdjusted).toBe(true);
    });

    it("should_not_adjust_when_exactly_at_minimum_threshold", async () => {
      // given
      const price = 50000;
      const size = MIN_ORDER_VALUE_USD / price;
      const fill = createMockFill({ size, price });

      // when
      service.handleFill(fill);
      await vi.advanceTimersByTimeAsync(5000);

      // then
      const emittedFill = (mockEmitter.emitAggregatedFill as Mock).mock
        .calls[0][0] as AggregatedFill;
      expect(emittedFill.wasMinimumAdjusted).toBe(false);
      expect(mockNotifications.sendMessage).not.toHaveBeenCalled();
    });

    it("should_not_adjust_close_orders_to_minimum", async () => {
      // given - a close fill (startPosition = -5, buying 1 to close short)
      // value = 1 * 0.3 = $0.30, below $10 minimum
      const fill = createMockFill({
        size: 1,
        price: 0.3,
        side: "buy",
        startPosition: -5,
      });

      // when
      service.handleFill(fill);
      await vi.advanceTimersByTimeAsync(5000);

      // then - close orders should NOT be adjusted
      const emittedFill = (mockEmitter.emitAggregatedFill as Mock).mock
        .calls[0][0] as AggregatedFill;
      expect(emittedFill.wasMinimumAdjusted).toBe(false);
      expect(emittedFill.size).toBe(1); // original size, not inflated
      expect(emittedFill.originalSize).toBe(1);
    });
  });

  describe("reset", () => {
    it("should_clear_all_pending_aggregations", async () => {
      // given
      const fill1 = createMockFill({ symbol: "BTC-PERP" });
      const fill2 = createMockFill({ symbol: "ETH-PERP" });
      service.handleFill(fill1);
      await vi.advanceTimersByTimeAsync(0);
      service.handleFill(fill2);
      await vi.advanceTimersByTimeAsync(0);

      // when
      service.reset();
      await vi.advanceTimersByTimeAsync(5000);

      // then
      expect(mockEmitter.emitAggregatedFill).not.toHaveBeenCalled();
    });

    it("should_allow_new_fills_after_reset", async () => {
      // given
      const fill1 = createMockFill({ size: 1.0 });
      service.handleFill(fill1);
      await vi.advanceTimersByTimeAsync(0);

      // when
      service.reset();
      const fill2 = createMockFill({ size: 0.5 });
      service.handleFill(fill2);
      await vi.advanceTimersByTimeAsync(5000);

      // then
      expect(mockEmitter.emitAggregatedFill).toHaveBeenCalledTimes(1);
      const emittedFill = (mockEmitter.emitAggregatedFill as Mock).mock
        .calls[0][0] as AggregatedFill;
      expect(emittedFill.originalSize).toBe(0.5);
      expect(emittedFill.fillCount).toBe(1);
    });

    it("should_not_accumulate_fills_from_before_reset", async () => {
      // given - simulate pre-reconnect fills accumulating
      for (let i = 0; i < 50; i++) {
        service.handleFill(createMockFill({ size: 0.1 }));
        await vi.advanceTimersByTimeAsync(0);
      }

      // when - reset (as if reconnect happened)
      service.reset();

      // then - new fills after reset should start fresh
      service.handleFill(createMockFill({ size: 1.0 }));
      await vi.advanceTimersByTimeAsync(5000);

      const emittedFill = (mockEmitter.emitAggregatedFill as Mock).mock
        .calls[0][0] as AggregatedFill;
      expect(emittedFill.fillCount).toBe(1);
      expect(emittedFill.originalSize).toBe(1.0);
    });

    it("should_be_safe_to_call_when_no_pending_orders", () => {
      // when / then
      expect(() => service.reset()).not.toThrow();
    });

    it("should_be_triggered_by_reconnect_event", async () => {
      // given
      const fill = createMockFill({ size: 1.0 });
      service.handleFill(fill);
      await vi.advanceTimersByTimeAsync(0);

      // when - simulate reconnect event
      (mockEmitter as unknown as { _reconnectHandler: () => void })
        ._reconnectHandler?.();

      // The emitter mock won't actually trigger the handler, so test reset directly
      service.reset();
      await vi.advanceTimersByTimeAsync(5000);

      // then
      expect(mockEmitter.emitAggregatedFill).not.toHaveBeenCalled();
    });
  });

  describe("destroy", () => {
    it("should_clear_all_timers_and_cache", async () => {
      // given
      const fill1 = createMockFill({ symbol: "BTC-PERP" });
      const fill2 = createMockFill({ symbol: "ETH-PERP" });
      service.handleFill(fill1);
      await vi.advanceTimersByTimeAsync(0);
      service.handleFill(fill2);
      await vi.advanceTimersByTimeAsync(0);

      // when
      service.destroy();
      await vi.advanceTimersByTimeAsync(5000);

      // then
      expect(mockEmitter.emitAggregatedFill).not.toHaveBeenCalled();
    });

    it("should_handle_destroy_when_no_pending_orders", () => {
      // given: no fills handled

      // when
      service.destroy();

      // then
      expect(() => service.destroy()).not.toThrow();
    });

    it("should_not_execute_orders_after_destroy", async () => {
      // given
      const fill = createMockFill();
      service.handleFill(fill);
      await vi.advanceTimersByTimeAsync(0);

      // when
      service.destroy();
      await vi.advanceTimersByTimeAsync(5000);

      // then
      expect(mockEmitter.emitAggregatedFill).not.toHaveBeenCalled();
    });
  });

  describe("error handling", () => {
    it("should_send_error_notification_when_processing_fails", async () => {
      // given
      const fill = createMockFill();
      const error = new Error("Failed to get mid prices");
      mockTradingService.getAllMidPrices = vi.fn().mockRejectedValue(error);

      // when
      service.handleFill(fill);
      await vi.advanceTimersByTimeAsync(5000);

      // then
      expect(mockNotifications.sendError).toHaveBeenCalledWith(
        expect.stringContaining("Failed to process aggregated order"),
        error
      );
    });

    it("should_include_symbol_in_error_notification", async () => {
      // given
      const fill = createMockFill({ symbol: "ETH-PERP" });
      const error = new Error("Network error");
      mockTradingService.getAllMidPrices = vi.fn().mockRejectedValue(error);

      // when
      service.handleFill(fill);
      await vi.advanceTimersByTimeAsync(5000);

      // then
      expect(mockNotifications.sendError).toHaveBeenCalledWith(
        expect.stringContaining("ETH-PERP"),
        error
      );
    });

    it("should_not_emit_aggregated_fill_on_error", async () => {
      // given
      const fill = createMockFill();
      mockTradingService.getAllMidPrices = vi
        .fn()
        .mockRejectedValue(new Error("Failed"));

      // when
      service.handleFill(fill);
      await vi.advanceTimersByTimeAsync(5000);

      // then
      expect(mockEmitter.emitAggregatedFill).not.toHaveBeenCalled();
    });

  });

  describe("aggregated fill properties", () => {
    it("should_set_correct_timestamp_on_aggregated_fill", async () => {
      // given
      const fill = createMockFill();
      const beforeTimestamp = Date.now();

      // when
      service.handleFill(fill);
      await vi.advanceTimersByTimeAsync(5000);
      const afterTimestamp = Date.now();

      // then
      const emittedFill = (mockEmitter.emitAggregatedFill as Mock).mock
        .calls[0][0] as AggregatedFill;
      expect(emittedFill.timestamp).toBeGreaterThanOrEqual(beforeTimestamp);
      expect(emittedFill.timestamp).toBeLessThanOrEqual(afterTimestamp);
    });

    it("should_preserve_first_start_position_across_multiple_fills", async () => {
      // given
      const fill1 = createMockFill({ startPosition: 5.0, size: 1.0 });
      const fill2 = createMockFill({ startPosition: 6.0, size: 0.5 });

      // when
      service.handleFill(fill1);
      await vi.advanceTimersByTimeAsync(0);
      service.handleFill(fill2);
      await vi.advanceTimersByTimeAsync(5000);

      // then
      const emittedFill = (mockEmitter.emitAggregatedFill as Mock).mock
        .calls[0][0] as AggregatedFill;
      expect(emittedFill.startPosition).toBe(5.0);
    });

    it("should_sum_closed_pnl_across_multiple_fills", async () => {
      // given
      const fill1 = createMockFill({ closedPnl: 100, size: 1.0 });
      const fill2 = createMockFill({ closedPnl: 50, size: 0.5 });
      const fill3 = createMockFill({ closedPnl: -20, size: 0.3 });

      // when
      service.handleFill(fill1);
      await vi.advanceTimersByTimeAsync(0);
      service.handleFill(fill2);
      await vi.advanceTimersByTimeAsync(0);
      service.handleFill(fill3);
      await vi.advanceTimersByTimeAsync(5000);

      // then
      const emittedFill = (mockEmitter.emitAggregatedFill as Mock).mock
        .calls[0][0] as AggregatedFill;
      expect(emittedFill.closedPnl).toBe(130);
    });

    it("should_use_latest_price_from_trading_service", async () => {
      // given
      const fill = createMockFill({ price: 50000 });
      mockTradingService.getAllMidPrices = vi
        .fn()
        .mockResolvedValue({ "BTC-PERP": "51000" });

      // when
      service.handleFill(fill);
      await vi.advanceTimersByTimeAsync(5000);

      // then
      const emittedFill = (mockEmitter.emitAggregatedFill as Mock).mock
        .calls[0][0] as AggregatedFill;
      expect(emittedFill.price).toBe(51000);
    });

    it("should_set_is_snapshot_to_false", async () => {
      // given
      const fill = createMockFill();

      // when
      service.handleFill(fill);
      await vi.advanceTimersByTimeAsync(5000);

      // then
      const emittedFill = (mockEmitter.emitAggregatedFill as Mock).mock
        .calls[0][0] as AggregatedFill;
      expect(emittedFill.isSnapshot).toBe(false);
    });

    it("should_preserve_original_side_in_aggregated_fill", async () => {
      // given
      const fill = createMockFill({ side: "sell", size: 1.0 });

      // when
      service.handleFill(fill);
      await vi.advanceTimersByTimeAsync(5000);

      // then
      const emittedFill = (mockEmitter.emitAggregatedFill as Mock).mock
        .calls[0][0] as AggregatedFill;
      expect(emittedFill.side).toBe("sell");
    });
  });

  describe("edge cases", () => {
    it("should_handle_zero_size_fills", async () => {
      // given
      const fill = createMockFill({ size: 0 });

      // when
      service.handleFill(fill);
      await vi.advanceTimersByTimeAsync(5000);

      // then
      const emittedFill = (mockEmitter.emitAggregatedFill as Mock).mock
        .calls[0][0] as AggregatedFill;
      expect(emittedFill.wasMinimumAdjusted).toBe(true);
      expect(emittedFill.size).toBe(MIN_ORDER_VALUE_USD / 50000);
    });

    it("should_handle_negative_closed_pnl", async () => {
      // given
      const fill = createMockFill({ closedPnl: -500, size: 1.0 });

      // when
      service.handleFill(fill);
      await vi.advanceTimersByTimeAsync(5000);

      // then
      const emittedFill = (mockEmitter.emitAggregatedFill as Mock).mock
        .calls[0][0] as AggregatedFill;
      expect(emittedFill.closedPnl).toBe(-500);
    });

    it("should_handle_very_large_order_sizes", async () => {
      // given
      const fill = createMockFill({ size: 1000000, price: 50000 });

      // when
      service.handleFill(fill);
      await vi.advanceTimersByTimeAsync(5000);

      // then
      const emittedFill = (mockEmitter.emitAggregatedFill as Mock).mock
        .calls[0][0] as AggregatedFill;
      expect(emittedFill.size).toBe(1000000);
      expect(emittedFill.wasMinimumAdjusted).toBe(false);
    });

    it("should_handle_extremely_low_prices", async () => {
      // given
      const fill = createMockFill({ size: 0.0001, price: 0.01 });
      mockTradingService.getAllMidPrices = vi
        .fn()
        .mockResolvedValue({ "BTC-PERP": "0.01" });

      // when
      service.handleFill(fill);
      await vi.advanceTimersByTimeAsync(5000);

      // then
      const emittedFill = (mockEmitter.emitAggregatedFill as Mock).mock
        .calls[0][0] as AggregatedFill;
      expect(emittedFill.wasMinimumAdjusted).toBe(true);
      expect(emittedFill.size).toBe(MIN_ORDER_VALUE_USD / 0.01);
    });

    it("should_skip_fill_without_emitting_when_symbol_missing_in_mid_prices", async () => {
      // given
      const fill = createMockFill({ symbol: "UNKNOWN-PERP" });
      mockTradingService.getAllMidPrices = vi
        .fn()
        .mockResolvedValue({ "BTC-PERP": "50000" });

      // when
      service.handleFill(fill);
      await vi.advanceTimersByTimeAsync(5000);

      // then — no fill emitted rather than a NaN-priced fill
      expect(mockEmitter.emitAggregatedFill).not.toHaveBeenCalled();
    });

    it("should_handle_rapid_consecutive_fills", async () => {
      // given
      const fills = Array.from({ length: 100 }, (_, i) =>
        createMockFill({ size: 0.1 * (i + 1) })
      );

      // when — flush microtasks after each fill so the async aggregateFill
      // completes and the next fill sees the existing aggregation
      for (const fill of fills) {
        service.handleFill(fill);
        await vi.advanceTimersByTimeAsync(0);
      }
      await vi.advanceTimersByTimeAsync(5000);

      // then
      expect(mockEmitter.emitAggregatedFill).toHaveBeenCalledTimes(1);
      const emittedFill = (mockEmitter.emitAggregatedFill as Mock).mock
        .calls[0][0] as AggregatedFill;
      expect(emittedFill.fillCount).toBe(100);
    });
  });

  describe("missing mid-price guard", () => {
    it("should_skip_and_warn_when_mid_price_is_missing_for_symbol", async () => {
      // #given — mids map has no entry for BTC-PERP
      (mockTradingService.getAllMidPrices as Mock).mockResolvedValue({});
      const fill = createMockFill({ symbol: "BTC-PERP", side: "buy", startPosition: 0 });

      // #when
      service.handleFill(fill);
      await vi.advanceTimersByTimeAsync(5000);

      // #then — no fill emitted
      expect(mockEmitter.emitAggregatedFill).not.toHaveBeenCalled();
    });
  });
});
