-- Step 1: Create bots table
CREATE TABLE "bots" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "encrypted_private_key" TEXT NOT NULL,
    "copy_wallet_address" TEXT NOT NULL,
    "trade_multiplier" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "debounce_ms" INTEGER NOT NULL DEFAULT 5000,
    "enable_trading" BOOLEAN NOT NULL DEFAULT true,
    "discord_webhook_url" TEXT,
    "enable_discord" BOOLEAN NOT NULL DEFAULT false,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bots_pkey" PRIMARY KEY ("id")
);

-- Step 2: Add nullable bot_id to trades and notifications
ALTER TABLE "trades" ADD COLUMN "bot_id" TEXT;
ALTER TABLE "notifications" ADD COLUMN "bot_id" TEXT;

-- Step 3: Create indexes
CREATE INDEX "bots_copy_wallet_address_idx" ON "bots"("copy_wallet_address");
CREATE INDEX "trades_bot_id_idx" ON "trades"("bot_id");
CREATE INDEX "notifications_bot_id_idx" ON "notifications"("bot_id");

-- Step 4: Migrate existing BotConfig data to a Bot row.
-- The data migration script (prisma/migrate-to-multi-bot.ts) handles:
--   - Creating the Bot row with encrypted private key
--   - Backfilling bot_id on existing trades and notifications
-- Run it BEFORE the next migration step.

-- Step 5: After data migration, make bot_id NOT NULL and add foreign keys.
-- These are deferred to the data migration script which will:
--   1. Insert bot row
--   2. UPDATE trades SET bot_id = <bot_id> WHERE bot_id IS NULL
--   3. UPDATE notifications SET bot_id = <bot_id> WHERE bot_id IS NULL
--   4. ALTER TABLE trades ALTER COLUMN bot_id SET NOT NULL
--   5. ALTER TABLE notifications ALTER COLUMN bot_id SET NOT NULL
--   6. ADD FOREIGN KEY constraints
--   7. DROP TABLE bot_config
