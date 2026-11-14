export { cn } from "cn"

export * from "./utils/date"

export interface FormatCurrencyOptions {
  decimals?: number;
  minDecimals?: number;
  maxDecimals?: number;
}

/**
 * Standard Indian Rupee (INR) currency formatter across TripleS ERP.
 *
 * @param amount - The numeric value to format
 * @param decimalsOrOptions - Number of decimals (0 for ₹1,23,450; 2 for ₹1,23,450.00) or options object
 */
export function formatCurrency(
  amount?: number | null,
  decimalsOrOptions?: number | FormatCurrencyOptions
): string {
  if (amount === undefined || amount === null || isNaN(amount)) return '₹0';

  let minDec = 0;
  let maxDec = 0;

  if (typeof decimalsOrOptions === 'number') {
    minDec = decimalsOrOptions;
    maxDec = decimalsOrOptions;
  } else if (decimalsOrOptions && typeof decimalsOrOptions === 'object') {
    minDec = decimalsOrOptions.minDecimals ?? decimalsOrOptions.decimals ?? 0;
    maxDec = decimalsOrOptions.maxDecimals ?? decimalsOrOptions.decimals ?? minDec;
  }

  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: minDec,
    maximumFractionDigits: maxDec,
  }).format(amount);
}

export function countTasks(text: string): number {
  if (!text) return 0;
  return text
    .split('\n')
    .map(line => line.trim())
    .filter(line => line.length > 0)
    .length;
}
