import type { Bot, Db } from "../../lib/db";
import { privateKeyToAccount } from "viem/accounts";
import { createLogger } from "./logger";

const logger = createLogger({ component: "BotConfigService" });

export interface BotConfigData {
  id: string;
  name: string;
  botWalletAddress: string;
  copyWalletAddress: string;
  tradeMultiplier: number;
  debounceMs: number;
  enableTrading: boolean;
  discordWebhookUrl: string;
  enableDiscord: boolean;
  enabled: boolean;
}

export class BotConfigService {
  private config: BotConfigData | null = null;

  constructor(
    private readonly db: Db,
    private readonly botId: string
  ) {}

  async load(): Promise<BotConfigData> {
    const bot = await this.db.orm.public.Bot.whereUnique({ id: this.botId }).first();

    if (!bot) {
      throw new Error(`Bot not found: ${this.botId}`);
    }

    return this.buildConfig(bot);
  }

  loadFromBot(bot: Bot, decryptedPrivateKey: string): BotConfigData {
    const botWalletAddress = decryptedPrivateKey
      ? privateKeyToAccount(decryptedPrivateKey as `0x${string}`).address
      : "";

    this.config = {
      id: bot.id,
      name: bot.name,
      botWalletAddress,
      copyWalletAddress: bot.copyWalletAddress,
      tradeMultiplier: bot.tradeMultiplier,
      debounceMs: bot.debounceMs,
      enableTrading: bot.enableTrading,
      discordWebhookUrl: bot.discordWebhookUrl ?? "",
      enableDiscord: bot.enableDiscord,
      enabled: bot.enabled,
    };

    logger.info("Config loaded for bot", { botId: bot.id, name: bot.name });
    return this.config;
  }

  private async buildConfig(bot: Bot): Promise<BotConfigData> {
    const { decrypt } = await import("../lib/encryption");
    const decryptedPrivateKey = decrypt(bot.encryptedPrivateKey);
    return this.loadFromBot(bot, decryptedPrivateKey);
  }

  get(): BotConfigData {
    if (!this.config) {
      throw new Error("Config not loaded. Call load() first.");
    }
    return this.config;
  }

  async update(
    data: Partial<Pick<Bot, "tradeMultiplier" | "debounceMs" | "enableTrading" | "discordWebhookUrl" | "enableDiscord" | "copyWalletAddress" | "name" | "enabled">>
  ): Promise<BotConfigData> {
    const updated = await this.db.orm.public.Bot.where({ id: this.botId }).updateFirst(data);
    if (!updated) {
      throw new Error(`Bot not found: ${this.botId}`);
    }
    logger.info("Config updated", { botId: this.botId, keys: Object.keys(data) });
    return this.load();
  }

  async reload(): Promise<BotConfigData> {
    return this.load();
  }

  getBotWalletAddress(): string {
    return this.get().botWalletAddress;
  }
}
