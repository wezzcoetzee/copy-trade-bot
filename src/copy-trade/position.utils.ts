import { type Fill } from '../trading/types';
import { FLIP_RATIO_THRESHOLD } from './trade.constants';

export function calculateNewPosition(fill: Fill): number {
  return fill.side === 'buy'
    ? fill.startPosition + fill.size
    : fill.startPosition - fill.size;
}

export function isOpeningPosition(fill: Fill): boolean {
  if (fill.startPosition === 0) return true;
  const newPosition = calculateNewPosition(fill);
  return Math.abs(newPosition) > Math.abs(fill.startPosition);
}

export function isClosingPosition(fill: Fill): boolean {
  if (fill.startPosition === 0) return false;
  const newPosition = calculateNewPosition(fill);
  return Math.abs(newPosition) < Math.abs(fill.startPosition);
}

export function isFlippingPosition(fill: Fill): boolean {
  if (fill.startPosition === 0) return false;

  const newPosition = calculateNewPosition(fill);
  const crossesZero =
    newPosition !== 0 && fill.startPosition > 0 !== newPosition > 0;
  if (!crossesZero) return false;

  const fillRatio = fill.size / Math.abs(fill.startPosition);
  return fillRatio >= FLIP_RATIO_THRESHOLD;
}
