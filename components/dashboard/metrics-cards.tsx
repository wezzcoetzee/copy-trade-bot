"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDollar } from "@/lib/formatters";
import { getPnlClass } from "@/lib/badge-styles";

interface MetricsCardsProps {
  balance: number | null;
  currency: string;
  totalPnl: number;
  openPositionCount: number;
  todayTradeCount: number;
}

export function MetricsCards({
  balance,
  currency,
  totalPnl,
  openPositionCount,
  todayTradeCount,
}: MetricsCardsProps) {
  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Balance ({currency})
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-semibold font-mono tabular-nums tracking-tight">
            {balance !== null ? formatDollar(balance) : "N/A"}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Total PnL</CardTitle>
        </CardHeader>
        <CardContent>
          <div className={`text-2xl font-semibold font-mono tabular-nums tracking-tight ${getPnlClass(totalPnl)}`}>
            {formatDollar(totalPnl)}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Open Positions</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-semibold font-mono tabular-nums tracking-tight">{openPositionCount}</div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Today&apos;s Trades</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-semibold font-mono tabular-nums tracking-tight">{todayTradeCount}</div>
        </CardContent>
      </Card>
    </div>
  );
}
