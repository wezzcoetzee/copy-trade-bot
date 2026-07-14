import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NotificationService } from "../notification.service";
import type { PrismaClient } from "../../../generated/prisma/client";
import type { BotConfigService } from "../../bot/bot-config.service";
import type { TradeResult } from "../../copy-trade/types";

const BOT_ID = "bot-123";
const BOT_NAME = "TestBot";

function createMockConfigService(
  overrides: {
    discordWebhookUrl?: string;
  } = {}
): BotConfigService {
  const discordUrl = overrides.discordWebhookUrl ?? "";
  return {
    get: vi.fn().mockReturnValue({
      discordWebhookUrl: discordUrl,
      enableDiscord: Boolean(discordUrl),
    }),
  } as unknown as BotConfigService;
}

describe("NotificationService", () => {
  let mockPrisma: PrismaClient;
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockPrisma = {
      notification: {
        create: vi.fn().mockResolvedValue({ id: "1", type: "info", message: "test", createdAt: new Date() }),
      },
    } as unknown as PrismaClient;

    mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      text: vi.fn().mockResolvedValue(""),
    });
    globalThis.fetch = mockFetch as unknown as typeof fetch;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("Discord", () => {
    it("should send to Discord webhook when configured", async () => {
      // #given
      const service = new NotificationService(
        createMockConfigService({
          discordWebhookUrl: "https://discord.com/api/webhooks/123/abc",
        }),
        mockPrisma,
        BOT_ID,
        BOT_NAME
      );

      // #when
      await service.sendMessage("test message", "info");

      // #then
      expect(mockFetch).toHaveBeenCalledWith(
        "https://discord.com/api/webhooks/123/abc",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content: "test message" }),
        }
      );
    });

    it("should not send to Discord when webhook URL is empty", async () => {
      // #given
      const service = new NotificationService(
        createMockConfigService(),
        mockPrisma,
        BOT_ID,
        BOT_NAME
      );

      // #when
      await service.sendMessage("test");

      // #then
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it("should convert single asterisks to double asterisks for Discord", async () => {
      // #given
      const service = new NotificationService(
        createMockConfigService({
          discordWebhookUrl: "https://discord.com/api/webhooks/123/abc",
        }),
        mockPrisma,
        BOT_ID,
        BOT_NAME
      );

      // #when
      await service.sendMessage("*OPENED: BTC LONG*", "trade");

      // #then
      expect(mockFetch).toHaveBeenCalledWith(
        "https://discord.com/api/webhooks/123/abc",
        expect.objectContaining({
          body: JSON.stringify({ content: "**OPENED: BTC LONG**" }),
        })
      );
    });

    it("should call fetch with Discord webhook URL and body", async () => {
      // #given
      const service = new NotificationService(
        createMockConfigService({
          discordWebhookUrl: "https://discord.com/api/webhooks/123/abc",
        }),
        mockPrisma,
        BOT_ID,
        BOT_NAME
      );

      // #when
      await service.sendMessage("test", "info");

      // #then
      expect(mockFetch).toHaveBeenCalledWith(
        "https://discord.com/api/webhooks/123/abc",
        expect.anything()
      );
    });

    it("should handle Discord webhook error gracefully", async () => {
      // #given
      mockFetch.mockResolvedValue({
        ok: false,
        text: vi.fn().mockResolvedValue("Discord error"),
      });
      const service = new NotificationService(
        createMockConfigService({
          discordWebhookUrl: "https://discord.com/api/webhooks/123/abc",
        }),
        mockPrisma,
        BOT_ID,
        BOT_NAME
      );

      // #when / #then
      await expect(service.sendMessage("test")).resolves.toBeUndefined();
    });

    it("should handle Discord network error gracefully", async () => {
      // #given
      mockFetch.mockRejectedValue(new Error("Network error"));
      const service = new NotificationService(
        createMockConfigService({
          discordWebhookUrl: "https://discord.com/api/webhooks/123/abc",
        }),
        mockPrisma,
        BOT_ID,
        BOT_NAME
      );

      // #when / #then
      await expect(service.sendMessage("test")).resolves.toBeUndefined();
    });
  });

  describe("sendMessage", () => {
    it("should_persist_notification_with_bot_id", async () => {
      // #given
      const service = new NotificationService(
        createMockConfigService(),
        mockPrisma,
        BOT_ID,
        BOT_NAME
      );

      // #when
      await service.sendMessage("hello", "info");

      // #then
      expect(mockPrisma.notification.create).toHaveBeenCalledWith({
        data: { botId: BOT_ID, type: "info", message: "hello" },
      });
    });
  });

  describe("sendTradeNotification", () => {
    it("should format open trade message correctly", async () => {
      // #given
      const service = new NotificationService(
        createMockConfigService(),
        mockPrisma,
        BOT_ID,
        BOT_NAME
      );
      const trade: TradeResult = {
        symbol: "BTC-PERP",
        side: "long",
        size: 0.5,
        price: "50000",
        isOpen: true,
      };

      // #when
      await service.sendTradeNotification(trade, 10000);

      // #then
      const expectedMessage =
        `\u{1F7E2} **[${BOT_NAME}] OPENED: BTC-PERP LONG**\n` +
        "Size: 0.5000 ($25000.00)\n" +
        "Price: $50000\n" +
        "\n\u{1F4B0} Bot Balance: $10000.00";
      expect(mockPrisma.notification.create).toHaveBeenCalledWith({
        data: { botId: BOT_ID, type: "trade", message: expectedMessage },
      });
    });

    it("should format close trade message with positive PnL correctly", async () => {
      // #given
      const service = new NotificationService(
        createMockConfigService(),
        mockPrisma,
        BOT_ID,
        BOT_NAME
      );
      const trade: TradeResult = {
        symbol: "ETH-PERP",
        side: "short",
        size: 2.0,
        price: "3000",
        isOpen: false,
        pnl: 150.5,
      };

      // #when
      await service.sendTradeNotification(trade, 5000);

      // #then
      const expectedMessage =
        `\u{1F534} **[${BOT_NAME}] CLOSED: ETH-PERP SHORT**\n` +
        "Size: 2.0000 ($6000.00)\n" +
        "Price: $3000\n" +
        "\u{1F4C8} P&L: +$150.50\n" +
        "\n\u{1F4B0} Bot Balance: $5000.00";
      expect(mockPrisma.notification.create).toHaveBeenCalledWith({
        data: { botId: BOT_ID, type: "trade", message: expectedMessage },
      });
    });

    it("should include negative PnL without extra sign", async () => {
      // #given
      const service = new NotificationService(
        createMockConfigService(),
        mockPrisma,
        BOT_ID,
        BOT_NAME
      );
      const trade: TradeResult = {
        symbol: "SOL-PERP",
        side: "long",
        size: 10.0,
        price: "100",
        isOpen: false,
        pnl: -75.25,
      };

      // #when
      await service.sendTradeNotification(trade, 4000);

      // #then
      const expectedMessage =
        `\u{1F534} **[${BOT_NAME}] CLOSED: SOL-PERP LONG**\n` +
        "Size: 10.0000 ($1000.00)\n" +
        "Price: $100\n" +
        "\u{1F4C9} P&L: $-75.25\n" +
        "\n\u{1F4B0} Bot Balance: $4000.00";
      expect(mockPrisma.notification.create).toHaveBeenCalledWith({
        data: { botId: BOT_ID, type: "trade", message: expectedMessage },
      });
    });
  });

  describe("sendError", () => {
    it("should format error message from Error instance", async () => {
      // #given
      const service = new NotificationService(
        createMockConfigService(),
        mockPrisma,
        BOT_ID,
        BOT_NAME
      );
      const error = new Error("Connection timeout");

      // #when
      await service.sendError("Failed to execute trade", error);

      // #then
      const expectedMessage = `\u26A0\uFE0F **[${BOT_NAME}] Error**\nFailed to execute trade\n\`Connection timeout\``;
      expect(mockPrisma.notification.create).toHaveBeenCalledWith({
        data: { botId: BOT_ID, type: "error", message: expectedMessage },
      });
    });

    it("should format error message from string", async () => {
      // #given
      const service = new NotificationService(
        createMockConfigService(),
        mockPrisma,
        BOT_ID,
        BOT_NAME
      );

      // #when
      await service.sendError("WebSocket disconnected", "Connection lost");

      // #then
      const expectedMessage = `\u26A0\uFE0F **[${BOT_NAME}] Error**\nWebSocket disconnected\n\`Connection lost\``;
      expect(mockPrisma.notification.create).toHaveBeenCalledWith({
        data: { botId: BOT_ID, type: "error", message: expectedMessage },
      });
    });

    it("should handle non-Error non-string values", async () => {
      // #given
      const service = new NotificationService(
        createMockConfigService(),
        mockPrisma,
        BOT_ID,
        BOT_NAME
      );
      const error = { code: 500, details: "Internal error" };

      // #when
      await service.sendError("API call failed", error);

      // #then
      const expectedMessage = `\u26A0\uFE0F **[${BOT_NAME}] Error**\nAPI call failed\n\`[object Object]\``;
      expect(mockPrisma.notification.create).toHaveBeenCalledWith({
        data: { botId: BOT_ID, type: "error", message: expectedMessage },
      });
    });
  });
});
