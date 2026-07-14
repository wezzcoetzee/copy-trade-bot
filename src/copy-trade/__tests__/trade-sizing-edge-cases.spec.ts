import {
  calculateProportionalSize,
  type SizingContext,
} from '../trade-sizing.utils';

describe('trade-sizing.utils edge cases', () => {
  describe('calculateProportionalSize validation guards', () => {
    it('should throw when copy balance is zero', () => {
      const context: SizingContext = {
        copyBalance: 0,
        botBalance: 1000,
        price: 50000,
        multiplier: 1,
      };

      expect(() => calculateProportionalSize(5000, context)).toThrow('copyBalance must be positive');
    });

    it('should throw when copy balance is negative', () => {
      const context: SizingContext = {
        copyBalance: -1000,
        botBalance: 1000,
        price: 50000,
        multiplier: 1,
      };

      expect(() => calculateProportionalSize(5000, context)).toThrow('copyBalance must be positive');
    });

    it('should throw when price is zero', () => {
      const context: SizingContext = {
        copyBalance: 10000,
        botBalance: 1000,
        price: 0,
        multiplier: 1,
      };

      expect(() => calculateProportionalSize(5000, context)).toThrow('price must be finite and positive');
    });

    it('should throw when price is negative', () => {
      const context: SizingContext = {
        copyBalance: 10000,
        botBalance: 1000,
        price: -100,
        multiplier: 1,
      };

      expect(() => calculateProportionalSize(5000, context)).toThrow('price must be finite and positive');
    });

    it('should throw when price is NaN', () => {
      const context: SizingContext = {
        copyBalance: 10000,
        botBalance: 1000,
        price: NaN,
        multiplier: 1,
      };

      expect(() => calculateProportionalSize(5000, context)).toThrow('price must be finite and positive');
    });

    it('should throw when price is Infinity', () => {
      const context: SizingContext = {
        copyBalance: 10000,
        botBalance: 1000,
        price: Infinity,
        multiplier: 1,
      };

      expect(() => calculateProportionalSize(5000, context)).toThrow('price must be finite and positive');
    });

    it('should throw when bot balance is zero or negative', () => {
      const context: SizingContext = {
        copyBalance: 10000,
        botBalance: 0,
        price: 50000,
        multiplier: 1,
      };

      expect(() => calculateProportionalSize(5000, context)).toThrow('botBalance must be positive');
    });

    it('should throw when multiplier is not finite', () => {
      const context: SizingContext = {
        copyBalance: 10000,
        botBalance: 1000,
        price: 50000,
        multiplier: Infinity,
      };

      expect(() => calculateProportionalSize(5000, context)).toThrow('multiplier must be positive and finite');
    });

    it('should throw when multiplier is zero', () => {
      const context: SizingContext = {
        copyBalance: 10000,
        botBalance: 1000,
        price: 50000,
        multiplier: 0,
      };

      expect(() => calculateProportionalSize(5000, context)).toThrow('multiplier must be positive and finite');
    });

    it('should throw when multiplier is negative', () => {
      const context: SizingContext = {
        copyBalance: 10000,
        botBalance: 1000,
        price: 50000,
        multiplier: -1,
      };

      expect(() => calculateProportionalSize(5000, context)).toThrow('multiplier must be positive and finite');
    });
  });

  describe('calculateProportionalSize edge cases', () => {
    it('should handle zero bot balance gracefully', () => {
      const context: SizingContext = {
        copyBalance: 10000,
        botBalance: 0,
        price: 50000,
        multiplier: 1,
      };

      expect(() => calculateProportionalSize(5000, context)).toThrow();
    });


    it('should handle very large multiplier', () => {
      const context: SizingContext = {
        copyBalance: 10000,
        botBalance: 1000,
        price: 50000,
        multiplier: 100,
      };

      const result = calculateProportionalSize(5000, context);

      expect(result.proportionalValue).toBe(500);
      expect(result.proportionalSize).toBe(1);
    });

    it('should handle extremely small position values', () => {
      const context: SizingContext = {
        copyBalance: 1000000,
        botBalance: 1000,
        price: 50000,
        multiplier: 1,
      };

      const result = calculateProportionalSize(0.01, context);

      expect(result.proportionalValue).toBeCloseTo(0.00001, 10);
      expect(result.proportionalSize).toBeCloseTo(0.0000000002, 15);
    });

    it('should handle extremely large position values', () => {
      const context: SizingContext = {
        copyBalance: 1000,
        botBalance: 1000000,
        price: 50000,
        multiplier: 1,
      };

      const result = calculateProportionalSize(1000000000, context);

      expect(result.proportionalValue).toBe(1000000000000);
      expect(result.proportionalSize).toBe(20000000);
    });

    it('should handle fractional multiplier', () => {
      const context: SizingContext = {
        copyBalance: 10000,
        botBalance: 1000,
        price: 50000,
        multiplier: 0.5,
      };

      const result = calculateProportionalSize(5000, context);

      expect(result.proportionalValue).toBe(500);
      expect(result.proportionalSize).toBe(0.005);
    });

    it('should handle multiplier of 10x', () => {
      const context: SizingContext = {
        copyBalance: 10000,
        botBalance: 1000,
        price: 50000,
        multiplier: 10,
      };

      const result = calculateProportionalSize(5000, context);

      expect(result.proportionalValue).toBe(500);
      expect(result.proportionalSize).toBe(0.1);
    });

    it('should maintain precision with very precise prices', () => {
      const context: SizingContext = {
        copyBalance: 10000,
        botBalance: 1000,
        price: 50000.123456789,
        multiplier: 1,
      };

      const result = calculateProportionalSize(5000, context);

      expect(result.proportionalValue).toBe(500);
      expect(result.proportionalSize).toBeCloseTo(0.01, 4);
    });

    it('should handle balance ratio of exactly 1:1', () => {
      const context: SizingContext = {
        copyBalance: 5000,
        botBalance: 5000,
        price: 1000,
        multiplier: 1,
      };

      const result = calculateProportionalSize(1000, context);

      expect(result.proportionalValue).toBe(1000);
      expect(result.proportionalSize).toBe(1);
    });

    it('should handle balance ratio of 10:1 (bot has 10x more)', () => {
      const context: SizingContext = {
        copyBalance: 1000,
        botBalance: 10000,
        price: 1000,
        multiplier: 1,
      };

      const result = calculateProportionalSize(100, context);

      expect(result.proportionalValue).toBe(1000);
      expect(result.proportionalSize).toBe(1);
    });

    it('should handle balance ratio of 1:10 (bot has 10x less)', () => {
      const context: SizingContext = {
        copyBalance: 10000,
        botBalance: 1000,
        price: 1000,
        multiplier: 1,
      };

      const result = calculateProportionalSize(1000, context);

      expect(result.proportionalValue).toBe(100);
      expect(result.proportionalSize).toBe(0.1);
    });

    it('should handle very high leverage scenario (small value, large size)', () => {
      const context: SizingContext = {
        copyBalance: 100000,
        botBalance: 10000,
        price: 50000,
        multiplier: 1,
      };

      const result = calculateProportionalSize(500000, context);

      expect(result.proportionalValue).toBe(50000);
      expect(result.proportionalSize).toBe(1);
    });

    it('should handle position value equal to copy balance', () => {
      const context: SizingContext = {
        copyBalance: 10000,
        botBalance: 1000,
        price: 50000,
        multiplier: 1,
      };

      const result = calculateProportionalSize(10000, context);

      expect(result.proportionalValue).toBe(1000);
      expect(result.proportionalSize).toBe(0.02);
    });

    it('should handle position value exceeding copy balance', () => {
      const context: SizingContext = {
        copyBalance: 10000,
        botBalance: 1000,
        price: 50000,
        multiplier: 1,
      };

      const result = calculateProportionalSize(50000, context);

      expect(result.proportionalValue).toBe(5000);
      expect(result.proportionalSize).toBe(0.1);
    });

    it('should correctly apply multiplier after ratio calculation', () => {
      const context: SizingContext = {
        copyBalance: 10000,
        botBalance: 5000,
        price: 1000,
        multiplier: 2,
      };

      const result = calculateProportionalSize(2000, context);

      expect(result.proportionalValue).toBe(1000);
      expect(result.proportionalSize).toBe(2);
    });

    it('should handle negative position values', () => {
      const context: SizingContext = {
        copyBalance: 10000,
        botBalance: 1000,
        price: 50000,
        multiplier: 1,
      };

      const result = calculateProportionalSize(-5000, context);

      expect(result.proportionalValue).toBe(-500);
      expect(result.proportionalSize).toBe(-0.01);
    });
  });

  describe('realistic trading scenarios', () => {
    it('should handle whale copying with 100x smaller bot balance', () => {
      const context: SizingContext = {
        copyBalance: 1000000,
        botBalance: 10000,
        price: 50000,
        multiplier: 1,
      };

      const result = calculateProportionalSize(100000, context);

      expect(result.proportionalValue).toBe(1000);
      expect(result.proportionalSize).toBe(0.02);
    });

    it('should handle aggressive 5x multiplier on small account', () => {
      const context: SizingContext = {
        copyBalance: 50000,
        botBalance: 1000,
        price: 40000,
        multiplier: 5,
      };

      const result = calculateProportionalSize(10000, context);

      expect(result.proportionalValue).toBe(200);
      expect(result.proportionalSize).toBe(0.025);
    });

    it('should handle conservative 0.5x multiplier', () => {
      const context: SizingContext = {
        copyBalance: 10000,
        botBalance: 10000,
        price: 50000,
        multiplier: 0.5,
      };

      const result = calculateProportionalSize(5000, context);

      expect(result.proportionalValue).toBe(5000);
      expect(result.proportionalSize).toBe(0.05);
    });

    it('should handle altcoin with very low price', () => {
      const context: SizingContext = {
        copyBalance: 10000,
        botBalance: 1000,
        price: 0.001,
        multiplier: 1,
      };

      const result = calculateProportionalSize(1000, context);

      expect(result.proportionalValue).toBe(100);
      expect(result.proportionalSize).toBe(100000);
    });

    it('should handle expensive asset like BTC at 100k', () => {
      const context: SizingContext = {
        copyBalance: 100000,
        botBalance: 10000,
        price: 100000,
        multiplier: 1,
      };

      const result = calculateProportionalSize(50000, context);

      expect(result.proportionalValue).toBe(5000);
      expect(result.proportionalSize).toBe(0.05);
    });
  });
});
