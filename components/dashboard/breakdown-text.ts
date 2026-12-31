import type { BreakdownSlice, BreakdownType } from "@/lib/dashboard/breakdown";
import { periodPhrase, type DashboardPeriod } from "@/lib/dashboard/period";
import type { CurrencyCode } from "@/lib/money/currencies";
import { formatMoney } from "@/lib/money/format";

// The dashboard breakdowns' wording (unit 5.2), kept apart from the components so it is unit-tested directly.
// No hooks or data access. See context/feature-specs/phase-5/5.2-category-and-asset-charts.md.

export const BREAKDOWN_HEADING = "Breakdown";

export const CATEGORY_TITLES: Readonly<Record<BreakdownType, string>> = {
  expense: "Expenses",
  income: "Income",
};
export const ASSETS_TITLE = "Assets by account";
export const GOALS_TITLE = "Goals";
// Until Phase 7.
export const GOALS_SOON = "Coming soon.";

export const AS_OF_TODAY = "As of today";
export const NO_ASSETS = "No accounts with money in them yet.";

const countFormat = new Intl.NumberFormat("en-US");

function count(value: number, one: string, many: string): string {
  return value === 1 ? `1 ${one}` : `${countFormat.format(value)} ${many}`;
}

// "No expenses this month.", "No income in November 2026.", "No expenses yet." (All time).
export function noCategoryEntriesText(type: BreakdownType, period: DashboardPeriod, today: string): string {
  const noun = type === "expense" ? "expenses" : "income";
  return period.kind === "all" ? `No ${noun} yet.` : `No ${noun} ${periodPhrase(period, today)}.`;
}

// "Leaves out 3 entries with no exchange rate."
export function leftOutEntriesText(leftOut: number): string | null {
  return leftOut > 0 ? `Leaves out ${count(leftOut, "entry", "entries")} with no exchange rate.` : null;
}

// "Leaves out 1 account with no exchange rate."
export function leftOutAccountsText(leftOut: number): string | null {
  return leftOut > 0 ? `Leaves out ${count(leftOut, "account", "accounts")} with no exchange rate.` : null;
}

// "Doesn't count 2 accounts that owe SGD 340.00." The amount carries no minus sign: "owe" says it.
export function owingText(owing: { count: number; amount: string } | null, currency: CurrencyCode): string | null {
  if (owing === null) {
    return null;
  }
  const accounts = owing.count === 1 ? "1 account that owes" : `${countFormat.format(owing.count)} accounts that owe`;
  return `Doesn't count ${accounts} ${formatMoney(owing.amount, currency)}.`;
}

// The chart's accessible summary: "Expenses by category, SGD 3,118.45 in total: Food 42%, Rent 30%, Others 3%."
export function chartSummary(title: string, totalText: string, slices: readonly BreakdownSlice[]): string {
  return `${title}, ${totalText} in total: ${slices.map((slice) => `${slice.name} ${slice.percent}`).join(", ")}.`;
}

// A slice label link's accessible name: "Food, SGD 1,310.00, 42%. View transactions." / "… View account."
export function legendLinkName(slice: BreakdownSlice, currency: CurrencyCode, action: string): string {
  return `${slice.name}, ${formatMoney(slice.amount, currency)}, ${slice.percent}. ${action}`;
}
