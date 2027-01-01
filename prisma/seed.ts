import "dotenv/config";
import { createDb } from "../lib/db";

const db = createDb(process.env.DATABASE_URL!);

async function main(): Promise<void> {
  const { botCount } = await db.orm.public.Bot.aggregate((agg) => ({
    botCount: agg.count(),
  }));
  if (botCount === 0) {
    console.log("No bots found. Create one via the UI or API.");
  } else {
    console.log(`${botCount} bot(s) already exist. Skipping seed.`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.close());
