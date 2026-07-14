import type { PrismaClient } from "../../generated/prisma/client";
import type { BotConfigService } from "../bot/bot-config.service";
import { createLogger } from "../bot/logger";
import { TradeResult } from "../copy-trade/types";
import {
  discordNotifications,
  discordErrors,
} from "../metrics/metrics";

const logger = createLogger({ component: "NotificationService" });

export class NotificationService {
  constructor(
    private readonly configService: BotConfigService,
    private readonly prisma: PrismaClient,
    private readonly botId: string,
    private readonly botName: string
  ) {}

  private get discordWebhookUrl(): string {
    return this.configService.get().discordWebhookUrl.trim();
  }

  private get isDiscordConfigured(): boolean {
    return this.configService.get().enableDiscord && Boolean(this.discordWebhookUrl);
  }

  async sendTradeNotification(
    trade: TradeResult,
    botBalance: number
  ): Promise<void> {
    const positionValue = trade.size * parseFloat(trade.price);
    const emoji = trade.isOpen ? "\u{1F7E2}" : "\u{1F534}";
    const action = trade.isOpen ? "OPENED" : "CLOSED";
    const direction = trade.side.toUpperCase();

    let message = `${emoji} **[${this.botName}] ${action}: ${trade.symbol} ${direction}**\n`;
    message += `Size: ${trade.size.toFixed(4)} ($${positionValue.toFixed(2)})\n`;
    message += `Price: $${trade.price}\n`;

    if (!trade.isOpen && trade.pnl !== undefined) {
      const pnlEmoji = trade.pnl >= 0 ? "\u{1F4C8}" : "\u{1F4C9}";
      const pnlSign = trade.pnl >= 0 ? "+" : "";
      message += `${pnlEmoji} P&L: ${pnlSign}$${trade.pnl.toFixed(2)}\n`;
    }

    message += `\n\u{1F4B0} Bot Balance: $${botBalance.toFixed(2)}`;

    await this.sendMessage(message, "trade");
  }

  async sendError(context: string, error: unknown): Promise<void> {
    const errorMessage = this.extractErrorMessage(error);
    const message = `\u26A0\uFE0F **[${this.botName}] Error**\n${context}\n\`${errorMessage}\``;
    await this.sendMessage(message, "error");
  }

  private extractErrorMessage(error: unknown): string {
    if (error instanceof Error) return error.message;
    if (typeof error === "string") return error;
    return String(error);
  }

  async sendMessage(
    message: string,
    type: string = "info"
  ): Promise<void> {
    try {
      await this.prisma.notification.create({
        data: { botId: this.botId, type, message },
      });
    } catch (err) {
      logger.error("Failed to persist notification", err);
    }

    await this.sendDiscordMessage(message, type);
  }

  private toDiscordMarkdown(message: string): string {
    return message.replace(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, "**$1**");
  }

  private isValidDiscordWebhookUrl(url: string): boolean {
    try {
      const parsed = new URL(url);
      // Defense-in-depth: validate host even after schema-level validation at input time
      return (
        parsed.protocol === "https:" &&
        (parsed.hostname === "discord.com" ||
          parsed.hostname === "discordapp.com") &&
        parsed.pathname.startsWith("/api/webhooks/")
      );
    } catch {
      return false;
    }
  }

  private async sendDiscordMessage(
    message: string,
    type: string
  ): Promise<void> {
    if (!this.isDiscordConfigured) {
      return;
    }

    if (!this.isValidDiscordWebhookUrl(this.discordWebhookUrl)) {
      discordErrors.inc();
      logger.error("Invalid Discord webhook URL", new Error("URL failed host validation"), { type });
      return;
    }

    try {
      const response = await fetch(this.discordWebhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: this.toDiscordMarkdown(message) }),
      });

      if (!response.ok) {
        discordErrors.inc();
        logger.error("Discord webhook error", new Error(`HTTP ${response.status}`), { type });
      } else {
        discordNotifications.inc({ type });
        logger.debug("Discord message sent", { type });
      }
    } catch (error) {
      discordErrors.inc();
      logger.error("Failed to send Discord message", error, { type });
    }
  }
}
