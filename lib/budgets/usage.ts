import { chartValue } from "@/lib/dashboard/breakdown";
import { lastDayOfMonth, monthLabel } from "@/lib/dashboard/period";
import {
  compareAmounts,
  percentOf,
  percentText,
  roundExact,
  shareOf,
  subtractAmounts,
} from "@/lib/money/convert";
import type { CurrencyCode } from "@/lib/money/currencies";
import { todayInAppZone } from "@/lib/recurring/today";

export { ALERT_PERCENT_MAX, ALERT_PERCENT_MIN, DEFAULT_ALERT_PERCENT } from "@/lib/validation/budget";

// A budget's usage this month (unit 6.1): what was spent against the limit, what is left or how far over, the
// share, and the state that colours the bar. Pure: the spent amount comes in already converted (lib/budgets/
// build.ts) and every figure stays an exact decimal string; the bar's width is the only `number`, made by
// chartValue (code-standards.md → the drawing exception). See
// context/feature-specs/phase-6/6.1-budgets-and-usage-indicators.md, Usage.

// Under the alert level, from it up to and including the limit, or past the limit.
export type BudgetState = "under" | "nearing" | "over";

export type BudgetUsage =
  | {
      kind: "amount";
      // Canonical amounts in the budget's currency.
      spent: string;
      limit: string;
      // What is left (spent at or under the limit) or how far over.
      remaining: { kind: "left" | "over"; amount: string };
      // Spent ÷ limit, exact to 6 places ("0.820000"), for ordering; never shown.
      share: string;
      // A whole percent, "82%"; "100%" only when spent is exactly the limit.
      percent: string;
      state: BudgetState;
      // The bar's width, 0 to 1 (an over-budget bar is full).
      fill: number;
    }
  // Every entry this month had no usable rate: no figure and no bar.
  | { kind: "unavailable" };

// The amount at which the bar turns to warning: `alertPercent` of the limit, rounded to the currency.
export function alertAmount(limit: string, alertPercent: number, currency: CurrencyCode): string {
  return roundExact(percentOf(limit, alertPercent), currency);
}

export function budgetState(spent: string, limit: string, alertPercent: number): BudgetState {
  if (compareAmounts(spent, limit) > 0) {
    return "over";
  }
  return compareAmounts(spent, percentOf(limit, alertPercent)) < 0 ? "under" : "nearing";
}

// Never "100%" on either side of the limit by rounding: 99.6% reads 99%, 100.2% reads 101%.
export function wholePercent(spent: string, limit: string, share: string): string {
  const text = percentText(share);
  const side = compareAmounts(spent, limit);
  if (text === "100%" && side < 0) {
    return "99%";
  }
  if (text === "100%" && side > 0) {
    return "101%";
  }
  return text;
}

// `spent` and `limit` are canonical amounts in `currency`; the limit is above zero.
export function budgetUsage(spent: string, limit: string, alertPercent: number, currency: CurrencyCode): BudgetUsage {
  const share = shareOf(spent, limit);
  const over = compareAmounts(spent, limit) > 0;
  return {
    kind: "amount",
    spent,
    limit,
    remaining: over
      ? { kind: "over", amount: subtractAmounts(spent, limit, currency) }
      : { kind: "left", amount: subtractAmounts(limit, spent, currency) },
    share,
    percent: wholePercent(spent, limit, share),
    state: budgetState(spent, limit, alertPercent),
    fill: compareAmounts(share, "1") > 0 ? 1 : chartValue(share),
  };
}

// The budget month (Question E): the whole calendar month containing `today` (YYYY-MM-DD in the app's zone).
export interface BudgetMonth {
  // "2026-12"
  month: string;
  from: string;
  to: string;
  // "December 2026"
  label: string;
  // Days after today until the month ends; 0 on its last day.
  daysLeft: number;
  // A month before this one (unit 6.5): told in the past.
  finished: boolean;
}

// This month, "2026-12", in the app's time zone.
export function thisMonth(now: Date): string {
  return todayInAppZone(now).slice(0, 7);
}

export function budgetMonth(today: string): BudgetMonth {
  const month = today.slice(0, 7);
  const to = lastDayOfMonth(month);
  return {
    month,
    from: `${month}-01`,
    to,
    label: monthLabel(month),
    daysLeft: Number(to.slice(8, 10)) - Number(today.slice(8, 10)),
    finished: false,
  };
}

// A given month ("2026-11") seen from `today`: this month, or a finished one.
export function budgetMonthOf(month: string, today: string): BudgetMonth {
  return month >= today.slice(0, 7) ? budgetMonth(today) : { ...budgetMonth(lastDayOfMonth(month)), finished: true };
}

// The list's order: the highest share first (over budget at the top), "Not available" last, then by category
// name ignoring case.
export function compareBudgetUsage(a: { name: string; usage: BudgetUsage }, b: { name: string; usage: BudgetUsage }): number {
  const shareA = a.usage.kind === "amount" ? a.usage.share : null;
  const shareB = b.usage.kind === "amount" ? b.usage.share : null;
  if (shareA !== null && shareB !== null) {
    const byShare = compareAmounts(shareB, shareA);
    if (byShare !== 0) {
      return byShare;
    }
  } else if (shareA !== shareB) {
    return shareA === null ? 1 : -1;
  }
  return a.name.localeCompare(b.name, "en", { sensitivity: "base" });
}
