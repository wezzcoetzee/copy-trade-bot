import {
  calculateProportionalSize,
  type SizingContext,
} from '../trade-sizing.utils';

describe('trade-sizing.utils', () => {
  describe('calculateProportionalSize', () => {
    it('should calculate proportional size based on balance ratio', () => {
      const context: SizingContext = {
        copyBalance: 10000,
        botBalance: 1000,
        price: 50000,
        multiplier: 1,
      };

      const result = calculateProportionalSize(5000, context);

      expect(result.proportionalValue).toBe(500);
      expect(result.proportionalSize).toBe(0.01);
    });

    it('should apply multiplier to size calculation', () => {
      const context: SizingContext = {
        copyBalance: 10000,
        botBalance: 1000,
        price: 50000,
        multiplier: 2,
      };

      const result = calculateProportionalSize(5000, context);

      expect(result.proportionalValue).toBe(500);
      expect(result.proportionalSize).toBe(0.02);
    });

    it('should handle equal balances', () => {
      const context: SizingContext = {
        copyBalance: 1000,
        botBalance: 1000,
        price: 100,
        multiplier: 1,
      };

      const result = calculateProportionalSize(100, context);

      expect(result.proportionalValue).toBe(100);
      expect(result.proportionalSize).toBe(1);
    });

    it('should handle bot balance larger than copy balance', () => {
      const context: SizingContext = {
        copyBalance: 1000,
        botBalance: 5000,
        price: 100,
        multiplier: 1,
      };

      const result = calculateProportionalSize(100, context);

      expect(result.proportionalValue).toBe(500);
      expect(result.proportionalSize).toBe(5);
    });

    it('should handle very small position values', () => {
      const context: SizingContext = {
        copyBalance: 100000,
        botBalance: 1000,
        price: 50000,
        multiplier: 1,
      };

      const result = calculateProportionalSize(10, context);

      expect(result.proportionalValue).toBeCloseTo(0.1, 10);
      expect(result.proportionalSize).toBeCloseTo(0.000002, 10);
    });
  });
});
