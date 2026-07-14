import type { Position } from "@/src/trading/types";

export interface PositionWithPnl {
  symbol: string;
  side: "long" | "short";
  size: number;
  entryPrice: number;
  currentPrice: number;
  unrealizedPnl: number;
  leverage: number;
}

export function calculatePositionsWithPnl(
  positions: Position[],
  midPrices: Record<string, string>
): PositionWithPnl[] {
  return positions.map((position) => {
    const midPrice = parseFloat(midPrices[position.symbol] || "0");
    let unrealizedPnl = 0;

    if (midPrice > 0) {
      unrealizedPnl =
        position.side === "long"
          ? (midPrice - position.entryPrice) * position.size
          : (position.entryPrice - midPrice) * position.size;
    }

    return {
      symbol: position.symbol,
      side: position.side,
      size: position.size,
      entryPrice: position.entryPrice,
      currentPrice: midPrice,
      unrealizedPnl,
      leverage: position.leverage,
    };
  });
}
