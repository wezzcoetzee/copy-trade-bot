import {
  calculateNewPosition,
  isOpeningPosition,
  isClosingPosition,
  isFlippingPosition,
} from '../position.utils';
import { FLIP_RATIO_THRESHOLD } from '../trade.constants';
import type { Fill } from '../../trading/types';

describe('position.utils', () => {
  describe('calculateNewPosition', () => {
    it('should calculate new position for buy', () => {
      const fill: Fill = {
        symbol: 'BTC',
        price: 50000,
        size: 0.5,
        side: 'buy',
        startPosition: 1,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
      };

      expect(calculateNewPosition(fill)).toBe(1.5);
    });

    it('should calculate new position for sell', () => {
      const fill: Fill = {
        symbol: 'BTC',
        price: 50000,
        size: 0.5,
        side: 'sell',
        startPosition: 1,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
      };

      expect(calculateNewPosition(fill)).toBe(0.5);
    });

    it('should handle zero start position with buy', () => {
      const fill: Fill = {
        symbol: 'BTC',
        price: 50000,
        size: 0.5,
        side: 'buy',
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
      };

      expect(calculateNewPosition(fill)).toBe(0.5);
    });

    it('should handle negative positions (short) with buy to close', () => {
      const fill: Fill = {
        symbol: 'BTC',
        price: 50000,
        size: 0.5,
        side: 'buy',
        startPosition: -1,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
      };

      expect(calculateNewPosition(fill)).toBe(-0.5);
    });

    it('should handle negative positions (short) with sell to increase', () => {
      const fill: Fill = {
        symbol: 'BTC',
        price: 50000,
        size: 0.5,
        side: 'sell',
        startPosition: -1,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
      };

      expect(calculateNewPosition(fill)).toBe(-1.5);
    });

    it('should handle crossing zero from long to short', () => {
      const fill: Fill = {
        symbol: 'BTC',
        price: 50000,
        size: 1.5,
        side: 'sell',
        startPosition: 1,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
      };

      expect(calculateNewPosition(fill)).toBe(-0.5);
    });

    it('should handle crossing zero from short to long', () => {
      const fill: Fill = {
        symbol: 'BTC',
        price: 50000,
        size: 1.5,
        side: 'buy',
        startPosition: -1,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
      };

      expect(calculateNewPosition(fill)).toBe(0.5);
    });

    it('should handle very small position sizes', () => {
      const fill: Fill = {
        symbol: 'BTC',
        price: 50000,
        size: 0.0001,
        side: 'buy',
        startPosition: 0.0001,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
      };

      expect(calculateNewPosition(fill)).toBeCloseTo(0.0002, 10);
    });

    it('should handle very large position sizes', () => {
      const fill: Fill = {
        symbol: 'BTC',
        price: 50000,
        size: 1000,
        side: 'buy',
        startPosition: 5000,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
      };

      expect(calculateNewPosition(fill)).toBe(6000);
    });
  });

  describe('isOpeningPosition', () => {
    it('should return true when starting from zero', () => {
      const fill: Fill = {
        symbol: 'BTC',
        price: 50000,
        size: 0.5,
        side: 'buy',
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
      };

      expect(isOpeningPosition(fill)).toBe(true);
    });

    it('should return true when increasing long position', () => {
      const fill: Fill = {
        symbol: 'BTC',
        price: 50000,
        size: 0.5,
        side: 'buy',
        startPosition: 1,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
      };

      expect(isOpeningPosition(fill)).toBe(true);
    });

    it('should return true when increasing short position', () => {
      const fill: Fill = {
        symbol: 'BTC',
        price: 50000,
        size: 0.5,
        side: 'sell',
        startPosition: -1,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
      };

      expect(isOpeningPosition(fill)).toBe(true);
    });

    it('should return false when reducing long position', () => {
      const fill: Fill = {
        symbol: 'BTC',
        price: 50000,
        size: 0.5,
        side: 'sell',
        startPosition: 1,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
      };

      expect(isOpeningPosition(fill)).toBe(false);
    });

    it('should return false when reducing short position', () => {
      const fill: Fill = {
        symbol: 'BTC',
        price: 50000,
        size: 0.5,
        side: 'buy',
        startPosition: -1,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
      };

      expect(isOpeningPosition(fill)).toBe(false);
    });

    it('should handle edge case where sell exactly closes long position', () => {
      const fill: Fill = {
        symbol: 'BTC',
        price: 50000,
        size: 1,
        side: 'sell',
        startPosition: 1,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
      };

      expect(isOpeningPosition(fill)).toBe(false);
    });
  });

  describe('isClosingPosition', () => {
    it('should return false when starting from zero', () => {
      const fill: Fill = {
        symbol: 'BTC',
        price: 50000,
        size: 0.5,
        side: 'buy',
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
      };

      expect(isClosingPosition(fill)).toBe(false);
    });

    it('should return true when partially closing long position', () => {
      const fill: Fill = {
        symbol: 'BTC',
        price: 50000,
        size: 0.5,
        side: 'sell',
        startPosition: 1,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
      };

      expect(isClosingPosition(fill)).toBe(true);
    });

    it('should return true when partially closing short position', () => {
      const fill: Fill = {
        symbol: 'BTC',
        price: 50000,
        size: 0.5,
        side: 'buy',
        startPosition: -1,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
      };

      expect(isClosingPosition(fill)).toBe(true);
    });

    it('should return true when fully closing long position', () => {
      const fill: Fill = {
        symbol: 'BTC',
        price: 50000,
        size: 1,
        side: 'sell',
        startPosition: 1,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
      };

      expect(isClosingPosition(fill)).toBe(true);
    });

    it('should return true when fully closing short position', () => {
      const fill: Fill = {
        symbol: 'BTC',
        price: 50000,
        size: 1,
        side: 'buy',
        startPosition: -1,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
      };

      expect(isClosingPosition(fill)).toBe(true);
    });

    it('should return false when increasing position', () => {
      const fill: Fill = {
        symbol: 'BTC',
        price: 50000,
        size: 0.5,
        side: 'buy',
        startPosition: 1,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
      };

      expect(isClosingPosition(fill)).toBe(false);
    });

    it('should return true for flip scenario (position magnitude decreases)', () => {
      const fill: Fill = {
        symbol: 'BTC',
        price: 50000,
        size: 1.5,
        side: 'sell',
        startPosition: 1,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
      };

      expect(isClosingPosition(fill)).toBe(true);
    });
  });

  describe('isFlippingPosition', () => {
    it('should return false when starting from zero', () => {
      const fill: Fill = {
        symbol: 'BTC',
        price: 50000,
        size: 1,
        side: 'buy',
        startPosition: 0,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
      };

      expect(isFlippingPosition(fill)).toBe(false);
    });

    it('should return false when not crossing zero', () => {
      const fill: Fill = {
        symbol: 'BTC',
        price: 50000,
        size: 0.5,
        side: 'buy',
        startPosition: 1,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
      };

      expect(isFlippingPosition(fill)).toBe(false);
    });

    it('should return false when fill ratio below threshold', () => {
      const fill: Fill = {
        symbol: 'BTC',
        price: 50000,
        size: 0.9,
        side: 'sell',
        startPosition: 1,
        closedPnl: 0,
        timestamp: Date.now(),
        isSnapshot: false,
      };

      expect(isFlippingPosition(fill)).toBe(false);
    });

    it('should return false when closing 95% (does not cross zero)', () => {
      const fill: Fill = {
        symbol: 'BTC',
        price: 50000,
        size: 0.95,
        side: 'sell',
        startPosition: 1,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
      };

      expect(isFlippingPosition(fill)).toBe(false);
    });

    it('should return true when flipping long to short', () => {
      const fill: Fill = {
        symbol: 'BTC',
        price: 50000,
        size: 1.1,
        side: 'sell',
        startPosition: 1,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
      };

      expect(isFlippingPosition(fill)).toBe(true);
    });

    it('should return true when flipping short to long', () => {
      const fill: Fill = {
        symbol: 'BTC',
        price: 50000,
        size: 1.05,
        side: 'buy',
        startPosition: -1,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
      };

      expect(isFlippingPosition(fill)).toBe(true);
    });

    it('should return true when flipping with 100% fill and crossing to opposite side', () => {
      const fill: Fill = {
        symbol: 'BTC',
        price: 50000,
        size: 1.1,
        side: 'sell',
        startPosition: 1,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
      };

      expect(isFlippingPosition(fill)).toBe(true);
    });

    it('should return true when flipping with large overclosing', () => {
      const fill: Fill = {
        symbol: 'BTC',
        price: 50000,
        size: 2,
        side: 'sell',
        startPosition: 1,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
      };

      expect(isFlippingPosition(fill)).toBe(true);
    });

    it('should return false when closing exactly 100% (newPosition is 0)', () => {
      const fill: Fill = {
        symbol: 'BTC',
        price: 50000,
        size: 2,
        side: 'sell',
        startPosition: 2,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
      };

      expect(isFlippingPosition(fill)).toBe(false);
    });

    it('should handle edge case just below flip ratio threshold', () => {
      const startPosition = 2;
      const fill: Fill = {
        symbol: 'BTC',
        price: 50000,
        size: startPosition * (FLIP_RATIO_THRESHOLD - 0.01),
        side: 'sell',
        startPosition,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
      };

      expect(isFlippingPosition(fill)).toBe(false);
    });

    it('should return false when new position is exactly zero', () => {
      const fill: Fill = {
        symbol: 'BTC',
        price: 50000,
        size: 1,
        side: 'sell',
        startPosition: 1,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
      };

      expect(isFlippingPosition(fill)).toBe(false);
    });

    it('should handle negative start positions correctly for flip detection', () => {
      const fill: Fill = {
        symbol: 'BTC',
        price: 50000,
        size: 1.1,
        side: 'buy',
        startPosition: -1,
        closedPnl: 100,
        timestamp: Date.now(),
        isSnapshot: false,
      };

      expect(isFlippingPosition(fill)).toBe(true);
    });

    it('should handle very small positions flipping', () => {
      const fill: Fill = {
        symbol: 'BTC',
        price: 50000,
        size: 0.00011,
        side: 'sell',
        startPosition: 0.0001,
        closedPnl: 0.5,
        timestamp: Date.now(),
        isSnapshot: false,
      };

      expect(isFlippingPosition(fill)).toBe(true);
    });
  });
});
