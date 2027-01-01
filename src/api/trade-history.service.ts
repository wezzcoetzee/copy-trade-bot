import type { Db, Trade } from "@/lib/db";
import { toRowWindow } from "@/lib/pagination";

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
  trades: Trade[];
  total?: number;
  page: number;
  limit: number;
}

export class TradeHistoryService {
  constructor(private readonly db: Db) {}

  validateDateRange(from: Date | undefined, to: Date | undefined): string | null {
    if (!from || !to) return null;
    if (to.getTime() - from.getTime() > MAX_DATE_RANGE_MS) {
      return "Date range too large";
    }
    return null;
  }

  async getTradeHistory(params: TradeHistoryParams): Promise<TradeHistoryResult> {
    const { botId, page, limit, includeTotal, symbol, side, action, from, to } = params;

    const window = toRowWindow(page, limit);

    let matching = this.db.orm.public.Trade.where({ botId });
    if (symbol) matching = matching.where({ symbol });
    if (side) matching = matching.where({ side });
    if (action) matching = matching.where({ action });
    if (from) matching = matching.where((trade) => trade.createdAt.gte(from));
    if (to) matching = matching.where((trade) => trade.createdAt.lte(to));

    const tradesPromise = matching
      .orderBy((trade) => trade.createdAt.desc())
      .offset(window.offset)
      .limit(window.limit)
      .all();

    if (!includeTotal) {
      const trades = await tradesPromise;
      return { trades, page, limit };
    }

    const [trades, { total }] = await Promise.all([
      tradesPromise,
      matching.aggregate((agg) => ({ total: agg.count() })),
    ]);

    return { trades, total, page, limit };
  }
}
