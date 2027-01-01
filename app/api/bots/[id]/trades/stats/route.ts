import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ErrorHandler } from "@/src/common/error-handler";

type Params = { params: Promise<{ id: string }> };

export async function GET(
  _request: NextRequest,
  { params }: Params
): Promise<NextResponse> {
  try {
    const { id } = await params;
    const todayMidnight = new Date();
    todayMidnight.setHours(0, 0, 0, 0);

    const [{ totalPnl }, { todayTradeCount }] = await Promise.all([
      db.orm.public.Trade.where({ botId: id, action: "close" }).aggregate((agg) => ({
        totalPnl: agg.sum("pnl"),
      })),
      db.orm.public.Trade.where({ botId: id })
        .where((trade) => trade.createdAt.gte(todayMidnight))
        .aggregate((agg) => ({ todayTradeCount: agg.count() })),
    ]);

    return NextResponse.json({
      totalPnl: totalPnl ?? 0,
      todayTradeCount,
    });
  } catch (error) {
    return NextResponse.json(
      { error: ErrorHandler.safeMessage(error) },
      { status: 500 }
    );
  }
}
