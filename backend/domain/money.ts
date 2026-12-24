/**
 * Money utilities: all monetary values are stored as integer paise.
 * Displays in Indian Rupees with Indian numbering system grouping (12,34,567).
 */

export function assertValidPaise(paise: number, label = "amount"): void {
  if (!Number.isInteger(paise) || !Number.isSafeInteger(paise)) {
    throw new Error(`${label} must be a safe integer in paise, received: ${paise}`);
  }
}

/**
 * Formats an integer rupee part with Indian numbering grouping:
 * last 3 digits, then groups of 2 digits (e.g., 1234567 -> "12,34,567").
 */
export function formatIndianInteger(absRupees: number): string {
  const digits = Math.trunc(absRupees).toString();
  if (digits.length <= 3) {
    return digits;
  }
  const lastThree = digits.slice(-3);
  const rest = digits.slice(0, -3);
  const groupedRest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${groupedRest},${lastThree}`;
}

export interface FormatRupeesOptions {
  /** Force showing .00 even for whole rupee amounts (default: false) */
  forceDecimals?: boolean;
  /** Include ₹ symbol prefix (default: true) */
  symbol?: boolean;
}

/**
 * Formats integer paise into Indian Rupee string, e.g.:
 * - 123456700 -> "₹12,34,567"
 * - 12550 -> "₹125.50"
 * - -5000 -> "-₹50"
 */
export function formatRupeesFromPaise(
  paise: number,
  options: FormatRupeesOptions = {},
): string {
  assertValidPaise(paise, "paise");
  const { forceDecimals = false, symbol = true } = options;

  const isNegative = paise < 0;
  const absPaise = Math.abs(paise);
  const rupees = Math.floor(absPaise / 100);
  const remainderPaise = absPaise % 100;

  const groupedRupees = formatIndianInteger(rupees);
  const decimalPart =
    remainderPaise > 0 || forceDecimals
      ? `.${remainderPaise.toString().padStart(2, "0")}`
      : "";

  const prefix = `${isNegative ? "-" : ""}${symbol ? "₹" : ""}`;
  return `${prefix}${groupedRupees}${decimalPart}`;
}

/**
 * Computes line total in integer paise: (basePricePaise + addonsTotalPaise) * qty.
 */
export function calculateLineTotalPaise(
  unitPricePaise: number,
  addonsTotalPaise: number,
  qty: number,
): number {
  assertValidPaise(unitPricePaise, "unitPricePaise");
  assertValidPaise(addonsTotalPaise, "addonsTotalPaise");
  if (!Number.isInteger(qty) || qty < 0) {
    throw new Error(`qty must be a non-negative integer, received: ${qty}`);
  }
  return (unitPricePaise + addonsTotalPaise) * qty;
}
