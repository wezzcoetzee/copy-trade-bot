import { Fill } from '../trading/types';

export const AGGREGATED_FILL_EVENT = 'copy-trade.aggregated-fill';

export interface AggregatedFill extends Fill {
  originalSize: number;
  fillCount: number;
  wasMinimumAdjusted: boolean;
}

export interface TradeResult {
  symbol: string;
  side: 'long' | 'short';
  size: number;
  price: string;
  isOpen: boolean;
  pnl?: number;
}
