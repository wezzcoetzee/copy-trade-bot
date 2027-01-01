import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import type { Bot } from "../../../lib/db";
import { createMockDb } from "../../test-support/mock-db";
import { BotConfigService } from "../bot-config.service";

vi.mock("../../lib/encryption", () => ({
  decrypt: vi.fn((v: string) => v),
}));

vi.mock("viem/accounts", () => ({
  privateKeyToAccount: vi.fn(() => ({
    address: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
  })),
}));

import { decrypt } from "../../lib/encryption";
import { privateKeyToAccount } from "viem/accounts";

describe("BotConfigService", () => {
  const BOT_ID = "bot-123";
  const TEST_PRIVATE_KEY =
    "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
  const TEST_DERIVED_ADDRESS = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";

  let service: BotConfigService;
  let testAccount: ReturnType<typeof privateKeyToAccount>;
  let mockDb: ReturnType<typeof createMockDb>;

  const createBot = (overrides: Partial<Bot> = {}): Bot =>
    ({
      id: BOT_ID,
      name: "Test Bot",
      encryptedPrivateKey: TEST_PRIVATE_KEY,
      copyWalletAddress: "0xcopy123",
      tradeMultiplier: 0.5,
      debounceMs: 5000,
      enableTrading: true,
      discordWebhookUrl: "https://discord.com/webhook",
      enableDiscord: false,
      enabled: true,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...overrides,
    } as Bot);

  beforeAll(async () => {
    const actual = await vi.importActual<typeof import("viem/accounts")>("viem/accounts");
    testAccount = actual.privateKeyToAccount(TEST_PRIVATE_KEY);
  });

  beforeEach(() => {
    mockDb = createMockDb();

    service = new BotConfigService(mockDb.db, BOT_ID);

    vi.mocked(decrypt).mockImplementation((v: string) => v);
    vi.mocked(privateKeyToAccount).mockReturnValue(testAccount);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe("load", () => {
    it("should_load_config_from_database", async () => {
      // #given
      const bot = createBot();
      mockDb.Bot.first.mockResolvedValue(bot);

      // #when
      const result = await service.load();

      // #then
      expect(result).toMatchObject({
        id: BOT_ID,
        name: "Test Bot",
        botWalletAddress: TEST_DERIVED_ADDRESS,
        copyWalletAddress: "0xcopy123",
        tradeMultiplier: 0.5,
        debounceMs: 5000,
        enableTrading: true,
      });
    });

    it("should_look_up_bot_by_id", async () => {
      // #given
      mockDb.Bot.first.mockResolvedValue(createBot());

      // #when
      await service.load();

      // #then
      expect(mockDb.Bot.whereUnique).toHaveBeenCalledWith({ id: BOT_ID });
    });

    it("should_throw_error_when_bot_not_found", async () => {
      // #given
      mockDb.Bot.first.mockResolvedValue(null);

      // #when / #then
      await expect(service.load()).rejects.toThrow(`Bot not found: ${BOT_ID}`);
    });

    it("should_decrypt_private_key", async () => {
      // #given
      const encrypted = "encrypted-key";
      vi.mocked(decrypt).mockReturnValue(TEST_PRIVATE_KEY);
      mockDb.Bot.first.mockResolvedValue(createBot({ encryptedPrivateKey: encrypted }));

      // #when
      const result = await service.load();

      // #then
      expect(decrypt).toHaveBeenCalledWith(encrypted);
      expect(result.botWalletAddress).toBe(TEST_DERIVED_ADDRESS);
    });

    it("should_handle_zero_trade_multiplier", async () => {
      // #given
      mockDb.Bot.first.mockResolvedValue(createBot({ tradeMultiplier: 0 }));

      // #when
      const result = await service.load();

      // #then
      expect(result.tradeMultiplier).toBe(0);
    });

    it("should_handle_large_trade_multiplier", async () => {
      // #given
      mockDb.Bot.first.mockResolvedValue(createBot({ tradeMultiplier: 10.5 }));

      // #when
      const result = await service.load();

      // #then
      expect(result.tradeMultiplier).toBe(10.5);
    });

    it("should_handle_zero_debounce_milliseconds", async () => {
      // #given
      mockDb.Bot.first.mockResolvedValue(createBot({ debounceMs: 0 }));

      // #when
      const result = await service.load();

      // #then
      expect(result.debounceMs).toBe(0);
    });

    it("should_handle_large_debounce_milliseconds", async () => {
      // #given
      mockDb.Bot.first.mockResolvedValue(createBot({ debounceMs: 60000 }));

      // #when
      const result = await service.load();

      // #then
      expect(result.debounceMs).toBe(60000);
    });

    it("should_use_empty_string_for_null_discord_webhook", async () => {
      // #given
      mockDb.Bot.first.mockResolvedValue(createBot({ discordWebhookUrl: null as unknown as string }));

      // #when
      const result = await service.load();

      // #then
      expect(result.discordWebhookUrl).toBe("");
    });
  });

  describe("loadFromBot", () => {
    it("should_set_config_directly_without_db_call", () => {
      // #given
      const bot = createBot();

      // #when
      service.loadFromBot(bot, TEST_PRIVATE_KEY);

      // #then
      expect(mockDb.Bot.first).not.toHaveBeenCalled();
    });

    it("should_return_config_with_correct_shape", () => {
      // #given
      const bot = createBot();

      // #when
      const result = service.loadFromBot(bot, TEST_PRIVATE_KEY);

      // #then
      expect(result).toMatchObject({
        id: BOT_ID,
        name: "Test Bot",
        botWalletAddress: TEST_DERIVED_ADDRESS,
      });
    });

    it("should_use_empty_string_for_empty_private_key", () => {
      // #given
      const bot = createBot();

      // #when
      const result = service.loadFromBot(bot, "");

      // #then
      expect(result.botWalletAddress).toBe("");
    });
  });

  describe("get", () => {
    it("should_return_loaded_config", async () => {
      // #given
      mockDb.Bot.first.mockResolvedValue(createBot());
      await service.load();

      // #when
      const result = service.get();

      // #then
      expect(result.id).toBe(BOT_ID);
    });

    it("should_throw_error_when_config_not_loaded", () => {
      // #when / #then
      expect(() => service.get()).toThrow("Config not loaded. Call load() first.");
    });

    it("should_return_same_config_on_multiple_calls", async () => {
      // #given
      mockDb.Bot.first.mockResolvedValue(createBot());
      await service.load();

      // #when
      const result1 = service.get();
      const result2 = service.get();

      // #then
      expect(result1).toBe(result2);
    });

    it("should_not_include_plaintext_private_key_in_serialized_config", async () => {
      // #given
      mockDb.Bot.first.mockResolvedValue(createBot());
      await service.load();

      // #when
      const serialized = JSON.stringify(service.get());

      // #then
      expect(serialized).not.toContain(TEST_PRIVATE_KEY);
    });
  });

  describe("update", () => {
    it("should_update_config_in_database_and_reload", async () => {
      // #given
      const initial = createBot();
      const updated = createBot({ tradeMultiplier: 0.75, enableTrading: false });
      mockDb.Bot.first
        .mockResolvedValueOnce(initial)
        .mockResolvedValueOnce(updated);
      mockDb.Bot.updateFirst.mockResolvedValue(updated);
      await service.load();

      // #when
      const result = await service.update({ tradeMultiplier: 0.75, enableTrading: false });

      // #then
      expect(mockDb.Bot.where).toHaveBeenCalledWith({ id: BOT_ID });
      expect(mockDb.Bot.updateFirst).toHaveBeenCalledWith({ tradeMultiplier: 0.75, enableTrading: false });
      expect(result.tradeMultiplier).toBe(0.75);
      expect(result.enableTrading).toBe(false);
    });

    it("should_update_single_field", async () => {
      // #given
      const initial = createBot();
      const updated = createBot({ debounceMs: 3000 });
      mockDb.Bot.first
        .mockResolvedValueOnce(initial)
        .mockResolvedValueOnce(updated);
      mockDb.Bot.updateFirst.mockResolvedValue(updated);
      await service.load();

      // #when
      const result = await service.update({ debounceMs: 3000 });

      // #then
      expect(mockDb.Bot.where).toHaveBeenCalledWith({ id: BOT_ID });
      expect(mockDb.Bot.updateFirst).toHaveBeenCalledWith({ debounceMs: 3000 });
      expect(result.debounceMs).toBe(3000);
    });

    it("should_handle_empty_update_object", async () => {
      // #given
      const bot = createBot();
      mockDb.Bot.first
        .mockResolvedValueOnce(bot)
        .mockResolvedValueOnce(bot);
      mockDb.Bot.updateFirst.mockResolvedValue(bot);
      await service.load();

      // #when
      const result = await service.update({});

      // #then
      expect(mockDb.Bot.where).toHaveBeenCalledWith({ id: BOT_ID });
      expect(mockDb.Bot.updateFirst).toHaveBeenCalledWith({});
      expect(result).toBeDefined();
    });

    it("should_update_copy_wallet_address", async () => {
      // #given
      const initial = createBot();
      const updated = createBot({ copyWalletAddress: "0xnewcopy456" });
      mockDb.Bot.first
        .mockResolvedValueOnce(initial)
        .mockResolvedValueOnce(updated);
      mockDb.Bot.updateFirst.mockResolvedValue(updated);
      await service.load();

      // #when
      const result = await service.update({ copyWalletAddress: "0xnewcopy456" });

      // #then
      expect(result.copyWalletAddress).toBe("0xnewcopy456");
    });
  });

  describe("update of a deleted bot", () => {
    it("should_throw_when_no_row_was_updated", async () => {
      // #given
      mockDb.Bot.updateFirst.mockResolvedValue(null);

      // #when / #then
      await expect(service.update({ debounceMs: 1 })).rejects.toThrow(`Bot not found: ${BOT_ID}`);
    });
  });

  describe("reload", () => {
    it("should_reload_config_from_database", async () => {
      // #given
      const initial = createBot();
      const reloaded = createBot({ tradeMultiplier: 0.8 });
      mockDb.Bot.first
        .mockResolvedValueOnce(initial)
        .mockResolvedValueOnce(reloaded);
      await service.load();

      // #when
      const result = await service.reload();

      // #then
      expect(result.tradeMultiplier).toBe(0.8);
      expect(service.get().tradeMultiplier).toBe(0.8);
    });

    it("should_read_bot_again_when_reloading", async () => {
      // #given
      mockDb.Bot.first
        .mockResolvedValueOnce(createBot())
        .mockResolvedValueOnce(createBot());
      await service.load();

      // #when
      await service.reload();

      // #then
      expect(mockDb.Bot.first).toHaveBeenCalledTimes(2);
    });
  });

  describe("getBotWalletAddress", () => {
    it("should_return_wallet_address_from_loaded_config", async () => {
      // #given
      mockDb.Bot.first.mockResolvedValue(createBot());
      await service.load();

      // #when / #then
      expect(service.getBotWalletAddress()).toBe(TEST_DERIVED_ADDRESS);
    });
  });
});
