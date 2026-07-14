import { NextRequest, NextResponse } from "next/server";
import { getBotManager } from "@/src/bot/bot-manager";
import { rateLimitedResponse } from "@/lib/api-helpers";
import { stopLimiter } from "@/lib/rate-limiters";
import { clientIp } from "@/src/lib/rate-limiter";
import { ErrorHandler } from "@/src/common/error-handler";

type Params = { params: Promise<{ id: string }> };

export async function POST(
  request: NextRequest,
  { params }: Params
): Promise<NextResponse> {
  const limit = stopLimiter.check(clientIp(request));
  if (!limit.allowed) return rateLimitedResponse(limit.retryAfterMs);

  try {
    const { id } = await params;
    await getBotManager().stopBot(id);
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: ErrorHandler.safeMessage(error) },
      { status: 500 }
    );
  }
}
