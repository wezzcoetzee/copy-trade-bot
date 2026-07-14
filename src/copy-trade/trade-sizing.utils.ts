import Decimal from 'decimal.js';

export interface SizingContext {
  copyBalance: number;
  botBalance: number;
  price: number;
  multiplier: number;
}

export interface ProportionalSizeResult {
  proportionalSize: number;
  proportionalValue: number;
}

export function calculateProportionalSize(
  positionValue: number,
  context: SizingContext,
): ProportionalSizeResult {
  if (context.copyBalance <= 0) {
    throw new Error('copyBalance must be positive');
  }

  if (context.botBalance <= 0) {
    throw new Error('botBalance must be positive');
  }

  if (!Number.isFinite(context.price) || context.price <= 0) {
    throw new Error('price must be finite and positive');
  }

  if (
    !Number.isFinite(context.multiplier) ||
    context.multiplier <= 0
  ) {
    throw new Error('multiplier must be positive and finite');
  }

  const decPositionValue = new Decimal(positionValue);
  const decCopyBalance = new Decimal(context.copyBalance);
  const decBotBalance = new Decimal(context.botBalance);
  const decPrice = new Decimal(context.price);
  const decMultiplier = new Decimal(context.multiplier);

  const ratio = decPositionValue.div(decCopyBalance);
  const proportionalValue = ratio.mul(decBotBalance);
  const proportionalSize = proportionalValue.div(decPrice).mul(decMultiplier);

  return {
    proportionalSize: proportionalSize.toNumber(),
    proportionalValue: proportionalValue.toNumber(),
  };
}
