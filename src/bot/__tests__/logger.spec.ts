import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  createLogger,
  setTestMode,
  getTestBuffer,
  setEnableLogs,
} from "../logger";

describe("logger", () => {
  beforeEach(() => {
    setTestMode(true);
    setEnableLogs(true);
  });

  afterEach(() => {
    setTestMode(false);
    vi.restoreAllMocks();
    delete process.env.LOG_LEVEL;
  });

  describe("log levels", () => {
    it("should_respect_LOG_LEVEL_environment_variable", () => {
      // #given
      process.env.LOG_LEVEL = "warn";
      const logger = createLogger({ component: "Test" });

      // #when
      logger.info("should not appear");
      logger.warn("should appear");

      // #then
      const buffer = getTestBuffer();
      expect(buffer).toHaveLength(1);
      expect(buffer[0]).toContain("[WARN]");
    });

    it("should_default_to_info_level", () => {
      // #given
      const logger = createLogger({ component: "Test" });

      // #when
      logger.debug("should not appear");
      logger.info("should appear");

      // #then
      const buffer = getTestBuffer();
      expect(buffer).toHaveLength(1);
      expect(buffer[0]).toContain("[INFO]");
    });

    it("should_log_debug_when_LOG_LEVEL_is_debug", () => {
      // #given
      process.env.LOG_LEVEL = "debug";
      const logger = createLogger({ component: "Test" });

      // #when
      logger.debug("debug message");

      // #then
      expect(getTestBuffer()).toHaveLength(1);
      expect(getTestBuffer()[0]).toContain("[DEBUG]");
    });
  });

  describe("ENABLE_LOGS", () => {
    it("should_suppress_output_when_disabled", () => {
      // #given
      setTestMode(false);
      setEnableLogs(false);
      const spy = vi.spyOn(console, "log").mockImplementation(() => {});
      const logger = createLogger({ component: "Test" });

      // #when
      logger.info("should not appear");

      // #then
      expect(spy).not.toHaveBeenCalled();
    });
  });

  describe("test mode buffering", () => {
    it("should_capture_logs_in_buffer", () => {
      // #given
      const logger = createLogger({ component: "Test" });

      // #when
      logger.info("message one");
      logger.warn("message two");

      // #then
      expect(getTestBuffer()).toHaveLength(2);
    });

    it("should_not_write_to_console_in_test_mode", () => {
      // #given
      const spy = vi.spyOn(console, "log").mockImplementation(() => {});
      const logger = createLogger({ component: "Test" });

      // #when
      logger.info("buffered");

      // #then
      expect(spy).not.toHaveBeenCalled();
    });
  });

  describe("console routing", () => {
    it("should_route_info_to_console_log", () => {
      // #given
      setTestMode(false);
      const spy = vi.spyOn(console, "log").mockImplementation(() => {});
      const logger = createLogger({ component: "Test" });

      // #when
      logger.info("message");

      // #then
      expect(spy).toHaveBeenCalledOnce();
    });

    it("should_route_warn_to_console_warn", () => {
      // #given
      setTestMode(false);
      const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
      const logger = createLogger({ component: "Test" });

      // #when
      logger.warn("message");

      // #then
      expect(spy).toHaveBeenCalledOnce();
    });

    it("should_route_error_to_console_error", () => {
      // #given
      setTestMode(false);
      const spy = vi.spyOn(console, "error").mockImplementation(() => {});
      const logger = createLogger({ component: "Test" });

      // #when
      logger.error("message");

      // #then
      expect(spy).toHaveBeenCalledOnce();
    });

    it("should_route_debug_to_console_debug", () => {
      // #given
      setTestMode(false);
      process.env.LOG_LEVEL = "debug";
      const spy = vi.spyOn(console, "debug").mockImplementation(() => {});
      const logger = createLogger({ component: "Test" });

      // #when
      logger.debug("message");

      // #then
      expect(spy).toHaveBeenCalledOnce();
    });
  });

  describe("formatting", () => {
    it("should_include_app_name_in_output", () => {
      // #given
      const logger = createLogger({ component: "Test" });

      // #when
      logger.info("hello");

      // #then
      expect(getTestBuffer()[0]).toContain("[copy-trade-bot]");
    });

    it("should_include_level_in_output", () => {
      // #given
      const logger = createLogger({ component: "Test" });

      // #when
      logger.warn("hello");

      // #then
      expect(getTestBuffer()[0]).toContain("[WARN]");
    });

    it("should_include_component_in_brackets", () => {
      // #given
      const logger = createLogger({ component: "MyService" });

      // #when
      logger.info("hello");

      // #then
      expect(getTestBuffer()[0]).toContain("[MyService]");
    });

    it("should_include_userId_in_output", () => {
      // #given
      const logger = createLogger({ component: "Test" });

      // #when
      logger.info("hello", { userId: "user123" });

      // #then
      expect(getTestBuffer()[0]).toContain("user=user123");
    });

    it("should_include_symbol_in_output", () => {
      // #given
      const logger = createLogger({ component: "Test" });

      // #when
      logger.info("hello", { symbol: "BTC" });

      // #then
      expect(getTestBuffer()[0]).toContain("symbol=BTC");
    });

    it("should_include_extra_context_as_json", () => {
      // #given
      const logger = createLogger({ component: "Test" });

      // #when
      logger.info("hello", { size: 1.5, side: "long" });

      // #then
      const output = getTestBuffer()[0];
      expect(output).toContain('"size":1.5');
      expect(output).toContain('"side":"long"');
    });

    it("should_include_error_message_and_stack", () => {
      // #given
      const logger = createLogger({ component: "Test" });
      const err = new Error("boom");

      // #when
      logger.error("failed", err);

      // #then
      const output = getTestBuffer()[0];
      expect(output).toContain("error=boom");
      expect(output).toContain("Error: boom");
    });
  });

  describe("sensitive data redaction", () => {
    it("should_redact_privateKey", () => {
      // #given
      const logger = createLogger({ component: "Test" });

      // #when
      logger.info("config", { privateKey: "0xdeadbeef" });

      // #then
      const output = getTestBuffer()[0];
      expect(output).toContain("[REDACTED]");
      expect(output).not.toContain("0xdeadbeef");
    });

    it("should_redact_nested_sensitive_keys", () => {
      // #given
      const logger = createLogger({ component: "Test" });

      // #when
      logger.info("config", { auth: { token: "secret123" } });

      // #then
      const output = getTestBuffer()[0];
      expect(output).toContain("[REDACTED]");
      expect(output).not.toContain("secret123");
    });
  });

  describe("createLogger context merging", () => {
    it("should_merge_base_context_with_call_context", () => {
      // #given
      const logger = createLogger({ component: "Trade", symbol: "ETH" });

      // #when
      logger.info("order", { size: 2 });

      // #then
      const output = getTestBuffer()[0];
      expect(output).toContain("[Trade]");
      expect(output).toContain("symbol=ETH");
      expect(output).toContain('"size":2');
    });

    it("should_allow_call_context_to_override_base", () => {
      // #given
      const logger = createLogger({ component: "Trade", symbol: "ETH" });

      // #when
      logger.info("order", { symbol: "BTC" });

      // #then
      expect(getTestBuffer()[0]).toContain("symbol=BTC");
    });
  });

  describe("unknown error handling", () => {
    it("should_handle_string_errors", () => {
      // #given
      const logger = createLogger({ component: "Test" });

      // #when
      logger.error("failed", "string error");

      // #then
      expect(getTestBuffer()[0]).toContain("error=string error");
    });

    it("should_handle_non_error_objects", () => {
      // #given
      const logger = createLogger({ component: "Test" });

      // #when
      logger.error("failed", 42);

      // #then
      expect(getTestBuffer()[0]).toContain("error=42");
    });

    it("should_handle_undefined_error", () => {
      // #given
      const logger = createLogger({ component: "Test" });

      // #when
      logger.error("failed", undefined);

      // #then
      const output = getTestBuffer()[0];
      expect(output).toContain("failed");
      expect(output).not.toContain("error=");
    });
  });

});
