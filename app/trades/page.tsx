"use client";

import { useCallback, useMemo, useState } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { usePagination } from "@/hooks/use-pagination";
import { useActiveBotApiPrefix } from "@/hooks/use-active-bot";
import { usePolledRequest } from "@/hooks/use-fetch";
import { TablePagination } from "@/components/table-pagination";
import { PnlChart } from "@/components/trades/pnl-chart";
import { TradeFilters } from "@/components/trades/trade-filters";
import { TradeTable, type Trade } from "@/components/trades/trade-table";

const ITEMS_PER_PAGE = 20;

export default function TradesPage() {
  const [trades, setTrades] = useState<Trade[]>([]);
  const [loading, setLoading] = useState(true);
  const [symbolFilter, setSymbolFilter] = useState("");
  const [sideFilter, setSideFilter] = useState("all");
  const [actionFilter, setActionFilter] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const apiPrefix = useActiveBotApiPrefix();

  const requestTrades = useCallback(async (): Promise<Trade[] | null> => {
    try {
      const params = new URLSearchParams();
      if (symbolFilter) params.append("symbol", symbolFilter);
      if (sideFilter !== "all") params.append("side", sideFilter);
      if (actionFilter !== "all") params.append("action", actionFilter);
      if (fromDate) params.append("from", new Date(fromDate).toISOString());
      if (toDate) params.append("to", new Date(toDate + "T23:59:59").toISOString());

      const response = await fetch(`${apiPrefix}/trades?${params}`);
      if (response.ok) {
        const data = await response.json();
        return Array.isArray(data) ? data : data.trades || [];
      }
    } catch (error) {
      console.error("Failed to fetch trades:", error);
      toast.error("Failed to fetch trades");
    }
    return null;
  }, [symbolFilter, sideFilter, actionFilter, fromDate, toDate, apiPrefix]);

  const applyTrades = useCallback((data: Trade[] | null) => {
    if (data) setTrades(data);
    setLoading(false);
  }, []);

  usePolledRequest(requestTrades, applyTrades);

  const chartData = useMemo(() => {
    const pnlBySymbol = trades.reduce((acc, trade) => {
      if (trade.pnl !== undefined && trade.pnl !== null) {
        acc[trade.symbol] = (acc[trade.symbol] || 0) + trade.pnl;
      }
      return acc;
    }, {} as Record<string, number>);

    return Object.entries(pnlBySymbol).map(([symbol, pnl]) => ({
      symbol,
      pnl,
      fill: pnl >= 0 ? "var(--color-chart-1)" : "var(--color-chart-5)",
    }));
  }, [trades]);

  const {
    currentPage,
    totalPages,
    paginatedItems: paginatedTrades,
    setCurrentPage,
    goToPrevious,
    goToNext,
    isFirstPage,
    isLastPage,
  } = usePagination(trades, { itemsPerPage: ITEMS_PER_PAGE });

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-12 w-48" />
        <Card>
          <CardContent className="pt-6">
            <Skeleton className="h-96 w-full" />
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Trade History</h1>

      <PnlChart data={chartData} />

      <Card>
        <CardHeader>
          <TradeFilters
            symbolFilter={symbolFilter}
            onSymbolChange={setSymbolFilter}
            fromDate={fromDate}
            onFromDateChange={setFromDate}
            toDate={toDate}
            onToDateChange={setToDate}
            sideFilter={sideFilter}
            onSideChange={setSideFilter}
            actionFilter={actionFilter}
            onActionChange={setActionFilter}
          />
        </CardHeader>
        <CardContent>
          <TradeTable trades={paginatedTrades} />
          {totalPages > 1 && (
            <div className="mt-4">
              <TablePagination
                currentPage={currentPage}
                totalPages={totalPages}
                onPageChange={setCurrentPage}
                onPrevious={goToPrevious}
                onNext={goToNext}
                isFirstPage={isFirstPage}
                isLastPage={isLastPage}
              />
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
