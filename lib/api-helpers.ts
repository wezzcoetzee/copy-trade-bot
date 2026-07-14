import { NextResponse } from "next/server";
import { getBotManager } from "@/src/bot/bot-manager";
import type { BotRuntime } from "@/src/bot/bot-runtime";

export function rateLimitedResponse(retryAfterMs: number): NextResponse {
  const retryAfterSec = Math.ceil(retryAfterMs / 1000);
  return NextResponse.json(
    { error: "Too many requests" },
    { status: 429, headers: { "Retry-After": String(retryAfterSec) } }
  );
}

export function getBotRuntimeFromParams(
  id: string
): { runtime: BotRuntime } | { error: NextResponse } {
  const manager = getBotManager();
  const runtime = manager.getRuntime(id);
  if (!runtime) {
    return {
      error: NextResponse.json(
        { error: `Bot ${id} is not running` },
        { status: 404 }
      ),
    };
  }
  return { runtime };
}
