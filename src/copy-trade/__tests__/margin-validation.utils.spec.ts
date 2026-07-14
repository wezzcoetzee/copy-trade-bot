import { validateMargin } from '../margin-validation.utils';

describe('margin-validation.utils', () => {
  describe('validateMargin', () => {
    it('should return valid when margin is sufficient', () => {
      const result = validateMargin(1000, 10, 200);

      expect(result.isValid).toBe(true);
      expect(result.marginRequired).toBe(100);
    });

    it('should return invalid when margin is insufficient', () => {
      const result = validateMargin(1000, 10, 50);

      expect(result.isValid).toBe(false);
      expect(result.marginRequired).toBe(100);
    });

    it('should return valid when margin exactly matches available balance', () => {
      const result = validateMargin(1000, 10, 100);

      expect(result.isValid).toBe(true);
      expect(result.marginRequired).toBe(100);
    });

    it('should calculate margin correctly for different leverage values', () => {
      expect(validateMargin(1000, 20, 100).marginRequired).toBe(50);
      expect(validateMargin(1000, 5, 500).marginRequired).toBe(200);
      expect(validateMargin(1000, 1, 1000).marginRequired).toBe(1000);
    });

    it('should handle high leverage values', () => {
      const result = validateMargin(10000, 100, 100);

      expect(result.isValid).toBe(true);
      expect(result.marginRequired).toBe(100);
    });
  });
});
