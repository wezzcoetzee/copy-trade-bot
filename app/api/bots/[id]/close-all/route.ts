import { NextRequest, NextResponse } from "next/server";
import { getBotRuntimeFromParams, rateLimitedResponse } from "@/lib/api-helpers";
import { closeAllLimiter } from "@/lib/rate-limiters";
import { clientIp } from "@/src/lib/rate-limiter";
import { ErrorHandler } from "@/src/common/error-handler";

type Params = { params: Promise<{ id: string }> };

export async function POST(
  request: NextRequest,
  { params }: Params
): Promise<NextResponse> {
  const limit = closeAllLimiter.check(clientIp(request));
  if (!limit.allowed) return rateLimitedResponse(limit.retryAfterMs);

  try {
    const { id } = await params;
    const result = getBotRuntimeFromParams(id);
    if ("error" in result) return result.error;

    const closeResult = await result.runtime.positionClose.closeAllPositions();
    return NextResponse.json(closeResult);
  } catch (error) {
    return NextResponse.json(
      { error: ErrorHandler.safeMessage(error) },
      { status: 500 }
    );
  }
}
