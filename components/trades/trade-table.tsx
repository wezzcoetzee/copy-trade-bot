import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { formatDollar, formatSize, formatDateTime } from "@/lib/formatters";
import { getSideBadgeClass, getActionBadgeClass, getPnlClass } from "@/lib/badge-styles";

export interface Trade {
  id: string;
  symbol: string;
  side: "long" | "short";
  action: "open" | "close";
  size: number;
  price: number;
  pnl?: number;
  botBalance: number;
  createdAt: string;
}

interface TradeTableProps {
  trades: Trade[];
}

export function TradeTable({ trades }: TradeTableProps) {
  if (trades.length === 0) {
    return (
      <p className="text-center text-muted-foreground py-8">No trades found — try adjusting your filters or wait for the bot to execute trades</p>
    );
  }

  return (
    <div className="overflow-x-auto">
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="hidden md:table-cell">Date/Time</TableHead>
          <TableHead>Symbol</TableHead>
          <TableHead>Side</TableHead>
          <TableHead className="hidden sm:table-cell">Action</TableHead>
          <TableHead>Size</TableHead>
          <TableHead>Price</TableHead>
          <TableHead>PnL</TableHead>
          <TableHead className="hidden lg:table-cell">Bot Balance</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {trades.map((trade) => (
          <TableRow key={trade.id}>
            <TableCell className="hidden md:table-cell">{formatDateTime(trade.createdAt)}</TableCell>
            <TableCell className="font-medium">{trade.symbol}</TableCell>
            <TableCell>
              <Badge variant="default" className={getSideBadgeClass(trade.side)}>
                {trade.side}
              </Badge>
            </TableCell>
            <TableCell className="hidden sm:table-cell">
              <Badge variant="default" className={getActionBadgeClass(trade.action)}>
                {trade.action}
              </Badge>
            </TableCell>
            <TableCell className="font-mono tabular-nums">{formatSize(trade.size)}</TableCell>
            <TableCell className="font-mono tabular-nums">{formatDollar(trade.price)}</TableCell>
            <TableCell className={`font-mono tabular-nums ${getPnlClass(trade.pnl)}`}>
              {trade.pnl !== undefined && trade.pnl !== null ? formatDollar(trade.pnl) : "-"}
            </TableCell>
            <TableCell className="hidden lg:table-cell font-mono tabular-nums">{formatDollar(trade.botBalance)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
    </div>
  );
}
