-- AlterTable
ALTER TABLE "bot_config" ADD COLUMN     "telegram_bot_token" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "telegram_chat_id" TEXT NOT NULL DEFAULT '';
