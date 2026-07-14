import { calculatePnl } from '../pnl-calculation.utils';

describe('calculatePnl', () => {
  describe('long positions', () => {
    it('should return positive PnL when exit price is higher than entry', () => {
      // #given
      const side = 'long' as const;
      const entryPrice = 50000;
      const exitPrice = 51000;
      const size = 0.1;

      // #when
      const result = calculatePnl(side, entryPrice, exitPrice, size);

      // #then
      expect(result).toBe(100);
    });

    it('should return negative PnL when exit price is lower than entry', () => {
      // #given
      const side = 'long' as const;
      const entryPrice = 50000;
      const exitPrice = 49000;
      const size = 0.1;

      // #when
      const result = calculatePnl(side, entryPrice, exitPrice, size);

      // #then
      expect(result).toBe(-100);
    });

    it('should return zero PnL when exit equals entry', () => {
      // #given
      const side = 'long' as const;
      const entryPrice = 50000;
      const exitPrice = 50000;
      const size = 0.1;

      // #when
      const result = calculatePnl(side, entryPrice, exitPrice, size);

      // #then
      expect(result).toBe(0);
    });
  });

  describe('short positions', () => {
    it('should return positive PnL when exit price is lower than entry', () => {
      // #given
      const side = 'short' as const;
      const entryPrice = 50000;
      const exitPrice = 49000;
      const size = 0.1;

      // #when
      const result = calculatePnl(side, entryPrice, exitPrice, size);

      // #then
      expect(result).toBe(100);
    });

    it('should return negative PnL when exit price is higher than entry', () => {
      // #given
      const side = 'short' as const;
      const entryPrice = 50000;
      const exitPrice = 51000;
      const size = 0.1;

      // #when
      const result = calculatePnl(side, entryPrice, exitPrice, size);

      // #then
      expect(result).toBe(-100);
    });

    it('should return zero PnL when exit equals entry', () => {
      // #given
      const side = 'short' as const;
      const entryPrice = 50000;
      const exitPrice = 50000;
      const size = 0.1;

      // #when
      const result = calculatePnl(side, entryPrice, exitPrice, size);

      // #then
      expect(result).toBe(0);
    });
  });

  describe('edge cases', () => {
    it('should handle decimal precision correctly', () => {
      // #given
      const side = 'long' as const;
      const entryPrice = 2456.789;
      const exitPrice = 2500.123;
      const size = 0.5;

      // #when
      const result = calculatePnl(side, entryPrice, exitPrice, size);

      // #then
      expect(result).toBeCloseTo(21.667, 3);
    });

    it('should handle very small sizes', () => {
      // #given
      const side = 'long' as const;
      const entryPrice = 50000;
      const exitPrice = 51000;
      const size = 0.0001;

      // #when
      const result = calculatePnl(side, entryPrice, exitPrice, size);

      // #then
      expect(result).toBeCloseTo(0.1, 10);
    });

    it('should handle very large price movements', () => {
      // #given
      const side = 'long' as const;
      const entryPrice = 10000;
      const exitPrice = 100000;
      const size = 10;

      // #when
      const result = calculatePnl(side, entryPrice, exitPrice, size);

      // #then
      expect(result).toBe(900000);
    });

    it('should handle size of zero', () => {
      // #given
      const side = 'long' as const;
      const entryPrice = 50000;
      const exitPrice = 51000;
      const size = 0;

      // #when
      const result = calculatePnl(side, entryPrice, exitPrice, size);

      // #then
      expect(result).toBe(0);
    });
  });
});
