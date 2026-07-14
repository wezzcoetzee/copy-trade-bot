-- AlterTable
ALTER TABLE "bot_config" ADD COLUMN     "enable_discord" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "enable_telegram" BOOLEAN NOT NULL DEFAULT true;
