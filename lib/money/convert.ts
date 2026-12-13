import Decimal from "decimal.js";

import { currencyDecimals, type CurrencyCode } from "@/lib/money/currencies";

// Converting amounts between currencies (unit 3.3). Exact decimal arithmetic with decimal.js (Question A):
// amounts and rates come in as strings and the result goes out as a canonical string, so nothing passes
// through a `number` (invariant 1). Every rate is EUR-based ("1 EUR = <rate> <currency>", the ECB's own
// figures from `fx_rates`; EUR itself is "1"), so X → Y is amount × EUR→Y ÷ EUR→X. A figure is the exact sum
// of exact conversions, rounded once at the end, half away from zero, to the target currency's decimal
// places. No server code, so it is unit-tested directly. See
// context/feature-specs/phase-3/3.3-conversion-consolidated-totals.md, Arithmetic and rounding.

// Its own copy of the library, so no other code's settings can change these. 64 significant digits hold an
// amount (up to 19 digits) times a rate (up to 28) exactly, and the division keeps far more digits than
// any rounding needs. The exponent limits keep toFixed's output in plain digits.
const Exact = Decimal.clone({
  precision: 64,
  rounding: Decimal.ROUND_HALF_UP,
  toExpNeg: -64,
  toExpPos: 64,
});

// The rate of a EUR leg: one euro is one euro.
export const EUR_RATE = "1";

// A signed decimal string: an amount from the data layer (canonical, or a Postgres sum with 4 decimals).
const DECIMAL_PATTERN = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;
// A rate: positive, at most 18 digits before the point and 10 after (lib/fx/provider.ts's RateString),
// or EUR's "1".
const RATE_PATTERN = /^(?:0|[1-9]\d{0,17})(?:\.\d{1,10})?$/;

function exactAmount(amount: string): Decimal {
  if (typeof amount !== "string" || !DECIMAL_PATTERN.test(amount)) {
    throw new TypeError("Conversion needs an amount as a decimal string.");
  }
  return new Exact(amount);
}

function exactRate(rate: string): Decimal {
  if (typeof rate !== "string" || !RATE_PATTERN.test(rate)) {
    throw new TypeError("Conversion needs a rate as a decimal string.");
  }
  const value = new Exact(rate);
  if (value.isZero()) {
    throw new TypeError("Conversion needs a positive rate.");
  }
  return value;
}

// One amount to convert: `fromRate` is EUR→its currency, `toRate` EUR→the target currency. With no rates the
// amount is already in the target currency.
export interface ConversionPart {
  amount: string;
  rates?: { fromRate: string; toRate: string };
}

// The canonical string for an exact value in `currency`: rounded once, half away from zero, never "-0.00".
function canonical(value: Decimal, currency: CurrencyCode): string {
  const decimals = currencyDecimals(currency);
  const rounded = value.toDecimalPlaces(decimals, Exact.ROUND_HALF_UP);
  return (rounded.isZero() ? rounded.abs() : rounded).toFixed(decimals);
}

// The exact sum of every part converted into `currency`, rounded once: a signed canonical amount
// ("-1200.00", "1500" in JPY). An empty list is zero.
export function sumConverted(parts: readonly ConversionPart[], currency: CurrencyCode): string {
  let total = new Exact(0);
  for (const part of parts) {
    const amount = exactAmount(part.amount);
    total = total.plus(
      part.rates ? amount.times(exactRate(part.rates.toRate)).dividedBy(exactRate(part.rates.fromRate)) : amount,
    );
  }
  return canonical(total, currency);
}

// One amount converted into `currency` and rounded: a signed canonical amount.
export function convertAmount(amount: string, fromRate: string, toRate: string, currency: CurrencyCode): string {
  return sumConverted([{ amount, rates: { fromRate, toRate } }], currency);
}

// Whether a canonical amount is zero, which carries no sign.
export function isZeroAmount(amount: string): boolean {
  return /^-?0(?:\.0+)?$/.test(amount);
}
