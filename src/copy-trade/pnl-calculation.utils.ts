import Decimal from 'decimal.js';

export function calculatePnl(
  side: 'long' | 'short',
  entryPrice: number,
  exitPrice: number,
  size: number,
): number {
  const decEntry = new Decimal(entryPrice);
  const decExit = new Decimal(exitPrice);
  const decSize = new Decimal(size);

  const priceDiff = side === 'long'
    ? decExit.minus(decEntry)
    : decEntry.minus(decExit);

  return priceDiff.mul(decSize).toNumber();
}
