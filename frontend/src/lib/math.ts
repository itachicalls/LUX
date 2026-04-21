export interface SlippageResult {
  outputAmount: number;
  priceImpact: number;
  effectivePrice: number;
}

export function calculateSlippage(
  inputAmount: number,
  inputReserve: number,
  outputReserve: number,
  feeBps: number = 30
): SlippageResult {
  const feeMultiplier = 1 - feeBps / 10000;
  const inputWithFee = inputAmount * feeMultiplier;
  const numerator = inputWithFee * outputReserve;
  const denominator = inputReserve + inputWithFee;
  const outputAmount = numerator / denominator;
  const spotPrice = outputReserve / inputReserve;
  const effectivePrice = inputAmount / outputAmount;
  const priceImpact = Math.abs(effectivePrice - spotPrice) / spotPrice;
  return { outputAmount, priceImpact, effectivePrice };
}

export function calculateLiquidationPrice(
  entryPrice: number,
  leverage: number,
  side: 'long' | 'short',
  maintenanceRate: number = 0.05
): number {
  const maintenanceMarginFraction = maintenanceRate;
  if (side === 'long') {
    return entryPrice * (1 - (1 / leverage) + maintenanceMarginFraction);
  }
  return entryPrice * (1 + (1 / leverage) - maintenanceMarginFraction);
}

export interface PnLResult {
  pnl: number;
  pnlPercent: number;
  roe: number;
}

export function calculatePnL(
  entryPrice: number,
  currentPrice: number,
  size: number,
  side: 'long' | 'short',
  leverage: number
): PnLResult {
  const direction = side === 'long' ? 1 : -1;
  const priceDiff = (currentPrice - entryPrice) * direction;
  const pnl = priceDiff * size;
  const notionalValue = entryPrice * size;
  const pnlPercent = notionalValue > 0 ? (pnl / notionalValue) * 100 : 0;
  const margin = notionalValue / leverage;
  const roe = margin > 0 ? (pnl / margin) * 100 : 0;
  return { pnl, pnlPercent, roe };
}

export function calculateMarginRequired(
  size: number,
  price: number,
  leverage: number
): number {
  return (size * price) / leverage;
}

export function estimateFundingPayment(
  positionSize: number,
  fundingRate: number
): number {
  return positionSize * fundingRate;
}

export function bondingCurvePrice(
  supply: number,
  reserveRatio: number = 0.5
): number {
  const basePrice = 0.00001;
  return basePrice * Math.pow(supply, 1 / reserveRatio - 1);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
