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

    const walletAddress = result.runtime.configService.getBotWalletAddress();
    if (!/^0x[a-fA-F0-9]{40}$/.test(walletAddress)) {
      return NextResponse.json({ error: "Invalid wallet address" }, { status: 400 });
    }

    const balance = await result.runtime.tradingService.getWalletBalance(
      walletAddress
    );

    return NextResponse.json({ balance, walletAddress });
  } catch (error) {
    return NextResponse.json(
      { error: ErrorHandler.safeMessage(error) },
      { status: 502 }
    );
  }
}
