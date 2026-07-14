import type { BotConfigData } from "@/src/bot/bot-config.service";

export interface SanitizedConfig {
  id: string;
  name: string;
  copyWalletAddress: string;
  botWalletAddress: string;
  tradeMultiplier: number;
  debounceMs: number;
  enableTrading: boolean;
  enableDiscord: boolean;
  discordWebhookUrl: string;
  enabled: boolean;
}

export function sanitizeConfig(config: BotConfigData): SanitizedConfig {
  return {
    id: config.id,
    name: config.name,
    copyWalletAddress: config.copyWalletAddress,
    botWalletAddress: config.botWalletAddress,
    tradeMultiplier: config.tradeMultiplier,
    debounceMs: config.debounceMs,
    enableTrading: config.enableTrading,
    enableDiscord: config.enableDiscord,
    discordWebhookUrl: config.discordWebhookUrl,
    enabled: config.enabled,
  };
}
