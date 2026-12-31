import { type BudgetUsages, usagesFrom } from "@/lib/budgets/build";
import { type BudgetPlan, budgetsIn } from "@/lib/budgets/limits-by-month";
import {
  addOutside,
  type AmountUsage,
  budgetTotal,
  categoryNames,
  NO_CATEGORY,
  type OutsideSpending,
  outsideSpending,
  totalUsage,
} from "@/lib/budgets/total";
import { chartValue } from "@/lib/dashboard/breakdown";
import type { CategorySum } from "@/lib/db/history";
import { convertGroups } from "@/lib/fx/conversion";
import type { RateLookup } from "@/lib/fx/rates";
import { compareAmounts, niceTicks, shareOf } from "@/lib/money/convert";
import type { CurrencyCode } from "@/lib/money/currencies";

// How a year, or all time, went against its budgets (unit 6.5): each month's budgets with the limits they had then,
// through 6.1's own usages, so the chart, the month's message and the Budgets page can't disagree. A month is over when
// any category went over (Question C). Pure: the plans, the sums and the rate lookup come in, and everything is
// converted in one go. Amounts are exact strings; the chart's heights are the only numbers, from chartValue. See
// context/feature-specs/phase-6/6.5-monthly-budgets-and-year-chart.md, The dashboard.

// "uncounted": not known to be over, but some spending in its budgets had no exchange rate.
export type MonthState = "within" | "over" | "uncounted";

export interface OverCategory {
  name: string;
  by: string;
}

export interface MonthResult {
  month: string;
  state: MonthState;
  // The month holding today: it isn't over yet, so it never counts as a success.
  running: boolean;
  total: AmountUsage | null;
  // Furthest over (by share) first.
  over: OverCategory[];
  outside: OutsideSpending | null;
}

export interface BudgetPeriod {
  // The months with a budget, oldest first.
  months: MonthResult[];
  total: AmountUsage | null;
  outside: OutsideSpending | null;
  // Entries with no exchange rate, in the months with a budget.
  leftOut: number;
}

function monthState(usages: BudgetUsages): MonthState {
  if (usages.items.some((item) => item.usage.kind === "amount" && item.usage.state === "over")) {
    return "over";
  }
  return usages.leftOut > 0 || usages.items.some((item) => item.usage.kind === "unavailable") ? "uncounted" : "within";
}

export async function buildBudgetPeriod({
  lookup,
  plans,
  months,
  thisMonth,
  sums,
  currency,
  now,
}: {
  lookup: RateLookup;
  plans: readonly BudgetPlan[];
  // Oldest first; those without a budget are skipped.
  months: readonly string[];
  thisMonth: string;
  sums: readonly CategorySum[];
  currency: CurrencyCode;
  now: Date;
}): Promise<BudgetPeriod> {
  const budgeted = new Map(
    months.map((month) => [month, budgetsIn(plans, month)] as const).filter(([, budgets]) => budgets.length > 0),
  );
  const relevant = sums.filter((sum) => sum.type === "expense" && budgeted.has(sum.occurredOn.slice(0, 7)));
  const keyOf = (month: string, category: string) => `${month}|${category}`;
  const converted = await convertGroups(
    lookup,
    relevant.map((sum) => ({
      key: keyOf(sum.occurredOn.slice(0, 7), sum.categoryId ?? NO_CATEGORY),
      currency: sum.currency,
      occurredOn: sum.occurredOn,
      amount: sum.amount,
      count: sum.count,
    })),
    currency,
    now,
  );
  const names = categoryNames(relevant);
  const results = [...budgeted].map(([month, budgets]): MonthResult => {
    const prefix = keyOf(month, "");
    const groups = converted.groups
      .filter((group) => group.key.startsWith(prefix))
      .map((group) => ({ ...group, key: group.key.slice(prefix.length) }));
    const leftOutBy = Object.fromEntries(
      Object.entries(converted.leftOutBy)
        .filter(([key]) => key.startsWith(prefix))
        .map(([key, count]) => [key.slice(prefix.length), count]),
    );
    const usages = usagesFrom({ groups, leftOutBy }, budgets, currency);
    return {
      month,
      state: monthState(usages),
      running: month === thisMonth,
      total: budgetTotal(usages.items, currency)?.usage ?? null,
      over: usages.items.flatMap(({ budget, usage }) =>
        usage.kind === "amount" && usage.state === "over"
          ? [{ name: budget.category.name, by: usage.remaining.amount }]
          : [],
      ),
      outside: outsideSpending(groups, new Set(budgets.map((budget) => budget.category.id)), names, currency),
    };
  });
  return {
    months: results,
    total: sumTotals(results, currency),
    outside: addOutside(
      results.map((result) => result.outside?.categories ?? []),
      currency,
    ),
    leftOut: converted.leftOut,
  };
}

function sumTotals(results: readonly MonthResult[], currency: CurrencyCode): AmountUsage | null {
  const totals = results.flatMap((result) => (result.total === null ? [] : [result.total]));
  return totalUsage(
    totals.map((total) => total.spent),
    totals.map((total) => total.limit),
    currency,
  );
}

export interface PeriodVerdict {
  // The months judged: the finished ones, and this one when it is already over.
  judged: number;
  within: number;
  over: number;
  uncounted: number;
  // Named when exactly one month was judged.
  onlyMonth: string | null;
  // This month, while it isn't over budget.
  running: { month: string; state: "within" | "uncounted" } | null;
}

export function periodVerdict(months: readonly MonthResult[]): PeriodVerdict {
  const judged = months.filter((result) => !result.running || result.state === "over");
  const running = months.find((result) => result.running);
  const count = (state: MonthState) => judged.filter((result) => result.state === state).length;
  return {
    judged: judged.length,
    within: count("within"),
    over: count("over"),
    uncounted: count("uncounted"),
    onlyMonth: judged.length === 1 ? judged[0].month : null,
    running: running && running.state !== "over" ? { month: running.month, state: running.state } : null,
  };
}

// One bar: a month of a year, or a year of all time.
export interface PeriodPoint {
  // "2026-11" or "2026".
  key: string;
  // "empty" with no budget then, "ahead" for a month that hasn't begun.
  state: MonthState | "empty" | "ahead";
  running: boolean;
  spent: string | null;
  limit: string | null;
  // The categories over, for a month.
  over: OverCategory[];
  // The months over out of those with a budget, for a year.
  monthsOver: number;
  monthsBudgeted: number;
  outside: string | null;
  // Drawing only: shares of the top tick, 0 to 1; null draws nothing.
  spentValue: number | null;
  limitValue: number | null;
}

export interface PeriodChart {
  unit: "month" | "year";
  points: PeriodPoint[];
  ticks: { amount: string; value: number }[];
}

function stateOf(results: readonly MonthResult[]): PeriodPoint["state"] {
  if (results.length === 0) {
    return "empty";
  }
  return results.some((result) => result.state === "over")
    ? "over"
    : results.some((result) => result.state === "uncounted")
      ? "uncounted"
      : "within";
}

// `keys` are the slots, oldest first: always a year's twelve months, or every year since the first budget.
export function periodChart(
  period: BudgetPeriod,
  keys: readonly string[],
  thisMonth: string,
  currency: CurrencyCode,
): PeriodChart {
  const unit = keys[0]?.length === 4 ? "year" : "month";
  const slots = keys.map((key) => {
    const results = period.months.filter((result) => result.month.startsWith(key));
    return { key, results, total: sumTotals(results, currency) };
  });
  let max = "0";
  for (const { total } of slots) {
    for (const amount of total === null ? [] : [total.spent, total.limit]) {
      max = compareAmounts(amount, max) > 0 ? amount : max;
    }
  }
  const tickAmounts = niceTicks(max, currency);
  const top = tickAmounts[tickAmounts.length - 1]!;
  const drawn = (amount: string | null) => (amount === null ? null : chartValue(shareOf(amount, top)));
  return {
    unit,
    points: slots.map(({ key, results, total }) => ({
      key,
      state: unit === "month" && key > thisMonth ? "ahead" : stateOf(results),
      running: results.some((result) => result.running),
      spent: total?.spent ?? null,
      limit: total?.limit ?? null,
      over: unit === "month" ? (results[0]?.over ?? []) : [],
      monthsOver: results.filter((result) => result.state === "over").length,
      monthsBudgeted: results.length,
      outside:
        addOutside(
          results.map((result) => result.outside?.categories ?? []),
          currency,
        )?.total ?? null,
      spentValue: drawn(total?.spent ?? null),
      limitValue: drawn(total?.limit ?? null),
    })),
    ticks: tickAmounts.map((amount) => ({ amount, value: chartValue(shareOf(amount, top)) })),
  };
}
