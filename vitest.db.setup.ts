import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import pg from "pg";

/**
 * Creates a new database on the server named by TEST_DATABASE_URL, builds it
 * with `prisma db migrate`, and drops it afterwards. Existing databases on
 * that server are never read or written.
 */
export default async function setup(): Promise<() => Promise<void>> {
  const serverUrl = process.env.TEST_DATABASE_URL;
  if (!serverUrl) throw new Error("Set TEST_DATABASE_URL to a throwaway Postgres server");

  const name = `copy_trade_test_${randomUUID().replaceAll("-", "")}`;
  const url = new URL(serverUrl);
  url.pathname = `/${name}`;

  const admin = new pg.Client({ connectionString: serverUrl });
  await admin.connect();
  const drop = async () => {
    await admin.query(`DROP DATABASE ${name} WITH (FORCE)`);
    await admin.end();
  };

  await admin.query(`CREATE DATABASE ${name}`);
  try {
    await admin.query(`ALTER DATABASE ${name} SET timezone TO 'America/New_York'`);
    execFileSync("bunx", ["prisma", "db", "migrate", "--no-advance-ref", "--db", url.href], {
      stdio: "pipe",
    });
  } catch (error) {
    await drop();
    throw error;
  }

  process.env.DATABASE_URL = url.href;
  process.env.ENCRYPTION_KEY = "ab".repeat(32);
  return drop;
}
