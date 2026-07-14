import { NextRequest, NextResponse } from "next/server";
import { getBotRuntimeFromParams, rateLimitedResponse } from "@/lib/api-helpers";
import { positionCloseLimiter } from "@/lib/rate-limiters";
import { clientIp } from "@/src/lib/rate-limiter";
import { ErrorHandler } from "@/src/common/error-handler";

type Params = { params: Promise<{ id: string }> };

export async function POST(
  request: NextRequest,
  { params }: Params
): Promise<NextResponse> {
  const limit = positionCloseLimiter.check(clientIp(request));
  if (!limit.allowed) return rateLimitedResponse(limit.retryAfterMs);

  try {
    const { id } = await params;
    const result = getBotRuntimeFromParams(id);
    if ("error" in result) return result.error;

    const { symbol } = await request.json();
    if (!symbol) {
      return NextResponse.json({ error: "Symbol is required" }, { status: 400 });
    }

    const walletAddress = result.runtime.configService.getBotWalletAddress();
    const positions = await result.runtime.tradingService.getUserPositions(walletAddress);
    const position = positions.find((p) => p.symbol === symbol);

    if (!position) {
      return NextResponse.json({ error: `No open position for ${symbol}` }, { status: 404 });
    }

    const closeResult = await result.runtime.positionClose.closeSinglePosition(position);
    return NextResponse.json(closeResult);
  } catch (error) {
    return NextResponse.json(
      { error: ErrorHandler.safeMessage(error) },
      { status: 500 }
    );
  }
}
