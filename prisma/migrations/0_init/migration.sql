-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "bot_config" (
    "id" TEXT NOT NULL DEFAULT 'singleton',
    "copy_platform" TEXT NOT NULL DEFAULT 'HYPERLIQUID',
    "trade_platform" TEXT NOT NULL DEFAULT 'HYPERLIQUID',
    "copy_wallet_address" TEXT NOT NULL DEFAULT '',
    "bot_wallet_address" TEXT NOT NULL DEFAULT '',
    "trade_multiplier" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "debounce_ms" INTEGER NOT NULL DEFAULT 5000,
    "enable_trading" BOOLEAN NOT NULL DEFAULT true,
    "port" INTEGER NOT NULL DEFAULT 3000,
    "grvt_env" TEXT NOT NULL DEFAULT 'testnet',
    "grvt_sub_account_id" TEXT NOT NULL DEFAULT '',
    "grvt_trading_account_id" TEXT NOT NULL DEFAULT '',
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bot_config_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trades" (
    "id" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "side" TEXT NOT NULL,
    "size" DOUBLE PRECISION NOT NULL,
    "price" DOUBLE PRECISION NOT NULL,
    "action" TEXT NOT NULL,
    "pnl" DOUBLE PRECISION,
    "leverage" INTEGER,
    "order_id" TEXT,
    "bot_balance" DOUBLE PRECISION,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "trades_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "trades_created_at_idx" ON "trades"("created_at");

-- CreateIndex
CREATE INDEX "trades_symbol_idx" ON "trades"("symbol");

-- CreateIndex
CREATE INDEX "notifications_created_at_idx" ON "notifications"("created_at");
