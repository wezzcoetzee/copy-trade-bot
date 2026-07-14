import {
  WebSocketTransport,
  SubscriptionClient,
  type UserFillsWsEvent,
} from "@nktkas/hyperliquid";
import { Fill } from "../types";
import { BotEventEmitter } from "../../bot/bot-event-emitter";
import { createLogger } from "../../bot/logger";
import { websocketConnected, websocketReconnections, websocketRateLimits, fillsReceived } from "@/src/metrics/metrics";

const BASE_RECONNECT_DELAY_MS = 1000;
const MAX_RECONNECT_DELAY_MS = 60_000;
const RATE_LIMIT_DELAY_MS = 5 * 60_000;
const SUSPECTED_RATE_LIMIT_THRESHOLD = 10;
const JITTER_FACTOR = 0.25;
const RATE_LIMIT_CLOSE_CODES = new Set([1008, 1013, 4429]);

const logger = createLogger({ component: "HyperliquidWebsocketAdapter" });

export class HyperliquidWebsocketAdapter {
  private transport!: WebSocketTransport;
  private subscriptionClient!: SubscriptionClient;
  private subscription: { unsubscribe: () => Promise<void> } | null = null;
  private walletAddress: string | null = null;
  private intentionalDisconnect = false;
  private reconnectScheduled = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempts = 0;
  private hasConnectedBefore = false;
  private connectionFailed = false;
  private connecting = false;

  constructor(private readonly emitter: BotEventEmitter) { }

  async connect(walletAddress: string): Promise<void> {
    this.walletAddress = walletAddress;
    this.intentionalDisconnect = false;
    this.reconnectScheduled = false;
    this.reconnectAttempts = 0;
    this.hasConnectedBefore = false;
    this.connectionFailed = false;
    this.connecting = false;
    this.clearReconnectTimer();
    await this.establishConnection();
  }

  async disconnect(): Promise<void> {
    this.intentionalDisconnect = true;
    this.clearReconnectTimer();
    this.reconnectScheduled = false;
    this.reconnectAttempts = 0;
    this.connecting = false;
    await this.cleanupConnection();
    websocketConnected.set({ wallet: this.walletAddress?.slice(0, 8) ?? 'unknown' }, 0);
    logger.info("Disconnected from WebSocket");
  }

  /**
   * Tears down the current transport and subscription so no zombie
   * connections linger. Must be called before creating a new transport.
   */
  private async cleanupConnection(): Promise<void> {
    if (this.subscription) {
      try {
        await this.subscription.unsubscribe();
      } catch {
        // Already closed — safe to ignore
      }
      this.subscription = null;
    }

    if (this.transport) {
      try {
        await this.transport.close();
      } catch {
        // Best-effort cleanup
      }
    }
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private scheduleReconnect(rateLimited = false): void {
    if (this.intentionalDisconnect || this.reconnectScheduled) return;

    this.reconnectScheduled = true;
    this.clearReconnectTimer();
    this.reconnectAttempts++;

    const isSuspectedRateLimit = rateLimited || this.reconnectAttempts >= SUSPECTED_RATE_LIMIT_THRESHOLD;
    const delay = this.calculateDelay(isSuspectedRateLimit);

    websocketReconnections.inc();
    logger.info("Scheduling reconnection", {
      delayMs: delay,
      attempt: this.reconnectAttempts,
      rateLimited: isSuspectedRateLimit,
    });

    this.reconnectTimer = setTimeout(async () => {
      this.reconnectTimer = null;
      this.reconnectScheduled = false;
      await this.establishConnection();
    }, delay);
  }

  private calculateDelay(rateLimited: boolean): number {
    if (rateLimited) {
      const jitter = RATE_LIMIT_DELAY_MS * JITTER_FACTOR * Math.random();
      return Math.round(RATE_LIMIT_DELAY_MS + jitter);
    }

    const exponentialDelay = BASE_RECONNECT_DELAY_MS * Math.pow(2, this.reconnectAttempts - 1);
    const cappedDelay = Math.min(exponentialDelay, MAX_RECONNECT_DELAY_MS);
    const jitter = cappedDelay * JITTER_FACTOR * (Math.random() * 2 - 1);
    return Math.max(0, Math.round(cappedDelay + jitter));
  }

  private async establishConnection(): Promise<void> {
    if (!this.walletAddress) return;

    // Prevent concurrent connection attempts from both the catch block
    // and close handler racing to establish a new connection
    if (this.connecting) {
      logger.debug("Connection attempt already in progress — skipping");
      return;
    }
    this.connecting = true;
    this.connectionFailed = false;

    try {
      // Tear down old transport so its ReconnectingWebSocket doesn't
      // keep retrying in the background and leak connections
      await this.cleanupConnection();

      // Disable the library's built-in reconnect (maxRetries: 0) — we
      // handle reconnection ourselves with rate-limit-aware backoff
      this.transport = new WebSocketTransport({
        reconnect: { maxRetries: 0 },
      });
      this.subscriptionClient = new SubscriptionClient({
        transport: this.transport,
      });

      this.subscription = await this.subscriptionClient.userFills(
        { user: this.walletAddress as `0x${string}` },
        (event: UserFillsWsEvent) => this.handleFillEvent(event)
      );

      this.attachSocketListeners();

      if (this.hasConnectedBefore) {
        logger.info("WebSocket reconnected, emitting reconnect event");
        this.emitter.emitReconnect();
      }
      this.hasConnectedBefore = true;

      this.reconnectAttempts = 0;
      websocketConnected.set({ wallet: this.walletAddress.slice(0, 8) }, 1);
      logger.info("Subscribed to fills", { wallet: this.walletAddress });
    } catch (error) {
      this.connectionFailed = true;
      websocketConnected.set({ wallet: this.walletAddress?.slice(0, 8) ?? 'unknown' }, 0);
      logger.error("Failed to connect to WebSocket", {
        message: error instanceof Error ? error.message : String(error),
      });
      this.scheduleReconnect();
    } finally {
      this.connecting = false;
    }
  }

  private attachSocketListeners(): void {
    const socket = this.transport.socket;
    const walletLabel = this.walletAddress?.slice(0, 8) ?? 'unknown';

    socket.addEventListener("error", (event) => {
      const errorDetail = event instanceof ErrorEvent
        ? { message: event.message, error: event.error }
        : { type: event.type };
      logger.error("WebSocket error", errorDetail);
    });

    socket.addEventListener("close", (event) => {
      if (this.intentionalDisconnect) return;

      const code = event?.code;
      const rateLimited = code !== undefined && RATE_LIMIT_CLOSE_CODES.has(code);
      if (rateLimited) websocketRateLimits.inc();

      logger.warn("WebSocket closed unexpectedly", {
        code,
        reason: event?.reason || "(no reason)",
        wasClean: event?.wasClean,
        rateLimited,
      });

      websocketConnected.set({ wallet: walletLabel }, 0);
      this.subscription = null;

      if (this.connectionFailed) {
        logger.debug("Skipping close-handler reconnect — catch block already handling it");
        return;
      }

      this.scheduleReconnect(rateLimited);
    });
  }

  private handleFillEvent(event: UserFillsWsEvent): void {
    const isSnapshot = event.isSnapshot === true;

    for (const fill of event.fills) {
      fillsReceived.inc({ symbol: fill.coin });
      const parsedFill: Fill = {
        symbol: fill.coin,
        price: parseFloat(fill.px),
        size: parseFloat(fill.sz),
        side: fill.side === "B" ? "buy" : "sell",
        startPosition: parseFloat(fill.startPosition),
        closedPnl: parseFloat(fill.closedPnl),
        timestamp: fill.time,
        isSnapshot,
      };

      logger.debug("Fill received", {
        symbol: parsedFill.symbol,
        side: parsedFill.side,
        size: parsedFill.size,
        price: parsedFill.price,
      });

      this.emitter.emitFill(parsedFill);
    }
  }
}
