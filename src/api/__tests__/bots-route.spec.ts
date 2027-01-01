import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from "vitest";

const { mockCountBot, mockCreateBot } = vi.hoisted(() => ({
  mockCountBot: vi.fn(),
  mockCreateBot: vi.fn(),
}));

vi.mock("@/lib/db", () => {
  const Bot = { select: () => Bot, aggregate: mockCountBot, create: mockCreateBot };
  return { PUBLIC_BOT_FIELDS: [], db: { orm: { public: { Bot } } } };
});

import * as botRouteModule from "@/app/api/bots/route";
import * as botManagerModule from "@/src/bot/bot-manager";
import * as encryptionModule from "@/src/lib/encryption";
import { NextRequest } from "next/server";
import { setTestMode, getTestBuffer } from "@/src/bot/logger";

describe("POST /api/bots", () => {
  let mockStartBot: ReturnType<typeof vi.fn>;
  let mockIsRunning: ReturnType<typeof vi.fn>;
  let mockEncrypt: Mock<typeof encryptionModule.encrypt>;

  const validPrivateKey = "0x" + "b".repeat(64);
  const validWalletAddress = "0x" + "a".repeat(40);

  beforeEach(() => {
    setTestMode(true);
    vi.clearAllMocks();

    mockStartBot = vi.fn();
    mockIsRunning = vi.fn();
    mockEncrypt = vi.fn((key: string) => `encrypted_${key}`);

    vi.spyOn(botManagerModule, "getBotManager").mockReturnValue({
      startBot: mockStartBot,
      isRunning: mockIsRunning,
    } as unknown as ReturnType<typeof botManagerModule.getBotManager>);

    vi.spyOn(encryptionModule, "encrypt").mockImplementation(mockEncrypt);
  });

  afterEach(() => {
    setTestMode(false);
  });

  it("should_return_201_with_bot_and_running_true_on_successful_creation_and_auto_start", async () => {
    // #given
    const mockBotData = {
      id: "bot-123",
      name: "Test Bot",
      copyWalletAddress: validWalletAddress,
      tradeMultiplier: 1,
      debounceMs: 100,
      enableTrading: true,
      discordWebhookUrl: null,
      enableDiscord: false,
      enabled: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const mockRequest = new NextRequest("http://localhost:3000/api/bots", {
      method: "POST",
      body: JSON.stringify({
        name: "Test Bot",
        copyWalletAddress: validWalletAddress,
        tradeMultiplier: 1,
        debounceMs: 100,
        enableTrading: true,
        discordWebhookUrl: "",
        enableDiscord: false,
        privateKey: validPrivateKey,
      }),
    });

    mockCountBot.mockResolvedValue({ botCount: 2 });
    mockCreateBot.mockResolvedValue(mockBotData);
    mockStartBot.mockResolvedValue(undefined);
    mockIsRunning.mockReturnValue(true);

    // #when
    const response = await botRouteModule.POST(mockRequest);
    const json = await response.json();

    // #then
    expect(response.status).toBe(201);
    expect(json.id).toBe(mockBotData.id);
    expect(json.name).toBe(mockBotData.name);
    expect(json.running).toBe(true);
    expect(json.warning).toBeUndefined();
  });

  it("should_return_201_with_running_false_and_warning_when_auto_start_fails", async () => {
    // #given
    const mockBotData = {
      id: "bot-456",
      name: "Test Bot",
      copyWalletAddress: validWalletAddress,
      tradeMultiplier: 1,
      debounceMs: 100,
      enableTrading: true,
      discordWebhookUrl: null,
      enableDiscord: false,
      enabled: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const mockRequest = new NextRequest("http://localhost:3000/api/bots", {
      method: "POST",
      body: JSON.stringify({
        name: "Test Bot",
        copyWalletAddress: validWalletAddress,
        tradeMultiplier: 1,
        debounceMs: 100,
        enableTrading: true,
        discordWebhookUrl: "",
        enableDiscord: false,
        privateKey: validPrivateKey,
      }),
    });

    const startError = new Error("Connection failed");
    mockCountBot.mockResolvedValue({ botCount: 2 });
    mockCreateBot.mockResolvedValue(mockBotData);
    mockStartBot.mockRejectedValue(startError);
    mockIsRunning.mockReturnValue(false);

    // #when
    const response = await botRouteModule.POST(mockRequest);
    const json = await response.json();

    // #then
    expect(response.status).toBe(201);
    expect(json.id).toBe(mockBotData.id);
    expect(json.name).toBe(mockBotData.name);
    expect(json.running).toBe(false);
    expect(json.warning).toBe("Bot created successfully but failed to auto-start. Please try starting it manually.");
    expect(getTestBuffer().some((log) => log.includes("Failed to auto-start bot"))).toBe(true);
  });

  it("should_include_botId_in_error_log_when_auto_start_fails", async () => {
    // #given
    const botId = "bot-789";
    const mockBotData = {
      id: botId,
      name: "Test Bot",
      copyWalletAddress: validWalletAddress,
      tradeMultiplier: 1,
      debounceMs: 100,
      enableTrading: true,
      discordWebhookUrl: null,
      enableDiscord: false,
      enabled: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const mockRequest = new NextRequest("http://localhost:3000/api/bots", {
      method: "POST",
      body: JSON.stringify({
        name: "Test Bot",
        copyWalletAddress: validWalletAddress,
        tradeMultiplier: 1,
        debounceMs: 100,
        enableTrading: true,
        discordWebhookUrl: "",
        enableDiscord: false,
        privateKey: validPrivateKey,
      }),
    });

    const startError = new Error("Start failed");
    mockCountBot.mockResolvedValue({ botCount: 1 });
    mockCreateBot.mockResolvedValue(mockBotData);
    mockStartBot.mockRejectedValue(startError);
    mockIsRunning.mockReturnValue(false);

    // #when
    const response = await botRouteModule.POST(mockRequest);
    await response.json();

    // #then
    const logs = getTestBuffer();
    expect(logs.some((log) => log.includes("Failed to auto-start bot") && log.includes(botId))).toBe(true);
  });
});
