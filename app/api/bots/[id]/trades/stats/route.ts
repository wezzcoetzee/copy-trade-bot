import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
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

    const [pnlResult, todayTradeCount] = await Promise.all([
      prisma.trade.aggregate({
        _sum: { pnl: true },
        where: { botId: id, action: "close" },
      }),
      prisma.trade.count({
        where: { botId: id, createdAt: { gte: todayMidnight } },
      }),
    ]);

    return NextResponse.json({
      totalPnl: pnlResult._sum.pnl ?? 0,
      todayTradeCount,
    });
  } catch (error) {
    return NextResponse.json(
      { error: ErrorHandler.safeMessage(error) },
      { status: 500 }
    );
  }
}
