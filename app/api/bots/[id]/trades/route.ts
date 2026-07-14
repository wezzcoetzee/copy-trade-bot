import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ErrorHandler } from "@/src/common/error-handler";
import { TradeHistoryService } from "@/src/api/trade-history.service";

type Params = { params: Promise<{ id: string }> };

const tradeHistoryService = new TradeHistoryService(prisma);

export async function GET(
  request: NextRequest,
  { params }: Params
): Promise<NextResponse> {
  try {
    const { id } = await params;
    const { searchParams } = new URL(request.url);

    const page = Math.max(1, Number(searchParams.get("page") ?? 1) || 1);
    const limit = Math.min(100, Math.max(1, Number(searchParams.get("limit") ?? 50) || 50));
    const symbol = searchParams.get("symbol") ?? undefined;
    const side = searchParams.get("side") ?? undefined;
    const action = searchParams.get("action") ?? undefined;
    const fromRaw = searchParams.get("from");
    const toRaw = searchParams.get("to");
    const includeTotal = searchParams.get("includeTotal") === "true";

    const from = fromRaw ? new Date(fromRaw) : undefined;
    const to = toRaw ? new Date(toRaw) : undefined;

    const rangeError = tradeHistoryService.validateDateRange(from, to);
    if (rangeError) {
      return NextResponse.json({ error: rangeError }, { status: 400 });
    }

    const result = await tradeHistoryService.getTradeHistory({
      botId: id,
      page,
      limit,
      includeTotal,
      symbol,
      side,
      action,
      from,
      to,
    });

    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: ErrorHandler.safeMessage(error) },
      { status: 500 }
    );
  }
}
