import type { Db } from "../../lib/db";
import { BotRuntime } from "./bot-runtime";
import { createLogger } from "./logger";

const logger = createLogger({ component: "BotManager" });

const globalForManager = globalThis as unknown as {
  botManager: BotManager | undefined;
};

export class BotManager {
  private bots = new Map<string, BotRuntime>();

  constructor(private readonly db: Db) {}

  static getInstance(db?: Db): BotManager {
    if (!globalForManager.botManager) {
      if (!db) {
        throw new Error("Database client required on first getInstance() call");
      }
      globalForManager.botManager = new BotManager(db);
    }
    return globalForManager.botManager;
  }

  async startAll(): Promise<void> {
    const enabledBots = await this.db.orm.public.Bot.where({ enabled: true }).all();

    logger.info("Starting all enabled bots", { count: enabledBots.length });

    for (const bot of enabledBots) {
      try {
        await this.startBot(bot.id);
      } catch (error) {
        logger.error(`Failed to start bot ${bot.name}`, error);
      }
    }
  }

  async startBot(id: string): Promise<void> {
    if (this.bots.has(id)) {
      logger.warn("Bot already running", { botId: id });
      return;
    }

    const bot = await this.db.orm.public.Bot.whereUnique({ id }).firstOrThrow();

    const runtime = new BotRuntime(this.db, bot);
    await runtime.start();
    this.bots.set(id, runtime);
    logger.info("Bot started", { botId: id, name: bot.name });
  }

  async stopBot(id: string): Promise<void> {
    const runtime = this.bots.get(id);
    if (!runtime) {
      logger.warn("Bot not running", { botId: id });
      return;
    }

    await runtime.stop();
    this.bots.delete(id);
    logger.info("Bot stopped", { botId: id });
  }

  async restartBot(id: string): Promise<void> {
    await this.stopBot(id);
    await this.startBot(id);
  }

  async stopAll(): Promise<void> {
    logger.info("Stopping all bots", { count: this.bots.size });
    for (const [id] of this.bots) {
      await this.stopBot(id);
    }
  }

  getRuntime(id: string): BotRuntime | undefined {
    return this.bots.get(id);
  }

  getRuntimeOrThrow(id: string): BotRuntime {
    const runtime = this.bots.get(id);
    if (!runtime) {
      throw new Error(`Bot ${id} is not running`);
    }
    return runtime;
  }

  getAllRuntimes(): Map<string, BotRuntime> {
    return this.bots;
  }

  isRunning(id: string): boolean {
    return this.bots.get(id)?.isRunning() ?? false;
  }
}

export function getBotManager(): BotManager {
  return BotManager.getInstance();
}
