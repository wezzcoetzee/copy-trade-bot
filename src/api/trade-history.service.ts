import type { PrismaClient, Prisma } from "@/generated/prisma/client";

export const MAX_DATE_RANGE_MS = 90 * 24 * 60 * 60 * 1000;

export interface TradeHistoryParams {
  botId: string;
  page: number;
  limit: number;
  includeTotal: boolean;
  symbol?: string;
  side?: string;
  action?: string;
  from?: Date;
  to?: Date;
}

export interface TradeHistoryResult {
  trades: Awaited<ReturnType<PrismaClient["trade"]["findMany"]>>;
  total?: number;
  page: number;
  limit: number;
}

export class TradeHistoryService {
  constructor(private readonly prisma: PrismaClient) {}

  validateDateRange(from: Date | undefined, to: Date | undefined): string | null {
    if (!from || !to) return null;
    if (to.getTime() - from.getTime() > MAX_DATE_RANGE_MS) {
      return "Date range too large";
    }
    return null;
  }

  async getTradeHistory(params: TradeHistoryParams): Promise<TradeHistoryResult> {
    const { botId, page, limit, includeTotal, symbol, side, action, from, to } = params;

    const where: Prisma.TradeWhereInput = { botId };
    if (symbol) where.symbol = symbol;
    if (side) where.side = side;
    if (action) where.action = action;
    if (from || to) {
      const createdAt: Prisma.DateTimeFilter = {};
      if (from) createdAt.gte = from;
      if (to) createdAt.lte = to;
      where.createdAt = createdAt;
    }

    const findManyPromise = this.prisma.trade.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    });

    if (!includeTotal) {
      const trades = await findManyPromise;
      return { trades, page, limit };
    }

    const [trades, total] = await Promise.all([
      findManyPromise,
      this.prisma.trade.count({ where }),
    ]);

    return { trades, total, page, limit };
  }
}
