import { MIN_POSITION_SIZE, isValidSize } from '../trade.constants';

describe('trade.constants', () => {
  describe('isValidSize', () => {
    it('should return true for size equal to MIN_POSITION_SIZE', () => {
      expect(isValidSize(MIN_POSITION_SIZE)).toBe(true);
    });

    it('should return true for size greater than MIN_POSITION_SIZE', () => {
      expect(isValidSize(MIN_POSITION_SIZE * 10)).toBe(true);
      expect(isValidSize(1)).toBe(true);
      expect(isValidSize(0.001)).toBe(true);
    });

    it('should return false for size less than MIN_POSITION_SIZE', () => {
      expect(isValidSize(MIN_POSITION_SIZE / 2)).toBe(false);
      expect(isValidSize(0.00001)).toBe(false);
      expect(isValidSize(0)).toBe(false);
    });

    it('should return false for negative sizes', () => {
      expect(isValidSize(-1)).toBe(false);
      expect(isValidSize(-MIN_POSITION_SIZE)).toBe(false);
    });
  });
});
