export const MIN_POSITION_SIZE = 0.0001;
export const MIN_ORDER_VALUE_USD = 10;
export const DEFAULT_DEBOUNCE_MS = 5000;
export const REBALANCE_THRESHOLD_PERCENT = 5;
export const MAX_FILLS_FOR_FLIP = 20;
export const FLIP_RATIO_THRESHOLD = 0.95;

export function isValidSize(size: number): boolean {
  return size >= MIN_POSITION_SIZE;
}
