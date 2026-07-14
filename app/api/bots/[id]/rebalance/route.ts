import { NextRequest, NextResponse } from "next/server";
import { getBotRuntimeFromParams, rateLimitedResponse } from "@/lib/api-helpers";
import { rebalanceLimiter } from "@/lib/rate-limiters";
import { clientIp } from "@/src/lib/rate-limiter";
import { ErrorHandler } from "@/src/common/error-handler";

type Params = { params: Promise<{ id: string }> };

export async function POST(
  request: NextRequest,
  { params }: Params
): Promise<NextResponse> {
  const limit = rebalanceLimiter.check(clientIp(request));
  if (!limit.allowed) return rateLimitedResponse(limit.retryAfterMs);

  try {
    const { id } = await params;
    const result = getBotRuntimeFromParams(id);
    if ("error" in result) return result.error;

    const { searchParams } = new URL(request.url);
    const dryRun = searchParams.get("dryRun") === "true";

    const rebalanceResult = await result.runtime.positionRebalance.rebalancePositions(dryRun);
    return NextResponse.json(rebalanceResult);
  } catch (error) {
    return NextResponse.json(
      { error: ErrorHandler.safeMessage(error) },
      { status: 500 }
    );
  }
}
