import type { PrismaClient } from "../../generated/prisma/client";
import { BotRuntime } from "./bot-runtime";
import { createLogger } from "./logger";

const logger = createLogger({ component: "BotManager" });

const globalForManager = globalThis as unknown as {
  botManager: BotManager | undefined;
};

export class BotManager {
  private bots = new Map<string, BotRuntime>();

  constructor(private readonly prisma: PrismaClient) {}

  static getInstance(prisma?: PrismaClient): BotManager {
    if (!globalForManager.botManager) {
      if (!prisma) {
        throw new Error("PrismaClient required on first getInstance() call");
      }
      globalForManager.botManager = new BotManager(prisma);
    }
    return globalForManager.botManager;
  }

  async startAll(): Promise<void> {
    const enabledBots = await this.prisma.bot.findMany({
      where: { enabled: true },
    });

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

    const bot = await this.prisma.bot.findUniqueOrThrow({
      where: { id },
    });

    const runtime = new BotRuntime(this.prisma, bot);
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
