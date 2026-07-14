import { calculateProportionalSize } from '../trade-sizing.utils';
import { calculatePnl } from '../pnl-calculation.utils';
import { validateMargin } from '../margin-validation.utils';

describe('decimal precision', () => {
  describe('trade-sizing.utils', () => {
    it('should produce exact result for 0.1 + 0.2 style proportional calculation', () => {
      // #given
      // With native JS: (0.1 / 0.3) * 0.3 !== 0.1 due to floating point
      const context = {
        copyBalance: 0.3,
        botBalance: 0.3,
        price: 1,
        multiplier: 1,
      };

      // #when
      const result = calculateProportionalSize(0.1, context);

      // #then
      expect(result.proportionalValue).toBe(0.1);
      expect(result.proportionalSize).toBe(0.1);
    });

    it('should accumulate precision across multi-step proportional sizing', () => {
      // #given — simulate 10 steps of 0.1 position value each, then combine
      const context = {
        copyBalance: 10000,
        botBalance: 1000,
        price: 3,
        multiplier: 1,
      };

      // #when — 10 equal slices should sum to the same as one whole
      const single = calculateProportionalSize(1000, context);
      let accumulated = 0;
      for (let i = 0; i < 10; i++) {
        accumulated += calculateProportionalSize(100, context).proportionalSize;
      }

      // #then — accumulated 10 slices should equal single full calculation
      expect(accumulated).toBeCloseTo(single.proportionalSize, 10);
    });

    it('should not amplify floating-point drift through multi-step calculations', () => {
      // #given — a ratio and multiplication that would drift with native JS
      // copyBalance=3, botBalance=1, price=1, multiplier=1
      // positionValue=1 => ratio=1/3, proportionalValue=1/3, proportionalSize=1/3
      // With native JS, repeated operations on 1/3 accumulate error
      const context = {
        copyBalance: 3,
        botBalance: 1,
        price: 1,
        multiplier: 3,
      };

      // #when — ratio=1/3, proportionalValue=1/3, proportionalSize=(1/3)*3 = 1 exactly
      const result = calculateProportionalSize(1, context);

      // #then — Decimal keeps the result exact; native JS would drift from 1
      expect(result.proportionalSize).toBe(1);
    });
  });

  describe('pnl-calculation.utils', () => {
    it('should compute PnL without floating-point drift on small decimal prices', () => {
      // #given
      const entryPrice = 0.1;
      const exitPrice = 0.2;
      const size = 1000;

      // #when
      const result = calculatePnl('long', entryPrice, exitPrice, size);

      // #then — native JS: (0.2 - 0.1) * 1000 = 100.00000000000001
      expect(result).toBe(100);
    });

    it('should return exact zero PnL when prices are equal', () => {
      // #given
      const price = 1 / 3;

      // #when
      const result = calculatePnl('long', price, price, 3);

      // #then
      expect(result).toBe(0);
    });

    it('should handle multi-leg PnL accumulation without drift', () => {
      // #given — simulate three sequential trades with known result
      const size = 0.1;

      // #when
      const leg1 = calculatePnl('long', 50000, 50100, size);
      const leg2 = calculatePnl('long', 50100, 50200, size);
      const leg3 = calculatePnl('long', 50200, 50300, size);
      const total = leg1 + leg2 + leg3;

      // #then — 3 * 100 * 0.1 = 30
      expect(total).toBeCloseTo(30, 10);
    });
  });

  describe('margin-validation.utils', () => {
    it('should compute exact margin for non-terminating division', () => {
      // #given — positionValue / maxLeverage = 1000 / 3 which is non-terminating
      const positionValue = 1000;
      const maxLeverage = 3;
      const availableBalance = 334;

      // #when
      const result = validateMargin(positionValue, maxLeverage, availableBalance);

      // #then
      expect(result.marginRequired).toBeCloseTo(333.333333333, 6);
      expect(result.isValid).toBe(true);
    });

    it('should correctly determine validity at boundary', () => {
      // #given — margin required exactly equals available balance
      const positionValue = 1000;
      const maxLeverage = 10;
      const availableBalance = 100;

      // #when
      const result = validateMargin(positionValue, maxLeverage, availableBalance);

      // #then
      expect(result.isValid).toBe(true);
      expect(result.marginRequired).toBe(100);
    });
  });
});
