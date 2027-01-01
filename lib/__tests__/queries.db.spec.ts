import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import pg from "pg";

const { startRuntime } = vi.hoisted(() => ({ startRuntime: vi.fn() }));

vi.mock("@/src/bot/bot-runtime", () => ({
  BotRuntime: class {
    constructor(_db: unknown, private readonly bot: { id: string }) {}
    start = async () => startRuntime(this.bot.id);
    stop = async () => undefined;
    isRunning = () => true;
    configService = { reload: async () => undefined, getBotWalletAddress: () => "0xbot" };
  },
}));

import * as botsRoute from "@/app/api/bots/route";
import * as botRoute from "@/app/api/bots/[id]/route";
import * as notificationsRoute from "@/app/api/bots/[id]/notifications/route";
import * as tradesRoute from "@/app/api/bots/[id]/trades/route";
import * as statsRoute from "@/app/api/bots/[id]/trades/stats/route";
import { createDb, db } from "@/lib/db";
import { isDatabaseUnreachable } from "@/lib/db-errors";
import { BotConfigService } from "@/src/bot/bot-config.service";
import { BotManager } from "@/src/bot/bot-manager";
import { setTestMode } from "@/src/bot/logger";
import { TradeExecutorService } from "@/src/copy-trade/trade-executor.service";
import { decrypt } from "@/src/lib/encryption";
import type { NotificationService } from "@/src/notifications/notification.service";
import type { HyperliquidTradingAdapter } from "@/src/trading/adapters/hyperliquid-trading.adapter";

const raw = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const PRIVATE_KEY = `0x${"b".repeat(64)}`;
const BOT_INPUT = {
  name: "Bot",
  privateKey: PRIVATE_KEY,
  copyWalletAddress: `0x${"a".repeat(40)}`,
  tradeMultiplier: 0.1 + 0.2,
  debounceMs: 250,
  enableTrading: true,
  enableDiscord: false,
};

const at = (path: string) => `http://localhost/api/bots${path}`;
const json = (method: string, body: unknown, path = "") =>
  new NextRequest(at(path), { method, body: JSON.stringify(body) });
const forBot = (id: string) => ({ params: Promise.resolve({ id }) });

async function createBot(overrides: Partial<typeof BOT_INPUT> = {}) {
  const response = await botsRoute.POST(json("POST", { ...BOT_INPUT, ...overrides }));
  expect(response.status).toBe(201);
  return response.json();
}

async function insertTrade(botId: string, values: Record<string, unknown> = {}) {
  const row = { symbol: "BTC", side: "long", size: 1, price: 1, action: "open", ...values };
  return db.orm.public.Trade.create({ botId, ...row });
}

async function getTrades(botId: string, query: string) {
  const response = await tradesRoute.GET(
    new NextRequest(at(`/${botId}/trades?${query}`)),
    forBot(botId)
  );
  return { status: response.status, body: await response.json() };
}

beforeEach(async () => {
  setTestMode(true);
  startRuntime.mockReset();
  await raw.query("TRUNCATE bots, trades, notifications");
  await BotManager.getInstance(db).stopAll();
});

afterAll(async () => {
  await db.close();
  await raw.end();
});

describe("bots", () => {
  it("should_store_a_new_bot_and_never_return_its_key", async () => {
    const before = Date.now();
    const bot = await createBot();

    const { rows } = await raw.query(
      "SELECT *, trade_multiplier::text AS multiplier, created_at::text AS created FROM bots"
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: bot.id, multiplier: "0.30000000000000004", debounce_ms: 250 });
    expect(rows[0].discord_webhook_url).toBeNull();
    expect(decrypt(rows[0].encrypted_private_key)).toBe(PRIVATE_KEY);
    expect(bot).not.toHaveProperty("encryptedPrivateKey");
    expect(bot.tradeMultiplier).toBe(0.1 + 0.2);

    const storedAsUtc = new Date(`${rows[0].created.replace(" ", "T")}Z`).getTime();
    expect(storedAsUtc).toBe(new Date(bot.createdAt).getTime());
    expect(Math.abs(storedAsUtc - before)).toBeLessThan(10_000);
  });

  it("should_refuse_a_sixth_bot", async () => {
    for (let i = 0; i < 5; i++) await createBot({ name: `Bot ${i}` });
    const response = await botsRoute.POST(json("POST", BOT_INPUT));
    expect(response.status).toBe(400);

    const list = await (await botsRoute.GET()).json();
    expect(list.map((bot: { name: string }) => bot.name)).toEqual([0, 1, 2, 3, 4].map((i) => `Bot ${i}`));
    expect(JSON.stringify(list)).not.toContain("encryptedPrivateKey");
  });

  it("should_change_only_the_given_fields_and_bump_updatedAt", async () => {
    const bot = await createBot();
    const response = await botRoute.PUT(json("PUT", { debounceMs: 9 }, `/${bot.id}`), forBot(bot.id));
    const updated = await response.json();

    expect(updated).toMatchObject({ debounceMs: 9, name: "Bot", tradeMultiplier: 0.1 + 0.2 });
    expect(updated).not.toHaveProperty("encryptedPrivateKey");
    expect(updated.createdAt).toBe(bot.createdAt);
    expect(new Date(updated.updatedAt).getTime()).toBeGreaterThan(new Date(bot.updatedAt).getTime());
  });

  it("should_leave_the_row_alone_on_an_empty_update", async () => {
    const bot = await createBot();
    const response = await botRoute.PUT(json("PUT", {}, `/${bot.id}`), forBot(bot.id));
    expect(response.status).toBe(200);
    expect((await response.json()).updatedAt).toBe(bot.updatedAt);
  });

  it("should_throw_when_updating_a_bot_that_is_gone", async () => {
    await expect(new BotConfigService(db, "gone").update({ debounceMs: 1 })).rejects.toThrow(
      "Bot not found: gone"
    );
  });

  it("should_delete_only_the_rows_of_the_deleted_bot", async () => {
    const [gone, kept] = [await createBot(), await createBot()];
    for (const { id } of [gone, kept]) {
      await insertTrade(id);
      await db.orm.public.Notification.create({ botId: id, type: "info", message: "m" });
    }

    const response = await botRoute.DELETE(json("DELETE", {}, `/${gone.id}`), forBot(gone.id));
    expect(response.status).toBe(200);

    const { rows } = await raw.query(
      "SELECT id AS bot_id FROM bots UNION ALL SELECT bot_id FROM trades UNION ALL SELECT bot_id FROM notifications"
    );
    expect(rows.map((row) => row.bot_id)).toEqual([kept.id, kept.id, kept.id]);
  });

  it("should_start_only_enabled_bots", async () => {
    const [on, off] = [await createBot(), await createBot()];
    await botRoute.PUT(json("PUT", { enabled: false }, `/${off.id}`), forBot(off.id));
    startRuntime.mockReset();

    await new BotManager(db).startAll();
    expect(startRuntime.mock.calls).toEqual([[on.id]]);
    await expect(new BotManager(db).startBot("gone")).rejects.toThrow();
  });
});

describe("trade precision", () => {
  it("should_persist_sizes_prices_and_pnl_without_rounding", async () => {
    const { id } = await createBot();
    const size = 0.1 + 0.2;
    const entryPrice = 64_123.456789012345;
    const exitPrice = 1 / 3;
    const adapter = {
      openPosition: async () => ({ orderId: "o1", price: entryPrice }),
      closePosition: async () => ({ orderId: "o2", price: exitPrice }),
    } as unknown as HyperliquidTradingAdapter;
    const executor = new TradeExecutorService(
      adapter,
      { sendTradeNotification: async () => undefined } as unknown as NotificationService,
      { get: () => ({ enableTrading: true }) } as unknown as BotConfigService,
      db,
      id
    );

    await executor.executeOpen({
      symbol: "BTC",
      shouldBuyToOpen: true,
      size,
      leverage: 20,
      botBalance: 1e-8,
    });
    await executor.executeClose({
      symbol: "BTC",
      side: "long",
      size,
      entryPrice,
      isLongPosition: true,
      botBalance: 123456789.12345679,
    });

    const { rows } = await raw.query(
      "SELECT action, size::text, price::text, pnl::text, leverage, bot_balance::text FROM trades ORDER BY action DESC"
    );
    expect(rows[0]).toEqual({
      action: "open",
      size: "0.30000000000000004",
      price: String(entryPrice),
      pnl: null,
      leverage: 20,
      bot_balance: "1e-08",
    });
    expect(rows[1]).toMatchObject({
      action: "close",
      size: "0.30000000000000004",
      price: "0.3333333333333333",
      leverage: null,
      bot_balance: "123456789.12345679",
    });

    const [close] = (await getTrades(id, "action=close")).body.trades;
    expect(close.pnl).toBe(Number(rows[1].pnl));
    expect(close.size).toBe(size);
  });

  it("should_round_trip_every_double", async () => {
    const { id } = await createBot();
    const view = new DataView(new ArrayBuffer(8));
    const values = Array.from({ length: 200 }, (_, i) => {
      view.setUint32(0, ((i + 1) * 2654435761) >>> 0);
      view.setUint32(4, ((i + 1) * 1597334677) >>> 0);
      return view.getFloat64(0);
    }).filter(Number.isFinite);
    const rows = await db.orm.public.Trade.createAll(
      values.map((size) => ({ botId: id, symbol: "X", side: "long", size, price: -size, action: "open" }))
    );
    expect(rows.map((row) => row.size)).toEqual(values);
    expect(rows.map((row) => row.price)).toEqual(values.map((value) => -value));
  });
});

describe("trade history", () => {
  const hour = (n: number) => new Date(Date.UTC(2026, 0, 1, n));

  it("should_filter_sort_and_count", async () => {
    const [bot, other] = [await createBot(), await createBot()];
    for (let i = 0; i < 6; i++) {
      await insertTrade(bot.id, {
        symbol: i % 2 ? "ETH" : "BTC",
        side: i < 3 ? "long" : "short",
        price: i,
        createdAt: hour(i),
      });
    }
    await insertTrade(other.id, { createdAt: hour(3) });
    const prices = async (query: string) => {
      const { body } = await getTrades(bot.id, `includeTotal=true&${query}`);
      return [body.trades.map((trade: { price: number }) => trade.price), body.total];
    };

    expect(await prices("")).toEqual([[5, 4, 3, 2, 1, 0], 6]);
    expect(await prices("symbol=ETH")).toEqual([[5, 3, 1], 3]);
    expect(await prices("symbol=&side=short")).toEqual([[5, 4, 3], 3]);
    expect(await prices("symbol=BTC&side=long&action=open")).toEqual([[2, 0], 2]);
    expect(await prices(`from=${hour(2).toISOString()}&to=${hour(4).toISOString()}`)).toEqual([[4, 3, 2], 3]);
    expect(await prices("page=2&limit=4")).toEqual([[1, 0], 6]);
    expect(await prices("page=2&limit=1.5")).toEqual([[4], 6]);
    expect(await prices("page=1e300")).toEqual([[], 6]);
    expect((await getTrades(bot.id, "")).body).not.toHaveProperty("total");
  });

  it("should_reject_an_invalid_date", async () => {
    const { id } = await createBot();
    expect((await getTrades(id, "from=garbage")).status).toBe(500);
  });

  it("should_sum_closed_pnl_and_count_todays_trades", async () => {
    const { id } = await createBot();
    const stats = async () =>
      (await statsRoute.GET(new NextRequest(at(`/${id}/trades/stats`)), forBot(id))).json();
    expect(await stats()).toEqual({ totalPnl: 0, todayTradeCount: 0 });

    for (const pnl of [0.1, 0.2, null, -1e-9]) await insertTrade(id, { action: "close", pnl });
    await insertTrade(id, { action: "open", pnl: 100 });
    await insertTrade(id, { action: "close", pnl: 1, createdAt: hour(0) });

    const { rows } = await raw.query("SELECT sum(pnl)::text AS total FROM trades WHERE action = 'close'");
    expect(await stats()).toEqual({ totalPnl: Number(rows[0].total), todayTradeCount: 5 });
  });
});

describe("notifications", () => {
  it("should_page_newest_first_and_clear_one_bot", async () => {
    const [bot, other] = [await createBot(), await createBot()];
    for (let i = 0; i < 3; i++) {
      await db.orm.public.Notification.create({
        botId: bot.id,
        type: "info",
        message: String(i),
        createdAt: new Date(Date.UTC(2026, 0, 1, i)),
      });
    }
    await db.orm.public.Notification.create({ botId: other.id, type: "info", message: "other" });
    const list = async (query: string) =>
      (
        await notificationsRoute.GET(
          new NextRequest(at(`/${bot.id}/notifications?${query}`)),
          forBot(bot.id)
        )
      ).json();

    const page = await list("limit=2");
    expect(page.notifications.map((n: { message: string }) => n.message)).toEqual(["2", "1"]);
    expect(page.notifications[0].createdAt).toBe("2026-01-01T02:00:00.000Z");
    expect(page.total).toBe(3);

    await notificationsRoute.DELETE(json("DELETE", {}), forBot(bot.id));
    expect((await list("")).total).toBe(0);
    expect((await raw.query("SELECT message FROM notifications")).rows).toEqual([{ message: "other" }]);
  });
});

describe("isDatabaseUnreachable", () => {
  const failureOf = async (change: (url: URL) => void) => {
    const url = new URL(process.env.DATABASE_URL!);
    change(url);
    const client = createDb(url.href);
    const error = await client.orm.public.Bot.all().then(
      () => undefined,
      (reason: unknown) => reason
    );
    await client.close();
    return error;
  };

  it("should_retry_a_refused_connection_and_an_unknown_host", async () => {
    expect(isDatabaseUnreachable(await failureOf((url) => (url.port = "1")))).toBe(true);
    expect(isDatabaseUnreachable(await failureOf((url) => (url.hostname = "db.invalid")))).toBe(true);
  });

  it("should_not_retry_other_database_errors", async () => {
    const missing = await failureOf((url) => (url.pathname = "/does_not_exist"));
    expect(missing).toBeInstanceOf(Error);
    expect(isDatabaseUnreachable(missing)).toBe(false);
  });
});
