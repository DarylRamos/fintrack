import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/auth/session";
import { readBudgetUsages, thisBudgetMonth } from "@/lib/budgets/read";
import { listBudgets } from "@/lib/db/budgets";
import { listCategories } from "@/lib/db/categories";
import { getProfile } from "@/lib/db/profiles";

import { BudgetListView } from "./budget-list-view";
import { leftOutText, monthLine } from "./budget-text";

// The Budgets page's content (unit 6.1), read at request time behind Suspense so the page shell stays static;
// the skeleton keeps the toolbar's, the month line's and three rows' height. The budgets, the categories (for
// the Add dialog: expense ones without a budget) and the preferred currency are read in parallel, then this
// month's usage in one grouped sum. See context/feature-specs/phase-6/6.1-budgets-and-usage-indicators.md.
async function Budgets() {
  const user = await requireUser();
  const now = new Date();
  const [budgets, categories, { preferredCurrency }] = await Promise.all([
    listBudgets(user.userId),
    listCategories(user.userId),
    getProfile(user.userId),
  ]);
  const month = thisBudgetMonth(now);
  const usages = await readBudgetUsages(user.userId, budgets, month, preferredCurrency, now);
  const budgeted = new Set(budgets.map((budget) => budget.category.id));
  const free = categories
    .filter((category) => category.type === "expense" && !budgeted.has(category.id))
    .map(({ id, name }) => ({ id, name }));
  return (
    <BudgetListView
      items={usages.items}
      monthText={monthLine(month)}
      note={leftOutText(usages.leftOut)}
      freeCategories={free}
      currency={preferredCurrency}
    />
  );
}

function BudgetListSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-hidden="true">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Skeleton className="h-3 w-44" />
        <Skeleton className="h-11 w-full rounded-lg sm:h-9 sm:w-32" />
      </div>
      <div className="divide-y divide-line rounded-lg border border-line bg-surface">
        {[0, 1, 2].map((index) => (
          <div key={index} className="flex min-h-16 flex-col gap-2 px-4 py-3 md:px-6">
            <div className="flex justify-between gap-4">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-4 w-40" />
            </div>
            <Skeleton className="h-2 w-full rounded-full" />
            <Skeleton className="h-3 w-32" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function BudgetList() {
  return (
    <Suspense fallback={<BudgetListSkeleton />}>
      <Budgets />
    </Suspense>
  );
}
