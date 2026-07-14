import { describe, it, expect, vi, beforeEach } from "vitest";
import { BotEventEmitter } from "../bot-event-emitter";
import type { Fill } from "../../trading/types";
import type { AggregatedFill } from "../../copy-trade/types";

describe("BotEventEmitter", () => {
  let emitter: BotEventEmitter;

  beforeEach(() => {
    emitter = new BotEventEmitter();
  });

  describe("onFill", () => {
    it("should_register_fill_event_handler", () => {
      // #given
      const handler = vi.fn();

      // #when
      emitter.onFill(handler);

      // #then
      expect(handler).not.toHaveBeenCalled();
    });

    it("should_call_handler_when_fill_emitted", () => {
      // #given
      const handler = vi.fn();
      const fill: Fill = {
        symbol: "BTC-USD",
        price: 50000,
        size: 0.1,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
      };
      emitter.onFill(handler);

      // #when
      emitter.emitFill(fill);

      // #then
      expect(handler).toHaveBeenCalledWith(fill);
    });

    it("should_call_handler_once_per_emission", () => {
      // #given
      const handler = vi.fn();
      const fill: Fill = {
        symbol: "ETH-USD",
        price: 3000,
        size: 1,
        side: "sell",
        startPosition: 2,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
      };
      emitter.onFill(handler);

      // #when
      emitter.emitFill(fill);

      // #then
      expect(handler).toHaveBeenCalledTimes(1);
    });

    it("should_call_multiple_handlers_when_fill_emitted", () => {
      // #given
      const handler1 = vi.fn();
      const handler2 = vi.fn();
      const fill: Fill = {
        symbol: "SOL-USD",
        price: 100,
        size: 10,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
      };
      emitter.onFill(handler1);
      emitter.onFill(handler2);

      // #when
      emitter.emitFill(fill);

      // #then
      expect(handler1).toHaveBeenCalledWith(fill);
      expect(handler2).toHaveBeenCalledWith(fill);
    });

    it("should_handle_multiple_fill_emissions", () => {
      // #given
      const handler = vi.fn();
      const fill1: Fill = {
        symbol: "BTC-USD",
        price: 50000,
        size: 0.1,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
      };
      const fill2: Fill = {
        symbol: "ETH-USD",
        price: 3000,
        size: 1,
        side: "sell",
        startPosition: 2,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
      };
      emitter.onFill(handler);

      // #when
      emitter.emitFill(fill1);
      emitter.emitFill(fill2);

      // #then
      expect(handler).toHaveBeenCalledTimes(2);
      expect(handler).toHaveBeenNthCalledWith(1, fill1);
      expect(handler).toHaveBeenNthCalledWith(2, fill2);
    });

    it("should_handle_fill_with_snapshot_true", () => {
      // #given
      const handler = vi.fn();
      const fill: Fill = {
        symbol: "BTC-USD",
        price: 50000,
        size: 0.1,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: true,
      };
      emitter.onFill(handler);

      // #when
      emitter.emitFill(fill);

      // #then
      expect(handler).toHaveBeenCalledWith(fill);
    });

    it("should_handle_fill_with_negative_closed_pnl", () => {
      // #given
      const handler = vi.fn();
      const fill: Fill = {
        symbol: "BTC-USD",
        price: 50000,
        size: 0.1,
        side: "sell",
        startPosition: 0.5,
        closedPnl: -250,
        timestamp: Date.now(),
        isSnapshot: false,
      };
      emitter.onFill(handler);

      // #when
      emitter.emitFill(fill);

      // #then
      expect(handler).toHaveBeenCalledWith(fill);
    });

    it("should_handle_fill_with_zero_size", () => {
      // #given
      const handler = vi.fn();
      const fill: Fill = {
        symbol: "BTC-USD",
        price: 50000,
        size: 0,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
      };
      emitter.onFill(handler);

      // #when
      emitter.emitFill(fill);

      // #then
      expect(handler).toHaveBeenCalledWith(fill);
    });
  });

  describe("emitFill", () => {
    it("should_not_throw_when_no_handlers_registered", () => {
      // #given
      const fill: Fill = {
        symbol: "BTC-USD",
        price: 50000,
        size: 0.1,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
      };

      // #when / #then
      expect(() => emitter.emitFill(fill)).not.toThrow();
    });

    it("should_emit_fill_with_correct_event_name", () => {
      // #given
      const handler = vi.fn();
      const fill: Fill = {
        symbol: "BTC-USD",
        price: 50000,
        size: 0.1,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
      };
      emitter.onFill(handler);

      // #when
      emitter.emitFill(fill);

      // #then
      expect(handler).toHaveBeenCalledWith(fill);
    });
  });

  describe("onAggregatedFill", () => {
    it("should_register_aggregated_fill_event_handler", () => {
      // #given
      const handler = vi.fn();

      // #when
      emitter.onAggregatedFill(handler);

      // #then
      expect(handler).not.toHaveBeenCalled();
    });

    it("should_call_handler_when_aggregated_fill_emitted", () => {
      // #given
      const handler = vi.fn();
      const aggregatedFill: AggregatedFill = {
        symbol: "BTC-USD",
        price: 50000,
        size: 0.1,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.15,
        fillCount: 3,
        wasMinimumAdjusted: true,
      };
      emitter.onAggregatedFill(handler);

      // #when
      emitter.emitAggregatedFill(aggregatedFill);

      // #then
      expect(handler).toHaveBeenCalledWith(aggregatedFill);
    });

    it("should_call_handler_once_per_emission", () => {
      // #given
      const handler = vi.fn();
      const aggregatedFill: AggregatedFill = {
        symbol: "ETH-USD",
        price: 3000,
        size: 2,
        side: "sell",
        startPosition: 5,
        closedPnl: 500,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 2.5,
        fillCount: 5,
        wasMinimumAdjusted: false,
      };
      emitter.onAggregatedFill(handler);

      // #when
      emitter.emitAggregatedFill(aggregatedFill);

      // #then
      expect(handler).toHaveBeenCalledTimes(1);
    });

    it("should_call_multiple_handlers_when_aggregated_fill_emitted", () => {
      // #given
      const handler1 = vi.fn();
      const handler2 = vi.fn();
      const aggregatedFill: AggregatedFill = {
        symbol: "SOL-USD",
        price: 100,
        size: 10,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 12,
        fillCount: 2,
        wasMinimumAdjusted: true,
      };
      emitter.onAggregatedFill(handler1);
      emitter.onAggregatedFill(handler2);

      // #when
      emitter.emitAggregatedFill(aggregatedFill);

      // #then
      expect(handler1).toHaveBeenCalledWith(aggregatedFill);
      expect(handler2).toHaveBeenCalledWith(aggregatedFill);
    });

    it("should_handle_multiple_aggregated_fill_emissions", () => {
      // #given
      const handler = vi.fn();
      const fill1: AggregatedFill = {
        symbol: "BTC-USD",
        price: 50000,
        size: 0.1,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.15,
        fillCount: 3,
        wasMinimumAdjusted: true,
      };
      const fill2: AggregatedFill = {
        symbol: "ETH-USD",
        price: 3000,
        size: 1,
        side: "sell",
        startPosition: 2,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 1,
        fillCount: 1,
        wasMinimumAdjusted: false,
      };
      emitter.onAggregatedFill(handler);

      // #when
      emitter.emitAggregatedFill(fill1);
      emitter.emitAggregatedFill(fill2);

      // #then
      expect(handler).toHaveBeenCalledTimes(2);
      expect(handler).toHaveBeenNthCalledWith(1, fill1);
      expect(handler).toHaveBeenNthCalledWith(2, fill2);
    });

    it("should_handle_aggregated_fill_with_zero_fill_count", () => {
      // #given
      const handler = vi.fn();
      const aggregatedFill: AggregatedFill = {
        symbol: "BTC-USD",
        price: 50000,
        size: 0.1,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.1,
        fillCount: 0,
        wasMinimumAdjusted: false,
      };
      emitter.onAggregatedFill(handler);

      // #when
      emitter.emitAggregatedFill(aggregatedFill);

      // #then
      expect(handler).toHaveBeenCalledWith(aggregatedFill);
    });

    it("should_handle_aggregated_fill_with_large_fill_count", () => {
      // #given
      const handler = vi.fn();
      const aggregatedFill: AggregatedFill = {
        symbol: "BTC-USD",
        price: 50000,
        size: 1,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 1.5,
        fillCount: 100,
        wasMinimumAdjusted: true,
      };
      emitter.onAggregatedFill(handler);

      // #when
      emitter.emitAggregatedFill(aggregatedFill);

      // #then
      expect(handler).toHaveBeenCalledWith(aggregatedFill);
    });
  });

  describe("emitAggregatedFill", () => {
    it("should_not_throw_when_no_handlers_registered", () => {
      // #given
      const aggregatedFill: AggregatedFill = {
        symbol: "BTC-USD",
        price: 50000,
        size: 0.1,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.15,
        fillCount: 3,
        wasMinimumAdjusted: true,
      };

      // #when / #then
      expect(() => emitter.emitAggregatedFill(aggregatedFill)).not.toThrow();
    });

    it("should_emit_aggregated_fill_with_correct_event_name", () => {
      // #given
      const handler = vi.fn();
      const aggregatedFill: AggregatedFill = {
        symbol: "BTC-USD",
        price: 50000,
        size: 0.1,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.15,
        fillCount: 3,
        wasMinimumAdjusted: true,
      };
      emitter.onAggregatedFill(handler);

      // #when
      emitter.emitAggregatedFill(aggregatedFill);

      // #then
      expect(handler).toHaveBeenCalledWith(aggregatedFill);
    });
  });

  describe("removeAllListeners", () => {
    it("should_remove_all_fill_event_listeners", () => {
      // #given
      const handler = vi.fn();
      const fill: Fill = {
        symbol: "BTC-USD",
        price: 50000,
        size: 0.1,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
      };
      emitter.onFill(handler);

      // #when
      emitter.removeAllListeners();
      emitter.emitFill(fill);

      // #then
      expect(handler).not.toHaveBeenCalled();
    });

    it("should_remove_all_aggregated_fill_event_listeners", () => {
      // #given
      const handler = vi.fn();
      const aggregatedFill: AggregatedFill = {
        symbol: "BTC-USD",
        price: 50000,
        size: 0.1,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.15,
        fillCount: 3,
        wasMinimumAdjusted: true,
      };
      emitter.onAggregatedFill(handler);

      // #when
      emitter.removeAllListeners();
      emitter.emitAggregatedFill(aggregatedFill);

      // #then
      expect(handler).not.toHaveBeenCalled();
    });

    it("should_remove_multiple_listeners_of_different_types", () => {
      // #given
      const fillHandler = vi.fn();
      const aggregatedFillHandler = vi.fn();
      const fill: Fill = {
        symbol: "BTC-USD",
        price: 50000,
        size: 0.1,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
      };
      const aggregatedFill: AggregatedFill = {
        ...fill,
        originalSize: 0.15,
        fillCount: 3,
        wasMinimumAdjusted: true,
      };
      emitter.onFill(fillHandler);
      emitter.onAggregatedFill(aggregatedFillHandler);

      // #when
      emitter.removeAllListeners();
      emitter.emitFill(fill);
      emitter.emitAggregatedFill(aggregatedFill);

      // #then
      expect(fillHandler).not.toHaveBeenCalled();
      expect(aggregatedFillHandler).not.toHaveBeenCalled();
    });

    it("should_not_throw_when_called_with_no_listeners", () => {
      // #when / #then
      expect(() => emitter.removeAllListeners()).not.toThrow();
    });

    it("should_allow_adding_listeners_after_removal", () => {
      // #given
      const handler1 = vi.fn();
      const handler2 = vi.fn();
      const fill: Fill = {
        symbol: "BTC-USD",
        price: 50000,
        size: 0.1,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
      };
      emitter.onFill(handler1);
      emitter.removeAllListeners();

      // #when
      emitter.onFill(handler2);
      emitter.emitFill(fill);

      // #then
      expect(handler1).not.toHaveBeenCalled();
      expect(handler2).toHaveBeenCalledWith(fill);
    });
  });

  describe("event_isolation", () => {
    it("should_not_trigger_fill_handler_when_aggregated_fill_emitted", () => {
      // #given
      const fillHandler = vi.fn();
      const aggregatedFill: AggregatedFill = {
        symbol: "BTC-USD",
        price: 50000,
        size: 0.1,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
        originalSize: 0.15,
        fillCount: 3,
        wasMinimumAdjusted: true,
      };
      emitter.onFill(fillHandler);

      // #when
      emitter.emitAggregatedFill(aggregatedFill);

      // #then
      expect(fillHandler).not.toHaveBeenCalled();
    });

    it("should_not_trigger_aggregated_fill_handler_when_fill_emitted", () => {
      // #given
      const aggregatedFillHandler = vi.fn();
      const fill: Fill = {
        symbol: "BTC-USD",
        price: 50000,
        size: 0.1,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
      };
      emitter.onAggregatedFill(aggregatedFillHandler);

      // #when
      emitter.emitFill(fill);

      // #then
      expect(aggregatedFillHandler).not.toHaveBeenCalled();
    });

    it("should_handle_both_event_types_independently", () => {
      // #given
      const fillHandler = vi.fn();
      const aggregatedFillHandler = vi.fn();
      const fill: Fill = {
        symbol: "BTC-USD",
        price: 50000,
        size: 0.1,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
      };
      const aggregatedFill: AggregatedFill = {
        ...fill,
        originalSize: 0.15,
        fillCount: 3,
        wasMinimumAdjusted: true,
      };
      emitter.onFill(fillHandler);
      emitter.onAggregatedFill(aggregatedFillHandler);

      // #when
      emitter.emitFill(fill);
      emitter.emitAggregatedFill(aggregatedFill);

      // #then
      expect(fillHandler).toHaveBeenCalledWith(fill);
      expect(fillHandler).toHaveBeenCalledTimes(1);
      expect(aggregatedFillHandler).toHaveBeenCalledWith(aggregatedFill);
      expect(aggregatedFillHandler).toHaveBeenCalledTimes(1);
    });
  });
});
