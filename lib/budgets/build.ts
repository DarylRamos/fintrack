import type { BudgetView } from "@/lib/db/budgets";
import type { CategorySum } from "@/lib/db/history";
import { convertGroups } from "@/lib/fx/conversion";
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

export async function buildBudgetUsages(
  lookup: RateLookup,
  budgets: readonly BudgetView[],
  sums: readonly CategorySum[],
  currency: CurrencyCode,
  now: Date,
): Promise<BudgetUsages> {
  // A budget's limit is in the preferred currency (Question C, Alternative); one that isn't can't be compared.
  const comparable = new Set(budgets.filter((budget) => budget.currency === currency).map((budget) => budget.category.id));
  const relevant = sums.filter(
    (sum) => sum.type === "expense" && sum.categoryId !== null && comparable.has(sum.categoryId),
  );
  const converted =
    relevant.length === 0
      ? { groups: [], leftOut: 0 }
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
  const spentBy = new Map(converted.groups.map((group) => [group.key, group.amount]));
  const withEntries = new Set(relevant.map((sum) => sum.categoryId));
  const zero = roundExact("0", currency);
  const items = budgets.map((budget): BudgetUsageItem => {
    const key = budget.category.id;
    if (!comparable.has(key)) {
      return { budget, usage: { kind: "unavailable" } };
    }
    const spent = spentBy.get(key);
    if (spent === undefined && withEntries.has(key)) {
      // Every entry this month was left out.
      return { budget, usage: { kind: "unavailable" } };
    }
    return { budget, usage: budgetUsage(spent ?? zero, budget.limit, budget.alertPercent, currency) };
  });
  items.sort((a, b) =>
    compareBudgetUsage({ name: a.budget.category.name, usage: a.usage }, { name: b.budget.category.name, usage: b.usage }),
  );
  return { items, leftOut: converted.leftOut };
}
