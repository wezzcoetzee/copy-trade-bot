import { z } from "zod";

export const settingsSchema = z.object({
  name: z.string().min(1, "Bot name is required"),
  copyWalletAddress: z.string().min(1, "Copy wallet address is required"),
  enableTrading: z.boolean(),
  tradeMultiplier: z.number().min(0.01).max(100),
  debounceMs: z.number().min(0).max(60000),
  enableDiscord: z.boolean(),
  discordWebhookUrl: z.string(),
});

export type SettingsFormData = z.infer<typeof settingsSchema>;
