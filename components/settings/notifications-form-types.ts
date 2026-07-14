import { z } from "zod";

export const notificationsSchema = z.object({
  enableDiscord: z.boolean(),
  discordWebhookUrl: z.string(),
});

export type NotificationsFormData = z.infer<typeof notificationsSchema>;
