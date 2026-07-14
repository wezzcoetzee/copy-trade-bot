export interface Position {
  symbol: string;
  size: number;
  side: 'long' | 'short';
  entryPrice: number;
  positionValue: number;
  leverage: number;
  maxLeverage: number;
}

export interface Fill {
  symbol: string;
  price: number;
  size: number;
  side: 'buy' | 'sell';
  startPosition: number;
  closedPnl: number;
  timestamp: number;
  isSnapshot: boolean;
}

export interface OrderResult {
  orderId: string;
  price: number;
}
