import "server-only";

import { buildBudgetUsages, type BudgetUsages } from "@/lib/budgets/build";
import { type BudgetMonth, budgetMonth } from "@/lib/budgets/usage";
import type { BudgetView } from "@/lib/db/budgets";
import { sumByCategory } from "@/lib/db/history";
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
  const sums = await sumByCategory(userId, {
    ...EMPTY_FILTERS,
    type: "expense",
    from: month.from,
    to: month.to,
    categoryId: budgets.length === 1 ? budgets[0].category.id : null,
  });
  return buildBudgetUsages(getRateLookup(), budgets, sums, currency, now);
}
