import type { Bot, PrismaClient } from "../../generated/prisma/client";
import { BotConfigService } from "./bot-config.service";
import { BotEventEmitter } from "./bot-event-emitter";
import { createLogger } from "./logger";
import { HyperliquidTradingAdapter } from "../trading/adapters/hyperliquid-trading.adapter";
import { HyperliquidWebsocketAdapter } from "../trading/adapters/hyperliquid-websocket.adapter";
import { NotificationService } from "../notifications/notification.service";
import { OrderAggregatorService } from "../copy-trade/order-aggregator.service";
import { CopyTradeService } from "../copy-trade/copy-trade.service";
import { TradeExecutorService } from "../copy-trade/trade-executor.service";
import { WalletBalanceService } from "../copy-trade/wallet-balance.service";
import { PositionSyncService } from "../copy-trade/position-sync.service";
import { PositionCloseService } from "../api/position-close.service";
import { PositionRebalanceService } from "../api/position-rebalance.service";
import { botRunning } from "../metrics/metrics";
import { decrypt } from "../lib/encryption";
import { AsyncMutex } from "../common/async-mutex";

export class BotRuntime {
  readonly botId: string;
  readonly botName: string;

  configService: BotConfigService;
  emitter: BotEventEmitter;
  tradingService!: HyperliquidTradingAdapter;
  websocketService!: HyperliquidWebsocketAdapter;
  notifications!: NotificationService;
  orderAggregator!: OrderAggregatorService;
  copyTradeService!: CopyTradeService;
  tradeExecutor!: TradeExecutorService;
  walletBalance!: WalletBalanceService;
  positionSync!: PositionSyncService;
  positionClose!: PositionCloseService;
  positionRebalance!: PositionRebalanceService;

  private readonly orderMutex = new AsyncMutex();
  private running = false;
  private rebalanceInterval: ReturnType<typeof setInterval> | null = null;
  private logger;

  private static readonly AUTO_REBALANCE_INTERVAL_MS = 3 * 60 * 60 * 1000;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly bot: Bot
  ) {
    this.botId = bot.id;
    this.botName = bot.name;
    this.logger = createLogger({ component: "BotRuntime", botId: this.botId });
    this.configService = new BotConfigService(prisma, bot.id);
    this.emitter = new BotEventEmitter();
  }

  async start(): Promise<void> {
    if (this.running) {
      this.logger.warn("Bot already running");
      return;
    }

    this.logger.info("Starting bot runtime...", { name: this.botName });

    const decryptedKey = decrypt(this.bot.encryptedPrivateKey);
    const config = this.configService.loadFromBot(this.bot, decryptedKey);
    this.logger.info("Config loaded");

    this.tradingService = new HyperliquidTradingAdapter(decryptedKey);
    await this.tradingService.initialize();
    this.logger.info("Trading adapter initialized");

    this.websocketService = new HyperliquidWebsocketAdapter(this.emitter);

    this.notifications = new NotificationService(
      this.configService,
      this.prisma,
      this.botId,
      this.botName
    );

    this.walletBalance = new WalletBalanceService(
      this.tradingService,
      config.copyWalletAddress,
      config.botWalletAddress
    );

    this.tradeExecutor = new TradeExecutorService(
      this.tradingService,
      this.notifications,
      this.configService,
      this.prisma,
      this.botId
    );

    this.orderAggregator = new OrderAggregatorService(
      this.emitter,
      this.tradingService,
      this.notifications,
      this.configService
    );

    this.positionSync = new PositionSyncService(
      this.tradingService,
      this.notifications,
      this.configService
    );

    this.copyTradeService = new CopyTradeService(
      this.tradingService,
      this.notifications,
      this.positionSync,
      this.tradeExecutor,
      this.walletBalance,
      this.emitter,
      this.configService,
      this.orderMutex
    );

    this.positionClose = new PositionCloseService(
      this.tradingService,
      config.botWalletAddress,
      this.orderMutex
    );

    this.positionRebalance = new PositionRebalanceService(
      this.tradingService,
      this.notifications,
      this.configService,
      this.orderMutex
    );

    this.emitter.onFill((fill) => this.orderAggregator.handleFill(fill));
    this.emitter.onAggregatedFill((fill) =>
      this.copyTradeService.handleAggregatedFill(fill)
    );

    await this.copyTradeService.initialize();

    const copyWallet = config.copyWalletAddress;
    if (copyWallet) {
      await this.websocketService.connect(copyWallet);
      this.logger.info("WebSocket connected", { wallet: copyWallet });
    } else {
      this.logger.warn("No copy wallet address configured — WebSocket not started");
    }

    this.running = true;
    botRunning.labels({ bot_id: this.botId }).set(1);

    this.rebalanceInterval = setInterval(async () => {
      this.logger.info("Running scheduled auto-rebalance");
      try {
        await this.positionRebalance.rebalancePositions(false, true, "auto");
      } catch (error) {
        this.logger.error("Auto-rebalance failed", error);
      }
    }, BotRuntime.AUTO_REBALANCE_INTERVAL_MS);

    this.logger.info("Bot runtime started", {
      autoRebalanceIntervalMs: BotRuntime.AUTO_REBALANCE_INTERVAL_MS,
    });
  }

  async stop(): Promise<void> {
    if (!this.running) return;

    this.logger.info("Stopping bot runtime...");

    await this.websocketService?.disconnect();
    await this.orderAggregator?.flush();
    this.orderAggregator?.destroy();
    this.emitter.removeAllListeners();

    if (this.rebalanceInterval) {
      clearInterval(this.rebalanceInterval);
      this.rebalanceInterval = null;
    }

    this.running = false;
    botRunning.labels({ bot_id: this.botId }).set(0);
    this.logger.info("Bot runtime stopped");
  }

  isRunning(): boolean {
    return this.running;
  }
}
