const MAX_RETRIES = 30;
const INITIAL_DELAY_MS = 1000;
const MAX_DELAY_MS = 30000;

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function startBotsWithRetry(
  manager: { startAll: () => Promise<void> },
  attempt = 1
): Promise<void> {
  try {
    await manager.startAll();
  } catch (err) {
    const isDbError =
      err instanceof Error &&
      (err.message.includes("P1001") ||
        err.message.includes("Can't reach database server") ||
        err.message.includes("Connection refused") ||
        err.message.includes("ECONNREFUSED"));

    if (isDbError && attempt < MAX_RETRIES) {
      const delay = Math.min(INITIAL_DELAY_MS * Math.pow(2, attempt - 1), MAX_DELAY_MS);
      console.warn(
        `[Instrumentation] Database unavailable (attempt ${attempt}/${MAX_RETRIES}), retrying in ${delay}ms...`
      );
      await sleep(delay);
      return startBotsWithRetry(manager, attempt + 1);
    }

    throw err;
  }
}

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { getEncryptionKey } = await import("./src/lib/encryption");
    getEncryptionKey();

    const { prisma } = await import("./lib/prisma");
    const { BotManager } = await import("./src/bot/bot-manager");

    const manager = BotManager.getInstance(prisma);

    try {
      await startBotsWithRetry(manager);
    } catch (err) {
      console.error("[Instrumentation] Failed to start bots:", err);
    }

    if (process.env.NEXT_MANUAL_SIG_HANDLE) {
      const shutdown = async () => {
        console.log("[Instrumentation] Shutting down...");
        await Promise.race([
          manager.stopAll(),
          new Promise<void>((_, reject) =>
            setTimeout(() => reject(new Error("Shutdown timed out after 10s")), 10_000)
          ),
        ]).catch((err) => console.error("Graceful shutdown failed:", err));
        await prisma.$disconnect();
        process.exit(0);
      };

      process.on("SIGTERM", shutdown);
      process.on("SIGINT", shutdown);
    }
  }
}
