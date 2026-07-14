import { NextRequest, NextResponse } from "next/server";
import { getBotRuntimeFromParams } from "@/lib/api-helpers";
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

    const balance = await result.runtime.tradingService.getWalletBalance(
      config.copyWalletAddress
    );

    return NextResponse.json({
      balance,
      walletAddress: config.copyWalletAddress,
    });
  } catch (error) {
    return NextResponse.json(
      { error: ErrorHandler.safeMessage(error) },
      { status: 500 }
    );
  }
}
