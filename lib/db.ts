import postgres from "@prisma/orm-postgres/runtime";
import { contractFromJson } from "@prisma/orm-postgres/static";
import type { Scalars } from "@prisma/orm-postgres/components/runtime";
import type { Contract, Models } from "../prisma/contract.d";
import contractJson from "../prisma/contract.json";

export type Bot = Scalars<Models.public_Bot>;
export type Trade = Scalars<Models.public_Trade>;
export type Db = ReturnType<typeof createDb>;

/** Every bot column the API may return. `encryptedPrivateKey` must never be added. */
export const PUBLIC_BOT_FIELDS = [
  "id",
  "name",
  "copyWalletAddress",
  "tradeMultiplier",
  "debounceMs",
  "enableTrading",
  "discordWebhookUrl",
  "enableDiscord",
  "enabled",
  "createdAt",
  "updatedAt",
] as const;

const globalForDb = globalThis as unknown as { db: Db | undefined };

export function createDb(url: string) {
  return postgres({
    contract: contractFromJson<Contract>(contractJson),
    url,
    middleware:
      process.env.NODE_ENV === "development"
        ? [{ name: "log-queries", beforeEncode: async (plan) => console.log(plan.sql) }]
        : [],
  });
}

export const db = globalForDb.db ?? createDb(process.env.DATABASE_URL!);

if (process.env.NODE_ENV !== "production") globalForDb.db = db;
