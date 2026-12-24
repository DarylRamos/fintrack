import { compareAmounts, convertExact, isZeroAmount, roundExact } from "@/lib/money/convert";
import { currencyDecimals, type CurrencyCode } from "@/lib/money/currencies";

// Converting a budget's limit when the preferred currency changes (unit 6.1, Question C, Alternative). Pure.
// The limit is converted at one rate pair (EUR→old and EUR→new, lib/money/convert.ts) and rounded once to the
// new currency's places. A limit is always above zero, so a result that rounds to zero becomes the currency's
// smallest unit; one at or above 10^12 can't be stored (budgets_limit_amount_range) and is refused. Each change
// converts what is stored, so changing away and back can drift by rounding (the owner accepted it). See
// context/feature-specs/phase-6/6.1-budgets-and-usage-indicators.md, Changing the preferred currency.

// One more than the largest amount (999,999,999,999), as the database check reads it.
const AMOUNT_CEILING = "1000000000000";

export type ConvertedLimit = { ok: true; amount: string } | { ok: false; reason: "too-large" };

// The smallest amount in `currency`: "0.01", or "1" with no decimal places.
export function smallestUnit(currency: CurrencyCode): string {
  return currencyDecimals(currency) === 0 ? "1" : "0.01";
}

// `amount` (a canonical limit in the old currency) in `currency`, given EUR→old (`fromRate`) and EUR→new
// (`toRate`).
export function convertLimit(amount: string, fromRate: string, toRate: string, currency: CurrencyCode): ConvertedLimit {
  const rounded = roundExact(convertExact(amount, fromRate, toRate), currency);
  if (compareAmounts(rounded, AMOUNT_CEILING) >= 0) {
    return { ok: false, reason: "too-large" };
  }
  return { ok: true, amount: isZeroAmount(rounded) ? smallestUnit(currency) : rounded };
}
