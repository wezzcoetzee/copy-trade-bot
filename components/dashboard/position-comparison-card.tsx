"use client";

import { useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatSize } from "@/lib/formatters";
import { getSideBadgeClass } from "@/lib/badge-styles";

interface Position {
  symbol: string;
  side: "long" | "short";
  size: number;
}

interface PositionComparison {
  symbol: string;
  botSize: number;
  botSide: "long" | "short" | null;
  copySize: number;
  copySide: "long" | "short" | null;
  ratio: number;
  drift: number;
  sideMismatch: boolean;
}

interface PositionComparisonCardProps {
  positions: Position[];
  copyPositions: Position[];
  botBalance: number | null;
  copyBalance: number | null;
  multiplier: number;
  onRebalance: () => void;
}

const REBALANCE_THRESHOLD_PERCENT = 5;

function computeTargetSize(
  copySize: number,
  botBalance: number | null,
  copyBalance: number | null,
  multiplier: number
): number {
  if (!botBalance || !copyBalance || copyBalance <= 0) return 0;
  return copySize * (botBalance / copyBalance) * multiplier;
}

function computeDriftPercent(botSize: number, targetSize: number): number {
  if (botSize === 0) return targetSize > 0 ? 100 : 0;
  return ((targetSize - botSize) / botSize) * 100;
}

function buildComparison(
  positions: Position[],
  copyPositions: Position[],
  botBalance: number | null,
  copyBalance: number | null,
  multiplier: number
): PositionComparison[] {
  const comparisons: PositionComparison[] = positions.map((botPos) => {
    const copyPos = copyPositions.find((p) => p.symbol === botPos.symbol);
    const copySize = copyPos?.size || 0;
    const copySide = copyPos?.side || null;
    const sideMismatch = copySide !== null && copySide !== botPos.side;
    const targetSize = computeTargetSize(copySize, botBalance, copyBalance, multiplier);
    const ratio = copySize > 0 ? botPos.size / copySize : 0;
    const drift = sideMismatch ? 100 : computeDriftPercent(botPos.size, targetSize);
    return {
      symbol: botPos.symbol,
      botSize: botPos.size,
      botSide: botPos.side,
      copySize,
      copySide,
      ratio,
      drift,
      sideMismatch,
    };
  });

  copyPositions.forEach((copyPos) => {
    if (!positions.find((p) => p.symbol === copyPos.symbol)) {
      comparisons.push({
        symbol: copyPos.symbol,
        botSize: 0,
        botSide: null,
        copySize: copyPos.size,
        copySide: copyPos.side,
        ratio: 0,
        drift: 100,
        sideMismatch: false,
      });
    }
  });

  return comparisons;
}

export function PositionComparisonCard({
  positions,
  copyPositions,
  botBalance,
  copyBalance,
  multiplier,
  onRebalance,
}: PositionComparisonCardProps) {
  const comparisons = useMemo(
    () => buildComparison(positions, copyPositions, botBalance, copyBalance, multiplier),
    [positions, copyPositions, botBalance, copyBalance, multiplier]
  );

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle>Position Comparison</CardTitle>
          <Button size="sm" onClick={onRebalance} disabled={positions.length === 0}>
            Rebalance
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {comparisons.length === 0 ? (
          <p className="text-center text-muted-foreground py-8">No positions to compare — bot and copy wallet are both flat</p>
        ) : (
          <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Symbol</TableHead>
                <TableHead>Bot Size</TableHead>
                <TableHead className="hidden sm:table-cell">Bot Side</TableHead>
                <TableHead>Copy Size</TableHead>
                <TableHead className="hidden sm:table-cell">Copy Side</TableHead>
                <TableHead className="hidden md:table-cell">Ratio</TableHead>
                <TableHead>Drift</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {comparisons.map((row) => (
                <TableRow key={row.symbol}>
                  <TableCell className="font-medium">{row.symbol}</TableCell>
                  <TableCell className="font-mono tabular-nums">{formatSize(row.botSize)}</TableCell>
                  <TableCell className="hidden sm:table-cell">
                    {row.botSide && (
                      <Badge variant="default" className={getSideBadgeClass(row.botSide)}>
                        {row.botSide}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="font-mono tabular-nums">{formatSize(row.copySize)}</TableCell>
                  <TableCell className="hidden sm:table-cell">
                    {row.copySide && (
                      <Badge variant="default" className={getSideBadgeClass(row.copySide)}>
                        {row.copySide}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="hidden md:table-cell font-mono tabular-nums">{row.ratio.toFixed(2)}x</TableCell>
                  <TableCell className={`font-mono tabular-nums ${row.sideMismatch ? "text-destructive" : Math.abs(row.drift) > REBALANCE_THRESHOLD_PERCENT ? "text-warning" : ""}`}>
                    {row.sideMismatch ? "flip" : `${row.drift >= 0 ? "+" : ""}${row.drift.toFixed(1)}%`}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
