import "server-only";

import { buildBudgetUsages, type BudgetUsages, usagesFrom } from "@/lib/budgets/build";
import { buildBudgetMessage, type BudgetMessage, previousMonth } from "@/lib/budgets/insights";
import { type BudgetPlan, budgetsIn } from "@/lib/budgets/limits-by-month";
import {
  type BudgetTotal,
  budgetTotal,
  categoryNames,
  NO_CATEGORY,
  type OutsideSpending,
  outsideSpending,
} from "@/lib/budgets/total";
import { type BudgetMonth, budgetMonth } from "@/lib/budgets/usage";
import { type BudgetPeriod, buildBudgetPeriod } from "@/lib/budgets/year";
import { lastDayOfMonth } from "@/lib/dashboard/period";
import type { BudgetView } from "@/lib/db/budgets";
import { type CategorySum, sumByCategory } from "@/lib/db/history";
import { convertGroups } from "@/lib/fx/conversion";
import { getRateLookup } from "@/lib/fx/index";
import type { CurrencyCode } from "@/lib/money/currencies";
import { todayInAppZone } from "@/lib/recurring/today";
import { EMPTY_FILTERS } from "@/lib/validation/history";

// The usage read behind the Budgets page and a budget's page (unit 6.1): this month (the whole calendar month in
// the app's time zone, Question E), one sumByCategory over it (the dashboard's own query, expenses only; for one
// budget, only its category), then lib/budgets/build.ts. Per-user, never cached (invariant 9). See
// context/feature-specs/phase-6/6.1-budgets-and-usage-indicators.md, Usage.

export function thisBudgetMonth(now: Date): BudgetMonth {
  return budgetMonth(todayInAppZone(now));
}

// The expenses of a span by category and date; for one budget, only its category's; for none given, every category's.
function expenseSums(
  userId: string,
  budgets: readonly BudgetView[],
  span: { from: string; to: string },
): Promise<CategorySum[]> {
  return sumByCategory(userId, {
    ...EMPTY_FILTERS,
    type: "expense",
    from: span.from,
    to: span.to,
    categoryId: budgets.length === 1 ? budgets[0].category.id : null,
  });
}

export async function readBudgetUsages(
  userId: string,
  budgets: readonly BudgetView[],
  month: BudgetMonth,
  currency: CurrencyCode,
  now: Date,
): Promise<BudgetUsages> {
  if (budgets.length === 0) {
    return { items: [], leftOut: 0 };
  }
  const sums = await expenseSums(userId, budgets, month);
  return buildBudgetUsages(getRateLookup(), budgets, sums, currency, now);
}

export interface BudgetMonthOverview {
  message: BudgetMessage;
  // Null with no budget in the preferred currency.
  total: BudgetTotal | null;
  outside: OutsideSpending | null;
  // Entries with no exchange rate, in and outside the budgets.
  leftOut: number;
}

// The dashboard's month (units 6.4 and 6.5): the month's sums for every category, read once, give the usages, the
// insights, the total and the spending outside the budgets; the month before is read only when a budget is over. See
// context/feature-specs/phase-6/6.4-budget-summary-on-the-dashboard.md and 6.5-monthly-budgets-and-year-chart.md.
export async function readBudgetMonth(
  userId: string,
  budgets: readonly BudgetView[],
  month: BudgetMonth,
  currency: CurrencyCode,
  now: Date,
  today: string,
): Promise<BudgetMonthOverview> {
  const sums = budgets.length === 0 ? [] : await expenseSums(userId, [], month);
  const lookup = getRateLookup();
  const converted = await convertGroups(
    lookup,
    sums.map((sum) => ({
      key: sum.categoryId ?? NO_CATEGORY,
      currency: sum.currency,
      occurredOn: sum.occurredOn,
      amount: sum.amount,
      count: sum.count,
    })),
    currency,
    now,
  );
  const usages = usagesFrom(converted, budgets, currency);
  const message = await buildBudgetMessage({
    lookup,
    usages,
    month,
    today,
    currency,
    now,
    sums,
    readLastMonth: () => expenseSums(userId, budgets, previousMonth(month)),
  });
  return {
    message,
    total: budgetTotal(usages.items, currency),
    outside: outsideSpending(
      converted.groups,
      new Set(budgets.map((budget) => budget.category.id)),
      categoryNames(sums),
      currency,
    ),
    leftOut: converted.leftOut,
  };
}

// A year, or all time (unit 6.5): one read over the months with a budget, split by month in lib/budgets/year.ts.
export async function readBudgetPeriod(
  userId: string,
  plans: readonly BudgetPlan[],
  months: readonly string[],
  thisMonth: string,
  currency: CurrencyCode,
  now: Date,
): Promise<BudgetPeriod> {
  const budgeted = months.filter((month) => budgetsIn(plans, month).length > 0);
  const sums =
    budgeted.length === 0
      ? []
      : await expenseSums(userId, [], {
          from: `${budgeted[0]}-01`,
          to: lastDayOfMonth(budgeted[budgeted.length - 1]!),
        });
  return buildBudgetPeriod({ lookup: getRateLookup(), plans, months: budgeted, thisMonth, sums, currency, now });
}
