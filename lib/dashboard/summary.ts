import { convertHistoryTotals, type HistorySum, type HistoryTotals } from "@/lib/fx/conversion";
import type { RateLookup } from "@/lib/fx/rates";
import { subtractAmounts, sumConverted } from "@/lib/money/convert";
import type { CurrencyCode } from "@/lib/money/currencies";

// The dashboard's Income, Expenses and Savings for a period (unit 5.1, Questions B and C), from the history's
// sums (lib/db/history.ts's sumHistory) converted by lib/fx/conversion.ts, so the dashboard and the
// Transactions page can't disagree. It picks no rate itself. Savings is Income minus Expenses as shown, so the
// three visibly add up. A type whose every entry has no usable rate is "unavailable", and so is Savings; a
// type with no entries is zero. The lookup is passed in, so this holds no server code and its tests use a
// fake. See context/feature-specs/phase-5/5.1-dashboard-summary-metrics.md, The figures and States.

export type SummaryFigure = { kind: "amount"; amount: string } | { kind: "unavailable" };

export interface DashboardSummary {
  currency: CurrencyCode;
  income: SummaryFigure;
  expenses: SummaryFigure;
  savings: SummaryFigure;
  // The converted totals, for the rate line and the left-out sentence; null when nothing matched.
  totals: HistoryTotals | null;
  // No income or expense in the period at all.
  empty: boolean;
}

function figure(amount: string | null, leftOut: number, zero: string): SummaryFigure {
  if (amount !== null) {
    return { kind: "amount", amount };
  }
  return leftOut > 0 ? { kind: "unavailable" } : { kind: "amount", amount: zero };
}

export async function buildSummary(
  lookup: RateLookup,
  sums: readonly HistorySum[],
  currency: CurrencyCode,
  now: Date,
): Promise<DashboardSummary> {
  const zero = sumConverted([], currency);
  const totals = await convertHistoryTotals(lookup, sums, currency, now);
  if (totals === null) {
    const nothing: SummaryFigure = { kind: "amount", amount: zero };
    return { currency, income: nothing, expenses: nothing, savings: nothing, totals: null, empty: true };
  }
  const income = figure(totals.income, totals.leftOutIncome, zero);
  const expenses = figure(totals.expenses, totals.leftOutExpenses, zero);
  const savings: SummaryFigure =
    income.kind === "amount" && expenses.kind === "amount"
      ? { kind: "amount", amount: subtractAmounts(income.amount, expenses.amount, currency) }
      : { kind: "unavailable" };
  return { currency, income, expenses, savings, totals, empty: false };
}
