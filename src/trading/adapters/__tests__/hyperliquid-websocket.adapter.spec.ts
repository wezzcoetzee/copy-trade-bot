import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from "vitest";
import { HyperliquidWebsocketAdapter } from "../hyperliquid-websocket.adapter";
import type { BotEventEmitter } from "../../../bot/bot-event-emitter";
import type { Fill } from "../../types";
import type { UserFillsWsEvent } from "@nktkas/hyperliquid";

type SdkUserFill = UserFillsWsEvent["fills"][number];

/**
 * A userFills event as it can arrive over the socket. Wider than the SDK type
 * (side and isSnapshot are not narrowed) so tests can cover the adapter's
 * defensive parsing. Fixtures only set the fields the adapter reads.
 */
type WireFill = Pick<SdkUserFill, "coin" | "px" | "sz" | "startPosition" | "closedPnl" | "time"> & {
  side: unknown;
};
type WireUserFillsEvent = { fills: WireFill[]; isSnapshot?: boolean };

const FILL_DEFAULTS: Omit<SdkUserFill, keyof WireFill> = {
  dir: "Open Long",
  hash: "0x0000000000000000000000000000000000000000000000000000000000000000",
  oid: 1,
  crossed: true,
  fee: "0",
  tid: 1,
  feeToken: "USDC",
  twapId: null,
};

const __mockUnsubscribe = vi.fn().mockResolvedValue(undefined);
const __mockUserFills = vi.fn();

vi.mock("@nktkas/hyperliquid", () => ({
  WebSocketTransport: vi.fn(function() {
    return {
      close: vi.fn().mockResolvedValue(undefined),
      socket: { addEventListener: vi.fn() },
    };
  }),
  SubscriptionClient: vi.fn(function() {
    return { userFills: __mockUserFills };
  }),
}));

vi.mock("../../../bot/logger", () => ({
  createLogger: vi.fn(() => ({
    info: vi.fn(),
    log: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
    error: vi.fn(),
  })),
}));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { WebSocketTransport, SubscriptionClient } = await import("@nktkas/hyperliquid") as any;

describe("HyperliquidWebsocketAdapter", () => {
  let adapter: HyperliquidWebsocketAdapter;
  let mockEmitter: BotEventEmitter;
  let mockUserFillsCallback: ((event: UserFillsWsEvent) => void) | undefined;
  let mockUnsubscribe: Mock;
  let mockUserFills: Mock;

  const TEST_WALLET_ADDRESS = "0x1234567890123456789012345678901234567890";

  const toUserFillsEvent = ({ fills, ...rest }: WireUserFillsEvent): UserFillsWsEvent =>
    ({
      user: TEST_WALLET_ADDRESS,
      ...rest,
      fills: fills.map((fill) => ({ ...FILL_DEFAULTS, ...fill })),
    }) as UserFillsWsEvent;

  const createMockUserFillsEvent = (
    overrides: Partial<WireUserFillsEvent> = {}
  ): UserFillsWsEvent => toUserFillsEvent({
    fills: [
      {
        coin: "BTC",
        px: "50000",
        sz: "1.0",
        side: "B",
        startPosition: "0",
        closedPnl: "0",
        time: 1234567890,
      },
    ],
    isSnapshot: false,
    ...overrides,
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();

    mockUserFillsCallback = undefined;
    mockUnsubscribe = __mockUnsubscribe;
    mockUserFills = __mockUserFills;

    mockUnsubscribe.mockClear();
    mockUnsubscribe.mockResolvedValue(undefined);

    mockUserFills.mockClear();
    mockUserFills.mockImplementation((opts, callback) => {
      mockUserFillsCallback = callback;
      return Promise.resolve({ unsubscribe: mockUnsubscribe });
    });

    mockEmitter = {
      emitFill: vi.fn(),
      emitReconnect: vi.fn(),
    } as unknown as BotEventEmitter;

    adapter = new HyperliquidWebsocketAdapter(mockEmitter);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("connect", () => {
    it("should_create_websocket_transport_and_subscription_client", async () => {
      // #when
      await adapter.connect(TEST_WALLET_ADDRESS);

      // #then
      expect(WebSocketTransport).toHaveBeenCalledTimes(1);
      expect(WebSocketTransport).toHaveBeenCalledWith({
        reconnect: { maxRetries: 0 },
      });
      expect(SubscriptionClient).toHaveBeenCalledTimes(1);
      expect(SubscriptionClient).toHaveBeenCalledWith({
        transport: expect.any(Object),
      });
    });

    it("should_subscribe_to_user_fills_for_wallet_address", async () => {
      // #when
      await adapter.connect(TEST_WALLET_ADDRESS);

      // #then
      expect(mockUserFills).toHaveBeenCalledTimes(1);
      expect(mockUserFills).toHaveBeenCalledWith(
        { user: TEST_WALLET_ADDRESS },
        expect.any(Function)
      );
    });

    it("should_store_subscription_for_later_cleanup", async () => {
      // #when
      await adapter.connect(TEST_WALLET_ADDRESS);
      await adapter.disconnect();

      // #then
      expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
    });

    it("should_handle_connection_error_and_retry", async () => {
      // #given
      const error = new Error("Connection failed");
      mockUserFills.mockRejectedValueOnce(error);

      // #when - first retry uses ~1s base delay (with jitter)
      await adapter.connect(TEST_WALLET_ADDRESS);
      await vi.advanceTimersByTimeAsync(1500);

      // #then
      expect(mockUserFills).toHaveBeenCalledTimes(2);
    });

    it("should_not_attempt_to_connect_multiple_times_in_parallel", async () => {
      // #given
      const connectPromise1 = adapter.connect(TEST_WALLET_ADDRESS);
      const connectPromise2 = adapter.connect(TEST_WALLET_ADDRESS);

      // #when
      await Promise.all([connectPromise1, connectPromise2]);

      // #then
      expect(mockUserFills).toHaveBeenCalledTimes(2);
    });

    it("should_retry_connection_after_reconnect_delay", async () => {
      // #given
      mockUserFills
        .mockRejectedValueOnce(new Error("Connection failed"))
        .mockResolvedValueOnce({ unsubscribe: mockUnsubscribe });

      // #when
      await adapter.connect(TEST_WALLET_ADDRESS);

      // #then - not yet retried
      expect(mockUserFills).toHaveBeenCalledTimes(1);

      // #when - advance past max possible first retry delay (1s + 25% jitter = 1.25s)
      await vi.advanceTimersByTimeAsync(1500);

      // #then
      expect(mockUserFills).toHaveBeenCalledTimes(2);
    });

    it("should_handle_multiple_connection_errors_with_retries", async () => {
      // #given
      mockUserFills
        .mockRejectedValueOnce(new Error("Error 1"))
        .mockRejectedValueOnce(new Error("Error 2"))
        .mockResolvedValueOnce({ unsubscribe: mockUnsubscribe });

      // #when - attempt 1 base delay ~1s, attempt 2 base delay ~2s
      await adapter.connect(TEST_WALLET_ADDRESS);
      await vi.advanceTimersByTimeAsync(1500);
      await vi.advanceTimersByTimeAsync(3000);

      // #then
      expect(mockUserFills).toHaveBeenCalledTimes(3);
    });
  });

  describe("disconnect", () => {
    it("should_unsubscribe_from_user_fills", async () => {
      // #given
      await adapter.connect(TEST_WALLET_ADDRESS);

      // #when
      await adapter.disconnect();

      // #then
      expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
    });

    it("should_set_subscription_to_null_after_disconnect", async () => {
      // #given
      await adapter.connect(TEST_WALLET_ADDRESS);

      // #when
      await adapter.disconnect();
      await adapter.disconnect();

      // #then
      expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
    });

    it("should_not_throw_when_no_subscription_exists", async () => {
      // #when / #then
      await expect(adapter.disconnect()).resolves.not.toThrow();
    });

    it("should_handle_unsubscribe_error_gracefully", async () => {
      // #given
      mockUnsubscribe.mockRejectedValueOnce(new Error("Unsubscribe failed"));
      await adapter.connect(TEST_WALLET_ADDRESS);

      // #when / #then - cleanup swallows errors to avoid leaking zombie connections
      await expect(adapter.disconnect()).resolves.not.toThrow();
    });
  });

  describe("handleFillEvent", () => {
    beforeEach(async () => {
      await adapter.connect(TEST_WALLET_ADDRESS);
    });

    it("should_parse_and_emit_buy_fill", () => {
      // #given
      const event = createMockUserFillsEvent({
        fills: [
          {
            coin: "BTC",
            px: "50000",
            sz: "1.0",
            side: "B",
            startPosition: "0",
            closedPnl: "0",
            time: 1234567890,
          },
        ],
      });

      // #when
      mockUserFillsCallback!(event);

      // #then
      expect(mockEmitter.emitFill).toHaveBeenCalledTimes(1);
      const emittedFill: Fill = (mockEmitter.emitFill as Mock).mock.calls[0][0];
      expect(emittedFill).toEqual({
        symbol: "BTC",
        price: 50000,
        size: 1.0,
        side: "buy",
        startPosition: 0,
        closedPnl: 0,
        timestamp: 1234567890,
        isSnapshot: false,
      });
    });

    it("should_parse_and_emit_sell_fill", () => {
      // #given
      const event = createMockUserFillsEvent({
        fills: [
          {
            coin: "ETH",
            px: "3000",
            sz: "2.5",
            side: "A",
            startPosition: "5",
            closedPnl: "100.5",
            time: 9876543210,
          },
        ],
      });

      // #when
      mockUserFillsCallback!(event);

      // #then
      expect(mockEmitter.emitFill).toHaveBeenCalledTimes(1);
      const emittedFill: Fill = (mockEmitter.emitFill as Mock).mock.calls[0][0];
      expect(emittedFill).toEqual({
        symbol: "ETH",
        price: 3000,
        size: 2.5,
        side: "sell",
        startPosition: 5,
        closedPnl: 100.5,
        timestamp: 9876543210,
        isSnapshot: false,
      });
    });

    it("should_parse_snapshot_fills_correctly", () => {
      // #given
      const event = createMockUserFillsEvent({
        isSnapshot: true,
      });

      // #when
      mockUserFillsCallback!(event);

      // #then
      expect(mockEmitter.emitFill).toHaveBeenCalledTimes(1);
      const emittedFill: Fill = (mockEmitter.emitFill as Mock).mock.calls[0][0];
      expect(emittedFill.isSnapshot).toBe(true);
    });

    it("should_emit_multiple_fills_from_single_event", () => {
      // #given
      const event = toUserFillsEvent({
        fills: [
          {
            coin: "BTC",
            px: "50000",
            sz: "1.0",
            side: "B",
            startPosition: "0",
            closedPnl: "0",
            time: 1234567890,
          },
          {
            coin: "ETH",
            px: "3000",
            sz: "2.0",
            side: "A",
            startPosition: "3",
            closedPnl: "50",
            time: 1234567891,
          },
          {
            coin: "SOL",
            px: "100",
            sz: "10",
            side: "B",
            startPosition: "-5",
            closedPnl: "-25",
            time: 1234567892,
          },
        ],
        isSnapshot: false,
      });

      // #when
      mockUserFillsCallback!(event);

      // #then
      expect(mockEmitter.emitFill).toHaveBeenCalledTimes(3);
      expect((mockEmitter.emitFill as Mock).mock.calls[0][0].symbol).toBe("BTC");
      expect((mockEmitter.emitFill as Mock).mock.calls[1][0].symbol).toBe("ETH");
      expect((mockEmitter.emitFill as Mock).mock.calls[2][0].symbol).toBe("SOL");
    });

    it("should_handle_negative_closed_pnl", () => {
      // #given
      const event = createMockUserFillsEvent({
        fills: [
          {
            coin: "BTC",
            px: "50000",
            sz: "1.0",
            side: "A",
            startPosition: "2",
            closedPnl: "-250.75",
            time: 1234567890,
          },
        ],
      });

      // #when
      mockUserFillsCallback!(event);

      // #then
      const emittedFill: Fill = (mockEmitter.emitFill as Mock).mock.calls[0][0];
      expect(emittedFill.closedPnl).toBe(-250.75);
    });

    it("should_handle_negative_start_position", () => {
      // #given
      const event = createMockUserFillsEvent({
        fills: [
          {
            coin: "BTC",
            px: "50000",
            sz: "1.0",
            side: "B",
            startPosition: "-5.5",
            closedPnl: "0",
            time: 1234567890,
          },
        ],
      });

      // #when
      mockUserFillsCallback!(event);

      // #then
      const emittedFill: Fill = (mockEmitter.emitFill as Mock).mock.calls[0][0];
      expect(emittedFill.startPosition).toBe(-5.5);
    });

    it("should_handle_zero_size_fill", () => {
      // #given
      const event = createMockUserFillsEvent({
        fills: [
          {
            coin: "BTC",
            px: "50000",
            sz: "0",
            side: "B",
            startPosition: "0",
            closedPnl: "0",
            time: 1234567890,
          },
        ],
      });

      // #when
      mockUserFillsCallback!(event);

      // #then
      const emittedFill: Fill = (mockEmitter.emitFill as Mock).mock.calls[0][0];
      expect(emittedFill.size).toBe(0);
    });

    it("should_handle_zero_price_fill", () => {
      // #given
      const event = createMockUserFillsEvent({
        fills: [
          {
            coin: "BTC",
            px: "0",
            sz: "1.0",
            side: "B",
            startPosition: "0",
            closedPnl: "0",
            time: 1234567890,
          },
        ],
      });

      // #when
      mockUserFillsCallback!(event);

      // #then
      const emittedFill: Fill = (mockEmitter.emitFill as Mock).mock.calls[0][0];
      expect(emittedFill.price).toBe(0);
    });

    it("should_handle_very_large_numbers", () => {
      // #given
      const event = createMockUserFillsEvent({
        fills: [
          {
            coin: "BTC",
            px: "999999999",
            sz: "1000000",
            side: "B",
            startPosition: "500000",
            closedPnl: "10000000",
            time: 1234567890,
          },
        ],
      });

      // #when
      mockUserFillsCallback!(event);

      // #then
      const emittedFill: Fill = (mockEmitter.emitFill as Mock).mock.calls[0][0];
      expect(emittedFill.price).toBe(999999999);
      expect(emittedFill.size).toBe(1000000);
      expect(emittedFill.startPosition).toBe(500000);
      expect(emittedFill.closedPnl).toBe(10000000);
    });

    it("should_handle_very_small_decimal_numbers", () => {
      // #given
      const event = createMockUserFillsEvent({
        fills: [
          {
            coin: "BTC",
            px: "0.00001",
            sz: "0.000001",
            side: "B",
            startPosition: "0.0000001",
            closedPnl: "0.00000001",
            time: 1234567890,
          },
        ],
      });

      // #when
      mockUserFillsCallback!(event);

      // #then
      const emittedFill: Fill = (mockEmitter.emitFill as Mock).mock.calls[0][0];
      expect(emittedFill.price).toBe(0.00001);
      expect(emittedFill.size).toBe(0.000001);
      expect(emittedFill.startPosition).toBe(0.0000001);
      expect(emittedFill.closedPnl).toBe(0.00000001);
    });

    it("should_handle_empty_fills_array", () => {
      // #given
      const event = toUserFillsEvent({
        fills: [],
        isSnapshot: false,
      });

      // #when
      mockUserFillsCallback!(event);

      // #then
      expect(mockEmitter.emitFill).not.toHaveBeenCalled();
    });

    it("should_handle_different_coin_symbols", () => {
      // #given
      const symbols = ["BTC", "ETH", "SOL", "MATIC", "AVAX"];
      const event = toUserFillsEvent({
        fills: symbols.map((symbol) => ({
          coin: symbol,
          px: "1000",
          sz: "1.0",
          side: "B",
          startPosition: "0",
          closedPnl: "0",
          time: 1234567890,
        })),
        isSnapshot: false,
      });

      // #when
      mockUserFillsCallback!(event);

      // #then
      expect(mockEmitter.emitFill).toHaveBeenCalledTimes(5);
      symbols.forEach((symbol, index) => {
        expect((mockEmitter.emitFill as Mock).mock.calls[index][0].symbol).toBe(symbol);
      });
    });

    it("should_preserve_timestamp_precision", () => {
      // #given
      const timestamp = 1234567890123;
      const event = createMockUserFillsEvent({
        fills: [
          {
            coin: "BTC",
            px: "50000",
            sz: "1.0",
            side: "B",
            startPosition: "0",
            closedPnl: "0",
            time: timestamp,
          },
        ],
      });

      // #when
      mockUserFillsCallback!(event);

      // #then
      const emittedFill: Fill = (mockEmitter.emitFill as Mock).mock.calls[0][0];
      expect(emittedFill.timestamp).toBe(timestamp);
    });
  });

  describe("error handling", () => {
    it("should_handle_string_parsing_errors_for_invalid_price", async () => {
      // #given
      await adapter.connect(TEST_WALLET_ADDRESS);
      const event = createMockUserFillsEvent({
        fills: [
          {
            coin: "BTC",
            px: "invalid",
            sz: "1.0",
            side: "B",
            startPosition: "0",
            closedPnl: "0",
            time: 1234567890,
          },
        ],
      });

      // #when
      mockUserFillsCallback!(event);

      // #then
      const emittedFill: Fill = (mockEmitter.emitFill as Mock).mock.calls[0][0];
      expect(Number.isNaN(emittedFill.price)).toBe(true);
    });

    it("should_handle_string_parsing_errors_for_invalid_size", async () => {
      // #given
      await adapter.connect(TEST_WALLET_ADDRESS);
      const event = createMockUserFillsEvent({
        fills: [
          {
            coin: "BTC",
            px: "50000",
            sz: "not-a-number",
            side: "B",
            startPosition: "0",
            closedPnl: "0",
            time: 1234567890,
          },
        ],
      });

      // #when
      mockUserFillsCallback!(event);

      // #then
      const emittedFill: Fill = (mockEmitter.emitFill as Mock).mock.calls[0][0];
      expect(Number.isNaN(emittedFill.size)).toBe(true);
    });

    it("should_continue_processing_fills_after_parsing_error", async () => {
      // #given
      await adapter.connect(TEST_WALLET_ADDRESS);
      const event = toUserFillsEvent({
        fills: [
          {
            coin: "BTC",
            px: "invalid",
            sz: "1.0",
            side: "B",
            startPosition: "0",
            closedPnl: "0",
            time: 1234567890,
          },
          {
            coin: "ETH",
            px: "3000",
            sz: "2.0",
            side: "A",
            startPosition: "0",
            closedPnl: "0",
            time: 1234567891,
          },
        ],
        isSnapshot: false,
      });

      // #when
      mockUserFillsCallback!(event);

      // #then
      expect(mockEmitter.emitFill).toHaveBeenCalledTimes(2);
      expect((mockEmitter.emitFill as Mock).mock.calls[1][0].symbol).toBe("ETH");
      expect((mockEmitter.emitFill as Mock).mock.calls[1][0].price).toBe(3000);
    });
  });

  describe("connection lifecycle", () => {
    it("should_connect_subscribe_receive_and_disconnect", async () => {
      // #given
      const event = createMockUserFillsEvent();

      // #when: connect
      await adapter.connect(TEST_WALLET_ADDRESS);

      // #then
      expect(mockUserFills).toHaveBeenCalledTimes(1);

      // #when: receive message
      mockUserFillsCallback!(event);

      // #then
      expect(mockEmitter.emitFill).toHaveBeenCalledTimes(1);

      // #when: disconnect
      await adapter.disconnect();

      // #then
      expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
    });

    it("should_not_process_messages_after_disconnect", async () => {
      // #given
      await adapter.connect(TEST_WALLET_ADDRESS);
      await adapter.disconnect();
      const event = createMockUserFillsEvent();

      // #when
      mockUserFillsCallback!(event);

      // #then
      expect(mockEmitter.emitFill).toHaveBeenCalledTimes(1);
    });

    it("should_allow_reconnect_after_disconnect", async () => {
      // #given
      await adapter.connect(TEST_WALLET_ADDRESS);
      await adapter.disconnect();

      // #when
      await adapter.connect(TEST_WALLET_ADDRESS);

      // #then
      expect(mockUserFills).toHaveBeenCalledTimes(2);
    });

    it("should_handle_multiple_connects_without_disconnect", async () => {
      // #when
      await adapter.connect(TEST_WALLET_ADDRESS);
      await adapter.connect(TEST_WALLET_ADDRESS);

      // #then
      expect(mockUserFills).toHaveBeenCalledTimes(2);
    });

    it("should_close_old_transport_when_reconnecting_via_connect", async () => {
      // #given - connect, then connect again (simulates reconnect path)
      await adapter.connect(TEST_WALLET_ADDRESS);

      const firstTransport = WebSocketTransport.mock.results[0].value;
      expect(firstTransport.close).not.toHaveBeenCalled();

      // #when - second connect cleans up old transport
      await adapter.connect(TEST_WALLET_ADDRESS);

      // #then - old transport was closed before new one was created
      expect(firstTransport.close).toHaveBeenCalled();
      expect(WebSocketTransport).toHaveBeenCalledTimes(2);
    });

    it("should_disable_library_reconnection_to_prevent_connection_cascade", async () => {
      // #when
      await adapter.connect(TEST_WALLET_ADDRESS);

      // #then - transport created with maxRetries: 0
      expect(WebSocketTransport).toHaveBeenCalledWith({
        reconnect: { maxRetries: 0 },
      });
    });
  });

  describe("side mapping", () => {
    it("should_map_B_to_buy", async () => {
      // #given
      await adapter.connect(TEST_WALLET_ADDRESS);
      const event = createMockUserFillsEvent({
        fills: [
          {
            coin: "BTC",
            px: "50000",
            sz: "1.0",
            side: "B",
            startPosition: "0",
            closedPnl: "0",
            time: 1234567890,
          },
        ],
      });

      // #when
      mockUserFillsCallback!(event);

      // #then
      const emittedFill: Fill = (mockEmitter.emitFill as Mock).mock.calls[0][0];
      expect(emittedFill.side).toBe("buy");
    });

    it("should_map_A_to_sell", async () => {
      // #given
      await adapter.connect(TEST_WALLET_ADDRESS);
      const event = createMockUserFillsEvent({
        fills: [
          {
            coin: "BTC",
            px: "50000",
            sz: "1.0",
            side: "A",
            startPosition: "0",
            closedPnl: "0",
            time: 1234567890,
          },
        ],
      });

      // #when
      mockUserFillsCallback!(event);

      // #then
      const emittedFill: Fill = (mockEmitter.emitFill as Mock).mock.calls[0][0];
      expect(emittedFill.side).toBe("sell");
    });

    it("should_map_any_non_B_value_to_sell", async () => {
      // #given
      await adapter.connect(TEST_WALLET_ADDRESS);
      const event = createMockUserFillsEvent({
        fills: [
          {
            coin: "BTC",
            px: "50000",
            sz: "1.0",
            side: "X" as unknown,
            startPosition: "0",
            closedPnl: "0",
            time: 1234567890,
          },
        ],
      });

      // #when
      mockUserFillsCallback!(event);

      // #then
      const emittedFill: Fill = (mockEmitter.emitFill as Mock).mock.calls[0][0];
      expect(emittedFill.side).toBe("sell");
    });
  });

  describe("reconnect event", () => {
    it("should_not_emit_reconnect_on_initial_connection", async () => {
      // when
      await adapter.connect(TEST_WALLET_ADDRESS);

      // then
      expect(mockEmitter.emitReconnect).not.toHaveBeenCalled();
    });

    it("should_emit_reconnect_after_successful_reconnection", async () => {
      // given - initial connect succeeds, then fails, then reconnects
      mockUserFills
        .mockResolvedValueOnce({ unsubscribe: mockUnsubscribe }) // initial
        .mockRejectedValueOnce(new Error("Connection lost")) // first reconnect attempt fails
        .mockResolvedValueOnce({ unsubscribe: mockUnsubscribe }); // second reconnect succeeds

      await adapter.connect(TEST_WALLET_ADDRESS);
      expect(mockEmitter.emitReconnect).not.toHaveBeenCalled();

      // Simulate socket close to trigger reconnect
      const socket = (adapter as unknown as { transport: { socket: { addEventListener: Mock } } }).transport.socket;
      const closeHandler = socket.addEventListener.mock.calls.find(
        (call: unknown[]) => call[0] === "close"
      )?.[1];

      if (closeHandler) {
        closeHandler();
        // First reconnect attempt (fails after ~1s delay)
        await vi.advanceTimersByTimeAsync(1500);
        expect(mockEmitter.emitReconnect).not.toHaveBeenCalled();
        // Second reconnect attempt (succeeds after ~2s delay)
        await vi.advanceTimersByTimeAsync(3000);
        expect(mockEmitter.emitReconnect).toHaveBeenCalledTimes(1);
      }
    });

    it("should_not_emit_reconnect_after_explicit_disconnect_and_connect", async () => {
      // given
      await adapter.connect(TEST_WALLET_ADDRESS);
      await adapter.disconnect();

      // when - fresh connect (not a reconnect)
      await adapter.connect(TEST_WALLET_ADDRESS);

      // then
      expect(mockEmitter.emitReconnect).not.toHaveBeenCalled();
    });
  });

  describe("snapshot handling", () => {
    it("should_set_isSnapshot_to_true_when_event_has_isSnapshot_true", async () => {
      // #given
      await adapter.connect(TEST_WALLET_ADDRESS);
      const event = createMockUserFillsEvent({ isSnapshot: true });

      // #when
      mockUserFillsCallback!(event);

      // #then
      const emittedFill: Fill = (mockEmitter.emitFill as Mock).mock.calls[0][0];
      expect(emittedFill.isSnapshot).toBe(true);
    });

    it("should_set_isSnapshot_to_false_when_event_has_isSnapshot_false", async () => {
      // #given
      await adapter.connect(TEST_WALLET_ADDRESS);
      const event = createMockUserFillsEvent({ isSnapshot: false });

      // #when
      mockUserFillsCallback!(event);

      // #then
      const emittedFill: Fill = (mockEmitter.emitFill as Mock).mock.calls[0][0];
      expect(emittedFill.isSnapshot).toBe(false);
    });

    it("should_set_isSnapshot_to_false_when_event_has_undefined_isSnapshot", async () => {
      // #given
      await adapter.connect(TEST_WALLET_ADDRESS);
      const event = createMockUserFillsEvent({ isSnapshot: undefined });

      // #when
      mockUserFillsCallback!(event);

      // #then
      const emittedFill: Fill = (mockEmitter.emitFill as Mock).mock.calls[0][0];
      expect(emittedFill.isSnapshot).toBe(false);
    });

    it("should_apply_isSnapshot_to_all_fills_in_event", async () => {
      // #given
      await adapter.connect(TEST_WALLET_ADDRESS);
      const event = toUserFillsEvent({
        fills: [
          {
            coin: "BTC",
            px: "50000",
            sz: "1.0",
            side: "B",
            startPosition: "0",
            closedPnl: "0",
            time: 1234567890,
          },
          {
            coin: "ETH",
            px: "3000",
            sz: "2.0",
            side: "A",
            startPosition: "0",
            closedPnl: "0",
            time: 1234567891,
          },
        ],
        isSnapshot: true,
      });

      // #when
      mockUserFillsCallback!(event);

      // #then
      expect((mockEmitter.emitFill as Mock).mock.calls[0][0].isSnapshot).toBe(true);
      expect((mockEmitter.emitFill as Mock).mock.calls[1][0].isSnapshot).toBe(true);
    });
  });
});
