import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { HyperliquidTradingAdapter } from "../hyperliquid-trading.adapter";

const mockMeta = vi.fn();
const mockClearinghouseState = vi.fn();
const mockSpotClearinghouseState = vi.fn();
const mockAllMids = vi.fn();
const mockMetaAndAssetCtxs = vi.fn();
const mockUpdateLeverage = vi.fn();
const mockOrder = vi.fn();

vi.mock("@nktkas/hyperliquid", () => ({
  HttpTransport: vi.fn(function() {
    return {};
  }),
  InfoClient: vi.fn(function() {
    return {
      meta: mockMeta,
      clearinghouseState: mockClearinghouseState,
      spotClearinghouseState: mockSpotClearinghouseState,
      allMids: mockAllMids,
      metaAndAssetCtxs: mockMetaAndAssetCtxs,
    };
  }),
  ExchangeClient: vi.fn(function() {
    return {
      updateLeverage: mockUpdateLeverage,
      order: mockOrder,
    };
  }),
}));

vi.mock("viem/accounts", () => ({
  privateKeyToAccount: vi.fn(() => ({
    address: "0xabcdef1234567890abcdef1234567890abcdef12",
  })),
}));

vi.mock("../../../bot/logger", () => ({
  createLogger: () => ({
    info: vi.fn(),
    log: vi.fn(),
    debug: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  }),
}));

describe("HyperliquidTradingAdapter", () => {
  let adapter: HyperliquidTradingAdapter;

  const PRIVATE_KEY = "0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef";
  const WALLET_ADDRESS = "0xabcdef1234567890abcdef1234567890abcdef12" as `0x${string}`;

  beforeEach(() => {
    vi.clearAllMocks();
    adapter = new HyperliquidTradingAdapter(PRIVATE_KEY);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe("initialize", () => {
    it("should_create_transport_and_info_client", async () => {
      // given
      mockMeta.mockResolvedValue({
        universe: [],
      });

      // when
      await adapter.initialize();

      // then
      const { HttpTransport, InfoClient } = await import("@nktkas/hyperliquid");
      expect(HttpTransport).toHaveBeenCalledTimes(1);
      expect(InfoClient).toHaveBeenCalledTimes(1);
    });

    it("should_create_exchange_client_when_private_key_provided", async () => {
      // given
      mockMeta.mockResolvedValue({
        universe: [],
      });

      // when
      await adapter.initialize();

      // then
      const { ExchangeClient } = await import("@nktkas/hyperliquid");
      const { privateKeyToAccount } = await import("viem/accounts");
      expect(privateKeyToAccount).toHaveBeenCalledWith(PRIVATE_KEY);
      expect(ExchangeClient).toHaveBeenCalledTimes(1);
    });

    it("should_load_asset_metadata", async () => {
      // given
      mockMeta.mockResolvedValue({
        universe: [
          { name: "BTC-PERP", maxLeverage: 50, szDecimals: 4 },
          { name: "ETH-PERP", maxLeverage: 20, szDecimals: 3 },
        ],
      });

      // when
      await adapter.initialize();

      // then
      expect(mockMeta).toHaveBeenCalledTimes(1);
    });

    it("should_handle_empty_asset_list", async () => {
      // given
      mockMeta.mockResolvedValue({
        universe: [],
      });

      // when
      await adapter.initialize();

      // then
      expect(mockMeta).toHaveBeenCalledTimes(1);
    });

    it("should_handle_metadata_loading_failure", async () => {
      // given
      mockMeta.mockRejectedValue(new Error("Network error"));

      // when
      await adapter.initialize();

      // then
      expect(mockMeta).toHaveBeenCalledTimes(1);
    });

    it("should_throw_error_when_private_key_is_missing", async () => {
      // given
      const adapterWithoutKey = new HyperliquidTradingAdapter("");

      // when & then
      await expect(adapterWithoutKey.initialize()).rejects.toThrow(
        "Private key is required for HyperliquidTradingAdapter"
      );
    });

    it("should_throw_error_when_private_key_is_undefined", async () => {
      // given
      const adapterWithoutKey = new HyperliquidTradingAdapter(undefined as unknown as string);

      // when & then
      await expect(adapterWithoutKey.initialize()).rejects.toThrow(
        "Private key is required for HyperliquidTradingAdapter"
      );
    });
  });

  describe("loadAssetMeta", () => {
    it("should_populate_asset_meta_map_with_correct_indices", async () => {
      // given
      mockMeta.mockResolvedValue({
        universe: [
          { name: "BTC-PERP", maxLeverage: 50, szDecimals: 4 },
          { name: "ETH-PERP", maxLeverage: 20, szDecimals: 3 },
          { name: "SOL-PERP", maxLeverage: 10, szDecimals: 2 },
        ],
      });

      // when
      await adapter.initialize();
      const btcLeverage = adapter.getMaxLeverage("BTC-PERP");
      const ethLeverage = adapter.getMaxLeverage("ETH-PERP");
      const solLeverage = adapter.getMaxLeverage("SOL-PERP");

      // then
      expect(btcLeverage).toBe(50);
      expect(ethLeverage).toBe(20);
      expect(solLeverage).toBe(10);
    });

    it("should_store_all_asset_properties", async () => {
      // given
      mockMeta.mockResolvedValue({
        universe: [
          { name: "BTC-PERP", maxLeverage: 50, szDecimals: 4 },
        ],
      });

      // when
      await adapter.initialize();
      const leverage = adapter.getMaxLeverage("BTC-PERP");

      // then
      expect(leverage).toBe(50);
    });
  });

  describe("getWalletBalance", () => {
    beforeEach(async () => {
      mockMeta.mockResolvedValue({ universe: [] });
      mockSpotClearinghouseState.mockResolvedValue({ balances: [] } as unknown);
      await adapter.initialize();
    });

    it("should_add_spot_usdc_to_perp_account_value", async () => {
      // given
      mockClearinghouseState.mockResolvedValue({
        marginSummary: { accountValue: "50000.50" },
      } as unknown);
      mockSpotClearinghouseState.mockResolvedValue({
        balances: [
          { coin: "USDC", token: 0, total: "1500.25", hold: "0", entryNtl: "0" },
          { coin: "HYPE", token: 1, total: "10", hold: "0", entryNtl: "0" },
        ],
      } as unknown);

      // when
      const balance = await adapter.getWalletBalance(WALLET_ADDRESS);

      // then
      expect(balance).toBe(51500.75);
      expect(mockSpotClearinghouseState).toHaveBeenCalledWith({
        user: WALLET_ADDRESS,
      });
    });

    it("should_return_account_value_from_margin_summary", async () => {
      // given
      mockClearinghouseState.mockResolvedValue({
        marginSummary: { accountValue: "50000.50" },
      } as unknown);

      // when
      const balance = await adapter.getWalletBalance(WALLET_ADDRESS);

      // then
      expect(balance).toBe(50000.50);
      expect(mockClearinghouseState).toHaveBeenCalledWith({
        user: WALLET_ADDRESS,
      });
    });

    it("should_handle_zero_balance", async () => {
      // given
      mockClearinghouseState.mockResolvedValue({
        marginSummary: { accountValue: "0" },
      } as unknown);

      // when
      const balance = await adapter.getWalletBalance(WALLET_ADDRESS);

      // then
      expect(balance).toBe(0);
    });

    it("should_handle_negative_balance", async () => {
      // given
      mockClearinghouseState.mockResolvedValue({
        marginSummary: { accountValue: "-1000.25" },
      } as unknown);

      // when
      const balance = await adapter.getWalletBalance(WALLET_ADDRESS);

      // then
      expect(balance).toBe(-1000.25);
    });
  });

  describe("getUserPositions", () => {
    beforeEach(async () => {
      mockMeta.mockResolvedValue({ universe: [] });
      await adapter.initialize();
    });

    it("should_transform_long_position_correctly", async () => {
      // given
      mockClearinghouseState.mockResolvedValue({
        assetPositions: [
          {
            position: {
              coin: "BTC-PERP",
              szi: "1.5",
              entryPx: "50000",
              positionValue: "75000",
              leverage: { value: 10 },
              maxLeverage: 50,
            },
          },
        ],
      } as unknown);

      // when
      const positions = await adapter.getUserPositions(WALLET_ADDRESS);

      // then
      expect(positions).toHaveLength(1);
      expect(positions[0]).toEqual({
        symbol: "BTC-PERP",
        size: 1.5,
        side: "long",
        entryPrice: 50000,
        positionValue: 75000,
        leverage: 10,
        maxLeverage: 50,
      });
    });

    it("should_transform_short_position_correctly", async () => {
      // given
      mockClearinghouseState.mockResolvedValue({
        assetPositions: [
          {
            position: {
              coin: "ETH-PERP",
              szi: "-2.5",
              entryPx: "3000",
              positionValue: "7500",
              leverage: { value: 5 },
              maxLeverage: 20,
            },
          },
        ],
      } as unknown);

      // when
      const positions = await adapter.getUserPositions(WALLET_ADDRESS);

      // then
      expect(positions).toHaveLength(1);
      expect(positions[0]).toEqual({
        symbol: "ETH-PERP",
        size: 2.5,
        side: "short",
        entryPrice: 3000,
        positionValue: 7500,
        leverage: 5,
        maxLeverage: 20,
      });
    });

    it("should_handle_zero_position_as_long", async () => {
      // given
      mockClearinghouseState.mockResolvedValue({
        assetPositions: [
          {
            position: {
              coin: "SOL-PERP",
              szi: "0",
              entryPx: "100",
              positionValue: "0",
              leverage: { value: 1 },
              maxLeverage: 10,
            },
          },
        ],
      } as unknown);

      // when
      const positions = await adapter.getUserPositions(WALLET_ADDRESS);

      // then
      expect(positions[0].side).toBe("long");
      expect(positions[0].size).toBe(0);
    });

    it("should_return_multiple_positions", async () => {
      // given
      mockClearinghouseState.mockResolvedValue({
        assetPositions: [
          {
            position: {
              coin: "BTC-PERP",
              szi: "1.0",
              entryPx: "50000",
              positionValue: "50000",
              leverage: { value: 10 },
              maxLeverage: 50,
            },
          },
          {
            position: {
              coin: "ETH-PERP",
              szi: "-2.0",
              entryPx: "3000",
              positionValue: "6000",
              leverage: { value: 5 },
              maxLeverage: 20,
            },
          },
        ],
      } as unknown);

      // when
      const positions = await adapter.getUserPositions(WALLET_ADDRESS);

      // then
      expect(positions).toHaveLength(2);
      expect(positions[0].symbol).toBe("BTC-PERP");
      expect(positions[1].symbol).toBe("ETH-PERP");
    });

    it("should_return_empty_array_when_no_positions", async () => {
      // given
      mockClearinghouseState.mockResolvedValue({
        assetPositions: [],
      } as unknown);

      // when
      const positions = await adapter.getUserPositions(WALLET_ADDRESS);

      // then
      expect(positions).toHaveLength(0);
    });
  });

  describe("getPosition", () => {
    beforeEach(async () => {
      mockMeta.mockResolvedValue({ universe: [] });
      await adapter.initialize();
    });

    it("should_return_matching_position", async () => {
      // given
      mockClearinghouseState.mockResolvedValue({
        assetPositions: [
          {
            position: {
              coin: "BTC-PERP",
              szi: "1.0",
              entryPx: "50000",
              positionValue: "50000",
              leverage: { value: 10 },
              maxLeverage: 50,
            },
          },
        ],
      } as unknown);

      // when
      const position = await adapter.getPosition(WALLET_ADDRESS, "BTC-PERP");

      // then
      expect(position).not.toBeNull();
      expect(position?.symbol).toBe("BTC-PERP");
    });

    it("should_return_null_when_position_not_found", async () => {
      // given
      mockClearinghouseState.mockResolvedValue({
        assetPositions: [
          {
            position: {
              coin: "BTC-PERP",
              szi: "1.0",
              entryPx: "50000",
              positionValue: "50000",
              leverage: { value: 10 },
              maxLeverage: 50,
            },
          },
        ],
      } as unknown);

      // when
      const position = await adapter.getPosition(WALLET_ADDRESS, "ETH-PERP");

      // then
      expect(position).toBeNull();
    });

    it("should_return_null_when_no_positions_exist", async () => {
      // given
      mockClearinghouseState.mockResolvedValue({
        assetPositions: [],
      } as unknown);

      // when
      const position = await adapter.getPosition(WALLET_ADDRESS, "BTC-PERP");

      // then
      expect(position).toBeNull();
    });
  });

  describe("getAllMidPrices", () => {
    beforeEach(async () => {
      mockMeta.mockResolvedValue({ universe: [] });
      await adapter.initialize();
    });

    it("should_return_mid_prices_map", async () => {
      // given
      const mockPrices = {
        "BTC-PERP": "50000",
        "ETH-PERP": "3000",
        "SOL-PERP": "100",
      };
      mockAllMids.mockResolvedValue(mockPrices);

      // when
      const prices = await adapter.getAllMidPrices();

      // then
      expect(prices).toEqual(mockPrices);
    });

    it("should_return_empty_object_when_no_prices", async () => {
      // given
      mockAllMids.mockResolvedValue({});

      // when
      const prices = await adapter.getAllMidPrices();

      // then
      expect(prices).toEqual({});
    });
  });

  describe("getMaxLeverage", () => {
    it("should_return_leverage_from_metadata", async () => {
      // given
      mockMeta.mockResolvedValue({
        universe: [
          { name: "BTC-PERP", maxLeverage: 50, szDecimals: 4 },
        ],
      } as unknown);
      await adapter.initialize();

      // when
      const leverage = adapter.getMaxLeverage("BTC-PERP");

      // then
      expect(leverage).toBe(50);
    });

    it("should_return_default_leverage_for_unknown_asset", async () => {
      // given
      mockMeta.mockResolvedValue({
        universe: [],
      } as unknown);
      await adapter.initialize();

      // when
      const leverage = adapter.getMaxLeverage("UNKNOWN-PERP");

      // then
      expect(leverage).toBe(20);
    });

    it("should_return_different_leverages_for_different_assets", async () => {
      // given
      mockMeta.mockResolvedValue({
        universe: [
          { name: "BTC-PERP", maxLeverage: 50, szDecimals: 4 },
          { name: "ETH-PERP", maxLeverage: 20, szDecimals: 3 },
        ],
      } as unknown);
      await adapter.initialize();

      // when
      const btcLeverage = adapter.getMaxLeverage("BTC-PERP");
      const ethLeverage = adapter.getMaxLeverage("ETH-PERP");

      // then
      expect(btcLeverage).toBe(50);
      expect(ethLeverage).toBe(20);
    });
  });

  describe("openPosition", () => {
    beforeEach(async () => {
      mockMeta.mockResolvedValue({
        universe: [
          { name: "BTC-PERP", maxLeverage: 50, szDecimals: 4 },
        ],
      } as unknown);
      mockAllMids.mockResolvedValue({
        "BTC-PERP": "50000",
      });
      mockMetaAndAssetCtxs.mockResolvedValue([
        {},
        [{ markPx: "50000" }],
      ] as unknown);
      mockUpdateLeverage.mockResolvedValue(undefined as unknown);
      await adapter.initialize();
    });

    it("should_set_leverage_before_placing_order", async () => {
      // given
      mockOrder.mockResolvedValue({
        response: {
          data: {
            statuses: [
              { filled: { totalSz: "1.0000", avgPx: "50250.5", oid: 123 } },
            ],
          },
        },
      } as unknown);

      // when
      await adapter.openPosition("BTC-PERP", true, 1.0, 10);

      // then
      expect(mockUpdateLeverage).toHaveBeenCalledWith({
        asset: 0,
        isCross: true,
        leverage: 10,
      });
    });

    it("should_place_buy_order_with_slippage_adjustment", async () => {
      // given
      mockOrder.mockResolvedValue({
        response: {
          data: {
            statuses: [
              { filled: { totalSz: "1.0000", avgPx: "50250.5", oid: 123 } },
            ],
          },
        },
      } as unknown);

      // when
      await adapter.openPosition("BTC-PERP", true, 1.0, 10);

      // then
      expect(mockOrder).toHaveBeenCalledWith({
        orders: [
          {
            a: 0,
            b: true,
            p: "50250",
            s: "1.0000",
            r: false,
            t: { limit: { tif: "Ioc" } },
          },
        ],
        grouping: "na",
      });
    });

    it("should_place_sell_order_with_slippage_adjustment", async () => {
      // given
      mockOrder.mockResolvedValue({
        response: {
          data: {
            statuses: [
              { filled: { totalSz: "1.0000", avgPx: "49750.5", oid: 123 } },
            ],
          },
        },
      } as unknown);

      // when
      await adapter.openPosition("BTC-PERP", false, 1.0, 10);

      // then
      expect(mockOrder).toHaveBeenCalledWith({
        orders: [
          {
            a: 0,
            b: false,
            p: "49750",
            s: "1.0000",
            r: false,
            t: { limit: { tif: "Ioc" } },
          },
        ],
        grouping: "na",
      });
    });

    it("should_format_size_according_to_decimals", async () => {
      // given
      mockMeta.mockResolvedValue({
        universe: [
          { name: "ETH-PERP", maxLeverage: 20, szDecimals: 3 },
        ],
      } as unknown);
      mockAllMids.mockResolvedValue({
        "ETH-PERP": "3000",
      });
      mockMetaAndAssetCtxs.mockResolvedValue([
        {},
        [{ markPx: "3000" }],
      ] as unknown);
      await adapter.initialize();
      mockOrder.mockResolvedValue({
        response: {
          data: {
            statuses: [
              { filled: { totalSz: "1.250", avgPx: "3015", oid: 123 } },
            ],
          },
        },
      } as unknown);

      // when
      await adapter.openPosition("ETH-PERP", true, 1.25, 10);

      // then
      expect(mockOrder).toHaveBeenCalledWith(
        expect.objectContaining({
          orders: [
            expect.objectContaining({
              s: "1.250",
            }),
          ],
        })
      );
    });

    it("should_return_order_result_with_filled_details", async () => {
      // given
      mockOrder.mockResolvedValue({
        response: {
          data: {
            statuses: [
              { filled: { totalSz: "1.0000", avgPx: "50250.5", oid: 123 } },
            ],
          },
        },
      } as unknown);

      // when
      const result = await adapter.openPosition("BTC-PERP", true, 1.0, 10);

      // then
      expect(result).toEqual({
        orderId: "123",
        price: 50250.5,
      });
    });

    it("should_throw_error_when_asset_not_found", async () => {
      // given
      mockMeta.mockResolvedValue({
        universe: [],
      } as unknown);
      await adapter.initialize();

      // when/then
      await expect(
        adapter.openPosition("UNKNOWN-PERP", true, 1.0, 10)
      ).rejects.toThrow("Unknown asset: UNKNOWN-PERP");
    });

    it("should_throw_error_when_order_fails", async () => {
      // given
      mockOrder.mockResolvedValue({
        response: {
          data: {
            statuses: [{ error: "Insufficient margin" }],
          },
        },
      } as unknown);

      // when/then
      await expect(
        adapter.openPosition("BTC-PERP", true, 1.0, 10)
      ).rejects.toThrow("Order failed: Insufficient margin");
    });

    it("should_throw_error_when_status_is_string", async () => {
      // given
      mockOrder.mockResolvedValue({
        response: {
          data: {
            statuses: ["Order rejected"],
          },
        },
      } as unknown);

      // when/then
      await expect(
        adapter.openPosition("BTC-PERP", true, 1.0, 10)
      ).rejects.toThrow("Order status: Order rejected");
    });

    it("should_handle_resting_order_status", async () => {
      // given
      mockOrder.mockResolvedValue({
        response: {
          data: {
            statuses: [
              { resting: { oid: 456, px: "50100" } },
            ],
          },
        },
      } as unknown);

      // when
      const result = await adapter.openPosition("BTC-PERP", true, 1.0, 10);

      // then
      expect(result).toEqual({
        orderId: "456",
        price: 50100,
      });
    });

    it("should_use_fallback_price_when_resting_order_has_no_price", async () => {
      // given
      mockOrder.mockResolvedValue({
        response: {
          data: {
            statuses: [
              { resting: { oid: 456 } },
            ],
          },
        },
      } as unknown);

      // when
      const result = await adapter.openPosition("BTC-PERP", true, 1.0, 10);

      // then
      expect(result).toEqual({
        orderId: "456",
        price: 50250,
      });
    });
  });

  describe("closePosition", () => {
    beforeEach(async () => {
      mockMeta.mockResolvedValue({
        universe: [
          { name: "BTC-PERP", maxLeverage: 50, szDecimals: 4 },
        ],
      } as unknown);
      mockAllMids.mockResolvedValue({
        "BTC-PERP": "50000",
      });
      mockMetaAndAssetCtxs.mockResolvedValue([
        {},
        [{ markPx: "50000" }],
      ] as unknown);
      await adapter.initialize();
    });

    it("should_place_sell_order_to_close_long_position", async () => {
      // given
      mockOrder.mockResolvedValue({
        response: {
          data: {
            statuses: [
              { filled: { totalSz: "1.0000", avgPx: "49750.5", oid: 123 } },
            ],
          },
        },
      } as unknown);

      // when
      await adapter.closePosition("BTC-PERP", 1.0, true);

      // then
      expect(mockOrder).toHaveBeenCalledWith({
        orders: [
          {
            a: 0,
            b: false,
            p: "49750",
            s: "1.0000",
            r: true,
            t: { limit: { tif: "Ioc" } },
          },
        ],
        grouping: "na",
      });
    });

    it("should_place_buy_order_to_close_short_position", async () => {
      // given
      mockOrder.mockResolvedValue({
        response: {
          data: {
            statuses: [
              { filled: { totalSz: "1.0000", avgPx: "50250.5", oid: 123 } },
            ],
          },
        },
      } as unknown);

      // when
      await adapter.closePosition("BTC-PERP", 1.0, false);

      // then
      expect(mockOrder).toHaveBeenCalledWith({
        orders: [
          {
            a: 0,
            b: true,
            p: "50250",
            s: "1.0000",
            r: true,
            t: { limit: { tif: "Ioc" } },
          },
        ],
        grouping: "na",
      });
    });

    it("should_return_order_result", async () => {
      // given
      mockOrder.mockResolvedValue({
        response: {
          data: {
            statuses: [
              { filled: { totalSz: "1.0000", avgPx: "49750.5", oid: 123 } },
            ],
          },
        },
      } as unknown);

      // when
      const result = await adapter.closePosition("BTC-PERP", 1.0, true);

      // then
      expect(result).toEqual({
        orderId: "123",
        price: 49750.5,
      });
    });
  });

  describe("getTickSize", () => {
    beforeEach(async () => {
      mockMeta.mockResolvedValue({
        universe: [
          { name: "BTC-PERP", maxLeverage: 50, szDecimals: 4 },
        ],
      } as unknown);
      await adapter.initialize();
    });

    it("should_return_tick_size_1_0_for_price_above_10000", async () => {
      // given
      mockAllMids.mockResolvedValue({
        "BTC-PERP": "50000",
      });
      mockMetaAndAssetCtxs.mockResolvedValue([
        {},
        [{ markPx: "50000" }],
      ] as unknown);
      mockOrder.mockResolvedValue({
        response: {
          data: {
            statuses: [
              { filled: { totalSz: "1.0000", avgPx: "50250", oid: 123 } },
            ],
          },
        },
      } as unknown);

      // when
      await adapter.openPosition("BTC-PERP", true, 1.0, 10);

      // then
      expect(mockOrder).toHaveBeenCalledWith(
        expect.objectContaining({
          orders: [
            expect.objectContaining({
              p: "50250",
            }),
          ],
        })
      );
    });

    it("should_return_tick_size_0_1_for_price_between_1000_and_10000", async () => {
      // given
      mockAllMids.mockResolvedValue({
        "BTC-PERP": "5000",
      });
      mockMetaAndAssetCtxs.mockResolvedValue([
        {},
        [{ markPx: "5000" }],
      ] as unknown);
      mockOrder.mockResolvedValue({
        response: {
          data: {
            statuses: [
              { filled: { totalSz: "1.0000", avgPx: "5025.0", oid: 123 } },
            ],
          },
        },
      } as unknown);

      // when
      await adapter.openPosition("BTC-PERP", true, 1.0, 10);

      // then
      expect(mockOrder).toHaveBeenCalledWith(
        expect.objectContaining({
          orders: [
            expect.objectContaining({
              p: "5025.0",
            }),
          ],
        })
      );
    });

    it("should_return_tick_size_0_01_for_price_between_100_and_1000", async () => {
      // given
      mockAllMids.mockResolvedValue({
        "BTC-PERP": "500",
      });
      mockMetaAndAssetCtxs.mockResolvedValue([
        {},
        [{ markPx: "500" }],
      ] as unknown);
      mockOrder.mockResolvedValue({
        response: {
          data: {
            statuses: [
              { filled: { totalSz: "1.0000", avgPx: "502.50", oid: 123 } },
            ],
          },
        },
      } as unknown);

      // when
      await adapter.openPosition("BTC-PERP", true, 1.0, 10);

      // then
      expect(mockOrder).toHaveBeenCalledWith(
        expect.objectContaining({
          orders: [
            expect.objectContaining({
              p: "502.50",
            }),
          ],
        })
      );
    });

    it("should_return_tick_size_0_001_for_price_between_1_and_100", async () => {
      // given
      mockAllMids.mockResolvedValue({
        "BTC-PERP": "50",
      });
      mockMetaAndAssetCtxs.mockResolvedValue([
        {},
        [{ markPx: "50" }],
      ] as unknown);
      mockOrder.mockResolvedValue({
        response: {
          data: {
            statuses: [
              { filled: { totalSz: "1.0000", avgPx: "50.250", oid: 123 } },
            ],
          },
        },
      } as unknown);

      // when
      await adapter.openPosition("BTC-PERP", true, 1.0, 10);

      // then
      expect(mockOrder).toHaveBeenCalledWith(
        expect.objectContaining({
          orders: [
            expect.objectContaining({
              p: "50.250",
            }),
          ],
        })
      );
    });

    it("should_return_tick_size_0_0001_for_price_below_1", async () => {
      // given
      mockAllMids.mockResolvedValue({
        "BTC-PERP": "0.5",
      });
      mockMetaAndAssetCtxs.mockResolvedValue([
        {},
        [{ markPx: "0.5" }],
      ] as unknown);
      mockOrder.mockResolvedValue({
        response: {
          data: {
            statuses: [
              { filled: { totalSz: "1.0000", avgPx: "0.5025", oid: 123 } },
            ],
          },
        },
      } as unknown);

      // when
      await adapter.openPosition("BTC-PERP", true, 1.0, 10);

      // then
      expect(mockOrder).toHaveBeenCalledWith(
        expect.objectContaining({
          orders: [
            expect.objectContaining({
              p: "0.5025",
            }),
          ],
        })
      );
    });

    it("should_use_default_tick_size_when_mark_price_unavailable", async () => {
      // given
      mockMeta.mockResolvedValue({
        universe: [],
      } as unknown);
      mockAllMids.mockResolvedValue({
        "UNKNOWN-PERP": "50000",
      });
      mockMetaAndAssetCtxs.mockResolvedValue([
        {},
        [],
      ] as unknown);
      await adapter.initialize();

      // when/then
      await expect(
        adapter.openPosition("UNKNOWN-PERP", true, 1.0, 10)
      ).rejects.toThrow("Unknown asset: UNKNOWN-PERP");
    });
  });

  describe("slippage calculation", () => {
    beforeEach(async () => {
      mockMeta.mockResolvedValue({
        universe: [
          { name: "BTC-PERP", maxLeverage: 50, szDecimals: 4 },
        ],
      } as unknown);
      mockMetaAndAssetCtxs.mockResolvedValue([
        {},
        [{ markPx: "50000" }],
      ] as unknown);
      await adapter.initialize();
    });

    it("should_apply_buy_slippage_multiplier_of_1_005", async () => {
      // given
      mockAllMids.mockResolvedValue({
        "BTC-PERP": "50000",
      });
      mockOrder.mockResolvedValue({
        response: {
          data: {
            statuses: [
              { filled: { totalSz: "1.0000", avgPx: "50250", oid: 123 } },
            ],
          },
        },
      } as unknown);

      // when
      await adapter.openPosition("BTC-PERP", true, 1.0, 10);

      // then
      expect(mockOrder).toHaveBeenCalledWith(
        expect.objectContaining({
          orders: [
            expect.objectContaining({
              p: "50250",
            }),
          ],
        })
      );
    });

    it("should_apply_sell_slippage_multiplier_of_0_995", async () => {
      // given
      mockAllMids.mockResolvedValue({
        "BTC-PERP": "50000",
      });
      mockOrder.mockResolvedValue({
        response: {
          data: {
            statuses: [
              { filled: { totalSz: "1.0000", avgPx: "49750", oid: 123 } },
            ],
          },
        },
      } as unknown);

      // when
      await adapter.openPosition("BTC-PERP", false, 1.0, 10);

      // then
      expect(mockOrder).toHaveBeenCalledWith(
        expect.objectContaining({
          orders: [
            expect.objectContaining({
              p: "49750",
            }),
          ],
        })
      );
    });
  });

  describe("edge cases", () => {
    beforeEach(async () => {
      mockMeta.mockResolvedValue({
        universe: [
          { name: "BTC-PERP", maxLeverage: 50, szDecimals: 4 },
        ],
      } as unknown);
      mockAllMids.mockResolvedValue({
        "BTC-PERP": "50000",
      });
      mockMetaAndAssetCtxs.mockResolvedValue([
        {},
        [{ markPx: "50000" }],
      ] as unknown);
      await adapter.initialize();
    });

    it("should_handle_very_small_position_sizes", async () => {
      // given
      mockOrder.mockResolvedValue({
        response: {
          data: {
            statuses: [
              { filled: { totalSz: "0.0001", avgPx: "50250", oid: 123 } },
            ],
          },
        },
      } as unknown);

      // when
      const result = await adapter.openPosition("BTC-PERP", true, 0.0001, 10);

      // then
      expect(result).toEqual({
        orderId: "123",
        price: 50250,
      });
    });

    it("should_handle_very_large_position_sizes", async () => {
      // given
      mockOrder.mockResolvedValue({
        response: {
          data: {
            statuses: [
              { filled: { totalSz: "1000.0000", avgPx: "50250", oid: 123 } },
            ],
          },
        },
      } as unknown);

      // when
      const result = await adapter.openPosition("BTC-PERP", true, 1000.0, 10);

      // then
      expect(result).toEqual({
        orderId: "123",
        price: 50250,
      });
    });

    it("should_handle_fractional_leverage", async () => {
      // given
      mockOrder.mockResolvedValue({
        response: {
          data: {
            statuses: [
              { filled: { totalSz: "1.0000", avgPx: "50250", oid: 123 } },
            ],
          },
        },
      } as unknown);

      // when
      await adapter.openPosition("BTC-PERP", true, 1.0, 2.5);

      // then
      expect(mockUpdateLeverage).toHaveBeenCalledWith({
        asset: 0,
        isCross: true,
        leverage: 2.5,
      });
    });

    it("should_handle_maximum_leverage", async () => {
      // given
      mockOrder.mockResolvedValue({
        response: {
          data: {
            statuses: [
              { filled: { totalSz: "1.0000", avgPx: "50250", oid: 123 } },
            ],
          },
        },
      } as unknown);

      // when
      await adapter.openPosition("BTC-PERP", true, 1.0, 50);

      // then
      expect(mockUpdateLeverage).toHaveBeenCalledWith({
        asset: 0,
        isCross: true,
        leverage: 50,
      });
    });

    it("should_handle_API_error_during_leverage_update", async () => {
      // given
      mockUpdateLeverage.mockRejectedValue(
        new Error("Rate limit exceeded")
      );

      // when/then
      await expect(
        adapter.openPosition("BTC-PERP", true, 1.0, 10)
      ).rejects.toThrow("Rate limit exceeded");
    });

    it("should_handle_API_error_during_price_fetch", async () => {
      // given
      mockUpdateLeverage.mockResolvedValue(undefined as unknown);
      mockAllMids.mockRejectedValue(
        new Error("Connection timeout")
      );

      // when/then
      await expect(
        adapter.openPosition("BTC-PERP", true, 1.0, 10)
      ).rejects.toThrow("Connection timeout");
    });

    it("should_handle_position_with_very_high_entry_price", async () => {
      // given
      mockClearinghouseState.mockResolvedValue({
        assetPositions: [
          {
            position: {
              coin: "BTC-PERP",
              szi: "1.0",
              entryPx: "1000000",
              positionValue: "1000000",
              leverage: { value: 10 },
              maxLeverage: 50,
            },
          },
        ],
      } as unknown);

      // when
      const positions = await adapter.getUserPositions(WALLET_ADDRESS);

      // then
      expect(positions[0].entryPrice).toBe(1000000);
    });

    it("should_handle_position_with_very_low_entry_price", async () => {
      // given
      mockClearinghouseState.mockResolvedValue({
        assetPositions: [
          {
            position: {
              coin: "BTC-PERP",
              szi: "1000.0",
              entryPx: "0.01",
              positionValue: "10",
              leverage: { value: 1 },
              maxLeverage: 10,
            },
          },
        ],
      } as unknown);

      // when
      const positions = await adapter.getUserPositions(WALLET_ADDRESS);

      // then
      expect(positions[0].entryPrice).toBe(0.01);
    });
  });

  describe("IOC to GTC fallback", () => {
    beforeEach(async () => {
      mockMeta.mockResolvedValue({
        universe: [
          { name: "PENGU", maxLeverage: 10, szDecimals: 0 },
        ],
      } as unknown);
      mockAllMids.mockResolvedValue({
        "PENGU": "0.01",
      });
      mockMetaAndAssetCtxs.mockResolvedValue([
        {},
        [{ markPx: "0.01" }],
      ] as unknown);
      mockUpdateLeverage.mockResolvedValue(undefined as unknown);
      await adapter.initialize();
    });

    it("should_fallback_to_gtc_when_ioc_fails_with_no_match_error", async () => {
      // given
      mockOrder
        .mockResolvedValueOnce({
          response: {
            data: {
              statuses: [
                { error: "Order could not immediately match against any resting orders." },
              ],
            },
          },
        } as unknown)
        .mockResolvedValueOnce({
          response: {
            data: {
              statuses: [
                { filled: { totalSz: "100", avgPx: "0.0101", oid: 789 } },
              ],
            },
          },
        } as unknown);

      // when
      const result = await adapter.openPosition("PENGU", true, 100, 5);

      // then
      expect(mockOrder).toHaveBeenCalledTimes(2);
      expect(mockOrder).toHaveBeenNthCalledWith(1,
        expect.objectContaining({
          orders: [expect.objectContaining({ t: { limit: { tif: "Ioc" } } })],
        })
      );
      expect(mockOrder).toHaveBeenNthCalledWith(2,
        expect.objectContaining({
          orders: [expect.objectContaining({ t: { limit: { tif: "Gtc" } } })],
        })
      );
      expect(result).toEqual({
        orderId: "789",
        price: 0.0101,
      });
    });

    it("should_not_fallback_for_other_error_types", async () => {
      // given
      mockOrder.mockResolvedValue({
        response: {
          data: {
            statuses: [
              { error: "Insufficient margin" },
            ],
          },
        },
      } as unknown);

      // when/then
      await expect(
        adapter.openPosition("PENGU", true, 100, 5)
      ).rejects.toThrow("Order failed: Insufficient margin");
      expect(mockOrder).toHaveBeenCalledTimes(1);
    });

    it("should_throw_error_if_gtc_also_fails", async () => {
      // given
      mockOrder
        .mockResolvedValueOnce({
          response: {
            data: {
              statuses: [
                { error: "Order could not immediately match against any resting orders." },
              ],
            },
          },
        } as unknown)
        .mockResolvedValueOnce({
          response: {
            data: {
              statuses: [
                { error: "Insufficient margin" },
              ],
            },
          },
        } as unknown);

      // when/then
      await expect(
        adapter.openPosition("PENGU", true, 100, 5)
      ).rejects.toThrow("Order failed: Insufficient margin");
      expect(mockOrder).toHaveBeenCalledTimes(2);
    });

    it("should_use_same_price_and_size_for_gtc_retry", async () => {
      // given
      mockOrder
        .mockResolvedValueOnce({
          response: {
            data: {
              statuses: [
                { error: "Order could not immediately match against any resting orders." },
              ],
            },
          },
        } as unknown)
        .mockResolvedValueOnce({
          response: {
            data: {
              statuses: [
                { filled: { totalSz: "100", avgPx: "0.0101", oid: 789 } },
              ],
            },
          },
        } as unknown);

      // when
      await adapter.openPosition("PENGU", true, 100, 5);

      // then
      const firstCall = mockOrder.mock.calls[0][0];
      const secondCall = mockOrder.mock.calls[1][0];
      expect(firstCall.orders[0].p).toBe(secondCall.orders[0].p);
      expect(firstCall.orders[0].s).toBe(secondCall.orders[0].s);
      expect(firstCall.orders[0].b).toBe(secondCall.orders[0].b);
      expect(firstCall.orders[0].r).toBe(secondCall.orders[0].r);
    });

    it("should_not_fallback_when_ioc_succeeds", async () => {
      // given
      mockOrder.mockResolvedValue({
        response: {
          data: {
            statuses: [
              { filled: { totalSz: "100", avgPx: "0.0101", oid: 789 } },
            ],
          },
        },
      } as unknown);

      // when
      await adapter.openPosition("PENGU", true, 100, 5);

      // then
      expect(mockOrder).toHaveBeenCalledTimes(1);
    });
  });
});
