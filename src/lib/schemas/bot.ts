import { z } from "zod";

export const botSchema = z.object({
  name: z.string().min(1).max(100),
  privateKey: z.string().regex(/^0x[a-fA-F0-9]{64}$/),
  copyWalletAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
  tradeMultiplier: z.number().min(0.01).max(100),
  debounceMs: z.number().int().min(0).max(60000),
  enableTrading: z.boolean(),
  discordWebhookUrl: z
    .string()
    .regex(/^https:\/\/(discord\.com|discordapp\.com)\/api\/webhooks\//)
    .optional()
    .or(z.literal("")),
  enableDiscord: z.boolean(),
});

export const botUpdateSchema = botSchema.partial().extend({
  privateKey: z
    .string()
    .regex(/^0x[a-fA-F0-9]{64}$/)
    .optional(),
  enabled: z.boolean().optional(),
});

export type BotInput = z.infer<typeof botSchema>;
export type BotUpdateInput = z.infer<typeof botUpdateSchema>;
