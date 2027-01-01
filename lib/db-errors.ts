const UNREACHABLE_CODES = new Set(["ECONNREFUSED", "ENOTFOUND"]);

export function isDatabaseUnreachable(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if ("code" in error && UNREACHABLE_CODES.has(String(error.code))) return true;
  return isDatabaseUnreachable(error.cause);
}
