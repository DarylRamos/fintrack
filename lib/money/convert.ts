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
  return canonical(exactTotal(parts), currency);
}

// One amount converted into `currency` and rounded: a signed canonical amount.
export function convertAmount(amount: string, fromRate: string, toRate: string, currency: CurrencyCode): string {
  return sumConverted([{ amount, rates: { fromRate, toRate } }], currency);
}

// `a` minus `b`, both amounts in `currency`, as a signed canonical amount rounded to its places (unit 5.1: the
// dashboard's Savings is Income minus Expenses as shown, so the three figures visibly add up).
export function subtractAmounts(a: string, b: string, currency: CurrencyCode): string {
  return canonical(exactAmount(a).minus(exactAmount(b)), currency);
}

// Whether a canonical amount is zero, which carries no sign.
export function isZeroAmount(amount: string): boolean {
  return /^-?0(?:\.0+)?$/.test(amount);
}

// Unit 5.2 (the dashboard's charts): exact, unrounded values, so slices are ranked and shared out on what was
// converted rather than on rounded cents. An exact value is a plain decimal string with EXACT_PLACES decimal
// places (far finer than any currency or share needs); it is never shown, only ranked, added, shared out or
// rounded once into a canonical amount. See context/feature-specs/phase-5/5.2-category-and-asset-charts.md.

const EXACT_PLACES = 20;

function exactString(value: Decimal): string {
  const fixed = value.toFixed(EXACT_PLACES);
  return /^-0\.0+$/.test(fixed) ? fixed.slice(1) : fixed;
}

function exactTotal(parts: readonly ConversionPart[]): Decimal {
  let total = new Exact(0);
  for (const part of parts) {
    const amount = exactAmount(part.amount);
    total = total.plus(
      part.rates ? amount.times(exactRate(part.rates.toRate)).dividedBy(exactRate(part.rates.fromRate)) : amount,
    );
  }
  return total;
}

// The exact sum of every part converted, unrounded. An empty list is zero.
export function sumConvertedExact(parts: readonly ConversionPart[]): string {
  return exactString(exactTotal(parts));
}

// Exact values added, unrounded.
export function addExact(values: readonly string[]): string {
  return exactString(values.reduce((total, value) => total.plus(exactAmount(value)), new Exact(0)));
}

// An exact value rounded once into a canonical amount in `currency`.
export function roundExact(value: string, currency: CurrencyCode): string {
  return canonical(exactAmount(value), currency);
}

// -1, 0 or 1 as `a` is less than, equal to or more than `b` (amounts or exact values).
export function compareAmounts(a: string, b: string): -1 | 0 | 1 {
  return exactAmount(a).comparedTo(exactAmount(b)) as -1 | 0 | 1;
}

// Whether an amount or exact value is above zero.
export function isPositiveAmount(amount: string): boolean {
  return exactAmount(amount).greaterThan(0);
}

// `part` as a share of `total` (both exact values or amounts, total not negative), from 0 to 1, rounded to 6
// decimal places ("0.421875"). A zero total gives "0.000000".
export function shareOf(part: string, total: string): string {
  const whole = exactAmount(total);
  if (whole.isZero()) {
    return "0.000000";
  }
  if (whole.isNegative()) {
    throw new RangeError("A share needs a total that isn't negative.");
  }
  return exactAmount(part).dividedBy(whole).toFixed(6, Exact.ROUND_HALF_UP);
}

// A share as a whole percentage: "42%", "100%", "0%", or "<1%" when above zero but under half a percent.
export function percentText(share: string): string {
  const percent = exactAmount(share).times(100);
  if (percent.greaterThan(0) && percent.lessThan(0.5)) {
    return "<1%";
  }
  return `${percent.toDecimalPlaces(0, Exact.ROUND_HALF_UP).toFixed(0)}%`;
}

// Unit 5.3 (the dashboard's trend): the y-axis's ticks, in exact decimals. See
// context/feature-specs/phase-5/5.3-spending-and-income-trends.md, Numbers for drawing.

const NICE_STEPS = [1, 2, 5, 10] as const;

// The smallest 1, 2 or 5 × 10ⁿ at or above a positive amount or exact value ("4210.55" → "5000", "0.03" →
// "0.05", "1000" → "1000"), as a plain decimal string.
export function niceCeiling(amount: string): string {
  const value = exactAmount(amount);
  if (!value.greaterThan(0)) {
    throw new RangeError("niceCeiling needs an amount above zero.");
  }
  // decimal.js's `e` is the exponent of the value's most significant digit.
  const base = new Exact(10).pow(value.e);
  for (const step of NICE_STEPS) {
    const candidate = base.times(step);
    if (candidate.greaterThanOrEqualTo(value)) {
      return candidate.toFixed();
    }
  }
  throw new RangeError("Unreachable: ten times the base is always enough.");
}

// The axis's ticks from zero up to the first tick at or above `max` (an exact value, zero or more), about
// four steps of a nice size, never finer than the currency's smallest unit: canonical amounts in `currency`,
// lowest first ("0.00", "1000.00", …, "5000.00"). A `max` of zero gives "0" and one smallest unit, so the
// chart still has an axis.
export function niceTicks(max: string, currency: CurrencyCode): string[] {
  const top = exactAmount(max);
  if (top.isNegative()) {
    throw new RangeError("niceTicks needs a maximum that isn't negative.");
  }
  const unit = new Exact(10).pow(-currencyDecimals(currency));
  const quarter = top.dividedBy(4);
  const step = quarter.lessThanOrEqualTo(unit) ? unit : new Exact(niceCeiling(quarter.toFixed(EXACT_PLACES)));
  // A count of steps, never an amount.
  const count = top.isZero() ? 1 : top.dividedBy(step).ceil().toNumber();
  const ticks: string[] = [];
  for (let index = 0; index <= count; index += 1) {
    ticks.push(canonical(step.times(index), currency));
  }
  return ticks;
}

// Unit 6.1 (budgets): `percent` per cent of an amount or exact value, as an exact value ("400.00" at 80 →
// "320.00000000000000000000"). `percent` is a whole number of per cent, a setting, never an amount.
export function percentOf(amount: string, percent: number): string {
  if (!Number.isInteger(percent) || percent < 0) {
    throw new RangeError("percentOf needs a whole, non-negative percent.");
  }
  return exactString(exactAmount(amount).times(percent).dividedBy(100));
}

// Unit 6.4 (the dashboard's budgets message): an amount split evenly over `days` whole days, rounded down to the
// currency's places, so spending it every day never passes the amount.
export function perDayDown(amount: string, days: number, currency: CurrencyCode): string {
  if (!Number.isInteger(days) || days < 1) {
    throw new RangeError("perDayDown needs a whole number of days, at least one.");
  }
  return exactAmount(amount).dividedBy(days).toFixed(currencyDecimals(currency), Exact.ROUND_DOWN);
}

// Unit 6.1 (budgets): an amount converted between two currencies at one rate pair, exact and unrounded, so the
// caller can check it before rounding it once with roundExact (a budget limit's smallest-unit floor).
export function convertExact(amount: string, fromRate: string, toRate: string): string {
  return exactString(exactAmount(amount).times(exactRate(toRate)).dividedBy(exactRate(fromRate)));
}
