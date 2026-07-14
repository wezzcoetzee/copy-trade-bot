-- CreateIndex
CREATE INDEX "trades_bot_id_created_at_idx" ON "trades"("bot_id", "created_at" DESC);
