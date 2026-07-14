import pg from "pg";
import { encrypt } from "../src/lib/encryption";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

async function migrate(): Promise<void> {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const configResult = await client.query(
      "SELECT * FROM bot_config LIMIT 1"
    );

    const hlPrivateKey = process.env.HL_PRIVATE_KEY;
    if (!hlPrivateKey) {
      throw new Error("HL_PRIVATE_KEY env var required for migration");
    }

    const encryptedPrivateKey = encrypt(hlPrivateKey);
    const now = new Date().toISOString();

    let botId: string;

    if (configResult.rows.length > 0) {
      const config = configResult.rows[0];
      const copyWallet =
        process.env.COPY_WALLET_ADDRESS || config.copy_wallet_address || "";

      const insertResult = await client.query(
        `INSERT INTO bots (id, name, encrypted_private_key, copy_wallet_address, trade_multiplier, debounce_ms, enable_trading, discord_webhook_url, enable_discord, enabled, created_at, updated_at)
         VALUES (gen_random_uuid()::text, $1, $2, $3, $4, $5, $6, $7, $8, true, $9, $9)
         RETURNING id`,
        [
          "Bot 1",
          encryptedPrivateKey,
          copyWallet,
          config.trade_multiplier ?? 1.0,
          config.debounce_ms ?? 5000,
          config.enable_trading ?? true,
          config.discord_webhook_url || null,
          config.enable_discord ?? false,
          now,
        ]
      );
      botId = insertResult.rows[0].id;
    } else {
      const insertResult = await client.query(
        `INSERT INTO bots (id, name, encrypted_private_key, copy_wallet_address, trade_multiplier, debounce_ms, enable_trading, enabled, created_at, updated_at)
         VALUES (gen_random_uuid()::text, $1, $2, $3, 1.0, 5000, true, true, $4, $4)
         RETURNING id`,
        [
          "Bot 1",
          encryptedPrivateKey,
          process.env.COPY_WALLET_ADDRESS || "",
          now,
        ]
      );
      botId = insertResult.rows[0].id;
    }

    console.log(`Created Bot row with id: ${botId}`);

    const tradeResult = await client.query(
      "UPDATE trades SET bot_id = $1 WHERE bot_id IS NULL",
      [botId]
    );
    console.log(`Backfilled ${tradeResult.rowCount} trades`);

    const notifResult = await client.query(
      "UPDATE notifications SET bot_id = $1 WHERE bot_id IS NULL",
      [botId]
    );
    console.log(`Backfilled ${notifResult.rowCount} notifications`);

    await client.query(
      "ALTER TABLE trades ALTER COLUMN bot_id SET NOT NULL"
    );
    await client.query(
      "ALTER TABLE notifications ALTER COLUMN bot_id SET NOT NULL"
    );

    await client.query(
      'ALTER TABLE trades ADD CONSTRAINT trades_bot_id_fkey FOREIGN KEY (bot_id) REFERENCES bots(id) ON DELETE RESTRICT ON UPDATE CASCADE'
    );
    await client.query(
      'ALTER TABLE notifications ADD CONSTRAINT notifications_bot_id_fkey FOREIGN KEY (bot_id) REFERENCES bots(id) ON DELETE RESTRICT ON UPDATE CASCADE'
    );

    await client.query("DROP TABLE IF EXISTS bot_config");
    console.log("Dropped bot_config table");

    await client.query("COMMIT");
    console.log("Migration complete");
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Migration failed, rolled back:", error);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

migrate();
