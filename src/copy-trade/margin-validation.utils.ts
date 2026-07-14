import Decimal from 'decimal.js';

export interface MarginValidationResult {
  isValid: boolean;
  marginRequired: number;
}

export function validateMargin(
  positionValue: number,
  maxLeverage: number,
  availableBalance: number,
): MarginValidationResult {
  const marginRequired = new Decimal(positionValue).div(maxLeverage);
  return {
    isValid: marginRequired.lte(availableBalance),
    marginRequired: marginRequired.toNumber(),
  };
}
