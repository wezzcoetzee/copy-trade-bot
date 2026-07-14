export interface LogContext {
  component?: string;
  userId?: string;
  symbol?: string;
  [key: string]: unknown;
}

export interface Logger {
  info: (msg: string, ctx?: LogContext) => void;
  warn: (msg: string, ctx?: LogContext) => void;
  error: (msg: string, err?: unknown, ctx?: LogContext) => void;
  debug: (msg: string, ctx?: LogContext) => void;
}

type LogLevel = "debug" | "info" | "warn" | "error";

const LOG_LEVELS: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

const APP_NAME = "copy-trade-bot";

const SENSITIVE_KEYS = new Set([
  "privateKey",
  "secret",
  "password",
  "token",
  "apiKey",
  "authorization",
  "hlPrivateKey",
  "encryptedPrivateKey",
  "discordWebhookUrl",
  "webhookUrl",
]);

function isSensitiveKey(key: string): boolean {
  const lower = key.toLowerCase();
  return (
    SENSITIVE_KEYS.has(key) ||
    lower.includes("key") ||
    lower.includes("secret") ||
    lower.includes("token") ||
    lower.includes("webhook")
  );
}

let testBuffer: string[] | null = null;
let enableLogs = true;

export function setTestMode(enabled: boolean): void {
  testBuffer = enabled ? [] : null;
}

export function getTestBuffer(): string[] {
  return testBuffer ?? [];
}

export function setEnableLogs(enabled: boolean): void {
  enableLogs = enabled;
}

function getLogLevel(): LogLevel {
  const env = process.env.LOG_LEVEL?.toLowerCase();
  if (env && env in LOG_LEVELS) return env as LogLevel;
  return "info";
}

function shouldLog(level: LogLevel): boolean {
  return LOG_LEVELS[level] >= LOG_LEVELS[getLogLevel()];
}

function toError(err: unknown): Error {
  if (err instanceof Error) return err;
  if (typeof err === "string") return new Error(err);
  return new Error(String(err));
}

function redactSensitive(obj: Record<string, unknown>): Record<string, unknown> {
  const redacted: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (isSensitiveKey(key)) {
      redacted[key] = "[REDACTED]";
    } else if (value && typeof value === "object" && !Array.isArray(value)) {
      redacted[key] = redactSensitive(value as Record<string, unknown>);
    } else {
      redacted[key] = value;
    }
  }
  return redacted;
}

function formatLogEntry(
  level: LogLevel,
  msg: string,
  baseCtx: LogContext,
  callCtx?: LogContext,
  err?: unknown
): string {
  const merged = { ...baseCtx, ...callCtx };
  const { component, userId, symbol, ...rest } = merged;

  const timestamp = new Date().toISOString();
  const parts = [
    timestamp,
    `[${APP_NAME}]`,
    `[${level.toUpperCase()}]`,
  ];

  if (component) parts.push(`[${component}]`);
  if (userId) parts.push(`user=${userId}`);
  if (symbol) parts.push(`symbol=${symbol}`);

  parts.push(msg);

  const redactedRest = redactSensitive(rest);
  if (Object.keys(redactedRest).length > 0) {
    parts.push(JSON.stringify(redactedRest));
  }

  if (err) {
    const error = toError(err);
    parts.push(`error=${error.message}`);
    if (error.stack) parts.push(`\n${error.stack}`);
  }

  return parts.join(" ");
}

const CONSOLE_METHODS: Record<LogLevel, "log" | "warn" | "error" | "debug"> = {
  debug: "debug",
  info: "log",
  warn: "warn",
  error: "error",
};

function emit(level: LogLevel, formatted: string): void {
  if (testBuffer) {
    testBuffer.push(formatted);
    return;
  }
  if (!enableLogs) return;
  console[CONSOLE_METHODS[level]](formatted);
}

export function createLogger(ctx: LogContext = {}): Logger {
  function logAtLevel(level: LogLevel, msg: string, callCtx?: LogContext): void {
    if (!shouldLog(level)) return;
    emit(level, formatLogEntry(level, msg, ctx, callCtx));
  }

  function logError(msg: string, err?: unknown, callCtx?: LogContext): void {
    if (!shouldLog("error")) return;
    emit("error", formatLogEntry("error", msg, ctx, callCtx, err));
  }

  return {
    info: (msg, callCtx?) => logAtLevel("info", msg, callCtx),
    warn: (msg, callCtx?) => logAtLevel("warn", msg, callCtx),
    error: logError,
    debug: (msg, callCtx?) => logAtLevel("debug", msg, callCtx),
  };
}
