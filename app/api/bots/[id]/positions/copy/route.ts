import { NextRequest, NextResponse } from "next/server";
import { getBotRuntimeFromParams } from "@/lib/api-helpers";
import { calculatePositionsWithPnl } from "@/lib/pnl";
import { ErrorHandler } from "@/src/common/error-handler";

type Params = { params: Promise<{ id: string }> };

export async function GET(
  _request: NextRequest,
  { params }: Params
): Promise<NextResponse> {
  try {
    const { id } = await params;
    const result = getBotRuntimeFromParams(id);
    if ("error" in result) return result.error;

    const config = result.runtime.configService.get();
    if (!config.copyWalletAddress) {
      return NextResponse.json(
        { error: "Copy wallet address not configured" },
        { status: 400 }
      );
    }

    const positions = await result.runtime.tradingService.getUserPositions(config.copyWalletAddress);
    const midPrices = await result.runtime.tradingService.getAllMidPrices();

    return NextResponse.json(calculatePositionsWithPnl(positions, midPrices));
  } catch (error) {
    return NextResponse.json(
      { error: ErrorHandler.safeMessage(error) },
      { status: 500 }
    );
  }
}
