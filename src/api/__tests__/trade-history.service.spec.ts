import { describe, it, expect, beforeEach, vi } from "vitest";
import { TradeHistoryService, MAX_DATE_RANGE_MS } from "../trade-history.service";
import { createMockDb } from "@/src/test-support/mock-db";

const DAY_MS = 24 * 60 * 60 * 1000;

describe("TradeHistoryService", () => {
  let mockDb: ReturnType<typeof createMockDb>;
  let service: TradeHistoryService;

  beforeEach(() => {
    mockDb = createMockDb();
    mockDb.Trade.aggregate.mockResolvedValue({ total: 0 });
    service = new TradeHistoryService(mockDb.db);
  });

  describe("validateDateRange", () => {
    it("should_reject_a_range_exceeding_90_days", () => {
      // #given a from/to spanning 91 days
      const from = new Date("2024-01-01");
      const to = new Date(from.getTime() + 91 * DAY_MS);

      // #when validating
      const error = service.validateDateRange(from, to);

      // #then returns an error message
      expect(error).toBe("Date range too large");
    });

    it("should_accept_a_range_of_exactly_90_days", () => {
      // #given a from/to spanning exactly 90 days
      const from = new Date("2024-01-01");
      const to = new Date(from.getTime() + 90 * DAY_MS);

      // #when validating
      const error = service.validateDateRange(from, to);

      // #then no error
      expect(error).toBeNull();
    });

    it("should_accept_a_range_under_90_days", () => {
      // #given a from/to spanning 30 days
      const from = new Date("2024-01-01");
      const to = new Date(from.getTime() + 30 * DAY_MS);

      // #when validating
      const error = service.validateDateRange(from, to);

      // #then no error
      expect(error).toBeNull();
    });

    it("should_return_null_when_only_from_is_provided", () => {
      // #given only from
      const from = new Date("2024-01-01");

      // #when validating with no to
      const error = service.validateDateRange(from, undefined);

      // #then no error
      expect(error).toBeNull();
    });

    it("should_return_null_when_neither_bound_is_provided", () => {
      // #when validating with no bounds
      const error = service.validateDateRange(undefined, undefined);

      // #then no error
      expect(error).toBeNull();
    });
  });

  describe("getTradeHistory", () => {
    it("should_omit_total_when_includeTotal_is_false", async () => {
      // #given includeTotal is false
      const params = {
        botId: "bot-1",
        page: 1,
        limit: 10,
        includeTotal: false,
      };

      // #when fetching trade history
      const result = await service.getTradeHistory(params);

      // #then count query is not called and total is absent
      expect(mockDb.Trade.aggregate).not.toHaveBeenCalled();
      expect(result).not.toHaveProperty("total");
    });

    it("should_include_total_when_includeTotal_is_true", async () => {
      // #given includeTotal is true and count returns 5
      mockDb.Trade.aggregate.mockResolvedValue({ total: 5 });
      const params = {
        botId: "bot-1",
        page: 1,
        limit: 10,
        includeTotal: true,
      };

      // #when fetching trade history
      const result = await service.getTradeHistory(params);

      // #then count query is called and total is present
      expect(mockDb.Trade.aggregate).toHaveBeenCalled();
      expect(result.total).toBe(5);
    });

    it("should_apply_correct_pagination_skip", async () => {
      // #given page 3 with limit 10
      const params = {
        botId: "bot-1",
        page: 3,
        limit: 10,
        includeTotal: false,
      };

      // #when fetching
      await service.getTradeHistory(params);

      // #then skip is (page-1)*limit = 20
      expect(mockDb.Trade.offset).toHaveBeenCalledWith(20);
      expect(mockDb.Trade.limit).toHaveBeenCalledWith(10);
    });

    it("should_filter_by_symbol_when_provided", async () => {
      // #given a symbol filter
      const params = {
        botId: "bot-1",
        page: 1,
        limit: 10,
        includeTotal: false,
        symbol: "BTC",
      };

      // #when fetching
      await service.getTradeHistory(params);

      // #then where includes symbol
      expect(mockDb.Trade.where).toHaveBeenCalledWith({ symbol: "BTC" });
    });

    it("should_apply_createdAt_bounds_when_from_and_to_are_provided", async () => {
      // #given from/to dates
      const from = new Date("2024-01-01");
      const to = new Date("2024-01-31");
      const params = {
        botId: "bot-1",
        page: 1,
        limit: 10,
        includeTotal: false,
        from,
        to,
      };

      // #when fetching
      await service.getTradeHistory(params);

      // #then where.createdAt matches the bounds
      const createdAt = { gte: vi.fn(), lte: vi.fn() };
      for (const [filter] of mockDb.Trade.where.mock.calls) {
        if (typeof filter === "function") filter({ createdAt });
      }
      expect(createdAt.gte).toHaveBeenCalledWith(from);
      expect(createdAt.lte).toHaveBeenCalledWith(to);
    });
  });

  describe("MAX_DATE_RANGE_MS", () => {
    it("should_equal_90_days_in_milliseconds", () => {
      expect(MAX_DATE_RANGE_MS).toBe(90 * DAY_MS);
    });
  });
});
