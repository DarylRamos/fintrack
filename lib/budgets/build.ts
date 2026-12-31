import type { BudgetView } from "@/lib/db/budgets";
import type { CategorySum } from "@/lib/db/history";
import { type ConvertedGroups, convertGroups } from "@/lib/fx/conversion";
import type { RateLookup } from "@/lib/fx/rates";
import { roundExact } from "@/lib/money/convert";
import type { CurrencyCode } from "@/lib/money/currencies";

import { type BudgetUsage, budgetUsage, compareBudgetUsage } from "./usage";

// Each budget's usage this month (unit 6.1): its category's expenses, from the dashboard's own grouped sums
// (lib/db/history.ts's sumByCategory over the month, type expense), converted into the preferred currency by
// lib/fx/conversion.ts's convertGroups, every part at its own date's rate and each budget rounded once, so a
// budget and the dashboard's Expenses table agree. Pure: the sums and the rate lookup come in (the tests use a
// fake). Entries with no usable rate are left out and counted. See
// context/feature-specs/phase-6/6.1-budgets-and-usage-indicators.md, Usage.

export interface BudgetUsageItem {
  budget: BudgetView;
  usage: BudgetUsage;
}

export interface BudgetUsages {
  // Highest share first (lib/budgets/usage.ts's order).
  items: BudgetUsageItem[];
  // Entries in the budgets' categories left out for want of a rate.
  leftOut: number;
}

// Expenses converted into the preferred currency, by category ID (convertGroups' result).
export type CategorySpending = Pick<ConvertedGroups, "groups" | "leftOutBy">;

// The budgets' usages from spending that is already converted: a month of lib/budgets/year.ts's, or the one below.
// Categories without a budget are ignored.
export function usagesFrom(
  spending: CategorySpending,
  budgets: readonly BudgetView[],
  currency: CurrencyCode,
): BudgetUsages {
  const spentBy = new Map(spending.groups.map((group) => [group.key, group.amount]));
  const zero = roundExact("0", currency);
  let leftOut = 0;
  const items = budgets.map((budget): BudgetUsageItem => {
    // A budget's limit is in the preferred currency (Question C, Alternative); one that isn't can't be compared.
    if (budget.currency !== currency) {
      return { budget, usage: { kind: "unavailable" } };
    }
    const missing = spending.leftOutBy[budget.category.id] ?? 0;
    leftOut += missing;
    const spent = spentBy.get(budget.category.id);
    if (spent === undefined && missing > 0) {
      // Every entry this month was left out.
      return { budget, usage: { kind: "unavailable" } };
    }
    return { budget, usage: budgetUsage(spent ?? zero, budget.limit, budget.alertPercent, currency) };
  });
  items.sort((a, b) =>
    compareBudgetUsage({ name: a.budget.category.name, usage: a.usage }, { name: b.budget.category.name, usage: b.usage }),
  );
  return { items, leftOut };
}

export async function buildBudgetUsages(
  lookup: RateLookup,
  budgets: readonly BudgetView[],
  sums: readonly CategorySum[],
  currency: CurrencyCode,
  now: Date,
): Promise<BudgetUsages> {
  const comparable = new Set(budgets.filter((budget) => budget.currency === currency).map((budget) => budget.category.id));
  const relevant = sums.filter(
    (sum) => sum.type === "expense" && sum.categoryId !== null && comparable.has(sum.categoryId),
  );
  const spending: CategorySpending =
    relevant.length === 0
      ? { groups: [], leftOutBy: {} }
      : await convertGroups(
          lookup,
          relevant.map((sum) => ({
            key: sum.categoryId as string,
            currency: sum.currency,
            occurredOn: sum.occurredOn,
            amount: sum.amount,
            count: sum.count,
          })),
          currency,
          now,
        );
  return usagesFrom(spending, budgets, currency);
}
