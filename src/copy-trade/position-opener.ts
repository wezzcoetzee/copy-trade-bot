import {
  calculateProportionalSize,
  type SizingContext,
} from "./trade-sizing.utils";
import { validateMargin } from "./margin-validation.utils";
import { isValidSize } from "./trade.constants";

export interface OpenPositionParams {
  positionValue: number;
  sizingContext: SizingContext;
  maxLeverage: number;
}

export type OpenPositionReady = {
  outcome: "ready";
  proportionalSize: number;
  proportionalValue: number;
  marginRequired: number;
};

export type OpenPositionSkipped = {
  outcome: "size_too_small";
  proportionalSize: number;
};

export type OpenPositionInsufficientMargin = {
  outcome: "insufficient_margin";
  proportionalSize: number;
  proportionalValue: number;
  marginRequired: number;
};

export type OpenPositionValidation =
  | OpenPositionReady
  | OpenPositionSkipped
  | OpenPositionInsufficientMargin;

export function validateOpenPosition(
  params: OpenPositionParams
): OpenPositionValidation {
  const { proportionalSize, proportionalValue } = calculateProportionalSize(
    params.positionValue,
    params.sizingContext
  );

  if (!isValidSize(proportionalSize)) {
    return { outcome: "size_too_small", proportionalSize };
  }

  const { isValid, marginRequired } = validateMargin(
    proportionalValue,
    params.maxLeverage,
    params.sizingContext.botBalance
  );

  if (!isValid) {
    return {
      outcome: "insufficient_margin",
      proportionalSize,
      proportionalValue,
      marginRequired,
    };
  }

  return { outcome: "ready", proportionalSize, proportionalValue, marginRequired };
}
