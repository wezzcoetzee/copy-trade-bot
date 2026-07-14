"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { formatDollar, formatSize } from "@/lib/formatters";
import { getSideBadgeClass, getPnlClass } from "@/lib/badge-styles";

interface Position {
  symbol: string;
  side: "long" | "short";
  size: number;
  entryPrice: number;
  currentPrice: number;
  unrealizedPnl: number;
  leverage: number;
}

interface OpenPositionsCardProps {
  positions: Position[];
  onClosePosition: (symbol: string) => void;
  onCloseAll: () => void;
}

export function OpenPositionsCard({
  positions,
  onClosePosition,
  onCloseAll,
}: OpenPositionsCardProps) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle>Open Positions</CardTitle>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="outline" size="sm" className="text-destructive hover:bg-destructive/10" disabled={positions.length === 0}>
                Close All
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Close all positions?</AlertDialogTitle>
                <AlertDialogDescription>
                  This will close all {positions.length} open positions. This action cannot be undone.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={onCloseAll}>Close All</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </CardHeader>
      <CardContent>
        {positions.length === 0 ? (
          <p className="text-center text-muted-foreground py-8">No open positions — trades will appear here when the copied wallet opens positions</p>
        ) : (
          <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Symbol</TableHead>
                <TableHead>Side</TableHead>
                <TableHead>Size</TableHead>
                <TableHead className="hidden md:table-cell">Entry Price</TableHead>
                <TableHead className="hidden md:table-cell">Current Price</TableHead>
                <TableHead>PnL</TableHead>
                <TableHead className="hidden sm:table-cell">Lev</TableHead>
                <TableHead className="w-[60px]" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {positions.map((position) => (
                <TableRow key={position.symbol}>
                  <TableCell className="font-medium">{position.symbol}</TableCell>
                  <TableCell>
                    <Badge variant="default" className={getSideBadgeClass(position.side)}>
                      {position.side}
                    </Badge>
                  </TableCell>
                  <TableCell className="font-mono tabular-nums">{formatSize(position.size)}</TableCell>
                  <TableCell className="hidden md:table-cell font-mono tabular-nums">{formatDollar(position.entryPrice)}</TableCell>
                  <TableCell className="hidden md:table-cell font-mono tabular-nums">{formatDollar(position.currentPrice)}</TableCell>
                  <TableCell className={`font-mono tabular-nums ${getPnlClass(position.unrealizedPnl)}`}>
                    {formatDollar(position.unrealizedPnl)}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell font-mono tabular-nums">{position.leverage}x</TableCell>
                  <TableCell>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-destructive">
                          Close
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Close {position.symbol}?</AlertDialogTitle>
                          <AlertDialogDescription>
                            This will close your {position.side} position of {formatSize(position.size)} {position.symbol}.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction onClick={() => onClosePosition(position.symbol)}>
                            Close Position
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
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
