"use client";

import { useState } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { useMultiFetch } from "@/hooks/use-fetch";
import { useActiveBotApiPrefix, useActiveBot } from "@/hooks/use-active-bot";
import { MetricsCards } from "@/components/dashboard/metrics-cards";
import { OpenPositionsCard } from "@/components/dashboard/open-positions-card";
import { PositionComparisonCard } from "@/components/dashboard/position-comparison-card";
import { RebalanceDialog } from "@/components/dashboard/rebalance-dialog";

interface Position {
  symbol: string;
  side: "long" | "short";
  size: number;
  entryPrice: number;
  currentPrice: number;
  unrealizedPnl: number;
  leverage: number;
}

interface Balance {
  balance: number;
  currency: string;
}

interface TradeStats {
  totalPnl: number;
  todayTradeCount: number;
}

interface RebalancePreview {
  symbol: string;
  currentSize: number;
  targetSize: number;
  sizeDifference: number;
  action: string;
}

interface BotDetails {
  tradeMultiplier: number;
}

interface DashboardData {
  balance: Balance;
  copyBalance: Balance;
  positions: Position[];
  copyPositions: Position[];
  stats: TradeStats;
  bot: BotDetails;
}

export default function DashboardPage() {
  const [rebalancePreview, setRebalancePreview] = useState<RebalancePreview[] | null>(null);
  const [rebalanceDialogOpen, setRebalanceDialogOpen] = useState(false);
  const [rebalancing, setRebalancing] = useState(false);
  const apiPrefix = useActiveBotApiPrefix();
  const { activeBot } = useActiveBot();

  const { data, loading, refetch } = useMultiFetch<DashboardData>({
    fetchers: {
      balance: `${apiPrefix}/balance`,
      copyBalance: `${apiPrefix}/balance/copy`,
      positions: `${apiPrefix}/positions`,
      copyPositions: `${apiPrefix}/positions/copy`,
      stats: `${apiPrefix}/trades/stats`,
      bot: apiPrefix,
    },
    pollInterval: 10000,
    errorMessage: "Failed to fetch dashboard data",
  });

  const balance = data.balance ?? null;
  const copyBalance = data.copyBalance ?? null;
  const positions: Position[] = Array.isArray(data.positions) ? data.positions : [];
  const copyPositions: Position[] = Array.isArray(data.copyPositions) ? data.copyPositions : [];
  const totalPnl = data.stats?.totalPnl ?? 0;
  const todayTradeCount = data.stats?.todayTradeCount ?? 0;
  const tradeMultiplier = data.bot?.tradeMultiplier ?? 1;

  const handleClosePosition = async (symbol: string) => {
    try {
      const response = await fetch(`${apiPrefix}/positions/close`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symbol }),
      });
      if (response.ok) {
        toast.success(`Closed ${symbol} position`);
        refetch();
      } else {
        const err = await response.json();
        toast.error(err.error || `Failed to close ${symbol}`);
      }
    } catch {
      toast.error(`Failed to close ${symbol}`);
    }
  };

  const handleCloseAll = async () => {
    try {
      const response = await fetch(`${apiPrefix}/close-all`, { method: "POST" });
      if (response.ok) {
        toast.success("All positions closed successfully");
        refetch();
      } else {
        toast.error("Failed to close positions");
      }
    } catch {
      toast.error("Failed to close positions");
    }
  };

  const handleRebalancePreview = async () => {
    try {
      const response = await fetch(`${apiPrefix}/rebalance?dryRun=true`, { method: "POST" });
      if (response.ok) {
        const result = await response.json();
        setRebalancePreview(result.positions);
        setRebalanceDialogOpen(true);
      } else {
        toast.error("Failed to generate rebalance preview");
      }
    } catch {
      toast.error("Failed to preview rebalance");
    }
  };

  const handleRebalanceConfirm = async () => {
    setRebalancing(true);
    try {
      const response = await fetch(`${apiPrefix}/rebalance`, { method: "POST" });
      const result = await response.json();
      if (response.ok) {
        toast.success(`Rebalanced: ${result.summary.adjusted} adjusted, ${result.summary.opened} opened, ${result.summary.failed} failed`);
        setRebalanceDialogOpen(false);
        refetch();
      } else {
        toast.error(result.error ?? "Failed to rebalance positions");
      }
    } catch {
      toast.error("Failed to rebalance positions");
    } finally {
      setRebalancing(false);
    }
  };

  if (!activeBot) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3">
        <p className="text-sm text-muted-foreground">No bot selected</p>
        <a href="/bots/new" className="text-sm text-primary hover:underline">
          Create a bot to get started
        </a>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {[...Array(4)].map((_, i) => (
            <Card key={i}>
              <CardHeader>
                <Skeleton className="h-4 w-24" />
              </CardHeader>
              <CardContent>
                <Skeleton className="h-8 w-32" />
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">{activeBot.name}</h1>

      <MetricsCards
        balance={balance?.balance ?? null}
        currency={balance?.currency || "USDC"}
        totalPnl={totalPnl}
        openPositionCount={positions.length}
        todayTradeCount={todayTradeCount}
      />

      <OpenPositionsCard
        positions={positions}
        onClosePosition={handleClosePosition}
        onCloseAll={handleCloseAll}
      />

      <PositionComparisonCard
        positions={positions}
        copyPositions={copyPositions}
        botBalance={balance?.balance ?? null}
        copyBalance={copyBalance?.balance ?? null}
        multiplier={tradeMultiplier}
        onRebalance={handleRebalancePreview}
      />

      <RebalanceDialog
        open={rebalanceDialogOpen}
        onOpenChange={setRebalanceDialogOpen}
        preview={rebalancePreview}
        onConfirm={handleRebalanceConfirm}
        isLoading={rebalancing}
      />
    </div>
  );
}
